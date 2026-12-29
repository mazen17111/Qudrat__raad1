import { createWorker, PSM, Worker } from 'tesseract.js';
import {
  getCachedExamImageUrlLocalOnly,
  isExamImagePackUrl,
  isValidImageSource,
} from './examImagePack';

/**
 * Local-only OCR engine for question images.
 * - Runs Tesseract.js strictly inside a Web Worker (never blocks main UI thread).
 * - Stores extracted Arabic/English/Math text in IndexedDB (100% client-side).
 * - Zero Firestore reads, zero Firestore writes, zero onSnapshot listeners.
 * - Never auto-scans all images on mount; supports explicit start, pause, resume, and clear.
 */

export interface OcrCacheEntry {
  key: string;
  urlKey: string;
  normalizedUrl: string;
  rawText: string;
  normalizedText: string;
  stemText: string;
  confidence: number;
  status: 'ok' | 'empty' | 'error';
  updatedAt: number;
}

export type OcrBatchStatus =
  | 'idle'
  | 'initializing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'error';

export interface OcrProgressSnapshot {
  status: OcrBatchStatus;
  total: number;
  done: number;
  okCount: number;
  emptyCount: number;
  failedCount: number;
  skippedCount: number;
  uncachedCount: number;
  stageMessage: string;
  stageProgress: number; // 0..100 for worker init
  currentLabel: string;
  errorMessage: string;
}

export interface OcrTargetItem {
  key: string;
  imageUrl: string;
  label: string;
}

export interface OcrCacheStats {
  totalCached: number;
  okCount: number;
  emptyCount: number;
  errorCount: number;
}

const OCR_IDB_NAME = 'raad_question_ocr_index_v1';
const OCR_IDB_STORE = 'ocr_entries';
const OCR_IDB_VERSION = 1;
const OCR_META_LS_KEY = 'raad_ocr_index_meta_v1';

const memoryOcrCache = new Map<string, OcrCacheEntry>();
let ocrIdbPromise: Promise<IDBDatabase | null> | null = null;
let ocrIdbLoaded = false;

// Shared single Tesseract Web Worker (reused across batch & single-query OCR to avoid reloading traineddata)
let sharedWorker: Worker | null = null;
let sharedWorkerPromise: Promise<Worker> | null = null;
let activeWorkerLogger: ((stageMessage: string, progressPct: number) => void) | null = null;

// Normalization mirror (kept lightweight and dependency-free to avoid circular imports)
const OCR_ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function normalizeOcrTextInternal(input: string): string {
  if (!input) return '';
  let s = input.replace(/[٠-٩۰-۹]/g, (ch) => OCR_ARABIC_INDIC_MAP[ch] ?? ch);
  s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
  s = s
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  s = s
    .replace(/[×✕✖·]/g, ' * ')
    .replace(/÷/g, ' / ')
    .replace(/[−–—]/g, ' - ')
    .replace(/٪/g, '%')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/[،؛؟?!.:,;'"`()[\]{}_\\|~\-/]+/g, ' ');
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function buildOcrStemPhrase(normalized: string): string {
  if (!normalized) return '';
  return normalized
    .split(' ')
    .filter(Boolean)
    .map((tok) => (tok.length >= 4 && tok.startsWith('ال') ? tok.slice(2) : tok))
    .join(' ');
}

function cleanOcrRawText(raw: string): string {
  if (!raw) return '';
  const cleanedLines = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      // Keep lines containing at least one Arabic letter, Latin letter, or digit
      return /[\u0600-\u06FFa-zA-Z0-9٠-٩۰-۹]/.test(line);
    });
  return cleanedLines.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1800);
}

