import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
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
  AttachmentsPlacement,
  ExamSystemType,
  StudyBookmarkEntry,
} from './types';
import {
  loadSavedAttachmentsPlacement,
  saveAttachmentsPlacement,
} from './utils/attachmentsPlacement';
import { ExamThemeMode } from './utils/examThemePreference';
import { mergeStudyBookmarks } from './utils/studyProgressBookmark';
import {
  db,
  auth,
  seedInitialPlatformData,
  DEFAULT_SETTINGS,
  DEFAULT_PLATFORM_LOGO_URL,
  resolveLandingHeroImageUrl,
  resolveLoginStudioImageUrl,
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
  clearPendingUserEnrollments,
  flushPendingFirestoreSync,
  getPendingCatalogState,
  getPendingSyncCount,
  getPendingSystemSettingsPatch,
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
  CURRENT_EXAM_PURGE_VERSION,
  executeOneTimePlatformExamPurge,
  stripAllExamsFromLocalStorageOnce,
} from './utils/examPurgeMigration';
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
  clearAllLifecycleRegistriesLocal,
  wipeAllClientDataForDeletedStudent,
} from './utils/studentAccountLifecycle';
import {
  PERSISTENT_STORAGE_PREFIX,
  addAccountEnrolledCourse,
  loadAccountEnrolledCoursesFromIdb,
  mergeUserWithPersistentProfile,
  persistStudentsCountFloor,
  pushStudentToServerDirectorySilent,
  saveAccountEnrolledCourses,
  savePersistentStudentProfile,
  wipeAllAdminStudentsCachesCompletely,
} from './utils/studentPersistenceFallback';
import {
  STUDENT_SESSION_KEY,
  clearStudentActiveSessionOnly,
  clearStudentActiveSessionOnlyAsync,
  hasExpectedActiveSession,
  readStudentSessionSync,
  restoreStudentSessionFromIdb,
  saveStudentSessionDurable,
  wasExplicitLogoutPerformed,
} from './utils/studentSessionStore';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlatformSplashScreen } from './components/PlatformSplashScreen';
import {
  PlatformAccessLockScreen,
  getStudentAccessLockState,
} from './components/PlatformAccessLockScreen';
import { applyPerformanceModeClass, isLowEndDevice } from './utils/performanceMode';
import { triggerThrottledAppVersionCheck } from './utils/appVersionSync';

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
  PORTAL_BACKGROUND_STORAGE_KEY,
  PORTAL_CUSTOM_BG_HEX_KEY,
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

function resolvePreferredThemeColorForUser(user?: Partial<StudentUser> | null): CourseThemeColor {
  if (!user?.id) {
    try {
      const saved = localStorage.getItem(COURSE_THEME_STORAGE_KEY);
      const normalizedSaved = normalizeThemeColor(saved);
      if (normalizedSaved) return normalizedSaved;
    } catch {}
    return 'default';
  }
  const remoteColor = normalizeThemeColor(user.preferredThemeColor);
  const localColor = getSavedThemeForUser(user.id);
  if (remoteColor && remoteColor !== 'default') return remoteColor;
  if (localColor && localColor !== 'default') return localColor;
  return remoteColor || localColor || 'default';
}

function applyDocumentThemeVarsSync(params: {
  color: CourseThemeColor;
  customHex?: string;
  defaultTheme: SystemSettings['activeTheme'];
  isDarkMode: boolean;
  hasUser: boolean;
  isAdminOpen: boolean;
}): void {
  if (typeof document === 'undefined') return;
  const { color, customHex, defaultTheme, isDarkMode, hasUser, isAdminOpen } = params;
  const effectiveDark = hasUser && !isAdminOpen && color === 'black' ? true : isDarkMode;
  const root = document.documentElement;
  root.classList.toggle('dark', effectiveDark);
  root.classList.toggle('light', !effectiveDark);
  root.classList.toggle('theme-black', Boolean(hasUser && !isAdminOpen && color === 'black'));

  const effective = getEffectiveCourseTheme(color, defaultTheme, customHex);
  const hex = color === 'black' ? '#cbd5e1' : effective.primary || '#2563eb';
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
  root.style.setProperty('--raad-theme-primary', hex);
  root.style.setProperty('--raad-theme-border-hover', `rgba(${r}, ${g}, ${b}, 0.65)`);
  root.style.setProperty('--raad-theme-glow', `rgba(${r}, ${g}, ${b}, 0.28)`);
  root.style.setProperty('--raad-theme-glow-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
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

function getCachedStudentsResetAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Number(parsed?.studentsResetAt) || 0;
  } catch {
    return 0;
  }
}

function isSessionStaleOrBanned(user: Partial<StudentUser> | null): boolean {
  ensureLegacyBansResetOnce();
  if (!user || typeof user !== 'object' || !user.id) return true;
  const resetAt = getCachedStudentsResetAt();
  if (resetAt > 0) {
    const createdMs = parseIsoTimestampMs(user.createdAt);
    if (createdMs > 0 && createdMs <= resetAt) {
      return true;
    }
  }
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
  if (typeof window === 'undefined' || wasExplicitLogoutPerformed()) return false;
  try {
    const parsed = readStudentSessionSync();
    if (!parsed) return false;
    return !isSessionStaleOrBanned(parsed);
  } catch {
    return false;
  }
}

