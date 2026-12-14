import React from 'react';
import { Wrench, MessageCircle, ShieldAlert, Clock, Send, Lock, LogOut } from 'lucide-react';
import { StudentUser, SystemSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { PlatformFooter } from './PlatformFooter';
import { isStudentBlockedAfterReset } from '../utils/studentAccountLifecycle';

export type AccessLockReason =
  | 'global_maintenance'
  | 'global_subscription'
  | 'individual_maintenance'
  | 'individual_subscription'
  | 'individual_supervisor'
  | 'subscription_expired';

export function getStudentAccessLockState(
  currentUser: StudentUser | null | undefined,
  systemSettings: SystemSettings
): AccessLockReason | null {
  // 1. Global platform lock ALWAYS locks EVERYONE (all accounts & all visitors, ZERO exceptions)
  if (systemSettings.isPlatformLocked) {
    return systemSettings.lockReason === 'maintenance'
      ? 'global_maintenance'
      : 'global_subscription';
  }

  if (!currentUser) return null;

  const isBlacklisted = isStudentBlockedAfterReset(currentUser);

  // 2. Individual student block
  if (isBlacklisted) {
    const reason = currentUser.blockedReason || 'supervisor';
    if (reason === 'maintenance') return 'individual_maintenance';
    if (reason === 'subscription') return 'individual_subscription';
    return 'individual_supervisor';
  }

  // 3. Subscription time expiration
  const isVipActive = Boolean(currentUser.isVip);
  const isCounterPaused = Boolean(currentUser.isCounterPaused);
  const totalDays = currentUser.daysAllowed || 0;

  if (
    totalDays > 0 &&
    !currentUser.isUnlimited &&
    !isVipActive &&
    !isCounterPaused &&
    currentUser.subscriptionEndDate
  ) {
    const endMs = new Date(currentUser.subscriptionEndDate).getTime();
    if (!Number.isNaN(endMs) && endMs <= Date.now()) {
      return 'subscription_expired';
    }
  }

  return null;
}

interface PlatformAccessLockScreenProps {
  lockState: AccessLockReason;
  currentUser?: StudentUser | null;
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  onLogout?: () => void;
  onSecretTriggerAdmin: () => void;
}

export const PlatformAccessLockScreen: React.FC<PlatformAccessLockScreenProps> = ({
  lockState,
  currentUser,
  systemSettings,
  isDarkMode,
  onLogout,
  onSecretTriggerAdmin,
}) => {
  const rawWhatsapp = systemSettings.whatsappNumber || '966500000000';
  const cleanWhatsapp = rawWhatsapp.replace(/[^0-9]/g, '') || '966500000000';
  const rawTelegram = systemSettings.telegramUsername || '@raad_aksam';
  const cleanTelegram = rawTelegram.replace(/^@/, '').trim() || 'raad_aksam';

  let iconNode: React.ReactNode;
  let iconWrapClass: string;
  let statusLabel: string;
  let accentHex: string;
  let cardRingClass: string;
  let titleText: string;
  let titleClass = '';
  let messageText: string;
  let contextText: string;

  switch (lockState) {
    case 'global_maintenance':
      iconNode = <Wrench className="w-8 h-8" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-400';
      statusLabel = 'صيانة وتحديث المنصة';
      accentHex = '#f59e0b';
      cardRingClass = isDarkMode ? 'border-amber-500/30' : 'border-amber-300';
      titleText = 'يوجد صيانة حالياً بالمنصة';
      messageText =
        systemSettings.maintenanceMessage ||
        systemSettings.lockMessage ||
        'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.';
      contextText = 'صيانة بالمنصة';
      break;

    case 'global_subscription':
      iconNode = <Lock className="w-8 h-8" />;
      iconWrapClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400';
      statusLabel = 'تفعيل وتجديد الاشتراك';
      accentHex = '#10b981';
      cardRingClass = isDarkMode ? 'border-emerald-500/30' : 'border-emerald-300';
      titleText = 'تم قفل المنصة بداعي انتهاء الاشتراك';
      messageText =
        systemSettings.subscriptionMessage ||
        systemSettings.lockMessage ||
        'تم قفل المنصة مؤقتاً بداعي انتهاء وتجديد الاشتراك، يرجى التواصل مع المشرف للتفعيل.';
      contextText = 'تفعيل وانتهاء الاشتراك';
      break;

    case 'individual_maintenance':
      iconNode = <Wrench className="w-8 h-8" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-400';
      statusLabel = 'صيانة مخصصة للحساب';
      accentHex = '#f59e0b';
      cardRingClass = isDarkMode ? 'border-amber-500/30' : 'border-amber-300';
      titleText = 'يوجد صيانة حالياً بالمنصة';
      messageText =
        currentUser?.blockedCustomMessage ||
        systemSettings.maintenanceMessage ||
        'يوجد صيانة حالياً في المنصة، سنعود قريباً بإذن الله.';
      contextText = 'صيانة بالمنصة';
      break;

    case 'individual_subscription':
      iconNode = <MessageCircle className="w-8 h-8" />;
      iconWrapClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400';
      statusLabel = 'انتهاء اشتراك الطالب';
      accentHex = '#10b981';
      cardRingClass = isDarkMode ? 'border-emerald-500/30' : 'border-emerald-300';
      titleText = 'تم انتهاء اشتراكك';
      messageText =
        currentUser?.blockedCustomMessage ||
        'تم انتهاء اشتراكك، يرجى التواصل مع المشرف لتجديد الاشتراك إذا رغبت.';
      contextText = 'تجديد الاشتراك';
      break;

    case 'subscription_expired':
      iconNode = <Clock className="w-8 h-8" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-400';
      statusLabel = 'انتهاء المدة المحددة';
      accentHex = '#f59e0b';
      cardRingClass = isDarkMode ? 'border-amber-500/30' : 'border-amber-300';
      titleText = 'انتهاء مدة الاشتراك';
      messageText = 'تم انتهاء مدة اشتراكك، تواصل مع المشرف لتجديد الاشتراك إذا رغبت.';
      contextText = 'انتهاء مدة الاشتراك';
      break;

    case 'individual_supervisor':
    default:
      iconNode = <ShieldAlert className="w-8 h-8" />;
      iconWrapClass = 'bg-rose-500/15 border-rose-500/35 text-rose-400';
      statusLabel = 'إيقاف من الإدارة';
      accentHex = '#f43f5e';
      cardRingClass = isDarkMode ? 'border-rose-500/35' : 'border-rose-300';
      titleText = 'قام المشرف بقفل المنصة عليك';
      titleClass = isDarkMode ? 'text-rose-400' : 'text-rose-600';
      messageText =
        currentUser?.blockedCustomMessage ||
        'تم تعليق وصول حسابك للمنصة من قبل الإدارة. يرجى التواصل مع المشرف للاستفسار.';
      contextText = 'استفسار عن قفل المنصة';
      break;
  }

  const studentPart = currentUser?.name ? ` - الطالب: ${currentUser.name}` : '';
  const whatsappMsg = `السلام عليكم، أتواصل معك بخصوص منصة أقسام رعد (${contextText})${studentPart}`;
  const whatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(whatsappMsg)}`;
  const telegramUrl = `https://t.me/${cleanTelegram}`;

  const isMaintenanceLock =
    lockState === 'global_maintenance' || lockState === 'individual_maintenance';
  const useNotFoundStyle =
    isMaintenanceLock && systemSettings.maintenanceStyle === 'not_found';

  if (useNotFoundStyle) {
    const customMsg =
      lockState === 'individual_maintenance'
        ? currentUser?.blockedCustomMessage?.trim()
        : (systemSettings.maintenanceMessage || systemSettings.lockMessage || '').trim();
    const fallbackDetail =
      'الصفحة أو المورد المطلوب غير متاح حالياً بسبب أعمال صيانة وتطوير جارية على الخادم، يرجى المحاولة لاحقاً.';

    return (
      <div
        dir="ltr"
        className="min-h-screen bg-white text-neutral-900 flex flex-col justify-between px-6 sm:px-10 py-10 selection:bg-neutral-200"
      >
        <div className="max-w-2xl w-full mx-auto pt-8 sm:pt-14 space-y-5">
          <div className="border-b border-neutral-300 pb-5 space-y-2">
            <h1
              onClick={onSecretTriggerAdmin}
              className="text-5xl sm:text-6xl font-black tracking-tight text-neutral-950 select-none cursor-default"
            >
              404
            </h1>
            <h2 className="text-xl sm:text-2xl font-bold text-neutral-800">
              Not Found
            </h2>
          </div>

          <p className="text-sm sm:text-base text-neutral-700 leading-relaxed font-normal">
            The requested URL was not found on this server. Service is temporarily unavailable during scheduled maintenance.
          </p>

          <p
            dir="rtl"
            className="text-sm sm:text-base text-neutral-800 leading-relaxed font-medium bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-right"
          >
            {customMsg || fallbackDetail}
          </p>

          <hr className="border-neutral-200 my-4" />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
            <span
              onClick={onSecretTriggerAdmin}
              className="font-mono select-none cursor-default"
            >
              HTTP 404 — Server Maintenance Mode
            </span>
            {currentUser && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                dir="rtl"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 font-bold text-xs transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            )}
          </div>
        </div>
        <div className="h-6" />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-between px-4 sm:px-6 py-8 text-center transition-colors relative overflow-hidden ${
        isDarkMode ? 'bg-[#070b13] text-white' : 'bg-slate-50 text-slate-950'
      }`}
    >
      {/* Subtle architectural radial glow matching lock state */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-[320px] rounded-full blur-3xl opacity-15"
        style={{ background: accentHex }}
      />

      <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-lg w-full py-4">
        <div
          className={`w-full rounded-3xl border p-6 sm:p-8 shadow-2xl space-y-6 ${
            isDarkMode ? 'bg-[#0d1422]/95' : 'bg-white'
          } ${cardRingClass}`}
        >
          {/* Prominent Main Platform Logo */}
          <div className="flex flex-col items-center gap-3 pb-4 border-b border-slate-800/40">
            <div className="p-2.5 rounded-2xl bg-slate-950/70 border border-white/10 shadow-lg">
              <BrandLogo
                customLogoUrl={systemSettings.logoUrl}
                size="xl"
                primaryColor={accentHex}
              />
            </div>
            <div className="space-y-1">
              <span className={`text-sm sm:text-base font-black tracking-tight block ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                منصة أقسام رعد
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${iconWrapClass}`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          {/* Lock State Icon & Heading */}
          <div className="space-y-3">
            <div
              className={`mx-auto w-16 h-16 rounded-2xl border flex items-center justify-center shadow-sm ${iconWrapClass}`}
            >
              {iconNode}
            </div>

            <h1 className={`text-xl sm:text-2xl font-black leading-snug ${titleClass}`}>
              {titleText}
            </h1>
          </div>

          {/* Dedicated Message Panel */}
          <div
            className={`p-5 rounded-2xl border text-sm sm:text-base leading-relaxed font-medium ${
              isDarkMode
                ? 'bg-[#080d17] border-slate-800 text-slate-200'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            {messageText}
          </div>

          {/* Supervisor Contact Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/25 transition hover:scale-[1.01] whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 fill-current shrink-0" />
              <span>واتساب المشرف</span>
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition hover:scale-[1.01] whitespace-nowrap"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>تليجرام ({rawTelegram.startsWith('@') ? rawTelegram : `@${rawTelegram}`})</span>
            </a>
          </div>
        </div>

        {/* Logout button ONLY when a student is logged in */}
        {currentUser && onLogout && (
          <div className="pt-6">
            <button
              type="button"
              onClick={onLogout}
              className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-[#0f1623] hover:bg-slate-800 text-slate-200 border-slate-800'
                  : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-xs'
              }`}
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        )}
      </div>

      <div className="relative z-10 w-full mt-4">
        <PlatformFooter
          isDarkMode={isDarkMode}
          systemSettings={systemSettings}
          onSecretTriggerAdmin={onSecretTriggerAdmin}
        />
      </div>
    </div>
  );
};
