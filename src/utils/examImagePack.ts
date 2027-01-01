import React, { useEffect, useState } from 'react';
import { doc, getDoc, getDocFromCache, getDocFromServer, setDoc } from 'firebase/firestore';
import {
  db,
  formatFirestoreSyncError,
  isQuotaExceededActive,
  isQuotaExceededError,
  handleFirestoreError,
  runResilientFirestoreWrite,
  OperationType,
  type ResilientWriteResult,
} from '../firebase';
import type { ContentItem, ExamQuestion } from '../types';
import { queuePendingCatalogDoc, removeQueuedCatalogDoc } from './firestoreSyncQueue';

const PACK_PREFIX = 'fbpack://';
const CACHE_STORAGE_PREFIX = 'raad_img_pack_v1_';
const CACHE_STORAGE_BUCKET = 'raad_exam_image_packs_v1';
const NEGATIVE_CACHE_SESSION_KEY = 'raad_missing_img_packs_v1';
const MISSING_PACK_COOLDOWN_MS = 10 * 60 * 1000; // 10 min cooldown for confirmed missing packs
const TRANSIENT_FAIL_COOLDOWN_MS = 60 * 1000; // 60s cooldown for transient network failures
const IDB_NAME = 'raad_exam_images_db_v1';
const IDB_STORE = 'packs';

export type ExamImageFailureReason =
  | 'missing_pack'
  | 'missing_slot'
  | 'local_only'
  | 'quota'
  | 'offline'
  | 'permission'
  | 'external_failed'
  | 'invalid_url'
  | 'network';

interface NegativePackCacheEntry {
  reason: ExamImageFailureReason;
  expiresAt: number;
  detail?: string;
}

const memoryPackCache = new Map<string, string[]>();
const inFlightPackLoads = new Map<string, Promise<string[] | null>>();
const negativePackCache = new Map<string, NegativePackCacheEntry>();
const loggedDiagnosticKeys = new Set<string>();
const unsyncedPackIdsMemory = new Set<string>();
const unsyncedPackPayloadsMemory = new Map<
  string,
  { id: string; images: string[]; count: number; createdAt: string }
>();
const confirmedSyncedPackIdsMemory = new Set<string>();

function readNegativeCacheStore(): void {
  if (typeof window === 'undefined' || negativePackCache.size > 0) return;
  try {
    const raw = window.sessionStorage.getItem(NEGATIVE_CACHE_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, NegativePackCacheEntry>;
    const now = Date.now();
    Object.entries(parsed || {}).forEach(([k, v]) => {
      if (v && typeof v.expiresAt === 'number' && v.expiresAt > now) {
        negativePackCache.set(k, v);
      }
    });
  } catch {}
}

function persistNegativeCacheStore(): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const out: Record<string, NegativePackCacheEntry> = {};
    negativePackCache.forEach((val, key) => {
      if (val.expiresAt > now) out[key] = val;
    });
    window.sessionStorage.setItem(NEGATIVE_CACHE_SESSION_KEY, JSON.stringify(out));
  } catch {}
}

function setNegativePackFailure(
  packId: string,
  reason: ExamImageFailureReason,
  detail?: string
): void {
  const ttl =
    reason === 'missing_pack' || reason === 'missing_slot' || reason === 'local_only' || reason === 'permission'
      ? MISSING_PACK_COOLDOWN_MS
      : TRANSIENT_FAIL_COOLDOWN_MS;
  negativePackCache.set(packId, { reason, expiresAt: Date.now() + ttl, detail });
  persistNegativeCacheStore();
}

function getNegativePackFailure(packId: string): NegativePackCacheEntry | null {
  readNegativeCacheStore();
  const entry = negativePackCache.get(packId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    negativePackCache.delete(packId);
    persistNegativeCacheStore();
    return null;
  }
  return entry;
}

export function clearNegativePackCacheEntry(packIdOrUrl: string): void {
  const parsed = parseExamImagePackUrl(packIdOrUrl);
  const packId = parsed?.packId || packIdOrUrl;
  negativePackCache.delete(packId);
  persistNegativeCacheStore();
}

function logExamImageDiagnosticOnce(key: string, payload: Record<string, unknown>): void {
  if (loggedDiagnosticKeys.has(key)) return;
  loggedDiagnosticKeys.add(key);
  console.warn('[ExamImageDiagnostic]', payload);
}

export function getExamImageFailureLabel(reason?: ExamImageFailureReason | null): string {
  switch (reason) {
    case 'missing_pack':
      return 'حزمة صور هذا السؤال غير موجودة على السحابة (يرجى إعادة رفعها من لوحة التحكم)';
    case 'missing_slot':
      return 'صورة هذا السؤال مفقودة أو فارغة داخل الحزمة';
    case 'local_only':
      return 'هذه الصورة محفوظة محلياً فقط على جهاز الرفع ولم تُرفع للسحابة';
    case 'quota':
      return 'تم بلوغ حد القراءات اليومي لقاعدة البيانات مؤقتاً';
    case 'offline':
      return 'لا يوجد اتصال بالإنترنت لتحميل الصورة';
    case 'permission':
      return 'تم رفض صلاحية قراءة صورة السؤال من السحابة';
    case 'invalid_url':
      return 'صيغة رابط أو بيانات صورة السؤال غير صالحة';
    case 'external_failed':
      return 'تعذر جلب صورة السؤال من الرابط الخارجي';
    default:
      return 'تعذر تحميل صورة السؤال حالياً';
  }
}

export function isValidImageSource(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return false;
    return trimmed.length - commaIdx > 32;
  }
  if (trimmed.startsWith('blob:')) return trimmed.length > 10;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed.length > 10;
  if (trimmed.startsWith('/')) return trimmed.length > 2;
  return false;
}

async function loadPackFromCacheStorage(packId: string): Promise<string[] | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(CACHE_STORAGE_BUCKET);
    const resp = await cache.match(`${CACHE_STORAGE_PREFIX}${encodeURIComponent(packId)}`);
    if (!resp || !resp.ok) return null;
    const data = await resp.json();
    return Array.isArray(data) && data.length > 0 ? data : null;
  } catch {
    return null;
  }
}

async function savePackToCacheStorage(packId: string, images: string[]): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window) || !Array.isArray(images) || images.length === 0) {
    return;
  }
  try {
    const cache = await window.caches.open(CACHE_STORAGE_BUCKET);
    const payload = JSON.stringify(images);
    if (payload.length > 980_000) return; // keep individual cached entries compact under 1MB
    const resp = new Response(payload, {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
    await cache.put(`${CACHE_STORAGE_PREFIX}${encodeURIComponent(packId)}`, resp);
  } catch {}
}

export function isExamImagePackUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.trim().startsWith(PACK_PREFIX);
}

export function isLocalOnlyExamImagePackUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.trim().startsWith(`${PACK_PREFIX}local_`);
}

export function isEphemeralDiskImageUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('/uploads/') || trimmed.includes('/uploads/images/');
}

const IMAGE_REFERENCE_TEXT_REGEX =
  /الصور[ةه]|انظر|الشكل|الرسم|المجاور|المقابل|المرفق[ةه]|الآتي|التالي|المبين|الموضح/i;

