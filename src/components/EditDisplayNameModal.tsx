import React, { useState, useEffect } from 'react';
import { User, Check, X, Sparkles, AlertCircle } from 'lucide-react';
import { StudentUser } from '../types';
import { StudentAvatar } from './StudentAvatar';

interface EditDisplayNameModalProps {
  isOpen: boolean;
  currentUser: StudentUser;
  isRequired?: boolean;
  isDarkMode: boolean;
  onSave: (newName: string) => Promise<void> | void;
  onClose?: () => void;
}

export const EditDisplayNameModal: React.FC<EditDisplayNameModalProps> = ({
  isOpen,
  currentUser,
  isRequired = false,
  isDarkMode,
  onSave,
  onClose,
}) => {
  const initialDraft =
    currentUser.hasCustomDisplayName === false &&
    (!currentUser.name || currentUser.name.includes('@'))
      ? ''
      : currentUser.name || '';

  const [displayName, setDisplayName] = useState(initialDraft);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const nextDraft =
        currentUser.hasCustomDisplayName === false &&
        (!currentUser.name || currentUser.name.includes('@'))
          ? ''
          : currentUser.name || '';
      setDisplayName(nextDraft);
      setError('');
      setSaving(false);
    }
  }, [isOpen, currentUser.name, currentUser.hasCustomDisplayName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const cleaned = displayName.replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 2) {
      setError('يرجى كتابة اسم لا يقل عن حرفين ليظهر على حسابك في المنصة.');
      return;
    }
    if (cleaned.length > 60) {
      setError('يرجى اختيار اسم أقصر (بحد أقصى 60 حرفاً).');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onSave(cleaned);
    } catch {
      setError('تعذر حفظ الاسم الآن، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[160] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      dir="rtl"
      onClick={() => {
        if (!isRequired && !saving) onClose?.();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl relative ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700/80 text-white shadow-black/70'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
        }`}
      >
        {!isRequired && onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className={`absolute top-4 left-4 p-2 rounded-xl transition cursor-pointer ${
              isDarkMode
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex flex-col items-center text-center space-y-3 mb-5">
          <StudentAvatar
            photoUrl={currentUser.photoUrl}
            avatarUrl={currentUser.avatarUrl}
            name={displayName.trim() || currentUser.name}
            email={currentUser.email}
            sizeClass="w-16 h-16"
            ringClass="ring-2 ring-sky-500/70"
            textClass="text-xl"
          />

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-400 text-[11px] font-black">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isRequired ? 'خطوة سريعة لإكمال حسابك' : 'تعديل الاسم الظاهر'}</span>
          </div>

          <h3 className="text-lg sm:text-xl font-black">
            {isRequired ? 'اختر اسمك الظاهر في المنصة' : 'تعديل الاسم الظاهر على حسابك'}
          </h3>

          {currentUser.email && (
            <p
              className={`text-xs font-bold ${
                isDarkMode ? 'text-slate-400' : 'text-slate-600'
              }`}
              dir="ltr"
            >
              {currentUser.email}
            </p>
          )}

          <p
            className={`text-xs leading-relaxed ${
              isDarkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            اكتب الاسم الذي تريد أن يظهر للجميع في حسابك وشهاداتك ولوحة الصدارة (يمكنك تعديله لاحقاً في أي وقت).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              className={`block text-xs font-black mb-1.5 ${
                isDarkMode ? 'text-slate-200' : 'text-slate-800'
              }`}
            >
              الاسم الظاهر للحساب:
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute top-3.5 right-3.5" />
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="مثلاً: مازن كينج القدرات"
                className={`w-full pr-10 pl-4 py-3 text-sm font-bold rounded-xl border focus:outline-none focus:ring-2 ${
                  isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-sky-500/25'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500/20'
                }`}
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الاسم'}</span>
            </button>

            {!isRequired && onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className={`py-3 px-4 rounded-xl font-black text-xs sm:text-sm border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                }`}
              >
                إلغاء
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
