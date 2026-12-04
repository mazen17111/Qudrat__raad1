export type PortalBackgroundTheme =
  | 'natural'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'graphite'
  | 'custom';

export interface PortalBackgroundOption {
  id: PortalBackgroundTheme;
  label: string;
  shortLabel: string;
  darkBackground: string;
  lightBackground: string;
  swatchDark: string;
  swatchLight: string;
  motifColorDark: string;
  motifColorLight: string;
  glowPrimaryDark: string;
  glowSecondaryDark: string;
  glowPrimaryLight: string;
  glowSecondaryLight: string;
}

export const PORTAL_BACKGROUND_STORAGE_KEY = 'raad_platform_background_theme';
export const PORTAL_CUSTOM_BG_HEX_KEY = 'raad_platform_custom_bg_hex';
export const DEFAULT_CUSTOM_BACKGROUND_HEX = '#1e3a5f';

export function normalizeBackgroundHex(value: unknown, fallback = DEFAULT_CUSTOM_BACKGROUND_HEX): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeBackgroundHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function adjustHexTone(hex: string, delta: number): string {
  const { r, g, b } = hexToRgb(hex);
  if (delta >= 0) {
    return rgbToHex(
      r + (255 - r) * delta,
      g + (255 - g) * delta,
      b + (255 - b) * delta
    );
  }
  const factor = 1 + delta;
  return rgbToHex(r * factor, g * factor, b * factor);
}

export function getHexRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function buildCustomBackgroundResolvedStyle(customHex?: string): {
  hex: string;
  isLightSurface: boolean;
  backgroundStyle: string;
  motifColor: string;
  glowPrimary: string;
  glowSecondary: string;
} {
  const hex = normalizeBackgroundHex(customHex);
  const lum = getHexRelativeLuminance(hex);
  const isLightSurface = lum > 0.45;
  const { r, g, b } = hexToRgb(hex);

  const depthStart = isLightSurface ? adjustHexTone(hex, 0.14) : adjustHexTone(hex, -0.22);
  const depthMid = hex;
  const depthEnd = isLightSurface ? adjustHexTone(hex, -0.06) : adjustHexTone(hex, -0.32);

  const backgroundStyle = `linear-gradient(155deg, ${depthStart} 0%, ${depthMid} 52%, ${depthEnd} 100%)`;

  const motifColor = isLightSurface
    ? `rgba(${Math.max(15, Math.round(r * 0.28))}, ${Math.max(23, Math.round(g * 0.28))}, ${Math.max(42, Math.round(b * 0.34))}, 0.16)`
    : `rgba(${Math.min(255, Math.round(r + (255 - r) * 0.65))}, ${Math.min(255, Math.round(g + (255 - g) * 0.65))}, ${Math.min(255, Math.round(b + (255 - b) * 0.65))}, 0.2)`;

  const glowPrimary = isLightSurface
    ? `rgba(255, 255, 255, 0.36)`
    : `rgba(${Math.min(255, r + 60)}, ${Math.min(255, g + 60)}, ${Math.min(255, b + 60)}, 0.18)`;

  const glowSecondary = isLightSurface
    ? `rgba(${r}, ${g}, ${b}, 0.18)`
    : `rgba(${Math.min(255, r + 40)}, ${Math.min(255, g + 40)}, ${Math.min(255, b + 40)}, 0.13)`;

  return {
    hex,
    isLightSurface,
    backgroundStyle,
    motifColor,
    glowPrimary,
    glowSecondary,
  };
}