export function isImageReferenceQuestionText(text?: string | null): boolean {
  if (typeof text !== 'string' || !text.trim()) return false;
  return IMAGE_REFERENCE_TEXT_REGEX.test(text);
}

export function doesQuestionNeedImageCheck(q: unknown): boolean {
  if (!q || typeof q !== 'object') return false;
  const img = extractQuestionImageUrl(q);
  if (img) {
    return isLocalOnlyExamImagePackUrl(img) || isEphemeralDiskImageUrl(img);
  }
  const rec = q as Record<string, unknown>;
  const qText = String(rec.questionText ?? rec.question ?? rec.text ?? '');
  return isImageReferenceQuestionText(qText);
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

function loadPackFromLocalStorage(_packId: string): string[] | null {
  return null;
}

function savePackToLocalStorage(packId: string, images: string[]) {
  // Store large image packs strictly in Cache Storage + IndexedDB + memoryCache so localStorage 5MB quota is NEVER starved.
  void savePackToCacheStorage(packId, images);
  void savePackToIdb(packId, images);
}

export async function clearExamImageMemoryAndIdb(): Promise<void> {
  memoryPackCache.clear();
  inFlightPackLoads.clear();
  negativePackCache.clear();
  loggedDiagnosticKeys.clear();
  unsyncedPackIdsMemory.clear();
  unsyncedPackPayloadsMemory.clear();
  confirmedSyncedPackIdsMemory.clear();
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(NEGATIVE_CACHE_SESSION_KEY);
  } catch {}
  try {
    if ('caches' in window) {
      await window.caches.delete(CACHE_STORAGE_BUCKET);
    }
  } catch {}
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_STORAGE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
  try {
    const database = await openExamImageIdb();
    if (database) {
      await new Promise<void>((resolve) => {
        try {
          const tx = database.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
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
  } catch {}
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
  let trimmed = rawUrl.trim().replace(/^["']|["']$/g, '').replace(/&amp;/gi, '&');
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'none' || lower === 'n/a') {
    return '';
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith(PACK_PREFIX)) {
    return trimmed;
  }
  // Detect raw unprefixed base64 payloads (especially `/9j/` JPEG base64 which starts with `/`)
  if (/^\/9j\//.test(trimmed)) {
    return `data:image/jpeg;base64,${trimmed}`;
  }
  if (/^iVBORw0/.test(trimmed)) {
    return `data:image/png;base64,${trimmed}`;
  }
  if (/^R0lGOD/.test(trimmed)) {
    return `data:image/gif;base64,${trimmed}`;
  }
  if (/^UklGR/.test(trimmed)) {
    return `data:image/webp;base64,${trimmed}`;
  }
  if (/^PHN2Zy/.test(trimmed)) {
    return `data:image/svg+xml;base64,${trimmed}`;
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

export async function getExamImagePackImagesFromIdb(packId: string): Promise<string[] | null> {
  return loadPackFromIdb(packId);
}

/**
 * Strictly local-only image URL resolver (0 Firestore reads).
 * Checks Memory -> Cache Storage -> IndexedDB for fbpack:// references.
 * Returns null if a pack is not yet cached locally.
 */
export async function getCachedExamImageUrlLocalOnly(rawUrl?: string | null): Promise<string | null> {
  const normalized = normalizeRawQuestionImageUrl(rawUrl);
  if (!normalized) return null;

  if (normalized.startsWith('data:image/')) {
    return normalized;
  }

  const parsed = parseExamImagePackUrl(normalized);
  if (parsed) {
    const memHit = memoryPackCache.get(parsed.packId);
    if (memHit && memHit[parsed.index] && isValidImageSource(memHit[parsed.index])) {
      return memHit[parsed.index];
    }

    const lsHit = loadPackFromLocalStorage(parsed.packId);
    if (lsHit && lsHit.length > 0) {
      memoryPackCache.set(parsed.packId, lsHit);
      const slot = lsHit[parsed.index];
      if (slot && isValidImageSource(slot)) return slot;
      return null;
    }

    const cacheStorageHit = await loadPackFromCacheStorage(parsed.packId);
    if (cacheStorageHit && cacheStorageHit.length > 0) {
      memoryPackCache.set(parsed.packId, cacheStorageHit);
      const slot = cacheStorageHit[parsed.index];
      if (slot && isValidImageSource(slot)) return slot;
      return null;
    }

    const idbHit = await loadPackFromIdb(parsed.packId);
    if (idbHit && idbHit.length > 0) {
      memoryPackCache.set(parsed.packId, idbHit);
      const slot = idbHit[parsed.index];
      if (slot && isValidImageSource(slot)) return slot;
      return null;
    }

    return null;
  }

  return isValidImageSource(normalized) ? normalized : null;
}

function unwrapImageCandidate(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') {
    return normalizeRawQuestionImageUrl(val);
  }
  if (Array.isArray(val)) {
    for (const entry of val) {
      const resolved = unwrapImageCandidate(entry);
      if (resolved) return resolved;
    }
    return '';
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const nested =
      obj.url ||
      obj.src ||
      obj.secure_url ||
      obj.imageUrl ||
      obj.dataUrl ||
      obj.base64 ||
      obj.fileUrl ||
      obj.link ||
      obj.href ||
      obj.path;
    if (typeof nested === 'string') {
      return normalizeRawQuestionImageUrl(nested);
    }
  }
  return '';
}

function extractInlineImageFromText(textVal: unknown): string {
  if (typeof textVal !== 'string' || !textVal) return '';
  // 1. HTML <img src="...">
  const htmlMatch = /<img[^>]+src=["']([^"']+)["']/i.exec(textVal);
  if (htmlMatch && htmlMatch[1]) {
    const resolved = normalizeRawQuestionImageUrl(htmlMatch[1]);
    if (resolved) return resolved;
  }
  // 2. Markdown ![alt](url)
  const mdMatch = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(textVal);
  if (mdMatch && mdMatch[1]) {
    const resolved = normalizeRawQuestionImageUrl(mdMatch[1]);
    if (resolved) return resolved;
  }
  // 3. Inline data:image/... URI
  const dataUriMatch = /(data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+)/i.exec(textVal);
  if (dataUriMatch && dataUriMatch[1]) {
    return dataUriMatch[1];
  }
  return '';
}

/**
 * Extracts and normalizes a question image URL from any legacy, alternate, or current field name.
 */
export function extractQuestionImageUrl(rawQuestion: unknown): string {
  if (!rawQuestion) return '';
  if (typeof rawQuestion === 'string') {
    const trimmed = rawQuestion.trim();
    if (trimmed.startsWith('<img') || trimmed.includes('![')) {
      const fromMarkup = extractInlineImageFromText(trimmed);
      if (fromMarkup) return fromMarkup;
    }
    return normalizeRawQuestionImageUrl(trimmed);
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
    q.imgData,
    q.imageData,
    q.photo,
    q.photoUrl,
    q.picture,
    q.pictureUrl,
    q.pic,
    q.picUrl,
    q.imgSrc,
    q.figure,
    q.figureUrl,
    q.diagram,
    q.diagramUrl,
    q.mediaUrl,
    q.fileUrl,
    q.imageLink,
    q.attachment,
    q.attachments,
    q.images,
    q.media,
    q.src,
    q.url,
  ];
  for (const c of candidates) {
    const resolved = unwrapImageCandidate(c);
    if (resolved) return resolved;
  }
  // Fallback: extract embedded <img>, markdown image, or base64 URI from question text or explanation
  const textSources = [q.questionText, q.question, q.text, q.explanation];
  for (const txt of textSources) {
    const embedded = extractInlineImageFromText(txt);
    if (embedded) return embedded;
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
    ...(r.section === 'كمي' || r.section === 'لفظي' ? { section: r.section } : {}),
    ...(typeof r.sourceTitle === 'string' && r.sourceTitle.trim() ? { sourceTitle: r.sourceTitle.trim() } : {}),
  };
}

export function normalizeExamQuestionsList(list: unknown): ExamQuestion[] {
  if (typeof list === 'string') {
    try {
      const parsed = JSON.parse(list);
      if (Array.isArray(parsed)) {
        return parsed.map((q, idx) => normalizeExamQuestion(q, idx));
      }
    } catch {}
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.map((q, idx) => normalizeExamQuestion(q, idx));
}

function rewriteViewerImageUrl(raw: string): string {
  const driveFileMatch = /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(raw);
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${driveFileMatch[1]}`;
  }
  const driveOpenMatch = /drive\.google\.com\/open\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i.exec(raw);
  if (driveOpenMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${driveOpenMatch[1]}`;
  }
  if (/dropbox\.com\//i.test(raw) && !raw.includes('raw=1')) {
    return raw.includes('?') ? `${raw.replace(/[?&]dl=0/g, '')}&raw=1` : `${raw}?raw=1`;
  }
  return raw;
}

function shouldPreferImageProxy(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (lower.startsWith('http://')) return true;
  if (lower.includes('drive.google.com/') || lower.includes('docs.google.com/') || lower.includes('dropbox.com/')) {
    return true;
  }
  return false;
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
    const rewritten = rewriteViewerImageUrl(clean);
    return `/api/proxy?kind=image&url=${encodeURIComponent(rewritten)}`;
  }
  return null;
}

export async function loadExamImagePack(
  packId: string,
  options: { forceRefresh?: boolean } = {}
): Promise<string[] | null> {
  const { forceRefresh = false } = options;

  if (!forceRefresh) {
    const memHit = memoryPackCache.get(packId);
    if (memHit && memHit.length > 0) return memHit;

    const lsHit = loadPackFromLocalStorage(packId);
    if (lsHit && lsHit.length > 0) {
      memoryPackCache.set(packId, lsHit);
      return lsHit;
    }

    const cacheStorageHit = await loadPackFromCacheStorage(packId);
    if (cacheStorageHit && cacheStorageHit.length > 0) {
      memoryPackCache.set(packId, cacheStorageHit);
      void savePackToIdb(packId, cacheStorageHit);
      return cacheStorageHit;
    }

    const idbHit = await loadPackFromIdb(packId);
    if (idbHit && idbHit.length > 0) {
      memoryPackCache.set(packId, idbHit);
      void savePackToCacheStorage(packId, idbHit);
      return idbHit;
    }

    if (packId.startsWith('local_')) {
      setNegativePackFailure(packId, 'local_only');
      return null;
    }

    const negHit = getNegativePackFailure(packId);
    if (negHit) {
      return null;
    }
  } else {
    negativePackCache.delete(packId);
    persistNegativeCacheStore();
    if (packId.startsWith('local_')) {
      const localIdb = await loadPackFromIdb(packId);
      if (localIdb && localIdb.length > 0) {
        memoryPackCache.set(packId, localIdb);
        return localIdb;
      }
      setNegativePackFailure(packId, 'local_only');
      return null;
    }
  }

  const existingPromise = inFlightPackLoads.get(packId);
  if (existingPromise) return existingPromise;

  const ref = doc(db, 'exam_image_packs', packId);

  const promise = (async (): Promise<string[] | null> => {
    try {
      // 1. Always check Firestore IndexedDB cache first (0 server reads)
      if (!forceRefresh) {
        try {
          const cachedSnap = await getDocFromCache(ref);
          if (cachedSnap && cachedSnap.exists()) {
            const cachedData = cachedSnap.data();
            const cachedImages = Array.isArray(cachedData?.images)
              ? cachedData.images.map((s: any) => String(s || ''))
              : [];
            if (cachedImages.length > 0) {
              memoryPackCache.set(packId, cachedImages);
              savePackToLocalStorage(packId, cachedImages);
              confirmedSyncedPackIdsMemory.add(packId);
              return cachedImages;
            }
          }
        } catch {}
      }

      if (isQuotaExceededActive()) {
        setNegativePackFailure(packId, 'quota');
        return null;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setNegativePackFailure(packId, 'offline');
        return null;
      }

      const fetchServerPack = async (timeoutMs: number): Promise<{ snap: any; err: any }> => {
        let timerId: number | null = null;
        try {
          const timerPromise = new Promise<null>((resolve) => {
            timerId = window.setTimeout(() => resolve(null), timeoutMs);
          });
          const snap = await Promise.race([
            getDocFromServer(ref),
            timerPromise,
          ]);
          return { snap, err: null };
        } catch (err) {
          return { snap: null, err };
        } finally {
          if (timerId !== null) window.clearTimeout(timerId);
        }
      };

      // Primary server read
      let attempt = await fetchServerPack(7500);
      const errCode = String(attempt.err?.code || '').toLowerCase();

      if (isQuotaExceededError(attempt.err) || errCode.includes('resource-exhausted')) {
        handleFirestoreError(attempt.err, OperationType.GET, `exam_image_packs/${packId}`);
        setNegativePackFailure(packId, 'quota');
        return null;
      }

      if (errCode.includes('permission-denied')) {
        setNegativePackFailure(packId, 'permission');
        logExamImageDiagnosticOnce(`pack_perm_${packId}`, { packId, reason: 'permission', error: errCode });
        return null;
      }

      // Single progressive backoff retry (900ms) ONLY for transient network/timeout failure
      const shouldRetryOnce =
        !attempt.snap &&
        !errCode.includes('not-found') &&
        typeof navigator !== 'undefined' &&
        navigator.onLine !== false &&
        !isQuotaExceededActive();

      if (shouldRetryOnce) {
        await new Promise((r) => window.setTimeout(r, 900));
        attempt = await fetchServerPack(7500);
        const retryCode = String(attempt.err?.code || '').toLowerCase();
        if (isQuotaExceededError(attempt.err) || retryCode.includes('resource-exhausted')) {
          handleFirestoreError(attempt.err, OperationType.GET, `exam_image_packs/${packId}`);
          setNegativePackFailure(packId, 'quota');
          return null;
        }
      }

      if (!attempt.snap) {
        const finalCode = String(attempt.err?.code || '').toLowerCase();
        const reason: ExamImageFailureReason = finalCode.includes('not-found')
          ? 'missing_pack'
          : finalCode.includes('permission-denied')
          ? 'permission'
          : 'network';
        setNegativePackFailure(packId, reason, finalCode || 'timeout');
        logExamImageDiagnosticOnce(`pack_fail_${packId}`, { packId, reason, error: finalCode || 'timeout' });
        return null;
      }

      if (!attempt.snap.exists()) {
        setNegativePackFailure(packId, 'missing_pack', 'doc-not-found');
        logExamImageDiagnosticOnce(`pack_missing_${packId}`, { packId, reason: 'missing_pack' });
        return null;
      }

      const data = attempt.snap.data();
      const images = Array.isArray(data?.images) ? data.images.map((s: any) => String(s || '')) : [];
      if (images.length === 0) {
        setNegativePackFailure(packId, 'missing_slot', 'empty-pack');
        logExamImageDiagnosticOnce(`pack_empty_${packId}`, { packId, reason: 'missing_slot' });
        return null;
      }

      negativePackCache.delete(packId);
      persistNegativeCacheStore();
      memoryPackCache.set(packId, images);
      savePackToLocalStorage(packId, images);
      confirmedSyncedPackIdsMemory.add(packId);
      return images;
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.GET, `exam_image_packs/${packId}`);
        setNegativePackFailure(packId, 'quota');
      } else {
        setNegativePackFailure(packId, 'network', String(err?.code || err?.message || 'unknown'));
        logExamImageDiagnosticOnce(`pack_exc_${packId}`, { packId, error: String(err?.code || err?.message || err) });
      }
      return null;
    } finally {
      inFlightPackLoads.delete(packId);
    }
  })();

  inFlightPackLoads.set(packId, promise);
  return promise;
}

export async function resolveExamImageDetailed(
  url?: string | null,
  options: { forceRefresh?: boolean } = {}
): Promise<{ resolvedUrl: string; failureReason: ExamImageFailureReason | null }> {
  const clean = normalizeRawQuestionImageUrl(url);
  if (!clean) return { resolvedUrl: '', failureReason: null };
  const parsed = parseExamImagePackUrl(clean);
  if (!parsed) {
    return isValidImageSource(clean)
      ? { resolvedUrl: clean, failureReason: null }
      : { resolvedUrl: '', failureReason: 'invalid_url' };
  }

  const images = await loadExamImagePack(parsed.packId, options);
  if (!images) {
    const neg = getNegativePackFailure(parsed.packId);
    return {
      resolvedUrl: '',
      failureReason: neg?.reason || (parsed.packId.startsWith('local_') ? 'local_only' : 'missing_pack'),
    };
  }
  const slot = images[parsed.index];
  if (!slot || !isValidImageSource(slot)) {
    logExamImageDiagnosticOnce(`slot_${parsed.packId}_${parsed.index}`, {
      packId: parsed.packId,
      index: parsed.index,
      reason: 'missing_slot',
    });
    return { resolvedUrl: '', failureReason: 'missing_slot' };
  }
  return { resolvedUrl: slot, failureReason: null };
}

export async function resolveExamImageUrl(
  url?: string | null,
  options: { forceRefresh?: boolean } = {}
): Promise<string> {
  const res = await resolveExamImageDetailed(url, options);
  return res.resolvedUrl;
}

export function getPackFailureReason(url?: string | null): ExamImageFailureReason | null {
  const parsed = url ? parseExamImagePackUrl(url) : null;
  if (!parsed) return null;
  const neg = getNegativePackFailure(parsed.packId);
  if (neg) return neg.reason;
  if (parsed.packId.startsWith('local_')) return 'local_only';
  return null;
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
): Promise<{
  urls: string[];
  allSyncedToFirestore: boolean;
  unsyncedPackIds: string[];
  lastErrorCode?: string;
  lastErrorUserMessage?: string;
}> {
  // Ensure every image fits safely within compact target budget (~125KB) before batching into Firestore packs
  const compressedDataUrls: string[] = [];
  for (let i = 0; i < dataUrls.length; i++) {
    const compressed = await compressInlineExamImageDataUrl(dataUrls[i], 125_000);
    compressedDataUrls.push(compressed);
  }

  const MAX_DOC_BYTES = 160 * 1024; // compact fast writes well below Firestore 1 MiB ceiling & batch caps
  const MAX_ITEMS_PER_PACK = 8;

  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = 0;

  for (const dataUrl of compressedDataUrls) {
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

  const resolvedUrlsByChunk: string[][] = new Array(chunks.length);
  const unsyncedPackIds: string[] = [];
  let lastErrorCode: string | undefined;
  let lastErrorUserMessage: string | undefined;
  const baseStamp = Date.now();
  let uploadedCount = 0;

  let quotaStopped = false;
  const uploadSingleChunk = async (cIdx: number): Promise<void> => {
    const packImages = chunks[cIdx];
    const packId = `pack_${baseStamp}_${cIdx}_${Math.random().toString(36).slice(2, 7)}`;
    const packPayload = {
      id: packId,
      images: packImages,
      count: packImages.length,
      createdAt: new Date().toISOString(),
    };

    memoryPackCache.set(packId, packImages);
    unsyncedPackPayloadsMemory.set(packId, packPayload);
    void savePackToCacheStorage(packId, packImages);
    await savePackToIdb(packId, packImages);

    if (quotaStopped || isQuotaExceededActive()) {
      lastErrorCode = 'resource-exhausted';
      lastErrorUserMessage =
        'تم تجاوز حصة الكتابة اليومية في Firestore. تم حفظ الصور محلياً ولن تُمسح.';
      unsyncedPackIds.push(packId);
      unsyncedPackIdsMemory.add(packId);
      queuePendingCatalogDoc('exam_image_packs', packId, packPayload, false);
      resolvedUrlsByChunk[cIdx] = packImages.map((_, itemIdx) => `${PACK_PREFIX}${packId}/${itemIdx}`);
      uploadedCount += packImages.length;
      onProgress?.(uploadedCount, compressedDataUrls.length);
      return;
    }

    let writeRes: ResilientWriteResult = await runResilientFirestoreWrite(
      () => setDoc(doc(db, 'exam_image_packs', packId), packPayload),
      OperationType.WRITE,
      `exam_image_packs/${packId}`,
      14000
    );

    if (!writeRes.synced && !writeRes.quotaExceeded && !writeRes.offline) {
      await new Promise((r) => window.setTimeout(r, 450));
      writeRes = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'exam_image_packs', packId), packPayload),
        OperationType.WRITE,
        `exam_image_packs/${packId}`,
        16000
      );
    }

    if (!writeRes.synced) {
      if (writeRes.quotaExceeded) {
        quotaStopped = true;
      }
      const formatted = formatFirestoreSyncError(writeRes);
      lastErrorCode = formatted.code;
      lastErrorUserMessage = formatted.userMessage;
      console.error('[ExamImagePack] Failed to upload pack:', {
        packId,
        imagesCount: packImages.length,
        approxKB: Math.round(JSON.stringify(packPayload).length / 1024),
        code: formatted.code,
        message: formatted.rawMessage,
      });
      unsyncedPackIds.push(packId);
      unsyncedPackIdsMemory.add(packId);
      queuePendingCatalogDoc('exam_image_packs', packId, packPayload, false);
    } else {
      unsyncedPackIdsMemory.delete(packId);
      unsyncedPackPayloadsMemory.delete(packId);
      confirmedSyncedPackIdsMemory.add(packId);
      removeQueuedCatalogDoc('exam_image_packs', packId);
    }

    resolvedUrlsByChunk[cIdx] = packImages.map((_, itemIdx) => `${PACK_PREFIX}${packId}/${itemIdx}`);
    uploadedCount += packImages.length;
    onProgress?.(uploadedCount, compressedDataUrls.length);
  };

  // Upload 2 packs concurrently for speed without saturating Firestore connection
  for (let i = 0; i < chunks.length; i += 2) {
    const pair = [uploadSingleChunk(i)];
    if (i + 1 < chunks.length) {
      pair.push(uploadSingleChunk(i + 1));
    }
    await Promise.all(pair);
  }

  const resolvedUrls = resolvedUrlsByChunk.flat();

  return {
    urls: resolvedUrls,
    allSyncedToFirestore: unsyncedPackIds.length === 0,
    unsyncedPackIds,
    ...(lastErrorCode ? { lastErrorCode } : {}),
    ...(lastErrorUserMessage ? { lastErrorUserMessage } : {}),
  };
}

export async function saveCompressedExamImagePacks(
  dataUrls: string[],
  onProgress?: (done: number, total: number) => void
): Promise<string[]> {
  const res = await saveCompressedExamImagePacksDetailed(dataUrls, onProgress);
  return res.urls;
}

/**
 * Verifies and commits any previously-packed or pending `fbpack://` packs referenced in `questions`
 * so PDF-cropped or manually saved exams NEVER reference an unpersisted Firestore pack doc.
 */
export async function ensureExamImagePacksCommitted(
  questions: ExamQuestion[]
): Promise<{
  allSynced: boolean;
  missingPackIds: string[];
  lastErrorCode?: string;
  lastErrorUserMessage?: string;
}> {
  if (!Array.isArray(questions) || questions.length === 0) {
    return { allSynced: true, missingPackIds: [] };
  }
  const uniquePackIds = new Set<string>();
  for (const q of questions) {
    const url = extractQuestionImageUrl(q);
    if (!url) continue;
    const parsed = parseExamImagePackUrl(url);
    if (parsed && !parsed.packId.startsWith('local_')) {
      uniquePackIds.add(parsed.packId);
    }
  }
  if (uniquePackIds.size === 0) {
    return { allSynced: true, missingPackIds: [] };
  }

  const missingPackIds: string[] = [];
  let lastErrorCode: string | undefined;
  let lastErrorUserMessage: string | undefined;
  for (const packId of uniquePackIds) {
    if (confirmedSyncedPackIdsMemory.has(packId) && !unsyncedPackIdsMemory.has(packId)) {
      continue;
    }
    if (isQuotaExceededActive()) {
      lastErrorCode = 'resource-exhausted';
      lastErrorUserMessage =
        'تم تجاوز حصة الكتابة اليومية في Firestore. تم حفظ بيانات الاختبار محلياً ولن تُمسح.';
      missingPackIds.push(packId);
      continue;
    }

    const memPayload = unsyncedPackPayloadsMemory.get(packId);
    const localImages =
      memPayload?.images || memoryPackCache.get(packId) || (await loadPackFromIdb(packId));

    if (unsyncedPackIdsMemory.has(packId) && localImages && localImages.length > 0) {
      const payload = memPayload || {
        id: packId,
        images: localImages,
        count: localImages.length,
        createdAt: new Date().toISOString(),
      };
      let res = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'exam_image_packs', packId), payload),
        OperationType.WRITE,
        `exam_image_packs/${packId}`,
        14000
      );
      if (!res.synced && !res.quotaExceeded && !res.offline) {
        await new Promise((r) => window.setTimeout(r, 450));
        res = await runResilientFirestoreWrite(
          () => setDoc(doc(db, 'exam_image_packs', packId), payload),
          OperationType.WRITE,
          `exam_image_packs/${packId}`,
          16000
        );
      }
      if (res.synced) {
        unsyncedPackIdsMemory.delete(packId);
        unsyncedPackPayloadsMemory.delete(packId);
        confirmedSyncedPackIdsMemory.add(packId);
        removeQueuedCatalogDoc('exam_image_packs', packId);
      } else {
        const formatted = formatFirestoreSyncError(res);
        lastErrorCode = formatted.code;
        lastErrorUserMessage = formatted.userMessage;
        console.error('[ExamImagePack] Failed committing pending pack:', {
          packId,
          code: formatted.code,
          message: formatted.rawMessage,
        });
        missingPackIds.push(packId);
        if (res.quotaExceeded) break;
      }
      continue;
    }

    const remoteLoaded = await loadExamImagePack(packId);
    if (remoteLoaded && remoteLoaded.length > 0) {
      confirmedSyncedPackIdsMemory.add(packId);
      unsyncedPackIdsMemory.delete(packId);
      unsyncedPackPayloadsMemory.delete(packId);
      removeQueuedCatalogDoc('exam_image_packs', packId);
      continue;
    }
    if (localImages && localImages.length > 0 && !isQuotaExceededActive()) {
      const payload = {
        id: packId,
        images: localImages,
        count: localImages.length,
        createdAt: new Date().toISOString(),
      };
      const res = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'exam_image_packs', packId), payload),
        OperationType.WRITE,
        `exam_image_packs/${packId}`,
        14000
      );
      if (res.synced) {
        confirmedSyncedPackIdsMemory.add(packId);
        unsyncedPackIdsMemory.delete(packId);
        unsyncedPackPayloadsMemory.delete(packId);
        removeQueuedCatalogDoc('exam_image_packs', packId);
        continue;
      }
      const formatted = formatFirestoreSyncError(res);
      lastErrorCode = formatted.code;
      lastErrorUserMessage = formatted.userMessage;
      console.error('[ExamImagePack] Failed restoring missing pack:', {
        packId,
        code: formatted.code,
        message: formatted.rawMessage,
      });
      if (res.quotaExceeded) {
        missingPackIds.push(packId);
        break;
      }
    }

    if (unsyncedPackIdsMemory.has(packId)) {
      missingPackIds.push(packId);
    }
  }

  return {
    allSynced: missingPackIds.length === 0,
    missingPackIds,
    ...(lastErrorCode ? { lastErrorCode } : {}),
    ...(lastErrorUserMessage ? { lastErrorUserMessage } : {}),
  };
}

