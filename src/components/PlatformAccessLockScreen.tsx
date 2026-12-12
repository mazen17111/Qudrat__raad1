import React from 'react';
import { Wrench, MessageCircle, ShieldAlert, Clock, Send } from 'lucide-react';
import { StudentUser, SystemSettings } from '../types';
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
  if (!currentUser) return null;

  const isWhitelisted = currentUser.isIndividuallyWhitelisted === true;
  const isBlacklisted = isStudentBlockedAfterReset(currentUser);

  // 1. Individual student block ALWAYS enforces lock even if global lock changes
  if (isBlacklisted) {
    const reason = currentUser.blockedReason || 'supervisor';
    if (reason === 'maintenance') return 'individual_maintenance';
    if (reason === 'subscription') return 'individual_subscription';
    return 'individual_supervisor';
  }

  // 2. Global platform lock (unless individually whitelisted)
  if (systemSettings.isPlatformLocked && !isWhitelisted) {
    return systemSettings.lockReason === 'maintenance'
      ? 'global_maintenance'
      : 'global_subscription';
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
  currentUser: StudentUser;
  systemSettings: SystemSettings;
  isDarkMode: boolean;
  onLogout: () => void;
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
  let titleText: string;
  let titleClass = '';
  let messageText: string;
  let contextText: string;

  switch (lockState) {
    case 'global_maintenance':
      iconNode = <Wrench className="w-10 h-10" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-500';
      titleText = 'يوجد صيانة حالياً بالمنصة';
      messageText =
        systemSettings.maintenanceMessage ||
        systemSettings.lockMessage ||
        'يوجد صيانة حالياً في المنصة لتطوير السيرفرات وتحديث المحتوى، سنعود قريباً بإذن الله.';
      contextText = 'صيانة بالمنصة';
      break;

    case 'global_subscription':
      iconNode = <MessageCircle className="w-10 h-10" />;
      iconWrapClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500';
      titleText = 'تفعيل وانتهاء الاشتراك';
      messageText =
        systemSettings.subscriptionMessage ||
        systemSettings.lockMessage ||
        'تم قفل المنصة بداعي تفعيل وانتهاء الاشتراك، يرجى التواصل مع المشرف لتجديد وتفعيل الاشتراك.';
      contextText = 'تفعيل وانتهاء الاشتراك';
      break;

    case 'individual_maintenance':
      iconNode = <Wrench className="w-10 h-10" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-500';
      titleText = 'يوجد صيانة حالياً بالمنصة';
      messageText =
        currentUser.blockedCustomMessage ||
        systemSettings.maintenanceMessage ||
        'يوجد صيانة حالياً في المنصة، سنعود قريباً بإذن الله.';
      contextText = 'صيانة بالمنصة';
      break;

    case 'individual_subscription':
      iconNode = <MessageCircle className="w-10 h-10" />;
      iconWrapClass = 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500';
      titleText = 'تم انتهاء اشتراكك';
      messageText =
        currentUser.blockedCustomMessage ||
        'تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت';
      contextText = 'تجديد الاشتراك';
      break;

    case 'subscription_expired':
      iconNode = <Clock className="w-10 h-10" />;
      iconWrapClass = 'bg-amber-500/15 border-amber-500/35 text-amber-500';
      titleText = 'انتهاء مدة الاشتراك';
      messageText = 'تم انتهاء اشتراكك تواصل مع المشرف لتجديد الاشتراك اذا رغبت';
      contextText = 'انتهاء مدة الاشتراك';
      break;

    case 'individual_supervisor':
    default:
      iconNode = <ShieldAlert className="w-10 h-10" />;
      iconWrapClass = 'bg-rose-500/15 border-rose-500/35 text-rose-500';
      titleText = 'قام المشرف بقفل المنصة عليك';
      titleClass = isDarkMode ? 'text-rose-400' : 'text-rose-600';
      messageText =
        currentUser.blockedCustomMessage ||
        'تم تعليق وصول حسابك للمنصة من قبل الإدارة. يرجى التواصل مع المشرف للاستفسار.';
      contextText = 'استفسار عن قفل المنصة';
      break;
  }

  const whatsappMsg = `السلام عليكم، أتواصل معك بخصوص منصة أقسام رعد (${contextText}) - الطالب: ${currentUser.name}`;
  const whatsappUrl = `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(whatsappMsg)}`;
  const telegramUrl = `https://t.me/${cleanTelegram}`;

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-between p-6 text-center transition-colors ${
        isDarkMode ? 'bg-[#080c14] text-white' : 'bg-slate-50 text-slate-950'
      }`}
    >
      <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full">
        <div className="space-y-6 w-full">
          <div
            className={`mx-auto w-20 h-20 rounded-2xl border flex items-center justify-center shadow-sm ${iconWrapClass}`}
          >
            {iconNode}
          </div>

          <h1 className={`text-2xl md:text-3xl font-black leading-snug ${titleClass}`}>
            {titleText}
          </h1>

          <div
            className={`p-6 rounded-2xl border text-sm md:text-base leading-relaxed font-medium ${
              isDarkMode
                ? 'bg-[#0f1623] border-slate-800 text-slate-200'
                : 'bg-white border-slate-200 text-slate-800 shadow-sm'
            }`}
          >
            {messageText}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-md mx-auto pt-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs md:text-sm shadow-lg shadow-emerald-600/25 transition hover:scale-[1.02] whitespace-nowrap"
            >
              <MessageCircle className="w-5 h-5 fill-current shrink-0" />
              <span>تواصل واتساب ({rawWhatsapp})</span>
            </a>

            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-preserve-colors="true"
              className="flex-1 w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs md:text-sm shadow-lg shadow-sky-600/25 transition hover:scale-[1.02] whitespace-nowrap"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>تواصل تليجرام ({rawTelegram.startsWith('@') ? rawTelegram : `@${rawTelegram}`})</span>
            </a>
          </div>
        </div>

        <div className="pt-8">
          <button
            type="button"
            onClick={onLogout}
            className={`px-7 py-2.5 rounded-xl text-xs md:text-sm font-bold border transition cursor-pointer ${
              isDarkMode
                ? 'bg-[#0f1623] hover:bg-slate-800 text-slate-200 border-slate-800'
                : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-xs'
            }`}
          >
            تسجيل الخروج
          </button>
        </div>
      </div>

      <PlatformFooter
        isDarkMode={isDarkMode}
        systemSettings={systemSettings}
        onSecretTriggerAdmin={onSecretTriggerAdmin}
      />
    </div>
  );
};
