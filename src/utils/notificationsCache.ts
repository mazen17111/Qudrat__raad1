import { NotificationColor, PlatformNotification } from '../types';

export const PERSISTENT_NOTIFICATIONS_KEY = 'raad_persistent_notifications_v1';
const CACHED_SETTINGS_KEY = 'raad_cached_system_settings';
const NOTIFICATIONS_UPDATED_EVENT = 'raad-notifications-updated';

const VALID_NOTIFICATION_COLORS = new Set<NotificationColor>([
  'blue',
  'emerald',
  'amber',
  'rose',
  'purple',
  'cyan',
]);

export interface PersistentNotificationsStore {
  version: number;
  updatedAt: number;
  hasPendingSync: boolean;
  notifications: PlatformNotification[];
  deletedIds: string[];
}

function parseIsoOrNumMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const t = Date.parse(value);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

export function normalizePlatformNotificationsList(list: unknown): PlatformNotification[] {
  if (!Array.isArray(list)) return [];
  const dedup = new Map<string, PlatformNotification>();

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<PlatformNotification>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const message = typeof item.message === 'string' ? item.message : '';
    if (!id || !message) continue;

    const color: NotificationColor =
      typeof item.color === 'string' && VALID_NOTIFICATION_COLORS.has(item.color as NotificationColor)
        ? (item.color as NotificationColor)
        : 'blue';

    const normalized: PlatformNotification = {
      id,
      title: typeof item.title === 'string' ? item.title : '',
      message,
      color,
      isPinned: Boolean(item.isPinned),
      ...(typeof item.targetUserId === 'string' && item.targetUserId.trim()
        ? { targetUserId: item.targetUserId.trim() }
        : {}),
      ...(typeof item.targetStudentName === 'string' && item.targetStudentName.trim()
        ? { targetStudentName: item.targetStudentName.trim() }
        : {}),
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt.trim()
          ? item.createdAt
          : new Date().toISOString(),
      ...(typeof item.updatedAt === 'string' && item.updatedAt.trim()
        ? { updatedAt: item.updatedAt }
        : {}),
    };

    const existing = dedup.get(id);
    if (!existing) {
      dedup.set(id, normalized);
    } else {
      const existingTs = Math.max(
        parseIsoOrNumMs(existing.updatedAt),
        parseIsoOrNumMs(existing.createdAt)
      );
      const nextTs = Math.max(
        parseIsoOrNumMs(normalized.updatedAt),
        parseIsoOrNumMs(normalized.createdAt)
      );
      if (nextTs >= existingTs) {
        dedup.set(id, normalized);
      }
    }
  }

  return Array.from(dedup.values()).sort((a, b) => {
    const tb = parseIsoOrNumMs(b.createdAt);
    const ta = parseIsoOrNumMs(a.createdAt);
    return tb - ta;
  });
}

export function mergePlatformNotifications(
  baseList: PlatformNotification[],
  incomingList: PlatformNotification[],
  deletedIds: string[] = []
): PlatformNotification[] {
  const deletedSet = new Set(deletedIds.filter((id) => typeof id === 'string' && id.trim()));
  const map = new Map<string, PlatformNotification>();

  for (const item of normalizePlatformNotificationsList(baseList)) {
    if (!deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }

  for (const item of normalizePlatformNotificationsList(incomingList)) {
    if (deletedSet.has(item.id)) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevTs = Math.max(parseIsoOrNumMs(prev.updatedAt), parseIsoOrNumMs(prev.createdAt));
    const nextTs = Math.max(parseIsoOrNumMs(item.updatedAt), parseIsoOrNumMs(item.createdAt));
    map.set(item.id, nextTs >= prevTs ? { ...prev, ...item } : prev);
  }

  return Array.from(map.values()).sort((a, b) => {
    const tb = parseIsoOrNumMs(b.createdAt);
    const ta = parseIsoOrNumMs(a.createdAt);
    return tb - ta;
  });
}

function createEmptyStore(): PersistentNotificationsStore {
  return {
    version: 0,
    updatedAt: 0,
    hasPendingSync: false,
    notifications: [],
    deletedIds: [],
  };
}

function readCachedSettingsNotificationsFallback(): PlatformNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { notifications?: unknown };
    return normalizePlatformNotificationsList(parsed?.notifications);
  } catch {
    return [];
  }
}

