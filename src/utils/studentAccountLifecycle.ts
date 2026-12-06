import { clearMistakesFolderMap } from '../mistakesService';
import { StudentUser } from '../types';
import {
  PORTAL_BACKGROUND_STORAGE_KEY,
  PORTAL_CUSTOM_BG_HEX_KEY,
} from './backgroundTheme';
import { BORDER_RADIUS_STORAGE_KEY } from './borderRadiusTheme';
import { CUSTOM_THEME_HEX_STORAGE_KEY } from './courseThemes';
import { clearStudentExamAttempts } from './examAttemptsCache';
import { purgeStudentFoldersCompletely } from './studentFoldersStore';
import { purgePersistentAccountData } from './studentPersistenceFallback';
import { removeCachedTelegramUser } from './telegramUserCache';

export type StudentLifecycleAction = 'normal_delete' | 'permanent_delete';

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
}

const LOCAL_LIFECYCLE_STORAGE_KEY = 'raad_student_lifecycle_local_v1';
export const STUDENT_LIFECYCLE_UPDATED_EVENT = 'raad-student-lifecycle-updated';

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
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

function readLocalLifecycle(): LocalLifecycleRegistry {
  const empty: LocalLifecycleRegistry = {
    permanentBans: { emails: {}, telegramIds: {}, userIds: {} },
    normalDeletes: { emails: {}, telegramIds: {}, userIds: {} },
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

export function checkLocalStudentLifecycle(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): { status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number } {
  const reg = readLocalLifecycle();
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

export async function registerStudentLifecycleAction(params: {
  action: StudentLifecycleAction;
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): Promise<number> {
  const ts = Date.now();
  const uid = normalizeUid(params.userId);
  const cleanEmail = normalizeEmail(params.email);
  const tgId = normalizeTgId(params.telegramId);

  const reg = readLocalLifecycle();
  if (params.action === 'permanent_delete') {
    if (uid) reg.permanentBans.userIds[uid] = ts;
    if (cleanEmail) reg.permanentBans.emails[cleanEmail] = ts;
    if (tgId) reg.permanentBans.telegramIds[tgId] = ts;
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
        timestamp: ts,
      }),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
  } catch {}

  return ts;
}

export async function checkStudentLifecycle(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): Promise<{ status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number }> {
  const local = checkLocalStudentLifecycle(params);
  if (local.status === 'permanently_banned') {
    return local;
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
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

    if (res.ok) {
      const remote = await res.json();
      if (remote?.status === 'permanently_banned') {
        // Mirror permanent ban into local registry for offline speed
        const reg = readLocalLifecycle();
        const ts = Date.now();
        if (params.userId) reg.permanentBans.userIds[normalizeUid(params.userId)] = ts;
        if (params.email) reg.permanentBans.emails[normalizeEmail(params.email)] = ts;
        if (params.telegramId) reg.permanentBans.telegramIds[normalizeTgId(params.telegramId)] = ts;
        writeLocalLifecycle(reg);
        return { status: 'permanently_banned' };
      }
      if (remote?.status === 'normal_deleted' && remote?.deletedAt) {
        const mergedDeletedAt = Math.max(local.deletedAt || 0, Number(remote.deletedAt) || 0);
        const reg = readLocalLifecycle();
        if (params.userId) reg.normalDeletes.userIds[normalizeUid(params.userId)] = mergedDeletedAt;
        if (params.email) reg.normalDeletes.emails[normalizeEmail(params.email)] = mergedDeletedAt;
        if (params.telegramId) reg.normalDeletes.telegramIds[normalizeTgId(params.telegramId)] = mergedDeletedAt;
        writeLocalLifecycle(reg);
        return { status: 'normal_deleted', deletedAt: mergedDeletedAt };
      }
    }
  } catch {}

  return local;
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
    new Set([uid, tgId ? `tg_${tgId}` : ''].filter(Boolean))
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
      } catch {}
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
      // Clear any active auth/student session if it belongs to this deleted student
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

      // Also prune from cached admin students list if present locally
      const adminStudentsRaw = localStorage.getItem('raad_cached_admin_students');
      if (adminStudentsRaw) {
        const list = JSON.parse(adminStudentsRaw) as StudentUser[];
        if (Array.isArray(list)) {
          const filtered = list.filter((s) => {
            if (!s) return false;
            if (uid && s.id === uid) return false;
            if (cleanEmail && normalizeEmail(s.email) === cleanEmail) return false;
            if (tgId && s.telegramId && String(s.telegramId).trim() === tgId) return false;
            return true;
          });
          localStorage.setItem('raad_cached_admin_students', JSON.stringify(filtered));
        }
      }

      // Reset global un-scoped fallback keys so a new account never inherits deleted student's colors/preferences
      localStorage.removeItem('raad_student_course_theme_color');
      localStorage.removeItem(CUSTOM_THEME_HEX_STORAGE_KEY);
      localStorage.removeItem(PORTAL_BACKGROUND_STORAGE_KEY);
      localStorage.removeItem(PORTAL_CUSTOM_BG_HEX_KEY);
      localStorage.removeItem(BORDER_RADIUS_STORAGE_KEY);
      localStorage.removeItem('raad_exam_theme_manual_mode');
      localStorage.removeItem('raad_exam_date');
      localStorage.removeItem('raad_student_exam_date');
      localStorage.removeItem('raad_student_exam_start');
      localStorage.removeItem('raad_cached_selected_resource_id');
    } catch {}
  }
}
