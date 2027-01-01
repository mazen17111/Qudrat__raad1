import React from 'react';
import { CalendarDays, Clock, Crown, Infinity as InfinityIcon, Pause, AlertTriangle } from 'lucide-react';
import { StudentUser } from '../types';

export interface ComputedSubscriptionState {
  hasDisplay: boolean;
  kind: 'vip' | 'unlimited' | 'paused' | 'active' | 'expiring' | 'expired' | 'none';
  daysLeft: number;
  totalDays: number;
  elapsedDays: number;
  progressPercent: number;
  formattedEndDate: string;
  label: string;
  sublabel: string;
}

export function computeStudentSubscriptionState(user?: StudentUser | null): ComputedSubscriptionState {
  if (!user) {
    return {
      hasDisplay: false,
      kind: 'none',
      daysLeft: 0,
      totalDays: 0,
      elapsedDays: 0,
      progressPercent: 0,
      formattedEndDate: '',
      label: '',
      sublabel: '',
    };
  }

  if (user.isVip) {
    return {
      hasDisplay: true,
      kind: 'vip',
      daysLeft: 0,
      totalDays: 0,
      elapsedDays: 0,
      progressPercent: 100,
      formattedEndDate: '',
      label: 'عضوية VIP ماسية',
      sublabel: 'وصول دائم ومفتوح لجميع محتويات المنصة',
    };
  }

  if (user.isUnlimited) {
    return {
      hasDisplay: true,
      kind: 'unlimited',
      daysLeft: 0,
      totalDays: 0,
      elapsedDays: 0,
      progressPercent: 100,
      formattedEndDate: '',
      label: 'اشتراك مفتوح دائم',
      sublabel: 'بدون تاريخ انتهاء أو قيود زمنية',
    };
  }

  const totalDays = Math.max(0, Number(user.daysAllowed) || 0);

  if (user.isCounterPaused) {
    const pausedLeft = Math.max(0, Number(user.pausedRemainingDays ?? totalDays) || 0);
    const elapsedDays = totalDays > 0 ? Math.max(0, totalDays - pausedLeft) : 0;
    const progressPercent = totalDays > 0 ? Math.min(100, Math.round((elapsedDays / totalDays) * 100)) : 0;
    return {
      hasDisplay: true,
      kind: 'paused',
      daysLeft: pausedLeft,
      totalDays,
      elapsedDays,
      progressPercent,
      formattedEndDate: '',
      label: 'العداد موقوف مؤقتاً',
      sublabel: pausedLeft > 0 ? `تم حفظ ${pausedLeft} يوم في رصيدك` : 'بانتظار استئناف العداد من الإدارة',
    };
  }

  if (totalDays > 0 || user.subscriptionEndDate) {
    let daysLeft = totalDays;
    let isExpired = false;
    let formattedEndDate = '';

    if (user.subscriptionEndDate) {
      const endMs = new Date(user.subscriptionEndDate).getTime();
      if (Number.isFinite(endMs)) {
        const diff = endMs - Date.now();
        daysLeft = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
        isExpired = diff <= 0;
        try {
          formattedEndDate = new Date(endMs).toLocaleDateString('ar-SA', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          });
        } catch {
          formattedEndDate = new Date(endMs).toLocaleDateString('ar-SA');
        }
      }
    }

    const elapsedDays = totalDays > 0 ? Math.max(0, totalDays - daysLeft) : 0;
    const progressPercent =
      totalDays > 0 ? Math.min(100, Math.max(isExpired ? 100 : 4, Math.round((elapsedDays / totalDays) * 100))) : 0;

    if (isExpired) {
      return {
        hasDisplay: true,
        kind: 'expired',
        daysLeft: 0,
        totalDays,
        elapsedDays: totalDays,
        progressPercent: 100,
        formattedEndDate,
        label: 'انتهى الاشتراك',
        sublabel: formattedEndDate ? `انتهى في ${formattedEndDate}` : 'يرجى التواصل مع الإدارة للتجديد',
      };
    }

    if (daysLeft <= 7) {
      return {
        hasDisplay: true,
        kind: 'expiring',
        daysLeft,
        totalDays,
        elapsedDays,
        progressPercent,
        formattedEndDate,
        label: 'يقترب من الانتهاء',
        sublabel: formattedEndDate ? `ينتهي في ${formattedEndDate}` : 'يُنصح بالتجديد قريباً للاستمرار دون انقطاع',
      };
    }

    return {
      hasDisplay: true,
      kind: 'active',
      daysLeft,
      totalDays,
      elapsedDays,
      progressPercent,
      formattedEndDate,
      label: 'اشتراك نشط',
      sublabel: formattedEndDate ? `ينتهي في ${formattedEndDate}` : `المدة المخصصة: ${totalDays} يوم`,
    };
  }

  return {
    hasDisplay: false,
    kind: 'none',
    daysLeft: 0,
    totalDays: 0,
    elapsedDays: 0,
    progressPercent: 0,
    formattedEndDate: '',
    label: '',
    sublabel: '',
  };
}

interface SubscriptionDaysCardProps {
  user?: StudentUser | null;
  isDarkMode: boolean;
  variant?: 'banner' | 'compact';
  rightSlot?: React.ReactNode;
}

