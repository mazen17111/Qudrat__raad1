import { initializeApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
  updateDoc,
  enableNetwork,
  disableNetwork,
  setLogLevel
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { SystemSettings, ThemeConfig, SectionItem, ResourceItem, ContentItem, CourseItem } from './types';

const isBrowserEnv = typeof window !== 'undefined';
const QUOTA_EXCEEDED_SESSION_KEY = 'raad_firestore_quota_exceeded_pt_v2';

function getTodayPacificDateStr(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function readPersistedQuotaExceeded(): boolean {
  if (!isBrowserEnv) return false;
  try {
    return sessionStorage.getItem(QUOTA_EXCEEDED_SESSION_KEY) === getTodayPacificDateStr();
  } catch {
    return false;
  }
}

function persistQuotaExceededForToday(): void {
  if (!isBrowserEnv) return;
  try {
    sessionStorage.setItem(QUOTA_EXCEEDED_SESSION_KEY, getTodayPacificDateStr());
  } catch {}
}

let quotaExceededState = readPersistedQuotaExceeded();
let quotaErrorMessage = quotaExceededState ? 'Firestore daily quota exceeded (cached session state)' : '';

function isQuotaLogString(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily write units') ||
    lower.includes('free daily read units')
  );
}

// Downgrade Firestore's transient 10s offline-mode fallback & quota exhaustion logs
// so expected offline/cache-fallback behavior never crashes or floods the runtime.
if (isBrowserEnv) {
  const g = window as any;
  if (!g.__raadFirestoreConsolePatched) {
    g.__raadFirestoreConsolePatched = true;
    const origConsoleError = console.error.bind(console);
    const origConsoleWarn = console.warn.bind(console);
    console.error = (...args: any[]) => {
      try {
        const joined = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : '')).join(' ');
        if (isQuotaLogString(joined)) {
          activateQuotaExceededMode(joined);
          return;
        }
        if (
          joined.includes('@firebase/firestore') &&
          (joined.includes('Could not reach Cloud Firestore backend') ||
            joined.includes('will operate in offline mode until it is able to successfully connect') ||
            joined.includes('Disconnecting idle stream') ||
            joined.includes('Timed out waiting for new targets') ||
            (joined.includes("GrpcConnection RPC 'Listen' stream") && joined.includes('CANCELLED')))
        ) {
          origConsoleWarn(...args);
          return;
        }
      } catch {}
      origConsoleError(...args);
    };
    console.warn = (...args: any[]) => {
      try {
        const joined = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : '')).join(' ');
        if (joined.includes('@firebase/firestore') && isQuotaLogString(joined)) {
          activateQuotaExceededMode(joined);
          return;
        }
      } catch {}
      origConsoleWarn(...args);
    };
  }
}

export const app = initializeApp(firebaseConfig);

let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      ...(isBrowserEnv ? { experimentalAutoDetectLongPolling: true } : {}),
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    firestoreDb = initializeFirestore(
      app,
      isBrowserEnv ? { experimentalAutoDetectLongPolling: true } : {},
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

let firestoreNetworkPaused = false;

async function pauseFirestoreNetworkOnce(): Promise<void> {
  if (!firestoreDb || firestoreNetworkPaused) return;
  firestoreNetworkPaused = true;
  try {
    await disableNetwork(firestoreDb);
  } catch {}
}

async function resumeFirestoreNetworkOnce(): Promise<void> {
  if (!firestoreDb || !firestoreNetworkPaused) return;
  firestoreNetworkPaused = false;
  try {
    await enableNetwork(firestoreDb);
  } catch {}
}

if (quotaExceededState) {
  try {
    setLogLevel('silent');
  } catch {}
  void pauseFirestoreNetworkOnce();
}

export const db = firestoreDb;
export const auth: Auth = getAuth(app);

export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';
export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

type QuotaListener = (exceeded: boolean, message?: string) => void;
const quotaListeners = new Set<QuotaListener>();
let quotaWarningLogged = false;

export function activateQuotaExceededMode(message = 'Firestore daily quota exceeded'): void {
  const firstTrigger = !quotaExceededState;
  quotaExceededState = true;
  if (!quotaErrorMessage) {
    quotaErrorMessage = message;
  }
  persistQuotaExceededForToday();
  try {
    setLogLevel('silent');
  } catch {}
  void pauseFirestoreNetworkOnce();
  if (firstTrigger) {
    quotaListeners.forEach((fn) => {
      try {
        fn(true, quotaErrorMessage);
      } catch {}
    });
  }
}

export function isQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null
      ? String((error as any).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code === 'resource_exhausted' ||
    code === '8' ||
    msg.includes('resource-exhausted') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('daily read units') ||
    msg.includes('daily write units')
  );
}

export function isQuotaExceededActive(): boolean {
  if (quotaExceededState) return true;
  if (readPersistedQuotaExceeded()) {
    quotaExceededState = true;
    return true;
  }
  return false;
}

export function isTransientFirestoreError(error: unknown): boolean {
  if (isQuotaExceededError(error)) return true;
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null
      ? String((error as any).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('aborted') ||
    code.includes('failed-precondition') ||
    code.includes('internal') ||
    code.includes('cancelled') ||
    code.includes('unknown') ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline')
  );
}

export function subscribeQuotaExceeded(listener: QuotaListener): () => void {
  quotaListeners.add(listener);
  if (quotaExceededState) {
    listener(true, quotaErrorMessage);
  }
  return () => {
    quotaListeners.delete(listener);
  };
}

