import { GoogleGenAI } from '@google/genai';

export type RaadAiAction = 'chat' | 'explain' | 'generate_quiz' | 'study_plan';

export interface RaadAiResponse {
  status: number;
  body: Record<string, unknown>;
}

const FAST_LITE_MODEL = 'gemini-3.5-flash-lite';
const FAST_FLASH_MODEL = 'gemini-helium';
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_MESSAGE_CHARS = 3000;
const MAX_HISTORY_ITEMS = 4;
const MAX_HISTORY_ITEM_CHARS = 700;
const UPSTREAM_TIMEOUT_MS = 22_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 30;
const DEFAULT_RETRY_AFTER_SECONDS = 12;
const AUTO_RETRY_BACKOFF_MS = 800;

const ipRateBuckets = new Map<string, number[]>();

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const prev = ipRateBuckets.get(clientKey) || [];
  const active = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (active.length >= RATE_LIMIT_MAX_REQ) {
    ipRateBuckets.set(clientKey, active);
    return false;
  }
  active.push(now);
  ipRateBuckets.set(clientKey, active);

  if (ipRateBuckets.size > 500) {
    for (const [k, list] of ipRateBuckets.entries()) {
      if (list.length === 0 || now - list[list.length - 1] > RATE_LIMIT_WINDOW_MS) {
        ipRateBuckets.delete(k);
      }
    }
  }
  return true;
}

function getClientKey(headers?: Record<string, unknown>, remoteAddress?: string): string {
  const forwarded = headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return String(remoteAddress || 'unknown').slice(0, 64);
}

function getGeminiApiKey(): string | null {
  const raw = String(process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY' || raw.length < 10) {
    return null;
  }
  return raw;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: UPSTREAM_TIMEOUT_MS,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

/** Lightweight server-side cleanup so JSON quiz/plan fields never ship broken LaTeX. */
function cleanPlainMathServer(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\\\[([\s\S]*?)\\\]/g, '$1')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$1')
    .replace(/\\(?:text|mathrm|mathbf|textbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\+%\s*\\+%/g, '%')
    .replace(/\\+%/g, '%')
    .replace(/\\(?:times|cdot)/g, ' × ')
    .replace(/\\div/g, ' ÷ ')
    .replace(/\\pm/g, '±')
    .replace(/\\approx/g, ' ≈ ')
    .replace(/\\neq/g, ' ≠ ')
    .replace(/\\leq/g, ' ≤ ')
    .replace(/\\geq/g, ' ≥ ')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)')
    .replace(/(\d)\s*\$+\s*%+\s*\$*/g, '$1%')
    .replace(/\$/g, '')
    .replace(/%{2,}/g, '%')
    .replace(/\\/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Routes simple greetings / short casual chats to zero-thinking lite model for instant TTFT. */
function selectFastModelConfig(params: {
  action: RaadAiAction;
  message: string;
  hasImage: boolean;
}): { model: string; thinkingLevel: 'minimal' | 'low' } {
  const { action, message, hasImage } = params;
  if (hasImage || action === 'generate_quiz' || action === 'study_plan') {
    return { model: FAST_FLASH_MODEL, thinkingLevel: 'low' };
  }
  if (action === 'chat') {
    const clean = message.trim();
    const hasMath = /[0-9٠-٩=×÷+\-*/%^√]/.test(clean);
    const hasComplexKeyword = /(اشرح|حل|معادلة|نسبة|هندسة|جبر|مسألة|احسب|قارن|فرق|سؤال|اختبار|جدول)/.test(clean);
    if (clean.length <= 90 && !hasMath && !hasComplexKeyword) {
      return { model: FAST_LITE_MODEL, thinkingLevel: 'minimal' };
    }
    return { model: FAST_FLASH_MODEL, thinkingLevel: 'minimal' };
  }
  // Text-only explain: near-off thinking on fast flash model for speed + accuracy
  return { model: FAST_FLASH_MODEL, thinkingLevel: 'minimal' };
}

function sanitizeImageInput(rawImage: unknown): { data: string; mimeType: string } | { error: string } | null {
  if (!rawImage || typeof rawImage !== 'object') return null;
  const obj = rawImage as Record<string, unknown>;
  const rawData = typeof obj.data === 'string' ? obj.data.trim() : '';
  let mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';

  if (!rawData) return null;

  let base64 = rawData;
  const dataUrlMatch = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(rawData);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64 = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    base64 = rawData.replace(/\s+/g, '');
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return { error: 'صيغة الصورة غير مدعومة. يرجى استخدام PNG أو JPG أو WebP.' };
  }

  if (!/^[A-Za-z0-9+/=]+$/.test(base64)) {
    return { error: 'بيانات الصورة غير صالحة. يرجى إعادة رفع الصورة.' };
  }

  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    return { error: 'حجم الصورة كبير جداً. الحد الأقصى المسموح هو 4 ميجابايت.' };
  }

  return { data: base64, mimeType };
}

function extractSafeJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Attempt extracting JSON block if model wrapped it in code fences
  }
  const match = /\{[\s\S]*\}/.exec(cleaned);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as Record<string, unknown>;
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  const outputs = Array.isArray(obj.outputs) ? obj.outputs : [];
  const parts: string[] = [];
  for (const out of outputs) {
    if (out && typeof out === 'object') {
      const o = out as Record<string, unknown>;
      if (o.type === 'text' && typeof o.text === 'string') {
        parts.push(o.text);
      }
    }
  }
  return parts.join('\n').trim();
}

function isRateLimitError(err: unknown): boolean {
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = rawMsg.toLowerCase();
  const status = (err as { status?: number } | null)?.status;
  return (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted')
  );
}

function extractRetryAfterSeconds(err: unknown): number {
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const match = /retry(?:\s+after|\s+in|delay["']?\s*[:=]\s*["']?)\s*(\d+(?:\.\d+)?)\s*s/i.exec(rawMsg);
  if (match) {
    const parsed = Math.ceil(Number(match[1]));
    if (Number.isFinite(parsed) && parsed >= 3 && parsed <= 60) {
      return parsed;
    }
  }
  return DEFAULT_RETRY_AFTER_SECONDS;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withFastRateLimitRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isRateLimitError(err)) {
      throw err;
    }
    await delay(AUTO_RETRY_BACKOFF_MS);
    return await fn();
  }
}

function formatUpstreamError(err: unknown): RaadAiResponse {
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = rawMsg.toLowerCase();

  if (isRateLimitError(err)) {
    const retryAfterSeconds = extractRetryAfterSeconds(err);
    return {
      status: 429,
      body: {
        ok: false,
        code: 'RATE_LIMITED',
        retryAfterSeconds,
        error: `تم تجاوز حد الطلبات المؤقت (429). حاول بعد ${retryAfterSeconds} ثانية أو اضغط «إعادة المحاولة الآن».`,
      },
    };
  }
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('unauthorized') || lower.includes('401') || lower.includes('403')) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'INVALID_API_KEY',
        error: 'مفتاح الذكاء الاصطناعي غير صالح أو لا يملك الصلاحية. يرجى من المشرف التحقق من GEMINI_API_KEY في إعدادات الاستضافة.',
      },
    };
  }
  if (lower.includes('timeout') || lower.includes('deadline') || lower.includes('aborted')) {
    return {
      status: 504,
      body: {
        ok: false,
        code: 'TIMEOUT',
        error: 'انتهت مهلة الاستجابة السريعة. يرجى إعادة المحاولة.',
      },
    };
  }

  return {
    status: 502,
    body: {
      ok: false,
      code: 'UPSTREAM_ERROR',
      error: 'تعذّر الاتصال بخدمة رعد AI حالياً. يرجى المحاولة مرة أخرى.',
    },
  };
}

// Minimal instruction: ultra-fast TTFT + strict ban on LaTeX & broken symbols
const SYSTEM_INSTRUCTION_BASE = [
  'أنت "رعد AI"، مساعد قدرات عربي سريع وواضح.',
  'ممنوع تماماً استخدام LaTeX أو رموز $ أو $$ أو \\text أو \\% أو \\times أو \\frac.',
  'اكتب المعادلات بنص عربي واضح فقط مثل: «20 × 5% = 1 ريال»، «20 - 1 = 19 ريال».',
  'للتحيات والأسئلة القصيرة أجب مباشرة باختصار. وللمسائل: خطوات مرقمة، تحقق من صحة الحساب، وسطر مستقل يبدأ بـ "**الإجابة النهائية:**".',
].join('\n');

