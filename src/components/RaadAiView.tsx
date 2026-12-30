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
} from 'lucide-react';
import { ContentItem, ResourceItem, SectionItem, StudentUser } from '../types';
import { SafeRaadAiText } from './SafeRaadAiText';
import {
  RaadAiMessage,
  RaadAiStudyPlan,
  RaadAiThread,
  buildLocalPlatformQuiz,
  clearAllRaadThreads,
  compressImageForAi,
  createEmptyRaadThread,
  deleteSavedStudyPlan,
  loadRaadThreads,
  loadSavedStudyPlans,
  quizPayloadToContentItem,
  saveRaadThreads,
  saveStudyPlanLocally,
} from '../utils/raadAiStorage';

export interface RaadAiViewProps {
  isDarkMode: boolean;
  currentUser?: StudentUser | null;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
  onSelectExam?: (exam: ContentItem) => void;
}

type ActiveToolPanel = 'none' | 'quiz' | 'study_plan' | 'saved_plans';

export const RaadAiView: React.FC<RaadAiViewProps> = ({
  isDarkMode,
  sections,
  resources,
  contentItems,
  onSelectExam,
}) => {
  // ---------------- Local Persistence State (0 Firestore ops) ----------------
  const [threads, setThreads] = useState<RaadAiThread[]>(() => {
    const loaded = loadRaadThreads();
    return loaded.length > 0 ? loaded : [createEmptyRaadThread()];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const loaded = loadRaadThreads();
    return loaded[0]?.id || '';
  });
  const [showThreadList, setShowThreadList] = useState(false);
  const [savedPlans, setSavedPlans] = useState<RaadAiStudyPlan[]>(() => loadSavedStudyPlans());

  // ---------------- Composer & Attachment State ----------------
  const [inputText, setInputText] = useState('');
  const [explainMode, setExplainMode] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    label: string;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState(false);

  // ---------------- Quick Action Panels ----------------
  const [activePanel, setActivePanel] = useState<ActiveToolPanel>('none');

  // Quiz builder form
  const [quizSection, setQuizSection] = useState<'كمي' | 'لفظي'>('كمي');
  const [quizCount, setQuizCount] = useState<number>(5);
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

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createEmptyRaadThread();

  useEffect(() => {
    if (!activeThreadId && threads[0]?.id) {
      setActiveThreadId(threads[0].id);
    }
  }, [activeThreadId, threads]);

  useEffect(() => {
    saveRaadThreads(threads);
  }, [threads]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread.messages.length, isSending]);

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
          const fresh: RaadAiThread = {
            id: targetThreadId,
            title: suggestedTitle || 'محادثة جديدة',
            createdAt: now,
            updatedAt: now,
            messages: newMessages,
          };
          return [fresh, ...prev];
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

  const handleCopy = useCallback(
    async (text: string, key: string) => {
      try {
        await navigator.clipboard.writeText(text);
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
    const fresh = createEmptyRaadThread();
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setActivePanel('none');
    setShowThreadList(false);
    setAttachedImage(null);
    setAttachmentError('');
    setInputText('');
    setExplainMode(false);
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
    clearAllRaadThreads();
    const fresh = createEmptyRaadThread();
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    setConfirmClear(false);
    setShowThreadList(false);
    showTempNotice('تم مسح سجل المحادثات المحلي بالكامل.');
  };

  // ---------------- API Helper ----------------
  const postRaadAi = async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/raad-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      throw new Error(
        typeof data?.error === 'string' && data.error.trim()
          ? data.error
          : 'تعذّر إتمام الطلب حالياً. يرجى المحاولة مرة أخرى.'
      );
    }
    return data;
  };

  // ---------------- Send Chat / Explain ----------------
  const handleSendMessage = async () => {
    const cleanText = inputText.trim();
    if ((!cleanText && !attachedImage) || isSending) return;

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

    const historyPayload = activeThread.messages
      .filter((m) => !m.isError && m.text)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.text,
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
    setIsSending(true);

    try {
      const data = await postRaadAi({
        action: isExplain ? 'explain' : 'chat',
        message: cleanText,
        history: historyPayload,
        image: currentImage
          ? {
              data: currentImage.dataUrl,
              mimeType: currentImage.mimeType,
            }
          : undefined,
      });

      appendMessagesToThread(targetId, [
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: String(data.reply || ''),
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      appendMessagesToThread(targetId, [
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'تعذّر الاتصال بخدمة رعد AI حالياً.',
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  // ---------------- Generate Custom Quiz ----------------
  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending) return;
    const targetId = activeThread.id;
    const cleanTopic = quizTopic.trim();

    appendMessagesToThread(
      targetId,
      [
        {
          id: `u_quiz_${Date.now()}`,
          role: 'user',
          text: `أنشئ لي اختبار ${quizSection} (${quizCount} أسئلة) — مستوى ${quizDifficulty}${
            cleanTopic ? ` — موضوع: ${cleanTopic}` : ''
          }`,
          createdAt: new Date().toISOString(),
        },
      ],
      `اختبار ${quizSection}${cleanTopic ? `: ${cleanTopic}` : ''}`
    );
    setActivePanel('none');

    // Priority 1: local platform bank (0 Firestore reads, instant)
    const localQuiz = buildLocalPlatformQuiz({
      section: quizSection,
      count: quizCount,
      difficulty: quizDifficulty,
      topic: cleanTopic,
      sections,
      resources,
      contentItems,
    });

    if (localQuiz) {
      appendMessagesToThread(targetId, [
        {
          id: `a_quiz_${Date.now()}`,
          role: 'assistant',
          text: `جهّزت لك اختباراً من أسئلة منصة أقسام رعد المحلية مباشرة (${localQuiz.questions.length} أسئلة). اضغط **ابدأ الاختبار الآن** لفتحه فوراً.`,
          createdAt: new Date().toISOString(),
          quiz: localQuiz,
        },
      ]);
      return;
    }

    // Priority 2: generate via server-side Gemini API
    setIsSending(true);
    try {
      const data = await postRaadAi({
        action: 'generate_quiz',
        section: quizSection,
        count: quizCount,
        difficulty: quizDifficulty,
        topic: cleanTopic,
      });
      const q = data.quiz || {};
      const questions = Array.isArray(q.questions) ? q.questions : [];
      if (questions.length === 0) {
        throw new Error('لم يتم توليد أسئلة كافية. يرجى إعادة المحاولة.');
      }

      const aiQuiz = {
        title: String(q.title || `اختبار ${quizSection} مخصص`),
        description: String(q.description || `تم إنشاؤه عبر رعد AI • مستوى ${quizDifficulty}`),
        section: quizSection,
        difficulty: quizDifficulty,
        topic: cleanTopic || undefined,
        source: 'ai' as const,
        questions,
        durationMinutes: Math.max(5, Math.ceil(questions.length * 1.5)),
      };

      appendMessagesToThread(targetId, [
        {
          id: `a_quiz_${Date.now()}`,
          role: 'assistant',
          text: `لم أجد عدداً كافياً من الأسئلة المطابقة محلياً، لذلك أنشأت لك اختبار قدرات جديداً مخصصاً (${aiQuiz.questions.length} أسئلة) عبر رعد AI. اضغط **ابدأ الاختبار الآن**.`,
          createdAt: new Date().toISOString(),
          quiz: aiQuiz,
        },
      ]);
    } catch (err) {
      appendMessagesToThread(targetId, [
        {
          id: `e_quiz_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'تعذّر إنشاء الاختبار حالياً.',
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  // ---------------- Generate Study Plan ----------------
  const handleCreateStudyPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending) return;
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
    setIsSending(true);

    try {
      const data = await postRaadAi({
        action: 'study_plan',
        examDate: planExamDate,
        dailyHours: planDailyHours.trim(),
        stage: planStage,
        focusNotes: planNotes.trim(),
      });
      const p = data.plan;
      const plan: RaadAiStudyPlan = {
        id: `plan_${Date.now()}`,
        title: String(p.title || `جدول مذاكرة ${planStage}`),
        summary: String(p.summary || ''),
        examDate: String(p.examDate || planExamDate),
        dailyHours: String(p.dailyHours || planDailyHours),
        stage: planStage,
        days: Array.isArray(p.days) ? p.days : [],
        createdAt: new Date().toISOString(),
      };

      appendMessagesToThread(targetId, [
        {
          id: `a_plan_${Date.now()}`,
          role: 'assistant',
          text: `أعددت لك **${plan.title}**. يمكنك حفظه محلياً على جهازك والرجوع إليه في أي وقت دون إعادة استهلاك الـ API.`,
          createdAt: new Date().toISOString(),
          studyPlan: plan,
        },
      ]);
      setPlanNotes('');
    } catch (err) {
      appendMessagesToThread(targetId, [
        {
          id: `e_plan_${Date.now()}`,
          role: 'assistant',
          text: err instanceof Error ? err.message : 'تعذّر إنشاء جدول المذاكرة حالياً.',
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  // ---------------- Deep Obsidian Black & Gold Design Tokens ----------------
  const shellBg = isDarkMode
    ? 'bg-[#07080B] border-[#D4AF37]/25 text-[#E8EAF0]'
    : 'bg-[#FAF8F3] border-[#9A7418]/30 text-stone-950';
  const cardBg = isDarkMode
    ? 'bg-[#0E1117] border-[#D4AF37]/25 text-[#E8EAF0]'
    : 'bg-white border-[#9A7418]/25 text-stone-950';
  const innerBg = isDarkMode
    ? 'bg-[#141821] border-[#D4AF37]/20 text-[#E5E7EE]'
    : 'bg-stone-50 border-stone-200 text-stone-900';
  const headingColor = isDarkMode ? 'text-white' : 'text-stone-950';
  const mutedText = isDarkMode ? 'text-[#A9B0BE]' : 'text-stone-600';
  const goldText = isDarkMode ? 'text-[#E8C864]' : 'text-[#8A6510]';
  const goldBtn = isDarkMode
    ? 'bg-[#D4AF37] hover:bg-[#E8C864] text-[#07080B]'
    : 'bg-[#9A7418] hover:bg-[#826112] text-white';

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
    <div className="max-w-5xl mx-auto flex flex-col gap-4 pb-6" dir="rtl">
      {/* Luxury Top Title Bar */}
      <div
        className={`rounded-3xl border px-5 py-4 sm:px-6 sm:py-5 transition-colors duration-150 ${
          isDarkMode
            ? 'bg-gradient-to-l from-[#0D1016] via-[#11151E] to-[#0B0D12] border-[#D4AF37]/35 shadow-xl shadow-black/40'
            : 'bg-white border-[#9A7418]/35 shadow-sm'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Subtle Glowing Golden AI Emblem (lightweight box-shadow only) */}
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                isDarkMode
                  ? 'bg-[#171B24] border-[#D4AF37]/60 text-[#F2D479] shadow-[0_0_20px_rgba(212,175,55,0.28)]'
                  : 'bg-amber-50 border-[#9A7418]/50 text-[#9A7418]'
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
                      ? 'bg-[#D4AF37]/12 border-[#D4AF37]/40 text-[#E8C864]'
                      : 'bg-amber-50 border-amber-300 text-[#8A6510]'
                  }`}
                >
                  المساعد الذكي
                </span>
              </div>
              <p className={`text-xs mt-0.5 truncate ${mutedText}`}>
                محادثاتك وجداولك وشروحاتك محفوظة محلياً على جهازك فقط
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'saved_plans' ? 'none' : 'saved_plans'))}
              className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                activePanel === 'saved_plans'
                  ? goldBtn + ' border-transparent'
                  : innerBg + ' hover:border-[#D4AF37]/55'
              }`}
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>جداولي ({savedPlans.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowThreadList((v) => !v)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${innerBg} hover:border-[#D4AF37]/55`}
            >
              <History className="w-3.5 h-3.5" />
              <span>السجل ({threads.length})</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${showThreadList ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className={`h-9 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${goldBtn}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>محادثة جديدة</span>
            </button>
          </div>
        </div>

        {/* Thread Switcher Drawer */}
        {showThreadList && (
          <div className={`mt-4 pt-3.5 border-t space-y-2.5 ${isDarkMode ? 'border-[#D4AF37]/20' : 'border-stone-200'}`}>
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
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition-colors duration-150 ${
                      isActive
                        ? isDarkMode
                          ? 'bg-[#D4AF37]/15 border-[#D4AF37]/55 text-[#F7E08E]'
                          : 'bg-amber-50 border-[#9A7418]/50 text-[#6F5008]'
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

      {/* 3 Balanced Luxury Shortcut Cards Above Chat */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        {quickActions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className={`min-h-[58px] px-4 py-3 rounded-2xl border text-right flex items-center gap-3 transition-colors duration-150 cursor-pointer ${
                act.active
                  ? goldBtn + ' border-transparent'
                  : `${cardBg} hover:border-[#D4AF37]/60`
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  act.active
                    ? 'bg-black/15 border-black/15 text-current'
                    : isDarkMode
                    ? 'bg-[#171B24] border-[#D4AF37]/30 text-[#E8C864]'
                    : 'bg-amber-50 border-amber-200 text-[#9A7418]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-black truncate">{act.label}</div>
                <div
                  className={`text-[11px] truncate ${
                    act.active ? 'opacity-80 font-bold' : mutedText
                  }`}
                >
                  {act.subtitle}
                </div>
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
              ? 'bg-[#141821] border-[#D4AF37]/40 text-[#F2D479]'
              : 'bg-amber-50 border-amber-300 text-[#6F5008]'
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
              <ClipboardList className={`w-5 h-5 ${goldText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>إنشاء اختبار مخصص</h4>
            </div>
            <button type="button" onClick={() => setActivePanel('none')} className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}>
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>القسم</label>
              <div className="grid grid-cols-2 gap-2">
                {(['كمي', 'لفظي'] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setQuizSection(sec)}
                    className={`py-2 rounded-xl border text-xs font-black transition-colors duration-150 cursor-pointer ${
                      quizSection === sec ? goldBtn + ' border-transparent' : innerBg
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>عدد الأسئلة</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[5, 10, 15, 20].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setQuizCount(num)}
                    className={`py-2 rounded-xl border text-xs font-black tabular-nums transition-colors duration-150 cursor-pointer ${
                      quizCount === num ? goldBtn + ' border-transparent' : innerBg
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${mutedText}`}>المستوى</label>
              <select
                value={quizDifficulty}
                onChange={(e) => setQuizDifficulty(e.target.value)}
                className={`w-full py-2 px-3 rounded-xl border text-xs font-bold outline-none focus:border-[#D4AF37] ${innerBg}`}
              >
                <option value="سهل">سهل (تأسيسي)</option>
                <option value="متوسط">متوسط</option>
                <option value="متقدم">متقدم</option>
                <option value="مختلط">مختلط</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={quizTopic}
              onChange={(e) => setQuizTopic(e.target.value)}
              placeholder="موضوع محدد (اختياري): مثل النسبة المئوية، الهندسة، التناظر اللفظي..."
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:border-[#D4AF37] ${innerBg}`}
            />
            <button
              type="submit"
              disabled={isSending}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 transition-colors duration-150 ${goldBtn}`}
            >
              <Play className="w-4 h-4" />
              <span>إنشاء الاختبار</span>
            </button>
          </div>
          <p className={`text-[11px] ${mutedText}`}>
            يبحث أولاً في بنك أسئلة المنصة المحلي، وعند عدم كفاية التطابقات يولّد أسئلة جديدة تحاكي القدرات.
          </p>
        </form>
      )}

      {activePanel === 'study_plan' && (
        <form onSubmit={handleCreateStudyPlan} className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className={`w-5 h-5 ${goldText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>إنشاء جدول مذاكرة مخصص</h4>
            </div>
            <button type="button" onClick={() => setActivePanel('none')} className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}>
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
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none focus:border-[#D4AF37] ${innerBg}`}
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
                className={`w-full px-3 py-2 rounded-xl border text-xs outline-none focus:border-[#D4AF37] ${innerBg}`}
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
                    className={`py-2 px-1.5 rounded-xl border text-[11px] font-black transition-colors duration-150 cursor-pointer ${
                      planStage === st ? goldBtn + ' border-transparent' : innerBg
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
              className={`flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none focus:border-[#D4AF37] ${innerBg}`}
            />
            <button
              type="submit"
              disabled={isSending}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 transition-colors duration-150 ${goldBtn}`}
            >
              <CalendarDays className="w-4 h-4" />
              <span>إنشاء الجدول</span>
            </button>
          </div>
        </form>
      )}

      {activePanel === 'saved_plans' && (
        <div className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookmarkCheck className={`w-5 h-5 ${goldText}`} />
              <h4 className={`text-sm sm:text-base font-black ${headingColor}`}>جداول المذاكرة المحفوظة محلياً</h4>
            </div>
            <button type="button" onClick={() => setActivePanel('none')} className={`p-1 rounded-lg ${mutedText} hover:text-white cursor-pointer`}>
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
                        setSavedPlans(deleteSavedStudyPlan(plan.id));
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
                        <div className={`font-black ${goldText}`}>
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

      {/* ---------------- Main Deep Obsidian Chat Workspace ---------------- */}
      <div className={`rounded-3xl border flex flex-col min-h-[420px] sm:min-h-[480px] overflow-hidden ${shellBg}`}>
        <div className="flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto max-h-[60vh]">
          {activeThread.messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4 space-y-5">
              <div
                className={`w-16 h-16 rounded-3xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-[#121620] border-[#D4AF37]/50 text-[#F2D479] shadow-[0_0_24px_rgba(212,175,55,0.22)]'
                    : 'bg-amber-50 border-amber-300 text-[#9A7418]'
                }`}
              >
                <Sparkles className="w-8 h-8" />
              </div>
              <div className="space-y-2 max-w-md">
                <h4 className={`text-lg sm:text-2xl font-black ${headingColor}`}>أهلاً بك في رعد AI</h4>
                <p className={`text-xs sm:text-sm leading-7 ${mutedText}`}>
                  اطرح أي سؤال أو مسألة قدرات نصاً أو صورة (يمكنك اللصق بـ Ctrl+V)، أو استخدم الأزرار بالأعلى لإنشاء اختبار مخصص أو جدول مذاكرة.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 max-w-2xl">
                {[
                  'اشرح لي قاعدة النسبة المئوية بأمثلة بسيطة',
                  'كيف أرفع سرعتي في استيعاب المقروء؟',
                  'فرّق بين التناظر اللفظي وإكمال الجمل',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setInputText(prompt);
                      textareaRef.current?.focus();
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors duration-150 cursor-pointer ${cardBg} hover:border-[#D4AF37]/60`}
                  >
                    <Lightbulb className={`w-3.5 h-3.5 shrink-0 ${goldText}`} />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeThread.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'justify-start' : 'justify-end'}`}
                >
                  {isUser && (
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-1 ${
                        isDarkMode
                          ? 'bg-[#1A1F2B] border-white/10 text-[#E5E7EE]'
                          : 'bg-stone-200 border-stone-300 text-stone-700'
                      }`}
                    >
                      <User className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl border px-4 py-3.5 space-y-2.5 ${
                      msg.isError
                        ? isDarkMode
                          ? 'bg-rose-950/35 border-rose-500/45 text-rose-100'
                          : 'bg-rose-50 border-rose-300 text-rose-900'
                        : isUser
                        ? isDarkMode
                          ? 'bg-[#181C26] border-white/12 text-white rounded-tr-md'
                          : 'bg-[#F0EAE0] border-[#9A7418]/25 text-stone-950 rounded-tr-md'
                        : isDarkMode
                        ? 'bg-[#0F1219] border-[#D4AF37]/35 text-[#ECEEF4] rounded-tl-md border-r-2 border-r-[#D4AF37]'
                        : 'bg-white border-[#9A7418]/30 text-stone-950 rounded-tl-md border-r-2 border-r-[#9A7418]'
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
                          <span className={mutedText}>أنت</span>
                        ) : (
                          <>
                            <Sparkles className={`w-3.5 h-3.5 ${goldText}`} />
                            <span className={goldText}>رعد AI</span>
                          </>
                        )}
                      </div>
                      {!isUser && !msg.isError && msg.text && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.text, msg.id)}
                          className={`text-[11px] font-bold flex items-center gap-1 transition-colors duration-150 ${mutedText} hover:text-[#E8C864] cursor-pointer`}
                          title="نسخ الرد"
                        >
                          {copiedKey === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === msg.id ? 'نُسخ' : 'نسخ'}</span>
                        </button>
                      )}
                    </div>

                    {msg.hasImage && (
                      <div
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${innerBg}`}
                      >
                        <ImagePlus className={`w-3.5 h-3.5 ${goldText}`} />
                        <span>{msg.imageLabel || 'صورة مسألة مرفقة'}</span>
                      </div>
                    )}

                    <SafeRaadAiText text={msg.text} isDarkMode={isDarkMode} />

                    {/* Generated Quiz Card */}
                    {msg.quiz && (
                      <div className={`rounded-2xl border p-3.5 space-y-3 mt-1 ${innerBg}`}>
                        <div>
                          <div className={`text-[11px] font-black ${goldText}`}>
                            {msg.quiz.source === 'local'
                              ? 'من بنك أسئلة منصة أقسام رعد'
                              : 'اختبار مولّد عبر رعد AI'}
                          </div>
                          <h5 className={`text-sm font-black mt-0.5 ${headingColor}`}>{msg.quiz.title}</h5>
                          <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                            {msg.quiz.questions.length} أسئلة · {msg.quiz.durationMinutes} دقيقة · مستوى {msg.quiz.difficulty}
                          </p>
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
                          className={`w-full min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150 ${goldBtn}`}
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
                              const next = saveStudyPlanLocally(msg.studyPlan!);
                              setSavedPlans(next);
                              showTempNotice('تم حفظ الجدول محلياً في «جداولي».');
                            }}
                            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors duration-150 ${goldBtn}`}
                          >
                            <BookmarkCheck className="w-4 h-4" />
                            <span>حفظ الجدول محلياً</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.studyPlan.days.map((d, i) => (
                            <div key={i} className={`rounded-xl border p-2.5 text-[11px] space-y-1.5 ${cardBg}`}>
                              <div className={`font-black ${goldText}`}>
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
                          ? 'bg-[#171B24] border-[#D4AF37]/45 text-[#F2D479]'
                          : 'bg-amber-50 border-amber-300 text-[#9A7418]'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-start justify-end gap-2.5">
              <div
                className={`rounded-2xl border px-4 py-3 flex items-center gap-2 text-xs font-bold ${cardBg}`}
              >
                <Loader2 className={`w-4 h-4 animate-spin ${goldText}`} />
                <span className={headingColor}>رعد AI يجهز الإجابة...</span>
              </div>
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                  isDarkMode
                    ? 'bg-[#171B24] border-[#D4AF37]/45 text-[#F2D479]'
                    : 'bg-amber-50 border-amber-300 text-[#9A7418]'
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
            isDarkMode ? 'bg-[#0B0D12] border-[#D4AF37]/20' : 'bg-white border-stone-200'
          }`}
        >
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
                className="w-16 h-16 object-cover rounded-xl border border-[#D4AF37]/30"
              />
              <div className="min-w-0 max-w-[180px]">
                <div className={`text-xs font-black truncate ${headingColor}`}>{attachedImage.label}</div>
                <div className={`text-[11px] ${goldText}`}>جاهزة للشرح خطوة بخطوة</div>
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
              className={`min-h-[48px] px-3.5 rounded-2xl border flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer ${innerBg} hover:border-[#D4AF37]/60`}
              title="إرفاق صورة مسألة (أو الصق بـ Ctrl+V)"
            >
              <ImagePlus className={`w-5 h-5 ${goldText}`} />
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
              className={`flex-1 min-h-[48px] max-h-32 px-4 py-3 rounded-2xl border text-xs sm:text-sm outline-none resize-none focus:border-[#D4AF37] ${innerBg}`}
            />

            <button
              type="button"
              onClick={() => void handleSendMessage()}
              disabled={isSending || (!inputText.trim() && !attachedImage)}
              className={`min-h-[48px] px-4 sm:px-5 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 ${goldBtn}`}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">إرسال</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