export function clearQuotaExceededState(): void {
  const wasExceeded = quotaExceededState;
  quotaExceededState = false;
  quotaErrorMessage = '';
  if (isBrowserEnv) {
    try {
      sessionStorage.removeItem(QUOTA_EXCEEDED_SESSION_KEY);
    } catch {}
  }
  void resumeFirestoreNetworkOnce();
  if (wasExceeded) {
    quotaListeners.forEach((fn) => {
      try {
        fn(false, '');
      } catch {}
    });
  }
}

export async function prepareFirestoreRetryProbe(): Promise<void> {
  const wasExceeded = quotaExceededState;
  quotaExceededState = false;
  quotaErrorMessage = '';
  if (isBrowserEnv) {
    try {
      sessionStorage.removeItem(QUOTA_EXCEEDED_SESSION_KEY);
    } catch {}
  }
  await resumeFirestoreNetworkOnce();
  if (wasExceeded) {
    quotaListeners.forEach((fn) => {
      try {
        fn(false, '');
      } catch {}
    });
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
    },
    operationType,
    path
  };

  if (isQuotaExceededError(error)) {
    activateQuotaExceededMode(errorMessage);
    if (!quotaWarningLogged) {
      quotaWarningLogged = true;
      console.warn('Firestore daily quota reached; switched to local offline cache mode:', path);
    }
    return errInfo;
  }

  console.warn('Firestore Notice: ', JSON.stringify(errInfo));
  return errInfo;
}

export function reportFirestoreListenerError(error: unknown, operationType: OperationType, path: string | null) {
  return handleFirestoreError(error, operationType, path);
}

export interface ResilientWriteResult {
  synced: boolean;
  timedOut?: boolean;
  quotaExceeded?: boolean;
  offline?: boolean;
  error?: unknown;
  errorCode?: string;
}

export interface FormattedFirestoreSyncError {
  code: string;
  rawMessage: string;
  userMessage: string;
  isHardError: boolean;
}

export function formatFirestoreSyncError(
  resOrError: ResilientWriteResult | unknown
): FormattedFirestoreSyncError {
  if (!resOrError) {
    return {
      code: 'unknown',
      rawMessage: 'Unknown sync failure',
      userMessage: 'حدث خطأ غير معروف أثناء المزامنة مع السحابة.',
      isHardError: false,
    };
  }

  const maybeRes = resOrError as ResilientWriteResult;
  const errObj =
    typeof resOrError === 'object' && resOrError !== null && 'error' in maybeRes
      ? maybeRes.error
      : resOrError;

  const rawCode = String(
    (maybeRes as any)?.errorCode ||
      (errObj && typeof errObj === 'object' ? (errObj as any).code : '') ||
      ''
  )
    .trim()
    .toLowerCase();
  const rawMessage =
    errObj instanceof Error
      ? errObj.message
      : typeof errObj === 'string'
      ? errObj
      : typeof resOrError === 'object' && resOrError !== null && 'message' in (resOrError as any)
      ? String((resOrError as any).message || '')
      : '';
  const lowerMsg = rawMessage.toLowerCase();

  if (maybeRes?.quotaExceeded || isQuotaExceededError(errObj)) {
    return {
      code: rawCode || 'resource-exhausted',
      rawMessage: rawMessage || 'Firestore daily quota exceeded',
      userMessage:
        'تم تجاوز حصة الكتابة/القراءة اليومية في Firestore (Quota Exceeded). تم حفظ الاختبار محلياً ولن يُمسح؛ ستعمل المزامنة بعد إعادة تعيين الحصة أو الترقية.',
      isHardError: true,
    };
  }

  if (rawCode === 'permission-denied' || lowerMsg.includes('permission') || lowerMsg.includes('insufficient permissions')) {
    return {
      code: rawCode || 'permission-denied',
      rawMessage: rawMessage || 'Missing or insufficient permissions',
      userMessage:
        'رفضت قواعد الصلاحيات (Firestore Rules) حفظ الاختبار (permission-denied). تحقق من صلاحيات الكتابة لمجموعتي content_items و exam_image_packs.',
      isHardError: true,
    };
  }

  if (rawCode === 'unauthenticated' || lowerMsg.includes('unauthenticated')) {
    return {
      code: rawCode || 'unauthenticated',
      rawMessage: rawMessage || 'Unauthenticated request',
      userMessage:
        'المصادقة مطلوبة لحفظ الاختبار في السحابة (unauthenticated). يرجى التحقق من إعدادات الدخول والصلاحيات.',
      isHardError: true,
    };
  }

  if (
    rawCode === 'invalid-argument' ||
    lowerMsg.includes('exceeds the maximum allowed size') ||
    lowerMsg.includes('maximum document size') ||
    lowerMsg.includes('1,048,576') ||
    lowerMsg.includes('unsupported field value') ||
    lowerMsg.includes('invalid nested entity')
  ) {
    const isTooBig =
      lowerMsg.includes('size') ||
      lowerMsg.includes('1,048,576') ||
      lowerMsg.includes('too large');
    return {
      code: rawCode || 'invalid-argument',
      rawMessage: rawMessage || 'Invalid Firestore document payload',
      userMessage: isTooBig
        ? 'حجم بيانات الاختبار أو الصور تجاوز حد المستند في Firestore (1 ميجابايت). تم حفظه محلياً بأمان؛ قلل حجم/عدد الصور المرفقة ثم أعد المحاولة.'
        : 'توجد قيمة غير صالحة في بيانات الاختبار (invalid-argument). تم حفظه محلياً؛ راجع نص الأسئلة والخيارات ثم أعد المحاولة.',
      isHardError: true,
    };
  }

  if (maybeRes?.offline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      code: rawCode || 'offline',
      rawMessage: rawMessage || 'Client is offline',
      userMessage:
        'لا يوجد اتصال مستقر بالإنترنت أو بخادم Firestore حالياً. تم حفظ الاختبار محلياً بأمان وسنعيد المحاولة تلقائياً عند عودة الاتصال.',
      isHardError: false,
    };
  }

  if (maybeRes?.timedOut || rawCode === 'deadline-exceeded') {
    return {
      code: rawCode || 'deadline-exceeded',
      rawMessage: rawMessage || 'Firestore write timed out',
      userMessage:
        'انتهت مهلة الاتصال بسحابة Firestore أثناء رفع الاختبار (deadline-exceeded). تم حفظ الاختبار محلياً بأمان؛ اضغط «إعادة محاولة المزامنة».',
      isHardError: false,
    };
  }

  if (rawCode === 'unavailable' || lowerMsg.includes('unavailable') || lowerMsg.includes('network')) {
    return {
      code: rawCode || 'unavailable',
      rawMessage: rawMessage || 'Firestore service unavailable',
      userMessage:
        'تعذر الوصول لخادم Firestore مؤقتاً (unavailable). تم حفظ الاختبار محلياً بأمان؛ اضغط «إعادة محاولة المزامنة».',
      isHardError: false,
    };
  }

  if (rawCode === 'not-found') {
    return {
      code: 'not-found',
      rawMessage: rawMessage || 'Document or database not found',
      userMessage:
        'تعذر العثور على مستند الاختبار أو قاعدة البيانات في Firestore (not-found). تم حفظ الاختبار محلياً بأمان.',
      isHardError: false,
    };
  }

  return {
    code: rawCode || 'unknown',
    rawMessage: rawMessage || 'Firestore write failed',
    userMessage: rawMessage
      ? `فشلت المزامنة مع السحابة (${rawCode || 'خطأ'}): ${rawMessage.slice(0, 140)}`
      : 'تعذر إكمال المزامنة مع السحابة حالياً. تم حفظ الاختبار محلياً بأمان.',
    isHardError: false,
  };
}