function buildPromptAndInput(params: {
  action: 'chat' | 'explain';
  message: string;
  history: unknown;
  image: { data: string; mimeType: string } | null;
}) {
  const rawHistory = Array.isArray(params.history) ? params.history.slice(-MAX_HISTORY_ITEMS) : [];
  const historyTurns: string[] = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const role = entry.role === 'assistant' ? 'رعد AI' : 'الطالب';
    const content = sanitizeText(entry.text, MAX_HISTORY_ITEM_CHARS);
    if (content) {
      historyTurns.push(`${role}: ${content}`);
    }
  }

  const promptText =
    params.action === 'explain'
      ? [
          historyTurns.length > 0 ? `السياق:\n${historyTurns.join('\n')}\n` : '',
          'اشرح المسألة بخطوات واضحة بدون أي رموز LaTeX:',
          params.message ? params.message : 'اقرأ الصورة المرفقة واشرح حلها بدقة.',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          historyTurns.length > 0 ? `السياق:\n${historyTurns.join('\n')}\n` : '',
          params.message,
        ]
          .filter(Boolean)
          .join('\n');

  if (params.image) {
    return [
      { type: 'text' as const, text: promptText },
      {
        type: 'image' as const,
        data: params.image.data,
        mime_type: params.image.mimeType,
      },
    ];
  }
  return promptText;
}

function writeSseEvent(res: any, payload: Record<string, unknown>): void {
  if (!res || res.writableEnded) return;
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // ignore broken pipe on client disconnect
  }
}

function extractStreamTextDelta(event: unknown): string {
  if (!event || typeof event !== 'object') return '';
  const ev = event as Record<string, unknown>;
  if (ev.event_type === 'step.delta' && ev.delta && typeof ev.delta === 'object') {
    const delta = ev.delta as Record<string, unknown>;
    if (delta.type === 'text' && typeof delta.text === 'string') {
      return delta.text;
    }
  }
  return '';
}

function preflightRequest(params: {
  method?: string;
  body?: unknown;
  headers?: Record<string, unknown>;
  remoteAddress?: string;
}):
  | { earlyResponse: RaadAiResponse }
  | { ai: GoogleGenAI; body: Record<string, unknown>; action: RaadAiAction } {
  const method = String(params.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { earlyResponse: { status: 204, body: { ok: true } } };
  }
  if (method !== 'POST') {
    return {
      earlyResponse: {
        status: 405,
        body: { ok: false, error: 'طريقة الطلب غير مدعومة. استخدم POST.' },
      },
    };
  }

  const clientKey = getClientKey(params.headers, params.remoteAddress);
  if (!checkRateLimit(clientKey)) {
    return {
      earlyResponse: {
        status: 429,
        body: {
          ok: false,
          code: 'CLIENT_RATE_LIMITED',
          retryAfterSeconds: DEFAULT_RETRY_AFTER_SECONDS,
          error: `أرسلت عدة طلبات متتالية بسرعة. انتظر ${DEFAULT_RETRY_AFTER_SECONDS} ثانية ثم أعد المحاولة.`,
        },
      },
    };
  }

  const body = (params.body && typeof params.body === 'object' ? params.body : {}) as Record<string, unknown>;
  const action = String(body.action || '').trim() as RaadAiAction;

  if (!['chat', 'explain', 'generate_quiz', 'study_plan'].includes(action)) {
    return {
      earlyResponse: {
        status: 400,
        body: { ok: false, error: 'نوع العملية غير صحيح.' },
      },
    };
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      earlyResponse: {
        status: 503,
        body: {
          ok: false,
          code: 'MISSING_API_KEY',
          error: 'مفتاح الذكاء الاصطناعي غير مُفعّل بعد. يرجى من المشرف إضافة GEMINI_API_KEY في إعدادات الاستضافة.',
        },
      },
    };
  }

  return { ai: createGeminiClient(apiKey), body, action };
}

