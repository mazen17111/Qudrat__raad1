import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FileText,
  Search,
  ChevronLeft,
  Check,
  CheckCircle2,
  XCircle,
  X,
  RotateCcw,
  Loader2,
  AlertCircle,
  Award,
  Clock,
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
  ExamQuestionImage,
  extractQuestionImageUrl,
  isEphemeralDiskImageUrl,
  isLocalOnlyExamImagePackUrl,
  normalizeExamQuestionsList,
  prewarmExamImagePacks,
} from '../utils/examImagePack';
import { loadCachedContentItems, saveCatalogToCache } from '../utils/firestoreCache';
import { BrandLogo } from './BrandLogo';

interface Ra3dFormsViewProps {
  currentUser: StudentUser;
  isDarkMode: boolean;
  logoUrl?: string;
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
  directExam?: ContentItem | null;
  onDirectExit?: () => void;
}

type FormsPhase = 'picker' | 'loading' | 'form' | 'submitted' | 'review';

interface FormQuestionEntry {
  uid: string;
  examId: string;
  examTitle: string;
  resourceTitle: string;
  question: ExamQuestion;
}

interface Ra3dFormsAttemptRecord {
  id: string;
  examId: string;
  examTitle: string;
  sectionTitle: string;
  studentName: string;
  userId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  answers: Record<string, number>;
  submittedAt: string;
}

const ATTEMPTS_STORAGE_KEY = 'raad_forms_attempts_v1';
const MAX_SAVED_ATTEMPTS = 40;
const ARABIC_OPTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

function loadSavedAttempts(userId?: string): Ra3dFormsAttemptRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ATTEMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        id: String(item.id || ''),
        examId: String(item.examId || item.sectionId || ''),
        examTitle: String(item.examTitle || item.sectionTitle || ''),
        sectionTitle: String(item.sectionTitle || ''),
        studentName: String(item.studentName || ''),
        userId: String(item.userId || ''),
        score: Number(item.score || 0),
        totalQuestions: Number(item.totalQuestions || 0),
        percentage: Number(item.percentage || 0),
        answers: item.answers && typeof item.answers === 'object' ? item.answers : {},
        submittedAt: String(item.submittedAt || ''),
      }))
      .filter((item) => item.examId && (!userId || !item.userId || item.userId === userId));
  } catch {
    return [];
  }
}

