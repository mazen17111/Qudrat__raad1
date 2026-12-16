import { StudyBookmarkEntry } from '../types';

const STUDY_BOOKMARK_PREFIX = 'raad_study_bookmark_v2_';
const STUDY_BOOKMARK_FALLBACK_KEY = 'raad_study_bookmark_global_v2';

type BookmarkMap = Record<string, StudyBookmarkEntry>;

function readMap(storageKey: string): BookmarkMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as BookmarkMap)
      : {};
  } catch {
    return {};
  }
}

function writeMap(storageKey: string, map: BookmarkMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {}
}

function parseMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function loadCourseStudyBookmark(
  params: {
    userId?: string;
    courseId: string;
    remoteBookmarks?: Record<string, StudyBookmarkEntry>;
  }
): StudyBookmarkEntry | null {
  const cleanCourseId = (params.courseId || 'course_default_1').trim();
  const userKey = params.userId?.trim() ? `${STUDY_BOOKMARK_PREFIX}${params.userId.trim()}` : '';

  const localUserEntry = userKey ? readMap(userKey)[cleanCourseId] : undefined;
  const globalEntry = readMap(STUDY_BOOKMARK_FALLBACK_KEY)[cleanCourseId];
  const remoteEntry = params.remoteBookmarks?.[cleanCourseId];

  const candidates = [localUserEntry, remoteEntry, globalEntry].filter(
    (entry): entry is StudyBookmarkEntry => Boolean(entry && (entry.sectionId || entry.resourceId || entry.videoId))
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => parseMs(b.updatedAt) - parseMs(a.updatedAt));
  return candidates[0];
}

export function saveCourseStudyBookmark(params: {
  userId?: string;
  courseId: string;
  sectionId?: string;
  resourceId?: string;
  videoId?: string;
  tab?: 'videos' | 'exams' | 'files';
}): BookmarkMap {
  const cleanCourseId = (params.courseId || 'course_default_1').trim();
  const userKey = params.userId?.trim() ? `${STUDY_BOOKMARK_PREFIX}${params.userId.trim()}` : '';
  const baseMap = userKey ? readMap(userKey) : readMap(STUDY_BOOKMARK_FALLBACK_KEY);
  const prev = baseMap[cleanCourseId] || {};

  const nextEntry: StudyBookmarkEntry = {
    ...(prev.sectionId ? { sectionId: prev.sectionId } : {}),
    ...(prev.resourceId ? { resourceId: prev.resourceId } : {}),
    ...(prev.videoId ? { videoId: prev.videoId } : {}),
    ...(prev.tab ? { tab: prev.tab } : {}),
    ...(params.sectionId !== undefined ? { sectionId: params.sectionId } : {}),
    ...(params.resourceId !== undefined ? { resourceId: params.resourceId } : {}),
    ...(params.videoId !== undefined ? { videoId: params.videoId } : {}),
    ...(params.tab !== undefined ? { tab: params.tab } : {}),
    updatedAt: new Date().toISOString(),
  };

  const nextMap: BookmarkMap = {
    ...baseMap,
    [cleanCourseId]: nextEntry,
  };

  if (userKey) {
    writeMap(userKey, nextMap);
  }
  const globalMap = readMap(STUDY_BOOKMARK_FALLBACK_KEY);
  writeMap(STUDY_BOOKMARK_FALLBACK_KEY, { ...globalMap, [cleanCourseId]: nextEntry });

  return nextMap;
}

export function mergeStudyBookmarks(
  localMap?: Record<string, StudyBookmarkEntry>,
  remoteMap?: Record<string, StudyBookmarkEntry>
): Record<string, StudyBookmarkEntry> {
  const merged: Record<string, StudyBookmarkEntry> = { ...(localMap || {}) };
  if (remoteMap && typeof remoteMap === 'object') {
    for (const [cid, entry] of Object.entries(remoteMap)) {
      if (!entry || typeof entry !== 'object') continue;
      const existing = merged[cid];
      if (!existing || parseMs(entry.updatedAt) >= parseMs(existing.updatedAt)) {
        merged[cid] = entry;
      }
    }
  }
  return merged;
}
