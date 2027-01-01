import { GoogleGenAI } from '@google/genai';

export type RaadAiAction =
  | 'chat'
  | 'explain'
  | 'generate_quiz'
  | 'study_plan'
  | 'extract_question_ocr';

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
const MAX_CONTEXT_SNAPSHOT_CHARS = 1800;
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

function normalizeArabicDigitsServer(raw: string): string {
  return raw
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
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

/** Formats the lightweight platform & student snapshot into clean Arabic facts for the model. */
function formatContextSnapshotForSystem(rawSnapshot: unknown): string {
  if (!rawSnapshot || typeof rawSnapshot !== 'object') return '';
  const snap = rawSnapshot as Record<string, unknown>;
  const lines: string[] = [];

  if (snap.platform && typeof snap.platform === 'object') {
    const p = snap.platform as Record<string, unknown>;
    const totalSections = Number(p.totalSections);
    const totalResources = Number(p.totalResources);
    const totalExams = Number(p.totalExams);
    const totalQuestions = Number(p.totalQuestions);
    const names = Array.isArray(p.sectionNames)
      ? p.sectionNames.map((n) => sanitizeText(n, 60)).filter(Boolean).slice(0, 40)
      : [];
    const pParts: string[] = [];
    if (Number.isFinite(totalSections) && totalSections >= 0) {
      pParts.push(`عدد أقسام المنصة الحالية: ${totalSections}`);
    }
    if (names.length > 0) {
      pParts.push(`أسماء الأقسام: ${names.join('، ')}`);
    }
    if (Number.isFinite(totalResources) && totalResources > 0) {
      pParts.push(`عدد المصادر: ${totalResources}`);
    }
    if (Number.isFinite(totalExams) && totalExams > 0) {
      pParts.push(`عدد الاختبارات: ${totalExams}`);
    }
    if (Number.isFinite(totalQuestions) && totalQuestions > 0) {
      pParts.push(`إجمالي الأسئلة: ${totalQuestions}`);
    }
    if (pParts.length > 0) {
      lines.push(`إحصائيات المنصة الفعلية: ${pParts.join(' | ')}`);
    }
  }

  if (snap.student && typeof snap.student === 'object') {
    const s = snap.student as Record<string, unknown>;
    const sParts: string[] = [];
    const studentName = sanitizeText(s.name, 60);
    if (studentName) sParts.push(`اسم الطالب: ${studentName}`);

    const totalAttempts = Number(s.totalAttempts);
    if (Number.isFinite(totalAttempts)) {
      sParts.push(`عدد الاختبارات المكتملة: ${totalAttempts}`);
    }
    if (Number.isFinite(Number(s.averageScore)) && totalAttempts > 0) {
      sParts.push(`متوسط الدرجات: ${Math.round(Number(s.averageScore))}%`);
    }
    if (Number.isFinite(Number(s.bestScore)) && totalAttempts > 0) {
      sParts.push(`أعلى درجة: ${Math.round(Number(s.bestScore))}%`);
    }
    if (Number.isFinite(Number(s.totalCorrect)) && totalAttempts > 0) {
      sParts.push(`الإجابات الصحيحة: ${Math.round(Number(s.totalCorrect))}`);
    }
    if (Number.isFinite(Number(s.totalWrong)) && totalAttempts > 0) {
      sParts.push(`الأسئلة الخاطئة: ${Math.round(Number(s.totalWrong))}`);
    }

    const formatList = (val: unknown) =>
      Array.isArray(val)
        ? val.map((x) => sanitizeText(x, 80)).filter(Boolean).slice(0, 12).join('، ')
        : '';

    const mastered = formatList(s.masteredSections);
    const focus = formatList(s.focusSections);
    const middle = formatList(s.middleSections);
    const recent = formatList(s.recentAttempts);

    if (mastered) sParts.push(`الأقسام التي أتقنها الطالب (لا تحتاج تركيزاً مكثفاً حالياً): ${mastered}`);
    if (middle) sParts.push(`أقسام بمستوى متوسط: ${middle}`);
    if (focus) sParts.push(`الأقسام التي يقل مستواه فيها وتحتاج تركيزاً: ${focus}`);
    if (recent) sParts.push(`أحدث محاولاته: ${recent}`);

    if (sParts.length > 0) {
      lines.push(`إحصائيات الطالب الفعلية: ${sParts.join(' | ')}`);
    }
  }

  return lines.join('\n').slice(0, MAX_CONTEXT_SNAPSHOT_CHARS);
}

// Concise instruction: fast completion + strict ban on LaTeX + live platform/student stats grounding
const SYSTEM_INSTRUCTION_BASE = [
  'أنت "رعد AI"، مساعد قدرات عربي سريع وواضح في منصة أقسام رعد.',
  'ممنوع تماماً استخدام LaTeX أو رموز $ أو $$ أو \\text أو \\% أو \\times أو \\frac.',
  'اكتب المعادلات بنص عربي واضح فقط مثل: «20 × 5% = 1 ريال»، «20 - 1 = 19 ريال».',
  'إذا سألك الطالب عن عدد أقسام المنصة أو أسمائها أو إحصائياته أو درجاته أو الأقسام التي أتقنها أو التي يجب التركيز عليها أو التي يضعف فيها، أجب بدقة تامة من قسم "البيانات الحية للمنصة والطالب" أدناه دون اختلاق أي أرقام غير موجودة فيه.',
  'إذا لم تتوفر اختبارات مكتملة للطالب بعد، أخبره بلطف أن يجرّب اختباراً أولاً لتظهر له نقاط القوة والضعف.',
  'للتحيات والأسئلة القصيرة أجب بسطر أو سطرين واضحين. ولشرح المسائل: اختصر في 3 إلى 6 أسطر مرقمة مع التحقق من الحساب، ثم سطر مستقل يبدأ بـ "**الإجابة النهائية:**".',
].join('\n');

function buildSystemInstruction(contextSnapshot?: unknown): string {
  const ctxBlock = formatContextSnapshotForSystem(contextSnapshot);
  if (!ctxBlock) return SYSTEM_INSTRUCTION_BASE;
  return `${SYSTEM_INSTRUCTION_BASE}\n\n[البيانات الحية للمنصة والطالب]\n${ctxBlock}`;
}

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

  if (!['chat', 'explain', 'generate_quiz', 'study_plan', 'extract_question_ocr'].includes(action)) {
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

  // -------- ACTION: EXTRACT_QUESTION_OCR (accurate Gemini OCR for image search) --------
  if (action === 'extract_question_ocr') {
    const sanitizedImage = sanitizeImageInput(body.image);
    if (!sanitizedImage || 'error' in sanitizedImage) {
      return {
        status: 400,
        body: {
          ok: false,
          error: sanitizedImage && 'error' in sanitizedImage ? sanitizedImage.error : 'يرجى إرفاق صورة صالحة للبحث.',
        },
      };
    }

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: [
                  'استخرج النص الدقيق للسؤال من الصورة بدقة عالية لأغراض البحث والمطابقة.',
                  'ممنوع استخدام LaTeX أو رموز $ أو \\. حوّل الأرقام العربية الهندية (٠١٢٣٤٥٦٧٨٩) إلى أرقام قياسية (0123456789).',
                  'أعد JSON فقط بهذا الشكل:',
                  '{"questionText":"نص السؤال كاملاً كما يظهر","keywords":["كلمة مفتاحية"],"numbers":["رقم أو نسبة"],"options":["خيار إن وجد"]}',
                ].join('\n'),
              },
              {
                inlineData: {
                  mimeType: sanitizedImage.mimeType,
                  data: sanitizedImage.data,
                },
              },
            ],
          },
        ],
        config: {
          systemInstruction:
            'أنت محرك OCR عربي ورياضي دقيق للغاية. انسخ نص السؤال والأرقام والخيارات من الصورة كما هي بدون حل السؤال. أخرج كائن JSON صالحاً فقط.',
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
      const questionText = normalizeArabicDigitsServer(
        cleanPlainMathServer(sanitizeText(parsed?.questionText, 1200))
      );
      const keywords = Array.isArray(parsed?.keywords)
        ? parsed.keywords
            .map((k) => normalizeArabicDigitsServer(cleanPlainMathServer(sanitizeText(k, 80))))
            .filter(Boolean)
            .slice(0, 18)
        : [];
      const numbers = Array.isArray(parsed?.numbers)
        ? parsed.numbers
            .map((n) => normalizeArabicDigitsServer(sanitizeText(String(n ?? ''), 40)))
            .filter(Boolean)
            .slice(0, 20)
        : [];
      const options = Array.isArray(parsed?.options)
        ? parsed.options
            .map((o) => normalizeArabicDigitsServer(cleanPlainMathServer(sanitizeText(o, 180))))
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const combinedText = [questionText, ...options, ...keywords].filter(Boolean).join(' ').trim();
      return {
        status: 200,
        body: {
          ok: true,
          ocr: {
            questionText,
            keywords,
            numbers,
            options,
            combinedText,
          },
        },
      };
    } catch (err) {
      return formatUpstreamError(err);
    }
  }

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
          systemInstruction: buildSystemInstruction(body.contextSnapshot),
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
    const section: 'كمي' | 'لفظي' | 'مختلط' =
      rawSection === 'لفظي' ? 'لفظي' : rawSection === 'مختلط' ? 'مختلط' : 'كمي';
    const defaultCount = section === 'لفظي' ? 3 : 5;
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.min(25, Math.max(3, Math.round(rawCount))) : defaultCount;
    const rawDifficulty = sanitizeText(body.difficulty, 30);
    const difficulty = ['سهل', 'متوسط', 'متقدم', 'مختلط'].includes(rawDifficulty) ? rawDifficulty : 'متوسط';
    const topic = sanitizeText(body.topic, 120);

    // Strict rule: odd count priority goes to VERBAL (لفظي)
    const verbalCount = section === 'مختلط' ? Math.ceil(count / 2) : section === 'لفظي' ? count : 0;
    const quantCount = section === 'مختلط' ? Math.floor(count / 2) : section === 'كمي' ? count : 0;

    type NormalizedQuizQ = {
      id: string;
      questionText: string;
      options: string[];
      correctOptionIndex: number;
      explanation: string;
      difficulty: string;
      section: 'لفظي' | 'كمي';
    };

    const classifyQuestionSection = (
      rawItemSection: unknown,
      questionText: string
    ): 'لفظي' | 'كمي' => {
      if (section === 'لفظي') return 'لفظي';
      if (section === 'كمي') return 'كمي';
      const s = sanitizeText(rawItemSection, 20);
      if (s.includes('لفظ')) return 'لفظي';
      if (s.includes('كم')) return 'كمي';
      const verbalHintRegex = /(تناظر|إكمال|اكمال|خطأ سياق|مفردة شاذة|استيعاب|جملة|معنى|ضد|مرادف|علاقة بين|الكلمتين|الفراغ)/;
      const quantHintRegex = /(\d|[+\-×÷=><%]|نسبة|مثلث|دائرة|مربع|مستطيل|مساحة|محيط|متوسط|معادلة|س\s*[+=]|زاوية|سرعة|احتمال)/;
      if (verbalHintRegex.test(questionText) && !quantHintRegex.test(questionText)) return 'لفظي';
      if (quantHintRegex.test(questionText) && !verbalHintRegex.test(questionText)) return 'كمي';
      return verbalHintRegex.test(questionText) ? 'لفظي' : 'كمي';
    };

    const normalizeQuizBatch = (rawList: unknown[], startIdx: number): NormalizedQuizQ[] => {
      const out: NormalizedQuizQ[] = [];
      rawList.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const q = item as Record<string, unknown>;
        const questionText = cleanPlainMathServer(sanitizeText(q.questionText, 900));
        const options = Array.isArray(q.options)
          ? q.options
              .map((opt) => cleanPlainMathServer(sanitizeText(opt, 240)))
              .filter(Boolean)
              .slice(0, 4)
          : [];
        if (!questionText || options.length < 4) return;
        const rawCorrect = Number(q.correctOptionIndex);
        const correctOptionIndex =
          Number.isInteger(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length
            ? rawCorrect
            : 0;
        const explanation = cleanPlainMathServer(sanitizeText(q.explanation, 900));
        const qDifficulty = sanitizeText(q.difficulty, 40) || difficulty;
        const qSection = classifyQuestionSection(q.section, questionText);
        out.push({
          id: `raad_ai_q_${Date.now()}_${startIdx + idx}`,
          questionText,
          options,
          correctOptionIndex,
          explanation,
          difficulty: qDifficulty,
          section: qSection,
        });
      });
      return out;
    };

    const quizPrompt = [
      `أنشئ اختبار قدرات مباشراً بالعربية يحتوي على ${count} أسئلة كاملة بالضبط (ممنوع LaTeX أو $ أو \\):`,
      section === 'مختلط'
        ? `- القسم: مختلط بتوزيع إلزامي صارم: ${verbalCount} سؤال لفظي + ${quantCount} سؤال كمي = ${count} سؤال بالضبط (الأولوية للفظي في العدد الفردي) | الصعوبة: ${difficulty}`
        : `- القسم: ${section} | العدد المطلوب: ${count} سؤال بالضبط | الصعوبة: ${difficulty}`,
      topic
        ? `- الموضوع: ${topic}`
        : section === 'مختلط'
        ? '- الموضوع: مزيج متوازن من أسئلة اللفظي القصيرة (تناظر لفظي، إكمال جمل، خطأ سياقي بدون قطع طويلة) والكمي القصيرة (جبر، نسبة، هندسة).'
        : section === 'لفظي'
        ? '- الموضوع: تناظر لفظي وإكمال جمل وخطأ سياقي (أسئلة قصيرة دون قطع طويلة).'
        : '- الموضوع: أسئلة قدرات كمية قصيرة ومباشرة.',
      `- أعد JSON فقط بمصفوفة questions تحتوي على ${count} عنصر بالضبط، وضع حقل "section" بقيمة "لفظي" أو "كمي" لكل سؤال، و4 خيارات وشرح في سطر واحد فقط:`,
      `{"title":"...","description":"...","questions":[{"section":"${section === 'كمي' ? 'كمي' : 'لفظي'}","questionText":"...","options":["...","...","...","..."],"correctOptionIndex":0,"explanation":"شرح في سطر واحد","difficulty":"${difficulty}"}]}`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: quizPrompt,
        config: {
          systemInstruction:
            'أنت مولّد اختبارات قدرات عربي دقيق. ممنوع استخدام LaTeX أو $ أو \\. أخرج كائن JSON صالحاً فقط يلتزم تماماً بالعدد المطلوب وتقسيم اللفظي والكمي بدقة.',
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
      const initialBatch = normalizeQuizBatch(rawQuestions, 0);

      const seenNormTexts = new Set<string>();
      const verbalBucket: NormalizedQuizQ[] = [];
      const quantBucket: NormalizedQuizQ[] = [];

      const pushToBucket = (q: NormalizedQuizQ) => {
        const key = q.questionText.replace(/\s+/g, ' ').trim();
        if (!key || seenNormTexts.has(key)) return;
        seenNormTexts.add(key);
        if (q.section === 'لفظي') {
          if (verbalBucket.length < verbalCount) verbalBucket.push(q);
        } else {
          if (quantBucket.length < quantCount) quantBucket.push(q);
        }
      };

      initialBatch.forEach(pushToBucket);

      // Single targeted top-up if either bucket is still short of its exact required count
      const verbalMissing = Math.max(0, verbalCount - verbalBucket.length);
      const quantMissing = Math.max(0, quantCount - quantBucket.length);
      if ((verbalMissing > 0 || quantMissing > 0) && initialBatch.length > 0) {
        try {
          const totalMissing = verbalMissing + quantMissing;
          const topUpPrompt = [
            `أكمل اختبار القدرات بتوليد ${totalMissing} أسئلة إضافية جديدة ومختلفة فقط (ممنوع التكرار وممنوع LaTeX أو $ أو \\):`,
            verbalMissing > 0 ? `- مطلوب بالضبط: ${verbalMissing} أسئلة لفظي (section: "لفظي")` : '',
            quantMissing > 0 ? `- مطلوب بالضبط: ${quantMissing} أسئلة كمي (section: "كمي")` : '',
            `- الصعوبة: ${difficulty}${topic ? ` | الموضوع: ${topic}` : ''}`,
            `- أعد JSON فقط:`,
            `{"questions":[{"section":"${verbalMissing > 0 ? 'لفظي' : 'كمي'}","questionText":"...","options":["...","...","...","..."],"correctOptionIndex":0,"explanation":"شرح في سطر واحد","difficulty":"${difficulty}"}]}`,
          ]
            .filter(Boolean)
            .join('\n');

          const topUpResp = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: topUpPrompt,
            config: {
              systemInstruction:
                'أخرج كائن JSON صالحاً فقط يحتوي على أسئلة قدرات إضافية جديدة مطابقة تماماً للعدد والقسم المطلوبين.',
              responseMimeType: 'application/json',
            },
          });
          const topUpText = extractGenerateContentText(topUpResp);
          const topUpParsed = topUpText ? extractSafeJsonObject(topUpText) : null;
          const topUpRaw = Array.isArray(topUpParsed?.questions) ? topUpParsed.questions : [];
          normalizeQuizBatch(topUpRaw, initialBatch.length + 100).forEach(pushToBucket);
        } catch {
          // Keep collected questions cleanly without failing the whole request
        }
      }

      const finalVerbal = verbalBucket.slice(0, verbalCount);
      const finalQuant = quantBucket.slice(0, quantCount);
      const validQuestions: NormalizedQuizQ[] = [];
      if (section === 'مختلط') {
        // Interleave verbal first then quant while keeping exact counts
        const maxLen = Math.max(finalVerbal.length, finalQuant.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < finalVerbal.length) validQuestions.push(finalVerbal[i]);
          if (i < finalQuant.length) validQuestions.push(finalQuant[i]);
        }
      } else {
        validQuestions.push(...finalVerbal, ...finalQuant);
      }

      const strictlyTrimmed = validQuestions.slice(0, count);
      if (strictlyTrimmed.length === 0) {
        return {
          status: 502,
          body: { ok: false, error: 'تعذّر توليد أسئلة مطابقة للمواصفات. يرجى إعادة المحاولة.' },
        };
      }

      const actualVerbal = strictlyTrimmed.filter((q) => q.section === 'لفظي').length;
      const actualQuant = strictlyTrimmed.filter((q) => q.section === 'كمي').length;

      const title =
        section === 'مختلط'
          ? `اختبار مختلط (${actualVerbal} لفظي + ${actualQuant} كمي)`
          : cleanPlainMathServer(sanitizeText(parsed?.title, 120)) ||
            `اختبار ${section}${topic ? ` — ${topic}` : ''} (${strictlyTrimmed.length} أسئلة)`;
      const description =
        cleanPlainMathServer(sanitizeText(parsed?.description, 260)) ||
        (section === 'مختلط'
          ? `اختبار مختلط تم إنشاؤه عبر رعد AI (${actualVerbal} لفظي · ${actualQuant} كمي) • مستوى ${difficulty}`
          : `اختبار مخصص تم إنشاؤه عبر رعد AI • مستوى ${difficulty}`);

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
            breakdown: {
              verbal: actualVerbal,
              quant: actualQuant,
              total: strictlyTrimmed.length,
            },
            questions: strictlyTrimmed,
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
  const ctxHint = formatContextSnapshotForSystem(body.contextSnapshot);
  const planPrompt = [
    `أنشئ جدول مذاكرة قدرات عملي:`,
    `- اليوم: ${todayIso} | الاختبار: ${examDate} | المعدل: ${dailyHours} | المرحلة: ${stage}`,
    focusNotes ? `- ملاحظات: ${focusNotes}` : '',
    ctxHint ? `- سياق الطالب والمنصة: ${ctxHint}` : '',
    `نظّم الخطة في 5 إلى 14 يوماً/مرحلة متوازنة بين الكمي واللفظي والمراجعة (مع التركيز على نقاط الضعف إن وجدت).`,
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
