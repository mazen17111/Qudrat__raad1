import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BookOpen,
  Lock,
  Unlock,
  CheckCircle2,
  Sparkles,
  CreditCard,
  MessageCircle,
  ArrowRight,
  LogOut,
  Sun,
  Moon,
  ChevronLeft,
  ShieldCheck,
  Zap,
  ExternalLink,
  ZoomIn,
  X,
  Copy,
  Check,
  Award,
  Send,
  Phone,
  AlertTriangle,
  Crown,
  Pause,
  Palette,
  Edit3,
} from 'lucide-react';
import { StudentUser, CourseItem, SystemSettings, CourseThemeColor } from '../types';
import { BrandLogo } from './BrandLogo';
import { CertificateModal } from './CertificateModal';
import { PlatformFooter } from './PlatformFooter';
import { StudentProfileDropdown } from './StudentProfileDropdown';
import { StudentAvatar } from './StudentAvatar';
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
import {
  CoursesListView,
  canGoBackInApp,
  getCoursesRoutePath,
  navigateBack,
  navigateTo,
  useAppRoute,
} from '../utils/appRouter';

interface CoursesPortalProps {
  currentUser: StudentUser;
  courses: CourseItem[];
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  onSelectCourse: (course: CourseItem) => void;
  onLogout: () => void;
  onEditDisplayName?: () => void;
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
}