/**
 * Pre-warms unique `fbpack://` Firestore packs referenced across an exam's questions
 * using deduplicated single-doc reads (cached permanently in memory + IndexedDB + localStorage).
 * Returns false if any referenced pack could not be found / had a missing slot.
 */
export async function prewarmExamImagePacks(questions: ExamQuestion[]): Promise<boolean> {
  if (!Array.isArray(questions) || questions.length === 0) return true;
  const packChecks = new Map<string, number[]>();
  for (const q of questions) {
    const url = extractQuestionImageUrl(q);
    if (!url) continue;
    const parsed = parseExamImagePackUrl(url);
    if (!parsed) continue;
    const list = packChecks.get(parsed.packId) || [];
    list.push(parsed.index);
    packChecks.set(parsed.packId, list);
  }
  if (packChecks.size === 0) return true;

  let allOk = true;
  await Promise.all(
    Array.from(packChecks.entries()).map(async ([packId, indices]) => {
      const images = await loadExamImagePack(packId);
      if (!images || images.length === 0) {
        allOk = false;
        return;
      }
      for (const idx of indices) {
        if (!images[idx]) {
          allOk = false;
          break;
        }
      }
    })
  );
  return allOk;
}

/**
 * Compresses any oversized inline DataURL image with solid white canvas fill
 * (prevents transparent PNG blackouts and keeps packs fast/compact).
 */
