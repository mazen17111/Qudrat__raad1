import { arrayRemove, arrayUnion, deleteDoc, doc, setDoc, writeBatch } from 'firebase/firestore';
import {
  db,
  formatFirestoreSyncError,
  isQuotaExceededActive,
  OperationType,
  prepareFirestoreRetryProbe,
  runResilientFirestoreWrite,
} from '../firebase';
import { PlatformNotification } from '../types';
import { markNotificationsSynced, mergePlatformNotifications } from './notificationsCache';

const PENDING_SYNC_STORAGE_KEY = 'raad_pending_firestore_sync_v1';

export type CatalogCollectionName =
  | 'courses'
  | 'sections'
  | 'resources'
  | 'content_items'
  | 'exam_image_packs';

export interface PendingUserPatchEntry {
  userId: string;
  fields: Record<string, unknown>;
  enrolledCourseIds?: string[];
  watchedAdd?: string[];
  watchedRemove?: string[];
  watchedStates?: Record<string, boolean>;
  updatedAt: number;
}

export interface PendingExamAttemptEntry {
  attemptId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface PendingCatalogDocEntry {
  collection: CatalogCollectionName;
  docId: string;
  payload: Record<string, unknown>;
  merge: boolean;
  updatedAt: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  lastErrorUserMessage?: string;
  attempts?: number;
}

export interface SyncFailureSummary {
  key: string;
  collection: string;
  docId: string;
  code: string;
  rawMessage: string;
  userMessage: string;
  at: number;
}

export interface FlushSyncResult {
  flushed: number;
  failed: number;
  errors: SyncFailureSummary[];
}

export interface PendingCatalogDeleteEntry {
  collection: CatalogCollectionName;
  docId: string;
  deletedAt: number;
}

export interface PendingNotificationsEntry {
  notifications: PlatformNotification[];
  deletedIds: string[];
  updatedAt: number;
  updatedAtIso: string;
}

interface PendingUserDeleteEntry {
  userId: string;
  deletedAt: number;
}

interface PendingSyncStore {
  userPatches: Record<string, PendingUserPatchEntry>;
  userDeletes?: Record<string, PendingUserDeleteEntry>;
  examAttempts: Record<string, PendingExamAttemptEntry>;
  catalogDocs: Record<string, PendingCatalogDocEntry>;
  catalogDeletes: Record<string, PendingCatalogDeleteEntry>;
  pendingCatalogVersion?: number;
  pendingNotifications?: PendingNotificationsEntry;
  pendingSettingsPatch?: Record<string, unknown>;
}

const syncListeners = new Set<(count: number) => void>();
let flushInFlight: Promise<FlushSyncResult> | null = null;
let lastSyncFailureMemory: SyncFailureSummary | null = null;
let autoSyncAttached = false;

function estimateDocBytes(obj: unknown): number {
  try {
    const json = JSON.stringify(obj);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).length;
    }
    return json.length * 2;
  } catch {
    return 0;
  }
}

function readSyncStore(): PendingSyncStore {
  if (typeof window === 'undefined') {
    return { userPatches: {}, examAttempts: {}, catalogDocs: {}, catalogDeletes: {} };
  }
  try {
    const raw = localStorage.getItem(PENDING_SYNC_STORAGE_KEY);
    if (!raw) return { userPatches: {}, examAttempts: {}, catalogDocs: {}, catalogDeletes: {} };
    const parsed = JSON.parse(raw) as Partial<PendingSyncStore>;
    return {
      userPatches: parsed?.userPatches && typeof parsed.userPatches === 'object' ? parsed.userPatches : {},
      userDeletes: parsed?.userDeletes && typeof parsed.userDeletes === 'object' ? parsed.userDeletes : {},
      examAttempts: parsed?.examAttempts && typeof parsed.examAttempts === 'object' ? parsed.examAttempts : {},
      catalogDocs: parsed?.catalogDocs && typeof parsed.catalogDocs === 'object' ? parsed.catalogDocs : {},
      catalogDeletes: parsed?.catalogDeletes && typeof parsed.catalogDeletes === 'object' ? parsed.catalogDeletes : {},
      ...(typeof parsed?.pendingCatalogVersion === 'number'
        ? { pendingCatalogVersion: parsed.pendingCatalogVersion }
        : {}),
      ...(parsed?.pendingNotifications && typeof parsed.pendingNotifications === 'object'
        ? { pendingNotifications: parsed.pendingNotifications }
        : {}),
      ...(parsed?.pendingSettingsPatch && typeof parsed.pendingSettingsPatch === 'object'
        ? { pendingSettingsPatch: parsed.pendingSettingsPatch }
        : {}),
    };
  } catch {
    return { userPatches: {}, userDeletes: {}, examAttempts: {}, catalogDocs: {}, catalogDeletes: {} };
  }
}

