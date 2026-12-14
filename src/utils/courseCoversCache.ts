import { CourseItem } from '../types';
import {
  PINNED_DEFAULT_COURSE_COVER_URL,
  PINNED_DEFAULT_COURSE_COVER_VERSION,
} from '../firebase';

export const COURSE_COVERS_STORAGE_KEY = 'raad_course_covers_v1';
const COURSE_COVERS_CACHE_NAME = 'raad-course-covers-v1';
const COURSE_COVERS_UPDATED_EVENT = 'raad-course-covers-updated';
const MAX_LOCALSTORAGE_DATAURL_CHARS = 480_000;

export interface PersistedCourseCoverEntry {
  courseId: string;
  imageUrl: string;
  dataUrl?: string;
  serverImageUrl?: string;
  sourceVersion?: number;
  updatedAt: number;
}

type CourseCoversStoreMap = Record<string, PersistedCourseCoverEntry>;

const inMemoryBlobUrls = new Map<string, { blobUrl: string; imageUrl: string; version: number }>();
const inFlightCacheRequests = new Set<string>();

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

const COURSE_COVERS_BROADCAST_CHANNEL = 'raad_course_covers_sync_v1';

function emitCourseCoversUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(COURSE_COVERS_UPDATED_EVENT));
  } catch {}
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(COURSE_COVERS_BROADCAST_CHANNEL);
      ch.postMessage({ type: 'covers_updated', at: Date.now() });
      ch.close();
    }
  } catch {}
}

export function subscribeCourseCoversUpdated(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(COURSE_COVERS_UPDATED_EVENT, handler);
  const storageHandler = (ev: StorageEvent) => {
    if (ev.key === COURSE_COVERS_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', storageHandler);
  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(COURSE_COVERS_BROADCAST_CHANNEL);
      channel.onmessage = () => listener();
    }
  } catch {}
  return () => {
    window.removeEventListener(COURSE_COVERS_UPDATED_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
    try {
      channel?.close();
    } catch {}
  };
}

export function isGenericDefaultCoverUrl(url?: string | null): boolean {
  const clean = (url || '').trim();
  return !clean || clean.includes('images.unsplash.com');
}

export function isLikelyNonDirectImageUrl(url?: string | null): boolean {
  const clean = (url || '').trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:') || clean.startsWith('/')) {
    return false;
  }
  return /\.(html?|php|aspx?|jsp)(\?.*|#.*)?$/i.test(clean);
}

export function isLegacyServerUploadsPath(url?: string | null): boolean {
  const clean = (url || '').trim();
  return clean.startsWith('/uploads/') || clean.startsWith('uploads/');
}

export function normalizeDirectExternalImageUrl(rawUrl?: string | null): string {
  let clean = (rawUrl || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!clean) return '';
  if (clean.startsWith('data:') || clean.startsWith('blob:') || clean.startsWith('/')) {
    return clean;
  }
  if (
    !clean.startsWith('http://') &&
    !clean.startsWith('https://') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(clean)
  ) {
    clean = `https://${clean}`;
  }
  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const driveId = fileMatch?.[1] || u.searchParams.get('id') || '';
      if (driveId) {
        return `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`;
      }
    }
    if (host.includes('dropbox.com')) {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    }
  } catch {}
  return clean;
}

