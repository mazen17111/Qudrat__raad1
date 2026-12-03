import React, { useState, useEffect, useRef } from 'react';
import {
  Zap,
  Mail,
  Lock,
  User,
  Sun,
  Moon,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  Send,
  UserPlus,
  Wrench,
  X,
  Info,
} from 'lucide-react';
import { StudentUser, SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { TelegramLoginCard, TelegramAccount } from './TelegramLoginCard';
import { LandingPage } from './LandingPage';
import {
  db,
  OperationType,
  isQuotaExceededError,
  isQuotaExceededActive,
  isTransientFirestoreError,
  handleFirestoreError,
} from '../firebase';
import {
  collection,
  query,
  where,
  getDocs,
  getDocsFromCache,
  doc,
  setDoc,
} from 'firebase/firestore';
import {
  getCachedTelegramUser,
  saveCachedTelegramUser,
  markTelegramUserPendingSync,
  clearTelegramUserPendingSync,
  removeCachedTelegramUser,
  buildFallbackTelegramUser,
} from '../utils/telegramUserCache';
import { createLocalFolder } from '../utils/studentFoldersStore';
import { PlatformFooter } from './PlatformFooter';
import { useDialect } from '../utils/dialect';
import { navigateBack, navigateTo, useAppRoute } from '../utils/appRouter';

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
  const [savedTelegramAccounts, setSavedTelegramAccounts] = useState<TelegramAccount[]>(() => {
    try {
      const saved = localStorage.getItem('raad_saved_telegram_accounts');
      if (saved) return JSON.parse(saved);
      const sessionRaw = localStorage.getItem('raad_student_session');
      if (sessionRaw) {
        const sess = JSON.parse(sessionRaw);
        if (sess.telegramId) {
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

  // Helper to resolve a Telegram student from IndexedDB cache, localStorage, server cache, or deterministic fallback
  const resolveTelegramFallbackUser = async (params: {
    telegramIdStr: string;
    name?: string;
    username?: string;
    photoUrl?: string;
  }): Promise<StudentUser> => {
    const { telegramIdStr, name, username, photoUrl } = params;

    // 1. Try Firestore IndexedDB local cache first (0 network reads)
    try {
      const q = query(collection(db, 'users'), where('telegramId', '==', telegramIdStr));
      const cachedSnap = await getDocsFromCache(q);
      if (!cachedSnap.empty) {
        const d = cachedSnap.docs[0];
        return buildFallbackTelegramUser({
          telegramId: telegramIdStr,
          name,
          username,
          photoUrl,
          existing: { id: d.id, ...d.data() } as StudentUser,
        });
      }
    } catch {}

    // 2. Try localStorage saved Telegram profiles
    const localCached = getCachedTelegramUser(telegramIdStr);
    if (localCached) {
      return buildFallbackTelegramUser({
        telegramId: telegramIdStr,
        name,
        username,
        photoUrl,
        existing: localCached,
      });
    }

    // 3. Try server's persistent Telegram user cache (/api/telegram/resolve-user)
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
      }, 4000);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && data.user) {
          return buildFallbackTelegramUser({
            telegramId: telegramIdStr,
            name,
            username,
            photoUrl,
            existing: data.user as StudentUser,
          });
        }
      }
    } catch {}

    // 4. Deterministic fallback so student enters smoothly
    return buildFallbackTelegramUser({
      telegramId: telegramIdStr,
      name,
      username,
      photoUrl,
      existing: null,
    });
  };

  // Helper to complete Telegram login and update all local + server caches cleanly
  const finalizeTelegramLogin = (authenticatedUser: StudentUser) => {
    try {
      localStorage.setItem('raad_student_auth_session', JSON.stringify(authenticatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(authenticatedUser));
    } catch (e) {}

    const updatedAccounts = saveCachedTelegramUser(authenticatedUser);
    if (updatedAccounts.length > 0) {
      setSavedTelegramAccounts(updatedAccounts);
    }

    // Warm server's local Telegram cache in background (0 Firestore reads)
    fetch('/api/telegram/resolve-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        telegramId: authenticatedUser.telegramId,
        user: authenticatedUser,
      }),
    }).catch(() => {});

    setIsAddingNewTelegram(false);
    onSuccessAuth(authenticatedUser);
  };

  // Handle Telegram Authentication Callback from Widget (onTelegramAuth)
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
      // 1. Try server verification when backend endpoint & token are available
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
          }, AUTH_FETCH_TIMEOUT_MS);
          const data = await resp.json().catch(() => ({}));

          if (resp.ok && data?.ok && data?.verified && data?.user) {
            clearTelegramUserPendingSync(tgIdStr);
            finalizeTelegramLogin(data.user as StudentUser);
            return;
          }

          if (resp.status === 403) {
            setError(data?.error || 'هذا الحساب تم حظره أو حذفه من قبل الإدارة.');
            return;
          }

          if (resp.status === 401 && data?.reason === 'signature_mismatch') {
            setError(data?.error || 'تعذر التحقق من توقيع تليجرام، يرجى المحاولة مرة أخرى.');
            return;
          }
        } catch (verifyErr) {
          console.warn('Telegram widget server verify skipped, continuing with Firestore/local fallback:', verifyErr);
        }
      }

      // 2. Separate try / catch for reading/saving student data in Firestore (with strict timeout so UI never hangs)
      let firestoreResolvedUser: StudentUser | null = null;
      let isAccountBlocked = false;
      try {
        if (!isQuotaExceededActive()) {
          const qStr = query(collection(db, 'users'), where('telegramId', '==', tgIdStr));
          const { snap: userSnap } = await queryWithTimeoutAndCacheFallback(qStr, AUTH_QUERY_TIMEOUT_MS, 'tg-user-lookup');
          const nowIso = new Date().toISOString();

          if (!userSnap.empty) {
            const userDoc = userSnap.docs[0];
            const existingData = userDoc.data() as Partial<StudentUser>;
            if (existingData.isDeleted) {
              isAccountBlocked = true;
            } else {
              const mergedUser: StudentUser = {
                ...(existingData as StudentUser),
                id: userDoc.id,
                name: (firstName || lastName) ? fullName : (existingData.name || fullName),
                telegramId: tgIdStr,
                telegramUsername: username || existingData.telegramUsername || '',
                photoUrl: photoUrl || existingData.photoUrl || '',
                lastLoginAt: nowIso,
              };
              // Non-blocking profile update in background so login finishes immediately
              setDoc(
                doc(db, 'users', userDoc.id),
                {
                  name: mergedUser.name,
                  telegramUsername: mergedUser.telegramUsername,
                  photoUrl: mergedUser.photoUrl,
                  lastLoginAt: nowIso,
                },
                { merge: true }
              ).catch((err) => {
                console.warn('Background Telegram profile update skipped:', err);
              });
              firestoreResolvedUser = mergedUser;
            }
          } else {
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
            const writePromise = setDoc(newDocRef, newUser).catch((err) => {
              console.warn('Background Telegram signup write skipped:', err);
            });
            await Promise.race([
              writePromise,
              new Promise<void>((resolve) => window.setTimeout(resolve, AUTH_WRITE_FAST_WAIT_MS)),
            ]);
            createLocalFolder(newDocRef.id, {
              courseId: 'course_default_1',
              title: 'مجلد الأخطاء',
              isDefaultMistakesFolder: true,
            });
            firestoreResolvedUser = newUser;
          }
        }
      } catch (firestoreErr) {
        console.warn('Firestore Telegram read/save failed or quota exceeded; logging in via local Telegram data:', firestoreErr);
      }

      if (isAccountBlocked) {
        setError('هذا الحساب تم حظره أو حذفه من قبل الإدارة.');
        return;
      }

      if (firestoreResolvedUser) {
        clearTelegramUserPendingSync(tgIdStr);
        finalizeTelegramLogin(firestoreResolvedUser);
        return;
      }

      // 3. Fallback: rely on received Telegram data (id, first_name, username, photo_url), persist to localStorage, enter immediately
      const fallbackUser = await resolveTelegramFallbackUser({
        telegramIdStr: tgIdStr,
        name: fullName,
        username,
        photoUrl,
      });
      if (fallbackUser.isDeleted) {
        setError('هذا الحساب تم حظره أو حذفه من قبل الإدارة.');
        return;
      }
      markTelegramUserPendingSync(fallbackUser);
      finalizeTelegramLogin(fallbackUser);
    } finally {
      setTelegramLoading(false);
    }
  };

  // Direct login with one of the saved Telegram accounts from localStorage (0 repeated Firestore reads)
  const handleSavedTelegramLogin = async (account: TelegramAccount) => {
    setTelegramLoading(true);
    setError('');
    const telegramIdStr = String(account.id);
    const localCached = getCachedTelegramUser(telegramIdStr);

    try {
      if (localCached) {
        if (localCached.isDeleted) {
          setError('هذا الحساب تم حظره أو حذفه من قبل الإدارة.');
          return;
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

      const resolved = await resolveTelegramFallbackUser({
        telegramIdStr,
        name: account.name,
        username: account.username || '',
        photoUrl: account.photoUrl || '',
      });
      if (resolved.isDeleted) {
        setError('هذا الحساب تم حظره أو حذفه من قبل الإدارة.');
        return;
      }
      finalizeTelegramLogin(resolved);
    } catch {
      setIsAddingNewTelegram(true);
      setError('تعذر استرجاع الجلسة المحفوظة، يرجى تسجيل الدخول عبر تليجرام.');
    } finally {
      setTelegramLoading(false);
    }
  };

  // Mount Telegram Login Widget ONLY when student opens the dedicated login screen
  useEffect(() => {
    if (viewMode !== 'login' || authMode !== 'telegram' || telegramLoading) return;

    // Global callback for Telegram Login Widget
    (window as any).onTelegramAuth = (user: any) => {
      handleTelegramAuthSuccess(user);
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
  }, [viewMode, isSignUp, authMode, isAddingNewTelegram, telegramLoading]);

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
      if (isSignUp) {
        // 1. Run banned-email & duplicate-email checks in parallel with strict timeout + cache fallback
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
          setError('هذا الحساب تم حظره نهائياً من قبل الإدارة.');
          return;
        }

        if (!userResult.snap.empty) {
          setError('هذا البريد الإلكتروني مسجل بالفعل، يرجى تسجيل الدخول');
          return;
        }

        // 2. Prepare student document locally and queue Firestore write without blocking navigation
        const newUserRef = doc(collection(db, 'users'));
        const nowIso = new Date().toISOString();
        const newUser: StudentUser = {
          id: newUserRef.id,
          name: name.trim(),
          email: cleanEmail,
          password: password,
          daysAllowed: 0, // No default counter until admin assigns days in Admin Panel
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

        // Provision default immutable "مجلد الأخطاء" & local session immediately (0ms)
        createLocalFolder(newUser.id, {
          courseId: 'course_default_1',
          title: 'مجلد الأخطاء',
          isDefaultMistakesFolder: true,
        });
        try {
          localStorage.setItem('raad_student_auth_session', JSON.stringify(newUser));
          localStorage.setItem('raad_student_session', JSON.stringify(newUser));
        } catch {}

        // Initiate Firestore write immediately (persistentLocalCache persists locally at once)
        // Race up to AUTH_WRITE_FAST_WAIT_MS so fast connections confirm immediately while slow networks never hang
        const writeTask = setDoc(newUserRef, newUser).catch((writeErr) => {
          if (isQuotaExceededError(writeErr)) {
            handleFirestoreError(writeErr, OperationType.CREATE, `users/${newUser.id}`);
          } else {
            console.warn('Background student profile sync queued/deferred:', writeErr);
          }
        });

        await Promise.race([
          writeTask,
          new Promise<void>((resolve) => window.setTimeout(resolve, AUTH_WRITE_FAST_WAIT_MS)),
        ]);

        if (attemptId !== authSubmitAttemptRef.current) return;
        onSuccessAuth(newUser);
      } else {
        // Sign In Flow: query `users` with strict timeout and automatic local cache fallback
        const userQuery = query(collection(db, 'users'), where('email', '==', cleanEmail));
        const userResult = await queryWithTimeoutAndCacheFallback(
          userQuery,
          AUTH_QUERY_TIMEOUT_MS,
          'signin-user-lookup'
        );

        if (attemptId !== authSubmitAttemptRef.current) return;

        const userSnap = userResult.snap;

        if (userSnap.empty) {
          // Only query banned_emails if server responded and account wasn't found in users
          if (!userResult.fromCache && !userResult.timedOut) {
            try {
              const bannedQuery = query(collection(db, 'banned_emails'), where('email', '==', cleanEmail));
              const bannedRes = await queryWithTimeoutAndCacheFallback(
                bannedQuery,
                3000,
                'signin-banned-check'
              );
              if (!bannedRes.snap.empty) {
                setError('هذا الحساب تم حظره نهائياً من قبل الإدارة.');
                return;
              }
            } catch {}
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
        userSnap.forEach((d) => {
          const rawData = d.data() as Partial<StudentUser> | undefined;
          const u = { ...(rawData || {}), id: d.id } as StudentUser;
          if (u.isDeleted) {
            foundDeleted = true;
          } else if (u.password === password) {
            foundUser = u;
          }
        });

        if (foundDeleted) {
          setError('هذا الحساب تم حظره أو حذفه نهائياً من قبل الإدارة.');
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

        // Update lastLoginAt asynchronously in background so it never delays entering the platform
        setDoc(
          doc(db, 'users', authenticatedUser.id),
          { lastLoginAt: nowIso },
          { merge: true }
        ).catch(() => {});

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
      className={`min-h-screen flex flex-col justify-between transition-colors duration-300 text-right ${
        isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Top Navbar */}
      <header className="p-3 sm:p-4 md:px-8 flex items-center justify-between gap-2 sm:gap-3 max-w-6xl mx-auto w-full">
        {/* Top-Right Logo & Brand Title */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="md"
            primaryColor={activeTheme?.primary || '#059669'}
          />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg md:text-xl font-black truncate">منصة أقسام رعد</h1>
            <p className={`hidden sm:block text-[11px] truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
              {t.authGateSubtitle}
            </p>
          </div>
        </div>

        {/* Back to Landing + Day/Night Mode Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setError('');
              navigateBack('/');
            }}
            className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border text-[11px] sm:text-xs font-black transition cursor-pointer whitespace-nowrap ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-100 shadow-xs'
            }`}
          >
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            <span>الرئيسية<span className="hidden sm:inline"> · العودة</span></span>
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-black transition shadow-xs cursor-pointer whitespace-nowrap ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-xs'
            }`}
            title={isDarkMode ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الليلي'}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span className="hidden sm:inline">{isDarkMode ? 'الوضع الفاتح' : 'الوضع الليلي'}</span>
          </button>
        </div>
      </header>

      {/* Main Clean Login Area: ONLY Telegram Login or Email Login */}
      <main className="flex-1 max-w-xl mx-auto w-full px-3.5 sm:px-6 py-4 sm:py-6 md:py-10 flex items-center justify-center">
        <div className="w-full space-y-4">
          {/* Method Switcher Tabs (تسجيل الدخول عبر تليجرام أو البريد الإلكتروني) */}
          <div
            className={`grid grid-cols-2 gap-1.5 sm:gap-2 p-1.5 rounded-2xl border shadow-lg ${
              isDarkMode
                ? 'bg-slate-900/90 border-slate-800'
                : 'bg-white border-slate-200'
            }`}
          >
            <button
              type="button"
              data-preserve-colors={authMode === 'telegram' ? 'true' : undefined}
              onClick={() => {
                setAuthMode('telegram');
                setError('');
              }}
              className={`py-2.5 px-2 sm:px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition cursor-pointer whitespace-nowrap ${
                authMode === 'telegram'
                  ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-lg shadow-sky-600/30'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
              <span className="sm:hidden">عبر تليجرام</span>
              <span className="hidden sm:inline">تسجيل الدخول عبر تليجرام</span>
            </button>

            <button
              type="button"
              data-preserve-colors={authMode === 'email' ? 'true' : undefined}
              onClick={() => {
                setAuthMode('email');
                setError('');
              }}
              className={`py-2.5 px-2 sm:px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition cursor-pointer whitespace-nowrap ${
                authMode === 'email'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/30'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">البريد الإلكتروني</span>
              <span className="hidden sm:inline">تسجيل الدخول عبر البريد الإلكتروني</span>
            </button>
          </div>

          {/* 1. TELEGRAM LOGIN CARD */}
          {authMode === 'telegram' ? (
                <TelegramLoginCard
                  accounts={savedTelegramAccounts}
                  onLogin={handleSavedTelegramLogin}
                  onUseAnotherAccount={() => setIsAddingNewTelegram((prev) => !prev)}
                  isAddingNew={isAddingNewTelegram}
                  isLoading={telegramLoading}
                  errorMessage={error}
                  isDarkMode={isDarkMode}
                  widgetNode={
                    telegramLoading ? (
                      <div className="flex items-center gap-2 py-2 px-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400 text-xs font-black animate-pulse">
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
                    setAuthMode('email');
                    setError('');
                  }}
                />
              ) : (
                /* 2. EMAIL / PASSWORD FORM */
                <div
                  className={`w-full p-5 sm:p-8 rounded-3xl border shadow-2xl relative transition-all ${
                    isDarkMode
                      ? 'bg-slate-900 border-slate-800 shadow-slate-950/50'
                      : 'bg-white border-slate-200 shadow-xl shadow-slate-200/50'
                  }`}
                >
                  {/* Card Header with Brand Logo */}
                  <div className="text-center space-y-3 mb-6">
                    <div className="flex justify-center">
                      <BrandLogo
                        customLogoUrl={systemSettings.logoUrl}
                        size="lg"
                        primaryColor={activeTheme?.primary || '#2563eb'}
                      />
                    </div>
                    <h2 className="text-2xl font-black">
                      {isSignUp ? t.authSignupTitle : t.authLoginTitle}
                    </h2>
                    <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                      {isSignUp ? t.authSignupSub : t.authLoginSub}
                    </p>
                  </div>

                  {/* Form */}
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {isSignUp && (
                      <div>
                        <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-800'}`}>
                          الاسم الكامل:
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-500 absolute top-3.5 right-3.5" />
                          <input
                            type="text"
                            required
                            placeholder="مثال: أحمد عبد الله..."
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className={`w-full pr-10 pl-4 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-1 ${
                              isDarkMode
                                ? 'bg-slate-800/80 border-slate-700 text-white focus:border-blue-500'
                                : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                            }`}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-800'}`}>
                        البريد الإلكتروني:
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 absolute top-3.5 right-3.5" />
                        <input
                          type="email"
                          required
                          placeholder="your.email@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className={`w-full pr-10 pl-4 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-1 ${
                            isDarkMode
                              ? 'bg-slate-800/80 border-slate-700 text-white focus:border-blue-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-800'}`}>
                        كلمة المرور:
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-500 absolute top-3.5 right-3.5" />
                        <input
                          type="password"
                          required
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className={`w-full pr-10 pl-4 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-1 ${
                            isDarkMode
                              ? 'bg-slate-800/80 border-slate-700 text-white focus:border-blue-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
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
                      className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white font-black text-sm shadow-xl transition transform active:scale-95 disabled:opacity-50 cursor-pointer"
                      style={{ backgroundColor: activeTheme?.primary || '#2563eb' }}
                    >
                      <span>{loading ? 'جاري المعالجة...' : isSignUp ? t.authSignupSubmit : t.authLoginSubmit}</span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                  </form>

                  {/* Toggle between Login and Sign Up */}
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800/60 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        authSubmitAttemptRef.current += 1;
                        setLoading(false);
                        setError('');
                        navigateTo(isSignUp ? '/login' : '/signup');
                      }}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-bold transition cursor-pointer"
                    >
                      {isSignUp
                        ? 'لديك حساب بالفعل؟ اضغط هنا لتسجيل الدخول'
                        : 'ليس لديك حساب؟ اضغط هنا لإنشاء حساب جديد'}
                    </button>
                  </div>

                  {/* Quick Telegram Shortcut in Email View */}
                  <div className="mt-5 pt-3 border-t border-slate-200 dark:border-slate-800/60 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('telegram');
                        setError('');
                      }}
                      className="text-xs text-sky-500 dark:text-sky-400 hover:text-sky-300 font-bold transition cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
                    >
                      <Send className="w-3.5 h-3.5 fill-current" />
                      <span>أو التبديل إلى تسجيل الدخول بتليجرام ✈️</span>
                    </button>
                  </div>
                </div>
              )}
        </div>
      </main>

      {/* ================= SOFT BLUE NOTE BANNER (Below Login Form) ================= */}
      <div className="w-full max-w-4xl mx-auto px-3.5 sm:px-6 pb-8">
        <div
          className={`p-3.5 sm:p-4 rounded-2xl border shadow-sm transition-all flex flex-col md:flex-row items-center justify-between gap-3.5 ${
            isDarkMode
              ? 'bg-gradient-to-r from-blue-950/35 via-slate-900 to-sky-950/30 border-blue-500/35 shadow-blue-500/10'
              : 'bg-gradient-to-r from-blue-50 via-white to-sky-50/70 border-blue-200 shadow-blue-100/60'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3 w-full md:w-auto">
            <div
              data-preserve-colors="true"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-500/25"
            >
              <Info className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="text-right flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span
                  data-preserve-colors="true"
                  className={`text-[10px] sm:text-xs font-black px-2 py-0.5 rounded-md border ${
                    isDarkMode
                      ? 'text-blue-300 bg-blue-500/15 border-blue-500/30'
                      : 'text-blue-700 bg-blue-100 border-blue-200'
                  }`}
                >
                  ملحوظة
                </span>
              </div>
              <p className={`text-xs sm:text-sm font-bold mt-1 leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                في حال لم يعمل معك تسجيل الدخول بحساب تيليجرام، يمكنك بكل سهولة إنشاء حساب أو تسجيل الدخول بالبريد الإلكتروني وكلمة المرور.
              </p>
            </div>
          </div>

          <div className="w-full md:w-auto grid grid-cols-2 sm:flex sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <button
              type="button"
              data-preserve-colors="true"
              onClick={() => {
                setAuthMode('email');
                setError('');
                navigateTo('/signup', { scrollTop: true });
              }}
              className="px-2.5 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white font-black text-[11px] sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-md shadow-blue-600/20 transition transform active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>إنشاء حساب</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('email');
                setError('');
                navigateTo('/login', { scrollTop: true });
              }}
              className={`px-2.5 sm:px-4 py-2.5 rounded-xl border font-black text-[11px] sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 transition transform active:scale-95 cursor-pointer whitespace-nowrap ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-blue-500/40 text-blue-300'
                  : 'bg-white hover:bg-blue-50 border-blue-300 text-blue-800'
              }`}
            >
              <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>دخول بالبريد</span>
            </button>
          </div>
        </div>
      </div>

      {/* Redesigned 3-Column Platform Footer */}
      <PlatformFooter
        isDarkMode={isDarkMode}
        systemSettings={systemSettings}
        onSecretTriggerAdmin={onSecretTriggerAdmin}
        onNavigateHome={() => {
          setError('');
          navigateTo('/', { scrollTop: true });
        }}
        onNavigateCourses={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Sleek "Under Development" Modal when backend limits pause login */}
      {showUnderDevModal && (
        <div
          className="fixed inset-0 z-[150] bg-slate-950/90 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setShowUnderDevModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-3xl border p-6 sm:p-8 shadow-2xl text-center relative overflow-hidden ${
              isDarkMode
                ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border-indigo-500/30 text-white shadow-indigo-500/15'
                : 'bg-white border-indigo-200 text-slate-900 shadow-indigo-200/40'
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

            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-indigo-500/20 via-sky-500/20 to-purple-500/20 border border-indigo-400/30 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Wrench className="w-8 h-8 text-indigo-400" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 text-[11px] font-black mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span>تحديث وتحسين مستمر</span>
            </div>

            <h3 className="text-xl sm:text-2xl font-black mb-2">
              عذراً، هذه الميزة حالياً تحت التطوير
            </h3>
            <p className={`text-xs sm:text-sm leading-relaxed mb-6 ${isDarkMode ? 'text-slate-300' : 'text-slate-600 font-medium'}`}>
              نعمل حالياً على تطوير وتحسين هذه الخدمة لتقديم تجربة أسرع وأكثر سلاسة لجميع طلاب منصة أقسام رعد. يمكنك المحاولة مرة أخرى بعد قليل أو الدخول بالبريد الإلكتروني.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowUnderDevModal(false);
                  setAuthMode('email');
                  setError('');
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-indigo-600/25 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>الدخول بالبريد الإلكتروني</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUnderDevModal(false)}
                className={`py-3 px-5 rounded-xl font-black text-xs sm:text-sm border transition cursor-pointer ${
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
