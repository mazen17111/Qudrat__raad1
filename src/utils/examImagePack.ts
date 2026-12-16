import React, { useEffect, useState } from 'react';
import { doc, getDoc, getDocFromServer, setDoc } from 'firebase/firestore';
import {
  db,
  isQuotaExceededActive,
  isQuotaExceededError,
  handleFirestoreError,
  runResilientFirestoreWrite,
  OperationType,
} from '../firebase';
import type { ExamQuestion } from '../types';
import { queuePendingCatalogDoc } from './firestoreSyncQueue';

const PACK_PREFIX = 'fbpack://';
const CACHE_STORAGE_PREFIX = 'raad_img_pack_v1_';
const IDB_NAME = 'raad_exam_images_db_v1';
const IDB_STORE = 'packs';

const memoryPackCache = new Map<string, string[]>();
const inFlightPackLoads = new Map<string, Promise<string[] | null>>();
const unsyncedPackIdsMemory = new Set<string>();

export function isExamImagePackUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.trim().startsWith(PACK_PREFIX);
}

export function isLocalOnlyExamImagePackUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.trim().startsWith(`${PACK_PREFIX}local_`);
}

export function parseExamImagePackUrl(url: string): { packId: string; index: number } | null {
  if (!isExamImagePackUrl(url)) return null;
  const trimmed = url.trim();
  const rest = trimmed.slice(PACK_PREFIX.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx <= 0) return null;
  const packId = rest.slice(0, slashIdx);
  const index = parseInt(rest.slice(slashIdx + 1), 10);
  if (!packId || isNaN(index) || index < 0) return null;
  return { packId, index };
}

function openExamImageIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        } catch {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadPackFromIdb(packId: string): Promise<string[] | null> {
  const database = await openExamImageIdb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(packId);
      req.onsuccess = () => {
        try { database.close(); } catch {}
        resolve(Array.isArray(req.result) ? req.result : null);
      };
      req.onerror = () => {
        try { database.close(); } catch {}
        resolve(null);
      };
    } catch {
      try { database.close(); } catch {}
      resolve(null);
    }
  });
}

async function savePackToIdb(packId: string, images: string[]): Promise<void> {
  const database = await openExamImageIdb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(images, packId);
      tx.oncomplete = () => {
        try { database.close(); } catch {}
        resolve();
      };
      tx.onerror = () => {
        try { database.close(); } catch {}
        resolve();
      };
    } catch {
      try { database.close(); } catch {}
      resolve();
    }
  });
}

