import { collection, doc, getDocs, getDocsFromCache, getDocsFromServer, setDoc, type DocumentData, type QuerySnapshot } from 'firebase/firestore';
import {
  db,
  resolveVideoUrl,
  isQuotaExceededError,
  isQuotaExceededActive,
  clearQuotaExceededState,
  handleFirestoreError,
  runResilientFirestoreWrite,
  OperationType,
  INITIAL_COURSES,
  INITIAL_SECTIONS,
  INITIAL_RESOURCES,
  INITIAL_CONTENT_ITEMS,
} from '../firebase';
import { CourseItem, SectionItem, ResourceItem, ContentItem } from '../types';
import {
  flushPendingFirestoreSync,
  getPendingCatalogState,
  getPendingSyncCount,
  queueCatalogVersionBump,
  queuePendingCatalogDoc,
} from './firestoreSyncQueue';
import {
  cacheCourseCoverAssets,
  hydrateCoursesWithPersistedCovers,
  isGenericDefaultCoverUrl,
  pushCourseCoversToServerSilent,
  syncCourseCoversFromServerFallback,
} from './courseCoversCache';
import {
  extractQuestionImageUrl,
  isEphemeralDiskImageUrl,
  isLocalOnlyExamImagePackUrl,
  normalizeExamQuestionsList,
} from './examImagePack';

export const CACHED_COURSES_KEY = 'raad_cached_courses';
export const CACHED_SECTIONS_KEY = 'raad_cached_sections';
export const CACHED_RESOURCES_KEY = 'raad_cached_resources';
export const CACHED_CONTENT_ITEMS_KEY = 'raad_cached_content_items';
export const UNIFIED_CATALOG_KEY = 'raad_unified_catalog_v1';
const PINNED_RESOURCES_KEY = 'raad_pinned_resources_v1';
const CATALOG_META_KEY = 'raad_catalog_cache_meta';

// When systemSettings.catalogUpdatedAt matches our cached version, cache stays valid indefinitely (0 reads until real admin update).
// Fallback TTL applies only when no catalogUpdatedAt exists yet on system_settings/global.
const UNVERSIONED_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const SETTINGS_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes
export const USER_PROFILE_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes
const SETTINGS_FETCHED_AT_KEY = 'raad_settings_fetched_at_v1';
const SETTINGS_BOOT_SYNCED_KEY = 'raad_settings_boot_synced_v1';
const getUserProfileFetchedAtKey = (userId: string) => `raad_user_profile_fetched_at_${userId}`;
const getUserProfileTabSyncedKey = (userId: string) => `raad_user_profile_tab_synced_${userId}`;
const CATALOG_UPDATED_EVENT = 'raad-catalog-updated';

function readPinnedResources(): ResourceItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PINNED_RESOURCES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r) => Boolean(r && typeof r.id === 'string' && r.id.trim()));
  } catch {
    return [];
  }
}

function writePinnedResources(list: ResourceItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const deduped = new Map<string, ResourceItem>();
    for (const r of list) {
      if (r && typeof r.id === 'string' && r.id.trim()) {
        deduped.set(r.id, r);
      }
    }
    localStorage.setItem(PINNED_RESOURCES_KEY, JSON.stringify(Array.from(deduped.values())));
  } catch {}
}

function upsertPinnedResources(incoming: ResourceItem[], deletedIds: string[] = []): void {
  if (!Array.isArray(incoming) || incoming.length === 0) return;
  const deletedSet = new Set(deletedIds);
  const current = readPinnedResources().filter((r) => !deletedSet.has(r.id));
  const merged = mergeById(
    current,
    incoming.filter((r) => Boolean(r && r.id && !deletedSet.has(r.id))),
    deletedIds
  );
  writePinnedResources(merged);
}

function removePinnedResources(ids: string[]): void {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const removeSet = new Set(ids);
  const current = readPinnedResources();
  const filtered = current.filter((r) => !removeSet.has(r.id));
  writePinnedResources(filtered);
}

export interface CatalogDeletedIds {
  courses: string[];
  sections: string[];
  resources: string[];
  contentItems: string[];
}

interface UnifiedCatalogStorage {
  version: number;
  updatedAt: number;
  isRealSyncedData: boolean;
  courses: CourseItem[];
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
  deletedIds: CatalogDeletedIds;
}

export interface CatalogAvailabilityStatus {
  hasRealData: boolean;
  quotaBlocked: boolean;
}

let settingsBootSyncedInMemory = false;

export function isSettingsCacheFresh(maxAgeMs = SETTINGS_CACHE_TTL_MS): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!localStorage.getItem('raad_cached_system_settings')) return false;
    // Allow 1 single 1-doc settings/version check per fresh page load/visit (in-memory flag avoids stale Chrome sessionStorage across duplicated tabs/reloads)
    if (!settingsBootSyncedInMemory) {
      return false;
    }
    const ts = Number(localStorage.getItem(SETTINGS_FETCHED_AT_KEY) || '0');
    return ts > 0 && Date.now() - ts < maxAgeMs;
  } catch {
    return false;
  }
}

export function markSettingsSynced(): void {
  if (typeof window === 'undefined') return;
  settingsBootSyncedInMemory = true;
  try {
    localStorage.setItem(SETTINGS_FETCHED_AT_KEY, String(Date.now()));
    sessionStorage.setItem(SETTINGS_BOOT_SYNCED_KEY, '1');
  } catch {}
}

export function clearSettingsSyncMeta(): void {
  if (typeof window === 'undefined') return;
  settingsBootSyncedInMemory = false;
  try {
    localStorage.removeItem(SETTINGS_FETCHED_AT_KEY);
    sessionStorage.removeItem(SETTINGS_BOOT_SYNCED_KEY);
  } catch {}
}

const userProfileBootSyncedInMemory = new Set<string>();

export function isUserProfileCacheFresh(
  userId?: string | null,
  maxAgeMs = USER_PROFILE_CACHE_TTL_MS
): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    // Allow 1 authoritative server profile check per fresh page load/reload so locks/unblocks/deletions reflect immediately on F5
    if (!userProfileBootSyncedInMemory.has(userId)) {
      return false;
    }
    const ts = Number(localStorage.getItem(getUserProfileFetchedAtKey(userId)) || '0');
    return ts > 0 && Date.now() - ts < maxAgeMs;
  } catch {
    return false;
  }
}

export function markUserProfileSynced(userId?: string | null): void {
  if (!userId || typeof window === 'undefined') return;
  userProfileBootSyncedInMemory.add(userId);
  try {
    localStorage.setItem(getUserProfileFetchedAtKey(userId), String(Date.now()));
    sessionStorage.setItem(getUserProfileTabSyncedKey(userId), '1');
  } catch {}
}

export function clearUserProfileSyncMeta(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      userProfileBootSyncedInMemory.delete(userId);
      localStorage.removeItem(getUserProfileFetchedAtKey(userId));
      sessionStorage.removeItem(getUserProfileTabSyncedKey(userId));
    }
  } catch {}
}

interface CatalogCacheMeta {
  coursesFetchedAt: number;
  contentFetchedAt: number;
  version: number;
  syncedRemoteVersion: number;
}

export interface CatalogSnapshot {
  courses: CourseItem[];
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
}

function readMeta(): CatalogCacheMeta {
  if (typeof window === 'undefined') {
    return { coursesFetchedAt: 0, contentFetchedAt: 0, version: 0, syncedRemoteVersion: 0 };
  }
  try {
    const raw = localStorage.getItem(CATALOG_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        coursesFetchedAt: Number(parsed.coursesFetchedAt) || 0,
        contentFetchedAt: Number(parsed.contentFetchedAt) || 0,
        version: Number(parsed.version) || 0,
        syncedRemoteVersion: Number(parsed.syncedRemoteVersion) || 0,
      };
    }
  } catch {}
  return { coursesFetchedAt: 0, contentFetchedAt: 0, version: 0, syncedRemoteVersion: 0 };
}

function writeMeta(meta: Partial<CatalogCacheMeta>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readMeta();
    localStorage.setItem(CATALOG_META_KEY, JSON.stringify({ ...current, ...meta }));
  } catch {}
}

function normalizeContentItems(items: ContentItem[]): ContentItem[] {
  return items.map((i) => {
    if (i.type === 'video') {
      return {
        ...i,
        url: resolveVideoUrl(i),
        ...(i.backupUrl ? { backupUrl: resolveVideoUrl(i.backupUrl) } : {}),
      };
    }
    if (i.type === 'exam' && Array.isArray(i.questions)) {
      return {
        ...i,
        questions: normalizeExamQuestionsList(i.questions),
      };
    }
    return i;
  });
}

function isLegacyDemoSectionList(list: SectionItem[]): boolean {
  return list.length > 0 && list.every((s) => s.id === 'sec_hamada');
}

