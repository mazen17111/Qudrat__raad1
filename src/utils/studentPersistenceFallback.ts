import { StudentUser, StudyBookmarkEntry } from '../types';
import { mergeStudyBookmarks } from './studyProgressBookmark';

export type StudentAuthMethod = 'telegram' | 'google' | 'email';

export const PERSISTENT_STORAGE_PREFIX = 'raad_persist_';
const PERSISTENT_ENROLLMENTS_KEY = 'raad_persist_enrollments_v1';
const PERSISTENT_ACCOUNTS_KEY = 'raad_persist_accounts_v1';
const PERSISTENT_ADMIN_STUDENTS_KEY = 'raad_persist_admin_students_v1';
const PERSISTENT_STUDENTS_COUNT_KEY = 'raad_persist_students_count_v1';
const ADMIN_STUDENTS_CACHE_KEY = 'raad_cached_admin_students';
const ADMIN_STUDENTS_PINNED_KEY = 'raad_admin_students_pinned_v1';
export const ADMIN_STUDENTS_DIRECTORY_LOADED_KEY = 'raad_admin_students_dir_loaded_v1';
export const STUDENTS_DIRECTORY_UPDATED_EVENT = 'raad-students-directory-updated';
const STUDENTS_BROADCAST_CHANNEL = 'raad_students_sync_v1';

export function isAdminStudentsDirectoryLoaded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(ADMIN_STUDENTS_DIRECTORY_LOADED_KEY) === 'true') {
      return true;
    }
    const dir = readAdminDirectoryListRaw(ADMIN_STUDENTS_CACHE_KEY);
    const persist = readAdminDirectoryListRaw(PERSISTENT_ADMIN_STUDENTS_KEY);
    return Math.max(dir.length, persist.length) > 1;
  } catch {
    return false;
  }
}

export function markAdminStudentsDirectoryLoaded(loaded = true): void {
  if (typeof window === 'undefined') return;
  try {
    if (loaded) {
      localStorage.setItem(ADMIN_STUDENTS_DIRECTORY_LOADED_KEY, 'true');
    } else {
      localStorage.removeItem(ADMIN_STUDENTS_DIRECTORY_LOADED_KEY);
    }
  } catch {}
}

function compactStudentForStorage(st: StudentUser, ultraSlim = false): StudentUser {
  const clone: StudentUser = { ...st };
  const maxDataUrlLen = ultraSlim ? 24_000 : 80_000;
  if (typeof clone.photoUrl === 'string' && clone.photoUrl.startsWith('data:') && clone.photoUrl.length > maxDataUrlLen) {
    delete clone.photoUrl;
  }
  if (typeof clone.avatarUrl === 'string' && clone.avatarUrl.startsWith('data:') && clone.avatarUrl.length > maxDataUrlLen) {
    delete clone.avatarUrl;
  }
  if (ultraSlim && Array.isArray(clone.watchedVideoIds) && clone.watchedVideoIds.length > 40) {
    clone.watchedVideoIds = clone.watchedVideoIds.slice(-40);
  }
  return clone;
}

function compactStudentForDirectoryStorage(st: StudentUser, stripAllDataImages = false): StudentUser {
  const clone: StudentUser = { ...st };
  const maxDataUrlLen = stripAllDataImages ? 0 : 12_000;
  if (typeof clone.photoUrl === 'string' && clone.photoUrl.startsWith('data:') && clone.photoUrl.length > maxDataUrlLen) {
    delete clone.photoUrl;
  }
  if (typeof clone.avatarUrl === 'string' && clone.avatarUrl.startsWith('data:') && clone.avatarUrl.length > maxDataUrlLen) {
    delete clone.avatarUrl;
  }
  if (typeof clone.telegramPhotoUrl === 'string' && clone.telegramPhotoUrl.startsWith('data:') && clone.telegramPhotoUrl.length > maxDataUrlLen) {
    delete clone.telegramPhotoUrl;
  }
  if (clone.certificateIssued && typeof clone.certificateIssued.logoUrl === 'string' && clone.certificateIssued.logoUrl.startsWith('data:')) {
    clone.certificateIssued = { ...clone.certificateIssued, logoUrl: '' };
  }
  if (Array.isArray(clone.watchedVideoIds) && clone.watchedVideoIds.length > 20) {
    clone.watchedVideoIds = clone.watchedVideoIds.slice(-20);
  }
  if (Array.isArray(clone.passedLessonIds) && clone.passedLessonIds.length > 30) {
    clone.passedLessonIds = clone.passedLessonIds.slice(-30);
  }
  if (Array.isArray(clone.unlockedLessonIds) && clone.unlockedLessonIds.length > 30) {
    clone.unlockedLessonIds = clone.unlockedLessonIds.slice(-30);
  }
  return clone;
}

const PERSIST_IDB_NAME = 'raad_persistent_fallback_db_v1';
const ADMIN_DIR_IDB_STORE = 'admin_directory_v1';
const ENROLLMENTS_IDB_STORE = 'enrollments_v1';

function openPersistentFallbackDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(PERSIST_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(ADMIN_DIR_IDB_STORE)) {
            db.createObjectStore(ADMIN_DIR_IDB_STORE);
          }
          if (!db.objectStoreNames.contains(ENROLLMENTS_IDB_STORE)) {
            db.createObjectStore(ENROLLMENTS_IDB_STORE);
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

export async function saveAdminStudentsDirectoryIdb(students: StudentUser[]): Promise<void> {
  if (!Array.isArray(students)) return;
  const db = await openPersistentFallbackDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ADMIN_DIR_IDB_STORE, 'readwrite');
      const store = tx.objectStore(ADMIN_DIR_IDB_STORE);
      store.put({ students, savedAt: Date.now() }, 'all_students');
      tx.oncomplete = () => {
        try { db.close(); } catch {}
        resolve();
      };
      tx.onerror = () => {
        try { db.close(); } catch {}
        resolve();
      };
    } catch {
      try { db.close(); } catch {}
      resolve();
    }
  });
}

export async function loadAdminStudentsDirectoryIdb(): Promise<StudentUser[]> {
  const db = await openPersistentFallbackDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ADMIN_DIR_IDB_STORE, 'readonly');
      const store = tx.objectStore(ADMIN_DIR_IDB_STORE);
      const req = store.get('all_students');
      req.onsuccess = () => {
        try { db.close(); } catch {}
        const rec = req.result as { students?: StudentUser[] } | undefined;
        resolve(Array.isArray(rec?.students) ? dedupeAndSortStudents(rec.students) : []);
      };
      req.onerror = () => {
        try { db.close(); } catch {}
        resolve([]);
      };
    } catch {
      try { db.close(); } catch {}
      resolve([]);
    }
  });
}

async function writeEnrollmentsToIdb(keys: string[], courseIds: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openPersistentFallbackDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ENROLLMENTS_IDB_STORE, 'readwrite');
      const store = tx.objectStore(ENROLLMENTS_IDB_STORE);
      const now = Date.now();
      for (const k of keys) {
        if (courseIds.length === 0) {
          store.delete(k);
        } else {
          store.put({ courseIds, updatedAt: now }, k);
        }
      }
      tx.oncomplete = () => {
        try { db.close(); } catch {}
        resolve();
      };
      tx.onerror = () => {
        try { db.close(); } catch {}
        resolve();
      };
    } catch {
      try { db.close(); } catch {}
      resolve();
    }
  });
}