export const PORTAL_BACKGROUND_OPTIONS: PortalBackgroundOption[] = [
  {
    id: 'natural',
    label: 'الطبيعي (الافتراضي)',
    shortLabel: 'الطبيعي',
    darkBackground: 'linear-gradient(160deg, #161b24 0%, #181d26 52%, #131820 100%)',
    lightBackground: 'linear-gradient(160deg, #f8fafc 0%, #f1f5f9 55%, #f8fafc 100%)',
    swatchDark: 'linear-gradient(135deg, #334155 0%, #1e293b 100%)',
    swatchLight: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%)',
    motifColorDark: 'rgba(148, 163, 184, 0.16)',
    motifColorLight: 'rgba(51, 65, 85, 0.12)',
    glowPrimaryDark: 'rgba(56, 189, 248, 0.08)',
    glowSecondaryDark: 'rgba(99, 102, 241, 0.07)',
    glowPrimaryLight: 'rgba(14, 165, 233, 0.08)',
    glowSecondaryLight: 'rgba(100, 116, 139, 0.07)',
  },
  {
    id: 'sky',
    label: 'أزرق سماوي',
    shortLabel: 'سماوي',
    darkBackground: 'linear-gradient(155deg, #0b192c 0%, #102542 52%, #091526 100%)',
    lightBackground: 'linear-gradient(155deg, #eff6ff 0%, #dbeafe 55%, #f0f9ff 100%)',
    swatchDark: 'linear-gradient(135deg, #0284c7 0%, #1d4ed8 100%)',
    swatchLight: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
    motifColorDark: 'rgba(56, 189, 248, 0.2)',
    motifColorLight: 'rgba(3, 105, 161, 0.15)',
    glowPrimaryDark: 'rgba(14, 165, 233, 0.15)',
    glowSecondaryDark: 'rgba(59, 130, 246, 0.12)',
    glowPrimaryLight: 'rgba(56, 189, 248, 0.16)',
    glowSecondaryLight: 'rgba(59, 130, 246, 0.12)',
  },
  {
    id: 'emerald',
    label: 'أخضر هادئ',
    shortLabel: 'أخضر',
    darkBackground: 'linear-gradient(155deg, #071e1a 0%, #0d2e27 52%, #061714 100%)',
    lightBackground: 'linear-gradient(155deg, #ecfdf5 0%, #d1fae5 55%, #f0fdf4 100%)',
    swatchDark: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
    swatchLight: 'linear-gradient(135deg, #34d399 0%, #059669 100%)',
    motifColorDark: 'rgba(52, 211, 153, 0.19)',
    motifColorLight: 'rgba(4, 120, 87, 0.14)',
    glowPrimaryDark: 'rgba(16, 185, 129, 0.14)',
    glowSecondaryDark: 'rgba(20, 184, 166, 0.11)',
    glowPrimaryLight: 'rgba(16, 185, 129, 0.15)',
    glowSecondaryLight: 'rgba(20, 184, 166, 0.11)',
  },
  {
    id: 'amber',
    label: 'كريمي دافئ',
    shortLabel: 'دافئ',
    darkBackground: 'linear-gradient(155deg, #1e1810 0%, #2a2115 52%, #19140d 100%)',
    lightBackground: 'linear-gradient(155deg, #fffbeb 0%, #fef3c7 55%, #fff9eb 100%)',
    swatchDark: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
    swatchLight: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)',
    motifColorDark: 'rgba(251, 191, 36, 0.18)',
    motifColorLight: 'rgba(180, 83, 9, 0.14)',
    glowPrimaryDark: 'rgba(245, 158, 11, 0.13)',
    glowSecondaryDark: 'rgba(234, 88, 12, 0.1)',
    glowPrimaryLight: 'rgba(245, 158, 11, 0.15)',
    glowSecondaryLight: 'rgba(217, 119, 6, 0.11)',
  },
  {
    id: 'violet',
    label: 'بنفسجي هادئ',
    shortLabel: 'بنفسجي',
    darkBackground: 'linear-gradient(155deg, #161229 0%, #221b3d 52%, #120f21 100%)',
    lightBackground: 'linear-gradient(155deg, #f5f3ff 0%, #ede9fe 55%, #faf5ff 100%)',
    swatchDark: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
    swatchLight: 'linear-gradient(135deg, #a78bfa 0%, #7c3aed 100%)',
    motifColorDark: 'rgba(167, 139, 250, 0.2)',
    motifColorLight: 'rgba(109, 40, 217, 0.14)',
    glowPrimaryDark: 'rgba(139, 92, 246, 0.15)',
    glowSecondaryDark: 'rgba(99, 102, 241, 0.12)',
    glowPrimaryLight: 'rgba(139, 92, 246, 0.15)',
    glowSecondaryLight: 'rgba(168, 85, 247, 0.11)',
  },
  {
    id: 'rose',
    label: 'وردي ناعم',
    shortLabel: 'وردي',
    darkBackground: 'linear-gradient(155deg, #24121b 0%, #331926 52%, #1d0e16 100%)',
    lightBackground: 'linear-gradient(155deg, #fff1f2 0%, #ffe4e6 55%, #fff5f6 100%)',
    swatchDark: 'linear-gradient(135deg, #f43f5e 0%, #be185d 100%)',
    swatchLight: 'linear-gradient(135deg, #fb7185 0%, #e11d48 100%)',
    motifColorDark: 'rgba(251, 113, 133, 0.19)',
    motifColorLight: 'rgba(190, 24, 93, 0.14)',
    glowPrimaryDark: 'rgba(244, 63, 94, 0.14)',
    glowSecondaryDark: 'rgba(236, 72, 153, 0.11)',
    glowPrimaryLight: 'rgba(244, 63, 94, 0.14)',
    glowSecondaryLight: 'rgba(236, 72, 153, 0.1)',
  },
  {
    id: 'graphite',
    label: 'رمادي أنيق',
    shortLabel: 'رمادي',
    darkBackground: 'linear-gradient(155deg, #1b1e24 0%, #242831 52%, #171a1f 100%)',
    lightBackground: 'linear-gradient(155deg, #f1f5f9 0%, #e2e8f0 55%, #f1f5f9 100%)',
    swatchDark: 'linear-gradient(135deg, #64748b 0%, #334155 100%)',
    swatchLight: 'linear-gradient(135deg, #94a3b8 0%, #475569 100%)',
    motifColorDark: 'rgba(203, 213, 225, 0.16)',
    motifColorLight: 'rgba(51, 65, 85, 0.14)',
    glowPrimaryDark: 'rgba(148, 163, 184, 0.11)',
    glowSecondaryDark: 'rgba(100, 116, 139, 0.09)',
    glowPrimaryLight: 'rgba(100, 116, 139, 0.12)',
    glowSecondaryLight: 'rgba(71, 85, 105, 0.09)',
  },
];

