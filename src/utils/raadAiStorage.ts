import { ContentItem, ExamQuestion, ResourceItem, SectionItem } from '../types';
import {
  buildLocalQuestionIndex,
  normalizeArabicMathText,
  searchQuestionsByText,
} from './questionSearchEngine';

export interface RaadAiQuizPayload {
  title: string;
  description: string;
  section: 'كمي' | 'لفظي';
  difficulty: string;
  topic?: string;
  source: 'local' | 'ai';
  questions: ExamQuestion[];
  durationMinutes: number;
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

export function loadRaadThreads(): RaadAiThread[] {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY);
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

export function saveRaadThreads(threads: RaadAiThread[]): void {
  try {
    const trimmed = threads.slice(0, MAX_STORED_THREADS).map((t) => ({
      ...t,
      messages: t.messages.slice(-MAX_MESSAGES_PER_THREAD).map((m) => ({
        ...m,
        // Keep history lightweight in localStorage (no raw base64 blobs stored!)
        text: String(m.text || '').slice(0, 8000),
      })),
    }));
    localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Graceful ignore if storage quota is full
  }
}

export function clearAllRaadThreads(): void {
  try {
    localStorage.removeItem(CHATS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadSavedStudyPlans(): RaadAiStudyPlan[] {
  try {
    const raw = localStorage.getItem(SCHEDULES_STORAGE_KEY);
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

export function saveStudyPlanLocally(plan: RaadAiStudyPlan): RaadAiStudyPlan[] {
  const existing = loadSavedStudyPlans().filter((p) => p.id !== plan.id);
  const next = [plan, ...existing].slice(0, MAX_STORED_SCHEDULES);
  try {
    localStorage.setItem(SCHEDULES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteSavedStudyPlan(planId: string): RaadAiStudyPlan[] {
  const next = loadSavedStudyPlans().filter((p) => p.id !== planId);
  try {
    localStorage.setItem(SCHEDULES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/**
 * Builds a custom quiz from locally indexed platform questions FIRST (0 Firestore reads).
 * Returns null if there aren't enough matching questions with valid options.
 */
export function buildLocalPlatformQuiz(params: {
  section: 'كمي' | 'لفظي';
  count: number;
  difficulty: string;
  topic?: string;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): RaadAiQuizPayload | null {
  const { section, count, difficulty, topic, sections, resources, contentItems } = params;
  const records = buildLocalQuestionIndex({ sections, resources, contentItems });
  if (records.length === 0) return null;

  const isValidExamQuestion = (q: ExamQuestion | null): q is ExamQuestion => {
    if (!q) return false;
    const hasPrompt = Boolean((q.questionText && q.questionText.trim()) || (q.imageUrl && q.imageUrl.trim()));
    const hasOptions = Array.isArray(q.options) && q.options.filter(Boolean).length >= 2;
    return hasPrompt && hasOptions;
  };

  const queryParts = [topic?.trim(), section].filter(Boolean).join(' ');
  const normSection = normalizeArabicMathText(section);
  const normTopic = normalizeArabicMathText(topic || '');

  // Priority 1: strict search using topic (+ section) if user wrote a topic
  let candidates: ExamQuestion[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (q: ExamQuestion | null, uniqueKey: string) => {
    if (!isValidExamQuestion(q) || seenKeys.has(uniqueKey)) return;
    seenKeys.add(uniqueKey);
    candidates.push({
      ...q,
      id: q.id || uniqueKey,
    });
  };

  if (normTopic) {
    const topicResults = searchQuestionsByText(queryParts, records, { maxResults: count * 3 });
    for (const res of topicResults) {
      if (res.record.kind === 'exam_question' && res.record.question) {
        pushUnique(res.record.question, res.record.key);
      }
    }
    if (candidates.length < count) {
      const onlyTopic = searchQuestionsByText(topic || '', records, { maxResults: count * 3 });
      for (const res of onlyTopic) {
        if (res.record.kind === 'exam_question' && res.record.question) {
          pushUnique(res.record.question, res.record.key);
        }
      }
    }
  } else {
    // Priority 2: filter local questions matching section keyword (كمي / لفظي)
    for (const rec of records) {
      if (rec.kind !== 'exam_question' || !rec.question) continue;
      const haystack = `${rec.normalizedSection} ${rec.normalizedResource} ${rec.normalizedTitle} ${rec.normalizedQuestion}`;
      if (haystack.includes(normSection)) {
        pushUnique(rec.question, rec.key);
      }
    }
  }

  // Only use local bank when we found enough genuine matching questions (>= min(count, 3))
  const minimumRequired = Math.min(count, 3);
  if (candidates.length < minimumRequired) {
    return null;
  }

  // Shuffle lightly so repeated quizzes feel fresh
  const pool = [...candidates];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const selected = pool.slice(0, count);

  return {
    title: `اختبار ${section}${topic?.trim() ? ` — ${topic.trim()}` : ''} (${selected.length} أسئلة)`,
    description: `تم تجميع الأسئلة مباشرة من بنك منصة أقسام رعد المحلي • مستوى ${difficulty}`,
    section,
    difficulty,
    topic: topic?.trim() || undefined,
    source: 'local',
    questions: selected,
    durationMinutes: Math.max(5, Math.ceil(selected.length * 1.5)),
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
  section: 'كمي' | 'لفظي';
  count: number;
  difficulty: string;
  topic?: string;
}): string {
  const base = `${params.section}::${params.count}::${params.difficulty}::${normalizeArabicMathText(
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
          ? 12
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

export async function streamRaadAiText(params: {
  payload: Record<string, unknown>;
  onDelta: (accumulatedText: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  // No artificial short timeout on SSE streams — only respect manual abort (unmount/new chat)
  const res = await fetch('/api/raad-ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params.payload, stream: true }),
    signal: params.signal,
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/event-stream') || !res.body) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data?.ok === false) {
      const retryAfter =
        typeof data?.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
          ? Math.round(data.retryAfterSeconds)
          : res.status === 429
          ? 12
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
    const reply = String(data?.reply || '').trim();
    if (reply) params.onDelta(reply);
    return reply;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let doneText = '';

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(jsonStr) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (event.type === 'delta' && typeof event.text === 'string' && event.text) {
        accumulated += event.text;
        params.onDelta(accumulated);
      } else if (event.type === 'done') {
        doneText = typeof event.text === 'string' && event.text.trim() ? event.text.trim() : accumulated.trim();
      } else if (event.type === 'error') {
        const is429 = event.code === 'RATE_LIMITED' || event.code === 'CLIENT_RATE_LIMITED';
        const retryAfter =
          typeof event.retryAfterSeconds === 'number' && event.retryAfterSeconds > 0
            ? Math.round(event.retryAfterSeconds)
            : is429
            ? 12
            : undefined;
        throw new RaadAiClientError(
          typeof event.error === 'string' && event.error.trim()
            ? event.error
            : 'انقطع الاتصال أثناء التوليد. يرجى الضغط على «إعادة المحاولة».',
          {
            status: is429 ? 429 : 502,
            code: typeof event.code === 'string' ? event.code : undefined,
            retryAfterSeconds: retryAfter,
          }
        );
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIndex = buffer.indexOf('\n\n');
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        processBlock(block);
        sepIndex = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      processBlock(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  const finalText = (doneText || accumulated).trim();
  if (!finalText) {
    throw new RaadAiClientError('لم يصدر رد نصي واضح من النموذج. يرجى الضغط على «إعادة المحاولة».', {
      status: 502,
      code: 'EMPTY_REPLY',
    });
  }
  params.onDelta(finalText);
  return finalText;
}

