import type React from 'react';
import { CourseThemeColor as CourseThemeColorType, ThemeConfig } from '../types';

export type CourseThemeColor = CourseThemeColorType;
export const DEFAULT_CUSTOM_THEME_HEX = '#0ea5e9';
export const CUSTOM_THEME_HEX_STORAGE_KEY = 'raad_student_custom_theme_hex';

export function normalizeThemeHex(value: unknown, fallback = DEFAULT_CUSTOM_THEME_HEX): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return fallback;
}

function themeHexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeThemeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHexStr(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function shadeThemeHex(hex: string, factor: number): string {
  const { r, g, b } = themeHexToRgb(hex);
  if (factor >= 0) {
    return rgbToHexStr(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
  }
  const scale = 1 + factor;
  return rgbToHexStr(r * scale, g * scale, b * scale);
}

export function getThemeContrastTextColor(hex: string): '#ffffff' | '#0f172a' {
  const { r, g, b } = themeHexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return lum > 0.56 ? '#0f172a' : '#ffffff';
}

export function loadSavedCustomThemeHex(userId?: string | null): string {
  if (typeof window === 'undefined') return DEFAULT_CUSTOM_THEME_HEX;
  try {
    if (userId) {
      const perUser = localStorage.getItem(`${CUSTOM_THEME_HEX_STORAGE_KEY}_${userId}`);
      return perUser ? normalizeThemeHex(perUser) : DEFAULT_CUSTOM_THEME_HEX;
    }
    const saved = localStorage.getItem(CUSTOM_THEME_HEX_STORAGE_KEY);
    return normalizeThemeHex(saved);
  } catch {
    return DEFAULT_CUSTOM_THEME_HEX;
  }
}

export function saveCustomThemeHex(hex: string, userId?: string | null): string {
  const normalized = normalizeThemeHex(hex);
  try {
    localStorage.setItem(CUSTOM_THEME_HEX_STORAGE_KEY, normalized);
    if (userId) {
      localStorage.setItem(`${CUSTOM_THEME_HEX_STORAGE_KEY}_${userId}`, normalized);
    }
  } catch {}
  return normalized;
}

export interface CourseColorOption {
  id: CourseThemeColor;
  label: string;
  hex: string;
  circleClass: string;
}

export const COURSE_COLOR_OPTIONS: CourseColorOption[] = [
  {
    id: 'default',
    label: 'الافتراضي',
    hex: '#2563eb',
    circleClass: 'bg-gradient-to-tr from-slate-400 via-slate-200 to-white dark:from-slate-600 dark:via-slate-400 dark:to-slate-300 border border-slate-300 dark:border-slate-500',
  },
  {
    id: 'red',
    label: 'أحمر',
    hex: '#ef4444',
    circleClass: 'bg-red-500 hover:bg-red-400 border border-red-300 shadow-sm shadow-red-500/50',
  },
  {
    id: 'green',
    label: 'أخضر',
    hex: '#10b981',
    circleClass: 'bg-emerald-500 hover:bg-emerald-400 border border-emerald-300 shadow-sm shadow-emerald-500/50',
  },
  {
    id: 'blue',
    label: 'أزرق',
    hex: '#3b82f6',
    circleClass: 'bg-blue-500 hover:bg-blue-400 border border-blue-300 shadow-sm shadow-blue-500/50',
  },
  {
    id: 'purple',
    label: 'بنفسجي',
    hex: '#8b5cf6',
    circleClass: 'bg-purple-500 hover:bg-purple-400 border border-purple-300 shadow-sm shadow-purple-500/50',
  },
  {
    id: 'pink',
    label: 'وردي',
    hex: '#ec4899',
    circleClass: 'bg-pink-500 hover:bg-pink-400 border border-pink-300 shadow-sm shadow-pink-500/50',
  },
  {
    id: 'orange',
    label: 'برتقالي',
    hex: '#f97316',
    circleClass: 'bg-orange-500 hover:bg-orange-400 border border-orange-300 shadow-sm shadow-orange-500/50',
  },
  {
    id: 'black',
    label: 'داكن فحمي',
    hex: '#232730',
    circleClass: 'bg-[#232730] hover:bg-[#313744] border-2 border-slate-400/70 shadow-sm shadow-slate-950/60',
  },
];

export const COURSE_COLOR_THEMES: Record<Exclude<CourseThemeColor, 'default' | 'custom'>, ThemeConfig> = {
  red: {
    id: 'course-red',
    name: 'أحمر ناري مخصص للكورس',
    primary: '#ef4444',
    secondary: '#dc2626',
    accent: '#f87171',
    bgGradient: 'from-slate-950 via-red-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-red-500/25',
    headerBg: 'bg-slate-900/95 border-red-500/30',
    accentBorder: 'border-red-500/40',
    badgeBg: 'bg-red-500/20 text-red-400 border-red-500/30',
    buttonGradient: 'from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-500 text-white',
  },
  green: {
    id: 'course-green',
    name: 'أخضر زمردي مخصص للكورس',
    primary: '#10b981',
    secondary: '#059669',
    accent: '#34d399',
    bgGradient: 'from-slate-950 via-emerald-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-emerald-500/25',
    headerBg: 'bg-slate-900/95 border-emerald-500/30',
    accentBorder: 'border-emerald-500/40',
    badgeBg: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    buttonGradient: 'from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 text-white',
  },
  blue: {
    id: 'course-blue',
    name: 'أزرق ملكي مخصص للكورس',
    primary: '#3b82f6',
    secondary: '#2563eb',
    accent: '#60a5fa',
    bgGradient: 'from-slate-950 via-blue-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-blue-500/25',
    headerBg: 'bg-slate-900/95 border-blue-500/30',
    accentBorder: 'border-blue-500/40',
    badgeBg: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    buttonGradient: 'from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:to-indigo-500 text-white',
  },
  purple: {
    id: 'course-purple',
    name: 'بنفسجي ملكي مخصص للكورس',
    primary: '#8b5cf6',
    secondary: '#7c3aed',
    accent: '#a78bfa',
    bgGradient: 'from-slate-950 via-purple-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-purple-500/25',
    headerBg: 'bg-slate-900/95 border-purple-500/30',
    accentBorder: 'border-purple-500/40',
    badgeBg: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    buttonGradient: 'from-purple-600 via-violet-600 to-purple-700 hover:from-purple-500 hover:to-violet-500 text-white',
  },
  pink: {
    id: 'course-pink',
    name: 'وردي أنيق مخصص للكورس',
    primary: '#ec4899',
    secondary: '#db2777',
    accent: '#f472b6',
    bgGradient: 'from-slate-950 via-pink-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-pink-500/25',
    headerBg: 'bg-slate-900/95 border-pink-500/30',
    accentBorder: 'border-pink-500/40',
    badgeBg: 'bg-pink-500/20 text-pink-400 border-pink-500/30',
    buttonGradient: 'from-pink-600 via-rose-600 to-pink-700 hover:from-pink-500 hover:to-rose-500 text-white',
  },
  orange: {
    id: 'course-orange',
    name: 'برتقالي مشرق مخصص للكورس',
    primary: '#f97316',
    secondary: '#ea580c',
    accent: '#fb923c',
    bgGradient: 'from-slate-950 via-orange-950/40 to-slate-900',
    cardBg: 'bg-slate-900/90 border-orange-500/25',
    headerBg: 'bg-slate-900/95 border-orange-500/30',
    accentBorder: 'border-orange-500/40',
    badgeBg: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
    buttonGradient: 'from-orange-600 via-amber-600 to-orange-700 hover:from-orange-500 hover:to-amber-500 text-white',
  },
  black: {
    id: 'course-black',
    name: 'رمادي فحمي داكن مخصص للكورس',
    primary: '#232730',
    secondary: '#2B303B',
    accent: '#F8FAFC',
    bgGradient: 'from-[#1A1D23] via-[#1F232B] to-[#1A1D23]',
    cardBg: 'bg-[#232730] border-white/15',
    headerBg: 'bg-[#232730] border-white/15',
    accentBorder: 'border-white/20',
    badgeBg: 'bg-[#2B303B] text-slate-100 border-white/20',
    buttonGradient: 'from-[#2B303B] via-[#313744] to-[#2B303B] hover:from-[#363D4B] hover:to-[#3E4656] text-white border border-white/20',
  },
};

export function buildCustomCourseTheme(customHex?: string): ThemeConfig {
  const primary = normalizeThemeHex(customHex);
  const secondary = shadeThemeHex(primary, -0.2);
  const accent = shadeThemeHex(primary, 0.35);
  return {
    id: 'course-custom',
    name: 'لون مخصص من اختيار الطالب',
    primary,
    secondary,
    accent,
    bgGradient: 'from-slate-950 via-slate-900 to-slate-950',
    cardBg: 'bg-slate-900/90 border-slate-700',
    headerBg: 'bg-slate-900/95 border-slate-700',
    accentBorder: 'border-slate-600',
    badgeBg: 'bg-slate-800 text-slate-100 border-slate-700',
    buttonGradient: 'from-sky-600 to-blue-600 hover:brightness-110 text-white',
  };
}

export function getEffectiveCourseTheme(
  color: CourseThemeColor | undefined,
  defaultTheme: ThemeConfig,
  customHex?: string
): ThemeConfig {
  if (!color || color === 'default') {
    return defaultTheme;
  }
  if (color === 'custom') {
    return buildCustomCourseTheme(customHex);
  }
  return COURSE_COLOR_THEMES[color] || defaultTheme;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / d + 2) / 6;
        break;
      default:
        h = ((rn - gn) / d + 4) / 6;
        break;
    }
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) {
    r1 = c; g1 = x; b1 = 0;
  } else if (hn < 120) {
    r1 = x; g1 = c; b1 = 0;
  } else if (hn < 180) {
    r1 = 0; g1 = c; b1 = x;
  } else if (hn < 240) {
    r1 = 0; g1 = x; b1 = c;
  } else if (hn < 300) {
    r1 = x; g1 = 0; b1 = c;
  } else {
    r1 = c; g1 = 0; b1 = x;
  }
  return rgbToHexStr((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

export interface HarmoniousThemeTokens {
  primary: string;
  secondary: string;
  accent: string;
  textLight: string;
  contrast: '#ffffff' | '#0f172a';
  cssVars: Record<string, string>;
}

/**
 * Generates a calm, harmonious, WCAG-aware palette (deep canvas, lifted card surface,
 * subtle hairline border, refined primary button, legible accent text) from any chosen theme color.
 */
export function generateHarmoniousThemePalette(
  color: CourseThemeColor | undefined,
  defaultTheme: ThemeConfig,
  customHex?: string,
  isDarkMode = true
): HarmoniousThemeTokens {
  const isDefault = !color || color === 'default';
  const isBlack = color === 'black';

  if (isDefault) {
    const primary = '#1d4ed8';
    const secondary = '#1e40af';
    const accent = '#38bdf8';
    const textLight = '#1d4ed8';
    return {
      primary,
      secondary,
      accent,
      textLight,
      contrast: '#ffffff',
      cssVars: {
        '--raad-bg-canvas': isDarkMode ? '#070b14' : '#f4f7fc',
        '--raad-bg-bar': isDarkMode ? '#0b1220' : '#ffffff',
        '--raad-bg-surface': isDarkMode ? '#0f1b33' : '#ffffff',
        '--raad-bg-sub': isDarkMode ? '#0a1120' : '#f1f5fb',
        '--raad-bg-hover': isDarkMode ? '#142544' : '#e8f0fe',
        '--raad-border-soft': isDarkMode ? '#1e3a5f' : '#dbe7f7',
        '--raad-text-primary': isDarkMode ? '#f1f5f9' : '#0f172a',
        '--raad-text-muted': isDarkMode ? '#94a3b8' : '#475569',
        '--raad-theme-primary': primary,
        '--raad-theme-secondary': secondary,
        '--raad-theme-accent': isDarkMode ? accent : textLight,
        '--raad-theme-text-light': textLight,
        '--raad-theme-contrast': '#ffffff',
        '--raad-theme-soft-bg': 'rgba(29, 78, 216, 0.16)',
        '--raad-theme-soft-bg-light': 'rgba(29, 78, 216, 0.09)',
        '--raad-theme-border': isDarkMode ? 'rgba(56, 189, 248, 0.34)' : 'rgba(29, 78, 216, 0.28)',
        '--raad-theme-border-hover': isDarkMode ? 'rgba(56, 189, 248, 0.62)' : 'rgba(29, 78, 216, 0.55)',
        '--raad-theme-glow': 'rgba(29, 78, 216, 0.22)',
        '--raad-theme-glow-soft': 'rgba(56, 189, 248, 0.12)',
      },
    };
  }

  if (isBlack) {
    const primary = '#334155';
    const secondary = '#475569';
    const accent = '#e2e8f0';
    return {
      primary,
      secondary,
      accent,
      textLight: '#0f172a',
      contrast: '#ffffff',
      cssVars: {
        '--raad-bg-canvas': '#181b21',
        '--raad-bg-bar': '#1f232b',
        '--raad-bg-surface': '#232730',
        '--raad-bg-sub': '#1c2027',
        '--raad-bg-hover': '#2b303b',
        '--raad-border-soft': 'rgba(255, 255, 255, 0.12)',
        '--raad-text-primary': '#f1f5f9',
        '--raad-text-muted': '#9ca3af',
        '--raad-theme-primary': primary,
        '--raad-theme-secondary': secondary,
        '--raad-theme-accent': accent,
        '--raad-theme-text-light': '#0f172a',
        '--raad-theme-contrast': '#ffffff',
        '--raad-theme-soft-bg': 'rgba(148, 163, 184, 0.16)',
        '--raad-theme-soft-bg-light': 'rgba(15, 23, 42, 0.08)',
        '--raad-theme-border': 'rgba(255, 255, 255, 0.22)',
        '--raad-theme-border-hover': 'rgba(255, 255, 255, 0.42)',
        '--raad-theme-glow': 'rgba(0, 0, 0, 0.3)',
        '--raad-theme-glow-soft': 'rgba(255, 255, 255, 0.06)',
      },
    };
  }

  const effective = getEffectiveCourseTheme(color, defaultTheme, customHex);
  const seedHex = normalizeThemeHex(effective.primary, '#2563eb');
  const { r: sr, g: sg, b: sb } = themeHexToRgb(seedHex);
  const { h, s: rawS } = rgbToHsl(sr, sg, sb);
  // Restrain saturation so even vivid user choices produce refined, comfortable UI tones
  const hueSat = Math.max(18, Math.min(72, rawS));
  const surfaceSat = Math.max(10, Math.min(34, Math.round(rawS * 0.42)));
  const borderSat = Math.max(14, Math.min(38, Math.round(rawS * 0.48)));

  // Calibrated primary button tone: rich and readable, never neon or garish
  const primary = hslToHex(h, Math.max(36, Math.min(70, hueSat)), isDarkMode ? 44 : 42);
  const secondary = hslToHex(h, Math.max(36, Math.min(72, hueSat)), isDarkMode ? 36 : 34);
  const accent = hslToHex(h, Math.max(42, Math.min(76, hueSat)), 72);
  const textLight = hslToHex(h, Math.max(44, Math.min(72, hueSat)), 34);
  const contrast = getThemeContrastTextColor(primary);

  const bgCanvas = isDarkMode ? hslToHex(h, surfaceSat, 6) : hslToHex(h, Math.min(35, surfaceSat), 97);
  const bgBar = isDarkMode ? hslToHex(h, surfaceSat, 9) : '#ffffff';
  const bgSurface = isDarkMode ? hslToHex(h, surfaceSat, 12) : '#ffffff';
  const bgSub = isDarkMode ? hslToHex(h, surfaceSat, 8) : hslToHex(h, Math.min(30, surfaceSat), 94);
  const bgHover = isDarkMode ? hslToHex(h, Math.min(38, surfaceSat + 4), 16) : hslToHex(h, Math.min(40, surfaceSat + 6), 92);
  const borderSoft = isDarkMode ? hslToHex(h, borderSat, 23) : hslToHex(h, Math.min(35, borderSat), 86);

  const { r, g, b } = themeHexToRgb(primary);
  const { r: ar, g: ag, b: ab } = themeHexToRgb(accent);

  return {
    primary,
    secondary,
    accent,
    textLight,
    contrast,
    cssVars: {
      '--raad-bg-canvas': bgCanvas,
      '--raad-bg-bar': bgBar,
      '--raad-bg-surface': bgSurface,
      '--raad-bg-sub': bgSub,
      '--raad-bg-hover': bgHover,
      '--raad-border-soft': borderSoft,
      '--raad-text-primary': isDarkMode ? '#f1f5f9' : '#0f172a',
      '--raad-text-muted': isDarkMode ? '#9ca8ba' : '#475569',
      '--raad-theme-primary': primary,
      '--raad-theme-secondary': secondary,
      '--raad-theme-accent': isDarkMode ? accent : textLight,
      '--raad-theme-text-light': textLight,
      '--raad-theme-contrast': contrast,
      '--raad-theme-soft-bg': `rgba(${r}, ${g}, ${b}, 0.16)`,
      '--raad-theme-soft-bg-light': `rgba(${r}, ${g}, ${b}, 0.09)`,
      '--raad-theme-border': isDarkMode ? `rgba(${ar}, ${ag}, ${ab}, 0.3)` : `rgba(${r}, ${g}, ${b}, 0.25)`,
      '--raad-theme-border-hover': isDarkMode ? `rgba(${ar}, ${ag}, ${ab}, 0.58)` : `rgba(${r}, ${g}, ${b}, 0.52)`,
      '--raad-theme-glow': `rgba(${r}, ${g}, ${b}, 0.2)`,
      '--raad-theme-glow-soft': `rgba(${ar}, ${ag}, ${ab}, 0.11)`,
    },
  };
}

export function getEnterPlatformButtonClass(color: CourseThemeColor | undefined): string {
  switch (color) {
    case 'red':
      return 'bg-gradient-to-r from-red-600 via-rose-600 to-red-600 hover:from-red-500 hover:to-rose-500 text-white shadow-lg shadow-red-600/30';
    case 'green':
      return 'bg-gradient-to-r from-emerald-600 via-green-600 to-emerald-600 hover:from-emerald-500 hover:to-green-500 text-white shadow-lg shadow-emerald-600/30';
    case 'blue':
      return 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-600/30';
    case 'purple':
      return 'bg-gradient-to-r from-purple-600 via-violet-600 to-purple-600 hover:from-purple-500 hover:to-violet-500 text-white shadow-lg shadow-purple-600/30';
    case 'pink':
      return 'bg-gradient-to-r from-pink-600 via-rose-600 to-pink-600 hover:from-pink-500 hover:to-rose-500 text-white shadow-lg shadow-pink-600/30';
    case 'orange':
      return 'bg-gradient-to-r from-orange-600 via-amber-500 to-orange-600 hover:from-orange-500 hover:to-amber-400 text-white shadow-lg shadow-orange-600/30';
    case 'black':
      return 'bg-[#2B303B] hover:bg-[#353B48] text-white border border-white/20 shadow-md shadow-black/20';
    case 'custom':
      return 'hover:brightness-110 shadow-lg border border-white/15';
    default:
      return 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/25';
  }
}

export function getEnterPlatformButtonStyle(
  color: CourseThemeColor | undefined,
  customHex?: string
): React.CSSProperties | undefined {
  if (color !== 'custom') return undefined;
  const primary = normalizeThemeHex(customHex);
  const darker = shadeThemeHex(primary, -0.18);
  return {
    background: `linear-gradient(135deg, ${primary}, ${darker})`,
    color: getThemeContrastTextColor(primary),
    boxShadow: `0 10px 22px -6px ${primary}66`,
  };
}

export interface LinkedCardTheme {
  cardBg: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  targetBadge: string;
  label: string;
  titleHover: string;
  info: string;
  button: string;
  iconColor: string;
  cardStyle?: React.CSSProperties;
  buttonStyle?: React.CSSProperties;
  badgeStyle?: React.CSSProperties;
  iconStyle?: React.CSSProperties;
  accentStyle?: React.CSSProperties;
}

export function getLinkedExamCardTheme(
  color: CourseThemeColor | undefined,
  isDarkMode: boolean,
  customHex?: string
): LinkedCardTheme {
  if (color === 'custom') {
    const primary = normalizeThemeHex(customHex);
    const darker = shadeThemeHex(primary, -0.18);
    const brighter = shadeThemeHex(primary, 0.3);
    const contrast = getThemeContrastTextColor(primary);
    return {
      cardBg: isDarkMode ? 'bg-slate-900/95' : 'bg-white',
      badgeBg: '',
      badgeText: isDarkMode ? 'text-slate-100' : 'text-slate-900',
      badgeBorder: '',
      targetBadge: isDarkMode ? 'bg-black/40 text-slate-100' : 'bg-slate-100 text-slate-900',
      label: isDarkMode ? 'text-slate-300' : 'text-slate-700',
      titleHover: '',
      info: isDarkMode ? 'text-slate-300' : 'text-slate-700',
      button: contrast === '#0f172a' ? 'text-slate-950 hover:brightness-105 shadow-lg' : 'text-white hover:brightness-110 shadow-lg',
      iconColor: '',
      cardStyle: {
        borderColor: `${primary}cc`,
        background: isDarkMode
          ? `linear-gradient(135deg, ${primary}28 0%, rgba(15, 23, 42, 0.96) 55%, ${darker}24 100%)`
          : `linear-gradient(135deg, ${primary}14 0%, #ffffff 55%, ${primary}10 100%)`,
        boxShadow: `0 10px 25px -8px ${primary}33`,
      },
      buttonStyle: {
        background: `linear-gradient(135deg, ${primary}, ${darker})`,
        color: contrast,
      },
      badgeStyle: {
        backgroundColor: `${primary}24`,
        borderColor: `${primary}66`,
        color: isDarkMode ? brighter : darker,
      },
      iconStyle: {
        color: isDarkMode ? brighter : primary,
      },
      accentStyle: {
        color: isDarkMode ? brighter : darker,
      },
    };
  }
  switch (color) {
    case 'red':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-red-950/80 via-slate-900 to-red-900/50 border-red-500/90 hover:border-red-400 shadow-red-500/15'
          : 'bg-gradient-to-br from-red-50 via-white to-red-50/60 border-red-500 hover:border-red-600 shadow-red-500/10',
        badgeBg: 'bg-red-500/20',
        badgeText: 'text-red-500 dark:text-red-400',
        badgeBorder: 'border-red-500/40',
        targetBadge: isDarkMode ? 'text-red-400 bg-black/40 border-red-500/20' : 'text-red-900 bg-red-100 border-red-300',
        label: isDarkMode ? 'text-red-400/90' : 'text-red-800',
        titleHover: isDarkMode ? 'group-hover:text-red-300' : 'group-hover:text-red-800',
        info: isDarkMode ? 'text-red-400' : 'text-red-800',
        button: 'bg-gradient-to-r from-red-600 via-red-500 to-red-600 hover:from-red-500 hover:to-red-400 text-white shadow-lg shadow-red-600/30',
        iconColor: 'text-red-500 dark:text-red-400',
      };
    case 'green':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-emerald-950/80 via-slate-900 to-emerald-900/50 border-emerald-500/90 hover:border-emerald-400 shadow-emerald-500/15'
          : 'bg-gradient-to-br from-emerald-50 via-white to-emerald-50/60 border-emerald-500 hover:border-emerald-600 shadow-emerald-500/10',
        badgeBg: 'bg-emerald-500/20',
        badgeText: 'text-emerald-500 dark:text-emerald-400',
        badgeBorder: 'border-emerald-500/40',
        targetBadge: isDarkMode ? 'text-emerald-400 bg-black/40 border-emerald-500/20' : 'text-emerald-900 bg-emerald-100 border-emerald-300',
        label: isDarkMode ? 'text-emerald-400/90' : 'text-emerald-800',
        titleHover: isDarkMode ? 'group-hover:text-emerald-300' : 'group-hover:text-emerald-800',
        info: isDarkMode ? 'text-emerald-400' : 'text-emerald-800',
        button: 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-lg shadow-emerald-600/30',
        iconColor: 'text-emerald-500 dark:text-emerald-400',
      };
    case 'blue':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-blue-950/80 via-slate-900 to-blue-900/50 border-blue-500/90 hover:border-blue-400 shadow-blue-500/15'
          : 'bg-gradient-to-br from-blue-50 via-white to-blue-50/60 border-blue-500 hover:border-blue-600 shadow-blue-500/10',
        badgeBg: 'bg-blue-500/20',
        badgeText: 'text-blue-500 dark:text-blue-400',
        badgeBorder: 'border-blue-500/40',
        targetBadge: isDarkMode ? 'text-blue-400 bg-black/40 border-blue-500/20' : 'text-blue-900 bg-blue-100 border-blue-300',
        label: isDarkMode ? 'text-blue-400/90' : 'text-blue-800',
        titleHover: isDarkMode ? 'group-hover:text-blue-300' : 'group-hover:text-blue-800',
        info: isDarkMode ? 'text-blue-400' : 'text-blue-800',
        button: 'bg-gradient-to-r from-blue-600 via-blue-500 to-blue-600 hover:from-blue-500 hover:to-blue-400 text-white shadow-lg shadow-blue-600/30',
        iconColor: 'text-blue-500 dark:text-blue-400',
      };
    case 'purple':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-purple-950/80 via-slate-900 to-purple-900/50 border-purple-500/90 hover:border-purple-400 shadow-purple-500/15'
          : 'bg-gradient-to-br from-purple-50 via-white to-purple-50/60 border-purple-500 hover:border-purple-600 shadow-purple-500/10',
        badgeBg: 'bg-purple-500/20',
        badgeText: 'text-purple-500 dark:text-purple-400',
        badgeBorder: 'border-purple-500/40',
        targetBadge: isDarkMode ? 'text-purple-400 bg-black/40 border-purple-500/20' : 'text-purple-900 bg-purple-100 border-purple-300',
        label: isDarkMode ? 'text-purple-400/90' : 'text-purple-800',
        titleHover: isDarkMode ? 'group-hover:text-purple-300' : 'group-hover:text-purple-800',
        info: isDarkMode ? 'text-purple-400' : 'text-purple-800',
        button: 'bg-gradient-to-r from-purple-600 via-violet-500 to-purple-600 hover:from-purple-500 hover:to-violet-400 text-white shadow-lg shadow-purple-600/30',
        iconColor: 'text-purple-500 dark:text-purple-400',
      };
    case 'pink':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-pink-950/80 via-slate-900 to-pink-900/50 border-pink-500/90 hover:border-pink-400 shadow-pink-500/15'
          : 'bg-gradient-to-br from-pink-50 via-white to-pink-50/60 border-pink-500 hover:border-pink-600 shadow-pink-500/10',
        badgeBg: 'bg-pink-500/20',
        badgeText: 'text-pink-500 dark:text-pink-400',
        badgeBorder: 'border-pink-500/40',
        targetBadge: isDarkMode ? 'text-pink-400 bg-black/40 border-pink-500/20' : 'text-pink-900 bg-pink-100 border-pink-300',
        label: isDarkMode ? 'text-pink-400/90' : 'text-pink-800',
        titleHover: isDarkMode ? 'group-hover:text-pink-300' : 'group-hover:text-pink-800',
        info: isDarkMode ? 'text-pink-400' : 'text-pink-800',
        button: 'bg-gradient-to-r from-pink-600 via-rose-500 to-pink-600 hover:from-pink-500 hover:to-rose-400 text-white shadow-lg shadow-pink-600/30',
        iconColor: 'text-pink-500 dark:text-pink-400',
      };
    case 'orange':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-orange-950/80 via-slate-900 to-amber-900/50 border-orange-500/90 hover:border-orange-400 shadow-orange-500/15'
          : 'bg-gradient-to-br from-orange-50 via-white to-amber-50/60 border-orange-500 hover:border-orange-600 shadow-orange-500/10',
        badgeBg: 'bg-orange-500/20',
        badgeText: 'text-orange-500 dark:text-orange-400',
        badgeBorder: 'border-orange-500/40',
        targetBadge: isDarkMode ? 'text-orange-400 bg-black/40 border-orange-500/20' : 'text-orange-900 bg-orange-100 border-orange-300',
        label: isDarkMode ? 'text-orange-400/90' : 'text-orange-800',
        titleHover: isDarkMode ? 'group-hover:text-orange-300' : 'group-hover:text-orange-800',
        info: isDarkMode ? 'text-orange-400' : 'text-orange-800',
        button: 'bg-gradient-to-r from-orange-600 via-amber-500 to-orange-600 hover:from-orange-500 hover:to-amber-400 text-white shadow-lg shadow-orange-600/30',
        iconColor: 'text-orange-500 dark:text-orange-400',
      };
    case 'black':
      return {
        cardBg: 'bg-[#232730] border-white/18 hover:border-white/35 text-slate-100',
        badgeBg: 'bg-[#2B303B]',
        badgeText: 'text-slate-100',
        badgeBorder: 'border-white/20',
        targetBadge: 'text-slate-100 bg-[#2B303B] border-white/20',
        label: 'text-slate-100',
        titleHover: 'group-hover:text-white',
        info: 'text-slate-200',
        button: 'bg-[#2B303B] hover:bg-[#353B48] text-white border border-white/20',
        iconColor: 'text-slate-100',
      };
    default:
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-amber-950/80 via-slate-900 to-amber-900/50 border-amber-500/90 hover:border-amber-400 shadow-amber-500/15'
          : 'bg-gradient-to-br from-amber-50 via-white to-amber-50/60 border-amber-500 hover:border-amber-600 shadow-amber-500/10',
        badgeBg: 'bg-amber-500/20',
        badgeText: 'text-amber-500',
        badgeBorder: 'border-amber-500/40',
        targetBadge: isDarkMode ? 'text-amber-400 bg-black/40 border-amber-500/20' : 'text-amber-900 bg-amber-100 border-amber-300',
        label: isDarkMode ? 'text-amber-400/90' : 'text-amber-800',
        titleHover: isDarkMode ? 'group-hover:text-amber-300' : 'group-hover:text-amber-800',
        info: isDarkMode ? 'text-amber-400' : 'text-amber-800',
        button: 'bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 shadow-lg shadow-amber-500/30',
        iconColor: 'text-amber-500',
      };
  }
}

