import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ArrowRight,
  ZoomIn,
  FolderPlus,
  Flag,
  Clock,
  CheckCircle2,
  AlertCircle,
  ListChecks,
  User,
  PanelLeft,
  X,
  RefreshCw,
  Sun,
  Moon,
  AlertTriangle,
} from 'lucide-react';
import { BaseExamSystemProps } from './examSystemTypes';
import { ExamQuestionImage, extractQuestionImageUrl } from '../../utils/examImagePack';
import { ExamPenMenuButton, ExamPenOverlay, ExamPenMode } from '../ExamPenOverlay';
import { useDialect } from '../../utils/dialect';

const SIDEBAR_SIDE_STORAGE_KEY = 'nimer_sidebar_side';
const FONT_SIZE_STORAGE_KEY = 'nimer_font_size_v2';
const OPTIONS_FONT_SIZE_STORAGE_KEY = 'nimer_options_font_size_v2';
const MIN_NIMR_FONT_SIZE = 14;
const MAX_NIMR_FONT_SIZE = 26;
const DEFAULT_QUESTION_FONT_SIZE = 18;
const DEFAULT_OPTIONS_FONT_SIZE = 16;

function loadInitialSidebarSide(): 'left' | 'right' {
  if (typeof window === 'undefined') return 'left';
  try {
    const saved = window.localStorage.getItem(SIDEBAR_SIDE_STORAGE_KEY);
    if (saved === 'right' || saved === 'left') return saved;
  } catch {}
  return 'left';
}

function loadInitialFontSize(): number {
  if (typeof window === 'undefined') return DEFAULT_QUESTION_FONT_SIZE;
  try {
    const raw = Number(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_NIMR_FONT_SIZE && raw <= MAX_NIMR_FONT_SIZE) {
      return raw;
    }
  } catch {}
  return DEFAULT_QUESTION_FONT_SIZE;
}

