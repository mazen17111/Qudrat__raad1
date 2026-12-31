import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Pencil, Trash2, X, Sparkles, Check, ChevronLeft } from 'lucide-react';
import { StudentUser } from '../types';
import { useDialect } from '../utils/dialect';

interface ExamCountdownCardProps {
  studentId?: string;
  telegramId?: string | number;
  currentUser?: StudentUser;
  remoteExamDate?: string | null;
  remoteExamStartDate?: string | null;
  isDarkMode: boolean;
  compactWorkspace?: boolean;
}

const STORAGE_KEY_PREFIX = 'raad_student_exam_date_';
const START_STORAGE_KEY_PREFIX = 'raad_student_exam_start_';
const LEGACY_GLOBAL_STORAGE_KEY = 'raad_student_exam_date';
const LEGACY_GLOBAL_START_KEY = 'raad_student_exam_start';

function getStorageKey(studentId?: string): string {
  return studentId ? `${STORAGE_KEY_PREFIX}${studentId}` : LEGACY_GLOBAL_STORAGE_KEY;
}

function getStartStorageKey(studentId?: string): string {
  return studentId ? `${START_STORAGE_KEY_PREFIX}${studentId}` : LEGACY_GLOBAL_START_KEY;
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

function calculateDaysBetween(startStr: string | null, endStr: string | null): number | null {
  if (!startStr || !endStr) return null;
  const startMidnight = parseIsoDateLocal(startStr);
  const endMidnight = parseIsoDateLocal(endStr);
  if (!startMidnight || !endMidnight) return null;
  return Math.round((endMidnight.getTime() - startMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

function calculateDaysRemaining(dateStr: string | null, now: Date): number | null {
  if (!dateStr) return null;
  const targetMidnight = parseIsoDateLocal(dateStr);
  if (!targetMidnight) return null;
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

function loadSavedExamDate(studentId?: string, telegramId?: string | number, email?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    if (studentId) {
      const val = window.localStorage.getItem(getStorageKey(studentId));
      if (val && parseIsoDateLocal(val)) return val;
    }
    if (telegramId !== undefined && telegramId !== null && String(telegramId).trim() !== '') {
      const tgKey = `${STORAGE_KEY_PREFIX}tg_${String(telegramId).trim()}`;
      const tgVal = window.localStorage.getItem(tgKey);
      if (tgVal && parseIsoDateLocal(tgVal)) return tgVal;
    }
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const emailVal = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}email_${cleanEmail}`);
      if (emailVal && parseIsoDateLocal(emailVal)) return emailVal;
    }
    if (!studentId && !telegramId && !cleanEmail) {
      const legacyVal = window.localStorage.getItem(LEGACY_GLOBAL_STORAGE_KEY);
      if (legacyVal && parseIsoDateLocal(legacyVal)) return legacyVal;
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

function loadSavedStartDate(studentId?: string, telegramId?: string | number, email?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    if (studentId) {
      const val = window.localStorage.getItem(getStartStorageKey(studentId));
      if (val && parseIsoDateLocal(val)) return val;
    }
    if (telegramId !== undefined && telegramId !== null && String(telegramId).trim() !== '') {
      const tgStartKey = `${START_STORAGE_KEY_PREFIX}tg_${String(telegramId).trim()}`;
      const tgVal = window.localStorage.getItem(tgStartKey);
      if (tgVal && parseIsoDateLocal(tgVal)) return tgVal;
    }
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanEmail) {
      const emailStartVal = window.localStorage.getItem(`${START_STORAGE_KEY_PREFIX}email_${cleanEmail}`);
      if (emailStartVal && parseIsoDateLocal(emailStartVal)) return emailStartVal;
    }
    if (!studentId && !telegramId && !cleanEmail) {
      const legacyVal = window.localStorage.getItem(LEGACY_GLOBAL_START_KEY);
      if (legacyVal && parseIsoDateLocal(legacyVal)) return legacyVal;
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

function saveExamDateLocally(
  studentId: string | undefined,
  dateStr: string | null,
  startStr?: string | null,
  telegramId?: string | number,
  email?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const tgIdStr =
      telegramId !== undefined && telegramId !== null ? String(telegramId).trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const keysToTouch = [getStorageKey(studentId)];
    const startKeysToTouch = [getStartStorageKey(studentId)];
    if (tgIdStr) {
      keysToTouch.push(`${STORAGE_KEY_PREFIX}tg_${tgIdStr}`);
      startKeysToTouch.push(`${START_STORAGE_KEY_PREFIX}tg_${tgIdStr}`);
    }
    if (cleanEmail) {
      keysToTouch.push(`${STORAGE_KEY_PREFIX}email_${cleanEmail}`);
      startKeysToTouch.push(`${START_STORAGE_KEY_PREFIX}email_${cleanEmail}`);
    }

    if (dateStr && parseIsoDateLocal(dateStr)) {
      keysToTouch.forEach((k) => window.localStorage.setItem(k, dateStr));
      if (startStr && parseIsoDateLocal(startStr)) {
        startKeysToTouch.forEach((k) => window.localStorage.setItem(k, startStr));
      }
    } else {
      keysToTouch.forEach((k) => window.localStorage.removeItem(k));
      startKeysToTouch.forEach((k) => window.localStorage.removeItem(k));
      if (studentId) {
        window.localStorage.removeItem(LEGACY_GLOBAL_STORAGE_KEY);
        window.localStorage.removeItem(LEGACY_GLOBAL_START_KEY);
      }
    }
  } catch {
    // ignore storage access issues
  }
}

export const ExamCountdownCard: React.FC<ExamCountdownCardProps> = ({
  studentId,
  telegramId,
  currentUser,
  remoteExamDate,
  remoteExamStartDate,
  isDarkMode,
  compactWorkspace = false,
}) => {
  const { t } = useDialect();
  const userEmail = currentUser?.email;
  const [savedDate, setSavedDate] = useState<string | null>(() => {
    const local = loadSavedExamDate(studentId, telegramId, userEmail);
    if (local) return local;
    if (remoteExamDate && parseIsoDateLocal(remoteExamDate)) return remoteExamDate;
    return null;
  });
  const [savedStartDate, setSavedStartDate] = useState<string | null>(() => {
    const localStart = loadSavedStartDate(studentId, telegramId, userEmail);
    if (localStart) return localStart;
    if (remoteExamStartDate && parseIsoDateLocal(remoteExamStartDate)) return remoteExamStartDate;
    return null;
  });
  const [now, setNow] = useState<Date>(() => new Date());
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [draftDate, setDraftDate] = useState<string>('');

  // Re-sync when studentId or remote Firestore date updates (0 extra reads)
  // Never clear a locally saved date unless user explicitly clicks "حذف الموعد"
  useEffect(() => {
    const localDate = loadSavedExamDate(studentId, telegramId, userEmail);
    const localStart = loadSavedStartDate(studentId, telegramId, userEmail);
    const validRemoteDate =
      remoteExamDate && parseIsoDateLocal(remoteExamDate) ? remoteExamDate : null;
    const validRemoteStart =
      remoteExamStartDate && parseIsoDateLocal(remoteExamStartDate) ? remoteExamStartDate : null;

    if (localDate) {
      saveExamDateLocally(studentId, localDate, localStart || validRemoteStart, telegramId, userEmail);
      setSavedDate(localDate);
      setSavedStartDate(localStart || validRemoteStart);
    } else if (validRemoteDate) {
      saveExamDateLocally(studentId, validRemoteDate, validRemoteStart, telegramId, userEmail);
      setSavedDate(validRemoteDate);
      setSavedStartDate(validRemoteStart);
    } else if (remoteExamDate === '') {
      setSavedDate(null);
      setSavedStartDate(null);
    }
  }, [studentId, telegramId, userEmail, remoteExamDate, remoteExamStartDate]);

  // Keep device date up-to-date across midnight, tab focus, and visibility return (0 polling intervals)
  useEffect(() => {
    const refreshClock = () => setNow(new Date());

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };

    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', handleVisibility);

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

  // Remaining fraction (1.0 when far / just set -> decreases toward 0.0 as exam date approaches)
  const remainingFraction = useMemo(() => {
    if (daysRemaining === null || daysRemaining <= 0) return 0;
    const totalFromStart = calculateDaysBetween(savedStartDate, savedDate);
    const effectiveTotal = Math.max(1, totalFromStart || Math.max(30, daysRemaining), daysRemaining);
    return Math.max(0, Math.min(1, daysRemaining / effectiveTotal));
  }, [daysRemaining, savedStartDate, savedDate]);

  // Dynamic accent hex as exam date approaches (safe across Light/Dark/Black themes)
  const countdownAccent = useMemo(() => {
    if (daysRemaining === null) {
      return { solid: '#d97706', softBg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.48)' };
    }
    if (daysRemaining === 0) {
      return { solid: '#10b981', softBg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.52)' };
    }
    if (daysRemaining < 0) {
      return { solid: '#f59e0b', softBg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.45)' };
    }
    if (daysRemaining <= 3 || remainingFraction <= 0.18) {
      return { solid: '#e11d48', softBg: 'rgba(244, 63, 94, 0.14)', border: 'rgba(244, 63, 94, 0.48)' };
    }
    if (daysRemaining <= 10 || remainingFraction <= 0.45) {
      return { solid: '#ea580c', softBg: 'rgba(249, 115, 22, 0.14)', border: 'rgba(249, 115, 22, 0.48)' };
    }
    return { solid: '#d97706', softBg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.48)' };
  }, [daysRemaining, remainingFraction]);

  const openPicker = useCallback(() => {
    setDraftDate(savedDate || todayIso);
    setIsPickerOpen(true);
  }, [savedDate, todayIso]);

  const closePicker = useCallback(() => {
    setIsPickerOpen(false);
  }, []);

  const persistExamCountdown = useCallback(
    (nextDate: string | null, nextStart: string | null) => {
      if (currentUser) {
        try {
          const nowIso = new Date().toISOString();
          window.dispatchEvent(
            new CustomEvent('raad-students-updated', {
              detail: {
                student: {
                  ...currentUser,
                  examCountdownDate: nextDate || '',
                  examCountdownStartDate: nextStart || '',
                  preferencesUpdatedAt: nowIso,
                  updatedAt: nowIso,
                },
                countdownFieldsPatch: {
                  examCountdownDate: nextDate || '',
                  examCountdownStartDate: nextStart || '',
                  preferencesUpdatedAt: nowIso,
                  updatedAt: nowIso,
                },
              },
            })
          );
        } catch {}
      }
    },
    [currentUser]
  );

  const handleSave = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!draftDate || !parseIsoDateLocal(draftDate)) return;
      const startToSave =
        draftDate === savedDate && savedStartDate ? savedStartDate : todayIso;
      saveExamDateLocally(studentId, draftDate, startToSave, telegramId, userEmail);
      setSavedDate(draftDate);
      setSavedStartDate(startToSave);
      setNow(new Date());
      setIsPickerOpen(false);
      persistExamCountdown(draftDate, startToSave);
    },
    [draftDate, savedDate, savedStartDate, studentId, telegramId, userEmail, todayIso, persistExamCountdown]
  );

  const handleDelete = useCallback(() => {
    saveExamDateLocally(studentId, null, null, telegramId, userEmail);
    setSavedDate(null);
    setSavedStartDate(null);
    setDraftDate('');
    setIsPickerOpen(false);
    persistExamCountdown('', '');
  }, [studentId, telegramId, userEmail, persistExamCountdown]);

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

  const progressWidthPercent =
    daysRemaining === null
      ? 0
      : daysRemaining === 0
      ? 100
      : daysRemaining > 0
      ? Math.max(8, Math.round(remainingFraction * 100))
      : 100;

  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        title={
          daysRemaining === null
            ? t.examCountdownSetTitle
            : daysRemaining > 0
            ? `${t.examCountdownRemainingPrefix} ${daysRemaining} ${t.examCountdownDayUnit}${formattedSavedDate ? ` (${formattedSavedDate})` : ''} — ${t.examCountdownEditTitle}`
            : daysRemaining === 0
            ? `${t.examCountdownTodayMsg} — ${t.examCountdownEditTitle}`
            : `${t.examCountdownPassedLabel} — ${t.examCountdownSetNewBtn}`
        }
        aria-label={
          daysRemaining === null
            ? t.examCountdownSetTitle
            : daysRemaining > 0
            ? `${t.examCountdownRemainingPrefix} ${daysRemaining} ${t.examCountdownDayUnit}`
            : daysRemaining === 0
            ? t.examCountdownTodayMsg
            : t.examCountdownSetNewBtn
        }
        style={
          compactWorkspace
            ? undefined
            : {
                borderColor: countdownAccent.border,
              }
        }
        className={
          compactWorkspace
            ? `relative w-full h-[58px] rounded-2xl border px-3.5 text-right transition-colors cursor-pointer group flex items-center justify-between gap-2.5 whitespace-nowrap min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] hover:border-[#38BDF8]/70 hover:bg-[#142544] text-[#F1F5F9]'
                  : 'bg-white border-blue-200 hover:border-[#1D4ED8]/60 hover:bg-blue-50/70 text-slate-900'
              }`
            : `relative w-full h-full min-h-[56px] rounded-xl border px-3 py-2 text-right transition cursor-pointer group flex flex-col justify-center ${
                isDarkMode
                  ? 'bg-[#101829] hover:bg-[#141f36]'
                  : 'bg-white hover:bg-slate-50/90'
              }`
        }
      >
        {compactWorkspace ? (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  daysRemaining === 0
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                    : daysRemaining !== null && daysRemaining <= 3
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                    : isDarkMode
                    ? 'bg-[#1D4ED8]/18 border-[#38BDF8]/30 text-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <Calendar className="w-4 h-4 shrink-0" />
              </span>
              <span className="min-w-0 flex flex-col leading-tight">
                <span className="text-xs sm:text-[13px] font-bold truncate">
                  {daysRemaining === null
                    ? 'تاريخ الاختبار'
                    : daysRemaining > 0
                    ? `بعد ${daysRemaining} يوم`
                    : daysRemaining === 0
                    ? 'يوم الاختبار!'
                    : 'تحديث الموعد'}
                </span>
                <span
                  className={`text-[10px] sm:text-[11px] font-medium truncate mt-0.5 tabular-nums ${
                    isDarkMode ? 'text-[#94A3B8]' : 'text-slate-500'
                  }`}
                >
                  {daysRemaining === null ? 'حدد موعدك الآن' : formattedSavedDate || 'تعديل الموعد'}
                </span>
              </span>
            </div>
            <ChevronLeft
              className={`w-4 h-4 shrink-0 transition-transform group-hover:-translate-x-0.5 ${
                isDarkMode ? 'text-[#64748B] group-hover:text-[#38BDF8]' : 'text-slate-400 group-hover:text-[#1D4ED8]'
              }`}
            />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2.5 w-full">
              {/* Icon Badge + Copy */}
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div
                  data-preserve-colors="true"
                  style={{ backgroundColor: countdownAccent.solid }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                >
                  {daysRemaining === 0 ? (
                    <Sparkles className="w-4 h-4" />
                  ) : (
                    <Calendar className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] font-bold truncate ${
                        isDarkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {daysRemaining === null
                        ? t.examCountdownSetTitle
                        : daysRemaining > 0
                        ? 'موعد اختبارك'
                        : daysRemaining === 0
                        ? 'يوم الاختبار!'
                        : 'موعد الاختبار'}
                    </span>
                    {formattedSavedDate && daysRemaining !== null && (
                      <span
                        className={`text-[9px] font-bold tabular-nums px-1.5 py-0.2 rounded shrink-0 ${
                          isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {formattedSavedDate}
                      </span>
                    )}
                  </div>

                  <div
                    className={`text-xs sm:text-[13px] font-black leading-tight mt-0.5 tabular-nums truncate ${
                      isDarkMode ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {daysRemaining === null ? (
                      <span>حدّد تاريخ اختبارك</span>
                    ) : daysRemaining > 0 ? (
                      <span>
                        {t.examCountdownRemainingPrefix}{' '}
                        <span style={{ color: countdownAccent.solid }}>{daysRemaining}</span>{' '}
                        {t.examCountdownDayUnit}
                      </span>
                    ) : daysRemaining === 0 ? (
                      <span className="text-emerald-500">{t.examCountdownTodayMsg}</span>
                    ) : (
                      <span className="text-amber-500">{t.examCountdownPassedLabel}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Action Cue */}
              <div className="shrink-0">
                {daysRemaining === null ? (
                  <span
                    data-preserve-colors="true"
                    style={{ backgroundColor: countdownAccent.solid }}
                    className="px-2 py-1 rounded-lg text-white font-black text-[10px] group-hover:brightness-110 transition whitespace-nowrap"
                  >
                    {t.examCountdownSetBtn}
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-extrabold transition ${
                      isDarkMode
                        ? 'bg-slate-800/80 border-slate-700 text-slate-300 group-hover:border-slate-500'
                        : 'bg-slate-50 border-slate-200 text-slate-700 group-hover:border-slate-300'
                    }`}
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    <span>تعديل</span>
                  </span>
                )}
              </div>
            </div>

            {/* Hairline Bottom Countdown Progress Bar */}
            {daysRemaining !== null && (
              <div
                data-progress-track="true"
                className={`mt-1.5 w-full h-1 rounded-full overflow-hidden ${
                  isDarkMode ? 'bg-slate-800' : 'bg-slate-200/85'
                }`}
              >
                <div
                  data-progress-fill="true"
                  data-preserve-colors="true"
                  style={{
                    width: `${progressWidthPercent}%`,
                    backgroundColor: countdownAccent.solid,
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>
            )}
          </>
        )}
      </button>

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