export async function loadAccountEnrolledCoursesFromIdb(
  identity: StudentIdentityKeysInput
): Promise<string[]> {
  const keys = buildIdentityKeys(identity);
  if (keys.length === 0) return [];
  const db = await openPersistentFallbackDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ENROLLMENTS_IDB_STORE, 'readonly');
      const store = tx.objectStore(ENROLLMENTS_IDB_STORE);
      const merged = new Set<string>();
      let pending = keys.length;
      keys.forEach((k) => {
        const req = store.get(k);
        req.onsuccess = () => {
          const rec = req.result as EnrollmentRecord | undefined;
          if (rec && Array.isArray(rec.courseIds)) {
            rec.courseIds.forEach((cid) => {
              if (typeof cid === 'string' && cid.trim()) merged.add(cid.trim());
            });
          }
          pending -= 1;
          if (pending === 0) {
            try { db.close(); } catch {}
            resolve(Array.from(merged));
          }
        };
        req.onerror = () => {
          pending -= 1;
          if (pending === 0) {
            try { db.close(); } catch {}
            resolve(Array.from(merged));
          }
        };
      });
    } catch {
      try { db.close(); } catch {}
      resolve([]);
    }
  });
}

export function markAdminStudentsPinned(count: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      ADMIN_STUDENTS_PINNED_KEY,
      JSON.stringify({ count: Math.max(0, Math.floor(count)), pinnedAt: Date.now() })
    );
  } catch {}
}

export function getAdminStudentsPinnedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(ADMIN_STUDENTS_PINNED_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Number(parsed?.pinnedAt) || 0;
  } catch {
    return 0;
  }
}

export function getAdminStudentsPinnedCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(ADMIN_STUDENTS_PINNED_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    const n = Number(parsed?.count);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function persistStudentsCountFloor(count: number, forceExact = false): number {
  const cleanCount = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
  if (typeof window === 'undefined') return cleanCount;
  try {
    const prevRaw = Number(localStorage.getItem(PERSISTENT_STUDENTS_COUNT_KEY) || '0');
    const prevCount = Number.isFinite(prevRaw) && prevRaw > 0 ? Math.floor(prevRaw) : 0;
    const nextCount = forceExact ? cleanCount : Math.max(prevCount, cleanCount);
    localStorage.setItem(PERSISTENT_STUDENTS_COUNT_KEY, String(nextCount));
    if (forceExact || nextCount > 0) {
      const prevPinned = getAdminStudentsPinnedCount();
      markAdminStudentsPinned(forceExact ? cleanCount : Math.max(prevPinned, nextCount));
    }
    return nextCount;
  } catch {
    return cleanCount;
  }
}

interface EnrollmentRecord {
  courseIds: string[];
  updatedAt: number;
}

export interface StudentIdentityKeysInput {
  id?: string | null;
  email?: string | null;
  googleUid?: string | null;
  telegramId?: string | number | null;
}

/**
 * Classifies a student's actual sign-in method ('telegram' | 'google' | 'email')
 * with full support for legacy profiles that lack an explicit authProvider field.
 */
export function getStudentAuthMethod(st: Partial<StudentUser> | null | undefined): StudentAuthMethod {
  if (!st) return 'email';

  const provider = String((st as any).authProvider || '').toLowerCase().trim();
  if (provider === 'telegram') return 'telegram';
  if (provider === 'google') return 'google';

  const emailLower = String(st.email || '').toLowerCase().trim();
  const idStr = String(st.id || '').trim();
  const passStr = String(st.password || '').trim();

  if (
    Boolean(st.telegramId) ||
    Boolean(st.telegramUsername) ||
    Boolean((st as any).telegramChatId) ||
    idStr.startsWith('tg_') ||
    passStr.startsWith('auto_tg_') ||
    passStr.startsWith('tg_') ||
    emailLower.endsWith('@telegram.user') ||
    emailLower.endsWith('@telegram.raad') ||
    /^tg_.*@raad\.platform$/.test(emailLower)
  ) {
    return 'telegram';
  }

  if (Boolean(st.googleUid)) {
    return 'google';
  }

  return 'email';
}

function readJsonRecord<T>(storageKey: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
  } catch {}
  return {};
}

function writeJsonRecord<T>(storageKey: string, map: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // First strip oversized inline base64 images if writing student records so enrollments/profiles fit cleanly
    try {
      const compactedEntries = Object.entries(map).map(([k, val]) => {
        if (val && typeof val === 'object' && ('id' in val || 'photoUrl' in val || 'avatarUrl' in val)) {
          return [k, compactStudentForStorage(val as unknown as StudentUser, true) as unknown as T];
        }
        return [k, val];
      });
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(compactedEntries)));
      return;
    } catch {}
    // Fallback: keep most recent entries if quota remains tight
    try {
      const entries = Object.entries(map);
      if (entries.length > 40) {
        const trimmed = Object.fromEntries(entries.slice(-40));
        localStorage.setItem(storageKey, JSON.stringify(trimmed));
      }
    } catch {}
  }
}

const STANDALONE_ENROLL_PREFIX = 'raad_enroll_ids_v1:';

function buildIdentityKeys(input: StudentIdentityKeysInput | null | undefined): string[] {
  if (!input) return [];
  const keys: string[] = [];

  const uid = typeof input.id === 'string' ? input.id.trim() : '';
  if (uid) keys.push(`uid:${uid}`);

  const googleUid = typeof input.googleUid === 'string' ? input.googleUid.trim() : '';
  if (googleUid) keys.push(`google:${googleUid}`);

  const tgId =
    input.telegramId !== undefined && input.telegramId !== null
      ? String(input.telegramId).trim()
      : '';
  if (tgId) keys.push(`tg:${tgId}`);

  const cleanEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (cleanEmail) keys.push(`email:${cleanEmail}`);

  return Array.from(new Set(keys));
}

function normalizeStringIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const clean = new Set<string>();
  for (const item of ids) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) clean.add(trimmed);
    }
  }
  return Array.from(clean);
}

function normalizeWatchedStatesMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = String(k || '').trim();
    if (!id) continue;
    if (typeof v === 'boolean') {
      result[id] = v;
    }
  }
  return result;
}

/**
 * Merges watched video IDs and explicit `{ [videoId]: true | false }` watch states.
 * Explicit `false` entries ALWAYS exclude that videoId from watchedVideoIds, preventing
 * old backups or arrays from resurrecting unwatched videos.
 */
export function mergeWatchedVideoStatesAndIds(params: {
  primaryIds?: unknown;
  primaryStates?: unknown;
  secondaryIds?: unknown;
  secondaryStates?: unknown;
  preferPrimary?: boolean;
}): { watchedVideoStates: Record<string, boolean>; watchedVideoIds: string[] } {
  const preferPrimary = params.preferPrimary !== false;
  const pIds = normalizeStringIds(params.primaryIds);
  const sIds = normalizeStringIds(params.secondaryIds);
  const pStates = normalizeWatchedStatesMap(params.primaryStates);
  const sStates = normalizeWatchedStatesMap(params.secondaryStates);

  const mergedStates: Record<string, boolean> = preferPrimary
    ? { ...sStates, ...pStates }
    : { ...pStates, ...sStates };

  const idSet = new Set<string>([...sIds, ...pIds]);
  for (const [vid, state] of Object.entries(mergedStates)) {
    if (state === true) {
      idSet.add(vid);
    } else if (state === false) {
      idSet.delete(vid);
    }
  }

  for (const vid of idSet) {
    if (mergedStates[vid] !== true) {
      mergedStates[vid] = true;
    }
  }

  return {
    watchedVideoStates: mergedStates,
    watchedVideoIds: Array.from(idSet),
  };
}

function normalizeCourseIds(ids: unknown): string[] {
  return normalizeStringIds(ids);
}

function parseTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

/**
 * Replaces and persists the exact course enrollment list for a specific student account
 * across all stable identifiers (uid, googleUid, telegramId, normalized email).
 */