export async function compressInlineExamImageDataUrl(dataUrl: string, maxBytes = 250_000): Promise<string> {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  if (dataUrl.length <= maxBytes && !dataUrl.startsWith('data:image/png')) {
    return dataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const origWidth = img.naturalWidth || img.width || 800;
        const origHeight = img.naturalHeight || img.height || 600;
        const dimSteps = [1100, 900, 720, 560];
        const qualitySteps = [0.8, 0.68, 0.56, 0.44];
        let bestOut = '';

        for (let step = 0; step < dimSteps.length; step++) {
          const maxDim = dimSteps[step];
          let width = origWidth;
          let height = origHeight;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const out = canvas.toDataURL('image/jpeg', qualitySteps[step]);
          if (!bestOut || out.length < bestOut.length) {
            bestOut = out;
          }
          if (out.length <= maxBytes) {
            resolve(out);
            return;
          }
        }
        resolve(bestOut && bestOut.length < dataUrl.length ? bestOut : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function tryFetchUploadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;
    const resp = await fetch(url, controller ? { signal: controller.signal } : undefined).finally(() => {
      if (timer !== null) window.clearTimeout(timer);
    });
    if (!resp.ok) return null;
    const cType = resp.headers.get('content-type') || '';
    if (!cType.startsWith('image/')) return null;
    const blob = await resp.blob();
    const rawDataUrl = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result || ''));
      fr.onerror = () => rej(new Error('read error'));
      fr.readAsDataURL(blob);
    });
    if (!rawDataUrl.startsWith('data:image/')) return null;
    return compressInlineExamImageDataUrl(rawDataUrl);
  } catch {
    return null;
  }
}