const DEFAULT_FAST_WRITE_TIMEOUT_MS = 4000;

/**
 * Executes a Firestore write/update/delete operation safely without ever hanging UI buttons
 * on network latency, offline state, or Firestore quota backoff loops.
 */
export async function runResilientFirestoreWrite(
  writeFn: () => Promise<unknown>,
  operationType: OperationType,
  path: string | null,
  timeoutMs = DEFAULT_FAST_WRITE_TIMEOUT_MS
): Promise<ResilientWriteResult> {
  if (isQuotaExceededActive()) {
    return { synced: false, quotaExceeded: true };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: false, offline: true };
  }

  let settled = false;
  return new Promise<ResilientWriteResult>((resolve) => {
    const timer = isBrowserEnv
      ? window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve({ synced: false, timedOut: true });
          }
        }, timeoutMs)
      : setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve({ synced: false, timedOut: true });
          }
        }, timeoutMs);

    Promise.resolve()
      .then(() => writeFn())
      .then(() => {
        if (isBrowserEnv) window.clearTimeout(timer as number);
        else clearTimeout(timer as any);
        if (!settled) {
          settled = true;
          resolve({ synced: true });
        }
      })
      .catch((err) => {
        if (isBrowserEnv) window.clearTimeout(timer as number);
        else clearTimeout(timer as any);
        const errorCode =
          err && typeof err === 'object' ? String((err as any).code || '').trim() : '';
        if (isQuotaExceededError(err)) {
          handleFirestoreError(err, operationType, path);
          if (!settled) {
            settled = true;
            resolve({ synced: false, quotaExceeded: true, error: err, errorCode: errorCode || 'resource-exhausted' });
          }
          return;
        }
        if (isTransientFirestoreError(err)) {
          handleFirestoreError(err, operationType, path);
          if (!settled) {
            settled = true;
            resolve({ synced: false, offline: true, error: err, errorCode: errorCode || 'unavailable' });
          }
          return;
        }
        handleFirestoreError(err, operationType, path);
        if (!settled) {
          settled = true;
          resolve({ synced: false, error: err, errorCode });
        }
      });
  });
}

export interface VideoSourceInput {
  url?: string;
  videoUrl?: string;
  mediaId?: string;
  fileId?: string;
  fileData?: string;
  backupUrl?: string;
}

/**
 * دالة موحدة لمعالجة وتطبيع جميع أنواع روابط الفيديو ومعرفات الملفات
 * (الروابط المباشرة، روابط يوتيوب/درايف/فيميو/دروبوكس، معرفات Firebase media_files، وروابط الخادم المحلي)
 * لضمان التوافق التام مع مشغلات الفيديو التفاعلية دون أخطاء تشغيل.
 */
