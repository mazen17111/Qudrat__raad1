import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  Send,
  ImagePlus,
  X,
  Plus,
  Trash2,
  ClipboardList,
  CalendarDays,
  BookOpenCheck,
  Copy,
  Check,
  Play,
  BookmarkCheck,
  AlertCircle,
  Loader2,
  History,
  ChevronDown,
  Lightbulb,
  User,
  RotateCcw,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { ContentItem, ExamAttempt, ExamQuestion, ResourceItem, SectionItem, StudentUser } from '../types';
import { getCachedExamAttempts, mergeRemoteExamAttempts } from '../utils/examAttemptsCache';
import { SafeRaadAiText, cleanRaadAiMathText } from './SafeRaadAiText';
import {
  RaadAiClientError,
  RaadAiMessage,
  RaadAiStudyPlan,
  RaadAiThread,
  buildImageExplanationCacheKey,
  buildLocalPlatformQuiz,
  buildQuizCacheKey,
  buildRaadAiContextSnapshot,
  clearAllRaadThreads,
  compressImageForAi,
  createEmptyRaadThread,
  deleteSavedStudyPlan,
  drawRandomQuantQuestionsFromPlatform,
  getCachedGeneratedQuiz,
  getCachedQuestionExplanation,
  loadRaadThreads,
  loadSavedStudyPlans,
  mergeMixedQuizQuestions,
  postRaadAiJson,
  quizPayloadToContentItem,
  saveCachedGeneratedQuiz,
  saveCachedQuestionExplanation,
  saveRaadThreads,
  saveStudyPlanLocally,
  requestRaadAiReply,
} from '../utils/raadAiStorage';

export interface RaadAiViewProps {
  isDarkMode: boolean;
  currentUser?: StudentUser | null;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
  onSelectExam?: (exam: ContentItem) => void;
  compactMode?: boolean;
  initialImage?: {
    dataUrl: string;
    mimeType: string;
    label: string;
    contentHash: string;
  };
  initialPrompt?: string;
  onInitialPayloadConsumed?: () => void;
}

type ActiveToolPanel = 'none' | 'quiz' | 'study_plan' | 'saved_plans';

interface PendingRetryState {
  kind: 'chat' | 'quiz' | 'study_plan';
  targetThreadId: string;
  errorMsgId: string;
  payload: Record<string, unknown>;
  quizMeta?: {
    section: 'كمي' | 'لفظي' | 'مختلط';
    difficulty: string;
    topic?: string;
    verbalCount?: number;
    quantCount?: number;
  };
  planStage?: 'تأسيس' | 'حل وتدريب فقط';
  planExamDate?: string;
  planDailyHours?: string;
  isRateLimit: boolean;
}