const VALID_BACKGROUND_THEMES: PortalBackgroundTheme[] = [
  ...PORTAL_BACKGROUND_OPTIONS.map((o) => o.id),
  'custom',
];

export function normalizeBackgroundTheme(value: unknown): PortalBackgroundTheme {
  if (typeof value === 'string' && VALID_BACKGROUND_THEMES.includes(value as PortalBackgroundTheme)) {
    return value as PortalBackgroundTheme;
  }
  return 'natural';
}

function getPerUserBgStorageKey(userId: string): string {
  return `${PORTAL_BACKGROUND_STORAGE_KEY}_${userId}`;
}

function getPerUserCustomBgHexKey(userId: string): string {
  return `${PORTAL_CUSTOM_BG_HEX_KEY}_${userId}`;
}

export function loadSavedBackgroundTheme(userId?: string | null): PortalBackgroundTheme {
  if (typeof window === 'undefined') return 'natural';
  try {
    if (userId) {
      const perUser = localStorage.getItem(getPerUserBgStorageKey(userId));
      return perUser ? normalizeBackgroundTheme(perUser) : 'natural';
    }
    const globalSaved = localStorage.getItem(PORTAL_BACKGROUND_STORAGE_KEY);
    return normalizeBackgroundTheme(globalSaved);
  } catch {
    return 'natural';
  }
}

export function saveBackgroundTheme(
  theme: PortalBackgroundTheme,
  userId?: string | null
): PortalBackgroundTheme {
  const normalized = normalizeBackgroundTheme(theme);
  try {
    localStorage.setItem(PORTAL_BACKGROUND_STORAGE_KEY, normalized);
    if (userId) {
      localStorage.setItem(getPerUserBgStorageKey(userId), normalized);
    }
  } catch {}
  return normalized;
}