function isLegacyDemoResourceList(list: ResourceItem[]): boolean {
  return list.length > 0 && list.every((r) => r.id === 'res_hamada_main');
}

function isLegacyDemoContentList(list: ContentItem[]): boolean {
  return (
    list.length > 0 &&
    list.every(
      (i) =>
        i.id === 'item_video_1' ||
        i.id === 'item_exam_1' ||
        Boolean(i.url && i.url.includes('BigBuckBunny'))
    )
  );
}

const LOCAL_SAVED_ENTITIES_KEY = 'raad_local_saved_entities_v1';
const LOCAL_SAVED_ENTITY_TTL_MS = 30 * 60 * 1000;

function readLocalSavedEntityIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_ENTITIES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return new Set();
    const now = Date.now();
    const valid = new Set<string>();
    for (const [id, ts] of Object.entries(parsed)) {
      if (id && typeof ts === 'number' && now - ts < LOCAL_SAVED_ENTITY_TTL_MS) {
        valid.add(id);
      }
    }
    return valid;
  } catch {
    return new Set();
  }
}

function markLocalSavedEntityIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_ENTITIES_KEY);
    const parsed: Record<string, number> = raw ? JSON.parse(raw) || {} : {};
    const now = Date.now();
    const next: Record<string, number> = {};
    for (const [id, ts] of Object.entries(parsed)) {
      if (id && typeof ts === 'number' && now - ts < LOCAL_SAVED_ENTITY_TTL_MS) {
        next[id] = ts;
      }
    }
    ids.forEach((id) => {
      if (id) next[id] = now;
    });
    localStorage.setItem(LOCAL_SAVED_ENTITIES_KEY, JSON.stringify(next));
  } catch {}
}

function unmarkLocalSavedEntityIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_ENTITIES_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return;
    ids.forEach((id) => {
      delete parsed[id];
    });
    localStorage.setItem(LOCAL_SAVED_ENTITIES_KEY, JSON.stringify(parsed));
  } catch {}
}

function sortCourses(list: CourseItem[]): CourseItem[] {
  return [...list].sort((a, b) => (a.order || 0) - (b.order || 0));
}

function sortSections(list: SectionItem[]): SectionItem[] {
  return [...list].sort((a, b) => (a.order || 0) - (b.order || 0));
}

function sortResources(list: ResourceItem[]): ResourceItem[] {
  return [...list].sort((a, b) => (a.order || 0) - (b.order || 0));
}

function sortContentItems(list: ContentItem[]): ContentItem[] {
  return [...list].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (tA !== tB) return tA - tB;
    return (a.id || '').localeCompare(b.id || '');
  });
}

function emptyDeletedIds(): CatalogDeletedIds {
  return { courses: [], sections: [], resources: [], contentItems: [] };
}

let inMemoryUnifiedCatalog: UnifiedCatalogStorage | null = null;
let inMemoryUnifiedRaw: string | null = null;

function readUnifiedCatalogFromStorage(): UnifiedCatalogStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(UNIFIED_CATALOG_KEY);
    if (!raw) {
      inMemoryUnifiedCatalog = null;
      inMemoryUnifiedRaw = null;
      return null;
    }
    if (inMemoryUnifiedCatalog && inMemoryUnifiedRaw === raw) {
      return inMemoryUnifiedCatalog;
    }
    const parsed = JSON.parse(raw) as Partial<UnifiedCatalogStorage>;
    if (!parsed || typeof parsed !== 'object') return null;
    const normalized: UnifiedCatalogStorage = {
      version: Number(parsed.version) || 0,
      updatedAt: Number(parsed.updatedAt) || 0,
      isRealSyncedData: Boolean(parsed.isRealSyncedData),
      courses: Array.isArray(parsed.courses) ? parsed.courses : [],
      sections: Array.isArray(parsed.sections) && !isLegacyDemoSectionList(parsed.sections) ? parsed.sections : [],
      resources: Array.isArray(parsed.resources) && !isLegacyDemoResourceList(parsed.resources) ? parsed.resources : [],
      contentItems:
        Array.isArray(parsed.contentItems) && !isLegacyDemoContentList(parsed.contentItems)
          ? normalizeContentItems(parsed.contentItems)
          : [],
      deletedIds: {
        courses: Array.isArray(parsed.deletedIds?.courses) ? parsed.deletedIds!.courses : [],
        sections: Array.isArray(parsed.deletedIds?.sections) ? parsed.deletedIds!.sections : [],
        resources: Array.isArray(parsed.deletedIds?.resources) ? parsed.deletedIds!.resources : [],
        contentItems: Array.isArray(parsed.deletedIds?.contentItems) ? parsed.deletedIds!.contentItems : [],
      },
    };
    inMemoryUnifiedCatalog = normalized;
    inMemoryUnifiedRaw = raw;
    return normalized;
  } catch {
    return null;
  }
}

function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function stripHeavyInlineDataFromContent(
  items: ContentItem[],
  aggressive = false
): ContentItem[] {
  const maxFileBytes = aggressive ? 40_000 : 120_000;
  const maxUrlBytes = aggressive ? 60_000 : 250_000;
  return items.map((item) => {
    let changed = false;
    const clone: ContentItem = { ...item };

    if (typeof clone.fileData === 'string' && clone.fileData.length > maxFileBytes) {
      delete clone.fileData;
      changed = true;
    }
    if (
      typeof clone.url === 'string' &&
      clone.url.startsWith('data:') &&
      clone.url.length > maxUrlBytes
    ) {
      clone.url = '';
      changed = true;
    }

    return changed ? clone : item;
  });
}

function persistUnifiedAndLegacyKeys(unified: UnifiedCatalogStorage): void {
  if (typeof window === 'undefined') return;
  unified.courses = hydrateCoursesWithPersistedCovers(unified.courses);
  const serializedUnified = JSON.stringify(unified);
  let storedUnifiedRaw = serializedUnified;
  if (!safeSetLocalStorage(UNIFIED_CATALOG_KEY, serializedUnified)) {
    const compactUnified: UnifiedCatalogStorage = {
      ...unified,
      contentItems: stripHeavyInlineDataFromContent(unified.contentItems, false),
    };
    const compactStr = JSON.stringify(compactUnified);
    if (safeSetLocalStorage(UNIFIED_CATALOG_KEY, compactStr)) {
      storedUnifiedRaw = compactStr;
    } else {
      const ultraCompactUnified: UnifiedCatalogStorage = {
        ...unified,
        contentItems: stripHeavyInlineDataFromContent(unified.contentItems, true),
      };
      const ultraStr = JSON.stringify(ultraCompactUnified);
      if (safeSetLocalStorage(UNIFIED_CATALOG_KEY, ultraStr)) {
        storedUnifiedRaw = ultraStr;
      }
    }
  }
  inMemoryUnifiedCatalog = {
    ...unified,
    contentItems: normalizeContentItems(unified.contentItems),
  };
  inMemoryUnifiedRaw = storedUnifiedRaw;

  safeSetLocalStorage(CACHED_COURSES_KEY, JSON.stringify(unified.courses));
  if (unified.courses.length > 0 && unified.isRealSyncedData) {
    safeSetLocalStorage('raad_platform_seeder_initialized', 'true');
  }
  safeSetLocalStorage(CACHED_SECTIONS_KEY, JSON.stringify(unified.sections));
  safeSetLocalStorage('raad_cached_admin_sections', JSON.stringify(unified.sections));
  safeSetLocalStorage(CACHED_RESOURCES_KEY, JSON.stringify(unified.resources));
  safeSetLocalStorage('raad_cached_admin_resources', JSON.stringify(unified.resources));

  const itemsJson = JSON.stringify(unified.contentItems);
  const compactItemsJson = JSON.stringify(stripHeavyInlineDataFromContent(unified.contentItems, false));
  const ultraCompactItemsJson = JSON.stringify(stripHeavyInlineDataFromContent(unified.contentItems, true));
  if (!safeSetLocalStorage(CACHED_CONTENT_ITEMS_KEY, itemsJson)) {
    if (!safeSetLocalStorage(CACHED_CONTENT_ITEMS_KEY, compactItemsJson)) {
      safeSetLocalStorage(CACHED_CONTENT_ITEMS_KEY, ultraCompactItemsJson);
    }
  }
  if (!safeSetLocalStorage('raad_cached_admin_items', itemsJson)) {
    if (!safeSetLocalStorage('raad_cached_admin_items', compactItemsJson)) {
      safeSetLocalStorage('raad_cached_admin_items', ultraCompactItemsJson);
    }
  }
}

