import { arrayRemove, arrayUnion, doc, setDoc, writeBatch } from 'firebase/firestore';
import {
  db,
  isQuotaExceededActive,
  OperationType,
  runResilientFirestoreWrite,
} from '../firebase';

const PENDING_SYNC_STORAGE_KEY = 'raad_pending_firestore_sync_v1';

export interface PendingUserPatchEntry {
  userId: string;
  fields: Record<string, unknown>;
  enrolledCourseIds?: string[];
  watchedAdd?: string[];
  watchedRemove?: string[];
  updatedAt: number;
}

export interface PendingExamAttemptEntry {
  attemptId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

interface PendingSyncStore {
  userPatches: Record<string, PendingUserPatchEntry>;
  examAttempts: Record<string, PendingExamAttemptEntry>;
}

const syncListeners = new Set<(count: number) => void>();
let flushInFlight: Promise<void> | null = null;
let autoSyncAttached = false;

function readSyncStore(): PendingSyncStore {
  if (typeof window === 'undefined') {
    return { userPatches: {}, examAttempts: {} };
  }
  try {
    const raw = localStorage.getItem(PENDING_SYNC_STORAGE_KEY);
    if (!raw) return { userPatches: {}, examAttempts: {} };
    const parsed = JSON.parse(raw) as Partial<PendingSyncStore>;
    return {
      userPatches: parsed?.userPatches && typeof parsed.userPatches === 'object' ? parsed.userPatches : {},
      examAttempts: parsed?.examAttempts && typeof parsed.examAttempts === 'object' ? parsed.examAttempts : {},
    };
  } catch {
    return { userPatches: {}, examAttempts: {} };
  }
}

function emitSyncCount(store: PendingSyncStore): void {
  const count =
    Object.keys(store.userPatches).length + Object.keys(store.examAttempts).length;
  syncListeners.forEach((fn) => {
    try {
      fn(count);
    } catch {}
  });
}

function writeSyncStore(store: PendingSyncStore): void {
  if (typeof window === 'undefined') return;
  try {
    const isEmpty =
      Object.keys(store.userPatches).length === 0 &&
      Object.keys(store.examAttempts).length === 0;
    if (isEmpty) {
      localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {}
  emitSyncCount(store);
}

export function getPendingSyncCount(): number {
  const store = readSyncStore();
  return Object.keys(store.userPatches).length + Object.keys(store.examAttempts).length;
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

  (params.watchedAdd || []).forEach((id) => {
    watchedRemoveSet.delete(id);
    watchedAddSet.add(id);
  });
  (params.watchedRemove || []).forEach((id) => {
    watchedAddSet.delete(id);
    watchedRemoveSet.add(id);
  });

  store.userPatches[uid] = {
    userId: uid,
    fields: nextFields,
    ...(enrollSet.size > 0 ? { enrolledCourseIds: Array.from(enrollSet) } : {}),
    ...(watchedAddSet.size > 0 ? { watchedAdd: Array.from(watchedAddSet) } : {}),
    ...(watchedRemoveSet.size > 0 ? { watchedRemove: Array.from(watchedRemoveSet) } : {}),
    updatedAt: Date.now(),
  };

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

export async function flushPendingFirestoreSync(): Promise<{ flushed: number }> {
  if (typeof window === 'undefined') return { flushed: 0 };
  if (isQuotaExceededActive()) return { flushed: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { flushed: 0 };

  if (flushInFlight) {
    await flushInFlight;
    return { flushed: 0 };
  }

  let totalFlushed = 0;

  flushInFlight = (async () => {
    const store = readSyncStore();
    const attemptKeys = Object.keys(store.examAttempts);
    const userKeys = Object.keys(store.userPatches);
    if (attemptKeys.length === 0 && userKeys.length === 0) return;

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

    writeSyncStore(store);
  })().finally(() => {
    flushInFlight = null;
  });

  await flushInFlight;
  return { flushed: totalFlushed };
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