export function saveAccountEnrolledCourses(
  identity: StudentIdentityKeysInput,
  courseIds: string[]
): string[] {
  const normalized = normalizeCourseIds(courseIds);
  const keys = buildIdentityKeys(identity);
  if (keys.length === 0) return normalized;

  const store = readJsonRecord<EnrollmentRecord>(PERSISTENT_ENROLLMENTS_KEY);
  const now = Date.now();
  for (const key of keys) {
    store[key] = { courseIds: normalized, updatedAt: now };
    if (typeof window !== 'undefined') {
      if (normalized.length > 0) {
        const payload = JSON.stringify(normalized);
        try {
          localStorage.setItem(`${STANDALONE_ENROLL_PREFIX}${key}`, payload);
        } catch {
          // Reclaim redundant duplicate admin cache if localStorage is saturated so enrollments ALWAYS save
          try {
            localStorage.removeItem(ADMIN_STUDENTS_CACHE_KEY);
            localStorage.setItem(`${STANDALONE_ENROLL_PREFIX}${key}`, payload);
          } catch {}
        }
      } else {
        try {
          localStorage.removeItem(`${STANDALONE_ENROLL_PREFIX}${key}`);
        } catch {}
      }
    }
  }
  writeJsonRecord(PERSISTENT_ENROLLMENTS_KEY, store);
  void writeEnrollmentsToIdb(keys, normalized);

  // Also keep the persistent profile backup synchronized for this exact account
  const accounts = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  let accountsUpdated = false;
  for (const key of keys) {
    if (accounts[key]) {
      accounts[key] = compactStudentForStorage({ ...accounts[key], enrolledCourseIds: normalized }, true);
      accountsUpdated = true;
    }
  }
  if (accountsUpdated) {
    writeJsonRecord(PERSISTENT_ACCOUNTS_KEY, accounts);
  }

  return normalized;
}

/**
 * Adds a newly activated course to the student's persistent per-account store (returns merged list).
 */
export function addAccountEnrolledCourse(
  identity: StudentIdentityKeysInput & { enrolledCourseIds?: string[] },
  courseId: string
): string[] {
  const existing = getAccountEnrolledCourses(identity);
  const combined = normalizeCourseIds([
    ...normalizeCourseIds(identity.enrolledCourseIds),
    ...existing,
    courseId,
  ]);
  return saveAccountEnrolledCourses(identity, combined);
}

/**
 * Retrieves all persisted activated course IDs strictly matching this student account's identifiers.
 */
export function getAccountEnrolledCourses(identity: StudentIdentityKeysInput): string[] {
  const keys = buildIdentityKeys(identity);
  if (keys.length === 0) return [];

  const store = readJsonRecord<EnrollmentRecord>(PERSISTENT_ENROLLMENTS_KEY);
  const merged = new Set<string>();
  for (const key of keys) {
    const rec = store[key];
    if (rec && Array.isArray(rec.courseIds)) {
      rec.courseIds.forEach((cid) => {
        if (typeof cid === 'string' && cid.trim()) {
          merged.add(cid.trim());
        }
      });
    }
    if (typeof window !== 'undefined') {
      try {
        const rawStandalone = localStorage.getItem(`${STANDALONE_ENROLL_PREFIX}${key}`);
        if (rawStandalone) {
          const parsedStandalone = JSON.parse(rawStandalone);
          if (Array.isArray(parsedStandalone)) {
            parsedStandalone.forEach((cid) => {
              if (typeof cid === 'string' && cid.trim()) {
                merged.add(cid.trim());
              }
            });
          }
        }
      } catch {}
    }
  }

  // Also check persistent student backup for any enrollments stored directly on that account's backup
  const accounts = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  for (const key of keys) {
    const acc = accounts[key];
    if (acc && Array.isArray(acc.enrolledCourseIds)) {
      acc.enrolledCourseIds.forEach((cid) => {
        if (typeof cid === 'string' && cid.trim()) {
          merged.add(cid.trim());
        }
      });
    }
  }

  return Array.from(merged);
}

/**
 * Merges a StudentUser's remote/incoming data with their locally persisted account backup
 * (enrollments, watched videos, passed/unlocked lessons, exam stats, custom avatar/name, preferences),
 * guaranteeing zero data loss across browser restarts, offline periods, and manual logout/re-login.
 */
