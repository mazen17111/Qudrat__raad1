import { doc, getDoc, getDocFromServer, setDoc } from 'firebase/firestore';
import { db, isQuotaExceededActive, OperationType, runResilientFirestoreWrite } from '../firebase';
import { clearMistakesFolderMap } from '../mistakesService';
import { StudentUser } from '../types';
import { ATTACHMENTS_PLACEMENT_STORAGE_KEY } from './attachmentsPlacement';
import {
  PORTAL_BACKGROUND_STORAGE_KEY,
  PORTAL_CUSTOM_BG_HEX_KEY,
} from './backgroundTheme';
import { BORDER_RADIUS_STORAGE_KEY } from './borderRadiusTheme';
import { CUSTOM_THEME_HEX_STORAGE_KEY } from './courseThemes';
import { clearStudentExamAttempts } from './examAttemptsCache';
import { EXAM_SYSTEM_THEMES_STORAGE_KEY } from './examThemePreference';
import { purgePendingSyncForUser } from './firestoreSyncQueue';
import { purgeStudentFoldersCompletely } from './studentFoldersStore';
import { purgePersistentAccountData, saveAdminStudentsDirectoryIdb, loadAdminStudentsDirectoryIdb } from './studentPersistenceFallback';
import { clearStudentActiveSessionOnlyAsync, readStudentSessionSync } from './studentSessionStore';
import { removeCachedTelegramUser } from './telegramUserCache';
import { purgeAllRaadAiDataForStudent } from './raadAiStorage';

export type StudentLifecycleAction = 'normal_delete' | 'permanent_delete';

/**
 * Epoch timestamp marking the fresh-start release where all legacy pre-existing bans,
 * blocks, suspensions, and lock flags were lifted so previously banned accounts begin fresh.
 */
export const LEGACY_BAN_RESET_CUTOFF_MS = Date.parse('2026-12-08T15:53:00.000Z');

const BAN_FRESH_RESET_DONE_KEY = 'raad_bans_fresh_reset_v1_done';
const BAN_FRESH_RESET_AT_KEY = 'raad_bans_fresh_reset_v1_at';
export const CACHED_BANNED_ACCOUNTS_KEY = 'raad_cached_banned_accounts_v1';
export const CACHED_BANNED_ACCOUNTS_SYNCED_AT_KEY = 'raad_cached_banned_accounts_synced_at_v1';

export interface BannedAccountMetaEntry {
  key: string;
  userId?: string;
  name?: string;
  email?: string;
  telegramId?: string;
  banType: 'permanent_ban' | 'individual_block' | 'status_ban';
  reason?: string;
  bannedAt: string;
  source?: 'local' | 'server' | 'directory' | 'firestore';
  keptConfirmedAt?: string;
  keptBannedAfterReset?: boolean;
  firestoreDocIds?: string[];
}

interface LocalLifecycleRegistry {
  permanentBans: {
    emails: Record<string, number>;
    telegramIds: Record<string, number>;
    userIds: Record<string, number>;
  };
  normalDeletes: {
    emails: Record<string, number>;
    telegramIds: Record<string, number>;
    userIds: Record<string, number>;
  };
  bannedAccountsMeta?: Record<string, BannedAccountMetaEntry>;
}

const LOCAL_LIFECYCLE_STORAGE_KEY = 'raad_student_lifecycle_local_v1';
export const STUDENT_LIFECYCLE_UPDATED_EVENT = 'raad-student-lifecycle-updated';

let inMemoryLegacyBanResetChecked = false;

function normalizeEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

function normalizeTgId(telegramId?: string | number | null): string {
  return telegramId !== undefined && telegramId !== null ? String(telegramId).trim() : '';
}

function normalizeUid(userId?: string | null): string {
  return String(userId || '').trim();
}

export function parseIsoTimestampMs(val?: string | number | null): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string' || !val) return 0;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildBannedAccountKey(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): string {
  const tgId = normalizeTgId(params.telegramId);
  if (tgId) return `tg:${tgId}`;
  const email = normalizeEmail(params.email);
  if (email) return `email:${email}`;
  const uid = normalizeUid(params.userId);
  if (uid) return `uid:${uid}`;
  return '';
}

export function isLegacyBanStatusString(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim().toLowerCase();
  return (
    s === 'banned' ||
    s === 'blocked' ||
    s === 'suspended' ||
    s === 'locked' ||
    s === 'permanently_banned'
  );
}

/**
 * Checks if a Firestore `banned_emails` document (or `isDeleted` user record) is still effective
 * after the one-time fresh-start reset. Pre-reset legacy docs are treated as cleared with 0 writes.
 */
export function isBanDocEffectiveAfterReset(
  data: {
    bannedAt?: unknown;
    deletedAt?: unknown;
    keptBannedAfterReset?: unknown;
  } | null | undefined,
  cutoffMs: number = LEGACY_BAN_RESET_CUTOFF_MS
): boolean {
  if (!data || typeof data !== 'object') return false;
  if (data.keptBannedAfterReset === true) return true;
  const ts = Math.max(
    parseIsoTimestampMs((data.bannedAt as string | number | undefined) ?? null),
    parseIsoTimestampMs((data.deletedAt as string | number | undefined) ?? null)
  );
  return ts >= cutoffMs;
}

/**
 * Checks whether an individual lock/block or status flag on a StudentUser record is genuinely active
 * post-reset (preventing stale pre-reset Firestore blocks from locking out fresh-start accounts).
 */
