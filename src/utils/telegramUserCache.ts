import { StudentUser } from '../types';

const TG_PROFILES_CACHE_KEY = 'raad_cached_tg_profiles';
const TG_SAVED_ACCOUNTS_KEY = 'raad_saved_telegram_accounts';
const TG_PENDING_SYNC_KEY = 'raad_pending_tg_sync_profiles';
const TG_ORIGINAL_PHOTOS_KEY = 'raad_tg_original_photos_v1';

export function isLikelyTelegramProfilePhotoUrl(url?: string | null): boolean {
  const s = typeof url === 'string' ? url.trim() : '';
  if (!s) return false;
  if (s.startsWith('raad-avatar:')) return false;
  return s.startsWith('https://t.me/') || s.startsWith('https://cdn') || s.startsWith('http://') || s.startsWith('https://') || s.startsWith('data:image/');
}

export function saveTelegramOriginalPhotoUrl(
  telegramId: string | number | undefined | null,
  photoUrl?: string | null
): void {
  if (typeof window === 'undefined' || !telegramId) return;
  const tgKey = String(telegramId).trim();
  const cleanPhoto = typeof photoUrl === 'string' ? photoUrl.trim() : '';
  if (!tgKey || !cleanPhoto || cleanPhoto.startsWith('raad-avatar:')) return;
  // Save if it looks like a real Telegram photo (either http URL or explicit fetched data:image)
  if (!cleanPhoto.startsWith('http://') && !cleanPhoto.startsWith('https://') && !cleanPhoto.startsWith('data:image/')) {
    return;
  }
  const map = readJsonMap<string>(TG_ORIGINAL_PHOTOS_KEY);
  if (map[tgKey] !== cleanPhoto) {
    map[tgKey] = cleanPhoto;
    writeJsonMap(TG_ORIGINAL_PHOTOS_KEY, map);
  }
}

export function getTelegramOriginalPhotoUrl(
  telegramId: string | number | undefined | null
): string {
  if (typeof window === 'undefined' || !telegramId) return '';
  const tgKey = String(telegramId).trim();
  if (!tgKey) return '';
  const map = readJsonMap<string>(TG_ORIGINAL_PHOTOS_KEY);
  const direct = (map[tgKey] || '').trim();
  if (direct) return direct;

  const cached = getCachedTelegramUser(tgKey);
  if (cached?.telegramPhotoUrl) return String(cached.telegramPhotoUrl).trim();
  if (cached?.photoUrl && !String(cached.photoUrl).startsWith('raad-avatar:') && !String(cached.photoUrl).startsWith('data:image/')) {
    return String(cached.photoUrl).trim();
  }
  return '';
}

export interface SavedTelegramAccount {
  id: string | number;
  name: string;
  username?: string;
  photoUrl?: string;
}

function readJsonMap<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, T>;
      }
    }
  } catch {}
  return {};
}