export function examNeedsCloudImageMigration(exam: ContentItem): boolean {
  if (!exam || exam.type !== 'exam' || exam.isExternal || !Array.isArray(exam.questions)) {
    return false;
  }
  return exam.questions.some((rawQ) => {
    const qAny = rawQ as unknown as Record<string, unknown>;
    const extracted = extractQuestionImageUrl(rawQ);
    const canonical = typeof qAny?.imageUrl === 'string' ? qAny.imageUrl.trim() : '';
    if (extracted && extracted !== canonical) return true;
    if (extracted.startsWith('data:image/')) return true;
    if (isLocalOnlyExamImagePackUrl(extracted)) return true;
    if (isEphemeralDiskImageUrl(extracted)) return true;
    return false;
  });
}

export interface PreparedExamCloudSaveResult {
  exam: ContentItem;
  changed: boolean;
  packedImagesCount: number;
  brokenQuestionNumbers: number[];
  allPacksSynced: boolean;
  packErrorCode?: string;
  packErrorUserMessage?: string;
  payloadBytes: number;
}

/**
 * Shared canonical pipeline for saving or migrating ANY exam across ANY course/section:
 * - Normalizes legacy/alternate image fields and embedded HTML/markdown images
 * - Recovers browser-local `fbpack://local_` & reachable `/uploads/...` URLs
 * - Compresses & packs ALL `data:image/` payloads permanently into Firestore `exam_image_packs`
 * - Reports any unrecoverable broken legacy question numbers accurately
 */
