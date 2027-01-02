import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import {
  BookOpen,
  Lock,
  CheckCircle2,
  Sparkles,
  CreditCard,
  MessageCircle,
  Sun,
  Moon,
  ChevronLeft,
  ZoomIn,
  X,
  Check,
  Award,
  Send,
  Phone,
  AlertTriangle,
  Crown,
  Pause,
  Palette,
  Edit3,
  Camera,
  SlidersHorizontal,
  ChevronDown,
  ArrowRight,
  Tv,
  Play,
} from 'lucide-react';
import { StudentUser, CourseItem, SystemSettings, CourseThemeColor } from '../types';
import { BrandLogo } from './BrandLogo';
import { CertificateModal } from './CertificateModal';
import { NotificationsBellButton } from './NotificationsBellButton';
import { PlatformFooter } from './PlatformFooter';
import { StudentAvatar } from './StudentAvatar';
import { StudentProfileDropdown } from './StudentProfileDropdown';
import {
  COURSE_COLOR_OPTIONS,
  getEffectiveCourseTheme,
  getEnterPlatformButtonClass,
  getEnterPlatformButtonStyle,
  getThemeContrastTextColor,
  loadSavedCustomThemeHex,
  saveCustomThemeHex,
} from '../utils/courseThemes';
import {
  BorderRadiusStyle,
  loadSavedBorderRadiusStyle,
  saveAndApplyBorderRadiusStyle,
} from '../utils/borderRadiusTheme';
import { DIALECT_OPTIONS, useDialect } from '../utils/dialect';
import {
  PortalBackgroundTheme,
  PORTAL_BACKGROUND_OPTIONS,
  BackgroundSurfacePalette,
  getBackgroundOption,
  getBackgroundSurfacePalette,
  loadSavedBackgroundTheme,
  loadSavedCustomBackgroundHex,
  saveBackgroundTheme,
  saveCustomBackgroundHex,
} from '../utils/backgroundTheme';
import { PortalBackgroundCanvas } from './PortalBackgroundCanvas';
import { CatalogWaitingCard } from './CatalogWaitingCard';
import {
  CoursesListView,
  getCoursesRoutePath,
  navigateBack,
  navigateTo,
  useAppRoute,
} from '../utils/appRouter';
import {
  cacheCourseCoverAssets,
  getFallbackCourseCoverCandidates,
  getImageProxyUrl,
  readCourseCoverBlobFromCacheStorage,
  subscribeCourseCoversUpdated,
} from '../utils/courseCoversCache';
import {
  PINNED_DEFAULT_COURSE_COVER_URL,
  PINNED_DEFAULT_COURSE_COVER_VERSION,
} from '../firebase';

interface CoursesPortalProps {
  currentUser: StudentUser;
  courses: CourseItem[];
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onSelectCourse: (course: CourseItem) => void;
  onLogout: () => void;
  onEditDisplayName?: () => void;
  onEditAvatar?: () => void;
  onSecretTriggerAdmin: () => void;
  onActivateCourse: (courseId: string) => Promise<void>;
  currentThemeColor?: CourseThemeColor;
  onSelectThemeColor?: (color: CourseThemeColor) => void;
  customThemeHex?: string;
  onSelectCustomThemeHex?: (hex: string) => void;
  borderRadiusStyle?: BorderRadiusStyle;
  onSelectBorderRadiusStyle?: (style: BorderRadiusStyle) => void;
  backgroundTheme?: PortalBackgroundTheme;
  onSelectBackgroundTheme?: (theme: PortalBackgroundTheme) => void;
  customBackgroundHex?: string;
  onSelectCustomBackgroundHex?: (hex: string) => void;
  onMarkNotificationsRead?: (allReadIds: string[]) => void;
  isWaitingForCatalogDueToQuota?: boolean;
  isRetryingCatalog?: boolean;
  onRetryCatalogSync?: () => void;
}