export function isStudentBlockedAfterReset(
  student: (Partial<StudentUser> & Record<string, any>) | null | undefined,
  cutoffMs: number = LEGACY_BAN_RESET_CUTOFF_MS
): boolean {
  if (!student || typeof student !== 'object') return false;
  const hasBlockedFlag = Boolean(
    student.isIndividuallyBlocked ||
      student.isDeleted ||
      student.banned === true ||
      student.blocked === true ||
      student.suspended === true ||
      student.locked === true ||
      isLegacyBanStatusString(student.status) ||
      isLegacyBanStatusString(student.accountStatus)
  );
  if (!hasBlockedFlag) return false;

  if (student.keptBannedAfterReset === true) {
    return true;
  }

  const blockedMs = parseIsoTimestampMs(student.blockedAt);
  const deletedMs = parseIsoTimestampMs(student.deletedAt);
  // If an explicit pre-reset timestamp exists without keptBannedAfterReset, treat as legacy pre-reset.
  // Otherwise (including freshly locked students whose blockedAt is >= cutoffMs or absent), strictly enforce the lock.
  if (blockedMs > 0 && blockedMs < cutoffMs && deletedMs === 0) {
    return false;
  }
  if (deletedMs > 0 && deletedMs < cutoffMs && blockedMs === 0) {
    return false;
  }
  return true;
}

/**
 * Clears ban/block/suspend/lock flags from a student object in memory, leaving an active account.
 */
export function clearBanFlagsFromStudentObject<T extends Record<string, any>>(
  rec: T,
  options: { preserveEmailAndId?: boolean } = {}
): { cleaned: T; changed: boolean } {
  if (!rec || typeof rec !== 'object') return { cleaned: rec, changed: false };
  let changed = false;
  const copy: Record<string, any> = { ...rec };

  if (copy.isIndividuallyBlocked) {
    copy.isIndividuallyBlocked = false;
    changed = true;
  }
  if (copy.blockedReason !== undefined && copy.blockedReason !== null) {
    delete copy.blockedReason;
    changed = true;
  }
  if (copy.blockedCustomMessage) {
    copy.blockedCustomMessage = '';
    changed = true;
  }
  if (copy.isDeleted) {
    copy.isDeleted = false;
    changed = true;
  }
  if (copy.deletedAt) {
    delete copy.deletedAt;
    changed = true;
  }
  if (copy.blockedAt) {
    delete copy.blockedAt;
    changed = true;
  }
  if (copy.keptBannedAfterReset) {
    delete copy.keptBannedAfterReset;
    changed = true;
  }
  for (const legacyBoolField of ['banned', 'blocked', 'suspended', 'locked', 'isBanned', 'isBlocked']) {
    if (copy[legacyBoolField]) {
      delete copy[legacyBoolField];
      changed = true;
    }
  }
  if (isLegacyBanStatusString(copy.status)) {
    copy.status = 'active';
    changed = true;
  }
  if (isLegacyBanStatusString(copy.accountStatus)) {
    copy.accountStatus = 'active';
    changed = true;
  }
  void options;
  return { cleaned: copy as T, changed };
}

/**
 * Normalizes a StudentUser retrieved from Firestore or cache: if it carries only a stale pre-reset
 * lock/ban tag without a post-reset timestamp or admin keep confirmation, restores it cleanly to active.
 */
export function normalizeStudentPostBanReset(student: StudentUser): StudentUser {
  if (!student || typeof student !== 'object') return student;
  const reg = readLocalLifecycle();
  const lifecycle = checkRawLocalLifecycle(reg, {
    userId: student.id,
    email: student.email,
    telegramId: student.telegramId,
  });
  if (lifecycle.status === 'permanently_banned') {
    return student;
  }
  const hasAnyLegacyTag = Boolean(
    student.isIndividuallyBlocked ||
      student.isDeleted ||
      (student as any).banned ||
      (student as any).blocked ||
      (student as any).suspended ||
      (student as any).locked ||
      isLegacyBanStatusString(student.status) ||
      isLegacyBanStatusString((student as any).accountStatus)
  );
  if (!hasAnyLegacyTag) return student;
  if (isStudentBlockedAfterReset(student)) return student;
  return clearBanFlagsFromStudentObject(student).cleaned;
}

/**
 * One-time automatic migration: immediately clears all legacy permanentBans, blocked/banned/suspended/locked
 * tags across localStorage caches so previously banned students begin fresh as active accounts (0 Firestore ops).
 */
