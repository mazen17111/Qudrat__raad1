import React, { useState, useMemo } from 'react';
import {
  Clock,
  Zap,
  ArrowRight,
  ArrowLeft,
  ZoomIn,
  Check,
  FolderPlus,
  PenTool,
  PanelLeftClose,
  BookmarkPlus,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  ListChecks,
  Flag,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { DefaultExamSystemProps } from './examSystemTypes';
import { Whiteboard } from '../Whiteboard';
import { ExamQuestionImage } from '../../utils/examImagePack';
import { ExamPenMenuButton, ExamPenOverlay, ExamPenMode } from '../ExamPenOverlay';

const DefaultQuestionStepper = React.memo<{
  totalQuestions: number;
  currentIdx: number;
  selectedAnswers: Record<number, number>;
  markedForReview: Record<number, boolean>;
  isDarkMode: boolean;
  onSelectIndex: (idx: number) => void;
}>(({ totalQuestions, currentIdx, selectedAnswers, markedForReview, isDarkMode, onSelectIndex }) => (
  <div className="flex-1 overflow-x-auto py-1.5 px-1 scrollbar-none flex items-center gap-1.5">
    {Array.from({ length: totalQuestions }, (_, i) => {
      const isCurrent = i === currentIdx;
      const isAnswered = selectedAnswers[i] !== undefined;
      const isMarked = !!markedForReview[i];

      return (
        <button
          key={i}
          type="button"
          onClick={() => onSelectIndex(i)}
          className={`min-w-[34px] sm:min-w-[38px] h-8 sm:h-9 rounded-xl font-black text-xs transition-all duration-200 shrink-0 flex items-center justify-center relative cursor-pointer ${
            isCurrent
              ? 'bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 text-white ring-2 ring-blue-400/70 shadow-lg shadow-blue-600/30 scale-105'
              : isAnswered
              ? isDarkMode
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-300/80 hover:bg-emerald-100'
              : isDarkMode
              ? 'bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-700/80 border border-slate-700/70'
              : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200 border border-slate-200/90'
          }`}
        >
          <span className="tabular-nums">{i + 1}</span>
          {isMarked && (
            <span
              className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ${
                isDarkMode ? 'ring-slate-950' : 'ring-white'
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
  handleRequestExit,
  finishTest,
  setShowFolderModalForQ,
  currentQCustomFolders,
  setZoomedImageUrl,
  setImageZoomScale,
  isDarkMode = true,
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
  const safeOptions = Array.isArray(currentQ?.options) && currentQ.options.length > 0
    ? currentQ.options
    : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  const answeredCount = useMemo(() => Object.keys(selectedAnswers).length, [selectedAnswers]);
  const remainingCount = Math.max(0, safeQuestions.length - answeredCount);
  const markedCount = useMemo(() => Object.values(markedForReview).filter(Boolean).length, [markedForReview]);

  const [showFinalReview, setShowFinalReview] = useState(false);
  const [showConfirmFinishModal, setShowConfirmFinishModal] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(true);
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [reviewToast, setReviewToast] = useState<string | null>(null);
  const [penMode, setPenMode] = useState<ExamPenMode>(null);

  const handleReviewIncomplete = () => {
    const firstUnanswered = safeQuestions.findIndex((_, idx) => selectedAnswers[idx] === undefined);
    if (firstUnanswered !== -1) {
      setCurrentIdx(firstUnanswered);
      setShowFinalReview(false);
    } else {
      setReviewToast('رائع! جميع الأسئلة مكتملة ومجاب عليها بالكامل ✓');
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
      setReviewToast('لا توجد أسئلة مميزة للمراجعة حالياً ⭐');
      setTimeout(() => setReviewToast(null), 3500);
    }
  };

  // ================= صفحة المراجعة النهائية - النظام الافتراضي للمنصة =================
  if (showFinalReview) {
    return (
      <div
        className={`flex flex-col min-h-screen p-2.5 sm:p-4 md:p-6 gap-4 max-w-[1600px] mx-auto w-full pb-8 overflow-x-hidden ${
          isDarkMode
            ? 'bg-gradient-to-b from-[#070d1a] via-[#0b1326] to-[#070d1a] text-white'
            : 'bg-gradient-to-b from-[#f3f6fb] via-[#f8fafc] to-[#eef3fa] text-slate-900'
        }`}
        dir="rtl"
      >
        {/* Header Bar */}
        <div
          className={`relative overflow-hidden border rounded-3xl p-3.5 sm:p-5 md:px-7 shadow-xl flex flex-wrap items-center justify-between gap-3 ${
            isDarkMode
              ? 'bg-[#0f172a]/95 border-slate-800/90 shadow-black/35'
              : 'bg-white/95 border-slate-200/90 shadow-slate-900/[0.06]'
          }`}
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-indigo-500 via-blue-500 to-emerald-500"
          />

          <div className="flex items-center gap-3 flex-wrap pt-0.5">
            <button
              type="button"
              onClick={() => setShowFinalReview(false)}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800/90 border-slate-700 text-slate-100 hover:bg-slate-700'
                  : 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-slate-200'
              }`}
              title="العودة لمتابعة حل الاختبار"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة لمتابعة الحل</span>
            </button>

            <div className="min-w-0">
              <h2
                className={`text-sm sm:text-lg font-black flex items-center gap-2 ${
                  isDarkMode ? 'text-white' : 'text-slate-900'
                }`}
              >
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/25 shrink-0">
                  <Zap className="w-4 h-4 fill-current" />
                </span>
                <span className="truncate">{examTitle}</span>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-black border whitespace-nowrap ${
                    isDarkMode
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/35'
                      : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  المراجعة النهائية
                </span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isTimed ? (
              <div
                className={`flex items-center gap-2 px-4 py-2 rounded-2xl border font-mono font-bold text-xs sm:text-sm ${
                  timeLeft < 60
                    ? 'bg-rose-500/20 border-rose-500 text-rose-500 animate-pulse'
                    : isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-blue-300'
                    : 'bg-slate-100 border-slate-300 text-slate-900'
                }`}
              >
                <Clock className="w-4 h-4 text-blue-500" />
                <span>{formatTime(timeLeft)}</span>
              </div>
            ) : (
              <div className="px-3.5 py-1.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-xs font-black">
                تدريب حر ✨
              </div>
            )}
          </div>
        </div>

        {/* Quick Summary Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          <div
            className={`border rounded-3xl p-4 sm:p-5 shadow-sm flex items-center justify-between transition ${
              isDarkMode
                ? 'bg-[#0f172a]/90 border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.04]'
            }`}
          >
            <div>
              <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                إجمالي الأسئلة
              </div>
              <div className="text-2xl sm:text-3xl font-black text-blue-500 mt-1 tabular-nums">
                {safeQuestions.length}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-gradient-to-br from-blue-500/20 to-indigo-500/20 text-blue-500 border border-blue-500/30">
              <ListChecks className="w-5 h-5" />
            </div>
          </div>

          <div
            className={`border rounded-3xl p-4 sm:p-5 shadow-sm flex items-center justify-between transition ${
              isDarkMode
                ? 'bg-[#0f172a]/90 border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.04]'
            }`}
          >
            <div>
              <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                تمت الإجابة
              </div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-500 mt-1 tabular-nums">
                {answeredCount}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-500 border border-emerald-500/30">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div
            className={`border rounded-3xl p-4 sm:p-5 shadow-sm flex items-center justify-between transition ${
              isDarkMode
                ? 'bg-[#0f172a]/90 border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.04]'
            }`}
          >
            <div>
              <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                غير مكتمل
              </div>
              <div className="text-2xl sm:text-3xl font-black text-rose-500 mt-1 tabular-nums">
                {remainingCount}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-gradient-to-br from-rose-500/20 to-red-500/20 text-rose-500 border border-rose-500/30">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>

          <div
            className={`border rounded-3xl p-4 sm:p-5 shadow-sm flex items-center justify-between transition ${
              isDarkMode
                ? 'bg-[#0f172a]/90 border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.04]'
            }`}
          >
            <div>
              <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                مميز للمراجعة
              </div>
              <div className="text-2xl sm:text-3xl font-black text-amber-500 mt-1 tabular-nums">
                {markedCount}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 text-amber-500 border border-amber-500/30">
              <Flag className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Collapsible Instructions Card */}
        <div
          className={`border rounded-3xl overflow-hidden shadow-md ${
            isDarkMode ? 'bg-[#0f172a]/90 border-slate-800/90' : 'bg-white border-slate-200/90'
          }`}
        >
          <div
            data-preserve-colors="true"
            onClick={() => setIsInstructionsOpen(!isInstructionsOpen)}
            className="bg-gradient-to-l from-blue-600 via-indigo-600 to-blue-700 hover:brightness-110 text-white px-5 py-3.5 font-black text-sm flex items-center justify-between cursor-pointer select-none transition"
          >
            <span className="flex items-center gap-2">
              <span>{isInstructionsOpen ? '⊟' : '⊞'}</span>
              <span>إرشادات المراجعة النهائية</span>
            </span>
            <span className="text-xs font-bold opacity-90">
              {isInstructionsOpen ? 'إخفاء الإرشادات' : 'عرض الإرشادات'}
            </span>
          </div>
          {isInstructionsOpen && (
            <div
              className={`p-4 sm:px-6 text-xs sm:text-sm leading-relaxed space-y-2.5 ${
                isDarkMode ? 'text-slate-300' : 'text-slate-800'
              }`}
            >
              <p className="font-bold">
                راجع حالة إجاباتك قبل تسليم الاختبار واعتماد النتيجة النهائية:
              </p>
              <ol className="mr-5 space-y-1 list-decimal font-medium">
                <li>اضغط على <strong>مراجعة الكل</strong> لاستعراض جميع الأسئلة بالترتيب.</li>
                <li>اضغط على <strong>مراجعة الغير مكتمل</strong> للانتقال مباشرة إلى الأسئلة التي لم تُجب عليها.</li>
                <li>اضغط على <strong>مراجعة المميز بعلامة</strong> للعودة إلى الأسئلة التي قمت بتمييزها.</li>
              </ol>
              <div
                className={`mt-2 text-xs font-bold p-3 rounded-2xl border ${
                  isDarkMode
                    ? 'bg-blue-500/10 border-blue-500/30 text-blue-300'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
              >
                💡 يمكنك النقر مباشرة على أي سؤال في القائمة أدناه للعودة إليه وتعديل إجابتك.
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Questions Summary Grid */}
        <div
          className={`border rounded-3xl overflow-hidden shadow-xl flex-1 ${
            isDarkMode ? 'bg-[#0f172a]/90 border-slate-800/90' : 'bg-white border-slate-200/90'
          }`}
        >
          <div
            data-preserve-colors="true"
            onClick={() => setIsSectionOpen(!isSectionOpen)}
            className="bg-gradient-to-l from-indigo-600 via-blue-600 to-indigo-700 hover:brightness-110 text-white px-5 py-3.5 font-black text-sm flex items-center justify-between cursor-pointer select-none transition"
          >
            <span className="flex items-center gap-2">
              <span>{isSectionOpen ? '⊟' : '⊞'}</span>
              <span>ملخص الأسئلة والإجابات</span>
            </span>
            <span className="text-xs font-bold bg-white/15 px-3 py-1 rounded-full border border-white/20">
              {remainingCount > 0 ? `${remainingCount} غير مكتمل` : 'مكتمل بالكامل ✓'}
            </span>
          </div>

          {isSectionOpen && (
            <div className="p-3.5 sm:p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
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
                    className={`raad-card-interactive p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer text-right group transition ${
                      isAnswered
                        ? isDarkMode
                          ? 'bg-emerald-950/25 border-emerald-500/30 hover:border-emerald-400'
                          : 'bg-emerald-50/75 border-emerald-200 hover:border-emerald-400'
                        : isDarkMode
                        ? 'bg-rose-950/25 border-rose-500/30 hover:border-rose-400'
                        : 'bg-rose-50/75 border-rose-200 hover:border-rose-400'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        data-preserve-colors="true"
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black text-white shrink-0 shadow-sm ${
                          isAnswered
                            ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                            : 'bg-gradient-to-br from-rose-500 to-red-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex flex-col">
                        <span
                          className={`text-sm font-black ${
                            isDarkMode ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          السؤال {idx + 1}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isAnswered ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {isAnswered ? 'تمت الإجابة ✓' : 'غير مكتمل'}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`text-sm font-black transition ${
                        isFlagged ? 'text-amber-500 scale-110' : 'text-slate-400/40'
                      }`}
                      title={isFlagged ? 'مميز للمراجعة' : 'غير مميز'}
                    >
                      {isFlagged ? '⭐' : '⚑'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Review Actions Bar */}
        <div
          className={`border rounded-3xl p-3.5 sm:p-4 shadow-xl flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 ${
            isDarkMode ? 'bg-[#0f172a]/95 border-slate-800/90' : 'bg-white border-slate-200/90'
          }`}
        >
          <div className="grid grid-cols-1 xs:grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReviewAll}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer text-center ${
                isDarkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-slate-200'
              }`}
            >
              📋 مراجعة الكل
            </button>

            <button
              type="button"
              onClick={handleReviewIncomplete}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer text-center ${
                isDarkMode
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                  : 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100'
              }`}
            >
              ✕ الغير مكتمل ({remainingCount})
            </button>

            <button
              type="button"
              onClick={handleReviewMarked}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer text-center ${
                isDarkMode
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
              }`}
            >
              ⭐ المميز بعلامة ({markedCount})
            </button>
          </div>

          <button
            type="button"
            data-preserve-colors="true"
            onClick={() => setShowConfirmFinishModal(true)}
            className="w-full sm:w-auto px-7 py-3 sm:py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm transition shadow-lg shadow-emerald-600/25 cursor-pointer flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>إنهاء المراجعة وتسليم الاختبار</span>
          </button>
        </div>

        {/* Toast Notification */}
        {reviewToast && (
          <div
            data-preserve-colors="true"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-blue-600 text-white px-6 py-2.5 rounded-full shadow-2xl text-xs sm:text-sm font-black border border-white/25"
          >
            {reviewToast}
          </div>
        )}

        {/* Confirmation Modal */}
        {showConfirmFinishModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              className={`rounded-3xl shadow-2xl border max-w-md w-full overflow-hidden text-right ${
                isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
              dir="rtl"
            >
              <div
                data-preserve-colors="true"
                className="bg-gradient-to-l from-blue-600 to-indigo-600 text-white px-5 py-3.5 font-black text-base flex justify-between items-center"
              >
                <span>تأكيد إنهاء الاختبار وتسليمه</span>
                <button
                  type="button"
                  onClick={() => setShowConfirmFinishModal(false)}
                  className="text-white hover:text-amber-200 text-lg font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="p-6 space-y-4">
                {remainingCount > 0 ? (
                  <div
                    className={`p-4 rounded-2xl border text-sm leading-relaxed ${
                      isDarkMode
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    ⚠️ <strong>تنبيه هام:</strong> لديك <strong>{remainingCount}</strong> أسئلة غير مكتملة (لم تقم بالإجابة عليها).
                    <p className="mt-2 text-xs opacity-90">
                      هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار نهائياً؟
                    </p>
                  </div>
                ) : (
                  <p className={`text-sm font-bold leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                    لقد قمت بالإجابة على جميع الأسئلة ({safeQuestions.length} سؤالاً).
                    <br />
                    هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار وعرض النتيجة النهائية؟
                  </p>
                )}

                <div
                  className={`flex items-center justify-end gap-3 pt-3 border-t ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowConfirmFinishModal(false)}
                    className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
                      isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                    }`}
                  >
                    العودة للمراجعة
                  </button>
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={() => {
                      setShowConfirmFinishModal(false);
                      finishTest();
                    }}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs sm:text-sm font-black transition shadow-lg shadow-emerald-600/25 cursor-pointer"
                  >
                    نعم، تسليم الاختبار نهائياً ✓
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col min-h-screen lg:h-screen p-2 sm:p-3 md:p-4 gap-2.5 sm:gap-3 max-w-[1900px] mx-auto w-full pb-4 sm:pb-5 overflow-x-hidden ${
        isDarkMode
          ? 'bg-gradient-to-b from-[#070d1a] via-[#0b1326] to-[#070d1a] text-white'
          : 'bg-gradient-to-b from-[#f3f6fb] via-[#f8fafc] to-[#eef3fa] text-slate-900'
      }`}
      dir="rtl"
    >
      {/* Top Exam Header */}
      <div
        className={`relative overflow-hidden border rounded-3xl p-2.5 sm:p-3.5 md:px-6 shadow-xl shrink-0 ${
          isDarkMode
            ? 'bg-[#0f172a]/95 border-slate-800/90 shadow-black/35'
            : 'bg-white/95 border-slate-200/90 shadow-slate-900/[0.06]'
        }`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-indigo-500 via-blue-500 to-emerald-500"
        />

        {/* Mobile View */}
        <div className="flex flex-col gap-2.5 md:hidden pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={handleRequestExit}
                className={`p-2 rounded-xl border transition shrink-0 cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-900 hover:bg-slate-200 font-bold'
                }`}
                title="خروج من الاختبار والعودة للمنصة"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2
                  className={`text-xs sm:text-sm font-black flex items-center gap-1.5 truncate ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                  </span>
                  <span className="truncate">{examTitle}</span>
                </h2>
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-1.5">
              {isTimed ? (
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border font-mono font-bold text-xs ${
                    timeLeft < 60
                      ? 'bg-rose-500/20 border-rose-500 text-rose-500 animate-pulse'
                      : isDarkMode
                      ? 'bg-slate-800/90 border-slate-700 text-blue-300'
                      : 'bg-slate-100 border-slate-300 text-slate-900'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-blue-500" />
                  <span>{formatTime(timeLeft)}</span>
                </div>
              ) : (
                <div className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-[10px] font-black">
                  تدريب حر
                </div>
              )}
            </div>
          </div>

          <div
            className={`flex items-center justify-between gap-2 pt-2 border-t ${
              isDarkMode ? 'border-slate-800/80' : 'border-slate-200/80'
            }`}
          >
            <span className={`text-[11px] font-bold shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
              سؤال <span className="tabular-nums">{currentIdx + 1}</span> من{' '}
              <span className="tabular-nums">{safeQuestions.length}</span> ({answeredCount} تم)
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsWhiteboardOpen((prev) => {
                    const next = !prev;
                    setMobileViewMode(next ? 'whiteboard' : 'question');
                    return next;
                  });
                }}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-black transition shadow-sm cursor-pointer ${
                  isWhiteboardOpen
                    ? 'bg-rose-500/15 text-rose-500 border-rose-500/40'
                    : isDarkMode
                    ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}
              >
                {isWhiteboardOpen ? (
                  <>
                    <PanelLeftClose className="w-3.5 h-3.5" />
                    <span>قفل السبورة</span>
                  </>
                ) : (
                  <>
                    <PenTool className="w-3.5 h-3.5" />
                    <span>السبورة 📝</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setShowFinalReview(true)}
                data-preserve-colors="true"
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-[11px] transition shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                إنهاء والمراجعة
              </button>
            </div>
          </div>
        </div>

        {/* Desktop View */}
        <div className="hidden md:flex items-center justify-between gap-4 pt-0.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              onClick={handleRequestExit}
              className={`p-2.5 rounded-2xl border transition cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-100 border-slate-200 text-slate-900 hover:bg-slate-200 font-bold'
              }`}
              title="خروج من الاختبار والعودة للمنصة"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/25 shrink-0">
                  <Zap className="w-4 h-4 fill-current" />
                </span>
                <h2
                  className={`text-base md:text-lg font-black truncate ${
                    isDarkMode ? 'text-white' : 'text-slate-950'
                  }`}
                >
                  {examTitle}
                </h2>
                <span
                  className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black border shrink-0 ${
                    isDarkMode
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>النظام الافتراضي</span>
                </span>
              </div>
              <div className="flex items-center gap-3 mt-1">
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  السؤال <span className="tabular-nums">{currentIdx + 1}</span> من{' '}
                  <span className="tabular-nums">{safeQuestions.length}</span> • تم حل{' '}
                  <span className="text-emerald-500 tabular-nums">{answeredCount}</span>
                </span>
                <div
                  className={`w-32 h-2 rounded-full overflow-hidden ${
                    isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
                  }`}
                >
                  <div
                    className="bg-gradient-to-l from-emerald-500 to-blue-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isTimed ? (
              <div
                className={`flex items-center gap-2 px-4 py-2 rounded-2xl border font-mono font-bold text-sm shadow-sm ${
                  timeLeft < 60
                    ? 'bg-rose-500/20 border-rose-500 text-rose-500 animate-pulse'
                    : isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-blue-300'
                    : 'bg-slate-100 border-slate-300 text-slate-900'
                }`}
              >
                <Clock className="w-4 h-4 text-blue-500" />
                <span>{formatTime(timeLeft)}</span>
              </div>
            ) : (
              <div className="px-3.5 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-xs font-black">
                تدريب حر ✨
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsWhiteboardOpen((prev) => !prev)}
              className={`flex items-center gap-2 px-4 py-2 rounded-2xl border text-xs font-black transition cursor-pointer shadow-sm ${
                isWhiteboardOpen
                  ? 'bg-rose-500/15 text-rose-500 border-rose-500/40 hover:bg-rose-500/25'
                  : isDarkMode
                  ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/25'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              {isWhiteboardOpen ? (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>إخفاء السبورة</span>
                </>
              ) : (
                <>
                  <PenTool className="w-4 h-4" />
                  <span>فتح السبورة 📝</span>
                </>
              )}
            </button>

            <button
              onClick={() => setShowFinalReview(true)}
              data-preserve-colors="true"
              className="px-5 py-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs md:text-sm transition shadow-lg shadow-emerald-600/25 cursor-pointer"
            >
              إنهاء الاختبار
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Question Stepper Bar */}
      <div
        className={`border rounded-2xl px-2.5 py-1.5 shadow-sm shrink-0 flex items-center gap-2.5 ${
          isDarkMode
            ? 'bg-[#0f172a]/90 border-slate-800/90'
            : 'bg-white/95 border-slate-200/90'
        }`}
      >
        <button
          type="button"
          onClick={() => setShowMobileQuestionsList(!showMobileQuestionsList)}
          className={`md:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold shrink-0 cursor-pointer ${
            isDarkMode
              ? 'bg-slate-800 border-slate-700 text-slate-200'
              : 'bg-slate-100 border-slate-300 text-slate-900'
          }`}
        >
          <span>الأسئلة ({safeQuestions.length})</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${showMobileQuestionsList ? 'rotate-180' : ''}`}
          />
        </button>

        <DefaultQuestionStepper
          totalQuestions={safeQuestions.length}
          currentIdx={currentIdx}
          selectedAnswers={selectedAnswers}
          markedForReview={markedForReview}
          isDarkMode={isDarkMode}
          onSelectIndex={setCurrentIdx}
        />
      </div>

      {/* Main Content Area: Question + Whiteboard */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
        {/* Question Panel */}
        <div
          data-exam-root="true"
          data-exam-dark={isDarkMode ? 'true' : 'false'}
          className={`relative overflow-hidden flex-1 border rounded-3xl p-4 sm:p-6 md:p-7 shadow-xl flex flex-col justify-between overflow-y-auto ${
            mobileViewMode === 'whiteboard' && isWhiteboardOpen ? 'hidden lg:flex' : 'flex'
          } ${
            isDarkMode
              ? 'bg-[#0f172a]/95 border-slate-800/90 shadow-black/30'
              : 'bg-white border-slate-200/90 shadow-slate-900/[0.06]'
          }`}
        >
          <div className="space-y-5 relative flex-1 flex flex-col">
            {/* Top metadata & action toolbar */}
            <div
              className={`flex items-center justify-between gap-2.5 border-b pb-3.5 flex-wrap ${
                isDarkMode ? 'border-slate-800/90' : 'border-slate-200/90'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-xs font-black px-3 py-1.5 rounded-xl border tabular-nums ${
                    isDarkMode
                      ? 'bg-blue-500/15 text-blue-300 border-blue-500/35'
                      : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  السؤال {currentIdx + 1} من {safeQuestions.length}
                </span>

                {currentQCustomFolders.map((cf) => (
                  <span
                    key={cf.id}
                    className={`text-xs px-2.5 py-1 rounded-xl border font-bold ${
                      isDarkMode
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    📁 {cf.title}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowFolderModalForQ(currentQ)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    isDarkMode
                      ? 'border-amber-500/35 bg-amber-500/12 hover:bg-amber-500/20 text-amber-300'
                      : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                  }`}
                >
                  <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                  <span>إدارة المجلدات</span>
                </button>

                {onCycleExamSystem && (
                  <button
                    type="button"
                    onClick={onCycleExamSystem}
                    title="تبديل نظام الاختبار إلى نظام نمر"
                    aria-label="تبديل نظام الاختبار"
                    className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer ${
                      isDarkMode
                        ? 'border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300'
                        : 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-indigo-500 transition-transform duration-300 group-hover:rotate-180" />
                    <span>تبديل النظام</span>
                  </button>
                )}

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
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    markedForReview[currentIdx]
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-sm'
                      : isDarkMode
                      ? 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700'
                      : 'border-slate-300 bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200'
                  }`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>{markedForReview[currentIdx] ? 'مميز للمراجعة ⭐' : 'تمييز'}</span>
                </button>
              </div>
            </div>

            <div className="relative flex-1 flex flex-col justify-between">
              <ExamPenOverlay
                mode={penMode}
                questionKey={currentQ?.id || currentIdx}
                isDarkMode={isDarkMode}
                onClose={() => setPenMode(null)}
              >
                <div className="flex flex-col gap-5">
                  {/* Question Text */}
                  {currentQ.questionText && (
                    <div
                      className={`p-4 sm:p-5 rounded-2xl border ${
                        isDarkMode
                          ? 'bg-slate-800/40 border-slate-800 text-white'
                          : 'bg-slate-50/90 border-slate-200/80 text-slate-950'
                      }`}
                    >
                      <h3
                        className={`font-black leading-relaxed ${
                          penMode === 'overlay' ? 'text-lg sm:text-2xl' : 'text-base sm:text-xl'
                        }`}
                      >
                        {currentQ.questionText}
                      </h3>
                    </div>
                  )}

                  {/* Question Image */}
                  {currentQ.imageUrl && (
                    <div
                      className={`relative rounded-2xl overflow-hidden border group text-center transition-all ${
                        penMode === 'overlay' ? 'p-3 sm:p-5 w-full' : 'p-3'
                      } ${
                        isDarkMode
                          ? 'border-slate-700/70 bg-slate-950/60'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <ExamQuestionImage
                        src={currentQ.imageUrl}
                        alt="صورة السؤال"
                        className={`mx-auto object-contain rounded-xl cursor-pointer transition-all ${
                          penMode === 'overlay'
                            ? 'w-full max-h-[460px] sm:max-h-[580px]'
                            : 'max-h-[380px]'
                        }`}
                        onClick={() => {
                          setZoomedImageUrl(currentQ.imageUrl || null);
                          setImageZoomScale(1);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setZoomedImageUrl(currentQ.imageUrl || null);
                          setImageZoomScale(1);
                        }}
                        className="absolute top-3 left-3 px-3 py-1.5 rounded-xl bg-black/80 hover:bg-black text-amber-300 text-xs font-black flex items-center gap-1.5 shadow transition cursor-pointer"
                      >
                        <ZoomIn className="w-4 h-4 text-amber-400" />
                        <span>تكبير 🔍</span>
                      </button>
                    </div>
                  )}

                  {/* Choices */}
                  <div className="grid grid-cols-1 gap-3 pt-1">
                    {safeOptions.map((opt, optIdx) => {
                      const isSelected = selectedAnswers[currentIdx] === optIdx;
                      const letter = optIdx === 0 ? 'أ' : optIdx === 1 ? 'ب' : optIdx === 2 ? 'ج' : 'د';

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => handleSelectOption(currentIdx, optIdx)}
                          className={`raad-option-interactive w-full text-right p-3.5 sm:p-4 rounded-2xl border-2 flex items-center justify-between text-sm sm:text-base font-bold transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? isDarkMode
                                ? 'border-blue-500 bg-gradient-to-l from-blue-600/20 to-indigo-600/15 text-blue-200 ring-2 ring-blue-500/30 shadow-md shadow-blue-900/20'
                                : 'border-blue-600 bg-gradient-to-l from-blue-50 to-indigo-50/70 text-blue-950 ring-2 ring-blue-500/20 shadow-md shadow-blue-600/10'
                              : isDarkMode
                              ? 'border-slate-800 bg-slate-800/45 hover:bg-slate-800/80 hover:border-slate-700 text-slate-200'
                              : 'border-slate-200/90 bg-white hover:bg-slate-50 hover:border-blue-300 text-slate-900 shadow-sm'
                          }`}
                        >
                          <div className="flex items-center gap-3.5">
                            <span
                              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-xs sm:text-sm font-black shrink-0 transition ${
                                isSelected
                                  ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md'
                                  : isDarkMode
                                  ? 'bg-slate-700/90 text-slate-300'
                                  : 'bg-slate-100 border border-slate-200 text-slate-700'
                              }`}
                            >
                              {letter}
                            </span>
                            <span className="leading-relaxed">{opt}</span>
                          </div>
                          {isSelected && (
                            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </ExamPenOverlay>
            </div>
          </div>

          {/* Bottom Navigation */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t mt-5 sm:mt-6 ${
              isDarkMode ? 'border-slate-800/90' : 'border-slate-200/90'
            }`}
          >
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className={`flex items-center justify-center gap-1.5 px-4 sm:px-6 py-2.5 rounded-2xl border text-xs sm:text-sm font-black transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex-1 sm:flex-initial ${
                isDarkMode
                  ? 'border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                  : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900'
              }`}
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>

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
              className="flex items-center justify-center gap-2 px-6 sm:px-9 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:brightness-110 text-white text-xs sm:text-sm font-black transition shadow-lg shadow-blue-600/25 cursor-pointer flex-[1.5] sm:flex-initial"
            >
              <span>{currentIdx < safeQuestions.length - 1 ? 'حفظ والتالي' : 'إنهاء ومراجعة الاختبار ✓'}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Whiteboard side component */}
        {isWhiteboardOpen && penMode !== 'overlay' && (
          <div
            className={`w-full lg:w-[460px] xl:w-[520px] shrink-0 border rounded-3xl p-3.5 shadow-xl flex flex-col ${
              mobileViewMode === 'question' ? 'hidden lg:flex' : 'flex'
            } ${
              isDarkMode
                ? 'bg-[#0f172a]/95 border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.06]'
            }`}
          >
            <div
              className={`flex items-center justify-between pb-2.5 border-b px-2 ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <span className="text-xs font-black text-indigo-400 flex items-center gap-1.5">
                <PenTool className="w-4 h-4" />
                <span>السبورة الذكية للحل والشخبطة</span>
              </span>
            </div>
            <div className="flex-1 min-h-[360px] mt-2.5 rounded-2xl overflow-hidden border border-slate-700/40">
              <Whiteboard isDark={isDarkMode} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