function writeJsonMap<T>(key: string, map: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

export function getCachedTelegramUser(telegramId: string | number): StudentUser | null {
  if (typeof window === 'undefined' || !telegramId) return null;
  const tgKey = String(telegramId).trim();
  if (!tgKey) return null;

  const profiles = readJsonMap<StudentUser>(TG_PROFILES_CACHE_KEY);
  if (profiles[tgKey]) {
    return profiles[tgKey];
  }

  // Also inspect active session & cached admin students list if available locally (0 Firestore reads)
  try {
    const sessRaw = localStorage.getItem('raad_student_auth_session') || localStorage.getItem('raad_student_session');
    if (sessRaw) {
      const sess = JSON.parse(sessRaw) as StudentUser;
      if (sess?.telegramId && String(sess.telegramId) === tgKey) {
        return sess;
      }
    }
  } catch {}

  try {
    const adminStudentsRaw = localStorage.getItem('raad_cached_admin_students');
    if (adminStudentsRaw) {
      const list = JSON.parse(adminStudentsRaw) as StudentUser[];
      if (Array.isArray(list)) {
        const match = list.find((s) => s?.telegramId && String(s.telegramId) === tgKey);
        if (match) return match;
      }
    }
  } catch {}

  return null;
}

export function saveCachedTelegramUser(user: StudentUser): SavedTelegramAccount[] {
  if (typeof window === 'undefined' || !user) return [];
  const tgId = user.telegramId ? String(user.telegramId).trim() : '';
  if (tgId) {
    const rawUserPhoto = (user.photoUrl || user.avatarUrl || '').trim();
    const rawTgPhoto = (user.telegramPhotoUrl || '').trim();
    const storedOriginal =
      rawTgPhoto ||
      (rawUserPhoto && !rawUserPhoto.startsWith('raad-avatar:') && !rawUserPhoto.startsWith('data:image/')
        ? rawUserPhoto
        : getTelegramOriginalPhotoUrl(tgId));
    if (storedOriginal) {
      saveTelegramOriginalPhotoUrl(tgId, storedOriginal);
    }

    const enrichedUser: StudentUser = {
      ...user,
      ...(storedOriginal ? { telegramPhotoUrl: storedOriginal } : {}),
    };

    const profiles = readJsonMap<StudentUser>(TG_PROFILES_CACHE_KEY);
    profiles[tgId] = enrichedUser;
    writeJsonMap(TG_PROFILES_CACHE_KEY, profiles);

    try {
      const newAcc: SavedTelegramAccount = {
        id: tgId,
        name: user.name,
        username: user.telegramUsername || '',
        photoUrl: user.photoUrl || storedOriginal || '',
      };
      const raw = localStorage.getItem(TG_SAVED_ACCOUNTS_KEY);
      const currentList: SavedTelegramAccount[] = raw ? JSON.parse(raw) : [];
      const updated = [newAcc, ...(Array.isArray(currentList) ? currentList : []).filter((a) => String(a.id) !== tgId)];
      localStorage.setItem(TG_SAVED_ACCOUNTS_KEY, JSON.stringify(updated));
      return updated;
    } catch {}
  }
  return [];
}

export function markTelegramUserPendingSync(user: StudentUser): void {
  if (!user?.telegramId) return;
  const tgKey = String(user.telegramId).trim();
  const pending = readJsonMap<StudentUser>(TG_PENDING_SYNC_KEY);
  pending[tgKey] = user;
  writeJsonMap(TG_PENDING_SYNC_KEY, pending);
}

export function clearTelegramUserPendingSync(telegramId: string | number): void {
  const tgKey = String(telegramId).trim();
  if (!tgKey) return;
  const pending = readJsonMap<StudentUser>(TG_PENDING_SYNC_KEY);
  if (pending[tgKey]) {
    delete pending[tgKey];
    writeJsonMap(TG_PENDING_SYNC_KEY, pending);
  }
}

export function getPendingTelegramUserSync(telegramId: string | number): StudentUser | null {
  const tgKey = String(telegramId).trim();
  if (!tgKey) return null;
  const pending = readJsonMap<StudentUser>(TG_PENDING_SYNC_KEY);
  return pending[tgKey] || null;
}

/**
 * Purges all cached Telegram profile/session records for a deleted student
 * so they start completely fresh if they ever sign in again.
 */
export function removeCachedTelegramUser(
  telegramId?: string | number | null,
  userId?: string | null
): SavedTelegramAccount[] {
  if (typeof window === 'undefined') return [];
  const tgKey = telegramId ? String(telegramId).trim() : '';
  const targetUid = userId ? String(userId).trim() : '';

  try {
    const profiles = readJsonMap<StudentUser>(TG_PROFILES_CACHE_KEY);
    let profilesChanged = false;
    if (tgKey && profiles[tgKey]) {
      delete profiles[tgKey];
      profilesChanged = true;
    }
    if (targetUid) {
      for (const [k, v] of Object.entries(profiles)) {
        if (v?.id === targetUid) {
          delete profiles[k];
          profilesChanged = true;
        }
      }
    }
    if (profilesChanged) {
      writeJsonMap(TG_PROFILES_CACHE_KEY, profiles);
    }
  } catch {}

  if (tgKey) {
    clearTelegramUserPendingSync(tgKey);
    try {
      const photosMap = readJsonMap<string>(TG_ORIGINAL_PHOTOS_KEY);
      if (photosMap[tgKey]) {
        delete photosMap[tgKey];
        writeJsonMap(TG_ORIGINAL_PHOTOS_KEY, photosMap);
      }
    } catch {}
  }

  // Clear active local sessions if they belong to the deleted user
  try {
    const keysToCheck = ['raad_student_auth_session', 'raad_student_session'];
    keysToCheck.forEach((storageKey) => {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as Partial<StudentUser>;
        const matchesId = Boolean(targetUid && parsed?.id === targetUid);
        const matchesTg = Boolean(tgKey && parsed?.telegramId && String(parsed.telegramId) === tgKey);
        if (matchesId || matchesTg) {
          localStorage.removeItem(storageKey);
        }
      } catch {}
    });
    if (targetUid) {
      localStorage.removeItem(`raad_lesson_progress_${targetUid}`);
    }
    if (tgKey) {
      localStorage.removeItem(`raad_lesson_progress_tg_${tgKey}`);
    }
    localStorage.removeItem('raad_cached_selected_resource_id');
  } catch {}

  try {
    const raw = localStorage.getItem(TG_SAVED_ACCOUNTS_KEY);
    const currentList: SavedTelegramAccount[] = raw ? JSON.parse(raw) : [];
    const filtered = Array.isArray(currentList)
      ? currentList.filter((a) => !tgKey || String(a.id) !== tgKey)
      : [];
    localStorage.setItem(TG_SAVED_ACCOUNTS_KEY, JSON.stringify(filtered));
    return filtered;
  } catch {}

  return [];
}

