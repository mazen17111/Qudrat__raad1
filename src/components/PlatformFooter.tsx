import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  FileText,
  BookOpen,
  MessageCircle,
  Send,
  ArrowUpLeft,
  Sparkles,
  Check,
  Languages,
} from 'lucide-react';
import { SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { DIALECT_OPTIONS, useDialect } from '../utils/dialect';
import { PortalBackgroundTheme, getBackgroundSurfacePalette } from '../utils/backgroundTheme';

interface PlatformFooterProps {
  isDarkMode: boolean;
  onSecretTriggerAdmin: () => void;
  systemSettings?: SystemSettings;
  backgroundTheme?: PortalBackgroundTheme;
  customBackgroundHex?: string;
  onNavigateHome?: () => void;
  onNavigateCourses?: () => void;
  onNavigateHowToUse?: () => void;
  onNavigateSupport?: () => void;
  surfaceClassName?: string;
}

function normalizeExternalUrl(raw?: string, fallback?: string): string {
  const val = (raw || '').trim();
  if (!val) return fallback || '';
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith('@')) return `https://t.me/${val.slice(1).trim()}`;
  if (/^t\.me\//i.test(val)) return `https://${val}`;
  return `https://t.me/${val.replace(/^\/+/, '')}`;
}

function loadCachedSettingsSafe(): Partial<SystemSettings> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem('raad_cached_system_settings');
    const logoFallback = window.localStorage.getItem('raad_platform_logo_url') || '';
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SystemSettings>;
      return {
        ...parsed,
        logoUrl: parsed.logoUrl || logoFallback || undefined,
      };
    }
    return logoFallback ? { logoUrl: logoFallback } : {};
  } catch {
    return {};
  }
}

