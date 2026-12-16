import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  db,
  isQuotaExceededActive,
  isQuotaExceededError,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { FolderItem, FolderQuestionItem } from '../types';
import { extractQuestionImageUrl } from './examImagePack';

export interface LocalDeletedSignature {
  courseId: string;
  folderId: string;
  originalQuestionId: string;
  alternateOriginalQuestionId?: string;
  questionText: string;
  imageUrl: string;
}

interface UserFoldersBucket {
  userId: string;
  folders: FolderItem[];
  folderQuestions: FolderQuestionItem[];
  deletedSignatures: LocalDeletedSignature[];
  deletedFolderIds: string[];
  foldersFetchedAt: number;
  deletedFetchedAt: number;
  remoteMergedOnce: boolean;
  foldersSyncedThisSession: boolean;
  deletedSyncedThisSession: boolean;
  idbHydrated: boolean;
}

interface PersistedIndexedDbRecord {
  userId: string;
  folders: FolderItem[];
  folderQuestions: FolderQuestionItem[];
  deletedSignatures: LocalDeletedSignature[];
  deletedFolderIds: string[];
  foldersFetchedAt: number;
  deletedFetchedAt: number;
  remoteMergedOnce: boolean;
  updatedAt: number;
}

const IDB_NAME = 'raad_student_folders_permanent_db';
const IDB_VERSION = 1;
const IDB_STORE = 'student_folders_v1';
const REMOTE_MERGE_TIMEOUT_MS = 3500;

const getFoldersKey = (userId: string) => `raad_cached_folders_${userId}`;
const getFolderQuestionsKey = (userId: string) => `raad_cached_folder_questions_${userId}`;
const getDeletedKey = (userId: string) => `raad_deleted_folder_questions_${userId}`;
const getDeletedFoldersKey = (userId: string) => `raad_deleted_folder_ids_${userId}`;
const getMetaKey = (userId: string) => `raad_folders_meta_${userId}`;

const buckets = new Map<string, UserFoldersBucket>();
const listeners = new Map<string, Set<() => void>>();
const inFlightIdbHydrate = new Map<string, Promise<void>>();
const inFlightFoldersSync = new Map<string, Promise<void>>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openFoldersDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        try {
          const dbInstance = req.result;
          if (!dbInstance.objectStoreNames.contains(IDB_STORE)) {
            dbInstance.createObjectStore(IDB_STORE, { keyPath: 'userId' });
          }
        } catch {}
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

