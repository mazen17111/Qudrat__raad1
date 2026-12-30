import { GoogleGenAI } from '@google/genai';

export type RaadAiAction = 'chat' | 'explain' | 'generate_quiz' | 'study_plan';

export interface RaadAiResponse {
  status: number;
  body: Record<string, unknown>;
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB after client compression
const MAX_MESSAGE_CHARS = 2400;
const MAX_HISTORY_ITEMS = 4;
const MAX_HISTORY_ITEM_CHARS = 650;
const UPSTREAM_TIMEOUT_MS = 90_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 15;
const DEFAULT_RETRY_AFTER_SECONDS = 20;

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

/** Lightweight server-side cleanup so replies/quizzes/plans never ship broken LaTeX. */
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
    return { error: 'حجم الصورة كبير جداً. الحد الأقصى المسموح هو 2 ميجابايت بعد الضغط.' };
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

/**
 * Extracts text reliably from generateContent responses:
 * checks response.text first, then candidates[0].content.parts.
 */
function extractGenerateContentText(response: unknown): string {
  if (!response || typeof response !== 'object') return '';
  const obj = response as Record<string, unknown>;

  if (typeof obj.text === 'string' && obj.text.trim()) {
    return obj.text.trim();
  }

  const candidates = Array.isArray(obj.candidates) ? obj.candidates : [];
  const firstCandidate = candidates[0] as Record<string, unknown> | undefined;
  const content = firstCandidate?.content as Record<string, unknown> | undefined;
  const parts = Array.isArray(content?.parts) ? content.parts : [];

  const textParts: string[] = [];
  for (const part of parts) {
    if (part && typeof part === 'object') {
      const p = part as Record<string, unknown>;
      if (p.thought === true) continue;
      if (typeof p.text === 'string' && p.text.trim()) {
        textParts.push(p.text.trim());
      }
    }
  }
  return textParts.join('\n').trim();
}

function describeEmptyResponseReason(response: unknown): string {
  if (!response || typeof response !== 'object') {
    return 'لم يُرجع النموذج أي بيانات. يرجى إعادة المحاولة.';
  }
  const obj = response as Record<string, unknown>;
  const promptFeedback = obj.promptFeedback as Record<string, unknown> | undefined;
  const blockReason = typeof promptFeedback?.blockReason === 'string' ? promptFeedback.blockReason : '';
  if (blockReason) {
    return `تم إيقاف الرد بواسطة مرشح الأمان (${blockReason}). يرجى إعادة صياغة السؤال أو إرفاق صورة أوضح.`;
  }
  const candidates = Array.isArray(obj.candidates) ? obj.candidates : [];
  const firstCandidate = candidates[0] as Record<string, unknown> | undefined;
  const finishReason = typeof firstCandidate?.finishReason === 'string' ? firstCandidate.finishReason : '';
  if (finishReason && finishReason !== 'STOP') {
    return `لم يكتمل الرد النصي من النموذج (${finishReason}). يرجى إعادة المحاولة.`;
  }
  return 'تعذّر استخراج رد نصي من النموذج. يرجى إعادة المحاولة.';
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
        error: 'تم تجاوز حد الطلبات المؤقت (429). انتظر انتهاء العداد بالأسفل ثم أعد المحاولة.',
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
  if (lower.includes('not found') || lower.includes('404')) {
    return {
      status: 502,
      body: {
        ok: false,
        code: 'MODEL_NOT_FOUND',
        error: `النموذج ${GEMINI_MODEL} غير متاح حالياً على الخادم. يرجى التحقق من إعدادات النموذج.`,
      },
    };
  }
  if (lower.includes('timeout') || lower.includes('deadline') || lower.includes('aborted')) {
    return {
      status: 504,
      body: {
        ok: false,
        code: 'CONNECTION_INTERRUPTED',
        error: 'تعذّر إكمال الاتصال بالخادم. يرجى الضغط على «إعادة المحاولة».',
      },
    };
  }

  const shortDetail = rawMsg.replace(/\s+/g, ' ').trim().slice(0, 140);
  return {
    status: 502,
    body: {
      ok: false,
      code: 'UPSTREAM_ERROR',
      error: shortDetail
        ? `تعذّر الحصول على رد من رعد AI: ${shortDetail}`
        : 'تعذّر الاتصال بخدمة رعد AI حالياً. يرجى الضغط على «إعادة المحاولة».',
    },
  };
}

// Concise instruction: fast completion + strict ban on LaTeX & broken symbols
const SYSTEM_INSTRUCTION_BASE = [
  'أنت "رعد AI"، مساعد قدرات عربي سريع وواضح.',
  'ممنوع تماماً استخدام LaTeX أو رموز $ أو $$ أو \\text أو \\% أو \\times أو \\frac.',
  'اكتب المعادلات بنص عربي واضح فقط مثل: «20 × 5% = 1 ريال»، «20 - 1 = 19 ريال».',
  'للتحيات والأسئلة القصيرة أجب بسطر أو سطرين. ولشرح المسائل: اختصر في 3 إلى 6 أسطر مرقمة مع التحقق من الحساب، ثم سطر مستقل يبدأ بـ "**الإجابة النهائية:**".',
].join('\n');

function buildPromptContents(params: {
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
      {
        role: 'user' as const,
        parts: [
          { text: promptText },
          {
            inlineData: {
              mimeType: params.image.mimeType,
              data: params.image.data,
            },
          },
        ],
      },
    ];
  }
  return promptText;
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

