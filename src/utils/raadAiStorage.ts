import { ContentItem, ExamAttempt, ExamQuestion, ResourceItem, SectionItem, StudentUser } from '../types';
import { getCachedExamAttempts } from './examAttemptsCache';
import {
  buildLocalQuestionIndex,
  normalizeArabicMathText,
  searchQuestionsByText,
} from './questionSearchEngine';

export interface RaadAiQuizPayload {
  title: string;
  description: string;
  section: 'كمي' | 'لفظي' | 'مختلط';
  difficulty: string;
  topic?: string;
  source: 'local' | 'ai' | 'hybrid';
  questions: ExamQuestion[];
  durationMinutes: number;
  notice?: string;
  breakdown?: {
    verbal: number;
    quant: number;
  };
}

export interface RaadAiStudyDay {
  day: number;
  label: string;
  focus: string;
  tasks: string[];
  tip?: string;
}

export interface RaadAiStudyPlan {
  id: string;
  title: string;
  summary: string;
  examDate: string;
  dailyHours: string;
  stage: 'تأسيس' | 'حل وتدريب فقط';
  days: RaadAiStudyDay[];
  createdAt: string;
}

export interface RaadAiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  hasImage?: boolean;
  imageLabel?: string;
  isError?: boolean;
  quiz?: RaadAiQuizPayload;
  studyPlan?: RaadAiStudyPlan;
}

export interface RaadAiThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: RaadAiMessage[];
}

const CHATS_STORAGE_KEY = 'raad_ai_chats_v1';
const SCHEDULES_STORAGE_KEY = 'raad_ai_schedules_v1';
const EXPLANATIONS_CACHE_KEY = 'raad_ai_q_explanations_v1';
const QUIZZES_CACHE_KEY = 'raad_ai_quizzes_cache_v1';
const MAX_STORED_THREADS = 25;
const MAX_MESSAGES_PER_THREAD = 60;
const MAX_STORED_SCHEDULES = 15;
const MAX_CACHED_EXPLANATIONS = 160;
const MAX_CACHED_QUIZZES = 20;

function safeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeScopeId(userId?: string | null): string {
  const clean = String(userId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean.slice(0, 80);
}

function getScopedChatsKey(userId?: string | null): string {
  const sid = sanitizeScopeId(userId);
  return sid ? `${CHATS_STORAGE_KEY}_${sid}` : CHATS_STORAGE_KEY;
}

function getScopedSchedulesKey(userId?: string | null): string {
  const sid = sanitizeScopeId(userId);
  return sid ? `${SCHEDULES_STORAGE_KEY}_${sid}` : SCHEDULES_STORAGE_KEY;
}

export function createEmptyRaadThread(title = 'محادثة جديدة'): RaadAiThread {
  const now = new Date().toISOString();
  return {
    id: safeId('chat'),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function loadRaadThreads(userId?: string | null): RaadAiThread[] {
  try {
    const scopedKey = getScopedChatsKey(userId);
    const raw =
      localStorage.getItem(scopedKey) ||
      (scopedKey !== CHATS_STORAGE_KEY ? localStorage.getItem(CHATS_STORAGE_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is RaadAiThread => Boolean(t && typeof t.id === 'string' && Array.isArray(t.messages)))
      .slice(0, MAX_STORED_THREADS);
  } catch {
    return [];
  }
}

export function saveRaadThreads(threads: RaadAiThread[], userId?: string | null): void {
  try {
    const trimmed = threads.slice(0, MAX_STORED_THREADS).map((t) => ({
      ...t,
      messages: t.messages.slice(-MAX_MESSAGES_PER_THREAD).map((m) => ({
        ...m,
        // Keep history lightweight in localStorage (no raw base64 blobs stored!)
        text: String(m.text || '').slice(0, 8000),
      })),
    }));
    localStorage.setItem(getScopedChatsKey(userId), JSON.stringify(trimmed));
  } catch {
    // Graceful ignore if storage quota is full
  }
}

export function clearAllRaadThreads(userId?: string | null): void {
  try {
    localStorage.removeItem(getScopedChatsKey(userId));
    if (!sanitizeScopeId(userId)) {
      localStorage.removeItem(CHATS_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadSavedStudyPlans(userId?: string | null): RaadAiStudyPlan[] {
  try {
    const scopedKey = getScopedSchedulesKey(userId);
    const raw =
      localStorage.getItem(scopedKey) ||
      (scopedKey !== SCHEDULES_STORAGE_KEY ? localStorage.getItem(SCHEDULES_STORAGE_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is RaadAiStudyPlan => Boolean(p && typeof p.id === 'string' && Array.isArray(p.days)))
      .slice(0, MAX_STORED_SCHEDULES);
  } catch {
    return [];
  }
}

export function saveStudyPlanLocally(plan: RaadAiStudyPlan, userId?: string | null): RaadAiStudyPlan[] {
  const existing = loadSavedStudyPlans(userId).filter((p) => p.id !== plan.id);
  const next = [plan, ...existing].slice(0, MAX_STORED_SCHEDULES);
  try {
    localStorage.setItem(getScopedSchedulesKey(userId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteSavedStudyPlan(planId: string, userId?: string | null): RaadAiStudyPlan[] {
  const next = loadSavedStudyPlans(userId).filter((p) => p.id !== planId);
  try {
    localStorage.setItem(getScopedSchedulesKey(userId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/**
 * Purges ALL local Raad AI data (chats, study schedules, and cached records) for a deleted student.
 */
export function purgeAllRaadAiDataForStudent(candidateIds: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanIds = candidateIds.map((id) => sanitizeScopeId(id)).filter(Boolean);
    for (const cid of cleanIds) {
      localStorage.removeItem(`${CHATS_STORAGE_KEY}_${cid}`);
      localStorage.removeItem(`${SCHEDULES_STORAGE_KEY}_${cid}`);
    }
    // Also remove any unscoped Raad AI cache keys matching the deleted student on this device
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        cleanIds.some(
          (cid) =>
            k.startsWith(`raad_ai_`) && (k.endsWith(`_${cid}`) || k.includes(`_${cid}_`))
        )
      ) {
        localStorage.removeItem(k);
      }
    }
    // If deleting the active signed-in session on this browser, also clear global unscoped keys
    try {
      const activeRaw =
        localStorage.getItem('raad_student_auth_session') ||
        localStorage.getItem('raad_student_session');
      if (activeRaw) {
        const parsed = JSON.parse(activeRaw) as { id?: string; telegramId?: string | number };
        const activeId = sanitizeScopeId(parsed?.id);
        const activeTg = parsed?.telegramId ? sanitizeScopeId(`tg_${parsed.telegramId}`) : '';
        if (cleanIds.some((cid) => cid === activeId || (activeTg && cid === activeTg))) {
          localStorage.removeItem(CHATS_STORAGE_KEY);
          localStorage.removeItem(SCHEDULES_STORAGE_KEY);
          localStorage.removeItem(EXPLANATIONS_CACHE_KEY);
          localStorage.removeItem(QUIZZES_CACHE_KEY);
        }
      }
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

/**
 * Unbiased Fisher-Yates shuffle returning a new array.
 */
export function fisherYatesShuffle<T>(arr: T[]): T[] {
  const pool = [...arr];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

const VERBAL_BANK_REGEX =
  /(لفظي|تناظر|إكمال جمل|اكمال جمل|خطأ سياق|خطا سياق|مفردة شاذة|استيعاب مقروء|استيعاب المقروء)/;
const QUANT_BANK_HINT_REGEX =
  /(كمي|جبر|هندس|نسب|حساب|احصاء|إحصاء|متتابع|مقارن|معادل|سرع|احتمال|مساح|محيط|زواي|زاوي|مثلث|دائر|مربع|مستطيل|تخفيض|هواوي|تأسيس|قدرات|تسريب|تجميع|نماذج|بنك)/;

function isValidPlatformQuestion(q: ExamQuestion | null, imageUrl?: string): q is ExamQuestion {
  if (!q) return false;
  const hasImage = Boolean((imageUrl && imageUrl.trim()) || (q.imageUrl && q.imageUrl.trim()));
  const hasPrompt = Boolean(q.questionText && q.questionText.trim());
  const hasOptions = Array.isArray(q.options) && q.options.filter(Boolean).length >= 2;
  return (hasImage || hasPrompt) && hasOptions;
}

function buildSourceLabel(resourceTitle: string, examTitle: string, sectionTitle: string): string {
  const cleanRes = resourceTitle && resourceTitle !== 'مصادر المنصة' ? resourceTitle.trim() : '';
  const cleanExam = examTitle && examTitle !== 'عنصر بدون عنوان' ? examTitle.trim() : '';
  if (cleanRes && cleanExam) return `${cleanRes} — ${cleanExam}`;
  if (cleanExam) return cleanExam;
  if (cleanRes) return cleanRes;
  return sectionTitle || 'بنك منصة أقسام رعد';
}

export interface RandomQuantDrawResult {
  questions: ExamQuestion[];
  availableTotal: number;
  requestedCount: number;
  shortageMessage?: string;
}

/**
 * Randomly draws real quantitative (كمي) questions from uploaded platform images & exams
 * using Fisher-Yates shuffle with zero duplicates.
 * Preserves full question fields: imageUrl, options, correctOptionIndex, explanation, sourceTitle.
 * Never generates or invents questions.
 */
export function drawRandomQuantQuestionsFromPlatform(params: {
  count: number;
  topic?: string;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): RandomQuantDrawResult {
  const requestedCount = Math.min(25, Math.max(0, Math.round(Number(params.count) || 0)));
  if (requestedCount <= 0) {
    return { questions: [], availableTotal: 0, requestedCount: 0 };
  }

  const { topic, sections, resources, contentItems } = params;
  const records = buildLocalQuestionIndex({ sections, resources, contentItems });
  if (records.length === 0) {
    return {
      questions: [],
      availableTotal: 0,
      requestedCount,
      shortageMessage: `لا توجد أسئلة كمي مرفوعة حالياً في بنك المنصة (المتوفر: 0 من أصل ${requestedCount}).`,
    };
  }

  const isVerbalRecord = (rec: (typeof records)[number]): boolean => {
    if (rec.question?.section === 'لفظي') return true;
    if (rec.question?.section === 'كمي') return false;
    const metaHay = `${rec.normalizedSection} ${rec.normalizedResource} ${rec.normalizedTitle}`;
    if (VERBAL_BANK_REGEX.test(metaHay)) return true;
    // If it has no image and its text clearly looks like a verbal prompt without quant hint
    if (!rec.imageUrl && VERBAL_BANK_REGEX.test(rec.normalizedQuestion)) return true;
    return false;
  };

  const isQuantCandidate = (rec: (typeof records)[number]): boolean => {
    if (rec.kind !== 'exam_question' || !rec.question) return false;
    if (!isValidPlatformQuestion(rec.question, rec.imageUrl)) return false;
    if (isVerbalRecord(rec)) return false;
    if (rec.question.section === 'كمي') return true;
    if (rec.imageUrl && rec.imageUrl.trim()) return true;
    const metaHay = `${rec.normalizedSection} ${rec.normalizedResource} ${rec.normalizedTitle}`;
    return QUANT_BANK_HINT_REGEX.test(metaHay) || !VERBAL_BANK_REGEX.test(rec.normalizedQuestion);
  };

  const seenDedupKeys = new Set<string>();
  const quantWithImages: ExamQuestion[] = [];
  const quantTextOnly: ExamQuestion[] = [];

  const pushUniqueQuant = (rec: (typeof records)[number]) => {
    if (!isQuantCandidate(rec) || !rec.question) return;
    const cleanImg = (rec.imageUrl || rec.question.imageUrl || '').trim();
    const dedupKey = cleanImg
      ? `img::${cleanImg}`
      : `txt::${normalizeArabicMathText(rec.question.questionText || '')}`;
    if (!dedupKey || dedupKey === 'txt::' || seenDedupKeys.has(dedupKey)) return;
    seenDedupKeys.add(dedupKey);

    const sourceTitle = buildSourceLabel(rec.resourceTitle, rec.examTitle, rec.sectionTitle);
    const preserved: ExamQuestion = {
      ...rec.question,
      id: rec.question.id || rec.key,
      imageUrl: cleanImg,
      options: [...rec.question.options],
      correctOptionIndex: rec.question.correctOptionIndex,
      explanation: rec.question.explanation || '',
      section: 'كمي',
      sourceTitle,
    };

    if (cleanImg) {
      quantWithImages.push(preserved);
    } else {
      quantTextOnly.push(preserved);
    }
  };

  const normTopic = normalizeArabicMathText(topic || '');
  if (normTopic) {
    const topicMatches = searchQuestionsByText(topic || '', records, { maxResults: Math.max(requestedCount * 8, 60) });
    topicMatches.forEach((m) => pushUniqueQuant(m.record));
    // Also consider the rest of the quant bank ONLY if topic matches weren't enough
    const remainingWithImages: ExamQuestion[] = [];
    const remainingTextOnly: ExamQuestion[] = [];
    const topicMatchedCount = quantWithImages.length + quantTextOnly.length;

    if (topicMatchedCount < requestedCount) {
      for (const rec of records) {
        if (!isQuantCandidate(rec) || !rec.question) continue;
        const cleanImg = (rec.imageUrl || rec.question.imageUrl || '').trim();
        const dedupKey = cleanImg
          ? `img::${cleanImg}`
          : `txt::${normalizeArabicMathText(rec.question.questionText || '')}`;
        if (!dedupKey || dedupKey === 'txt::' || seenDedupKeys.has(dedupKey)) continue;
        seenDedupKeys.add(dedupKey);
        const preserved: ExamQuestion = {
          ...rec.question,
          id: rec.question.id || rec.key,
          imageUrl: cleanImg,
          options: [...rec.question.options],
          correctOptionIndex: rec.question.correctOptionIndex,
          explanation: rec.question.explanation || '',
          section: 'كمي',
          sourceTitle: buildSourceLabel(rec.resourceTitle, rec.examTitle, rec.sectionTitle),
        };
        if (cleanImg) remainingWithImages.push(preserved);
        else remainingTextOnly.push(preserved);
      }
    }

    const ordered = [
      ...fisherYatesShuffle(quantWithImages),
      ...fisherYatesShuffle(quantTextOnly),
      ...fisherYatesShuffle(remainingWithImages),
      ...fisherYatesShuffle(remainingTextOnly),
    ];
    const picked = ordered.slice(0, requestedCount);
    const availableTotal = ordered.length;
    return {
      questions: picked,
      availableTotal,
      requestedCount,
      ...(availableTotal < requestedCount
        ? {
            shortageMessage:
              availableTotal === 0
                ? `لا توجد أسئلة كمي مرفوعة حالياً في بنك المنصة (المتوفر: 0 من أصل ${requestedCount}).`
                : `المتوفر حالياً في بنك أسئلة الكمي بالمنصة ${availableTotal} سؤالاً فقط من أصل ${requestedCount} مطلوباً — تم إدراج جميع الأسئلة المتاحة بدون تكرار.`,
          }
        : {}),
    };
  }

  for (const rec of records) {
    pushUniqueQuant(rec);
  }

  const orderedPool = [
    ...fisherYatesShuffle(quantWithImages),
    ...fisherYatesShuffle(quantTextOnly),
  ];
  const availableTotal = orderedPool.length;
  const picked = orderedPool.slice(0, requestedCount);

  return {
    questions: picked,
    availableTotal,
    requestedCount,
    ...(availableTotal < requestedCount
      ? {
          shortageMessage:
            availableTotal === 0
              ? `لا توجد أسئلة كمي مرفوعة حالياً في بنك المنصة (المتوفر: 0 من أصل ${requestedCount}).`
              : `المتوفر حالياً في بنك أسئلة الكمي بالمنصة ${availableTotal} سؤالاً فقط من أصل ${requestedCount} مطلوباً — تم إدراج جميع الأسئلة المتاحة بدون تكرار.`,
        }
      : {}),
  };
}

/**
 * Interleaves verbal (لفظي) and quantitative (كمي) questions while keeping every question's section tag.
 */
export function mergeMixedQuizQuestions(
  verbalQs: ExamQuestion[],
  quantQs: ExamQuestion[]
): { questions: ExamQuestion[]; verbal: number; quant: number } {
  const taggedVerbal: ExamQuestion[] = verbalQs.map((q) => ({ ...q, section: 'لفظي' }));
  const taggedQuant: ExamQuestion[] = quantQs.map((q) => ({ ...q, section: 'كمي' }));
  const merged: ExamQuestion[] = [];
  const maxLen = Math.max(taggedVerbal.length, taggedQuant.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < taggedVerbal.length) merged.push(taggedVerbal[i]);
    if (i < taggedQuant.length) merged.push(taggedQuant[i]);
  }
  return {
    questions: merged,
    verbal: taggedVerbal.length,
    quant: taggedQuant.length,
  };
}

/**
 * Builds a custom quiz from locally indexed platform questions FIRST (0 Firestore reads / 0 AI calls).
 * - For 'كمي': ALWAYS returns real platform quant questions via Fisher-Yates (even if fewer than requested, with a shortage notice).
 * - For 'لفظي': returns null if local verbal bank doesn't have enough matching verbal questions so AI can generate verbal only.
 * - For 'مختلط': returns local mixed quiz ONLY when local verbal bank already satisfies verbalCount.
 */
export function buildLocalPlatformQuiz(params: {
  section: 'كمي' | 'لفظي' | 'مختلط';
  count: number;
  difficulty: string;
  topic?: string;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): RaadAiQuizPayload | null {
  const { section, count, difficulty, topic, sections, resources, contentItems } = params;
  const clampedCount = Math.min(25, Math.max(3, Math.round(Number(count) || 5)));

  if (section === 'كمي') {
    const quantDraw = drawRandomQuantQuestionsFromPlatform({
      count: clampedCount,
      topic,
      sections,
      resources,
      contentItems,
    });
    if (quantDraw.questions.length === 0) return null;
    return {
      title: `اختبار كمي${topic?.trim() ? ` — ${topic.trim()}` : ''} (${quantDraw.questions.length} أسئلة)`,
      description: `تم السحب عشوائياً من صور واختبارات الكمي المرفوعة في منصة أقسام رعد • مستوى ${difficulty}`,
      section: 'كمي',
      difficulty,
      topic: topic?.trim() || undefined,
      source: 'local',
      questions: quantDraw.questions,
      durationMinutes: Math.max(5, Math.ceil(quantDraw.questions.length * 1.5)),
      notice: quantDraw.shortageMessage,
      breakdown: { verbal: 0, quant: quantDraw.questions.length },
    };
  }

  const records = buildLocalQuestionIndex({ sections, resources, contentItems });
  if (records.length === 0) return null;

  const normTopic = normalizeArabicMathText(topic || '');
  const normVerbal = normalizeArabicMathText('لفظي');

  const collectLocalVerbal = (needed: number): ExamQuestion[] => {
    const pool: ExamQuestion[] = [];
    const seenKeys = new Set<string>();
    const sourceRecords = normTopic
      ? searchQuestionsByText(`${topic || ''} لفظي`, records, { maxResults: needed * 6 }).map((r) => r.record)
      : records;

    for (const rec of sourceRecords) {
      if (rec.kind !== 'exam_question' || !rec.question) continue;
      if (!isValidPlatformQuestion(rec.question, rec.imageUrl)) continue;
      const haystack = `${rec.normalizedSection} ${rec.normalizedResource} ${rec.normalizedTitle} ${rec.normalizedQuestion}`;
      const isVerbal = rec.question.section === 'لفظي' || haystack.includes(normVerbal) || VERBAL_BANK_REGEX.test(haystack);
      if (!isVerbal) continue;
      const cleanImg = (rec.imageUrl || rec.question.imageUrl || '').trim();
      const dedupKey = cleanImg ? `img::${cleanImg}` : `txt::${normalizeArabicMathText(rec.question.questionText || '')}`;
      if (!dedupKey || dedupKey === 'txt::' || seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      pool.push({
        ...rec.question,
        id: rec.question.id || rec.key,
        imageUrl: cleanImg,
        section: 'لفظي',
        sourceTitle: buildSourceLabel(rec.resourceTitle, rec.examTitle, rec.sectionTitle),
      });
    }
    if (pool.length < needed) return [];
    return fisherYatesShuffle(pool).slice(0, needed);
  };

  if (section === 'لفظي') {
    const pickedVerbal = collectLocalVerbal(clampedCount);
    if (pickedVerbal.length < clampedCount) return null;
    return {
      title: `اختبار لفظي${topic?.trim() ? ` — ${topic.trim()}` : ''} (${pickedVerbal.length} أسئلة)`,
      description: `تم السحب عشوائياً من بنك أسئلة اللفظي في منصة أقسام رعد • مستوى ${difficulty}`,
      section: 'لفظي',
      difficulty,
      topic: topic?.trim() || undefined,
      source: 'local',
      questions: pickedVerbal,
      durationMinutes: Math.max(5, Math.ceil(pickedVerbal.length * 1.5)),
      breakdown: { verbal: pickedVerbal.length, quant: 0 },
    };
  }

  // section === 'مختلط': only return pure-local if BOTH local verbal satisfies verbalCount AND platform quant has questions
  const verbalCount = Math.ceil(clampedCount / 2);
  const quantCount = Math.floor(clampedCount / 2);
  const pickedVerbal = collectLocalVerbal(verbalCount);
  if (pickedVerbal.length < verbalCount) return null;

  const quantDraw = drawRandomQuantQuestionsFromPlatform({
    count: quantCount,
    topic,
    sections,
    resources,
    contentItems,
  });
  if (quantDraw.questions.length === 0) return null;

  const merged = mergeMixedQuizQuestions(pickedVerbal, quantDraw.questions);
  return {
    title: `اختبار مختلط (${merged.verbal} لفظي + ${merged.quant} كمي)`,
    description: `لفظي من بنك المنصة (${merged.verbal}) + كمي من صور واختبارات المنصة (${merged.quant}) • مستوى ${difficulty}`,
    section: 'مختلط',
    difficulty,
    topic: topic?.trim() || undefined,
    source: 'local',
    questions: merged.questions,
    durationMinutes: Math.max(5, Math.ceil(merged.questions.length * 1.5)),
    notice: quantDraw.shortageMessage,
    breakdown: { verbal: merged.verbal, quant: merged.quant },
  };
}

/**
 * Strictly separates, slices, and tops up AI-returned questions so that:
 * - For 'مختلط': verbalCount = Math.ceil(totalCount / 2), quantCount = Math.floor(totalCount / 2)
 * - Every question carries section: 'لفظي' | 'كمي'
 * - Total questions never exceeds totalCount, and missing slots are filled from matching local bank section.
 */
export function enforceExactQuizSplitAndCount(params: {
  questions: ExamQuestion[];
  section: 'كمي' | 'لفظي' | 'مختلط';
  totalCount: number;
  topic?: string;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): { questions: ExamQuestion[]; verbal: number; quant: number } {
  const { section, topic, sections, resources, contentItems } = params;
  const targetTotal = Math.min(25, Math.max(3, Math.round(Number(params.totalCount) || 5)));
  const verbalTarget = section === 'مختلط' ? Math.ceil(targetTotal / 2) : section === 'لفظي' ? targetTotal : 0;
  const quantTarget = section === 'مختلط' ? Math.floor(targetTotal / 2) : section === 'كمي' ? targetTotal : 0;

  const verbalHintRegex = /(تناظر|إكمال|اكمال|خطأ سياق|مفردة شاذة|استيعاب|جملة|معنى|ضد|مرادف|علاقة بين|الكلمتين|الفراغ)/;
  const classify = (q: ExamQuestion): 'لفظي' | 'كمي' => {
    if (section === 'لفظي') return 'لفظي';
    if (section === 'كمي') return 'كمي';
    if (q.section === 'لفظي') return 'لفظي';
    if (q.section === 'كمي') return 'كمي';
    return verbalHintRegex.test(q.questionText || '') ? 'لفظي' : 'كمي';
  };

  const seenTexts = new Set<string>();
  const verbalQs: ExamQuestion[] = [];
  const quantQs: ExamQuestion[] = [];

  const addIfUnique = (q: ExamQuestion, forcedSection: 'لفظي' | 'كمي') => {
    const textKey = normalizeArabicMathText(q.questionText || q.imageUrl || q.id || '');
    if (!textKey || seenTexts.has(textKey)) return;
    if (forcedSection === 'لفظي' && verbalQs.length >= verbalTarget) return;
    if (forcedSection === 'كمي' && quantQs.length >= quantTarget) return;
    seenTexts.add(textKey);
    const tagged: ExamQuestion = { ...q, section: forcedSection };
    if (forcedSection === 'لفظي') verbalQs.push(tagged);
    else quantQs.push(tagged);
  };

  for (const q of params.questions || []) {
    addIfUnique(q, classify(q));
  }

  // Fill any shortfall strictly from the SAME section's local platform bank
  if (verbalQs.length < verbalTarget || quantQs.length < quantTarget) {
    const records = buildLocalQuestionIndex({ sections, resources, contentItems });
    const normVerbal = normalizeArabicMathText('لفظي');
    const normQuant = normalizeArabicMathText('كمي');
    const candidateRecords = topic?.trim()
      ? [
          ...searchQuestionsByText(topic.trim(), records, { maxResults: targetTotal * 8 }).map((r) => r.record),
          ...records,
        ]
      : records;

    for (const rec of candidateRecords) {
      if (verbalQs.length >= verbalTarget && quantQs.length >= quantTarget) break;
      if (rec.kind !== 'exam_question' || !rec.question) continue;
      const optsOk = Array.isArray(rec.question.options) && rec.question.options.filter(Boolean).length >= 2;
      if (!optsOk) continue;
      const hay = `${rec.normalizedSection} ${rec.normalizedResource} ${rec.normalizedTitle} ${rec.normalizedQuestion}`;
      if (verbalQs.length < verbalTarget && hay.includes(normVerbal)) {
        addIfUnique({ ...rec.question, id: rec.question.id || rec.key }, 'لفظي');
      } else if (quantQs.length < quantTarget && hay.includes(normQuant)) {
        addIfUnique({ ...rec.question, id: rec.question.id || rec.key }, 'كمي');
      }
    }
  }

  const finalQuestions: ExamQuestion[] = [];
  if (section === 'مختلط') {
    const maxLen = Math.max(verbalQs.length, quantQs.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < verbalQs.length) finalQuestions.push(verbalQs[i]);
      if (i < quantQs.length) finalQuestions.push(quantQs[i]);
    }
  } else {
    finalQuestions.push(...verbalQs, ...quantQs);
  }

  const trimmed = finalQuestions.slice(0, targetTotal);
  return {
    questions: trimmed,
    verbal: trimmed.filter((q) => q.section === 'لفظي').length,
    quant: trimmed.filter((q) => q.section === 'كمي').length,
  };
}

export function quizPayloadToContentItem(quiz: RaadAiQuizPayload): ContentItem {
  return {
    id: `raad_ai_exam_${Date.now()}`,
    resourceId: 'raad_ai_generated',
    type: 'exam',
    title: quiz.title,
    description: quiz.description,
    questions: quiz.questions,
    durationMinutes: quiz.durationMinutes,
    targetPercentage: 85,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Compresses an uploaded/pasted image client-side before sending to /api/raad-ai
 * (max 1024px, medium JPEG quality) to cut payload size, upload time, and TPM tokens.
 */
export async function compressImageForAi(
  file: File
): Promise<{ dataUrl: string; mimeType: string; label: string; contentHash: string }> {
  const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/jpg']);
  if (!allowed.has(file.type.toLowerCase())) {
    throw new Error('صيغة الصورة غير مدعومة. يرجى اختيار صورة PNG أو JPG أو WebP.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('حجم الصورة كبير جداً. يرجى اختيار صورة أقل من 12 ميجابايت.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذّر معالجة الصورة المرفقة.'));
    el.src = rawDataUrl;
  });

  const maxDim = 1024;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذّر تجهيز الصورة للإرسال.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const outMime = 'image/jpeg';
  let compressed = canvas.toDataURL(outMime, 0.72);
  // Extra lightweight pass for very dense screenshots (> ~320KB binary)
  if (compressed.length > 430_000) {
    compressed = canvas.toDataURL(outMime, 0.58);
  }
  // Compute stable short content hash using length + sampled slices for speed
  const sample = `${compressed.length}:${compressed.slice(0, 2000)}:${compressed.slice(
    Math.floor(compressed.length / 2),
    Math.floor(compressed.length / 2) + 2000
  )}:${compressed.slice(-2000)}`;
  const contentHash = `img_${shortHash(sample)}`;

  return {
    dataUrl: compressed,
    mimeType: outMime,
    label: file.name || 'لقطة شاشة مرفقة',
    contentHash,
  };
}

export interface CachedQuestionExplanation {
  explanation: string;
  savedAt: number;
}

/** Simple deterministic hash so identical questions share one cached explanation key. */
function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function buildQuestionExplanationCacheKey(q: ExamQuestion, imageUrl?: string): string {
  const normalizedText = normalizeArabicMathText(q.questionText || '');
  const optsKey = Array.isArray(q.options)
    ? q.options.map((o) => normalizeArabicMathText(o)).join('|')
    : '';
  const imgKey = (imageUrl || q.imageUrl || '').trim();
  const base = `${q.id || ''}::${normalizedText}::${optsKey}::${q.correctOptionIndex ?? 0}::${imgKey}`;
  return `qx_${shortHash(base)}`;
}

export function buildImageExplanationCacheKey(contentHash: string, promptText?: string): string {
  const normPrompt = normalizeArabicMathText(promptText || '');
  return `im_${shortHash(`${contentHash}::${normPrompt}`)}`;
}

export function buildQuizCacheKey(params: {
  section: 'كمي' | 'لفظي' | 'مختلط';
  count: number;
  difficulty: string;
  topic?: string;
}): string {
  const ver = params.section === 'مختلط' ? 'v3_vf_bank' : 'v2_vonly';
  const base = `${ver}::${params.section}::${params.count}::${params.difficulty}::${normalizeArabicMathText(
    params.topic || ''
  )}`;
  return `qz_${shortHash(base)}`;
}

export function getCachedGeneratedQuiz(key: string): RaadAiQuizPayload | null {
  try {
    const raw = localStorage.getItem(QUIZZES_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { quiz: RaadAiQuizPayload; savedAt: number }>;
    const entry = map?.[key];
    if (entry?.quiz && Array.isArray(entry.quiz.questions) && entry.quiz.questions.length > 0) {
      return entry.quiz;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedGeneratedQuiz(key: string, quiz: RaadAiQuizPayload): void {
  if (!key || !quiz?.questions?.length) return;
  try {
    const raw = localStorage.getItem(QUIZZES_CACHE_KEY);
    const map: Record<string, { quiz: RaadAiQuizPayload; savedAt: number }> = raw ? JSON.parse(raw) : {};
    map[key] = { quiz, savedAt: Date.now() };
    const entries = Object.entries(map);
    if (entries.length > MAX_CACHED_QUIZZES) {
      entries.sort((a, b) => (b[1]?.savedAt || 0) - (a[1]?.savedAt || 0));
      const trimmed: Record<string, { quiz: RaadAiQuizPayload; savedAt: number }> = {};
      for (const [k, v] of entries.slice(0, MAX_CACHED_QUIZZES)) {
        trimmed[k] = v;
      }
      localStorage.setItem(QUIZZES_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(QUIZZES_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function loadCachedExplanationsMap(): Record<string, CachedQuestionExplanation> {
  try {
    const raw = localStorage.getItem(EXPLANATIONS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, CachedQuestionExplanation>;
  } catch {
    return {};
  }
}

export function getCachedQuestionExplanation(key: string): string | null {
  const map = loadCachedExplanationsMap();
  const entry = map[key];
  return entry && typeof entry.explanation === 'string' && entry.explanation.trim()
    ? entry.explanation
    : null;
}

export function saveCachedQuestionExplanation(key: string, explanation: string): void {
  const clean = String(explanation || '').trim().slice(0, 6000);
  if (!key || !clean) return;
  try {
    const map = loadCachedExplanationsMap();
    map[key] = { explanation: clean, savedAt: Date.now() };
    const entries = Object.entries(map);
    if (entries.length > MAX_CACHED_EXPLANATIONS) {
      entries.sort((a, b) => (b[1]?.savedAt || 0) - (a[1]?.savedAt || 0));
      const trimmed: Record<string, CachedQuestionExplanation> = {};
      for (const [k, v] of entries.slice(0, MAX_CACHED_EXPLANATIONS)) {
        trimmed[k] = v;
      }
      localStorage.setItem(EXPLANATIONS_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(EXPLANATIONS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors gracefully
  }
}

/**
 * Safely captures a question image URL into a lightweight JPEG data URL for AI vision explanation.
 * Falls back to null if CORS or decoding fails so text-only explanation still proceeds.
 */
export async function tryConvertImageUrlToDataUrl(rawUrl: string): Promise<{ data: string; mimeType: string } | null> {
  const url = String(rawUrl || '').trim();
  if (!url) return null;

  if (url.startsWith('data:image/')) {
    const mimeMatch = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(url);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase().replace('image/jpg', 'image/jpeg') : 'image/jpeg';
    if (['image/png', 'image/jpeg', 'image/webp'].includes(mimeType) && url.length < 4_500_000) {
      return { data: url, mimeType };
    }
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const maxDim = 960;
        let { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          resolve(null);
          return;
        }
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve({ data: dataUrl, mimeType: 'image/jpeg' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export class RaadAiClientError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    opts?: { status?: number; code?: string; retryAfterSeconds?: number }
  ) {
    super(message);
    this.name = 'RaadAiClientError';
    this.status = opts?.status ?? 500;
    this.code = opts?.code;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
  }
}

const JSON_REQUEST_TIMEOUT_MS = 90_000;

export async function postRaadAiJson(
  payload: Record<string, unknown>,
  externalSignal?: AbortSignal
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, JSON_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch('/api/raad-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data?.ok === false) {
      const retryAfter =
        typeof data?.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
          ? Math.round(data.retryAfterSeconds)
          : res.status === 429
          ? 20
          : undefined;
      throw new RaadAiClientError(
        typeof data?.error === 'string' && data.error.trim()
          ? data.error
          : 'تعذّر إتمام الطلب حالياً. يرجى الضغط على «إعادة المحاولة».',
        {
          status: res.status,
          code: typeof data?.code === 'string' ? data.code : res.status === 429 ? 'RATE_LIMITED' : undefined,
          retryAfterSeconds: retryAfter,
        }
      );
    }
    return data;
  } catch (err) {
    if (timedOut) {
      throw new RaadAiClientError('تعذّر إكمال الاتصال بالخادم. يرجى الضغط على «إعادة المحاولة».', {
        status: 504,
        code: 'CONNECTION_INTERRUPTED',
      });
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/** Simple JSON request helper for chat & explain — reads data.reply directly without SSE streaming. */
export async function requestRaadAiReply(params: {
  payload: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<string> {
  const data = await postRaadAiJson(params.payload, params.signal);
  const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
  if (!reply) {
    throw new RaadAiClientError(
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'لم يُرجع الخادم رداً نصياً واضحاً. يرجى إعادة المحاولة.',
      {
        status: 502,
        code: 'EMPTY_REPLY',
      }
    );
  }
  return reply;
}

// ---------------- Live Context Snapshot Builder (0 onSnapshot listeners) ----------------
export interface RaadAiContextSnapshot {
  platform: {
    totalSections: number;
    sectionNames: string[];
    totalResources: number;
    totalExams: number;
    totalQuestions: number;
  };
  student?: {
    name?: string;
    totalAttempts: number;
    averageScore: number;
    bestScore: number;
    totalCorrect: number;
    totalWrong: number;
    masteredSections: string[];
    middleSections: string[];
    focusSections: string[];
    recentAttempts: string[];
  };
}

export function buildRaadAiContextSnapshot(params: {
  currentUser?: StudentUser | null;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
  attempts?: ExamAttempt[];
}): RaadAiContextSnapshot {
  const sections = Array.isArray(params.sections) ? params.sections : [];
  const resources = Array.isArray(params.resources) ? params.resources : [];
  const contentItems = Array.isArray(params.contentItems) ? params.contentItems : [];

  const exams = contentItems.filter((c) => c.type === 'exam');
  const totalQuestions = exams.reduce(
    (sum, ex) => sum + (Array.isArray(ex.questions) ? ex.questions.length : 0),
    0
  );

  // Build quick lookup: examId -> sectionTitle
  const sectionById = new Map<string, string>();
  sections.forEach((s) => sectionById.set(s.id, s.title));
  const resourceSectionMap = new Map<string, string>();
  resources.forEach((r) => {
    const secTitle = sectionById.get(r.sectionId) || r.title;
    resourceSectionMap.set(r.id, secTitle);
  });
  const examMetaMap = new Map<string, { title: string; sectionTitle: string }>();
  exams.forEach((ex) => {
    examMetaMap.set(ex.id, {
      title: ex.title || 'اختبار',
      sectionTitle: resourceSectionMap.get(ex.resourceId) || 'عام',
    });
  });

  const user = params.currentUser;
  const cachedAttempts =
    params.attempts && params.attempts.length > 0
      ? params.attempts
      : user?.id
      ? getCachedExamAttempts(user.id)
      : [];

  if (!user) {
    return {
      platform: {
        totalSections: sections.length,
        sectionNames: sections.map((s) => s.title).filter(Boolean).slice(0, 40),
        totalResources: resources.length,
        totalExams: exams.length,
        totalQuestions,
      },
    };
  }

  let totalCorrect = 0;
  let totalWrong = 0;
  let sumPct = 0;
  let bestScore = 0;
  const sectionBuckets = new Map<string, { sumPct: number; count: number; wrong: number }>();

  for (const att of cachedAttempts) {
    const totalQ = Math.max(0, Number(att.totalQuestions) || 0);
    const score = Math.max(0, Number(att.score) || 0);
    const pct =
      Number.isFinite(Number(att.percentage)) && Number(att.percentage) >= 0
        ? Math.min(100, Math.round(Number(att.percentage)))
        : totalQ > 0
        ? Math.round((score / totalQ) * 100)
        : 0;
    const wrong = Math.max(0, totalQ - score);
    totalCorrect += score;
    totalWrong += wrong;
    sumPct += pct;
    if (pct > bestScore) bestScore = pct;

    const meta = examMetaMap.get(att.examId);
    const secName = meta?.sectionTitle || (att.examTitle ? att.examTitle.split('—')[0].trim() : 'عام');
    const prev = sectionBuckets.get(secName) || { sumPct: 0, count: 0, wrong: 0 };
    sectionBuckets.set(secName, {
      sumPct: prev.sumPct + pct,
      count: prev.count + 1,
      wrong: prev.wrong + wrong,
    });
  }

  const masteredSections: string[] = [];
  const middleSections: string[] = [];
  const focusSections: string[] = [];

  for (const [secName, stat] of sectionBuckets.entries()) {
    const avg = Math.round(stat.sumPct / Math.max(1, stat.count));
    const label = `${secName} (${avg}%)`;
    if (avg >= 80) {
      masteredSections.push(label);
    } else if (avg >= 70) {
      middleSections.push(label);
    } else {
      focusSections.push(label);
    }
  }

  const recentAttempts = cachedAttempts.slice(0, 5).map((att) => {
    const totalQ = Math.max(0, Number(att.totalQuestions) || 0);
    const score = Math.max(0, Number(att.score) || 0);
    const pct =
      Number.isFinite(Number(att.percentage)) && Number(att.percentage) >= 0
        ? Math.round(Number(att.percentage))
        : totalQ > 0
        ? Math.round((score / totalQ) * 100)
        : 0;
    const title = (att.examTitle || examMetaMap.get(att.examId)?.title || 'اختبار').slice(0, 42);
    return `${title}: ${pct}% (أخطاء: ${Math.max(0, totalQ - score)})`;
  });

  return {
    platform: {
      totalSections: sections.length,
      sectionNames: sections.map((s) => s.title).filter(Boolean).slice(0, 40),
      totalResources: resources.length,
      totalExams: exams.length,
      totalQuestions,
    },
    student: {
      name: user?.name || undefined,
      totalAttempts: cachedAttempts.length,
      averageScore: cachedAttempts.length > 0 ? Math.round(sumPct / cachedAttempts.length) : 0,
      bestScore,
      totalCorrect,
      totalWrong,
      masteredSections,
      middleSections,
      focusSections,
      recentAttempts,
    },
  };
}

// ---------------- Gemini OCR Helper for Accurate Image Search ----------------
export interface GeminiQuestionOcrResult {
  questionText: string;
  keywords: string[];
  numbers: string[];
  options: string[];
  combinedText: string;
}

export async function extractQuestionOcrViaGemini(image: {
  dataUrl: string;
  mimeType: string;
}): Promise<GeminiQuestionOcrResult> {
  const data = await postRaadAiJson({
    action: 'extract_question_ocr',
    image: {
      data: image.dataUrl,
      mimeType: image.mimeType,
    },
  });
  const o = (data.ocr && typeof data.ocr === 'object' ? data.ocr : {}) as Record<string, unknown>;
  const questionText = typeof o.questionText === 'string' ? o.questionText.trim() : '';
  const keywords = Array.isArray(o.keywords) ? o.keywords.map(String).filter(Boolean) : [];
  const numbers = Array.isArray(o.numbers) ? o.numbers.map(String).filter(Boolean) : [];
  const options = Array.isArray(o.options) ? o.options.map(String).filter(Boolean) : [];
  const combinedText =
    typeof o.combinedText === 'string' && o.combinedText.trim()
      ? o.combinedText.trim()
      : [questionText, ...options, ...keywords].filter(Boolean).join(' ').trim();
  return { questionText, keywords, numbers, options, combinedText };
}

// ---------------- Global Floating Widget Event Bridge ----------------
export interface OpenRaadAiWidgetDetail {
  expanded?: boolean;
  initialPrompt?: string;
  initialImage?: {
    dataUrl: string;
    mimeType: string;
    label: string;
    contentHash: string;
  };
}

export const OPEN_RAAD_AI_WIDGET_EVENT = 'raad-ai:open';

export function openRaadAiWidget(detail?: OpenRaadAiWidgetDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenRaadAiWidgetDetail>(OPEN_RAAD_AI_WIDGET_EVENT, { detail }));
}

