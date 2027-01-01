import { useState, useEffect } from 'react';

export type CoursesListView = 'paid' | 'available' | 'steps' | 'contact';
export type CourseViewTab = 'videos' | 'exams' | 'files';
export type FeatureSubView = 'main' | 'diagnostic' | 'challenge' | 'raad_quizzes' | 'question_search' | 'raad_ai' | 'ra3d_forms';
export type AdminViewTab =
  | 'courses'
  | 'students'
  | 'platform_lock'
  | 'announcement'
  | 'live_stream'
  | 'content'
  | 'resources'
  | 'designs'
  | 'auth_images'
  | 'intro_lesson'
  | 'features'
  | 'footer';

export type AppRoute =
  | { kind: 'home'; pathname: '/' }
  | { kind: 'login'; pathname: '/login' }
  | { kind: 'signup'; pathname: '/signup' }
  | { kind: 'courses'; listView: CoursesListView; pathname: string }
  | { kind: 'course'; courseId: string; tab: CourseViewTab; isIntro: boolean; pathname: string }
  | { kind: 'features'; featureView: FeatureSubView; pathname: string }
  | { kind: 'results'; pathname: '/results' }
  | { kind: 'stats'; pathname: '/stats' }
  | { kind: 'folders'; folderId: string | null; pathname: string }
  | { kind: 'exam'; examId: string | null; pathname: string }
  | { kind: 'certificate'; pathname: '/certificate' }
  | { kind: 'admin'; adminTab: AdminViewTab; pathname: string };

const ADMIN_SLUG_TO_TAB: Record<string, AdminViewTab> = {
  courses: 'courses',
  students: 'students',
  lock: 'platform_lock',
  platform_lock: 'platform_lock',
  announcement: 'announcement',
  live: 'live_stream',
  live_stream: 'live_stream',
  content: 'content',
  resources: 'resources',
  designs: 'designs',
  'auth-images': 'auth_images',
  auth_images: 'auth_images',
  intro: 'intro_lesson',
  intro_lesson: 'intro_lesson',
  features: 'features',
  footer: 'footer',
};

const ADMIN_TAB_TO_SLUG: Record<AdminViewTab, string> = {
  courses: 'courses',
  students: 'students',
  platform_lock: 'lock',
  announcement: 'announcement',
  live_stream: 'live',
  content: 'content',
  resources: 'resources',
  designs: 'designs',
  auth_images: 'auth-images',
  intro_lesson: 'intro',
  features: 'features',
  footer: 'footer',
};

export function getAdminRoutePath(tab: AdminViewTab = 'courses'): string {
  const slug = ADMIN_TAB_TO_SLUG[tab] || 'courses';
  return slug === 'courses' ? '/admin' : `/admin/${slug}`;
}

export function getCoursesRoutePath(listView: CoursesListView = 'paid'): string {
  switch (listView) {
    case 'available':
      return '/courses/available';
    case 'steps':
      return '/courses/steps';
    case 'contact':
      return '/courses/contact';
    case 'paid':
    default:
      return '/courses';
  }
}

export function getCourseRoutePath(
  courseId: string,
  tab: CourseViewTab = 'videos',
  isIntro = false
): string {
  const encodedId = encodeURIComponent(courseId);
  if (isIntro) {
    return `/course/${encodedId}/intro`;
  }
  if (tab === 'exams') {
    return `/course/${encodedId}/exams`;
  }
  if (tab === 'files') {
    return `/course/${encodedId}/files`;
  }
  if (tab === 'videos') {
    return `/course/${encodedId}`;
  }
  return `/course/${encodedId}`;
}

export function getFeaturesRoutePath(view: FeatureSubView | 'results' = 'main'): string {
  if (view === 'diagnostic') return '/features/diagnostic';
  if (view === 'challenge') return '/features/challenge';
  if (view === 'raad_quizzes') return '/features/raad-quizzes';
  if (view === 'question_search') return '/features/question-search';
  if (view === 'raad_ai') return '/features/raad-ai';
  if (view === 'ra3d_forms') return '/features/ra3d-forms';
  if (view === 'results') return '/results';
  return '/features';
}