const CourseCoverImage: React.FC<{
  courseId?: string;
  imageUrl?: string;
  imageVersion?: number;
  priority?: boolean;
  title: string;
  variant: 'enrolled' | 'available';
}> = ({ courseId, imageUrl, imageVersion, priority = false, title, variant }) => {
  const effectiveImageUrl =
    courseId === 'course_default_1' && !(imageUrl || '').trim()
      ? PINNED_DEFAULT_COURSE_COVER_URL
      : imageUrl;
  const effectiveImageVersion =
    courseId === 'course_default_1'
      ? Math.max(Number(imageVersion) || 0, PINNED_DEFAULT_COURSE_COVER_VERSION)
      : imageVersion;
  const [cacheBlobUrl, setCacheBlobUrl] = useState<string | null>(null);
  const [coverVersion, setCoverVersion] = useState(0);
  const sourceKey = `${courseId || ''}|${effectiveImageUrl || ''}|${effectiveImageVersion ?? ''}|${coverVersion}`;
  const [errState, setErrState] = useState<{ key: string; idx: number }>({
    key: sourceKey,
    idx: 0,
  });
  const candidateIdx = errState.key === sourceKey ? errState.idx : 0;
  const hasLoadedRef = useRef(false);

  const candidates = React.useMemo(() => {
    const base = getFallbackCourseCoverCandidates(
      courseId,
      effectiveImageUrl,
      effectiveImageVersion
    );
    if (cacheBlobUrl && !base.includes(cacheBlobUrl)) {
      return [...base, cacheBlobUrl];
    }
    return base;
  }, [courseId, effectiveImageUrl, effectiveImageVersion, cacheBlobUrl, coverVersion]);

  useEffect(() => {
    hasLoadedRef.current = false;
    setCacheBlobUrl(null);
    setErrState({ key: sourceKey, idx: 0 });
  }, [sourceKey]);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    const unsub = subscribeCourseCoversUpdated(() => {
      if (!cancelled) {
        hasLoadedRef.current = false;
        setCacheBlobUrl(null);
        setCoverVersion((v) => v + 1);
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
        key={courseId || 'course_cover'}
        src={activeSrc}
        alt={title}
        referrerPolicy="no-referrer"
        onLoad={() => {
          if (!hasLoadedRef.current) {
            hasLoadedRef.current = true;
            if (courseId && activeSrc && !activeSrc.startsWith('blob:')) {
              const sourceToCache =
                activeSrc.startsWith('/api/image-proxy') && effectiveImageUrl
                  ? effectiveImageUrl
                  : activeSrc;
              void cacheCourseCoverAssets(courseId, sourceToCache, {
                version: effectiveImageVersion,
              });
            }
          }
        }}
        onError={() => {
          const nextIdx = candidateIdx + 1;
          if (courseId && nextIdx >= candidates.length && !cacheBlobUrl) {
            void readCourseCoverBlobFromCacheStorage(
              courseId,
              effectiveImageUrl,
              effectiveImageVersion
            ).then((blobUrl) => {
              if (blobUrl) {
                setCacheBlobUrl(blobUrl);
              }
            });
          }
          setErrState({ key: sourceKey, idx: nextIdx });
        }}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
      />
    );
  }

  return variant === 'enrolled' ? (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 text-emerald-400">
      <Award className="w-14 h-14 opacity-90" />
    </div>
  ) : (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 text-indigo-400">
      <BookOpen className="w-14 h-14 opacity-90" />
    </div>
  );
};

const MemoEnrolledCourseCard = React.memo<{
  course: CourseItem;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  enterBtnClass: string;
  enterBtnStyle?: React.CSSProperties;
  enterCourseLabel: string;
  logoUrl?: string;
  primaryColor?: string;
  onSelectCourse: (course: CourseItem) => void;
}>(({ course, isDarkMode, bgSurface, enterBtnClass, enterBtnStyle, enterCourseLabel, logoUrl, primaryColor, onSelectCourse }) => (
  <article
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
    className={`raad-card-interactive group rounded-3xl border overflow-hidden flex flex-col justify-between transition-colors ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] hover:border-emerald-400/60'
        : 'bg-white border-slate-200 hover:border-emerald-500/70 shadow-sm'
    }`}
  >
    <div>
      <div className={`w-full aspect-video overflow-hidden relative border-b ${
        isDarkMode ? 'bg-[#070B14] border-[#1E3A5F]/60' : 'bg-slate-100 border-slate-200'
      }`}>
        <CourseCoverImage
          courseId={course.id}
          imageUrl={course.imageUrl}
          imageVersion={course.imageVersion}
          priority
          title={course.title}
          variant="enrolled"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0A1324]/75 via-[#0A1324]/20 to-transparent"
        />
        <span
          data-preserve-colors="true"
          className="absolute top-3.5 right-3.5 px-3 py-1 rounded-full bg-emerald-950/92 text-emerald-300 border border-emerald-400/40 text-[11px] font-bold flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>مفعّل</span>
        </span>
      </div>

      <div className="px-5 pt-5 pb-4 sm:px-6 space-y-2 min-w-0">
        <div className={`text-[11px] font-bold ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
          دورة مفعّلة في حسابك
        </div>
        <h4 className={`text-lg sm:text-[19px] font-extrabold tracking-tight line-clamp-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
          {course.title}
        </h4>
        {course.description && (
          <p className={`text-xs sm:text-[13px] line-clamp-2 leading-relaxed ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
            {course.description}
          </p>
        )}
      </div>
    </div>

    <div className={`px-5 pb-5 pt-4 sm:px-6 sm:pb-6 border-t ${isDarkMode ? 'border-[#1E3A5F]/50' : 'border-slate-100'}`}>
      <button
        type="button"
        onClick={() => onSelectCourse(course)}
        data-preserve-colors="true"
        style={enterBtnStyle}
        className={`w-full min-h-[46px] px-5 rounded-2xl font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${enterBtnClass}`}
      >
        <BrandLogo customLogoUrl={logoUrl} size="xs" primaryColor={primaryColor} />
        <span>{enterCourseLabel}</span>
        <ChevronLeft className="w-4 h-4 shrink-0" />
      </button>
    </div>
  </article>
));

const MemoAvailableCourseCard = React.memo<{
  course: CourseItem;
  idx: number;
  isEnrolled: boolean;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  enterBtnClass: string;
  enterBtnStyle?: React.CSSProperties;
  courseCardTag: string;
  enterCourseBtn: string;
  activatePaidBtn: string;
  activateFreeBtn: string;
  logoUrl?: string;
  primaryColor?: string;
  onSelectCourseId: (courseId: string) => void;
  onActivateClick: (course: CourseItem) => void;
}>(({
  course,
  idx,
  isEnrolled,
  isDarkMode,
  bgSurface,
  enterBtnClass,
  enterBtnStyle,
  courseCardTag,
  enterCourseBtn,
  activatePaidBtn,
  activateFreeBtn,
  logoUrl,
  primaryColor,
  onSelectCourseId,
  onActivateClick,
}) => (
  <article
    onClick={() => onSelectCourseId(course.id)}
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
    className={`raad-card-interactive group rounded-3xl border overflow-hidden flex flex-col justify-between transition-colors cursor-pointer ${
      bgSurface
        ? ''
        : isEnrolled
        ? isDarkMode
          ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-emerald-500/45 hover:border-emerald-400/75'
          : 'bg-white border-emerald-400/60 hover:border-emerald-600 shadow-sm'
        : course.isLocked
        ? isDarkMode
          ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] hover:border-amber-400/55'
          : 'bg-white border-slate-200 hover:border-amber-400 shadow-sm'
        : isDarkMode
        ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] hover:border-[#38BDF8]/65'
        : 'bg-white border-slate-200 hover:border-blue-500 shadow-sm'
    }`}
  >
    <div>
      <div className={`w-full aspect-video overflow-hidden relative border-b ${
        isDarkMode ? 'bg-[#070B14] border-[#1E3A5F]/60' : 'bg-slate-100 border-slate-200'
      }`}>
        <CourseCoverImage
          courseId={course.id}
          imageUrl={course.imageUrl}
          imageVersion={course.imageVersion}
          priority={idx < 3}
          title={course.title}
          variant="available"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0A1324]/75 via-[#0A1324]/20 to-transparent"
        />

        <span
          data-preserve-colors="true"
          className={`absolute top-3.5 right-3.5 px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 border ${
            isEnrolled
              ? 'bg-emerald-950/92 text-emerald-300 border-emerald-400/40'
              : course.isLocked
              ? 'bg-amber-950/92 text-amber-300 border-amber-400/40'
              : 'bg-sky-950/92 text-sky-300 border-sky-400/40'
          }`}
        >
          {isEnrolled ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>مفعّل</span>
            </>
          ) : course.isLocked ? (
            <>
              <Lock className="w-3.5 h-3.5" />
              <span>{course.price ? `مقفل · ${course.price}` : 'مقفل'}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>مجاني</span>
            </>
          )}
        </span>
      </div>

      <div className="px-5 pt-5 pb-4 sm:px-6 space-y-2 min-w-0">
        <div className={`text-[11px] font-bold tabular-nums ${isDarkMode ? 'text-[#38BDF8]' : 'text-blue-600'}`}>
          {courseCardTag} {String(idx + 1).padStart(2, '0')}
        </div>
        <h4 className={`text-lg sm:text-[19px] font-extrabold tracking-tight line-clamp-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
          {course.title}
        </h4>
        {course.description && (
          <p className={`text-xs sm:text-[13px] line-clamp-2 leading-relaxed ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
            {course.description}
          </p>
        )}
      </div>
    </div>

    <div className={`px-5 pb-5 pt-4 sm:px-6 sm:pb-6 border-t ${isDarkMode ? 'border-[#1E3A5F]/50' : 'border-slate-100'}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onActivateClick(course);
        }}
        data-preserve-colors="true"
        style={isEnrolled ? enterBtnStyle : undefined}
        className={`w-full min-h-[46px] px-5 rounded-2xl text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer ${
          isEnrolled
            ? enterBtnClass
            : course.isLocked
            ? 'bg-amber-600 hover:bg-amber-500'
            : 'bg-[#1D4ED8] hover:bg-blue-600'
        }`}
      >
        {isEnrolled ? (
          <>
            <BrandLogo customLogoUrl={logoUrl} size="xs" primaryColor={primaryColor} />
            <span>{enterCourseBtn}</span>
            <ChevronLeft className="w-4 h-4 shrink-0" />
          </>
        ) : course.isLocked ? (
          <>
            <Lock className="w-4 h-4" />
            <span>{activatePaidBtn}</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4" />
            <span>{activateFreeBtn}</span>
          </>
        )}
      </button>
    </div>
  </article>
));

export const CoursesPortal: React.FC<CoursesPortalProps> = ({
  currentUser,
  courses,
  systemSettings,
  isDarkMode,
  toggleDarkMode,
  onSelectCourse,
  onLogout,
  onEditDisplayName,
  onEditAvatar,
  onSecretTriggerAdmin,
  onActivateCourse,
  currentThemeColor = 'default',
  onSelectThemeColor,
  customThemeHex,
  onSelectCustomThemeHex,
  borderRadiusStyle,
  onSelectBorderRadiusStyle,
  backgroundTheme,
  onSelectBackgroundTheme,
  customBackgroundHex,
  onSelectCustomBackgroundHex,
  onMarkNotificationsRead,
  isWaitingForCatalogDueToQuota = false,
  isRetryingCatalog = false,
  onRetryCatalogSync,
}) => {
  const { dialect, setDialect, t } = useDialect();
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);

  const sortedCourses = useMemo(() => {
    return [...courses].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [courses]);

  const enrolledCourseIdSet = useMemo(
    () =>
      new Set(
        (currentUser.enrolledCourseIds || [])
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter(Boolean)
      ),
    [currentUser.enrolledCourseIds]
  );

  const paidCourses = useMemo(() => {
    return sortedCourses.filter((c) => enrolledCourseIdSet.has(c.id));
  }, [sortedCourses, enrolledCourseIdSet]);

  const [localCustomThemeHex, setLocalCustomThemeHex] = useState<string>(() =>
    loadSavedCustomThemeHex(currentUser?.id)
  );
  const activeCustomThemeHex = customThemeHex ?? localCustomThemeHex;

  const enterBtnClass = useMemo(
    () => getEnterPlatformButtonClass(currentThemeColor),
    [currentThemeColor]
  );
  const enterBtnStyle = useMemo(
    () => getEnterPlatformButtonStyle(currentThemeColor, activeCustomThemeHex),
    [currentThemeColor, activeCustomThemeHex]
  );
  const waitingPrimaryColor = useMemo(
    () => getEffectiveCourseTheme(currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex).primary,
    [currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex]
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    if (sortedCourses.length > 0) return sortedCourses[0].id;
    return '';
  });

  const route = useAppRoute();

  const activeListView: CoursesListView = route.kind === 'courses' ? route.listView : 'paid';
  const setActiveListView = useCallback((view: CoursesListView) => {
    navigateTo(getCoursesRoutePath(view));
  }, []);

  const selectedCourse = useMemo(() => {
    return sortedCourses.find((c) => c.id === selectedCourseId) || sortedCourses[0] || null;
  }, [sortedCourses, selectedCourseId]);

  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
  const [isPaymentStepOpen, setIsPaymentStepOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [, setIsActivating] = useState(false);
  const [activationSuccessModal, setActivationSuccessModal] = useState<{
    courseId: string;
    courseTitle: string;
  } | null>(null);
  const [activationBanner, setActivationBanner] = useState<{
    courseId: string;
    courseTitle: string;
  } | null>(null);

  const showCertificateModal = route.kind === 'certificate';
  const setShowCertificateModal = useCallback((open: boolean) => {
    if (open) {
      try {
        sessionStorage.removeItem('raad_certificate_origin');
      } catch {}
      navigateTo('/certificate');
    } else {
      navigateBack('/');
    }
  }, []);

  const [localRadiusStyle, setLocalRadiusStyle] = useState<BorderRadiusStyle>(() =>
    loadSavedBorderRadiusStyle(currentUser?.id)
  );
  const [localBackgroundTheme, setLocalBackgroundTheme] = useState<PortalBackgroundTheme>(() =>
    loadSavedBackgroundTheme(currentUser?.id)
  );
  const [localCustomBackgroundHex, setLocalCustomBackgroundHex] = useState<string>(() =>
    loadSavedCustomBackgroundHex(currentUser?.id)
  );

  useLayoutEffect(() => {
    setLocalRadiusStyle(borderRadiusStyle ?? loadSavedBorderRadiusStyle(currentUser?.id));
    setLocalBackgroundTheme(backgroundTheme ?? loadSavedBackgroundTheme(currentUser?.id));
    setLocalCustomBackgroundHex(customBackgroundHex ?? loadSavedCustomBackgroundHex(currentUser?.id));
  }, [
    currentUser?.id,
    borderRadiusStyle,
    backgroundTheme,
    customBackgroundHex,
  ]);

  const activeRadiusStyle: BorderRadiusStyle = borderRadiusStyle ?? localRadiusStyle;
  const activeBackgroundTheme: PortalBackgroundTheme = backgroundTheme ?? localBackgroundTheme;
  const activeCustomBackgroundHex: string = customBackgroundHex ?? localCustomBackgroundHex;
  const activeBackgroundOption = getBackgroundOption(activeBackgroundTheme);
  const bgSurface = useMemo(
    () =>
      getBackgroundSurfacePalette(
        activeBackgroundTheme,
        isDarkMode || currentThemeColor === 'black',
        activeCustomBackgroundHex
      ),
    [activeBackgroundTheme, isDarkMode, currentThemeColor, activeCustomBackgroundHex]
  );

  const handleRadiusSelect = (style: BorderRadiusStyle) => {
    const applied = saveAndApplyBorderRadiusStyle(style, currentUser?.id);
    setLocalRadiusStyle(applied);
    onSelectBorderRadiusStyle?.(applied);
  };

  const handleBackgroundThemeSelect = (theme: PortalBackgroundTheme) => {
    const applied = saveBackgroundTheme(theme, currentUser?.id);
    setLocalBackgroundTheme(applied);
    onSelectBackgroundTheme?.(applied);
  };

  const handleCustomBackgroundHexPick = (hex: string) => {
    const normalized = saveCustomBackgroundHex(hex, currentUser?.id);
    setLocalCustomBackgroundHex(normalized);
    onSelectCustomBackgroundHex?.(normalized);
    handleBackgroundThemeSelect('custom');
  };

  const handleCustomThemeHexPick = (hex: string) => {
    const normalized = saveCustomThemeHex(hex, currentUser?.id);
    setLocalCustomThemeHex(normalized);
    if (onSelectCustomThemeHex) {
      onSelectCustomThemeHex(normalized);
    } else {
      onSelectThemeColor?.('custom');
    }
  };

  // Secret Admin 20-clicks trigger strictly on the word "محفوظة" in the footer
  const [secretClicks, setSecretClicks] = useState(0);
  const [lastClickTime, setLastClickTime] = useState(0);

  const handleSecretWordClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastClickTime < 4000) {
      const nextCount = secretClicks + 1;
      setSecretClicks(nextCount);
      if (nextCount >= 20) {
        setSecretClicks(0);
        onSecretTriggerAdmin();
      }
    } else {
      setSecretClicks(1);
    }
    setLastClickTime(now);
  };

  const handleActivateClick = useCallback(
    (course: CourseItem) => {
      setSelectedCourseId(course.id);
      if (enrolledCourseIdSet.has(course.id)) {
        onSelectCourse(course);
        return;
      }

      if (!course.isLocked) {
        setIsActivating(true);
        onActivateCourse(course.id)
          .then(() => {
            setIsActivating(false);
            setActivationSuccessModal({ courseId: course.id, courseTitle: course.title });
            setActivationBanner({ courseId: course.id, courseTitle: course.title });
          })
          .catch(() => {
            setIsActivating(false);
          });
      } else {
        setIsPriceModalOpen(true);
        setIsPaymentStepOpen(false);
      }
    },
    [enrolledCourseIdSet, onSelectCourse, onActivateCourse]
  );

  const activeTheme = useMemo(
    () => getEffectiveCourseTheme(currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex),
    [currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex]
  );
  const whatsappNum = (systemSettings.whatsappNumber || '966500000000').trim();
  const cleanTelegram = (systemSettings.telegramUsername || '@raad_aksam').replace(/^@/, '').trim();

  const whatsappInquiryUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(
    `السلام عليكم ورحمة الله، أستفسر بخصوص التسجيل في دورات منصة أقسام رعد التعليمية - الطالب: ${currentUser.name}`
  )}`;
  const telegramInquiryUrl = `https://t.me/${cleanTelegram}`;

  const whatsappUrl = selectedCourse
    ? `https://wa.me/${whatsappNum}?text=${encodeURIComponent(
        `السلام عليكم ورحمة الله، أرغب في تأكيد تحويل رسوم الاشتراك في ${selectedCourse.title} - الطالب: ${currentUser.name} - الإيميل: ${currentUser.email}`
      )}`
    : `https://wa.me/${whatsappNum}`;

  const telegramUrl = `https://t.me/${cleanTelegram}`;

  const navigationTabs: Array<{
    id: CoursesListView;
    title: string;
    subtitle: string;
    count?: number;
    icon: React.ReactNode;
    accentColor: string;
    activeClass: string;
  }> = [
    {
      id: 'paid',
      title: t.coursesEnrolledTitle,
      subtitle: t.portalEnrolledDesc,
      count: isWaitingForCatalogDueToQuota ? undefined : paidCourses.length,
      icon: <Award className="w-4 h-4 sm:w-5 sm:h-5" />,
      accentColor: 'text-emerald-400',
      activeClass: isDarkMode
        ? 'bg-emerald-500/12 border-emerald-500/60 text-white'
        : 'bg-emerald-50 border-emerald-600 text-slate-950',
    },
    {
      id: 'available',
      title: t.coursesAvailableTitle,
      subtitle: t.portalAvailableDesc,
      count: isWaitingForCatalogDueToQuota ? undefined : sortedCourses.length,
      icon: <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />,
      accentColor: 'text-blue-400',
      activeClass: isDarkMode
        ? 'bg-blue-500/12 border-blue-500/60 text-white'
        : 'bg-blue-50 border-blue-600 text-slate-950',
    },
    {
      id: 'steps',
      title: t.portalStepsTitle,
      subtitle: t.portalStepsDesc,
      icon: <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />,
      accentColor: 'text-purple-400',
      activeClass: isDarkMode
        ? 'bg-purple-500/12 border-purple-500/60 text-white'
        : 'bg-purple-50 border-purple-600 text-slate-950',
    },
    {
      id: 'contact',
      title: t.portalContactTitle,
      subtitle: t.portalContactDesc,
      icon: <Phone className="w-4 h-4 sm:w-5 sm:h-5" />,
      accentColor: 'text-amber-400',
      activeClass: isDarkMode
        ? 'bg-amber-500/12 border-amber-500/60 text-white'
        : 'bg-amber-50 border-amber-600 text-slate-950',
    },
  ];

  return (
    <div
      className={`relative isolate min-h-screen flex flex-col justify-between transition-colors duration-200 select-none bg-transparent ${
        currentThemeColor === 'black' || isDarkMode ? 'text-slate-100' : 'text-slate-900'
      }`}
      dir="rtl"
    >
      <PortalBackgroundCanvas
        theme={activeBackgroundTheme}
        customHex={activeCustomBackgroundHex}
        isDarkMode={isDarkMode}
        isBlackTheme={currentThemeColor === 'black'}
      />

      {/* ================= SLIM 3-ZONE HEADER ================= */}
      <header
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
        className={`sticky top-0 z-40 px-4 sm:px-6 lg:px-10 h-16 sm:h-[76px] border-b backdrop-blur-xl flex items-center justify-between gap-3 transition-colors ${
          bgSurface
            ? ''
            : currentThemeColor === 'black'
            ? 'bg-[#1a1d24]/92 border-white/10'
            : isDarkMode
            ? 'bg-[#080c14]/90 border-slate-800/80'
            : 'bg-white/92 border-slate-200'
        }`}
      >
        {/* Zone 1: Brand & Portal Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="sm"
            primaryColor={activeTheme?.primary || '#2563eb'}
          />
          <div className="min-w-0">
            <h1 className={`text-sm sm:text-base font-bold tracking-tight truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
              {t.portalTitle}
            </h1>
            <p className={`text-[11px] font-medium truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {t.welcomeShort}{' '}
              <strong className={isDarkMode ? 'text-slate-200' : 'text-slate-900'}>{currentUser.name}</strong>
            </p>
          </div>
        </div>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {currentUser.certificateIssued && (
            <button
              type="button"
              onClick={() => setShowCertificateModal(true)}
              data-preserve-colors="true"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/50 bg-amber-500/15 text-amber-300 text-xs font-bold transition hover:bg-amber-500/25 cursor-pointer"
              title="عرض وطباعة شهادتي المعتمدة"
            >
              <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>شهادتي</span>
            </button>
          )}

          <NotificationsBellButton
            notifications={systemSettings.notifications}
            studentId={currentUser?.id}
            telegramId={currentUser?.telegramId}
            studentEmail={currentUser?.email}
            enrolledCourseIds={currentUser?.enrolledCourseIds}
            initialReadIds={currentUser?.readNotificationIds}
            onMarkNotificationsRead={onMarkNotificationsRead}
            isDarkMode={isDarkMode}
            bgSurface={bgSurface}
          />

          <button
            type="button"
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
            onNavigateToCourses={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onEditDisplayName={onEditDisplayName}
            onEditAvatar={onEditAvatar}
            currentThemeColor={currentThemeColor}
            onSelectThemeColor={onSelectThemeColor || (() => {})}
            customThemeHex={activeCustomThemeHex}
            onSelectCustomThemeHex={handleCustomThemeHexPick}
            borderRadiusStyle={borderRadiusStyle}
            onSelectBorderRadiusStyle={onSelectBorderRadiusStyle}
            backgroundTheme={activeBackgroundTheme}
            customBackgroundHex={activeCustomBackgroundHex}
            isDarkMode={isDarkMode}
          />
        </div>
      </header>

      {/* ================= MAIN PORTAL CONTAINER ================= */}
      <main
        data-portal-main="true"
        className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 flex flex-col gap-5 sm:gap-6"
      >
        {/* ================= IMPORTANT STATUS BANNERS ================= */}
        {currentUser.isCounterPaused && (
          <div
            data-preserve-colors="true"
            className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-purple-800 via-indigo-800 to-purple-900 text-white border border-purple-400/50 flex items-center gap-4 shadow-lg"
          >
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-purple-200 shrink-0">
              <Pause className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm sm:text-base">تم قفل وتجميد العداد مؤقتاً</div>
              <p className="text-xs sm:text-sm text-purple-100 mt-0.5 leading-relaxed">
                أيام اشتراكك المتبقية (<strong className="text-white tabular-nums">{currentUser.pausedRemainingDays || 0} يوم</strong>) محفوظة بالكامل ولن تنقص حتى يتم استئناف العداد بواسطة المشرف.
              </p>
            </div>
          </div>
        )}

        {currentUser.isVip && (
          <div
            data-preserve-colors="true"
            className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-700 via-yellow-600 to-amber-700 text-white border border-yellow-300/60 flex items-center gap-4 shadow-lg"
          >
            <div className="w-11 h-11 rounded-xl bg-black/25 flex items-center justify-center text-yellow-200 shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-sm sm:text-base">عضوية VIP ماسية ملكية — وصول شامل دائم</h4>
              <p className="text-xs text-yellow-100 mt-0.5">
                مرحباً بك يا <strong className="text-white">{currentUser.name}</strong>، حسابك يتمتع بكامل ميزات المنصة المفتوحة دائماً.
              </p>
            </div>
          </div>
        )}

        {currentUser.customRedMessage &&
          currentUser.customRedMessage.trim() !== '' &&
          currentUser.isRedMessageActive !== false && (
            <div
              data-preserve-colors="true"
              className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-red-700 via-rose-600 to-red-700 text-white border border-red-400/60 flex items-start sm:items-center gap-3.5 shadow-lg"
            >
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-xs sm:text-sm">تنبيه مخصص من إدارة المنصة</div>
                <p className="text-xs sm:text-sm text-red-50 mt-0.5 leading-relaxed">
                  {currentUser.customRedMessage}
                </p>
              </div>
            </div>
          )}

        {currentUser.certificateIssued && (
          <div
            data-preserve-colors="true"
            className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 text-white border border-yellow-300/60 flex flex-wrap items-center justify-between gap-4 shadow-lg"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-black/25 flex items-center justify-center text-amber-200 shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-sm sm:text-base">
                  تهانينا يا {currentUser.name} — تم إصدار شهادتك المعتمدة
                </h4>
                <p className="text-xs text-amber-100 mt-0.5 tabular-nums">
                  رقم: {currentUser.certificateIssued.serialNumber} · دورة: {currentUser.certificateIssued.courseTitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCertificateModal(true)}
              className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-900 text-amber-300 font-bold text-xs border border-amber-400/50 transition flex items-center gap-2 cursor-pointer"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>عرض وطباعة شهادتي</span>
            </button>
          </div>
        )}

        {systemSettings.liveStream?.isActive &&
          (!systemSettings.liveStream.targetCourseId ||
            systemSettings.liveStream.targetCourseId === 'all' ||
            courses.some((c) => c.id === systemSettings.liveStream.targetCourseId)) && (() => {
            const isGreenLive = systemSettings.liveStream.color === 'green';
            const rawUrl = (systemSettings.liveStream.streamUrl || '').trim();
            const safeHref = rawUrl
              ? /^https?:\/\//i.test(rawUrl)
                ? rawUrl
                : `https://${rawUrl}`
              : '#';
            return (
              <div
                data-preserve-colors="true"
                style={{
                  background: isGreenLive
                    ? 'linear-gradient(135deg, #065f46 0%, #047857 52%, #064e3b 100%)'
                    : 'linear-gradient(135deg, #9f1239 0%, #be123c 52%, #881337 100%)',
                  borderColor: isGreenLive ? 'rgba(52, 211, 153, 0.75)' : 'rgba(251, 113, 133, 0.75)',
                  color: '#ffffff',
                }}
                className="relative z-20 p-5 sm:p-6 rounded-2xl border-2 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4"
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
                            {systemSettings.liveStream.targetCourseTitle ||
                              courses.find((c) => c.id === systemSettings.liveStream.targetCourseId)?.title ||
                              'بث مخصص للكورس'}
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
                    borderColor: 'rgba(255, 255, 255, 0.35)',
                    color: '#ffffff',
                  }}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl border text-white font-bold text-xs md:text-sm transition shrink-0 shadow-lg hover:brightness-110"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>الانضمام للبث المباشر الآن</span>
                </a>
              </div>
            );
          })()}

        {/* ================= ACADEMY WELCOME & COLLAPSIBLE APPEARANCE STUDIO ================= */}
        <section
          aria-label="ترحيب الطالب وتخصيص مظهر المنصة"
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
          className={`w-full rounded-3xl border overflow-hidden transition-colors ${
            bgSurface
              ? ''
              : currentThemeColor === 'black'
              ? 'bg-[#1e222a] border-white/12 text-slate-100'
              : isDarkMode
              ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] text-white'
              : 'bg-white border-slate-200 text-slate-900 shadow-sm'
          }`}
        >
          {/* Subtle Royal Accent Strip */}
          <div
            aria-hidden="true"
            className={`h-1 w-full ${
              isDarkMode
                ? 'bg-gradient-to-r from-transparent via-[#1D4ED8] to-transparent opacity-80'
                : 'bg-gradient-to-r from-transparent via-blue-600/70 to-transparent'
            }`}
          />

          {/* Top Studio Row with Student Avatar, Account Identity & Summary Stats */}
          <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              {onEditAvatar ? (
                <button
                  type="button"
                  onClick={onEditAvatar}
                  title="تغيير الصورة الشخصية"
                  aria-label="تغيير الصورة الشخصية"
                  className="shrink-0 rounded-full cursor-pointer transition-transform hover:scale-105 focus:outline-none"
                >
                  <StudentAvatar
                    photoUrl={currentUser?.photoUrl}
                    avatarUrl={currentUser?.avatarUrl}
                    name={currentUser?.name}
                    email={currentUser?.email}
                    sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                    ringClass={isDarkMode ? 'ring-2 ring-[#38BDF8]/60 shadow-lg' : 'ring-2 ring-blue-500/40 shadow-md'}
                    textClass="text-xl sm:text-2xl"
                  />
                </button>
              ) : (
                <StudentAvatar
                  photoUrl={currentUser?.photoUrl}
                  avatarUrl={currentUser?.avatarUrl}
                  name={currentUser?.name}
                  email={currentUser?.email}
                  sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                  ringClass={isDarkMode ? 'ring-2 ring-[#38BDF8]/60 shadow-lg' : 'ring-2 ring-blue-500/40 shadow-md'}
                  textClass="text-xl sm:text-2xl"
                />
              )}

              <div className="min-w-0 space-y-1.5">
                <div className={`text-[11px] font-bold ${isDarkMode ? 'text-[#38BDF8]' : 'text-blue-600'}`}>
                  حساب الطالب
                </div>
                <h2
                  className={`text-xl sm:text-2xl font-extrabold tracking-tight truncate ${
                    isDarkMode || currentThemeColor === 'black' ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {t.welcomeGreeting} {currentUser?.name || 'طالب رعد'}
                </h2>

                <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                  {currentUser?.telegramUsername && (
                    <span className="text-sky-400 font-semibold" dir="ltr">
                      @{currentUser.telegramUsername}
                    </span>
                  )}
                  {currentUser?.email && (
                    <span className="truncate max-w-[260px]" dir="ltr">
                      {currentUser.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Clean Inline Account Metrics + Customize Toggle (No days counter outside course) */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
              <div
                className={`flex items-center divide-x divide-x-reverse rounded-2xl border px-1 py-2 ${
                  isDarkMode
                    ? 'bg-[#070B14]/75 border-[#1E3A5F] divide-[#1E3A5F]'
                    : 'bg-slate-50 border-slate-200 divide-slate-200'
                }`}
              >
                <div className="px-3.5 sm:px-4 text-center">
                  <div className={`text-lg sm:text-xl font-extrabold tabular-nums leading-none ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    {isWaitingForCatalogDueToQuota ? '—' : paidCourses.length}
                  </div>
                  <div className={`text-[10px] sm:text-[11px] font-semibold mt-1 whitespace-nowrap ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                    مفعّلة
                  </div>
                </div>
                <div className="px-3.5 sm:px-4 text-center">
                  <div className={`text-lg sm:text-xl font-extrabold tabular-nums leading-none ${isDarkMode ? 'text-[#38BDF8]' : 'text-blue-700'}`}>
                    {isWaitingForCatalogDueToQuota ? '—' : sortedCourses.length}
                  </div>
                  <div className={`text-[10px] sm:text-[11px] font-semibold mt-1 whitespace-nowrap ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                    المتاحة
                  </div>
                </div>
                <div className="px-3.5 sm:px-4 text-center">
                  <div className={`text-xs sm:text-[13px] font-extrabold leading-none ${
                    currentUser?.isVip
                      ? 'text-amber-400'
                      : paidCourses.length > 0
                      ? isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                      : isDarkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}>
                    {currentUser?.isVip ? 'VIP' : paidCourses.length > 0 ? 'نشط' : 'جديد'}
                  </div>
                  <div className={`text-[10px] sm:text-[11px] font-semibold mt-1 whitespace-nowrap ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                    الحالة
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsCustomizerOpen((prev) => !prev)}
                aria-expanded={isCustomizerOpen}
                style={
                  bgSurface
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-2 px-4 py-3 rounded-2xl border text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  isCustomizerOpen
                    ? isDarkMode
                      ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/60 text-[#38BDF8]'
                      : 'bg-blue-50 border-blue-600 text-blue-700'
                    : bgSurface
                    ? 'hover:opacity-90'
                    : isDarkMode
                    ? 'bg-[#070B14]/80 border-[#1E3A5F] text-slate-200 hover:border-[#38BDF8]/50'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>تخصيص وتعديل</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isCustomizerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Expandable Full Appearance & Profile Studio */}
          {isCustomizerOpen && (
            <div
              style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
              className={`px-4 sm:px-6 pb-5 pt-4 border-t space-y-4 ${
                bgSurface ? '' : isDarkMode ? 'border-slate-800 bg-[#0b1120]/50' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              {/* 0. Personal Profile Controls (Avatar & Name) */}
              {(onEditAvatar || onEditDisplayName) && (
                <div
                  style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
                  className={`flex flex-wrap items-center gap-3 pb-3 border-b text-right ${
                    bgSurface ? '' : isDarkMode ? 'border-slate-800/80' : 'border-slate-200/90'
                  }`}
                >
                  <span className={`text-xs sm:text-sm font-bold shrink-0 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                    الحساب الشخصي:
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {onEditAvatar && (
                      <button
                        type="button"
                        onClick={onEditAvatar}
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuItemBg,
                                borderColor: bgSurface.menuBorder,
                                color: bgSurface.textPrimary,
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          bgSurface
                            ? 'hover:opacity-90'
                            : isDarkMode || currentThemeColor === 'black'
                            ? 'bg-slate-900 border-slate-700 text-slate-100 hover:border-sky-500/60'
                            : 'bg-white border-slate-300 text-slate-800 hover:border-sky-500 hover:bg-slate-50'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>الصورة الشخصية</span>
                      </button>
                    )}

                    {onEditDisplayName && (
                      <button
                        type="button"
                        onClick={onEditDisplayName}
                        style={
                          bgSurface
                            ? {
                                backgroundColor: bgSurface.menuItemBg,
                                borderColor: bgSurface.menuBorder,
                                color: bgSurface.textPrimary,
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          bgSurface
                            ? 'hover:opacity-90'
                            : isDarkMode || currentThemeColor === 'black'
                            ? 'bg-slate-900 border-slate-700 text-slate-100 hover:border-emerald-500/60'
                            : 'bg-white border-slate-300 text-slate-800 hover:border-emerald-500 hover:bg-slate-50'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>تعديل الاسم</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* 1. Course Theme Colors */}
              <div className="flex flex-wrap items-center gap-3 text-right">
                <span className={`text-xs sm:text-sm font-bold shrink-0 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                  الألوان المتاحة:
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {COURSE_COLOR_OPTIONS.map((option) => {
                    const isSelected = currentThemeColor === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onSelectThemeColor?.(option.id)}
                        aria-pressed={isSelected}
                        aria-label={option.label}
                        title={option.label}
                        data-theme-swatch="true"
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer shrink-0 ${
                          option.circleClass
                        } ${
                          isSelected
                            ? isDarkMode
                              ? 'ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110'
                              : 'ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110'
                            : 'opacity-85 hover:opacity-100 hover:scale-105'
                        }`}
                      >
                        {isSelected && <Check className="w-4 h-4 text-white stroke-[3]" />}
                      </button>
                    );
                  })}

                  <label
                    title="تحديد لون مخصص للمنصة"
                    aria-label="تحديد لون مخصص للمنصة"
                    data-theme-swatch="true"
                    data-keep-circle="true"
                    style={
                      bgSurface
                        ? {
                            backgroundColor:
                              currentThemeColor === 'custom' ? bgSurface.menuElevatedBg : bgSurface.menuItemBg,
                            borderColor:
                              currentThemeColor === 'custom'
                                ? bgSurface.tone === 'dark'
                                  ? '#ffffff'
                                  : '#0f172a'
                                : bgSurface.menuBorder,
                            color: bgSurface.textPrimary,
                          }
                        : undefined
                    }
                    className={`relative h-8 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold transition cursor-pointer shrink-0 border ${
                      currentThemeColor === 'custom'
                        ? isDarkMode
                          ? 'bg-slate-800 border-white text-white'
                          : 'bg-white border-slate-900 text-slate-900'
                        : isDarkMode
                        ? 'bg-slate-800/70 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    <input
                      type="color"
                      value={activeCustomThemeHex}
                      onChange={(e) => handleCustomThemeHexPick(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label="اختر لون المنصة بحرية"
                    />
                    <span
                      data-theme-swatch="true"
                      data-keep-circle="true"
                      className="w-4 h-4 rounded-full border border-white/50 shrink-0 flex items-center justify-center"
                      style={{
                        background:
                          currentThemeColor === 'custom'
                            ? activeCustomThemeHex
                            : 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                      }}
                    >
                      {currentThemeColor === 'custom' && (
                        <Check
                          className="w-2.5 h-2.5 stroke-[3]"
                          style={{ color: getThemeContrastTextColor(activeCustomThemeHex) }}
                        />
                      )}
                    </span>
                    <Palette className="w-3.5 h-3.5 shrink-0" />
                    <span>اختر لون</span>
                  </label>
                </div>

                <span className="text-xs font-bold text-sky-500">
                  (
                  {currentThemeColor === 'custom'
                    ? 'لون مخصص'
                    : COURSE_COLOR_OPTIONS.find((c) => c.id === currentThemeColor)?.label || 'الافتراضي'}
                  )
                </span>
              </div>

              {/* 2. Background Theme */}
              <div className="flex flex-wrap items-center gap-2.5 text-right">
                <span className={`text-xs sm:text-sm font-bold shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  شكل الخلفية:
                </span>

                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="اختيار شكل ولون الخلفية">
                  {PORTAL_BACKGROUND_OPTIONS.map((option) => {
                    const isSelected = activeBackgroundTheme === option.id;
                    const swatchStyle =
                      isDarkMode || currentThemeColor === 'black' ? option.swatchDark : option.swatchLight;

                    if (option.id === 'natural') {
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => handleBackgroundThemeSelect(option.id)}
                          aria-pressed={isSelected}
                          aria-label={option.label}
                          title={option.label}
                          data-theme-swatch="true"
                          data-keep-circle="true"
                          className={`h-7 px-2.5 rounded-xl flex items-center gap-1.5 text-[11px] font-bold transition cursor-pointer shrink-0 border ${
                            isSelected
                              ? isDarkMode
                                ? 'bg-slate-800 border-sky-400 text-sky-200'
                                : 'bg-white border-slate-900 text-slate-900'
                              : isDarkMode
                              ? 'bg-slate-800/60 border-slate-700 text-slate-300'
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          <span
                            data-theme-swatch="true"
                            data-keep-circle="true"
                            className="w-3 h-3 rounded-full border border-slate-400/60 shrink-0"
                            style={{ background: swatchStyle }}
                          />
                          <span>{option.shortLabel}</span>
                          {isSelected && <Check className="w-3 h-3 shrink-0 stroke-[3]" />}
                        </button>
                      );
                    }

                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => handleBackgroundThemeSelect(option.id)}
                        aria-pressed={isSelected}
                        aria-label={option.label}
                        title={option.label}
                        data-theme-swatch="true"
                        data-keep-circle="true"
                        style={{ background: swatchStyle }}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer shrink-0 border ${
                          isSelected
                            ? isDarkMode
                              ? 'border-white ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110'
                              : 'border-slate-900 ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110'
                            : 'border-white/40 opacity-85 hover:opacity-100 hover:scale-105'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </button>
                    );
                  })}

                  <label
                    title="تحديد لون مخصص للخلفية"
                    aria-label="تحديد لون مخصص للخلفية"
                    data-theme-swatch="true"
                    data-keep-circle="true"
                    className={`relative h-7 px-2.5 rounded-xl flex items-center gap-1.5 text-[11px] font-bold transition cursor-pointer shrink-0 border ${
                      activeBackgroundTheme === 'custom'
                        ? isDarkMode
                          ? 'bg-slate-800 border-white text-white'
                          : 'bg-white border-slate-900 text-slate-900'
                        : isDarkMode
                        ? 'bg-slate-800/60 border-slate-700 text-slate-300'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    <input
                      type="color"
                      value={activeCustomBackgroundHex}
                      onChange={(e) => handleCustomBackgroundHexPick(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label="اختر لون الخلفية بحرية"
                    />
                    <span
                      data-theme-swatch="true"
                      data-keep-circle="true"
                      className="w-3.5 h-3.5 rounded-full border border-white/50 shrink-0 flex items-center justify-center"
                      style={{
                        background:
                          activeBackgroundTheme === 'custom'
                            ? activeCustomBackgroundHex
                            : 'conic-gradient(from 0deg, #38bdf8, #34d399, #fbbf24, #a78bfa, #fb7185, #38bdf8)',
                      }}
                    >
                      {activeBackgroundTheme === 'custom' && (
                        <Check
                          className="w-2.5 h-2.5 stroke-[3]"
                          style={{ color: getThemeContrastTextColor(activeCustomBackgroundHex) }}
                        />
                      )}
                    </span>
                    <Palette className="w-3 h-3 shrink-0" />
                    <span>اختر لون</span>
                  </label>
                </div>

                <span className="text-[11px] font-bold text-sky-500">({activeBackgroundOption.label})</span>
              </div>

              {/* 3. Border Radius & Dialect in Clean Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/30">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className={`text-xs sm:text-sm font-bold shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    شكل الحواف:
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRadiusSelect('rounded')}
                      aria-pressed={activeRadiusStyle === 'rounded'}
                      className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                        activeRadiusStyle === 'rounded'
                          ? isDarkMode
                            ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                            : 'bg-sky-50 border-sky-600 text-sky-700'
                          : isDarkMode
                          ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      <span data-radius-preview="rounded" className="w-3.5 h-3.5 border-2 border-current" />
                      <span>حواف منحنية</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRadiusSelect('sharp')}
                      aria-pressed={activeRadiusStyle === 'sharp'}
                      className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-bold transition cursor-pointer ${
                        activeRadiusStyle === 'sharp'
                          ? isDarkMode
                            ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                            : 'bg-sky-50 border-sky-600 text-sky-700'
                          : isDarkMode
                          ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      <span data-radius-preview="sharp" className="w-3.5 h-3.5 border-2 border-current" />
                      <span>حواف عادية</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className={`text-xs sm:text-sm font-bold shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    {t.footerDialectTitle}:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="اختيار اللهجة">
                    {DIALECT_OPTIONS.map((option) => {
                      const isSelected = dialect === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setDialect(option.id)}
                          aria-pressed={isSelected}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            isSelected
                              ? isDarkMode
                                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-600 text-emerald-700'
                              : isDarkMode
                              ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ================= ORGANIZED SEGMENTED NAVIGATION & SUPPORT BAR ================= */}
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
          className={`w-full rounded-2xl border p-2.5 sm:p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 transition-colors ${
            bgSurface
              ? ''
              : currentThemeColor === 'black'
              ? 'bg-[#20242c] border-white/12'
              : isDarkMode
              ? 'bg-[#0f1623] border-slate-800'
              : 'bg-white border-slate-200 shadow-xs'
          }`}
        >
          {/* Structured 4-Tab Segmented Track */}
          <nav
            aria-label={t.portalMainMenuTitle}
            className={`grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl border flex-1 ${
              bgSurface
                ? 'border-white/10 bg-black/10'
                : isDarkMode
                ? 'bg-[#0b1120] border-slate-800/80'
                : 'bg-slate-100/90 border-slate-200/80'
            }`}
          >
            {navigationTabs.map((tab) => {
              const isActive = activeListView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveListView(tab.id)}
                  data-active-menu-item={isActive ? 'true' : undefined}
                  data-bg-surface={bgSurface?.tone}
                  style={
                    !isActive && bgSurface
                      ? {
                          color: bgSurface.textPrimary,
                        }
                      : undefined
                  }
                  className={`px-3 py-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? `${tab.activeClass} shadow-xs`
                      : isDarkMode
                      ? 'border-transparent text-slate-400 hover:text-white hover:bg-white/5'
                      : 'border-transparent text-slate-600 hover:text-slate-950 hover:bg-white/70'
                  }`}
                >
                  <span className={`shrink-0 ${isActive ? tab.accentColor : 'opacity-80'}`}>
                    {tab.icon}
                  </span>
                  <span className="truncate">{tab.title}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`text-[11px] font-bold tabular-nums shrink-0 ${
                        isActive ? tab.accentColor : isDarkMode ? 'text-slate-500' : 'text-slate-500'
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Aligned Support & Direct Channels Group */}
          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            <a
              href={whatsappInquiryUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>تواصل واتساب</span>
            </a>

            <a
              href={telegramInquiryUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>تواصل تليجرام</span>
            </a>
          </div>
        </div>

        {/* ================= ACTIVATION SUCCESS BANNER ================= */}
        {activationBanner && (
          <div
            role="status"
            data-preserve-colors="true"
            className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white border border-emerald-400/60 flex flex-wrap items-center justify-between gap-3 shadow-lg animate-in fade-in duration-200"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center text-emerald-100 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-sm sm:text-base">
                  تم تفعيل دورتك بنجاح، انتقل للدورات المفعلة للدخول للكورس
                </div>
                <p className="text-xs text-emerald-100/90 mt-0.5 truncate">
                  الدورة المفعلة: <strong className="text-white">{activationBanner.courseTitle}</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeListView !== 'paid' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveListView('paid');
                    setActivationSuccessModal(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>الانتقال للدورات المفعلة</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setActivationBanner(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                aria-label="إغلاق الرسالة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ================= FULL-WIDTH CONTENT STAGE ================= */}
        <section className="flex-1 space-y-5">
          {/* 1. ENROLLED COURSES */}
          {activeListView === 'paid' && (
            <div className="space-y-4">
              {sortedCourses.length === 0 && paidCourses.length === 0 && isWaitingForCatalogDueToQuota && onRetryCatalogSync ? (
                <CatalogWaitingCard
                  isDarkMode={isDarkMode}
                  bgSurface={bgSurface}
                  primaryColor={waitingPrimaryColor}
                  logoUrl={systemSettings.logoUrl}
                  isRetrying={isRetryingCatalog}
                  onRetry={onRetryCatalogSync}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div>
                      <h3 className={`text-base sm:text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {t.coursesEnrolledTitle} ({paidCourses.length})
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        {t.portalEnrolledBannerSub}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-emerald-500">{t.portalAvailableTag}</span>
                  </div>

                  {paidCourses.length === 0 ? (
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
                      className={`p-10 sm:p-14 rounded-2xl border text-center space-y-5 ${
                        bgSurface
                          ? ''
                          : isDarkMode
                          ? 'bg-[#0f1623] border-slate-800 text-slate-300'
                          : 'bg-white border-slate-200 text-slate-700 shadow-sm'
                      }`}
                    >
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-600/15 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                        <Sparkles className="w-8 h-8" />
                      </div>

                      <div className="space-y-2 max-w-md mx-auto">
                        <div className="text-xs font-bold text-amber-400 flex items-center justify-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          <span>{t.portalEmptyBadge}</span>
                        </div>
                        <h4 className={`text-lg sm:text-xl font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                          {t.portalEmptyTitle}
                        </h4>
                        <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                          {t.portalEmptyDesc}
                        </p>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => setActiveListView('available')}
                          data-preserve-colors="true"
                          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition cursor-pointer"
                        >
                          <BrandLogo customLogoUrl={systemSettings.logoUrl} size="xs" primaryColor={activeTheme?.primary || '#2563eb'} />
                          <span>{t.portalEmptyBtn}</span>
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                      {paidCourses.map((course) => (
                        <MemoEnrolledCourseCard
                          key={course.id}
                          course={course}
                          isDarkMode={isDarkMode}
                          bgSurface={bgSurface}
                          enterBtnClass={enterBtnClass}
                          enterBtnStyle={enterBtnStyle}
                          enterCourseLabel={t.enterCourseBtn}
                          logoUrl={systemSettings.logoUrl}
                          primaryColor={activeTheme?.primary || '#2563eb'}
                          onSelectCourse={onSelectCourse}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 2. AVAILABLE COURSES */}
          {activeListView === 'available' && (
            <div className="space-y-4">
              {sortedCourses.length === 0 && isWaitingForCatalogDueToQuota && onRetryCatalogSync ? (
                <CatalogWaitingCard
                  isDarkMode={isDarkMode}
                  bgSurface={bgSurface}
                  primaryColor={waitingPrimaryColor}
                  logoUrl={systemSettings.logoUrl}
                  isRetrying={isRetryingCatalog}
                  onRetry={onRetryCatalogSync}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div>
                      <h3 className={`text-base sm:text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {t.coursesAvailableTitle} ({sortedCourses.length})
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        {t.portalAvailableBannerSub}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-blue-400">{t.portalBadge}</span>
                  </div>

                  {sortedCourses.length === 0 ? (
                    <div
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
                      className={`p-12 rounded-2xl border text-center space-y-2 ${
                        bgSurface
                          ? ''
                          : isDarkMode
                          ? 'bg-[#0f1623] border-slate-800 text-slate-400'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <BookOpen className="w-10 h-10 mx-auto text-slate-500 opacity-50" />
                      <p className="font-bold text-sm">لا توجد كورسات مضافة حالياً</p>
                      <p className="text-xs">سيقوم المشرف بإضافة وتحديث الدورات التعليمية قريباً.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                      {sortedCourses.map((course, idx) => (
                        <MemoAvailableCourseCard
                          key={course.id}
                          course={course}
                          idx={idx}
                          isEnrolled={enrolledCourseIdSet.has(course.id)}
                          isDarkMode={isDarkMode}
                          bgSurface={bgSurface}
                          enterBtnClass={enterBtnClass}
                          enterBtnStyle={enterBtnStyle}
                          courseCardTag={t.courseCardTag}
                          enterCourseBtn={t.enterCourseBtn}
                          activatePaidBtn={t.activatePaidBtn}
                          activateFreeBtn={t.activateFreeBtn}
                          logoUrl={systemSettings.logoUrl}
                          primaryColor={activeTheme?.primary || '#2563eb'}
                          onSelectCourseId={setSelectedCourseId}
                          onActivateClick={handleActivateClick}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 3. REGISTRATION STEPS */}
          {activeListView === 'steps' && (
            <div className="space-y-5">
              <div className="space-y-1">
                <div className={`text-[11px] font-bold ${isDarkMode ? 'text-[#38BDF8]' : 'text-blue-600'}`}>
                  دليل الاشتراك السريع
                </div>
                <h3 className={`text-lg sm:text-xl font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  خطوات التسجيل والتفعيل داخل منصة أقسام رعد
                </h3>
                <p className={`text-xs sm:text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                  دليل مبسّط لطريقة تفعيل الكورس المجاني والكورس المدفوع خلال دقائق
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                <div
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
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] text-slate-100'
                      : 'bg-white border-slate-200 shadow-sm text-slate-900'
                  }`}
                >
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r from-emerald-500/80 via-teal-400/60 to-transparent`} />
                    <div className="p-6 sm:p-7 space-y-6">
                      <div className={`flex items-center gap-3.5 pb-4 border-b ${isDarkMode ? 'border-[#1E3A5F]' : 'border-slate-200'}`}>
                        <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                          isDarkMode ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}>
                          <Sparkles className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                          <h4 className={`text-base sm:text-lg font-extrabold ${isDarkMode ? 'text-emerald-300' : 'text-emerald-800'}`}>
                            تفعيل الكورس المجاني
                          </h4>
                          <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                            بدء فوري وبدون أي رسوم مالية
                          </p>
                        </div>
                      </div>

                      <ol className="space-y-4">
                        {[
                          'اختر الكورس المجاني من تبويب «الكورسات المتاحة».',
                          'اضغط على زر «تفعيل مجاني» في بطاقة الكورس.',
                          'يتم فتح محتوى الكورس بالكامل فوراً مع الدروس والاختبارات التفاعلية.',
                          'ستجد الكورس دائماً ضمن «الكورسات المتفعلة» للعودة إليه في أي وقت.',
                        ].map((stepText, idx) => (
                          <li key={idx} className="flex items-start gap-3.5">
                            <span className={`w-7 h-7 rounded-xl border text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${
                              isDarkMode
                                ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}>
                              {idx + 1}
                            </span>
                            <p className={`text-xs sm:text-sm leading-relaxed pt-0.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                              {stepText}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  <div className={`px-6 pb-6 sm:px-7 sm:pb-7 pt-4 border-t ${isDarkMode ? 'border-[#1E3A5F]/60' : 'border-slate-100'}`}>
                    <button
                      type="button"
                      onClick={() => setActiveListView('available')}
                      data-preserve-colors="true"
                      className="w-full min-h-[46px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{t.portalBrowseAvailableBtn}</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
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
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] text-slate-100'
                      : 'bg-white border-slate-200 shadow-sm text-slate-900'
                  }`}
                >
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r from-amber-500/80 via-yellow-400/60 to-transparent`} />
                    <div className="p-6 sm:p-7 space-y-6">
                      <div className={`flex items-center gap-3.5 pb-4 border-b ${isDarkMode ? 'border-[#1E3A5F]' : 'border-slate-200'}`}>
                        <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                          isDarkMode ? 'bg-amber-500/12 border-amber-400/30 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}>
                          <CreditCard className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                          <h4 className={`text-base sm:text-lg font-extrabold ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                            تفعيل الكورس المدفوع (VIP)
                          </h4>
                          <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                            خطوات التحويل وتأكيد التفعيل مع المشرف
                          </p>
                        </div>
                      </div>

                      <ol className="space-y-4">
                        {[
                          'اختر الكورس المطلوب واضغط على «تفعيل والدفع» لعرض الرسوم.',
                          'اضغط على «الدفع الآن» لمعاينة وتكبير صور الحساب البنكي والآيبان.',
                          'قم بالتحويل عبر تطبيق البنك واحفظ صورة إشعار التحويل.',
                          'أرسل إشعار التحويل عبر الواتساب أو التليجرام للمشرف مباشرة.',
                          `يتم تفعيل الكورس لحسابك فوراً ليظهر في «${t.coursesEnrolledTitle}».`,
                        ].map((stepText, idx) => (
                          <li key={idx} className="flex items-start gap-3.5">
                            <span className={`w-7 h-7 rounded-xl border text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${
                              isDarkMode
                                ? 'bg-amber-500/12 border-amber-400/30 text-amber-300'
                                : 'bg-amber-50 border-amber-200 text-amber-700'
                            }`}>
                              {idx + 1}
                            </span>
                            <p className={`text-xs sm:text-sm leading-relaxed pt-0.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                              {stepText}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  <div className={`px-6 pb-6 sm:px-7 sm:pb-7 pt-4 border-t ${isDarkMode ? 'border-[#1E3A5F]/60' : 'border-slate-100'}`}>
                    <button
                      type="button"
                      onClick={() => setActiveListView('available')}
                      data-preserve-colors="true"
                      className="w-full min-h-[46px] px-5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{t.portalBrowsePaidBtn}</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. CONTACT US */}
          {activeListView === 'contact' && (
            <div className="space-y-5">
              <div className="space-y-1">
                <div className={`text-[11px] font-bold ${isDarkMode ? 'text-[#38BDF8]' : 'text-blue-600'}`}>
                  الدعم المباشر
                </div>
                <h3 className={`text-lg sm:text-xl font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  قنوات التواصل المباشرة مع المشرف
                </h3>
                <p className={`text-xs sm:text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                  للاستفسار، المساعدة، وتأكيد تفعيل اشتراكات المنصة بسرعة
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                <div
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
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] text-slate-100'
                      : 'bg-white border-slate-200 shadow-sm text-slate-900'
                  }`}
                >
                  <div>
                    <div className="h-1 w-full bg-gradient-to-r from-emerald-500/80 via-emerald-400/50 to-transparent" />
                    <div className="p-6 sm:p-7 space-y-4">
                      <div className="flex items-center gap-4">
                        <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
                          isDarkMode ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}>
                          <MessageCircle className="w-7 h-7" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className={`text-[11px] font-bold ${isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>
                            واتساب المشرف الرسمي
                          </div>
                          <h4 className={`text-lg font-extrabold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            تواصل عبر الواتساب
                          </h4>
                          <p className={`text-xs font-mono tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`} dir="ltr">
                            +{whatsappNum}
                          </p>
                        </div>
                      </div>
                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        للمساعدة الفورية، الاستفسار عن المناهج، وتأكيد تفعيل الكورسات بعد التحويل البنكي.
                      </p>
                    </div>
                  </div>

                  <div className={`px-6 pb-6 sm:px-7 sm:pb-7 pt-4 border-t space-y-2.5 ${isDarkMode ? 'border-[#1E3A5F]/60' : 'border-slate-100'}`}>
                    <a
                      href={whatsappInquiryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="w-full min-h-[46px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>فتح محادثة الواتساب الآن</span>
                    </a>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full min-h-[42px] px-4 rounded-2xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                        isDarkMode
                          ? 'bg-[#070B14]/80 hover:bg-slate-800/80 text-slate-200 border-[#1E3A5F]'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                      <span>إرسال إشعار تحويل عبر الواتساب</span>
                    </a>
                  </div>
                </div>

                <div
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
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-gradient-to-b from-[#0F1B33] to-[#0A1324] border-[#1E3A5F] text-slate-100'
                      : 'bg-white border-slate-200 shadow-sm text-slate-900'
                  }`}
                >
                  <div>
                    <div className="h-1 w-full bg-gradient-to-r from-[#38BDF8]/80 via-sky-400/50 to-transparent" />
                    <div className="p-6 sm:p-7 space-y-4">
                      <div className="flex items-center gap-4">
                        <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
                          isDarkMode ? 'bg-sky-500/12 border-sky-400/30 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-700'
                        }`}>
                          <Send className="w-7 h-7" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className={`text-[11px] font-bold ${isDarkMode ? 'text-sky-300' : 'text-sky-700'}`}>
                            تليجرام المشرف الرسمي
                          </div>
                          <h4 className={`text-lg font-extrabold truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                            تواصل عبر التليجرام
                          </h4>
                          <p className={`text-xs font-mono ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`} dir="ltr">
                            @{cleanTelegram}
                          </p>
                        </div>
                      </div>
                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                        للاستفسارات السريعة، إرسال إشعارات التحويل، ومتابعة آخر مستجدات وتحديثات المنصة.
                      </p>
                    </div>
                  </div>

                  <div className={`px-6 pb-6 sm:px-7 sm:pb-7 pt-4 border-t space-y-2.5 ${isDarkMode ? 'border-[#1E3A5F]/60' : 'border-slate-100'}`}>
                    <a
                      href={telegramInquiryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="w-full min-h-[46px] px-4 rounded-2xl bg-[#1D4ED8] hover:bg-blue-600 text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>فتح محادثة التليجرام الآن</span>
                    </a>
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full min-h-[42px] px-4 rounded-2xl border text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                        isDarkMode
                          ? 'bg-[#070B14]/80 hover:bg-slate-800/80 text-slate-200 border-[#1E3A5F]'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5 text-sky-400" />
                      <span>إرسال إشعار تحويل عبر التليجرام</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* ================= PLATFORM FOOTER ================= */}
      <div data-transparent-overlay="true" className="relative z-10">
        <PlatformFooter
          isDarkMode={isDarkMode}
          systemSettings={systemSettings}
          backgroundTheme={activeBackgroundTheme}
          customBackgroundHex={activeCustomBackgroundHex}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
          onNavigateHome={() => navigateTo('/', { scrollTop: true })}
          onNavigateCourses={() => navigateTo(getCoursesRoutePath('available'), { scrollTop: true })}
          onNavigateHowToUse={() => navigateTo(getCoursesRoutePath('steps'), { scrollTop: true })}
          onNavigateSupport={() => navigateTo(getCoursesRoutePath('contact'), { scrollTop: true })}
        />
        <span className="sr-only" onClick={handleSecretWordClick} aria-hidden="true">
          محفوظة
        </span>
      </div>

      {/* ================= FULL-SCREEN PAYMENT FLOW ================= */}
      {isPriceModalOpen && selectedCourse && (
        <div
          className={`fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#080c14] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
          }`}
          dir="rtl"
        >
          <header
            className={`relative z-10 px-4 sm:px-8 h-16 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDarkMode ? 'border-slate-800 bg-[#0b1120]/95' : 'border-slate-200 bg-white/95'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className={`text-[11px] font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                  {isPaymentStepOpen ? 'الخطوة 2: الدفع والتحويل البنكي' : 'الخطوة 1: تفاصيل السعر والتفعيل'}
                </div>
                <h3 className={`text-sm sm:text-lg font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  {selectedCourse.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsPriceModalOpen(false);
                setIsPaymentStepOpen(false);
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
            >
              <X className="w-4 h-4" />
              <span>إغلاق</span>
            </button>
          </header>

          <main className="relative z-10 flex-1 overflow-y-auto p-4 sm:p-8 flex items-center justify-center">
            <div className="w-full max-w-4xl my-auto">
              {!isPaymentStepOpen ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <div
                    className={`lg:col-span-5 p-6 sm:p-8 rounded-2xl border flex flex-col items-center justify-center text-center space-y-4 ${
                      isDarkMode
                        ? 'bg-[#0f1623] border-amber-500/35'
                        : 'bg-white border-amber-300 shadow-sm'
                    }`}
                  >
                    <span className={`text-xs font-bold ${isDarkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                      قيمة ورسوم الاشتراك
                    </span>
                    <div className={`text-4xl sm:text-5xl font-bold tracking-tight tabular-nums ${isDarkMode ? 'text-amber-400' : 'text-amber-600'}`}>
                      {selectedCourse.price || '150 ريال سعودي'}
                    </div>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                      اشتراك كامل يشمل جميع المحاضرات المصورة وبنوك الأسئلة والاختبارات المحاكية ومتابعة النتائج.
                    </p>
                  </div>

                  <div
                    className={`lg:col-span-7 p-6 sm:p-8 rounded-2xl border flex flex-col justify-between space-y-6 ${
                      isDarkMode
                        ? 'bg-[#0f1623] border-slate-800 text-slate-100'
                        : 'bg-white border-slate-200 text-slate-900 shadow-sm'
                    }`}
                  >
                    <div className="space-y-4">
                      <h5 className={`text-base sm:text-lg font-bold flex items-center gap-2 ${isDarkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                        <Sparkles className="w-5 h-5" />
                        <span>ماذا ستحصل عليه بعد التفعيل؟</span>
                      </h5>
                      <ul className={`space-y-3 text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>فتح فوري لجميع أقسام ومصادر هذا المسار التأسيسية والمتقدمة.</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>إتاحة جميع الاختبارات بنظام نمر ونظام المنصة مع حفظ محاولاتك وتفاصيل نتائجك.</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>ربط دائم بحسابك الحالي؛ ليظهر الاشتراك مباشرة ضمن قسم «الكورسات المتفعلة».</span>
                        </li>
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPaymentStepOpen(true)}
                      data-preserve-colors="true"
                      className="w-full py-4 px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm sm:text-base transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-5 h-5" />
                      <span>الدفع الآن وعرض بيانات التحويل</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`p-5 sm:p-8 rounded-2xl border space-y-6 ${
                    isDarkMode
                      ? 'bg-[#0f1623] border-slate-800 text-slate-100'
                      : 'bg-white border-slate-200 text-slate-900 shadow-sm'
                  }`}
                >
                  <div className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div>
                      <h4 className={`text-base sm:text-lg font-bold ${isDarkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                        بيانات التحويل ورقم الحساب البنكي
                      </h4>
                      <p className={`text-xs sm:text-sm mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        قم بالتحويل عبر أحد الحسابين أدناه ثم أرسل الإشعار لتفعيل اشتراكك فوراً
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPaymentStepOpen(false)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isDarkMode
                          ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>الرجوع لتفاصيل السعر</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <span className={`text-xs sm:text-sm font-bold block ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                      صور الحساب البنكي ورقم الآيبان (اضغط على الصورة للتكبير):
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div
                        onClick={() => {
                          if (selectedCourse.bankAccountImage1) {
                            setZoomedImage(selectedCourse.bankAccountImage1);
                          }
                        }}
                        className={`group relative rounded-xl overflow-hidden border aspect-video flex items-center justify-center cursor-pointer transition ${
                          isDarkMode
                            ? 'border-amber-500/40 bg-slate-900 hover:border-amber-400'
                            : 'border-amber-300 bg-slate-50 hover:border-amber-500'
                        }`}
                      >
                        {selectedCourse.bankAccountImage1 ? (
                          <img
                            src={selectedCourse.bankAccountImage1}
                            referrerPolicy="no-referrer"
                            onError={(ev) => {
                              const imgEl = ev.currentTarget;
                              if (imgEl.dataset.proxyTried === '1') return;
                              const proxyUrl = getImageProxyUrl(selectedCourse.bankAccountImage1);
                              if (proxyUrl) {
                                imgEl.dataset.proxyTried = '1';
                                imgEl.src = proxyUrl;
                              }
                            }}
                            alt="صورة رقم الحساب 1"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className={`text-center p-4 space-y-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            <CreditCard className="w-8 h-8 mx-auto text-amber-500" />
                            <span className="text-xs font-bold block">صورة الحساب البنكي 1</span>
                          </div>
                        )}
                        <span
                          data-preserve-colors="true"
                          className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/80 text-[11px] text-amber-300 font-bold flex items-center gap-1"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>تكبير</span>
                        </span>
                      </div>

                      <div
                        onClick={() => {
                          if (selectedCourse.bankAccountImage2) {
                            setZoomedImage(selectedCourse.bankAccountImage2);
                          }
                        }}
                        className={`group relative rounded-xl overflow-hidden border aspect-video flex items-center justify-center cursor-pointer transition ${
                          isDarkMode
                            ? 'border-amber-500/40 bg-slate-900 hover:border-amber-400'
                            : 'border-amber-300 bg-slate-50 hover:border-amber-500'
                        }`}
                      >
                        {selectedCourse.bankAccountImage2 ? (
                          <img
                            src={selectedCourse.bankAccountImage2}
                            referrerPolicy="no-referrer"
                            onError={(ev) => {
                              const imgEl = ev.currentTarget;
                              if (imgEl.dataset.proxyTried === '1') return;
                              const proxyUrl = getImageProxyUrl(selectedCourse.bankAccountImage2);
                              if (proxyUrl) {
                                imgEl.dataset.proxyTried = '1';
                                imgEl.src = proxyUrl;
                              }
                            }}
                            alt="صورة رقم الحساب 2"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className={`text-center p-4 space-y-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                            <CreditCard className="w-8 h-8 mx-auto text-amber-500" />
                            <span className="text-xs font-bold block">صورة الحساب البنكي 2</span>
                          </div>
                        )}
                        <span
                          data-preserve-colors="true"
                          className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/80 text-[11px] text-amber-300 font-bold flex items-center gap-1"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>تكبير</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`p-4 sm:p-5 rounded-xl border space-y-1.5 ${
                      isDarkMode
                        ? 'bg-amber-950/30 border-amber-500/40 text-amber-100'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <span className={`text-xs font-bold flex items-center gap-1.5 ${isDarkMode ? 'text-amber-400' : 'text-amber-800'}`}>
                      <MessageCircle className="w-4 h-4" />
                      <span>تعليمات ورسالة التحويل:</span>
                    </span>
                    <p className="text-xs sm:text-sm font-medium leading-relaxed">
                      {selectedCourse.paymentMessage ||
                        'الرجاء التحويل إلى أحد الحسابين الموضحين في الصورتين أعلاه، ثم إرسال إشعار التحويل عبر الواتساب لتفعيل الكورس فوراً.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>إرسال إشعار التحويل عبر الواتساب</span>
                    </a>

                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="py-3.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>إرسال إشعار التحويل عبر التليجرام</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {/* ================= IMAGE ZOOM LIGHTBOX ================= */}
      {zoomedImage && (
        <div
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-[99999] bg-black/95 flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute top-3 left-3 z-10 p-2 rounded-xl bg-black/70 hover:bg-black text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImage}
              referrerPolicy="no-referrer"
              onError={(ev) => {
                const imgEl = ev.currentTarget;
                if (imgEl.dataset.proxyTried === '1') return;
                const proxyUrl = getImageProxyUrl(zoomedImage);
                if (proxyUrl) {
                  imgEl.dataset.proxyTried = '1';
                  imgEl.src = proxyUrl;
                }
              }}
              alt="صورة الحساب المكبرة"
              loading="lazy"
              decoding="async"
              className="max-w-full max-h-[85vh] object-contain"
            />
          </div>
        </div>
      )}

      {/* ================= COURSE ACTIVATION SUCCESS MODAL ================= */}
      {activationSuccessModal && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setActivationSuccessModal(null)}
          dir="rtl"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-6 sm:p-7 shadow-2xl text-center space-y-5 relative ${
              isDarkMode
                ? 'bg-[#0f1623] border-emerald-500/40 text-white'
                : 'bg-white border-emerald-200 text-slate-900'
            }`}
          >
            <button
              type="button"
              onClick={() => setActivationSuccessModal(null)}
              className={`absolute top-4 left-4 p-2 rounded-xl transition cursor-pointer ${
                isDarkMode ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-2">
              <h3 className="text-lg sm:text-xl font-extrabold leading-snug">
                تم تفعيل دورتك بنجاح، انتقل للدورات المفعلة للدخول للكورس
              </h3>
              <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                تمت إضافة دورة <strong className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>{activationSuccessModal.courseTitle}</strong> إلى حسابك وستبقى محفوظة في قائمة الدورات المفعلة.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => {
                  setActivationSuccessModal(null);
                  setActiveListView('paid');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>الانتقال للدورات المفعلة</span>
              </button>
              <button
                type="button"
                onClick={() => setActivationSuccessModal(null)}
                className={`py-3 px-5 rounded-xl border font-bold text-xs sm:text-sm transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                }`}
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= CERTIFICATE MODAL ================= */}
      {currentUser.certificateIssued && (
        <CertificateModal
          isOpen={showCertificateModal}
          onClose={() => setShowCertificateModal(false)}
          certificate={currentUser.certificateIssued}
          logoUrl={systemSettings.logoUrl}
          primaryColor={systemSettings.activeTheme?.primary || '#2563eb'}
        />
      )}
    </div>
  );
};
