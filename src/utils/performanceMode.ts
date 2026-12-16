let cachedLowEndResult: boolean | null = null;

export function isLowEndDevice(): boolean {
  if (cachedLowEndResult !== null) return cachedLowEndResult;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      cachedLowEndResult = true;
      return true;
    }

    const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
    const mem = typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : 8;
    const conn = (navigator as any).connection;
    const saveData = Boolean(conn?.saveData);
    const effectiveType = typeof conn?.effectiveType === 'string' ? conn.effectiveType : '';
    const slowConnection = effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g';

    cachedLowEndResult = saveData || slowConnection || cores <= 4 || mem <= 4;
    return cachedLowEndResult;
  } catch {
    return false;
  }
}

export function applyPerformanceModeClass(): boolean {
  const lowEnd = isLowEndDevice();
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('raad-low-end', lowEnd);
  }
  return lowEnd;
}
