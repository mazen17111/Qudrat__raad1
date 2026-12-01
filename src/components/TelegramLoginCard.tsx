import React from 'react';
import {
  Send,
  AlertCircle,
  Mail,
  UserCheck,
  PlusCircle,
  ArrowRight,
} from 'lucide-react';

export interface TelegramAccount {
  id: string | number;
  name: string;
  username?: string;
  photoUrl?: string;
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
}) => {
  const showSavedAccounts = accounts.length > 0 && !isAddingNew;

  return (
    <div
      dir="rtl"
      data-preserve-colors="true"
      className={`w-full max-w-lg mx-auto rounded-3xl border shadow-2xl p-4 sm:p-7 text-right transition-colors duration-200 font-sans ${
        isDarkMode
          ? 'bg-[#1E293B] border-slate-700/80 text-slate-100 shadow-slate-950/70'
          : 'bg-white border-slate-200 text-slate-900 shadow-slate-200/70'
      }`}
    >
      {/* ================= 1. رأس الكارت ================= */}
      <div
        className={`flex flex-col items-center text-center space-y-3 pb-4 sm:pb-5 border-b ${
          isDarkMode ? 'border-slate-700/60' : 'border-slate-200'
        }`}
      >
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr from-sky-500 to-blue-600 flex items-center justify-center shadow-lg shadow-sky-500/25 ring-4 ring-sky-500/20">
          <Send className="w-6 h-6 sm:w-7 sm:h-7 text-white fill-current -translate-x-0.5 translate-y-0.5" />
        </div>

        <div className="space-y-1">
          <h2 className={`text-lg sm:text-2xl font-black tracking-wide ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
            تسجيل الدخول بتليجرام
          </h2>
          <p className={`text-xs sm:text-sm font-medium leading-relaxed max-w-sm mx-auto ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            اضغط على زر تليجرام بالأسفل لتسجيل الدخول السريع والآمن بحسابك.
          </p>
        </div>
      </div>

      {/* رسالة الخطأ إن وجدت */}
      {errorMessage && (
        <div className="mt-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ================= 2. الحسابات المحفوظة أو ويدجت تليجرام الرسمي ================= */}
      {showSavedAccounts ? (
        <div className="my-4 sm:my-5 space-y-3">
          <p className={`text-xs font-bold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
            حسابات تليجرام المحفوظة على هذا الجهاز:
          </p>

          <div className="space-y-2.5">
            {accounts.map((acc) => (
              <button
                key={String(acc.id)}
                type="button"
                disabled={isLoading}
                onClick={() => onLogin?.(acc)}
                className={`raad-card-interactive w-full p-3 sm:p-3.5 rounded-2xl border flex items-center justify-between gap-2 sm:gap-3 transition cursor-pointer disabled:opacity-60 ${
                  isDarkMode
                    ? 'bg-slate-800/80 border-slate-700 hover:border-sky-500/70'
                    : 'bg-slate-50 border-slate-200 hover:border-sky-500/70'
                }`}
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  {acc.photoUrl ? (
                    <img
                      src={acc.photoUrl}
                      alt={acc.name}
                      loading="lazy"
                      decoding="async"
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-sky-500/40 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-tr from-sky-500 to-blue-600 text-white font-black flex items-center justify-center shrink-0">
                      {(acc.name || 'ط').charAt(0)}
                    </div>
                  )}
                  <div className="text-right min-w-0">
                    <div className={`text-xs sm:text-sm font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {acc.name}
                    </div>
                    {acc.username && (
                      <div className="text-[10px] sm:text-[11px] text-sky-400 font-bold truncate" dir="ltr">
                        @{acc.username}
                      </div>
                    )}
                  </div>
                </div>

                <span className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 text-[11px] sm:text-xs font-black flex items-center gap-1 shrink-0 whitespace-nowrap">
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
              className={`w-full py-2.5 px-4 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800/50 border-slate-700 text-sky-400 hover:bg-slate-800'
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
                isDarkMode ? 'text-sky-400 hover:text-sky-300' : 'text-sky-700 hover:text-sky-900'
              }`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للحسابات المحفوظة</span>
            </button>
          )}

          {/* زر ويدجت تليجرام الرسمي */}
          <div
            className={`p-5 rounded-2xl border flex justify-center items-center min-h-[76px] w-full ${
              isDarkMode
                ? 'bg-slate-800/70 border-slate-700'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            {widgetNode}
          </div>
        </div>
      )}

      {/* التبديل للدخول بالبريد الإلكتروني */}
      {onSwitchToEmail && (
        <div
          className={`pt-3.5 border-t text-center ${
            isDarkMode ? 'border-slate-700/60' : 'border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={onSwitchToEmail}
            className="text-xs text-sky-400 hover:text-sky-300 font-bold transition cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>الدخول عبر البريد الإلكتروني وكلمة المرور</span>
          </button>
        </div>
      )}
    </div>
  );
};