export function ensureLegacyBansResetOnce(): boolean {
  if (typeof window === 'undefined') return false;
  if (inMemoryLegacyBanResetChecked) return false;
  inMemoryLegacyBanResetChecked = true;

  try {
    if (localStorage.getItem(BAN_FRESH_RESET_DONE_KEY) === '1') {
      return false;
    }

    // 1. Wipe old permanentBans & bannedAccountsMeta in local lifecycle while preserving normalDeletes
    const regRaw = localStorage.getItem(LOCAL_LIFECYCLE_STORAGE_KEY);
    if (regRaw) {
      try {
        const parsed = JSON.parse(regRaw);
        const resetRegistry: LocalLifecycleRegistry = {
          permanentBans: { emails: {}, telegramIds: {}, userIds: {} },
          normalDeletes: {
            emails: parsed?.normalDeletes?.emails || {},
            telegramIds: parsed?.normalDeletes?.telegramIds || {},
            userIds: parsed?.normalDeletes?.userIds || {},
          },
          bannedAccountsMeta: {},
        };
        localStorage.setItem(LOCAL_LIFECYCLE_STORAGE_KEY, JSON.stringify(resetRegistry));
      } catch {}
    }

    // 2. Clean student array caches (admin directory + persistent backup + telegram cached profiles)
    const arrayKeys = [
      'raad_cached_admin_students',
      'raad_persist_admin_students_v1',
      'raad_cached_tg_profiles',
    ];
    for (const key of arrayKeys) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          let anyChanged = false;
          const nextArr = parsed.map((item) => {
            const { cleaned, changed } = clearBanFlagsFromStudentObject(item);
            if (changed) anyChanged = true;
            return cleaned;
          });
          if (anyChanged) {
            localStorage.setItem(key, JSON.stringify(nextArr));
          }
        }
      } catch {}
    }

    // 3. Clean student map cache (raad_persist_accounts_v1)
    try {
      const accountsRaw = localStorage.getItem('raad_persist_accounts_v1');
      if (accountsRaw) {
        const parsed = JSON.parse(accountsRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          let anyChanged = false;
          const nextMap: Record<string, any> = {};
          for (const [k, val] of Object.entries(parsed)) {
            const { cleaned, changed } = clearBanFlagsFromStudentObject(val as Record<string, any>);
            if (changed) anyChanged = true;
            nextMap[k] = cleaned;
          }
          if (anyChanged) {
            localStorage.setItem('raad_persist_accounts_v1', JSON.stringify(nextMap));
          }
        }
      }
    } catch {}

    // 4. Clean single-session student objects if present
    for (const sessionKey of ['raad_student_auth_session', 'raad_student_session']) {
      try {
        const raw = localStorage.getItem(sessionKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const { cleaned, changed } = clearBanFlagsFromStudentObject(parsed);
          if (changed) {
            localStorage.setItem(sessionKey, JSON.stringify(cleaned));
          }
        }
      } catch {}
    }

    // 5. Reset cached banned accounts list & mark migration complete
    localStorage.setItem(CACHED_BANNED_ACCOUNTS_KEY, JSON.stringify([]));
    localStorage.setItem(BAN_FRESH_RESET_DONE_KEY, '1');
    localStorage.setItem(BAN_FRESH_RESET_AT_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

function readLocalLifecycle(): LocalLifecycleRegistry {
  ensureLegacyBansResetOnce();
  const empty: LocalLifecycleRegistry = {
    permanentBans: { emails: {}, telegramIds: {}, userIds: {} },
    normalDeletes: { emails: {}, telegramIds: {}, userIds: {} },
    bannedAccountsMeta: {},
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(LOCAL_LIFECYCLE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      permanentBans: {
        emails: parsed?.permanentBans?.emails || {},
        telegramIds: parsed?.permanentBans?.telegramIds || {},
        userIds: parsed?.permanentBans?.userIds || {},
      },
      normalDeletes: {
        emails: parsed?.normalDeletes?.emails || {},
        telegramIds: parsed?.normalDeletes?.telegramIds || {},
        userIds: parsed?.normalDeletes?.userIds || {},
      },
      bannedAccountsMeta: parsed?.bannedAccountsMeta || {},
    };
  } catch {
    return empty;
  }
}

function writeLocalLifecycle(registry: LocalLifecycleRegistry): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_LIFECYCLE_STORAGE_KEY, JSON.stringify(registry));
    window.dispatchEvent(new CustomEvent(STUDENT_LIFECYCLE_UPDATED_EVENT));
  } catch {}
}

function checkRawLocalLifecycle(
  reg: LocalLifecycleRegistry,
  params: {
    userId?: string | null;
    email?: string | null;
    telegramId?: string | number | null;
  }
): { status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number } {
  const uid = normalizeUid(params.userId);
  const email = normalizeEmail(params.email);
  const tgId = normalizeTgId(params.telegramId);

  if (
    (uid && reg.permanentBans.userIds[uid]) ||
    (email && reg.permanentBans.emails[email]) ||
    (tgId && reg.permanentBans.telegramIds[tgId])
  ) {
    return { status: 'permanently_banned' };
  }

  let deletedAt = 0;
  if (uid && reg.normalDeletes.userIds[uid]) {
    deletedAt = Math.max(deletedAt, reg.normalDeletes.userIds[uid]);
  }
  if (email && reg.normalDeletes.emails[email]) {
    deletedAt = Math.max(deletedAt, reg.normalDeletes.emails[email]);
  }
  if (tgId && reg.normalDeletes.telegramIds[tgId]) {
    deletedAt = Math.max(deletedAt, reg.normalDeletes.telegramIds[tgId]);
  }

  if (deletedAt > 0) {
    return { status: 'normal_deleted', deletedAt };
  }
  return { status: 'ok' };
}

export function checkLocalStudentLifecycle(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): { status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number } {
  const reg = readLocalLifecycle();
  return checkRawLocalLifecycle(reg, params);
}