function mergeById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  deletedIds: string[] = [],
  mergeItem?: (prev: T, next: T) => T
): T[] {
  const deletedSet = new Set(deletedIds);
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item?.id && !deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }
  for (const next of incoming) {
    if (!next?.id || deletedSet.has(next.id)) continue;
    const prev = map.get(next.id);
    if (prev) {
      map.set(next.id, mergeItem ? mergeItem(prev, next) : { ...prev, ...next });
    } else {
      map.set(next.id, next);
    }
  }
  return Array.from(map.values());
}

function isDurableExamImageUrl(url: string): boolean {
  return Boolean(url && !isLocalOnlyExamImagePackUrl(url) && !isEphemeralDiskImageUrl(url));
}

function mergeContentItemRecord(
  prev: ContentItem,
  next: ContentItem,
  options?: { preferRemote?: boolean }
): ContentItem {
  const parseTs = (v?: string): number => {
    if (!v) return 0;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : 0;
  };
  const prevTs = Math.max(parseTs(prev.updatedAt), parseTs(prev.createdAt));
  const nextTs = Math.max(parseTs(next.updatedAt), parseTs(next.createdAt));
  if (!options?.preferRemote && prevTs > nextTs && nextTs > 0) {
    const newerRecord = { ...next, ...prev };
    if (newerRecord.type === 'exam' && Array.isArray(newerRecord.questions) && Array.isArray(next.questions)) {
      const prevQs = normalizeExamQuestionsList(newerRecord.questions);
      const nextQs = normalizeExamQuestionsList(next.questions);
      newerRecord.questions = prevQs.map((pq, idx) => {
        const pImg = extractQuestionImageUrl(pq);
        if (isDurableExamImageUrl(pImg)) return pq;
        const nextMatch = nextQs.find((nq) => nq?.id && nq.id === pq.id) || nextQs[idx];
        const nImg = extractQuestionImageUrl(nextMatch);
        return isDurableExamImageUrl(nImg) ? { ...pq, imageUrl: nImg } : pq;
      });
    }
    return newerRecord;
  }
  const merged = { ...prev, ...next };
  if (next.type === 'video') {
    const nextUrl = typeof next.url === 'string' ? next.url.trim() : '';
    const prevUrl = typeof prev.url === 'string' ? prev.url.trim() : '';
    if (nextUrl && nextUrl !== prevUrl && !Object.prototype.hasOwnProperty.call(next, 'backupUrl')) {
      delete merged.backupUrl;
    }
    if (next.backupUrl === '') {
      delete merged.backupUrl;
    }
    if (next.fileData === '') {
      delete merged.fileData;
    }
  } else if (next.type === 'exam' && Array.isArray(merged.questions)) {
    const prevQs = Array.isArray(prev.questions) ? normalizeExamQuestionsList(prev.questions) : [];
    const normalizedNextQs = normalizeExamQuestionsList(merged.questions);
    const sameOrUnstamped = nextTs === 0 || prevTs === nextTs;
    merged.questions = prevQs.length > 0
      ? normalizedNextQs.map((nq, idx) => {
          const nImg = extractQuestionImageUrl(nq);
          if (isDurableExamImageUrl(nImg)) return nq;
          // Recover durable cloud/HTTPS image from previous copy if same/unstamped OR if incoming was compacted/ephemeral
          if (sameOrUnstamped || !nImg || isLocalOnlyExamImagePackUrl(nImg) || isEphemeralDiskImageUrl(nImg)) {
            const prevMatch = prevQs.find((pq) => pq?.id && pq.id === nq.id) || prevQs[idx];
            const pImg = extractQuestionImageUrl(prevMatch);
            if (isDurableExamImageUrl(pImg)) {
              return { ...nq, imageUrl: pImg };
            }
          }
          return nq;
        })
      : normalizedNextQs;
  }
  return merged;
}

function mergeCourseRecord(prev: CourseItem, next: CourseItem): CourseItem {
  const nextImg = (next.imageUrl || '').trim();
  const prevImg = (prev.imageUrl || '').trim();
  const prevVer = Number(prev.imageVersion) || 0;
  const nextVer = Number(next.imageVersion) || 0;

  let resolvedImageUrl = prev.imageUrl || next.imageUrl;
  let resolvedImageVersion = Math.max(prevVer, nextVer) || undefined;

  if (nextVer > prevVer && nextImg) {
    resolvedImageUrl = next.imageUrl;
    resolvedImageVersion = nextVer;
  } else if (nextImg && (!isGenericDefaultCoverUrl(nextImg) || isGenericDefaultCoverUrl(prevImg))) {
    resolvedImageUrl = next.imageUrl;
  }

  return {
    ...prev,
    ...next,
    imageUrl: resolvedImageUrl,
    ...(resolvedImageVersion ? { imageVersion: resolvedImageVersion } : {}),
    introLesson: next.introLesson ?? prev.introLesson,
    features: next.features ?? prev.features,
  };
}

export function loadCachedCourses(): CourseItem[] {
  if (typeof window === 'undefined') return INITIAL_COURSES;
  const unified = readUnifiedCatalogFromStorage();
  if (unified && unified.courses.length > 0) {
    return sortCourses(hydrateCoursesWithPersistedCovers(unified.courses));
  }
  try {
    const saved = localStorage.getItem(CACHED_COURSES_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortCourses(hydrateCoursesWithPersistedCovers(parsed));
      }
    }
  } catch {}
  return hydrateCoursesWithPersistedCovers(INITIAL_COURSES);
}

export function loadCachedSections(): SectionItem[] {
  if (typeof window === 'undefined') return INITIAL_SECTIONS;
  const unified = readUnifiedCatalogFromStorage();
  if (unified && unified.sections.length > 0) {
    return sortSections(unified.sections);
  }
  try {
    const cached = localStorage.getItem(CACHED_SECTIONS_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0 && !isLegacyDemoSectionList(parsed)) {
        return sortSections(parsed);
      }
    }
  } catch {}
  return INITIAL_SECTIONS;
}

export function loadCachedResources(): ResourceItem[] {
  if (typeof window === 'undefined') return INITIAL_RESOURCES;
  const unified = readUnifiedCatalogFromStorage();
  if (unified && unified.resources.length > 0) {
    return sortResources(unified.resources);
  }
  try {
    const cached = localStorage.getItem(CACHED_RESOURCES_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0 && !isLegacyDemoResourceList(parsed)) {
        return sortResources(parsed);
      }
    }
  } catch {}
  return INITIAL_RESOURCES;
}

export function loadCachedContentItems(): ContentItem[] {
  if (typeof window === 'undefined') return INITIAL_CONTENT_ITEMS;
  const unified = readUnifiedCatalogFromStorage();
  if (unified && unified.contentItems.length > 0) {
    return sortContentItems(normalizeContentItems(unified.contentItems));
  }
  try {
    const cached = localStorage.getItem(CACHED_CONTENT_ITEMS_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0 && !isLegacyDemoContentList(parsed)) {
        return sortContentItems(normalizeContentItems(parsed));
      }
    }
  } catch {}
  return INITIAL_CONTENT_ITEMS;
}

export function hasRealCachedContent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const unified = readUnifiedCatalogFromStorage();
    if (unified?.isRealSyncedData && unified.courses.length > 0) {
      return true;
    }
    return Boolean(
      localStorage.getItem(CACHED_COURSES_KEY) &&
        localStorage.getItem(CACHED_SECTIONS_KEY) &&
        localStorage.getItem(CACHED_RESOURCES_KEY) &&
        localStorage.getItem(CACHED_CONTENT_ITEMS_KEY)
    );
  } catch {
    return false;
  }
}

export function hasRealCatalogData(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const unified = readUnifiedCatalogFromStorage();
    if (unified?.isRealSyncedData) {
      return unified.courses.length > 0 || unified.contentItems.length > 0;
    }
    if (unified && (unified.courses.some((c) => c.id !== 'course_default_1') || unified.contentItems.length > 0)) {
      return true;
    }
    if (hasRealCachedContent()) {
      return true;
    }
    const rawItems = localStorage.getItem(CACHED_CONTENT_ITEMS_KEY);
    if (rawItems) {
      const parsedItems = JSON.parse(rawItems);
      if (Array.isArray(parsedItems) && parsedItems.length > 0 && !isLegacyDemoContentList(parsedItems)) {
        return true;
      }
    }
    const rawCourses = localStorage.getItem(CACHED_COURSES_KEY);
    if (rawCourses) {
      const parsedCourses = JSON.parse(rawCourses);
      if (
        Array.isArray(parsedCourses) &&
        (parsedCourses.length > 1 ||
          parsedCourses.some(
            (c: Partial<CourseItem> & { updatedAt?: string }) =>
              Boolean(c?.id && c.id !== 'course_default_1') || Boolean(c?.updatedAt)
          ))
      ) {
        return true;
      }
    }
    const rawSections = localStorage.getItem(CACHED_SECTIONS_KEY);
    if (rawSections) {
      const parsedSections = JSON.parse(rawSections);
      if (Array.isArray(parsedSections) && parsedSections.length > 0 && !isLegacyDemoSectionList(parsedSections)) {
        return true;
      }
    }
  } catch {}
  return false;
}

