import React, { useEffect, useState, useMemo } from 'react';
import {
  X,
  Award,
  PlayCircle,
  CheckCircle2,
  BarChart3,
  Calendar,
  Clock,
  Video,
  XCircle,
  Sparkles,
  Play,
  TrendingUp,
  Target,
} from 'lucide-react';
import { StudentUser, ExamAttempt, ContentItem, SectionItem, ResourceItem } from '../types';
import { db, OperationType, reportFirestoreListenerError, isQuotaExceededActive } from '../firebase';
import {
  getCachedExamAttempts,
  hasSyncedExamAttemptsRecently,
  markExamAttemptsSynced,
  mergeRemoteExamAttempts,
} from '../utils/examAttemptsCache';
import {
  loadCachedContentItems,
  hasRealCachedContent,
  hasCatalogSyncedInSession,
  syncCatalogFromFirestore,
} from '../utils/firestoreCache';
import {
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';

interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: StudentUser;
  isDarkMode?: boolean;
  items?: ContentItem[];
  sections?: SectionItem[];
  resources?: ResourceItem[];
  watchedVideoIds?: string[];
  onSelectVideo?: (videoItem: ContentItem) => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isDarkMode = true,
  items: propsItems,
  sections: propsSections = [],
  resources: propsResources = [],
  watchedVideoIds: propsWatchedVideoIds,
  onSelectVideo,
}) => {
  const [attempts, setAttempts] = useState<ExamAttempt[]>(() => getCachedExamAttempts(currentUser?.id));
  const [loadingAttempts, setLoadingAttempts] = useState(false);
  const [dbItems, setDbItems] = useState<ContentItem[]>(() => loadCachedContentItems());
  const [activeTab, setActiveTab] = useState<'videos' | 'exams'>('videos');

  // Load cached attempts instantaneously; fetch from Firestore at most once per session/TTL
  useEffect(() => {
    if (!isOpen || !currentUser?.id) return;
    const cached = getCachedExamAttempts(currentUser.id);
    if (cached.length > 0) {
      setAttempts(cached);
    }

    if (hasSyncedExamAttemptsRecently(currentUser.id) || isQuotaExceededActive()) {
      setLoadingAttempts(false);
      return;
    }

    let cancelled = false;
    setLoadingAttempts(cached.length === 0);

    (async () => {
      try {
        const q = query(
          collection(db, 'exam_attempts'),
          where('userId', '==', currentUser.id)
        );
        const snap = await Promise.race([
          getDocs(q),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3500)),
        ]);
        if (cancelled || !snap) return;
        const list: ExamAttempt[] = [];
        snap.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as ExamAttempt);
        });
        const merged = mergeRemoteExamAttempts(currentUser.id, list);
        markExamAttemptsSynced(currentUser.id);
        setAttempts(merged);
      } catch (err) {
        if (!cancelled) {
          reportFirestoreListenerError(err, OperationType.LIST, 'exam_attempts');
          setAttempts(getCachedExamAttempts(currentUser.id));
        }
      } finally {
        if (!cancelled) setLoadingAttempts(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUser?.id]);

  // Fallback to cached content items if propsItems isn't provided (zero extra Firestore reads)
  useEffect(() => {
    if (!isOpen) return;
    if (propsItems && propsItems.length > 0) return;

    const cachedItems = loadCachedContentItems();
    if (cachedItems.length > 0 || hasRealCachedContent() || hasCatalogSyncedInSession()) {
      setDbItems(cachedItems);
      return;
    }

    let cancelled = false;
    syncCatalogFromFirestore({ includeContent: true })
      .then((snap) => {
        if (!cancelled) {
          setDbItems(snap.contentItems);
        }
      })
      .catch((e) => {
        console.error('Error fetching items for stats:', e);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, propsItems]);

  const allItems = useMemo(() => {
    return (propsItems && propsItems.length > 0 ? propsItems : dbItems) || [];
  }, [propsItems, dbItems]);

  // Effective watched video IDs (explicit watchedVideoStates[id] === false always excluded)
  const effectiveWatchedVideoIds = useMemo(() => {
    const states = currentUser.watchedVideoStates || {};
    if (Array.isArray(propsWatchedVideoIds)) {
      return propsWatchedVideoIds.filter((id) => states[id] !== false);
    }
    return (currentUser.watchedVideoIds || []).filter((id) => states[id] !== false);
  }, [propsWatchedVideoIds, currentUser.watchedVideoIds, currentUser.watchedVideoStates]);

  // 1. Video Statistics Calculation
  const allVideos = useMemo(() => {
    return allItems.filter((i) => i.type === 'video');
  }, [allItems]);

  const totalVideosCount = allVideos.length;
  const watchedVideosCount = effectiveWatchedVideoIds.length;
  const videoProgressPercent =
    totalVideosCount > 0 ? Math.min(100, Math.round((watchedVideosCount / totalVideosCount) * 100)) : 0;

  // List of watched videos details
  const watchedVideosList = useMemo(() => {
    return effectiveWatchedVideoIds.map((vId) => {
      const foundItem = allVideos.find((v) => v.id === vId) || allItems.find((i) => i.id === vId);
      const resObj = foundItem ? propsResources.find((r) => r.id === foundItem.resourceId) : null;
      const secObj = resObj ? propsSections.find((s) => s.id === resObj.sectionId) : null;

      return {
        id: vId,
        title: foundItem?.title || `فيديو تعليمي #${vId.slice(0, 8)}`,
        durationMinutes: foundItem?.durationMinutes,
        showAsEducationalVideo: foundItem?.showAsEducationalVideo,
        description: foundItem?.description,
        resourceTitle: resObj?.title,
        sectionTitle: secObj?.title,
        item: foundItem,
      };
    });
  }, [effectiveWatchedVideoIds, allVideos, allItems, propsResources, propsSections]);

  // 2. Exam Statistics Calculation
  const allExams = useMemo(() => {
    return allItems.filter((i) => i.type === 'exam');
  }, [allItems]);

  // Unique exams that this student has solved
  const uniqueSolvedExamIds = useMemo(() => {
    return Array.from(new Set(attempts.map((a) => a.examId).filter(Boolean)));
  }, [attempts]);

  const totalExamsCount = Math.max(allExams.length, uniqueSolvedExamIds.length);
  const solvedExamsCount = uniqueSolvedExamIds.length;
  const examProgressPercent =
    totalExamsCount > 0 ? Math.min(100, Math.round((solvedExamsCount / totalExamsCount) * 100)) : 0;

  // Average score calculation
  const averageScore = useMemo(() => {
    if (attempts.length === 0) return 0;
    const sum = attempts.reduce((acc, curr) => acc + (curr.percentage || 0), 0);
    return Math.round(sum / attempts.length);
  }, [attempts]);

  // Total correct vs wrong answers across all attempts
  const totalCorrectAnswers = useMemo(() => {
    return attempts.reduce((acc, curr) => acc + (curr.score || 0), 0);
  }, [attempts]);

  const totalWrongAnswers = useMemo(() => {
    return attempts.reduce(
      (acc, curr) => acc + Math.max(0, (curr.totalQuestions || 0) - (curr.score || 0)),
      0
    );
  }, [attempts]);

  const totalAnswered = totalCorrectAnswers + totalWrongAnswers;
  const accuracyPercent = totalAnswered > 0 ? Math.round((totalCorrectAnswers / totalAnswered) * 100) : 0;

  if (!isOpen) return null;

  const surfaceCard = isDarkMode
    ? 'bg-[#101726]/95 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const mutedText = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-150 select-none text-right ${
        isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
      }`}
      dir="rtl"
    >
      {/* Subtle Ambient Architectural Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background: isDarkMode
              ? 'radial-gradient(circle at 80% 10%, rgba(59, 130, 246, 0.14), transparent 45%), radial-gradient(circle at 16% 86%, rgba(16, 185, 129, 0.12), transparent 48%)'
              : 'radial-gradient(circle at 80% 10%, rgba(59, 130, 246, 0.11), transparent 45%), radial-gradient(circle at 16% 86%, rgba(16, 185, 129, 0.09), transparent 48%)',
          }}
        />
        <svg className="absolute inset-0 w-full h-full opacity-55" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="stats-subtle-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke={isDarkMode ? 'rgba(148,163,184,0.055)' : 'rgba(15,23,42,0.045)'}
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#stats-subtle-grid)" />
        </svg>
      </div>

      {/* ================= FULL-SCREEN HEADER ================= */}
      <header
        className={`relative z-10 px-4 sm:px-8 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
          isDarkMode ? 'border-slate-800/90 bg-[#0b1120]/95' : 'border-slate-200 bg-white/95'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/20 shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-lg sm:text-xl font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                إحصائياتي وإنجازاتي
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${
                  isDarkMode
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <Sparkles className="w-3 h-3 text-amber-500" />
                <span>سجل الطالب: {currentUser.name}</span>
              </span>
            </div>
            <p className={`text-xs truncate ${mutedText}`}>
              متابعة دقيقة لتقدّمك في الشروحات المرئية والاختبارات المحلولة
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-black flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
            isDarkMode
              ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200 hover:text-white'
              : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
          }`}
          title="إغلاق"
        >
          <X className="w-4 h-4" />
          <span>إغلاق</span>
        </button>
      </header>

      {/* ================= SCROLLABLE FULL-SCREEN WORKSPACE ================= */}
      <main className="relative z-10 flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
          {/* ================= 1. KPI SUMMARY STRIP ================= */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {/* KPI 1: Videos */}
            <div className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${surfaceCard}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${mutedText}`}>الدروس المكتملة</span>
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-500 flex items-center justify-center">
                  <PlayCircle className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className={`text-2xl sm:text-3xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  {watchedVideosCount}
                </span>
                <span className={`text-xs font-bold ${mutedText}`}>من {totalVideosCount || 0}</span>
              </div>
              <div className={`text-[11px] font-bold tabular-nums ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>
                نسبة الإنجاز: %{videoProgressPercent}
              </div>
            </div>

            {/* KPI 2: Exams */}
            <div className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${surfaceCard}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${mutedText}`}>الاختبارات المحلولة</span>
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className={`text-2xl sm:text-3xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  {solvedExamsCount}
                </span>
                <span className={`text-xs font-bold ${mutedText}`}>من {totalExamsCount || 0}</span>
              </div>
              <div className={`text-[11px] font-bold tabular-nums ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                إجمالي المحاولات: {attempts.length}
              </div>
            </div>

            {/* KPI 3: Average Score */}
            <div className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${surfaceCard}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${mutedText}`}>متوسط الدرجات</span>
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-500 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className={`text-2xl sm:text-3xl font-black ${
                  averageScore >= 85
                    ? isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                    : averageScore >= 65
                    ? isDarkMode ? 'text-amber-400' : 'text-amber-700'
                    : isDarkMode ? 'text-white' : 'text-slate-900'
                }`}>
                  %{averageScore}
                </span>
              </div>
              <div className={`text-[11px] font-bold ${mutedText}`}>
                {attempts.length === 0
                  ? 'لم تبدأ الاختبارات بعد'
                  : averageScore >= 85
                  ? 'مستوى متفوّق جداً'
                  : averageScore >= 65
                  ? 'تقدّم ممتاز ومستمر'
                  : 'مواصلة التدريب سترفع معدّلك'}
              </div>
            </div>

            {/* KPI 4: Answer Accuracy */}
            <div className={`p-4 sm:p-5 rounded-2xl border space-y-2 ${surfaceCard}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${mutedText}`}>دقة الإجابات</span>
                <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/25 text-violet-500 flex items-center justify-center">
                  <Target className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className={`text-2xl sm:text-3xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  %{accuracyPercent}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                <span className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>
                  {totalCorrectAnswers} صح
                </span>
                <span className={mutedText}>•</span>
                <span className={isDarkMode ? 'text-rose-400' : 'text-rose-700'}>
                  {totalWrongAnswers} خطأ
                </span>
              </div>
            </div>
          </div>

          {/* ================= 2. PROGRESS TRACKS (2 COLUMNS ON DESKTOP) ================= */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            {/* 2.1 Video Progress */}
            <div className={`p-5 sm:p-6 rounded-3xl border space-y-4 ${surfaceCard}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
                    <PlayCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      تقدم مشاهدة المحاضرات
                    </h4>
                    <p className={`text-xs ${mutedText} tabular-nums`}>
                      شاهدت {watchedVideosCount} من أصل {totalVideosCount || 0} فيديو متاح
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 tabular-nums">
                  <span className={`text-lg font-black ${isDarkMode ? 'text-blue-400' : 'text-blue-700'}`}>
                    %{videoProgressPercent}
                  </span>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-lg font-bold border ${
                      isDarkMode
                        ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                        : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}
                  >
                    {watchedVideosCount}/{totalVideosCount || 0}
                  </span>
                </div>
              </div>

              <div
                data-progress-track="true"
                className={`w-full h-3.5 rounded-full p-0.5 overflow-hidden border ${
                  isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-200 border-slate-300'
                }`}
              >
                <div
                  data-seek-fill="true"
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 transition-all duration-500"
                  style={{ width: `${Math.max(videoProgressPercent > 0 ? 4 : 0, videoProgressPercent)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span
                  className={
                    videoProgressPercent === 100
                      ? isDarkMode ? 'text-emerald-400 font-bold' : 'text-emerald-700 font-bold'
                      : mutedText
                  }
                >
                  {videoProgressPercent === 100
                    ? 'أتممت مشاهدة كافة الفيديوهات بنسبة 100%.'
                    : videoProgressPercent > 0
                    ? 'استمر في المشاهدة لإتمام كافة الدروس.'
                    : 'ابدأ بمشاهدة أول درس لتفعيل شريط التقدم.'}
                </span>
                <span className={`font-bold tabular-nums ${mutedText}`}>
                  {totalVideosCount - watchedVideosCount > 0
                    ? `متبقي ${totalVideosCount - watchedVideosCount} فيديو`
                    : 'مكتمل'}
                </span>
              </div>
            </div>

            {/* 2.2 Exam Progress */}
            <div className={`p-5 sm:p-6 rounded-3xl border space-y-4 ${surfaceCard}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      تقدم حل الاختبارات التفاعلية
                    </h4>
                    <p className={`text-xs ${mutedText} tabular-nums`}>
                      أتممت {solvedExamsCount} من {totalExamsCount || 0} اختبار متاح
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 tabular-nums">
                  <span className={`text-lg font-black ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    %{examProgressPercent}
                  </span>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-lg font-bold border ${
                      isDarkMode
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {solvedExamsCount}/{totalExamsCount || 0}
                  </span>
                </div>
              </div>

              <div
                data-progress-track="true"
                className={`w-full h-3.5 rounded-full p-0.5 overflow-hidden border ${
                  isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-200 border-slate-300'
                }`}
              >
                <div
                  data-seek-fill="true"
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 transition-all duration-500"
                  style={{ width: `${Math.max(examProgressPercent > 0 ? 4 : 0, examProgressPercent)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className={`font-bold ${mutedText}`}>المعدل التراكمي:</span>
                  <span
                    className={`font-black px-2 py-0.5 rounded-lg border tabular-nums ${
                      averageScore >= 85
                        ? isDarkMode
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : averageScore >= 65
                        ? isDarkMode
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                        : isDarkMode
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    %{averageScore}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 tabular-nums">
                  <span className={`font-bold flex items-center gap-1 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {totalCorrectAnswers} صح
                  </span>
                  <span className={mutedText}>•</span>
                  <span className={`font-bold flex items-center gap-1 ${isDarkMode ? 'text-rose-400' : 'text-rose-700'}`}>
                    <XCircle className="w-3.5 h-3.5" />
                    {totalWrongAnswers} خطأ
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ================= 3. DETAILED LOGS SECTION ================= */}
          <div className={`p-5 sm:p-6 rounded-3xl border space-y-5 ${surfaceCard}`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className={`text-base sm:text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  تفاصيل سجل الإنجازات
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  تصفّح المحاضرات التي أتممتها أو راجع درجاتك السابقة في الاختبارات
                </p>
              </div>

              {/* Clean Pill-Free Segmented Switcher */}
              <div
                className={`p-1.5 rounded-2xl border grid grid-cols-2 gap-1.5 w-full sm:w-auto sm:min-w-[380px] ${
                  isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('videos')}
                  className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                    activeTab === 'videos'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20'
                      : isDarkMode
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white'
                  }`}
                >
                  <Video className="w-4 h-4 shrink-0" />
                  <span>الفيديوهات</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums ${
                      activeTab === 'videos'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {watchedVideosList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('exams')}
                  className={`py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                    activeTab === 'exams'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/20'
                      : isDarkMode
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-white'
                  }`}
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>الاختبارات</span>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black tabular-nums ${
                      activeTab === 'exams'
                        ? 'bg-white/20 text-white'
                        : isDarkMode
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {attempts.length}
                  </span>
                </button>
              </div>
            </div>

            {/* ================= TAB 1: WATCHED VIDEOS ================= */}
            {activeTab === 'videos' && (
              <div>
                {watchedVideosList.length === 0 ? (
                  <div
                    className={`py-14 px-6 rounded-2xl border text-center space-y-3 ${
                      isDarkMode
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-blue-500 flex items-center justify-center mx-auto">
                      <PlayCircle className="w-7 h-7" />
                    </div>
                    <div>
                      <h4 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                        لم تقم بتأكيد مشاهدة أي فيديو حتى الآن
                      </h4>
                      <p className={`text-xs mt-1 max-w-md mx-auto ${mutedText}`}>
                        عندما تشاهد الشروحات وتضغط على زر &quot;تم تأكيد المشاهدة&quot; أو تنهي الفيديو، ستظهر جميع محاضراتك المكتملة هنا تلقائياً.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {watchedVideosList.map((vid, idx) => (
                      <div
                        key={`${vid.id}-${idx}`}
                        className={`p-4 rounded-2xl border transition-colors flex items-center justify-between gap-3 ${
                          isDarkMode
                            ? 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                            : 'bg-slate-50/90 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 tabular-nums ${
                              isDarkMode
                                ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {idx + 1}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <h5 className={`text-xs sm:text-sm font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              {vid.title}
                            </h5>
                            <div className={`flex items-center gap-2 text-[11px] truncate ${mutedText}`}>
                              {vid.sectionTitle && (
                                <span className={`font-bold truncate ${isDarkMode ? 'text-indigo-400' : 'text-indigo-700'}`}>
                                  {vid.sectionTitle}
                                </span>
                              )}
                              {vid.sectionTitle && vid.resourceTitle && <span>•</span>}
                              {vid.resourceTitle && <span className="truncate">{vid.resourceTitle}</span>}
                              {vid.durationMinutes && (
                                <>
                                  <span>•</span>
                                  <span className="flex items-center gap-1 tabular-nums">
                                    <Clock className="w-3 h-3" />
                                    {vid.showAsEducationalVideo ? 'فيديو تعليمي' : `${vid.durationMinutes} د`}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                              isDarkMode
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>مكتمل</span>
                          </span>

                          {onSelectVideo && vid.item && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectVideo(vid.item!);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1 transition cursor-pointer shadow-sm"
                              title="مشاهدة هذا الفيديو مجدداً"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>تشغيل</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 2: SOLVED EXAMS ================= */}
            {activeTab === 'exams' && (
              <div>
                {loadingAttempts && attempts.length === 0 ? (
                  <div className={`py-14 text-center text-xs font-bold flex flex-col items-center justify-center gap-2 ${mutedText}`}>
                    <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                    <span>جاري تحميل سجل اختباراتك...</span>
                  </div>
                ) : attempts.length === 0 ? (
                  <div
                    className={`py-14 px-6 rounded-2xl border text-center space-y-3 ${
                      isDarkMode
                        ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 flex items-center justify-center mx-auto">
                      <Award className="w-7 h-7" />
                    </div>
                    <div>
                      <h4 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                        لم تقم بحل أي اختبار حتى الآن
                      </h4>
                      <p className={`text-xs mt-1 max-w-md mx-auto ${mutedText}`}>
                        ابدأ بحل الاختبارات التفاعلية لقياس سرعتك ودقتك، وستظهر درجاتك وعدد الإجابات الصحيحة والأخطاء هنا.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {attempts.map((att, aIdx) => {
                      const wrongCount = Math.max(0, (att.totalQuestions || 0) - (att.score || 0));
                      const isHighPass = att.percentage >= 85;
                      const isMediumPass = att.percentage >= 60 && att.percentage < 85;

                      const formattedDate = att.createdAt
                        ? new Date(att.createdAt).toLocaleDateString('ar-SA', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'تاريخ غير محدد';

                      const formattedTime = att.createdAt
                        ? new Date(att.createdAt).toLocaleTimeString('ar-SA', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';

                      return (
                        <div
                          key={att.id || `att-${aIdx}`}
                          className={`p-4 sm:p-5 rounded-2xl border transition-colors space-y-3 ${
                            isDarkMode
                              ? 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                              : 'bg-slate-50/90 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 tabular-nums ${
                                  isDarkMode
                                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                    : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                              >
                                {aIdx + 1}
                              </div>
                              <div className="min-w-0">
                                <h5 className={`text-xs sm:text-sm font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                                  {att.examTitle || 'اختبار تقييمي'}
                                </h5>
                                <div className={`flex flex-wrap items-center gap-2 text-[11px] mt-0.5 ${mutedText}`}>
                                  <span className="flex items-center gap-1">
                                    <Calendar className="w-3 h-3" />
                                    <span>{formattedDate}</span>
                                  </span>
                                  {formattedTime && (
                                    <>
                                      <span>•</span>
                                      <span className="flex items-center gap-1 tabular-nums">
                                        <Clock className="w-3 h-3" />
                                        <span>{formattedTime}</span>
                                      </span>
                                    </>
                                  )}
                                  {att.durationSeconds > 0 && (
                                    <>
                                      <span>•</span>
                                      <span className="tabular-nums">
                                        {Math.floor(att.durationSeconds / 60)} د {att.durationSeconds % 60} ث
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div
                              className={`px-3 py-1 rounded-xl font-black text-xs sm:text-sm shrink-0 border tabular-nums ${
                                isHighPass
                                  ? isDarkMode
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                  : isMediumPass
                                  ? isDarkMode
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                  : isDarkMode
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : 'bg-rose-50 text-rose-700 border-rose-300'
                              }`}
                            >
                              %{att.percentage}
                            </div>
                          </div>

                          <div
                            className={`flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-[11px] font-bold ${
                              isDarkMode ? 'border-slate-800' : 'border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 flex-wrap tabular-nums">
                              <span
                                className={`px-2.5 py-1 rounded-lg border flex items-center gap-1 ${
                                  isDarkMode
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>صحيحة: {att.score}</span>
                              </span>

                              <span
                                className={`px-2.5 py-1 rounded-lg border flex items-center gap-1 ${
                                  isDarkMode
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>أخطاء: {wrongCount}</span>
                              </span>
                            </div>

                            <div className="flex items-center gap-2 text-[11px] tabular-nums">
                              <span className={mutedText}>من {att.totalQuestions} سؤال</span>
                              <span className={mutedText}>•</span>
                              <span
                                className={`font-black ${
                                  isHighPass
                                    ? isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                                    : isMediumPass
                                    ? isDarkMode ? 'text-amber-400' : 'text-amber-700'
                                    : isDarkMode ? 'text-rose-400' : 'text-rose-700'
                                }`}
                              >
                                {isHighPass
                                  ? 'ممتاز جداً'
                                  : isMediumPass
                                  ? 'جيد جداً'
                                  : 'يحتاج تدريب'}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
