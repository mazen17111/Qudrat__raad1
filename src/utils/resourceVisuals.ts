import type React from 'react';
import { ResourceItem } from '../types';

export function normalizeResourceHex(raw: unknown, fallback = '#2563eb'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeResourceHex(hex, '#2563eb').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function isLightResourceColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

export interface ResourceVisualStyleResult {
  hasCustomColor: boolean;
  isSelectedLightFill: boolean;
  style?: React.CSSProperties;
  badgeStyle?: React.CSSProperties;
  accentColor?: string;
}

export function getResourceVisualStyle(
  res: Partial<ResourceItem> | null | undefined,
  options: {
    isSelected?: boolean;
    isDarkMode?: boolean;
  } = {}
): ResourceVisualStyleResult {
  const { isSelected = false, isDarkMode = true } = options;
  if (!res) return { hasCustomColor: false, isSelectedLightFill: false };

  const mode = res.colorMode === 'solid' || res.colorMode === 'gradient' ? res.colorMode : 'default';
  if (mode === 'default') {
    return { hasCustomColor: false, isSelectedLightFill: false };
  }

  const primary = normalizeResourceHex(res.colorPrimary, '#2563eb');
  const secondary = normalizeResourceHex(res.colorSecondary, '#7c3aed');

  if (mode === 'solid') {
    const lightFill = isLightResourceColor(primary);
    if (isSelected) {
      return {
        hasCustomColor: true,
        isSelectedLightFill: lightFill,
        accentColor: primary,
        style: {
          background: primary,
          borderColor: lightFill ? 'rgba(15, 23, 42, 0.25)' : 'rgba(255, 255, 255, 0.28)',
          color: lightFill ? '#0f172a' : '#ffffff',
          boxShadow: `0 6px 18px ${primary}45`,
        },
        badgeStyle: {
          backgroundColor: lightFill ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.22)',
          color: lightFill ? '#0f172a' : '#ffffff',
          borderColor: lightFill ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.26)',
        },
      };
    }

    return {
      hasCustomColor: true,
      isSelectedLightFill: false,
      accentColor: primary,
      style: {
        background: isDarkMode
          ? `linear-gradient(135deg, ${primary}2b, ${primary}14)`
          : `linear-gradient(135deg, ${primary}20, ${primary}0d)`,
        borderColor: `${primary}6b`,
        color: isDarkMode ? '#f1f5f9' : '#0f172a',
      },
      badgeStyle: {
        backgroundColor: `${primary}29`,
        color: isDarkMode ? '#ffffff' : '#0f172a',
        borderColor: `${primary}55`,
      },
    };
  }

  // mode === 'gradient'
  const avgLight = (isLightResourceColor(primary) ? 1 : 0) + (isLightResourceColor(secondary) ? 1 : 0) >= 2;
  if (isSelected) {
    return {
      hasCustomColor: true,
      isSelectedLightFill: avgLight,
      accentColor: primary,
      style: {
        background: `linear-gradient(135deg, ${primary}, ${secondary})`,
        borderColor: avgLight ? 'rgba(15, 23, 42, 0.25)' : 'rgba(255, 255, 255, 0.30)',
        color: avgLight ? '#0f172a' : '#ffffff',
        boxShadow: `0 6px 18px ${primary}42`,
      },
      badgeStyle: {
        backgroundColor: avgLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.22)',
        color: avgLight ? '#0f172a' : '#ffffff',
        borderColor: avgLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.26)',
      },
    };
  }

  return {
    hasCustomColor: true,
    isSelectedLightFill: false,
    accentColor: primary,
    style: {
      background: isDarkMode
        ? `linear-gradient(135deg, ${primary}2e, ${secondary}28)`
        : `linear-gradient(135deg, ${primary}22, ${secondary}1e)`,
      borderColor: `${primary}70`,
      color: isDarkMode ? '#f1f5f9' : '#0f172a',
    },
    badgeStyle: {
      background: `linear-gradient(135deg, ${primary}35, ${secondary}35)`,
      color: isDarkMode ? '#ffffff' : '#0f172a',
      borderColor: `${primary}60`,
    },
  };
}