let catalogSyncedThisSession = false;
let catalogQuotaBlockedState = false;
const catalogStatusListeners = new Set<(status: CatalogAvailabilityStatus) => void>();

export function getCatalogAvailabilityStatus(): CatalogAvailabilityStatus {
  return {
    hasRealData: hasRealCatalogData(),
    quotaBlocked: catalogQuotaBlockedState,
  };
}

function emitCatalogAvailabilityStatus(): void {
  const status = getCatalogAvailabilityStatus();
  catalogStatusListeners.forEach((fn) => {
    try {
      fn(status);
    } catch {}
  });
}

export function subscribeCatalogStatus(
  listener: (status: CatalogAvailabilityStatus) => void
): () => void {
  catalogStatusListeners.add(listener);
  listener(getCatalogAvailabilityStatus());
  return () => {
    catalogStatusListeners.delete(listener);
  };
}

export function hasCatalogSyncedInSession(): boolean {
  return catalogSyncedThisSession;
}

export function isCatalogCacheFresh(remoteVersion?: number, includeContent = true): boolean {
  const meta = readMeta();
  const fetchedAt = includeContent ? meta.contentFetchedAt : meta.coursesFetchedAt;
  if (!fetchedAt) return false;

  if (includeContent && !hasRealCachedContent()) {
    return false;
  }

  const pending = getPendingCatalogState();
  if (pending.docs.length > 0 || pending.deletes.length > 0) {
    // Local unsynced catalog changes are newer than Firestore — preserve them and flush in background
    if (!isQuotaExceededActive() && typeof navigator !== 'undefined' && navigator.onLine !== false) {
      void flushPendingFirestoreSync();
    }
    return true;
  }

  // Compare against the exact remote catalogUpdatedAt we last fetched from Firestore,
  // so client clock skew or local optimistic merges NEVER block genuine admin updates from appearing immediately on all browsers!
  if (remoteVersion && remoteVersion > 0) {
    return meta.syncedRemoteVersion > 0 && meta.syncedRemoteVersion >= remoteVersion;
  }

  if (catalogSyncedThisSession) {
    return true;
  }

  return Date.now() - fetchedAt < UNVERSIONED_CACHE_TTL_MS;
}

export function getCachedCatalogSnapshot(): CatalogSnapshot {
  return {
    courses: loadCachedCourses(),
    sections: loadCachedSections(),
    resources: loadCachedResources(),
    contentItems: loadCachedContentItems(),
  };
}

let expressCatalogSnapshotUnavailable = false;

function pushServerCatalogSnapshotSilent(snapshot: CatalogSnapshot, version?: number, deletedIds?: CatalogDeletedIds): void {
  if (typeof window === 'undefined' || expressCatalogSnapshotUnavailable) return;
  try {
    const compactSnapshot: CatalogSnapshot = {
      courses: snapshot.courses,
      sections: snapshot.sections,
      resources: snapshot.resources,
      contentItems: stripHeavyInlineDataFromContent(snapshot.contentItems),
    };
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    fetch('/api/catalog-snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...compactSnapshot,
        version: version || Date.now(),
        updatedAt: Date.now(),
        ...(deletedIds ? { deletedIds } : {}),
      }),
      signal: controller.signal,
    })
      .then((resp) => {
        if (resp.status === 404 || resp.status === 405) {
          expressCatalogSnapshotUnavailable = true;
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
  } catch {}
}

async function fetchServerCatalogSnapshotFallback(): Promise<CatalogSnapshot | null> {
  if (typeof window === 'undefined' || expressCatalogSnapshotUnavailable) return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1100);
    const resp = await fetch('/api/catalog-snapshot', {
      method: 'GET',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (resp.status === 404 || resp.status === 405) {
      expressCatalogSnapshotUnavailable = true;
      return null;
    }
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      expressCatalogSnapshotUnavailable = true;
      return null;
    }

    const data = await resp.json();
    const snap = (data?.snapshot || data) as Partial<UnifiedCatalogStorage> | null;
    if (!snap || !Array.isArray(snap.courses) || snap.courses.length === 0) {
      return null;
    }
    return {
      courses: sortCourses(snap.courses),
      sections: Array.isArray(snap.sections) ? sortSections(snap.sections) : loadCachedSections(),
      resources: Array.isArray(snap.resources) ? sortResources(snap.resources) : loadCachedResources(),
      contentItems: Array.isArray(snap.contentItems)
        ? sortContentItems(normalizeContentItems(snap.contentItems))
        : loadCachedContentItems(),
    };
  } catch {
    return null;
  }
}

export function saveCatalogToCache(
  partial: Partial<CatalogSnapshot>,
  options: { version?: number; emit?: boolean; markSynced?: boolean; isRealData?: boolean; merge?: boolean } = {}
): CatalogSnapshot {
  const { version, emit = true, markSynced = true, isRealData, merge = true } = options;

  const existingUnified = readUnifiedCatalogFromStorage();
  const existingSnapshot = getCachedCatalogSnapshot();
  const deletedIds = existingUnified?.deletedIds || emptyDeletedIds();

  let nextCourses = existingSnapshot.courses;
  let nextSections = existingSnapshot.sections;
  let nextResources = existingSnapshot.resources;
  let nextContentItems = existingSnapshot.contentItems;

  if (partial.courses) {
    nextCourses = sortCourses(
      merge
        ? mergeById(existingSnapshot.courses, partial.courses, deletedIds.courses, mergeCourseRecord)
        : partial.courses
    );
  }
  if (partial.sections) {
    nextSections = sortSections(
      merge
        ? mergeById(existingSnapshot.sections, partial.sections, deletedIds.sections)
        : partial.sections
    );
  }
  if (partial.resources) {
    const pinnedResources = readPinnedResources().filter((r) => !deletedIds.resources.includes(r.id));
    const baseResources = mergeById(pinnedResources, partial.resources, deletedIds.resources);
    nextResources = sortResources(
      merge
        ? mergeById(existingSnapshot.resources, baseResources, deletedIds.resources)
        : baseResources
    );
  }
  if (partial.contentItems) {
    const normalized = normalizeContentItems(partial.contentItems);
    nextContentItems = sortContentItems(
      merge
        ? mergeById(existingSnapshot.contentItems, normalized, deletedIds.contentItems, mergeContentItemRecord)
        : normalized
    );
  }

  const resolvedRealFlag =
    isRealData !== undefined
      ? isRealData
      : markSynced || Boolean(existingUnified?.isRealSyncedData) || hasRealCatalogData();

  const unified: UnifiedCatalogStorage = {
    version: version ?? existingUnified?.version ?? readMeta().version ?? 0,
    updatedAt: Date.now(),
    isRealSyncedData: resolvedRealFlag,
    courses: nextCourses,
    sections: nextSections,
    resources: nextResources,
    contentItems: nextContentItems,
    deletedIds,
  };

  persistUnifiedAndLegacyKeys(unified);

  if (markSynced) {
    const now = Date.now();
    catalogSyncedThisSession = true;
    catalogQuotaBlockedState = false;
    writeMeta({
      coursesFetchedAt: now,
      contentFetchedAt: now,
      ...(version ? { version } : {}),
    });
  }

  const snapshot: CatalogSnapshot = {
    courses: unified.courses,
    sections: unified.sections,
    resources: unified.resources,
    contentItems: unified.contentItems,
  };

  emitCatalogAvailabilityStatus();

  if (emit && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT, { detail: snapshot }));
    } catch {}
  }

  return snapshot;
}

/**
 * Merges newly added or edited courses, sections, resources, or content items
 * immediately into the unified localStorage catalog WITHOUT removing existing items.
 */
