import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  PlayCircle,
  Award,
  FileText,
  Folder,
  BarChart3,
  Moon,
  Sun,
  LogOut,
  Clock,
  Sparkles,
  Tv,
  Bell,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Flame,
  AlertTriangle,
  Lock,
  Layers,
  HelpCircle,
  Download,
  ExternalLink,
  MessageCircle,
  Calendar,
  Infinity as InfinityIcon,
  Send,
  Target,
  X,
  Video,
  Film,
  Maximize2,
  Minimize2,
  BookOpen,
  PictureInPicture2,
  ShieldCheck,
  Phone,
  Crown,
  Pause,
  Search,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PlatformFooter } from './PlatformFooter';
import {
  PlatformAccessLockScreen,
  getStudentAccessLockState,
} from './PlatformAccessLockScreen';
import { ExamCountdownCard } from './ExamCountdownCard';
import { LessonStudyTimer } from './LessonStudyTimer';
import { PortalBackgroundCanvas } from './PortalBackgroundCanvas';
import { NotificationsBellButton } from './NotificationsBellButton';
import {
  PortalBackgroundTheme,
  BackgroundSurfacePalette,
  getBackgroundSurfacePalette,
} from '../utils/backgroundTheme';
import { getResourceVisualStyle } from '../utils/resourceVisuals';
import { useDialect } from '../utils/dialect';
import {
  StudentUser,
  SystemSettings,
  SectionItem,
  ResourceItem,
  ContentItem,
  ExamQuestion,
  FolderItem,
  CourseItem,
  CourseThemeColor,
  ExamSystemType,
  AttachmentsPlacement,
  StudyBookmarkEntry,
} from '../types';
import {
  db,
  INITIAL_SECTIONS,
  INITIAL_RESOURCES,
  INITIAL_CONTENT_ITEMS,
  resolveVideoUrl,
  isQuotaExceededActive,
  OperationType,
  runResilientFirestoreWrite,
} from '../firebase';
import {
  arrayRemove,
  arrayUnion,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  setDoc,
} from 'firebase/firestore';
import {
  doesQuestionNeedImageCheck,
  extractQuestionImageUrl,
  isEphemeralDiskImageUrl,
  isLocalOnlyExamImagePackUrl,
  normalizeExamQuestionsList,
  prewarmExamImagePacks,
} from '../utils/examImagePack';
import {
  queuePendingUserPatch,
  clearPendingUserWatchedPatch,
} from '../utils/firestoreSyncQueue';
import { mergeWatchedVideoStatesAndIds } from '../utils/studentPersistenceFallback';
import { saveCachedTelegramUser } from '../utils/telegramUserCache';
import { ErrorBoundary } from './ErrorBoundary';
import { SmartVideoPlayer } from './SmartVideoPlayer';
import { StudentProfileDropdown } from './StudentProfileDropdown';
import { getEffectiveCourseTheme, getLinkedExamCardTheme, getLinkedFileCardTheme } from '../utils/courseThemes';
import {
  ensureStudentFoldersLoaded,
  getStudentFoldersSnapshot,
  subscribeStudentFolders,
} from '../utils/studentFoldersStore';
import {
  getCachedCatalogSnapshot,
  loadCachedContentItems,
  loadCachedResources,
  loadCachedSections,
  saveCatalogToCache,
  subscribeCatalogUpdated,
  syncCatalogFromFirestore,
  UNIFIED_CATALOG_KEY,
} from '../utils/firestoreCache';
import { saveStudentSessionDurable } from '../utils/studentSessionStore';
import { ExamStartOverlay } from './ExamStartOverlay';
import {
  ExamThemeMode,
  resolveAllExamSystemThemes,
  resolveExamTheme,
  saveExamSystemThemeForSystem,
} from '../utils/examThemePreference';
import {
  loadSavedAttachmentsPlacement,
  saveAttachmentsPlacement,
} from '../utils/attachmentsPlacement';
import {
  loadCourseStudyBookmark,
  saveCourseStudyBookmark,
} from '../utils/studyProgressBookmark';
import { FileOpenChoiceModal } from './FileOpenChoiceModal';
import { CatalogWaitingCard } from './CatalogWaitingCard';

import { ExamRunner } from './ExamRunner';
import { InteractiveFileViewerModal } from './InteractiveFileViewerModal';
import { StatsModal } from './StatsModal';
import { FoldersModal } from './FoldersModal';
import { FeaturesModal } from './FeaturesModal';
import { CertificateModal } from './CertificateModal';
import {
  CourseViewTab,
  getCourseRoutePath,
  navigateBack,
  navigateTo,
  useAppRoute,
} from '../utils/appRouter';

const ACTIVE_EXAM_SESSION_KEY = 'raad_active_exam_session_v1';
const PENDING_EXAM_START_KEY = 'raad_pending_exam_start_v1';
const CERTIFICATE_ORIGIN_KEY = 'raad_certificate_origin';

interface StudentHomeProps {
  currentUser: StudentUser;
  onLogout: () => void;
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onSecretTriggerAdmin: () => void;
  activeCourse?: CourseItem | null;
  onBackToCourses?: () => void;
  onEditDisplayName?: () => void;
  onEditAvatar?: () => void;
  currentThemeColor?: CourseThemeColor;
  onSelectThemeColor?: (color: CourseThemeColor) => void;
  customThemeHex?: string;
  onSelectCustomThemeHex?: (hex: string) => void;
  borderRadiusStyle?: 'rounded' | 'sharp';
  onSelectBorderRadiusStyle?: (style: 'rounded' | 'sharp') => void;
  backgroundTheme?: PortalBackgroundTheme;
  customBackgroundHex?: string;
  attachmentsPlacement?: AttachmentsPlacement;
  onSelectAttachmentsPlacement?: (placement: AttachmentsPlacement) => void;
  onSaveExamSystemThemes?: (themesMap: Partial<Record<ExamSystemType, ExamThemeMode>>) => void;
  onSaveStudyBookmark?: (courseId: string, entry: StudyBookmarkEntry) => void;
  onMarkNotificationsRead?: (allReadIds: string[]) => void;
  preloadedSections?: SectionItem[];
  preloadedResources?: ResourceItem[];
  preloadedContentItems?: ContentItem[];
  isWaitingForCatalogDueToQuota?: boolean;
  isRetryingCatalog?: boolean;
  onRetryCatalogSync?: () => void;
}

const MemoSectionButton = React.memo<{
  sec: SectionItem;
  idx: number;
  isSecActive: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  primaryColor?: string;
  accentColor?: string;
  onSelect: (id: string) => void;
}>(({ sec, idx, isSecActive, isDarkMode, bgSurface, primaryColor = '#2563eb', accentColor = '#38bdf8', onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(sec.id)}
    data-active-menu-item={isSecActive ? 'true' : undefined}
    data-preserve-colors={isSecActive ? 'true' : undefined}
    className={`raad-section-row relative w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-[13px] font-bold transition-all flex items-center justify-between gap-2.5 cursor-pointer border text-right min-h-[48px] ${
      isSecActive
        ? 'text-white shadow-md'
        : bgSurface
        ? 'hover:opacity-95'
        : isDarkMode
        ? 'bg-[#101829]/95 border-slate-800/90 text-slate-200 hover:text-white hover:border-slate-600'
        : 'bg-white text-slate-700 hover:text-slate-950 hover:border-slate-300 border-slate-200/90 shadow-2xs'
    }`}
    style={
      isSecActive
        ? {
            backgroundColor: primaryColor,
            borderColor: accentColor,
          }
        : bgSurface
        ? {
            backgroundColor: bgSurface.menuItemBg,
            borderColor: bgSurface.menuBorder,
            color: bgSurface.textPrimary,
          }
        : undefined
    }
  >
    <div className="flex items-center gap-2.5 min-w-0 flex-1">
      <span
        className={`w-7 h-7 rounded-xl text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 ${
          isSecActive
            ? 'bg-white/20 text-white'
            : isDarkMode
            ? 'bg-slate-800/90 text-slate-300'
            : 'bg-slate-100 text-slate-700'
        }`}
      >
        {String(sec.order || idx + 1).padStart(2, '0')}
      </span>
      <span className="truncate leading-snug">{sec.title}</span>
    </div>
    {isSecActive && (
      <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-white/20 text-white shrink-0">
        نشط
      </span>
    )}
  </button>
));

