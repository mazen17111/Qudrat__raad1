import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  StudentUser,
  SystemSettings,
  FeaturesConfig,
  IntroLessonConfig,
  CourseItem,
  CourseThemeColor,
  SectionItem,
  ResourceItem,
  ContentItem,
} from './types';
import {
  db,
  auth,
  seedInitialPlatformData,
  DEFAULT_SETTINGS,
  DEFAULT_PLATFORM_LOGO_URL,
  resolvePlatformLogoUrl,
  OperationType,
  reportFirestoreListenerError,
  isQuotaExceededActive,
  prepareFirestoreRetryProbe,
  runResilientFirestoreWrite,
} from './firebase';
import { signOut, onAuthStateChanged } from 'firebase/auth';
import {
  CatalogAvailabilityStatus,
  checkAndSyncNewerServerCatalog,
  getCatalogAvailabilityStatus,
  loadCachedCourses,
  loadCachedSections,
  loadCachedResources,
  loadCachedContentItems,
  subscribeCatalogStatus,
  syncCatalogFromFirestore,
  subscribeCatalogUpdated,
  isSettingsCacheFresh,
  markSettingsSynced,
  isUserProfileCacheFresh,
  markUserProfileSynced,
  UNIFIED_CATALOG_KEY,
  CACHED_COURSES_KEY,
  CACHED_SECTIONS_KEY,
  CACHED_RESOURCES_KEY,
  CACHED_CONTENT_ITEMS_KEY,
} from './utils/firestoreCache';
import {
  COURSE_COVERS_STORAGE_KEY,
  cacheCourseCoverAssets,
  hydrateCoursesWithPersistedCovers,
  subscribeCourseCoversUpdated,
  syncCourseCoversFromServerFallback,
} from './utils/courseCoversCache';
import {
  attachAutoFirestoreSync,
  flushPendingFirestoreSync,
  getPendingSyncCount,
  queuePendingUserPatch,
} from './utils/firestoreSyncQueue';
import {
  PERSISTENT_NOTIFICATIONS_KEY,
  loadCachedNotifications,
  pushServerNotificationsSnapshotSilent,
  resolveNotificationsForSettings,
  subscribeNotificationsUpdated,
  syncNotificationsFromServerFallback,
} from './utils/notificationsCache';
import {
  clearStudentFoldersMemoryCache,
  ensureStudentFoldersLoaded,
} from './utils/studentFoldersStore';
import { clearExamAttemptsMemoryCache } from './utils/examAttemptsCache';
import {
  getCachedTelegramUser,
  saveCachedTelegramUser,
  markTelegramUserPendingSync,
  clearTelegramUserPendingSync,
  removeCachedTelegramUser,
  buildFallbackTelegramUser,
} from './utils/telegramUserCache';
import {
  checkLocalStudentLifecycle,
  checkStudentLifecycle,
  ensureLegacyBansResetOnce,
  isBanDocEffectiveAfterReset,
  normalizeStudentPostBanReset,
  parseIsoTimestampMs,
  STUDENT_LIFECYCLE_UPDATED_EVENT,
  wipeAllClientDataForDeletedStudent,
} from './utils/studentAccountLifecycle';
import {
  PERSISTENT_STORAGE_PREFIX,
  addAccountEnrolledCourse,
  mergeUserWithPersistentEnrollments,
  pushStudentToServerDirectorySilent,
  savePersistentStudentProfile,
} from './utils/studentPersistenceFallback';
import { doc, getDoc, getDocFromServer, setDoc, arrayUnion } from 'firebase/firestore';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlatformSplashScreen } from './components/PlatformSplashScreen';
import {
  PlatformAccessLockScreen,
  getStudentAccessLockState,
} from './components/PlatformAccessLockScreen';
import { applyPerformanceModeClass, isLowEndDevice } from './utils/performanceMode';

import { CoursesPortal } from './components/CoursesPortal';
import { StudentHome } from './components/StudentHome';
import { AdminPanel } from './components/AdminPanel';
import { AdminPasswordModal } from './components/AdminPasswordModal';
import { EditDisplayNameModal } from './components/EditDisplayNameModal';
import { EditAvatarModal } from './components/EditAvatarModal';
import {
  BorderRadiusStyle,
  BORDER_RADIUS_STORAGE_KEY,
  applyBorderRadiusStyleToDocument,
  loadSavedBorderRadiusStyle,
  saveAndApplyBorderRadiusStyle,
} from './utils/borderRadiusTheme';
import { DialectProvider } from './utils/dialect';
import {
  getEffectiveCourseTheme,
  loadSavedCustomThemeHex,
  normalizeThemeHex,
  saveCustomThemeHex,
} from './utils/courseThemes';
import {
  PortalBackgroundTheme,
  loadSavedBackgroundTheme,
  loadSavedCustomBackgroundHex,
  saveBackgroundTheme,
  saveCustomBackgroundHex,
} from './utils/backgroundTheme';
import {
  getCourseRoutePath,
  navigateBack,
  navigateTo,
  resetHistoryBoundary,
  useAppRoute,
} from './utils/appRouter';

const STUDENT_SESSION_KEY = 'raad_student_auth_session';
const ACTIVE_COURSE_STORAGE_KEY = 'raad_active_course_id';
const ADMIN_UNLOCKED_STORAGE_KEY = 'raad_admin_session_unlocked';
const CERTIFICATE_ORIGIN_KEY = 'raad_certificate_origin';
const THEME_STORAGE_KEY = 'raad_platform_theme_dark';
const CACHED_SETTINGS_KEY = 'raad_cached_system_settings';
const COURSE_THEME_STORAGE_KEY = 'raad_student_course_theme_color';
const VALID_THEME_COLORS: CourseThemeColor[] = ['default', 'red', 'green', 'blue', 'purple', 'pink', 'orange', 'black', 'custom'];

function normalizeThemeColor(value: unknown): CourseThemeColor | null {
  if (value === 'white') return 'orange';
  if (typeof value === 'string' && VALID_THEME_COLORS.includes(value as CourseThemeColor)) {
    return value as CourseThemeColor;
  }
  return null;
}

function getPerUserThemeStorageKey(userId: string): string {
  return `raad_student_course_theme_${userId}`;
}

function getSavedThemeForUser(userId?: string | null): CourseThemeColor | null {
  if (!userId) return null;
  try {
    const saved = localStorage.getItem(getPerUserThemeStorageKey(userId));
    return normalizeThemeColor(saved);
  } catch (e) {}
  return null;
}

function saveThemeForUser(userId: string | null | undefined, color: CourseThemeColor): void {
  try {
    localStorage.setItem(COURSE_THEME_STORAGE_KEY, color);
    if (userId) {
      localStorage.setItem(getPerUserThemeStorageKey(userId), color);
    }
  } catch (e) {}
}

interface TelegramRedirectPayload {
  id: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}

// Extract Telegram Login Widget redirect callback params (must be verified server-side via /api/telegram/verify-widget)
function extractPendingTelegramRedirectPayload(): TelegramRedirectPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const authDate = params.get('auth_date');
    const hash = params.get('hash');
    if (id && authDate && hash) {
      const payload: TelegramRedirectPayload = {
        id,
        first_name: params.get('first_name') || undefined,
        last_name: params.get('last_name') || undefined,
        username: params.get('username') || undefined,
        photo_url: params.get('photo_url') || undefined,
        auth_date: authDate,
        hash,
      };
      const cleanPath = window.location.pathname.replace(/\/callback|\/telegram\/callback/, '') || '/';
      window.history.replaceState({}, document.title, cleanPath);
      return payload;
    }
  } catch (err) {
    console.warn('Error parsing telegram params from URL:', err);
  }
  return null;
}

function isSessionStaleOrBanned(user: Partial<StudentUser> | null): boolean {
  ensureLegacyBansResetOnce();
  if (!user || typeof user !== 'object' || !user.id) return true;
  if (
    user.isDeleted &&
    isBanDocEffectiveAfterReset({
      deletedAt: user.deletedAt,
      keptBannedAfterReset: user.keptBannedAfterReset,
    })
  ) {
    return true;
  }
  const lifecycle = checkLocalStudentLifecycle({
    userId: user.id,
    email: user.email,
    telegramId: user.telegramId,
  });
  if (lifecycle.status === 'permanently_banned') return true;
  if (
    lifecycle.status === 'normal_deleted' &&
    parseIsoTimestampMs(user.createdAt) <= (lifecycle.deletedAt || 0)
  ) {
    return true;
  }
  return false;
}

function hasValidStoredStudentSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_KEY) || localStorage.getItem('raad_student_session');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StudentUser> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !parsed.id.trim()) {
      return false;
    }
    return !isSessionStaleOrBanned(parsed);
  } catch {
    return false;
  }
}