export function normalizePathname(rawPath?: string): string {
  if (!rawPath) return '/';
  const cleaned = rawPath.split('?')[0].split('#')[0].trim();
  if (!cleaned || cleaned === '/') return '/';
  const withLeading = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return withLeading.length > 1 ? withLeading.replace(/\/+$/, '') : '/';
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseRoute(rawPathname?: string): AppRoute {
  const pathname = normalizePathname(
    rawPathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  );

  if (pathname === '/' || pathname === '/index.html') {
    return { kind: 'home', pathname: '/' };
  }
  if (pathname === '/login') {
    return { kind: 'login', pathname: '/login' };
  }
  if (pathname === '/signup') {
    return { kind: 'signup', pathname: '/signup' };
  }
  if (pathname === '/courses' || pathname === '/courses/enrolled') {
    return { kind: 'courses', listView: 'paid', pathname };
  }
  if (pathname === '/courses/available') {
    return { kind: 'courses', listView: 'available', pathname };
  }
  if (pathname === '/courses/steps') {
    return { kind: 'courses', listView: 'steps', pathname };
  }
  if (pathname === '/courses/contact') {
    return { kind: 'courses', listView: 'contact', pathname };
  }
  if (pathname === '/features') {
    return { kind: 'features', featureView: 'main', pathname: '/features' };
  }
  if (pathname === '/features/diagnostic') {
    return { kind: 'features', featureView: 'diagnostic', pathname: '/features/diagnostic' };
  }
  if (pathname === '/features/challenge') {
    return { kind: 'features', featureView: 'challenge', pathname: '/features/challenge' };
  }
  if (pathname === '/features/raad-quizzes') {
    return { kind: 'features', featureView: 'raad_quizzes', pathname: '/features/raad-quizzes' };
  }
  if (pathname === '/features/question-search') {
    return { kind: 'features', featureView: 'question_search', pathname: '/features/question-search' };
  }
  if (pathname === '/features/raad-ai') {
    return { kind: 'features', featureView: 'raad_ai', pathname: '/features/raad-ai' };
  }
  if (pathname === '/features/ra3d-forms') {
    return { kind: 'features', featureView: 'ra3d_forms', pathname: '/features/ra3d-forms' };
  }
  if (pathname === '/results') {
    return { kind: 'results', pathname: '/results' };
  }
  if (pathname === '/stats') {
    return { kind: 'stats', pathname: '/stats' };
  }
  if (pathname === '/certificate') {
    return { kind: 'certificate', pathname: '/certificate' };
  }
  if (pathname === '/folders') {
    return { kind: 'folders', folderId: null, pathname: '/folders' };
  }
  if (pathname.startsWith('/folders/')) {
    const folderId = safeDecodeSegment(pathname.slice('/folders/'.length));
    if (folderId) {
      return { kind: 'folders', folderId, pathname };
    }
    return { kind: 'folders', folderId: null, pathname: '/folders' };
  }
  if (pathname === '/exam') {
    return { kind: 'exam', examId: null, pathname: '/exam' };
  }
  if (pathname.startsWith('/exam/')) {
    const examId = safeDecodeSegment(pathname.slice('/exam/'.length));
    return { kind: 'exam', examId: examId || null, pathname };
  }
  if (pathname === '/admin') {
    return { kind: 'admin', adminTab: 'courses', pathname: '/admin' };
  }
  if (pathname.startsWith('/admin/')) {
    const tabSlug = pathname.slice('/admin/'.length).split('/')[0];
    const adminTab = ADMIN_SLUG_TO_TAB[tabSlug] || 'courses';
    return { kind: 'admin', adminTab, pathname };
  }
  if (pathname.startsWith('/course/')) {
    const rest = pathname.slice('/course/'.length);
    const segments = rest.split('/').filter(Boolean);
    if (segments.length > 0) {
      const courseId = safeDecodeSegment(segments[0]);
      const sub = segments[1] || '';
      if (sub === 'exams') {
        return { kind: 'course', courseId, tab: 'exams', isIntro: false, pathname };
      }
      if (sub === 'files') {
        return { kind: 'course', courseId, tab: 'files', isIntro: false, pathname };
      }
      if (sub === 'intro') {
        return { kind: 'course', courseId, tab: 'videos', isIntro: true, pathname };
      }
      return { kind: 'course', courseId, tab: 'videos', isIntro: false, pathname };
    }
  }

  return { kind: 'home', pathname: '/' };
}

const ROUTE_CHANGE_EVENT = 'raad-route-change';
const NAV_IDX_KEY = '__raadNavIdx';

let historyInitialized = false;
let entryBaseIdx = 0;
let currentNavIdx = 0;

function initRouterHistory(): void {
  if (historyInitialized || typeof window === 'undefined') return;
  historyInitialized = true;

  const existingState =
    window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
  const existingIdx = typeof existingState[NAV_IDX_KEY] === 'number' ? existingState[NAV_IDX_KEY] : null;

  if (existingIdx !== null) {
    entryBaseIdx = 0;
    currentNavIdx = existingIdx;
  } else {
    entryBaseIdx = 0;
    currentNavIdx = 0;
    try {
      window.history.replaceState(
        { ...existingState, [NAV_IDX_KEY]: 0 },
        document.title,
        window.location.pathname + window.location.search + window.location.hash
      );
    } catch {}
  }

  window.addEventListener('popstate', (event) => {
    const stateObj =
      event.state && typeof event.state === 'object' ? (event.state as Record<string, unknown>) : null;
    if (stateObj && typeof stateObj[NAV_IDX_KEY] === 'number') {
      currentNavIdx = stateObj[NAV_IDX_KEY] as number;
    } else {
      currentNavIdx = Math.max(entryBaseIdx, currentNavIdx - 1);
    }
    window.dispatchEvent(new CustomEvent(ROUTE_CHANGE_EVENT));
  });
}

if (typeof window !== 'undefined') {
  initRouterHistory();
}

export function canGoBackInApp(): boolean {
  initRouterHistory();
  return currentNavIdx > entryBaseIdx;
}

export function resetHistoryBoundary(): void {
  initRouterHistory();
  entryBaseIdx = currentNavIdx;
}

export function navigateTo(
  targetPath: string,
  options: { replace?: boolean; scrollTop?: boolean } = {}
): void {
  if (typeof window === 'undefined') return;
  initRouterHistory();

  const normalized = normalizePathname(targetPath);
  const currentNormalized = normalizePathname(window.location.pathname);

  if (normalized === currentNormalized && !window.location.search) {
    if (options.scrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.dispatchEvent(new CustomEvent(ROUTE_CHANGE_EVENT));
    return;
  }

  const baseState =
    window.history.state && typeof window.history.state === 'object' ? window.history.state : {};

  if (options.replace) {
    try {
      window.history.replaceState(
        { ...baseState, [NAV_IDX_KEY]: currentNavIdx },
        document.title,
        normalized
      );
    } catch {}
  } else {
    currentNavIdx += 1;
    try {
      window.history.pushState(
        { ...baseState, [NAV_IDX_KEY]: currentNavIdx },
        document.title,
        normalized
      );
    } catch {}
  }

  if (options.scrollTop) {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {}
  }

  window.dispatchEvent(new CustomEvent(ROUTE_CHANGE_EVENT));
}

export function navigateBack(fallbackPath = '/'): void {
  if (typeof window === 'undefined') return;
  initRouterHistory();

  if (canGoBackInApp()) {
    const beforePath = normalizePathname(window.location.pathname);
    window.history.back();
    // Safety net: if browser/iframe ignores history.back(), deterministically navigate to fallbackPath
    window.setTimeout(() => {
      if (normalizePathname(window.location.pathname) === beforePath) {
        navigateTo(fallbackPath, { replace: true });
      }
    }, 140);
    return;
  }

  navigateTo(fallbackPath, { replace: true });
}

export function useAppRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute());

  useEffect(() => {
    initRouterHistory();
    const syncRoute = () => {
      setRoute(parseRoute());
    };
    window.addEventListener(ROUTE_CHANGE_EVENT, syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener(ROUTE_CHANGE_EVENT, syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  return route;
}
