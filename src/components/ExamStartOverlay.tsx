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
  examTheme: ExamThemeMode;
  isManualTheme: boolean;
  onSelectTheme: (mode: ExamThemeMode) => void;
  resultDisplayMode: 'immediate' | 'my_results';
  onSelectResultDisplayMode: (mode: 'immediate' | 'my_results') => void;
  isStartingExam: boolean;
  onConfirmStart: (isTimed: boolean) => void;
  onClose: () => void;
}

export const ExamStartOverlay: React.FC<ExamStartOverlayProps> = ({
  exam,
  step,
  setStep,
  selectedSystem,
  onSelectSystem,
  examTheme,
  isManualTheme,
  onSelectTheme,
  resultDisplayMode,
  onSelectResultDisplayMode,
  isStartingExam,
  onConfirmStart,
  onClose,
}) => {
  const { t } = useDialect();
  const isDark = examTheme === 'dark';

  const systemLabel =
    selectedSystem === 'nimr'
      ? t.examSystemNimrTitle
      : selectedSystem === 'blue'
      ? t.examSystemBlueTitle
      : t.examSystemStandardTitle;

  return (
    <div
      dir="rtl"
      data-exam-selector="true"
      data-exam-dark={isDark ? 'true' : 'false'}
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-y-contain transition-colors duration-200 ${
        isDark ? 'bg-[#0b1120] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
      }`}
    >
      {/* Subtle Full-Screen Layered Gradient & Geometric Educational Pattern */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Radial ambient gradients matching active system & theme */}
        <div
          className="absolute -top-40 right-[-10%] w-[560px] h-[560px] rounded-full transition-colors duration-300"
          style={{
            background:
              selectedSystem === 'nimr'
                ? isDark
                  ? 'radial-gradient(circle, rgba(0,165,154,0.18) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(0,165,154,0.14) 0%, transparent 70%)'
                : selectedSystem === 'blue'
                ? isDark
                  ? 'radial-gradient(circle, rgba(56,189,248,0.16) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(0,90,140,0.12) 0%, transparent 70%)'
                : isDark
                ? 'radial-gradient(circle, rgba(59,130,246,0.16) 0%, transparent 70%)'
                : 'radial-gradient(circle, rgba(37,99,235,0.1) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-48 left-[-8%] w-[520px] h-[520px] rounded-full transition-colors duration-300"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(14,165,233,0.1) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 70%)',
          }}
        />

        {/* Light Geometric / Educational Coordinate SVG Motifs */}
        <svg
          className={`w-full h-full ${isDark ? 'text-slate-400 opacity-[0.045]' : 'text-slate-700 opacity-[0.045]'}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="examSelectorGeoGrid" width="72" height="72" patternUnits="userSpaceOnUse">
              <path d="M 72 0 L 0 0 0 72" fill="none" stroke="currentColor" strokeWidth="0.75" />
              <circle cx="36" cy="36" r="1.2" fill="currentColor" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#examSelectorGeoGrid)" />
          {/* Right-triangle + circle mathematical diagram watermark lines (crisp linework, no text) */}
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <circle cx="14%" cy="24%" r="96" />
            <polygon points="140,140 240,290 80,290" opacity="0.7" />
            <circle cx="88%" cy="76%" r="120" />
            <rect x="80%" y="14%" width="110" height="110" rx="8" transform="rotate(14 1180 140)" opacity="0.6" />
          </g>
        </svg>
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 min-h-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-8 flex flex-col justify-between gap-4 sm:gap-6">
        {/* Top Navigation Strip */}
        <header
          className={`flex items-center justify-between gap-3 pb-3.5 sm:pb-4 border-b ${
            isDark ? 'border-slate-800/80' : 'border-slate-200'
          }`}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className={isDark ? 'text-teal-400' : 'text-[#00796b]'}>
                {step === 1 ? t.examSelectorStep1Badge : t.examSelectorStep2Badge}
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
            {/* Clean unboxed typographic metadata */}
            <div
              className={`flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums ${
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
        <div className="flex-1 flex flex-col justify-center space-y-6 py-1">
          {step === 1 ? (
            <>
              {/* Title + Compact Dark / Light Switch Bar right above the system cards */}
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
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
                    {t.examSelectorSubtitle}
                  </p>
                </div>

                {/* Theme Switcher Bar (الوضع الليلي 🌙 | الوضع النهاري ☀️) */}
                <div className="flex flex-col sm:items-end gap-1.5 shrink-0 w-full sm:w-auto">
                  <div
                    className={`grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl border shadow-sm w-full sm:w-auto ${
                      isDark
                        ? 'bg-slate-900 border-slate-700/90'
                        : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-bold px-2.5 hidden sm:inline ${
                        isDark ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {t.examThemeSwitchLabel}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectTheme('dark')}
                      data-preserve-colors={isDark ? 'true' : undefined}
                      className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                        isDark
                          ? 'bg-slate-800 text-amber-300 border border-slate-600 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>{t.examThemeDarkOption}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectTheme('light')}
                      data-preserve-colors={!isDark ? 'true' : undefined}
                      className={`flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 ${
                        !isDark
                          ? 'bg-[#005A8C] text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>{t.examThemeLightOption}</span>
                    </button>
                  </div>

                  <span className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isManualTheme ? t.examThemeSavedHint : t.examThemeAutoHint}
                  </span>
                </div>
              </div>

              {/* System Cards Grid (Nimr, Blue, Standard) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                {/* 1. نظام نمر */}
                <button
                  type="button"
                  onClick={() => onSelectSystem('nimr')}
                  className={`group raad-card-interactive text-right rounded-2xl p-4 sm:p-6 border-2 flex flex-col justify-between gap-4 sm:gap-5 cursor-pointer ${
                    selectedSystem === 'nimr'
                      ? isDark
                        ? 'bg-slate-900/95 border-[#00a59a] ring-2 ring-[#00a59a]/30 shadow-2xl shadow-teal-950/50'
                        : 'bg-white border-[#00a59a] ring-2 ring-[#00a59a]/25 shadow-xl'
                      : isDark
                      ? 'bg-slate-900/65 border-slate-800 hover:border-[#00a59a]/60 hover:bg-slate-900'
                      : 'bg-white border-slate-200 hover:border-[#00a59a]/60 hover:shadow-md'
                  }`}
                >
                  <div className="space-y-4 w-full">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          data-preserve-colors="true"
                          className="w-11 h-11 rounded-xl bg-[#00a59a] text-white flex items-center justify-center shadow-md shrink-0"
                        >
                          <Layers className="w-5 h-5" />
                        </div>
                        <div>
                          <div className={`text-[11px] font-bold ${isDark ? 'text-teal-400' : 'text-[#00796b]'}`}>
                            {t.examSystemNimrTag}
                          </div>
                          <h4 className={`text-lg font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                            {t.examSystemNimrTitle}
                          </h4>
                        </div>
                      </div>

                      <div
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                          selectedSystem === 'nimr'
                            ? 'border-[#00a59a] bg-[#00a59a] text-white'
                            : isDark
                            ? 'border-slate-700'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedSystem === 'nimr' && <CheckCircle2 className="w-4 h-4" />}
                      </div>
                    </div>

                    {/* Mini Wireframe Preview Motif of Nimr Layout */}
                    <div
                      className={`w-full h-20 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
                        isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}
                      aria-hidden="true"
                    >
                      <div className="h-2.5 w-full rounded bg-[#00a59a]" />
                      <div className="flex-1 flex gap-1.5">
                        <div
                          className={`w-1/4 rounded border p-1 flex flex-col gap-1 ${
                            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="h-1.5 w-full rounded bg-[#00a59a]/50" />
                          <div className="grid grid-cols-3 gap-0.5 flex-1">
                            <div className="rounded-[2px] bg-emerald-500/70" />
                            <div className="rounded-[2px] bg-sky-500/70" />
                            <div className="rounded-[2px] bg-orange-500/70" />
                          </div>
                        </div>
                        <div
                          className={`flex-1 rounded border p-1.5 flex flex-col justify-between ${
                            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className={`h-2 w-3/4 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                          <div className="space-y-1">
                            <div className={`h-2 w-full rounded ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`} />
                            <div className="h-2 w-full rounded bg-[#00a59a]/25 border border-[#00a59a]/50" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.examSystemNimrDesc}
                    </p>
                  </div>

                  <div
                    className={`w-full pt-3 border-t space-y-1.5 text-[11px] font-bold ${
                      isDark ? 'border-slate-800 text-teal-200/90' : 'border-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00a59a] shrink-0" />
                      <span>{t.examSystemNimrBullet1}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00a59a] shrink-0" />
                      <span>{t.examSystemNimrBullet2}</span>
                    </div>
                  </div>
                </button>

                {/* 2. النظام الأزرق */}
                <button
                  type="button"
                  onClick={() => onSelectSystem('blue')}
                  className={`group raad-card-interactive text-right rounded-2xl p-4 sm:p-6 border-2 flex flex-col justify-between gap-4 sm:gap-5 cursor-pointer ${
                    selectedSystem === 'blue'
                      ? isDark
                        ? 'bg-slate-900/95 border-sky-400 ring-2 ring-sky-400/30 shadow-2xl shadow-sky-950/50'
                        : 'bg-white border-[#005A8C] ring-2 ring-[#005A8C]/25 shadow-xl'
                      : isDark
                      ? 'bg-slate-900/65 border-slate-800 hover:border-sky-500/60 hover:bg-slate-900'
                      : 'bg-white border-slate-200 hover:border-[#005A8C]/60 hover:shadow-md'
                  }`}
                >
                  <div className="space-y-4 w-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          data-preserve-colors="true"
                          className="w-11 h-11 rounded-xl bg-[#005A8C] text-white flex items-center justify-center shadow-md shrink-0"
                        >
                          <Columns2 className="w-5 h-5" />
                        </div>
                        <div>
                          <div className={`text-[11px] font-bold ${isDark ? 'text-sky-400' : 'text-[#005A8C]'}`}>
                            {t.examSystemBlueTag}
                          </div>
                          <h4 className={`text-lg font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                            {t.examSystemBlueTitle}
                          </h4>
                        </div>
                      </div>

                      <div
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                          selectedSystem === 'blue'
                            ? 'border-[#005A8C] bg-[#005A8C] text-white'
                            : isDark
                            ? 'border-slate-700'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedSystem === 'blue' && <CheckCircle2 className="w-4 h-4" />}
                      </div>
                    </div>

                    {/* Mini Wireframe Preview Motif of Blue Split-Screen Layout */}
                    <div
                      className={`w-full h-20 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
                        isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}
                      aria-hidden="true"
                    >
                      <div className="h-2.5 w-full rounded bg-[#005A8C]" />
                      <div className="flex-1 grid grid-cols-2 gap-0 rounded overflow-hidden border border-[#005A8C]/40">
                        <div className={`p-1.5 space-y-1 ${isDark ? 'bg-slate-900' : 'bg-white'}`}>
                          <div className={`h-2 w-4/5 rounded ${isDark ? 'bg-sky-400/50' : 'bg-[#4a148c]/30'}`} />
                          <div className={`h-1.5 w-3/5 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                          <div className={`h-1.5 w-2/3 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                        </div>
                        <div
                          className={`border-r-4 border-[#005A8C] ${
                            isDark ? 'bg-slate-900/70' : 'bg-white'
                          }`}
                        />
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.examSystemBlueDesc}
                    </p>
                  </div>

                  <div
                    className={`w-full pt-3 border-t space-y-1.5 text-[11px] font-bold ${
                      isDark ? 'border-slate-800 text-sky-200/90' : 'border-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span>{t.examSystemBlueBullet1}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span>{t.examSystemBlueBullet2}</span>
                    </div>
                  </div>
                </button>

                {/* 3. النظام الافتراضي للمنصة */}
                <button
                  type="button"
                  onClick={() => onSelectSystem('standard')}
                  className={`group raad-card-interactive text-right rounded-2xl p-4 sm:p-6 border-2 flex flex-col justify-between gap-4 sm:gap-5 cursor-pointer ${
                    selectedSystem === 'standard'
                      ? isDark
                        ? 'bg-slate-900/95 border-blue-400 ring-2 ring-blue-400/30 shadow-2xl shadow-blue-950/50'
                        : 'bg-white border-blue-600 ring-2 ring-blue-600/20 shadow-xl'
                      : isDark
                      ? 'bg-slate-900/65 border-slate-800 hover:border-blue-500/60 hover:bg-slate-900'
                      : 'bg-white border-slate-200 hover:border-blue-500/60 hover:shadow-md'
                  }`}
                >
                  <div className="space-y-4 w-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          data-preserve-colors="true"
                          className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-md shrink-0"
                        >
                          <LayoutGrid className="w-5 h-5" />
                        </div>
                        <div>
                          <div className={`text-[11px] font-bold ${isDark ? 'text-blue-400' : 'text-blue-700'}`}>
                            {t.examSystemStandardTag}
                          </div>
                          <h4 className={`text-lg font-black ${isDark ? 'text-white' : 'text-slate-950'}`}>
                            {t.examSystemStandardTitle}
                          </h4>
                        </div>
                      </div>

                      <div
                        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                          selectedSystem === 'standard'
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : isDark
                            ? 'border-slate-700'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedSystem === 'standard' && <CheckCircle2 className="w-4 h-4" />}
                      </div>
                    </div>

                    {/* Mini Wireframe Preview Motif of Standard Horizontal Layout */}
                    <div
                      className={`w-full h-20 rounded-xl border p-2 flex flex-col gap-1.5 overflow-hidden ${
                        isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}
                      aria-hidden="true"
                    >
                      <div className="flex items-center gap-1">
                        <div className="h-2 w-4 rounded bg-blue-600" />
                        <div className="h-2 w-4 rounded bg-emerald-500/60" />
                        <div className={`h-2 w-4 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                        <div className={`h-2 w-4 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                      </div>
                      <div className="flex-1 flex gap-1.5">
                        <div
                          className={`flex-1 rounded border p-1.5 space-y-1 ${
                            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className={`h-2 w-3/4 rounded ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                          <div className="h-2 w-full rounded bg-blue-500/25 border border-blue-500/40" />
                        </div>
                        <div
                          className={`w-1/3 rounded border ${
                            isDark ? 'bg-slate-900 border-indigo-500/30' : 'bg-indigo-50/70 border-indigo-200'
                          }`}
                        />
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {t.examSystemStandardDesc}
                    </p>
                  </div>

                  <div
                    className={`w-full pt-3 border-t space-y-1.5 text-[11px] font-bold ${
                      isDark ? 'border-slate-800 text-blue-200/90' : 'border-slate-100 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span>{t.examSystemStandardBullet1}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span>{t.examSystemStandardBullet2}</span>
                    </div>
                  </div>
                </button>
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
                  {t.continueToTimeBtnPrefix} ({systemLabel})
                </span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          ) : (
            /* ================= STEP 2: Timed vs Untimed Selection ================= */
            <div className="space-y-6 animate-in fade-in duration-150">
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
          className={`pt-4 border-t flex items-center justify-between gap-3 text-xs ${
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
