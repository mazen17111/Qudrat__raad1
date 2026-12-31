import React from 'react';
import {
  Check,
  Columns2,
  Layers,
  LayoutGrid,
  Moon,
  Sun,
} from 'lucide-react';
import { ExamSystemType } from '../types';
import { useDialect } from '../utils/dialect';
import { ExamThemeMode } from '../utils/examThemePreference';

export interface ExamSystemOptionMeta {
  id: ExamSystemType;
  title: string;
  shortDesc: string;
  detailDesc: string;
  accentColor: string;
  headerBg: string;
  icon: React.ReactNode;
}

interface ExamSystemSwitcherProps {
  selectedSystem: ExamSystemType;
  onSelectSystem: (system: ExamSystemType) => void;
  systemThemes: Record<ExamSystemType, ExamThemeMode>;
  onSelectSystemTheme?: (system: ExamSystemType, mode: ExamThemeMode) => void;
  isDarkMode?: boolean;
  showPreview?: boolean;
  compact?: boolean;
  heading?: string;
}

export const ExamSystemSwitcher: React.FC<ExamSystemSwitcherProps> = ({
  selectedSystem,
  onSelectSystem,
  systemThemes,
  onSelectSystemTheme,
  isDarkMode = true,
  showPreview = true,
  compact = false,
  heading,
}) => {
  const { t } = useDialect();

  const options: ExamSystemOptionMeta[] = [
    {
      id: 'nimr',
      title: t.examSystemNimrTitle,
      shortDesc: 'شريط علوي وقائمة جانبية لمتابعة الأسئلة أولاً بأول',
      detailDesc: t.examSystemNimrDesc,
      accentColor: '#0EA5A0',
      headerBg: 'bg-[#008F85]',
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: 'blue',
      title: t.examSystemBlueTitle,
      shortDesc: 'عرض عمودين متوازن يفصل السؤال عن مساحة التركيز',
      detailDesc: t.examSystemBlueDesc,
      accentColor: '#38BDF8',
      headerBg: 'bg-[#1D4ED8]',
      icon: <Columns2 className="w-4 h-4" />,
    },
    {
      id: 'standard',
      title: t.examSystemStandardTitle,
      shortDesc: 'تنقل أفقي سريع مع سبورة جانبية مدمجة للحل',
      detailDesc: t.examSystemStandardDesc,
      accentColor: '#60A5FA',
      headerBg: 'bg-[#2563EB]',
      icon: <LayoutGrid className="w-4 h-4" />,
    },
  ];

  const activeMeta = options.find((o) => o.id === selectedSystem) || options[0];
  const activeMode: ExamThemeMode = systemThemes[selectedSystem] || (isDarkMode ? 'dark' : 'light');
  const previewDark = activeMode === 'dark';

  const renderPreview = () => {
    if (selectedSystem === 'nimr') {
      return (
        <div
          className={`rounded-xl border p-3 transition-colors duration-150 ${
            previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
          }`}
        >
          <div className="h-5 w-full rounded-md bg-[#008F85] flex items-center justify-between px-2.5 mb-2.5">
            <span className="text-[10px] font-bold text-white whitespace-nowrap">نظام نمر · محاكي قياس</span>
            <span className="text-[10px] font-semibold text-white/85 tabular-nums">12:40</span>
          </div>
          <div className="flex gap-2.5 h-20">
            <div
              className={`w-1/4 rounded-lg border p-1.5 flex flex-col gap-1.5 ${
                previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
              }`}
            >
              <div className="h-2 w-3/4 rounded bg-[#00A59A]/60" />
              <div className="grid grid-cols-3 gap-1 flex-1">
                <span className="rounded-sm bg-emerald-500/80" />
                <span className="rounded-sm bg-sky-500/80" />
                <span className="rounded-sm bg-amber-500/80" />
                <span className={`rounded-sm ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                <span className={`rounded-sm ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                <span className={`rounded-sm ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
              </div>
            </div>
            <div
              className={`flex-1 rounded-lg border p-2 flex flex-col justify-between ${
                previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`h-2.5 w-4/5 rounded ${previewDark ? 'bg-slate-600' : 'bg-slate-300'}`} />
              <div className="space-y-1.5">
                <div className={`h-2.5 w-full rounded ${previewDark ? 'bg-[#142544]' : 'bg-slate-100'}`} />
                <div className="h-2.5 w-full rounded bg-[#00A59A]/25 border border-[#00A59A]/60" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (selectedSystem === 'blue') {
      return (
        <div
          className={`rounded-xl border p-3 transition-colors duration-150 ${
            previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
          }`}
        >
          <div className="h-5 w-full rounded-md bg-[#1D4ED8] flex items-center justify-between px-2.5 mb-2.5">
            <span className="text-[10px] font-bold text-white whitespace-nowrap">النظام الأزرق · عرض عمودين</span>
            <span className="text-[10px] font-semibold text-white/85 tabular-nums">12:40</span>
          </div>
          <div
            className={`grid grid-cols-2 h-20 rounded-lg overflow-hidden border ${
              previewDark ? 'border-[#1E3A5F]' : 'border-blue-200'
            }`}
          >
            <div className={`p-2 flex flex-col justify-between ${previewDark ? 'bg-[#0F1B33]' : 'bg-white'}`}>
              <div className="h-2.5 w-4/5 rounded bg-[#38BDF8]/65" />
              <div className="space-y-1.5">
                <div className={`h-2 w-full rounded ${previewDark ? 'bg-[#142544]' : 'bg-slate-100'}`} />
                <div className="h-2 w-3/4 rounded bg-[#1D4ED8]/35 border border-[#38BDF8]/50" />
              </div>
            </div>
            <div
              className={`p-2 border-r flex flex-col justify-center gap-1.5 ${
                previewDark
                  ? 'bg-[#0B1220] border-[#1E3A5F]'
                  : 'bg-blue-50/50 border-blue-200'
              }`}
            >
              <div className={`h-2 w-3/4 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/70'}`} />
              <div className={`h-2 w-1/2 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/60'}`} />
              <div className={`h-2 w-2/3 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/50'}`} />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`rounded-xl border p-3 transition-colors duration-150 ${
          previewDark ? 'bg-[#070B14] border-[#1E3A5F]' : 'bg-[#F8FAFC] border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5 mb-2.5">
          <span className="h-4 w-7 rounded bg-[#1D4ED8]" />
          <span className="h-4 w-7 rounded bg-emerald-500/80" />
          <span className={`h-4 w-7 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
          <span className={`h-4 w-7 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
          <span className={`mr-auto text-[10px] font-bold ${previewDark ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
            العرض المرن
          </span>
        </div>
        <div className="flex gap-2.5 h-20">
          <div
            className={`flex-1 rounded-lg border p-2 flex flex-col justify-between ${
              previewDark ? 'bg-[#0F1B33] border-[#1E3A5F]' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`h-2.5 w-3/4 rounded ${previewDark ? 'bg-slate-600' : 'bg-slate-300'}`} />
            <div className="h-2.5 w-full rounded bg-[#1D4ED8]/30 border border-[#38BDF8]/50" />
          </div>
          <div
            className={`w-1/3 rounded-lg border p-2 flex flex-col gap-1.5 ${
              previewDark ? 'bg-[#0B1220] border-[#1E3A5F]' : 'bg-blue-50/70 border-blue-200'
            }`}
          >
            <div className={`h-2 w-2/3 rounded ${previewDark ? 'bg-[#38BDF8]/40' : 'bg-blue-300/70'}`} />
            <div className={`h-1.5 w-full rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/60'}`} />
            <div className={`h-1.5 w-4/5 rounded ${previewDark ? 'bg-[#1E3A5F]' : 'bg-blue-200/50'}`} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3" dir="rtl">
      {/* Header Row + Quick Theme Switch for Active System */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4
            className={`font-bold ${
              compact ? 'text-xs' : 'text-sm'
            } ${isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-900'}`}
          >
            {heading || 'نظام عرض الاختبار'}
          </h4>
          {!compact && (
            <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
              يتم تطبيق النظام وحفظ اختيارك تلقائياً على جهازك بدون إعادة تحميل
            </p>
          )}
        </div>

        {onSelectSystemTheme && (
          <div
            role="group"
            aria-label="مظهر نظام الاختبار المختار"
            className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 ${
              isDarkMode
                ? 'bg-[#070B14] border-[#1E3A5F]'
                : 'bg-slate-100 border-blue-200'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectSystemTheme(selectedSystem, 'dark')}
              aria-pressed={activeMode === 'dark'}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                activeMode === 'dark'
                  ? 'bg-[#1D4ED8] text-white'
                  : isDarkMode
                  ? 'text-[#94A3B8] hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Moon className="w-3 h-3" />
              <span>ليلي</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectSystemTheme(selectedSystem, 'light')}
              aria-pressed={activeMode === 'light'}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                activeMode === 'light'
                  ? 'bg-white text-slate-900 border border-slate-300'
                  : isDarkMode
                  ? 'text-[#94A3B8] hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Sun className="w-3 h-3 text-amber-500" />
              <span>نهاري</span>
            </button>
          </div>
        )}
      </div>

      {/* Segmented Mode Switcher Cards */}
      <div
        role="radiogroup"
        aria-label="اختيار نظام الاختبار"
        className={`grid grid-cols-1 ${
          compact ? 'sm:grid-cols-3 gap-2' : 'md:grid-cols-3 gap-3'
        }`}
      >
        {options.map((opt) => {
          const isSelected = selectedSystem === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelectSystem(opt.id)}
              className={`text-right rounded-xl border transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                compact ? 'p-2.5' : 'p-3.5'
              } ${
                isSelected
                  ? isDarkMode
                    ? 'bg-[#1D4ED8]/18 border-[#38BDF8] text-white'
                    : 'bg-blue-50 border-[#1D4ED8] text-slate-950'
                  : isDarkMode
                  ? 'bg-[#070B14] border-[#1E3A5F] text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:bg-[#0F1B33]'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-blue-300 hover:bg-blue-50/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg ${opt.headerBg} text-white flex items-center justify-center shrink-0`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`font-bold truncate ${
                        compact ? 'text-xs' : 'text-[13px]'
                      } ${isDarkMode ? 'text-white' : 'text-slate-950'}`}
                    >
                      {opt.title}
                    </div>
                    {isSelected && (
                      <div
                        className={`text-[10px] font-bold flex items-center gap-1 mt-0.5 ${
                          isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>نشط الآن</span>
                      </div>
                    )}
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`mt-1 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'border-[#38BDF8] bg-[#1D4ED8]'
                      : isDarkMode
                      ? 'border-[#334155]'
                      : 'border-slate-300'
                  }`}
                >
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
              </div>

              <p
                className={`text-[11px] leading-snug line-clamp-1 ${
                  isSelected
                    ? isDarkMode
                      ? 'text-[#DBEAFE]'
                      : 'text-slate-700'
                    : isDarkMode
                    ? 'text-[#94A3B8]'
                    : 'text-slate-500'
                }`}
              >
                {opt.shortDesc}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Preview Strip */}
      {showPreview && (
        <div
          className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center gap-3 ${
            isDarkMode
              ? 'bg-[#0B1220] border-[#1E3A5F]'
              : 'bg-white border-blue-200'
          }`}
        >
          <div className="sm:w-5/12 space-y-1 min-w-0">
            <div
              className={`text-[11px] font-bold ${
                isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'
              }`}
            >
              معاينة فورية · {activeMeta.title} ({previewDark ? 'ليلي' : 'نهاري'})
            </div>
            <p className={`text-xs leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
              {activeMeta.detailDesc}
            </p>
          </div>
          <div className="flex-1 min-w-0">{renderPreview()}</div>
        </div>
      )}
    </div>
  );
};