export function getImageProxyUrl(rawUrl?: string | null, version?: number): string {
  const normalized = normalizeDirectExternalImageUrl(rawUrl);
  if (!normalized || !/^https?:\/\//i.test(normalized)) return '';
  const ts = Number(version) || 0;
  return `/api/image-proxy?url=${encodeURIComponent(normalized)}${ts ? `&v=${ts}` : ''}`;
}

export function getVersionedCoverUrl(
  courseId?: string | null,
  rawUrl?: string | null,
  version?: number
): string {
  const clean = (rawUrl || '').trim();
  const ts = Number(version) || 0;
  if (!clean) {
    return '';
  }
  if (clean.startsWith('data:') || clean.startsWith('blob:')) {
    return clean;
  }
  if (clean.startsWith('/api/image-proxy')) {
    if (ts && !/[?&]v=/.test(clean)) {
      return `${clean}${clean.includes('?') ? '&' : '?'}v=${ts}`;
    }
    return clean;
  }
  if (clean.startsWith('/api/course-covers/')) {
    const base = clean.split('?')[0];
    return ts ? `${base}?v=${ts}` : clean;
  }
  if (!ts) return clean;
  // Preserve signed URLs so signatures remain valid
  if (/[?&](X-Amz-|Signature=|Expires=|token=|GoogleAccessId=)/i.test(clean)) {
    return clean;
  }
  try {
    const hashIdx = clean.indexOf('#');
    const hash = hashIdx >= 0 ? clean.slice(hashIdx) : '';
    const withoutHash = hashIdx >= 0 ? clean.slice(0, hashIdx) : clean;
    const [pathPart, queryPart = ''] = withoutHash.split('?');
    const params = new URLSearchParams(queryPart);
    params.set('v', String(ts));
    const nextQuery = params.toString();
    return `${pathPart}${nextQuery ? `?${nextQuery}` : ''}${hash}`;
  } catch {
    return clean;
  }
}

export async function invalidateCourseCoverBrowserCache(courseId?: string | null): Promise<void> {
  if (typeof window === 'undefined' || !courseId) return;
  const cachedBlob = inMemoryBlobUrls.get(courseId);
  if (cachedBlob) {
    try {
      URL.revokeObjectURL(cachedBlob.blobUrl);
    } catch {}
    inMemoryBlobUrls.delete(courseId);
  }
  if ('caches' in window) {
    try {
      const cache = await window.caches.open(COURSE_COVERS_CACHE_NAME);
      await cache.delete(`/__raad_course_cover__/${encodeURIComponent(courseId)}`);
    } catch {}
  }
}

export function saveCourseCoverLocally(
  courseId: string,
  imageUrl: string,
  options: {
    dataUrl?: string;
    serverImageUrl?: string;
    emit?: boolean;
    version?: number;
    forceRefresh?: boolean;
  } = {}
): void {
  if (!courseId || typeof window === 'undefined') return;
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl && !options.dataUrl && !options.serverImageUrl) return;

  const store = readCoversStore();
  const prev = store[courseId];
  const urlChanged = Boolean(cleanUrl && prev?.imageUrl && prev.imageUrl !== cleanUrl);
  const incomingVersion = Number(options.version) || 0;
  const prevSourceVersion = Number(prev?.sourceVersion) || 0;
  const versionAdvanced = Boolean(incomingVersion && incomingVersion > prevSourceVersion);

  if (options.forceRefresh || urlChanged || versionAdvanced) {
    void invalidateCourseCoverBrowserCache(courseId);
  }

  const nextSourceVersion =
    incomingVersion > 0
      ? Math.max(incomingVersion, urlChanged || options.forceRefresh ? 0 : prevSourceVersion)
      : urlChanged || options.forceRefresh
      ? Date.now()
      : prevSourceVersion;
  const nextUpdatedAt = Math.max(incomingVersion, Date.now());
  const rawServerUrl = options.serverImageUrl || (!urlChanged ? prev?.serverImageUrl : undefined);
  const resolvedServerUrl = rawServerUrl
    ? getVersionedCoverUrl(courseId, rawServerUrl, nextSourceVersion || nextUpdatedAt)
    : undefined;

  const resolvedDataUrl =
    options.dataUrl && options.dataUrl.length <= MAX_LOCALSTORAGE_DATAURL_CHARS
      ? options.dataUrl
      : cleanUrl.startsWith('data:image/') && cleanUrl.length <= MAX_LOCALSTORAGE_DATAURL_CHARS
      ? cleanUrl
      : !urlChanged && !options.forceRefresh && prev?.imageUrl === cleanUrl
      ? prev?.dataUrl
      : undefined;

  const nextEntry: PersistedCourseCoverEntry = {
    courseId,
    imageUrl: cleanUrl || prev?.imageUrl || '',
    ...(resolvedDataUrl ? { dataUrl: resolvedDataUrl } : {}),
    ...(resolvedServerUrl ? { serverImageUrl: resolvedServerUrl } : {}),
    ...(nextSourceVersion > 0 ? { sourceVersion: nextSourceVersion } : {}),
    updatedAt: nextUpdatedAt,
  };

  store[courseId] = nextEntry;
  writeCoversStore(store);

  if (options.emit === true) {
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
  primaryUrl?: string | null,
  imageVersion?: number
): string[] {
  const candidates: string[] = [];
  const pushUnique = (u?: string | null) => {
    const clean = (u || '').trim();
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  const entry = getPersistedCourseCoverEntry(courseId);
  const cleanPrimary = (primaryUrl || '').trim();
  const normalizedPrimary = normalizeDirectExternalImageUrl(cleanPrimary);
  const primaryIsNonDirect = isLikelyNonDirectImageUrl(normalizedPrimary || cleanPrimary);
  const primaryIsUploadsPath = isLegacyServerUploadsPath(cleanPrimary);
  const primaryIsCustom = Boolean(
    cleanPrimary && !isGenericDefaultCoverUrl(cleanPrimary) && !primaryIsNonDirect && !primaryIsUploadsPath
  );
  const versionToUse = Math.max(Number(imageVersion) || 0, entry?.sourceVersion || 0);
  const primaryDiffersFromSaved = Boolean(
    cleanPrimary &&
      !isGenericDefaultCoverUrl(cleanPrimary) &&
      entry?.imageUrl &&
      entry.imageUrl !== cleanPrimary &&
      entry.imageUrl !== normalizedPrimary
  );

  // If the admin just pasted or uploaded a brand-new image in the editor, prioritize that URL + same-origin proxy
  if (primaryDiffersFromSaved) {
    if (cleanPrimary.startsWith('data:') || cleanPrimary.startsWith('blob:')) {
      pushUnique(cleanPrimary);
      return candidates;
    }
    if (!primaryIsNonDirect && !primaryIsUploadsPath) {
      if (versionToUse > 0) {
        pushUnique(getVersionedCoverUrl(courseId, normalizedPrimary || cleanPrimary, versionToUse));
      }
      if (normalizedPrimary && normalizedPrimary !== cleanPrimary) {
        pushUnique(normalizedPrimary);
      }
      pushUnique(cleanPrimary);
    }
    pushUnique(getImageProxyUrl(normalizedPrimary || cleanPrimary, versionToUse));
    if (courseId && !cleanPrimary.startsWith('data:')) {
      pushUnique(`/api/course-covers/${encodeURIComponent(courseId)}/image${versionToUse ? `?v=${versionToUse}` : ''}`);
    }
    return candidates;
  }

  const localMatchesPrimary =
    !primaryIsCustom ||
    primaryIsNonDirect ||
    primaryIsUploadsPath ||
    ((entry?.imageUrl === cleanPrimary || entry?.imageUrl === normalizedPrimary) &&
      (!imageVersion || (entry?.sourceVersion || 0) >= imageVersion));

  if (localMatchesPrimary && courseId) {
    const mem = inMemoryBlobUrls.get(courseId);
    if (
      mem &&
      (!primaryIsCustom || mem.imageUrl === cleanPrimary || mem.imageUrl === normalizedPrimary || primaryIsNonDirect)
    ) {
      pushUnique(mem.blobUrl);
    }
  }

  if (cleanPrimary && !primaryIsNonDirect && !primaryIsUploadsPath) {
    if (cleanPrimary.startsWith('/')) {
      pushUnique(getVersionedCoverUrl(courseId, cleanPrimary, versionToUse));
      pushUnique(cleanPrimary);
    } else {
      if (versionToUse > 0) {
        pushUnique(getVersionedCoverUrl(courseId, normalizedPrimary || cleanPrimary, versionToUse));
      }
      if (normalizedPrimary && normalizedPrimary !== cleanPrimary) {
        pushUnique(normalizedPrimary);
      }
      pushUnique(cleanPrimary);
    }
  }

  if (cleanPrimary) {
    pushUnique(getImageProxyUrl(normalizedPrimary || cleanPrimary, versionToUse));
  }
  if (entry?.serverImageUrl) {
    pushUnique(getVersionedCoverUrl(courseId, entry.serverImageUrl, versionToUse));
  }
  if (courseId && !cleanPrimary.startsWith('data:')) {
    pushUnique(`/api/course-covers/${encodeURIComponent(courseId)}/image${versionToUse ? `?v=${versionToUse}` : ''}`);
  }
  if (localMatchesPrimary && entry?.dataUrl && !candidates.includes(entry.dataUrl)) {
    pushUnique(entry.dataUrl);
  }
  if (entry?.imageUrl && !isLikelyNonDirectImageUrl(entry.imageUrl) && !isLegacyServerUploadsPath(entry.imageUrl)) {
    const normEntry = normalizeDirectExternalImageUrl(entry.imageUrl);
    pushUnique(normEntry || entry.imageUrl);
    pushUnique(getVersionedCoverUrl(courseId, normEntry || entry.imageUrl, entry.sourceVersion || versionToUse));
  }

  if (courseId === 'course_default_1') {
    pushUnique(
      getVersionedCoverUrl(
        courseId,
        PINNED_DEFAULT_COURSE_COVER_URL,
        PINNED_DEFAULT_COURSE_COVER_VERSION
      )
    );
    pushUnique(PINNED_DEFAULT_COURSE_COVER_URL);
    pushUnique(
      getImageProxyUrl(PINNED_DEFAULT_COURSE_COVER_URL, PINNED_DEFAULT_COURSE_COVER_VERSION)
    );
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
    const courseVersion = Number(course.imageVersion) || 0;
    const entrySourceVersion = Number(entry?.sourceVersion) || 0;
    const currentIsInvalidOrGeneric =
      !currentUrl ||
      isGenericDefaultCoverUrl(currentUrl) ||
      isLikelyNonDirectImageUrl(currentUrl) ||
      isLegacyServerUploadsPath(currentUrl);

    // Only replace course URL from local cache if current URL is invalid/generic OR local save has a strictly newer explicit sourceVersion AND remote also has an explicit version below it
    if (
      entry &&
      (!isGenericDefaultCoverUrl(entry.imageUrl) || Boolean(entry.dataUrl) || Boolean(entry.serverImageUrl)) &&
      (currentIsInvalidOrGeneric || (courseVersion > 0 && entrySourceVersion > courseVersion))
    ) {
      const safeDirectEntryUrl =
        entry.imageUrl &&
        !isGenericDefaultCoverUrl(entry.imageUrl) &&
        !isLikelyNonDirectImageUrl(entry.imageUrl) &&
        !isLegacyServerUploadsPath(entry.imageUrl)
          ? normalizeDirectExternalImageUrl(entry.imageUrl)
          : '';
      const replacement =
        safeDirectEntryUrl ||
        getVersionedCoverUrl(course.id, entry.serverImageUrl, entrySourceVersion || entry.updatedAt) ||
        entry.dataUrl ||
        getVersionedCoverUrl(course.id, undefined, entrySourceVersion || entry.updatedAt);
      if (replacement && (replacement !== currentUrl || courseVersion < entrySourceVersion)) {
        changed = true;
        return {
          ...course,
          imageUrl: replacement,
          imageVersion: Math.max(courseVersion, entrySourceVersion || entry.updatedAt || 0) || undefined,
        };
      }
    }

    if (
      currentUrl &&
      !isGenericDefaultCoverUrl(currentUrl) &&
      !isLikelyNonDirectImageUrl(currentUrl) &&
      !isLegacyServerUploadsPath(currentUrl)
    ) {
      const normalizedCurrent = currentUrl.startsWith('data:')
        ? currentUrl
        : normalizeDirectExternalImageUrl(currentUrl);
      const urlDiffers = Boolean(!entry || entry.imageUrl !== normalizedCurrent);
      const versionNewer = Boolean(courseVersion > entrySourceVersion);
      if (urlDiffers || versionNewer) {
        saveCourseCoverLocally(course.id, normalizedCurrent, {
          emit: false,
          version: courseVersion || undefined,
          forceRefresh: urlDiffers || versionNewer,
        });
      }
      if (!course.imageVersion && (entrySourceVersion || entry?.updatedAt)) {
        changed = true;
        return { ...course, imageVersion: entrySourceVersion || entry?.updatedAt };
      }
      return course;
    }

    if (entry && !isGenericDefaultCoverUrl(entry.imageUrl)) {
      const safeDirectEntryUrl =
        entry.imageUrl &&
        !isLikelyNonDirectImageUrl(entry.imageUrl) &&
        !isLegacyServerUploadsPath(entry.imageUrl)
          ? normalizeDirectExternalImageUrl(entry.imageUrl)
          : '';
      const replacement =
        safeDirectEntryUrl ||
        getVersionedCoverUrl(course.id, entry.serverImageUrl, entrySourceVersion || entry.updatedAt) ||
        entry.dataUrl;
      if (replacement && replacement !== currentUrl) {
        changed = true;
        return { ...course, imageUrl: replacement, imageVersion: entrySourceVersion || entry.updatedAt };
      }
    }
    if (currentUrl && currentUrl.includes('images.unsplash.com')) {
      changed = true;
      if (course.id === 'course_default_1') {
        return {
          ...course,
          imageUrl: PINNED_DEFAULT_COURSE_COVER_URL,
          imageVersion: Math.max(courseVersion, PINNED_DEFAULT_COURSE_COVER_VERSION),
        };
      }
      return { ...course, imageUrl: '' };
    }
    if (course.id === 'course_default_1' && (!currentUrl || currentIsInvalidOrGeneric)) {
      changed = true;
      return {
        ...course,
        imageUrl: PINNED_DEFAULT_COURSE_COVER_URL,
        imageVersion: Math.max(courseVersion, PINNED_DEFAULT_COURSE_COVER_VERSION),
      };
    }
    if (
      course.id === 'course_default_1' &&
      currentUrl === PINNED_DEFAULT_COURSE_COVER_URL &&
      courseVersion < PINNED_DEFAULT_COURSE_COVER_VERSION
    ) {
      changed = true;
      return {
        ...course,
        imageVersion: PINNED_DEFAULT_COURSE_COVER_VERSION,
      };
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

async function storeBlobInCacheStorage(
  courseId: string,
  blob: Blob,
  imageUrl: string,
  version: number
): Promise<void> {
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
          'X-Raad-Image-Url': encodeURIComponent(imageUrl),
          'X-Raad-Version': String(version),
        },
      })
    );
  } catch {}
}