function writeNotificationsIntoCachedSettings(notifications: PlatformNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    localStorage.setItem(
      CACHED_SETTINGS_KEY,
      JSON.stringify({
        ...existing,
        notifications,
      })
    );
  } catch {}
}

export function loadPersistentNotificationsStore(): PersistentNotificationsStore {
  if (typeof window === 'undefined') return createEmptyStore();
  try {
    const raw = localStorage.getItem(PERSISTENT_NOTIFICATIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistentNotificationsStore>;
      const deletedIds = Array.isArray(parsed?.deletedIds)
        ? parsed.deletedIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())).slice(-300)
        : [];
      const storedNotifications = normalizePlatformNotificationsList(parsed?.notifications);
      const cachedFallback = readCachedSettingsNotificationsFallback();
      const merged =
        cachedFallback.length > 0 && storedNotifications.length === 0 && !parsed?.hasPendingSync && deletedIds.length === 0
          ? mergePlatformNotifications([], cachedFallback, deletedIds)
          : storedNotifications.filter((n) => !deletedIds.includes(n.id));

      return {
        version: Number(parsed?.version) || 0,
        updatedAt: Number(parsed?.updatedAt) || 0,
        hasPendingSync: Boolean(parsed?.hasPendingSync),
        notifications: merged,
        deletedIds,
      };
    }

    const fallbackList = readCachedSettingsNotificationsFallback();
    if (fallbackList.length > 0) {
      const migrated: PersistentNotificationsStore = {
        version: Date.now(),
        updatedAt: Date.now(),
        hasPendingSync: false,
        notifications: fallbackList,
        deletedIds: [],
      };
      try {
        localStorage.setItem(PERSISTENT_NOTIFICATIONS_KEY, JSON.stringify(migrated));
      } catch {}
      return migrated;
    }
  } catch {}
  return createEmptyStore();
}

export function loadCachedNotifications(): PlatformNotification[] {
  return loadPersistentNotificationsStore().notifications;
}

const NOTIFICATIONS_BROADCAST_CHANNEL = 'raad_notifications_sync_v1';

function persistStore(
  store: PersistentNotificationsStore,
  options: { emit?: boolean; syncCachedSettings?: boolean } = {}
): PersistentNotificationsStore {
  const { emit = true, syncCachedSettings = true } = options;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PERSISTENT_NOTIFICATIONS_KEY, JSON.stringify(store));
    } catch {}
    if (syncCachedSettings) {
      writeNotificationsIntoCachedSettings(store.notifications);
    }
    if (emit) {
      try {
        window.dispatchEvent(
          new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail: store.notifications })
        );
      } catch {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(NOTIFICATIONS_BROADCAST_CHANNEL);
          ch.postMessage({ type: 'notifications_updated', notifications: store.notifications });
          ch.close();
        }
      } catch {}
    }
  }
  return store;
}

let expressNotificationsSnapshotUnavailable = false;