export function getOcrUrlKey(url: string): string {
  if (!url) return '';
  if (url.startsWith('data:image/')) {
    let h = 2166136261;
    const step = Math.max(1, Math.floor(url.length / 240));
    for (let i = 0; i < url.length; i += step) {
      h ^= url.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `data:${url.length}:${(h >>> 0).toString(36)}`;
  }
  return url.slice(0, 280);
}

function normalizeUrlForOcr(url: string): string {
  const raw = (url || '').trim();
  if (!raw || raw.startsWith('data:image/') || raw.startsWith('blob:')) return '';
  try {
    const parsed = new URL(raw, window.location.origin);
    parsed.hash = '';
    return parsed.href.toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

// ================= INDEXEDDB PERSISTENCE (100% LOCAL) =================

function openOcrIdb(): Promise<IDBDatabase | null> {
  if (ocrIdbPromise) return ocrIdbPromise;
  ocrIdbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(OCR_IDB_NAME, OCR_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OCR_IDB_STORE)) {
          db.createObjectStore(OCR_IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return ocrIdbPromise;
}

function persistOcrMetaSnapshot(): void {
  try {
    let okCount = 0;
    memoryOcrCache.forEach((entry) => {
      if (entry.status === 'ok' && entry.rawText.length > 0) okCount += 1;
    });
    localStorage.setItem(
      OCR_META_LS_KEY,
      JSON.stringify({
        totalCached: memoryOcrCache.size,
        okCount,
        updatedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function preloadOcrCacheFromIdb(): Promise<Map<string, OcrCacheEntry>> {
  if (ocrIdbLoaded) return memoryOcrCache;
  const dbInst = await openOcrIdb();
  if (!dbInst) {
    ocrIdbLoaded = true;
    return memoryOcrCache;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = dbInst.transaction(OCR_IDB_STORE, 'readonly');
      const store = tx.objectStore(OCR_IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as OcrCacheEntry[]) : [];
        list.forEach((entry) => {
          if (entry && entry.key) {
            memoryOcrCache.set(entry.key, entry);
          }
        });
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  ocrIdbLoaded = true;
  return memoryOcrCache;
}

async function saveOcrBatchToIdb(batch: OcrCacheEntry[]): Promise<void> {
  if (batch.length === 0) return;
  const dbInst = await openOcrIdb();
  if (!dbInst) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = dbInst.transaction(OCR_IDB_STORE, 'readwrite');
      const store = tx.objectStore(OCR_IDB_STORE);
      batch.forEach((entry) => {
        store.put(entry);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  persistOcrMetaSnapshot();
}

export async function clearAllOcrCache(): Promise<void> {
  memoryOcrCache.clear();
  try {
    localStorage.removeItem(OCR_META_LS_KEY);
  } catch {
    // Ignore
  }
  const dbInst = await openOcrIdb();
  if (!dbInst) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = dbInst.transaction(OCR_IDB_STORE, 'readwrite');
      tx.objectStore(OCR_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getCachedOcrEntryLocalOnly(key: string, imageUrl?: string): OcrCacheEntry | null {
  const entry = memoryOcrCache.get(key);
  if (!entry) return null;
  if (imageUrl && entry.urlKey && entry.urlKey !== getOcrUrlKey(imageUrl)) {
    return null;
  }
  return entry;
}

export function getOcrStatsForItems(items: Array<{ key: string; imageUrl: string }>): OcrCacheStats {
  let totalCached = 0;
  let okCount = 0;
  let emptyCount = 0;
  let errorCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.imageUrl) continue;
    const entry = getCachedOcrEntryLocalOnly(item.key, item.imageUrl);
    if (!entry) continue;
    totalCached += 1;
    if (entry.status === 'ok' && entry.rawText.length > 0) okCount += 1;
    else if (entry.status === 'empty') emptyCount += 1;
    else errorCount += 1;
  }

  return { totalCached, okCount, emptyCount, errorCount };
}

export async function saveManualOcrEntry(params: {
  key: string;
  imageUrl: string;
  rawText: string;
}): Promise<OcrCacheEntry> {
  const rawText = cleanOcrRawText(params.rawText);
  const normalizedText = normalizeOcrTextInternal(rawText);
  const entry: OcrCacheEntry = {
    key: params.key,
    urlKey: getOcrUrlKey(params.imageUrl),
    normalizedUrl: normalizeUrlForOcr(params.imageUrl),
    rawText,
    normalizedText,
    stemText: buildOcrStemPhrase(normalizedText),
    confidence: rawText ? 100 : 0,
    status: rawText ? 'ok' : 'empty',
    updatedAt: Date.now(),
  };
  memoryOcrCache.set(entry.key, entry);
  await saveOcrBatchToIdb([entry]);
  return entry;
}

// ================= IMAGE PREPROCESSING FOR ARABIC MATH OCR =================

function prepareCanvasForOcr(img: HTMLImageElement): HTMLCanvasElement | null {
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW < 8 || natH < 8) return null;

    // Scale to a sweet spot for Arabic math glyph clarity & speed
    const maxDim = Math.max(natW, natH);
    let scale = 1;
    if (maxDim < 820) {
      scale = Math.min(2.2, 1000 / maxDim);
    } else if (maxDim > 1400) {
      scale = 1400 / maxDim;
    }

    const pad = 16;
    const drawW = Math.max(16, Math.round(natW * scale));
    const drawH = Math.max(16, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = drawW + pad * 2;
    canvas.height = drawH + pad * 2;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, pad, pad, drawW, drawH);

    // Measure average luminance to handle dark-mode screenshots cleanly
    const imgData = ctx.getImageData(pad, pad, drawW, drawH);
    const data = imgData.data;
    let sumLum = 0;
    const step = 16;
    let samples = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      sumLum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      samples += 1;
    }
    const meanLum = samples > 0 ? sumLum / samples : 255;
    const shouldInvert = meanLum < 118;

    // High-contrast grayscale stretch boosts Arabic dot & math symbol recognition
    for (let i = 0; i < data.length; i += 4) {
      let lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (shouldInvert) {
        lum = 255 - lum;
      }
      // Mild S-curve contrast boost
      const stretched = Math.max(0, Math.min(255, (lum - 128) * 1.38 + 132));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, pad, pad);
    return canvas;
  } catch {
    return null;
  }
}

// ================= MANAGED TESSERACT.JS WEB WORKER =================

function mapTesseractStatusArabic(status: string): string {
  if (!status) return 'جاري تجهيز محرك القراءة المحلي...';
  const s = status.toLowerCase();
  if (s.includes('loading tesseract core')) return 'جاري تحميل نواة OCR داخل المتصفح...';
  if (s.includes('initializing tesseract')) return 'جاري تهيئة محرك القراءة...';
  if (s.includes('loading language')) return 'جاري تحميل بيانات اللغة العربية (تُحفظ محلياً)...';
  if (s.includes('initializing api')) return 'جاري تفعيل قارئ النصوص العربية...';
  if (s.includes('recognizing text')) return 'جاري قراءة النص من الصورة...';
  return 'جاري معالجة الصورة محلياً...';
}

async function getOrCreateOcrWorker(
  onStatus?: (stageMessage: string, progressPct: number) => void
): Promise<Worker> {
  if (sharedWorker) {
    activeWorkerLogger = onStatus ?? null;
    return sharedWorker;
  }

  activeWorkerLogger = onStatus ?? null;
  if (sharedWorkerPromise) {
    return sharedWorkerPromise;
  }

  sharedWorkerPromise = (async () => {
    try {
      const worker = await createWorker('ara+eng', 1, {
        logger: (msg) => {
          if (!activeWorkerLogger) return;
          const pct =
            typeof msg.progress === 'number'
              ? Math.max(0, Math.min(100, Math.round(msg.progress * 100)))
              : 0;
          activeWorkerLogger(mapTesseractStatusArabic(msg.status), pct);
        },
      });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: '1',
      });
      sharedWorker = worker;
      return worker;
    } catch (err) {
      sharedWorkerPromise = null;
      throw err;
    }
  })();

  return sharedWorkerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  activeWorkerLogger = null;
  const w = sharedWorker;
  sharedWorker = null;
  sharedWorkerPromise = null;
  if (w) {
    try {
      await w.terminate();
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Recognizes text from a single HTMLImageElement (already readable on canvas) using the Web Worker.
 */
async function recognizeFromImageElement(
  img: HTMLImageElement,
  onStatus?: (stageMessage: string, progressPct: number) => void
): Promise<{ rawText: string; confidence: number }> {
  const canvas = prepareCanvasForOcr(img);
  if (!canvas) {
    return { rawText: '', confidence: 0 };
  }
  const worker = await getOrCreateOcrWorker(onStatus);
  const res = await worker.recognize(canvas);
  const rawText = cleanOcrRawText(res?.data?.text || '');
  const confidence =
    typeof res?.data?.confidence === 'number'
      ? Math.max(0, Math.min(100, Math.round(res.data.confidence)))
      : 0;
  return { rawText, confidence };
}

/**
 * Extracts OCR text from a single uploaded/pasted query image (for hybrid image+text matching).
 * Gracefully returns '' if offline or worker fails, never breaking visual search.
 */
export async function extractOcrTextFromQueryImage(
  dataUrl: string,
  loadReadableImg: (src: string) => Promise<HTMLImageElement | null>,
  options: {
    timeoutMs?: number;
    onStatus?: (stageMessage: string, progressPct: number) => void;
  } = {}
): Promise<string> {
  if (!dataUrl) return '';
  const timeoutMs = options.timeoutMs ?? 18000;

  try {
    const img = await loadReadableImg(dataUrl);
    if (!img) return '';

    const run = recognizeFromImageElement(img, options.onStatus).then((r) => r.rawText);
    const timeoutPromise = new Promise<string>((resolve) => {
      window.setTimeout(() => resolve(''), timeoutMs);
    });
    return await Promise.race([run, timeoutPromise]);
  } catch {
    return '';
  }
}

/**
 * Batch OCR indexing controller:
 * - Processes strictly one image at a time in the Web Worker with short yields between images.
 * - Persists to IndexedDB every 3 images so Pause/Resume never loses work.
 * - Skips images that already have a cached OCR entry (status ok/empty) unless forceRebuild=true.
 */
export async function runLocalOcrBatch(params: {
  items: OcrTargetItem[];
  loadReadableImg: (src: string) => Promise<HTMLImageElement | null>;
  forceRebuild?: boolean;
  shouldPause: () => boolean;
  shouldCancel: () => boolean;
  onProgress: (snapshot: OcrProgressSnapshot) => void;
}): Promise<OcrProgressSnapshot> {
  await preloadOcrCacheFromIdb();

  if (params.forceRebuild) {
    await clearAllOcrCache();
  }

  const validItems = params.items.filter((it) => Boolean(it.imageUrl));
  const total = validItems.length;

  let okCount = 0;
  let emptyCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let uncachedCount = 0;
  let done = 0;
  const toProcess: OcrTargetItem[] = [];

  for (let i = 0; i < validItems.length; i++) {
    const item = validItems[i];
    const cached = getCachedOcrEntryLocalOnly(item.key, item.imageUrl);
    if (!params.forceRebuild && cached && (cached.status === 'ok' || cached.status === 'empty')) {
      done += 1;
      skippedCount += 1;
      if (cached.status === 'ok' && cached.rawText.length > 0) okCount += 1;
      else emptyCount += 1;
      continue;
    }
    toProcess.push(item);
  }

  const makeSnapshot = (
    status: OcrBatchStatus,
    overrides: Partial<OcrProgressSnapshot> = {}
  ): OcrProgressSnapshot => ({
    status,
    total,
    done,
    okCount,
    emptyCount,
    failedCount,
    skippedCount,
    uncachedCount,
    stageMessage: '',
    stageProgress: 0,
    currentLabel: '',
    errorMessage: '',
    ...overrides,
  });

  if (toProcess.length === 0) {
    const snap = makeSnapshot('completed', {
      stageMessage:
        total > 0
          ? `جميع الصور (${total}) تمت قراءة نصوصها وحفظها محلياً مسبقاً.`
          : 'لا توجد صور متاحة لفهرسة نصوصها حالياً.',
      stageProgress: 100,
    });
    params.onProgress(snap);
    return snap;
  }

  params.onProgress(
    makeSnapshot('initializing', {
      stageMessage: 'جاري تجهيز محرك OCR العربي داخل Web Worker...',
      stageProgress: 5,
    })
  );

  // Initialize worker once before looping
  try {
    await getOrCreateOcrWorker((stageMessage, stageProgress) => {
      if (params.shouldCancel()) return;
      params.onProgress(
        makeSnapshot('initializing', {
          stageMessage,
          stageProgress,
        })
      );
    });
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'تعذّر تحميل محرك القراءة المحلي (تحقق من الاتصال بالإنترنت في أول تشغيل).';
    const failSnap = makeSnapshot('error', {
      stageMessage: 'تعذّر تهيئة محرك OCR المحلي',
      errorMessage: `تعذّر تهيئة محرك OCR المحلي: ${message}`,
    });
    params.onProgress(failSnap);
    return failSnap;
  }

  const pendingWrites: OcrCacheEntry[] = [];

  for (let i = 0; i < toProcess.length; i++) {
    if (params.shouldCancel()) {
      if (pendingWrites.length > 0) {
        await saveOcrBatchToIdb(pendingWrites.splice(0, pendingWrites.length));
      }
      const cancelledSnap = makeSnapshot('paused', {
        stageMessage: `تم إيقاف القراءة مؤقتاً عند ${done} من ${total} صورة.`,
      });
      params.onProgress(cancelledSnap);
      return cancelledSnap;
    }

    if (params.shouldPause()) {
      if (pendingWrites.length > 0) {
        await saveOcrBatchToIdb(pendingWrites.splice(0, pendingWrites.length));
      }
      const pausedSnap = makeSnapshot('paused', {
        stageMessage: `تم إيقاف الفهرسة مؤقتاً — يمكنك الاستئناف من الصورة ${done + 1} من ${total}.`,
      });
      params.onProgress(pausedSnap);
      return pausedSnap;
    }

    const item = toProcess[i];
    params.onProgress(
      makeSnapshot('running', {
        currentLabel: item.label,
        stageMessage: `جاري قراءة نص الصورة ${done + 1} من ${total}...`,
        stageProgress: Math.round((done / Math.max(1, total)) * 100),
      })
    );

    try {
      // Strictly local-only image resolution — 0 Firestore server reads!
      const localSrc = await getCachedExamImageUrlLocalOnly(item.imageUrl);
      if (!localSrc) {
        if (isExamImagePackUrl(item.imageUrl)) {
          uncachedCount += 1;
        } else {
          failedCount += 1;
        }
        done += 1;
        continue;
      }
      if (!isValidImageSource(localSrc)) {
        failedCount += 1;
        done += 1;
        continue;
      }

      const img = await params.loadReadableImg(localSrc);
      if (!img) {
        failedCount += 1;
        done += 1;
        continue;
      }

      const { rawText, confidence } = await recognizeFromImageElement(img);
      const normalizedText = normalizeOcrTextInternal(rawText);
      const entry: OcrCacheEntry = {
        key: item.key,
        urlKey: getOcrUrlKey(item.imageUrl),
        normalizedUrl: normalizeUrlForOcr(item.imageUrl),
        rawText,
        normalizedText,
        stemText: buildOcrStemPhrase(normalizedText),
        confidence,
        status: rawText.length > 0 ? 'ok' : 'empty',
        updatedAt: Date.now(),
      };

      memoryOcrCache.set(entry.key, entry);
      pendingWrites.push(entry);

      if (entry.status === 'ok') {
        okCount += 1;
      } else {
        emptyCount += 1;
      }
    } catch {
      failedCount += 1;
    }

    done += 1;

    // Persist in small batches of 3 so progress is safe on pause/refresh
    if (pendingWrites.length >= 3) {
      await saveOcrBatchToIdb(pendingWrites.splice(0, pendingWrites.length));
    }

    params.onProgress(
      makeSnapshot('running', {
        currentLabel: item.label,
        stageMessage: `تم قراءة نص ${done} من ${total} صورة`,
        stageProgress: Math.round((done / Math.max(1, total)) * 100),
      })
    );

    // Yield briefly to keep UI scrolling/interactions buttery smooth on low-end phones
    await new Promise<void>((resolve) => window.setTimeout(resolve, 45));
  }

  if (pendingWrites.length > 0) {
    await saveOcrBatchToIdb(pendingWrites.splice(0, pendingWrites.length));
  }

  const finalSnap = makeSnapshot('completed', {
    stageMessage: `اكتملت قراءة النصوص محلياً: ${okCount} صورة تحتوي على نص مقروء من أصل ${total}.`,
    stageProgress: 100,
  });
  params.onProgress(finalSnap);
  return finalSnap;
}