export function loadCachedBannedAccounts(): BannedAccountMetaEntry[] {
  ensureLegacyBansResetOnce();
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CACHED_BANNED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedBannedAccounts(list: BannedAccountMetaEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHED_BANNED_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {}
}

/**
 * Merges banned/blocked account records from local cache, local lifecycle permanentBans,
 * server directory/banned-accounts endpoint, active student directory (`isIndividuallyBlocked`),
 * and optional Firestore `banned_emails` snapshot into a clean deduplicated list.
 */
export function mergeBannedAccountsLists(params: {
  students?: StudentUser[];
  cached?: BannedAccountMetaEntry[];
  serverAccounts?: BannedAccountMetaEntry[];
  firestoreAccounts?: BannedAccountMetaEntry[];
}): BannedAccountMetaEntry[] {
  ensureLegacyBansResetOnce();
  const reg = readLocalLifecycle();
  const byKey = new Map<string, BannedAccountMetaEntry>();

  const upsert = (entry: BannedAccountMetaEntry) => {
    const key =
      entry.key ||
      buildBannedAccountKey({
        userId: entry.userId,
        email: entry.email,
        telegramId: entry.telegramId,
      });
    if (!key) return;

    // Also try matching existing entry by email / tgId / userId so duplicates merge cleanly
    let matchedKey = key;
    if (!byKey.has(matchedKey)) {
      const cleanEmail = normalizeEmail(entry.email);
      const tgId = normalizeTgId(entry.telegramId);
      const uid = normalizeUid(entry.userId);
      for (const [existingKey, existing] of byKey.entries()) {
        if (
          (tgId && normalizeTgId(existing.telegramId) === tgId) ||
          (cleanEmail &&
            normalizeEmail(existing.email) === cleanEmail &&
            !cleanEmail.endsWith('@telegram.user')) ||
          (uid && normalizeUid(existing.userId) === uid)
        ) {
          matchedKey = existingKey;
          break;
        }
      }
    }

    const prev = byKey.get(matchedKey);
    if (!prev) {
      byKey.set(matchedKey, { ...entry, key: matchedKey });
      return;
    }

    const mergedDocIds = Array.from(
      new Set([...(prev.firestoreDocIds || []), ...(entry.firestoreDocIds || [])])
    );
    byKey.set(matchedKey, {
      ...prev,
      ...entry,
      key: matchedKey,
      name: entry.name || prev.name,
      email: entry.email || prev.email,
      telegramId: entry.telegramId || prev.telegramId,
      userId: entry.userId || prev.userId,
      reason: entry.reason || prev.reason,
      keptConfirmedAt: entry.keptConfirmedAt || prev.keptConfirmedAt,
      keptBannedAfterReset: Boolean(prev.keptBannedAfterReset || entry.keptBannedAfterReset),
      banType:
        prev.banType === 'permanent_ban' || entry.banType === 'permanent_ban'
          ? 'permanent_ban'
          : entry.banType || prev.banType,
      firestoreDocIds: mergedDocIds.length > 0 ? mergedDocIds : undefined,
    });
  };

  for (const item of params.cached || []) upsert(item);

  // Include local lifecycle permanentBans metadata
  for (const meta of Object.values(reg.bannedAccountsMeta || {})) {
    upsert(meta);
  }
  for (const [email, ts] of Object.entries(reg.permanentBans.emails || {})) {
    upsert({
      key: `email:${email}`,
      email,
      banType: 'permanent_ban',
      bannedAt: new Date(ts).toISOString(),
      reason: 'حظر دائم على الحساب',
      source: 'local',
    });
  }
  for (const [tgId, ts] of Object.entries(reg.permanentBans.telegramIds || {})) {
    upsert({
      key: `tg:${tgId}`,
      telegramId: tgId,
      banType: 'permanent_ban',
      bannedAt: new Date(ts).toISOString(),
      reason: 'حظر دائم على حساب تليجرام',
      source: 'local',
    });
  }
  for (const [uid, ts] of Object.entries(reg.permanentBans.userIds || {})) {
    upsert({
      key: `uid:${uid}`,
      userId: uid,
      banType: 'permanent_ban',
      bannedAt: new Date(ts).toISOString(),
      reason: 'حظر دائم على الحساب',
      source: 'local',
    });
  }

  for (const item of params.serverAccounts || []) upsert(item);
  for (const item of params.firestoreAccounts || []) upsert(item);

  // Include individually blocked / post-reset banned students from active directory
  for (const st of params.students || []) {
    if (!st || !st.id) continue;
    if (!isStudentBlockedAfterReset(st)) continue;
    const key = buildBannedAccountKey({
      userId: st.id,
      email: st.email,
      telegramId: st.telegramId,
    });
    const reasonText =
      st.blockedCustomMessage?.trim() ||
      (st.blockedReason === 'maintenance'
        ? 'قفل فردي بسبب الصيانة'
        : st.blockedReason === 'subscription'
          ? 'قفل فردي بسبب انتهاء الاشتراك'
          : 'قفل فردي من المشرف');
    upsert({
      key,
      userId: st.id,
      name: st.name,
      email: st.email,
      telegramId: st.telegramId ? String(st.telegramId) : undefined,
      banType: st.isDeleted ? 'permanent_ban' : 'individual_block',
      reason: reasonText,
      bannedAt: st.blockedAt || st.deletedAt || st.createdAt || new Date().toISOString(),
      keptBannedAfterReset: Boolean(st.keptBannedAfterReset),
      source: 'directory',
    });
  }

  return Array.from(byKey.values()).sort(
    (a, b) => parseIsoTimestampMs(b.bannedAt) - parseIsoTimestampMs(a.bannedAt)
  );
}

/**
 * Unbans an account locally across lifecycle registry, cached banned list, and local student records.
 */
export function unbanAccountInLocalCaches(target: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
  key?: string | null;
}): void {
  const uid = normalizeUid(target.userId);
  const cleanEmail = normalizeEmail(target.email);
  const tgId = normalizeTgId(target.telegramId);
  const key = target.key || buildBannedAccountKey({ userId: uid, email: cleanEmail, telegramId: tgId });

  const reg = readLocalLifecycle();
  let regChanged = false;

  if (uid && reg.permanentBans.userIds[uid]) {
    delete reg.permanentBans.userIds[uid];
    regChanged = true;
  }
  if (cleanEmail && reg.permanentBans.emails[cleanEmail]) {
    delete reg.permanentBans.emails[cleanEmail];
    regChanged = true;
  }
  if (tgId && reg.permanentBans.telegramIds[tgId]) {
    delete reg.permanentBans.telegramIds[tgId];
    regChanged = true;
  }
  if (reg.bannedAccountsMeta) {
    for (const [mKey, meta] of Object.entries(reg.bannedAccountsMeta)) {
      const matches =
        (key && mKey === key) ||
        (uid && normalizeUid(meta.userId) === uid) ||
        (cleanEmail && normalizeEmail(meta.email) === cleanEmail) ||
        (tgId && normalizeTgId(meta.telegramId) === tgId);
      if (matches) {
        delete reg.bannedAccountsMeta[mKey];
        regChanged = true;
      }
    }
  }
  if (regChanged) {
    writeLocalLifecycle(reg);
  }

  // Prune from cached banned accounts list
  const cachedList = loadCachedBannedAccounts();
  const filteredBanned = cachedList.filter((item) => {
    if (key && item.key === key) return false;
    if (uid && normalizeUid(item.userId) === uid) return false;
    if (cleanEmail && normalizeEmail(item.email) === cleanEmail) return false;
    if (tgId && normalizeTgId(item.telegramId) === tgId) return false;
    return true;
  });
  saveCachedBannedAccounts(filteredBanned);

  // Also clear ban/block flags on matching student records in local fallback stores
  if (typeof window !== 'undefined') {
    const matchesStudent = (st: any): boolean => {
      if (!st || typeof st !== 'object') return false;
      if (uid && normalizeUid(st.id) === uid) return true;
      if (cleanEmail && normalizeEmail(st.email) === cleanEmail) return true;
      if (tgId && normalizeTgId(st.telegramId) === tgId) return true;
      return false;
    };

    for (const arrKey of ['raad_cached_admin_students', 'raad_persist_admin_students_v1', 'raad_cached_tg_profiles']) {
      try {
        const raw = localStorage.getItem(arrKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          let changed = false;
          const next = parsed.map((st) => {
            if (!matchesStudent(st)) return st;
            const res = clearBanFlagsFromStudentObject(st);
            if (res.changed) changed = true;
            return res.cleaned;
          });
          if (changed) {
            localStorage.setItem(arrKey, JSON.stringify(next));
          }
        }
      } catch {}
    }

    try {
      const accRaw = localStorage.getItem('raad_persist_accounts_v1');
      if (accRaw) {
        const parsed = JSON.parse(accRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          let changed = false;
          for (const [k, st] of Object.entries(parsed)) {
            if (matchesStudent(st)) {
              const res = clearBanFlagsFromStudentObject(st as Record<string, any>);
              if (res.changed) {
                parsed[k] = res.cleaned;
                changed = true;
              }
            }
          }
          if (changed) {
            localStorage.setItem('raad_persist_accounts_v1', JSON.stringify(parsed));
          }
        }
      }
    } catch {}
  }
}