export function mergeUserWithPersistentProfile(user: StudentUser): StudentUser {
  const localIds = getAccountEnrolledCourses(user);
  const remoteIds = normalizeCourseIds(user.enrolledCourseIds);

  // Respect explicit admin enrollment edits (including course removals) when newer than local enrollment cache
  const adminEnrolledMs = parseTimestampMs(user.adminEnrolledUpdatedAt);
  let maxLocalEnrollMs = 0;
  if (adminEnrolledMs > 0) {
    const store = readJsonRecord<EnrollmentRecord>(PERSISTENT_ENROLLMENTS_KEY);
    for (const k of buildIdentityKeys(user)) {
      const rec = store[k];
      if (rec && typeof rec.updatedAt === 'number' && rec.updatedAt > maxLocalEnrollMs) {
        maxLocalEnrollMs = rec.updatedAt;
      }
    }
  }
  const adminOverrideEnrollments = adminEnrolledMs > 0 && adminEnrolledMs >= maxLocalEnrollMs;
  const combinedCourses = adminOverrideEnrollments
    ? remoteIds
    : normalizeCourseIds([...remoteIds, ...localIds]);

  if (adminOverrideEnrollments || combinedCourses.length > 0) {
    saveAccountEnrolledCourses(user, combinedCourses);
  }

  const backup = findPersistentProfileRawOnly(user);
  if (!backup) {
    if (
      combinedCourses.length === remoteIds.length &&
      combinedCourses.every((id, idx) => id === remoteIds[idx])
    ) {
      return user;
    }
    return {
      ...user,
      enrolledCourseIds: combinedCourses,
    };
  }

  const remoteUpdatedMs = parseTimestampMs((user as any).updatedAt);
  const localUpdatedMs = parseTimestampMs((backup as any).updatedAt);
  const localIsNewer = localUpdatedMs > remoteUpdatedMs;

  const { watchedVideoStates: mergedWatchedStates, watchedVideoIds: combinedWatched } =
    mergeWatchedVideoStatesAndIds({
      primaryIds: user.watchedVideoIds,
      primaryStates: user.watchedVideoStates,
      secondaryIds: backup.watchedVideoIds,
      secondaryStates: backup.watchedVideoStates,
      preferPrimary: !localIsNewer,
    });
  const combinedPassed = normalizeStringIds([
    ...normalizeStringIds(user.passedLessonIds),
    ...normalizeStringIds(backup.passedLessonIds),
  ]);
  const combinedUnlocked = normalizeStringIds([
    ...normalizeStringIds(user.unlockedLessonIds),
    ...normalizeStringIds(backup.unlockedLessonIds),
  ]);
  const combinedReadNotifications = normalizeStringIds([
    ...normalizeStringIds(user.readNotificationIds),
    ...normalizeStringIds(backup.readNotificationIds),
  ]).slice(-200);

  const remoteExams = typeof user.totalExamsTaken === 'number' ? user.totalExamsTaken : 0;
  const localExams = typeof backup.totalExamsTaken === 'number' ? backup.totalExamsTaken : 0;
  const mergedExams = Math.max(remoteExams, localExams);
  const mergedAvg =
    localExams > remoteExams
      ? backup.averageScore ?? user.averageScore ?? 0
      : user.averageScore ?? backup.averageScore ?? 0;

  const rawRemotePhoto =
    typeof user.photoUrl === 'string'
      ? user.photoUrl
      : typeof user.avatarUrl === 'string'
      ? user.avatarUrl
      : '';
  const rawLocalPhoto =
    typeof backup.photoUrl === 'string'
      ? backup.photoUrl
      : typeof backup.avatarUrl === 'string'
      ? backup.avatarUrl
      : '';
  const remotePhoto = rawRemotePhoto.trim();
  const localPhoto = rawLocalPhoto.trim();
  const mergedPhoto = localIsNewer ? localPhoto : remotePhoto || localPhoto;

  const shouldUseLocalName = Boolean(
    backup.hasCustomDisplayName &&
      typeof backup.name === 'string' &&
      backup.name.trim() &&
      (!user.hasCustomDisplayName || localIsNewer)
  );

  const remotePrefMs = Math.max(
    parseTimestampMs((user as any).preferencesUpdatedAt),
    remoteUpdatedMs
  );
  const localPrefMs = Math.max(
    parseTimestampMs((backup as any).preferencesUpdatedAt),
    localUpdatedMs
  );
  const localPrefsNewer = localPrefMs > remotePrefMs;

  const pickPref = <T,>(
    localVal: T | undefined,
    remoteVal: T | undefined,
    isMeaningful?: (v: T | undefined) => boolean
  ): T | undefined => {
    const hasLocal = isMeaningful ? isMeaningful(localVal) : localVal !== undefined && localVal !== '';
    const hasRemote = isMeaningful ? isMeaningful(remoteVal) : remoteVal !== undefined && remoteVal !== '';
    if (localPrefsNewer) {
      return hasLocal ? localVal : hasRemote ? remoteVal : localVal ?? remoteVal;
    }
    return hasRemote ? remoteVal : hasLocal ? localVal : remoteVal ?? localVal;
  };

  const mergedThemeColor = pickPref(
    backup.preferredThemeColor,
    user.preferredThemeColor,
    (v) => Boolean(v && v !== 'default')
  ) || (localPrefsNewer ? backup.preferredThemeColor : user.preferredThemeColor) || user.preferredThemeColor || backup.preferredThemeColor;

  const mergedCustomThemeHex = pickPref(backup.preferredCustomThemeHex, user.preferredCustomThemeHex);
  const mergedBackgroundTheme = pickPref(
    backup.preferredBackgroundTheme,
    user.preferredBackgroundTheme,
    (v) => Boolean(v && v !== 'default' && v !== 'natural')
  ) || (localPrefsNewer ? backup.preferredBackgroundTheme : user.preferredBackgroundTheme) || user.preferredBackgroundTheme || backup.preferredBackgroundTheme;
  const mergedCustomBgHex = pickPref(backup.preferredCustomBackgroundHex, user.preferredCustomBackgroundHex);
  const mergedBorderRadius = pickPref(backup.preferredBorderRadius, user.preferredBorderRadius);
  const mergedDarkMode =
    localPrefsNewer && typeof backup.preferredDarkMode === 'boolean'
      ? backup.preferredDarkMode
      : typeof user.preferredDarkMode === 'boolean'
      ? user.preferredDarkMode
      : typeof backup.preferredDarkMode === 'boolean'
      ? backup.preferredDarkMode
      : undefined;
  const mergedAttachmentsPlacement = pickPref(
    backup.preferredAttachmentsPlacement,
    user.preferredAttachmentsPlacement,
    (v) => v === 'inside_button' || v === 'below_video'
  );
  const mergedExamSystemThemes =
    localPrefsNewer && backup.preferredExamSystemThemes
      ? { ...(user.preferredExamSystemThemes || {}), ...backup.preferredExamSystemThemes }
      : user.preferredExamSystemThemes || backup.preferredExamSystemThemes
      ? { ...(backup.preferredExamSystemThemes || {}), ...(user.preferredExamSystemThemes || {}) }
      : undefined;
  const mergedStudyBookmarks: Record<string, StudyBookmarkEntry> = mergeStudyBookmarks(
    backup.lastStudyBookmarks,
    user.lastStudyBookmarks
  );
  const mergedPrefsUpdatedAt =
    localPrefsNewer && backup.preferencesUpdatedAt
      ? backup.preferencesUpdatedAt
      : user.preferencesUpdatedAt || backup.preferencesUpdatedAt;

  const mergedResult: StudentUser = {
    ...user,
    enrolledCourseIds: combinedCourses,
    watchedVideoIds: combinedWatched,
    watchedVideoStates: mergedWatchedStates,
    passedLessonIds: combinedPassed,
    unlockedLessonIds: combinedUnlocked,
    ...(combinedReadNotifications.length > 0 ? { readNotificationIds: combinedReadNotifications } : {}),
    totalExamsTaken: mergedExams,
    averageScore: mergedAvg,
    ...(mergedPhoto ? { photoUrl: mergedPhoto, avatarUrl: mergedPhoto } : {}),
    ...(user.telegramPhotoUrl || backup.telegramPhotoUrl
      ? { telegramPhotoUrl: user.telegramPhotoUrl || backup.telegramPhotoUrl }
      : {}),
    ...(shouldUseLocalName
      ? { name: backup.name, hasCustomDisplayName: true }
      : {}),
    ...(() => {
      const hasExplicitRemoteClear = user.examCountdownDate === '';
      const hasExplicitLocalClear = backup.examCountdownDate === '';
      const remoteDate = typeof user.examCountdownDate === 'string' && user.examCountdownDate.trim() ? user.examCountdownDate.trim() : '';
      const localDate = typeof backup.examCountdownDate === 'string' && backup.examCountdownDate.trim() ? backup.examCountdownDate.trim() : '';
      const remoteStart = typeof user.examCountdownStartDate === 'string' && user.examCountdownStartDate.trim() ? user.examCountdownStartDate.trim() : '';
      const localStart = typeof backup.examCountdownStartDate === 'string' && backup.examCountdownStartDate.trim() ? backup.examCountdownStartDate.trim() : '';
      const resolvedDate = localPrefsNewer
        ? (hasExplicitLocalClear ? '' : localDate || (hasExplicitRemoteClear ? '' : remoteDate))
        : (hasExplicitRemoteClear ? '' : remoteDate || (hasExplicitLocalClear ? '' : localDate));
      const resolvedStart = resolvedDate
        ? (localPrefsNewer ? localStart || remoteStart : remoteStart || localStart)
        : '';
      return {
        ...(resolvedDate ? { examCountdownDate: resolvedDate } : hasExplicitRemoteClear || hasExplicitLocalClear ? { examCountdownDate: '' } : {}),
        ...(resolvedStart ? { examCountdownStartDate: resolvedStart } : resolvedDate === '' && (hasExplicitRemoteClear || hasExplicitLocalClear) ? { examCountdownStartDate: '' } : {}),
      };
    })(),
    ...(mergedThemeColor ? { preferredThemeColor: mergedThemeColor } : {}),
    ...(mergedCustomThemeHex ? { preferredCustomThemeHex: mergedCustomThemeHex } : {}),
    ...(mergedBackgroundTheme ? { preferredBackgroundTheme: mergedBackgroundTheme } : {}),
    ...(mergedCustomBgHex ? { preferredCustomBackgroundHex: mergedCustomBgHex } : {}),
    ...(mergedBorderRadius ? { preferredBorderRadius: mergedBorderRadius } : {}),
    ...(typeof mergedDarkMode === 'boolean' ? { preferredDarkMode: mergedDarkMode } : {}),
    ...(mergedAttachmentsPlacement ? { preferredAttachmentsPlacement: mergedAttachmentsPlacement } : {}),
    ...(mergedExamSystemThemes && Object.keys(mergedExamSystemThemes).length > 0
      ? { preferredExamSystemThemes: mergedExamSystemThemes }
      : {}),
    ...(Object.keys(mergedStudyBookmarks).length > 0 ? { lastStudyBookmarks: mergedStudyBookmarks } : {}),
    ...(mergedPrefsUpdatedAt ? { preferencesUpdatedAt: mergedPrefsUpdatedAt } : {}),
  };
  if (mergedResult.isIndividuallyBlocked === false) {
    delete mergedResult.blockedReason;
    delete mergedResult.blockedAt;
  }
  return mergedResult;
}

export function mergeUserWithPersistentEnrollments(user: StudentUser): StudentUser {
  return mergeUserWithPersistentProfile(user);
}

