import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  ZoomIn,
  FolderPlus,
  Type,
  Flag,
  FileText,
  RefreshCw,
  Sun,
  Moon,
} from 'lucide-react';
import { BaseExamSystemProps } from './examSystemTypes';
import { ExamQuestionImage, extractQuestionImageUrl } from '../../utils/examImagePack';
import { ExamPenMenuButton, ExamPenOverlay, ExamPenMode } from '../ExamPenOverlay';

export const BlueExamSystem: React.FC<BaseExamSystemProps> = ({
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
  currentUser,
  examTitle,
  handleRequestExit,
  finishTest,
  setShowFolderModalForQ,
  currentQCustomFolders,
  setZoomedImageUrl,
  setImageZoomScale,
  setShowExamInstructionsModal,
  setShowEquationsModal,
  isDarkMode = false,
  onToggleDarkMode,
  onCycleExamSystem,
}) => {
  const currentQ = safeQuestions[currentIdx] || safeQuestions[safeQuestions.length - 1] || safeQuestions[0];
  const safeOptions = Array.isArray(currentQ?.options) && currentQ.options.length > 0
    ? currentQ.options
    : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];

  // Font size control toggled by "خط عادي / كبير" button
  const [fontSizeMode, setFontSizeMode] = useState<'normal' | 'large'>('normal');

  // Final review screen state inside BlueExamSystem
  const [showFinalReview, setShowFinalReview] = useState(false);
  const [showConfirmFinishModal, setShowConfirmFinishModal] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(true);
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [reviewToast, setReviewToast] = useState<string | null>(null);
  const [penMode, setPenMode] = useState<ExamPenMode>(null);

  const toggleFontSize = () => {
    setFontSizeMode((prev) => (prev === 'normal' ? 'large' : 'normal'));
  };

  const isCurrentMarked = !!markedForReview[currentIdx];

  const toggleMarkForReview = () => {
    setMarkedForReview((prev) => ({
      ...prev,
      [currentIdx]: !prev[currentIdx],
    }));
  };

  const unansweredCount = useMemo(
    () =>
      safeQuestions.reduce((count, _, idx) => {
        return selectedAnswers[idx] === undefined ? count + 1 : count;
      }, 0),
    [safeQuestions, selectedAnswers]
  );

  const handleReviewIncomplete = () => {
    const firstUnanswered = safeQuestions.findIndex((_, idx) => selectedAnswers[idx] === undefined);
    if (firstUnanswered !== -1) {
      setCurrentIdx(firstUnanswered);
      setShowFinalReview(false);
    } else {
      setReviewToast('🎉 رائع! جميع الأسئلة مكتملة ومجاب عليها بالكامل');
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
      setReviewToast('📌 لا توجد أسئلة مميزة بعلامة للمراجعة حالياً');
      setTimeout(() => setReviewToast(null), 3500);
    }
  };

  // ================= صفحة المراجعة النهائية - النظام الأزرق المطابقة للتصميم =================
  if (showFinalReview) {
    return (
      <div
        data-exam-root="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`w-screen h-screen flex flex-col overflow-hidden select-none transition-colors ${
          isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-[#f4f6f8] text-[#333]'
        }`}
        dir="rtl"
        style={{ fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif" }}
      >
        {/* الشريط العلوي */}
        <header
          data-preserve-colors="true"
          className={`text-white flex flex-wrap sm:flex-nowrap justify-between items-center gap-2 px-3 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-[15px] font-bold shrink-0 shadow-md ${
            isDarkMode ? 'bg-[#0f354f] border-b border-sky-500/30' : 'bg-[#1b4f72]'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <span className="truncate">{examTitle || 'اختبار القدرات العامة - القسم العلمي'} - سري جداً</span>
            <button
              type="button"
              onClick={() => setShowFinalReview(false)}
              className="text-[11px] sm:text-xs bg-white/15 hover:bg-white/25 text-white px-2 sm:px-2.5 py-1 rounded transition cursor-pointer border border-white/25 shrink-0 whitespace-nowrap"
              title="متابعة حل الاختبار"
            >
              متابعة الحل ←
            </button>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 font-mono shrink-0 text-xs sm:text-[15px]">
            <span>{isTimed ? formatTime(timeLeft) : 'حر'}</span>
            <span className="hidden xs:inline sm:inline">⏱ الوقت المتبقي</span>
            <span className="xs:hidden sm:hidden">⏱</span>
          </div>
        </header>

        {/* المحتوى الرئيسي */}
        <div
          className={`flex-1 p-3 sm:p-5 overflow-y-auto flex flex-col gap-3.5 sm:gap-5 ${
            isDarkMode ? 'bg-[#0b1120]' : 'bg-[#f4f6f8]'
          }`}
        >
          {/* صندوق الإرشادات */}
          <div
            className={`border rounded-[4px] shadow-sm ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#dcdcdc]'
            }`}
          >
            <div
              data-preserve-colors="true"
              onClick={() => setIsInstructionsOpen(!isInstructionsOpen)}
              className={`text-white px-4 py-2.5 font-bold flex items-center justify-between cursor-pointer select-none ${
                isDarkMode ? 'bg-[#0f354f]' : 'bg-[#1b4f72]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{isInstructionsOpen ? '⊟' : '⊞'}</span>
                <span>إرشادات</span>
              </span>
              <span className="text-xs font-normal opacity-80">
                {isInstructionsOpen ? 'طي الإرشادات' : 'عرض الإرشادات'}
              </span>
            </div>
            {isInstructionsOpen && (
              <div className={`p-4 sm:px-5 text-sm leading-[1.8] ${isDarkMode ? 'text-slate-300' : 'text-[#444]'}`}>
                فيما يلي ملخص لإجاباتك يمكنك مراجعة أسئلتك بثلاث (3) طرق مختلفة
                <br />
                الأزرار الموجودة في الركن السفلي الأيسر تطابق هذه الخيارات :
                <ol className="mr-5 mt-1.5 space-y-1 list-decimal">
                  <li>قم بمراجعة كل أسئلتك وإجاباتك.</li>
                  <li>قم بمراجعة الأسئلة غير المكتملة.</li>
                  <li>قم بمراجعة الأسئلة المميزة بعلامة للمراجعة (انقر فوق الرمز تمييز لتغيير العلامة الخاصة بحالة المراجعة).</li>
                </ol>
                <div
                  className={`mt-2 text-xs font-semibold p-2 rounded border ${
                    isDarkMode
                      ? 'text-sky-300 bg-sky-500/10 border-sky-500/30'
                      : 'text-[#1b4f72] bg-blue-50/70 border-blue-100'
                  }`}
                >
                  💡 يمكنك أيضاً النقر فوق أي سؤال في الجدول أدناه لربطه مباشرة بموقعه في الاختبار واستكمال الإجابة.
                </div>
              </div>
            )}
          </div>

          {/* صندوق القسم الأول */}
          <div
            className={`border rounded-[4px] shadow-sm ${
              isDarkMode ? 'bg-[#111827] border-slate-800' : 'bg-white border-[#dcdcdc]'
            }`}
          >
            <div
              data-preserve-colors="true"
              onClick={() => setIsSectionOpen(!isSectionOpen)}
              className={`text-white px-4 py-2.5 font-bold flex justify-between items-center cursor-pointer select-none ${
                isDarkMode ? 'bg-[#0f354f]' : 'bg-[#1b4f72]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{isSectionOpen ? '⊟' : '⊞'}</span>
                <span>القسم الأول</span>
              </span>
              <span className="text-sm font-normal">
                ({unansweredCount} غير مرئي/غير مكتمل)
              </span>
            </div>

            {isSectionOpen && (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 border-t ${
                  isDarkMode ? 'border-slate-800' : 'border-[#e0e0e0]'
                }`}
              >
                {safeQuestions.map((_, idx) => {
                  const isAnswered = selectedAnswers[idx] !== undefined;
                  const isFlagged = !!markedForReview[idx];

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowFinalReview(false);
                      }}
                      className={`raad-card-interactive p-3.5 sm:px-5 border-l border-b flex justify-between items-center cursor-pointer select-none group ${
                        isDarkMode
                          ? 'bg-[#111827] border-slate-800 hover:bg-slate-800/80'
                          : 'bg-white border-[#e0e0e0] hover:bg-[#f8f9fa]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-[15px] font-medium ${
                            isDarkMode
                              ? 'text-slate-100 group-hover:text-sky-300'
                              : 'text-[#2c3e50] group-hover:text-[#1b4f72]'
                          }`}
                        >
                          السؤال {idx + 1}
                        </span>
                        {isAnswered ? (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                              isDarkMode
                                ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                                : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            }`}
                          >
                            مكتمل ✓
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                              isDarkMode
                                ? 'text-rose-300 bg-rose-500/15 border-rose-500/35'
                                : 'text-rose-700 bg-rose-50 border-rose-200'
                            }`}
                          >
                            غير مكتمل
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-base transition ${
                          isFlagged
                            ? isDarkMode
                              ? 'text-amber-400 font-black scale-125'
                              : 'text-[#1b4f72] font-black scale-125'
                            : isDarkMode
                            ? 'text-slate-600'
                            : 'text-[#bdc3c7]'
                        }`}
                        title={isFlagged ? 'السؤال مميز بعلامة للمراجعة' : 'غير مميز'}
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

        {/* الشريط السفلي (أزرار المراجعة والإنهاء) */}
        <footer
          data-preserve-colors="true"
          data-no-hover-scale="true"
          className={`text-white grid grid-cols-2 sm:flex sm:justify-end sm:items-center p-0 sm:h-[55px] min-h-[52px] shrink-0 shadow-inner ${
            isDarkMode ? 'bg-[#0f354f] border-t border-sky-500/30' : 'bg-[#1b4f72]'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowConfirmFinishModal(true)}
            className="bg-[#1b4f72] hover:bg-[#0f354f] text-white border-b border-l sm:border-b-0 sm:border-r border-white/20 py-2.5 sm:py-0 sm:h-full px-2.5 sm:px-6 text-xs sm:text-[15px] font-bold cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap"
          >
            <span>⚑ انهاء المراجعة</span>
          </button>
          <button
            type="button"
            onClick={handleReviewIncomplete}
            className="bg-[#154360] hover:bg-[#0f354f] text-white border-b sm:border-b-0 sm:border-r border-white/20 py-2.5 sm:py-0 sm:h-full px-2.5 sm:px-6 text-xs sm:text-[15px] font-bold cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap"
          >
            <span>✕ مراجعة الغير مكتمل</span>
          </button>
          <button
            type="button"
            onClick={handleReviewAll}
            className="bg-[#154360] hover:bg-[#0f354f] text-white border-l sm:border-r border-white/20 py-2.5 sm:py-0 sm:h-full px-2.5 sm:px-6 text-xs sm:text-[15px] font-bold cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap"
          >
            <span>📋 مراجعة الكل</span>
          </button>
          <button
            type="button"
            onClick={handleReviewMarked}
            className="bg-[#154360] hover:bg-[#0f354f] text-white sm:border-r border-white/20 py-2.5 sm:py-0 sm:h-full px-2.5 sm:px-6 text-xs sm:text-[15px] font-bold cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 transition whitespace-nowrap"
          >
            <span>⚑ المميز بعلامة</span>
          </button>
        </footer>

        {/* إشعار عائم Toast */}
        {reviewToast && (
          <div
            data-preserve-colors="true"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#1b4f72] text-white px-6 py-2.5 rounded-full shadow-2xl text-sm font-bold border border-white/30 animate-bounce"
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
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
              dir="rtl"
            >
              <div
                data-preserve-colors="true"
                className="bg-[#1b4f72] text-white px-5 py-3 font-bold text-base flex justify-between items-center"
              >
                <span>تأكيد إنهاء الاختبار وتسليمه</span>
                <button
                  type="button"
                  onClick={() => setShowConfirmFinishModal(false)}
                  className="text-white hover:text-red-200 text-lg font-bold"
                >
                  ✕
                </button>
              </div>
              <div className="p-6 space-y-4">
                {unansweredCount > 0 ? (
                  <div
                    className={`p-4 border rounded text-sm leading-relaxed ${
                      isDarkMode
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    ⚠️ <strong>تنبيه هام:</strong> لديك <strong>{unansweredCount}</strong> أسئلة غير مكتملة (لم تقم بالإجابة عليها).
                    <p className={`mt-2 text-xs ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                      هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار نهائياً؟
                    </p>
                  </div>
                ) : (
                  <p className={`text-sm font-semibold leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                    لقد قمت بالإجابة على جميع الأسئلة ({safeQuestions.length} سؤالاً).
                    <br />
                    هل أنت متأكد من إنهاء المراجعة وتسليم الاختبار والاطلاع على النتيجة النهائية؟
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
                    className={`px-5 py-2 rounded text-sm font-bold transition ${
                      isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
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
                    className="px-6 py-2 rounded bg-[#1b4f72] hover:bg-[#154360] text-white text-sm font-bold transition shadow"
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
      className={`w-screen h-screen flex justify-center items-center overflow-hidden select-none transition-colors ${
        isDarkMode ? 'bg-[#0b1120] text-slate-100' : 'bg-white text-slate-900'
      }`}
      dir="rtl"
    >
      {/* Container Interface */}
      <div
        className={`w-full h-full flex flex-col overflow-hidden ${
          isDarkMode ? 'bg-[#0f172a]' : 'bg-white'
        }`}
      >
        {/* ================= 1. الشريط العلوي الرئيسي (Top Navigation Bar) ================= */}
        <header
          data-preserve-colors="true"
          className={`text-white flex justify-between items-center gap-2 px-2.5 sm:px-4 h-12 shrink-0 border-b border-white/20 select-none ${
            isDarkMode ? 'bg-[#0f354f]' : 'bg-[#005A8C]'
          }`}
        >
          {/* Top Left: Timer & Question Counter */}
          <div className="flex items-center gap-2.5 sm:gap-5 text-xs sm:text-[15px] font-medium shrink-0">
            {/* Timer */}
            <div className="flex items-center gap-1 sm:gap-1.5 font-mono">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white shrink-0 sm:w-[18px] sm:h-[18px]">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
              <span>{isTimed ? <><span className="hidden sm:inline">الوقت المتبقي </span>{formatTime(timeLeft)}</> : 'حر 🎯'}</span>
            </div>

            {/* Question Counter */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="hidden sm:block text-white">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
                <line x1="8" y1="21" x2="16" y2="21"></line>
                <line x1="12" y1="17" x2="12" y2="21"></line>
              </svg>
              <span>
                {currentIdx + 1} من {safeQuestions.length}
                {currentQ?.section ? ` · ${currentQ.section}` : ''}
                {currentQ?.sourceTitle ? ` · ${currentQ.sourceTitle}` : ''}
              </span>
            </div>
          </div>

          {/* Top Right: Lightning Icon & Exam/Course Title */}
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-base font-medium truncate max-w-[52%] sm:max-w-[55%]">
            <span className="text-[#ffeb3b] text-base sm:text-lg font-bold shrink-0">⚡</span>
            <span className="truncate">
              {examTitle || 'محاكي الأقسام - النظام الأزرق'}
              {currentUser?.name ? ` - ${currentUser.name}` : ''}
            </span>
          </div>
        </header>

        {/* ================= 2. شريط الخيارات والأدوات الفرعي (Action Control Bar) ================= */}
        <div
          data-preserve-colors="true"
          data-no-hover-scale="true"
          className={`border-t border-white/20 flex items-center h-[40px] sm:h-[38px] px-1 sm:px-2 shrink-0 select-none overflow-x-auto text-xs sm:text-sm ${
            isDarkMode ? 'bg-[#0c2d44]' : 'bg-[#005A8C]'
          }`}
        >
          {/* زر تمييز السؤال للمراجعة */}
          <button
            type="button"
            onClick={toggleMarkForReview}
            className={`h-full px-4 flex items-center gap-2 text-white text-sm cursor-pointer border-l border-white/30 transition hover:bg-white/10 whitespace-nowrap shrink-0 ${
              isCurrentMarked ? 'bg-[#ffeb3b]/25 text-[#ffeb3b] font-bold' : ''
            }`}
            title="تمييز السؤال للمراجعة"
          >
            <Flag className={`w-4 h-4 ${isCurrentMarked ? 'text-[#ffeb3b] fill-[#ffeb3b]' : 'text-white'}`} />
            <span>{isCurrentMarked ? 'السؤال مميز للمراجعة ✓' : 'تمييز السؤال للمراجعة'}</span>
          </button>

          {/* زر تغيير حجم الخط (خط عادي / خط كبير) */}
          <button
            type="button"
            onClick={toggleFontSize}
            className="h-full px-4 flex items-center gap-2 text-white text-sm cursor-pointer border-l border-white/30 transition hover:bg-white/10 whitespace-nowrap shrink-0"
            title="تبديل حجم الخط"
          >
            <Type className="w-4 h-4 text-white" />
            <span>{fontSizeMode === 'normal' ? 'خط عادي' : 'خط كبير'}</span>
          </button>

          {/* إضافة السؤال لمجلد مخصص */}
          <button
            type="button"
            onClick={() => setShowFolderModalForQ(currentQ)}
            className="h-full px-4 flex items-center gap-2 text-white text-sm cursor-pointer border-l border-white/30 transition hover:bg-white/10 whitespace-nowrap shrink-0"
            title="حفظ في مجلد مخصص"
          >
            <FolderPlus className="w-4 h-4 text-white" />
            <span>
              {currentQCustomFolders.length > 0
                ? `في (${currentQCustomFolders.length}) مجلدات`
                : 'حفظ في مجلد'}
            </span>
          </button>

          {/* زر تبديل نظام الاختبار الدائري (أيقونة فقط) */}
          {onCycleExamSystem && (
            <button
              type="button"
              onClick={onCycleExamSystem}
              className="group h-full px-3 flex items-center justify-center text-white cursor-pointer border-l border-white/30 transition hover:bg-white/15 shrink-0"
              title="تبديل نظام الاختبار"
              aria-label="تبديل نظام الاختبار"
            >
              <RefreshCw className="w-4 h-4 text-[#ffeb3b] transition-transform duration-300 group-hover:rotate-180" />
            </button>
          )}

          {/* زر تبديل الوضع الليلي / النهاري المصغر داخل الاختبار */}
          {onToggleDarkMode && (
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="h-full px-2.5 flex items-center justify-center text-white cursor-pointer border-l border-white/30 transition hover:bg-white/15 shrink-0"
              title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
              aria-label={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
            >
              {isDarkMode ? (
                <Sun className="w-4 h-4 text-[#ffeb3b]" />
              ) : (
                <Moon className="w-4 h-4 text-white" />
              )}
            </button>
          )}

          {/* أداة القلم والسبورة بجانب زر حفظ في مجلد */}
          <ExamPenMenuButton
            activeMode={penMode}
            onSelectMode={setPenMode}
            variant="blue"
            isDarkMode={isDarkMode}
          />

          {/* زر التعليمات */}
          <button
            type="button"
            onClick={() => setShowExamInstructionsModal(true)}
            className="h-full px-4 flex items-center gap-2 text-white text-sm cursor-pointer border-l border-white/30 transition hover:bg-white/10 whitespace-nowrap shrink-0"
            title="تعليمات الاختبار"
          >
            <FileText className="w-4 h-4 text-white" />
            <span>التعليمات</span>
          </button>

          {/* زر إنهاء الاختبار والانتقال للمراجعة */}
          <button
            type="button"
            onClick={() => setShowFinalReview(true)}
            className="h-full px-4 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#ffeb3b] hover:bg-white/10 transition cursor-pointer border-l border-white/30 whitespace-nowrap shrink-0"
            title="إنهاء الاختبار والانتقال لصفحة المراجعة النهائية"
          >
            <Flag className="w-3.5 h-3.5 fill-[#ffeb3b]" />
            <span>إنهاء الاختبار</span>
          </button>

          {/* زر الخروج السريع في أقصى اليسار */}
          <div className="mr-auto flex items-center shrink-0">
            <button
              type="button"
              onClick={handleRequestExit}
              className="h-full px-3 py-1 flex items-center gap-1.5 text-xs text-white/90 hover:text-white hover:bg-white/10 rounded transition cursor-pointer whitespace-nowrap"
              title="خروج من الاختبار"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>

        {/* ================= 3. منطقة عرض السؤال والتقسيم (Main Content Layout: Split Screen) ================= */}
        <main
          className={`relative flex flex-1 min-h-0 overflow-hidden ${
            isDarkMode ? 'bg-[#111827]' : 'bg-white'
          }`}
        >
          {/* الجزء الأيمن (السؤال والخيارات — يتمدد لكامل الصفحة عند الكتابة على الصفحة أو السبورة) */}
          <section
            className={`${
              penMode ? 'w-full' : 'w-full md:w-1/2'
            } p-4 sm:p-8 lg:px-12 lg:py-8 flex flex-col overflow-y-auto transition-all ${
              isDarkMode ? 'bg-[#111827]' : 'bg-white'
            }`}
          >
            <ExamPenOverlay
              mode={penMode}
              questionKey={currentQ?.id || currentIdx}
              isDarkMode={isDarkMode}
              onClose={() => setPenMode(null)}
            >
              {/* نص السؤال */}
              {currentQ.questionText && (
                <h2
                  className={`font-bold mb-5 sm:mb-7 leading-relaxed ${
                    isDarkMode ? 'text-sky-300' : 'text-[#4a148c]'
                  } ${
                    penMode === 'overlay' || fontSizeMode === 'large'
                      ? 'text-xl sm:text-3xl'
                      : 'text-lg sm:text-[22px]'
                  }`}
                >
                  {currentQ.questionText}
                </h2>
              )}

              {/* في حال وجود صورة للسؤال */}
              {(() => {
                const currentImageUrl = extractQuestionImageUrl(currentQ);
                if (currentImageUrl) {
                  return (
                    <div
                      className={`mb-6 border rounded-lg relative group transition-all ${
                        penMode === 'overlay' ? 'p-3 sm:p-5 max-w-4xl w-full mx-auto' : 'p-2 max-w-md'
                      } ${
                        isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <ExamQuestionImage
                        key={`${currentQ.id || currentIdx}::${currentImageUrl}`}
                        src={currentImageUrl}
                        alt="صورة السؤال"
                        className={`mx-auto rounded object-contain cursor-pointer transition hover:opacity-95 ${
                          penMode === 'overlay'
                            ? 'w-full max-h-[440px] sm:max-h-[560px]'
                            : 'max-h-60'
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
                        className="absolute top-2 left-2 px-2.5 py-1 rounded bg-[#005A8C] text-white text-xs font-bold flex items-center gap-1 shadow cursor-pointer"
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
                      className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                        isDarkMode
                          ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      الصورة المرفقة لهذا السؤال غير محفوظة في بياناته الحالية — يرجى إبلاغ مشرف المنصة لإعادة إرفاقها.
                    </div>
                  );
                }
                return null;
              })()}

              {/* قائمة الخيارات (Options List) */}
              <div className="flex flex-col gap-3.5 sm:gap-4">
                {safeOptions.map((option, optIdx) => {
                  const isSelected = selectedAnswers[currentIdx] === optIdx;

                  return (
                    <label
                      key={optIdx}
                      onClick={() => handleSelectOption(currentIdx, optIdx)}
                      className={`raad-option-interactive rounded-xl px-4 py-3 border flex items-center justify-between cursor-pointer select-none ${
                        isSelected
                          ? isDarkMode
                            ? 'bg-sky-950/40 border-sky-400 text-slate-100'
                            : 'bg-[#f0f8ff] border-[#005A8C] text-[#2c2c2c]'
                          : isDarkMode
                          ? 'bg-slate-900/60 border-slate-800 text-slate-100'
                          : 'bg-white border-slate-200 text-[#2c2c2c]'
                      } ${
                        fontSizeMode === 'large' ? 'text-xl sm:text-2xl' : 'text-lg sm:text-[20px]'
                      }`}
                    >
                      <span
                        className={`leading-relaxed ${
                          isSelected
                            ? isDarkMode
                              ? 'font-bold text-sky-300'
                              : 'font-bold text-[#005A8C]'
                            : 'font-normal'
                        }`}
                      >
                        {option}
                      </span>
                      <input
                        type="radio"
                        name={`quiz-option-${currentIdx}`}
                        checked={isSelected}
                        onChange={() => handleSelectOption(currentIdx, optIdx)}
                        className="w-5 h-5 accent-[#005A8C] cursor-pointer shrink-0 mr-3"
                      />
                    </label>
                  );
                })}
              </div>
            </ExamPenOverlay>
          </section>

          {/* الجزء الأيسر (فارغ مع الفاصل الأزرق #005A8C / #1b4f72 — يُخفى عند توسيع الصفحة للكتابة) */}
          {!penMode && (
            <section
              className={`hidden md:block w-1/2 border-r-[12px] ${
                isDarkMode ? 'bg-[#0f172a] border-[#1b4f72]' : 'bg-white border-[#005A8C]'
              }`}
            />
          )}
        </main>

        {/* ================= 4. الشريط السفلي للتنقل (Bottom Control Bar) ================= */}
        <footer
          data-preserve-colors="true"
          data-no-hover-scale="true"
          className={`min-h-[46px] sm:h-[42px] flex justify-between items-center shrink-0 select-none px-0 ${
            isDarkMode ? 'bg-[#0f354f] border-t border-sky-500/25' : 'bg-[#005A8C]'
          }`}
        >
          {/* زر المعادلات وإنهاء الاختبار في اليمين */}
          <div className="flex items-center h-full">
            <button
              type="button"
              onClick={() => setShowEquationsModal(true)}
              className="bg-transparent border-none text-white h-full px-2.5 sm:px-5 text-xs sm:text-base font-bold flex items-center gap-1 sm:gap-2 cursor-pointer border-l border-white/30 hover:bg-white/10 transition whitespace-nowrap"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="sm:w-[18px] sm:h-[18px] shrink-0">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
              <span>المعادلات</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFinalReview(true)}
              className="bg-transparent border-none text-[#ffeb3b] hover:bg-white/10 h-full px-2.5 sm:px-4 text-xs sm:text-sm font-bold flex items-center gap-1 sm:gap-1.5 cursor-pointer border-l border-white/30 transition whitespace-nowrap"
              title="إنهاء الاختبار والانتقال للمراجعة النهائية"
            >
              <Flag className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#ffeb3b] shrink-0" />
              <span>إنهاء<span className="hidden sm:inline"> الاختبار</span></span>
            </button>
          </div>

          {/* زر السابق والتالي / إنهاء ومراجعة الاختبار في اليسار */}
          <div className="flex items-center h-full">
            {currentIdx > 0 && (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="bg-transparent border-none text-white h-full px-2.5 sm:px-5 text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer border-r border-white/30 hover:bg-white/10 transition whitespace-nowrap"
              >
                <span>السابق →</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (currentIdx < safeQuestions.length - 1) {
                  setCurrentIdx(currentIdx + 1);
                } else {
                  setShowFinalReview(true);
                }
              }}
              className="bg-transparent border-none text-white h-full px-3 sm:px-6 text-xs sm:text-base font-bold flex items-center gap-1.5 cursor-pointer border-r border-white/30 hover:bg-white/10 transition whitespace-nowrap"
            >
              <span>{currentIdx < safeQuestions.length - 1 ? '← التالي' : 'إنهاء الاختبار ⚑'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
