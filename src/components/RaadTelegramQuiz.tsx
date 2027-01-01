import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  RotateCcw,
  Layers,
  Award,
  AlertCircle,
  Sparkles,
  BookOpen,
  ArrowRight,
  Timer,
  Eye,
  X,
  Heart,
  Share2,
} from 'lucide-react';
import { doc, getDoc, getDocFromCache, getDocFromServer } from 'firebase/firestore';
import { db, isQuotaExceededActive } from '../firebase';
import {
  ContentItem,
  ExamQuestion,
  ResourceItem,
  SectionItem,
  StudentUser,
} from '../types';
import {
  doesQuestionNeedImageCheck,
  ExamQuestionImage,
  extractQuestionImageUrl,
  isEphemeralDiskImageUrl,
  isLocalOnlyExamImagePackUrl,
  normalizeExamQuestionsList,
  prewarmExamImagePacks,
} from '../utils/examImagePack';
import { loadCachedContentItems, saveCatalogToCache } from '../utils/firestoreCache';
import { transferMistakeImmediately } from '../mistakesService';

interface RaadTelegramQuizProps {
  currentUser: StudentUser;
  isDarkMode: boolean;
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
  courseId?: string;
  onBackToFeatures: () => void;
  directExam?: ContentItem | null;
  onDirectExit?: () => void;
}

type QuizPhase = 'picker' | 'running' | 'finished';

interface QuizAnswerRecord {
  questionIndex: number;
  question: ExamQuestion;
  chosenIndex: number | null; // null if timed out
  correctIndex: number;
  isCorrect: boolean;
  timedOut: boolean;
  spentSeconds: number;
}

const QUESTION_DURATION_SECONDS = 20;
const ARABIC_OPTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

const TelegramPlaneIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
  </svg>
);

