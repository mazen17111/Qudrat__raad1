import React, { useState, useEffect, useRef } from 'react';
import {
  Mail,
  Lock,
  User,
  Sun,
  Moon,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Sparkles,
  Send,
  UserPlus,
  Wrench,
  X,
  Info,
  ShieldCheck,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { StudentUser, SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { TelegramLoginCard } from './TelegramLoginCard';
import { LandingPage } from './LandingPage';
import { getImageProxyUrl } from '../utils/courseCoversCache';
import {
  db,
  resolveLoginStudioImageUrl,
  OperationType,
  isQuotaExceededError,
  isQuotaExceededActive,
  isTransientFirestoreError,
  handleFirestoreError,
  runResilientFirestoreWrite,
} from '../firebase';
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
} from 'firebase/firestore';
import {
  getCachedTelegramUser,
  saveCachedTelegramUser,
  markTelegramUserPendingSync,
  clearTelegramUserPendingSync,
  removeCachedTelegramUser,
  buildFallbackTelegramUser,
} from '../utils/telegramUserCache';
import {
  checkLocalStudentLifecycle,
  checkStudentLifecycle,
  ensureLegacyBansResetOnce,
  isBanDocEffectiveAfterReset,
  normalizeStudentPostBanReset,
  parseIsoTimestampMs,
  wipeAllClientDataForDeletedStudent,
} from '../utils/studentAccountLifecycle';
import { createLocalFolder } from '../utils/studentFoldersStore';
import {
  findPersistentStudentProfile,
  getAllLocalFallbackStudents,
  loadAdminStudentsDirectoryIdb,
  mergeUserWithPersistentProfile,
  purgePersistentAccountData,
  pushStudentToServerDirectorySilent,
  saveAccountEnrolledCourses,
  savePersistentStudentProfile,
} from '../utils/studentPersistenceFallback';
import { saveStudentSessionDurable } from '../utils/studentSessionStore';
import { queuePendingUserPatch } from '../utils/firestoreSyncQueue';
import { PlatformFooter } from './PlatformFooter';
import { useDialect } from '../utils/dialect';
import { navigateBack, navigateTo, useAppRoute } from '../utils/appRouter';
import authStudioImg from '../assets/images/auth_study_studio_1796390022735.jpg';

interface AuthViewProps {
  onSuccessAuth: (user: StudentUser) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  systemSettings: SystemSettings;
  onSecretTriggerAdmin: () => void;
}

const AUTH_QUERY_TIMEOUT_MS = 5500;
const AUTH_WRITE_FAST_WAIT_MS = 2500;
const AUTH_FETCH_TIMEOUT_MS = 5000;
const TG_VERIFY_TIMEOUT_MS = 2600;
const TG_FALLBACK_QUERY_TIMEOUT_MS = 1800;
const TG_RESOLVE_TIMEOUT_MS = 1800;
const TG_LIFECYCLE_FAST_TIMEOUT_MS = 600;

class AuthTimeoutError extends Error {
  constructor(operation = 'auth-operation') {
    super(`Timed out during ${operation}`);
    this.name = 'AuthTimeoutError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, operation: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new AuthTimeoutError(operation));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  ms = AUTH_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function queryWithTimeoutAndCacheFallback(
  q: ReturnType<typeof query>,
  timeoutMs = AUTH_QUERY_TIMEOUT_MS,
  operation = 'firestore-query',
  preferServer = false
): Promise<{
  snap: Awaited<ReturnType<typeof getDocs>>;
  fromCache: boolean;
  timedOut: boolean;
}> {
  const emptySnap = { empty: true, docs: [], forEach: () => {} } as any;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isQuotaExceededActive() || isOffline) {
    const cachedSnap = await getDocsFromCache(q).catch(() => emptySnap);
    return { snap: cachedSnap, fromCache: true, timedOut: false };
  }

  try {
    const snap = await withTimeout(
      preferServer ? getDocsFromServer(q).catch(() => getDocs(q)) : getDocs(q),
      timeoutMs,
      operation
    );
    return { snap, fromCache: snap.metadata.fromCache, timedOut: false };
  } catch (err) {
    const timedOut = err instanceof AuthTimeoutError;
    const cachedSnap = await getDocsFromCache(q).catch(() => emptySnap);
    if (
      (cachedSnap && !cachedSnap.empty) ||
      timedOut ||
      isQuotaExceededError(err) ||
      isTransientFirestoreError(err)
    ) {
      return { snap: cachedSnap, fromCache: true, timedOut };
    }
    throw err;
  }
}

function stripUndefinedFields<T extends Record<string, any>>(obj: T): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean;
}

async function lookupStudentInServerDirectory(cleanEmail: string): Promise<StudentUser | null> {
  try {
    const res = await fetchWithTimeout('/api/students-directory', { method: 'GET', cache: 'no-store' }, 900);
    const ctype = res.headers.get('content-type') || '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    const data = await res.json();
    const list: StudentUser[] = Array.isArray(data?.students) ? data.students : [];
    const match = list.find(
      (st) =>
        st &&
        !st.isDeleted &&
        typeof st.email === 'string' &&
        st.email.trim().toLowerCase() === cleanEmail
    );
    return match || null;
  } catch {
    return null;
  }
}

async function lookupStudentInLocalAndIdbFallbacks(cleanEmail: string): Promise<StudentUser | null> {
  try {
    const directLocal = findPersistentStudentProfile({ email: cleanEmail });
    if (directLocal && !directLocal.isDeleted) {
      return directLocal;
    }
  } catch {}

  try {
    const allLocalFallback = getAllLocalFallbackStudents();
    const localDirMatch = allLocalFallback.find(
      (st) =>
        st &&
        !st.isDeleted &&
        typeof st.email === 'string' &&
        st.email.trim().toLowerCase() === cleanEmail
    );
    if (localDirMatch) return localDirMatch;
  } catch {}

  try {
    const idbList = await loadAdminStudentsDirectoryIdb();
    const idbMatch = idbList.find(
      (st) =>
        st &&
        !st.isDeleted &&
        typeof st.email === 'string' &&
        st.email.trim().toLowerCase() === cleanEmail
    );
    if (idbMatch) return idbMatch;
  } catch {}

  try {
    const cachedAllSnap = await getDocsFromCache(collection(db, 'users'));
    let matchedFromCache: StudentUser | null = null;
    cachedAllSnap.forEach((d) => {
      if (matchedFromCache) return;
      const data = d.data() as Partial<StudentUser> | undefined;
      if (
        data &&
        !data.isDeleted &&
        typeof data.email === 'string' &&
        data.email.trim().toLowerCase() === cleanEmail
      ) {
        matchedFromCache = { ...(data || {}), id: d.id } as StudentUser;
      }
    });
    if (matchedFromCache) return matchedFromCache;
  } catch {}

  return await lookupStudentInServerDirectory(cleanEmail);
}

function getStudentCandidatePasswords(u: Partial<StudentUser> & Record<string, any>): unknown[] {
  return [u?.password, u?.rawPassword, u?.pass, u?.userPassword];
}

function matchesAnyStudentPassword(
  u: (Partial<StudentUser> & Record<string, any>) | null | undefined,
  enteredPassword: string
): boolean {
  if (!u) return false;
  return getStudentCandidatePasswords(u).some((candidate) =>
    matchesStudentPassword(candidate, enteredPassword)
  );
}

function matchesStudentPassword(storedPassword: unknown, enteredPassword: string): boolean {
  const normalizedStored =
    typeof storedPassword === 'string'
      ? storedPassword
      : typeof storedPassword === 'number' && Number.isFinite(storedPassword)
      ? String(storedPassword)
      : '';
  if (!normalizedStored) return false;
  if (normalizedStored === enteredPassword) return true;
  const trimmedStored = normalizedStored.trim();
  const trimmedEntered = enteredPassword.trim();
  return Boolean(trimmedStored.length >= 4 && trimmedStored === trimmedEntered);
}

const EMAIL_VALIDATION_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatArabicAuthError(err: any, isSignUpMode: boolean): string {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();

  if (code.includes('invalid-email')) {
    return 'صيغة البريد الإلكتروني غير صحيحة، يرجى التحقق منها.';
  }
  if (code.includes('weak-password')) {
    return 'كلمة المرور ضعيفة، يجب أن لا تقل عن 6 أحرف أو أرقام.';
  }
  if (code.includes('email-already-in-use')) {
    return 'هذا البريد الإلكتروني مسجل بالفعل، يرجى تسجيل الدخول.';
  }
  if (code.includes('wrong-password') || code.includes('invalid-credential')) {
    return 'كلمة المرور غير صحيحة أو لا تطابق الحساب المسجل.';
  }
  if (code.includes('user-not-found')) {
    return 'لا يوجد حساب مسجل بهذا البريد الإلكتروني، يمكنك إنشاء حساب جديد.';
  }
  if (code.includes('too-many-requests')) {
    return 'تم إرسال محاولات كثيرة متتالية، يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.';
  }
  if (code.includes('permission-denied') || msg.includes('permission')) {
    return 'تعذر التحقق من صلاحيات الوصول للخادم حالياً، يرجى المحاولة مرة أخرى.';
  }
  if (isQuotaExceededError(err)) {
    return 'الخادم يواجه ضغطاً مؤقتاً حالياً، يرجى المحاولة مرة أخرى بعد قليل أو استخدام الدخول عبر تليجرام.';
  }
  if (err instanceof AuthTimeoutError || msg.includes('timeout')) {
    return 'انتهت مهلة الاتصال بالخادم، يرجى التأكد من الإنترنت والمحاولة مرة أخرى.';
  }
  if (
    isTransientFirestoreError(err) ||
    code.includes('network') ||
    code.includes('unavailable') ||
    code.includes('internal') ||
    code.includes('failed-precondition') ||
    code.includes('cancelled') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline')
  ) {
    return 'تعذر الاتصال بالخادم حالياً، يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.';
  }
  return isSignUpMode
    ? 'حدث خطأ غير متوقع أثناء إنشاء الحساب، يرجى مراجعة البيانات والمحاولة مرة أخرى.'
    : 'حدث خطأ غير متوقع أثناء تسجيل الدخول، يرجى التأكد من البريد الإلكتروني وكلمة المرور والمحاولة مرة أخرى.';
}

