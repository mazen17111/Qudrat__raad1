import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  db,
  isQuotaExceededActive,
  OperationType,
  runResilientFirestoreWrite,
} from '../firebase';
import { clearExamImageMemoryAndIdb } from './examImagePack';
import {
  getCachedCatalogSnapshot,
  saveCatalogToCache,
} from './firestoreCache';
import { purgeExamAndImagePackQueue } from './firestoreSyncQueue';

export const CURRENT_EXAM_PURGE_VERSION = 1;
const LOCAL_EXAM_PURGE_VERSION_KEY = 'raad_exams_purged_version_v1';

let inFlightGlobalPurge: Promise<boolean> | null = null;

function readLocalPurgedVersion(): number {
  if (typeof window === 'undefined') return 0;
  try {
    return Number(localStorage.getItem(LOCAL_EXAM_PURGE_VERSION_KEY) || '0') || 0;
  } catch {
    return 0;
  }
}

function writeLocalPurgedVersion(version: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_EXAM_PURGE_VERSION_KEY, String(version));
  } catch {}
}

/**
 * Strips ALL legacy/existing exams, old exam_image_packs local caches, and dangling exam attempts
 * from the browser once per purge version (0 Firestore reads/writes).
 */
export function stripAllExamsFromLocalStorageOnce(force = false): boolean {
  if (typeof window === 'undefined') return false;
  if (!force && readLocalPurgedVersion() >= CURRENT_EXAM_PURGE_VERSION) {
    return false;
  }

  try {
    const snap = getCachedCatalogSnapshot();
    const cleanedItems = snap.contentItems
      .filter((it) => it && it.type !== 'exam')
      .map((it) =>
        it.type === 'video' && Array.isArray(it.linkedExamIds) && it.linkedExamIds.length > 0
          ? { ...it, linkedExamIds: [] }
          : it
      );

    saveCatalogToCache(
      { contentItems: cleanedItems },
      { version: Date.now(), emit: true, markSynced: false, merge: false }
    );
  } catch {}

  try {
    purgeExamAndImagePackQueue();
  } catch {}

  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('raad_img_pack_v1_') ||
        k.startsWith('raad_exam_attempts_') ||
        k === 'raad_cached_admin_exam_attempts'
      ) {
        localStorage.removeItem(k);
      }
    }
  } catch {}

  try {
    sessionStorage.removeItem('raad_active_exam_session_v1');
    sessionStorage.removeItem('raad_pending_exam_start_v1');
  } catch {}

  void clearExamImageMemoryAndIdb();
  writeLocalPurgedVersion(CURRENT_EXAM_PURGE_VERSION);
  return true;
}

async function commitDeletesInChunks(refs: DocumentReference[]): Promise<void> {
  if (refs.length === 0) return;
  for (let i = 0; i < refs.length; i += 350) {
    const chunk = refs.slice(i, i + 350);
    await runResilientFirestoreWrite(
      async () => {
        const batch = writeBatch(db);
        chunk.forEach((ref) => batch.delete(ref));
        await batch.commit();
      },
      OperationType.DELETE,
      `purge_exams_batch_${i}`,
      14000
    );
  }
}

/**
 * Runs at most ONCE globally across Firestore (guarded by system_settings/global.examsPurgedVersion >= 1)
 * to wipe all old broken exams, old image packs, and stale attempts cleanly so the admin can re-upload from scratch.
 * Uses minimal Firestore reads/writes and NEVER triggers again once stamped.
 */