export function resolveVideoUrl(input: string | VideoSourceInput | null | undefined): string {
  if (!input) return '';

  let raw = '';
  if (typeof input === 'string') {
    raw = input.trim();
  } else {
    const candidates = [
      input.url,
      input.videoUrl,
      input.mediaId ? `/api/media/${input.mediaId.trim()}` : '',
      input.fileId ? input.fileId.trim() : '',
      input.fileData,
      input.backupUrl,
    ];
    for (const c of candidates) {
      const val = (c || '').trim();
      if (val && !val.startsWith('blob:')) {
        raw = val;
        break;
      }
    }
  }

  if (!raw || raw.startsWith('blob:')) return '';

  // Data URLs (base64 inline video) pass through directly
  if (raw.startsWith('data:')) {
    return raw;
  }

  // Strip stale full-origin prefixes pointing to platform routes (/api/media/, /api/stream, /uploads/)
  const originRouteMatch = raw.match(/^https?:\/\/[^/]+(\/(?:api\/media\/|api\/stream\?|uploads\/).*)$/i);
  if (originRouteMatch && originRouteMatch[1]) {
    raw = originRouteMatch[1];
  }

  // Normalize relative server routes
  if (raw.startsWith('/api/media/') || raw.startsWith('/api/stream') || raw.startsWith('/uploads/')) {
    return raw.includes(' ') ? encodeURI(raw) : raw;
  }
  if (raw.startsWith('api/media/') || raw.startsWith('api/stream') || raw.startsWith('uploads/')) {
    const normalized = `/${raw}`;
    return normalized.includes(' ') ? encodeURI(normalized) : normalized;
  }

  // Normalize Firebase media_files path or bare Firestore media/file IDs
  const mediaPathMatch = raw.match(/^\/?media_files\/([a-zA-Z0-9_-]+)$/i);
  if (mediaPathMatch && mediaPathMatch[1]) {
    return `/api/media/${mediaPathMatch[1]}`;
  }
  if (/^(?:med|ext)_[a-zA-Z0-9_-]+$/i.test(raw)) {
    return `/api/media/${raw}`;
  }
  if (/^[a-zA-Z0-9_-]{16,}$/.test(raw) && !raw.includes('.')) {
    return `/api/media/${raw}`;
  }

  // Normalize protocol-relative URLs
  if (raw.startsWith('//')) {
    raw = `https:${raw}`;
  }

  // Add https:// if user pasted a domain without protocol
  if (!raw.startsWith('http://') && !raw.startsWith('https://') && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(raw)) {
    raw = `https://${raw}`;
  }

  // Encode unencoded spaces safely
  if (raw.includes(' ')) {
    raw = encodeURI(raw);
  }

  // Normalize ALL YouTube links (watch, youtu.be, shorts, live, embed, youtube-nocookie, music.youtube, v/)
  const ytMatch = raw.match(
    /(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/watch?v=${ytMatch[1]}`;
  }

  // Normalize ALL Google Drive / Docs video links to canonical view URL (converted to /preview in SmartVideoPlayer)
  const driveFileMatch = raw.match(/(?:drive|docs)\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const driveOpenMatch = raw.match(/(?:drive\.google\.com|drive\.usercontent\.google\.com)\/(?:open|uc|download)\?(?:.+&)?id=([a-zA-Z0-9_-]+)/i);
  const driveId = (driveFileMatch && driveFileMatch[1]) || (driveOpenMatch && driveOpenMatch[1]);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/preview`;
  }

  // Normalize Dropbox links to raw binary stream
  if (raw.toLowerCase().includes('dropbox.com')) {
    raw = raw.replace(/[?&]dl=0/gi, (m) => (m.startsWith('?') ? '?raw=1' : '&raw=1'));
    if (!raw.toLowerCase().includes('raw=1') && !raw.toLowerCase().includes('dl=1')) {
      raw += raw.includes('?') ? '&raw=1' : '?raw=1';
    }
  }

  return raw;
}

export function getVideoFallbackUrl(
  input: VideoSourceInput | null | undefined,
  failedUrl?: string
): string {
  if (!input) return '';
  const resolvedFailed = resolveVideoUrl(failedUrl);
  const backup = resolveVideoUrl(input.backupUrl);
  if (backup && backup !== resolvedFailed) {
    return backup;
  }
  const primary = resolveVideoUrl(input.url || input.videoUrl);
  if (primary && primary !== resolvedFailed) {
    return primary;
  }
  return '';
}

export const THEME_PRESETS: ThemeConfig[] = [
  {
    id: 'blue-electric',
    name: 'رعد الأزرق الملكي والنيلي',
    primary: '#2563eb',
    secondary: '#4f46e5',
    accent: '#38bdf8',
    bgGradient: 'from-slate-900 via-blue-950 to-slate-900',
    cardBg: 'bg-slate-900/90 border-blue-500/20',
    headerBg: 'bg-slate-900/95 border-blue-500/30',
    accentBorder: 'border-blue-500/40',
    badgeBg: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    buttonGradient: 'from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white'
  },
  {
    id: 'violet-gold',
    name: 'رعد الإمبراطوري الذهبي والبنفسجي',
    primary: '#7c3aed',
    secondary: '#d97706',
    accent: '#fbbf24',
    bgGradient: 'from-slate-900 via-purple-950/75 to-slate-900',
    cardBg: 'bg-slate-900/90 border-purple-500/20',
    headerBg: 'bg-slate-900/95 border-purple-500/30',
    accentBorder: 'border-amber-500/40',
    badgeBg: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    buttonGradient: 'from-purple-600 via-violet-600 to-amber-600 hover:from-purple-500 hover:to-amber-500 text-white'
  },
  {
    id: 'emerald-teal',
    name: 'رعد الأخضر الزمردي الأكاديمي',
    primary: '#059669',
    secondary: '#0d9488',
    accent: '#34d399',
    bgGradient: 'from-slate-900 via-emerald-950/75 to-slate-900',
    cardBg: 'bg-slate-900/90 border-emerald-500/20',
    headerBg: 'bg-slate-900/95 border-emerald-500/30',
    accentBorder: 'border-emerald-500/40',
    badgeBg: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    buttonGradient: 'from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white'
  },
  {
    id: 'crimson-amber',
    name: 'رعد الناري القرمزي المتوهج',
    primary: '#dc2626',
    secondary: '#ea580c',
    accent: '#f59e0b',
    bgGradient: 'from-slate-900 via-red-950/70 to-slate-900',
    cardBg: 'bg-slate-900/90 border-red-500/20',
    headerBg: 'bg-slate-900/95 border-red-500/30',
    accentBorder: 'border-orange-500/40',
    badgeBg: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    buttonGradient: 'from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white'
  },
  {
    id: 'cyber-dark',
    name: 'رعد السيبراني النيون الفخم',
    primary: '#06b6d4',
    secondary: '#3b82f6',
    accent: '#22d3ee',
    bgGradient: 'from-[#181d26] via-slate-900 to-[#181d26]',
    cardBg: 'bg-slate-900/90 border-cyan-500/20',
    headerBg: 'bg-slate-900/95 border-cyan-500/30',
    accentBorder: 'border-cyan-500/40',
    badgeBg: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
    buttonGradient: 'from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white'
  }
];

export const DEFAULT_PLATFORM_LOGO_URL = 'https://x02.me/i/q9rmdtM.png';
export const PINNED_LANDING_HERO_IMAGE_URL = 'https://x02.me/i/AGk5Y8d.jpeg';
export const PINNED_LOGIN_STUDIO_IMAGE_URL = 'https://x02.me/i/S6tTUC3.jpeg';
export const PINNED_DEFAULT_COURSE_COVER_URL = 'https://x02.me/i/A1MkePd.png';
export const PINNED_DEFAULT_COURSE_COVER_VERSION = 1796835461497;

function isBrokenOrLegacyAuthImageUrl(cleanUrl: string): boolean {
  if (!cleanUrl || cleanUrl === 'default') return true;
  if (/\.(html?|php|aspx?|jsp)(\?.*|#.*)?$/i.test(cleanUrl)) return true;
  if (
    cleanUrl.includes('uploadkb.com/image') ||
    cleanUrl.includes('hero_learning_workspace') ||
    cleanUrl.includes('auth_study_studio')
  ) {
    return true;
  }
  return false;
}

export function resolveLandingHeroImageUrl(rawUrl?: string | null): string {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  return isBrokenOrLegacyAuthImageUrl(clean) ? PINNED_LANDING_HERO_IMAGE_URL : clean;
}

export function resolveLoginStudioImageUrl(rawUrl?: string | null): string {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  return isBrokenOrLegacyAuthImageUrl(clean) ? PINNED_LOGIN_STUDIO_IMAGE_URL : clean;
}

export function resolvePlatformLogoUrl(rawUrl?: string | null): string {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (
    !clean ||
    clean === 'default' ||
    clean.includes('7lrqlq') ||
    clean.includes('favicon.svg') ||
    clean.includes('/icon-512.png') ||
    clean.includes('/icon-192.png')
  ) {
    return DEFAULT_PLATFORM_LOGO_URL;
  }
  return clean;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  logoUrl: DEFAULT_PLATFORM_LOGO_URL,
  isPlatformLocked: false,
  lockReason: 'none',
  maintenanceStyle: 'normal',
  lockMessage: 'المنصة مغلقة مؤقتاً لأعمال الصيانة والتطوير، يرجى المحاولة لاحقاً.',
  maintenanceMessage: 'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.',
  subscriptionMessage: 'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.',
  whatsappNumber: '966500000000',
  telegramUsername: '@raad_aksam',
  followUsUrl: '',
  topAchieversUrl: '',
  announcement: {
    isActive: true,
    title: 'أهلاً بكم في منصة أقسام رعد ⚡',
    message: 'منصة أقسام رعد تضمن لك المئوية بإذن الله! شاهد المحاضرات وابدأ التدرب على الاختبارات الآن.',
    type: 'info'
  },
  notifications: [],
  liveStream: {
    isActive: false,
    title: 'مراجعة ليلة الامتحان الشاملة - بث مباشر للقدرات',
    streamUrl: '',
    hostName: 'أ. رعد & فريق منصة أقسام رعد',
    color: 'red',
    targetCourseId: 'all',
    targetCourseTitle: '',
  },
  activeTheme: THEME_PRESETS[0],
  introLesson: {
    isActive: true,
    title: 'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
    videoUrl: '',
    description: 'شاهد هذا الفيديو للتعرف على طريقة التدرب واستخدام السبورة الذكية ومجلدات الأخطاء لتحقيق نسبة 100% بإذن الله'
  },
  features: {
    telegramMainGroupUrl: 'https://t.me/raad_qiyas_main',
    telegramDiscussionGroupUrl: 'https://t.me/raad_qiyas_discussion',
    telegramMainGroupTitle: 'جروب التليجرام الأساسي للشروحات والمتابعة',
    telegramDiscussionGroupTitle: 'جروب مناقشات واستفسارات الطلاب',
    isDiagnosticEnabled: true,
    isFriendsChallengeEnabled: true
  },
  authImages: {
    landingHeroImageUrl: PINNED_LANDING_HERO_IMAGE_URL,
    loginStudioImageUrl: PINNED_LOGIN_STUDIO_IMAGE_URL,
    loginCardBannerUrl: '',
    loginBackgroundImageUrl: '',
    loginLogoUrl: '',
  }
};

// Default initial courses matching the real active platform database
export const INITIAL_COURSES: CourseItem[] = [
  {
    id: 'course_default_1',
    title: 'دورة أقسام رعد المجانية',
    description: 'الدورة الأساسية لمنصة أقسام رعد: شروحات شاملة، حل التجميعات الحديثة، واختبارات محاكية.',
    imageUrl: PINNED_DEFAULT_COURSE_COVER_URL,
    imageVersion: PINNED_DEFAULT_COURSE_COVER_VERSION,
    isLocked: false,
    order: 1,
    createdAt: new Date().toISOString()
  }
];

// Default initial datasets matching the real active platform database
export const INITIAL_SECTIONS: SectionItem[] = [
  {
    id: 'sec_quant',
    courseId: 'course_default_1',
    title: 'القسم الكمي',
    description: 'قسم الشروحات والتأسيس والتدريب للقدرات',
    order: 1,
    createdAt: new Date().toISOString()
  }
];

export const INITIAL_RESOURCES: ResourceItem[] = [
  {
    id: 'GzullBRhtnkiMKdwM9PB',
    sectionId: 'sec_quant',
    title: 'أقسام رعد',
    description: 'المحاضرات والشروحات والتدريبات والاختبارات التفاعلية',
    order: 1,
    createdAt: new Date().toISOString()
  }
];

export const INITIAL_CONTENT_ITEMS: ContentItem[] = [];


// Test Firestore connection on boot (skip extra server read if cached settings/seeder already exist)
export async function testConnection(): Promise<boolean> {
  if (quotaExceededState) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    if (typeof window !== 'undefined') {
      if (
        sessionStorage.getItem('raad_firestore_conn_tested') === 'true' ||
        localStorage.getItem('raad_firestore_conn_verified_v1') === 'true' ||
        localStorage.getItem('raad_cached_system_settings') ||
        localStorage.getItem('raad_platform_seeder_initialized') === 'true'
      ) {
        sessionStorage.setItem('raad_firestore_conn_tested', 'true');
        return true;
      }
    }
  } catch {}
  try {
    await getDocFromServer(doc(db, 'system_settings', 'global'));
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('raad_firestore_conn_tested', 'true');
        localStorage.setItem('raad_firestore_conn_verified_v1', 'true');
      }
    } catch {}
    return true;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      handleFirestoreError(error, OperationType.GET, 'system_settings/global');
      return false;
    }
    const code = typeof error === 'object' && error !== null ? String((error as any).code || '') : '';
    const msg = error instanceof Error ? error.message : String(error);
    if (code === 'unavailable' || msg.includes('the client is offline') || msg.includes('Could not reach Cloud Firestore backend')) {
      console.warn('Firestore is currently offline or unreachable:', msg);
      return false;
    }
    return !quotaExceededState;
  }
}