  // -------- ACTION: CHAT / EXPLAIN (simple, stable JSON reply) --------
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

    const contents = buildPromptContents({
      action,
      message,
      history: body.history,
      image: sanitizedImage,
    });

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION_BASE,
        },
      });
      const rawReply = extractGenerateContentText(response);
      const reply = cleanPlainMathServer(rawReply);
      if (!reply) {
        return {
          status: 502,
          body: {
            ok: false,
            code: 'EMPTY_REPLY',
            error: describeEmptyResponseReason(response),
          },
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
    const defaultCount = section === 'لفظي' ? 3 : 5;
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.min(10, Math.max(3, Math.round(rawCount))) : defaultCount;
    const rawDifficulty = sanitizeText(body.difficulty, 30);
    const difficulty = ['سهل', 'متوسط', 'متقدم', 'مختلط'].includes(rawDifficulty) ? rawDifficulty : 'متوسط';
    const topic = sanitizeText(body.topic, 120);

    const quizPrompt = [
      `أنشئ اختبار قدرات قصيراً ومباشراً بالعربية يحتوي على ${count} أسئلة كاملة بالضبط (ممنوع LaTeX أو $ أو \\):`,
      `- القسم: ${section} | العدد المطلوب: ${count} أسئلة | الصعوبة: ${difficulty}`,
      topic
        ? `- الموضوع: ${topic}`
        : section === 'لفظي'
        ? '- الموضوع: تناظر لفظي وإكمال جمل وخطأ سياقي (أسئلة قصيرة دون قطع طويلة).'
        : '- الموضوع: أسئلة قدرات كمية قصيرة ومباشرة.',
      `- أعد JSON فقط بمصفوفة questions تحتوي على ${count} عناصر، ولكل سؤال 4 خيارات وشرح في سطر واحد فقط:`,
      `{"title":"...","description":"...","questions":[{"questionText":"...","options":["...","...","...","..."],"correctOptionIndex":0,"explanation":"شرح في سطر واحد","difficulty":"${difficulty}"}]}`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: quizPrompt,
        config: {
          systemInstruction:
            'أنت مولّد اختبارات قدرات عربي. ممنوع استخدام LaTeX أو $ أو \\. أخرج كائن JSON صالحاً فقط يطابق الشكل المطلوب والعدد المطلوب من الأسئلة بالضبط.',
          responseMimeType: 'application/json',
        },
      });

      const rawText = extractGenerateContentText(response);
      if (!rawText) {
        return {
          status: 502,
          body: { ok: false, error: describeEmptyResponseReason(response) },
        };
      }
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
    `أعد JSON فقط بهذا الشكل:`,
    `{"title":"...","summary":"...","days":[{"day":1,"label":"اليوم 1","focus":"...","tasks":["..."],"tip":"..."}]}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: planPrompt,
      config: {
        systemInstruction:
          'أنت مخطط دراسي لاختبار القدرات بالعربية. ممنوع استخدام LaTeX أو $ أو \\. أخرج كائن JSON صالحاً فقط يطابق الشكل المطلوب.',
        responseMimeType: 'application/json',
      },
    });

    const rawText = extractGenerateContentText(response);
    if (!rawText) {
      return {
        status: 502,
        body: { ok: false, error: describeEmptyResponseReason(response) },
      };
    }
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

  try {
    const result = await handleRaadAiRequest({
      method: req?.method,
      body: parseBodyIfNeeded(req?.body),
      headers: req?.headers,
      remoteAddress: req?.socket?.remoteAddress || '',
    });
    res.status(result.status).json(result.body);
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 120) : '';
    res.status(500).json({
      ok: false,
      error: detail ? `حدث خطأ داخلي في رعد AI: ${detail}` : 'حدث خطأ داخلي غير متوقع في رعد AI.',
    });
  }
}

export default async function handler(req: any, res: any) {
  await handleRaadAiHttp(req, res);
}
