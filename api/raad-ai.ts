import { GoogleGenAI } from '@google/genai';

export type RaadAiAction = 'chat' | 'explain' | 'generate_quiz' | 'study_plan';

export interface RaadAiResponse {
  status: number;
  body: Record<string, unknown>;
}

const GEMINI_MODEL = 'gemini-helium';
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY_ITEMS = 12;
const MAX_HISTORY_ITEM_CHARS = 1600;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 30;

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

function formatUpstreamError(err: unknown): RaadAiResponse {
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      body: {
        ok: false,
        code: 'RATE_LIMITED',
        error: 'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.',
      },
    };
  }
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('unauthorized') || lower.includes('401') || lower.includes('403')) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'INVALID_API_KEY',
        error: 'مفتاح الذكاء الاصطناعي غير صالح أو لا يملك الصلاحية. يرجى من المشرف التحقق من GEMINI_API_KEY في إعدادات الاستضافة (Settings > Secrets).',
      },
    };
  }
  if (lower.includes('timeout') || lower.includes('deadline')) {
    return {
      status: 504,
      body: {
        ok: false,
        code: 'TIMEOUT',
        error: 'استغرق الرد وقتاً أطول من المعتاد. يرجى إعادة المحاولة أو تقليل حجم الصورة.',
      },
    };
  }

  return {
    status: 502,
    body: {
      ok: false,
      code: 'UPSTREAM_ERROR',
      error: 'تعذّر الاتصال بخدمة رعد AI حالياً. يرجى المحاولة مرة أخرى بعد قليل.',
    },
  };
}

const SYSTEM_INSTRUCTION_BASE = [
  'أنت "رعد AI"، المساعد الذكي الرسمي لطلاب منصة أقسام رعد للقدرات العامة (كمي ولفظي).',
  'أسلوبك عربي فصيح واضح وودود وهادئ ومشجع.',
  'اشرح خطوات الحل بتسلسل واضح ومنظم ومختصر دون حشو، وميّز الإجابة النهائية بوضوح في قسم مستقل.',
  'لا تدّعِ أنك خبير بشري ولا تخترع بيانات عن حساب الطالب أو درجاته أو قواعد البيانات.',
  'إذا كان السؤال غير واضح أو الصورة مقطوعة أو غير مقروءة، اطلب بلطف إعادة إرسال صورة أوضح.',
].join('\n');