const CourseCoverImage: React.FC<{
  imageUrl?: string;
  title: string;
  variant: 'enrolled' | 'available';
}> = ({ imageUrl, title, variant }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (imageUrl && !failed) {
    return (
      <img
        key={imageUrl}
        src={imageUrl}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
        loading="eager"
        decoding="async"
      />
    );
  }

  return variant === 'enrolled' ? (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 text-emerald-400">
      <Award className="w-16 h-16" />
    </div>
  ) : (
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 text-indigo-400">
      <BookOpen className="w-16 h-16" />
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
  onSelectCourse: (course: CourseItem) => void;
}>(({ course, isDarkMode, bgSurface, enterBtnClass, enterBtnStyle, enterCourseLabel, onSelectCourse }) => (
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
    className={`raad-card-interactive rounded-3xl p-5 sm:p-6 border-2 flex flex-col justify-between gap-5 shadow-lg ${
      bgSurface
        ? ''
        : isDarkMode
        ? 'bg-slate-900/95 border-emerald-500/40 hover:border-emerald-400'
        : 'bg-white border-emerald-500/40 hover:border-emerald-500 shadow-sm'
    }`}
  >
    <div className="w-full aspect-video rounded-2xl overflow-hidden bg-slate-800 border border-slate-700/80 shrink-0 relative group shadow-inner">
      <CourseCoverImage imageUrl={course.imageUrl} title={course.title} variant="enrolled" />

      <span className="absolute top-3 right-3 px-3 py-1 rounded-xl bg-emerald-950/95 text-emerald-300 border border-emerald-500/40 text-xs font-black shadow-md">
        مفعل لديك ✓
      </span>
    </div>

    <div className="space-y-2 min-w-0 flex-1">
      <h4 className={`text-base sm:text-lg md:text-xl font-black line-clamp-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
        {course.title}
      </h4>
      {course.description && (
        <p className="text-xs sm:text-sm text-slate-400 line-clamp-2 leading-relaxed">
          {course.description}
        </p>
      )}
    </div>

    <button
      type="button"
      onClick={() => onSelectCourse(course)}
      style={enterBtnStyle}
      className={`w-full py-3.5 sm:py-4 px-4 rounded-2xl font-black text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer ${enterBtnClass}`}
    >
      <Zap className="w-4 h-4" />
      <span>{enterCourseLabel}</span>
    </button>
  </div>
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
  onSelectCourseId,
  onActivateClick,
}) => (
  <div
    onClick={() => onSelectCourseId(course.id)}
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
    className={`raad-card-interactive rounded-3xl p-5 sm:p-6 border-2 flex flex-col justify-between gap-5 shadow-lg ${
      bgSurface
        ? ''
        : isEnrolled
        ? isDarkMode
          ? 'bg-slate-900/95 border-emerald-500/50 hover:border-emerald-400'
          : 'bg-white border-emerald-500/50 hover:border-emerald-600'
        : course.isLocked
        ? isDarkMode
          ? 'bg-slate-900/95 border-slate-800 hover:border-amber-500/50'
          : 'bg-white border-slate-200 hover:border-amber-400 shadow-sm'
        : isDarkMode
        ? 'bg-slate-900/95 border-slate-800 hover:border-blue-500/50'
        : 'bg-white border-slate-200 hover:border-blue-400 shadow-sm'
    }`}
  >
    <div className="w-full aspect-video rounded-2xl overflow-hidden bg-slate-800 border border-slate-700/80 shrink-0 relative group shadow-inner">
      <CourseCoverImage imageUrl={course.imageUrl} title={course.title} variant="available" />

      <div
        className={`absolute top-3 right-3 px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md ${
          course.isLocked
            ? 'bg-amber-950/95 text-amber-300 border border-amber-500/40'
            : 'bg-emerald-950/95 text-emerald-300 border border-emerald-500/40'
        }`}
      >
        {course.isLocked ? (
          <>
            <Lock className="w-3.5 h-3.5" />
            <span>{course.price || 'مدفوع'}</span>
          </>
        ) : (
          <>
            <Sparkles className="w-3.5 h-3.5" />
            <span>مجاني</span>
          </>
        )}
      </div>

      {isEnrolled && (
        <span className="absolute bottom-3 right-3 px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black shadow-md">
          مفعل لديك ✓
        </span>
      )}
    </div>

    <div className="space-y-2 min-w-0 flex-1">
      <span className="text-xs font-black text-blue-400 block">{courseCardTag} #{idx + 1}</span>
      <h4 className={`text-base sm:text-lg md:text-xl font-black line-clamp-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
        {course.title}
      </h4>
      {course.description && (
        <p className="text-xs sm:text-sm text-slate-400 line-clamp-2 leading-relaxed">
          {course.description}
        </p>
      )}
    </div>

    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onActivateClick(course);
      }}
      style={isEnrolled ? enterBtnStyle : undefined}
      className={`w-full py-3.5 sm:py-4 px-4 rounded-2xl text-white font-black text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2 cursor-pointer ${
        isEnrolled
          ? enterBtnClass
          : course.isLocked
          ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 shadow-amber-600/25'
          : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/25'
      }`}
    >
      {isEnrolled ? (
        <>
          <Zap className="w-4 h-4" />
          <span>{enterCourseBtn}</span>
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
}) => {
  const { dialect, setDialect, t } = useDialect();
  // Sort courses by order
  const sortedCourses = useMemo(() => {
    return [...courses].sort((a, b) => (a.order || 0) - (b.order || 0));
  }, [courses]);

  const enrolledCourseIdSet = useMemo(
    () => new Set(currentUser.enrolledCourseIds || []),
    [currentUser.enrolledCourseIds]
  );

  // Enrolled / Paid courses for this student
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

  // Selected course for preview (defaults to first course)
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    if (sortedCourses.length > 0) return sortedCourses[0].id;
    return '';
  });

  const route = useAppRoute();

  // Track active list filter view synced with URL route (/courses, /courses/available, /courses/steps, /courses/contact)
  const activeListView: CoursesListView = route.kind === 'courses' ? route.listView : 'paid';
  const setActiveListView = useCallback((view: CoursesListView) => {
    navigateTo(getCoursesRoutePath(view));
  }, []);

  const selectedCourse = useMemo(() => {
    return sortedCourses.find((c) => c.id === selectedCourseId) || sortedCourses[0] || null;
  }, [sortedCourses, selectedCourseId]);

  // Modal states for locked course payment flow
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
  const [isPaymentStepOpen, setIsPaymentStepOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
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
    loadSavedBorderRadiusStyle()
  );
  const [localBackgroundTheme, setLocalBackgroundTheme] = useState<PortalBackgroundTheme>(() =>
    loadSavedBackgroundTheme(currentUser?.id)
  );
  const [localCustomBackgroundHex, setLocalCustomBackgroundHex] = useState<string>(() =>
    loadSavedCustomBackgroundHex(currentUser?.id)
  );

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
    const applied = saveAndApplyBorderRadiusStyle(style);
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

  const isSelectedEnrolled = useMemo(() => {
    if (!selectedCourse) return false;
    return (currentUser.enrolledCourseIds || []).includes(selectedCourse.id);
  }, [selectedCourse, currentUser.enrolledCourseIds]);

  // Handle "تفعيل الآن" click on any course
  const handleActivateClick = useCallback((course: CourseItem) => {
    setSelectedCourseId(course.id);
    if (enrolledCourseIdSet.has(course.id)) {
      onSelectCourse(course);
      return;
    }

    if (!course.isLocked) {
      // Free / Open Course -> Immediate activation & enter!
      setIsActivating(true);
      onActivateCourse(course.id).then(() => {
        setIsActivating(false);
        onSelectCourse(course);
      }).catch(() => {
        setIsActivating(false);
        onSelectCourse(course);
      });
    } else {
      // Locked Course -> Show Price Details Modal first
      setIsPriceModalOpen(true);
      setIsPaymentStepOpen(false);
    }
  }, [enrolledCourseIdSet, onSelectCourse, onActivateCourse]);

  const handleConfirmPayAndActivate = async () => {
    if (!selectedCourse) return;
    setIsActivating(true);
    try {
      await onActivateCourse(selectedCourse.id);
      setIsPriceModalOpen(false);
      setIsPaymentStepOpen(false);
      onSelectCourse(selectedCourse);
    } catch (e) {
      console.error('Error activating course:', e);
    } finally {
      setIsActivating(false);
    }
  };

  const activeTheme = useMemo(
    () => getEffectiveCourseTheme(currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex),
    [currentThemeColor, systemSettings.activeTheme, activeCustomThemeHex]
  );
  const whatsappNum = (systemSettings.whatsappNumber || '966500000000').trim();
  const cleanTelegram = (systemSettings.telegramUsername || '@raad_aksam').replace(/^@/, '').trim();

  // Supervisor direct links
  const whatsappInquiryUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(
    `السلام عليكم ورحمة الله، أستفسر بخصوص التسجيل في دورات منصة أقسام رعد التعليمية - الطالب: ${currentUser.name}`
  )}`;
  const telegramInquiryUrl = `https://t.me/${cleanTelegram}`;

  // Course payment / transfer confirmation links
  const whatsappUrl = selectedCourse
    ? `https://wa.me/${whatsappNum}?text=${encodeURIComponent(
        `السلام عليكم ورحمة الله، أرغب في تأكيد تحويل رسوم الاشتراك في ${selectedCourse.title} - الطالب: ${currentUser.name} - الإيميل: ${currentUser.email}`
      )}`
    : `https://wa.me/${whatsappNum}`;

  const telegramUrl = `https://t.me/${cleanTelegram}`;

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

      {/* ================= TOP HEADER ================= */}
      <header
        data-bg-surface={bgSurface?.tone}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.barBg,
                borderColor: bgSurface.barBorder,
                color: bgSurface.textPrimary,
                backdropFilter: 'blur(14px)',
              }
            : undefined
        }
        className={`sticky top-0 z-40 px-2.5 sm:px-6 md:px-8 py-2.5 sm:py-3.5 border-b flex items-center justify-between gap-2 sm:gap-3 shadow-md transition-colors ${
          bgSurface
            ? ''
            : currentThemeColor === 'black'
            ? 'bg-[#232730] border-white/15'
            : isDarkMode
            ? 'bg-slate-900/95 backdrop-blur-md border-slate-800'
            : 'bg-white/95 backdrop-blur-md border-slate-200'
        }`}
      >
        {/* Brand: Completely normal text, no pointer or button hover */}
        <div className="flex items-center gap-2 sm:gap-3.5 cursor-default select-none min-w-0">
          <BrandLogo
            customLogoUrl={systemSettings.logoUrl}
            size="md"
            primaryColor={activeTheme?.primary || '#2563eb'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h1 className={`text-sm sm:text-base md:text-lg font-black tracking-tight cursor-default truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                {t.portalTitle}
              </h1>
              <span
                className="hidden sm:inline-block text-[10px] sm:text-xs px-2 py-0.5 rounded-full font-black uppercase tracking-wider shrink-0"
                style={{
                  backgroundColor: `${activeTheme?.primary || '#2563eb'}20`,
                  color: activeTheme?.accent || '#38bdf8',
                }}
              >
                {t.portalBadge}
              </span>
            </div>
            <p className={`text-[11px] font-bold truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {t.welcomeShort} <strong className={isDarkMode ? 'text-white' : 'text-slate-950'}>{currentUser.name}</strong>
            </p>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {(canGoBackInApp() || route.pathname !== '/') && (
            <button
              type="button"
              onClick={() => navigateBack('/')}
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuItemBg,
                      borderColor: bgSurface.menuBorder,
                      color: bgSurface.textPrimary,
                    }
                  : undefined
              }
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                bgSurface
                  ? 'hover:opacity-90'
                  : isDarkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100 shadow-xs'
              }`}
              title="رجوع خطوة للخلف"
            >
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">رجوع</span>
            </button>
          )}

          {/* Quick Enrolled Courses Counter Badge */}
          <div
            onClick={() => setActiveListView('paid')}
            className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black cursor-pointer transition ${
              paidCourses.length > 0
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                : isDarkMode
                ? 'bg-slate-800/60 border-slate-700 text-slate-400'
                : 'bg-slate-100 border-slate-300 text-slate-700'
            }`}
          >
            <Award className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.myEnrolledCoursesLabel}: {paidCourses.length}</span>
          </div>

          {/* Certificate Header Button if issued */}
          {currentUser.certificateIssued && (
            <button
              type="button"
              onClick={() => setShowCertificateModal(true)}
              className="flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl border border-amber-400 bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-300 text-[11px] sm:text-xs font-black shadow-md transition hover:scale-105 cursor-pointer"
              title="عرض وطباعة شهادتي المعتمدة"
            >
              <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>شهادتي</span>
            </button>
          )}

          {/* Theme Toggle */}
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
                  : 'text-slate-800 shadow-sm'
                : isDarkMode
                ? 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-slate-700'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100 shadow-sm'
            }`}
            title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Student Profile Dropdown (عند الضغط يجد حسابي، تسجيل خروج، ودوائر الألوان) */}
          <StudentProfileDropdown
            currentUser={currentUser}
            onLogout={onLogout}
            onNavigateToCourses={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onEditDisplayName={onEditDisplayName}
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

      {/* ================= MAIN VIEWPORT CONTAINER ================= */}
      <main
        data-portal-main="true"
        className="relative z-10 flex-1 max-w-[1750px] w-full mx-auto p-3 sm:p-4 md:p-5 flex flex-col gap-3 sm:gap-4"
      >
        {/* ================= 2. COUNTER PAUSED BANNER ================= */}
        {currentUser.isCounterPaused && (
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-purple-700/90 via-indigo-700/90 to-purple-800/90 text-white shadow-xl shadow-purple-700/20 border-2 border-purple-400 flex flex-wrap items-center justify-between gap-4 animate-in fade-in duration-200">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-purple-950/50 border border-purple-300/40 flex items-center justify-center text-purple-200 shrink-0 shadow-inner">
                <Pause className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-black text-sm sm:text-base">
                    تم قفل وتجميد العداد مؤقتاً ⏸️
                  </span>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-black/40 font-bold border border-purple-300/40">
                    الأيام محفوظة بالكامل
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-purple-100 font-bold mt-1">
                  أيام اشتراكك المتبقية (<strong className="text-white">{currentUser.pausedRemainingDays || 0} يوم</strong>) محفوظة بالكامل ولن تنقص، وسيتم استئناف العداد وإرجاعه بواسطة المشرف.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ================= 3. VIP GOLDEN BANNER ================= */}
        {currentUser.isVip && (
          <div className="p-3.5 sm:p-4.5 rounded-2xl bg-gradient-to-r from-yellow-600 via-amber-600 to-yellow-700 text-white shadow-xl shadow-yellow-600/20 border-2 border-yellow-300 flex items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-black/35 flex items-center justify-center text-yellow-300 shrink-0 shadow-inner">
                <Crown className="w-6 h-6 fill-yellow-400" />
              </div>
              <div>
                <h4 className="font-black text-xs sm:text-sm flex items-center gap-2">
                  <span>عضوية VIP ماسية ملكية 👑</span>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-black/35 text-yellow-200 font-bold">
                    وصول شامل دائم بدون قيود
                  </span>
                </h4>
                <p className="text-[11px] sm:text-xs text-yellow-100 font-medium mt-0.5">
                  مرحباً بك يا <strong className="text-white">{currentUser.name}</strong>! حسابك يتمتع بكامل ميزات المنصة المفتوحة دائماً.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ================= CUSTOM RED MESSAGE FOR THIS STUDENT ================= */}
        {/* "ويمكنني كتابة رسالة مخصصة لكل طالب تظهر له باللون الاحمر" */}
        {currentUser.customRedMessage && currentUser.customRedMessage.trim() !== '' && currentUser.isRedMessageActive !== false && (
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
        )}

        {/* ================= OFFICIAL CERTIFICATE ANNOUNCEMENT BANNER ================= */}
        {/* "ويمكنني اصدار شهادة لكل طالب بالاسم المسجل في المنصة ويكون تصميم الشهادة شيك جدا وفيه شعاري المرفوع وتوقيه باسمي وباسم المنصة" */}
        {currentUser.certificateIssued && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 text-white shadow-xl shadow-amber-600/25 border-2 border-yellow-300/80 flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-black/30 flex items-center justify-center text-amber-200 shrink-0 text-xl shadow-inner">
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
              onClick={() => setShowCertificateModal(true)}
              className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-amber-300 hover:text-amber-200 font-black text-xs border border-amber-400/60 shadow-lg shadow-black/40 transition flex items-center gap-2 cursor-pointer transform hover:scale-105"
            >
              <Award className="w-4 h-4 text-amber-400" />
              <span>عرض وطباعة شهادتي 🖨️</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 sm:gap-3 w-full -mb-1">
          <a
            href={whatsappInquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] sm:text-xs shadow-md transition cursor-pointer hover:scale-[1.02] active:scale-95 text-center"
          >
            <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">الاستفسارات عبر الواتس 📱</span>
          </a>
          <a
            href={telegramInquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-[11px] sm:text-xs shadow-md transition cursor-pointer hover:scale-[1.02] active:scale-95 text-center"
          >
            <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">الاستفسارات عبر التليجرام ✈️</span>
          </a>
        </div>

        {/* ================= مستطيل الطالب الطويل بالعرض: الصورة + مرحباً واسم الطالب + الألوان المتاحة + شكل الحواف ================= */}
        <section
          aria-label="ترحيب الطالب وتخصيص مظهر المنصة"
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
          className={`w-full rounded-2xl border px-3.5 py-3 sm:px-6 sm:py-4 shadow-md transition-colors flex flex-col gap-3 ${
            bgSurface
              ? ''
              : currentThemeColor === 'black'
              ? 'bg-[#232730] border-white/15 text-slate-100'
              : isDarkMode
              ? 'bg-slate-900/95 border-slate-800 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {/* 1. صورة الطالب + مرحباً واسم الطالب */}
          <div className="flex items-center gap-3.5 sm:gap-4">
            <StudentAvatar
              photoUrl={currentUser?.photoUrl}
              avatarUrl={currentUser?.avatarUrl}
              name={currentUser?.name}
              sizeClass="w-14 h-14 sm:w-16 sm:h-16"
              ringClass="ring-2 ring-sky-500/50"
              textClass="text-xl sm:text-2xl"
            />

            <div className="min-w-0 flex-1 text-right flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2
                  className={`text-lg sm:text-xl md:text-2xl font-black tracking-tight leading-snug truncate ${
                    isDarkMode || currentThemeColor === 'black' ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {t.welcomeGreeting} {currentUser?.name || 'طالب رعد'}
                </h2>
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
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black transition cursor-pointer ${
                      bgSurface
                        ? 'hover:opacity-90'
                        : isDarkMode || currentThemeColor === 'black'
                        ? 'bg-slate-800/80 border-slate-700 text-sky-300 hover:bg-slate-800'
                        : 'bg-slate-100 border-slate-300 text-sky-700 hover:bg-slate-200'
                    }`}
                    title="تعديل الاسم الظاهر على حسابك"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>تعديل الاسم</span>
                  </button>
                )}
                {currentUser?.telegramUsername && (
                  <span className="text-xs sm:text-sm font-bold text-sky-500 truncate" dir="ltr">
                    @{currentUser.telegramUsername}
                  </span>
                )}
              </div>
              {currentUser?.email && (
                <p
                  className={`text-xs sm:text-sm font-bold truncate ${
                    isDarkMode || currentThemeColor === 'black' ? 'text-slate-400' : 'text-slate-600'
                  }`}
                  dir="ltr"
                >
                  {currentUser.email}
                </p>
              )}
            </div>
          </div>

          {/* فاصل */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`border-t ${
              bgSurface
                ? ''
                : currentThemeColor === 'black'
                ? 'border-white/15'
                : isDarkMode
                ? 'border-slate-800'
                : 'border-slate-200'
            }`}
          />

          {/* 2. الألوان المتاحة مرصوصة جنب بعض */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 text-right">
            <span
              className={`text-sm sm:text-base font-black shrink-0 ${
                isDarkMode || currentThemeColor === 'black' ? 'text-slate-200' : 'text-slate-800'
              }`}
            >
              الألوان المتاحة:
            </span>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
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
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-transform cursor-pointer shrink-0 ${
                      option.circleClass
                    } ${
                      isSelected
                        ? isDarkMode || currentThemeColor === 'black'
                          ? 'ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110 shadow-md'
                          : 'ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110 shadow-md'
                        : 'opacity-85 hover:opacity-100 hover:scale-105'
                    }`}
                  >
                    {isSelected && (
                      <Check className="w-4 h-4 text-white stroke-[3] drop-shadow-sm" />
                    )}
                  </button>
                );
              })}
              {/* اختيار لون مخصص حر للمنصة */}
              <label
                title="تحديد لون مخصص للمنصة من اختيارك"
                aria-label="تحديد لون مخصص للمنصة"
                data-theme-swatch="true"
                data-keep-circle="true"
                style={
                  bgSurface
                    ? {
                        backgroundColor:
                          currentThemeColor === 'custom'
                            ? bgSurface.menuElevatedBg
                            : bgSurface.menuItemBg,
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
                className={`relative h-8 sm:h-9 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] sm:text-xs font-black transition cursor-pointer shrink-0 border whitespace-nowrap ${
                  bgSurface
                    ? currentThemeColor === 'custom'
                      ? bgSurface.tone === 'dark'
                        ? 'ring-2 ring-white/40 shadow-md'
                        : 'ring-2 ring-slate-900/25 shadow-sm'
                      : 'hover:opacity-90'
                    : currentThemeColor === 'custom'
                    ? isDarkMode
                      ? 'bg-slate-800 border-white text-white ring-2 ring-white/40 shadow-md'
                      : 'bg-slate-100 border-slate-900 text-slate-900 ring-2 ring-slate-900/25 shadow-sm'
                    : isDarkMode || currentThemeColor === 'black'
                    ? 'bg-slate-800/70 border-slate-600/80 text-slate-200 hover:bg-slate-800 hover:border-slate-400'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100 hover:border-slate-500'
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
                  className="w-4 h-4 rounded-full border border-white/50 shadow-xs shrink-0 flex items-center justify-center"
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
                <Palette className="w-3.5 h-3.5 shrink-0 opacity-85" />
                <span>اختر لون</span>
              </label>
            </div>

            <span className="text-xs sm:text-sm font-bold text-sky-500">
              (
              {currentThemeColor === 'custom'
                ? 'لون مخصص'
                : COURSE_COLOR_OPTIONS.find((c) => c.id === currentThemeColor)?.label || 'الافتراضي'}
              )
            </span>
          </div>

          {/* 2.5 خيار صغير: شكل الخلفية (الافتراضي وهو الطبيعي + ألوان مع رسومات خفيفة + تحديد لون حر) */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-right pt-0.5">
            <span
              className={`text-xs sm:text-sm font-black shrink-0 ${
                isDarkMode || currentThemeColor === 'black' ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              شكل الخلفية:
            </span>

            <div
              className="flex flex-wrap items-center gap-1.5 sm:gap-2"
              role="group"
              aria-label="اختيار شكل ولون الخلفية"
            >
              {PORTAL_BACKGROUND_OPTIONS.map((option) => {
                const isSelected = activeBackgroundTheme === option.id;
                const swatchStyle = isDarkMode || currentThemeColor === 'black'
                  ? option.swatchDark
                  : option.swatchLight;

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
                      style={
                        bgSurface
                          ? {
                              backgroundColor: bgSurface.menuItemBg,
                              borderColor: bgSurface.menuBorder,
                              color: bgSurface.textPrimary,
                            }
                          : undefined
                      }
                      className={`h-6 sm:h-7 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-black transition cursor-pointer shrink-0 border whitespace-nowrap ${
                        bgSurface
                          ? 'hover:opacity-90'
                          : isSelected
                          ? isDarkMode || currentThemeColor === 'black'
                            ? 'bg-slate-800 border-sky-400 text-sky-200 ring-2 ring-sky-400/40 shadow-sm'
                            : 'bg-slate-100 border-slate-900 text-slate-900 ring-2 ring-slate-900/20 shadow-xs'
                          : isDarkMode || currentThemeColor === 'black'
                          ? 'bg-slate-800/60 border-slate-600/80 text-slate-300 hover:bg-slate-800'
                          : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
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
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer shrink-0 border ${
                      isSelected
                        ? isDarkMode || currentThemeColor === 'black'
                          ? 'border-white ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110 shadow-md'
                          : 'border-slate-900 ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110 shadow-md'
                        : 'border-white/40 opacity-85 hover:opacity-100 hover:scale-105'
                    }`}
                  >
                    {isSelected && (
                      <Check className="w-3 h-3 text-white stroke-[3] drop-shadow-sm" />
                    )}
                  </button>
                );
              })}

              {/* اختيار لون مخصص حر للخلفية */}
              <label
                title="تحديد لون مخصص للخلفية من اختيارك"
                aria-label="تحديد لون مخصص للخلفية"
                data-theme-swatch="true"
                data-keep-circle="true"
                style={
                  bgSurface
                    ? {
                        backgroundColor:
                          activeBackgroundTheme === 'custom'
                            ? bgSurface.menuElevatedBg
                            : bgSurface.menuItemBg,
                        borderColor:
                          activeBackgroundTheme === 'custom'
                            ? bgSurface.tone === 'dark'
                              ? '#ffffff'
                              : '#0f172a'
                            : bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`relative h-6 sm:h-7 px-2 rounded-full flex items-center gap-1.5 text-[11px] font-black transition cursor-pointer shrink-0 border whitespace-nowrap ${
                  bgSurface
                    ? activeBackgroundTheme === 'custom'
                      ? bgSurface.tone === 'dark'
                        ? 'ring-2 ring-white/40 shadow-sm'
                        : 'ring-2 ring-slate-900/20 shadow-xs'
                      : 'hover:opacity-90'
                    : activeBackgroundTheme === 'custom'
                    ? isDarkMode || currentThemeColor === 'black'
                      ? 'bg-slate-800 border-white text-white ring-2 ring-white/40 shadow-sm'
                      : 'bg-slate-100 border-slate-900 text-slate-900 ring-2 ring-slate-900/20 shadow-xs'
                    : isDarkMode || currentThemeColor === 'black'
                    ? 'bg-slate-800/60 border-slate-600/80 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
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
                <Palette className="w-3 h-3 shrink-0 opacity-85" />
                <span>اختر لون</span>
              </label>
            </div>

            <span className="text-[11px] sm:text-xs font-bold text-sky-500">
              ({activeBackgroundOption.label})
            </span>
          </div>

          {/* فاصل */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`border-t ${
              bgSurface
                ? ''
                : currentThemeColor === 'black'
                ? 'border-white/15'
                : isDarkMode
                ? 'border-slate-800'
                : 'border-slate-200'
            }`}
          />

          {/* 3. شكل الحواف (حواف منحنية / حواف عادية حادة) - حفظ محلي بدون فايربيس */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3.5 text-right">
            <span
              className={`text-xs sm:text-base font-black shrink-0 ${
                isDarkMode || currentThemeColor === 'black' ? 'text-slate-200' : 'text-slate-800'
              }`}
            >
              شكل الحواف:
            </span>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleRadiusSelect('rounded')}
                aria-pressed={activeRadiusStyle === 'rounded'}
                style={
                  bgSurface && activeRadiusStyle !== 'rounded'
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`px-2.5 sm:px-3.5 py-2 rounded-lg border flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeRadiusStyle === 'rounded'
                    ? (bgSurface ? bgSurface.tone === 'dark' : isDarkMode || currentThemeColor === 'black')
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 ring-2 ring-sky-400/40 shadow-sm'
                      : 'bg-sky-50 border-sky-600 text-sky-700 ring-2 ring-sky-500/30 shadow-xs'
                    : bgSurface
                    ? 'hover:opacity-90'
                    : isDarkMode || currentThemeColor === 'black'
                    ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                }`}
              >
                <span
                  data-radius-preview="rounded"
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 border-2 shrink-0 ${
                    activeRadiusStyle === 'rounded'
                      ? 'border-sky-400 bg-sky-500/25'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف منحنية</span>
                {activeRadiusStyle === 'rounded' && (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0 stroke-[3]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleRadiusSelect('sharp')}
                aria-pressed={activeRadiusStyle === 'sharp'}
                style={
                  bgSurface && activeRadiusStyle !== 'sharp'
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: bgSurface.menuBorder,
                        color: bgSurface.textPrimary,
                      }
                    : undefined
                }
                className={`px-2.5 sm:px-3.5 py-2 rounded-lg border flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeRadiusStyle === 'sharp'
                    ? (bgSurface ? bgSurface.tone === 'dark' : isDarkMode || currentThemeColor === 'black')
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 ring-2 ring-sky-400/40 shadow-sm'
                      : 'bg-sky-50 border-sky-600 text-sky-700 ring-2 ring-sky-500/30 shadow-xs'
                    : bgSurface
                    ? 'hover:opacity-90'
                    : isDarkMode || currentThemeColor === 'black'
                    ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                }`}
              >
                <span
                  data-radius-preview="sharp"
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 border-2 shrink-0 ${
                    activeRadiusStyle === 'sharp'
                      ? 'border-sky-400 bg-sky-500/25'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف عادية (حادة)</span>
                {activeRadiusStyle === 'sharp' && (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0 stroke-[3]" />
                )}
              </button>
            </div>
          </div>

          {/* فاصل */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`border-t ${
              bgSurface
                ? ''
                : currentThemeColor === 'black'
                ? 'border-white/15'
                : isDarkMode
                ? 'border-slate-800'
                : 'border-slate-200'
            }`}
          />

          {/* 4. اختيار اللهجة (المصرية / السعودية / فصحى) - حفظ محلي بدون فايربيس */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3.5 text-right">
            <span
              className={`text-xs sm:text-base font-black shrink-0 ${
                isDarkMode || currentThemeColor === 'black' ? 'text-slate-200' : 'text-slate-800'
              }`}
            >
              {t.footerDialectTitle}:
            </span>

            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto" role="group" aria-label="اختيار اللهجة">
              {DIALECT_OPTIONS.map((option) => {
                const isSelected = dialect === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setDialect(option.id)}
                    aria-pressed={isSelected}
                    style={
                      bgSurface && !isSelected
                        ? {
                            backgroundColor: bgSurface.menuItemBg,
                            borderColor: bgSurface.menuBorder,
                            color: bgSurface.textPrimary,
                          }
                        : undefined
                    }
                    className={`px-2 sm:px-3.5 py-2 rounded-lg border flex items-center justify-center gap-1 sm:gap-2 text-[11px] sm:text-sm font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? (bgSurface ? bgSurface.tone === 'dark' : isDarkMode || currentThemeColor === 'black')
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 ring-2 ring-emerald-400/40 shadow-sm'
                          : 'bg-emerald-50 border-emerald-600 text-emerald-700 ring-2 ring-emerald-500/30 shadow-xs'
                        : bgSurface
                        ? 'hover:opacity-90'
                        : isDarkMode || currentThemeColor === 'black'
                        ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-500'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                    }`}
                  >
                    <span>{option.label}</span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0 stroke-[3]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================= 2-COLUMN PORTAL LAYOUT =================
            - On the Right (in RTL): Menu buttons strictly stacked vertically inside a full-height black box.
            - On the Left (in RTL): The actual content (courses as small rectangles, registration steps, contact cards).
        */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 flex-1 items-start">
          {/* ================= RIGHT COLUMN (in RTL): قائمة الخانات الـ 4 تحت بعض في مستطيل فخم بملء الشاشة بالعرض المريح ================= */}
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
            className={`lg:col-span-5 xl:col-span-4 order-1 lg:order-1 border-2 rounded-3xl p-3.5 sm:p-4.5 flex flex-col justify-start gap-3.5 shadow-2xl transition-colors ${
              bgSurface
                ? ''
                : isDarkMode
                ? 'bg-slate-900 border-slate-800/90 text-white'
                : 'bg-white border-slate-200 text-slate-900 shadow-xl'
            }`}
          >
            <div className="space-y-2.5">
              {/* الشعار مرفوع للأعلى وظاهر بحجم كبير وواضح وبلا أي مربع أزرق ("ارفع الشعار فوق شوية كمان وارفع قائمة المنصة الرئيسية فوق شوية كمان خليها ظاهرة للطلاب") */}
              <div className="flex flex-col items-center justify-center text-center -mt-1 sm:-mt-1.5 pb-0.5">
                {systemSettings.logoUrl ? (
                  <img
                    src={systemSettings.logoUrl}
                    alt="شعار منصة أقسام رعد"
                    className="w-24 h-24 sm:w-44 sm:h-44 md:w-48 md:h-48 object-contain drop-shadow-[0_12px_24px_rgba(37,99,235,0.35)] transition-transform duration-200 hover:scale-105"
                    decoding="async"
                  />
                ) : (
                  <BrandLogo
                    customLogoUrl={systemSettings.logoUrl}
                    size="xl"
                    primaryColor={activeTheme?.primary || '#2563eb'}
                  />
                )}
                <div className="mt-1 space-y-0.5">
                  <h3 className={`text-sm sm:text-lg font-black tracking-wide ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                    منصة أقسام رعد ⚡
                  </h3>
                  <p className="text-[11px] text-slate-400 font-bold">
                    طريقك الأمثل لتحقيق الـ 100% في القدرات
                  </p>
                </div>
              </div>

              {/* Header: عنوان القائمة اليمينية */}
              <div
                style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
                className={`pb-2 border-b flex items-center justify-between ${
                  bgSurface
                    ? ''
                    : isDarkMode
                    ? 'border-slate-800/80 text-slate-300'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                <span className="text-xs font-black flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{t.portalMainMenuTitle}</span>
                </span>
                <span
                  style={
                    bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'text-slate-400 bg-slate-900 border-slate-800'
                      : 'text-slate-600 bg-slate-100 border-slate-200'
                  }`}
                >
                  أقسام رعد
                </span>
              </div>

              {/* القائمة الرأسية - الخانات الـ 4 تحت بعض بالترتيب المحدد من المستخدم وبشكل عريض ومريح ومرفوع للأعلى */}
              <div className="flex flex-col gap-2 sm:gap-2.5">
                {/* 1. الكورسات المتفعلة (تتصدر القائمة دائماً) */}
                <button
                  type="button"
                  onClick={() => setActiveListView('paid')}
                  data-active-menu-item={activeListView === 'paid' ? 'true' : undefined}
                  style={
                    activeListView !== 'paid' && bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 sm:p-3.5 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-between transition-all cursor-pointer border-2 ${
                    activeListView === 'paid'
                      ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-600 text-white border-emerald-400 shadow-xl shadow-emerald-600/30 ring-2 ring-emerald-500/30'
                      : bgSurface
                      ? 'hover:brightness-105'
                      : isDarkMode
                      ? 'bg-slate-900/95 hover:bg-slate-800/90 text-slate-200 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className={`p-2 sm:p-2.5 rounded-xl shrink-0 ${
                      activeListView === 'paid'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}>
                      <Award className="w-5 h-5" />
                    </div>
                    <div className="text-right space-y-0.5 min-w-0">
                      <span className={`block font-black text-xs sm:text-sm ${
                        activeListView === 'paid'
                          ? 'text-white'
                          : isDarkMode
                          ? 'text-slate-100'
                          : 'text-slate-900'
                      }`}>
                        {t.coursesEnrolledTitle}
                      </span>
                      <span className={`block text-[11px] font-medium leading-tight ${
                        activeListView === 'paid'
                          ? 'text-white/85'
                          : isDarkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}>
                        {t.portalEnrolledDesc}
                      </span>
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-black shrink-0 mr-2 ${
                    activeListView === 'paid'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : isDarkMode
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {paidCourses.length}
                  </span>
                </button>

                {/* 2. الكورسات المتاحة */}
                <button
                  type="button"
                  onClick={() => setActiveListView('available')}
                  data-active-menu-item={activeListView === 'available' ? 'true' : undefined}
                  style={
                    activeListView !== 'available' && bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 sm:p-3.5 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-between transition-all cursor-pointer border-2 ${
                    activeListView === 'available'
                      ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-600 text-white border-blue-400 shadow-xl shadow-blue-600/30 ring-2 ring-blue-500/30'
                      : bgSurface
                      ? 'hover:brightness-105'
                      : isDarkMode
                      ? 'bg-slate-900/95 hover:bg-slate-800/90 text-slate-200 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className={`p-2 sm:p-2.5 rounded-xl shrink-0 ${
                      activeListView === 'available'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-blue-500/20 text-blue-400'
                        : 'bg-blue-100 text-blue-700'
                    }`}>
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="text-right space-y-0.5 min-w-0">
                      <span className={`block font-black text-xs sm:text-sm ${
                        activeListView === 'available'
                          ? 'text-white'
                          : isDarkMode
                          ? 'text-slate-100'
                          : 'text-slate-900'
                      }`}>
                        {t.coursesAvailableTitle}
                      </span>
                      <span className={`block text-[11px] font-medium leading-tight ${
                        activeListView === 'available'
                          ? 'text-white/85'
                          : isDarkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}>
                        {t.portalAvailableDesc}
                      </span>
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-black shrink-0 mr-2 ${
                    activeListView === 'available'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : isDarkMode
                      ? 'bg-blue-500/20 text-blue-300'
                      : 'bg-blue-100 text-blue-700'
                  }`}>
                    {sortedCourses.length}
                  </span>
                </button>

                {/* 3. خطوات التسجيل */}
                <button
                  type="button"
                  onClick={() => setActiveListView('steps')}
                  data-active-menu-item={activeListView === 'steps' ? 'true' : undefined}
                  style={
                    activeListView !== 'steps' && bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 sm:p-3.5 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-between transition-all cursor-pointer border-2 ${
                    activeListView === 'steps'
                      ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 text-white border-purple-400 shadow-xl shadow-purple-600/30 ring-2 ring-purple-500/30'
                      : bgSurface
                      ? 'hover:brightness-105'
                      : isDarkMode
                      ? 'bg-slate-900/95 hover:bg-slate-800/90 text-slate-200 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className={`p-2 sm:p-2.5 rounded-xl shrink-0 ${
                      activeListView === 'steps'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-purple-500/20 text-purple-400'
                        : 'bg-purple-100 text-purple-700'
                    }`}>
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="text-right space-y-0.5 min-w-0">
                      <span className={`block font-black text-xs sm:text-sm ${
                        activeListView === 'steps'
                          ? 'text-white'
                          : isDarkMode
                          ? 'text-slate-100'
                          : 'text-slate-900'
                      }`}>
                        {t.portalStepsTitle}
                      </span>
                      <span className={`block text-[11px] font-medium leading-tight ${
                        activeListView === 'steps'
                          ? 'text-white/85'
                          : isDarkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}>
                        {t.portalStepsDesc}
                      </span>
                    </div>
                  </div>
                  <ChevronLeft className={`w-5 h-5 transition-transform shrink-0 mr-2 ${
                    activeListView === 'steps'
                      ? '-translate-x-1 text-white'
                      : isDarkMode
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`} />
                </button>

                {/* 4. تواصل معنا */}
                <button
                  type="button"
                  onClick={() => setActiveListView('contact')}
                  data-active-menu-item={activeListView === 'contact' ? 'true' : undefined}
                  style={
                    activeListView !== 'contact' && bgSurface
                      ? {
                          backgroundColor: bgSurface.menuItemBg,
                          borderColor: bgSurface.menuBorder,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 sm:p-3.5 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-between transition-all cursor-pointer border-2 ${
                    activeListView === 'contact'
                      ? 'bg-gradient-to-r from-amber-600 via-orange-600 to-amber-600 text-white border-amber-400 shadow-xl shadow-amber-600/30 ring-2 ring-amber-500/30'
                      : bgSurface
                      ? 'hover:brightness-105'
                      : isDarkMode
                      ? 'bg-slate-900/95 hover:bg-slate-800/90 text-slate-200 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className={`p-2 sm:p-2.5 rounded-xl shrink-0 ${
                      activeListView === 'contact'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-amber-100 text-amber-700'
                    }`}>
                      <Phone className="w-5 h-5" />
                    </div>
                    <div className="text-right space-y-0.5 min-w-0">
                      <span className={`block font-black text-xs sm:text-sm ${
                        activeListView === 'contact'
                          ? 'text-white'
                          : isDarkMode
                          ? 'text-slate-100'
                          : 'text-slate-900'
                      }`}>
                        {t.portalContactTitle}
                      </span>
                      <span className={`block text-[11px] font-medium leading-tight ${
                        activeListView === 'contact'
                          ? 'text-white/85'
                          : isDarkMode
                          ? 'text-slate-400'
                          : 'text-slate-500'
                      }`}>
                        {t.portalContactDesc}
                      </span>
                    </div>
                  </div>
                  <ChevronLeft className={`w-5 h-5 transition-transform shrink-0 mr-2 ${
                    activeListView === 'contact'
                      ? '-translate-x-1 text-white'
                      : isDarkMode
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`} />
                </button>
              </div>
            </div>

            {/* Bottom info callout inside right container */}
            <div
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.menuItemBg,
                      borderColor: bgSurface.menuBorder,
                    }
                  : undefined
              }
              className={`p-2.5 rounded-xl border text-center space-y-0.5 ${
                bgSurface
                  ? ''
                  : isDarkMode
                  ? 'bg-slate-900/90 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-700 shadow-xs'
              }`}
            >
              <span className={`text-[11px] font-bold block ${
                isDarkMode ? 'text-slate-300' : 'text-slate-800'
              }`}>
                ⚡ منصة أقسام رعد للقدرات
              </span>
              <p className={`text-[10px] ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}>
                اختر أي قسم من القائمة أعلاه لعرض التفاصيل فوراً على اليسار.
              </p>
            </div>
          </div>

          {/* ================= LEFT COLUMN (in RTL): محتوى الخانة المختارة يعرض بالكامل على اليسار ================= */}
          <div className="lg:col-span-7 xl:col-span-8 order-2 lg:order-2 space-y-6">
            {/* ================= 1. محتوى: الكورسات المتفعلة (مستطيلات كبيرة وأنيقة بجانب بعضهما) ================= */}
            {activeListView === 'paid' && (
              <div className="space-y-4">
                {/* Title Bar */}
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
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-slate-900/90 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {t.coursesEnrolledTitle} ({paidCourses.length})
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                        {t.portalEnrolledBannerSub}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] sm:text-xs px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-black shrink-0">
                    {t.portalAvailableTag}
                  </span>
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
                            backdropFilter: 'blur(12px)',
                          }
                        : undefined
                    }
                    className={`p-8 sm:p-12 rounded-3xl border-2 text-center space-y-5 animate-in fade-in duration-300 ${
                      bgSurface
                        ? 'shadow-2xl'
                        : isDarkMode
                        ? 'bg-gradient-to-b from-slate-900/90 to-slate-950 border-blue-500/30 text-slate-300 shadow-2xl'
                        : 'bg-gradient-to-b from-blue-50/50 to-white border-blue-200 text-slate-700 shadow-xl'
                    }`}
                  >
                    <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/30 ring-4 ring-blue-500/20">
                      <Sparkles className="w-10 h-10 animate-pulse" />
                    </div>

                    <div className="space-y-2 max-w-lg mx-auto">
                      <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 dark:text-amber-300 text-xs font-black">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t.portalEmptyBadge}</span>
                      </div>

                      <h4 className={`text-xl sm:text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                        {t.portalEmptyTitle}
                      </h4>

                      <p className={`text-xs sm:text-sm font-medium leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        {t.portalEmptyDesc}
                      </p>
                    </div>

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveListView('available')}
                        className="inline-flex items-center justify-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-sm sm:text-base shadow-xl shadow-blue-600/30 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer ring-2 ring-blue-400/30"
                      >
                        <Zap className="w-5 h-5" />
                        <span>{t.portalEmptyBtn}</span>
                        <ChevronLeft className="w-5 h-5 -translate-x-1" />
                      </button>
                    </div>
                  </div>
                ) : (
                  /* مستطيلات دورات عريضة وأنيقة بالصورة بنسبة العرض الصحيحة وزر دخول للمنصة */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 md:gap-7">
                    {paidCourses.map((course) => (
                      <MemoEnrolledCourseCard
                        key={course.id}
                        course={course}
                        isDarkMode={isDarkMode}
                        bgSurface={bgSurface}
                        enterBtnClass={enterBtnClass}
                        enterBtnStyle={enterBtnStyle}
                        enterCourseLabel={t.enterCourseBtn}
                        onSelectCourse={onSelectCourse}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= 2. محتوى: الكورسات المتاحة (مستطيلات كبيرة وأنيقة بجانب بعضهما) ================= */}
            {activeListView === 'available' && (
              <div className="space-y-4">
                {/* Title Bar */}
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
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-slate-900/90 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400 shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        {t.coursesAvailableTitle} ({sortedCourses.length})
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                        {t.portalAvailableBannerSub}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] sm:text-xs px-3 py-1 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 font-black shrink-0">
                    {t.portalBadge}
                  </span>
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
                    className={`p-10 rounded-3xl border text-center space-y-2 ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <BookOpen className="w-12 h-12 mx-auto text-slate-500 mb-2 opacity-50" />
                    <p className="font-bold text-sm">لا توجد كورسات مضافة حالياً</p>
                    <p className="text-xs">سيقوم المشرف بإضافة وتحديث الدورات التعليمية قريباً.</p>
                  </div>
                ) : (
                  /* مستطيلات دورات عريضة وأنيقة بالصورة بنسبة العرض الصحيحة بجانب بعضهما */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 md:gap-7">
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
                        onSelectCourseId={setSelectedCourseId}
                        onActivateClick={handleActivateClick}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= 3. محتوى: خطوات التسجيل والتفعيل على اليسار ================= */}
            {activeListView === 'steps' && (
              <div className="space-y-5">
                {/* Title Bar */}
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
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-slate-900/90 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-purple-500/20 text-purple-400 shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        خطوات التسجيل والتفعيل داخل منصة أقسام رعد 📝
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                        دليل توضيحي شامل لطريقة تفعيل الكورس المجاني والكورس المدفوع
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] sm:text-xs px-3 py-1 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30 font-black shrink-0">
                    دليل الطالب 🎯
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* طريقة تفعيل الكورس المجاني */}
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
                    className={`p-5 sm:p-6 rounded-3xl border-2 space-y-4 shadow-xl ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/95 border-emerald-500/40 text-slate-100'
                        : 'bg-white border-emerald-400 shadow-sm text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 pb-3 border-b border-emerald-500/20">
                      <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400">
                        <Sparkles className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-sm sm:text-base font-black text-emerald-400">
                          1. طريقة تفعيل الكورس المجاني (المفتوح) ✨
                        </h4>
                        <p className="text-xs text-slate-400">بدء فوري وبدون أي رسوم مالية</p>
                      </div>
                    </div>

                    <div className="space-y-3 text-xs sm:text-sm font-bold leading-relaxed">
                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          1
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          اختر الكورس المجاني من قائمة <strong>"الكورسات المتاحة"</strong> على اليمين.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          2
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          اضغط على زر <strong>"تفعيل مجاني ✨"</strong> في بطاقة الكورس.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          3
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          يتم فتح محتوى الكورس بالكامل فوراً والبدء بمشاهدة الدروس والاختبارات التفاعلية بنظام نمر.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          4
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          ستجد الكورس دائماً في خانة <strong>"الكورسات المتفعلة"</strong> لتتمكن من الدخول إليه في أي وقت.
                        </p>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveListView('available')}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition cursor-pointer shadow-md"
                      >
                        {t.portalBrowseAvailableBtn}
                      </button>
                    </div>
                  </div>

                  {/* طريقة تفعيل الكورس المدفوع */}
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
                    className={`p-5 sm:p-6 rounded-3xl border-2 space-y-4 shadow-xl ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/95 border-amber-500/40 text-slate-100'
                        : 'bg-white border-amber-400 shadow-sm text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 pb-3 border-b border-amber-500/20">
                      <div className="p-3 rounded-2xl bg-amber-500/20 text-amber-400">
                        <CreditCard className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="text-sm sm:text-base font-black text-amber-400">
                          2. طريقة تفعيل الكورس المدفوع (VIP) 💳
                        </h4>
                        <p className="text-xs text-slate-400">خطوات التحويل وتأكيد التفعيل مع المشرف</p>
                      </div>
                    </div>

                    <div className="space-y-3 text-xs sm:text-sm font-bold leading-relaxed">
                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          1
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          اختر الكورس المطلوب واضغط على <strong>"تفعيل والدفع 💳"</strong> لعرض تفاصيل الرسوم.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          2
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          اضغط على <strong>"الدفع الآن 💳"</strong> لمعاينة وتكبير صور الحساب البنكي والآيبان.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          3
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          قم بالتحويل عبر تطبيق البنك واحفظ صورة إشعار التحويل البنكي على جهازك.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          4
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          اضغط على زر <strong>"إرسال إشعار التحويل عبر الواتساب"</strong> أو <strong>"عبر التليجرام"</strong> لإرسال الإشعار للمشرف فوراً.
                        </p>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <span className="w-6 h-6 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs shrink-0 font-black mt-0.5">
                          5
                        </span>
                        <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                          يقوم المشرف بمراجعة التحويل وتفعيل الكورس لحسابك فوراً لتجده في قائمة <strong>"{t.coursesEnrolledTitle}"</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveListView('available')}
                        className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs transition cursor-pointer shadow-md"
                      >
                        {t.portalBrowsePaidBtn}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ================= 4. محتوى: تواصل معنا على اليسار (مستطيلين الواتساب والتليجرام) ================= */}
            {activeListView === 'contact' && (
              <div className="space-y-5">
                {/* Title Bar */}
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
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    bgSurface
                      ? ''
                      : isDarkMode
                      ? 'bg-slate-900/90 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 shrink-0">
                      <Phone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                        قنوات التواصل المباشرة مع المشرف 📞
                      </h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-bold'}`}>
                        للاستفسار، المساعدة، وتأكيد تفعيل اشتراكات المنصة
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] sm:text-xs px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-black shrink-0">
                    دعم سريع ⚡
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* مستطيل الواتساب */}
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
                    className={`p-5 sm:p-6 rounded-3xl border-2 space-y-4 shadow-xl flex flex-col justify-between ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/95 border-emerald-500/40 text-slate-100'
                        : 'bg-white border-emerald-400 shadow-sm text-slate-900'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="p-3.5 rounded-2xl bg-emerald-500/20 text-emerald-400 shrink-0">
                          <MessageCircle className="w-7 h-7" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
                            واتساب المشرف الرسمي
                          </span>
                          <h4 className="text-sm sm:text-base font-black truncate mt-1">
                            تواصل عبر تطبيق الواتساب
                          </h4>
                          <p className="text-xs text-slate-400 font-mono mt-0.5" dir="ltr">
                            +{whatsappNum}
                          </p>
                        </div>
                      </div>

                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        للمساعدة الفورية، الاستفسار عن المناهج، وتأكيد تفعيل الكورسات بعد التحويل البنكي.
                      </p>
                    </div>

                    <div className="space-y-2 pt-2">
                      <a
                        href={whatsappInquiryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>فتح محادثة الواتساب الآن 📱</span>
                      </a>

                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          isDarkMode
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 text-emerald-500" />
                        <span>إرسال إشعار تحويل عبر الواتساب</span>
                      </a>
                    </div>
                  </div>

                  {/* مستطيل التليجرام */}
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
                    className={`p-5 sm:p-6 rounded-3xl border-2 space-y-4 shadow-xl flex flex-col justify-between ${
                      bgSurface
                        ? ''
                        : isDarkMode
                        ? 'bg-slate-900/95 border-sky-500/40 text-slate-100'
                        : 'bg-white border-sky-400 shadow-sm text-slate-900'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="p-3.5 rounded-2xl bg-sky-500/20 text-sky-400 shrink-0">
                          <Send className="w-7 h-7" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-400">
                            تليجرام المشرف الرسمي
                          </span>
                          <h4 className="text-sm sm:text-base font-black truncate mt-1">
                            تواصل عبر تطبيق التليجرام
                          </h4>
                          <p className="text-xs text-slate-400 font-mono mt-0.5" dir="ltr">
                            @{cleanTelegram}
                          </p>
                        </div>
                      </div>

                      <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        للاستفسارات السريعة، إرسال إشعارات التحويل، ومتابعة آخر مستجدات وتحديثات المنصة.
                      </p>
                    </div>

                    <div className="space-y-2 pt-2">
                      <a
                        href={telegramInquiryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>فتح محادثة التليجرام الآن ✈️</span>
                      </a>

                      <a
                        href={telegramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          isDarkMode
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 text-sky-400" />
                        <span>إرسال إشعار تحويل عبر التليجرام</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ================= PLATFORM FOOTER AT THE VERY BOTTOM ================= */}
      <div data-transparent-overlay="true" className="relative z-10">
        <PlatformFooter
          isDarkMode={isDarkMode}
          systemSettings={systemSettings}
          backgroundTheme={activeBackgroundTheme}
          customBackgroundHex={activeCustomBackgroundHex}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
          onNavigateHome={() => {
            navigateTo('/', { scrollTop: true });
          }}
          onNavigateCourses={() => {
            navigateTo(getCoursesRoutePath('available'), { scrollTop: true });
          }}
          onNavigateHowToUse={() => {
            navigateTo(getCoursesRoutePath('steps'), { scrollTop: true });
          }}
          onNavigateSupport={() => {
            navigateTo(getCoursesRoutePath('contact'), { scrollTop: true });
          }}
        />
      </div>

      {/* ================= MODAL: تفاصيل سعر الكورس (STEP 1) & الدفع الآن (STEP 2) ================= */}
      {isPriceModalOpen && selectedCourse && (
        <div
          onClick={() => {
            setIsPriceModalOpen(false);
            setIsPaymentStepOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/90 animate-in fade-in duration-200"
        >
          <div
            data-bg-surface={bgSurface?.tone}
            onClick={(e) => e.stopPropagation()}
            style={
              bgSurface
                ? {
                    backgroundColor: bgSurface.menuElevatedBg,
                    borderColor: bgSurface.menuBorder,
                    color: bgSurface.textPrimary,
                  }
                : undefined
            }
            className={`w-full max-w-2xl max-h-[92vh] rounded-3xl border-2 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 ${
              bgSurface
                ? ''
                : isDarkMode
                ? 'bg-slate-900 border-amber-500/40 text-white'
                : 'bg-white border-amber-500/50 text-slate-900'
            }`}
          >
            {/* Modal Header */}
            <div
              style={
                bgSurface
                  ? {
                      backgroundColor: bgSurface.barBg,
                      borderColor: bgSurface.dividerColor,
                    }
                  : undefined
              }
              className={`p-4 sm:p-6 border-b flex items-center justify-between gap-3 ${
                bgSurface
                  ? ''
                  : isDarkMode
                  ? 'border-slate-800 bg-slate-900/90'
                  : 'border-slate-200 bg-amber-50/50'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-500">
                  <CreditCard className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400">
                      {isPaymentStepOpen ? 'الخطوة 2: الدفع والتحويل' : 'الخطوة 1: تفاصيل السعر والتفعيل'}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-black truncate max-w-xs sm:max-w-md">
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
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {!isPaymentStepOpen ? (
                /* ================= STEP 1: تفاصيل سعر الكورس ================= */
                <div className="space-y-5">
                  {/* Big Price Card */}
                  <div
                    className={`p-6 rounded-3xl border-2 text-center space-y-3 ${
                      isDarkMode
                        ? 'bg-gradient-to-b from-amber-950/40 to-slate-900 border-amber-500/40'
                        : 'bg-gradient-to-b from-amber-50 to-white border-amber-300 shadow-sm'
                    }`}
                  >
                    <span className="text-xs font-black text-amber-500 uppercase">
                      قيمة ورسوم اشتراك الكورس:
                    </span>
                    <div className="text-3xl sm:text-5xl font-black text-amber-400 font-mono tracking-tight">
                      {selectedCourse.price || '150 ريال سعودي'}
                    </div>
                    <p className="text-xs text-slate-400 font-bold max-w-md mx-auto">
                      اشتراك كامل يشمل جميع المحاضرات المصورة وبنوك الأسئلة والاختبارات المحاكية ومتابعة النتائج.
                    </p>
                  </div>

                  {/* Course Highlights */}
                  <div
                    className={`p-4 rounded-2xl border space-y-2 text-xs sm:text-sm font-bold ${
                      isDarkMode ? 'bg-slate-800/60 border-slate-700/80 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <h5 className="font-black text-amber-400 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>ماذا ستحصل عليه بعد التفعيل؟</span>
                    </h5>
                    <ul className="space-y-1.5 list-disc list-inside text-xs leading-relaxed text-slate-300">
                      <li>فتح فوري لجميع أقسام ومصادر هذا الكورس التأسيسية والمتقدمة.</li>
                      <li>إتاحة جميع الاختبارات بنظام نمر ونظام المنصة مع حفظ محاولاتك.</li>
                      <li>ربط دائم بحسابك الحالي؛ سيظهر الكورس دائماً في قسم "الكورسات المدفوعة".</li>
                    </ul>
                  </div>

                  {/* "الدفع الآن" Button -> moves to Step 2 */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setIsPaymentStepOpen(true)}
                      className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-600 via-orange-600 to-amber-500 hover:from-amber-500 hover:to-orange-500 text-white font-black text-sm sm:text-base shadow-xl shadow-amber-600/30 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-5 h-5" />
                      <span>الدفع الآن 💳 (عرض صور الحساب وطرق التحويل)</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* ================= STEP 2: صور رقم الحساب والرسالة ================= */
                <div className="space-y-5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div>
                      <h4 className="text-sm sm:text-base font-black text-amber-400">
                        بيانات التحويل ورقم الحساب البنكي 🏦
                      </h4>
                      <p className="text-xs text-slate-400">
                        قم بالتحويل عبر أحد الحسابين أدناه ثم أرسل الإشعار لتفعيل اشتراكك فوراً
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPaymentStepOpen(false)}
                      className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>الرجوع للسعر</span>
                    </button>
                  </div>

                  {/* الصورتين لرقم الحساب */}
                  <div className="space-y-2">
                    <span className="text-xs font-black text-slate-300 block">
                      صور الحساب البنكي ورقم الآيبان (اضغط على الصورة للتكبير):
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {/* صورة الحساب 1 */}
                      <div
                        onClick={() => {
                          if (selectedCourse.bankAccountImage1) {
                            setZoomedImage(selectedCourse.bankAccountImage1);
                          }
                        }}
                        className="group relative rounded-2xl overflow-hidden border-2 border-amber-500/40 bg-slate-800 aspect-video flex items-center justify-center cursor-pointer hover:border-amber-400 transition"
                      >
                        {selectedCourse.bankAccountImage1 ? (
                          <img
                            src={selectedCourse.bankAccountImage1}
                            alt="صورة رقم الحساب 1"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className="text-center p-4 space-y-1 text-slate-400">
                            <CreditCard className="w-8 h-8 mx-auto text-amber-500" />
                            <span className="text-xs font-bold block">صورة الحساب البنكي 1</span>
                          </div>
                        )}
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-black/75 text-[10px] text-amber-300 font-bold flex items-center gap-1">
                          <ZoomIn className="w-3 h-3" />
                          <span>تكبير</span>
                        </span>
                      </div>

                      {/* صورة الحساب 2 */}
                      <div
                        onClick={() => {
                          if (selectedCourse.bankAccountImage2) {
                            setZoomedImage(selectedCourse.bankAccountImage2);
                          }
                        }}
                        className="group relative rounded-2xl overflow-hidden border-2 border-amber-500/40 bg-slate-800 aspect-video flex items-center justify-center cursor-pointer hover:border-amber-400 transition"
                      >
                        {selectedCourse.bankAccountImage2 ? (
                          <img
                            src={selectedCourse.bankAccountImage2}
                            alt="صورة رقم الحساب 2"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className="text-center p-4 space-y-1 text-slate-400">
                            <CreditCard className="w-8 h-8 mx-auto text-amber-500" />
                            <span className="text-xs font-bold block">صورة الحساب البنكي 2</span>
                          </div>
                        )}
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-black/75 text-[10px] text-amber-300 font-bold flex items-center gap-1">
                          <ZoomIn className="w-3 h-3" />
                          <span>تكبير</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* رسالة تحت صور الحساب */}
                  <div
                    className={`p-4 rounded-2xl border-2 space-y-1.5 ${
                      isDarkMode
                        ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <span className="text-xs font-black text-amber-400 flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4" />
                      <span>تعليمات ورسالة التحويل:</span>
                    </span>
                    <p className="text-xs sm:text-sm font-bold leading-relaxed">
                      {selectedCourse.paymentMessage ||
                        'الرجاء التحويل إلى أحد الحسابين الموضحين في الصورتين أعلاه، ثم إرسال إشعار التحويل عبر الواتساب لتفعيل الكورس فوراً.'}
                    </p>
                  </div>

                  {/* WhatsApp confirmation & Instant activation buttons */}
                  <div className="space-y-2.5 pt-2">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>إرسال إشعار التحويل عبر الواتساب لتأكيد التفعيل 📱</span>
                    </a>

                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/30 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>إرسال إشعار التحويل عبر التليجرام لتأكيد التفعيل ✈️</span>
                    </a>

                    <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-center space-y-1">
                      <p className="text-xs sm:text-sm font-black text-indigo-300">
                        ✨ بعد إرسال إشعار التحويل عبر الواتساب أو التليجرام للمشرف
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
                        سيقوم المشرف بمراجعة التحويل وتفعيل هذا الكورس لحسابك فوراً لتجده في قائمة "الكورسات المتفعلة".
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= LIGHTBOX MODAL: تكبير صورة الحساب ================= */}
      {zoomedImage && (
        <div
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-[99999] bg-black/95 flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl">
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute top-3 left-3 z-10 p-2 rounded-xl bg-black/70 hover:bg-black text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImage}
              alt="صورة الحساب المكبرة"
              loading="lazy"
              decoding="async"
              className="max-w-full max-h-[85vh] object-contain"
            />
          </div>
        </div>
      )}

      {/* ================= MODAL: VIEW & PRINT OFFICIAL CERTIFICATE ================= */}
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

