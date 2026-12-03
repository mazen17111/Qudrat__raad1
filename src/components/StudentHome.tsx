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
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Flame,
  AlertTriangle,
  Zap,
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
  ArrowRight,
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
import {
  PortalBackgroundTheme,
  BackgroundSurfacePalette,
  getBackgroundSurfacePalette,
} from '../utils/backgroundTheme';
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
  ExamSystemType
} from '../types';
import {
  db,
  INITIAL_SECTIONS,
  INITIAL_RESOURCES,
  INITIAL_CONTENT_ITEMS,
  resolveVideoUrl,
  OperationType,
  reportFirestoreListenerError,
  isQuotaExceededActive,
  isQuotaExceededError,
  handleFirestoreError,
} from '../firebase';
import {
  collection,
  onSnapshot,
  doc,
  getDoc,
  getDocFromCache,
  updateDoc,
  arrayUnion,
  arrayRemove,
  query,
  where
} from 'firebase/firestore';
import { StatsModal } from './StatsModal';
import { FoldersModal } from './FoldersModal';
import { FeaturesModal } from './FeaturesModal';
import { ExamRunner } from './ExamRunner';
import { ErrorBoundary } from './ErrorBoundary';
import { CertificateModal } from './CertificateModal';
import { SmartVideoPlayer } from './SmartVideoPlayer';
import { StudentProfileDropdown } from './StudentProfileDropdown';
import { getEffectiveCourseTheme, getLinkedExamCardTheme, getLinkedFileCardTheme } from '../utils/courseThemes';
import {
  ensureStudentFoldersLoaded,
  getStudentFoldersSnapshot,
  subscribeStudentFolders,
} from '../utils/studentFoldersStore';
import { saveCatalogToCache } from '../utils/firestoreCache';
import { savePersistentStudentProfile } from '../utils/studentPersistenceFallback';
import { ExamStartOverlay } from './ExamStartOverlay';
import { ExamThemeMode, resolveExamTheme, saveManualExamTheme } from '../utils/examThemePreference';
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
  onEditDisplayName?: () => void;
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onSecretTriggerAdmin: () => void;
  activeCourse?: CourseItem | null;
  onBackToCourses?: () => void;
  currentThemeColor?: CourseThemeColor;
  onSelectThemeColor?: (color: CourseThemeColor) => void;
  customThemeHex?: string;
  onSelectCustomThemeHex?: (hex: string) => void;
  borderRadiusStyle?: 'rounded' | 'sharp';
  onSelectBorderRadiusStyle?: (style: 'rounded' | 'sharp') => void;
  backgroundTheme?: PortalBackgroundTheme;
  customBackgroundHex?: string;
  preloadedSections?: SectionItem[];
  preloadedResources?: ResourceItem[];
  preloadedContentItems?: ContentItem[];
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
    className={`px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl text-xs md:text-sm font-black transition flex items-center gap-1.5 sm:gap-2 cursor-pointer ${
      isSecActive
        ? 'text-white shadow-lg'
        : bgSurface
        ? 'border hover:brightness-105'
        : isDarkMode
        ? 'bg-slate-800/40 text-slate-400 hover:text-white hover:bg-slate-800/80'
        : 'bg-white text-slate-800 hover:text-black hover:bg-slate-50 border border-slate-200 shadow-sm'
    }`}
    style={
      isSecActive
        ? {
            backgroundColor: primaryColor,
            borderColor: accentColor,
            boxShadow: `0 4px 14px ${primaryColor}40`,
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
      className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full text-[10px] font-black font-mono flex items-center justify-center shrink-0 ${
        isSecActive
          ? 'bg-black/30 text-white'
          : isDarkMode
          ? 'bg-slate-700/60 text-slate-300'
          : 'bg-slate-100 text-slate-800 border border-slate-200'
      }`}
    >
      {sec.order || idx + 1}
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
    className={`raad-card-interactive raad-list-row w-full text-right p-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2.5 cursor-pointer ${
      isSelected
        ? isDarkMode
          ? 'text-white shadow-md'
          : 'text-slate-950 font-black shadow-md bg-blue-50/70 border-blue-400'
        : bgSurface
        ? 'hover:brightness-105'
        : isDarkMode
        ? 'bg-slate-800/40 border-slate-700/60 text-slate-300 hover:bg-slate-800'
        : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50 shadow-sm'
    }`}
    style={
      isSelected
        ? {
            backgroundColor: isDarkMode ? `${primaryColor}25` : undefined,
            borderColor: primaryColor,
            boxShadow: `0 4px 14px ${primaryColor}25`,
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
        className={`w-6 h-6 rounded-full text-[10px] font-black font-mono flex items-center justify-center shrink-0 ${
          isDarkMode
            ? 'bg-slate-700/80 text-white'
            : 'bg-slate-100 text-slate-800 border border-slate-200'
        }`}
      >
        {res.order || idx + 1}
      </span>
      <div className="truncate min-w-0">
        <div className="flex items-center gap-1.5 truncate">
          <span className={`truncate ${isDarkMode ? 'text-white' : 'text-slate-950 font-black'}`}>
            {res.title}
          </span>
        </div>
        {res.description && (
          <div
            className={`text-[10px] font-medium mt-0.5 truncate ${
              isDarkMode ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            {res.description}
          </div>
        )}
      </div>
    </div>

    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`} />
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
    className={`raad-card-interactive raad-list-row p-3 rounded-2xl border cursor-pointer flex items-center justify-between ${
      isCurrent
        ? isDarkMode
          ? 'text-white shadow-md'
          : 'text-slate-950 font-black shadow-md bg-blue-50/70 border-blue-400'
        : bgSurface
        ? 'hover:brightness-105'
        : isDarkMode
        ? 'bg-slate-800/40 border-slate-700/60 hover:bg-slate-800 text-slate-300'
        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900 shadow-sm'
    }`}
    style={
      isCurrent
        ? {
            backgroundColor: isDarkMode ? `${primaryColor}25` : undefined,
            borderColor: primaryColor,
            boxShadow: `0 4px 14px ${primaryColor}25`,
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
    <div className="flex items-center gap-2.5">
      <span
        className={`w-5 h-5 rounded-full text-[10px] font-black font-mono flex items-center justify-center shrink-0 ${
          isDarkMode ? 'bg-slate-700/80 text-white' : 'bg-slate-100 text-slate-800 border border-slate-200'
        }`}
      >
        {idx + 1}
      </span>

      <div
        className="p-2 rounded-xl transition shrink-0"
        style={
          isCurrent
            ? {
                backgroundColor: primaryColor,
                color: '#ffffff',
              }
            : {
                backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9',
                color: accentColor,
              }
        }
      >
        <Play className="w-3.5 h-3.5 fill-current" />
      </div>
      <div>
        <div className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>{video.title}</div>
        <div className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
          {video.showAsEducationalVideo
            ? 'فيديو تعليمي'
            : video.durationMinutes
            ? `${video.durationMinutes} دقيقة`
            : 'فيديو تعليمي'}
        </div>
      </div>
    </div>

    {isWatched && (
      <span
        className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 font-black"
        title="تمت المشاهدة"
      >
        تمت المشاهدة ✓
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
    className={`raad-card-interactive raad-attachment-card raad-list-row p-3.5 rounded-2xl border space-y-2.5 ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-slate-800/50 border-slate-700/60'
        : 'bg-white border-slate-200 shadow-sm'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-2">
        <span
          className={`w-5 h-5 rounded-full text-[10px] font-black font-mono flex items-center justify-center shrink-0 mt-0.5 ${
            isDarkMode ? 'bg-slate-700/80 text-white' : 'bg-slate-100 text-slate-800 border border-slate-200'
          }`}
        >
          {idx + 1}
        </span>
        <div>
          <h4 className={`text-xs md:text-sm font-black flex items-center gap-1.5 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            <Award className="w-4 h-4 text-amber-500" />
            <span>{exam.title}</span>
          </h4>
          {exam.description && (
            <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
              {exam.description}
            </p>
          )}
        </div>
      </div>
      <span
        className={`text-[10px] px-2 py-0.5 rounded font-black border ${
          isDarkMode ? 'bg-slate-900 text-amber-300 border-slate-700' : 'bg-amber-50 text-amber-900 border-amber-300'
        }`}
      >
        {readyBadgeText}
      </span>
    </div>

    <button
      onClick={() => onStart(exam)}
      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition active:scale-95 cursor-pointer"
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
}>(({ file, idx, isDarkMode, bgSurface }) => {
  const fileLink = file.url || file.fileData;
  return (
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
      className={`raad-card-interactive raad-attachment-card raad-list-row p-3 rounded-2xl border flex items-center justify-between text-xs ${
        bgSurface
          ? ''
          : isDarkMode
          ? 'bg-slate-800/40 border-slate-700/60'
          : 'bg-white border-slate-200 shadow-sm'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`w-5 h-5 rounded-full text-[10px] font-black font-mono flex items-center justify-center shrink-0 ${
            isDarkMode ? 'bg-slate-700/80 text-white' : 'bg-slate-100 text-slate-800 border border-slate-200'
          }`}
        >
          {idx + 1}
        </span>
        <div className="raad-attachment-icon p-2 rounded-xl bg-emerald-500/20 text-emerald-500">
          <FileText className="w-4 h-4" />
        </div>
        <div>
          <div className={`font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>{file.title}</div>
          <div className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
            {file.fileSize || 'ملف PDF جاهز للتحميل'}
          </div>
        </div>
      </div>

      {fileLink ? (
        <a
          href={fileLink}
          download={file.fileName || `${file.title}.pdf`}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 transition active:scale-95"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تحميل</span>
        </a>
      ) : (
        <span className="text-[10px] text-slate-500 font-bold">مرفق</span>
      )}
    </div>
  );
});

export const StudentHome: React.FC<StudentHomeProps> = ({
  currentUser,
  onLogout,
  onEditDisplayName,
  systemSettings,
  isDarkMode,
  toggleDarkMode,
  onSecretTriggerAdmin,
  activeCourse,
  onBackToCourses,
  currentThemeColor = 'default',
  onSelectThemeColor,
  customThemeHex,
  onSelectCustomThemeHex,
  borderRadiusStyle,
  onSelectBorderRadiusStyle,
  backgroundTheme = 'natural',
  customBackgroundHex,
  preloadedSections,
  preloadedResources,
  preloadedContentItems,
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

  // Educational Data with instant preloaded data & cache fallback
  const [sections, setSections] = useState<SectionItem[]>(() => {
    if (preloadedSections && preloadedSections.length > 0) {
      return preloadedSections;
    }
    try {
      const cached = localStorage.getItem('raad_cached_sections');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (parsed.some((s: SectionItem) => s.id === 'sec_hamada')) {
            try { localStorage.removeItem('raad_cached_sections'); } catch (e) {}
            return INITIAL_SECTIONS;
          }
          return parsed;
        }
      }
    } catch (e) {}
    return preloadedSections || INITIAL_SECTIONS;
  });

  const [resources, setResources] = useState<ResourceItem[]>(() => {
    if (preloadedResources && preloadedResources.length > 0) {
      return preloadedResources;
    }
    try {
      const cached = localStorage.getItem('raad_cached_resources');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (parsed.some((r: ResourceItem) => r.id === 'res_hamada_main')) {
            try { localStorage.removeItem('raad_cached_resources'); } catch (e) {}
            return INITIAL_RESOURCES;
          }
          return parsed;
        }
      }
    } catch (e) {}
    return preloadedResources || INITIAL_RESOURCES;
  });

  const [contentItems, setContentItems] = useState<ContentItem[]>(() => {
    if (preloadedContentItems && preloadedContentItems.length > 0) {
      return preloadedContentItems;
    }
    try {
      const cached = localStorage.getItem('raad_cached_content_items');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (parsed.some((i: ContentItem) => i.id === 'item_video_1' || i.id === 'item_exam_1' || (i.url && i.url.includes('BigBuckBunny')))) {
            try { localStorage.removeItem('raad_cached_content_items'); } catch (e) {}
            return INITIAL_CONTENT_ITEMS;
          }
          return parsed.map((i: ContentItem) =>
            i.type === 'video'
              ? {
                  ...i,
                  url: resolveVideoUrl(i),
                  ...(i.backupUrl ? { backupUrl: resolveVideoUrl(i.backupUrl) } : {}),
                }
              : i
          );
        }
      }
    } catch (e) {}
    return preloadedContentItems || INITIAL_CONTENT_ITEMS;
  });

  const [folders, setFolders] = useState<FolderItem[]>([]);

  // Selection State
  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    try {
      const cachedId = localStorage.getItem('raad_cached_selected_section_id');
      if (cachedId && cachedId !== 'sec_hamada') return cachedId;
      const cachedSecs = localStorage.getItem('raad_cached_sections');
      if (cachedSecs) {
        const parsed = JSON.parse(cachedSecs);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id !== 'sec_hamada') return parsed[0].id;
      }
    } catch (e) {}
    return INITIAL_SECTIONS[0]?.id || '';
  });

  const [selectedResourceId, setSelectedResourceId] = useState<string>(() => {
    try {
      const cachedId = localStorage.getItem('raad_cached_selected_resource_id');
      if (cachedId && cachedId !== 'res_hamada_main') return cachedId;
      const cachedRes = localStorage.getItem('raad_cached_resources');
      if (cachedRes) {
        const parsed = JSON.parse(cachedRes);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].id !== 'res_hamada_main') return parsed[0].id;
      }
    } catch (e) {}
    return INITIAL_RESOURCES[0]?.id || '';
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
    try {
      const cached = localStorage.getItem('raad_cached_content_items');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          const firstVid = parsed.find((i: ContentItem) => i.type === 'video' && i.id !== 'item_video_1' && !i.url?.includes('BigBuckBunny'));
          if (firstVid) {
            return {
              ...firstVid,
              url: resolveVideoUrl(firstVid),
              ...(firstVid.backupUrl ? { backupUrl: resolveVideoUrl(firstVid.backupUrl) } : {}),
            };
          }
        }
      }
    } catch (e) {}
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

  // Real-time listener for folders (and fallback for sections/resources/items only if not preloaded by App.tsx)
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    if (!preloadedSections) {
      unsubs.push(
        onSnapshot(
          collection(db, 'sections'),
          (snap) => {
            const list: SectionItem[] = [];
            snap.forEach((d) => list.push({ id: d.id, ...d.data() } as SectionItem));
            list.sort((a, b) => (a.order || 0) - (b.order || 0));
            setSections(list);
            try {
              localStorage.setItem('raad_cached_sections', JSON.stringify(list));
            } catch (e) {}
            if (!selectedSectionId && list.length > 0) {
              setSelectedSectionId(list[0].id);
            }
          },
          (error) => {
            reportFirestoreListenerError(error, OperationType.LIST, 'sections');
          }
        )
      );
    }

    if (!preloadedResources) {
      unsubs.push(
        onSnapshot(
          collection(db, 'resources'),
          (snap) => {
            const list: ResourceItem[] = [];
            snap.forEach((d) => list.push({ id: d.id, ...d.data() } as ResourceItem));
            list.sort((a, b) => (a.order || 0) - (b.order || 0));
            setResources(list);
            try {
              localStorage.setItem('raad_cached_resources', JSON.stringify(list));
            } catch (e) {}
          },
          (error) => {
            reportFirestoreListenerError(error, OperationType.LIST, 'resources');
          }
        )
      );
    }

    if (!preloadedContentItems) {
      unsubs.push(
        onSnapshot(
          collection(db, 'content_items'),
          (snap) => {
            const list: ContentItem[] = [];
            snap.forEach((d) => {
              const raw = { id: d.id, ...d.data() } as ContentItem;
              if (raw.type === 'video') {
                raw.url = resolveVideoUrl(raw);
                if (raw.backupUrl) {
                  raw.backupUrl = resolveVideoUrl(raw.backupUrl);
                }
              }
              list.push(raw);
            });
            // Sort strictly from oldest to newest (من الأقدم للأحدث)
            list.sort((a, b) => {
              const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
              const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
              if (tA !== tB) return tA - tB;
              return (a.id || '').localeCompare(b.id || '');
            });
            setContentItems(list);
            try {
              localStorage.setItem('raad_cached_content_items', JSON.stringify(list));
            } catch (e) {}
          },
          (error) => {
            reportFirestoreListenerError(error, OperationType.LIST, 'content_items');
          }
        )
      );
    }

    // Subscribe to unified cached folders store (0 extra Firestore reads!)
    const syncFoldersFromStore = () => {
      setFolders(getStudentFoldersSnapshot(currentUser.id).folders);
    };
    syncFoldersFromStore();
    unsubs.push(subscribeStudentFolders(currentUser.id, syncFoldersFromStore));
    void ensureStudentFoldersLoaded(currentUser.id).catch(() => {});

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [currentUser.id, !preloadedSections, !preloadedResources, !preloadedContentItems]);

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

  // Toggle watch confirmation manually with optimistic 0ms latency
  const handleToggleWatchVideo = async (videoId: string) => {
    const isCurrentlyWatched = optimisticWatchedVideoIds.includes(videoId);
    const updated = isCurrentlyWatched
      ? optimisticWatchedVideoIds.filter((id) => id !== videoId)
      : [...optimisticWatchedVideoIds, videoId];

    // 1. Instant local optimistic update + persist locally in session & persistent account backup
    setOptimisticWatchedVideoIds(updated);
    try {
      const updatedUser = { ...currentUser, watchedVideoIds: updated };
      localStorage.setItem('raad_student_auth_session', JSON.stringify(updatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(updatedUser));
      savePersistentStudentProfile(updatedUser);
    } catch {}

    // 2. Persist to Firestore asynchronously if online & quota allows
    if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    try {
      const userRef = doc(db, 'users', currentUser.id);
      if (isCurrentlyWatched) {
        await updateDoc(userRef, {
          watchedVideoIds: arrayRemove(videoId),
        });
      } else {
        await updateDoc(userRef, {
          watchedVideoIds: arrayUnion(videoId),
        });
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`);
      } else {
        console.warn('Error syncing watched video status (kept locally):', err);
      }
    }
  };

  // Automatically activate when video finishes to the end
  const handleVideoEnded = async (videoId: string) => {
    if (optimisticWatchedVideoIds.includes(videoId)) return;
    const updated = [...optimisticWatchedVideoIds, videoId];
    setOptimisticWatchedVideoIds(updated);
    try {
      const updatedUser = { ...currentUser, watchedVideoIds: updated };
      localStorage.setItem('raad_student_auth_session', JSON.stringify(updatedUser));
      localStorage.setItem('raad_student_session', JSON.stringify(updatedUser));
      savePersistentStudentProfile(updatedUser);
    } catch {}

    if (isQuotaExceededActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    try {
      const userRef = doc(db, 'users', currentUser.id);
      await updateDoc(userRef, {
        watchedVideoIds: arrayUnion(videoId),
      });
    } catch (err) {
      if (isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`);
      } else {
        console.warn('Error marking video as ended (kept locally):', err);
      }
    }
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

    // 1. Check if contentItems in memory has questions first
    if (finalQuestions.length === 0) {
      const matchInState = contentItems.find((i) => i.id === examToStart.id);
      if (matchInState && Array.isArray(matchInState.questions) && matchInState.questions.length > 0) {
        finalQuestions = [...matchInState.questions];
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

    if (finalQuestions.length === 0 && !isQuotaExceededActive()) {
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
          }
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
  const isBlacklisted = currentUser.isIndividuallyBlocked === true;

  // Case A: Platform is Locked globally
  if (systemSettings.isPlatformLocked && !isWhitelisted) {
    const isMaintenance = systemSettings.lockReason === 'maintenance';
    const whatsappNum = systemSettings.whatsappNumber || '966500000000';
    const whatsappUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(`السلام عليكم، أرغب في تفعيل وتجديد اشتراكي في منصة أقسام رعد - الطالب: ${currentUser.name}`)}`;

    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full">
          {isMaintenance ? (
            /* Maintenance with Screwdriver Icon & Card */
            <div className="space-y-6">
              <div className="relative mx-auto w-24 h-24 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center text-amber-400 shadow-2xl shadow-amber-500/20 animate-pulse">
                <Wrench className="w-12 h-12" />
                <div className="absolute -top-2 -right-2 text-2xl">🛠️</div>
              </div>
              <h1 className="text-2xl md:text-4xl font-black">يوجد صيانة حالياً بالمنصة</h1>
              <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-300 text-sm md:text-base leading-relaxed shadow-xl">
                {systemSettings.maintenanceMessage || systemSettings.lockMessage || 'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.'}
              </div>

              {/* WhatsApp & Telegram Buttons in Maintenance */}
              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="صيانة بالمنصة"
              />
            </div>
          ) : (
            /* Subscription with WhatsApp & Telegram Icon & Direct Contact */
            <div className="space-y-6">
              <div className="relative mx-auto w-24 h-24 rounded-3xl bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-2xl shadow-emerald-500/20">
                <MessageCircle className="w-12 h-12" />
                <div className="absolute -top-2 -right-2 text-2xl">💬</div>
              </div>
              <h1 className="text-2xl md:text-4xl font-black">تفعيل وانتهاء الاشتراك</h1>
              <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-300 text-sm md:text-base leading-relaxed shadow-xl">
                {systemSettings.subscriptionMessage || systemSettings.lockMessage || 'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.'}
              </div>

              {/* WhatsApp & Telegram Buttons in Subscription Lock */}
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
              className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs md:text-sm font-bold border border-slate-700 transition"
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

  // Case B: Platform is Open, but student is individually blocked
  if (!systemSettings.isPlatformLocked && isBlacklisted) {
    const reason = currentUser.blockedReason || 'supervisor';
    const whatsappNum = systemSettings.whatsappNumber || '966500000000';
    const whatsappUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(`السلام عليكم، تم تعليق حسابي في منصة أقسام رعد - الطالب: ${currentUser.name}`)}`;

    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full">
          {reason === 'maintenance' ? (
            <div className="space-y-6">
              <div className="relative mx-auto w-24 h-24 rounded-3xl bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center text-amber-400 shadow-2xl">
                <Wrench className="w-12 h-12" />
                <div className="absolute -top-2 -right-2 text-2xl">🛠️</div>
              </div>
              <h1 className="text-2xl md:text-4xl font-black">يوجد صيانة حالياً بالمنصة</h1>
              <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || systemSettings.maintenanceMessage || 'يوجد صيانة حالياً في المنصة، سنعود قريباً بإذن الله.'}
              </div>

              {/* WhatsApp & Telegram Buttons */}
              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="صيانة بالمنصة"
              />
            </div>
          ) : reason === 'subscription' ? (
            <div className="space-y-6">
              <div className="relative mx-auto w-24 h-24 rounded-3xl bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-2xl">
                <MessageCircle className="w-12 h-12" />
                <div className="absolute -top-2 -right-2 text-2xl">💬</div>
              </div>
              <h1 className="text-2xl md:text-4xl font-black">تم انتهاء اشتراكك</h1>
              <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || 'تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت'}
              </div>

              {/* WhatsApp & Telegram Buttons */}
              <SupervisorContactButtons
                settings={systemSettings}
                studentName={currentUser.name}
                contextText="تجديد الاشتراك"
              />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="relative mx-auto w-24 h-24 rounded-3xl bg-rose-500/10 border-2 border-rose-500/30 flex items-center justify-center text-rose-400 shadow-2xl">
                <ShieldAlert className="w-12 h-12" />
              </div>
              <h1 className="text-2xl md:text-4xl font-black text-rose-400">قام المشرف بقفل المنصة عليك</h1>
              <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-300 text-sm leading-relaxed">
                {currentUser.blockedCustomMessage || 'تم تعليق وصول حسابك للمنصة من قبل الإدارة. يرجى التواصل مع المشرف للاستفسار.'}
              </div>

              {/* WhatsApp & Telegram Buttons */}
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
              className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs md:text-sm font-bold border border-slate-700 transition"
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
    const whatsappNum = systemSettings.whatsappNumber || '966500000000';
    const whatsappUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(`السلام عليكم، انتهت مدة اشتراكي في منصة أقسام رعد وأرغب في التجديد - الطالب: ${currentUser.name}`)}`;

    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-between p-6 text-center text-white">
        <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full space-y-6">
          <div className="p-5 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-400 animate-bounce">
            <Clock className="w-16 h-16" />
          </div>
          <h1 className="text-2xl md:text-4xl font-black">انتهاء مدة الاشتراك</h1>
          <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 text-slate-200 text-lg font-bold shadow-2xl leading-relaxed">
            تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت
          </div>

          {/* WhatsApp & Telegram Supervisor Contact Buttons */}
          <SupervisorContactButtons
            settings={systemSettings}
            studentName={currentUser.name}
            contextText="انتهاء مدة الاشتراك"
          />

          <div>
            <button
              onClick={onLogout}
              className="px-8 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs md:text-sm font-bold transition"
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
      {/* Top Header: Neat 2-row layout on mobile, single row on desktop */}
      <header
        data-bg-surface={bgSurface?.tone}
        className={`sticky top-0 z-30 px-2.5 sm:px-4 md:px-8 py-2 sm:py-3 border-b flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 transition shadow-sm ${
          bgSurface
            ? ''
            : currentThemeColor === 'black'
            ? 'bg-[#232730] border-white/15'
            : isDarkMode
            ? 'bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border-slate-800'
            : 'bg-white border-slate-200'
        }`}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.barBg,
                borderBottomColor: bgSurface.barBorder,
                color: bgSurface.textPrimary,
                backdropFilter: 'blur(14px)',
              }
            : currentThemeColor && currentThemeColor !== 'default' && currentThemeColor !== 'black'
            ? {
                borderBottomColor: `${activeTheme?.primary || '#2563eb'}30`,
              }
            : {}
        }
      >
        {/* Brand & Student Welcome - Platform Logo on any browser */}
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="md"
            primaryColor={activeTheme?.primary || '#059669'}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="text-sm sm:text-lg md:text-xl font-black tracking-tight truncate">منصة أقسام رعد</h1>
              {activeCourse && (
                <span
                  className="text-[10px] sm:text-xs font-black px-2 sm:px-2.5 py-0.5 rounded-full border truncate max-w-[125px] sm:max-w-xs transition-colors shadow-xs"
                  style={{
                    backgroundColor: `${activeTheme?.primary || '#2563eb'}20`,
                    borderColor: `${activeTheme?.primary || '#2563eb'}50`,
                    color: activeTheme?.accent || '#38bdf8',
                  }}
                >
                  {activeCourse.title}
                </span>
              )}
              <span
                className="hidden sm:inline-block text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: `${activeTheme?.primary || '#2563eb'}20`,
                  color: activeTheme?.accent || '#38bdf8',
                }}
              >
                100% بإذن الله
              </span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <p className={`text-[11px] sm:text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                {t.welcomeShort} {currentUser.name}
              </p>
              {isVipActive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-black shadow-xs">
                  <Crown className="w-3 h-3 text-amber-400" />
                  <span>VIP</span>
                </span>
              )}
              {isCounterPaused && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/50 text-purple-300 text-[10px] font-black">
                  <Pause className="w-3 h-3" />
                  <span>العداد موقوف</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Actions: Row 2 on mobile, middle on desktop */}
        <div className={`order-3 lg:order-2 w-full lg:w-auto lg:mr-auto pt-1.5 lg:pt-0 border-t lg:border-t-0 flex flex-wrap items-center justify-start sm:justify-end gap-1.5 sm:gap-2 ${
          isDarkMode ? 'border-slate-800/70' : 'border-slate-200/80'
        }`}>
          {/* كلمة المميزات باللون الذهبي وبجانبها بطاقة موعد الاختبار الذكية */}
          <button
            onClick={() => {
              navigateTo('/features');
            }}
            className="flex items-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black border transition shadow-sm hover:scale-105 bg-gradient-to-r from-amber-500/20 via-amber-400/25 to-yellow-500/20 border-amber-400 text-amber-500 dark:text-amber-300 hover:border-amber-300 cursor-pointer"
            title="المميزات الإضافية"
          >
            <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 fill-amber-400/40" />
            <span className="font-black text-amber-600 dark:text-amber-300">{t.featuresBtn}</span>
          </button>

          <ExamCountdownCard
            studentId={currentUser.id}
            isDarkMode={isDarkMode}
          />

          <button
            onClick={() => navigateTo('/stats')}
            className="flex items-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border transition shadow-sm hover:scale-105"
            style={{
              backgroundColor: `${activeTheme?.secondary || '#4f46e5'}20`,
              borderColor: `${activeTheme?.secondary || '#4f46e5'}40`,
              color: isDarkMode ? '#e2e8f0' : '#0f172a',
            }}
          >
            <BarChart3 className="w-3.5 h-3.5 text-blue-500" />
            <span className={isDarkMode ? 'text-white' : 'text-slate-900 font-bold'}>{t.statsBtn}</span>
          </button>

          {currentUser.certificateIssued && (
            <button
              onClick={() => {
                try {
                  sessionStorage.setItem(CERTIFICATE_ORIGIN_KEY, 'course');
                } catch {}
                navigateTo('/certificate');
              }}
              className="flex items-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black border transition shadow-md bg-gradient-to-r from-amber-500/20 to-yellow-500/20 border-amber-400 text-amber-300 hover:scale-105 cursor-pointer"
              title="عرض وطباعة شهادتي المعتمدة"
            >
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>شهادتي</span>
            </button>
          )}

          <button
            onClick={() => navigateTo('/folders')}
            className="flex items-center gap-1 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border transition shadow-sm hover:scale-105"
            style={{
              backgroundColor: `${activeTheme?.primary || '#2563eb'}20`,
              borderColor: `${activeTheme?.primary || '#2563eb'}40`,
              color: isDarkMode ? '#e2e8f0' : '#0f172a',
            }}
          >
            <Folder className="w-3.5 h-3.5 text-amber-500" />
            <span className={isDarkMode ? 'text-white' : 'text-slate-900 font-bold'}>{t.foldersBtn}</span>
          </button>
        </div>

        {/* Theme + Back + Profile Dropdown: Top-left on mobile, far-left on desktop */}
        <div className="order-2 lg:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigateBack('/courses')}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.menuItemBg,
                    borderColor: bgSurface.menuBorder,
                    color: bgSurface.textPrimary,
                  }
                : undefined
            }
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-black transition cursor-pointer ${
              bgSurface
                ? 'hover:opacity-90'
                : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100 shadow-sm'
            }`}
            title="رجوع خطوة للخلف"
          >
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">رجوع</span>
          </button>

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
            className={`p-1.5 sm:p-2 rounded-xl border transition cursor-pointer ${
              bgSurface
                ? isDarkMode
                  ? 'text-amber-300'
                  : 'text-slate-800 shadow-sm'
                : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-amber-300'
                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-sm'
            }`}
            title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {isDarkMode ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>

          {/* Student Profile Dropdown (عند الضغط يجد حسابي، تسجيل خروج، ودوائر الألوان) */}
          <StudentProfileDropdown
            currentUser={currentUser}
            onLogout={onLogout}
            onNavigateToCourses={onBackToCourses}
            onEditDisplayName={onEditDisplayName}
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

      {/* ================= CUSTOM RED MESSAGE FOR THIS STUDENT ================= */}
      {/* "ويمكنني كتابة رسالة مخصصة لكل طالب تظهر له باللون الاحمر" */}
      {currentUser.customRedMessage && currentUser.customRedMessage.trim() !== '' && currentUser.isRedMessageActive !== false && (
        <div className="w-full max-w-[1700px] mx-auto px-2.5 sm:px-4 md:px-8 pt-3">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white shadow-xl shadow-red-600/30 border-2 border-red-400/80 flex items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-white shrink-0 shadow-inner">
                <AlertTriangle className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-xs sm:text-sm tracking-wide">
                    🚨 تنبيه مخصص من إدارة المنصة:
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/25 font-bold">
                    رسالة هامة لك
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-red-50 mt-1 leading-relaxed">
                  {currentUser.customRedMessage}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= OFFICIAL CERTIFICATE ANNOUNCEMENT BANNER ================= */}
      {/* "ويمكنني اصدار شهادة لكل طالب بالاسم المسجل في المنصة ويكون تصميم الشهادة شيك جدا وفيه شعاري المرفوع وتوقيه باسمي وباسم المنصة" */}
      {currentUser.certificateIssued && (
        <div className="w-full max-w-[1700px] mx-auto px-2.5 sm:px-4 md:px-8 pt-3">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 text-white shadow-xl shadow-amber-600/25 border-2 border-yellow-300/80 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/25 flex items-center justify-center text-amber-200 shrink-0 text-xl shadow-inner">
                🎓
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-black text-xs sm:text-sm">
                    تهانينا يا {currentUser.name}! تم إصدار شهادة تفوق معتمدة لك 📜
                  </h4>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/30 text-amber-200 font-mono font-bold">
                    رقم: {currentUser.certificateIssued.serialNumber}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-amber-100 font-medium mt-0.5">
                  دورة: {currentUser.certificateIssued.courseTitle} | التقدير: {currentUser.certificateIssued.gradeText}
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
              className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-amber-300 hover:text-amber-200 font-black text-xs border border-amber-400/60 shadow-lg shadow-black/40 transition flex items-center gap-2 cursor-pointer transform hover:scale-105"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>عرض وطباعة شهادتي 🖨️</span>
            </button>
          </div>
        </div>
      )}


      {/* Global Announcement Alert Banner (if enabled) */}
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
            <Bell className="w-4 h-4 shrink-0 animate-bounce" />
            <span>
              <strong>{systemSettings.announcement.title}: </strong>
              {systemSettings.announcement.message}
            </span>
          </div>
        </div>
      )}

      {/* Prominent Live Stream Banner */}
      {systemSettings.liveStream?.isActive && (
        <div className="p-4 md:px-8 max-w-[1700px] mx-auto w-full">
          <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-rose-950 via-purple-950 to-slate-900 border-2 border-rose-500 shadow-2xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6 group">
            <div className="flex items-center gap-5">
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-rose-600 flex items-center justify-center text-white shadow-xl shadow-rose-600/40 group-hover:scale-105 transition">
                  <Tv className="w-8 h-8" />
                </div>
                <span className="absolute -top-1 -right-1 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500"></span>
                </span>
              </div>

              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-black uppercase">
                  <span>بث مباشر الآن 🔴</span>
                </div>
                <h2 className="text-xl md:text-3xl font-black text-white">
                  {systemSettings.liveStream.title}
                </h2>
                <p className="text-xs md:text-sm text-slate-300">
                  بتقديم: {systemSettings.liveStream.hostName}
                </p>
              </div>
            </div>

            <a
              href={systemSettings.liveStream.streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-8 py-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm md:text-base shadow-xl shadow-rose-600/30 transition transform hover:scale-105 shrink-0"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>الانضمام للبث المباشر الآن</span>
            </a>
          </div>
        </div>
      )}

      {/* ================= BIG SUBSCRIPTION DAYS PROGRESS BAR AT STUDENT ================= */}
      {(isVipActive || currentUser.isUnlimited || isCounterPaused || (totalDays > 0 && currentUser.subscriptionEndDate)) && (
        <div className="px-2.5 sm:px-4 md:px-8 py-2 sm:py-3 max-w-[1700px] mx-auto w-full">
          <div
            data-bg-surface={bgSurface?.tone}
            style={
              bgSurface && !isVipActive && !isCounterPaused
                ? {
                    backgroundColor: bgSurface.menuBg,
                    borderColor: bgSurface.menuBorder,
                    color: bgSurface.textPrimary,
                    backdropFilter: 'blur(12px)',
                  }
                : undefined
            }
            className={`p-3.5 sm:p-5 md:p-6 rounded-2xl sm:rounded-3xl border shadow-xl transition-all ${
              isVipActive
                ? isDarkMode
                  ? 'bg-gradient-to-r from-amber-950/50 via-slate-900 to-yellow-950/30 border-amber-500/40'
                  : 'bg-gradient-to-r from-amber-50 via-white to-yellow-50 border-amber-300 shadow-sm'
                : isCounterPaused
                ? isDarkMode
                  ? 'bg-gradient-to-r from-purple-950/50 via-slate-900 to-indigo-950/30 border-purple-500/40'
                  : 'bg-gradient-to-r from-purple-50 via-white to-indigo-50 border-purple-300 shadow-sm'
                : bgSurface
                ? ''
                : isDarkMode
                ? 'bg-slate-900/90 border-slate-800'
                : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            {isVipActive ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-400 shrink-0 shadow-md shadow-amber-500/10">
                    <Crown className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                  <div>
                    <h3 className={`text-sm sm:text-base md:text-lg font-black flex items-center gap-2 flex-wrap ${
                      isDarkMode ? 'text-white' : 'text-slate-900'
                    }`}>
                      <span>عضوية VIP ماسية ملكية 👑</span>
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40 font-black">
                        اشتراك دائم مفتوح
                      </span>
                    </h3>
                    <p className={`text-[11px] sm:text-xs mt-0.5 ${isDarkMode ? 'text-amber-200/80' : 'text-amber-800 font-medium'}`}>
                      تم ترقية حسابك لـ VIP — جميع الأقسام والشروحات والاختبارات والملفات مفتوحة لك بلا حدود زمنية!
                    </p>
                  </div>
                </div>
              </div>
            ) : currentUser.isUnlimited ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 sm:p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
                    <InfinityIcon className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                  <div>
                    <h3 className={`text-sm sm:text-base md:text-lg font-black flex items-center gap-2 ${
                      isDarkMode ? 'text-white' : 'text-slate-900'
                    }`}>
                      <span>حسابك يتمتع باشتراك مفتوح دائم ⚡</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        مفتوح
                      </span>
                    </h3>
                    <p className={`text-[11px] sm:text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-700 font-medium'}`}>
                      المنصة مفتوحة لك بالكامل وبلا قيود زمنية، استمتع بجميع الفيديوهات والاختبارات والملفات!
                    </p>
                  </div>
                </div>
              </div>
            ) : isCounterPaused ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 sm:p-3 rounded-2xl bg-purple-500/15 border border-purple-500/35 text-purple-400 shrink-0">
                      <Pause className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div>
                      <h3 className={`text-sm sm:text-base md:text-lg font-black flex items-center gap-2 flex-wrap ${
                        isDarkMode ? 'text-white' : 'text-slate-900'
                      }`}>
                        <span>تم قفل وتجميد عداد الأيام مؤقتاً ⏸️</span>
                        <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 font-black">
                          أيامك محفوظة
                        </span>
                      </h3>
                      <p className={`text-[11px] sm:text-xs mt-0.5 ${isDarkMode ? 'text-purple-200/80' : 'text-purple-800 font-medium'}`}>
                        العداد متوقف حالياً بأمر المشرف ولا يستهلك من اشتراكك. يتبقى لك عند إعادة التشغيل: {daysLeft} يوم.
                      </p>
                    </div>
                  </div>
                  <div className="px-3.5 py-1.5 rounded-xl bg-purple-500/20 border border-purple-400/40 text-purple-300 text-xs sm:text-sm font-black">
                    الرصيد المحفوظ: {daysLeft} يوم
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-center gap-2 sm:gap-2.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-500 shrink-0">
                      <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div>
                      <h3 className={`text-xs sm:text-sm md:text-base font-black ${
                        isDarkMode ? 'text-white' : 'text-slate-900'
                      }`}>
                        متابعة اشتراكك في منصة أقسام رعد
                      </h3>
                      <p className={`text-[11px] sm:text-xs font-bold mt-0.5 ${isDarkMode ? 'text-amber-400' : 'text-amber-700 font-black'}`}>
                        نهاية الاشتراك: يوم {formattedEndDate}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 sm:gap-4 text-xs font-bold">
                    <div className={isDarkMode ? 'text-slate-300' : 'text-slate-800 font-semibold'}>
                      مضى: <span className={`font-black text-xs sm:text-sm ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>{elapsedDays}</span> من {totalDays} يوم
                    </div>
                    <div className={`px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-xl text-xs font-black ${
                      isDarkMode ? 'bg-blue-500/20 border border-blue-500/30 text-blue-300' : 'bg-blue-50 border border-blue-200 text-blue-900'
                    }`}>
                      متبقي: {daysLeft} يوم
                    </div>
                  </div>
                </div>

                {/* Big Progress Bar: Starts from 0 and increases as days elapse */}
                <div className="space-y-1">
                  <div
                    data-progress-track="true"
                    className={`w-full h-3.5 sm:h-4 md:h-5 rounded-2xl overflow-hidden p-0.5 border shadow-inner ${
                      isDarkMode ? 'bg-slate-800/80 border-slate-700/60' : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div
                      data-progress-fill="true"
                      className={`h-full rounded-xl transition-all duration-300 flex items-center justify-end px-2 text-[10px] font-black text-white shadow-lg ${
                        progressPercentage < 35
                          ? 'bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-500 shadow-blue-500/25'
                          : progressPercentage < 65
                          ? 'bg-gradient-to-r from-blue-600 via-indigo-500 to-amber-500 shadow-indigo-500/25'
                          : progressPercentage < 85
                          ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-orange-600 shadow-amber-500/25'
                          : 'bg-gradient-to-r from-orange-500 via-rose-500 to-red-600 shadow-rose-500/30 animate-pulse'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(6, progressPercentage))}%` }}
                    >
                      %{progressPercentage}
                    </div>
                  </div>
                  <div className={`flex items-center justify-between text-[10px] px-1 font-semibold ${
                    isDarkMode ? 'text-slate-500' : 'text-slate-600'
                  }`}>
                    <span>البداية (اليوم 0)</span>
                    <span>اكتمال الاشتراك (%100)</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* If Course has no sections/content yet */}
      {courseSections.length === 0 ? (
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
            className={`w-full p-8 sm:p-12 rounded-3xl border shadow-xl ${
              bgSurface ? '' : isDarkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="w-20 h-20 rounded-3xl bg-blue-500/10 border border-blue-500/20 text-blue-400 mx-auto flex items-center justify-center mb-6 text-3xl">
              📚
            </div>
            <h3 className="text-xl sm:text-2xl font-black mb-3">
              ابدأ بإضافة المحتوى المنفصل لهذا الكورس
            </h3>
            <p className={`text-sm max-w-md mx-auto mb-6 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              لم يتم إضافة أي أقسام أو محاضرات أو اختبارات لهذا الكورس بعد. يمكنك العودة لقائمة الكورسات أو التواصل مع المشرف.
            </p>
            {onBackToCourses && (
              <button
                type="button"
                onClick={onBackToCourses}
                className="px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-black text-sm shadow-lg hover:shadow-blue-500/25 transition-all active:scale-95 inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{t.backToCourses}</span>
              </button>
            )}
          </div>
        </main>
      ) : (
        <>
          {/* Section Switcher Tabs */}
          <div
            data-bg-surface={bgSurface?.tone}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.barBg,
                    borderColor: bgSurface.barBorder,
                    color: bgSurface.textPrimary,
                    backdropFilter: 'blur(12px)',
                  }
                : undefined
            }
            className={`relative z-10 px-2.5 sm:px-4 md:px-8 py-2 sm:py-2.5 border-b overflow-x-auto ${
              bgSurface
                ? ''
                : isDarkMode
                ? 'border-slate-800/60 bg-slate-900/50 backdrop-blur-sm'
                : 'border-slate-200 bg-white/90 backdrop-blur-sm'
            }`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-max max-w-[1700px] mx-auto">
              <span className={`text-[11px] sm:text-xs font-black ml-1 sm:ml-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-700'}`}>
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

          {/* ================= MAIN LEARNING VIEW ================= */}
          {/* "اولا خلي الفيديو عاليسار والمصادر والاقسام عاليمين" */}
          {/* In RTL: Column 1 is displayed on the RIGHT, Column 2 is displayed on the LEFT! */}
          <main
            data-portal-main="true"
            className="relative z-10 flex-1 px-2.5 sm:px-4 md:px-8 py-3 md:py-6 max-w-[1700px] mx-auto w-full"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 md:gap-6 items-start">
              {/* ================= RIGHT SIDE (اليمين): SECTIONS, RESOURCES, CONTENT TABS ================= */}
              <div className="lg:col-span-5 xl:col-span-4 space-y-3 sm:space-y-4">
                {/* Resources list for active section */}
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
                  className={`p-4 rounded-3xl border shadow-xl ${
                    bgSurface ? '' : isDarkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div
                    style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
                    className={`flex items-center justify-between pb-3 border-b mb-3 ${
                      bgSurface ? '' : isDarkMode ? 'border-slate-800/60' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-black ${isDarkMode ? 'text-slate-400' : 'text-slate-700'}`}>
                        {t.resourcesHeader} ({currentSectionResources.length})
                      </span>
                    </div>
                    <span
                      className="text-[11px] font-black"
                      style={{ color: activeTheme?.accent || '#2563eb' }}
                    >
                      {selectedSectionObj?.title}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
                    {currentSectionResources.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500 font-bold">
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

            {/* ================= الحصة التعريفية ================= */}
            {/* "تحت كلمة المصادر المتاحة وفوق الفيديوهات والملفات والاختبارات يكون فالمنتصف بينهم حصة اسمه الحصة التعريفية" */}
            {/* "اولا صغر مستطيل الحصة التعريفية شوية رفعه" */}
            {effectiveIntroLesson.isActive !== false && (
              <div
                className={`raad-card-interactive py-2 px-3 sm:py-2.5 sm:px-4 rounded-2xl border group relative overflow-hidden ${
                  isShowingIntroOnLeft
                    ? 'border-amber-400 ring-2 ring-amber-400/30 bg-amber-500/10 shadow-md shadow-amber-500/10'
                    : isDarkMode
                    ? 'bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900 border-amber-500/30 hover:border-amber-400/70 shadow-sm'
                    : 'bg-gradient-to-r from-amber-50/80 via-white to-amber-50/60 border-amber-300 shadow-sm'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-slate-950 shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                      <Film className="w-4 h-4 stroke-[2.2]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 tracking-tight shadow-xs">
                          الحصة التعريفية 🎬
                        </span>
                        <h3 className={`text-xs sm:text-sm font-black truncate ${
                          isDarkMode ? 'text-white' : 'text-slate-950'
                        }`}>
                          {effectiveIntroLesson.title || 'شرح وتوجيهات المنصة'}
                        </h3>
                      </div>
                      {effectiveIntroLesson.description && (
                        <p className={`text-[10px] sm:text-[11px] truncate mt-0.5 ${
                          isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'
                        }`}>
                          {effectiveIntroLesson.description}
                        </p>
                      )}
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
                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl font-black text-[11px] sm:text-xs w-full sm:w-auto shrink-0 transition-all transform active:scale-95 cursor-pointer shadow-sm ${
                      isShowingIntroOnLeft
                        ? 'bg-amber-400 text-slate-950 ring-1 ring-amber-300 shadow-amber-400/20'
                        : 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-amber-500/20'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{isShowingIntroOnLeft ? t.showingOnLeftBtn : t.watchIntroBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* When unlocked resource is selected: 3 TABS (فيديوهات، اختبارات، ملفات) */}
            {effectiveResourceId && (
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
                className={`p-3 sm:p-4 md:p-5 rounded-3xl border shadow-xl space-y-3.5 sm:space-y-4 ${
                  bgSurface ? '' : isDarkMode ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                }`}
              >
                {/* The 3 Tabs */}
                <div
                  style={
                    bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`grid grid-cols-3 gap-1 sm:gap-1.5 p-1 rounded-2xl border ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-slate-800/60 border-slate-700/60'
                      : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <button
                    onClick={() => {
                      pauseAllVideos();
                      setActiveTab('videos');
                    }}
                    data-active-menu-item={activeTab === 'videos' ? 'true' : undefined}
                    className={`py-2 px-1 sm:px-2 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition ${
                      activeTab === 'videos'
                        ? 'text-white shadow-md'
                        : isDarkMode
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-700 hover:text-black hover:bg-white/80'
                    }`}
                    style={
                      activeTab === 'videos'
                        ? {
                            backgroundColor: activeTheme?.primary || '#2563eb',
                          }
                        : {}
                    }
                  >
                    <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.videosTab} ({resourceVideos.length})</span>
                  </button>

                  <button
                    onClick={() => {
                      pauseAllVideos();
                      setActiveTab('exams');
                    }}
                    data-active-menu-item={activeTab === 'exams' ? 'true' : undefined}
                    className={`py-2 px-1 sm:px-2 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition ${
                      activeTab === 'exams'
                        ? 'bg-amber-600 text-white shadow-md'
                        : isDarkMode
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-700 hover:text-black hover:bg-white/80'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.examsTab} ({resourceExams.length})</span>
                  </button>

                  <button
                    onClick={() => {
                      pauseAllVideos();
                      setActiveTab('files');
                    }}
                    data-active-menu-item={activeTab === 'files' ? 'true' : undefined}
                    className={`py-2 px-1 sm:px-2 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition ${
                      activeTab === 'files'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : isDarkMode
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-700 hover:text-black hover:bg-white/80'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.filesTab} ({resourceFiles.length})</span>
                  </button>
                </div>

                {/* Tab 1: VIDEOS LIST */}
                {activeTab === 'videos' && (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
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

                {/* Tab 2: EXAMS LIST */}
                {activeTab === 'exams' && (
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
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

                {/* Tab 3: FILES LIST */}
                {activeTab === 'files' && (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {resourceFiles.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500 font-bold">{t.noFilesMsg}</div>
                    ) : (
                      resourceFiles.map((file, fIdx) => (
                        <MemoFileRow key={file.id} file={file} idx={fIdx} isDarkMode={isDarkMode} bgSurface={bgSurface} />
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ================= LEFT SIDE (اليسار): VIDEO PLAYER ================= */}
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
                className={`rounded-3xl border-2 overflow-hidden shadow-2xl p-4 md:p-6 transition-all ${
                  bgSurface
                    ? ''
                    : isDarkMode
                    ? 'bg-gradient-to-b from-slate-900 to-slate-950 border-amber-500/40'
                    : 'bg-white border-amber-300 shadow-md'
                }`}
              >
                {/* Intro Video Top Bar */}
                <div className={`flex flex-wrap items-center justify-between gap-3 p-3.5 mb-4 rounded-2xl border ${
                  isDarkMode ? 'bg-gradient-to-r from-amber-950/60 via-slate-800 to-slate-800 border-amber-500/30' : 'bg-amber-50 border-amber-200'
                }`}>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 font-black shrink-0 shadow-md">
                      <Film className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs md:text-sm font-black text-amber-500">
                          الحصة التعريفية لشرح المنصة 🎬
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold">
                          معروضة الآن عاليسار
                        </span>
                      </div>
                      <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
                        شاهد فيديو التوجيهات لشرح طريقة المذاكرة والتدرب لتحقيق المئوية بإذن الله
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      pauseAllVideos();
                      setIsShowingIntroOnLeft(false);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-bold transition border border-slate-700 cursor-pointer shadow-sm"
                  >
                    <span>العودة لشروحات المصادر</span>
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Video Container with Smart Smooth Player and Platform Logo */}
                <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black relative shadow-inner border border-slate-800">
                  {effectiveIntroLesson.videoUrl ? (
                    <SmartVideoPlayer
                      key={`intro-main-${effectiveIntroLesson.videoUrl}`}
                      url={effectiveIntroLesson.videoUrl}
                      backupUrl={effectiveIntroLesson.backupUrl}
                      title={effectiveIntroLesson.title || 'الحصة التعريفية'}
                      watermarkContent={
                        <div className="absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-xl bg-black/80 border border-white/20 shadow-lg select-none opacity-85 group-hover:opacity-100 transition-opacity">
                          <BrandLogo customLogoUrl={systemSettings.logoUrl} size="sm" primaryColor={activeTheme?.primary} />
                          <span className="text-[11px] font-black text-white tracking-wide">أقسام رعد ⚡</span>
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

                {/* Intro Info */}
                <div className="mt-5 space-y-2">
                  <h2 className={`text-xl md:text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                    {effectiveIntroLesson.title || 'الحصة التعريفية لشرح المنصة'}
                  </h2>
                  {effectiveIntroLesson.description && (
                    <p className={`text-sm leading-relaxed pt-1 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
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
                    className={`h-96 rounded-3xl border flex flex-col items-center justify-center p-8 text-center space-y-3 ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/40 border-slate-800 text-slate-500'
                        : 'bg-white border-slate-200 text-slate-400'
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
                  className={`rounded-3xl border overflow-hidden shadow-2xl p-3 sm:p-4 md:p-6 transition-all ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-gradient-to-b from-slate-900 to-slate-950 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  {/* Watch Confirmation Bar ABOVE the video ("واجعل فوق كل فيديو زر تم تاكيد المشاهدة") */}
                  <div
                    style={
                      bgSurface
                        ? {
                            backgroundColor: bgSurface.menuItemBg,
                            borderColor: bgSurface.menuBorder,
                          }
                        : undefined
                    }
                    className={`flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 p-2.5 sm:p-3 mb-3.5 sm:mb-4 rounded-2xl border ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-800/90 border-slate-700/80'
                        : 'bg-slate-50 border-slate-200 shadow-sm'
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-black ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        حالة مشاهدة هذا الفيديو:
                      </span>
                      {isWatched ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" />
                          <span>تمت المشاهدة بنجاح ✓</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-500 border border-amber-500/30">
                          لم يتم التأكيد بعد
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                      {/* Cross-site PiP button above the video (hidden for YouTube links) */}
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
                          className={`flex-1 sm:flex-initial justify-center px-3 py-2 rounded-xl text-xs font-black transition-all duration-200 hover:scale-105 active:scale-95 flex items-center gap-1.5 shadow-sm cursor-pointer border ${
                            isDarkMode
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border-amber-500/40'
                              : 'bg-white hover:bg-slate-100 text-slate-800 border-amber-400/60'
                          }`}
                          title="تشغيل الفيديو في نافذة عائمة تبقى معك حتى لو دخلت أي موقع آخر (PiP)"
                        >
                          <PictureInPicture2 className="w-4 h-4 text-amber-400 animate-pulse" />
                          <span>نافذة عائمة (PiP)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleWatchVideo(activeVideoItem.id)}
                        className={`flex-1 sm:flex-initial justify-center px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 shadow-md ${
                          isWatched
                            ? 'bg-emerald-600 hover:bg-rose-600 text-white group cursor-pointer'
                            : 'text-white hover:opacity-90 shadow-lg cursor-pointer'
                        }`}
                        style={
                          !isWatched
                            ? {
                                backgroundColor: activeTheme?.primary || '#2563eb',
                                boxShadow: `0 4px 14px ${activeTheme?.primary || '#2563eb'}40`,
                              }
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
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black relative shadow-inner">
                    <SmartVideoPlayer
                      key={`lesson-${activeVideoItem.id}-${activeVideoItem.url || ''}`}
                      url={activeVideoItem.url || ''}
                      backupUrl={activeVideoItem.backupUrl}
                      title={activeVideoItem.title}
                      pipTrigger={lessonPipTrigger}
                      pipActionRef={lessonPipActionRef}
                      onEnded={() => handleVideoEnded(activeVideoItem.id)}
                      watermarkContent={
                        <div className="absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-xl bg-black/80 border border-white/20 shadow-lg select-none opacity-85 group-hover:opacity-100 transition-opacity">
                          <BrandLogo customLogoUrl={systemSettings.logoUrl} size="sm" primaryColor={activeTheme?.primary} />
                          <span className="text-[11px] font-black text-white tracking-wide">أقسام رعد ⚡</span>
                        </div>
                      }
                    />
                  </div>

                  {/* Video Info */}
                  <div className="mt-4 sm:mt-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                      <h2 className={`text-lg sm:text-xl md:text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {activeVideoItem.title}
                      </h2>
                      {isWatched && (
                        <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-500 text-xs font-black flex items-center gap-1.5">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>تمت المشاهدة وحفظ الإنجاز</span>
                        </span>
                      )}
                    </div>

                    {activeVideoItem.description && (
                      <p className={`text-xs sm:text-sm leading-relaxed pt-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-700'}`}>
                        {activeVideoItem.description}
                      </p>
                    )}

                    <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs ${
                      isDarkMode ? 'border-slate-800/60 text-slate-500' : 'border-slate-200 text-slate-600 font-bold'
                    }`}>
                      <span>المصدر: {selectedResourceObj?.title || 'عام'}</span>
                      <span className={isDarkMode ? 'text-amber-400' : 'text-amber-600'}>
                        منصة أقسام رعد تضمن لك المئوية بإذن الله ⚡
                      </span>
                    </div>
                  </div>

                  {/* ================= مؤقت المذاكرة المركزي بين الفيديو والملحقات ================= */}
                  <div className={`mt-2.5 pt-1 border-t ${
                    isDarkMode ? 'border-slate-800/70' : 'border-slate-200/80'
                  }`}>
                    <LessonStudyTimer
                      videoId={activeVideoItem.id}
                      isDarkMode={isDarkMode}
                      primaryColor={activeTheme?.primary || '#2563eb'}
                      accentColor={activeTheme?.accent || '#38bdf8'}
                    />
                  </div>

                  {/* ================= الملحقات المربوطة بالفيديو بتصميم مبهر وأشكال شفافة متعددة ================= */}
                  {(linkedExams.length > 0 || linkedFiles.length > 0) && (
                    <div className={`mt-3 pt-3.5 border-t space-y-3 ${
                      isDarkMode ? 'border-slate-800/80' : 'border-slate-200'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            data-preserve-colors="true"
                            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-sm shrink-0"
                            style={{ backgroundColor: activeTheme?.primary || '#2563eb' }}
                          >
                            <Layers className="w-4 h-4 text-white" />
                          </div>
                          <div>
                            <h3 className={`text-sm sm:text-base md:text-lg font-black leading-tight ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                              الملحقات المربوطة بهذا الفيديو
                            </h3>
                            <p className={`text-[11px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                              مرتبة لسهولة التدريب والمراجعة المباشرة بعد المشاهدة
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {linkedExams.length > 0 && (
                            <span className={`text-[11px] font-black px-2.5 py-1 rounded-xl border tabular-nums ${
                              isDarkMode
                                ? 'bg-slate-800/90 border-slate-700 text-slate-200'
                                : 'bg-slate-100 border-slate-200 text-slate-800'
                            }`}>
                              {linkedExams.length} {linkedExams.length === 1 ? 'اختبار' : 'اختبارات'}
                            </span>
                          )}
                          {linkedFiles.length > 0 && (
                            <span className={`text-[11px] font-black px-2.5 py-1 rounded-xl border tabular-nums ${
                              isDarkMode
                                ? 'bg-slate-800/90 border-slate-700 text-slate-200'
                                : 'bg-slate-100 border-slate-200 text-slate-800'
                            }`}>
                              {linkedFiles.length} {linkedFiles.length === 1 ? 'ملف' : 'ملفات'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                        {/* ================= بطاقات الاختبارات المربوطة ================= */}
                        {linkedExams.map((linkedEx) => {
                          const needsLightCtaText = !linkedExamTheme.button.includes('text-slate-950');
                          const examSvgGradId = `examGlow_${linkedEx.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
                          return (
                            <div
                              key={linkedEx.id}
                              style={linkedExamTheme.cardStyle}
                              className={`raad-card-interactive raad-attachment-card rounded-3xl p-4 sm:p-5 border-2 shadow-lg flex flex-col justify-between gap-3.5 group relative overflow-hidden ${linkedExamTheme.cardBg}`}
                            >
                              {/* Layered transparent geometric, trophy & quiz vector drawings */}
                              <div
                                data-transparent-overlay="true"
                                className="pointer-events-none select-none absolute inset-0 overflow-hidden"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 360 240"
                                  fill="none"
                                  preserveAspectRatio="xMidYMid slice"
                                  style={linkedExamTheme.iconStyle}
                                  className={`w-full h-full ${linkedExamTheme.iconColor}`}
                                >
                                  <defs>
                                    <radialGradient id={examSvgGradId} cx="20%" cy="85%" r="65%">
                                      <stop offset="0%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.18' : '0.12'} />
                                      <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                                    </radialGradient>
                                  </defs>
                                  <rect width="360" height="240" fill={`url(#${examSvgGradId})`} />

                                  {/* Top-Right Geometric Constellation (Hexagon, Triangle, Dot Matrix) */}
                                  <g opacity={isDarkMode ? '0.12' : '0.10'}>
                                    <polygon points="315,18 335,30 335,52 315,64 295,52 295,30" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.06" />
                                    <polygon points="266,22 280,46 252,46" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.05" />
                                    <circle cx="332" cy="84" r="14" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" />
                                    <circle cx="240" cy="24" r="2.2" fill="currentColor" />
                                    <circle cx="250" cy="24" r="2.2" fill="currentColor" />
                                    <circle cx="240" cy="34" r="2.2" fill="currentColor" />
                                    <circle cx="250" cy="34" r="2.2" fill="currentColor" />
                                  </g>

                                  {/* Floating Transparent Geometric Accents */}
                                  <g opacity={isDarkMode ? '0.13' : '0.11'}>
                                    <rect x="172" y="34" width="12" height="12" rx="3" transform="rotate(24 172 34)" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.08" />
                                    <circle cx="198" cy="186" r="7" stroke="currentColor" strokeWidth="1.3" />
                                    <circle cx="144" cy="204" r="3.5" fill="currentColor" fillOpacity="0.35" />
                                    <path d="M222 146L225 153L232 156L225 159L222 166L219 159L212 156L219 153L222 146Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.16" />
                                  </g>

                                  {/* Bottom-Left Hero Vector Composition: Orbital Arcs, Quiz Sheet, Trophy, Mastery Bars & Lightning */}
                                  <g
                                    opacity={isDarkMode ? '0.15' : '0.12'}
                                    className="transition-transform duration-300 origin-[76px_172px] group-hover:scale-105 group-hover:-rotate-1"
                                  >
                                    {/* Concentric orbital protractor rings */}
                                    <circle cx="72" cy="176" r="74" stroke="currentColor" strokeWidth="1.4" strokeDasharray="6 5" />
                                    <circle cx="72" cy="176" r="52" stroke="currentColor" strokeWidth="1.2" />
                                    <path d="M18 142A64 64 0 0 1 132 138" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 5" />

                                    {/* Quiz Sheet with Checkmark Seal */}
                                    <rect x="26" y="96" width="66" height="84" rx="11" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.08" />
                                    <path d="M39 116H78M39 130H72M39 144H62" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                                    <circle cx="88" cy="164" r="16" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.6" />
                                    <path d="M81 164L86 169L96 158" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />

                                    {/* Mini Mastery Bar Chart + Trophy Crest */}
                                    <rect x="104" y="138" width="8" height="22" rx="2.5" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.2" />
                                    <rect x="116" y="128" width="8" height="32" rx="2.5" fill="currentColor" fillOpacity="0.34" stroke="currentColor" strokeWidth="1.2" />
                                    <rect x="128" y="116" width="8" height="44" rx="2.5" fill="currentColor" fillOpacity="0.42" stroke="currentColor" strokeWidth="1.2" />

                                    {/* Lightning Bolt Accent */}
                                    <path d="M114 82L102 99H112L108 113L122 95H112L114 82Z" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />

                                    {/* Crisp 4-point Stars */}
                                    <path d="M38 66L41 74L49 77L41 80L38 88L35 80L27 77L35 74L38 66Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.18" />
                                    <path d="M150 96L152 101L157 103L152 105L150 110L148 105L143 103L148 101L150 96Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.16" />
                                  </g>
                                </svg>
                              </div>

                              {/* Top Header Row */}
                              <div className="relative z-10 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div
                                    style={linkedExamTheme.badgeStyle}
                                    className={`raad-attachment-icon w-9 h-9 rounded-2xl ${linkedExamTheme.badgeBg} border ${linkedExamTheme.badgeBorder} flex items-center justify-center shrink-0 shadow-xs`}
                                  >
                                    <Award style={linkedExamTheme.iconStyle} className={`w-4 h-4 ${linkedExamTheme.iconColor}`} />
                                  </div>
                                  <div className="min-w-0">
                                    <span style={linkedExamTheme.accentStyle} className={`block text-[11px] font-black truncate ${linkedExamTheme.badgeText}`}>
                                      اختبار تفاعلي مربوط
                                    </span>
                                    <span className={`block text-[10px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                                      تطبيق مباشر على الدرس
                                    </span>
                                  </div>
                                </div>

                                <span style={linkedExamTheme.badgeStyle} className={`text-[11px] font-mono tabular-nums font-black px-2.5 py-1 rounded-xl border shrink-0 ${linkedExamTheme.targetBadge}`}>
                                  الهدف {linkedEx.targetPercentage || 90}%
                                </span>
                              </div>

                              {/* Main Info Block */}
                              <div className="relative z-10 space-y-2 flex-1">
                                <h4 className={`text-base sm:text-lg font-black transition-colors leading-snug ${
                                  isDarkMode ? 'text-white' : 'text-slate-950'
                                } ${linkedExamTheme.titleHover}`}>
                                  {linkedEx.title}
                                </h4>

                                {linkedEx.description && (
                                  <p className={`text-xs leading-relaxed line-clamp-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                                    {linkedEx.description}
                                  </p>
                                )}

                                {/* Organized Metadata Grid */}
                                <div className={`grid grid-cols-2 gap-2 pt-1.5 border-t ${
                                  isDarkMode ? 'border-white/10' : 'border-slate-900/10'
                                }`}>
                                  <div style={linkedExamTheme.accentStyle} className={`flex items-center gap-1.5 text-xs font-bold tabular-nums ${linkedExamTheme.info}`}>
                                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{linkedEx.questions?.length || 0} سؤال</span>
                                  </div>
                                  <div style={linkedExamTheme.accentStyle} className={`flex items-center gap-1.5 text-xs font-bold tabular-nums ${linkedExamTheme.info}`}>
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                    <span>{linkedEx.durationMinutes || 15} دقيقة</span>
                                  </div>
                                </div>
                              </div>

                              {/* Action Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenExamPrompt(linkedEx)}
                                data-preserve-colors={needsLightCtaText ? 'true' : undefined}
                                style={linkedExamTheme.buttonStyle}
                                className={`relative z-10 w-full py-3 px-4 rounded-2xl ${linkedExamTheme.button} font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap`}
                              >
                                <Zap className="w-4 h-4 shrink-0" />
                                <span>{t.startExamBtn}</span>
                              </button>
                            </div>
                          );
                        })}

                        {/* ================= بطاقات الملفات المربوطة ================= */}
                        {linkedFiles.map((linkedFl) => {
                          const fileLink = linkedFl.url || linkedFl.fileData;
                          const needsLightFileCtaText = !linkedFileTheme.button.includes('text-slate-950');
                          const fileSvgGradId = `fileGlow_${linkedFl.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
                          return (
                            <div
                              key={linkedFl.id}
                              style={linkedFileTheme.cardStyle}
                              className={`raad-card-interactive raad-attachment-card rounded-3xl p-4 sm:p-5 border-2 shadow-lg flex flex-col justify-between gap-3.5 group relative overflow-hidden ${linkedFileTheme.cardBg}`}
                            >
                              {/* Layered transparent open-book, layered notes, pen nib & orbital vector drawings */}
                              <div
                                data-transparent-overlay="true"
                                className="pointer-events-none select-none absolute inset-0 overflow-hidden"
                                aria-hidden="true"
                              >
                                <svg
                                  viewBox="0 0 360 240"
                                  fill="none"
                                  preserveAspectRatio="xMidYMid slice"
                                  style={linkedFileTheme.iconStyle}
                                  className={`w-full h-full ${linkedFileTheme.iconColor}`}
                                >
                                  <defs>
                                    <radialGradient id={fileSvgGradId} cx="20%" cy="85%" r="65%">
                                      <stop offset="0%" stopColor="currentColor" stopOpacity={isDarkMode ? '0.18' : '0.12'} />
                                      <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                                    </radialGradient>
                                  </defs>
                                  <rect width="360" height="240" fill={`url(#${fileSvgGradId})`} />

                                  {/* Top-Right Layered Floating Sheet & Geometric Accents */}
                                  <g opacity={isDarkMode ? '0.12' : '0.10'}>
                                    <rect x="292" y="18" width="44" height="54" rx="8" transform="rotate(8 292 18)" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.06" />
                                    <rect x="282" y="24" width="44" height="54" rx="8" transform="rotate(-6 282 24)" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.04" />
                                    <path d="M294 42H316M294 52H312" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                                    <circle cx="258" cy="36" r="12" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 4" />
                                    <circle cx="338" cy="90" r="3" fill="currentColor" />
                                  </g>

                                  {/* Floating Transparent Shapes Across Card */}
                                  <g opacity={isDarkMode ? '0.13' : '0.11'}>
                                    <polygon points="184,26 196,46 172,46" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.08" />
                                    <circle cx="212" cy="182" r="8" stroke="currentColor" strokeWidth="1.3" />
                                    <rect x="164" y="192" width="10" height="10" rx="2.5" transform="rotate(35 164 192)" fill="currentColor" fillOpacity="0.22" />
                                    <path d="M236 144L239 151L246 154L239 157L236 164L233 157L226 154L233 151L236 144Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.16" />
                                  </g>

                                  {/* Bottom-Left Hero Vector Composition: Open Book, Bookmark Ribbon, Fountain Pen Nib & Orbital Ring */}
                                  <g
                                    opacity={isDarkMode ? '0.15' : '0.12'}
                                    className="transition-transform duration-300 origin-[82px_170px] group-hover:scale-105 group-hover:rotate-1"
                                  >
                                    {/* Concentric orbital aura */}
                                    <circle cx="82" cy="168" r="72" stroke="currentColor" strokeWidth="1.3" strokeDasharray="5 5" />
                                    <circle cx="82" cy="168" r="52" stroke="currentColor" strokeWidth="1.1" strokeDasharray="2 4" />

                                    {/* Open Book Left & Right Pages */}
                                    <path
                                      d="M24 128C24 121 30 116 37 116H68C77 116 82 121 82 129V194C82 188 76 184 68 184H37C30 184 24 179 24 172V128Z"
                                      stroke="currentColor"
                                      strokeWidth="1.6"
                                      fill="currentColor"
                                      fillOpacity="0.08"
                                    />
                                    <path
                                      d="M140 128C140 121 134 116 127 116H96C87 116 82 121 82 129V194C82 188 88 184 96 184H127C134 184 140 179 140 172V128Z"
                                      stroke="currentColor"
                                      strokeWidth="1.6"
                                      fill="currentColor"
                                      fillOpacity="0.05"
                                    />
                                    {/* Ruled Study Lines */}
                                    <path d="M36 135H68M36 148H66M36 161H58M95 135H127M95 148H124M95 161H116" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />

                                    {/* Bookmark Ribbon */}
                                    <path d="M108 106V132L114 126L120 132V106" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />

                                    {/* Stylized Fountain Pen Nib / Highlighter */}
                                    <g transform="translate(116 74) rotate(28)">
                                      <path d="M12 0L22 20L16 34H8L2 20L12 0Z" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.14" strokeLinejoin="round" />
                                      <line x1="12" y1="0" x2="12" y2="17" stroke="currentColor" strokeWidth="1.3" />
                                      <circle cx="12" cy="19" r="2.2" fill="currentColor" />
                                    </g>

                                    {/* Twinkling 4-point Knowledge Stars */}
                                    <path d="M48 76L51 84L59 87L51 90L48 98L45 90L37 87L45 84L48 76Z" stroke="currentColor" strokeWidth="1.2" fill="currentColor" fillOpacity="0.18" />
                                    <path d="M156 112L158 117L163 119L158 121L156 126L154 121L149 119L154 117L156 112Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.16" />
                                  </g>
                                </svg>
                              </div>

                              {/* Top Header Row */}
                              <div className="relative z-10 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div
                                    style={linkedFileTheme.badgeStyle}
                                    className={`raad-attachment-icon w-9 h-9 rounded-2xl ${linkedFileTheme.badgeBg} border ${linkedFileTheme.badgeBorder} flex items-center justify-center shrink-0 shadow-xs`}
                                  >
                                    <FileText style={linkedFileTheme.iconStyle} className={`w-4 h-4 ${linkedFileTheme.iconColor}`} />
                                  </div>
                                  <div className="min-w-0">
                                    <span style={linkedFileTheme.accentStyle} className={`block text-[11px] font-black truncate ${linkedFileTheme.badgeText}`}>
                                      ملف ملخص ومذكرة
                                    </span>
                                    <span className={`block text-[10px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                                      مرجع الدرس الشامل
                                    </span>
                                  </div>
                                </div>

                                <span style={linkedFileTheme.badgeStyle} className={`text-[11px] font-mono tabular-nums font-black px-2.5 py-1 rounded-xl border shrink-0 ${linkedFileTheme.targetBadge}`}>
                                  {linkedFl.fileSize || 'PDF'}
                                </span>
                              </div>

                              {/* Main Info Block */}
                              <div className="relative z-10 space-y-2 flex-1">
                                <h4 className={`text-base sm:text-lg font-black transition-colors leading-snug ${
                                  isDarkMode ? 'text-white' : 'text-slate-950'
                                } ${linkedFileTheme.titleHover}`}>
                                  {linkedFl.title || linkedFl.fileName || 'ملف الشرح والملخص'}
                                </h4>

                                {linkedFl.description ? (
                                  <p className={`text-xs leading-relaxed line-clamp-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                                    {linkedFl.description}
                                  </p>
                                ) : (
                                  <p className={`text-xs leading-relaxed line-clamp-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                                    ملف ومستند مرفق ومربوط مع هذا الفيديو للمذاكرة والمراجعة الشاملة.
                                  </p>
                                )}

                                <div style={linkedFileTheme.accentStyle} className={`flex items-center gap-2 pt-1.5 border-t text-xs font-bold ${
                                  isDarkMode ? 'border-white/10' : 'border-slate-900/10'
                                } ${linkedFileTheme.info}`}>
                                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>جاهز للفتح والتحميل الفوري</span>
                                </div>
                              </div>

                              {/* Action Buttons */}
                              <div className="relative z-10 flex items-center gap-2">
                                {fileLink ? (
                                  <a
                                    href={fileLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-preserve-colors={needsLightFileCtaText ? 'true' : undefined}
                                    style={linkedFileTheme.buttonStyle}
                                    className={`flex-1 py-3 px-4 rounded-2xl ${linkedFileTheme.button} font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap`}
                                  >
                                    <ExternalLink className="w-4 h-4 shrink-0" />
                                    <span>فتح وقراءة الملف</span>
                                  </a>
                                ) : (
                                  <div className={`flex-1 py-3 px-4 rounded-2xl font-bold text-xs text-center ${
                                    isDarkMode ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-700 border border-slate-200'
                                  }`}>
                                    الملف متوفر للمشاهدة
                                  </div>
                                )}

                                {fileLink && (
                                  <a
                                    href={fileLink}
                                    download={linkedFl.fileName || 'document.pdf'}
                                    style={linkedFileTheme.badgeStyle}
                                    className={`p-3 rounded-2xl border transition shrink-0 cursor-pointer shadow-sm ${
                                      isDarkMode
                                        ? `bg-slate-800 hover:bg-slate-700 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                        : `bg-white hover:bg-slate-100 ${linkedFileTheme.iconColor} ${linkedFileTheme.badgeBorder}`
                                    }`}
                                    title="تحميل الملف للجهاز"
                                    aria-label="تحميل الملف للجهاز"
                                  >
                                    <Download className="w-4 h-4" />
                                  </a>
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

      {/* مجلداتي Modal */}
      {showFoldersModal && (
        <ErrorBoundary
          fallbackTitle="تعذر عرض نافذة المجلدات"
          onReset={() => navigateBack(courseFallbackPath)}
        >
          <FoldersModal
            isOpen={showFoldersModal}
            onClose={() => navigateBack(courseFallbackPath)}
            currentUser={currentUser}
            onStartFolderExam={handleStartFolderExam}
            isDarkMode={isDarkMode}
            courseId={activeCourse?.id || 'course_default_1'}
            courseTitle={activeCourse?.title}
          />
        </ErrorBoundary>
      )}

      {/* المميزات Modal */}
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

      {/* ================= MODAL: الحصة التعريفية ================= */}
      {showIntroModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/92 animate-in fade-in duration-200">
          <div className={`relative w-full max-w-4xl rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
            isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            {/* Modal Header */}
            <div className={`p-4 sm:p-6 border-b flex items-center justify-between gap-3 ${
              isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50/80'
            }`}>
              <div className="flex items-center gap-3">
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-2xl">
                  <Film className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-500 font-bold border border-amber-500/30">
                      الحصة التعريفية 🎬
                    </span>
                    {activeCourse?.title && (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 font-bold border border-blue-500/30">
                        {activeCourse.title}
                      </span>
                    )}
                  </div>
                  <h3 className={`text-base sm:text-lg font-black mt-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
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
                className={`p-2.5 rounded-xl transition cursor-pointer ${
                  isDarkMode ? 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700' : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Video Player (NO AUTOPLAY) */}
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black shadow-inner">
                {effectiveIntroLesson.videoUrl ? (
                    <SmartVideoPlayer
                      key={effectiveIntroLesson.videoUrl}
                      url={effectiveIntroLesson.videoUrl}
                      backupUrl={effectiveIntroLesson.backupUrl}
                      title={effectiveIntroLesson.title || 'الحصة التعريفية'}
                      externalVideoRef={introVideoRef}
                    />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-slate-500 space-y-2">
                    <Video className="w-12 h-12 stroke-[1.5] opacity-40" />
                    <p className="text-sm font-bold">لم يتم رفع فيديو الحصة التعريفية بعد من لوحة التحكم</p>
                  </div>
                )}
              </div>

              {effectiveIntroLesson.description && (
                <div className={`p-4 rounded-2xl border text-xs md:text-sm leading-relaxed ${
                  isDarkMode ? 'bg-slate-800/50 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <p className="font-bold text-amber-500 mb-1">📌 تفاصيل وتوجيهات الحصة:</p>
                  <p>{effectiveIntroLesson.description}</p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex justify-end ${
              isDarkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'
            }`}>
              <button
                type="button"
                onClick={() => {
                  introVideoRef.current?.pause();
                  setShowIntroModal(false);
                }}
                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition cursor-pointer shadow-md"
              >
                إغلاق والعودة للمنصة
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= FLOATING MINI-PLAYER (صورة مصغرة مع شعار المنصة) ================= */}
      {isMiniPlayerOpen && activeVideo && (
        <div
          className="fixed bottom-3 left-3 right-3 sm:right-auto sm:bottom-5 sm:left-5 z-[9999] w-auto sm:w-80 md:w-96 rounded-3xl overflow-hidden shadow-2xl border-2 border-emerald-500/70 bg-gradient-to-b from-slate-900 to-slate-950 animate-in slide-in-from-bottom-5 duration-300 select-none flex flex-col transition-all"
          dir="rtl"
        >
          {/* Mini-Player Header with Platform Logo & Video Title */}
          <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border-b border-emerald-500/40 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <BrandLogo customLogoUrl={systemSettings.logoUrl} size="sm" primaryColor={activeTheme?.primary} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-black text-emerald-400">منصة أقسام رعد ⚡</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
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
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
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
                className="p-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600 text-rose-300 hover:text-white transition cursor-pointer"
                title="إغلاق الصورة المصغرة"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Mini Video Container */}
          <div className="aspect-video w-full bg-black relative overflow-hidden group">
            {/* Watermark logo inside the mini video player */}
            <div className="absolute top-2 left-2 z-10 pointer-events-none flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-black/80 border border-white/20 shadow-md">
              <BrandLogo customLogoUrl={systemSettings.logoUrl} size="sm" primaryColor={activeTheme?.primary} />
              <span className="text-[10px] font-black text-white">رعد</span>
            </div>

            <SmartVideoPlayer
              key={`mini-${activeVideo.id}-${resolveVideoUrl(activeVideo)}`}
              url={resolveVideoUrl(activeVideo)}
              backupUrl={activeVideo.backupUrl ? resolveVideoUrl(activeVideo.backupUrl) : undefined}
              title={activeVideo.title}
              externalVideoRef={miniVideoRef}
            />
          </div>
        </div>
      )}

      {/* ================= MODAL: VIEW & PRINT OFFICIAL CERTIFICATE ================= */}
      {currentUser.certificateIssued && (
        <CertificateModal
          isOpen={showCertificateModal}
          onClose={() => navigateBack(courseFallbackPath)}
          certificate={currentUser.certificateIssued}
          logoUrl={systemSettings.logoUrl}
          primaryColor={activeTheme?.primary || '#2563eb'}
        />
      )}
    </div>
  );
};
