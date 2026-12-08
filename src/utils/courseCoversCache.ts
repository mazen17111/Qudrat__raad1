import { CourseItem } from '../types';

export const COURSE_COVERS_STORAGE_KEY = 'raad_course_covers_v1';
const COURSE_COVERS_CACHE_NAME = 'raad-course-covers-v1';
const COURSE_COVERS_UPDATED_EVENT = 'raad-course-covers-updated';
const MAX_LOCALSTORAGE_DATAURL_CHARS = 480_000;
const GENERIC_DEFAULT_COVER_PREFIX = 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173';

export interface PersistedCourseCoverEntry {
  courseId: string;
  imageUrl: string;
  dataUrl?: string;
  serverImageUrl?: string;
  updatedAt: number;
}

type CourseCoversStoreMap = Record<string, PersistedCourseCoverEntry>;

let inMemoryBlobUrls = new Map<string, string>();
let inFlightCacheRequests = new Set<string>();

function readCoversStore(): CourseCoversStoreMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(COURSE_COVERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as CourseCoversStoreMap;
    }
  } catch {}
  return {};
}

function writeCoversStore(store: CourseCoversStoreMap): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(COURSE_COVERS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // If localStorage is near quota, trim largest inline dataUrls except newest 4
    try {
      const sorted = Object.values(store).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const trimmed: CourseCoversStoreMap = {};
      sorted.forEach((entry, idx) => {
        trimmed[entry.courseId] =
          idx < 4
            ? entry
            : {
                courseId: entry.courseId,
                imageUrl: entry.imageUrl,
                serverImageUrl: entry.serverImageUrl,
                updatedAt: entry.updatedAt,
              };
      });
      localStorage.setItem(COURSE_COVERS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {}
  }
}

function emitCourseCoversUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(COURSE_COVERS_UPDATED_EVENT));
  } catch {}
}

export function subscribeCourseCoversUpdated(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(COURSE_COVERS_UPDATED_EVENT, listener);
  return () => window.removeEventListener(COURSE_COVERS_UPDATED_EVENT, listener);
}

export function isGenericDefaultCoverUrl(url?: string | null): boolean {
  const clean = (url || '').trim();
  return !clean || clean.startsWith(GENERIC_DEFAULT_COVER_PREFIX);
}

export function saveCourseCoverLocally(
  courseId: string,
  imageUrl: string,
  options: { dataUrl?: string; serverImageUrl?: string; emit?: boolean } = {}
): void {
  if (!courseId || typeof window === 'undefined') return;
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl && !options.dataUrl && !options.serverImageUrl) return;

  const store = readCoversStore();
  const prev = store[courseId];

  const resolvedDataUrl =
    options.dataUrl && options.dataUrl.length <= MAX_LOCALSTORAGE_DATAURL_CHARS
      ? options.dataUrl
      : cleanUrl.startsWith('data:image/') && cleanUrl.length <= MAX_LOCALSTORAGE_DATAURL_CHARS
      ? cleanUrl
      : prev?.imageUrl === cleanUrl
      ? prev?.dataUrl
      : undefined;

  const nextEntry: PersistedCourseCoverEntry = {
    courseId,
    imageUrl: cleanUrl || prev?.imageUrl || '',
    ...(resolvedDataUrl ? { dataUrl: resolvedDataUrl } : {}),
    ...(options.serverImageUrl || prev?.serverImageUrl
      ? { serverImageUrl: options.serverImageUrl || prev?.serverImageUrl }
      : {}),
    updatedAt: Date.now(),
  };

  store[courseId] = nextEntry;
  writeCoversStore(store);

  if (options.emit !== false) {
    emitCourseCoversUpdated();
  }
}

export function getPersistedCourseCoverEntry(courseId?: string | null): PersistedCourseCoverEntry | null {
  if (!courseId) return null;
  const store = readCoversStore();
  return store[courseId] || null;
}