export const AuthView: React.FC<AuthViewProps> = ({
  onSuccessAuth,
  isDarkMode,
  toggleDarkMode,
  systemSettings,
  onSecretTriggerAdmin,
}) => {
  const { t } = useDialect();
  const route = useAppRoute();
  const viewMode: 'landing' | 'login' =
    route.kind === 'login' || route.kind === 'signup' ? 'login' : 'landing';
  const [authMode, setAuthMode] = useState<'telegram' | 'email'>(() =>
    route.kind === 'signup' ? 'email' : 'telegram'
  );
  const [studioImgFailed, setStudioImgFailed] = useState(false);

  const [isSignUp, setIsSignUp] = useState(() => route.kind === 'signup');

  useEffect(() => {
    if (route.kind === 'signup') {
      setIsSignUp(true);
      setAuthMode('email');
    } else if (route.kind === 'login') {
      setIsSignUp(false);
    }
  }, [route.kind]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [telegramWidgetReady, setTelegramWidgetReady] = useState(false);
  const [telegramWidgetSlow, setTelegramWidgetSlow] = useState(false);
  const [error, setError] = useState('');
  const [showUnderDevModal, setShowUnderDevModal] = useState(false);
  const telegramContainerRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef(true);
  const authSubmitAttemptRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const resolveTelegramFallbackUser = async (params: {
    telegramIdStr: string;
    name?: string;
    username?: string;
    photoUrl?: string;
    deletedAt?: number;
    forceFresh?: boolean;
    skipLifecycleCheck?: boolean;
  }): Promise<{ user: StudentUser; blocked?: boolean }> => {
    const {
      telegramIdStr,
      name,
      username,
      photoUrl,
      deletedAt = 0,
      forceFresh = false,
      skipLifecycleCheck = false,
    } = params;

    const lifecycle = skipLifecycleCheck
      ? checkLocalStudentLifecycle({ telegramId: telegramIdStr })
      : await Promise.race([
          checkStudentLifecycle({ telegramId: telegramIdStr }),
          new Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }>((resolve) =>
            window.setTimeout(() => resolve(checkLocalStudentLifecycle({ telegramId: telegramIdStr })), TG_LIFECYCLE_FAST_TIMEOUT_MS)
          ),
        ]);
    if (lifecycle.status === 'permanently_banned') {
      return { user: { id: '', isDeleted: true } as StudentUser, blocked: true };
    }
    const effectiveDeletedAt = Math.max(deletedAt, lifecycle.deletedAt || 0);
    const shouldForceFresh = forceFresh || effectiveDeletedAt > 0;

    if (shouldForceFresh) {
      await wipeAllClientDataForDeletedStudent({ telegramId: telegramIdStr });
    }

    if (!shouldForceFresh) {
      try {
        const q = query(collection(db, 'users'), where('telegramId', '==', telegramIdStr));
        const cachedSnap = await getDocsFromCache(q);
        for (const d of cachedSnap.docs) {
          const data = d.data() as Partial<StudentUser>;
          if (data.isDeleted) {
            return { user: { id: d.id, ...data } as StudentUser, blocked: true };
          }
          if (effectiveDeletedAt > 0 && parseIsoTimestampMs(data.createdAt) <= effectiveDeletedAt) {
            continue;
          }
          return {
            user: buildFallbackTelegramUser({
              telegramId: telegramIdStr,
              name,
              username,
              photoUrl,
              existing: { id: d.id, ...data } as StudentUser,
            }),
          };
        }
      } catch {}

      const localCached = getCachedTelegramUser(telegramIdStr);
      if (localCached) {
        if (localCached.isDeleted) {
          return { user: localCached, blocked: true };
        }
        if (effectiveDeletedAt === 0 || parseIsoTimestampMs(localCached.createdAt) > effectiveDeletedAt) {
          return {
            user: buildFallbackTelegramUser({
              telegramId: telegramIdStr,
              name,
              username,
              photoUrl,
              existing: localCached,
            }),
          };
        }
      }
    }

    try {
      const resp = await fetchWithTimeout('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramId: telegramIdStr,
          name,
          username,
          photoUrl,
        }),
      }, TG_RESOLVE_TIMEOUT_MS);
      if (resp.status === 403) {
        return { user: { id: '', isDeleted: true } as StudentUser, blocked: true };
      }
      if (resp.ok) {
        const data = await resp.json();
        if (data?.blocked) {
          return { user: { id: '', isDeleted: true } as StudentUser, blocked: true };
        }
        if (data?.ok && data.user) {
          const srvUser = data.user as StudentUser;
          if (srvUser.isDeleted) {
            return { user: srvUser, blocked: true };
          }
          if (effectiveDeletedAt === 0 || parseIsoTimestampMs(srvUser.createdAt) > effectiveDeletedAt) {
            return {
              user: buildFallbackTelegramUser({
                telegramId: telegramIdStr,
                name,
                username,
                photoUrl,
                existing: srvUser,
              }),
            };
          }
        }
      }
    } catch {}

    const freshUser = buildFallbackTelegramUser({
      telegramId: telegramIdStr,
      name,
      username,
      photoUrl,
      existing: null,
      forceFresh: shouldForceFresh,
    });
    if (shouldForceFresh) {
      createLocalFolder(freshUser.id, {
        courseId: 'course_default_1',
        title: 'مجلد الأخطاء',
        isDefaultMistakesFolder: true,
      });
    }
    const resolvedFresh = shouldForceFresh ? freshUser : mergeUserWithPersistentProfile(freshUser);
    return { user: resolvedFresh };
  };

  const finalizeTelegramLogin = (
    authenticatedUser: StudentUser,
    options?: { skipServerSync?: boolean }
  ) => {
    const hydratedUser = mergeUserWithPersistentProfile(authenticatedUser);
    saveStudentSessionDurable(hydratedUser);
    savePersistentStudentProfile(hydratedUser);
    saveCachedTelegramUser(hydratedUser);

    const gainedLocalEnrollments =
      (hydratedUser.enrolledCourseIds?.length || 0) >
      (authenticatedUser.enrolledCourseIds?.length || 0);

    if (!options?.skipServerSync || gainedLocalEnrollments) {
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          telegramId: hydratedUser.telegramId,
          user: hydratedUser,
        }),
      }).catch(() => {});
    }

    onSuccessAuth(hydratedUser);
  };

  const handleTelegramAuthSuccess = async (tgUser: any) => {
    if (!tgUser || !tgUser.id) return;
    setTelegramLoading(true);
    setError('');

    const tgIdStr = String(tgUser.id).trim();
    const firstName = tgUser.first_name ? String(tgUser.first_name).trim() : '';
    const lastName = tgUser.last_name ? String(tgUser.last_name).trim() : '';
    const fullName =
      [firstName, lastName].filter(Boolean).join(' ') ||
      (tgUser.username ? String(tgUser.username).trim() : '') ||
      `طالب_${tgIdStr}`;
    const username = tgUser.username ? String(tgUser.username).trim() : '';
    const photoUrl = tgUser.photo_url ? String(tgUser.photo_url).trim() : '';

    try {
      // 0ms synchronous local ban/delete check before touching network
      const localLifecycle = checkLocalStudentLifecycle({ telegramId: tgIdStr });
      if (localLifecycle.status === 'permanently_banned') {
        removeCachedTelegramUser(tgIdStr);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      const resetCutoffMs = Number(systemSettings.studentsResetAt) || 0;
      let deletedAt = Math.max(
        localLifecycle.status === 'normal_deleted' ? localLifecycle.deletedAt || 0 : 0,
        resetCutoffMs
      );
      if (deletedAt > 0) {
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
      }

      // Primary authoritative path: server HMAC verification + cache-first user resolution (checks lifecycle on server too)
      if (tgUser.hash && tgUser.auth_date) {
        try {
          const resp = await fetchWithTimeout('/api/telegram/verify-widget', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: tgUser.id,
              first_name: tgUser.first_name,
              last_name: tgUser.last_name,
              username: tgUser.username,
              photo_url: tgUser.photo_url,
              auth_date: tgUser.auth_date,
              hash: tgUser.hash,
            }),
          }, TG_VERIFY_TIMEOUT_MS);
          const data = await resp.json().catch(() => ({}));

          if (resp.ok && data?.ok && data?.verified && data?.user) {
            const srvUser = data.user as StudentUser;
            const isStalePostReset =
              resetCutoffMs > 0 && parseIsoTimestampMs(srvUser.createdAt) <= resetCutoffMs;
            if (!isStalePostReset) {
              clearTelegramUserPendingSync(tgIdStr);
              finalizeTelegramLogin(srvUser, { skipServerSync: true });
              return;
            }
            await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
          }

          if (resp.status === 403 || (resp.status === 401 && data?.blocked)) {
            removeCachedTelegramUser(tgIdStr);
            setError(data?.error || 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
            return;
          }

          if (resp.status === 401 && data?.reason === 'signature_mismatch') {
            setError(data?.error || 'تعذر التحقق من توقيع تليجرام، يرجى المحاولة مرة أخرى.');
            return;
          }
        } catch (verifyErr) {
          console.warn('Telegram widget server verify skipped, continuing with fast fallback:', verifyErr);
        }
      }

      // Fast lifecycle check (capped at 600ms) only if server verify did not handle the request
      const remoteLifecycle = await Promise.race([
        checkStudentLifecycle({ telegramId: tgIdStr }),
        new Promise<typeof localLifecycle>((resolve) =>
          window.setTimeout(() => resolve(localLifecycle), TG_LIFECYCLE_FAST_TIMEOUT_MS)
        ),
      ]);
      if (remoteLifecycle.status === 'permanently_banned') {
        removeCachedTelegramUser(tgIdStr);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      if (remoteLifecycle.status === 'normal_deleted' && (remoteLifecycle.deletedAt || 0) > deletedAt) {
        deletedAt = remoteLifecycle.deletedAt || 0;
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
      }

      // Check 0ms local cached profile ONLY when offline/quota-blocked so live locks/deletions are always respected online
      const localCached = getCachedTelegramUser(tgIdStr);
      if (localCached) {
        if (localCached.isDeleted) {
          removeCachedTelegramUser(tgIdStr);
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
          return;
        }
        const localIsPostReset =
          deletedAt === 0 || parseIsoTimestampMs(localCached.createdAt) > deletedAt;
        if (!localIsPostReset) {
          removeCachedTelegramUser(tgIdStr);
        } else if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
          const updatedLocal = buildFallbackTelegramUser({
            telegramId: tgIdStr,
            name: fullName,
            username,
            photoUrl,
            existing: localCached,
          });
          finalizeTelegramLogin(updatedLocal);
          return;
        }
      }

      let firestoreResolvedUser: StudentUser | null = null;
      let isAccountBlocked = false;
      try {
        if (!isQuotaExceededActive()) {
          const bannedQ = query(collection(db, 'banned_emails'), where('telegramId', '==', tgIdStr));
          const userQ = query(collection(db, 'users'), where('telegramId', '==', tgIdStr));

          // Run banned_emails + users queries IN PARALLEL with tight timeout (server-preferred)
          const [bannedRes, userRes] = await Promise.all([
            queryWithTimeoutAndCacheFallback(bannedQ, TG_FALLBACK_QUERY_TIMEOUT_MS, 'tg-banned-check', true).catch(
              () => ({ snap: { empty: true, docs: [] } as any, fromCache: true, timedOut: true })
            ),
            queryWithTimeoutAndCacheFallback(userQ, TG_FALLBACK_QUERY_TIMEOUT_MS, 'tg-user-lookup', true).catch(
              () => ({ snap: { empty: true, docs: [] } as any, fromCache: true, timedOut: true })
            ),
          ]);

          if (bannedRes.snap.docs.some((d: any) => isBanDocEffectiveAfterReset(d.data()))) {
            isAccountBlocked = true;
          } else {
            const nowIso = new Date().toISOString();
            let activeUserDoc: any = null;
            for (const d of userRes.snap.docs) {
              const existingData = d.data() as Partial<StudentUser>;
              if (
                existingData.isDeleted &&
                isBanDocEffectiveAfterReset({
                  deletedAt: existingData.deletedAt,
                  keptBannedAfterReset: existingData.keptBannedAfterReset,
                })
              ) {
                isAccountBlocked = true;
                break;
              }
              if (deletedAt > 0 && parseIsoTimestampMs(existingData.createdAt) <= deletedAt) {
                void runResilientFirestoreWrite(
                  () => deleteDoc(doc(db, 'users', d.id)),
                  OperationType.DELETE,
                  `users/${d.id}`,
                  1500
                );
                continue;
              }
              activeUserDoc = d;
              break;
            }

            if (!isAccountBlocked) {
              if (activeUserDoc) {
                const existingData = activeUserDoc.data() as Partial<StudentUser>;
                const nextName = (firstName || lastName) ? fullName : (existingData.name || fullName);
                const nextUsername = username || existingData.telegramUsername || '';
                const existingSavedPhoto = (existingData.photoUrl || '').trim();
                const hasCustomAvatar =
                  existingSavedPhoto.startsWith('raad-avatar:') ||
                  existingSavedPhoto.startsWith('data:image/');
                const nextPhotoUrl = hasCustomAvatar
                  ? existingSavedPhoto
                  : (existingSavedPhoto || photoUrl);
                const mergedUser: StudentUser = normalizeStudentPostBanReset({
                  ...(existingData as StudentUser),
                  id: activeUserDoc.id,
                  authProvider: 'telegram',
                  name: nextName,
                  telegramId: tgIdStr,
                  telegramUsername: nextUsername,
                  photoUrl: nextPhotoUrl,
                  lastLoginAt: nowIso,
                });
                const hasNameDelta = Boolean(
                  (firstName || lastName) && nextName && nextName !== (existingData.name || '')
                );
                if (hasNameDelta) {
                  void runResilientFirestoreWrite(
                    () =>
                      setDoc(
                        doc(db, 'users', activeUserDoc.id),
                        { name: nextName },
                        { merge: true }
                      ),
                    OperationType.UPDATE,
                    `users/${activeUserDoc.id}`,
                    1200
                  );
                }
                firestoreResolvedUser = mergedUser;
              } else if (!userRes.timedOut) {
                const newDocRef = doc(collection(db, 'users'));
                const newUser: StudentUser & { updatedAt?: string } = {
                  id: newDocRef.id,
                  authProvider: 'telegram',
                  name: fullName,
                  email: username ? `${username.toLowerCase()}@telegram.user` : `tg_${tgIdStr}@raad.platform`,
                  password: `auto_tg_${tgIdStr}`,
                  daysAllowed: 0,
                  isUnlimited: false,
                  isVip: false,
                  subscriptionStatus: 'unspecified',
                  subscriptionStartDate: '',
                  subscriptionEndDate: '',
                  isCounterPaused: false,
                  pausedRemainingDays: 0,
                  isIndividuallyBlocked: false,
                  isIndividuallyWhitelisted: false,
                  watchedVideoIds: [],
                  totalExamsTaken: 0,
                  averageScore: 0,
                  enrolledCourseIds: [],
                  preferredThemeColor: 'default',
                  telegramId: tgIdStr,
                  telegramUsername: username,
                  photoUrl,
                  createdAt: nowIso,
                  lastLoginAt: nowIso,
                  updatedAt: nowIso,
                };
                try {
                  saveAccountEnrolledCourses(newUser, []);
                  savePersistentStudentProfile(newUser);
                } catch {}
                try {
                  createLocalFolder(newDocRef.id, {
                    courseId: 'course_default_1',
                    title: 'مجلد الأخطاء',
                    isDefaultMistakesFolder: true,
                  });
                } catch {}
                const tgCreateRes = await runResilientFirestoreWrite(
                  () => setDoc(newDocRef, stripUndefinedFields(newUser)),
                  OperationType.CREATE,
                  `users/${newDocRef.id}`,
                  AUTH_WRITE_FAST_WAIT_MS
                ).catch(() => ({ synced: false }));
                if (!tgCreateRes.synced) {
                  queuePendingUserPatch({
                    userId: newDocRef.id,
                    fields: stripUndefinedFields(newUser),
                  });
                } else {
                  void runResilientFirestoreWrite(
                    () =>
                      updateDoc(doc(db, 'system_settings', 'global'), {
                        cachedStudentsCount: increment(1),
                      }),
                    OperationType.UPDATE,
                    'system_settings/global',
                    1000
                  );
                }
                pushStudentToServerDirectorySilent(newUser);
                firestoreResolvedUser = newUser;
              }
            }
          }
        }
      } catch (firestoreErr) {
        console.warn('Firestore Telegram read/save failed or quota exceeded; logging in via local Telegram data:', firestoreErr);
      }

      if (isAccountBlocked) {
        removeCachedTelegramUser(tgIdStr);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      if (firestoreResolvedUser) {
        clearTelegramUserPendingSync(tgIdStr);
        finalizeTelegramLogin(firestoreResolvedUser);
        return;
      }

      const fallbackResult = await resolveTelegramFallbackUser({
        telegramIdStr: tgIdStr,
        name: fullName,
        username,
        photoUrl,
        deletedAt,
        forceFresh: deletedAt > 0,
        skipLifecycleCheck: true,
      });
      if (fallbackResult.blocked || fallbackResult.user.isDeleted) {
        removeCachedTelegramUser(tgIdStr);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      markTelegramUserPendingSync(fallbackResult.user);
      finalizeTelegramLogin(fallbackResult.user, { skipServerSync: true });
    } finally {
      setTelegramLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode !== 'login') return;

    (window as any).onTelegramAuth = (user: any) => {
      handleTelegramAuthSuccess(user);
    };

    const container = telegramContainerRef.current;
    if (!container) return;

    const markReadyWhenIframeLoaded = (iframe: HTMLIFrameElement) => {
      const finish = () => {
        if (isMountedRef.current) {
          setTelegramWidgetReady(true);
          setTelegramWidgetSlow(false);
        }
      };
      iframe.addEventListener('load', finish, { once: true });
      // In case iframe already finished painting synchronously from cache
      if (iframe.getAttribute('src') && iframe.clientHeight > 0) {
        finish();
      }
    };

    const existingIframe = container.querySelector('iframe[id^="telegram-login"]') as HTMLIFrameElement | null;
    if (existingIframe) {
      markReadyWhenIframeLoaded(existingIframe);
      return;
    }

    const observer = new MutationObserver(() => {
      const iframe = container.querySelector('iframe[id^="telegram-login"]') as HTMLIFrameElement | null;
      if (iframe) {
        markReadyWhenIframeLoaded(iframe);
        observer.disconnect();
      }
    });
    observer.observe(container, { childList: true, subtree: true });

    if (!container.querySelector('script[src*="telegram-widget"]')) {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.setAttribute('data-telegram-login', 'Ra3d6_bot');
      script.setAttribute('data-size', 'large');
      script.setAttribute('data-radius', '14');
      script.setAttribute('data-request-access', 'write');
      script.setAttribute('data-userpic', 'true');
      script.setAttribute('data-onauth', 'onTelegramAuth(user)');
      script.async = true;
      container.appendChild(script);
    }

    const slowTimer = window.setTimeout(() => {
      if (!isMountedRef.current) return;
      const iframe = container.querySelector('iframe[id^="telegram-login"]') as HTMLIFrameElement | null;
      if (!iframe || iframe.clientHeight === 0) {
        setTelegramWidgetSlow(true);
      }
    }, 3200);

    return () => {
      observer.disconnect();
      window.clearTimeout(slowTimer);
    };
  }, [viewMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setError('');
    const rawEmail = email.trim();
    const cleanEmail = rawEmail.toLowerCase();
    const cleanName = name.trim();

    if (!cleanEmail || !password) {
      setError('يرجى كتابة البريد الإلكتروني وكلمة المرور');
      return;
    }

    if (!EMAIL_VALIDATION_REGEX.test(cleanEmail)) {
      setError('يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com)');
      return;
    }

    if (isSignUp) {
      if (!cleanName || cleanName.length < 2) {
        setError('يرجى إدخال اسمك الكريم (حرفين على الأقل)');
        return;
      }
      if (password.length < 6) {
        setError('كلمة المرور ضعيفة، يجب أن لا تقل عن 6 أحرف أو أرقام');
        return;
      }
    }

    ensureLegacyBansResetOnce();
    const attemptId = ++authSubmitAttemptRef.current;
    setLoading(true);

    try {
      const lifecycle = await checkStudentLifecycle({ email: cleanEmail }).catch(() =>
        checkLocalStudentLifecycle({ email: cleanEmail })
      );
      if (attemptId !== authSubmitAttemptRef.current) return;

      if (lifecycle.status === 'permanently_banned') {
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول أو التسجيل به مرة أخرى.');
        return;
      }

      if (isSignUp) {
        const bannedQuery = query(collection(db, 'banned_emails'), where('email', '==', cleanEmail));
        const userQuery = query(collection(db, 'users'), where('email', '==', cleanEmail));

        let userQueryFailed = false;
        const [bannedResult, userResult] = await Promise.all([
          queryWithTimeoutAndCacheFallback(bannedQuery, AUTH_QUERY_TIMEOUT_MS, 'signup-banned-check', true).catch(
            () => ({ snap: { empty: true, docs: [], forEach: () => {} } as any, fromCache: true, timedOut: false })
          ),
          queryWithTimeoutAndCacheFallback(userQuery, AUTH_QUERY_TIMEOUT_MS, 'signup-duplicate-check', true).catch(
            () => {
              userQueryFailed = true;
              return { snap: { empty: true, docs: [], forEach: () => {} } as any, fromCache: true, timedOut: true };
            }
          ),
        ]);

        if (attemptId !== authSubmitAttemptRef.current) return;

        if (bannedResult.snap.docs.some((d: any) => isBanDocEffectiveAfterReset(d.data()))) {
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول أو التسجيل به مرة أخرى.');
          return;
        }

        const resetCutoffMs = Number(systemSettings.studentsResetAt) || 0;
        const deletedAt = Math.max(
          lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0,
          resetCutoffMs
        );
        let hasActiveExisting = false;
        let hasBannedDoc = false;
        userResult.snap.docs.forEach((d: any) => {
          const u = d.data() as Partial<StudentUser>;
          if (
            u.isDeleted &&
            isBanDocEffectiveAfterReset({
              deletedAt: u.deletedAt,
              keptBannedAfterReset: u.keptBannedAfterReset,
            }) &&
            parseIsoTimestampMs(u.deletedAt) > resetCutoffMs
          ) {
            hasBannedDoc = true;
            return;
          }
          if (deletedAt > 0 && parseIsoTimestampMs(u.createdAt) <= deletedAt) {
            void runResilientFirestoreWrite(
              () => deleteDoc(doc(db, 'users', d.id)),
              OperationType.DELETE,
              `users/${d.id}`,
              1500
            );
            return;
          }
          hasActiveExisting = true;
        });

        if (hasBannedDoc) {
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول أو التسجيل به مرة أخرى.');
          return;
        }

        // Also check local fallback accounts when remote query was from cache or timed out
        if (!hasActiveExisting && (userQueryFailed || userResult.fromCache || userResult.timedOut)) {
          const localDup = findPersistentStudentProfile({ email: cleanEmail });
          if (localDup && !localDup.isDeleted) {
            const isStaleDeleted = deletedAt > 0 && parseIsoTimestampMs(localDup.createdAt) <= deletedAt;
            if (!isStaleDeleted) {
              hasActiveExisting = true;
            }
          }
        }

        if (hasActiveExisting) {
          setError('هذا البريد الإلكتروني مسجل بالفعل، يرجى تسجيل الدخول');
          return;
        }

        if (deletedAt > 0) {
          await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
        } else {
          try {
            purgePersistentAccountData({ email: cleanEmail });
          } catch {}
        }

        const newUserRef = doc(collection(db, 'users'));
        const nowIso = new Date().toISOString();
        const newUser: StudentUser & { updatedAt?: string } = {
          id: newUserRef.id,
          authProvider: 'email',
          name: cleanName,
          email: cleanEmail,
          password: password,
          daysAllowed: 0,
          isUnlimited: false,
          isVip: false,
          subscriptionStatus: 'unspecified',
          subscriptionStartDate: '',
          subscriptionEndDate: '',
          isCounterPaused: false,
          pausedRemainingDays: 0,
          isIndividuallyBlocked: false,
          isIndividuallyWhitelisted: false,
          watchedVideoIds: [],
          totalExamsTaken: 0,
          averageScore: 0,
          enrolledCourseIds: [],
          preferredThemeColor: 'default',
          createdAt: nowIso,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        };

        try {
          saveAccountEnrolledCourses(newUser, []);
        } catch {}
        try {
          createLocalFolder(newUser.id, {
            courseId: 'course_default_1',
            title: 'مجلد الأخطاء',
            isDefaultMistakesFolder: true,
          });
        } catch {}
        try {
          saveStudentSessionDurable(newUser);
          savePersistentStudentProfile(newUser);
        } catch {}

        const createRes = await runResilientFirestoreWrite(
          () => setDoc(newUserRef, stripUndefinedFields(newUser)),
          OperationType.CREATE,
          `users/${newUser.id}`,
          AUTH_WRITE_FAST_WAIT_MS
        ).catch(() => ({ synced: false }));
        if (!createRes.synced) {
          queuePendingUserPatch({
            userId: newUser.id,
            fields: stripUndefinedFields(newUser),
          });
        } else {
          void runResilientFirestoreWrite(
            () =>
              updateDoc(doc(db, 'system_settings', 'global'), {
                cachedStudentsCount: increment(1),
              }),
            OperationType.UPDATE,
            'system_settings/global',
            1000
          );
        }
        pushStudentToServerDirectorySilent(newUser);

        if (attemptId !== authSubmitAttemptRef.current) return;
        setLoading(false);
        try {
          onSuccessAuth(newUser);
        } catch (transitionErr) {
          console.warn('Post-signup transition notice:', transitionErr);
        }
      } else {
        const userQuery = query(collection(db, 'users'), where('email', '==', cleanEmail));
        let queryError: any = null;
        let userResult = await queryWithTimeoutAndCacheFallback(
          userQuery,
          AUTH_QUERY_TIMEOUT_MS,
          'signin-user-lookup',
          true
        ).catch((err) => {
          queryError = err;
          return {
            snap: { empty: true, docs: [], forEach: () => {} } as any,
            fromCache: true,
            timedOut: err instanceof AuthTimeoutError,
          };
        });

        // Fallback lookup for legacy mixed-case emails (e.g. "Ahmed@gmail.com" or user-entered caps)
        const capitalizedEmail = cleanEmail.charAt(0).toUpperCase() + cleanEmail.slice(1);
        const altEmails = Array.from(new Set([rawEmail, capitalizedEmail])).filter(
          (candidate) => candidate && candidate !== cleanEmail
        );
        if (
          userResult.snap.empty &&
          altEmails.length > 0 &&
          !isQuotaExceededActive() &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          for (const altEmail of altEmails) {
            const mixedCaseResult = await queryWithTimeoutAndCacheFallback(
              query(collection(db, 'users'), where('email', '==', altEmail)),
              2500,
              'signin-user-lookup-mixed'
            ).catch(() => null);
            if (mixedCaseResult && !mixedCaseResult.snap.empty) {
              userResult = mixedCaseResult;
              queryError = null;
              break;
            }
          }
        }

        if (attemptId !== authSubmitAttemptRef.current) return;

        const userSnapListResetCutoff = Number(systemSettings.studentsResetAt) || 0;
        let userSnap = userResult.snap;
        const deletedAt = Math.max(
          lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0,
          userSnapListResetCutoff
        );

        // If indexed exact match is still empty, check local/IDB/server fallback first, then bounded case-insensitive Firestore scan
        if (userSnap.empty) {
          const fallbackAccountEarly = await lookupStudentInLocalAndIdbFallbacks(cleanEmail);
          const fallbackIsResetStale =
            Boolean(fallbackAccountEarly) &&
            deletedAt > 0 &&
            parseIsoTimestampMs(fallbackAccountEarly?.createdAt) <= deletedAt;
          if (fallbackAccountEarly && !fallbackAccountEarly.isDeleted && !fallbackIsResetStale) {
            const matchesPwd = matchesAnyStudentPassword(fallbackAccountEarly as any, password);
            if (!matchesPwd) {
              setError('كلمة المرور غير مطابقة للتي قمت بإنشائها');
              return;
            }
            const nowIso = new Date().toISOString();
            const safeNormalized = (() => {
              try {
                return normalizeStudentPostBanReset(
                  mergeUserWithPersistentProfile({
                    ...fallbackAccountEarly,
                    email: cleanEmail,
                    authProvider: 'email',
                    lastLoginAt: nowIso,
                  })
                );
              } catch {
                return {
                  ...fallbackAccountEarly,
                  email: cleanEmail,
                  authProvider: 'email' as const,
                  lastLoginAt: nowIso,
                };
              }
            })();
            try {
              saveStudentSessionDurable(safeNormalized);
              savePersistentStudentProfile(safeNormalized);
            } catch {}
            pushStudentToServerDirectorySilent(safeNormalized);
            if (safeNormalized.id && !safeNormalized.id.startsWith('tg_') && !isQuotaExceededActive()) {
              void runResilientFirestoreWrite(
                () =>
                  setDoc(
                    doc(db, 'users', safeNormalized.id),
                    stripUndefinedFields(safeNormalized),
                    { merge: true }
                  ),
                OperationType.WRITE,
                `users/${safeNormalized.id}`,
                1500
              );
            }
            setLoading(false);
            onSuccessAuth(safeNormalized);
            return;
          }

          if (!isQuotaExceededActive() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            try {
              const boundedSnap = await withTimeout(
                getDocs(query(collection(db, 'users'), limit(250))),
                4200,
                'signin-user-case-insensitive-fallback'
              );
              const matchedDocs = boundedSnap.docs.filter((d) => {
                const em = (d.data() as Partial<StudentUser> | undefined)?.email;
                return typeof em === 'string' && em.trim().toLowerCase() === cleanEmail;
              });
              if (matchedDocs.length > 0) {
                userSnap = {
                  empty: false,
                  docs: matchedDocs,
                  forEach: (cb: (docSnap: any) => void) => matchedDocs.forEach(cb),
                } as any;
                queryError = null;
              }
            } catch {}
          }
        }

        if (userSnap.empty) {
          if (!userResult.fromCache && !userResult.timedOut && !queryError) {
            try {
              const bannedQuery = query(collection(db, 'banned_emails'), where('email', '==', cleanEmail));
              const bannedRes = await queryWithTimeoutAndCacheFallback(
                bannedQuery,
                2500,
                'signin-banned-check'
              );
              if (bannedRes.snap.docs.some((d: any) => isBanDocEffectiveAfterReset(d.data() as any))) {
                setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
                return;
              }
            } catch {}
          }

          if (deletedAt > 0 && lifecycle.status === 'normal_deleted') {
            await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
            setError('تم حذف هذا الحساب مسبقاً، يرجى إنشاء حساب جديد للبدء من جديد.');
            return;
          }

          if (queryError && isQuotaExceededError(queryError)) {
            setError('الخادم يواجه ضغطاً مؤقتاً حالياً ولا توجد نسخة محلية لهذا الحساب على جهازك — يرجى المحاولة لاحقاً أو الدخول عبر تليجرام.');
          } else if (userResult.timedOut) {
            setError('استغرقت استجابة الخادم وقتاً طويلاً، يرجى التأكد من اتصالك بالإنترنت والمحاولة مرة أخرى.');
          } else if (queryError) {
            setError('تعذر العثور على الحساب أو الاتصال بالخادم حالياً — يرجى التأكد من البريد الإلكتروني وكلمة المرور أو إنشاء حساب جديد.');
          } else {
            setError('البريد الإلكتروني أو كلمة المرور غير صحيحة، أو لم يتم العثور على حساب مسجل بهذا البريد.');
          }
          return;
        }

        let foundUser: StudentUser | null = null;
        let firstActiveDocUser: StudentUser | null = null;
        let foundDeleted = false;
        let foundNormalDeletedStale = false;
        let foundActiveEmailDocCount = 0;
        userSnap.forEach((d: any) => {
          const rawData = d.data() as Partial<StudentUser> | undefined;
          const u = { ...(rawData || {}), id: d.id, email: (rawData?.email || cleanEmail).trim().toLowerCase() } as StudentUser;
          if (
            u.isDeleted &&
            isBanDocEffectiveAfterReset({
              deletedAt: u.deletedAt,
              keptBannedAfterReset: u.keptBannedAfterReset,
            }) &&
            parseIsoTimestampMs(u.deletedAt) > userSnapListResetCutoff
          ) {
            foundDeleted = true;
            return;
          }
          if (deletedAt > 0 && parseIsoTimestampMs(u.createdAt) <= deletedAt) {
            foundNormalDeletedStale = true;
            void runResilientFirestoreWrite(
              () => deleteDoc(doc(db, 'users', d.id)),
              OperationType.DELETE,
              `users/${d.id}`,
              1500
            );
            return;
          }
          if (!u.isDeleted) {
            foundActiveEmailDocCount += 1;
            if (!firstActiveDocUser) firstActiveDocUser = u;
          }
          if (matchesAnyStudentPassword(u as any, password)) {
            try {
              foundUser = normalizeStudentPostBanReset({ ...u, authProvider: 'email' });
            } catch {
              foundUser = { ...u, authProvider: 'email' };
            }
          }
        });

        // Self-heal if Firestore doc matched the email cleanly but stored password was blank/missing while local fallback holds the verified password
        if (!foundUser && firstActiveDocUser && !getStudentCandidatePasswords(firstActiveDocUser as any).some(Boolean)) {
          const fallbackForDoc = await lookupStudentInLocalAndIdbFallbacks(cleanEmail);
          if (fallbackForDoc && matchesAnyStudentPassword(fallbackForDoc as any, password)) {
            foundUser = {
              ...(firstActiveDocUser as StudentUser),
              password,
              authProvider: 'email',
            };
          }
        }

        // Only enforce permanent ban if NO active matching user exists alongside a deleted record
        if (!foundUser && foundDeleted && foundActiveEmailDocCount === 0) {
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
          return;
        }

        if (!foundUser && foundNormalDeletedStale && foundActiveEmailDocCount === 0) {
          await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
          setError('تم حذف هذا الحساب مسبقاً، يرجى إنشاء حساب جديد للبدء من جديد.');
          return;
        }

        // Check local/IndexedDB fallback stores if active doc wasn't matched cleanly
        if (!foundUser) {
          const fallbackAccount = await lookupStudentInLocalAndIdbFallbacks(cleanEmail);
          const fallbackResetStale =
            Boolean(fallbackAccount) &&
            deletedAt > 0 &&
            parseIsoTimestampMs(fallbackAccount?.createdAt) <= deletedAt;
          if (
            fallbackAccount &&
            !fallbackAccount.isDeleted &&
            !fallbackResetStale &&
            matchesAnyStudentPassword(fallbackAccount as any, password)
          ) {
            try {
              foundUser = normalizeStudentPostBanReset({
                ...(firstActiveDocUser || fallbackAccount),
                ...fallbackAccount,
                email: cleanEmail,
                authProvider: 'email',
              });
            } catch {
              foundUser = {
                ...fallbackAccount,
                email: cleanEmail,
                authProvider: 'email',
              };
            }
          }
        }

        if (!foundUser) {
          setError('كلمة المرور غير مطابقة للتي قمت بإنشائها');
          return;
        }

        const nowIso = new Date().toISOString();
        const rawAuthenticatedUser: StudentUser = (() => {
          try {
            return normalizeStudentPostBanReset({
              ...(foundUser as StudentUser),
              email: cleanEmail,
              authProvider: 'email',
              lastLoginAt: nowIso,
            });
          } catch {
            return {
              ...(foundUser as StudentUser),
              email: cleanEmail,
              authProvider: 'email',
              lastLoginAt: nowIso,
            };
          }
        })();

        let authenticatedUser = rawAuthenticatedUser;
        try {
          authenticatedUser = mergeUserWithPersistentProfile(rawAuthenticatedUser);
        } catch {
          authenticatedUser = rawAuthenticatedUser;
        }
        try {
          saveStudentSessionDurable(authenticatedUser);
          savePersistentStudentProfile(authenticatedUser);
        } catch {}
        pushStudentToServerDirectorySilent(authenticatedUser);

        const hadExtraPersistedCourses =
          (Array.isArray(authenticatedUser.enrolledCourseIds)
            ? authenticatedUser.enrolledCourseIds.length
            : 0) >
          (Array.isArray(rawAuthenticatedUser.enrolledCourseIds)
            ? rawAuthenticatedUser.enrolledCourseIds.length
            : 0);

        if (hadExtraPersistedCourses || (rawDataHasUpperEmail(foundUser) && authenticatedUser.id)) {
          void runResilientFirestoreWrite(
            () =>
              setDoc(
                doc(db, 'users', authenticatedUser.id),
                {
                  email: cleanEmail,
                  enrolledCourseIds: authenticatedUser.enrolledCourseIds || [],
                  lastLoginAt: nowIso,
                },
                { merge: true }
              ),
            OperationType.UPDATE,
            `users/${authenticatedUser.id}`,
            1200
          ).then((res) => {
            if (!res.synced) {
              queuePendingUserPatch({
                userId: authenticatedUser.id,
                enrolledCourseIds: authenticatedUser.enrolledCourseIds || [],
              });
            }
          });
        }

        setLoading(false);
        try {
          onSuccessAuth(authenticatedUser);
        } catch (transitionErr) {
          console.warn('Post-auth transition notice:', transitionErr);
        }
      }
    } catch (err: any) {
      if (attemptId !== authSubmitAttemptRef.current || !isMountedRef.current) return;
      console.error('Auth Error:', err);
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.GET, 'users');
      }
      if (!isSignUp) {
        const emergencyAccount = await lookupStudentInLocalAndIdbFallbacks(email.trim().toLowerCase());
        const resetCutoffMs = Number(systemSettings.studentsResetAt) || 0;
        const emergencyStale =
          Boolean(emergencyAccount) &&
          resetCutoffMs > 0 &&
          parseIsoTimestampMs(emergencyAccount?.createdAt) <= resetCutoffMs;
        if (emergencyAccount && !emergencyAccount.isDeleted && !emergencyStale) {
          if (matchesAnyStudentPassword(emergencyAccount as any, password)) {
            try {
              saveStudentSessionDurable(emergencyAccount);
            } catch {}
            setLoading(false);
            onSuccessAuth({ ...emergencyAccount, authProvider: 'email', lastLoginAt: new Date().toISOString() });
            return;
          }
          setError('كلمة المرور غير مطابقة للتي قمت بإنشائها');
          return;
        }
      }
      setError(formatArabicAuthError(err, isSignUp));
    } finally {
      if (isMountedRef.current && attemptId === authSubmitAttemptRef.current) {
        setLoading(false);
      }
    }
  };

  function rawDataHasUpperEmail(u: StudentUser | null): boolean {
    return Boolean(u?.email && u.email !== u.email.trim().toLowerCase());
  }

  const activeTheme = systemSettings.activeTheme;
  const effectiveAuthLogo = systemSettings.authImages?.loginLogoUrl?.trim() || systemSettings.logoUrl;
  const effectiveStudioImg = resolveLoginStudioImageUrl(systemSettings.authImages?.loginStudioImageUrl);
  const effectiveCardBannerUrl = systemSettings.authImages?.loginCardBannerUrl?.trim() || '';
  const effectiveAuthBgUrl = systemSettings.authImages?.loginBackgroundImageUrl?.trim() || '';

  useEffect(() => {
    setStudioImgFailed(false);
  }, [effectiveStudioImg]);

  if (viewMode === 'landing') {
    return (
      <LandingPage
        systemSettings={systemSettings}
        isDarkMode={isDarkMode}
        toggleDarkMode={toggleDarkMode}
        onGoToLogin={() => {
          setError('');
          navigateTo('/login', { scrollTop: true });
        }}
        onSecretTriggerAdmin={onSecretTriggerAdmin}
      />
    );
  }

  return (
    <div
      style={{
        background: isDarkMode
          ? 'linear-gradient(135deg, #0f2557 0%, #12366b 38%, #0e3f5c 72%, #162e63 100%)'
          : 'linear-gradient(135deg, #e7f0ff 0%, #e3f7f4 46%, #eef2ff 100%)',
      }}
      className={`relative min-h-screen flex flex-col justify-between transition-colors duration-300 text-right overflow-hidden ${
        isDarkMode ? 'text-slate-100' : 'text-slate-900'
      }`}
    >
      {/* Optional Admin Custom Background Image with Soft Colored Scrim */}
      {effectiveAuthBgUrl && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <img
            src={effectiveAuthBgUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={(ev) => {
              const imgEl = ev.currentTarget;
              if (imgEl.dataset.proxyTried === '1') return;
              const proxyUrl = getImageProxyUrl(effectiveAuthBgUrl);
              if (proxyUrl) {
                imgEl.dataset.proxyTried = '1';
                imgEl.src = proxyUrl;
              }
            }}
            className="w-full h-full object-cover"
          />
          <div
            className={`absolute inset-0 backdrop-blur-[2px] ${
              isDarkMode ? 'bg-[#0f2557]/78' : 'bg-[#eaf2ff]/82'
            }`}
          />
        </div>
      )}

      {/* Ambient Translucent Color Washes & Academic Vector Artwork */}
      <div
        data-transparent-overlay="true"
        className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >
        {/* Soft Radial Ambient Color Blooms */}
        <div
          className="absolute -top-28 -right-24 w-[34rem] h-[34rem] rounded-full"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(56, 189, 248, 0.24) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(14, 165, 233, 0.20) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute top-1/3 -left-28 w-[32rem] h-[32rem] rounded-full"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(16, 185, 129, 0.20) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-32 right-1/4 w-[36rem] h-[28rem] rounded-full"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(129, 140, 248, 0.22) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(99, 102, 241, 0.14) 0%, transparent 70%)',
          }}
        />

        {/* Full-Viewport Translucent Academic & Geometric Line Artwork */}
        <svg
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className={`w-full h-full ${
            isDarkMode ? 'text-sky-200' : 'text-sky-900'
          }`}
        >
          <defs>
            <radialGradient id="authArtCenterFade" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="white" stopOpacity="0.28" />
              <stop offset="65%" stopColor="white" stopOpacity="0.78" />
              <stop offset="100%" stopColor="white" stopOpacity="1" />
            </radialGradient>
            <mask id="authArtMask">
              <rect width="1440" height="900" fill="url(#authArtCenterFade)" />
            </mask>
          </defs>

          <g mask="url(#authArtMask)">
            {/* Subtle Corner Blueprint Dots */}
            <g opacity={isDarkMode ? '0.20' : '0.16'}>
              {[60, 88, 116, 144].map((cx) =>
                [110, 138, 166].map((cy) => (
                  <circle key={`tl_${cx}_${cy}`} cx={cx} cy={cy} r="2" fill="currentColor" />
                ))
              )}
              {[1296, 1324, 1352, 1380].map((cx) =>
                [720, 748, 776].map((cy) => (
                  <circle key={`br_${cx}_${cy}`} cx={cx} cy={cy} r="2" fill="currentColor" />
                ))
              )}
            </g>

            {/* Top-Right Composition: Orbital Compass Rings + Open Study Book */}
            <g opacity={isDarkMode ? '0.20' : '0.14'}>
              <circle cx="1290" cy="175" r="158" stroke="currentColor" strokeWidth="1.5" strokeDasharray="8 6" />
              <circle cx="1290" cy="175" r="118" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="1290" cy="175" r="76" stroke="currentColor" strokeWidth="1.1" strokeDasharray="3 6" />
              <path d="M1290 6V26M1290 324V344M1120 175H1140M1440 175H1420" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

              {/* Open Book Spread */}
              <g transform="translate(1196 105) rotate(8)">
                <path
                  d="M0 24C0 12 9 4 21 4H66C80 4 88 12 88 26V132C88 122 79 116 66 116H21C9 116 0 108 0 96V24Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="currentColor"
                  fillOpacity="0.10"
                />
                <path
                  d="M176 24C176 12 167 4 155 4H110C96 4 88 12 88 26V132C88 122 97 116 110 116H155C167 116 176 108 176 96V24Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="currentColor"
                  fillOpacity="0.06"
                />
                <path d="M18 32H68M18 50H64M18 68H54M18 86H48" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                <rect x="108" y="28" width="48" height="18" rx="4" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.3" />
                <path d="M108 64H156M108 82H148M108 100H138" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                <path d="M130 -8V26L138 18L146 26V-8" stroke="currentColor" strokeWidth="1.7" fill="currentColor" fillOpacity="0.22" strokeLinejoin="round" />
              </g>
            </g>

            {/* Top-Left Composition: Graduation Cap + Rising Mastery Bars + Stars */}
            <g opacity={isDarkMode ? '0.19' : '0.14'}>
              <circle cx="155" cy="195" r="142" stroke="currentColor" strokeWidth="1.4" strokeDasharray="6 6" />
              <circle cx="155" cy="195" r="98" stroke="currentColor" strokeWidth="1.2" />

              {/* Graduation Mortarboard */}
              <g transform="translate(88 92) rotate(-10)">
                <polygon
                  points="75,6 146,38 75,70 4,38"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="currentColor"
                  fillOpacity="0.14"
                  strokeLinejoin="round"
                />
                <path
                  d="M32 52V84C32 95 51 104 75 104C99 104 118 95 118 84V52"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.08"
                />
                <path d="M138 42V82" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="138" cy="86" r="4.5" fill="currentColor" fillOpacity="0.45" />
              </g>

              {/* Stepped Mastery Bars */}
              <rect x="78" y="264" width="16" height="34" rx="4" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
              <rect x="102" y="248" width="16" height="50" rx="4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.4" />
              <rect x="126" y="230" width="16" height="68" rx="4" fill="currentColor" fillOpacity="0.30" stroke="currentColor" strokeWidth="1.4" />
              <rect x="150" y="208" width="16" height="90" rx="4" fill="currentColor" fillOpacity="0.36" stroke="currentColor" strokeWidth="1.4" />

              {/* Sparkling 4-Point Knowledge Stars */}
              <path d="M250 105L255 120L270 125L255 130L250 145L245 130L230 125L245 120L250 105Z" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.18" />
              <path d="M312 214L315 224L325 227L315 230L312 240L309 230L299 227L309 224L312 214Z" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.20" />
            </g>

            {/* Bottom-Left Composition: Sacred Geometry Hexagon + Raad Lightning Crest + Quiz Sheet */}
            <g opacity={isDarkMode ? '0.19' : '0.14'}>
              <circle cx="165" cy="705" r="154" stroke="currentColor" strokeWidth="1.4" strokeDasharray="7 5" />
              <polygon
                points="165,600 256,652 256,757 165,810 74,757 74,652"
                stroke="currentColor"
                strokeWidth="1.6"
                fill="currentColor"
                fillOpacity="0.06"
              />
              {/* Tilted Study Card */}
              <g transform="translate(86 640) rotate(-9)">
                <rect x="0" y="0" width="96" height="122" rx="14" stroke="currentColor" strokeWidth="1.8" fill="currentColor" fillOpacity="0.09" />
                <rect x="16" y="18" width="44" height="8" rx="4" fill="currentColor" fillOpacity="0.30" />
                <path d="M16 44H80M16 62H72M16 80H56" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="22" cy="100" r="5" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
                <path d="M34 100H76" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </g>
              {/* Raad Lightning Bolt */}
              <g transform="translate(216 660)">
                <path
                  d="M24 0L4 34H22L14 66L44 26H24L24 0Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.22"
                  strokeLinejoin="round"
                />
              </g>
            </g>

            {/* Bottom-Right Composition: Set-Square Triangle, Protractor & Fountain Pen Nib */}
            <g opacity={isDarkMode ? '0.19' : '0.14'}>
              <circle cx="1275" cy="710" r="146" stroke="currentColor" strokeWidth="1.4" strokeDasharray="5 6" />
              {/* Set-Square Geometry Ruler */}
              <g transform="translate(1152 622) rotate(12)">
                <polygon
                  points="0,126 140,126 0,0"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  fill="currentColor"
                  fillOpacity="0.08"
                  strokeLinejoin="round"
                />
                <polygon
                  points="22,104 82,104 22,50"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  fill="none"
                  strokeLinejoin="round"
                />
                <path d="M18 126V117M38 126V117M58 126V117M78 126V117M98 126V117M118 126V117" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </g>

              {/* Fountain Pen Nib */}
              <g transform="translate(1292 606) rotate(28)">
                <path
                  d="M24 0L46 42L32 70H16L2 42L24 0Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity="0.16"
                  strokeLinejoin="round"
                />
                <line x1="24" y1="0" x2="24" y2="36" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="24" cy="40" r="4" fill="currentColor" />
              </g>

              {/* Floating Geometric Accents */}
              <polygon points="1095,770 1113,800 1077,800" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.10" />
              <circle cx="1148" cy="542" r="18" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 4" />
            </g>

            {/* Subtle Mid-Canvas Orbital Ribbon & Academic Sparkles */}
            <g opacity={isDarkMode ? '0.13' : '0.10'}>
              <path
                d="M-40 480C220 340 460 580 740 440C1020 300 1240 500 1480 390"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="8 8"
              />
              <path
                d="M-40 520C240 385 480 615 760 475C1040 335 1250 535 1480 430"
                stroke="currentColor"
                strokeWidth="1.1"
              />
              <circle cx="485" cy="110" r="24" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 4" />
              <polygon points="945,765 968,778 968,804 945,817 922,804 922,778" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.09" />
            </g>
          </g>
        </svg>
      </div>

      {/* Clean 3-Zone Top Header */}
      <header
        className={`border-b sticky top-0 z-30 backdrop-blur-md transition-colors ${
          isDarkMode
            ? 'bg-[#10244e]/78 border-sky-300/20'
            : 'bg-white/80 border-sky-200/80'
        }`}
      >
        <div className="px-4 sm:px-6 md:px-10 h-16 sm:h-[74px] flex items-center justify-between gap-3 max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo
              customLogoUrl={effectiveAuthLogo}
              size="md"
              primaryColor={activeTheme?.primary || '#059669'}
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold truncate">منصة أقسام رعد</h1>
              <p className={`hidden sm:block text-[11px] truncate ${isDarkMode ? 'text-sky-200/80' : 'text-slate-600 font-semibold'}`}>
                {t.authGateSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setError('');
                navigateBack('/');
              }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                isDarkMode
                  ? 'bg-[#152e63]/85 border-sky-300/25 text-slate-100 hover:bg-[#1c3b7d]'
                  : 'bg-white/90 border-sky-200 text-slate-800 hover:bg-sky-50'
              }`}
            >
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span>الرئيسية</span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-[#152e63]/85 border-sky-300/25 text-amber-300 hover:bg-[#1c3b7d]'
                  : 'bg-white/90 border-sky-200 text-slate-800 hover:bg-sky-50'
              }`}
              title={isDarkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
              aria-label={isDarkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split-Screen Studio Workspace */}
      <main className="relative z-10 flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Right/Form Studio Column */}
          <div className="lg:col-span-7 flex flex-col justify-center space-y-4">
            {effectiveCardBannerUrl && (
              <div
                className={`rounded-2xl overflow-hidden border h-32 sm:h-40 w-full ${
                  isDarkMode ? 'border-sky-300/20 bg-[#10244e]/82' : 'border-sky-200/80 bg-white shadow-xs'
                }`}
              >
                <img
                  src={effectiveCardBannerUrl}
                  alt="بنر صفحة تسجيل الدخول"
                  referrerPolicy="no-referrer"
                  onError={(ev) => {
                    const imgEl = ev.currentTarget;
                    if (imgEl.dataset.proxyTried === '1') return;
                    const proxyUrl = getImageProxyUrl(effectiveCardBannerUrl);
                    if (proxyUrl) {
                      imgEl.dataset.proxyTried = '1';
                      imgEl.src = proxyUrl;
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            {/* Crisp Segmented Method Switcher */}
            <div
              className={`grid grid-cols-2 gap-1.5 p-1.5 rounded-xl border ${
                isDarkMode
                  ? 'bg-[#10244e]/80 backdrop-blur-xl border-sky-300/20 shadow-lg shadow-slate-950/20'
                  : 'bg-white/88 backdrop-blur-xl border-sky-200/80 shadow-xs'
              }`}
            >
              <button
                type="button"
                data-preserve-colors={authMode === 'telegram' ? 'true' : undefined}
                onClick={() => {
                  setAuthMode('telegram');
                  setError('');
                }}
                className={`py-2.5 px-3 rounded-lg font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  authMode === 'telegram'
                    ? 'bg-sky-600 text-white'
                    : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <Send className="w-4 h-4 fill-current shrink-0" />
                <span>تسجيل الدخول بتليجرام</span>
              </button>

              <button
                type="button"
                data-preserve-colors={authMode === 'email' ? 'true' : undefined}
                onClick={() => {
                  setAuthMode('email');
                  setError('');
                }}
                className={`py-2.5 px-3 rounded-lg font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                  authMode === 'email'
                    ? 'bg-emerald-600 text-white'
                    : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <Mail className="w-4 h-4 shrink-0" />
                <span>البريد الإلكتروني</span>
              </button>
            </div>

            <div
              className={
                authMode === 'telegram'
                  ? 'block'
                  : 'pointer-events-none opacity-0 h-0 overflow-hidden absolute -z-10'
              }
              aria-hidden={authMode !== 'telegram'}
            >
              <TelegramLoginCard
                isLoading={telegramLoading}
                errorMessage={error}
                isDarkMode={isDarkMode}
                widgetNode={
                  telegramLoading ? (
                    <div className="flex items-center gap-2 py-2 px-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400 text-xs font-bold">
                      <Sparkles className="w-4 h-4 animate-spin text-sky-400" />
                      <span>جاري التحقق من حساب تليجرام...</span>
                    </div>
                  ) : (
                    <div className="w-full flex flex-col items-center justify-center gap-2">
                      {!telegramWidgetReady && (
                        <div
                          className={`inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border text-xs font-bold ${
                            isDarkMode
                              ? 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                              : 'bg-sky-50 border-sky-200 text-sky-700'
                          }`}
                        >
                          <Sparkles className="w-4 h-4 animate-spin shrink-0" />
                          <span>جاري تحميل زر تليجرام السريع...</span>
                        </div>
                      )}
                      <div
                        ref={telegramContainerRef}
                        className={`telegram-login-widget flex items-center justify-center w-full transition-opacity duration-150 ${
                          telegramWidgetReady ? 'min-h-[46px] opacity-100' : 'h-0 overflow-hidden opacity-0'
                        }`}
                      />
                      {telegramWidgetSlow && !telegramWidgetReady && (
                        <a
                          href="https://t.me/Ra3d6_bot?start=login"
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 text-[11px] font-bold underline underline-offset-4 ${
                            isDarkMode ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900'
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>فتح البوت مباشرة (@Ra3d6_bot) في حال تأخر ظهور الزر</span>
                        </a>
                      )}
                    </div>
                  )
                }
                onSwitchToEmail={() => {
                  setAuthMode('email');
                  setError('');
                }}
              />
            </div>

            {authMode === 'email' && (
              <div
                className={`w-full p-5 sm:p-8 rounded-2xl border transition-all ${
                  isDarkMode
                    ? 'bg-[#10244e]/82 backdrop-blur-xl border-sky-300/20 shadow-xl shadow-slate-950/25'
                    : 'bg-white/90 backdrop-blur-xl border-sky-200/80 shadow-md shadow-sky-900/5'
                }`}
              >
                <div
                  className={`flex items-center gap-3.5 pb-5 mb-5 border-b ${
                    isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
                  }`}
                >
                  <BrandLogo
                    customLogoUrl={effectiveAuthLogo}
                    size="xl"
                    primaryColor={activeTheme?.primary || '#059669'}
                  />
                  <div>
                    <h2 className={`text-xl font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {isSignUp ? t.authSignupTitle : t.authLoginTitle}
                    </h2>
                    <p className={`text-xs font-medium mt-0.5 ${isDarkMode ? 'text-sky-200/80' : 'text-slate-600'}`}>
                      {isSignUp ? t.authSignupSub : t.authLoginSub}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {isSignUp && (
                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        الاسم الكامل
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute top-3.5 right-3.5" />
                        <input
                          type="text"
                          required
                          placeholder="مثال: أحمد عبد الله..."
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className={`w-full pr-10 pl-4 py-2.5 text-xs sm:text-sm rounded-xl border focus:outline-none focus:ring-1 ${
                            isDarkMode
                              ? 'bg-[#0d1d40]/85 border-sky-300/25 text-white focus:border-emerald-400'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                      البريد الإلكتروني
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute top-3.5 right-3.5" />
                      <input
                        type="email"
                        required
                        placeholder="your.email@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={`w-full pr-10 pl-4 py-2.5 text-xs sm:text-sm rounded-xl border focus:outline-none focus:ring-1 ${
                          isDarkMode
                            ? 'bg-[#0d1d40]/85 border-sky-300/25 text-white focus:border-emerald-400'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute top-3.5 right-3.5" />
                      <input
                        type="password"
                        required
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`w-full pr-10 pl-4 py-2.5 text-xs sm:text-sm rounded-xl border focus:outline-none focus:ring-1 ${
                          isDarkMode
                            ? 'bg-[#0d1d40]/85 border-sky-300/25 text-white focus:border-emerald-400'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    data-preserve-colors="true"
                    disabled={loading || telegramLoading}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: activeTheme?.primary || '#059669' }}
                  >
                    <span>{loading ? 'جاري المعالجة...' : isSignUp ? t.authSignupSubmit : t.authLoginSubmit}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>

                <div
                  className={`mt-5 pt-4 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-bold ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      authSubmitAttemptRef.current += 1;
                      setLoading(false);
                      setError('');
                      navigateTo(isSignUp ? '/login' : '/signup');
                    }}
                    className="text-emerald-500 hover:underline cursor-pointer"
                  >
                    {isSignUp
                      ? 'لديك حساب بالفعل؟ تسجيل الدخول'
                      : 'ليس لديك حساب؟ إنشاء حساب جديد'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('telegram');
                      setError('');
                    }}
                    className="text-sky-500 hover:underline cursor-pointer flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5 fill-current" />
                    <span>التبديل لتليجرام</span>
                  </button>
                </div>
              </div>
            )}

            {/* Concise Alternative Email Note */}
            <div
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                isDarkMode
                  ? 'bg-[#10244e]/78 backdrop-blur-xl border-sky-300/20 text-slate-200'
                  : 'bg-white/85 backdrop-blur-xl border-sky-200/80 text-slate-700 shadow-xs'
              }`}
            >
              <div className="flex items-start gap-2.5 text-xs leading-relaxed">
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  في حال لم يعمل تسجيل الدخول بتليجرام، يمكنك إنشاء حساب أو الدخول بالبريد الإلكتروني مباشرة.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => {
                    setAuthMode('email');
                    setError('');
                    navigateTo('/signup', { scrollTop: true });
                  }}
                  className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>إنشاء حساب</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('email');
                    setError('');
                    navigateTo('/login', { scrollTop: true });
                  }}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg border font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    isDarkMode
                      ? 'bg-[#152e63] hover:bg-[#1c3b7d] border-sky-300/25 text-slate-100'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>دخول بالبريد</span>
                </button>
              </div>
            </div>
          </div>

          {/* Left Visual Studio Column */}
          <div className="lg:col-span-5 hidden lg:flex flex-col">
            <div
              className={`flex-1 rounded-2xl border overflow-hidden flex flex-col justify-between ${
                isDarkMode
                  ? 'bg-[#10244e]/82 backdrop-blur-xl border-sky-300/20 shadow-xl shadow-slate-950/25'
                  : 'bg-white/90 backdrop-blur-xl border-sky-200/80 shadow-md shadow-sky-900/5'
              }`}
            >
              <div className="relative h-64 w-full overflow-hidden">
                {!studioImgFailed ? (
                  <img
                    src={effectiveStudioImg}
                    alt="استوديو الدراسة في منصة أقسام رعد"
                    referrerPolicy="no-referrer"
                    onError={(ev) => {
                      const imgEl = ev.currentTarget;
                      if (imgEl.dataset.proxyTried !== '1' && !effectiveStudioImg.startsWith('data:')) {
                        const proxyUrl = getImageProxyUrl(effectiveStudioImg);
                        if (proxyUrl) {
                          imgEl.dataset.proxyTried = '1';
                          imgEl.src = proxyUrl;
                          return;
                        }
                      }
                      if (imgEl.dataset.localTried !== '1' && authStudioImg) {
                        imgEl.dataset.localTried = '1';
                        imgEl.src = authStudioImg;
                        return;
                      }
                      setStudioImgFailed(true);
                    }}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#0f2557] via-[#0f4c5c] to-[#12366b] flex items-center justify-center">
                    <BrandLogo
                      customLogoUrl={effectiveAuthLogo}
                      size="2xl"
                      primaryColor={activeTheme?.primary || '#059669'}
                    />
                  </div>
                )}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'linear-gradient(to top, rgba(16, 36, 78, 0.94) 0%, transparent 60%)',
                  }}
                />
                <div data-preserve-colors="true" className="absolute bottom-4 right-5 left-5 text-white">
                  <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>بوابة الطالب المعتمدة</span>
                  </div>
                  <h3 className="text-lg font-extrabold mt-0.5 text-white">
                    بيئة تدريب متكاملة نحو 100%
                  </h3>
                </div>
              </div>

              <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
                <ul className="space-y-3 text-xs sm:text-sm font-medium">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className={isDarkMode ? 'text-slate-200' : 'text-slate-700'}>
                      دخول موحّد يحفظ تقدمك ومجلدات أخطائك وإحصائياتك بدقة.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className={isDarkMode ? 'text-slate-200' : 'text-slate-700'}>
                      اختبارات محاكية لقياس بنظام نمر والنظام الأزرق المحوسب.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className={isDarkMode ? 'text-slate-200' : 'text-slate-700'}>
                      إمكانية التبديل السريع بين تليجرام أو البريد الإلكتروني.
                    </span>
                  </li>
                </ul>

                <div
                  className={`pt-4 border-t text-[11px] font-bold flex items-center justify-between ${
                    isDarkMode ? 'border-sky-300/15 text-sky-200/80' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <span>منصة أقسام رعد للقدرات</span>
                  <span className="tabular-nums text-emerald-400">100% بإذن الله</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <PlatformFooter
        isDarkMode={isDarkMode}
        systemSettings={systemSettings}
        surfaceClassName={
          isDarkMode
            ? 'bg-[#0e214a]/78 backdrop-blur-md border-sky-300/20 text-slate-200'
            : 'bg-white/82 backdrop-blur-md border-sky-200/80 text-slate-700'
        }
        onSecretTriggerAdmin={onSecretTriggerAdmin}
        onNavigateHome={() => {
          setError('');
          navigateTo('/', { scrollTop: true });
        }}
        onNavigateCourses={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {showUnderDevModal && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/90 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setShowUnderDevModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-6 sm:p-8 shadow-2xl text-center relative overflow-hidden ${
              isDarkMode
                ? 'bg-[#0f1623] border-slate-700 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowUnderDevModal(false)}
              className={`absolute top-4 left-4 p-2 rounded-xl transition cursor-pointer ${
                isDarkMode ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-amber-400" />
            </div>

            <h3 className="text-xl font-extrabold mb-3 leading-snug">
              استنى شوية .. بنظبط المحتوى والمنصة، تعالى الساعة 11 الصبح (الظهر) ⚡😉
            </h3>

            <p className={`text-xs sm:text-sm leading-relaxed mb-6 ${isDarkMode ? 'text-slate-300' : 'text-slate-600 font-medium'}`}>
              حسابك وبياناتك محفوظة بالكامل، ونُكمل حالياً تجهيز وتحديث المنصة لتعمل معك بأفضل شكل.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnderDevModal(false)}
                className={`flex-1 py-3 px-5 rounded-xl font-bold text-xs sm:text-sm border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-500 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white'
                }`}
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