function dedupeAndSortStudents(list: StudentUser[]): StudentUser[] {
  const byId = new Map<string, StudentUser>();
  for (const st of list) {
    if (!st || !st.id || st.isDeleted) continue;
    const cleanId = String(st.id).trim();
    if (!cleanId) continue;
    const normalized = cleanId === st.id ? st : { ...st, id: cleanId };
    const prev = byId.get(cleanId);
    if (!prev) {
      byId.set(cleanId, normalized);
    } else {
      const mergedCourses = normalizeCourseIds([
        ...normalizeCourseIds(prev.enrolledCourseIds),
        ...normalizeCourseIds(normalized.enrolledCourseIds),
      ]);
      const mergedReadNotifications = normalizeStringIds([
        ...normalizeStringIds(prev.readNotificationIds),
        ...normalizeStringIds(normalized.readNotificationIds),
      ]).slice(-200);
      const { watchedVideoStates: dedupedWatchedStates, watchedVideoIds: dedupedWatchedIds } =
        mergeWatchedVideoStatesAndIds({
          primaryIds: normalized.watchedVideoIds,
          primaryStates: normalized.watchedVideoStates,
          secondaryIds: prev.watchedVideoIds,
          secondaryStates: prev.watchedVideoStates,
          preferPrimary: true,
        });
      byId.set(cleanId, {
        ...prev,
        ...normalized,
        id: cleanId,
        enrolledCourseIds: mergedCourses,
        watchedVideoIds: dedupedWatchedIds,
        watchedVideoStates: dedupedWatchedStates,
        ...(mergedReadNotifications.length > 0 ? { readNotificationIds: mergedReadNotifications } : {}),
      });
    }
  }
  const result = Array.from(byId.values());
  result.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });
  return result;
}

function readAdminDirectoryListRaw(key: string): StudentUser[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type StudentsDirectoryAction = 'upsert' | 'remove' | 'replace';

function emitStudentsDirectoryUpdated(
  students: StudentUser[],
  action: StudentsDirectoryAction = 'replace'
): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(STUDENTS_DIRECTORY_UPDATED_EVENT, {
        detail: { students, count: students.length, action },
      })
    );
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(STUDENTS_BROADCAST_CHANNEL);
      ch.postMessage({
        type: 'students-updated',
        students,
        count: students.length,
        action,
        at: Date.now(),
      });
      ch.close();
    }
  } catch {}
}

/**
 * Loads the locally cached admin students directory with persistent fallback across logout/quota.
 */
export function loadAdminStudentsDirectory(): StudentUser[] {
  if (typeof window === 'undefined') return [];
  const primary = readAdminDirectoryListRaw(ADMIN_STUDENTS_CACHE_KEY);
  const persistent = readAdminDirectoryListRaw(PERSISTENT_ADMIN_STUDENTS_KEY);
  if (primary.length > 0 || persistent.length > 0) {
    return dedupeAndSortStudents([...persistent, ...primary]);
  }
  return getAllLocalFallbackStudents();
}

/**
 * Loads the reliable cached student count so UI counters never disappear or flicker to 0 or 1.
 */
export function loadCachedStudentsCount(fallbackMin = 0): number {
  if (typeof window === 'undefined') return Math.max(0, Math.floor(fallbackMin || 0));
  try {
    const dir = loadAdminStudentsDirectory();
    const rawCount = Number(localStorage.getItem(PERSISTENT_STUDENTS_COUNT_KEY) || '0');
    const savedCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
    const pinnedCount = getAdminStudentsPinnedCount();
    let lastFirestoreMax = 0;
    try {
      const metaRaw = localStorage.getItem('raad_last_firestore_users_count_v1');
      if (metaRaw) {
        const parsedMeta = JSON.parse(metaRaw);
        const fsCount = Number(parsedMeta?.firestoreCount || 0);
        const actCount = Number(parsedMeta?.activeCount || 0);
        lastFirestoreMax = Math.max(
          Number.isFinite(fsCount) && fsCount > 0 ? Math.floor(fsCount) : 0,
          Number.isFinite(actCount) && actCount > 0 ? Math.floor(actCount) : 0
        );
      }
    } catch {}
    const cleanFallback = Number.isFinite(fallbackMin) && fallbackMin > 0 ? Math.floor(fallbackMin) : 0;
    const best = Math.max(dir.length, savedCount, pinnedCount, lastFirestoreMax, cleanFallback);
    if (best > 0 && best > savedCount) {
      try {
        localStorage.setItem(PERSISTENT_STUDENTS_COUNT_KEY, String(best));
      } catch {}
    }
    return best;
  } catch {
    return Math.max(0, Math.floor(fallbackMin || 0));
  }
}

/**
 * Persists the full active student directory and updates the cached count safely
 * (never shrinking a previously stored higher count unless explicitly removed or authoritatively replaced).
 */
export function saveAdminStudentsDirectory(
  students: StudentUser[],
  options: {
    emit?: boolean;
    action?: StudentsDirectoryAction;
    allowEmpty?: boolean;
    markDirectoryLoaded?: boolean;
    authoritative?: boolean;
  } = {}
): StudentUser[] {
  const clean = dedupeAndSortStudents(students);
  if (typeof window !== 'undefined') {
    // Protect previously persisted non-empty list from accidental overwrite by an empty response
    if (clean.length === 0 && !options.allowEmpty) {
      const existing = loadAdminStudentsDirectory();
      if (existing.length > 0) {
        return existing;
      }
    }

    // Strip heavy inline base64 images from directory list JSON so 76+ students always fit easily inside localStorage 5MB quota
    try {
      const preferStripAll = clean.length > 8;
      const primaryCompacted = clean.map((s) => compactStudentForDirectoryStorage(s, preferStripAll));
      let serialized = JSON.stringify(primaryCompacted);
      const slimSerialized = JSON.stringify(clean.map((s) => compactStudentForDirectoryStorage(s, true)));

      try {
        localStorage.setItem(ADMIN_STUDENTS_CACHE_KEY, serialized);
      } catch {
        try {
          serialized = slimSerialized;
          localStorage.setItem(ADMIN_STUDENTS_CACHE_KEY, serialized);
        } catch {}
      }
      try {
        localStorage.setItem(PERSISTENT_ADMIN_STUDENTS_KEY, serialized);
      } catch {
        try {
          localStorage.setItem(PERSISTENT_ADMIN_STUDENTS_KEY, slimSerialized);
        } catch {}
      }
    } catch {}
    void saveAdminStudentsDirectoryIdb(clean);
    try {
      const allowExactCountOverwrite =
        options.action === 'remove' || Boolean(options.authoritative);
      persistStudentsCountFloor(clean.length, allowExactCountOverwrite);
      if (options.markDirectoryLoaded || clean.length > 1) {
        markAdminStudentsDirectoryLoaded(true);
      }
    } catch {}
  }
  if (options.emit !== false) {
    emitStudentsDirectoryUpdated(clean, options.action || 'replace');
  }
  return clean;
}

/**
 * Upserts a newly logged-in or registered student into the cached directory & count
 * with 0 extra Firestore reads/writes.
 */
