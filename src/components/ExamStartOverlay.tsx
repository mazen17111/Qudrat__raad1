import React from 'react';
import {
  Clock,
  Sparkles,
  X,
  ArrowRight,
  ChevronLeft,
  Moon,
  Sun,
  BarChart3,
  Layers,
  Columns2,
  LayoutGrid,
  Check,
  Sliders,
  Zap,
  FileText,
} from 'lucide-react';
import { ContentItem, ExamSystemType } from '../types';
import { useDialect } from '../utils/dialect';
import { ExamThemeMode } from '../utils/examThemePreference';

interface ExamStartOverlayProps {
  exam: ContentItem;
  step: 1 | 2;
  setStep: (step: 1 | 2) => void;
  selectedSystem: ExamSystemType;
  onSelectSystem: (system: ExamSystemType) => void;
  systemThemes: Record<ExamSystemType, ExamThemeMode>;
  onSelectSystemTheme: (system: ExamSystemType, mode: ExamThemeMode) => void;
  resultDisplayMode: 'immediate' | 'my_results';
  onSelectResultDisplayMode: (mode: 'immediate' | 'my_results') => void;
  isStartingExam: boolean;
  onConfirmStart: (isTimed: boolean) => void;
  onLaunchTelegramQuiz?: () => void;
  onLaunchRa3dForms?: () => void;
  onClose: () => void;
}

interface SystemCardMeta {
  id: ExamSystemType;
  title: string;
  oneLineDesc: string;
  detailDesc: string;
  headerBg: string;
  icon: React.ReactNode;
}