export async function prepareExamForCloudSave(
  exam: ContentItem,
  options: { rawQuestions?: ExamQuestion[] } = {}
): Promise<PreparedExamCloudSaveResult> {
  const sourceQuestions = Array.isArray(options.rawQuestions)
    ? options.rawQuestions
    : Array.isArray(exam.questions)
    ? exam.questions
    : [];

  const originalNormalized = normalizeExamQuestionsList(sourceQuestions);
  const brokenQuestionNumbers: number[] = [];
  let hasStructuralDiff = false;

  const recoveredQuestions: ExamQuestion[] = await Promise.all(
    sourceQuestions.map(async (rawQ, idx) => {
      const nq = originalNormalized[idx] || normalizeExamQuestion(rawQ, idx);
      const rawRecord = rawQ as unknown as Record<string, unknown>;
      const rawStoredUrl = typeof rawRecord?.imageUrl === 'string' ? rawRecord.imageUrl.trim() : '';
      let image = extractQuestionImageUrl(rawQ);
      if (image !== rawStoredUrl) {
        hasStructuralDiff = true;
      }

      if (image && isLocalOnlyExamImagePackUrl(image)) {
        const resolvedLocal = await resolveExamImageUrl(image);
        if (resolvedLocal && resolvedLocal.startsWith('data:image/')) {
          image = await compressInlineExamImageDataUrl(resolvedLocal);
          hasStructuralDiff = true;
        } else if (resolvedLocal) {
          image = resolvedLocal;
          hasStructuralDiff = true;
        } else {
          brokenQuestionNumbers.push(idx + 1);
          image = '';
          hasStructuralDiff = true;
        }
      } else if (image && isEphemeralDiskImageUrl(image)) {
        const fetchedData = await tryFetchUploadImageAsDataUrl(image);
        if (fetchedData) {
          image = fetchedData;
          hasStructuralDiff = true;
        } else {
          brokenQuestionNumbers.push(idx + 1);
        }
      } else if (image && image.startsWith('data:image/')) {
        image = await compressInlineExamImageDataUrl(image);
      }

      const opts =
        Array.isArray(nq.options) && nq.options.length > 0
          ? nq.options.map((opt, oIdx) => (opt || '').trim() || `الخيار ${['أ', 'ب', 'ج', 'د'][oIdx] || oIdx + 1}`)
          : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];
      const rawCorrectIdx =
        typeof nq.correctOptionIndex === 'number' && Number.isFinite(nq.correctOptionIndex)
          ? Math.floor(nq.correctOptionIndex)
          : 0;
      const safeCorrectIdx =
        rawCorrectIdx >= 0 && rawCorrectIdx < opts.length ? rawCorrectIdx : 0;

      return {
        id: String(nq.id || `q_${idx + 1}`).slice(0, 120),
        questionText: String(nq.questionText || '').trim().slice(0, 4000),
        imageUrl: String(image || ''),
        options: opts.map((o) => String(o || '').slice(0, 1000)),
        correctOptionIndex: safeCorrectIdx,
        explanation: String(nq.explanation || '').slice(0, 4000),
        ...(nq.difficulty ? { difficulty: String(nq.difficulty).slice(0, 40) } : {}),
      };
    })
  );

  let finalQuestions: ExamQuestion[] =
    recoveredQuestions.length > 0
      ? recoveredQuestions
      : [
          {
            id: 'q_1',
            questionText: 'سؤال رقم 1',
            imageUrl: '',
            options: ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'],
            correctOptionIndex: 0,
            explanation: '',
          },
        ];

  const inlineIndices: number[] = [];
  const inlineDataUrls: string[] = [];
  finalQuestions.forEach((fq, fIdx) => {
    if (fq.imageUrl && fq.imageUrl.startsWith('data:image/')) {
      inlineIndices.push(fIdx);
      inlineDataUrls.push(fq.imageUrl);
    }
  });

  let packedImagesCount = 0;
  let allPacksSynced = true;
  let packErrorCode: string | undefined;
  let packErrorUserMessage: string | undefined;
  if (inlineDataUrls.length > 0) {
    try {
      const packResult = await saveCompressedExamImagePacksDetailed(inlineDataUrls);
      allPacksSynced = packResult.allSyncedToFirestore;
      if (packResult.lastErrorCode) packErrorCode = packResult.lastErrorCode;
      if (packResult.lastErrorUserMessage) packErrorUserMessage = packResult.lastErrorUserMessage;
      packedImagesCount = inlineDataUrls.length;
      hasStructuralDiff = true;
      finalQuestions = finalQuestions.map((fq, fIdx) => {
        const pos = inlineIndices.indexOf(fIdx);
        return pos >= 0 && packResult.urls[pos] ? { ...fq, imageUrl: packResult.urls[pos] } : fq;
      });
    } catch (packErr) {
      allPacksSynced = false;
      const formatted = formatFirestoreSyncError(packErr);
      packErrorCode = formatted.code;
      packErrorUserMessage = formatted.userMessage;
      console.error('[ExamUpload] Packing inline exam images failed:', formatted);
    }
  }

  // Verify any pre-packed fbpack:// URLs (e.g. from PDF crop importer or re-saved exams) are committed in Firestore
  const hasPackUrls = finalQuestions.some((fq) => isExamImagePackUrl(fq.imageUrl));
  if (hasPackUrls) {
    const verifyRes = await ensureExamImagePacksCommitted(finalQuestions);
    if (!verifyRes.allSynced) {
      allPacksSynced = false;
      if (!packErrorCode && verifyRes.lastErrorCode) packErrorCode = verifyRes.lastErrorCode;
      if (!packErrorUserMessage && verifyRes.lastErrorUserMessage) {
        packErrorUserMessage = verifyRes.lastErrorUserMessage;
      }
    }
  }

  finalQuestions = finalQuestions.map((fq, idx) => ({
    ...fq,
    questionText:
      fq.questionText || (fq.imageUrl ? `سؤال رقم ${idx + 1} (انظر الصورة المرفقة)` : `سؤال رقم ${idx + 1}`),
  }));

  const updatedExam: ContentItem = {
    ...exam,
    questions: finalQuestions,
    ...(hasStructuralDiff ? { updatedAt: new Date().toISOString() } : {}),
  };

  let payloadBytes = 0;
  try {
    const json = JSON.stringify(updatedExam);
    payloadBytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(json).length : json.length * 2;
  } catch {}

  return {
    exam: updatedExam,
    changed: hasStructuralDiff,
    packedImagesCount,
    brokenQuestionNumbers,
    allPacksSynced,
    ...(packErrorCode ? { packErrorCode } : {}),
    ...(packErrorUserMessage ? { packErrorUserMessage } : {}),
    payloadBytes,
  };
}

