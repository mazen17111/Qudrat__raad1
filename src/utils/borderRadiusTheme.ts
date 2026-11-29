export type BorderRadiusStyle = 'rounded' | 'sharp';

export const BORDER_RADIUS_STORAGE_KEY = 'raad_platform_border_radius';

export function normalizeBorderRadiusStyle(value: unknown): BorderRadiusStyle {
  return value === 'sharp' ? 'sharp' : 'rounded';
}

export function loadSavedBorderRadiusStyle(): BorderRadiusStyle {
  if (typeof window === 'undefined') return 'rounded';
  try {
    const saved = localStorage.getItem(BORDER_RADIUS_STORAGE_KEY);
    return normalizeBorderRadiusStyle(saved);
  } catch {
    return 'rounded';
  }
}

export function applyBorderRadiusStyleToDocument(style: BorderRadiusStyle): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeBorderRadiusStyle(style);
  const root = document.documentElement;
  root.classList.toggle('radius-rounded', normalized === 'rounded');
  root.classList.toggle('radius-sharp', normalized === 'sharp');
  root.dataset.borderRadius = normalized;
}

export function saveAndApplyBorderRadiusStyle(style: BorderRadiusStyle): BorderRadiusStyle {
  const normalized = normalizeBorderRadiusStyle(style);
  try {
    localStorage.setItem(BORDER_RADIUS_STORAGE_KEY, normalized);
  } catch {}
  applyBorderRadiusStyleToDocument(normalized);
  return normalized;
}
