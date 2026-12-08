export function isLowEndDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return true;

    const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
    const mem = typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : 8;
    const saveData = Boolean((navigator as any).connection?.saveData);

    return saveData || cores <= 4 || mem <= 4;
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