export function loadSavedCustomBackgroundHex(userId?: string | null): string {
  if (typeof window === 'undefined') return DEFAULT_CUSTOM_BACKGROUND_HEX;
  try {
    if (userId) {
      const perUser = localStorage.getItem(getPerUserCustomBgHexKey(userId));
      return perUser ? normalizeBackgroundHex(perUser) : DEFAULT_CUSTOM_BACKGROUND_HEX;
    }
    const globalSaved = localStorage.getItem(PORTAL_CUSTOM_BG_HEX_KEY);
    return normalizeBackgroundHex(globalSaved);
  } catch {
    return DEFAULT_CUSTOM_BACKGROUND_HEX;
  }
}

export function saveCustomBackgroundHex(hex: string, userId?: string | null): string {
  const normalized = normalizeBackgroundHex(hex);
  try {
    localStorage.setItem(PORTAL_CUSTOM_BG_HEX_KEY, normalized);
    if (userId) {
      localStorage.setItem(getPerUserCustomBgHexKey(userId), normalized);
    }
  } catch {}
  return normalized;
}

export function getBackgroundOption(theme?: PortalBackgroundTheme): PortalBackgroundOption {
  if (theme === 'custom') {
    return {
      ...PORTAL_BACKGROUND_OPTIONS[0],
      id: 'custom',
      label: 'لون مخصص',
      shortLabel: 'مخصص',
    };
  }
  return (
    PORTAL_BACKGROUND_OPTIONS.find((opt) => opt.id === theme) || PORTAL_BACKGROUND_OPTIONS[0]
  );
}

export interface BackgroundSurfacePalette {
  tone: 'dark' | 'light';
  barBg: string;
  barBorder: string;
  menuBg: string;
  menuElevatedBg: string;
  menuItemBg: string;
  menuBorder: string;
  dividerColor: string;
  textPrimary: string;
  textSecondary: string;
  accentText: string;
}

const PRESET_SURFACE_PALETTES: Record<
  Exclude<PortalBackgroundTheme, 'natural' | 'custom'>,
  { dark: BackgroundSurfacePalette; light: BackgroundSurfacePalette }