export default function App() {
  const pendingTelegramRedirectRef = useRef<TelegramRedirectPayload | null>(extractPendingTelegramRedirectPayload());

  const [currentUser, setCurrentUser] = useState<StudentUser | null>(() => {
    // Saved session in localStorage (0 Firestore reads on page reload)
    try {
      const saved = localStorage.getItem(STUDENT_SESSION_KEY) || localStorage.getItem('raad_student_session');
      if (saved) {
        const parsed = JSON.parse(saved) as StudentUser;
        if (parsed && parsed.id) {
          if (isSessionStaleOrBanned(parsed)) {
            localStorage.removeItem(STUDENT_SESSION_KEY);
            localStorage.removeItem('raad_student_session');
            return null;
          }
          const hydrated = mergeUserWithPersistentEnrollments(parsed);
          savePersistentStudentProfile(hydrated);
          return hydrated;
        }
      }
    } catch (e) {
      console.error('Failed to parse saved student session:', e);
    }
    return null;
  });

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme !== null) {
        return savedTheme === 'true';
      }
    } catch (e) {}
    return true;
  });

  const route = useAppRoute();
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_UNLOCKED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const isAdminOpen = isAdminUnlocked && route.kind === 'admin';
  const [isAdminPasswordModalOpen, setIsAdminPasswordModalOpen] = useState<boolean>(false);
  const pendingAuthRedirectRef = useRef<string | null>(null);
  const preAdminPathRef = useRef<string>('/');

  // Initialize systemSettings from cached localStorage immediately for instant logo & branding rendering (0 Firestore reads)
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const persistentNotifications = loadCachedNotifications();
    try {
      const cached = localStorage.getItem(CACHED_SETTINGS_KEY);
      const rawSavedLogo = localStorage.getItem('raad_platform_logo_url') || '';
      const savedLogo = resolvePlatformLogoUrl(rawSavedLogo);
      if (rawSavedLogo.includes('7lrqlq')) {
        localStorage.removeItem('raad_platform_logo_url');
      }
      if (cached) {
        const parsed = JSON.parse(cached);
        const resolvedLogo = resolvePlatformLogoUrl(parsed?.logoUrl || savedLogo);
        if (resolvedLogo) {
          const img = new Image();
          img.src = resolvedLogo;
        }
        const resolvedNotifs = resolveNotificationsForSettings(parsed?.notifications, {
          persist: true,
        });
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          logoUrl: resolvedLogo,
          notifications: resolvedNotifs.length > 0 ? resolvedNotifs : persistentNotifications,
        };
      }
      if (savedLogo) {
        const img = new Image();
        img.src = savedLogo;
        return { ...DEFAULT_SETTINGS, logoUrl: savedLogo, notifications: persistentNotifications };
      }
    } catch (e) {}
    return { ...DEFAULT_SETTINGS, logoUrl: DEFAULT_PLATFORM_LOGO_URL, notifications: persistentNotifications };
  });

  // Initialize courses from cached localStorage immediately (cover images load lazily on demand)
  const [courses, setCourses] = useState<CourseItem[]>(() => loadCachedCourses());

  // Preloaded sections, resources & content items so entering any course is instantaneous (0ms)
  const [sections, setSections] = useState<SectionItem[]>(() => loadCachedSections());
  const [resources, setResources] = useState<ResourceItem[]>(() => loadCachedResources());
  const [contentItems, setContentItems] = useState<ContentItem[]>(() => loadCachedContentItems());

  const [activeCourseId, setActiveCourseId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ACTIVE_COURSE_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (route.kind === 'course' && route.courseId) {
      setActiveCourseId(route.courseId);
      try {
        sessionStorage.setItem(ACTIVE_COURSE_STORAGE_KEY, route.courseId);
      } catch {}
    }
  }, [route]);

  const activeCourse = useMemo<CourseItem | null>(() => {
    if (!currentUser) return null;
    if (route.kind === 'course') {
      return (
        courses.find((c) => c.id === route.courseId) ||
        courses.find((c) => c.id === activeCourseId) ||
        courses[0] ||
        null
      );
    }
    const isCourseSubRoute =
      route.kind === 'features' ||
      route.kind === 'results' ||
      route.kind === 'stats' ||
      route.kind === 'folders' ||
      route.kind === 'exam';
    const isCourseCertRoute =
      route.kind === 'certificate' &&
      (() => {
        try {
          return sessionStorage.getItem(CERTIFICATE_ORIGIN_KEY) === 'course';
        } catch {
          return false;
        }
      })();
    if (isCourseSubRoute || isCourseCertRoute) {
      if (activeCourseId) {
        const matched = courses.find((c) => c.id === activeCourseId);
        if (matched) return matched;
      }
      const enrolledMatch = courses.find((c) => (currentUser.enrolledCourseIds || []).includes(c.id));
      return enrolledMatch || courses[0] || null;
    }
    return null;
  }, [currentUser, route, courses, activeCourseId]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogAvailabilityStatus>(() =>
    getCatalogAvailabilityStatus()
  );
  const [isCatalogSettled, setIsCatalogSettled] = useState<boolean>(() =>
    getCatalogAvailabilityStatus().hasRealData
  );
  const [isRetryingCatalog, setIsRetryingCatalog] = useState<boolean>(false);
  const hasInstantLocalBootCache = (() => {
    try {
      return Boolean(localStorage.getItem(CACHED_SETTINGS_KEY) && getCatalogAvailabilityStatus().hasRealData);
    } catch {
      return false;
    }
  })();
  const [showSplashScreen, setShowSplashScreen] = useState<boolean>(() => !hasInstantLocalBootCache);
  const [isSplashFading, setIsSplashFading] = useState<boolean>(false);
  const [splashProgress, setSplashProgress] = useState<number>(hasInstantLocalBootCache ? 100 : 25);
  const splashTimersRef = useRef<number[]>([]);
  const splashSequenceIdRef = useRef<number>(0);
  const inFlightSettingsFetchRef = useRef<Promise<SystemSettings | null> | null>(null);
  const inFlightProfileFetchRef = useRef<Map<string, Promise<void>>>(new Map());
  const isLoggingOutRef = useRef<boolean>(false);
  const authEpochRef = useRef<number>(0);

  const normalizeSystemSettings = (
    fetched: Partial<SystemSettings> & { updatedAt?: string },
    options: { isAuthoritativeRemote?: boolean } = {}
  ): SystemSettings => {
    const mergedFeatures: FeaturesConfig = {
      telegramMainGroupUrl:
        fetched.features?.telegramMainGroupUrl ||
        DEFAULT_SETTINGS.features?.telegramMainGroupUrl ||
        'https://t.me/raad_qiyas_main',
      telegramDiscussionGroupUrl:
        fetched.features?.telegramDiscussionGroupUrl ||
        DEFAULT_SETTINGS.features?.telegramDiscussionGroupUrl ||
        'https://t.me/raad_qiyas_discussion',
      topAchieversUrl:
        fetched.features?.topAchieversUrl ||
        fetched.topAchieversUrl ||
        DEFAULT_SETTINGS.topAchieversUrl ||
        '',
      isDiagnosticEnabled: fetched.features?.isDiagnosticEnabled ?? true,
      isFriendsChallengeEnabled: fetched.features?.isFriendsChallengeEnabled ?? true,
    };
    const mergedIntroLesson: IntroLessonConfig = {
      isActive: fetched.introLesson?.isActive ?? true,
      title:
        fetched.introLesson?.title ||
        DEFAULT_SETTINGS.introLesson?.title ||
        'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
      videoUrl: fetched.introLesson?.videoUrl || DEFAULT_SETTINGS.introLesson?.videoUrl || '',
      description: fetched.introLesson?.description || DEFAULT_SETTINGS.introLesson?.description,
    };
    const resolvedNotifications = resolveNotificationsForSettings(fetched.notifications, {
      remoteUpdatedAt: fetched.updatedAt,
      isAuthoritativeRemote: options.isAuthoritativeRemote,
      persist: true,
    });
    return {
      ...DEFAULT_SETTINGS,
      ...fetched,
      logoUrl: resolvePlatformLogoUrl(fetched.logoUrl),
      followUsUrl: fetched.followUsUrl || DEFAULT_SETTINGS.followUsUrl || '',
      topAchieversUrl:
        fetched.topAchieversUrl ||
        fetched.features?.topAchieversUrl ||
        DEFAULT_SETTINGS.topAchieversUrl ||
        '',
      notifications: resolvedNotifications,
      features: mergedFeatures,
      introLesson: mergedIntroLesson,
      authImages: {
        landingHeroImageUrl: fetched.authImages?.landingHeroImageUrl || '',
        loginStudioImageUrl: fetched.authImages?.loginStudioImageUrl || '',
        loginCardBannerUrl: fetched.authImages?.loginCardBannerUrl || '',
        loginBackgroundImageUrl: fetched.authImages?.loginBackgroundImageUrl || '',
        loginLogoUrl:
          fetched.authImages?.loginLogoUrl && !fetched.authImages.loginLogoUrl.includes('7lrqlq')
            ? fetched.authImages.loginLogoUrl
            : '',
        updatedAt: fetched.authImages?.updatedAt,
      },
    };
  };

  const applyFreshSystemSettings = (
    fetched: Partial<SystemSettings> & { updatedAt?: string },
    options: { isAuthoritativeRemote?: boolean } = {}
  ): SystemSettings => {
    const updated = normalizeSystemSettings(fetched, options);
    setSystemSettings(updated);
    try {
      localStorage.setItem(CACHED_SETTINGS_KEY, JSON.stringify(updated));
      if (updated.logoUrl) {
        localStorage.setItem('raad_platform_logo_url', updated.logoUrl);
      }
    } catch {}
    if (updated.logoUrl) {
      const img = new Image();
      img.src = updated.logoUrl;
    }
    const authImgs = updated.authImages;
    if (authImgs) {
      [
        authImgs.landingHeroImageUrl,
        authImgs.loginStudioImageUrl,
        authImgs.loginCardBannerUrl,
        authImgs.loginBackgroundImageUrl,
        authImgs.loginLogoUrl,
      ]
        .filter((u): u is string => Boolean(u && u.trim()))
        .forEach((url) => {
          const preload = new Image();
          preload.src = url;
        });
    }
    return updated;
  };

  const fetchLatestGlobalSettingsFromServer = async (
    timeoutMs = 2400,
    force = false
  ): Promise<SystemSettings | null> => {
    if (!force && isSettingsCacheFresh()) {
      void syncNotificationsFromServerFallback({ emit: true });
      return null;
    }
    if (isQuotaExceededActive()) {
      await syncNotificationsFromServerFallback({ emit: true });
      return null;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

    if (!force && inFlightSettingsFetchRef.current) {
      return inFlightSettingsFetchRef.current;
    }

    const runFetch = (async (): Promise<SystemSettings | null> => {
      try {
        const settingsRef = doc(db, 'system_settings', 'global');
        const snap = await Promise.race([
          (force ? getDocFromServer(settingsRef) : getDoc(settingsRef)).catch(async () => {
            const hasCached = (() => {
              try {
                return Boolean(localStorage.getItem(CACHED_SETTINGS_KEY));
              } catch {
                return false;
              }
            })();
            if (!hasCached) {
              return getDoc(settingsRef);
            }
            return null;
          }),
          new Promise<null>((resolve) => {
            window.setTimeout(() => resolve(null), timeoutMs);
          }),
        ]);

        if (snap) {
          if (!snap.exists()) {
            if (!isQuotaExceededActive()) {
              void seedInitialPlatformData();
            }
            await syncNotificationsFromServerFallback({ emit: true });
            return null;
          }
          markSettingsSynced();
          const data = snap.data() as Partial<SystemSettings> & { updatedAt?: string };
          const isAuthoritative = !snap.metadata?.fromCache;
          const applied = applyFreshSystemSettings(data, { isAuthoritativeRemote: isAuthoritative });
          if (isAuthoritative && applied.notifications && applied.notifications.length > 0) {
            pushServerNotificationsSnapshotSilent({ notifications: applied.notifications });
          }
          await syncNotificationsFromServerFallback({ emit: true });
          return applied;
        }
        await syncNotificationsFromServerFallback({ emit: true });
      } catch (err) {
        reportFirestoreListenerError(err, OperationType.GET, 'system_settings/global');
        await syncNotificationsFromServerFallback({ emit: true });
      }
      return null;
    })().finally(() => {
      inFlightSettingsFetchRef.current = null;
    });

    inFlightSettingsFetchRef.current = runFetch;
    return runFetch;
  };

  const preloadImageUrl = (url?: string, timeoutMs = 1400): Promise<void> => {
    if (!url || typeof url !== 'string' || !url.trim()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const img = new Image();
      img.onload = done;
      img.onerror = done;
      img.src = url;
      window.setTimeout(done, timeoutMs);
    });
  };

  const clearSplashTimers = () => {
    splashTimersRef.current.forEach((id) => window.clearTimeout(id));
    splashTimersRef.current = [];
  };

  const runEntryPreloadSequence = async (userId?: string | null) => {
    const seqId = ++splashSequenceIdRef.current;
    clearSplashTimers();

    const hasCachedReady = (() => {
      try {
        return Boolean(localStorage.getItem(CACHED_SETTINGS_KEY) && getCatalogAvailabilityStatus().hasRealData);
      } catch {
        return false;
      }
    })();

    if (hasCachedReady || isAdminOpen) {
      setShowSplashScreen(false);
      setIsSplashFading(false);
      setSplashProgress(100);
    } else {
      setShowSplashScreen(true);
      setIsSplashFading(false);
      setSplashProgress(25);
    }

    const startedAt = Date.now();
    const lowEnd = isLowEndDevice();
    const MIN_SPLASH_MS = hasCachedReady || isAdminOpen ? 0 : lowEnd ? 180 : 280;
    const MAX_PRELOAD_WAIT_MS = lowEnd ? 1800 : 2400;

    const preloadWork = async () => {
      // Check server for newest settings, notifications & catalog version without blocking cached opens
      const [freshSettings] = await Promise.all([
        fetchLatestGlobalSettingsFromServer(2000),
        syncNotificationsFromServerFallback({ emit: true }),
        checkAndSyncNewerServerCatalog(false),
      ]);
      if (seqId !== splashSequenceIdRef.current) return;

      const resolvedLogo = freshSettings?.logoUrl || systemSettings.logoUrl || '';
      const resolvedCatalogVersion =
        freshSettings?.catalogUpdatedAt ?? systemSettings.catalogUpdatedAt;

      if (!hasCachedReady) {
        setSplashProgress(55);
      }

      if (resolvedLogo && !hasCachedReady) {
        await preloadImageUrl(resolvedLogo, 600);
      }

      if (seqId !== splashSequenceIdRef.current) return;
      if (!hasCachedReady) {
        setSplashProgress(75);
      }

      if (userId) {
        try {
          const [catalogSnap] = await Promise.all([
            syncCatalogFromFirestore({
              remoteVersion: resolvedCatalogVersion,
              includeContent: true,
            }),
            ensureStudentFoldersLoaded(userId).catch(() => {}),
          ]);

          if (seqId !== splashSequenceIdRef.current) return;
          if (catalogSnap) {
            const hydratedCourses = hydrateCoursesWithPersistedCovers(catalogSnap.courses);
            setCourses(hydratedCourses);
            setSections(catalogSnap.sections);
            setResources(catalogSnap.resources);
            setContentItems(catalogSnap.contentItems);
            setSplashProgress(90);

            if (!lowEnd && !hasCachedReady) {
              await Promise.all(
                hydratedCourses.slice(0, 3).map((c) => preloadImageUrl(c.imageUrl, 500))
              );
            }
          }
        } catch {}
      } else if (!hasCachedReady) {
        setSplashProgress(90);
      }
    };

    if (hasCachedReady || isAdminOpen) {
      // Run background sync silently without delaying UI rendering
      void preloadWork();
      return;
    }

    await Promise.race([
      preloadWork(),
      new Promise<void>((resolve) => {
        const capId = window.setTimeout(resolve, MAX_PRELOAD_WAIT_MS);
        splashTimersRef.current.push(capId);
      }),
    ]);

    if (seqId !== splashSequenceIdRef.current) return;

    const elapsed = Date.now() - startedAt;
    const remainingMin = Math.max(0, MIN_SPLASH_MS - elapsed);
    if (remainingMin > 0) {
      await new Promise<void>((resolve) => {
        const minId = window.setTimeout(resolve, remainingMin);
        splashTimersRef.current.push(minId);
      });
    }

    if (seqId !== splashSequenceIdRef.current) return;
    setSplashProgress(100);

    const fadeTimer = window.setTimeout(() => {
      if (seqId !== splashSequenceIdRef.current) return;
      setIsSplashFading(true);
      const hideTimer = window.setTimeout(() => {
        if (seqId !== splashSequenceIdRef.current) return;
        setShowSplashScreen(false);
        setIsSplashFading(false);
      }, 200);
      splashTimersRef.current.push(hideTimer);
    }, 60);
    splashTimersRef.current.push(fadeTimer);
  };

  useEffect(() => {
    applyPerformanceModeClass();
    void runEntryPreloadSequence(currentUser?.id);
    return () => {
      clearSplashTimers();
    };
  }, []);

  // Flush pending queued writes silently when connection returns (no background Firestore reads on tab switch)
  useEffect(() => {
    const detachAutoSync = attachAutoFirestoreSync();
    if (!isQuotaExceededActive() && getPendingSyncCount() > 0) {
      void flushPendingFirestoreSync();
    }
    return () => {
      detachAutoSync();
    };
  }, []);

  const platformSyncVersionsRef = useRef({
    catalogVersion: 0,
    notificationsVersion: 0,
    coversVersion: 0,
  });

  useEffect(() => {
    void syncCourseCoversFromServerFallback().then(() => {
      setCourses((prev) => hydrateCoursesWithPersistedCovers(prev));
    });
    return subscribeCourseCoversUpdated(() => {
      setCourses((prev) => hydrateCoursesWithPersistedCovers(prev));
    });
  }, []);

  useEffect(() => {
    return subscribeNotificationsUpdated((updatedList) => {
      setSystemSettings((prev) => {
        const next = { ...prev, notifications: updatedList };
        try {
          localStorage.setItem(CACHED_SETTINGS_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    });
  }, []);

  // Zero-Firestore real-time cross-device sync (SSE + throttled focus check) for course covers, notifications & catalog content
  useEffect(() => {
    let cancelled = false;
    let lastFocusCheckAt = 0;

    const applyPlatformSyncPayload = (payload: any) => {
      if (cancelled || !payload || typeof payload !== 'object') return;
      const nextCatalogVer = Number(payload.catalogVersion) || 0;
      const nextNotifVer = Number(payload.notificationsVersion) || 0;
      const nextCoversVer = Number(payload.coversVersion) || 0;

      if (nextNotifVer > platformSyncVersionsRef.current.notificationsVersion) {
        platformSyncVersionsRef.current.notificationsVersion = nextNotifVer;
        void syncNotificationsFromServerFallback({ emit: true });
      }

      if (nextCoversVer > platformSyncVersionsRef.current.coversVersion) {
        platformSyncVersionsRef.current.coversVersion = nextCoversVer;
        void syncCourseCoversFromServerFallback().then(() => {
          if (!cancelled) {
            setCourses((prev) => hydrateCoursesWithPersistedCovers(prev));
          }
        });
      }

      if (nextCatalogVer > platformSyncVersionsRef.current.catalogVersion) {
        platformSyncVersionsRef.current.catalogVersion = nextCatalogVer;
        void checkAndSyncNewerServerCatalog(true).then((snap) => {
          if (cancelled || !snap) return;
          setCourses(hydrateCoursesWithPersistedCovers(snap.courses));
          setSections(snap.sections);
          setResources(snap.resources);
          setContentItems(snap.contentItems);
        });
      }
    };

    let eventSource: EventSource | null = null;
    let focusListenersAttached = false;
    let expressPlatformSyncAvailable = false;

    const checkMetaOnFocus = () => {
      if (cancelled || !expressPlatformSyncAvailable || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusCheckAt < 12_000) return;
      lastFocusCheckAt = now;

      fetch('/api/platform-sync/meta', { method: 'GET', cache: 'no-store' })
        .then((r) => {
          const ctype = r.headers.get('content-type') || '';
          if (!r.ok || !ctype.includes('application/json')) return null;
          return r.json();
        })
        .then((data) => {
          if (data?.ok) applyPlatformSyncPayload(data);
        })
        .catch(() => {});
    };

    // Probe Express platform-sync endpoint once; only attach SSE + focus polling when Express server exists (Preview)
    fetch('/api/platform-sync/meta', { method: 'GET', cache: 'no-store' })
      .then((r) => {
        const ctype = r.headers.get('content-type') || '';
        if (!r.ok || !ctype.includes('application/json')) return null;
        return r.json();
      })
      .then((data) => {
        if (cancelled || !data?.ok) return;
        expressPlatformSyncAvailable = true;
        applyPlatformSyncPayload(data);

        try {
          if (typeof EventSource !== 'undefined') {
            eventSource = new EventSource('/api/platform-sync/events');
            eventSource.onmessage = (ev) => {
              if (cancelled) return;
              try {
                const payload = JSON.parse(ev.data || '{}');
                applyPlatformSyncPayload(payload);
              } catch {}
            };
            eventSource.onerror = () => {
              if (eventSource && eventSource.readyState === EventSource.CLOSED) {
                try {
                  eventSource.close();
                } catch {}
              }
            };
          }
        } catch {}

        window.addEventListener('focus', checkMetaOnFocus);
        document.addEventListener('visibilitychange', checkMetaOnFocus);
        focusListenersAttached = true;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
      if (focusListenersAttached) {
        window.removeEventListener('focus', checkMetaOnFocus);
        document.removeEventListener('visibilitychange', checkMetaOnFocus);
      }
    };
  }, []);

  useEffect(() => {
    return subscribeCatalogStatus((status) => {
      setCatalogStatus(status);
      if (status.hasRealData) {
        setIsCatalogSettled(true);
      }
    });
  }, []);

  // Connect to Firestore system_settings ONLY after login/Admin using TTL-cached one-time getDoc (eliminates constant onSnapshot & duplicate testConnection read)
  useEffect(() => {
    if (!currentUser?.id && !isAdminOpen) return;
    void fetchLatestGlobalSettingsFromServer(2400, false);
  }, [currentUser?.id, isAdminOpen]);

  // Smart cached sync for courses, sections, resources & content_items:
  // Only reads Firestore when user is logged in AND cache is empty, expired, or admin updated catalogUpdatedAt
  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;

    syncCatalogFromFirestore({
      remoteVersion: systemSettings.catalogUpdatedAt,
      includeContent: true,
    })
      .then((snapshot) => {
        if (cancelled) return;
        const hydratedCourses = hydrateCoursesWithPersistedCovers(snapshot.courses);
        setCourses(hydratedCourses);
        setSections(snapshot.sections);
        setResources(snapshot.resources);
        setContentItems(snapshot.contentItems);

        const lowEnd = isLowEndDevice();
        const coverTargets = lowEnd ? hydratedCourses.slice(0, 3) : hydratedCourses;
        coverTargets.forEach((c) => {
          if (c.imageUrl) {
            void cacheCourseCoverAssets(c.id, c.imageUrl, { version: c.imageVersion });
            if (!lowEnd) {
              const img = new Image();
              img.referrerPolicy = 'no-referrer';
              img.src = c.imageUrl;
            }
          }
        });
      })
      .finally(() => {
        if (!cancelled) {
          setCatalogStatus(getCatalogAvailabilityStatus());
          setIsCatalogSettled(true);
        }
      });

    const unsubLocalCatalog = subscribeCatalogUpdated((snapshot) => {
      if (cancelled) return;
      setCourses(hydrateCoursesWithPersistedCovers(snapshot.courses));
      setSections(snapshot.sections);
      setResources(snapshot.resources);
      setContentItems(snapshot.contentItems);
    });

    return () => {
      cancelled = true;
      unsubLocalCatalog();
    };
  }, [currentUser?.id, systemSettings.catalogUpdatedAt]);

  const handleRetryCatalogSync = async () => {
    if (isRetryingCatalog) return;
    setIsRetryingCatalog(true);
    try {
      await prepareFirestoreRetryProbe();
      const freshSettings = await fetchLatestGlobalSettingsFromServer(2400, true);
      const snapshot = await syncCatalogFromFirestore({
        force: true,
        remoteVersion: freshSettings?.catalogUpdatedAt ?? systemSettings.catalogUpdatedAt,
        includeContent: true,
      });
      if (snapshot) {
        setCourses(hydrateCoursesWithPersistedCovers(snapshot.courses));
        setSections(snapshot.sections);
        setResources(snapshot.resources);
        setContentItems(snapshot.contentItems);
      }
      setCatalogStatus(getCatalogAvailabilityStatus());
    } finally {
      setIsCatalogSettled(true);
      setIsRetryingCatalog(false);
    }
  };

  const isWaitingForCatalogDueToQuota = Boolean(
    isCatalogSettled &&
      !catalogStatus.hasRealData &&
      catalogStatus.quotaBlocked
  );

  // Sync platform logo to browser favicon and shortcuts across all browsers
  useEffect(() => {
    const rawLogo = resolvePlatformLogoUrl(systemSettings.logoUrl);
    try {
      localStorage.setItem('raad_platform_logo_url', rawLogo);
      if (rawLogo === DEFAULT_PLATFORM_LOGO_URL) {
        return;
      }
      const iconLinks = document.querySelectorAll<HTMLLinkElement>("link[rel*='icon'], link[rel*='apple-touch-icon']");
      iconLinks.forEach((link) => {
        link.href = rawLogo;
      });
    } catch (e) {}
  }, [systemSettings.logoUrl]);

  // Sync current user document & preload course contents in real-time when logged in
  useEffect(() => {
    if (!currentUser?.id) return;
    const uid = currentUser.id;
    const activeEpoch = authEpochRef.current;

    const verifyLifecycle = async () => {
      const lifecycle = await checkStudentLifecycle({
        userId: uid,
        email: currentUser.email,
        telegramId: currentUser.telegramId,
      });
      if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch) return;
      const isDeletedHere =
        lifecycle.status === 'permanently_banned' ||
        (lifecycle.status === 'normal_deleted' &&
          parseIsoTimestampMs(currentUser.createdAt) <= (lifecycle.deletedAt || 0));
      if (isDeletedHere) {
        await wipeAllClientDataForDeletedStudent(currentUser);
        await performFullBrowserLogoutCleanup();
      }
    };
    void verifyLifecycle();

    const handleLifecycleEvent = () => {
      void verifyLifecycle();
    };
    const handleLocalStudentUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<{ student?: StudentUser; students?: StudentUser[] }>;
      const updated =
        customEv.detail?.student?.id === uid
          ? customEv.detail.student
          : customEv.detail?.students?.find((s) => s.id === uid);
      if (updated) {
        if (updated.isDeleted) {
          void wipeAllClientDataForDeletedStudent(updated).then(() => performFullBrowserLogoutCleanup());
          return;
        }
        const syncedLocal = mergeUserWithPersistentEnrollments(updated);
        savePersistentStudentProfile(syncedLocal);
        setCurrentUser(syncedLocal);
        try {
          localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(syncedLocal));
          localStorage.setItem('raad_student_session', JSON.stringify(syncedLocal));
        } catch {}
        if (syncedLocal.telegramId) {
          saveCachedTelegramUser(syncedLocal);
        }
      }
    };
    const handleLocalSettingsUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<Partial<SystemSettings>>;
      if (customEv.detail) {
        applyFreshSystemSettings(customEv.detail);
      }
    };

    window.addEventListener(STUDENT_LIFECYCLE_UPDATED_EVENT, handleLifecycleEvent);
    window.addEventListener('raad-students-updated', handleLocalStudentUpdate);
    window.addEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);

    const fetchAndApplyStudentProfile = async (targetUid: string, force = false): Promise<void> => {
      if (!targetUid || targetUid.startsWith('tg_')) return;
      if (!force && isUserProfileCacheFresh(targetUid)) {
        return;
      }
      if (isQuotaExceededActive()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const existingPromise = inFlightProfileFetchRef.current.get(targetUid);
      if (!force && existingPromise) {
        await existingPromise;
        return;
      }

      const task = (async () => {
        try {
          const docSnap = await Promise.race([
            getDoc(doc(db, 'users', targetUid)),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2600)),
          ]);
          if (!docSnap || isLoggingOutRef.current || authEpochRef.current !== activeEpoch) {
            return;
          }
          markUserProfileSynced(targetUid);

          if (!docSnap.exists()) {
            if (docSnap.metadata.fromCache) return;
            const lifecycle = checkLocalStudentLifecycle({
              userId: targetUid,
              email: currentUser.email,
              telegramId: currentUser.telegramId,
            });
            const createdMs = parseIsoTimestampMs(currentUser.createdAt);
            const isBrandNewSelfHeal =
              lifecycle.status === 'ok' &&
              createdMs > 0 &&
              Date.now() - createdMs < 8_000;
            if (isBrandNewSelfHeal) {
              void runResilientFirestoreWrite(
                () => setDoc(doc(db, 'users', targetUid), currentUser, { merge: true }),
                OperationType.WRITE,
                `users/${targetUid}`,
                1200
              );
              return;
            }
            void wipeAllClientDataForDeletedStudent(currentUser).then(() =>
              performFullBrowserLogoutCleanup()
            );
            return;
          }

          const rawRemote = docSnap.data() as Partial<StudentUser>;
          if (
            rawRemote?.isDeleted &&
            isBanDocEffectiveAfterReset({
              deletedAt: rawRemote.deletedAt,
              keptBannedAfterReset: rawRemote.keptBannedAfterReset,
            })
          ) {
            void wipeAllClientDataForDeletedStudent(currentUser).then(() =>
              performFullBrowserLogoutCleanup()
            );
            return;
          }

          const updated = normalizeStudentPostBanReset({ id: docSnap.id, ...rawRemote } as StudentUser);
          const lifecycle = checkLocalStudentLifecycle({
            userId: updated.id,
            email: updated.email,
            telegramId: updated.telegramId,
          });
          if (
            lifecycle.status === 'permanently_banned' ||
            (lifecycle.status === 'normal_deleted' &&
              parseIsoTimestampMs(updated.createdAt) <= (lifecycle.deletedAt || 0))
          ) {
            void wipeAllClientDataForDeletedStudent(updated).then(() =>
              performFullBrowserLogoutCleanup()
            );
            return;
          }

          const savedLocal = getSavedThemeForUser(targetUid);
          const remoteColor = normalizeThemeColor(updated.preferredThemeColor);

          let resolvedColor: CourseThemeColor;
          if (savedLocal) {
            resolvedColor = savedLocal;
          } else if (remoteColor) {
            resolvedColor = remoteColor;
            saveThemeForUser(targetUid, remoteColor);
          } else {
            resolvedColor = 'default';
          }

          const rawUser: StudentUser = {
            ...updated,
            preferredThemeColor: resolvedColor,
          };
          const mergedUser = mergeUserWithPersistentEnrollments(rawUser);
          savePersistentStudentProfile(mergedUser);

          const remoteEnrolledCount = Array.isArray(rawRemote.enrolledCourseIds)
            ? rawRemote.enrolledCourseIds.length
            : 0;
          if ((mergedUser.enrolledCourseIds?.length || 0) > remoteEnrolledCount) {
            const extraCourses = mergedUser.enrolledCourseIds || [];
            const res = await runResilientFirestoreWrite(
              () =>
                setDoc(
                  doc(db, 'users', targetUid),
                  { enrolledCourseIds: arrayUnion(...extraCourses) },
                  { merge: true }
                ),
              OperationType.UPDATE,
              `users/${targetUid}`,
              1200
            );
            if (!res.synced) {
              queuePendingUserPatch({ userId: targetUid, enrolledCourseIds: extraCourses });
            }
          }

          setCurrentUser(mergedUser);
          setCourseThemeColor(resolvedColor);
          try {
            localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(mergedUser));
            localStorage.setItem('raad_student_session', JSON.stringify(mergedUser));
          } catch (e) {}
          if (mergedUser.telegramId) {
            saveCachedTelegramUser(mergedUser);
            clearTelegramUserPendingSync(mergedUser.telegramId);
          }
        } catch (error) {
          reportFirestoreListenerError(error, OperationType.GET, `users/${targetUid}`);
        } finally {
          inFlightProfileFetchRef.current.delete(targetUid);
        }
      })();

      inFlightProfileFetchRef.current.set(targetUid, task);
      await task;
    };

    if (!uid.startsWith('tg_') && !isUserProfileCacheFresh(uid)) {
      void fetchAndApplyStudentProfile(uid, false);
    }

    return () => {
      window.removeEventListener(STUDENT_LIFECYCLE_UPDATED_EVENT, handleLifecycleEvent);
      window.removeEventListener('raad-students-updated', handleLocalStudentUpdate);
      window.removeEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
    };
  }, [currentUser?.id]);

  // Listen to immediate local Admin settings updates even when not logged in as a student (e.g. testing/Admin exit)
  useEffect(() => {
    const handleLocalSettingsUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<Partial<SystemSettings>>;
      if (customEv.detail) {
        applyFreshSystemSettings(customEv.detail);
      }
    };
    window.addEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
    return () => {
      window.removeEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
    };
  }, []);

  // Border Radius Preference (100% localStorage + CSS classes, scoped per user)
  const [borderRadiusStyle, setBorderRadiusStyle] = useState<BorderRadiusStyle>(() => {
    const initial = loadSavedBorderRadiusStyle(currentUser?.id);
    applyBorderRadiusStyleToDocument(initial);
    return initial;
  });

  useEffect(() => {
    setBorderRadiusStyle(loadSavedBorderRadiusStyle(currentUser?.id));
  }, [currentUser?.id]);

  useEffect(() => {
    applyBorderRadiusStyleToDocument(borderRadiusStyle);
  }, [borderRadiusStyle]);

  const handleSelectBorderRadiusStyle = (style: BorderRadiusStyle) => {
    const applied = saveAndApplyBorderRadiusStyle(style, currentUser?.id);
    setBorderRadiusStyle(applied);
  };

  // Sync dark / light theme to document HTML element & localStorage
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, String(isDarkMode));
    } catch (e) {}

    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  // Auth & Admin Route Guards: protect deep links when logged out and restore intended route after login
  useEffect(() => {
    if (route.kind !== 'admin') {
      preAdminPathRef.current = route.pathname;
    }

    if (route.kind === 'admin') {
      if (!isAdminUnlocked && !isAdminPasswordModalOpen) {
        setIsAdminPasswordModalOpen(true);
      }
      return;
    }

    if (!currentUser) {
      if (
        route.kind === 'courses' ||
        route.kind === 'course' ||
        route.kind === 'features' ||
        route.kind === 'results' ||
        route.kind === 'stats' ||
        route.kind === 'folders' ||
        route.kind === 'exam' ||
        route.kind === 'certificate'
      ) {
        pendingAuthRedirectRef.current = route.pathname;
        navigateTo('/login', { replace: true });
      }
    } else if (route.kind === 'login' || route.kind === 'signup') {
      const target = pendingAuthRedirectRef.current || '/';
      pendingAuthRedirectRef.current = null;
      navigateTo(target, { replace: true });
    }
  }, [currentUser, route, isAdminUnlocked, isAdminPasswordModalOpen]);

  const handleSecretTriggerAdmin = () => {
    if (isAdminUnlocked) {
      navigateTo('/admin');
      return;
    }
    setIsAdminPasswordModalOpen(true);
  };

  const handleAdminSuccess = () => {
    splashSequenceIdRef.current += 1;
    clearSplashTimers();
    setShowSplashScreen(false);
    setIsSplashFading(false);
    setIsAdminPasswordModalOpen(false);
    setIsAdminUnlocked(true);
    try {
      sessionStorage.setItem(ADMIN_UNLOCKED_STORAGE_KEY, 'true');
    } catch {}
    if (route.kind !== 'admin') {
      navigateTo('/admin');
    }
  };

  // Clear Firebase Auth IndexedDB persistence safely without touching permanent Firestore database
  const clearAuthIndexedDb = async () => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return;
    try {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        try {
          const req = window.indexedDB.deleteDatabase('firebaseLocalStorageDb');
          req.onsuccess = finish;
          req.onerror = finish;
          req.onblocked = finish;
          setTimeout(finish, 300);
        } catch {
          finish();
        }
      });
    } catch {}
  };

  // Full Logout & Session Wipe (0 Firestore reads/writes; clears browser session only, never permanent DB data)
  const performFullBrowserLogoutCleanup = async () => {
    authEpochRef.current += 1;
    isLoggingOutRef.current = true;

    // 1. Immediately transition React state back to Landing / Auth screen
    splashSequenceIdRef.current += 1;
    clearSplashTimers();
    setShowSplashScreen(false);
    setIsSplashFading(false);
    setCourseThemeColor('default');
    setActiveCourseId(null);
    setIsAdminUnlocked(false);
    setCurrentUser(null);

    // 2. Preserve public UI display preferences, lifecycle registry & surviving student folders
    let preservedDarkTheme: string | null = null;
    let preservedLogoUrl: string | null = null;
    let preservedLifecycle: string | null = null;
    const preservedPersistentEntries: Array<[string, string]> = [];
    const PERSISTENT_PREFIXES = [
      PERSISTENT_STORAGE_PREFIX,
      PERSISTENT_NOTIFICATIONS_KEY,
      CACHED_SETTINGS_KEY,
      UNIFIED_CATALOG_KEY,
      CACHED_COURSES_KEY,
      CACHED_SECTIONS_KEY,
      CACHED_RESOURCES_KEY,
      CACHED_CONTENT_ITEMS_KEY,
      COURSE_COVERS_STORAGE_KEY,
      'raad_catalog_cache_meta',
      'raad_platform_seeder_initialized',
      'raad_settings_fetched_at_v1',
      'raad_pending_firestore_sync_v1',
      'raad_read_notifications_',
      'raad_cached_folders_',
      'raad_cached_folder_questions_',
      'raad_deleted_folder_questions_',
      'raad_deleted_folder_ids_',
      'raad_folders_meta_',
      'raad_mistakes_folder_map_',
      'raad_exam_date_',
      'raad_student_exam_date_',
      'raad_student_exam_start_',
      'raad_student_course_theme_',
      'raad_student_custom_theme_hex_',
      'raad_platform_background_theme_',
      'raad_platform_custom_bg_hex_',
      'raad_platform_border_radius_',
      'raad_cached_admin_students',
      'raad_persist_admin_students_v1',
      'raad_persist_students_count_v1',
      'raad_cached_admin_students_at',
      'raad_last_firestore_users_count_v1',
      'raad_cached_admin_users_count_checked_at_v1',
      'raad_admin_students_pinned_v1',
      'raad_admin_students_dir_loaded_v1',
      'raad_cached_admin_exam_attempts',
    ];
    try {
      preservedDarkTheme = localStorage.getItem(THEME_STORAGE_KEY);
      preservedLogoUrl = localStorage.getItem('raad_platform_logo_url');
      preservedLifecycle = localStorage.getItem('raad_student_lifecycle_local_v1');
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && PERSISTENT_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          const val = localStorage.getItem(key);
          if (val !== null) {
            preservedPersistentEntries.push([key, val]);
          }
        }
      }
    } catch {}

    // 3. Wipe auth/session localStorage, sessionStorage, and un-scoped theme fallback keys
    try {
      localStorage.clear();
      sessionStorage.clear();
      if (preservedDarkTheme !== null) {
        localStorage.setItem(THEME_STORAGE_KEY, preservedDarkTheme);
      }
      if (preservedLogoUrl) {
        localStorage.setItem('raad_platform_logo_url', preservedLogoUrl);
      }
      if (preservedLifecycle) {
        localStorage.setItem('raad_student_lifecycle_local_v1', preservedLifecycle);
      }
      preservedPersistentEntries.forEach(([key, val]) => {
        try {
          localStorage.setItem(key, val);
        } catch {}
      });
    } catch {}

    clearStudentFoldersMemoryCache();
    clearExamAttemptsMemoryCache();

    try {
      if (typeof window !== 'undefined') {
        navigateTo('/', { replace: true });
        resetHistoryBoundary();
        window.scrollTo({ top: 0 });
      }
    } catch {}

    // 4. Terminate Firebase Authentication session on server & browser IndexedDB (0 Firestore reads/writes)
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Firebase Auth signOut notice:', err);
    }
    await clearAuthIndexedDb();
  };

  // Guard Firebase Auth state changes: NEVER auto-login after logout or when no valid active session exists
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        // No active Firebase Auth user -> do NOT auto-login
        return;
      }
      // If a stale Firebase Auth token lingers while the local session was cleared/logged out, revoke it silently (0 Firestore reads)
      if (isLoggingOutRef.current || !hasValidStoredStudentSession()) {
        setCurrentUser(null);
        setActiveCourseId(null);
        void signOut(auth).catch(() => {});
        void clearAuthIndexedDb();
      }
    });

    return () => {
      unsubAuth();
    };
  }, []);

  // Student explicit logout: full signOut(auth) + full browser session/cache wipe + instant redirect to Landing/Login
  const handleStudentLogout = () => {
    void performFullBrowserLogoutCleanup();
  };

  // Student login success: enter Courses Portal immediately while syncing fresh catalog/settings/folders in background
  const handleStudentLoginSuccess = (user: StudentUser) => {
    isLoggingOutRef.current = false;
    authEpochRef.current += 1;
    const savedLocal = getSavedThemeForUser(user.id);
    const remoteColor = normalizeThemeColor(user.preferredThemeColor);
    const resolvedColor: CourseThemeColor = savedLocal || remoteColor || 'default';

    const persistentMerged = mergeUserWithPersistentEnrollments(user);
    const syncedUser: StudentUser = {
      ...persistentMerged,
      preferredThemeColor: resolvedColor,
    };
    savePersistentStudentProfile(syncedUser);
    pushStudentToServerDirectorySilent(syncedUser);

    try {
      localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(syncedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(syncedUser));
    } catch (e) {}
    if (syncedUser.telegramId) {
      saveCachedTelegramUser(syncedUser);
    }

    // Mark profile cache fresh since AuthView just loaded/verified this student document (avoids immediate duplicate getDoc)
    markUserProfileSynced(syncedUser.id);

    const incomingEnrollCount = Array.isArray(user.enrolledCourseIds) ? user.enrolledCourseIds.length : 0;
    const syncedEnrollCount = Array.isArray(syncedUser.enrolledCourseIds)
      ? syncedUser.enrolledCourseIds.length
      : 0;
    if (syncedEnrollCount > incomingEnrollCount) {
      if (!syncedUser.id.startsWith('tg_')) {
        void runResilientFirestoreWrite(
          () =>
            setDoc(
              doc(db, 'users', syncedUser.id),
              { enrolledCourseIds: arrayUnion(...(syncedUser.enrolledCourseIds || [])) },
              { merge: true }
            ),
          OperationType.UPDATE,
          `users/${syncedUser.id}`,
          1200
        ).then((res) => {
          if (!res.synced) {
            queuePendingUserPatch({
              userId: syncedUser.id,
              enrolledCourseIds: syncedUser.enrolledCourseIds || [],
            });
          }
        });
      }
      if (syncedUser.telegramId) {
        fetch('/api/telegram/resolve-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            telegramId: syncedUser.telegramId,
            user: syncedUser,
          }),
        }).catch(() => {});
      }
    }
    saveThemeForUser(user.id, resolvedColor);

    if (resolvedColor === 'black') {
      setIsDarkMode(true);
    }

    // Cancel any splash overlay and transition immediately to the student main portal
    splashSequenceIdRef.current += 1;
    clearSplashTimers();
    setShowSplashScreen(false);
    setIsSplashFading(false);

    setCurrentUser(syncedUser);
    setActiveCourseId(null);
    setCourseThemeColor(resolvedColor);
    try {
      sessionStorage.removeItem(ACTIVE_COURSE_STORAGE_KEY);
      sessionStorage.removeItem('raad_active_exam_session_v1');
      sessionStorage.removeItem('raad_pending_exam_start_v1');
    } catch {}
    const redirectTarget = pendingAuthRedirectRef.current || '/';
    pendingAuthRedirectRef.current = null;
    if (route.kind === 'login' || route.kind === 'signup' || redirectTarget !== '/') {
      navigateTo(redirectTarget, { replace: true });
    }

    // Non-blocking background sync for latest settings, notifications, catalog, folders, and theme preference
    const activeEpoch = authEpochRef.current;
    void (async () => {
      try {
        const [freshSettings] = await Promise.all([
          fetchLatestGlobalSettingsFromServer(2400).catch(() => null),
          syncNotificationsFromServerFallback({ emit: true }).catch(() => null),
        ]);
        if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch) return;

        const resolvedCatalogVersion =
          freshSettings?.catalogUpdatedAt ?? systemSettings.catalogUpdatedAt;

        const [catalogSnap] = await Promise.all([
          syncCatalogFromFirestore({
            remoteVersion: resolvedCatalogVersion,
            includeContent: true,
          }).catch(() => null),
          ensureStudentFoldersLoaded(syncedUser.id).catch(() => {}),
        ]);

        if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch || !catalogSnap) return;
        setCourses(hydrateCoursesWithPersistedCovers(catalogSnap.courses));
        setSections(catalogSnap.sections);
        setResources(catalogSnap.resources);
        setContentItems(catalogSnap.contentItems);
      } catch {}
    })();
  };

  const [isEditDisplayNameOpen, setIsEditDisplayNameOpen] = useState(false);
  const [isEditAvatarOpen, setIsEditAvatarOpen] = useState(false);

  const persistUpdatedStudentProfile = async (
    updatedUser: StudentUser,
    firestorePatchFields: Record<string, unknown>
  ) => {
    savePersistentStudentProfile(updatedUser);
    pushStudentToServerDirectorySilent(updatedUser);
    setCurrentUser(updatedUser);

    try {
      localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(updatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(updatedUser));
      window.dispatchEvent(new CustomEvent('raad-students-updated'));
    } catch {}

    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramId: updatedUser.telegramId,
          user: updatedUser,
        }),
      }).catch(() => {});
    }

    if (!updatedUser.id.startsWith('tg_')) {
      const writeRes = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'users', updatedUser.id),
            {
              ...firestorePatchFields,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
        OperationType.UPDATE,
        `users/${updatedUser.id}`,
        6000
      );
      if (!writeRes.synced) {
        queuePendingUserPatch({
          userId: updatedUser.id,
          fields: {
            ...firestorePatchFields,
            updatedAt: new Date().toISOString(),
          },
        });
      }
    }
  };

  const handleSaveStudentDisplayName = async (newName: string) => {
    if (!currentUser) return;
    const cleaned = newName.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    const updatedUser: StudentUser = {
      ...currentUser,
      name: cleaned,
      hasCustomDisplayName: true,
    };
    await persistUpdatedStudentProfile(updatedUser, {
      name: cleaned,
      hasCustomDisplayName: true,
    });
    setIsEditDisplayNameOpen(false);
  };

  const handleSaveStudentAvatar = async (payload: { photoUrl: string; avatarUrl: string }) => {
    if (!currentUser) return;
    const updatedUser: StudentUser = {
      ...currentUser,
      photoUrl: payload.photoUrl,
      avatarUrl: payload.avatarUrl,
    };
    await persistUpdatedStudentProfile(updatedUser, {
      photoUrl: payload.photoUrl,
      avatarUrl: payload.avatarUrl,
    });
    setIsEditAvatarOpen(false);
  };

  // Course activation handler (persists per account across reload & logout/re-login without auto-entering the course)
  const handleActivateCourse = async (courseId: string) => {
    if (!currentUser) return;
    const updatedCourseIds = addAccountEnrolledCourse(currentUser, courseId);
    const updatedUser: StudentUser = {
      ...currentUser,
      enrolledCourseIds: updatedCourseIds,
    };

    savePersistentStudentProfile(updatedUser);
    pushStudentToServerDirectorySilent(updatedUser);
    setCurrentUser(updatedUser);

    try {
      localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(updatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(updatedUser));
    } catch (e) {}

    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramId: updatedUser.telegramId,
          user: updatedUser,
        }),
      }).catch(() => {});
    }

    if (!currentUser.id.startsWith('tg_')) {
      const res = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'users', currentUser.id),
            { enrolledCourseIds: arrayUnion(...updatedCourseIds) },
            { merge: true }
          ),
        OperationType.UPDATE,
        `users/${currentUser.id}`,
        1500
      );
      if (!res.synced) {
        queuePendingUserPatch({
          userId: currentUser.id,
          enrolledCourseIds: updatedCourseIds,
        });
      }
    }
  };

  const [courseThemeColor, setCourseThemeColor] = useState<CourseThemeColor>(() => {
    if (currentUser?.id) {
      const savedForUser = getSavedThemeForUser(currentUser.id);
      if (savedForUser) return savedForUser;
      const normalizedUserColor = normalizeThemeColor(currentUser.preferredThemeColor);
      if (normalizedUserColor) return normalizedUserColor;
      return 'default';
    }
    try {
      const saved = localStorage.getItem(COURSE_THEME_STORAGE_KEY);
      const normalizedSaved = normalizeThemeColor(saved);
      if (normalizedSaved) {
        return normalizedSaved;
      }
    } catch (e) {}
    return 'default';
  });

  // Sync preferredThemeColor if user changes, never discarding saved per-user preference
  useEffect(() => {
    if (currentUser?.id) {
      const savedLocal = getSavedThemeForUser(currentUser.id);
      const userColor: CourseThemeColor = savedLocal
        || normalizeThemeColor(currentUser.preferredThemeColor)
        || 'default';
      setCourseThemeColor(userColor);
      saveThemeForUser(currentUser.id, userColor);
    } else {
      setCourseThemeColor('default');
    }
  }, [currentUser?.id]);

  const [customThemeHex, setCustomThemeHex] = useState<string>(() =>
    loadSavedCustomThemeHex(currentUser?.id)
  );

  const [backgroundTheme, setBackgroundTheme] = useState<PortalBackgroundTheme>(() =>
    loadSavedBackgroundTheme(currentUser?.id)
  );
  const [customBackgroundHex, setCustomBackgroundHex] = useState<string>(() =>
    loadSavedCustomBackgroundHex(currentUser?.id)
  );

  useEffect(() => {
    setBackgroundTheme(loadSavedBackgroundTheme(currentUser?.id));
    setCustomBackgroundHex(loadSavedCustomBackgroundHex(currentUser?.id));
    const savedCustomHex = loadSavedCustomThemeHex(currentUser?.id);
    if (currentUser?.preferredCustomThemeHex) {
      setCustomThemeHex(normalizeThemeHex(currentUser.preferredCustomThemeHex, savedCustomHex));
    } else {
      setCustomThemeHex(savedCustomHex);
    }
  }, [currentUser?.id]);

  const handleSelectBackgroundTheme = (theme: PortalBackgroundTheme) => {
    const saved = saveBackgroundTheme(theme, currentUser?.id);
    setBackgroundTheme(saved);
  };

  const handleSelectCustomBackgroundHex = (hex: string) => {
    const saved = saveCustomBackgroundHex(hex, currentUser?.id);
    setCustomBackgroundHex(saved);
  };

  // Apply charcoal/black mode globally when student's active theme is 'black'
  useEffect(() => {
    const isAllBlack = Boolean(currentUser && !isAdminOpen && courseThemeColor === 'black');
    document.documentElement.classList.toggle('theme-black', isAllBlack);
  }, [currentUser, isAdminOpen, courseThemeColor]);

  const handleSelectCourseThemeColor = (color: CourseThemeColor) => {
    const previousColor = courseThemeColor;
    setCourseThemeColor(color);
    saveThemeForUser(currentUser?.id, color);

    if (color === 'black') {
      setIsDarkMode(true);
    }

    if (currentUser?.id && previousColor !== color) {
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, preferredThemeColor: color };
        try {
          localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });
    }
  };

  const handleSelectCustomThemeHex = (hex: string) => {
    const normalized = saveCustomThemeHex(hex, currentUser?.id);
    setCustomThemeHex(normalized);
    setCourseThemeColor('custom');
    saveThemeForUser(currentUser?.id, 'custom');

    if (currentUser?.id) {
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          preferredThemeColor: 'custom' as CourseThemeColor,
          preferredCustomThemeHex: normalized,
        };
        try {
          localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });
    }
  };

  const handleSelectCourse = (course: CourseItem) => {
    setActiveCourseId(course.id);
    try {
      sessionStorage.setItem(ACTIVE_COURSE_STORAGE_KEY, course.id);
    } catch {}
    navigateTo(getCourseRoutePath(course.id));
  };

  // Verify Telegram Login Widget redirect callback or global callback, falling back to localStorage if Firestore fails
  useEffect(() => {
    const verifyAndLogin = async (tgPayload: any) => {
      if (!tgPayload?.id) return;
      const tgIdStr = String(tgPayload.id).trim();
      const fullName =
        [tgPayload.first_name, tgPayload.last_name].filter(Boolean).join(' ').trim() ||
        (tgPayload.username ? String(tgPayload.username).trim() : '') ||
        `طالب_${tgIdStr}`;
      const username = tgPayload.username ? String(tgPayload.username).trim() : '';
      const photoUrl = tgPayload.photo_url ? String(tgPayload.photo_url).trim() : '';

      const localLifecycle = checkLocalStudentLifecycle({ telegramId: tgIdStr });
      if (localLifecycle.status === 'permanently_banned') {
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
        return;
      }
      const isLocalNormalDeleted = localLifecycle.status === 'normal_deleted';
      if (isLocalNormalDeleted) {
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
      }

      if (tgPayload.hash && tgPayload.auth_date) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2800);
        try {
          const resp = await fetch('/api/telegram/verify-widget', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(tgPayload),
            signal: controller.signal,
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && data?.ok && data?.verified && data?.user) {
            clearTelegramUserPendingSync(tgIdStr);
            handleStudentLoginSuccess(data.user as StudentUser);
            return;
          }
          if (resp.status === 403 || (resp.status === 401 && data?.reason === 'signature_mismatch')) {
            return;
          }
        } catch {
        } finally {
          window.clearTimeout(timer);
        }
      }

      const lifecycle = await Promise.race([
        checkStudentLifecycle({ telegramId: tgIdStr }),
        new Promise<typeof localLifecycle>((resolve) =>
          window.setTimeout(() => resolve(localLifecycle), 600)
        ),
      ]);
      if (lifecycle.status === 'permanently_banned') {
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
        return;
      }
      const isNormalDeleted = lifecycle.status === 'normal_deleted';
      if (isNormalDeleted) {
        await wipeAllClientDataForDeletedStudent({ telegramId: tgIdStr });
      }

      // Fallback immediately with received Telegram fields + localStorage session
      const rawCached = isNormalDeleted ? null : getCachedTelegramUser(tgIdStr);
      const existingCached =
        rawCached && isNormalDeleted && parseIsoTimestampMs(rawCached.createdAt) <= (lifecycle.deletedAt || 0)
          ? null
          : rawCached;
      if (existingCached?.isDeleted) return;
      const fallbackUser = buildFallbackTelegramUser({
        telegramId: tgIdStr,
        name: fullName,
        username,
        photoUrl,
        existing: existingCached,
        forceFresh: isNormalDeleted || !existingCached,
      });
      try {
        localStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(fallbackUser));
        localStorage.setItem('raad_student_session', JSON.stringify(fallbackUser));
      } catch {}
      saveCachedTelegramUser(fallbackUser);
      markTelegramUserPendingSync(fallbackUser);
      handleStudentLoginSuccess(fallbackUser);
    };

    if (pendingTelegramRedirectRef.current) {
      const payload = pendingTelegramRedirectRef.current;
      pendingTelegramRedirectRef.current = null;
      void verifyAndLogin(payload);
    }

    (window as any).onTelegramAuth = (tgUser: any) => {
      void verifyAndLogin(tgUser);
    };
  }, []);

  const themeCssVars = useMemo(() => {
    const effective = getEffectiveCourseTheme(courseThemeColor, systemSettings.activeTheme, customThemeHex);
    const hex = courseThemeColor === 'black' ? '#cbd5e1' : effective.primary || '#2563eb';
    const clean = hex.replace('#', '');
    let r = 37;
    let g = 99;
    let b = 235;
    if (clean.length === 6) {
      const parsedR = parseInt(clean.slice(0, 2), 16);
      const parsedG = parseInt(clean.slice(2, 4), 16);
      const parsedB = parseInt(clean.slice(4, 6), 16);
      if (!Number.isNaN(parsedR) && !Number.isNaN(parsedG) && !Number.isNaN(parsedB)) {
        r = parsedR;
        g = parsedG;
        b = parsedB;
      }
    }
    return {
      '--raad-theme-primary': hex,
      '--raad-theme-border-hover': `rgba(${r}, ${g}, ${b}, 0.65)`,
      '--raad-theme-glow': `rgba(${r}, ${g}, ${b}, 0.28)`,
      '--raad-theme-glow-soft': `rgba(${r}, ${g}, ${b}, 0.16)`,
    } as React.CSSProperties;
  }, [courseThemeColor, customThemeHex, systemSettings.activeTheme]);

  return (
    <DialectProvider>
      <div
        style={themeCssVars}
        className={isDarkMode ? 'dark min-h-screen bg-[#09090b] text-white w-full max-w-full overflow-x-hidden' : 'light min-h-screen bg-white text-slate-900 w-full max-w-full overflow-x-hidden'}
        dir="rtl"
      >
      {/* If Admin Panel is open */}
      {isAdminOpen ? (
        <AdminPanel
          systemSettings={systemSettings}
          isDarkMode={isDarkMode}
          toggleDarkMode={toggleDarkMode}
          onExit={() => {
            setIsAdminUnlocked(false);
            try {
              sessionStorage.removeItem(ADMIN_UNLOCKED_STORAGE_KEY);
            } catch {}
            navigateTo(preAdminPathRef.current || '/', { replace: true });
          }}
        />
      ) : currentUser ? (
        (() => {
          const accessLock = getStudentAccessLockState(currentUser, systemSettings);
          if (accessLock) {
            return (
              <PlatformAccessLockScreen
                lockState={accessLock}
                currentUser={currentUser}
                systemSettings={systemSettings}
                isDarkMode={isDarkMode}
                onLogout={handleStudentLogout}
                onSecretTriggerAdmin={handleSecretTriggerAdmin}
              />
            );
          }
          return !activeCourse ? (
            /* Student Courses Portal (واجهة الكورسات) */
            <ErrorBoundary fallbackTitle="واجهة الكورسات">
              <CoursesPortal
                  currentUser={currentUser}
                  courses={isWaitingForCatalogDueToQuota ? [] : courses}
                  systemSettings={systemSettings}
                  isDarkMode={isDarkMode}
                  toggleDarkMode={toggleDarkMode}
                  onLogout={handleStudentLogout}
                  onEditDisplayName={() => setIsEditDisplayNameOpen(true)}
                  onEditAvatar={() => setIsEditAvatarOpen(true)}
                  onSecretTriggerAdmin={handleSecretTriggerAdmin}
                  onActivateCourse={handleActivateCourse}
                  onSelectCourse={handleSelectCourse}
                  isWaitingForCatalogDueToQuota={isWaitingForCatalogDueToQuota}
                  isRetryingCatalog={isRetryingCatalog}
                  onRetryCatalogSync={handleRetryCatalogSync}
                  currentThemeColor={courseThemeColor}
                  onSelectThemeColor={handleSelectCourseThemeColor}
                  customThemeHex={customThemeHex}
                  onSelectCustomThemeHex={handleSelectCustomThemeHex}
                  borderRadiusStyle={borderRadiusStyle}
                  onSelectBorderRadiusStyle={handleSelectBorderRadiusStyle}
                  backgroundTheme={backgroundTheme}
                  onSelectBackgroundTheme={handleSelectBackgroundTheme}
                  customBackgroundHex={customBackgroundHex}
                  onSelectCustomBackgroundHex={handleSelectCustomBackgroundHex}
                />
            </ErrorBoundary>
          ) : (
            /* Student Main Course Platform */
            <ErrorBoundary fallbackTitle="تنبيه في المنصة">
              <StudentHome
                  currentUser={currentUser}
                  onLogout={handleStudentLogout}
                  onEditDisplayName={() => setIsEditDisplayNameOpen(true)}
                  onEditAvatar={() => setIsEditAvatarOpen(true)}
                  systemSettings={systemSettings}
                  isDarkMode={isDarkMode}
                  toggleDarkMode={toggleDarkMode}
                  onSecretTriggerAdmin={handleSecretTriggerAdmin}
                  activeCourse={activeCourse}
                  onBackToCourses={() => {
                    setActiveCourseId(null);
                    try {
                      sessionStorage.removeItem(ACTIVE_COURSE_STORAGE_KEY);
                    } catch {}
                    navigateTo('/courses');
                  }}
                  isWaitingForCatalogDueToQuota={isWaitingForCatalogDueToQuota}
                  isRetryingCatalog={isRetryingCatalog}
                  onRetryCatalogSync={handleRetryCatalogSync}
                  currentThemeColor={courseThemeColor}
                  onSelectThemeColor={handleSelectCourseThemeColor}
                  customThemeHex={customThemeHex}
                  onSelectCustomThemeHex={handleSelectCustomThemeHex}
                  borderRadiusStyle={borderRadiusStyle}
                  onSelectBorderRadiusStyle={handleSelectBorderRadiusStyle}
                  backgroundTheme={backgroundTheme}
                  customBackgroundHex={customBackgroundHex}
                  preloadedSections={sections}
                  preloadedResources={resources}
                  preloadedContentItems={contentItems}
              />
            </ErrorBoundary>
          );
        })()
      ) : (
        /* If not logged in: Login and Sign Up View */
        <AuthView
          onSuccessAuth={handleStudentLoginSuccess}
          isDarkMode={isDarkMode}
          toggleDarkMode={toggleDarkMode}
          systemSettings={systemSettings}
          onSecretTriggerAdmin={handleSecretTriggerAdmin}
        />
      )}

      {/* Student Display Name & Profile Avatar Modals */}
      {currentUser && !isAdminOpen && (
        <>
          <EditDisplayNameModal
            isOpen={isEditDisplayNameOpen}
            currentUser={currentUser}
            isDarkMode={isDarkMode}
            onSave={handleSaveStudentDisplayName}
            onClose={() => setIsEditDisplayNameOpen(false)}
          />
          <EditAvatarModal
            isOpen={isEditAvatarOpen}
            currentUser={currentUser}
            isDarkMode={isDarkMode}
            onSave={handleSaveStudentAvatar}
            onClose={() => setIsEditAvatarOpen(false)}
          />
        </>
      )}

      {/* Secret 7-Clicks Admin Password Modal */}
      {isAdminPasswordModalOpen && (
        <AdminPasswordModal
          isOpen={isAdminPasswordModalOpen}
          onClose={() => {
            setIsAdminPasswordModalOpen(false);
            if (route.kind === 'admin' && !isAdminUnlocked) {
              navigateBack('/');
            }
          }}
          onSuccess={handleAdminSuccess}
        />
      )}

      {/* Platform Startup & Preload Splash Screen */}
      {showSplashScreen && !isAdminOpen && (
        <PlatformSplashScreen
          logoUrl={systemSettings.logoUrl}
          primaryColor={systemSettings.activeTheme?.primary || '#059669'}
          isDarkMode={isDarkMode}
          isFadingOut={isSplashFading}
          progress={splashProgress}
        />
      )}
      </div>
    </DialectProvider>
  );
}
