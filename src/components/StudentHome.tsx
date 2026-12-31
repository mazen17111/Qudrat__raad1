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
  Bot,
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
import { ExamSystemSwitcher } from './ExamSystemSwitcher';
import {
  ExamThemeMode,
  loadPreferredExamSystem,
  resolveAllExamSystemThemes,
  resolveExamTheme,
  saveExamSystemThemeForSystem,
  savePreferredExamSystem,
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
import { RaadAiFloatingWidget } from './RaadAiFloatingWidget';
import { openRaadAiWidget } from '../utils/raadAiStorage';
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

/**
 * Converts internal/underscore section or resource labels into clean Arabic display titles
 * without mutating stored IDs or Firestore records.
 */
function formatDisplayLabel(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^أقسام[\s_-]*لم[\s_-]*تشرح$/u.test(value)) {
    return 'أقسام قيد الشرح';
  }
  return value
    .replace(/أقسام[\s_-]*لم[\s_-]*تشرح/gu, 'أقسام قيد الشرح')
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strips raw file extensions (e.g. .pdf, .mp4), numeric upload prefixes, and underscores
 * so students always see clean, readable Arabic/English lesson titles.
 */
function formatContentTitle(raw?: string | null, fallback = 'محتوى تعليمي'): string {
  const cleaned = formatDisplayLabel(raw)
    .replace(/\.(pdf|mp4|mov|mkv|webm|avi|pptx?|docx?|xlsx?|csv|png|jpe?g|webp|zip|rar)$/i, '')
    .replace(/^(?:\d{10,}|IMG|VID|FILE|DOC)[\s_-]+/i, '')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || fallback;
}

const MemoSectionButton = React.memo<{
  sec: SectionItem;
  idx: number;
  isSecActive: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  videoCount?: number;
  examCount?: number;
  fileCount?: number;
  onSelect: (id: string) => void;
}>(({
  sec,
  idx,
  isSecActive,
  isDarkMode,
  bgSurface,
  videoCount = 0,
  examCount = 0,
  fileCount = 0,
  onSelect,
}) => {
  const displayTitle = formatDisplayLabel(sec.title);
  return (
    <button
      type="button"
      onClick={() => onSelect(sec.id)}
      data-active-menu-item={isSecActive ? 'true' : undefined}
      data-preserve-colors={isSecActive ? 'true' : undefined}
      className={`raad-section-row relative w-full px-3 py-2.5 rounded-xl text-right transition-colors flex items-start justify-between gap-2.5 cursor-pointer border min-h-[52px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
        isSecActive
          ? isDarkMode
            ? 'bg-[#1D4ED8]/22 border-[#38BDF8]/70 text-[#F1F5F9]'
            : 'bg-blue-50 border-[#1D4ED8] text-slate-950'
          : bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-transparent border-transparent text-[#CBD5E1] hover:bg-[#142544]/70 hover:text-white hover:border-[#1E3A5F]'
          : 'bg-transparent border-transparent text-slate-700 hover:bg-blue-50/60 hover:text-slate-950 hover:border-blue-200'
      }`}
      style={
        !isSecActive && bgSurface
          ? {
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
            }
          : undefined
      }
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span
          className={`mt-0.5 w-6 h-6 rounded-lg text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 ${
            isSecActive
              ? 'bg-[#1D4ED8] text-white'
              : isDarkMode
              ? 'bg-[#070B14] text-[#94A3B8] border border-[#1E3A5F]'
              : 'bg-slate-100 text-slate-600 border border-slate-200'
          }`}
        >
          {String(sec.order || idx + 1).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <div className={`text-xs sm:text-[13px] font-bold truncate leading-snug ${isSecActive ? (isDarkMode ? 'text-white' : 'text-[#1E3A8A]') : ''}`}>
            {displayTitle}
          </div>
          <div
            className={`text-[11px] font-medium tabular-nums truncate mt-0.5 ${
              isSecActive
                ? isDarkMode
                  ? 'text-[#BAE6FD]'
                  : 'text-[#1D4ED8]'
                : isDarkMode
                ? 'text-[#64748B]'
                : 'text-slate-500'
            }`}
          >
            {videoCount} فيديو · {examCount} اختبار · {fileCount} ملف
          </div>
        </div>
      </div>
      <ChevronLeft
        className={`w-3.5 h-3.5 mt-1 shrink-0 transition-transform ${
          isSecActive
            ? isDarkMode
              ? 'text-[#38BDF8] -translate-x-0.5'
              : 'text-[#1D4ED8] -translate-x-0.5'
            : isDarkMode
            ? 'text-[#475569]'
            : 'text-slate-400'
        }`}
      />
    </button>
  );
});

const MemoResourceRow = React.memo<{
  res: ResourceItem;
  idx: number;
  isSelected: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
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
  videoCount = 0,
  examCount = 0,
  fileCount = 0,
  onSelect,
}) => {
  const displayTitle = formatDisplayLabel(res.title);
  return (
    <button
      type="button"
      onClick={() => onSelect(res.id)}
      title={res.description ? `${displayTitle} — ${res.description}` : displayTitle}
      data-active-menu-item={isSelected ? 'true' : undefined}
      data-preserve-colors={isSelected ? 'true' : undefined}
      className={`relative w-full px-3 py-2.5 rounded-xl text-right transition-colors cursor-pointer border flex items-center justify-between gap-2.5 min-h-[52px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
        isSelected
          ? isDarkMode
            ? 'bg-[#1D4ED8] border-[#38BDF8]/80 text-white'
            : 'bg-[#1D4ED8] border-[#1E40AF] text-white'
          : bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-transparent border-transparent text-[#CBD5E1] hover:bg-[#142544]/70 hover:text-white hover:border-[#1E3A5F]'
          : 'bg-transparent text-slate-800 hover:text-slate-950 hover:border-blue-200 border-transparent hover:bg-blue-50/60'
      }`}
      style={
        !isSelected && bgSurface
          ? {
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
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/20 bg-black/15"
          />
        ) : (
          <span
            className={`w-7 h-7 rounded-lg text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 ${
              isSelected
                ? 'bg-white/20 text-white'
                : isDarkMode
                ? 'bg-[#070B14] text-[#94A3B8] border border-[#1E3A5F]'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            {String(res.order || idx + 1).padStart(2, '0')}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-[13px] font-bold truncate leading-snug">
            {displayTitle}
          </div>
          <div
            className={`text-[11px] font-medium tabular-nums truncate mt-0.5 ${
              isSelected
                ? 'text-[#DBEAFE]'
                : isDarkMode
                ? 'text-[#64748B]'
                : 'text-slate-500'
            }`}
          >
            {videoCount} فيديو · {examCount} اختبار · {fileCount} ملف
          </div>
        </div>
      </div>

      <ChevronLeft className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : isDarkMode ? 'text-[#475569]' : 'text-slate-400'}`} />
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
  onSelect: (video: ContentItem) => void;
}>(({ video, idx, isWatched, isCurrent, isDarkMode, bgSurface, onSelect }) => {
  const cleanTitle = formatContentTitle(video.title, 'درس مسجل');
  const durationLabel = video.durationMinutes
    ? `${video.durationMinutes} دقيقة`
    : video.showAsEducationalVideo
    ? 'فيديو تعليمي'
    : 'درس مسجل';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(video)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(video);
        }
      }}
      className={`raad-list-row w-full p-2.5 text-right cursor-pointer flex items-center justify-between gap-2.5 transition-colors rounded-xl border min-h-[64px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
        isCurrent
          ? isDarkMode
            ? 'bg-[#1D4ED8]/22 border-[#38BDF8] text-white'
            : 'bg-blue-50 border-[#1D4ED8] text-slate-950'
          : bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-[#070B14]/70 border-[#1E3A5F]/80 hover:bg-[#142544]/75 hover:border-[#38BDF8]/55 text-[#CBD5E1]'
          : 'bg-[#F8FAFC] border-blue-100 hover:bg-blue-50/60 hover:border-blue-300 text-slate-900'
      }`}
      style={
        !isCurrent && bgSurface
          ? {
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
            }
          : undefined
      }
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span
          className={`mt-0.5 w-7 h-7 rounded-lg text-[11px] font-bold tabular-nums shrink-0 flex items-center justify-center ${
            isCurrent
              ? 'bg-[#1D4ED8] text-white'
              : isWatched
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35'
              : isDarkMode
              ? 'bg-[#0F1B33] border border-[#1E3A5F] text-[#94A3B8]'
              : 'bg-white border border-blue-200 text-slate-600'
          }`}
        >
          {isWatched && !isCurrent ? (
            <CheckCircle className="w-3.5 h-3.5" />
          ) : (
            String(idx + 1).padStart(2, '0')
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div
            className={`text-xs sm:text-[13px] font-bold leading-snug line-clamp-2 ${
              isCurrent
                ? isDarkMode
                  ? 'text-white'
                  : 'text-[#1E3A8A]'
                : isDarkMode
                ? 'text-[#F1F5F9]'
                : 'text-slate-950'
            }`}
          >
            {cleanTitle}
          </div>
          <div
            className={`text-[11px] mt-1 tabular-nums flex items-center flex-wrap gap-1.5 ${
              isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'
            }`}
          >
            <span>{durationLabel}</span>
            <span aria-hidden="true">·</span>
            {isWatched ? (
              <span className="text-emerald-400 font-semibold">مشاهَد</span>
            ) : isCurrent ? (
              <span className={`font-semibold ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                قيد التشغيل
              </span>
            ) : (
              <span>غير مؤكد</span>
            )}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(video);
        }}
        data-preserve-colors={isCurrent ? 'true' : undefined}
        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap transition-colors ${
          isCurrent
            ? 'bg-[#1D4ED8] text-white'
            : isDarkMode
            ? 'bg-[#0F1B33] border border-[#1E3A5F] text-[#38BDF8] hover:bg-[#1D4ED8] hover:text-white hover:border-[#38BDF8]'
            : 'bg-white border border-blue-200 text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white'
        }`}
        aria-label={`تشغيل ${cleanTitle}`}
      >
        <Play className="w-3 h-3 fill-current" />
        <span>{isCurrent ? 'يعمل' : 'تشغيل'}</span>
      </button>
    </div>
  );
});

const MemoExamRow = React.memo<{
  exam: ContentItem;
  idx: number;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  readyBadgeText: string;
  startBtnText: string;
  onStart: (exam: ContentItem) => void;
}>(({ exam, idx, isDarkMode, bgSurface, startBtnText, onStart }) => (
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
    className={`raad-list-row p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-[#070B14]/65 border-[#1E3A5F] hover:border-[#38BDF8]/55'
        : 'bg-slate-50/70 border-slate-200 hover:border-blue-300'
    }`}
  >
    <div className="flex items-start gap-3 min-w-0">
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
          isDarkMode
            ? 'bg-[#1D4ED8]/15 border-[#38BDF8]/30 text-[#38BDF8]'
            : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
        }`}
      >
        <Award className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className={`text-[11px] font-semibold tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
          <span>#{String(idx + 1).padStart(2, '0')}</span>
          <span aria-hidden="true" className="mx-1.5 opacity-60">·</span>
          <span>{exam.questions?.length || 0} سؤال</span>
          <span aria-hidden="true" className="mx-1.5 opacity-60">·</span>
          <span>{exam.durationMinutes || 15} دقيقة</span>
        </div>
        <h4 className={`text-xs sm:text-sm font-bold leading-snug mt-0.5 line-clamp-2 ${isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-950'}`}>
          {formatContentTitle(exam.title, 'اختبار تدريبي')}
        </h4>
      </div>
    </div>

    <button
      type="button"
      onClick={() => onStart(exam)}
      data-preserve-colors="true"
      className="min-h-[38px] px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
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
      className={`raad-list-row p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors ${
        bgSurface
          ? 'hover:opacity-95'
          : isDarkMode
          ? 'bg-[#070B14]/65 border-[#1E3A5F] hover:border-[#38BDF8]/55'
          : 'bg-slate-50/70 border-slate-200 hover:border-blue-300'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
            isDarkMode
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          <FileText className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className={`text-[11px] font-semibold tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
            #{String(idx + 1).padStart(2, '0')} · {file.fileSize || 'مستند جاهز'}
          </div>
          <div className={`text-xs sm:text-sm font-bold truncate ${isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-950'}`}>
            {formatContentTitle(file.title, 'ملف الشرح والملخص')}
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
          className={`min-h-[36px] px-3.5 rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
            isDarkMode
              ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#38BDF8] hover:bg-[#1D4ED8] hover:text-white'
              : 'bg-white border-blue-200 text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>فتح</span>
        </button>
      ) : (
        <span className={`text-[11px] font-medium shrink-0 ${isDarkMode ? 'text-[#64748B]' : 'text-slate-400'}`}>
          مرفق
        </span>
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
  const [videoPlaylistQuery, setVideoPlaylistQuery] = useState('');
  const [sidebarMode, setSidebarMode] = useState<'sections' | 'resources'>('sections');
  const [isQuickSearchTabActive, setIsQuickSearchTabActive] = useState(false);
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
  const [selectedExamSystem, setSelectedExamSystem] = useState<ExamSystemType>(() =>
    loadPreferredExamSystem(currentUser.id)
  );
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
  const [leftExamSystem, setLeftExamSystem] = useState<ExamSystemType>(() =>
    loadPreferredExamSystem(currentUser.id)
  );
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
    const preferredSystem = loadPreferredExamSystem(currentUser.id);
    setActiveExam(null);
    setExamToStart(freshExam);
    setExamStartStep(1);
    setSelectedExamSystem(preferredSystem);
    setSelectedResultDisplayMode('immediate');
    navigateTo(`/exam/${encodeURIComponent(freshExam.id)}`);
  };

  const handleSelectExamSystem = (system: ExamSystemType) => {
    setSelectedExamSystem(system);
    setLeftExamSystem(system);
    savePreferredExamSystem(system, currentUser.id);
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
    const preferredSystem = loadPreferredExamSystem(currentUser.id);
    const resolvedTheme = resolveExamTheme(preferredSystem, isDarkMode, currentUser.id, currentUser.preferredExamSystemThemes);
    const nextExamPayload: ActiveExamPayload = {
      id: `folder_${Date.now()}`,
      title: `اختبار ${folderTitle}`,
      questions: normalizedFolderQs,
      isTimed,
      examSystem: preferredSystem,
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
      const preferredSystem = loadPreferredExamSystem(currentUser.id);
      setActiveExam(null);
      setExamToStart(matched);
      setExamStartStep(1);
      setSelectedExamSystem(preferredSystem);
      setSelectedResultDisplayMode('immediate');
    }
  }, [route, contentItems, activeExam, examToStart, setActiveExam, setExamToStart, currentUser.id]);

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

  useEffect(() => {
    setVideoPlaylistQuery('');
  }, [effectiveResourceId, effectiveSectionId]);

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
      setSidebarMode('resources');
      setIsQuickSearchTabActive(false);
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

  const sectionStatsMap = useMemo(() => {
    const map = new Map<string, { videos: number; exams: number; files: number }>();
    for (const res of courseResources) {
      const rStats = resourceStatsMap.get(res.id);
      if (!rStats) continue;
      const prev = map.get(res.sectionId) || { videos: 0, exams: 0, files: 0 };
      prev.videos += rStats.videos;
      prev.exams += rStats.exams;
      prev.files += rStats.files;
      map.set(res.sectionId, prev);
    }
    return map;
  }, [courseResources, resourceStatsMap]);

  const courseProgressStats = useMemo(() => {
    const allVideos = courseContentItems.filter((i) => i.type === 'video');
    const totalVideos = allVideos.length;
    const watchedVideos = allVideos.filter((v) => optimisticWatchedVideoSet.has(v.id)).length;
    const percent = totalVideos > 0 ? Math.round((watchedVideos / totalVideos) * 100) : 0;
    return { totalVideos, watchedVideos, percent };
  }, [courseContentItems, optimisticWatchedVideoSet]);

  const studentHandle = useMemo(() => {
    const tg = String(currentUser.telegramUsername || '').trim().replace(/^@+/, '');
    if (tg) return `@${tg}`;
    const emailLocal = String(currentUser.email || '').split('@')[0]?.trim();
    if (emailLocal && !/^\d+$/.test(emailLocal)) return `@${emailLocal}`;
    return currentUser.name;
  }, [currentUser.telegramUsername, currentUser.email, currentUser.name]);

  const studentAvatarUrl =
    currentUser.avatarUrl || currentUser.photoUrl || currentUser.telegramPhotoUrl || '';

  const useCustomBgCanvas = Boolean(backgroundTheme && backgroundTheme !== 'natural');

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
      className={`relative isolate min-h-screen flex flex-col transition-colors ${
        isDarkMode
          ? useCustomBgCanvas
            ? 'bg-transparent text-[#F1F5F9]'
            : 'bg-[#070B14] text-[#F1F5F9]'
          : useCustomBgCanvas
          ? 'bg-transparent text-slate-900'
          : 'bg-[#F4F7FC] text-slate-900'
      }`}
    >
      {useCustomBgCanvas && (
        <PortalBackgroundCanvas
          theme={backgroundTheme}
          customHex={customBackgroundHex}
          isDarkMode={isDarkMode}
          isBlackTheme={currentThemeColor === 'black'}
        />
      )}

      {/* ================= 1. UNIFIED ROYAL NAVY WORKSPACE HEADER ================= */}
      <header
        data-bg-surface={bgSurface?.tone}
        className={`sticky top-0 z-30 border-b px-3 sm:px-6 lg:px-8 py-2.5 ${
          bgSurface
            ? ''
            : isDarkMode
            ? 'bg-[#0B1220] border-[#1E3A5F]'
            : 'bg-white border-blue-100'
        }`}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.barBg,
                borderBottomColor: bgSurface.barBorder,
                color: bgSurface.textPrimary,
              }
            : undefined
        }
      >
        <div className="max-w-[1680px] mx-auto flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          {/* Course Title & Progress */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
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
              className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer group shrink"
            >
              <BrandLogo
                customLogoUrl={systemSettings.logoUrl}
                size="sm"
                primaryColor="#1D4ED8"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="text-sm sm:text-base font-bold tracking-tight truncate group-hover:text-[#38BDF8] transition-colors">
                    {formatDisplayLabel(activeCourse?.title) || 'منصة أقسام رعد'}
                  </h1>
                  {isVipActive && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                      <Crown className="w-3 h-3" />
                      <span>VIP</span>
                    </span>
                  )}
                  {isCounterPaused && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#38BDF8] shrink-0">
                      <Pause className="w-3 h-3" />
                      <span>موقوف</span>
                    </span>
                  )}
                </div>
                <p className={`text-[11px] truncate ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                  {courseProgressStats.totalVideos > 0
                    ? `أنجزت ${courseProgressStats.watchedVideos} من ${courseProgressStats.totalVideos} درس`
                    : `${courseSections.length} أقسام تعليمية`}
                </p>
              </div>
            </button>

            {/* Compact Progress Meter (Desktop) */}
            {courseProgressStats.totalVideos > 0 && (
              <div className="hidden md:flex items-center gap-2.5 pr-4 mr-2 border-r border-[#1E3A5F]/60 shrink-0">
                <div
                  className={`w-28 lg:w-36 h-2 rounded-full overflow-hidden ${
                    isDarkMode ? 'bg-[#070B14] border border-[#1E3A5F]' : 'bg-blue-100'
                  }`}
                  aria-label="نسبة إنجاز الدورة"
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(courseProgressStats.percent > 0 ? 4 : 0, courseProgressStats.percent)}%`,
                      background: 'linear-gradient(90deg, #1D4ED8 0%, #38BDF8 100%)',
                    }}
                  />
                </div>
                <span
                  className={`text-xs font-bold tabular-nums whitespace-nowrap ${
                    isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {courseProgressStats.percent}%
                </span>
              </div>
            )}
          </div>

          {/* Right/End Cluster: Student Card + Quick Raad AI + Utility Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Student Identity Card */}
            <div
              className={`hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#F1F5F9]'
                  : 'bg-[#F4F7FC] border-blue-200 text-slate-900'
              }`}
              title={`${currentUser.name} (${studentHandle})`}
            >
              {studentAvatarUrl ? (
                <img
                  src={studentAvatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover shrink-0 border border-[#38BDF8]/30"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {(currentUser.name || 'ط').trim().charAt(0)}
                </div>
              )}
              <div className="min-w-0 leading-tight max-w-[130px] lg:max-w-[165px]">
                <div className="text-[11px] font-bold truncate">{currentUser.name}</div>
                <div
                  dir="ltr"
                  className={`text-[10px] font-medium truncate text-right ${
                    isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {studentHandle}
                </div>
              </div>
            </div>

            {/* Quick Raad AI Header Button */}
            <button
              type="button"
              onClick={() => openRaadAiWidget()}
              aria-label="فتح مساعد رعد AI"
              className={`h-9 sm:h-10 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                isDarkMode
                  ? 'bg-[#1D4ED8] border-[#38BDF8]/60 text-white hover:bg-[#1E40AF]'
                  : 'bg-[#1D4ED8] border-[#1D4ED8] text-white hover:bg-[#1E40AF]'
              }`}
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span>رعد AI</span>
            </button>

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
              type="button"
              onClick={toggleDarkMode}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] text-amber-300 hover:border-[#38BDF8]/60'
                  : 'bg-[#F4F7FC] border-blue-200 text-slate-700 hover:border-[#1D4ED8]/50'
              }`}
              title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
              aria-label={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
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
        </div>

        {/* Mobile Progress Bar */}
        {courseProgressStats.totalVideos > 0 && (
          <div className="md:hidden mt-2 flex items-center gap-2">
            <div
              className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                isDarkMode ? 'bg-[#070B14]' : 'bg-blue-100'
              }`}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(courseProgressStats.percent > 0 ? 4 : 0, courseProgressStats.percent)}%`,
                  background: 'linear-gradient(90deg, #1D4ED8 0%, #38BDF8 100%)',
                }}
              />
            </div>
            <span className={`text-[11px] font-bold tabular-nums shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
              {courseProgressStats.percent}%
            </span>
          </div>
        )}
      </header>

      {/* ================= 2. COMPACT 4-BUTTON WORKSPACE TOOLBAR ================= */}
      <div
        className={`relative z-20 border-b px-3 sm:px-6 lg:px-8 py-2.5 ${
          isDarkMode
            ? 'bg-[#070B14] border-[#1E3A5F]/80'
            : 'bg-[#F4F7FC] border-blue-100'
        }`}
      >
        <div className="max-w-[1680px] mx-auto space-y-2">
          <nav
            aria-label="أدوات الدورة السريعة"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5"
          >
            {/* 1. المميزات */}
            <button
              type="button"
              onClick={() => navigateTo('/features')}
              className={`h-11 sm:h-12 px-3.5 rounded-xl border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/65 hover:bg-[#142544] text-[#F1F5F9]'
                  : 'bg-white border-blue-200 hover:border-[#1D4ED8]/60 hover:bg-blue-50/70 text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Sparkles className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                <span className="text-xs sm:text-[13px] font-bold truncate">{t.featuresBtn}</span>
              </span>
              <ChevronLeft className={`w-3.5 h-3.5 shrink-0 ${isDarkMode ? 'text-[#64748B]' : 'text-slate-400'}`} />
            </button>

            {/* 2. مجلداتي */}
            <button
              type="button"
              onClick={() => navigateTo('/folders')}
              className={`h-11 sm:h-12 px-3.5 rounded-xl border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/65 hover:bg-[#142544] text-[#F1F5F9]'
                  : 'bg-white border-blue-200 hover:border-[#1D4ED8]/60 hover:bg-blue-50/70 text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Folder className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                <span className="text-xs sm:text-[13px] font-bold truncate">{t.foldersBtn}</span>
              </span>
              <ChevronLeft className={`w-3.5 h-3.5 shrink-0 ${isDarkMode ? 'text-[#64748B]' : 'text-slate-400'}`} />
            </button>

            {/* 3. إحصائياتي */}
            <button
              type="button"
              onClick={() => navigateTo('/stats')}
              className={`h-11 sm:h-12 px-3.5 rounded-xl border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/65 hover:bg-[#142544] text-[#F1F5F9]'
                  : 'bg-white border-blue-200 hover:border-[#1D4ED8]/60 hover:bg-blue-50/70 text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <BarChart3 className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                <span className="text-xs sm:text-[13px] font-bold truncate">{t.statsBtn}</span>
              </span>
              <ChevronLeft className={`w-3.5 h-3.5 shrink-0 ${isDarkMode ? 'text-[#64748B]' : 'text-slate-400'}`} />
            </button>

            {/* 4. تاريخ الاختبار */}
            <ExamCountdownCard
              studentId={currentUser.id}
              telegramId={currentUser.telegramId}
              currentUser={currentUser}
              remoteExamDate={currentUser.examCountdownDate}
              remoteExamStartDate={currentUser.examCountdownStartDate}
              isDarkMode={isDarkMode}
              compactWorkspace
            />
          </nav>

          {/* Subtle Inline Subscription Status (clean text metadata, zero clutter) */}
          {(isVipActive || currentUser.isUnlimited || isCounterPaused || (totalDays > 0 && currentUser.subscriptionEndDate) || currentUser.certificateIssued) && (
            <div className={`flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-semibold tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
              <div className="flex items-center gap-2 flex-wrap">
                {isVipActive ? (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <Crown className="w-3.5 h-3.5" />
                    <span>عضوية VIP دائمة</span>
                  </span>
                ) : currentUser.isUnlimited ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <InfinityIcon className="w-3.5 h-3.5" />
                    <span>اشتراك مفتوح دائم</span>
                  </span>
                ) : isCounterPaused ? (
                  <span className="inline-flex items-center gap-1 text-[#38BDF8]">
                    <Pause className="w-3.5 h-3.5" />
                    <span>موقوف مؤقتاً ({daysLeft} يوم)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <span>متبقي {daysLeft} يوم</span>
                    {formattedEndDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>ينتهي في {formattedEndDate}</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              {currentUser.certificateIssued && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      sessionStorage.setItem(CERTIFICATE_ORIGIN_KEY, 'course');
                    } catch {}
                    navigateTo('/certificate');
                  }}
                  className="inline-flex items-center gap-1 text-amber-400 hover:underline font-bold cursor-pointer"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>عرض شهادتي المعتمدة</span>
                </button>
              )}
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
        <main
          data-portal-main="true"
          className="relative z-10 flex-1 px-3 sm:px-6 lg:px-8 py-4 sm:py-5 max-w-[1680px] mx-auto w-full space-y-5"
        >
          {/* ================= 1. COMPACT TOP CONTEXT & RESOURCE BAR ================= */}
          <div
            className={`rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${
              isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span
                className={`text-xs font-bold flex items-center gap-1.5 whitespace-nowrap ${
                  isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>{formatDisplayLabel(selectedSectionObj?.title) || 'الأقسام'}</span>
              </span>

              {currentSectionResources.length > 0 && (
                <>
                  <ChevronLeft className={`w-3.5 h-3.5 shrink-0 ${isDarkMode ? 'text-[#475569]' : 'text-slate-400'}`} />
                  <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
                    {currentSectionResources.slice(0, 6).map((res) => {
                      const isActive = effectiveResourceId === res.id;
                      return (
                        <button
                          key={res.id}
                          type="button"
                          onClick={() => handleSelectResource(res.id)}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                            isActive
                              ? 'bg-[#1D4ED8] border-[#38BDF8] text-white'
                              : isDarkMode
                              ? 'bg-[#070B14] border-[#1E3A5F] text-[#CBD5E1] hover:border-[#38BDF8]/55 hover:text-white'
                              : 'bg-[#F4F7FC] border-blue-100 text-slate-700 hover:border-blue-300'
                          }`}
                        >
                          {formatDisplayLabel(res.title)}
                        </button>
                      );
                    })}
                    {currentSectionResources.length > 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarMode('resources');
                          const el = document.getElementById('course-workspace-explorer');
                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer border ${
                          isDarkMode
                            ? 'bg-[#070B14] border-[#1E3A5F] text-[#38BDF8] hover:border-[#38BDF8]'
                            : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                        }`}
                      >
                        +{currentSectionResources.length - 6} أخرى
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {effectiveIntroLesson.isActive !== false && (
              <button
                type="button"
                onClick={() => {
                  pauseAllVideos();
                  setLeftStageAttachment(null);
                  setIsShowingIntroOnLeft(true);
                  const el = document.getElementById('left-video-player-container');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={`h-8 px-3 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isShowingIntroOnLeft
                    ? 'bg-[#1D4ED8] border-[#38BDF8] text-white'
                    : isDarkMode
                    ? 'bg-[#070B14] border-[#1E3A5F] text-[#E2E8F0] hover:border-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8] hover:bg-blue-100'
                }`}
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>{formatContentTitle(effectiveIntroLesson.title, 'الحصة التعريفية')}</span>
              </button>
            )}
          </div>

          {/* ================= 2. HERO VIDEO STAGE + SIDE PLAYLIST (ABOVE THE FOLD) ================= */}
          <section
            id="left-video-player-container"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch"
          >
            {/* RIGHT IN RTL: MAIN VIDEO PLAYER */}
            <div className="lg:col-span-8 min-w-0 flex flex-col">
              {isShowingIntroOnLeft ? (
                <div
                  className={`rounded-2xl border overflow-hidden flex flex-col h-full ${
                    isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                  }`}
                >
                  <div className={`aspect-video w-full relative ${isDarkMode ? 'bg-[#050810]' : 'bg-slate-100'}`}>
                    {effectiveIntroLesson.videoUrl ? (
                      <SmartVideoPlayer
                        key={`intro-main-${effectiveIntroLesson.videoUrl}`}
                        url={effectiveIntroLesson.videoUrl}
                        backupUrl={effectiveIntroLesson.backupUrl}
                        title={formatContentTitle(effectiveIntroLesson.title, 'الحصة التعريفية')}
                        isDarkMode={isDarkMode}
                        logoUrl={systemSettings.logoUrl}
                        watermarkContent={
                          <div
                            className={`absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-lg border select-none ${
                              isDarkMode
                                ? 'bg-[#070B14]/85 border-[#1E3A5F] text-white'
                                : 'bg-white/95 border-blue-200 text-slate-900'
                            }`}
                          >
                            <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor="#1D4ED8" />
                            <span className="text-[11px] font-bold">أقسام رعد</span>
                          </div>
                        }
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-[#94A3B8] space-y-2">
                        <Video className="w-10 h-10 opacity-45" />
                        <p className="text-sm font-bold">لم يتم رفع فيديو الحصة التعريفية بعد</p>
                      </div>
                    )}
                  </div>

                  {/* Unified Control Bar for Intro Video */}
                  <div
                    className={`px-4 py-3 border-t flex flex-wrap items-center justify-between gap-3 ${
                      isDarkMode ? 'border-[#1E3A5F] bg-[#0B1220]' : 'border-blue-100 bg-[#F4F7FC]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`text-[11px] font-semibold ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                        الحصة التعريفية
                      </div>
                      <h2 className={`text-sm sm:text-base font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {formatContentTitle(effectiveIntroLesson.title, 'شرح وتوجيهات المنصة')}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        pauseAllVideos();
                        setIsShowingIntroOnLeft(false);
                      }}
                      className={`h-9 px-3.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isDarkMode
                          ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#E2E8F0] hover:border-[#38BDF8]'
                          : 'bg-white border-blue-200 text-slate-800 hover:border-[#1D4ED8]'
                      }`}
                    >
                      <span>العودة للدروس</span>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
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
                      className={`rounded-2xl border p-4 sm:p-5 space-y-4 h-full ${
                        isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E3A5F]/60">
                        <div className="min-w-0 flex-1">
                          <span className={`text-[11px] font-bold block ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                            اختبار مرتبط بالفيديو
                          </span>
                          <h2 className={`text-base sm:text-lg font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            {formatContentTitle(exItem.title, 'اختبار تدريبي')}
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLeftStageAttachment(null)}
                          className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            isDarkMode
                              ? 'bg-[#070B14] border-[#1E3A5F] text-[#E2E8F0] hover:border-[#38BDF8]'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <span>العودة للفيديو</span>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className={`text-xs font-semibold tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1 ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                        <span>{exItem.questions?.length || 0} سؤال</span>
                        <span aria-hidden="true">·</span>
                        <span>{exItem.durationMinutes || 15} دقيقة</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-400">الهدف {exItem.targetPercentage || 90}%</span>
                      </div>

                      <ExamSystemSwitcher
                        selectedSystem={leftExamSystem}
                        onSelectSystem={handleSelectExamSystem}
                        systemThemes={examSystemThemes}
                        onSelectSystemTheme={handleSelectExamThemeForSystem}
                        isDarkMode={isDarkMode}
                        compact
                        showPreview
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setLeftExamResultMode('immediate')}
                          className={`px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                            leftExamResultMode === 'immediate'
                              ? isDarkMode
                                ? 'bg-[#1D4ED8]/20 border-[#38BDF8] text-[#38BDF8]'
                                : 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8]'
                              : isDarkMode
                              ? 'bg-[#070B14] border-[#1E3A5F] text-[#CBD5E1]'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          {t.examResultImmediateTitle}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLeftExamResultMode('my_results')}
                          className={`px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                            leftExamResultMode === 'my_results'
                              ? isDarkMode
                                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-600 text-emerald-700'
                              : isDarkMode
                              ? 'bg-[#070B14] border-[#1E3A5F] text-[#CBD5E1]'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          {t.examResultMyResultsTitle}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={isStartingExam}
                          onClick={() =>
                            confirmStartExamDirect(exItem, true, leftExamSystem, activeSysMode === 'dark', leftExamResultMode)
                          }
                          className="h-11 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <Clock className="w-4 h-4" />
                          <span>{isStartingExam ? 'جاري الدخول...' : `${t.startTimedExamPrefix} (${activeSysLabel})`}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isStartingExam}
                          onClick={() =>
                            confirmStartExamDirect(exItem, false, leftExamSystem, activeSysMode === 'dark', leftExamResultMode)
                          }
                          className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{isStartingExam ? 'جاري الدخول...' : `${t.startUntimedExamPrefix} (${activeSysLabel})`}</span>
                        </button>
                      </div>
                    </div>
                  );
                })() : (() => {
                  const flItem = leftStageAttachment.item;
                  const fileLink = flItem.url || flItem.fileData;
                  return (
                    <div
                      className={`rounded-2xl border p-4 sm:p-5 space-y-4 h-full ${
                        isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E3A5F]/60">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold text-emerald-400 block">
                            ملف مرفق بالفيديو
                          </span>
                          <h2 className={`text-base sm:text-lg font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            {formatContentTitle(flItem.title, 'ملف الشرح والملخص')}
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLeftStageAttachment(null)}
                          className={`h-9 px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            isDarkMode
                              ? 'bg-[#070B14] border-[#1E3A5F] text-[#E2E8F0] hover:border-[#38BDF8]'
                              : 'bg-slate-50 border-slate-200 text-slate-800'
                          }`}
                        >
                          <span>العودة للفيديو</span>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                        {flItem.description || 'يمكنك فتح الملف والكتابة عليه مباشرة داخل المنصة أو تحميله.'}
                      </p>

                      {fileLink && (
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setViewingFile(flItem)}
                            className="h-11 flex-1 min-w-[200px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <BookOpen className="w-4 h-4" />
                            <span>الدخول للملف والكتابة داخله</span>
                          </button>
                          <a
                            href={fileLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`h-11 px-4 rounded-xl border font-bold text-xs flex items-center gap-1.5 ${
                              isDarkMode
                                ? 'bg-[#070B14] border-[#1E3A5F] text-[#E2E8F0] hover:border-[#38BDF8]'
                                : 'bg-slate-50 border-slate-200 text-slate-800'
                            }`}
                          >
                            <ExternalLink className="w-4 h-4" />
                            <span>فتح خارجياً</span>
                          </a>
                          <a
                            href={fileLink}
                            download={flItem.fileName || 'document.pdf'}
                            className={`h-11 px-4 rounded-xl border font-bold text-xs flex items-center gap-1.5 ${
                              isDarkMode
                                ? 'bg-[#070B14] border-[#1E3A5F] text-[#38BDF8] hover:border-[#38BDF8]'
                                : 'bg-slate-50 border-slate-200 text-[#1D4ED8]'
                            }`}
                          >
                            <Download className="w-4 h-4" />
                            <span>تحميل</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (() => {
                if (!activeVideoItem) {
                  return (
                    <div
                      className={`h-72 sm:h-96 lg:h-full min-h-[320px] rounded-2xl border flex flex-col items-center justify-center p-8 text-center space-y-2.5 ${
                        isDarkMode
                          ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#94A3B8]'
                          : 'bg-white border-blue-200 text-slate-500'
                      }`}
                    >
                      <Video className="w-11 h-11 opacity-45 text-[#38BDF8]" />
                      <h3 className={`font-bold text-base ${isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-900'}`}>
                        {t.pickVideoTitle}
                      </h3>
                      <p className="text-xs sm:text-sm max-w-sm leading-relaxed">{t.pickVideoDesc}</p>
                    </div>
                  );
                }

                const isWatched = optimisticWatchedVideoSet.has(activeVideoItem.id);
                const cleanVideoTitle = formatContentTitle(activeVideoItem.title, 'درس مسجل');
                const isYouTubeVideo = /(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i.test(
                  resolveVideoUrl(activeVideoItem.url || '')
                );

                return (
                  <div
                    className={`rounded-2xl border overflow-hidden flex flex-col ${
                      isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                    }`}
                  >
                    {/* Prominent Embedded Video Player */}
                    <div className={`aspect-video w-full relative ${isDarkMode ? 'bg-[#050810]' : 'bg-slate-100'}`}>
                      <SmartVideoPlayer
                        key={`lesson-${activeVideoItem.id}-${activeVideoItem.url || ''}`}
                        url={activeVideoItem.url || ''}
                        backupUrl={activeVideoItem.backupUrl}
                        title={cleanVideoTitle}
                        isDarkMode={isDarkMode}
                        logoUrl={systemSettings.logoUrl}
                        pipTrigger={lessonPipTrigger}
                        pipActionRef={lessonPipActionRef}
                        onEnded={() => handleVideoEnded(activeVideoItem.id)}
                        watermarkContent={
                          <div
                            className={`absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2 px-2.5 py-1 rounded-lg border select-none ${
                              isDarkMode
                                ? 'bg-[#070B14]/85 border-[#1E3A5F] text-white'
                                : 'bg-white/95 border-blue-200 text-slate-900'
                            }`}
                          >
                            <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor="#1D4ED8" />
                            <span className="text-[11px] font-bold">أقسام رعد</span>
                          </div>
                        }
                      />
                    </div>

                    {/* UNIFIED CONTROL BAR DIRECTLY BELOW PLAYER (Breadcrumb + Title + PiP + Watch Toggle) */}
                    <div
                      className={`px-4 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isDarkMode ? 'border-[#1E3A5F] bg-[#0B1220]' : 'border-blue-100 bg-[#F4F7FC]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div
                          className={`text-[11px] font-semibold flex items-center gap-1.5 flex-wrap ${
                            isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'
                          }`}
                        >
                          <span>{formatDisplayLabel(selectedSectionObj?.title)}</span>
                          <span aria-hidden="true">·</span>
                          <span className={isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}>
                            {formatDisplayLabel(selectedResourceObj?.title) || 'عام'}
                          </span>
                          <span aria-hidden="true">·</span>
                          {isWatched ? (
                            <span className="text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>تمت المشاهدة</span>
                            </span>
                          ) : (
                            <span>غير مؤكد</span>
                          )}
                        </div>
                        <h2
                          className={`text-sm sm:text-base font-bold leading-snug truncate ${
                            isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-950'
                          }`}
                        >
                          {cleanVideoTitle}
                        </h2>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {!isYouTubeVideo && (
                          <button
                            type="button"
                            onClick={() => {
                              if (lessonPipActionRef.current) {
                                lessonPipActionRef.current();
                              } else {
                                setLessonPipTrigger((prev) => prev + 1);
                              }
                            }}
                            className={`h-9 px-3 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
                              isDarkMode
                                ? 'bg-[#0F1B33] hover:bg-[#142544] text-[#E2E8F0] border-[#1E3A5F] hover:border-[#38BDF8]/60'
                                : 'bg-white hover:bg-blue-50 text-slate-800 border-blue-200'
                            }`}
                            title="تشغيل الفيديو في نافذة عائمة (PiP)"
                          >
                            <PictureInPicture2 className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                            <span>نافذة عائمة (PiP)</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleToggleWatchVideo(activeVideoItem.id)}
                          data-preserve-colors="true"
                          className={`h-9 px-3.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            isWatched
                              ? 'bg-emerald-600 hover:bg-rose-600 text-white group'
                              : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                          }`}
                          title={isWatched ? 'انقر لإلغاء تأكيد المشاهدة' : 'انقر لتأكيد مشاهدة الفيديو'}
                        >
                          {isWatched ? (
                            <>
                              <CheckCircle className="w-4 h-4 group-hover:hidden" />
                              <span className="group-hover:hidden">تم تأكيد المشاهدة</span>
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

                    {/* Description + Lesson Study Timer */}
                    <div className={`px-4 py-3 border-t space-y-2.5 ${isDarkMode ? 'border-[#1E3A5F]/60' : 'border-blue-100'}`}>
                      {activeVideoItem.description && (
                        <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                          {activeVideoItem.description}
                        </p>
                      )}
                      <LessonStudyTimer
                        videoId={activeVideoItem.id}
                        isDarkMode={isDarkMode}
                        primaryColor="#1D4ED8"
                        accentColor="#38BDF8"
                      />
                    </div>

                    {/* Linked Attachments (below_video mode) */}
                    {resolvedPlacement === 'below_video' && (linkedExams.length > 0 || linkedFiles.length > 0) && (
                      <div
                        className={`px-4 py-3.5 border-t space-y-2.5 ${
                          isDarkMode ? 'border-[#1E3A5F]/70 bg-[#070B14]/45' : 'border-blue-100 bg-[#F4F7FC]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold">
                          <span className={isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-900'}>
                            ملحقات الدرس المرتبطة
                          </span>
                          <span className={`tabular-nums text-[11px] font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                            {linkedExams.length} اختبار · {linkedFiles.length} ملف
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {linkedExams.map((linkedEx) => (
                            <div
                              key={linkedEx.id}
                              className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                                isDarkMode
                                  ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/55'
                                  : 'bg-white border-blue-200 hover:border-[#1D4ED8]/50'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-[#1D4ED8]/15 text-[#38BDF8] flex items-center justify-center shrink-0">
                                  <Award className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className={`text-xs font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                                    {formatContentTitle(linkedEx.title, 'اختبار تدريبي')}
                                  </div>
                                  <div className={`text-[11px] tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                                    {linkedEx.questions?.length || 0} سؤال · {linkedEx.durationMinutes || 15} د
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleOpenExamPrompt(linkedEx)}
                                className="h-8 px-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
                              >
                                ابدأ
                              </button>
                            </div>
                          ))}

                          {linkedFiles.map((linkedFl) => {
                            const fileLink = linkedFl.url || linkedFl.fileData;
                            return (
                              <div
                                key={linkedFl.id}
                                className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                                  isDarkMode
                                    ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/55'
                                    : 'bg-white border-blue-200 hover:border-[#1D4ED8]/50'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
                                    <FileText className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className={`text-xs font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                                      {formatContentTitle(linkedFl.title, 'ملف الشرح والملخص')}
                                    </div>
                                    <div className={`text-[11px] tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                                      {linkedFl.fileSize || 'مستند PDF'}
                                    </div>
                                  </div>
                                </div>
                                {fileLink && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      pauseAllVideos();
                                      setFileForOpenChoice(linkedFl);
                                    }}
                                    className={`h-8 px-3 rounded-lg border text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap ${
                                      isDarkMode
                                        ? 'bg-[#070B14] border-[#38BDF8]/40 text-[#38BDF8] hover:bg-[#1D4ED8] hover:text-white'
                                        : 'bg-blue-50 border-blue-200 text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white'
                                    }`}
                                  >
                                    فتح
                                  </button>
                                )}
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

            {/* LEFT IN RTL: PROMINENT VIDEO PLAYLIST WITH QUICK SEARCH */}
            <aside
              aria-label="قائمة فيديوهات الدرس"
              className={`lg:col-span-4 rounded-2xl border overflow-hidden flex flex-col min-w-0 ${
                isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
              }`}
            >
              {/* Playlist Header */}
              <div
                className={`px-3.5 py-3 border-b space-y-2.5 ${
                  isDarkMode ? 'border-[#1E3A5F] bg-[#0B1220]' : 'border-blue-100 bg-[#F4F7FC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayCircle className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                    <h3 className={`text-sm font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      قائمة الفيديوهات
                    </h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold tabular-nums shrink-0 ${
                      isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'
                    }`}
                  >
                    {watchedResourceVideosCount} / {resourceVideos.length} مشاهَد
                  </span>
                </div>

                {/* Quick Search Inside Playlist */}
                <div
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${
                    isDarkMode
                      ? 'bg-[#070B14] border-[#1E3A5F] focus-within:border-[#38BDF8] text-[#F1F5F9]'
                      : 'bg-white border-blue-200 focus-within:border-[#1D4ED8] text-slate-900'
                  }`}
                >
                  <Search className={`w-3.5 h-3.5 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                  <input
                    type="text"
                    value={videoPlaylistQuery}
                    onChange={(e) => setVideoPlaylistQuery(e.target.value)}
                    placeholder="بحث سريع في دروس القائمة..."
                    className="w-full bg-transparent outline-none text-xs font-medium placeholder:text-[#64748B]"
                  />
                  {videoPlaylistQuery && (
                    <button
                      type="button"
                      onClick={() => setVideoPlaylistQuery('')}
                      className={`cursor-pointer ${isDarkMode ? 'text-[#94A3B8] hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                      aria-label="مسح البحث"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Video Cards List */}
              <div className="raad-sections-scroll p-2.5 flex-1 max-h-[380px] lg:max-h-[540px] overflow-y-auto overscroll-contain space-y-2">
                {(() => {
                  const pq = videoPlaylistQuery.trim().toLowerCase();
                  const visibleVideos = pq
                    ? resourceVideos.filter((v) =>
                        formatContentTitle(v.title, '').toLowerCase().includes(pq) ||
                        (v.title || '').toLowerCase().includes(pq)
                      )
                    : resourceVideos;

                  if (resourceVideos.length === 0) {
                    return (
                      <div className={`py-10 text-center text-xs font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                        {t.noVideosMsg}
                      </div>
                    );
                  }

                  if (visibleVideos.length === 0) {
                    return (
                      <div className={`py-10 text-center text-xs font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                        لا يوجد درس مطابق لعبارة البحث
                      </div>
                    );
                  }

                  return visibleVideos.map((v, vIdx) => {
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
                          onSelect={handleSelectVideo}
                        />

                        {showInsideButtonTree && (
                          <div className="mr-3 space-y-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setIsVideoAttachmentsExpanded((prev) => !prev)}
                              className={`w-full px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between cursor-pointer ${
                                isDarkMode
                                  ? 'bg-[#070B14] border-[#1E3A5F] text-[#CBD5E1]'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <span>
                                {isVideoAttachmentsExpanded ? 'طي الملحقات' : 'عرض الملحقات'} ({linkedExams.length + linkedFiles.length})
                              </span>
                              {isVideoAttachmentsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                            {isVideoAttachmentsExpanded && (
                              <div className="space-y-1.5">
                                {linkedExams.map((linkedEx) => (
                                  <button
                                    key={linkedEx.id}
                                    type="button"
                                    onClick={() => {
                                      pauseAllVideos();
                                      setIsShowingIntroOnLeft(false);
                                      const latest = contentItems.find((i) => i.id === linkedEx.id) || linkedEx;
                                      if (Array.isArray(latest.questions) && latest.questions.length > 0) {
                                        void prewarmExamImagePacks(latest.questions);
                                      }
                                      setLeftStageAttachment({ kind: 'exam', item: latest });
                                    }}
                                    className={`w-full px-3 py-2 rounded-lg border text-right flex items-center justify-between gap-2 text-xs font-bold cursor-pointer ${
                                      isDarkMode
                                        ? 'bg-[#070B14] border-[#1E3A5F] hover:border-[#38BDF8] text-[#F1F5F9]'
                                        : 'bg-white border-blue-200 hover:border-[#1D4ED8] text-slate-900'
                                    }`}
                                  >
                                    <span className="truncate flex items-center gap-2">
                                      <Award className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                                      <span className="truncate">{formatContentTitle(linkedEx.title, 'اختبار تدريبي')}</span>
                                    </span>
                                    <ChevronLeft className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                                  </button>
                                ))}
                                {linkedFiles.map((linkedFl) => (
                                  <button
                                    key={linkedFl.id}
                                    type="button"
                                    onClick={() => {
                                      pauseAllVideos();
                                      setIsShowingIntroOnLeft(false);
                                      setLeftStageAttachment({ kind: 'file', item: linkedFl });
                                    }}
                                    className={`w-full px-3 py-2 rounded-lg border text-right flex items-center justify-between gap-2 text-xs font-bold cursor-pointer ${
                                      isDarkMode
                                        ? 'bg-[#070B14] border-[#1E3A5F] hover:border-[#38BDF8] text-[#F1F5F9]'
                                        : 'bg-white border-blue-200 hover:border-[#1D4ED8] text-slate-900'
                                    }`}
                                  >
                                    <span className="truncate flex items-center gap-2">
                                      <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      <span className="truncate">{formatContentTitle(linkedFl.title, 'ملف الشرح')}</span>
                                    </span>
                                    <ChevronLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </aside>
          </section>

          {/* ================= 3. CLEAN 2-COLUMN WORKSPACE: SECTIONS/RESOURCES + EXAMS/FILES/SEARCH ================= */}
          <div
            id="course-workspace-explorer"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start"
          >
            {/* SIDEBAR (RIGHT IN RTL): SECTIONS & RESOURCES */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-3">
              <div
                className={`rounded-2xl border overflow-hidden ${
                  isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                }`}
              >
                <div
                  className={`p-2 border-b ${
                    isDarkMode ? 'border-[#1E3A5F] bg-[#0B1220]' : 'border-blue-100 bg-[#F4F7FC]'
                  }`}
                >
                  <div
                    role="tablist"
                    aria-label="تصفح الأقسام والمصادر"
                    className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                      isDarkMode ? 'bg-[#070B14]' : 'bg-white border border-blue-100'
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sidebarMode === 'sections'}
                      onClick={() => setSidebarMode('sections')}
                      className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        sidebarMode === 'sections'
                          ? 'bg-[#1D4ED8] text-white'
                          : isDarkMode
                          ? 'text-[#94A3B8] hover:text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span>الأقسام</span>
                      <span className="tabular-nums opacity-85">({courseSections.length})</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={sidebarMode === 'resources'}
                      onClick={() => setSidebarMode('resources')}
                      className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        sidebarMode === 'resources'
                          ? 'bg-[#1D4ED8] text-white'
                          : isDarkMode
                          ? 'text-[#94A3B8] hover:text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      <span>المصادر</span>
                      <span className="tabular-nums opacity-85">({currentSectionResources.length})</span>
                    </button>
                  </div>
                </div>

                {selectedSectionObj && (
                  <div
                    className={`px-3.5 py-2 border-b text-[11px] font-semibold flex items-center justify-between gap-2 ${
                      isDarkMode
                        ? 'border-[#1E3A5F]/70 text-[#94A3B8] bg-[#0B1220]/60'
                        : 'border-blue-100 text-slate-600 bg-blue-50/40'
                    }`}
                  >
                    <span className="truncate">
                      {sidebarMode === 'sections'
                        ? `القسم النشط: ${formatDisplayLabel(selectedSectionObj.title)}`
                        : formatDisplayLabel(selectedSectionObj.title)}
                    </span>
                    {sidebarMode === 'resources' && (
                      <button
                        type="button"
                        onClick={() => setSidebarMode('sections')}
                        className={`text-[11px] font-bold shrink-0 cursor-pointer hover:underline ${
                          isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                        }`}
                      >
                        تغيير
                      </button>
                    )}
                  </div>
                )}

                <div className="raad-sections-scroll p-2.5 max-h-[360px] overflow-y-auto overscroll-contain space-y-1">
                  {sidebarMode === 'sections' ? (
                    courseSections.map((sec, sIdx) => {
                      const stats = sectionStatsMap.get(sec.id);
                      return (
                        <MemoSectionButton
                          key={sec.id}
                          sec={sec}
                          idx={sIdx}
                          isSecActive={effectiveSectionId === sec.id}
                          isDarkMode={isDarkMode}
                          bgSurface={bgSurface}
                          videoCount={stats?.videos || 0}
                          examCount={stats?.exams || 0}
                          fileCount={stats?.files || 0}
                          onSelect={handleSelectSection}
                        />
                      );
                    })
                  ) : currentSectionResources.length === 0 ? (
                    <div className={`py-8 text-center text-xs font-semibold ${isDarkMode ? 'text-[#64748B]' : 'text-slate-500'}`}>
                      لا توجد مصادر في هذا القسم بعد
                    </div>
                  ) : (
                    currentSectionResources.map((res, rIdx) => {
                      const stats = resourceStatsMap.get(res.id);
                      return (
                        <MemoResourceRow
                          key={res.id}
                          res={res}
                          idx={rIdx}
                          isSelected={effectiveResourceId === res.id}
                          isDarkMode={isDarkMode}
                          bgSurface={bgSurface}
                          videoCount={stats?.videos || 0}
                          examCount={stats?.exams || 0}
                          fileCount={stats?.files || 0}
                          onSelect={handleSelectResource}
                        />
                      );
                    })
                  )}
                </div>
              </div>
            </aside>

            {/* MAIN CONTENT TABS (LEFT IN RTL): EXAMS (WITH EXAM SYSTEM SWITCHER) | FILES | QUICK SEARCH */}
            {effectiveResourceId && (() => {
              const lowerPanelTab: 'exams' | 'files' | 'search' = isQuickSearchTabActive
                ? 'search'
                : activeTab === 'files'
                ? 'files'
                : 'exams';

              return (
                <section
                  className={`lg:col-span-8 xl:col-span-9 rounded-2xl border overflow-hidden min-w-0 ${
                    isDarkMode ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                  }`}
                >
                  {/* Clean Tab Bar */}
                  <div
                    role="tablist"
                    aria-label="الاختبارات والملفات والبحث السريع"
                    className={`px-3 pt-2.5 border-b flex items-center justify-between gap-2 overflow-x-auto ${
                      isDarkMode ? 'border-[#1E3A5F] bg-[#0B1220]' : 'border-blue-100 bg-[#F4F7FC]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={lowerPanelTab === 'exams'}
                        onClick={() => {
                          setIsQuickSearchTabActive(false);
                          pauseAllVideos();
                          setActiveTab('exams');
                        }}
                        className={`px-3.5 py-2.5 text-xs sm:text-[13px] font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          lowerPanelTab === 'exams'
                            ? isDarkMode
                              ? 'border-[#38BDF8] text-[#38BDF8]'
                              : 'border-[#1D4ED8] text-[#1D4ED8]'
                            : isDarkMode
                            ? 'border-transparent text-[#94A3B8] hover:text-white'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Award className="w-4 h-4 shrink-0" />
                        <span>الاختبارات ونظام العرض</span>
                        <span className="tabular-nums opacity-75">({resourceExams.length})</span>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={lowerPanelTab === 'files'}
                        onClick={() => {
                          setIsQuickSearchTabActive(false);
                          pauseAllVideos();
                          setActiveTab('files');
                        }}
                        className={`px-3.5 py-2.5 text-xs sm:text-[13px] font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          lowerPanelTab === 'files'
                            ? isDarkMode
                              ? 'border-[#38BDF8] text-[#38BDF8]'
                              : 'border-[#1D4ED8] text-[#1D4ED8]'
                            : isDarkMode
                            ? 'border-transparent text-[#94A3B8] hover:text-white'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <FileText className="w-4 h-4 shrink-0" />
                        <span>الملفات والملخصات</span>
                        <span className="tabular-nums opacity-75">({resourceFiles.length})</span>
                      </button>

                      <button
                        type="button"
                        role="tab"
                        aria-selected={lowerPanelTab === 'search'}
                        onClick={() => setIsQuickSearchTabActive(true)}
                        className={`px-3.5 py-2.5 text-xs sm:text-[13px] font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          lowerPanelTab === 'search'
                            ? isDarkMode
                              ? 'border-[#38BDF8] text-[#38BDF8]'
                              : 'border-[#1D4ED8] text-[#1D4ED8]'
                            : isDarkMode
                            ? 'border-transparent text-[#94A3B8] hover:text-white'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Search className="w-4 h-4 shrink-0" />
                        <span>بحث سريع</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Lower Tab Body */}
                  <div className="p-3.5 sm:p-5 space-y-4">
                    {lowerPanelTab === 'search' ? (
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <div
                            className={`flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border ${
                              isDarkMode
                                ? 'bg-[#070B14] border-[#1E3A5F] focus-within:border-[#38BDF8] text-[#F1F5F9]'
                                : 'bg-[#F4F7FC] border-blue-200 focus-within:border-[#1D4ED8] text-slate-900'
                            }`}
                          >
                            <Search className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                            <input
                              type="text"
                              value={curriculumSearchQuery}
                              onChange={(e) => setCurriculumSearchQuery(e.target.value)}
                              placeholder="ابحث داخل فيديوهات واختبارات وملفات هذا المصدر..."
                              className="w-full bg-transparent outline-none text-xs sm:text-sm font-medium placeholder:text-[#64748B]"
                            />
                            {curriculumSearchQuery && (
                              <button
                                type="button"
                                onClick={() => setCurriculumSearchQuery('')}
                                className="text-[#94A3B8] hover:text-white cursor-pointer"
                                aria-label="مسح البحث"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => navigateTo('/features')}
                            className={`h-10 px-3.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                              isDarkMode
                                ? 'bg-[#070B14] border-[#1E3A5F] text-[#38BDF8] hover:border-[#38BDF8]'
                                : 'bg-white border-blue-200 text-[#1D4ED8] hover:border-[#1D4ED8]'
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span>البحث الشامل بالصور</span>
                          </button>
                        </div>

                        {(() => {
                          const q = curriculumSearchQuery.trim().toLowerCase();
                          const matchedVideos = q
                            ? resourceVideos.filter((v) =>
                                formatContentTitle(v.title, '').toLowerCase().includes(q) ||
                                (v.title || '').toLowerCase().includes(q)
                              )
                            : resourceVideos.slice(0, 4);
                          const matchedExams = q
                            ? resourceExams.filter((ex) =>
                                formatContentTitle(ex.title, '').toLowerCase().includes(q) ||
                                (ex.title || '').toLowerCase().includes(q)
                              )
                            : resourceExams.slice(0, 4);
                          const matchedFiles = q
                            ? resourceFiles.filter((fl) =>
                                formatContentTitle(fl.title, '').toLowerCase().includes(q) ||
                                (fl.title || '').toLowerCase().includes(q)
                              )
                            : resourceFiles.slice(0, 4);

                          if (matchedVideos.length === 0 && matchedExams.length === 0 && matchedFiles.length === 0) {
                            return (
                              <div className={`py-8 text-center text-xs font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                                لا توجد نتائج مطابقة داخل هذا المصدر
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-3">
                              {matchedVideos.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className={`text-[11px] font-bold px-1 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                                    الفيديوهات ({matchedVideos.length})
                                  </div>
                                  {matchedVideos.map((v, vIdx) => (
                                    <MemoVideoRow
                                      key={v.id}
                                      video={v}
                                      idx={vIdx}
                                      isWatched={optimisticWatchedVideoSet.has(v.id)}
                                      isCurrent={activeVideo?.id === v.id}
                                      isDarkMode={isDarkMode}
                                      bgSurface={bgSurface}
                                      onSelect={(selectedVid) => {
                                        handleSelectVideo(selectedVid);
                                        const el = document.getElementById('left-video-player-container');
                                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                      }}
                                    />
                                  ))}
                                </div>
                              )}
                              {matchedExams.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className={`text-[11px] font-bold px-1 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                                    الاختبارات ({matchedExams.length})
                                  </div>
                                  {matchedExams.map((ex, exIdx) => (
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
                                  ))}
                                </div>
                              )}
                              {matchedFiles.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className={`text-[11px] font-bold px-1 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                                    الملفات ({matchedFiles.length})
                                  </div>
                                  {matchedFiles.map((file, fIdx) => (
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
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    ) : lowerPanelTab === 'exams' ? (
                      <div className="space-y-5">
                        {/* Upgraded Segmented Exam System Switcher with Instant Live Preview */}
                        <ExamSystemSwitcher
                          selectedSystem={selectedExamSystem}
                          onSelectSystem={handleSelectExamSystem}
                          systemThemes={examSystemThemes}
                          onSelectSystemTheme={handleSelectExamThemeForSystem}
                          isDarkMode={isDarkMode}
                          showPreview
                          heading="مُحدِّد نظام الاختبار"
                        />

                        {/* Resource Exams List */}
                        <div className={`pt-4 border-t space-y-2.5 ${isDarkMode ? 'border-[#1E3A5F]' : 'border-blue-100'}`}>
                          <div className="flex items-center justify-between gap-2">
                            <h4 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              اختبارات المصدر الحالي
                            </h4>
                            <span className={`text-[11px] font-semibold tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                              {resourceExams.length} اختبار
                            </span>
                          </div>

                          {resourceExams.length === 0 ? (
                            <div className={`py-8 text-center text-xs font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                              {t.noExamsMsg}
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {resourceExams.map((ex, exIdx) => (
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
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : resourceFiles.length === 0 ? (
                      <div className={`py-8 text-center text-xs font-semibold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                        {t.noFilesMsg}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {resourceFiles.map((file, fIdx) => (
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
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}
          </div>
        </main>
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

      {/* Floating Circular Robot Button (Bottom-Left) + Expandable Mini Panel: رعد AI */}
      <RaadAiFloatingWidget
        isDarkMode={isDarkMode}
        currentUser={currentUser}
        sections={accessiblePlatformSections}
        resources={accessiblePlatformResources}
        contentItems={accessiblePlatformContentItems}
        onSelectExam={(exam) => {
          pauseAllVideos();
          handleOpenExamPrompt(exam);
        }}
        hideTrigger={Boolean(
          showFoldersModal ||
            showIntroModal ||
            showCertificateModal ||
            viewingFile ||
            fileForOpenChoice ||
            activeExam ||
            examToStart
        )}
      />
    </div>
  );
};