/**
 * Confirms keeping an account banned in local caches without triggering unnecessary Firestore writes.
 */
export function confirmKeepBanInLocalCaches(entry: BannedAccountMetaEntry): BannedAccountMetaEntry {
  const confirmedAt = new Date().toISOString();
  const updatedEntry: BannedAccountMetaEntry = {
    ...entry,
    keptConfirmedAt: confirmedAt,
    keptBannedAfterReset: true,
  };

  const reg = readLocalLifecycle();
  const ts = Date.now();
  if (entry.banType === 'permanent_ban') {
    if (entry.userId) reg.permanentBans.userIds[normalizeUid(entry.userId)] = ts;
    if (entry.email) reg.permanentBans.emails[normalizeEmail(entry.email)] = ts;
    if (entry.telegramId) reg.permanentBans.telegramIds[normalizeTgId(entry.telegramId)] = ts;
  }
  reg.bannedAccountsMeta = reg.bannedAccountsMeta || {};
  reg.bannedAccountsMeta[entry.key] = updatedEntry;
  writeLocalLifecycle(reg);

  const cached = loadCachedBannedAccounts();
  const exists = cached.some((item) => item.key === entry.key);
  const nextCached = exists
    ? cached.map((item) => (item.key === entry.key ? { ...item, ...updatedEntry } : item))
    : [updatedEntry, ...cached];
  saveCachedBannedAccounts(nextCached);
  return updatedEntry;
}

export async function registerStudentLifecycleAction(params: {
  action: StudentLifecycleAction;
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
  name?: string | null;
  reason?: string | null;
}): Promise<number> {
  const ts = Date.now();
  const uid = normalizeUid(params.userId);
  const cleanEmail = normalizeEmail(params.email);
  const tgId = normalizeTgId(params.telegramId);
  const cleanName = String(params.name || '').trim();
  const cleanReason = String(params.reason || 'حذف دائم وحظر من لوحة الإدارة').trim();

  const reg = readLocalLifecycle();
  if (params.action === 'permanent_delete') {
    if (uid) reg.permanentBans.userIds[uid] = ts;
    if (cleanEmail) reg.permanentBans.emails[cleanEmail] = ts;
    if (tgId) reg.permanentBans.telegramIds[tgId] = ts;

    const metaKey = buildBannedAccountKey({ userId: uid, email: cleanEmail, telegramId: tgId });
    if (metaKey) {
      reg.bannedAccountsMeta = reg.bannedAccountsMeta || {};
      const metaEntry: BannedAccountMetaEntry = {
        key: metaKey,
        userId: uid || undefined,
        name: cleanName || undefined,
        email: cleanEmail || undefined,
        telegramId: tgId || undefined,
        banType: 'permanent_ban',
        reason: cleanReason,
        bannedAt: new Date(ts).toISOString(),
        keptBannedAfterReset: true,
        source: 'local',
      };
      reg.bannedAccountsMeta[metaKey] = metaEntry;
      const existingCached = loadCachedBannedAccounts().filter((i) => i.key !== metaKey);
      saveCachedBannedAccounts([metaEntry, ...existingCached]);
    }
  } else {
    if (uid) reg.normalDeletes.userIds[uid] = ts;
    if (cleanEmail) reg.normalDeletes.emails[cleanEmail] = ts;
    if (tgId) reg.normalDeletes.telegramIds[tgId] = ts;
  }
  writeLocalLifecycle(reg);

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    await fetch('/api/admin/student-lifecycle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: params.action,
        userId: uid || undefined,
        email: cleanEmail || undefined,
        telegramId: tgId || undefined,
        name: cleanName || undefined,
        reason: cleanReason,
        timestamp: ts,
      }),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
  } catch {}

  return ts;
}