export function mergeUpsertCatalog(
  partial: Partial<CatalogSnapshot>,
  options: { version?: number; emit?: boolean; markSynced?: boolean; syncServer?: boolean } = {}
): CatalogSnapshot {
  const { version = Date.now(), emit = true, markSynced = true, syncServer = true } = options;
  const existingUnified = readUnifiedCatalogFromStorage();
  const existingSnapshot = getCachedCatalogSnapshot();
  const baseDeleted = existingUnified?.deletedIds || emptyDeletedIds();

  // If any re-saved entity ID was previously in deletedIds, un-delete it cleanly
  const incomingCourseIds = new Set((partial.courses || []).map((c) => c.id));
  const incomingSectionIds = new Set((partial.sections || []).map((s) => s.id));
  const incomingResourceIds = new Set((partial.resources || []).map((r) => r.id));
  const incomingItemIds = new Set((partial.contentItems || []).map((i) => i.id));

  const nextDeleted: CatalogDeletedIds = {
    courses: baseDeleted.courses.filter((id) => !incomingCourseIds.has(id)),
    sections: baseDeleted.sections.filter((id) => !incomingSectionIds.has(id)),
    resources: baseDeleted.resources.filter((id) => !incomingResourceIds.has(id)),
    contentItems: baseDeleted.contentItems.filter((id) => !incomingItemIds.has(id)),
  };

  const mergedCourses = partial.courses
    ? sortCourses(mergeById(existingSnapshot.courses, partial.courses, nextDeleted.courses, mergeCourseRecord))
    : existingSnapshot.courses;

  const mergedSections = partial.sections
    ? sortSections(mergeById(existingSnapshot.sections, partial.sections, nextDeleted.sections))
    : existingSnapshot.sections;

  const mergedResources = partial.resources
    ? sortResources(mergeById(existingSnapshot.resources, partial.resources, nextDeleted.resources))
    : existingSnapshot.resources;

  const mergedItems = partial.contentItems
    ? sortContentItems(
        mergeById(
          existingSnapshot.contentItems,
          normalizeContentItems(partial.contentItems),
          nextDeleted.contentItems,
          mergeContentItemRecord
        )
      )
    : existingSnapshot.contentItems;

  const unified: UnifiedCatalogStorage = {
    version,
    updatedAt: Date.now(),
    isRealSyncedData: true,
    courses: mergedCourses,
    sections: mergedSections,
    resources: mergedResources,
    contentItems: mergedItems,
    deletedIds: nextDeleted,
  };

  persistUnifiedAndLegacyKeys(unified);
  markLocalSavedEntityIds([
    ...Array.from(incomingCourseIds),
    ...Array.from(incomingSectionIds),
    ...Array.from(incomingResourceIds),
    ...Array.from(incomingItemIds),
  ]);
  if (partial.resources && partial.resources.length > 0) {
    upsertPinnedResources(partial.resources, nextDeleted.resources);
  }

  if (markSynced) {
    const now = Date.now();
    catalogSyncedThisSession = true;
    catalogQuotaBlockedState = false;
    writeMeta({
      coursesFetchedAt: now,
      contentFetchedAt: now,
      version,
    });
  }

  const snapshot: CatalogSnapshot = {
    courses: unified.courses,
    sections: unified.sections,
    resources: unified.resources,
    contentItems: unified.contentItems,
  };

  emitCatalogAvailabilityStatus();

  if (emit && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT, { detail: snapshot }));
    } catch {}
  }

  if (syncServer) {
    pushServerCatalogSnapshotSilent(snapshot, version, nextDeleted);
    pushCourseCoversToServerSilent(snapshot.courses);
  }
  snapshot.courses.forEach((c) => {
    if (c?.id && c?.imageUrl) {
      void cacheCourseCoverAssets(c.id, c.imageUrl, { version: c.imageVersion || version });
    }
  });

  return snapshot;
}

/**
 * Removes explicitly deleted course/section/resource/contentItem IDs from the unified catalog
 * and records tombstones so stale caches never resurrect them.
 */
export function removeCatalogEntitiesFromCache(
  targets: {
    courseIds?: string[];
    sectionIds?: string[];
    resourceIds?: string[];
    contentItemIds?: string[];
  },
  options: { version?: number; emit?: boolean; syncServer?: boolean } = {}
): CatalogSnapshot {
  const { version = Date.now(), emit = true, syncServer = true } = options;
  const existingUnified = readUnifiedCatalogFromStorage();
  const existingSnapshot = getCachedCatalogSnapshot();
  const baseDeleted = existingUnified?.deletedIds || emptyDeletedIds();

  const delCourseSet = new Set(targets.courseIds || []);
  const delSecSet = new Set(targets.sectionIds || []);
  const delResSet = new Set(targets.resourceIds || []);
  const delItemSet = new Set(targets.contentItemIds || []);

  const nextDeleted: CatalogDeletedIds = {
    courses: Array.from(new Set([...baseDeleted.courses, ...delCourseSet])).slice(-300),
    sections: Array.from(new Set([...baseDeleted.sections, ...delSecSet])).slice(-300),
    resources: Array.from(new Set([...baseDeleted.resources, ...delResSet])).slice(-300),
    contentItems: Array.from(new Set([...baseDeleted.contentItems, ...delItemSet])).slice(-300),
  };

  const unified: UnifiedCatalogStorage = {
    version,
    updatedAt: Date.now(),
    isRealSyncedData: Boolean(existingUnified?.isRealSyncedData || hasRealCatalogData()),
    courses: existingSnapshot.courses.filter((c) => !delCourseSet.has(c.id)),
    sections: existingSnapshot.sections.filter((s) => !delSecSet.has(s.id)),
    resources: existingSnapshot.resources.filter((r) => !delResSet.has(r.id)),
    contentItems: existingSnapshot.contentItems.filter((i) => !delItemSet.has(i.id)),
    deletedIds: nextDeleted,
  };

  persistUnifiedAndLegacyKeys(unified);
  unmarkLocalSavedEntityIds([
    ...(targets.courseIds || []),
    ...(targets.sectionIds || []),
    ...(targets.resourceIds || []),
    ...(targets.contentItemIds || []),
  ]);
  if (targets.resourceIds && targets.resourceIds.length > 0) {
    removePinnedResources(targets.resourceIds);
  }
  catalogSyncedThisSession = true;
  writeMeta({ version, coursesFetchedAt: Date.now(), contentFetchedAt: Date.now() });

  const snapshot: CatalogSnapshot = {
    courses: unified.courses,
    sections: unified.sections,
    resources: unified.resources,
    contentItems: unified.contentItems,
  };

  emitCatalogAvailabilityStatus();

  if (emit && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT, { detail: snapshot }));
    } catch {}
  }

  if (syncServer) {
    pushServerCatalogSnapshotSilent(snapshot, version, nextDeleted);
  }

  return snapshot;
}

export function subscribeCatalogUpdated(listener: (snapshot: CatalogSnapshot) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<CatalogSnapshot>).detail;
    listener(detail || getCachedCatalogSnapshot());
  };
  window.addEventListener(CATALOG_UPDATED_EVENT, handler);
  return () => window.removeEventListener(CATALOG_UPDATED_EVENT, handler);
}

function overlayPendingLocalCatalogMutations(snapshot: CatalogSnapshot): CatalogSnapshot {
  const pending = getPendingCatalogState();
  const existingUnified = readUnifiedCatalogFromStorage();
  const baseDeleted = existingUnified?.deletedIds || emptyDeletedIds();

  const deletedCourses = new Set([
    ...baseDeleted.courses,
    ...pending.deletes.filter((d) => d.collection === 'courses').map((d) => d.docId),
  ]);
  const deletedSections = new Set([
    ...baseDeleted.sections,
    ...pending.deletes.filter((d) => d.collection === 'sections').map((d) => d.docId),
  ]);
  const deletedResources = new Set([
    ...baseDeleted.resources,
    ...pending.deletes.filter((d) => d.collection === 'resources').map((d) => d.docId),
  ]);
  const deletedItems = new Set([
    ...baseDeleted.contentItems,
    ...pending.deletes.filter((d) => d.collection === 'content_items').map((d) => d.docId),
  ]);

  if (
    pending.docs.length === 0 &&
    deletedCourses.size === 0 &&
    deletedSections.size === 0 &&
    deletedResources.size === 0 &&
    deletedItems.size === 0
  ) {
    return snapshot;
  }

  const pendingCourses = pending.docs
    .filter((d) => d.collection === 'courses')
    .map((d) => d.payload as unknown as CourseItem);
  const pendingSections = pending.docs
    .filter((d) => d.collection === 'sections')
    .map((d) => d.payload as unknown as SectionItem);
  const pendingResources = pending.docs
    .filter((d) => d.collection === 'resources')
    .map((d) => d.payload as unknown as ResourceItem);
  const pendingItems = normalizeContentItems(
    pending.docs
      .filter((d) => d.collection === 'content_items')
      .map((d) => d.payload as unknown as ContentItem)
  );

  return {
    courses: sortCourses(
      mergeById(snapshot.courses, pendingCourses, Array.from(deletedCourses), mergeCourseRecord)
    ),
    sections: sortSections(
      mergeById(snapshot.sections, pendingSections, Array.from(deletedSections))
    ),
    resources: sortResources(
      mergeById(snapshot.resources, pendingResources, Array.from(deletedResources))
    ),
    contentItems: sortContentItems(
      mergeById(snapshot.contentItems, pendingItems, Array.from(deletedItems), mergeContentItemRecord)
    ),
  };
}