export function getFallbackCourseCoverCandidates(
  courseId?: string | null,
  primaryUrl?: string | null
): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string | null) => {
    const clean = (u || '').trim();
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  const entry = getPersistedCourseCoverEntry(courseId);
  if (courseId) {
    const blobUrl = inMemoryBlobUrls.get(courseId);
    if (blobUrl) pushUnique(blobUrl);
  }
  if (entry?.dataUrl) {
    pushUnique(entry.dataUrl);
  }
  pushUnique(primaryUrl);
  if (entry?.serverImageUrl) {
    pushUnique(entry.serverImageUrl);
  }
  if (courseId) {
    pushUnique(`/api/course-covers/${encodeURIComponent(courseId)}/image`);
  }
  if (entry?.imageUrl) {
    pushUnique(entry.imageUrl);
  }

  return candidates;
}

export function hydrateCoursesWithPersistedCovers(courses: CourseItem[]): CourseItem[] {
  if (!Array.isArray(courses) || courses.length === 0) return courses;
  const store = readCoversStore();
  let changed = false;

  const next = courses.map((course) => {
    const entry = store[course.id];
    const currentUrl = (course.imageUrl || '').trim();

    if (currentUrl && !isGenericDefaultCoverUrl(currentUrl)) {
      if (!entry || entry.imageUrl !== currentUrl) {
        saveCourseCoverLocally(course.id, currentUrl, { emit: false });
      }
      return course;
    }

    if (entry) {
      const replacement = entry.dataUrl || entry.serverImageUrl || entry.imageUrl;
      if (replacement && replacement !== currentUrl) {
        changed = true;
        return { ...course, imageUrl: replacement };
      }
    }
    return course;
  });

  return changed ? next : courses;
}

function blobToCompressedDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let w = img.naturalWidth || img.width || 720;
          let h = img.naturalHeight || img.height || 405;
          const maxDim = 760;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(objUrl);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/jpeg', 0.72);
          if (out.length > MAX_LOCALSTORAGE_DATAURL_CHARS) {
            out = canvas.toDataURL('image/jpeg', 0.52);
          }
          URL.revokeObjectURL(objUrl);
          resolve(out.length <= MAX_LOCALSTORAGE_DATAURL_CHARS ? out : null);
        } catch {
          URL.revokeObjectURL(objUrl);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    } catch {
      resolve(null);
    }
  });
}

async function storeBlobInCacheStorage(courseId: string, blob: Blob): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(COURSE_COVERS_CACHE_NAME);
    const cacheKey = new Request(`/__raad_course_cover__/${encodeURIComponent(courseId)}`);
    await cache.put(
      cacheKey,
      new Response(blob, {
        headers: {
          'Content-Type': blob.type || 'image/jpeg',
          'Cache-Control': 'max-age=31536000',
        },
      })
    );
  } catch {}
}

export async function readCourseCoverBlobFromCacheStorage(courseId: string): Promise<string | null> {
  if (typeof window === 'undefined' || !courseId) return null;
  const existing = inMemoryBlobUrls.get(courseId);
  if (existing) return existing;
  if (!('caches' in window)) return null;
  try {
    const cache = await window.caches.open(COURSE_COVERS_CACHE_NAME);
    const match = await cache.match(`/__raad_course_cover__/${encodeURIComponent(courseId)}`);
    if (!match) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    const blobUrl = URL.createObjectURL(blob);
    inMemoryBlobUrls.set(courseId, blobUrl);
    return blobUrl;
  } catch {
    return null;
  }
}

/**
 * Ensures a course cover image is permanently cached inside:
 * 1. Browser Cache API (unlimited binary cache)
 * 2. Browser localStorage (compressed JPEG DataURL fallback)
 * 3. Express server disk vault (/api/course-covers) for all old and brand-new students
 */
