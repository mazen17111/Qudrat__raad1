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

function getResourceColorLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isLightResourceColor(hex: string): boolean {
  return getResourceColorLuminance(hex) > 0.62;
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
  const { isSelected = false } = options;
  if (!res) return { hasCustomColor: false, isSelectedLightFill: false };

  const mode = res.colorMode === 'solid' || res.colorMode === 'gradient' ? res.colorMode : 'default';
  if (mode === 'default') {
    return { hasCustomColor: false, isSelectedLightFill: false };
  }

  const primary = normalizeResourceHex(res.colorPrimary, '#2563eb');
  const secondary = normalizeResourceHex(res.colorSecondary, '#7c3aed');

  if (mode === 'solid') {
    const lightFill = isLightResourceColor(primary);
    return {
      hasCustomColor: true,
      isSelectedLightFill: lightFill,
      accentColor: primary,
      style: {
        backgroundColor: primary,
        background: primary,
        borderColor: isSelected
          ? lightFill
            ? '#0f172a'
            : '#ffffff'
          : lightFill
          ? 'rgba(15, 23, 42, 0.24)'
          : 'rgba(255, 255, 255, 0.30)',
        color: lightFill ? '#0f172a' : '#ffffff',
        boxShadow: isSelected
          ? lightFill
            ? `0 0 0 2px rgba(15, 23, 42, 0.72), 0 8px 20px ${primary}55`
            : `0 0 0 2px rgba(255, 255, 255, 0.90), 0 8px 20px ${primary}55`
          : `0 3px 10px ${primary}30`,
      },
      badgeStyle: {
        backgroundColor: lightFill ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.22)',
        color: lightFill ? '#0f172a' : '#ffffff',
        borderColor: lightFill ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.30)',
      },
    };
  }

  // mode === 'gradient'
  const avgLuminance = (getResourceColorLuminance(primary) + getResourceColorLuminance(secondary)) / 2;
  const avgLight =
    avgLuminance > 0.60 ||
    (isLightResourceColor(primary) ? 1 : 0) + (isLightResourceColor(secondary) ? 1 : 0) >= 2;

  return {
    hasCustomColor: true,
    isSelectedLightFill: avgLight,
    accentColor: primary,
    style: {
      backgroundColor: primary,
      background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
      borderColor: isSelected
        ? avgLight
          ? '#0f172a'
          : '#ffffff'
        : avgLight
        ? 'rgba(15, 23, 42, 0.24)'
        : 'rgba(255, 255, 255, 0.30)',
      color: avgLight ? '#0f172a' : '#ffffff',
      boxShadow: isSelected
        ? avgLight
          ? `0 0 0 2px rgba(15, 23, 42, 0.72), 0 8px 20px ${primary}52`
          : `0 0 0 2px rgba(255, 255, 255, 0.90), 0 8px 20px ${primary}52`
        : `0 3px 10px ${primary}30`,
    },
    badgeStyle: {
      backgroundColor: avgLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.22)',
      color: avgLight ? '#0f172a' : '#ffffff',
      borderColor: avgLight ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.30)',
    },
  };
}
