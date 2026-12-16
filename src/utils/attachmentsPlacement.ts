import { AttachmentsPlacement } from '../types';

export const ATTACHMENTS_PLACEMENT_STORAGE_KEY = 'raad_attachments_placement_v1';
const USER_ATTACHMENTS_PREFIX = 'raad_attachments_placement_user_';

export const DEFAULT_ATTACHMENTS_PLACEMENT: AttachmentsPlacement = 'below_video';

export function normalizeAttachmentsPlacement(val: unknown): AttachmentsPlacement {
  if (val === 'inside_button' || val === 'below_video') {
    return val;
  }
  return DEFAULT_ATTACHMENTS_PLACEMENT;
}

export function loadSavedAttachmentsPlacement(
  userId?: string,
  serverFallback?: AttachmentsPlacement
): AttachmentsPlacement {
  if (typeof window !== 'undefined') {
    try {
      if (userId && userId.trim()) {
        const perUser = window.localStorage.getItem(`${USER_ATTACHMENTS_PREFIX}${userId.trim()}`);
        if (perUser === 'inside_button' || perUser === 'below_video') {
          return perUser;
        }
      }
      if (serverFallback === 'inside_button' || serverFallback === 'below_video') {
        return serverFallback;
      }
      const globalVal = window.localStorage.getItem(ATTACHMENTS_PLACEMENT_STORAGE_KEY);
      if (globalVal === 'inside_button' || globalVal === 'below_video') {
        return globalVal;
      }
    } catch {}
  } else if (serverFallback === 'inside_button' || serverFallback === 'below_video') {
    return serverFallback;
  }
  return DEFAULT_ATTACHMENTS_PLACEMENT;
}

export function saveAttachmentsPlacement(
  placement: AttachmentsPlacement,
  userId?: string
): AttachmentsPlacement {
  const clean = normalizeAttachmentsPlacement(placement);
  if (typeof window === 'undefined') return clean;
  try {
    window.localStorage.setItem(ATTACHMENTS_PLACEMENT_STORAGE_KEY, clean);
    if (userId && userId.trim()) {
      window.localStorage.setItem(`${USER_ATTACHMENTS_PREFIX}${userId.trim()}`, clean);
    }
  } catch {}
  return clean;
}
