const RELOADED_VERSION_KEY = 'raad_reloaded_for_version';
const LAST_RELOAD_AT_KEY = 'raad_last_version_reload_at';
const MIN_RELOAD_INTERVAL_MS = 15_000;
const VISIBILITY_CHECK_THROTTLE_MS = 20_000;

let initialized = false;
let lastCheckAt = 0;
let pendingReloadVersion: string | null = null;

function getCurrentBuildVersion(): string {
  if (typeof document === 'undefined') return '';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="app-build-version"]');
  return meta?.content?.trim() || '';
}

function isStudentInExam(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('in-exam');
}

async function clearServiceWorkersAndCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
    }
  } catch {}
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => !k.startsWith('raad-course-covers'))
          .map((k) => window.caches.delete(k).catch(() => false))
      );
    }
  } catch {}
}

function performSafeVersionReload(targetVersion: string): void {
  if (typeof window === 'undefined') return;
  if (isStudentInExam()) {
    pendingReloadVersion = targetVersion;
    return;
  }

  try {
    const alreadyReloadedFor = sessionStorage.getItem(RELOADED_VERSION_KEY);
    const lastReloadAt = Number(sessionStorage.getItem(LAST_RELOAD_AT_KEY) || '0');
    if (alreadyReloadedFor === targetVersion) {
      return;
    }
    if (lastReloadAt > 0 && Date.now() - lastReloadAt < MIN_RELOAD_INTERVAL_MS) {
      return;
    }
    sessionStorage.setItem(RELOADED_VERSION_KEY, targetVersion);
    sessionStorage.setItem(LAST_RELOAD_AT_KEY, String(Date.now()));
  } catch {}

  void clearServiceWorkersAndCaches().finally(() => {
    window.location.reload();
  });
}

export async function checkForAppUpdateAndReload(force = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!import.meta.env.PROD) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const now = Date.now();
  if (!force && now - lastCheckAt < VISIBILITY_CHECK_THROTTLE_MS) {
    if (pendingReloadVersion && !isStudentInExam()) {
      const target = pendingReloadVersion;
      pendingReloadVersion = null;
      performSafeVersionReload(target);
      return true;
    }
    return false;
  }
  lastCheckAt = now;

  const currentVersion = getCurrentBuildVersion();
  if (!currentVersion) return false;

  try {
    const resp = await fetch(`/version.json?t=${now}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as { version?: string } | null;
    const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
    if (remoteVersion && remoteVersion !== currentVersion) {
      performSafeVersionReload(remoteVersion);
      return true;
    }
  } catch {}

  return false;
}

export function triggerThrottledAppVersionCheck(): void {
  if (typeof window === 'undefined' || !import.meta.env.PROD) return;
  void checkForAppUpdateAndReload(false);
}

export function setupInstantPlatformUpdateSync(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  // Always unregister any legacy service workers so students are never pinned to stale assets
  void clearServiceWorkersAndCaches();

  // If a lazy-loaded Vite chunk hash changed after deploy, cleanly reload once
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    performSafeVersionReload(`chunk_${Date.now()}`);
  });

  if (!import.meta.env.PROD) return;

  // Check immediately on boot (non-blocking, 0 Firestore reads)
  void checkForAppUpdateAndReload(true);

  const handleReturnToApp = () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdateAndReload(false);
    }
  };

  // Check whenever the student returns to the tab/focus or restores from bfcache
  document.addEventListener('visibilitychange', handleReturnToApp);
  window.addEventListener('focus', handleReturnToApp);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      void checkForAppUpdateAndReload(true);
    }
  });
}