export default function App() {
  const pendingTelegramRedirectRef = useRef<TelegramRedirectPayload | null>(extractPendingTelegramRedirectPayload());
  const [isVerifyingTelegramRedirect, setIsVerifyingTelegramRedirect] = useState<boolean>(() =>
    Boolean(pendingTelegramRedirectRef.current)
  );

  const [currentUser, setCurrentUser] = useState<StudentUser | null>(() => {
    // Saved session in localStorage (0 Firestore reads on page reload)
    try {
      const parsed = readStudentSessionSync();
      if (parsed && parsed.id) {
        if (isSessionStaleOrBanned(parsed)) {
          clearStudentActiveSessionOnly();
          return null;
        }
        const hydrated = mergeUserWithPersistentProfile(parsed);
        saveStudentSessionDurable(hydrated);
        return hydrated;
      }
    } catch (e) {
      console.error('Failed to parse saved student session:', e);
    }
    return null;
  });

  const [isRestoringIdbSession, setIsRestoringIdbSession] = useState<boolean>(() => {
    if (typeof window === 'undefined' || wasExplicitLogoutPerformed()) return false;
    return !readStudentSessionSync();
  });
  const isRestoringIdbSessionRef = useRef<boolean>(isRestoringIdbSession);
  isRestoringIdbSessionRef.current = isRestoringIdbSession;

  // IndexedDB safety fallback: if localStorage was evicted/cleared without explicit logout, restore session seamlessly (0 Firestore reads)
  useEffect(() => {
    if (currentUser) {
      if (isRestoringIdbSession) {
        setIsRestoringIdbSession(false);
      }
      return;
    }
    let cancelled = false;
    void restoreStudentSessionFromIdb()
      .then((restored) => {
        if (cancelled || !restored || isLoggingOutRef.current) return;
        if (isSessionStaleOrBanned(restored)) {
          void clearStudentActiveSessionOnlyAsync();
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/admin')) {
            navigateTo('/login', { replace: true });
          }
          return;
        }
        const hydrated = mergeUserWithPersistentProfile(restored);
        saveStudentSessionDurable(hydrated);
        setCurrentUser(hydrated);
      })
      .finally(() => {
        if (!cancelled) {
          setIsRestoringIdbSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (currentUser?.id) {
      const initialColor = resolvePreferredThemeColorForUser(currentUser);
      if (initialColor === 'black') return true;
      if (typeof currentUser.preferredDarkMode === 'boolean') {
        return currentUser.preferredDarkMode;
      }
    }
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
  const [isEditDisplayNameOpen, setIsEditDisplayNameOpen] = useState<boolean>(false);
  const [isEditAvatarOpen, setIsEditAvatarOpen] = useState<boolean>(false);
  const pendingAuthRedirectRef = useRef<string | null>(null);
  const preAdminPathRef = useRef<string>('/');

  // Initialize systemSettings from cached localStorage immediately for instant logo & branding rendering (0 Firestore reads)
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const persistentNotifications = loadCachedNotifications();
    try {
      const cached = localStorage.getItem(CACHED_SETTINGS_KEY);
      const rawSavedLogo = localStorage.getItem('raad_platform_logo_url') || '';
      const savedLogo = resolvePlatformLogoUrl(rawSavedLogo);
      if (
        rawSavedLogo &&
        (rawSavedLogo.includes('7lrqlq') ||
          rawSavedLogo.includes('/icon-512.png') ||
          rawSavedLogo.includes('/icon-192.png') ||
          rawSavedLogo.includes('favicon.svg'))
      ) {
        localStorage.setItem('raad_platform_logo_url', DEFAULT_PLATFORM_LOGO_URL);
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

  // Initialize courses from cached localStorage immediately (with persisted covers hydrated)
  const [courses, setCourses] = useState<CourseItem[]>(() =>
    hydrateCoursesWithPersistedCovers(loadCachedCourses())
  );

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
      return (
        Boolean(readStudentSessionSync()) ||
        Boolean(localStorage.getItem(CACHED_SETTINGS_KEY) && getCatalogAvailabilityStatus().hasRealData)
      );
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
  const lastStudentFocusSyncAtRef = useRef<number>(0);
  const prefsSyncTimerRef = useRef<number | null>(null);
  const pendingPrefsPatchRef = useRef<Record<string, any>>({});
  const pendingPrefsUserRef = useRef<StudentUser | null>(null);
  const isLoggingOutRef = useRef<boolean>(false);
  const authEpochRef = useRef<number>(0);

  const normalizeSystemSettings = (
    fetched: Partial<SystemSettings> & { updatedAt?: string },
    options: { isAuthoritativeRemote?: boolean } = {}
  ): SystemSettings => {
    let cachedLocal: (Partial<SystemSettings> & { updatedAt?: string }) | null = null;
    try {
      const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
      if (raw) cachedLocal = JSON.parse(raw);
    } catch {}

    const parseTimeMs = (v: unknown): number => {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (typeof v === 'string' && v.trim()) {
        const ms = Date.parse(v);
        if (Number.isFinite(ms)) return ms;
      }
      return 0;
    };

    const fetchedTs = parseTimeMs(fetched.updatedAt);
    const localTs = parseTimeMs(cachedLocal?.updatedAt);
    // CRITICAL ANTI-ROLLBACK GUARD: Authoritative remote Firestore data MUST ALWAYS win over stale localStorage (especially platform lock state, logo, and catalog version).
    const preferLocalOverStaleRemote =
      options.isAuthoritativeRemote !== true &&
      Boolean(cachedLocal) &&
      localTs > 0 &&
      (fetchedTs === 0 || localTs > fetchedTs) &&
      options.isAuthoritativeRemote !== undefined;

    const pendingLocalPatch = getPendingSystemSettingsPatch();
    const pendingPatchTs = parseTimeMs(pendingLocalPatch?.updatedAt);
    const hasNewerPendingSettings =
      Boolean(pendingLocalPatch) && (fetchedTs === 0 || pendingPatchTs >= fetchedTs);
    const pendingObj = (pendingLocalPatch || {}) as Partial<SystemSettings>;

    const effectiveSource: Partial<SystemSettings> & { updatedAt?: string } =
      hasNewerPendingSettings
        ? { ...(cachedLocal || {}), ...fetched, ...pendingObj }
        : preferLocalOverStaleRemote && cachedLocal
        ? { ...fetched, ...cachedLocal }
        : { ...(cachedLocal || {}), ...fetched };

    if (options.isAuthoritativeRemote === true) {
      if (!hasNewerPendingSettings || pendingObj.isPlatformLocked === undefined) {
        if (typeof fetched.isPlatformLocked === 'boolean') {
          effectiveSource.isPlatformLocked = fetched.isPlatformLocked;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.lockReason === undefined) {
        if (fetched.lockReason !== undefined) {
          effectiveSource.lockReason = fetched.lockReason;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.maintenanceStyle === undefined) {
        if (fetched.maintenanceStyle !== undefined) {
          effectiveSource.maintenanceStyle = fetched.maintenanceStyle;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.lockMessage === undefined) {
        if (fetched.lockMessage !== undefined) {
          effectiveSource.lockMessage = fetched.lockMessage;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.maintenanceMessage === undefined) {
        if (fetched.maintenanceMessage !== undefined) {
          effectiveSource.maintenanceMessage = fetched.maintenanceMessage;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.subscriptionMessage === undefined) {
        if (fetched.subscriptionMessage !== undefined) {
          effectiveSource.subscriptionMessage = fetched.subscriptionMessage;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.logoUrl === undefined) {
        if (fetched.logoUrl !== undefined) {
          effectiveSource.logoUrl = fetched.logoUrl;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.liveStream === undefined) {
        if (fetched.liveStream !== undefined) {
          effectiveSource.liveStream = fetched.liveStream;
        }
      }
      if (!hasNewerPendingSettings || pendingObj.announcement === undefined) {
        if (fetched.announcement !== undefined) {
          effectiveSource.announcement = fetched.announcement;
        }
      }
    }

    const mergedFeatures: FeaturesConfig = {
      telegramMainGroupUrl:
        effectiveSource.features?.telegramMainGroupUrl ||
        DEFAULT_SETTINGS.features?.telegramMainGroupUrl ||
        'https://t.me/raad_qiyas_main',
      telegramDiscussionGroupUrl:
        effectiveSource.features?.telegramDiscussionGroupUrl ||
        DEFAULT_SETTINGS.features?.telegramDiscussionGroupUrl ||
        'https://t.me/raad_qiyas_discussion',
      topAchieversUrl:
        effectiveSource.features?.topAchieversUrl ||
        effectiveSource.topAchieversUrl ||
        DEFAULT_SETTINGS.topAchieversUrl ||
        '',
      isDiagnosticEnabled: effectiveSource.features?.isDiagnosticEnabled ?? true,
      isFriendsChallengeEnabled: effectiveSource.features?.isFriendsChallengeEnabled ?? true,
    };
    const mergedIntroLesson: IntroLessonConfig = {
      isActive: effectiveSource.introLesson?.isActive ?? true,
      title:
        effectiveSource.introLesson?.title ||
        DEFAULT_SETTINGS.introLesson?.title ||
        'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
      videoUrl: effectiveSource.introLesson?.videoUrl || DEFAULT_SETTINGS.introLesson?.videoUrl || '',
      description: effectiveSource.introLesson?.description || DEFAULT_SETTINGS.introLesson?.description,
    };
    const resolvedNotifications = resolveNotificationsForSettings(fetched.notifications, {
      remoteUpdatedAt: fetched.updatedAt,
      isAuthoritativeRemote: options.isAuthoritativeRemote,
      persist: true,
    });

    const fetchedAuthTs = parseTimeMs(fetched.authImages?.updatedAt);
    const localAuthTs = parseTimeMs(cachedLocal?.authImages?.updatedAt);
    const chosenAuthImages =
      options.isAuthoritativeRemote !== true &&
      cachedLocal?.authImages &&
      localAuthTs > fetchedAuthTs &&
      options.isAuthoritativeRemote !== undefined
        ? cachedLocal.authImages
        : effectiveSource.authImages;

    const cleanLoginLogo =
      chosenAuthImages?.loginLogoUrl &&
      !chosenAuthImages.loginLogoUrl.includes('7lrqlq') &&
      !chosenAuthImages.loginLogoUrl.includes('/icon-512.png') &&
      !chosenAuthImages.loginLogoUrl.includes('/icon-192.png')
        ? chosenAuthImages.loginLogoUrl
        : '';

    const pendingCatalogNow = getPendingCatalogState();
    const hasPendingCatalogOps =
      pendingCatalogNow.docs.length > 0 ||
      pendingCatalogNow.deletes.length > 0 ||
      getPendingSyncCount() > 0;
    const resolvedCatalogUpdatedAt =
      options.isAuthoritativeRemote === true &&
      !hasPendingCatalogOps &&
      Number(effectiveSource.catalogUpdatedAt) > 0
        ? Number(effectiveSource.catalogUpdatedAt)
        : Math.max(
            Number(effectiveSource.catalogUpdatedAt) || 0,
            Number(cachedLocal?.catalogUpdatedAt) || 0
          ) || undefined;

    return {
      ...DEFAULT_SETTINGS,
      ...effectiveSource,
      catalogUpdatedAt: resolvedCatalogUpdatedAt,
      maintenanceStyle:
        effectiveSource.maintenanceStyle === 'not_found' ? 'not_found' : 'normal',
      logoUrl: resolvePlatformLogoUrl(effectiveSource.logoUrl),
      followUsUrl: effectiveSource.followUsUrl || DEFAULT_SETTINGS.followUsUrl || '',
      topAchieversUrl:
        effectiveSource.topAchieversUrl ||
        effectiveSource.features?.topAchieversUrl ||
        DEFAULT_SETTINGS.topAchieversUrl ||
        '',
      notifications: resolvedNotifications,
      features: mergedFeatures,
      introLesson: mergedIntroLesson,
      liveStream: {
        ...DEFAULT_SETTINGS.liveStream,
        ...(effectiveSource.liveStream || {}),
        color: effectiveSource.liveStream?.color === 'green' ? 'green' : 'red',
        targetCourseId: effectiveSource.liveStream?.targetCourseId || 'all',
        targetCourseTitle: effectiveSource.liveStream?.targetCourseTitle || '',
      },
      authImages: {
        landingHeroImageUrl: resolveLandingHeroImageUrl(chosenAuthImages?.landingHeroImageUrl),
        loginStudioImageUrl: resolveLoginStudioImageUrl(chosenAuthImages?.loginStudioImageUrl),
        loginCardBannerUrl: chosenAuthImages?.loginCardBannerUrl || '',
        loginBackgroundImageUrl: chosenAuthImages?.loginBackgroundImageUrl || '',
        loginLogoUrl: cleanLoginLogo,
        updatedAt: chosenAuthImages?.updatedAt,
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
    timeoutMs = 4500,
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

    if (inFlightSettingsFetchRef.current) {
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
          if ((Number(data?.examsPurgedVersion) || 0) < CURRENT_EXAM_PURGE_VERSION) {
            void executeOneTimePlatformExamPurge({
              knownRemotePurgedVersion: data?.examsPurgedVersion,
            }).then((didPurge) => {
              if (didPurge) {
                setContentItems((prev) =>
                  prev
                    .filter((it) => it && it.type !== 'exam')
                    .map((it) =>
                      it.type === 'video' && Array.isArray(it.linkedExamIds) && it.linkedExamIds.length > 0
                        ? { ...it, linkedExamIds: [] }
                        : it
                    )
                );
              }
            });
          } else {
            stripAllExamsFromLocalStorageOnce(false);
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
    const MIN_SPLASH_MS = hasCachedReady || isAdminOpen ? 0 : lowEnd ? 140 : 220;
    const MAX_PRELOAD_WAIT_MS = lowEnd ? 1250 : 1650;

    if (stripAllExamsFromLocalStorageOnce(false)) {
      setContentItems((prev) =>
        prev
          .filter((it) => it && it.type !== 'exam')
          .map((it) =>
            it.type === 'video' && Array.isArray(it.linkedExamIds) && it.linkedExamIds.length > 0
              ? { ...it, linkedExamIds: [] }
              : it
          )
      );
    }

    const preloadWork = async () => {
      // Check server for newest settings, notifications & catalog version without blocking cached opens
      const [freshSettings] = await Promise.all([
        fetchLatestGlobalSettingsFromServer(5500, true),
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
            setCourses(hydrateCoursesWithPersistedCovers(catalogSnap.courses));
            setSections(catalogSnap.sections);
            setResources(catalogSnap.resources);
            setContentItems(catalogSnap.contentItems);
            setSplashProgress(90);

            if (!lowEnd && !hasCachedReady) {
              await Promise.all(
                catalogSnap.courses.slice(0, 3).map((c) => preloadImageUrl(c.imageUrl, 500))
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
    settingsVersion: 0,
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
      const nextSettingsVer = Number(payload.settingsVersion) || 0;

      if (nextSettingsVer > platformSyncVersionsRef.current.settingsVersion) {
        platformSyncVersionsRef.current.settingsVersion = nextSettingsVer;
        const applyIfNotOlderThanLocal = (snapObj: any) => {
          if (!snapObj || typeof snapObj !== 'object') return;
          const snapUpdatedMs = Date.parse(String(snapObj.updatedAt || '')) || 0;
          let localUpdatedMs = 0;
          try {
            const raw = localStorage.getItem(CACHED_SETTINGS_KEY);
            if (raw) {
              const parsed = JSON.parse(raw);
              localUpdatedMs = Date.parse(String(parsed?.updatedAt || '')) || 0;
            }
          } catch {}
          if (snapUpdatedMs > 0 && localUpdatedMs > snapUpdatedMs) {
            return;
          }
          applyFreshSystemSettings(snapObj, { isAuthoritativeRemote: true });
        };
        if (payload.settingsSnapshot && typeof payload.settingsSnapshot === 'object') {
          applyIfNotOlderThanLocal(payload.settingsSnapshot);
        } else {
          fetch('/api/platform-sync/settings', { method: 'GET', cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (!cancelled && d?.ok && d.settings) {
                applyIfNotOlderThanLocal(d.settings);
              }
            })
            .catch(() => {});
        }
      }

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

  // Connect to Firestore system_settings ONLY after login/Admin or course entry using single forced getDocFromServer check (0 onSnapshot)
  useEffect(() => {
    if (!currentUser?.id && !isAdminOpen) return;
    void fetchLatestGlobalSettingsFromServer(4500, true);
  }, [currentUser?.id, isAdminOpen]);

  useEffect(() => {
    if (!currentUser?.id || route.kind !== 'course') return;
    if (isQuotaExceededActive()) return;
    const now = Date.now();
    if (now - lastStudentFocusSyncAtRef.current < 3_000) return;
    lastStudentFocusSyncAtRef.current = now;
    void fetchLatestGlobalSettingsFromServer(4500, true);
  }, [currentUser?.id, route.kind, route.kind === 'course' ? route.courseId : '']);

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
      const freshSettings = await fetchLatestGlobalSettingsFromServer(4500, true);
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

  // Persist active platform brand logo locally (browser tab favicon stays dedicated via index.html)
  useEffect(() => {
    const rawLogo = resolvePlatformLogoUrl(systemSettings.logoUrl);
    try {
      localStorage.setItem('raad_platform_logo_url', rawLogo);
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
        const isNormalDeleted = lifecycle.status === 'normal_deleted';
        await wipeAllClientDataForDeletedStudent(currentUser);
        await performFullBrowserLogoutCleanup({
          redirectTo: '/',
          forceLandingOnNextProtectedVisit: isNormalDeleted,
        });
      }
    };
    void verifyLifecycle();

    // Hydrate any enrollments saved in IndexedDB (0 Firestore reads unless new IDs found)
    void loadAccountEnrolledCoursesFromIdb(currentUser).then((idbCourseIds) => {
      if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch || idbCourseIds.length === 0) return;
      setCurrentUser((prev) => {
        if (!prev || prev.id !== uid) return prev;
        const currentSet = new Set(prev.enrolledCourseIds || []);
        const hasMissing = idbCourseIds.some((cid) => !currentSet.has(cid));
        if (!hasMissing) return prev;
        const mergedIds = Array.from(new Set([...(prev.enrolledCourseIds || []), ...idbCourseIds]));
        saveAccountEnrolledCourses(prev, mergedIds);
        const updatedWithIdb: StudentUser = {
          ...prev,
          enrolledCourseIds: mergedIds,
        };
        saveStudentSessionDurable(updatedWithIdb);
        if (!uid.startsWith('tg_') && !isQuotaExceededActive()) {
          void runResilientFirestoreWrite(
            () => setDoc(doc(db, 'users', uid), { enrolledCourseIds: arrayUnion(...mergedIds) }, { merge: true }),
            OperationType.UPDATE,
            `users/${uid}`,
            1200
          );
        }
        return updatedWithIdb;
      });
    });

    const handleLifecycleEvent = () => {
      void verifyLifecycle();
    };
    const handleLocalStudentUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<{
        student?: StudentUser;
        students?: StudentUser[];
        countdownFieldsPatch?: Partial<StudentUser>;
      }>;
      const updated =
        customEv.detail?.student?.id === uid
          ? customEv.detail.student
          : customEv.detail?.students?.find((s) => s.id === uid);
      if (updated) {
        if (updated.isDeleted) {
          void wipeAllClientDataForDeletedStudent(updated).then(() =>
            performFullBrowserLogoutCleanup({
              redirectTo: '/',
              forceLandingOnNextProtectedVisit: true,
            })
          );
          return;
        }
        const countdownPatch = customEv.detail?.countdownFieldsPatch;
        const baseForMerge = countdownPatch ? { ...updated, ...countdownPatch } : updated;
        const syncedLocal = mergeUserWithPersistentProfile(baseForMerge);
        const finalUpdated: StudentUser = countdownPatch
          ? { ...syncedLocal, ...countdownPatch }
          : syncedLocal;
        saveStudentSessionDurable(finalUpdated);
        setCurrentUser(finalUpdated);
        pushStudentToServerDirectorySilent(finalUpdated);
        if (finalUpdated.telegramId) {
          saveCachedTelegramUser(finalUpdated);
        }
        if (countdownPatch) {
          const cleanPatch: Record<string, any> = {};
          for (const [k, v] of Object.entries(countdownPatch)) {
            if (v !== undefined) cleanPatch[k] = v;
          }
          if (!uid.startsWith('tg_') && !isQuotaExceededActive()) {
            void runResilientFirestoreWrite(
              () => setDoc(doc(db, 'users', uid), cleanPatch, { merge: true }),
              OperationType.UPDATE,
              `users/${uid}`,
              1800
            ).then((res) => {
              if (!res.synced) {
                queuePendingUserPatch({ userId: uid, fields: cleanPatch });
              }
            });
          } else if (uid.startsWith('tg_')) {
            queuePendingUserPatch({ userId: uid, fields: cleanPatch });
          }
          if (finalUpdated.telegramId) {
            fetch('/api/telegram/resolve-user', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              keepalive: true,
              body: JSON.stringify({
                telegramId: finalUpdated.telegramId,
                user: finalUpdated,
              }),
            }).catch(() => {});
          }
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

    const hydrateUserVisualPreferences = (targetUser: StudentUser): CourseThemeColor => {
      const uidForPrefs = targetUser.id;
      const remoteColor = normalizeThemeColor(targetUser.preferredThemeColor);
      const localColor = getSavedThemeForUser(uidForPrefs);
      const resolvedColor: CourseThemeColor =
        remoteColor && remoteColor !== 'default'
          ? remoteColor
          : localColor || remoteColor || 'default';
      saveThemeForUser(uidForPrefs, resolvedColor);
      setCourseThemeColor(resolvedColor);

      const savedHex = loadSavedCustomThemeHex(uidForPrefs);
      const resolvedHex = targetUser.preferredCustomThemeHex
        ? normalizeThemeHex(targetUser.preferredCustomThemeHex, savedHex)
        : savedHex;
      saveCustomThemeHex(resolvedHex, uidForPrefs);
      setCustomThemeHex(resolvedHex);

      const rawBg = targetUser.preferredBackgroundTheme;
      const localBg = loadSavedBackgroundTheme(uidForPrefs);
      const resolvedBg = (
        rawBg && rawBg !== 'default' && rawBg !== 'natural'
          ? rawBg
          : localBg || rawBg || 'natural'
      ) as PortalBackgroundTheme;
      const appliedBg = saveBackgroundTheme(resolvedBg, uidForPrefs);
      setBackgroundTheme(appliedBg);

      const localBgHex = loadSavedCustomBackgroundHex(uidForPrefs);
      const resolvedBgHex = targetUser.preferredCustomBackgroundHex || localBgHex;
      if (resolvedBgHex) {
        const appliedBgHex = saveCustomBackgroundHex(resolvedBgHex, uidForPrefs);
        setCustomBackgroundHex(appliedBgHex);
      }

      const rawRadius = targetUser.preferredBorderRadius;
      const localRadius = loadSavedBorderRadiusStyle(uidForPrefs);
      const resolvedRadius: BorderRadiusStyle =
        rawRadius === 'sharp' || rawRadius === 'rounded'
          ? rawRadius
          : localRadius || 'rounded';
      const appliedRadius = saveAndApplyBorderRadiusStyle(resolvedRadius, uidForPrefs);
      setBorderRadiusStyle(appliedRadius);

      const nextDark =
        resolvedColor === 'black'
          ? true
          : typeof targetUser.preferredDarkMode === 'boolean'
          ? targetUser.preferredDarkMode
          : isDarkMode;
      if (resolvedColor === 'black' || typeof targetUser.preferredDarkMode === 'boolean') {
        setIsDarkMode(nextDark);
      }
      applyDocumentThemeVarsSync({
        color: resolvedColor,
        customHex: resolvedHex,
        defaultTheme: systemSettings.activeTheme,
        isDarkMode: nextDark,
        hasUser: true,
        isAdminOpen,
      });
      return resolvedColor;
    };

    const fetchAndApplyStudentProfile = async (targetUid: string, force = false): Promise<void> => {
      if (!targetUid) return;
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
          let resolvedDocId: string | null = null;
          let rawRemote: Partial<StudentUser> | null = null;
          let existsRemotely = false;
          let fromCache = false;

          if (targetUid.startsWith('tg_')) {
            const tgVal = String(currentUser.telegramId || targetUid.replace(/^tg_/, '')).trim();
            if (!tgVal) return;
            const tgQuery = query(collection(db, 'users'), where('telegramId', '==', tgVal));
            let tgSnap = await Promise.race([
              (force
                ? getDocsFromServer(tgQuery).catch(() => getDocs(tgQuery))
                : getDocs(tgQuery)),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ]);
            if (tgSnap && tgSnap.empty && /^\d+$/.test(tgVal)) {
              const tgNumQuery = query(
                collection(db, 'users'),
                where('telegramId', '==', Number(tgVal))
              );
              const tgNumSnap = await Promise.race([
                (force
                  ? getDocsFromServer(tgNumQuery).catch(() => getDocs(tgNumQuery))
                  : getDocs(tgNumQuery)),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
              ]);
              if (tgNumSnap && !tgNumSnap.empty) {
                tgSnap = tgNumSnap;
              }
            }
            if (!tgSnap || isLoggingOutRef.current || authEpochRef.current !== activeEpoch) {
              return;
            }
            if (!tgSnap.metadata?.fromCache) {
              markUserProfileSynced(targetUid);
            }
            fromCache = tgSnap.metadata.fromCache;
            if (!tgSnap.empty) {
              const firstDoc = tgSnap.docs[0];
              resolvedDocId = firstDoc.id;
              rawRemote = firstDoc.data() as Partial<StudentUser>;
              existsRemotely = true;
              if (!tgSnap.metadata?.fromCache) {
                markUserProfileSynced(firstDoc.id);
              }
            }
          } else {
            const userDocRef = doc(db, 'users', targetUid);
            const docSnap = await Promise.race([
              (force
                ? getDocFromServer(userDocRef).catch(() => getDoc(userDocRef))
                : getDoc(userDocRef)),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ]);
            if (!docSnap || isLoggingOutRef.current || authEpochRef.current !== activeEpoch) {
              return;
            }
            if (!docSnap.metadata?.fromCache) {
              markUserProfileSynced(targetUid);
            }
            fromCache = docSnap.metadata.fromCache;
            if (docSnap.exists()) {
              resolvedDocId = docSnap.id;
              rawRemote = docSnap.data() as Partial<StudentUser>;
              existsRemotely = true;
            }
          }

          if (!existsRemotely || !rawRemote || !resolvedDocId) {
            if (fromCache) return;
            const lifecycle = await checkStudentLifecycle({
              userId: targetUid,
              email: currentUser.email,
              telegramId: currentUser.telegramId,
            });
            const currentCreatedMs = parseIsoTimestampMs(currentUser.createdAt);
            if (
              lifecycle.status === 'permanently_banned' ||
              (lifecycle.status === 'normal_deleted' &&
                currentCreatedMs > 0 &&
                currentCreatedMs <= (lifecycle.deletedAt || 0))
            ) {
              const isNormalDeleted = lifecycle.status === 'normal_deleted';
              void wipeAllClientDataForDeletedStudent(currentUser).then(() =>
                performFullBrowserLogoutCleanup({
                  redirectTo: '/',
                  forceLandingOnNextProtectedVisit: isNormalDeleted,
                })
              );
              return;
            }
            const latestSettings = await fetchLatestGlobalSettingsFromServer(3000, true).catch(() => null);
            const activeResetAt = Math.max(
              Number(latestSettings?.studentsResetAt) || 0,
              Number(systemSettings.studentsResetAt) || 0
            );
            if (activeResetAt > 0 && currentCreatedMs > 0 && currentCreatedMs <= activeResetAt) {
              void wipeAllClientDataForDeletedStudent(currentUser).then(() =>
                performFullBrowserLogoutCleanup({ redirectTo: '/login' })
              );
              return;
            }
            // Only self-heal genuinely brand-new offline-created accounts (<= 15 mins old); older missing docs must never resurrect
            const isRecentOfflineSignup =
              currentCreatedMs > 0 && Date.now() - currentCreatedMs < 15 * 60 * 1000;
            if (!targetUid.startsWith('tg_') && isRecentOfflineSignup && !isQuotaExceededActive()) {
              const cleanUserPayload: Record<string, any> = {};
              for (const [k, v] of Object.entries(currentUser)) {
                if (v !== undefined) cleanUserPayload[k] = v;
              }
              void runResilientFirestoreWrite(
                () => setDoc(doc(db, 'users', targetUid), cleanUserPayload, { merge: true }),
                OperationType.WRITE,
                `users/${targetUid}`,
                1400
              );
            }
            return;
          }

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

          const updated = normalizeStudentPostBanReset({ id: resolvedDocId, ...rawRemote } as StudentUser);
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
            const isNormalDeleted = lifecycle.status === 'normal_deleted';
            void wipeAllClientDataForDeletedStudent(updated).then(() =>
              performFullBrowserLogoutCleanup({
                redirectTo: '/',
                forceLandingOnNextProtectedVisit: isNormalDeleted,
              })
            );
            return;
          }

          const mergedUser = mergeUserWithPersistentProfile(updated);
          const resolvedColor = hydrateUserVisualPreferences(mergedUser);
          const finalUser: StudentUser = {
            ...mergedUser,
            preferredThemeColor: resolvedColor,
          };
          saveStudentSessionDurable(finalUser);
          pushStudentToServerDirectorySilent(finalUser);

          const remoteEnrolledCount = Array.isArray(rawRemote.enrolledCourseIds)
            ? rawRemote.enrolledCourseIds.length
            : 0;
          if ((finalUser.enrolledCourseIds?.length || 0) > remoteEnrolledCount) {
            const extraCourses = finalUser.enrolledCourseIds || [];
            const res = await runResilientFirestoreWrite(
              () =>
                setDoc(
                  doc(db, 'users', resolvedDocId!),
                  { enrolledCourseIds: arrayUnion(...extraCourses) },
                  { merge: true }
                ),
              OperationType.UPDATE,
              `users/${resolvedDocId}`,
              1200
            );
            if (!res.synced) {
              queuePendingUserPatch({ userId: resolvedDocId, enrolledCourseIds: extraCourses });
            }
          }

          setCurrentUser(finalUser);
          if (finalUser.telegramId) {
            saveCachedTelegramUser(finalUser);
            clearTelegramUserPendingSync(finalUser.telegramId);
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

    if (!isUserProfileCacheFresh(uid)) {
      void fetchAndApplyStudentProfile(uid, true);
    }

    // Lightweight 10s-throttled sync on tab focus/return/reconnect so live stream & new content reflect reliably with minimal reads
    const handleStudentTabFocusSync = () => {
      if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch) return;
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (isQuotaExceededActive()) return;
      const now = Date.now();
      if (now - lastStudentFocusSyncAtRef.current < 10_000) return;
      lastStudentFocusSyncAtRef.current = now;
      void fetchLatestGlobalSettingsFromServer(5000, true);
      void checkAndSyncNewerServerCatalog(false).then((snap) => {
        if (!snap || isLoggingOutRef.current || authEpochRef.current !== activeEpoch) return;
        setCourses(hydrateCoursesWithPersistedCovers(snap.courses));
        setSections(snap.sections);
        setResources(snap.resources);
        setContentItems(snap.contentItems);
      });
      void fetchAndApplyStudentProfile(uid, true);
    };

    window.addEventListener('focus', handleStudentTabFocusSync);
    window.addEventListener('online', handleStudentTabFocusSync);
    document.addEventListener('visibilitychange', handleStudentTabFocusSync);

    return () => {
      window.removeEventListener(STUDENT_LIFECYCLE_UPDATED_EVENT, handleLifecycleEvent);
      window.removeEventListener('raad-students-updated', handleLocalStudentUpdate);
      window.removeEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
      window.removeEventListener('focus', handleStudentTabFocusSync);
      window.removeEventListener('online', handleStudentTabFocusSync);
      document.removeEventListener('visibilitychange', handleStudentTabFocusSync);
    };
  }, [currentUser?.id]);

  // Enforce global student accounts reset ("تصفير جميع حسابات الطلاب") across ANY browser/tab (students, guests, & admin caches)
  useEffect(() => {
    const resetAt = Number(systemSettings.studentsResetAt) || 0;
    if (!resetAt) return;

    let didJustApplyReset = false;
    const hadStoredSessionBeforeReset =
      Boolean(currentUser?.id) ||
      Boolean(readStudentSessionSync()?.id) ||
      hasExpectedActiveSession();

    try {
      const lastApplied = Number(localStorage.getItem('raad_applied_students_reset_at_v1') || '0');
      if (resetAt > lastApplied) {
        didJustApplyReset = true;
        localStorage.setItem('raad_applied_students_reset_at_v1', String(resetAt));
        void wipeAllAdminStudentsCachesCompletely();
        clearAllLifecycleRegistriesLocal();
        persistStudentsCountFloor(0, true);
        const exactKeys = [
          'raad_cached_admin_exam_attempts',
          'raad_pending_firestore_sync_v1',
          'raad_students_firestore_sync_meta_v1',
        ];
        exactKeys.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('raad_exam_attempts') ||
              k.startsWith('raad_student_folders') ||
              k.startsWith('raad_lesson_progress_') ||
              k.startsWith('raad_student_course_theme_') ||
              k.startsWith('raad_read_notifications_'))
          ) {
            localStorage.removeItem(k);
          }
        }
      }
    } catch {}

    if (currentUser?.id) {
      const createdMs = parseIsoTimestampMs(currentUser.createdAt);
      if (createdMs > 0 && createdMs <= resetAt) {
        void wipeAllClientDataForDeletedStudent(currentUser).then(() =>
          performFullBrowserLogoutCleanup({ redirectTo: '/login' })
        );
      }
      return;
    }

    const isProtectedStudentRoute =
      route.kind === 'courses' ||
      route.kind === 'course' ||
      route.kind === 'results' ||
      route.kind === 'stats' ||
      route.kind === 'folders' ||
      route.kind === 'exam' ||
      route.kind === 'certificate' ||
      route.kind === 'features';

    if (didJustApplyReset && !isAdminOpen && (hadStoredSessionBeforeReset || isProtectedStudentRoute)) {
      void performFullBrowserLogoutCleanup({ redirectTo: '/login' });
    }
  }, [currentUser?.id, currentUser?.createdAt, systemSettings.studentsResetAt, isAdminOpen, route.kind]);

  // Instant cross-tab & cross-browser settings sync (localStorage storage + BroadcastChannel + 15s focus/route check)
  useEffect(() => {
    const handleLocalSettingsUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<Partial<SystemSettings>>;
      if (customEv.detail) {
        applyFreshSystemSettings(customEv.detail, { isAuthoritativeRemote: true });
      }
    };
    const handleStorageSettingsUpdate = (ev: StorageEvent) => {
      if (ev.key === CACHED_SETTINGS_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue);
          if (parsed && typeof parsed === 'object') {
            applyFreshSystemSettings(parsed, { isAuthoritativeRemote: true });
          }
        } catch {}
      }
    };
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('raad_platform_settings_sync_v1');
        bc.onmessage = (msgEv) => {
          const incomingSettings = msgEv?.data?.settings;
          if (incomingSettings && typeof incomingSettings === 'object') {
            applyFreshSystemSettings(incomingSettings, { isAuthoritativeRemote: true });
          }
        };
      }
    } catch {}
    const handleGuestFocusSettingsSync = () => {
      if (currentUser?.id || isAdminOpen) return;
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (isQuotaExceededActive()) return;
      const now = Date.now();
      if (now - lastStudentFocusSyncAtRef.current < 5_000) return;
      lastStudentFocusSyncAtRef.current = now;
      void fetchLatestGlobalSettingsFromServer(4500, true);
    };
    window.addEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
    window.addEventListener('storage', handleStorageSettingsUpdate);
    window.addEventListener('focus', handleGuestFocusSettingsSync);
    document.addEventListener('visibilitychange', handleGuestFocusSettingsSync);
    return () => {
      window.removeEventListener('raad-system-settings-updated', handleLocalSettingsUpdate);
      window.removeEventListener('storage', handleStorageSettingsUpdate);
      window.removeEventListener('focus', handleGuestFocusSettingsSync);
      document.removeEventListener('visibilitychange', handleGuestFocusSettingsSync);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, [currentUser?.id, isAdminOpen]);

  // Verify fresh lock/settings/catalog/code updates when navigating routes (throttled 3s, 0 background loops)
  useEffect(() => {
    if (isAdminOpen) return;
    triggerThrottledAppVersionCheck();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (isQuotaExceededActive()) return;
    const now = Date.now();
    if (now - lastStudentFocusSyncAtRef.current < 3_000) return;
    lastStudentFocusSyncAtRef.current = now;
    void fetchLatestGlobalSettingsFromServer(4500, true);
  }, [route.pathname, isAdminOpen]);

  // Border Radius Preference (100% localStorage + CSS classes, scoped per user)
  const [borderRadiusStyle, setBorderRadiusStyle] = useState<BorderRadiusStyle>(() => {
    const initial: BorderRadiusStyle =
      currentUser?.preferredBorderRadius === 'sharp' || currentUser?.preferredBorderRadius === 'rounded'
        ? currentUser.preferredBorderRadius
        : loadSavedBorderRadiusStyle(currentUser?.id);
    applyBorderRadiusStyleToDocument(initial);
    return initial;
  });

  useLayoutEffect(() => {
    if (
      currentUser?.preferredBorderRadius === 'sharp' ||
      currentUser?.preferredBorderRadius === 'rounded'
    ) {
      setBorderRadiusStyle(saveAndApplyBorderRadiusStyle(currentUser.preferredBorderRadius, currentUser.id));
    } else {
      const loaded = loadSavedBorderRadiusStyle(currentUser?.id);
      applyBorderRadiusStyleToDocument(loaded);
      setBorderRadiusStyle(loaded);
    }
  }, [currentUser?.id]);

  useLayoutEffect(() => {
    applyBorderRadiusStyleToDocument(borderRadiusStyle);
  }, [borderRadiusStyle]);

  const handleSelectBorderRadiusStyle = (style: BorderRadiusStyle) => {
    const applied = saveAndApplyBorderRadiusStyle(style, currentUser?.id);
    setBorderRadiusStyle(applied);
    if (currentUser?.id) {
      scheduleStudentPreferencesSync({ preferredBorderRadius: applied });
    }
  };

  // Attachments Placement Preference ("أين تود ظهور الملحقات؟": inside_button | below_video)
  const [attachmentsPlacement, setAttachmentsPlacement] = useState<AttachmentsPlacement>(() =>
    loadSavedAttachmentsPlacement(currentUser?.id, currentUser?.preferredAttachmentsPlacement)
  );

  useLayoutEffect(() => {
    const resolved = loadSavedAttachmentsPlacement(
      currentUser?.id,
      currentUser?.preferredAttachmentsPlacement
    );
    setAttachmentsPlacement(resolved);
  }, [currentUser?.id, currentUser?.preferredAttachmentsPlacement]);

  const handleSelectAttachmentsPlacement = (placement: AttachmentsPlacement) => {
    const saved = saveAttachmentsPlacement(placement, currentUser?.id);
    setAttachmentsPlacement(saved);
    if (currentUser?.id) {
      scheduleStudentPreferencesSync({ preferredAttachmentsPlacement: saved });
    }
  };

  const handleSaveExamSystemThemes = (themesMap: Partial<Record<ExamSystemType, ExamThemeMode>>) => {
    if (!currentUser?.id) return;
    scheduleStudentPreferencesSync({ preferredExamSystemThemes: themesMap });
  };

  const handleSaveStudyBookmark = (courseId: string, entry: StudyBookmarkEntry) => {
    if (!currentUser?.id || !courseId) return;
    const mergedBookmarks = mergeStudyBookmarks(currentUser.lastStudyBookmarks, {
      [courseId]: entry,
    });
    scheduleStudentPreferencesSync({ lastStudyBookmarks: mergedBookmarks });
  };

  // Sync dark / light theme to document HTML element & localStorage before paint
  useLayoutEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, String(isDarkMode));
      localStorage.setItem('raad_theme_mode', isDarkMode ? 'dark' : 'light');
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
    setIsDarkMode((prev) => {
      const next = !prev;
      if (currentUser?.id) {
        scheduleStudentPreferencesSync({ preferredDarkMode: next });
      }
      return next;
    });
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
      let forceLanding = false;
      try {
        if (localStorage.getItem('raad_return_to_landing_v1') === '1') {
          forceLanding = true;
          localStorage.removeItem('raad_return_to_landing_v1');
        }
      } catch {}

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
        if (forceLanding) {
          pendingAuthRedirectRef.current = null;
          navigateTo('/', { replace: true });
        } else {
          pendingAuthRedirectRef.current = route.pathname;
          navigateTo('/login', { replace: true });
        }
      } else if (forceLanding && (route.kind === 'login' || route.kind === 'signup')) {
        pendingAuthRedirectRef.current = null;
        navigateTo('/', { replace: true });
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

  // Logout cleanup (0 Firestore reads/writes; clears ONLY active auth session so ALL folders, notes, pen annotations, exam results, progress, and profile settings stay intact for re-login)
  const performFullBrowserLogoutCleanup = async (
    options: { redirectTo?: '/' | '/login'; forceLandingOnNextProtectedVisit?: boolean } = {}
  ) => {
    const { redirectTo = '/', forceLandingOnNextProtectedVisit = false } = options;
    authEpochRef.current += 1;
    isLoggingOutRef.current = true;

    // 1. Flush any pending preference patch before cancelling timer so read notifications / countdown / theme aren't dropped on logout
    if (prefsSyncTimerRef.current) {
      window.clearTimeout(prefsSyncTimerRef.current);
      prefsSyncTimerRef.current = null;
      const pendingTarget = pendingPrefsUserRef.current;
      const pendingPatch = { ...pendingPrefsPatchRef.current };
      if (pendingTarget?.id && Object.keys(pendingPatch).length > 0) {
        savePersistentStudentProfile(pendingTarget);
        pushStudentToServerDirectorySilent(pendingTarget);
        if (!pendingTarget.id.startsWith('tg_') && !isQuotaExceededActive()) {
          void runResilientFirestoreWrite(
            () => setDoc(doc(db, 'users', pendingTarget.id), pendingPatch, { merge: true }),
            OperationType.UPDATE,
            `users/${pendingTarget.id}`,
            1200
          ).then((res) => {
            if (!res.synced) {
              queuePendingUserPatch({ userId: pendingTarget.id, fields: pendingPatch });
            }
          });
        }
      }
    }
    pendingPrefsPatchRef.current = {};
    pendingPrefsUserRef.current = null;

    if (forceLandingOnNextProtectedVisit) {
      try {
        localStorage.setItem('raad_return_to_landing_v1', '1');
      } catch {}
    }

    // Navigate BEFORE clearing currentUser so protected-route guard never bounces '/' back to '/login'
    try {
      if (typeof window !== 'undefined') {
        pendingAuthRedirectRef.current = null;
        navigateTo(redirectTo, { replace: true });
        resetHistoryBoundary();
        window.scrollTo({ top: 0 });
      }
    } catch {}

    splashSequenceIdRef.current += 1;
    clearSplashTimers();
    setShowSplashScreen(false);
    setIsSplashFading(false);
    setCourseThemeColor('default');
    setBackgroundTheme('natural');
    setBorderRadiusStyle('rounded');
    setActiveCourseId(null);
    setIsAdminUnlocked(false);
    setCurrentUser(null);

    // 2. Selectively clear ONLY active session & unscoped global UI keys, preserving ALL per-user student content & preferences
    await clearStudentActiveSessionOnlyAsync();
    try {
      const ephemeralExactKeys = [
        'raad_active_exam_session_v1',
        'raad_pending_exam_start_v1',
        'raad_cached_selected_section_id',
        'raad_cached_selected_resource_id',
        'raad_certificate_origin',
        'raad_reloaded_for_version',
        COURSE_THEME_STORAGE_KEY,
        BORDER_RADIUS_STORAGE_KEY,
        PORTAL_BACKGROUND_STORAGE_KEY,
        PORTAL_CUSTOM_BG_HEX_KEY,
        'raad_student_custom_theme_hex_v1',
      ];
      ephemeralExactKeys.forEach((k) => localStorage.removeItem(k));
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith('raad_user_profile_fetched_at_')) {
          localStorage.removeItem(key);
        }
      }
      sessionStorage.clear();
    } catch {}

    clearStudentFoldersMemoryCache();
    clearExamAttemptsMemoryCache();

    // 4. Terminate Firebase Authentication session only if active so email re-login never contends with IDB cleanup
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch (err) {
        console.warn('Firebase Auth signOut notice:', err);
      }
      await clearAuthIndexedDb();
    }
  };

  // Keep Firebase Auth sessions alive permanently until explicit logout or admin ban/deletion
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        return;
      }
      if (isLoggingOutRef.current || wasExplicitLogoutPerformed()) {
        setCurrentUser(null);
        setActiveCourseId(null);
        void signOut(auth).catch(() => {});
        void clearAuthIndexedDb();
        return;
      }
      if (!hasValidStoredStudentSession() && !isRestoringIdbSessionRef.current) {
        void restoreStudentSessionFromIdb().then(async (idbUser) => {
          if (isLoggingOutRef.current || wasExplicitLogoutPerformed()) return;
          if (idbUser && idbUser.id) {
            if (!isSessionStaleOrBanned(idbUser)) {
              const hydrated = mergeUserWithPersistentProfile(idbUser);
              saveStudentSessionDurable(hydrated);
              setCurrentUser(hydrated);
            }
            return;
          }
          if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            return;
          }
          try {
            const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
            if (isLoggingOutRef.current || wasExplicitLogoutPerformed()) return;
            if (snap.exists()) {
              const remoteData = { id: snap.id, ...snap.data() } as StudentUser;
              if (
                remoteData.isDeleted &&
                isBanDocEffectiveAfterReset({
                  deletedAt: remoteData.deletedAt,
                  keptBannedAfterReset: remoteData.keptBannedAfterReset,
                })
              ) {
                await wipeAllClientDataForDeletedStudent(remoteData);
                await performFullBrowserLogoutCleanup();
                return;
              }
              const normalized = normalizeStudentPostBanReset(remoteData);
              if (!normalized.createdAt) {
                normalized.createdAt = new Date().toISOString();
              }
              if (isSessionStaleOrBanned(normalized)) {
                await wipeAllClientDataForDeletedStudent(normalized);
                await performFullBrowserLogoutCleanup();
                return;
              }
              const hydrated = mergeUserWithPersistentProfile(normalized);
              saveStudentSessionDurable(hydrated);
              savePersistentStudentProfile(hydrated);
              setCurrentUser(hydrated);
            }
          } catch {}
        });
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
  const handleStudentLoginSuccess = (incomingUser: StudentUser) => {
    const resetAt = Math.max(
      Number(systemSettings.studentsResetAt) || 0,
      getCachedStudentsResetAt()
    );
    const userCreatedMs = parseIsoTimestampMs(incomingUser.createdAt);
    if (resetAt > 0 && userCreatedMs > 0 && userCreatedMs <= resetAt) {
      void wipeAllClientDataForDeletedStudent(incomingUser).then(() =>
        performFullBrowserLogoutCleanup({ redirectTo: '/login' })
      );
      return;
    }
    const user: StudentUser = incomingUser.createdAt
      ? incomingUser
      : { ...incomingUser, createdAt: new Date().toISOString() };

    isLoggingOutRef.current = false;
    authEpochRef.current += 1;
    lastStudentFocusSyncAtRef.current = Date.now();
    const persistentMerged = mergeUserWithPersistentProfile(user);

    const savedLocalColor = getSavedThemeForUser(persistentMerged.id);
    const remoteColor = normalizeThemeColor(persistentMerged.preferredThemeColor);
    const resolvedColor: CourseThemeColor =
      remoteColor && remoteColor !== 'default'
        ? remoteColor
        : savedLocalColor || remoteColor || 'default';
    saveThemeForUser(persistentMerged.id, resolvedColor);
    setCourseThemeColor(resolvedColor);

    const savedLocalHex = loadSavedCustomThemeHex(persistentMerged.id);
    const resolvedCustomHex = persistentMerged.preferredCustomThemeHex
      ? normalizeThemeHex(persistentMerged.preferredCustomThemeHex, savedLocalHex)
      : savedLocalHex;
    saveCustomThemeHex(resolvedCustomHex, persistentMerged.id);
    setCustomThemeHex(resolvedCustomHex);

    const savedLocalBg = loadSavedBackgroundTheme(persistentMerged.id);
    const resolvedBg = (
      persistentMerged.preferredBackgroundTheme &&
      persistentMerged.preferredBackgroundTheme !== 'default' &&
      persistentMerged.preferredBackgroundTheme !== 'natural'
        ? persistentMerged.preferredBackgroundTheme
        : savedLocalBg || persistentMerged.preferredBackgroundTheme || 'natural'
    ) as PortalBackgroundTheme;
    const appliedBg = saveBackgroundTheme(resolvedBg, persistentMerged.id);
    setBackgroundTheme(appliedBg);

    const savedLocalBgHex = loadSavedCustomBackgroundHex(persistentMerged.id);
    const resolvedBgHex = persistentMerged.preferredCustomBackgroundHex || savedLocalBgHex;
    if (resolvedBgHex) {
      setCustomBackgroundHex(saveCustomBackgroundHex(resolvedBgHex, persistentMerged.id));
    }

    const savedLocalRadius = loadSavedBorderRadiusStyle(persistentMerged.id);
    const resolvedRadius: BorderRadiusStyle =
      persistentMerged.preferredBorderRadius === 'sharp' || persistentMerged.preferredBorderRadius === 'rounded'
        ? persistentMerged.preferredBorderRadius
        : savedLocalRadius || 'rounded';
    setBorderRadiusStyle(saveAndApplyBorderRadiusStyle(resolvedRadius, persistentMerged.id));

    const resolvedDarkMode =
      resolvedColor === 'black'
        ? true
        : typeof persistentMerged.preferredDarkMode === 'boolean'
        ? persistentMerged.preferredDarkMode
        : isDarkMode;
    if (resolvedColor === 'black' || typeof persistentMerged.preferredDarkMode === 'boolean') {
      setIsDarkMode(resolvedDarkMode);
    }

    // Apply all DOM CSS classes and theme variables synchronously before React transitions to the portal
    applyDocumentThemeVarsSync({
      color: resolvedColor,
      customHex: resolvedCustomHex,
      defaultTheme: systemSettings.activeTheme,
      isDarkMode: resolvedDarkMode,
      hasUser: true,
      isAdminOpen,
    });

    const syncedUser: StudentUser = {
      ...persistentMerged,
      preferredThemeColor: resolvedColor,
      preferredCustomThemeHex: resolvedCustomHex,
      preferredBackgroundTheme: appliedBg,
      ...(resolvedBgHex ? { preferredCustomBackgroundHex: resolvedBgHex } : {}),
      preferredBorderRadius: resolvedRadius,
      ...(typeof persistentMerged.preferredDarkMode === 'boolean'
        ? { preferredDarkMode: persistentMerged.preferredDarkMode }
        : {}),
    };
    try {
      saveStudentSessionDurable(syncedUser);
      savePersistentStudentProfile(syncedUser);
    } catch {}
    pushStudentToServerDirectorySilent(syncedUser);

    if (syncedUser.telegramId) {
      try {
        saveCachedTelegramUser(syncedUser);
      } catch {}
    }

    // Only skip immediate background server profile verification if caller already loaded a fresh server doc
    if ((user as any).__freshFromServer === true) {
      markUserProfileSynced(syncedUser.id);
    }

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

    // Preload student avatar immediately so it appears crisp right away
    const avatarToPreload =
      syncedUser.photoUrl || syncedUser.avatarUrl || syncedUser.telegramPhotoUrl || '';
    const avatarPreloadPromise =
      avatarToPreload && !avatarToPreload.startsWith('raad-avatar:')
        ? preloadImageUrl(avatarToPreload, 850)
        : Promise.resolve();

    const hasCatalogReadyNow = getCatalogAvailabilityStatus().hasRealData || courses.length > 0;
    const loginSplashSeqId = ++splashSequenceIdRef.current;
    clearSplashTimers();

    if (hasCatalogReadyNow) {
      setShowSplashScreen(false);
      setIsSplashFading(false);
    } else {
      // Fresh device/browser with no local catalog yet -> show crisp "دقيقة بنحمل لك المحتوى" briefly while loading
      setShowSplashScreen(true);
      setIsSplashFading(false);
      setSplashProgress(35);
    }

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

    // Parallel load for latest settings, notifications, catalog, folders, and student avatar (capped so splash never hangs)
    const activeEpoch = authEpochRef.current;
    void (async () => {
      try {
        const syncAllTask = (async () => {
          const [freshSettings] = await Promise.all([
            fetchLatestGlobalSettingsFromServer(5500, true).catch(() => null),
            syncNotificationsFromServerFallback({ emit: true }).catch(() => null),
            avatarPreloadPromise,
          ]);
          if (isLoggingOutRef.current || authEpochRef.current !== activeEpoch) return;

          if (!hasCatalogReadyNow && loginSplashSeqId === splashSequenceIdRef.current) {
            setSplashProgress(70);
          }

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
        })();

        if (!hasCatalogReadyNow) {
          await Promise.race([
            syncAllTask,
            new Promise<void>((resolve) => {
              const capId = window.setTimeout(resolve, 1400);
              splashTimersRef.current.push(capId);
            }),
          ]);
        } else {
          await syncAllTask;
        }
      } catch {} finally {
        if (!hasCatalogReadyNow && loginSplashSeqId === splashSequenceIdRef.current) {
          setSplashProgress(100);
          const fadeTimer = window.setTimeout(() => {
            if (loginSplashSeqId !== splashSequenceIdRef.current) return;
            setIsSplashFading(true);
            const hideTimer = window.setTimeout(() => {
              if (loginSplashSeqId !== splashSequenceIdRef.current) return;
              setShowSplashScreen(false);
              setIsSplashFading(false);
            }, 160);
            splashTimersRef.current.push(hideTimer);
          }, 50);
          splashTimersRef.current.push(fadeTimer);
        }
      }
    })();
  };

  // Course activation handler (persists per account across reload & logout/re-login without auto-entering the course)
  const handleActivateCourse = async (courseId: string) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const updatedCourseIds = addAccountEnrolledCourse(currentUser, courseId);
    const updatedUser: StudentUser = {
      ...currentUser,
      enrolledCourseIds: updatedCourseIds,
      updatedAt: nowIso,
    };

    saveStudentSessionDurable(updatedUser);
    pushStudentToServerDirectorySilent(updatedUser);
    setCurrentUser(updatedUser);

    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          telegramId: updatedUser.telegramId,
          enrolledCourseIds: updatedCourseIds,
          user: updatedUser,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const resolvedId = data?.user?.id ? String(data.user.id) : '';
          if (resolvedId && currentUser.id.startsWith('tg_') && !resolvedId.startsWith('tg_')) {
            const upgraded: StudentUser = mergeUserWithPersistentProfile({
              ...updatedUser,
              ...(data.user as StudentUser),
              id: resolvedId,
              enrolledCourseIds: updatedCourseIds,
            });
            saveStudentSessionDurable(upgraded);
            saveCachedTelegramUser(upgraded);
            setCurrentUser((prev) => (prev && prev.id === currentUser.id ? upgraded : prev));
          }
        })
        .catch(() => {});
    }

    if (!currentUser.id.startsWith('tg_')) {
      // Queue BEFORE awaiting network so immediate tab close never loses the pending Firestore sync
      queuePendingUserPatch({
        userId: currentUser.id,
        enrolledCourseIds: updatedCourseIds,
      });
      const res = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'users', currentUser.id),
            {
              enrolledCourseIds: arrayUnion(...updatedCourseIds),
              updatedAt: nowIso,
            },
            { merge: true }
          ),
        OperationType.UPDATE,
        `users/${currentUser.id}`,
        1800
      );
      if (res.synced) {
        clearPendingUserEnrollments(currentUser.id);
      }
    } else if (updatedUser.telegramId && !isQuotaExceededActive()) {
      // Fallback direct Firestore sync for tg_ accounts (works even on serverless deployments where Express route isn't mounted)
      const tgStr = String(updatedUser.telegramId).trim();
      try {
        const snap = await Promise.race([
          getDocs(query(collection(db, 'users'), where('telegramId', '==', tgStr))),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
        ]);
        const targetDoc = snap?.docs?.[0];
        if (targetDoc) {
          queuePendingUserPatch({
            userId: targetDoc.id,
            enrolledCourseIds: updatedCourseIds,
          });
          const res = await runResilientFirestoreWrite(
            () =>
              setDoc(
                doc(db, 'users', targetDoc.id),
                {
                  enrolledCourseIds: arrayUnion(...updatedCourseIds),
                  updatedAt: nowIso,
                },
                { merge: true }
              ),
            OperationType.UPDATE,
            `users/${targetDoc.id}`,
            1800
          );
          if (res.synced) {
            clearPendingUserEnrollments(targetDoc.id);
          }
          const upgraded = mergeUserWithPersistentProfile({
            ...updatedUser,
            ...(targetDoc.data() as StudentUser),
            id: targetDoc.id,
            enrolledCourseIds: updatedCourseIds,
          });
          saveAccountEnrolledCourses(upgraded, updatedCourseIds);
          saveStudentSessionDurable(upgraded);
          saveCachedTelegramUser(upgraded);
          setCurrentUser((prev) => (prev && prev.id === currentUser.id ? upgraded : prev));
        } else if (snap && !snap.metadata?.fromCache) {
          const newRef = doc(collection(db, 'users'));
          const newDocUser: StudentUser = mergeUserWithPersistentProfile({
            ...updatedUser,
            id: newRef.id,
            enrolledCourseIds: updatedCourseIds,
            updatedAt: nowIso,
          });
          queuePendingUserPatch({
            userId: newRef.id,
            fields: newDocUser as unknown as Record<string, unknown>,
            enrolledCourseIds: updatedCourseIds,
          });
          const res = await runResilientFirestoreWrite(
            () => setDoc(newRef, newDocUser, { merge: true }),
            OperationType.CREATE,
            `users/${newRef.id}`,
            1800
          );
          if (res.synced) {
            clearPendingUserEnrollments(newRef.id);
          }
          saveAccountEnrolledCourses(newDocUser, updatedCourseIds);
          saveStudentSessionDurable(newDocUser);
          saveCachedTelegramUser(newDocUser);
          setCurrentUser((prev) => (prev && prev.id === currentUser.id ? newDocUser : prev));
        }
      } catch {}
    }
  };

  // Frugal single-write student profile patch helper (updates local caches immediately + 1 merged Firestore write)
  const applyStudentProfilePatch = async (patch: {
    name?: string;
    hasCustomDisplayName?: boolean;
    photoUrl?: string;
    avatarUrl?: string;
  }) => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    const updatedUser: StudentUser = {
      ...currentUser,
      ...patch,
      updatedAt: nowIso,
    };

    saveStudentSessionDurable(updatedUser);
    pushStudentToServerDirectorySilent(updatedUser);
    setCurrentUser(updatedUser);

    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          telegramId: updatedUser.telegramId,
          user: updatedUser,
        }),
      }).catch(() => {});
    }

    if (!currentUser.id.startsWith('tg_')) {
      const firestoreFields: Record<string, unknown> = {
        ...patch,
        updatedAt: nowIso,
      };
      const res = await runResilientFirestoreWrite(
        () =>
          setDoc(doc(db, 'users', currentUser.id), firestoreFields, {
            merge: true,
          }),
        OperationType.UPDATE,
        `users/${currentUser.id}`,
        1600
      );
      if (!res.synced) {
        queuePendingUserPatch({
          userId: currentUser.id,
          fields: firestoreFields,
        });
      }
    }
  };

  const handleSaveDisplayName = async (newName: string) => {
    await applyStudentProfilePatch({
      name: newName,
      hasCustomDisplayName: true,
    });
    setIsEditDisplayNameOpen(false);
  };

  const handleSaveAvatar = async (nextPhotoUrl: string) => {
    await applyStudentProfilePatch({
      photoUrl: nextPhotoUrl,
      avatarUrl: nextPhotoUrl,
    });
    setIsEditAvatarOpen(false);
  };

  const [courseThemeColor, setCourseThemeColor] = useState<CourseThemeColor>(() =>
    resolvePreferredThemeColorForUser(currentUser)
  );

  // Sync preferredThemeColor synchronously before paint when user changes, never letting 'default' mask a non-default choice
  useLayoutEffect(() => {
    if (currentUser?.id) {
      const userColor = resolvePreferredThemeColorForUser(currentUser);
      setCourseThemeColor(userColor);
      saveThemeForUser(currentUser.id, userColor);
    } else {
      setCourseThemeColor('default');
    }
  }, [currentUser?.id]);

  const [customThemeHex, setCustomThemeHex] = useState<string>(() => {
    const savedLocalHex = loadSavedCustomThemeHex(currentUser?.id);
    return currentUser?.preferredCustomThemeHex
      ? normalizeThemeHex(currentUser.preferredCustomThemeHex, savedLocalHex)
      : savedLocalHex;
  });

  const [backgroundTheme, setBackgroundTheme] = useState<PortalBackgroundTheme>(() => {
    const localBg = loadSavedBackgroundTheme(currentUser?.id);
    const remoteBg = currentUser?.preferredBackgroundTheme;
    return (
      remoteBg && remoteBg !== 'default' && remoteBg !== 'natural' ? remoteBg : localBg
    ) as PortalBackgroundTheme;
  });
  const [customBackgroundHex, setCustomBackgroundHex] = useState<string>(
    () => currentUser?.preferredCustomBackgroundHex || loadSavedCustomBackgroundHex(currentUser?.id)
  );

  const scheduleStudentPreferencesSync = (prefPatch: Partial<StudentUser>) => {
    if (!currentUser?.id) return;
    const nowIso = new Date().toISOString();
    const fullPatch: Record<string, any> = {
      ...prefPatch,
      preferencesUpdatedAt: nowIso,
      updatedAt: nowIso,
    };

    let updatedSnapshot: StudentUser | null = null;
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const updated: StudentUser = {
        ...prev,
        ...prefPatch,
        preferencesUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      updatedSnapshot = updated;
      saveStudentSessionDurable(updated);
      return updated;
    });

    const userForPush = updatedSnapshot || {
      ...currentUser,
      ...prefPatch,
      preferencesUpdatedAt: nowIso,
      updatedAt: nowIso,
    };
    pendingPrefsPatchRef.current = {
      ...pendingPrefsPatchRef.current,
      ...fullPatch,
    };
    pendingPrefsUserRef.current = userForPush;

    if (prefsSyncTimerRef.current) {
      window.clearTimeout(prefsSyncTimerRef.current);
    }
    prefsSyncTimerRef.current = window.setTimeout(() => {
      prefsSyncTimerRef.current = null;
      const targetUser = pendingPrefsUserRef.current;
      const patchToSync = { ...pendingPrefsPatchRef.current };
      pendingPrefsPatchRef.current = {};
      if (!targetUser?.id) return;
      pushStudentToServerDirectorySilent(targetUser);
      if (targetUser.id.startsWith('tg_') || isQuotaExceededActive()) return;
      void runResilientFirestoreWrite(
        () => setDoc(doc(db, 'users', targetUser.id), patchToSync, { merge: true }),
        OperationType.UPDATE,
        `users/${targetUser.id}`,
        1400
      ).then((res) => {
        if (!res.synced) {
          queuePendingUserPatch({ userId: targetUser.id, fields: patchToSync });
        }
      });
    }, 1100);
  };

  const handleMarkNotificationsRead = (allReadIds: string[]) => {
    if (!currentUser?.id || !Array.isArray(allReadIds) || allReadIds.length === 0) return;
    const uid = currentUser.id;
    const existingSet = new Set(
      Array.isArray(currentUser.readNotificationIds)
        ? currentUser.readNotificationIds.filter((id): id is string => typeof id === 'string')
        : []
    );
    const newlyReadIds = allReadIds
      .filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
      .map((id) => id.trim())
      .filter((id) => !existingSet.has(id));
    if (newlyReadIds.length === 0) return;

    const merged = Array.from(new Set([...existingSet, ...newlyReadIds])).slice(-200);
    const nowIso = new Date().toISOString();
    const updatedUser: StudentUser = {
      ...currentUser,
      readNotificationIds: merged,
      preferencesUpdatedAt: nowIso,
      updatedAt: nowIso,
    };
    setCurrentUser((prev) => (prev && prev.id === uid ? { ...prev, readNotificationIds: merged, preferencesUpdatedAt: nowIso, updatedAt: nowIso } : prev));
    saveStudentSessionDurable(updatedUser);
    pushStudentToServerDirectorySilent(updatedUser);
    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
      fetch('/api/telegram/resolve-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          telegramId: updatedUser.telegramId,
          user: updatedUser,
        }),
      }).catch(() => {});
    }
    if (!uid.startsWith('tg_') && !isQuotaExceededActive()) {
      void runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'users', uid),
            {
              readNotificationIds: arrayUnion(...newlyReadIds),
              preferencesUpdatedAt: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          ),
        OperationType.UPDATE,
        `users/${uid}`,
        1800
      ).then((res) => {
        if (!res.synced) {
          queuePendingUserPatch({ userId: uid, fields: { readNotificationIds: merged, preferencesUpdatedAt: nowIso, updatedAt: nowIso } });
        }
      });
    } else if (uid.startsWith('tg_')) {
      queuePendingUserPatch({ userId: uid, fields: { readNotificationIds: merged, preferencesUpdatedAt: nowIso, updatedAt: nowIso } });
    }
  };

  useLayoutEffect(() => {
    if (!currentUser?.id) {
      setBackgroundTheme('natural');
      setCustomBackgroundHex('#1e3a5f');
      setCustomThemeHex(loadSavedCustomThemeHex(undefined));
      return;
    }
    const remoteBg = currentUser.preferredBackgroundTheme;
    const localBg = loadSavedBackgroundTheme(currentUser.id);
    setBackgroundTheme((remoteBg && remoteBg !== 'default' && remoteBg !== 'natural' ? remoteBg : localBg) as PortalBackgroundTheme);
    setCustomBackgroundHex(currentUser.preferredCustomBackgroundHex || loadSavedCustomBackgroundHex(currentUser.id));
    const savedCustomHex = loadSavedCustomThemeHex(currentUser.id);
    if (currentUser.preferredCustomThemeHex) {
      setCustomThemeHex(normalizeThemeHex(currentUser.preferredCustomThemeHex, savedCustomHex));
    } else {
      setCustomThemeHex(savedCustomHex);
    }
  }, [currentUser?.id]);

  const handleSelectBackgroundTheme = (theme: PortalBackgroundTheme) => {
    const saved = saveBackgroundTheme(theme, currentUser?.id);
    setBackgroundTheme(saved);
    if (currentUser?.id) {
      scheduleStudentPreferencesSync({ preferredBackgroundTheme: saved });
    }
  };

  const handleSelectCustomBackgroundHex = (hex: string) => {
    const saved = saveCustomBackgroundHex(hex, currentUser?.id);
    setCustomBackgroundHex(saved);
    if (currentUser?.id) {
      scheduleStudentPreferencesSync({
        preferredBackgroundTheme: 'custom',
        preferredCustomBackgroundHex: saved,
      });
    }
  };

  // Apply charcoal/black mode and CSS variables synchronously before paint
  useLayoutEffect(() => {
    applyDocumentThemeVarsSync({
      color: courseThemeColor,
      customHex: customThemeHex,
      defaultTheme: systemSettings.activeTheme,
      isDarkMode,
      hasUser: Boolean(currentUser),
      isAdminOpen,
    });
  }, [currentUser, isAdminOpen, courseThemeColor, customThemeHex, systemSettings.activeTheme, isDarkMode]);

  const handleSelectCourseThemeColor = (color: CourseThemeColor) => {
    const previousColor = courseThemeColor;
    setCourseThemeColor(color);
    saveThemeForUser(currentUser?.id, color);

    const prefPatch: Partial<StudentUser> = { preferredThemeColor: color };
    if (color === 'black') {
      setIsDarkMode(true);
      prefPatch.preferredDarkMode = true;
    }

    if (currentUser?.id && (previousColor !== color || color === 'black')) {
      scheduleStudentPreferencesSync(prefPatch);
    }
  };

  const handleSelectCustomThemeHex = (hex: string) => {
    const normalized = saveCustomThemeHex(hex, currentUser?.id);
    setCustomThemeHex(normalized);
    setCourseThemeColor('custom');
    saveThemeForUser(currentUser?.id, 'custom');

    if (currentUser?.id) {
      scheduleStudentPreferencesSync({
        preferredThemeColor: 'custom',
        preferredCustomThemeHex: normalized,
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
      saveStudentSessionDurable(fallbackUser);
      saveCachedTelegramUser(fallbackUser);
      markTelegramUserPendingSync(fallbackUser);
      handleStudentLoginSuccess(fallbackUser);
    };

    if (pendingTelegramRedirectRef.current) {
      const payload = pendingTelegramRedirectRef.current;
      pendingTelegramRedirectRef.current = null;
      void verifyAndLogin(payload).finally(() => {
        setIsVerifyingTelegramRedirect(false);
      });
    } else {
      setIsVerifyingTelegramRedirect(false);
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
                  attachmentsPlacement={attachmentsPlacement}
                  onSelectAttachmentsPlacement={handleSelectAttachmentsPlacement}
                  onMarkNotificationsRead={handleMarkNotificationsRead}
                />
            </ErrorBoundary>
          ) : (
            /* Student Main Course Platform */
            <ErrorBoundary fallbackTitle="تنبيه في المنصة">
              <StudentHome
                  currentUser={currentUser}
                  onLogout={handleStudentLogout}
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
                  onEditDisplayName={() => setIsEditDisplayNameOpen(true)}
                  onEditAvatar={() => setIsEditAvatarOpen(true)}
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
                  attachmentsPlacement={attachmentsPlacement}
                  onSelectAttachmentsPlacement={handleSelectAttachmentsPlacement}
                  onSaveExamSystemThemes={handleSaveExamSystemThemes}
                  onSaveStudyBookmark={handleSaveStudyBookmark}
                  onMarkNotificationsRead={handleMarkNotificationsRead}
                  preloadedSections={sections}
                  preloadedResources={resources}
                  preloadedContentItems={contentItems}
                />
            </ErrorBoundary>
          );
        })()
      ) : (isVerifyingTelegramRedirect || isRestoringIdbSession) ? (
        <PlatformSplashScreen
          logoUrl={systemSettings.logoUrl}
          primaryColor={systemSettings.activeTheme?.primary || '#059669'}
          isDarkMode={isDarkMode}
          isFadingOut={false}
          progress={80}
        />
      ) : systemSettings.isPlatformLocked && getStudentAccessLockState(null, systemSettings) ? (
        <PlatformAccessLockScreen
          lockState={getStudentAccessLockState(null, systemSettings)!}
          currentUser={null}
          systemSettings={systemSettings}
          isDarkMode={isDarkMode}
          onSecretTriggerAdmin={handleSecretTriggerAdmin}
        />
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

      {/* Edit Student Display Name & Avatar Modals */}
      {currentUser && isEditDisplayNameOpen && (
        <EditDisplayNameModal
          isOpen={isEditDisplayNameOpen}
          currentUser={currentUser}
          isDarkMode={isDarkMode}
          onSave={handleSaveDisplayName}
          onClose={() => setIsEditDisplayNameOpen(false)}
        />
      )}

      {currentUser && isEditAvatarOpen && (
        <EditAvatarModal
          isOpen={isEditAvatarOpen}
          currentUser={currentUser}
          isDarkMode={isDarkMode}
          onSave={handleSaveAvatar}
          onClose={() => setIsEditAvatarOpen(false)}
        />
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