export const RaadAiView: React.FC<RaadAiViewProps> = ({
  isDarkMode,
  currentUser,
  sections,
  resources,
  contentItems,
  onSelectExam,
  compactMode = false,
  initialImage,
  initialPrompt,
  onInitialPayloadConsumed,
}) => {
  const scopeUserId = currentUser?.id || null;

  // ---------------- Local Persistence State (user-scoped, 0 onSnapshot) ----------------
  const [threads, setThreads] = useState<RaadAiThread[]>(() => {
    const loaded = loadRaadThreads(scopeUserId);
    return loaded.length > 0 ? loaded : [createEmptyRaadThread()];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const loaded = loadRaadThreads(scopeUserId);
    return loaded[0]?.id || '';
  });
  const [showThreadList, setShowThreadList] = useState(false);
  const [savedPlans, setSavedPlans] = useState<RaadAiStudyPlan[]>(() => loadSavedStudyPlans(scopeUserId));
  const [studentAttempts, setStudentAttempts] = useState<ExamAttempt[]>(() =>
    scopeUserId ? getCachedExamAttempts(scopeUserId) : []
  );

  // ---------------- Composer & Streaming State ----------------
  const [inputText, setInputText] = useState('');
  const [explainMode, setExplainMode] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    label: string;
    contentHash: string;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  // ---------------- Rate Limit (429) Retry & Countdown ----------------
  const [pendingRetry, setPendingRetry] = useState<PendingRetryState | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // ---------------- Quick Action Panels ----------------
  const [activePanel, setActivePanel] = useState<ActiveToolPanel>('none');

  // Quiz builder form
  const [quizSection, setQuizSection] = useState<'كمي' | 'لفظي' | 'مختلط'>('كمي');
  const [quizCount, setQuizCount] = useState<number>(5);
  const [customQuizCount, setCustomQuizCount] = useState<string>('');
  const [quizDifficulty, setQuizDifficulty] = useState<string>('متوسط');
  const [quizTopic, setQuizTopic] = useState<string>('');

  // Study plan form
  const [planExamDate, setPlanExamDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [planDailyHours, setPlanDailyHours] = useState<string>('ساعتان يومياً');
  const [planStage, setPlanStage] = useState<'تأسيس' | 'حل وتدريب فقط'>('تأسيس');
  const [planNotes, setPlanNotes] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const cooldownSecondsRef = useRef<number>(0);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createEmptyRaadThread();

  // One-time read-only sync of student exam attempts ONLY if local cache is empty (zero onSnapshot)
  useEffect(() => {
    if (!scopeUserId) {
      setStudentAttempts([]);
      return;
    }
    const cached = getCachedExamAttempts(scopeUserId);
    setStudentAttempts(cached);
    if (cached.length > 0) return;

    let cancelled = false;
    void (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'exam_attempts'), where('userId', '==', scopeUserId))
        );
        if (cancelled) return;
        const fetched: ExamAttempt[] = [];
        snap.forEach((d) => {
          fetched.push({ id: d.id, ...(d.data() as Omit<ExamAttempt, 'id'>) });
        });
        if (fetched.length > 0) {
          const merged = mergeRemoteExamAttempts(scopeUserId, fetched);
          setStudentAttempts(merged);
        }
      } catch {
        // Silently keep local cache if offline or quota-limited
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scopeUserId]);

  // Preload initial image/prompt when launched from Question Search ("اشرح الصورة مباشرة عبر رعد AI")
  useEffect(() => {
    if (!initialImage && !initialPrompt) return;
    if (initialImage) {
      setAttachedImage(initialImage);
      setExplainMode(true);
    }
    if (typeof initialPrompt === 'string' && initialPrompt.trim()) {
      setInputText(initialPrompt);
    }
    setActivePanel('none');
    onInitialPayloadConsumed?.();
  }, [initialImage, initialPrompt, onInitialPayloadConsumed]);

  useEffect(() => {
    if (!activeThreadId && threads[0]?.id) {
      setActiveThreadId(threads[0].id);
    }
  }, [activeThreadId, threads]);

  useEffect(() => {
    if (!streamingMsgId) {
      saveRaadThreads(threads, scopeUserId);
    }
  }, [threads, streamingMsgId, scopeUserId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [activeThread.messages.length, isSending]);

  useEffect(() => {
    cooldownSecondsRef.current = cooldownSeconds;
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const showTempNotice = useCallback((msg: string) => {
    setInlineNotice(msg);
    window.setTimeout(() => {
      setInlineNotice((prev) => (prev === msg ? '' : prev));
    }, 3000);
  }, []);

  const appendMessagesToThread = useCallback(
    (targetThreadId: string, newMessages: RaadAiMessage[], suggestedTitle?: string) => {
      const now = new Date().toISOString();
      setThreads((prev) => {
        const exists = prev.some((t) => t.id === targetThreadId);
        if (!exists) {
          return [
            {
              id: targetThreadId,
              title: suggestedTitle || 'محادثة جديدة',
              createdAt: now,
              updatedAt: now,
              messages: newMessages,
            },
            ...prev,
          ];
        }
        return prev
          .map((t) => {
            if (t.id !== targetThreadId) return t;
            const shouldRename =
              suggestedTitle && (t.messages.length === 0 || t.title === 'محادثة جديدة');
            return {
              ...t,
              title: shouldRename ? suggestedTitle.slice(0, 42) : t.title,
              updatedAt: now,
              messages: [...t.messages, ...newMessages],
            };
          })
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      });
    },
    []
  );

  const updateMessageInThread = useCallback(
    (targetThreadId: string, messageId: string, patch: Partial<RaadAiMessage>) => {
      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== targetThreadId) return t;
          return {
            ...t,
            updatedAt: new Date().toISOString(),
            messages: t.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m)),
          };
        })
      );
    },
    []
  );

  const removeMessageFromThread = useCallback((targetThreadId: string, messageId: string) => {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== targetThreadId) return t;
        return {
          ...t,
          messages: t.messages.filter((m) => m.id !== messageId),
        };
      })
    );
  }, []);

  const handleCopy = useCallback(
    async (text: string, key: string) => {
      try {
        await navigator.clipboard.writeText(cleanRaadAiMathText(text));
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 2000);
      } catch {
        showTempNotice('تعذّر النسخ التلقائي، يمكنك تحديد النص ونسخه يدوياً.');
      }
    },
    [showTempNotice]
  );

  // ---------------- Image Upload & Ctrl+V Paste ----------------
  const processImageFile = useCallback(async (file: File) => {
    setAttachmentError('');
    try {
      const compressed = await compressImageForAi(file);
      setAttachedImage(compressed);
      setExplainMode(true);
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'تعذّر إرفاق الصورة.');
    }
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void processImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [processImageFile]);

  // ---------------- Thread Actions ----------------
  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    const fresh = createEmptyRaadThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setActivePanel('none');
    setShowThreadList(false);
    setAttachedImage(null);
    setAttachmentError('');
    setInputText('');
    setExplainMode(false);
    setPendingRetry(null);
    setStreamingMsgId(null);
    setIsSending(false);
    inFlightRef.current = false;
  };

  const handleDeleteThread = (threadId: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createEmptyRaadThread();
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllChats = () => {
    abortControllerRef.current?.abort();
    clearAllRaadThreads(scopeUserId);
    const fresh = createEmptyRaadThread();
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    setConfirmClear(false);
    setShowThreadList(false);
    setPendingRetry(null);
    setStreamingMsgId(null);
    setIsSending(false);
    inFlightRef.current = false;
    showTempNotice('تم مسح سجل المحادثات المحلي بالكامل.');
  };

  // ---------------- Streaming Chat / Explain Execution ----------------
  const executeChatStream = useCallback(
    async (targetId: string, payload: Record<string, unknown>, imageCacheKey?: string) => {
      if (inFlightRef.current || cooldownSecondsRef.current > 0) return;
      inFlightRef.current = true;

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const assistantMsgId = `a_${Date.now()}`;
      appendMessagesToThread(targetId, [
        {
          id: assistantMsgId,
          role: 'assistant',
          text: '',
          createdAt: new Date().toISOString(),
        },
      ]);
      setIsSending(true);
      setStreamingMsgId(assistantMsgId);
      setPendingRetry(null);

      try {
        const finalText = await requestRaadAiReply({
          payload,
          signal: controller.signal,
        });
        const cleaned = cleanRaadAiMathText(finalText);
        if (imageCacheKey && cleaned) {
          saveCachedQuestionExplanation(imageCacheKey, cleaned);
        }
        updateMessageInThread(targetId, assistantMsgId, {
          text: cleaned,
          isError: false,
        });
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          removeMessageFromThread(targetId, assistantMsgId);
          return;
        }
        const is429 = err instanceof RaadAiClientError && err.status === 429;
        const retrySecs =
          err instanceof RaadAiClientError && err.retryAfterSeconds
            ? err.retryAfterSeconds
            : is429
            ? 20
            : 0;

        const message =
          err instanceof Error ? err.message : 'تعذّر الاتصال بخدمة رعد AI حالياً.';
        updateMessageInThread(targetId, assistantMsgId, {
          text: message,
          isError: true,
        });
        setPendingRetry({
          kind: 'chat',
          targetThreadId: targetId,
          errorMsgId: assistantMsgId,
          payload,
          isRateLimit: is429,
        });
        if (retrySecs > 0) {
          setCooldownSeconds(retrySecs);
        }
      } finally {
        inFlightRef.current = false;
        setStreamingMsgId(null);
        setIsSending(false);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [appendMessagesToThread, removeMessageFromThread, updateMessageInThread]
  );

  // ---------------- Send Chat / Explain ----------------
  const handleSendMessage = async () => {
    const cleanText = inputText.trim();
    if ((!cleanText && !attachedImage) || inFlightRef.current || isSending || cooldownSecondsRef.current > 0) return;

    const targetId = activeThread.id;
    const isExplain = explainMode || Boolean(attachedImage);
    const currentImage = attachedImage;

    const userMsg: RaadAiMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanText || 'اشرح هذه المسألة خطوة بخطوة',
      createdAt: new Date().toISOString(),
      hasImage: Boolean(currentImage),
      imageLabel: currentImage?.label,
    };

    // Send at most the last 4 messages to keep replies fast and light
    const historyPayload = activeThread.messages
      .filter((m) => !m.isError && m.text)
      .slice(-4)
      .map((m) => ({
        role: m.role,
        text: m.text.slice(0, currentImage ? 400 : 650),
      }));

    appendMessagesToThread(
      targetId,
      [userMsg],
      cleanText ? cleanText.slice(0, 36) : 'شرح مسألة بالصورة'
    );
    setInputText('');
    setAttachedImage(null);
    setAttachmentError('');
    setActivePanel('none');

    // Check local image explanation cache first (0 API calls!)
    const imageCacheKey = currentImage
      ? buildImageExplanationCacheKey(currentImage.contentHash, cleanText)
      : undefined;
    if (imageCacheKey) {
      const cachedImgReply = getCachedQuestionExplanation(imageCacheKey);
      if (cachedImgReply) {
        appendMessagesToThread(targetId, [
          {
            id: `a_cache_${Date.now()}`,
            role: 'assistant',
            text: cachedImgReply,
            createdAt: new Date().toISOString(),
          },
        ]);
        showTempNotice('تم عرض شرح الصورة المحفوظ محلياً لتوفير الحصة.');
        return;
      }
    }

    const contextSnapshot = buildRaadAiContextSnapshot({
      currentUser,
      sections,
      resources,
      contentItems,
      attempts: studentAttempts,
    });

    await executeChatStream(
      targetId,
      {
        action: isExplain ? 'explain' : 'chat',
        message: cleanText,
        history: historyPayload,
        contextSnapshot,
        image: currentImage
          ? {
              data: currentImage.dataUrl,
              mimeType: currentImage.mimeType,
            }
          : undefined,
      },
      imageCacheKey
    );
  };

  // ---------------- Execute Quiz Generation API (VERBAL ONLY via Gemini) ----------------
  const executeQuizApi = useCallback(
    async (
      targetId: string,
      payload: Record<string, unknown>,
      quizMeta: {
        section: 'كمي' | 'لفظي' | 'مختلط';
        difficulty: string;
        topic?: string;
        verbalCount?: number;
        quantCount?: number;
      }
    ) => {
      if (inFlightRef.current || cooldownSecondsRef.current > 0) return;
      // Hard client-side guard: never send a quant-only request to Gemini
      if (quizMeta.section === 'كمي') return;

      inFlightRef.current = true;
      setIsSending(true);
      setPendingRetry(null);
      try {
        const expectedVerbal =
          quizMeta.verbalCount || Math.min(25, Math.max(1, Math.round(Number(payload.count) || 5)));
        const data = await postRaadAiJson({
          ...payload,
          section: 'لفظي',
          count: expectedVerbal,
        });
        const q = (data.quiz && typeof data.quiz === 'object' ? data.quiz : {}) as Record<string, unknown>;
        const rawVerbal = ((Array.isArray(q.questions) ? q.questions : []) as ExamQuestion[])
          .filter((item) => item && item.section !== 'كمي')
          .slice(0, expectedVerbal)
          .map((item) => ({ ...item, section: 'لفظي' as const }));

        if (rawVerbal.length === 0) {
          throw new Error('لم يتم توليد أسئلة لفظية كافية. يرجى إعادة المحاولة.');
        }

        // Cache ONLY the verbal AI portion so mixed quizzes always draw fresh shuffled platform quant images
        const verbalCacheKey = buildQuizCacheKey({
          section: 'لفظي',
          count: expectedVerbal,
          difficulty: quizMeta.difficulty,
          topic: quizMeta.topic,
        });
        saveCachedGeneratedQuiz(verbalCacheKey, {
          title: `اختبار لفظي${quizMeta.topic ? ` — ${quizMeta.topic}` : ''} (${rawVerbal.length} أسئلة)`,
          description: `أسئلة لفظي تم توليدها عبر رعد AI • مستوى ${quizMeta.difficulty}`,
          section: 'لفظي',
          difficulty: quizMeta.difficulty,
          topic: quizMeta.topic || undefined,
          source: 'ai',
          questions: rawVerbal,
          breakdown: { verbal: rawVerbal.length, quant: 0 },
          durationMinutes: Math.max(5, Math.ceil(rawVerbal.length * 1.5)),
        });

        if (quizMeta.section === 'مختلط') {
          const requestedQuant = Math.max(0, quizMeta.quantCount ?? 0);
          const quantDraw = drawRandomQuantQuestionsFromPlatform({
            count: requestedQuant,
            topic: quizMeta.topic,
            sections,
            resources,
            contentItems,
          });
          const merged = mergeMixedQuizQuestions(rawVerbal, quantDraw.questions);
          const mixedQuiz = {
            title: `اختبار مختلط (${merged.verbal} لفظي + ${merged.quant} كمي)`,
            description: `لفظي عبر رعد AI (${merged.verbal}) + كمي من صور واختبارات المنصة (${merged.quant}) • مستوى ${quizMeta.difficulty}`,
            section: 'مختلط' as const,
            difficulty: quizMeta.difficulty,
            topic: quizMeta.topic || undefined,
            source: 'hybrid' as const,
            questions: merged.questions,
            breakdown: { verbal: merged.verbal, quant: merged.quant },
            durationMinutes: Math.max(5, Math.ceil(merged.questions.length * 1.5)),
            notice: quantDraw.shortageMessage,
          };

          const noteSuffix = quantDraw.shortageMessage ? `\n\n⚠️ ${quantDraw.shortageMessage}` : '';
          appendMessagesToThread(targetId, [
            {
              id: `a_quiz_${Date.now()}`,
              role: 'assistant',
              text: `أنشأت لك اختباراً مختلطاً (${mixedQuiz.questions.length} أسئلة: ${merged.verbal} لفظي من رعد AI + ${merged.quant} كمي من صور واختبارات المنصة).${noteSuffix}\n\nاضغط **ابدأ الاختبار الآن**.`,
              createdAt: new Date().toISOString(),
              quiz: mixedQuiz,
            },
          ]);
          return;
        }

        const aiQuiz = {
          title: String(q.title || `اختبار لفظي${quizMeta.topic ? ` — ${quizMeta.topic}` : ''} (${rawVerbal.length} أسئلة)`),
          description: String(
            q.description || `أسئلة لفظي تم توليدها عبر رعد AI • مستوى ${quizMeta.difficulty}`
          ),
          section: 'لفظي' as const,
          difficulty: quizMeta.difficulty,
          topic: quizMeta.topic || undefined,
          source: 'ai' as const,
          questions: rawVerbal,
          breakdown: { verbal: rawVerbal.length, quant: 0 },
          durationMinutes: Math.max(5, Math.ceil(rawVerbal.length * 1.5)),
        };

        appendMessagesToThread(targetId, [
          {
            id: `a_quiz_${Date.now()}`,
            role: 'assistant',
            text: `أنشأت لك اختبار قدرات لفظي مخصصاً (${aiQuiz.questions.length} أسئلة). اضغط **ابدأ الاختبار الآن**.`,
            createdAt: new Date().toISOString(),
            quiz: aiQuiz,
          },
        ]);
      } catch (err) {
        const is429 = err instanceof RaadAiClientError && err.status === 429;
        const retrySecs =
          err instanceof RaadAiClientError && err.retryAfterSeconds
            ? err.retryAfterSeconds
            : is429
            ? 20
            : 0;
        const errorMsgId = `e_quiz_${Date.now()}`;
        appendMessagesToThread(targetId, [
          {
            id: errorMsgId,
            role: 'assistant',
            text: err instanceof Error ? err.message : 'تعذّر إنشاء الاختبار حالياً.',
            createdAt: new Date().toISOString(),
            isError: true,
          },
        ]);
        setPendingRetry({
          kind: 'quiz',
          targetThreadId: targetId,
          errorMsgId,
          payload,
          quizMeta,
          isRateLimit: is429,
        });
        if (retrySecs > 0) setCooldownSeconds(retrySecs);
      } finally {
        inFlightRef.current = false;
        setIsSending(false);
      }
    },
    [appendMessagesToThread, contentItems, resources, sections]
  );

  // ---------------- Execute Study Plan API ----------------
  const executeStudyPlanApi = useCallback(
    async (
      targetId: string,
      payload: Record<string, unknown>,
      meta: { stage: 'تأسيس' | 'حل وتدريب فقط'; examDate: string; dailyHours: string }
    ) => {
      if (inFlightRef.current || cooldownSecondsRef.current > 0) return;
      inFlightRef.current = true;
      setIsSending(true);
      setPendingRetry(null);
      try {
        const data = await postRaadAiJson(payload);
        const p = (data.plan && typeof data.plan === 'object' ? data.plan : {}) as Record<string, unknown>;
        const plan: RaadAiStudyPlan = {
          id: `plan_${Date.now()}`,
          title: String(p.title || `جدول مذاكرة ${meta.stage}`),
          summary: String(p.summary || ''),
          examDate: String(p.examDate || meta.examDate),
          dailyHours: String(p.dailyHours || meta.dailyHours),
          stage: meta.stage,
          days: Array.isArray(p.days) ? p.days : [],
          createdAt: new Date().toISOString(),
        };

        appendMessagesToThread(targetId, [
          {
            id: `a_plan_${Date.now()}`,
            role: 'assistant',
            text: `أعددت لك **${plan.title}**. يمكنك حفظه محلياً على جهازك والرجوع إليه في أي وقت.`,
            createdAt: new Date().toISOString(),
            studyPlan: plan,
          },
        ]);
      } catch (err) {
        const is429 = err instanceof RaadAiClientError && err.status === 429;
        const retrySecs =
          err instanceof RaadAiClientError && err.retryAfterSeconds
            ? err.retryAfterSeconds
            : is429
            ? 20
            : 0;
        const errorMsgId = `e_plan_${Date.now()}`;
        appendMessagesToThread(targetId, [
          {
            id: errorMsgId,
            role: 'assistant',
            text: err instanceof Error ? err.message : 'تعذّر إنشاء جدول المذاكرة حالياً.',
            createdAt: new Date().toISOString(),
            isError: true,
          },
        ]);
        setPendingRetry({
          kind: 'study_plan',
          targetThreadId: targetId,
          errorMsgId,
          payload,
          planStage: meta.stage,
          planExamDate: meta.examDate,
          planDailyHours: meta.dailyHours,
          isRateLimit: is429,
        });
        if (retrySecs > 0) setCooldownSeconds(retrySecs);
      } finally {
        inFlightRef.current = false;
        setIsSending(false);
      }
    },
    [appendMessagesToThread]
  );

  const handleRetryPending = async () => {
    if (!pendingRetry || inFlightRef.current || isSending || cooldownSecondsRef.current > 0) return;
    const req = pendingRetry;
    removeMessageFromThread(req.targetThreadId, req.errorMsgId);
    setPendingRetry(null);

    if (req.kind === 'chat') {
      await executeChatStream(req.targetThreadId, req.payload);
      return;
    }
    if (req.kind === 'quiz' && req.quizMeta) {
      await executeQuizApi(req.targetThreadId, req.payload, req.quizMeta);
      return;
    }
    if (req.kind === 'study_plan' && req.planStage && req.planExamDate && req.planDailyHours) {
      await executeStudyPlanApi(req.targetThreadId, req.payload, {
        stage: req.planStage,
        examDate: req.planExamDate,
        dailyHours: req.planDailyHours,
      });
    }
  };

  // ---------------- Generate Custom Quiz ----------------
  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || isSending) return;
    const targetId = activeThread.id;
    const cleanTopic = quizTopic.trim();

    const totalCount = Math.min(25, Math.max(3, Math.round(quizCount)));
    const expectedVerbal = quizSection === 'مختلط' ? Math.ceil(totalCount / 2) : quizSection === 'لفظي' ? totalCount : 0;
    const expectedQuant = quizSection === 'مختلط' ? Math.floor(totalCount / 2) : quizSection === 'كمي' ? totalCount : 0;

    appendMessagesToThread(
      targetId,
      [
        {
          id: `u_quiz_${Date.now()}`,
          role: 'user',
          text: `أنشئ لي اختبار ${quizSection} (${totalCount} أسئلة${
            quizSection === 'مختلط' ? `: ${expectedVerbal} لفظي + ${expectedQuant} كمي` : ''
          }) — مستوى ${quizDifficulty}${cleanTopic ? ` — موضوع: ${cleanTopic}` : ''}`,
          createdAt: new Date().toISOString(),
        },
      ],
      `اختبار ${quizSection}${cleanTopic ? `: ${cleanTopic}` : ''}`
    );
    setActivePanel('none');

    // ---------- CASE 1: كمي فقط — 100% from Platform Images & Exams (ZERO AI call) ----------
    if (quizSection === 'كمي') {
      const quantDraw = drawRandomQuantQuestionsFromPlatform({
        count: totalCount,
        topic: cleanTopic,
        sections,
        resources,
        contentItems,
      });

      if (quantDraw.questions.length === 0) {
        appendMessagesToThread(targetId, [
          {
            id: `a_quiz_empty_${Date.now()}`,
            role: 'assistant',
            text:
              quantDraw.shortageMessage ||
              'لا توجد أسئلة كمي مرفوعة حالياً في بنك المنصة. (تم منع توليد أسئلة الكمي نصياً بالذكاء الاصطناعي للحفاظ على دقة الاختبارات).',
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      const quantQuiz = {
        title: `اختبار كمي${cleanTopic ? ` — ${cleanTopic}` : ''} (${quantDraw.questions.length} أسئلة)`,
        description: `تم السحب عشوائياً من صور واختبارات الكمي المرفوعة في منصة أقسام رعد • مستوى ${quizDifficulty}`,
        section: 'كمي' as const,
        difficulty: quizDifficulty,
        topic: cleanTopic || undefined,
        source: 'local' as const,
        questions: quantDraw.questions,
        breakdown: { verbal: 0, quant: quantDraw.questions.length },
        durationMinutes: Math.max(5, Math.ceil(quantDraw.questions.length * 1.5)),
        notice: quantDraw.shortageMessage,
      };

      const noteSuffix = quantDraw.shortageMessage ? `\n\n⚠️ ${quantDraw.shortageMessage}` : '';
      appendMessagesToThread(targetId, [
        {
          id: `a_quiz_${Date.now()}`,
          role: 'assistant',
          text: `سحبت لك ${quantQuiz.questions.length} أسئلة كمي عشوائياً وبدون تكرار من صور واختبارات المنصة (بدون استدعاء AI).${noteSuffix}\n\nاضغط **ابدأ الاختبار الآن** لفتحه فوراً.`,
          createdAt: new Date().toISOString(),
          quiz: quantQuiz,
        },
      ]);
      return;
    }

    // ---------- CASE 2: لفظي فقط أو مختلط ----------
    // Try local verbal bank first (0 API calls)
    const localVerbalQuiz = buildLocalPlatformQuiz({
      section: 'لفظي',
      count: expectedVerbal,
      difficulty: quizDifficulty,
      topic: cleanTopic,
      sections,
      resources,
      contentItems,
    });

    // Try cached verbal AI quiz second (0 API calls)
    const verbalCacheKey = buildQuizCacheKey({
      section: 'لفظي',
      count: expectedVerbal,
      difficulty: quizDifficulty,
      topic: cleanTopic,
    });
    const cachedVerbal = getCachedGeneratedQuiz(verbalCacheKey);
    const cachedVerbalValid =
      cachedVerbal &&
      cachedVerbal.questions.length === expectedVerbal &&
      cachedVerbal.questions.every((q) => q.section !== 'كمي');

    const readyVerbalQs = localVerbalQuiz?.questions
      ? localVerbalQuiz.questions.slice(0, expectedVerbal)
      : cachedVerbalValid && cachedVerbal
      ? cachedVerbal.questions.slice(0, expectedVerbal)
      : null;

    if (readyVerbalQs && readyVerbalQs.length === expectedVerbal) {
      if (quizSection === 'مختلط') {
        const quantDraw = drawRandomQuantQuestionsFromPlatform({
          count: expectedQuant,
          topic: cleanTopic,
          sections,
          resources,
          contentItems,
        });
        const merged = mergeMixedQuizQuestions(readyVerbalQs, quantDraw.questions);
        const mixedQuiz = {
          title: `اختبار مختلط (${merged.verbal} لفظي + ${merged.quant} كمي)`,
          description: `${
            localVerbalQuiz ? 'لفظي من بنك المنصة' : 'لفظي محفوظ من رعد AI'
          } (${merged.verbal}) + كمي من صور واختبارات المنصة (${merged.quant}) • مستوى ${quizDifficulty}`,
          section: 'مختلط' as const,
          difficulty: quizDifficulty,
          topic: cleanTopic || undefined,
          source: (localVerbalQuiz ? 'local' : 'hybrid') as 'local' | 'hybrid',
          questions: merged.questions,
          breakdown: { verbal: merged.verbal, quant: merged.quant },
          durationMinutes: Math.max(5, Math.ceil(merged.questions.length * 1.5)),
          notice: quantDraw.shortageMessage,
        };
        const noteSuffix = quantDraw.shortageMessage ? `\n\n⚠️ ${quantDraw.shortageMessage}` : '';
        appendMessagesToThread(targetId, [
          {
            id: `a_quiz_${Date.now()}`,
            role: 'assistant',
            text: `جهّزت لك اختباراً مختلطاً (${mixedQuiz.questions.length} أسئلة: ${merged.verbal} لفظي + ${merged.quant} كمي من صور واختبارات المنصة).${noteSuffix}\n\nاضغط **ابدأ الاختبار الآن**.`,
            createdAt: new Date().toISOString(),
            quiz: mixedQuiz,
          },
        ]);
        return;
      }

      // لفظي فقط من البنك أو الكاش
      const verbalQuiz = {
        title: `اختبار لفظي${cleanTopic ? ` — ${cleanTopic}` : ''} (${readyVerbalQs.length} أسئلة)`,
        description: `${
          localVerbalQuiz ? 'من بنك منصة أقسام رعد المحلي' : 'اختبار لفظي محفوظ محلياً من رعد AI'
        } • مستوى ${quizDifficulty}`,
        section: 'لفظي' as const,
        difficulty: quizDifficulty,
        topic: cleanTopic || undefined,
        source: (localVerbalQuiz ? 'local' : 'ai') as 'local' | 'ai',
        questions: readyVerbalQs,
        breakdown: { verbal: readyVerbalQs.length, quant: 0 },
        durationMinutes: Math.max(5, Math.ceil(readyVerbalQs.length * 1.5)),
      };
      appendMessagesToThread(targetId, [
        {
          id: `a_quiz_${Date.now()}`,
          role: 'assistant',
          text: `${
            localVerbalQuiz
              ? `جهّزت لك اختباراً لفظياً من بنك المنصة (${verbalQuiz.questions.length} أسئلة).`
              : `استرجعت لك اختباراً لفظياً محفوظاً محلياً (${verbalQuiz.questions.length} أسئلة) لتوفير الحصة.`
          } اضغط **ابدأ الاختبار الآن**.`,
          createdAt: new Date().toISOString(),
          quiz: verbalQuiz,
        },
      ]);
      return;
    }

    if (cooldownSecondsRef.current > 0) {
      showTempNotice(`يرجى الانتظار ${cooldownSecondsRef.current} ث قبل إنشاء اختبار جديد.`);
      return;
    }

    // Ask Gemini strictly for VERBAL questions only (even when quizSection === 'مختلط')
    await executeQuizApi(
      targetId,
      {
        action: 'generate_quiz',
        section: 'لفظي',
        count: expectedVerbal,
        difficulty: quizDifficulty,
        topic: cleanTopic,
      },
      {
        section: quizSection,
        difficulty: quizDifficulty,
        topic: cleanTopic,
        verbalCount: expectedVerbal,
        quantCount: expectedQuant,
      }
    );
  };

  // ---------------- Generate Study Plan ----------------
  const handleCreateStudyPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || isSending || cooldownSecondsRef.current > 0) return;
    if (!planExamDate || !planDailyHours.trim()) {
      showTempNotice('يرجى تحديد موعد الاختبار والمعدل اليومي.');
      return;
    }

    const targetId = activeThread.id;
    appendMessagesToThread(
      targetId,
      [
        {
          id: `u_plan_${Date.now()}`,
          role: 'user',
          text: `أنشئ جدول مذاكرة — الاختبار: ${planExamDate} • المعدل: ${planDailyHours} • المرحلة: ${planStage}${
            planNotes.trim() ? ` • ملاحظة: ${planNotes.trim()}` : ''
          }`,
          createdAt: new Date().toISOString(),
        },
      ],
      `جدول مذاكرة ${planStage}`
    );
    setActivePanel('none');
    const cleanNotes = planNotes.trim();
    setPlanNotes('');

    const contextSnapshot = buildRaadAiContextSnapshot({
      currentUser,
      sections,
      resources,
      contentItems,
      attempts: studentAttempts,
    });

    await executeStudyPlanApi(
      targetId,
      {
        action: 'study_plan',
        examDate: planExamDate,
        dailyHours: planDailyHours.trim(),
        stage: planStage,
        focusNotes: cleanNotes,
        contextSnapshot,
      },
      { stage: planStage, examDate: planExamDate, dailyHours: planDailyHours.trim() }
    );
  };

  // ---------------- Royal Navy & Electric Blue Design Tokens ----------------
  const shellBg = isDarkMode
    ? 'bg-[#070B14] border-[#1E3A5F] text-[#F1F5F9]'
    : 'bg-[#F4F7FC] border-slate-300 text-slate-950';
  const topBarBg = isDarkMode
    ? 'bg-[#0B1220] border-[#1E3A5F] text-[#F1F5F9]'
    : 'bg-white border-slate-200 text-slate-950';
  const cardBg = isDarkMode
    ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#F1F5F9]'
    : 'bg-white border-slate-200 text-slate-950';
  const innerBg = isDarkMode
    ? 'bg-[#0B1220] border-[#1E3A5F] text-[#E2E8F0]'
    : 'bg-slate-50 border-slate-200 text-slate-900';
  const headingColor = isDarkMode ? 'text-[#F1F5F9]' : 'text-slate-950';
  const mutedText = isDarkMode ? 'text-[#94A3B8]' : 'text-slate-600';
  const accentText = isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]';
  const primaryBtn = isDarkMode
    ? 'bg-[#1D4ED8] hover:bg-[#2563EB] text-white'
    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white';

  const quickActions = [
    {
      id: 'quiz' as const,
      label: 'إنشاء اختبار مخصص',
      subtitle: 'كمي أو لفظي',
      icon: ClipboardList,
      onClick: () => setActivePanel((p) => (p === 'quiz' ? 'none' : 'quiz')),
      active: activePanel === 'quiz',
    },
    {
      id: 'explain' as const,
      label: 'شرح مسألة (صورة أو نص)',
      subtitle: 'رفع أو لصق Ctrl+V',
      icon: BookOpenCheck,
      onClick: () => {
        setActivePanel('none');
        setExplainMode(true);
        textareaRef.current?.focus();
      },
      active: explainMode && activePanel === 'none',
    },
    {
      id: 'study_plan' as const,
      label: 'إنشاء جدول مذاكرة',
      subtitle: 'مخصص ومحفوظ محلياً',
      icon: CalendarDays,
      onClick: () => setActivePanel((p) => (p === 'study_plan' ? 'none' : 'study_plan')),
      active: activePanel === 'study_plan',
    },
  ];

  return (
    <div className={`${compactMode ? 'w-full flex flex-col gap-2.5 pb-1' : 'max-w-5xl mx-auto flex flex-col gap-3.5 pb-6'}`} dir="rtl">
      {/* Calm Luxury Navy Header Bar (streamlined in compactMode) */}
      <div className={`rounded-3xl border ${compactMode ? 'px-3 py-2.5' : 'px-5 py-4 sm:px-6'} ${topBarBg}`}>
        <div className={`flex ${compactMode ? 'items-center justify-between gap-2' : 'flex-col sm:flex-row sm:items-center justify-between gap-4'}`}>
          {!compactMode && (
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isDarkMode
                    ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className={`text-lg sm:text-xl font-black tracking-tight ${headingColor}`}>
                    رعد AI
                  </h3>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                      isDarkMode
                        ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/35 text-[#BAE6FD]'
                        : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                    }`}
                  >
                    المساعد الذكي
                  </span>
                </div>
                <p className={`text-xs mt-0.5 truncate ${mutedText}`}>
                  مرتبط بإحصائيات المنصة ودرجاتك، ومحفوظ محلياً على جهازك
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'saved_plans' ? 'none' : 'saved_plans'))}
              className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activePanel === 'saved_plans'
                  ? primaryBtn + ' border-transparent'
                  : innerBg + ' hover:border-[#38BDF8]/55'
              }`}
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>جداولي ({savedPlans.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowThreadList((v) => !v)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${innerBg} hover:border-[#38BDF8]/55`}
            >
              <History className="w-3.5 h-3.5" />
              <span>السجل ({threads.length})</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${showThreadList ? 'rotate-180' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className={`h-9 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors cursor-pointer ${primaryBtn}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>محادثة جديدة</span>
            </button>
          </div>
        </div>

        {/* Thread Switcher Drawer */}
        {showThreadList && (
          <div className={`mt-4 pt-3.5 border-t space-y-2.5 ${isDarkMode ? 'border-[#1E3A5F]' : 'border-slate-200'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${mutedText}`}>المحادثات المحفوظة على هذا الجهاز</span>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="text-[11px] font-bold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح السجل</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-rose-400 font-bold">تأكيد مسح الكل؟</span>
                  <button
                    type="button"
                    onClick={handleClearAllChats}
                    className="px-2.5 py-0.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                  >
                    نعم
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className={`px-2.5 py-0.5 rounded-lg border font-bold cursor-pointer ${innerBg}`}
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
              {threads.map((t) => {
                const isActive = t.id === activeThread.id;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition-colors ${
                      isActive
                        ? isDarkMode
                          ? 'bg-[#1D4ED8]/25 border-[#38BDF8]/50 text-[#E0F2FE]'
                          : 'bg-blue-50 border-blue-400 text-[#1E3A8A]'
                        : innerBg
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveThreadId(t.id);
                        setShowThreadList(false);
                      }}
                      className="font-bold truncate max-w-[170px] cursor-pointer"
                    >
                      {t.title}
                    </button>
                    {threads.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteThread(t.id)}
                        className="opacity-60 hover:opacity-100 hover:text-rose-400 cursor-pointer"
                        title="حذف المحادثة"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3 Shortcut Cards */}
      <div className={`grid ${compactMode ? 'grid-cols-3 gap-1.5' : 'grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3'}`}>
        {quickActions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className={`${compactMode ? 'min-h-[44px] px-2 py-2 flex-col justify-center text-center gap-1' : 'min-h-[58px] px-4 py-3 text-right gap-3'} rounded-2xl border flex items-center transition-colors cursor-pointer ${
                act.active ? primaryBtn + ' border-transparent' : `${cardBg} hover:border-[#38BDF8]/60`
              }`}
            >
              <div
                className={`${compactMode ? 'w-7 h-7' : 'w-9 h-9'} rounded-xl flex items-center justify-center shrink-0 border ${
                  act.active
                    ? 'bg-white/15 border-white/20 text-white'
                    : isDarkMode
                    ? 'bg-[#0B1220] border-[#1E3A5F] text-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <Icon className={compactMode ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </div>
              <div className="min-w-0">
                <div className={`${compactMode ? 'text-[10px]' : 'text-xs sm:text-[13px]'} font-black truncate`}>
                  {compactMode
                    ? act.id === 'quiz'
                      ? 'اختبار مخصص'
                      : act.id === 'explain'
                      ? 'شرح مسألة'
                      : 'جدول مذاكرة'
                    : act.label}
                </div>
                {!compactMode && (
                  <div className={`text-[11px] truncate ${act.active ? 'text-blue-100 font-bold' : mutedText}`}>
                    {act.subtitle}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Inline Notice Banner */}
      {inlineNotice && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs font-bold flex items-center gap-2 ${
            isDarkMode
              ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#BAE6FD]'
              : 'bg-blue-50 border-blue-300 text-[#1E3A8A]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{inlineNotice}</span>
        </div>
      )}

      {/* ---------------- Compact Tool Panels ---------------- */}
      {activePanel === 'quiz' && (
        <form onSubmit={handleCreateQuiz} className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className={`w-5 h-5 ${accentText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>إنشاء اختبار مخصص</h4>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Type: كمي فقط / لفظي فقط / مختلط */}
              <div className="space-y-1.5">
                <label className={`text-xs font-bold ${mutedText}`}>نوع الاختبار</label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'كمي', label: 'كمي فقط' },
                    { id: 'لفظي', label: 'لفظي فقط' },
                    { id: 'مختلط', label: 'مختلط' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setQuizSection(opt.id)}
                      className={`py-2 px-2 rounded-xl border text-xs font-black transition-colors whitespace-nowrap cursor-pointer ${
                        quizSection === opt.id ? primaryBtn + ' border-transparent' : innerBg
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className={`text-[11px] font-semibold tabular-nums ${accentText}`}>
                  {quizSection === 'كمي'
                    ? 'تُسحب عشوائياً من صور واختبارات الكمي بالمنصة (بدون AI)'
                    : quizSection === 'مختلط'
                    ? `توزيع: ${Math.ceil(quizCount / 2)} لفظي (AI) + ${Math.floor(quizCount / 2)} كمي (صور المنصة)`
                    : 'أسئلة لفظي من بنك المنصة ورعد AI'}
                </p>
              </div>

              {/* Difficulty */}
              <div className="space-y-1.5">
                <label className={`text-xs font-bold ${mutedText}`}>المستوى</label>
                <select
                  value={quizDifficulty}
                  onChange={(e) => setQuizDifficulty(e.target.value)}
                  className={`w-full py-2 px-3 rounded-xl border text-xs font-bold outline-none focus:border-[#38BDF8] ${innerBg}`}
                >
                  <option value="سهل">سهل (تأسيسي)</option>
                  <option value="متوسط">متوسط</option>
                  <option value="متقدم">متقدم</option>
                  <option value="مختلط">مختلط</option>
                </select>
              </div>
            </div>

            {/* Flexible Question Count: Quick Presets + Custom Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className={`text-xs font-bold ${mutedText}`}>عدد الأسئلة</label>
                <span className={`text-[11px] font-bold tabular-nums ${accentText}`}>
                  المختار: {quizCount} سؤال
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 5, 8, 10, 15, 20, 25].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setQuizCount(num);
                      setCustomQuizCount('');
                    }}
                    className={`min-w-[44px] py-2 px-2.5 rounded-xl border text-xs font-black tabular-nums transition-colors cursor-pointer ${
                      quizCount === num && customQuizCount === ''
                        ? primaryBtn + ' border-transparent'
                        : innerBg
                    }`}
                  >
                    {num}
                  </button>
                ))}
                <input
                  type="number"
                  min={3}
                  max={25}
                  value={customQuizCount}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomQuizCount(val);
                    const parsed = parseInt(val, 10);
                    if (Number.isFinite(parsed)) {
                      setQuizCount(Math.min(25, Math.max(3, parsed)));
                    }
                  }}
                  placeholder="مخصص (3-25)"
                  aria-label="عدد أسئلة مخصص"
                  className={`w-28 py-2 px-2.5 rounded-xl border text-xs font-bold tabular-nums outline-none focus:border-[#38BDF8] ${innerBg}`}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={quizTopic}
              onChange={(e) => setQuizTopic(e.target.value)}
              placeholder="موضوع محدد (اختياري): النسبة المئوية، الهندسة، التناظر اللفظي..."
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:border-[#38BDF8] ${innerBg}`}
            />
            <button
              type="submit"
              disabled={isSending || cooldownSeconds > 0}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-colors tabular-nums ${primaryBtn}`}
            >
              <Play className="w-4 h-4" />
              <span>{cooldownSeconds > 0 ? `انتظر ${cooldownSeconds} ث` : 'إنشاء الاختبار'}</span>
            </button>
          </div>
          <p className={`text-[11px] ${mutedText}`}>
            يبحث أولاً في بنك أسئلة المنصة المحلي، وعند عدم كفاية التطابقات يولّد أسئلة جديدة تحاكي القدرات. عند الضغط على الاختبار تفتح نافذة اختيار النظام الموحّدة.
          </p>
        </form>
      )}

      {activePanel === 'study_plan' && (
        <form onSubmit={handleCreateStudyPlan} className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className={`w-5 h-5 ${accentText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>إنشاء جدول مذاكرة مخصص</h4>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>موعد الاختبار</label>
              <input
                type="date"
                value={planExamDate}
                onChange={(e) => setPlanExamDate(e.target.value)}
                required
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none focus:border-[#38BDF8] ${innerBg}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>المعدل اليومي</label>
              <input
                type="text"
                value={planDailyHours}
                onChange={(e) => setPlanDailyHours(e.target.value)}
                placeholder="مثال: ساعتان يومياً أو 3 دروس"
                required
                className={`w-full px-3 py-2 rounded-xl border text-xs outline-none focus:border-[#38BDF8] ${innerBg}`}
              />
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>مرحلتك الحالية</label>
              <div className="grid grid-cols-2 gap-2">
                {(['تأسيس', 'حل وتدريب فقط'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPlanStage(st)}
                    className={`py-2 px-1.5 rounded-xl border text-[11px] font-black transition-colors cursor-pointer ${
                      planStage === st ? primaryBtn + ' border-transparent' : innerBg
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={planNotes}
              onChange={(e) => setPlanNotes(e.target.value)}
              placeholder="ملاحظات إضافية (اختياري): نقاط ضعف مثل الهندسة أو استيعاب المقروء..."
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:border-[#38BDF8] ${innerBg}`}
            />
            <button
              type="submit"
              disabled={isSending || cooldownSeconds > 0}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed transition-colors tabular-nums ${primaryBtn}`}
            >
              <CalendarDays className="w-4 h-4" />
              <span>{cooldownSeconds > 0 ? `انتظر ${cooldownSeconds} ث` : 'إنشاء الجدول'}</span>
            </button>
          </div>
        </form>
      )}

      {activePanel === 'saved_plans' && (
        <div className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookmarkCheck className={`w-5 h-5 ${accentText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>جداول المذاكرة المحفوظة محلياً</h4>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {savedPlans.length === 0 ? (
            <p className={`text-xs py-4 text-center ${mutedText}`}>
              لا توجد جداول محفوظة بعد. اضغط «إنشاء جدول مذاكرة» ثم «حفظ الجدول محلياً».
            </p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto pr-0.5">
              {savedPlans.map((plan) => (
                <div key={plan.id} className={`rounded-2xl border p-3.5 space-y-2.5 ${innerBg}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h5 className={`text-xs sm:text-sm font-black ${headingColor}`}>{plan.title}</h5>
                      <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                        الاختبار: {plan.examDate} · {plan.dailyHours} · {plan.stage}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedPlans(deleteSavedStudyPlan(plan.id, scopeUserId));
                        showTempNotice('تم حذف الجدول المحفوظ.');
                      }}
                      className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer shrink-0"
                      title="حذف الجدول"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {plan.days.map((d, i) => (
                      <div key={i} className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${cardBg}`}>
                        <div className={`font-black ${accentText}`}>
                          {d.label} — {d.focus}
                        </div>
                        <ul className="space-y-0.5 list-disc list-inside leading-relaxed">
                          {d.tasks.map((task, ti) => (
                            <li key={ti}>{task}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- Main Royal Navy Chat Workspace ---------------- */}
      <div className={`rounded-3xl border flex flex-col ${compactMode ? 'min-h-[300px]' : 'min-h-[420px] sm:min-h-[480px]'} overflow-hidden ${shellBg}`}>
        <div className={`flex-1 ${compactMode ? 'p-3 space-y-3 max-h-[42vh]' : 'p-4 sm:p-6 space-y-4 max-h-[60vh]'} overflow-y-auto`}>
          {activeThread.messages.length === 0 ? (
            <div className={`h-full flex flex-col items-center justify-center text-center ${compactMode ? 'py-5 px-2 space-y-3' : 'py-10 px-4 space-y-5'}`}>
              <div
                className={`${compactMode ? 'w-12 h-12 rounded-2xl' : 'w-16 h-16 rounded-3xl'} border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <Sparkles className={compactMode ? 'w-6 h-6' : 'w-8 h-8'} />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h4 className={`${compactMode ? 'text-base' : 'text-lg sm:text-2xl'} font-black ${headingColor}`}>أهلاً بك في رعد AI</h4>
                <p className={`text-xs leading-6 ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                  اسألني عن أي مسألة قدرات (نصاً أو صورة)، أو عن إحصائياتك والأقسام التي تحتاج التركيز عليها.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 max-w-2xl">
                {[
                  'ما هي إحصائياتي وما الأقسام التي أركز عليها؟',
                  'كم عدد أقسام المنصة حالياً؟',
                  'اشرح لي قاعدة النسبة المئوية بأمثلة بسيطة',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setInputText(prompt);
                      textareaRef.current?.focus();
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${cardBg} hover:border-[#38BDF8]/60`}
                  >
                    <Lightbulb className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeThread.messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isStreamingThis = streamingMsgId === msg.id;
              const isRetryTarget = Boolean(msg.isError && pendingRetry?.errorMsgId === msg.id);

              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'justify-start' : 'justify-end'}`}
                >
                  {isUser && (
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-1 ${
                        isDarkMode
                          ? 'bg-[#1D4ED8]/25 border-[#38BDF8]/35 text-[#BAE6FD]'
                          : 'bg-blue-100 border-blue-300 text-[#1D4ED8]'
                      }`}
                    >
                      <User className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl border px-4 py-3.5 space-y-2.5 ${
                      msg.isError
                        ? isDarkMode
                          ? 'bg-rose-950/40 border-rose-500/45 text-rose-100'
                          : 'bg-rose-50 border-rose-300 text-rose-900'
                        : isUser
                        ? isDarkMode
                          ? 'bg-[#1D4ED8] border-[#2563EB] text-white rounded-tr-md'
                          : 'bg-[#1D4ED8] border-[#1E40AF] text-white rounded-tr-md'
                        : isDarkMode
                        ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#F1F5F9] rounded-tl-md border-r-2 border-r-[#38BDF8]'
                        : 'bg-white border-slate-200 text-slate-950 rounded-tl-md border-r-2 border-r-[#1D4ED8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-black">
                        {msg.isError ? (
                          <span className="text-rose-400 flex items-center gap-1">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>تنبيه</span>
                          </span>
                        ) : isUser ? (
                          <span className="text-blue-100">أنت</span>
                        ) : (
                          <>
                            <Sparkles className={`w-3.5 h-3.5 ${accentText}`} />
                            <span className={accentText}>رعد AI</span>
                          </>
                        )}
                      </div>
                      {!isUser && !msg.isError && msg.text && !isStreamingThis && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.text, msg.id)}
                          className={`text-[11px] font-bold flex items-center gap-1 transition-colors ${mutedText} hover:text-[#38BDF8] cursor-pointer`}
                          title="نسخ الرد"
                        >
                          {copiedKey === msg.id ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedKey === msg.id ? 'نُسخ' : 'نسخ'}</span>
                        </button>
                      )}
                    </div>

                    {msg.hasImage && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold bg-white/15 border-white/25 text-white">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{msg.imageLabel || 'صورة مسألة مرفقة'}</span>
                      </div>
                    )}

                    {isStreamingThis && !msg.text ? (
                      <div className={`flex items-center gap-2 text-xs font-bold ${isDarkMode ? 'text-[#CBD5E1]' : 'text-slate-600'}`}>
                        <Loader2 className={`w-4 h-4 animate-spin ${accentText}`} />
                        <span>جاري توليد الإجابة...</span>
                      </div>
                    ) : isUser ? (
                      <p className="text-[13px] sm:text-sm leading-7 whitespace-pre-wrap break-words text-white">
                        {msg.text}
                      </p>
                    ) : (
                      <SafeRaadAiText text={msg.text} isDarkMode={isDarkMode} />
                    )}

                    {isRetryTarget && (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isSending || (pendingRetry?.isRateLimit && cooldownSeconds > 0)}
                          onClick={() => void handleRetryPending()}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors tabular-nums disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${primaryBtn}`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {pendingRetry?.isRateLimit && cooldownSeconds > 0
                              ? `إعادة المحاولة بعد ${cooldownSeconds} ث`
                              : 'إعادة المحاولة الآن'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (pendingRetry) {
                              removeMessageFromThread(pendingRetry.targetThreadId, pendingRetry.errorMsgId);
                            }
                            setPendingRetry(null);
                          }}
                          className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${innerBg} hover:border-rose-400/60`}
                        >
                          إلغاء
                        </button>
                      </div>
                    )}

                    {/* Generated Quiz Card */}
                    {msg.quiz && (
                      <div className={`rounded-2xl border p-3.5 space-y-3 mt-1 ${innerBg}`}>
                        <div>
                          <div className={`text-[11px] font-black ${accentText}`}>
                            {msg.quiz.source === 'local'
                              ? 'من بنك وصور منصة أقسام رعد'
                              : msg.quiz.source === 'hybrid'
                              ? 'لفظي عبر رعد AI + كمي من صور واختبارات المنصة'
                              : 'اختبار لفظي مولّد عبر رعد AI'}
                          </div>
                          <h5 className={`text-sm font-black mt-0.5 ${headingColor}`}>{msg.quiz.title}</h5>
                          <p className={`text-[11px] mt-0.5 tabular-nums ${mutedText}`}>
                            {msg.quiz.questions.length} أسئلة
                            {msg.quiz.section === 'مختلط'
                              ? ` (${
                                  msg.quiz.breakdown
                                    ? `${msg.quiz.breakdown.verbal} لفظي · ${msg.quiz.breakdown.quant} كمي`
                                    : `${msg.quiz.questions.filter((q) => q.section === 'لفظي').length} لفظي · ${msg.quiz.questions.filter((q) => q.section === 'كمي').length} كمي`
                                })`
                              : ''}{' '}
                            · {msg.quiz.durationMinutes} دقيقة · مستوى {msg.quiz.difficulty}
                          </p>
                          {msg.quiz.notice && (
                            <p className="text-[11px] font-semibold text-amber-400 mt-1.5 leading-relaxed">
                              {msg.quiz.notice}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectExam) {
                              onSelectExam(quizPayloadToContentItem(msg.quiz!));
                            } else {
                              showTempNotice('تعذّر فتح مشغّل الاختبار من هذه الواجهة.');
                            }
                          }}
                          className={`w-full min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-colors ${primaryBtn}`}
                        >
                          <Play className="w-4 h-4" />
                          <span>ابدأ الاختبار الآن</span>
                        </button>
                      </div>
                    )}

                    {/* Study Plan Card */}
                    {msg.studyPlan && (
                      <div className={`rounded-2xl border p-3.5 space-y-3 mt-1 ${innerBg}`}>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h5 className={`text-sm font-black ${headingColor}`}>{msg.studyPlan.title}</h5>
                            <p className={`text-[11px] mt-0.5 ${mutedText}`}>{msg.studyPlan.summary}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = saveStudyPlanLocally(msg.studyPlan!, scopeUserId);
                              setSavedPlans(next);
                              showTempNotice('تم حفظ الجدول محلياً في «جداولي».');
                            }}
                            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${primaryBtn}`}
                          >
                            <BookmarkCheck className="w-4 h-4" />
                            <span>حفظ الجدول محلياً</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.studyPlan.days.map((d, i) => (
                            <div key={i} className={`rounded-xl border p-2.5 text-[11px] space-y-1.5 ${cardBg}`}>
                              <div className={`font-black ${accentText}`}>
                                {d.label} · {d.focus}
                              </div>
                              <ul className="space-y-0.5 list-disc list-inside leading-relaxed">
                                {d.tasks.map((task, ti) => (
                                  <li key={ti}>{task}</li>
                                ))}
                              </ul>
                              {d.tip && <div className={`text-[10px] pt-0.5 ${mutedText}`}>نصيحة: {d.tip}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {!isUser && (
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-1 ${
                        isDarkMode
                          ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#38BDF8]'
                          : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && !streamingMsgId && (
            <div className="flex items-start justify-end gap-2.5">
              <div className={`rounded-2xl border px-4 py-3 flex items-center gap-2 text-xs font-bold ${cardBg}`}>
                <Loader2 className={`w-4 h-4 animate-spin ${accentText}`} />
                <span className={headingColor}>رعد AI يجهز الإجابة...</span>
              </div>
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                  isDarkMode
                    ? 'bg-[#0F1B33] border-[#38BDF8]/40 text-[#38BDF8]'
                    : 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Composer */}
        <div
          className={`p-3.5 sm:p-4 border-t space-y-2.5 ${
            isDarkMode ? 'bg-[#0B1220] border-[#1E3A5F]' : 'bg-white border-slate-200'
          }`}
        >
          {cooldownSeconds > 0 && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center gap-2 tabular-nums ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#38BDF8]/35 text-[#BAE6FD]'
                  : 'bg-blue-50 border-blue-200 text-[#1E3A8A]'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>تم بلوغ الحد المؤقت — متاح للإرسال بعد {cooldownSeconds} ث</span>
            </div>
          )}

          {attachmentError && (
            <div className="text-[11px] font-bold text-rose-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{attachmentError}</span>
            </div>
          )}

          {attachedImage && (
            <div className={`inline-flex items-center gap-3 p-2 rounded-2xl border ${innerBg}`}>
              <img
                src={attachedImage.dataUrl}
                alt="معاينة المسألة المرفقة"
                className="w-16 h-16 object-cover rounded-xl border border-[#38BDF8]/35"
              />
              <div className="min-w-0 max-w-[180px]">
                <div className={`text-xs font-black truncate ${headingColor}`}>{attachedImage.label}</div>
                <div className={`text-[11px] ${accentText}`}>جاهزة للشرح خطوة بخطوة</div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                title="إزالة الصورة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void processImageFile(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`min-h-[48px] px-3.5 rounded-2xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${innerBg} hover:border-[#38BDF8]/60`}
              title="إرفاق صورة مسألة (أو الصق بـ Ctrl+V)"
            >
              <ImagePlus className={`w-5 h-5 ${accentText}`} />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              placeholder={
                explainMode || attachedImage
                  ? 'اكتب تفاصيل المسألة أو اضغط إرسال لشرح الصورة المرفقة...'
                  : 'اكتب سؤالك هنا أو الصق صورة مسألة (Ctrl+V)...'
              }
              className={`flex-1 min-h-[48px] max-h-32 px-4 py-3 rounded-2xl border text-xs sm:text-sm outline-none resize-none focus:border-[#38BDF8] ${innerBg}`}
            />

            <button
              type="button"
              onClick={() => void handleSendMessage()}
              disabled={isSending || cooldownSeconds > 0 || (!inputText.trim() && !attachedImage)}
              className={`min-h-[48px] px-4 sm:px-5 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums ${primaryBtn}`}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">
                {cooldownSeconds > 0 ? `${cooldownSeconds} ث` : 'إرسال'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