export function registerStudentInLocalDirectory(student: StudentUser): StudentUser[] {
  if (!student || !student.id || student.isDeleted) {
    return loadAdminStudentsDirectory();
  }
  const wasFullDirLoaded = isAdminStudentsDirectoryLoaded();
  const existing = loadAdminStudentsDirectory();
  const idx = existing.findIndex((s) => s.id === student.id);
  const next =
    idx >= 0
      ? existing.map((s, i) => {
          if (i !== idx) return s;
          const adminUpdated = parseTimestampMs((student as any).adminEnrolledUpdatedAt);
          const prevAdminUpdated = parseTimestampMs((s as any).adminEnrolledUpdatedAt);
          const useIncomingCoursesOnly = adminUpdated > 0 && adminUpdated >= prevAdminUpdated;
          const merged: StudentUser = {
            ...s,
            ...student,
            enrolledCourseIds: useIncomingCoursesOnly
              ? normalizeCourseIds(student.enrolledCourseIds)
              : normalizeCourseIds([
                  ...normalizeCourseIds(s.enrolledCourseIds),
                  ...normalizeCourseIds(student.enrolledCourseIds),
                ]),
          };
          if (student.isIndividuallyBlocked === false) {
            delete merged.blockedReason;
            delete merged.blockedAt;
            merged.blockedCustomMessage = '';
            merged.keptBannedAfterReset = false;
          }
          return merged;
        })
      : [student, ...existing];
  return saveAdminStudentsDirectory(next, {
    emit: true,
    action: 'upsert',
    markDirectoryLoaded: wasFullDirLoaded,
    authoritative: false,
  });
}

/**
 * Removes a deleted student from all cached directory lists & updates the count immediately.
 */
export function removeStudentFromLocalDirectory(identity: StudentIdentityKeysInput): StudentUser[] {
  const targetUid = typeof identity.id === 'string' ? identity.id.trim() : '';
  const cleanEmail = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : '';
  const tgId =
    identity.telegramId !== undefined && identity.telegramId !== null
      ? String(identity.telegramId).trim()
      : '';

  const current = loadAdminStudentsDirectory();
  const filtered = current.filter((st) => {
    if (!st || st.isDeleted) return false;
    if (targetUid && st.id === targetUid) return false;
    if (cleanEmail && st.email && st.email.trim().toLowerCase() === cleanEmail) return false;
    if (tgId && st.telegramId && String(st.telegramId).trim() === tgId) return false;
    return true;
  });
  return saveAdminStudentsDirectory(filtered, {
    emit: true,
    action: 'remove',
    allowEmpty: true,
    markDirectoryLoaded: isAdminStudentsDirectoryLoaded(),
    authoritative: true,
  });
}

export function subscribeStudentsDirectory(
  listener: (students: StudentUser[], count: number, action: StudentsDirectoryAction) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleDirUpdate = (ev: Event) => {
    const customEv = ev as CustomEvent<{
      students?: StudentUser[];
      count?: number;
      action?: StudentsDirectoryAction;
    }>;
    if (Array.isArray(customEv.detail?.students)) {
      listener(
        customEv.detail.students,
        customEv.detail.students.length,
        customEv.detail.action || 'replace'
      );
    }
  };
  const handleAdminUpdate = (ev: Event) => {
    const customEv = ev as CustomEvent<{ students?: StudentUser[] }>;
    if (Array.isArray(customEv.detail?.students)) {
      listener(customEv.detail.students, customEv.detail.students.length, 'replace');
    }
  };
  const handleStorageUpdate = (ev: StorageEvent) => {
    if (
      ev.key === ADMIN_STUDENTS_CACHE_KEY ||
      ev.key === PERSISTENT_ADMIN_STUDENTS_KEY ||
      ev.key === PERSISTENT_STUDENTS_COUNT_KEY
    ) {
      const latest = loadAdminStudentsDirectory();
      listener(latest, latest.length, 'upsert');
    }
  };
  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(STUDENTS_BROADCAST_CHANNEL);
      bc.onmessage = (msgEv: MessageEvent) => {
        const data = msgEv?.data;
        if (data?.type === 'students-updated' && Array.isArray(data.students)) {
          listener(data.students, data.students.length, data.action || 'upsert');
        }
      };
    }
  } catch {}
  window.addEventListener(STUDENTS_DIRECTORY_UPDATED_EVENT, handleDirUpdate);
  window.addEventListener('raad-students-updated', handleAdminUpdate);
  window.addEventListener('storage', handleStorageUpdate);
  return () => {
    window.removeEventListener(STUDENTS_DIRECTORY_UPDATED_EVENT, handleDirUpdate);
    window.removeEventListener('raad-students-updated', handleAdminUpdate);
    window.removeEventListener('storage', handleStorageUpdate);
    if (bc) {
      try {
        bc.close();
      } catch {}
    }
  };
}

/**
 * Saves an isolated fallback backup of a student profile (preserved across logout)
 * and keeps the student directory & count automatically updated.
 */
export function savePersistentStudentProfile(user: StudentUser): void {
  if (!user || !user.id) return;
  const keys = buildIdentityKeys(user);
  if (keys.length === 0) return;

  const store = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  const existingBackup = findExistingAccountFromStore(store, keys);
  const adminEnrollTs = parseTimestampMs((user as any).adminEnrolledUpdatedAt);
  const backupAdminEnrollTs = parseTimestampMs((existingBackup as any)?.adminEnrolledUpdatedAt);
  const useUserEnrollmentsOnly = adminEnrollTs > 0 && adminEnrollTs >= backupAdminEnrollTs;
  const mergedEnrollments = useUserEnrollmentsOnly
    ? normalizeCourseIds(user.enrolledCourseIds)
    : normalizeCourseIds([
        ...normalizeCourseIds(existingBackup?.enrolledCourseIds),
        ...normalizeCourseIds(user.enrolledCourseIds),
        ...getAccountEnrolledCourses(user),
      ]);

  const { watchedVideoStates: snapshotWatchedStates, watchedVideoIds: snapshotWatchedIds } =
    mergeWatchedVideoStatesAndIds({
      primaryIds: user.watchedVideoIds,
      primaryStates: user.watchedVideoStates,
      secondaryIds: existingBackup?.watchedVideoIds,
      secondaryStates: existingBackup?.watchedVideoStates,
      preferPrimary: true,
    });

  const snapshot: StudentUser & { updatedAt?: string } = {
    ...(existingBackup || {}),
    ...user,
    authProvider: getStudentAuthMethod(user),
    enrolledCourseIds: mergedEnrollments,
    watchedVideoIds: snapshotWatchedIds,
    watchedVideoStates: snapshotWatchedStates,
    passedLessonIds: normalizeStringIds([
      ...normalizeStringIds(existingBackup?.passedLessonIds),
      ...normalizeStringIds(user.passedLessonIds),
    ]),
    unlockedLessonIds: normalizeStringIds([
      ...normalizeStringIds(existingBackup?.unlockedLessonIds),
      ...normalizeStringIds(user.unlockedLessonIds),
    ]),
    readNotificationIds: normalizeStringIds([
      ...normalizeStringIds(existingBackup?.readNotificationIds),
      ...normalizeStringIds(user.readNotificationIds),
    ]).slice(-200),
    ...(user.examCountdownDate !== undefined
      ? {
          examCountdownDate: user.examCountdownDate,
          ...(user.examCountdownStartDate !== undefined
            ? { examCountdownStartDate: user.examCountdownStartDate }
            : {}),
        }
      : existingBackup?.examCountdownDate
      ? {
          examCountdownDate: existingBackup.examCountdownDate,
          ...(existingBackup.examCountdownStartDate
            ? { examCountdownStartDate: existingBackup.examCountdownStartDate }
            : {}),
        }
      : {}),
    ...(user.preferredAttachmentsPlacement || existingBackup?.preferredAttachmentsPlacement
      ? {
          preferredAttachmentsPlacement:
            user.preferredAttachmentsPlacement || existingBackup?.preferredAttachmentsPlacement,
        }
      : {}),
    ...((user.preferredExamSystemThemes || existingBackup?.preferredExamSystemThemes)
      ? {
          preferredExamSystemThemes: {
            ...(existingBackup?.preferredExamSystemThemes || {}),
            ...(user.preferredExamSystemThemes || {}),
          },
        }
      : {}),
    ...((user.lastStudyBookmarks || existingBackup?.lastStudyBookmarks)
      ? {
          lastStudyBookmarks: {
            ...(existingBackup?.lastStudyBookmarks || {}),
            ...(user.lastStudyBookmarks || {}),
          },
        }
      : {}),
    updatedAt: (user as any).updatedAt || new Date().toISOString(),
  };

  const compactSnapshot = compactStudentForStorage(snapshot, true);
  for (const key of keys) {
    store[key] = compactSnapshot;
  }
  writeJsonRecord(PERSISTENT_ACCOUNTS_KEY, store);

  if (mergedEnrollments.length > 0) {
    const enrollmentStore = readJsonRecord<EnrollmentRecord>(PERSISTENT_ENROLLMENTS_KEY);
    const now = Date.now();
    for (const key of keys) {
      enrollmentStore[key] = { courseIds: mergedEnrollments, updatedAt: now };
    }
    writeJsonRecord(PERSISTENT_ENROLLMENTS_KEY, enrollmentStore);
  }

  registerStudentInLocalDirectory(compactSnapshot);
}