export function pushServerNotificationsSnapshotSilent(params: {
  notifications: PlatformNotification[];
  deletedIds?: string[];
  removedIds?: string[];
  version?: number;
  updatedAt?: number;
}): void {
  if (typeof window === 'undefined' || expressNotificationsSnapshotUnavailable) return;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    fetch('/api/notifications-snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        notifications: normalizePlatformNotificationsList(params.notifications),
        deletedIds: params.deletedIds || [],
        removedIds: params.removedIds || [],
        version: params.version || Date.now(),
        updatedAt: params.updatedAt || Date.now(),
      }),
      signal: controller.signal,
    })
      .then((resp) => {
        if (resp.status === 404 || resp.status === 405) {
          expressNotificationsSnapshotUnavailable = true;
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
  } catch {}
}

/**
 * Saves admin-authored or synced notifications persistently in localStorage
 * and mirrors them to the server fallback snapshot so both new and returning students
 * always receive messages even when Firestore daily quota is exceeded.
 */
export function savePersistentNotifications(
  notifications: PlatformNotification[],
  options: {
    removedIds?: string[];
    deletedIds?: string[];
    version?: number;
    updatedAt?: number;
    hasPendingSync?: boolean;
    mergeExisting?: boolean;
    emit?: boolean;
    syncServer?: boolean;
  } = {}
): PersistentNotificationsStore {
  const existing = loadPersistentNotificationsStore();
  const {
    removedIds = [],
    deletedIds = [],
    version = Date.now(),
    updatedAt = Date.now(),
    hasPendingSync = existing.hasPendingSync,
    mergeExisting = false,
    emit = true,
    syncServer = false,
  } = options;

  const incomingClean = normalizePlatformNotificationsList(notifications);
  const incomingIds = new Set(incomingClean.map((n) => n.id));

  // Un-delete any IDs explicitly present in incoming list unless explicitly removed now
  const removedSet = new Set(removedIds.filter((id) => typeof id === 'string' && id.trim()));
  const nextDeleted = Array.from(
    new Set([
      ...existing.deletedIds.filter((id) => !incomingIds.has(id) || removedSet.has(id)),
      ...deletedIds,
      ...removedIds,
    ])
  ).slice(-300);

  const nextNotifications = mergeExisting
    ? mergePlatformNotifications(existing.notifications, incomingClean, nextDeleted)
    : incomingClean.filter((n) => !nextDeleted.includes(n.id));

  const nextStore: PersistentNotificationsStore = {
    version: Math.max(version, existing.version || 0),
    updatedAt: Math.max(updatedAt, existing.updatedAt || 0),
    hasPendingSync,
    notifications: nextNotifications,
    deletedIds: nextDeleted,
  };

  persistStore(nextStore, { emit, syncCachedSettings: true });

  if (syncServer) {
    pushServerNotificationsSnapshotSilent({
      notifications: nextStore.notifications,
      deletedIds: nextStore.deletedIds,
      removedIds,
      version: nextStore.version,
      updatedAt: nextStore.updatedAt,
    });
  }

  return nextStore;
}

export function markNotificationsSynced(): void {
  const existing = loadPersistentNotificationsStore();
  if (!existing.hasPendingSync) return;
  persistStore(
    {
      ...existing,
      hasPendingSync: false,
    },
    { emit: false, syncCachedSettings: false }
  );
}

/**
 * Resolves incoming notifications from Firestore/settings against local persistent store
 * & tombstones so unsynced or server-fallback messages are never wiped by stale Firestore data.
 */
export function resolveNotificationsForSettings(
  incomingRaw: unknown,
  options: {
    remoteUpdatedAt?: unknown;
    isAuthoritativeRemote?: boolean;
    persist?: boolean;
  } = {}
): PlatformNotification[] {
  const { remoteUpdatedAt, isAuthoritativeRemote = false, persist = true } = options;
  const existing = loadPersistentNotificationsStore();

  // Partial settings patch without notifications field -> preserve persistent notifications
  if (incomingRaw === undefined) {
    return existing.notifications;
  }

  const incomingClean = normalizePlatformNotificationsList(incomingRaw);
  const remoteUpdatedMs = parseIsoOrNumMs(remoteUpdatedAt);

  let resolved: PlatformNotification[];
  if (
    isAuthoritativeRemote &&
    !existing.hasPendingSync &&
    remoteUpdatedMs > 0
  ) {
    // Keep remote items not locally deleted + any local/server items created strictly AFTER remoteUpdatedMs
    const newerLocalItems = existing.notifications.filter((n) => {
      if (existing.deletedIds.includes(n.id)) return false;
      const itemTs = Math.max(parseIsoOrNumMs(n.updatedAt), parseIsoOrNumMs(n.createdAt));
      return itemTs > remoteUpdatedMs;
    });
    resolved = mergePlatformNotifications(
      incomingClean.filter((n) => !existing.deletedIds.includes(n.id)),
      newerLocalItems,
      existing.deletedIds
    );
  } else {
    resolved = mergePlatformNotifications(
      existing.notifications,
      incomingClean,
      existing.deletedIds
    );
  }

  if (persist) {
    const nextStore: PersistentNotificationsStore = {
      version: Math.max(existing.version || 0, remoteUpdatedMs || Date.now()),
      updatedAt: Math.max(existing.updatedAt || 0, remoteUpdatedMs || Date.now()),
      hasPendingSync: existing.hasPendingSync,
      notifications: resolved,
      deletedIds: existing.deletedIds,
    };
    persistStore(nextStore, { emit: false, syncCachedSettings: false });
  }

  return resolved;
}

let inFlightServerNotificationsSync: Promise<PlatformNotification[] | null> | null = null;

/**
 * Zero-Firestore fallback fetch from the Express server disk/memory snapshot.
 * Ensures newly logged-in students and returning students on any browser immediately
 * receive admin messages even when Firestore daily quota is exhausted.
 */
export async function syncNotificationsFromServerFallback(options: {
  emit?: boolean;
} = {}): Promise<PlatformNotification[] | null> {
  if (typeof window === 'undefined' || expressNotificationsSnapshotUnavailable) return null;
  if (inFlightServerNotificationsSync) return inFlightServerNotificationsSync;

  const { emit = true } = options;

  inFlightServerNotificationsSync = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const resp = await fetch('/api/notifications-snapshot', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timer));

      if (resp.status === 404 || resp.status === 405) {
        expressNotificationsSnapshotUnavailable = true;
        return null;
      }
      if (!resp.ok) return null;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        expressNotificationsSnapshotUnavailable = true;
        return null;
      }

      const data = await resp.json();
      const snap = (data?.snapshot || null) as Partial<PersistentNotificationsStore> | null;
      if (!snap || typeof snap !== 'object') return null;

      const serverNotifications = normalizePlatformNotificationsList(snap.notifications);
      const serverDeletedIds = Array.isArray(snap.deletedIds)
        ? snap.deletedIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
        : [];
      const serverUpdatedAt = Number(snap.updatedAt) || 0;

      const existing = loadPersistentNotificationsStore();
      if (
        serverNotifications.length === 0 &&
        serverDeletedIds.length === 0 &&
        existing.notifications.length === 0
      ) {
        return existing.notifications;
      }

      const mergedDeleted = Array.from(
        new Set([...existing.deletedIds, ...serverDeletedIds])
      ).slice(-300);

      const mergedNotifications = mergePlatformNotifications(
        existing.notifications,
        serverNotifications,
        mergedDeleted
      );

      const hasChanged =
        mergedNotifications.length !== existing.notifications.length ||
        mergedDeleted.length !== existing.deletedIds.length ||
        JSON.stringify(mergedNotifications) !== JSON.stringify(existing.notifications);

      if (hasChanged || serverUpdatedAt > existing.updatedAt) {
        persistStore(
          {
            version: Math.max(existing.version || 0, Number(snap.version) || 0),
            updatedAt: Math.max(existing.updatedAt || 0, serverUpdatedAt),
            hasPendingSync: existing.hasPendingSync,
            notifications: mergedNotifications,
            deletedIds: mergedDeleted,
          },
          { emit, syncCachedSettings: true }
        );
      }

      return mergedNotifications;
    } catch {
      return null;
    } finally {
      inFlightServerNotificationsSync = null;
    }
  })();

  return inFlightServerNotificationsSync;
}

export function subscribeNotificationsUpdated(
  listener: (notifications: PlatformNotification[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<PlatformNotification[]>).detail;
    listener(Array.isArray(detail) ? detail : loadCachedNotifications());
  };
  const storageHandler = (ev: StorageEvent) => {
    if (ev.key === PERSISTENT_NOTIFICATIONS_KEY) {
      listener(loadCachedNotifications());
    }
  };
  window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(NOTIFICATIONS_BROADCAST_CHANNEL);
      channel.onmessage = (ev) => {
        const list = ev.data?.notifications;
        listener(Array.isArray(list) ? list : loadCachedNotifications());
      };
    }
  } catch {}
  return () => {
    window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
    try {
      channel?.close();
    } catch {}
  };
}