export function buildStudentTombstoneDocIds(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): string[] {
  const ids = new Set<string>();
  const uid = normalizeUid(params.userId);
  if (uid) ids.add(uid);
  const tgId = normalizeTgId(params.telegramId);
  if (tgId) ids.add(`tg_${tgId}`);
  const cleanEmail = normalizeEmail(params.email);
  if (cleanEmail && !cleanEmail.endsWith('@telegram.user') && !cleanEmail.endsWith('@raad.platform')) {
    ids.add(`email_${cleanEmail.replace(/[@.]/g, '_')}`);
  }
  return Array.from(ids);
}

/**
 * Writes lightweight cross-device Firestore tombstones (`deleted_students/*`) on Normal or Permanent delete
 * so deleted accounts never resurrect from another browser/device even without Express backend routes.
 */
export async function writeFirestoreStudentTombstones(params: {
  action: StudentLifecycleAction;
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
  name?: string | null;
  reason?: string | null;
  deletedAt?: number;
}): Promise<void> {
  if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return;
  }
  const tombIds = buildStudentTombstoneDocIds(params);
  if (tombIds.length === 0) return;

  const ts = params.deletedAt || Date.now();
  const payload = {
    action: params.action,
    mode: params.action,
    deletedAt: ts,
    deletedAtIso: new Date(ts).toISOString(),
    userId: normalizeUid(params.userId) || '',
    email: normalizeEmail(params.email) || '',
    telegramId: normalizeTgId(params.telegramId) || '',
    name: String(params.name || '').trim(),
    reason: String(params.reason || '').trim(),
  };

  await Promise.all(
    tombIds.map((tombId) =>
      runResilientFirestoreWrite(
        () => setDoc(doc(db, 'deleted_students', tombId), payload, { merge: true }),
        OperationType.CREATE,
        `deleted_students/${tombId}`,
        2800
      ).catch(() => null)
    )
  );
}

async function checkRemoteFirestoreTombstones(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }> {
  if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { status: 'ok' };
  }
  const tombIds = buildStudentTombstoneDocIds(params);
  if (tombIds.length === 0) return { status: 'ok' };

  try {
    const snaps = await Promise.all(
      tombIds.map((tombId) =>
        Promise.race([
          getDocFromServer(doc(db, 'deleted_students', tombId)).catch(() =>
            getDoc(doc(db, 'deleted_students', tombId)).catch(() => null)
          ),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
        ])
      )
    );

    let maxNormalDeleteTs = 0;
    let isPermBanned = false;
    const resetMs = LEGACY_BAN_RESET_CUTOFF_MS;

    for (const snap of snaps) {
      if (!snap || !snap.exists()) continue;
      const data = snap.data() as Record<string, any> | undefined;
      if (!data) continue;
      const deletedAtMs = Number(data.deletedAt) || parseIsoTimestampMs(data.deletedAtIso) || 0;
      if (data.action === 'permanent_delete' || data.mode === 'permanent_delete') {
        if (deletedAtMs === 0 || deletedAtMs > resetMs) {
          isPermBanned = true;
          break;
        }
      } else if (data.action === 'normal_delete' || data.mode === 'normal_delete') {
        if (deletedAtMs > maxNormalDeleteTs) {
          maxNormalDeleteTs = deletedAtMs;
        }
      }
    }

    if (isPermBanned) {
      const reg = readLocalLifecycle();
      const ts = Date.now();
      if (params.userId) reg.permanentBans.userIds[normalizeUid(params.userId)] = ts;
      if (params.email) reg.permanentBans.emails[normalizeEmail(params.email)] = ts;
      if (params.telegramId) reg.permanentBans.telegramIds[normalizeTgId(params.telegramId)] = ts;
      writeLocalLifecycle(reg);
      return { status: 'permanently_banned' };
    }

    if (maxNormalDeleteTs > 0) {
      const reg = readLocalLifecycle();
      if (params.userId) reg.normalDeletes.userIds[normalizeUid(params.userId)] = maxNormalDeleteTs;
      if (params.email) reg.normalDeletes.emails[normalizeEmail(params.email)] = maxNormalDeleteTs;
      if (params.telegramId) reg.normalDeletes.telegramIds[normalizeTgId(params.telegramId)] = maxNormalDeleteTs;
      writeLocalLifecycle(reg);
      return { status: 'normal_deleted', deletedAt: maxNormalDeleteTs };
    }
  } catch {}

  return { status: 'ok' };
}

let lifecycleEndpointUnavailable = false;