function countPendingOps(store: PendingSyncStore): number {
  return (
    Object.keys(store.userPatches).length +
    Object.keys(store.userDeletes || {}).length +
    Object.keys(store.examAttempts).length +
    Object.keys(store.catalogDocs).length +
    Object.keys(store.catalogDeletes).length +
    (store.pendingCatalogVersion ? 1 : 0) +
    (store.pendingNotifications ? 1 : 0) +
    (store.pendingSettingsPatch && Object.keys(store.pendingSettingsPatch).length > 0 ? 1 : 0)
  );
}

function emitSyncCount(store: PendingSyncStore): void {
  const count = countPendingOps(store);
  syncListeners.forEach((fn) => {
    try {
      fn(count);
    } catch {}
  });
}

function writeSyncStore(store: PendingSyncStore): void {
  if (typeof window === 'undefined') return;
  try {
    const isEmpty = countPendingOps(store) === 0;
    if (isEmpty) {
      localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // If localStorage space is tight, keep user patches & exam attempts safe by shedding ONLY non-question heavy file/video fields
    // NEVER replace question images with browser-local fbpack://local_ references inside queued Firestore payloads
    try {
      const compactDocs: Record<string, PendingCatalogDocEntry> = {};
      for (const [k, entry] of Object.entries(store.catalogDocs)) {
        const clone: Record<string, unknown> = { ...entry.payload };
        if (entry.collection === 'exam_image_packs' && Array.isArray(clone.images)) {
          delete clone.images;
          clone.idbBacked = true;
        }
        if (typeof clone.fileData === 'string' && clone.fileData.length > 80_000) {
          delete clone.fileData;
        }
        if (typeof clone.url === 'string' && clone.url.startsWith('data:') && clone.url.length > 60_000) {
          clone.url = '';
        }
        compactDocs[k] = { ...entry, payload: clone };
      }
      localStorage.setItem(
        PENDING_SYNC_STORAGE_KEY,
        JSON.stringify({ ...store, catalogDocs: compactDocs })
      );
    } catch {}
  }
  emitSyncCount(store);
}

export function getPendingSyncCount(): number {
  return countPendingOps(readSyncStore());
}

export function subscribePendingSyncCount(listener: (count: number) => void): () => void {
  syncListeners.add(listener);
  listener(getPendingSyncCount());
  return () => {
    syncListeners.delete(listener);
  };
}

export function queuePendingUserPatch(params: {
  userId: string;
  fields?: Record<string, unknown>;
  enrolledCourseIds?: string[];
  watchedAdd?: string[];
  watchedRemove?: string[];
  watchedStates?: Record<string, boolean>;
}): void {
  const uid = String(params.userId || '').trim();
  if (!uid || uid.startsWith('tg_')) return;

  const store = readSyncStore();
  const existing: PendingUserPatchEntry = store.userPatches[uid] || {
    userId: uid,
    fields: {},
    updatedAt: Date.now(),
  };

  const nextFields: Record<string, unknown> = {
    ...(existing.fields || {}),
    ...(params.fields || {}),
  };

  const enrollSet = new Set<string>([
    ...(existing.enrolledCourseIds || []),
    ...(params.enrolledCourseIds || []),
  ]);

  const watchedAddSet = new Set<string>(existing.watchedAdd || []);
  const watchedRemoveSet = new Set<string>(existing.watchedRemove || []);
  const nextWatchedStates: Record<string, boolean> = {
    ...(existing.watchedStates || {}),
    ...(params.watchedStates || {}),
  };

  (params.watchedAdd || []).forEach((id) => {
    watchedRemoveSet.delete(id);
    watchedAddSet.add(id);
    nextWatchedStates[id] = true;
  });
  (params.watchedRemove || []).forEach((id) => {
    watchedAddSet.delete(id);
    watchedRemoveSet.add(id);
    nextWatchedStates[id] = false;
  });

  store.userPatches[uid] = {
    userId: uid,
    fields: nextFields,
    ...(enrollSet.size > 0 ? { enrolledCourseIds: Array.from(enrollSet) } : {}),
    ...(watchedAddSet.size > 0 ? { watchedAdd: Array.from(watchedAddSet) } : {}),
    ...(watchedRemoveSet.size > 0 ? { watchedRemove: Array.from(watchedRemoveSet) } : {}),
    ...(Object.keys(nextWatchedStates).length > 0 ? { watchedStates: nextWatchedStates } : {}),
    updatedAt: Date.now(),
  };

  if (store.userDeletes && store.userDeletes[uid]) {
    delete store.userDeletes[uid];
  }

  writeSyncStore(store);
}

export function clearPendingUserWatchedPatch(userId: string): void {
  const uid = String(userId || '').trim();
  if (!uid || typeof window === 'undefined') return;
  const store = readSyncStore();
  const entry = store.userPatches[uid];
  if (!entry) return;
  delete entry.watchedAdd;
  delete entry.watchedRemove;
  delete entry.watchedStates;
  const hasOtherFields =
    Object.keys(entry.fields || {}).length > 0 ||
    (entry.enrolledCourseIds?.length || 0) > 0;
  if (!hasOtherFields) {
    delete store.userPatches[uid];
  }
  writeSyncStore(store);
}

export function queuePendingUserDelete(userId: string): void {
  const uid = String(userId || '').trim();
  if (!uid || uid.startsWith('tg_') || typeof window === 'undefined') return;
  const store = readSyncStore();
  delete store.userPatches[uid];
  store.userDeletes = store.userDeletes || {};
  store.userDeletes[uid] = { userId: uid, deletedAt: Date.now() };
  writeSyncStore(store);
}

export function clearPendingUserEnrollments(userId: string): void {
  const uid = String(userId || '').trim();
  if (!uid || typeof window === 'undefined') return;
  const store = readSyncStore();
  const entry = store.userPatches[uid];
  if (!entry || !entry.enrolledCourseIds) return;
  delete entry.enrolledCourseIds;
  const hasOtherFields =
    Object.keys(entry.fields || {}).length > 0 ||
    (entry.watchedAdd?.length || 0) > 0 ||
    (entry.watchedRemove?.length || 0) > 0 ||
    Object.keys(entry.watchedStates || {}).length > 0;
  if (!hasOtherFields) {
    delete store.userPatches[uid];
  }
  writeSyncStore(store);
}

export function queuePendingExamAttempt(attemptId: string, payload: Record<string, unknown>): void {
  const cleanId = String(attemptId || '').trim();
  if (!cleanId) return;
  const store = readSyncStore();
  store.examAttempts[cleanId] = {
    attemptId: cleanId,
    payload,
    createdAt: Date.now(),
  };
  writeSyncStore(store);
}

export function purgeExamAndImagePackQueue(): void {
  if (typeof window === 'undefined') return;
  const store = readSyncStore();
  let changed = false;

  Object.keys(store.catalogDocs).forEach((key) => {
    const entry = store.catalogDocs[key];
    if (
      key.startsWith('exam_image_packs/') ||
      (entry?.collection === 'content_items' && (entry.payload as any)?.type === 'exam')
    ) {
      delete store.catalogDocs[key];
      changed = true;
    }
  });

  if (Object.keys(store.examAttempts).length > 0) {
    store.examAttempts = {};
    changed = true;
  }

  if (changed) {
    writeSyncStore(store);
  }
}

export function purgePendingSyncForUser(candidateIds: Array<string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  const cleanSet = new Set(
    candidateIds.map((id) => String(id || '').trim()).filter(Boolean)
  );
  if (cleanSet.size === 0) return;

  const store = readSyncStore();
  let changed = false;

  cleanSet.forEach((uid) => {
    if (store.userPatches[uid]) {
      delete store.userPatches[uid];
      changed = true;
    }
  });

  Object.keys(store.examAttempts).forEach((k) => {
    const uid = String(store.examAttempts[k]?.payload?.userId || '').trim();
    if (uid && cleanSet.has(uid)) {
      delete store.examAttempts[k];
      changed = true;
    }
  });

  if (changed) {
    writeSyncStore(store);
  }
}

export function queuePendingCatalogDoc(
  collectionName: CatalogCollectionName,
  docId: string,
  payload: object,
  merge = true
): void {
  const cleanId = String(docId || '').trim();
  if (!cleanId) return;
  const store = readSyncStore();
  const key = `${collectionName}/${cleanId}`;
  delete store.catalogDeletes[key];
  const existing = store.catalogDocs[key]?.payload || {};
  const normalizedPayload = { ...(payload as Record<string, unknown>) };
  if (collectionName === 'exam_image_packs') {
    delete normalizedPayload.images;
    normalizedPayload.idbBacked = true;
  }
  store.catalogDocs[key] = {
    collection: collectionName,
    docId: cleanId,
    payload: merge ? { ...existing, ...normalizedPayload } : normalizedPayload,
    merge,
    updatedAt: Date.now(),
  };
  writeSyncStore(store);
}

export function removeQueuedCatalogDoc(
  collectionName: CatalogCollectionName,
  docId: string
): void {
  if (typeof window === 'undefined') return;
  const cleanId = String(docId || '').trim();
  if (!cleanId) return;
  const key = `${collectionName}/${cleanId}`;
  const store = readSyncStore();
  if (!store.catalogDocs[key]) return;
  delete store.catalogDocs[key];
  writeSyncStore(store);
}

export function queuePendingCatalogDelete(
  collectionName: CatalogCollectionName,
  docId: string
): void {
  const cleanId = String(docId || '').trim();
  if (!cleanId) return;
  const store = readSyncStore();
  const key = `${collectionName}/${cleanId}`;
  delete store.catalogDocs[key];
  store.catalogDeletes[key] = {
    collection: collectionName,
    docId: cleanId,
    deletedAt: Date.now(),
  };
  writeSyncStore(store);
}

export function queueCatalogVersionBump(version: number): void {
  if (!version || typeof window === 'undefined') return;
  const store = readSyncStore();
  store.pendingCatalogVersion = Math.max(store.pendingCatalogVersion || 0, version);
  writeSyncStore(store);
}

export function getPendingCatalogState(): {
  docs: PendingCatalogDocEntry[];
  deletes: PendingCatalogDeleteEntry[];
} {
  const store = readSyncStore();
  return {
    docs: Object.values(store.catalogDocs),
    deletes: Object.values(store.catalogDeletes),
  };
}

export function getPendingCatalogDocIds(collectionName?: CatalogCollectionName): string[] {
  const store = readSyncStore();
  return Object.values(store.catalogDocs)
    .filter((entry) => !collectionName || entry.collection === collectionName)
    .map((entry) => entry.docId);
}

export function isCatalogDocPending(
  collectionName: CatalogCollectionName,
  docId: string
): boolean {
  if (!docId || typeof window === 'undefined') return false;
  const store = readSyncStore();
  return Boolean(store.catalogDocs[`${collectionName}/${docId}`]);
}

export function getLastFirestoreSyncFailure(): SyncFailureSummary | null {
  if (lastSyncFailureMemory) return lastSyncFailureMemory;
  const store = readSyncStore();
  const errored = Object.values(store.catalogDocs)
    .filter((d) => Boolean(d.lastErrorUserMessage))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (!errored) return null;
  return {
    key: `${errored.collection}/${errored.docId}`,
    collection: errored.collection,
    docId: errored.docId,
    code: errored.lastErrorCode || 'unknown',
    rawMessage: errored.lastErrorMessage || '',
    userMessage: errored.lastErrorUserMessage || 'تعذر المزامنة مع السحابة.',
    at: errored.updatedAt || Date.now(),
  };
}

export function queuePendingNotificationsSync(params: {
  notifications: PlatformNotification[];
  deletedIds?: string[];
  updatedAt?: number;
  updatedAtIso?: string;
}): void {
  if (typeof window === 'undefined') return;
  const store = readSyncStore();
  const prev = store.pendingNotifications;
  const mergedDeleted = Array.from(
    new Set([...(prev?.deletedIds || []), ...(params.deletedIds || [])])
  ).slice(-300);
  store.pendingNotifications = {
    notifications: mergePlatformNotifications(
      [],
      params.notifications,
      mergedDeleted
    ),
    deletedIds: mergedDeleted,
    updatedAt: params.updatedAt || Date.now(),
    updatedAtIso: params.updatedAtIso || new Date().toISOString(),
  };
  writeSyncStore(store);
}

export function clearPendingNotificationsSync(): void {
  if (typeof window === 'undefined') return;
  const store = readSyncStore();
  if (!store.pendingNotifications) return;
  delete store.pendingNotifications;
  writeSyncStore(store);
}

export function getPendingNotificationsState(): PendingNotificationsEntry | null {
  return readSyncStore().pendingNotifications || null;
}

export function queuePendingSystemSettingsPatch(patch: Record<string, unknown>): void {
  if (typeof window === 'undefined' || !patch || typeof patch !== 'object') return;
  const store = readSyncStore();
  store.pendingSettingsPatch = {
    ...(store.pendingSettingsPatch || {}),
    ...patch,
  };
  writeSyncStore(store);
}

export function clearPendingSystemSettingsPatch(): void {
  if (typeof window === 'undefined') return;
  const store = readSyncStore();
  if (!store.pendingSettingsPatch) return;
  delete store.pendingSettingsPatch;
  writeSyncStore(store);
}

export function getPendingSystemSettingsPatch(): Record<string, unknown> | null {
  const patch = readSyncStore().pendingSettingsPatch;
  return patch && Object.keys(patch).length > 0 ? patch : null;
}

export async function flushPendingFirestoreSync(
  options: { forceRetry?: boolean } = {}
): Promise<FlushSyncResult> {
  if (typeof window === 'undefined') return { flushed: 0, failed: 0, errors: [] };
  if (options.forceRetry) {
    await prepareFirestoreRetryProbe();
  }
  if (isQuotaExceededActive()) {
    return {
      flushed: 0,
      failed: Object.keys(readSyncStore().catalogDocs).length,
      errors: [
        {
          key: 'quota',
          collection: 'system',
          docId: 'quota',
          code: 'resource-exhausted',
          rawMessage: 'Firestore daily quota exceeded',
          userMessage:
            'تم تجاوز حصة الكتابة/القراءة اليومية في Firestore. تم حفظ بياناتك محلياً ولن تُمسح.',
          at: Date.now(),
        },
      ],
    };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      flushed: 0,
      failed: Object.keys(readSyncStore().catalogDocs).length,
      errors: [
        {
          key: 'offline',
          collection: 'system',
          docId: 'offline',
          code: 'offline',
          rawMessage: 'Client is offline',
          userMessage: 'لا يوجد اتصال بالإنترنت حالياً. تم حفظ بياناتك محلياً بأمان.',
          at: Date.now(),
        },
      ],
    };
  }

  if (flushInFlight) {
    return flushInFlight;
  }

  let totalFlushed = 0;
  const collectedErrors: SyncFailureSummary[] = [];

  flushInFlight = (async (): Promise<FlushSyncResult> => {
    const store = readSyncStore();
    const attemptKeys = Object.keys(store.examAttempts);
    const userKeys = Object.keys(store.userPatches);
    const userDeleteKeys = Object.keys(store.userDeletes || {});
    const catalogDocKeys = Object.keys(store.catalogDocs);
    const catalogDeleteKeys = Object.keys(store.catalogDeletes);
    const pendingCatalogVersion = store.pendingCatalogVersion;
    const pendingNotifications = store.pendingNotifications;
    if (
      attemptKeys.length === 0 &&
      userKeys.length === 0 &&
      userDeleteKeys.length === 0 &&
      catalogDocKeys.length === 0 &&
      catalogDeleteKeys.length === 0 &&
      !pendingCatalogVersion &&
      !pendingNotifications &&
      !(store.pendingSettingsPatch && Object.keys(store.pendingSettingsPatch).length > 0)
    ) {
      return { flushed: 0, failed: 0, errors: [] };
    }

    // 0. Flush queued user deletions first so deleted accounts never linger
    for (const delUid of userDeleteKeys) {
      if (isQuotaExceededActive()) break;
      const res = await runResilientFirestoreWrite(
        () => deleteDoc(doc(db, 'users', delUid)),
        OperationType.DELETE,
        `users/${delUid}`,
        2500
      );
      if (res.synced && store.userDeletes) {
        delete store.userDeletes[delUid];
        totalFlushed += 1;
      }
    }

    // 1. Flush queued exam attempts in one batch where possible
    if (attemptKeys.length > 0 && !isQuotaExceededActive()) {
      const batch = writeBatch(db);
      attemptKeys.forEach((key) => {
        const entry = store.examAttempts[key];
        if (entry?.payload) {
          batch.set(doc(db, 'exam_attempts', entry.attemptId), entry.payload);
        }
      });
      const res = await runResilientFirestoreWrite(
        () => batch.commit(),
        OperationType.WRITE,
        'exam_attempts',
        2500
      );
      if (res.synced) {
        attemptKeys.forEach((k) => {
          delete store.examAttempts[k];
          totalFlushed += 1;
        });
      }
    }

    // 2. Flush merged per-user patches
    for (const uid of userKeys) {
      if (isQuotaExceededActive()) break;
      const entry = store.userPatches[uid];
      if (!entry) continue;

      const payload: Record<string, unknown> = { ...(entry.fields || {}) };
      if (entry.enrolledCourseIds && entry.enrolledCourseIds.length > 0) {
        payload.enrolledCourseIds = arrayUnion(...entry.enrolledCourseIds);
      }

      if (entry.watchedAdd && entry.watchedAdd.length > 0) {
        payload.watchedVideoIds = arrayUnion(...entry.watchedAdd);
      }

      if (entry.watchedStates && Object.keys(entry.watchedStates).length > 0) {
        payload.watchedVideoStates = entry.watchedStates;
      }

      if (Object.keys(payload).length > 0) {
        const res = await runResilientFirestoreWrite(
          () => setDoc(doc(db, 'users', uid), payload, { merge: true }),
          OperationType.UPDATE,
          `users/${uid}`,
          2000
        );
        if (!res.synced) continue;
      }

      if (entry.watchedRemove && entry.watchedRemove.length > 0 && !isQuotaExceededActive()) {
        const resRem = await runResilientFirestoreWrite(
          () =>
            setDoc(
              doc(db, 'users', uid),
              { watchedVideoIds: arrayRemove(...entry.watchedRemove!) },
              { merge: true }
            ),
          OperationType.UPDATE,
          `users/${uid}`,
          2000
        );
        if (!resRem.synced) continue;
      }

      delete store.userPatches[uid];
      totalFlushed += 1;
    }

    // 3. Flush queued catalog writes & deletes in compact byte-safe batches (exam_image_packs first)
    // Falls back to single-document writes if a batch fails so one rejected doc NEVER blocks other exams!
    const attemptedDocKeys = new Set<string>();
    while (!isQuotaExceededActive()) {
      const remDocKeys = Object.keys(store.catalogDocs)
        .filter((k) => !attemptedDocKeys.has(k))
        .sort((a, b) => {
          const aPack = a.startsWith('exam_image_packs/') ? 0 : 1;
          const bPack = b.startsWith('exam_image_packs/') ? 0 : 1;
          return aPack - bPack;
        });
      const remDeleteKeys = Object.keys(store.catalogDeletes);
      if (remDocKeys.length === 0 && remDeleteKeys.length === 0) break;

      const batch = writeBatch(db);
      const batchedDocItems: Array<{
        key: string;
        entry: PendingCatalogDocEntry;
        payload: Record<string, unknown>;
        bytes: number;
      }> = [];
      const batchedDeleteKeys: string[] = [];
      let opsCount = 0;
      let batchBytes = 0;
      const MAX_BATCH_OPS = 8;
      const MAX_BATCH_BYTES = 360_000;

      for (const k of remDocKeys) {
        if (opsCount >= MAX_BATCH_OPS) break;
        const entry = store.catalogDocs[k];
        if (!entry) continue;
        let payloadToWrite: Record<string, unknown> = { ...entry.payload };
        if (entry.collection === 'exam_image_packs') {
          const hasImages = Array.isArray(payloadToWrite.images) && payloadToWrite.images.length > 0;
          if (!hasImages) {
            try {
              const { getExamImagePackImagesFromIdb } = await import('./examImagePack');
              const idbImages = await getExamImagePackImagesFromIdb(entry.docId);
              if (idbImages && idbImages.length > 0) {
                payloadToWrite = {
                  id: entry.docId,
                  images: idbImages,
                  count: idbImages.length,
                  createdAt:
                    typeof payloadToWrite.createdAt === 'string' && payloadToWrite.createdAt
                      ? payloadToWrite.createdAt
                      : new Date().toISOString(),
                };
              } else {
                attemptedDocKeys.add(k);
                const msg =
                  'تعذر استرجاع صور الاختبار من تخزين المتصفح المحلي (IndexedDB) لحزمة الصور المعلقة.';
                entry.lastErrorCode = 'missing-local-pack';
                entry.lastErrorMessage = `Pack ${entry.docId} has no images in localStorage or IndexedDB`;
                entry.lastErrorUserMessage = msg;
                entry.attempts = (entry.attempts || 0) + 1;
                const failSummary: SyncFailureSummary = {
                  key: k,
                  collection: entry.collection,
                  docId: entry.docId,
                  code: 'missing-local-pack',
                  rawMessage: entry.lastErrorMessage,
                  userMessage: msg,
                  at: Date.now(),
                };
                collectedErrors.push(failSummary);
                lastSyncFailureMemory = failSummary;
                console.error('[FirestoreSyncQueue] Missing local image pack:', failSummary);
                continue;
              }
            } catch (idbErr) {
              attemptedDocKeys.add(k);
              console.error('[FirestoreSyncQueue] Failed to read pack from IndexedDB:', k, idbErr);
              continue;
            }
          } else {
            delete payloadToWrite.idbBacked;
          }
        }
        const entryBytes = estimateDocBytes(payloadToWrite) + 128;
        if (entryBytes > 980_000) {
          attemptedDocKeys.add(k);
          const msg = `حجم المستند (${Math.round(entryBytes / 1024)} KB) يتجاوز حد Firestore (1 ميجابايت). تم الاحتفاظ بالنسخة المحلية بأمان.`;
          entry.lastErrorCode = 'doc-too-large';
          entry.lastErrorMessage = `Document ${k} estimated ${entryBytes} bytes (> 980KB safe cap)`;
          entry.lastErrorUserMessage = msg;
          entry.attempts = (entry.attempts || 0) + 1;
          const failSummary: SyncFailureSummary = {
            key: k,
            collection: entry.collection,
            docId: entry.docId,
            code: 'doc-too-large',
            rawMessage: entry.lastErrorMessage,
            userMessage: msg,
            at: Date.now(),
          };
          collectedErrors.push(failSummary);
          lastSyncFailureMemory = failSummary;
          console.error('[FirestoreSyncQueue] Document exceeds Firestore 1MiB cap:', failSummary);
          continue;
        }
        if (opsCount > 0 && batchBytes + entryBytes > MAX_BATCH_BYTES) {
          break;
        }
        batch.set(doc(db, entry.collection, entry.docId), payloadToWrite, { merge: entry.merge });
        batchedDocItems.push({ key: k, entry, payload: payloadToWrite, bytes: entryBytes });
        opsCount += 1;
        batchBytes += entryBytes;
      }
      for (const k of remDeleteKeys) {
        if (opsCount >= MAX_BATCH_OPS) break;
        const entry = store.catalogDeletes[k];
        if (!entry) continue;
        batch.delete(doc(db, entry.collection, entry.docId));
        batchedDeleteKeys.push(k);
        opsCount += 1;
        batchBytes += 128;
      }

      if (opsCount === 0) break;

      const res = await runResilientFirestoreWrite(
        () => batch.commit(),
        OperationType.WRITE,
        'catalog_sync_queue',
        16000
      );
      if (res.synced) {
        batchedDocItems.forEach(({ key }) => {
          delete store.catalogDocs[key];
          totalFlushed += 1;
        });
        batchedDeleteKeys.forEach((k) => {
          delete store.catalogDeletes[k];
          totalFlushed += 1;
        });
        continue;
      }

      const formattedBatchErr = formatFirestoreSyncError(res);
      console.error('[FirestoreSyncQueue] Batch commit failed:', {
        code: formattedBatchErr.code,
        message: formattedBatchErr.rawMessage,
        batchDocs: batchedDocItems.map((b) => ({ key: b.key, kb: Math.round(b.bytes / 1024) })),
        batchDeletes: batchedDeleteKeys,
      });

      if (res.quotaExceeded || res.offline) {
        batchedDocItems.forEach(({ key, entry }) => {
          attemptedDocKeys.add(key);
          entry.lastErrorCode = formattedBatchErr.code;
          entry.lastErrorMessage = formattedBatchErr.rawMessage;
          entry.lastErrorUserMessage = formattedBatchErr.userMessage;
          entry.attempts = (entry.attempts || 0) + 1;
        });
        const failSummary: SyncFailureSummary = {
          key: batchedDocItems[0]?.key || 'catalog_sync_queue',
          collection: batchedDocItems[0]?.entry.collection || 'content_items',
          docId: batchedDocItems[0]?.entry.docId || '',
          code: formattedBatchErr.code,
          rawMessage: formattedBatchErr.rawMessage,
          userMessage: formattedBatchErr.userMessage,
          at: Date.now(),
        };
        collectedErrors.push(failSummary);
        lastSyncFailureMemory = failSummary;
        break;
      }

      // Fallback: try each document individually so one bad/oversized document NEVER blocks other exams!
      for (const item of batchedDocItems) {
        attemptedDocKeys.add(item.key);
        const singleRes = await runResilientFirestoreWrite(
          () => setDoc(doc(db, item.entry.collection, item.entry.docId), item.payload, { merge: item.entry.merge }),
          OperationType.WRITE,
          item.key,
          16000
        );
        if (singleRes.synced) {
          delete store.catalogDocs[item.key];
          totalFlushed += 1;
        } else {
          const singleErr = formatFirestoreSyncError(singleRes);
          item.entry.lastErrorCode = singleErr.code;
          item.entry.lastErrorMessage = singleErr.rawMessage;
          item.entry.lastErrorUserMessage = singleErr.userMessage;
          item.entry.attempts = (item.entry.attempts || 0) + 1;
          const failSummary: SyncFailureSummary = {
            key: item.key,
            collection: item.entry.collection,
            docId: item.entry.docId,
            code: singleErr.code,
            rawMessage: singleErr.rawMessage,
            userMessage: singleErr.userMessage,
            at: Date.now(),
          };
          collectedErrors.push(failSummary);
          lastSyncFailureMemory = failSummary;
          console.error('[FirestoreSyncQueue] Single doc retry failed:', {
            ...failSummary,
            kb: Math.round(item.bytes / 1024),
          });
          if (singleRes.quotaExceeded || singleRes.offline) {
            break;
          }
        }
      }
      if (!isQuotaExceededActive()) {
        for (const k of batchedDeleteKeys) {
          const delEntry = store.catalogDeletes[k];
          if (!delEntry) continue;
          const delRes = await runResilientFirestoreWrite(
            () => deleteDoc(doc(db, delEntry.collection, delEntry.docId)),
            OperationType.DELETE,
            k,
            10000
          );
          if (delRes.synced) {
            delete store.catalogDeletes[k];
            totalFlushed += 1;
          }
        }
      }
    }

    // 4. Flush pending catalogUpdatedAt version bump if all catalog mutations succeeded
    if (
      store.pendingCatalogVersion &&
      Object.keys(store.catalogDocs).length === 0 &&
      Object.keys(store.catalogDeletes).length === 0 &&
      !isQuotaExceededActive()
    ) {
      const verRes = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'system_settings', 'global'),
            { catalogUpdatedAt: store.pendingCatalogVersion },
            { merge: true }
          ),
        OperationType.WRITE,
        'system_settings/global',
        6000
      );
      if (verRes.synced) {
        delete store.pendingCatalogVersion;
        totalFlushed += 1;
      }
    }

    // 5. Flush pending admin notifications if any were sent/modified during quota exhaustion
    if (store.pendingNotifications && !isQuotaExceededActive()) {
      const pendingNotif = store.pendingNotifications;
      const notifRes = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'system_settings', 'global'),
            {
              notifications: pendingNotif.notifications,
              updatedAt: pendingNotif.updatedAtIso || new Date().toISOString(),
            },
            { merge: true }
          ),
        OperationType.WRITE,
        'system_settings/global',
        2000
      );
      if (notifRes.synced) {
        delete store.pendingNotifications;
        markNotificationsSynced();
        totalFlushed += 1;
      }
    }

    // 6. Flush pending system_settings/global patch (e.g. lock toggle/method saved while offline/quota backed off)
    if (
      store.pendingSettingsPatch &&
      Object.keys(store.pendingSettingsPatch).length > 0 &&
      !isQuotaExceededActive()
    ) {
      const patchToFlush = store.pendingSettingsPatch;
      const settingsRes = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'system_settings', 'global'), patchToFlush, { merge: true }),
        OperationType.WRITE,
        'system_settings/global',
        3000
      );
      if (settingsRes.synced) {
        delete store.pendingSettingsPatch;
        totalFlushed += 1;
      }
    }

    if (Object.keys(store.catalogDocs).length === 0 && collectedErrors.length === 0) {
      lastSyncFailureMemory = null;
    }

    writeSyncStore(store);
    return {
      flushed: totalFlushed,
      failed: Object.keys(store.catalogDocs).length,
      errors: collectedErrors,
    };
  })().finally(() => {
    flushInFlight = null;
  });

  return flushInFlight;
}

export function attachAutoFirestoreSync(): () => void {
  if (typeof window === 'undefined' || autoSyncAttached) return () => {};
  autoSyncAttached = true;

  const handleOnline = () => {
    if (getPendingSyncCount() > 0) {
      void flushPendingFirestoreSync();
    }
  };
  window.addEventListener('online', handleOnline);

  return () => {
    autoSyncAttached = false;
    window.removeEventListener('online', handleOnline);
  };
}
