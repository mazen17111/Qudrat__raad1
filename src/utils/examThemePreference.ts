import { ExamSystemType } from '../types';

export type ExamThemeMode = 'dark' | 'light';

export const EXAM_THEME_MANUAL_STORAGE_KEY = 'raad_exam_theme_manual_mode';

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

/**
 * Reads student's manually chosen exam theme from browser localStorage (0 Firestore calls).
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

/**
 * Saves student's manual exam theme choice in browser localStorage (0 Firestore calls).
 */
export function saveManualExamTheme(mode: ExamThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXAM_THEME_MANUAL_STORAGE_KEY, mode);
  } catch {}
}

/**
 * Clears manual override so automatic smart selection per system takes effect again.
 */
export function clearManualExamTheme(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(EXAM_THEME_MANUAL_STORAGE_KEY);
  } catch {}
}

/**
 * Resolves final exam theme mode: manual localStorage preference takes priority,
 * otherwise falls back to Smart Auto-Selection for the selected exam system.
 */
export function resolveExamTheme(
  system: ExamSystemType,
  platformIsDarkMode: boolean
): { mode: ExamThemeMode; isManual: boolean } {
  const manual = loadManualExamTheme();
  if (manual) {
    return { mode: manual, isManual: true };
  }
  return {
    mode: getAutoExamThemeForSystem(system, platformIsDarkMode),
    isManual: false,
  };
}
