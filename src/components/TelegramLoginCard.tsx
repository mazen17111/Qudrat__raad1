import React from 'react';
import {
  Send,
  AlertCircle,
  Mail,
  UserCheck,
  PlusCircle,
  ArrowRight,
} from 'lucide-react';
import { StudentAvatar } from './StudentAvatar';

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
      className={`w-full rounded-2xl border p-5 sm:p-7 text-right transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#10244e]/82 backdrop-blur-xl border-sky-300/20 text-slate-100 shadow-xl shadow-slate-950/25'
          : 'bg-white/90 backdrop-blur-xl border-sky-200/80 text-slate-900 shadow-md shadow-sky-900/5'
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center gap-3.5 pb-5 border-b ${
          isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
        }`}
      >
        <div className="w-12 h-12 rounded-xl bg-sky-600 flex items-center justify-center shrink-0">
          <Send className="w-5 h-5 text-white fill-current -translate-x-0.5 translate-y-0.5" />
        </div>

        <div className="min-w-0">
          <h2 className={`text-lg sm:text-xl font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
            تسجيل الدخول بتليجرام
          </h2>
          <p className={`text-xs sm:text-sm font-medium mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            دخول سريع وآمن عبر حسابك في تليجرام
          </p>
        </div>
      </div>

      {/* Error */}
      {errorMessage && (
        <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Saved Accounts or Official Telegram Widget */}
      {showSavedAccounts ? (
        <div className="my-5 space-y-3">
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
                isDarkMode ? 'text-sky-400 hover:text-sky-300' : 'text-sky-700 hover:text-sky-900'
              }`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة للحسابات المحفوظة</span>
            </button>
          )}

          {/* Official Widget Container */}
          <div
            className={`p-5 rounded-xl border flex justify-center items-center min-h-[76px] w-full ${
              isDarkMode
                ? 'bg-[#0d1e42]/80 border-sky-300/20'
                : 'bg-slate-50/90 border-slate-200'
            }`}
          >
            {widgetNode}
          </div>
        </div>
      )}

      {/* Switch to Email */}
      {onSwitchToEmail && (
        <div
          className={`pt-4 border-t text-center ${
            isDarkMode ? 'border-sky-300/15' : 'border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={onSwitchToEmail}
            className="text-xs text-sky-500 hover:text-sky-400 font-bold transition cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>الدخول عبر البريد الإلكتروني وكلمة المرور</span>
          </button>
        </div>
      )}
    </div>
  );
};