function findPersistentProfileRawOnly(criteria: StudentIdentityKeysInput): StudentUser | null {
  const keys = buildIdentityKeys(criteria);
  if (keys.length === 0) return null;

  const store = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  const direct = findExistingAccountFromStore(store, keys);
  if (direct) return direct;

  const cleanEmail = typeof criteria.email === 'string' ? criteria.email.trim().toLowerCase() : '';
  const targetUid = typeof criteria.id === 'string' ? criteria.id.trim() : '';
  const targetGoogleUid = typeof criteria.googleUid === 'string' ? criteria.googleUid.trim() : '';
  const targetTgId =
    criteria.telegramId !== undefined && criteria.telegramId !== null
      ? String(criteria.telegramId).trim()
      : '';

  if (typeof window !== 'undefined') {
    const tgProfiles = Object.values(readJsonRecord<StudentUser>('raad_cached_tg_profiles'));
    const adminLists = [
      ...readAdminDirectoryListRaw(ADMIN_STUDENTS_CACHE_KEY),
      ...readAdminDirectoryListRaw(PERSISTENT_ADMIN_STUDENTS_KEY),
      ...tgProfiles,
    ];
    const match = adminLists.find((st) => {
      if (!st || st.isDeleted) return false;
      if (targetUid && st.id === targetUid) return true;
      if (targetGoogleUid && st.googleUid === targetGoogleUid) return true;
      if (targetTgId && st.telegramId && String(st.telegramId).trim() === targetTgId) return true;
      if (cleanEmail && typeof st.email === 'string' && st.email.trim().toLowerCase() === cleanEmail) return true;
      return false;
    });
    if (match) return match;
  }
  return null;
}

function findExistingAccountFromStore(
  store: Record<string, StudentUser>,
  keys: string[]
): StudentUser | null {
  for (const key of keys) {
    const hit = store[key];
    if (hit && hit.id && !hit.isDeleted) {
      return hit;
    }
  }
  return null;
}

/**
 * Looks up a saved student profile from persistent fallback storage, admin cache,
 * or Telegram profile cache strictly matching the given account's identifiers.
 */
export function findPersistentStudentProfile(
  criteria: StudentIdentityKeysInput
): StudentUser | null {
  const keys = buildIdentityKeys(criteria);
  if (keys.length === 0) return null;

  const store = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  const direct = findExistingAccountFromStore(store, keys);
  if (direct) {
    return mergeUserWithPersistentEnrollments(direct);
  }

  const cleanEmail = typeof criteria.email === 'string' ? criteria.email.trim().toLowerCase() : '';
  const targetUid = typeof criteria.id === 'string' ? criteria.id.trim() : '';
  const targetGoogleUid = typeof criteria.googleUid === 'string' ? criteria.googleUid.trim() : '';
  const targetTgId =
    criteria.telegramId !== undefined && criteria.telegramId !== null
      ? String(criteria.telegramId).trim()
      : '';

  // Check cached admin students list if available locally
  if (typeof window !== 'undefined') {
    const tgProfiles = Object.values(readJsonRecord<StudentUser>('raad_cached_tg_profiles'));
    const adminLists = [
      ...readAdminDirectoryListRaw(ADMIN_STUDENTS_CACHE_KEY),
      ...readAdminDirectoryListRaw(PERSISTENT_ADMIN_STUDENTS_KEY),
      ...tgProfiles,
    ];
    const match = adminLists.find((st) => {
      if (!st || st.isDeleted) return false;
      if (targetUid && st.id === targetUid) return true;
      if (targetGoogleUid && st.googleUid === targetGoogleUid) return true;
      if (targetTgId && st.telegramId && String(st.telegramId).trim() === targetTgId) return true;
      if (cleanEmail && typeof st.email === 'string' && st.email.trim().toLowerCase() === cleanEmail) return true;
      return false;
    });
    if (match) {
      return mergeUserWithPersistentEnrollments(match);
    }
  }

  return null;
}

/**
 * Builds a complete deduplicated students list combining remote Firestore users with
 * local cached/fallback student records so AdminPanel never renders empty on outage/quota.
 */
export function getAllLocalFallbackStudents(remoteUsers: StudentUser[] = []): StudentUser[] {
  const byId = new Map<string, StudentUser>();

  const upsert = (candidate: StudentUser | null | undefined, preferIncoming = true) => {
    if (!candidate || !candidate.id || candidate.isDeleted) return;
    const prev = byId.get(candidate.id);
    if (!prev) {
      byId.set(candidate.id, mergeUserWithPersistentEnrollments(candidate));
      return;
    }
    const base = preferIncoming ? { ...prev, ...candidate } : { ...candidate, ...prev };
    const mergedCourses = normalizeCourseIds([
      ...normalizeCourseIds(prev.enrolledCourseIds),
      ...normalizeCourseIds(candidate.enrolledCourseIds),
    ]);
    byId.set(candidate.id, {
      ...base,
      enrolledCourseIds: mergedCourses,
    });
  };

  // 1. Seed from local admin cache + persistent directory + fallback profiles + Telegram cache + active session
  if (typeof window !== 'undefined') {
    readAdminDirectoryListRaw(PERSISTENT_ADMIN_STUDENTS_KEY).forEach((st) => upsert(st, false));
    readAdminDirectoryListRaw(ADMIN_STUDENTS_CACHE_KEY).forEach((st) => upsert(st, false));

    const accounts = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
    Object.values(accounts).forEach((st) => upsert(st, false));

    const tgProfiles = readJsonRecord<StudentUser>('raad_cached_tg_profiles');
    Object.values(tgProfiles).forEach((st) => upsert(st, false));

    try {
      const sessRaw =
        localStorage.getItem('raad_student_auth_session') ||
        localStorage.getItem('raad_student_session');
      if (sessRaw) {
        upsert(JSON.parse(sessRaw) as StudentUser, true);
      }
    } catch {}
  }

  // 2. Overlay authoritative Firestore users on top
  remoteUsers.forEach((st) => upsert(st, true));

  const result = Array.from(byId.values());
  result.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });
  return result;
}

/**
 * Purges persistent per-account backups when an admin deletes or bans a student permanently.
 */
export function purgePersistentAccountData(identity: StudentIdentityKeysInput): void {
  const keys = buildIdentityKeys(identity);
  if (keys.length === 0) return;

  const enrollmentStore = readJsonRecord<EnrollmentRecord>(PERSISTENT_ENROLLMENTS_KEY);
  let enrollChanged = false;
  for (const key of keys) {
    if (enrollmentStore[key]) {
      delete enrollmentStore[key];
      enrollChanged = true;
    }
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`${STANDALONE_ENROLL_PREFIX}${key}`);
      } catch {}
    }
  }
  if (enrollChanged) {
    writeJsonRecord(PERSISTENT_ENROLLMENTS_KEY, enrollmentStore);
  }

  const accountStore = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  let accountChanged = false;
  for (const key of keys) {
    if (accountStore[key]) {
      delete accountStore[key];
      accountChanged = true;
    }
  }
  if (accountChanged) {
    writeJsonRecord(PERSISTENT_ACCOUNTS_KEY, accountStore);
  }

  removeStudentFromLocalDirectory(identity);
}

