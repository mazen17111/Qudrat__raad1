import { ExamSystemType } from '../types';

export type ExamThemeMode = 'dark' | 'light';

export const EXAM_THEME_MANUAL_STORAGE_KEY = 'raad_exam_theme_manual_mode';
export const EXAM_SYSTEM_THEMES_STORAGE_KEY = 'raad_exam_system_themes_v2';
export const PREFERRED_EXAM_SYSTEM_STORAGE_KEY = 'raad_preferred_exam_system_v1';

/**
 * Smart default theme per exam system when student has not manually saved a preference:
 * - نظام نمر (nimr) -> الوضع الليلي ('dark')
 * - النظام الأزرق (blue) -> الوضع النهاري ('light')
 * - النظام الافتراضي (standard) -> يتبع وضع المنصة العام
 */
export function getAutoExamThemeForSystem(
  system: ExamSystemType,
  platformIsDarkMode: boolean
): ExamThemeMode {
  if (system === 'nimr') return 'dark';
  if (system === 'blue') return 'light';
  return platformIsDarkMode ? 'dark' : 'light';
}

function getScopedStorageKey(userId?: string): string {
  const cleanId = typeof userId === 'string' ? userId.trim() : '';
  return cleanId ? `${EXAM_SYSTEM_THEMES_STORAGE_KEY}_${cleanId}` : EXAM_SYSTEM_THEMES_STORAGE_KEY;
}

function sanitizeThemeMap(raw: unknown): Partial<Record<ExamSystemType, ExamThemeMode>> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<Record<ExamSystemType, ExamThemeMode>> = {};
  for (const sys of ['nimr', 'blue', 'standard'] as const) {
    if (obj[sys] === 'dark' || obj[sys] === 'light') {
      out[sys] = obj[sys] as ExamThemeMode;
    }
  }
  return out;
}

/**
 * Reads per-system theme overrides from localStorage & optional remote user map.
 */
export function loadExamSystemThemesMap(
  userId?: string,
  remoteMap?: Partial<Record<ExamSystemType, ExamThemeMode>>
): Partial<Record<ExamSystemType, ExamThemeMode>> {
  const remoteClean = sanitizeThemeMap(remoteMap);
  if (typeof window === 'undefined') return remoteClean;
  try {
    let localRaw: Partial<Record<ExamSystemType, ExamThemeMode>> = {};
    if (userId) {
      const scoped = window.localStorage.getItem(getScopedStorageKey(userId));
      if (scoped) localRaw = { ...localRaw, ...sanitizeThemeMap(JSON.parse(scoped)) };
    }
    const globalRaw = window.localStorage.getItem(EXAM_SYSTEM_THEMES_STORAGE_KEY);
    if (globalRaw) {
      localRaw = { ...sanitizeThemeMap(JSON.parse(globalRaw)), ...localRaw };
    }
    return { ...remoteClean, ...localRaw };
  } catch {
    return remoteClean;
  }
}

/**
 * Resolves full per-system dark/light map for all 3 exam systems simultaneously.
 */
export function resolveAllExamSystemThemes(
  platformIsDarkMode: boolean,
  userId?: string,
  remoteMap?: Partial<Record<ExamSystemType, ExamThemeMode>>
): Record<ExamSystemType, ExamThemeMode> {
  const overrides = loadExamSystemThemesMap(userId, remoteMap);
  return {
    nimr: overrides.nimr ?? getAutoExamThemeForSystem('nimr', platformIsDarkMode),
    blue: overrides.blue ?? getAutoExamThemeForSystem('blue', platformIsDarkMode),
    standard: overrides.standard ?? getAutoExamThemeForSystem('standard', platformIsDarkMode),
  };
}

/**
 * Saves an independent dark/light preference for a specific exam system (nimr | blue | standard).
 */
export function saveExamSystemThemeForSystem(
  system: ExamSystemType,
  mode: ExamThemeMode,
  userId?: string
): Partial<Record<ExamSystemType, ExamThemeMode>> {
  const current = loadExamSystemThemesMap(userId);
  const next: Partial<Record<ExamSystemType, ExamThemeMode>> = {
    ...current,
    [system]: mode,
  };
  if (typeof window !== 'undefined') {
    try {
      const json = JSON.stringify(next);
      window.localStorage.setItem(EXAM_SYSTEM_THEMES_STORAGE_KEY, json);
      if (userId) {
        window.localStorage.setItem(getScopedStorageKey(userId), json);
      }
    } catch {}
  }
  return next;
}

/**
 * Reads legacy manual exam theme from localStorage (0 Firestore calls).
 */
export function loadManualExamTheme(): ExamThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(EXAM_THEME_MANUAL_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light') {
      return raw;
    }
  } catch {}
  return null;
}

export function saveManualExamTheme(mode: ExamThemeMode, system?: ExamSystemType, userId?: string): void {
  if (system) {
    saveExamSystemThemeForSystem(system, mode, userId);
    return;
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXAM_THEME_MANUAL_STORAGE_KEY, mode);
  } catch {}
}

export function clearManualExamTheme(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(EXAM_THEME_MANUAL_STORAGE_KEY);
    window.localStorage.removeItem(EXAM_SYSTEM_THEMES_STORAGE_KEY);
  } catch {}
}

/**
 * Resolves final exam theme mode: per-system saved choice takes priority,
 * then legacy manual choice, otherwise smart auto-selection for that system.
 */
export function resolveExamTheme(
  system: ExamSystemType,
  platformIsDarkMode: boolean,
  userId?: string,
  remoteMap?: Partial<Record<ExamSystemType, ExamThemeMode>>
): { mode: ExamThemeMode; isManual: boolean } {
  const overrides = loadExamSystemThemesMap(userId, remoteMap);
  if (overrides[system]) {
    return { mode: overrides[system]!, isManual: true };
  }
  const legacyManual = loadManualExamTheme();
  if (legacyManual) {
    return { mode: legacyManual, isManual: true };
  }
  return {
    mode: getAutoExamThemeForSystem(system, platformIsDarkMode),
    isManual: false,
  };
}

function getPreferredSystemKey(userId?: string): string {
  const cleanId = typeof userId === 'string' ? userId.trim() : '';
  return cleanId ? `${PREFERRED_EXAM_SYSTEM_STORAGE_KEY}_${cleanId}` : PREFERRED_EXAM_SYSTEM_STORAGE_KEY;
}

/**
 * Loads the student's preferred exam system from localStorage (defaults to 'nimr').
 */
export function loadPreferredExamSystem(userId?: string): ExamSystemType {
  if (typeof window === 'undefined') return 'nimr';
  try {
    if (userId) {
      const scoped = window.localStorage.getItem(getPreferredSystemKey(userId));
      if (scoped === 'nimr' || scoped === 'blue' || scoped === 'standard') {
        return scoped;
      }
    }
    const globalVal = window.localStorage.getItem(PREFERRED_EXAM_SYSTEM_STORAGE_KEY);
    if (globalVal === 'nimr' || globalVal === 'blue' || globalVal === 'standard') {
      return globalVal;
    }
  } catch {}
  return 'nimr';
}

/**
 * Saves the student's preferred exam system locally without any Firestore read/write.
 */
export function savePreferredExamSystem(system: ExamSystemType, userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERRED_EXAM_SYSTEM_STORAGE_KEY, system);
    if (userId) {
      window.localStorage.setItem(getPreferredSystemKey(userId), system);
    }
  } catch {}
}

