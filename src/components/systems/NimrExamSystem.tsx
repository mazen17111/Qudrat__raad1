import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  ZoomIn,
  Check,
  FolderPlus,
  Flag,
  Clock,
  CheckCircle2,
  AlertCircle,
  ListChecks,
} from 'lucide-react';
import { BaseExamSystemProps } from './examSystemTypes';
import { ExamQuestionImage } from '../../utils/examImagePack';
import { ExamPenMenuButton, ExamPenOverlay, ExamPenMode } from '../ExamPenOverlay';

const NimrQuestionNumberGrid = React.memo<{
  totalQuestions: number;
  currentIdx: number;
  selectedAnswers: Record<number, number>;
  visitedIndices: Record<number, boolean>;
  markedForReview: Record<number, boolean>;
  isDarkMode: boolean;
  onSelectIndex: (idx: number) => void;
}>(({
  totalQuestions,
  currentIdx,
  selectedAnswers,
  visitedIndices,
  markedForReview,
  isDarkMode,
  onSelectIndex,
}) => (
  <div className="grid grid-cols-6 gap-1.5 max-h-[290px] overflow-y-auto p-0.5">
    {Array.from({ length: totalQuestions }, (_, i) => {
      const isCurrent = i === currentIdx;
      const isAnswered = selectedAnswers[i] !== undefined;
      const isVisited = !!visitedIndices[i];
      const isMarked = !!markedForReview[i];

      let btnBg = 'bg-[#ff5722]';
      if (isAnswered) {
        btnBg = 'bg-[#2e7d32]';
      } else if (isVisited) {
        btnBg = 'bg-[#4a90e2]';
      }

      return (
        <button
          key={i}
          type="button"
          data-preserve-colors="true"
          onClick={() => onSelectIndex(i)}
          className={`h-[35px] text-white border-none rounded-[3px] font-bold cursor-pointer transition-all flex items-center justify-center relative text-xs ${btnBg} ${
            isCurrent
              ? isDarkMode
                ? 'ring-2 ring-teal-300 scale-105 z-10 shadow-md font-black'
                : 'ring-2 ring-[#00a59a] scale-105 z-10 shadow-md font-black'
              : 'hover:opacity-90'
          }`}
          title={`الانتقال للسؤال رقم ${i + 1}`}
        >
          <span>{i + 1}</span>
          {isMarked && (
            <span
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-300 ring-1 ring-black shadow"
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
  currentDateStr,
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
}) => {
  const currentQ = safeQuestions[currentIdx] || safeQuestions[0];
  const safeOptions = Array.isArray(currentQ?.options) && currentQ.options.length > 0
    ? currentQ.options
    : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  const visitedCount = useMemo(() => Object.keys(visitedIndices).length, [visitedIndices]);
  const unvisitedCount = Math.max(0, safeQuestions.length - visitedCount);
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
      setReviewToast('لا توجد أسئلة مميزة للمراجعة حالياً');
      setTimeout(() => setReviewToast(null), 3500);
    }
  };

  // ================= صفحة المراجعة النهائية - نظام نمر (قياس #00a59a) =================
  if (showFinalReview) {
    return (
      <div
        data-exam-root="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`w-full min-h-screen flex flex-col font-sans select-none transition-colors ${
          isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-[#f4f6f8] text-[#333]'
        }`}
        dir="rtl"
      >
        {/* الهيدر العلوي بلون نظام نمر */}
        <header
          data-preserve-colors="true"
          className={`text-white flex flex-wrap justify-between items-center gap-3 px-5 py-3 text-sm sm:text-[15px] font-bold shrink-0 shadow-md ${
            isDarkMode ? 'bg-[#007a71] border-b border-teal-500/30' : 'bg-[#00a59a]'
          }`}
        >
          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-xl font-bold tracking-wide">قياس</div>
            <span className="opacity-70">|</span>
            <span>{examTitle || 'اختبارات القدرات'} - مراجعة الإجابات</span>
            <button
              type="button"
              onClick={() => setShowFinalReview(false)}
              className="text-xs bg-[#008f85] hover:bg-[#006961] text-white px-3 py-1.5 rounded transition cursor-pointer border border-white/25 font-bold"
              title="العودة لمتابعة حل الاختبار"
            >
              العودة لمتابعة الحل ←
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs sm:text-sm">
            <span className="hidden sm:inline bg-white/15 px-2.5 py-1 rounded">
              الطالب: {currentUser?.name || 'طالب'}
            </span>
            <div className="flex items-center gap-1.5 font-mono bg-[#008f85] px-3 py-1 rounded border border-white/20">
              <Clock className="w-4 h-4" />
              <span>{isTimed ? formatTime(timeLeft) : 'تدريب حر'}</span>
            </div>
          </div>
        </header>

        {/* المحتوى الرئيسي */}
        <div className="flex-1 p-4 sm:p-5 max-w-[1400px] w-full mx-auto flex flex-col gap-4 overflow-y-auto">
          {/* ملخص سريع بحالات نمر المعتمدة */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div
              className={`border rounded p-3 flex items-center justify-between shadow-xs ${
                isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
              }`}
            >
              <div>
                <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-[#666]'}`}>
                  مجموع الأسئلة
                </div>
                <div className={`text-xl font-black mt-0.5 tabular-nums ${isDarkMode ? 'text-teal-400' : 'text-[#00796b]'}`}>
                  {safeQuestions.length}
                </div>
              </div>
              <ListChecks className="w-6 h-6 text-[#00a59a]" />
            </div>

            <div
              className={`border rounded p-3 flex items-center justify-between shadow-xs ${
                isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
              }`}
            >
              <div>
                <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-[#666]'}`}>
                  تمت الإجابة
                </div>
                <div className={`text-xl font-black mt-0.5 tabular-nums ${isDarkMode ? 'text-emerald-400' : 'text-[#2e7d32]'}`}>
                  {answeredCount}
                </div>
              </div>
              <CheckCircle2 className="w-6 h-6 text-[#2e7d32]" />
            </div>

            <div
              className={`border rounded p-3 flex items-center justify-between shadow-xs ${
                isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
              }`}
            >
              <div>
                <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-[#666]'}`}>
                  غير مكتمل
                </div>
                <div className="text-xl font-black text-[#ff5722] mt-0.5 tabular-nums">{remainingCount}</div>
              </div>
              <AlertCircle className="w-6 h-6 text-[#ff5722]" />
            </div>

            <div
              className={`border rounded p-3 flex items-center justify-between shadow-xs ${
                isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
              }`}
            >
              <div>
                <div className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-[#666]'}`}>
                  مميز للمراجعة
                </div>
                <div className="text-xl font-black text-amber-500 mt-0.5 tabular-nums">{markedCount}</div>
              </div>
              <Flag className="w-6 h-6 text-amber-500" />
            </div>
          </div>

          {/* صندوق الإرشادات */}
          <div
            className={`border rounded shadow-xs overflow-hidden ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#dcdcdc]'
            }`}
          >
            <div
              data-preserve-colors="true"
              onClick={() => setIsInstructionsOpen(!isInstructionsOpen)}
              className={`text-white px-4 py-2.5 font-bold flex items-center justify-between cursor-pointer select-none ${
                isDarkMode ? 'bg-[#007a71]' : 'bg-[#00a59a]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{isInstructionsOpen ? '⊟' : '⊞'}</span>
                <span>إرشادات المراجعة</span>
              </span>
              <span className="text-xs font-normal opacity-90">
                {isInstructionsOpen ? 'طي الإرشادات' : 'عرض الإرشادات'}
              </span>
            </div>
            {isInstructionsOpen && (
              <div className={`p-4 sm:px-5 text-sm leading-[1.8] ${isDarkMode ? 'text-slate-300' : 'text-[#444]'}`}>
                فيما يلي ملخص لإجاباتك في نظام نمر، يمكنك مراجعة أسئلتك بثلاث (3) طرق مختلفة عبر الأزرار بالأسفل:
                <ol className="mr-5 mt-1.5 space-y-1 list-decimal">
                  <li>مراجعة جميع الأسئلة وإجاباتك من البداية.</li>
                  <li>مراجعة الأسئلة غير المكتملة التي لم تتم الإجابة عليها.</li>
                  <li>مراجعة الأسئلة المميزة بعلامة للمراجعة.</li>
                </ol>
                <div
                  className={`mt-2.5 text-xs font-bold p-2.5 rounded border ${
                    isDarkMode
                      ? 'text-teal-300 bg-teal-500/10 border-teal-500/30'
                      : 'text-[#00796b] bg-[#00a59a]/10 border-[#00a59a]/25'
                  }`}
                >
                  💡 يمكنك النقر مباشرة على أي سؤال من الجدول أدناه للانتقال إليه وتعديل إجابتك قبل التسليم النهائي.
                </div>
              </div>
            )}
          </div>

          {/* جدول مراجعة أسئلة القسم */}
          <div
            className={`border rounded shadow-xs overflow-hidden ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#dcdcdc]'
            }`}
          >
            <div
              data-preserve-colors="true"
              onClick={() => setIsSectionOpen(!isSectionOpen)}
              className={`text-white px-4 py-2.5 font-bold flex justify-between items-center cursor-pointer select-none ${
                isDarkMode ? 'bg-[#007a71]' : 'bg-[#00a59a]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{isSectionOpen ? '⊟' : '⊞'}</span>
                <span>القسم الأول - ملخص الأسئلة</span>
              </span>
              <span className="text-xs sm:text-sm font-bold bg-[#008f85] px-2.5 py-0.5 rounded">
                {remainingCount > 0 ? `(${remainingCount} غير مكتمل)` : 'جميع الأسئلة مكتملة ✓'}
              </span>
            </div>

            {isSectionOpen && (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 border-t ${
                  isDarkMode ? 'border-slate-800' : 'border-[#e0e0e0]'
                }`}
              >
                {safeQuestions.map((_, idx) => {
                  const isAnswered = selectedAnswers[idx] !== undefined;
                  const isVisited = !!visitedIndices[idx];
                  const isFlagged = !!markedForReview[idx];

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowFinalReview(false);
                      }}
                      className={`raad-card-interactive p-3.5 sm:px-4 border-l border-b flex justify-between items-center cursor-pointer select-none group ${
                        isDarkMode
                          ? 'bg-[#111827] border-slate-800 hover:bg-slate-800/80'
                          : 'bg-white border-[#e0e0e0] hover:bg-[#f0f9f8]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          data-preserve-colors="true"
                          className={`w-7 h-7 rounded-[3px] flex items-center justify-center text-xs font-bold text-white shrink-0 ${
                            isAnswered
                              ? 'bg-[#2e7d32]'
                              : isVisited
                              ? 'bg-[#4a90e2]'
                              : 'bg-[#ff5722]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="flex flex-col">
                          <span
                            className={`text-sm font-bold ${
                              isDarkMode
                                ? 'text-slate-100 group-hover:text-teal-300'
                                : 'text-[#333] group-hover:text-[#00796b]'
                            }`}
                          >
                            السؤال {idx + 1}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              isAnswered
                                ? isDarkMode
                                  ? 'text-emerald-400'
                                  : 'text-[#2e7d32]'
                                : isVisited
                                ? 'text-[#4a90e2]'
                                : 'text-[#ff5722]'
                            }`}
                          >
                            {isAnswered ? 'تمت الإجابة ✓' : isVisited ? 'تمت زيارته (غير مجاب)' : 'لم تتم زيارته'}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-base transition ${
                          isFlagged
                            ? 'text-amber-500 font-black scale-125'
                            : isDarkMode
                            ? 'text-slate-600'
                            : 'text-[#ccc]'
                        }`}
                        title={isFlagged ? 'مميز للمراجعة' : 'غير مميز'}
                      >
                        ⚑
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* الشريط السفلي لأزرار المراجعة والتسليم بلون نمر */}
        <footer
          data-preserve-colors="true"
          className={`text-white flex flex-wrap justify-between items-center px-3 py-2 sm:py-0 sm:h-[56px] gap-2 shrink-0 shadow-inner ${
            isDarkMode ? 'bg-[#007a71] border-t border-teal-500/30' : 'bg-[#00a59a]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-0 sm:h-full">
            <button
              type="button"
              onClick={handleReviewAll}
              className="bg-[#008f85] hover:bg-[#006961] text-white border-l border-white/20 px-4 py-2 sm:py-0 sm:h-full rounded sm:rounded-none text-xs sm:text-sm font-bold cursor-pointer transition whitespace-nowrap"
            >
              📋 مراجعة الكل
            </button>
            <button
              type="button"
              onClick={handleReviewIncomplete}
              className="bg-[#008f85] hover:bg-[#006961] text-white border-l border-white/20 px-4 py-2 sm:py-0 sm:h-full rounded sm:rounded-none text-xs sm:text-sm font-bold cursor-pointer transition whitespace-nowrap"
            >
              ✕ مراجعة الغير مكتمل ({remainingCount})
            </button>
            <button
              type="button"
              onClick={handleReviewMarked}
              className="bg-[#008f85] hover:bg-[#006961] text-white border-l border-white/20 px-4 py-2 sm:py-0 sm:h-full rounded sm:rounded-none text-xs sm:text-sm font-bold cursor-pointer transition whitespace-nowrap"
            >
              ⚑ مراجعة المميز ({markedCount})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowConfirmFinishModal(true)}
            className="bg-[#f44336] hover:bg-[#d32f2f] text-white px-6 py-2 sm:py-0 sm:h-full rounded sm:rounded-none text-sm sm:text-[15px] font-black cursor-pointer flex items-center gap-2 transition whitespace-nowrap shadow-sm"
          >
            <span>✓ إنهاء المراجعة وتسليم الاختبار</span>
          </button>
        </footer>

        {/* إشعار عائم Toast */}
        {reviewToast && (
          <div
            data-preserve-colors="true"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#00796b] text-white px-6 py-2.5 rounded-full shadow-2xl text-sm font-bold border border-white/30"
          >
            {reviewToast}
          </div>
        )}

        {/* نافذة تأكيد تسليم الاختبار النهائي */}
        {showConfirmFinishModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4">
            <div
              className={`rounded-lg shadow-2xl border max-w-md w-full overflow-hidden text-right ${
                isDarkMode
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-[#dcdcdc] text-[#333]'
              }`}
              dir="rtl"
            >
              <div
                data-preserve-colors="true"
                className="bg-[#00a59a] text-white px-5 py-3 font-bold text-base flex justify-between items-center"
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
                    className={`p-4 border rounded text-sm leading-relaxed ${
                      isDarkMode
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    ⚠️ <strong>تنبيه هام:</strong> لديك <strong>{remainingCount}</strong> أسئلة غير مكتملة (لم تقم بالإجابة عليها).
                    <p className={`mt-2 text-xs ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                      هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار نهائياً؟
                    </p>
                  </div>
                ) : (
                  <p className={`text-sm font-semibold leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-[#333]'}`}>
                    لقد قمت بالإجابة على جميع الأسئلة ({safeQuestions.length} سؤالاً).
                    <br />
                    هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار وعرض النتيجة النهائية؟
                  </p>
                )}

                <div
                  className={`flex items-center justify-end gap-3 pt-3 border-t ${
                    isDarkMode ? 'border-slate-800' : 'border-[#eee]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShowConfirmFinishModal(false)}
                    className={`px-5 py-2 rounded text-sm font-bold transition cursor-pointer ${
                      isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-[#eee] hover:bg-[#e0e0e0] text-[#333]'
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
                    className="px-6 py-2 rounded bg-[#00a59a] hover:bg-[#008f85] text-white text-sm font-bold transition shadow cursor-pointer"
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
      data-exam-root="true"
      data-exam-dark={isDarkMode ? 'true' : 'false'}
      className={`flex flex-col flex-1 w-full font-sans min-h-screen transition-colors ${
        isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-[#f4f6f8] text-[#333]'
      }`}
    >
      {/* ================= الهيدر العلوي ================= */}
      <header
        data-preserve-colors="true"
        className={`text-white flex justify-between items-center py-2 px-5 font-bold text-base select-none shadow-sm shrink-0 ${
          isDarkMode ? 'bg-[#007a71] border-b border-teal-500/30' : 'bg-[#00a59a]'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRequestExit}
            className="p-1 px-2.5 rounded bg-[#008f85] hover:bg-[#006961] text-white text-xs transition cursor-pointer flex items-center gap-1 font-bold"
            title="الخروج من الاختبار والعودة للمنصة"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
          <div className="text-xl font-bold tracking-wide">قياس</div>
        </div>

        <div className="flex items-center gap-3">
          <div className="font-mono text-sm sm:text-base tracking-wider">{currentDateStr}</div>
        </div>

        <div className="text-sm sm:text-base font-bold truncate max-w-[180px] sm:max-w-md">
          {examTitle || 'اختبارات القدرات'}
        </div>
      </header>

      {/* ================= الحاوية الرئيسية (main-container) ================= */}
      <div className="flex flex-col lg:flex-row gap-4 p-3.5 sm:p-4 max-w-[1400px] w-full mx-auto flex-1 items-start">
        {/* ================= الشريط الجانبي (sidebar: 280px) ================= */}
        <div className="w-full lg:w-[280px] shrink-0 flex flex-col gap-3">
          {/* Card 1: الوقت المتبقي */}
          <div
            className={`border rounded p-2.5 text-center shadow-xs ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
            }`}
          >
            <div className={`text-sm mb-1 font-bold ${isDarkMode ? 'text-slate-400' : 'text-[#666]'}`}>
              الوقت المتبقي
            </div>
            <div
              className={`text-[26px] font-bold font-mono tabular-nums ${
                isDarkMode ? 'text-sky-400' : 'text-[#2b73b6]'
              }`}
            >
              {isTimed ? formatTime(timeLeft) : 'تدريب حر'}
            </div>
          </div>

          {/* Card 2: بطاقة بيانات الطالب */}
          <div
            className={`border rounded p-2.5 text-center shadow-xs ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
            }`}
          >
            <div
              className={`flex flex-col gap-1.5 text-right text-[13px] p-2 rounded border ${
                isDarkMode
                  ? 'bg-slate-900/90 border-slate-800 text-slate-300'
                  : 'bg-[#fafafa] border-[#eee] text-[#333]'
              }`}
            >
              <div>
                <strong>اسم الطالب:</strong>{' '}
                <span className={`font-bold ${isDarkMode ? 'text-white' : 'text-[#111]'}`}>
                  {currentUser?.name || 'اسم الطالب هنا'}
                </span>
              </div>
              <div>
                <strong>رقم الهوية:</strong>{' '}
                <span className={`font-mono font-bold ${isDarkMode ? 'text-white' : 'text-[#111]'}`}>
                  {nationalId}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: معلومات القسم والشبكة الإحصائية والأسئلة والأزرار */}
          <div
            className={`border rounded p-2.5 text-center shadow-xs space-y-3 ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
            }`}
          >
            <div
              className={`text-[13px] font-bold border-b pb-1.5 text-right leading-relaxed ${
                isDarkMode ? 'border-slate-800 text-slate-200' : 'border-[#eee] text-[#333]'
              }`}
            >
              القسم الحالي: 1 / 1<br />
              مجموع الأسئلة: {safeQuestions.length}
            </div>

            {/* شبكة الإحصائيات (stats-grid) */}
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div>
                <div
                  className={`py-1 px-0.5 rounded text-sm font-bold border ${
                    isDarkMode
                      ? 'bg-slate-900 text-slate-200 border-slate-700'
                      : 'bg-white text-[#333] border-[#ccc]'
                  }`}
                >
                  {unvisitedCount}
                </div>
                <div
                  className={`text-[10px] mt-1 h-7 flex items-center justify-center leading-tight font-bold ${
                    isDarkMode ? 'text-slate-400' : 'text-[#333]'
                  }`}
                >
                  لم تتم زيارته
                </div>
              </div>
              <div>
                <div
                  data-preserve-colors="true"
                  className="py-1 px-0.5 rounded text-sm font-bold bg-[#4a90e2] text-white"
                >
                  {visitedCount}
                </div>
                <div
                  className={`text-[10px] mt-1 h-7 flex items-center justify-center leading-tight font-bold ${
                    isDarkMode ? 'text-slate-400' : 'text-[#333]'
                  }`}
                >
                  تمت زيارته
                </div>
              </div>
              <div>
                <div
                  data-preserve-colors="true"
                  className="py-1 px-0.5 rounded text-sm font-bold bg-[#2e7d32] text-white"
                >
                  {answeredCount}
                </div>
                <div
                  className={`text-[10px] mt-1 h-7 flex items-center justify-center leading-tight font-bold ${
                    isDarkMode ? 'text-slate-400' : 'text-[#333]'
                  }`}
                >
                  تمت الإجابة
                </div>
              </div>
              <div>
                <div
                  data-preserve-colors="true"
                  className="py-1 px-0.5 rounded text-sm font-bold bg-[#ff5722] text-white"
                >
                  {remainingCount}
                </div>
                <div
                  className={`text-[10px] mt-1 h-7 flex items-center justify-center leading-tight font-bold ${
                    isDarkMode ? 'text-slate-400' : 'text-[#333]'
                  }`}
                >
                  باقي من القسم
                </div>
              </div>
            </div>

            {/* شبكة أرقام الأسئلة (questions-grid: 6 أعمدة) */}
            <NimrQuestionNumberGrid
              totalQuestions={safeQuestions.length}
              currentIdx={currentIdx}
              selectedAnswers={selectedAnswers}
              visitedIndices={visitedIndices}
              markedForReview={markedForReview}
              isDarkMode={isDarkMode}
              onSelectIndex={setCurrentIdx}
            />

            {/* أزرار أسفل الشريط الجانبي (sidebar-actions: 2x2) */}
            <div
              className={`grid grid-cols-2 gap-2 mt-2 pt-2.5 border-t ${
                isDarkMode ? 'border-slate-800' : 'border-[#eee]'
              }`}
            >
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => setShowExamInstructionsModal(true)}
                className="py-2.5 px-1 rounded text-white font-bold cursor-pointer text-xs sm:text-[13px] bg-[#00a59a] hover:bg-[#008f85] transition"
              >
                تعليمات الاختبار
              </button>
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => setShowSectionModal(true)}
                className="py-2.5 px-1 rounded text-white font-bold cursor-pointer text-xs sm:text-[13px] bg-[#00a59a] hover:bg-[#008f85] transition"
              >
                تعليمات القسم
              </button>
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => setShowEquationsModal(true)}
                className="py-2.5 px-1 rounded text-white font-bold cursor-pointer text-xs sm:text-[13px] bg-[#00a59a] hover:bg-[#008f85] transition"
              >
                المعادلات
              </button>
              <button
                type="button"
                data-preserve-colors="true"
                onClick={() => setShowFinalReview(true)}
                className="py-2.5 px-1 rounded text-white font-bold cursor-pointer text-xs sm:text-[13px] bg-[#f44336] hover:bg-[#d32f2f] transition"
              >
                إنهاء الاختبار
              </button>
            </div>
          </div>
        </div>

        {/* ================= منطقة عرض السؤال وصورته (content-area) ================= */}
        <div
          className={`flex-1 border rounded p-4 sm:p-5 flex flex-col justify-between shadow-xs min-h-[580px] w-full ${
            isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#e0e0e0]'
          }`}
        >
          {/* Question Top Bar: Folder button + Pen/Whiteboard Tool right beside it */}
          <div
            className={`flex justify-between items-center border-b pb-2.5 mb-4 gap-2 flex-wrap ${
              isDarkMode ? 'border-slate-800' : 'border-[#eee]'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              {currentQCustomFolders.map((cf) => (
                <span
                  key={cf.id}
                  className={`text-[11px] px-2 py-0.5 rounded border font-bold ${
                    isDarkMode
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                  }`}
                >
                  📁 {cf.title}
                </span>
              ))}
              <button
                type="button"
                onClick={() => setShowFolderModalForQ(currentQ)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                    : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                }`}
                title="إضافة السؤال إلى مجلد أو حذفه منه"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-500" />
                <span>إدارة المجلدات</span>
              </button>

              {/* أداة القلم والسبورة بجانب زر إضافة السؤال لمجلد */}
              <ExamPenMenuButton
                activeMode={penMode}
                onSelectMode={setPenMode}
                variant="nimr"
                isDarkMode={isDarkMode}
              />
            </div>

            <div className={`text-lg font-bold ${isDarkMode ? 'text-slate-200' : 'text-[#444]'}`}>
              رقم السؤال {currentIdx + 1}
            </div>
          </div>

          {/* Interactive Question Stage (wrapped with relative so Canvas Overlay & Whiteboard work cleanly here without covering header bar) */}
          <div className="relative flex-1 flex flex-col justify-between min-h-[420px]">
            <ExamPenOverlay
              mode={penMode}
              questionKey={currentQ?.id || currentIdx}
              isDarkMode={isDarkMode}
              onClose={() => setPenMode(null)}
            />

            <div>
              {/* Question Text */}
              {currentQ.questionText && (
                <h3
                  className={`text-base sm:text-lg font-bold leading-relaxed mb-4 ${
                    isDarkMode ? 'text-slate-100' : 'text-[#333]'
                  }`}
                >
                  {currentQ.questionText}
                </h3>
              )}

              {/* مكان صورة السؤال المرفوعة */}
              {currentQ.imageUrl && (
                <div
                  className={`text-center my-4 p-2.5 border rounded-md relative group ${
                    isDarkMode ? 'bg-slate-900/80 border-slate-700' : 'bg-white border-[#e8e8e8]'
                  }`}
                >
                  <ExamQuestionImage
                    id="questionImage"
                    src={currentQ.imageUrl}
                    alt="صورة السؤال"
                    className="max-w-full max-h-[460px] mx-auto rounded object-contain cursor-pointer"
                    onClick={() => {
                      setZoomedImageUrl(currentQ.imageUrl || null);
                      setImageZoomScale(1);
                    }}
                  />
                  <button
                    type="button"
                    data-preserve-colors="true"
                    onClick={() => {
                      setZoomedImageUrl(currentQ.imageUrl || null);
                      setImageZoomScale(1);
                    }}
                    className="absolute top-2 left-2 px-2.5 py-1 rounded bg-black/75 hover:bg-black text-amber-300 text-xs font-bold flex items-center gap-1 shadow transition cursor-pointer"
                    title="تكبير صورة السؤال"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                    <span>تكبير 🔍</span>
                  </button>
                </div>
              )}

              {/* 4 Choices / Options */}
              <div className="space-y-2.5 my-4">
                {safeOptions.map((option, optIdx) => {
                  const isSelected = selectedAnswers[currentIdx] === optIdx;
                  const letter = optIdx === 0 ? 'أ' : optIdx === 1 ? 'ب' : optIdx === 2 ? 'ج' : 'د';

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => handleSelectOption(currentIdx, optIdx)}
                      className={`w-full text-right p-3.5 rounded border transition-all flex items-center justify-between text-sm md:text-base font-bold cursor-pointer ${
                        isSelected
                          ? isDarkMode
                            ? 'bg-teal-500/20 border-teal-400 text-teal-200 ring-2 ring-teal-400/50'
                            : 'bg-[#00a59a]/10 border-[#00a59a] text-[#00796b] ring-2 ring-[#00a59a]'
                          : isDarkMode
                          ? 'bg-slate-900/70 hover:bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-[#fafafa] hover:bg-[#f0f9f8] border-[#e0e0e0] text-[#333]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          data-preserve-colors={isSelected ? 'true' : undefined}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                            isSelected
                              ? 'bg-[#00a59a] text-white'
                              : isDarkMode
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-[#eee] text-[#555]'
                          }`}
                        >
                          {letter}
                        </span>
                        <span>{option}</span>
                      </div>
                      {isSelected && (
                        <div
                          data-preserve-colors="true"
                          className="w-5 h-5 rounded-full bg-[#00a59a] text-white flex items-center justify-center shrink-0"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* أسفل محتوى السؤال والأزرار (content-footer) */}
            <div
              className={`flex justify-between items-center border-t pt-4 mt-4 gap-2 flex-wrap ${
                isDarkMode ? 'border-slate-800' : 'border-[#eee]'
              }`}
            >
              <label
                className={`flex items-center gap-2 text-sm cursor-pointer select-none ${
                  isDarkMode ? 'text-slate-300' : 'text-[#555]'
                }`}
              >
                <input
                  type="checkbox"
                  id="reviewCheck"
                  checked={!!markedForReview[currentIdx]}
                  onChange={(e) =>
                    setMarkedForReview((prev) => ({
                      ...prev,
                      [currentIdx]: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 text-[#00a59a] rounded border-gray-300 focus:ring-[#00a59a] cursor-pointer"
                />
                <span>تمييز السؤال للمراجعة</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className={`px-4 py-2 rounded text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer border ${
                    isDarkMode
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                      : 'bg-[#f0f0f0] hover:bg-[#e4e4e4] text-[#444] border-[#ddd]'
                  }`}
                >
                  السابق
                </button>

                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => {
                    if (currentIdx < safeQuestions.length - 1) {
                      setCurrentIdx(currentIdx + 1);
                    } else {
                      setShowFinalReview(true);
                    }
                  }}
                  className="bg-[#00a59a] hover:bg-[#008f85] text-white border-none py-2.5 px-6 rounded-md text-base font-bold cursor-pointer transition shadow-sm"
                >
                  {currentIdx < safeQuestions.length - 1 ? 'حفظ والتالي' : 'إنهاء ومراجعة الاختبار ✓'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