/**
 * Completely wipes ALL admin & student fallback caches (localStorage + IndexedDB) when resetting all student accounts to 0.
 */
export async function wipeAllAdminStudentsCachesCompletely(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const exactKeys = [
        ADMIN_STUDENTS_CACHE_KEY,
        PERSISTENT_ADMIN_STUDENTS_KEY,
        PERSISTENT_ACCOUNTS_KEY,
        PERSISTENT_ENROLLMENTS_KEY,
        PERSISTENT_STUDENTS_COUNT_KEY,
        ADMIN_STUDENTS_PINNED_KEY,
        ADMIN_STUDENTS_DIRECTORY_LOADED_KEY,
        'raad_cached_admin_students_at',
        'raad_last_firestore_users_count_v1',
        'raad_cached_admin_users_count_checked_at_v1',
        'raad_cached_tg_profiles',
        'raad_telegram_user_cache',
        'raad_telegram_pending_sync',
        'raad_student_auth_session',
        'raad_student_session',
      ];
      exactKeys.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch {}
      });
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith(STANDALONE_ENROLL_PREFIX) ||
            key.startsWith(PERSISTENT_STORAGE_PREFIX) ||
            key.startsWith('raad_user_profile_fetched_at_'))
        ) {
          localStorage.removeItem(key);
        }
      }
    } catch {}
  }

  const idb = await openPersistentFallbackDb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction([ADMIN_DIR_IDB_STORE, ENROLLMENTS_IDB_STORE], 'readwrite');
        tx.objectStore(ADMIN_DIR_IDB_STORE).clear();
        tx.objectStore(ENROLLMENTS_IDB_STORE).clear();
        tx.oncomplete = () => {
          try { idb.close(); } catch {}
          resolve();
        };
        tx.onerror = () => {
          try { idb.close(); } catch {}
          resolve();
        };
      } catch {
        try { idb.close(); } catch {}
        resolve();
      }
    });
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(STUDENTS_DIRECTORY_UPDATED_EVENT, {
          detail: { students: [], count: 0, action: 'remove' },
        })
      );
    } catch {}
  }
}

let expressStudentsDirUnavailable = false;

/**
 * Silently mirrors a logged-in or updated student to the shared server directory (0 Firestore ops)
 * so the Admin Panel immediately sees every student who logs in across any browser or device.
 */
export function pushStudentToServerDirectorySilent(
  student: StudentUser,
  options: { fromAdmin?: boolean; replaceEnrollments?: boolean } = {}
): void {
  if (
    typeof window === 'undefined' ||
    expressStudentsDirUnavailable ||
    !student ||
    !student.id ||
    student.isDeleted
  ) {
    return;
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    fetch('/api/students-directory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        student,
        fromAdmin: Boolean(options.fromAdmin),
        replaceEnrollments: Boolean(options.replaceEnrollments),
      }),
      signal: controller.signal,
    })
      .then((resp) => {
        if (resp.status === 404 || resp.status === 405) {
          expressStudentsDirUnavailable = true;
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
  } catch {}
}

/**
 * Mirrors an entire list of active students (e.g. after Firestore fetch) to the shared server directory.
 */
export function pushStudentsListToServerDirectorySilent(students: StudentUser[]): void {
  if (
    typeof window === 'undefined' ||
    expressStudentsDirUnavailable ||
    !Array.isArray(students) ||
    students.length === 0
  ) {
    return;
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    fetch('/api/students-directory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        students: students.filter((s) => Boolean(s && s.id && !s.isDeleted)),
        fromAdmin: true,
      }),
      signal: controller.signal,
    })
      .then((resp) => {
        if (resp.status === 404 || resp.status === 405) {
          expressStudentsDirUnavailable = true;
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
  } catch {}
}

export interface ServerStudentsDirectorySnapshot {
  students: StudentUser[];
  count: number;
  version: number;
  firestoreCount: number | null;
  firestoreQuotaBlocked?: boolean;
}

export interface ServerStudentsDirectoryMeta {
  count: number;
  version: number;
  firestoreCount: number | null;
  firestoreQuotaBlocked?: boolean;
}

let inFlightServerStudentsSnapshotFetch: Promise<ServerStudentsDirectorySnapshot | null> | null = null;

/**
 * Fetches the full active students directory + version metadata from the shared Express server endpoint.
 */
export async function fetchServerStudentsDirectorySnapshot(
  options: { sync?: boolean } = {}
): Promise<ServerStudentsDirectorySnapshot | null> {
  if (typeof window === 'undefined' || expressStudentsDirUnavailable) return null;
  if (!options.sync && inFlightServerStudentsSnapshotFetch) {
    return inFlightServerStudentsSnapshotFetch;
  }

  const runFetch = (async (): Promise<ServerStudentsDirectorySnapshot | null> => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), options.sync ? 7000 : 4500);
      const url = options.sync ? '/api/students-directory?sync=1' : '/api/students-directory';
      const resp = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timer));

      if (resp.status === 404 || resp.status === 405) {
        expressStudentsDirUnavailable = true;
        return null;
      }
      if (!resp.ok) return null;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        expressStudentsDirUnavailable = true;
        return null;
      }

      const data = await resp.json();
      if (!data || !Array.isArray(data.students)) return null;
      const cleanStudents = data.students.filter((st: StudentUser) => Boolean(st && st.id && !st.isDeleted));
      return {
        students: cleanStudents,
        count: typeof data.count === 'number' ? data.count : cleanStudents.length,
        version: typeof data.version === 'number' ? data.version : Date.now(),
        firestoreCount: typeof data.firestoreCount === 'number' ? data.firestoreCount : null,
        firestoreQuotaBlocked: Boolean(data.firestoreQuotaBlocked),
      };
    } catch {
      return null;
    } finally {
      if (!options.sync) {
        inFlightServerStudentsSnapshotFetch = null;
      }
    }
  })();

  if (!options.sync) {
    inFlightServerStudentsSnapshotFetch = runFetch;
  }
  return runFetch;
}

/**
 * Fetches the latest active students directory from the shared Express server endpoint (0 Firestore ops when cached).
 */
export async function fetchServerStudentsDirectoryFallback(
  options: { sync?: boolean } = {}
): Promise<StudentUser[] | null> {
  const snap = await fetchServerStudentsDirectorySnapshot(options);
  return snap ? snap.students : null;
}

/**
 * Lightweight check of student count and version from Express server (0 Firestore reads unless checkFirestore=true).
 */
export async function fetchServerStudentsDirectoryMeta(
  checkFirestore = false
): Promise<ServerStudentsDirectoryMeta | null> {
  if (typeof window === 'undefined' || expressStudentsDirUnavailable) return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), checkFirestore ? 2500 : 1200);
    const url = checkFirestore
      ? '/api/students-directory/meta?checkFirestore=1'
      : '/api/students-directory/meta';
    const resp = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
    if (resp.status === 404 || resp.status === 405) {
      expressStudentsDirUnavailable = true;
      return null;
    }
    if (!resp.ok) return null;
    const ctype = resp.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) {
      expressStudentsDirUnavailable = true;
      return null;
    }
    const data = await resp.json();
    if (!data || !data.ok) return null;
    return {
      count: typeof data.count === 'number' ? data.count : 0,
      version: typeof data.version === 'number' ? data.version : 0,
      firestoreCount: typeof data.firestoreCount === 'number' ? data.firestoreCount : null,
      firestoreQuotaBlocked: Boolean(data.firestoreQuotaBlocked),
    };
  } catch {
    return null;
  }
}