export async function handleRaadAiRequest(params: {
  method?: string;
  body?: unknown;
  headers?: Record<string, unknown>;
  remoteAddress?: string;
}): Promise<RaadAiResponse> {
  const pre = preflightRequest(params);
  if ('earlyResponse' in pre) {
    return pre.earlyResponse;
  }

  const { ai, body, action } = pre;

  // -------- ACTION: EXPLAIN or CHAT (non-streaming JSON fallback) --------
  if (action === 'explain' || action === 'chat') {
    const message = sanitizeText(body.message, MAX_MESSAGE_CHARS);
    const sanitizedImage = sanitizeImageInput(body.image);
    if (sanitizedImage && 'error' in sanitizedImage) {
      return { status: 400, body: { ok: false, error: sanitizedImage.error } };
    }
    if (!message && !sanitizedImage) {
      return {
        status: 400,
        body: { ok: false, error: 'يرجى كتابة سؤالك أو إرفاق صورة المسألة قبل الإرسال.' },
      };
    }

    const inputPayload = buildPromptAndInput({
      action,
      message,
      history: body.history,
      image: sanitizedImage,
    });
    const { model, thinkingLevel } = selectFastModelConfig({
      action,
      message,
      hasImage: Boolean(sanitizedImage),
    });

    try {
      const interaction = await withFastRateLimitRetry(() =>
        ai.interactions.create({
          model,
          input: inputPayload,
          system_instruction: SYSTEM_INSTRUCTION_BASE,
          generation_config: { thinking_level: thinkingLevel },
          store: false,
        })
      );
      const reply = cleanPlainMathServer(extractInteractionText(interaction));
      if (!reply) {
        return {
          status: 502,
          body: { ok: false, error: 'لم يصدر رد نصي واضح من النموذج. يرجى إعادة المحاولة.' },
        };
      }
      return { status: 200, body: { ok: true, reply } };
    } catch (err) {
      return formatUpstreamError(err);
    }
  }

  // -------- ACTION: GENERATE_QUIZ --------
  if (action === 'generate_quiz') {
    const rawSection = sanitizeText(body.section, 30);
    const section = rawSection === 'لفظي' ? 'لفظي' : 'كمي';
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.min(20, Math.max(3, Math.round(rawCount))) : 5;
    const rawDifficulty = sanitizeText(body.difficulty, 30);
    const difficulty = ['سهل', 'متوسط', 'متقدم', 'مختلط'].includes(rawDifficulty) ? rawDifficulty : 'متوسط';
    const topic = sanitizeText(body.topic, 160);

    const quizPrompt = [
      `أنشئ اختبار قدرات عامة بالعربية (بدون أي رموز LaTeX أو $ أو \\):`,
      `- القسم: ${section} | العدد بالضبط: ${count} | الصعوبة: ${difficulty}`,
      topic ? `- الموضوع: ${topic}` : `- الموضوع: أسئلة قدرات متنوعة.`,
      `- كل سؤال له 4 خيارات متمايزة وcorrectOptionIndex بين 0 و 3 وexplanation عربي واضح وصحيح رياضياً.`,
    ].join('\n');

    const quizSchema = {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              questionText: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctOptionIndex: { type: 'integer' },
              explanation: { type: 'string' },
              difficulty: { type: 'string' },
            },
            required: ['questionText', 'options', 'correctOptionIndex', 'explanation'],
          },
        },
      },
      required: ['title', 'questions'],
    };

    try {
      const interaction = await withFastRateLimitRetry(() =>
        ai.interactions.create({
          model: FAST_FLASH_MODEL,
          input: quizPrompt,
          system_instruction: `${SYSTEM_INSTRUCTION_BASE}\nأخرج JSON صحيحاً يطابق المخطط فقط.`,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: quizSchema,
          },
          store: false,
        })
      );

      const rawText = extractInteractionText(interaction);
      const parsed = extractSafeJsonObject(rawText);
      const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];

      const validQuestions = rawQuestions
        .map((item, idx) => {
          if (!item || typeof item !== 'object') return null;
          const q = item as Record<string, unknown>;
          const questionText = cleanPlainMathServer(sanitizeText(q.questionText, 900));
          const options = Array.isArray(q.options)
            ? q.options
                .map((opt) => cleanPlainMathServer(sanitizeText(opt, 240)))
                .filter(Boolean)
                .slice(0, 4)
            : [];
          const rawCorrect = Number(q.correctOptionIndex);
          const correctOptionIndex =
            Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length
              ? rawCorrect
              : 0;
          const explanation = cleanPlainMathServer(sanitizeText(q.explanation, 900));
          const qDifficulty = sanitizeText(q.difficulty, 40) || difficulty;

          if (!questionText || options.length < 4) return null;
          return {
            id: `raad_ai_q_${Date.now()}_${idx}`,
            questionText,
            options,
            correctOptionIndex,
            explanation,
            difficulty: qDifficulty,
          };
        })
        .filter((q): q is NonNullable<typeof q> => q !== null)
        .slice(0, count);

      if (validQuestions.length === 0) {
        return {
          status: 502,
          body: { ok: false, error: 'تعذّر توليد أسئلة مطابقة للمواصفات. يرجى إعادة المحاولة.' },
        };
      }

      const title =
        cleanPlainMathServer(sanitizeText(parsed?.title, 120)) ||
        `اختبار ${section}${topic ? ` — ${topic}` : ''} (${validQuestions.length} أسئلة)`;
      const description =
        cleanPlainMathServer(sanitizeText(parsed?.description, 260)) ||
        `اختبار مخصص تم إنشاؤه عبر رعد AI • مستوى ${difficulty}`;

      return {
        status: 200,
        body: {
          ok: true,
          quiz: { title, description, section, difficulty, topic, questions: validQuestions },
        },
      };
    } catch (err) {
      return formatUpstreamError(err);
    }
  }

  // -------- ACTION: STUDY_PLAN --------
  const examDate = sanitizeText(body.examDate, 40);
  const dailyHours = sanitizeText(body.dailyHours, 60);
  const stage = sanitizeText(body.stage, 40) === 'حل وتدريب فقط' ? 'حل وتدريب فقط' : 'تأسيس';
  const focusNotes = sanitizeText(body.focusNotes, 300);

  if (!examDate || !dailyHours) {
    return {
      status: 400,
      body: { ok: false, error: 'يرجى تحديد موعد الاختبار وعدد الساعات أو الوحدات اليومية.' },
    };
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const planPrompt = [
    `أنشئ جدول مذاكرة قدرات عملي:`,
    `- اليوم: ${todayIso} | الاختبار: ${examDate} | المعدل: ${dailyHours} | المرحلة: ${stage}`,
    focusNotes ? `- ملاحظات: ${focusNotes}` : '',
    `نظّم الخطة في 5 إلى 14 يوماً/مرحلة متوازنة بين الكمي واللفظي والمراجعة.`,
  ]
    .filter(Boolean)
    .join('\n');

  const planSchema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      days: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            day: { type: 'integer' },
            label: { type: 'string' },
            focus: { type: 'string' },
            tasks: { type: 'array', items: { type: 'string' } },
            tip: { type: 'string' },
          },
          required: ['day', 'label', 'focus', 'tasks'],
        },
      },
    },
    required: ['title', 'summary', 'days'],
  };

  try {
    const interaction = await withFastRateLimitRetry(() =>
      ai.interactions.create({
        model: FAST_FLASH_MODEL,
        input: planPrompt,
        system_instruction: `${SYSTEM_INSTRUCTION_BASE}\nأخرج JSON صحيحاً يطابق المخطط فقط.`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: planSchema,
        },
        store: false,
      })
    );

    const rawText = extractInteractionText(interaction);
    const parsed = extractSafeJsonObject(rawText);
    const rawDays = Array.isArray(parsed?.days) ? parsed.days : [];

    const validDays = rawDays
      .map((item, idx) => {
        if (!item || typeof item !== 'object') return null;
        const d = item as Record<string, unknown>;
        const label = cleanPlainMathServer(sanitizeText(d.label, 80)) || `اليوم ${idx + 1}`;
        const focus = cleanPlainMathServer(sanitizeText(d.focus, 140));
        const tasks = Array.isArray(d.tasks)
          ? d.tasks
              .map((t) => cleanPlainMathServer(sanitizeText(t, 260)))
              .filter(Boolean)
              .slice(0, 6)
          : [];
        const tip = cleanPlainMathServer(sanitizeText(d.tip, 220));
        if (tasks.length === 0) return null;
        return {
          day: Number.isInteger(Number(d.day)) ? Number(d.day) : idx + 1,
          label,
          focus,
          tasks,
          tip,
        };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null)
      .slice(0, 21);

    if (validDays.length === 0) {
      return {
        status: 502,
        body: { ok: false, error: 'تعذّر إنشاء جدول المذاكرة. يرجى إعادة المحاولة.' },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        plan: {
          title: cleanPlainMathServer(sanitizeText(parsed?.title, 140)) || `جدول مذاكرة ${stage} — حتى ${examDate}`,
          summary: cleanPlainMathServer(sanitizeText(parsed?.summary, 400)) || `خطة مخصصة بمعدل ${dailyHours} يومياً.`,
          examDate,
          dailyHours,
          stage,
          days: validDays,
        },
      },
    };
  } catch (err) {
    return formatUpstreamError(err);
  }
}