export async function checkStudentLifecycle(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }> {
  const local = checkLocalStudentLifecycle(params);
  if (local.status === 'permanently_banned') {
    return local;
  }

  let resolved = local;

  if (!lifecycleEndpointUnavailable) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const res = await fetch('/api/student-lifecycle/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: normalizeUid(params.userId) || undefined,
          email: normalizeEmail(params.email) || undefined,
          telegramId: normalizeTgId(params.telegramId) || undefined,
        }),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timer));

      if (res.status === 404 || res.status === 405) {
        lifecycleEndpointUnavailable = true;
      } else if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          lifecycleEndpointUnavailable = true;
        } else {
          const remote = await res.json();
          if (remote?.status === 'permanently_banned') {
            const reg = readLocalLifecycle();
            const ts = Date.now();
            if (params.userId) reg.permanentBans.userIds[normalizeUid(params.userId)] = ts;
            if (params.email) reg.permanentBans.emails[normalizeEmail(params.email)] = ts;
            if (params.telegramId) reg.permanentBans.telegramIds[normalizeTgId(params.telegramId)] = ts;
            writeLocalLifecycle(reg);
            return { status: 'permanently_banned' };
          }
          if (remote?.status === 'normal_deleted' && remote?.deletedAt) {
            const mergedDeletedAt = Math.max(resolved.deletedAt || 0, Number(remote.deletedAt) || 0);
            const reg = readLocalLifecycle();
            if (params.userId) reg.normalDeletes.userIds[normalizeUid(params.userId)] = mergedDeletedAt;
            if (params.email) reg.normalDeletes.emails[normalizeEmail(params.email)] = mergedDeletedAt;
            if (params.telegramId) reg.normalDeletes.telegramIds[normalizeTgId(params.telegramId)] = mergedDeletedAt;
            writeLocalLifecycle(reg);
            resolved = { status: 'normal_deleted', deletedAt: mergedDeletedAt };
          }
        }
      }
    } catch {}
  }

  // Always consult Firestore `deleted_students/*` tombstones when this check runs so Vercel deployments stay synced cross-device
  const tombResult = await checkRemoteFirestoreTombstones(params);
  if (tombResult.status === 'permanently_banned') {
    return tombResult;
  }
  if (tombResult.status === 'normal_deleted') {
    const maxDel = Math.max(resolved.deletedAt || 0, tombResult.deletedAt || 0);
    return { status: 'normal_deleted', deletedAt: maxDel };
  }

  return resolved;
}

/**
 * Completely wipes ALL client-side storage for a deleted student (courses/progress, theme colors,
 * background theme, border radius, IndexedDB mistake folders, exam attempts, Telegram caches, session).
 */
