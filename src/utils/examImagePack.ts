import React, { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  db,
  isQuotaExceededActive,
  isQuotaExceededError,
  handleFirestoreError,
  runResilientFirestoreWrite,
  OperationType,
} from '../firebase';

const PACK_PREFIX = 'fbpack://';
const CACHE_STORAGE_PREFIX = 'raad_img_pack_v1_';
const IDB_NAME = 'raad_exam_images_db_v1';
const IDB_STORE = 'packs';

const memoryPackCache = new Map<string, string[]>();
const inFlightPackLoads = new Map<string, Promise<string[] | null>>();

export function isExamImagePackUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.startsWith(PACK_PREFIX);
}

export function parseExamImagePackUrl(url: string): { packId: string; index: number } | null {
  if (!isExamImagePackUrl(url)) return null;
  const rest = url.slice(PACK_PREFIX.length);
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
 * Offloads an inline base64 question image to IndexedDB + memory so localStorage compaction
 * NEVER erases question images to empty string ('').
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
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith(PACK_PREFIX)) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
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
      const snap = await getDoc(doc(db, 'exam_image_packs', packId));
      if (!snap.exists()) return null;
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

/**
 * Packs an array of base64 DataURLs into minimal Firestore docs (~580 KB per doc)
 * so even 100+ questions only consume 2-4 Firestore writes total instead of hundreds.
 */
export async function saveCompressedExamImagePacks(
  dataUrls: string[],
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const MAX_DOC_BYTES = 580 * 1024; // well under Firestore 1 MiB limit
  const MAX_ITEMS_PER_PACK = 35;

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
  const baseStamp = Date.now();
  let uploadedCount = 0;

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const packImages = chunks[cIdx];
    const packId = `pack_${baseStamp}_${cIdx}_${Math.random().toString(36).slice(2, 7)}`;

    await runResilientFirestoreWrite(
      () =>
        setDoc(doc(db, 'exam_image_packs', packId), {
          id: packId,
          images: packImages,
          count: packImages.length,
          createdAt: new Date().toISOString(),
        }),
      OperationType.WRITE,
      `exam_image_packs/${packId}`,
      3000
    );

    memoryPackCache.set(packId, packImages);
    savePackToLocalStorage(packId, packImages);

    packImages.forEach((_, itemIdx) => {
      resolvedUrls.push(`${PACK_PREFIX}${packId}/${itemIdx}`);
    });

    uploadedCount += packImages.length;
    onProgress?.(uploadedCount, dataUrls.length);
  }

  return resolvedUrls;
}

export function useResolvedExamImageUrl(rawUrl?: string | null, retryTick = 0): {
  resolvedUrl: string;
  isResolving: boolean;
} {
  const normalizedRaw = normalizeRawQuestionImageUrl(rawUrl);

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
  ({ src, alt = 'صورة السؤال', loading = 'eager', decoding = 'async', onError, className = '', ...rest }) => {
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
