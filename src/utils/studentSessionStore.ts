import { StudentUser } from '../types';
import { savePersistentStudentProfile } from './studentPersistenceFallback';

export const STUDENT_SESSION_KEY = 'raad_student_auth_session';
export const LEGACY_STUDENT_SESSION_KEY = 'raad_student_session';
export const STUDENT_SESSION_MIN_KEY = 'raad_student_session_min_v1';
export const EXPLICIT_LOGOUT_FLAG_KEY = 'raad_student_explicit_logout_v1';
export const SESSION_EXPECTED_FLAG_KEY = 'raad_session_expected_v1';
const PERSISTENT_SESSION_COOKIE = 'raad_active_student_uid_v1';

const SESSION_IDB_NAME = 'raad_student_session_db_v1';
const SESSION_IDB_STORE = 'active_session_v1';
const SESSION_IDB_KEY = 'current_student';

function setPersistentSessionCookie(userId: string): void {
  if (typeof document === 'undefined' || !userId) return;
  try {
    const encoded = encodeURIComponent(userId);
    document.cookie = `${PERSISTENT_SESSION_COOKIE}=${encoded}; Max-Age=15552000; Path=/; SameSite=Lax`;
  } catch {}
}

function clearPersistentSessionCookie(): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${PERSISTENT_SESSION_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  } catch {}
}

export function getPersistentSessionCookieUserId(): string {
  if (typeof document === 'undefined') return '';
  try {
    const prefix = `${PERSISTENT_SESSION_COOKIE}=`;
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length)).trim();
      }
    }
  } catch {}
  return '';
}

function compactUserForTightLocalStorage(user: StudentUser): StudentUser {
  const clone: StudentUser = { ...user };
  if (typeof clone.photoUrl === 'string' && clone.photoUrl.startsWith('data:') && clone.photoUrl.length > 24_000) {
    delete clone.photoUrl;
  }
  if (typeof clone.avatarUrl === 'string' && clone.avatarUrl.startsWith('data:') && clone.avatarUrl.length > 24_000) {
    delete clone.avatarUrl;
  }
  if (Array.isArray(clone.watchedVideoIds) && clone.watchedVideoIds.length > 120) {
    clone.watchedVideoIds = clone.watchedVideoIds.slice(-120);
  }
  return clone;
}

function buildMinimalSyncSessionUser(user: StudentUser): StudentUser {
  const cleanPhoto =
    typeof user.photoUrl === 'string' && !user.photoUrl.startsWith('data:')
      ? user.photoUrl
      : '';
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    password: user.password || '',
    authProvider: user.authProvider,
    telegramId: user.telegramId,
    telegramUsername: user.telegramUsername,
    ...(cleanPhoto ? { photoUrl: cleanPhoto } : {}),
    daysAllowed: user.daysAllowed ?? 0,
    isUnlimited: Boolean(user.isUnlimited),
    isVip: Boolean(user.isVip),
    subscriptionStatus: user.subscriptionStatus || 'unspecified',
    subscriptionStartDate: user.subscriptionStartDate || '',
    subscriptionEndDate: user.subscriptionEndDate || '',
    isCounterPaused: Boolean(user.isCounterPaused),
    pausedRemainingDays: user.pausedRemainingDays ?? 0,
    isIndividuallyBlocked: Boolean(user.isIndividuallyBlocked),
    blockedReason: user.blockedReason,
    blockedCustomMessage: user.blockedCustomMessage,
    isIndividuallyWhitelisted: Boolean(user.isIndividuallyWhitelisted),
    enrolledCourseIds: Array.isArray(user.enrolledCourseIds) ? user.enrolledCourseIds : [],
    watchedVideoIds: Array.isArray(user.watchedVideoIds) ? user.watchedVideoIds.slice(-120) : [],
    ...(user.watchedVideoStates ? { watchedVideoStates: user.watchedVideoStates } : {}),
    totalExamsTaken: user.totalExamsTaken ?? 0,
    averageScore: user.averageScore ?? 0,
    preferredThemeColor: user.preferredThemeColor,
    preferredCustomThemeHex: user.preferredCustomThemeHex,
    preferredBackgroundTheme: user.preferredBackgroundTheme,
    preferredCustomBackgroundHex: user.preferredCustomBackgroundHex,
    preferredBorderRadius: user.preferredBorderRadius,
    preferredDarkMode: user.preferredDarkMode,
    preferencesUpdatedAt: user.preferencesUpdatedAt,
    customRedMessage: user.customRedMessage,
    isRedMessageActive: user.isRedMessageActive,
    certificateIssued: user.certificateIssued,
    hasCustomDisplayName: user.hasCustomDisplayName,
    ...(user.examCountdownDate ? { examCountdownDate: user.examCountdownDate } : {}),
    ...(user.examCountdownStartDate ? { examCountdownStartDate: user.examCountdownStartDate } : {}),
    readNotificationIds: Array.isArray(user.readNotificationIds)
      ? user.readNotificationIds.slice(-200)
      : [],
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function openSessionDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(SESSION_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(SESSION_IDB_STORE)) {
            db.createObjectStore(SESSION_IDB_STORE);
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

async function writeSessionToIdb(user: StudentUser): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SESSION_IDB_STORE, 'readwrite');
      const store = tx.objectStore(SESSION_IDB_STORE);
      store.put({ user, savedAt: Date.now() }, SESSION_IDB_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve();
    }
  });
}