export function buildFallbackTelegramUser(params: {
  telegramId: string | number;
  name?: string;
  username?: string;
  photoUrl?: string;
  existing?: StudentUser | null;
  forceFresh?: boolean;
}): StudentUser {
  const telegramIdStr = String(params.telegramId).trim();
  const existing = params.forceFresh ? null : (params.existing || getCachedTelegramUser(telegramIdStr));
  const nowIso = new Date().toISOString();
  const incomingPhoto = (params.photoUrl || '').trim();
  if (incomingPhoto && !incomingPhoto.startsWith('raad-avatar:')) {
    saveTelegramOriginalPhotoUrl(telegramIdStr, incomingPhoto);
  }
  const savedOriginal = incomingPhoto && !incomingPhoto.startsWith('raad-avatar:') && !incomingPhoto.startsWith('data:image/')
    ? incomingPhoto
    : (existing?.telegramPhotoUrl || getTelegramOriginalPhotoUrl(telegramIdStr) || '');

  if (existing) {
    const existingPhoto = (existing.photoUrl || existing.avatarUrl || '').trim();
    const hasCustomLocal =
      existingPhoto.startsWith('raad-avatar:') || existingPhoto.startsWith('data:image/');
    const resolvedPhoto = hasCustomLocal
      ? existingPhoto
      : incomingPhoto || existingPhoto || savedOriginal;
    return {
      ...existing,
      authProvider: 'telegram',
      name: existing.name || params.name || `طالب_${telegramIdStr}`,
      telegramId: telegramIdStr,
      telegramUsername: params.username || existing.telegramUsername || '',
      photoUrl: resolvedPhoto,
      ...(savedOriginal ? { telegramPhotoUrl: savedOriginal } : {}),
      lastLoginAt: nowIso,
    };
  }

  const freshId = params.forceFresh ? `tg_${telegramIdStr}_${Date.now()}` : `tg_${telegramIdStr}`;

  return {
    id: freshId,
    authProvider: 'telegram',
    name: params.name || (params.username ? params.username : `طالب_${telegramIdStr}`),
    email: params.username ? `${params.username.toLowerCase()}@telegram.raad` : `tg_${telegramIdStr}@telegram.raad`,
    password: `tg_${telegramIdStr}_pass`,
    telegramId: telegramIdStr,
    telegramUsername: params.username || '',
    photoUrl: incomingPhoto,
    ...(savedOriginal ? { telegramPhotoUrl: savedOriginal } : {}),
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
}