function saveAttemptToStorage(record: Ra3dFormsAttemptRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(ATTEMPTS_STORAGE_KEY);
    const existing: Ra3dFormsAttemptRecord[] = raw ? JSON.parse(raw) : [];
    const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_SAVED_ATTEMPTS);
    window.localStorage.setItem(ATTEMPTS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

function formatOptionDisplayText(rawOption: string, idx: number): { letter: string; label: string } {
  const letter = ARABIC_OPTION_LETTERS[idx] || String(idx + 1);
  const trimmed = String(rawOption ?? '').trim();
  if (!trimmed || trimmed === letter || trimmed === `${letter}.` || trimmed === `${letter}-`) {
    return { letter, label: letter };
  }
  const prefixRegex = new RegExp(`^\\s*${letter}\\s*[).:\\-–—]\\s*`);
  const cleaned = trimmed.replace(prefixRegex, '').trim();
  return { letter, label: cleaned || trimmed };
}

function getSafeCorrectIndex(q: ExamQuestion): number {
  const optsLen = Array.isArray(q.options) && q.options.length > 0 ? q.options.length : 4;
  const raw = Number(q.correctOptionIndex);
  if (Number.isFinite(raw) && raw >= 0 && raw < optsLen) return raw;
  return 0;
}

export const Ra3dFormsView: React.FC<Ra3dFormsViewProps> = ({
  currentUser,
  isDarkMode,
  logoUrl,
  sections,
  resources,
  contentItems,
  directExam = null,
  onDirectExit,
}) => {
  const [phase, setPhase] = useState<FormsPhase>(directExam ? 'loading' : 'picker');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('all');
  const [selectedResourceFilter, setSelectedResourceFilter] = useState<string>('all');
  const [activeExam, setActiveExam] = useState<ContentItem | null>(directExam || null);
  const [activeExamSubtitle, setActiveExamSubtitle] = useState<string>('');
  const [formQuestions, setFormQuestions] = useState<FormQuestionEntry[]>([]);
  const [studentName, setStudentName] = useState<string>(currentUser?.name || '');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [validationError, setValidationError] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [confirmClearOpen, setConfirmClearOpen] = useState<boolean>(false);
  const [lastAttempt, setLastAttempt] = useState<Ra3dFormsAttemptRecord | null>(null);
  const [savedAttempts, setSavedAttempts] = useState<Ra3dFormsAttemptRecord[]>(() =>
    loadSavedAttempts(currentUser?.id)
  );
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const checkedRemoteIdsRef = useRef<Set<string>>(new Set());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const autoOpenedDirectRef = useRef<string | null>(null);

  const isTakeoverActive = phase !== 'picker';

  // Hide global floating AI button & any floating edit pencils while full-screen form is open
  useEffect(() => {
    if (!isTakeoverActive) {
      document.body.classList.remove('ra3d-forms-active');
      return;
    }
    document.body.classList.add('ra3d-forms-active');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.classList.remove('ra3d-forms-active');
      document.body.style.overflow = prevOverflow;
    };
  }, [isTakeoverActive]);

  useEffect(() => {
    setSavedAttempts(loadSavedAttempts(currentUser?.id));
  }, [currentUser?.id]);

  useEffect(() => {
    if (phase === 'form' || phase === 'submitted' || phase === 'review') {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [phase]);

  // Lookup maps
  const sectionMap = useMemo(() => {
    const map = new Map<string, SectionItem>();
    for (const s of sections) {
      if (s?.id) map.set(s.id, s);
    }
    return map;
  }, [sections]);

  const resourceMap = useMemo(() => {
    const map = new Map<string, ResourceItem>();
    for (const r of resources) {
      if (r?.id) map.set(r.id, r);
    }
    return map;
  }, [resources]);

  const sortedSections = useMemo(() => {
    return [...sections].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  }, [sections]);

  const filteredResourcesForDropdown = useMemo(() => {
    const list =
      selectedSectionFilter === 'all'
        ? resources
        : resources.filter((r) => r.sectionId === selectedSectionFilter);
    return [...list].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  }, [resources, selectedSectionFilter]);

  // Actual uploaded non-external exams across the platform
  const allUploadedExams = useMemo(() => {
    return contentItems
      .filter((item) => item.type === 'exam' && !item.isExternal)
      .sort((a, b) => {
        const resA = resourceMap.get(a.resourceId);
        const resB = resourceMap.get(b.resourceId);
        const secA = resA ? sectionMap.get(resA.sectionId) : undefined;
        const secB = resB ? sectionMap.get(resB.sectionId) : undefined;
        const secDiff = (secA?.order ?? 999) - (secB?.order ?? 999);
        if (secDiff !== 0) return secDiff;
        const resDiff = (resA?.order ?? 999) - (resB?.order ?? 999);
        if (resDiff !== 0) return resDiff;
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tA !== tB) return tA - tB;
        return (a.id || '').localeCompare(b.id || '');
      });
  }, [contentItems, resourceMap, sectionMap]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUploadedExams.filter((exam) => {
      const res = resourceMap.get(exam.resourceId);
      const secId = res?.sectionId || '';
      if (selectedSectionFilter !== 'all' && secId !== selectedSectionFilter) return false;
      if (selectedResourceFilter !== 'all' && exam.resourceId !== selectedResourceFilter) return false;
      if (!q) return true;
      const sec = secId ? sectionMap.get(secId) : undefined;
      return (
        (exam.title || '').toLowerCase().includes(q) ||
        (res?.title || '').toLowerCase().includes(q) ||
        (sec?.title || '').toLowerCase().includes(q)
      );
    });
  }, [allUploadedExams, resourceMap, sectionMap, searchQuery, selectedSectionFilter, selectedResourceFilter]);

  const bestAttemptByExam = useMemo(() => {
    const map = new Map<string, Ra3dFormsAttemptRecord>();
    for (const att of savedAttempts) {
      const prev = map.get(att.examId);
      if (!prev || att.percentage > prev.percentage) {
        map.set(att.examId, att);
      }
    }
    return map;
  }, [savedAttempts]);

  const countDurableImages = (qs: ExamQuestion[]) =>
    qs.reduce((acc, q) => {
      const u = extractQuestionImageUrl(q);
      return u && !isLocalOnlyExamImagePackUrl(u) && !isEphemeralDiskImageUrl(u) ? acc + 1 : acc;
    }, 0);

  const handleOpenExam = useCallback(
    async (exam: ContentItem) => {
      const res = resourceMap.get(exam.resourceId);
      const sec = res ? sectionMap.get(res.sectionId) : undefined;
      const subtitleParts = [sec?.title, res?.title].filter(Boolean);
      setActiveExam(exam);
      setActiveExamSubtitle(subtitleParts.join(' · '));
      setValidationError('');
      setLoadError('');
      setConfirmClearOpen(false);
      setAnswers({});
      setLastAttempt(null);
      setZoomedImageUrl(null);
      setStudentName(currentUser?.name || '');
      setPhase('loading');

      const isSyntheticExam = exam.id.startsWith('raad_ai_') || exam.id.startsWith('diag_');

      try {
        let resolvedQs: ExamQuestion[] = Array.isArray(exam.questions)
          ? normalizeExamQuestionsList(exam.questions)
          : [];

        if (!isSyntheticExam) {
          // 1. Check unified localStorage catalog cache (0 Firestore reads)
          if (resolvedQs.length === 0 || countDurableImages(resolvedQs) === 0) {
            const cachedMatch = loadCachedContentItems().find((it) => it.id === exam.id);
            if (cachedMatch && Array.isArray(cachedMatch.questions) && cachedMatch.questions.length > 0) {
              const cachedQs = normalizeExamQuestionsList(cachedMatch.questions);
              if (resolvedQs.length === 0 || countDurableImages(cachedQs) > countDurableImages(resolvedQs)) {
                resolvedQs = cachedQs;
              }
            }
          }

          // 2. Check Firestore IndexedDB cache (0 Firestore reads)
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

          // 3. Single bounded server read only when truly empty and quota allows
          if (
            resolvedQs.length === 0 &&
            !checkedRemoteIdsRef.current.has(exam.id) &&
            !isQuotaExceededActive()
          ) {
            checkedRemoteIdsRef.current.add(exam.id);
            try {
              const itemRef = doc(db, 'content_items', exam.id);
              const snap = await Promise.race([
                getDocFromServer(itemRef).catch(() => getDoc(itemRef)),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2600)),
              ]);
              if (snap && snap.exists()) {
                const data = snap.data();
                if (Array.isArray(data?.questions) && data.questions.length > 0) {
                  resolvedQs = normalizeExamQuestionsList(data.questions);
                  const nextCached = loadCachedContentItems().map((it) =>
                    it.id === exam.id ? { ...it, questions: resolvedQs } : it
                  );
                  saveCatalogToCache({ contentItems: nextCached }, { emit: false, markSynced: false });
                }
              }
            } catch {}
          }
        }

        if (resolvedQs.length > 0) {
          void prewarmExamImagePacks(resolvedQs.slice(0, 24));
        }

        const entries: FormQuestionEntry[] = resolvedQs.map((q, idx) => ({
          uid: `${exam.id}::${q.id || idx}`,
          examId: exam.id,
          examTitle: exam.title,
          resourceTitle: res?.title || '',
          question: q,
        }));

        setFormQuestions(entries);
        if (entries.length === 0) {
          setLoadError(`لا توجد أسئلة محفوظة حالياً داخل اختبار "${exam.title}".`);
        }
        setPhase('form');
      } catch {
        setFormQuestions([]);
        setLoadError('تعذر تحميل أسئلة هذا الاختبار مؤقتاً. حاول مرة أخرى.');
        setPhase('form');
      }
    },
    [currentUser?.name, resourceMap, sectionMap]
  );

  // Auto-open when launched directly from unified ExamStartOverlay side strip
  useEffect(() => {
    if (!directExam) return;
    if (autoOpenedDirectRef.current === directExam.id) return;
    autoOpenedDirectRef.current = directExam.id;
    void handleOpenExam(directExam);
  }, [directExam, handleOpenExam]);

  const handleExitToPicker = useCallback(() => {
    if (onDirectExit) {
      onDirectExit();
      return;
    }
    setPhase('picker');
    setActiveExam(null);
    setActiveExamSubtitle('');
    setFormQuestions([]);
    setAnswers({});
    setValidationError('');
    setLoadError('');
    setConfirmClearOpen(false);
    setZoomedImageUrl(null);
  }, [onDirectExit]);

  const handleSelectOption = (uid: string, optionIdx: number) => {
    if (phase !== 'form') return;
    setAnswers((prev) => ({ ...prev, [uid]: optionIdx }));
    if (validationError) setValidationError('');
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam || formQuestions.length === 0) return;

    const trimmedName = studentName.trim();
    if (!trimmedName) {
      setValidationError('يرجى كتابة اسم الطالب قبل إرسال النموذج.');
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    let score = 0;
    for (const entry of formQuestions) {
      const chosen = answers[entry.uid];
      const correctIdx = getSafeCorrectIndex(entry.question);
      if (typeof chosen === 'number' && chosen === correctIdx) {
        score += 1;
      }
    }

    const total = formQuestions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

    const record: Ra3dFormsAttemptRecord = {
      id: `rf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      examId: activeExam.id,
      examTitle: activeExam.title,
      sectionTitle: activeExamSubtitle || activeExam.title,
      studentName: trimmedName,
      userId: currentUser?.id || '',
      score,
      totalQuestions: total,
      percentage,
      answers: { ...answers },
      submittedAt: new Date().toISOString(),
    };

    saveAttemptToStorage(record);
    setSavedAttempts((prev) => [record, ...prev].slice(0, MAX_SAVED_ATTEMPTS));
    setLastAttempt(record);
    setValidationError('');
    setPhase('submitted');
  };

  const handleResetForNewAttempt = () => {
    setAnswers({});
    setValidationError('');
    setConfirmClearOpen(false);
    setLastAttempt(null);
    setPhase('form');
  };

  const answeredCount = useMemo(() => {
    return formQuestions.reduce(
      (acc, entry) => (typeof answers[entry.uid] === 'number' ? acc + 1 : acc),
      0
    );
  }, [answers, formQuestions]);

  // ================= FULL-SCREEN TAKEOVER PORTAL =================
  const renderTakeoverPortal = () => {
    if (!isTakeoverActive || typeof document === 'undefined') return null;

    const examHeading = activeExam?.title || 'رعد فورمز';
    const score = lastAttempt?.score ?? 0;
    const total = lastAttempt?.totalQuestions ?? formQuestions.length;
    const percentage = lastAttempt?.percentage ?? 0;

    return createPortal(
      <div
        ref={scrollContainerRef}
        className="ra3d-forms-fullscreen"
        data-ra3d-forms="true"
        data-preserve-colors="true"
        dir="rtl"
      >
        {/* Subtle Corner Exit Button */}
        <button
          type="button"
          onClick={handleExitToPicker}
          aria-label="خروج"
          className="fixed top-3 left-3 sm:top-4 sm:left-4 z-[10002] flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white border border-[#dadce0] text-xs font-bold shadow-sm transition cursor-pointer"
          data-ra3d-text="ink"
          style={{ color: '#374151' }}
        >
          <X className="w-3.5 h-3.5" />
          <span>خروج</span>
        </button>

        <div className="ra3d-forms-container pt-8 sm:pt-2">
          {/* LOADING STATE */}
          {phase === 'loading' && (
            <div className="ra3d-forms-card ra3d-forms-header-card text-center space-y-4">
              <div className="ra3d-forms-gold-bar" />
              <div className="ra3d-forms-brand-row justify-center">
                <div className="flex items-center gap-2.5">
                  <BrandLogo customLogoUrl={logoUrl} size="sm" primaryColor="#b8860b" />
                  <span className="text-sm font-bold" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                    منصة أقسام رعد
                  </span>
                </div>
              </div>
              <Loader2 className="w-8 h-8 animate-spin mx-auto" style={{ color: '#c59b27' }} />
              <div className="space-y-1">
                <h2 className="text-lg font-bold" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                  {examHeading}
                </h2>
                <p className="text-sm" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                  جاري تجهيز أسئلة الاختبار...
                </p>
              </div>
            </div>
          )}

          {/* SUBMITTED CONFIRMATION SCREEN */}
          {phase === 'submitted' && lastAttempt && (
            <div className="ra3d-forms-card ra3d-forms-header-card space-y-5">
              <div className="ra3d-forms-gold-bar" />

              <div className="ra3d-forms-brand-row">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo customLogoUrl={logoUrl} size="sm" primaryColor="#b8860b" />
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold truncate" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                      منصة أقسام رعد
                    </div>
                    <div className="text-xs" data-ra3d-text="gold" style={{ color: '#9a7418' }}>
                      رعد فورمز
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold tabular-nums whitespace-nowrap" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                  إجمالي النقاط {score}/{total}
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="ra3d-forms-title" data-ra3d-text="ink">
                  {examHeading}
                </h1>
                {activeExamSubtitle && (
                  <p className="text-xs font-semibold" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                    {activeExamSubtitle}
                  </p>
                )}
                <p className="text-base font-semibold flex items-center gap-2 pt-1" data-ra3d-text="success" style={{ color: '#15803d' }}>
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>لقد تم تسجيل ردك</span>
                </p>
                <p className="text-sm" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                  تم حفظ محاولة <strong data-ra3d-text="ink" style={{ color: '#202124' }}>{lastAttempt.studentName}</strong> بنجاح بنتيجة{' '}
                  <span className="font-bold tabular-nums" data-ra3d-text="ink" style={{ color: '#202124' }}>
                    {score} من {total} ({percentage}%)
                  </span>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#eceff1]">
                <button
                  type="button"
                  onClick={() => setPhase('review')}
                  className="ra3d-gold-btn text-sm inline-flex items-center gap-2"
                >
                  <Award className="w-4 h-4" />
                  <span>عرض النتيجة</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetForNewAttempt}
                  className="px-4 py-2.5 rounded-md border border-[#dadce0] bg-white hover:bg-[#f8f9fa] text-sm font-semibold transition cursor-pointer"
                  data-ra3d-text="gold"
                  style={{ color: '#9a7418' }}
                >
                  إرسال رد آخر
                </button>
                <button
                  type="button"
                  onClick={handleExitToPicker}
                  className="px-3 py-2 text-sm font-semibold hover:underline cursor-pointer mr-auto"
                  data-ra3d-text="muted"
                  style={{ color: '#5f6368' }}
                >
                  {onDirectExit ? 'إغلاق' : 'العودة للاختبارات'}
                </button>
              </div>
            </div>
          )}

          {/* FORM & REVIEW MODES */}
          {(phase === 'form' || phase === 'review') && (
            <form onSubmit={handleSubmitForm} className="flex flex-col gap-3.5" noValidate>
              {/* HEADER CARD */}
              <div className="ra3d-forms-card ra3d-forms-header-card">
                <div className="ra3d-forms-gold-bar" />

                <div className="ra3d-forms-brand-row">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrandLogo customLogoUrl={logoUrl} size="sm" primaryColor="#b8860b" />
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold truncate" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                        منصة أقسام رعد
                      </div>
                      <div className="text-xs font-semibold" data-ra3d-text="gold" style={{ color: '#9a7418' }}>
                        رعد فورمز · Ra3d Forms
                      </div>
                    </div>
                  </div>

                  {phase === 'review' ? (
                    <div className="text-left shrink-0">
                      <div className="text-[11px] font-semibold" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                        إجمالي النقاط
                      </div>
                      <div className="text-lg font-extrabold tabular-nums" data-ra3d-text="gold" style={{ color: '#9a7418' }}>
                        {score}/{total}
                      </div>
                    </div>
                  ) : (
                    formQuestions.length > 0 && (
                      <div className="text-left shrink-0">
                        <div className="text-[11px] font-semibold" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                          إجمالي النقاط
                        </div>
                        <div className="text-sm font-bold tabular-nums" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                          {answeredCount}/{formQuestions.length}
                        </div>
                      </div>
                    )
                  )}
                </div>

                <h1 className="ra3d-forms-title" data-ra3d-text="ink">
                  {examHeading}
                </h1>

                {activeExamSubtitle && (
                  <p className="text-xs sm:text-sm font-medium mt-1.5" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                    {activeExamSubtitle}
                  </p>
                )}

                {phase === 'form' && formQuestions.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[#eceff1] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span data-ra3d-text="danger" style={{ color: '#d93025' }}>
                      * يشير إلى أن السؤال مطلوب
                    </span>
                    <span className="tabular-nums font-semibold" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                      {formQuestions.length} سؤال · نقطة واحدة لكل سؤال
                    </span>
                  </div>
                )}

                {phase === 'review' && lastAttempt && (
                  <div className="mt-3 pt-3 border-t border-[#eceff1] flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span data-ra3d-text="ink" style={{ color: '#202124' }}>
                        الطالب: <strong>{lastAttempt.studentName}</strong>
                      </span>
                      <span className="font-bold tabular-nums" data-ra3d-text="success" style={{ color: '#15803d' }}>
                        النتيجة: {percentage}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetForNewAttempt}
                      className="ra3d-gold-btn text-xs py-2 px-4 inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إرسال رد آخر</span>
                    </button>
                  </div>
                )}
              </div>

              {/* EMPTY / ERROR STATE */}
              {loadError && formQuestions.length === 0 && (
                <div className="ra3d-forms-card text-center space-y-4">
                  <AlertCircle className="w-10 h-10 mx-auto" style={{ color: '#c59b27' }} />
                  <p className="text-sm font-semibold" data-ra3d-text="ink" style={{ color: '#1f2937' }}>
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={handleExitToPicker}
                    className="ra3d-gold-btn text-sm"
                  >
                    {onDirectExit ? 'إغلاق' : 'العودة للاختبارات'}
                  </button>
                </div>
              )}

              {/* STUDENT NAME CARD */}
              {formQuestions.length > 0 && (
                <div className="ra3d-forms-card space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="ra3d-student-name-input"
                      className="text-base font-semibold flex items-center gap-1"
                      data-ra3d-text="ink"
                      style={{ color: '#202124' }}
                    >
                      <span>اسم الطالب</span>
                      <span data-ra3d-text="danger" style={{ color: '#d93025' }}>*</span>
                    </label>
                    {phase === 'review' && (
                      <span className="text-xs font-bold tabular-nums" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                        إجمالي النقاط {score}/{total}
                      </span>
                    )}
                  </div>

                  {phase === 'form' ? (
                    <>
                      <input
                        id="ra3d-student-name-input"
                        type="text"
                        value={studentName}
                        onChange={(e) => {
                          setStudentName(e.target.value);
                          if (validationError) setValidationError('');
                        }}
                        placeholder="أدخل اسمك الكامل"
                        className="ra3d-input-underline"
                      />
                      {validationError && (
                        <p className="text-xs font-semibold flex items-center gap-1.5" data-ra3d-text="danger" style={{ color: '#d93025' }}>
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{validationError}</span>
                        </p>
                      )}
                    </>
                  ) : (
                    <div
                      className="text-sm font-semibold pb-2 border-b border-dashed border-[#dadce0] max-w-[420px]"
                      data-ra3d-text="ink"
                      style={{ color: '#202124' }}
                    >
                      {lastAttempt?.studentName || studentName}
                    </div>
                  )}
                </div>
              )}

              {/* QUESTION CARDS */}
              {formQuestions.map((entry, qIdx) => {
                const { question } = entry;
                const imgUrl = extractQuestionImageUrl(question);
                const opts =
                  Array.isArray(question.options) && question.options.length > 0
                    ? question.options
                    : ['أ', 'ب', 'ج', 'د'];
                const chosenIdx = phase === 'review'
                  ? lastAttempt?.answers[entry.uid]
                  : answers[entry.uid];
                const correctIdx = getSafeCorrectIndex(question);
                const isQuestionCorrect = typeof chosenIdx === 'number' && chosenIdx === correctIdx;
                const cleanText = String(question.questionText || '').trim();

                return (
                  <div
                    key={entry.uid}
                    className="ra3d-forms-card"
                    style={
                      phase === 'review'
                        ? {
                            borderColor: isQuestionCorrect ? '#86efac' : '#fca5a5',
                          }
                        : undefined
                    }
                  >
                    {/* Question Header & Points */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] font-semibold" data-ra3d-text="muted" style={{ color: '#5f6368' }}>
                          سؤال {qIdx + 1} من {formQuestions.length}
                          {question.section ? ` · ${question.section}` : ''}
                          {question.sourceTitle ? ` · ${question.sourceTitle}` : ''}
                        </div>
                        {cleanText && (
                          <h3 className="text-[15px] sm:text-base font-bold leading-relaxed" data-ra3d-text="ink" style={{ color: '#202124' }}>
                            {cleanText}
                          </h3>
                        )}
                      </div>

                      <span
                        className="text-xs font-bold tabular-nums whitespace-nowrap shrink-0"
                        data-ra3d-text={
                          phase === 'review' ? (isQuestionCorrect ? 'success' : 'danger') : 'muted'
                        }
                        style={{
                          color:
                            phase === 'review'
                              ? isQuestionCorrect
                                ? '#15803d'
                                : '#dc2626'
                              : '#5f6368',
                        }}
                      >
                        {phase === 'review' ? `${isQuestionCorrect ? 1 : 0}/1` : 'نقطة واحدة'}
                      </span>
                    </div>

                    {/* Full Question Image FIRST (above options, zero text overlap) */}
                    {imgUrl && (
                      <div className="ra3d-question-image-wrap">
                        <button
                          type="button"
                          onClick={() => setZoomedImageUrl(imgUrl)}
                          className="w-full block cursor-zoom-in bg-[#fafafa]"
                          aria-label={`تكبير صورة السؤال ${qIdx + 1}`}
                        >
                          <ExamQuestionImage
                            src={imgUrl}
                            alt={`صورة السؤال ${qIdx + 1}`}
                            loading={qIdx < 4 ? 'eager' : 'lazy'}
                            decoding="async"
                          />
                        </button>
                      </div>
                    )}

                    {/* Options Stack Directly BELOW Image */}
                    <div className="ra3d-options-stack mt-3">
                      {opts.map((rawOpt, optIdx) => {
                        const { letter, label } = formatOptionDisplayText(rawOpt, optIdx);
                        const isSelected = chosenIdx === optIdx;
                        const isCorrectOption = optIdx === correctIdx;

                        const rowClasses = ['ra3d-option-row'];
                        if (phase === 'form' && isSelected) {
                          rowClasses.push('is-selected');
                        } else if (phase === 'review') {
                          if (isCorrectOption) {
                            rowClasses.push('is-correct');
                          } else if (isSelected && !isCorrectOption) {
                            rowClasses.push('is-wrong');
                          }
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={phase === 'review'}
                            onClick={() => handleSelectOption(entry.uid, optIdx)}
                            className={rowClasses.join(' ')}
                          >
                            <span
                              className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
                              style={{
                                borderColor:
                                  phase === 'review'
                                    ? isCorrectOption
                                      ? '#16a34a'
                                      : isSelected
                                      ? '#dc2626'
                                      : '#9ca3af'
                                    : isSelected
                                    ? '#c59b27'
                                    : '#70757a',
                                backgroundColor:
                                  phase === 'review' && isCorrectOption
                                    ? '#16a34a'
                                    : phase === 'review' && isSelected && !isCorrectOption
                                    ? '#dc2626'
                                    : 'transparent',
                              }}
                            >
                              {phase === 'form' && isSelected && (
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: '#c59b27' }}
                                />
                              )}
                              {phase === 'review' && isCorrectOption && (
                                <Check className="w-3 h-3 text-white stroke-[3]" data-ra3d-text="white" />
                              )}
                              {phase === 'review' && isSelected && !isCorrectOption && (
                                <X className="w-3 h-3 text-white stroke-[3]" data-ra3d-text="white" />
                              )}
                            </span>

                            <span
                              className="text-sm sm:text-[15px] font-medium flex-1 leading-snug"
                              data-ra3d-text={
                                phase === 'review'
                                  ? isCorrectOption
                                    ? 'success'
                                    : isSelected
                                    ? 'danger'
                                    : 'ink'
                                  : 'ink'
                              }
                              style={{
                                color:
                                  phase === 'review'
                                    ? isCorrectOption
                                      ? '#15803d'
                                      : isSelected
                                      ? '#b91c1c'
                                      : '#202124'
                                    : '#202124',
                              }}
                            >
                              {label === letter ? letter : `${letter}) ${label}`}
                            </span>

                            {phase === 'review' && isCorrectOption && (
                              <span className="text-xs font-bold flex items-center gap-1 shrink-0" data-ra3d-text="success" style={{ color: '#15803d' }}>
                                <CheckCircle2 className="w-4 h-4" />
                                <span>إجابة صحيحة</span>
                              </span>
                            )}
                            {phase === 'review' && isSelected && !isCorrectOption && (
                              <span className="text-xs font-bold flex items-center gap-1 shrink-0" data-ra3d-text="danger" style={{ color: '#dc2626' }}>
                                <XCircle className="w-4 h-4" />
                                <span>اختيارك</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {phase === 'review' && question.explanation && (
                      <div className="mt-4 p-3 rounded-lg bg-[#f8f9fa] border border-[#e5e7eb] text-xs sm:text-sm leading-relaxed" data-ra3d-text="ink" style={{ color: '#374151' }}>
                        <strong style={{ color: '#9a7418' }}>الشرح: </strong>
                        {question.explanation}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* FORM BOTTOM ACTIONS */}
              {formQuestions.length > 0 && phase === 'form' && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button type="submit" className="ra3d-gold-btn text-sm px-8 py-2.5">
                    إرسال
                  </button>

                  {!confirmClearOpen ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearOpen(true)}
                      className="text-sm font-semibold hover:underline px-2 py-1.5 cursor-pointer"
                      data-ra3d-text="gold"
                      style={{ color: '#9a7418' }}
                    >
                      مسح النموذج
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-white border border-[#dadce0] rounded-lg px-3 py-1.5 shadow-sm">
                      <span className="text-xs font-semibold" data-ra3d-text="ink" style={{ color: '#374151' }}>
                        تأكيد المسح؟
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAnswers({});
                          setConfirmClearOpen(false);
                        }}
                        className="text-xs font-bold px-2 py-1 rounded bg-red-600 text-white cursor-pointer"
                        data-ra3d-text="white"
                      >
                        نعم، امسح
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearOpen(false)}
                        className="text-xs font-semibold px-2 py-1 rounded border border-[#dadce0] cursor-pointer"
                        data-ra3d-text="muted"
                        style={{ color: '#5f6368' }}
                      >
                        إلغاء
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* REVIEW BOTTOM ACTIONS */}
              {phase === 'review' && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleResetForNewAttempt}
                    className="ra3d-gold-btn text-sm inline-flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>إرسال رد آخر</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExitToPicker}
                    className="text-sm font-semibold hover:underline px-2 py-1.5 cursor-pointer"
                    data-ra3d-text="muted"
                    style={{ color: '#5f6368' }}
                  >
                    {onDirectExit ? 'إغلاق' : 'العودة للاختبارات'}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>

        <p className="text-center text-[11px] mt-8" data-ra3d-text="muted" style={{ color: '#70757a' }}>
          رعد فورمز · منصة أقسام رعد التعليمية
        </p>

        {/* Lightweight Image Lightbox */}
        {zoomedImageUrl && (
          <div
            onClick={() => setZoomedImageUrl(null)}
            className="fixed inset-0 z-[10010] bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="fixed top-4 left-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              aria-label="إغلاق الصورة المكبرة"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="صورة السؤال مكبرة"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
            />
          </div>
        )}
      </div>,
      document.body
    );
  };

  // Direct launch mode renders only the full-screen portal
  if (directExam) {
    return renderTakeoverPortal();
  }

  // ================= ACTUAL UPLOADED EXAMS PICKER (inside Features modal) =================
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg border border-amber-500/35 bg-amber-500/12 text-amber-400 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </span>
              <h3 className={`text-xl sm:text-2xl font-extrabold ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                رعد فورمز
              </h3>
            </div>
            <p className="raad-text-muted text-xs sm:text-sm">
              اختر أي اختبار مرفوع لفتحه فوراً بنمط النماذج الكلاسيكية بالهوية الذهبية ووضع ملء الشاشة
            </p>
          </div>
          <span className="raad-text-muted text-xs font-semibold tabular-nums whitespace-nowrap">
            {filteredExams.length} من {allUploadedExams.length} اختبار
          </span>
        </div>

        {/* Search + Section + Resource Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 raad-text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الاختبار (مثلاً: التخفيض، الهواوي...)"
              className={`raad-surface raad-border-soft raad-theme-focus w-full pr-9 pl-3 py-2.5 rounded-xl border text-xs sm:text-sm outline-none ${
                isDarkMode ? 'text-white placeholder:text-slate-400' : 'text-slate-900 placeholder:text-slate-500'
              }`}
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedSectionFilter}
              onChange={(e) => {
                setSelectedSectionFilter(e.target.value);
                setSelectedResourceFilter('all');
              }}
              aria-label="تصفية حسب القسم"
              className={`raad-surface raad-border-soft raad-theme-focus w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold outline-none cursor-pointer ${
                isDarkMode ? 'text-white' : 'text-slate-900'
              }`}
            >
              <option value="all">جميع الأقسام</option>
              {sortedSections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              value={selectedResourceFilter}
              onChange={(e) => setSelectedResourceFilter(e.target.value)}
              aria-label="تصفية حسب المصدر"
              className={`raad-surface raad-border-soft raad-theme-focus w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold outline-none cursor-pointer ${
                isDarkMode ? 'text-white' : 'text-slate-900'
              }`}
            >
              <option value="all">جميع المصادر</option>
              {filteredResourcesForDropdown.map((res) => (
                <option key={res.id} value={res.id}>
                  {res.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Uploaded Exams Grid */}
      {filteredExams.length === 0 ? (
        <div className="raad-surface raad-border-soft rounded-2xl border p-8 text-center space-y-2">
          <FileText className="w-8 h-8 mx-auto opacity-50" />
          <p className="text-sm font-bold">
            {allUploadedExams.length === 0
              ? 'لا توجد اختبارات مرفوعة متاحة حالياً.'
              : 'لم يتم العثور على اختبارات تطابق البحث أو التصفية.'}
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredExams.map((exam) => {
            const res = resourceMap.get(exam.resourceId);
            const sec = res ? sectionMap.get(res.sectionId) : undefined;
            const qCount = Array.isArray(exam.questions) ? exam.questions.length : 0;
            const bestAttempt = bestAttemptByExam.get(exam.id);

            return (
              <button
                key={exam.id}
                type="button"
                onClick={() => void handleOpenExam(exam)}
                className={`group text-right raad-surface raad-border-soft raad-card-interactive rounded-2xl border p-5 flex flex-col justify-between gap-4 relative overflow-hidden transition-colors hover:border-amber-500/60 cursor-pointer ${
                  isDarkMode ? 'text-slate-100' : 'text-slate-900 shadow-sm'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-0 h-1"
                  style={{ background: 'linear-gradient(90deg, #b8860b, #d4af37, #f0d27a)' }}
                />

                <div className="space-y-3 w-full pt-1">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkMode
                          ? 'bg-amber-500/12 border-amber-400/25 text-amber-300'
                          : 'bg-amber-50 border-amber-200 text-amber-700'
                      }`}
                    >
                      <FileText className="w-5 h-5" />
                    </div>
                    {bestAttempt && (
                      <span
                        className={`text-[11px] font-bold tabular-nums whitespace-nowrap ${
                          isDarkMode ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      >
                        أفضل نتيجة {bestAttempt.percentage}%
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <h4 className={`text-base font-extrabold leading-snug break-words ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {exam.title}
                    </h4>
                    <div className="raad-text-muted text-xs font-medium leading-relaxed">
                      {sec?.title && <span>{sec.title}</span>}
                      {sec?.title && res?.title && <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>}
                      {res?.title && <span>{res.title}</span>}
                      {qCount > 0 && (
                        <>
                          {(sec?.title || res?.title) && <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>}
                          <span className="tabular-nums">{qCount} سؤال</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="raad-border-soft w-full pt-3 border-t flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold whitespace-nowrap ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                    فتح النموذج
                  </span>
                  <span
                    className={`w-8 h-8 rounded-lg border raad-surface-sub raad-border-soft flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5 ${
                      isDarkMode ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Recent Local Attempts Summary */}
      {savedAttempts.length > 0 && (
        <section className="raad-surface raad-border-soft rounded-2xl border p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className={`text-sm font-extrabold flex items-center gap-2 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              <Clock className="w-4 h-4 text-amber-400" />
              <span>آخر محاولاتك في رعد فورمز</span>
            </h4>
            <span className="raad-text-muted text-xs tabular-nums">
              {savedAttempts.length} محاولة
            </span>
          </div>
          <div className="divide-y divide-slate-500/15">
            {savedAttempts.slice(0, 5).map((att) => (
              <div key={att.id} className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="min-w-0">
                  <div className="font-bold truncate">{att.examTitle}</div>
                  <div className="raad-text-muted text-[11px]">{att.studentName}</div>
                </div>
                <div className="text-left shrink-0 tabular-nums font-bold">
                  <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                    {att.score}/{att.totalQuestions}
                  </span>
                  <span aria-hidden="true" className="mx-1.5 opacity-40">·</span>
                  <span className={isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}>
                    {att.percentage}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full-Screen Takeover Portal */}
      {renderTakeoverPortal()}
    </div>
  );
};
