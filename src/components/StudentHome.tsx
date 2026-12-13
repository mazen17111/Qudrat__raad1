import React, { Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Flame,
  AlertTriangle,
  Lock,
  Layers,
  HelpCircle,
  Download,
  Wrench,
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
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PlatformFooter } from './PlatformFooter';
import { ExamCountdownCard } from './ExamCountdownCard';
import { LessonStudyTimer } from './LessonStudyTimer';
import { PortalBackgroundCanvas } from './PortalBackgroundCanvas';
import { NotificationsBellButton } from './NotificationsBellButton';
import {
  PortalBackgroundTheme,
  BackgroundSurfacePalette,
  getBackgroundSurfacePalette,
} from '../utils/backgroundTheme';
import { useDialect } from '../utils/dialect';
import { isStudentBlockedAfterReset } from '../utils/studentAccountLifecycle';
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
  ExamSystemType
} from '../types';
import {
  db,
  INITIAL_SECTIONS,
  INITIAL_RESOURCES,
  INITIAL_CONTENT_ITEMS,
  resolveVideoUrl,
  isQuotaExceededActive,
} from '../firebase';
import {
  doc,
  getDoc,
  getDocFromCache,
} from 'firebase/firestore';
import { queuePendingUserPatch, flushPendingFirestoreSync } from '../utils/firestoreSyncQueue';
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
  loadCachedContentItems,
  loadCachedResources,
  loadCachedSections,
  saveCatalogToCache,
  syncCatalogFromFirestore,
} from '../utils/firestoreCache';
import { saveStudentSessionDurable } from '../utils/studentSessionStore';
import { ExamStartOverlay } from './ExamStartOverlay';
import { ExamThemeMode, resolveExamTheme, saveManualExamTheme } from '../utils/examThemePreference';
import { FileOpenChoiceModal } from './FileOpenChoiceModal';
import { CatalogWaitingCard } from './CatalogWaitingCard';

import { ExamRunner } from './ExamRunner';
import { InteractiveFileViewerModal } from './InteractiveFileViewerModal';

const StatsModal = React.lazy(() =>
  import('./StatsModal').then((m) => ({ default: m.StatsModal }))
);
const FoldersModal = React.lazy(() =>
  import('./FoldersModal').then((m) => ({ default: m.FoldersModal }))
);
const FeaturesModal = React.lazy(() =>
  import('./FeaturesModal').then((m) => ({ default: m.FeaturesModal }))
);
const CertificateModal = React.lazy(() =>
  import('./CertificateModal').then((m) => ({ default: m.CertificateModal }))
);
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
  onMarkNotificationsRead?: (allReadIds: string[]) => void;
  preloadedSections?: SectionItem[];
  preloadedResources?: ResourceItem[];
  preloadedContentItems?: ContentItem[];
  isWaitingForCatalogDueToQuota?: boolean;
  isRetryingCatalog?: boolean;
  onRetryCatalogSync?: () => void;
}

interface SupervisorContactButtonsProps {
  settings: SystemSettings;
  studentName: string;
  contextText: string;
}