export async function wipeAllClientDataForDeletedStudent(target: {
  id?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): Promise<void> {
  const uid = normalizeUid(target.id);
  const cleanEmail = normalizeEmail(target.email);
  const tgId = normalizeTgId(target.telegramId);

  const candidateIds = Array.from(
    new Set([uid, tgId ? `tg_${tgId}` : '', tgId].filter(Boolean))
  );

  // Purge pending offline/retry Firestore sync entries immediately so deleted user patches/attempts never resurrect
  purgePendingSyncForUser(candidateIds);
  // Purge all client-side «رعد AI» chats, schedules, and cached logs belonging to this student
  purgeAllRaadAiDataForStudent(candidateIds);

  const safeAnnotationPrefixes = candidateIds.map(
    (cid) => `raad_file_ann_v1_${cid.replace(/[^a-zA-Z0-9_-]/g, '_')}_`
  );

  for (const candidateId of candidateIds) {
    await purgeStudentFoldersCompletely(candidateId);
    clearMistakesFolderMap(candidateId);
    clearStudentExamAttempts(candidateId);

    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`raad_lesson_progress_${candidateId}`);
        localStorage.removeItem(`raad_exam_date_${candidateId}`);
        localStorage.removeItem(`raad_student_exam_date_${candidateId}`);
        localStorage.removeItem(`raad_student_exam_start_${candidateId}`);
        localStorage.removeItem(`raad_student_course_theme_${candidateId}`);
        localStorage.removeItem(`${CUSTOM_THEME_HEX_STORAGE_KEY}_${candidateId}`);
        localStorage.removeItem(`${PORTAL_BACKGROUND_STORAGE_KEY}_${candidateId}`);
        localStorage.removeItem(`${PORTAL_CUSTOM_BG_HEX_KEY}_${candidateId}`);
        localStorage.removeItem(`${BORDER_RADIUS_STORAGE_KEY}_${candidateId}`);
        localStorage.removeItem(`raad_exam_theme_manual_mode_${candidateId}`);
        localStorage.removeItem(`${EXAM_SYSTEM_THEMES_STORAGE_KEY}_${candidateId}`);
        localStorage.removeItem(`raad_attachments_placement_user_${candidateId}`);
        localStorage.removeItem(`raad_read_notifications_${candidateId}`);
        localStorage.removeItem(`raad_user_profile_fetched_at_${candidateId}`);
        localStorage.removeItem(`raad_study_bookmark_v2_${candidateId}`);
        try {
          sessionStorage.removeItem(`raad_user_profile_tab_synced_${candidateId}`);
        } catch {}
      } catch {}
    }
  }

  // Delete matching file annotations (localStorage + IndexedDB)
  if (typeof window !== 'undefined' && safeAnnotationPrefixes.length > 0) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && safeAnnotationPrefixes.some((pref) => k.startsWith(pref))) {
          localStorage.removeItem(k);
        }
      }
    } catch {}

    if ('indexedDB' in window) {
      await new Promise<void>((resolve) => {
        try {
          const req = window.indexedDB.open('raad_file_annotations_db_v1', 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains('annotations')) {
              req.result.createObjectStore('annotations');
            }
          };
          req.onsuccess = () => {
            const annDb = req.result;
            try {
              if (!annDb.objectStoreNames.contains('annotations')) {
                annDb.close();
                resolve();
                return;
              }
              const tx = annDb.transaction('annotations', 'readwrite');
              const store = tx.objectStore('annotations');
              const keysReq = store.getAllKeys();
              keysReq.onsuccess = () => {
                const allKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
                allKeys.forEach((keyVal) => {
                  const s = String(keyVal || '');
                  if (safeAnnotationPrefixes.some((pref) => s.startsWith(pref))) {
                    store.delete(keyVal);
                  }
                });
              };
              tx.oncomplete = () => {
                annDb.close();
                resolve();
              };
              tx.onerror = () => {
                annDb.close();
                resolve();
              };
            } catch {
              try {
                annDb.close();
              } catch {}
              resolve();
            }
          };
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }

  removeCachedTelegramUser(tgId || null, uid || null);
  purgePersistentAccountData({
    id: uid || undefined,
    email: cleanEmail || undefined,
    telegramId: tgId || undefined,
  });

  if (typeof window !== 'undefined') {
    try {
      if (tgId) {
        localStorage.removeItem(`raad_student_exam_date_tg_${tgId}`);
        localStorage.removeItem(`raad_student_exam_start_tg_${tgId}`);
        localStorage.removeItem(`raad_read_notifications_tg_${tgId}`);
        localStorage.removeItem(`raad_user_profile_fetched_at_tg_${tgId}`);
      }
      if (cleanEmail) {
        localStorage.removeItem(`raad_student_exam_date_email_${cleanEmail}`);
        localStorage.removeItem(`raad_student_exam_start_email_${cleanEmail}`);
        localStorage.removeItem(`raad_read_notifications_email_${cleanEmail}`);
        localStorage.removeItem(`raad_user_profile_fetched_at_email_${cleanEmail}`);
      }
      localStorage.removeItem('raad_study_bookmark_global_v2');

      // Clear any active auth/student session if it belongs to this deleted student
      const activeIdbSession = readStudentSessionSync();
      if (activeIdbSession) {
        const matchesActiveId = Boolean(uid && activeIdbSession.id === uid);
        const matchesActiveEmail = Boolean(cleanEmail && normalizeEmail(activeIdbSession.email) === cleanEmail);
        const matchesActiveTg = Boolean(tgId && activeIdbSession.telegramId && String(activeIdbSession.telegramId).trim() === tgId);
        if (matchesActiveId || matchesActiveEmail || matchesActiveTg) {
          await clearStudentActiveSessionOnlyAsync();
        }
      }

      ['raad_student_auth_session', 'raad_student_session'].forEach((key) => {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw) as Partial<StudentUser>;
          const matchesId = Boolean(uid && parsed?.id === uid);
          const matchesEmail = Boolean(cleanEmail && normalizeEmail(parsed?.email) === cleanEmail);
          const matchesTg = Boolean(tgId && parsed?.telegramId && String(parsed.telegramId).trim() === tgId);
          if (matchesId || matchesEmail || matchesTg) {
            localStorage.removeItem(key);
          }
        } catch {}
      });

      // Prune from cached admin attempts
      try {
        const attemptsRaw = localStorage.getItem('raad_cached_admin_exam_attempts');
        if (attemptsRaw) {
          const parsedAttempts = JSON.parse(attemptsRaw);
          if (Array.isArray(parsedAttempts)) {
            const candidateSet = new Set(candidateIds);
            const filteredAttempts = parsedAttempts.filter((a: any) => {
              if (!a) return false;
              if (a.userId && candidateSet.has(String(a.userId))) return false;
              if (cleanEmail && normalizeEmail(a.studentEmail) === cleanEmail) return false;
              if (tgId && a.telegramId && String(a.telegramId).trim() === tgId) return false;
              return true;
            });
            localStorage.setItem('raad_cached_admin_exam_attempts', JSON.stringify(filteredAttempts));
          }
        }
      } catch {}

      // Prune from all cached admin students lists (localStorage + IndexedDB)
      const isTargetStudent = (s: Partial<StudentUser> | null | undefined): boolean => {
        if (!s) return false;
        if (uid && s.id === uid) return true;
        if (cleanEmail && normalizeEmail(s.email) === cleanEmail) return true;
        if (tgId && s.telegramId && String(s.telegramId).trim() === tgId) return true;
        return false;
      };

      ['raad_cached_admin_students', 'raad_persist_admin_students_v1'].forEach((dirKey) => {
        try {
          const adminStudentsRaw = localStorage.getItem(dirKey);
          if (!adminStudentsRaw) return;
          const list = JSON.parse(adminStudentsRaw) as StudentUser[];
          if (Array.isArray(list)) {
            localStorage.setItem(dirKey, JSON.stringify(list.filter((s) => !isTargetStudent(s))));
          }
        } catch {}
      });

      try {
        const idbDir = await loadAdminStudentsDirectoryIdb();
        if (idbDir.length > 0) {
          const nextIdbDir = idbDir.filter((s) => !isTargetStudent(s));
          if (nextIdbDir.length !== idbDir.length) {
            await saveAdminStudentsDirectoryIdb(nextIdbDir);
          }
        }
      } catch {}

      // Reset global un-scoped fallback keys so a deleted/new account never inherits leftover preferences
      localStorage.removeItem('raad_student_course_theme_color');
      localStorage.removeItem(CUSTOM_THEME_HEX_STORAGE_KEY);
      localStorage.removeItem(PORTAL_BACKGROUND_STORAGE_KEY);
      localStorage.removeItem(PORTAL_CUSTOM_BG_HEX_KEY);
      localStorage.removeItem(BORDER_RADIUS_STORAGE_KEY);
      localStorage.removeItem('raad_exam_theme_manual_mode');
      localStorage.removeItem(EXAM_SYSTEM_THEMES_STORAGE_KEY);
      localStorage.removeItem(ATTACHMENTS_PLACEMENT_STORAGE_KEY);
      localStorage.removeItem('raad_exam_date');
      localStorage.removeItem('raad_student_exam_date');
      localStorage.removeItem('raad_student_exam_start');
      localStorage.removeItem('raad_cached_selected_section_id');
      localStorage.removeItem('raad_cached_selected_resource_id');
    } catch {}
  }
}

/**
 * Clears all local lifecycle ban/delete records and cached banned accounts (used by full student accounts reset).
 */
export function clearAllLifecycleRegistriesLocal(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_LIFECYCLE_STORAGE_KEY);
    localStorage.setItem(CACHED_BANNED_ACCOUNTS_KEY, JSON.stringify([]));
    localStorage.removeItem(CACHED_BANNED_ACCOUNTS_SYNCED_AT_KEY);
    window.dispatchEvent(new CustomEvent(STUDENT_LIFECYCLE_UPDATED_EVENT));
  } catch {}
}