export async function readCourseCoverBlobFromCacheStorage(
  courseId: string,
  expectedImageUrl?: string | null,
  expectedVersion?: number
): Promise<string | null> {
  if (typeof window === 'undefined' || !courseId) return null;
  const cleanExpected = (expectedImageUrl || '').trim();
  const hasExpectedUrl = Boolean(cleanExpected && !isGenericDefaultCoverUrl(cleanExpected));
  const minVersion = Number(expectedVersion) || 0;

  const existing = inMemoryBlobUrls.get(courseId);
  if (existing) {
    const urlMatches = !hasExpectedUrl || existing.imageUrl === cleanExpected;
    const versionMatches = !minVersion || existing.version >= minVersion;
    if (urlMatches && versionMatches) {
      return existing.blobUrl;
    }
  }

  if (!('caches' in window)) return null;
  try {
    const cache = await window.caches.open(COURSE_COVERS_CACHE_NAME);
    const match = await cache.match(`/__raad_course_cover__/${encodeURIComponent(courseId)}`);
    if (!match) return null;

    const cachedImageUrlHeader = match.headers.get('X-Raad-Image-Url');
    const cachedVersionHeader = Number(match.headers.get('X-Raad-Version') || '0') || 0;
    const entry = getPersistedCourseCoverEntry(courseId);
    const resolvedCachedUrl = cachedImageUrlHeader
      ? decodeURIComponent(cachedImageUrlHeader)
      : entry?.imageUrl || '';

    if (hasExpectedUrl && resolvedCachedUrl && resolvedCachedUrl !== cleanExpected) {
      return null;
    }
    if (minVersion && cachedVersionHeader && cachedVersionHeader < minVersion) {
      return null;
    }

    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    const blobUrl = URL.createObjectURL(blob);
    inMemoryBlobUrls.set(courseId, {
      blobUrl,
      imageUrl: resolvedCachedUrl || cleanExpected,
      version: cachedVersionHeader || entry?.updatedAt || Date.now(),
    });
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
export async function cacheCourseCoverAssets(
  courseId: string,
  imageUrl?: string | null,
  options: { forceRefresh?: boolean; version?: number } = {}
): Promise<void> {
  if (typeof window === 'undefined' || !courseId) return;
  const cleanUrl = (imageUrl || '').trim();
  if (!cleanUrl) return;

  const { forceRefresh = false, version } = options;
  const existing = getPersistedCourseCoverEntry(courseId);
  const urlChanged = Boolean(existing?.imageUrl && existing.imageUrl !== cleanUrl);

  saveCourseCoverLocally(courseId, cleanUrl, {
    emit: false,
    version,
    forceRefresh: forceRefresh || urlChanged,
  });

  if (!forceRefresh && !urlChanged) {
    if (inFlightCacheRequests.has(courseId)) return;
    if (existing?.dataUrl && existing.imageUrl === cleanUrl) {
      return;
    }
  }

  inFlightCacheRequests.add(courseId);
  const effectiveVersion = Number(version) || Date.now();
  try {
    if (cleanUrl.startsWith('data:image/')) {
      try {
        const res = await fetch(cleanUrl);
        const blob = await res.blob();
        await storeBlobInCacheStorage(courseId, blob, cleanUrl, effectiveVersion);
        const objUrl = URL.createObjectURL(blob);
        const prevMem = inMemoryBlobUrls.get(courseId);
        if (prevMem) {
          try {
            URL.revokeObjectURL(prevMem.blobUrl);
          } catch {}
        }
        inMemoryBlobUrls.set(courseId, {
          blobUrl: objUrl,
          imageUrl: cleanUrl,
          version: effectiveVersion,
        });
      } catch {}
      saveCourseCoverLocally(courseId, cleanUrl, {
        dataUrl: cleanUrl,
        version: effectiveVersion,
        emit: forceRefresh || urlChanged,
      });
      return;
    }

    // Try fetching primary URL directly, via same-origin image proxy (bypasses CORS/hotlink), or server course cover route
    const serverCoverRoute = `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${effectiveVersion}`;
    const normalizedDirect = normalizeDirectExternalImageUrl(cleanUrl);
    const proxyTarget = getImageProxyUrl(cleanUrl, effectiveVersion);
    const fetchTargets = cleanUrl.startsWith('/')
      ? isLegacyServerUploadsPath(cleanUrl)
        ? [cleanUrl, serverCoverRoute]
        : [getVersionedCoverUrl(courseId, cleanUrl, effectiveVersion)]
      : Array.from(
          new Set(
            [normalizedDirect, cleanUrl, proxyTarget, serverCoverRoute].filter(
              (u): u is string => Boolean(u)
            )
          )
        );

    for (const target of fetchTargets) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 4500);
        const resp = await fetch(target, {
          method: 'GET',
          signal: controller.signal,
          cache: forceRefresh || urlChanged ? 'no-store' : 'default',
        }).finally(() => window.clearTimeout(timer));

        if (!resp.ok) continue;
        const ctype = (resp.headers.get('content-type') || '').toLowerCase();
        if (!ctype.startsWith('image/')) continue;

        const blob = await resp.blob();
        if (!blob || blob.size === 0) continue;

        await storeBlobInCacheStorage(courseId, blob, cleanUrl, effectiveVersion);
        const objUrl = URL.createObjectURL(blob);
        const prevMem = inMemoryBlobUrls.get(courseId);
        if (prevMem) {
          try {
            URL.revokeObjectURL(prevMem.blobUrl);
          } catch {}
        }
        inMemoryBlobUrls.set(courseId, {
          blobUrl: objUrl,
          imageUrl: cleanUrl,
          version: effectiveVersion,
        });

        const dataUrl = await blobToCompressedDataUrl(blob);
        saveCourseCoverLocally(courseId, cleanUrl, {
          dataUrl: dataUrl || undefined,
          ...(target.startsWith('/api/course-covers/') ? { serverImageUrl: serverCoverRoute } : {}),
          version: effectiveVersion,
          emit: forceRefresh || urlChanged,
        });
        return;
      } catch {}
    }
  } finally {
    inFlightCacheRequests.delete(courseId);
  }
}