const MemoResourceRow = React.memo<{
  res: ResourceItem;
  idx: number;
  isSelected: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  primaryColor?: string;
  accentColor?: string;
  videoCount?: number;
  examCount?: number;
  fileCount?: number;
  onSelect: (id: string) => void;
}>(({
  res,
  idx,
  isSelected,
  isDarkMode,
  bgSurface,
  primaryColor = '#2563eb',
  accentColor = '#38bdf8',
  videoCount = 0,
  examCount = 0,
  fileCount = 0,
  onSelect,
}) => {
  const resVisual = getResourceVisualStyle(res, { isSelected, isDarkMode });
  const customStyle = resVisual.hasCustomColor ? resVisual.style : undefined;
  const isLightCustomSelected = resVisual.hasCustomColor && resVisual.isSelectedLightFill;

  return (
    <button
      type="button"
      onClick={() => onSelect(res.id)}
      title={res.description ? `${res.title} — ${res.description}` : res.title}
      data-active-menu-item={isSelected ? 'true' : undefined}
      data-preserve-colors={resVisual.hasCustomColor || isSelected ? 'true' : undefined}
      className={`relative min-w-[194px] sm:min-w-[222px] max-w-[270px] px-3 py-2.5 rounded-xl text-right transition cursor-pointer border shrink-0 flex items-center justify-between gap-2.5 group ${
        resVisual.hasCustomColor
          ? isSelected
            ? 'shadow-sm'
            : 'hover:opacity-95'
          : isSelected
          ? 'text-white shadow-sm'
          : bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-[#101726]/95 border-slate-800 text-slate-200 hover:text-white hover:border-slate-600'
          : 'bg-white text-slate-800 hover:text-slate-950 hover:border-slate-300 border-slate-200/90'
      }`}
      style={
        customStyle
          ? customStyle
          : isSelected
          ? {
              backgroundColor: primaryColor,
              borderColor: accentColor,
            }
          : bgSurface
          ? {
              backgroundColor: bgSurface.menuItemBg,
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
            }
          : undefined
      }
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {res.imageUrl ? (
          <img
            src={res.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/25 bg-black/15"
          />
        ) : (
          <span
            style={resVisual.hasCustomColor ? resVisual.badgeStyle : undefined}
            className={`w-7 h-7 rounded-lg text-[11px] font-black tabular-nums flex items-center justify-center border border-transparent shrink-0 ${
              resVisual.hasCustomColor
                ? ''
                : isSelected
                ? 'bg-white/20 text-white'
                : isDarkMode
                ? 'bg-slate-800 text-slate-300'
                : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {String(res.order || idx + 1).padStart(2, '0')}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`text-xs sm:text-[13px] font-black truncate ${
                isLightCustomSelected ? 'text-slate-950' : ''
              }`}
            >
              {res.title}
            </span>
          </div>
          <div
            className={`text-[10px] font-bold tabular-nums truncate mt-0.5 ${
              isLightCustomSelected
                ? 'text-slate-800'
                : isSelected
                ? 'text-white/85'
                : isDarkMode
                ? 'text-slate-400'
                : 'text-slate-500'
            }`}
          >
            {videoCount} فيديو · {examCount} اختبار · {fileCount} ملف
          </div>
        </div>
      </div>

      {isSelected && (
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isLightCustomSelected ? 'bg-slate-900' : 'bg-white'
          }`}
        />
      )}
    </button>
  );
});

const MemoVideoRow = React.memo<{
  video: ContentItem;
  idx: number;
  isWatched: boolean;
  isCurrent: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  primaryColor?: string;
  accentColor?: string;
  onSelect: (video: ContentItem) => void;
}>(({ video, idx, isWatched, isCurrent, isDarkMode, bgSurface, primaryColor = '#2563eb', accentColor = '#2563eb', onSelect }) => (
  <div
    onClick={() => onSelect(video)}
    className={`raad-list-row px-3 py-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2.5 transition-all ${
      isCurrent
        ? isDarkMode
          ? 'text-white border-r-4'
          : 'text-slate-950 bg-blue-50/90 border-blue-500 border-r-4'
        : bgSurface
        ? 'hover:opacity-95'
        : isDarkMode
        ? 'bg-[#0b1120]/80 border-slate-800/80 hover:border-slate-600 hover:bg-[#101726] text-slate-300'
        : 'bg-slate-50/70 border-slate-200/80 hover:bg-white text-slate-900'
    }`}
    style={
      isCurrent
        ? {
            backgroundColor: isDarkMode ? `${primaryColor}20` : undefined,
            borderColor: primaryColor,
          }
        : bgSurface
        ? {
            backgroundColor: bgSurface.menuItemBg,
            borderColor: bgSurface.menuBorder,
            color: bgSurface.textPrimary,
          }
        : undefined
    }
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <div
        className="w-8 h-8 rounded-lg transition shrink-0 flex items-center justify-center"
        style={
          isCurrent
            ? { backgroundColor: primaryColor, color: '#ffffff' }
            : { backgroundColor: isDarkMode ? '#182235' : '#e2e8f0', color: accentColor }
        }
      >
        <Play className="w-3.5 h-3.5 fill-current" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-[10px] font-bold tabular-nums shrink-0 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
            {String(idx + 1).padStart(2, '0')}
          </span>
          <span className={`text-xs font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            {video.title}
          </span>
        </div>
        <div className={`text-[10px] mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
          {video.showAsEducationalVideo
            ? 'فيديو تعليمي'
            : video.durationMinutes
            ? `${video.durationMinutes} دقيقة`
            : 'درس مسجل'}
        </div>
      </div>
    </div>

    {isWatched && (
      <span
        className="text-[10px] font-bold text-emerald-500 shrink-0 flex items-center gap-1"
        title="تمت المشاهدة"
      >
        <CheckCircle className="w-3.5 h-3.5" />
      </span>
    )}
  </div>
));

const MemoExamRow = React.memo<{
  exam: ContentItem;
  idx: number;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  readyBadgeText: string;
  startBtnText: string;
  onStart: (exam: ContentItem) => void;
}>(({ exam, idx, isDarkMode, bgSurface, readyBadgeText, startBtnText, onStart }) => (
  <div
    style={
      bgSurface
        ? {
            backgroundColor: bgSurface.menuItemBg,
            borderColor: bgSurface.menuBorder,
            color: bgSurface.textPrimary,
          }
        : undefined
    }
    className={`raad-attachment-card raad-list-row p-3 rounded-xl border space-y-2 transition-colors ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-[#0b1120]/90 border-slate-800/80 hover:border-amber-500/45'
        : 'bg-slate-50/85 border-slate-200 hover:border-amber-300'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-2.5 min-w-0">
        <div
          className={`raad-attachment-icon w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
            isDarkMode
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              : 'bg-amber-50 border-amber-200 text-amber-600'
          }`}
        >
          <Award className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold text-amber-500 tabular-nums">
            <span>#{String(idx + 1).padStart(2, '0')}</span>
            <span>·</span>
            <span>{exam.questions?.length || 0} سؤال</span>
            <span>·</span>
            <span>{exam.durationMinutes || 15} د</span>
          </div>
          <h4 className={`text-xs font-black leading-snug mt-0.5 line-clamp-2 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            {exam.title}
          </h4>
          {exam.description && (
            <p className={`text-[11px] mt-0.5 line-clamp-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {exam.description}
            </p>
          )}
        </div>
      </div>
      <span
        className={`text-[10px] px-2 py-0.5 rounded-md font-bold border shrink-0 ${
          isDarkMode ? 'bg-slate-900 text-amber-300 border-slate-700' : 'bg-amber-50 text-amber-800 border-amber-200'
        }`}
      >
        {readyBadgeText}
      </span>
    </div>

    <button
      type="button"
      onClick={() => onStart(exam)}
      data-preserve-colors="true"
      className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer"
    >
      <Play className="w-3.5 h-3.5 fill-current" />
      <span>{startBtnText}</span>
    </button>
  </div>
));

const MemoFileRow = React.memo<{
  file: ContentItem;
  idx: number;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  onSelectFile: (file: ContentItem) => void;
}>(({ file, idx, isDarkMode, bgSurface, onSelectFile }) => {
  const fileLink = file.url || file.fileData;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectFile(file)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectFile(file);
        }
      }}
      style={
        bgSurface
          ? {
              backgroundColor: bgSurface.menuItemBg,
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
            }
          : undefined
      }
      className={`raad-attachment-card raad-list-row p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-2.5 text-xs cursor-pointer transition-colors group ${
        bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-[#0b1120]/90 border-slate-800/80 hover:border-emerald-500/50 hover:bg-[#101726]'
          : 'bg-slate-50/85 border-slate-200 hover:border-emerald-400 hover:bg-white'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`raad-attachment-icon w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
            isDarkMode
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              : 'bg-emerald-50 border-emerald-200 text-emerald-600'
          }`}
        >
          <FileText className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className={`text-[10px] font-bold tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            #{String(idx + 1).padStart(2, '0')} · {file.fileSize || 'مستند جاهز'}
          </div>
          <div className={`font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>{file.title}</div>
        </div>
      </div>

      {fileLink ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectFile(file);
          }}
          data-preserve-colors="true"
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 transition shrink-0 cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>فتح</span>
        </button>
      ) : (
        <span className="text-[10px] text-slate-500 font-bold shrink-0">مرفق</span>
      )}
    </div>
  );
});

export const StudentHome: React.FC<StudentHomeProps> = ({
  currentUser,
  onLogout,
  systemSettings,
  isDarkMode,
  toggleDarkMode,
  onSecretTriggerAdmin,
  activeCourse,
  onBackToCourses,
  onEditDisplayName,
  onEditAvatar,
  currentThemeColor = 'default',
  onSelectThemeColor,
  customThemeHex,
  onSelectCustomThemeHex,
  borderRadiusStyle,
  onSelectBorderRadiusStyle,
  backgroundTheme = 'natural',
  customBackgroundHex,
  attachmentsPlacement,
  onSelectAttachmentsPlacement,
  onSaveExamSystemThemes,
  onSaveStudyBookmark,
  onMarkNotificationsRead,
  preloadedSections,
  preloadedResources,
  preloadedContentItems,
  isWaitingForCatalogDueToQuota = false,
  isRetryingCatalog = false,
  onRetryCatalogSync,
}) => {
  const { t } = useDialect();
  const [curriculumSearchQuery, setCurriculumSearchQuery] = useState('');
  const bgSurface = useMemo(
    () =>
      getBackgroundSurfacePalette(
        backgroundTheme,
        isDarkMode || currentThemeColor === 'black',
        customBackgroundHex
      ),
    [backgroundTheme, isDarkMode, currentThemeColor, customBackgroundHex]
  );
  const route = useAppRoute();
  const resolvedCourseId = activeCourse?.id || 'course_default_1';
  const [lastCourseTab, setLastCourseTab] = useState<CourseViewTab>('videos');

  useEffect(() => {
    if (route.kind === 'course') {
      setLastCourseTab(route.tab);
    }
  }, [route]);

  const courseFallbackPath = useMemo(
    () => getCourseRoutePath(resolvedCourseId, lastCourseTab, false),
    [resolvedCourseId, lastCourseTab]
  );

  // Route-driven Modals
  const showStatsModal = route.kind === 'stats';
  const showFoldersModal = route.kind === 'folders';
  const showFeaturesModal = route.kind === 'features' || route.kind === 'results';
  const featuresInitialView: 'main' | 'results' = route.kind === 'results' ? 'results' : 'main';
  const showCertificateModal = route.kind === 'certificate';

  // Active exam state (persisted in sessionStorage so browser refresh on /exam preserves the exam)
  type ActiveExamPayload = {
    id: string;
    title: string;
    questions: ExamQuestion[];
    isTimed: boolean;
    examSystem?: ExamSystemType;
    examIsDarkMode?: boolean;
    resultDisplayMode?: 'immediate' | 'my_results';
    durationMinutes?: number;
    targetPercentage?: number;
    isFolderExam?: boolean;
    folderId?: string;
    folderTitle?: string;
  };

  const [activeExam, setActiveExamState] = useState<ActiveExamPayload | null>(() => {
    try {
      const raw = sessionStorage.getItem(ACTIVE_EXAM_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveExamPayload;
        if (parsed && parsed.id && Array.isArray(parsed.questions)) {
          return {
            ...parsed,
            questions: normalizeExamQuestionsList(parsed.questions),
          };
        }
      }
    } catch {}
    return null;
  });

  const setActiveExam = useCallback((next: ActiveExamPayload | null) => {
    setActiveExamState(next);
    try {
      if (next) {
        sessionStorage.setItem(ACTIVE_EXAM_SESSION_KEY, JSON.stringify(next));
      } else {
        sessionStorage.removeItem(ACTIVE_EXAM_SESSION_KEY);
      }
    } catch {}
  }, []);

  // Full-Screen Exam Selector state (Step 1: system + dark/light theme + result mode, Step 2: timed vs untimed)
  const [examToStart, setExamToStartState] = useState<ContentItem | null>(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_EXAM_START_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ContentItem;
        if (parsed && parsed.id) return parsed;
      }
    } catch {}
    return null;
  });

  const setExamToStart = useCallback((next: ContentItem | null) => {
    setExamToStartState(next);
    try {
      if (next) {
        sessionStorage.setItem(PENDING_EXAM_START_KEY, JSON.stringify(next));
      } else {
        sessionStorage.removeItem(PENDING_EXAM_START_KEY);
      }
    } catch {}
  }, []);

  const [examStartStep, setExamStartStep] = useState<1 | 2>(1);
  const [selectedExamSystem, setSelectedExamSystem] = useState<ExamSystemType>('nimr');
  const [examSystemThemes, setExamSystemThemes] = useState<Record<ExamSystemType, ExamThemeMode>>(() =>
    resolveAllExamSystemThemes(isDarkMode, currentUser.id, currentUser.preferredExamSystemThemes)
  );
  useEffect(() => {
    setExamSystemThemes(
      resolveAllExamSystemThemes(isDarkMode, currentUser.id, currentUser.preferredExamSystemThemes)
    );
  }, [currentUser.id, currentUser.preferredExamSystemThemes, isDarkMode]);
  const [selectedResultDisplayMode, setSelectedResultDisplayMode] = useState<'immediate' | 'my_results'>('immediate');

  const resolvedPlacement: AttachmentsPlacement = useMemo(
    () =>
      attachmentsPlacement ??
      loadSavedAttachmentsPlacement(currentUser.id, currentUser.preferredAttachmentsPlacement),
    [attachmentsPlacement, currentUser.id, currentUser.preferredAttachmentsPlacement]
  );

  const handleSelectPlacement = useCallback(
    (next: AttachmentsPlacement) => {
      saveAttachmentsPlacement(next, currentUser.id);
      onSelectAttachmentsPlacement?.(next);
    },
    [currentUser.id, onSelectAttachmentsPlacement]
  );

  // Inside-button mode states
  const [isVideoAttachmentsExpanded, setIsVideoAttachmentsExpanded] = useState<boolean>(true);
  const [leftStageAttachment, setLeftStageAttachment] = useState<
    { kind: 'exam'; item: ContentItem } | { kind: 'file'; item: ContentItem } | null
  >(null);
  const [leftExamSystem, setLeftExamSystem] = useState<ExamSystemType>('nimr');
  const [leftExamResultMode, setLeftExamResultMode] = useState<'immediate' | 'my_results'>('immediate');

  useEffect(() => {
    if (resolvedPlacement === 'below_video') {
      setLeftStageAttachment(null);
    }
  }, [resolvedPlacement]);

  const handleOpenExamPrompt = (exam: ContentItem) => {
    const freshExam =
      contentItems.find((i) => i.id === exam.id) ||
      loadCachedContentItems().find((i) => i.id === exam.id) ||
      exam;
    if (Array.isArray(freshExam.questions) && freshExam.questions.length > 0) {
      void prewarmExamImagePacks(freshExam.questions);
    }
    const defaultSystem: ExamSystemType = 'nimr';
    setActiveExam(null);
    setExamToStart(freshExam);
    setExamStartStep(1);
    setSelectedExamSystem(defaultSystem);
    setSelectedResultDisplayMode('immediate');
    navigateTo(`/exam/${encodeURIComponent(freshExam.id)}`);
  };

  const handleSelectExamSystem = (system: ExamSystemType) => {
    setSelectedExamSystem(system);
  };

  const handleSelectExamThemeForSystem = (system: ExamSystemType, mode: ExamThemeMode) => {
    const overrides = saveExamSystemThemeForSystem(system, mode, currentUser.id);
    setExamSystemThemes((prev) => ({
      ...prev,
      [system]: mode,
    }));
    onSaveExamSystemThemes?.(overrides);
  };

  // Educational Data with instant preloaded data & unified cache fallback
  const [sections, setSections] = useState<SectionItem[]>(() => {
    if (preloadedSections && preloadedSections.length > 0) {
      return preloadedSections;
    }
    const cachedSections = loadCachedSections();
    if (cachedSections && cachedSections.length > 0) {
      return cachedSections;
    }
    return preloadedSections || INITIAL_SECTIONS;
  });

  const [resources, setResources] = useState<ResourceItem[]>(() => {
    if (preloadedResources && preloadedResources.length > 0) {
      return preloadedResources;
    }
    const cachedResources = loadCachedResources();
    if (cachedResources && cachedResources.length > 0) {
      return cachedResources;
    }
    return preloadedResources || INITIAL_RESOURCES;
  });

  const [contentItems, setContentItems] = useState<ContentItem[]>(() => {
    if (preloadedContentItems && preloadedContentItems.length > 0) {
      return preloadedContentItems;
    }
    const cachedContent = loadCachedContentItems();
    if (cachedContent && cachedContent.length > 0) {
      return cachedContent;
    }
    return preloadedContentItems || INITIAL_CONTENT_ITEMS;
  });

  const [folders, setFolders] = useState<FolderItem[]>([]);

  // Per-student, per-course persistent study bookmark ("آخر مصدر وآخر فيديو")
  const initialBookmark = useMemo(
    () =>
      loadCourseStudyBookmark({
        userId: currentUser.id,
        courseId: resolvedCourseId,
        remoteBookmarks: currentUser.lastStudyBookmarks,
      }),
    [currentUser.id, resolvedCourseId]
  );
  const savedBookmarkRef = useRef<StudyBookmarkEntry | null>(initialBookmark);
  const bookmarkSyncTimerRef = useRef<number | null>(null);
  const manualVideoChosenRef = useRef<boolean>(false);

  // Selection State (Restores exact last section, resource & video for this student and course)
  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    if (initialBookmark?.sectionId) return initialBookmark.sectionId;
    try {
      const cachedId = localStorage.getItem('raad_cached_selected_section_id');
      if (cachedId && cachedId !== 'sec_hamada') return cachedId;
    } catch (e) {}
    const cachedSecs = loadCachedSections();
    if (cachedSecs && cachedSecs.length > 0) return cachedSecs[0].id;
    return preloadedSections?.[0]?.id || INITIAL_SECTIONS[0]?.id || '';
  });

  const [selectedResourceId, setSelectedResourceId] = useState<string>(() => {
    if (initialBookmark?.resourceId) return initialBookmark.resourceId;
    try {
      const cachedId = localStorage.getItem('raad_cached_selected_resource_id');
      if (cachedId && cachedId !== 'res_hamada_main') return cachedId;
    } catch (e) {}
    const cachedRes = loadCachedResources();
    if (cachedRes && cachedRes.length > 0) return cachedRes[0].id;
    return preloadedResources?.[0]?.id || INITIAL_RESOURCES[0]?.id || '';
  });

  const isMatchingActiveExam = Boolean(
    route.kind === 'exam' && activeExam && route.examId === activeExam.id
  );
  const isMatchingExamToStart = Boolean(
    route.kind === 'exam' && examToStart && route.examId === examToStart.id
  );
  const activeTab: CourseViewTab =
    route.kind === 'course'
      ? route.tab
      : route.kind === 'exam' && !isMatchingActiveExam && !isMatchingExamToStart
      ? 'exams'
      : lastCourseTab;
  const setActiveTab = useCallback(
    (tab: CourseViewTab) => {
      setLastCourseTab(tab);
      navigateTo(getCourseRoutePath(resolvedCourseId, tab, false));
    },
    [resolvedCourseId]
  );

  const [activeVideo, setActiveVideo] = useState<ContentItem | null>(() => {
    const sourceItems =
      preloadedContentItems && preloadedContentItems.length > 0
        ? preloadedContentItems
        : loadCachedContentItems();
    if (Array.isArray(sourceItems) && sourceItems.length > 0) {
      if (initialBookmark?.videoId) {
        const bookmarkedVid = sourceItems.find(
          (i: ContentItem) => i.id === initialBookmark.videoId && i.type === 'video'
        );
        if (bookmarkedVid) {
          return {
            ...bookmarkedVid,
            url: resolveVideoUrl(bookmarkedVid),
            ...(bookmarkedVid.backupUrl ? { backupUrl: resolveVideoUrl(bookmarkedVid.backupUrl) } : {}),
          };
        }
      }
      const resVids = initialBookmark?.resourceId
        ? sourceItems.filter((i: ContentItem) => i.type === 'video' && i.resourceId === initialBookmark.resourceId)
        : [];
      const firstVid =
        resVids[0] ||
        sourceItems.find(
          (i: ContentItem) =>
            i.type === 'video' && i.id !== 'item_video_1' && !i.url?.includes('BigBuckBunny')
        );
      if (firstVid) {
        return {
          ...firstVid,
          url: resolveVideoUrl(firstVid),
          ...(firstVid.backupUrl ? { backupUrl: resolveVideoUrl(firstVid.backupUrl) } : {}),
        };
      }
    }
    return INITIAL_CONTENT_ITEMS.find((i) => i.type === 'video') || null;
  });

  // Main video ref & Intro Lesson state ("اجعل الفيديو لا يشتغل عندما يقم الطالب بالتنقل بين الاقسام او المصادر او الملفات او الاختبارات")
  const mainVideoRef = useRef<HTMLVideoElement>(null);
  const introVideoRef = useRef<HTMLVideoElement>(null);
  const miniVideoRef = useRef<HTMLVideoElement>(null);
  const [isMiniPlayerOpen, setIsMiniPlayerOpen] = useState<boolean>(false);
  const [lessonPipTrigger, setLessonPipTrigger] = useState<number>(0);
  const lessonPipActionRef = useRef<(() => void) | null>(null);
  const [showIntroModal, setShowIntroModal] = useState<boolean>(false);
  const [fileForOpenChoice, setFileForOpenChoice] = useState<ContentItem | null>(null);
  const [viewingFile, setViewingFile] = useState<ContentItem | null>(null);
  const isShowingIntroOnLeft = route.kind === 'course' ? route.isIntro : false;
  const setIsShowingIntroOnLeft = useCallback(
    (show: boolean) => {
      if (show) {
        navigateTo(getCourseRoutePath(resolvedCourseId, 'videos', true));
      } else if (route.kind === 'course' && route.isIntro) {
        navigateBack(getCourseRoutePath(resolvedCourseId, 'videos', false));
      }
    },
    [resolvedCourseId, route]
  );

  // Stop video playback whenever student navigates between sections, resources, files, or exams
  const pauseAllVideos = useCallback(() => {
    try {
      if (mainVideoRef.current) {
        mainVideoRef.current.pause();
      }
      if (introVideoRef.current) {
        introVideoRef.current.pause();
      }
      if (miniVideoRef.current) {
        miniVideoRef.current.pause();
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('raad-pause-all-videos'));
      }
    } catch (e) {
      console.warn('Error pausing videos:', e);
    }
  }, []);

  const handleToggleMiniPlayer = useCallback(() => {
    setIsMiniPlayerOpen((prev) => {
      const next = !prev;
      setTimeout(() => {
        if (next && mainVideoRef.current && miniVideoRef.current) {
          try {
            miniVideoRef.current.currentTime = mainVideoRef.current.currentTime;
            if (!mainVideoRef.current.paused) {
              miniVideoRef.current.play().catch(() => {});
            }
          } catch (e) {}
        } else if (!next && miniVideoRef.current && mainVideoRef.current) {
          try {
            mainVideoRef.current.currentTime = miniVideoRef.current.currentTime;
          } catch (e) {}
        }
      }, 50);
      return next;
    });
  }, []);

  // Explicitly pause video only when student switches sections or starts an exam
  useEffect(() => {
    if (activeExam || examToStart) {
      pauseAllVideos();
    }
  }, [activeExam, examToStart]);

  // Preserve original exam & full-screen selector shapes & colors even during outer all-black theme
  useEffect(() => {
    document.documentElement.classList.toggle('in-exam', Boolean(activeExam || examToStart));
    return () => {
      document.documentElement.classList.remove('in-exam');
    };
  }, [activeExam, examToStart]);


  const persistStudySelection = useCallback(
    (patch: { sectionId?: string; resourceId?: string; videoId?: string }) => {
      const saved = saveCourseStudyBookmark({
        userId: currentUser.id,
        courseId: resolvedCourseId,
        sectionId: patch.sectionId ?? selectedSectionId,
        resourceId: patch.resourceId ?? selectedResourceId,
        videoId: patch.videoId ?? activeVideo?.id,
      });
      if (!saved) return;
      savedBookmarkRef.current = saved;
      if (onSaveStudyBookmark) {
        if (bookmarkSyncTimerRef.current) {
          window.clearTimeout(bookmarkSyncTimerRef.current);
        }
        bookmarkSyncTimerRef.current = window.setTimeout(() => {
          bookmarkSyncTimerRef.current = null;
          onSaveStudyBookmark(resolvedCourseId, saved);
        }, 700);
      }
    },
    [currentUser.id, resolvedCourseId, selectedSectionId, selectedResourceId, activeVideo?.id, onSaveStudyBookmark]
  );

  useEffect(() => {
    return () => {
      if (bookmarkSyncTimerRef.current) {
        window.clearTimeout(bookmarkSyncTimerRef.current);
      }
    };
  }, []);

  // Re-hydrate study bookmark when userId/courseId or remote bookmarks load
  useEffect(() => {
    const remoteBm = loadCourseStudyBookmark({
      userId: currentUser.id,
      courseId: resolvedCourseId,
      remoteBookmarks: currentUser.lastStudyBookmarks,
    });
    if (!remoteBm) return;
    savedBookmarkRef.current = remoteBm;
    if (!manualVideoChosenRef.current) {
      if (remoteBm.sectionId) {
        setSelectedSectionId(remoteBm.sectionId);
      }
      if (remoteBm.resourceId) {
        setSelectedResourceId(remoteBm.resourceId);
      }
      if (remoteBm.videoId) {
        const matchedVid = contentItems.find((i) => i.id === remoteBm.videoId && i.type === 'video');
        if (matchedVid) {
          setActiveVideo({
            ...matchedVid,
            url: resolveVideoUrl(matchedVid),
            ...(matchedVid.backupUrl ? { backupUrl: resolveVideoUrl(matchedVid.backupUrl) } : {}),
          });
        }
      }
    }
  }, [currentUser.id, resolvedCourseId, currentUser.lastStudyBookmarks]);

  // Cache selected IDs whenever they change
  useEffect(() => {
    if (selectedSectionId) {
      try {
        localStorage.setItem('raad_cached_selected_section_id', selectedSectionId);
      } catch (e) {}
    }
  }, [selectedSectionId]);

  useEffect(() => {
    if (selectedResourceId) {
      try {
        localStorage.setItem('raad_cached_selected_resource_id', selectedResourceId);
      } catch (e) {}
    }
  }, [selectedResourceId]);

  // Secret 20 clicks tracker on footer center sentence strictly on the word "محفوظة"
  const [secretClickCount, setSecretClickCount] = useState(0);
  const [lastClickTime, setLastClickTime] = useState(0);

  // Optimistic watched video states & IDs for instantaneous (0ms) feedback and explicit true/false persistence
  const [optimisticWatchedStates, setOptimisticWatchedStates] = useState<Record<string, boolean>>(() => {
    return mergeWatchedVideoStatesAndIds({
      primaryIds: currentUser.watchedVideoIds,
      primaryStates: currentUser.watchedVideoStates,
      preferPrimary: true,
    }).watchedVideoStates;
  });

  const [optimisticWatchedVideoIds, setOptimisticWatchedVideoIds] = useState<string[]>(() => {
    return mergeWatchedVideoStatesAndIds({
      primaryIds: currentUser.watchedVideoIds,
      primaryStates: currentUser.watchedVideoStates,
      preferPrimary: true,
    }).watchedVideoIds;
  });

  useEffect(() => {
    const synced = mergeWatchedVideoStatesAndIds({
      primaryIds: currentUser.watchedVideoIds,
      primaryStates: currentUser.watchedVideoStates,
      preferPrimary: true,
    });
    setOptimisticWatchedStates(synced.watchedVideoStates);
    setOptimisticWatchedVideoIds(synced.watchedVideoIds);
  }, [currentUser.watchedVideoIds, currentUser.watchedVideoStates]);

  // Keep preloaded course data synchronized when passed from App.tsx
  useEffect(() => {
    if (preloadedSections) {
      setSections(preloadedSections);
    }
  }, [preloadedSections]);

  useEffect(() => {
    if (preloadedResources) {
      setResources(preloadedResources);
    }
  }, [preloadedResources]);

  useEffect(() => {
    if (preloadedContentItems) {
      setContentItems(preloadedContentItems);
      setActiveVideo((prev) => {
        if (!prev) return prev;
        const fresh = preloadedContentItems.find((item) => item.id === prev.id);
        return fresh || null;
      });
    }
  }, [preloadedContentItems]);

  // Subscribe to cached local folders store & live catalog event/storage updates (0 onSnapshot listeners)
  useEffect(() => {
    let cancelled = false;

    if (!preloadedSections || !preloadedResources || !preloadedContentItems) {
      void syncCatalogFromFirestore({
        remoteVersion: systemSettings.catalogUpdatedAt,
        includeContent: true,
      })
        .then((snap) => {
          if (cancelled) return;
          if (!preloadedSections) setSections(snap.sections);
          if (!preloadedResources) setResources(snap.resources);
          if (!preloadedContentItems) setContentItems(snap.contentItems);
        })
        .catch(() => {});
    }

    const unsubLocalCatalog = subscribeCatalogUpdated((snap) => {
      if (cancelled) return;
      setSections(snap.sections);
      setResources(snap.resources);
      setContentItems(snap.contentItems);
    });

    const handleStorageCatalog = (ev: StorageEvent) => {
      if (cancelled || ev.key !== UNIFIED_CATALOG_KEY) return;
      const snap = getCachedCatalogSnapshot();
      setSections(snap.sections);
      setResources(snap.resources);
      setContentItems(snap.contentItems);
    };
    window.addEventListener('storage', handleStorageCatalog);

    const syncFoldersFromStore = () => {
      setFolders(getStudentFoldersSnapshot(currentUser.id).folders);
    };
    syncFoldersFromStore();
    const unsubFolders = subscribeStudentFolders(currentUser.id, syncFoldersFromStore);
    void ensureStudentFoldersLoaded(currentUser.id).catch(() => {});

    return () => {
      cancelled = true;
      unsubLocalCatalog();
      window.removeEventListener('storage', handleStorageCatalog);
      unsubFolders();
    };
  }, [currentUser.id, !preloadedSections, !preloadedResources, !preloadedContentItems, systemSettings.catalogUpdatedAt]);

  // Ensure selectedSectionId always points to a valid section for the active course
  useEffect(() => {
    const list = activeCourse
      ? sections
          .filter((s) => {
            if (s.courseId) return s.courseId === activeCourse.id;
            return activeCourse.id === 'course_default_1';
          })
          .sort((a, b) => (a.order || 0) - (b.order || 0))
      : sections;

    if (list.length > 0) {
      if (!selectedSectionId || !list.some((s) => s.id === selectedSectionId)) {
        setSelectedSectionId(list[0].id);
      }
    } else {
      setSelectedSectionId('');
    }
  }, [sections, activeCourse, selectedSectionId]);

  // When selectedSectionId or resources change, ensure valid resource is selected
  useEffect(() => {
    if (!selectedSectionId) return;
    const resList = resources
      .filter((r) => r.sectionId === selectedSectionId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (resList.length > 0) {
      if (!resList.some((r) => r.id === selectedResourceId)) {
        setSelectedResourceId(resList[0].id);
      }
    } else {
      setSelectedResourceId('');
    }
  }, [selectedSectionId, resources, selectedResourceId]);

  // Calculate subscription status: VIP, Unlimited, Paused Counter, Unspecified (no days counter until admin sets days), or Active Days
  const isVipActive = Boolean(currentUser.isVip);
  const isCounterPaused = Boolean(currentUser.isCounterPaused);

  let daysLeft = 0;
  let totalDays = currentUser.daysAllowed || 0;
  let elapsedDays = 0;
  let progressPercentage = 0;
  let isSubscriptionExpired = false;
  let formattedEndDate = '';

  if (isCounterPaused) {
    daysLeft = Math.max(0, currentUser.pausedRemainingDays ?? 0);
    elapsedDays = totalDays > 0 ? Math.max(0, totalDays - daysLeft) : 0;
    progressPercentage = totalDays > 0 ? Math.min(100, Math.round((elapsedDays / totalDays) * 100)) : 0;
    isSubscriptionExpired = false;
  } else if (!isVipActive && !currentUser.isUnlimited && currentUser.subscriptionEndDate) {
    const endMs = new Date(currentUser.subscriptionEndDate).getTime();
    const nowMs = Date.now();
    const diff = endMs - nowMs;
    daysLeft = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
    if (diff <= 0 && totalDays > 0) {
      isSubscriptionExpired = true;
    }
    elapsedDays = Math.max(0, totalDays - daysLeft);
    progressPercentage = totalDays > 0 ? Math.min(100, Math.round((elapsedDays / totalDays) * 100)) : 0;

    try {
      const endDateObj = new Date(currentUser.subscriptionEndDate);
      formattedEndDate = endDateObj.toLocaleDateString('ar-SA', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch (e) {
      formattedEndDate = new Date(currentUser.subscriptionEndDate).toLocaleDateString('ar-SA');
    }
  }

  // Handle secret 20 clicks strictly on the word "محفوظة"
  const handleSecretWordClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastClickTime < 4000) {
      const nextCount = secretClickCount + 1;
      setSecretClickCount(nextCount);
      if (nextCount >= 20) {
        setSecretClickCount(0);
        onSecretTriggerAdmin();
      }
    } else {
      setSecretClickCount(1);
    }
    setLastClickTime(now);
  };

  // Play Video
  const handleSelectVideo = (vid: ContentItem) => {
    pauseAllVideos();
    manualVideoChosenRef.current = true;
    setIsShowingIntroOnLeft(false);
    setLeftStageAttachment(null);
    setIsVideoAttachmentsExpanded(true);
    setActiveVideo({
      ...vid,
      url: resolveVideoUrl(vid),
      ...(vid.backupUrl ? { backupUrl: resolveVideoUrl(vid.backupUrl) } : {}),
    });
    persistStudySelection({
      sectionId: selectedSectionId,
      resourceId: vid.resourceId || selectedResourceId,
      videoId: vid.id,
    });
  };

  const checkedEmptyExamIdsRef = React.useRef<Set<string>>(new Set());
  const checkedImageRepairExamIdsRef = React.useRef<Set<string>>(new Set());

  const persistWatchedStateImmediate = async (videoId: string, nextWatched: boolean) => {
    const cleanVid = String(videoId || '').trim();
    if (!cleanVid) return;
    const nowIso = new Date().toISOString();

    const nextStates: Record<string, boolean> = {
      ...(currentUser.watchedVideoStates || {}),
      ...optimisticWatchedStates,
      [cleanVid]: nextWatched,
    };

    const { watchedVideoStates: canonicalStates, watchedVideoIds: canonicalIds } =
      mergeWatchedVideoStatesAndIds({
        primaryIds: optimisticWatchedVideoIds,
        primaryStates: nextStates,
        preferPrimary: true,
      });

    // 1. Instant local optimistic update
    setOptimisticWatchedStates(canonicalStates);
    setOptimisticWatchedVideoIds(canonicalIds);

    const updatedUser: StudentUser = {
      ...currentUser,
      watchedVideoIds: canonicalIds,
      watchedVideoStates: canonicalStates,
      updatedAt: nowIso,
    };

    // 2. Persist immediately in local session, persistent account backup, IDB, and App state
    saveStudentSessionDurable(updatedUser);
    if (updatedUser.telegramId) {
      saveCachedTelegramUser(updatedUser);
    }
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('raad-students-updated', {
            detail: { student: updatedUser },
          })
        );
      } catch {}
    }

    // 3. Persist immediately with 1 single Firestore write (fallback to offline queue if quota/offline)
    if (!currentUser.id || currentUser.id.startsWith('tg_')) {
      if (updatedUser.telegramId) {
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
      return;
    }

    queuePendingUserPatch({
      userId: currentUser.id,
      fields: { updatedAt: nowIso },
      watchedStates: { [cleanVid]: nextWatched },
      ...(nextWatched ? { watchedAdd: [cleanVid] } : { watchedRemove: [cleanVid] }),
    });

    if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return;
    }

    const res = await runResilientFirestoreWrite(
      () =>
        setDoc(
          doc(db, 'users', currentUser.id),
          {
            watchedVideoStates: { [cleanVid]: nextWatched },
            watchedVideoIds: nextWatched ? arrayUnion(cleanVid) : arrayRemove(cleanVid),
            updatedAt: nowIso,
          },
          { merge: true }
        ),
      OperationType.UPDATE,
      `users/${currentUser.id}`,
      1800
    );
    if (res.synced) {
      clearPendingUserWatchedPatch(currentUser.id);
    }
  };

  // Toggle watch confirmation manually with optimistic 0ms latency + explicit true/false persistence
  const handleToggleWatchVideo = async (videoId: string) => {
    const explicitState = optimisticWatchedStates[videoId];
    const isCurrentlyWatched =
      explicitState === false
        ? false
        : explicitState === true
        ? true
        : optimisticWatchedVideoIds.includes(videoId);
    await persistWatchedStateImmediate(videoId, !isCurrentlyWatched);
  };

  // Automatically activate when video finishes to the end
  const handleVideoEnded = async (videoId: string) => {
    const explicitState = optimisticWatchedStates[videoId];
    const isCurrentlyWatched =
      explicitState === false
        ? false
        : explicitState === true
        ? true
        : optimisticWatchedVideoIds.includes(videoId);
    if (isCurrentlyWatched) return;
    await persistWatchedStateImmediate(videoId, true);
  };

  const [isStartingExam, setIsStartingExam] = useState<boolean>(false);

  // Start Exam directly with explicit parameters (shared by ExamStartOverlay and Left-Stage embedded exam panel)
  const confirmStartExamDirect = async (
    targetExam: ContentItem,
    isTimed: boolean,
    systemMode: ExamSystemType,
    examIsDark: boolean,
    resultMode: 'immediate' | 'my_results'
  ) => {
    setIsStartingExam(true);
    pauseAllVideos();

    if (targetExam.isExternal && targetExam.url) {
      window.open(targetExam.url, '_blank');
      setExamToStart(null);
      setExamStartStep(1);
      setIsStartingExam(false);
      return;
    }

    const countDurableImages = (qs: ExamQuestion[]) =>
      qs.reduce((acc, q) => {
        const u = extractQuestionImageUrl(q);
        return u && !isLocalOnlyExamImagePackUrl(u) && !isEphemeralDiskImageUrl(u) ? acc + 1 : acc;
      }, 0);

    const stateExam = contentItems.find((i) => i.id === targetExam.id);
    const stateQs = Array.isArray(stateExam?.questions) ? normalizeExamQuestionsList(stateExam.questions) : [];
    const targetQs = Array.isArray(targetExam.questions) ? normalizeExamQuestionsList(targetExam.questions) : [];
    const needCacheLookup =
      stateQs.length === 0 || countDurableImages(stateQs) === 0;
    const localExam = needCacheLookup
      ? loadCachedContentItems().find((i) => i.id === targetExam.id)
      : undefined;

    const candidates: ExamQuestion[][] = [
      stateQs,
      Array.isArray(localExam?.questions) ? normalizeExamQuestionsList(localExam.questions) : [],
      targetQs,
    ].filter((arr) => arr.length > 0);

    let finalQuestions: ExamQuestion[] = [];
    if (candidates.length > 0) {
      candidates.sort((a, b) => countDurableImages(b) - countDurableImages(a));
      finalQuestions = candidates[0];
    }

    // 2. If questions array is still empty in local state, try IndexedDB cache first (0 reads)
    if (finalQuestions.length === 0) {
      try {
        const cachedSnap = await getDocFromCache(doc(db, 'content_items', targetExam.id));
        if (cachedSnap.exists()) {
          const cachedData = cachedSnap.data();
          if (Array.isArray(cachedData.questions) && cachedData.questions.length > 0) {
            finalQuestions = normalizeExamQuestionsList(cachedData.questions);
          }
        }
      } catch {}
    }

    // 2a. Pre-warm referenced exam_image_packs quickly from local cache/IDB without falsely triggering server reads
    let packsHealthy = true;
    if (finalQuestions.length > 0) {
      packsHealthy = await Promise.race([
        prewarmExamImagePacks(finalQuestions),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 950)),
      ]);
    }

    // 2b. Check if any question expects an attached image, uses local/ephemeral URL, or failed pack resolution
    const hasMissingOrBrokenImage =
      finalQuestions.length > 0 &&
      (!packsHealthy || finalQuestions.some((q) => doesQuestionNeedImageCheck(q)));

    if (
      (finalQuestions.length === 0 || hasMissingOrBrokenImage) &&
      !checkedEmptyExamIdsRef.current.has(targetExam.id) &&
      (!hasMissingOrBrokenImage || !checkedImageRepairExamIdsRef.current.has(targetExam.id)) &&
      !isQuotaExceededActive()
    ) {
      try {
        const itemRef = doc(db, 'content_items', targetExam.id);
        const fetchPromise = (hasMissingOrBrokenImage ? getDocFromServer(itemRef) : getDoc(itemRef)).catch(() =>
          getDoc(itemRef)
        );
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
        const snap = (await Promise.race([fetchPromise, timeoutPromise])) as any;
        if (snap && snap.exists && snap.exists()) {
          if (hasMissingOrBrokenImage) {
            checkedImageRepairExamIdsRef.current.add(targetExam.id);
          }
          const data = snap.data();
          if (Array.isArray(data.questions) && data.questions.length > 0) {
            const normalizedServerQs = normalizeExamQuestionsList(data.questions);
            finalQuestions = normalizedServerQs;
            await Promise.race([
              prewarmExamImagePacks(normalizedServerQs),
              new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1500)),
            ]);
            setContentItems((prev) => {
              const updated = prev.map((it) =>
                it.id === targetExam.id ? { ...it, questions: normalizedServerQs } : it
              );
              saveCatalogToCache({ contentItems: updated }, { emit: false, markSynced: false });
              return updated;
            });
          } else {
            checkedEmptyExamIdsRef.current.add(targetExam.id);
          }
        } else if (snap) {
          checkedEmptyExamIdsRef.current.add(targetExam.id);
        }
      } catch (err) {
        console.warn('Fast questions fetch finished or timed out:', err);
      }
    }

    // 3. Practice fallback if exam still has 0 questions
    if (finalQuestions.length === 0) {
      finalQuestions = [
        {
          id: `q_sample_1`,
          questionText: `سؤال تدريبي: ما ناتج قسمة 120 على 4؟`,
          imageUrl: '',
          options: ['30', '25', '40', '35'],
          correctOptionIndex: 0,
          explanation: '120 ÷ 4 = 30.',
        },
        {
          id: `q_sample_2`,
          questionText: 'سماء : نجوم (تناظر لفظي)',
          imageUrl: '',
          options: ['حديقة : أشجار', 'بحر : سمك', 'غابة : حيوانات', 'مدينة : سيارات'],
          correctOptionIndex: 0,
          explanation: 'العلاقة: مكانية وتكوينية (السماء تزينها النجوم والحديقة تزينها الأشجار).',
        },
        {
          id: `q_sample_3`,
          questionText: 'إذا كان س + ص = 10 و س - ص = 4 ، فما قيمة س؟',
          imageUrl: '',
          options: ['7', '6', '8', '5'],
          correctOptionIndex: 0,
          explanation: 'بجمع المعادلتين: 2س = 14 => س = 7.',
        },
      ];
    }

    const nextExamPayload: ActiveExamPayload = {
      id: targetExam.id,
      title: targetExam.title,
      questions: finalQuestions,
      isTimed,
      examSystem: systemMode,
      examIsDarkMode: examIsDark,
      resultDisplayMode: resultMode,
      durationMinutes: targetExam.durationMinutes || 15,
      targetPercentage: targetExam.targetPercentage || 90,
    };
    setActiveExam(nextExamPayload);
    setExamToStart(null);
    setExamStartStep(1);
    setIsStartingExam(false);
    navigateTo(`/exam/${encodeURIComponent(nextExamPayload.id)}`, {
      replace: route.kind === 'exam',
    });
  };

  // Start Exam from ExamStartOverlay
  const confirmStartExam = async (isTimed: boolean, systemMode: ExamSystemType = selectedExamSystem) => {
    if (!examToStart) return;
    const examDark = (examSystemThemes[systemMode] || 'dark') === 'dark';
    await confirmStartExamDirect(
      examToStart,
      isTimed,
      systemMode,
      examDark,
      selectedResultDisplayMode
    );
  };

  // Start folder exam from FoldersModal
  const handleStartFolderExam = (folderTitle: string, questions: ExamQuestion[], isTimed: boolean, folderId?: string) => {
    const normalizedFolderQs = normalizeExamQuestionsList(questions);
    if (normalizedFolderQs.length > 0) {
      void prewarmExamImagePacks(normalizedFolderQs);
    }
    const resolvedTheme = resolveExamTheme('nimr', isDarkMode, currentUser.id, currentUser.preferredExamSystemThemes);
    const nextExamPayload: ActiveExamPayload = {
      id: `folder_${Date.now()}`,
      title: `اختبار ${folderTitle}`,
      questions: normalizedFolderQs,
      isTimed,
      examIsDarkMode: resolvedTheme.mode === 'dark',
      durationMinutes: Math.max(5, normalizedFolderQs.length * 2),
      targetPercentage: 90,
      isFolderExam: true,
      folderId: folderId,
      folderTitle: folderTitle,
    };
    setExamToStart(null);
    setActiveExam(nextExamPayload);
    navigateTo(`/exam/${encodeURIComponent(nextExamPayload.id)}`);
  };

  // Restore examToStart when directly visiting /exam/:examId
  useEffect(() => {
    if (route.kind !== 'exam' || !route.examId) return;
    if (activeExam && activeExam.id === route.examId) return;
    if (examToStart && examToStart.id === route.examId) return;
    const matched = contentItems.find((i) => i.id === route.examId && i.type === 'exam');
    if (matched) {
      const defaultSystem: ExamSystemType = 'nimr';
      setActiveExam(null);
      setExamToStart(matched);
      setExamStartStep(1);
      setSelectedExamSystem(defaultSystem);
      setSelectedResultDisplayMode('immediate');
    }
  }, [route, contentItems, activeExam, examToStart, setActiveExam, setExamToStart]);

  const effectiveTheme = useMemo(() => {
    return getEffectiveCourseTheme(currentThemeColor, systemSettings.activeTheme, customThemeHex);
  }, [currentThemeColor, systemSettings.activeTheme, customThemeHex]);

  const activeTheme = effectiveTheme;

  const linkedExamTheme = useMemo(
    () => getLinkedExamCardTheme(currentThemeColor, isDarkMode, customThemeHex),
    [currentThemeColor, isDarkMode, customThemeHex]
  );
  const linkedFileTheme = useMemo(
    () => getLinkedFileCardTheme(currentThemeColor, isDarkMode, customThemeHex),
    [currentThemeColor, isDarkMode, customThemeHex]
  );

  // Performance Optimization: Memoize filtered and sorted lists strictly for active course
  const courseSections = useMemo(() => {
    if (!activeCourse) return sections;
    return sections
      .filter((s) => {
        if (s.courseId) return s.courseId === activeCourse.id;
        return activeCourse.id === 'course_default_1';
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [sections, activeCourse]);

  // Scoped resources belonging strictly to the active course's sections
  const courseSectionIds = useMemo(() => new Set(courseSections.map((s) => s.id)), [courseSections]);

  const courseResources = useMemo(() => {
    return resources
      .filter((r) => courseSectionIds.has(r.sectionId))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [resources, courseSectionIds]);

  const courseResourceIds = useMemo(() => new Set(courseResources.map((r) => r.id)), [courseResources]);

  // Scoped content items (exams, videos, files) belonging strictly to the active course's resources
  const courseContentItems = useMemo(() => {
    return contentItems.filter((i) => courseResourceIds.has(i.resourceId));
  }, [contentItems, courseResourceIds]);

  // All accessible sections/resources/contentItems across the student's active + enrolled courses (used for Raad Quizzes)
  const enrolledCourseSet = useMemo(() => {
    const ids = new Set<string>(currentUser.enrolledCourseIds || []);
    if (activeCourse?.id) ids.add(activeCourse.id);
    else ids.add('course_default_1');
    return ids;
  }, [currentUser.enrolledCourseIds, activeCourse?.id]);

  const accessiblePlatformSections = useMemo(() => {
    return sections
      .filter((s) => {
        const cid = s.courseId || 'course_default_1';
        return enrolledCourseSet.has(cid);
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [sections, enrolledCourseSet]);

  const accessiblePlatformSectionIds = useMemo(
    () => new Set(accessiblePlatformSections.map((s) => s.id)),
    [accessiblePlatformSections]
  );

  const accessiblePlatformResources = useMemo(() => {
    return resources
      .filter((r) => accessiblePlatformSectionIds.has(r.sectionId))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [resources, accessiblePlatformSectionIds]);

  const accessiblePlatformResourceIds = useMemo(
    () => new Set(accessiblePlatformResources.map((r) => r.id)),
    [accessiblePlatformResources]
  );

  const accessiblePlatformContentItems = useMemo(() => {
    return contentItems.filter((i) => accessiblePlatformResourceIds.has(i.resourceId));
  }, [contentItems, accessiblePlatformResourceIds]);

  // Scoped folders belonging strictly to the active course (or default course for legacy folders)
  const activeCourseId = activeCourse?.id || 'course_default_1';
  const courseFolders = useMemo(() => {
    return folders.filter((f) => {
      if (f.courseId) return f.courseId === activeCourseId;
      return activeCourseId === 'course_default_1';
    });
  }, [folders, activeCourseId]);

  // Per-course intro lesson with graceful fallback and unified video URL resolution
  const effectiveIntroLesson = useMemo(() => {
    const rawIntro = activeCourse?.introLesson || systemSettings.introLesson || {
      isActive: true,
      title: 'الحصة التعريفية لشرح المنصة وطريقة الاستفادة منها',
      videoUrl: '',
      description: 'شاهد هذا الفيديو للتعرف على طريقة التدرب واستخدام السبورة الذكية ومجلدات الأخطاء لتحقيق نسبة 100% بإذن الله',
    };
    return {
      ...rawIntro,
      videoUrl: resolveVideoUrl(rawIntro),
      ...(rawIntro.backupUrl ? { backupUrl: resolveVideoUrl(rawIntro.backupUrl) } : {}),
    };
  }, [activeCourse?.introLesson, systemSettings.introLesson]);

  // Per-course features with graceful fallback
  const effectiveFeatures = useMemo(() => {
    return activeCourse?.features || systemSettings.features || {
      telegramMainGroupUrl: 'https://t.me/raad_qiyas_main',
      telegramDiscussionGroupUrl: 'https://t.me/raad_qiyas_discussion',
      isDiagnosticEnabled: true,
      isFriendsChallengeEnabled: true,
    };
  }, [activeCourse?.features, systemSettings.features]);

  const effectiveSectionId = useMemo(() => {
    if (courseSections.length === 0) return '';
    if (selectedSectionId && courseSections.some((s) => s.id === selectedSectionId)) {
      return selectedSectionId;
    }
    return courseSections[0].id;
  }, [courseSections, selectedSectionId]);

  const currentSectionResources = useMemo(
    () =>
      effectiveSectionId
        ? resources
            .filter((r) => r.sectionId === effectiveSectionId)
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        : [],
    [resources, effectiveSectionId]
  );

  const effectiveResourceId = useMemo(() => {
    if (currentSectionResources.length === 0) return '';
    if (selectedResourceId && currentSectionResources.some((r) => r.id === selectedResourceId)) {
      return selectedResourceId;
    }
    return currentSectionResources[0].id;
  }, [currentSectionResources, selectedResourceId]);

  // Keep activeVideo strictly synced to the unlocked effectiveResourceId while preserving saved bookmark
  useEffect(() => {
    if (!effectiveResourceId) {
      setActiveVideo(null);
      return;
    }
    const vids = contentItems.filter((i) => i.resourceId === effectiveResourceId && i.type === 'video');
    if (vids.length > 0) {
      if (!activeVideo || !vids.some((v) => v.id === activeVideo.id)) {
        const bmVideoId = savedBookmarkRef.current?.videoId;
        const matchedBookmark = bmVideoId ? vids.find((v) => v.id === bmVideoId) : undefined;
        setActiveVideo(matchedBookmark || vids[0]);
      }
    } else {
      setActiveVideo(null);
    }
  }, [effectiveResourceId, contentItems, activeVideo]);

  const currentResourceItems = useMemo(
    () =>
      effectiveResourceId
        ? contentItems
            .filter((i) => i.resourceId === effectiveResourceId)
            .sort((a, b) => {
              const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
              const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
              if (tA !== tB) return tA - tB;
              return (a.id || '').localeCompare(b.id || '');
            })
        : [],
    [contentItems, effectiveResourceId]
  );

  const resourceVideos = useMemo(
    () => currentResourceItems.filter((i) => i.type === 'video'),
    [currentResourceItems]
  );

  const resourceExams = useMemo(
    () => currentResourceItems.filter((i) => i.type === 'exam'),
    [currentResourceItems]
  );

  const resourceFiles = useMemo(
    () => currentResourceItems.filter((i) => i.type === 'file'),
    [currentResourceItems]
  );

  const optimisticWatchedVideoSet = useMemo(
    () => new Set(optimisticWatchedVideoIds),
    [optimisticWatchedVideoIds]
  );

  const watchedResourceVideosCount = useMemo(
    () => resourceVideos.filter((v) => optimisticWatchedVideoSet.has(v.id)).length,
    [resourceVideos, optimisticWatchedVideoSet]
  );

  const normalizedSearchTerm = curriculumSearchQuery.trim().toLowerCase();

  const filteredResourceVideos = useMemo(
    () =>
      normalizedSearchTerm
        ? resourceVideos.filter((v) => (v.title || '').toLowerCase().includes(normalizedSearchTerm))
        : resourceVideos,
    [resourceVideos, normalizedSearchTerm]
  );

  const filteredResourceExams = useMemo(
    () =>
      normalizedSearchTerm
        ? resourceExams.filter((ex) => (ex.title || '').toLowerCase().includes(normalizedSearchTerm))
        : resourceExams,
    [resourceExams, normalizedSearchTerm]
  );

  const filteredResourceFiles = useMemo(
    () =>
      normalizedSearchTerm
        ? resourceFiles.filter((fl) => (fl.title || fl.fileName || '').toLowerCase().includes(normalizedSearchTerm))
        : resourceFiles,
    [resourceFiles, normalizedSearchTerm]
  );

  useEffect(() => {
    setCurriculumSearchQuery('');
  }, [activeTab, effectiveResourceId]);

  const handleSelectSection = useCallback(
    (sectionId: string) => {
      pauseAllVideos();
      manualVideoChosenRef.current = true;
      setLeftStageAttachment(null);
      setSelectedSectionId(sectionId);
      const secResources = resources
        .filter((r) => r.sectionId === sectionId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const firstResId = secResources[0]?.id || '';
      const firstVidId = firstResId
        ? contentItems.find((i) => i.resourceId === firstResId && i.type === 'video')?.id || ''
        : '';
      persistStudySelection({ sectionId, resourceId: firstResId, videoId: firstVidId });
    },
    [pauseAllVideos, resources, contentItems, persistStudySelection]
  );

  const handleSelectResource = useCallback(
    (resourceId: string) => {
      pauseAllVideos();
      manualVideoChosenRef.current = true;
      setLeftStageAttachment(null);
      setSelectedResourceId(resourceId);
      const firstVidId =
        contentItems.find((i) => i.resourceId === resourceId && i.type === 'video')?.id || '';
      persistStudySelection({
        sectionId: selectedSectionId,
        resourceId,
        videoId: firstVidId,
      });
    },
    [pauseAllVideos, contentItems, selectedSectionId, persistStudySelection]
  );

  const selectedSectionObj = useMemo(
    () => courseSections.find((s) => s.id === effectiveSectionId),
    [courseSections, effectiveSectionId]
  );

  const selectedResourceObj = useMemo(
    () => currentSectionResources.find((r) => r.id === effectiveResourceId),
    [currentSectionResources, effectiveResourceId]
  );

  const resourceStatsMap = useMemo(() => {
    const map = new Map<string, { videos: number; exams: number; files: number }>();
    for (const item of courseContentItems) {
      if (!item?.resourceId) continue;
      let entry = map.get(item.resourceId);
      if (!entry) {
        entry = { videos: 0, exams: 0, files: 0 };
        map.set(item.resourceId, entry);
      }
      if (item.type === 'video') entry.videos += 1;
      else if (item.type === 'exam') entry.exams += 1;
      else if (item.type === 'file') entry.files += 1;
    }
    return map;
  }, [courseContentItems]);

  const activeVideoItem = useMemo(() => {
    if (!activeVideo) return null;
    const raw = contentItems.find((i) => i.id === activeVideo.id) || activeVideo;
    return {
      ...raw,
      url: resolveVideoUrl(raw),
      ...(raw.backupUrl ? { backupUrl: resolveVideoUrl(raw.backupUrl) } : {}),
    };
  }, [activeVideo, contentItems]);

  const linkedExams = useMemo(() => {
    if (!activeVideoItem?.linkedExamIds || activeVideoItem.linkedExamIds.length === 0) return [];
    return contentItems
      .filter((it) => it.type === 'exam' && activeVideoItem.linkedExamIds?.includes(it.id))
      .sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tA !== tB) return tA - tB;
        return (a.id || '').localeCompare(b.id || '');
      });
  }, [contentItems, activeVideoItem?.linkedExamIds]);

  const linkedFiles = useMemo(() => {
    if (!activeVideoItem?.linkedFileIds || activeVideoItem.linkedFileIds.length === 0) return [];
    return contentItems
      .filter((it) => it.type === 'file' && activeVideoItem.linkedFileIds?.includes(it.id))
      .sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tA !== tB) return tA - tB;
        return (a.id || '').localeCompare(b.id || '');
      });
  }, [contentItems, activeVideoItem?.linkedFileIds]);

  // ================= 1. CHECK STRICT GLOBAL PLATFORM LOCK & INDIVIDUAL ACCESS =================
  const accessLock = getStudentAccessLockState(currentUser, systemSettings);
  if (accessLock) {
    return (
      <PlatformAccessLockScreen
        lockState={accessLock}
        currentUser={currentUser}
        systemSettings={systemSettings}
        isDarkMode={isDarkMode}
        onLogout={onLogout}
        onSecretTriggerAdmin={onSecretTriggerAdmin}
      />
    );
  }

  // ================= 3. ACTIVE INTERACTIVE EXAM MODE =================
  if (isMatchingActiveExam && activeExam) {
    const examDark = activeExam.examIsDarkMode ?? isDarkMode;
    return (
      <div
        data-exam-root="true"
        data-exam-dark={examDark ? 'true' : 'false'}
        className={`min-h-screen ${examDark ? 'bg-[#0b1120] text-white' : 'bg-white text-slate-900'}`}
      >
        <ErrorBoundary
          fallbackTitle="تنبيه أثناء تشغيل الاختبار"
          onReset={() => {
            setActiveExam(null);
            navigateBack(getCourseRoutePath(resolvedCourseId, 'exams'));
          }}
        >
          <ExamRunner
            examTitle={activeExam.title}
            examId={activeExam.id}
            questions={activeExam.questions}
            currentUser={currentUser}
            defaultFolders={courseFolders}
            courseId={activeCourse?.id || 'course_default_1'}
            courseTitle={activeCourse?.title}
            logoUrl={systemSettings.logoUrl}
            isTimedInitial={activeExam.isTimed}
            examSystem={activeExam.examSystem || 'nimr'}
            resultDisplayMode={activeExam.resultDisplayMode || 'immediate'}
            durationMinutes={activeExam.durationMinutes}
            targetPercentage={activeExam.targetPercentage}
            isDarkMode={examDark}
            onToggleDarkMode={() => {
              const nextDark = !(activeExam.examIsDarkMode ?? isDarkMode);
              setActiveExam({ ...activeExam, examIsDarkMode: nextDark });
            }}
            isFolderExam={activeExam.isFolderExam}
            folderId={activeExam.folderId}
            folderTitle={activeExam.folderTitle}
            onFinishExam={() => {}}
            onExit={() => {
              setActiveExam(null);
              navigateBack(getCourseRoutePath(resolvedCourseId, 'exams'));
            }}
            onOpenMyResults={() => {
              navigateTo('/results');
            }}
            onExamQuestionsRepaired={(repairedExamId, repairedQuestions) => {
              setContentItems((prev) => {
                const updated = prev.map((it) =>
                  it.id === repairedExamId ? { ...it, questions: repairedQuestions } : it
                );
                saveCatalogToCache({ contentItems: updated }, { emit: false, markSynced: false });
                return updated;
              });
              setActiveExamState((prev) =>
                prev && prev.id === repairedExamId
                  ? { ...prev, questions: repairedQuestions }
                  : prev
              );
            }}
          />
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div
      className={`relative isolate min-h-screen flex flex-col transition-all duration-300 bg-transparent ${
        currentThemeColor === 'black' || isDarkMode ? 'text-slate-100' : 'text-slate-900'
      }`}
    >
      <PortalBackgroundCanvas
        theme={backgroundTheme}
        customHex={customBackgroundHex}
        isDarkMode={isDarkMode}
        isBlackTheme={currentThemeColor === 'black'}
      />
      {/* ================= 1. SLIM 3-ZONE TOP APP BAR ================= */}
      <header
        data-bg-surface={bgSurface?.tone}
        className={`sticky top-0 z-30 px-3 sm:px-6 lg:px-8 h-14 sm:h-[60px] border-b backdrop-blur-xl flex items-center justify-between gap-3 transition ${
          bgSurface
            ? ''
            : currentThemeColor === 'black'
            ? 'bg-[#1a1d24]/92 border-white/10'
            : isDarkMode
            ? 'bg-[#080c14]/92 border-slate-800/80'
            : 'bg-white/92 border-slate-200'
        }`}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.barBg,
                borderBottomColor: bgSurface.barBorder,
                color: bgSurface.textPrimary,
              }
            : currentThemeColor && currentThemeColor !== 'default' && currentThemeColor !== 'black'
            ? {
                borderBottomColor: `${activeTheme?.primary || '#2563eb'}35`,
              }
            : {}
        }
      >
        {/* Zone 1: Clickable Brand + Course Identity */}
        <button
          type="button"
          onClick={() => {
            if (onBackToCourses) {
              onBackToCourses();
            } else {
              navigateTo('/courses');
            }
          }}
          title="عرض جميع الكورسات"
          className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer group"
        >
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="sm"
            primaryColor={activeTheme?.primary || '#2563eb'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-[15px] font-bold tracking-tight truncate group-hover:opacity-85 transition">
                {activeCourse?.title || 'منصة أقسام رعد'}
              </h1>
              {isVipActive && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                  <Crown className="w-3 h-3" />
                  <span>VIP</span>
                </span>
              )}
              {isCounterPaused && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-400 shrink-0">
                  <Pause className="w-3 h-3" />
                  <span>موقوف</span>
                </span>
              )}
            </div>
            <p className={`text-[10px] sm:text-[11px] truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {t.welcomeShort} {currentUser.name}
            </p>
          </div>
        </button>

        {/* Zone 3: Compact Utility Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <NotificationsBellButton
            notifications={systemSettings.notifications}
            studentId={currentUser?.id}
            telegramId={currentUser?.telegramId}
            studentEmail={currentUser?.email}
            activeCourseId={resolvedCourseId}
            enrolledCourseIds={currentUser?.enrolledCourseIds}
            initialReadIds={currentUser?.readNotificationIds}
            onMarkNotificationsRead={onMarkNotificationsRead}
            isDarkMode={isDarkMode}
            bgSurface={bgSurface}
          />

          <button
            onClick={toggleDarkMode}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.menuItemBg,
                    borderColor: bgSurface.menuBorder,
                  }
                : undefined
            }
            className={`p-2 rounded-xl border transition cursor-pointer ${
              bgSurface
                ? isDarkMode
                  ? 'text-amber-300'
                  : 'text-slate-800'
                : isDarkMode
                ? 'bg-[#101726] border-slate-800 text-amber-300 hover:border-slate-600'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <StudentProfileDropdown
            currentUser={currentUser}
            onLogout={onLogout}
            onNavigateToCourses={onBackToCourses}
            onEditDisplayName={onEditDisplayName}
            onEditAvatar={onEditAvatar}
            currentThemeColor={currentThemeColor}
            onSelectThemeColor={onSelectThemeColor || (() => {})}
            customThemeHex={customThemeHex}
            onSelectCustomThemeHex={onSelectCustomThemeHex}
            borderRadiusStyle={borderRadiusStyle}
            onSelectBorderRadiusStyle={onSelectBorderRadiusStyle}
            backgroundTheme={backgroundTheme}
            customBackgroundHex={customBackgroundHex}
            attachmentsPlacement={resolvedPlacement}
            onSelectAttachmentsPlacement={handleSelectPlacement}
            isDarkMode={isDarkMode}
          />
        </div>
      </header>

      {/* ================= 2. COMPACT UNIFIED COMMAND & EXAM COUNTDOWN DOCK ================= */}
      <div
        data-bg-surface={bgSurface?.tone}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.menuBg,
                borderColor: bgSurface.barBorder,
                color: bgSurface.textPrimary,
              }
            : undefined
        }
        className={`relative z-20 border-b px-3 sm:px-6 lg:px-8 py-2 ${
          bgSurface
            ? ''
            : isDarkMode
            ? 'bg-[#0b1120]/95 border-slate-800/80'
            : 'bg-slate-50/95 border-slate-200'
        }`}
      >
        <div className="max-w-[1700px] mx-auto space-y-2">
          {/* Unified One-Row Command Deck: المميزات | مجلداتي | إحصائياتي | تحديد موعد الاختبار (+ شهادتي) */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              currentUser.certificateIssued ? 'xl:grid-cols-5' : 'xl:grid-cols-4'
            } gap-2 items-stretch`}
          >
            {/* المميزات */}
            <button
              type="button"
              onClick={() => navigateTo('/features')}
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuItemBg,
                      borderColor: 'rgba(217, 119, 6, 0.38)',
                      color: bgSurface.textPrimary,
                    }
                  : {
                      borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.32)' : 'rgba(245, 158, 11, 0.42)',
                    }
              }
              className={`group flex items-center justify-between gap-2.5 px-3 py-2 min-h-[56px] rounded-xl border text-right transition cursor-pointer ${
                bgSurface
                  ? 'hover:opacity-95'
                  : isDarkMode
                  ? 'bg-[#101829] text-slate-100 hover:bg-[#141f36]'
                  : 'bg-white text-slate-900 hover:bg-amber-50/40'
              }`}
              title="المميزات الإضافية"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  data-preserve-colors="true"
                  style={{
                    background: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] font-black truncate">{t.featuresBtn}</div>
                  <div
                    className={`text-[10px] font-semibold truncate ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    كويزات رعد، تحدي الأصدقاء، والتشخيصي
                  </div>
                </div>
              </div>
              <ChevronLeft
                className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5 ${
                  isDarkMode ? 'text-amber-400/80' : 'text-amber-600'
                }`}
              />
            </button>

            {/* مجلداتي */}
            <button
              type="button"
              onClick={() => navigateTo('/folders')}
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuItemBg,
                      borderColor: 'rgba(16, 185, 129, 0.36)',
                      color: bgSurface.textPrimary,
                    }
                  : {
                      borderColor: isDarkMode ? 'rgba(16, 185, 129, 0.32)' : 'rgba(16, 185, 129, 0.42)',
                    }
              }
              className={`group flex items-center justify-between gap-2.5 px-3 py-2 min-h-[56px] rounded-xl border text-right transition cursor-pointer ${
                bgSurface
                  ? 'hover:opacity-95'
                  : isDarkMode
                  ? 'bg-[#101829] text-slate-100 hover:bg-[#141f36]'
                  : 'bg-white text-slate-900 hover:bg-emerald-50/40'
              }`}
              title={t.foldersBtn}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  data-preserve-colors="true"
                  style={{
                    background: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                >
                  <Folder className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] font-black truncate">{t.foldersBtn}</div>
                  <div
                    className={`text-[10px] font-semibold truncate ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    مجلد الأخطاء والمجلدات المخصصة
                  </div>
                </div>
              </div>
              <ChevronLeft
                className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5 ${
                  isDarkMode ? 'text-emerald-400/80' : 'text-emerald-600'
                }`}
              />
            </button>

            {/* إحصائياتي */}
            <button
              type="button"
              onClick={() => navigateTo('/stats')}
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuItemBg,
                      borderColor: 'rgba(59, 130, 246, 0.36)',
                      color: bgSurface.textPrimary,
                    }
                  : {
                      borderColor: isDarkMode ? 'rgba(59, 130, 246, 0.34)' : 'rgba(59, 130, 246, 0.42)',
                    }
              }
              className={`group flex items-center justify-between gap-2.5 px-3 py-2 min-h-[56px] rounded-xl border text-right transition cursor-pointer ${
                bgSurface
                  ? 'hover:opacity-95'
                  : isDarkMode
                  ? 'bg-[#101829] text-slate-100 hover:bg-[#141f36]'
                  : 'bg-white text-slate-900 hover:bg-blue-50/40'
              }`}
              title={t.statsBtn}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  data-preserve-colors="true"
                  style={{
                    background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                >
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] font-black truncate">{t.statsBtn}</div>
                  <div
                    className={`text-[10px] font-semibold truncate ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    معدل الأداء وسجل الاختبارات
                  </div>
                </div>
              </div>
              <ChevronLeft
                className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5 ${
                  isDarkMode ? 'text-blue-400/80' : 'text-blue-600'
                }`}
              />
            </button>

            {/* تحديد موعد الاختبار */}
            <ExamCountdownCard
              studentId={currentUser.id}
              telegramId={currentUser.telegramId}
              currentUser={currentUser}
              remoteExamDate={currentUser.examCountdownDate}
              remoteExamStartDate={currentUser.examCountdownStartDate}
              isDarkMode={isDarkMode}
            />

            {currentUser.certificateIssued && (
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem(CERTIFICATE_ORIGIN_KEY, 'course');
                  } catch {}
                  navigateTo('/certificate');
                }}
                style={
                  bgSurface
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: 'rgba(217, 119, 6, 0.42)',
                        color: bgSurface.textPrimary,
                      }
                    : {
                        borderColor: isDarkMode ? 'rgba(245, 158, 11, 0.4)' : 'rgba(245, 158, 11, 0.48)',
                      }
                }
                className={`group flex items-center justify-between gap-2.5 px-3 py-2 min-h-[56px] rounded-xl border text-right transition cursor-pointer ${
                  bgSurface
                    ? 'hover:opacity-95'
                    : isDarkMode
                    ? 'bg-[#101829] text-slate-100 hover:bg-[#141f36]'
                    : 'bg-white text-slate-900 hover:bg-amber-50/40'
                }`}
                title="عرض وطباعة شهادتي المعتمدة"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    data-preserve-colors="true"
                    style={{
                      background: 'linear-gradient(135deg, #b45309 0%, #eab308 100%)',
                    }}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                  >
                    <Award className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-black truncate">شهادتي</div>
                    <div
                      className={`text-[10px] font-semibold truncate ${
                        isDarkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      عرض وطباعة الشهادة
                    </div>
                  </div>
                </div>
                <ChevronLeft
                  className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:-translate-x-0.5 ${
                    isDarkMode ? 'text-amber-400/80' : 'text-amber-600'
                  }`}
                />
              </button>
            )}
          </div>

          {/* Inline Compact Subscription Meter (rendered ONLY when active — zero empty placeholder row) */}
          {(isVipActive || currentUser.isUnlimited || isCounterPaused || (totalDays > 0 && currentUser.subscriptionEndDate)) && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div
                style={
                  bgSurface
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-xl border text-[11px] font-bold ${
                  bgSurface
                    ? ''
                    : isVipActive
                    ? isDarkMode
                      ? 'bg-[#101829] border-amber-500/35 text-amber-200'
                      : 'bg-white border-amber-300 text-amber-900'
                    : isCounterPaused
                    ? isDarkMode
                      ? 'bg-[#101829] border-purple-500/35 text-purple-200'
                      : 'bg-white border-purple-300 text-purple-900'
                    : isDarkMode
                    ? 'bg-[#101829] border-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                {isVipActive ? (
                  <>
                    <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>عضوية VIP دائمة</span>
                  </>
                ) : currentUser.isUnlimited ? (
                  <>
                    <InfinityIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>اشتراك مفتوح دائم</span>
                  </>
                ) : isCounterPaused ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                    <span className="tabular-nums">موقوف مؤقتاً ({daysLeft} يوم)</span>
                  </>
                ) : (
                  <div className="flex items-center gap-2 tabular-nums flex-wrap">
                    <Calendar className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span>متبقي {daysLeft} يوم</span>
                    <div
                      data-progress-track="true"
                      className={`w-20 sm:w-24 h-1.5 rounded-full overflow-hidden ${
                        isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        data-progress-fill="true"
                        data-preserve-colors="true"
                        className={`h-full rounded-full ${
                          progressPercentage < 35
                            ? 'bg-blue-500'
                            : progressPercentage < 65
                            ? 'bg-indigo-500'
                            : progressPercentage < 85
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(8, progressPercentage))}%` }}
                      />
                    </div>
                    <span className={`text-[10px] hidden sm:inline ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      ({formattedEndDate})
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================= CUSTOM RED MESSAGE FOR THIS STUDENT ================= */}
      {currentUser.customRedMessage && currentUser.customRedMessage.trim() !== '' && currentUser.isRedMessageActive !== false && (
        <div className="relative z-10 w-full max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
          <div
            data-preserve-colors="true"
            className="p-4 rounded-2xl bg-gradient-to-r from-red-700 via-rose-600 to-red-700 text-white border border-red-400/60 flex items-start sm:items-center gap-3 shadow-lg"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-xs sm:text-sm block">تنبيه مخصص من إدارة المنصة</span>
              <p className="text-xs sm:text-sm text-red-50 mt-0.5 leading-relaxed">
                {currentUser.customRedMessage}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================= OFFICIAL CERTIFICATE ANNOUNCEMENT BANNER ================= */}
      {currentUser.certificateIssued && (
        <div className="relative z-10 w-full max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
          <div
            data-preserve-colors="true"
            className="p-4 rounded-2xl bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 text-white border border-yellow-300/60 flex flex-wrap items-center justify-between gap-3 shadow-lg"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/25 flex items-center justify-center text-amber-200 shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm">
                  تهانينا يا {currentUser.name} — تم إصدار شهادتك المعتمدة
                </h4>
                <p className="text-[11px] sm:text-xs text-amber-100 mt-0.5 tabular-nums">
                  رقم: {currentUser.certificateIssued.serialNumber} · دورة: {currentUser.certificateIssued.courseTitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem(CERTIFICATE_ORIGIN_KEY, 'course');
                } catch {}
                navigateTo('/certificate');
              }}
              className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-amber-300 font-bold text-xs border border-amber-400/50 transition flex items-center gap-2 cursor-pointer"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>عرض وطباعة شهادتي</span>
            </button>
          </div>
        </div>
      )}

      {/* Global Announcement Alert Banner */}
      {systemSettings.announcement?.isActive && (
        <div
          className={`relative z-10 px-4 py-3 border-b flex items-center justify-between gap-3 text-xs md:text-sm font-bold ${
            systemSettings.announcement.type === 'urgent'
              ? 'bg-rose-600/20 text-rose-300 border-rose-500/40'
              : systemSettings.announcement.type === 'warning'
              ? 'bg-amber-600/20 text-amber-300 border-amber-500/40'
              : 'bg-blue-600/20 text-blue-300 border-blue-500/40'
          }`}
        >
          <div className="flex items-center gap-2 max-w-5xl mx-auto w-full">
            <Bell className="w-4 h-4 shrink-0" />
            <span>
              <strong>{systemSettings.announcement.title}: </strong>
              {systemSettings.announcement.message}
            </span>
          </div>
        </div>
      )}

      {/* Prominent Live Stream Banner (respects targetCourseId & admin color: green | red; isolated above canvas) */}
      {systemSettings.liveStream?.isActive &&
        (!systemSettings.liveStream.targetCourseId ||
          systemSettings.liveStream.targetCourseId === 'all' ||
          systemSettings.liveStream.targetCourseId === resolvedCourseId) && (() => {
          const isGreenLive = systemSettings.liveStream.color === 'green';
          const rawUrl = (systemSettings.liveStream.streamUrl || '').trim();
          const safeHref = rawUrl
            ? /^https?:\/\//i.test(rawUrl)
              ? rawUrl
              : `https://${rawUrl}`
            : '#';
          return (
            <div className="relative z-20 px-4 sm:px-6 lg:px-10 pt-4 max-w-[1700px] mx-auto w-full">
              <div
                data-preserve-colors="true"
                style={{
                  background: isGreenLive
                    ? 'linear-gradient(135deg, #065f46 0%, #047857 52%, #064e3b 100%)'
                    : 'linear-gradient(135deg, #9f1239 0%, #be123c 52%, #881337 100%)',
                  borderColor: isGreenLive ? 'rgba(52, 211, 153, 0.78)' : 'rgba(251, 113, 133, 0.78)',
                  color: '#ffffff',
                  isolation: 'isolate',
                }}
                className="p-5 sm:p-6 rounded-2xl border-2 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 opacity-100"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    style={{
                      backgroundColor: isGreenLive ? '#10b981' : '#e11d48',
                      color: '#ffffff',
                    }}
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md"
                  >
                    <Tv className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        style={{
                          backgroundColor: isGreenLive ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.32)',
                          borderColor: isGreenLive ? 'rgba(110, 231, 183, 0.65)' : 'rgba(253, 164, 175, 0.65)',
                          color: '#ffffff',
                        }}
                        className="text-[11px] font-black px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5"
                      >
                        <span className="w-2 h-2 rounded-full bg-white inline-block" />
                        <span>بث مباشر الآن</span>
                      </span>
                      {systemSettings.liveStream.targetCourseId &&
                        systemSettings.liveStream.targetCourseId !== 'all' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-black/25 text-white border border-white/20">
                            {systemSettings.liveStream.targetCourseTitle || activeCourse?.title || 'بث مخصص للكورس'}
                          </span>
                        )}
                    </div>
                    <h2 className="text-lg md:text-2xl font-bold text-white">
                      {systemSettings.liveStream.title || 'بث مباشر تعليمي'}
                    </h2>
                    {systemSettings.liveStream.hostName && (
                      <p className="text-xs text-white/90">بتقديم: {systemSettings.liveStream.hostName}</p>
                    )}
                  </div>
                </div>

                <a
                  href={safeHref}
                  target={rawUrl ? '_blank' : undefined}
                  rel={rawUrl ? 'noopener noreferrer' : undefined}
                  style={{
                    backgroundColor: isGreenLive ? '#10b981' : '#e11d48',
                    borderColor: 'rgba(255, 255, 255, 0.38)',
                    color: '#ffffff',
                  }}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl border text-white font-bold text-xs md:text-sm transition shrink-0 shadow-lg hover:brightness-110"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>الانضمام للبث المباشر الآن</span>
                </a>
              </div>
            </div>
          );
        })()}

      {/* If waiting for catalog due to quota on a new device, or Course has no sections/content yet */}
      {isWaitingForCatalogDueToQuota && onRetryCatalogSync && courseSections.length === 0 && courseContentItems.length === 0 ? (
        <main
          data-portal-main="true"
          className="relative z-10 flex-1 px-4 py-12 sm:py-16 flex items-center justify-center max-w-2xl mx-auto w-full"
        >
          <div className="w-full">
            <CatalogWaitingCard
              isDarkMode={isDarkMode}
              bgSurface={bgSurface}
              primaryColor={activeTheme?.primary}
              logoUrl={systemSettings.logoUrl}
              isRetrying={isRetryingCatalog}
              onRetry={onRetryCatalogSync}
              onBackToCourses={onBackToCourses}
            />
          </div>
        </main>
      ) : courseSections.length === 0 ? (
        <main
          data-portal-main="true"
          className="relative z-10 flex-1 px-4 py-16 flex items-center justify-center max-w-2xl mx-auto w-full text-center"
        >
          <div
            data-bg-surface={bgSurface?.tone}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.menuBg,
                    borderColor: bgSurface.menuBorder,
                    color: bgSurface.textPrimary,
                    backdropFilter: 'blur(12px)',
                  }
                : undefined
            }
            className={`w-full p-8 sm:p-12 rounded-2xl border ${
              bgSurface ? '' : isDarkMode ? 'bg-[#0f1623] border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl bg-blue-500/15 border border-blue-500/25 text-blue-400 mx-auto flex items-center justify-center mb-5">
              <BookOpen className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold mb-2">ابدأ بإضافة المحتوى لهذا الكورس</h3>
            <p className={`text-sm max-w-md mx-auto mb-6 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              لم يتم إضافة أي أقسام أو محاضرات أو اختبارات لهذا الكورس بعد. يمكنك العودة لقائمة الكورسات أو التواصل مع المشرف.
            </p>
            {onBackToCourses && (
              <button
                type="button"
                onClick={onBackToCourses}
                data-preserve-colors="true"
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{t.backToCourses}</span>
              </button>
            )}
          </div>
        </main>
      ) : (
        <>
          {/* Bounded Scrollable Sections Container */}
          <div
            data-bg-surface={bgSurface?.tone}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.barBg,
                    borderColor: bgSurface.barBorder,
                    color: bgSurface.textPrimary,
                  }
                : undefined
            }
            className={`relative z-20 px-3 sm:px-6 lg:px-8 py-2 border-b ${
              bgSurface
                ? ''
                : isDarkMode
                ? 'border-slate-800/80 bg-[#080c14]/75'
                : 'border-slate-200 bg-white/85'
            }`}
          >
            <div className="max-w-[1700px] mx-auto">
              <div
                style={
                  bgSurface
                    ? {
                        backgroundColor: bgSurface.menuBg,
                        borderColor: bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`rounded-2xl border p-2.5 sm:p-3 ${
                  bgSurface
                    ? ''
                    : isDarkMode
                    ? 'bg-[#0b1220]/90 border-slate-800/90'
                    : 'bg-slate-50/95 border-slate-200/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-500/15 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      data-preserve-colors="true"
                      style={{ backgroundColor: activeTheme?.primary || '#2563eb' }}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                    >
                      <Layers className="w-3.5 h-3.5" />
                    </span>
                    <span className={`text-xs sm:text-sm font-black ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                      {t.sectionsHeader}
                    </span>
                    <span
                      className={`text-[10px] font-black tabular-nums px-2 py-0.5 rounded-full ${
                        isDarkMode
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                    >
                      {courseSections.length}
                    </span>
                    {selectedSectionObj && (
                      <span className={`text-[11px] font-bold truncate max-w-[200px] sm:max-w-[360px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        — {selectedSectionObj.title}
                      </span>
                    )}
                  </div>
                  {courseSections.length > 6 && (
                    <span className={`text-[10px] font-bold flex items-center gap-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      <ChevronDown className="w-3 h-3 shrink-0" />
                      <span>مرّر لعرض باقي الأقسام</span>
                    </span>
                  )}
                </div>

                <div
                  className="raad-sections-scroll overflow-y-auto overscroll-contain touch-pan-y max-h-[172px] sm:max-h-[188px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pl-1"
                  aria-label={t.sectionsHeader}
                >
                  {courseSections.map((sec, sIdx) => (
                    <MemoSectionButton
                      key={sec.id}
                      sec={sec}
                      idx={sIdx}
                      isSecActive={effectiveSectionId === sec.id}
                      isDarkMode={isDarkMode}
                      bgSurface={bgSurface}
                      primaryColor={activeTheme?.primary}
                      accentColor={activeTheme?.accent}
                      onSelect={handleSelectSection}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ================= MAIN ARCHITECTURAL LEARNING WORKSPACE ================= */}
          <main
            data-portal-main="true"
            className="relative z-10 flex-1 px-3 sm:px-6 lg:px-8 pt-3 pb-6 max-w-[1700px] mx-auto w-full space-y-3"
          >
            {/* ================= REDESIGNED RESOURCE ("المصدر") ARCHITECTURAL SELECTOR ================= */}
            <section
              data-bg-surface={bgSurface?.tone}
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuBg,
                      borderColor: bgSurface.menuBorder,
                      color: bgSurface.textPrimary,
                    }
                  : undefined
              }
              className={`rounded-2xl border p-2.5 sm:p-3 ${
                bgSurface
                  ? ''
                  : isDarkMode
                  ? 'bg-[#0b1220]/90 border-slate-800/90'
                  : 'bg-slate-50/90 border-slate-200'
              }`}
              aria-label={t.resourcesHeader}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-500/15 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    data-preserve-colors="true"
                    style={{
                      backgroundColor:
                        (selectedResourceObj &&
                          getResourceVisualStyle(selectedResourceObj, { isSelected: true, isDarkMode }).accentColor) ||
                        activeTheme?.primary ||
                        '#2563eb',
                    }}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                  >
                    <Folder className="w-3.5 h-3.5" />
                  </span>
                  <span className={`text-xs sm:text-sm font-black ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                    {t.resourcesHeader}
                  </span>
                  <span
                    className={`text-[10px] font-black tabular-nums px-2 py-0.5 rounded-full ${
                      isDarkMode
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    {currentSectionResources.length}
                  </span>
                  {selectedResourceObj && (
                    <span className={`text-[11px] font-bold truncate max-w-[200px] sm:max-w-[340px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      — {selectedResourceObj.title}
                    </span>
                  )}
                </div>

                {selectedResourceObj && (
                  <span className={`text-[11px] font-extrabold tabular-nums shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    {resourceVideos.length} فيديو · {resourceExams.length} اختبار · {resourceFiles.length} ملف
                  </span>
                )}
              </div>

              {currentSectionResources.length === 0 ? (
                <div className={`px-2 py-2 text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  لا توجد مصادر في هذا القسم بعد
                </div>
              ) : (
                <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5">
                  {currentSectionResources.map((res, rIdx) => {
                    const stats = resourceStatsMap.get(res.id);
                    return (
                      <MemoResourceRow
                        key={res.id}
                        res={res}
                        idx={rIdx}
                        isSelected={effectiveResourceId === res.id}
                        isDarkMode={isDarkMode}
                        bgSurface={bgSurface}
                        primaryColor={activeTheme?.primary}
                        accentColor={activeTheme?.accent}
                        videoCount={stats?.videos || 0}
                        examCount={stats?.exams || 0}
                        fileCount={stats?.files || 0}
                        onSelect={handleSelectResource}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
              {/* ================= RIGHT SIDE: SINGLE-PANEL ARCHITECTURAL CURRICULUM NAVIGATOR ================= */}
              <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
                <div
                  data-bg-surface={bgSurface?.tone}
                  style={
                    bgSurface
                      ? {
                          backgroundColor: bgSurface.menuBg,
                          borderColor: bgSurface.menuBorder,
                          color: bgSurface.textPrimary,
                          backdropFilter: 'blur(14px)',
                        }
                      : undefined
                  }
                  className={`rounded-2xl border overflow-hidden divide-y ${
                    bgSurface
                      ? 'divide-white/10'
                      : isDarkMode
                      ? 'bg-[#0f1623] border-slate-800 divide-slate-800/80'
                      : 'bg-white border-slate-200 shadow-sm divide-slate-200'
                  }`}
                >
                  {/* 1. Compact Intro Lesson Spotlight (if enabled) */}
                  {effectiveIntroLesson.isActive !== false && (
                    <div
                      className={`p-3.5 flex items-center justify-between gap-2.5 ${
                        isShowingIntroOnLeft
                          ? 'bg-amber-500/12'
                          : isDarkMode
                          ? 'bg-[#0b1120]/50'
                          : 'bg-amber-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div
                          data-preserve-colors="true"
                          className="w-8 h-8 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 shrink-0"
                        >
                          <Film className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold text-amber-500 block leading-none mb-1">
                            الحصة التعريفية
                          </span>
                          <h3 className={`text-xs font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            {effectiveIntroLesson.title || 'شرح وتوجيهات المنصة'}
                          </h3>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          pauseAllVideos();
                          setLeftStageAttachment(null);
                          setIsShowingIntroOnLeft(true);
                          const leftEl = document.getElementById('left-video-player-container');
                          if (leftEl) {
                            leftEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }
                        }}
                        data-preserve-colors="true"
                        className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-[11px] bg-amber-500 hover:bg-amber-400 text-slate-950 transition cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isShowingIntroOnLeft ? t.showingOnLeftBtn : t.watchIntroBtn}</span>
                      </button>
                    </div>
                  )}

                  {/* 2. Resource Content Tabs & Items */}
                  {effectiveResourceId && (
                    <div className="p-4 space-y-3.5">

                      <div className="grid grid-cols-3 gap-2 sm:gap-2.5" role="tablist" aria-label="أقسام المحتوى">
                        {/* Videos Rectangular Card */}
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'videos'}
                          onClick={() => {
                            pauseAllVideos();
                            setActiveTab('videos');
                          }}
                          data-active-menu-item={activeTab === 'videos' ? 'true' : undefined}
                          data-preserve-colors={activeTab === 'videos' ? 'true' : undefined}
                          className={`min-h-[76px] p-2.5 sm:p-3 rounded-2xl border flex flex-col justify-between gap-2 text-right transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-[0.98] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                            activeTab === 'videos'
                              ? 'bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 border-blue-400/70 text-white shadow-lg shadow-blue-600/25'
                              : bgSurface
                              ? 'hover:opacity-95'
                              : isDarkMode
                              ? 'bg-[#0b1120]/90 border-slate-800/90 hover:border-blue-500/45 text-slate-200'
                              : 'bg-white border-slate-200 hover:border-blue-300 text-slate-900 shadow-xs'
                          }`}
                          style={
                            activeTab !== 'videos' && bgSurface
                              ? {
                                  backgroundColor: bgSurface.menuItemBg,
                                  borderColor: bgSurface.menuBorder,
                                  color: bgSurface.textPrimary,
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                                activeTab === 'videos'
                                  ? 'bg-white/20 text-white'
                                  : isDarkMode
                                  ? 'bg-blue-500/15 text-blue-400'
                                  : 'bg-blue-50 text-blue-600'
                              }`}
                            >
                              <PlayCircle className="w-4 h-4" />
                            </span>
                            <span
                              className={`text-base sm:text-lg font-black tabular-nums leading-none ${
                                activeTab === 'videos'
                                  ? 'text-white'
                                  : isDarkMode
                                  ? 'text-blue-300'
                                  : 'text-blue-700'
                              }`}
                            >
                              {resourceVideos.length}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-[11px] sm:text-xs font-extrabold truncate whitespace-nowrap">
                              {t.videosTab}
                            </span>
                            {activeTab === 'videos' && (
                              <span className="h-1 w-3.5 rounded-full bg-white/85 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                        </button>

                        {/* Exams Rectangular Card */}
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'exams'}
                          onClick={() => {
                            pauseAllVideos();
                            setActiveTab('exams');
                          }}
                          data-active-menu-item={activeTab === 'exams' ? 'true' : undefined}
                          data-preserve-colors={activeTab === 'exams' ? 'true' : undefined}
                          className={`min-h-[76px] p-2.5 sm:p-3 rounded-2xl border flex flex-col justify-between gap-2 text-right transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-[0.98] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                            activeTab === 'exams'
                              ? 'bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 border-amber-300/70 text-white shadow-lg shadow-amber-500/25'
                              : bgSurface
                              ? 'hover:opacity-95'
                              : isDarkMode
                              ? 'bg-[#0b1120]/90 border-slate-800/90 hover:border-amber-500/45 text-slate-200'
                              : 'bg-white border-slate-200 hover:border-amber-300 text-slate-900 shadow-xs'
                          }`}
                          style={
                            activeTab !== 'exams' && bgSurface
                              ? {
                                  backgroundColor: bgSurface.menuItemBg,
                                  borderColor: bgSurface.menuBorder,
                                  color: bgSurface.textPrimary,
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                                activeTab === 'exams'
                                  ? 'bg-white/20 text-white'
                                  : isDarkMode
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-amber-50 text-amber-600'
                              }`}
                            >
                              <Award className="w-4 h-4" />
                            </span>
                            <span
                              className={`text-base sm:text-lg font-black tabular-nums leading-none ${
                                activeTab === 'exams'
                                  ? 'text-white'
                                  : isDarkMode
                                  ? 'text-amber-300'
                                  : 'text-amber-700'
                              }`}
                            >
                              {resourceExams.length}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-[11px] sm:text-xs font-extrabold truncate whitespace-nowrap">
                              {t.examsTab}
                            </span>
                            {activeTab === 'exams' && (
                              <span className="h-1 w-3.5 rounded-full bg-white/85 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                        </button>

                        {/* Files Rectangular Card */}
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeTab === 'files'}
                          onClick={() => {
                            pauseAllVideos();
                            setActiveTab('files');
                          }}
                          data-active-menu-item={activeTab === 'files' ? 'true' : undefined}
                          data-preserve-colors={activeTab === 'files' ? 'true' : undefined}
                          className={`min-h-[76px] p-2.5 sm:p-3 rounded-2xl border flex flex-col justify-between gap-2 text-right transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-[0.98] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                            activeTab === 'files'
                              ? 'bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 border-emerald-400/70 text-white shadow-lg shadow-emerald-600/25'
                              : bgSurface
                              ? 'hover:opacity-95'
                              : isDarkMode
                              ? 'bg-[#0b1120]/90 border-slate-800/90 hover:border-emerald-500/45 text-slate-200'
                              : 'bg-white border-slate-200 hover:border-emerald-300 text-slate-900 shadow-xs'
                          }`}
                          style={
                            activeTab !== 'files' && bgSurface
                              ? {
                                  backgroundColor: bgSurface.menuItemBg,
                                  borderColor: bgSurface.menuBorder,
                                  color: bgSurface.textPrimary,
                                }
                              : undefined
                          }
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                                activeTab === 'files'
                                  ? 'bg-white/20 text-white'
                                  : isDarkMode
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-emerald-50 text-emerald-600'
                              }`}
                            >
                              <FileText className="w-4 h-4" />
                            </span>
                            <span
                              className={`text-base sm:text-lg font-black tabular-nums leading-none ${
                                activeTab === 'files'
                                  ? 'text-white'
                                  : isDarkMode
                                  ? 'text-emerald-300'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {resourceFiles.length}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-[11px] sm:text-xs font-extrabold truncate whitespace-nowrap">
                              {t.filesTab}
                            </span>
                            {activeTab === 'files' && (
                              <span className="h-1 w-3.5 rounded-full bg-white/85 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                        </button>
                      </div>

                      {/* Organized & Bounded Curriculum Panel */}
                      <div
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuItemBg,
                                borderColor: bgSurface.menuBorder,
                              }
                            : undefined
                        }
                        className={`rounded-2xl border overflow-hidden ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#080e1a]/75 border-slate-800/90'
                            : 'bg-slate-50/75 border-slate-200/90'
                        }`}
                      >
                        {/* Panel Header Bar + Counter + Optional Quick Search */}
                        <div
                          className={`px-3 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
                            isDarkMode ? 'border-slate-800/80 bg-[#0b1220]/70' : 'border-slate-200/80 bg-white/80'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                activeTab === 'videos'
                                  ? 'bg-blue-500/15 text-blue-500'
                                  : activeTab === 'exams'
                                  ? 'bg-amber-500/15 text-amber-500'
                                  : 'bg-emerald-500/15 text-emerald-500'
                              }`}
                            >
                              {activeTab === 'videos' ? (
                                <PlayCircle className="w-3.5 h-3.5" />
                              ) : activeTab === 'exams' ? (
                                <Award className="w-3.5 h-3.5" />
                              ) : (
                                <FileText className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <span className={`text-xs font-black truncate ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                              {activeTab === 'videos'
                                ? t.videosTab
                                : activeTab === 'exams'
                                ? t.examsTab
                                : t.filesTab}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full tabular-nums ${
                                activeTab === 'videos'
                                  ? isDarkMode
                                    ? 'bg-blue-500/15 text-blue-300'
                                    : 'bg-blue-50 text-blue-700'
                                  : activeTab === 'exams'
                                  ? isDarkMode
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-amber-50 text-amber-700'
                                  : isDarkMode
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {activeTab === 'videos'
                                ? resourceVideos.length
                                : activeTab === 'exams'
                                ? resourceExams.length
                                : resourceFiles.length}
                            </span>
                          </div>

                          {activeTab === 'videos' && resourceVideos.length > 0 && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg tabular-nums ${
                                isDarkMode
                                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              تمت مشاهدة {watchedResourceVideosCount} / {resourceVideos.length}
                            </span>
                          )}
                        </div>

                        {((activeTab === 'videos' && resourceVideos.length > 5) ||
                          (activeTab === 'exams' && resourceExams.length > 5) ||
                          (activeTab === 'files' && resourceFiles.length > 5)) && (
                          <div className={`px-2.5 pt-2.5 pb-1`}>
                            <div
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs ${
                                isDarkMode
                                  ? 'bg-[#090f1c] border-slate-800 text-slate-200 focus-within:border-blue-500/60'
                                  : 'bg-white border-slate-200 text-slate-800 focus-within:border-blue-500'
                              }`}
                            >
                              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <input
                                type="text"
                                value={curriculumSearchQuery}
                                onChange={(e) => setCurriculumSearchQuery(e.target.value)}
                                placeholder="بحث سريع في هذه القائمة..."
                                className="w-full bg-transparent outline-none text-xs font-semibold placeholder:text-slate-400"
                              />
                              {curriculumSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => setCurriculumSearchQuery('')}
                                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                                  aria-label="مسح البحث"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="p-2.5 max-h-[420px] sm:max-h-[470px] overflow-y-auto overscroll-contain touch-pan-y space-y-2">
                          {activeTab === 'videos' && (
                            <div className="space-y-1.5">
                              {resourceVideos.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noVideosMsg}</div>
                              ) : filteredResourceVideos.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-500 font-bold">
                                  لا توجد فيديوهات مطابقة لبحثك
                                </div>
                              ) : (
                                filteredResourceVideos.map((v, vIdx) => {
                                  const isCurrentVideo = activeVideo?.id === v.id;
                                  const showInsideButtonTree =
                                    resolvedPlacement === 'inside_button' &&
                                    isCurrentVideo &&
                                    (linkedExams.length > 0 || linkedFiles.length > 0);
                                  return (
                                    <div key={v.id} className="space-y-1.5">
                                      <MemoVideoRow
                                        video={v}
                                        idx={vIdx}
                                        isWatched={optimisticWatchedVideoSet.has(v.id)}
                                        isCurrent={isCurrentVideo}
                                        isDarkMode={isDarkMode}
                                        bgSurface={bgSurface}
                                        primaryColor={activeTheme?.primary}
                                        accentColor={activeTheme?.accent}
                                        onSelect={handleSelectVideo}
                                      />

                                      {/* INSIDE-BUTTON MODE: Shows "الاختبار" then below it "الملف" under video name with "طي / نزول" toggle */}
                                      {showInsideButtonTree && (
                                        <div
                                          className={`mr-3 pr-3 border-r-2 space-y-2 py-1 ${
                                            isDarkMode ? 'border-slate-700' : 'border-slate-300'
                                          }`}
                                        >
                                          {/* Collapse / Expand Toggle ("طي / نزول") — Strictly visible ONLY in inside_button mode */}
                                          <button
                                            type="button"
                                            onClick={() => setIsVideoAttachmentsExpanded((prev) => !prev)}
                                            className={`w-full px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 transition cursor-pointer ${
                                              isDarkMode
                                                ? 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:border-slate-500'
                                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                                            }`}
                                          >
                                            <span className="inline-flex items-center gap-1.5">
                                              <Layers className="w-3.5 h-3.5 text-amber-500" />
                                              <span>
                                                {isVideoAttachmentsExpanded
                                                  ? 'طي الملحقات'
                                                  : 'نزول الملحقات'}
                                              </span>
                                              <span className="text-[10px] opacity-75 tabular-nums">
                                                ({linkedExams.length + linkedFiles.length})
                                              </span>
                                            </span>
                                            {isVideoAttachmentsExpanded ? (
                                              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                            ) : (
                                              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                            )}
                                          </button>

                                          {isVideoAttachmentsExpanded && (
                                            <div className="space-y-1.5">
                                              {/* 1. "الاختبار" rows first */}
                                              {linkedExams.map((linkedEx) => {
                                                const isSelectedInLeft =
                                                  leftStageAttachment?.kind === 'exam' &&
                                                  leftStageAttachment.item.id === linkedEx.id;
                                                return (
                                                  <button
                                                    key={linkedEx.id}
                                                    type="button"
                                                    onClick={() => {
                                                      pauseAllVideos();
                                                      setIsShowingIntroOnLeft(false);
                                                      const latestLinkedEx =
                                                        contentItems.find((i) => i.id === linkedEx.id) || linkedEx;
                                                      if (Array.isArray(latestLinkedEx.questions) && latestLinkedEx.questions.length > 0) {
                                                        void prewarmExamImagePacks(latestLinkedEx.questions);
                                                      }
                                                      setLeftStageAttachment({ kind: 'exam', item: latestLinkedEx });
                                                      const el = document.getElementById('left-video-player-container');
                                                      if (el && window.innerWidth < 1024) {
                                                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                      }
                                                    }}
                                                    className={`w-full px-3 py-2.5 rounded-xl border text-right flex items-center justify-between gap-2 transition cursor-pointer ${
                                                      isSelectedInLeft
                                                        ? isDarkMode
                                                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 ring-1 ring-amber-400/40'
                                                          : 'bg-amber-50 border-amber-500 text-amber-950 ring-1 ring-amber-500/30'
                                                        : isDarkMode
                                                        ? 'bg-[#0b1120]/90 border-slate-800 hover:border-amber-500/50 text-slate-200'
                                                        : 'bg-white border-slate-200 hover:border-amber-400 text-slate-900 shadow-2xs'
                                                    }`}
                                                  >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                      <span className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                                                        <Award className="w-3.5 h-3.5" />
                                                      </span>
                                                      <div className="min-w-0">
                                                        <span className="text-[10px] font-black text-amber-500 block leading-none mb-0.5">
                                                          الاختبار
                                                        </span>
                                                        <span className="text-xs font-extrabold truncate block">
                                                          {linkedEx.title}
                                                        </span>
                                                      </div>
                                                    </div>
                                                    <ChevronLeft className="w-4 h-4 shrink-0 text-amber-500" />
                                                  </button>
                                                );
                                              })}

                                              {/* 2. Directly below "الاختبار": "الملف" rows */}
                                              {linkedFiles.map((linkedFl) => {
                                                const isSelectedInLeft =
                                                  leftStageAttachment?.kind === 'file' &&
                                                  leftStageAttachment.item.id === linkedFl.id;
                                                return (
                                                  <button
                                                    key={linkedFl.id}
                                                    type="button"
                                                    onClick={() => {
                                                      pauseAllVideos();
                                                      setIsShowingIntroOnLeft(false);
                                                      setLeftStageAttachment({ kind: 'file', item: linkedFl });
                                                      const el = document.getElementById('left-video-player-container');
                                                      if (el && window.innerWidth < 1024) {
                                                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                      }
                                                    }}
                                                    className={`w-full px-3 py-2.5 rounded-xl border text-right flex items-center justify-between gap-2 transition cursor-pointer ${
                                                      isSelectedInLeft
                                                        ? isDarkMode
                                                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 ring-1 ring-emerald-400/40'
                                                          : 'bg-emerald-50 border-emerald-500 text-emerald-950 ring-1 ring-emerald-500/30'
                                                        : isDarkMode
                                                        ? 'bg-[#0b1120]/90 border-slate-800 hover:border-emerald-500/50 text-slate-200'
                                                        : 'bg-white border-slate-200 hover:border-emerald-400 text-slate-900 shadow-2xs'
                                                    }`}
                                                  >
                                                    <div className="flex items-center gap-2 min-w-0">
                                                      <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
                                                        <FileText className="w-3.5 h-3.5" />
                                                      </span>
                                                      <div className="min-w-0">
                                                        <span className="text-[10px] font-black text-emerald-500 block leading-none mb-0.5">
                                                          الملف
                                                        </span>
                                                        <span className="text-xs font-extrabold truncate block">
                                                          {linkedFl.title || linkedFl.fileName || 'ملف الشرح والملخص'}
                                                        </span>
                                                      </div>
                                                    </div>
                                                    <ChevronLeft className="w-4 h-4 shrink-0 text-emerald-500" />
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}

                          {activeTab === 'exams' && (
                            <div className="space-y-2">
                              {resourceExams.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noExamsMsg}</div>
                              ) : filteredResourceExams.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-500 font-bold">
                                  لا توجد اختبارات مطابقة لبحثك
                                </div>
                              ) : (
                                filteredResourceExams.map((ex, exIdx) => (
                                  <MemoExamRow
                                    key={ex.id}
                                    exam={ex}
                                    idx={exIdx}
                                    isDarkMode={isDarkMode}
                                    bgSurface={bgSurface}
                                    readyBadgeText={t.readyForFullMarkBadge}
                                    startBtnText={t.startExamBtn}
                                    onStart={handleOpenExamPrompt}
                                  />
                                ))
                              )}
                            </div>
                          )}

                          {activeTab === 'files' && (
                            <div className="space-y-1.5">
                              {resourceFiles.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noFilesMsg}</div>
                              ) : filteredResourceFiles.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-500 font-bold">
                                  لا توجد ملفات مطابقة لبحثك
                                </div>
                              ) : (
                                filteredResourceFiles.map((file, fIdx) => (
                                  <MemoFileRow
                                    key={file.id}
                                    file={file}
                                    idx={fIdx}
                                    isDarkMode={isDarkMode}
                                    bgSurface={bgSurface}
                                    onSelectFile={(selectedFile) => {
                                      pauseAllVideos();
                                      setFileForOpenChoice(selectedFile);
                                    }}
                                  />
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </aside>

              {/* ================= LEFT SIDE: REFINED CINEMA PLAYER STAGE ================= */}
              <div id="left-video-player-container" className="lg:col-span-7 xl:col-span-8 space-y-4">
                {isShowingIntroOnLeft ? (
                  <div
                    data-bg-surface={bgSurface?.tone}
                    style={
                      bgSurface
                        ? {
                            backgroundColor: bgSurface.menuBg,
                            borderColor: bgSurface.menuBorder,
                            color: bgSurface.textPrimary,
                            backdropFilter: 'blur(12px)',
                          }
                        : undefined
                    }
                    className={`rounded-2xl border overflow-hidden p-4 md:p-6 transition-all ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-[#0f1623] border-amber-500/40'
                        : 'bg-white border-amber-300 shadow-sm'
                    }`}
                  >
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 p-3.5 mb-4 rounded-xl border ${
                        isDarkMode ? 'bg-[#0b1120] border-amber-500/30' : 'bg-amber-50 border-amber-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 shrink-0">
                          <Film className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold text-amber-500 block">
                            الحصة التعريفية لشرح المنصة
                          </span>
                          <h2 className={`text-sm sm:text-lg font-black leading-snug ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            {effectiveIntroLesson.title || 'الحصة التعريفية لشرح المنصة'}
                          </h2>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          pauseAllVideos();
                          setIsShowingIntroOnLeft(false);
                        }}
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${
                          isDarkMode
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <span>العودة لشروحات المصادر</span>
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div
                      className={`aspect-video w-full rounded-xl overflow-hidden relative border ${
                        isDarkMode ? 'bg-[#060911] border-slate-800' : 'bg-[#eef3f9] border-slate-200'
                      }`}
                    >
                      {effectiveIntroLesson.videoUrl ? (
                        <SmartVideoPlayer
                          key={`intro-main-${effectiveIntroLesson.videoUrl}`}
                          url={effectiveIntroLesson.videoUrl}
                          backupUrl={effectiveIntroLesson.backupUrl}
                          title={effectiveIntroLesson.title || 'الحصة التعريفية'}
                          isDarkMode={isDarkMode}
                          logoUrl={systemSettings.logoUrl}
                          watermarkContent={
                            <div
                              className={`absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-xl border select-none ${
                                isDarkMode
                                  ? 'bg-black/80 border-white/20 text-white'
                                  : 'bg-white/95 border-slate-200 text-slate-900'
                              }`}
                            >
                              <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary} />
                              <span className={`text-[11px] font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                                أقسام رعد
                              </span>
                            </div>
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-slate-500 space-y-2">
                          <Video className="w-12 h-12 stroke-[1.5] opacity-40" />
                          <p className="text-sm font-bold">لم يتم رفع فيديو الحصة التعريفية بعد من لوحة التحكم</p>
                        </div>
                      )}
                    </div>

                    {effectiveIntroLesson.description && (
                      <div className="mt-4">
                        <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                          {effectiveIntroLesson.description}
                        </p>
                      </div>
                    )}
                  </div>
                ) : resolvedPlacement === 'inside_button' && leftStageAttachment ? (
                  leftStageAttachment.kind === 'exam' ? (() => {
                    const exItem =
                      contentItems.find((i) => i.id === leftStageAttachment.item.id) || leftStageAttachment.item;
                    const activeSysMode = examSystemThemes[leftExamSystem] || 'dark';
                    const activeSysLabel =
                      leftExamSystem === 'nimr'
                        ? t.examSystemNimrTitle
                        : leftExamSystem === 'blue'
                        ? t.examSystemBlueTitle
                        : t.examSystemStandardTitle;
                    return (
                      <div
                        data-bg-surface={bgSurface?.tone}
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuBg,
                                borderColor: bgSurface.menuBorder,
                                color: bgSurface.textPrimary,
                                backdropFilter: 'blur(12px)',
                              }
                            : undefined
                        }
                        className={`rounded-2xl border overflow-hidden p-4 md:p-6 space-y-5 transition-all ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#0f1623] border-amber-500/35'
                            : 'bg-white border-amber-200 shadow-sm'
                        }`}
                      >
                        {/* Header Strip */}
                        <div
                          className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${
                            isDarkMode ? 'bg-[#0b1120] border-amber-500/25' : 'bg-amber-50/70 border-amber-200'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              data-preserve-colors="true"
                              className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 shrink-0 shadow-sm"
                            >
                              <Award className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[11px] font-black text-amber-500 block">
                                تفاصيل الاختبار المربوط بالفيديو
                              </span>
                              <h2 className={`text-base sm:text-xl font-black leading-snug ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                                {exItem.title}
                              </h2>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setLeftStageAttachment(null)}
                            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${
                              isDarkMode
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            <span>العودة للفيديو</span>
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Stats Summary Strip */}
                        <div className="grid grid-cols-3 gap-3">
                          <div className={`p-3 rounded-xl border text-center ${isDarkMode ? 'bg-[#0b1120] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="text-[11px] font-bold text-slate-400">عدد الأسئلة</div>
                            <div className={`text-lg font-black tabular-nums mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              {exItem.questions?.length || 0} سؤال
                            </div>
                          </div>
                          <div className={`p-3 rounded-xl border text-center ${isDarkMode ? 'bg-[#0b1120] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="text-[11px] font-bold text-slate-400">المدة الزمنية</div>
                            <div className={`text-lg font-black tabular-nums mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              {exItem.durationMinutes || 15} دقيقة
                            </div>
                          </div>
                          <div className={`p-3 rounded-xl border text-center ${isDarkMode ? 'bg-[#0b1120] border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="text-[11px] font-bold text-slate-400">الهدف المطلوب</div>
                            <div className="text-lg font-black tabular-nums mt-0.5 text-emerald-500">
                              %{exItem.targetPercentage || 90}
                            </div>
                          </div>
                        </div>

                        {exItem.description && (
                          <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                            {exItem.description}
                          </p>
                        )}

                        {/* Quick Per-System Selector with Independent Dark/Light Switch */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-xs font-black ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                              اختر نظام الاختبار ومظهره المستقل:
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenExamPrompt(exItem)}
                              className="text-[11px] font-black text-sky-500 hover:underline cursor-pointer"
                            >
                              عرض الواجهة الموسعة للأنظمة ↗
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {(['nimr', 'blue', 'standard'] as const).map((sysId) => {
                              const sysDark = (examSystemThemes[sysId] || 'dark') === 'dark';
                              const active = leftExamSystem === sysId;
                              const title =
                                sysId === 'nimr'
                                  ? t.examSystemNimrTitle
                                  : sysId === 'blue'
                                  ? t.examSystemBlueTitle
                                  : t.examSystemStandardTitle;
                              return (
                                <div
                                  key={sysId}
                                  className={`rounded-xl border p-2.5 space-y-2 transition ${
                                    active
                                      ? isDarkMode
                                        ? 'bg-slate-900 border-amber-400 ring-1 ring-amber-400/30'
                                        : 'bg-amber-50/40 border-amber-500 ring-1 ring-amber-500/20'
                                      : isDarkMode
                                      ? 'bg-[#0b1120] border-slate-800'
                                      : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setLeftExamSystem(sysId)}
                                      className={`text-xs font-black truncate cursor-pointer ${
                                        active
                                          ? isDarkMode
                                            ? 'text-amber-300'
                                            : 'text-amber-900'
                                          : isDarkMode
                                          ? 'text-slate-200'
                                          : 'text-slate-800'
                                      }`}
                                    >
                                      {title}
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleSelectExamThemeForSystem(sysId, 'dark')}
                                        className={`p-1 rounded-md border cursor-pointer ${
                                          sysDark
                                            ? 'bg-slate-800 border-slate-600 text-amber-300'
                                            : 'border-transparent text-slate-400'
                                        }`}
                                        title="ليلي"
                                      >
                                        <Moon className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSelectExamThemeForSystem(sysId, 'light')}
                                        className={`p-1 rounded-md border cursor-pointer ${
                                          !sysDark
                                            ? 'bg-white border-slate-300 text-amber-600 shadow-2xs'
                                            : 'border-transparent text-slate-400'
                                        }`}
                                        title="نهاري"
                                      >
                                        <Sun className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setLeftExamSystem(sysId)}
                                    className={`w-full py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                      active
                                        ? 'bg-amber-500 text-slate-950'
                                        : isDarkMode
                                        ? 'bg-slate-800 text-slate-300'
                                        : 'bg-white border border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {active ? 'مُحدد ✓' : 'تحديد'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Result Display Mode Switch */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setLeftExamResultMode('immediate')}
                            className={`px-3.5 py-2.5 rounded-xl border text-right text-xs font-bold transition cursor-pointer ${
                              leftExamResultMode === 'immediate'
                                ? isDarkMode
                                  ? 'bg-sky-500/15 border-sky-400 text-sky-200'
                                  : 'bg-blue-50 border-blue-600 text-blue-900'
                                : isDarkMode
                                ? 'bg-[#0b1120] border-slate-800 text-slate-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            {t.examResultImmediateTitle}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLeftExamResultMode('my_results')}
                            className={`px-3.5 py-2.5 rounded-xl border text-right text-xs font-bold transition cursor-pointer ${
                              leftExamResultMode === 'my_results'
                                ? isDarkMode
                                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                                  : 'bg-emerald-50 border-emerald-600 text-emerald-900'
                                : isDarkMode
                                ? 'bg-[#0b1120] border-slate-800 text-slate-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            {t.examResultMyResultsTitle}
                          </button>
                        </div>

                        {/* Primary Enter Exam Action Buttons */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <button
                            type="button"
                            disabled={isStartingExam}
                            onClick={() =>
                              confirmStartExamDirect(
                                exItem,
                                true,
                                leftExamSystem,
                                activeSysMode === 'dark',
                                leftExamResultMode
                              )
                            }
                            data-preserve-colors="true"
                            className="py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md cursor-pointer disabled:opacity-60"
                          >
                            <Clock className="w-4 h-4" />
                            <span>
                              {isStartingExam
                                ? 'جاري الدخول...'
                                : `${t.startTimedExamPrefix} (${activeSysLabel})`}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={isStartingExam}
                            onClick={() =>
                              confirmStartExamDirect(
                                exItem,
                                false,
                                leftExamSystem,
                                activeSysMode === 'dark',
                                leftExamResultMode
                              )
                            }
                            data-preserve-colors="true"
                            className="py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md cursor-pointer disabled:opacity-60"
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>
                              {isStartingExam
                                ? 'جاري الدخول...'
                                : `${t.startUntimedExamPrefix} (${activeSysLabel})`}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })() : (() => {
                    const flItem = leftStageAttachment.item;
                    const fileLink = flItem.url || flItem.fileData;
                    return (
                      <div
                        data-bg-surface={bgSurface?.tone}
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuBg,
                                borderColor: bgSurface.menuBorder,
                                color: bgSurface.textPrimary,
                                backdropFilter: 'blur(12px)',
                              }
                            : undefined
                        }
                        className={`rounded-2xl border overflow-hidden p-4 md:p-6 space-y-5 transition-all ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#0f1623] border-emerald-500/35'
                            : 'bg-white border-emerald-200 shadow-sm'
                        }`}
                      >
                        <div
                          className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${
                            isDarkMode ? 'bg-[#0b1120] border-emerald-500/25' : 'bg-emerald-50/70 border-emerald-200'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              data-preserve-colors="true"
                              className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shrink-0 shadow-sm"
                            >
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[11px] font-black text-emerald-500 block">
                                تفاصيل الملف المرفق بالفيديو
                              </span>
                              <h2 className={`text-base sm:text-xl font-black leading-snug ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                                {flItem.title || flItem.fileName || 'ملف الشرح والملخص'}
                              </h2>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setLeftStageAttachment(null)}
                            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${
                              isDarkMode
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            <span>العودة للفيديو</span>
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div
                          className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
                            isDarkMode ? 'bg-[#0b1120] border-slate-800' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                            <span className={isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}>
                              ملف جاهز للحل والكتابة والتصفح الفوري
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded-lg border text-[11px] tabular-nums ${
                                isDarkMode
                                  ? 'bg-slate-900 border-slate-700 text-slate-300'
                                  : 'bg-white border-slate-300 text-slate-700'
                              }`}
                            >
                              {flItem.fileSize || 'PDF / مرفق'}
                            </span>
                          </div>
                          <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                            {flItem.description ||
                              'يمكنك فتح الملف والكتابة عليه مباشرة داخل المنصة مع حفظ ملاحظاتك تلقائياً، أو تحميله وفتحه في نافذة مستقلة.'}
                          </p>
                        </div>

                        {fileLink ? (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setViewingFile(flItem)}
                              data-preserve-colors="true"
                              className="flex-1 min-w-[220px] py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md cursor-pointer"
                            >
                              <BookOpen className="w-4 h-4" />
                              <span>الدخول للملف والكتابة والحل داخله</span>
                            </button>

                            <a
                              href={fileLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`py-3.5 px-4 rounded-xl border font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                isDarkMode
                                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                              }`}
                            >
                              <ExternalLink className="w-4 h-4" />
                              <span>فتح خارجياً</span>
                            </a>

                            <a
                              href={fileLink}
                              download={flItem.fileName || 'document.pdf'}
                              className={`py-3.5 px-4 rounded-xl border font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                isDarkMode
                                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-emerald-300'
                                  : 'bg-white hover:bg-slate-100 border-slate-300 text-emerald-700'
                              }`}
                            >
                              <Download className="w-4 h-4" />
                              <span>تحميل</span>
                            </a>
                          </div>
                        ) : (
                          <div className="p-4 rounded-xl bg-slate-800/40 text-center text-xs font-bold text-slate-400">
                            الملف غير متاح للتحميل حالياً.
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (() => {
                  if (!activeVideoItem) {
                    return (
                      <div
                        data-bg-surface={bgSurface?.tone}
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuBg,
                                borderColor: bgSurface.menuBorder,
                                color: bgSurface.textPrimary,
                                backdropFilter: 'blur(12px)',
                              }
                            : undefined
                        }
                        className={`h-96 rounded-2xl border flex flex-col items-center justify-center p-8 text-center space-y-3 ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#0f1623] border-slate-800 text-slate-400'
                            : 'bg-white border-slate-200 text-slate-500'
                        }`}
                      >
                        <Video className="w-12 h-12 stroke-[1.5] opacity-50" />
                        <div>
                          <h3 className="font-bold text-sm">{t.pickVideoTitle}</h3>
                          <p className="text-xs">{t.pickVideoDesc}</p>
                        </div>
                      </div>
                    );
                  }

                  const isWatched = optimisticWatchedVideoSet.has(activeVideoItem.id);

                  return (
                    <div
                      data-bg-surface={bgSurface?.tone}
                      style={
                        bgSurface
                          ? {
                              backgroundColor: bgSurface.menuBg,
                              borderColor: bgSurface.menuBorder,
                              color: bgSurface.textPrimary,
                              backdropFilter: 'blur(12px)',
                            }
                          : undefined
                      }
                      className={`rounded-2xl border overflow-hidden p-3.5 md:p-4 space-y-2 transition-all ${
                        bgSurface
                          ? ''
                          : isDarkMode
                          ? 'bg-[#0f1623] border-slate-800'
                          : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      {/* Stage Top Header: Clear Video Title Directly Above Player + Context & Controls */}
                      <div
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuItemBg,
                                borderColor: bgSurface.menuBorder,
                              }
                            : undefined
                        }
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#0b1120] border-slate-800'
                            : 'bg-slate-50/90 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 text-[11px] font-bold flex-wrap">
                            <span className={isDarkMode ? 'text-slate-400' : 'text-slate-500'}>
                              {selectedSectionObj?.title}
                            </span>
                            <span className={isDarkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                            <span
                              style={{ color: activeTheme?.accent || activeTheme?.primary || '#3b82f6' }}
                              className="inline-flex items-center gap-1 font-extrabold truncate"
                            >
                              <Folder className="w-3 h-3 shrink-0" />
                              <span>{selectedResourceObj?.title || 'عام'}</span>
                            </span>
                            <span className={isDarkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                            {isWatched ? (
                              <span className="text-[11px] font-bold text-emerald-500 inline-flex items-center gap-1 shrink-0">
                                <CheckCircle className="w-3.5 h-3.5" />
                                <span>تمت المشاهدة</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-amber-500 shrink-0">غير مؤكد</span>
                            )}
                          </div>
                          <h2
                            className={`text-base sm:text-xl font-black leading-snug tracking-tight ${
                              isDarkMode ? 'text-white' : 'text-slate-950'
                            }`}
                          >
                            {activeVideoItem.title}
                          </h2>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto shrink-0">
                          {!/(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i.test(
                            resolveVideoUrl(activeVideoItem.url || '')
                          ) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (lessonPipActionRef.current) {
                                  lessonPipActionRef.current();
                                } else {
                                  setLessonPipTrigger((prev) => prev + 1);
                                }
                              }}
                              className={`flex-1 sm:flex-initial justify-center px-3 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                                isDarkMode
                                  ? 'bg-[#101726] hover:bg-slate-800 text-slate-200 border-slate-700'
                                  : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                              }`}
                              title="تشغيل الفيديو في نافذة عائمة (PiP)"
                            >
                              <PictureInPicture2 className="w-4 h-4 text-amber-400" />
                              <span>نافذة عائمة (PiP)</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleToggleWatchVideo(activeVideoItem.id)}
                            data-preserve-colors="true"
                            className={`flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                              isWatched
                                ? 'bg-emerald-600 hover:bg-rose-600 text-white group cursor-pointer'
                                : 'text-white hover:opacity-90 cursor-pointer'
                            }`}
                            style={
                              !isWatched
                                ? { backgroundColor: activeTheme?.primary || '#2563eb' }
                                : {}
                            }
                            title={isWatched ? 'انقر لإلغاء تأكيد المشاهدة والتقدم' : 'انقر لتأكيد مشاهدة الفيديو'}
                          >
                            {isWatched ? (
                              <>
                                <CheckCircle className="w-4 h-4 group-hover:hidden" />
                                <span className="group-hover:hidden">تم تأكيد المشاهدة ✓</span>
                                <X className="w-4 h-4 hidden group-hover:inline" />
                                <span className="hidden group-hover:inline">{t.cancelWatchBtn}</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle className="w-4 h-4" />
                                <span>{t.confirmWatchBtn}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                  {/* Video Container with Smart Smooth Player and Platform Logo Watermark */}
                  <div
                    className={`aspect-video w-full rounded-xl overflow-hidden relative border ${
                      isDarkMode ? 'bg-[#060911] border-slate-800' : 'bg-[#eef3f9] border-slate-200'
                    }`}
                  >
                    <SmartVideoPlayer
                      key={`lesson-${activeVideoItem.id}-${activeVideoItem.url || ''}`}
                      url={activeVideoItem.url || ''}
                      backupUrl={activeVideoItem.backupUrl}
                      title={activeVideoItem.title}
                      isDarkMode={isDarkMode}
                      logoUrl={systemSettings.logoUrl}
                      pipTrigger={lessonPipTrigger}
                      pipActionRef={lessonPipActionRef}
                      onEnded={() => handleVideoEnded(activeVideoItem.id)}
                      watermarkContent={
                        <div
                          className={`absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-xl border select-none opacity-90 group-hover:opacity-100 transition-opacity ${
                            isDarkMode
                              ? 'bg-black/80 border-white/20 text-white'
                              : 'bg-white/95 border-slate-200 text-slate-900'
                          }`}
                        >
                          <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary} />
                          <span className={`text-[11px] font-bold tracking-wide ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                            أقسام رعد
                          </span>
                        </div>
                      }
                    />
                  </div>

                  {/* Video Details & Footer Strip */}
                  <div className="space-y-1.5 pt-0.5">
                    {activeVideoItem.description && (
                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        {activeVideoItem.description}
                      </p>
                    )}

                    <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs ${
                      isDarkMode ? 'border-slate-800/70 text-slate-300' : 'border-slate-200 text-slate-700 font-semibold'
                    }`}>
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: activeTheme?.primary || '#2563eb' }} />
                        <span>المصدر:</span>
                        <span style={{ color: activeTheme?.accent || activeTheme?.primary || '#2563eb' }}>
                          {selectedResourceObj?.title || 'عام'}
                        </span>
                      </span>
                      <span className={isDarkMode ? 'text-amber-400 font-bold' : 'text-amber-600 font-bold'}>
                        منصة أقسام رعد — تعلم بتركيز واتقان
                      </span>
                    </div>
                  </div>

                  {/* ================= مؤقت المذاكرة المركزي بين الفيديو والملحقات ================= */}
                  <div className={`pt-1.5 border-t ${
                    isDarkMode ? 'border-slate-800/70' : 'border-slate-200/80'
                  }`}>
                    <LessonStudyTimer
                      videoId={activeVideoItem.id}
                      isDarkMode={isDarkMode}
                      primaryColor={activeTheme?.primary || '#2563eb'}
                      accentColor={activeTheme?.accent || '#38bdf8'}
                    />
                  </div>

                  {/* ================= الملحقات المربوطة بالفيديو (وضع تحت الفيديو — تصميم متجدد بدون زر طي) ================= */}
                  {resolvedPlacement === 'below_video' && (linkedExams.length > 0 || linkedFiles.length > 0) && (
                    <div
                      className={`pt-4 mt-2 border-t space-y-4 ${
                        isDarkMode ? 'border-slate-800/80' : 'border-slate-200/90'
                      }`}
                    >
                      {/* Creative Studio Header with Geometric Accent */}
                      <div
                        className={`rounded-2xl border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 relative overflow-hidden ${
                          isDarkMode
                            ? 'bg-gradient-to-l from-[#0f192d] via-[#0d1424] to-[#111b2e] border-slate-700/80'
                            : 'bg-gradient-to-l from-slate-50 via-white to-blue-50/40 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 relative z-10">
                          <div
                            data-preserve-colors="true"
                            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-md"
                            style={{
                              background: `linear-gradient(135deg, ${activeTheme?.primary || '#2563eb'}, ${
                                activeTheme?.accent || activeTheme?.secondary || '#1d4ed8'
                              })`,
                            }}
                          >
                            <Layers className="w-5 h-5 text-white" />
                          </div>
                          <div>
                            <h3
                              className={`text-sm sm:text-base font-black tracking-tight leading-snug ${
                                isDarkMode ? 'text-white' : 'text-slate-950'
                              }`}
                            >
                              محطة التطبيق والملخصات للدرس
                            </h3>
                            <p
                              className={`text-[11px] font-medium ${
                                isDarkMode ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            >
                              ابدأ التدريب التفاعلي أو افتح ملف الشرح لتثبيت كل فكرة فوراً
                            </p>
                          </div>
                        </div>

                        <div
                          className={`flex items-center gap-2.5 text-[11px] font-black tabular-nums relative z-10 px-3 py-1.5 rounded-xl border ${
                            isDarkMode
                              ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
                              : 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                          }`}
                        >
                          {linkedExams.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Award
                                style={linkedExamTheme.iconStyle}
                                className={`w-3.5 h-3.5 ${linkedExamTheme.iconColor}`}
                              />
                              <span>
                                {linkedExams.length} {linkedExams.length === 1 ? 'اختبار' : 'اختبارات'}
                              </span>
                            </span>
                          )}
                          {linkedExams.length > 0 && linkedFiles.length > 0 && (
                            <span className={isDarkMode ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                              ·
                            </span>
                          )}
                          {linkedFiles.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <FileText
                                style={linkedFileTheme.iconStyle}
                                className={`w-3.5 h-3.5 ${linkedFileTheme.iconColor}`}
                              />
                              <span>
                                {linkedFiles.length} {linkedFiles.length === 1 ? 'ملف' : 'ملفات'}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Responsive Architectural Bento Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* بطاقات الاختبارات المربوطة */}
                        {linkedExams.map((linkedEx) => {
                          const needsLightCtaText = !linkedExamTheme.button.includes('text-slate-950');
                          return (
                            <div
                              key={linkedEx.id}
                              style={linkedExamTheme.cardStyle}
                              className={`raad-card-interactive raad-attachment-card rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all duration-200 group relative overflow-hidden ${linkedExamTheme.cardBg}`}
                            >
                              {/* Top Colored Structural Bar */}
                              <div
                                className="absolute top-0 left-0 right-0 h-1"
                                style={{
                                  background: `linear-gradient(90deg, ${
                                    activeTheme?.accent || activeTheme?.primary || '#f59e0b'
                                  }, transparent)`,
                                }}
                              />

                              {/* Subtle Corner Geometric SVG Motif */}
                              <svg
                                aria-hidden="true"
                                viewBox="0 0 120 120"
                                className="pointer-events-none absolute -bottom-5 -left-5 w-28 h-28 opacity-[0.07] text-amber-400"
                              >
                                <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="6 6" />
                                <polygon points="60,22 92,82 28,82" fill="none" stroke="currentColor" strokeWidth="2" />
                              </svg>

                              <div className="relative z-10 space-y-3 pt-1">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div
                                      style={linkedExamTheme.badgeStyle}
                                      className={`raad-attachment-icon w-11 h-11 rounded-xl ${linkedExamTheme.badgeBg} border ${linkedExamTheme.badgeBorder} flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105`}
                                    >
                                      <Award
                                        style={linkedExamTheme.iconStyle}
                                        className={`w-5 h-5 ${linkedExamTheme.iconColor}`}
                                      />
                                    </div>
                                    <div className="min-w-0">
                                      <span
                                        style={linkedExamTheme.accentStyle}
                                        className={`text-[11px] font-black block ${linkedExamTheme.badgeText}`}
                                      >
                                        اختبار تفاعلي مربوط
                                      </span>
                                      <div
                                        className={`flex items-center gap-2 text-[11px] font-bold tabular-nums mt-0.5 ${
                                          isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                        }`}
                                      >
                                        <span className="inline-flex items-center gap-1">
                                          <HelpCircle className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                          <span>{linkedEx.questions?.length || 0} سؤال</span>
                                        </span>
                                        <span className="opacity-40">·</span>
                                        <span className="inline-flex items-center gap-1">
                                          <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                          <span>{linkedEx.durationMinutes || 15} د</span>
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <span
                                    className={`text-[10px] font-black px-2 py-1 rounded-lg border shrink-0 tabular-nums ${
                                      isDarkMode
                                        ? 'bg-slate-900/80 border-slate-700 text-amber-300'
                                        : 'bg-white border-slate-200 text-amber-800'
                                    }`}
                                  >
                                    الهدف {linkedEx.targetPercentage || 90}%
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <h4
                                    className={`text-[15px] sm:text-base font-black leading-snug tracking-tight ${
                                      isDarkMode ? 'text-white' : 'text-slate-950'
                                    } ${linkedExamTheme.titleHover}`}
                                  >
                                    {linkedEx.title}
                                  </h4>
                                  {linkedEx.description && (
                                    <p
                                      className={`text-xs leading-relaxed line-clamp-2 ${
                                        isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                      }`}
                                    >
                                      {linkedEx.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div
                                className={`relative z-10 pt-3 border-t flex items-center justify-between gap-2.5 ${
                                  isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                                }`}
                              >
                                <span
                                  className={`text-[11px] font-bold inline-flex items-center gap-1 ${
                                    isDarkMode ? 'text-slate-400' : 'text-slate-600'
                                  }`}
                                >
                                  <Target className="w-3.5 h-3.5 shrink-0" />
                                  <span>تصحيح وتحليل فوري</span>
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleOpenExamPrompt(linkedEx)}
                                  data-preserve-colors={needsLightCtaText ? 'true' : undefined}
                                  style={linkedExamTheme.buttonStyle}
                                  className={`group/btn py-2 px-4 rounded-xl ${linkedExamTheme.button} font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm`}
                                >
                                  <span>{t.startExamBtn}</span>
                                  <ChevronLeft className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover/btn:-translate-x-0.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {/* بطاقات الملفات المربوطة */}
                        {linkedFiles.map((linkedFl) => {
                          const fileLink = linkedFl.url || linkedFl.fileData;
                          const needsLightFileCtaText = !linkedFileTheme.button.includes('text-slate-950');
                          return (
                            <div
                              key={linkedFl.id}
                              style={linkedFileTheme.cardStyle}
                              onClick={
                                fileLink
                                  ? () => {
                                      pauseAllVideos();
                                      setFileForOpenChoice(linkedFl);
                                    }
                                  : undefined
                              }
                              className={`raad-card-interactive raad-attachment-card rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all duration-200 group relative overflow-hidden ${
                                fileLink ? 'cursor-pointer' : ''
                              } ${linkedFileTheme.cardBg}`}
                            >
                              <div
                                className="absolute top-0 left-0 right-0 h-1"
                                style={{
                                  background: `linear-gradient(90deg, ${
                                    activeTheme?.primary || '#10b981'
                                  }, transparent)`,
                                }}
                              />

                              <svg
                                aria-hidden="true"
                                viewBox="0 0 120 120"
                                className="pointer-events-none absolute -bottom-5 -left-5 w-28 h-28 opacity-[0.07] text-emerald-400"
                              >
                                <rect x="26" y="20" width="68" height="80" rx="10" fill="none" stroke="currentColor" strokeWidth="2.5" />
                                <line x1="40" y1="45" x2="80" y2="45" stroke="currentColor" strokeWidth="2.5" />
                                <line x1="40" y1="62" x2="72" y2="62" stroke="currentColor" strokeWidth="2.5" />
                              </svg>

                              <div className="relative z-10 space-y-3 pt-1">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div
                                      style={linkedFileTheme.badgeStyle}
                                      className={`raad-attachment-icon w-11 h-11 rounded-xl ${linkedFileTheme.badgeBg} border ${linkedFileTheme.badgeBorder} flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105`}
                                    >
                                      <FileText
                                        style={linkedFileTheme.iconStyle}
                                        className={`w-5 h-5 ${linkedFileTheme.iconColor}`}
                                      />
                                    </div>
                                    <div className="min-w-0">
                                      <span
                                        style={linkedFileTheme.accentStyle}
                                        className={`text-[11px] font-black block ${linkedFileTheme.badgeText}`}
                                      >
                                        ملف ملخص ومذكرة
                                      </span>
                                      <div
                                        className={`flex items-center gap-1.5 text-[11px] font-bold tabular-nums mt-0.5 ${
                                          isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                        }`}
                                      >
                                        <CheckCircle className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                        <span>جاهز للقراءة والكتابة والتحميل</span>
                                      </div>
                                    </div>
                                  </div>

                                  <span
                                    className={`text-[10px] font-black px-2 py-1 rounded-lg border shrink-0 tabular-nums ${
                                      isDarkMode
                                        ? 'bg-slate-900/80 border-slate-700 text-emerald-300'
                                        : 'bg-white border-slate-200 text-emerald-800'
                                    }`}
                                  >
                                    {linkedFl.fileSize || 'PDF'}
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <h4
                                    className={`text-[15px] sm:text-base font-black leading-snug tracking-tight ${
                                      isDarkMode ? 'text-white' : 'text-slate-950'
                                    } ${linkedFileTheme.titleHover}`}
                                  >
                                    {linkedFl.title || linkedFl.fileName || 'ملف الشرح والملخص'}
                                  </h4>
                                  <p
                                    className={`text-xs leading-relaxed line-clamp-2 ${
                                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                    }`}
                                  >
                                    {linkedFl.description ||
                                      'ملخص ومذكرة مراجعة مرفقة مع هذا الفيديو لتثبيت الأفكار الرئيسية.'}
                                  </p>
                                </div>
                              </div>

                              <div
                                className={`relative z-10 pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${
                                  isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                                }`}
                              >
                                {fileLink ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        pauseAllVideos();
                                        setFileForOpenChoice(linkedFl);
                                      }}
                                      data-preserve-colors={needsLightFileCtaText ? 'true' : undefined}
                                      style={linkedFileTheme.buttonStyle}
                                      className={`group/btn flex-1 py-2 px-3.5 rounded-xl ${linkedFileTheme.button} font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm`}
                                    >
                                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                      <span>فتح وقراءة الملف</span>
                                      <ChevronLeft className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover/btn:-translate-x-0.5" />
                                    </button>

                                    <a
                                      href={fileLink}
                                      download={linkedFl.fileName || 'document.pdf'}
                                      onClick={(e) => e.stopPropagation()}
                                      style={linkedFileTheme.badgeStyle}
                                      className={`py-2 px-3 rounded-xl border transition flex items-center justify-center gap-1 shrink-0 cursor-pointer font-black text-xs whitespace-nowrap ${
                                        isDarkMode
                                          ? `bg-slate-900/90 hover:bg-slate-800 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                          : `bg-white hover:bg-slate-100 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                      }`}
                                      title="تحميل الملف للجهاز"
                                      aria-label="تحميل الملف للجهاز"
                                    >
                                      <Download className="w-3.5 h-3.5 shrink-0" />
                                      <span>تحميل</span>
                                    </a>
                                  </>
                                ) : (
                                  <div
                                    className={`w-full py-2 px-3 rounded-xl font-bold text-xs text-center ${
                                      isDarkMode
                                        ? 'bg-slate-800/80 text-slate-400'
                                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                                    }`}
                                  >
                                    الملف متوفر للمشاهدة
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </main>
    </>
  )}

      {/* ================= PLATFORM FOOTER AT THE VERY BOTTOM ================= */}
      <div data-transparent-overlay="true" className="relative z-10">
        <PlatformFooter
          isDarkMode={isDarkMode}
          systemSettings={systemSettings}
          backgroundTheme={backgroundTheme}
          customBackgroundHex={customBackgroundHex}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
          onNavigateHome={() => {
            if (onBackToCourses) {
              onBackToCourses();
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          onNavigateCourses={onBackToCourses}
          onNavigateHowToUse={() => {
            pauseAllVideos();
            setIsShowingIntroOnLeft(true);
            const leftEl = document.getElementById('left-video-player-container');
            if (leftEl) {
              leftEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }}
        />
      </div>

      {/* Full-Screen Modern Exam System Selector + Per-System Dark/Light Theme Switch */}
      {isMatchingExamToStart && examToStart && (
        <ExamStartOverlay
          exam={examToStart}
          step={examStartStep}
          setStep={setExamStartStep}
          selectedSystem={selectedExamSystem}
          onSelectSystem={handleSelectExamSystem}
          systemThemes={examSystemThemes}
          onSelectSystemTheme={handleSelectExamThemeForSystem}
          resultDisplayMode={selectedResultDisplayMode}
          onSelectResultDisplayMode={setSelectedResultDisplayMode}
          isStartingExam={isStartingExam}
          onConfirmStart={(isTimed) => confirmStartExam(isTimed, selectedExamSystem)}
          onClose={() => {
            setExamToStart(null);
            setExamStartStep(1);
            navigateTo(getCourseRoutePath(resolvedCourseId, 'exams'));
          }}
        />
      )}

      {/* احصائياتي Modal (Immediate Instant Open) */}
      {showStatsModal && (
        <StatsModal
          isOpen={showStatsModal}
          onClose={() => navigateTo(courseFallbackPath)}
          currentUser={currentUser}
          isDarkMode={isDarkMode}
          items={contentItems}
          sections={sections}
          resources={resources}
          watchedVideoIds={optimisticWatchedVideoIds}
          onSelectVideo={(videoItem) => {
            const res = resources.find((r) => r.id === videoItem.resourceId);
            if (res) {
              setSelectedSectionId(res.sectionId);
              setSelectedResourceId(res.id);
            }
            handleSelectVideo(videoItem);
            navigateTo(getCourseRoutePath(resolvedCourseId, 'videos', false));
          }}
        />
      )}

      {/* مجلداتي Modal (Immediate Instant Open) */}
      {showFoldersModal && (
        <ErrorBoundary
          fallbackTitle="تعذر عرض نافذة المجلدات"
          onReset={() => navigateTo(courseFallbackPath)}
        >
          <FoldersModal
            isOpen={showFoldersModal}
            onClose={() => navigateTo(courseFallbackPath)}
            currentUser={currentUser}
            onStartFolderExam={handleStartFolderExam}
            isDarkMode={isDarkMode}
            courseId={activeCourse?.id || 'course_default_1'}
            courseTitle={activeCourse?.title}
            logoUrl={systemSettings.logoUrl}
          />
        </ErrorBoundary>
      )}

      {/* المميزات Modal (Immediate Instant Open) */}
      {showFeaturesModal && (
        <FeaturesModal
          isOpen={showFeaturesModal}
          onClose={() => navigateTo(courseFallbackPath)}
          currentUser={currentUser}
          systemSettings={{
            ...systemSettings,
            features: effectiveFeatures,
            introLesson: effectiveIntroLesson,
          }}
          courseTitle={activeCourse?.title}
          courseId={activeCourse?.id}
          featuresConfig={effectiveFeatures}
          isDarkMode={isDarkMode}
          sections={courseSections}
          resources={courseResources}
          contentItems={courseContentItems}
          allPlatformSections={accessiblePlatformSections}
          allPlatformResources={accessiblePlatformResources}
          allPlatformContentItems={accessiblePlatformContentItems}
          initialView={featuresInitialView}
          onStartDiagnosticExam={(examData) => {
            pauseAllVideos();
            const normalizedDiagQs = normalizeExamQuestionsList(examData.questions);
            if (normalizedDiagQs.length > 0) {
              void prewarmExamImagePacks(normalizedDiagQs);
            }
            const diagExam: ActiveExamPayload = {
              id: `diag_${Date.now()}`,
              title: examData.title,
              questions: normalizedDiagQs,
              isTimed: examData.isTimed,
              durationMinutes: examData.durationMinutes,
              targetPercentage: examData.targetPercentage || 85,
            };
            setExamToStart(null);
            setActiveExam(diagExam);
            navigateTo(`/exam/${encodeURIComponent(diagExam.id)}`);
          }}
          onSelectExam={(exam) => {
            pauseAllVideos();
            handleOpenExamPrompt(exam);
          }}
        />
      )}

      {/* ================= FULL-SCREEN THEATER: الحصة التعريفية ================= */}
      {showIntroModal && (
        <div
          className={`fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#080c14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
          }`}
          dir="rtl"
        >
          {/* Full-Screen Header */}
          <header
            className={`relative z-10 px-4 sm:px-8 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDarkMode ? 'border-slate-800/90 bg-[#0f1623]' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                <Film className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-bold border ${
                      isDarkMode
                        ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    الحصة التعريفية
                  </span>
                  {activeCourse?.title && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-md font-bold border ${
                        isDarkMode
                          ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                      }`}
                    >
                      {activeCourse.title}
                    </span>
                  )}
                </div>
                <h3 className={`text-base sm:text-lg font-extrabold mt-0.5 truncate ${
                  isDarkMode ? 'text-white' : 'text-slate-900'
                }`}>
                  {effectiveIntroLesson.title || 'الحصة التعريفية لشرح المنصة'}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                introVideoRef.current?.pause();
                setShowIntroModal(false);
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-[#131d2f] hover:bg-[#19263d] border-slate-700/80 text-slate-200 hover:text-white'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
            >
              <X className="w-4 h-4" />
              <span>إغلاق والعودة</span>
            </button>
          </header>

          {/* Theater Body */}
          <main className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center justify-center">
            <div className="w-full max-w-5xl space-y-5 my-auto">
              <div
                className={`aspect-video w-full rounded-2xl overflow-hidden border shadow-2xl ${
                  isDarkMode ? 'bg-[#05080f] border-slate-800' : 'bg-[#eef3f9] border-slate-200'
                }`}
              >
                {effectiveIntroLesson.videoUrl ? (
                  <SmartVideoPlayer
                    key={effectiveIntroLesson.videoUrl}
                    url={effectiveIntroLesson.videoUrl}
                    backupUrl={effectiveIntroLesson.backupUrl}
                    title={effectiveIntroLesson.title || 'الحصة التعريفية'}
                    externalVideoRef={introVideoRef}
                    isDarkMode={isDarkMode}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
                    <Video className="w-12 h-12 stroke-[1.5] opacity-40" />
                    <p className="text-sm font-bold">لم يتم رفع فيديو الحصة التعريفية بعد من لوحة التحكم</p>
                  </div>
                )}
              </div>

              {effectiveIntroLesson.description && (
                <div
                  className={`p-5 rounded-2xl border text-xs md:text-sm leading-relaxed ${
                    isDarkMode
                      ? 'bg-[#0f1623] border-slate-800 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-700 shadow-sm'
                  }`}
                >
                  <p className={`font-extrabold mb-1 ${isDarkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                    تفاصيل وتوجيهات الحصة:
                  </p>
                  <p>{effectiveIntroLesson.description}</p>
                </div>
              )}
            </div>
          </main>
        </div>
      )}
      {/* ================= FLOATING MINI-PLAYER (صورة مصغرة مع شعار المنصة) ================= */}
      {isMiniPlayerOpen && activeVideo && (
        <div
          className={`fixed bottom-3 left-3 right-3 sm:right-auto sm:bottom-5 sm:left-5 z-[9999] w-auto sm:w-80 md:w-96 rounded-2xl overflow-hidden shadow-2xl border animate-in slide-in-from-bottom-5 duration-300 select-none flex flex-col transition-all ${
            isDarkMode
              ? 'border-emerald-500/40 bg-[#0f1623]'
              : 'border-emerald-300 bg-white'
          }`}
          dir="rtl"
        >
          {/* Mini-Player Header with Platform Logo & Video Title */}
          <div
            className={`flex items-center justify-between px-3 py-2.5 border-b ${
              isDarkMode
                ? 'bg-[#080c14] border-slate-800 text-white'
                : 'bg-emerald-50/70 border-emerald-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-extrabold ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    منصة أقسام رعد ⚡
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded-md font-bold border ${
                      isDarkMode
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    صورة مصغرة
                  </span>
                </div>
                <div className="text-xs font-bold truncate max-w-[150px] sm:max-w-[200px]" title={activeVideo.title}>
                  {activeVideo.title}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Return to Full Player */}
              <button
                type="button"
                onClick={() => {
                  if (miniVideoRef.current && mainVideoRef.current) {
                    mainVideoRef.current.currentTime = miniVideoRef.current.currentTime;
                    if (!miniVideoRef.current.paused) {
                      mainVideoRef.current.play().catch(() => {});
                    }
                  }
                  setIsMiniPlayerOpen(false);
                  const el = document.getElementById('left-video-player-container');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
                title="تكبير الفيديو للوضع الطبيعي"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>

              {/* Close Mini Player */}
              <button
                type="button"
                onClick={() => {
                  setIsMiniPlayerOpen(false);
                  pauseAllVideos();
                }}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white'
                    : 'bg-rose-100 hover:bg-rose-600 text-rose-700 hover:text-white'
                }`}
                title="إغلاق الصورة المصغرة"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Mini Video Container */}
          <div className={`aspect-video w-full relative overflow-hidden group ${isDarkMode ? 'bg-[#05080f]' : 'bg-[#eef3f9]'}`}>
            {/* Watermark logo inside the mini video player */}
            <div
              className={`absolute top-2 left-2 z-10 pointer-events-none flex items-center gap-1.5 px-2 py-0.5 rounded-md border shadow-md ${
                isDarkMode
                  ? 'bg-black/80 border-white/15 text-white'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
            >
              <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary} />
              <span className={`text-[10px] font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>رعد</span>
            </div>

            <SmartVideoPlayer
              key={`mini-${activeVideo.id}-${resolveVideoUrl(activeVideo)}`}
              url={resolveVideoUrl(activeVideo)}
              backupUrl={activeVideo.backupUrl ? resolveVideoUrl(activeVideo.backupUrl) : undefined}
              title={activeVideo.title}
              externalVideoRef={miniVideoRef}
              isDarkMode={isDarkMode}
              logoUrl={systemSettings.logoUrl}
            />
          </div>
        </div>
      )}

      {/* ================= MODAL: VIEW & PRINT OFFICIAL CERTIFICATE ================= */}
      {currentUser.certificateIssued && showCertificateModal && (
        <CertificateModal
          isOpen={showCertificateModal}
          onClose={() => navigateTo(courseFallbackPath)}
          certificate={currentUser.certificateIssued}
          logoUrl={systemSettings.logoUrl}
          primaryColor={activeTheme?.primary || '#2563eb'}
        />
      )}

      {/* ================= FILE OPEN CHOICE & INTERACTIVE FILE VIEWER ================= */}
      <FileOpenChoiceModal
        file={fileForOpenChoice}
        isDarkMode={isDarkMode}
        onClose={() => setFileForOpenChoice(null)}
        onOpenInside={(selectedFile) => {
          setFileForOpenChoice(null);
          setViewingFile(selectedFile);
        }}
      />

      {viewingFile && (
        <InteractiveFileViewerModal
          file={viewingFile}
          currentUser={currentUser}
          isDarkMode={isDarkMode}
          onClose={() => setViewingFile(null)}
        />
      )}

      {/* Subtle Floating Shortcut: رعد AI */}
      {!showFeaturesModal &&
        !showFoldersModal &&
        !showIntroModal &&
        !showCertificateModal &&
        !viewingFile &&
        !fileForOpenChoice &&
        !activeExam &&
        !examToStart && (
          <button
            type="button"
            onClick={() => navigateTo('/features/raad-ai')}
            aria-label="فتح مساعد رعد AI الذكي"
            title="رعد AI — المساعد الذكي"
            className={`fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 h-11 sm:h-12 px-3.5 sm:px-4 rounded-2xl border shadow-xl flex items-center gap-2 text-xs sm:text-sm font-black transition-all cursor-pointer hover:-translate-y-0.5 ${
              isDarkMode
                ? 'bg-[#111318]/95 border-[#D4AF37]/45 text-[#E2C15A] hover:border-[#E2C15A] hover:bg-[#171A21]'
                : 'bg-[#FAF8F4]/95 border-[#9A7418]/45 text-[#8F6B12] hover:border-[#9A7418] hover:bg-white'
            } ${activeVideo ? 'hidden sm:flex' : 'flex'}`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>رعد AI</span>
          </button>
        )}
    </div>
  );
};
