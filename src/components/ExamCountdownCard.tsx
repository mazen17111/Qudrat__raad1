import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Pencil, Trash2, X, Sparkles, Check } from 'lucide-react';
import { useDialect } from '../utils/dialect';

interface ExamCountdownCardProps {
  studentId?: string;
  isDarkMode: boolean;
}

const STORAGE_KEY_PREFIX = 'raad_student_exam_date_';
const LEGACY_GLOBAL_STORAGE_KEY = 'raad_student_exam_date';

function getStorageKey(studentId?: string): string {
  return studentId ? `${STORAGE_KEY_PREFIX}${studentId}` : LEGACY_GLOBAL_STORAGE_KEY;
}

function parseIsoDateLocal(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const parsed = new Date(y, m - 1, d);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

function formatTodayLocalIso(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calculateDaysRemaining(dateStr: string | null, now: Date): number | null {
  if (!dateStr) return null;
  const targetMidnight = parseIsoDateLocal(dateStr);
  if (!targetMidnight) return null;
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

function loadSavedExamDate(studentId?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = getStorageKey(studentId);
    const val = window.localStorage.getItem(key);
    if (val && parseIsoDateLocal(val)) return val;
    if (studentId) {
      const legacyVal = window.localStorage.getItem(LEGACY_GLOBAL_STORAGE_KEY);
      if (legacyVal && parseIsoDateLocal(legacyVal)) return legacyVal;
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

function saveExamDateLocally(studentId: string | undefined, dateStr: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getStorageKey(studentId);
    if (dateStr && parseIsoDateLocal(dateStr)) {
      window.localStorage.setItem(key, dateStr);
    } else {
      window.localStorage.removeItem(key);
      if (studentId) {
        window.localStorage.removeItem(LEGACY_GLOBAL_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage access issues
  }
}

export const ExamCountdownCard: React.FC<ExamCountdownCardProps> = ({
  studentId,
  isDarkMode,
}) => {
  const { t } = useDialect();
  const [savedDate, setSavedDate] = useState<string | null>(() => loadSavedExamDate(studentId));
  const [now, setNow] = useState<Date>(() => new Date());
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [draftDate, setDraftDate] = useState<string>('');

  // Re-sync if studentId changes (still 0 Firebase reads)
  useEffect(() => {
    setSavedDate(loadSavedExamDate(studentId));
  }, [studentId]);

  // Automatically keep device date up-to-date across midnight, tab focus, and 1-min tick
  useEffect(() => {
    const refreshClock = () => setNow(new Date());

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };

    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', handleVisibility);

    const intervalId = window.setInterval(refreshClock, 60_000);

    // Schedule an exact refresh 2 seconds after next local midnight
    const current = new Date();
    const nextMidnight = new Date(
      current.getFullYear(),
      current.getMonth(),
      current.getDate() + 1,
      0,
      0,
      2
    );
    const msUntilMidnight = Math.max(1_000, nextMidnight.getTime() - current.getTime());
    const midnightTimeoutId = window.setTimeout(refreshClock, msUntilMidnight);

    return () => {
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
      window.clearTimeout(midnightTimeoutId);
    };
  }, [now]);

  const todayIso = useMemo(() => formatTodayLocalIso(now), [now]);
  const daysRemaining = useMemo(
    () => calculateDaysRemaining(savedDate, now),
    [savedDate, now]
  );

  const draftPreviewDays = useMemo(
    () => calculateDaysRemaining(draftDate || null, now),
    [draftDate, now]
  );

  const openPicker = useCallback(() => {
    setDraftDate(savedDate || todayIso);
    setIsPickerOpen(true);
  }, [savedDate, todayIso]);

  const closePicker = useCallback(() => {
    setIsPickerOpen(false);
  }, []);

  const handleSave = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!draftDate || !parseIsoDateLocal(draftDate)) return;
      saveExamDateLocally(studentId, draftDate);
      setSavedDate(draftDate);
      setNow(new Date());
      setIsPickerOpen(false);
    },
    [draftDate, studentId]
  );

  const handleDelete = useCallback(() => {
    saveExamDateLocally(studentId, null);
    setSavedDate(null);
    setDraftDate('');
    setIsPickerOpen(false);
  }, [studentId]);

  const formattedSavedDate = useMemo(() => {
    if (!savedDate) return '';
    const parsed = parseIsoDateLocal(savedDate);
    if (!parsed) return savedDate;
    try {
      return parsed.toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return savedDate;
    }
  }, [savedDate]);

  return (
    <>
      {/* Sleek Golden/Dark Smart Exam Countdown Card next to "المميزات" */}
      <div
        className={`relative inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border transition shadow-sm ${
          daysRemaining === 0
            ? 'bg-gradient-to-r from-amber-500/25 via-yellow-500/25 to-emerald-500/20 border-amber-400 shadow-amber-500/10'
            : isDarkMode
            ? 'bg-gradient-to-r from-slate-900/95 via-amber-500/15 to-amber-400/20 border-amber-400/75 hover:border-amber-300'
            : 'bg-gradient-to-r from-amber-500/15 via-amber-400/20 to-yellow-500/15 border-amber-400 hover:border-amber-500'
        }`}
      >
        {/* State 1: No date selected yet */}
        {daysRemaining === null && (
          <button
            type="button"
            onClick={openPicker}
            className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black cursor-pointer group"
          >
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 dark:text-amber-300 shrink-0" />
            <span className={isDarkMode ? 'text-amber-100 whitespace-nowrap' : 'text-slate-900 whitespace-nowrap'}>
              {t.examCountdownSetTitle}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-black text-[10px] sm:text-[11px] shadow-xs group-hover:bg-amber-400 transition whitespace-nowrap">
              {t.examCountdownSetBtn}
            </span>
          </button>
        )}

        {/* State 2: Upcoming Exam (daysRemaining > 0) */}
        {daysRemaining !== null && daysRemaining > 0 && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={openPicker}
              title={formattedSavedDate ? `${t.examCountdownPreviewLabel} ${formattedSavedDate}` : t.examCountdownEditTitle}
              className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-black cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0 hidden sm:inline" />
              <span className={isDarkMode ? 'text-slate-100 whitespace-nowrap' : 'text-slate-900 whitespace-nowrap'}>
                {t.examCountdownRemainingPrefix}
              </span>
              <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-lg bg-amber-500/25 border border-amber-400/60 text-amber-700 dark:text-amber-300 font-black tabular-nums whitespace-nowrap">
                <span>{daysRemaining}</span>
                <span>{t.examCountdownDayUnit}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={openPicker}
              title={t.examCountdownEditTitle}
              aria-label={t.examCountdownEditTitle}
              className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800/80 border-amber-400/35 text-amber-300 hover:bg-slate-700 hover:border-amber-300'
                  : 'bg-white/80 border-amber-300 text-amber-700 hover:bg-amber-50'
              }`}
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* State 3: Exam Day (daysRemaining === 0) */}
        {daysRemaining === 0 && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black cursor-pointer text-right"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
              <span className="text-amber-700 dark:text-amber-200 font-black leading-tight">
                {t.examCountdownTodayMsg}
              </span>
            </button>
            <button
              type="button"
              onClick={openPicker}
              title={t.examCountdownEditTitle}
              aria-label={t.examCountdownEditTitle}
              className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800/80 border-amber-400/40 text-amber-300 hover:bg-slate-700'
                  : 'bg-white/80 border-amber-300 text-amber-700 hover:bg-amber-50'
              }`}
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* State 4: Date Passed (daysRemaining < 0) */}
        {daysRemaining !== null && daysRemaining < 0 && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="flex items-center gap-1.5 text-[11px] sm:text-xs font-black cursor-pointer group"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-black group-hover:bg-amber-400 transition whitespace-nowrap">
                {t.examCountdownSetNewBtn}
              </span>
            </button>
            <button
              type="button"
              onClick={openPicker}
              title={t.examCountdownEditTitle}
              aria-label={t.examCountdownEditTitle}
              className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800/80 border-amber-400/35 text-amber-300 hover:bg-slate-700'
                  : 'bg-white/80 border-amber-300 text-amber-700 hover:bg-amber-50'
              }`}
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Calendar Date Picker Modal (portaled to body to escape sticky header backdrop-filter) */}
      {isPickerOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/85"
          onClick={closePicker}
          dir="rtl"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl transition-all ${
              isDarkMode
                ? 'bg-slate-900 border-amber-400/40 text-slate-100'
                : 'bg-white border-amber-400/70 text-slate-900'
            }`}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black leading-snug">
                    {t.examCountdownModalTitle}
                  </h3>
                  <p
                    className={`text-xs mt-0.5 leading-relaxed ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {t.examCountdownModalSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePicker}
                aria-label={t.examCountdownCancelBtn}
                className={`p-1.5 rounded-xl border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="student-exam-date-input"
                  className={`block text-xs font-black mb-2 ${
                    isDarkMode ? 'text-amber-300' : 'text-slate-800'
                  }`}
                >
                  {t.examCountdownInputLabel}
                </label>
                <input
                  id="student-exam-date-input"
                  type="date"
                  min={todayIso}
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  style={{ colorScheme: isDarkMode ? 'dark' : 'light' }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none transition ${
                    isDarkMode
                      ? 'bg-slate-800 border-amber-400/40 text-white focus:border-amber-400'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-amber-500'
                  }`}
                  required
                />
              </div>

              {/* Live preview badge of drafted countdown */}
              {draftPreviewDays !== null && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
                    isDarkMode
                      ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <span>{t.examCountdownPreviewLabel}</span>
                  <span className="font-black tabular-nums">
                    {draftPreviewDays === 0
                      ? t.examCountdownTodayMsg
                      : draftPreviewDays > 0
                      ? `${t.examCountdownRemainingPrefix} ${draftPreviewDays} ${t.examCountdownDayUnit}`
                      : t.examCountdownPassedLabel}
                  </span>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={!draftDate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs sm:text-sm shadow-sm transition cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{t.examCountdownSaveBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={closePicker}
                    className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                      isDarkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {t.examCountdownCancelBtn}
                  </button>
                </div>

                {savedDate && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-black transition cursor-pointer ${
                      isDarkMode
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                        : 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.examCountdownDeleteBtn}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
