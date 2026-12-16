import React, { useState, useMemo, useCallback } from 'react';
import {
  Clock,
  ArrowRight,
  ArrowLeft,
  ZoomIn,
  Check,
  FolderPlus,
  PenTool,
  PanelLeftClose,
  BookmarkPlus,
  CheckCircle2,
  AlertCircle,
  ListChecks,
  Flag,
  RefreshCw,
  Sun,
  Moon,
  LayoutGrid,
  Calculator,
  FileText,
  ChevronDown,
  X,
  Compass,
  AlertTriangle,
} from 'lucide-react';
import { DefaultExamSystemProps } from './examSystemTypes';
import { Whiteboard } from '../Whiteboard';
import { ExamQuestionImage, extractQuestionImageUrl } from '../../utils/examImagePack';
import { ExamPenMenuButton, ExamPenOverlay, ExamPenMode } from '../ExamPenOverlay';

const DEFAULT_FONT_SIZE_KEY = 'default_exam_font_size_v1';

function loadInitialDefaultFontSize(): number {
  if (typeof window === 'undefined') return 19;
  try {
    const val = Number(window.localStorage.getItem(DEFAULT_FONT_SIZE_KEY));
    if (Number.isFinite(val) && val >= 15 && val <= 26) return val;
  } catch {}
  return 19;
}