export const ExamStartOverlay: React.FC<ExamStartOverlayProps> = ({
  exam,
  step,
  setStep,
  selectedSystem,
  onSelectSystem,
  systemThemes,
  onSelectSystemTheme,
  resultDisplayMode,
  onSelectResultDisplayMode,
  isStartingExam,
  onConfirmStart,
  onLaunchTelegramQuiz,
  onLaunchRa3dForms,
  onClose,
}) => {
  const { t } = useDialect();
  const activeSystemTheme = systemThemes[selectedSystem] || 'dark';
  const isDark = activeSystemTheme === 'dark';

  const systemLabel =
    selectedSystem === 'nimr'
      ? t.examSystemNimrTitle
      : selectedSystem === 'blue'
      ? t.examSystemBlueTitle
      : t.examSystemStandardTitle;

  const systemCards: SystemCardMeta[] = [
    {
      id: 'nimr',
      title: t.examSystemNimrTitle,
      oneLineDesc: 'شريط علوي وقائمة جانبية لمتابعة الأسئلة بدقة',
      detailDesc: t.examSystemNimrDesc,
      headerBg: 'bg-[#008F85]',
      icon: <Layers className="w-5 h-5" />,
    },
    {
      id: 'blue',
      title: t.examSystemBlueTitle,
      oneLineDesc: 'تقسيم عمودين متوازن يفصل السؤال عن مساحة التركيز',
      detailDesc: t.examSystemBlueDesc,
      headerBg: 'bg-[#1D4ED8]',
      icon: <Columns2 className="w-5 h-5" />,
    },
    {
      id: 'standard',
      title: t.examSystemStandardTitle,
      oneLineDesc: 'تنقل أفقي سريع مع سبورة جانبية مفتوحة للحل',
      detailDesc: t.examSystemStandardDesc,
      headerBg: 'bg-[#2563EB]',
      icon: <LayoutGrid className="w-5 h-5" />,
    },
  ];

  const activeMeta = systemCards.find((s) => s.id === selectedSystem) || systemCards[0];

  const renderLivePreview = (sysId: ExamSystemType, previewDark: boolean) => {
    if (sysId === 'nimr') {
      return (
        <div
          className={`w-full rounded-xl border p-3.5 flex flex-col gap-2.5 transition-colors duration-150 ${
            previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
          }`}
          aria-hidden="true"
        >
          <div className="h-6 w-full rounded-lg bg-[#008F85] flex items-center justify-between px-3">
            <span className="text-[11px] font-bold text-white">نظام نمر · محاكي قياس</span>
            <span className="text-[11px] font-semibold text-white/85 tabular-nums">15:00</span>
          </div>
          <div className="flex gap-2.5 h-24 sm:h-28">
            <div
              className={`w-1/4 rounded-lg border p-2 flex flex-col gap-1.5 ${
                previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
              }`}
            >
              <div className="h-2 w-full rounded bg-[#00A59A]/60" />
              <div className="grid grid-cols-3 gap-1 flex-1">
                <span className="rounded bg-emerald-500/80" />
                <span className="rounded bg-sky-500/80" />
                <span className="rounded bg-amber-500/80" />
                <span className={`rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                <span className={`rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                <span className={`rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
              </div>
            </div>
            <div
              className={`flex-1 rounded-lg border p-3 flex flex-col justify-between ${
                previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`h-3 w-4/5 rounded ${previewDark ? 'bg-slate-600' : 'bg-slate-300'}`} />
              <div className="space-y-2">
                <div className={`h-3 w-full rounded ${previewDark ? 'bg-[#142544]' : 'bg-slate-100'}`} />
                <div className="h-3 w-full rounded bg-[#00A59A]/25 border border-[#00A59A]/60" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (sysId === 'blue') {
      return (
        <div
          className={`w-full rounded-xl border p-3.5 flex flex-col gap-2.5 transition-colors duration-150 ${
            previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
          }`}
          aria-hidden="true"
        >
          <div className="h-6 w-full rounded-lg bg-[#1D4ED8] flex items-center justify-between px-3">
            <span className="text-[11px] font-bold text-white">النظام الأزرق · عرض عمودين</span>
            <span className="text-[11px] font-semibold text-white/85 tabular-nums">15:00</span>
          </div>
          <div
            className={`grid grid-cols-2 h-24 sm:h-28 rounded-lg overflow-hidden border ${
              previewDark ? 'border-[#1E3A5F]' : 'border-blue-200'
            }`}
          >
            <div className={`p-3 flex flex-col justify-between ${previewDark ? 'bg-[#0F1B33]' : 'bg-white'}`}>
              <div className="h-3 w-4/5 rounded bg-[#38BDF8]/65" />
              <div className="space-y-2">
                <div className={`h-2.5 w-full rounded ${previewDark ? 'bg-[#142544]' : 'bg-slate-100'}`} />
                <div className="h-2.5 w-4/5 rounded bg-[#1D4ED8]/35 border border-[#38BDF8]/55" />
              </div>
            </div>
            <div
              className={`p-3 border-r flex flex-col justify-center gap-2 ${
                previewDark ? 'bg-[#0B1220] border-[#1E3A5F]' : 'bg-blue-50/55 border-blue-200'
              }`}
            >
              <div className={`h-2.5 w-3/4 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/80'}`} />
              <div className={`h-2 w-1/2 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/60'}`} />
              <div className={`h-2 w-2/3 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/50'}`} />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`w-full rounded-xl border p-3.5 flex flex-col gap-2.5 transition-colors duration-150 ${
          previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
        }`}
        aria-hidden="true"
      >
        <div className="flex items-center gap-1.5">
          <div className="h-5 w-8 rounded bg-[#1D4ED8]" />
          <div className="h-5 w-8 rounded bg-emerald-500/80" />
          <div className={`h-5 w-8 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
          <div className={`h-5 w-8 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
          <span className={`mr-auto text-[11px] font-bold ${previewDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
            العرض المرن
          </span>
        </div>
        <div className="flex gap-2.5 h-24 sm:h-28">
          <div
            className={`flex-1 rounded-lg border p-3 flex flex-col justify-between ${
              previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`h-3 w-3/4 rounded ${previewDark ? 'bg-slate-600' : 'bg-slate-300'}`} />
            <div className="h-3 w-full rounded bg-[#1D4ED8]/30 border border-[#38BDF8]/55" />
          </div>
          <div
            className={`w-1/3 rounded-lg border p-2.5 flex flex-col gap-2 ${
              previewDark ? 'bg-[#0B1220] border-[#1E3A5F]' : 'bg-blue-50/70 border-blue-200'
            }`}
          >
            <div className={`h-2.5 w-2/3 rounded ${previewDark ? 'bg-[#38BDF8]/40' : 'bg-blue-300/75'}`} />
            <div className={`h-2 w-full rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/60'}`} />
            <div className={`h-2 w-4/5 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/50'}`} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      dir="rtl"
      data-exam-selector="true"
      data-exam-dark={isDark ? 'true' : 'false'}
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-y-contain transition-colors duration-150 ${
        isDark ? 'bg-[#070B14] text-[#F1F5F9]' : 'bg-[#F4F7FC] text-slate-900'
      }`}
    >
      {/* Main Container */}
      <div className="relative z-10 min-h-full max-w-5xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col justify-between gap-5">
        {/* Clean Header */}
        <header
          className={`flex items-center justify-between gap-3 pb-4 border-b ${
            isDark ? 'border-[#1E3A5F]' : 'border-blue-200'
          }`}
        >
          <div className="min-w-0 space-y-1">
            <div
              className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                isDark ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{step === 1 ? t.examSelectorStep1Badge : t.examSelectorStep2Badge}</span>
            </div>
            <h2
              className={`text-lg sm:text-2xl font-bold truncate ${
                isDark ? 'text-white' : 'text-slate-950'
              }`}
            >
              {exam.title}
            </h2>
            <div
              className={`flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums ${
                isDark ? 'text-[#94A3B8]' : 'text-slate-600'
              }`}
            >
              <span>{exam.questions?.length || 0} سؤال</span>
              <span aria-hidden="true">·</span>
              <span>{exam.durationMinutes || 15} دقيقة</span>
              <span aria-hidden="true">·</span>
              <span>الهدف {exam.targetPercentage || 90}%</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`h-10 flex items-center gap-1.5 px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              isDark
                ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#CBD5E1] hover:border-[#38BDF8] hover:text-white'
                : 'bg-white border-blue-200 text-slate-800 hover:bg-blue-50'
            }`}
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t.examSelectorCancelBtn}</span>
          </button>
        </header>

        {/* Center Workspace */}
        <div className="flex-1 flex flex-col justify-center space-y-5">
          {step === 1 ? (
            <>
              {/* Segmented Mode Switcher Header */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <h3 className={`text-xl sm:text-2xl font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {t.examSelectorTitle}
                  </h3>
                  <p className={`text-xs sm:text-sm ${isDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                    التبديل فوري ويُحفظ اختيارك ومظهر كل نظام محلياً على جهازك بدون إعادة تحميل
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="تبديل مظهر النظام المختار"
                  className={`inline-flex items-center gap-1 p-1 rounded-xl border shrink-0 self-start sm:self-auto ${
                    isDark
                      ? 'bg-[#0F1B33] border-[#1E3A5F]'
                      : 'bg-white border-blue-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSystemTheme(selectedSystem, 'dark')}
                    aria-pressed={isDark}
                    className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isDark
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>ليلي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSystemTheme(selectedSystem, 'light')}
                    aria-pressed={!isDark}
                    className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      !isDark
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>نهاري</span>
                  </button>
                </div>
              </div>

              {/* 3 Main Systems + Compact Side Strip (كويزات تليجرام & رعد فورمز) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-stretch">
                <div
                  role="radiogroup"
                  aria-label="اختر نظام الاختبار"
                  className={`${
                    onLaunchTelegramQuiz || onLaunchRa3dForms ? 'lg:col-span-9' : 'lg:col-span-12'
                  } grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4`}
                >
                  {systemCards.map((sys) => {
                    const isSelected = selectedSystem === sys.id;
                    const sysTheme = systemThemes[sys.id] || 'dark';
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => onSelectSystem(sys.id)}
                        className={`text-right rounded-2xl p-4 sm:p-5 border transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                          isSelected
                            ? isDark
                              ? 'bg-[#1D4ED8]/18 border-[#38BDF8] text-white'
                              : 'bg-blue-50 border-[#1D4ED8] text-slate-950'
                            : isDark
                            ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#CBD5E1] hover:border-[#38BDF8]/55 hover:bg-[#142544]'
                            : 'bg-white border-blue-100 text-slate-800 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3 w-full">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-10 h-10 rounded-xl ${sys.headerBg} text-white flex items-center justify-center shrink-0`}
                            >
                              {sys.icon}
                            </span>
                            <div className="min-w-0">
                              <h4
                                className={`text-base font-bold truncate ${
                                  isDark ? 'text-white' : 'text-slate-950'
                                }`}
                              >
                                {sys.title}
                              </h4>
                              <div
                                className={`text-[11px] font-semibold mt-0.5 flex items-center gap-1.5 ${
                                  isSelected
                                    ? isDark
                                      ? 'text-[#38BDF8]'
                                      : 'text-[#1D4ED8]'
                                    : isDark
                                    ? 'text-[#94A3B8]'
                                    : 'text-slate-500'
                                }`}
                              >
                                {isSelected ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                    <span>مُفعّل · {sysTheme === 'dark' ? 'ليلي' : 'نهاري'}</span>
                                  </>
                                ) : (
                                  <span>انقر للاختيار · {sysTheme === 'dark' ? 'ليلي' : 'نهاري'}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span
                            aria-hidden="true"
                            className={`mt-1 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-[#38BDF8] bg-[#1D4ED8]'
                                : isDark
                                ? 'border-[#334155]'
                                : 'border-slate-300'
                            }`}
                          >
                            {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                          </span>
                        </div>

                        <p
                          className={`text-xs leading-relaxed line-clamp-1 ${
                            isSelected
                              ? isDark
                                ? 'text-[#DBEAFE]'
                                : 'text-slate-700'
                              : isDark
                              ? 'text-[#94A3B8]'
                              : 'text-slate-600'
                          }`}
                        >
                          {sys.oneLineDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Compact Side Strip: كويزات تليجرام & رعد فورمز */}
                {(onLaunchTelegramQuiz || onLaunchRa3dForms) && (
                  <aside
                    aria-label="طرق عرض إضافية للاختبار"
                    className={`lg:col-span-3 rounded-2xl border p-3 flex flex-col justify-between gap-2.5 ${
                      isDark ? 'bg-[#0B1220] border-[#1E3A5F]' : 'bg-white border-blue-200'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-bold px-1 ${
                        isDark ? 'text-[#94A3B8]' : 'text-slate-500'
                      }`}
                    >
                      أنماط سريعة إضافية
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-1 gap-2 flex-1">
                      {onLaunchTelegramQuiz && (
                        <button
                          type="button"
                          onClick={onLaunchTelegramQuiz}
                          className={`text-right rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition-colors cursor-pointer ${
                            isDark
                              ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-sky-400/70 text-slate-100'
                              : 'bg-sky-50/70 border-sky-200 hover:border-sky-500 text-slate-900'
                          }`}
                        >
                          <span className="w-8 h-8 rounded-lg bg-[#0284c7] text-white flex items-center justify-center shrink-0">
                            <Zap className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">كويزات تليجرام</div>
                            <div className={`text-[10px] truncate ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                              سؤال بسؤال · 20 ث
                            </div>
                          </div>
                        </button>
                      )}

                      {onLaunchRa3dForms && (
                        <button
                          type="button"
                          onClick={onLaunchRa3dForms}
                          className={`text-right rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition-colors cursor-pointer ${
                            isDark
                              ? 'bg-[#0F1B33] border-amber-500/35 hover:border-amber-400 text-slate-100'
                              : 'bg-amber-50/70 border-amber-300 hover:border-amber-600 text-slate-900'
                          }`}
                        >
                          <span
                            className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                            style={{ background: 'linear-gradient(135deg, #b8860b, #d4af37)' }}
                          >
                            <FileText className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">رعد فورمز</div>
                            <div className={`text-[10px] truncate ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                              نموذج ذهبي كامل
                            </div>
                          </div>
                        </button>
                      )}
                    </div>
                  </aside>
                )}
              </div>

              {/* Live Preview Panel (updates instantly with selected system & theme) */}
              <div
                className={`rounded-2xl border p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center ${
                  isDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                }`}
              >
                <div className="md:col-span-5 space-y-2">
                  <div
                    className={`text-xs font-bold flex items-center gap-1.5 ${
                      isDark ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                    }`}
                  >
                    <span>معاينة النظام المختار</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeMeta.title}</span>
                  </div>
                  <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                    {activeMeta.detailDesc}
                  </p>
                  <div className={`text-[11px] font-semibold ${isDark ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                    المظهر الحالي: {isDark ? 'الوضع الليلي' : 'الوضع النهاري'} (محفوظ تلقائياً)
                  </div>
                </div>
                <div className="md:col-span-7">{renderLivePreview(selectedSystem, isDark)}</div>
              </div>

              {/* Result Display Preference */}
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  isDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-blue-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <BarChart3 className={`w-4 h-4 shrink-0 ${isDark ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                  <h5 className={`text-xs sm:text-sm font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {t.examResultQuestion}
                  </h5>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectResultDisplayMode('immediate')}
                    className={`text-right p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      resultDisplayMode === 'immediate'
                        ? isDark
                          ? 'border-[#38BDF8] bg-[#1D4ED8]/18 text-white'
                          : 'border-[#1D4ED8] bg-blue-50 text-slate-950'
                        : isDark
                        ? 'border-[#1E3A5F] bg-[#070B14] text-[#CBD5E1] hover:border-[#38BDF8]/50'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        resultDisplayMode === 'immediate'
                          ? 'border-[#38BDF8] bg-[#1D4ED8]'
                          : isDark
                          ? 'border-[#334155]'
                          : 'border-slate-300'
                      }`}
                    >
                      {resultDisplayMode === 'immediate' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm font-bold">{t.examResultImmediateTitle}</div>
                      <div className={`text-[11px] leading-relaxed ${isDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                        {t.examResultImmediateDesc}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectResultDisplayMode('my_results')}
                    className={`text-right p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      resultDisplayMode === 'my_results'
                        ? isDark
                          ? 'border-emerald-400 bg-emerald-950/35 text-white'
                          : 'border-emerald-600 bg-emerald-50 text-slate-950'
                        : isDark
                        ? 'border-[#1E3A5F] bg-[#070B14] text-[#CBD5E1] hover:border-emerald-400/50'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        resultDisplayMode === 'my_results'
                          ? 'border-emerald-500 bg-emerald-600'
                          : isDark
                          ? 'border-[#334155]'
                          : 'border-slate-300'
                      }`}
                    >
                      {resultDisplayMode === 'my_results' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm font-bold">{t.examResultMyResultsTitle}</div>
                      <div className={`text-[11px] leading-relaxed ${isDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                        {t.examResultMyResultsDesc}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Continue Button */}
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => setStep(2)}
                className="w-full h-12 px-6 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {t.continueToTimeBtnPrefix} ({systemLabel} · {isDark ? 'ليلي' : 'نهاري'})
                </span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          ) : (
            /* ================= STEP 2: Timed vs Untimed Selection ================= */
            <div className="space-y-5">
              <div
                className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${
                  isDark ? 'border-[#1E3A5F]' : 'border-blue-200'
                }`}
              >
                <div className="space-y-1">
                  <h3 className={`text-xl sm:text-2xl font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {t.examStep2Title}
                  </h3>
                  <div className={`flex flex-wrap items-center gap-2 text-xs font-semibold ${isDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                    <span>{systemLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{isDark ? t.examThemeDarkOption : t.examThemeLightOption}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {resultDisplayMode === 'my_results' ? t.examResultMyResultsTitle : t.examResultImmediateTitle}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={`h-10 flex items-center gap-1.5 px-4 rounded-xl text-xs font-bold transition-colors border cursor-pointer ${
                    isDark
                      ? 'bg-[#0F1B33] hover:bg-[#142544] text-[#E2E8F0] border-[#1E3A5F]'
                      : 'bg-white hover:bg-blue-50 text-slate-800 border-blue-200'
                  }`}
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>{t.examStep2EditSystemBtn}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Timed Exam Card */}
                <button
                  type="button"
                  disabled={isStartingExam}
                  onClick={() => !isStartingExam && onConfirmStart(true)}
                  className={`text-right rounded-2xl p-6 border flex flex-col justify-between gap-5 cursor-pointer transition-colors disabled:opacity-60 ${
                    isDark
                      ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]'
                      : 'bg-white border-blue-200 hover:border-[#1D4ED8]'
                  }`}
                >
                  <div className="space-y-3 w-full">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`p-3 rounded-xl border ${
                          isDark
                            ? 'bg-[#1D4ED8]/20 text-[#38BDF8] border-[#38BDF8]/30'
                            : 'bg-blue-50 text-[#1D4ED8] border-blue-200'
                        }`}
                      >
                        <Clock className="w-6 h-6" />
                      </div>
                      <span className={`text-xs font-bold tabular-nums ${isDark ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                        {exam.durationMinutes || 15} دقيقة
                      </span>
                    </div>

                    <h4 className={`text-lg font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                      {t.examTimedTitle}
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                      {t.examTimedDesc}
                    </p>
                  </div>

                  <div
                    data-preserve-colors="true"
                    className="w-full h-11 px-5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Clock className="w-4 h-4" />
                    <span>
                      {isStartingExam ? 'جاري بدء الاختبار...' : `${t.startTimedExamPrefix} (${systemLabel})`}
                    </span>
                  </div>
                </button>

                {/* Untimed Free Training Card */}
                <button
                  type="button"
                  disabled={isStartingExam}
                  onClick={() => !isStartingExam && onConfirmStart(false)}
                  className={`text-right rounded-2xl p-6 border flex flex-col justify-between gap-5 cursor-pointer transition-colors disabled:opacity-60 ${
                    isDark
                      ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-emerald-400'
                      : 'bg-white border-emerald-200 hover:border-emerald-600'
                  }`}
                >
                  <div className="space-y-3 w-full">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`p-3 rounded-xl border ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                        }`}
                      >
                        <Sparkles className="w-6 h-6" />
                      </div>
                      <span className={`text-xs font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                        بدون مؤقت
                      </span>
                    </div>

                    <h4 className={`text-lg font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}>
                      {t.examUntimedTitle}
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                      {t.examUntimedDesc}
                    </p>
                  </div>

                  <div
                    data-preserve-colors="true"
                    className="w-full h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isStartingExam ? 'جاري بدء الاختبار...' : `${t.startUntimedExamPrefix} (${systemLabel})`}
                    </span>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quiet Footer Strip */}
        <footer
          className={`pt-4 border-t flex items-center justify-between gap-3 text-xs ${
            isDark ? 'border-[#1E3A5F] text-[#94A3B8]' : 'border-blue-200 text-slate-600'
          }`}
        >
          <span>منصة أقسام رعد · محاكي قياس الذكي</span>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              isDark ? 'hover:bg-[#0F1B33] text-[#CBD5E1]' : 'hover:bg-blue-100 text-slate-800'
            }`}
          >
            {t.examSelectorCancelBtn}
          </button>
        </footer>
      </div>
    </div>
  );
};