let inFlightSync: Promise<CatalogSnapshot> | null = null;
let lastSyncedVersionInMemory = 0;
let activeSyncSequence = 0;

async function readCatalogFromIndexedDbCache(includeContent: boolean): Promise<CatalogSnapshot | null> {
  try {
    const [coursesSnap, sectionsSnap, resourcesSnap, itemsSnap] = await Promise.all([
      getDocsFromCache(collection(db, 'courses')),
      includeContent ? getDocsFromCache(collection(db, 'sections')) : Promise.resolve(null),
      includeContent ? getDocsFromCache(collection(db, 'resources')) : Promise.resolve(null),
      includeContent ? getDocsFromCache(collection(db, 'content_items')) : Promise.resolve(null),
    ]);

    if (coursesSnap.empty && (!itemsSnap || itemsSnap.empty)) {
      return null;
    }

    const coursesList: CourseItem[] = [];
    coursesSnap.forEach((d) => coursesList.push({ id: d.id, ...d.data() } as CourseItem));
    sortCourses(coursesList);

    let sectionsList = loadCachedSections();
    let resourcesList = loadCachedResources();
    let itemsList = loadCachedContentItems();

    if (sectionsSnap && !sectionsSnap.empty) {
      const list: SectionItem[] = [];
      sectionsSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as SectionItem));
      sectionsList = sortSections(list);
    }

    if (resourcesSnap && !resourcesSnap.empty) {
      const list: ResourceItem[] = [];
      resourcesSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as ResourceItem));
      resourcesList = sortResources(list);
    }

    if (itemsSnap && !itemsSnap.empty) {
      const list: ContentItem[] = [];
      itemsSnap.forEach((d) => {
        const raw = { id: d.id, ...d.data() } as ContentItem;
        if (raw.type === 'video') {
          raw.url = resolveVideoUrl(raw);
          if (raw.backupUrl) {
            raw.backupUrl = resolveVideoUrl(raw.backupUrl);
          }
        } else if (raw.type === 'exam' && Array.isArray(raw.questions)) {
          raw.questions = normalizeExamQuestionsList(raw.questions);
        }
        list.push(raw);
      });
      itemsList = sortContentItems(list);
    }

    return overlayPendingLocalCatalogMutations({
      courses: coursesList.length > 0 ? sortCourses(coursesList) : loadCachedCourses(),
      sections: sectionsList,
      resources: resourcesList,
      contentItems: itemsList,
    });
  } catch {
    return null;
  }
}

async function getCollectionFreshOrFallback(
  colName: string,
  force = false,
  preferServer = false
): Promise<{ snap: QuerySnapshot<DocumentData>; fromServer: boolean }> {
  const colRef = collection(db, colName);
  if (!force && !preferServer) {
    const snap = await getDocs(colRef);
    return { snap, fromServer: snap.metadata?.fromCache === false };
  }
  try {
    const snap = await getDocsFromServer(colRef);
    return { snap, fromServer: snap.metadata?.fromCache !== true };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw err;
    }
    const snap = await getDocs(colRef);
    return { snap, fromServer: false };
  }
}

function mergeRemoteWithLocalCollection<T extends { id: string }>(params: {
  existing: T[];
  remote: T[];
  deletedIds: string[];
  pendingIds: Set<string>;
  localSavedIds: Set<string>;
  fromServer: boolean;
  isAuthoritativeNewerRemote: boolean;
  hasNewerLocalState: boolean;
  mergeItem?: (prev: T, next: T) => T;
}): T[] {
  const {
    existing,
    remote,
    deletedIds,
    pendingIds,
    localSavedIds,
    fromServer,
    isAuthoritativeNewerRemote,
    hasNewerLocalState,
    mergeItem,
  } = params;
  const deletedSet = new Set(deletedIds);

  // Never discard existing non-deleted local items unless we have a fresh server response
  // with a strictly newer remote catalog version and no pending local mutations.
  if (!fromServer || hasNewerLocalState || !isAuthoritativeNewerRemote) {
    return mergeById(existing, remote, deletedIds, mergeItem);
  }

  // Even on authoritative remote sync, always preserve locally added/edited or queued items
  // from this browser so sibling additions are NEVER lost due to Firestore write lag or read races.
  const preservedLocal = existing.filter(
    (ent) => ent?.id && !deletedSet.has(ent.id) && (pendingIds.has(ent.id) || localSavedIds.has(ent.id))
  );
  return mergeById(preservedLocal, remote, deletedIds, mergeItem);
}

let lastServerSnapshotCheckAt = 0;
let inFlightServerSnapshotCheck: Promise<CatalogSnapshot | null> | null = null;

/**
 * Zero-Firestore-read cross-device check: asks the local Express snapshot endpoint if a newer
 * catalog version was saved by Admin on another device/browser and syncs it immediately.
 */
export async function checkAndSyncNewerServerCatalog(forceCheck = false): Promise<CatalogSnapshot | null> {
  if (typeof window === 'undefined' || expressCatalogSnapshotUnavailable) return null;
  const now = Date.now();
  if (!forceCheck && inFlightServerSnapshotCheck) {
    return inFlightServerSnapshotCheck;
  }
  if (!forceCheck && now - lastServerSnapshotCheckAt < 15_000 && hasRealCatalogData()) {
    return null;
  }
  lastServerSnapshotCheckAt = now;

  inFlightServerSnapshotCheck = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 900);
      const metaResp = await fetch('/api/catalog-snapshot?metaOnly=1', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timer));

      if (metaResp.status === 404 || metaResp.status === 405) {
        expressCatalogSnapshotUnavailable = true;
        return null;
      }
      if (!metaResp.ok) return null;
      const ctype = metaResp.headers.get('content-type') || '';
      if (!ctype.includes('application/json')) {
        expressCatalogSnapshotUnavailable = true;
        return null;
      }

      const meta = await metaResp.json().catch(() => null);
      const serverVersion = Number(meta?.version) || 0;
      if (!meta?.hasSnapshot || !serverVersion) return null;

      const localMeta = readMeta();
      const unified = readUnifiedCatalogFromStorage();
      const localVersion = Math.max(Number(localMeta.version) || 0, Number(unified?.version) || 0);
      const localUpdatedAt = Number(unified?.updatedAt) || 0;
      const serverUpdatedAt = Number(meta?.updatedAt) || 0;

      if (
        !forceCheck &&
        hasRealCatalogData() &&
        serverVersion <= localVersion &&
        serverUpdatedAt <= localUpdatedAt
      ) {
        return null;
      }

      const [serverSnap] = await Promise.all([
        fetchServerCatalogSnapshotFallback(),
        syncCourseCoversFromServerFallback().catch(() => null),
      ]);
      if (!serverSnap) return null;

      const existingUnifiedBeforeServer = readUnifiedCatalogFromStorage();
      const deletedResIds = existingUnifiedBeforeServer?.deletedIds?.resources || [];
      const pinnedNonDeleted = readPinnedResources().filter((r) => !deletedResIds.includes(r.id));
      const overlaidServerSnap = overlayPendingLocalCatalogMutations({
        ...serverSnap,
        resources: sortResources(mergeById(pinnedNonDeleted, serverSnap.resources, deletedResIds)),
      });
      const resolvedSnapVersion = Math.max(serverVersion, serverUpdatedAt, Date.now());
      const mergedSnap = saveCatalogToCache(overlaidServerSnap, {
        version: resolvedSnapVersion,
        emit: true,
        markSynced: true,
        isRealData: true,
        merge: true,
      });
      mergedSnap.courses.forEach((c) => {
        if (c?.id && c?.imageUrl) {
          void cacheCourseCoverAssets(c.id, c.imageUrl, {
            version: c.imageVersion || resolvedSnapVersion,
            forceRefresh: true,
          });
        }
      });
      return mergedSnap;
    } catch {
      return null;
    } finally {
      inFlightServerSnapshotCheck = null;
    }
  })();

  return inFlightServerSnapshotCheck;
}

