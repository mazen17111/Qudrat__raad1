import React, { useState } from 'react';
import {
  Send,
  AlertCircle,
  Mail,
  UserCheck,
  PlusCircle,
  ArrowRight,
  Phone,
  ExternalLink,
  CheckCircle2,
  Loader2,
  X,
} from 'lucide-react';
import { StudentAvatar } from './StudentAvatar';

export interface TelegramAccount {
  id: string | number;
  name: string;
  username?: string;
  photoUrl?: string;
}

export interface BotPhoneLoginState {
  status: 'idle' | 'starting' | 'awaiting_confirmation';
  phone?: string;
  token?: string;
  botDeepLink?: string;
  tgDeepLink?: string;
  directMessageSent?: boolean;
}

interface TelegramLoginCardProps {
  accounts?: TelegramAccount[];
  defaultSelectedId?: string | number;
  onLogin?: (selectedAccount: TelegramAccount) => void;
  onUseAnotherAccount?: () => void;
  widgetNode?: React.ReactNode;
  isAddingNew?: boolean;
  isLoading?: boolean;
  errorMessage?: string;
  onSwitchToEmail?: () => void;
  isDarkMode?: boolean;
  botLoginState?: BotPhoneLoginState;
  onStartPhoneBotLogin?: (phone?: string) => void;
  onCancelBotLogin?: () => void;
  onDirectPhoneFallback?: (phone: string) => void;
}