export async function cacheCourseCoverAssets(courseId: string, imageUrl?: string | null): Promise<void> {
  if (typeof window === 'undefined' || !courseId) return;
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl) return;

  saveCourseCoverLocally(courseId, cleanUrl, { emit: false });

  if (inFlightCacheRequests.has(courseId)) return;
  const existing = getPersistedCourseCoverEntry(courseId);
  if (existing?.dataUrl && existing.imageUrl === cleanUrl) {
    return;
  }

  inFlightCacheRequests.add(courseId);
  try {
    if (cleanUrl.startsWith('data:image/')) {
      try {
        const res = await fetch(cleanUrl);
        const blob = await res.blob();
        await storeBlobInCacheStorage(courseId, blob);
      } catch {}
      saveCourseCoverLocally(courseId, cleanUrl, { dataUrl: cleanUrl, emit: false });
      return;
    }

    // Try fetching same-origin / server-cached copy first (no CORS issue)
    const fetchTargets = cleanUrl.startsWith('/')
      ? [cleanUrl]
      : [cleanUrl, `/api/course-covers/${encodeURIComponent(courseId)}/image`];

    for (const target of fetchTargets) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(target, {
          method: 'GET',
          signal: controller.signal,
        }).finally(() => window.clearTimeout(timer));

        if (!resp.ok) continue;
        const ctype = (resp.headers.get('content-type') || '').toLowerCase();
        if (!ctype.startsWith('image/')) continue;

        const blob = await resp.blob();
        if (!blob || blob.size === 0) continue;

        await storeBlobInCacheStorage(courseId, blob);
        const objUrl = URL.createObjectURL(blob);
        inMemoryBlobUrls.set(courseId, objUrl);

        const dataUrl = await blobToCompressedDataUrl(blob);
        saveCourseCoverLocally(courseId, cleanUrl, {
          dataUrl: dataUrl || undefined,
          serverImageUrl: `/api/course-covers/${encodeURIComponent(courseId)}/image`,
          emit: true,
        });
        return;
      } catch {}
    }
  } finally {
    inFlightCacheRequests.delete(courseId);
  }
}

export function pushCourseCoversToServerSilent(courses: CourseItem[]): void {
  if (typeof window === 'undefined' || !Array.isArray(courses) || courses.length === 0) return;
  const payload = courses
    .filter((c) => Boolean(c?.id && c?.imageUrl && c.imageUrl.trim()))
    .map((c) => ({
      courseId: c.id,
      imageUrl: c.imageUrl!.trim(),
    }));
  if (payload.length === 0) return;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    fetch('/api/course-covers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ covers: payload }),
      signal: controller.signal,
    })
      .then(async (resp) => {
        if (!resp.ok) return;
        const data = await resp.json().catch(() => null);
        if (data?.covers && typeof data.covers === 'object') {
          Object.values(data.covers as Record<string, PersistedCourseCoverEntry>).forEach((entry) => {
            if (entry?.courseId) {
              saveCourseCoverLocally(entry.courseId, entry.imageUrl || '', {
                dataUrl: entry.dataUrl,
                serverImageUrl: entry.serverImageUrl,
                emit: false,
              });
            }
          });
          emitCourseCoversUpdated();
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
  } catch {}
}

export async function syncCourseCoversFromServerFallback(): Promise<CourseCoversStoreMap | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    const resp = await fetch('/api/course-covers', {
      method: 'GET',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (!resp.ok) return null;
    const ctype = resp.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) return null;

    const data = await resp.json();
    const covers = data?.covers as Record<string, PersistedCourseCoverEntry> | undefined;
    if (!covers || typeof covers !== 'object') return null;

    let updated = false;
    Object.values(covers).forEach((entry) => {
      if (entry?.courseId && (entry.imageUrl || entry.serverImageUrl || entry.dataUrl)) {
        saveCourseCoverLocally(entry.courseId, entry.imageUrl || '', {
          dataUrl: entry.dataUrl,
          serverImageUrl: entry.serverImageUrl,
          emit: false,
        });
        updated = true;
      }
    });

    if (updated) {
      emitCourseCoversUpdated();
    }
    return readCoversStore();
  } catch {
    return null;
  }
}