function getSyncCachedPackImage(normalizedRaw: string): { hit: boolean; resolvedUrl: string } {
  if (!normalizedRaw) return { hit: true, resolvedUrl: '' };
  const parsed = parseExamImagePackUrl(normalizedRaw);
  if (!parsed) return { hit: true, resolvedUrl: normalizedRaw };
  const mem = memoryPackCache.get(parsed.packId);
  if (mem && mem[parsed.index]) {
    return { hit: true, resolvedUrl: mem[parsed.index] };
  }
  const ls = loadPackFromLocalStorage(parsed.packId);
  if (ls && ls[parsed.index]) {
    memoryPackCache.set(parsed.packId, ls);
    return { hit: true, resolvedUrl: ls[parsed.index] };
  }
  return { hit: false, resolvedUrl: '' };
}

export function useResolvedExamImageUrl(rawUrl?: string | null, retryTick = 0): {
  resolvedUrl: string;
  isResolving: boolean;
  failureReason: ExamImageFailureReason | null;
} {
  const normalizedRaw = extractQuestionImageUrl(rawUrl);

  const [state, setState] = useState<{
    sourceRaw: string;
    resolvedUrl: string;
    isResolving: boolean;
    failureReason: ExamImageFailureReason | null;
  }>(() => {
    const sync = getSyncCachedPackImage(normalizedRaw);
    const valid = !sync.resolvedUrl || isValidImageSource(sync.resolvedUrl);
    return {
      sourceRaw: normalizedRaw,
      resolvedUrl: sync.hit && valid ? sync.resolvedUrl : '',
      isResolving: !sync.hit,
      failureReason: sync.hit && !valid ? 'invalid_url' : null,
    };
  });

  useEffect(() => {
    let active = true;
    const forceRefresh = retryTick > 0;
    const sync = forceRefresh ? { hit: false, resolvedUrl: '' } : getSyncCachedPackImage(normalizedRaw);

    if (!forceRefresh && sync.hit) {
      const valid = !sync.resolvedUrl || isValidImageSource(sync.resolvedUrl);
      setState({
        sourceRaw: normalizedRaw,
        resolvedUrl: valid ? sync.resolvedUrl : '',
        isResolving: false,
        failureReason: valid ? null : 'invalid_url',
      });
      return () => {
        active = false;
      };
    }

    // Immediately clear any previous question's image when normalizedRaw changes so Q1's image NEVER lingers on Q2
    setState({
      sourceRaw: normalizedRaw,
      resolvedUrl: '',
      isResolving: true,
      failureReason: null,
    });

    resolveExamImageDetailed(normalizedRaw, { forceRefresh }).then(({ resolvedUrl, failureReason }) => {
      if (!active) return;
      setState({
        sourceRaw: normalizedRaw,
        resolvedUrl,
        isResolving: false,
        failureReason,
      });
    });

    return () => {
      active = false;
    };
  }, [normalizedRaw, retryTick]);

  // Synchronous protection on render frame before useEffect runs when switching questions
  if (state.sourceRaw !== normalizedRaw) {
    const sync = getSyncCachedPackImage(normalizedRaw);
    const valid = !sync.resolvedUrl || isValidImageSource(sync.resolvedUrl);
    return {
      resolvedUrl: sync.hit && valid ? sync.resolvedUrl : '',
      isResolving: !sync.hit,
      failureReason: sync.hit && !valid ? 'invalid_url' : null,
    };
  }

  return {
    resolvedUrl: state.resolvedUrl,
    isResolving: state.isResolving,
    failureReason: state.failureReason,
  };
}

interface ExamQuestionImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  fallbackSrc?: string;
  onResolveFailed?: (rawUrl: string, reason?: ExamImageFailureReason) => void;
}