> = {
  sky: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(11, 27, 48, 0.92)',
      barBorder: 'rgba(56, 189, 248, 0.25)',
      menuBg: 'rgba(15, 36, 65, 0.88)',
      menuElevatedBg: 'rgba(18, 43, 77, 0.96)',
      menuItemBg: 'rgba(22, 52, 92, 0.72)',
      menuBorder: 'rgba(56, 189, 248, 0.26)',
      dividerColor: 'rgba(56, 189, 248, 0.18)',
      textPrimary: '#f8fafc',
      textSecondary: '#bae6fd',
      accentText: '#38bdf8',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(222, 238, 255, 0.92)',
      barBorder: 'rgba(14, 165, 233, 0.28)',
      menuBg: 'rgba(232, 243, 255, 0.9)',
      menuElevatedBg: 'rgba(240, 247, 255, 0.97)',
      menuItemBg: 'rgba(213, 233, 254, 0.76)',
      menuBorder: 'rgba(14, 165, 233, 0.26)',
      dividerColor: 'rgba(14, 165, 233, 0.2)',
      textPrimary: '#0c1e35',
      textSecondary: '#1e3a5f',
      accentText: '#0369a1',
    },
  },
  emerald: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(8, 33, 28, 0.92)',
      barBorder: 'rgba(52, 211, 153, 0.25)',
      menuBg: 'rgba(12, 44, 37, 0.88)',
      menuElevatedBg: 'rgba(15, 54, 46, 0.96)',
      menuItemBg: 'rgba(18, 63, 53, 0.72)',
      menuBorder: 'rgba(52, 211, 153, 0.26)',
      dividerColor: 'rgba(52, 211, 153, 0.18)',
      textPrimary: '#f8fafc',
      textSecondary: '#a7f3d0',
      accentText: '#34d399',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(215, 250, 234, 0.92)',
      barBorder: 'rgba(16, 185, 129, 0.28)',
      menuBg: 'rgba(229, 252, 241, 0.9)',
      menuElevatedBg: 'rgba(239, 253, 246, 0.97)',
      menuItemBg: 'rgba(204, 247, 226, 0.76)',
      menuBorder: 'rgba(16, 185, 129, 0.26)',
      dividerColor: 'rgba(16, 185, 129, 0.2)',
      textPrimary: '#062c22',
      textSecondary: '#114a3a',
      accentText: '#047857',
    },
  },
  amber: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(33, 26, 17, 0.92)',
      barBorder: 'rgba(251, 191, 36, 0.24)',
      menuBg: 'rgba(42, 33, 21, 0.88)',
      menuElevatedBg: 'rgba(52, 41, 26, 0.96)',
      menuItemBg: 'rgba(61, 48, 30, 0.72)',
      menuBorder: 'rgba(251, 191, 36, 0.25)',
      dividerColor: 'rgba(251, 191, 36, 0.18)',
      textPrimary: '#fffbeb',
      textSecondary: '#fde68a',
      accentText: '#fbbf24',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(254, 242, 198, 0.92)',
      barBorder: 'rgba(217, 119, 6, 0.26)',
      menuBg: 'rgba(255, 247, 219, 0.9)',
      menuElevatedBg: 'rgba(255, 251, 235, 0.97)',
      menuItemBg: 'rgba(253, 237, 184, 0.76)',
      menuBorder: 'rgba(217, 119, 6, 0.25)',
      dividerColor: 'rgba(217, 119, 6, 0.2)',
      textPrimary: '#362309',
      textSecondary: '#5c3b0e',
      accentText: '#b45309',
    },
  },
  violet: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(24, 19, 45, 0.92)',
      barBorder: 'rgba(167, 139, 250, 0.25)',
      menuBg: 'rgba(33, 26, 60, 0.88)',
      menuElevatedBg: 'rgba(42, 33, 76, 0.96)',
      menuItemBg: 'rgba(50, 39, 89, 0.72)',
      menuBorder: 'rgba(167, 139, 250, 0.26)',
      dividerColor: 'rgba(167, 139, 250, 0.18)',
      textPrimary: '#f8fafc',
      textSecondary: '#ddd6fe',
      accentText: '#a78bfa',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(235, 230, 254, 0.92)',
      barBorder: 'rgba(124, 58, 237, 0.25)',
      menuBg: 'rgba(243, 240, 255, 0.9)',
      menuElevatedBg: 'rgba(248, 246, 255, 0.97)',
      menuItemBg: 'rgba(230, 224, 254, 0.76)',
      menuBorder: 'rgba(124, 58, 237, 0.24)',
      dividerColor: 'rgba(124, 58, 237, 0.18)',
      textPrimary: '#24144b',
      textSecondary: '#3b2473',
      accentText: '#6d28d9',
    },
  },
  rose: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(39, 19, 29, 0.92)',
      barBorder: 'rgba(251, 113, 133, 0.24)',
      menuBg: 'rgba(50, 24, 37, 0.88)',
      menuElevatedBg: 'rgba(63, 30, 47, 0.96)',
      menuItemBg: 'rgba(74, 35, 55, 0.72)',
      menuBorder: 'rgba(251, 113, 133, 0.25)',
      dividerColor: 'rgba(251, 113, 133, 0.18)',
      textPrimary: '#fff1f2',
      textSecondary: '#fecdd3',
      accentText: '#fb7185',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(255, 226, 229, 0.92)',
      barBorder: 'rgba(225, 29, 72, 0.24)',
      menuBg: 'rgba(255, 237, 239, 0.9)',
      menuElevatedBg: 'rgba(255, 245, 246, 0.97)',
      menuItemBg: 'rgba(254, 218, 223, 0.76)',
      menuBorder: 'rgba(225, 29, 72, 0.24)',
      dividerColor: 'rgba(225, 29, 72, 0.18)',
      textPrimary: '#450d1d',
      textSecondary: '#6b162f',
      accentText: '#be123c',
    },
  },
  graphite: {
    dark: {
      tone: 'dark',
      barBg: 'rgba(29, 33, 40, 0.92)',
      barBorder: 'rgba(203, 213, 225, 0.2)',
      menuBg: 'rgba(36, 40, 49, 0.88)',
      menuElevatedBg: 'rgba(44, 49, 60, 0.96)',
      menuItemBg: 'rgba(51, 57, 70, 0.72)',
      menuBorder: 'rgba(203, 213, 225, 0.2)',
      dividerColor: 'rgba(203, 213, 225, 0.15)',
      textPrimary: '#f8fafc',
      textSecondary: '#cbd5e1',
      accentText: '#94a3b8',
    },
    light: {
      tone: 'light',
      barBg: 'rgba(226, 232, 240, 0.92)',
      barBorder: 'rgba(71, 85, 105, 0.22)',
      menuBg: 'rgba(235, 240, 247, 0.9)',
      menuElevatedBg: 'rgba(244, 247, 251, 0.97)',
      menuItemBg: 'rgba(221, 229, 238, 0.76)',
      menuBorder: 'rgba(71, 85, 105, 0.22)',
      dividerColor: 'rgba(71, 85, 105, 0.18)',
      textPrimary: '#0f172a',
      textSecondary: '#334155',
      accentText: '#475569',
    },
  },
};

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getBackgroundSurfacePalette(
  theme: PortalBackgroundTheme | undefined,
  isDarkMode: boolean,
  customHex?: string
): BackgroundSurfacePalette | null {
  if (!theme || theme === 'natural') {
    return null;
  }

  if (theme === 'custom') {
    const hex = normalizeBackgroundHex(customHex);
    const lum = getHexRelativeLuminance(hex);
    const isLightSurface = lum > 0.45;

    if (isLightSurface) {
      const barHex = adjustHexTone(hex, -0.05);
      const menuHex = adjustHexTone(hex, 0.16);
      const elevatedHex = adjustHexTone(hex, 0.28);
      const itemHex = adjustHexTone(hex, -0.08);
      const accentHex = adjustHexTone(hex, -0.58);
      return {
        tone: 'light',
        barBg: hexToRgba(barHex, 0.93),
        barBorder: hexToRgba(accentHex, 0.24),
        menuBg: hexToRgba(menuHex, 0.9),
        menuElevatedBg: hexToRgba(elevatedHex, 0.97),
        menuItemBg: hexToRgba(itemHex, 0.72),
        menuBorder: hexToRgba(accentHex, 0.22),
        dividerColor: hexToRgba(accentHex, 0.16),
        textPrimary: '#0f172a',
        textSecondary: '#1e293b',
        accentText: accentHex,
      };
    }

    const barHex = adjustHexTone(hex, -0.1);
    const menuHex = adjustHexTone(hex, 0.06);
    const elevatedHex = adjustHexTone(hex, 0.12);
    const itemHex = adjustHexTone(hex, 0.14);
    const accentHex = adjustHexTone(hex, 0.62);
    return {
      tone: 'dark',
      barBg: hexToRgba(barHex, 0.93),
      barBorder: hexToRgba(accentHex, 0.26),
      menuBg: hexToRgba(menuHex, 0.89),
      menuElevatedBg: hexToRgba(elevatedHex, 0.97),
      menuItemBg: hexToRgba(itemHex, 0.74),
      menuBorder: hexToRgba(accentHex, 0.25),
      dividerColor: hexToRgba(accentHex, 0.18),
      textPrimary: '#f8fafc',
      textSecondary: '#e2e8f0',
      accentText: accentHex,
    };
  }

  const preset = PRESET_SURFACE_PALETTES[theme];
  if (!preset) return null;
  return isDarkMode ? preset.dark : preset.light;
}