const StudioQuestionMatrix = React.memo<{
  totalQuestions: number;
  currentIdx: number;
  selectedAnswers: Record<number, number>;
  markedForReview: Record<number, boolean>;
  isDarkMode: boolean;
  onSelectIndex: (idx: number) => void;
}>(({ totalQuestions, currentIdx, selectedAnswers, markedForReview, isDarkMode, onSelectIndex }) => (
  <div className="grid grid-cols-5 gap-1.5">
    {Array.from({ length: totalQuestions }, (_, i) => {
      const isCurrent = i === currentIdx;
      const isAnswered = selectedAnswers[i] !== undefined;
      const isMarked = !!markedForReview[i];

      return (
        <button
          key={i}
          type="button"
          onClick={() => onSelectIndex(i)}
          aria-current={isCurrent ? 'step' : undefined}
          className={`relative h-9 rounded-xl text-xs font-black tabular-nums transition-all duration-150 flex items-center justify-center cursor-pointer border ${
            isCurrent
              ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/30 ring-2 ring-indigo-400/50 scale-[1.03]'
              : isAnswered
              ? isDarkMode
                ? 'bg-emerald-500/14 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/24'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              : isDarkMode
              ? 'bg-[#172032] text-slate-300 border-slate-700/70 hover:bg-[#1e293e] hover:text-white'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
          }`}
          title={`السؤال ${i + 1}`}
        >
          <span>{i + 1}</span>
          {isMarked && (
            <span
              className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ${
                isDarkMode ? 'ring-[#0f1623]' : 'ring-white'
              }`}
              title="مميز للمراجعة"
            />
          )}
        </button>
      );
    })}
  </div>
));

export const DefaultExamSystem: React.FC<DefaultExamSystemProps> = ({
  safeQuestions,
  currentIdx,
  setCurrentIdx,
  selectedAnswers,
  handleSelectOption,
  markedForReview,
  setMarkedForReview,
  isTimed,
  timeLeft,
  formatTime,
  examTitle,
  courseTitle,
  handleRequestExit,
  finishTest,
  setShowFolderModalForQ,
  currentQCustomFolders,
  setZoomedImageUrl,
  setImageZoomScale,
  setShowSectionModal,
  setShowEquationsModal,
  isDarkMode = true,
  onToggleDarkMode,
  onCycleExamSystem,
  isWhiteboardOpen,
  setIsWhiteboardOpen,
  mobileViewMode,
  setMobileViewMode,
  setShowMobileQuestionsList,
  showMobileQuestionsList,
  progressPercent,
}) => {
  const currentQ = safeQuestions[currentIdx] || safeQuestions[0];
  const safeOptions =
    Array.isArray(currentQ?.options) && currentQ.options.length > 0
      ? currentQ.options
      : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  const answeredCount = useMemo(() => Object.keys(selectedAnswers).length, [selectedAnswers]);
  const remainingCount = Math.max(0, safeQuestions.length - answeredCount);
  const markedCount = useMemo(
    () => Object.values(markedForReview).filter(Boolean).length,
    [markedForReview]
  );

  const [showFinalReview, setShowFinalReview] = useState(false);
  const [showConfirmFinishModal, setShowConfirmFinishModal] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [reviewToast, setReviewToast] = useState<string | null>(null);
  const [penMode, setPenMode] = useState<ExamPenMode>(null);
  const [questionFontSize, setQuestionFontSize] = useState<number>(loadInitialDefaultFontSize);

  const stepFontSize = useCallback((delta: number) => {
    setQuestionFontSize((prev) => {
      const next = Math.max(15, Math.min(26, prev + delta));
      try {
        window.localStorage.setItem(DEFAULT_FONT_SIZE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const completionPct = Math.round((answeredCount / Math.max(1, safeQuestions.length)) * 100);

  const handleJumpFirstUnanswered = () => {
    const idx = safeQuestions.findIndex((_, i) => selectedAnswers[i] === undefined);
    if (idx !== -1) {
      setCurrentIdx(idx);
      setShowFinalReview(false);
      setShowMobileQuestionsList(false);
    } else {
      setReviewToast('جميع الأسئلة مجابة بالكامل ✓');
      window.setTimeout(() => setReviewToast(null), 3000);
    }
  };

  const handleJumpFirstMarked = () => {
    const idx = safeQuestions.findIndex((_, i) => markedForReview[i]);
    if (idx !== -1) {
      setCurrentIdx(idx);
      setShowFinalReview(false);
      setShowMobileQuestionsList(false);
    } else {
      setReviewToast('لا توجد أسئلة مميزة للمراجعة حالياً');
      window.setTimeout(() => setReviewToast(null), 3000);
    }
  };

  // ================= صفحة المراجعة النهائية (التصميم التنفيذي الجديد) =================
  if (showFinalReview) {
    return (
      <div
        dir="rtl"
        data-exam-root="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`min-h-screen flex flex-col ${
          isDarkMode ? 'bg-[#0b101b] text-slate-100' : 'bg-[#f4f6fa] text-slate-900'
        }`}
      >
        {/* Top Command Header */}
        <header
          className={`sticky top-0 z-30 border-b backdrop-blur-md px-3.5 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3 ${
            isDarkMode
              ? 'bg-[#0f1624]/92 border-slate-800/80'
              : 'bg-white/92 border-slate-200/90'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowFinalReview(false)}
              className={`h-10 px-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-[#172032] border-slate-700/80 text-slate-100 hover:bg-[#1e2940]'
                  : 'bg-slate-100 border-slate-200 text-slate-900 hover:bg-slate-200'
              }`}
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للحل</span>
            </button>

            <div className="min-w-0">
              <h2 className={`text-sm sm:text-base font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                {examTitle}
              </h2>
              <p className={`text-[11px] font-semibold truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                المراجعة النهائية قبل التسليم
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isTimed ? (
              <div
                className={`h-9 px-3 rounded-xl border font-mono font-black text-xs sm:text-sm tabular-nums flex items-center gap-1.5 ${
                  timeLeft < 60
                    ? isDarkMode
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                      : 'bg-rose-50 border-rose-300 text-rose-700'
                    : isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-indigo-300'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span dir="ltr">{formatTime(timeLeft)}</span>
              </div>
            ) : (
              <span
                className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center ${
                  isDarkMode
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                تدريب حر
              </span>
            )}

            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                aria-label={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-amber-300 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
          </div>
        </header>

        <div className="max-w-6xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-6 space-y-5 flex-1">
          {/* Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div
              className={`rounded-2xl border p-4 sm:p-5 flex items-center justify-between ${
                isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
              }`}
            >
              <div>
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  إجمالي الأسئلة
                </span>
                <div className={`text-2xl sm:text-3xl font-black tabular-nums mt-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  {safeQuestions.length}
                </div>
              </div>
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-indigo-500/12 border-indigo-500/30 text-indigo-300'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                }`}
              >
                <ListChecks className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 sm:p-5 flex items-center justify-between ${
                isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
              }`}
            >
              <div>
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  تمت الإجابة
                </span>
                <div className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-emerald-500">
                  {answeredCount}
                </div>
              </div>
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 sm:p-5 flex items-center justify-between ${
                isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
              }`}
            >
              <div>
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  غير مكتمل
                </span>
                <div className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-rose-500">
                  {remainingCount}
                </div>
              </div>
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 sm:p-5 flex items-center justify-between ${
                isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
              }`}
            >
              <div>
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  مميز للمراجعة
                </span>
                <div className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-amber-500">
                  {markedCount}
                </div>
              </div>
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                    : 'bg-amber-50 border-amber-200 text-amber-700'
                }`}
              >
                <Flag className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Collapsible Instructions */}
          <div
            className={`rounded-2xl border overflow-hidden ${
              isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
            }`}
          >
            <button
              type="button"
              onClick={() => setIsInstructionsOpen((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-right cursor-pointer"
            >
              <span className="text-xs sm:text-sm font-black flex items-center gap-2">
                <Compass className="w-4 h-4 text-indigo-500" />
                <span>إرشادات المراجعة السريعة قبل التسليم</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isInstructionsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {isInstructionsOpen && (
              <div
                className={`px-5 pb-4 pt-1 border-t text-xs sm:text-sm leading-relaxed space-y-1.5 ${
                  isDarkMode ? 'border-slate-800/80 text-slate-300' : 'border-slate-100 text-slate-700'
                }`}
              >
                <p>اضغط على أي سؤال في القائمة أدناه للعودة إليه مباشرة وتعديل إجابتك، أو استخدم أزرار التصفية السريعة في الأسفل.</p>
              </div>
            )}
          </div>

          {/* Questions Map */}
          <div
            className={`rounded-2xl border overflow-hidden ${
              isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
            }`}
          >
            <div
              onClick={() => setIsSectionOpen((v) => !v)}
              className={`px-5 py-4 border-b flex items-center justify-between cursor-pointer select-none ${
                isDarkMode ? 'border-slate-800/80' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black">خريطة حالة الأسئلة</h3>
                <span
                  className={`text-xs font-bold tabular-nums ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  ({completionPct}% مكتمل)
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${isSectionOpen ? 'rotate-180' : ''}`}
              />
            </div>

            {isSectionOpen && (
              <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {safeQuestions.map((_, idx) => {
                  const isAnswered = selectedAnswers[idx] !== undefined;
                  const isFlagged = !!markedForReview[idx];

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowFinalReview(false);
                      }}
                      className={`raad-card-interactive p-3 rounded-2xl border flex items-center justify-between text-right cursor-pointer ${
                        isAnswered
                          ? isDarkMode
                            ? 'bg-emerald-500/8 border-emerald-500/30 hover:border-emerald-400'
                            : 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400'
                          : isDarkMode
                          ? 'bg-rose-500/8 border-rose-500/30 hover:border-rose-400'
                          : 'bg-rose-50/70 border-rose-200 hover:border-rose-400'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black tabular-nums shrink-0 ${
                            isAnswered
                              ? isDarkMode
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-emerald-600 text-white'
                              : isDarkMode
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div>
                          <div className="text-xs sm:text-sm font-black">السؤال {idx + 1}</div>
                          <div
                            className={`text-[11px] font-bold ${
                              isAnswered ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {isAnswered ? 'مُجاب' : 'غير مكتمل'}
                          </div>
                        </div>
                      </div>
                      {isFlagged && (
                        <Flag className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Bar */}
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 ${
              isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90 shadow-sm'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCurrentIdx(0);
                  setShowFinalReview(false);
                }}
                className={`px-4 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-700 text-slate-200 hover:bg-[#1e2940]'
                    : 'bg-slate-100 border-slate-200 text-slate-900 hover:bg-slate-200'
                }`}
              >
                مراجعة الكل
              </button>
              <button
                type="button"
                onClick={handleJumpFirstUnanswered}
                className={`px-4 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-rose-500/12 border-rose-500/35 text-rose-300 hover:bg-rose-500/20'
                    : 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                }`}
              >
                الغير مكتمل ({remainingCount})
              </button>
              <button
                type="button"
                onClick={handleJumpFirstMarked}
                className={`px-4 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-amber-500/12 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                }`}
              >
                المميز للمراجعة ({markedCount})
              </button>
            </div>

            <button
              type="button"
              data-preserve-colors="true"
              onClick={() => setShowConfirmFinishModal(true)}
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm transition shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>اعتماد وتسليم الاختبار</span>
            </button>
          </div>
        </div>

        {reviewToast && (
          <div
            data-preserve-colors="true"
            className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 bg-indigo-600 text-white px-5 py-2.5 rounded-xl shadow-2xl text-xs sm:text-sm font-black"
          >
            {reviewToast}
          </div>
        )}

        {showConfirmFinishModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              className={`rounded-3xl border max-w-md w-full overflow-hidden shadow-2xl text-right ${
                isDarkMode
                  ? 'bg-[#111927] border-slate-800 text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
              dir="rtl"
            >
              <div className="px-6 py-4 border-b border-slate-200/10 flex items-center justify-between">
                <h3 className="font-black text-base">تأكيد تسليم الاختبار</h3>
                <button
                  type="button"
                  onClick={() => setShowConfirmFinishModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                {remainingCount > 0 ? (
                  <div
                    className={`p-4 rounded-2xl border text-xs sm:text-sm leading-relaxed ${
                      isDarkMode
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    لديك <strong>{remainingCount}</strong> أسئلة لم تتم الإجابة عليها بعد. هل تريد تسليم الاختبار الآن؟
                  </div>
                ) : (
                  <p className={`text-sm font-semibold leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                    أكملت الإجابة على جميع الأسئلة ({safeQuestions.length} سؤالاً). هل أنت مستعد لعرض النتيجة النهائية؟
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmFinishModal(false)}
                    className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer ${
                      isDarkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    متابعة المراجعة
                  </button>
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={() => {
                      setShowConfirmFinishModal(false);
                      finishTest();
                    }}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    نعم، تسليم الاختبار
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= الواجهة الرئيسية الفاخرة الجديدة (النظام الافتراضي للمنصة) =================
  return (
    <div
      dir="rtl"
      data-exam-root="true"
      data-exam-dark={isDarkMode ? 'true' : 'false'}
      className={`min-h-screen lg:h-screen flex flex-col overflow-x-hidden lg:overflow-hidden ${
        isDarkMode ? 'bg-[#0b101b] text-slate-100' : 'bg-[#f4f6fa] text-slate-900'
      }`}
    >
      {/* 1. Ultra-Sleek Sticky Command Ribbon */}
      <header
        className={`relative shrink-0 border-b backdrop-blur-md z-30 ${
          isDarkMode
            ? 'bg-[#0f1624]/95 border-slate-800/90'
            : 'bg-white/95 border-slate-200/90'
        }`}
      >
        <div className="max-w-[1860px] mx-auto px-3 sm:px-5 lg:px-7 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Right Cluster: Exit + Exam Title + Live Counter */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleRequestExit}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-[#172032] border-slate-700/80 text-slate-200 hover:bg-[#1e2940]'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
              title="الخروج من الاختبار"
              aria-label="الخروج من الاختبار"
            >
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1
                  className={`text-xs sm:text-base font-black truncate ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {examTitle}
                </h1>
                {courseTitle && (
                  <span
                    className={`hidden xl:inline text-[11px] font-semibold truncate ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    · {courseTitle}
                  </span>
                )}
              </div>
              <div
                className={`text-[11px] font-semibold flex items-center gap-1.5 tabular-nums ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                <span>
                  سؤال {currentIdx + 1} / {safeQuestions.length}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-500 font-bold">مُجاب {answeredCount}</span>
              </div>
            </div>
          </div>

          {/* Center Capsule: Timer */}
          <div className="hidden sm:flex items-center justify-center shrink-0">
            {isTimed ? (
              <div
                className={`h-9 px-3.5 rounded-xl border font-mono font-black text-xs sm:text-sm tabular-nums flex items-center gap-2 ${
                  timeLeft < 60
                    ? isDarkMode
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                      : 'bg-rose-50 border-rose-300 text-rose-700'
                    : timeLeft < 180
                    ? isDarkMode
                      ? 'bg-amber-500/12 border-amber-500/40 text-amber-300'
                      : 'bg-amber-50 border-amber-300 text-amber-800'
                    : isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-indigo-200'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5 opacity-80" />
                <span dir="ltr">{formatTime(timeLeft)}</span>
              </div>
            ) : (
              <div
                className={`h-8 px-3 rounded-xl border text-[11px] font-bold flex items-center ${
                  isDarkMode
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                تدريب مفتوح
              </div>
            )}
          </div>

          {/* Left Cluster: Mobile Timer + Grid Drawer + Whiteboard + Dark/Light + Icon-Only Switcher + Finish */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isTimed && (
              <div
                className={`sm:hidden h-8 px-2 rounded-lg border font-mono font-black text-[11px] tabular-nums flex items-center gap-1 ${
                  timeLeft < 60
                    ? isDarkMode
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                      : 'bg-rose-50 border-rose-300 text-rose-700'
                    : isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-indigo-200'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <Clock className="w-3 h-3" />
                <span dir="ltr">{formatTime(timeLeft)}</span>
              </div>
            )}

            {/* Mobile Question Matrix Drawer Button */}
            <button
              type="button"
              onClick={() => setShowMobileQuestionsList(!showMobileQuestionsList)}
              className={`lg:hidden h-9 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                showMobileQuestionsList
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : isDarkMode
                  ? 'bg-[#172032] border-slate-700/80 text-slate-200'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
              title="خريطة الأسئلة"
              aria-label="خريطة الأسئلة"
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="hidden xs:inline">الأسئلة</span>
            </button>

            {/* Whiteboard Split Toggle */}
            <button
              type="button"
              onClick={() => {
                setIsWhiteboardOpen((prev) => {
                  const next = !prev;
                  setMobileViewMode(next ? 'whiteboard' : 'question');
                  return next;
                });
              }}
              className={`h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isWhiteboardOpen
                  ? isDarkMode
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                    : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  : isDarkMode
                  ? 'bg-[#172032] border-slate-700/80 text-slate-200 hover:bg-[#1e2940]'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
              title={isWhiteboardOpen ? 'إخفاء السبورة' : 'فتح السبورة'}
            >
              {isWhiteboardOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PenTool className="w-4 h-4 text-indigo-500" />
              )}
              <span className="hidden md:inline">
                {isWhiteboardOpen ? 'إخفاء السبورة' : 'السبورة'}
              </span>
            </button>

            {/* Small Dark / Light Mode Toggle */}
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                aria-label={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-amber-300 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            {/* Icon-Only Circular System Switcher (No "تبديل النظام" text) */}
            {onCycleExamSystem && (
              <button
                type="button"
                onClick={onCycleExamSystem}
                title="تبديل نظام الاختبار"
                aria-label="تبديل نظام الاختبار"
                className={`group w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-indigo-300 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-indigo-700 hover:bg-slate-100'
                }`}
              >
                <RefreshCw className="w-4 h-4 transition-transform duration-300 group-hover:rotate-180" />
              </button>
            )}

            {/* Primary Finish CTA */}
            <button
              type="button"
              data-preserve-colors="true"
              onClick={() => setShowFinalReview(true)}
              className="h-9 px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">إنهاء ومراجعة</span>
              <span className="sm:hidden">إنهاء</span>
            </button>
          </div>
        </div>

        {/* Continuous Hairline Progress Track along Bottom of Header */}
        <div className={`h-[2px] w-full ${isDarkMode ? 'bg-slate-800/70' : 'bg-slate-200/70'}`}>
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Mobile Collapsible Question Matrix */}
      {showMobileQuestionsList && (
        <div
          className={`lg:hidden border-b px-3.5 py-3 space-y-3 shrink-0 ${
            isDarkMode ? 'bg-[#0f1624] border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span>
              مُجاب {answeredCount} · متبقي {remainingCount} · مميز {markedCount}
            </span>
            <button
              type="button"
              onClick={() => setShowMobileQuestionsList(false)}
              className="text-indigo-500 font-black cursor-pointer"
            >
              إغلاق
            </button>
          </div>
          <StudioQuestionMatrix
            totalQuestions={safeQuestions.length}
            currentIdx={currentIdx}
            selectedAnswers={selectedAnswers}
            markedForReview={markedForReview}
            isDarkMode={isDarkMode}
            onSelectIndex={(idx) => {
              setCurrentIdx(idx);
              setShowMobileQuestionsList(false);
            }}
          />
        </div>
      )}

      {/* 2. Studio Workspace Split */}
      <div className="flex-1 min-h-0 max-w-[1860px] w-full mx-auto flex flex-col lg:flex-row gap-4 p-3 sm:p-5 lg:p-6">
        {/* Docked Side Question Navigator (Desktop lg+) */}
        <aside
          className={`hidden lg:flex w-[270px] xl:w-[290px] shrink-0 rounded-2xl border p-4 flex-col gap-4 overflow-y-auto ${
            isDarkMode
              ? 'bg-[#111927] border-slate-800/90'
              : 'bg-white border-slate-200/90 shadow-sm'
          }`}
        >
          {/* Completion Telemetry */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black">خريطة الأسئلة</span>
              <span className="text-xs font-black text-indigo-500 tabular-nums" dir="ltr">
                {completionPct}%
              </span>
            </div>

            <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>

            <div
              className={`grid grid-cols-3 gap-1.5 pt-1 text-center text-[11px] font-bold ${
                isDarkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              <div
                className={`py-1.5 rounded-xl border ${
                  isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="text-emerald-500 font-black text-sm tabular-nums">{answeredCount}</div>
                <div className="text-[10px] opacity-80">مُجاب</div>
              </div>
              <div
                className={`py-1.5 rounded-xl border ${
                  isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="text-rose-500 font-black text-sm tabular-nums">{remainingCount}</div>
                <div className="text-[10px] opacity-80">متبقي</div>
              </div>
              <div
                className={`py-1.5 rounded-xl border ${
                  isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="text-amber-500 font-black text-sm tabular-nums">{markedCount}</div>
                <div className="text-[10px] opacity-80">مميز</div>
              </div>
            </div>
          </div>

          {/* Number Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto pl-0.5">
            <StudioQuestionMatrix
              totalQuestions={safeQuestions.length}
              currentIdx={currentIdx}
              selectedAnswers={selectedAnswers}
              markedForReview={markedForReview}
              isDarkMode={isDarkMode}
              onSelectIndex={setCurrentIdx}
            />
          </div>

          {/* Quick Helpers */}
          <div
            className={`pt-3 border-t space-y-2 ${
              isDarkMode ? 'border-slate-800/80' : 'border-slate-100'
            }`}
          >
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleJumpFirstUnanswered}
                className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-800 text-slate-200 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                التالي غير مجاب
              </button>
              <button
                type="button"
                onClick={handleJumpFirstMarked}
                className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-800 text-amber-300 hover:bg-[#1e2940]'
                    : 'bg-amber-50/70 border-amber-200 text-amber-800 hover:bg-amber-100'
                }`}
              >
                المميزة ({markedCount})
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setShowEquationsModal(true)}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-800 text-slate-300 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Calculator className="w-3.5 h-3.5 text-indigo-500" />
                <span>القوانين</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSectionModal(true)}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-800 text-slate-300 hover:bg-[#1e2940]'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-emerald-500" />
                <span>التعليمات</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Focal Editorial Question Stage */}
        <main
          className={`flex-1 min-w-0 rounded-2xl border flex flex-col overflow-hidden ${
            mobileViewMode === 'whiteboard' && isWhiteboardOpen ? 'hidden lg:flex' : 'flex'
          } ${
            isDarkMode
              ? 'bg-[#111927] border-slate-800/90'
              : 'bg-white border-slate-200/90 shadow-sm'
          }`}
        >
          {/* Question Stage Toolbar */}
          <div
            className={`px-4 sm:px-6 py-3 border-b flex items-center justify-between gap-2 flex-wrap shrink-0 ${
              isDarkMode ? 'border-slate-800/80 bg-[#0f1624]/60' : 'border-slate-100 bg-slate-50/70'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-3 py-1 rounded-lg text-xs font-black tabular-nums border ${
                  isDarkMode
                    ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                }`}
              >
                السؤال {currentIdx + 1} من {safeQuestions.length}
              </span>

              {currentQCustomFolders.map((cf) => (
                <span
                  key={cf.id}
                  className={`text-[11px] px-2.5 py-1 rounded-lg border font-bold ${
                    isDarkMode
                      ? 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  📁 {cf.title}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Font Size Stepper */}
              <div
                className={`flex items-center rounded-xl border overflow-hidden ${
                  isDarkMode ? 'bg-[#172032] border-slate-700/80' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => stepFontSize(-2)}
                  disabled={questionFontSize <= 15}
                  title="تصغير الخط"
                  className="px-2.5 py-1.5 text-[11px] font-black hover:bg-slate-500/10 disabled:opacity-35 cursor-pointer"
                >
                  -A
                </button>
                <span className={`w-px h-4 ${isDarkMode ? 'bg-slate-700' : 'bg-slate-200'}`} />
                <button
                  type="button"
                  onClick={() => stepFontSize(2)}
                  disabled={questionFontSize >= 26}
                  title="تكبير الخط"
                  className="px-2.5 py-1.5 text-[11px] font-black hover:bg-slate-500/10 disabled:opacity-35 cursor-pointer"
                >
                  +A
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFolderModalForQ(currentQ)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-slate-200 hover:bg-[#1e2940]'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                }`}
                title="حفظ السؤال في مجلد"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden sm:inline">مجلداتي</span>
              </button>

              <ExamPenMenuButton
                activeMode={penMode}
                onSelectMode={setPenMode}
                variant="default"
                isDarkMode={isDarkMode}
              />

              <button
                type="button"
                onClick={() =>
                  setMarkedForReview((prev) => ({
                    ...prev,
                    [currentIdx]: !prev[currentIdx],
                  }))
                }
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  markedForReview[currentIdx]
                    ? isDarkMode
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                      : 'bg-amber-100 border-amber-400 text-amber-950'
                    : isDarkMode
                    ? 'bg-[#172032] border-slate-700/80 text-slate-300 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
                title="تمييز السؤال للمراجعة"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{markedForReview[currentIdx] ? 'مميز' : 'تمييز'}</span>
              </button>
            </div>
          </div>

          {/* Scrollable Editorial Paper Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-7 lg:p-9">
            <div className="max-w-3xl mx-auto">
              <ExamPenOverlay
                mode={penMode}
                questionKey={currentQ?.id || currentIdx}
                isDarkMode={isDarkMode}
                onClose={() => setPenMode(null)}
              >
                <div className="space-y-6">
                  {/* Question Prompt */}
                  {currentQ.questionText && (
                    <div
                      className={`p-5 sm:p-6 rounded-2xl border ${
                        isDarkMode
                          ? 'bg-[#161f30] border-slate-800/90 text-white'
                          : 'bg-[#fafbfd] border-slate-200/85 text-slate-950'
                      }`}
                    >
                      <h2
                        className="font-bold leading-[1.85]"
                        style={{
                          fontSize: `${penMode === 'overlay' ? questionFontSize + 2 : questionFontSize}px`,
                        }}
                      >
                        {currentQ.questionText}
                      </h2>
                    </div>
                  )}

                  {/* Question Image */}
                  {(() => {
                    const currentImageUrl = extractQuestionImageUrl(currentQ);
                    if (currentImageUrl) {
                      return (
                        <div
                          className={`relative rounded-2xl border overflow-hidden text-center transition-all ${
                            penMode === 'overlay' ? 'p-4 sm:p-6 w-full' : 'p-3'
                          } ${
                            isDarkMode
                              ? 'bg-[#0b101b] border-slate-800'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <ExamQuestionImage
                            key={`${currentQ.id || currentIdx}::${currentImageUrl}`}
                            src={currentImageUrl}
                            alt="صورة السؤال"
                            className={`mx-auto object-contain rounded-xl cursor-pointer transition-all ${
                              penMode === 'overlay'
                                ? 'w-full max-h-[460px] sm:max-h-[580px]'
                                : 'max-h-[380px]'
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
                            className="absolute top-3 left-3 px-2.5 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-950 text-amber-300 text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>تكبير</span>
                          </button>
                        </div>
                      );
                    }
                    if (/الصورة\s*المرفقة|انظر\s*الصورة|الشكل\s*المقابل/i.test(currentQ.questionText || '')) {
                      return (
                        <div
                          className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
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

                  {/* Answer Choices */}
                  <div className="space-y-2.5">
                    {safeOptions.map((opt, optIdx) => {
                      const isSelected = selectedAnswers[currentIdx] === optIdx;
                      const letter =
                        optIdx === 0 ? 'أ' : optIdx === 1 ? 'ب' : optIdx === 2 ? 'ج' : 'د';

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => handleSelectOption(currentIdx, optIdx)}
                          className={`raad-option-interactive w-full text-right px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl border flex items-center justify-between gap-3 transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? isDarkMode
                                ? 'bg-indigo-500/16 border-indigo-400 text-white shadow-sm ring-1 ring-indigo-400/35'
                                : 'bg-indigo-50/90 border-indigo-600 text-slate-950 shadow-sm ring-1 ring-indigo-500/20'
                              : isDarkMode
                              ? 'bg-[#161f30]/75 border-slate-800 text-slate-200 hover:bg-[#1c273c] hover:border-slate-700'
                              : 'bg-white border-slate-200/90 text-slate-900 hover:bg-slate-50 hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-black shrink-0 border transition ${
                                isSelected
                                  ? 'bg-indigo-600 border-indigo-500 text-white'
                                  : isDarkMode
                                  ? 'bg-[#1e293e] border-slate-700 text-slate-300'
                                  : 'bg-slate-100 border-slate-200 text-slate-700'
                              }`}
                            >
                              {letter}
                            </span>
                            <span
                              className="font-semibold leading-relaxed"
                              style={{ fontSize: `${Math.max(14, questionFontSize - 2)}px` }}
                            >
                              {opt}
                            </span>
                          </div>

                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-500 text-white'
                                : isDarkMode
                                ? 'border-slate-700'
                                : 'border-slate-300'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </ExamPenOverlay>
            </div>
          </div>

          {/* Minimalist Footer Dock */}
          <footer
            className={`px-4 sm:px-6 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${
              isDarkMode ? 'border-slate-800/80 bg-[#0f1624]/70' : 'border-slate-100 bg-slate-50/70'
            }`}
          >
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className={`h-10 px-4 sm:px-6 rounded-xl border text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isDarkMode
                  ? 'bg-[#172032] border-slate-700/80 text-slate-200 hover:bg-[#1e2940]'
                  : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100'
              }`}
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>

            <span
              className={`hidden sm:inline text-xs font-bold tabular-nums ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {currentIdx + 1} / {safeQuestions.length}
            </span>

            <button
              type="button"
              data-preserve-colors="true"
              onClick={() => {
                if (currentIdx < safeQuestions.length - 1) {
                  setCurrentIdx((i) => i + 1);
                } else {
                  setShowFinalReview(true);
                }
              }}
              className="h-10 px-5 sm:px-8 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition shadow-md shadow-indigo-600/20 cursor-pointer"
            >
              <span>{currentIdx < safeQuestions.length - 1 ? 'حفظ والتالي' : 'مراجعة وتسليم'}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </footer>
        </main>

        {/* Split Whiteboard Panel */}
        {isWhiteboardOpen && penMode !== 'overlay' && (
          <aside
            className={`w-full lg:w-[440px] xl:w-[500px] shrink-0 rounded-2xl border p-3.5 flex flex-col ${
              mobileViewMode === 'question' ? 'hidden lg:flex' : 'flex'
            } ${
              isDarkMode
                ? 'bg-[#111927] border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-sm'
            }`}
          >
            <div
              className={`flex items-center justify-between pb-2.5 px-1 border-b ${
                isDarkMode ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <span className="text-xs font-black text-indigo-500 flex items-center gap-1.5">
                <PenTool className="w-4 h-4" />
                <span>السبورة الجانبية</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsWhiteboardOpen(false);
                  setMobileViewMode('question');
                }}
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                title="إغلاق السبورة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-[380px] mt-2.5 rounded-xl overflow-hidden border border-slate-700/25">
              <Whiteboard isDark={isDarkMode} />
            </div>
          </aside>
        )}
      </div>

      {reviewToast && (
        <div
          data-preserve-colors="true"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 bg-indigo-600 text-white px-5 py-2.5 rounded-xl shadow-2xl text-xs sm:text-sm font-black"
        >
          {reviewToast}
        </div>
      )}
    </div>
  );
};