export const ExamQuestionImage: React.FC<ExamQuestionImageProps> = React.memo(
  ({
    src,
    fallbackSrc,
    alt = 'صورة السؤال',
    loading = 'eager',
    decoding = 'async',
    onError,
    onLoad,
    onResolveFailed,
    className = '',
    ...rest
  }) => {
    const normalizedSrc = extractQuestionImageUrl(src);
    const normalizedFallback = extractQuestionImageUrl(fallbackSrc);
    const [retryTick, setRetryTick] = useState(0);
    const reportedFailureKeyRef = React.useRef<string>('');
    const retryTimerRef = React.useRef<number | null>(null);
    const [failedState, setFailedState] = useState<{
      key: string;
      useProxy: boolean;
      useFallback: boolean;
      retriedOnce: boolean;
      failed: boolean;
      reason: ExamImageFailureReason | null;
    }>({
      key: '',
      useProxy: false,
      useFallback: false,
      retriedOnce: false,
      failed: false,
      reason: null,
    });

    useEffect(() => {
      return () => {
        if (retryTimerRef.current !== null) {
          window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }
      };
    }, []);

    const { resolvedUrl, isResolving, failureReason } = useResolvedExamImageUrl(normalizedSrc, retryTick);
    const currentKey = `${normalizedSrc}::${resolvedUrl}::${retryTick}`;
    const stateMatch = failedState.key === currentKey;
    const useProxyFallback = stateMatch ? failedState.useProxy : false;
    const useFallbackSrc = stateMatch ? failedState.useFallback : false;
    const retriedOnce = stateMatch ? failedState.retriedOnce : false;
    const loadFailed = stateMatch ? failedState.failed : false;

    const effectiveSrc = React.useMemo(() => {
      if (useFallbackSrc && normalizedFallback && isValidImageSource(normalizedFallback)) {
        return rewriteViewerImageUrl(normalizedFallback);
      }
      if (!resolvedUrl) return '';
      if (useProxyFallback || shouldPreferImageProxy(resolvedUrl)) {
        return getExternalImageProxyUrl(resolvedUrl) || resolvedUrl;
      }
      return rewriteViewerImageUrl(resolvedUrl);
    }, [resolvedUrl, useProxyFallback, useFallbackSrc, normalizedFallback]);

    const resolvedFailureReason: ExamImageFailureReason =
      (stateMatch && failedState.reason) ||
      failureReason ||
      getPackFailureReason(normalizedSrc) ||
      (normalizedSrc && !isExamImagePackUrl(normalizedSrc) ? 'external_failed' : 'missing_pack');

    useEffect(() => {
      if (
        onResolveFailed &&
        normalizedSrc &&
        !isResolving &&
        (!effectiveSrc || loadFailed) &&
        reportedFailureKeyRef.current !== `${normalizedSrc}::${retryTick}`
      ) {
        reportedFailureKeyRef.current = `${normalizedSrc}::${retryTick}`;
        onResolveFailed(normalizedSrc, resolvedFailureReason);
      }
    }, [effectiveSrc, isResolving, loadFailed, normalizedSrc, onResolveFailed, retryTick, resolvedFailureReason]);

    if (isResolving) {
      return React.createElement(
        'div',
        {
          className: `w-full min-h-[140px] rounded-xl border border-amber-500/15 bg-amber-500/[0.04] flex items-center justify-center text-xs font-bold text-amber-200/75 p-4 ${className}`,
        },
        'جاري تحميل صورة السؤال...'
      );
    }

    if (!effectiveSrc || loadFailed) {
      if (!normalizedSrc) return null;
      const reasonText = getExamImageFailureLabel(resolvedFailureReason);
      const parsedPack = parseExamImagePackUrl(normalizedSrc);
      const diagCode = parsedPack
        ? `حزمة: ${parsedPack.packId.slice(-8)} · شريحة #${parsedPack.index + 1}`
        : '';

      return React.createElement(
        'div',
        {
          className:
            'w-full py-5 px-4 rounded-xl border border-dashed border-amber-500/35 bg-amber-500/[0.07] text-center flex flex-col items-center justify-center gap-2',
          role: 'alert',
        },
        React.createElement(
          'span',
          { className: 'text-xs sm:text-sm font-black text-amber-300' },
          'لم تُعرض صورة هذا السؤال'
        ),
        React.createElement(
          'span',
          { className: 'text-[11px] sm:text-xs font-semibold text-amber-100/80 max-w-md leading-relaxed' },
          reasonText
        ),
        diagCode
          ? React.createElement(
              'span',
              { className: 'text-[10px] font-mono text-amber-200/55', dir: 'ltr' },
              diagCode
            )
          : null,
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
              e.stopPropagation();
              clearNegativePackCacheEntry(normalizedSrc);
              setFailedState({
                key: currentKey,
                useProxy: false,
                useFallback: false,
                retriedOnce: false,
                failed: false,
                reason: null,
              });
              setRetryTick((t) => t + 1);
            },
            className:
              'mt-1 px-3.5 py-2 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-black cursor-pointer transition',
          },
          'إعادة تحميل الصورة'
        )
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
          setFailedState({
            key: currentKey,
            useProxy: useProxyFallback,
            useFallback: useFallbackSrc,
            retriedOnce,
            failed: true,
            reason: isExamImagePackUrl(normalizedSrc) ? 'missing_slot' : 'invalid_url',
          });
          return;
        }
        onLoad?.(e);
      },
      onError: (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
        // 1. Try explicit fallbackSrc once if available
        if (
          !useFallbackSrc &&
          normalizedFallback &&
          normalizedFallback !== resolvedUrl &&
          isValidImageSource(normalizedFallback)
        ) {
          setFailedState({
            key: currentKey,
            useProxy: false,
            useFallback: true,
            retriedOnce,
            failed: false,
            reason: null,
          });
          return;
        }
        // 2. Try same-origin image proxy once for external HTTP(S) URLs
        if (
          !useProxyFallback &&
          !shouldPreferImageProxy(resolvedUrl) &&
          getExternalImageProxyUrl(resolvedUrl)
        ) {
          setFailedState({
            key: currentKey,
            useProxy: true,
            useFallback: useFallbackSrc,
            retriedOnce,
            failed: false,
            reason: null,
          });
          return;
        }
        // 3. Single progressive backoff retry ONLY for external non-data, non-pack transient failures
        if (!retriedOnce && !resolvedUrl.startsWith('data:') && !isExamImagePackUrl(normalizedSrc)) {
          setFailedState({
            key: currentKey,
            useProxy: useProxyFallback,
            useFallback: useFallbackSrc,
            retriedOnce: true,
            failed: false,
            reason: null,
          });
          if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => {
            setRetryTick((t) => t + 1);
          }, 850);
          return;
        }
        // 4. Terminal failure state — never loop!
        const finalReason: ExamImageFailureReason = isExamImagePackUrl(normalizedSrc)
          ? 'missing_slot'
          : 'external_failed';
        logExamImageDiagnosticOnce(`img_err_${normalizedSrc}`, {
          src: normalizedSrc.slice(0, 120),
          reason: finalReason,
          usedProxy: useProxyFallback,
        });
        setFailedState({
          key: currentKey,
          useProxy: useProxyFallback,
          useFallback: useFallbackSrc,
          retriedOnce: true,
          failed: true,
          reason: finalReason,
        });
        onError?.(e);
      },
      ...rest,
    });
  }
);