async function readRecordFromIndexedDb(userId: string): Promise<PersistedIndexedDbRecord | null> {
  const database = await openFoldersDatabase();
  if (!database) return null;

  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(userId);
      req.onsuccess = () => {
        const res = req.result as PersistedIndexedDbRecord | undefined;
        resolve(res || null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeRecordToIndexedDb(bucket: UserFoldersBucket): Promise<void> {
  const database = await openFoldersDatabase();
  if (!database) return;

  const payload: PersistedIndexedDbRecord = {
    userId: bucket.userId,
    folders: bucket.folders,
    folderQuestions: bucket.folderQuestions,
    deletedSignatures: bucket.deletedSignatures,
    deletedFolderIds: bucket.deletedFolderIds,
    foldersFetchedAt: bucket.foldersFetchedAt,
    deletedFetchedAt: bucket.deletedFetchedAt,
    remoteMergedOnce: bucket.remoteMergedOnce,
    updatedAt: Date.now(),
  };

  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function saveToStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage quota exceeded — IndexedDB still persists full data safely
  }
}

export function isDefaultMistakesFolderItem(folder?: {
  isDefaultMistakesFolder?: boolean;
  title?: string;
} | null): boolean {
  if (!folder) return false;
  const title = typeof folder.title === 'string' ? folder.title.trim() : '';
  return Boolean(
    folder.isDefaultMistakesFolder ||
      title === 'مجلد الاخطاء' ||
      title === 'مجلد الأخطاء' ||
      title === 'مجلد كل الأخطاء' ||
      title === 'دفتر الاخطاء' ||
      title === 'دفتر الأخطاء'
  );
}

export function normalizeFolderItem(raw: any, fallbackUserId = ''): FolderItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  if (!id) return null;
  const rawTitle = typeof raw.title === 'string' ? raw.title : String(raw.title ?? 'مجلد');
  const isMistakes = isDefaultMistakesFolderItem({
    isDefaultMistakesFolder: Boolean(raw.isDefaultMistakesFolder),
    title: rawTitle,
  });

  const rawColor = typeof raw.color === 'string' ? raw.color.trim() : '';

  return {
    id,
    userId: typeof raw.userId === 'string' && raw.userId ? raw.userId : fallbackUserId,
    courseId: typeof raw.courseId === 'string' && raw.courseId ? raw.courseId : 'course_default_1',
    title: isMistakes ? 'مجلد الأخطاء' : rawTitle.trim() || 'مجلد خاص',
    ...(rawColor ? { color: rawColor } : {}),
    isDefaultMistakesFolder: isMistakes,
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

export function normalizeFolderQuestionItem(raw: any, fallbackUserId = ''): FolderQuestionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const folderId = typeof raw.folderId === 'string' && raw.folderId.trim() ? raw.folderId.trim() : '';
  if (!id || !folderId) return null;

  const rawOptions = Array.isArray(raw.options)
    ? raw.options.map((opt: unknown) => (typeof opt === 'string' ? opt : String(opt ?? '')))
    : [];

  const parsedCorrectIdx = Number(raw.correctOptionIndex);
  const safeCorrectIdx = Number.isFinite(parsedCorrectIdx) && parsedCorrectIdx >= 0 ? parsedCorrectIdx : 0;

  return {
    id,
    folderId,
    courseId: typeof raw.courseId === 'string' && raw.courseId ? raw.courseId : 'course_default_1',
    userId: typeof raw.userId === 'string' && raw.userId ? raw.userId : fallbackUserId,
    originalQuestionId:
      typeof raw.originalQuestionId === 'string'
        ? raw.originalQuestionId
        : String(raw.originalQuestionId ?? ''),
    questionText:
      typeof raw.questionText === 'string'
        ? raw.questionText
        : String(raw.questionText ?? ''),
    imageUrl: extractQuestionImageUrl(raw),
    options: rawOptions,
    correctOptionIndex: safeCorrectIdx,
    explanation:
      typeof raw.explanation === 'string'
        ? raw.explanation
        : raw.explanation != null
        ? String(raw.explanation)
        : '',
    sourceExamTitle:
      typeof raw.sourceExamTitle === 'string'
        ? raw.sourceExamTitle
        : raw.sourceExamTitle != null
        ? String(raw.sourceExamTitle)
        : '',
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

function normalizeFoldersList(list: unknown, userId: string): FolderItem[] {
  if (!Array.isArray(list)) return [];
  const map = new Map<string, FolderItem>();
  for (const raw of list) {
    const item = normalizeFolderItem(raw, userId);
    if (item && !map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function normalizeQuestionsList(list: unknown, userId: string): FolderQuestionItem[] {
  if (!Array.isArray(list)) return [];
  const map = new Map<string, FolderQuestionItem>();
  for (const raw of list) {
    const item = normalizeFolderQuestionItem(raw, userId);
    if (item && !map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function isSignatureMatched(
  sigs: LocalDeletedSignature[],
  item: { courseId?: string; folderId?: string; originalQuestionId?: string; id?: string; questionText?: string; imageUrl?: string }
): boolean {
  const courseId = String(item.courseId || 'course_default_1');
  const folderId = String(item.folderId || '');
  const origId = String(item.originalQuestionId || '').trim();
  const itemId = String(item.id || '').trim();
  const qText = String(item.questionText || '').trim();
  const imgUrl = String(item.imageUrl || '').trim();

  return sigs.some((s) => {
    if (s.folderId && folderId && s.folderId !== folderId) return false;
    if (s.courseId && courseId && s.courseId !== courseId) return false;
    if (
      origId &&
      (s.originalQuestionId === origId || s.alternateOriginalQuestionId === origId)
    ) {
      return true;
    }
    if (
      itemId &&
      (s.originalQuestionId === itemId || s.alternateOriginalQuestionId === itemId)
    ) {
      return true;
    }
    if (qText && s.questionText === qText && (s.imageUrl || '') === imgUrl) {
      return true;
    }
    return false;
  });
}

function getQuestionContentKey(q: {
  folderId: string;
  questionText?: string;
  imageUrl?: string;
  originalQuestionId?: string;
  options?: string[];
}): string {
  const text = String(q.questionText || '').trim();
  const img = String(q.imageUrl || '').trim();
  const opts = Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim()).join('||') : '';
  if (img) return `${q.folderId}::img::${text}|||${img}|||${opts}`;
  if (text) return `${q.folderId}::txt::${text}|||${opts}`;
  return `${q.folderId}::orig::${String(q.originalQuestionId || '')}`;
}

function mergeBucketsNonDestructive(
  bucket: UserFoldersBucket,
  incomingFoldersRaw: FolderItem[],
  incomingQuestionsRaw: FolderQuestionItem[],
  incomingDeletedSigs: LocalDeletedSignature[] = [],
  incomingDeletedFolderIds: string[] = []
): boolean {
  let changed = false;

  const deletedFolderSet = new Set([...bucket.deletedFolderIds, ...incomingDeletedFolderIds]);
  if (deletedFolderSet.size !== bucket.deletedFolderIds.length) {
    bucket.deletedFolderIds = Array.from(deletedFolderSet);
    changed = true;
  }

  const mergedDeletedSigs = [...bucket.deletedSignatures];
  for (const sig of incomingDeletedSigs) {
    if (
      !mergedDeletedSigs.some(
        (e) =>
          e.courseId === sig.courseId &&
          e.folderId === sig.folderId &&
          ((sig.originalQuestionId && e.originalQuestionId === sig.originalQuestionId) ||
            (sig.questionText &&
              e.questionText === sig.questionText &&
              e.imageUrl === sig.imageUrl))
      )
    ) {
      mergedDeletedSigs.push(sig);
      changed = true;
    }
  }
  bucket.deletedSignatures = mergedDeletedSigs;

  // Map existing local mistakes folders per course so legacy remote mistakes folders merge cleanly without duplicates
  const localMistakesFolderByCourse = new Map<string, string>();
  for (const f of bucket.folders) {
    if (isDefaultMistakesFolderItem(f)) {
      const cId = f.courseId || 'course_default_1';
      if (!localMistakesFolderByCourse.has(cId)) {
        localMistakesFolderByCourse.set(cId, f.id);
      }
    }
  }

  const folderIdRemap = new Map<string, string>();
  const existingFolderIds = new Set(bucket.folders.map((f) => f.id));
  const nextFolders = [...bucket.folders];

  for (const rawF of incomingFoldersRaw) {
    const f = normalizeFolderItem(rawF, bucket.userId);
    if (!f || deletedFolderSet.has(f.id)) continue;

    if (isDefaultMistakesFolderItem(f)) {
      const cId = f.courseId || 'course_default_1';
      const existingMistakeId = localMistakesFolderByCourse.get(cId);
      if (existingMistakeId && existingMistakeId !== f.id) {
        folderIdRemap.set(f.id, existingMistakeId);
        continue;
      }
      localMistakesFolderByCourse.set(cId, f.id);
    }

    if (!existingFolderIds.has(f.id)) {
      existingFolderIds.add(f.id);
      nextFolders.push(f);
      changed = true;
    }
  }

  const existingQuestionIds = new Set(bucket.folderQuestions.map((q) => q.id));
  const existingQuestionKeys = new Set(bucket.folderQuestions.map((q) => getQuestionContentKey(q)));
  const nextQuestions = [...bucket.folderQuestions];

  for (const rawQ of incomingQuestionsRaw) {
    const q = normalizeFolderQuestionItem(rawQ, bucket.userId);
    if (!q) continue;
    const targetFolderId = folderIdRemap.get(q.folderId) || q.folderId;
    if (deletedFolderSet.has(q.folderId) || deletedFolderSet.has(targetFolderId)) continue;

    const mappedQ: FolderQuestionItem =
      targetFolderId !== q.folderId ? { ...q, folderId: targetFolderId } : q;

    if (isSignatureMatched(bucket.deletedSignatures, mappedQ)) continue;
    if (existingQuestionIds.has(mappedQ.id)) continue;

    const cKey = getQuestionContentKey(mappedQ);
    if (existingQuestionKeys.has(cKey)) continue;

    existingQuestionIds.add(mappedQ.id);
    existingQuestionKeys.add(cKey);
    nextQuestions.push(mappedQ);
    changed = true;
  }

  if (changed) {
    bucket.folders = nextFolders;
    bucket.folderQuestions = nextQuestions;
  }
  return changed;
}

function persistBucketMeta(bucket: UserFoldersBucket): void {
  saveToStorage(getMetaKey(bucket.userId), {
    foldersFetchedAt: bucket.foldersFetchedAt,
    deletedFetchedAt: bucket.deletedFetchedAt,
    remoteMergedOnce: bucket.remoteMergedOnce,
  });
}

function persistBucketAll(bucket: UserFoldersBucket): void {
  saveToStorage(getFoldersKey(bucket.userId), bucket.folders);
  saveToStorage(getFolderQuestionsKey(bucket.userId), bucket.folderQuestions);
  saveToStorage(getDeletedKey(bucket.userId), bucket.deletedSignatures);
  saveToStorage(getDeletedFoldersKey(bucket.userId), bucket.deletedFolderIds);
  persistBucketMeta(bucket);
  void writeRecordToIndexedDb(bucket);
}

function emit(userId: string): void {
  const set = listeners.get(userId);
  if (!set) return;
  set.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

async function hydrateBucketFromIndexedDb(userId: string): Promise<void> {
  if (!userId) return;
  const bucket = getOrInitBucket(userId);
  if (bucket.idbHydrated) return;

  const existing = inFlightIdbHydrate.get(userId);
  if (existing) {
    await existing;
    return;
  }

  const run = (async () => {
    try {
      const idbRec = await readRecordFromIndexedDb(userId);
      if (idbRec) {
        const idbFolders = normalizeFoldersList(idbRec.folders, userId);
        const idbQuestions = normalizeQuestionsList(idbRec.folderQuestions, userId);
        const idbDeletedSigs = Array.isArray(idbRec.deletedSignatures)
          ? idbRec.deletedSignatures
          : [];
        const idbDeletedFolderIds = Array.isArray(idbRec.deletedFolderIds)
          ? idbRec.deletedFolderIds.map(String)
          : [];

        const changed = mergeBucketsNonDestructive(
          bucket,
          idbFolders,
          idbQuestions,
          idbDeletedSigs,
          idbDeletedFolderIds
        );
        if (idbRec.remoteMergedOnce && !bucket.remoteMergedOnce) {
          bucket.remoteMergedOnce = true;
        }
        if ((Number(idbRec.foldersFetchedAt) || 0) > bucket.foldersFetchedAt) {
          bucket.foldersFetchedAt = Number(idbRec.foldersFetchedAt) || bucket.foldersFetchedAt;
        }

        bucket.idbHydrated = true;
        if (changed) {
          persistBucketAll(bucket);
          emit(userId);
        } else {
          persistBucketMeta(bucket);
        }
      } else {
        bucket.idbHydrated = true;
        if (bucket.folders.length > 0 || bucket.folderQuestions.length > 0) {
          void writeRecordToIndexedDb(bucket);
        }
      }
    } catch {
      bucket.idbHydrated = true;
    } finally {
      inFlightIdbHydrate.delete(userId);
    }
  })();

  inFlightIdbHydrate.set(userId, run);
  await run;
}

function getOrInitBucket(userId: string): UserFoldersBucket {
  const existing = buckets.get(userId);
  if (existing) return existing;

  const meta = loadFromStorage<{
    foldersFetchedAt?: number;
    deletedFetchedAt?: number;
    remoteMergedOnce?: boolean;
  }>(getMetaKey(userId), {});

  const rawFolders = loadFromStorage<unknown[]>(getFoldersKey(userId), []);
  const rawQuestions = loadFromStorage<unknown[]>(getFolderQuestionsKey(userId), []);
  const rawDeleted = loadFromStorage<LocalDeletedSignature[]>(getDeletedKey(userId), []);
  const rawDeletedFolderIds = loadFromStorage<string[]>(getDeletedFoldersKey(userId), []);

  const bucket: UserFoldersBucket = {
    userId,
    folders: normalizeFoldersList(rawFolders, userId),
    folderQuestions: normalizeQuestionsList(rawQuestions, userId),
    deletedSignatures: Array.isArray(rawDeleted) ? rawDeleted : [],
    deletedFolderIds: Array.isArray(rawDeletedFolderIds) ? rawDeletedFolderIds.map(String) : [],
    foldersFetchedAt: Number(meta.foldersFetchedAt) || 0,
    deletedFetchedAt: Number(meta.deletedFetchedAt) || 0,
    remoteMergedOnce: Boolean(meta.remoteMergedOnce),
    foldersSyncedThisSession: false,
    deletedSyncedThisSession: false,
    idbHydrated: false,
  };
  buckets.set(userId, bucket);

  // Hydrate asynchronously from IndexedDB so large/post-logout permanent data restores immediately
  void hydrateBucketFromIndexedDb(userId);

  return bucket;
}

export function subscribeStudentFolders(userId: string, listener: () => void): () => void {
  if (!userId) return () => {};
  let set = listeners.get(userId);
  if (!set) {
    set = new Set();
    listeners.set(userId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

export function getStudentFoldersSnapshot(userId?: string): {
  folders: FolderItem[];
  folderQuestions: FolderQuestionItem[];
  deletedSignatures: LocalDeletedSignature[];
  hasLoadedOnce: boolean;
} {
  if (!userId) {
    return { folders: [], folderQuestions: [], deletedSignatures: [], hasLoadedOnce: false };
  }
  const bucket = getOrInitBucket(userId);
  return {
    folders: bucket.folders,
    folderQuestions: bucket.folderQuestions,
    deletedSignatures: bucket.deletedSignatures,
    // Always ready immediately from local persistent storage (IndexedDB + localStorage)
    hasLoadedOnce:
      bucket.idbHydrated ||
      bucket.foldersSyncedThisSession ||
      bucket.foldersFetchedAt > 0 ||
      bucket.folders.length > 0 ||
      bucket.folderQuestions.length > 0,
  };
}

/**
 * Loads student's folders from permanent local storage (IndexedDB + localStorage) FIRST,
 * and safely attempts a one-time non-destructive merge of any legacy Firestore folders inside try/catch.
 * Never throws or triggers ErrorBoundary even if Firestore quota is exceeded or network is offline.
 */
export async function ensureStudentFoldersLoaded(
  userId: string,
  force = false
): Promise<{
  folders: FolderItem[];
  folderQuestions: FolderQuestionItem[];
}> {
  if (!userId) return { folders: [], folderQuestions: [] };
  const bucket = getOrInitBucket(userId);

  // 1. Always hydrate permanent IndexedDB record first (0 Firestore reads)
  await hydrateBucketFromIndexedDb(userId);

  // 2. If already merged with legacy Firestore or offline/quota-exceeded, serve 100% locally (0 Firestore reads)
  if (!force && (bucket.remoteMergedOnce || bucket.foldersSyncedThisSession || isQuotaExceededActive())) {
    bucket.foldersSyncedThisSession = true;
    return { folders: bucket.folders, folderQuestions: bucket.folderQuestions };
  }

  const pending = inFlightFoldersSync.get(userId);
  if (pending && !force) {
    await pending;
    return { folders: bucket.folders, folderQuestions: bucket.folderQuestions };
  }

  const run = (async () => {
    try {
      if (isQuotaExceededActive()) {
        bucket.foldersSyncedThisSession = true;
        return;
      }

      const fetchPromise = Promise.all([
        getDocs(query(collection(db, 'folders'), where('userId', '==', userId))),
        getDocs(query(collection(db, 'folder_questions'), where('userId', '==', userId))),
      ]);

      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), REMOTE_MERGE_TIMEOUT_MS)
      );

      const result = await Promise.race([fetchPromise, timeoutPromise]);
      if (!result) {
        // Timed out — open local folders immediately without blocking or showing errors
        bucket.foldersSyncedThisSession = true;
        emit(userId);
        return;
      }

      const [foldersSnap, fqSnap] = result;

      const remoteFolders: FolderItem[] = [];
      foldersSnap.forEach((d) => {
        const item = normalizeFolderItem({ id: d.id, ...d.data() }, userId);
        if (item) remoteFolders.push(item);
      });

      const remoteQuestions: FolderQuestionItem[] = [];
      fqSnap.forEach((d) => {
        const item = normalizeFolderQuestionItem({ id: d.id, ...d.data() }, userId);
        if (item) remoteQuestions.push(item);
      });

      mergeBucketsNonDestructive(bucket, remoteFolders, remoteQuestions);
      bucket.foldersFetchedAt = Date.now();
      bucket.remoteMergedOnce = true;
      bucket.foldersSyncedThisSession = true;

      persistBucketAll(bucket);
      emit(userId);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'folders');
        } catch {}
      } else {
        console.warn('Firestore folders unavailable; serving permanent local folders safely:', err);
      }
      bucket.foldersSyncedThisSession = true;
      emit(userId);
    } finally {
      inFlightFoldersSync.delete(userId);
    }
  })();

  inFlightFoldersSync.set(userId, run);
  await run;
  return { folders: bucket.folders, folderQuestions: bucket.folderQuestions };
}

export async function ensureDeletedQuestionsLoaded(
  userId: string,
  _force = false
): Promise<LocalDeletedSignature[]> {
  if (!userId) return [];
  const bucket = getOrInitBucket(userId);
  await hydrateBucketFromIndexedDb(userId);
  return bucket.deletedSignatures;
}

export function generateLocalFolderId(prefix = 'local_folder'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function createLocalFolder(
  userId: string,
  params: {
    courseId?: string;
    title: string;
    color?: string;
    isDefaultMistakesFolder?: boolean;
  }
): FolderItem {
  const bucket = getOrInitBucket(userId);
  const courseId = params.courseId || 'course_default_1';
  const isMistakes = Boolean(
    params.isDefaultMistakesFolder ||
      isDefaultMistakesFolderItem({ title: params.title, isDefaultMistakesFolder: params.isDefaultMistakesFolder })
  );

  // If requesting default mistakes folder and one already exists for this course, return it
  if (isMistakes) {
    const existing = bucket.folders.find(
      (f) => (f.courseId || 'course_default_1') === courseId && isDefaultMistakesFolderItem(f)
    );
    if (existing) {
      return existing;
    }
  }

  const trimmedColor = typeof params.color === 'string' ? params.color.trim() : '';

  const newFolder: FolderItem = {
    id: generateLocalFolderId(isMistakes ? 'local_mistakes' : 'local_folder'),
    userId,
    courseId,
    title: isMistakes ? 'مجلد الأخطاء' : params.title.trim() || 'مجلد خاص',
    ...(trimmedColor ? { color: trimmedColor } : {}),
    isDefaultMistakesFolder: isMistakes,
    createdAt: new Date().toISOString(),
  };

  addLocalFolder(userId, newFolder);
  return newFolder;
}

export function addLocalFolder(userId: string, folder: FolderItem): void {
  if (!userId || !folder?.id) return;
  const normalized = normalizeFolderItem(folder, userId);
  if (!normalized) return;

  const bucket = getOrInitBucket(userId);
  bucket.deletedFolderIds = bucket.deletedFolderIds.filter((id) => id !== normalized.id);
  if (!bucket.folders.some((f) => f.id === normalized.id)) {
    bucket.folders = [...bucket.folders, normalized];
  } else {
    bucket.folders = bucket.folders.map((f) => (f.id === normalized.id ? normalized : f));
  }
  bucket.foldersSyncedThisSession = true;
  persistBucketAll(bucket);
  emit(userId);
}

export function updateLocalFolder(
  userId: string,
  folderId: string,
  patch: Partial<Pick<FolderItem, 'title' | 'courseId' | 'color'>>
): void {
  if (!userId || !folderId) return;
  const bucket = getOrInitBucket(userId);
  let updated = false;
  bucket.folders = bucket.folders.map((f) => {
    if (f.id !== folderId) return f;
    updated = true;
    return {
      ...f,
      ...(typeof patch.title === 'string' && patch.title.trim()
        ? { title: patch.title.trim() }
        : {}),
      ...(typeof patch.courseId === 'string' && patch.courseId
        ? { courseId: patch.courseId }
        : {}),
      ...(typeof patch.color === 'string'
        ? patch.color.trim()
          ? { color: patch.color.trim() }
          : { color: undefined }
        : {}),
    };
  });
  if (updated) {
    persistBucketAll(bucket);
    emit(userId);
  }
}

export function removeLocalFolder(userId: string, folderId: string): void {
  if (!userId || !folderId) return;
  const bucket = getOrInitBucket(userId);
  const removedQuestions = bucket.folderQuestions.filter((q) => q.folderId === folderId);

  if (!bucket.deletedFolderIds.includes(folderId)) {
    bucket.deletedFolderIds = [...bucket.deletedFolderIds, folderId];
  }
  removedQuestions.forEach((q) => {
    const entry: LocalDeletedSignature = {
      courseId: String(q.courseId || 'course_default_1'),
      folderId: String(q.folderId || ''),
      originalQuestionId: String(q.originalQuestionId || q.id || ''),
      alternateOriginalQuestionId: q.id,
      questionText: String(q.questionText || '').trim(),
      imageUrl: String(q.imageUrl || '').trim(),
    };
    if (!isSignatureMatched(bucket.deletedSignatures, q)) {
      bucket.deletedSignatures = [...bucket.deletedSignatures, entry];
    }
  });

  bucket.folders = bucket.folders.filter((f) => f.id !== folderId);
  bucket.folderQuestions = bucket.folderQuestions.filter((q) => q.folderId !== folderId);
  persistBucketAll(bucket);
  emit(userId);
}

export function addLocalFolderQuestion(userId: string, item: FolderQuestionItem): void {
  if (!userId || !item?.id) return;
  const normalized = normalizeFolderQuestionItem(item, userId);
  if (!normalized) return;

  const bucket = getOrInitBucket(userId);
  const incomingKey = getQuestionContentKey(normalized);

  // Clear deleted signature if the student explicitly re-adds the question or makes a new mistake
  bucket.deletedSignatures = bucket.deletedSignatures.filter(
    (s) =>
      !(
        s.folderId === normalized.folderId &&
        ((normalized.originalQuestionId && s.originalQuestionId === normalized.originalQuestionId) ||
          (normalized.questionText &&
            s.questionText === normalized.questionText.trim() &&
            (s.imageUrl || '') === (normalized.imageUrl || '').trim()))
      )
  );

  const alreadyExists = bucket.folderQuestions.some(
    (q) => q.id === normalized.id || getQuestionContentKey(q) === incomingKey
  );
  if (!alreadyExists) {
    bucket.folderQuestions = [normalized, ...bucket.folderQuestions];
    persistBucketAll(bucket);
    emit(userId);
  }
}

export function removeLocalFolderQuestions(userId: string, questionIds: string[]): void {
  if (!userId || !questionIds.length) return;
  const idSet = new Set(questionIds);
  const bucket = getOrInitBucket(userId);
  const targets = bucket.folderQuestions.filter((q) => idSet.has(q.id));

  targets.forEach((q) => {
    const entry: LocalDeletedSignature = {
      courseId: String(q.courseId || 'course_default_1'),
      folderId: String(q.folderId || ''),
      originalQuestionId: String(q.originalQuestionId || q.id || ''),
      alternateOriginalQuestionId: q.id,
      questionText: String(q.questionText || '').trim(),
      imageUrl: String(q.imageUrl || '').trim(),
    };
    if (!isSignatureMatched(bucket.deletedSignatures, q)) {
      bucket.deletedSignatures = [...bucket.deletedSignatures, entry];
    }
  });

  bucket.folderQuestions = bucket.folderQuestions.filter((q) => !idSet.has(q.id));
  persistBucketAll(bucket);
  emit(userId);
}

export function removeLocalFolderQuestionsByFolder(userId: string, folderId: string): void {
  if (!userId || !folderId) return;
  const bucket = getOrInitBucket(userId);
  const targets = bucket.folderQuestions.filter((q) => q.folderId === folderId);

  targets.forEach((q) => {
    const entry: LocalDeletedSignature = {
      courseId: String(q.courseId || 'course_default_1'),
      folderId: String(q.folderId || ''),
      originalQuestionId: String(q.originalQuestionId || q.id || ''),
      alternateOriginalQuestionId: q.id,
      questionText: String(q.questionText || '').trim(),
      imageUrl: String(q.imageUrl || '').trim(),
    };
    if (!isSignatureMatched(bucket.deletedSignatures, q)) {
      bucket.deletedSignatures = [...bucket.deletedSignatures, entry];
    }
  });

  bucket.folderQuestions = bucket.folderQuestions.filter((q) => q.folderId !== folderId);
  persistBucketAll(bucket);
  emit(userId);
}

export function addLocalDeletedSignature(userId: string, entry: LocalDeletedSignature): void {
  if (!userId) return;
  const bucket = getOrInitBucket(userId);
  const exists = bucket.deletedSignatures.some(
    (e) =>
      e.courseId === entry.courseId &&
      e.folderId === entry.folderId &&
      ((entry.originalQuestionId && e.originalQuestionId === entry.originalQuestionId) ||
        (entry.questionText &&
          e.questionText === entry.questionText &&
          e.imageUrl === entry.imageUrl))
  );
  if (!exists) {
    bucket.deletedSignatures = [...bucket.deletedSignatures, entry];
    persistBucketAll(bucket);
  }
}

export function clearStudentFoldersMemoryCache(): void {
  buckets.clear();
  inFlightIdbHydrate.clear();
  inFlightFoldersSync.clear();
}

export async function purgeStudentFoldersCompletely(userId: string): Promise<void> {
  if (!userId) return;
  buckets.delete(userId);
  inFlightIdbHydrate.delete(userId);
  inFlightFoldersSync.delete(userId);

  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(getFoldersKey(userId));
      localStorage.removeItem(getFolderQuestionsKey(userId));
      localStorage.removeItem(getDeletedKey(userId));
      localStorage.removeItem(getDeletedFoldersKey(userId));
      localStorage.removeItem(getMetaKey(userId));
    } catch {}
  }

  try {
    const database = await openFoldersDatabase();
    if (database) {
      await new Promise<void>((resolve) => {
        try {
          const tx = database.transaction(IDB_STORE, 'readwrite');
          const store = tx.objectStore(IDB_STORE);
          store.delete(userId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } catch {}

  emit(userId);
}
