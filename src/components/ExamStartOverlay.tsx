import React from 'react';
import {
  Clock,
  Sparkles,
  CheckCircle2,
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
  onClose: () => void;
}

interface SystemCardMeta {
  id: ExamSystemType;
  title: string;
  tag: string;
  desc: string;
  bullet1: string;
  bullet2: string;
  accentHex: string;
  headerBg: string;
  darkRing: string;
  lightRing: string;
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
      tag: t.examSystemNimrTag,
      desc: t.examSystemNimrDesc,
      bullet1: t.examSystemNimrBullet1,
      bullet2: t.examSystemNimrBullet2,
      accentHex: '#00a59a',
      headerBg: 'bg-[#00a59a]',
      darkRing: 'border-[#00a59a] ring-2 ring-[#00a59a]/35 shadow-2xl shadow-teal-950/45',
      lightRing: 'border-[#00a59a] ring-2 ring-[#00a59a]/25 shadow-xl shadow-teal-900/10',
      icon: <Layers className="w-5 h-5" />,
    },
    {
      id: 'blue',
      title: t.examSystemBlueTitle,
      tag: t.examSystemBlueTag,
      desc: t.examSystemBlueDesc,
      bullet1: t.examSystemBlueBullet1,
      bullet2: t.examSystemBlueBullet2,
      accentHex: '#005A8C',
      headerBg: 'bg-[#005A8C]',
      darkRing: 'border-sky-400 ring-2 ring-sky-400/35 shadow-2xl shadow-sky-950/45',
      lightRing: 'border-[#005A8C] ring-2 ring-[#005A8C]/25 shadow-xl shadow-sky-900/10',
      icon: <Columns2 className="w-5 h-5" />,
    },
    {
      id: 'standard',
      title: t.examSystemStandardTitle,
      tag: t.examSystemStandardTag,
      desc: t.examSystemStandardDesc,
      bullet1: t.examSystemStandardBullet1,
      bullet2: t.examSystemStandardBullet2,
      accentHex: '#2563eb',
      headerBg: 'bg-blue-600',
      darkRing: 'border-blue-400 ring-2 ring-blue-400/35 shadow-2xl shadow-blue-950/45',
      lightRing: 'border-blue-600 ring-2 ring-blue-600/25 shadow-xl shadow-blue-900/10',
      icon: <LayoutGrid className="w-5 h-5" />,
    },
  ];

  const renderWireframe = (sysId: ExamSystemType, cardDark: boolean) => {
    if (sysId === 'nimr') {
      return (
        <div
          className={`w-full h-22 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
            cardDark ? 'bg-slate-950/85 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
          aria-hidden="true"
        >
          <div className="h-2.5 w-full rounded bg-[#00a59a] flex items-center justify-between px-1.5">
            <span className="w-6 h-1 rounded bg-white/70" />
            <span className="w-3 h-1 rounded bg-white/70" />
          </div>
          <div className="flex-1 flex gap-1.5">
            <div
              className={`w-1/4 rounded border p-1 flex flex-col gap-1 ${
                cardDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className="h-1.5 w-full rounded bg-[#00a59a]/55" />
              <div className="grid grid-cols-3 gap-0.5 flex-1">
                <div className="rounded-[2px] bg-emerald-500/75" />
                <div className="rounded-[2px] bg-sky-500/75" />
                <div className="rounded-[2px] bg-orange-500/75" />
              </div>
            </div>
            <div
              className={`flex-1 rounded border p-1.5 flex flex-col justify-between ${
                cardDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`h-2 w-3/4 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
              <div className="space-y-1">
                <div className={`h-2 w-full rounded ${cardDark ? 'bg-slate-800' : 'bg-slate-100'}`} />
                <div className="h-2 w-full rounded bg-[#00a59a]/25 border border-[#00a59a]/55" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (sysId === 'blue') {
      return (
        <div
          className={`w-full h-22 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
            cardDark ? 'bg-slate-950/85 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
          aria-hidden="true"
        >
          <div className="h-2.5 w-full rounded bg-[#005A8C] flex items-center justify-between px-1.5">
            <span className="w-8 h-1 rounded bg-white/75" />
            <span className="w-4 h-1 rounded bg-white/75" />
          </div>
          <div className="flex-1 grid grid-cols-2 gap-0 rounded overflow-hidden border border-[#005A8C]/40">
            <div className={`p-1.5 space-y-1 ${cardDark ? 'bg-slate-900' : 'bg-white'}`}>
              <div className={`h-2 w-4/5 rounded ${cardDark ? 'bg-sky-400/50' : 'bg-[#005A8C]/30'}`} />
              <div className={`h-1.5 w-3/5 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
              <div className={`h-1.5 w-2/3 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
            </div>
            <div className={`border-r-4 border-[#005A8C] ${cardDark ? 'bg-slate-900/70' : 'bg-white'}`} />
          </div>
        </div>
      );
    }

    return (
      <div
        className={`w-full h-22 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
          cardDark ? 'bg-slate-950/85 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
        aria-hidden="true"
      >
        <div className="flex items-center gap-1">
          <div className="h-2 w-5 rounded bg-blue-600" />
          <div className="h-2 w-5 rounded bg-emerald-500/70" />
          <div className={`h-2 w-5 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
          <div className={`h-2 w-5 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
        </div>
        <div className="flex-1 flex gap-1.5">
          <div
            className={`flex-1 rounded border p-1.5 space-y-1 ${
              cardDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`h-2 w-3/4 rounded ${cardDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
            <div className="h-2 w-full rounded bg-blue-500/25 border border-blue-500/45" />
          </div>
          <div
            className={`w-1/3 rounded border ${
              cardDark ? 'bg-slate-900 border-indigo-500/35' : 'bg-indigo-50/80 border-indigo-200'
            }`}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      dir="rtl"
      data-exam-selector="true"
      data-exam-dark={isDark ? 'true' : 'false'}
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-y-contain transition-colors duration-200 ${
        isDark ? 'bg-[#090f1d] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
      }`}
    >
      {/* Subtle Full-Screen Layered Architectural Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-36 right-[-8%] w-[540px] h-[540px] rounded-full transition-colors duration-300"
          style={{
            background:
              selectedSystem === 'nimr'
                ? isDark
                  ? 'radial-gradient(circle, rgba(0,165,154,0.20) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(0,165,154,0.14) 0%, transparent 70%)'
                : selectedSystem === 'blue'
                ? isDark
                  ? 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(0,90,140,0.14) 0%, transparent 70%)'
                : isDark
                ? 'radial-gradient(circle, rgba(59,130,246,0.18) 0%, transparent 70%)'
                : 'radial-gradient(circle, rgba(37,99,235,0.12) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-44 left-[-6%] w-[500px] h-[500px] rounded-full transition-colors duration-300"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(16,185,129,0.11) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(14,165,233,0.10) 0%, transparent 70%)',
          }}
        />
        <svg
          className={`w-full h-full ${isDark ? 'text-slate-400 opacity-[0.04]' : 'text-slate-700 opacity-[0.04]'}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="examStudioGridV2" width="64" height="64" patternUnits="userSpaceOnUse">
              <path d="M 64 0 L 0 0 0 64" fill="none" stroke="currentColor" strokeWidth="0.7" />
              <circle cx="32" cy="32" r="1.1" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#examStudioGridV2)" />
        </svg>
      </div>

      {/* Main Container */}
      <div className="relative z-10 min-h-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col justify-between gap-4 sm:gap-5">
        {/* Top Studio Navigation Strip */}
        <header
          className={`flex items-center justify-between gap-3 pb-3.5 border-b ${
            isDark ? 'border-slate-800/80' : 'border-slate-200/90'
          }`}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <span
                className="inline-flex items-center gap-1.5"
                style={{
                  color:
                    selectedSystem === 'nimr'
                      ? '#00a59a'
                      : selectedSystem === 'blue'
                      ? isDark
                        ? '#38bdf8'
                        : '#005A8C'
                      : isDark
                      ? '#60a5fa'
                      : '#2563eb',
                }}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{step === 1 ? t.examSelectorStep1Badge : t.examSelectorStep2Badge}</span>
              </span>
            </div>
            <h2
              className={`text-lg sm:text-2xl font-black truncate ${
                isDark ? 'text-white' : 'text-slate-950'
              }`}
              style={{ textWrap: 'balance' }}
            >
              {exam.title}
            </h2>
            <div
              className={`flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums ${
                isDark ? 'text-slate-400' : 'text-slate-600'
              }`}
            >
              <span>{exam.questions?.length || 0} سؤال</span>
              <span aria-hidden="true">·</span>
              <span>{exam.durationMinutes || 15} دقيقة</span>
              <span aria-hidden="true">·</span>
              <span>الهدف %{exam.targetPercentage || 90}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
              isDark
                ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{t.examSelectorCancelBtn}</span>
          </button>
        </header>

        {/* Center Workspace */}
        <div className="flex-1 flex flex-col justify-center space-y-5 py-1">
          {step === 1 ? (
            <>
              {/* Title + Active System Summary */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <h3
                    className={`text-xl sm:text-3xl font-black tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-950'
                    }`}
                    style={{ textWrap: 'balance' }}
                  >
                    {t.examSelectorTitle}
                  </h3>
                  <p className={`text-xs sm:text-sm ${isDark ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
                    لكل نظام زر تحكم علوي مستقل لاختيار الوضع الليلي أو النهاري ويتم حفظ اختيار كل نظام تلقائياً
                  </p>
                </div>

                <div
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-black shrink-0 ${
                    isDark
                      ? 'bg-slate-900/90 border-slate-700 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-800 shadow-xs'
                  }`}
                >
                  <span>النظام المختار:</span>
                  <span
                    style={{
                      color:
                        selectedSystem === 'nimr'
                          ? '#00a59a'
                          : selectedSystem === 'blue'
                          ? isDark
                            ? '#38bdf8'
                            : '#005A8C'
                          : '#2563eb',
                    }}
                  >
                    {systemLabel}
                  </span>
                  <span className="opacity-40">·</span>
                  <span className="inline-flex items-center gap-1">
                    {isDark ? <Moon className="w-3.5 h-3.5 text-amber-300" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                    <span>{isDark ? 'ليلي' : 'نهاري'}</span>
                  </span>
                </div>
              </div>

              {/* 3 Independent System Studio Columns (Each with its OWN Top Control Header + Per-System Light/Dark Toggle) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                {systemCards.map((sys) => {
                  const cardMode = systemThemes[sys.id] || 'dark';
                  const cardDark = cardMode === 'dark';
                  const isSelected = selectedSystem === sys.id;

                  return (
                    <div key={sys.id} className="flex flex-col">
                      {/* TOP INDEPENDENT SYSTEM CONTROL BAR ABOVE THE CARD */}
                      <div
                        className={`rounded-t-2xl border border-b-0 px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                          cardDark
                            ? 'bg-slate-900/95 border-slate-700/90 text-slate-100'
                            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
                        }`}
                      >
                        {/* Top System Selection Button */}
                        <button
                          type="button"
                          onClick={() => onSelectSystem(sys.id)}
                          data-preserve-colors={isSelected ? 'true' : undefined}
                          style={
                            isSelected
                              ? { backgroundColor: sys.accentHex, borderColor: sys.accentHex }
                              : undefined
                          }
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition cursor-pointer whitespace-nowrap ${
                            isSelected
                              ? 'text-white shadow-sm'
                              : cardDark
                              ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                              : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                              <span>النظام المعتمد</span>
                            </>
                          ) : (
                            <span>اختيار النظام</span>
                          )}
                        </button>

                        {/* Independent Dark / Light Switch for THIS System Only */}
                        <div
                          role="group"
                          aria-label={`مظهر ${sys.title}`}
                          className={`inline-flex items-center gap-1 p-0.5 rounded-lg border ${
                            cardDark
                              ? 'bg-slate-950 border-slate-800'
                              : 'bg-slate-100 border-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSystemTheme(sys.id, 'dark');
                              if (!isSelected) onSelectSystem(sys.id);
                            }}
                            aria-pressed={cardDark}
                            data-preserve-colors={cardDark ? 'true' : undefined}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-black transition cursor-pointer whitespace-nowrap ${
                              cardDark
                                ? 'bg-slate-800 text-amber-300 border border-slate-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-950'
                            }`}
                            title={`تشغيل ${sys.title} بالوضع الليلي`}
                          >
                            <Moon className="w-3 h-3" />
                            <span>ليلي</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onSelectSystemTheme(sys.id, 'light');
                              if (!isSelected) onSelectSystem(sys.id);
                            }}
                            aria-pressed={!cardDark}
                            data-preserve-colors={!cardDark ? 'true' : undefined}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-black transition cursor-pointer whitespace-nowrap ${
                              !cardDark
                                ? 'bg-white text-slate-950 border border-slate-300 shadow-xs'
                                : 'text-slate-400 hover:text-white'
                            }`}
                            title={`تشغيل ${sys.title} بالوضع النهاري`}
                          >
                            <Sun className="w-3 h-3 text-amber-500" />
                            <span>نهاري</span>
                          </button>
                        </div>
                      </div>

                      {/* SYSTEM CARD BODY (Reflects its OWN Independent Light/Dark Mode!) */}
                      <button
                        type="button"
                        onClick={() => onSelectSystem(sys.id)}
                        className={`flex-1 group raad-card-interactive text-right rounded-b-2xl p-4 sm:p-5 border-2 flex flex-col justify-between gap-4 cursor-pointer transition-all ${
                          isSelected
                            ? cardDark
                              ? `bg-slate-900/95 ${sys.darkRing}`
                              : `bg-white ${sys.lightRing}`
                            : cardDark
                            ? 'bg-slate-900/75 border-slate-800 hover:border-slate-600 hover:bg-slate-900'
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-md'
                        }`}
                      >
                        <div className="space-y-3.5 w-full">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div
                                data-preserve-colors="true"
                                className={`w-11 h-11 rounded-xl ${sys.headerBg} text-white flex items-center justify-center shadow-md shrink-0`}
                              >
                                {sys.icon}
                              </div>
                              <div>
                                <div
                                  className="text-[11px] font-extrabold"
                                  style={{
                                    color:
                                      sys.id === 'nimr'
                                        ? cardDark
                                          ? '#2dd4bf'
                                          : '#00796b'
                                        : sys.id === 'blue'
                                        ? cardDark
                                          ? '#38bdf8'
                                          : '#005A8C'
                                        : cardDark
                                        ? '#60a5fa'
                                        : '#1d4ed8',
                                  }}
                                >
                                  {sys.tag}
                                </div>
                                <h4 className={`text-lg font-black ${cardDark ? 'text-white' : 'text-slate-950'}`}>
                                  {sys.title}
                                </h4>
                              </div>
                            </div>

                            <div
                              style={
                                isSelected
                                  ? { borderColor: sys.accentHex, backgroundColor: sys.accentHex }
                                  : undefined
                              }
                              className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                                isSelected
                                  ? 'text-white'
                                  : cardDark
                                  ? 'border-slate-700'
                                  : 'border-slate-300'
                              }`}
                            >
                              {isSelected && <CheckCircle2 className="w-4 h-4" />}
                            </div>
                          </div>

                          {renderWireframe(sys.id, cardDark)}

                          <p className={`text-xs leading-relaxed ${cardDark ? 'text-slate-300' : 'text-slate-600'}`}>
                            {sys.desc}
                          </p>
                        </div>

                        <div
                          className={`w-full pt-3 border-t space-y-1.5 text-[11px] font-bold ${
                            cardDark ? 'border-slate-800 text-slate-200' : 'border-slate-100 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: sys.accentHex }} />
                            <span>{sys.bullet1}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: sys.accentHex }} />
                            <span>{sys.bullet2}</span>
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Result Display Preference */}
              <div
                className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
                  isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <h5 className={`text-xs sm:text-sm font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {t.examResultQuestion}
                  </h5>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectResultDisplayMode('immediate')}
                    className={`text-right p-3.5 rounded-xl border-2 transition cursor-pointer flex items-start gap-3 ${
                      resultDisplayMode === 'immediate'
                        ? isDark
                          ? 'border-sky-400 bg-sky-950/35 text-white'
                          : 'border-blue-600 bg-blue-50/50 text-slate-950'
                        : isDark
                        ? 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        resultDisplayMode === 'immediate'
                          ? 'border-blue-500 bg-blue-500'
                          : isDark
                          ? 'border-slate-600'
                          : 'border-slate-300'
                      }`}
                    >
                      {resultDisplayMode === 'immediate' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm font-black">{t.examResultImmediateTitle}</div>
                      <div className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {t.examResultImmediateDesc}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectResultDisplayMode('my_results')}
                    className={`text-right p-3.5 rounded-xl border-2 transition cursor-pointer flex items-start gap-3 ${
                      resultDisplayMode === 'my_results'
                        ? isDark
                          ? 'border-emerald-400 bg-emerald-950/35 text-white'
                          : 'border-[#006837] bg-emerald-50/60 text-slate-950'
                        : isDark
                        ? 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                        : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        resultDisplayMode === 'my_results'
                          ? 'border-emerald-600 bg-emerald-600'
                          : isDark
                          ? 'border-slate-600'
                          : 'border-slate-300'
                      }`}
                    >
                      {resultDisplayMode === 'my_results' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm font-black">{t.examResultMyResultsTitle}</div>
                      <div className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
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
                className={`w-full py-4 px-6 rounded-2xl text-white font-black text-sm sm:text-base shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
                  selectedSystem === 'nimr'
                    ? 'bg-[#00a59a] hover:bg-[#008f85] shadow-teal-600/25'
                    : selectedSystem === 'blue'
                    ? 'bg-[#005A8C] hover:bg-[#004870] shadow-[#005A8C]/25'
                    : 'bg-blue-600 hover:bg-blue-500 shadow-blue-600/25'
                }`}
              >
                <span>
                  {t.continueToTimeBtnPrefix} ({systemLabel} · {isDark ? 'ليلي' : 'نهاري'})
                </span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          ) : (
            /* ================= STEP 2: Timed vs Untimed Selection ================= */
            <div className="space-y-6">
              <div
                className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className="space-y-1">
                  <h3 className={`text-xl sm:text-2xl font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                    {t.examStep2Title}
                  </h3>
                  <div className={`flex flex-wrap items-center gap-2 text-xs font-bold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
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
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition border cursor-pointer ${
                    isDark
                      ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                      : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                  }`}
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>{t.examStep2EditSystemBtn}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Timed Exam Card */}
                <button
                  type="button"
                  disabled={isStartingExam}
                  onClick={() => !isStartingExam && onConfirmStart(true)}
                  className={`group raad-card-interactive text-right rounded-3xl p-6 sm:p-7 border-2 flex flex-col justify-between gap-6 cursor-pointer disabled:opacity-60 ${
                    isDark
                      ? 'bg-slate-900/90 border-blue-500/40 hover:border-blue-400 hover:bg-slate-900'
                      : 'bg-white border-blue-300 hover:border-blue-600 shadow-md hover:shadow-xl'
                  }`}
                >
                  <div className="space-y-3 w-full">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`p-3 rounded-2xl border ${
                          isDark
                            ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                            : 'bg-blue-50 text-blue-600 border-blue-200'
                        }`}
                      >
                        <Clock className="w-7 h-7" />
                      </div>
                      <span className={`text-xs font-black tabular-nums ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                        {exam.durationMinutes || 15} دقيقة
                      </span>
                    </div>

                    <h4 className={`text-xl font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                      {t.examTimedTitle}
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.examTimedDesc}
                    </p>
                  </div>

                  <div
                    data-preserve-colors="true"
                    className="w-full py-3.5 px-5 rounded-2xl bg-blue-600 group-hover:bg-blue-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md"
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
                  className={`group raad-card-interactive text-right rounded-3xl p-6 sm:p-7 border-2 flex flex-col justify-between gap-6 cursor-pointer disabled:opacity-60 ${
                    isDark
                      ? 'bg-slate-900/90 border-emerald-500/40 hover:border-emerald-400 hover:bg-slate-900'
                      : 'bg-white border-emerald-300 hover:border-emerald-600 shadow-md hover:shadow-xl'
                  }`}
                >
                  <div className="space-y-3 w-full">
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`p-3 rounded-2xl border ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                        }`}
                      >
                        <Sparkles className="w-7 h-7" />
                      </div>
                      <span className={`text-xs font-black ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        بدون مؤقت
                      </span>
                    </div>

                    <h4 className={`text-xl font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                      {t.examUntimedTitle}
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.examUntimedDesc}
                    </p>
                  </div>

                  <div
                    data-preserve-colors="true"
                    className="w-full py-3.5 px-5 rounded-2xl bg-emerald-600 group-hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md"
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
          className={`pt-3.5 border-t flex items-center justify-between gap-3 text-xs ${
            isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-200 text-slate-600'
          }`}
        >
          <span>منصة أقسام رعد · محاكي قياس الذكي</span>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
              isDark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-200 text-slate-800'
            }`}
          >
            {t.examSelectorCancelBtn}
          </button>
        </footer>
      </div>
    </div>
  );
};