export async function handleRaadAiRequest(params: {
  method?: string;
  body?: unknown;
  headers?: Record<string, unknown>;
  remoteAddress?: string;
}): Promise<RaadAiResponse> {
  const method = String(params.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { status: 204, body: { ok: true } };
  }
  if (method !== 'POST') {
    return {
      status: 405,
      body: { ok: false, error: 'طريقة الطلب غير مدعومة. استخدم POST.' },
    };
  }

  const clientKey = getClientKey(params.headers, params.remoteAddress);
  if (!checkRateLimit(clientKey)) {
    return {
      status: 429,
      body: {
        ok: false,
        code: 'CLIENT_RATE_LIMITED',
        error: 'أرسلت عدة طلبات متتالية بسرعة. انتظر قليلاً ثم أعد المحاولة.',
      },
    };
  }

  const body = (params.body && typeof params.body === 'object' ? params.body : {}) as Record<string, unknown>;
  const action = String(body.action || '').trim() as RaadAiAction;

  if (!['chat', 'explain', 'generate_quiz', 'study_plan'].includes(action)) {
    return {
      status: 400,
      body: { ok: false, error: 'نوع العملية غير صحيح.' },
    };
  }

  // Read server-side AI key from environment
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'MISSING_API_KEY',
        error:
          'مفتاح الذكاء الاصطناعي غير مُفعّل بعد. يمكن للمشرف إضافته عبر متغير البيئة GEMINI_API_KEY في إعدادات الاستضافة (Settings > Secrets).',
      },
    };
  }

  const ai = createGeminiClient(apiKey);

  // -------- ACTION: EXPLAIN or CHAT --------
  if (action === 'explain' || action === 'chat') {
    const message = sanitizeText(body.message, MAX_MESSAGE_CHARS);
    const sanitizedImage = sanitizeImageInput(body.image);
    if (sanitizedImage && 'error' in sanitizedImage) {
      return {
        status: 400,
        body: { ok: false, error: sanitizedImage.error },
      };
    }

    if (!message && !sanitizedImage) {
      return {
        status: 400,
        body: { ok: false, error: 'يرجى كتابة سؤالك أو إرفاق صورة المسألة قبل الإرسال.' },
      };
    }

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-MAX_HISTORY_ITEMS) : [];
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
      action === 'explain'
        ? [
            historyTurns.length > 0 ? `سياق المحادثة السابقة:\n${historyTurns.join('\n')}\n` : '',
            'اشرح هذه المسألة بأسلوب قدرات سهل ومباشر:',
            '1) المعطيات والمطلوب بإيجاز.',
            '2) خطوات الحل بالتسلسل المرقّم مع المعادلات البسيطة الواضحة.',
            '3) سطر مستقل يبدأ بـ "**الإجابة النهائية:**" يوضح الناتج الصحيح.',
            '4) فكرة سريعة أو اختصار ذهني يساعد الطالب في الاختبار.',
            message ? `\nبيانات السؤال:\n${message}` : '\n(أرفق الطالب صورة المسألة بدون نص إضافي، اقرأها بدقة واشرحها).',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            historyTurns.length > 0 ? `سياق المحادثة السابقة:\n${historyTurns.join('\n')}\n` : '',
            `رسالة الطالب الحالية:\n${message}`,
          ]
            .filter(Boolean)
            .join('\n');

    const inputPayload = sanitizedImage
      ? [
          { type: 'text' as const, text: promptText },
          {
            type: 'image' as const,
            data: sanitizedImage.data,
            mime_type: sanitizedImage.mimeType,
          },
        ]
      : promptText;

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: inputPayload,
        system_instruction: SYSTEM_INSTRUCTION_BASE,
        store: false,
      });
      const reply = extractInteractionText(interaction);
      if (!reply) {
        return {
          status: 502,
          body: { ok: false, error: 'لم يصدر رد نصي واضح من النموذج. يرجى إعادة المحاولة.' },
        };
      }
      return {
        status: 200,
        body: { ok: true, reply },
      };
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
      `أنشئ اختبار قدرات عامة باللغة العربية بالمواصفات التالية:`,
      `- القسم: ${section}`,
      `- عدد الأسئلة المطلوب بالضبط: ${count}`,
      `- مستوى الصعوبة: ${difficulty}`,
      topic ? `- الموضوع / التركيز: ${topic}` : `- الموضوع: أسئلة متنوعة تحاكي اختبار القدرات السعودي.`,
      `قواعد إلزامية:`,
      `- كل سؤال له 4 خيارات متمايزة وواقعية بالضبط.`,
      `- correctOptionIndex هو رقم الخيار الصحيح بين 0 و 3.`,
      `- explanation يشرح طريقة الحل المختصرة بوضوح.`,
      `- اجعل الأرقام والصياغة صحيحة رياضياً ولغوياً 100%.`,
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
              options: {
                type: 'array',
                items: { type: 'string' },
              },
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
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: quizPrompt,
        system_instruction: `${SYSTEM_INSTRUCTION_BASE}\nالتزم تماماً بإخراج JSON صحيح يطابق المخطط المطلوب دون أي نص خارج JSON.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: quizSchema,
        },
        store: false,
      });

      const rawText = extractInteractionText(interaction);
      const parsed = extractSafeJsonObject(rawText);
      const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];

      const validQuestions = rawQuestions
        .map((item, idx) => {
          if (!item || typeof item !== 'object') return null;
          const q = item as Record<string, unknown>;
          const questionText = sanitizeText(q.questionText, 900);
          const options = Array.isArray(q.options)
            ? q.options.map((opt) => sanitizeText(opt, 240)).filter(Boolean).slice(0, 4)
            : [];
          const rawCorrect = Number(q.correctOptionIndex);
          const correctOptionIndex =
            Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length
              ? rawCorrect
              : 0;
          const explanation = sanitizeText(q.explanation, 900);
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
        sanitizeText(parsed?.title, 120) ||
        `اختبار ${section}${topic ? ` — ${topic}` : ''} (${validQuestions.length} أسئلة)`;
      const description =
        sanitizeText(parsed?.description, 260) ||
        `اختبار مخصص تم إنشاؤه عبر رعد AI • مستوى ${difficulty}`;

      return {
        status: 200,
        body: {
          ok: true,
          quiz: {
            title,
            description,
            section,
            difficulty,
            topic,
            questions: validQuestions,
          },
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
    `أنشئ جدول مذاكرة قدرات عملي ومخصص لطالب في منصة أقسام رعد:`,
    `- تاريخ اليوم: ${todayIso}`,
    `- موعد الاختبار: ${examDate}`,
    `- المعدل اليومي المتاح: ${dailyHours}`,
    `- مرحلة الطالب الحالية: ${stage}`,
    focusNotes ? `- ملاحظات إضافية من الطالب: ${focusNotes}` : '',
    `اجعل الخطة منظمة بوضوح من 5 إلى 14 يوماً/مرحلة (تغطي المدة حتى موعد الاختبار بتجميع منطقي إذا كانت المدة طويلة) مع مهام يومية محددة وقابلة للتنفيذ ونصيحة مختصرة لكل يوم، وتوازن بين الكمي واللفظي والمراجعة.`,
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
            tasks: {
              type: 'array',
              items: { type: 'string' },
            },
            tip: { type: 'string' },
          },
          required: ['day', 'label', 'focus', 'tasks'],
        },
      },
    },
    required: ['title', 'summary', 'days'],
  };

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: planPrompt,
      system_instruction: `${SYSTEM_INSTRUCTION_BASE}\nالتزم تماماً بإخراج JSON صحيح يطابق المخطط المطلوب دون أي نص خارج JSON.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: planSchema,
      },
      store: false,
    });

    const rawText = extractInteractionText(interaction);
    const parsed = extractSafeJsonObject(rawText);
    const rawDays = Array.isArray(parsed?.days) ? parsed.days : [];

    const validDays = rawDays
      .map((item, idx) => {
        if (!item || typeof item !== 'object') return null;
        const d = item as Record<string, unknown>;
        const label = sanitizeText(d.label, 80) || `اليوم ${idx + 1}`;
        const focus = sanitizeText(d.focus, 140);
        const tasks = Array.isArray(d.tasks)
          ? d.tasks.map((t) => sanitizeText(t, 260)).filter(Boolean).slice(0, 6)
          : [];
        const tip = sanitizeText(d.tip, 220);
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
          title: sanitizeText(parsed?.title, 140) || `جدول مذاكرة ${stage} — حتى ${examDate}`,
          summary: sanitizeText(parsed?.summary, 400) || `خطة مخصصة بمعدل ${dailyHours} يومياً.`,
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

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  try {
    const result = await handleRaadAiRequest({
      method: req?.method,
      body: parseBodyIfNeeded(req?.body),
      headers: req?.headers,
      remoteAddress: req?.socket?.remoteAddress || '',
    });
    return res.status(result.status).json(result.body);
  } catch {
    return res.status(500).json({
      ok: false,
      error: 'حدث خطأ داخلي غير متوقع في رعد AI.',
    });
  }
}