function loadInitialOptionsFontSize(): number {
  if (typeof window === 'undefined') return DEFAULT_OPTIONS_FONT_SIZE;
  try {
    const raw = Number(window.localStorage.getItem(OPTIONS_FONT_SIZE_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_NIMR_FONT_SIZE && raw <= MAX_NIMR_FONT_SIZE) {
      return raw;
    }
  } catch {}
  return DEFAULT_OPTIONS_FONT_SIZE;
}

const NimrQuestionNumberGrid = React.memo<{
  totalQuestions: number;
  currentIdx: number;
  selectedAnswers: Record<number, number>;
  markedForReview: Record<number, boolean>;
  isDarkMode: boolean;
  onSelectIndex: (idx: number) => void;
}>(({
  totalQuestions,
  currentIdx,
  selectedAnswers,
  markedForReview,
  isDarkMode,
  onSelectIndex,
}) => (
  <div className="grid grid-cols-6 gap-1.5 max-h-[240px] overflow-y-auto p-1.5 justify-items-center">
    {Array.from({ length: totalQuestions }, (_, i) => {
      const isCurrent = i === currentIdx;
      const isAnswered = selectedAnswers[i] !== undefined;
      const isMarked = !!markedForReview[i];

      let cellClasses = isDarkMode
        ? 'bg-slate-800 border border-slate-600 text-slate-300 hover:border-teal-400'
        : 'bg-white border border-[#CBD5E1] text-[#64748B] hover:border-[#00796B]';

      let preserveColors = false;
      if (isCurrent) {
        cellClasses = 'bg-[#F97316] border border-[#EA580C] text-white shadow-xs';
        preserveColors = true;
      } else if (isMarked) {
        cellClasses = 'bg-[#EAB308] border border-[#CA8A04] text-[#1E293B]';
        preserveColors = true;
      } else if (isAnswered) {
        cellClasses = 'bg-[#16A34A] border border-[#15803D] text-white';
        preserveColors = true;
      }

      return (
        <button
          key={i}
          type="button"
          data-preserve-colors={preserveColors ? 'true' : undefined}
          onClick={() => onSelectIndex(i)}
          className={`w-7 h-7 rounded text-xs font-bold tabular-nums cursor-pointer transition-transform active:scale-95 flex items-center justify-center relative ${cellClasses}`}
          title={`الانتقال للسؤال رقم ${i + 1}`}
        >
          <span>{i + 1}</span>
          {isCurrent && isMarked && (
            <span
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#EAB308] ring-1 ring-white"
              title="مميز للمراجعة"
            />
          )}
        </button>
      );
    })}
  </div>
));

export const NimrExamSystem: React.FC<BaseExamSystemProps> = ({
  safeQuestions,
  currentIdx,
  setCurrentIdx,
  selectedAnswers,
  handleSelectOption,
  visitedIndices,
  markedForReview,
  setMarkedForReview,
  isTimed,
  timeLeft,
  formatTime,
  currentUser,
  nationalId,
  examTitle,
  handleRequestExit,
  finishTest,
  setShowFolderModalForQ,
  currentQCustomFolders,
  setZoomedImageUrl,
  setImageZoomScale,
  setShowExamInstructionsModal,
  setShowSectionModal,
  setShowEquationsModal,
  isDarkMode = false,
  onToggleDarkMode,
  onCycleExamSystem,
}) => {
  const { dialect } = useDialect();
  const currentQ = safeQuestions[currentIdx] || safeQuestions[0];
  const safeOptions = Array.isArray(currentQ?.options) && currentQ.options.length > 0
    ? currentQ.options
    : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  const [sidebarSide, setSidebarSide] = useState<'left' | 'right'>(loadInitialSidebarSide);
  const [questionFontSize, setQuestionFontSize] = useState<number>(loadInitialFontSize);
  const [optionsFontSize, setOptionsFontSize] = useState<number>(loadInitialOptionsFontSize);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [showFinalReview, setShowFinalReview] = useState(false);
  const [showConfirmFinishModal, setShowConfirmFinishModal] = useState(false);
  const [showDeferredModal, setShowDeferredModal] = useState(false);

  const [isInstructionsOpen, setIsInstructionsOpen] = useState(true);
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [reviewToast, setReviewToast] = useState<string | null>(null);
  const [penMode, setPenMode] = useState<ExamPenMode>(null);

  const answeredCount = useMemo(() => Object.keys(selectedAnswers).length, [selectedAnswers]);
  const remainingCount = Math.max(0, safeQuestions.length - answeredCount);
  const markedIndices = useMemo(
    () =>
      safeQuestions
        .map((_, idx) => (markedForReview[idx] ? idx : -1))
        .filter((idx) => idx !== -1),
    [safeQuestions, markedForReview]
  );
  const markedCount = markedIndices.length;

  const toggleSidebarSide = useCallback(() => {
    setSidebarSide((prev) => {
      const next: 'left' | 'right' = prev === 'left' ? 'right' : 'left';
      try {
        window.localStorage.setItem(SIDEBAR_SIDE_STORAGE_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  const stepFontSizes = useCallback((delta: number) => {
    setQuestionFontSize((prev) => {
      const clamped = Math.max(MIN_NIMR_FONT_SIZE, Math.min(MAX_NIMR_FONT_SIZE, prev + delta));
      try {
        window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(clamped));
      } catch {}
      return clamped;
    });
    setOptionsFontSize((prev) => {
      const clamped = Math.max(MIN_NIMR_FONT_SIZE, Math.min(MAX_NIMR_FONT_SIZE, prev + delta));
      try {
        window.localStorage.setItem(OPTIONS_FONT_SIZE_STORAGE_KEY, String(clamped));
      } catch {}
      return clamped;
    });
  }, []);

  const resetDefaultFontSizes = useCallback(() => {
    setQuestionFontSize(DEFAULT_QUESTION_FONT_SIZE);
    setOptionsFontSize(DEFAULT_OPTIONS_FONT_SIZE);
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(DEFAULT_QUESTION_FONT_SIZE));
      window.localStorage.setItem(OPTIONS_FONT_SIZE_STORAGE_KEY, String(DEFAULT_OPTIONS_FONT_SIZE));
    } catch {}
  }, []);

  const handleSelectQuestion = useCallback(
    (idx: number) => {
      setCurrentIdx(idx);
      setIsMobileSidebarOpen(false);
    },
    [setCurrentIdx]
  );

  const difficultyLabel = currentQ?.difficulty?.trim() || 'متوسط';
  const studentAccountLine =
    currentUser?.email ||
    (currentUser?.telegramUsername ? `@${currentUser.telegramUsername}` : '');

  const noUnansweredToast =
    dialect === 'eg'
      ? 'عاش! جاوبت على كل الأسئلة بالكامل ✓'
      : dialect === 'sa'
      ? 'كفو! جاوبت على جميع الأسئلة بالكامل ✓'
      : 'رائع! جميع الأسئلة مكتملة ومجاب عليها بالكامل ✓';

  const noMarkedToast =
    dialect === 'eg'
      ? 'مفيش أسئلة مؤجلة للمراجعة دلوقتي'
      : dialect === 'sa'
      ? 'ما فيه أسئلة مؤجلة للمراجعة الحين'
      : 'لا توجد أسئلة مؤجلة أو مميزة للمراجعة حالياً';

  const reviewInstructionsText =
    dialect === 'eg'
      ? 'اضغط على أي سؤال في الجدول تحت عشان ترجع له وتعدل إجابتك قبل التسليم النهائي، أو استخدم أزرار المراجعة السريعة تحت.'
      : dialect === 'sa'
      ? 'اضغط على أي سؤال في الجدول تحت عشان ترجع له وتعدل إجابتك قبل اعتماد التسليم النهائي، أو استخدم أزرار المراجعة السريعة بالأسفل.'
      : 'اضغط على أي سؤال في الجدول أدناه للرجوع إليه وتعديل إجابتك قبل اعتماد التسليم النهائي، أو استخدم أزرار المراجعة السريعة بالأسفل.';

  const finishConfirmQuestionSuffix =
    dialect === 'eg'
      ? 'متأكد إنك عايز تسلم الاختبار دلوقتي؟'
      : dialect === 'sa'
      ? 'متأكد إنك تبي تسلم الاختبار الحين؟'
      : 'هل أنت متأكد من تسليم الاختبار الآن؟';

  const handleReviewIncomplete = () => {
    const firstUnanswered = safeQuestions.findIndex((_, idx) => selectedAnswers[idx] === undefined);
    if (firstUnanswered !== -1) {
      setCurrentIdx(firstUnanswered);
      setShowFinalReview(false);
    } else {
      setReviewToast(noUnansweredToast);
      setTimeout(() => setReviewToast(null), 3500);
    }
  };

  const handleReviewAll = () => {
    setCurrentIdx(0);
    setShowFinalReview(false);
  };

  const handleReviewMarked = () => {
    const firstMarked = safeQuestions.findIndex((_, idx) => markedForReview[idx]);
    if (firstMarked !== -1) {
      setCurrentIdx(firstMarked);
      setShowFinalReview(false);
    } else {
      setReviewToast(noMarkedToast);
      setTimeout(() => setReviewToast(null), 3500);
    }
  };

  const handleFinishButtonClick = () => {
    setIsMobileSidebarOpen(false);
    setShowConfirmFinishModal(true);
  };

  const finishConfirmationModal = showConfirmFinishModal ? (
    <div
      onClick={() => setShowConfirmFinishModal(false)}
      className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`rounded-xl shadow-2xl border max-w-md w-full overflow-hidden text-right animate-in fade-in zoom-in-95 duration-150 ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-[#CBD5E1] text-slate-800'
        }`}
        dir="rtl"
      >
        <div
          data-preserve-colors="true"
          className="bg-[#00796B] text-white px-5 py-3 font-bold text-sm sm:text-base flex justify-between items-center"
        >
          <span>{showFinalReview ? 'تأكيد تسليم الاختبار نهائياً' : 'تأكيد إنهاء الاختبار'}</span>
          <button
            type="button"
            onClick={() => setShowConfirmFinishModal(false)}
            className="text-white hover:text-amber-200 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {remainingCount > 0 ? (
            <div
              className={`p-3.5 border rounded-lg text-sm leading-relaxed ${
                isDarkMode
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              لديك <strong className="tabular-nums">{remainingCount}</strong> أسئلة لم تتم الإجابة عليها.{' '}
              {showFinalReview
                ? finishConfirmQuestionSuffix
                : 'هل تريد إنهاء الاختبار والانتقال إلى واجهة المراجعة؟'}
            </div>
          ) : (
            <p className={`text-sm font-semibold leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
              لقد أتممت الإجابة على جميع الأسئلة (<span className="tabular-nums">{safeQuestions.length}</span> سؤالاً).{' '}
              {showFinalReview
                ? finishConfirmQuestionSuffix
                : 'هل تريد إنهاء الاختبار والانتقال إلى واجهة المراجعة؟'}
            </p>
          )}

          <div
            className={`flex flex-wrap items-center justify-end gap-2 pt-3 border-t ${
              isDarkMode ? 'border-slate-800' : 'border-[#E2E8F0]'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowConfirmFinishModal(false)}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  : 'bg-[#F1F5F9] hover:bg-slate-200 text-slate-700'
              }`}
            >
              {showFinalReview ? 'العودة للمراجعة' : 'إلغاء والعودة'}
            </button>
            <button
              type="button"
              data-preserve-colors="true"
              onClick={() => {
                setShowConfirmFinishModal(false);
                if (showFinalReview) {
                  finishTest();
                } else {
                  setShowFinalReview(true);
                }
              }}
              className="px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              {showFinalReview ? 'تأكيد التسليم ✓' : 'تأكيد الإنهاء ✓'}
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  // ================= صفحة المراجعة النهائية - نظام نمر (#00796B) =================
  if (showFinalReview) {
    return (
      <div
        data-exam-root="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`w-screen h-screen flex flex-col select-none overflow-hidden transition-colors ${
          isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-white text-slate-800'
        }`}
        dir="rtl"
      >
        {/* الشريط العلوي المطابق */}
        <header
          data-preserve-colors="true"
          className="h-12 bg-[#00796B] text-white px-2.5 sm:px-4 flex items-center justify-between text-xs sm:text-sm font-bold shrink-0 gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setShowFinalReview(false)}
              className="h-8 px-2.5 sm:px-3 rounded bg-[#005B4F] hover:bg-[#004D40] border border-white/30 text-white text-[11px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap flex items-center gap-1"
            >
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span>العودة<span className="hidden xs:inline sm:inline"> للأسئلة</span></span>
            </button>
            <span className="hidden sm:inline tabular-nums">
              مجموع الأسئلة في الاختبار : {safeQuestions.length}
            </span>
          </div>

          <div className="truncate max-w-[130px] sm:max-w-md px-1 text-center">
            <span className="hidden sm:inline">عنوان الاختبار : </span>{examTitle || 'اختبار القدرات'}
          </div>

          <div className="flex items-center gap-1.5 font-mono tabular-nums bg-[#005B4F] px-2.5 sm:px-3 py-1 rounded border border-white/25 text-[11px] sm:text-xs shrink-0">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{isTimed ? formatTime(timeLeft) : 'حر'}</span>
          </div>
        </header>

        {/* المحتوى الرئيسي للمراجعة */}
        <div
          className={`flex-1 p-3 sm:p-6 overflow-y-auto ${
            isDarkMode ? 'bg-[#0b1120]' : 'bg-[#F8FAFC]'
          }`}
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-4">
            {/* بطاقات الملخص */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div
                className={`border rounded-lg p-3 flex items-center justify-between ${
                  isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
                }`}
              >
                <div>
                  <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    مجموع الأسئلة
                  </div>
                  <div className={`text-xl font-black mt-0.5 tabular-nums ${isDarkMode ? 'text-teal-400' : 'text-[#00796B]'}`}>
                    {safeQuestions.length}
                  </div>
                </div>
                <ListChecks className="w-6 h-6 text-[#00796B]" />
              </div>

              <div
                className={`border rounded-lg p-3 flex items-center justify-between ${
                  isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
                }`}
              >
                <div>
                  <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    تم الإجابة
                  </div>
                  <div className="text-xl font-black mt-0.5 tabular-nums text-[#16A34A]">
                    {answeredCount}
                  </div>
                </div>
                <CheckCircle2 className="w-6 h-6 text-[#16A34A]" />
              </div>

              <div
                className={`border rounded-lg p-3 flex items-center justify-between ${
                  isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
                }`}
              >
                <div>
                  <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    غير مجاب
                  </div>
                  <div className="text-xl font-black text-[#F97316] mt-0.5 tabular-nums">{remainingCount}</div>
                </div>
                <AlertCircle className="w-6 h-6 text-[#F97316]" />
              </div>

              <div
                className={`border rounded-lg p-3 flex items-center justify-between ${
                  isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
                }`}
              >
                <div>
                  <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    الأسئلة المرحلة
                  </div>
                  <div className="text-xl font-black text-[#EAB308] mt-0.5 tabular-nums">{markedCount}</div>
                </div>
                <Flag className="w-6 h-6 text-[#EAB308]" />
              </div>
            </div>

            {/* إرشادات المراجعة */}
            <div
              className={`border rounded-lg overflow-hidden ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
              }`}
            >
              <div
                data-preserve-colors="true"
                onClick={() => setIsInstructionsOpen(!isInstructionsOpen)}
                className="bg-[#00796B] text-white px-4 py-2.5 font-bold text-sm flex items-center justify-between cursor-pointer"
              >
                <span>إرشادات المراجعة النهائية</span>
                <span className="text-xs font-normal opacity-90">
                  {isInstructionsOpen ? 'طي' : 'عرض'}
                </span>
              </div>
              {isInstructionsOpen && (
                <div className={`p-4 text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {reviewInstructionsText}
                </div>
              )}
            </div>

            {/* جدول مراجعة الأسئلة */}
            <div
              className={`border rounded-lg overflow-hidden ${
                isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#CBD5E1]'
              }`}
            >
              <div
                data-preserve-colors="true"
                onClick={() => setIsSectionOpen(!isSectionOpen)}
                className="bg-[#00796B] text-white px-4 py-2.5 font-bold text-sm flex justify-between items-center cursor-pointer"
              >
                <span>ملخص الأسئلة والإجابات</span>
                <span className="text-xs bg-[#005B4F] px-2.5 py-0.5 rounded tabular-nums">
                  {remainingCount > 0 ? `${remainingCount} غير مجاب` : 'جميع الأسئلة مكتملة ✓'}
                </span>
              </div>

              {isSectionOpen && (
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 border-t ${
                    isDarkMode ? 'border-slate-800' : 'border-[#E2E8F0]'
                  }`}
                >
                  {safeQuestions.map((_, idx) => {
                    const isAnswered = selectedAnswers[idx] !== undefined;
                    const isVisited = !!visitedIndices[idx];
                    const isFlagged = !!markedForReview[idx];

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setCurrentIdx(idx);
                          setShowFinalReview(false);
                        }}
                        className={`raad-card-interactive p-3.5 border-l border-b flex justify-between items-center text-right cursor-pointer group ${
                          isDarkMode
                            ? 'bg-slate-900 border-slate-800 hover:bg-slate-800'
                            : 'bg-white border-[#E2E8F0] hover:bg-[#F0FDFA]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            data-preserve-colors="true"
                            className={`w-7 h-7 rounded flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                              isFlagged
                                ? 'bg-[#EAB308] text-[#1E293B]'
                                : isAnswered
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-slate-400 text-white'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="flex flex-col">
                            <span
                              className={`text-sm font-bold ${
                                isDarkMode
                                  ? 'text-slate-100 group-hover:text-teal-300'
                                  : 'text-slate-800 group-hover:text-[#00796B]'
                              }`}
                            >
                              السؤال {idx + 1}
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                isAnswered
                                  ? 'text-[#16A34A]'
                                  : isVisited
                                  ? 'text-[#F97316]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {isAnswered ? 'تم الإجابة ✓' : isVisited ? 'غير مجاب' : 'لم يُعرض'}
                            </span>
                          </div>
                        </div>

                        <Flag
                          className={`w-4 h-4 ${
                            isFlagged
                              ? 'text-[#EAB308] fill-[#EAB308]'
                              : isDarkMode
                              ? 'text-slate-700'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* شريط أزرار المراجعة والتسليم */}
        <div
          data-preserve-colors="true"
          className="bg-[#E8EEF2] dark:bg-slate-900 border-t border-[#CBD5E1] dark:border-slate-800 px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:flex-wrap justify-between items-stretch sm:items-center gap-2 shrink-0"
        >
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleReviewAll}
              className="bg-[#2B6CB0] hover:bg-[#235891] text-white px-2 sm:px-3.5 py-2 rounded text-[11px] sm:text-xs font-bold cursor-pointer transition text-center"
            >
              مراجعة الكل
            </button>
            <button
              type="button"
              onClick={handleReviewIncomplete}
              className="bg-[#2B6CB0] hover:bg-[#235891] text-white px-2 sm:px-3.5 py-2 rounded text-[11px] sm:text-xs font-bold cursor-pointer transition tabular-nums text-center"
            >
              غير المجاب ({remainingCount})
            </button>
            <button
              type="button"
              onClick={handleReviewMarked}
              className="bg-[#2B6CB0] hover:bg-[#235891] text-white px-2 sm:px-3.5 py-2 rounded text-[11px] sm:text-xs font-bold cursor-pointer transition tabular-nums text-center"
            >
              المؤجلة ({markedCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowConfirmFinishModal(true)}
            className="w-full sm:w-auto bg-[#DC2626] hover:bg-[#B91C1C] text-white px-5 py-2.5 sm:py-2 rounded text-xs sm:text-sm font-black cursor-pointer transition shadow-sm text-center"
          >
            اعتماد وتسليم الاختبار ✓
          </button>
        </div>

        {/* الشريط السفلي الرسمي لمنصة رعد */}
        <footer
          data-preserve-colors="true"
          className="h-9 bg-[#00796B] text-white px-4 flex items-center justify-start text-xs font-bold shrink-0"
        >
          محاكي اختبار النمر ( رعد للقدرات )
        </footer>

        {reviewToast && (
          <div
            data-preserve-colors="true"
            className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 bg-[#00796B] text-white px-5 py-2 rounded-lg shadow-xl text-xs sm:text-sm font-bold border border-white/25"
          >
            {reviewToast}
          </div>
        )}

        {/* نافذة تأكيد التسليم في منتصف الشاشة */}
        {finishConfirmationModal}
      </div>
    );
  }

  // ================= واجهة اختبار نظام نمر المطابقة تماماً =================
  const sidebarContent = (
    <>
      {/* 1. بطاقة الوقت المتبقي (أعلى القائمة) */}
      <div
        className={`rounded-lg border p-2.5 text-center ${
          isDarkMode
            ? 'bg-slate-800/85 border-slate-700'
            : 'bg-[#F4F7F9] border-[#CBD5E1]'
        }`}
      >
        <div
          className={`text-[11px] font-bold mb-0.5 ${
            isDarkMode ? 'text-slate-400' : 'text-[#64748B]'
          }`}
        >
          الوقت المتبقي
        </div>
        <div
          className={`text-[28px] leading-tight font-bold font-mono tabular-nums ${
            isTimed && timeLeft <= 60
              ? 'text-[#DC2626]'
              : isDarkMode
              ? 'text-slate-100'
              : 'text-[#1E293B]'
          }`}
        >
          {isTimed ? formatTime(timeLeft) : 'حر'}
        </div>
      </div>

      {/* 2. بطاقة بيانات الطالب والإحصائيات */}
      <div
        className={`rounded-lg border p-2.5 text-center ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700'
            : 'bg-white border-[#CBD5E1]'
        }`}
      >
        {/* أيقونة مستخدم رمادية مربعة في المنتصف */}
        <div
          className={`w-11 h-11 rounded mx-auto mb-2 flex items-center justify-center ${
            isDarkMode
              ? 'bg-slate-800 text-slate-400 border border-slate-700'
              : 'bg-[#E2E8F0] text-[#64748B] border border-[#CBD5E1]'
          }`}
        >
          <User className="w-6 h-6" />
        </div>

        {/* بيانات الطالب الحقيقية في الجلسة */}
        <div className="space-y-0.5 text-center">
          <div
            className={`text-xs font-black truncate ${
              isDarkMode ? 'text-white' : 'text-[#1E293B]'
            }`}
            title={currentUser?.name || 'طالب رعد'}
          >
            {currentUser?.name || 'طالب رعد'}
          </div>
          {studentAccountLine && (
            <div
              dir="ltr"
              className={`text-[10px] truncate ${
                isDarkMode ? 'text-slate-400' : 'text-[#64748B]'
              }`}
              title={studentAccountLine}
            >
              {studentAccountLine}
            </div>
          )}
          <div
            className={`text-[10px] font-mono tabular-nums ${
              isDarkMode ? 'text-slate-400' : 'text-[#64748B]'
            }`}
          >
            المعرف: {nationalId}
          </div>
        </div>

        {/* خط فاصل رفيع */}
        <div
          className={`border-t my-2 ${
            isDarkMode ? 'border-slate-800' : 'border-[#E2E8F0]'
          }`}
        />

        <div
          className={`text-xs font-bold tabular-nums ${
            isDarkMode ? 'text-slate-200' : 'text-[#1E293B]'
          }`}
        >
          مجموع الأسئلة: {safeQuestions.length}
        </div>

        {/* شارتان صغيرتان جنباً إلى جنب */}
        <div className="grid grid-cols-2 gap-1.5 mt-2">
          <div
            data-preserve-colors="true"
            className="bg-[#16A34A] text-white rounded py-1 px-1 text-[11px] font-bold tabular-nums whitespace-nowrap"
          >
            تم الإجابة {answeredCount}
          </div>
          <div
            data-preserve-colors="true"
            className="bg-[#64748B] text-white rounded py-1 px-1 text-[11px] font-bold tabular-nums whitespace-nowrap"
          >
            مميز {markedCount}
          </div>
        </div>
      </div>

      {/* 3. بطاقة شبكة أرقام الأسئلة */}
      <div
        className={`rounded-lg border p-2 ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700'
            : 'bg-white border-[#CBD5E1]'
        }`}
      >
        <NimrQuestionNumberGrid
          totalQuestions={safeQuestions.length}
          currentIdx={currentIdx}
          selectedAnswers={selectedAnswers}
          markedForReview={markedForReview}
          isDarkMode={isDarkMode}
          onSelectIndex={handleSelectQuestion}
        />
      </div>

      {/* 4. بطاقة أزرار التحكم السريعة (أسفل القائمة - شبكة 2 × 2) */}
      <div
        className={`rounded-lg border p-2 mt-auto ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700'
            : 'bg-white border-[#CBD5E1]'
        }`}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {/* زر 1 (أولاً - يمين علوي): تعليمات الاختبار */}
          <button
            type="button"
            data-preserve-colors="true"
            onClick={() => {
              setIsMobileSidebarOpen(false);
              setShowExamInstructionsModal(true);
            }}
            className="bg-[#2B6CB0] hover:bg-[#235891] text-white rounded py-2 px-1 text-[11px] font-bold cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            تعليمات الاختبار
          </button>

          {/* زر 2 (ثانياً - يسار علوي): تعليمات القسم */}
          <button
            type="button"
            data-preserve-colors="true"
            onClick={() => {
              setIsMobileSidebarOpen(false);
              setShowSectionModal(true);
            }}
            className="bg-[#2B6CB0] hover:bg-[#235891] text-white rounded py-2 px-1 text-[11px] font-bold cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            تعليمات القسم
          </button>

          {/* زر 3 (ثالثاً - يمين سفلي): القوانين */}
          <button
            type="button"
            data-preserve-colors="true"
            onClick={() => {
              setIsMobileSidebarOpen(false);
              setShowEquationsModal(true);
            }}
            className="bg-[#2B6CB0] hover:bg-[#235891] text-white rounded py-2 px-1 text-[11px] font-bold cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            القوانين
          </button>

          {/* زر 4 (رابعاً - يسار سفلي): إنهاء الاختبار باللون الأحمر */}
          <button
            type="button"
            data-preserve-colors="true"
            onClick={handleFinishButtonClick}
            className="bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded py-2 px-1 text-[11px] font-bold cursor-pointer transition active:scale-95 whitespace-nowrap"
            title="إنهاء الاختبار"
          >
            إنهاء الاختبار
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div
      dir="rtl"
      data-exam-root="true"
      data-exam-dark={isDarkMode ? 'true' : 'false'}
      className={`h-screen w-screen flex flex-col select-none overflow-hidden transition-colors ${
        isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-white text-slate-800'
      }`}
    >
      {/* ================= الشريط العلوي (48px) ================= */}
      <header
        data-preserve-colors="true"
        className="h-12 bg-[#00796B] text-white px-2.5 sm:px-4 flex items-center justify-between text-xs sm:text-sm font-bold shrink-0 gap-1.5 sm:gap-2"
      >
        {/* أقصى اليمين */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <button
            type="button"
            onClick={handleRequestExit}
            title="الخروج والعودة للكورس"
            aria-label="الخروج والعودة للكورس"
            className="w-7 h-7 rounded bg-[#005B4F] hover:bg-[#004D40] border border-white/25 flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <span className="tabular-nums truncate text-[11px] sm:text-sm">
            <span className="hidden sm:inline">مجموع الأسئلة في الاختبار : </span>
            <span className="sm:hidden">الأسئلة: </span>
            {safeQuestions.length}
          </span>
        </div>

        {/* المنتصف */}
        <div className="truncate max-w-[130px] sm:max-w-md text-center px-1 text-[11px] sm:text-sm">
          <span className="hidden sm:inline">عنوان الاختبار : </span>
          {examTitle || 'اختبار القدرات'}
        </div>

        {/* أقصى اليسار */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowDeferredModal(true)}
            title="عرض الأسئلة المرحلة / المؤجلة للمراجعة"
            className="hidden sm:inline tabular-nums hover:underline cursor-pointer"
          >
            الأسئلة المرحلة : {markedCount}
          </button>
          <button
            type="button"
            onClick={() => setShowDeferredModal(true)}
            title="عرض الأسئلة المرحلة / المؤجلة للمراجعة"
            className="sm:hidden tabular-nums text-[11px] hover:underline cursor-pointer"
          >
            المرحلة : {markedCount}
          </button>

          {/* زر فتح القائمة على الجوال */}
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen((v) => !v)}
            title="عرض قائمة الأسئلة والوقت"
            aria-label="عرض قائمة الأسئلة والوقت"
            className="md:hidden w-8 h-8 rounded bg-[#005B4F] hover:bg-[#004D40] border border-white/30 flex items-center justify-center transition active:scale-95 cursor-pointer"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {/* زر تبديل مكان القائمة الجانبية (يمين / يسار) — 32px × 32px */}
          <button
            type="button"
            onClick={toggleSidebarSide}
            title="تبديل مكان القائمة الجانبية (يمين / يسار)"
            aria-label="تبديل مكان القائمة الجانبية (يمين / يسار)"
            className="hidden md:flex w-8 h-8 rounded bg-[#005B4F] hover:bg-[#004D40] border border-white/30 items-center justify-center transition-transform active:scale-95 cursor-pointer text-base leading-none"
          >
            ⇄
          </button>
        </div>
      </header>

      {/* ================= المحتوى الرئيسي ================= */}
      <div
        className={`flex-1 flex flex-col overflow-hidden relative ${
          sidebarSide === 'left' ? 'md:flex-row' : 'md:flex-row-reverse'
        }`}
      >
        {/* منطقة عرض السؤال والخيارات */}
        <main
          className={`flex-1 flex flex-col justify-between p-3 sm:p-6 overflow-y-auto ${
            isDarkMode ? 'bg-[#111827]' : 'bg-white'
          }`}
        >
          <div>
            {/* شريط أدوات السؤال العلوي */}
            <div
              className={`flex items-center justify-between gap-2 flex-wrap pb-2.5 mb-3.5 border-b ${
                isDarkMode ? 'border-slate-800' : 'border-[#E2E8F0]'
              }`}
            >
              {/* على اليمين: كبسولة السؤال + مستوى الصعوبة */}
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  data-preserve-colors="true"
                  className="inline-flex items-center rounded-full bg-[#00796B] text-white font-bold px-3.5 py-1 text-xs sm:text-sm tabular-nums"
                >
                  السؤال {currentIdx + 1}
                  {currentQ?.section ? ` · ${currentQ.section}` : ''}
                </span>
                {currentQ?.sourceTitle && (
                  <span
                    className={`text-[11px] font-semibold truncate max-w-[200px] sm:max-w-[280px] ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}
                    title={currentQ.sourceTitle}
                  >
                    {currentQ.sourceTitle}
                  </span>
                )}

                <span
                  data-preserve-colors={!isDarkMode ? 'true' : undefined}
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold border ${
                    isDarkMode
                      ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#E6F4EA] border-[#81C995] text-[#00796B]'
                  }`}
                >
                  {difficultyLabel}
                </span>

                {currentQCustomFolders.map((cf) => (
                  <span
                    key={cf.id}
                    className={`text-[11px] px-2.5 py-0.5 rounded-full border font-bold ${
                      isDarkMode
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        : 'bg-amber-50 text-amber-800 border-amber-300'
                    }`}
                  >
                    📁 {cf.title}
                  </span>
                ))}
              </div>

              {/* على اليسار: أزرار الخط + القلم + إضافة لمجلد */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => stepFontSizes(-1)}
                  disabled={questionFontSize <= MIN_NIMR_FONT_SIZE && optionsFontSize <= MIN_NIMR_FONT_SIZE}
                  title="تصغير الخط"
                  className="h-7 min-w-[30px] px-2 rounded bg-[#2A8C82] hover:bg-[#217068] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center transition active:scale-95 cursor-pointer"
                >
                  -A
                </button>
                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={resetDefaultFontSizes}
                  title="الحجم الافتراضي للخط"
                  className="h-7 min-w-[30px] px-2 rounded bg-[#2A8C82] hover:bg-[#217068] text-white text-xs font-bold flex items-center justify-center transition active:scale-95 cursor-pointer"
                >
                  A
                </button>
                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => stepFontSizes(1)}
                  disabled={questionFontSize >= MAX_NIMR_FONT_SIZE && optionsFontSize >= MAX_NIMR_FONT_SIZE}
                  title="تكبير الخط"
                  className="h-7 min-w-[30px] px-2 rounded bg-[#2A8C82] hover:bg-[#217068] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center transition active:scale-95 cursor-pointer"
                >
                  +A
                </button>

                <ExamPenMenuButton
                  activeMode={penMode}
                  onSelectMode={setPenMode}
                  variant="nimr"
                  isDarkMode={isDarkMode}
                  compact
                />

                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => setShowFolderModalForQ(currentQ)}
                  title="إضافة السؤال إلى مجلد أو إزالته"
                  aria-label="إضافة السؤال إلى مجلد"
                  className="h-7 px-2 rounded bg-[#2A8C82] hover:bg-[#217068] text-white text-xs font-bold flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>

                {onCycleExamSystem && (
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={onCycleExamSystem}
                    title="تبديل نظام الاختبار"
                    aria-label="تبديل نظام الاختبار"
                    className="group h-7 w-7 rounded bg-[#1E6E66] hover:bg-[#175750] text-white flex items-center justify-center transition active:scale-95 cursor-pointer border border-white/15"
                  >
                    <RefreshCw className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-180" />
                  </button>
                )}

                {onToggleDarkMode && (
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={onToggleDarkMode}
                    title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                    aria-label={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                    className="h-7 w-7 rounded bg-[#1E6E66] hover:bg-[#175750] text-white flex items-center justify-center transition active:scale-95 cursor-pointer border border-white/15"
                  >
                    {isDarkMode ? (
                      <Sun className="w-3.5 h-3.5 text-amber-300" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-white" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* مسرح السؤال التفاعلي مع دعم القلم والسبورة */}
            <div className="relative min-h-[200px] flex flex-col">
              <ExamPenOverlay
                mode={penMode}
                questionKey={currentQ?.id || currentIdx}
                isDarkMode={isDarkMode}
                onClose={() => setPenMode(null)}
              >
                {/* نص السؤال */}
                {currentQ.questionText && (
                  <h3
                    className={`text-right font-bold mb-4 ${
                      isDarkMode ? 'text-slate-100' : 'text-slate-800'
                    }`}
                    style={{
                      fontSize: `${penMode === 'overlay' ? questionFontSize + 2 : questionFontSize}px`,
                      lineHeight: 1.65,
                    }}
                  >
                    {currentQ.questionText}
                  </h3>
                )}

                {/* صورة السؤال الكمية */}
                {(() => {
                  const currentImageUrl = extractQuestionImageUrl(currentQ);
                  if (currentImageUrl) {
                    return (
                      <div
                        className={`text-center my-2.5 border rounded-lg relative transition-all ${
                          penMode === 'overlay' ? 'p-3 sm:p-5 w-full' : 'p-2'
                        } ${
                          isDarkMode
                            ? 'bg-slate-900/80 border-slate-700'
                            : 'bg-white border-[#CBD5E1]'
                        }`}
                      >
                        <ExamQuestionImage
                          key={`${currentQ.id || currentIdx}::${currentImageUrl}`}
                          id="questionImage"
                          src={currentImageUrl}
                          alt="صورة السؤال"
                          className={`mx-auto rounded object-contain cursor-pointer transition-all ${
                            penMode === 'overlay'
                              ? 'w-full max-h-[440px] sm:max-h-[560px]'
                              : 'max-w-full max-h-[220px] sm:max-h-[250px]'
                          }`}
                          onClick={() => {
                            setZoomedImageUrl(currentImageUrl);
                            setImageZoomScale(1);
                          }}
                        />
                        <button
                          type="button"
                          data-preserve-colors="true"
                          onClick={() => {
                            setZoomedImageUrl(currentImageUrl);
                            setImageZoomScale(1);
                          }}
                          className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/85 hover:bg-slate-900 text-amber-300 text-[11px] font-bold flex items-center gap-1 shadow transition cursor-pointer"
                          title="تكبير صورة السؤال"
                        >
                          <ZoomIn className="w-3 h-3 text-amber-400" />
                          <span>تكبير</span>
                        </button>
                      </div>
                    );
                  }
                  if (/الصورة\s*المرفقة|انظر\s*الصورة|الشكل\s*المقابل/i.test(currentQ.questionText || '')) {
                    return (
                      <div
                        className={`my-2.5 rounded-lg border px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                          isDarkMode
                            ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                        <span>الصورة المرفقة لهذا السؤال غير محفوظة في بياناته الحالية — يرجى إبلاغ مشرف المنصة لإعادة إرفاقها.</span>
                      </div>
                    );
                  }
                  return null;
                })()}

                {/* بطاقات الخيارات الأربعة (ارتفاع 52px، مسافة 12px) */}
                <div className="space-y-3 my-4">
                  {safeOptions.map((option, optIdx) => {
                    const isSelected = selectedAnswers[currentIdx] === optIdx;
                    const letter = optIdx === 0 ? 'أ' : optIdx === 1 ? 'ب' : optIdx === 2 ? 'ج' : 'د';

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(currentIdx, optIdx)}
                        className={`raad-option-interactive w-full rounded-lg border min-h-[52px] px-4 py-3 text-right flex items-center gap-3 cursor-pointer ${
                          isSelected
                            ? isDarkMode
                              ? 'bg-teal-950/45 border-[#00A59A] ring-1 ring-[#00A59A] text-teal-100'
                              : 'bg-[#F0FDFA] border-[#00796B] ring-1 ring-[#00796B] text-[#005B4F]'
                            : isDarkMode
                            ? 'bg-slate-900 border-slate-700 hover:border-teal-400/60 hover:bg-slate-800/80 text-slate-100'
                            : 'bg-white border-[#CBD5E1] hover:border-[#00796B]/60 hover:bg-[#F8FAFC] text-slate-800'
                        }`}
                        style={{ fontSize: `${optionsFontSize}px` }}
                      >
                        {/* دائرة الاختيار (Radio Circle) على أقصى اليمين */}
                        <span
                          data-preserve-colors={isSelected ? 'true' : undefined}
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'border-[#00796B] bg-[#00796B]'
                              : isDarkMode
                              ? 'border-slate-500 bg-slate-800'
                              : 'border-[#94A3B8] bg-white'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>

                        <span
                          className={`font-black shrink-0 ${
                            isSelected
                              ? isDarkMode
                                ? 'text-teal-300'
                                : 'text-[#00796B]'
                              : isDarkMode
                              ? 'text-slate-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {letter})
                        </span>

                        <span className="font-bold leading-snug text-right flex-1">
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </ExamPenOverlay>
            </div>
          </div>

          {/* الشريط السفلي لمنطقة السؤال */}
          <div
            className={`flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 border-t pt-3.5 mt-4 ${
              isDarkMode ? 'border-slate-800' : 'border-[#E2E8F0]'
            }`}
          >
            {/* على اليمين: السؤال السابق + حفظ و التالي */}
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-bold border disabled:opacity-45 disabled:cursor-not-allowed transition active:scale-95 cursor-pointer text-center ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    : 'bg-[#F1F5F9] hover:bg-slate-200 text-[#64748B] border-[#CBD5E1]'
                }`}
              >
                السؤال السابق
              </button>

              <button
                type="button"
                data-preserve-colors={selectedAnswers[currentIdx] !== undefined ? 'true' : undefined}
                onClick={() => {
                  if (currentIdx < safeQuestions.length - 1) {
                    setCurrentIdx(currentIdx + 1);
                  } else {
                    setShowFinalReview(true);
                  }
                }}
                className={`px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-bold transition active:scale-95 cursor-pointer text-center ${
                  selectedAnswers[currentIdx] !== undefined
                    ? 'bg-[#00796B] hover:bg-[#00695C] text-white shadow-xs'
                    : isDarkMode
                    ? 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                    : 'bg-[#CBD5E1] hover:bg-[#94A3B8] text-slate-700'
                }`}
              >
                {currentIdx < safeQuestions.length - 1 ? 'حفظ و التالي' : 'حفظ و إنهاء للمراجعة'}
              </button>
            </div>

            {/* على اليسار: زر أبيض بإطار #CBD5E1 وحواف دائرية — أضف السؤال للمراجعة وبجانبه Checkbox */}
            <label
              className={`rounded-full border px-4 py-2 flex items-center justify-center sm:justify-start gap-2 cursor-pointer text-xs sm:text-sm font-bold transition w-full sm:w-auto ${
                markedForReview[currentIdx]
                  ? isDarkMode
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                    : 'bg-amber-50 border-[#EAB308] text-amber-900'
                  : isDarkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-teal-500/60'
                  : 'bg-white border-[#CBD5E1] text-slate-700 hover:border-[#00796B]/60'
              }`}
            >
              <span>أضف السؤال للمراجعة</span>
              <input
                type="checkbox"
                checked={!!markedForReview[currentIdx]}
                onChange={(e) =>
                  setMarkedForReview((prev) => ({
                    ...prev,
                    [currentIdx]: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#00796B] rounded cursor-pointer"
              />
            </label>
          </div>
        </main>

        {/* القائمة الجانبية لسطح المكتب والتابلت (تختفي تلقائياً لتكبير الصفحة عند تفعيل الكتابة على الصفحة) */}
        {penMode !== 'overlay' && (
          <aside
            className={`hidden md:flex w-60 p-2.5 flex-col gap-2.5 shrink-0 overflow-y-auto border-x ${
              isDarkMode
                ? 'bg-[#0f172a] border-slate-800'
                : 'bg-[#E8EEF2] border-[#CBD5E1]'
            }`}
          >
            {sidebarContent}
          </aside>
        )}

        {/* درج القائمة الجانبية على الجوال عند فتحه */}
        {isMobileSidebarOpen && (
          <div
            onClick={() => setIsMobileSidebarOpen(false)}
            className="md:hidden fixed inset-0 top-12 bottom-9 z-40 bg-slate-950/70 flex justify-end"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className={`w-64 max-w-[85vw] h-full p-2.5 flex flex-col gap-2.5 overflow-y-auto border-x shadow-2xl ${
                isDarkMode
                  ? 'bg-[#0f172a] border-slate-800'
                  : 'bg-[#E8EEF2] border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-center justify-between pb-1">
                <span className="text-xs font-black">لوحة الأسئلة والوقت</span>
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(false)}
                  className="p-1 rounded hover:bg-slate-500/20 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {sidebarContent}
            </aside>
          </div>
        )}
      </div>

      {/* ================= الشريط السفلي (36px) ================= */}
      <footer
        data-preserve-colors="true"
        className="h-9 bg-[#00796B] text-white px-4 flex items-center justify-start text-xs font-bold shrink-0"
      >
        محاكي اختبار النمر ( رعد للقدرات )
      </footer>

      {/* ================= نافذة الأسئلة المؤجلة ================= */}
      {showDeferredModal && (
        <div
          onClick={() => setShowDeferredModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-xl border shadow-2xl overflow-hidden text-right ${
              isDarkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-[#CBD5E1] text-slate-800'
            }`}
            dir="rtl"
          >
            <div
              data-preserve-colors="true"
              className="bg-[#2B6CB0] text-white px-4 py-3 flex items-center justify-between font-bold text-sm"
            >
              <span className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#EAB308]" />
                <span>الأسئلة المؤجلة للمراجعة ({markedCount})</span>
              </span>
              <button
                type="button"
                onClick={() => setShowDeferredModal(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2">
              {markedIndices.length === 0 ? (
                <div
                  className={`p-5 text-center rounded-lg border text-xs sm:text-sm ${
                    isDarkMode
                      ? 'bg-slate-800/60 border-slate-700 text-slate-300'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-slate-600'
                  }`}
                >
                  {noMarkedToast}. يمكنك تعليم أي سؤال عبر مربع «أضف السؤال للمراجعة» أسفل السؤال.
                </div>
              ) : (
                markedIndices.map((qIdx) => {
                  const q = safeQuestions[qIdx];
                  const isAns = selectedAnswers[qIdx] !== undefined;
                  return (
                    <button
                      key={qIdx}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(qIdx);
                        setShowDeferredModal(false);
                      }}
                      className={`w-full p-3 rounded-lg border flex items-center justify-between gap-3 text-right transition cursor-pointer ${
                        isDarkMode
                          ? 'bg-slate-800/70 border-slate-700 hover:border-teal-400'
                          : 'bg-white border-[#CBD5E1] hover:bg-[#F0FDFA] hover:border-[#00796B]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          data-preserve-colors="true"
                          className="w-7 h-7 rounded bg-[#EAB308] text-[#1E293B] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                        >
                          {qIdx + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-bold truncate">
                          {q?.questionText || `السؤال رقم ${qIdx + 1}`}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          isAns ? 'text-[#16A34A]' : 'text-[#F97316]'
                        }`}
                      >
                        {isAns ? 'مجاب' : 'غير مجاب'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= نافذة تأكيد إنهاء الاختبار في منتصف الشاشة ================= */}
      {finishConfirmationModal}
    </div>
  );
};