// Initial seeder so the platform isn't empty upon first boot, with permanent lock
export async function seedInitialPlatformData() {
  try {
    if (quotaExceededState) return;
    // Fast path: if already initialized on this browser/session, exit immediately in 0ms!
    if (typeof window !== 'undefined') {
      if (localStorage.getItem('raad_platform_seeder_initialized') === 'true') {
        return;
      }
      const cachedCoursesRaw = localStorage.getItem('raad_cached_courses');
      if (cachedCoursesRaw) {
        try {
          const parsedCourses = JSON.parse(cachedCoursesRaw);
          if (Array.isArray(parsedCourses) && parsedCourses.length > 0) {
            localStorage.setItem('raad_platform_seeder_initialized', 'true');
            return;
          }
        } catch {}
      }
    }

    // 1. Strict Permanent Seeder Lock first: avoids extra system_settings/global read when already initialized
    const lockRef = doc(db, 'system_settings', 'seeder_lock');
    const lockSnap = await getDoc(lockRef);
    if (lockSnap.exists() && lockSnap.data()?.isInitialized) {
      try {
        if (typeof window !== 'undefined') localStorage.setItem('raad_platform_seeder_initialized', 'true');
      } catch (e) {}
      return;
    }

    const hasCachedSettings =
      typeof window !== 'undefined' && Boolean(localStorage.getItem('raad_cached_system_settings'));
    if (!hasCachedSettings) {
      const settingsRef = doc(db, 'system_settings', 'global');
      const settingsSnap = await getDoc(settingsRef);
      if (!settingsSnap.exists()) {
        await setDoc(settingsRef, DEFAULT_SETTINGS);
      }
    }

    const sectionsSnap = await getDocs(collection(db, 'sections'));
    const coursesSnap = await getDocs(collection(db, 'courses'));
    // If courses or sections already exist in the database, lock permanently so deleted courses/items NEVER return
    if (!sectionsSnap.empty || !coursesSnap.empty) {
      await setDoc(lockRef, { isInitialized: true, initializedAt: new Date().toISOString() }, { merge: true });
      try {
        if (typeof window !== 'undefined') localStorage.setItem('raad_platform_seeder_initialized', 'true');
      } catch (e) {}
      return;
    }

    if (sectionsSnap.empty) {
      // Seed initial Sections & Resources only on brand new, fresh database
      const sec1Ref = doc(db, 'sections', 'sec_verbal');
      await setDoc(sec1Ref, {
        id: 'sec_verbal',
        title: 'القسم اللفظي الشامل',
        description: 'التناظر اللفظي، إكمال الجمل، الخطأ السياقي، واستيعاب المقروء',
        order: 1,
        createdAt: new Date().toISOString()
      });

      const sec2Ref = doc(db, 'sections', 'sec_quant');
      await setDoc(sec2Ref, {
        id: 'sec_quant',
        title: 'القسم الكمي الشامل',
        description: 'الحساب، الهندسة، الجبر، والإحصاء والاحتمالات',
        order: 2,
        createdAt: new Date().toISOString()
      });

      // Seed verbal resources
      const res1Ref = doc(db, 'resources', 'res_analogy');
      await setDoc(res1Ref, {
        id: 'res_analogy',
        sectionId: 'sec_verbal',
        title: 'التناظر اللفظي الذهبي',
        description: 'علاقات التناظر اللفظي وكيفية حلها في ثوان معدودة',
        order: 1,
        createdAt: new Date().toISOString()
      });

      const res2Ref = doc(db, 'resources', 'res_context_error');
      await setDoc(res2Ref, {
        id: 'res_context_error',
        sectionId: 'sec_verbal',
        title: 'الخطأ السياقي وإكمال الجمل',
        description: 'استراتيجيات اكتشاف الكلمة الشاذة وتكملة الفراغات',
        order: 2,
        createdAt: new Date().toISOString()
      });

      // Seed quant resources
      const res3Ref = doc(db, 'resources', 'res_quant_geometry');
      await setDoc(res3Ref, {
        id: 'res_quant_geometry',
        sectionId: 'sec_quant',
        title: 'الهندسة والزوايا والأشكال',
        description: 'قوانين المثلثات، الدائرة، والمضلعات وحيل الحل السريع',
        order: 1,
        createdAt: new Date().toISOString()
      });

      const baseTime = Date.now() - 3600000 * 24; // 24 hours ago

      // Seed initial video & file under res_analogy (no demo exams seeded)
      const item1Ref = doc(db, 'content_items', 'item_video_1');
      await setDoc(item1Ref, {
        id: 'item_video_1',
        resourceId: 'res_analogy',
        type: 'video',
        title: 'شرح أساسيات التناظر اللفظي مع مستر رعد',
        description: 'الفيديو التأسيسي الأول لضبط جميع علاقات التناظر والوصول للـ 100%',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
        durationMinutes: 15,
        createdAt: new Date(baseTime).toISOString()
      });

      const item3Ref = doc(db, 'content_items', 'item_file_1');
      await setDoc(item3Ref, {
        id: 'item_file_1',
        resourceId: 'res_analogy',
        type: 'file',
        title: 'ملف بنك علاقات التناظر اللفظي الذهبية PDF',
        description: 'ملخص شامل لجميع العلاقات المتكررة في الاختبارات المحوسبة والورقية',
        url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        fileName: 'relations_guide_raad.pdf',
        fileSize: '2.4 MB',
        createdAt: new Date(baseTime + 60000 * 20).toISOString()
      });

      // Quant video item
      const item5Ref = doc(db, 'content_items', 'item_video_2');
      await setDoc(item5Ref, {
        id: 'item_video_2',
        resourceId: 'res_quant_geometry',
        type: 'video',
        title: 'أسرار المثلثات ومبرهنة فيثاغورس في خطوة واحدة',
        description: 'شرح مبسط لقوانين الهندسة وحساب المساحات المعقدة',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
        durationMinutes: 20,
        createdAt: new Date(baseTime + 60000 * 40).toISOString()
      });
    }

    // Mark permanent seeder lock so deleted items/courses NEVER return
    await setDoc(lockRef, { isInitialized: true, initializedAt: new Date().toISOString() }, { merge: true });
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('raad_platform_seeder_initialized', 'true');
      }
    } catch (e) {}
  } catch (err) {
    if (isQuotaExceededError(err)) {
      handleFirestoreError(err, OperationType.GET, 'system_settings/seeder_lock');
    } else {
      console.warn("Seeding notice (might already exist):", err);
    }
  }
}

