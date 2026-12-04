import { StudentUser } from '../types';

export type StudentAuthMethod = 'telegram' | 'google' | 'email';

export const PERSISTENT_STORAGE_PREFIX = 'raad_persist_';
const PERSISTENT_ENROLLMENTS_KEY = 'raad_persist_enrollments_v1';
const PERSISTENT_ACCOUNTS_KEY = 'raad_persist_accounts_v1';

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
  } catch {}
}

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

function normalizeCourseIds(ids: unknown): string[] {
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
  }
  writeJsonRecord(PERSISTENT_ENROLLMENTS_KEY, store);

  // Also keep the persistent profile backup synchronized for this exact account
  const accounts = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  let accountsUpdated = false;
  for (const key of keys) {
    if (accounts[key]) {
      accounts[key] = { ...accounts[key], enrolledCourseIds: normalized };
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
  const combined = normalizeCourseIds([...(identity.enrolledCourseIds || []), ...existing, courseId]);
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
 * Merges a StudentUser's remote/current enrolledCourseIds with their locally persisted
 * enrollments for that exact account, keeping every activated course intact after logout/re-login.
 */
export function mergeUserWithPersistentEnrollments(user: StudentUser): StudentUser {
  const localIds = getAccountEnrolledCourses(user);
  const remoteIds = normalizeCourseIds(user.enrolledCourseIds);
  const combined = normalizeCourseIds([...remoteIds, ...localIds]);

  if (combined.length > 0) {
    saveAccountEnrolledCourses(user, combined);
  }

  if (
    combined.length === remoteIds.length &&
    combined.every((id, idx) => id === remoteIds[idx])
  ) {
    return user;
  }

  return {
    ...user,
    enrolledCourseIds: combined,
  };
}

/**
 * Saves an isolated fallback backup of a student profile (preserved across logout).
 */
export function savePersistentStudentProfile(user: StudentUser): void {
  if (!user || !user.id) return;
  const keys = buildIdentityKeys(user);
  if (keys.length === 0) return;

  const store = readJsonRecord<StudentUser>(PERSISTENT_ACCOUNTS_KEY);
  const existingBackup = findExistingAccountFromStore(store, keys);
  const mergedEnrollments = normalizeCourseIds([
    ...(existingBackup?.enrolledCourseIds || []),
    ...(user.enrolledCourseIds || []),
    ...getAccountEnrolledCourses(user),
  ]);

  const snapshot: StudentUser = {
    ...(existingBackup || {}),
    ...user,
    authProvider: getStudentAuthMethod(user),
    enrolledCourseIds: mergedEnrollments,
  };

  for (const key of keys) {
    store[key] = snapshot;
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
    try {
      const adminRaw = localStorage.getItem('raad_cached_admin_students');
      if (adminRaw) {
        const list = JSON.parse(adminRaw) as StudentUser[];
        if (Array.isArray(list)) {
          const match = list.find((st) => {
            if (!st || st.isDeleted) return false;
            if (targetUid && st.id === targetUid) return true;
            if (targetGoogleUid && st.googleUid === targetGoogleUid) return true;
            if (targetTgId && st.telegramId && String(st.telegramId).trim() === targetTgId) return true;
            if (cleanEmail && st.email && st.email.trim().toLowerCase() === cleanEmail) return true;
            return false;
          });
          if (match) {
            return mergeUserWithPersistentEnrollments(match);
          }
        }
      }
    } catch {}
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
      ...(prev.enrolledCourseIds || []),
      ...(candidate.enrolledCourseIds || []),
    ]);
    byId.set(candidate.id, {
      ...base,
      enrolledCourseIds: mergedCourses,
    });
  };

  // 1. Seed from local admin cache + persistent fallback profiles + Telegram cache + active session
  if (typeof window !== 'undefined') {
    try {
      const adminRaw = localStorage.getItem('raad_cached_admin_students');
      if (adminRaw) {
        const parsed = JSON.parse(adminRaw);
        if (Array.isArray(parsed)) {
          parsed.forEach((st) => upsert(st, false));
        }
      }
    } catch {}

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
}