export const SubscriptionDaysCard: React.FC<SubscriptionDaysCardProps> = ({
  user,
  isDarkMode,
  variant = 'banner',
  rightSlot,
}) => {
  const sub = computeStudentSubscriptionState(user);
  if (!sub.hasDisplay && !rightSlot) return null;

  const palette = (() => {
    switch (sub.kind) {
      case 'vip':
        return {
          accentText: isDarkMode ? 'text-amber-300' : 'text-amber-700',
          numberText: isDarkMode ? 'text-amber-300' : 'text-amber-700',
          iconWrap: isDarkMode
            ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
            : 'bg-amber-50 border-amber-200 text-amber-700',
          barFill: 'bg-amber-400',
          border: isDarkMode ? 'border-amber-500/30' : 'border-amber-200',
        };
      case 'unlimited':
        return {
          accentText: isDarkMode ? 'text-emerald-300' : 'text-emerald-700',
          numberText: isDarkMode ? 'text-emerald-300' : 'text-emerald-700',
          iconWrap: isDarkMode
            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700',
          barFill: 'bg-emerald-400',
          border: isDarkMode ? 'border-emerald-500/30' : 'border-emerald-200',
        };
      case 'expiring':
        return {
          accentText: isDarkMode ? 'text-amber-300' : 'text-amber-700',
          numberText: isDarkMode ? 'text-amber-300' : 'text-amber-700',
          iconWrap: isDarkMode
            ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
            : 'bg-amber-50 border-amber-200 text-amber-700',
          barFill: 'bg-amber-400',
          border: isDarkMode ? 'border-amber-500/35' : 'border-amber-300',
        };
      case 'expired':
        return {
          accentText: isDarkMode ? 'text-rose-300' : 'text-rose-700',
          numberText: isDarkMode ? 'text-rose-300' : 'text-rose-700',
          iconWrap: isDarkMode
            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
            : 'bg-rose-50 border-rose-200 text-rose-700',
          barFill: 'bg-rose-500',
          border: isDarkMode ? 'border-rose-500/35' : 'border-rose-300',
        };
      case 'paused':
        return {
          accentText: isDarkMode ? 'text-sky-300' : 'text-sky-700',
          numberText: isDarkMode ? 'text-sky-300' : 'text-sky-700',
          iconWrap: isDarkMode
            ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
            : 'bg-sky-50 border-sky-200 text-sky-700',
          barFill: 'bg-sky-400',
          border: isDarkMode ? 'border-sky-500/30' : 'border-sky-200',
        };
      default:
        return {
          accentText: 'raad-theme-accent-text',
          numberText: isDarkMode ? 'text-white' : 'text-slate-950',
          iconWrap: 'raad-theme-icon-tile',
          barFill: 'bg-[#38BDF8]',
          border: isDarkMode ? 'border-[#1E3A5F]' : 'border-slate-200',
        };
    }
  })();

  const Icon =
    sub.kind === 'vip'
      ? Crown
      : sub.kind === 'unlimited'
      ? InfinityIcon
      : sub.kind === 'paused'
      ? Pause
      : sub.kind === 'expiring' || sub.kind === 'expired'
      ? AlertTriangle
      : CalendarDays;

  if (variant === 'compact') {
    if (!sub.hasDisplay) return null;
    return (
      <div
        className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
          isDarkMode ? 'bg-[#070B14]/80' : 'bg-slate-50'
        } ${palette.border}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${palette.iconWrap}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className={`text-[11px] font-bold ${palette.accentText}`}>{sub.label}</div>
            <div className={`text-[10px] truncate ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
              {sub.sublabel}
            </div>
          </div>
        </div>
        {(sub.kind === 'active' || sub.kind === 'expiring' || sub.kind === 'expired' || sub.kind === 'paused') && (
          <div className="text-left shrink-0 tabular-nums">
            <div className={`text-xl font-black leading-none ${palette.numberText}`}>{sub.daysLeft}</div>
            <div className={`text-[10px] font-bold mt-0.5 ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
              {sub.daysLeft === 1 ? 'يوم' : 'أيام'}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
        isDarkMode
          ? 'bg-gradient-to-l from-[#0F1B33] to-[#0A1324]'
          : 'bg-gradient-to-l from-white to-slate-50/90 shadow-xs'
      } ${palette.border}`}
    >
      {sub.hasDisplay ? (
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
          <div
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border flex items-center justify-center shrink-0 ${palette.iconWrap}`}
          >
            <Icon className="w-6 h-6 sm:w-7 sm:h-7" />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs sm:text-[13px] font-black ${palette.accentText}`}>
                {sub.label}
              </span>
              {sub.totalDays > 0 && (sub.kind === 'active' || sub.kind === 'expiring' || sub.kind === 'paused') && (
                <span className={`text-[11px] font-semibold tabular-nums ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'}`}>
                  · من أصل {sub.totalDays} يوم
                </span>
              )}
            </div>

            <div className={`text-[11px] sm:text-xs font-medium flex items-center gap-1.5 ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
              <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span className="truncate">{sub.sublabel}</span>
            </div>

            {sub.totalDays > 0 && (sub.kind === 'active' || sub.kind === 'expiring' || sub.kind === 'expired' || sub.kind === 'paused') && (
              <div
                className={`w-full max-w-md h-1.5 rounded-full overflow-hidden ${
                  isDarkMode ? 'bg-[#070B14]' : 'bg-slate-200'
                }`}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${palette.barFill}`}
                  style={{ width: `${Math.max(4, Math.min(100, 100 - sub.progressPercent))}%` }}
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
        {sub.hasDisplay &&
          (sub.kind === 'active' || sub.kind === 'expiring' || sub.kind === 'expired' || sub.kind === 'paused') && (
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className={`text-3xl sm:text-4xl font-black tracking-tight leading-none ${palette.numberText}`}>
                {sub.daysLeft}
              </span>
              <span className={`text-xs sm:text-sm font-bold ${isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600'}`}>
                {sub.kind === 'expired' ? 'يوم' : 'يوم متبقي'}
              </span>
            </div>
          )}

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </div>
  );
};