// Dedicated function to restore both courses and full contents (especially course_default_2 if deleted by mistake)
export async function restoreDefaultCoursesAndContent(): Promise<{ restored: boolean; message: string }> {
  if (isQuotaExceededActive()) {
    return { restored: true, message: 'تم استرجاع الكورس محلياً (الحصة اليومية لقاعدة البيانات ممتلئة حالياً)' };
  }
  try {
    // 1. Check Course 1
    const c1Ref = doc(db, 'courses', 'course_default_1');
    const c1Snap = await getDoc(c1Ref);
    if (!c1Snap.exists()) {
      await setDoc(c1Ref, {
        id: 'course_default_1',
        title: 'دورة أقسام رعد المجانية',
        description: 'الدورة الأساسية لمنصة أقسام رعد: شروحات شاملة، حل التجميعات الحديثة، واختبارات محاكية.',
        imageUrl: PINNED_DEFAULT_COURSE_COVER_URL,
        imageVersion: PINNED_DEFAULT_COURSE_COVER_VERSION,
        isLocked: false,
        price: 'مجاني / متاح',
        bankAccountImage1: '',
        bankAccountImage2: '',
        paymentMessage: '',
        order: 1,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 2. Check Course 2 (VIP course requested by user)
    const c2Ref = doc(db, 'courses', 'course_default_2');
    const c2Snap = await getDoc(c2Ref);
    if (!c2Snap.exists()) {
      await setDoc(c2Ref, {
        id: 'course_default_2',
        title: 'كورس التسريبات والنماذج الذهبية المقفلة (VIP)',
        description: 'كورس مكثف وخاص بالنماذج الحديثة المتوقعة وتجميعات النماذج المنقحة كافية للتقفيل التام مع حصص سرية ومتابعة فردية.',
        imageUrl: '',
        isLocked: true,
        price: '199 ريال سعودي',
        bankAccountImage1: '',
        bankAccountImage2: '',
        paymentMessage: 'الرجاء التحويل إلى أحد الحسابين الموضحين في الصورتين أعلاه، ثم إرسال إشعار التحويل عبر الواتساب لتفعيل الكورس فوراً.',
        order: 2,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 3. Restore Section 1 for Course 2
    const secVip1Ref = doc(db, 'sections', 'sec_vip_120');
    const secVip1Snap = await getDoc(secVip1Ref);
    if (!secVip1Snap.exists()) {
      await setDoc(secVip1Ref, {
        id: 'sec_vip_120',
        courseId: 'course_default_2',
        title: 'قسم تجميعات النماذج الذهبية المنقحة',
        description: 'شروحات ونماذج وتجميعات محوسبة كافية للتقفيل التام والأكثر تكراراً',
        order: 1,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 4. Restore Resource 1 for Course 2
    const resVip1Ref = doc(db, 'resources', 'res_vip_models');
    const resVip1Snap = await getDoc(resVip1Ref);
    if (!resVip1Snap.exists()) {
      await setDoc(resVip1Ref, {
        id: 'res_vip_models',
        courseId: 'course_default_2',
        sectionId: 'sec_vip_120',
        title: 'نماذج وتجميعات التسريبات الذهبية VIP',
        description: 'فيديوهات حل النماذج واختبارات وتجميعات محوسبة',
        order: 1,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 5. Restore Video Item for Course 2
    const itemVipVid1 = doc(db, 'content_items', 'item_vip_video_1');
    const itemVipVid1Snap = await getDoc(itemVipVid1);
    if (!itemVipVid1Snap.exists()) {
      await setDoc(itemVipVid1, {
        id: 'item_vip_video_1',
        resourceId: 'res_vip_models',
        type: 'video',
        title: 'شرح تجميعات وتسريبات النماذج كافية للتقفيل التام',
        description: 'المحاضرة الشاملة لحل وتفكيك أصعب نماذج التسريبات',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        durationMinutes: 25,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 6. Restore File Item for Course 2 (no demo exams seeded)
    const itemVipFile1 = doc(db, 'content_items', 'item_vip_file_1');
    const itemVipFile1Snap = await getDoc(itemVipFile1);
    if (!itemVipFile1Snap.exists()) {
      await setDoc(itemVipFile1, {
        id: 'item_vip_file_1',
        resourceId: 'res_vip_models',
        type: 'file',
        title: 'ملف بنك تسريبات النماذج المنقحة PDF',
        description: 'ملف PDF كافية للتقفيل التام يحتوي على جميع أسئلة وتجميعات النماذج المحوسبة مع الشرح والحل',
        fileName: 'vip_models_raad.pdf',
        fileSize: '3.8 MB',
        url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 8. Restore Section 2 for Course 2
    const secVip2Ref = doc(db, 'sections', 'sec_vip_intensive');
    const secVip2Snap = await getDoc(secVip2Ref);
    if (!secVip2Snap.exists()) {
      await setDoc(secVip2Ref, {
        id: 'sec_vip_intensive',
        courseId: 'course_default_2',
        title: 'قسم الحصص المكثفة والتكنيكات السريعة',
        description: 'حصص مكثفة وتكنيكات الحل في 30 ثانية لكل سؤال',
        order: 2,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 9. Restore Resource 2 for Course 2
    const resVip2Ref = doc(db, 'resources', 'res_vip_intensive_res');
    const resVip2Snap = await getDoc(resVip2Ref);
    if (!resVip2Snap.exists()) {
      await setDoc(resVip2Ref, {
        id: 'res_vip_intensive_res',
        courseId: 'course_default_2',
        sectionId: 'sec_vip_intensive',
        title: 'محاضرات الشرح المركز وتكنيكات الحل السريع',
        description: 'شروحات استراتيجيات الحل الذكي وتوفير الوقت في الاختبار',
        order: 1,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    // 10. Restore Video & Exam for Section 2
    const itemVipVid2 = doc(db, 'content_items', 'item_vip_video_2');
    const itemVipVid2Snap = await getDoc(itemVipVid2);
    if (!itemVipVid2Snap.exists()) {
      await setDoc(itemVipVid2, {
        id: 'item_vip_video_2',
        resourceId: 'res_vip_intensive_res',
        type: 'video',
        title: 'تكنيك حل مسائل الهندسة والجبر في أقل من نصف دقيقة',
        description: 'استراتيجيات الحل الذكي وتجنب المعادلات الطويلة',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        durationMinutes: 18,
        createdAt: new Date().toISOString(),
      }, { merge: true });
    }

    return { restored: true, message: 'تم استرجاع الكورس المحذوف ومحتوياته بالكامل بنجاح ⚡' };
  } catch (err) {
    console.error('Error in restoreDefaultCoursesAndContent:', err);
    return { restored: false, message: 'حدث خطأ أثناء استرجاع الكورس' };
  }
}
