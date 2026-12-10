import { StudentUser } from '../types';
import { savePersistentStudentProfile } from './studentPersistenceFallback';

export const STUDENT_SESSION_KEY = 'raad_student_auth_session';
export const LEGACY_STUDENT_SESSION_KEY = 'raad_student_session';
export const EXPLICIT_LOGOUT_FLAG_KEY = 'raad_student_explicit_logout_v1';

const SESSION_IDB_NAME = 'raad_student_session_db_v1';
const SESSION_IDB_STORE = 'active_session_v1';
const SESSION_IDB_KEY = 'current_student';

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
  } catch {}

  const fullSerialized = JSON.stringify(user);
  try {
    localStorage.setItem(STUDENT_SESSION_KEY, fullSerialized);
  } catch {
    try {
      localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(compactUserForTightLocalStorage(user)));
    } catch {}
  }

  try {
    localStorage.setItem(LEGACY_STUDENT_SESSION_KEY, fullSerialized);
  } catch {
    try {
      localStorage.setItem(
        LEGACY_STUDENT_SESSION_KEY,
        JSON.stringify(compactUserForTightLocalStorage(user))
      );
    } catch {}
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
  try {
    const raw =
      localStorage.getItem(STUDENT_SESSION_KEY) ||
      localStorage.getItem(LEGACY_STUDENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudentUser | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !parsed.id.trim()) {
      return null;
    }
    return parsed;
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
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(EXPLICIT_LOGOUT_FLAG_KEY, '1');
      localStorage.removeItem(STUDENT_SESSION_KEY);
      localStorage.removeItem(LEGACY_STUDENT_SESSION_KEY);
    } catch {}
  }
  void clearSessionFromIdb();
}
