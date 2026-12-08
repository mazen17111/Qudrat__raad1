import React from 'react';
import { RefreshCw, Zap, ChevronRight, Clock, CheckCircle2 } from 'lucide-react';
import { BackgroundSurfacePalette } from '../utils/backgroundTheme';

interface CatalogWaitingCardProps {
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
  primaryColor?: string;
  isRetrying?: boolean;
  onRetry?: () => void;
  onBackToCourses?: () => void;
  onContinue?: () => void;
  continueLabel?: string;
}

export const CatalogWaitingCard: React.FC<CatalogWaitingCardProps> = ({
  isDarkMode,
  bgSurface,
  primaryColor = '#2563eb',
  isRetrying = false,
  onRetry,
  onBackToCourses,
  onContinue,
  continueLabel = 'حسناً، متابعة للمنصة',
}) => {
  return (
    <div
      data-bg-surface={bgSurface?.tone}
      style={
        bgSurface
          ? {
              backgroundColor: bgSurface.menuBg,
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
              backdropFilter: 'blur(16px)',
            }
          : undefined
      }
      className={`relative overflow-hidden rounded-3xl border p-8 sm:p-12 text-center shadow-xl transition-colors ${
        bgSurface
          ? ''
          : isDarkMode
          ? 'bg-gradient-to-br from-[#0f172a] via-[#111c33] to-[#0b1120] border-slate-800 text-slate-100'
          : 'bg-gradient-to-br from-white via-slate-50 to-blue-50/60 border-slate-200 text-slate-900'
      }`}
    >
      {/* Subtle Decorative Radial Highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full blur-3xl opacity-20"
        style={{ background: primaryColor }}
      />

      <div className="relative z-10 max-w-lg mx-auto space-y-5">
        <div
          data-preserve-colors="true"
          style={{
            background: `linear-gradient(135deg, ${primaryColor}, #f59e0b)`,
          }}
          className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center text-white shadow-lg shadow-amber-500/20"
        >
          <Zap className="w-8 h-8 fill-white/90" />
        </div>

        <div className="space-y-3">
          <h3
            className={`text-xl sm:text-2xl font-black tracking-tight leading-snug ${
              bgSurface ? '' : isDarkMode ? 'text-white' : 'text-slate-950'
            }`}
          >
            تعالى بعد شوية .. بنظبط المحتوى والمنصة ⚡😉
          </h3>

          <div
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl border text-sm sm:text-base font-black ${
              isDarkMode
                ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                : 'bg-amber-50 border-amber-300 text-amber-800'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>تعال الساعة 11</span>
          </div>

          <p
            className={`text-xs sm:text-sm leading-relaxed max-w-md mx-auto ${
              bgSurface
                ? 'opacity-85'
                : isDarkMode
                ? 'text-slate-300'
                : 'text-slate-600'
            }`}
          >
            حسابك وبياناتك محفوظة بالكامل، ونُكمل حالياً تجهيز وتحديث الدورات والمحتوى لتعمل معك بأفضل شكل.
          </p>
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
          {onContinue && (
            <button
              type="button"
              onClick={onContinue}
              data-preserve-colors="true"
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-white font-extrabold text-sm shadow-md hover:opacity-95 active:scale-[0.98] transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{continueLabel}</span>
            </button>
          )}

          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isRetrying}
              data-preserve-colors={!onContinue ? 'true' : undefined}
              style={!onContinue ? { backgroundColor: primaryColor } : undefined}
              className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-extrabold text-sm transition cursor-pointer disabled:opacity-70 ${
                !onContinue
                  ? 'text-white shadow-md hover:opacity-95 active:scale-[0.98]'
                  : isDarkMode
                  ? 'bg-slate-900/70 border border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>{isRetrying ? 'جاري التحقق...' : 'إعادة المحاولة'}</span>
            </button>
          )}

          {onBackToCourses && (
            <button
              type="button"
              onClick={onBackToCourses}
              className={`inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-2xl border font-bold text-sm transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-900/70 border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
              <span>العودة للكورسات</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