export async function pushCourseCoversToServer(
  courses: CourseItem[],
  timeoutMs = 5000
): Promise<boolean> {
  if (typeof window === 'undefined' || !Array.isArray(courses) || courses.length === 0) {
    return false;
  }
  const payload = courses
    .filter((c) => Boolean(c?.id && c?.imageUrl && c.imageUrl.trim()))
    .map((c) => ({
      courseId: c.id,
      imageUrl: c.imageUrl!.trim(),
      imageVersion: c.imageVersion || undefined,
    }));
  if (payload.length === 0) return false;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch('/api/course-covers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ covers: payload }),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (!resp.ok) return false;
    const data = await resp.json().catch(() => null);
    if (data?.covers && typeof data.covers === 'object') {
      Object.values(data.covers as Record<string, PersistedCourseCoverEntry>).forEach((entry) => {
        if (entry?.courseId) {
          saveCourseCoverLocally(entry.courseId, entry.imageUrl || '', {
            dataUrl: entry.dataUrl,
            serverImageUrl: entry.serverImageUrl,
            version: entry.updatedAt,
            emit: false,
          });
        }
      });
      emitCourseCoversUpdated();
      return true;
    }
  } catch {}
  return false;
}

export function pushCourseCoversToServerSilent(courses: CourseItem[]): void {
  void pushCourseCoversToServer(courses, 5000);
}

export async function syncCourseCoversFromServerFallback(): Promise<CourseCoversStoreMap | null> {
  if (typeof window === 'undefined') return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    const resp = await fetch('/api/course-covers', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (!resp.ok) return null;
    const ctype = resp.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) return null;

    const data = await resp.json();
    const covers = data?.covers as Record<string, PersistedCourseCoverEntry> | undefined;
    if (!covers || typeof covers !== 'object') return null;

    const localBefore = readCoversStore();
    let updated = false;
    Object.values(covers).forEach((entry) => {
      if (entry?.courseId && (entry.imageUrl || entry.serverImageUrl || entry.dataUrl)) {
        const prev = localBefore[entry.courseId];
        const isNewer = !prev || entry.updatedAt > (prev.updatedAt || 0) || entry.imageUrl !== prev.imageUrl;
        if (isNewer) {
          saveCourseCoverLocally(entry.courseId, entry.imageUrl || '', {
            dataUrl: entry.dataUrl,
            serverImageUrl: entry.serverImageUrl,
            version: entry.updatedAt,
            forceRefresh: Boolean(prev && entry.imageUrl !== prev.imageUrl),
            emit: false,
          });
          updated = true;
        }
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