function parseBodyIfNeeded(body: unknown): unknown {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
}

export async function handleRaadAiHttp(req: any, res: any): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const parsedBody = parseBodyIfNeeded(req?.body);
  const bodyObj = (parsedBody && typeof parsedBody === 'object' ? parsedBody : {}) as Record<string, unknown>;
  const wantsStream =
    bodyObj.stream === true && (bodyObj.action === 'chat' || bodyObj.action === 'explain');

  if (!wantsStream) {
    try {
      const result = await handleRaadAiRequest({
        method: req?.method,
        body: parsedBody,
        headers: req?.headers,
        remoteAddress: req?.socket?.remoteAddress || '',
      });
      res.status(result.status).json(result.body);
      return;
    } catch {
      res.status(500).json({ ok: false, error: 'حدث خطأ داخلي غير متوقع في رعد AI.' });
      return;
    }
  }

  // -------- Ultra-Fast SSE Streaming Path (chat / explain) --------
  const pre = preflightRequest({
    method: req?.method,
    body: parsedBody,
    headers: req?.headers,
    remoteAddress: req?.socket?.remoteAddress || '',
  });
  if ('earlyResponse' in pre) {
    res.status(pre.earlyResponse.status).json(pre.earlyResponse.body);
    return;
  }

  const { ai, body, action } = pre;
  const message = sanitizeText(body.message, MAX_MESSAGE_CHARS);
  const sanitizedImage = sanitizeImageInput(body.image);
  if (sanitizedImage && 'error' in sanitizedImage) {
    res.status(400).json({ ok: false, error: sanitizedImage.error });
    return;
  }
  if (!message && !sanitizedImage) {
    res.status(400).json({ ok: false, error: 'يرجى كتابة سؤالك أو إرفاق صورة المسألة قبل الإرسال.' });
    return;
  }

  const inputPayload = buildPromptAndInput({
    action: action as 'chat' | 'explain',
    message,
    history: body.history,
    image: sanitizedImage,
  });
  const { model, thinkingLevel } = selectFastModelConfig({
    action,
    message,
    hasImage: Boolean(sanitizedImage),
  });

  // Open stream with 1 short 429 retry BEFORE setting SSE headers
  let stream: AsyncIterable<unknown>;
  try {
    stream = (await withFastRateLimitRetry(() =>
      ai.interactions.create({
        model,
        input: inputPayload,
        system_instruction: SYSTEM_INSTRUCTION_BASE,
        generation_config: { thinking_level: thinkingLevel },
        stream: true,
        store: false,
      })
    )) as AsyncIterable<unknown>;
  } catch (err) {
    const formatted = formatUpstreamError(err);
    res.status(formatted.status).json(formatted.body);
    return;
  }

  let clientClosed = false;
  req?.on?.('close', () => {
    clientClosed = true;
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let fullText = '';
  try {
    for await (const event of stream) {
      if (clientClosed || res.writableEnded) break;
      const chunk = extractStreamTextDelta(event);
      if (chunk) {
        fullText += chunk;
        // Forward immediately with zero buffering for instant first-character display
        writeSseEvent(res, { type: 'delta', text: chunk });
      }
    }

    if (!clientClosed && !res.writableEnded) {
      const cleanedFinal = cleanPlainMathServer(fullText);
      if (!cleanedFinal) {
        writeSseEvent(res, {
          type: 'error',
          code: 'EMPTY_REPLY',
          error: 'لم يصدر رد نصي واضح من النموذج. يرجى إعادة المحاولة.',
        });
      } else {
        writeSseEvent(res, { type: 'done', text: cleanedFinal });
      }
    }
  } catch (err) {
    if (!clientClosed && !res.writableEnded) {
      const formatted = formatUpstreamError(err);
      writeSseEvent(res, {
        type: 'error',
        code: formatted.body.code || 'UPSTREAM_ERROR',
        retryAfterSeconds: formatted.body.retryAfterSeconds,
        error: formatted.body.error || 'انقطع البث أثناء التوليد. يرجى إعادة المحاولة.',
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export default async function handler(req: any, res: any) {
  await handleRaadAiHttp(req, res);
}
