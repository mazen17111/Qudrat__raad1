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
} from 'lucide-react';
import { StudentUser, SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { TelegramLoginCard, TelegramAccount, BotPhoneLoginState } from './TelegramLoginCard';
import { LandingPage } from './LandingPage';
import {
  db,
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
  getDocs,
  getDocsFromCache,
  doc,
  setDoc,
  deleteDoc,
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
  parseIsoTimestampMs,
  wipeAllClientDataForDeletedStudent,
} from '../utils/studentAccountLifecycle';
import { createLocalFolder } from '../utils/studentFoldersStore';
import { PlatformFooter } from './PlatformFooter';
import { useDialect } from '../utils/dialect';
import { navigateBack, navigateTo, useAppRoute } from '../utils/appRouter';
import { normalizePhoneNumber, getPhoneLookupCandidates } from '../utils/phoneUtils';
import authStudioImg from '../assets/images/auth_study_studio_1796390022735.jpg';

interface AuthViewProps {
  onSuccessAuth: (user: StudentUser) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  systemSettings: SystemSettings;
  onSecretTriggerAdmin: () => void;
}

const AUTH_QUERY_TIMEOUT_MS = 5500;
const AUTH_WRITE_FAST_WAIT_MS = 1200;
const AUTH_FETCH_TIMEOUT_MS = 5000;
const TG_VERIFY_TIMEOUT_MS = 2600;
const TG_FALLBACK_QUERY_TIMEOUT_MS = 1600;
const TG_RESOLVE_TIMEOUT_MS = 1800;
const TG_LIFECYCLE_FAST_TIMEOUT_MS = 600;
const TG_SESSION_PROOFS_KEY = 'raad_tg_session_proofs';

function saveTelegramSessionProof(telegramId: string | number | undefined, proof?: string) {
  if (!telegramId || !proof || typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(TG_SESSION_PROOFS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[String(telegramId).trim()] = proof;
    localStorage.setItem(TG_SESSION_PROOFS_KEY, JSON.stringify(map));
  } catch {}
}

function getTelegramSessionProof(telegramId: string | number | undefined): string {
  if (!telegramId || typeof window === 'undefined') return '';
  try {
    const raw = localStorage.getItem(TG_SESSION_PROOFS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return typeof map[String(telegramId).trim()] === 'string' ? map[String(telegramId).trim()] : '';
  } catch {
    return '';
  }
}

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
  operation = 'firestore-query'
): Promise<{
  snap: Awaited<ReturnType<typeof getDocs>>;
  fromCache: boolean;
  timedOut: boolean;
}> {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isQuotaExceededActive() || isOffline) {
    const cachedSnap = await getDocsFromCache(q).catch(() => ({ empty: true, docs: [], forEach: () => {} } as any));
    return { snap: cachedSnap, fromCache: true, timedOut: false };
  }

  try {
    const snap = await withTimeout(getDocs(q), timeoutMs, operation);
    return { snap, fromCache: snap.metadata.fromCache, timedOut: false };
  } catch (err) {
    const timedOut = err instanceof AuthTimeoutError;
    if (timedOut || isQuotaExceededError(err) || isTransientFirestoreError(err)) {
      const cachedSnap = await getDocsFromCache(q).catch(() => ({ empty: true, docs: [], forEach: () => {} } as any));
      return { snap: cachedSnap, fromCache: true, timedOut };
    }
    throw err;
  }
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
  const [isAddingNewTelegram, setIsAddingNewTelegram] = useState(false);
  const [studioImgFailed, setStudioImgFailed] = useState(false);
  const [savedTelegramAccounts, setSavedTelegramAccounts] = useState<TelegramAccount[]>(() => {
    try {
      const saved = localStorage.getItem('raad_saved_telegram_accounts');
      if (saved) {
        const parsed = JSON.parse(saved) as TelegramAccount[];
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (acc) =>
              checkLocalStudentLifecycle({ telegramId: acc.id }).status !== 'permanently_banned'
          );
        }
      }
      const sessionRaw = localStorage.getItem('raad_student_session');
      if (sessionRaw) {
        const sess = JSON.parse(sessionRaw);
        if (
          sess.telegramId &&
          checkLocalStudentLifecycle({
            userId: sess.id,
            email: sess.email,
            telegramId: sess.telegramId,
          }).status === 'ok'
        ) {
          return [
            {
              id: sess.telegramId,
              name: sess.name,
              username: sess.telegramUsername,
              photoUrl: sess.photoUrl,
            },
          ];
        }
      }
      return [];
    } catch (e) {
      return [];
    }
  });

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
  const [botLoginState, setBotLoginState] = useState<BotPhoneLoginState>({ status: 'idle' });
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
    return { user: freshUser };
  };

  const finalizeTelegramLogin = (
    authenticatedUser: StudentUser,
    options?: { skipServerSync?: boolean }
  ) => {
    try {
      localStorage.setItem('raad_student_auth_session', JSON.stringify(authenticatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(authenticatedUser));
    } catch (e) {}

    const updatedAccounts = saveCachedTelegramUser(authenticatedUser);
    if (updatedAccounts.length > 0) {
      setSavedTelegramAccounts(updatedAccounts);
    }

    if (!options?.skipServerSync) {
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramId: authenticatedUser.telegramId,
          user: authenticatedUser,
        }),
      }).catch(() => {});
    }

    setIsAddingNewTelegram(false);
    onSuccessAuth(authenticatedUser);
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
        const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      let deletedAt = localLifecycle.status === 'normal_deleted' ? localLifecycle.deletedAt || 0 : 0;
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
            if (data?.sessionProof) {
              saveTelegramSessionProof(tgIdStr, data.sessionProof);
            }
            clearTelegramUserPendingSync(tgIdStr);
            finalizeTelegramLogin(data.user as StudentUser, { skipServerSync: true });
            return;
          }

          if (data?.blocked || resp.status === 403 || (resp.status === 401 && data?.blocked)) {
            const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
            setSavedTelegramAccounts(cleanedAccounts);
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
        const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      if (remoteLifecycle.status === 'normal_deleted' && (remoteLifecycle.deletedAt || 0) > deletedAt) {
        deletedAt = remoteLifecycle.deletedAt || 0;
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
      }

      // Check 0ms local cached profile immediately before waiting on network Firestore
      if (deletedAt === 0) {
        const localCached = getCachedTelegramUser(tgIdStr);
        if (localCached) {
          if (localCached.isDeleted) {
            const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
            setSavedTelegramAccounts(cleanedAccounts);
            setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
            return;
          }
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

          // Run banned_emails + users queries IN PARALLEL with tight timeout (1.6s instead of 8.5s sequential)
          const [bannedRes, userRes] = await Promise.all([
            queryWithTimeoutAndCacheFallback(bannedQ, TG_FALLBACK_QUERY_TIMEOUT_MS, 'tg-banned-check').catch(
              () => ({ snap: { empty: true, docs: [] } as any, fromCache: true, timedOut: true })
            ),
            queryWithTimeoutAndCacheFallback(userQ, TG_FALLBACK_QUERY_TIMEOUT_MS, 'tg-user-lookup').catch(
              () => ({ snap: { empty: true, docs: [] } as any, fromCache: true, timedOut: true })
            ),
          ]);

          if (!bannedRes.snap.empty) {
            isAccountBlocked = true;
          } else {
            const nowIso = new Date().toISOString();
            let activeUserDoc: any = null;
            for (const d of userRes.snap.docs) {
              const existingData = d.data() as Partial<StudentUser>;
              if (existingData.isDeleted) {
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
                const mergedUser: StudentUser = {
                  ...(existingData as StudentUser),
                  id: activeUserDoc.id,
                  name: (firstName || lastName) ? fullName : (existingData.name || fullName),
                  telegramId: tgIdStr,
                  telegramUsername: username || existingData.telegramUsername || '',
                  photoUrl: photoUrl || existingData.photoUrl || '',
                  lastLoginAt: nowIso,
                };
                void runResilientFirestoreWrite(
                  () =>
                    setDoc(
                      doc(db, 'users', activeUserDoc.id),
                      {
                        name: mergedUser.name,
                        telegramUsername: mergedUser.telegramUsername,
                        photoUrl: mergedUser.photoUrl,
                        lastLoginAt: nowIso,
                      },
                      { merge: true }
                    ),
                  OperationType.UPDATE,
                  `users/${activeUserDoc.id}`,
                  1200
                );
                firestoreResolvedUser = mergedUser;
              } else if (!userRes.timedOut) {
                const newDocRef = doc(collection(db, 'users'));
                const newUser: StudentUser = {
                  id: newDocRef.id,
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
                };
                // Fire Firestore creation in background so login opens immediately
                void runResilientFirestoreWrite(
                  () => setDoc(newDocRef, newUser),
                  OperationType.CREATE,
                  `users/${newDocRef.id}`,
                  AUTH_WRITE_FAST_WAIT_MS
                );
                createLocalFolder(newDocRef.id, {
                  courseId: 'course_default_1',
                  title: 'مجلد الأخطاء',
                  isDefaultMistakesFolder: true,
                });
                firestoreResolvedUser = newUser;
              }
            }
          }
        }
      } catch (firestoreErr) {
        console.warn('Firestore Telegram read/save failed or quota exceeded; logging in via local Telegram data:', firestoreErr);
      }

      if (isAccountBlocked) {
        const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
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
        const cleanedAccounts = removeCachedTelegramUser(tgIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      markTelegramUserPendingSync(fallbackResult.user);
      finalizeTelegramLogin(fallbackResult.user, { skipServerSync: true });
    } finally {
      setTelegramLoading(false);
    }
  };

  const handleSavedTelegramLogin = async (account: TelegramAccount) => {
    setTelegramLoading(true);
    setError('');
    const telegramIdStr = String(account.id);

    try {
      const localLifecycle = checkLocalStudentLifecycle({ telegramId: telegramIdStr });
      if (localLifecycle.status === 'permanently_banned') {
        const cleanedAccounts = removeCachedTelegramUser(telegramIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      const lifecycle = await Promise.race([
        checkStudentLifecycle({ telegramId: telegramIdStr }),
        new Promise<typeof localLifecycle>((resolve) =>
          window.setTimeout(() => resolve(localLifecycle), TG_LIFECYCLE_FAST_TIMEOUT_MS)
        ),
      ]);
      if (lifecycle.status === 'permanently_banned') {
        const cleanedAccounts = removeCachedTelegramUser(telegramIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      const deletedAt = lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0;
      const localCached = getCachedTelegramUser(telegramIdStr);

      if (localCached) {
        if (localCached.isDeleted) {
          const cleanedAccounts = removeCachedTelegramUser(telegramIdStr, localCached.id);
          setSavedTelegramAccounts(cleanedAccounts);
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
          return;
        }
        const isStaleFromNormalDelete =
          deletedAt > 0 && parseIsoTimestampMs(localCached.createdAt) <= deletedAt;
        if (!isStaleFromNormalDelete) {
          const proof = getTelegramSessionProof(telegramIdStr);
          if (proof) {
            fetch('/api/telegram/send-welcome', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: localCached.id,
                telegramId: telegramIdStr,
                sessionProof: proof,
              }),
            }).catch(() => {});
          }
          finalizeTelegramLogin(
            buildFallbackTelegramUser({
              telegramId: telegramIdStr,
              name: account.name,
              username: account.username || '',
              photoUrl: account.photoUrl || '',
              existing: localCached,
            })
          );
          return;
        }
        await wipeAllClientDataForDeletedStudent({
          id: localCached.id,
          email: localCached.email,
          telegramId: telegramIdStr,
        });
      }

      const resolved = await resolveTelegramFallbackUser({
        telegramIdStr,
        name: account.name,
        username: account.username || '',
        photoUrl: account.photoUrl || '',
        deletedAt,
        forceFresh: deletedAt > 0,
        skipLifecycleCheck: true,
      });
      if (resolved.blocked || resolved.user.isDeleted) {
        const cleanedAccounts = removeCachedTelegramUser(telegramIdStr);
        setSavedTelegramAccounts(cleanedAccounts);
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }
      const proof = getTelegramSessionProof(telegramIdStr);
      if (proof) {
        fetch('/api/telegram/send-welcome', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: resolved.user.id,
            telegramId: telegramIdStr,
            sessionProof: proof,
          }),
        }).catch(() => {});
      }
      finalizeTelegramLogin(resolved.user, { skipServerSync: true });
    } catch {
      setIsAddingNewTelegram(true);
      setError('تعذر استرجاع الجلسة المحفوظة، يرجى تسجيل الدخول عبر تليجرام.');
    } finally {
      setTelegramLoading(false);
    }
  };

  const completePhoneFallbackLogin = async (normalizedPhone: string) => {
    setTelegramLoading(true);
    setError('');
    try {
      const digits = normalizedPhone.replace(/\D/g, '');
      const localLifecycle = checkLocalStudentLifecycle({
        email: `phone_${digits}@raad.platform`,
      });
      if (localLifecycle.status === 'permanently_banned') {
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      let matchedUser: StudentUser | null = null;
      let isBanned = false;
      const candidates = getPhoneLookupCandidates(normalizedPhone);

      // 1. Check local cached profiles & admin students list by normalized phone
      try {
        const profilesRaw = localStorage.getItem('raad_cached_tg_profiles');
        if (profilesRaw) {
          const profilesMap = JSON.parse(profilesRaw) as Record<string, StudentUser>;
          for (const candidateUser of Object.values(profilesMap || {})) {
            if (candidateUser && normalizePhoneNumber(candidateUser.phone) === normalizedPhone) {
              if (candidateUser.isDeleted) {
                isBanned = true;
              } else {
                matchedUser = candidateUser;
              }
              break;
            }
          }
        }
      } catch {}

      // 2. Query Firestore users by phone number variants (with cache fallback + tight timeout)
      if (!matchedUser && !isBanned) {
        try {
          const results = await Promise.all(
            candidates.map((ph) =>
              queryWithTimeoutAndCacheFallback(
                query(collection(db, 'users'), where('phone', '==', ph)),
                TG_FALLBACK_QUERY_TIMEOUT_MS,
                'phone-fallback-lookup'
              ).catch(() => null)
            )
          );
          for (const res of results) {
            if (!res?.snap?.docs?.length) continue;
            for (const d of res.snap.docs) {
              const data = d.data() as Partial<StudentUser>;
              const docLifecycle = checkLocalStudentLifecycle({
                userId: d.id,
                email: data.email,
                telegramId: data.telegramId,
              });
              if (data.isDeleted || docLifecycle.status === 'permanently_banned') {
                isBanned = true;
                break;
              }
              const deletedAt = docLifecycle.status === 'normal_deleted' ? docLifecycle.deletedAt || 0 : 0;
              if (deletedAt > 0 && parseIsoTimestampMs(data.createdAt) <= deletedAt) {
                continue;
              }
              matchedUser = { ...(data as StudentUser), id: d.id, phone: normalizedPhone };
              break;
            }
            if (matchedUser || isBanned) break;
          }
        } catch {}
      }

      if (isBanned) {
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      const nowIso = new Date().toISOString();

      if (matchedUser) {
        const remoteLifecycle = await Promise.race([
          checkStudentLifecycle({
            userId: matchedUser.id,
            email: matchedUser.email,
            telegramId: matchedUser.telegramId,
          }),
          new Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }>((resolve) =>
            window.setTimeout(() => resolve({ status: 'ok' }), TG_LIFECYCLE_FAST_TIMEOUT_MS)
          ),
        ]);
        if (remoteLifecycle.status === 'permanently_banned') {
          if (matchedUser.telegramId) {
            setSavedTelegramAccounts(removeCachedTelegramUser(matchedUser.telegramId, matchedUser.id));
          }
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
          return;
        }

        const updatedUser: StudentUser = {
          ...matchedUser,
          phone: normalizedPhone,
          lastLoginAt: nowIso,
        };
        if (updatedUser.id && !String(updatedUser.id).startsWith('tg_') && !String(updatedUser.id).startsWith('phone_')) {
          void runResilientFirestoreWrite(
            () => setDoc(doc(db, 'users', updatedUser.id), { phone: normalizedPhone, lastLoginAt: nowIso }, { merge: true }),
            OperationType.UPDATE,
            `users/${updatedUser.id}`,
            1200
          );
        }

        if (updatedUser.telegramId) {
          const proof = getTelegramSessionProof(updatedUser.telegramId);
          if (proof) {
            fetch('/api/telegram/send-welcome', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: updatedUser.id,
                telegramId: String(updatedUser.telegramId),
                sessionProof: proof,
              }),
            }).catch(() => {});
          }
          setBotLoginState({ status: 'idle' });
          finalizeTelegramLogin(updatedUser, { skipServerSync: true });
          return;
        }

        try {
          localStorage.setItem('raad_student_auth_session', JSON.stringify(updatedUser));
          localStorage.setItem('raad_student_session', JSON.stringify(updatedUser));
        } catch {}
        setBotLoginState({ status: 'idle' });
        onSuccessAuth(updatedUser);
        return;
      }

      // 3. Create new phone-linked student profile safely so student login never stalls
      const newDocRef = doc(collection(db, 'users'));
      const cleanEmail = `phone_${digits}@raad.platform`;
      const remoteLifecycle = await Promise.race([
        checkStudentLifecycle({ email: cleanEmail }),
        new Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }>((resolve) =>
          window.setTimeout(() => resolve({ status: 'ok' }), TG_LIFECYCLE_FAST_TIMEOUT_MS)
        ),
      ]);
      if (remoteLifecycle.status === 'permanently_banned') {
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
        return;
      }

      const tailDigits = digits.slice(-4);
      const newUser: StudentUser = {
        id: newDocRef.id,
        name: `طالب ${tailDigits}`,
        email: cleanEmail,
        password: `phone_${digits}_pass`,
        phone: normalizedPhone,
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
      };

      createLocalFolder(newUser.id, {
        courseId: 'course_default_1',
        title: 'مجلد الأخطاء',
        isDefaultMistakesFolder: true,
      });
      try {
        localStorage.setItem('raad_student_auth_session', JSON.stringify(newUser));
        localStorage.setItem('raad_student_session', JSON.stringify(newUser));
      } catch {}
      void runResilientFirestoreWrite(
        () => setDoc(newDocRef, newUser),
        OperationType.CREATE,
        `users/${newUser.id}`,
        AUTH_WRITE_FAST_WAIT_MS
      );
      setBotLoginState({ status: 'idle' });
      onSuccessAuth(newUser);
    } finally {
      if (isMountedRef.current) {
        setTelegramLoading(false);
      }
    }
  };

  const handleStartPhoneBotLogin = async (rawPhone?: string) => {
    setError('');
    const trimmedPhone = (rawPhone || '').trim();
    let normalizedPhone = '';

    if (trimmedPhone) {
      const parsed = normalizePhoneNumber(trimmedPhone);
      if (!parsed) {
        setError('يرجى إدخال رقم هاتف صحيح (مثال: 05xxxxxxxx أو +9665xxxxxxxx).');
        return;
      }
      normalizedPhone = parsed;
    }

    setBotLoginState({ status: 'starting', phone: normalizedPhone || trimmedPhone });
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

    const attemptStart = async () => {
      const resp = await fetchWithTimeout(
        '/api/telegram/bot-login/start',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: normalizedPhone || '',
            origin: currentOrigin,
          }),
        },
        9000
      );
      const contentType = resp.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson ? await resp.json().catch(() => null) : null;
      return { resp, isJson, data };
    };

    try {
      let result = await attemptStart();
      if (!result.isJson || !result.data) {
        await new Promise((r) => window.setTimeout(r, 400));
        result = await attemptStart();
      }

      const { resp, isJson, data } = result;
      if (!resp.ok || !isJson || !data?.ok || !data?.token) {
        if (resp.status === 400 && data?.error) {
          setBotLoginState({ status: 'idle' });
          setError(data.error);
          return;
        }
        // Safe fallback when phone was provided and bot API is temporarily unavailable / missingToken on Vercel
        if (normalizedPhone) {
          await completePhoneFallbackLogin(normalizedPhone);
          return;
        }
        setBotLoginState({ status: 'idle' });
        setError(
          data?.missingToken
            ? 'الربط التلقائي ببوت تليجرام غير مفعّل حالياً على هذا النطاق — أدخل رقم هاتفك في الخانة أعلاه للدخول مباشرة فوراً أو استخدم زر تليجرام الرسمي.'
            : data?.error ||
                'تعذر الاتصال بخدمة البوت مؤقتاً — يمكنك إدخال رقم هاتفك أعلاه للدخول المباشر فوراً أو فتح @Ra3d6_bot في تليجرام.'
        );
        return;
      }
      setBotLoginState({
        status: 'awaiting_confirmation',
        token: data.token,
        phone: data.phone || normalizedPhone || '',
        botDeepLink: data.botDeepLink,
        tgDeepLink: data.tgDeepLink,
        directMessageSent: Boolean(data.directMessageSent),
      });
    } catch {
      if (normalizedPhone) {
        await completePhoneFallbackLogin(normalizedPhone);
        return;
      }
      setBotLoginState({ status: 'idle' });
      setError(
        'تعذر الاتصال بخدمة البوت مؤقتاً — يمكنك إدخال رقم هاتفك في الخانة أعلاه للدخول المباشر فوراً أو تسجيل الدخول بالبريد الإلكتروني.'
      );
    }
  };

  const handleCancelBotLogin = () => {
    setBotLoginState({ status: 'idle' });
    setError('');
  };

  // Poll pending Phone / Bot login session until student confirms in @Ra3d6_bot
  useEffect(() => {
    if (botLoginState.status !== 'awaiting_confirmation' || !botLoginState.token) return;
    let cancelled = false;
    const activeToken = botLoginState.token;

    const pollOnce = async () => {
      try {
        const resp = await fetchWithTimeout(
          `/api/telegram/bot-login/status?token=${encodeURIComponent(activeToken)}`,
          {},
          3500
        );
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) return;
        const data = await resp.json().catch(() => ({}));
        if (cancelled || !isMountedRef.current) return;

        if (data?.status === 'verified' && data?.user) {
          const verifiedUser = data.user as StudentUser;
          if (data.sessionProof && verifiedUser.telegramId) {
            saveTelegramSessionProof(verifiedUser.telegramId, data.sessionProof);
          }
          if (verifiedUser.telegramId) {
            clearTelegramUserPendingSync(String(verifiedUser.telegramId));
          }
          setBotLoginState({ status: 'idle' });
          finalizeTelegramLogin(verifiedUser, { skipServerSync: true });
          return;
        }

        if (data?.status === 'blocked' || data?.status === 'expired' || resp.status === 404) {
          setBotLoginState({ status: 'idle' });
          setError(data?.error || 'انتهت صلاحية الجلسة، يرجى المحاولة مرة أخرى.');
        }
      } catch {}
    };

    const intervalId = window.setInterval(() => {
      void pollOnce();
    }, 1200);
    void pollOnce();

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [botLoginState.status, botLoginState.token]);

  const onTelegramAuthRef = useRef(handleTelegramAuthSuccess);
  onTelegramAuthRef.current = handleTelegramAuthSuccess;

  useEffect(() => {
    if (viewMode !== 'login' || authMode !== 'telegram' || telegramLoading || botLoginState.status === 'awaiting_confirmation') {
      return;
    }

    (window as any).onTelegramAuth = (user: any) => {
      onTelegramAuthRef.current(user);
    };

    if (telegramContainerRef.current) {
      telegramContainerRef.current.innerHTML = '';
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.setAttribute('data-telegram-login', 'Ra3d6_bot');
      script.setAttribute('data-size', 'large');
      script.setAttribute('data-radius', '14');
      script.setAttribute('data-request-access', 'write');
      script.setAttribute('data-userpic', 'true');
      script.setAttribute('data-onauth', 'onTelegramAuth(user)');
      script.async = true;
      telegramContainerRef.current.appendChild(script);
    }
  }, [viewMode, authMode, isAddingNewTelegram, telegramLoading, botLoginState.status, savedTelegramAccounts.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setError('');
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError('يرجى كتابة البريد الإلكتروني وكلمة المرور');
      return;
    }

    if (isSignUp && !name.trim()) {
      setError('يرجى إدخال اسمك الكريم');
      return;
    }

    const attemptId = ++authSubmitAttemptRef.current;
    setLoading(true);

    try {
      const lifecycle = await checkStudentLifecycle({ email: cleanEmail });
      if (attemptId !== authSubmitAttemptRef.current) return;

      if (lifecycle.status === 'permanently_banned') {
        setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول أو التسجيل به مرة أخرى.');
        return;
      }

      if (isSignUp) {
        const bannedQuery = query(collection(db, 'banned_emails'), where('email', '==', cleanEmail));
        const userQuery = query(collection(db, 'users'), where('email', '==', cleanEmail));

        const [bannedResult, userResult] = await Promise.all([
          queryWithTimeoutAndCacheFallback(bannedQuery, AUTH_QUERY_TIMEOUT_MS, 'signup-banned-check').catch(
            () => ({ snap: { empty: true, docs: [], forEach: () => {} } as any, fromCache: true, timedOut: false })
          ),
          queryWithTimeoutAndCacheFallback(userQuery, AUTH_QUERY_TIMEOUT_MS, 'signup-duplicate-check'),
        ]);

        if (attemptId !== authSubmitAttemptRef.current) return;

        if (!bannedResult.snap.empty) {
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول أو التسجيل به مرة أخرى.');
          return;
        }

        const deletedAt = lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0;
        let hasActiveExisting = false;
        let hasBannedDoc = false;
        userResult.snap.docs.forEach((d) => {
          const u = d.data() as Partial<StudentUser>;
          if (u.isDeleted) {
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

        if (hasActiveExisting) {
          setError('هذا البريد الإلكتروني مسجل بالفعل، يرجى تسجيل الدخول');
          return;
        }

        if (deletedAt > 0) {
          await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
        }

        const newUserRef = doc(collection(db, 'users'));
        const nowIso = new Date().toISOString();
        const newUser: StudentUser = {
          id: newUserRef.id,
          name: name.trim(),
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
        };

        createLocalFolder(newUser.id, {
          courseId: 'course_default_1',
          title: 'مجلد الأخطاء',
          isDefaultMistakesFolder: true,
        });
        try {
          localStorage.setItem('raad_student_auth_session', JSON.stringify(newUser));
          localStorage.setItem('raad_student_session', JSON.stringify(newUser));
        } catch {}

        await runResilientFirestoreWrite(
          () => setDoc(newUserRef, newUser),
          OperationType.CREATE,
          `users/${newUser.id}`,
          AUTH_WRITE_FAST_WAIT_MS
        );

        if (attemptId !== authSubmitAttemptRef.current) return;
        onSuccessAuth(newUser);
      } else {
        const userQuery = query(collection(db, 'users'), where('email', '==', cleanEmail));
        const userResult = await queryWithTimeoutAndCacheFallback(
          userQuery,
          AUTH_QUERY_TIMEOUT_MS,
          'signin-user-lookup'
        );

        if (attemptId !== authSubmitAttemptRef.current) return;

        const userSnap = userResult.snap;
        const deletedAt = lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0;

        if (userSnap.empty) {
          if (!userResult.fromCache && !userResult.timedOut) {
            try {
              const bannedQuery = query(collection(db, 'banned_emails'), where('email', '==', cleanEmail));
              const bannedRes = await queryWithTimeoutAndCacheFallback(
                bannedQuery,
                3000,
                'signin-banned-check'
              );
              if (!bannedRes.snap.empty) {
                setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
                return;
              }
            } catch {}
          }

          if (deletedAt > 0) {
            await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
            setError('تم حذف هذا الحساب مسبقاً، يرجى إنشاء حساب جديد للبدء من جديد.');
            return;
          }

          if (userResult.timedOut) {
            setError('استغرقت استجابة الخادم وقتاً طويلاً، يرجى التأكد من اتصالك بالإنترنت والمحاولة مرة أخرى.');
          } else {
            setError('البريد الإلكتروني أو كلمة المرور غير صحيحة، أو الحساب غير موجود');
          }
          return;
        }

        let foundUser: StudentUser | null = null;
        let foundDeleted = false;
        let foundNormalDeletedStale = false;
        userSnap.forEach((d) => {
          const rawData = d.data() as Partial<StudentUser> | undefined;
          const u = { ...(rawData || {}), id: d.id } as StudentUser;
          if (u.isDeleted) {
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
          if (u.password === password) {
            foundUser = u;
          }
        });

        if (foundDeleted) {
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.');
          return;
        }

        if (!foundUser && foundNormalDeletedStale) {
          await wipeAllClientDataForDeletedStudent({ email: cleanEmail });
          setError('تم حذف هذا الحساب مسبقاً، يرجى إنشاء حساب جديد للبدء من جديد.');
          return;
        }

        if (!foundUser) {
          setError('كلمة المرور غير مطابقة للتي قمت بإنشائها');
          return;
        }

        const nowIso = new Date().toISOString();
        const authenticatedUser: StudentUser = {
          ...(foundUser as StudentUser),
          lastLoginAt: nowIso,
        };

        try {
          localStorage.setItem('raad_student_auth_session', JSON.stringify(authenticatedUser));
          localStorage.setItem('raad_student_session', JSON.stringify(authenticatedUser));
        } catch {}

        void runResilientFirestoreWrite(
          () => setDoc(doc(db, 'users', authenticatedUser.id), { lastLoginAt: nowIso }, { merge: true }),
          OperationType.UPDATE,
          `users/${authenticatedUser.id}`,
          1200
        );

        onSuccessAuth(authenticatedUser);
      }
    } catch (err: any) {
      if (attemptId !== authSubmitAttemptRef.current || !isMountedRef.current) return;

      if (err instanceof AuthTimeoutError) {
        setError('انتهت مهلة الاتصال بالخادم، يرجى المحاولة مرة أخرى.');
      } else if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.GET, 'users');
        setError('');
        setShowUnderDevModal(true);
      } else if (isTransientFirestoreError(err)) {
        setError('تعذر الاتصال بقاعدة البيانات حالياً، يرجى التحقق من الإنترنت والمحاولة مرة أخرى.');
      } else {
        console.error('Auth Error:', err);
        setError('تعذر إتمام عملية الدخول حالياً، يرجى المحاولة مرة أخرى.');
      }
    } finally {
      if (isMountedRef.current && attemptId === authSubmitAttemptRef.current) {
        setLoading(false);
      }
    }
  };

  const activeTheme = systemSettings.activeTheme;
  const effectiveAuthLogo = systemSettings.authImages?.loginLogoUrl?.trim() || systemSettings.logoUrl;
  const effectiveStudioImg = systemSettings.authImages?.loginStudioImageUrl?.trim() || authStudioImg;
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
          className="absolute -top-28 -right-24 w-[34rem] h-[34rem] rounded-full blur-3xl"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(56, 189, 248, 0.24) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(14, 165, 233, 0.20) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute top-1/3 -left-28 w-[32rem] h-[32rem] rounded-full blur-3xl"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle, rgba(16, 185, 129, 0.20) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-32 right-1/4 w-[36rem] h-[28rem] rounded-full blur-3xl"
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
        <div className="px-4 sm:px-6 md:px-10 h-16 flex items-center justify-between gap-3 max-w-7xl mx-auto w-full">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo
              customLogoUrl={effectiveAuthLogo}
              size="sm"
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

            {authMode === 'telegram' ? (
              <TelegramLoginCard
                accounts={savedTelegramAccounts}
                onLogin={handleSavedTelegramLogin}
                onUseAnotherAccount={() => setIsAddingNewTelegram((prev) => !prev)}
                isAddingNew={isAddingNewTelegram}
                isLoading={telegramLoading}
                errorMessage={error}
                isDarkMode={isDarkMode}
                botLoginState={botLoginState}
                onStartPhoneBotLogin={handleStartPhoneBotLogin}
                onCancelBotLogin={handleCancelBotLogin}
                onDirectPhoneFallback={(ph) => {
                  const norm = normalizePhoneNumber(ph);
                  if (norm) {
                    void completePhoneFallbackLogin(norm);
                  }
                }}
                widgetNode={
                  telegramLoading ? (
                    <div className="flex items-center gap-2 py-2 px-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400 text-xs font-bold">
                      <Sparkles className="w-4 h-4 animate-spin text-sky-400" />
                      <span>جاري التحقق من حساب تليجرام...</span>
                    </div>
                  ) : (
                    <div
                      ref={telegramContainerRef}
                      className="telegram-login-widget flex items-center justify-center w-full min-h-[46px]"
                    />
                  )
                }
                onSwitchToEmail={() => {
                  setBotLoginState({ status: 'idle' });
                  setAuthMode('email');
                  setError('');
                }}
              />
            ) : (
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
                    size="md"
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
                    onError={() => setStudioImgFailed(true)}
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

            <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center">
              <Wrench className="w-7 h-7 text-indigo-400" />
            </div>

            <h3 className="text-xl font-extrabold mb-2">
              عذراً، هذه الميزة حالياً تحت التطوير
            </h3>
            <p className={`text-xs sm:text-sm leading-relaxed mb-6 ${isDarkMode ? 'text-slate-300' : 'text-slate-600 font-medium'}`}>
              نعمل حالياً على تطوير وتحسين هذه الخدمة لتقديم تجربة أسرع وأكثر سلاسة لجميع طلاب منصة أقسام رعد. يمكنك المحاولة مرة أخرى بعد قليل أو الدخول بالبريد الإلكتروني.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => {
                  setShowUnderDevModal(false);
                  setAuthMode('email');
                  setError('');
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>الدخول بالبريد الإلكتروني</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUnderDevModal(false)}
                className={`py-3 px-5 rounded-xl font-bold text-xs sm:text-sm border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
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