export const RaadTelegramQuiz: React.FC<RaadTelegramQuizProps> = ({
  currentUser,
  isDarkMode,
  sections,
  resources,
  contentItems,
  courseId,
  onBackToFeatures,
  directExam = null,
  onDirectExit,
}) => {
  const [phase, setPhase] = useState<QuizPhase>('picker');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedResourceFilter, setSelectedResourceFilter] = useState<string>('all');
  const [loadingExamId, setLoadingExamId] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string>('');

  // Active quiz state
  const [activeExamTitle, setActiveExamTitle] = useState<string>('');
  const [activeExamId, setActiveExamId] = useState<string>('');
  const [quizQuestions, setQuizQuestions] = useState<ExamQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(QUESTION_DURATION_SECONDS * 1000);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasTimedOutCurrent, setHasTimedOutCurrent] = useState<boolean>(false);
  const [answerRecords, setAnswerRecords] = useState<QuizAnswerRecord[]>([]);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [likedQuestionIndices, setLikedQuestionIndices] = useState<Record<number, boolean>>({});
  const [copiedQuestionNotice, setCopiedQuestionNotice] = useState<boolean>(false);
  const [questionClockLabel, setQuestionClockLabel] = useState<string>(() => {
    try {
      return new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'الآن';
    }
  });

  // Refs to prevent double-resolution or stale timers on rapid taps
  const resolvedCurrentRef = useRef<boolean>(false);
  const questionStartMsRef = useRef<number>(Date.now());
  const countdownTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const checkedRemoteIdsRef = useRef<Set<string>>(new Set());
  const autoLaunchedDirectRef = useRef<string | null>(null);

  const clearTimers = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  // Lookup maps for section/resource labels
  const resourceMap = useMemo(() => {
    const map = new Map<string, ResourceItem>();
    for (const r of resources) {
      if (r?.id) map.set(r.id, r);
    }
    return map;
  }, [resources]);

  const sectionMap = useMemo(() => {
    const map = new Map<string, SectionItem>();
    for (const s of sections) {
      if (s?.id) map.set(s.id, s);
    }
    return map;
  }, [sections]);

  // All non-external exams available on the platform
  const allPlatformExams = useMemo(() => {
    return contentItems
      .filter((item) => item.type === 'exam' && !item.isExternal)
      .sort((a, b) => {
        const resA = resourceMap.get(a.resourceId);
        const resB = resourceMap.get(b.resourceId);
        const secA = resA ? sectionMap.get(resA.sectionId) : undefined;
        const secB = resB ? sectionMap.get(resB.sectionId) : undefined;
        const secOrdDiff = (secA?.order ?? 999) - (secB?.order ?? 999);
        if (secOrdDiff !== 0) return secOrdDiff;
        const resOrdDiff = (resA?.order ?? 999) - (resB?.order ?? 999);
        if (resOrdDiff !== 0) return resOrdDiff;
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tA !== tB) return tA - tB;
        return (a.id || '').localeCompare(b.id || '');
      });
  }, [contentItems, resourceMap, sectionMap]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPlatformExams.filter((exam) => {
      if (selectedResourceFilter !== 'all' && exam.resourceId !== selectedResourceFilter) {
        return false;
      }
      if (!q) return true;
      const res = resourceMap.get(exam.resourceId);
      const sec = res ? sectionMap.get(res.sectionId) : undefined;
      return (
        exam.title.toLowerCase().includes(q) ||
        (res?.title || '').toLowerCase().includes(q) ||
        (sec?.title || '').toLowerCase().includes(q)
      );
    });
  }, [allPlatformExams, searchQuery, selectedResourceFilter, resourceMap, sectionMap]);

  const startQuizSession = useCallback(
    (exam: ContentItem, questions: ExamQuestion[]) => {
      clearTimers();
      resolvedCurrentRef.current = false;
      questionStartMsRef.current = Date.now();
      setActiveExamId(exam.id);
      setActiveExamTitle(exam.title);
      setQuizQuestions(questions);
      setCurrentIdx(0);
      setTimeLeftMs(QUESTION_DURATION_SECONDS * 1000);
      setSelectedOption(null);
      setHasTimedOutCurrent(false);
      setAnswerRecords([]);
      setZoomedImageUrl(null);
      setLikedQuestionIndices({});
      setCopiedQuestionNotice(false);
      try {
        setQuestionClockLabel(new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }));
      } catch {}
      setPhase('running');
    },
    [clearTimers]
  );

  // Resolve exam questions + prewarm images with zero unnecessary Firestore reads
  const handleLaunchExamQuiz = async (exam: ContentItem) => {
    if (loadingExamId) return;
    setLaunchError('');
    setLoadingExamId(exam.id);

    try {
      const countDurableImages = (qs: ExamQuestion[]) =>
        qs.reduce((acc, q) => {
          const u = extractQuestionImageUrl(q);
          return u && !isLocalOnlyExamImagePackUrl(u) && !isEphemeralDiskImageUrl(u) ? acc + 1 : acc;
        }, 0);

      const isSyntheticExam = exam.id.startsWith('raad_ai_') || exam.id.startsWith('diag_');
      let resolvedQs: ExamQuestion[] = Array.isArray(exam.questions)
        ? normalizeExamQuestionsList(exam.questions)
        : [];

      // Check local unified cache if in-memory questions empty or missing durable images
      if (!isSyntheticExam && (resolvedQs.length === 0 || countDurableImages(resolvedQs) === 0)) {
        const cachedMatch = loadCachedContentItems().find((i) => i.id === exam.id);
        if (cachedMatch && Array.isArray(cachedMatch.questions) && cachedMatch.questions.length > 0) {
          const cachedQs = normalizeExamQuestionsList(cachedMatch.questions);
          if (resolvedQs.length === 0 || countDurableImages(cachedQs) > countDurableImages(resolvedQs)) {
            resolvedQs = cachedQs;
          }
        }
      }

      // Check Firestore IndexedDB cache (0 reads)
      if (resolvedQs.length === 0) {
        try {
          const cachedSnap = await getDocFromCache(doc(db, 'content_items', exam.id));
          if (cachedSnap.exists()) {
            const data = cachedSnap.data();
            if (Array.isArray(data?.questions) && data.questions.length > 0) {
              resolvedQs = normalizeExamQuestionsList(data.questions);
            }
          }
        } catch {}
      }

      let packsHealthy = true;
      if (resolvedQs.length > 0) {
        packsHealthy = await Promise.race([
          prewarmExamImagePacks(resolvedQs),
          new Promise<boolean>((resolve) => window.setTimeout(() => resolve(true), 450)),
        ]);
      }

      // On-demand single server fetch ONLY when local questions empty or image repair needed
      const needsRemoteCheck =
        resolvedQs.length === 0 ||
        !packsHealthy ||
        resolvedQs.some((q) => doesQuestionNeedImageCheck(q));

      const isSynth = exam.id.startsWith('raad_ai_') || exam.id.startsWith('diag_');
      if (
        !isSynth &&
        needsRemoteCheck &&
        !checkedRemoteIdsRef.current.has(exam.id) &&
        !isQuotaExceededActive()
      ) {
        checkedRemoteIdsRef.current.add(exam.id);
        try {
          const itemRef = doc(db, 'content_items', exam.id);
          const snap = await Promise.race([
            getDocFromServer(itemRef).catch(() => getDoc(itemRef)),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2800)),
          ]);
          if (snap && snap.exists()) {
            const data = snap.data();
            if (Array.isArray(data?.questions) && data.questions.length > 0) {
              resolvedQs = normalizeExamQuestionsList(data.questions);
              void prewarmExamImagePacks(resolvedQs);
              // Persist hydrated questions back into local catalog cache
              const nextCached = loadCachedContentItems().map((it) =>
                it.id === exam.id ? { ...it, questions: resolvedQs } : it
              );
              saveCatalogToCache({ contentItems: nextCached }, { emit: false, markSynced: false });
            }
          }
        } catch {}
      }

      if (resolvedQs.length === 0) {
        setLaunchError(`لا توجد أسئلة مضافة حالياً داخل اختبار "${exam.title}".`);
        setLoadingExamId(null);
        return;
      }

      // Continue background image prewarm across remaining questions while student answers first question
      void prewarmExamImagePacks(resolvedQs);
      startQuizSession(exam, resolvedQs);
    } finally {
      setLoadingExamId(null);
    }
  };

  useEffect(() => {
    if (!directExam) return;
    if (autoLaunchedDirectRef.current === directExam.id) return;
    autoLaunchedDirectRef.current = directExam.id;
    void handleLaunchExamQuiz(directExam);
  }, [directExam]);

  // Resolve current question (either student clicked an option OR 20s countdown hit 0)
  const resolveCurrentQuestion = useCallback(
    (chosenIndex: number | null, timedOut: boolean) => {
      if (resolvedCurrentRef.current) return;
      const q = quizQuestions[currentIdx];
      if (!q) return;

      resolvedCurrentRef.current = true;
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }

      const elapsedSec = timedOut
        ? QUESTION_DURATION_SECONDS
        : Math.min(
            QUESTION_DURATION_SECONDS,
            Math.max(1, Math.round((Date.now() - questionStartMsRef.current) / 1000))
          );

      const correctIndex = typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : 0;
      const isCorrect = !timedOut && chosenIndex !== null && chosenIndex === correctIndex;

      setSelectedOption(chosenIndex);
      setHasTimedOutCurrent(timedOut);
      setTimeLeftMs((prev) => (timedOut ? 0 : prev));

      const record: QuizAnswerRecord = {
        questionIndex: currentIdx,
        question: q,
        chosenIndex,
        correctIndex,
        isCorrect,
        timedOut,
        spentSeconds: elapsedSec,
      };
      setAnswerRecords((prev) => [...prev, record]);

      // Automatically store mistakes locally in course mistakes folder (0 Firestore writes)
      if (!isCorrect && currentUser?.id && !currentUser.id.startsWith('tg_')) {
        void transferMistakeImmediately({
          userId: currentUser.id,
          courseId: courseId || 'course_default_1',
          examTitle: activeExamTitle || 'كويزات رعد',
          question: q,
          studentAnswerIndex: chosenIndex ?? undefined,
        }).catch(() => {});
      }

      const feedbackDelay = timedOut ? 950 : q.explanation?.trim() ? 1200 : 880;
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        if (currentIdx + 1 >= quizQuestions.length) {
          setPhase('finished');
        } else {
          resolvedCurrentRef.current = false;
          questionStartMsRef.current = Date.now();
          setSelectedOption(null);
          setHasTimedOutCurrent(false);
          setZoomedImageUrl(null);
          setCopiedQuestionNotice(false);
          try {
            setQuestionClockLabel(new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }));
          } catch {}
          setTimeLeftMs(QUESTION_DURATION_SECONDS * 1000);
          setCurrentIdx((idx) => idx + 1);
        }
      }, feedbackDelay);
    },
    [quizQuestions, currentIdx, currentUser?.id, courseId, activeExamTitle]
  );

  // Local UI 20-second per-question countdown (runs strictly while quiz question is unanswered)
  useEffect(() => {
    if (phase !== 'running') {
      clearTimers();
      return;
    }
    if (resolvedCurrentRef.current) return;

    questionStartMsRef.current = Date.now();
    const totalMs = QUESTION_DURATION_SECONDS * 1000;

    countdownTimerRef.current = window.setInterval(() => {
      if (resolvedCurrentRef.current) return;
      const elapsed = Date.now() - questionStartMsRef.current;
      const remaining = Math.max(0, totalMs - elapsed);
      setTimeLeftMs(remaining);
      if (remaining <= 0) {
        resolveCurrentQuestion(null, true);
      }
    }, 100);

    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [phase, currentIdx, clearTimers, resolveCurrentQuestion]);

  const handleSkipToNextNow = () => {
    if (!resolvedCurrentRef.current) return;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (currentIdx + 1 >= quizQuestions.length) {
      setPhase('finished');
    } else {
      resolvedCurrentRef.current = false;
      questionStartMsRef.current = Date.now();
      setSelectedOption(null);
      setHasTimedOutCurrent(false);
      setZoomedImageUrl(null);
      setCopiedQuestionNotice(false);
      try {
        setQuestionClockLabel(new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }));
      } catch {}
      setTimeLeftMs(QUESTION_DURATION_SECONDS * 1000);
      setCurrentIdx((idx) => idx + 1);
    }
  };

  const handleExitQuizToPicker = () => {
    clearTimers();
    resolvedCurrentRef.current = false;
    setZoomedImageUrl(null);
    if (onDirectExit) {
      onDirectExit();
      return;
    }
    setPhase('picker');
  };

  const handleRestartSameQuiz = () => {
    if (quizQuestions.length === 0) return;
    clearTimers();
    resolvedCurrentRef.current = false;
    questionStartMsRef.current = Date.now();
    setCurrentIdx(0);
    setTimeLeftMs(QUESTION_DURATION_SECONDS * 1000);
    setSelectedOption(null);
    setHasTimedOutCurrent(false);
    setAnswerRecords([]);
    setZoomedImageUrl(null);
    setLikedQuestionIndices({});
    setCopiedQuestionNotice(false);
    try {
      setQuestionClockLabel(new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }));
    } catch {}
    setPhase('running');
  };

  const cardSurface = isDarkMode
    ? 'bg-[#0f1623] border-slate-800'
    : 'bg-white border-slate-200 shadow-sm';
  const subSurface = isDarkMode
    ? 'bg-[#0b1120] border-slate-800/90'
    : 'bg-slate-50 border-slate-200/90';
  const mutedText = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  // ================= 1. EXAM PICKER SCREEN =================
  if (phase === 'picker') {
    return (
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Telegram Hero Header */}
        <section
          className={`rounded-3xl border p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            isDarkMode
              ? 'bg-gradient-to-l from-[#0f1e33] via-[#0d1727] to-[#0f1623] border-sky-500/30'
              : 'bg-gradient-to-l from-sky-50 via-white to-blue-50/60 border-sky-200 shadow-sm'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              data-preserve-colors="true"
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#2AABEE] to-[#229ED9] flex items-center justify-center text-white shadow-lg shadow-sky-500/25 shrink-0"
            >
              <TelegramPlaneIcon className="w-7 h-7" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className={`text-lg sm:text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  كويزات رعد — نظام تليجرام السريع
                </h3>
              </div>
              <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                اختر أي اختبار من القائمة ليظهر لك سؤال بسؤال بواجهة تليجرام التفاعلية، مع مؤقت{' '}
                <span className="font-black text-[#2AABEE]">20 ثانية</span> لكل سؤال وانتقال تلقائي فوري.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className={`px-4 py-2.5 rounded-2xl border text-center ${subSurface}`}>
              <div className="text-base sm:text-lg font-black tabular-nums text-[#2AABEE]">
                {allPlatformExams.length}
              </div>
              <div className={`text-[10px] font-bold ${mutedText}`}>اختبار متاح</div>
            </div>
            <div className={`px-4 py-2.5 rounded-2xl border text-center ${subSurface}`}>
              <div className="text-base sm:text-lg font-black tabular-nums text-emerald-500">
                20 ث
              </div>
              <div className={`text-[10px] font-bold ${mutedText}`}>لكل سؤال</div>
            </div>
          </div>
        </section>

        {launchError && (
          <div className="p-3.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-500 text-xs sm:text-sm font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{launchError}</span>
          </div>
        )}

        {/* Search & Resource Filter */}
        <section className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${cardSurface}`}>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-7 relative">
              <Search
                className={`w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedText}`}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم الاختبار أو القسم أو المصدر..."
                className={`w-full pr-10 pl-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold outline-none transition ${
                  isDarkMode
                    ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500 focus:border-sky-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white'
                }`}
              />
            </div>

            <div className="md:col-span-5">
              <select
                value={selectedResourceFilter}
                onChange={(e) => setSelectedResourceFilter(e.target.value)}
                className={`w-full px-3.5 py-3 rounded-2xl border text-xs sm:text-sm font-bold outline-none cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-950 border-slate-700 text-white'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="all">جميع الأقسام والمصادر ({allPlatformExams.length})</option>
                {resources.map((res) => {
                  const sec = sectionMap.get(res.sectionId);
                  const count = allPlatformExams.filter((e) => e.resourceId === res.id).length;
                  if (count === 0) return null;
                  return (
                    <option key={res.id} value={res.id}>
                      {sec ? `${sec.title} • ` : ''}
                      {res.title} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Exam Cards List */}
          {filteredExams.length === 0 ? (
            <div className={`py-12 px-4 text-center rounded-2xl border border-dashed ${subSurface}`}>
              <BookOpen className={`w-10 h-10 mx-auto mb-2.5 opacity-40 ${mutedText}`} />
              <p className="text-sm font-black">لا توجد اختبارات مطابقة لبحثك حالياً</p>
              <p className={`text-xs mt-1 ${mutedText}`}>جرّب مسح البحث أو اختيار «جميع الأقسام والمصادر».</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[58vh] overflow-y-auto pr-1">
              {filteredExams.map((exam) => {
                const res = resourceMap.get(exam.resourceId);
                const sec = res ? sectionMap.get(res.sectionId) : undefined;
                const qCount = Array.isArray(exam.questions) ? exam.questions.length : 0;
                const isLoading = loadingExamId === exam.id;

                return (
                  <button
                    key={exam.id}
                    type="button"
                    disabled={Boolean(loadingExamId)}
                    onClick={() => handleLaunchExamQuiz(exam)}
                    className={`raad-list-row group w-full text-right p-4 rounded-2xl border flex items-center justify-between gap-3 transition cursor-pointer ${
                      isLoading
                        ? 'border-sky-500 bg-sky-500/10'
                        : isDarkMode
                        ? 'bg-[#0b1120] border-slate-800 hover:border-sky-500/60 hover:bg-[#111b31]'
                        : 'bg-slate-50/80 border-slate-200 hover:border-sky-400 hover:bg-sky-50/40'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        data-preserve-colors="true"
                        className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#2AABEE] to-[#229ED9] text-white flex items-center justify-center shrink-0 shadow-sm shadow-sky-500/25"
                      >
                        <TelegramPlaneIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <h4
                          className={`text-xs sm:text-sm font-black truncate ${
                            isDarkMode ? 'text-white' : 'text-slate-950'
                          }`}
                        >
                          {exam.title}
                        </h4>
                        <div
                          className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-bold ${mutedText}`}
                        >
                          {sec?.title && <span className="truncate max-w-[140px]">{sec.title}</span>}
                          {sec?.title && res?.title && <span className="opacity-40">•</span>}
                          {res?.title && <span className="truncate max-w-[140px]">{res.title}</span>}
                          <span className="opacity-40">•</span>
                          <span className="text-[#2AABEE] font-black tabular-nums">
                            {qCount > 0 ? `${qCount} سؤال` : 'كويز سريع'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      data-preserve-colors="true"
                      className="shrink-0 px-3 py-2 rounded-xl bg-[#229ED9] group-hover:bg-[#2AABEE] text-white text-[11px] sm:text-xs font-black flex items-center gap-1 shadow-sm"
                    >
                      <span>{isLoading ? 'جاري الفتح...' : 'ابدأ'}</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ================= 2. TELEGRAM QUIZ SUMMARY SCREEN (INSIDE DARK TELEGRAM SHELL) =================
  if (phase === 'finished') {
    const total = quizQuestions.length;
    const correctCount = answerRecords.filter((r) => r.isCorrect).length;
    const timedOutCount = answerRecords.filter((r) => r.timedOut).length;
    const wrongCount = answerRecords.filter((r) => !r.isCorrect && !r.timedOut).length;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const mistakesOnly = answerRecords.filter((r) => !r.isCorrect);

    return (
      <div className="max-w-3xl mx-auto">
        <div
          data-tg-quiz-shell="true"
          data-preserve-colors="true"
          dir="rtl"
          className="flex flex-col min-h-[540px] bg-[#0e1621] text-[#f5f7fa] rounded-[14px] overflow-hidden border border-white/10 shadow-2xl"
        >
          {/* Dark Telegram Chat Header */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#17212b] border-b border-white/[0.06] shrink-0">
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-[15px]">
                <span data-tg-text="primary">كويزات رعد</span>
                <span
                  data-tg-text="white"
                  data-keep-circle="true"
                  className="w-4 h-4 rounded-full bg-[#5288c1] text-white inline-flex items-center justify-center text-[10px] font-black shrink-0"
                >
                  ✓
                </span>
              </div>
              <div data-tg-text="muted" className="text-xs truncate">
                اكتمل الكويز • {activeExamTitle}
              </div>
            </div>

            <button
              type="button"
              onClick={handleExitQuizToPicker}
              data-tg-text="subtle"
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              إغلاق ✕
            </button>
          </div>

          {/* Telegram Chat Body with Summary Bubble */}
          <div
            className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4"
            style={{
              background: 'radial-gradient(circle at top, #152232 0%, #0e1621 70%)',
            }}
          >
            <div className="bg-[#182533] rounded-[14px] p-5 sm:p-6 text-center max-w-md mx-auto shadow-[0_2px_10px_rgba(0,0,0,0.35)] border border-white/[0.06] space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#8774e1]/20 border border-[#8774e1]/40 flex items-center justify-center">
                <Award className="w-7 h-7 text-[#a998f5]" />
              </div>

              <div className="space-y-1">
                <div data-tg-text="muted" className="text-xs font-bold">
                  انتهى الكويز — {activeExamTitle}
                </div>
                <div data-tg-text="primary" className="text-3xl font-black tabular-nums">
                  {pct}%
                </div>
                <div data-tg-text="subtle" className="text-sm font-bold tabular-nums">
                  درجتك: {correctCount} من {total}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-[#0e1621]/80 border border-white/[0.06]">
                  <div data-tg-text="success" className="text-lg font-black tabular-nums">
                    {correctCount}
                  </div>
                  <div data-tg-text="muted" className="text-[11px] font-bold">
                    صحيحة
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0e1621]/80 border border-white/[0.06]">
                  <div data-tg-text="danger" className="text-lg font-black tabular-nums">
                    {wrongCount}
                  </div>
                  <div data-tg-text="muted" className="text-[11px] font-bold">
                    خاطئة
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0e1621]/80 border border-white/[0.06]">
                  <div data-tg-text="amber" className="text-lg font-black tabular-nums">
                    {timedOutCount}
                  </div>
                  <div data-tg-text="muted" className="text-[11px] font-bold">
                    انتهى وقتها
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleRestartSameQuiz}
                  data-tg-text="white"
                  className="px-4 py-2.5 rounded-[10px] bg-[#8774e1] hover:bg-[#7863da] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>إعادة الكويز</span>
                </button>
                <button
                  type="button"
                  onClick={handleExitQuizToPicker}
                  data-tg-text="primary"
                  className="px-4 py-2.5 rounded-[10px] bg-[#233242] hover:bg-[#2b3d50] text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>اختيار اختبار آخر</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToFeatures}
                  data-tg-text="subtle"
                  className="px-3 py-2.5 rounded-[10px] bg-transparent hover:bg-white/[0.06] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>المميزات</span>
                </button>
              </div>
            </div>

            {mistakesOnly.length > 0 && (
              <div className="bg-[#182533] rounded-[14px] p-4 sm:p-5 max-w-2xl mx-auto border border-white/[0.06] space-y-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-black">
                  <Sparkles className="w-4 h-4 text-[#fbbf24]" />
                  <span data-tg-text="primary">
                    مراجعة الأسئلة التي أخطأت فيها أو انتهى وقتها ({mistakesOnly.length})
                  </span>
                </div>

                <div className="space-y-3 max-h-[38vh] overflow-y-auto pr-1">
                  {mistakesOnly.map((rec) => {
                    const opts = Array.isArray(rec.question.options) ? rec.question.options : [];
                    const imgUrl = extractQuestionImageUrl(rec.question);
                    return (
                      <div
                        key={rec.questionIndex}
                        className="p-3.5 rounded-xl bg-[#0e1621]/85 border border-white/[0.06] space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span data-tg-text="accent">السؤال #{rec.questionIndex + 1}</span>
                          <span data-tg-text={rec.timedOut ? 'amber' : 'danger'}>
                            {rec.timedOut ? 'انتهى الوقت (20 ث)' : 'إجابة خاطئة'}
                          </span>
                        </div>
                        {imgUrl && (
                          <div className="bg-white rounded-[10px] p-1.5 max-w-xs">
                            <ExamQuestionImage
                              src={imgUrl}
                              alt={`صورة السؤال ${rec.questionIndex + 1}`}
                              className="max-h-36 w-auto mx-auto rounded-lg object-contain"
                            />
                          </div>
                        )}
                        {rec.question.questionText?.trim() && (
                          <p data-tg-text="primary" className="text-xs sm:text-sm font-bold leading-relaxed">
                            {rec.question.questionText}
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
                          {!rec.timedOut && rec.chosenIndex !== null && (
                            <div className="px-3 py-2 rounded-lg bg-[#e15a64]/15 border border-[#e15a64]/35">
                              <span data-tg-text="danger">إجابتك: {opts[rec.chosenIndex] || '—'}</span>
                            </div>
                          )}
                          <div className="px-3 py-2 rounded-lg bg-[#2ea043]/15 border border-[#2ea043]/35">
                            <span data-tg-text="success">الإجابة الصحيحة: {opts[rec.correctIndex] || '—'}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ================= 3. DARK TELEGRAM QUIZ CHAT RUNNER (EXACT TELEGRAM DARK AESTHETIC) =================
  const currentQuestion = quizQuestions[currentIdx];
  const currentOptions = Array.isArray(currentQuestion?.options) ? currentQuestion.options : [];
  const currentImgUrl = currentQuestion ? extractQuestionImageUrl(currentQuestion) : '';
  const isResolved = selectedOption !== null || hasTimedOutCurrent;
  const secondsDisplay = Math.ceil(timeLeftMs / 1000);
  const progressPercent = Math.max(
    0,
    Math.min(100, (timeLeftMs / (QUESTION_DURATION_SECONDS * 1000)) * 100)
  );
  const total = quizQuestions.length;
  const isLiked = Boolean(likedQuestionIndices[currentIdx]);
  const rawText = (currentQuestion?.questionText || '').trim();
  const isGenericImgPlaceholder =
    /^سؤال(\s+رقم)?\s*\d+(\s*\(انظر الصورة المرفقة\))?$/i.test(rawText);
  const shouldShowQuestionTextBubble = Boolean(rawText && (!currentImgUrl || !isGenericImgPlaceholder));

  const handleShareOrCopyQuestion = () => {
    const shareText = `${activeExamTitle} — سؤال ${currentIdx + 1}/${total}${rawText ? `\n${rawText}` : ''}`;
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(shareText);
      }
      setCopiedQuestionNotice(true);
      window.setTimeout(() => setCopiedQuestionNotice(false), 1400);
    } catch {}
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div
        data-tg-quiz-shell="true"
        data-preserve-colors="true"
        dir="rtl"
        className="flex flex-col min-h-[560px] bg-[#0e1621] text-[#f5f7fa] rounded-[14px] overflow-hidden border border-white/[0.08] shadow-2xl"
      >
        {/* 1. Telegram Chat Top Header */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#17212b] border-b border-white/[0.06] shrink-0">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-[15px]">
              <span data-tg-text="primary">كويزات رعد</span>
              <span
                data-tg-text="white"
                data-keep-circle="true"
                className="w-4 h-4 rounded-full bg-[#5288c1] text-white inline-flex items-center justify-center text-[10px] font-black shrink-0"
              >
                ✓
              </span>
              <span data-tg-text="muted" className="text-[11px] font-semibold truncate hidden sm:inline">
                — {activeExamTitle}
              </span>
            </div>
            <div data-tg-text="muted" className="text-xs tabular-nums">
              {secondsDisplay} ث متبقية • سؤال {currentIdx + 1} من {total} ({currentIdx + 1}/{total})
              {currentQuestion?.section ? ` · ${currentQuestion.section}` : ''}
              {currentQuestion?.sourceTitle ? ` · ${currentQuestion.sourceTitle}` : ''}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExitQuizToPicker}
              data-tg-text="subtle"
              className="px-2.5 py-1.5 rounded-[8px] text-xs sm:text-sm font-bold hover:bg-white/[0.06] cursor-pointer transition"
            >
              إغلاق ✕
            </button>
          </div>
        </div>

        {/* 2. Dark Telegram Chat Body */}
        <div
          className="flex-1 p-4 sm:p-5 overflow-y-auto flex flex-col gap-3"
          style={{
            background: 'radial-gradient(circle at top, #152232 0%, #0e1621 70%)',
          }}
        >
          {currentQuestion && (
            <>
              {/* Question Bubble Row (Photo +/or Text inside #182533 bubble + Side Reaction/Share Buttons) */}
              <div className="flex items-end gap-2 max-w-[580px] w-full">
                <div className="relative bg-[#182533] rounded-[14px] rounded-br-[4px] p-[5px] shadow-[0_2px_10px_rgba(0,0,0,0.35)] flex-1 min-w-0">
                  {currentImgUrl && (
                    <div className="relative bg-white rounded-[10px] overflow-hidden flex items-center justify-center p-1.5">
                      <ExamQuestionImage
                        src={currentImgUrl}
                        alt={`سؤال ${currentIdx + 1}`}
                        className="w-full max-h-[300px] object-contain rounded-[8px] block"
                      />
                      <button
                        type="button"
                        onClick={() => setZoomedImageUrl(currentImgUrl)}
                        title="تكبير الصورة"
                        data-tg-text="white"
                        className="absolute top-2 left-2 px-2 py-1 rounded-lg bg-[#0e1621]/75 hover:bg-[#0e1621]/90 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>تكبير</span>
                      </button>
                    </div>
                  )}

                  {shouldShowQuestionTextBubble && (
                    <div
                      data-tg-text="primary"
                      className={`px-3 py-2.5 text-sm sm:text-[15px] font-bold leading-relaxed whitespace-pre-line ${
                        currentImgUrl ? 'mt-1' : 'pb-6'
                      }`}
                    >
                      {rawText}
                    </div>
                  )}

                  <span
                    data-tg-text="primary"
                    className="absolute bottom-3 left-3 bg-[#0e1621]/75 text-[#e6eef7] text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums pointer-events-none"
                  >
                    {questionClockLabel}
                  </span>
                </div>

                {/* Telegram-Style Side Round Action Buttons */}
                <div className="flex flex-col gap-1.5 shrink-0 pb-0.5">
                  <button
                    type="button"
                    data-keep-circle="true"
                    onClick={() =>
                      setLikedQuestionIndices((prev) => ({
                        ...prev,
                        [currentIdx]: !prev[currentIdx],
                      }))
                    }
                    title="تفاعل"
                    className="w-[34px] h-[34px] rounded-full bg-[#233242] hover:bg-[#2c3f52] flex items-center justify-center cursor-pointer transition"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isLiked ? 'fill-[#fb7185] text-[#fb7185]' : 'text-[#dbe6f2]'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    data-keep-circle="true"
                    onClick={handleShareOrCopyQuestion}
                    title={copiedQuestionNotice ? 'تم نسخ السؤال' : 'مشاركة / نسخ'}
                    className="w-[34px] h-[34px] rounded-full bg-[#233242] hover:bg-[#2c3f52] flex items-center justify-center cursor-pointer transition"
                  >
                    {copiedQuestionNotice ? (
                      <CheckCircle2 className="w-4 h-4 text-[#4ade80]" />
                    ) : (
                      <Share2 className="w-4 h-4 text-[#dbe6f2]" />
                    )}
                  </button>
                </div>
              </div>

              {/* Telegram Poll Bubble Row (#182533) */}
              <div className="flex items-end gap-2 max-w-[580px] w-full">
                <div className="w-[360px] max-w-full bg-[#182533] rounded-[14px] rounded-bl-[4px] px-3.5 py-3 shadow-[0_2px_10px_rgba(0,0,0,0.35)]">
                  {/* Poll Header: [idx/total] الجواب: + Seconds Countdown */}
                  <div className="flex items-center justify-between text-[13px] font-bold mb-1">
                    <span data-tg-text="primary" className="tabular-nums">
                      [{currentIdx + 1}/{total}] الجواب:
                    </span>
                    <span
                      data-tg-text={
                        secondsDisplay <= 4
                          ? 'danger'
                          : secondsDisplay <= 8
                          ? 'amber'
                          : 'accent'
                      }
                      className="tabular-nums font-extrabold"
                    >
                      {secondsDisplay} ث
                    </span>
                  </div>

                  {/* Poll Subtitle / Status Row */}
                  <div className="flex items-center justify-between text-[12px] mb-2.5">
                    <span data-tg-text="subtle">Quiz • 20s timer</span>
                    <span
                      data-tg-text={
                        !isResolved
                          ? 'subtle'
                          : hasTimedOutCurrent
                          ? 'amber'
                          : selectedOption === currentQuestion.correctOptionIndex
                          ? 'success'
                          : 'danger'
                      }
                      className="font-bold"
                    >
                      {!isResolved
                        ? 'اختر إجابتك'
                        : hasTimedOutCurrent
                        ? 'انتهى الوقت'
                        : selectedOption === currentQuestion.correctOptionIndex
                        ? 'إجابة صحيحة'
                        : 'إجابة خاطئة'}
                    </span>
                  </div>

                  {/* Telegram Poll Options (أ، ب، ج، د) with Circular Badge & Thin Progress Bar */}
                  <div className="space-y-1">
                    {currentOptions.map((optText, optIdx) => {
                      const correctIdx =
                        typeof currentQuestion.correctOptionIndex === 'number'
                          ? currentQuestion.correctOptionIndex
                          : 0;
                      const isSelected = selectedOption === optIdx;
                      const isCorrect = optIdx === correctIdx;

                      const letter = ARABIC_OPTION_LETTERS[optIdx] || String(optIdx + 1);
                      const cleanOpt = String(optText ?? '').trim();
                      const isSingleLetterOption = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ا'].includes(cleanOpt);
                      const displayLabel = !cleanOpt
                        ? letter
                        : isSingleLetterOption
                        ? cleanOpt
                        : `${letter} — ${cleanOpt}`;

                      const circleClass = isResolved
                        ? isCorrect
                          ? 'bg-[#2ea043] border-[#2ea043] text-white'
                          : isSelected
                          ? 'bg-[#e15a64] border-[#e15a64] text-white'
                          : 'border-[#6c7f93] text-transparent'
                        : isSelected
                        ? 'bg-[#8774e1] border-[#8774e1] text-white'
                        : 'border-[#6c7f93] text-transparent hover:border-[#8774e1]';

                      const barFillClass = isResolved
                        ? isCorrect
                          ? 'bg-[#2ea043]'
                          : isSelected
                          ? 'bg-[#e15a64]'
                          : 'bg-white/20'
                        : 'bg-[#8774e1]';

                      const barWidth = isResolved
                        ? isCorrect
                          ? '100%'
                          : isSelected
                          ? '45%'
                          : '12%'
                        : `${progressPercent}%`;

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isResolved}
                          onClick={() => resolveCurrentQuestion(optIdx, false)}
                          data-tg-text="primary"
                          className="w-full min-h-[44px] text-right bg-transparent hover:bg-white/[0.05] disabled:hover:bg-transparent px-1.5 py-2 rounded-[8px] cursor-pointer flex items-center gap-2.5 text-[14px] transition"
                        >
                          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                data-tg-text="white"
                                data-keep-circle="true"
                                className={`w-5 h-5 rounded-full border-[1.5px] inline-flex items-center justify-center text-[11px] font-bold shrink-0 transition ${circleClass}`}
                              >
                                {(isResolved && (isCorrect || isSelected)) || (!isResolved && isSelected)
                                  ? isResolved && isSelected && !isCorrect
                                    ? '✕'
                                    : '✓'
                                  : ''}
                              </span>
                              <span
                                data-tg-text={
                                  isResolved && isCorrect
                                    ? 'success'
                                    : isResolved && isSelected && !isCorrect
                                    ? 'danger'
                                    : 'primary'
                                }
                                className="font-semibold leading-snug break-words"
                              >
                                {displayLabel}
                              </span>
                            </div>

                            <div className="h-1 rounded-full bg-white/[0.12] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-[width] duration-200 ease-linear ${barFillClass}`}
                                style={{ width: barWidth }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Optional Explanation / Instant Skip Footer after Resolution */}
                  {isResolved && (
                    <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2 text-[11px]">
                      <span
                        data-tg-text={
                          hasTimedOutCurrent
                            ? 'amber'
                            : selectedOption === currentQuestion.correctOptionIndex
                            ? 'success'
                            : 'danger'
                        }
                        className="font-bold truncate"
                      >
                        {currentQuestion.explanation?.trim()
                          ? currentQuestion.explanation
                          : 'جاري الانتقال للسؤال التالي...'}
                      </span>
                      <button
                        type="button"
                        onClick={handleSkipToNextNow}
                        data-tg-text="white"
                        className="px-2.5 py-1 rounded-[7px] bg-[#8774e1] hover:bg-[#7863da] text-white font-bold shrink-0 cursor-pointer"
                      >
                        {currentIdx + 1 >= total ? 'النتيجة' : 'التالي'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Optional Lightbox for Zooming Question Image */}
      {zoomedImageUrl && (
        <div
          onClick={() => setZoomedImageUrl(null)}
          className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-2xl p-2 border border-slate-700"
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="absolute top-3 left-3 p-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              aria-label="إغلاق الصورة"
            >
              <X className="w-4 h-4" />
            </button>
            <ExamQuestionImage
              src={zoomedImageUrl}
              alt="تكبير صورة السؤال"
              className="max-h-[82vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};

