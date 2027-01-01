import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Users,
  Bell,
  Tv,
  Palette,
  FolderTree,
  Plus,
  Trash2,
  Edit,
  Save,
  CheckCircle2,
  Check,
  XCircle,
  AlertTriangle,
  Lock,
  Unlock,
  ShieldAlert,
  ArrowRight,
  ExternalLink,
  Upload,
  Link as LinkIcon,
  HelpCircle,
  Layers,
  Sparkles,
  Calendar,
  Clock,
  Radio,
  FileText,
  Video,
  Award,
  Wrench,
  MessageCircle,
  Infinity as InfinityIcon,
  X,
  Target,
  Send,
  RefreshCw,
  Download,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Film,
  Trophy,
  BookOpen,
  DollarSign,
  Image as ImageIcon,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Printer,
  Pause,
  Play,
  Crown,
  Search,
  Sun,
  Moon,
  RotateCcw,
  Pin,
  PinOff,
  Copy,
  ArrowRightLeft,
} from 'lucide-react';
import {
  StudentUser,
  SystemSettings,
  ThemeConfig,
  SectionItem,
  ResourceItem,
  ContentItem,
  ExamQuestion,
  IntroLessonConfig,
  FeaturesConfig,
  CourseItem,
  CertificateData,
  ExamAttempt,
  AuthImagesConfig,
  NotificationColor,
  PlatformNotification,
} from '../types';
import {
  NOTIFICATION_COLOR_STYLES,
  getNotificationColorMeta,
  sortPlatformNotifications,
} from './NotificationsBellButton';
import authStudioDefaultImg from '../assets/images/auth_study_studio_1796390022735.jpg';
import heroWorkspaceDefaultImg from '../assets/images/hero_learning_workspace_1796390023195.jpg';
import { BrandLogo } from './BrandLogo';
import { CertificateModal } from './CertificateModal';
import { SmartVideoPlayer } from './SmartVideoPlayer';
import { PdfExamCropImporter } from './PdfExamCropImporter';
import {
  ExamQuestionImage,
  ensureExamImagePacksCommitted,
  examNeedsCloudImageMigration,
  extractQuestionImageUrl,
  normalizeExamQuestionsList,
  prepareExamForCloudSave,
  prewarmExamImagePacks,
} from '../utils/examImagePack';
import {
  CURRENT_EXAM_PURGE_VERSION,
  executeOneTimePlatformExamPurge,
} from '../utils/examPurgeMigration';
import {
  db,
  THEME_PRESETS,
  DEFAULT_SETTINGS,
  DEFAULT_PLATFORM_LOGO_URL,
  PINNED_LANDING_HERO_IMAGE_URL,
  PINNED_LOGIN_STUDIO_IMAGE_URL,
  PINNED_DEFAULT_COURSE_COVER_URL,
  PINNED_DEFAULT_COURSE_COVER_VERSION,
  resolveLandingHeroImageUrl,
  resolveLoginStudioImageUrl,
  INITIAL_COURSES,
  restoreDefaultCoursesAndContent,
  resolveVideoUrl,
  OperationType,
  reportFirestoreListenerError,
  isQuotaExceededActive,
  isQuotaExceededError,
  prepareFirestoreRetryProbe,
  runResilientFirestoreWrite,
  formatFirestoreSyncError,
} from '../firebase';
import {
  bumpCatalogVersion,
  getCachedCatalogSnapshot,
  loadCachedCourses,
  loadCachedSections,
  loadCachedResources,
  loadCachedContentItems,
  mergeUpsertCatalog,
  removeCatalogEntitiesFromCache,
  subscribeCatalogUpdated,
  syncCatalogFromFirestore,
} from '../utils/firestoreCache';
import { getResourceVisualStyle, normalizeResourceHex } from '../utils/resourceVisuals';
import { uploadMediaFileToPlatform } from '../utils/firestoreMediaUpload';
import {
  cacheCourseCoverAssets,
  getFallbackCourseCoverCandidates,
  getImageProxyUrl,
  getPersistedCourseCoverEntry,
  getVersionedCoverUrl,
  hydrateCoursesWithPersistedCovers,
  invalidateCourseCoverBrowserCache,
  isLegacyServerUploadsPath,
  isLikelyNonDirectImageUrl,
  normalizeDirectExternalImageUrl,
  pushCourseCoversToServer,
  pushCourseCoversToServerSilent,
  readCourseCoverBlobFromCacheStorage,
  saveCourseCoverLocally,
  subscribeCourseCoversUpdated,
  syncCourseCoversFromServerFallback,
} from '../utils/courseCoversCache';
import {
  clearPendingNotificationsSync,
  clearPendingSystemSettingsPatch,
  flushPendingFirestoreSync,
  getLastFirestoreSyncFailure,
  getPendingCatalogDocIds,
  purgePendingSyncForUser,
  queuePendingCatalogDelete,
  queuePendingCatalogDoc,
  queuePendingNotificationsSync,
  queuePendingSystemSettingsPatch,
  queuePendingUserDelete,
  queuePendingUserPatch,
  subscribePendingSyncCount,
} from '../utils/firestoreSyncQueue';
import {
  loadCachedNotifications,
  loadPersistentNotificationsStore,
  markNotificationsSynced,
  mergePlatformNotifications,
  pushServerNotificationsSnapshotSilent,
  savePersistentNotifications,
} from '../utils/notificationsCache';
import { getCachedExamAttempts } from '../utils/examAttemptsCache';
import { removeCachedTelegramUser, saveCachedTelegramUser } from '../utils/telegramUserCache';
import { exportOcrIndexAsJsonFile } from '../utils/questionOcrEngine';
import {
  BannedAccountMetaEntry,
  CACHED_BANNED_ACCOUNTS_SYNCED_AT_KEY,
  checkLocalStudentLifecycle,
  clearAllLifecycleRegistriesLocal,
  confirmKeepBanInLocalCaches,
  ensureLegacyBansResetOnce,
  isBanDocEffectiveAfterReset,
  isStudentBlockedAfterReset,
  loadCachedBannedAccounts,
  mergeBannedAccountsLists,
  normalizeStudentPostBanReset,
  parseIsoTimestampMs,
  registerStudentLifecycleAction,
  saveCachedBannedAccounts,
  unbanAccountInLocalCaches,
  wipeAllClientDataForDeletedStudent,
  writeFirestoreStudentTombstones,
} from '../utils/studentAccountLifecycle';
import {
  fetchServerStudentsDirectoryMeta,
  fetchServerStudentsDirectorySnapshot,
  getAllLocalFallbackStudents,
  isAdminStudentsDirectoryLoaded,
  loadAdminStudentsDirectory,
  loadAdminStudentsDirectoryIdb,
  loadCachedStudentsCount,
  markAdminStudentsDirectoryLoaded,
  markAdminStudentsPinned,
  persistStudentsCountFloor,
  pushStudentToServerDirectorySilent,
  pushStudentsListToServerDirectorySilent,
  removeStudentFromLocalDirectory,
  saveAccountEnrolledCourses,
  saveAdminStudentsDirectory,
  savePersistentStudentProfile,
  subscribeStudentsDirectory,
  wipeAllAdminStudentsCachesCompletely,
} from '../utils/studentPersistenceFallback';
import {
  collection,
  doc,
  documentId,
  limit,
  orderBy,
  startAfter,
  updateDoc,
  deleteDoc,
  setDoc,
  addDoc,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  getCountFromServer,
  query,
  where,
  writeBatch
} from 'firebase/firestore';
import {
  AdminViewTab,
  getAdminRoutePath,
  navigateTo,
  useAppRoute,
} from '../utils/appRouter';

const ADMIN_STUDENTS_SYNCED_AT_KEY = 'raad_cached_admin_students_at';
const ADMIN_ATTEMPTS_CACHE_KEY = 'raad_cached_admin_exam_attempts';
const LAST_FIRESTORE_COUNT_KEY = 'raad_last_firestore_users_count_v1';
const ADMIN_COUNT_CHECKED_AT_KEY = 'raad_cached_admin_users_count_checked_at_v1';
const ADMIN_STUDENTS_TTL_MS = 30 * 60 * 1000; // 30 minutes
const COUNT_CHECK_COOLDOWN_MS = 10 * 1000; // 10 seconds throttle for 1-read count verification
const ADMIN_BANNED_ACCOUNTS_TTL_MS = 30 * 60 * 1000; // 30 minutes
let adminStudentsSyncedThisSession = false;
let adminBannedAccountsSyncedThisSession = false;
const syncedAdminStudentAttemptIds = new Set<string>();

const DEFAULT_COURSE_COVER_FALLBACK = PINNED_DEFAULT_COURSE_COVER_URL;

const AdminCourseCoverPreview: React.FC<{
  courseId?: string;
  imageUrl?: string;
  imageVersion?: number;
  alt: string;
  className?: string;
  emptyLabel?: string;
  onUseDefaultCover?: () => void;
}> = ({
  courseId,
  imageUrl,
  imageVersion,
  alt,
  className = 'w-full h-full object-cover',
  emptyLabel = 'لا توجد صورة غلاف مرفوعة — يمكنك رفع صورة أو وضع رابط مباشر',
  onUseDefaultCover,
}) => {
  const [cacheBlobUrl, setCacheBlobUrl] = useState<string | null>(null);
  const [coverTick, setCoverTick] = useState(0);
  const sourceKey = `${courseId || ''}|${imageUrl || ''}|${imageVersion || 0}|${coverTick}`;
  const [errState, setErrState] = useState<{ key: string; idx: number }>({ key: sourceKey, idx: 0 });
  const hasLoadedRef = useRef(false);

  const candidates = useMemo(() => {
    const list = getFallbackCourseCoverCandidates(courseId, imageUrl, imageVersion);
    if (cacheBlobUrl && !list.includes(cacheBlobUrl)) {
      return [...list, cacheBlobUrl];
    }
    return list;
  }, [courseId, imageUrl, imageVersion, cacheBlobUrl, coverTick]);

  const candidateIdx = errState.key === sourceKey ? errState.idx : 0;

  useEffect(() => {
    hasLoadedRef.current = false;
    setCacheBlobUrl(null);
  }, [courseId, imageUrl, imageVersion]);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    const unsub = subscribeCourseCoversUpdated(() => {
      if (!cancelled) {
        hasLoadedRef.current = false;
        setCacheBlobUrl(null);
        setCoverTick((t) => t + 1);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [courseId, imageUrl, imageVersion]);

  const activeSrc = candidates[candidateIdx];

  if (activeSrc) {
    return (
      <img
        key={`${courseId || 'draft_cover'}_${sourceKey}`}
        src={activeSrc}
        referrerPolicy="no-referrer"
        alt={alt}
        onLoad={() => {
          if (!hasLoadedRef.current) {
            hasLoadedRef.current = true;
            if (courseId && !activeSrc.startsWith('blob:')) {
              const sourceToCache =
                activeSrc.startsWith('/api/image-proxy') && imageUrl ? imageUrl : activeSrc;
              void cacheCourseCoverAssets(courseId, sourceToCache, { version: imageVersion });
            }
          }
        }}
        onError={() => {
          const nextIdx = candidateIdx + 1;
          if (courseId && nextIdx >= candidates.length && !cacheBlobUrl) {
            void readCourseCoverBlobFromCacheStorage(courseId, imageUrl, imageVersion).then((blobUrl) => {
              if (blobUrl) {
                setCacheBlobUrl(blobUrl);
              }
            });
          }
          setErrState({ key: sourceKey, idx: nextIdx });
        }}
        className={className}
      />
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/60 text-slate-400">
      <BookOpen className="w-8 h-8 text-indigo-400/80" />
      <span className="text-[11px] font-bold leading-snug max-w-[270px]">
        {imageUrl?.trim()
          ? 'سيتم حفظ رابط الصورة المُدخل — يمكنك أيضاً استخدام الغلاف الافتراضي'
          : emptyLabel}
      </span>
      {onUseDefaultCover && (
        <button
          type="button"
          onClick={onUseDefaultCover}
          className="px-3 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-[11px] font-bold transition cursor-pointer"
        >
          استخدام الغلاف الافتراضي
        </button>
      )}
    </div>
  );
};

interface AdminPanelProps {
  onExit: () => void;
  systemSettings: SystemSettings;
  isDarkMode?: boolean;
  toggleDarkMode?: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  onExit,
  systemSettings,
  isDarkMode = true,
  toggleDarkMode,
}) => {
  const route = useAppRoute();
  const activeTab: AdminViewTab = route.kind === 'admin' ? route.adminTab : 'courses';
  const setActiveTab = (tab: AdminViewTab) => {
    navigateTo(getAdminRoutePath(tab));
  };

  // Courses management state (initialized immediately from shared local cache)
  const [courses, setCourses] = useState<CourseItem[]>(() => {
    const cached = loadCachedCourses();
    return cached.length > 0 ? cached : INITIAL_COURSES;
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    const cached = loadCachedCourses();
    return cached[0]?.id || 'course_default_1';
  });

  // Course Add/Edit Modal
  const [isAddingCourse, setIsAddingCourse] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [courseFormTitle, setCourseFormTitle] = useState('');
  const [courseFormDesc, setCourseFormDesc] = useState('');
  const [courseFormImage, setCourseFormImage] = useState('');
  const [courseFormIsLocked, setCourseFormIsLocked] = useState(false);
  const [courseFormPrice, setCourseFormPrice] = useState('199 ريال');
  const [courseFormBank1, setCourseFormBank1] = useState('');
  const [courseFormBank2, setCourseFormBank2] = useState('');
  const [courseFormPaymentMessage, setCourseFormPaymentMessage] = useState('الرجاء تحويل المبلغ على أحد الحسابين أعلاه ثم إرسال الإشعار لتفعيل الكورس فوراً.');
  const [courseFormOrder, setCourseFormOrder] = useState<number>(1);
  const [deletingCourse, setDeletingCourse] = useState<CourseItem | null>(null);
  const [isDeletingCourseInProgress, setIsDeletingCourseInProgress] = useState(false);
  const [isUploadingCourseCover, setIsUploadingCourseCover] = useState(false);
  const [isUploadingBank1, setIsUploadingBank1] = useState(false);
  const [isUploadingBank2, setIsUploadingBank2] = useState(false);
  const [isSavingCourse, setIsSavingCourse] = useState(false);
  const [isRestoringCourses, setIsRestoringCourses] = useState(false);

  // Students list initialized immediately from persistent local directory cache (0 Firestore reads)
  const [students, setStudents] = useState<StudentUser[]>(() => {
    ensureLegacyBansResetOnce();
    return loadAdminStudentsDirectory().map(normalizeStudentPostBanReset);
  });
  const [hasLoadedStudentsDir, setHasLoadedStudentsDir] = useState<boolean>(() => {
    return isAdminStudentsDirectoryLoaded() || loadAdminStudentsDirectory().length > 1;
  });
  const hasLoadedStudentsDirRef = useRef<boolean>(hasLoadedStudentsDir);
  useEffect(() => {
    hasLoadedStudentsDirRef.current = hasLoadedStudentsDir;
  }, [hasLoadedStudentsDir]);

  const [stableStudentCount, setStableStudentCount] = useState<number>(() => {
    ensureLegacyBansResetOnce();
    return Math.max(
      loadAdminStudentsDirectory().length,
      loadCachedStudentsCount(systemSettings.cachedStudentsCount || 0)
    );
  });
  const lastPersistedGlobalCountRef = useRef<number>(systemSettings.cachedStudentsCount || 0);
  useEffect(() => {
    const resetAt = Number(systemSettings.studentsResetAt) || 0;
    if (resetAt > 0) {
      let lastApplied = 0;
      try {
        lastApplied = Number(localStorage.getItem('raad_applied_students_reset_at_v1') || '0');
      } catch {}
      if (resetAt > lastApplied) {
        try {
          localStorage.setItem('raad_applied_students_reset_at_v1', String(resetAt));
        } catch {}
        studentsRef.current = [];
        setStudents([]);
        setStableStudentCount(0);
        setHasLoadedStudentsDir(false);
        hasLoadedStudentsDirRef.current = false;
        setBannedAccountsList([]);
        setExamAttempts([]);
        lastPersistedGlobalCountRef.current = 0;
        void wipeAllAdminStudentsCachesCompletely();
        clearAllLifecycleRegistriesLocal();
        persistStudentsCountFloor(0, true);
        saveSyncedFirestoreCountMeta(0, 0, 0);
      }
    }
    const incomingGlobalCount = Number(systemSettings.cachedStudentsCount || 0);
    if (incomingGlobalCount > 0) {
      lastPersistedGlobalCountRef.current = Math.max(
        lastPersistedGlobalCountRef.current,
        incomingGlobalCount
      );
      persistStudentsCountFloor(incomingGlobalCount);
      setStableStudentCount((prev) => Math.max(prev, incomingGlobalCount));
    } else if (systemSettings.studentsResetAt && incomingGlobalCount === 0) {
      lastPersistedGlobalCountRef.current = 0;
      setStableStudentCount(0);
    }
  }, [systemSettings.cachedStudentsCount, systemSettings.studentsResetAt]);

  const [isResettingAllStudents, setIsResettingAllStudents] = useState(false);

  const studentsRef = useRef<StudentUser[]>(students);
  const serverDirectoryVersionRef = useRef<number>(0);

  // Hydrate full uncompacted student list from IndexedDB on mount if richer than localStorage (0 Firestore reads)
  useEffect(() => {
    let cancelled = false;
    if (systemSettings.studentsResetAt && Number(systemSettings.cachedStudentsCount || 0) === 0) {
      return;
    }
    void loadAdminStudentsDirectoryIdb().then((idbList) => {
      if (cancelled || !Array.isArray(idbList) || idbList.length === 0) return;
      const activeIdb = filterActiveStudentsList(idbList);
      if (activeIdb.length > studentsRef.current.length) {
        studentsRef.current = activeIdb;
        setStudents(activeIdb);
        setStableStudentCount((prev) => Math.max(prev, activeIdb.length));
        if (activeIdb.length > 1) {
          hasLoadedStudentsDirRef.current = true;
          setHasLoadedStudentsDir(true);
          markAdminStudentsDirectoryLoaded(true);
        }
        saveAdminStudentsDirectory(activeIdb, {
          emit: false,
          markDirectoryLoaded: activeIdb.length > 1,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [systemSettings.studentsResetAt, systemSettings.cachedStudentsCount]);

  useEffect(() => {
    studentsRef.current = students;
    if (systemSettings.studentsResetAt && Number(systemSettings.cachedStudentsCount || 0) === 0 && students.length === 0) {
      setStableStudentCount(0);
      return;
    }
    const savedFsMeta = readSyncedFirestoreCountMeta();
    const expectedFloor = Math.max(
      loadCachedStudentsCount(systemSettings.cachedStudentsCount || 0),
      savedFsMeta?.firestoreCount || 0
    );
    if (adminStudentsSyncedThisSession && hasLoadedStudentsDirRef.current && students.length > 0) {
      if (students.length > 1 || expectedFloor <= 1) {
        setStableStudentCount(students.length);
      } else {
        setStableStudentCount((prev) => Math.max(prev, students.length, expectedFloor));
      }
    } else if (students.length > 0 || expectedFloor > 0) {
      setStableStudentCount((prev) => Math.max(prev, students.length, expectedFloor));
    }
  }, [students, systemSettings.studentsResetAt, systemSettings.cachedStudentsCount]);

  // Live sync whenever a student logs in, registers, or is deleted locally or in another browser tab
  useEffect(() => {
    return subscribeStudentsDirectory((updatedList, _count, action) => {
      const incomingActive = filterActiveStudentsList(updatedList);
      const current = studentsRef.current;

      // Never allow a partial 1-student login broadcast or empty transient event to wipe a loaded student directory
      if (incomingActive.length === 0 && current.length > 0 && action !== 'remove') {
        return;
      }
      let nextActive = incomingActive;
      if (action === 'upsert' && current.length > 1 && incomingActive.length < current.length) {
        const byId = new Map<string, StudentUser>();
        current.forEach((st) => byId.set(st.id, st));
        incomingActive.forEach((st) => {
          const prev = byId.get(st.id);
          byId.set(st.id, prev ? { ...prev, ...st } : st);
        });
        nextActive = filterActiveStudentsList(Array.from(byId.values()));
      }

      const unchanged =
        nextActive.length === current.length &&
        nextActive.every((s, idx) => s.id === current[idx]?.id && s.isIndividuallyBlocked === current[idx]?.isIndividuallyBlocked);
      if (unchanged) return;
      studentsRef.current = nextActive;
      setStudents(nextActive);
      if (nextActive.length > 1) {
        hasLoadedStudentsDirRef.current = true;
        setHasLoadedStudentsDir(true);
      }
      setStableStudentCount((prev) =>
        action === 'remove' || (action === 'replace' && hasLoadedStudentsDirRef.current)
          ? nextActive.length
          : Math.max(prev, nextActive.length)
      );
    });
  }, []);
  const [studentFilter, setStudentFilter] = useState<'all' | 'unspecified' | 'active' | 'vip' | 'paused' | 'blocked'>('all');
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
  const [visibleStudentLimit, setVisibleStudentLimit] = useState<number>(5000);
  const [isRefreshingData, setIsRefreshingData] = useState<boolean>(false);
  const [studentsRefreshError, setStudentsRefreshError] = useState<string | null>(null);
  const [studentsQuotaBlockedNotice, setStudentsQuotaBlockedNotice] = useState<boolean>(false);

  // Banned Accounts Manager Modal ("الحسابات المحظورة") - cache-first (0 unnecessary Firestore reads)
  const [showBannedAccountsModal, setShowBannedAccountsModal] = useState<boolean>(false);
  const [bannedAccountsList, setBannedAccountsList] = useState<BannedAccountMetaEntry[]>(() =>
    mergeBannedAccountsLists({
      students: loadAdminStudentsDirectory().map(normalizeStudentPostBanReset),
      cached: loadCachedBannedAccounts(),
    })
  );
  const [isLoadingBannedAccounts, setIsLoadingBannedAccounts] = useState<boolean>(false);
  const [processingBannedKey, setProcessingBannedKey] = useState<string | null>(null);
  const [bannedSearchQuery, setBannedSearchQuery] = useState<string>('');

  useEffect(() => {
    const merged = mergeBannedAccountsLists({
      students,
      cached: loadCachedBannedAccounts(),
    });
    setBannedAccountsList(merged);
  }, [students]);
  
  // Student Password View State
  const [showAllPasswords, setShowAllPasswords] = useState<boolean>(false);
  const [visiblePasswords, setVisiblePasswords] = useState<{ [id: string]: boolean }>({});

  // Student Course Activation Modal State ("وبجانب حساب كل طالب كلمة اسمها تفعيل اضغط تفعيل واختار له كورس")
  const [studentForCourseActivation, setStudentForCourseActivation] = useState<StudentUser | null>(null);
  const [selectedCoursesForStudent, setSelectedCoursesForStudent] = useState<string[]>([]);
  const [isSavingStudentActivation, setIsSavingStudentActivation] = useState<boolean>(false);

  // Student Days Modal state
  const [studentForDaysModal, setStudentForDaysModal] = useState<StudentUser | null>(null);
  const [selectedDaysAmount, setSelectedDaysAmount] = useState<number>(30);

  // Student Individual Block Modal state
  const [studentForBlockModal, setStudentForBlockModal] = useState<StudentUser | null>(null);
  const [blockReasonType, setBlockReasonType] = useState<'maintenance' | 'subscription' | 'supervisor'>('supervisor');
  const [blockCustomMessage, setBlockCustomMessage] = useState<string>('');

  // Deletion modal for students
  const [deletingStudent, setDeletingStudent] = useState<StudentUser | null>(null);
  const [isDeletingStudent, setIsDeletingStudent] = useState<boolean>(false);

  // Student Expanded Dossier (Watched videos, solved exams, red message, certificate issuance)
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [examAttempts, setExamAttempts] = useState<ExamAttempt[]>(() => {
    try {
      const cached = localStorage.getItem(ADMIN_ATTEMPTS_CACHE_KEY);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
    return [];
  });
  const [studentRedMessageInput, setStudentRedMessageInput] = useState<{ [id: string]: string }>({});
  const [isSavingRedMessage, setIsSavingRedMessage] = useState<{ [id: string]: boolean }>({});
  const [issuingCertStudent, setIssuingCertStudent] = useState<StudentUser | null>(null);
  const [previewCertModalData, setPreviewCertModalData] = useState<CertificateData | null>(null);
  const [certFormCourse, setCertFormCourse] = useState<string>('');
  const [certFormGrade, setCertFormGrade] = useState<string>('ممتاز مرتفع بنسبة 100%');
  const [certFormDirector, setCertFormDirector] = useState<string>('أ. رعد / المشرف العام');
  const [certFormPlatform, setCertFormPlatform] = useState<string>('منصة أقسام رعد للقدرات');
  const [certFormNotes, setCertFormNotes] = useState<string>('تقديراً لاجتيازه كافة الاختبارات والمحاضرات بتفوق واقتدار نتمنى له دوام التوفيق والنجاح.');
  const [isIssuingCert, setIsIssuingCert] = useState<boolean>(false);

  // Unified Save Confirmation Modal State ("حفظ الآن" across all Admin Panel actions)
  interface UnifiedSaveDetail {
    label: string;
    value: string;
  }
  interface UnifiedSaveConfirmRequest {
    title: string;
    actionSummary: string;
    details?: UnifiedSaveDetail[];
    previewImageUrl?: string;
    confirmButtonLabel?: string;
    onConfirm: () => Promise<void> | void;
  }
  const [unifiedSaveConfirm, setUnifiedSaveConfirm] = useState<UnifiedSaveConfirmRequest | null>(null);
  const [isExecutingConfirmedSave, setIsExecutingConfirmedSave] = useState(false);

  const requestUnifiedSaveConfirmation = (req: UnifiedSaveConfirmRequest) => {
    setUnifiedSaveConfirm(req);
  };

  const handleConfirmUnifiedSave = async () => {
    if (!unifiedSaveConfirm || isExecutingConfirmedSave) return;
    const actionToRun = unifiedSaveConfirm.onConfirm;
    setIsExecutingConfirmedSave(true);
    try {
      await actionToRun();
      setUnifiedSaveConfirm(null);
    } finally {
      setIsExecutingConfirmedSave(false);
    }
  };

  // Unified Delete Confirmation Modal State (Explicit Supervisor-Only Deletions)
  interface DeleteTarget {
    type:
      | 'section'
      | 'resource'
      | 'item'
      | 'notification'
      | 'announcement'
      | 'live_stream'
      | 'red_message'
      | 'certificate';
    id: string;
    title: string;
    itemType?: 'video' | 'exam' | 'file';
    subtitle?: string;
    student?: StudentUser;
  }
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);

  // Platform Lock State
  const lockDraftDirtyRef = useRef(false);
  const [isSavingLockToggle, setIsSavingLockToggle] = useState(false);
  const [lockSettings, setLockSettings] = useState({
    isPlatformLocked: systemSettings.isPlatformLocked,
    lockReason: systemSettings.lockReason,
    maintenanceStyle: (systemSettings.maintenanceStyle === 'not_found' ? 'not_found' : 'normal') as 'normal' | 'not_found',
    lockMessage: systemSettings.lockMessage || 'المنصة مغلقة حالياً، يرجى المحاولة لاحقاً.',
    maintenanceMessage: systemSettings.maintenanceMessage || 'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.',
    subscriptionMessage: systemSettings.subscriptionMessage || 'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.',
    whatsappNumber: systemSettings.whatsappNumber || '966500000000',
    telegramUsername: systemSettings.telegramUsername || '@raad_aksam',
    topAchieversUrl: systemSettings.topAchieversUrl || systemSettings.features?.topAchieversUrl || '',
  });

  // Footer Links State (تابعنا + تجارب المتفوقين)
  const [footerSettings, setFooterSettings] = useState({
    followUsUrl: systemSettings.followUsUrl || '',
    topAchieversUrl: systemSettings.topAchieversUrl || systemSettings.features?.topAchieversUrl || '',
  });
  const [isSavingFooter, setIsSavingFooter] = useState(false);

  // Announcement State
  const [announcementState, setAnnouncementState] = useState(systemSettings.announcement);

  // Student Notifications Center State
  const [notificationsList, setNotificationsList] = useState<PlatformNotification[]>(() => {
    const cached = loadCachedNotifications();
    const fromProps = Array.isArray(systemSettings.notifications) ? systemSettings.notifications : [];
    return mergePlatformNotifications(cached, fromProps, loadPersistentNotificationsStore().deletedIds);
  });
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifColor, setNotifColor] = useState<NotificationColor>('blue');
  const [notifPinned, setNotifPinned] = useState(false);
  const [notifTargetUserId, setNotifTargetUserId] = useState('');
  const [notifTargetCourseId, setNotifTargetCourseId] = useState('all');

  // Live Stream State (guarded by dirty ref so background settings refreshes never clobber edits or toggle actions)
  const [liveStreamState, setLiveStreamState] = useState(systemSettings.liveStream);
  const liveStreamDraftDirtyRef = useRef<boolean>(false);
  const [isTogglingLiveStream, setIsTogglingLiveStream] = useState<boolean>(false);
  const updateLiveStreamDraft = (patch: Partial<SystemSettings['liveStream']>) => {
    liveStreamDraftDirtyRef.current = true;
    setLiveStreamState((prev) => ({ ...prev, ...patch }));
  };

  // Active theme selection
  const [selectedThemeId, setSelectedThemeId] = useState(systemSettings.activeTheme?.id || THEME_PRESETS[0].id);

  // Platform Custom Logo State
  const [platformLogoUrl, setPlatformLogoUrl] = useState<string>(systemSettings.logoUrl || '');
  const [isUploadingLogo, setIsUploadingLogo] = useState<boolean>(false);

  // Auth & Login Page Images State ("صور التسجيل")
  const [authImagesState, setAuthImagesState] = useState<AuthImagesConfig>(() => ({
    landingHeroImageUrl: resolveLandingHeroImageUrl(systemSettings.authImages?.landingHeroImageUrl),
    loginStudioImageUrl: resolveLoginStudioImageUrl(systemSettings.authImages?.loginStudioImageUrl),
    loginCardBannerUrl: systemSettings.authImages?.loginCardBannerUrl || '',
    loginBackgroundImageUrl: systemSettings.authImages?.loginBackgroundImageUrl || '',
    loginLogoUrl: systemSettings.authImages?.loginLogoUrl || '',
  }));
  const [uploadingAuthImageKey, setUploadingAuthImageKey] = useState<keyof AuthImagesConfig | null>(null);
  const [isSavingAuthImages, setIsSavingAuthImages] = useState<boolean>(false);

  // Selected Course for Per-Course Intro Lesson and Features
  const [selectedIntroCourseId, setSelectedIntroCourseId] = useState<string>('course_default_1');
  const [selectedFeaturesCourseId, setSelectedFeaturesCourseId] = useState<string>('course_default_1');
  const selectedIntroCourseIdRef = useRef<string>(selectedIntroCourseId);
  const selectedFeaturesCourseIdRef = useRef<string>(selectedFeaturesCourseId);
  useEffect(() => {
    selectedIntroCourseIdRef.current = selectedIntroCourseId;
  }, [selectedIntroCourseId]);
  useEffect(() => {
    selectedFeaturesCourseIdRef.current = selectedFeaturesCourseId;
  }, [selectedFeaturesCourseId]);
  const [isSavingIntroLesson, setIsSavingIntroLesson] = useState<boolean>(false);

  // Intro Lesson State ("الحصة التعريفية")
  const [introLessonState, setIntroLessonState] = useState<IntroLessonConfig>(
    systemSettings.introLesson || {
      isActive: true,
      title: 'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
      videoUrl: '',
      description: 'شاهد هذا الفيديو للتعرف على طريقة التدرب واستخدام السبورة الذكية ومجلدات الأخطاء لتحقيق نسبة 100% بإذن الله'
    }
  );
  const [isUploadingIntroVideo, setIsUploadingIntroVideo] = useState(false);

  // Features State ("المميزات")
  const [featuresState, setFeaturesState] = useState<FeaturesConfig>(
    systemSettings.features || {
      telegramMainGroupUrl: 'https://t.me/raad_qiyas_main',
      telegramDiscussionGroupUrl: 'https://t.me/raad_qiyas_discussion',
      isDiagnosticEnabled: true,
      isFriendsChallengeEnabled: true
    }
  );
  const [isSavingFeatures, setIsSavingFeatures] = useState(false);

  // Content Management: Sections, Resources, Items initialized from shared cached catalog
  const [sections, setSections] = useState<SectionItem[]>(() => {
    const cached = loadCachedSections();
    if (cached.length > 0) return cached;
    try {
      const adminCached = localStorage.getItem('raad_cached_admin_sections');
      if (adminCached) return JSON.parse(adminCached);
    } catch (e) {}
    return [];
  });
  const [resources, setResources] = useState<ResourceItem[]>(() => {
    const cached = loadCachedResources();
    if (cached.length > 0) return cached;
    try {
      const adminCached = localStorage.getItem('raad_cached_admin_resources');
      if (adminCached) return JSON.parse(adminCached);
    } catch (e) {}
    return [];
  });
  const [items, setItems] = useState<ContentItem[]>(() => {
    const cached = loadCachedContentItems();
    if (cached.length > 0) return cached;
    try {
      const adminCached = localStorage.getItem('raad_cached_admin_items');
      if (adminCached) return JSON.parse(adminCached);
    } catch (e) {}
    return [];
  });
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [selectedResourceId, setSelectedResourceId] = useState<string>('');
  const [showAllPlatformContent, setShowAllPlatformContent] = useState<boolean>(false);

  // Section Add & Edit Modals
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionItem | null>(null);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionDesc, setNewSectionDesc] = useState('');
  const [newSectionOrder, setNewSectionOrder] = useState<number>(1);

  // Resource Add & Edit Modals + Standalone Resources Tab Filters
  const [isAddingResource, setIsAddingResource] = useState(false);
  const [editingResource, setEditingResource] = useState<ResourceItem | null>(null);
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceDesc, setNewResourceDesc] = useState('');
  const [newResourceOrder, setNewResourceOrder] = useState<number>(1);
  const [newResourceSectionId, setNewResourceSectionId] = useState<string>('');
  const [newResourceColorMode, setNewResourceColorMode] = useState<'default' | 'solid' | 'gradient'>('default');
  const [newResourceColorPrimary, setNewResourceColorPrimary] = useState<string>('#2563eb');
  const [newResourceColorSecondary, setNewResourceColorSecondary] = useState<string>('#7c3aed');
  const [newResourceImageUrl, setNewResourceImageUrl] = useState<string>('');
  const [isUploadingResourceImage, setIsUploadingResourceImage] = useState<boolean>(false);
  const [resourcesTabSearch, setResourcesTabSearch] = useState('');
  const [resourcesTabCourseFilter, setResourcesTabCourseFilter] = useState<string>('all');
  const [resourcesTabSectionFilter, setResourcesTabSectionFilter] = useState<string>('all');

  // Linked items for Video
  const [linkedExamIds, setLinkedExamIds] = useState<string[]>([]);
  const [linkedFileIds, setLinkedFileIds] = useState<string[]>([]);

  // Dedicated Quick-Link Modal State ("اجعلني اثناء الربط اختار الملف او الاختبار واربطه باسم الفيديو")
  const [isQuickLinkModalOpen, setIsQuickLinkModalOpen] = useState(false);
  const [quickLinkVideoId, setQuickLinkVideoId] = useState('');
  const [quickLinkExamId, setQuickLinkExamId] = useState('');
  const [quickLinkFileId, setQuickLinkFileId] = useState('');
  const [isSavingQuickLink, setIsSavingQuickLink] = useState(false);

  // Link to video from within exam or file modal
  const [attachToVideoId, setAttachToVideoId] = useState('');

  // Dedicated Sub-Tab for separating Videos, Exams, and Files in Admin Panel
  const [adminContentSubTab, setAdminContentSubTab] = useState<'all' | 'video' | 'exam' | 'file'>('all');
  const [isExpandedFullWidth, setIsExpandedFullWidth] = useState<boolean>(false);
  const [modalSectionId, setModalSectionId] = useState<string>('');
  const [modalResourceId, setModalResourceId] = useState<string>('');

  // Move / Copy Content Item Between Resources Modal ("نقل إلى" / "نسخ إلى")
  const [transferModalState, setTransferModalState] = useState<{
    item: ContentItem;
    mode: 'move' | 'copy';
  } | null>(null);
  const [transferTargetResourceId, setTransferTargetResourceId] = useState<string>('');
  const [transferIncludeAttachments, setTransferIncludeAttachments] = useState<boolean>(true);
  const [isExecutingTransfer, setIsExecutingTransfer] = useState<boolean>(false);
  const [transferQuickResTitle, setTransferQuickResTitle] = useState<string>('');
  const [isCreatingTransferQuickRes, setIsCreatingTransferQuickRes] = useState<boolean>(false);

  // Item Add & Edit Modals
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [itemType, setItemType] = useState<'video' | 'file' | 'exam'>('video');
  const [itemTitle, setItemTitle] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemBackupUrl, setItemBackupUrl] = useState('');
  const [itemFileData, setItemFileData] = useState('');
  const [itemFileName, setItemFileName] = useState('');
  const [itemFileSize, setItemFileSize] = useState('');
  const [isExternalExam, setIsExternalExam] = useState(false);
  const [examDurationMinutes, setExamDurationMinutes] = useState<number>(15);
  const [examTargetPercentage, setExamTargetPercentage] = useState<number>(90);
  const [isUploadingServerFile, setIsUploadingServerFile] = useState<boolean>(false);
  const [serverUploadProgress, setServerUploadProgress] = useState<number>(0);
  const [isSavingItem, setIsSavingItem] = useState<boolean>(false);
  const [itemDurationMinutes, setItemDurationMinutes] = useState<number>(15);
  const [showAsEducationalVideo, setShowAsEducationalVideo] = useState<boolean>(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const userClearedTitleRef = useRef<boolean>(false);
  const itemTitleRef = useRef<string>('');
  const pinnedTitleRef = useRef<string>('');

  const clearContentItemModalDraft = () => {
    try {
      localStorage.removeItem('admin_draft_item_title');
      localStorage.removeItem('admin_draft_item_desc');
      sessionStorage.removeItem('admin_active_item_title');
    } catch {}
    userClearedTitleRef.current = false;
    itemTitleRef.current = '';
    pinnedTitleRef.current = '';
    setEditingItem(null);
    setItemTitle('');
    setItemDesc('');
    setItemUrl('');
    setItemBackupUrl('');
    setItemFileData('');
    setItemFileName('');
    setItemFileSize('');
    setIsExternalExam(false);
    setItemDurationMinutes(15);
    setShowAsEducationalVideo(false);
    setExamDurationMinutes(15);
    setExamTargetPercentage(90);
    setLinkedExamIds([]);
    setLinkedFileIds([]);
    setAttachToVideoId('');
    const emptyInit: ExamQuestion[] = [
      {
        id: 'q_1',
        questionText: '',
        imageUrl: '',
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        explanation: '',
      },
    ];
    examQuestionsRef.current = emptyInit;
    setExamQuestions(emptyInit);
    setUploadingQuestionImages({});
  };

  // Sync active modal title to refs/session while the modal is open so file uploads never clear it
  const updateItemTitle = (val: string, isDirectUserInput = true) => {
    // Guard against browser autofill or stray non-focused synthetic clears
    if (
      isDirectUserInput &&
      val === '' &&
      titleInputRef.current &&
      document.activeElement !== titleInputRef.current &&
      pinnedTitleRef.current
    ) {
      setItemTitle(pinnedTitleRef.current);
      return;
    }

    if (isDirectUserInput) {
      userClearedTitleRef.current = val.length === 0;
    } else if (val) {
      userClearedTitleRef.current = false;
    }

    itemTitleRef.current = val;
    pinnedTitleRef.current = val;
    setItemTitle(val);
    if (isAddingItem && !editingItem) {
      try {
        localStorage.setItem('admin_draft_item_title', val);
        sessionStorage.setItem('admin_active_item_title', val);
      } catch (e) {}
    }
  };

  // Automatic restoration guard: while the upload modal is open, never allow itemTitle to be lost unless user cleared it
  useEffect(() => {
    if (!isAddingItem) return;
    if (!userClearedTitleRef.current && !itemTitle && pinnedTitleRef.current) {
      setItemTitle(pinnedTitleRef.current);
    }
  }, [isAddingItem, itemTitle, itemType, modalSectionId, modalResourceId, itemUrl, itemFileName, showAsEducationalVideo, itemDurationMinutes]);

  const updateItemDesc = (val: string) => {
    setItemDesc(val);
    if (isAddingItem && !editingItem) {
      try {
        localStorage.setItem('admin_draft_item_desc', val);
      } catch (e) {}
    }
  };

  // Interactive Question Builder for internal exam
  const [examQuestions, setExamQuestions] = useState<ExamQuestion[]>([
    {
      id: 'q_1',
      questionText: '',
      imageUrl: '',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      explanation: '',
    },
  ]);
  const examQuestionsRef = useRef<ExamQuestion[]>(examQuestions);
  useEffect(() => {
    examQuestionsRef.current = examQuestions;
  }, [examQuestions]);
  const setExamQuestionsSynced = (
    updater: ExamQuestion[] | ((prev: ExamQuestion[]) => ExamQuestion[])
  ) => {
    if (typeof updater === 'function') {
      setExamQuestions((prev) => {
        const base = prev.length > 0 || examQuestionsRef.current.length === 0 ? prev : examQuestionsRef.current;
        const next = updater(base);
        examQuestionsRef.current = next;
        return next;
      });
    } else {
      examQuestionsRef.current = updater;
      setExamQuestions(updater);
    }
  };
  const [uploadingQuestionImages, setUploadingQuestionImages] = useState<Record<number, boolean>>({});
  const isUploadingAnyQuestionImage = Object.values(uploadingQuestionImages).some(Boolean);
  const autoExamMigrationRanRef = useRef<boolean>(false);
  const [isAuditingAllExams, setIsAuditingAllExams] = useState(false);
  const [globalExamAuditReport, setGlobalExamAuditReport] = useState<{
    totalExams: number;
    repairedExams: number;
    packedImages: number;
    healthyExams: number;
    issueDetails: Array<{
      examId: string;
      examTitle: string;
      locationLabel: string;
      questionNumbers: number[];
      reason: 'broken_url' | 'missing_pack';
    }>;
  } | null>(null);

  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saveToastDetails, setSaveToastDetails] = useState<{
    title: string;
    subtitle?: string;
    variant?: 'success' | 'warning' | 'error';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [pendingCatalogItemIds, setPendingCatalogItemIds] = useState<string[]>(() =>
    getPendingCatalogDocIds('content_items')
  );
  const [lastSyncFailure, setLastSyncFailure] = useState(() => getLastFirestoreSyncFailure());
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const isRetryingSyncRef = useRef(false);

  useEffect(() => {
    const syncState = () => {
      setPendingCatalogItemIds(getPendingCatalogDocIds('content_items'));
      setLastSyncFailure(getLastFirestoreSyncFailure());
    };
    syncState();
    return subscribePendingSyncCount(syncState);
  }, []);

  // Helper to filter out deleted/permanently banned/pre-reset students, normalize legacy flags, and strictly deduplicate by id
  const filterActiveStudentsList = (rawList: StudentUser[]): StudentUser[] => {
    ensureLegacyBansResetOnce();
    const resetCutoffMs = Number(systemSettings.studentsResetAt) || 0;
    const byId = new Map<string, StudentUser>();
    for (const rawUser of rawList) {
      if (!rawUser || !rawUser.id) continue;
      const cleanId = String(rawUser.id).trim();
      if (!cleanId) continue;
      const u = normalizeStudentPostBanReset({ ...rawUser, id: cleanId });
      if (resetCutoffMs > 0) {
        const createdMs = parseIsoTimestampMs(u.createdAt);
        if (createdMs === 0 || createdMs <= resetCutoffMs) {
          continue;
        }
      }
      if (u.isDeleted && isBanDocEffectiveAfterReset({ deletedAt: u.deletedAt, keptBannedAfterReset: u.keptBannedAfterReset })) {
        continue;
      }
      const lifecycle = checkLocalStudentLifecycle({
        userId: u.id,
        email: u.email,
        telegramId: u.telegramId,
      });
      if (lifecycle.status === 'permanently_banned') continue;
      if (
        lifecycle.status === 'normal_deleted' &&
        parseIsoTimestampMs(u.createdAt) <= (lifecycle.deletedAt || 0)
      ) {
        continue;
      }
      const prev = byId.get(cleanId);
      if (!prev) {
        byId.set(cleanId, u);
      } else {
        const prevAdminMs = parseIsoTimestampMs(prev.adminEnrolledUpdatedAt);
        const nextAdminMs = parseIsoTimestampMs(u.adminEnrolledUpdatedAt);
        let mergedCourses: string[];
        if (prevAdminMs > 0 || nextAdminMs > 0) {
          mergedCourses = nextAdminMs >= prevAdminMs
            ? Array.from(new Set((u.enrolledCourseIds || []).filter(Boolean)))
            : Array.from(new Set((prev.enrolledCourseIds || []).filter(Boolean)));
        } else {
          mergedCourses = Array.from(
            new Set([...(prev.enrolledCourseIds || []), ...(u.enrolledCourseIds || [])].filter(Boolean))
          );
        }
        byId.set(cleanId, {
          ...prev,
          ...u,
          id: cleanId,
          enrolledCourseIds: mergedCourses,
          ...(prevAdminMs > nextAdminMs ? { adminEnrolledUpdatedAt: prev.adminEnrolledUpdatedAt } : {}),
        });
      }
    }
    return Array.from(byId.values());
  };

  // Helper to update students in React state, persistent directory cache, and notify App.tsx + other tabs cleanly
  const updateLocalStudents = (
    updater: (prev: StudentUser[]) => StudentUser[],
    updatedStudent?: StudentUser
  ) => {
    const next = filterActiveStudentsList(updater(studentsRef.current));
    studentsRef.current = next;
    setStudents(next);
    setStableStudentCount(next.length);
    saveAdminStudentsDirectory(next, { emit: true });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('raad-students-updated', {
          detail: { students: next, student: updatedStudent },
        })
      );
    }
  };

  // Persist a student update instantaneously locally while syncing Firestore in a non-blocking resilient call
  const persistStudentPatch = async (
    studentId: string,
    statePatch: Partial<StudentUser>,
    firestorePatch: Record<string, any> = statePatch
  ): Promise<{ synced: boolean; error?: string; student?: StudentUser }> => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const isEnrollmentEdit = Array.isArray(statePatch.enrolledCourseIds);
    const enrichedStatePatch: Partial<StudentUser> = {
      ...statePatch,
      updatedAt: nowIso,
      ...(isEnrollmentEdit ? { adminEnrolledUpdatedAt: nowIso } : {}),
    };
    const enrichedFirestorePatch: Record<string, any> = {
      ...firestorePatch,
      updatedAt: nowIso,
      ...(isEnrollmentEdit ? { adminEnrolledUpdatedAt: nowIso } : {}),
    };

    let updatedStudentRef: StudentUser | undefined;
    const nextStudents = studentsRef.current.map((s) => {
      if (s.id === studentId) {
        const nextStudent: StudentUser = { ...s, ...enrichedStatePatch };
        if (enrichedStatePatch.isIndividuallyBlocked === false) {
          delete nextStudent.blockedReason;
          delete nextStudent.blockedAt;
          nextStudent.blockedCustomMessage = '';
          nextStudent.keptBannedAfterReset = false;
        }
        updatedStudentRef = nextStudent;
        if (isEnrollmentEdit) {
          saveAccountEnrolledCourses(nextStudent, statePatch.enrolledCourseIds!, nowMs);
        }
        savePersistentStudentProfile(nextStudent);
        pushStudentToServerDirectorySilent(nextStudent, {
          fromAdmin: true,
          replaceEnrollments: isEnrollmentEdit,
        });
        if (nextStudent.telegramId) {
          saveCachedTelegramUser(nextStudent);
          fetch('/api/telegram/resolve-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
              telegramId: nextStudent.telegramId,
              user: {
                ...nextStudent,
                ...(enrichedFirestorePatch.blockedReason === null ? { blockedReason: null } : {}),
                ...(enrichedFirestorePatch.blockedAt === null ? { blockedAt: null } : {}),
              },
              fromAdmin: true,
              replaceEnrollments: isEnrollmentEdit,
            }),
          }).catch(() => {});
        }
        return nextStudent;
      }
      return s;
    });
    updateLocalStudents(() => nextStudents, updatedStudentRef);

    const cleanFirestorePatch: Record<string, any> = {};
    for (const [k, v] of Object.entries(enrichedFirestorePatch)) {
      if (v !== undefined) {
        cleanFirestorePatch[k] = v;
      }
    }

    let synced = false;
    let lastError: string | undefined;

    if (!studentId.startsWith('tg_')) {
      const cleanFullUser: Record<string, any> = {};
      if (updatedStudentRef) {
        for (const [k, v] of Object.entries(updatedStudentRef)) {
          if (v !== undefined) cleanFullUser[k] = v;
        }
      }
      const mergePayload = { ...cleanFullUser, ...cleanFirestorePatch };
      const writeRes = await runResilientFirestoreWrite(
        () => setDoc(doc(db, 'users', studentId), mergePayload, { merge: true }),
        OperationType.WRITE,
        `users/${studentId}`,
        6500
      );
      synced = Boolean(writeRes.synced);
      if (!writeRes.synced) {
        lastError = (writeRes as any).error;
        queuePendingUserPatch({ userId: studentId, fields: cleanFirestorePatch });
      }
    } else if (!isQuotaExceededActive()) {
      const tgVal = String(
        updatedStudentRef?.telegramId || studentId.replace(/^tg_/, '')
      ).trim();
      if (tgVal) {
        try {
          const tgSnap = await Promise.race([
            getDocs(query(collection(db, 'users'), where('telegramId', '==', tgVal))),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2200)),
          ]);
          if (tgSnap && !tgSnap.empty) {
            const results = await Promise.all(
              tgSnap.docs.map(async (d) => {
                const tgWriteRes = await runResilientFirestoreWrite(
                  () => setDoc(doc(db, 'users', d.id), cleanFirestorePatch, { merge: true }),
                  OperationType.WRITE,
                  `users/${d.id}`,
                  6500
                );
                if (!tgWriteRes.synced) {
                  queuePendingUserPatch({ userId: d.id, fields: cleanFirestorePatch });
                }
                return Boolean(tgWriteRes.synced);
              })
            );
            synced = results.every(Boolean);
          } else if (updatedStudentRef) {
            const cleanFullUser: Record<string, any> = {};
            for (const [k, v] of Object.entries({ ...updatedStudentRef, ...cleanFirestorePatch })) {
              if (v !== undefined) cleanFullUser[k] = v;
            }
            const writeRes = await runResilientFirestoreWrite(
              () => setDoc(doc(db, 'users', studentId), cleanFullUser, { merge: true }),
              OperationType.WRITE,
              `users/${studentId}`,
              6500
            );
            synced = Boolean(writeRes.synced);
            if (!writeRes.synced) {
              lastError = (writeRes as any).error;
              queuePendingUserPatch({ userId: studentId, fields: cleanFirestorePatch });
            }
          } else {
            queuePendingUserPatch({ userId: studentId, fields: cleanFirestorePatch });
          }
        } catch (err: any) {
          lastError = err?.message || 'Firestore write failed';
          queuePendingUserPatch({ userId: studentId, fields: cleanFirestorePatch });
        }
      }
    } else {
      queuePendingUserPatch({ userId: studentId, fields: cleanFirestorePatch });
    }
    return { synced, error: lastError, student: updatedStudentRef };
  };

  // Persist global system settings immediately locally + broadcast cross-tab/cross-browser + resilient Firestore merge
  const persistGlobalSettingsPatch = async (patch: Record<string, any>): Promise<boolean> => {
    const nowMs = Date.now();
    const versionedPatch = {
      ...patch,
      updatedAt: patch.updatedAt || new Date(nowMs).toISOString(),
    };
    let mergedSettingsPayload: Record<string, any> = { ...systemSettings, ...versionedPatch };
    try {
      const raw = localStorage.getItem('raad_cached_system_settings');
      const existing = raw ? JSON.parse(raw) : {};
      mergedSettingsPayload = { ...existing, ...systemSettings, ...versionedPatch };
      localStorage.setItem('raad_cached_system_settings', JSON.stringify(mergedSettingsPayload));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('raad-system-settings-updated', { detail: mergedSettingsPayload })
        );
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('raad_platform_settings_sync_v1');
            bc.postMessage({ settings: mergedSettingsPayload, version: nowMs });
            bc.close();
          } catch {}
        }
        fetch('/api/platform-sync/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({ settings: mergedSettingsPayload, version: nowMs }),
        }).catch(() => {});
      }
    } catch {}
    const res = await runResilientFirestoreWrite(
      () => setDoc(doc(db, 'system_settings', 'global'), versionedPatch, { merge: true }),
      OperationType.WRITE,
      'system_settings/global'
    );
    if (res.synced) {
      clearPendingSystemSettingsPatch();
    } else {
      queuePendingSystemSettingsPatch(versionedPatch);
    }
    return Boolean(res.synced);
  };

  const readSyncedFirestoreCountMeta = (): {
    firestoreCount: number;
    activeCount: number;
    fetchedTotal?: number;
  } | null => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(LAST_FIRESTORE_COUNT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.firestoreCount === 'number' &&
        typeof parsed.activeCount === 'number'
      ) {
        return parsed;
      }
    } catch {}
    return null;
  };

  const saveSyncedFirestoreCountMeta = (
    firestoreCount: number,
    activeCount: number,
    fetchedTotal?: number
  ) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        LAST_FIRESTORE_COUNT_KEY,
        JSON.stringify({
          firestoreCount,
          activeCount,
          fetchedTotal: typeof fetchedTotal === 'number' ? fetchedTotal : firestoreCount,
          updatedAt: Date.now(),
        })
      );
    } catch {}
  };

  const mergeAuthoritativeRemoteStudents = (remoteUsers: StudentUser[]): StudentUser[] => {
    const activeRemote = filterActiveStudentsList(remoteUsers);
    const seenIds = new Set<string>();
    const seenTg = new Set<string>();
    const seenEmails = new Set<string>();

    for (const u of activeRemote) {
      if (u.id) seenIds.add(u.id);
      if (u.telegramId) seenTg.add(String(u.telegramId).trim());
      if (u.email && !u.email.toLowerCase().endsWith('@telegram.user')) {
        seenEmails.add(u.email.trim().toLowerCase());
      }
    }

    const extraFallbackTg: StudentUser[] = [];
    for (const localSt of filterActiveStudentsList(getAllLocalFallbackStudents([]))) {
      if (!localSt.id.startsWith('tg_')) continue;
      const tgStr = localSt.telegramId ? String(localSt.telegramId).trim() : '';
      const cleanEmail = localSt.email ? localSt.email.trim().toLowerCase() : '';
      if (
        seenIds.has(localSt.id) ||
        (tgStr && seenTg.has(tgStr)) ||
        (cleanEmail && !cleanEmail.endsWith('@telegram.user') && seenEmails.has(cleanEmail))
      ) {
        continue;
      }
      extraFallbackTg.push(localSt);
    }

    const combined = [...activeRemote, ...extraFallbackTg];
    combined.sort((a, b) => {
      const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tB - tA;
    });
    return combined;
  };

  // Fast user collection reader: 1 single live query when <= 120 students, fast large-page pagination above 120
  const fetchAllFirestoreUsersPaginated = async (
    expectedCount = 0
  ): Promise<{
    users: StudentUser[];
    fromCache: boolean;
    isComplete: boolean;
    quotaBlocked: boolean;
    timedOut: boolean;
  }> => {
    const collected: StudentUser[] = [];
    const seenDocIds = new Set<string>();
    const PAGE_SIZE = 100;
    const MAX_PAGES = 40;
    let lastDocSnap: any = null;
    let usedCache = false;
    let isComplete = false;

    const collectPageDocs = (snap: any) => {
      snap.forEach((d: any) => {
        if (!seenDocIds.has(d.id)) {
          seenDocIds.add(d.id);
          collected.push({ id: d.id, ...d.data() } as StudentUser);
        }
      });
    };

    try {
      // Fast single-shot path for typical active directories (<= 120 accounts): cuts 8+ sequential queries to 1 fast read
      if (expectedCount > 0 && expectedCount <= 120) {
        try {
          const singleShotSnap = await Promise.race([
            getDocsFromServer(collection(db, 'users')),
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('single_shot_timeout')), 5000)
            ),
          ]);
          if (singleShotSnap) {
            collectPageDocs(singleShotSnap);
            return {
              users: collected,
              fromCache: false,
              isComplete: true,
              quotaBlocked: false,
              timedOut: false,
            };
          }
        } catch (singleErr) {
          if (isQuotaExceededError(singleErr)) {
            const cachedSnap = await getDocsFromCache(collection(db, 'users')).catch(() => null);
            if (cachedSnap && !cachedSnap.empty) {
              collectPageDocs(cachedSnap);
            }
            return {
              users: collected,
              fromCache: true,
              isComplete: false,
              quotaBlocked: true,
              timedOut: false,
            };
          }
        }
      }

      let currentLimit = PAGE_SIZE;
      for (let pageIdx = 0; pageIdx < MAX_PAGES; pageIdx++) {
        const pageQuery = lastDocSnap
          ? query(collection(db, 'users'), orderBy(documentId()), startAfter(lastDocSnap), limit(currentLimit))
          : query(collection(db, 'users'), orderBy(documentId()), limit(currentLimit));

        let pageSnap: any = null;
        try {
          pageSnap = await Promise.race([
            getDocsFromServer(pageQuery),
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('page_timeout')), 6000)
            ),
          ]);
        } catch (pageErr) {
          if (isQuotaExceededError(pageErr)) {
            if (collected.length === 0) {
              const cachedSnap = await getDocsFromCache(collection(db, 'users')).catch(() => null);
              if (cachedSnap && !cachedSnap.empty) {
                collectPageDocs(cachedSnap);
                return {
                  users: collected,
                  fromCache: true,
                  isComplete: false,
                  quotaBlocked: true,
                  timedOut: false,
                };
              }
            }
            return {
              users: collected,
              fromCache: true,
              isComplete: false,
              quotaBlocked: true,
              timedOut: false,
            };
          }

          // Adaptive smaller batch retry (limit 25 with 6s timeout) if a 100-doc page timed out
          if (currentLimit > 25) {
            currentLimit = 25;
            const smallQuery = lastDocSnap
              ? query(collection(db, 'users'), orderBy(documentId()), startAfter(lastDocSnap), limit(25))
              : query(collection(db, 'users'), orderBy(documentId()), limit(25));
            try {
              pageSnap = await Promise.race([
                getDocsFromServer(smallQuery),
                new Promise<never>((_, reject) =>
                  window.setTimeout(() => reject(new Error('small_page_timeout')), 6000)
                ),
              ]);
            } catch (smallErr) {
              if (isQuotaExceededError(smallErr)) {
                return {
                  users: collected,
                  fromCache: true,
                  isComplete: false,
                  quotaBlocked: true,
                  timedOut: false,
                };
              }
            }
          }

          // Transient / timeout fallback to live-or-cache only if adaptive server retry also failed
          if (!pageSnap) {
            const liveFallback = await Promise.race([
              getDocs(pageQuery).catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ]);
            if (liveFallback) {
              pageSnap = liveFallback;
              if (liveFallback.metadata?.fromCache) {
                usedCache = true;
              }
            } else {
              if (collected.length === 0) {
                const cachedSnap = await getDocsFromCache(collection(db, 'users')).catch(() => null);
                if (cachedSnap && !cachedSnap.empty) {
                  collectPageDocs(cachedSnap);
                  usedCache = true;
                }
              }
              return {
                users: collected,
                fromCache: usedCache,
                isComplete: false,
                quotaBlocked: false,
                timedOut: true,
              };
            }
          }
        }

        if (!pageSnap || pageSnap.empty) {
          isComplete = !usedCache;
          break;
        }

        collectPageDocs(pageSnap);

        const docsArr = pageSnap.docs || [];
        if (docsArr.length < currentLimit) {
          isComplete = !usedCache;
          break;
        }
        lastDocSnap = docsArr[docsArr.length - 1];
      }

      // Sanity check: if pagination returned empty unexpectedly despite expectedCount > 0, do one unpaginated live retry
      if (collected.length === 0 && expectedCount > 0 && !usedCache) {
        const directSnap = await Promise.race([
          getDocsFromServer(collection(db, 'users')).catch(() => null),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
        ]);
        if (directSnap && !directSnap.empty) {
          collectPageDocs(directSnap);
          isComplete = true;
        }
      }

      return {
        users: collected,
        fromCache: usedCache,
        isComplete:
          isComplete &&
          !usedCache &&
          (expectedCount === 0 || collected.length >= Math.max(1, expectedCount - 5)),
        quotaBlocked: false,
        timedOut: false,
      };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return {
          users: collected,
          fromCache: true,
          isComplete: false,
          quotaBlocked: true,
          timedOut: false,
        };
      }
      return {
        users: collected,
        fromCache: usedCache,
        isComplete: false,
        quotaBlocked: false,
        timedOut: true,
      };
    }
  };

  const syncGlobalStudentCountIfChanged = (count: number) => {
    if (!Number.isFinite(count) || count < 0 || isQuotaExceededActive()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const clean = Math.floor(count);
    if (clean === lastPersistedGlobalCountRef.current) return;
    lastPersistedGlobalCountRef.current = clean;
    void persistGlobalSettingsPatch({ cachedStudentsCount: clean });
  };

  const syncAuthoritativeStudentsCountAndDirectory = async (
    options: { forceFull?: boolean; bypassCooldown?: boolean; isCancelled?: () => boolean } = {}
  ): Promise<{ count: number; ok: boolean; error?: string; quotaBlocked?: boolean }> => {
    const { forceFull = false, bypassCooldown = false, isCancelled } = options;

    let lastCheckedAt = 0;
    try {
      lastCheckedAt = Number(localStorage.getItem(ADMIN_COUNT_CHECKED_AT_KEY) || '0');
    } catch {}

    const savedMetaPre = readSyncedFirestoreCountMeta();
    const expectedFloorPre = Math.max(
      savedMetaPre?.activeCount || 0,
      savedMetaPre?.firestoreCount ? Math.floor(savedMetaPre.firestoreCount * 0.5) : 0,
      stableStudentCount > 2 ? Math.floor(stableStudentCount * 0.5) : 0
    );
    const looksTruncatedLocally =
      expectedFloorPre > 2 && studentsRef.current.length < expectedFloorPre;

    // Fast cooldown exit on passive re-renders (0 server/Firestore calls)
    const canUseCooldown =
      !forceFull &&
      !bypassCooldown &&
      !looksTruncatedLocally &&
      hasLoadedStudentsDirRef.current &&
      Date.now() - lastCheckedAt < COUNT_CHECK_COOLDOWN_MS &&
      studentsRef.current.length > 0;
    if (canUseCooldown && !isQuotaExceededActive()) {
      setStudentsQuotaBlockedNotice(false);
      return {
        count: Math.max(studentsRef.current.length, stableStudentCount),
        ok: true,
      };
    }

    if (forceFull) {
      await prepareFirestoreRetryProbe();
    } else if (isQuotaExceededActive() && studentsRef.current.length <= 1) {
      try {
        const lastRetryAt = Number(localStorage.getItem('raad_admin_quota_retry_at_v1') || '0');
        if (Date.now() - lastRetryAt >= 10 * 60 * 1000) {
          localStorage.setItem('raad_admin_quota_retry_at_v1', String(Date.now()));
          await prepareFirestoreRetryProbe();
        }
      } catch {}
    }

    const canHitFirestore =
      !isQuotaExceededActive() &&
      !(typeof navigator !== 'undefined' && navigator.onLine === false);

    // Run Express directory snapshot (fast memory check) + 1-read Firestore getCountFromServer IN PARALLEL (eliminates 7s+10.5s waterfall!)
    const serverPromise = Promise.race([
      fetchServerStudentsDirectorySnapshot({ sync: false }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);

    let preStartedCountPromise: Promise<any> | null = null;
    if (canHitFirestore) {
      try {
        localStorage.setItem(ADMIN_COUNT_CHECKED_AT_KEY, String(Date.now()));
      } catch {}
      preStartedCountPromise = Promise.race([
        getCountFromServer(collection(db, 'users')),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4800)),
      ]).catch((err) => {
        if (isQuotaExceededError(err)) {
          reportFirestoreListenerError(err, OperationType.LIST, 'users');
        }
        return null;
      });
    }

    const serverSnap = await serverPromise;
    if (isCancelled?.()) {
      return { count: Math.max(studentsRef.current.length, stableStudentCount), ok: true };
    }

    if (serverSnap) {
      serverDirectoryVersionRef.current = Math.max(
        serverDirectoryVersionRef.current,
        serverSnap.version || 0
      );
      if (serverSnap.firestoreQuotaBlocked && studentsRef.current.length === 0 && serverSnap.students.length === 0) {
        setStudentsQuotaBlockedNotice(true);
      }
      if (serverSnap.students.length > 0) {
        const mergedServer =
          serverSnap.firestoreCount !== null
            ? mergeAuthoritativeRemoteStudents(serverSnap.students)
            : filterActiveStudentsList(getAllLocalFallbackStudents(serverSnap.students));
        if (mergedServer.length > 0 && (mergedServer.length >= studentsRef.current.length || serverSnap.firestoreCount !== null)) {
          const isFullServerList =
            mergedServer.length > 1 ||
            (serverSnap.firestoreCount !== null && mergedServer.length >= serverSnap.firestoreCount);
          studentsRef.current = mergedServer;
          setStudents(mergedServer);
          const expectedCount =
            serverSnap.firestoreCount !== null
              ? Math.max(mergedServer.length, serverSnap.firestoreCount)
              : mergedServer.length;
          setStableStudentCount((prev) =>
            serverSnap.firestoreCount !== null ? expectedCount : Math.max(prev, expectedCount)
          );
          saveAdminStudentsDirectory(mergedServer, {
            emit: false,
            markDirectoryLoaded: isFullServerList,
            authoritative: isFullServerList,
          });
          if (isFullServerList) {
            hasLoadedStudentsDirRef.current = true;
            setHasLoadedStudentsDir(true);
            markAdminStudentsDirectoryLoaded(true);
          }
          persistStudentsCountFloor(expectedCount, isFullServerList);
          setStudentsRefreshError(null);
          if (
            !forceFull &&
            !preStartedCountPromise &&
            serverSnap.firestoreCount !== null &&
            mergedServer.length >= serverSnap.firestoreCount &&
            !serverSnap.firestoreQuotaBlocked
          ) {
            saveSyncedFirestoreCountMeta(serverSnap.firestoreCount, mergedServer.length, serverSnap.firestoreCount);
            adminStudentsSyncedThisSession = true;
            setStudentsQuotaBlockedNotice(false);
            syncGlobalStudentCountIfChanged(expectedCount);
            try {
              localStorage.setItem(ADMIN_STUDENTS_SYNCED_AT_KEY, String(Date.now()));
            } catch {}
            return { count: expectedCount, ok: true };
          }
        }
      } else if (studentsRef.current.length > 0) {
        pushStudentsListToServerDirectorySilent(studentsRef.current);
      }
    }

    if (!canHitFirestore || isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      if (studentsRef.current.length <= 2) {
        const [idbDir, idbSnap] = await Promise.all([
          loadAdminStudentsDirectoryIdb(),
          getDocsFromCache(collection(db, 'users')).catch(() => null),
        ]);
        const cachedList: StudentUser[] = [...idbDir];
        if (idbSnap && !idbSnap.empty) {
          idbSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as StudentUser));
        }
        if (cachedList.length > 0 && !isCancelled?.()) {
          const rescued = mergeAuthoritativeRemoteStudents(cachedList);
          if (rescued.length > studentsRef.current.length) {
            studentsRef.current = rescued;
            setStudents(rescued);
            saveAdminStudentsDirectory(rescued, {
              emit: false,
              markDirectoryLoaded: rescued.length > 1,
            });
            persistStudentsCountFloor(rescued.length);
          }
        }
      }
      const quotaActive = isQuotaExceededActive();
      const preservedCount = Math.max(
        studentsRef.current.length,
        stableStudentCount,
        loadCachedStudentsCount(systemSettings.cachedStudentsCount || 0)
      );
      setStableStudentCount((prev) => Math.max(prev, preservedCount));
      setStudentsQuotaBlockedNotice(quotaActive && studentsRef.current.length === 0);
      return {
        count: preservedCount,
        ok: true,
        quotaBlocked: quotaActive,
      };
    }

    try {
      const countSnap = await (preStartedCountPromise ||
        Promise.race([
          getCountFromServer(collection(db, 'users')),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4800)),
        ]));
      if (isCancelled?.() || !countSnap) {
        if (studentsRef.current.length <= 2) {
          const [idbDir, idbSnap] = await Promise.all([
            loadAdminStudentsDirectoryIdb(),
            getDocsFromCache(collection(db, 'users')).catch(() => null),
          ]);
          const cachedList: StudentUser[] = [...idbDir];
          if (idbSnap && !idbSnap.empty) {
            idbSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as StudentUser));
          }
          if (cachedList.length > 0 && !isCancelled?.()) {
            const rescued = mergeAuthoritativeRemoteStudents(cachedList);
            if (rescued.length > studentsRef.current.length) {
              studentsRef.current = rescued;
              setStudents(rescued);
              saveAdminStudentsDirectory(rescued, {
                emit: false,
                markDirectoryLoaded: rescued.length > 1,
              });
              persistStudentsCountFloor(rescued.length);
            }
          }
        }
        const preservedCount = Math.max(
          studentsRef.current.length,
          stableStudentCount,
          loadCachedStudentsCount(systemSettings.cachedStudentsCount || 0)
        );
        const hasPreservedList = Boolean(serverSnap && serverSnap.students.length > 0) || studentsRef.current.length > 0;
        return {
          count: preservedCount,
          ok: hasPreservedList || Boolean(isCancelled?.()),
          error:
            !countSnap && !hasPreservedList
              ? 'الشبكة بطيئة مؤقتاً — تم الإبقاء على البيانات المحفوظة، أعد المحاولة بعد لحظات.'
              : undefined,
        };
      }

      const firestoreCount = Number(countSnap.data()?.count ?? 0);
      // Persist authoritative server count immediately so reloads keep the real count even if full docs fetch fails
      persistStudentsCountFloor(firestoreCount, firestoreCount === 0);
      if (firestoreCount === 0) {
        studentsRef.current = [];
        setStudents([]);
        setStableStudentCount(0);
        adminStudentsSyncedThisSession = true;
        hasLoadedStudentsDirRef.current = true;
        setHasLoadedStudentsDir(true);
        markAdminStudentsDirectoryLoaded(true);
        setStudentsQuotaBlockedNotice(false);
        setStudentsRefreshError(null);
        saveAdminStudentsDirectory([], {
          emit: false,
          allowEmpty: true,
          markDirectoryLoaded: true,
          authoritative: true,
        });
        saveSyncedFirestoreCountMeta(0, 0, 0);
        syncGlobalStudentCountIfChanged(0);
        try {
          localStorage.setItem(ADMIN_STUDENTS_SYNCED_AT_KEY, String(Date.now()));
        } catch {}
        return { count: 0, ok: true };
      }
      if (firestoreCount > 0) {
        setStableStudentCount((prev) => Math.max(prev, firestoreCount));
      }

      const savedMeta = readSyncedFirestoreCountMeta();
      const expectedActiveMin = savedMeta?.activeCount || firestoreCount;
      const needsFullDocsFetch =
        forceFull ||
        !hasLoadedStudentsDirRef.current ||
        !savedMeta ||
        firestoreCount !== savedMeta.firestoreCount ||
        savedMeta.fetchedTotal !== firestoreCount ||
        studentsRef.current.length < expectedActiveMin ||
        (firestoreCount > 2 && studentsRef.current.length <= 2);

      if (!needsFullDocsFetch) {
        adminStudentsSyncedThisSession = true;
        hasLoadedStudentsDirRef.current = true;
        setHasLoadedStudentsDir(true);
        markAdminStudentsDirectoryLoaded(true);
        setStudentsQuotaBlockedNotice(false);
        setStudentsRefreshError(null);
        const resolvedCount = Math.max(studentsRef.current.length, firestoreCount);
        persistStudentsCountFloor(resolvedCount, true);
        saveSyncedFirestoreCountMeta(firestoreCount, studentsRef.current.length, firestoreCount);
        setStableStudentCount(resolvedCount);
        syncGlobalStudentCountIfChanged(resolvedCount);
        try {
          localStorage.setItem(ADMIN_STUDENTS_SYNCED_AT_KEY, String(Date.now()));
        } catch {}
        return {
          count: resolvedCount,
          ok: true,
        };
      }

      if (firestoreCount > 0) {
        syncGlobalStudentCountIfChanged(Math.max(studentsRef.current.length, firestoreCount));
      }

      const fetchRes = await fetchAllFirestoreUsersPaginated(firestoreCount);
      if (isCancelled?.()) {
        return {
          count: Math.max(studentsRef.current.length, firestoreCount, stableStudentCount),
          ok: true,
        };
      }

      if (fetchRes.users.length === 0 && firestoreCount > 0) {
        if (studentsRef.current.length <= 2) {
          const [idbDir, idbSnap] = await Promise.all([
            loadAdminStudentsDirectoryIdb(),
            getDocsFromCache(collection(db, 'users')).catch(() => null),
          ]);
          const cachedList: StudentUser[] = [...idbDir];
          if (idbSnap && !idbSnap.empty) {
            idbSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as StudentUser));
          }
          if (cachedList.length > 0 && !isCancelled?.()) {
            const rescued = mergeAuthoritativeRemoteStudents(cachedList);
            if (rescued.length > studentsRef.current.length) {
              studentsRef.current = rescued;
              setStudents(rescued);
              saveAdminStudentsDirectory(rescued, {
                emit: false,
                markDirectoryLoaded: rescued.length > 1,
              });
              persistStudentsCountFloor(rescued.length);
            }
          }
        }
        const preservedCount = Math.max(studentsRef.current.length, firestoreCount, stableStudentCount);
        const hasPreservedList = Boolean(serverSnap && serverSnap.students.length > 0) || studentsRef.current.length > 0;
        return {
          count: preservedCount,
          ok: hasPreservedList,
          quotaBlocked: fetchRes.quotaBlocked,
          error: hasPreservedList
            ? undefined
            : fetchRes.quotaBlocked
              ? 'حصة قاعدة البيانات ممتلئة مؤقتاً — تم الإبقاء على بيانات الطلاب المحفوظة مسبقاً دون مسحها.'
              : 'تعذر استكمال جلب القائمة من قاعدة البيانات الآن — تم الإبقاء على البيانات المحفوظة مسبقاً دون مسحها.',
        };
      }

      const remoteActiveUsers = mergeAuthoritativeRemoteStudents(fetchRes.users);

      // CRITICAL GUARD: NEVER let a partial cache/timed-out subset (e.g. 2 cached users) overwrite an existing larger directory (e.g. 76 students)
      const isTruncatedPartialFetch =
        !fetchRes.isComplete ||
        fetchRes.fromCache ||
        (firestoreCount > 5 && fetchRes.users.length < Math.floor(firestoreCount * 0.6));

      if (
        isTruncatedPartialFetch &&
        (studentsRef.current.length > remoteActiveUsers.length ||
          (firestoreCount > 5 && remoteActiveUsers.length <= 2))
      ) {
        const mergedWithExisting = mergeAuthoritativeRemoteStudents([
          ...studentsRef.current,
          ...remoteActiveUsers,
        ]);
        studentsRef.current = mergedWithExisting;
        setStudents(mergedWithExisting);
        const preservedCount = Math.max(mergedWithExisting.length, firestoreCount, stableStudentCount);
        setStableStudentCount(preservedCount);
        const stillTruncated = firestoreCount > 5 && mergedWithExisting.length < Math.floor(firestoreCount * 0.6);
        if (stillTruncated) {
          adminStudentsSyncedThisSession = false;
          hasLoadedStudentsDirRef.current = false;
          setHasLoadedStudentsDir(false);
          markAdminStudentsDirectoryLoaded(false);
        }
        saveAdminStudentsDirectory(mergedWithExisting, {
          emit: false,
          markDirectoryLoaded: !stillTruncated && mergedWithExisting.length > 2,
          authoritative: false,
        });
        return {
          count: preservedCount,
          ok: mergedWithExisting.length > 0,
          quotaBlocked: fetchRes.quotaBlocked,
          error: undefined,
        };
      }

      // Guard against overwriting a populated saved list if Firestore returned empty unexpectedly
      if (remoteActiveUsers.length === 0 && studentsRef.current.length > 0 && firestoreCount > 0) {
        return {
          count: Math.max(studentsRef.current.length, firestoreCount, stableStudentCount),
          ok: true,
          error: undefined,
        };
      }

      const finalAuthoritativeCount = Math.max(remoteActiveUsers.length, firestoreCount);
      studentsRef.current = remoteActiveUsers;
      setStudents(remoteActiveUsers);
      setStableStudentCount(finalAuthoritativeCount);
      adminStudentsSyncedThisSession = !isTruncatedPartialFetch;
      hasLoadedStudentsDirRef.current = !isTruncatedPartialFetch || remoteActiveUsers.length > 2;
      setHasLoadedStudentsDir(!isTruncatedPartialFetch || remoteActiveUsers.length > 2);
      setStudentsQuotaBlockedNotice(false);
      setStudentsRefreshError(null);
      syncedAdminStudentAttemptIds.clear();
      saveAdminStudentsDirectory(remoteActiveUsers, {
        emit: false,
        allowEmpty: firestoreCount === 0,
        markDirectoryLoaded: !isTruncatedPartialFetch,
        authoritative: !isTruncatedPartialFetch,
      });
      markAdminStudentsDirectoryLoaded(!isTruncatedPartialFetch);
      persistStudentsCountFloor(finalAuthoritativeCount, !isTruncatedPartialFetch);
      saveSyncedFirestoreCountMeta(
        firestoreCount,
        remoteActiveUsers.length,
        isTruncatedPartialFetch ? fetchRes.users.length : firestoreCount
      );
      syncGlobalStudentCountIfChanged(finalAuthoritativeCount);
      if (remoteActiveUsers.length > 0) {
        pushStudentsListToServerDirectorySilent(remoteActiveUsers);
      }
      try {
        localStorage.setItem(ADMIN_STUDENTS_SYNCED_AT_KEY, String(Date.now()));
      } catch {}
      return { count: finalAuthoritativeCount, ok: true };
    } catch (err) {
      reportFirestoreListenerError(err, OperationType.LIST, 'users');
      const quotaHit = isQuotaExceededError(err) || isQuotaExceededActive();
      if (studentsRef.current.length <= 2) {
        const [idbDir, idbSnap] = await Promise.all([
          loadAdminStudentsDirectoryIdb(),
          getDocsFromCache(collection(db, 'users')).catch(() => null),
        ]);
        const cachedList: StudentUser[] = [...idbDir];
        if (idbSnap && !idbSnap.empty) {
          idbSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as StudentUser));
        }
        if (cachedList.length > 0 && !isCancelled?.()) {
          const rescued = mergeAuthoritativeRemoteStudents(cachedList);
          if (rescued.length > studentsRef.current.length) {
            studentsRef.current = rescued;
            setStudents(rescued);
            saveAdminStudentsDirectory(rescued, {
              emit: false,
              markDirectoryLoaded: rescued.length > 1,
            });
            persistStudentsCountFloor(rescued.length);
          }
        }
      }
      if (quotaHit && studentsRef.current.length === 0) {
        setStudentsQuotaBlockedNotice(true);
      }
      const preservedCount = Math.max(
        studentsRef.current.length,
        stableStudentCount,
        loadCachedStudentsCount(systemSettings.cachedStudentsCount || 0)
      );
      const hasPreservedList = studentsRef.current.length > 0;
      return {
        count: preservedCount,
        ok: hasPreservedList,
        quotaBlocked: quotaHit,
        error: hasPreservedList
          ? undefined
          : quotaHit
            ? 'حصة قاعدة البيانات ممتلئة مؤقتاً — تم الحفاظ على قائمة الطلاب المحفوظة مسبقاً دون مسحها.'
            : 'تعذر الاتصال بقاعدة البيانات حالياً — يرجى المحاولة مرة أخرى.',
      };
    }
  };

  // Manual Full Data Refresh ("تحديث بيانات الطلاب") — never wipes previously saved students & minimizes Firestore reads
  const handleManualRefreshAllData = async () => {
    setStudentsRefreshError(null);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (studentsRef.current.length === 0) {
        setStudentsRefreshError(
          'لا يوجد اتصال بالإنترنت حالياً — يرجى التحقق من الشبكة ثم المحاولة مرة أخرى.'
        );
      }
      notifySave('لا يوجد اتصال بالإنترنت حالياً — تم الحفاظ على قائمة الطلاب المحفوظة');
      return;
    }

    setIsRefreshingData(true);
    try {
      await prepareFirestoreRetryProbe();

      const syncRes = await syncAuthoritativeStudentsCountAndDirectory({
        forceFull: true,
        bypassCooldown: true,
      });

      // Fallback local rescue if directory still appears smaller or empty after remote attempt (never rescue if server confirmed 0)
      if (!(syncRes.ok && syncRes.count === 0) && studentsRef.current.length <= 2) {
        const [idbDir, idbSnap] = await Promise.all([
          loadAdminStudentsDirectoryIdb().catch(() => [] as StudentUser[]),
          getDocsFromCache(collection(db, 'users')).catch(() => null),
        ]);
        const rescuePool: StudentUser[] = [...idbDir];
        if (idbSnap && !idbSnap.empty) {
          idbSnap.forEach((d) => rescuePool.push({ id: d.id, ...d.data() } as StudentUser));
        }
        if (rescuePool.length > 0) {
          const rescued = mergeAuthoritativeRemoteStudents([...studentsRef.current, ...rescuePool]);
          if (rescued.length > studentsRef.current.length) {
            studentsRef.current = rescued;
            setStudents(rescued);
            persistStudentsCountFloor(rescued.length, rescued.length > 1);
          }
        }
      }

      if (studentsRef.current.length > 0) {
        saveAdminStudentsDirectory(studentsRef.current, {
          emit: false,
          markDirectoryLoaded: true,
        });
        markAdminStudentsPinned(studentsRef.current.length);
        setStudentsRefreshError(null);
        setStudentsQuotaBlockedNotice(false);
      }

      const resolvedTotal =
        syncRes.ok && !syncRes.quotaBlocked
          ? Math.max(studentsRef.current.length, syncRes.count)
          : Math.max(studentsRef.current.length, syncRes.count, stableStudentCount);
      setStableStudentCount((prev) =>
        syncRes.ok && !syncRes.quotaBlocked ? resolvedTotal : Math.max(prev, resolvedTotal)
      );

      if (syncRes.ok || studentsRef.current.length > 0) {
        setStudentsRefreshError(null);
        notifySave(
          syncRes.quotaBlocked
            ? `تم التحقق والحفاظ على بيانات الطلاب المحفوظة (${resolvedTotal} طالب · ${studentsRef.current.length} حساب ظاهر).`
            : `تم تحديث بيانات الطلاب بنجاح! إجمالي الطلاب: ${resolvedTotal} طالب (${studentsRef.current.length} حساب ظاهر).`
        );
      } else {
        setStudentsRefreshError(
          syncRes.error ||
            'تعذر جلب الطلاب من الخادم حالياً — تأكد من الاتصال ثم أعد المحاولة بعد قليل.'
        );
        notifySave('تعذر إتمام التحديث من الخادم حالياً — يرجى المحاولة مرة أخرى');
      }
    } catch (err: any) {
      const quotaHit = isQuotaExceededError(err) || isQuotaExceededActive();
      if (quotaHit) {
        reportFirestoreListenerError(err, OperationType.LIST, 'users');
        if (studentsRef.current.length === 0) {
          setStudentsQuotaBlockedNotice(true);
        }
      }
      const preservedTotal = Math.max(studentsRef.current.length, stableStudentCount);
      if (studentsRef.current.length > 0) {
        setStudentsRefreshError(null);
        notifySave(`تم الحفاظ على قائمة الطلاب المحفوظة بنجاح (${preservedTotal} طالب).`);
      } else {
        setStudentsRefreshError(
          quotaHit
            ? 'حصة قاعدة البيانات ممتلئة مؤقتاً، يرجى المحاولة لاحقاً عند تجدد الحصة.'
            : 'تعذر الاتصال بالخادم حالياً — يرجى المحاولة مرة أخرى بعد قليل.'
        );
        notifySave('تعذر جلب التحديثات حالياً — يرجى المحاولة مرة أخرى');
      }
    } finally {
      setIsRefreshingData(false);
    }
  };

  // Subscribe to local unified catalog + authoritative students directory + SSE once on mount
  useEffect(() => {
    let cancelled = false;

    void syncCourseCoversFromServerFallback().then(() => {
      if (!cancelled) {
        setCourses((prev) => hydrateCoursesWithPersistedCovers(prev));
      }
    });
    const unsubCatalog = subscribeCatalogUpdated((snap) => {
      if (cancelled) return;
      if (snap.courses.length > 0) {
        setCourses(hydrateCoursesWithPersistedCovers(snap.courses));
      }
      setSections(snap.sections);
      setResources(snap.resources);
      setItems(snap.contentItems);
    });

    // 2. Count-first synchronization (server snapshot first in ~20ms; respects cooldown to minimize Firestore reads)
    void syncAuthoritativeStudentsCountAndDirectory({
      bypassCooldown: false,
      isCancelled: () => cancelled,
    });

    // 3. Real-time Server-Sent Events stream (Preview Express only; skipped cleanly on Vercel 404 to prevent reconnect loops)
    let eventSource: EventSource | null = null;
    let focusListenersAttached = false;
    let lastFocusMetaCheckAt = 0;

    const handleVisibilityOrFocus = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusMetaCheckAt < 10_000) return;
      lastFocusMetaCheckAt = now;

      void fetchServerStudentsDirectoryMeta(false).then((meta) => {
        if (cancelled) return;
        if (!meta) {
          // On Vercel / serverless (no Express SSE): check lightweight 1-read Firestore count when Admin returns to tab
          if (!isQuotaExceededActive()) {
            void getCountFromServer(collection(db, 'users'))
              .then((cSnap) => {
                if (cancelled) return;
                const remoteCount = Number(cSnap?.data()?.count ?? -1);
                if (remoteCount >= 0 && remoteCount !== studentsRef.current.length) {
                  void syncAuthoritativeStudentsCountAndDirectory({
                    forceFull: false,
                    bypassCooldown: true,
                    isCancelled: () => cancelled,
                  });
                }
              })
              .catch(() => {});
          }
          return;
        }
        const hasNewStudentsOnServer =
          meta.version > serverDirectoryVersionRef.current && meta.count !== studentsRef.current.length;
        if (hasNewStudentsOnServer) {
          void fetchServerStudentsDirectorySnapshot().then((snap) => {
            if (cancelled || !snap) return;
            serverDirectoryVersionRef.current = Math.max(
              serverDirectoryVersionRef.current,
              snap.version || 0
            );
            const merged = filterActiveStudentsList(
              getAllLocalFallbackStudents([...studentsRef.current, ...snap.students])
            );
            if (merged.length >= studentsRef.current.length) {
              studentsRef.current = merged;
              setStudents(merged);
              setStableStudentCount((prev) => Math.max(prev, merged.length));
              saveAdminStudentsDirectory(merged, {
                emit: false,
                markDirectoryLoaded: merged.length > 1 || hasLoadedStudentsDirRef.current,
              });
              if (merged.length > 1) {
                hasLoadedStudentsDirRef.current = true;
                setHasLoadedStudentsDir(true);
              }
            }
          });
        }
      });
    };

    void fetchServerStudentsDirectoryMeta(false).then((meta) => {
      if (cancelled || !meta) return;

      try {
        if (typeof EventSource !== 'undefined') {
          eventSource = new EventSource('/api/students-directory/events');
          eventSource.onmessage = (ev) => {
            if (cancelled) return;
            try {
              const payload = JSON.parse(ev.data || '{}');
              const incomingVersion = typeof payload.version === 'number' ? payload.version : 0;
              const incomingCount = typeof payload.count === 'number' ? payload.count : -1;
              const shouldPull =
                payload.type === 'updated' ||
                incomingVersion > serverDirectoryVersionRef.current ||
                (incomingCount >= 0 && incomingCount !== studentsRef.current.length);
              if (!shouldPull) return;

              if (incomingVersion > serverDirectoryVersionRef.current) {
                serverDirectoryVersionRef.current = incomingVersion;
              }
              void fetchServerStudentsDirectorySnapshot().then((snap) => {
                if (cancelled || !snap) return;
                serverDirectoryVersionRef.current = Math.max(
                  serverDirectoryVersionRef.current,
                  snap.version || 0
                );
                const nextList =
                  snap.firestoreCount !== null
                    ? mergeAuthoritativeRemoteStudents(snap.students)
                    : filterActiveStudentsList(getAllLocalFallbackStudents(snap.students));
                if (payload.reason === 'reset') {
                  studentsRef.current = [];
                  setStudents([]);
                  setStableStudentCount(0);
                  setBannedAccountsList([]);
                  void wipeAllAdminStudentsCachesCompletely();
                  return;
                }
                if (nextList.length === 0 && studentsRef.current.length > 0 && payload.reason !== 'purge') return;
                if (
                  payload.reason !== 'purge' &&
                  payload.reason !== 'unban' &&
                  nextList.length < studentsRef.current.length
                ) {
                  return;
                }
                const isFullList =
                  payload.reason === 'purge' ||
                  nextList.length > 1 ||
                  (snap.firestoreCount !== null && nextList.length >= snap.firestoreCount);
                studentsRef.current = nextList;
                setStudents(nextList);
                const expectedCount =
                  payload.reason === 'purge'
                    ? nextList.length
                    : snap.firestoreCount !== null
                    ? Math.max(nextList.length, snap.firestoreCount)
                    : nextList.length;
                setStableStudentCount((prev) =>
                  payload.reason === 'purge' || snap.firestoreCount !== null
                    ? expectedCount
                    : Math.max(prev, expectedCount)
                );
                saveAdminStudentsDirectory(nextList, {
                  emit: false,
                  allowEmpty: payload.reason === 'purge',
                  markDirectoryLoaded: isFullList,
                  authoritative: payload.reason === 'purge',
                });
                if (isFullList) {
                  hasLoadedStudentsDirRef.current = true;
                  setHasLoadedStudentsDir(true);
                }
                if (snap.firestoreQuotaBlocked && nextList.length === 0) {
                  setStudentsQuotaBlockedNotice(true);
                }
                if (snap.firestoreCount !== null) {
                  saveSyncedFirestoreCountMeta(snap.firestoreCount, nextList.length);
                  if (nextList.length >= snap.firestoreCount) {
                    adminStudentsSyncedThisSession = true;
                    setStudentsQuotaBlockedNotice(false);
                  }
                }
              });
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

      window.addEventListener('focus', handleVisibilityOrFocus);
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
      focusListenersAttached = true;
    });

    return () => {
      cancelled = true;
      unsubCatalog();
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
      if (focusListenersAttached) {
        window.removeEventListener('focus', handleVisibilityOrFocus);
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      }
    };
  }, []);

  // Sync versioned catalog cleanly (0 Firestore reads if unchanged, never resets SSE or students directory)
  useEffect(() => {
    let cancelled = false;

    syncCatalogFromFirestore({
      remoteVersion: systemSettings.catalogUpdatedAt,
      includeContent: true,
    }).then((snap) => {
      if (cancelled) return;
      setSections(snap.sections);
      setResources(snap.resources);
      setItems(snap.contentItems);
      if (snap.courses.length > 0) {
        setCourses(hydrateCoursesWithPersistedCovers(snap.courses));
        pushCourseCoversToServerSilent(snap.courses);
        setSelectedCourseId((prev) =>
          snap.courses.some((c) => c.id === prev) ? prev : snap.courses[0].id
        );
        const validIntroId = snap.courses.some((c) => c.id === selectedIntroCourseIdRef.current)
          ? selectedIntroCourseIdRef.current
          : snap.courses[0].id;
        setSelectedIntroCourseId(validIntroId);
        const targetIntroCourse = snap.courses.find((c) => c.id === validIntroId);
        if (targetIntroCourse?.introLesson) {
          setIntroLessonState(targetIntroCourse.introLesson);
        }

        const validFeaturesId = snap.courses.some((c) => c.id === selectedFeaturesCourseIdRef.current)
          ? selectedFeaturesCourseIdRef.current
          : snap.courses[0].id;
        setSelectedFeaturesCourseId(validFeaturesId);
        const targetFeaturesCourse = snap.courses.find((c) => c.id === validFeaturesId);
        if (targetFeaturesCourse?.features) {
          setFeaturesState(targetFeaturesCourse.features);
        }
      }
      if (snap.sections.length > 0) {
        setSelectedSectionId((prev) => prev || snap.sections[0].id);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [systemSettings.catalogUpdatedAt]);

  // Fast 1-read count check when switching to the Students tab so brand-new mobile/remote signups show up immediately
  const lastStudentsTabSyncAtRef = useRef<number>(0);
  useEffect(() => {
    if (activeTab !== 'students') return;
    const now = Date.now();
    if (now - lastStudentsTabSyncAtRef.current < 6000) return;
    lastStudentsTabSyncAtRef.current = now;
    let cancelled = false;
    void syncAuthoritativeStudentsCountAndDirectory({
      forceFull: false,
      bypassCooldown: true,
      isCancelled: () => cancelled,
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  // Lazy load exam_attempts ONLY for the single student whose dossier the admin expands (0 reads on Admin open!)
  useEffect(() => {
    if (!expandedStudentId) return;
    const targetSt = studentsRef.current.find((s) => s.id === expandedStudentId);
    const candidateIds = Array.from(
      new Set(
        [
          expandedStudentId,
          ...(targetSt?.telegramId ? [`tg_${String(targetSt.telegramId).trim()}`] : []),
        ].filter(Boolean)
      )
    ).slice(0, 10);

    // Always merge locally cached attempts immediately (0 Firestore reads)
    const localCachedForStudent = candidateIds.flatMap((cid) => getCachedExamAttempts(cid));
    if (localCachedForStudent.length > 0) {
      setExamAttempts((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const additions = localCachedForStudent.filter((a) => a.id && !seen.has(a.id));
        if (additions.length === 0) return prev;
        return [...additions, ...prev].sort((a, b) => {
          const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return tB - tA;
        });
      });
    }

    if (syncedAdminStudentAttemptIds.has(expandedStudentId) || isQuotaExceededActive()) return;

    let cancelled = false;
    const attemptsQuery =
      candidateIds.length > 1
        ? query(collection(db, 'exam_attempts'), where('userId', 'in', candidateIds))
        : query(collection(db, 'exam_attempts'), where('userId', '==', expandedStudentId));

    Promise.race([
      getDocs(attemptsQuery),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
    ])
      .then((snapshot) => {
        if (cancelled || !snapshot) return;
        const studentList: ExamAttempt[] = [...localCachedForStudent];
        const seenAttemptIds = new Set(studentList.map((a) => a.id));
        snapshot.forEach((d) => {
          if (!seenAttemptIds.has(d.id)) {
            seenAttemptIds.add(d.id);
            studentList.push({ id: d.id, ...d.data() } as ExamAttempt);
          }
        });
        syncedAdminStudentAttemptIds.add(expandedStudentId);
        setExamAttempts((prev) => {
          const candidateSet = new Set(candidateIds);
          const others = prev.filter((a) => !candidateSet.has(a.userId));
          const merged = [...studentList, ...others].sort((a, b) => {
            const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return tB - tA;
          });
          try {
            localStorage.setItem(ADMIN_ATTEMPTS_CACHE_KEY, JSON.stringify(merged.slice(0, 500)));
          } catch (e) {}
          return merged;
        });
      })
      .catch((error) => {
        reportFirestoreListenerError(error, OperationType.LIST, 'exam_attempts');
      });

    return () => {
      cancelled = true;
    };
  }, [expandedStudentId]);

  // Sync lock settings ONLY when lock-related remote props change & user isn't actively editing draft
  useEffect(() => {
    if (lockDraftDirtyRef.current) return;
    setLockSettings({
      isPlatformLocked: systemSettings.isPlatformLocked,
      lockReason: systemSettings.lockReason,
      maintenanceStyle: systemSettings.maintenanceStyle === 'not_found' ? 'not_found' : 'normal',
      lockMessage: systemSettings.lockMessage || 'المنصة مغلقة حالياً، يرجى المحاولة لاحقاً.',
      maintenanceMessage: systemSettings.maintenanceMessage || 'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.',
      subscriptionMessage: systemSettings.subscriptionMessage || 'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.',
      whatsappNumber: systemSettings.whatsappNumber || '966500000000',
      telegramUsername: systemSettings.telegramUsername || '@raad_aksam',
      topAchieversUrl: systemSettings.topAchieversUrl || systemSettings.features?.topAchieversUrl || '',
    });
  }, [
    systemSettings.isPlatformLocked,
    systemSettings.lockReason,
    systemSettings.maintenanceStyle,
    systemSettings.lockMessage,
    systemSettings.maintenanceMessage,
    systemSettings.subscriptionMessage,
    systemSettings.whatsappNumber,
    systemSettings.telegramUsername,
    systemSettings.topAchieversUrl,
  ]);

  // Sync non-lock settings when props change
  useEffect(() => {
    setFooterSettings({
      followUsUrl: systemSettings.followUsUrl || '',
      topAchieversUrl: systemSettings.topAchieversUrl || systemSettings.features?.topAchieversUrl || '',
    });
    setAnnouncementState(systemSettings.announcement);
    const mergedNotifs = mergePlatformNotifications(
      loadCachedNotifications(),
      Array.isArray(systemSettings.notifications) ? systemSettings.notifications : [],
      loadPersistentNotificationsStore().deletedIds
    );
    setNotificationsList(mergedNotifs);
    if (mergedNotifs.length > 0) {
      pushServerNotificationsSnapshotSilent({ notifications: mergedNotifs });
    }
    if (!liveStreamDraftDirtyRef.current) {
      setLiveStreamState(systemSettings.liveStream);
    }
    setSelectedThemeId(systemSettings.activeTheme?.id || THEME_PRESETS[0].id);
    if (systemSettings.introLesson) {
      const activeIntroCourse = courses.find((c) => c.id === selectedIntroCourseId);
      if (activeIntroCourse?.introLesson) {
        setIntroLessonState(activeIntroCourse.introLesson);
      } else {
        setIntroLessonState(systemSettings.introLesson);
      }
    }
    if (systemSettings.features) {
      const activeFeaturesCourse = courses.find((c) => c.id === selectedFeaturesCourseId);
      if (activeFeaturesCourse?.features) {
        setFeaturesState(activeFeaturesCourse.features);
      } else {
        setFeaturesState(systemSettings.features);
      }
    }
    if (!uploadingAuthImageKey) {
      setAuthImagesState({
        landingHeroImageUrl: resolveLandingHeroImageUrl(systemSettings.authImages?.landingHeroImageUrl),
        loginStudioImageUrl: resolveLoginStudioImageUrl(systemSettings.authImages?.loginStudioImageUrl),
        loginCardBannerUrl: systemSettings.authImages?.loginCardBannerUrl || '',
        loginBackgroundImageUrl: systemSettings.authImages?.loginBackgroundImageUrl || '',
        loginLogoUrl: systemSettings.authImages?.loginLogoUrl || '',
        updatedAt: systemSettings.authImages?.updatedAt,
      });
    }
  }, [systemSettings]);

  const notifySave = (
    msg = 'تم الحفظ بنجاح!',
    details?: {
      subtitle?: string;
      variant?: 'success' | 'warning' | 'error';
      durationMs?: number;
      actionLabel?: string;
      onAction?: () => void;
    }
  ) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const inferredVariant: 'success' | 'warning' | 'error' = details?.variant
      ? details.variant
      : msg.includes('خطأ') || msg.includes('تعذر') || msg.includes('يرجى')
      ? 'error'
      : 'success';
    setSaveStatus(msg);
    setSaveToastDetails({
      title: msg,
      subtitle: details?.subtitle,
      variant: inferredVariant,
      actionLabel: details?.actionLabel,
      onAction: details?.onAction,
    });
    const timeoutMs =
      details?.durationMs ??
      (details?.actionLabel ? 12000 : details?.subtitle ? 5500 : 3500);
    toastTimerRef.current = window.setTimeout(() => {
      setSaveStatus(null);
      setSaveToastDetails(null);
      toastTimerRef.current = null;
    }, timeoutMs);
  };

  const handleRetryCloudSync = async (specificItemId?: string) => {
    if (isRetryingSyncRef.current) return;
    isRetryingSyncRef.current = true;
    setIsRetryingSync(true);
    try {
      const wasQuotaBlocked = isQuotaExceededActive();
      const pendingIds = specificItemId
        ? [specificItemId]
        : getPendingCatalogDocIds('content_items');

      if (pendingIds.length === 0 && !getLastFirestoreSyncFailure()) {
        notifySave('لا توجد عناصر معلقة للمزامنة حالياً ✓', {
          subtitle: 'جميع الاختبارات والبيانات محدثة محلياً وسحابياً.',
          variant: 'success',
          durationMs: 4000,
        });
        return;
      }

      if (wasQuotaBlocked) {
        notifySave('تم بلوغ حد القراءة/الكتابة اليومي في Firestore', {
          subtitle:
            'تتجدد الحصة اليومية تلقائياً منتصف الليل (بتوقيت المحيط الهادئ). النسخة المحلية محفوظة بالكامل ولن تُحذف.',
          variant: 'warning',
          durationMs: 9000,
        });
        return;
      }

      await prepareFirestoreRetryProbe();
      const catalogSnapshot = getCachedCatalogSnapshot();
      const knownPool = catalogSnapshot.contentItems.length > 0 ? catalogSnapshot.contentItems : items;

      const packErrors: string[] = [];
      let hitQuota = false;
      for (const pid of pendingIds) {
        if (isQuotaExceededActive()) {
          hitQuota = true;
          break;
        }
        const candidate = knownPool.find((it) => it.id === pid) || items.find((it) => it.id === pid);
        if (candidate && candidate.type === 'exam' && Array.isArray(candidate.questions) && candidate.questions.length > 0) {
          const packCheck = await ensureExamImagePacksCommitted(candidate.questions);
          if (!packCheck.allSynced && packCheck.lastErrorUserMessage) {
            packErrors.push(packCheck.lastErrorUserMessage);
          }
          if (packCheck.lastErrorCode === 'resource-exhausted') {
            hitQuota = true;
            break;
          }
        }
      }

      if (hitQuota || isQuotaExceededActive()) {
        setPendingCatalogItemIds(getPendingCatalogDocIds('content_items'));
        setLastSyncFailure(getLastFirestoreSyncFailure());
        notifySave('تم بلوغ حد القراءة/الكتابة اليومي في Firestore', {
          subtitle:
            'توقفت المزامنة تلقائياً لحماية الحصة ومنع التكرار. بياناتك المحلية محفوظة بأمان ولن تُحذف.',
          variant: 'warning',
          durationMs: 10000,
        });
        return;
      }

      const flushRes = await flushPendingFirestoreSync({ forceRetry: false });
      const remainingIds = getPendingCatalogDocIds('content_items');
      const latestFailure = getLastFirestoreSyncFailure();
      setPendingCatalogItemIds(remainingIds);
      setLastSyncFailure(latestFailure);

      const targetStillPending = specificItemId
        ? remainingIds.includes(specificItemId)
        : remainingIds.length > 0;

      if (flushRes.failed === 0 && !targetStillPending && packErrors.length === 0) {
        await bumpCatalogVersion(undefined, { version: Date.now() });
        notifySave('تمت المزامنة السحابية بنجاح ✓', {
          subtitle: 'تم رفع وحفظ الاختبار وجميع بياناته في السحابة وأصبح متاحاً للطلاب.',
          variant: 'success',
          durationMs: 5500,
        });
      } else {
        const firstErr = flushRes.errors[0];
        const reasonText =
          firstErr?.userMessage ||
          packErrors[0] ||
          latestFailure?.userMessage ||
          'لا يزال الاتصال أو السحابة يرفض الحفظ.';
        const codeSuffix = firstErr?.code
          ? ` (الرمز: ${firstErr.code})`
          : latestFailure?.code
          ? ` (الرمز: ${latestFailure.code})`
          : '';
        console.error('[ManualCloudSyncRetryFailed]', {
          specificItemId,
          flushRes,
          packErrors,
          remainingIds,
          latestFailure,
        });
        notifySave('تعذرت المزامنة مع السحابة — النسخة المحلية محفوظة بأمان', {
          subtitle: `${reasonText}${codeSuffix}`,
          variant: firstErr?.code === 'doc-too-large' || firstErr?.code === 'invalid-argument' || firstErr?.code === 'permission-denied' ? 'error' : 'warning',
          actionLabel: 'إعادة محاولة المزامنة',
          onAction: () => {
            void handleRetryCloudSync(specificItemId);
          },
          durationMs: 14000,
        });
      }
    } catch (err: any) {
      const formatted = formatFirestoreSyncError(err);
      console.error('[ManualCloudSyncRetryException]', { specificItemId, err, formatted });
      notifySave('حدث خطأ أثناء إعادة محاولة المزامنة', {
        subtitle: `${formatted.userMessage}${formatted.code ? ` (الرمز: ${formatted.code})` : ''}`,
        variant: 'error',
        actionLabel: 'إعادة محاولة المزامنة',
        onAction: () => {
          void handleRetryCloudSync(specificItemId);
        },
        durationMs: 14000,
      });
    } finally {
      isRetryingSyncRef.current = false;
      setIsRetryingSync(false);
    }
  };

  // Helper to check if student subscription is unspecified
  const isStudentUnspecified = (st: StudentUser) => {
    if (st.isVip || st.isUnlimited) return false;
    if (st.isCounterPaused) return false;
    if (!st.daysAllowed || st.daysAllowed <= 0) return true;
    if (!st.subscriptionEndDate) return true;
    return false;
  };

  // 1. Set Subscription Days, VIP, or Unlimited for student
  const executeSaveStudentDays = async (
    targetStudent: StudentUser,
    isUnlimited = false,
    isVip = false,
    daysAmount = selectedDaysAmount
  ) => {
    const targetId = targetStudent.id;
    const targetName = targetStudent.name;
    setStudentForDaysModal(null);
    if (isVip) {
      const patch: Partial<StudentUser> = {
        isVip: true,
        isUnlimited: true,
        daysAllowed: 0,
        subscriptionStatus: 'vip',
        subscriptionStartDate: new Date().toISOString(),
        subscriptionEndDate: '',
        isCounterPaused: false,
        pausedRemainingDays: 0,
      };
      notifySave(`تمت ترقية حساب الطالب "${targetName}" إلى VIP ماسي بنجاح 👑!`);
      await persistStudentPatch(targetId, patch, { ...patch, subscriptionEndDate: null });
    } else if (isUnlimited) {
      const patch: Partial<StudentUser> = {
        isUnlimited: true,
        isVip: false,
        daysAllowed: 0,
        subscriptionStatus: 'active',
        subscriptionStartDate: new Date().toISOString(),
        subscriptionEndDate: '',
        isCounterPaused: false,
        pausedRemainingDays: 0,
      };
      notifySave(`تم إلغاء الاشتراك وفتح المنصة للطالب "${targetName}" بشكل مفتوح دائم ⚡`);
      await persistStudentPatch(targetId, patch, { ...patch, subscriptionEndDate: null });
    } else {
      const days = Math.max(1, Math.round(Number(daysAmount) || 30));
      const startDate = new Date().toISOString();
      const endDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const patch: Partial<StudentUser> = {
        isUnlimited: false,
        isVip: false,
        daysAllowed: days,
        subscriptionStatus: 'active',
        subscriptionStartDate: startDate,
        subscriptionEndDate: endDate,
        isCounterPaused: false,
        pausedRemainingDays: 0,
      };
      const writeResult = await persistStudentPatch(targetId, patch, { ...patch, pausedAt: null });
      if (writeResult.synced) {
        notifySave(`تم حفظ مدة الاشتراك (${days} يوم) للطالب "${targetName}" وتثبيتها في قاعدة البيانات بنجاح.`);
      } else {
        notifySave(
          `تم تحديث مدة الاشتراك (${days} يوم) للطالب "${targetName}" محلياً وجارٍ مزامنتها مع قاعدة البيانات تلقائياً.`
        );
      }
    }
  };

  const handleSaveStudentDays = (isUnlimited = false, isVip = false) => {
    if (!studentForDaysModal) return;
    const targetStudent = studentForDaysModal;
    const daysAmount = Number(selectedDaysAmount);
    const modeLabel = isVip
      ? 'ترقية إلى حساب VIP ماسي (وصول دائم)'
      : isUnlimited
      ? 'فتح المنصة بشكل دائم بدون قيود'
      : `تحديد مدة الاشتراك (${daysAmount} يوم)`;

    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديلات اشتراك الطالب',
      actionSummary: modeLabel,
      details: [
        { label: 'اسم الطالب', value: targetStudent.name },
        { label: 'الإجراء', value: modeLabel },
      ],
      onConfirm: () => executeSaveStudentDays(targetStudent, isUnlimited, isVip, daysAmount),
    });
  };

  // Reset student back to "غير محدد"
  const executeResetToUnspecified = async (studentId: string, studentName: string) => {
    setStudentForDaysModal(null);
    const patch: Partial<StudentUser> = {
      daysAllowed: 0,
      isUnlimited: false,
      isVip: false,
      subscriptionStatus: 'unspecified',
      subscriptionStartDate: '',
      subscriptionEndDate: '',
      isCounterPaused: false,
      pausedRemainingDays: 0,
    };
    notifySave(`تم إعادة حساب الطالب "${studentName}" لحالة "غير محدد" بنجاح ⏳`);
    await persistStudentPatch(studentId, patch);
  };

  const handleResetToUnspecified = (studentId: string, studentName: string) => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ حالة الطالب',
      actionSummary: 'إعادة حالة الاشتراك إلى «غير محدد»',
      details: [
        { label: 'اسم الطالب', value: studentName },
        { label: 'الحالة الجديدة', value: 'غير محدد ⏳' },
      ],
      onConfirm: () => executeResetToUnspecified(studentId, studentName),
    });
  };

  // Toggle VIP directly
  const executeToggleVip = async (student: StudentUser) => {
    const willBeVip = !student.isVip;
    const nowIso = new Date().toISOString();
    const statePatch: Partial<StudentUser> = willBeVip
      ? {
          isVip: true,
          isUnlimited: true,
          daysAllowed: 0,
          subscriptionStatus: 'vip',
          subscriptionStartDate: nowIso,
          subscriptionEndDate: '',
          isCounterPaused: false,
          pausedRemainingDays: 0,
          pausedAt: undefined,
        }
      : {
          isVip: false,
          isUnlimited: false,
          daysAllowed: 0,
          subscriptionStatus: 'unspecified',
          subscriptionStartDate: '',
          subscriptionEndDate: '',
          isCounterPaused: false,
          pausedRemainingDays: 0,
          pausedAt: undefined,
        };
    const firestorePatch: Record<string, any> = {
      ...statePatch,
      pausedAt: null,
    };
    notifySave(
      willBeVip
        ? `تمت ترقية الطالب "${student.name}" إلى VIP ماسي 👑!`
        : `تم إلغاء وضع VIP للطالب "${student.name}" بنجاح.`
    );
    await persistStudentPatch(student.id, statePatch, firestorePatch);
  };

  const handleToggleVip = (student: StudentUser) => {
    const willBeVip = !student.isVip;
    requestUnifiedSaveConfirmation({
      title: 'تعديل حالة VIP للطالب',
      actionSummary: willBeVip ? 'ترقية الحساب إلى VIP ماسي 👑' : 'إلغاء وضع VIP للطالب',
      details: [
        { label: 'اسم الطالب', value: student.name },
        { label: 'الوضع الجديد', value: willBeVip ? 'VIP ماسي دائم' : 'حساب عادي (غير محدد)' },
      ],
      onConfirm: () => executeToggleVip(student),
    });
  };

  // Freeze / Pause Counter & Resume Counter
  const executeTogglePauseCounter = async (student: StudentUser, closeDaysModal = false) => {
    if (closeDaysModal) {
      setStudentForDaysModal(null);
    }
    if (!student.isCounterPaused) {
      let remainingDays = 0;
      if (student.subscriptionEndDate) {
        const diff = new Date(student.subscriptionEndDate).getTime() - Date.now();
        remainingDays = Math.max(0, Number((diff / (1000 * 60 * 60 * 24)).toFixed(2)));
      } else if (student.daysAllowed) {
        remainingDays = student.daysAllowed;
      }

      const patch: Partial<StudentUser> = {
        isCounterPaused: true,
        pausedRemainingDays: remainingDays,
        pausedAt: new Date().toISOString(),
        subscriptionStatus: 'paused',
      };
      notifySave(`تم قفل وتجميد العداد للطالب "${student.name}" بنجاح ⏸️ (تبقى له ${remainingDays} يوم محفوظة)`);
      await persistStudentPatch(student.id, patch);
    } else {
      const daysToRestore = student.pausedRemainingDays || student.daysAllowed || 30;
      const newEndDate = new Date(Date.now() + daysToRestore * 24 * 60 * 60 * 1000).toISOString();

      const patch: Partial<StudentUser> = {
        isCounterPaused: false,
        subscriptionEndDate: newEndDate,
        subscriptionStatus: 'active',
      };
      notifySave(`تم استئناف وتشغيل العداد للطالب "${student.name}" بنجاح ▶️`);
      await persistStudentPatch(student.id, patch);
    }
  };

  const handleTogglePauseCounter = (student: StudentUser, closeDaysModal = false) => {
    requestUnifiedSaveConfirmation({
      title: student.isCounterPaused ? 'استئناف عداد الاشتراك' : 'تجميد وقفل عداد الاشتراك',
      actionSummary: student.isCounterPaused
        ? 'إعادة تشغيل عداد الأيام للطالب'
        : 'إيقاف وتجميد عداد الأيام وحفظ المتبقي',
      details: [{ label: 'اسم الطالب', value: student.name }],
      onConfirm: () => executeTogglePauseCounter(student, closeDaysModal),
    });
  };

  // 2. Individual Student Block Modal Handlers
  const executeSaveIndividualBlock = async (
    targetStudent: StudentUser,
    reasonType: 'maintenance' | 'subscription' | 'supervisor',
    customMsg: string
  ) => {
    const targetId = targetStudent.id;
    const targetName = targetStudent.name;
    const nowIso = new Date().toISOString();
    const patch: Partial<StudentUser> = {
      isIndividuallyBlocked: true,
      isIndividuallyWhitelisted: false,
      blockedReason: reasonType,
      blockedCustomMessage: customMsg.trim(),
      blockedAt: nowIso,
      keptBannedAfterReset: true,
    };
    setStudentForBlockModal(null);
    notifySave(`تم قفل المنصة على الطالب "${targetName}" بنجاح.`);
    await persistStudentPatch(targetId, patch);
  };

  const handleSaveIndividualBlock = () => {
    if (!studentForBlockModal) return;
    const targetStudent = studentForBlockModal;
    const reasonType = blockReasonType;
    const customMsg = blockCustomMessage;
    const reasonAr =
      reasonType === 'maintenance'
        ? 'بداعي الصيانة'
        : reasonType === 'subscription'
        ? 'انتهاء الاشتراك'
        : 'قفل من المشرف';
    requestUnifiedSaveConfirmation({
      title: 'حفظ قفل المنصة على الطالب',
      actionSummary: 'تطبيق القفل الفردي على حساب الطالب',
      details: [
        { label: 'اسم الطالب', value: targetStudent.name },
        { label: 'سبب القفل', value: reasonAr },
        ...(customMsg.trim() ? [{ label: 'الرسالة المخصصة', value: customMsg.trim() }] : []),
      ],
      onConfirm: () => executeSaveIndividualBlock(targetStudent, reasonType, customMsg),
    });
  };

  const executeUnblockStudent = async (studentId: string) => {
    if (studentForBlockModal?.id === studentId) {
      setStudentForBlockModal(null);
    }
    const targetStudent = studentsRef.current.find((s) => s.id === studentId);
    unbanAccountInLocalCaches({
      userId: studentId,
      email: targetStudent?.email,
      telegramId: targetStudent?.telegramId,
    });
    fetch('/api/admin/banned-accounts/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'unban',
        userId: studentId,
        email: targetStudent?.email,
        telegramId: targetStudent?.telegramId,
      }),
    }).catch(() => {});
    notifySave('تم فك القفل وفتح المنصة للطالب بنجاح');
    await persistStudentPatch(
      studentId,
      {
        isIndividuallyBlocked: false,
        blockedReason: undefined,
        blockedCustomMessage: '',
        blockedAt: undefined,
        keptBannedAfterReset: false,
        status: 'active',
      },
      {
        isIndividuallyBlocked: false,
        blockedReason: null,
        blockedCustomMessage: '',
        blockedAt: null,
        keptBannedAfterReset: false,
        status: 'active',
      }
    );
  };

  const handleUnblockStudent = (studentId: string) => {
    const targetStudent = studentsRef.current.find((s) => s.id === studentId);
    requestUnifiedSaveConfirmation({
      title: 'حفظ فك قفل الطالب',
      actionSummary: 'إعادة فتح المنصة لهذا الطالب',
      details: [{ label: 'اسم الطالب', value: targetStudent?.name || studentId }],
      onConfirm: () => executeUnblockStudent(studentId),
    });
  };

  // Banned Accounts Manager Modal Handlers ("الحسابات المحظورة" - cache-first & 0 unnecessary Firestore ops)
  const loadBannedAccountsData = async (forceFirestoreSync = false) => {
    setIsLoadingBannedAccounts(true);
    try {
      let serverAccounts: BannedAccountMetaEntry[] = [];
      try {
        const res = await fetch('/api/admin/banned-accounts');
        const ctype = res.headers.get('content-type') || '';
        if (res.ok && ctype.includes('application/json')) {
          const data = await res.json();
          if (Array.isArray(data?.accounts)) {
            serverAccounts = data.accounts;
          }
        }
      } catch {}

      let firestoreAccounts: BannedAccountMetaEntry[] = [];
      let shouldReadFirestore = false;
      if (forceFirestoreSync) {
        shouldReadFirestore = !isQuotaExceededActive();
      } else if (!adminBannedAccountsSyncedThisSession && !isQuotaExceededActive()) {
        try {
          const lastSynced = Number(localStorage.getItem(CACHED_BANNED_ACCOUNTS_SYNCED_AT_KEY) || '0');
          if (!lastSynced || Date.now() - lastSynced >= ADMIN_BANNED_ACCOUNTS_TTL_MS) {
            shouldReadFirestore = true;
          }
        } catch {
          shouldReadFirestore = true;
        }
      }

      if (shouldReadFirestore) {
        try {
          const bannedSnap = await Promise.race([
            getDocs(collection(db, 'banned_emails')),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
          ]);
          if (bannedSnap) {
            bannedSnap.forEach((d) => {
              const data = d.data() as Record<string, any>;
              if (!isBanDocEffectiveAfterReset(data)) return;
              const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : undefined;
              const tgId = data.telegramId ? String(data.telegramId).trim() : undefined;
              const uid = typeof data.userId === 'string' ? data.userId.trim() : undefined;
              const key = tgId ? `tg:${tgId}` : email ? `email:${email}` : uid ? `uid:${uid}` : `doc:${d.id}`;
              firestoreAccounts.push({
                key,
                userId: uid,
                name: typeof data.name === 'string' ? data.name : undefined,
                email,
                telegramId: tgId,
                banType: 'permanent_ban',
                reason: typeof data.reason === 'string' ? data.reason : 'حظر دائم على الحساب',
                bannedAt: typeof data.bannedAt === 'string' ? data.bannedAt : new Date().toISOString(),
                keptBannedAfterReset: Boolean(data.keptBannedAfterReset),
                keptConfirmedAt: typeof data.keptBannedAt === 'string' ? data.keptBannedAt : undefined,
                source: 'firestore',
                firestoreDocIds: [d.id],
              });
            });
            adminBannedAccountsSyncedThisSession = true;
            try {
              localStorage.setItem(CACHED_BANNED_ACCOUNTS_SYNCED_AT_KEY, String(Date.now()));
            } catch {}
          }
        } catch (err) {
          reportFirestoreListenerError(err, OperationType.LIST, 'banned_emails');
        }
      }

      const merged = mergeBannedAccountsLists({
        students: studentsRef.current,
        cached: loadCachedBannedAccounts(),
        serverAccounts,
        firestoreAccounts,
      });
      saveCachedBannedAccounts(merged);
      setBannedAccountsList(merged);
    } finally {
      setIsLoadingBannedAccounts(false);
    }
  };

  const handleOpenBannedAccountsModal = () => {
    setBannedSearchQuery('');
    setShowBannedAccountsModal(true);
    void loadBannedAccountsData(false);
  };

  const executeUnbanFromBannedModal = async (entry: BannedAccountMetaEntry) => {
    setProcessingBannedKey(entry.key);
    try {
      // 1. Immediate local & cache clear (0 Firestore cost)
      unbanAccountInLocalCaches({
        key: entry.key,
        userId: entry.userId,
        email: entry.email,
        telegramId: entry.telegramId,
      });

      // 2. Server disk & directory clear
      try {
        await fetch('/api/admin/banned-accounts/decision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision: 'unban',
            key: entry.key,
            userId: entry.userId,
            email: entry.email,
            telegramId: entry.telegramId,
          }),
        });
      } catch {}

      // 3. Update active students directory state if student exists there
      const matchingStudent = studentsRef.current.find(
        (s) =>
          (entry.userId && s.id === entry.userId) ||
          (entry.email && s.email?.trim().toLowerCase() === entry.email.trim().toLowerCase()) ||
          (entry.telegramId && s.telegramId && String(s.telegramId).trim() === String(entry.telegramId).trim())
      );
      if (matchingStudent) {
        const cleanStudent: StudentUser = {
          ...matchingStudent,
          isIndividuallyBlocked: false,
          blockedReason: undefined,
          blockedCustomMessage: '',
          blockedAt: undefined,
          keptBannedAfterReset: false,
          isDeleted: false,
          status: 'active',
        };
        savePersistentStudentProfile(cleanStudent);
        pushStudentToServerDirectorySilent(cleanStudent, { fromAdmin: true });
        updateLocalStudents(
          (prev) => prev.map((s) => (s.id === matchingStudent.id ? cleanStudent : s)),
          cleanStudent
        );
      }

      setBannedAccountsList((prev) => prev.filter((item) => item.key !== entry.key));
      notifySave(`تم فك الحظر عن "${entry.name || entry.email || entry.telegramId || 'الطالب'}" وإعادته حساباً نشطاً ✓`);

      // 4. Single minimal Firestore batch ONLY on explicit Admin click (guarded against quota & offline)
      if (!isQuotaExceededActive() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        const docIdsToDelete = new Set<string>(entry.firestoreDocIds || []);
        if (entry.email) {
          const cleanEmail = entry.email.trim().toLowerCase();
          docIdsToDelete.add(cleanEmail.replace(/[@.]/g, '_'));
          docIdsToDelete.add(cleanEmail);
        }
        if (entry.telegramId) {
          docIdsToDelete.add(`tg_${String(entry.telegramId).trim()}`);
        }
        const targetUid = matchingStudent?.id || entry.userId;

        if (docIdsToDelete.size > 0 || (targetUid && !targetUid.startsWith('tg_'))) {
          void runResilientFirestoreWrite(
            async () => {
              const batch = writeBatch(db);
              docIdsToDelete.forEach((docId) => {
                if (docId) batch.delete(doc(db, 'banned_emails', docId));
              });
              if (targetUid && !targetUid.startsWith('tg_')) {
                batch.set(
                  doc(db, 'users', targetUid),
                  {
                    isIndividuallyBlocked: false,
                    blockedReason: null,
                    blockedCustomMessage: '',
                    blockedAt: null,
                    keptBannedAfterReset: false,
                    isDeleted: false,
                    status: 'active',
                  },
                  { merge: true }
                );
              }
              await batch.commit();
            },
            OperationType.WRITE,
            `unban/${entry.key}`
          );
        }
      }
    } finally {
      setProcessingBannedKey(null);
    }
  };

  const handleUnbanFromBannedModal = (entry: BannedAccountMetaEntry) => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ قرار فك الحظر',
      actionSummary: 'إزالة الحظر وإعادة تفعيل الحساب كحساب نشط',
      details: [
        { label: 'الحساب', value: entry.name || entry.email || entry.telegramId || entry.key },
      ],
      onConfirm: () => executeUnbanFromBannedModal(entry),
    });
  };

  const executeKeepBannedFromModal = async (entry: BannedAccountMetaEntry) => {
    setProcessingBannedKey(entry.key);
    try {
      const updated = confirmKeepBanInLocalCaches(entry);
      setBannedAccountsList((prev) =>
        prev.map((item) => (item.key === entry.key ? { ...item, ...updated } : item))
      );

      try {
        await fetch('/api/admin/banned-accounts/decision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            decision: 'keep',
            key: entry.key,
            userId: entry.userId,
            name: entry.name,
            email: entry.email,
            telegramId: entry.telegramId,
            banType: entry.banType,
            reason: entry.reason,
          }),
        });
      } catch {}

      // Only write to Firestore if this individual-block wasn't already flagged keptBannedAfterReset
      if (
        !entry.keptBannedAfterReset &&
        entry.banType === 'individual_block' &&
        entry.userId &&
        !entry.userId.startsWith('tg_') &&
        !isQuotaExceededActive()
      ) {
        void runResilientFirestoreWrite(
          () =>
            updateDoc(doc(db, 'users', entry.userId!), {
              isIndividuallyBlocked: true,
              keptBannedAfterReset: true,
              blockedAt: entry.bannedAt || new Date().toISOString(),
            }),
          OperationType.UPDATE,
          `users/${entry.userId}`
        );
      }

      notifySave(`تم تأكيد إبقاء الحظر على "${entry.name || entry.email || entry.telegramId || 'الحساب'}" 🔒`);
    } finally {
      setProcessingBannedKey(null);
    }
  };

  const handleKeepBannedFromModal = (entry: BannedAccountMetaEntry) => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ قرار إبقاء الحظر',
      actionSummary: 'تثبيت الحظر وإبقاء الحساب ضمن المحظورين',
      details: [
        { label: 'الحساب', value: entry.name || entry.email || entry.telegramId || entry.key },
      ],
      onConfirm: () => executeKeepBannedFromModal(entry),
    });
  };

  // Handler for activating student course from Admin Panel
  const handleOpenCourseActivationModal = (student: StudentUser) => {
    setStudentForCourseActivation(student);
    setSelectedCoursesForStudent(student.enrolledCourseIds || []);
  };

  const executeConfirmStudentCourseActivation = async (
    targetStudent: StudentUser,
    nextCourses: string[]
  ) => {
    const cleanNextCourses = Array.from(new Set(nextCourses.filter(Boolean)));
    setIsSavingStudentActivation(true);
    try {
      const res = await persistStudentPatch(
        targetStudent.id,
        {
          enrolledCourseIds: cleanNextCourses,
        },
        {
          enrolledCourseIds: cleanNextCourses,
        }
      );
      setStudentForCourseActivation(null);
      if (res.synced) {
        notifySave(`تم حفظ صلاحيات الدورات للطالب "${targetStudent.name}" في قاعدة البيانات بنجاح ✅`, {
          subtitle:
            cleanNextCourses.length > 0
              ? `الدورات المفعّلة الآن: ${cleanNextCourses.length}`
              : 'تم إغلاق جميع الدورات عن هذا الطالب',
          variant: 'success',
          durationMs: 4500,
        });
      } else {
        notifySave(`تعذر تأكيد الحفظ في قاعدة البيانات للطالب "${targetStudent.name}"`, {
          subtitle: 'تم حفظ التعديل محلياً وسيتزامن تلقائياً عند توفر الاتصال',
          variant: 'warning',
          durationMs: 6500,
        });
      }
    } catch {
      notifySave(`حدث خطأ أثناء حفظ صلاحيات الدورات للطالب "${targetStudent.name}"`, {
        variant: 'error',
        durationMs: 5500,
      });
    } finally {
      setIsSavingStudentActivation(false);
    }
  };

  const handleConfirmStudentCourseActivation = () => {
    if (!studentForCourseActivation) return;
    const targetStudent = studentForCourseActivation;
    const nextCourses = [...selectedCoursesForStudent];
    const courseNames = nextCourses
      .map((cid) => courses.find((c) => c.id === cid)?.title || cid)
      .join('، ');
    requestUnifiedSaveConfirmation({
      title: 'حفظ تفعيل الكورسات للطالب',
      actionSummary: 'اعتماد الكورسات المحددة للطالب',
      details: [
        { label: 'اسم الطالب', value: targetStudent.name },
        { label: 'الكورسات المفعلة', value: courseNames || 'بدون كورسات مفعلة' },
      ],
      onConfirm: () => executeConfirmStudentCourseActivation(targetStudent, nextCourses),
    });
  };

  // 3. Toggle Whitelist (when platform is globally locked)
  const executeToggleStudentWhitelist = async (student: StudentUser) => {
    const nextVal = !student.isIndividuallyWhitelisted;
    notifySave(
      nextVal
        ? `تم استثناء الطالب "${student.name}" من القفل العام ✅`
        : `تم إلغاء الاستثناء للطالب "${student.name}"`
    );
    await persistStudentPatch(student.id, { isIndividuallyWhitelisted: nextVal });
  };

  const handleToggleStudentWhitelist = (student: StudentUser) => {
    const nextVal = !student.isIndividuallyWhitelisted;
    requestUnifiedSaveConfirmation({
      title: 'حفظ حالة استثناء الطالب',
      actionSummary: nextVal
        ? 'استثناء الطالب من القفل العام وفتح المنصة له'
        : 'إلغاء استثناء الطالب من القفل العام',
      details: [{ label: 'اسم الطالب', value: student.name }],
      onConfirm: () => executeToggleStudentWhitelist(student),
    });
  };

  // 4. Delete Student: Permanent Ban vs Normal Full Reset Delete
  const handleConfirmDelete = async (isPermanent: boolean) => {
    if (!deletingStudent || isDeletingStudent) return;
    const targetStudent = deletingStudent;
    setIsDeletingStudent(true);
    setDeletingStudent(null);

    try {
      const action = isPermanent ? 'permanent_delete' : 'normal_delete';

      // 1. Register deletion in local + server persistent lifecycle registry AND Firestore `deleted_students/*` tombstones (works for BOTH Normal & Permanent delete across all devices/browsers)
      const cleanEmail = (targetStudent.email || '').trim().toLowerCase();
      const tgIdStr = targetStudent.telegramId ? String(targetStudent.telegramId).trim() : '';

      const deletedAtTs = await registerStudentLifecycleAction({
        action,
        userId: targetStudent.id,
        email: cleanEmail,
        telegramId: tgIdStr,
        name: targetStudent.name,
        reason: isPermanent ? 'حذف دائم وحظر من لوحة الإدارة' : 'حذف عادي من لوحة الإدارة',
      });

      const tombstoneWritePromise = writeFirestoreStudentTombstones({
        action,
        userId: targetStudent.id,
        email: cleanEmail,
        telegramId: tgIdStr,
        name: targetStudent.name,
        reason: isPermanent ? 'حذف دائم وحظر من لوحة الإدارة' : 'حذف عادي من لوحة الإدارة',
        deletedAt: deletedAtTs,
      });

      // 2. Completely wipe ALL client-side data (courses, colors, custom hex, background, radius, IDB mistake folders, annotations, countdowns, placements, exam themes, sync queue, sessions)
      purgePendingSyncForUser([targetStudent.id, tgIdStr ? `tg_${tgIdStr}` : '']);
      await wipeAllClientDataForDeletedStudent({
        id: targetStudent.id,
        email: cleanEmail,
        telegramId: tgIdStr,
      });

      removeStudentFromLocalDirectory({
        id: targetStudent.id,
        email: cleanEmail,
        telegramId: tgIdStr,
      });

      // 3. Update local admin student list immediately & propagate to other tabs
      const nextRemainingCount = studentsRef.current.filter((st) => st.id !== targetStudent.id).length;
      updateLocalStudents((prev) => prev.filter((st) => st.id !== targetStudent.id));
      setStableStudentCount(nextRemainingCount);
      persistStudentsCountFloor(nextRemainingCount, true);
      saveSyncedFirestoreCountMeta(nextRemainingCount, nextRemainingCount, nextRemainingCount);
      syncGlobalStudentCountIfChanged(nextRemainingCount);

      // 4. Sync permanent ban + full user/attempts/folders/links deletion to Firestore AND server caches
      const banWrites: Promise<any>[] = [tombstoneWritePromise];
      if (isPermanent) {
        if (cleanEmail) {
          const cleanEmailId = cleanEmail.replace(/[@.]/g, '_');
          banWrites.push(
            runResilientFirestoreWrite(
              () =>
                setDoc(doc(db, 'banned_emails', cleanEmailId), {
                  email: cleanEmail,
                  name: targetStudent.name || '',
                  userId: targetStudent.id,
                  telegramId: tgIdStr,
                  bannedAt: new Date().toISOString(),
                  reason: 'حذف دائم وحظر من لوحة الإدارة',
                  keptBannedAfterReset: true,
                }),
              OperationType.CREATE,
              `banned_emails/${cleanEmailId}`,
              4500
            )
          );
        }
        if (tgIdStr) {
          const tgBanDocId = `tg_${tgIdStr}`;
          banWrites.push(
            runResilientFirestoreWrite(
              () =>
                setDoc(doc(db, 'banned_emails', tgBanDocId), {
                  telegramId: tgIdStr,
                  email: cleanEmail,
                  name: targetStudent.name || '',
                  userId: targetStudent.id,
                  bannedAt: new Date().toISOString(),
                  reason: 'حذف دائم وحظر من لوحة الإدارة',
                  keptBannedAfterReset: true,
                }),
              OperationType.CREATE,
              `banned_emails/${tgBanDocId}`,
              4500
            )
          );
        }
      }

      const firestoreUserIdsToDelete = new Set<string>();
      if (targetStudent.id) {
        firestoreUserIdsToDelete.add(targetStudent.id);
      }
      if (targetStudent.googleUid) {
        firestoreUserIdsToDelete.add(String(targetStudent.googleUid).trim());
      }

      const isOnlineAndQuotaAvailable =
        !isQuotaExceededActive() &&
        (typeof navigator === 'undefined' || navigator.onLine !== false);

      if (isOnlineAndQuotaAvailable) {
        const lookupPromises: Promise<any>[] = [];
        if (cleanEmail && !cleanEmail.endsWith('@telegram.user') && !cleanEmail.endsWith('@raad.platform')) {
          lookupPromises.push(
            Promise.race([
              getDocs(query(collection(db, 'users'), where('email', '==', cleanEmail))).catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ])
          );
        }
        if (tgIdStr) {
          lookupPromises.push(
            Promise.race([
              getDocs(query(collection(db, 'users'), where('telegramId', '==', tgIdStr))).catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ])
          );
          if (/^\d+$/.test(tgIdStr)) {
            lookupPromises.push(
              Promise.race([
                getDocs(query(collection(db, 'users'), where('telegramId', '==', Number(tgIdStr)))).catch(() => null),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
              ])
            );
          }
        }
        const lookupResults = await Promise.all(lookupPromises);
        lookupResults.forEach((snap) => {
          snap?.forEach?.((d: any) => {
            if (d?.id) firestoreUserIdsToDelete.add(d.id);
          });
        });
      }

      const allCandidateRelationIds = Array.from(
        new Set([
          targetStudent.id,
          ...(targetStudent.googleUid ? [String(targetStudent.googleUid).trim()] : []),
          ...(tgIdStr ? [`tg_${tgIdStr}`, tgIdStr] : []),
          ...Array.from(firestoreUserIdsToDelete),
        ].filter(Boolean))
      );

      setExamAttempts((prev) =>
        prev.filter(
          (a) =>
            !allCandidateRelationIds.includes(a.userId) &&
            (!cleanEmail || String((a as any).studentEmail || '').trim().toLowerCase() !== cleanEmail)
        )
      );

      const deletePromises: Promise<any>[] = Array.from(firestoreUserIdsToDelete).map(async (docId) => {
        const delRes = await runResilientFirestoreWrite(
          () => deleteDoc(doc(db, 'users', docId)),
          OperationType.DELETE,
          `users/${docId}`,
          4500
        );
        if (!delRes.synced && !docId.startsWith('tg_')) {
          queuePendingUserDelete(docId);
        }
        return delRes;
      });

      const relatedCleanupPromise = (async () => {
        if (!isOnlineAndQuotaAvailable) return;
        const relatedRefsMap = new Map<string, any>();
        const addRef = (col: string, id: string) => {
          if (id) relatedRefsMap.set(`${col}/${id}`, doc(db, col, id));
        };

        if (tgIdStr) {
          addRef('telegram_phone_links', tgIdStr);
          const phoneQueries: Promise<any>[] = [
            Promise.race([
              getDocs(query(collection(db, 'telegram_phone_links'), where('telegramId', '==', tgIdStr))).catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
            ]),
          ];
          if (/^\d+$/.test(tgIdStr)) {
            phoneQueries.push(
              Promise.race([
                getDocs(query(collection(db, 'telegram_phone_links'), where('telegramId', '==', Number(tgIdStr)))).catch(() => null),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
              ])
            );
          }
          const phoneSnaps = await Promise.all(phoneQueries);
          phoneSnaps.forEach((snap) => {
            snap?.forEach?.((d: any) => addRef('telegram_phone_links', d.id));
          });
        }

        if (targetStudent.phone) {
          const digits = String(targetStudent.phone).replace(/[^\d+]/g, '');
          const possiblePhones = new Set<string>([digits]);
          if (/^05\d{8}$/.test(digits)) possiblePhones.add(`+966${digits.slice(1)}`);
          if (/^5\d{8}$/.test(digits)) possiblePhones.add(`+966${digits}`);
          possiblePhones.forEach((ph) => {
            const docId = ph.replace(/\+/g, 'p_').replace(/[^a-zA-Z0-9_]/g, '_');
            addRef('telegram_phone_links', docId);
          });
        }

        if (cleanEmail && !cleanEmail.endsWith('@telegram.user') && !cleanEmail.endsWith('@raad.platform')) {
          const emailAttemptsSnap = await Promise.race([
            getDocs(query(collection(db, 'exam_attempts'), where('studentEmail', '==', cleanEmail))).catch(() => null),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
          ]);
          emailAttemptsSnap?.forEach?.((d: any) => addRef('exam_attempts', d.id));
        }

        const raadAiCollections = [
          'raad_ai_chats',
          'raad_ai_conversations',
          'raad_ai_messages',
          'raad_ai_records',
          'raad_ai_schedules',
          'raad_ai_history',
          'raad_ai_logs',
        ];

        await Promise.all(
          allCandidateRelationIds.map(async (relId) => {
            try {
              const [attemptsSnap, foldersSnap, fqSnap, linkUserSnap, ...raadAiSnaps] = await Promise.all([
                Promise.race([
                  getDocs(query(collection(db, 'exam_attempts'), where('userId', '==', relId))).catch(() => null),
                  new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
                ]),
                Promise.race([
                  getDocs(query(collection(db, 'folders'), where('userId', '==', relId))).catch(() => null),
                  new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
                ]),
                Promise.race([
                  getDocs(query(collection(db, 'folder_questions'), where('userId', '==', relId))).catch(() => null),
                  new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
                ]),
                Promise.race([
                  getDocs(query(collection(db, 'telegram_phone_links'), where('userId', '==', relId))).catch(() => null),
                  new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
                ]),
                ...raadAiCollections.flatMap((colName) => [
                  Promise.race([
                    getDocs(query(collection(db, colName), where('userId', '==', relId))).catch(() => null),
                    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
                  ]).then((snap) => ({ colName, snap })),
                  Promise.race([
                    getDocs(query(collection(db, colName), where('studentId', '==', relId))).catch(() => null),
                    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
                  ]).then((snap) => ({ colName, snap })),
                ]),
              ]);
              attemptsSnap?.forEach?.((d: any) => addRef('exam_attempts', d.id));
              foldersSnap?.forEach?.((d: any) => addRef('folders', d.id));
              fqSnap?.forEach?.((d: any) => addRef('folder_questions', d.id));
              linkUserSnap?.forEach?.((d: any) => addRef('telegram_phone_links', d.id));
              raadAiSnaps.forEach(({ colName, snap }) => {
                snap?.forEach?.((d: any) => addRef(colName, d.id));
              });
            } catch {}
          })
        );

        const relatedRefs = Array.from(relatedRefsMap.values());
        for (let i = 0; i < relatedRefs.length; i += 350) {
          const chunk = relatedRefs.slice(i, i + 350);
          try {
            const batch = writeBatch(db);
            chunk.forEach((ref) => batch.delete(ref));
            await runResilientFirestoreWrite(
              () => batch.commit(),
              OperationType.DELETE,
              `cleanup_${targetStudent.id}_${i}`,
              4500
            );
          } catch {}
        }
      })();

      const serverPurgePromise =
        tgIdStr || targetStudent.id
          ? fetch('/api/telegram/purge-cached-user', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              keepalive: true,
              body: JSON.stringify({
                userId: targetStudent.id,
                email: cleanEmail,
                telegramId: tgIdStr,
              }),
            }).catch(() => null)
          : Promise.resolve(null);

      await Promise.all([...banWrites, ...deletePromises, relatedCleanupPromise, serverPurgePromise]);

      notifySave(
        isPermanent
          ? 'تم الحذف النهائي وحظر الحساب نهائياً من الدخول أو التسجيل مجدداً 🚫'
          : 'تم الحذف العادي وتصفير كامل بيانات الطالب وحذفه نهائياً من السجلات 🔄'
      );
    } catch (err) {
      console.error('Error deleting student:', err);
      notifySave('حدث خطأ أثناء حذف الحساب');
    } finally {
      setIsDeletingStudent(false);
    }
  };

  // 4.1. Save / Update Custom Red Message for specific student
  const executeSaveCustomRedMessage = async (studentId: string, message: string) => {
    setIsSavingRedMessage((prev) => ({ ...prev, [studentId]: true }));
    try {
      const cleanMsg = message.trim();
      notifySave(cleanMsg ? 'تم حفظ وإرسال التنبيه الأحمر للطالب وتشغيله بنجاح! 🚨' : 'تم مسح التنبيه بنجاح');
      await persistStudentPatch(studentId, {
        customRedMessage: cleanMsg,
        isRedMessageActive: cleanMsg ? true : false,
      });
    } finally {
      setIsSavingRedMessage((prev) => ({ ...prev, [studentId]: false }));
    }
  };

  const handleSaveCustomRedMessage = (studentId: string, message: string) => {
    const targetStudent = studentsRef.current.find((s) => s.id === studentId);
    const cleanMsg = message.trim();
    if (!cleanMsg) {
      notifySave('يرجى كتابة نص التنبيه أولاً', { variant: 'error' });
      return;
    }
    requestUnifiedSaveConfirmation({
      title: 'حفظ وإرسال التنبيه الأحمر للطالب',
      actionSummary: 'تفعيل رسالة التنبيه الحمراء في حساب الطالب',
      details: [
        { label: 'اسم الطالب', value: targetStudent?.name || studentId },
        { label: 'نص التنبيه', value: cleanMsg },
      ],
      onConfirm: () => executeSaveCustomRedMessage(studentId, cleanMsg),
    });
  };

  // 4.1.1. Toggle pause / play of custom red message
  const executeToggleRedMessageActive = async (studentId: string, currentActive?: boolean) => {
    const nextStatus = currentActive === false ? true : false;
    notifySave(nextStatus ? 'تم تشغيل وتفعيل التنبيه للطالب 🟢' : 'تم إيقاف التنبيه مؤقتاً ⏸️');
    await persistStudentPatch(studentId, { isRedMessageActive: nextStatus });
  };

  const handleToggleRedMessageActive = (studentId: string, currentActive?: boolean) => {
    const targetStudent = studentsRef.current.find((s) => s.id === studentId);
    const nextStatus = currentActive === false;
    requestUnifiedSaveConfirmation({
      title: 'تعديل حالة التنبيه الأحمر',
      actionSummary: nextStatus ? 'تشغيل وعرض التنبيه للطالب' : 'إيقاف عرض التنبيه مؤقتاً',
      details: [{ label: 'اسم الطالب', value: targetStudent?.name || studentId }],
      onConfirm: () => executeToggleRedMessageActive(studentId, currentActive),
    });
  };

  // 4.1.2. Delete custom red message permanently (explicit supervisor action)
  const executeDeleteCustomRedMessage = async (studentId: string) => {
    setIsSavingRedMessage((prev) => ({ ...prev, [studentId]: true }));
    setStudentRedMessageInput((prev) => ({ ...prev, [studentId]: '' }));
    notifySave('تم حذف التنبيه الأحمر نهائياً من حساب الطالب 🗑️');
    try {
      await persistStudentPatch(studentId, {
        customRedMessage: '',
        isRedMessageActive: false,
      });
    } finally {
      setIsSavingRedMessage((prev) => ({ ...prev, [studentId]: false }));
    }
  };

  // 4.1.3. Delete / Revoke student certificate permanently (explicit supervisor action)
  const executeDeleteStudentCertificate = async (student: StudentUser) => {
    notifySave(`تم حذف وإلغاء الشهادة من حساب الطالب "${student.name}" بنجاح 🗑️`);
    await persistStudentPatch(student.id, { certificateIssued: null });
  };

  // 4.2. Open Certificate issuance modal
  const handleOpenIssueCertModal = (student: StudentUser) => {
    setIssuingCertStudent(student);
    const firstCourseTitle = courses[0]?.title || 'دورة القدرات العامة الشاملة';
    setCertFormCourse(student.certificateIssued?.courseTitle || firstCourseTitle);
    setCertFormGrade(student.certificateIssued?.gradeText || 'ممتاز مرتفع بنسبة 100%');
    setCertFormDirector(student.certificateIssued?.directorName || 'أ. رعد / المشرف العام');
    setCertFormPlatform(student.certificateIssued?.platformName || 'منصة أقسام رعد للقدرات');
    setCertFormNotes(
      student.certificateIssued?.notes ||
        'تقديراً لاجتيازه كافة الاختبارات والمحاضرات بتفوق واقتدار نتمنى له دوام التوفيق والنجاح.'
    );
  };

  // 4.3. Confirm issuance of certificate
  const executeConfirmIssueCertificate = async (
    targetStudent: StudentUser,
    formVals: { course: string; grade: string; director: string; platform: string; notes: string }
  ) => {
    setIsIssuingCert(true);
    setIssuingCertStudent(null);
    try {
      const serialNum =
        targetStudent.certificateIssued?.serialNumber ||
        `RAAD-CERT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

      const certData: CertificateData = {
        certificateId: `cert_${targetStudent.id}_${Date.now()}`,
        studentName: targetStudent.name,
        courseTitle: formVals.course.trim() || 'دورة القدرات العامة الشاملة',
        issueDate: new Date().toLocaleDateString('ar-SA', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        gradeText: formVals.grade.trim() || 'ممتاز مرتفع بنسبة 100%',
        directorName: formVals.director.trim() || 'أ. رعد / المشرف العام',
        platformName: formVals.platform.trim() || 'منصة أقسام رعد للقدرات',
        serialNumber: serialNum,
        logoUrl: systemSettings.logoUrl || '',
        notes: formVals.notes.trim(),
      };

      notifySave(`تم إصدار الشهادة الرسمية للطالب "${targetStudent.name}" بنجاح! 🎓`);
      await persistStudentPatch(targetStudent.id, { certificateIssued: certData });
    } finally {
      setIsIssuingCert(false);
    }
  };

  const handleConfirmIssueCertificate = () => {
    if (!issuingCertStudent) return;
    const targetStudent = issuingCertStudent;
    const formVals = {
      course: certFormCourse,
      grade: certFormGrade,
      director: certFormDirector,
      platform: certFormPlatform,
      notes: certFormNotes,
    };
    requestUnifiedSaveConfirmation({
      title: 'حفظ وإصدار الشهادة الرسمية',
      actionSummary: 'اعتماد وتثبيت الشهادة الرسمية في حساب الطالب',
      details: [
        { label: 'اسم الطالب', value: targetStudent.name },
        { label: 'الدورة', value: formVals.course.trim() || 'دورة القدرات العامة الشاملة' },
        { label: 'التقدير', value: formVals.grade.trim() || 'ممتاز مرتفع بنسبة 100%' },
      ],
      onConfirm: () => executeConfirmIssueCertificate(targetStudent, formVals),
    });
  };

  // 5. Save Platform Lock (Global) — zero-waste single-write toggle & method switchers
  const handleTogglePlatformLockInstant = async () => {
    if (isSavingLockToggle) return;
    const nextLocked = !lockSettings.isPlatformLocked;
    const snapshot = { ...lockSettings, isPlatformLocked: nextLocked };
    setLockSettings(snapshot);
    lockDraftDirtyRef.current = false;
    setIsSavingLockToggle(true);
    try {
      notifySave(
        nextLocked
          ? 'تم قفل المنصة فوراً على الجميع 🔒'
          : 'تم فتح المنصة فوراً للجميع 🔓'
      );
      await persistGlobalSettingsPatch({
        isPlatformLocked: snapshot.isPlatformLocked,
        lockReason: snapshot.lockReason,
        maintenanceStyle: snapshot.maintenanceStyle,
        lockMessage: snapshot.lockMessage,
        maintenanceMessage: snapshot.maintenanceMessage,
        subscriptionMessage: snapshot.subscriptionMessage,
        whatsappNumber: snapshot.whatsappNumber,
        telegramUsername: snapshot.telegramUsername,
        topAchieversUrl: (snapshot.topAchieversUrl || '').trim(),
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setIsSavingLockToggle(false);
    }
  };

  const handleSelectLockMethod = async (
    nextReason: 'maintenance' | 'subscription',
    nextStyle?: 'normal' | 'not_found'
  ) => {
    const resolvedStyle: 'normal' | 'not_found' =
      nextStyle ?? (lockSettings.maintenanceStyle === 'not_found' ? 'not_found' : 'normal');
    const isAlreadySelected =
      lockSettings.lockReason === nextReason && lockSettings.maintenanceStyle === resolvedStyle;
    if (isAlreadySelected) return;

    lockDraftDirtyRef.current = true;
    setLockSettings((prev) => ({
      ...prev,
      lockReason: nextReason,
      maintenanceStyle: resolvedStyle,
    }));

    // Strictly obey "نوفر نوفر نوفر": when unlocked, keep 0 Firestore writes until lock is activated or saved;
    // when currently locked live, apply 1 single targeted merge write only if different from saved settings
    if (lockSettings.isPlatformLocked) {
      const savedStyle = systemSettings.maintenanceStyle === 'not_found' ? 'not_found' : 'normal';
      if (systemSettings.lockReason !== nextReason || savedStyle !== resolvedStyle) {
        lockDraftDirtyRef.current = false;
        notifySave('تم تحديث طريقة القفل فوراً!');
        await persistGlobalSettingsPatch({
          lockReason: nextReason,
          maintenanceStyle: resolvedStyle,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  };

  const executeSaveLock = async () => {
    lockDraftDirtyRef.current = false;
    const savedStyle = systemSettings.maintenanceStyle === 'not_found' ? 'not_found' : 'normal';
    const hasChanges =
      lockSettings.isPlatformLocked !== systemSettings.isPlatformLocked ||
      lockSettings.lockReason !== systemSettings.lockReason ||
      lockSettings.maintenanceStyle !== savedStyle ||
      lockSettings.lockMessage !== (systemSettings.lockMessage || '') ||
      lockSettings.maintenanceMessage !== (systemSettings.maintenanceMessage || '') ||
      lockSettings.subscriptionMessage !== (systemSettings.subscriptionMessage || '') ||
      lockSettings.whatsappNumber !== (systemSettings.whatsappNumber || '') ||
      lockSettings.telegramUsername !== (systemSettings.telegramUsername || '') ||
      (lockSettings.topAchieversUrl || '').trim() !==
        (systemSettings.topAchieversUrl || systemSettings.features?.topAchieversUrl || '').trim();

    notifySave('تم تحديث وحفظ إعدادات قفل المنصة بنجاح!');
    if (!hasChanges) {
      return;
    }
    await persistGlobalSettingsPatch({
      isPlatformLocked: lockSettings.isPlatformLocked,
      lockReason: lockSettings.lockReason,
      maintenanceStyle: lockSettings.maintenanceStyle,
      lockMessage: lockSettings.lockMessage,
      maintenanceMessage: lockSettings.maintenanceMessage,
      subscriptionMessage: lockSettings.subscriptionMessage,
      whatsappNumber: lockSettings.whatsappNumber,
      telegramUsername: lockSettings.telegramUsername,
      topAchieversUrl: (lockSettings.topAchieversUrl || '').trim(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveLock = () => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ إعدادات قفل المنصة والتواصل',
      actionSummary: lockSettings.isPlatformLocked
        ? 'تفعيل القفل العام للمنصة وحفظ رسائل التواصل'
        : 'حفظ المنصة مفتوحة وتحديث بيانات التواصل',
      details: [
        { label: 'حالة المنصة', value: lockSettings.isPlatformLocked ? 'مقفلة 🔒' : 'مفتوحة للجميع 🔓' },
        {
          label: 'داعي القفل',
          value: lockSettings.lockReason === 'maintenance' ? 'الصيانة والتحديث' : 'تفعيل الاشتراك',
        },
        ...(lockSettings.lockReason === 'maintenance'
          ? [
              {
                label: 'نمط شاشة الصيانة',
                value:
                  lockSettings.maintenanceStyle === 'not_found'
                    ? 'شاشة 404 Not Found الكلاسيكية'
                    : 'الشكل العادي المنظم',
              },
            ]
          : []),
        { label: 'الواتساب', value: lockSettings.whatsappNumber || 'غير محدد' },
        { label: 'التليجرام', value: lockSettings.telegramUsername || 'غير محدد' },
      ],
      onConfirm: executeSaveLock,
    });
  };

  // 5b. Save Footer Links (تابعنا + تجارب المتفوقين)
  const executeSaveFooter = async () => {
    setIsSavingFooter(true);
    try {
      const cleanFollowUs = (footerSettings.followUsUrl || '').trim();
      const cleanTopAchievers = (footerSettings.topAchieversUrl || '').trim();
      setLockSettings((prev) => ({ ...prev, topAchieversUrl: cleanTopAchievers }));
      setFeaturesState((prev) => ({ ...prev, topAchieversUrl: cleanTopAchievers }));
      notifySave('تم حفظ روابط الفوتر (تابعنا وتجارب المتفوقين) بنجاح!');
      await persistGlobalSettingsPatch({
        followUsUrl: cleanFollowUs,
        topAchieversUrl: cleanTopAchievers,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setIsSavingFooter(false);
    }
  };

  const handleSaveFooter = () => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ روابط الفوتر',
      actionSummary: 'تحديث وحفظ روابط «تابعنا» و«تجارب المتفوقين»',
      details: [
        { label: 'رابط تابعنا', value: (footerSettings.followUsUrl || '').trim() || 'فارغ' },
        { label: 'رابط تجارب المتفوقين', value: (footerSettings.topAchieversUrl || '').trim() || 'فارغ' },
      ],
      onConfirm: executeSaveFooter,
    });
  };

  // 6. Save Announcement
  const executeSaveAnnouncement = async () => {
    notifySave('تم حفظ التنبيه العام لجميع الطلاب!');
    await persistGlobalSettingsPatch({
      announcement: {
        ...announcementState,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const handleSaveAnnouncement = () => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ ونشر التنبيه العام',
      actionSummary: announcementState.isActive
        ? 'تفعيل ونشر شريط التنبيه العام لجميع الطلاب'
        : 'حفظ إعدادات التنبيه العام',
      details: [
        { label: 'حالة الظهور', value: announcementState.isActive ? 'ظاهر للطلاب 🟢' : 'مخفي ⏸️' },
        { label: 'العنوان', value: announcementState.title.trim() || 'بدون عنوان' },
        { label: 'النص', value: announcementState.message.trim() || 'بدون نص' },
      ],
      onConfirm: executeSaveAnnouncement,
    });
  };

  // 6.1. Notifications Center (Upload colored messages, Pin/Unpin, Delete)
  const persistAdminNotificationsChange = async (
    nextList: PlatformNotification[],
    nowIso: string,
    removedIds: string[] = []
  ) => {
    const store = savePersistentNotifications(nextList, {
      removedIds,
      hasPendingSync: true,
      mergeExisting: removedIds.length === 0,
      emit: true,
      syncServer: true,
    });
    const synced = await persistGlobalSettingsPatch({
      notifications: store.notifications,
      updatedAt: nowIso,
    });
    if (synced) {
      clearPendingNotificationsSync();
      markNotificationsSynced();
    } else {
      queuePendingNotificationsSync({
        notifications: store.notifications,
        deletedIds: store.deletedIds,
        updatedAt: Date.now(),
        updatedAtIso: nowIso,
      });
    }
  };

  const executeCreateNotification = async () => {
    const cleanMessage = notifMessage.trim();
    const cleanTitle = notifTitle.trim();
    if (!cleanMessage) return;

    const cleanTargetId = notifTargetUserId.trim();
    const targetStudent = cleanTargetId
      ? studentsRef.current.find((s) => s.id === cleanTargetId)
      : undefined;

    const cleanTargetCourseId = notifTargetCourseId.trim();
    const targetCourse =
      cleanTargetCourseId && cleanTargetCourseId !== 'all'
        ? courses.find((c) => c.id === cleanTargetCourseId)
        : undefined;

    const nowIso = new Date().toISOString();
    const newItem: PlatformNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      message: cleanMessage,
      color: notifColor,
      isPinned: notifPinned,
      ...(cleanTargetId ? { targetUserId: cleanTargetId, targetStudentName: targetStudent?.name || 'طالب محدد' } : {}),
      ...(targetCourse
        ? { targetCourseId: targetCourse.id, targetCourseTitle: targetCourse.title }
        : { targetCourseId: 'all' }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextList = [newItem, ...notificationsList];
    setNotificationsList(nextList);
    setNotifTitle('');
    setNotifMessage('');
    setNotifPinned(false);
    setNotifTargetUserId('');
    setNotifTargetCourseId('all');
    notifySave(
      targetStudent
        ? `تم إرسال الإشعار الخاص للطالب "${targetStudent.name}" بنجاح 🔔`
        : targetCourse
        ? `تم نشر الإشعار لكورس «${targetCourse.title}» بنجاح 🔔`
        : newItem.isPinned
        ? 'تم رفع وتثبيت الإشعار وسيظهر مثبتاً في زر الإشعارات للطلاب 📌'
        : 'تم رفع الإشعار بنجاح وسيظهر للطلاب في زر الإشعارات 🔔'
    );

    await persistAdminNotificationsChange(nextList, nowIso);
  };

  const handleCreateNotification = () => {
    const cleanMessage = notifMessage.trim();
    if (!cleanMessage) {
      notifySave('يرجى كتابة نص الرسالة أولاً', { variant: 'error' });
      return;
    }
    const cleanTargetId = notifTargetUserId.trim();
    const targetStudent = cleanTargetId
      ? studentsRef.current.find((s) => s.id === cleanTargetId)
      : undefined;
    const cleanTargetCourseId = notifTargetCourseId.trim();
    const targetCourse =
      cleanTargetCourseId && cleanTargetCourseId !== 'all'
        ? courses.find((c) => c.id === cleanTargetCourseId)
        : undefined;

    requestUnifiedSaveConfirmation({
      title: 'حفظ ونشر الإشعار للطلاب',
      actionSummary: targetStudent
        ? `إرسال إشعار خاص إلى الطالب: ${targetStudent.name}`
        : targetCourse
        ? `نشر إشعار موجه لطلاب كورس: ${targetCourse.title}`
        : 'نشر إشعار عام في زر الإشعارات لجميع الطلاب',
      details: [
        { label: 'العنوان', value: notifTitle.trim() || 'رسالة من الإدارة' },
        {
          label: 'نطاق الظهور',
          value: targetCourse ? `كورس: ${targetCourse.title}` : 'لكل المنصة (جميع الكورسات)',
        },
        { label: 'اللون', value: getNotificationColorMeta(notifColor).label },
        { label: 'التثبيت', value: notifPinned ? 'مثبت في الأعلى 📌' : 'عادي' },
        { label: 'نص الرسالة', value: cleanMessage },
      ],
      onConfirm: executeCreateNotification,
    });
  };

  const executeTogglePinNotification = async (id: string) => {
    const target = notificationsList.find((n) => n.id === id);
    if (!target) return;
    const willPin = !target.isPinned;
    const nowIso = new Date().toISOString();
    const nextList = notificationsList.map((n) =>
      n.id === id ? { ...n, isPinned: willPin, updatedAt: nowIso } : n
    );
    setNotificationsList(nextList);
    notifySave(willPin ? 'تم تثبيت الرسالة في أعلى زر الإشعارات 📌' : 'تم إلغاء تثبيت الرسالة');
    await persistAdminNotificationsChange(nextList, nowIso);
  };

  const handleTogglePinNotification = (id: string) => {
    const target = notificationsList.find((n) => n.id === id);
    if (!target) return;
    const willPin = !target.isPinned;
    requestUnifiedSaveConfirmation({
      title: 'حفظ حالة تثبيت الإشعار',
      actionSummary: willPin ? 'تثبيت الرسالة في أعلى الإشعارات' : 'إلغاء تثبيت الرسالة',
      details: [{ label: 'الإشعار', value: target.title || target.message.slice(0, 60) }],
      onConfirm: () => executeTogglePinNotification(id),
    });
  };

  const executeChangeNotificationColor = async (id: string, color: NotificationColor) => {
    const nowIso = new Date().toISOString();
    const nextList = notificationsList.map((n) =>
      n.id === id ? { ...n, color, updatedAt: nowIso } : n
    );
    setNotificationsList(nextList);
    notifySave('تم تحديث لون الرسالة بنجاح 🎨');
    await persistAdminNotificationsChange(nextList, nowIso);
  };

  const handleChangeNotificationColor = (id: string, color: NotificationColor) => {
    const target = notificationsList.find((n) => n.id === id);
    if (!target || target.color === color) return;
    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديل لون الإشعار',
      actionSummary: `تغيير لون الرسالة إلى «${getNotificationColorMeta(color).label}»`,
      details: [{ label: 'الإشعار', value: target.title || target.message.slice(0, 60) }],
      onConfirm: () => executeChangeNotificationColor(id, color),
    });
  };

  const handleDeleteNotification = (id: string) => {
    const target = notificationsList.find((n) => n.id === id);
    setDeleteTarget({
      type: 'notification',
      id,
      title: target?.title?.trim() || target?.message?.slice(0, 60) || 'هذا الإشعار',
      subtitle: 'سيتم حذف هذا الإشعار نهائياً من قائمة التنبيهات ولن يظهر للطلاب.',
    });
  };

  // 7. Save & Quick Open/Close Live Stream
  const buildNormalizedLiveStreamPayload = (nextIsActive: boolean) => {
    const resolvedColor: 'green' | 'red' = liveStreamState.color === 'green' ? 'green' : 'red';
    const rawCourseId = (liveStreamState.targetCourseId || 'all').trim();
    const matchedCourse =
      rawCourseId && rawCourseId !== 'all' ? courses.find((c) => c.id === rawCourseId) : undefined;
    return {
      ...liveStreamState,
      isActive: nextIsActive,
      color: resolvedColor,
      targetCourseId: matchedCourse ? matchedCourse.id : 'all',
      targetCourseTitle: matchedCourse ? matchedCourse.title : '',
      updatedAt: new Date().toISOString(),
    };
  };

  const handleQuickToggleLiveStream = async (nextIsActive: boolean) => {
    if (isTogglingLiveStream) return;
    setIsTogglingLiveStream(true);
    const nextPayload = buildNormalizedLiveStreamPayload(nextIsActive);
    liveStreamDraftDirtyRef.current = false;
    setLiveStreamState(nextPayload);
    notifySave(
      nextIsActive
        ? 'تم فتح البث المباشر وإظهاره للطلاب الآن!'
        : 'تم إغلاق البث المباشر وإخفاؤه من واجهة الطلاب ✓'
    );
    try {
      await persistGlobalSettingsPatch({ liveStream: nextPayload });
    } finally {
      setIsTogglingLiveStream(false);
    }
  };

  const executeSaveLiveStream = async () => {
    const nextPayload = buildNormalizedLiveStreamPayload(liveStreamState.isActive);
    liveStreamDraftDirtyRef.current = false;
    setLiveStreamState(nextPayload);
    notifySave('تم حفظ وتحديث بيانات البث المباشر بنجاح!');
    await persistGlobalSettingsPatch({
      liveStream: nextPayload,
    });
  };

  const handleSaveLiveStream = () => {
    const resolvedColor = liveStreamState.color === 'green' ? 'أخضر مميز 🟢' : 'أحمر متوهج 🔴';
    const rawCourseId = (liveStreamState.targetCourseId || 'all').trim();
    const matchedCourse =
      rawCourseId && rawCourseId !== 'all' ? courses.find((c) => c.id === rawCourseId) : undefined;
    const scopeLabel = matchedCourse ? `كورس: ${matchedCourse.title}` : 'لكل المنصة (جميع الكورسات)';

    requestUnifiedSaveConfirmation({
      title: 'حفظ بيانات البث المباشر',
      actionSummary: liveStreamState.isActive
        ? matchedCourse
          ? `تفعيل ونشر البث المباشر لطلاب كورس «${matchedCourse.title}»`
          : 'تفعيل ونشر البث المباشر لجميع طلاب المنصة'
        : 'حفظ إعدادات البث المباشر',
      details: [
        { label: 'حالة البث', value: liveStreamState.isActive ? 'مفتوح ومباشر' : 'مغلق' },
        { label: 'لون الشريط', value: resolvedColor },
        { label: 'نطاق الظهور', value: scopeLabel },
        { label: 'عنوان البث', value: liveStreamState.title.trim() || 'بدون عنوان' },
        { label: 'مقدم البث', value: liveStreamState.hostName.trim() || 'غير محدد' },
      ],
      onConfirm: executeSaveLiveStream,
    });
  };

  // 8. Save Theme ("تصاميمي")
  const executeSaveTheme = async (themeObj: ThemeConfig) => {
    setSelectedThemeId(themeObj.id);
    notifySave(`تم تطبيق وحفظ تصميم "${themeObj.name}" لجميع طلاب المنصة فورياً!`);
    await persistGlobalSettingsPatch({
      activeTheme: themeObj,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveTheme = () => {
    const themeObj = THEME_PRESETS.find((t) => t.id === selectedThemeId) || THEME_PRESETS[0];
    requestUnifiedSaveConfirmation({
      title: 'حفظ وتطبيق تصميم المنصة',
      actionSummary: `تطبيق تصميم «${themeObj.name}» على المنصة لجميع الطلاب`,
      details: [{ label: 'التصميم المختار', value: themeObj.name }],
      onConfirm: () => executeSaveTheme(themeObj),
    });
  };

  // 8.1. Save Platform Custom Logo
  const executeSaveLogo = async () => {
    const cleanedLogo = platformLogoUrl.trim();
    const nowIso = new Date().toISOString();
    if (typeof window !== 'undefined') {
      try {
        if (cleanedLogo) {
          localStorage.setItem('raad_platform_logo_url', cleanedLogo);
        } else {
          localStorage.removeItem('raad_platform_logo_url');
        }
      } catch (e) {}
    }

    // Clear any legacy loginLogoUrl override so the unified platform logo appears across every screen
    const nextAuthImages: AuthImagesConfig = {
      ...authImagesState,
      loginLogoUrl: '',
      updatedAt: nowIso,
    };
    setAuthImagesState(nextAuthImages);

    const synced = await persistGlobalSettingsPatch({
      logoUrl: cleanedLogo,
      authImages: nextAuthImages,
      updatedAt: nowIso,
    });
    notifySave(
      synced
        ? 'تم حفظ وتحديث شعار المنصة بنجاح وسيظهر في جميع الصفحات والمتصفحات فوراً!'
        : 'تم تحديث الشعار محلياً وجاري تثبيته في السحابة تلقائياً'
    );
  };

  const handleSaveLogo = () => {
    const cleanedLogo = platformLogoUrl.trim();
    requestUnifiedSaveConfirmation({
      title: 'حفظ وتحديث شعار المنصة',
      actionSummary: cleanedLogo
        ? 'اعتماد الشعار المخصص وتحديثه في جميع المتصفحات'
        : 'اعتماد الشعار الافتراضي للمنصة',
      previewImageUrl: cleanedLogo || undefined,
      details: [{ label: 'الشعار', value: cleanedLogo ? 'شعار مخصص' : 'الشعار الافتراضي لمنصة رعد' }],
      onConfirm: executeSaveLogo,
    });
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    const reader = new FileReader();
    reader.onload = () => {
      const rawData = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width || 512;
          let height = img.height || 512;
          const maxDim = 512;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setPlatformLogoUrl(rawData);
            setIsUploadingLogo(false);
            notifySave(`تم تحميل صورة الشعار "${file.name}"، لا تنس الضغط على حفظ!`);
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          let compressed = canvas.toDataURL('image/png');
          if (compressed.length > 160_000) {
            const webp = canvas.toDataURL('image/webp', 0.86);
            if (webp.startsWith('data:image/webp') && webp.length <= 160_000) {
              compressed = webp;
            } else {
              compressed = canvas.toDataURL('image/jpeg', 0.84);
              if (compressed.length > 160_000) {
                compressed = canvas.toDataURL('image/jpeg', 0.68);
              }
            }
          }

          setPlatformLogoUrl(compressed);
          setIsUploadingLogo(false);
          notifySave(`تم تجهيز وضغط شعار "${file.name}" بنجاح، اضغط على حفظ لتطبيقه في جميع الصفحات!`);
        } catch {
          setPlatformLogoUrl(rawData);
          setIsUploadingLogo(false);
          notifySave(`تم تحميل صورة الشعار "${file.name}"، لا تنس الضغط على حفظ!`);
        }
      };
      img.onerror = () => {
        setIsUploadingLogo(false);
        notifySave('تعذر معالجة ملف الصورة — يرجى اختيار صورة بصيغة PNG أو JPG صالحة');
      };
      img.src = rawData;
    };
    reader.onerror = () => {
      setIsUploadingLogo(false);
      notifySave('حدث خطأ أثناء قراءة ملف الصورة');
    };
    reader.readAsDataURL(file);
  };

  // 8.2. Auth & Login Images Handlers ("صور التسجيل")
  const handleAuthImageFileUpload = (
    key: 'landingHeroImageUrl' | 'loginStudioImageUrl' | 'loginCardBannerUrl' | 'loginBackgroundImageUrl' | 'loginLogoUrl',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAuthImageKey(key);

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawData = event.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = key === 'loginLogoUrl' ? 420 : 960;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (key === 'loginLogoUrl') {
            ctx.clearRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            let output = canvas.toDataURL('image/png');
            if (output.length > 160_000) {
              output = canvas.toDataURL('image/jpeg', 0.8);
            }
            setAuthImagesState((prev) => ({ ...prev, [key]: output }));
          } else {
            ctx.fillStyle = '#0f1623';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            let compressed = canvas.toDataURL('image/jpeg', 0.76);
            if (compressed.length > 170_000) {
              compressed = canvas.toDataURL('image/jpeg', 0.58);
            }
            setAuthImagesState((prev) => ({ ...prev, [key]: compressed }));
          }
        } else {
          setAuthImagesState((prev) => ({ ...prev, [key]: rawData }));
        }
        setUploadingAuthImageKey(null);
        notifySave(`تم تجهيز الصورة "${file.name}" بنجاح، اضغط على حفظ لتطبيقها للجميع`);
      };
      img.onerror = () => {
        setUploadingAuthImageKey(null);
        notifySave('حدث خطأ أثناء معالجة ملف الصورة');
      };
      img.src = rawData;
    };
    reader.onerror = () => {
      setUploadingAuthImageKey(null);
      notifySave('حدث خطأ أثناء قراءة ملف الصورة');
    };
    reader.readAsDataURL(file);
  };

  const executeSaveAuthImages = async () => {
    setIsSavingAuthImages(true);
    try {
      const cleanedAuthImages: AuthImagesConfig = {
        landingHeroImageUrl: resolveLandingHeroImageUrl(authImagesState.landingHeroImageUrl),
        loginStudioImageUrl: resolveLoginStudioImageUrl(authImagesState.loginStudioImageUrl),
        loginCardBannerUrl: (authImagesState.loginCardBannerUrl || '').trim(),
        loginBackgroundImageUrl: (authImagesState.loginBackgroundImageUrl || '').trim(),
        loginLogoUrl: (authImagesState.loginLogoUrl || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      setAuthImagesState(cleanedAuthImages);
      notifySave('تم حفظ وتحديث كافة صور صفحة تسجيل الدخول والواجهة للجميع!');
      await persistGlobalSettingsPatch({
        authImages: cleanedAuthImages,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setIsSavingAuthImages(false);
    }
  };

  const handleSaveAuthImages = () => {
    const customSlotsCount = [
      authImagesState.landingHeroImageUrl,
      authImagesState.loginStudioImageUrl,
      authImagesState.loginCardBannerUrl,
      authImagesState.loginBackgroundImageUrl,
      authImagesState.loginLogoUrl,
    ].filter((u) => Boolean(u && u.trim())).length;

    requestUnifiedSaveConfirmation({
      title: 'حفظ صور صفحة تسجيل الدخول والواجهة',
      actionSummary: 'اعتماد وحفظ صور التسجيل والواجهة الرئيسية للجميع',
      details: [{ label: 'عدد الصور المخصصة', value: `${customSlotsCount} صور` }],
      onConfirm: executeSaveAuthImages,
    });
  };

  // Select Course for Intro Lesson Tab
  const handleSelectIntroCourse = (courseId: string) => {
    setSelectedIntroCourseId(courseId);
    const target = courses.find((c) => c.id === courseId);
    if (target?.introLesson) {
      setIntroLessonState(target.introLesson);
    } else {
      setIntroLessonState({
        isActive: true,
        title: `الحصة التعريفية - ${target?.title || 'الكورس'}`,
        videoUrl: '',
        description: `شاهد هذا الفيديو للتعرف على طريقة دراسة ${target?.title || ''} وتحقيق المئوية بإذن الله`,
      });
    }
  };

  // Select Course for Features Tab
  const handleSelectFeaturesCourse = (courseId: string) => {
    setSelectedFeaturesCourseId(courseId);
    const target = courses.find((c) => c.id === courseId);
    if (target?.features) {
      setFeaturesState({
        telegramMainGroupUrl: target.features.telegramMainGroupUrl || '',
        telegramDiscussionGroupUrl: target.features.telegramDiscussionGroupUrl || '',
        telegramMainGroupTitle: target.features.telegramMainGroupTitle || 'جروب أقسام رعد الأساسي',
        telegramDiscussionGroupTitle: target.features.telegramDiscussionGroupTitle || 'جروب أقسام رعد المناقشة',
        isDiagnosticEnabled: target.features.isDiagnosticEnabled !== false,
        isFriendsChallengeEnabled: target.features.isFriendsChallengeEnabled !== false,
      });
    } else {
      setFeaturesState({
        telegramMainGroupUrl: systemSettings.features?.telegramMainGroupUrl || 'https://t.me/raad_qiyas_main',
        telegramDiscussionGroupUrl: systemSettings.features?.telegramDiscussionGroupUrl || 'https://t.me/raad_qiyas_discussion',
        telegramMainGroupTitle: systemSettings.features?.telegramMainGroupTitle || 'جروب أقسام رعد الأساسي',
        telegramDiscussionGroupTitle: systemSettings.features?.telegramDiscussionGroupTitle || 'جروب أقسام رعد المناقشة',
        isDiagnosticEnabled: true,
        isFriendsChallengeEnabled: true,
      });
    }
  };

  // 8.5. Save Intro Lesson ("الحصة التعريفية") per course
  const executeSaveIntroLesson = async () => {
    const targetCourse = courses.find((c) => c.id === selectedIntroCourseId) || courses[0];
    if (!targetCourse) {
      notifySave('يرجى اختيار الكورس أولاً');
      return;
    }

    setIsSavingIntroLesson(true);
    try {
      let resolvedIntroUrl = resolveVideoUrl(introLessonState.videoUrl?.trim() || '');
      let introBackupUrl = introLessonState.backupUrl || '';
      if (resolvedIntroUrl && (resolvedIntroUrl.startsWith('http://') || resolvedIntroUrl.startsWith('https://'))) {
        try {
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), 2500);
          const mirrorResp = await fetch('/api/mirror-video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: resolvedIntroUrl }),
            signal: controller.signal,
          }).finally(() => window.clearTimeout(timer));
          const mirrorData = await mirrorResp.json();
          if (mirrorData?.success && mirrorData.savedInFirebase && mirrorData.playUrl) {
            introBackupUrl = resolvedIntroUrl;
            resolvedIntroUrl = mirrorData.playUrl;
          }
        } catch {}
      }

      const cleanIntro: IntroLessonConfig = {
        isActive: introLessonState.isActive !== false,
        title: introLessonState.title?.trim() || `الحصة التعريفية - ${targetCourse.title}`,
        videoUrl: resolvedIntroUrl,
        ...(introBackupUrl ? { backupUrl: introBackupUrl } : {}),
        description: introLessonState.description?.trim() || '',
        updatedAt: new Date().toISOString(),
      };

      const catalogVersion = Date.now();
      const updatedCourseWithIntro = { ...targetCourse, introLesson: cleanIntro };
      const mergedCatalog = mergeUpsertCatalog(
        { courses: [updatedCourseWithIntro] },
        { version: catalogVersion, emit: true, markSynced: true, syncServer: true }
      );
      setCourses(mergedCatalog.courses);
      notifySave(`تم حفظ وتحديث الحصة التعريفية الخاصة بكورس "${targetCourse.title}" بنجاح 🎬`);

      const introWriteRes = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'courses', targetCourse.id),
            {
              introLesson: cleanIntro,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
        OperationType.WRITE,
        `courses/${targetCourse.id}`
      );
      if (!introWriteRes.synced) {
        queuePendingCatalogDoc(
          'courses',
          targetCourse.id,
          { introLesson: cleanIntro, updatedAt: new Date().toISOString() },
          true
        );
      }

      if (targetCourse.id === 'course_default_1') {
        void persistGlobalSettingsPatch({
          introLesson: cleanIntro,
          catalogUpdatedAt: catalogVersion,
          updatedAt: new Date().toISOString(),
        });
      } else {
        void persistGlobalSettingsPatch({
          catalogUpdatedAt: catalogVersion,
        });
      }
    } catch (err) {
      console.error('Error saving intro lesson:', err);
      notifySave('حدث خطأ أثناء حفظ الحصة التعريفية');
    } finally {
      setIsSavingIntroLesson(false);
    }
  };

  const handleSaveIntroLesson = () => {
    const targetCourse = courses.find((c) => c.id === selectedIntroCourseId) || courses[0];
    if (!targetCourse) {
      notifySave('يرجى اختيار الكورس أولاً');
      return;
    }
    requestUnifiedSaveConfirmation({
      title: 'حفظ فيديو الحصة التعريفية',
      actionSummary: `حفظ واعتماد الحصة التعريفية لكورس «${targetCourse.title}»`,
      details: [
        { label: 'الكورس', value: targetCourse.title },
        { label: 'عنوان الحصة', value: introLessonState.title?.trim() || `الحصة التعريفية - ${targetCourse.title}` },
        { label: 'الحالة', value: introLessonState.isActive !== false ? 'مفعلة وتظهر للطلاب 🟢' : 'مخفية ⏸️' },
      ],
      onConfirm: executeSaveIntroLesson,
    });
  };

  const handleIntroVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingIntroVideo(true);

    const formData = new FormData();
    formData.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');

    xhr.onload = () => {
      setIsUploadingIntroVideo(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText);
          if (res.success && res.url) {
            const fallbackUrl =
              res.localUrl && res.localUrl !== res.url
                ? res.localUrl
                : res.mediaId && `/api/media/${res.mediaId}` !== res.url
                ? `/api/media/${res.mediaId}`
                : '';
            setIntroLessonState((prev) => ({
              ...prev,
              videoUrl: res.url,
              ...(fallbackUrl ? { backupUrl: fallbackUrl } : {}),
            }));
            notifySave(
              res.savedInFirebase
                ? `تم رفع وحفظ فيديو الحصة التعريفية "${file.name}" في Firebase بنجاح! لا تنس الضغط على حفظ ⚡`
                : `تم رفع وحفظ فيديو الحصة التعريفية "${file.name}" على الخادم بنجاح! لا تنس الضغط على حفظ ⚡`
            );
            return;
          }
        } catch (e) {}
      }
      notifySave(`تعذر رفع الفيديو "${file.name}" إلى الخادم. حاول مرة أخرى أو أضف رابط فيديو مباشر.`);
    };

    xhr.onerror = () => {
      setIsUploadingIntroVideo(false);
      notifySave(`تعذر الاتصال بالخادم لرفع الفيديو "${file.name}". يرجى المحاولة مرة أخرى.`);
    };

    xhr.send(formData);
  };

  // ================= COURSES CRUD =================
  const handleOpenAddCourse = () => {
    setEditingCourse(null);
    setCourseFormTitle('');
    setCourseFormDesc('');
    setCourseFormImage('');
    setCourseFormIsLocked(false);
    setCourseFormPrice('199 ريال');
    setCourseFormBank1('');
    setCourseFormBank2('');
    setCourseFormPaymentMessage('الرجاء تحويل المبلغ على أحد الحسابين أعلاه ثم إرسال الإشعار لتفعيل الكورس فوراً.');
    setCourseFormOrder(courses.length + 1);
    setIsAddingCourse(true);
  };

  const handleOpenEditCourse = (course: CourseItem) => {
    const persistedCover = getPersistedCourseCoverEntry(course.id);
    let resolvedFormImage = (course.imageUrl || '').trim();
    if (
      !resolvedFormImage ||
      isLikelyNonDirectImageUrl(resolvedFormImage) ||
      isLegacyServerUploadsPath(resolvedFormImage)
    ) {
      resolvedFormImage =
        (!isLikelyNonDirectImageUrl(persistedCover?.imageUrl) && !isLegacyServerUploadsPath(persistedCover?.imageUrl)
          ? persistedCover?.imageUrl || ''
          : '') ||
        getVersionedCoverUrl(course.id, persistedCover?.serverImageUrl, persistedCover?.sourceVersion || persistedCover?.updatedAt || course.imageVersion) ||
        persistedCover?.dataUrl ||
        (isLegacyServerUploadsPath(resolvedFormImage) ? '' : resolvedFormImage);
    }

    setEditingCourse(course);
    setCourseFormTitle(course.title);
    setCourseFormDesc(course.description || '');
    setCourseFormImage(resolvedFormImage);
    setCourseFormIsLocked(Boolean(course.isLocked));
    setCourseFormPrice(course.price || '199 ريال');
    setCourseFormBank1(course.bankAccountImage1 || '');
    setCourseFormBank2(course.bankAccountImage2 || '');
    setCourseFormPaymentMessage(course.paymentMessage || 'الرجاء تحويل المبلغ على أحد الحسابين أعلاه ثم إرسال الإشعار لتفعيل الكورس فوراً.');
    setCourseFormOrder(course.order || 1);
    setIsAddingCourse(true);
  };

  const uploadCourseImageDirectFallback = async (
    file: File,
    target: 'cover' | 'bank1' | 'bank2',
    rawDataFallback?: string
  ): Promise<boolean> => {
    const applyResolvedUrl = (resolvedUrl: string) => {
      if (target === 'cover') {
        setCourseFormImage(resolvedUrl);
      } else if (target === 'bank1') {
        setCourseFormBank1(resolvedUrl);
      } else {
        setCourseFormBank2(resolvedUrl);
      }
    };

    // Prefer inline compressed DataURL when within Firestore size budget so any new device renders cover immediately
    if (rawDataFallback && rawDataFallback.startsWith('data:image/') && rawDataFallback.length <= 420_000) {
      applyResolvedUrl(rawDataFallback);
      notifySave(`تم تجهيز الصورة "${file.name}"، اضغط حفظ الآن لاعتمادها 🖼️`);
      return true;
    }

    try {
      const fd = new FormData();
      fd.append('file', file);
      const resp = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
      });
      const ctype = resp.headers.get('content-type') || '';
      if (resp.ok && ctype.includes('application/json')) {
        const data = await resp.json().catch(() => null);
        const uploadedUrl = data?.url || data?.localUrl || '';
        if (uploadedUrl) {
          applyResolvedUrl(uploadedUrl);
          notifySave(`تم رفع الصورة "${file.name}"، اضغط حفظ الآن لاعتمادها 🖼️`);
          return true;
        }
      }
    } catch {}

    if (rawDataFallback && rawDataFallback.startsWith('data:image/') && rawDataFallback.length <= 850_000) {
      applyResolvedUrl(rawDataFallback);
      notifySave(`تم تجهيز الصورة "${file.name}"، اضغط حفظ الآن لاعتمادها 🖼️`);
      return true;
    }
    return false;
  };

  const handleCourseFileUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'cover' | 'bank1' | 'bank2') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (target === 'cover') setIsUploadingCourseCover(true);
    if (target === 'bank1') setIsUploadingBank1(true);
    if (target === 'bank2') setIsUploadingBank2(true);

    const finishUploadFlag = () => {
      if (target === 'cover') setIsUploadingCourseCover(false);
      if (target === 'bank1') setIsUploadingBank1(false);
      if (target === 'bank2') setIsUploadingBank2(false);
    };

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawData = event.target?.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const maxDim = target === 'cover' ? 760 : 720;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          let finalDataUrl = rawData;
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            finalDataUrl = canvas.toDataURL('image/jpeg', target === 'cover' ? 0.72 : 0.68);
            if (finalDataUrl.length > 220_000) {
              finalDataUrl = canvas.toDataURL('image/jpeg', 0.54);
            }
            if (finalDataUrl.length > 320_000) {
              finalDataUrl = canvas.toDataURL('image/jpeg', 0.42);
            }
          }
          if (target === 'cover') {
            setCourseFormImage(finalDataUrl);
          } else if (target === 'bank1') {
            setCourseFormBank1(finalDataUrl);
          } else {
            setCourseFormBank2(finalDataUrl);
          }
          finishUploadFlag();
          notifySave(`تم تجهيز وضغط الصورة "${file.name}"، اضغط حفظ الآن لاعتمادها 🖼️`);
        } catch {
          void uploadCourseImageDirectFallback(file, target, rawData).then((ok) => {
            finishUploadFlag();
            if (!ok) notifySave('حدث خطأ أثناء معالجة الصورة — يمكنك تقليل حجمها أو وضع رابط مباشر');
          });
        }
      };
      img.onerror = () => {
        void uploadCourseImageDirectFallback(file, target, rawData).then((ok) => {
          finishUploadFlag();
          if (!ok) notifySave('حدث خطأ أثناء معالجة الصورة — يمكنك استخدام رابط مباشر');
        });
      };
      img.src = rawData;
    };
    reader.onerror = () => {
      void uploadCourseImageDirectFallback(file, target).then((ok) => {
        finishUploadFlag();
        if (!ok) notifySave('حدث خطأ أثناء قراءة ملف الصورة');
      });
    };
    reader.readAsDataURL(file);
  };

  const executeRestoreCourses = async () => {
    setIsRestoringCourses(true);
    try {
      const res = await restoreDefaultCoursesAndContent();
      const freshSnap = await syncCatalogFromFirestore({ force: true, includeContent: true });
      setCourses(hydrateCoursesWithPersistedCovers(freshSnap.courses));
      setSections(freshSnap.sections);
      setResources(freshSnap.resources);
      setItems(freshSnap.contentItems);
      await bumpCatalogVersion(freshSnap);
      notifySave(res.message);
    } catch (e) {
      console.error(e);
      notifySave('حدث خطأ أثناء استرجاع الكورس');
    } finally {
      setIsRestoringCourses(false);
    }
  };

  const handleRestoreCourses = () => {
    requestUnifiedSaveConfirmation({
      title: 'حفظ واسترجاع الكورسات الافتراضية',
      actionSummary: 'استرجاع الكورس الافتراضي ومحتوياته وتثبيتها بالمنصة',
      details: [{ label: 'الإجراء', value: 'استرجاع وحفظ كورس التسريبات VIP ومحتوياته دون مسح المحتوى الحالي' }],
      onConfirm: executeRestoreCourses,
    });
  };

  const hasCourseImageChanged = Boolean(
    editingCourse &&
      courseFormImage.trim() !== (editingCourse.imageUrl || '').trim()
  );

  const performSaveCourse = async () => {
    if (!courseFormTitle.trim()) {
      notifySave('يرجى كتابة اسم الكورس أولاً');
      return;
    }
    setIsSavingCourse(true);
    try {
      const latestCachedCourses = getCachedCatalogSnapshot().courses;
      const courseId = editingCourse
        ? editingCourse.id
        : `course_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const courseRef = doc(db, 'courses', courseId);
      const rawImg = courseFormImage.trim();
      let finalImageUrl = rawImg
        ? rawImg.startsWith('data:')
          ? rawImg
          : normalizeDirectExternalImageUrl(rawImg)
        : DEFAULT_COURSE_COVER_FALLBACK;
      if (finalImageUrl.startsWith('/uploads/')) {
        const localPersisted = getPersistedCourseCoverEntry(courseId);
        if (localPersisted?.dataUrl && localPersisted.dataUrl.length <= 360_000) {
          finalImageUrl = localPersisted.dataUrl;
        }
      }
      const catalogVersion = Date.now();
      const shouldForceCoverRefresh = !editingCourse || hasCourseImageChanged;
      const imageVersion =
        shouldForceCoverRefresh || !editingCourse?.imageVersion
          ? catalogVersion
          : editingCourse.imageVersion;

      // CRITICAL: NEVER pass undefined values to setDoc in Firestore
      const cleanData: Record<string, any> = {
        id: courseId,
        title: courseFormTitle.trim(),
        description: courseFormDesc.trim(),
        imageUrl: finalImageUrl,
        imageVersion,
        isLocked: Boolean(courseFormIsLocked),
        price: courseFormPrice.trim() || '199 ريال',
        order: Number(courseFormOrder) || (Math.max(courses.length, latestCachedCourses.length) + 1),
        bankAccountImage1: courseFormBank1.trim() || '',
        bankAccountImage2: courseFormBank2.trim() || '',
        paymentMessage: courseFormPaymentMessage.trim() || '',
        createdAt: editingCourse?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const courseWriteRes = await runResilientFirestoreWrite(
        () => setDoc(courseRef, cleanData, { merge: true }),
        OperationType.WRITE,
        `courses/${courseId}`,
        9000
      );
      if (!courseWriteRes.synced) {
        queuePendingCatalogDoc('courses', courseId, cleanData, true);
        if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
      }

      if (shouldForceCoverRefresh) {
        await invalidateCourseCoverBrowserCache(courseId);
      }

      // Persist course cover across browser localStorage, Cache Storage, and server/Vercel cache with cache-busting version
      saveCourseCoverLocally(courseId, finalImageUrl, {
        dataUrl: finalImageUrl.startsWith('data:image/') ? finalImageUrl : undefined,
        version: imageVersion,
        forceRefresh: shouldForceCoverRefresh,
        emit: true,
      });
      void cacheCourseCoverAssets(courseId, finalImageUrl, {
        forceRefresh: shouldForceCoverRefresh,
        version: imageVersion,
      });
      await pushCourseCoversToServer([cleanData as CourseItem], 1800);
      try {
        const prewarmImg = new Image();
        prewarmImg.referrerPolicy = 'no-referrer';
        prewarmImg.src = getVersionedCoverUrl(courseId, finalImageUrl, imageVersion);
      } catch {}

      const mergedCatalog = mergeUpsertCatalog(
        { courses: [cleanData as CourseItem] },
        { version: catalogVersion, emit: true, markSynced: courseWriteRes.synced, syncServer: true }
      );
      setCourses(hydrateCoursesWithPersistedCovers(mergedCatalog.courses));
      setSelectedCourseId(courseId);
      setIsAddingCourse(false);
      setEditingCourse(null);
      notifySave(
        hasCourseImageChanged
          ? 'تم تغيير صورة الكورس وتحديثها للجميع فوراً بنجاح 🖼️'
          : editingCourse
          ? 'تم تعديل وحفظ بيانات الكورس بنجاح 📚'
          : 'تم إضافة الكورس الجديد بنجاح 📚'
      );
      await bumpCatalogVersion(undefined, { version: catalogVersion });
    } catch (err) {
      console.error('Error saving course:', err);
      notifySave('حدث خطأ أثناء حفظ الكورس — تأكد من حجم الصورة أو الاتصال بالإنترنت');
    } finally {
      setIsSavingCourse(false);
    }
  };

  const handleSaveCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseFormTitle.trim()) {
      notifySave('يرجى كتابة اسم الكورس أولاً');
      return;
    }
    const previewImg =
      courseFormImage.trim() ||
      editingCourse?.imageUrl ||
      DEFAULT_COURSE_COVER_FALLBACK;

    requestUnifiedSaveConfirmation({
      title: editingCourse ? 'حفظ تعديلات الكورس' : 'حفظ وإضافة كورس جديد',
      actionSummary: editingCourse
        ? hasCourseImageChanged
          ? `تحديث بيانات وصورة غلاف كورس «${courseFormTitle.trim()}» للجميع`
          : `حفظ تعديلات كورس «${courseFormTitle.trim()}»`
        : `إضافة وحفظ كورس جديد باسم «${courseFormTitle.trim()}»`,
      previewImageUrl: previewImg,
      details: [
        { label: 'اسم الكورس', value: courseFormTitle.trim() },
        { label: 'الحالة', value: courseFormIsLocked ? `مقفول (${courseFormPrice.trim() || '199 ريال'})` : 'مفتوح مجاناً 🔓' },
        ...(hasCourseImageChanged ? [{ label: 'صورة الغلاف', value: 'تم اختيار صورة غلاف جديدة 🖼️' }] : []),
      ],
      onConfirm: performSaveCourse,
    });
  };

  const handleDeleteCourse = async (courseId: string) => {
    setIsDeletingCourseInProgress(true);
    try {
      const matchedSections = sections.filter(
        (s) => s.courseId === courseId || (courseId === 'course_default_1' && !s.courseId)
      );
      const sectionIds = new Set(matchedSections.map((s) => s.id));
      const matchedResources = resources.filter(
        (r) => sectionIds.has(r.sectionId) || (r as any).courseId === courseId
      );
      const resourceIds = new Set(matchedResources.map((r) => r.id));
      const matchedItems = items.filter(
        (item) => resourceIds.has(item.resourceId) || (item as any).courseId === courseId
      );
      const itemIds = new Set(matchedItems.map((i) => i.id));

      // Update local unified catalog immediately (removes only the explicitly deleted course and its children)
      const cleanedCatalog = removeCatalogEntitiesFromCache({
        courseIds: [courseId],
        sectionIds: Array.from(sectionIds),
        resourceIds: Array.from(resourceIds),
        contentItemIds: Array.from(itemIds),
      });
      setCourses(cleanedCatalog.courses);
      setSections(cleanedCatalog.sections);
      setResources(cleanedCatalog.resources);
      setItems(cleanedCatalog.contentItems);
      if (selectedCourseId === courseId) {
        setSelectedCourseId(cleanedCatalog.courses.length > 0 ? cleanedCatalog.courses[0].id : '');
      }
      setDeletingCourse(null);
      notifySave('تم حذف الكورس وجميع أقسامه ومصادره وفيديوهاته وملفاته واختباراته بنجاح 🗑️');

      if (!isQuotaExceededActive()) {
        const delCourseRes = await runResilientFirestoreWrite(
          () => deleteDoc(doc(db, 'courses', courseId)),
          OperationType.DELETE,
          `courses/${courseId}`,
          9000
        );
        if (!delCourseRes.synced) {
          queuePendingCatalogDelete('courses', courseId);
        }
        // Cascade delete children with bounded timeout before bumping catalog version
        const ops: Promise<any>[] = [];
        itemIds.forEach((id) => ops.push(deleteDoc(doc(db, 'content_items', id)).catch(() => { queuePendingCatalogDelete('content_items', id); })));
        resourceIds.forEach((id) => ops.push(deleteDoc(doc(db, 'resources', id)).catch(() => { queuePendingCatalogDelete('resources', id); })));
        sectionIds.forEach((id) => ops.push(deleteDoc(doc(db, 'sections', id)).catch(() => { queuePendingCatalogDelete('sections', id); })));
        await Promise.race([
          Promise.all(ops),
          new Promise<void>((resolve) => window.setTimeout(resolve, 6000)),
        ]);
      } else {
        queuePendingCatalogDelete('courses', courseId);
        itemIds.forEach((id) => queuePendingCatalogDelete('content_items', id));
        resourceIds.forEach((id) => queuePendingCatalogDelete('resources', id));
        sectionIds.forEach((id) => queuePendingCatalogDelete('sections', id));
      }
      await bumpCatalogVersion();
    } catch (err) {
      console.error('Error cascade deleting course:', err);
      notifySave('حدث خطأ أثناء حذف الكورس ومحتوياته');
    } finally {
      setIsDeletingCourseInProgress(false);
    }
  };

  // ================= CONTENT CRUD =================
  // 9. Section CRUD
  const executeCreateSection = async () => {
    if (!newSectionTitle.trim()) return;
    const latestCachedSections = getCachedCatalogSnapshot().sections;
    const targetCourseId = selectedCourseId || 'course_default_1';
    const existingCourseSectionsCount = Math.max(
      sections.filter((s) => (s.courseId || 'course_default_1') === targetCourseId).length,
      latestCachedSections.filter((s) => (s.courseId || 'course_default_1') === targetCourseId).length
    );
    const newRef = doc(collection(db, 'sections'));
    const newSec: SectionItem = {
      id: newRef.id,
      courseId: targetCourseId,
      title: newSectionTitle.trim(),
      description: newSectionDesc.trim(),
      order: Number(newSectionOrder) || existingCourseSectionsCount + 1,
      createdAt: new Date().toISOString(),
    };
    const version = Date.now();
    const mergedCatalog = mergeUpsertCatalog({ sections: [newSec] }, { version });
    setSections(mergedCatalog.sections);
    setNewSectionTitle('');
    setNewSectionDesc('');
    setNewSectionOrder(
      mergedCatalog.sections.filter((s) => (s.courseId || 'course_default_1') === targetCourseId).length + 1
    );
    setIsAddingSection(false);
    setSelectedSectionId(newRef.id);
    notifySave('تم إضافة القسم وحفظه بنجاح');
    const secRes = await runResilientFirestoreWrite(
      () => setDoc(newRef, newSec),
      OperationType.CREATE,
      `sections/${newRef.id}`,
      9000
    );
    if (!secRes.synced) {
      queuePendingCatalogDoc('sections', newRef.id, newSec, false);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleCreateSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionTitle.trim()) return;
    requestUnifiedSaveConfirmation({
      title: 'حفظ وإضافة قسم جديد',
      actionSummary: `إضافة القسم «${newSectionTitle.trim()}» إلى المنصة`,
      details: [
        { label: 'اسم القسم', value: newSectionTitle.trim() },
        { label: 'الترتيب', value: String(Number(newSectionOrder) || sections.length + 1) },
      ],
      onConfirm: executeCreateSection,
    });
  };

  const executeUpdateSection = async () => {
    if (!editingSection || !newSectionTitle.trim()) return;
    const targetId = editingSection.id;
    const patch = {
      title: newSectionTitle.trim(),
      description: newSectionDesc.trim(),
      order: Number(newSectionOrder) || editingSection.order || 1,
      courseId: editingSection.courseId || selectedCourseId || 'course_default_1',
    };
    const mergedSection = { ...editingSection, ...patch };
    const version = Date.now();
    const mergedCatalog = mergeUpsertCatalog({ sections: [mergedSection] }, { version });
    setSections(mergedCatalog.sections);
    setEditingSection(null);
    setNewSectionTitle('');
    setNewSectionDesc('');
    notifySave('تم تعديل بيانات القسم وترتيبه بنجاح');
    const secUpdRes = await runResilientFirestoreWrite(
      () => updateDoc(doc(db, 'sections', targetId), patch),
      OperationType.UPDATE,
      `sections/${targetId}`,
      9000
    );
    if (!secUpdRes.synced) {
      queuePendingCatalogDoc('sections', targetId, mergedSection, true);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleUpdateSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection || !newSectionTitle.trim()) return;
    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديلات القسم',
      actionSummary: `تعديل بيانات القسم «${newSectionTitle.trim()}»`,
      details: [
        { label: 'اسم القسم', value: newSectionTitle.trim() },
        { label: 'الترتيب', value: String(Number(newSectionOrder) || editingSection.order || 1) },
      ],
      onConfirm: executeUpdateSection,
    });
  };

  const executeReorderSection = async (secId: string, orderNum: number) => {
    const targetSec = sections.find((s) => s.id === secId);
    const version = Date.now();
    if (targetSec) {
      const mergedCatalog = mergeUpsertCatalog({ sections: [{ ...targetSec, order: orderNum }] }, { version });
      setSections(mergedCatalog.sections);
    } else {
      const updatedSections = sections
        .map((s) => (s.id === secId ? { ...s, order: orderNum } : s))
        .sort((a, b) => (a.order || 0) - (b.order || 0));
      setSections(updatedSections);
    }
    notifySave(`تم تعديل ترتيب القسم إلى (${orderNum}) بنجاح`);
    const secOrderRes = await runResilientFirestoreWrite(
      () => updateDoc(doc(db, 'sections', secId), { order: orderNum }),
      OperationType.UPDATE,
      `sections/${secId}`,
      9000
    );
    if (!secOrderRes.synced) {
      queuePendingCatalogDoc('sections', secId, { id: secId, order: orderNum }, true);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleReorderSection = (secId: string, newOrder: number) => {
    const orderNum = Number(newOrder);
    const targetSec = sections.find((s) => s.id === secId);
    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديل ترتيب القسم',
      actionSummary: `تغيير ترتيب القسم «${targetSec?.title || 'القسم'}» إلى #${orderNum}`,
      details: [
        { label: 'القسم', value: targetSec?.title || secId },
        { label: 'الترتيب الجديد', value: `#${orderNum}` },
      ],
      onConfirm: () => executeReorderSection(secId, orderNum),
    });
  };

  const handleDeleteSection = (secId: string, secTitle?: string) => {
    const sec = sections.find((s) => s.id === secId);
    setDeleteTarget({
      type: 'section',
      id: secId,
      title: secTitle || sec?.title || 'هذا القسم',
      subtitle: 'سيتم حذف هذا القسم وكافة المصادر والعناصر (الفيديوهات والاختبارات والملفات) التابعة له نهائياً من قاعدة البيانات.',
    });
  };

  // 10. Resource CRUD
  const openCreateResourceModal = (opts?: { sectionId?: string; order?: number }) => {
    setEditingResource(null);
    setNewResourceTitle('');
    setNewResourceDesc('');
    setNewResourceSectionId(opts?.sectionId || '');
    setNewResourceOrder(opts?.order || 1);
    setNewResourceColorMode('default');
    setNewResourceColorPrimary('#2563eb');
    setNewResourceColorSecondary('#7c3aed');
    setNewResourceImageUrl('');
    setIsAddingResource(true);
  };

  const openEditResourceModal = (res: ResourceItem, fallbackOrder = 1) => {
    setEditingResource(res);
    setNewResourceTitle(res.title);
    setNewResourceDesc(res.description || '');
    setNewResourceOrder(res.order || fallbackOrder);
    setNewResourceSectionId(res.sectionId || '');
    setNewResourceColorMode(res.colorMode === 'solid' || res.colorMode === 'gradient' ? res.colorMode : 'default');
    setNewResourceColorPrimary(normalizeResourceHex(res.colorPrimary, '#2563eb'));
    setNewResourceColorSecondary(normalizeResourceHex(res.colorSecondary, '#7c3aed'));
    setNewResourceImageUrl((res.imageUrl || '').trim());
    setIsAddingResource(true);
  };

  const handleResourceImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingResourceImage(true);
    const reader = new FileReader();
    reader.onload = () => {
      const rawData = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width || 240;
          let height = img.height || 240;
          const maxDim = 280;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setNewResourceImageUrl(rawData);
            setIsUploadingResourceImage(false);
            return;
          }
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let compressed = canvas.toDataURL('image/webp', 0.84);
          if (!compressed.startsWith('data:image/webp') || compressed.length > 75_000) {
            compressed = canvas.toDataURL('image/png');
            if (compressed.length > 75_000) {
              compressed = canvas.toDataURL('image/jpeg', 0.78);
            }
          }
          setNewResourceImageUrl(compressed);
          setIsUploadingResourceImage(false);
          notifySave(`تم تجهيز صورة المصدر "${file.name}" بنجاح، اضغط على حفظ لتثبيتها`);
        } catch {
          setNewResourceImageUrl(rawData);
          setIsUploadingResourceImage(false);
        }
      };
      img.onerror = () => {
        setIsUploadingResourceImage(false);
        notifySave('تعذر معالجة ملف الصورة — يرجى اختيار صورة بصيغة PNG أو JPG صالحة', { variant: 'error' });
      };
      img.src = rawData;
    };
    reader.onerror = () => {
      setIsUploadingResourceImage(false);
      notifySave('حدث خطأ أثناء قراءة ملف الصورة', { variant: 'error' });
    };
    reader.readAsDataURL(file);
  };

  const executeCreateResource = async () => {
    const cachedSnap = getCachedCatalogSnapshot();
    const allSections = sections.length >= cachedSnap.sections.length ? sections : cachedSnap.sections;
    const allResources = resources.length >= cachedSnap.resources.length ? resources : cachedSnap.resources;
    const targetSecId = newResourceSectionId || selectedSectionId || effectiveSectionId || allSections[0]?.id || '';
    if (!newResourceTitle.trim() || !targetSecId) return;
    const targetSec = allSections.find((s) => s.id === targetSecId);
    const newRef = doc(collection(db, 'resources'));
    const secResources = allResources.filter((r) => r.sectionId === targetSecId);
    const nowIso = new Date().toISOString();
    const cleanImageUrl = normalizeDirectExternalImageUrl(newResourceImageUrl.trim()) || newResourceImageUrl.trim();
    const newRes: ResourceItem = {
      id: newRef.id,
      courseId: targetSec?.courseId || selectedCourseId || courses[0]?.id || 'course_default_1',
      sectionId: targetSecId,
      title: newResourceTitle.trim(),
      description: newResourceDesc.trim(),
      order: Number(newResourceOrder) || secResources.length + 1,
      colorMode: newResourceColorMode,
      ...(newResourceColorMode !== 'default'
        ? {
            colorPrimary: normalizeResourceHex(newResourceColorPrimary, '#2563eb'),
            ...(newResourceColorMode === 'gradient'
              ? { colorSecondary: normalizeResourceHex(newResourceColorSecondary, '#7c3aed') }
              : {}),
          }
        : {}),
      ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const sanitizedRes = sanitizeForFirestoreDeep(newRes);
    const version = Date.now();
    const mergedCatalog = mergeUpsertCatalog({ resources: [sanitizedRes] }, { version });
    setResources(mergedCatalog.resources);
    setNewResourceTitle('');
    setNewResourceDesc('');
    setNewResourceOrder(secResources.length + 2);
    setNewResourceSectionId('');
    setNewResourceColorMode('default');
    setNewResourceImageUrl('');
    setIsAddingResource(false);
    setSelectedSectionId(targetSecId);
    setSelectedResourceId(newRef.id);
    notifySave(`تم إضافة المصدر "${sanitizedRes.title}" وتثبيته نهائياً في قائمة المصادر ومحتوى الكورس 📚`);
    const resCreateRes = await runResilientFirestoreWrite(
      () => setDoc(newRef, sanitizedRes, { merge: true }),
      OperationType.CREATE,
      `resources/${newRef.id}`,
      9000
    );
    if (!resCreateRes.synced) {
      queuePendingCatalogDoc('resources', newRef.id, sanitizedRes, false);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleCreateResource = (e: React.FormEvent) => {
    e.preventDefault();
    const targetSecId = newResourceSectionId || selectedSectionId || effectiveSectionId || sections[0]?.id || '';
    if (!newResourceTitle.trim() || !targetSecId) {
      notifySave('يرجى كتابة اسم المصدر وتحديد القسم المستهدف');
      return;
    }
    const targetSec = sections.find((s) => s.id === targetSecId);
    requestUnifiedSaveConfirmation({
      title: 'حفظ وإضافة مصدر تعليمي جديد',
      actionSummary: `إضافة المصدر «${newResourceTitle.trim()}» داخل قسم «${targetSec?.title || 'القسم'}»`,
      details: [
        { label: 'اسم المصدر', value: newResourceTitle.trim() },
        { label: 'القسم', value: targetSec?.title || 'القسم المحدد' },
      ],
      onConfirm: executeCreateResource,
    });
  };

  const executeUpdateResource = async () => {
    if (!editingResource || !newResourceTitle.trim()) return;
    const targetId = editingResource.id;
    const nextSectionId = newResourceSectionId || editingResource.sectionId;
    const nextSec = sections.find((s) => s.id === nextSectionId);
    const nowIso = new Date().toISOString();
    const cleanImageUrl = normalizeDirectExternalImageUrl(newResourceImageUrl.trim()) || newResourceImageUrl.trim();
    const patch: Partial<ResourceItem> = {
      title: newResourceTitle.trim(),
      description: newResourceDesc.trim(),
      order: Number(newResourceOrder) || editingResource.order || 1,
      sectionId: nextSectionId,
      courseId: nextSec?.courseId || editingResource.courseId || courses[0]?.id || 'course_default_1',
      colorMode: newResourceColorMode,
      colorPrimary: newResourceColorMode !== 'default' ? normalizeResourceHex(newResourceColorPrimary, '#2563eb') : '',
      colorSecondary: newResourceColorMode === 'gradient' ? normalizeResourceHex(newResourceColorSecondary, '#7c3aed') : '',
      imageUrl: cleanImageUrl || '',
      updatedAt: nowIso,
    };
    const mergedRes = sanitizeForFirestoreDeep({ ...editingResource, ...patch });
    const version = Date.now();
    const mergedCatalog = mergeUpsertCatalog({ resources: [mergedRes] }, { version });
    setResources(mergedCatalog.resources);
    setEditingResource(null);
    setIsAddingResource(false);
    setNewResourceTitle('');
    setNewResourceDesc('');
    setNewResourceSectionId('');
    setNewResourceColorMode('default');
    setNewResourceImageUrl('');
    notifySave('تم تعديل بيانات المصدر وترتيبه ومظهره بنجاح');
    const resUpdRes = await runResilientFirestoreWrite(
      () => setDoc(doc(db, 'resources', targetId), mergedRes, { merge: true }),
      OperationType.UPDATE,
      `resources/${targetId}`,
      9000
    );
    if (!resUpdRes.synced) {
      queuePendingCatalogDoc('resources', targetId, mergedRes, true);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleUpdateResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingResource || !newResourceTitle.trim()) return;
    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديلات المصدر',
      actionSummary: `تحديث بيانات المصدر «${newResourceTitle.trim()}»`,
      details: [
        { label: 'اسم المصدر', value: newResourceTitle.trim() },
        { label: 'الترتيب', value: String(Number(newResourceOrder) || editingResource.order || 1) },
      ],
      onConfirm: executeUpdateResource,
    });
  };

  const executeReorderResource = async (resId: string, orderNum: number) => {
    const targetRes = resources.find((r) => r.id === resId);
    const version = Date.now();
    if (targetRes) {
      const mergedCatalog = mergeUpsertCatalog({ resources: [{ ...targetRes, order: orderNum }] }, { version });
      setResources(mergedCatalog.resources);
    } else {
      const updatedResources = resources
        .map((r) => (r.id === resId ? { ...r, order: orderNum } : r))
        .sort((a, b) => (a.order || 0) - (b.order || 0));
      setResources(updatedResources);
    }
    notifySave(`تم تعديل ترتيب المصدر إلى (${orderNum}) بنجاح`);
    const resOrderRes = await runResilientFirestoreWrite(
      () => updateDoc(doc(db, 'resources', resId), { order: orderNum }),
      OperationType.UPDATE,
      `resources/${resId}`,
      9000
    );
    if (!resOrderRes.synced) {
      queuePendingCatalogDoc('resources', resId, { id: resId, order: orderNum }, true);
      if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
    }
    await bumpCatalogVersion(undefined, { version });
  };

  const handleReorderResource = (resId: string, newOrder: number) => {
    const orderNum = Number(newOrder);
    const targetRes = resources.find((r) => r.id === resId);
    requestUnifiedSaveConfirmation({
      title: 'حفظ تعديل ترتيب المصدر',
      actionSummary: `تغيير ترتيب المصدر «${targetRes?.title || 'المصدر'}» إلى #${orderNum}`,
      details: [
        { label: 'المصدر', value: targetRes?.title || resId },
        { label: 'الترتيب الجديد', value: `#${orderNum}` },
      ],
      onConfirm: () => executeReorderResource(resId, orderNum),
    });
  };

  const handleDeleteResource = (resId: string, resTitle?: string) => {
    const res = resources.find((r) => r.id === resId);
    setDeleteTarget({
      type: 'resource',
      id: resId,
      title: resTitle || res?.title || 'هذا المصدر',
      subtitle: 'سيتم حذف هذا المصدر وجميع العناصر التعليمية (الفيديوهات والاختبارات والملفات) المرتبطة به نهائياً.',
    });
  };

  // 10B. Move / Copy Content Item Between Resources ("نقل إلى" & "نسخ إلى")
  const sanitizeForFirestoreDeep = <T,>(input: T): T => {
    if (Array.isArray(input)) {
      return input.map((entry) =>
        entry === undefined ? null : sanitizeForFirestoreDeep(entry)
      ) as unknown as T;
    }
    if (input && typeof input === 'object' && Object.getPrototypeOf(input) === Object.prototype) {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(input as Record<string, any>)) {
        if (v !== undefined && !(typeof v === 'number' && !Number.isFinite(v))) {
          out[k] = sanitizeForFirestoreDeep(v);
        }
      }
      return out as T;
    }
    return input;
  };

  const sanitizeContentPayloadForFirestore = (docItem: ContentItem): Record<string, any> =>
    sanitizeForFirestoreDeep(docItem as Record<string, any>);

  const handleOpenTransferModal = (item: ContentItem, mode: 'move' | 'copy') => {
    const sourceRes = resources.find((r) => r.id === item.resourceId);
    const sameSecOthers = resources
      .filter((r) => r.sectionId === sourceRes?.sectionId && r.id !== item.resourceId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    const allOthers = resources
      .filter((r) => r.id !== item.resourceId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    const defaultTargetId =
      sameSecOthers[0]?.id ||
      allOthers[0]?.id ||
      (mode === 'copy' ? item.resourceId : '');
    setTransferTargetResourceId(defaultTargetId);
    setTransferIncludeAttachments(true);
    setTransferQuickResTitle('');
    setTransferModalState({ item, mode });
  };

  const executeCreateTransferQuickResource = async () => {
    const title = transferQuickResTitle.trim();
    if (!title || isCreatingTransferQuickRes) return;
    const sourceRes = transferModalState
      ? resources.find((r) => r.id === transferModalState.item.resourceId)
      : null;
    const targetSecId = sourceRes?.sectionId || effectiveSectionId || sections[0]?.id || '';
    if (!targetSecId) return;
    setIsCreatingTransferQuickRes(true);
    try {
      const targetSec = sections.find((s) => s.id === targetSecId);
      const newRef = doc(collection(db, 'resources'));
      const secResources = resources.filter((r) => r.sectionId === targetSecId);
      const nowIso = new Date().toISOString();
      const newRes: ResourceItem = sanitizeForFirestoreDeep({
        id: newRef.id,
        courseId: targetSec?.courseId || sourceRes?.courseId || selectedCourseId || courses[0]?.id || 'course_default_1',
        sectionId: targetSecId,
        title,
        description: '',
        order: secResources.length + 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      const version = Date.now();
      const mergedCatalog = mergeUpsertCatalog({ resources: [newRes] }, { version });
      setResources(mergedCatalog.resources);
      setTransferTargetResourceId(newRes.id);
      setTransferQuickResTitle('');
      notifySave(`تم إنشاء المصدر "${title}" وتحديده كوجهة للعملية 📚`);
      const resCreateRes = await runResilientFirestoreWrite(
        () => setDoc(newRef, newRes, { merge: true }),
        OperationType.CREATE,
        `resources/${newRef.id}`,
        9000
      );
      if (!resCreateRes.synced) {
        queuePendingCatalogDoc('resources', newRef.id, newRes, false);
        if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
      }
      await bumpCatalogVersion(undefined, { version });
    } finally {
      setIsCreatingTransferQuickRes(false);
    }
  };

  const handleCreateTransferQuickResource = () => {
    const title = transferQuickResTitle.trim();
    if (!title || isCreatingTransferQuickRes) return;
    const sourceRes = transferModalState
      ? resources.find((r) => r.id === transferModalState.item.resourceId)
      : null;
    const targetSecId = sourceRes?.sectionId || effectiveSectionId || sections[0]?.id || '';
    if (!targetSecId) return;
    const targetSec = sections.find((s) => s.id === targetSecId);
    requestUnifiedSaveConfirmation({
      title: 'حفظ وإنشاء مصدر سريع جديد',
      actionSummary: `إضافة المصدر «${title}» داخل قسم «${targetSec?.title || 'القسم'}»`,
      details: [
        { label: 'اسم المصدر', value: title },
        { label: 'القسم', value: targetSec?.title || 'القسم المحدد' },
      ],
      onConfirm: executeCreateTransferQuickResource,
    });
  };

  const executeTransferItemConfirmed = async () => {
    if (!transferModalState || isExecutingTransfer) return;
    const { item, mode } = transferModalState;
    const targetRes = resources.find((r) => r.id === transferTargetResourceId);
    if (!targetRes) {
      notifySave('يرجى اختيار المصدر المستهدف أولاً');
      return;
    }
    if (mode === 'move' && targetRes.id === item.resourceId) {
      notifySave('العنصر موجود بالفعل في هذا المصدر؛ يرجى اختيار مصدر آخر للنقل');
      return;
    }

    setIsExecutingTransfer(true);
    try {
      const nowIso = new Date().toISOString();
      const catalogVersion = Date.now();
      const docsToUpsert: ContentItem[] = [];

      const attachedExams: ContentItem[] =
        item.type === 'video' && transferIncludeAttachments
          ? Array.from(new Set(item.linkedExamIds || []))
              .map((eid) => items.find((it) => it.id === eid && it.type === 'exam'))
              .filter((x): x is ContentItem => Boolean(x))
          : [];
      const attachedFiles: ContentItem[] =
        item.type === 'video' && transferIncludeAttachments
          ? Array.from(new Set(item.linkedFileIds || []))
              .map((fid) => items.find((it) => it.id === fid && it.type === 'file'))
              .filter((x): x is ContentItem => Boolean(x))
          : [];

      const makeCloneId = (prefix: string) =>
        `${prefix}_c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      const normalizeTransferredExam = (ex: ContentItem): ContentItem =>
        ex.type === 'exam' && Array.isArray(ex.questions)
          ? { ...ex, questions: normalizeExamQuestionsList(ex.questions) }
          : ex;

      if (mode === 'move') {
        const movedExamIdSet = new Set(attachedExams.map((e) => e.id));
        const movedFileIdSet = new Set(attachedFiles.map((f) => f.id));

        const movedMainItem: ContentItem = normalizeTransferredExam({
          ...item,
          resourceId: targetRes.id,
          updatedAt: nowIso,
          ...(item.type === 'video' && !transferIncludeAttachments
            ? { linkedExamIds: [], linkedFileIds: [] }
            : {}),
        });
        docsToUpsert.push(movedMainItem);

        if (item.type === 'video' && transferIncludeAttachments) {
          attachedExams.forEach((ex) => {
            docsToUpsert.push(
              normalizeTransferredExam({
                ...ex,
                resourceId: targetRes.id,
                updatedAt: nowIso,
              })
            );
          });
          attachedFiles.forEach((fl) => {
            docsToUpsert.push({
              ...fl,
              resourceId: targetRes.id,
              updatedAt: nowIso,
            });
          });
          // Clean up references from other videos remaining in the old source resource
          items.forEach((other) => {
            if (other.id === item.id || other.type !== 'video' || other.resourceId !== item.resourceId) return;
            const hasMovedExam = (other.linkedExamIds || []).some((id) => movedExamIdSet.has(id));
            const hasMovedFile = (other.linkedFileIds || []).some((id) => movedFileIdSet.has(id));
            if (hasMovedExam || hasMovedFile) {
              docsToUpsert.push({
                ...other,
                linkedExamIds: (other.linkedExamIds || []).filter((id) => !movedExamIdSet.has(id)),
                linkedFileIds: (other.linkedFileIds || []).filter((id) => !movedFileIdSet.has(id)),
                updatedAt: nowIso,
              });
            }
          });
        } else if (item.type === 'exam' || item.type === 'file') {
          // Detach moved exam/file from any parent videos in the old source resource
          items.forEach((other) => {
            if (other.type !== 'video' || other.resourceId !== item.resourceId) return;
            const hasExam = item.type === 'exam' && (other.linkedExamIds || []).includes(item.id);
            const hasFile = item.type === 'file' && (other.linkedFileIds || []).includes(item.id);
            if (hasExam || hasFile) {
              docsToUpsert.push({
                ...other,
                linkedExamIds: hasExam
                  ? (other.linkedExamIds || []).filter((id) => id !== item.id)
                  : other.linkedExamIds,
                linkedFileIds: hasFile
                  ? (other.linkedFileIds || []).filter((id) => id !== item.id)
                  : other.linkedFileIds,
                updatedAt: nowIso,
              });
            }
          });
        }
      } else {
        // COPY MODE: Create brand new independent copies in targetRes without altering source items
        const sameResourceCopy = targetRes.id === item.resourceId;
        const clonedExamIds: string[] = [];
        const clonedFileIds: string[] = [];

        if (item.type === 'video' && transferIncludeAttachments) {
          attachedExams.forEach((ex) => {
            const newExId = makeCloneId('exam');
            clonedExamIds.push(newExId);
            docsToUpsert.push(
              normalizeTransferredExam({
                ...ex,
                id: newExId,
                resourceId: targetRes.id,
                title: sameResourceCopy ? `${ex.title} (نسخة)` : ex.title,
                createdAt: nowIso,
                updatedAt: nowIso,
              })
            );
          });
          attachedFiles.forEach((fl) => {
            const newFlId = makeCloneId('file');
            clonedFileIds.push(newFlId);
            docsToUpsert.push({
              ...fl,
              id: newFlId,
              resourceId: targetRes.id,
              title: sameResourceCopy ? `${fl.title} (نسخة)` : fl.title,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          });
        }

        const clonedMainId = makeCloneId(item.type);
        const copiedMainItem: ContentItem = normalizeTransferredExam({
          ...item,
          id: clonedMainId,
          resourceId: targetRes.id,
          title: sameResourceCopy ? `${item.title} (نسخة)` : item.title,
          createdAt: nowIso,
          updatedAt: nowIso,
          ...(item.type === 'video'
            ? {
                linkedExamIds: transferIncludeAttachments ? clonedExamIds : [],
                linkedFileIds: transferIncludeAttachments ? clonedFileIds : [],
              }
            : {}),
        });
        docsToUpsert.push(copiedMainItem);
      }

      // 1. Instant localStorage + UI update + server snapshot broadcast
      const mergedCatalog = mergeUpsertCatalog(
        { contentItems: docsToUpsert },
        { version: catalogVersion }
      );
      setItems(mergedCatalog.contentItems);
      setTransferModalState(null);

      const attachmentSummary =
        transferIncludeAttachments && (attachedExams.length > 0 || attachedFiles.length > 0)
          ? ` مع ملحقاته (${attachedExams.length} اختبار، ${attachedFiles.length} ملف)`
          : ' (بدون ملحقات)';

      notifySave(
        mode === 'move'
          ? `تم نقل "${item.title}"${attachmentSummary} إلى "${targetRes.title}" بنجاح ✓`
          : `تم نسخ "${item.title}"${attachmentSummary} إلى "${targetRes.title}" بنجاح ✓`
      );

      // 2. Single batched Firestore write + version bump ("نوفر نوفر نوفر")
      const batchRes = await runResilientFirestoreWrite(
        async () => {
          const batch = writeBatch(db);
          docsToUpsert.forEach((docItem) => {
            batch.set(
              doc(db, 'content_items', docItem.id),
              sanitizeContentPayloadForFirestore(docItem),
              { merge: true }
            );
          });
          await batch.commit();
        },
        OperationType.WRITE,
        `content_items/transfer_${item.id}`,
        10000
      );

      if (!batchRes.synced) {
        docsToUpsert.forEach((docItem) => {
          queuePendingCatalogDoc(
            'content_items',
            docItem.id,
            sanitizeContentPayloadForFirestore(docItem),
            true
          );
        });
        if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
      }
      await bumpCatalogVersion(undefined, { version: catalogVersion });
    } catch (err) {
      console.error('Error transferring item:', err);
      notifySave('حدث خطأ أثناء تنفيذ العملية، يرجى المحاولة مرة أخرى');
    } finally {
      setIsExecutingTransfer(false);
    }
  };

  const handleExecuteTransferItem = () => {
    if (!transferModalState || isExecutingTransfer) return;
    const { item, mode } = transferModalState;
    const targetRes = resources.find((r) => r.id === transferTargetResourceId);
    if (!targetRes) {
      notifySave('يرجى اختيار المصدر المستهدف أولاً');
      return;
    }
    if (mode === 'move' && targetRes.id === item.resourceId) {
      notifySave('العنصر موجود بالفعل في هذا المصدر؛ يرجى اختيار مصدر آخر للنقل');
      return;
    }
    const sourceRes = resources.find((r) => r.id === item.resourceId);
    const isMove = mode === 'move';
    requestUnifiedSaveConfirmation({
      title: isMove ? 'حفظ ونقل المحتوى' : 'حفظ ونسخ المحتوى',
      actionSummary: isMove
        ? `نقل «${item.title}» إلى المصدر «${targetRes.title}»`
        : `نسخ «${item.title}» إلى المصدر «${targetRes.title}»`,
      details: [
        { label: 'العنصر', value: item.title },
        { label: 'من المصدر', value: sourceRes?.title || 'المصدر الحالي' },
        { label: 'إلى المصدر', value: targetRes.title },
        { label: 'الملحقات', value: transferIncludeAttachments ? 'بالملحقات المربوطة ✓' : 'بدون ملحقات' },
      ],
      onConfirm: executeTransferItemConfirmed,
    });
  };

  // 11. Content Item CRUD & Direct File Upload (Video, PDF, Exam files - Dev + Vercel Firestore chunked streaming)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setItemFileName(file.name);
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    setItemFileSize(`${sizeMb} MB`);

    setIsUploadingServerFile(true);
    setServerUploadProgress(0);

    try {
      const res = await uploadMediaFileToPlatform(file, (pct) => {
        setServerUploadProgress(pct);
      });

      if (pinnedTitleRef.current) {
        setItemTitle((prev) => prev || pinnedTitleRef.current || itemTitleRef.current);
      }

      if (res.success && res.url) {
        setItemUrl(res.url);
        setItemBackupUrl(res.backupUrl || '');
        if (res.inlineDataUrl) {
          setItemFileData(res.inlineDataUrl);
        }
        setItemFileName(res.fileName || file.name);
        setItemFileSize(res.fileSize || `${sizeMb} MB`);
        notifySave(
          res.savedInFirebase
            ? `تم رفع ومعالجة ${itemType === 'video' ? 'الفيديو' : 'الملف'} (${file.name}) وحفظه في السحابة بنجاح ✓⚡`
            : `تم رفع ومعالجة ${itemType === 'video' ? 'الفيديو' : 'المستند'} (${file.name}) وحفظه بنجاح ⚡`
        );
        return;
      }

      notifySave(
        res.error || `تعذر رفع الملف (${file.name}) على الخادم. يرجى المحاولة مرة أخرى أو وضع رابط مباشر.`
      );
    } catch {
      notifySave(`حدث خطأ أثناء رفع (${file.name}). يرجى المحاولة مرة أخرى.`);
    } finally {
      setIsUploadingServerFile(false);
    }
  };

  // Dedicated Exam File Upload & Parser (JSON, CSV, Excel/Text)
  const handleExamFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setItemFileName(file.name);
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    setItemFileSize(`${sizeMb} MB`);

    try {
      const fileText = await file.text();
      let importedQuestions: ExamQuestion[] = [];

      // 1. Try parsing as JSON
      const isJson = file.name.endsWith('.json') || file.type.includes('json') || fileText.trim().startsWith('[') || fileText.trim().startsWith('{');
      if (isJson) {
        try {
          const parsed = JSON.parse(fileText);
          const rawList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : []);
          if (parsed.title && !itemTitleRef.current.trim() && !pinnedTitleRef.current.trim()) {
            updateItemTitle(parsed.title, false);
          }
          if (rawList.length > 0) {
            importedQuestions = rawList.map((item: any, idx: number) => {
              const qText = item.questionText || item.question || item.text || item.title || `سؤال ${idx + 1}`;
              const rawOpts = item.options || item.choices || item.answers || [];
              const opts = Array.isArray(rawOpts) && rawOpts.length > 0
                ? rawOpts.map((o: any, oIdx: number) => String(o || `الخيار ${oIdx + 1}`).trim())
                : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];
              let correctIdx = 0;
              if (typeof item.correctOptionIndex === 'number') {
                correctIdx = item.correctOptionIndex;
              } else if (typeof item.correctAnswer === 'number') {
                correctIdx = item.correctAnswer;
              } else if (typeof item.answer === 'number') {
                correctIdx = item.answer;
              } else if (typeof item.correctAnswer === 'string') {
                const foundIdx = opts.findIndex((o: string) => o.trim() === item.correctAnswer.trim());
                if (foundIdx >= 0) correctIdx = foundIdx;
              }

              return {
                id: item.id || `q_${Date.now()}_${idx}`,
                questionText: qText,
                imageUrl: extractQuestionImageUrl(item),
                options: opts.length >= 4 ? opts.slice(0, 4) : [...opts, ...['أ', 'ب', 'ج', 'د'].slice(opts.length)],
                correctOptionIndex: correctIdx,
                explanation: item.explanation || item.notes || '',
              };
            });
          }
        } catch (jsonErr) {
          console.warn('Could not parse as standard JSON:', jsonErr);
        }
      }

      // 2. If not JSON or JSON was empty, try parsing as CSV / Delimited lines
      if (importedQuestions.length === 0) {
        const lines = fileText.split(/\r?\n/).filter((l) => l.trim().length > 0);
        lines.forEach((line, idx) => {
          const parts = line.split(/[,\t;|]/).map((p) => p.trim());
          if (parts.length >= 3) {
            const qText = parts[0];
            const opts = parts.slice(1, 5);
            while (opts.length < 4) {
              opts.push(`الخيار ${opts.length + 1}`);
            }
            const correctNum = parts[5] ? parseInt(parts[5], 10) : 0;
            const explanation = parts[6] || '';
            const csvImageUrl = parts[7] ? extractQuestionImageUrl(parts[7]) : '';
            importedQuestions.push({
              id: `q_csv_${Date.now()}_${idx}`,
              questionText: qText,
              imageUrl: csvImageUrl,
              options: opts,
              correctOptionIndex: isNaN(correctNum) ? 0 : Math.max(0, Math.min(3, correctNum)),
              explanation,
            });
          }
        });
      }

      if (importedQuestions.length > 0) {
        setExamQuestionsSynced(importedQuestions);
        if (!itemTitle.trim() && !pinnedTitleRef.current.trim()) {
          updateItemTitle(file.name.replace(/\.[^/.]+$/, ''));
        } else if (pinnedTitleRef.current.trim() && !itemTitle.trim()) {
          setItemTitle(pinnedTitleRef.current.trim());
        }
        notifySave(`تم استيراد ${importedQuestions.length} سؤال من ملف الاختبار (${file.name}) بنجاح ✓`);
      } else {
        notifySave(`تم قراءة ملف الاختبار (${file.name}). تأكد من احتواء الملف على أسئلة وخيارات.`);
      }
    } catch (readErr) {
      console.error('Error reading exam file:', readErr);
      notifySave('حدث خطأ أثناء قراءة ملف الاختبار');
    }
  };

  const handleQuestionImageUpload = async (qIdx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    // 1. Permanently protect current title so it NEVER gets deleted
    const currentTitle = itemTitle.trim() || pinnedTitleRef.current.trim();
    if (currentTitle) {
      pinnedTitleRef.current = currentTitle;
      setItemTitle(currentTitle);
      try {
        localStorage.setItem('admin_draft_item_title', currentTitle);
      } catch {}
    }

    const clearUploading = () => {
      setUploadingQuestionImages((prev) => {
        const next = { ...prev };
        delete next[qIdx];
        return next;
      });
    };

    setUploadingQuestionImages((prev) => ({ ...prev, [qIdx]: true }));

    // 2. Direct local high-efficiency canvas compression with white background (prevents transparent PNG blackouts)
    try {
      const rawData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
        reader.readAsDataURL(file);
      });

      const compressedUri = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            let width = img.naturalWidth || img.width || 800;
            let height = img.naturalHeight || img.height || 600;
            const maxDim = 1100;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            canvas.width = Math.max(1, width);
            canvas.height = Math.max(1, height);
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('تعذر معالجة الصورة في المتصفح'));
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            let out = canvas.toDataURL('image/jpeg', 0.8);
            if (out.length > 260_000) {
              out = canvas.toDataURL('image/jpeg', 0.68);
            }
            resolve(out);
          } catch (canvasErr) {
            reject(canvasErr);
          }
        };
        img.onerror = () => reject(new Error('صيغة الصورة غير مدعومة أو الملف تالف'));
        img.src = rawData;
      });

      setExamQuestionsSynced((prev) => {
        const next = [...prev];
        if (next[qIdx]) {
          next[qIdx] = { ...next[qIdx], imageUrl: compressedUri };
        }
        return next;
      });
      if (currentTitle) {
        setItemTitle(currentTitle);
        pinnedTitleRef.current = currentTitle;
      }
      notifySave(`تم تجهيز صورة السؤال ${qIdx + 1} بنجاح ✓ اضغط «حفظ الآن» لتثبيتها في السحابة.`);
    } catch (uploadErr: any) {
      console.error('Question image upload error:', uploadErr);
      notifySave(uploadErr?.message || 'تعذر قراءة أو ضغط صورة السؤال، جرب صورة بصيغة JPG أو PNG.', {
        variant: 'error',
      });
    } finally {
      clearUploading();
    }
  };

  // Request to Save: opens unified confirmation modal
  const handleRequestSaveItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isUploadingAnyQuestionImage) {
      notifySave('انتظر لحظة حتى يكتمل تجهيز وضغط صورة السؤال قبل الحفظ...');
      return;
    }
    const resolvedTitle = (
      itemTitle.trim() ||
      itemTitleRef.current.trim() ||
      pinnedTitleRef.current.trim() ||
      (editingItem ? editingItem.title : '') ||
      (!editingItem && typeof window !== 'undefined' ? (localStorage.getItem('admin_draft_item_title') || '') : '')
    ).trim();

    if (!resolvedTitle) {
      notifySave('يرجى كتابة عنوان العنصر أولاً');
      return;
    }

    const typeLabel =
      itemType === 'video' ? 'فيديو تعليمي 🎥' : itemType === 'exam' ? 'اختبار تفاعلي 📝' : 'ملف / مستند 📁';
    requestUnifiedSaveConfirmation({
      title: editingItem ? 'حفظ تعديلات المحتوى' : 'حفظ ونشر محتوى جديد',
      actionSummary: editingItem
        ? `تحديث وحفظ ${typeLabel} «${resolvedTitle}»`
        : `إضافة وحفظ ${typeLabel} «${resolvedTitle}»`,
      details: [
        { label: 'العنوان', value: resolvedTitle },
        { label: 'النوع', value: typeLabel },
        ...(itemUrl || itemFileName ? [{ label: 'الرابط / الملف', value: itemFileName || itemUrl }] : []),
      ],
      onConfirm: executeSaveContentItem,
    });
  };

  const handleSaveContentItem = handleRequestSaveItem;

  // Execute Save: persists to Firestore and updates all state cumulatively (never replaces sibling items)
  const executeSaveContentItem = async () => {
    const wasEditingItem = editingItem;
    const cachedSnapBeforeSave = getCachedCatalogSnapshot();
    const knownResources = resources.length >= cachedSnapBeforeSave.resources.length ? resources : cachedSnapBeforeSave.resources;
    const knownSections = sections.length >= cachedSnapBeforeSave.sections.length ? sections : cachedSnapBeforeSave.sections;
    const knownItems = cachedSnapBeforeSave.contentItems.length > items.length ? cachedSnapBeforeSave.contentItems : items;

    let createdAutoResource: ResourceItem | null = null;
    let targetResId = modalResourceId || (wasEditingItem ? wasEditingItem.resourceId : '') || selectedResourceId || effectiveResourceId;
    if (!targetResId) {
      const secId = modalSectionId || selectedSectionId || effectiveSectionId;
      if (secId) {
        const existingRes = knownResources.find((r) => r.sectionId === secId);
        if (existingRes) {
          targetResId = existingRes.id;
        } else {
          const secObj = knownSections.find((s) => s.id === secId);
          const newResRef = doc(collection(db, 'resources'));
          const nowResIso = new Date().toISOString();
          createdAutoResource = sanitizeForFirestoreDeep({
            id: newResRef.id,
            courseId: secObj?.courseId || selectedCourseId || courses[0]?.id || 'course_default_1',
            sectionId: secId,
            title: `المحتوى العام (${secObj?.title || 'قسم جديد'})`,
            description: 'تم إنشاؤه تلقائياً لتضمين المحتوى المنفصل لهذا الكورس',
            order: 1,
            createdAt: nowResIso,
            updatedAt: nowResIso,
          });
          mergeUpsertCatalog({ resources: [createdAutoResource] }, { version: Date.now(), syncServer: false });
          const autoResWriteRes = await runResilientFirestoreWrite(
            () => setDoc(newResRef, createdAutoResource!, { merge: true }),
            OperationType.CREATE,
            `resources/${newResRef.id}`,
            9000
          );
          if (!autoResWriteRes.synced) {
            queuePendingCatalogDoc('resources', newResRef.id, createdAutoResource, false);
          }
          targetResId = newResRef.id;
          setSelectedResourceId(targetResId);
        }
      }
    }

    const resolvedTitle = (
      itemTitle.trim() ||
      itemTitleRef.current.trim() ||
      pinnedTitleRef.current.trim() ||
      (wasEditingItem ? wasEditingItem.title : '') ||
      (!wasEditingItem && typeof window !== 'undefined' ? (localStorage.getItem('admin_draft_item_title') || '') : '')
    ).trim();

    if (!resolvedTitle || !targetResId) {
      notifySave('يرجى كتابة عنوان العنصر وتحديد المصدر');
      return;
    }

    setIsSavingItem(true);
    try {
      const nowIso = new Date().toISOString();
      const existingItemIdSet = new Set(knownItems.map((it) => it.id));
      let targetId = wasEditingItem ? wasEditingItem.id : doc(collection(db, 'content_items')).id;
      if (!wasEditingItem && existingItemIdSet.has(targetId)) {
        targetId = `${targetId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      }

      // Fast single-write metadata-only path for existing files/videos/exams (e.g., renaming title/description/duration)
      // Avoids heavy re-uploads, /api/mirror-video hangs, or re-writing large exam question arrays or fileData blobs
      const isEditingSameTypeAndRes = Boolean(
        wasEditingItem &&
          wasEditingItem.type === itemType &&
          wasEditingItem.resourceId === targetResId &&
          !attachToVideoId
      );
      const isExplicitUrlEdit = Boolean(
        wasEditingItem && itemUrl.trim() !== (wasEditingItem.url || '').trim()
      );
      const isFileDataChanged = Boolean(
        wasEditingItem && itemFileData && itemFileData !== (wasEditingItem.fileData || '')
      );
      const areListsEqual = (a?: string[], b?: string[]): boolean => {
        const arrA = Array.isArray(a) ? a : [];
        const arrB = Array.isArray(b) ? b : [];
        if (arrA.length !== arrB.length) return false;
        return arrA.every((v, idx) => v === arrB[idx]);
      };
      const areExamQuestionsEqual = (a?: ExamQuestion[], b?: ExamQuestion[]): boolean => {
        const arrA = normalizeExamQuestionsList(Array.isArray(a) ? a : []);
        const arrB = normalizeExamQuestionsList(Array.isArray(b) ? b : []);
        if (arrA.length !== arrB.length) return false;
        for (let i = 0; i < arrA.length; i++) {
          const qa = arrA[i];
          const qb = arrB[i];
          if (!qa || !qb) return false;
          if (
            (qa.id || '') !== (qb.id || '') ||
            (qa.questionText || '') !== (qb.questionText || '') ||
            (qa.imageUrl || '') !== (qb.imageUrl || '') ||
            Number(qa.correctOptionIndex ?? 0) !== Number(qb.correctOptionIndex ?? 0) ||
            (qa.explanation || '') !== (qb.explanation || '')
          ) {
            return false;
          }
          const optsA = Array.isArray(qa.options) ? qa.options : [];
          const optsB = Array.isArray(qb.options) ? qb.options : [];
          if (optsA.length !== optsB.length) return false;
          for (let j = 0; j < optsA.length; j++) {
            if ((optsA[j] || '') !== (optsB[j] || '')) return false;
          }
        }
        return true;
      };

      const latestExamQuestions =
        itemType === 'exam' && examQuestionsRef.current && examQuestionsRef.current.length > 0
          ? examQuestionsRef.current
          : examQuestions;

      const isMetadataOnlyEdit = Boolean(
        isEditingSameTypeAndRes &&
          wasEditingItem &&
          !isExplicitUrlEdit &&
          !isFileDataChanged &&
          (itemType === 'file'
            ? true
            : itemType === 'video'
            ? itemBackupUrl.trim() === (wasEditingItem.backupUrl || '').trim()
            : Boolean(isExternalExam) === Boolean(wasEditingItem.isExternal) &&
              (Boolean(isExternalExam) ||
                areExamQuestionsEqual(latestExamQuestions, wasEditingItem.questions)))
      );

      if (isMetadataOnlyEdit && wasEditingItem) {
        const metadataPatch: Record<string, any> = {
          title: resolvedTitle,
          description: itemDesc.trim(),
          updatedAt: nowIso,
        };
        if (itemType === 'video') {
          metadataPatch.durationMinutes = Number(itemDurationMinutes) || wasEditingItem.durationMinutes || 15;
          metadataPatch.showAsEducationalVideo = Boolean(showAsEducationalVideo);
          if (!areListsEqual(linkedExamIds, wasEditingItem.linkedExamIds)) {
            metadataPatch.linkedExamIds = linkedExamIds;
          }
          if (!areListsEqual(linkedFileIds, wasEditingItem.linkedFileIds)) {
            metadataPatch.linkedFileIds = linkedFileIds;
          }
          if (itemFileName && itemFileName !== (wasEditingItem.fileName || '')) {
            metadataPatch.fileName = itemFileName;
          }
        } else if (itemType === 'file') {
          if (itemFileName && itemFileName !== (wasEditingItem.fileName || '')) {
            metadataPatch.fileName = itemFileName;
          }
          if (itemFileSize && itemFileSize !== (wasEditingItem.fileSize || '')) {
            metadataPatch.fileSize = itemFileSize;
          }
        } else if (itemType === 'exam' && !isExternalExam) {
          metadataPatch.durationMinutes = Number(examDurationMinutes) || wasEditingItem.durationMinutes || 15;
          metadataPatch.targetPercentage = Number(examTargetPercentage) || wasEditingItem.targetPercentage || 90;
        }

        const sanitizedPatch: any = sanitizeForFirestoreDeep(metadataPatch);
        const updatedLocalItem: ContentItem = {
          ...wasEditingItem,
          ...sanitizedPatch,
        };

        const catalogVersion = Date.now();
        const mergedCatalog = mergeUpsertCatalog(
          { contentItems: [updatedLocalItem] },
          { version: catalogVersion }
        );
        setItems(mergedCatalog.contentItems);
        setSelectedResourceId(targetResId);
        if (adminContentSubTab !== 'all' && adminContentSubTab !== itemType) {
          setAdminContentSubTab('all');
        }

        const savedType = itemType;
        setIsAddingItem(false);
        clearContentItemModalDraft();
        const typeAr = savedType === 'video' ? 'الفيديو التعليمي' : savedType === 'exam' ? 'الاختبار التفاعلي' : 'الملف والمستند';

        // Single lightweight Firestore updateDoc write (fallback to merge setDoc only if doc is missing)
        let writeRes = await runResilientFirestoreWrite(
          () => updateDoc(doc(db, 'content_items', targetId), sanitizedPatch),
          OperationType.UPDATE,
          `content_items/${targetId}`,
          10000
        );
        if (!writeRes.synced && (writeRes.error as any)?.code === 'not-found') {
          const fallbackPayload: any = sanitizeForFirestoreDeep({
            ...wasEditingItem,
            ...sanitizedPatch,
          });
          writeRes = await runResilientFirestoreWrite(
            () => setDoc(doc(db, 'content_items', targetId), fallbackPayload, { merge: true }),
            OperationType.WRITE,
            `content_items/${targetId}`,
            10000
          );
        }

        if (!writeRes.synced) {
          const formattedErr = formatFirestoreSyncError(writeRes);
          console.error('[ContentMetadataSaveFailed]', {
            targetId,
            title: resolvedTitle,
            type: savedType,
            code: formattedErr.code,
            rawMessage: formattedErr.rawMessage,
            userMessage: formattedErr.userMessage,
          });
          queuePendingCatalogDoc('content_items', targetId, sanitizedPatch, true);
          notifySave(
            `تم حفظ اسم ${typeAr} "${resolvedTitle}" محلياً ولم تكتمل المزامنة السحابية`,
            {
              subtitle: `${formattedErr.userMessage}${formattedErr.code ? ` (الرمز: ${formattedErr.code})` : ''} — تم الاحتفاظ بالتعديل محلياً.`,
              variant: formattedErr.isHardError ? 'error' : 'warning',
              actionLabel: 'إعادة محاولة المزامنة',
              onAction: () => {
                void handleRetryCloudSync(targetId);
              },
              durationMs: 12000,
            }
          );
        } else {
          notifySave(
            `تم تحديث وحفظ ${typeAr} "${resolvedTitle}" بنجاح ✓`,
            {
              subtitle: 'تم تحديث الاسم في قاعدة البيانات وجميع الشاشات والكويزات فوراً.',
              variant: 'success',
              durationMs: 5500,
            }
          );
        }
        await bumpCatalogVersion(undefined, { version: catalogVersion });
        return;
      }

      const basePayload: any = {
        id: targetId,
        resourceId: targetResId,
        type: itemType,
        title: resolvedTitle,
        description: itemDesc.trim(),
        createdAt: wasEditingItem ? (wasEditingItem.createdAt || nowIso) : nowIso,
        updatedAt: nowIso,
      };

      if (itemType === 'video') {
        const rawInputUrl = itemUrl.trim();
        let finalUrl = resolveVideoUrl(
          rawInputUrl || itemFileData || (wasEditingItem ? wasEditingItem.url : '') || ''
        );
        if (finalUrl.startsWith('blob:')) {
          finalUrl = wasEditingItem?.url ? resolveVideoUrl(wasEditingItem.url) : '';
        }
        if (finalUrl.startsWith('data:') && finalUrl.length > 750000) {
          finalUrl = wasEditingItem?.url ? resolveVideoUrl(wasEditingItem.url) : '';
        }
        if (!finalUrl) {
          notifySave('يرجى إدخال رابط الفيديو المباشر أو انتظار اكتمال رفع الفيديو قبل الحفظ');
          setIsSavingItem(false);
          return;
        }

        const isThirdPartyEmbed =
          /(?:youtu\.be\/|youtube\.com\/|drive\.google\.com\/|vimeo\.com\/)/i.test(finalUrl);

        // Preserve full original external URL and mirror +faststart only when applicable (strict 1800ms timeout)
        if (finalUrl.startsWith('http://') || finalUrl.startsWith('https://')) {
          basePayload.backupUrl = finalUrl;
          if (!isThirdPartyEmbed && (!wasEditingItem || isExplicitUrlEdit)) {
            try {
              const controller = new AbortController();
              const timer = window.setTimeout(() => controller.abort(), 1800);
              const mirrorResp = await fetch('/api/mirror-video', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: finalUrl }),
                signal: controller.signal,
              }).finally(() => window.clearTimeout(timer));
              const contentType = mirrorResp.headers.get('content-type') || '';
              if (mirrorResp.ok && contentType.includes('application/json')) {
                const mirrorData = await mirrorResp.json();
                if (mirrorData?.success && mirrorData.savedInFirebase && mirrorData.playUrl) {
                  basePayload.backupUrl = finalUrl;
                  finalUrl = mirrorData.playUrl;
                }
              }
            } catch {}
          }
        } else if (itemBackupUrl && !isExplicitUrlEdit) {
          basePayload.backupUrl = resolveVideoUrl(itemBackupUrl);
        } else if (wasEditingItem?.backupUrl && !isExplicitUrlEdit) {
          basePayload.backupUrl = resolveVideoUrl(wasEditingItem.backupUrl);
        } else {
          basePayload.backupUrl = '';
        }

        basePayload.url = finalUrl;
        if (isExplicitUrlEdit || !wasEditingItem) {
          // Explicitly overwrite legacy video fields only when setting/changing the URL so { merge: true } NEVER revives old links
          basePayload.videoUrl = '';
          basePayload.mediaId = '';
          basePayload.fileId = '';
        }
        const candidateFileData =
          itemFileData || (!isExplicitUrlEdit && wasEditingItem ? wasEditingItem.fileData || '' : '');
        if (
          candidateFileData &&
          !candidateFileData.startsWith('blob:') &&
          candidateFileData.length < 750000
        ) {
          basePayload.fileData = candidateFileData;
        } else if (isExplicitUrlEdit || !wasEditingItem) {
          basePayload.fileData = '';
        }
        basePayload.fileName = itemFileName || (wasEditingItem ? wasEditingItem.fileName : '') || 'video.mp4';
        basePayload.durationMinutes = Number(itemDurationMinutes) || wasEditingItem?.durationMinutes || 15;
        basePayload.showAsEducationalVideo = Boolean(showAsEducationalVideo);
        basePayload.linkedExamIds = linkedExamIds;
        basePayload.linkedFileIds = linkedFileIds;
      } else if (itemType === 'file') {
        let finalUrl: string = (itemUrl.trim() || itemFileData || (wasEditingItem ? wasEditingItem.url : '') || '') as string;
        if (finalUrl && finalUrl.startsWith('blob:')) {
          finalUrl = wasEditingItem?.url || '';
        }
        if (finalUrl && finalUrl.startsWith('data:') && finalUrl.length > 750000) {
          finalUrl = wasEditingItem?.url || '';
        }
        basePayload.url = finalUrl;
        const candidateFileData =
          itemFileData || (!isExplicitUrlEdit && wasEditingItem ? wasEditingItem.fileData || '' : '');
        if (
          candidateFileData &&
          !candidateFileData.startsWith('blob:') &&
          candidateFileData.length < 750000
        ) {
          basePayload.fileData = candidateFileData;
        } else if (isExplicitUrlEdit || !wasEditingItem) {
          basePayload.fileData = '';
        }
        basePayload.fileName = itemFileName || (wasEditingItem ? wasEditingItem.fileName : '') || 'document.pdf';
        basePayload.fileSize = itemFileSize || (wasEditingItem ? wasEditingItem.fileSize : '') || '1.5 MB';
      }
      let examSaveWarnings: {
        brokenCount: number;
        syncedToCloud: boolean;
        packErrorCode?: string;
        packErrorUserMessage?: string;
      } = {
        brokenCount: 0,
        syncedToCloud: true,
      };
      if (itemType === 'exam') {
        basePayload.isExternal = Boolean(isExternalExam);
        if (isExternalExam) {
          basePayload.url = itemUrl.trim();
        } else {
          const prepared = await prepareExamForCloudSave(basePayload as ContentItem, {
            rawQuestions: latestExamQuestions,
          });
          basePayload.questions = prepared.exam.questions;
          basePayload.durationMinutes = Number(examDurationMinutes) || 15;
          basePayload.targetPercentage = Number(examTargetPercentage) || 90;
          examSaveWarnings = {
            brokenCount: prepared.brokenQuestionNumbers.length,
            syncedToCloud: prepared.allPacksSynced,
            packErrorCode: prepared.packErrorCode,
            packErrorUserMessage: prepared.packErrorUserMessage,
          };
        }
      }

      let linkedVideoPatch: { id: string; linkedExamIds: string[]; linkedFileIds: string[]; updatedAt: string } | null = null;
      let linkedVideoWritePromise: Promise<{ synced: boolean }> | null = null;
      if (attachToVideoId && (itemType === 'exam' || itemType === 'file')) {
        const vid = knownItems.find((i) => i.id === attachToVideoId);
        if (vid) {
          const currentExamIds = vid.linkedExamIds || [];
          const currentFileIds = vid.linkedFileIds || [];
          const newExamIds = itemType === 'exam' && !currentExamIds.includes(targetId)
            ? [...currentExamIds, targetId]
            : currentExamIds;
          const newFileIds = itemType === 'file' && !currentFileIds.includes(targetId)
            ? [...currentFileIds, targetId]
            : currentFileIds;
          const patchUpdatedAt = new Date().toISOString();

          linkedVideoPatch = {
            id: attachToVideoId,
            linkedExamIds: newExamIds,
            linkedFileIds: newFileIds,
            updatedAt: patchUpdatedAt,
          };
          linkedVideoWritePromise = runResilientFirestoreWrite(
            () =>
              updateDoc(doc(db, 'content_items', attachToVideoId), {
                linkedExamIds: newExamIds,
                linkedFileIds: newFileIds,
                updatedAt: patchUpdatedAt,
              }),
            OperationType.UPDATE,
            `content_items/${attachToVideoId}`
          );
        }
      }

      // Sanitize all undefined fields deeply so Firestore never rejects the write
      const sanitizedPayload: any = sanitizeForFirestoreDeep(basePayload);

      // Basic schema & payload validation before hitting Firestore
      const missingFields: string[] = [];
      if (!sanitizedPayload.id) missingFields.push('id');
      if (!sanitizedPayload.resourceId) missingFields.push('resourceId');
      if (!sanitizedPayload.type) missingFields.push('type');
      if (!sanitizedPayload.title) missingFields.push('title');
      if (missingFields.length > 0) {
        console.error('[ExamUploadValidationError]', { missingFields, sanitizedPayload });
        notifySave('بيانات المحتوى غير مكتملة للحفظ', {
          subtitle: `الحقول المفقودة: ${missingFields.join('، ')}`,
          variant: 'error',
          durationMs: 8000,
        });
        setIsSavingItem(false);
        return;
      }
      if (itemType === 'exam' && !isExternalExam && !Array.isArray(sanitizedPayload.questions)) {
        sanitizedPayload.questions = [];
      }

      const payloadBytes = (() => {
        try {
          return new TextEncoder().encode(JSON.stringify(sanitizedPayload)).length;
        } catch {
          return 0;
        }
      })();
      const payloadKB = Math.round(payloadBytes / 1024);
      const isPayloadTooLarge = payloadBytes > 950_000;

      // 1. Immediately switch active selectedResourceId and section so user views all accumulated items right away
      setSelectedResourceId(targetResId);
      const effectiveResources = createdAutoResource ? [...knownResources, createdAutoResource] : knownResources;
      if (createdAutoResource) {
        setResources(effectiveResources);
      }
      const parentRes = effectiveResources.find((r) => r.id === targetResId);
      if (parentRes?.sectionId) {
        setSelectedSectionId(parentRes.sectionId);
        const parentSec = knownSections.find((s) => s.id === parentRes.sectionId);
        if (parentSec?.courseId) {
          setSelectedCourseId(parentSec.courseId);
        }
      }

      // 2. Merge newly added/edited item immediately with ALL existing unified catalog content (never drops previous items)
      const itemsToMerge: ContentItem[] = [sanitizedPayload as ContentItem];
      if (linkedVideoPatch) {
        const patch = linkedVideoPatch;
        const parentVid = knownItems.find((it) => it.id === patch.id);
        if (parentVid) {
          itemsToMerge.push({
            ...parentVid,
            linkedExamIds: patch.linkedExamIds,
            linkedFileIds: patch.linkedFileIds,
            updatedAt: patch.updatedAt,
          });
        }
      }
      const catalogVersion = Date.now();
      const mergedCatalog = mergeUpsertCatalog(
        {
          contentItems: itemsToMerge,
          ...(createdAutoResource ? { resources: [createdAutoResource] } : {}),
        },
        { version: catalogVersion }
      );
      setItems(mergedCatalog.contentItems);
      if (createdAutoResource) {
        setResources(mergedCatalog.resources);
      }
      if (adminContentSubTab !== 'all' && adminContentSubTab !== itemType) {
        setAdminContentSubTab('all');
      }

      // Immediately close modal & clear drafts so subsequent "+ إضافة" starts cleanly with a brand new ID
      const savedType = itemType;
      setIsAddingItem(false);
      clearContentItemModalDraft();
      const typeAr = savedType === 'video' ? 'الفيديو التعليمي' : savedType === 'exam' ? 'الاختبار التفاعلي' : 'الملف والمستند';

      // Guard against guaranteed Firestore 1 MiB rejection while keeping the full local copy safe
      if (isPayloadTooLarge) {
        const tooLargeReason = examSaveWarnings.packErrorUserMessage
          ? `فشل ضغط/تجميع صور الاختبار (${examSaveWarnings.packErrorUserMessage}) مما جعل حجمه ${payloadKB} KB وتجاوز حد قاعدة البيانات (1024 KB).`
          : `حجم بيانات الاختبار (${payloadKB} KB) تجاوز الحد الأقصى للمستند الواحد في Firestore (1024 KB).`;
        console.error('[ExamUploadPayloadTooLarge]', {
          targetId,
          title: resolvedTitle,
          type: savedType,
          payloadKB,
          questionCount: Array.isArray(sanitizedPayload.questions) ? sanitizedPayload.questions.length : 0,
          packErrorCode: examSaveWarnings.packErrorCode,
          packErrorUserMessage: examSaveWarnings.packErrorUserMessage,
        });
        queuePendingCatalogDoc('content_items', targetId, sanitizedPayload, true);
        notifySave(
          `تم حفظ ${typeAr} "${resolvedTitle}" محلياً وتعذر رفعه لتجاوز الحجم`,
          {
            subtitle: `${tooLargeReason} — النسخة المحلية محفوظة بأمان ولن تُحذف.`,
            variant: 'error',
            actionLabel: 'إعادة محاولة المزامنة',
            onAction: () => {
              void handleRetryCloudSync(targetId);
            },
            durationMs: 16000,
          }
        );
        await bumpCatalogVersion(undefined, { version: catalogVersion });
        return;
      }

      // 3. Persist to Firestore reliably (non-hanging; flushes any queued image packs together cleanly)
      const [itemWriteRes, linkedVideoWriteRes] = await Promise.all([
        runResilientFirestoreWrite(
          () => setDoc(doc(db, 'content_items', targetId), sanitizedPayload, { merge: true }),
          OperationType.WRITE,
          `content_items/${targetId}`,
          12000
        ),
        linkedVideoWritePromise ?? Promise.resolve(null),
      ]);
      if (!itemWriteRes.synced) {
        queuePendingCatalogDoc('content_items', targetId, sanitizedPayload, true);
      }
      if (linkedVideoPatch && !linkedVideoWriteRes?.synced) {
        queuePendingCatalogDoc(
          'content_items',
          linkedVideoPatch.id,
          {
            linkedExamIds: linkedVideoPatch.linkedExamIds,
            linkedFileIds: linkedVideoPatch.linkedFileIds,
            updatedAt: linkedVideoPatch.updatedAt,
          },
          true
        );
      }

      const initialFormattedErr = itemWriteRes.synced ? null : formatFirestoreSyncError(itemWriteRes);
      if (initialFormattedErr) {
        console.error('[ExamUploadSyncError]', {
          targetId,
          title: resolvedTitle,
          type: savedType,
          payloadKB,
          errorCode: initialFormattedErr.code,
          rawMessage: initialFormattedErr.rawMessage,
          userMessage: initialFormattedErr.userMessage,
          isHardError: initialFormattedErr.isHardError,
          packErrorCode: examSaveWarnings.packErrorCode,
          packErrorUserMessage: examSaveWarnings.packErrorUserMessage,
        });
      }

      // 4. Bounded 1-shot automatic retry when transient error or unsynced image packs occurred
      let finalItemSynced = itemWriteRes.synced;
      let finalPacksSynced = examSaveWarnings.syncedToCloud;
      let finalErrReason = initialFormattedErr?.userMessage || '';
      let finalErrCode = initialFormattedErr?.code || '';
      let finalIsHardError = Boolean(initialFormattedErr?.isHardError);

      if (
        (!itemWriteRes.synced && !finalIsHardError) ||
        (savedType === 'exam' && !examSaveWarnings.syncedToCloud) ||
        (linkedVideoPatch && !linkedVideoWriteRes?.synced)
      ) {
        if (!isQuotaExceededActive()) {
          await prepareFirestoreRetryProbe();
        }
        if (savedType === 'exam' && Array.isArray(sanitizedPayload.questions)) {
          const retryPackRes = await ensureExamImagePacksCommitted(sanitizedPayload.questions);
          finalPacksSynced = retryPackRes.allSynced;
          if (!retryPackRes.allSynced && retryPackRes.lastErrorUserMessage) {
            examSaveWarnings.packErrorCode = retryPackRes.lastErrorCode;
            examSaveWarnings.packErrorUserMessage = retryPackRes.lastErrorUserMessage;
          }
        }
        const autoFlushRes = await flushPendingFirestoreSync({ forceRetry: true });
        const itemStillPending = getPendingCatalogDocIds('content_items').includes(targetId);
        finalItemSynced = !itemStillPending;

        if (!finalItemSynced) {
          const matchingErr =
            autoFlushRes.errors.find((e) => e.docId === targetId) || autoFlushRes.errors[0];
          if (matchingErr) {
            finalErrReason = matchingErr.userMessage || finalErrReason;
            finalErrCode = matchingErr.code || finalErrCode;
            finalIsHardError =
              matchingErr.code === 'doc-too-large' ||
              matchingErr.code === 'permission-denied' ||
              matchingErr.code === 'invalid-argument';
          }
          console.error('[ExamUploadAutoRetryFailed]', {
            targetId,
            title: resolvedTitle,
            payloadKB,
            finalErrCode,
            finalErrReason,
            autoFlushRes,
            packErrorCode: examSaveWarnings.packErrorCode,
            packErrorUserMessage: examSaveWarnings.packErrorUserMessage,
          });
        }
      }

      if (!finalItemSynced) {
        const displayReason =
          finalErrReason ||
          'تعذر تأكيد الحفظ في السحابة في الوقت الحالي.';
        const codeSuffix = finalErrCode ? ` (الرمز: ${finalErrCode})` : '';
        notifySave(
          wasEditingItem
            ? `تم حفظ تعديل ${typeAr} "${resolvedTitle}" محلياً ولم تكتمل المزامنة`
            : `تم رفع ${typeAr} "${resolvedTitle}" محلياً ولم تكتمل المزامنة السحابية`,
          {
            subtitle: `${displayReason}${codeSuffix} — النسخة المحلية محفوظة بالكامل ولن تُحذف.`,
            variant: finalIsHardError ? 'error' : 'warning',
            actionLabel: 'إعادة محاولة المزامنة',
            onAction: () => {
              void handleRetryCloudSync(targetId);
            },
            durationMs: 14000,
          }
        );
      } else if (!finalPacksSynced) {
        const packReason =
          examSaveWarnings.packErrorUserMessage ||
          'تم حفظ بيانات الاختبار في السحابة، لكن بعض حزم الصور لم تُرفع بعد.';
        const packCodeSuffix = examSaveWarnings.packErrorCode
          ? ` (الرمز: ${examSaveWarnings.packErrorCode})`
          : '';
        notifySave(
          `تم حفظ ${typeAr} "${resolvedTitle}" لكن لم تكتمل مزامنة الصور`,
          {
            subtitle: `${packReason}${packCodeSuffix} — النسخة المحلية محفوظة بأمان.`,
            variant: 'warning',
            actionLabel: 'إعادة محاولة المزامنة',
            onAction: () => {
              void handleRetryCloudSync(targetId);
            },
            durationMs: 14000,
          }
        );
      } else {
        const examWarnSub =
          examSaveWarnings.brokenCount > 0
            ? `تنبيه: ${examSaveWarnings.brokenCount} أسئلة تحتوي على رابط صورة قديم مفقود من الخادم؛ يرجى إعادة رفع صورها لضمان ظهورها.`
            : 'تم تثبيت العنصر في السحابة مع بقاء كافة العناصر السابقة، وأصبح متاحاً للطلاب فوراً.';
        notifySave(
          wasEditingItem
            ? `تم تحديث وحفظ ${typeAr} "${resolvedTitle}" بنجاح ✓`
            : `تمت إضافة وحفظ ${typeAr} "${resolvedTitle}" بنجاح ✓`,
          {
            subtitle: examWarnSub,
            variant: examSaveWarnings.brokenCount > 0 ? 'warning' : 'success',
            durationMs: 6500,
          }
        );
      }
      await bumpCatalogVersion(undefined, { version: catalogVersion });
    } catch (err: any) {
      const formatted = formatFirestoreSyncError(err);
      console.error('[ExamUploadUnexpectedError]', { err, formatted });
      notifySave('حدث خطأ أثناء حفظ المحتوى', {
        subtitle: `${formatted.userMessage}${formatted.code ? ` (الرمز: ${formatted.code})` : ''}`,
        variant: 'error',
        durationMs: 10000,
      });
    } finally {
      setIsSavingItem(false);
    }
  };

  // Quick Link handler functions
  const handleSelectQuickLinkVideo = (vidId: string) => {
    setQuickLinkVideoId(vidId);
    const vid = items.find((i) => i.id === vidId);
    if (vid) {
      setQuickLinkExamId(vid.linkedExamIds?.[0] || '');
      setQuickLinkFileId(vid.linkedFileIds?.[0] || '');
    } else {
      setQuickLinkExamId('');
      setQuickLinkFileId('');
    }
  };

  const executeSaveQuickLink = async () => {
    if (!quickLinkVideoId) {
      notifySave('يرجى اختيار اسم الفيديو أولاً');
      return;
    }
    setIsSavingQuickLink(true);
    try {
      const vid = items.find((i) => i.id === quickLinkVideoId);
      if (!vid) return;

      const updatedLinkedExams = quickLinkExamId ? [quickLinkExamId] : [];
      const updatedLinkedFiles = quickLinkFileId ? [quickLinkFileId] : [];

      const mergedVideo: ContentItem = {
        ...vid,
        linkedExamIds: updatedLinkedExams,
        linkedFileIds: updatedLinkedFiles,
      };
      const version = Date.now();
      const mergedCatalog = mergeUpsertCatalog({ contentItems: [mergedVideo] }, { version });
      setItems(mergedCatalog.contentItems);
      setIsQuickLinkModalOpen(false);
      notifySave(`تم ربط الاختبار والملف باسم الفيديو "${vid.title}" بنجاح!`);

      const qlRes = await runResilientFirestoreWrite(
        () =>
          updateDoc(doc(db, 'content_items', quickLinkVideoId), {
            linkedExamIds: updatedLinkedExams,
            linkedFileIds: updatedLinkedFiles,
            updatedAt: new Date().toISOString(),
          }),
        OperationType.UPDATE,
        `content_items/${quickLinkVideoId}`,
        9000
      );
      if (!qlRes.synced) {
        queuePendingCatalogDoc(
          'content_items',
          quickLinkVideoId,
          {
            linkedExamIds: updatedLinkedExams,
            linkedFileIds: updatedLinkedFiles,
            updatedAt: new Date().toISOString(),
          },
          true
        );
        if (!isQuotaExceededActive()) void flushPendingFirestoreSync();
      }
      await bumpCatalogVersion(undefined, { version });
    } catch (err) {
      console.error('Error saving quick link:', err);
      notifySave('حدث خطأ أثناء حفظ الربط');
    } finally {
      setIsSavingQuickLink(false);
    }
  };

  const handleSaveQuickLink = () => {
    if (!quickLinkVideoId) {
      notifySave('يرجى اختيار اسم الفيديو أولاً');
      return;
    }
    const vid = items.find((i) => i.id === quickLinkVideoId);
    const linkedExamTitle = quickLinkExamId
      ? items.find((i) => i.id === quickLinkExamId)?.title || quickLinkExamId
      : 'بدون اختبار';
    const linkedFileTitle = quickLinkFileId
      ? items.find((i) => i.id === quickLinkFileId)?.title || quickLinkFileId
      : 'بدون ملف';
    requestUnifiedSaveConfirmation({
      title: 'حفظ ربط الاختبار والملف بالفيديو',
      actionSummary: `تثبيت الربط على الفيديو «${vid?.title || 'الفيديو المحدد'}»`,
      details: [
        { label: 'الفيديو', value: vid?.title || quickLinkVideoId },
        { label: 'الاختبار المربوط', value: linkedExamTitle },
        { label: 'الملف المربوط', value: linkedFileTitle },
      ],
      onConfirm: executeSaveQuickLink,
    });
  };

  const handleOpenAddItem = (type: 'video' | 'exam' | 'file', targetResId?: string) => {
    clearContentItemModalDraft();
    setItemType(type);
    const chosenResId = targetResId || selectedResourceId || effectiveResourceId || '';
    setModalResourceId(chosenResId);
    const chosenRes = resources.find((r) => r.id === chosenResId);
    setModalSectionId(chosenRes?.sectionId || selectedSectionId || effectiveSectionId || '');
    setIsAddingItem(true);
  };

  const handleOpenEditItem = (it: ContentItem) => {
    try {
      localStorage.removeItem('admin_draft_item_title');
      localStorage.removeItem('admin_draft_item_desc');
      sessionStorage.removeItem('admin_active_item_title');
    } catch {}
    setEditingItem(it);
    userClearedTitleRef.current = false;
    itemTitleRef.current = it.title;
    pinnedTitleRef.current = it.title;
    setItemType(it.type);
    setModalResourceId(it.resourceId);
    const chosenRes = resources.find((r) => r.id === it.resourceId);
    setModalSectionId(chosenRes?.sectionId || selectedSectionId);
    setItemTitle(it.title);
    setItemDesc(it.description || '');
    setItemUrl(it.url || '');
    setItemBackupUrl(it.backupUrl || '');
    setItemFileData(it.fileData || '');
    setItemFileName(it.fileName || '');
    setItemFileSize(it.fileSize || '');
    setIsExternalExam(it.isExternal || false);
    setItemDurationMinutes(it.durationMinutes || 15);
    setShowAsEducationalVideo(Boolean(it.showAsEducationalVideo));
    setExamDurationMinutes(it.durationMinutes || 15);
    setExamTargetPercentage(it.targetPercentage || 90);
    setLinkedExamIds(it.linkedExamIds || []);
    setLinkedFileIds(it.linkedFileIds || []);
    if (it.type === 'exam') {
      const parentVid = items.find((v) => v.type === 'video' && v.linkedExamIds?.includes(it.id));
      setAttachToVideoId(parentVid?.id || '');
    } else if (it.type === 'file') {
      const parentVid = items.find((v) => v.type === 'video' && v.linkedFileIds?.includes(it.id));
      setAttachToVideoId(parentVid?.id || '');
    } else {
      setAttachToVideoId('');
    }
    if (it.questions && it.questions.length > 0) {
      const normalized = normalizeExamQuestionsList(it.questions);
      if (it.type === 'exam') {
        void prewarmExamImagePacks(normalized);
      }
      setExamQuestionsSynced(normalized);
    } else {
      const emptyInit: ExamQuestion[] = [
        {
          id: 'q_1',
          questionText: '',
          imageUrl: '',
          options: ['', '', '', ''],
          correctOptionIndex: 0,
          explanation: '',
        },
      ];
      setExamQuestionsSynced(emptyInit);
    }
    setIsAddingItem(true);
  };

  // Platform-wide exam image audit & cloud migration across ALL courses, sections, and resources
  const runGlobalExamImageAuditAndMigration = async (options: { silentAuto?: boolean } = {}) => {
    const { silentAuto = false } = options;
    if (!silentAuto) {
      setIsAuditingAllExams(true);
    }
    try {
      const catalogItems = items.length > 0 ? items : getCachedCatalogSnapshot().contentItems;
      const allExams = catalogItems.filter((it) => it.type === 'exam' && !it.isExternal);
      if (allExams.length === 0) {
        if (!silentAuto) {
          setGlobalExamAuditReport({
            totalExams: 0,
            repairedExams: 0,
            packedImages: 0,
            healthyExams: 0,
            issueDetails: [],
          });
          notifySave('لا توجد اختبارات تفاعلية حالياً للفحص.');
        }
        return;
      }

      const resById = new Map(resources.map((r) => [r.id, r]));
      const secById = new Map(sections.map((s) => [s.id, s]));
      const crsById = new Map(courses.map((c) => [c.id, c]));
      const describeExamLocation = (ex: ContentItem): string => {
        const res = resById.get(ex.resourceId);
        const sec = res ? secById.get(res.sectionId) : undefined;
        const crs = sec ? crsById.get(sec.courseId || 'course_default_1') : undefined;
        return [crs?.title, sec?.title, res?.title].filter(Boolean).join(' / ') || 'قسم عام';
      };

      const examsToProcess = silentAuto
        ? allExams.filter((ex) => examNeedsCloudImageMigration(ex))
        : allExams;

      const updatedExams: ContentItem[] = [];
      let totalPacked = 0;
      let healthyCount = 0;
      const issueDetails: Array<{
        examId: string;
        examTitle: string;
        locationLabel: string;
        questionNumbers: number[];
        reason: 'broken_url' | 'missing_pack';
      }> = [];

      for (const ex of examsToProcess) {
        const needsSavePrep = examNeedsCloudImageMigration(ex);
        let workingExam = ex;
        if (needsSavePrep) {
          const prepared = await prepareExamForCloudSave(ex);
          totalPacked += prepared.packedImagesCount;
          if (prepared.changed) {
            workingExam = prepared.exam;
            updatedExams.push(prepared.exam);
          }
          if (prepared.brokenQuestionNumbers.length > 0) {
            issueDetails.push({
              examId: ex.id,
              examTitle: ex.title,
              locationLabel: describeExamLocation(ex),
              questionNumbers: prepared.brokenQuestionNumbers,
              reason: 'broken_url',
            });
          }
        }

        if (!silentAuto) {
          const qs = normalizeExamQuestionsList(workingExam.questions || []);
          const packsHealthy = qs.length > 0 ? await prewarmExamImagePacks(qs) : true;
          if (!packsHealthy) {
            const missingQs: number[] = [];
            qs.forEach((q, idx) => {
              const u = extractQuestionImageUrl(q);
              if (u && u.startsWith('fbpack://')) missingQs.push(idx + 1);
            });
            issueDetails.push({
              examId: ex.id,
              examTitle: ex.title,
              locationLabel: describeExamLocation(ex),
              questionNumbers: missingQs,
              reason: 'missing_pack',
            });
          } else {
            healthyCount += 1;
          }
        }
      }

      if (updatedExams.length > 0) {
        const catalogVersion = Date.now();
        const mergedCatalog = mergeUpsertCatalog(
          { contentItems: updatedExams },
          { version: catalogVersion }
        );
        setItems(mergedCatalog.contentItems);

        // Chunked batch Firestore persistence (نوفر نوفر نوفر)
        for (let i = 0; i < updatedExams.length; i += 350) {
          const chunk = updatedExams.slice(i, i + 350);
          const batchRes = await runResilientFirestoreWrite(
            async () => {
              const batch = writeBatch(db);
              chunk.forEach((docItem) => {
                batch.set(
                  doc(db, 'content_items', docItem.id),
                  sanitizeContentPayloadForFirestore(docItem),
                  { merge: true }
                );
              });
              await batch.commit();
            },
            OperationType.WRITE,
            `content_items/exam_migration_${i}`,
            12000
          );
          if (!batchRes.synced) {
            chunk.forEach((docItem) => {
              queuePendingCatalogDoc(
                'content_items',
                docItem.id,
                sanitizeContentPayloadForFirestore(docItem),
                true
              );
            });
          }
        }
        if (!isQuotaExceededActive()) {
          void flushPendingFirestoreSync();
        }
        await bumpCatalogVersion(undefined, { version: catalogVersion });
      }

      if (!silentAuto) {
        setGlobalExamAuditReport({
          totalExams: allExams.length,
          repairedExams: updatedExams.length,
          packedImages: totalPacked,
          healthyExams: healthyCount,
          issueDetails,
        });
        notifySave(
          updatedExams.length > 0
            ? `تم فحص جميع الاختبارات (${allExams.length}) وإصلاح وترحيل ${updatedExams.length} اختباراً إلى السحابة ✓`
            : `تم فحص جميع الاختبارات (${allExams.length}) عبر كل الكورسات والأقسام بنجاح ✓`
        );
      } else if (updatedExams.length > 0) {
        notifySave(
          `تم ترحيل وتثبيت صور ${updatedExams.length} اختبار تلقائياً في السحابة لجميع الأجهزة ✓`
        );
      }
    } catch (err) {
      console.error('Exam audit/migration error:', err);
      if (!silentAuto) {
        notifySave('تعذر إكمال فحص صور الاختبارات، يرجى المحاولة مرة أخرى.', { variant: 'error' });
      }
    } finally {
      if (!silentAuto) {
        setIsAuditingAllExams(false);
      }
    }
  };

  useEffect(() => {
    if ((Number(systemSettings.examsPurgedVersion) || 0) >= CURRENT_EXAM_PURGE_VERSION) {
      return;
    }
    void executeOneTimePlatformExamPurge({
      knownRemotePurgedVersion: systemSettings.examsPurgedVersion,
    }).then((didPurge) => {
      if (didPurge) {
        setItems((prev) =>
          prev
            .filter((it) => it && it.type !== 'exam')
            .map((it) =>
              it.type === 'video' && Array.isArray(it.linkedExamIds) && it.linkedExamIds.length > 0
                ? { ...it, linkedExamIds: [] }
                : it
            )
        );
        setExamAttempts([]);
      }
    });
  }, [systemSettings.examsPurgedVersion]);

  useEffect(() => {
    if (autoExamMigrationRanRef.current || items.length === 0) return;
    const needsAuto = items.some((it) => it.type === 'exam' && !it.isExternal && examNeedsCloudImageMigration(it));
    if (!needsAuto) {
      autoExamMigrationRanRef.current = true;
      return;
    }
    autoExamMigrationRanRef.current = true;
    const timer = window.setTimeout(() => {
      void runGlobalExamImageAuditAndMigration({ silentAuto: true });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [items]);

  const handleDeleteItem = (itemId: string, itemTitle?: string, type?: 'video' | 'exam' | 'file') => {
    const it = items.find((i) => i.id === itemId);
    const resolvedType = type || it?.type || 'exam';
    const typeLabel = resolvedType === 'video' ? 'فيديو' : resolvedType === 'exam' ? 'اختبار' : 'ملف';
    setDeleteTarget({
      type: 'item',
      id: itemId,
      title: itemTitle || it?.title || 'هذا العنصر',
      itemType: resolvedType,
      subtitle: `سيتم حذف هذا الـ (${typeLabel}) نهائياً من المنصة والطلاب.`,
    });
  };

  // Unified execution for Deleting Sections, Resources, or Content Items
  const executeDeleteTarget = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setIsDeletingTarget(true);
    setDeleteTarget(null);
    try {
      let nextSections = sections;
      let nextResources = resources;
      let nextItems = items;
      const deleteOps: Promise<any>[] = [];

      if (target.type === 'section') {
        const secId = target.id;
        const resToDelete = resources.filter((r) => r.sectionId === secId);
        const itemsToDelete = items.filter((it) => resToDelete.some((r) => r.id === it.resourceId));
        const cleaned = removeCatalogEntitiesFromCache({
          sectionIds: [secId],
          resourceIds: resToDelete.map((r) => r.id),
          contentItemIds: itemsToDelete.map((it) => it.id),
        });
        nextSections = cleaned.sections;
        nextResources = cleaned.resources;
        nextItems = cleaned.contentItems;
        setSections(nextSections);
        setResources(nextResources);
        setItems(nextItems);
        if (selectedSectionId === secId) {
          setSelectedSectionId(nextSections.length > 0 ? nextSections[0].id : '');
          setSelectedResourceId('');
        }
        notifySave(`تم حذف القسم "${target.title}" وكافة محتوياته بنجاح 🗑️`);

        deleteOps.push(
          runResilientFirestoreWrite(() => deleteDoc(doc(db, 'sections', secId)), OperationType.DELETE, `sections/${secId}`).then((res) => {
            if (!res.synced) queuePendingCatalogDelete('sections', secId);
          })
        );
        resToDelete.forEach((r) =>
          deleteOps.push(
            runResilientFirestoreWrite(() => deleteDoc(doc(db, 'resources', r.id)), OperationType.DELETE, `resources/${r.id}`).then((res) => {
              if (!res.synced) queuePendingCatalogDelete('resources', r.id);
            })
          )
        );
        itemsToDelete.forEach((it) =>
          deleteOps.push(
            runResilientFirestoreWrite(() => deleteDoc(doc(db, 'content_items', it.id)), OperationType.DELETE, `content_items/${it.id}`).then((res) => {
              if (!res.synced) queuePendingCatalogDelete('content_items', it.id);
            })
          )
        );
      } else if (target.type === 'resource') {
        const resId = target.id;
        const itemsToDelete = items.filter((it) => it.resourceId === resId);
        const cleaned = removeCatalogEntitiesFromCache({
          resourceIds: [resId],
          contentItemIds: itemsToDelete.map((it) => it.id),
        });
        nextResources = cleaned.resources;
        nextItems = cleaned.contentItems;
        setResources(nextResources);
        setItems(nextItems);
        if (selectedResourceId === resId) {
          setSelectedResourceId('');
        }
        notifySave(`تم حذف المصدر "${target.title}" وكافة عناصره بنجاح 🗑️`);

        deleteOps.push(
          runResilientFirestoreWrite(() => deleteDoc(doc(db, 'resources', resId)), OperationType.DELETE, `resources/${resId}`).then((res) => {
            if (!res.synced) queuePendingCatalogDelete('resources', resId);
          })
        );
        itemsToDelete.forEach((it) =>
          deleteOps.push(
            runResilientFirestoreWrite(() => deleteDoc(doc(db, 'content_items', it.id)), OperationType.DELETE, `content_items/${it.id}`).then((res) => {
              if (!res.synced) queuePendingCatalogDelete('content_items', it.id);
            })
          )
        );
      } else if (target.type === 'item') {
        const itemId = target.id;
        const cleaned = removeCatalogEntitiesFromCache({ contentItemIds: [itemId] });
        nextItems = cleaned.contentItems;
        setItems(nextItems);
        if (editingItem?.id === itemId) {
          setIsAddingItem(false);
          setEditingItem(null);
        }
        notifySave(`تم حذف "${target.title}" بنجاح 🗑️`);

        deleteOps.push(
          runResilientFirestoreWrite(() => deleteDoc(doc(db, 'content_items', itemId)), OperationType.DELETE, `content_items/${itemId}`).then((res) => {
            if (!res.synced) queuePendingCatalogDelete('content_items', itemId);
          })
        );
      } else if (target.type === 'notification') {
        const nowIso = new Date().toISOString();
        const nextList = notificationsList.filter((n) => n.id !== target.id);
        setNotificationsList(nextList);
        notifySave('تم حذف الرسالة من الإشعارات بنجاح 🗑️');
        await persistAdminNotificationsChange(nextList, nowIso, [target.id]);
        return;
      } else if (target.type === 'announcement') {
        const cleared = {
          isActive: false,
          title: '',
          message: '',
          type: 'info' as const,
          updatedAt: new Date().toISOString(),
        };
        setAnnouncementState(cleared);
        notifySave('تم مسح وإلغاء التنبيه العام بنجاح 🗑️');
        await persistGlobalSettingsPatch({ announcement: cleared });
        return;
      } else if (target.type === 'live_stream') {
        const cleared = {
          isActive: false,
          title: '',
          streamUrl: '',
          hostName: '',
          color: 'red' as const,
          targetCourseId: 'all',
          targetCourseTitle: '',
          updatedAt: new Date().toISOString(),
        };
        liveStreamDraftDirtyRef.current = false;
        setLiveStreamState(cleared);
        notifySave('تم إيقاف وحذف بيانات البث المباشر بنجاح 🗑️');
        await persistGlobalSettingsPatch({ liveStream: cleared });
        return;
      } else if (target.type === 'red_message') {
        await executeDeleteCustomRedMessage(target.id);
        return;
      } else if (target.type === 'certificate' && target.student) {
        await executeDeleteStudentCertificate(target.student);
        return;
      }

      await Promise.all(deleteOps);
      await bumpCatalogVersion();
    } catch (err) {
      console.error('Error during deletion:', err);
      notifySave('حدث خطأ أثناء تنفيذ الحذف، يرجى المحاولة ثانية');
    } finally {
      setIsDeletingTarget(false);
    }
  };

  // Select theme card & ask confirmation before applying permanently ("حفظ الآن")
  const handleSelectAndApplyTheme = (theme: ThemeConfig) => {
    setSelectedThemeId(theme.id);
    requestUnifiedSaveConfirmation({
      title: 'حفظ وتطبيق تصميم المنصة',
      actionSummary: `تطبيق تصميم «${theme.name}» على المنصة لجميع الطلاب`,
      details: [{ label: 'التصميم المختار', value: theme.name }],
      onConfirm: () => executeSaveTheme(theme),
    });
  };

  const [isGlobalSaving, setIsGlobalSaving] = useState(false);

  // Save all global changes (settings, lock, theme, announcements, live stream) immediately after confirmation
  const executeSaveAllGlobalChanges = async () => {
    setIsGlobalSaving(true);
    try {
      const chosenTheme = THEME_PRESETS.find((t) => t.id === selectedThemeId) || systemSettings.activeTheme;
      const nowIso = new Date().toISOString();
      const notifStore = savePersistentNotifications(notificationsList, {
        hasPendingSync: true,
        mergeExisting: true,
        emit: true,
        syncServer: true,
      });
      const resolvedTopAchievers = (
        footerSettings.topAchieversUrl ||
        lockSettings.topAchieversUrl ||
        featuresState.topAchieversUrl ||
        ''
      ).trim();
      notifySave('تم حفظ وتثبيت جميع التغييرات والإعدادات بنجاح الآن! ⚡');

      const cleanedPlatformLogo = platformLogoUrl.trim();
      const logoChangedInGlobalSave = cleanedPlatformLogo !== (systemSettings.logoUrl || '').trim();
      if (typeof window !== 'undefined') {
        try {
          if (cleanedPlatformLogo) {
            localStorage.setItem('raad_platform_logo_url', cleanedPlatformLogo);
          } else {
            localStorage.removeItem('raad_platform_logo_url');
          }
        } catch {}
      }
      const resolvedLoginLogoUrl =
        logoChangedInGlobalSave &&
        (authImagesState.loginLogoUrl || '').trim() === (systemSettings.authImages?.loginLogoUrl || '').trim()
          ? ''
          : (authImagesState.loginLogoUrl || '').trim();

      lockDraftDirtyRef.current = false;
      const synced = await persistGlobalSettingsPatch({
        isPlatformLocked: lockSettings.isPlatformLocked,
        lockReason: lockSettings.lockReason,
        maintenanceStyle: lockSettings.maintenanceStyle,
        lockMessage: lockSettings.lockMessage,
        maintenanceMessage: lockSettings.maintenanceMessage,
        subscriptionMessage: lockSettings.subscriptionMessage,
        whatsappNumber: lockSettings.whatsappNumber,
        telegramUsername: lockSettings.telegramUsername,
        followUsUrl: (footerSettings.followUsUrl || '').trim(),
        topAchieversUrl: resolvedTopAchievers,
        logoUrl: cleanedPlatformLogo,
        announcement: {
          ...announcementState,
          updatedAt: nowIso,
        },
        notifications: notifStore.notifications,
        liveStream: {
          ...liveStreamState,
          color: liveStreamState.color === 'green' ? ('green' as const) : ('red' as const),
          targetCourseId: liveStreamState.targetCourseId || 'all',
          targetCourseTitle:
            liveStreamState.targetCourseId && liveStreamState.targetCourseId !== 'all'
              ? courses.find((c) => c.id === liveStreamState.targetCourseId)?.title || liveStreamState.targetCourseTitle || ''
              : '',
          updatedAt: nowIso,
        },
        introLesson: {
          ...introLessonState,
          updatedAt: nowIso,
        },
        features: {
          ...featuresState,
          topAchieversUrl: resolvedTopAchievers,
          updatedAt: nowIso,
        },
        authImages: {
          landingHeroImageUrl: resolveLandingHeroImageUrl(authImagesState.landingHeroImageUrl),
          loginStudioImageUrl: resolveLoginStudioImageUrl(authImagesState.loginStudioImageUrl),
          loginCardBannerUrl: (authImagesState.loginCardBannerUrl || '').trim(),
          loginBackgroundImageUrl: (authImagesState.loginBackgroundImageUrl || '').trim(),
          loginLogoUrl: resolvedLoginLogoUrl,
          updatedAt: nowIso,
        },
        activeTheme: chosenTheme,
        cachedStudentsCount: Math.max(studentsRef.current.length, stableStudentCount),
        updatedAt: nowIso,
      });
      if (synced) {
        clearPendingNotificationsSync();
        markNotificationsSynced();
        void flushPendingFirestoreSync();
      } else {
        queuePendingNotificationsSync({
          notifications: notifStore.notifications,
          deletedIds: notifStore.deletedIds,
          updatedAt: Date.now(),
          updatedAtIso: nowIso,
        });
      }
    } catch (err) {
      console.error('Error saving global changes:', err);
      notifySave('حدث خطأ أثناء حفظ التغييرات');
    } finally {
      setIsGlobalSaving(false);
    }
  };

  const handleSaveAllGlobalChanges = () => {
    const chosenTheme = THEME_PRESETS.find((t) => t.id === selectedThemeId) || systemSettings.activeTheme;
    requestUnifiedSaveConfirmation({
      title: 'حفظ كافة التغييرات والإعدادات العامة',
      actionSummary: 'حفظ وتثبيت جميع إعدادات المنصة والتصاميم والإشعارات وصور التسجيل وروابط الفوتر',
      details: [
        { label: 'حالة المنصة', value: lockSettings.isPlatformLocked ? 'مقفلة 🔒' : 'مفتوحة 🔓' },
        { label: 'التصميم النشط', value: chosenTheme?.name || 'الافتراضي' },
        { label: 'الإشعارات المحفوظة', value: `${notificationsList.length} إشعار` },
      ],
      onConfirm: executeSaveAllGlobalChanges,
    });
  };

  // Dedicated save for Features tab per course
  const executeSaveFeatures = async () => {
    const targetCourse = courses.find((c) => c.id === selectedFeaturesCourseId) || courses[0];
    if (!targetCourse) {
      notifySave('يرجى اختيار الكورس أولاً');
      return;
    }

    setIsSavingFeatures(true);
    try {
      const resolvedTopAchieversUrl =
        (featuresState.topAchieversUrl ?? lockSettings.topAchieversUrl ?? '').trim();
      const cleanFeatures: FeaturesConfig = {
        telegramMainGroupUrl: featuresState.telegramMainGroupUrl?.trim() || '',
        telegramDiscussionGroupUrl: featuresState.telegramDiscussionGroupUrl?.trim() || '',
        telegramMainGroupTitle: featuresState.telegramMainGroupTitle?.trim() || 'جروب أقسام رعد الأساسي',
        telegramDiscussionGroupTitle: featuresState.telegramDiscussionGroupTitle?.trim() || 'جروب أقسام رعد المناقشة',
        topAchieversUrl: resolvedTopAchieversUrl,
        isDiagnosticEnabled: featuresState.isDiagnosticEnabled !== false,
        isFriendsChallengeEnabled: featuresState.isFriendsChallengeEnabled !== false,
        updatedAt: new Date().toISOString(),
      };

      const catalogVersion = Date.now();
      const updatedCourseForFeatures = { ...targetCourse, features: cleanFeatures };
      const mergedCatalog = mergeUpsertCatalog(
        { courses: [updatedCourseForFeatures] },
        { version: catalogVersion, emit: true, markSynced: true, syncServer: true }
      );
      setCourses(mergedCatalog.courses);
      notifySave(`تم حفظ روابط التليجرام والمميزات الخاصة بكورس "${targetCourse.title}" بنجاح ⚡`);

      const featWriteRes = await runResilientFirestoreWrite(
        () =>
          setDoc(
            doc(db, 'courses', targetCourse.id),
            {
              features: cleanFeatures,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
        OperationType.WRITE,
        `courses/${targetCourse.id}`
      );
      if (!featWriteRes.synced) {
        queuePendingCatalogDoc(
          'courses',
          targetCourse.id,
          { features: cleanFeatures, updatedAt: new Date().toISOString() },
          true
        );
      }

      if (targetCourse.id === 'course_default_1') {
        void persistGlobalSettingsPatch({
          features: cleanFeatures,
          topAchieversUrl: resolvedTopAchieversUrl,
          catalogUpdatedAt: catalogVersion,
          updatedAt: new Date().toISOString(),
        });
      } else if (featuresState.topAchieversUrl !== undefined) {
        void persistGlobalSettingsPatch({
          topAchieversUrl: resolvedTopAchieversUrl,
          catalogUpdatedAt: catalogVersion,
          updatedAt: new Date().toISOString(),
        });
      } else {
        void persistGlobalSettingsPatch({
          catalogUpdatedAt: catalogVersion,
        });
      }
    } catch (err) {
      console.error('Error saving features in admin:', err);
      notifySave('حدث خطأ أثناء حفظ المميزات');
    } finally {
      setIsSavingFeatures(false);
    }
  };

  const handleSaveFeatures = () => {
    const targetCourse = courses.find((c) => c.id === selectedFeaturesCourseId) || courses[0];
    if (!targetCourse) {
      notifySave('يرجى اختيار الكورس أولاً');
      return;
    }
    requestUnifiedSaveConfirmation({
      title: 'حفظ المميزات وروابط التليجرام',
      actionSummary: `حفظ روابط التليجرام والمميزات الخاصة بكورس «${targetCourse.title}»`,
      details: [
        { label: 'الكورس', value: targetCourse.title },
        { label: 'اختبار تحديد المستوى', value: featuresState.isDiagnosticEnabled !== false ? 'مفعل ✓' : 'معطل' },
        { label: 'تحدي الأصدقاء', value: featuresState.isFriendsChallengeEnabled !== false ? 'مفعل ✓' : 'معطل' },
      ],
      onConfirm: executeSaveFeatures,
    });
  };

  const currentCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || courses[0] || null,
    [courses, selectedCourseId]
  );

  const courseSections = useMemo(() => {
    const defaultId = courses[0]?.id || 'course_default_1';
    const filtered = sections.filter((s) => {
      if (s.courseId) return s.courseId === selectedCourseId;
      return selectedCourseId === 'course_default_1' || selectedCourseId === defaultId;
    });
    const base = filtered.length > 0 ? filtered : sections;
    return [...base].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [courses, sections, selectedCourseId]);

  const effectiveSection = useMemo(
    () => courseSections.find((s) => s.id === selectedSectionId) || courseSections[0] || sections[0] || null,
    [courseSections, selectedSectionId, sections]
  );
  const effectiveSectionId = effectiveSection ? effectiveSection.id : '';

  const currentResources = useMemo(() => {
    const filtered = effectiveSectionId
      ? resources.filter((r) => r.sectionId === effectiveSectionId)
      : resources;
    return [...filtered].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [effectiveSectionId, resources]);

  const effectiveResource = useMemo(
    () => currentResources.find((r) => r.id === selectedResourceId) || currentResources[0] || null,
    [currentResources, selectedResourceId]
  );
  const effectiveResourceId = effectiveResource ? effectiveResource.id : '';

  const currentItems = useMemo(() => {
    const filtered = showAllPlatformContent
      ? items
      : effectiveResourceId
      ? items.filter((i) => i.resourceId === effectiveResourceId)
      : [];
    return [...filtered].sort((a, b) => {
      const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (tA !== tB) return tA - tB;
      return (a.id || '').localeCompare(b.id || '');
    });
  }, [effectiveResourceId, items, showAllPlatformContent]);

  const currentVideos = useMemo(() => currentItems.filter((i) => i.type === 'video'), [currentItems]);
  const currentExams = useMemo(() => currentItems.filter((i) => i.type === 'exam'), [currentItems]);
  const currentFiles = useMemo(() => currentItems.filter((i) => i.type === 'file'), [currentItems]);

  const displayedAdminItems = useMemo(() => {
    if (adminContentSubTab === 'all') return currentItems;
    if (adminContentSubTab === 'video') return currentVideos;
    if (adminContentSubTab === 'exam') return currentExams;
    return currentFiles;
  }, [adminContentSubTab, currentItems, currentVideos, currentExams, currentFiles]);

  const attemptsByUserId = useMemo(() => {
    const map = new Map<string, ExamAttempt[]>();
    for (let i = 0; i < examAttempts.length; i++) {
      const a = examAttempts[i];
      if (!a.userId) continue;
      const list = map.get(a.userId);
      if (list) list.push(a);
      else map.set(a.userId, [a]);
    }
    return map;
  }, [examAttempts]);

  const studentSummary = useMemo(() => {
    let unspecifiedCount = 0;
    let vipCount = 0;
    let pausedCount = 0;
    let activeCount = 0;
    let blockedCount = 0;
    for (let i = 0; i < students.length; i++) {
      const st = students[i];
      const unspec = isStudentUnspecified(st);
      const isBlocked = isStudentBlockedAfterReset(st);
      if (unspec) unspecifiedCount++;
      if (st.isVip) vipCount++;
      if (st.isCounterPaused) pausedCount++;
      if (isBlocked) blockedCount++;
      if (!unspec && !st.isCounterPaused && !isBlocked && !st.isVip) activeCount++;
    }
    return { unspecifiedCount, vipCount, pausedCount, activeCount, blockedCount };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearchQuery.toLowerCase().trim();
    const seenIds = new Set<string>();
    return students.filter((st) => {
      const cleanId = st?.id ? String(st.id).trim() : '';
      if (!cleanId || seenIds.has(cleanId)) return false;
      seenIds.add(cleanId);
      if (q) {
        const matchName = st.name?.toLowerCase().includes(q);
        const matchEmail = st.email?.toLowerCase().includes(q);
        const matchId = cleanId.toLowerCase().includes(q);
        if (!matchName && !matchEmail && !matchId) return false;
      }
      const isBlocked = isStudentBlockedAfterReset(st);
      if (studentFilter === 'unspecified') return isStudentUnspecified(st);
      if (studentFilter === 'active') return !isStudentUnspecified(st) && !st.isCounterPaused && !isBlocked && !st.isVip;
      if (studentFilter === 'vip') return st.isVip;
      if (studentFilter === 'paused') return st.isCounterPaused;
      if (studentFilter === 'blocked') return isBlocked;
      return true;
    });
  }, [students, studentSearchQuery, studentFilter]);

  const visibleStudents = useMemo(
    () => filteredStudents.slice(0, visibleStudentLimit),
    [filteredStudents, visibleStudentLimit]
  );

  return (
    <div data-admin-panel="true" className="min-h-screen bg-[#080c14] text-slate-100 flex flex-col text-right">
      {/* Top Admin Header */}
      <header className="px-4 md:px-8 h-16 md:h-[78px] bg-[#0f1623]/95 backdrop-blur-xl border-b border-slate-800/80 flex items-center justify-between gap-4 sticky top-0 z-40">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo customLogoUrl={platformLogoUrl || systemSettings.logoUrl} size="sm" primaryColor="#d97706" />
          <div className="min-w-0">
            <h1 className="text-base md:text-lg font-bold text-white truncate">
              قسم التحكم الإداري الشامل
            </h1>
            <p className="text-[11px] text-slate-400 truncate hidden sm:block">
              إدارة المشتركين، الكورسات، المحتوى، الصيانة، البث المباشر، والتصاميم
            </p>
          </div>
        </div>

        {/* Floating Top Toast Notification */}
        {saveStatus && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-lg pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-200"
          >
            <div
              className={`rounded-2xl px-4 py-3.5 shadow-2xl border flex items-start gap-3 ${
                saveToastDetails?.variant === 'error'
                  ? 'bg-rose-950 border-rose-500/70 text-rose-100'
                  : saveToastDetails?.variant === 'warning'
                  ? 'bg-amber-950/95 border-amber-500/70 text-amber-100'
                  : 'bg-[#0f1623] border-emerald-500/70 text-white'
              }`}
            >
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  saveToastDetails?.variant === 'error'
                    ? 'bg-rose-500/20 text-rose-300'
                    : saveToastDetails?.variant === 'warning'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {saveToastDetails?.variant === 'error' || saveToastDetails?.variant === 'warning' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5 text-right">
                <p className="text-xs md:text-sm font-bold leading-snug">
                  {saveToastDetails?.title || saveStatus}
                </p>
                {saveToastDetails?.subtitle && (
                  <p
                    className={`text-[11px] font-medium leading-relaxed ${
                      saveToastDetails?.variant === 'error'
                        ? 'text-rose-200/90'
                        : saveToastDetails?.variant === 'warning'
                        ? 'text-amber-200/90'
                        : 'text-emerald-300/90'
                    }`}
                  >
                    {saveToastDetails.subtitle}
                  </p>
                )}
                {saveToastDetails?.actionLabel && saveToastDetails?.onAction && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      disabled={isRetryingSync}
                      onClick={() => saveToastDetails.onAction?.()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 disabled:opacity-60 border border-white/25 text-white text-[11px] font-black transition cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                      <span>{isRetryingSync ? 'جاري إعادة المحاولة...' : saveToastDetails.actionLabel}</span>
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (toastTimerRef.current) {
                    window.clearTimeout(toastTimerRef.current);
                    toastTimerRef.current = null;
                  }
                  setSaveStatus(null);
                  setSaveToastDetails(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition shrink-0 cursor-pointer"
                aria-label="إغلاق الإشعار"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('students')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-black transition cursor-pointer bg-blue-500/15 hover:bg-blue-500/25 border-blue-500/40 text-blue-300 shrink-0"
            title="عرض وإدارة قائمة الطلاب"
          >
            <Users className="w-4 h-4 shrink-0 text-blue-400" />
            <span className="tabular-nums whitespace-nowrap">
              {`عدد الطلاب: ${Math.max(students.length, stableStudentCount)}`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleOpenBannedAccountsModal}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-black transition cursor-pointer bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-300 shrink-0"
            title="عرض وإدارة الحسابات المحظورة (فك الحظر أو إبقاء الحظر)"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
            <span className="whitespace-nowrap">الحسابات المحظورة</span>
            {bannedAccountsList.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500/30 text-rose-100 text-[10px] font-black tabular-nums">
                {bannedAccountsList.length}
              </span>
            )}
          </button>

          {toggleDarkMode && (
            <button
              type="button"
              onClick={toggleDarkMode}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                isDarkMode
                  ? 'bg-[#101726] hover:bg-slate-800 text-amber-300 border-slate-700'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
              }`}
              title={isDarkMode ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden md:inline">{isDarkMode ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void exportOcrIndexAsJsonFile()
                .then(({ count, sizeKb }) => {
                  if (count === 0) {
                    notifySave(
                      'لا توجد نصوص OCR محفوظة محلياً بعد — افتح «البحث عن الأسئلة» واضغط «فهرسة النصوص محلياً» أولاً ثم صدّر الملف.'
                    );
                  } else {
                    notifySave(
                      `تم تصدير فهرس النصوص بنجاح (${count} سؤال · ${sizeKb}KB). ضعه باسم public/questions-ocr-index.json لبحث لحظي لكل الطلاب.`
                    );
                  }
                })
                .catch(() => {
                  notifySave('تعذّر تصدير فهرس النصوص، حاول مرة أخرى.');
                });
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#101726] hover:bg-slate-800 text-amber-300 border border-amber-500/30 text-xs font-bold transition cursor-pointer whitespace-nowrap"
            title="تصدير نصوص الصور المستخرجة (OCR) كملف JSON ثابت لرفعه في public/questions-ocr-index.json"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">تصدير فهرس النصوص (JSON)</span>
          </button>

          <button
            onClick={handleSaveAllGlobalChanges}
            disabled={isGlobalSaving}
            data-preserve-colors="true"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs md:text-sm transition cursor-pointer disabled:opacity-50"
            title="حفظ كافة الإعدادات والخيارات والتصاميم والتنبيهات فوراً"
          >
            <Save className="w-4 h-4" />
            <span>{isGlobalSaving ? 'جاري الحفظ...' : 'حفظ الآن'}</span>
          </button>

          <button
            onClick={onExit}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#101726] hover:bg-slate-800 text-slate-200 text-xs md:text-sm font-bold border border-slate-700 transition cursor-pointer"
          >
            <span className="hidden sm:inline">واجهة الطلاب</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Architectural Admin Navigation Bar */}
      <nav className="bg-[#0b1120] border-b border-slate-800/80 px-4 md:px-8 py-2.5 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          <button
            onClick={() => setActiveTab('courses')}
            data-preserve-colors={activeTab === 'courses' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'courses'
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span className="tabular-nums">الكورسات ({courses.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('students')}
            data-preserve-colors={activeTab === 'students' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'students'
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="tabular-nums whitespace-nowrap">
              {`الطلاب (${Math.max(students.length, stableStudentCount)})`}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('content')}
            data-preserve-colors={activeTab === 'content' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'content'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <FolderTree className="w-4 h-4" />
            <span>إدارة المحتوى</span>
          </button>

          <button
            onClick={() => setActiveTab('resources')}
            data-preserve-colors={activeTab === 'resources' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'resources'
                ? 'bg-teal-600 border-teal-500 text-white'
                : 'bg-[#101726] border-slate-800 text-teal-300 hover:border-teal-500/40 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span className="tabular-nums whitespace-nowrap">المصادر ({resources.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('platform_lock')}
            data-preserve-colors={activeTab === 'platform_lock' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'platform_lock'
                ? 'bg-rose-600 border-rose-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>قفل المنصة والواتساب</span>
          </button>

          <button
            onClick={() => setActiveTab('announcement')}
            data-preserve-colors={activeTab === 'announcement' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'announcement'
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>الإشعارات والتنبيهات</span>
            {notificationsList.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-black tabular-nums">
                {notificationsList.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('live_stream')}
            data-preserve-colors={activeTab === 'live_stream' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'live_stream'
                ? 'bg-purple-600 border-purple-500 text-white'
                : 'bg-[#101726] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            <Tv className="w-4 h-4" />
            <span>البث المباشر</span>
          </button>

          <button
            onClick={() => setActiveTab('designs')}
            data-preserve-colors={activeTab === 'designs' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'designs'
                ? 'bg-amber-500 border-amber-400 text-slate-950'
                : 'bg-[#101726] border-slate-800 text-amber-400 hover:border-amber-500/40'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>تصاميمي</span>
          </button>

          <button
            onClick={() => setActiveTab('auth_images')}
            data-preserve-colors={activeTab === 'auth_images' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'auth_images'
                ? 'bg-teal-600 border-teal-500 text-white'
                : 'bg-[#101726] border-slate-800 text-teal-400 hover:border-teal-500/40'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>صور التسجيل</span>
          </button>

          <button
            onClick={() => setActiveTab('intro_lesson')}
            data-preserve-colors={activeTab === 'intro_lesson' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'intro_lesson'
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-[#101726] border-slate-800 text-amber-400 hover:border-amber-500/40'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>الحصة التعريفية</span>
          </button>

          <button
            onClick={() => setActiveTab('features')}
            data-preserve-colors={activeTab === 'features' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'features'
                ? 'bg-amber-500 border-amber-400 text-slate-950'
                : 'bg-[#101726] border-slate-800 text-amber-400 hover:border-amber-500/40'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>المميزات</span>
          </button>

          <button
            onClick={() => setActiveTab('footer')}
            data-preserve-colors={activeTab === 'footer' ? 'true' : undefined}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'footer'
                ? 'bg-sky-600 border-sky-500 text-white'
                : 'bg-[#101726] border-slate-800 text-sky-400 hover:border-sky-500/40'
            }`}
          >
            <LinkIcon className="w-4 h-4" />
            <span>الفوتر</span>
          </button>
        </div>
      </nav>

      {/* Main Tab Content */}
      <main className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full">
        {/* ================= TAB 0: COURSES MANAGEMENT ================= */}
        {activeTab === 'courses' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                  <BookOpen className="w-6 h-6 text-indigo-400" />
                  <span>إدارة الكورسات التعليمية ({courses.length})</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  إضافة وتعديل وحذف الكورسات، تغيير الغلاف والوصف، قفل الكورس وتحديد الأسعار، ورفع صورتين لرقم الحساب ورسالة التحويل.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleRestoreCourses}
                  disabled={isRestoringCourses}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs sm:text-sm font-black shadow-md transition cursor-pointer"
                  title="استرجاع كورس التسريبات VIP ومحتوياته بالكامل"
                >
                  <RefreshCw className={`w-4 h-4 ${isRestoringCourses ? 'animate-spin' : ''}`} />
                  <span>{isRestoringCourses ? 'جاري الاسترجاع...' : 'استرجاع الكورس المحذوف ومحتوياته ⚡'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenAddCourse}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs sm:text-sm font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة كورس جديد 📚</span>
                </button>
              </div>
            </div>

            {/* Courses Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((course, idx) => {
                const courseSectionsCount = sections.filter(
                  (s) => s.courseId === course.id || (!s.courseId && course.id === 'course_default_1')
                ).length;

                return (
                  <div
                    key={course.id}
                    className="rounded-3xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl flex flex-col justify-between group hover:border-slate-700 transition"
                  >
                    <div>
                      {/* Course Cover Image */}
                      <div className="relative h-44 w-full bg-slate-800 overflow-hidden">
                        <AdminCourseCoverPreview
                          courseId={course.id}
                          imageUrl={course.imageUrl}
                          imageVersion={course.imageVersion}
                          alt={course.title}
                          className="w-full h-full object-cover transition duration-200"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent pointer-events-none" />
                        
                        {/* Lock / Free badge */}
                        <div className="absolute top-3 right-3">
                          {course.isLocked ? (
                            <span className="px-3 py-1 rounded-full text-xs font-black bg-rose-600 text-white shadow-md flex items-center gap-1">
                              <Lock className="w-3.5 h-3.5" />
                              <span>مقفول ({course.price || '199 ريال'})</span>
                            </span>
                          ) : (
                            <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-600 text-white shadow-md flex items-center gap-1">
                              <Unlock className="w-3.5 h-3.5" />
                              <span>مفتوح مجاناً 🔓</span>
                            </span>
                          )}
                        </div>

                        {/* Order badge */}
                        <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded-lg bg-black/70 text-[11px] font-bold text-amber-300">
                          ترتيب: #{course.order || idx + 1}
                        </span>
                      </div>

                      {/* Course Info */}
                      <div className="p-5 space-y-3">
                        <div>
                          <h3 className="text-base sm:text-lg font-black text-white">{course.title}</h3>
                          <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                            {course.description || 'لا يوجد وصف مضاف لهذا الكورس'}
                          </p>
                        </div>

                        {/* If locked: Preview of Bank Account Images and Message */}
                        {course.isLocked && (
                          <div className="p-3 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-2">
                            <span className="text-[11px] font-black text-amber-400 block">
                              بيانات وصور التحويل لهذا الكورس:
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-700 flex items-center justify-center">
                                {course.bankAccountImage1 ? (
                                  <img
                                    src={course.bankAccountImage1}
                                    referrerPolicy="no-referrer"
                                    onError={(ev) => {
                                      const imgEl = ev.currentTarget;
                                      if (imgEl.dataset.proxyTried === '1') return;
                                      const proxyUrl = getImageProxyUrl(course.bankAccountImage1);
                                      if (proxyUrl) {
                                        imgEl.dataset.proxyTried = '1';
                                        imgEl.src = proxyUrl;
                                      }
                                    }}
                                    alt="حساب 1"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] text-slate-500">لا توجد صورة 1</span>
                                )}
                              </div>
                              <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-700 flex items-center justify-center">
                                {course.bankAccountImage2 ? (
                                  <img
                                    src={course.bankAccountImage2}
                                    referrerPolicy="no-referrer"
                                    onError={(ev) => {
                                      const imgEl = ev.currentTarget;
                                      if (imgEl.dataset.proxyTried === '1') return;
                                      const proxyUrl = getImageProxyUrl(course.bankAccountImage2);
                                      if (proxyUrl) {
                                        imgEl.dataset.proxyTried = '1';
                                        imgEl.src = proxyUrl;
                                      }
                                    }}
                                    alt="حساب 2"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] text-slate-500">لا توجد صورة 2</span>
                                )}
                              </div>
                            </div>
                            {course.paymentMessage && (
                              <p className="text-[10px] text-slate-300 truncate">
                                💬 {course.paymentMessage}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="text-xs font-bold text-indigo-400 flex items-center gap-1">
                          <FolderTree className="w-3.5 h-3.5" />
                          <span>{courseSectionsCount} أقسام مخصصة لهذا الكورس</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseId(course.id);
                          setActiveTab('content');
                        }}
                        className="px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                        title="إدارة محتويات هذا الكورس وأقسامه ومصادره"
                      >
                        <FolderTree className="w-3.5 h-3.5" />
                        <span>إدارة المحتوى 📂</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditCourse(course)}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                          title="تعديل بيانات الكورس"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCourse(course)}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition cursor-pointer"
                          title="حذف هذا الكورس"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 1: STUDENTS ================= */}
        {activeTab === 'students' && (() => {
          const { unspecifiedCount, vipCount, pausedCount, activeCount, blockedCount } = studentSummary;
          const totalStudentsDisplay = Math.max(students.length, stableStudentCount);
          const showLoadStudentsPrompt = students.length === 0 && !isRefreshingData;

          return (
            <div className="space-y-6">
              {/* ================= SECTION 1: STUDENT COUNT (عدد الطلاب) ================= */}
              <section
                aria-label="عدد الطلاب"
                className="p-5 sm:p-6 rounded-3xl bg-slate-900/95 border border-indigo-500/35 shadow-xl space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center text-indigo-300 shrink-0">
                        <Users className="w-5 h-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h2 className="text-xl md:text-2xl font-black text-white">عدد الطلاب</h2>
                          <span className="px-3.5 py-1 rounded-2xl bg-indigo-600/20 border border-indigo-400/40 text-indigo-200 font-black text-base sm:text-lg tabular-nums inline-flex items-center gap-1.5">
                            <span>{totalStudentsDisplay}</span>
                            <span className="text-xs font-bold text-indigo-300">طالب مسجل</span>
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          إحصائية شاملة ومباشرة لإجمالي الطلاب المسجلين وحالات اشتراكاتهم في المنصة
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleOpenBannedAccountsModal}
                      className="text-xs px-3.5 py-2.5 rounded-2xl border font-black inline-flex items-center gap-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/40 transition cursor-pointer whitespace-nowrap"
                      title="عرض جميع الحسابات المحظورة واختيار فك الحظر أو إبقائه لكل حساب"
                    >
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>الحسابات المحظورة</span>
                      <span className="px-2 py-0.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-[11px] tabular-nums">
                        {bannedAccountsList.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isResettingAllStudents}
                      onClick={() => {
                        requestUnifiedSaveConfirmation({
                          title: 'تصفير جميع حسابات الطلاب نهائياً',
                          actionSummary: 'حذف كافة حسابات الطلاب وإرجاع العداد إلى 0 في قاعدة البيانات وكافة الأجهزة، مع إتاحة إعادة التسجيل بالبريد أو تليجرام من الصفر.',
                          details: [
                            { label: 'عدد الحسابات الحالية', value: `${totalStudentsDisplay} طالب` },
                            { label: 'النتيجة بعد التأكيد', value: '0 طالب مسجل' },
                          ],
                          confirmButtonLabel: 'حفظ الآن وتصفير الحسابات',
                          onConfirm: async () => {
                            if (isResettingAllStudents) return;
                            setIsResettingAllStudents(true);
                            const resetTs = Date.now();
                            const resetIso = new Date(resetTs).toISOString();
                            try {
                              studentsRef.current = [];
                              setStudents([]);
                              setStableStudentCount(0);
                              setHasLoadedStudentsDir(false);
                              hasLoadedStudentsDirRef.current = false;
                              setBannedAccountsList([]);
                              setExamAttempts([]);
                              setExpandedStudentId(null);
                              setStudentsRefreshError(null);
                              setStudentsQuotaBlockedNotice(false);
                              lastPersistedGlobalCountRef.current = 0;
                              adminStudentsSyncedThisSession = true;
                              adminBannedAccountsSyncedThisSession = true;
                              syncedAdminStudentAttemptIds.clear();

                              await wipeAllAdminStudentsCachesCompletely();
                              clearAllLifecycleRegistriesLocal();
                              try {
                                localStorage.removeItem(ADMIN_ATTEMPTS_CACHE_KEY);
                                localStorage.removeItem('raad_pending_firestore_sync_v1');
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
                              } catch {}
                              try {
                                localStorage.setItem('raad_applied_students_reset_at_v1', String(resetTs));
                              } catch {}
                              persistStudentsCountFloor(0, true);
                              saveSyncedFirestoreCountMeta(0, 0, 0);

                              await fetch('/api/students-directory/reset', {
                                method: 'POST',
                                keepalive: true,
                              }).catch(() => {});

                              if (!isQuotaExceededActive() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                                for (const colName of [
                                  'users',
                                  'banned_emails',
                                  'exam_attempts',
                                  'telegram_login_sessions',
                                  'folders',
                                  'folder_questions',
                                ] as const) {
                                  try {
                                    const snap = await Promise.race([
                                      getDocs(collection(db, colName)),
                                      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 9000)),
                                    ]);
                                    if (snap && !snap.empty) {
                                      const docRefs = snap.docs.map((d) => d.ref);
                                      for (let idx = 0; idx < docRefs.length; idx += 400) {
                                        const chunk = docRefs.slice(idx, idx + 400);
                                        const batch = writeBatch(db);
                                        chunk.forEach((ref) => batch.delete(ref));
                                        await runResilientFirestoreWrite(
                                          () => batch.commit(),
                                          OperationType.DELETE,
                                          `${colName}/batch_reset`,
                                          8000
                                        );
                                      }
                                    }
                                  } catch {}
                                }
                              }

                              await persistGlobalSettingsPatch({
                                cachedStudentsCount: 0,
                                studentsResetAt: resetTs,
                                updatedAt: resetIso,
                              });
                              notifySave('تم تصفير جميع حسابات الطلاب نهائياً وعودة العداد إلى 0 بنجاح!');
                            } finally {
                              setIsResettingAllStudents(false);
                            }
                          },
                        });
                      }}
                      className="text-xs px-3.5 py-2.5 rounded-2xl border font-black inline-flex items-center gap-2 bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border-rose-500/50 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                      title="حذف جميع حسابات الطلاب وإرجاع العداد إلى 0 للبدء من جديد"
                    >
                      <RotateCcw className={`w-4 h-4 text-rose-400 shrink-0 ${isResettingAllStudents ? 'animate-spin' : ''}`} />
                      <span>{isResettingAllStudents ? 'جاري التصفير...' : 'تصفير جميع حسابات الطلاب'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleManualRefreshAllData}
                      disabled={isRefreshingData}
                      className="px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-indigo-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      title="جلب وتحديث قائمة الطلاب كاملة مع الحفاظ التام على البيانات المحفوظة"
                    >
                      <RefreshCw className={`w-4 h-4 ${isRefreshingData ? 'animate-spin' : ''}`} />
                      <span>{isRefreshingData ? 'جاري تحديث بيانات الطلاب...' : 'تحديث بيانات الطلاب'}</span>
                    </button>
                  </div>
                </div>

                {/* Breakdown Metric Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
                    <div className="text-[11px] font-bold text-emerald-400">نشط ومحدد</div>
                    <div className="text-xl font-black text-white tabular-nums mt-1">{activeCount}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
                    <div className="text-[11px] font-bold text-amber-400">غير محدد</div>
                    <div className="text-xl font-black text-white tabular-nums mt-1">{unspecifiedCount}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
                    <div className="text-[11px] font-bold text-yellow-400">VIP ماسي</div>
                    <div className="text-xl font-black text-white tabular-nums mt-1">{vipCount}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
                    <div className="text-[11px] font-bold text-purple-400">العداد موقوف</div>
                    <div className="text-xl font-black text-white tabular-nums mt-1">{pausedCount}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800">
                    <div className="text-[11px] font-bold text-rose-400">محظور</div>
                    <div className="text-xl font-black text-white tabular-nums mt-1">{blockedCount}</div>
                  </div>
                </div>

                {studentsRefreshError && students.length === 0 && (
                  <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-rose-200">
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{studentsRefreshError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStudentsRefreshError(null)}
                      className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer shrink-0"
                      title="إغلاق التنبيه"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </section>

              {/* ================= SECTION 2: STUDENT ACCOUNTS DIRECTORY (حسابات الطلاب) ================= */}
              <section
                aria-label="حسابات الطلاب"
                className="p-5 sm:p-6 rounded-3xl bg-slate-900/80 border border-slate-800 shadow-xl space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                  <div>
                    <h3 className="text-lg md:text-xl font-black text-white flex flex-wrap items-center gap-2">
                      <span>حسابات الطلاب</span>
                      <span className="text-xs px-3 py-1 rounded-xl bg-slate-800 text-slate-200 border border-slate-700 font-bold tabular-nums">
                        {filteredStudents.length} حساب ظاهر من أصل {students.length}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      تعيين الأيام، تفعيل وضع VIP، قفل العداد واستئنافه، وحالة (غير محدد) للتحكم الكامل بجميع الحسابات المسجلة.
                    </p>
                  </div>
                </div>

                {showLoadStudentsPrompt && (
                  <div className="rounded-3xl border-2 border-indigo-500/40 bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-950 p-6 sm:p-8 text-center space-y-4 shadow-xl">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/35 text-indigo-300 flex items-center justify-center mx-auto">
                      <Users className="w-6 h-6" />
                    </div>
                    <p className="text-base sm:text-lg font-black text-white leading-relaxed">
                      قم بالضغط على زر تحديث بيانات الطلاب لظهور الحسابات المسجلة
                    </p>
                    <button
                      type="button"
                      onClick={handleManualRefreshAllData}
                      disabled={isRefreshingData}
                      className="px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-xs sm:text-sm shadow-lg shadow-indigo-600/30 transition inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${isRefreshingData ? 'animate-spin' : ''}`} />
                      <span>{isRefreshingData ? 'جاري تحديث بيانات الطلاب...' : 'تحديث بيانات الطلاب'}</span>
                    </button>
                  </div>
                )}

                {/* Search Bar + Filter Tabs */}
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                  {/* Search Input */}
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearchQuery}
                      onChange={(e) => {
                        setStudentSearchQuery(e.target.value);
                        setVisibleStudentLimit(5000);
                      }}
                      placeholder="ابحث باسم الطالب أو البريد الإلكتروني..."
                      className="w-full pl-4 pr-10 py-2.5 rounded-2xl bg-slate-950/80 border border-slate-800 text-white placeholder-slate-500 text-xs font-bold focus:outline-none focus:border-indigo-500 transition"
                    />
                    {studentSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudentSearchQuery('');
                          setVisibleStudentLimit(5000);
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950/80 border border-slate-800 rounded-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('all');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        studentFilter === 'all'
                          ? 'bg-indigo-600 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="tabular-nums">
                        {`الكل (${Math.max(students.length, stableStudentCount)})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('unspecified');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        studentFilter === 'unspecified'
                          ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                          : 'text-amber-400/90 hover:text-amber-300'
                      }`}
                    >
                      <span>غير محدد</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-950/40 border border-amber-500/30">
                        {unspecifiedCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('active');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        studentFilter === 'active'
                          ? 'bg-emerald-600 text-white shadow-md'
                          : 'text-emerald-400 hover:text-emerald-300'
                      }`}
                    >
                      <span>نشط ومحدد</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-950/40 border border-emerald-500/30">
                        {activeCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('vip');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        studentFilter === 'vip'
                          ? 'bg-yellow-500 text-slate-950 shadow-md font-black'
                          : 'text-yellow-400 hover:text-yellow-300'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5 fill-current" />
                      <span>VIP ({vipCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('paused');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        studentFilter === 'paused'
                          ? 'bg-purple-600 text-white shadow-md'
                          : 'text-purple-400 hover:text-purple-300'
                      }`}
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>العداد موقوف ({pausedCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setStudentFilter('blocked');
                        setVisibleStudentLimit(5000);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                        studentFilter === 'blocked'
                          ? 'bg-rose-600 text-white shadow-md'
                          : 'text-rose-400 hover:text-rose-300'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>محظور ({blockedCount})</span>
                    </button>
                  </div>
                </div>

                {/* Students Table */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-3xl overflow-hidden shadow-inner">
                  <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs md:text-sm">
                    <thead className="bg-slate-800/80 text-slate-400 font-bold border-b border-slate-700/60">
                      <tr>
                        <th className="p-4">الطالب</th>
                        <th className="p-4">البريد الإلكتروني</th>
                        <th className="p-4">
                          <div className="flex items-center gap-1.5">
                            <span>كلمة المرور</span>
                            <button
                              type="button"
                              onClick={() => setShowAllPasswords(!showAllPasswords)}
                              className="text-[10px] px-2 py-0.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-amber-300 font-bold transition cursor-pointer"
                              title="إظهار / إخفاء كلمات المرور للجميع"
                            >
                              {showAllPasswords ? 'إخفاء الكل' : 'إظهار الكل'}
                            </button>
                          </div>
                        </th>
                        <th className="p-4">الكورسات المفعلة</th>
                        <th className="p-4 text-center">تفعيل كورس</th>
                        <th className="p-4">حالة الاشتراك والشريط</th>
                        <th className="p-4">التحكم بالاشتراك والعداد</th>
                        <th className="p-4">قفل المنصة على الطالب</th>
                        <th className="p-4 text-center">إجراءات الحساب</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="p-8 text-center text-slate-400 font-bold">
                            {students.length === 0
                              ? 'قم بالضغط على زر تحديث بيانات الطلاب لظهور الطلاب'
                              : 'لا يوجد طلاب يطابقون الفلتر أو البحث المحدد.'}
                          </td>
                        </tr>
                      ) : (
                        visibleStudents.map((st) => {
                          let daysLeft = 0;
                        let elapsedDays = 0;
                        if (st.subscriptionEndDate) {
                          const diffMs = new Date(st.subscriptionEndDate).getTime() - Date.now();
                          daysLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
                          elapsedDays = Math.max(0, (st.daysAllowed || 30) - daysLeft);
                        }

                        const isExpanded = expandedStudentId === st.id;
                        const studentWatchedIds = st.watchedVideoIds || [];
                        const tgAttemptKey = st.telegramId ? `tg_${String(st.telegramId).trim()}` : '';
                        const rawAttempts = [
                          ...(attemptsByUserId.get(st.id) || []),
                          ...(tgAttemptKey && tgAttemptKey !== st.id ? attemptsByUserId.get(tgAttemptKey) || [] : []),
                        ];
                        const studentAttempts = Array.from(
                          new Map(rawAttempts.map((a) => [a.id, a])).values()
                        );
                        const currentRedInput =
                          studentRedMessageInput[st.id] !== undefined
                            ? studentRedMessageInput[st.id]
                            : st.customRedMessage || '';

                        return (
                          <React.Fragment key={st.id}>
                            <tr className={`raad-list-row hover:bg-slate-800/40 transition ${isExpanded ? 'bg-slate-800/60 ring-1 ring-inset ring-amber-500/40' : ''}`}>
                              {/* Name & status badges with Expand Arrow ("سهم بجانب اسم كل طالب") */}
                              <td className="p-4">
                                <div className="font-bold text-white flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedStudentId(isExpanded ? null : st.id);
                                      if (studentRedMessageInput[st.id] === undefined && st.customRedMessage) {
                                        setStudentRedMessageInput((prev) => ({
                                          ...prev,
                                          [st.id]: st.customRedMessage || '',
                                        }));
                                      }
                                    }}
                                    className={`p-1.5 rounded-xl border transition cursor-pointer flex items-center justify-center shrink-0 ${
                                      isExpanded
                                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/30'
                                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-amber-400 hover:border-amber-500/50'
                                    }`}
                                    title={isExpanded ? 'إغلاق ملف الطالب' : 'فتح ملف إنجازات الطالب (الفيديوهات المشاهدة، الاختبارات والدرجات، التنبيه الأحمر، الشهادة)'}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4 stroke-[2.5]" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 stroke-[2.5]" />
                                    )}
                                  </button>
                                  <span className="text-sm">{st.name}</span>
                                  {st.customRedMessage && (
                                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold flex items-center gap-1 ${
                                      st.isRedMessageActive !== false
                                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                        : 'bg-slate-800 text-slate-400 border-slate-700'
                                    }`}>
                                      <AlertTriangle className={`w-3 h-3 ${st.isRedMessageActive !== false ? 'text-rose-400' : 'text-slate-400'}`} />
                                      <span>{st.isRedMessageActive !== false ? 'تنبيه أحمر (شغال 🟢)' : 'تنبيه أحمر (موقوف ⏸️)'}</span>
                                    </span>
                                  )}
                                  {st.isVip && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-300 border border-yellow-500/40 font-black flex items-center gap-1 shadow-sm shadow-yellow-500/20">
                                      <Crown className="w-3 h-3 text-yellow-400 fill-yellow-400" />
                                      VIP ماسي 👑
                                    </span>
                                  )}
                                  {st.isCounterPaused && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 font-black flex items-center gap-1">
                                      <Pause className="w-3 h-3 text-purple-400" />
                                      العداد موقوف ({st.pausedRemainingDays || 0} يوم)
                                    </span>
                                  )}
                                  {isStudentUnspecified(st) && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-black flex items-center gap-1">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping shrink-0" />
                                      غير محدد ⏳
                                    </span>
                                  )}
                                  {st.certificateIssued && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold flex items-center gap-1">
                                      <Award className="w-3 h-3 text-amber-400" />
                                      شهادة صادرة
                                    </span>
                                  )}
                                  {st.isUnlimited && !st.isVip && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1">
                                      <InfinityIcon className="w-3 h-3" />
                                      مفتوح دائم
                                    </span>
                                  )}
                                  {st.isIndividuallyWhitelisted && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                      مستثنى
                                    </span>
                                  )}
                                  {isStudentBlockedAfterReset(st) && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                      محظور ({st.blockedReason === 'maintenance' ? 'صيانة' : st.blockedReason === 'subscription' ? 'اشتراك' : 'مشرف'})
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400 block mt-0.5 mr-7">
                                  انضم: {new Date(st.createdAt).toLocaleDateString('ar-SA')}
                                </span>
                              </td>

                              {/* Email */}
                              <td className="p-4 text-slate-300 font-mono text-xs">{st.email}</td>

                              {/* Password with View Toggle: "مشاهدة كلمة مرور حساب كل طالب" */}
                              <td className="p-4">
                                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-amber-300 bg-slate-800/80 px-2.5 py-1 rounded-xl border border-slate-700/60 w-fit">
                                  <span>
                                    {visiblePasswords[st.id] || showAllPasswords
                                      ? st.password || 'لا توجد'
                                      : '••••••••'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVisiblePasswords((prev) => ({
                                        ...prev,
                                        [st.id]: !prev[st.id],
                                      }))
                                    }
                                    className="p-1 hover:text-white text-slate-400 transition cursor-pointer"
                                    title="إظهار / إخفاء كلمة المرور"
                                  >
                                    {visiblePasswords[st.id] || showAllPasswords ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>

                              {/* Enrolled Courses Badges */}
                              <td className="p-4">
                                <div className="flex flex-wrap gap-1 max-w-[180px]">
                                  {st.enrolledCourseIds && st.enrolledCourseIds.length > 0 ? (
                                    Array.from(new Set(st.enrolledCourseIds.filter(Boolean))).map((cId) => {
                                      const cObj = courses.find((c) => c.id === cId);
                                      return (
                                        <span
                                          key={cId}
                                          className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                                        >
                                          {cObj ? cObj.title : cId}
                                        </span>
                                      );
                                    })
                                  ) : (
                                    <span className="text-[11px] text-slate-500 font-bold">لا يوجد</span>
                                  )}
                                </div>
                              </td>

                              {/* Course Activation Button */}
                              <td className="p-4 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleOpenCourseActivationModal(st)}
                                  className="px-3.5 py-1.5 text-xs font-black rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md shadow-emerald-600/25 transition flex items-center justify-center gap-1.5 cursor-pointer mx-auto"
                                  title="تفعيل كورس لهذا الطالب وفتح المنصة له"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>تفعيل</span>
                                </button>
                              </td>

                              {/* Subscription Days Status */}
                              <td className="p-4">
                                {st.isVip ? (
                                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-yellow-500/15 border border-yellow-500/30 text-yellow-300 font-black text-xs w-fit">
                                    <Crown className="w-4 h-4 text-yellow-400 fill-yellow-400" />
                                    <span>حساب VIP ماسي (وصول دائم)</span>
                                  </div>
                                ) : st.isCounterPaused ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-300 font-bold text-xs w-fit">
                                      <Pause className="w-3.5 h-3.5" />
                                      <span>العداد موقوف مؤقتاً</span>
                                    </div>
                                    <span className="text-[11px] text-purple-200 block font-bold">
                                      الأيام المحفوظة: {st.pausedRemainingDays || 0} يوم
                                    </span>
                                  </div>
                                ) : isStudentUnspecified(st) ? (
                                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-xs w-fit">
                                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                                    <span>غير محدد (بانتظار تحديد الأيام)</span>
                                  </div>
                                ) : st.isUnlimited ? (
                                  <span className="text-emerald-400 font-bold text-xs flex items-center gap-1">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    المنصة مفتوحة بدون قيود (إلغاء اشتراك)
                                  </span>
                                ) : st.daysAllowed ? (
                                  <div className="space-y-1 max-w-xs">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="font-bold text-white">اليوم {elapsedDays} من {st.daysAllowed} يوم</span>
                                      <span className="text-slate-400">{daysLeft} يوم متبقي</span>
                                    </div>
                                    <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all ${
                                          elapsedDays / st.daysAllowed < 0.35
                                            ? 'bg-blue-500 shadow-sm shadow-blue-500/50'
                                            : elapsedDays / st.daysAllowed < 0.65
                                            ? 'bg-indigo-500'
                                            : elapsedDays / st.daysAllowed < 0.85
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500 animate-pulse'
                                        }`}
                                        style={{ width: `${Math.min(100, Math.max(5, (elapsedDays / st.daysAllowed) * 100))}%` }}
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-amber-400/90 text-xs font-bold bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-500/20">
                                    غير محدد ⏳
                                  </span>
                                )}
                              </td>

                              {/* Controls: Days picker, Pause counter, VIP toggle, Reset */}
                              <td className="p-4">
                                <div className="flex flex-col gap-1.5 min-w-[170px]">
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStudentForDaysModal(st);
                                        setSelectedDaysAmount(st.daysAllowed || 30);
                                      }}
                                      className="px-2.5 py-1 text-xs font-bold rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 transition flex items-center gap-1 cursor-pointer"
                                      title="تحديد أيام الاشتراك (7، 15، شهر، شهرين، سنة، مخصص)"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                      <span>تحديد الأيام</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleTogglePauseCounter(st)}
                                      className={`px-2.5 py-1 text-xs font-bold rounded-xl border transition flex items-center gap-1 cursor-pointer ${
                                        st.isCounterPaused
                                          ? 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400 shadow-sm shadow-purple-600/30'
                                          : 'bg-slate-800 hover:bg-purple-600/20 text-slate-300 hover:text-purple-300 border-slate-700'
                                      }`}
                                      title={st.isCounterPaused ? 'استئناف تشغيل العداد وإرجاعه' : 'قفل وتجميد العداد وحفظ الأيام المتبقية'}
                                    >
                                      {st.isCounterPaused ? (
                                        <>
                                          <Play className="w-3 h-3 fill-current" />
                                          <span>استئناف</span>
                                        </>
                                      ) : (
                                        <>
                                          <Pause className="w-3 h-3" />
                                          <span>قفل العداد</span>
                                        </>
                                      )}
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleVip(st)}
                                      className={`px-2 py-0.5 text-[11px] font-black rounded-lg border transition flex items-center gap-1 cursor-pointer ${
                                        st.isVip
                                          ? 'bg-yellow-500 text-slate-950 border-yellow-400 shadow-xs'
                                          : 'bg-slate-800 hover:bg-yellow-500/20 text-yellow-400 border-slate-700'
                                      }`}
                                      title={st.isVip ? 'إلغاء وضع VIP' : 'ترقية سريعة لحساب VIP ماسي'}
                                    >
                                      <Crown className="w-3 h-3" />
                                      <span>{st.isVip ? 'إلغاء VIP' : 'ترقية VIP 👑'}</span>
                                    </button>

                                    {!isStudentUnspecified(st) && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetToUnspecified(st.id, st.name)}
                                        className="px-2 py-0.5 text-[10px] font-bold rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-700 transition cursor-pointer"
                                        title="إعادة الحساب لحالة غير محدد"
                                      >
                                        إعادة لغير محدد ⏳
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Selective Individual Lock / Exempt / Unblock Buttons */}
                              <td className="p-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  {isStudentBlockedAfterReset(st) ? (
                                    <button
                                      type="button"
                                      onClick={() => handleUnblockStudent(st.id)}
                                      className="px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Unlock className="w-3.5 h-3.5" />
                                      <span>فك القفل</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStudentForBlockModal(st);
                                        setBlockReasonType(st.blockedReason || 'supervisor');
                                        setBlockCustomMessage(st.blockedCustomMessage || '');
                                      }}
                                      className="px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 border border-slate-700 hover:border-rose-500/40 transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                      <span>قفل المنصة عليه</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleToggleStudentWhitelist(st)}
                                    className={`px-2.5 py-1.5 text-[11px] font-bold rounded-xl border transition cursor-pointer whitespace-nowrap ${
                                      st.isIndividuallyWhitelisted
                                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-emerald-300 hover:border-emerald-500/40'
                                    }`}
                                    title="استثناء الطالب من القفل العام وفتح المنصة له"
                                  >
                                    {st.isIndividuallyWhitelisted ? 'فك الاستثناء (مستثنى)' : 'استثناء من القفل'}
                                  </button>
                                </div>
                              </td>

                              {/* Deletion */}
                              <td className="p-4 text-center">
                                <button
                                  type="button"
                                  onClick={() => setDeletingStudent(st)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/35 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                                  title="حذف الحساب نهائياً أو تصفيره"
                                >
                                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>حذف الحساب نهائياً</span>
                                </button>
                              </td>
                            </tr>

                            {/* ================= EXPANDED STUDENT DOSSIER ================= */}
                            {isExpanded && (
                              <tr className="bg-slate-950/90 border-b-2 border-amber-500/40 animate-in fade-in duration-150">
                                <td colSpan={9} className="p-4 sm:p-6 md:p-8">
                                  <div className="space-y-6">
                                    {/* Dossier Header */}
                                    <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-slate-900 border border-slate-800">
                                      <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-xl">
                                          🎓
                                        </div>
                                        <div>
                                          <h4 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                                            <span>ملف إنجازات وتفاصيل الطالب:</span>
                                            <span className="text-amber-400">{st.name}</span>
                                          </h4>
                                          <p className="text-xs text-slate-400 mt-0.5">
                                            البريد: {st.email} | الفيديوهات المشاهدة: ({studentWatchedIds.length}) | الاختبارات المحلولة: ({studentAttempts.length})
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setNotifTargetUserId(st.id);
                                            setActiveTab('announcement');
                                          }}
                                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 text-xs font-bold transition cursor-pointer"
                                        >
                                          <Bell className="w-3.5 h-3.5" />
                                          <span>إرسال إشعار خاص</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setExpandedStudentId(null)}
                                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer"
                                        >
                                          <span>إغلاق الملف</span>
                                          <X className="w-4 h-4" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* 4 Cards Grid */}
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                      {/* Panel 1: Watched Videos */}
                                      <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-white font-black text-sm">
                                            <Video className="w-4 h-4 text-blue-400" />
                                            <span>الفيديوهات التي شاهدها الطالب</span>
                                          </div>
                                          <span className="text-xs font-black px-2.5 py-1 rounded-xl bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                            {studentWatchedIds.length} فيديو مؤكد
                                          </span>
                                        </div>

                                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                          {studentWatchedIds.length === 0 ? (
                                            <div className="p-6 text-center text-xs text-slate-500 bg-slate-950/50 rounded-2xl border border-slate-800">
                                              لم يقم الطالب بتأكيد مشاهدة أي فيديو حتى الآن.
                                            </div>
                                          ) : (
                                            studentWatchedIds.map((vId, idx) => {
                                              const itemObj = items.find((i) => i.id === vId);
                                              const vidTitle = itemObj?.title || `فيديو تعليمي #${vId.slice(0, 8)}`;
                                              return (
                                                <div
                                                  key={`${vId}-${idx}`}
                                                  className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between gap-3 text-xs"
                                                >
                                                  <div className="flex items-center gap-2.5 truncate">
                                                    <span className="w-6 h-6 rounded-lg bg-blue-500/20 text-blue-300 text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                                                      {idx + 1}
                                                    </span>
                                                    <span className="font-bold text-white truncate">{vidTitle}</span>
                                                  </div>
                                                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-black shrink-0 flex items-center gap-1">
                                                    <CheckCircle2 className="w-3 h-3" />
                                                    تمت المشاهدة
                                                  </span>
                                                </div>
                                              );
                                            })
                                          )}
                                        </div>
                                      </div>

                                      {/* Panel 2: Solved Exams & Scores & Correct/Wrong Counts */}
                                      <div className="p-5 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-white font-black text-sm">
                                            <Award className="w-4 h-4 text-amber-400" />
                                            <span>الاختبارات التي حلها ودرجاته والأسئلة</span>
                                          </div>
                                          <span className="text-xs font-black px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                            {studentAttempts.length} اختبار محلول
                                          </span>
                                        </div>

                                        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                                          {studentAttempts.length === 0 ? (
                                            <div className="p-6 text-center text-xs text-slate-500 bg-slate-950/50 rounded-2xl border border-slate-800">
                                              لم يقم هذا الطالب بحل أي اختبار حتى الآن.
                                            </div>
                                          ) : (
                                            studentAttempts.map((attempt, aIdx) => {
                                              const wrongCount = Math.max(0, attempt.totalQuestions - attempt.score);
                                              const isPass = attempt.percentage >= (attempt.targetPercentage || 80);

                                              return (
                                                <div
                                                  key={attempt.id || `att-${aIdx}`}
                                                  className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-2 text-xs"
                                                >
                                                  <div className="flex items-center justify-between gap-2">
                                                    <div className="font-bold text-white text-xs truncate">
                                                      {attempt.examTitle || 'اختبار تقييمي'}
                                                    </div>
                                                    <div
                                                      className={`px-2.5 py-0.5 rounded-lg font-black text-xs shrink-0 ${
                                                        isPass
                                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                                      }`}
                                                    >
                                                      %{attempt.percentage}
                                                    </div>
                                                  </div>

                                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-800/60">
                                                    <div className="flex items-center gap-3">
                                                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                                                        <CheckCircle2 className="w-3 h-3" />
                                                        صح: {attempt.score}
                                                      </span>
                                                      <span className="text-rose-400 font-bold flex items-center gap-1">
                                                        <XCircle className="w-3 h-3" />
                                                        خطأ: {wrongCount}
                                                      </span>
                                                      <span className="text-slate-400">
                                                        الإجمالي: {attempt.totalQuestions}
                                                      </span>
                                                    </div>
                                                    <span className="text-slate-500 text-[10px]">
                                                      {attempt.createdAt ? new Date(attempt.createdAt).toLocaleDateString('ar-SA') : ''}
                                                    </span>
                                                  </div>
                                                </div>
                                              );
                                            })
                                          )}
                                        </div>
                                      </div>

                                      {/* Panel 3: Custom Red Message for this Student */}
                                      <div className="p-5 rounded-3xl bg-slate-900/90 border border-rose-500/30 space-y-4">
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-rose-400 font-black text-sm">
                                            <AlertTriangle className="w-4 h-4" />
                                            <span>رسالة مخصصة تظهر للطالب باللون الأحمر 🚨</span>
                                          </div>
                                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold">
                                            تنبيه فردي للطالب
                                          </span>
                                        </div>

                                        <p className="text-xs text-slate-400 leading-relaxed">
                                          اكتب تنبيهاً مخصصاً لهذا الطالب وسيظهر له فورياً بشريط أحمر بارز وتحذيري أعلى منصته وبداية حسابه:
                                        </p>

                                        <textarea
                                          rows={3}
                                          value={currentRedInput}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setStudentRedMessageInput((prev) => ({
                                              ...prev,
                                              [st.id]: val,
                                            }));
                                          }}
                                          placeholder="مثال: عزيزي الطالب، يرجى استكمال حل اختبار قسم التناظر قبل نهاية الأسبوع للاستمرار بالدورة..."
                                          className="w-full p-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                                        />

                                        {/* Live Preview Box if message exists */}
                                        {currentRedInput.trim() && (
                                          <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
                                            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                            <div>
                                              <span className="font-black text-rose-300 block mb-0.5">معاينة الرسالة كما ستظهر للطالب باللون الأحمر:</span>
                                              <p className="text-rose-100 font-semibold">{currentRedInput}</p>
                                            </div>
                                          </div>
                                        )}

                                        {/* Status Badge & Indicator */}
                                        {st.customRedMessage && (
                                          <div className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                                            <span className="text-slate-400 font-bold">حالة التنبيه في حساب الطالب:</span>
                                            {st.isRedMessageActive !== false ? (
                                              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                                                <span>شغال ونشط حالياً في حسابه 🟢</span>
                                              </span>
                                            ) : (
                                              <span className="px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                                                <span>موقوف مؤقتاً ومخفي عن الطالب ⏸️</span>
                                              </span>
                                            )}
                                          </div>
                                        )}

                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                          <button
                                            type="button"
                                            disabled={isSavingRedMessage[st.id]}
                                            onClick={() => handleSaveCustomRedMessage(st.id, currentRedInput)}
                                            className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs shadow-lg shadow-rose-600/30 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                          >
                                            {isSavingRedMessage[st.id] ? (
                                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <Send className="w-3.5 h-3.5" />
                                            )}
                                            <span>حفظ وتفعيل التنبيه الأحمر 🚨</span>
                                          </button>

                                          {st.customRedMessage && (
                                            <>
                                              {/* Pause or Resume Toggle */}
                                              <button
                                                type="button"
                                                disabled={isSavingRedMessage[st.id]}
                                                onClick={() => handleToggleRedMessageActive(st.id, st.isRedMessageActive !== false)}
                                                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                                                  st.isRedMessageActive !== false
                                                    ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                                                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                                                }`}
                                                title={st.isRedMessageActive !== false ? 'إيقاف عرض التنبيه مؤقتاً عند الطالب' : 'إعادة تشغيل وعرض التنبيه عند الطالب'}
                                              >
                                                {st.isRedMessageActive !== false ? (
                                                  <>
                                                   <Pause className="w-3.5 h-3.5 text-amber-400" />
                                                   <span>إيقاف التنبيه ⏸️</span>
                                                  </>
                                                ) : (
                                                  <>
                                                   <Play className="w-3.5 h-3.5 text-emerald-400 fill-current" />
                                                   <span>تشغيل التنبيه 🟢</span>
                                                  </>
                                                )}
                                              </button>

                                              {/* Delete Red Message Permanently */}
                                              <button
                                                type="button"
                                                disabled={isSavingRedMessage[st.id]}
                                                onClick={() => {
                                                  setDeleteTarget({
                                                    type: 'red_message',
                                                    id: st.id,
                                                    title: `التنبيه الأحمر للطالب (${st.name})`,
                                                    subtitle: 'سيتم حذف رسالة التنبيه الأحمر نهائياً من حساب الطالب ولن تظهر له بعد الآن.',
                                                  });
                                                }}
                                                className="py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                                                title="حذف التنبيه نهائياً من حساب الطالب"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>حذف الرسالة 🗑️</span>
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      {/* Panel 4: Certificate Issuance */}
                                      <div className="p-5 rounded-3xl bg-slate-900/90 border border-amber-500/30 space-y-4">
                                        <div className="flex items-center justify-between">
                                          <div className="flex items-center gap-2 text-amber-400 font-black text-sm">
                                            <Award className="w-4 h-4" />
                                            <span>إصدار شهادة إتمام وتفوق رسمية 📜</span>
                                          </div>
                                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                                            تصميم ملكي شيك
                                          </span>
                                        </div>

                                        <p className="text-xs text-slate-400 leading-relaxed">
                                          يمكنك إصدار شهادة شيك وموثقة للطالب باسمه المسجل في المنصة (<strong className="text-white">{st.name}</strong>) متضمنة شعار المنصة وتوقيع المشرف مع إمكانية الطباعة والحفظ PDF.
                                        </p>

                                        {st.certificateIssued ? (
                                          <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-950/40 to-slate-950 border border-amber-500/40 space-y-3">
                                            <div className="flex items-center justify-between">
                                              <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                                                <Award className="w-4 h-4 text-amber-400" />
                                                شهادة صادرة ومثبتة بحساب الطالب ✓
                                              </span>
                                              <span className="text-[10px] text-slate-400 font-mono">
                                                {st.certificateIssued.serialNumber}
                                              </span>
                                            </div>

                                            <div className="text-xs text-slate-300 space-y-1">
                                              <div>الكورس: <strong className="text-white">{st.certificateIssued.courseTitle}</strong></div>
                                              <div>التقدير: <span className="text-emerald-400 font-bold">{st.certificateIssued.gradeText}</span></div>
                                              <div>تاريخ الإصدار: {st.certificateIssued.issueDate}</div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                              <button
                                                type="button"
                                                onClick={() => setPreviewCertModalData(st.certificateIssued || null)}
                                                className="flex-1 min-w-[150px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
                                              >
                                                <Printer className="w-3.5 h-3.5" />
                                                <span>معاينة وطباعة الشهادة 📜</span>
                                              </button>

                                              <button
                                                type="button"
                                                onClick={() => handleOpenIssueCertModal(st)}
                                                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer"
                                                title="تعديل بيانات الشهادة"
                                              >
                                                تعديل
                                              </button>

                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setDeleteTarget({
                                                    type: 'certificate',
                                                    id: st.id,
                                                    title: `شهادة الطالب (${st.name})`,
                                                    subtitle: 'سيتم حذف وإلغاء الشهادة من حساب الطالب نهائياً وستختفي من ملفه.',
                                                    student: st,
                                                  });
                                                }}
                                                className="py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                                                title="حذف وإلغاء الشهادة من عند الطالب"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>حذف الشهادة 🗑️</span>
                                              </button>
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
                                            <p className="text-xs text-slate-400">
                                              لم يتم إصدار شهادة لهذا الطالب بعد. اضغط الزر أدناه لتعبئة وإصدار الشهادة فوراً:
                                            </p>
                                            <button
                                              type="button"
                                              onClick={() => handleOpenIssueCertModal(st)}
                                              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 transition flex items-center justify-center gap-2 cursor-pointer"
                                            >
                                              <Award className="w-4 h-4" />
                                              <span>إصدار شهادة تفوق معتمدة للطالب ({st.name}) 🎓</span>
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {filteredStudents.length > visibleStudents.length && (
                <div className="p-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900/60">
                  <span className="text-xs font-bold text-slate-400 tabular-nums">
                    عرض {visibleStudents.length} من أصل {filteredStudents.length} طالب
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleStudentLimit((prev) => prev + 40)}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                    >
                      عرض 40 طالب إضافي
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleStudentLimit(filteredStudents.length)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      عرض الكل ({filteredStudents.length})
                    </button>
                  </div>
                </div>
              )}
                  </div>
              </section>

              {students.length === 0 &&
                (studentsQuotaBlockedNotice ||
                  (isQuotaExceededActive() && !adminStudentsSyncedThisSession)) && (
                <div className="rounded-3xl border-2 border-amber-500/45 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 p-6 sm:p-8 text-center shadow-xl">
                  <p className="text-lg sm:text-xl md:text-2xl font-black text-amber-300 leading-relaxed">
                    استنى لحد أما الساعة 11 الظهر أو لحد ما الحصة المجانية تتجدد وبعد كده هتشوف حسابات الطلاب
                  </p>
                </div>
              )}
            </div>
          );
        })()}

        {/* ================= TAB 2: PLATFORM LOCK ================= */}
        {activeTab === 'platform_lock' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div>
              <h2 className="text-xl md:text-2xl font-black text-white">قفل المنصة العام والصيانة والتواصل</h2>
              <p className="text-xs text-slate-400 mt-1">
                يمكنك تفعيل أو إيقاف القفل مباشرة بضغطة واحدة، أو اختيار طريقة القفل وشكل الشاشة مع حفظ فوري موفر للقراءات والكتابات
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              {/* Lock Toggle (RTL-safe instant switch + status badge) */}
              <div
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border transition ${
                  lockSettings.isPlatformLocked
                    ? 'bg-rose-950/35 border-rose-500/40'
                    : 'bg-slate-800/60 border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  {lockSettings.isPlatformLocked ? (
                    <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400 shrink-0">
                      <Lock className="w-6 h-6" />
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 shrink-0">
                      <Unlock className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-white">
                        حالة المنصة: {lockSettings.isPlatformLocked ? 'مقفلة حالياً' : 'مفتوحة للجميع'}
                      </h3>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                          lockSettings.isPlatformLocked
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                        }`}
                      >
                        {lockSettings.isPlatformLocked ? 'مقفلة 🔒' : 'مفتوحة 🔓'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {lockSettings.isPlatformLocked
                        ? 'المنصة مغلقة فوراً أمام جميع الطلاب والزوار بدون أي استثناء حتى فتحها من هنا'
                        : 'المنصة متاحة لجميع الطلاب المشتركين (الضغط على الزر يطبق القفل فوراً)'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    disabled={isSavingLockToggle}
                    onClick={() => void handleTogglePlatformLockInstant()}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                      lockSettings.isPlatformLocked
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/40 shadow-md shadow-emerald-600/20'
                        : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400/40 shadow-md shadow-rose-600/20'
                    } ${isSavingLockToggle ? 'opacity-60 cursor-wait' : ''}`}
                  >
                    {lockSettings.isPlatformLocked ? 'فتح المنصة الآن' : 'قفل المنصة الآن'}
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockSettings.isPlatformLocked}
                    aria-label={lockSettings.isPlatformLocked ? 'فتح المنصة' : 'قفل المنصة'}
                    disabled={isSavingLockToggle}
                    onClick={() => void handleTogglePlatformLockInstant()}
                    dir="ltr"
                    className={`relative inline-flex h-7 w-14 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                      lockSettings.isPlatformLocked
                        ? 'bg-rose-600 border-rose-400/60'
                        : 'bg-slate-700 border-slate-600'
                    } ${isSavingLockToggle ? 'opacity-60 cursor-wait' : ''}`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
                        lockSettings.isPlatformLocked ? 'translate-x-8' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Lock Reason & Method Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">اختيار طريقة القفل:</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSelectLockMethod('maintenance', lockSettings.maintenanceStyle)}
                    className={`p-4 rounded-2xl border text-xs md:text-sm font-bold text-center transition flex flex-col items-center gap-2 cursor-pointer ${
                      lockSettings.lockReason === 'maintenance'
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-md'
                        : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:text-white hover:border-slate-500'
                    }`}
                  >
                    <Wrench className="w-6 h-6 text-amber-400" />
                    <span>🛠️ بداعي الصيانة والتحديث (أو شاشة 404)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSelectLockMethod('subscription')}
                    className={`p-4 rounded-2xl border text-xs md:text-sm font-bold text-center transition flex flex-col items-center gap-2 cursor-pointer ${
                      lockSettings.lockReason === 'subscription'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md'
                        : 'bg-slate-800/40 border-slate-700 text-slate-400 hover:text-white hover:border-slate-500'
                    }`}
                  >
                    <MessageCircle className="w-6 h-6 text-emerald-400" />
                    <span>💬 بداعي تفعيل وانتهاء الاشتراك (مع علامة واتساب)</span>
                  </button>
                </div>
              </div>

              {/* Conditional Content based on lock reason */}
              {lockSettings.lockReason === 'maintenance' ? (
                <div className="space-y-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-amber-300">
                      شكل شاشة الصيانة التي تظهر للطلاب والزوار:
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => void handleSelectLockMethod('maintenance', 'normal')}
                        className={`p-3.5 rounded-xl border text-right transition flex flex-col gap-1 cursor-pointer ${
                          lockSettings.maintenanceStyle !== 'not_found'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100 shadow-md'
                            : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs md:text-sm font-black">🛠️ الشكل العادي المنظم</span>
                          {lockSettings.maintenanceStyle !== 'not_found' && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/30 text-amber-200 font-bold">
                              مفعّل
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 leading-relaxed">
                          الواجهة المنظمة الافتراضية بشعار المنصة وأيقونة الصيانة وأزرار التواصل.
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSelectLockMethod('maintenance', 'not_found')}
                        className={`p-3.5 rounded-xl border text-right transition flex flex-col gap-1 cursor-pointer ${
                          lockSettings.maintenanceStyle === 'not_found'
                            ? 'bg-white text-slate-900 border-amber-400 shadow-md'
                            : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs md:text-sm font-black font-mono">404 Not Found</span>
                          {lockSettings.maintenanceStyle === 'not_found' && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                              مفعّل
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] leading-relaxed ${
                            lockSettings.maintenanceStyle === 'not_found' ? 'text-slate-600' : 'text-slate-400'
                          }`}
                        >
                          شاشة 404 الكلاسيكية بخلفية بيضاء وعبارة Not Found دون إظهار جملة الصيانة.
                        </span>
                      </button>
                    </div>
                  </div>

                  {lockSettings.maintenanceStyle !== 'not_found' && (
                    <>
                      <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
                        <Wrench className="w-4 h-4" />
                        <span>رسالة الصيانة التي ستظهر للطالب في الشاشة العادية:</span>
                      </div>
                      <textarea
                        rows={3}
                        value={lockSettings.maintenanceMessage}
                        onChange={(e) => {
                          const val = e.target.value;
                          lockDraftDirtyRef.current = true;
                          setLockSettings((prev) => ({ ...prev, maintenanceMessage: val }));
                        }}
                        className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                        placeholder="اكتب رسالة الصيانة هنا..."
                      />
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-3 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
                    <MessageCircle className="w-4 h-4" />
                    <span>رسالة تفعيل وانتهاء الاشتراك:</span>
                  </div>
                  <textarea
                    rows={3}
                    value={lockSettings.subscriptionMessage}
                    onChange={(e) => {
                      const val = e.target.value;
                      lockDraftDirtyRef.current = true;
                      setLockSettings((prev) => ({ ...prev, subscriptionMessage: val }));
                    }}
                    className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-emerald-500"
                    placeholder="رسالة انتهاء وتفعيل الاشتراك..."
                  />
                </div>
              )}

              {/* Dedicated Card for WhatsApp & Telegram Supervisor Contacts (shows in ALL lock cases) */}
              <div className="space-y-4 p-5 rounded-2xl bg-slate-800/60 border border-slate-700">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-white font-bold text-xs md:text-sm">
                    <MessageCircle className="w-4 h-4 text-emerald-400" />
                    <span>بيانات التواصل مع المشرف (تظهر تلقائياً للطلاب في جميع حالات القفل والصيانة وانتهاء الاشتراك)</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                    واتساب + تليجرام ⚡
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>رقم الواتساب للتواصل (مع الرمز الدولي مثل 966500000000 أو 2010...):</span>
                    </label>
                    <input
                      type="text"
                      value={lockSettings.whatsappNumber}
                      onChange={(e) => {
                        const val = e.target.value;
                        lockDraftDirtyRef.current = true;
                        setLockSettings((prev) => ({ ...prev, whatsappNumber: val }));
                      }}
                      placeholder="966500000000"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-emerald-500"
                    />
                    <span className="text-[10px] text-slate-400 block">
                      سيتم إنشاء رابط واتساب مباشر wa.me يتيح للطالب إرسال رسالة فورية للمشرف
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5" />
                      <span>يوزر التليجرام للتواصل (مثال: @raad_manager أو raad_manager):</span>
                    </label>
                    <input
                      type="text"
                      value={lockSettings.telegramUsername}
                      onChange={(e) => {
                        const val = e.target.value;
                        lockDraftDirtyRef.current = true;
                        setLockSettings((prev) => ({ ...prev, telegramUsername: val }));
                      }}
                      placeholder="@raad_manager"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-sky-500"
                    />
                    <span className="text-[10px] text-slate-400 block">
                      سيتم إنشاء رابط تليجرام مباشر t.me يتيح للطالب فتح محادثة المشرف مباشرة
                    </span>
                  </div>
                </div>

                {/* رابط جروب أو بوت تجارب المتفوقين (يظهر في الفوتر) */}
                <div className="pt-3 border-t border-slate-700/70 space-y-1.5">
                  <label className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>رابط جروب أو بوت «تجارب المتفوقين» (يفتح من الفوتر مباشرة):</span>
                  </label>
                  <div className="flex flex-col sm:flex-row items-center gap-2">
                    <input
                      type="url"
                      value={lockSettings.topAchieversUrl || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        lockDraftDirtyRef.current = true;
                        setLockSettings((prev) => ({ ...prev, topAchieversUrl: val }));
                        setFeaturesState((prev) => ({ ...prev, topAchieversUrl: val }));
                      }}
                      placeholder="https://t.me/raad_top_achievers"
                      className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-amber-500"
                    />
                    {lockSettings.topAchieversUrl && (
                      <a
                        href={lockSettings.topAchieversUrl.startsWith('http') ? lockSettings.topAchieversUrl : `https://t.me/${lockSettings.topAchieversUrl.replace(/^@/, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>تجربة الرابط</span>
                      </a>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 block">
                    عند ضغط الطالب على «تجارب المتفوقين» في الفوتر سيفتح هذا الرابط مباشرة.
                  </span>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={handleSaveLock}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs md:text-sm transition shadow-lg shadow-rose-600/25 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ الآن (إعدادات القفل)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: NOTIFICATIONS & ANNOUNCEMENT ================= */}
        {activeTab === 'announcement' && (() => {
          const sortedAdminNotifications = sortPlatformNotifications(notificationsList);
          const previewPalette = getNotificationColorMeta(notifColor);
          return (
            <div className="max-w-4xl mx-auto space-y-8">
              {/* Section 1: Multi-message Colored Notifications Center */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl md:text-2xl font-black text-white">
                    إشعارات الطلاب الملونة (زر الإشعارات)
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    ارفع رسائل بألوان مختلفة لتظهر للطلاب داخل زر الإشعارات بجانب الوضع الليلي/النهاري، مع إمكانية التثبيت والحذف في أي وقت
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-7 space-y-5 shadow-xl">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300">
                        عنوان الرسالة (اختياري):
                      </label>
                      <input
                        type="text"
                        value={notifTitle}
                        onChange={(e) => setNotifTitle(e.target.value)}
                        placeholder="مثال: موعد المحاضرة المباشرة / تحديث هام"
                        className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-sky-500"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300">
                        تثبيت الرسالة للطلاب:
                      </label>
                      <label className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-slate-800/80 border border-slate-700 cursor-pointer">
                        <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                          <Pin className="w-4 h-4 text-amber-400" />
                          <span>تثبيت الرسالة في أعلى زر الإشعارات</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={notifPinned}
                          onChange={(e) => setNotifPinned(e.target.checked)}
                          className="w-4 h-4 accent-amber-500 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300">
                        توجيه الإشعار إلى طالب:
                      </label>
                      <select
                        value={notifTargetUserId}
                        onChange={(e) => setNotifTargetUserId(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-sky-500 cursor-pointer"
                      >
                        <option value="">جميع الطلاب (إشعار عام للمنصة)</option>
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            طالب محدد: {st.name} ({st.email || (st.telegramUsername ? `@${st.telegramUsername}` : st.id)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300">
                        توجيه الإشعار إلى الكورس:
                      </label>
                      <select
                        value={notifTargetCourseId}
                        onChange={(e) => setNotifTargetCourseId(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-sky-500 cursor-pointer"
                      >
                        <option value="all">لكل المنصة (جميع الكورسات)</option>
                        {courses.map((course) => (
                          <option key={course.id} value={course.id}>
                            كورس محدد: {course.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">
                      نص الرسالة للطلاب:
                    </label>
                    <textarea
                      rows={3}
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="اكتب رسالتك هنا لتظهر لجميع الطلاب فوراً..."
                      className="w-full p-3.5 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">
                      اختر لون الرسالة:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                      {(Object.keys(NOTIFICATION_COLOR_STYLES) as NotificationColor[]).map((colorKey) => {
                        const meta = NOTIFICATION_COLOR_STYLES[colorKey];
                        const isSelected = notifColor === colorKey;
                        return (
                          <button
                            key={colorKey}
                            type="button"
                            onClick={() => setNotifColor(colorKey)}
                            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                              isSelected
                                ? `${meta.cardDark} ring-2 ring-white/80`
                                : 'bg-slate-800/50 border-slate-700 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${meta.swatchBg}`} />
                            <span className="truncate">{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Preview */}
                  {notifMessage.trim() && (
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold text-slate-400">
                        معاينة شكل الرسالة عند الطالب:
                      </span>
                      <div className={`rounded-2xl border p-3.5 space-y-1.5 ${previewPalette.cardDark}`}>
                        <div className="flex items-center justify-between gap-2">
                          <strong className={`text-xs sm:text-sm font-extrabold ${previewPalette.titleDark}`}>
                            {notifTitle.trim() || 'رسالة من الإدارة'}
                          </strong>
                          {notifPinned && (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${previewPalette.pinBadgeDark}`}>
                              <Pin className="w-3 h-3" />
                              <span>مثبت</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {notifMessage}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCreateNotification}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs md:text-sm transition shadow-lg shadow-sky-600/25 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>حفظ الآن ونشر الإشعار للطلاب</span>
                    </button>
                  </div>
                </div>

                {/* Published Notifications List */}
                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                      <Bell className="w-4 h-4 text-sky-400" />
                      <span>الرسائل المنشورة للطلاب ({sortedAdminNotifications.length})</span>
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      الرسائل المثبتة تظهر أولاً وبشارة تثبيت داخل زر الإشعارات
                    </span>
                  </div>

                  {sortedAdminNotifications.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-700 text-center text-xs text-slate-400">
                      لم يتم رفع أي رسائل إشعارات بعد. اكتب رسالتك في الأعلى واختر لونها لنشرها فوراً للطلاب.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sortedAdminNotifications.map((item) => {
                        const palette = getNotificationColorMeta(item.color);
                        return (
                          <div
                            key={item.id}
                            className={`rounded-2xl border p-4 space-y-3 ${palette.cardDark}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <strong className={`text-sm font-extrabold ${palette.titleDark}`}>
                                    {item.title && item.title.trim() ? item.title : 'رسالة من الإدارة'}
                                  </strong>
                                  {item.targetUserId && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-amber-500/20 text-amber-200 border-amber-400/40 text-[10px] font-bold">
                                      خاص: {item.targetStudentName || item.targetUserId}
                                    </span>
                                  )}
                                  {item.targetCourseId && item.targetCourseId !== 'all' && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-sky-500/20 text-sky-200 border-sky-400/40 text-[10px] font-bold">
                                      كورس: {item.targetCourseTitle || item.targetCourseId}
                                    </span>
                                  )}
                                  {item.isPinned && (
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${palette.pinBadgeDark}`}>
                                      <Pin className="w-3 h-3" />
                                      <span>مثبتة</span>
                                    </span>
                                  )}
                                  <span className="text-[10px] opacity-70 tabular-nums">
                                    {item.createdAt
                                      ? new Date(item.createdAt).toLocaleString('ar-SA')
                                      : ''}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                                  {item.message}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleTogglePinNotification(item.id)}
                                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                    item.isPinned
                                      ? 'bg-amber-500/25 border-amber-400 text-amber-200 hover:bg-amber-500/35'
                                      : 'bg-slate-900/60 border-white/20 text-slate-200 hover:bg-slate-900/90'
                                  }`}
                                >
                                  {item.isPinned ? (
                                    <>
                                      <PinOff className="w-3.5 h-3.5" />
                                      <span>إلغاء التثبيت</span>
                                    </>
                                  ) : (
                                    <>
                                      <Pin className="w-3.5 h-3.5" />
                                      <span>تثبيت</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteNotification(item.id)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              </div>
                            </div>

                            {/* Quick Color Switcher */}
                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                              <span className="text-[11px] opacity-80 font-bold">تغيير اللون:</span>
                              {(Object.keys(NOTIFICATION_COLOR_STYLES) as NotificationColor[]).map((cKey) => {
                                const cMeta = NOTIFICATION_COLOR_STYLES[cKey];
                                const active = item.color === cKey;
                                return (
                                  <button
                                    key={cKey}
                                    type="button"
                                    onClick={() => handleChangeNotificationColor(item.id, cKey)}
                                    title={cMeta.label}
                                    className={`w-5 h-5 rounded-full ${cMeta.swatchBg} transition cursor-pointer ${
                                      active ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                                    }`}
                                    aria-label={`تغيير اللون إلى ${cMeta.label}`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Legacy Top Bar Announcement */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg md:text-xl font-black text-white">الشريط العلوي السريع (التنبيه العام)</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    رسالة شريط التنبيه الثابت أعلى صفحة الكورس، ويمكنك تفعيلها أو مسحها في أي وقت
                  </p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-800/60 border border-slate-700">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400">
                        <Bell className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-white">تفعيل ظهور التنبيه للطلاب</h3>
                        <p className="text-xs text-slate-400">عند إلغاء التفعيل يختفي التنبيه فوراً من المنصة</p>
                      </div>
                    </div>

                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={announcementState.isActive}
                        onChange={(e) => setAnnouncementState({ ...announcementState, isActive: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-14 h-7 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-amber-500"></div>
                    </label>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">عنوان التنبيه:</label>
                    <input
                      type="text"
                      value={announcementState.title}
                      onChange={(e) => setAnnouncementState({ ...announcementState, title: e.target.value })}
                      placeholder="مثال: تنبيه هام لجميع طلاب رعد ⚡"
                      className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">نص التنبيه:</label>
                    <textarea
                      rows={3}
                      value={announcementState.message}
                      onChange={(e) => setAnnouncementState({ ...announcementState, message: e.target.value })}
                      placeholder="اكتب التنبيه هنا..."
                      className="w-full p-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">نوع التنبيه ولونه:</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['info', 'warning', 'urgent'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setAnnouncementState({ ...announcementState, type: t })}
                          className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                            announcementState.type === t
                              ? t === 'info'
                                ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                                : t === 'warning'
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                : 'bg-rose-500/20 border-rose-500 text-rose-300'
                              : 'bg-slate-800/40 border-slate-700 text-slate-400'
                          }`}
                        >
                          {t === 'info' ? 'معلومة عامة (أزرق)' : t === 'warning' ? 'تنبيه مهم (أصفر)' : 'عاجل جداً (أحمر)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget({
                          type: 'announcement',
                          id: 'announcement',
                          title: 'التنبيه العام (الشريط العلوي)',
                          subtitle: 'سيتم مسح وإلغاء ظهور شريط التنبيه العام لجميع الطلاب نهائياً.',
                        });
                      }}
                      className="flex items-center gap-1.5 px-4 py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 font-bold text-xs md:text-sm transition"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>حذف ومسح التنبيه</span>
                    </button>

                    <button
                      onClick={handleSaveAnnouncement}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs md:text-sm transition shadow-lg shadow-amber-600/25"
                    >
                      <Save className="w-4 h-4" />
                      <span>حفظ الآن ونشر التنبيه للطلاب</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================= TAB 4: LIVE STREAM ================= */}
        {activeTab === 'live_stream' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div>
              <h2 className="text-xl md:text-2xl font-black text-white">البث المباشر للطلاب</h2>
              <p className="text-xs text-slate-400 mt-1">
                عند تفعيل البث، يظهر مستطيل بارز وكبير لجميع الطلاب يحتوي على زر الانضمام المباشر
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              {/* Live Status Bar + Instant One-Click Open / Close Live Stream Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-slate-800/60 border border-slate-700">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-2.5 rounded-xl ${
                      liveStreamState.isActive
                        ? liveStreamState.color === 'green'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-rose-500/20 text-rose-400'
                        : 'bg-slate-700/70 text-slate-400'
                    }`}
                  >
                    <Tv className={`w-6 h-6 ${liveStreamState.isActive ? 'animate-pulse' : ''}`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-white">حالة البث المباشر للطلاب</h3>
                      <span
                        className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border ${
                          liveStreamState.isActive
                            ? liveStreamState.color === 'green'
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                            : 'bg-slate-700/70 border-slate-600 text-slate-300'
                        }`}
                      >
                        {liveStreamState.isActive ? 'مفتوح ويظهر للطلاب' : 'مغلق ومخفي'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {liveStreamState.color === 'green'
                        ? 'يظهر مستطيل أخضر بارز للطلاب حسب النطاق المختار عند الفتح'
                        : 'يظهر مستطيل أحمر بارز للطلاب حسب النطاق المختار عند الفتح'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isTogglingLiveStream}
                    onClick={() => void handleQuickToggleLiveStream(true)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-black text-xs transition cursor-pointer disabled:opacity-60 ${
                      liveStreamState.isActive
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-400/50'
                        : 'bg-emerald-600/20 hover:bg-emerald-600 text-emerald-200 hover:text-white border border-emerald-500/50'
                    }`}
                  >
                    <Radio className="w-4 h-4" />
                    <span>فتح البث المباشر</span>
                  </button>

                  <button
                    type="button"
                    disabled={isTogglingLiveStream}
                    onClick={() => void handleQuickToggleLiveStream(false)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-black text-xs transition cursor-pointer disabled:opacity-60 ${
                      !liveStreamState.isActive
                        ? 'bg-slate-700 text-white border border-slate-500'
                        : 'bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/30'
                    }`}
                  >
                    <XCircle className="w-4 h-4" />
                    <span>إغلاق البث المباشر</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-300">لون شريط البث المباشر:</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => updateLiveStreamDraft({ color: 'red' })}
                      className={`px-3 py-3 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                        liveStreamState.color !== 'green'
                          ? 'bg-rose-600/25 border-rose-500 text-rose-200 ring-2 ring-rose-500/40'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-rose-500 shrink-0" />
                      <span>أحمر متوهج</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateLiveStreamDraft({ color: 'green' })}
                      className={`px-3 py-3 rounded-2xl border text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                        liveStreamState.color === 'green'
                          ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200 ring-2 ring-emerald-500/40'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                      <span>أخضر مميز</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-300">نطاق ظهور البث المباشر:</label>
                  <select
                    value={liveStreamState.targetCourseId || 'all'}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const matched =
                        nextId && nextId !== 'all' ? courses.find((c) => c.id === nextId) : undefined;
                      updateLiveStreamDraft({
                        targetCourseId: matched ? matched.id : 'all',
                        targetCourseTitle: matched ? matched.title : '',
                      });
                    }}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    <option value="all">لكل المنصة (كل الكورسات)</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        كورس محدد: {course.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">عنوان البث المباشر:</label>
                <input
                  type="text"
                  value={liveStreamState.title}
                  onChange={(e) => updateLiveStreamDraft({ title: e.target.value })}
                  placeholder="مثال: مراجعة ليلة الامتحان الشاملة - بث مباشر للقدرات"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">رابط البث المباشر (YouTube / Zoom / Meet):</label>
                <input
                  type="url"
                  value={liveStreamState.streamUrl}
                  onChange={(e) => updateLiveStreamDraft({ streamUrl: e.target.value })}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm font-mono focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">مقدم البث / المدرس:</label>
                <input
                  type="text"
                  value={liveStreamState.hostName}
                  onChange={(e) => updateLiveStreamDraft({ hostName: e.target.value })}
                  placeholder="مثال: أستاذ رعد & فريق منصة أقسام رعد"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    liveStreamDraftDirtyRef.current = false;
                    setDeleteTarget({
                      type: 'live_stream',
                      id: 'live_stream',
                      title: 'بيانات البث المباشر',
                      subtitle: 'سيتم إغلاق البث المباشر ومسح بياناته نهائياً.',
                    });
                  }}
                  className="flex items-center gap-1.5 px-4 py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 font-bold text-xs md:text-sm transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>إيقاف ومسح البث</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveLiveStream}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs md:text-sm transition shadow-lg shadow-purple-600/25 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ بيانات البث</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: CONTENT MANAGEMENT (2-TIER HIERARCHICAL STUDIO) ================= */}
        {activeTab === 'content' && (() => {
          const activeSecObj = courseSections.find((s) => s.id === effectiveSectionId);
          const activeResObj = currentResources.find((r) => r.id === effectiveResourceId);
          return (
          <div className="space-y-4">
            {/* Compact Top Studio Header & Live Context Breadcrumb */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-white">إدارة المحتوى الكاملة</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    حفظ ومزامنة فورية ✓
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-400">
                  <span className="text-purple-300 truncate max-w-[180px]">{currentCourse?.title || 'اختر الكورس'}</span>
                  {activeSecObj && (
                    <>
                      <span className="text-slate-600">‹</span>
                      <span className="text-blue-300 truncate max-w-[180px]">{activeSecObj.title}</span>
                    </>
                  )}
                  {activeResObj && (
                    <>
                      <span className="text-slate-600">‹</span>
                      <span className="text-emerald-300 truncate max-w-[180px]">{activeResObj.title}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={isAuditingAllExams}
                  onClick={() => void runGlobalExamImageAuditAndMigration({ silentAuto: false })}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-300 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  title="فحص وترحيل صور جميع الاختبارات عبر كل الأقسام والكورسات"
                >
                  <ShieldCheck className={`w-4 h-4 ${isAuditingAllExams ? 'animate-pulse' : ''}`} />
                  <span>{isAuditingAllExams ? 'جاري الفحص...' : 'فحص صور الاختبارات'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const firstVideo = items.find((i) => i.type === 'video');
                    if (firstVideo) {
                      handleSelectQuickLinkVideo(firstVideo.id);
                    }
                    setIsQuickLinkModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer"
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  <span>ربط اختبار أو ملف بفيديو</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingSection(null);
                    setNewSectionTitle('');
                    setNewSectionDesc('');
                    setNewSectionOrder(courseSections.length + 1);
                    setIsAddingSection(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة قسم جديد</span>
                </button>
              </div>
            </div>

            {globalExamAuditReport && (
              <div className="p-4 rounded-2xl bg-slate-900 border border-emerald-500/35 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-emerald-300">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      تقرير فحص وتثبيت صور الاختبارات (جميع الأقسام والكورسات): {globalExamAuditReport.totalExams} اختبار
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGlobalExamAuditReport(null)}
                    className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title="إغلاق التقرير"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    اختبارات سليمة بالسحابة: {globalExamAuditReport.healthyExams}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30">
                    تم ترحيلها وتثبيتها الآن: {globalExamAuditReport.repairedExams} ({globalExamAuditReport.packedImages} صورة)
                  </span>
                </div>
                {globalExamAuditReport.issueDetails.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/35 space-y-1.5">
                    <div className="font-black text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>اختبارات قديمة بها روابط صور مفقودة من التخزين المؤقت وتحتاج لإعادة رفع الصورة:</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-amber-200">
                      {globalExamAuditReport.issueDetails.map((iss) => (
                        <li key={iss.examId} className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/50 px-2.5 py-1.5 rounded-lg">
                          <span>
                            • <strong>{iss.examTitle}</strong> ({iss.locationLabel}) — أسئلة رقم:{' '}
                            {iss.questionNumbers.join('، ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const found = items.find((i) => i.id === iss.examId);
                              if (found) handleOpenEditItem(found);
                            }}
                            className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-black cursor-pointer"
                          >
                            تعديل الآن
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* TIER 1: BALANCED 3-COLUMN NAVIGATION DOCK (الكورسات 4 | الأقسام 4 | المصادر 4) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
              {/* 1. Courses Column */}
              <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs font-bold">
                  <span className="flex items-center gap-2 text-white font-black">
                    <span className="w-6 h-6 rounded-lg bg-purple-500/20 text-purple-300 flex items-center justify-center">
                      <BookOpen className="w-3.5 h-3.5" />
                    </span>
                    <span>1. الكورسات</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 tabular-nums">
                      {courses.length}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    {courses.length < 2 && (
                      <button
                        type="button"
                        onClick={handleRestoreCourses}
                        disabled={isRestoringCourses}
                        className="text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 text-[11px] cursor-pointer"
                        title="استرجاع كورس VIP المحذوف"
                      >
                        <RefreshCw className={`w-3 h-3 ${isRestoringCourses ? 'animate-spin' : ''}`} />
                        <span>استرجاع</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenAddCourse}
                      className="px-2 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-300 font-bold flex items-center gap-1 text-[11px] cursor-pointer"
                      title="إضافة كورس جديد"
                    >
                      <Plus className="w-3 h-3" />
                      <span>كورس جديد</span>
                    </button>
                  </div>
                </div>

                <div className="raad-sections-scroll max-h-[248px] overflow-y-auto overscroll-contain space-y-2 pl-1 flex-1">
                  {courses.map((crs) => {
                    const isSelected = selectedCourseId === crs.id;
                    const secCount = sections.filter((s) => {
                      if (s.courseId) return s.courseId === crs.id;
                      const defaultId = courses[0]?.id || 'course_default_1';
                      return crs.id === 'course_default_1' || crs.id === defaultId;
                    }).length;

                    return (
                      <div
                        key={crs.id}
                        onClick={() => {
                          setSelectedCourseId(crs.id);
                          const matchingSections = sections
                            .filter((s) => {
                              if (s.courseId) return s.courseId === crs.id;
                              const defaultId = courses[0]?.id || 'course_default_1';
                              return crs.id === 'course_default_1' || crs.id === defaultId;
                            })
                            .sort((a, b) => (a.order || 0) - (b.order || 0));
                          if (matchingSections.length > 0) {
                            setSelectedSectionId(matchingSections[0].id);
                            const firstRes = resources.filter((r) => r.sectionId === matchingSections[0].id);
                            if (firstRes.length > 0) setSelectedResourceId(firstRes[0].id);
                            else setSelectedResourceId('');
                          } else {
                            setSelectedSectionId('');
                            setSelectedResourceId('');
                          }
                        }}
                        className={`w-full p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-between gap-2 cursor-pointer group ${
                          isSelected
                            ? 'bg-purple-600/20 border-purple-500 text-white'
                            : 'bg-slate-800/45 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                          {crs.imageUrl ? (
                            <img
                              src={crs.imageUrl}
                              alt={crs.title}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-slate-400">
                              <BookOpen className="w-4 h-4" />
                            </div>
                          )}
                          <div className="truncate text-right min-w-0 flex-1">
                            <div className="truncate flex items-center gap-1.5">
                              <span className="truncate">{crs.title}</span>
                              {crs.isLocked ? (
                                <span className="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/30 px-1.5 rounded shrink-0">مغلق</span>
                              ) : (
                                <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 rounded shrink-0">مفتوح</span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 font-normal tabular-nums">
                              {secCount} أقسام
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditCourse(crs);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-purple-300 hover:bg-slate-700/60 transition shrink-0"
                          title="تعديل بيانات الكورس"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Sections Column */}
              <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs font-bold">
                  <span className="flex items-center gap-2 text-white font-black min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0">
                      <Layers className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">2. الأقسام الرئيسية</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30 tabular-nums shrink-0">
                      {courseSections.length}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSection(null);
                      setNewSectionTitle('');
                      setNewSectionDesc('');
                      setNewSectionOrder(courseSections.length + 1);
                      setIsAddingSection(true);
                    }}
                    className="px-2 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/35 text-blue-300 font-bold flex items-center gap-1 text-[11px] shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>قسم جديد</span>
                  </button>
                </div>

                <div className="raad-sections-scroll max-h-[248px] overflow-y-auto overscroll-contain touch-pan-y space-y-2 pl-1 flex-1">
                  {courseSections.length === 0 ? (
                    <div className="py-8 px-4 rounded-xl bg-blue-500/5 border border-dashed border-blue-500/30 text-center space-y-2.5">
                      <p className="text-xs font-black text-white">لا توجد أقسام في هذا الكورس بعد</p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSection(null);
                          setNewSectionTitle('');
                          setNewSectionDesc('');
                          setNewSectionOrder(1);
                          setIsAddingSection(true);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة أول قسم</span>
                      </button>
                    </div>
                  ) : (
                    courseSections.map((sec, sIdx) => {
                      const isSecSelected = effectiveSectionId === sec.id;
                      const resCountForSec = resources.filter((r) => r.sectionId === sec.id).length;
                      return (
                        <div
                          key={sec.id}
                          className={`raad-section-row w-full p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-between gap-2 group ${
                            isSecSelected
                              ? 'text-white'
                              : 'bg-slate-800/45 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                          }`}
                          style={
                            isSecSelected
                              ? {
                                  backgroundColor: `${systemSettings.activeTheme?.primary || '#2563eb'}24`,
                                  borderColor: systemSettings.activeTheme?.primary || '#2563eb',
                                }
                              : undefined
                          }
                        >
                          <div className="shrink-0 flex items-center gap-1" title="ترتيب هذا القسم">
                            <select
                              value={sec.order || sIdx + 1}
                              onChange={(e) => handleReorderSection(sec.id, Number(e.target.value))}
                              onClick={(e) => e.stopPropagation()}
                              className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-mono font-black text-[11px] rounded-lg px-1.5 py-0.5 focus:outline-none focus:border-amber-400 cursor-pointer"
                            >
                              {courseSections.map((_, i) => (
                                <option key={i + 1} value={i + 1}>
                                  {i + 1}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSectionId(sec.id);
                              const firstRes = resources.filter((r) => r.sectionId === sec.id);
                              if (firstRes.length > 0) setSelectedResourceId(firstRes[0].id);
                              else setSelectedResourceId('');
                            }}
                            className="flex-1 text-right truncate min-w-0 cursor-pointer"
                          >
                            <div className="truncate">{sec.title}</div>
                            <span className="text-[10px] text-slate-400 font-normal tabular-nums">
                              {resCountForSec} مصادر
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSection(sec);
                                setNewSectionTitle(sec.title);
                                setNewSectionDesc(sec.description || '');
                                setNewSectionOrder(sec.order || sIdx + 1);
                                setIsAddingSection(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-slate-700/60 transition"
                              title="تعديل القسم"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteSection(sec.id, sec.title);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                              title="حذف هذا القسم"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* 3. Resources Column (Generous col-span-4) */}
              <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800 text-xs font-bold">
                  <span className="flex items-center gap-2 text-white font-black min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                      <FolderTree className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">3. المصادر</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 tabular-nums shrink-0">
                      {currentResources.length}
                    </span>
                  </span>
                  {effectiveSectionId && (
                    <button
                      type="button"
                      onClick={() => openCreateResourceModal({ order: currentResources.length + 1 })}
                      className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold flex items-center gap-1 text-[11px] shrink-0 cursor-pointer"
                      title="إضافة مصدر ثانٍ أو أكثر داخل هذا القسم"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{currentResources.length === 1 ? 'مصدر ثانٍ' : 'مصدر جديد'}</span>
                    </button>
                  )}
                </div>

                <div className="raad-sections-scroll max-h-[248px] overflow-y-auto overscroll-contain space-y-2 pl-1 flex-1">
                  {courseSections.length === 0 ? (
                    <div className="py-8 px-3 text-center text-xs text-slate-500 font-bold">
                      اختر أو أضف قسماً أولاً لعرض مصادره
                    </div>
                  ) : currentResources.length === 0 ? (
                    <div className="py-8 px-4 rounded-xl bg-emerald-500/5 border border-dashed border-emerald-500/30 text-center space-y-2.5">
                      <p className="text-xs text-slate-300 font-bold">لا توجد مصادر في هذا القسم بعد</p>
                      {effectiveSectionId && (
                        <button
                          type="button"
                          onClick={() => openCreateResourceModal({ order: 1 })}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة أول مصدر</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    currentResources.map((res, rIdx) => {
                      const isResSelected = effectiveResourceId === res.id;
                      const resItems = items.filter((i) => i.resourceId === res.id);
                      const vCount = resItems.filter((i) => i.type === 'video').length;
                      const eCount = resItems.filter((i) => i.type === 'exam').length;
                      const fCount = resItems.filter((i) => i.type === 'file').length;
                      const resVisual = getResourceVisualStyle(res, {
                        isSelected: isResSelected,
                        isDarkMode: true,
                      });
                      return (
                        <div
                          key={res.id}
                          data-preserve-colors={resVisual.hasCustomColor ? 'true' : undefined}
                          className={`w-full p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-between gap-2 group ${
                            resVisual.hasCustomColor
                              ? ''
                              : isResSelected
                              ? 'text-white'
                              : 'bg-slate-800/45 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                          }`}
                          style={
                            resVisual.hasCustomColor
                              ? resVisual.style
                              : isResSelected
                              ? {
                                  backgroundColor: `${systemSettings.activeTheme?.primary || '#059669'}24`,
                                  borderColor: systemSettings.activeTheme?.primary || '#059669',
                                }
                              : undefined
                          }
                        >
                          <div className="shrink-0 flex items-center gap-1" title="ترتيب هذا المصدر">
                            <select
                              value={res.order || rIdx + 1}
                              onChange={(e) => handleReorderResource(res.id, Number(e.target.value))}
                              onClick={(e) => e.stopPropagation()}
                              className="bg-slate-900/80 hover:bg-slate-800 border border-white/15 text-emerald-300 font-mono font-black text-[11px] rounded-lg px-1.5 py-0.5 focus:outline-none focus:border-emerald-400 cursor-pointer"
                            >
                              {currentResources.map((_, i) => (
                                <option key={i + 1} value={i + 1}>
                                  {i + 1}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedResourceId(res.id)}
                            className="flex-1 text-right min-w-0 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 truncate">
                                <span
                                  style={resVisual.hasCustomColor ? resVisual.badgeStyle : undefined}
                                  className={`text-[9px] px-1.5 py-0.2 rounded border shrink-0 font-mono ${
                                    resVisual.hasCustomColor
                                      ? ''
                                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  }`}
                                >
                                  مصدر {rIdx + 1}
                                </span>
                                <span className="truncate">{res.title}</span>
                              </div>
                              <span className="text-[10px] opacity-80 mt-0.5 block tabular-nums">
                                {vCount} فيديو · {eCount} اختبار · {fCount} ملف
                              </span>
                            </div>

                            {res.imageUrl && (
                              <img
                                src={res.imageUrl}
                                alt={res.title}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/25"
                              />
                            )}
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditResourceModal(res, rIdx + 1)}
                              className="p-1.5 rounded-lg bg-slate-900/45 hover:bg-slate-900/75 transition"
                              title="تعديل المصدر والألوان والصورة"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteResource(res.id, res.title);
                              }}
                              className="p-1.5 rounded-lg bg-slate-900/45 hover:bg-rose-500/30 hover:text-rose-200 transition"
                              title="حذف هذا المصدر"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* TIER 2: FULL-WIDTH CONTENT ITEMS WORKSPACE */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              {/* Workspace Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-white text-base">
                      {activeResObj ? `محتوى المصدر: ${activeResObj.title}` : 'العناصر التعليمية'}
                    </span>
                    <span className="text-[10px] text-amber-300 font-bold bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full tabular-nums">
                      {currentItems.length} عنصر · مرتبة من الأقدم للأحدث
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    قسم منفصل لكل من الفيديوهات والاختبارات والملفات مع حفظ وتوفر فوري لجميع الطلاب
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {effectiveResourceId && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenAddItem('video', effectiveResourceId)}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                        title="رفع وإضافة فيديو تعليمي جديد لهذا المصدر"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>+ فيديو</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenAddItem('exam', effectiveResourceId)}
                        className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                        title="إنشاء وإضافة اختبار تفاعلي جديد لهذا المصدر"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>+ اختبار</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenAddItem('file', effectiveResourceId)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                        title="رفع وإضافة ملف أو ملخص جديد لهذا المصدر"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>+ ملف</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const firstVid = currentItems.find((i) => i.type === 'video') || items.find((i) => i.type === 'video');
                      if (firstVid) {
                        handleSelectQuickLinkVideo(firstVid.id);
                      }
                      setIsQuickLinkModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/35 font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                    title="ربط اختبار أو ملف باسم الفيديو ليظهر تحته للطلاب"
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>ربط بفيديو</span>
                  </button>
                </div>
              </div>

              {/* Pending Cloud Sync Banner */}
              {pendingCatalogItemIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-500/12 border border-amber-500/45 text-amber-100 text-xs">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-black text-amber-200">
                        يوجد {pendingCatalogItemIds.length} عنصر محفوظ محلياً بانتظار المزامنة مع السحابة
                      </div>
                      <div className="text-[11px] text-amber-100/85 leading-relaxed">
                        {lastSyncFailure?.userMessage || 'تم الاحتفاظ بالنسخة المحلية بالكامل ولن تُحذف حتى يتأكد الحفظ في السحابة.'}
                        {lastSyncFailure?.code ? ` (الرمز: ${lastSyncFailure.code})` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isRetryingSync}
                    onClick={() => void handleRetryCloudSync()}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-black text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                    <span>{isRetryingSync ? 'جاري المزامنة...' : 'إعادة محاولة المزامنة'}</span>
                  </button>
                </div>
              )}

              {/* Quick Resource Switcher Bar */}
              {effectiveSectionId && currentResources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-slate-800/45 border border-slate-700/60">
                  <span className="text-[11px] font-black text-slate-300 px-1.5 shrink-0">
                    التبديل السريع بين المصادر:
                  </span>
                  {currentResources.map((res, rIdx) => {
                    const isActive = effectiveResourceId === res.id;
                    const count = items.filter((i) => i.resourceId === res.id).length;
                    return (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => setSelectedResourceId(res.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                          isActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-900 text-slate-300 border border-slate-700 hover:border-emerald-500/45 hover:text-white'
                        }`}
                      >
                        <span className="text-[10px] opacity-80 font-mono">({rIdx + 1})</span>
                        <span className="truncate max-w-[160px]">{res.title}</span>
                        <span
                          className={`text-[10px] px-1.5 rounded-full font-mono ${
                            isActive ? 'bg-black/25 text-white' : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => openCreateResourceModal({ order: currentResources.length + 1 })}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-black flex items-center gap-1 transition cursor-pointer mr-auto"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{currentResources.length === 1 ? 'إضافة مصدر ثانٍ' : 'مصدر جديد'}</span>
                  </button>
                </div>
              )}

              {/* Segmented Filter Sub-Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-800/75 border border-slate-700/70 text-xs">
                <button
                  type="button"
                  onClick={() => setAdminContentSubTab('all')}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 font-black text-xs cursor-pointer ${
                    adminContentSubTab === 'all'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="tabular-nums">الكل ({currentItems.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminContentSubTab('video')}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 font-black text-xs cursor-pointer ${
                    adminContentSubTab === 'video'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-blue-300 hover:bg-slate-800'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span className="tabular-nums">الفيديوهات ({currentVideos.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminContentSubTab('exam')}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 font-black text-xs cursor-pointer ${
                    adminContentSubTab === 'exam'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span className="tabular-nums">الاختبارات ({currentExams.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminContentSubTab('file')}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center gap-1.5 font-black text-xs cursor-pointer ${
                    adminContentSubTab === 'file'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="tabular-nums">الملفات ({currentFiles.length})</span>
                </button>
              </div>

              {/* ================= CONTENT SECTIONS RENDERER ================= */}
              <div className="space-y-4">
                {courseSections.length === 0 ? (
                  <div className="py-12 px-6 rounded-2xl bg-slate-950/60 border border-dashed border-purple-500/30 text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 mx-auto">
                      <BookOpen className="w-7 h-7" />
                    </div>
                    <div className="space-y-1 max-w-sm mx-auto">
                      <h3 className="text-base font-black text-white">ابدأ بإضافة المحتوى المنفصل لهذا الكورس</h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        أضف أول قسم لهذا الكورس لتتمكن من إضافة المصادر والفيديوهات والاختبارات والملفات.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSection(null);
                        setNewSectionTitle('');
                        setNewSectionDesc('');
                        setNewSectionOrder(1);
                        setIsAddingSection(true);
                      }}
                      className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs transition inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة أول قسم لهذا الكورس الآن</span>
                    </button>
                  </div>
                ) : currentResources.length === 0 ? (
                  <div className="py-12 px-6 rounded-2xl bg-slate-950/60 border border-dashed border-slate-700 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 mx-auto flex items-center justify-center">
                      <FolderTree className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">هذا القسم لا يحتوي على مصادر تعليمية بعد</p>
                      <p className="text-xs text-slate-400 max-w-sm mx-auto">
                        أضف مصدراً تعليمياً لتتمكن من رفع الفيديوهات والاختبارات والملفات التابعة له.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateResourceModal({ order: 1 })}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة مصدر جديد لهذا القسم</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* 1. قسم الفيديوهات التعليمية */}
                    {(adminContentSubTab === 'all' || adminContentSubTab === 'video') && (
                      <div className="rounded-2xl border border-blue-500/30 bg-blue-950/15 p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-blue-500/20">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                              <Video className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="text-sm font-black text-white flex items-center gap-2">
                                <span>قسم الفيديوهات التعليمية</span>
                                <span className="text-[11px] px-2 py-0.2 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 tabular-nums">
                                  {currentVideos.length} فيديو
                                </span>
                              </h4>
                              <span className="text-[11px] text-blue-300/75">
                                مرتبة من الأقدم للأحدث وفق تاريخ الإضافة
                              </span>
                            </div>
                          </div>

                          {effectiveResourceId && (
                            <button
                              type="button"
                              onClick={() => handleOpenAddItem('video', effectiveResourceId)}
                              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>رفع فيديو جديد</span>
                            </button>
                          )}
                        </div>

                        {currentVideos.length === 0 ? (
                          <div className="py-5 px-4 rounded-xl bg-slate-950/50 border border-dashed border-blue-500/30 text-center space-y-2">
                            <p className="text-xs text-slate-400 font-bold">لا توجد فيديوهات في هذا المصدر حتى الآن</p>
                            {effectiveResourceId && (
                              <button
                                type="button"
                                onClick={() => handleOpenAddItem('video', effectiveResourceId)}
                                className="px-3.5 py-1.5 rounded-xl bg-blue-600/25 hover:bg-blue-600/35 text-blue-300 border border-blue-500/40 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>إضافة أول فيديو لهذا المصدر</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {currentVideos.map((v, vIdx) => (
                              <div
                                key={v.id}
                                className="p-3 rounded-xl bg-slate-900/95 border border-blue-500/20 hover:border-blue-500/45 flex flex-wrap items-center justify-between gap-3 text-xs transition"
                              >
                                <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                                  <span
                                    className="w-6 h-6 rounded-lg text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 bg-blue-500/20 text-blue-300 border border-blue-500/35"
                                    title={`الفيديو رقم ${vIdx + 1}`}
                                  >
                                    {vIdx + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="font-bold text-white truncate">{v.title}</div>
                                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                                      <span className="font-bold text-blue-300">
                                        {v.showAsEducationalVideo ? 'فيديو تعليمي' : `المدة: ${v.durationMinutes || 15} دقيقة`}
                                      </span>
                                      {v.createdAt && (
                                        <span className="text-[10px] text-slate-500 tabular-nums">
                                          • {new Date(v.createdAt).toLocaleDateString('ar-SA')}
                                        </span>
                                      )}
                                      {v.linkedExamIds && v.linkedExamIds.length > 0 && (
                                        <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 rounded font-bold tabular-nums">
                                          اختبار مربوط ({v.linkedExamIds.length})
                                        </span>
                                      )}
                                      {v.linkedFileIds && v.linkedFileIds.length > 0 && (
                                        <span className="text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-1.5 rounded font-bold tabular-nums">
                                          ملف مربوط ({v.linkedFileIds.length})
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransferModal(v, 'move')}
                                    className="px-2.5 py-1 rounded-lg text-indigo-300 hover:text-white hover:bg-indigo-600/30 border border-indigo-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                    title="نقل هذا الفيديو إلى مصدر آخر"
                                  >
                                    <ArrowRightLeft className="w-3 h-3" />
                                    <span>نقل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransferModal(v, 'copy')}
                                    className="px-2.5 py-1 rounded-lg text-cyan-300 hover:text-white hover:bg-cyan-600/30 border border-cyan-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                    title="نسخ هذا الفيديو إلى مصدر آخر"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>نسخ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectQuickLinkVideo(v.id);
                                      setIsQuickLinkModalOpen(true);
                                    }}
                                    className="px-2.5 py-1 rounded-lg text-amber-300 hover:bg-amber-500/15 border border-amber-500/30 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                    title="ربط اختبار أو ملف بهذا الفيديو"
                                  >
                                    <LinkIcon className="w-3 h-3" />
                                    <span>ربط</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditItem(v)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-slate-800 transition cursor-pointer"
                                    title="تعديل هذا الفيديو"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteItem(v.id, v.title, 'video');
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                    title="حذف هذا الفيديو"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 2. قسم الاختبارات التفاعلية */}
                    {(adminContentSubTab === 'all' || adminContentSubTab === 'exam') && (
                      <div className="rounded-2xl border border-amber-500/30 bg-amber-950/15 p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-amber-500/20">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                              <Award className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="text-sm font-black text-white flex items-center gap-2">
                                <span>قسم الاختبارات التفاعلية</span>
                                <span className="text-[11px] px-2 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 tabular-nums">
                                  {currentExams.length} اختبار
                                </span>
                              </h4>
                              <span className="text-[11px] text-amber-300/75">
                                مرتبة من الأقدم للأحدث وفق تاريخ الإضافة
                              </span>
                            </div>
                          </div>

                          {effectiveResourceId && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleOpenAddItem('exam', effectiveResourceId)}
                                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>إنشاء اختبار جديد</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleOpenAddItem('exam', effectiveResourceId);
                                  setTimeout(() => {
                                    const el = document.getElementById('exam-file-input');
                                    if (el) el.click();
                                  }, 200);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                                title="رفع واستيراد ملف أسئلة اختبار جاهز (JSON / CSV / Excel / TXT)"
                              >
                                <Upload className="w-3.5 h-3.5 text-amber-400" />
                                <span>رفع ملف اختبار</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {currentExams.length === 0 ? (
                          <div className="py-5 px-4 rounded-xl bg-slate-950/50 border border-dashed border-amber-500/30 text-center space-y-2">
                            <p className="text-xs text-slate-400 font-bold">لا توجد اختبارات في هذا المصدر حتى الآن</p>
                            {effectiveResourceId && (
                              <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddItem('exam', effectiveResourceId)}
                                  className="px-3.5 py-1.5 rounded-xl bg-amber-600/25 hover:bg-amber-600/35 text-amber-300 border border-amber-500/40 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>إضافة أول اختبار</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleOpenAddItem('exam', effectiveResourceId);
                                    setTimeout(() => {
                                      const el = document.getElementById('exam-file-input');
                                      if (el) el.click();
                                    }, 200);
                                  }}
                                  className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                                  <span>استيراد ملف اختبار</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {currentExams.map((ex, exIdx) => {
                              const isPendingCloud = pendingCatalogItemIds.includes(ex.id);
                              return (
                              <div
                                key={ex.id}
                                className={`p-3 rounded-xl bg-slate-900/95 border flex flex-wrap items-center justify-between gap-3 text-xs transition ${
                                  isPendingCloud
                                    ? 'border-amber-500/60 hover:border-amber-400'
                                    : 'border-amber-500/20 hover:border-amber-500/45'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                                  <span
                                    className="w-6 h-6 rounded-lg text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 bg-amber-500/20 text-amber-300 border border-amber-500/35"
                                    title={`الاختبار رقم ${exIdx + 1}`}
                                  >
                                    {exIdx + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="font-bold text-white truncate flex items-center gap-2">
                                      <span className="truncate">{ex.title}</span>
                                      {isPendingCloud && (
                                        <span
                                          className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/45 shrink-0"
                                          title={lastSyncFailure?.userMessage || 'الاختبار محفوظ محلياً وبانتظار المزامنة مع السحابة'}
                                        >
                                          محلي • بانتظار المزامنة
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                                      <span className="font-bold text-amber-300">
                                        {ex.questions?.length || 0} أسئلة
                                      </span>
                                      <span className="text-[10px] text-amber-300/90 bg-amber-500/10 px-1.5 rounded border border-amber-500/20">
                                        الهدف: %{ex.targetPercentage || 90}
                                      </span>
                                      <span className="text-[10px] text-slate-400">
                                        {ex.durationMinutes || 15} دقيقة
                                      </span>
                                      {ex.createdAt && (
                                        <span className="text-[10px] text-slate-500">
                                          • {new Date(ex.createdAt).toLocaleDateString('ar-SA')}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {isPendingCloud && (
                                    <button
                                      type="button"
                                      disabled={isRetryingSync}
                                      onClick={() => void handleRetryCloudSync(ex.id)}
                                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-60 text-amber-200 border border-amber-500/50 transition flex items-center gap-1 text-[11px] font-black cursor-pointer"
                                      title="إعادة محاولة رفع ومزامنة هذا الاختبار مع السحابة"
                                    >
                                      <RefreshCw className={`w-3 h-3 ${isRetryingSync ? 'animate-spin' : ''}`} />
                                      <span>إعادة المزامنة</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransferModal(ex, 'move')}
                                    className="px-2.5 py-1 rounded-lg text-indigo-300 hover:text-white hover:bg-indigo-600/30 border border-indigo-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                    title="نقل هذا الاختبار إلى مصدر آخر"
                                  >
                                    <ArrowRightLeft className="w-3 h-3" />
                                    <span>نقل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTransferModal(ex, 'copy')}
                                    className="px-2.5 py-1 rounded-lg text-cyan-300 hover:text-white hover:bg-cyan-600/30 border border-cyan-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                    title="نسخ هذا الاختبار إلى مصدر آخر"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>نسخ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditItem(ex)}
                                    className="px-2.5 py-1 rounded-lg text-amber-300 hover:bg-amber-500/15 border border-amber-500/30 transition text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                    title="تعديل الاختبار والأسئلة"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                    <span>تعديل الأسئلة</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteItem(ex.id, ex.title, 'exam');
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                    title="حذف هذا الاختبار"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. قسم الملفات والمستندات */}
                    {(adminContentSubTab === 'all' || adminContentSubTab === 'file') && (
                      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-emerald-500/20">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="text-sm font-black text-white flex items-center gap-2">
                                <span>قسم الملفات والمستندات</span>
                                <span className="text-[11px] px-2 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 tabular-nums">
                                  {currentFiles.length} ملف
                                </span>
                              </h4>
                              <span className="text-[11px] text-emerald-300/75">
                                مرتبة من الأقدم للأحدث مع حفظ دائم في السحابة
                              </span>
                            </div>
                          </div>

                          {effectiveResourceId && (
                            <button
                              type="button"
                              onClick={() => handleOpenAddItem('file', effectiveResourceId)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>رفع ملف جديد</span>
                            </button>
                          )}
                        </div>

                        {currentFiles.length === 0 ? (
                          <div className="py-5 px-4 rounded-xl bg-slate-950/50 border border-dashed border-emerald-500/30 text-center space-y-2">
                            <p className="text-xs text-slate-400 font-bold">لا توجد ملفات في هذا المصدر حتى الآن</p>
                            {effectiveResourceId && (
                              <button
                                type="button"
                                onClick={() => handleOpenAddItem('file', effectiveResourceId)}
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>رفع أول ملف لهذا المصدر</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {currentFiles.map((fl, fIdx) => {
                              const fileLink = fl.url || fl.fileData;
                              return (
                                <div
                                  key={fl.id}
                                  className="p-3 rounded-xl bg-slate-900/95 border border-emerald-500/20 hover:border-emerald-500/45 flex flex-wrap items-center justify-between gap-3 text-xs transition"
                                >
                                  <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                                    <span
                                      className="w-6 h-6 rounded-lg text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                                      title={`الملف رقم ${fIdx + 1}`}
                                    >
                                      {fIdx + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      <div className="font-bold text-white truncate">{fl.title}</div>
                                      <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                                        <span className="font-bold text-emerald-300">
                                          {fl.fileSize || 'PDF'}
                                        </span>
                                        {fl.fileName && (
                                          <span className="text-[10px] text-slate-400 truncate max-w-[180px]">
                                            ({fl.fileName})
                                          </span>
                                        )}
                                        <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 rounded font-bold border border-emerald-500/20">
                                          محفوظ ✓
                                        </span>
                                        {fl.createdAt && (
                                          <span className="text-[10px] text-slate-500">
                                            • {new Date(fl.createdAt).toLocaleDateString('ar-SA')}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenTransferModal(fl, 'move')}
                                      className="px-2.5 py-1 rounded-lg text-indigo-300 hover:text-white hover:bg-indigo-600/30 border border-indigo-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                      title="نقل هذا الملف إلى مصدر آخر"
                                    >
                                      <ArrowRightLeft className="w-3 h-3" />
                                      <span>نقل</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenTransferModal(fl, 'copy')}
                                      className="px-2.5 py-1 rounded-lg text-cyan-300 hover:text-white hover:bg-cyan-600/30 border border-cyan-500/35 transition flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                                      title="نسخ هذا الملف إلى مصدر آخر"
                                    >
                                      <Copy className="w-3 h-3" />
                                      <span>نسخ</span>
                                    </button>
                                    {fileLink && (
                                      <a
                                        href={fileLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        download={fl.fileName || 'file'}
                                        className="px-2.5 py-1 rounded-lg text-emerald-300 hover:bg-emerald-500/15 border border-emerald-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                                        title="معاينة وتحميل الملف للتأكد من رفعه بنجاح"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>معاينة / تحميل</span>
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditItem(fl)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-slate-800 transition cursor-pointer"
                                      title="تعديل هذا الملف مع الحفاظ التام على الملف الأصلي"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteItem(fl.id, fl.title, 'file');
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                      title="حذف هذا الملف"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          );
        })()}

        {/* ================= TAB 5B: STANDALONE RESOURCES ("المصادر") ================= */}
        {activeTab === 'resources' && (() => {
          const courseSectionsForFilter =
            resourcesTabCourseFilter === 'all'
              ? sections
              : sections.filter((s) => {
                  const defaultId = courses[0]?.id || 'course_default_1';
                  const secCourseId = s.courseId || defaultId;
                  return secCourseId === resourcesTabCourseFilter;
                });

          const qSearch = resourcesTabSearch.trim().toLowerCase();
          const filteredExistingResources = [...resources]
            .filter((res) => {
              const parentSec = sections.find((s) => s.id === res.sectionId);
              const resolvedCourseId =
                res.courseId || parentSec?.courseId || courses[0]?.id || 'course_default_1';
              if (resourcesTabCourseFilter !== 'all' && resolvedCourseId !== resourcesTabCourseFilter) {
                return false;
              }
              if (resourcesTabSectionFilter !== 'all' && res.sectionId !== resourcesTabSectionFilter) {
                return false;
              }
              if (qSearch) {
                const hay = `${res.title || ''} ${res.description || ''} ${parentSec?.title || ''}`.toLowerCase();
                if (!hay.includes(qSearch)) return false;
              }
              return true;
            })
            .sort((a, b) => (a.order || 0) - (b.order || 0));

          const openAddResourceFromResourcesTab = () => {
            const preferredSection =
              (resourcesTabSectionFilter !== 'all' && sections.find((s) => s.id === resourcesTabSectionFilter)) ||
              courseSectionsForFilter[0] ||
              sections[0] ||
              null;
            const targetSecId = preferredSection?.id || '';
            openCreateResourceModal({
              sectionId: targetSecId,
              order: resources.filter((r) => r.sectionId === targetSecId).length + 1,
            });
          };

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                    <Layers className="w-6 h-6 text-teal-400" />
                    <span>المصادر التعليمية الموجودة ({filteredExistingResources.length})</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    يعرض هذا القسم كافة المصادر الموجودة والمسجلة حالياً في المنصة بشكل مستقل ومثبت دون اختفاء
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('content')}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    <FolderTree className="w-4 h-4 text-emerald-400" />
                    <span>فتح شجرة المحتوى</span>
                  </button>

                  <button
                    type="button"
                    onClick={openAddResourceFromResourcesTab}
                    disabled={sections.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black transition shadow-lg shadow-emerald-600/25 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة مصدر جديد</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-3xl bg-slate-900 border border-slate-800">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={resourcesTabSearch}
                    onChange={(e) => setResourcesTabSearch(e.target.value)}
                    placeholder="ابحث باسم المصدر أو الوصف أو القسم..."
                    className="w-full pr-10 pl-3 py-2.5 text-xs rounded-2xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={resourcesTabCourseFilter}
                    onChange={(e) => {
                      setResourcesTabCourseFilter(e.target.value);
                      setResourcesTabSectionFilter('all');
                    }}
                    className="w-full px-3 py-2.5 text-xs rounded-2xl bg-slate-950 border border-slate-800 text-slate-200 font-bold focus:outline-none focus:border-teal-500 cursor-pointer"
                  >
                    <option value="all">جميع الكورسات ({courses.length})</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <select
                    value={resourcesTabSectionFilter}
                    onChange={(e) => setResourcesTabSectionFilter(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs rounded-2xl bg-slate-950 border border-slate-800 text-slate-200 font-bold focus:outline-none focus:border-teal-500 cursor-pointer"
                  >
                    <option value="all">جميع الأقسام ({courseSectionsForFilter.length})</option>
                    {courseSectionsForFilter.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-1 flex items-center justify-end">
                  {(resourcesTabSearch || resourcesTabCourseFilter !== 'all' || resourcesTabSectionFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setResourcesTabSearch('');
                        setResourcesTabCourseFilter('all');
                        setResourcesTabSectionFilter('all');
                      }}
                      className="w-full py-2.5 px-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold transition cursor-pointer"
                      title="مسح الفلاتر"
                    >
                      الكل
                    </button>
                  )}
                </div>
              </div>

              {/* Existing Resources Cards */}
              {filteredExistingResources.length === 0 ? (
                <div className="p-10 rounded-3xl bg-slate-900/80 border border-dashed border-slate-700 text-center space-y-3">
                  <Layers className="w-10 h-10 text-teal-400 mx-auto opacity-80" />
                  <h3 className="text-base font-black text-white">
                    {resources.length === 0 ? 'لا توجد مصادر مسجلة حالياً' : 'لا توجد مصادر مطابقة للبحث'}
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    {resources.length === 0
                      ? 'يمكنك إضافة أول مصدر مباشر من هنا ليظهر فوراً في هذه الصفحة وفي صفحة المحتوى وعند الطلاب.'
                      : 'جرّب تغيير الكورس أو القسم أو مسح نص البحث لعرض بقية المصادر الموجودة.'}
                  </p>
                  {sections.length > 0 && (
                    <button
                      type="button"
                      onClick={openAddResourceFromResourcesTab}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة مصدر جديد الآن</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredExistingResources.map((res, rIdx) => {
                    const parentSec = sections.find((s) => s.id === res.sectionId);
                    const resolvedCourseId =
                      res.courseId || parentSec?.courseId || courses[0]?.id || 'course_default_1';
                    const parentCourse = courses.find((c) => c.id === resolvedCourseId);
                    const resItems = items.filter((i) => i.resourceId === res.id);
                    const videosCount = resItems.filter((i) => i.type === 'video').length;
                    const examsCount = resItems.filter((i) => i.type === 'exam').length;
                    const filesCount = resItems.filter((i) => i.type === 'file').length;
                    const sameSecResources = resources.filter((r) => r.sectionId === res.sectionId);

                    const resVisual = getResourceVisualStyle(res, { isSelected: true, isDarkMode: true });

                    return (
                      <div
                        key={res.id}
                        style={
                          resVisual.hasCustomColor
                            ? {
                                borderColor: resVisual.accentColor ? `${resVisual.accentColor}75` : undefined,
                                boxShadow: resVisual.accentColor ? `0 10px 26px ${resVisual.accentColor}1f` : undefined,
                              }
                            : undefined
                        }
                        className="p-4 rounded-3xl bg-slate-900 border border-slate-800 hover:border-teal-500/45 transition flex flex-col justify-between gap-4 shadow-lg"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span
                                style={resVisual.badgeStyle}
                                className="text-[10px] px-2 py-0.5 rounded-lg bg-teal-500/15 text-teal-300 border border-teal-500/30 font-black font-mono shrink-0"
                              >
                                #{res.order || rIdx + 1}
                              </span>
                              {parentCourse && (
                                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/25 font-bold truncate max-w-[140px]">
                                  {parentCourse.title}
                                </span>
                              )}
                              {parentSec && (
                                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/25 font-bold truncate max-w-[140px]">
                                  {parentSec.title}
                                </span>
                              )}
                            </div>

                            {sameSecResources.length > 1 && (
                              <select
                                value={res.order || 1}
                                onChange={(e) => handleReorderResource(res.id, Number(e.target.value))}
                                className="bg-slate-800 border border-slate-700 text-emerald-300 font-mono font-black text-[11px] rounded-lg px-1.5 py-0.5 focus:outline-none cursor-pointer shrink-0"
                                title="تغيير ترتيب المصدر داخل القسم"
                              >
                                {sameSecResources.map((_, idx) => (
                                  <option key={idx + 1} value={idx + 1}>
                                    {idx + 1}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <div
                            style={resVisual.hasCustomColor ? resVisual.style : undefined}
                            data-preserve-colors={resVisual.hasCustomColor ? 'true' : undefined}
                            className={`flex items-center justify-between gap-3 rounded-2xl transition ${
                              resVisual.hasCustomColor ? 'p-3 border' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <h3
                                className={`text-sm font-black leading-snug ${
                                  resVisual.isSelectedLightFill ? 'text-slate-950' : 'text-white'
                                }`}
                              >
                                {res.title}
                              </h3>
                              {res.description && (
                                <p
                                  className={`text-xs mt-1 line-clamp-2 ${
                                    resVisual.isSelectedLightFill ? 'text-slate-800/90' : 'text-slate-300/90'
                                  }`}
                                >
                                  {res.description}
                                </p>
                              )}
                            </div>

                            {res.imageUrl && (
                              <img
                                src={res.imageUrl}
                                alt={res.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/25 bg-black/15 shadow-sm"
                              />
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span className="px-2 py-1 rounded-xl bg-blue-500/10 text-blue-300 border border-blue-500/20 tabular-nums">
                              🎥 {videosCount} فيديو
                            </span>
                            <span className="px-2 py-1 rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/20 tabular-nums">
                              📝 {examsCount} اختبار
                            </span>
                            <span className="px-2 py-1 rounded-xl bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 tabular-nums">
                              📁 {filesCount} ملف
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCourseId(resolvedCourseId);
                              if (res.sectionId) setSelectedSectionId(res.sectionId);
                              setSelectedResourceId(res.id);
                              setShowAllPlatformContent(false);
                              setActiveTab('content');
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/35 text-teal-200 text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <FolderTree className="w-3.5 h-3.5" />
                            <span>إدارة عناصر المصدر</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditResourceModal(res, rIdx + 1)}
                            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-emerald-300 border border-slate-700 transition cursor-pointer"
                            title="تعديل بيانات وألوان وصورة المصدر"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteResource(res.id, res.title)}
                            className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/15 text-slate-300 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 transition cursor-pointer"
                            title="حذف هذا المصدر"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* ================= TAB 6: "تصاميمي" (MY DESIGNS) ================= */}
        {activeTab === 'designs' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl md:text-3xl font-black text-white flex items-center gap-2">
                  <span>تصاميمي 🎨</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    أشكال وألوان المنصة
                  </span>
                </h2>
                <p className="text-xs md:text-sm text-slate-400 mt-1">
                  اختر الشكل واللون المطلوب، وبمجرد الضغط على حفظ يتم حفظ التصميم في Firebase ويتغير فورياً عند جميع طلاب المنصة!
                </p>
              </div>

              <button
                onClick={handleSaveTheme}
                className="flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm shadow-xl shadow-amber-500/25 transition cursor-pointer"
              >
                <Save className="w-5 h-5" />
                <span>حفظ الآن وتطبيق التصميم للجميع</span>
              </button>
            </div>

            {/* ================= PLATFORM LOGO & FAVICON MANAGER ================= */}
            <div className="p-5 md:p-6 rounded-3xl bg-slate-900/90 border-2 border-emerald-500/40 shadow-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-emerald-500/20">
                <div className="flex items-center gap-3">
                  <BrandLogo customLogoUrl={platformLogoUrl || systemSettings.logoUrl} size="sm" primaryColor="#059669" />
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                      <span>شعار وهوية المنصة (الشعار الأساسي داخل المنصة)</span>
                    </h3>
                    <p className="text-xs text-slate-400">
                      يظهر هذا الشعار الرسمي داخل صفحات المنصة وشاشات القفل والترحيب لجميع الطلاب دون التأثير على أيقونة علامة التبويب في المتصفح
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveLogo}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/30 transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ الآن وتطبيق الشعار للجميع</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                {/* Logo Live Preview */}
                <div className="md:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-950/80 border border-slate-800 text-center space-y-2">
                  <span className="text-[11px] font-bold text-slate-400">معاينة الشعار الحالية:</span>
                  <div className="p-3 rounded-2xl bg-slate-900 border border-emerald-500/30 flex items-center justify-center shadow-lg">
                    <BrandLogo customLogoUrl={platformLogoUrl || systemSettings.logoUrl} size="2xl" primaryColor="#059669" />
                  </div>
                  <span className="text-[10px] text-emerald-400 font-bold">
                    {platformLogoUrl ? 'شعار مخصص مفعل ✓' : 'الشعار الافتراضي لمنصة رعد'}
                  </span>
                </div>

                {/* Upload or URL input */}
                <div className="md:col-span-8 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      رابط صورة الشعار (URL) أو تحميل من جهازك:
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={platformLogoUrl}
                        onChange={(e) => setPlatformLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png أو اختر ملف أدناه"
                        className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-emerald-400"
                        dir="ltr"
                      />
                      {platformLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setPlatformLogoUrl('')}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-900/40 text-slate-400 hover:text-rose-400 border border-slate-700 text-xs font-bold"
                          title="استعادة الشعار الافتراضي"
                        >
                          استعادة الافتراضي
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer shadow-sm">
                      <Upload className="w-4 h-4 text-emerald-400" />
                      <span>{isUploadingLogo ? 'جاري قراءة الصورة...' : 'رفع صورة شعار من الجهاز (PNG / SVG / JPG)'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoFileUpload}
                        className="hidden"
                      />
                    </label>
                    <span className="text-[11px] text-slate-500 font-medium">
                      ملاحظة: يدعم جميع المقاسات ويفضل صورة مربعة أو شفافة
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Mini preview cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
              {THEME_PRESETS.map((theme) => {
                const isSelected = selectedThemeId === theme.id;

                return (
                  <div
                    key={theme.id}
                    onClick={() => handleSelectAndApplyTheme(theme)}
                    className={`relative rounded-3xl border-2 p-5 cursor-pointer transition-all flex flex-col justify-between overflow-hidden group ${
                      isSelected
                        ? 'border-amber-400 bg-slate-900 shadow-2xl ring-4 ring-amber-400/20 scale-[1.02]'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    {isSelected && (
                      <div className="absolute top-4 left-4 z-10 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 shadow-md">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>التصميم المختار</span>
                      </div>
                    )}

                    <div className="w-full h-44 rounded-2xl bg-slate-950 border border-slate-800/80 p-3 flex flex-col justify-between overflow-hidden shadow-inner relative mb-4">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800/60">
                        <div className="flex items-center gap-1.5">
                          <div
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: theme.primary }}
                          />
                          <span className="text-[10px] font-bold text-white">منصة أقسام رعد</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <div
                            className="w-10 h-1.5 rounded-full"
                            style={{ backgroundColor: theme.accent }}
                          />
                          <div className="w-3 h-3 rounded bg-slate-800" />
                        </div>
                      </div>

                      <div className="grid grid-cols-12 gap-1.5 my-2 flex-1 items-center">
                        <div
                          className="col-span-7 h-20 rounded-xl border flex items-center justify-center relative overflow-hidden"
                          style={{
                            borderColor: `${theme.primary}60`,
                            backgroundColor: `${theme.primary}15`,
                          }}
                        >
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white"
                            style={{ backgroundColor: theme.primary }}
                          >
                            <div className="w-0 h-0 border-t-4 border-b-4 border-l-6 border-transparent border-l-white ml-0.5" />
                          </div>
                          <div
                            className="absolute bottom-1 right-2 text-[8px] font-bold"
                            style={{ color: theme.accent }}
                          >
                            الفيديو عاليسار
                          </div>
                        </div>

                        <div className="col-span-5 flex flex-col gap-1 justify-center">
                          <div
                            className="h-4 rounded-md flex items-center px-1.5 text-[8px] font-bold text-white"
                            style={{ backgroundColor: `${theme.secondary}40` }}
                          >
                            الأقسام عاليمين
                          </div>
                          <div
                            className="h-4 rounded-md flex items-center px-1.5 text-[8px] font-bold text-white"
                            style={{ backgroundColor: `${theme.primary}40` }}
                          >
                            المصادر
                          </div>
                          <div
                            className="h-4 rounded-md flex items-center px-1.5 text-[8px] font-bold text-white"
                            style={{ backgroundColor: `${theme.accent}30` }}
                          >
                            الاختبارات
                          </div>
                        </div>
                      </div>

                      <div className="pt-1 border-t border-slate-800/60 flex items-center justify-between text-[7px] text-slate-400">
                        <span>المصمم مازن محروس</span>
                        <div
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: theme.accent }}
                        />
                      </div>
                    </div>

                    <div>
                      <h3 className="text-base font-black text-white flex items-center justify-between">
                        <span>{theme.name}</span>
                      </h3>

                      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-800">
                        <span className="text-[11px] text-slate-400">التدرج اللوني:</span>
                        <div className="flex items-center gap-1.5">
                          <div
                            className="w-6 h-6 rounded-lg border border-white/20 shadow-sm"
                            style={{ backgroundColor: theme.primary }}
                            title="اللون الأساسي"
                          />
                          <div
                            className="w-6 h-6 rounded-lg border border-white/20 shadow-sm"
                            style={{ backgroundColor: theme.secondary }}
                            title="اللون الثانوي"
                          />
                          <div
                            className="w-6 h-6 rounded-lg border border-white/20 shadow-sm"
                            style={{ backgroundColor: theme.accent }}
                            title="لون التمييز والتوهج"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 6.5: "صور التسجيل" (LOGIN & LANDING IMAGES) ================= */}
        {activeTab === 'auth_images' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2.5">
                  <ImageIcon className="w-6 h-6 text-teal-400" />
                  <span>إدارة صور صفحة تسجيل الدخول والواجهة الرئيسية</span>
                </h2>
                <p className="text-xs md:text-sm text-slate-400 mt-1">
                  يمكنك من هنا تغيير كل الصور التي تظهر للطلاب في الواجهة الترحيبية وصفحة تسجيل الدخول وإنشاء الحساب فوراً.
                </p>
              </div>

              <button
                type="button"
                onClick={handleSaveAuthImages}
                disabled={isSavingAuthImages}
                data-preserve-colors="true"
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-teal-600/20 transition cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingAuthImages ? 'جاري الحفظ...' : 'حفظ الآن وتطبيق صور التسجيل للجميع'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {(
                [
                  {
                    key: 'loginStudioImageUrl',
                    title: 'الصورة الجانبية في صفحة تسجيل الدخول',
                    desc: 'تظهر في العمود الجانبي لصفحة تسجيل الدخول وإنشاء الحساب.',
                    defaultPreview: PINNED_LOGIN_STUDIO_IMAGE_URL,
                    pinnedDefaultUrl: PINNED_LOGIN_STUDIO_IMAGE_URL,
                    placeholder: PINNED_LOGIN_STUDIO_IMAGE_URL,
                    optionalEmptyLabel: 'مثبتة افتراضياً',
                  },
                  {
                    key: 'landingHeroImageUrl',
                    title: 'صورة الواجهة الرئيسية قبل الدخول',
                    desc: 'تظهر في أعلى الصفحة الرئيسية التعريفية قبل انتقال الطالب للدخول.',
                    defaultPreview: PINNED_LANDING_HERO_IMAGE_URL,
                    pinnedDefaultUrl: PINNED_LANDING_HERO_IMAGE_URL,
                    placeholder: PINNED_LANDING_HERO_IMAGE_URL,
                    optionalEmptyLabel: 'مثبتة افتراضياً',
                  },
                  {
                    key: 'loginLogoUrl',
                    title: 'شعار صفحة تسجيل الدخول (اللوجو الخاص)',
                    desc: 'يظهر في أعلى صفحة تسجيل الدخول وبطاقة البريد (اتركه فارغاً لاستخدام شعار المنصة العام).',
                    defaultPreview: systemSettings.logoUrl || '',
                    pinnedDefaultUrl: '',
                    placeholder: 'https://example.com/auth-logo.png',
                    optionalEmptyLabel: 'يستخدم الشعار العام للمنصة',
                  },
                  {
                    key: 'loginCardBannerUrl',
                    title: 'صورة بنر أعلى بطاقة تسجيل الدخول (اختياري)',
                    desc: 'تظهر كصورة ترحيبية أعلى نموذج تسجيل الدخول مباشرة عند إضافتها.',
                    defaultPreview: '',
                    pinnedDefaultUrl: '',
                    placeholder: 'https://example.com/login-banner.jpg',
                    optionalEmptyLabel: 'غير مفعلة حالياً (اختيارية)',
                  },
                  {
                    key: 'loginBackgroundImageUrl',
                    title: 'صورة خلفية صفحة تسجيل الدخول (اختياري)',
                    desc: 'تظهر كخلفية كاملة لصفحة تسجيل الدخول مع تظليل يحافظ على وضوح النصوص.',
                    defaultPreview: '',
                    pinnedDefaultUrl: '',
                    placeholder: 'https://example.com/login-bg.jpg',
                    optionalEmptyLabel: 'خلفية صافية افتراضية',
                  },
                ] as const
              ).map((slot) => {
                const currentVal =
                  slot.key === 'landingHeroImageUrl'
                    ? resolveLandingHeroImageUrl(authImagesState[slot.key])
                    : slot.key === 'loginStudioImageUrl'
                    ? resolveLoginStudioImageUrl(authImagesState[slot.key])
                    : authImagesState[slot.key] || '';
                const previewSrc = currentVal.trim() || slot.defaultPreview;
                const isUploading = uploadingAuthImageKey === slot.key;

                return (
                  <div
                    key={slot.key}
                    className="rounded-2xl bg-[#0f1623] border border-slate-800 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-white">{slot.title}</h3>
                          <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{slot.desc}</p>
                        </div>
                        {currentVal.trim() && currentVal.trim() !== slot.pinnedDefaultUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setAuthImagesState((prev) => ({
                                ...prev,
                                [slot.key]: slot.pinnedDefaultUrl,
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-300 hover:text-rose-300 border border-slate-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
                            title={
                              slot.pinnedDefaultUrl
                                ? 'استعادة الرابط المثبت الافتراضي'
                                : 'استعادة الوضع الافتراضي'
                            }
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>استعادة</span>
                          </button>
                        )}
                      </div>

                      {/* Preview Frame */}
                      <div className="aspect-[16/9] w-full rounded-xl overflow-hidden border border-slate-800 bg-[#080c14] flex items-center justify-center relative">
                        {previewSrc ? (
                          <img
                            src={previewSrc}
                            alt={slot.title}
                            referrerPolicy="no-referrer"
                            onError={(ev) => {
                              const imgEl = ev.currentTarget;
                              if (
                                imgEl.dataset.proxyTried !== '1' &&
                                !previewSrc.startsWith('data:')
                              ) {
                                const proxyUrl = getImageProxyUrl(previewSrc);
                                if (proxyUrl) {
                                  imgEl.dataset.proxyTried = '1';
                                  imgEl.src = proxyUrl;
                                  return;
                                }
                              }
                              const localFallback =
                                slot.key === 'landingHeroImageUrl'
                                  ? heroWorkspaceDefaultImg
                                  : slot.key === 'loginStudioImageUrl'
                                  ? authStudioDefaultImg
                                  : '';
                              if (localFallback && imgEl.dataset.localTried !== '1') {
                                imgEl.dataset.localTried = '1';
                                imgEl.src = localFallback;
                              }
                            }}
                            className={`w-full h-full ${
                              slot.key === 'loginLogoUrl' ? 'object-contain p-4' : 'object-cover'
                            }`}
                          />
                        ) : (
                          <div className="text-center space-y-1.5 p-4 text-slate-500">
                            <ImageIcon className="w-8 h-8 mx-auto opacity-40" />
                            <span className="text-xs font-bold block">{slot.optionalEmptyLabel}</span>
                          </div>
                        )}
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 border border-white/10 text-[10px] font-bold text-slate-200">
                          {currentVal.trim() ? 'صورة مخصصة' : slot.optionalEmptyLabel}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                      <input
                        type="url"
                        dir="ltr"
                        value={currentVal}
                        onChange={(e) =>
                          setAuthImagesState((prev) => ({
                            ...prev,
                            [slot.key]: e.target.value,
                          }))
                        }
                        placeholder={slot.placeholder}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#080c14] border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-teal-500 text-left"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-teal-400" />
                          <span>{isUploading ? 'جاري ضغط وتجهيز الصورة...' : 'رفع صورة من الجهاز'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploading}
                            onChange={(e) => handleAuthImageFileUpload(slot.key, e)}
                            className="hidden"
                          />
                        </label>
                        <span className="text-[10px] text-slate-500">
                          يتم ضغط الصورة تلقائياً لضمان سرعة التحميل
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 7: INTRO LESSON (الحصة التعريفية) ================= */}
        {activeTab === 'intro_lesson' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold">
                  الحصة التعريفية 🎬
                </span>
                <span className="text-xs text-slate-400">تظهر للطلاب في منتصف المصادر والأقسام</span>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-white mt-1">
                إدارة ورفع فيديو الحصة التعريفية لكل كورس
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                اختر الكورس أولاً، ثم ارفع فيديو الحصة التعريفية الخاص به مباشرة أو ضع رابط فيديو مباشر
              </p>
            </div>

            {/* ================= اختيار الكورس للحصة التعريفية ================= */}
            <div className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-5 md:p-6 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-2xl">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base md:text-lg font-black text-white">
                      اختر الكورس لتعديل الحصة التعريفية الخاصة به:
                    </h3>
                    <p className="text-xs text-slate-400">
                      كل كورس يمتلك حصة تعريفية وفيديو توضيحي منفصل تماماً خاص به
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">الكورس المحدد للتعديل:</span>
                  <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-black">
                    {courses.find((c) => c.id === selectedIntroCourseId)?.title || courses[0]?.title}
                  </span>
                </div>
              </div>

              {/* Horizontal Course Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
                {courses.map((course, cIdx) => {
                  const isSelected = (selectedIntroCourseId || courses[0]?.id) === course.id;
                  const hasVideo = Boolean(course.introLesson?.videoUrl);

                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => handleSelectIntroCourse(course.id)}
                      className={`p-4 rounded-2xl border-2 text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/15 text-white shadow-xl ring-2 ring-amber-400/30 scale-[1.02]'
                          : 'border-slate-800 bg-slate-800/50 hover:bg-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-amber-400 text-slate-950 font-black' : 'bg-slate-700 text-slate-300'
                          }`}>
                            {cIdx + 1}
                          </span>
                          <span className="font-black text-xs md:text-sm truncate">
                            {course.title}
                          </span>
                        </div>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      </div>

                      <div className="flex items-center justify-between text-[10px] pt-2 border-t border-slate-700/60">
                        <span className={hasVideo ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                          {hasVideo ? '🎬 فيديو خاص مرفوع' : '⚠️ افتراضي / لم يرفع'}
                        </span>
                        <span className="text-slate-400">
                          {course.introLesson?.isActive === false ? 'مخفي' : 'ظاهر للطلاب'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              {/* Active Toggle */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-800/60 border border-slate-700">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400">
                    <Film className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">إظهار الحصة التعريفية لطلاب هذا الكورس</h3>
                    <p className="text-xs text-slate-400">تظهر في منتصف الصفحة تحت المصادر المتاحة وفوق الفيديوهات والملفات والاختبارات</p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={introLessonState.isActive !== false}
                    onChange={(e) => setIntroLessonState({ ...introLessonState, isActive: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-14 h-7 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>

              {/* Title Input */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">عنوان الحصة التعريفية:</label>
                <input
                  type="text"
                  value={introLessonState.title || ''}
                  onChange={(e) => setIntroLessonState({ ...introLessonState, title: e.target.value })}
                  placeholder="مثال: الحصة التعريفية لشرح المنصة"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Description Input */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">وصف وتوجيهات الحصة التعريفية (اختياري):</label>
                <textarea
                  rows={2}
                  value={introLessonState.description || ''}
                  onChange={(e) => setIntroLessonState({ ...introLessonState, description: e.target.value })}
                  placeholder="مثال: فيديو توضيحي وشرح تفصيلي للمنصة وكيفية تحقيق المئوية بإذن الله"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>

              {/* Video Upload Section (Direct File Upload & URL) */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-300">
                  رفع فيديو الحصة التعريفية من جهازك:
                </label>
                
                <div className="border-2 border-dashed border-amber-500/40 rounded-2xl p-6 text-center bg-slate-800/40 hover:bg-slate-800/70 transition flex flex-col items-center justify-center space-y-3">
                  <div className="p-3 bg-amber-500/10 rounded-2xl text-amber-400">
                    <Upload className="w-8 h-8" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">اختر ملف الفيديو لرفعه مباشرة</p>
                    <p className="text-xs text-slate-400 mt-1">يدعم صيغ MP4, WebM, MOV وغيرها</p>
                  </div>

                  <label className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs cursor-pointer shadow-lg shadow-amber-500/25 transition">
                    <span>{isUploadingIntroVideo ? 'جاري قراءة ورفع الفيديو...' : 'تصفح واختيار ملف الفيديو من جهازك'}</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={handleIntroVideoFileUpload}
                      className="hidden"
                      disabled={isUploadingIntroVideo}
                    />
                  </label>
                </div>
              </div>

              {/* Or Direct URL Input */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">أو رابط فيديو مباشر (URL / رابط استضافة):</label>
                <input
                  type="url"
                  value={introLessonState.videoUrl?.startsWith('data:') ? 'تم تحميل ملف فيديو محلي مشفر' : (introLessonState.videoUrl || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'تم تحميل ملف فيديو محلي مشفر') {
                      setIntroLessonState({ ...introLessonState, videoUrl: val });
                    }
                  }}
                  placeholder="https://example.com/video.mp4 أو رابط فيديو مباشر"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Video Preview if present */}
              {introLessonState.videoUrl && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                    <span className="flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>معاينة فيديو الحصة التعريفية المرفوع:</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIntroLessonState({ ...introLessonState, videoUrl: '' })}
                      className="text-rose-400 hover:text-rose-300 flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الفيديو المرفوع</span>
                    </button>
                  </div>

                  <div
                    className={`aspect-video w-full rounded-2xl overflow-hidden shadow-inner border ${
                      isDarkMode ? 'bg-[#060911] border-slate-800' : 'bg-[#eef3f9] border-slate-200'
                    }`}
                  >
                    <SmartVideoPlayer
                      key={`${introLessonState.videoUrl}-${introLessonState.backupUrl || ''}`}
                      url={introLessonState.videoUrl}
                      backupUrl={introLessonState.backupUrl}
                      title={introLessonState.title || 'معاينة الحصة التعريفية'}
                      isDarkMode={isDarkMode}
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIntroLessonState({
                      isActive: true,
                      title: 'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
                      videoUrl: '',
                      description: 'شاهد هذا الفيديو للتعرف على طريقة التدرب واستخدام السبورة الذكية ومجلدات الأخطاء لتحقيق نسبة 100% بإذن الله'
                    });
                  }}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
                >
                  إعادة ضبط الحقول
                </button>

                <button
                  type="button"
                  onClick={handleSaveIntroLesson}
                  disabled={isSavingIntroLesson}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs md:text-sm shadow-xl shadow-amber-500/25 transition cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSavingIntroLesson
                      ? 'جاري الحفظ...'
                      : `حفظ الآن — الحصة التعريفية (${courses.find((c) => c.id === selectedIntroCourseId)?.title || 'الكورس المحدد'}) 🎬`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 8: المميزات وروابط مجموعات التليجرام ================= */}
        {activeTab === 'features' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
                  <Sparkles className="w-6 h-6 text-amber-400" />
                  <span>إدارة المميزات وروابط مجموعات التليجرام لكل كورس</span>
                </h2>
                <p className="text-xs text-slate-400">
                  اختر الكورس أولاً، ثم خصص روابط مجموعات التليجرام وإعدادات تحديد المستوى وتحدي الأصدقاء الخاصة به
                </p>
              </div>

              <button
                type="button"
                onClick={handleSaveFeatures}
                disabled={isSavingFeatures}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs md:text-sm shadow-xl shadow-amber-500/25 transition cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {isSavingFeatures
                    ? 'جاري الحفظ...'
                    : `حفظ الآن — المميزات (${courses.find((c) => c.id === selectedFeaturesCourseId)?.title || 'الكورس المحدد'}) ⚡`}
                </span>
              </button>
            </div>

            {/* ================= اختيار الكورس للمميزات ================= */}
            <div className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-5 md:p-6 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-2xl">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base md:text-lg font-black text-white">
                      اختر الكورس لتعديل المميزات وروابط التليجرام الخاصة به:
                    </h3>
                    <p className="text-xs text-slate-400">
                      لكل كورس روابط جروبات تليجرام منفصلة (الأساسي والمناقشة) ومميزات مستقلة تماماً
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">الكورس المحدد للتعديل:</span>
                  <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-black">
                    {courses.find((c) => c.id === selectedFeaturesCourseId)?.title || courses[0]?.title}
                  </span>
                </div>
              </div>

              {/* Horizontal Course Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
                {courses.map((course, cIdx) => {
                  const isSelected = (selectedFeaturesCourseId || courses[0]?.id) === course.id;
                  const hasCustomLinks = Boolean(course.features?.telegramMainGroupUrl || course.features?.telegramDiscussionGroupUrl);

                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => handleSelectFeaturesCourse(course.id)}
                      className={`p-4 rounded-2xl border-2 text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/15 text-white shadow-xl ring-2 ring-amber-400/30 scale-[1.02]'
                          : 'border-slate-800 bg-slate-800/50 hover:bg-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-amber-400 text-slate-950 font-black' : 'bg-slate-700 text-slate-300'
                          }`}>
                            {cIdx + 1}
                          </span>
                          <span className="font-black text-xs md:text-sm truncate">
                            {course.title}
                          </span>
                        </div>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      </div>

                      <div className="flex items-center justify-between text-[10px] pt-2 border-t border-slate-700/60">
                        <span className={hasCustomLinks ? 'text-sky-400 font-bold' : 'text-slate-400'}>
                          {hasCustomLinks ? '✈️ روابط خاصة بالكورس' : 'الروابط الافتراضية'}
                        </span>
                        <span className="text-slate-400">
                          {course.features?.isDiagnosticEnabled === false || course.features?.isFriendsChallengeEnabled === false
                            ? 'بعض الميزات معطلة'
                            : 'كافة الميزات مفعلة'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              {/* Notice Banner */}
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-3">
                <Sparkles className="w-5 h-5 shrink-0 text-amber-400" />
                <div>
                  <span className="font-bold block">قسم المميزات الذهبية في واجهة الطلاب:</span>
                  <span className="text-[11px] text-slate-300">
                    تظهر كلمة المميزات بجانب كلمة &quot;احصائياتي&quot; باللون الذهبي للطلاب، وتحتوي بداخلها على 4 مستطيلات (جروب أقسام رعد الأساسي، جروب أقسام رعد المناقشة، اختبار تحديد مستوى الطالب، تحدي الأصدقاء).
                  </span>
                </div>
              </div>

              {/* المستطيل 1: رابط جروب أقسام رعد الأساسي */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-sky-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-sky-500 flex items-center justify-center text-white shadow-md shadow-sky-500/25">
                      <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white">رابط جروب أقسام رعد الأساسي (تليجرام)</h4>
                      <p className="text-[11px] text-slate-400">القناة والجروب الرسمي للتنبيهات والجداول والشروحات</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-400 border border-sky-500/30 font-bold">
                    المستطيل الأول
                  </span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] font-bold text-sky-300 block mb-1">اسم / عنوان الجروب الظاهر للطلاب:</label>
                    <input
                      type="text"
                      value={featuresState.telegramMainGroupTitle || ''}
                      onChange={(e) => setFeaturesState({ ...featuresState, telegramMainGroupTitle: e.target.value })}
                      placeholder="جروب أقسام رعد الأساسي"
                      className="w-full px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">رابط الجروب (تليجرام):</label>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="url"
                        value={featuresState.telegramMainGroupUrl || ''}
                        onChange={(e) => setFeaturesState({ ...featuresState, telegramMainGroupUrl: e.target.value })}
                        placeholder="https://t.me/your_main_group"
                        className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-sky-500"
                      />
                      {featuresState.telegramMainGroupUrl && (
                        <a
                          href={featuresState.telegramMainGroupUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>تجربة الرابط 🔗</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* المستطيل 2: رابط جروب أقسام رعد المناقشة */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-indigo-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/25">
                      <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white">رابط ومسمى جروب المناقشة (تليجرام)</h4>
                      <p className="text-[11px] text-slate-400">مجموعة نقاش وتفاعل واستفسارات الطلاب وتبادل الشروحات</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 font-bold">
                    المستطيل الثاني
                  </span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] font-bold text-indigo-300 block mb-1">اسم / عنوان الجروب الظاهر للطلاب:</label>
                    <input
                      type="text"
                      value={featuresState.telegramDiscussionGroupTitle || ''}
                      onChange={(e) => setFeaturesState({ ...featuresState, telegramDiscussionGroupTitle: e.target.value })}
                      placeholder="جروب أقسام رعد المناقشة"
                      className="w-full px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">رابط الجروب (تليجرام):</label>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <input
                        type="url"
                        value={featuresState.telegramDiscussionGroupUrl || ''}
                        onChange={(e) => setFeaturesState({ ...featuresState, telegramDiscussionGroupUrl: e.target.value })}
                        placeholder="https://t.me/your_discussion_group"
                        className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-indigo-500"
                      />
                      {featuresState.telegramDiscussionGroupUrl && (
                        <a
                          href={featuresState.telegramDiscussionGroupUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>تجربة الرابط 💬</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* رابط جروب أو بوت تجارب المتفوقين (في الفوتر) */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-amber-500/35 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white">رابط جروب أو بوت «تجارب المتفوقين» (الفوتر)</h4>
                      <p className="text-[11px] text-slate-400">
                        يفتح للطالب مباشرة عند الضغط على «تجارب المتفوقين» في الروابط السريعة بالفوتر
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                    رابط الفوتر
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <input
                    type="url"
                    value={featuresState.topAchieversUrl ?? lockSettings.topAchieversUrl ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFeaturesState({ ...featuresState, topAchieversUrl: val });
                      setLockSettings((prev) => ({ ...prev, topAchieversUrl: val }));
                    }}
                    placeholder="https://t.me/raad_top_achievers"
                    className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-amber-500"
                  />
                  {(featuresState.topAchieversUrl || lockSettings.topAchieversUrl) && (
                    <a
                      href={(() => {
                        const raw = (featuresState.topAchieversUrl || lockSettings.topAchieversUrl || '').trim();
                        return raw.startsWith('http') ? raw : `https://t.me/${raw.replace(/^@/, '')}`;
                      })()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>تجربة الرابط</span>
                    </a>
                  )}
                </div>
              </div>

              {/* المستطيل 3: اختبار تحديد مستوى الطالب */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-emerald-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400">
                      <Target className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white">المستطيل الثالث: اختبار تحديد مستوى الطالب</h4>
                      <p className="text-[11px] text-slate-400">
                        يتيح للطالب اختيار أي مصدر والاختبار على أي عدد من الاختبارات (عشوائياً أو يدوياً)
                      </p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={featuresState.isDiagnosticEnabled !== false}
                      onChange={(e) => setFeaturesState({ ...featuresState, isDiagnosticEnabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>
              </div>

              {/* المستطيل 4: تحدي الأصدقاء */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-amber-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white">المستطيل الرابع: تحدي الأصدقاء</h4>
                      <p className="text-[11px] text-slate-400">
                        إنشاء أو انضمام لتحدي، واختيار عدد الاختبارات (1، 3، 5، 7، 10)، واستخراج كود لمشاركته ومنافسة صديق
                      </p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={featuresState.isFriendsChallengeEnabled !== false}
                      onChange={(e) => setFeaturesState({ ...featuresState, isFriendsChallengeEnabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFeaturesState({
                      telegramMainGroupUrl: 'https://t.me/raad_qiyas_main',
                      telegramDiscussionGroupUrl: 'https://t.me/raad_qiyas_discussion',
                      isDiagnosticEnabled: true,
                      isFriendsChallengeEnabled: true,
                    });
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
                >
                  إعادة ضبط الروابط الافتراضية
                </button>

                <button
                  type="button"
                  onClick={handleSaveFeatures}
                  disabled={isSavingFeatures}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs md:text-sm shadow-xl shadow-amber-500/25 transition cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSavingFeatures
                      ? 'جاري الحفظ...'
                      : `حفظ الآن — المميزات (${courses.find((c) => c.id === selectedFeaturesCourseId)?.title || 'الكورس المحدد'}) ⚡`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB: الفوتر (روابط تابعنا وتجارب المتفوقين) ================= */}
        {activeTab === 'footer' && (
          <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
                    <LinkIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-lg md:text-xl font-black text-white">
                      إعدادات روابط الفوتر (تابعنا وتجارب المتفوقين)
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      تحكم مباشر في روابط الجروبات والقنوات الظاهرة للطلاب في فوتر المنصة بالكامل
                    </p>
                  </div>
                </div>
              </div>

              {/* 1. رابط جروب أو قناة «تابعنا» */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-sky-500/35 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center">
                      <Send className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">رابط «تابعنا» (أيقونة التليجرام)</h3>
                      <p className="text-[11px] text-slate-400">
                        يفتح للطالب مباشرة عند الضغط على أيقونة التليجرام الدائرية أسفل قسم «تابعنا» في الفوتر
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold">
                    تابعنا
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={footerSettings.followUsUrl}
                    onChange={(e) =>
                      setFooterSettings((prev) => ({ ...prev, followUsUrl: e.target.value }))
                    }
                    placeholder="https://t.me/raad_aksam"
                    className="flex-1 w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-sky-500 text-left"
                  />
                  {footerSettings.followUsUrl.trim() && (
                    <a
                      href={(() => {
                        const raw = footerSettings.followUsUrl.trim();
                        return raw.startsWith('http') ? raw : `https://t.me/${raw.replace(/^@/, '')}`;
                      })()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>تجربة الرابط</span>
                    </a>
                  )}
                </div>
              </div>

              {/* 2. رابط جروب أو بوت «تجارب المتفوقين» */}
              <div className="p-5 rounded-2xl bg-slate-800/60 border border-amber-500/35 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">رابط «تجارب المتفوقين»</h3>
                      <p className="text-[11px] text-slate-400">
                        يفتح للطالب مباشرة عند الضغط على رابط «تجارب المتفوقين» في عمود الروابط السريعة بالفوتر
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                    تجارب المتفوقين
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={footerSettings.topAchieversUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFooterSettings((prev) => ({ ...prev, topAchieversUrl: val }));
                      setLockSettings((prev) => ({ ...prev, topAchieversUrl: val }));
                      setFeaturesState((prev) => ({ ...prev, topAchieversUrl: val }));
                    }}
                    placeholder="https://t.me/raad_top_achievers"
                    className="flex-1 w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-amber-500 text-left"
                  />
                  {footerSettings.topAchieversUrl.trim() && (
                    <a
                      href={(() => {
                        const raw = footerSettings.topAchieversUrl.trim();
                        return raw.startsWith('http') ? raw : `https://t.me/${raw.replace(/^@/, '')}`;
                      })()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>تجربة الرابط</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Save Footer Button */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleSaveFooter}
                  disabled={isSavingFooter}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs md:text-sm shadow-xl shadow-sky-600/25 transition cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingFooter ? 'جاري الحفظ...' : 'حفظ الآن (روابط الفوتر) ⚡'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ================= MODAL: SET STUDENT DAYS (WITH QUICK BUTTONS & UNLIMITED) ================= */}
      {studentForDaysModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl text-right space-y-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
                  <Calendar className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white">
                    تحديد اشتراك الطالب: {studentForDaysModal.name}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">{studentForDaysModal.email}</p>
                </div>
              </div>
              <button
                onClick={() => setStudentForDaysModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Access Buttons */}
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-2">وصول سريع لعدد الأيام:</label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(7)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 7
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ⚡ أسبوع (7 أيام)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(15)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 15
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ⚡ 15 يوم
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(30)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 30
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  🗓️ شهر (30 يوم)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(60)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 60
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  🗓️ شهرين (60 يوم)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(90)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 90
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  🗓️ 3 شهور (90 يوم)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(180)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition ${
                    selectedDaysAmount === 180
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  🗓️ 6 شهور (180 يوم)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDaysAmount(365)}
                  className={`p-2.5 rounded-2xl border text-xs font-bold text-center transition col-span-2 ${
                    selectedDaysAmount === 365
                      ? 'bg-blue-600 border-blue-400 text-white shadow-md'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  🗓️ سنة كاملة (365 يوم)
                </button>
              </div>
            </div>

            {/* Custom Input */}
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1">أو أدخل عدد الأيام يدويًا لأي مدة تريدها:</label>
              <input
                type="number"
                min="1"
                max="2000"
                value={selectedDaysAmount}
                onChange={(e) => setSelectedDaysAmount(Math.max(1, Number(e.target.value)))}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* VIP Promotion Card */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-950/40 via-yellow-950/30 to-slate-900 border-2 border-amber-500/40 flex items-center justify-between gap-3 shadow-md">
              <div>
                <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-400" />
                  <span>ترقية الحساب إلى VIP ماسي 👑:</span>
                </span>
                <span className="text-[10px] text-slate-300 mt-0.5 block">
                  وصول كامل ومفتوح بدون تقييد مع شارة VIP الذهبية في حسابه
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSaveStudentDays(false, true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-black transition shadow-md shadow-amber-500/30 cursor-pointer shrink-0"
              >
                حفظ الآن (تفعيل VIP) 👑
              </button>
            </div>

            {/* Freeze / Pause & Resume Counter */}
            <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-purple-500/30 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-black text-purple-300 flex items-center gap-1.5">
                  <Pause className="w-4 h-4 text-purple-400" />
                  <span>قفل / استئناف العداد:</span>
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {studentForDaysModal.isCounterPaused
                    ? `العداد موقوف حالياً (متبقي ${studentForDaysModal.pausedRemainingDays || 0} يوم محفوظة)`
                    : 'قفل العداد يوقف تناقص الأيام ويجمدها حتى تقوم باستئنافها'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleTogglePauseCounter(studentForDaysModal, true)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black transition shadow-sm cursor-pointer shrink-0 flex items-center gap-1.5 ${
                  studentForDaysModal.isCounterPaused
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-purple-600 hover:bg-purple-500 text-white'
                }`}
              >
                {studentForDaysModal.isCounterPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{studentForDaysModal.isCounterPaused ? 'استئناف العداد ▶️' : 'قفل العداد ⏸️'}</span>
              </button>
            </div>

            {/* Reset to Unspecified */}
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-amber-300 block">إعادة لـ "غير محدد" ⏳:</span>
                <span className="text-[10px] text-slate-400">تصفير الأيام وإقفال المنصة عليه حتى تعيد تحديد المدة</span>
              </div>
              <button
                type="button"
                onClick={() => handleResetToUnspecified(studentForDaysModal.id, studentForDaysModal.name)}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-bold transition cursor-pointer shrink-0"
              >
                تعيين غير محدد
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setStudentForDaysModal(null)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => handleSaveStudentDays(false, false)}
                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow-lg shadow-blue-600/25 cursor-pointer"
              >
                حفظ الآن (عدد الأيام)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: INDIVIDUAL STUDENT BLOCK MODAL ================= */}
      {studentForBlockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-right space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5 text-rose-400">
                <Lock className="w-6 h-6" />
                <h3 className="text-lg font-black text-white">
                  قفل المنصة على: {studentForBlockModal.name}
                </h3>
              </div>
              <button
                onClick={() => setStudentForBlockModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-300 block">اختر سبب ورسالة القفل لهذا الطالب:</label>
              
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setBlockReasonType('maintenance')}
                  className={`w-full text-right p-3 rounded-2xl border text-xs font-bold transition flex items-center gap-3 ${
                    blockReasonType === 'maintenance'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400'
                  }`}
                >
                  <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div>بداعي الصيانة (مع صورة المفك والمعدات)</div>
                    <span className="text-[10px] text-slate-400 font-normal">تظهر له رسالة أن هناك أعمال صيانة تجري بالمنصة</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBlockReasonType('subscription')}
                  className={`w-full text-right p-3 rounded-2xl border text-xs font-bold transition flex items-center gap-3 ${
                    blockReasonType === 'subscription'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400'
                  }`}
                >
                  <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div>انتهاء الاشتراك (مع زر الواتساب للتجديد)</div>
                    <span className="text-[10px] text-slate-400 font-normal">تظهر له رسالة انتهاء الاشتراك مع رابط واتساب المشرف</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBlockReasonType('supervisor')}
                  className={`w-full text-right p-3 rounded-2xl border text-xs font-bold transition flex items-center gap-3 ${
                    blockReasonType === 'supervisor'
                      ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div>قام المشرف بقفل المنصة عليك</div>
                    <span className="text-[10px] text-slate-400 font-normal">إشعار إداري مباشر بتعليق الحساب من قِبل المشرف</span>
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1">رسالة مخصصة إضافية للطالب (اختياري):</label>
              <textarea
                rows={2}
                value={blockCustomMessage}
                onChange={(e) => setBlockCustomMessage(e.target.value)}
                placeholder="اكتب ملاحظة أو توجيه للطالب..."
                className="w-full p-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStudentForBlockModal(null)}
                className="px-3 py-2 text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveIndividualBlock}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition shadow-lg shadow-rose-600/25"
              >
                حفظ الآن (قفل الطالب)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: DELETE STUDENT (PERMANENT VS NORMAL) ================= */}
      {deletingStudent && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-black/80 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-right space-y-6">
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl w-fit mx-auto">
              <ShieldAlert className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-xl font-black text-white text-center">
                خيارات حذف حساب: {deletingStudent.name}
              </h3>
              <p className="text-xs text-slate-400 text-center mt-2 font-mono">
                {deletingStudent.email}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                disabled={isDeletingStudent}
                onClick={() => handleConfirmDelete(true)}
                className="w-full p-4 rounded-2xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/50 text-rose-300 font-bold text-right transition group disabled:opacity-50"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-black text-white">🚫 حذف دائم وحظر كامل</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-rose-500 text-white font-bold">نهائي</span>
                </div>
                <p className="text-xs text-rose-300/80">
                  لو ضغطته لا يمكنه تسجيل الدخول أو إنشاء حساب بهذا الحساب (البريد أو تليجرام) أبداً في المنصة.
                </p>
              </button>

              <button
                type="button"
                disabled={isDeletingStudent}
                onClick={() => handleConfirmDelete(false)}
                className="w-full p-4 rounded-2xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 font-bold text-right transition disabled:opacity-50"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-black text-white">🔄 حذف عادي للحساب</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300">عادي</span>
                </div>
                <p className="text-xs text-slate-400">
                  يحذف الحساب ويصفّر جميع بياناته (الدورات المفعلة، الاسم، الألوان، المجلدات والاختبارات)، وعند دخوله بنفس الحساب يبدأ من الصفر كطالب جديد.
                </p>
              </button>
            </div>

            <button
              type="button"
              disabled={isDeletingStudent}
              onClick={() => setDeletingStudent(null)}
              className="w-full py-2.5 rounded-xl text-xs text-slate-400 hover:text-white transition"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* ================= MODAL: ADD / EDIT SECTION ================= */}
      {isAddingSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
          <form
            onSubmit={editingSection ? handleUpdateSection : handleCreateSection}
            className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4"
          >
            <h3 className="text-lg font-bold text-white">
              {editingSection ? 'تعديل بيانات القسم' : 'إضافة قسم تعليمي جديد'}
            </h3>
            <div>
              <label className="text-xs font-bold text-slate-400 block mb-1">عنوان القسم:</label>
              <input
                type="text"
                required
                placeholder="مثال: قسم التناظر اللفظي المتقدم..."
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                autoFocus
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 block mb-1">الوصف:</label>
              <textarea
                placeholder="شرح موجز للقسم..."
                value={newSectionDesc}
                onChange={(e) => setNewSectionDesc(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 block mb-1">
                رقم ترتيب القسم (يظهر للطالب وفق هذا الترتيب 1، 2، 3...):
              </label>
              <input
                type="number"
                min={1}
                value={newSectionOrder}
                onChange={(e) => setNewSectionOrder(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-amber-300 font-bold focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddingSection(false);
                  setEditingSection(null);
                }}
                className="px-3 py-2 text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl"
              >
                {editingSection ? 'حفظ الآن' : 'حفظ الآن (إضافة القسم)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: ADD / EDIT RESOURCE ================= */}
      {isAddingResource && (() => {
        const resolvedModalSecId =
          newResourceSectionId ||
          editingResource?.sectionId ||
          selectedSectionId ||
          effectiveSectionId ||
          sections[0]?.id ||
          '';

        const previewResource: ResourceItem = {
          id: editingResource?.id || 'preview',
          sectionId: resolvedModalSecId,
          title: newResourceTitle.trim() || 'اسم المصدر التعليمي',
          order: Number(newResourceOrder) || 1,
          colorMode: newResourceColorMode,
          colorPrimary: newResourceColorPrimary,
          colorSecondary: newResourceColorSecondary,
          imageUrl: newResourceImageUrl.trim(),
        };
        const previewVisual = getResourceVisualStyle(previewResource, {
          isSelected: true,
          isDarkMode: true,
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto">
            <form
              onSubmit={editingResource ? handleUpdateResource : handleCreateResource}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 max-w-lg w-full my-auto space-y-4 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <h3 className="text-lg font-bold text-white">
                  {editingResource ? 'تعديل المصدر وتخصيص مظهره' : 'إضافة مصدر جديد للقسم'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingResource(false);
                    setEditingResource(null);
                    setNewResourceSectionId('');
                  }}
                  className="p-1.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {sections.length > 0 && (
                <div>
                  <label className="text-xs font-bold text-slate-400 block mb-1">الكورس والقسم التابع له المصدر:</label>
                  <select
                    value={resolvedModalSecId}
                    onChange={(e) => setNewResourceSectionId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    {sections.map((sec) => {
                      const crs = courses.find((c) => c.id === (sec.courseId || courses[0]?.id || 'course_default_1'));
                      return (
                        <option key={sec.id} value={sec.id}>
                          {crs ? `${crs.title} — ${sec.title}` : sec.title}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-400 block mb-1">عنوان المصدر:</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: بنك أسئلة الهندسة والزوايا..."
                  value={newResourceTitle}
                  onChange={(e) => setNewResourceTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-400 block mb-1">الوصف:</label>
                <textarea
                  placeholder="وصف للمصدر..."
                  value={newResourceDesc}
                  onChange={(e) => setNewResourceDesc(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-400 block mb-1">
                  رقم ترتيب المصدر داخل القسم (1، 2، 3...):
                </label>
                <input
                  type="number"
                  min={1}
                  value={newResourceOrder}
                  onChange={(e) => setNewResourceOrder(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-emerald-300 font-bold focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              {/* ================= COLOR & GRADIENT PICKER ================= */}
              <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <Palette className="w-4 h-4 text-emerald-400" />
                    <span>تخصيص لون المصدر</span>
                  </span>
                  <span className="text-[10px] text-slate-400">لون واحد أو لونين ممزوجين</span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'default' as const, label: 'لون المنصة' },
                    { id: 'solid' as const, label: 'لون واحد' },
                    { id: 'gradient' as const, label: 'لونين ممزوجين' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewResourceColorMode(opt.id)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                        newResourceColorMode === opt.id
                          ? 'bg-emerald-600 border-emerald-400 text-white shadow-sm'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {newResourceColorMode !== 'default' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 cursor-pointer">
                      <span className="text-[11px] font-bold text-slate-200">
                        {newResourceColorMode === 'gradient' ? 'اللون الأول' : 'لون المصدر'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {newResourceColorPrimary}
                        </span>
                        <input
                          type="color"
                          value={newResourceColorPrimary}
                          onChange={(e) => setNewResourceColorPrimary(e.target.value)}
                          className="w-7 h-7 rounded-lg bg-transparent border-0 cursor-pointer"
                        />
                      </div>
                    </label>

                    {newResourceColorMode === 'gradient' && (
                      <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 cursor-pointer">
                        <span className="text-[11px] font-bold text-slate-200">اللون الثاني (الممزوج)</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-slate-400 uppercase">
                            {newResourceColorSecondary}
                          </span>
                          <input
                            type="color"
                            value={newResourceColorSecondary}
                            onChange={(e) => setNewResourceColorSecondary(e.target.value)}
                            className="w-7 h-7 rounded-lg bg-transparent border-0 cursor-pointer"
                          />
                        </div>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* ================= RESOURCE LEFT-SIDE IMAGE ================= */}
              <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-sky-400" />
                    <span>صورة المصدر (تظهر على جهة اليسار بجانب الاسم)</span>
                  </span>
                  {newResourceImageUrl && (
                    <button
                      type="button"
                      onClick={() => setNewResourceImageUrl('')}
                      className="text-[10px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-xs font-black flex items-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingResourceImage ? 'جاري التجهيز...' : 'رفع صورة من الجهاز'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleResourceImageFileUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="أو ضع رابط الصورة مباشرة (https://...)"
                    value={newResourceImageUrl}
                    onChange={(e) => setNewResourceImageUrl(e.target.value)}
                    dir="ltr"
                    className="flex-1 min-w-[160px] px-3 py-2 text-[11px] rounded-xl bg-slate-900 border border-slate-700 text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Live Preview */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-400 block">معاينة شكل المصدر لدى الطالب:</span>
                <div
                  data-preserve-colors={previewVisual.hasCustomColor ? 'true' : undefined}
                  style={
                    previewVisual.hasCustomColor
                      ? previewVisual.style
                      : { backgroundColor: systemSettings.activeTheme?.primary || '#2563eb', color: '#ffffff' }
                  }
                  className="px-3.5 py-2.5 rounded-xl border border-white/25 flex items-center justify-between gap-2.5 shadow-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={previewVisual.badgeStyle}
                      className="text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-md bg-white/20 text-white shrink-0"
                    >
                      {String(previewResource.order).padStart(2, '0')}
                    </span>
                    <span className="text-xs sm:text-sm font-bold truncate">{previewResource.title}</span>
                  </div>
                  {newResourceImageUrl.trim() && (
                    <img
                      src={newResourceImageUrl.trim()}
                      alt="معاينة صورة المصدر"
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/30 shadow-xs"
                    />
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingResource(false);
                    setEditingResource(null);
                    setNewResourceSectionId('');
                  }}
                  className="px-3 py-2 text-xs text-slate-400 hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl"
                >
                  {editingResource ? 'حفظ الآن' : 'حفظ الآن (إضافة المصدر)'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ================= MODAL: ADD / EDIT CONTENT ITEM ================= */}
      {isAddingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/75 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full my-auto space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                {itemType === 'video' ? (
                  <>
                    <Video className="w-5 h-5 text-blue-400" />
                    <span>{editingItem ? 'تعديل الفيديو التعليمي' : 'قسم رفع وإضافة فيديو تعليمي جديد'}</span>
                  </>
                ) : itemType === 'exam' ? (
                  <>
                    <Award className="w-5 h-5 text-amber-400" />
                    <span>{editingItem ? 'تعديل الاختبار التفاعلي والأسئلة' : 'قسم إنشاء وإضافة اختبار تفاعلي جديد'}</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-5 h-5 text-emerald-400" />
                    <span>{editingItem ? 'تعديل بيانات الملف والمستند' : 'قسم رفع وإضافة ملف أو ملخص جديد'}</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAddingItem(false);
                  clearContentItemModalDraft();
                }}
                className="text-slate-400 hover:text-white text-xs"
              >
                إلغاء
              </button>
            </div>

            {/* Reassurance Banner: Upload safety & preservation */}
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-400" />
              <div>
                <span className="font-bold block">رفع آمن ومستقل بالكامل:</span>
                <span className="text-[11px] text-slate-300">
                  يتم رفع وحفظ هذا العنصر كملف جديد ومستقل بالكامل عالمنصة، مع بقاء كافة الملفات والمحتويات الموجودة سابقاً دون أي تغيير أو مساس بها ✓
                </span>
              </div>
            </div>

            {/* Section & Resource Target Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-800/60 rounded-2xl border border-slate-700/80">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">القسم المستهدف:</label>
                <select
                  value={modalSectionId}
                  onChange={(e) => {
                    const secId = e.target.value;
                    setModalSectionId(secId);
                    const firstRes = resources.find((r) => r.sectionId === secId);
                    if (firstRes) setModalResourceId(firstRes.id);
                    else setModalResourceId('');
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white font-bold focus:border-blue-500 focus:outline-none cursor-pointer"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">المصدر التابع له:</label>
                <select
                  value={modalResourceId}
                  onChange={(e) => setModalResourceId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-bold focus:border-emerald-500 focus:outline-none cursor-pointer"
                >
                  {resources.filter((r) => r.sectionId === modalSectionId).length === 0 ? (
                    <option value="">-- المحتوى العام التلقائي للقسم --</option>
                  ) : (
                    resources
                      .filter((r) => r.sectionId === modalSectionId)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))
                  )}
                </select>
              </div>
            </div>

            {/* Type selector */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setItemType('video')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  itemType === 'video'
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <Video className="w-4 h-4" />
                <span>فيديو</span>
              </button>

              <button
                type="button"
                onClick={() => setItemType('exam')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  itemType === 'exam'
                    ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>اختبار</span>
              </button>

              <button
                type="button"
                onClick={() => setItemType('file')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                  itemType === 'file'
                    ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>ملف / مستند</span>
              </button>
            </div>

            {/* Basic Info */}
            <div>
              <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                <label className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                  <span>
                    {itemType === 'video' ? 'اسم / عنوان الفيديو:' : itemType === 'exam' ? 'اسم / عنوان الاختبار:' : 'اسم / عنوان الملف أو المستند:'}
                  </span>
                  <span className="text-rose-400">*</span>
                </label>
                {itemTitle.trim().length > 0 ? (
                  <span className="text-[11px] font-black text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-sm animate-in fade-in duration-150">
                    <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                    <span>الاسم مثبت ومحفوظ ✓ ({itemTitle.trim()})</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500 font-bold">
                    (اكتب الاسم هنا وسيتم تثبيته تلقائياً ✓)
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  ref={titleInputRef}
                  type="text"
                  name="custom_content_title_protect"
                  id="item-title-field"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  required
                  placeholder={itemType === 'video' ? 'مثال: شرح درس التناظر اللفظي 1...' : itemType === 'exam' ? 'مثال: اختبار القدرات العام...' : 'مثال: ملخص ومذكرة القوانين...'}
                  value={itemTitle}
                  onChange={(e) => updateItemTitle(e.target.value, true)}
                  onBlur={() => {
                    if (itemTitle) {
                      itemTitleRef.current = itemTitle;
                      pinnedTitleRef.current = itemTitle;
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                  className={`w-full py-2.5 px-3.5 text-xs rounded-xl bg-slate-800 border text-white focus:outline-none font-bold transition ${
                    itemTitle.trim().length > 0
                      ? 'border-emerald-500/60 focus:border-emerald-400 pl-9'
                      : 'border-slate-700 focus:border-blue-500'
                  }`}
                />
                {itemTitle.trim().length > 0 && (
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shadow-sm">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                )}
              </div>
              {itemTitle.trim().length > 0 && (
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-400/90 mt-1">
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>هذا الاسم مثبت ومحمي ولن يتغير أو يختفي عند لصق الرابط أو رفع الملف وسيتم الحفظ والنشر به مباشرة ✓</span>
                </div>
              )}
            </div>

            {/* Video Duration & Quick Presets (كتابة المدة أو الضغط على زر فيديو تعليمي) */}
            {itemType === 'video' && (
              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-blue-500/40 space-y-2.5 shadow-md">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-black text-blue-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-400" />
                    <span>عرض مدة الفيديو أو عبارة "فيديو تعليمي" تحته:</span>
                  </label>
                  <div>
                    {showAsEducationalVideo ? (
                      <span className="text-xs font-mono font-black text-emerald-300 bg-emerald-500/20 px-2.5 py-1 rounded-xl border border-emerald-500/40 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                        <span>سيظهر تحت الفيديو: <strong>"فيديو تعليمي"</strong> (تم الاختيار ✓)</span>
                      </span>
                    ) : (
                      <span className="text-xs font-mono font-black text-blue-300 bg-blue-500/20 px-2.5 py-1 rounded-xl border border-blue-500/40">
                        ⏱️ سيظهر تحت الفيديو: {itemDurationMinutes || 15} دقيقة
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {/* كتابة عدد الدقائق */}
                  <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-xl border border-blue-500/40">
                    <span className="text-xs text-slate-300 font-bold">عدد الدقائق:</span>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={itemDurationMinutes}
                      onChange={(e) => {
                        setItemDurationMinutes(Math.max(1, Number(e.target.value) || 15));
                        setShowAsEducationalVideo(false);
                      }}
                      placeholder="15"
                      className="w-20 px-2 py-1 text-xs rounded-lg bg-slate-800 border border-slate-700 text-white font-mono text-center font-black focus:outline-none focus:border-blue-400"
                    />
                    <span className="text-xs text-slate-400 font-bold">دقيقة</span>
                  </div>

                  {/* كلمة "فيديو تعليمي" بجانب عدد دقائق الفيديو مباشرة */}
                  <button
                    type="button"
                    onClick={() => setShowAsEducationalVideo(!showAsEducationalVideo)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 border cursor-pointer ${
                      showAsEducationalVideo
                        ? 'bg-emerald-600 text-white border-emerald-400 shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50 scale-[1.02]'
                        : 'bg-slate-900 hover:bg-slate-800 text-emerald-400 border-emerald-500/40 hover:border-emerald-400'
                    }`}
                    title="الضغط هنا يظهر عبارة 'فيديو تعليمي' تحت الفيديو بدلاً من عدد الدقائق"
                  >
                    <Video className="w-4 h-4 text-emerald-300" />
                    <span>فيديو تعليمي</span>
                    {showAsEducationalVideo ? (
                      <span className="bg-emerald-500 text-slate-950 rounded-full px-1.5 py-0.2 text-[10px] font-black">
                        ✓ مفعل للظهور
                      </span>
                    ) : (
                      <span className="text-[10px] text-emerald-400/80 font-bold">(اضغط هنا لاختيارها)</span>
                    )}
                  </button>

                  {/* Quick Preset Buttons (دقائق سريعة) */}
                  <button
                    type="button"
                    onClick={() => {
                      setItemDurationMinutes(15);
                      setShowAsEducationalVideo(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1 border cursor-pointer ${
                      !showAsEducationalVideo && itemDurationMinutes === 15
                        ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-600/30 ring-2 ring-blue-400/50'
                        : 'bg-slate-900/90 hover:bg-slate-800 text-blue-300 border-blue-500/30'
                    }`}
                  >
                    <span>15 دقيقة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setItemDurationMinutes(30);
                      setShowAsEducationalVideo(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1 border cursor-pointer ${
                      !showAsEducationalVideo && itemDurationMinutes === 30
                        ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-600/30 ring-2 ring-blue-400/50'
                        : 'bg-slate-900/90 hover:bg-slate-800 text-blue-300 border-blue-500/30'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>30 دقيقة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setItemDurationMinutes(45);
                      setShowAsEducationalVideo(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1 border cursor-pointer ${
                      !showAsEducationalVideo && itemDurationMinutes === 45
                        ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-600/30 ring-2 ring-blue-400/50'
                        : 'bg-slate-900/90 hover:bg-slate-800 text-blue-300 border-blue-500/30'
                    }`}
                  >
                    <span>45 دقيقة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setItemDurationMinutes(60);
                      setShowAsEducationalVideo(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1 border cursor-pointer ${
                      !showAsEducationalVideo && itemDurationMinutes === 60
                        ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-600/30 ring-2 ring-blue-400/50'
                        : 'bg-slate-900/90 hover:bg-slate-800 text-blue-300 border-blue-500/30'
                    }`}
                  >
                    <span>60 دقيقة</span>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-slate-400 block mb-1">الوصف والملاحظات:</label>
              <input
                type="text"
                autoComplete="off"
                placeholder="وصف مختصر اختياري..."
                value={itemDesc}
                onChange={(e) => updateItemDesc(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
                className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Video or File options */}
            {(itemType === 'video' || itemType === 'file') && (
              <div className="space-y-3 p-4 bg-slate-800/60 rounded-2xl border border-slate-700">
                <span className="text-xs font-bold text-slate-300 block">طريقة إضافة الملف / الفيديو:</span>
                {editingItem && (itemFileName || itemUrl) && (
                  <div className="p-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center justify-between">
                    <span className="truncate">
                      <strong>الملف/الرابط الحالي المحفوظ:</strong> {itemFileName || itemUrl}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold shrink-0">
                      محفوظ بأمان ✓
                    </span>
                  </div>
                )}
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">
                    رابط مباشر أو رابط Google Drive / Dropbox (URL):
                  </label>
                  <input
                    type="text"
                    name="custom_content_url_protect"
                    id="item-url-field"
                    autoComplete="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    placeholder="https://drive.google.com/... أو https://..."
                    value={itemUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItemUrl(val);
                      setItemBackupUrl('');
                      if (!val.trim().startsWith('/api/media/') && !val.trim().startsWith('data:')) {
                        setItemFileData('');
                      }
                      const preserved = itemTitleRef.current || pinnedTitleRef.current || (editingItem ? editingItem.title : '');
                      if (preserved) {
                        setItemTitle((prev) => prev || preserved);
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text')?.trim();
                      if (pasted) {
                        e.preventDefault();
                        setItemUrl(pasted);
                        setItemBackupUrl('');
                        if (!pasted.startsWith('/api/media/') && !pasted.startsWith('data:')) {
                          setItemFileData('');
                        }
                      }
                      const preserved = itemTitleRef.current || pinnedTitleRef.current || (editingItem ? editingItem.title : '');
                      if (preserved) {
                        setItemTitle((prev) => prev || preserved);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white font-mono"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    يمكنك لصق رابط Google Drive أو رابط خارجي مباشر لفتح وتحميل الملف بسرعة فائقة.
                  </p>
                </div>
                <div className="text-center text-xs text-slate-500 font-bold">— أو رفع ملف مباشر من جهازك —</div>
                <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-700 space-y-2.5">
                  <label className="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs cursor-pointer shadow-lg shadow-blue-600/25 transition">
                    <Upload className="w-4 h-4" />
                    <span>
                      {itemType === 'video' ? 'اضغط لاختيار ورفع فيديو من جهازك 🎥' : 'اضغط لاختيار ورفع ملف / مستند من جهازك 📁'}
                    </span>
                    <input
                      type="file"
                      accept={itemType === 'video' ? 'video/*,.mp4,.webm,.mkv,.mov,.avi,.m4v,.wmv,.flv,.3gp' : '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.png,.jpg,.jpeg,.txt,*'}
                      onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 text-center">
                    {itemType === 'video'
                      ? 'يدعم جميع صيغ الفيديو (MP4, MOV, WebM, MKV, AVI) ويحوّلها تلقائياً لتعمل بسلاسة على جميع الأجهزة ✓.'
                      : 'يدعم ملفات PDF، Word، مستندات، عروض وصور مع الحفظ الآمن في المنصة.'}
                  </p>

                  {/* Server Upload Progress Bar */}
                  {isUploadingServerFile && (
                    <div className="space-y-1.5 p-3 rounded-xl bg-blue-950/70 border border-blue-500/40 animate-pulse">
                      <div className="flex items-center justify-between text-xs text-blue-300 font-bold">
                        <span className="flex items-center gap-1.5">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-400" />
                          <span>
                            {serverUploadProgress >= 100
                              ? 'جاري تجهيز وتهيئة الفيديو للتشغيل السريع على جميع الأجهزة...'
                              : 'جاري رفع وحفظ الملف على خادم المنصة...'}
                          </span>
                        </span>
                        <span className="font-mono">%{serverUploadProgress}</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-500 via-indigo-400 to-emerald-400 transition-all duration-150 rounded-full"
                          style={{ width: `${Math.max(5, serverUploadProgress)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {itemFileName && (
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300">
                      <span className="flex items-center gap-1.5 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>تم اختيار: {itemFileName} ({itemFileSize})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setItemFileData('');
                          setItemFileName('');
                          setItemFileSize('');
                        }}
                        className="text-rose-400 hover:text-rose-300 font-bold underline text-[10px] cursor-pointer"
                      >
                        إلغاء الملف
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Video Preview inside Content Item Modal */}
                {itemType === 'video' && itemUrl.trim() && !isUploadingServerFile && !itemUrl.trim().startsWith('blob:') && (
                  <div className="space-y-1.5 pt-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                      <span>معاينة سريعة للفيديو قبل الحفظ:</span>
                      {itemUrl.includes('/api/media/') && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-black">
                          محفوظ في Firebase ⚡
                        </span>
                      )}
                    </div>
                    <div
                      className={`aspect-video w-full rounded-2xl overflow-hidden border ${
                        isDarkMode ? 'bg-[#060911] border-slate-700' : 'bg-[#eef3f9] border-slate-200'
                      }`}
                    >
                      <SmartVideoPlayer
                        url={itemUrl.trim()}
                        backupUrl={itemBackupUrl || editingItem?.backupUrl}
                        title={itemTitle || 'معاينة الفيديو'}
                        isDarkMode={isDarkMode}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Link Exams and Files to Video */}
            {itemType === 'video' && (
              <div className="space-y-4 p-4 bg-slate-800/80 rounded-2xl border border-slate-700/80">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-700">
                  <LinkIcon className="w-4 h-4 text-amber-400" />
                  <div>
                    <span className="text-xs font-black text-amber-300 block">
                      ربط اختبارات وملفات بهذا الفيديو (تظهر أسفل مشغل الفيديو للطلاب 🔗):
                    </span>
                    <span className="text-[10px] text-slate-400">
                      يمكنك ربط أي اختبار وأي ملف مرفوعين عالمنصة بهذا الفيديو ليتمكن الطالب من خوض الاختبار وتحميل الملف مباشرة أسفل الفيديو
                    </span>
                  </div>
                </div>

                {/* Linked Exams */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-400" />
                      <span>حدد الاختبارات المرتبطة بهذا الفيديو:</span>
                    </label>
                    <span className="text-[10px] text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded">
                      تم تحديد ({linkedExamIds.length}) اختبار
                    </span>
                  </div>

                  {/* Quick Select Exam Dropdown */}
                  <select
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id && !linkedExamIds.includes(id)) {
                        setLinkedExamIds((prev) => [...prev, id]);
                      }
                    }}
                    value=""
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-amber-200 font-bold focus:border-amber-400 focus:outline-none cursor-pointer"
                  >
                    <option value="">-- اضغط لاختيار اسم الاختبار وإضافته للربط --</option>
                    {items
                      .filter((it) => it.type === 'exam')
                      .map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.title} ({ex.questions?.length || 0} أسئلة)
                        </option>
                      ))}
                  </select>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 bg-slate-900/60 p-2.5 rounded-xl border border-slate-700/60">
                    {items.filter((it) => it.type === 'exam').length === 0 ? (
                      <p className="text-[11px] text-slate-500 text-center py-2">لا توجد اختبارات مرفوعة بالمنصة حالياً</p>
                    ) : (
                      items
                        .filter((it) => it.type === 'exam')
                        .map((ex) => {
                          const isChecked = linkedExamIds.includes(ex.id);
                          return (
                            <label
                              key={ex.id}
                              className={`flex items-center justify-between p-2 rounded-lg text-xs cursor-pointer transition border ${
                                isChecked
                                  ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                                  : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 truncate">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setLinkedExamIds((prev) => [...prev, ex.id]);
                                    } else {
                                      setLinkedExamIds((prev) => prev.filter((id) => id !== ex.id));
                                    }
                                  }}
                                  className="accent-amber-500 rounded"
                                />
                                <span className="font-bold truncate">{ex.title}</span>
                              </div>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {ex.questions?.length || 0} أسئلة
                              </span>
                            </label>
                          );
                        })
                    )}
                  </div>
                </div>

                {/* Linked Files */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-emerald-400" />
                      <span>حدد الملفات والملخصات المرتبطة بهذا الفيديو:</span>
                    </label>
                    <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded">
                      تم تحديد ({linkedFileIds.length}) ملف
                    </span>
                  </div>

                  {/* Quick Select File Dropdown */}
                  <select
                    onChange={(e) => {
                      const id = e.target.value;
                      if (id && !linkedFileIds.includes(id)) {
                        setLinkedFileIds((prev) => [...prev, id]);
                      }
                    }}
                    value=""
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-emerald-200 font-bold focus:border-emerald-400 focus:outline-none cursor-pointer"
                  >
                    <option value="">-- اضغط لاختيار اسم الملف وإضافته للربط --</option>
                    {items
                      .filter((it) => it.type === 'file')
                      .map((fl) => (
                        <option key={fl.id} value={fl.id}>
                          {fl.title} ({fl.fileSize || 'PDF'})
                        </option>
                      ))}
                  </select>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 bg-slate-900/60 p-2.5 rounded-xl border border-slate-700/60">
                    {items.filter((it) => it.type === 'file').length === 0 ? (
                      <p className="text-[11px] text-slate-500 text-center py-2">لا توجد ملفات مرفوعة بالمنصة حالياً</p>
                    ) : (
                      items
                        .filter((it) => it.type === 'file')
                        .map((fl) => {
                          const isChecked = linkedFileIds.includes(fl.id);
                          return (
                            <label
                              key={fl.id}
                              className={`flex items-center justify-between p-2 rounded-lg text-xs cursor-pointer transition border ${
                                isChecked
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                                  : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 truncate">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setLinkedFileIds((prev) => [...prev, fl.id]);
                                    } else {
                                      setLinkedFileIds((prev) => prev.filter((id) => id !== fl.id));
                                    }
                                  }}
                                  className="accent-emerald-500 rounded"
                                />
                                <span className="font-bold truncate">{fl.title}</span>
                              </div>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {fl.fileSize || 'ملف'}
                              </span>
                            </label>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* If Item is Exam: Option to link this exam directly to a video */}
            {itemType === 'exam' && (
              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700 space-y-1.5">
                <label className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <LinkIcon className="w-3.5 h-3.5 text-amber-400" />
                  <span>ربط هذا الاختبار بفيديو محدد (يظهر كمستطيل أسفل الفيديو 🔗):</span>
                </label>
                <select
                  value={attachToVideoId}
                  onChange={(e) => setAttachToVideoId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white font-bold focus:border-amber-400 focus:outline-none cursor-pointer"
                >
                  <option value="">-- بدون ربط بفيديو (اختبار مستقل) --</option>
                  {items
                    .filter((i) => i.type === 'video')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* If Item is File: Option to link this file directly to a video */}
            {itemType === 'file' && (
              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700 space-y-1.5">
                <label className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                  <LinkIcon className="w-3.5 h-3.5 text-emerald-400" />
                  <span>ربط هذا الملف بفيديو محدد (يظهر كمستطيل أسفل الفيديو 🔗):</span>
                </label>
                <select
                  value={attachToVideoId}
                  onChange={(e) => setAttachToVideoId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white font-bold focus:border-emerald-400 focus:outline-none cursor-pointer"
                >
                  <option value="">-- بدون ربط بفيديو (ملف مستقل) --</option>
                  {items
                    .filter((i) => i.type === 'video')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Exam options */}
            {itemType === 'exam' && (
              <div className="space-y-4">
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-300">
                    <input
                      type="radio"
                      name="examType"
                      checked={!isExternalExam}
                      onChange={() => setIsExternalExam(false)}
                      className="accent-amber-500"
                    />
                    <span>اختبار داخلي تفاعلي في المنصة</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-300">
                    <input
                      type="radio"
                      name="examType"
                      checked={isExternalExam}
                      onChange={() => setIsExternalExam(true)}
                      className="accent-amber-500"
                    />
                    <span>رابط اختبار خارجي (Google Forms / منصة خارجية)</span>
                  </label>
                </div>

                {isExternalExam ? (
                  <div>
                    <label className="text-xs font-bold text-slate-400 block mb-1">رابط الاختبار الخارجي:</label>
                    <input
                      type="text"
                      name="custom_external_exam_url_protect"
                      id="external-exam-url-field"
                      autoComplete="off"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      placeholder="https://forms.gle/..."
                      value={itemUrl}
                      onChange={(e) => {
                        setItemUrl(e.target.value);
                        const preserved = itemTitleRef.current || pinnedTitleRef.current || (editingItem ? editingItem.title : '');
                        if (preserved) {
                          setItemTitle((prev) => prev || preserved);
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData?.getData('text')?.trim();
                        if (pasted) {
                          e.preventDefault();
                          setItemUrl(pasted);
                        }
                        const preserved = itemTitleRef.current || pinnedTitleRef.current || (editingItem ? editingItem.title : '');
                        if (preserved) {
                          setItemTitle((prev) => prev || preserved);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                    />
                  </div>
                ) : (
                  <div className="space-y-4 p-4 bg-slate-800/40 rounded-2xl border border-slate-700">
                    {/* Exam Benchmark (Target Percentage) and Duration (Time in Minutes) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-900 border border-slate-700/80">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                            <Target className="w-4 h-4" />
                            <span>الحد الأقصى / النسبة المستهدفة للنجاح والامتياز (%):</span>
                          </label>
                          <span className="text-xs font-mono font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                            %{examTargetPercentage || 90}
                          </span>
                        </div>
                        <input
                          type="number"
                          min={10}
                          max={100}
                          value={examTargetPercentage}
                          onChange={(e) => setExamTargetPercentage(Number(e.target.value) || 90)}
                          placeholder="90"
                          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {[70, 80, 85, 90, 95, 100].map((perc) => (
                            <button
                              key={perc}
                              type="button"
                              onClick={() => setExamTargetPercentage(perc)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                                examTargetPercentage === perc
                                  ? 'bg-amber-500 text-slate-950 font-black shadow'
                                  : 'bg-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              %{perc}
                            </button>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-400">
                          النسبة التي يعتبر الطالب عندها حقق المئوية أو هدف الاختبار بنجاح (مثلاً 90%).
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                            <Clock className="w-4 h-4" />
                            <span>وقت الاختبار بالدقائق (عند اختيار اختبار بوقت):</span>
                          </label>
                          <span className="text-xs font-mono font-black text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                            {examDurationMinutes || 15} دقيقة
                          </span>
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={300}
                          value={examDurationMinutes}
                          onChange={(e) => setExamDurationMinutes(Number(e.target.value) || 15)}
                          placeholder="15"
                          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                        />
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {[5, 10, 15, 20, 30, 45, 60].map((mins) => (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => setExamDurationMinutes(mins)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                                examDurationMinutes === mins
                                  ? 'bg-blue-500 text-white font-black shadow'
                                  : 'bg-slate-800 text-slate-400 hover:text-white'
                              }`}
                            >
                              {mins} دقيقة
                            </button>
                          ))}
                        </div>
                        <p className="text-[10px] text-slate-400">
                          المدة الزمنية التي يبدأ بها المؤقت التنازلي في حال اختار الطالب اختباراً بوقت.
                        </p>
                      </div>
                    </div>

                    {/* Exam File Upload & Import Box (رفع ملف أسئلة الاختبار) */}
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 via-slate-900 to-amber-950/30 border-2 border-amber-500/40 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
                            <Upload className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-xs font-black text-amber-300 block">
                              رفع واستيراد ملف أسئلة الاختبار 📁 (JSON أو Excel أو CSV أو نص)
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ارفع ملف يحتوي على الأسئلة والخيارات ليتم استيرادها فوراً وتجهيز الاختبار بنقرة واحدة
                            </span>
                          </div>
                        </div>

                        {itemFileName && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                            الملف الحالي: {itemFileName} ({itemFileSize})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 flex-wrap">
                        <label className="flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer shadow-lg shadow-amber-600/25 transition">
                          <Upload className="w-4 h-4" />
                          <span>اختر ملف الاختبار لرفعه واستيراده الآن 📤</span>
                          <input
                            id="exam-file-input"
                            type="file"
                            accept=".json,.csv,.txt,.xlsx,.xls,application/json,text/csv,text/plain"
                            onClick={(e) => { (e.target as HTMLInputElement).value = ''; }}
                            onChange={handleExamFileUpload}
                            className="hidden"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            const template = JSON.stringify(
                              [
                                {
                                  questionText: "ما ناتج 15 + 25؟",
                                  options: ["40", "35", "50", "45"],
                                  correctOptionIndex: 0,
                                  explanation: "15 + 25 = 40"
                                },
                                {
                                  questionText: "طائر : ريش",
                                  options: ["خروف : صوف", "سمك : ماء", "أسد : غابة", "جمل : صحراء"],
                                  correctOptionIndex: 0,
                                  explanation: "علاقة غطاء خارجي"
                                }
                              ],
                              null,
                              2
                            );
                            const blob = new Blob([template], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = 'exam_template.json';
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="px-3 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 transition"
                          title="تحميل نموذج JSON لتعبئة الأسئلة عليه"
                        >
                          <Download className="w-3.5 h-3.5 inline ml-1 text-amber-400" />
                          <span>تحميل نموذج ملف الأسئلة</span>
                        </button>
                      </div>
                    </div>

                    {/* PDF Crop & Bulk Exam Importer (توفير فايربيس 100%) */}
                    <PdfExamCropImporter
                      hasExistingFilledQuestions={examQuestions.some(
                        (q) =>
                          Boolean((q.questionText || '').trim()) ||
                          Boolean((q.imageUrl || '').trim()) ||
                          (Array.isArray(q.options) && q.options.some((o) => Boolean((o || '').trim())))
                      )}
                      onFileSelected={(fileName, fileSizeLabel) => {
                        setItemFileName(fileName);
                        setItemFileSize(fileSizeLabel);
                        if (!itemTitle.trim() && !pinnedTitleRef.current.trim()) {
                          updateItemTitle(fileName.replace(/\.[^/.]+$/, ''));
                        }
                      }}
                      onImportQuestions={(importedQuestions, mode) => {
                        if (mode === 'replace') {
                          setExamQuestionsSynced(importedQuestions);
                        } else {
                          setExamQuestionsSynced((prev) => {
                            const filtered = prev.filter(
                              (q) =>
                                Boolean((q.questionText || '').trim()) ||
                                Boolean(extractQuestionImageUrl(q)) ||
                                (Array.isArray(q.options) && q.options.some((o) => Boolean((o || '').trim())))
                            );
                            return [...filtered, ...importedQuestions];
                          });
                        }
                      }}
                      onNotify={(msg) => notifySave(msg)}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-amber-400">
                          الأسئلة الداخلية ({examQuestions.length})
                        </span>
                        {(() => {
                          const readyImgsCount = examQuestions.filter((q) =>
                            Boolean(extractQuestionImageUrl(q))
                          ).length;
                          if (readyImgsCount === 0) return null;
                          return (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 tabular-nums">
                              {readyImgsCount} صورة جاهزة للحفظ السحابي
                            </span>
                          );
                        })()}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExamQuestionsSynced((prev) => [
                            ...prev,
                            {
                              id: `q_${prev.length + 1}`,
                              questionText: '',
                              imageUrl: '',
                              options: ['', '', '', ''],
                              correctOptionIndex: 0,
                              explanation: '',
                            },
                          ])
                        }
                        className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-bold"
                      >
                        <Plus className="w-4 h-4" />
                        <span>إضافة سؤال جديد</span>
                      </button>
                    </div>

                    {examQuestions.map((q, qIdx) => (
                      <div key={q.id} className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-3 text-xs">
                        <div className="flex items-center justify-between font-bold text-white">
                          <span>سؤال {qIdx + 1}</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (examQuestions.length > 1) {
                                setExamQuestionsSynced((prev) => prev.filter((_, i) => i !== qIdx));
                              } else {
                                setExamQuestionsSynced([
                                  {
                                    id: `q_${Date.now()}`,
                                    questionText: '',
                                    imageUrl: '',
                                    options: ['', '', '', ''],
                                    correctOptionIndex: 0,
                                    explanation: '',
                                  },
                                ]);
                              }
                            }}
                            className="text-rose-400 hover:text-rose-300 flex items-center gap-1 font-bold transition text-xs"
                            title="حذف هذا السؤال"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{examQuestions.length > 1 ? 'حذف' : 'مسح السؤال'}</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          placeholder="نص السؤال..."
                          value={q.questionText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExamQuestionsSynced((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, questionText: val } : item
                              )
                            );
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                        />

                        <div>
                          <label className="text-[10px] text-slate-400 block mb-1">
                            صورة توضيحية للسؤال (رفع من الجهاز أو رابط مباشر — حفظ دائم):
                          </label>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleQuestionImageUpload(qIdx, e)}
                            className="w-full text-[11px] text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[10px] file:bg-slate-800 file:text-slate-200"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            placeholder="أو الصق رابط صورة السؤال مباشرة (https://...)"
                            value={q.imageUrl || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setExamQuestionsSynced((prev) =>
                                prev.map((item, idx) =>
                                  idx === qIdx ? { ...item, imageUrl: val } : item
                                )
                              );
                            }}
                            className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[11px] placeholder:text-right"
                          />
                          {uploadingQuestionImages[qIdx] && (
                            <div className="mt-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center gap-2">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span>جاري تجهيز وضغط صورة السؤال...</span>
                            </div>
                          )}
                          {extractQuestionImageUrl(q) && (
                            <div className="mt-2 max-w-lg rounded-xl border border-slate-700 overflow-hidden bg-slate-950">
                              <ExamQuestionImage
                                src={extractQuestionImageUrl(q)}
                                alt={`سؤال ${qIdx + 1}`}
                                className="max-h-72 w-full object-contain bg-white p-1"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setExamQuestionsSynced((prev) =>
                                    prev.map((item, idx) =>
                                      idx === qIdx ? { ...item, imageUrl: '' } : item
                                    )
                                  );
                                }}
                                className="w-full bg-rose-950/90 hover:bg-rose-900 text-rose-300 text-[10px] py-1.5 text-center flex items-center justify-center gap-1 transition font-bold"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>حذف الصورة</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[10px] text-slate-400">الخيارات (حدد الإجابة الصحيحة):</span>
                            <div className="flex items-center gap-1">
                              {['أ', 'ب', 'ج', 'د'].map((letter, oIdx) => (
                                <button
                                  key={letter}
                                  type="button"
                                  onClick={() => {
                                    setExamQuestionsSynced((prev) =>
                                      prev.map((item, idx) =>
                                        idx === qIdx ? { ...item, correctOptionIndex: oIdx } : item
                                      )
                                    );
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                                    q.correctOptionIndex === oIdx
                                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-emerald-500/50'
                                  }`}
                                >
                                  {letter}
                                </button>
                              ))}
                            </div>
                          </div>
                          {q.options.map((opt, oIdx) => (
                            <div key={oIdx} className="flex items-center gap-2">
                              <input
                                type="radio"
                                name={`correct_${qIdx}`}
                                checked={q.correctOptionIndex === oIdx}
                                onChange={() => {
                                  setExamQuestionsSynced((prev) =>
                                    prev.map((item, idx) =>
                                      idx === qIdx ? { ...item, correctOptionIndex: oIdx } : item
                                    )
                                  );
                                }}
                                className="accent-emerald-500"
                              />
                              <input
                                type="text"
                                placeholder={`الخيار ${oIdx + 1}...`}
                                value={opt}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setExamQuestionsSynced((prev) =>
                                    prev.map((item, idx) =>
                                      idx === qIdx
                                        ? {
                                            ...item,
                                            options: item.options.map((o, oi) => (oi === oIdx ? val : o)),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs"
                              />
                            </div>
                          ))}
                        </div>

                        <input
                          type="text"
                          placeholder="شرح الحل والتوضيح (اختياري)..."
                          value={q.explanation || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExamQuestionsSynced((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, explanation: val } : item
                              )
                            );
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800">
              {editingItem ? (
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteItem(editingItem.id, editingItem.title, editingItem.type);
                  }}
                  className="px-3.5 py-2 text-xs bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 rounded-xl font-bold flex items-center gap-1.5 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف هذا المحتوى نهائياً</span>
                </button>
              ) : <div />}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingItem(false);
                    clearContentItemModalDraft();
                  }}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestSaveItem()}
                  disabled={isSavingItem || isUploadingServerFile || isUploadingAnyQuestionImage}
                  className="px-6 py-2.5 text-xs bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl shadow-lg shadow-emerald-600/30 transition flex items-center gap-1.5 cursor-pointer"
                >
                  {isUploadingServerFile ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>انتظر اكتمال رفع الملف ({serverUploadProgress}%)...</span>
                    </>
                  ) : isUploadingAnyQuestionImage ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري تجهيز صورة السؤال...</span>
                    </>
                  ) : isSavingItem ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري الحفظ فوراً...</span>
                    </>
                  ) : (
                    <span>{editingItem ? 'حفظ الآن ✓' : 'حفظ الآن ونشر المحتوى'}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: QUICK LINK EXAM AND FILE TO VIDEO ================= */}
      {isQuickLinkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/75 overflow-y-auto">
          <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl p-5 md:p-6 max-w-2xl w-full my-auto space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl shadow-amber-500/10">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
                  <LinkIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-black text-white">
                    ربط الاختبار والملف باسم الفيديو 🔗
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    اختر اسم الفيديو، ثم حدد الاختبار والملف ليظهرا كمستطيلين واضحين وجذابين تحت مشغل الفيديو للطلاب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickLinkModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1. Select Video by Name */}
            <div className="space-y-1.5 bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
              <label className="text-xs font-black text-white flex items-center gap-1.5">
                <Video className="w-4 h-4 text-blue-400" />
                <span>1. اختر اسم الفيديو المراد الربط به 🎥:</span>
              </label>
              <select
                value={quickLinkVideoId}
                onChange={(e) => handleSelectQuickLinkVideo(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs md:text-sm rounded-xl bg-slate-900 border border-slate-700 text-white font-bold focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                <option value="">-- اضغط هنا لاختيار اسم الفيديو --</option>
                {items
                  .filter((i) => i.type === 'video')
                  .map((v) => {
                    const res = resources.find((r) => r.id === v.resourceId);
                    return (
                      <option key={v.id} value={v.id}>
                        🎥 {v.title} {res ? `(${res.title})` : ''}
                      </option>
                    );
                  })}
              </select>
              {quickLinkVideoId && (
                <div className="text-[11px] text-blue-300 font-bold pt-1">
                  الفيديو المحدد حالياً: {items.find((i) => i.id === quickLinkVideoId)?.title}
                </div>
              )}
            </div>

            {/* 2. Select Exam by Name */}
            <div className="space-y-1.5 bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
              <label className="text-xs font-black text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-400" />
                <span>2. اختر اسم الاختبار المطلوب ربطه بهذا الفيديو 📝:</span>
              </label>
              <select
                value={quickLinkExamId}
                onChange={(e) => setQuickLinkExamId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs md:text-sm rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-bold focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                <option value="">-- بدون اختبار (أو اختر اسم الاختبار للربط) --</option>
                {items
                  .filter((i) => i.type === 'exam')
                  .map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      📝 {ex.title} ({ex.questions?.length || 0} أسئلة)
                    </option>
                  ))}
              </select>
              {quickLinkExamId && (
                <div className="flex items-center justify-between text-[11px] text-amber-400 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/20 font-bold mt-1">
                  <span>الاختبار المختار للربط: {items.find((i) => i.id === quickLinkExamId)?.title}</span>
                  <button
                    type="button"
                    onClick={() => setQuickLinkExamId('')}
                    className="text-rose-400 hover:text-rose-300 text-[10px] underline cursor-pointer"
                  >
                    إلغاء الربط
                  </button>
                </div>
              )}
            </div>

            {/* 3. Select File by Name */}
            <div className="space-y-1.5 bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
              <label className="text-xs font-black text-white flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>3. اختر اسم الملف المطلوب ربطه بهذا الفيديو 📁:</span>
              </label>
              <select
                value={quickLinkFileId}
                onChange={(e) => setQuickLinkFileId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs md:text-sm rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-bold focus:border-emerald-400 focus:outline-none cursor-pointer"
              >
                <option value="">-- بدون ملف (أو اختر اسم الملف للربط) --</option>
                {items
                  .filter((i) => i.type === 'file')
                  .map((fl) => (
                    <option key={fl.id} value={fl.id}>
                      📁 {fl.title} ({fl.fileSize || 'PDF'})
                    </option>
                  ))}
              </select>
              {quickLinkFileId && (
                <div className="flex items-center justify-between text-[11px] text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 font-bold mt-1">
                  <span>الملف المختار للربط: {items.find((i) => i.id === quickLinkFileId)?.title}</span>
                  <button
                    type="button"
                    onClick={() => setQuickLinkFileId('')}
                    className="text-rose-400 hover:text-rose-300 text-[10px] underline cursor-pointer"
                  >
                    إلغاء الربط
                  </button>
                </div>
              )}
            </div>

            {/* Live Preview of the 2 Rectangles */}
            {(quickLinkExamId || quickLinkFileId) && (
              <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 text-amber-400 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>معاينة المستطيلين كما يظهران للطالب أسفل الفيديو:</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {quickLinkExamId && (
                    <div className="rounded-2xl p-4 bg-gradient-to-br from-amber-950/70 via-slate-900 to-amber-900/40 border-2 border-amber-500 text-amber-200 text-xs font-bold space-y-2 shadow-lg shadow-amber-500/10">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30">
                          اختبار تفاعلي مربوط 📝
                        </span>
                      </div>
                      <div>
                        <div className="text-[10px] text-amber-400/80">اسم الاختبار:</div>
                        <div className="text-white font-black text-sm truncate">
                          {items.find((i) => i.id === quickLinkExamId)?.title}
                        </div>
                      </div>
                      <div className="py-2 text-center rounded-xl bg-amber-500 text-slate-950 font-black text-xs shadow">
                        بدأ الاختبار ⚡
                      </div>
                    </div>
                  )}
                  {quickLinkFileId && (
                    <div className="rounded-2xl p-4 bg-gradient-to-br from-emerald-950/70 via-slate-900 to-teal-900/40 border-2 border-emerald-500 text-emerald-200 text-xs font-bold space-y-2 shadow-lg shadow-emerald-500/10">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
                          ملف ملخص مربوط 📁
                        </span>
                      </div>
                      <div>
                        <div className="text-[10px] text-emerald-400/80">اسم الملف:</div>
                        <div className="text-white font-black text-sm truncate">
                          {items.find((i) => i.id === quickLinkFileId)?.title}
                        </div>
                      </div>
                      <div className="py-2 text-center rounded-xl bg-emerald-500 text-slate-950 font-black text-xs shadow">
                        الانتقال للملف وفتحه 🔗
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsQuickLinkModalOpen(false)}
                className="px-4 py-2.5 text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveQuickLink}
                disabled={!quickLinkVideoId || isSavingQuickLink}
                className="px-6 py-2.5 text-xs md:text-sm bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-slate-950 font-black rounded-xl shadow-lg shadow-amber-500/20 transition flex items-center gap-2 cursor-pointer"
              >
                {isSavingQuickLink ? 'جاري حفظ الربط...' : 'حفظ الآن وتطبيق الربط ⚡'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: UNIFIED DELETE CONFIRMATION (SECTIONS, RESOURCES, CONTENT ITEMS) ================= */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-black/80 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-right space-y-6">
            <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl w-fit mx-auto">
              <Trash2 className="w-8 h-8" />
            </div>

            <div className="text-center space-y-2">
              <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-block">
                {deleteTarget.type === 'section'
                  ? 'حذف قسم رئيسي'
                  : deleteTarget.type === 'resource'
                  ? 'حذف مصدر تعليمي'
                  : deleteTarget.type === 'notification'
                  ? 'حذف إشعار للطلاب'
                  : deleteTarget.type === 'announcement'
                  ? 'حذف التنبيه العام'
                  : deleteTarget.type === 'live_stream'
                  ? 'إيقاف وحذف البث المباشر'
                  : deleteTarget.type === 'red_message'
                  ? 'حذف التنبيه الأحمر للطالب'
                  : deleteTarget.type === 'certificate'
                  ? 'حذف وإلغاء الشهادة'
                  : `حذف ${deleteTarget.itemType === 'video' ? 'فيديو' : deleteTarget.itemType === 'exam' ? 'اختبار' : 'ملف'}`}
              </span>
              <h3 className="text-xl font-black text-white">
                هل أنت متأكد من حذف: "{deleteTarget.title}"؟
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed px-2">
                {deleteTarget.subtitle || 'هذا الإجراء نهائي ولا يمكن التراجع عنه بعد تنفيذه.'}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                disabled={isDeletingTarget}
                onClick={executeDeleteTarget}
                className="w-full py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs md:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30"
              >
                {isDeletingTarget ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري الحذف نهائياً...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>نعم، حذف نهائي الآن 🗑️</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isDeletingTarget}
                onClick={() => setDeleteTarget(null)}
                className="w-full py-3 rounded-2xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition"
              >
                إلغاء التراجع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: UNIFIED SAVE NOW CONFIRMATION ("حفظ الآن" FOR ALL ADMIN ACTIONS) ================= */}
      {unifiedSaveConfirm && (
        <div className="fixed inset-0 z-[9999999] flex items-center justify-center p-4 bg-black/80 animate-in fade-in duration-150">
          <div className="bg-slate-900 border-2 border-emerald-500/70 rounded-3xl p-6 md:p-7 max-w-md w-full space-y-5 shadow-2xl shadow-emerald-500/25 text-right">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
              <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 shrink-0">
                <ShieldCheck className="w-6 h-6 stroke-[2.5]" />
              </div>
              <div>
                <h3 className="text-base md:text-lg font-black text-white">
                  {unifiedSaveConfirm.title}
                </h3>
                <p className="text-xs text-emerald-400 font-bold mt-0.5">
                  {unifiedSaveConfirm.actionSummary}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div className="text-center space-y-1.5">
                <p className="text-sm md:text-base font-black text-white leading-relaxed">
                  هل فعلاً تود حفظ هذه التعديلات نهائياً؟
                </p>
                <p className="text-xs font-bold text-amber-300 leading-relaxed">
                  ولن يتم حذفها إلا من قِبل المشرف
                </p>
              </div>

              {unifiedSaveConfirm.previewImageUrl && (
                <div className="w-full h-32 rounded-2xl overflow-hidden border border-emerald-500/35 bg-slate-900">
                  <img
                    src={unifiedSaveConfirm.previewImageUrl}
                    alt="معاينة الصورة قبل الحفظ النهائي"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {unifiedSaveConfirm.details && unifiedSaveConfirm.details.length > 0 && (
                <div className="text-xs space-y-2 pt-2.5 border-t border-slate-800/80">
                  {unifiedSaveConfirm.details.map((d, dIdx) => (
                    <div key={`${d.label}_${dIdx}`} className="flex items-start justify-between gap-3">
                      <span className="text-slate-400 font-bold shrink-0">{d.label}:</span>
                      <span className="text-white font-black text-left break-words max-w-[230px]" dir="auto">
                        {d.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row-reverse items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isExecutingConfirmedSave}
                onClick={() => void handleConfirmUnifiedSave()}
                className="w-full sm:flex-1 py-3 px-4 text-xs md:text-sm bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-black rounded-2xl shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {isExecutingConfirmedSave ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري الحفظ نهائياً...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>{unifiedSaveConfirm.confirmButtonLabel || 'نعم، احفظ الآن نهائياً ✓'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isExecutingConfirmedSave}
                onClick={() => setUnifiedSaveConfirm(null)}
                className="w-full sm:w-auto px-5 py-3 text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 font-bold rounded-2xl transition cursor-pointer"
              >
                إلغاء وتراجع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: ADD / EDIT COURSE ================= */}
      {isAddingCourse && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-2xl w-full shadow-2xl text-right my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg md:text-xl font-black text-white">
                    {editingCourse ? 'تعديل بيانات الكورس' : 'إضافة كورس تدريبي جديد'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    يمكنك تحديد صورة الكورس، حالته (مفتوح أو مقفل)، وسعره وصور الحسابات البنكية ورسالة الدفع
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddingCourse(false);
                  setEditingCourse(null);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCourse} className="space-y-5 pt-4">
              {/* Course Title */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">اسم الكورس التدريبي: *</label>
                <input
                  type="text"
                  required
                  value={courseFormTitle}
                  onChange={(e) => setCourseFormTitle(e.target.value)}
                  placeholder="مثال: دورة القدرات العامة المكثفة 2025"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Course Description */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">وصف الكورس:</label>
                <textarea
                  rows={2}
                  value={courseFormDesc}
                  onChange={(e) => setCourseFormDesc(e.target.value)}
                  placeholder="وصف مختصر لمحتويات ومميزات الكورس..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Course Cover Image */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">صورة غلاف الكورس:</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={courseFormImage}
                    onChange={(e) => setCourseFormImage(e.target.value)}
                    placeholder="رابط الصورة (URL) أو ارفع من جهازك..."
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-purple-500"
                  />
                  <label className="px-3 py-2.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition">
                    <Upload className="w-4 h-4" />
                    <span>{isUploadingCourseCover ? 'جاري التحميل...' : 'رفع صورة'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleCourseFileUpload(e, 'cover')}
                    />
                  </label>
                </div>
                <div className="space-y-1.5 mt-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                    <span>معاينة الغلاف:</span>
                    {courseFormImage && (
                      <button
                        type="button"
                        onClick={() => setCourseFormImage(DEFAULT_COURSE_COVER_FALLBACK)}
                        className="text-indigo-400 hover:text-indigo-300 transition cursor-pointer"
                      >
                        مسح الغلاف والعودة للتدرج النظيف
                      </button>
                    )}
                  </div>
                  <div className="relative w-full h-36 rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                    {isUploadingCourseCover ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-purple-300 text-xs font-bold">
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        <span>جاري تجهيز وحفظ معاينة الغلاف...</span>
                      </div>
                    ) : (
                      <AdminCourseCoverPreview
                        courseId={hasCourseImageChanged ? undefined : editingCourse?.id}
                        imageUrl={courseFormImage}
                        imageVersion={editingCourse?.imageVersion}
                        alt="معاينة الغلاف"
                        onUseDefaultCover={() => setCourseFormImage(DEFAULT_COURSE_COVER_FALLBACK)}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Course Status: Free / Open vs Locked */}
              <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    {courseFormIsLocked ? (
                      <span className="text-rose-400 flex items-center gap-1">
                        <Lock className="w-4 h-4" /> كورس مقفول (مدفوع باشتراك)
                      </span>
                    ) : (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <Unlock className="w-4 h-4" /> كورس مفتوح (متاح ومجاني)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {courseFormIsLocked
                      ? 'عند قفل الكورس، يظهر للطالب تفاصيل السعر وصور أرقام الحسابات البنكية ورسالة التحويل'
                      : 'عندما يكون الكورس مفتوحاً، يمكن للطالب تفعيله مباشرة والدخول للمحتوى'}
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={courseFormIsLocked}
                    onChange={(e) => setCourseFormIsLocked(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-14 h-7 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-rose-600"></div>
                </label>
              </div>

              {/* Locked Course Details (Price, Bank 1, Bank 2, Payment Message) */}
              {courseFormIsLocked && (
                <div className="space-y-4 p-4 rounded-2xl bg-rose-500/5 border border-rose-500/20">
                  <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4" />
                    <span>إعدادات الدفع والحسابات البنكية للكورس المقفول</span>
                  </div>

                  {/* Price */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-300">سعر الكورس:</label>
                    <input
                      type="text"
                      value={courseFormPrice}
                      onChange={(e) => setCourseFormPrice(e.target.value)}
                      placeholder="مثال: 199 ريال سعودي"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-purple-500"
                    />
                  </div>

                  {/* Bank Account Image 1 */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">صورة الحساب البنكي 1 (رقم الحساب / الآيبان):</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={courseFormBank1}
                        onChange={(e) => setCourseFormBank1(e.target.value)}
                        placeholder="رابط صورة الحساب 1 أو ارفعها من جهازك..."
                        className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-purple-500"
                      />
                      <label className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition">
                        <Upload className="w-4 h-4" />
                        <span>{isUploadingBank1 ? 'جاري التحميل...' : 'رفع صورة 1'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleCourseFileUpload(e, 'bank1')}
                        />
                      </label>
                    </div>
                    {courseFormBank1 && (
                      <div className="relative w-full max-h-40 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 mt-1">
                        <img
                          src={courseFormBank1}
                          referrerPolicy="no-referrer"
                          onError={(ev) => {
                            const imgEl = ev.currentTarget;
                            if (imgEl.dataset.proxyTried === '1') return;
                            const proxyUrl = getImageProxyUrl(courseFormBank1);
                            if (proxyUrl) {
                              imgEl.dataset.proxyTried = '1';
                              imgEl.src = proxyUrl;
                            }
                          }}
                          alt="صورة الحساب 1"
                          className="w-full h-auto object-contain max-h-40"
                        />
                      </div>
                    )}
                  </div>

                  {/* Bank Account Image 2 */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-300">صورة الحساب البنكي 2 (حساب إضافي أو بنك آخر):</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={courseFormBank2}
                        onChange={(e) => setCourseFormBank2(e.target.value)}
                        placeholder="رابط صورة الحساب 2 أو ارفعها من جهازك..."
                        className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-purple-500"
                      />
                      <label className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition">
                        <Upload className="w-4 h-4" />
                        <span>{isUploadingBank2 ? 'جاري التحميل...' : 'رفع صورة 2'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleCourseFileUpload(e, 'bank2')}
                        />
                      </label>
                    </div>
                    {courseFormBank2 && (
                      <div className="relative w-full max-h-40 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 mt-1">
                        <img
                          src={courseFormBank2}
                          referrerPolicy="no-referrer"
                          onError={(ev) => {
                            const imgEl = ev.currentTarget;
                            if (imgEl.dataset.proxyTried === '1') return;
                            const proxyUrl = getImageProxyUrl(courseFormBank2);
                            if (proxyUrl) {
                              imgEl.dataset.proxyTried = '1';
                              imgEl.src = proxyUrl;
                            }
                          }}
                          alt="صورة الحساب 2"
                          className="w-full h-auto object-contain max-h-40"
                        />
                      </div>
                    )}
                  </div>

                  {/* Payment Message */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-300">رسالة تظهر تحت صورتي الحساب:</label>
                    <textarea
                      rows={2}
                      value={courseFormPaymentMessage}
                      onChange={(e) => setCourseFormPaymentMessage(e.target.value)}
                      placeholder="اكتب التعليمات والرسالة التي تظهر للطالب أسفل صور الحساب..."
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs focus:outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              )}

              {/* Order */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">ترتيب الظهور:</label>
                <input
                  type="number"
                  min={1}
                  value={courseFormOrder}
                  onChange={(e) => setCourseFormOrder(Number(e.target.value))}
                  className="w-28 px-4 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCourse(false);
                    setEditingCourse(null);
                  }}
                  className="px-4 py-2.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingCourse || isUploadingCourseCover || isUploadingBank1 || isUploadingBank2}
                  className="px-6 py-2.5 text-xs md:text-sm bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg shadow-purple-600/30 transition flex items-center gap-2 cursor-pointer"
                >
                  {isSavingCourse ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>جاري الحفظ...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>حفظ الآن</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: DELETE COURSE CONFIRMATION ================= */}
      {deletingCourse && (() => {
        const matchedSecs = sections.filter(
          (s) => s.courseId === deletingCourse.id || (deletingCourse.id === 'course_default_1' && !s.courseId)
        );
        const secIds = new Set(matchedSecs.map((s) => s.id));
        const matchedRes = resources.filter(
          (r) => secIds.has(r.sectionId) || (r as any).courseId === deletingCourse.id
        );
        const resIds = new Set(matchedRes.map((r) => r.id));
        const matchedItems = items.filter(
          (item) => resIds.has(item.resourceId) || (item as any).courseId === deletingCourse.id
        );
        const videosCount = matchedItems.filter((i) => i.type === 'video').length;
        const examsAndFilesCount = matchedItems.filter((i) => i.type !== 'video').length;

        return (
          <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-black/80 animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-right space-y-5">
              <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl w-fit mx-auto">
                <Trash2 className="w-8 h-8" />
              </div>

              <div className="text-center space-y-2">
                <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-block">
                  حذف كورس تعليمي نهائياً
                </span>
                <h3 className="text-xl font-black text-white">
                  هل أنت متأكد من حذف كورس "{deletingCourse.title}"؟
                </h3>
              </div>

              {/* Cascade Deletion Summary */}
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs space-y-2 text-right">
                <p className="font-black text-rose-400 flex items-center gap-1.5 justify-start">
                  <span>⚠️</span>
                  <span>تنبيه: الحذف الشامل والنهائي</span>
                </p>
                <p className="leading-relaxed text-[11px] text-slate-300">
                  سيتم حذف الكورس نهائياً ولن يعود أبداً، مع حذف جميع محتوياته التالية تلقائياً:
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1 font-bold text-[11px] text-slate-200">
                  <div className="p-2 rounded-xl bg-slate-800/90 border border-slate-700/80 flex items-center justify-between">
                    <span>الأقسام:</span>
                    <span className="text-amber-400 font-mono font-black">{matchedSecs.length}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-800/90 border border-slate-700/80 flex items-center justify-between">
                    <span>المصادر:</span>
                    <span className="text-amber-400 font-mono font-black">{matchedRes.length}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-800/90 border border-slate-700/80 flex items-center justify-between">
                    <span>الفيديوهات:</span>
                    <span className="text-blue-400 font-mono font-black">{videosCount}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-800/90 border border-slate-700/80 flex items-center justify-between">
                    <span>الاختبارات والملفات:</span>
                    <span className="text-emerald-400 font-mono font-black">{examsAndFilesCount}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  disabled={isDeletingCourseInProgress}
                  onClick={() => handleDeleteCourse(deletingCourse.id)}
                  className="w-full py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs md:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {isDeletingCourseInProgress
                      ? 'جارٍ حذف الكورس ومحتوياته نهائياً...'
                      : 'نعم، حذف الكورس ومحتوياته نهائياً 🗑️'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isDeletingCourseInProgress}
                  onClick={() => setDeletingCourse(null)}
                  className="w-full py-3 rounded-2xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
                >
                  إلغاء والتراجع
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: STUDENT COURSE ACTIVATION ================= */}
      {studentForCourseActivation && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl text-right space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-black text-white">
                    تفعيل كورس للطالب: {studentForCourseActivation.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    اختر الكورسات المراد تفعيلها لهذا الطالب ثم اضغط "تم" لفتح المنصة له
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStudentForCourseActivation(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300">
                حدد الكورسات المفتوحة والمصرح لهذا الطالب بدخولها:
              </label>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {courses.map((crs) => {
                  const isChecked = selectedCoursesForStudent.includes(crs.id);
                  return (
                    <label
                      key={crs.id}
                      className={`flex items-center justify-between p-3.5 rounded-2xl border transition cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-white'
                          : 'bg-slate-800/40 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedCoursesForStudent((prev) => [...prev, crs.id]);
                            } else {
                              setSelectedCoursesForStudent((prev) => prev.filter((id) => id !== crs.id));
                            }
                          }}
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer"
                        />
                        <div>
                          <div className="font-bold text-xs md:text-sm flex items-center gap-2">
                            <span>{crs.title}</span>
                            {crs.isLocked ? (
                              <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/30 px-1.5 py-0.2 rounded">
                                مقفل ({crs.price || 'مدفوع'})
                              </span>
                            ) : (
                              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded">
                                مفتوح
                              </span>
                            )}
                          </div>
                          {crs.description && (
                            <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{crs.description}</p>
                          )}
                        </div>
                      </div>

                      {crs.imageUrl && (
                        <img
                          src={crs.imageUrl}
                          alt={crs.title}
                          loading="lazy"
                          decoding="async"
                          className="w-10 h-10 rounded-xl object-cover border border-slate-700 shrink-0"
                        />
                      )}
                    </label>
                  );
                })}
              </div>

              <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] leading-relaxed">
                💡 عند الضغط على <strong>"تم"</strong>، سيتم تفعيل الكورسات المحددة في حساب الطالب وإلغاء أي قفل فردي كان عليه، وتفتح له المنصة فوراً وتستمر مفتوحة له حتى تقوم بقفلها عليه مرة ثانية.
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isSavingStudentActivation}
                onClick={handleConfirmStudentCourseActivation}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-black text-xs md:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 cursor-pointer"
              >
                {isSavingStudentActivation ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري تفعيل الكورسات وفتح المنصة...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>حفظ الآن وتفعيل الكورس للطالب ✓</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSavingStudentActivation}
                onClick={() => setStudentForCourseActivation(null)}
                className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: ISSUE OFFICIAL CERTIFICATE ================= */}
      {issuingCertStudent && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/90 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl p-6 md:p-8 max-w-xl w-full shadow-2xl text-right space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                  <Award className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base md:text-lg font-black text-white flex items-center gap-2">
                    <span>إصدار شهادة تفوق معتمدة 📜</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      تصميم شيك
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    تثبيت شهادة رسمية بالاسم المسجل في المنصة مع الشعار والتوقيع
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuingCertStudent(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Registered Student Name (Strictly from the student account) */}
              <div className="space-y-1.5 p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] font-bold text-slate-400 block">
                  اسم الطالب المسجل في المنصة (يصدر في الشهادة بهذا الاسم):
                </span>
                <div className="text-base font-black text-amber-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{issuingCertStudent.name}</span>
                  <span className="text-xs text-slate-500 font-normal">({issuingCertStudent.email})</span>
                </div>
              </div>

              {/* Course Title */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">
                  اسم الدورة / الكورس الصادرة له الشهادة:
                </label>
                <input
                  type="text"
                  value={certFormCourse}
                  onChange={(e) => setCertFormCourse(e.target.value)}
                  placeholder="مثال: دورة القدرات العامة الشاملة (محوسب وورقي)"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Grade / Appreciation */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">
                  التقدير أو النسبة:
                </label>
                <input
                  type="text"
                  value={certFormGrade}
                  onChange={(e) => setCertFormGrade(e.target.value)}
                  placeholder="مثال: ممتاز مرتفع بنسبة 100%"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs md:text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Platform Supervisor / Director Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 block">
                    توقيع باسم المشرف / المدير:
                  </label>
                  <input
                    type="text"
                    value={certFormDirector}
                    onChange={(e) => setCertFormDirector(e.target.value)}
                    placeholder="أ. رعد / المشرف العام"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 block">
                    اسم المنصة:
                  </label>
                  <input
                    type="text"
                    value={certFormPlatform}
                    onChange={(e) => setCertFormPlatform(e.target.value)}
                    placeholder="منصة أقسام رعد للقدرات"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Certificate Statement / Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">
                  عبارة التقدير والتكريم في الشهادة:
                </label>
                <textarea
                  rows={2}
                  value={certFormNotes}
                  onChange={(e) => setCertFormNotes(e.target.value)}
                  placeholder="اكتب عبارة التقدير..."
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center gap-2">
                <Sparkles className="w-5 h-5 shrink-0 text-amber-400" />
                <span>
                  الشهادة تشمل شعار المنصة المرفوع تلقائياً، والختم الملكي، وباركود التحقق وكود التسلسل الرسمي.
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isIssuingCert}
                onClick={handleConfirmIssueCertificate}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-400 disabled:opacity-50 text-slate-950 font-black text-xs md:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-amber-500/30 cursor-pointer"
              >
                {isIssuingCert ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جارٍ إصدار وتثبيت الشهادة في حساب الطالب...</span>
                  </>
                ) : (
                  <>
                    <Award className="w-5 h-5" />
                    <span>حفظ الآن وإصدار الشهادة 🎓</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isIssuingCert}
                onClick={() => setIssuingCertStudent(null)}
                className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: BANNED ACCOUNTS MANAGER ("الحسابات المحظورة") ================= */}
      {showBannedAccountsModal && (() => {
        const cleanQ = bannedSearchQuery.trim().toLowerCase();
        const visibleBanned = bannedAccountsList.filter((item) => {
          if (!cleanQ) return true;
          return (
            (item.name || '').toLowerCase().includes(cleanQ) ||
            (item.email || '').toLowerCase().includes(cleanQ) ||
            (item.telegramId || '').toLowerCase().includes(cleanQ) ||
            (item.userId || '').toLowerCase().includes(cleanQ) ||
            (item.reason || '').toLowerCase().includes(cleanQ)
          );
        });

        return (
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-rose-500/35 rounded-3xl p-5 md:p-7 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl text-right gap-4">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
                      <span>الحسابات المحظورة</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/35 font-black tabular-nums">
                        {bannedAccountsList.length}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      يمكنك مراجعة كل حساب محظور واختيار «فك الحظر» لإعادته حساباً عادياً نشطاً أو «إبقاء الحظر» كما هو.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingBannedAccounts}
                    onClick={() => void loadBannedAccountsData(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer disabled:opacity-50"
                    title="تحديث قائمة الحسابات المحظورة"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBannedAccounts ? 'animate-spin' : ''}`} />
                    <span>تحديث</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBannedAccountsModal(false)}
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    aria-label="إغلاق نافذة الحسابات المحظورة"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bannedSearchQuery}
                  onChange={(e) => setBannedSearchQuery(e.target.value)}
                  placeholder="ابحث بالاسم أو البريد الإلكتروني أو معرف تليجرام..."
                  className="w-full pl-4 pr-10 py-2.5 rounded-2xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs font-bold focus:outline-none focus:border-rose-500 transition"
                />
                {bannedSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setBannedSearchQuery('')}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-[200px]">
                {isLoadingBannedAccounts && visibleBanned.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 text-sm flex flex-col items-center gap-3">
                    <RefreshCw className="w-7 h-7 animate-spin text-rose-400" />
                    <span>جاري فحص الحسابات المحظورة...</span>
                  </div>
                ) : visibleBanned.length === 0 ? (
                  <div className="py-12 px-4 text-center rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-2">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm md:text-base font-black text-white">
                      لا توجد حسابات محظورة حالياً
                    </h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                      تمت تهيئة جميع الحسابات السابقة لتبدأ من جديد كحسابات عادية نشطة، وأي حساب يتم حظره لاحقاً سيظهر هنا للتحكم فيه مباشرة.
                    </p>
                  </div>
                ) : (
                  visibleBanned.map((entry) => {
                    const isBusy = processingBannedKey === entry.key;
                    const isPermanent = entry.banType === 'permanent_ban';
                    const displayTitle =
                      entry.name ||
                      entry.email ||
                      (entry.telegramId ? `حساب تليجرام (${entry.telegramId})` : entry.userId || 'حساب محظور');

                    return (
                      <div
                        key={entry.key}
                        className="p-4 rounded-2xl bg-slate-950/85 border border-slate-800 hover:border-rose-500/35 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-white truncate">
                              {displayTitle}
                            </span>
                            <span
                              className={`text-[10px] px-2.5 py-0.5 rounded-full font-black border ${
                                isPermanent
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              }`}
                            >
                              {isPermanent ? 'حظر دائم 🚫' : 'قفل فردي 🔒'}
                            </span>
                            {entry.keptConfirmedAt && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-bold">
                                تم تأكيد إبقاء الحظر ✓
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                            {entry.email && (
                              <span className="font-mono text-slate-300" dir="ltr">
                                {entry.email}
                              </span>
                            )}
                            {entry.telegramId && (
                              <span>تليجرام: #{entry.telegramId}</span>
                            )}
                            {entry.bannedAt && (
                              <span>
                                بتاريخ: {new Date(entry.bannedAt).toLocaleDateString('ar-SA')}
                              </span>
                            )}
                          </div>

                          {entry.reason && (
                            <p className="text-xs text-rose-300/90 font-medium">
                              السبب: {entry.reason}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnbanFromBannedModal(entry)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition flex items-center gap-1.5 shadow-md shadow-emerald-600/25 cursor-pointer disabled:opacity-50"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'جارٍ التنفيذ...' : 'فك الحظر'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleKeepBannedFromModal(entry)}
                            className={`px-3.5 py-2 rounded-xl border font-black text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                              entry.keptConfirmedAt
                                ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                                : 'bg-slate-800 hover:bg-rose-500/20 border-slate-700 hover:border-rose-500/40 text-slate-200 hover:text-rose-200'
                            }`}
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>إبقاء الحظر</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-400">
                  يعتمد على التخزين المحلي ودليل الخادم لتقليل استهلاك قاعدة البيانات ⚡
                </span>
                <button
                  type="button"
                  onClick={() => setShowBannedAccountsModal(false)}
                  className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-slate-200 transition cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: MOVE / COPY CONTENT ITEM BETWEEN RESOURCES ================= */}
      {transferModalState && (() => {
        const { item, mode } = transferModalState;
        const isMove = mode === 'move';
        const sourceResource = resources.find((r) => r.id === item.resourceId);
        const sourceSection = sections.find((s) => s.id === sourceResource?.sectionId);
        const sourceCourse = courses.find((c) => c.id === (sourceSection?.courseId || sourceResource?.courseId));

        const linkedExams = item.type === 'video'
          ? Array.from(new Set(item.linkedExamIds || []))
              .map((eid) => items.find((x) => x.id === eid && x.type === 'exam'))
              .filter((x): x is ContentItem => Boolean(x))
          : [];
        const linkedFiles = item.type === 'video'
          ? Array.from(new Set(item.linkedFileIds || []))
              .map((fid) => items.find((x) => x.id === fid && x.type === 'file'))
              .filter((x): x is ContentItem => Boolean(x))
          : [];
        const totalAttachments = linkedExams.length + linkedFiles.length;

        const sortedTargetResources = [...resources].sort((a, b) => {
          const sameSecA = a.sectionId === sourceResource?.sectionId ? 0 : 1;
          const sameSecB = b.sectionId === sourceResource?.sectionId ? 0 : 1;
          if (sameSecA !== sameSecB) return sameSecA - sameSecB;
          return (a.order || 0) - (b.order || 0);
        });

        const selectedTargetRes = resources.find((r) => r.id === transferTargetResourceId);
        const canSubmit = Boolean(selectedTargetRes && !(isMove && selectedTargetRes.id === item.resourceId));

        return (
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-700/80 rounded-3xl p-5 md:p-6 max-w-xl w-full space-y-5 shadow-2xl my-auto">
              {/* Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`p-2.5 rounded-2xl border shrink-0 ${
                      isMove
                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    }`}
                  >
                    {isMove ? <ArrowRightLeft className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base md:text-lg font-black text-white">
                      {isMove ? 'نقل المحتوى إلى مصدر آخر' : 'نسخ المحتوى إلى مصدر آخر'}
                    </h3>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      العنصر: <span className="text-white font-bold">{item.title}</span>
                      {sourceResource && (
                        <span className="text-slate-500">
                          {' '}
                          ({sourceCourse?.title ? `${sourceCourse.title} ← ` : ''}
                          {sourceSection?.title ? `${sourceSection.title} ← ` : ''}
                          {sourceResource.title})
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTransferModalState(null)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Choose Target Resource */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-white">
                    1. اختر المصدر المستهدف:
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {resources.length} مصدر متاح
                  </span>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {sortedTargetResources.map((res, idx) => {
                    const sec = sections.find((s) => s.id === res.sectionId);
                    const crs = courses.find((c) => c.id === (sec?.courseId || res.courseId));
                    const isCurrentSource = res.id === item.resourceId;
                    const isDisabled = isMove && isCurrentSource;
                    const isChosen = transferTargetResourceId === res.id && !isDisabled;
                    const itemCount = items.filter((it) => it.resourceId === res.id).length;

                    return (
                      <button
                        key={res.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setTransferTargetResourceId(res.id)}
                        className={`w-full p-2.5 rounded-2xl border text-right text-xs transition flex items-center justify-between gap-2 ${
                          isDisabled
                            ? 'bg-slate-950/60 border-slate-800/60 text-slate-500 opacity-60 cursor-not-allowed'
                            : isChosen
                            ? isMove
                              ? 'bg-indigo-600/25 border-indigo-400 text-white shadow-md cursor-pointer'
                              : 'bg-cyan-600/25 border-cyan-400 text-white shadow-md cursor-pointer'
                            : 'bg-slate-800/50 border-slate-700/70 text-slate-300 hover:bg-slate-800 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="w-5 h-5 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-mono font-black flex items-center justify-center shrink-0 text-emerald-300">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-black truncate flex items-center gap-1.5">
                              <span className="truncate">{res.title}</span>
                              {isCurrentSource && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                                  المصدر الحالي
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {crs?.title ? `${crs.title} ← ` : ''}
                              {sec?.title || 'القسم'} • {itemCount} عناصر
                            </div>
                          </div>
                        </div>

                        {isChosen && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {/* Quick create 2nd resource directly if needed */}
                <div className="p-2.5 rounded-2xl bg-slate-950/70 border border-dashed border-emerald-500/35 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={transferQuickResTitle}
                    onChange={(e) => setTransferQuickResTitle(e.target.value)}
                    placeholder="أو اكتب اسم مصدر جديد لإضافته فوراً (مثال: المصدر الثاني)..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!transferQuickResTitle.trim() || isCreatingTransferQuickRes}
                    onClick={() => void handleCreateTransferQuickResource()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isCreatingTransferQuickRes ? 'جارٍ الإنشاء...' : 'إضافة مصدر جديد'}</span>
                  </button>
                </div>
              </div>

              {/* 2. Explicit Attachments Choice ("بالملحقات" vs "بدون ملحقات") */}
              <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-950/75 border border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-amber-300">
                    2. هل تود {isMove ? 'النقل' : 'النسخ'} بالملحقات (الملف والاختبار) أم بدون؟
                  </span>
                  {item.type === 'video' && (
                    <span className="text-[10px] text-slate-400 font-bold">
                      {totalAttachments > 0
                        ? `الملحقات المربوطة: ${linkedExams.length} اختبار، ${linkedFiles.length} ملف`
                        : 'لا توجد ملحقات مربوطة حالياً بهذا الفيديو'}
                    </span>
                  )}
                </div>

                {item.type === 'video' && totalAttachments > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedExams.map((ex) => (
                      <span
                        key={ex.id}
                        className="text-[10px] px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold"
                      >
                        📝 اختبار: {ex.title}
                      </span>
                    ))}
                    {linkedFiles.map((fl) => (
                      <span
                        key={fl.id}
                        className="text-[10px] px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold"
                      >
                        📁 ملف: {fl.title}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setTransferIncludeAttachments(true)}
                    className={`p-3 rounded-2xl border text-right transition cursor-pointer ${
                      transferIncludeAttachments
                        ? 'bg-emerald-600/20 border-emerald-400 text-white shadow-md'
                        : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-black text-xs text-emerald-300">بالملحقات ✓</span>
                      {transferIncludeAttachments && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isMove
                        ? 'نقل العنصر ومعه الملف والاختبار المربوطين به وإزالتهم من المصدر السابق.'
                        : 'نسخ العنصر ومعه نسخ جديدة مستقلة من الملف والاختبار المربوطين به مع الحفاظ على الأصل.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTransferIncludeAttachments(false)}
                    className={`p-3 rounded-2xl border text-right transition cursor-pointer ${
                      !transferIncludeAttachments
                        ? 'bg-amber-600/20 border-amber-400 text-white shadow-md'
                        : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-black text-xs text-amber-300">بدون ملحقات</span>
                      {!transferIncludeAttachments && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isMove
                        ? 'نقل هذا العنصر فقط إلى المصدر المختار مع بقاء الملف والاختبار في المصدر الأصلي.'
                        : 'نسخ هذا العنصر فقط إلى المصدر المختار دون نسخ الملف أو الاختبار المربوطين به.'}
                    </p>
                  </button>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setTransferModalState(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!canSubmit || isExecutingTransfer}
                  onClick={() => void handleExecuteTransferItem()}
                  className={`px-5 py-2 rounded-xl text-white font-black text-xs transition flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-50 ${
                    isMove
                      ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/25'
                      : 'bg-cyan-600 hover:bg-cyan-500 shadow-cyan-600/25'
                  }`}
                >
                  {isMove ? <ArrowRightLeft className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {isExecutingTransfer
                      ? 'جارٍ التنفيذ...'
                      : isMove
                      ? 'حفظ الآن (نقل المحتوى)'
                      : 'حفظ الآن (نسخ المحتوى)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: PREVIEW & PRINT OFFICIAL CERTIFICATE ================= */}
      {previewCertModalData && (
        <CertificateModal
          isOpen={true}
          onClose={() => setPreviewCertModalData(null)}
          certificate={previewCertModalData}
          logoUrl={systemSettings.logoUrl}
          primaryColor={systemSettings.activeTheme?.primary || '#2563eb'}
        />
      )}
    </div>
  );
};

