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
  status: 'ok' | 'empty' | 'error' | 'unread';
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
  timedOutCount: number;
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
  unreadCount: number;
}

export interface StaticOcrIndexFile {
  version: number;
  updatedAt: number;
  count?: number;
  entries: Array<{
    key: string;
    urlKey?: string;
    normalizedUrl?: string;
    rawText: string;
    normalizedText?: string;
    stemText?: string;
    confidence?: number;
    updatedAt?: number;
  }>;
}

const STATIC_OCR_INDEX_URL = '/questions-ocr-index.json';
const PER_IMAGE_OCR_TIMEOUT_MS = 3500;
let staticIndexAttempted = false;
let staticIndexLoadedCount = 0;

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
  let unreadCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.imageUrl) continue;
    const entry = getCachedOcrEntryLocalOnly(item.key, item.imageUrl);
    if (!entry) continue;
    if (entry.status === 'unread') {
      unreadCount += 1;
      continue;
    }
    totalCached += 1;
    if (entry.status === 'ok' && entry.rawText.length > 0) okCount += 1;
    else if (entry.status === 'empty') emptyCount += 1;
    else errorCount += 1;
  }

  return { totalCached, okCount, emptyCount, errorCount, unreadCount };
}

export function getStaticOcrIndexLoadedCount(): number {
  return staticIndexLoadedCount;
}

/**
 * Loads the prebuilt static `/questions-ocr-index.json` file once per session (0 Firestore reads).
 * Gracefully ignores missing files or SPA HTML fallback responses.
 */
export async function loadStaticOcrIndexIfAvailable(force = false): Promise<number> {
  if (staticIndexAttempted && !force) return staticIndexLoadedCount;
  staticIndexAttempted = true;

  await preloadOcrCacheFromIdb();

  try {
    const res = await fetch(STATIC_OCR_INDEX_URL, { cache: 'force-cache' });
    if (!res.ok) return 0;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      return 0;
    }
    const payload = (await res.json()) as Partial<StaticOcrIndexFile>;
    const entries = Array.isArray(payload?.entries) ? payload.entries : [];
    if (entries.length === 0) return 0;

    const toSave: OcrCacheEntry[] = [];
    let merged = 0;

    for (let i = 0; i < entries.length; i++) {
      const raw = entries[i];
      if (!raw || typeof raw.key !== 'string' || !raw.key || typeof raw.rawText !== 'string') {
        continue;
      }
      const cleanedRaw = cleanOcrRawText(raw.rawText);
      if (!cleanedRaw) continue;

      const existing = memoryOcrCache.get(raw.key);
      if (
        existing &&
        existing.status === 'ok' &&
        (existing.updatedAt || 0) >= (raw.updatedAt || 0)
      ) {
        continue;
      }

      const norm = raw.normalizedText
        ? raw.normalizedText
        : normalizeOcrTextInternal(cleanedRaw);
      const entry: OcrCacheEntry = {
        key: raw.key,
        urlKey: raw.urlKey || '',
        normalizedUrl: raw.normalizedUrl || '',
        rawText: cleanedRaw,
        normalizedText: norm,
        stemText: raw.stemText || buildOcrStemPhrase(norm),
        confidence: typeof raw.confidence === 'number' ? raw.confidence : 80,
        status: 'ok',
        updatedAt: raw.updatedAt || payload.updatedAt || Date.now(),
      };
      memoryOcrCache.set(entry.key, entry);
      toSave.push(entry);
      merged += 1;
    }

    if (toSave.length > 0) {
      await saveOcrBatchToIdb(toSave);
    }
    staticIndexLoadedCount = entries.length;
    return merged;
  } catch {
    return 0;
  }
}

/**
 * Exports all locally extracted OCR entries as `questions-ocr-index.json`
 * so an admin can upload it once to `public/questions-ocr-index.json` for instant zero-wait student search.
 */