export const TelegramLoginCard: React.FC<TelegramLoginCardProps> = ({
  accounts = [],
  onLogin,
  onUseAnotherAccount,
  widgetNode,
  isAddingNew = false,
  isLoading = false,
  errorMessage,
  onSwitchToEmail,
  isDarkMode = true,
  botLoginState = { status: 'idle' },
  onStartPhoneBotLogin,
  onCancelBotLogin,
  onDirectPhoneFallback,
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const showSavedAccounts = accounts.length > 0 && !isAddingNew;
  const isAwaitingBot = botLoginState.status === 'awaiting_confirmation';
  const isStartingBot = botLoginState.status === 'starting';

  const handlePhoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isStartingBot) return;
    onStartPhoneBotLogin?.(phoneInput.trim());
  };

  return (
    <div
      dir="rtl"
      className={`w-full rounded-2xl border p-5 sm:p-7 text-right transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#10244e]/82 backdrop-blur-xl border-sky-300/20 text-slate-100 shadow-xl shadow-slate-950/25'
          : 'bg-white/92 backdrop-blur-xl border-sky-200/80 text-slate-900 shadow-md shadow-sky-900/5'
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center gap-3.5 pb-5 border-b ${
          isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
        }`}
      >
        <div
          data-preserve-colors="true"
          className="w-12 h-12 rounded-xl bg-sky-600 flex items-center justify-center shrink-0 text-white"
        >
          <Send className="w-5 h-5 text-white fill-current -translate-x-0.5 translate-y-0.5" />
        </div>

        <div className="min-w-0">
          <h2 className={`text-lg sm:text-xl font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            تسجيل الدخول بتليجرام
          </h2>
          <p className={`text-xs sm:text-sm font-medium mt-0.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
            دخول سريع عبر حساب تليجرام أو رقم الهاتف مباشرة مع البوت
          </p>
        </div>
      </div>

      {/* Error */}
      {errorMessage && (
        <div
          className={`mt-4 p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
            isDarkMode
              ? 'bg-rose-500/12 border-rose-400/35 text-rose-200'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMessage}</span>
        </div>
      )}

      {/* Awaiting Bot Confirmation Step */}
      {isAwaitingBot && botLoginState.botDeepLink ? (
        <div
          className={`my-5 p-4 sm:p-5 rounded-xl border space-y-4 ${
            isDarkMode
              ? 'bg-[#0d1e42]/90 border-sky-400/30'
              : 'bg-sky-50/80 border-sky-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className={`w-5 h-5 shrink-0 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
              <div>
                <h3 className={`text-sm font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  {botLoginState.directMessageSent
                    ? 'تم إرسال رسالة التأكيد إلى تليجرام'
                    : 'أكمل التأكيد عبر بوت المنصة (@Ra3d6_bot)'}
                </h3>
                {botLoginState.phone && (
                  <p className={`text-xs font-semibold mt-0.5 ${isDarkMode ? 'text-sky-300' : 'text-sky-700'}`} dir="ltr">
                    {botLoginState.phone}
                  </p>
                )}
              </div>
            </div>

            {onCancelBotLogin && (
              <button
                type="button"
                onClick={onCancelBotLogin}
                className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                  isDarkMode
                    ? 'border-sky-300/20 text-slate-300 hover:bg-white/10'
                    : 'border-slate-200 text-slate-600 hover:bg-white'
                }`}
                title="إلغاء وتغيير الطريقة"
                aria-label="إلغاء وتغيير الطريقة"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <p className={`text-xs leading-relaxed font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
            {botLoginState.directMessageSent
              ? 'افتح تطبيق تليجرام واضغط على زر (✅ تأكيد تسجيل الدخول الآن) في رسالة البوت، وستصلك رسالة الترحيب ويتم دخولك للمنصة تلقائياً.'
              : 'اضغط على الزر بالأسفل لفتح بوت منصة أقسام رعد في تليجرام ثم اضغط (ابدأ / Start)، وستصلك رسالة الترحيب ويتم دخولك للمنصة فوراً.'}
          </p>

          <a
            href={botLoginState.botDeepLink}
            target="_blank"
            rel="noopener noreferrer"
            data-preserve-colors="true"
            className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-md shadow-sky-900/20 whitespace-nowrap"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>
              {botLoginState.directMessageSent
                ? 'فتح تليجرام لتأكيد الدخول'
                : 'فتح بوت تليجرام (@Ra3d6_bot) وإكمال الدخول'}
            </span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>

          {botLoginState.tgDeepLink && (
            <div className="text-center">
              <a
                href={botLoginState.tgDeepLink}
                className={`inline-flex items-center justify-center gap-1.5 text-[11px] font-bold underline underline-offset-4 ${
                  isDarkMode ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900'
                }`}
              >
                <span>أو اضغط هنا لفتح تطبيق تليجرام مباشرة</span>
              </a>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className={`flex items-center gap-2 text-xs font-semibold ${isDarkMode ? 'text-sky-300' : 'text-sky-700'}`}>
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>بانتظار تأكيدك في تليجرام...</span>
            </div>

            {onCancelBotLogin && (
              <button
                type="button"
                onClick={onCancelBotLogin}
                className={`text-xs font-bold underline underline-offset-4 cursor-pointer ${
                  isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تغيير الرقم
              </button>
            )}
          </div>

          {botLoginState.phone && onDirectPhoneFallback && (
            <div
              className={`pt-3 border-t text-center ${
                isDarkMode ? 'border-sky-300/15' : 'border-sky-200'
              }`}
            >
              <button
                type="button"
                disabled={isLoading}
                onClick={() => onDirectPhoneFallback(botLoginState.phone!)}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                  isDarkMode
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {isLoading
                  ? 'جاري إكمال الدخول برقم الهاتف...'
                  : 'تعذر فتح تليجرام الآن؟ اضغط لإكمال الدخول مباشرة برقم الهاتف'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Saved Accounts or Official Telegram Widget */}
          {showSavedAccounts ? (
            <div className="my-5 space-y-3">
              <p className={`text-xs font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                حسابات تليجرام المحفوظة على هذا الجهاز:
              </p>

              <div className="space-y-2.5">
                {accounts.map((acc) => (
                  <button
                    key={String(acc.id)}
                    type="button"
                    disabled={isLoading || isStartingBot}
                    onClick={() => onLogin?.(acc)}
                    className={`raad-card-interactive w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-60 ${
                      isDarkMode
                        ? 'bg-[#0d1e42]/85 border-sky-300/20 hover:border-sky-400/60'
                        : 'bg-slate-50/90 border-slate-200 hover:border-sky-500/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StudentAvatar
                        photoUrl={acc.photoUrl}
                        name={acc.name}
                        sizeClass="w-10 h-10"
                        ringClass="ring-1 ring-sky-500/40"
                        textClass="text-sm"
                      />
                      <div className="text-right min-w-0">
                        <div className={`text-sm font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {acc.name}
                        </div>
                        {acc.username && (
                          <div className="text-[11px] text-sky-500 font-semibold truncate" dir="ltr">
                            @{acc.username}
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{isLoading ? 'دخول...' : 'دخول سريع'}</span>
                    </span>
                  </button>
                ))}
              </div>

              {onUseAnotherAccount && (
                <button
                  type="button"
                  onClick={onUseAnotherAccount}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#0d1e42]/75 border-sky-300/20 text-sky-300 hover:bg-[#152d61]'
                      : 'bg-slate-50 border-slate-200 text-sky-700 hover:bg-slate-100'
                  }`}
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>تسجيل الدخول بحساب تليجرام آخر</span>
                </button>
              )}
            </div>
          ) : (
            <div className="my-5 space-y-4">
              {accounts.length > 0 && isAddingNew && onUseAnotherAccount && (
                <button
                  type="button"
                  onClick={onUseAnotherAccount}
                  className={`text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    isDarkMode ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900'
                  }`}
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>العودة للحسابات المحفوظة</span>
                </button>
              )}

              {/* Official Widget Container */}
              <div
                className={`p-4 sm:p-5 rounded-xl border flex justify-center items-center min-h-[72px] w-full ${
                  isDarkMode
                    ? 'bg-[#0d1e42]/80 border-sky-300/20'
                    : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                {widgetNode}
              </div>
            </div>
          )}

          {/* Direct Phone Number + Bot Login (Reliable fallback whenever Widget asks for phone or popup is blocked) */}
          {onStartPhoneBotLogin && (
            <div
              className={`pt-4 pb-1 border-t space-y-3 ${
                isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
              }`}
            >
              <div className="space-y-1">
                <p className={`text-xs font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                  أو سجّل الدخول برقم هاتفك مباشرة:
                </p>
                <p className={`text-[11px] font-medium leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  لا يتطلب انتظار كود SMS — يتم الربط مباشرة عبر @Ra3d6_bot أو الدخول برقم هاتفك تلقائياً.
                </p>
              </div>

              <form onSubmit={handlePhoneSubmit} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Phone
                    className={`w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  />
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+966 5x xxx xxxx"
                    dir="ltr"
                    disabled={isLoading || isStartingBot}
                    className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-sm font-medium outline-none transition ${
                      isDarkMode
                        ? 'bg-[#0b1b3b]/90 border-sky-300/20 text-white placeholder-slate-400 focus:border-sky-400'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500'
                    }`}
                  />
                </div>

                <button
                  type="submit"
                  data-preserve-colors="true"
                  disabled={isLoading || isStartingBot || !phoneInput.trim()}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-55 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isStartingBot ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>جاري التجهيز...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>متابعة برقم الهاتف</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isLoading || isStartingBot}
                  onClick={() => onStartPhoneBotLogin('')}
                  className={`text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                    isDarkMode ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900'
                  }`}
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span>فتح بوت التليجرام مباشرة بدون إدخال رقم</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Switch to Email */}
      {onSwitchToEmail && (
        <div
          className={`mt-4 pt-4 border-t text-center ${
            isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={onSwitchToEmail}
            className={`text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 mx-auto ${
              isDarkMode ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>الدخول عبر البريد الإلكتروني وكلمة المرور</span>
          </button>
        </div>
      )}
    </div>
  );
};