export async function syncCatalogFromFirestore({
  force = false,
  remoteVersion,
  includeContent = true,
}: {
  force?: boolean;
  remoteVersion?: number;
  includeContent?: boolean;
} = {}): Promise<CatalogSnapshot> {
  if (!force && isCatalogCacheFresh(remoteVersion, includeContent) && hasRealCatalogData()) {
    const serverUpdated = await checkAndSyncNewerServerCatalog(false);
    catalogSyncedThisSession = true;
    catalogQuotaBlockedState = false;
    emitCatalogAvailabilityStatus();
    return serverUpdated || getCachedCatalogSnapshot();
  }

  // If Firestore free daily quota is already known to be exceeded, serve immediately from local/IndexedDB/Server snapshot (0 Firestore reads)
  if (!force && isQuotaExceededActive()) {
    void syncCourseCoversFromServerFallback();
    if (hasRealCatalogData()) {
      catalogQuotaBlockedState = false;
      emitCatalogAvailabilityStatus();
      const serverUpdated = await checkAndSyncNewerServerCatalog(false);
      return serverUpdated || getCachedCatalogSnapshot();
    }
    const idbSnap = await readCatalogFromIndexedDbCache(includeContent);
    if (idbSnap && (idbSnap.courses.length > 0 || idbSnap.contentItems.length > 0)) {
      catalogQuotaBlockedState = false;
      saveCatalogToCache(idbSnap, { emit: true, markSynced: false, isRealData: true, merge: true });
      return idbSnap;
    }
    const serverSnap = await fetchServerCatalogSnapshotFallback();
    if (serverSnap) {
      catalogQuotaBlockedState = false;
      saveCatalogToCache(serverSnap, { emit: true, markSynced: true, isRealData: true, merge: true });
      return serverSnap;
    }
    catalogQuotaBlockedState = true;
    emitCatalogAvailabilityStatus();
    return getCachedCatalogSnapshot();
  }

  // Deduplicate concurrent calls within the same tick/render cycle
  if (!force && inFlightSync && (!remoteVersion || remoteVersion === lastSyncedVersionInMemory)) {
    return inFlightSync;
  }

  lastSyncedVersionInMemory = remoteVersion || 0;
  const syncSeq = ++activeSyncSequence;

  inFlightSync = (async () => {
    try {
      // Flush any locally queued new resources/content/deletes BEFORE reading back from Firestore
      if (
        getPendingSyncCount() > 0 &&
        !isQuotaExceededActive() &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        await flushPendingFirestoreSync().catch(() => {});
      }

      const localMetaBefore = readMeta();
      const existingUnifiedAtStart = readUnifiedCatalogFromStorage();
      const localEffectiveVersion = Math.max(
        Number(localMetaBefore.version) || 0,
        Number(existingUnifiedAtStart?.version) || 0
      );
      const localSyncedRemoteVersion = Number(localMetaBefore.syncedRemoteVersion) || 0;
      const pendingBeforeSync = getPendingCatalogState();
      const hasNewerLocalState =
        pendingBeforeSync.docs.length > 0 ||
        pendingBeforeSync.deletes.length > 0;

      const remoteVersionMismatch = Boolean(
        remoteVersion &&
          remoteVersion > 0 &&
          localSyncedRemoteVersion !== remoteVersion
      );

      const shouldPreferServerCatalog =
        force ||
        localMetaBefore.coursesFetchedAt === 0 ||
        remoteVersionMismatch;

      const coursesSnapPromise = getCollectionFreshOrFallback(
        'courses',
        force,
        shouldPreferServerCatalog
      ).then((coursesRes) => {
        // Push fresh course images & metadata to UI immediately without waiting for heavy content_items
        if (syncSeq === activeSyncSequence && !coursesRes.snap.empty) {
          const fastCourses: CourseItem[] = [];
          coursesRes.snap.forEach((d) => fastCourses.push({ id: d.id, ...d.data() } as CourseItem));
          const sortedFast = hydrateCoursesWithPersistedCovers(sortCourses(fastCourses));
          saveCatalogToCache(
            { courses: sortedFast },
            { emit: true, markSynced: false, isRealData: true, merge: true }
          );
        }
        return coursesRes;
      });

      const [coursesRes, sectionsRes, resourcesRes, itemsRes] = await Promise.all([
        coursesSnapPromise,
        includeContent
          ? getCollectionFreshOrFallback('sections', force, shouldPreferServerCatalog)
          : Promise.resolve(null),
        includeContent
          ? getCollectionFreshOrFallback('resources', force, shouldPreferServerCatalog)
          : Promise.resolve(null),
        includeContent
          ? getCollectionFreshOrFallback('content_items', force, shouldPreferServerCatalog)
          : Promise.resolve(null),
      ]);

      const coursesSnap = coursesRes.snap;
      const sectionsSnap = sectionsRes?.snap || null;
      const resourcesSnap = resourcesRes?.snap || null;
      const itemsSnap = itemsRes?.snap || null;

      const existingCachedBeforeSync = getCachedCatalogSnapshot();
      const existingUnifiedBeforeSync = readUnifiedCatalogFromStorage();
      const baseDeletedIds = existingUnifiedBeforeSync?.deletedIds || emptyDeletedIds();
      const pinnedNonDeletedResources = readPinnedResources().filter(
        (r) => !baseDeletedIds.resources.includes(r.id)
      );
      const localSavedIds = readLocalSavedEntityIds();
      const pendingCourseIds = new Set(
        pendingBeforeSync.docs.filter((d) => d.collection === 'courses').map((d) => d.docId)
      );
      const pendingSectionIds = new Set(
        pendingBeforeSync.docs.filter((d) => d.collection === 'sections').map((d) => d.docId)
      );
      const pendingResourceIds = new Set(
        pendingBeforeSync.docs.filter((d) => d.collection === 'resources').map((d) => d.docId)
      );
      const pendingItemIds = new Set(
        pendingBeforeSync.docs.filter((d) => d.collection === 'content_items').map((d) => d.docId)
      );

      const isAuthoritativeNewerRemote =
        !hasNewerLocalState &&
        Boolean(remoteVersion && remoteVersion > 0 && localSyncedRemoteVersion !== remoteVersion);

      const coursesList: CourseItem[] = [];
      coursesSnap.forEach((d) => coursesList.push({ id: d.id, ...d.data() } as CourseItem));

      const isCoursesEmptyOrFromCache =
        !coursesRes.fromServer ||
        coursesSnap.metadata?.fromCache === true ||
        (coursesList.length === 0 && existingCachedBeforeSync.courses.length > 0);
      const resolvedCourses =
        coursesList.length > 0
          ? mergeRemoteWithLocalCollection({
              existing: existingCachedBeforeSync.courses,
              remote: coursesList,
              deletedIds: baseDeletedIds.courses,
              pendingIds: pendingCourseIds,
              localSavedIds,
              fromServer: coursesRes.fromServer,
              isAuthoritativeNewerRemote,
              hasNewerLocalState,
              mergeItem: mergeCourseRecord,
            })
          : existingCachedBeforeSync.courses;

      let sectionsList = existingCachedBeforeSync.sections;
      let resourcesList = sortResources(
        mergeById(pinnedNonDeletedResources, existingCachedBeforeSync.resources, baseDeletedIds.resources)
      );
      let itemsList = existingCachedBeforeSync.contentItems;

      if (sectionsSnap && sectionsRes) {
        const list: SectionItem[] = [];
        sectionsSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as SectionItem));
        if (list.length > 0 || (isAuthoritativeNewerRemote && sectionsRes.fromServer)) {
          sectionsList = sortSections(
            mergeRemoteWithLocalCollection({
              existing: existingCachedBeforeSync.sections,
              remote: list,
              deletedIds: baseDeletedIds.sections,
              pendingIds: pendingSectionIds,
              localSavedIds,
              fromServer: sectionsRes.fromServer,
              isAuthoritativeNewerRemote,
              hasNewerLocalState,
            })
          );
        }
      }

      if (resourcesSnap && resourcesRes) {
        const list: ResourceItem[] = [];
        resourcesSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as ResourceItem));
        if (resourcesRes.fromServer && pinnedNonDeletedResources.length > 0) {
          const remoteResIds = new Set(list.map((r) => r.id));
          let queuedMissingRes = false;
          pinnedNonDeletedResources.forEach((pinnedRes) => {
            if (!remoteResIds.has(pinnedRes.id)) {
              const cleanPayload: Record<string, any> = {};
              Object.entries(pinnedRes).forEach(([k, v]) => {
                if (v !== undefined) cleanPayload[k] = v;
              });
              queuePendingCatalogDoc('resources', pinnedRes.id, cleanPayload, true);
              queuedMissingRes = true;
            }
          });
          if (queuedMissingRes && !isQuotaExceededActive()) {
            void flushPendingFirestoreSync();
          }
        }
        if (
          list.length > 0 ||
          pinnedNonDeletedResources.length > 0 ||
          (isAuthoritativeNewerRemote && resourcesRes.fromServer)
        ) {
          const withPinned = mergeById(pinnedNonDeletedResources, list, baseDeletedIds.resources);
          resourcesList = sortResources(
            mergeRemoteWithLocalCollection({
              existing: existingCachedBeforeSync.resources,
              remote: withPinned,
              deletedIds: baseDeletedIds.resources,
              pendingIds: pendingResourceIds,
              localSavedIds,
              fromServer: resourcesRes.fromServer,
              isAuthoritativeNewerRemote,
              hasNewerLocalState,
            })
          );
        }
      }

      if (itemsSnap && itemsRes) {
        const list: ContentItem[] = [];
        itemsSnap.forEach((d) => {
          const raw = { id: d.id, ...d.data() } as ContentItem;
          if (raw.type === 'video') {
            raw.url = resolveVideoUrl(raw);
            if (raw.backupUrl) {
              raw.backupUrl = resolveVideoUrl(raw.backupUrl);
            }
          } else if (raw.type === 'exam' && Array.isArray(raw.questions)) {
            raw.questions = normalizeExamQuestionsList(raw.questions);
          }
          list.push(raw);
        });
        if (list.length > 0 || (isAuthoritativeNewerRemote && itemsRes.fromServer)) {
          itemsList = sortContentItems(
            mergeRemoteWithLocalCollection({
              existing: existingCachedBeforeSync.contentItems,
              remote: list,
              deletedIds: baseDeletedIds.contentItems,
              pendingIds: pendingItemIds,
              localSavedIds,
              fromServer: itemsRes.fromServer,
              isAuthoritativeNewerRemote,
              hasNewerLocalState,
              mergeItem: (prev, next) =>
                mergeContentItemRecord(prev, next, {
                  preferRemote: isAuthoritativeNewerRemote && itemsRes.fromServer && !pendingItemIds.has(next.id),
                }),
            })
          );
        }
      }

      const overlaid = overlayPendingLocalCatalogMutations({
        courses: sortCourses(resolvedCourses),
        sections: sectionsList,
        resources: resourcesList,
        contentItems: itemsList,
      });

      const hasSyncedPayload = overlaid.courses.length > 0 || overlaid.contentItems.length > 0;
      if (coursesRes.fromServer && isQuotaExceededActive()) {
        clearQuotaExceededState();
      }
      if (syncSeq === activeSyncSequence) {
        catalogQuotaBlockedState = false;
        const allRequestedFromServer =
          coursesRes.fromServer &&
          (!sectionsRes || sectionsRes.fromServer) &&
          (!resourcesRes || resourcesRes.fromServer) &&
          (!itemsRes || itemsRes.fromServer);
        const shouldMergeWithExisting =
          hasNewerLocalState ||
          !isAuthoritativeNewerRemote ||
          !allRequestedFromServer ||
          isCoursesEmptyOrFromCache;

        const resolvedVersion = allRequestedFromServer
          ? Math.max(remoteVersion || 0, localEffectiveVersion || 0) || undefined
          : localEffectiveVersion || undefined;

        const savedSnap = saveCatalogToCache(
          {
            courses: overlaid.courses,
            ...(sectionsSnap ? { sections: overlaid.sections } : {}),
            ...(resourcesSnap ? { resources: overlaid.resources } : {}),
            ...(itemsSnap ? { contentItems: overlaid.contentItems } : {}),
          },
          {
            version: resolvedVersion,
            emit: true,
            markSynced: hasSyncedPayload || coursesRes.fromServer,
            isRealData: hasSyncedPayload || coursesRes.fromServer,
            merge: shouldMergeWithExisting,
          }
        );
        if (allRequestedFromServer && remoteVersion && remoteVersion > 0) {
          writeMeta({ syncedRemoteVersion: remoteVersion });
        }
        if (hasSyncedPayload) {
          pushServerCatalogSnapshotSilent(savedSnap, resolvedVersion);
          pushCourseCoversToServerSilent(savedSnap.courses);
          savedSnap.courses.forEach((c) => {
            if (c?.id && c?.imageUrl) {
              void cacheCourseCoverAssets(c.id, c.imageUrl, {
                version: c.imageVersion || resolvedVersion,
              });
            }
          });
        }
      }

      return overlaid;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.LIST, 'courses/catalog');
      } else {
        console.warn('Catalog sync fallback to cache:', err);
      }

      if (hasRealCatalogData()) {
        catalogQuotaBlockedState = false;
        emitCatalogAvailabilityStatus();
        return getCachedCatalogSnapshot();
      }

      const idbSnap = await readCatalogFromIndexedDbCache(includeContent);
      if (idbSnap && (idbSnap.courses.length > 0 || idbSnap.contentItems.length > 0)) {
        catalogQuotaBlockedState = false;
        saveCatalogToCache(idbSnap, { emit: true, markSynced: false, isRealData: true });
        return idbSnap;
      }

      const serverSnap = await fetchServerCatalogSnapshotFallback();
      if (serverSnap) {
        catalogQuotaBlockedState = false;
        saveCatalogToCache(serverSnap, { emit: true, markSynced: true, isRealData: true });
        return serverSnap;
      }

      if (isQuotaExceededError(err) || isQuotaExceededActive()) {
        catalogQuotaBlockedState = true;
      }
      emitCatalogAvailabilityStatus();
      return getCachedCatalogSnapshot();
    } finally {
      if (syncSeq === activeSyncSequence) {
        inFlightSync = null;
      }
    }
  })();

  return inFlightSync;
}