export async function exportOcrIndexAsJsonFile(): Promise<{
  count: number;
  sizeKb: number;
}> {
  await preloadOcrCacheFromIdb();

  const exportedEntries: StaticOcrIndexFile['entries'] = [];
  memoryOcrCache.forEach((entry) => {
    if (entry.status !== 'ok' || !entry.rawText) return;
    exportedEntries.push({
      key: entry.key,
      urlKey: entry.urlKey,
      normalizedUrl: entry.normalizedUrl,
      rawText: entry.rawText,
      normalizedText: entry.normalizedText,
      stemText: entry.stemText,
      confidence: entry.confidence,
      updatedAt: entry.updatedAt,
    });
  });

  exportedEntries.sort((a, b) => a.key.localeCompare(b.key));

  if (exportedEntries.length === 0) {
    return { count: 0, sizeKb: 0 };
  }

  const payload: StaticOcrIndexFile = {
    version: 1,
    updatedAt: Date.now(),
    count: exportedEntries.length,
    entries: exportedEntries,
  };

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const sizeKb = Math.max(1, Math.round(blob.size / 1024));

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'questions-ocr-index.json';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { count: exportedEntries.length, sizeKb };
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

function detectOcrTrimmedBounds(img: HTMLImageElement): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
} {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  try {
    const probeW = 64;
    const probeH = 64;
    const probe = document.createElement('canvas');
    probe.width = probeW;
    probe.height = probeH;
    const pCtx = probe.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return { sx: 0, sy: 0, sw: natW, sh: natH };

    pCtx.fillStyle = '#ffffff';
    pCtx.fillRect(0, 0, probeW, probeH);
    pCtx.drawImage(img, 0, 0, probeW, probeH);
    const px = pCtx.getImageData(0, 0, probeW, probeH).data;

    // Sample all 4 corners to estimate background luminance reliably (light or dark screenshots)
    const cornerOffsets = [
      0,
      (probeW - 1) * 4,
      (probeH - 1) * probeW * 4,
      ((probeH - 1) * probeW + (probeW - 1)) * 4,
    ];
    let bgLum = 0;
    for (let i = 0; i < cornerOffsets.length; i++) {
      const idx = cornerOffsets[i];
      bgLum += 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
    }
    bgLum /= 4;

    let minX = probeW;
    let maxX = -1;
    let minY = probeH;
    let maxY = -1;
    const threshold = 22;

    for (let y = 0; y < probeH; y++) {
      for (let x = 0; x < probeW; x++) {
        const idx = (y * probeW + x) * 4;
        const lum = 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
        if (Math.abs(lum - bgLum) > threshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    probe.width = 0;
    probe.height = 0;

    if (maxX <= minX + 2 || maxY <= minY + 2) {
      return { sx: 0, sy: 0, sw: natW, sh: natH };
    }

    const pad = 2;
    const x0 = Math.max(0, minX - pad) / probeW;
    const y0 = Math.max(0, minY - pad) / probeH;
    const x1 = Math.min(probeW, maxX + 1 + pad) / probeW;
    const y1 = Math.min(probeH, maxY + 1 + pad) / probeH;

    return {
      sx: Math.floor(x0 * natW),
      sy: Math.floor(y0 * natH),
      sw: Math.max(12, Math.floor((x1 - x0) * natW)),
      sh: Math.max(12, Math.floor((y1 - y0) * natH)),
    };
  } catch {
    return { sx: 0, sy: 0, sw: natW, sh: natH };
  }
}

function prepareCanvasForOcr(img: HTMLImageElement): HTMLCanvasElement | null {
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW < 8 || natH < 8) return null;

    // Step 1: Auto-Crop / Trim empty margins before OCR so Tesseract only scans the actual question
    const crop = detectOcrTrimmedBounds(img);

    // Step 2: Fast ultra-light sizing (max width/dimension 640px for 4GB RAM devices & fast background runs)
    const maxDim = 640;
    let scale = 1;
    if (crop.sw > maxDim) {
      scale = maxDim / crop.sw;
    } else if (crop.sh > maxDim) {
      scale = maxDim / crop.sh;
    }

    const pad = 8;
    const drawW = Math.max(16, Math.round(crop.sw * scale));
    const drawH = Math.max(16, Math.round(crop.sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = drawW + pad * 2;
    canvas.height = drawH + pad * 2;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, pad, pad, drawW, drawH);

    // Measure average luminance to auto-invert dark-background question screenshots
    const imgData = ctx.getImageData(pad, pad, drawW, drawH);
    const data = imgData.data;
    let sumLum = 0;
    const step = 20;
    let samples = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      sumLum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      samples += 1;
    }
    const rawMean = samples > 0 ? sumLum / samples : 255;
    const shouldInvert = rawMean < 120;
    const effectiveMean = shouldInvert ? 255 - rawMean : rawMean;

    // Pure high-contrast black & white binarization dramatically accelerates Tesseract & sharpens Arabic letters
    const threshold = Math.max(132, Math.min(198, effectiveMean - 26));
    for (let i = 0; i < data.length; i += 4) {
      let lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (shouldInvert) {
        lum = 255 - lum;
      }
      const bw = lum < threshold ? 0 : 255;
      data[i] = bw;
      data[i + 1] = bw;
      data[i + 2] = bw;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, pad, pad);
    return canvas;
  } catch {
    return null;
  }
}

// ================= MANAGED TESSERACT.JS WEB WORKER (SINGLE LIGHTWEIGHT WORKER) =================

function mapTesseractStatusArabic(status: string): string {
  if (!status) return 'جاري تجهيز محرك القراءة المحلي...';
  const s = status.toLowerCase();
  if (s.includes('loading tesseract core')) return 'جاري تحميل نواة OCR الخفيفة...';
  if (s.includes('initializing tesseract')) return 'جاري تهيئة محرك القراءة...';
  if (s.includes('loading language')) return 'جاري تحميل بيانات اللغة العربية (مرة واحدة فقط)...';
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
      // Single lightweight Arabic LSTM model (~2x faster and far less RAM than ara+eng)
      const worker = await createWorker('ara', 1, {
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
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        tessedit_do_invert: '0',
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
 * Recognizes text from a single HTMLImageElement inside the Web Worker with a hard timeout.
 * If an image hangs past timeoutMs, the worker is recycled so the batch counter never freezes.
 */
async function recognizeFromImageElement(
  img: HTMLImageElement,
  onStatus?: (stageMessage: string, progressPct: number) => void,
  timeoutMs: number = PER_IMAGE_OCR_TIMEOUT_MS
): Promise<{ rawText: string; confidence: number; timedOut: boolean }> {
  const canvas = prepareCanvasForOcr(img);
  if (!canvas) {
    return { rawText: '', confidence: 0, timedOut: false };
  }
  const worker = await getOrCreateOcrWorker(onStatus);

  let timerId: number | null = null;
  const recognitionTask = worker
    .recognize(canvas)
    .then((res) => ({
      rawText: cleanOcrRawText(res?.data?.text || ''),
      confidence:
        typeof res?.data?.confidence === 'number'
          ? Math.max(0, Math.min(100, Math.round(res.data.confidence)))
          : 0,
      timedOut: false,
    }));

  const timeoutTask = new Promise<{ rawText: string; confidence: number; timedOut: boolean }>(
    (resolve) => {
      timerId = window.setTimeout(() => {
        resolve({ rawText: '', confidence: 0, timedOut: true });
      }, timeoutMs);
    }
  );

  try {
    const result = await Promise.race([recognitionTask, timeoutTask]);
    if (result.timedOut) {
      // Release stuck worker so subsequent images process immediately instead of queueing forever
      await terminateOcrWorker();
    }
    return result;
  } finally {
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
    // Promptly free canvas backing memory on low-RAM devices
    canvas.width = 0;
    canvas.height = 0;
  }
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
  const timeoutMs = options.timeoutMs ?? PER_IMAGE_OCR_TIMEOUT_MS;

  try {
    const img = await loadReadableImg(dataUrl);
    if (!img) return '';
    const res = await recognizeFromImageElement(img, options.onStatus, timeoutMs);
    return res.rawText;
  } catch {
    return '';
  }
}

/**
 * Fast low-RAM batch OCR indexing controller:
 * - Processes strictly one image at a time in a single lightweight Arabic Web Worker.
 * - Enforces a 3.5s timeout per image; timed-out images are skipped as "unread" ("لم تُقرأ بعد").
 * - Persists every completed image to IndexedDB immediately so Pause/Stop never loses progress.
 * - Skips images that already have a cached OCR entry (status ok/empty) unless forceRebuild=true.
 */
export async function runLocalOcrBatch(params: {
  items: OcrTargetItem[];
  loadReadableImg: (src: string) => Promise<HTMLImageElement | null>;
  forceRebuild?: boolean;
  maxItems?: number;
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
  let timedOutCount = 0;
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
    if (typeof params.maxItems === 'number' && params.maxItems > 0 && toProcess.length >= params.maxItems) {
      break;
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
    timedOutCount,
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
      stageMessage: 'جاري تجهيز محرك OCR الخفيف (مرة واحدة فقط)...',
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

  for (let i = 0; i < toProcess.length; i++) {
    if (params.shouldCancel() || params.shouldPause()) {
      const pausedSnap = makeSnapshot('paused', {
        stageMessage: `تم إيقاف القراءة وحفظ ${okCount} نص مقروء محلياً — يمكنك الاستئناف من الصورة ${done + 1} من ${total}.`,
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

      const { rawText, confidence, timedOut } = await recognizeFromImageElement(
        img,
        undefined,
        PER_IMAGE_OCR_TIMEOUT_MS
      );

      if (timedOut) {
        timedOutCount += 1;
        const unreadEntry: OcrCacheEntry = {
          key: item.key,
          urlKey: getOcrUrlKey(item.imageUrl),
          normalizedUrl: normalizeUrlForOcr(item.imageUrl),
          rawText: '',
          normalizedText: '',
          stemText: '',
          confidence: 0,
          status: 'unread',
          updatedAt: Date.now(),
        };
        memoryOcrCache.set(unreadEntry.key, unreadEntry);
        await saveOcrBatchToIdb([unreadEntry]);
      } else {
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
        // Save EVERY completed image immediately to IndexedDB so stopping never loses work
        await saveOcrBatchToIdb([entry]);

        if (entry.status === 'ok') {
          okCount += 1;
        } else {
          emptyCount += 1;
        }
      }
    } catch {
      failedCount += 1;
    }

    done += 1;

    params.onProgress(
      makeSnapshot('running', {
        currentLabel: item.label,
        stageMessage:
          timedOutCount > 0
            ? `تم فحص ${done} من ${total} (${okCount} نص مقروء · ${timedOutCount} لم تُقرأ بعد)`
            : `تم قراءة نص ${done} من ${total} صورة`,
        stageProgress: Math.round((done / Math.max(1, total)) * 100),
      })
    );

    // Yield briefly to keep UI silky smooth on 4GB RAM devices
    await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
  }

  const finalSnap = makeSnapshot('completed', {
    stageMessage:
      timedOutCount > 0
        ? `انتهت القراءة: ${okCount} نص مقروء · ${timedOutCount} صورة تجاوزت المهلة (لم تُقرأ بعد).`
        : `اكتملت قراءة النصوص محلياً: ${okCount} صورة تحتوي على نص مقروء من أصل ${total}.`,
    stageProgress: 100,
  });
  params.onProgress(finalSnap);
  return finalSnap;
}