export const PlatformFooter: React.FC<PlatformFooterProps> = ({
  isDarkMode,
  onSecretTriggerAdmin,
  systemSettings,
  backgroundTheme,
  customBackgroundHex,
  onNavigateHome,
  onNavigateCourses,
  onNavigateHowToUse,
  onNavigateSupport,
  surfaceClassName,
}) => {
  const { dialect, setDialect, t } = useDialect();
  const bgSurface = useMemo(
    () => getBackgroundSurfacePalette(backgroundTheme, isDarkMode, customBackgroundHex),
    [backgroundTheme, isDarkMode, customBackgroundHex]
  );

  // Secret Admin 20-clicks trigger strictly on the word "محفوظة"
  const [secretClicks, setSecretClicks] = useState(0);
  const [lastClickTime, setLastClickTime] = useState(0);

  const [activeModal, setActiveModal] = useState<
    null | 'terms' | 'privacy' | 'usage' | 'support'
  >(null);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  const resolvedSettings = useMemo(() => {
    const cached = loadCachedSettingsSafe();
    return {
      ...cached,
      ...systemSettings,
      logoUrl: systemSettings?.logoUrl || cached.logoUrl || '',
      whatsappNumber: systemSettings?.whatsappNumber || cached.whatsappNumber || '966500000000',
      telegramUsername: systemSettings?.telegramUsername || cached.telegramUsername || '@raad_aksam',
      followUsUrl: systemSettings?.followUsUrl || cached.followUsUrl || '',
      topAchieversUrl:
        systemSettings?.topAchieversUrl ||
        systemSettings?.features?.topAchieversUrl ||
        cached.topAchieversUrl ||
        cached.features?.topAchieversUrl ||
        '',
      features: systemSettings?.features || cached.features,
      activeTheme: systemSettings?.activeTheme || cached.activeTheme,
    };
  }, [systemSettings]);

  const cleanWhatsapp =
    (resolvedSettings.whatsappNumber || '966500000000').replace(/[^0-9]/g, '') || '966500000000';
  const whatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(
    'السلام عليكم، أتواصل مع الدعم الفني لمنصة أقسام رعد'
  )}`;

  const cleanTelegram =
    (resolvedSettings.telegramUsername || '@raad_aksam')
      .replace(/^@/, '')
      .replace(/^https?:\/\/t\.me\//i, '')
      .trim() || 'raad_aksam';
  const telegramUrl = `https://t.me/${cleanTelegram}`;

  const followUsLink = normalizeExternalUrl(resolvedSettings.followUsUrl, telegramUrl);

  const topAchieversLink = normalizeExternalUrl(
    resolvedSettings.topAchieversUrl,
    normalizeExternalUrl(resolvedSettings.features?.telegramMainGroupUrl, telegramUrl)
  );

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

  const handleHomeClick = () => {
    if (onNavigateHome) {
      onNavigateHome();
      return;
    }
    const heroEl = document.getElementById('hero');
    if (heroEl) {
      heroEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCoursesClick = () => {
    if (onNavigateCourses) {
      onNavigateCourses();
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUsageClick = () => {
    if (onNavigateHowToUse) {
      onNavigateHowToUse();
      return;
    }
    setActiveModal('usage');
  };

  const handleSupportClick = () => {
    if (onNavigateSupport) {
      onNavigateSupport();
      return;
    }
    setActiveModal('support');
  };

  const primaryColor = resolvedSettings.activeTheme?.primary || '#059669';

  return (
    <>
      <footer
        dir="rtl"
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
        className={`mt-auto border-t transition-colors ${
          bgSurface
            ? ''
            : surfaceClassName
            ? surfaceClassName
            : isDarkMode
            ? 'bg-[#080c14] border-slate-800/90 text-slate-300'
            : 'bg-white border-slate-200 text-slate-700'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 pt-10 pb-7 space-y-8">
          {/* Top Architectural 3-Column Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 text-right">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-3">
                <BrandLogo
                  customLogoUrl={resolvedSettings.logoUrl}
                  size="sm"
                  primaryColor={primaryColor}
                />
                <h2
                  className={`text-base sm:text-lg font-extrabold tracking-tight ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {t.footerTitle}
                </h2>
              </div>

              <p
                className={`text-xs sm:text-sm leading-relaxed max-w-sm font-medium ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {t.footerTagline}
              </p>

              <div className="flex items-center gap-3 pt-1">
                <span
                  className={`text-xs font-bold ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-800'
                  }`}
                >
                  {t.footerFollowUs}
                </span>
                <a
                  href={followUsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-keep-circle="true"
                  aria-label="تابعنا على تليجرام"
                  title="قناة ومنصة أقسام رعد على تليجرام"
                  className={`w-9 h-9 rounded-full flex items-center justify-center border transition hover:-translate-y-0.5 ${
                    isDarkMode
                      ? 'bg-sky-500/10 border-sky-500/30 text-sky-400 hover:bg-sky-600 hover:text-white'
                      : 'bg-sky-50 border-sky-200 text-sky-600 hover:bg-sky-600 hover:text-white'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                  </svg>
                </a>
              </div>
            </div>

            <div className="md:col-span-4 space-y-3">
              <h3
                className={`text-xs font-extrabold uppercase tracking-wide ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {t.footerQuickLinksTitle}
              </h3>
              <ul className="space-y-2.5 text-xs sm:text-sm font-semibold">
                <li>
                  <button
                    type="button"
                    onClick={handleHomeClick}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.footerLinkHome}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleCoursesClick}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.coursesWord}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleUsageClick}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.footerLinkUsage}
                  </button>
                </li>
                <li>
                  <a
                    href={topAchieversLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-amber-300 hover:text-amber-200' : 'text-amber-700 hover:text-amber-900'
                    }`}
                  >
                    <span>{t.footerLinkTopAchievers}</span>
                    <ArrowUpLeft className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={handleSupportClick}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.footerLinkSupport}
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h3
                className={`text-xs font-extrabold uppercase tracking-wide ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {t.footerPoliciesTitle}
              </h3>
              <ul className="space-y-2.5 text-xs sm:text-sm font-semibold">
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal('terms')}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.footerTermsLink}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal('privacy')}
                    className={`hover:underline underline-offset-4 transition cursor-pointer ${
                      isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {t.footerPrivacyLink}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Dialect Switcher & Bottom Metadata Row */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`pt-6 border-t flex flex-col lg:flex-row items-center justify-between gap-4 ${
              bgSurface ? '' : isDarkMode ? 'border-slate-800/80' : 'border-slate-200'
            }`}
          >
            {/* Dialect Switcher */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Languages
                  className={`w-4 h-4 shrink-0 ${
                    isDarkMode ? 'text-emerald-400' : 'text-emerald-600'
                  }`}
                />
                <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                  {t.footerDialectTitle}:
                </span>
              </div>

              <div
                role="group"
                aria-label="اختيار اللهجة"
                style={
                  bgSurface
                    ? {
                        backgroundColor: bgSurface.menuItemBg,
                        borderColor: bgSurface.menuBorder,
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1 p-1 rounded-xl border ${
                  bgSurface
                    ? ''
                    : isDarkMode
                    ? 'bg-slate-900 border-slate-800'
                    : 'bg-slate-100 border-slate-200'
                }`}
              >
                {DIALECT_OPTIONS.map((option) => {
                  const isActive = dialect === option.id;
                  const useDarkSurface = bgSurface ? bgSurface.tone === 'dark' : isDarkMode;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setDialect(option.id)}
                      aria-pressed={isActive}
                      data-preserve-colors={isActive ? 'true' : undefined}
                      className={`px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1 ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : useDarkSurface
                          ? 'text-slate-300 hover:text-white hover:bg-white/10'
                          : 'text-slate-700 hover:text-slate-950 hover:bg-black/5'
                      }`}
                    >
                      {isActive && (
                        <Check
                          data-preserve-colors="true"
                          className="w-3 h-3 shrink-0 stroke-[3] text-white"
                        />
                      )}
                      <span data-preserve-colors={isActive ? 'true' : undefined}>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean Unboxed Metadata Line */}
            <div
              className={`text-[11px] sm:text-xs font-semibold text-center ${
                isDarkMode ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              تأسست 2026م · شهادات معتمدة · المملكة العربية السعودية · تدريب وتأهيل لاختبارات قياس والقدرات
            </div>
          </div>

          {/* Closing Copyright + Exact 20-click Secret Trigger on "محفوظة" */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`pt-4 border-t text-center select-none ${
              bgSurface ? '' : isDarkMode ? 'border-slate-800/70' : 'border-slate-200/80'
            }`}
          >
            <p
              className={`text-xs sm:text-sm font-bold leading-relaxed cursor-default select-none ${
                isDarkMode ? 'text-slate-300' : 'text-slate-800'
              }`}
            >
              جميع محتويات المنصة{' '}
              <span
                onClick={handleSecretWordClick}
                className="cursor-default select-none"
              >
                محفوظة
              </span>{' '}
              لمنصة أقسام رعد © 2026م — المصمم مازن محمد محروس — منصة أقسام رعد تضمن لك المئوية بإذن الله ⚡
            </p>
          </div>
        </div>
      </footer>

      {/* Full-Screen Modal (Policies / Usage / Support) */}
      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          dir="rtl"
          className={`fixed inset-0 z-[120] flex flex-col overflow-hidden animate-in fade-in duration-150 text-right ${
            isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
          }`}
        >
          <header
            className={`px-4 sm:px-8 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDarkMode ? 'border-slate-800/90 bg-[#0b1120]/95' : 'border-slate-200 bg-white/95'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  activeModal === 'terms'
                    ? 'bg-blue-500/15 text-blue-500'
                    : activeModal === 'privacy'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : activeModal === 'usage'
                    ? 'bg-purple-500/15 text-purple-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {activeModal === 'terms' ? (
                  <FileText className="w-5 h-5" />
                ) : activeModal === 'privacy' ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : activeModal === 'usage' ? (
                  <BookOpen className="w-5 h-5" />
                ) : (
                  <MessageCircle className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className={`text-base sm:text-xl font-extrabold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  {activeModal === 'terms'
                    ? 'شروط الاستخدام — منصة أقسام رعد'
                    : activeModal === 'privacy'
                    ? 'سياسة الخصوصية وحماية البيانات'
                    : activeModal === 'usage'
                    ? 'طريقة استخدام منصة أقسام رعد'
                    : 'تواصل مع الدعم الفني والمشرف'}
                </h3>
                <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  رعد للقدرات | أقسام
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              aria-label="إغلاق النافذة"
              className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
            >
              <X className="w-4 h-4" />
              <span>إغلاق</span>
            </button>
          </header>

          <main className="flex-1 overflow-y-auto p-4 sm:p-8 flex items-center justify-center">
            <div
              className={`w-full max-w-3xl p-6 sm:p-8 rounded-2xl border space-y-4 text-xs sm:text-sm leading-relaxed ${
                isDarkMode ? 'bg-[#0f1623] border-slate-800 text-slate-200' : 'bg-white border-slate-200 text-slate-800 shadow-sm'
              }`}
            >
              {activeModal === 'terms' && (
                <div className="space-y-4">
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>1. الاستخدام الشخصي للحساب</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      الحساب مخصص لاستخدام طالب واحد فقط؛ يُمنع مشاركة بيانات الدخول أو نشر الحساب مع أطراف أخرى حفاظاً على أمان التقدم الدراسي والنتائج.
                    </p>
                  </div>
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>2. حقوق الملكية الفكرية</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      جميع الشروحات المرئية وبنوك الأسئلة والملفات والأنظمة البرمجية محفوظة لمنصة أقسام رعد، ولا يجوز إعادة توزيعها أو تصويرها أو بيعها خارج المنصة.
                    </p>
                  </div>
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>3. الاشتراكات والتفعيل</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      يتم تفعيل {t.coursesWord} المجانية فورياً، وتُفعّل {t.coursesWord} المدفوعة بعد التحقق من التحويل عبر الدعم المباشر، مع الالتزام بمدة الاشتراك المحددة لكل حساب.
                    </p>
                  </div>
                </div>
              )}

              {activeModal === 'privacy' && (
                <div className="space-y-4">
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>1. البيانات التي نجمعها</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      تُستخدم بياناتك الأساسية (الاسم، البريد أو معرف تليجرام، ونتائج اختباراتك) حصرياً لمتابعة مستواك وتخصيص مجلدات أخطائك وإصدار شهادات التفوق.
                    </p>
                  </div>
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>2. التفضيلات المحلية للمتصفح</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      يتم حفظ إعدادات الراحة البصرية (الوضع الليلي، لون الواجهة، شكل الحواف، واختيار اللهجة) محلياً داخل متصفحك لتوفير سرعة عالية وحماية خصوصيتك.
                    </p>
                  </div>
                  <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <h4 className={`font-extrabold mb-1 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>3. عدم مشاركة البيانات</h4>
                    <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                      لا تقوم منصة أقسام رعد ببيع أو مشاركة بيانات الطلاب مع أي جهات خارجية غير مصرح لها.
                    </p>
                  </div>
                </div>
              )}

              {activeModal === 'usage' && (
                <div className="space-y-4">
                  <div className={`p-4 rounded-xl border flex items-start gap-3 ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <p><strong>1. تسجيل الدخول:</strong> ادخل بحساب تليجرام أو البريد الإلكتروني، واختر القسم أو الدورة المناسبة لك.</p>
                  </div>
                  <div className={`p-4 rounded-xl border flex items-start gap-3 ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <Sparkles className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <p><strong>2. التدرب والمحاكاة:</strong> شاهد الحصة التعريفية والشروحات، ثم اختبر بنفس نظام قياس (نمر أو النظام الأزرق) بوقت أو بدون وقت.</p>
                  </div>
                  <div className={`p-4 rounded-xl border flex items-start gap-3 ${isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <Sparkles className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                    <p><strong>3. المراجعة الذكية:</strong> تُجمع أخطاؤك تلقائياً في مجلد الأخطاء التراكمي لمراجعتها وتصديرها PDF حتى تصل للمئوية.</p>
                  </div>
                </div>
              )}

              {activeModal === 'support' && (
                <div className="space-y-4">
                  <p className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                    فريق الدعم الفني والمشرف متاحان لمساعدتك في التفعيل، الاستفسارات الفنية، وتطوير تجربتك داخل المنصة:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="py-3.5 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>الدعم عبر واتساب</span>
                    </a>
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-preserve-colors="true"
                      className="py-3.5 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition"
                    >
                      <Send className="w-4 h-4 shrink-0" />
                      <span>الدعم عبر تليجرام</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      )}
    </>
  );
};