async function readSessionFromIdb(): Promise<StudentUser | null> {
  const db = await openSessionDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(SESSION_IDB_STORE, 'readonly');
      const store = tx.objectStore(SESSION_IDB_STORE);
      const req = store.get(SESSION_IDB_KEY);
      req.onsuccess = () => {
        try {
          db.close();
        } catch {}
        const rec = req.result as { user?: StudentUser } | undefined;
        resolve(rec?.user && rec.user.id ? rec.user : null);
      };
      req.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(null);
    }
  });
}

async function clearSessionFromIdb(): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SESSION_IDB_STORE, 'readwrite');
      const store = tx.objectStore(SESSION_IDB_STORE);
      store.delete(SESSION_IDB_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {}
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve();
    }
  });
}

export function writeSessionToLocalStorageSafe(user: StudentUser): void {
  if (typeof window === 'undefined' || !user?.id) return;
  try {
    localStorage.removeItem(EXPLICIT_LOGOUT_FLAG_KEY);
    localStorage.setItem(SESSION_EXPECTED_FLAG_KEY, '1');
  } catch {}
  setPersistentSessionCookie(user.id);

  const minimalSerialized = JSON.stringify(buildMinimalSyncSessionUser(user));
  try {
    localStorage.setItem(STUDENT_SESSION_MIN_KEY, minimalSerialized);
  } catch {
    try {
      localStorage.removeItem('raad_cached_admin_students');
      localStorage.setItem(STUDENT_SESSION_MIN_KEY, minimalSerialized);
    } catch {}
  }

  const fullSerialized = JSON.stringify(user);
  const compactSerialized = JSON.stringify(compactUserForTightLocalStorage(user));
  try {
    localStorage.setItem(STUDENT_SESSION_KEY, fullSerialized);
  } catch {
    try {
      localStorage.setItem(STUDENT_SESSION_KEY, compactSerialized);
    } catch {
      try {
        localStorage.setItem(STUDENT_SESSION_KEY, minimalSerialized);
      } catch {}
    }
  }

  try {
    localStorage.setItem(LEGACY_STUDENT_SESSION_KEY, fullSerialized);
  } catch {
    try {
      localStorage.setItem(LEGACY_STUDENT_SESSION_KEY, compactSerialized);
    } catch {
      try {
        localStorage.setItem(LEGACY_STUDENT_SESSION_KEY, minimalSerialized);
      } catch {}
    }
  }
}

export function saveStudentSessionDurable(
  user: StudentUser,
  options: { syncProfileBackup?: boolean } = {}
): void {
  if (!user || !user.id || user.isDeleted) return;
  writeSessionToLocalStorageSafe(user);
  if (options.syncProfileBackup !== false) {
    savePersistentStudentProfile(user);
  }
  void writeSessionToIdb(user);
}

export function readStudentSessionSync(): StudentUser | null {
  if (typeof window === 'undefined') return null;
  if (wasExplicitLogoutPerformed()) return null;
  try {
    const candidates = [
      localStorage.getItem(STUDENT_SESSION_KEY),
      localStorage.getItem(LEGACY_STUDENT_SESSION_KEY),
      localStorage.getItem(STUDENT_SESSION_MIN_KEY),
    ];
    for (const raw of candidates) {
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as StudentUser | null;
        if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string' && parsed.id.trim()) {
          return parsed;
        }
      } catch {}
    }
    return null;
  } catch {
    return null;
  }
}

export function wasExplicitLogoutPerformed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(EXPLICIT_LOGOUT_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function hasExpectedActiveSession(): boolean {
  if (typeof window === 'undefined' || wasExplicitLogoutPerformed()) return false;
  try {
    if (localStorage.getItem(SESSION_EXPECTED_FLAG_KEY) === '1') return true;
  } catch {}
  return Boolean(getPersistentSessionCookieUserId());
}

export async function restoreStudentSessionFromIdb(): Promise<StudentUser | null> {
  if (typeof window === 'undefined') return null;
  if (wasExplicitLogoutPerformed()) return null;
  const fromIdb = await readSessionFromIdb();
  if (fromIdb && fromIdb.id && !fromIdb.isDeleted) {
    writeSessionToLocalStorageSafe(fromIdb);
    return fromIdb;
  }
  return null;
}

/**
 * Clears ONLY the active authentication session on manual logout,
 * preserving all student folders, pen annotations, exam history, progress,
 * theme settings, custom avatar, and persistent profile backups for future logins.
 */
export function clearStudentActiveSessionOnly(): void {
  clearPersistentSessionCookie();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(EXPLICIT_LOGOUT_FLAG_KEY, '1');
      localStorage.removeItem(SESSION_EXPECTED_FLAG_KEY);
      localStorage.removeItem(STUDENT_SESSION_KEY);
      localStorage.removeItem(LEGACY_STUDENT_SESSION_KEY);
      localStorage.removeItem(STUDENT_SESSION_MIN_KEY);
      localStorage.removeItem('raad_saved_telegram_accounts');
    } catch {}
  }
  void clearSessionFromIdb();
}

export async function clearStudentActiveSessionOnlyAsync(): Promise<void> {
  clearPersistentSessionCookie();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(EXPLICIT_LOGOUT_FLAG_KEY, '1');
      localStorage.removeItem(SESSION_EXPECTED_FLAG_KEY);
      localStorage.removeItem(STUDENT_SESSION_KEY);
      localStorage.removeItem(LEGACY_STUDENT_SESSION_KEY);
      localStorage.removeItem(STUDENT_SESSION_MIN_KEY);
      localStorage.removeItem('raad_saved_telegram_accounts');
    } catch {}
  }
  await clearSessionFromIdb();
}