function loadPackFromLocalStorage(packId: string): string[] | null {
  try {
    const raw = localStorage.getItem(`${CACHE_STORAGE_PREFIX}${packId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function savePackToLocalStorage(packId: string, images: string[]) {
  try {
    localStorage.setItem(`${CACHE_STORAGE_PREFIX}${packId}`, JSON.stringify(images));
  } catch {
    // Ignore localStorage quota exceeded; IndexedDB + memoryPackCache still hold it
  }
  void savePackToIdb(packId, images);
}

/**
 * Offloads an inline base64 question image to IndexedDB + memory ONLY for emergency local UI cache.
 * Never store fbpack://local_ in Firestore content_items.
 */
export function saveLocalOnlyExamImageData(dataUrl: string): string {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  let hash = 2166136261;
  for (let i = 0; i < dataUrl.length; i++) {
    hash ^= dataUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const packId = `local_${(hash >>> 0).toString(36)}_${dataUrl.length.toString(36)}`;
  memoryPackCache.set(packId, [dataUrl]);
  void savePackToIdb(packId, [dataUrl]);
  return `${PACK_PREFIX}${packId}/0`;
}

export function normalizeRawQuestionImageUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'none' || lower === 'n/a') {
    return '';
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith(PACK_PREFIX)) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function unwrapImageCandidate(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') {
    return normalizeRawQuestionImageUrl(val);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const nested = obj.url || obj.src || obj.secure_url || obj.imageUrl || obj.dataUrl || obj.path;
    if (typeof nested === 'string') {
      return normalizeRawQuestionImageUrl(nested);
    }
  }
  return '';
}

/**
 * Extracts and normalizes a question image URL from any legacy or current field name.
 */
export function extractQuestionImageUrl(rawQuestion: unknown): string {
  if (!rawQuestion) return '';
  if (typeof rawQuestion === 'string') {
    return normalizeRawQuestionImageUrl(rawQuestion);
  }
  if (typeof rawQuestion !== 'object') return '';
  const q = rawQuestion as Record<string, unknown>;
  const candidates = [
    q.imageUrl,
    q.questionImage,
    q.questionImageUrl,
    q.attachmentImage,
    q.attachmentUrl,
    q.image,
    q.image_url,
    q.img,
    q.imgUrl,
    q.photoUrl,
    q.picture,
    q.mediaUrl,
    q.attachment,
    q.url,
  ];
  for (const c of candidates) {
    const resolved = unwrapImageCandidate(c);
    if (resolved) return resolved;
  }
  return '';
}

/**
 * Normalizes a raw exam question object into canonical ExamQuestion shape while preserving imageUrl from any field.
 */
export function normalizeExamQuestion(raw: unknown, idx = 0): ExamQuestion {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawOptions = Array.isArray(r.options)
    ? r.options
    : Array.isArray(r.choices)
    ? r.choices
    : Array.isArray(r.answers)
    ? r.answers
    : [];
  const options =
    rawOptions.length > 0
      ? rawOptions.map((o) => (typeof o === 'string' ? o : String(o ?? '')))
      : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  let correctOptionIndex = 0;
  if (typeof r.correctOptionIndex === 'number' && Number.isFinite(r.correctOptionIndex)) {
    correctOptionIndex = r.correctOptionIndex;
  } else if (typeof r.correctAnswer === 'number' && Number.isFinite(r.correctAnswer)) {
    correctOptionIndex = r.correctAnswer;
  } else if (typeof r.answer === 'number' && Number.isFinite(r.answer)) {
    correctOptionIndex = r.answer;
  } else if (typeof r.correctOptionIndex === 'string' && r.correctOptionIndex.trim() !== '') {
    const parsedNum = parseInt(r.correctOptionIndex, 10);
    if (!isNaN(parsedNum)) correctOptionIndex = parsedNum;
  } else if (typeof r.correctAnswer === 'string') {
    const target = r.correctAnswer.trim();
    const foundIdx = options.findIndex((o) => o.trim() === target);
    if (foundIdx >= 0) correctOptionIndex = foundIdx;
  }
  if (correctOptionIndex < 0 || correctOptionIndex >= options.length) {
    correctOptionIndex = 0;
  }

  const qTextRaw = r.questionText ?? r.question ?? r.text ?? r.title ?? '';
  const questionText = typeof qTextRaw === 'string' ? qTextRaw : String(qTextRaw ?? '');
  const imageUrl = extractQuestionImageUrl(r);
  const expRaw = r.explanation ?? r.notes ?? '';
  const explanation = typeof expRaw === 'string' ? expRaw : String(expRaw ?? '');

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id : `q_${idx + 1}`,
    questionText,
    imageUrl,
    options,
    correctOptionIndex,
    explanation,
    ...(typeof r.difficulty === 'string' && r.difficulty.trim() ? { difficulty: r.difficulty } : {}),
  };
}

export function normalizeExamQuestionsList(list: unknown): ExamQuestion[] {
  if (!Array.isArray(list)) return [];
  return list.map((q, idx) => normalizeExamQuestion(q, idx));
}

export function getExternalImageProxyUrl(rawUrl: string): string | null {
  const clean = normalizeRawQuestionImageUrl(rawUrl);
  if (!clean) return null;
  if (
    clean.startsWith('data:') ||
    clean.startsWith('blob:') ||
    clean.startsWith('/api/proxy') ||
    clean.startsWith(PACK_PREFIX)
  ) {
    return null;
  }
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return `/api/proxy?kind=image&url=${encodeURIComponent(clean)}`;
  }
  return null;
}

export async function loadExamImagePack(packId: string): Promise<string[] | null> {
  const memHit = memoryPackCache.get(packId);
  if (memHit) return memHit;

  const lsHit = loadPackFromLocalStorage(packId);
  if (lsHit) {
    memoryPackCache.set(packId, lsHit);
    return lsHit;
  }

  const idbHit = await loadPackFromIdb(packId);
  if (idbHit && idbHit.length > 0) {
    memoryPackCache.set(packId, idbHit);
    return idbHit;
  }

  if (packId.startsWith('local_') || isQuotaExceededActive()) {
    return null;
  }

  const existingPromise = inFlightPackLoads.get(packId);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<string[] | null> => {
    try {
      const ref = doc(db, 'exam_image_packs', packId);
      const timeoutPromise = new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), 6500)
      );
      let snap = (await Promise.race([getDoc(ref), timeoutPromise])) as any;
      if ((!snap || !snap.exists()) && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        try {
          snap = (await Promise.race([
            getDocFromServer(ref),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6500)),
          ])) as any;
        } catch {}
      }
      if (!snap || !snap.exists()) return null;
      const data = snap.data();
      const images = Array.isArray(data?.images) ? data.images.map((s: any) => String(s || '')) : [];
      if (images.length > 0) {
        memoryPackCache.set(packId, images);
        savePackToLocalStorage(packId, images);
      }
      return images;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.GET, `exam_image_packs/${packId}`);
      } else {
        console.warn('Could not load exam image pack:', packId, err);
      }
      return null;
    } finally {
      inFlightPackLoads.delete(packId);
    }
  })();

  inFlightPackLoads.set(packId, promise);
  return promise;
}

export async function resolveExamImageUrl(url?: string | null): Promise<string> {
  const clean = normalizeRawQuestionImageUrl(url);
  if (!clean) return '';
  const parsed = parseExamImagePackUrl(clean);
  if (!parsed) return clean;

  const images = await loadExamImagePack(parsed.packId);
  if (!images || parsed.index >= images.length) return '';
  return images[parsed.index] || '';
}

export function isExamImagePackUnsynced(url?: string | null): boolean {
  const parsed = url ? parseExamImagePackUrl(url) : null;
  if (!parsed) return false;
  return parsed.packId.startsWith('local_') || unsyncedPackIdsMemory.has(parsed.packId);
}

/**
 * Packs an array of base64 DataURLs into Firestore `exam_image_packs` docs (~380 KB per doc, max 25 items)
 * with explicit write verification, retry, and automatic sync-queue fallback so packs are NEVER silently lost.
 */
export async function saveCompressedExamImagePacksDetailed(
  dataUrls: string[],
  onProgress?: (done: number, total: number) => void
): Promise<{ urls: string[]; allSyncedToFirestore: boolean; unsyncedPackIds: string[] }> {
  const MAX_DOC_BYTES = 380 * 1024; // fast reliable writes well under Firestore 1 MiB limit
  const MAX_ITEMS_PER_PACK = 25;

  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = 0;

  for (const dataUrl of dataUrls) {
    const itemBytes = dataUrl.length + 32;
    if (
      current.length > 0 &&
      (current.length >= MAX_ITEMS_PER_PACK || currentBytes + itemBytes > MAX_DOC_BYTES)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(dataUrl);
    currentBytes += itemBytes;
  }
  if (current.length > 0) {
    chunks.push(current);
  }

  const resolvedUrls: string[] = [];
  const unsyncedPackIds: string[] = [];
  const baseStamp = Date.now();
  let uploadedCount = 0;

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const packImages = chunks[cIdx];
    const packId = `pack_${baseStamp}_${cIdx}_${Math.random().toString(36).slice(2, 7)}`;
    const packPayload = {
      id: packId,
      images: packImages,
      count: packImages.length,
      createdAt: new Date().toISOString(),
    };

    let writeRes = await runResilientFirestoreWrite(
      () => setDoc(doc(db, 'exam_image_packs', packId), packPayload),
      OperationType.WRITE,
      `exam_image_packs/${packId}`,
      12000
    );

    if (!writeRes.synced && !writeRes.quotaExceeded && !writeRes.offline) {
      await new Promise((r) => window.setTimeout(r, 350));
      writeRes = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'exam_image_packs', packId), packPayload),
        OperationType.WRITE,
        `exam_image_packs/${packId}`,
        14000
      );
    }

    if (!writeRes.synced) {
      unsyncedPackIds.push(packId);
      unsyncedPackIdsMemory.add(packId);
      queuePendingCatalogDoc('exam_image_packs', packId, packPayload, false);
    } else {
      unsyncedPackIdsMemory.delete(packId);
    }

    memoryPackCache.set(packId, packImages);
    savePackToLocalStorage(packId, packImages);

    packImages.forEach((_, itemIdx) => {
      resolvedUrls.push(`${PACK_PREFIX}${packId}/${itemIdx}`);
    });

    uploadedCount += packImages.length;
    onProgress?.(uploadedCount, dataUrls.length);
  }

  return {
    urls: resolvedUrls,
    allSyncedToFirestore: unsyncedPackIds.length === 0,
    unsyncedPackIds,
  };
}

export async function saveCompressedExamImagePacks(
  dataUrls: string[],
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const res = await saveCompressedExamImagePacksDetailed(dataUrls, onProgress);
  return res.urls;
}

export function useResolvedExamImageUrl(rawUrl?: string | null, retryTick = 0): {
  resolvedUrl: string;
  isResolving: boolean;
} {
  const normalizedRaw = extractQuestionImageUrl(rawUrl);

  const [state, setState] = useState<{ resolvedUrl: string; isResolving: boolean }>(() => {
    if (!normalizedRaw) return { resolvedUrl: '', isResolving: false };
    const parsed = parseExamImagePackUrl(normalizedRaw);
    if (!parsed) return { resolvedUrl: normalizedRaw, isResolving: false };
    const mem = memoryPackCache.get(parsed.packId);
    if (mem && mem[parsed.index]) return { resolvedUrl: mem[parsed.index], isResolving: false };
    const ls = loadPackFromLocalStorage(parsed.packId);
    if (ls && ls[parsed.index]) {
      memoryPackCache.set(parsed.packId, ls);
      return { resolvedUrl: ls[parsed.index], isResolving: false };
    }
    return { resolvedUrl: '', isResolving: true };
  });

  useEffect(() => {
    let active = true;
    if (!normalizedRaw) {
      setState({ resolvedUrl: '', isResolving: false });
      return;
    }
    const parsed = parseExamImagePackUrl(normalizedRaw);
    if (!parsed) {
      setState({ resolvedUrl: normalizedRaw, isResolving: false });
      return;
    }

    const mem = memoryPackCache.get(parsed.packId);
    if (mem && mem[parsed.index]) {
      setState({ resolvedUrl: mem[parsed.index], isResolving: false });
      return;
    }

    setState((prev) => (prev.resolvedUrl ? prev : { resolvedUrl: '', isResolving: true }));
    resolveExamImageUrl(normalizedRaw).then((val) => {
      if (active) {
        setState({ resolvedUrl: val, isResolving: false });
      }
    });

    return () => {
      active = false;
    };
  }, [normalizedRaw, retryTick]);

  return state;
}

interface ExamQuestionImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
}

export const ExamQuestionImage: React.FC<ExamQuestionImageProps> = React.memo(
  ({ src, alt = 'صورة السؤال', loading = 'eager', decoding = 'async', onError, onLoad, className = '', ...rest }) => {
    const [retryTick, setRetryTick] = useState(0);
    const [useProxyFallback, setUseProxyFallback] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const { resolvedUrl, isResolving } = useResolvedExamImageUrl(src, retryTick);

    useEffect(() => {
      setUseProxyFallback(false);
      setLoadFailed(false);
    }, [src, resolvedUrl]);

    const effectiveSrc = React.useMemo(() => {
      if (!resolvedUrl) return '';
      if (useProxyFallback) {
        return getExternalImageProxyUrl(resolvedUrl) || resolvedUrl;
      }
      return resolvedUrl;
    }, [resolvedUrl, useProxyFallback]);

    if (isResolving) {
      return React.createElement(
        'div',
        {
          className: `w-full min-h-[120px] rounded-xl border border-slate-300/30 bg-slate-500/10 flex items-center justify-center text-xs font-bold text-slate-400 p-4 ${className}`,
        },
        'جاري تحميل صورة السؤال...'
      );
    }

    if (!effectiveSrc || loadFailed) {
      if (!src) return null;
      return React.createElement(
        'button',
        {
          type: 'button',
          onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
            e.stopPropagation();
            setLoadFailed(false);
            setUseProxyFallback(false);
            setRetryTick((t) => t + 1);
          },
          className:
            'w-full py-4 px-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 text-amber-500 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer hover:bg-amber-500/15 transition',
        },
        React.createElement('span', null, 'تعذر عرض صورة السؤال مؤقتاً'),
        React.createElement('span', { className: 'text-[11px] opacity-85 underline' }, 'اضغط هنا لإعادة محاولة تحميل الصورة')
      );
    }

    return React.createElement('img', {
      src: effectiveSrc,
      alt,
      loading,
      decoding,
      referrerPolicy: 'no-referrer',
      className,
      onLoad: (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
        if (e.currentTarget && e.currentTarget.naturalWidth === 0) {
          setLoadFailed(true);
          return;
        }
        onLoad?.(e);
      },
      onError: (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
        if (!useProxyFallback && getExternalImageProxyUrl(resolvedUrl)) {
          setUseProxyFallback(true);
          return;
        }
        setLoadFailed(true);
        onError?.(e);
      },
      ...rest,
    });
  }
);