const SupervisorContactButtons: React.FC<SupervisorContactButtonsProps> = ({
  settings,
  studentName,
  contextText,
}) => {
  const rawWhatsapp = settings.whatsappNumber || '966500000000';
  const cleanWhatsapp = rawWhatsapp.replace(/[^0-9]/g, '') || '966500000000';
  const rawTelegram = settings.telegramUsername || '@raad_aksam';
  const cleanTelegram = rawTelegram.replace(/^@/, '').trim() || 'raad_aksam';

  const whatsappMsg = `السلام عليكم، أتواصل معك بخصوص منصة أقسام رعد (${contextText}) - الطالب: ${studentName}`;
  const whatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(whatsappMsg)}`;
  const telegramUrl = `https://t.me/${cleanTelegram}`;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-md mx-auto pt-3">
      {/* WhatsApp Button */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs md:text-sm shadow-xl shadow-emerald-600/30 transition transform hover:scale-[1.02]"
      >
        <MessageCircle className="w-5 h-5 fill-current shrink-0" />
        <span>تواصل واتساب ({rawWhatsapp})</span>
      </a>

      {/* Telegram Button */}
      <a
        href={telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex-1 w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs md:text-sm shadow-xl shadow-sky-600/30 transition transform hover:scale-[1.02]"
      >
        <Send className="w-4 h-4 shrink-0" />
        <span>تواصل تليجرام ({rawTelegram.startsWith('@') ? rawTelegram : `@${rawTelegram}`})</span>
      </a>
    </div>
  );
};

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
    onClick={() => onSelect(sec.id)}
    data-active-menu-item={isSecActive ? 'true' : undefined}
    data-preserve-colors={isSecActive ? 'true' : undefined}
    className={`relative px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer border shrink-0 ${
      isSecActive
        ? 'text-white shadow-sm'
        : bgSurface
        ? 'hover:opacity-95'
        : isDarkMode
        ? 'bg-[#101726]/90 border-slate-800/80 text-slate-300 hover:text-white hover:border-slate-600'
        : 'bg-white text-slate-700 hover:text-slate-950 hover:bg-slate-50 border-slate-200'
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
    <span
      className={`text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
        isSecActive
          ? 'bg-white/20 text-white'
          : isDarkMode
          ? 'bg-slate-800 text-slate-400'
          : 'bg-slate-100 text-slate-600'
      }`}
    >
      {String(sec.order || idx + 1).padStart(2, '0')}
    </span>
    <span>{sec.title}</span>
  </button>
));

const MemoResourceRow = React.memo<{
  res: ResourceItem;
  idx: number;
  isSelected: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  primaryColor?: string;
  onSelect: (id: string) => void;
}>(({ res, idx, isSelected, isDarkMode, bgSurface, primaryColor = '#2563eb', onSelect }) => (
  <button
    type="button"
    onClick={() => onSelect(res.id)}
    title={res.title}
    className={`raad-list-row w-full text-right px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2.5 cursor-pointer transition-all ${
      isSelected
        ? isDarkMode
          ? 'text-white border-r-4'
          : 'text-slate-950 bg-blue-50/90 border-blue-500 border-r-4'
        : bgSurface
        ? 'hover:opacity-95'
        : isDarkMode
        ? 'bg-[#0b1120]/80 border-slate-800/80 text-slate-300 hover:border-slate-600 hover:bg-[#101726]'
        : 'bg-slate-50/80 border-slate-200/80 text-slate-800 hover:bg-white hover:border-slate-300'
    }`}
    style={
      isSelected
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
    <div className="flex items-center gap-2.5 truncate min-w-0">
      <span
        className={`w-6 h-6 rounded-lg text-[11px] font-black tabular-nums flex items-center justify-center shrink-0 ${
          isSelected
            ? 'text-white'
            : isDarkMode
            ? 'bg-slate-800 text-slate-300'
            : 'bg-white text-slate-700 border border-slate-200'
        }`}
        style={isSelected ? { backgroundColor: primaryColor } : undefined}
      >
        {String(res.order || idx + 1).padStart(2, '0')}
      </span>
      <div className="truncate min-w-0">
        <div className={`truncate font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
          {res.title}
        </div>
        {res.description && (
          <div className={`text-[10px] font-medium mt-0.5 truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {res.description}
          </div>
        )}
      </div>
    </div>

    <ChevronLeft
      className={`w-4 h-4 shrink-0 transition-transform ${
        isSelected ? '-translate-x-0.5' : isDarkMode ? 'text-slate-500' : 'text-slate-400'
      }`}
      style={isSelected ? { color: primaryColor } : undefined}
    />
  </button>
));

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
    className={`raad-attachment-card raad-list-row p-3 rounded-xl border space-y-2.5 ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-[#0b1120]/80 border-slate-800/80'
        : 'bg-slate-50/70 border-slate-200'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-2.5 min-w-0">
        <span className={`text-[11px] font-bold tabular-nums mt-0.5 shrink-0 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
          {String(idx + 1).padStart(2, '0')}
        </span>
        <div className="min-w-0">
          <h4 className={`text-xs sm:text-sm font-bold flex items-center gap-1.5 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            <Award className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate">{exam.title}</span>
          </h4>
          {exam.description && (
            <p className={`text-[11px] mt-0.5 line-clamp-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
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
      onClick={() => onStart(exam)}
      data-preserve-colors="true"
      className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition cursor-pointer"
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
      className={`raad-attachment-card raad-list-row p-3 rounded-xl border flex items-center justify-between gap-2.5 text-xs cursor-pointer transition-all group ${
        bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-[#0b1120]/80 border-slate-800/80 hover:border-emerald-500/50 hover:bg-[#101726]'
          : 'bg-slate-50/80 border-slate-200 hover:border-emerald-400 hover:bg-white'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`text-[11px] font-bold tabular-nums shrink-0 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
          {String(idx + 1).padStart(2, '0')}
        </span>
        <div className="raad-attachment-icon p-2 rounded-lg bg-emerald-500/15 text-emerald-500 shrink-0 transition-transform group-hover:scale-105">
          <FileText className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className={`font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>{file.title}</div>
          <div className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {file.fileSize || 'مستند جاهز للفتح'}
          </div>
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
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition shrink-0 cursor-pointer"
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
  onMarkNotificationsRead,
  preloadedSections,
  preloadedResources,
  preloadedContentItems,
  isWaitingForCatalogDueToQuota = false,
  isRetryingCatalog = false,
  onRetryCatalogSync,
}) => {
  const { t } = useDialect();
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
          return parsed;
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
  const [selectedExamTheme, setSelectedExamTheme] = useState<ExamThemeMode>(() =>
    resolveExamTheme('nimr', isDarkMode).mode
  );
  const [isManualExamTheme, setIsManualExamTheme] = useState<boolean>(() =>
    resolveExamTheme('nimr', isDarkMode).isManual
  );
  const [selectedResultDisplayMode, setSelectedResultDisplayMode] = useState<'immediate' | 'my_results'>('immediate');

  const handleOpenExamPrompt = (exam: ContentItem) => {
    const defaultSystem: ExamSystemType = 'nimr';
    const resolved = resolveExamTheme(defaultSystem, isDarkMode);
    setActiveExam(null);
    setExamToStart(exam);
    setExamStartStep(1);
    setSelectedExamSystem(defaultSystem);
    setSelectedExamTheme(resolved.mode);
    setIsManualExamTheme(resolved.isManual);
    setSelectedResultDisplayMode('immediate');
    navigateTo(`/exam/${encodeURIComponent(exam.id)}`);
  };

  const handleSelectExamSystem = (system: ExamSystemType) => {
    setSelectedExamSystem(system);
    const resolved = resolveExamTheme(system, isDarkMode);
    setSelectedExamTheme(resolved.mode);
    setIsManualExamTheme(resolved.isManual);
  };

  const handleSelectExamTheme = (mode: ExamThemeMode) => {
    saveManualExamTheme(mode);
    setSelectedExamTheme(mode);
    setIsManualExamTheme(true);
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

  // Selection State
  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    try {
      const cachedId = localStorage.getItem('raad_cached_selected_section_id');
      if (cachedId && cachedId !== 'sec_hamada') return cachedId;
    } catch (e) {}
    const cachedSecs = loadCachedSections();
    if (cachedSecs && cachedSecs.length > 0) return cachedSecs[0].id;
    return preloadedSections?.[0]?.id || INITIAL_SECTIONS[0]?.id || '';
  });

  const [selectedResourceId, setSelectedResourceId] = useState<string>(() => {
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
      const firstVid = sourceItems.find(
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

  // Optimistic watched video IDs for instantaneous (0ms) feedback
  const [optimisticWatchedVideoIds, setOptimisticWatchedVideoIds] = useState<string[]>(
    () => currentUser.watchedVideoIds || []
  );

  useEffect(() => {
    if (currentUser.watchedVideoIds) {
      setOptimisticWatchedVideoIds(currentUser.watchedVideoIds);
    }
  }, [currentUser.watchedVideoIds]);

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

  // Subscribe to cached local folders store and fallback to TTL-cached catalog ONLY if not preloaded by App.tsx (0 onSnapshot listeners)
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

    const syncFoldersFromStore = () => {
      setFolders(getStudentFoldersSnapshot(currentUser.id).folders);
    };
    syncFoldersFromStore();
    const unsubFolders = subscribeStudentFolders(currentUser.id, syncFoldersFromStore);
    void ensureStudentFoldersLoaded(currentUser.id).catch(() => {});

    return () => {
      cancelled = true;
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
    setIsShowingIntroOnLeft(false);
    setActiveVideo({
      ...vid,
      url: resolveVideoUrl(vid),
      ...(vid.backupUrl ? { backupUrl: resolveVideoUrl(vid.backupUrl) } : {}),
    });
  };

  const watchedSyncTimerRef = React.useRef<number | null>(null);
  const checkedEmptyExamIdsRef = React.useRef<Set<string>>(new Set());

  const scheduleWatchedVideoSync = (videoId: string, watched: boolean) => {
    if (!currentUser.id || currentUser.id.startsWith('tg_')) return;
    queuePendingUserPatch(
      watched
        ? { userId: currentUser.id, watchedAdd: [videoId] }
        : { userId: currentUser.id, watchedRemove: [videoId] }
    );
    if (isQuotaExceededActive()) return;
    if (watchedSyncTimerRef.current) {
      window.clearTimeout(watchedSyncTimerRef.current);
    }
    watchedSyncTimerRef.current = window.setTimeout(() => {
      void flushPendingFirestoreSync();
    }, 8000);
  };

  // Toggle watch confirmation manually with optimistic 0ms latency + debounced/queued Firestore sync
  const handleToggleWatchVideo = async (videoId: string) => {
    const isCurrentlyWatched = optimisticWatchedVideoIds.includes(videoId);
    const updated = isCurrentlyWatched
      ? optimisticWatchedVideoIds.filter((id) => id !== videoId)
      : [...optimisticWatchedVideoIds, videoId];

    // 1. Instant local optimistic update
    setOptimisticWatchedVideoIds(updated);

    // Persist in local student session & persistent account backup immediately
    saveStudentSessionDurable({ ...currentUser, watchedVideoIds: updated });

    // 2. Debounce & queue Firestore sync (prevents spam on rapid toggles and preserves offline/quota changes)
    scheduleWatchedVideoSync(videoId, !isCurrentlyWatched);
  };

  // Automatically activate when video finishes to the end
  const handleVideoEnded = async (videoId: string) => {
    if (optimisticWatchedVideoIds.includes(videoId)) return;
    const updated = [...optimisticWatchedVideoIds, videoId];
    setOptimisticWatchedVideoIds(updated);
    saveStudentSessionDurable({ ...currentUser, watchedVideoIds: updated });
    scheduleWatchedVideoSync(videoId, true);
  };

  const [isStartingExam, setIsStartingExam] = useState<boolean>(false);

  // Start Exam with Timed/Untimed preference and System mode ('nimr' | 'standard' | 'blue')
  const confirmStartExam = async (isTimed: boolean, systemMode: ExamSystemType = selectedExamSystem) => {
    if (!examToStart) return;
    setIsStartingExam(true);
    pauseAllVideos();

    if (examToStart.isExternal && examToStart.url) {
      window.open(examToStart.url, '_blank');
      setExamToStart(null);
      setExamStartStep(1);
      setIsStartingExam(false);
      return;
    }

    let finalQuestions: ExamQuestion[] = Array.isArray(examToStart.questions) ? [...examToStart.questions] : [];

    // 1. Check contentItems in memory and unified localStorage catalog first (0 Firestore reads)
    if (finalQuestions.length === 0) {
      const matchInState = contentItems.find((i) => i.id === examToStart.id);
      if (matchInState && Array.isArray(matchInState.questions) && matchInState.questions.length > 0) {
        finalQuestions = [...matchInState.questions];
      } else {
        const matchInLocal = loadCachedContentItems().find((i) => i.id === examToStart.id);
        if (matchInLocal && Array.isArray(matchInLocal.questions) && matchInLocal.questions.length > 0) {
          finalQuestions = [...matchInLocal.questions];
        }
      }
    }

    // 2. If questions array is still empty in local state, try IndexedDB cache first (0 reads) then Firestore with fast timeout
    if (finalQuestions.length === 0) {
      try {
        const cachedSnap = await getDocFromCache(doc(db, 'content_items', examToStart.id));
        if (cachedSnap.exists()) {
          const cachedData = cachedSnap.data();
          if (Array.isArray(cachedData.questions) && cachedData.questions.length > 0) {
            finalQuestions = cachedData.questions;
          }
        }
      } catch {}
    }

    if (
      finalQuestions.length === 0 &&
      !checkedEmptyExamIdsRef.current.has(examToStart.id) &&
      !isQuotaExceededActive()
    ) {
      try {
        const fetchPromise = getDoc(doc(db, 'content_items', examToStart.id));
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 800));
        const snap = (await Promise.race([fetchPromise, timeoutPromise])) as any;
        if (snap && snap.exists && snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.questions) && data.questions.length > 0) {
            finalQuestions = data.questions;
            setContentItems((prev) => {
              const updated = prev.map((it) =>
                it.id === examToStart.id ? { ...it, questions: data.questions } : it
              );
              saveCatalogToCache({ contentItems: updated }, { emit: false, markSynced: false });
              return updated;
            });
          } else {
            checkedEmptyExamIdsRef.current.add(examToStart.id);
          }
        } else if (snap) {
          checkedEmptyExamIdsRef.current.add(examToStart.id);
        }
      } catch (err) {
        console.warn('Fast questions fetch finished or timed out:', err);
      }
    }

    // 3. High-yield practice fallback: if exam is still empty, populate practice questions so student is NEVER blocked!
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
        }
      ];
    }

    const nextExamPayload: ActiveExamPayload = {
      id: examToStart.id,
      title: examToStart.title,
      questions: finalQuestions,
      isTimed,
      examSystem: systemMode,
      examIsDarkMode: selectedExamTheme === 'dark',
      resultDisplayMode: selectedResultDisplayMode,
      durationMinutes: examToStart.durationMinutes || 15,
      targetPercentage: examToStart.targetPercentage || 90,
    };
    setActiveExam(nextExamPayload);
    setExamToStart(null);
    setExamStartStep(1);
    setIsStartingExam(false);
    navigateTo(`/exam/${encodeURIComponent(nextExamPayload.id)}`, {
      replace: route.kind === 'exam',
    });
  };

  // Start folder exam from FoldersModal
  const handleStartFolderExam = (folderTitle: string, questions: ExamQuestion[], isTimed: boolean, folderId?: string) => {
    const resolvedTheme = resolveExamTheme('nimr', isDarkMode);
    const nextExamPayload: ActiveExamPayload = {
      id: `folder_${Date.now()}`,
      title: `اختبار ${folderTitle}`,
      questions,
      isTimed,
      examIsDarkMode: resolvedTheme.mode === 'dark',
      durationMinutes: Math.max(5, questions.length * 2),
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
      const resolved = resolveExamTheme(defaultSystem, isDarkMode);
      setActiveExam(null);
      setExamToStart(matched);
      setExamStartStep(1);
      setSelectedExamSystem(defaultSystem);
      setSelectedExamTheme(resolved.mode);
      setIsManualExamTheme(resolved.isManual);
      setSelectedResultDisplayMode('immediate');
    }
  }, [route, contentItems, activeExam, examToStart, isDarkMode, setActiveExam, setExamToStart]);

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

  // Keep activeVideo strictly synced to the unlocked effectiveResourceId
  useEffect(() => {
    if (!effectiveResourceId) {
      setActiveVideo(null);
      return;
    }
    const vids = contentItems.filter((i) => i.resourceId === effectiveResourceId && i.type === 'video');
    if (vids.length > 0) {
      if (!activeVideo || !vids.some((v) => v.id === activeVideo.id)) {
        setActiveVideo(vids[0]);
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

  const handleSelectSection = useCallback((sectionId: string) => {
    pauseAllVideos();
    setSelectedSectionId(sectionId);
  }, []);

  const handleSelectResource = useCallback((resourceId: string) => {
    pauseAllVideos();
    setSelectedResourceId(resourceId);
  }, []);

  const selectedSectionObj = useMemo(
    () => courseSections.find((s) => s.id === effectiveSectionId),
    [courseSections, effectiveSectionId]
  );

  const selectedResourceObj = useMemo(
    () => currentSectionResources.find((r) => r.id === effectiveResourceId),
    [currentSectionResources, effectiveResourceId]
  );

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

  // ================= 1. CHECK PLATFORM LOCK & SELECTIVE ACCESS =================
  const isWhitelisted = currentUser.isIndividuallyWhitelisted === true;
  const isBlacklisted = isStudentBlockedAfterReset(currentUser);

  // Case A: Student is individually blocked (always overrides global lock)
  if (isBlacklisted) {
    const reason = currentUser.blockedReason || 'supervisor';

    return (
      <div className="min-h-screen bg-[#080c14] flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full">
          {reason === 'maintenance' ? (
            <div className="space-y-6 w-full">
              <div className="mx-auto w-20 h-20 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Wrench className="w-10 h-10" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold">يوجد صيانة حالياً بالمنصة</h1>
              <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || systemSettings.maintenanceMessage || 'يوجد صيانة حالياً في المنصة، سنعود قريباً بإذن الله.'}
              </div>

              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="صيانة بالمنصة"
              />
            </div>
          ) : reason === 'subscription' ? (
            <div className="space-y-6 w-full">
              <div className="mx-auto w-20 h-20 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <MessageCircle className="w-10 h-10" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold">تم انتهاء اشتراكك</h1>
              <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || 'تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت'}
              </div>

              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="تجديد الاشتراك"
              />
            </div>
          ) : (
            <div className="space-y-6 w-full">
              <div className="mx-auto w-20 h-20 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <ShieldAlert className="w-10 h-10" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold text-rose-400">قام المشرف بقفل المنصة عليك</h1>
              <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || 'تم تعليق وصول حسابك للمنصة من قبل الإدارة. يرجى التواصل مع المشرف للاستفسار.'}
              </div>

              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="استفسار عن قفل المنصة"
              />
            </div>
          )}

          <div className="pt-8">
            <button
              onClick={onLogout}
              className="px-6 py-2.5 rounded-xl bg-[#0f1623] hover:bg-slate-800 text-slate-300 text-xs md:text-sm font-bold border border-slate-800 transition cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>

        <PlatformFooter
          isDarkMode={true}
          systemSettings={systemSettings}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
        />
      </div>
    );
  }

  // Case B: Platform is Locked globally (unless individually whitelisted)
  if (systemSettings.isPlatformLocked && !isWhitelisted) {
    const isMaintenance = systemSettings.lockReason === 'maintenance';
    const whatsappNum = systemSettings.whatsappNumber || '966500000000';
    const whatsappUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(`السلام عليكم، أرغب في تفعيل وتجديد اشتراكي في منصة أقسام رعد - الطالب: ${currentUser.name}`)}`;

    return (
      <div className="min-h-screen bg-[#080c14] flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full">
          {isMaintenance ? (
            <div className="space-y-6 w-full">
              <div className="mx-auto w-20 h-20 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Wrench className="w-10 h-10" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold">يوجد صيانة حالياً بالمنصة</h1>
              <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-300 text-sm md:text-base leading-relaxed">
                {systemSettings.maintenanceMessage || systemSettings.lockMessage || 'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.'}
              </div>

              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="صيانة بالمنصة"
              />
            </div>
          ) : (
            <div className="space-y-6 w-full">
              <div className="mx-auto w-20 h-20 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <MessageCircle className="w-10 h-10" />
              </div>
              <h1 className="text-2xl md:text-3xl font-bold">تفعيل وانتهاء الاشتراك</h1>
              <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-300 text-sm md:text-base leading-relaxed">
                {systemSettings.subscriptionMessage || systemSettings.lockMessage || 'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.'}
              </div>

              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="تفعيل وانتهاء الاشتراك"
              />
            </div>
          )}

          <div className="pt-8">
            <button
              onClick={onLogout}
              className="px-6 py-2.5 rounded-xl bg-[#0f1623] hover:bg-slate-800 text-slate-300 text-xs md:text-sm font-bold border border-slate-800 transition cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>

        <PlatformFooter
          isDarkMode={true}
          systemSettings={systemSettings}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
        />
      </div>
    );
  }

  // ================= 2. CHECK SUBSCRIPTION EXPIRATION =================
  if (isSubscriptionExpired && totalDays > 0 && !currentUser.isUnlimited && !isVipActive && !isCounterPaused) {
    return (
      <div className="min-h-screen bg-[#080c14] flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full space-y-6">
          <div className="w-20 h-20 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
            <Clock className="w-10 h-10" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold">انتهاء مدة الاشتراك</h1>
          <div className="p-6 rounded-2xl bg-[#0f1623] border border-slate-800 text-slate-200 text-base font-bold leading-relaxed">
            تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت
          </div>

          <SupervisorContactButtons
            settings={systemSettings}
            studentName={currentUser.name}
            contextText="انتهاء مدة الاشتراك"
          />

          <div>
            <button
              onClick={onLogout}
              className="px-8 py-3 rounded-xl bg-[#0f1623] hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs md:text-sm font-bold transition cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>

        <PlatformFooter
          isDarkMode={true}
          systemSettings={systemSettings}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
        />
      </div>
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
        className={`sticky top-0 z-30 px-4 sm:px-6 lg:px-10 h-16 sm:h-[76px] border-b backdrop-blur-xl flex items-center justify-between gap-3 transition ${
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
        {/* Zone 1: Clickable Brand + Course Identity (replaces Back button cleanly) */}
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
          className="flex items-center gap-3 min-w-0 text-right cursor-pointer group"
        >
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="sm"
            primaryColor={activeTheme?.primary || '#2563eb'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate group-hover:opacity-85 transition">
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
            <p className={`text-[11px] truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {t.welcomeShort} {currentUser.name}
            </p>
          </div>
        </button>

        {/* Zone 3: Compact Utility Controls (without Back button) */}
        <div className="flex items-center gap-2 shrink-0">
          <NotificationsBellButton
            notifications={systemSettings.notifications}
            studentId={currentUser?.id}
            telegramId={currentUser?.telegramId}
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
            isDarkMode={isDarkMode}
          />
        </div>
      </header>

      {/* ================= 2. UNIFIED WORKSPACE COMMAND & SUBSCRIPTION BAR ================= */}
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
        className={`relative z-20 border-b px-4 sm:px-6 lg:px-10 py-3 ${
          bgSurface
            ? ''
            : isDarkMode
            ? 'bg-[#0b1120]/90 border-slate-800/70'
            : 'bg-slate-50/90 border-slate-200'
        }`}
      >
        <div className="max-w-[1700px] mx-auto flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Quick Student Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => navigateTo('/features')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-amber-500/12 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
                  : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
              }`}
              title="المميزات الإضافية"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{t.featuresBtn}</span>
            </button>

            <button
              onClick={() => navigateTo('/stats')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-[#101726] border-slate-800 text-slate-200 hover:border-slate-600'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-blue-500" />
              <span>{t.statsBtn}</span>
            </button>

            <button
              onClick={() => navigateTo('/folders')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-[#101726] border-slate-800 text-slate-200 hover:border-slate-600'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Folder className="w-3.5 h-3.5 text-amber-500" />
              <span>{t.foldersBtn}</span>
            </button>

            {currentUser.certificateIssued && (
              <button
                onClick={() => {
                  try {
                    sessionStorage.setItem(CERTIFICATE_ORIGIN_KEY, 'course');
                  } catch {}
                  navigateTo('/certificate');
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                    : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                }`}
                title="عرض وطباعة شهادتي المعتمدة"
              >
                <Award className="w-3.5 h-3.5 text-amber-400" />
                <span>شهادتي</span>
              </button>
            )}

            {/* Inline Compact Subscription Pill / Meter */}
            {(isVipActive || currentUser.isUnlimited || isCounterPaused || (totalDays > 0 && currentUser.subscriptionEndDate)) && (
              <div
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                  isVipActive
                    ? isDarkMode
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                      : 'bg-amber-50 border-amber-300 text-amber-800'
                    : isCounterPaused
                    ? isDarkMode
                      ? 'bg-purple-500/10 border-purple-500/35 text-purple-300'
                      : 'bg-purple-50 border-purple-300 text-purple-800'
                    : isDarkMode
                    ? 'bg-[#101726] border-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                {isVipActive ? (
                  <>
                    <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>عضوية VIP دائمة</span>
                  </>
                ) : currentUser.isUnlimited ? (
                  <>
                    <InfinityIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>اشتراك مفتوح دائم</span>
                  </>
                ) : isCounterPaused ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span className="tabular-nums">موقوف مؤقتاً ({daysLeft} يوم)</span>
                  </>
                ) : (
                  <div className="flex items-center gap-2.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span>متبقي {daysLeft} يوم</span>
                    <div
                      data-progress-track="true"
                      className={`w-20 sm:w-24 h-2 rounded-full overflow-hidden ${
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
            )}
          </div>

          <ExamCountdownCard
            studentId={currentUser.id}
            telegramId={currentUser.telegramId}
            currentUser={currentUser}
            remoteExamDate={currentUser.examCountdownDate}
            remoteExamStartDate={currentUser.examCountdownStartDate}
            isDarkMode={isDarkMode}
          />
        </div>
      </div>

      {/* ================= CUSTOM RED MESSAGE FOR THIS STUDENT ================= */}
      {currentUser.customRedMessage && currentUser.customRedMessage.trim() !== '' && currentUser.isRedMessageActive !== false && (
        <div className="w-full max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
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
        <div className="w-full max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-10 pt-4">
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
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 text-xs md:text-sm font-bold ${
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

      {/* Prominent Live Stream Banner */}
      {systemSettings.liveStream?.isActive && (
        <div className="px-4 sm:px-6 lg:px-10 pt-4 max-w-[1700px] mx-auto w-full">
          <div
            data-preserve-colors="true"
            className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-rose-950 via-purple-950 to-slate-900 border border-rose-500/60 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-rose-600 flex items-center justify-center text-white shrink-0">
                <Tv className="w-6 h-6" />
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold text-rose-400">بث مباشر الآن</span>
                <h2 className="text-lg md:text-2xl font-bold text-white">
                  {systemSettings.liveStream.title}
                </h2>
                <p className="text-xs text-slate-300">بتقديم: {systemSettings.liveStream.hostName}</p>
              </div>
            </div>

            <a
              href={systemSettings.liveStream.streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs md:text-sm transition shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>الانضمام للبث المباشر الآن</span>
            </a>
          </div>
        </div>
      )}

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
          {/* Section Switcher Rail */}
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
            className={`relative z-10 px-4 sm:px-6 lg:px-10 py-3 border-b overflow-x-auto ${
              bgSurface
                ? ''
                : isDarkMode
                ? 'border-slate-800/80 bg-[#080c14]/75'
                : 'border-slate-200 bg-white/85'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-max max-w-[1700px] mx-auto">
              <span className={`text-xs font-bold ml-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                {t.sectionsHeader}
              </span>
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

          {/* ================= MAIN ARCHITECTURAL LEARNING WORKSPACE ================= */}
          <main
            data-portal-main="true"
            className="relative z-10 flex-1 px-4 sm:px-6 lg:px-10 py-5 md:py-7 max-w-[1700px] mx-auto w-full"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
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

                  {/* 2. Section Resources / Sources */}
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className={`text-xs font-extrabold flex items-center gap-1.5 tabular-nums ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: activeTheme?.primary || '#2563eb' }} />
                        <span>{t.resourcesHeader} ({currentSectionResources.length})</span>
                      </span>
                      <span className="text-[11px] font-bold truncate max-w-[55%]" style={{ color: activeTheme?.accent || '#2563eb' }}>
                        {selectedSectionObj?.title}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {currentSectionResources.length === 0 ? (
                        <div className="py-5 text-center text-xs text-slate-500 font-bold">
                          لا توجد مصادر في هذا القسم بعد
                        </div>
                      ) : (
                        currentSectionResources.map((res, rIdx) => (
                          <MemoResourceRow
                            key={res.id}
                            res={res}
                            idx={rIdx}
                            isSelected={effectiveResourceId === res.id}
                            isDarkMode={isDarkMode}
                            bgSurface={bgSurface}
                            primaryColor={activeTheme?.primary}
                            onSelect={handleSelectResource}
                          />
                        ))
                      )}
                    </div>
                  </div>

                  {/* 3. Resource Content Tabs & Items */}
                  {effectiveResourceId && (
                    <div className="p-4 space-y-3.5">
                      {/* Active Resource Highlight Banner («المصدر الحالي») */}
                      {selectedResourceObj && (
                        <div
                          style={
                            bgSurface
                              ? {
                                  backgroundColor: bgSurface.menuItemBg,
                                  borderColor: bgSurface.menuBorder,
                                  color: bgSurface.textPrimary,
                                }
                              : isDarkMode
                              ? {
                                  borderColor: `${activeTheme?.primary || '#2563eb'}55`,
                                  backgroundColor: `${activeTheme?.primary || '#2563eb'}14`,
                                }
                              : {
                                  borderColor: `${activeTheme?.primary || '#2563eb'}45`,
                                  backgroundColor: `${activeTheme?.primary || '#2563eb'}0d`,
                                }
                          }
                          className="p-3 rounded-2xl border flex items-start gap-2.5 transition-colors"
                        >
                          <div
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0 mt-0.5"
                            style={{ backgroundColor: activeTheme?.primary || '#2563eb' }}
                          >
                            <Folder className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[10px] font-black tracking-wide"
                                style={{ color: activeTheme?.accent || activeTheme?.primary || '#2563eb' }}
                              >
                                المصدر الحالي
                              </span>
                              <span
                                className={`text-[10px] font-bold tabular-nums shrink-0 ${
                                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                }`}
                              >
                                {resourceVideos.length} فيديو · {resourceExams.length} اختبار · {resourceFiles.length} ملف
                              </span>
                            </div>
                            <h4
                              className={`text-sm font-black truncate mt-0.5 ${
                                isDarkMode ? 'text-white' : 'text-slate-950'
                              }`}
                            >
                              {selectedResourceObj.title}
                            </h4>
                            {selectedResourceObj.description && (
                              <p
                                className={`text-[11px] mt-0.5 line-clamp-2 ${
                                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                                }`}
                              >
                                {selectedResourceObj.description}
                              </p>
                            )}
                          </div>
                        </div>
                      )}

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

                      {activeTab === 'videos' && (
                        <div className="space-y-1.5">
                          {resourceVideos.length === 0 ? (
                            <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noVideosMsg}</div>
                          ) : (
                            resourceVideos.map((v, vIdx) => (
                              <MemoVideoRow
                                key={v.id}
                                video={v}
                                idx={vIdx}
                                isWatched={optimisticWatchedVideoSet.has(v.id)}
                                isCurrent={activeVideo?.id === v.id}
                                isDarkMode={isDarkMode}
                                bgSurface={bgSurface}
                                primaryColor={activeTheme?.primary}
                                accentColor={activeTheme?.accent}
                                onSelect={handleSelectVideo}
                              />
                            ))
                          )}
                        </div>
                      )}

                      {activeTab === 'exams' && (
                        <div className="space-y-2">
                          {resourceExams.length === 0 ? (
                            <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noExamsMsg}</div>
                          ) : (
                            resourceExams.map((ex, exIdx) => (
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
                          ) : (
                            resourceFiles.map((file, fIdx) => (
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
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 shrink-0">
                          <Film className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs sm:text-sm font-bold text-amber-500 block">
                            الحصة التعريفية لشرح المنصة
                          </span>
                          <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                            شاهد فيديو التوجيهات لشرح طريقة المذاكرة والتدرب
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          pauseAllVideos();
                          setIsShowingIntroOnLeft(false);
                        }}
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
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

                    <div className="mt-5 space-y-1.5">
                      <h2 className={`text-lg md:text-2xl font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {effectiveIntroLesson.title || 'الحصة التعريفية لشرح المنصة'}
                      </h2>
                      {effectiveIntroLesson.description && (
                        <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                          {effectiveIntroLesson.description}
                        </p>
                      )}
                    </div>
                  </div>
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
                      {/* Stage Top Header: Breadcrumb Title + Watch Confirmation + PiP */}
                      <div
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuItemBg,
                                borderColor: bgSurface.menuBorder,
                              }
                            : undefined
                        }
                        className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
                          bgSurface
                            ? ''
                            : isDarkMode
                            ? 'bg-[#0b1120] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold flex-wrap">
                            <span className={isDarkMode ? 'text-slate-400' : 'text-slate-500'}>
                              {selectedSectionObj?.title}
                            </span>
                            <span className={isDarkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                            <span
                              style={{ color: activeTheme?.accent || activeTheme?.primary || '#3b82f6' }}
                              className="inline-flex items-center gap-1 font-extrabold truncate"
                            >
                              <Folder className="w-3 h-3 shrink-0" />
                              <span>المصدر: {selectedResourceObj?.title || 'عام'}</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'} truncate`}>
                              {activeVideoItem.title}
                            </span>
                            {isWatched ? (
                              <span className="text-[11px] font-bold text-emerald-500 flex items-center gap-1 shrink-0">
                                <CheckCircle className="w-3.5 h-3.5" />
                                <span>تمت المشاهدة</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-amber-500 shrink-0">غير مؤكد</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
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

                  {/* Video Info & Description */}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className={`text-base sm:text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {activeVideoItem.title}
                      </h2>
                      {isWatched && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-[11px] font-bold flex items-center gap-1.5">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>تمت المشاهدة وحفظ الإنجاز</span>
                        </span>
                      )}
                    </div>

                    {activeVideoItem.description && (
                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-700'}`}>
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

                  {/* ================= الملحقات المربوطة بالفيديو — واجهة عرض سينمائية برسومات شفافة ================= */}
                  {(linkedExams.length > 0 || linkedFiles.length > 0) && (
                    <div
                      className={`pt-3 mt-0.5 border-t space-y-3 ${
                        isDarkMode ? 'border-slate-800/80' : 'border-slate-200/90'
                      }`}
                    >
                      {/* Clean Unboxed Section Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3">
                          <div
                            data-preserve-colors="true"
                            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-md ring-1 ring-white/25"
                            style={{
                              background: `linear-gradient(135deg, ${activeTheme?.primary || '#2563eb'}, ${
                                activeTheme?.secondary || activeTheme?.primary || '#1d4ed8'
                              })`,
                            }}
                          >
                            <Layers className="w-4 h-4 text-white" />
                          </div>
                          <div>
                            <h3
                              className={`text-sm sm:text-base font-black tracking-tight leading-snug ${
                                isDarkMode ? 'text-white' : 'text-slate-950'
                              }`}
                            >
                              الملحقات المربوطة بهذا الفيديو
                            </h3>
                            <p
                              className={`text-xs font-medium mt-0.5 ${
                                isDarkMode ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            >
                              تطبيقات وملخصات مخصصة لتثبيت وفهم الدرس بالكامل
                            </p>
                          </div>
                        </div>

                        <div
                          className={`flex items-center gap-2 text-xs font-bold tabular-nums ${
                            isDarkMode ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          {linkedExams.length > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <Award
                                style={linkedExamTheme.iconStyle}
                                className={`w-4 h-4 ${linkedExamTheme.iconColor}`}
                              />
                              <span>
                                {linkedExams.length} {linkedExams.length === 1 ? 'اختبار تفاعلي' : 'اختبارات تفاعلية'}
                              </span>
                            </span>
                          )}
                          {linkedExams.length > 0 && linkedFiles.length > 0 && (
                            <span className={isDarkMode ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                              ·
                            </span>
                          )}
                          {linkedFiles.length > 0 && (
                            <span className="inline-flex items-center gap-1.5">
                              <FileText
                                style={linkedFileTheme.iconStyle}
                                className={`w-4 h-4 ${linkedFileTheme.iconColor}`}
                              />
                              <span>
                                {linkedFiles.length} {linkedFiles.length === 1 ? 'مذكرة مراجعة' : 'مذكرات مراجعة'}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Wide Sculpted Landscape Showcase Panels */}
                      <div className="space-y-3">
                        {/* ================= بطاقات الاختبارات المربوطة ================= */}
                        {linkedExams.map((linkedEx) => {
                          const needsLightCtaText = !linkedExamTheme.button.includes('text-slate-950');
                          const cleanId = linkedEx.id.replace(/[^a-zA-Z0-9_-]/g, '');
                          const examGlowId = `examStageGlow_${cleanId}`;
                          const examFadeId = `examStageFade_${cleanId}`;
                          return (
                            <div
                              key={linkedEx.id}
                              style={linkedExamTheme.cardStyle}
                              className={`raad-card-interactive raad-attachment-card rounded-[26px] border-[1.5px] transition-all duration-300 hover:-translate-y-0.5 group relative overflow-hidden ${linkedExamTheme.cardBg}`}
                            >
                              {/* Layered Rich Transparent Vector Artwork Across Wide Canvas */}
                              <div
                                data-transparent-overlay="true"
                                className="pointer-events-none select-none absolute inset-0 overflow-hidden"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 760 220"
                                  fill="none"
                                  preserveAspectRatio="xMinYMid slice"
                                  style={linkedExamTheme.iconStyle}
                                  className={`w-full h-full ${linkedExamTheme.iconColor}`}
                                >
                                  <defs>
                                    <radialGradient id={examGlowId} cx="22%" cy="55%" r="48%">
                                      <stop offset="0%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.24' : '0.16'} />
                                      <stop offset="55%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.09' : '0.05'} />
                                      <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                                    </radialGradient>
                                    <linearGradient id={examFadeId} x1="0%" y1="0%" x2="100%" y2="0%">
                                      <stop offset="0%" stopColor="white" stopOpacity="1" />
                                      <stop offset="58%" stopColor="white" stopOpacity="0.88" />
                                      <stop offset="100%" stopColor="white" stopOpacity="0.16" />
                                    </linearGradient>
                                    <mask id={`${examFadeId}_mask`}>
                                      <rect width="760" height="220" fill={`url(#${examFadeId})`} />
                                    </mask>
                                  </defs>

                                  {/* Soft Ambient Left Stage Spotlight */}
                                  <rect width="760" height="220" fill={`url(#${examGlowId})`} />

                                  <g mask={`url(#${examFadeId}_mask)`}>
                                    {/* Precision Architectural Coordinate Dots */}
                                    <g opacity={isDarkMode ? '0.22' : '0.16'}>
                                      <circle cx="340" cy="36" r="1.8" fill="currentColor" />
                                      <circle cx="364" cy="36" r="1.8" fill="currentColor" />
                                      <circle cx="388" cy="36" r="1.8" fill="currentColor" />
                                      <circle cx="340" cy="58" r="1.8" fill="currentColor" />
                                      <circle cx="364" cy="58" r="1.8" fill="currentColor" />
                                      <circle cx="388" cy="58" r="1.8" fill="currentColor" />
                                      <circle cx="44" cy="182" r="2" fill="currentColor" />
                                      <circle cx="64" cy="182" r="2" fill="currentColor" />
                                      <circle cx="44" cy="198" r="2" fill="currentColor" />
                                    </g>

                                    {/* Sweeping Orbital Radar & Protractor Rings */}
                                    <g
                                      opacity={isDarkMode ? '0.22' : '0.16'}
                                      className="transition-transform duration-500 origin-[190px_115px] group-hover:scale-105 group-hover:rotate-2"
                                    >
                                      <circle cx="190" cy="115" r="98" stroke="currentColor" strokeWidth="1.4" strokeDasharray="7 5" />
                                      <circle cx="190" cy="115" r="74" stroke="currentColor" strokeWidth="1.2" />
                                      <circle cx="190" cy="115" r="48" stroke="currentColor" strokeWidth="1.1" strokeDasharray="3 5" />
                                      <path d="M190 12V24M190 206V218M87 115H99M281 115H293" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

                                      {/* Tilted Interactive Quiz Card Silhouette */}
                                      <g transform="translate(88 46) rotate(-7)">
                                        <rect
                                          x="0"
                                          y="0"
                                          width="98"
                                          height="124"
                                          rx="15"
                                          stroke="currentColor"
                                          strokeWidth="1.8"
                                          fill="currentColor"
                                          fillOpacity="0.10"
                                        />
                                        <rect x="14" y="16" width="46" height="8" rx="4" fill="currentColor" fillOpacity="0.34" />
                                        <path d="M15 40H82M15 56H74M15 72H58" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                        {/* Multiple-Choice Option Circles */}
                                        <circle cx="20" cy="94" r="5" stroke="currentColor" strokeWidth="1.5" />
                                        <path d="M32 94H78" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                                        <circle cx="20" cy="109" r="5" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
                                        <path d="M32 109H68" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                                      </g>

                                      {/* Verified Completion Seal Overlapping Quiz Card */}
                                      <g transform="translate(174 128)">
                                        <circle cx="0" cy="0" r="24" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
                                        <path d="M-9 0L-3 6L10 -7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                                      </g>

                                      {/* Sculpted Trophy Chalice & Rising Mastery Chart */}
                                      <g transform="translate(226 52)">
                                        <path
                                          d="M12 6H48V24C48 35 40 43 30 43C20 43 12 35 12 24V6Z"
                                          stroke="currentColor"
                                          strokeWidth="1.7"
                                          fill="currentColor"
                                          fillOpacity="0.12"
                                          strokeLinejoin="round"
                                        />
                                        <path d="M12 12H4C4 21 8 27 14 27M48 12H56C56 21 52 27 46 27" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                                        <path d="M30 43V56M20 56H40" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                                      </g>

                                      {/* Stepped Performance Bars */}
                                      <rect x="218" y="142" width="11" height="28" rx="3.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.3" />
                                      <rect x="234" y="130" width="11" height="40" rx="3.5" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.3" />
                                      <rect x="250" y="116" width="11" height="54" rx="3.5" fill="currentColor" fillOpacity="0.34" stroke="currentColor" strokeWidth="1.3" />
                                      <rect x="266" y="100" width="11" height="70" rx="3.5" fill="currentColor" fillOpacity="0.42" stroke="currentColor" strokeWidth="1.3" />
                                    </g>

                                    {/* Mid-Field Geometric Accents & Energy Sparks */}
                                    <g opacity={isDarkMode ? '0.20' : '0.15'}>
                                      <path d="M326 86L312 106H324L319 124L336 102H324L326 86Z" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />
                                      <polygon points="418,46 436,56 436,76 418,86 400,76 400,56" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.08" />
                                      <polygon points="366,154 380,178 352,178" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.09" />
                                      <path d="M446 138L450 148L460 152L450 156L446 166L442 156L432 152L442 148L446 138Z" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.20" />
                                      <circle cx="520" cy="48" r="14" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" />
                                    </g>
                                  </g>
                                </svg>
                              </div>

                              {/* Content & Action Split Row */}
                              <div className="relative z-10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
                                {/* Right Side (RTL Primary Info) */}
                                <div className="flex items-start gap-4 min-w-0 flex-1">
                                  <div
                                    style={linkedExamTheme.badgeStyle}
                                    className={`raad-attachment-icon w-14 h-14 rounded-2xl ${linkedExamTheme.badgeBg} border ${linkedExamTheme.badgeBorder} flex items-center justify-center shrink-0 shadow-md backdrop-blur-sm transition-transform duration-300 group-hover:scale-105`}
                                  >
                                    <Award
                                      style={linkedExamTheme.iconStyle}
                                      className={`w-7 h-7 ${linkedExamTheme.iconColor}`}
                                    />
                                  </div>

                                  <div className="min-w-0 space-y-2 flex-1">
                                    {/* Unboxed Metadata Kicker Line */}
                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-extrabold tabular-nums">
                                      <span
                                        style={linkedExamTheme.accentStyle}
                                        className={linkedExamTheme.badgeText}
                                      >
                                        اختبار تفاعلي مربوط
                                      </span>
                                      <span className={isDarkMode ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                                        ·
                                      </span>
                                      <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                                        الهدف {linkedEx.targetPercentage || 90}%
                                      </span>
                                    </div>

                                    {/* Bold Headline */}
                                    <h4
                                      className={`text-lg sm:text-xl font-black transition-colors leading-snug tracking-tight ${
                                        isDarkMode ? 'text-white' : 'text-slate-950'
                                      } ${linkedExamTheme.titleHover}`}
                                    >
                                      {linkedEx.title}
                                    </h4>

                                    {linkedEx.description && (
                                      <p
                                        className={`text-xs sm:text-sm leading-relaxed line-clamp-2 max-w-2xl ${
                                          isDarkMode ? 'text-slate-300' : 'text-slate-700'
                                        }`}
                                      >
                                        {linkedEx.description}
                                      </p>
                                    )}

                                    {/* Clean Inline Metrics Strip */}
                                    <div
                                      className={`pt-1 flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-bold tabular-nums ${
                                        isDarkMode ? 'text-slate-200' : 'text-slate-800'
                                      }`}
                                    >
                                      <span
                                        style={linkedExamTheme.accentStyle}
                                        className={`inline-flex items-center gap-1.5 ${linkedExamTheme.info}`}
                                      >
                                        <HelpCircle className="w-4 h-4 shrink-0" />
                                        <span>{linkedEx.questions?.length || 0} سؤال</span>
                                      </span>
                                      <span
                                        className={`h-3.5 w-px ${
                                          isDarkMode ? 'bg-white/20' : 'bg-slate-300'
                                        }`}
                                        aria-hidden="true"
                                      />
                                      <span
                                        style={linkedExamTheme.accentStyle}
                                        className={`inline-flex items-center gap-1.5 ${linkedExamTheme.info}`}
                                      >
                                        <Clock className="w-4 h-4 shrink-0" />
                                        <span>{linkedEx.durationMinutes || 15} دقيقة</span>
                                      </span>
                                      <span
                                        className={`h-3.5 w-px hidden sm:inline-block ${
                                          isDarkMode ? 'bg-white/20' : 'bg-slate-300'
                                        }`}
                                        aria-hidden="true"
                                      />
                                      <span
                                        className={`hidden sm:inline-flex items-center gap-1.5 ${
                                          isDarkMode ? 'text-slate-300' : 'text-slate-700'
                                        }`}
                                      >
                                        <Target className="w-3.5 h-3.5 shrink-0" />
                                        <span>تصحيح وتحليل فوري</span>
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Left Side (RTL Prominent Action Rail) */}
                                <div className="shrink-0 flex items-center lg:justify-end">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenExamPrompt(linkedEx)}
                                    data-preserve-colors={needsLightCtaText ? 'true' : undefined}
                                    style={linkedExamTheme.buttonStyle}
                                    className={`group/btn w-full lg:w-auto lg:min-w-[205px] py-3.5 px-6 rounded-2xl ${linkedExamTheme.button} font-black text-sm transition-all flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap shadow-lg`}
                                  >
                                    <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary} />
                                    <span>{t.startExamBtn}</span>
                                    <ChevronLeft className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover/btn:-translate-x-1" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {/* ================= بطاقات الملفات المربوطة ================= */}
                        {linkedFiles.map((linkedFl) => {
                          const fileLink = linkedFl.url || linkedFl.fileData;
                          const needsLightFileCtaText = !linkedFileTheme.button.includes('text-slate-950');
                          const cleanFileId = linkedFl.id.replace(/[^a-zA-Z0-9_-]/g, '');
                          const fileGlowId = `fileStageGlow_${cleanFileId}`;
                          const fileFadeId = `fileStageFade_${cleanFileId}`;
                          return (
                            <div
                              key={linkedFl.id}
                              style={linkedFileTheme.cardStyle}
                              onClick={fileLink ? () => {
                                pauseAllVideos();
                                setFileForOpenChoice(linkedFl);
                              } : undefined}
                              className={`raad-card-interactive raad-attachment-card rounded-[26px] border-[1.5px] transition-all duration-300 hover:-translate-y-0.5 group relative overflow-hidden ${fileLink ? 'cursor-pointer' : ''} ${linkedFileTheme.cardBg}`}
                            >
                              {/* Layered Rich Transparent Study Folio & Blueprint Artwork Across Wide Canvas */}
                              <div
                                data-transparent-overlay="true"
                                className="pointer-events-none select-none absolute inset-0 overflow-hidden"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 760 220"
                                  fill="none"
                                  preserveAspectRatio="xMinYMid slice"
                                  style={linkedFileTheme.iconStyle}
                                  className={`w-full h-full ${linkedFileTheme.iconColor}`}
                                >
                                  <defs>
                                    <radialGradient id={fileGlowId} cx="24%" cy="55%" r="48%">
                                      <stop offset="0%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.24' : '0.16'} />
                                      <stop offset="55%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.09' : '0.05'} />
                                      <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                                    </radialGradient>
                                    <linearGradient id={fileFadeId} x1="0%" y1="0%" x2="100%" y2="0%">
                                      <stop offset="0%" stopColor="white" stopOpacity="1" />
                                      <stop offset="58%" stopColor="white" stopOpacity="0.88" />
                                      <stop offset="100%" stopColor="white" stopOpacity="0.16" />
                                    </linearGradient>
                                    <mask id={`${fileFadeId}_mask`}>
                                      <rect width="760" height="220" fill={`url(#${fileFadeId})`} />
                                    </mask>
                                  </defs>

                                  {/* Soft Ambient Left Stage Spotlight */}
                                  <rect width="760" height="220" fill={`url(#${fileGlowId})`} />

                                  <g mask={`url(#${fileFadeId}_mask)`}>
                                    {/* Subtle Blueprint Grid Lines */}
                                    <g opacity={isDarkMode ? '0.14' : '0.10'}>
                                      <path d="M36 46H296M36 184H310" stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" />
                                      <circle cx="380" cy="40" r="1.8" fill="currentColor" />
                                      <circle cx="400" cy="40" r="1.8" fill="currentColor" />
                                      <circle cx="380" cy="58" r="1.8" fill="currentColor" />
                                      <circle cx="400" cy="58" r="1.8" fill="currentColor" />
                                    </g>

                                    {/* Sweeping Open Book & Layered Study Folios */}
                                    <g
                                      opacity={isDarkMode ? '0.22' : '0.16'}
                                      className="transition-transform duration-500 origin-[190px_115px] group-hover:scale-105 group-hover:-rotate-1"
                                    >
                                      {/* Orbital Aura Rings */}
                                      <circle cx="190" cy="115" r="94" stroke="currentColor" strokeWidth="1.3" strokeDasharray="6 5" />
                                      <circle cx="190" cy="115" r="68" stroke="currentColor" strokeWidth="1.1" strokeDasharray="2 5" />

                                      {/* Open Book Spread (Left & Right Pages) */}
                                      <path
                                        d="M84 72C84 62 92 55 102 55H142C155 55 162 62 162 74V166C162 158 154 153 142 153H102C92 153 84 146 84 136V72Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        fill="currentColor"
                                        fillOpacity="0.10"
                                      />
                                      <path
                                        d="M240 72C240 62 232 55 222 55H182C169 55 162 62 162 74V166C162 158 170 153 182 153H222C232 153 240 146 240 136V72Z"
                                        stroke="currentColor"
                                        strokeWidth="1.8"
                                        fill="currentColor"
                                        fillOpacity="0.06"
                                      />

                                      {/* Ruled Lines & Highlighted Block Inside Pages */}
                                      <path d="M100 78H144M100 94H142M100 110H134M100 126H126" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                                      <rect x="178" y="75" width="46" height="16" rx="4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.2" />
                                      <path d="M178 106H222M178 122H216M178 138H206" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />

                                      {/* Hanging Bookmark Ribbon */}
                                      <path d="M200 44V74L208 67L216 74V44" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.22" strokeLinejoin="round" />

                                      {/* Floating Layered Document Sheets */}
                                      <g transform="translate(260 54) rotate(9)">
                                        <rect x="0" y="0" width="66" height="86" rx="11" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.09" />
                                        <path d="M14 22H52M14 36H48M14 50H42M14 64H34" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                                      </g>

                                      {/* Stylized Fountain Pen Nib */}
                                      <g transform="translate(268 124) rotate(32)">
                                        <path d="M14 0L27 25L19 42H9L1 25L14 0Z" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />
                                        <line x1="14" y1="0" x2="14" y2="21" stroke="currentColor" strokeWidth="1.4" />
                                        <circle cx="14" cy="24" r="2.6" fill="currentColor" />
                                      </g>
                                    </g>

                                    {/* Mid-Field Geometric Accents & Knowledge Stars */}
                                    <g opacity={isDarkMode ? '0.20' : '0.15'}>
                                      <path d="M352 94L356 105L367 109L356 113L352 124L348 113L337 109L348 105L352 94Z" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.20" />
                                      <polygon points="418,144 434,170 402,170" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.08" />
                                      <rect x="448" y="64" width="16" height="16" rx="4" transform="rotate(24 448 64)" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.10" />
                                      <circle cx="516" cy="158" r="12" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" />
                                    </g>
                                  </g>
                                </svg>
                              </div>

                              {/* Content & Action Split Row */}
                              <div className="relative z-10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
                                {/* Right Side (RTL Primary Info) */}
                                <div className="flex items-start gap-4 min-w-0 flex-1">
                                  <div
                                    style={linkedFileTheme.badgeStyle}
                                    className={`raad-attachment-icon w-14 h-14 rounded-2xl ${linkedFileTheme.badgeBg} border ${linkedFileTheme.badgeBorder} flex items-center justify-center shrink-0 shadow-md backdrop-blur-sm transition-transform duration-300 group-hover:scale-105`}
                                  >
                                    <FileText
                                      style={linkedFileTheme.iconStyle}
                                      className={`w-7 h-7 ${linkedFileTheme.iconColor}`}
                                    />
                                  </div>

                                  <div className="min-w-0 space-y-2 flex-1">
                                    {/* Unboxed Metadata Kicker Line */}
                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-extrabold tabular-nums">
                                      <span
                                        style={linkedFileTheme.accentStyle}
                                        className={linkedFileTheme.badgeText}
                                      >
                                        ملف ملخص ومذكرة
                                      </span>
                                      <span className={isDarkMode ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                                        ·
                                      </span>
                                      <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                                        {linkedFl.fileSize || 'PDF'}
                                      </span>
                                    </div>

                                    {/* Bold Headline */}
                                    <h4
                                      className={`text-lg sm:text-xl font-black transition-colors leading-snug tracking-tight ${
                                        isDarkMode ? 'text-white' : 'text-slate-950'
                                      } ${linkedFileTheme.titleHover}`}
                                    >
                                      {linkedFl.title || linkedFl.fileName || 'ملف الشرح والملخص'}
                                    </h4>

                                    <p
                                      className={`text-xs sm:text-sm leading-relaxed line-clamp-2 max-w-2xl ${
                                        isDarkMode
                                          ? linkedFl.description
                                            ? 'text-slate-300'
                                            : 'text-slate-400'
                                          : linkedFl.description
                                          ? 'text-slate-700'
                                          : 'text-slate-600'
                                      }`}
                                    >
                                      {linkedFl.description ||
                                        'ملف ومستند مرفق ومربوط مع هذا الفيديو للمذاكرة والمراجعة الشاملة.'}
                                    </p>

                                    {/* Clean Inline Readiness Strip */}
                                    <div
                                      className={`pt-1 flex flex-wrap items-center gap-3 text-xs font-bold ${
                                        isDarkMode ? 'text-slate-200' : 'text-slate-800'
                                      }`}
                                    >
                                      <span
                                        style={linkedFileTheme.accentStyle}
                                        className={`inline-flex items-center gap-1.5 ${linkedFileTheme.info}`}
                                      >
                                        <CheckCircle className="w-4 h-4 shrink-0" />
                                        <span>جاهز للفتح والقراءة والتحميل المباشر</span>
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Left Side (RTL Prominent Action Rail) */}
                                <div className="shrink-0 flex flex-wrap sm:flex-nowrap items-center gap-2.5 lg:justify-end">
                                  {fileLink ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        pauseAllVideos();
                                        setFileForOpenChoice(linkedFl);
                                      }}
                                      data-preserve-colors={needsLightFileCtaText ? 'true' : undefined}
                                      style={linkedFileTheme.buttonStyle}
                                      className={`group/btn flex-1 lg:flex-initial lg:min-w-[185px] py-3.5 px-5 rounded-2xl ${linkedFileTheme.button} font-black text-sm transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-lg`}
                                    >
                                      <BookOpen className="w-4 h-4 shrink-0" />
                                      <span>فتح وقراءة الملف</span>
                                      <ChevronLeft className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover/btn:-translate-x-1" />
                                    </button>
                                  ) : (
                                    <div
                                      className={`flex-1 lg:flex-initial py-3.5 px-5 rounded-2xl font-bold text-xs text-center ${
                                        isDarkMode
                                          ? 'bg-slate-800 text-slate-400'
                                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                                      }`}
                                    >
                                      الملف متوفر للمشاهدة
                                    </div>
                                  )}

                                  {fileLink && (
                                    <a
                                      href={fileLink}
                                      download={linkedFl.fileName || 'document.pdf'}
                                      onClick={(e) => e.stopPropagation()}
                                      style={linkedFileTheme.badgeStyle}
                                      className={`py-3.5 px-4 rounded-2xl border transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer font-black text-xs sm:text-sm whitespace-nowrap hover:scale-[1.03] ${
                                        isDarkMode
                                          ? `bg-slate-900/90 hover:bg-slate-800 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                          : `bg-white hover:bg-slate-100 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                      }`}
                                      title="تحميل الملف للجهاز"
                                      aria-label="تحميل الملف للجهاز"
                                    >
                                      <Download className="w-4 h-4 shrink-0" />
                                      <span>تحميل</span>
                                    </a>
                                  )}
                                </div>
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

      {/* Full-Screen Modern Exam System Selector + Dark/Light Theme Switch */}
      {isMatchingExamToStart && examToStart && (
        <ExamStartOverlay
          exam={examToStart}
          step={examStartStep}
          setStep={setExamStartStep}
          selectedSystem={selectedExamSystem}
          onSelectSystem={handleSelectExamSystem}
          examTheme={selectedExamTheme}
          isManualTheme={isManualExamTheme}
          onSelectTheme={handleSelectExamTheme}
          resultDisplayMode={selectedResultDisplayMode}
          onSelectResultDisplayMode={setSelectedResultDisplayMode}
          isStartingExam={isStartingExam}
          onConfirmStart={(isTimed) => confirmStartExam(isTimed, selectedExamSystem)}
          onClose={() => {
            setExamToStart(null);
            setExamStartStep(1);
            navigateBack(getCourseRoutePath(resolvedCourseId, 'exams'));
          }}
        />
      )}

      {/* احصائياتي Modal */}
      {showStatsModal && (
        <Suspense fallback={null}>
          <StatsModal
            isOpen={showStatsModal}
            onClose={() => navigateBack(courseFallbackPath)}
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
        </Suspense>
      )}

      {/* مجلداتي Modal */}
      {showFoldersModal && (
        <ErrorBoundary
          fallbackTitle="تعذر عرض نافذة المجلدات"
          onReset={() => navigateBack(courseFallbackPath)}
        >
          <Suspense fallback={null}>
            <FoldersModal
              isOpen={showFoldersModal}
              onClose={() => navigateBack(courseFallbackPath)}
              currentUser={currentUser}
              onStartFolderExam={handleStartFolderExam}
              isDarkMode={isDarkMode}
              courseId={activeCourse?.id || 'course_default_1'}
              courseTitle={activeCourse?.title}
              logoUrl={systemSettings.logoUrl}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* المميزات Modal */}
      {showFeaturesModal && (
        <Suspense fallback={null}>
          <FeaturesModal
            isOpen={showFeaturesModal}
            onClose={() => navigateBack(courseFallbackPath)}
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
            initialView={featuresInitialView}
            onStartDiagnosticExam={(examData) => {
              pauseAllVideos();
              const diagExam: ActiveExamPayload = {
                id: `diag_${Date.now()}`,
                title: examData.title,
                questions: examData.questions,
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
        </Suspense>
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
        <Suspense fallback={null}>
          <CertificateModal
            isOpen={showCertificateModal}
            onClose={() => navigateBack(courseFallbackPath)}
            certificate={currentUser.certificateIssued}
            logoUrl={systemSettings.logoUrl}
            primaryColor={activeTheme?.primary || '#2563eb'}
          />
        </Suspense>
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
    </div>
  );
};