/**
 * Called from AdminPanel whenever admin creates, edits, or deletes
 * a course, section, resource, or content item.
 * Keeps the admin's own local unified catalog up-to-date (0 self re-reads!) while bumping
 * system_settings/global.catalogUpdatedAt (or queuing silently if offline/quota exceeded).
 */
export async function bumpCatalogVersion(
  updatedSnapshot?: Partial<CatalogSnapshot>,
  options: { merge?: boolean; version?: number } = {}
): Promise<void> {
  const prevMeta = readMeta();
  let prevCachedCatalogAt = 0;
  try {
    const rawSettings = localStorage.getItem('raad_cached_system_settings');
    if (rawSettings) {
      prevCachedCatalogAt = Number(JSON.parse(rawSettings)?.catalogUpdatedAt) || 0;
    }
  } catch {}
  const version = Math.max(
    options.version || 0,
    Date.now(),
    (prevMeta.syncedRemoteVersion || 0) + 1,
    prevCachedCatalogAt + 1
  );
  const { merge = true } = options;
  if (updatedSnapshot) {
    if (merge) {
      mergeUpsertCatalog(updatedSnapshot, { version, emit: true, markSynced: true, syncServer: true });
    } else {
      const savedSnap = saveCatalogToCache(updatedSnapshot, {
        version,
        emit: true,
        markSynced: true,
        isRealData: true,
      });
      pushServerCatalogSnapshotSilent(savedSnap, version);
    }
  } else {
    const now = Date.now();
    catalogSyncedThisSession = true;
    catalogQuotaBlockedState = false;
    writeMeta({ version, coursesFetchedAt: now, contentFetchedAt: now });
    emitCatalogAvailabilityStatus();
    pushServerCatalogSnapshotSilent(getCachedCatalogSnapshot(), version);
  }
  // Ensure all pending catalog docs/deletes commit to Firestore BEFORE advancing global catalogUpdatedAt
  let pendingState = getPendingCatalogState();
  if ((pendingState.docs.length > 0 || pendingState.deletes.length > 0) && !isQuotaExceededActive()) {
    await flushPendingFirestoreSync();
    pendingState = getPendingCatalogState();
  }
  if (pendingState.docs.length > 0 || pendingState.deletes.length > 0) {
    queueCatalogVersionBump(version);
    return;
  }

  const updatedIso = new Date(version).toISOString();
  try {
    const rawSettings = localStorage.getItem('raad_cached_system_settings');
    const prevSettings = rawSettings ? JSON.parse(rawSettings) : {};
    const mergedSettings = {
      ...prevSettings,
      catalogUpdatedAt: version,
      updatedAt: updatedIso,
    };
    localStorage.setItem('raad_cached_system_settings', JSON.stringify(mergedSettings));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('raad-system-settings-updated', { detail: mergedSettings })
      );
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('raad_platform_settings_sync_v1');
          bc.postMessage({ settings: mergedSettings, version });
          bc.close();
        } catch {}
      }
      fetch('/api/platform-sync/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({ settings: mergedSettings, version }),
      }).catch(() => {});
    }
  } catch {}

  if (
    !updatedSnapshot &&
    prevMeta.syncedRemoteVersion > 0 &&
    !options.version &&
    version <= prevMeta.syncedRemoteVersion
  ) {
    return;
  }

  if (isQuotaExceededActive()) {
    queueCatalogVersionBump(version);
    return;
  }

  const res = await runResilientFirestoreWrite(
    () =>
      setDoc(
        doc(db, 'system_settings', 'global'),
        { catalogUpdatedAt: version, updatedAt: updatedIso },
        { merge: true }
      ),
    OperationType.WRITE,
    'system_settings/global',
    8000
  );
  if (res.synced) {
    writeMeta({ syncedRemoteVersion: version });
  } else {
    queueCatalogVersionBump(version);
  }
}