export function getLinkedFileCardTheme(
  color: CourseThemeColor | undefined,
  isDarkMode: boolean,
  customHex?: string
): LinkedCardTheme {
  if (color === 'custom') {
    const primary = normalizeThemeHex(customHex);
    const darker = shadeThemeHex(primary, -0.2);
    const brighter = shadeThemeHex(primary, 0.32);
    const contrast = getThemeContrastTextColor(primary);
    return {
      cardBg: isDarkMode ? 'bg-slate-900/95' : 'bg-white',
      badgeBg: '',
      badgeText: isDarkMode ? 'text-slate-100' : 'text-slate-900',
      badgeBorder: '',
      targetBadge: isDarkMode ? 'bg-black/40 text-slate-100' : 'bg-slate-100 text-slate-900',
      label: isDarkMode ? 'text-slate-300' : 'text-slate-700',
      titleHover: '',
      info: isDarkMode ? 'text-slate-300' : 'text-slate-700',
      button: contrast === '#0f172a' ? 'text-slate-950 hover:brightness-105 shadow-lg' : 'text-white hover:brightness-110 shadow-lg',
      iconColor: '',
      cardStyle: {
        borderColor: `${primary}cc`,
        background: isDarkMode
          ? `linear-gradient(135deg, ${primary}24 0%, rgba(15, 23, 42, 0.96) 55%, ${darker}22 100%)`
          : `linear-gradient(135deg, ${primary}12 0%, #ffffff 55%, ${primary}0e 100%)`,
        boxShadow: `0 10px 25px -8px ${primary}33`,
      },
      buttonStyle: {
        background: `linear-gradient(135deg, ${primary}, ${darker})`,
        color: contrast,
      },
      badgeStyle: {
        backgroundColor: `${primary}24`,
        borderColor: `${primary}66`,
        color: isDarkMode ? brighter : darker,
      },
      iconStyle: {
        color: isDarkMode ? brighter : primary,
      },
      accentStyle: {
        color: isDarkMode ? brighter : darker,
      },
    };
  }
  switch (color) {
    case 'red':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-rose-950/80 via-slate-900 to-red-950/50 border-rose-500/90 hover:border-rose-400 shadow-rose-500/15'
          : 'bg-gradient-to-br from-rose-50 via-white to-rose-50/60 border-rose-500 hover:border-rose-600 shadow-rose-500/10',
        badgeBg: 'bg-rose-500/20',
        badgeText: 'text-rose-500 dark:text-rose-400',
        badgeBorder: 'border-rose-500/40',
        targetBadge: isDarkMode ? 'text-rose-400 bg-black/40 border-rose-500/20' : 'text-rose-900 bg-rose-100 border-rose-300',
        label: isDarkMode ? 'text-rose-400/90' : 'text-rose-800',
        titleHover: isDarkMode ? 'group-hover:text-rose-300' : 'group-hover:text-rose-800',
        info: isDarkMode ? 'text-rose-400' : 'text-rose-800',
        button: 'bg-gradient-to-r from-rose-600 via-red-500 to-rose-600 hover:from-rose-500 hover:to-red-400 text-white shadow-lg shadow-rose-600/30',
        iconColor: 'text-rose-500 dark:text-rose-400',
      };
    case 'green':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-teal-950/80 via-slate-900 to-emerald-950/50 border-teal-500/90 hover:border-teal-400 shadow-teal-500/15'
          : 'bg-gradient-to-br from-teal-50 via-white to-teal-50/60 border-teal-500 hover:border-teal-600 shadow-teal-500/10',
        badgeBg: 'bg-teal-500/20',
        badgeText: 'text-teal-500 dark:text-teal-400',
        badgeBorder: 'border-teal-500/40',
        targetBadge: isDarkMode ? 'text-teal-400 bg-black/40 border-teal-500/20' : 'text-teal-900 bg-teal-100 border-teal-300',
        label: isDarkMode ? 'text-teal-400/90' : 'text-teal-800',
        titleHover: isDarkMode ? 'group-hover:text-teal-300' : 'group-hover:text-teal-800',
        info: isDarkMode ? 'text-teal-400' : 'text-teal-800',
        button: 'bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-600 hover:from-teal-500 hover:to-emerald-400 text-white shadow-lg shadow-teal-600/30',
        iconColor: 'text-teal-500 dark:text-teal-400',
      };
    case 'blue':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-indigo-950/80 via-slate-900 to-sky-950/50 border-indigo-500/90 hover:border-indigo-400 shadow-indigo-500/15'
          : 'bg-gradient-to-br from-indigo-50 via-white to-sky-50/60 border-indigo-500 hover:border-indigo-600 shadow-indigo-500/10',
        badgeBg: 'bg-indigo-500/20',
        badgeText: 'text-indigo-500 dark:text-indigo-400',
        badgeBorder: 'border-indigo-500/40',
        targetBadge: isDarkMode ? 'text-indigo-400 bg-black/40 border-indigo-500/20' : 'text-indigo-900 bg-indigo-100 border-indigo-300',
        label: isDarkMode ? 'text-indigo-400/90' : 'text-indigo-800',
        titleHover: isDarkMode ? 'group-hover:text-indigo-300' : 'group-hover:text-indigo-800',
        info: isDarkMode ? 'text-indigo-400' : 'text-indigo-800',
        button: 'bg-gradient-to-r from-indigo-600 via-blue-500 to-indigo-600 hover:from-indigo-500 hover:to-blue-400 text-white shadow-lg shadow-indigo-600/30',
        iconColor: 'text-indigo-500 dark:text-indigo-400',
      };
    case 'purple':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-violet-950/80 via-slate-900 to-purple-950/50 border-violet-500/90 hover:border-violet-400 shadow-violet-500/15'
          : 'bg-gradient-to-br from-violet-50 via-white to-purple-50/60 border-violet-500 hover:border-violet-600 shadow-violet-500/10',
        badgeBg: 'bg-violet-500/20',
        badgeText: 'text-violet-500 dark:text-violet-400',
        badgeBorder: 'border-violet-500/40',
        targetBadge: isDarkMode ? 'text-violet-400 bg-black/40 border-violet-500/20' : 'text-violet-900 bg-violet-100 border-violet-300',
        label: isDarkMode ? 'text-violet-400/90' : 'text-violet-800',
        titleHover: isDarkMode ? 'group-hover:text-violet-300' : 'group-hover:text-violet-800',
        info: isDarkMode ? 'text-violet-400' : 'text-violet-800',
        button: 'bg-gradient-to-r from-violet-600 via-purple-500 to-violet-600 hover:from-violet-500 hover:to-purple-400 text-white shadow-lg shadow-violet-600/30',
        iconColor: 'text-violet-500 dark:text-violet-400',
      };
    case 'pink':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-rose-950/80 via-slate-900 to-pink-950/50 border-rose-500/90 hover:border-rose-400 shadow-rose-500/15'
          : 'bg-gradient-to-br from-rose-50 via-white to-rose-50/60 border-rose-500 hover:border-rose-600 shadow-rose-500/10',
        badgeBg: 'bg-rose-500/20',
        badgeText: 'text-rose-500 dark:text-rose-400',
        badgeBorder: 'border-rose-500/40',
        targetBadge: isDarkMode ? 'text-rose-400 bg-black/40 border-rose-500/20' : 'text-rose-900 bg-rose-100 border-rose-300',
        label: isDarkMode ? 'text-rose-400/90' : 'text-rose-800',
        titleHover: isDarkMode ? 'group-hover:text-rose-300' : 'group-hover:text-rose-800',
        info: isDarkMode ? 'text-rose-400' : 'text-rose-800',
        button: 'bg-gradient-to-r from-rose-600 via-pink-500 to-rose-600 hover:from-rose-500 hover:to-pink-400 text-white shadow-lg shadow-rose-600/30',
        iconColor: 'text-rose-500 dark:text-rose-400',
      };
    case 'orange':
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-orange-950/80 via-slate-900 to-amber-900/50 border-orange-500/90 hover:border-orange-400 shadow-orange-500/15'
          : 'bg-gradient-to-br from-orange-50 via-white to-amber-50/60 border-orange-500 hover:border-orange-600 shadow-orange-500/10',
        badgeBg: 'bg-orange-500/20',
        badgeText: 'text-orange-500 dark:text-orange-400',
        badgeBorder: 'border-orange-500/40',
        targetBadge: isDarkMode ? 'text-orange-400 bg-black/40 border-orange-500/20' : 'text-orange-900 bg-orange-100 border-orange-300',
        label: isDarkMode ? 'text-orange-400/90' : 'text-orange-800',
        titleHover: isDarkMode ? 'group-hover:text-orange-300' : 'group-hover:text-orange-800',
        info: isDarkMode ? 'text-orange-400' : 'text-orange-800',
        button: 'bg-gradient-to-r from-orange-600 via-amber-500 to-orange-600 hover:from-orange-500 hover:to-amber-400 text-white shadow-lg shadow-orange-600/30',
        iconColor: 'text-orange-500 dark:text-orange-400',
      };
    case 'black':
      return {
        cardBg: 'bg-[#232730] border-white/18 hover:border-white/35 text-slate-100',
        badgeBg: 'bg-[#2B303B]',
        badgeText: 'text-slate-100',
        badgeBorder: 'border-white/20',
        targetBadge: 'text-slate-100 bg-[#2B303B] border-white/20',
        label: 'text-slate-100',
        titleHover: 'group-hover:text-white',
        info: 'text-slate-200',
        button: 'bg-[#2B303B] hover:bg-[#353B48] text-white border border-white/20',
        iconColor: 'text-slate-100',
      };
    default:
      return {
        cardBg: isDarkMode
          ? 'bg-gradient-to-br from-emerald-950/80 via-slate-900 to-teal-900/50 border-emerald-500/90 hover:border-emerald-400 shadow-emerald-500/15'
          : 'bg-gradient-to-br from-emerald-50 via-white to-teal-50/60 border-emerald-500 hover:border-emerald-600 shadow-emerald-500/10',
        badgeBg: 'bg-emerald-500/20',
        badgeText: 'text-emerald-500',
        badgeBorder: 'border-emerald-500/40',
        targetBadge: isDarkMode ? 'text-emerald-400 bg-black/40 border-emerald-500/20' : 'text-emerald-900 bg-emerald-100 border-emerald-300',
        label: isDarkMode ? 'text-emerald-400/90' : 'text-emerald-800',
        titleHover: isDarkMode ? 'group-hover:text-emerald-300' : 'group-hover:text-emerald-800',
        info: isDarkMode ? 'text-emerald-400' : 'text-emerald-800',
        button: 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 hover:from-emerald-400 hover:to-teal-300 text-slate-950 shadow-lg shadow-emerald-500/30',
        iconColor: 'text-emerald-500',
      };
  }
}