export async function executeOneTimePlatformExamPurge(options: {
  knownRemotePurgedVersion?: number;
} = {}): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const knownVer = Number(options.knownRemotePurgedVersion) || 0;
  if (knownVer >= CURRENT_EXAM_PURGE_VERSION) {
    return stripAllExamsFromLocalStorageOnce(false);
  }

  if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return false;
  }

  if (inFlightGlobalPurge) {
    return inFlightGlobalPurge;
  }

  inFlightGlobalPurge = (async () => {
    try {
      // Double-check authoritative system_settings/global once so we never run twice
      const settingsRef = doc(db, 'system_settings', 'global');
      const settingsSnap = await Promise.race([
        getDoc(settingsRef).catch(() => null),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
      ]);
      const serverPurgeVer = Number(settingsSnap?.data?.()?.examsPurgedVersion || 0) || 0;
      if (serverPurgeVer >= CURRENT_EXAM_PURGE_VERSION) {
        stripAllExamsFromLocalStorageOnce(false);
        return false;
      }

      // 1. Delete all existing type === 'exam' docs from content_items
      const [examsSnap, packsSnap, attemptsSnap, allItemsForLinksSnap] = await Promise.all([
        getDocs(query(collection(db, 'content_items'), where('type', '==', 'exam'))).catch(() => null),
        getDocs(collection(db, 'exam_image_packs')).catch(() => null),
        getDocs(collection(db, 'exam_attempts')).catch(() => null),
        getDocs(query(collection(db, 'content_items'), where('type', '==', 'video'))).catch(() => null),
      ]);

      const refsToDelete: DocumentReference[] = [];
      const deletedExamIds: string[] = [];
      examsSnap?.forEach((d) => {
        deletedExamIds.push(d.id);
        refsToDelete.push(doc(db, 'content_items', d.id));
      });
      packsSnap?.forEach((d) => {
        refsToDelete.push(doc(db, 'exam_image_packs', d.id));
      });
      attemptsSnap?.forEach((d) => {
        refsToDelete.push(doc(db, 'exam_attempts', d.id));
      });

      await commitDeletesInChunks(refsToDelete);

      // 2. Clean linkedExamIds on existing videos without touching videos themselves
      const videosWithLinks: DocumentReference[] = [];
      allItemsForLinksSnap?.forEach((d) => {
        const data = d.data();
        if (Array.isArray(data?.linkedExamIds) && data.linkedExamIds.length > 0) {
          videosWithLinks.push(doc(db, 'content_items', d.id));
        }
      });
      if (videosWithLinks.length > 0) {
        for (let i = 0; i < videosWithLinks.length; i += 350) {
          const chunk = videosWithLinks.slice(i, i + 350);
          await runResilientFirestoreWrite(
            async () => {
              const batch = writeBatch(db);
              chunk.forEach((ref) =>
                batch.update(ref, { linkedExamIds: [], updatedAt: new Date().toISOString() })
              );
              await batch.commit();
            },
            OperationType.UPDATE,
            `purge_exam_links_${i}`,
            12000
          );
        }
      }

      // 3. Clear local caches & tombstones for purged exams
      stripAllExamsFromLocalStorageOnce(true);

      // 4. Stamp sentinel permanently on system_settings/global (no re-runs ever)
      const purgeStampVersion = Date.now();
      await runResilientFirestoreWrite(
        () =>
          setDoc(
            settingsRef,
            {
              examsPurgedVersion: CURRENT_EXAM_PURGE_VERSION,
              examsPurgedAt: new Date().toISOString(),
              catalogUpdatedAt: purgeStampVersion,
            },
            { merge: true }
          ),
        OperationType.WRITE,
        'system_settings/global',
        6000
      );

      // Persist clean snapshot to local catalog cache
      const latestLocal = getCachedCatalogSnapshot();
      const filteredContent = latestLocal.contentItems
        .filter((it) => it && it.type !== 'exam' && !deletedExamIds.includes(it.id))
        .map((it) =>
          it.type === 'video' && Array.isArray(it.linkedExamIds) && it.linkedExamIds.length > 0
            ? { ...it, linkedExamIds: [] }
            : it
        );
      saveCatalogToCache(
        { contentItems: filteredContent },
        { version: purgeStampVersion, emit: true, markSynced: true, merge: false }
      );

      return true;
    } catch (err) {
      console.warn('One-time exam purge notice:', err);
      return false;
    } finally {
      inFlightGlobalPurge = null;
    }
  })();

  return inFlightGlobalPurge;
}
