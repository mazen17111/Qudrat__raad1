import React, { useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  Send,
  MessageCircle,
  Target,
  Users,
  Trophy,
  Play,
  Check,
  Copy,
  Share2,
  Shuffle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Award,
  Clock,
  Layers,
  FileCheck,
  Flame,
  ChevronLeft,
  ClipboardCheck
} from 'lucide-react';
import { MyResultsQiyasModal } from './MyResultsQiyasModal';
import { RaadTelegramQuiz } from './RaadTelegramQuiz';
import { useDialect } from '../utils/dialect';
import {
  ExamQuestionImage,
  extractQuestionImageUrl,
  normalizeExamQuestionsList,
} from '../utils/examImagePack';
import { getFeaturesRoutePath, navigateBack, navigateTo, useAppRoute } from '../utils/appRouter';
import {
  StudentUser,
  SystemSettings,
  FeaturesConfig,
  SectionItem,
  ResourceItem,
  ContentItem,
  ExamQuestion,
  FriendChallengeDoc,
  FriendChallengeParticipant,
  FriendChallengeQuestionRef
} from '../types';
import {
  db,
  OperationType,
  reportFirestoreListenerError,
  isQuotaExceededError,
  isQuotaExceededActive,
  handleFirestoreError
} from '../firebase';
import { transferMistakeImmediately } from '../mistakesService';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  updateDoc,
  query,
  where
} from 'firebase/firestore';

interface FeaturesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: StudentUser;
  systemSettings: SystemSettings;
  courseTitle?: string;
  courseId?: string;
  featuresConfig?: FeaturesConfig;
  isDarkMode: boolean;
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
  allPlatformSections?: SectionItem[];
  allPlatformResources?: ResourceItem[];
  allPlatformContentItems?: ContentItem[];
  onStartDiagnosticExam: (examData: {
    title: string;
    questions: ExamQuestion[];
    durationMinutes?: number;
    isTimed: boolean;
    targetPercentage?: number;
  }) => void;
  onSelectExam?: (exam: ContentItem) => void;
  initialView?: 'main' | 'diagnostic' | 'challenge' | 'results' | 'raad_quizzes';
}

export const FeaturesModal: React.FC<FeaturesModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  systemSettings,
  courseTitle,
  courseId,
  featuresConfig,
  isDarkMode,
  sections,
  resources,
  contentItems,
  allPlatformSections,
  allPlatformResources,
  allPlatformContentItems,
  onStartDiagnosticExam,
  onSelectExam,
  initialView = 'main',
}) => {
  const { t } = useDialect();
  const route = useAppRoute();
  // Navigation inside the features modal synced with URL (/features, /features/diagnostic, /features/challenge, /features/raad-quizzes, /results)
  const activeView: 'main' | 'diagnostic' | 'challenge' | 'results' | 'raad_quizzes' =
    route.kind === 'results'
      ? 'results'
      : route.kind === 'features'
      ? route.featureView
      : initialView || 'main';
  const setActiveView = (view: 'main' | 'diagnostic' | 'challenge' | 'results' | 'raad_quizzes') => {
    navigateTo(getFeaturesRoutePath(view));
  };

  // ================= 1. DIAGNOSTIC EXAM STATE =================
  const [selectedDiagnosticResource, setSelectedDiagnosticResource] = useState<string>('all');
  const [diagnosticMode, setDiagnosticMode] = useState<'random' | 'manual'>('random');
  const [diagnosticRandomCount, setDiagnosticRandomCount] = useState<number>(3);
  const [diagnosticManualSelectedIds, setDiagnosticManualSelectedIds] = useState<string[]>([]);
  const [diagnosticIsTimed, setDiagnosticIsTimed] = useState<boolean>(true);
  const [diagnosticShuffleCounter, setDiagnosticShuffleCounter] = useState<number>(0);
  const [diagnosticShuffleNotice, setDiagnosticShuffleNotice] = useState<string>('');

  // ================= 2. FRIEND CHALLENGE STATE =================
  const [challengeTab, setChallengeTab] = useState<'create' | 'join'>('create');
  const [challengeExamCount, setChallengeExamCount] = useState<number>(3);
  const [challengeExamSelectionMode, setChallengeExamSelectionMode] = useState<'random' | 'manual'>('random');
  const [challengeManualExamIds, setChallengeManualExamIds] = useState<string[]>([]);
  const [createdChallenge, setCreatedChallenge] = useState<FriendChallengeDoc | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string>('');
  const [isJoining, setIsJoining] = useState<boolean>(false);
  const [activeChallengeRoom, setActiveChallengeRoom] = useState<FriendChallengeDoc | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [isRegeneratingCode, setIsRegeneratingCode] = useState<boolean>(false);
  const [codeRegeneratedNotice, setCodeRegeneratedNotice] = useState<string>('');
  const [isRefreshingChallenge, setIsRefreshingChallenge] = useState<boolean>(false);
  const [challengeShuffleCounter, setChallengeShuffleCounter] = useState<number>(0);
  const [challengeShuffleNotice, setChallengeShuffleNotice] = useState<string>('');
  const [challengeActionError, setChallengeActionError] = useState<string>('');
  const [diagnosticError, setDiagnosticError] = useState<string>('');

  // In-game state for active challenge
  const [challengeCurrentQIdx, setChallengeCurrentQIdx] = useState<number>(0);
  const [challengeAnswers, setChallengeAnswers] = useState<Record<number, number>>({});
  const [isSubmittingChallengeAnswer, setIsSubmittingChallengeAnswer] = useState<boolean>(false);

  // Clear transient errors whenever modal opens or view changes
  useEffect(() => {
    if (isOpen) {
      setJoinError('');
      setChallengeActionError('');
      setDiagnosticError('');
    }
  }, [isOpen, activeView]);

  // Extract all available internal exams from contentItems
  const allPlatformExams = contentItems.filter(
    (item) => item.type === 'exam' && !item.isExternal && Array.isArray(item.questions) && item.questions.length > 0
  );

  // Filtered exams according to selected diagnostic resource
  const filteredDiagnosticExams = selectedDiagnosticResource === 'all'
    ? allPlatformExams
    : allPlatformExams.filter((item) => item.resourceId === selectedDiagnosticResource);

  const LOCAL_CHALLENGES_CACHE_KEY = 'raad_local_friend_challenges_v1';

  const saveLocalChallengeRoom = (room: FriendChallengeDoc) => {
    try {
      const raw = localStorage.getItem(LOCAL_CHALLENGES_CACHE_KEY);
      const list: FriendChallengeDoc[] = raw ? JSON.parse(raw) : [];
      const filtered = Array.isArray(list) ? list.filter((r) => r && r.id !== room.id) : [];
      const next = [room, ...filtered].slice(0, 8);
      localStorage.setItem(LOCAL_CHALLENGES_CACHE_KEY, JSON.stringify(next));
    } catch {}
  };

  const findLocalChallengeByCode = (code: string): FriendChallengeDoc | null => {
    try {
      const raw = localStorage.getItem(LOCAL_CHALLENGES_CACHE_KEY);
      const list: FriendChallengeDoc[] = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) return null;
      return list.find((r) => String(r?.code || '').trim().toUpperCase() === code) || null;
    } catch {
      return null;
    }
  };

  // On-demand challenge room refresh (replaces continuous onSnapshot listener to save Firestore quota)
  const handleRefreshChallengeRoom = async () => {
    const targetRoomId = activeChallengeRoom?.id || createdChallenge?.id;
    if (!targetRoomId || isRefreshingChallenge) return;
    setChallengeActionError('');
    setIsRefreshingChallenge(true);
    try {
      const docRef = doc(db, 'challenges', targetRoomId);
      const docSnap = await Promise.race([
        getDocFromServer(docRef).catch(() => getDoc(docRef)),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 7000)),
      ]);
      if (docSnap && docSnap.exists()) {
        const data = { id: docSnap.id, ...docSnap.data() } as FriendChallengeDoc;
        const localParticipant = activeChallengeRoom?.participants?.[currentUser.id];
        if (localParticipant && data.participants) {
          const remoteParticipant = data.participants[currentUser.id];
          const localAnsweredCount = Object.keys(localParticipant.answers || {}).length;
          const remoteAnsweredCount = Object.keys(remoteParticipant?.answers || {}).length;
          if (localAnsweredCount > remoteAnsweredCount || (localParticipant.isFinished && !remoteParticipant?.isFinished)) {
            data.participants = {
              ...data.participants,
              [currentUser.id]: localParticipant,
            };
          }
        }
        saveLocalChallengeRoom(data);
        if (createdChallenge && !activeChallengeRoom) {
          setCreatedChallenge(data);
          if (data.status === 'active' || (data.guestId && data.status !== 'waiting')) {
            setActiveChallengeRoom(data);
          } else {
            setChallengeActionError('لم ينضم صديقك بالكود بعد — يمكنك الانتظار أو البدء فوراً بالضغط على "دخول ساحة التحدي الآن".');
          }
        } else if (activeChallengeRoom) {
          setActiveChallengeRoom(data);
        }
      } else {
        setChallengeActionError('تعذر العثور على بيانات الغرفة الآن، حاول مرة أخرى بعد لحظة.');
      }
    } catch (error) {
      reportFirestoreListenerError(error, OperationType.GET, `challenges/${targetRoomId}`);
      if (isQuotaExceededError(error)) {
        setChallengeActionError('يتم استخدام الوضع المحلي مؤقتاً — يمكنك إكمال التحدي وعرض نتيجتك مباشرة.');
      } else {
        setChallengeActionError('تعذر تحديث حالة الغرفة، يرجى التحقق من الاتصال والمحاولة مرة أخرى.');
      }
    } finally {
      setIsRefreshingChallenge(false);
    }
  };

  // ================= IN-GAME: Hydrated Challenge Questions Hook (Always called unconditionally at top level) =================
  const activeQuestions: ExamQuestion[] = React.useMemo(() => {
    if (!activeChallengeRoom) return [];

    // Priority 1: Hydrate from questionRefs using contentItems (preserves original full images without Firestore bloat!)
    if (activeChallengeRoom.questionRefs && activeChallengeRoom.questionRefs.length > 0) {
      const hydrated: ExamQuestion[] = [];
      activeChallengeRoom.questionRefs.forEach((ref, idx) => {
        const exam = contentItems.find((item) => item.id === ref.examId);
        if (exam && Array.isArray(exam.questions)) {
          const originalQ = exam.questions[ref.questionIndex] || exam.questions.find((q) => q.id === ref.questionId);
          if (originalQ) {
            hydrated.push({
              ...originalQ,
              imageUrl: extractQuestionImageUrl(originalQ),
              id: ref.questionId || `chal_q_${idx}`,
            });
            return;
          }
        }
        // Fallback to lightweight question if original not found
        if (activeChallengeRoom.questions?.[idx]) {
          const fallbackQ = activeChallengeRoom.questions[idx];
          hydrated.push({
            ...fallbackQ,
            imageUrl: extractQuestionImageUrl(fallbackQ),
          });
        }
      });
      if (hydrated.length > 0) return hydrated;
    }

    return normalizeExamQuestionsList(activeChallengeRoom.questions || []);
  }, [activeChallengeRoom, contentItems]);

  // ================= HELPER: True Fisher-Yates (Knuth) Shuffle =================
  function shuffleArray<T>(items: T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      // Cryptographically or pseudo-random high entropy index
      const j = Math.floor(Math.random() * (i + 1));
      const temp = arr[i];
      arr[i] = arr[j];
      arr[j] = temp;
    }
    return arr;
  }

  // ================= HELPER: Clean Readable 6-Character Challenge Code =================
  function generateCleanCode(): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let res = '';
    for (let i = 0; i < 6; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  }

  // ================= HELPER: Recursively clean undefined values for Firestore =================
  function cleanFirestoreObject<T>(obj: T): T {
    if (obj === null || obj === undefined) {
      return obj;
    }
    if (Array.isArray(obj)) {
      return obj
        .filter((item) => item !== undefined)
        .map((item) => cleanFirestoreObject(item)) as unknown as T;
    }
    if (typeof obj === 'object') {
      const clean: Record<string, any> = {};
      for (const [key, val] of Object.entries(obj)) {
        if (val !== undefined) {
          clean[key] = cleanFirestoreObject(val);
        }
      }
      return clean as T;
    }
    return obj;
  }

  // ================= HANDLER: Start Diagnostic Exam =================
  const handleLaunchDiagnosticExam = () => {
    setDiagnosticError('');
    let chosenExams: ContentItem[] = [];

    if (diagnosticMode === 'random') {
      // Real random shuffle on the pool of exams
      const pool = shuffleArray(filteredDiagnosticExams);
      const count = Math.min(diagnosticRandomCount, pool.length);
      chosenExams = pool.slice(0, Math.max(1, count));
    } else {
      chosenExams = filteredDiagnosticExams.filter((e) => diagnosticManualSelectedIds.includes(e.id));
    }

    if (chosenExams.length === 0) {
      chosenExams = shuffleArray(filteredDiagnosticExams).slice(0, 1);
    }

    // Merge questions from chosen exams and thoroughly shuffle questions
    const mergedQuestions: ExamQuestion[] = [];
    chosenExams.forEach((exam) => {
      if (Array.isArray(exam.questions)) {
        exam.questions.forEach((q, qIdx) => {
          mergedQuestions.push({
            ...q,
            id: `diag_${exam.id}_${q.id || qIdx}_${Math.random().toString(36).substring(2, 6)}`,
          });
        });
      }
    });

    if (mergedQuestions.length === 0) {
      setDiagnosticError('لا توجد أسئلة كافية في الاختبارات المحددة للبدء!');
      return;
    }

    // Always shuffle the final questions list for complete unpredictability and fresh questions order!
    const randomizedQuestions = shuffleArray(mergedQuestions);

    // Calculate approximate duration: 1.5 mins per question
    const totalMinutes = Math.max(10, Math.round(randomizedQuestions.length * 1.5));

    onStartDiagnosticExam({
      title: 'اختبار تحديد مستوى الطالب (كافية للتقفيل التام)',
      questions: randomizedQuestions,
      durationMinutes: totalMinutes,
      isTimed: diagnosticIsTimed,
      targetPercentage: 85,
    });
  };

  // ================= HANDLER: Create Challenge Room =================
  const handleCreateChallenge = async () => {
    setChallengeActionError('');
    let chosenExams: ContentItem[] = [];

    if (challengeExamSelectionMode === 'random') {
      // True random shuffle on platform exams
      const pool = shuffleArray(allPlatformExams);
      const count = Math.min(challengeExamCount, pool.length);
      chosenExams = pool.slice(0, Math.max(1, count));
    } else {
      chosenExams = allPlatformExams.filter((e) => challengeManualExamIds.includes(e.id));
    }

    if (chosenExams.length === 0) {
      chosenExams = shuffleArray(allPlatformExams).slice(0, Math.min(challengeExamCount, allPlatformExams.length));
    }

    // Helper: clean text strictly removing base64 data to never exceed Firestore 1MB document limit
    const sanitizeText = (txt: unknown, maxLen = 350): string => {
      if (typeof txt !== 'string') return '';
      let clean = txt.replace(/<img[^>]*src=["']?data:[^"'>]+["']?[^>]*>/gi, '[صورة]');
      clean = clean.replace(/!\[.*?\]\(data:[^)]+\)/gi, '[صورة]');
      clean = clean.replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/gi, '[صورة]');
      clean = clean.replace(/[A-Za-z0-9+/=]{60,}/g, '');
      return clean.substring(0, maxLen).trim();
    };

    const sanitizeUrl = (url: unknown): string | undefined => {
      if (typeof url !== 'string') return undefined;
      const trimmed = url.trim();
      if (trimmed.startsWith('data:') || trimmed.includes('base64,') || trimmed.length > 300) {
        return undefined;
      }
      if (
        trimmed.startsWith('http://') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('/uploads/') ||
        trimmed.startsWith('fbpack://')
      ) {
        return trimmed;
      }
      return undefined;
    };

    // Merge questions with reference entries
    interface ChallengeQuestionEntry {
      ref: FriendChallengeQuestionRef;
      lightweightQuestion: ExamQuestion;
    }

    const questionEntries: ChallengeQuestionEntry[] = [];
    chosenExams.forEach((exam) => {
      if (Array.isArray(exam.questions)) {
        exam.questions.forEach((q, qIdx) => {
          const safeUrl = sanitizeUrl(extractQuestionImageUrl(q));
          const lq: ExamQuestion = {
            id: `chal_${exam.id}_${q.id || qIdx}_${Math.random().toString(36).substring(2, 6)}`,
            questionText: sanitizeText(q.questionText, 350),
            options: Array.isArray(q.options) ? q.options.map((opt) => sanitizeText(opt, 120)) : [],
            correctOptionIndex: typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : 0,
            explanation: sanitizeText(q.explanation, 150),
          };
          if (safeUrl) {
            lq.imageUrl = safeUrl;
          }

          questionEntries.push({
            ref: {
              examId: exam.id,
              questionIndex: qIdx,
              questionId: q.id || `q_${exam.id}_${qIdx}`,
            },
            lightweightQuestion: lq,
          });
        });
      }
    });

    if (questionEntries.length === 0) {
      setChallengeActionError('لا توجد أسئلة كافية لإنشاء التحدي!');
      return;
    }

    // True shuffle for challenge question entries
    const randomizedEntries = shuffleArray(questionEntries);
    // Limit challenge to at most 30 questions for optimal friend battle pacing and ultra-safe Firestore size (<15KB)
    const selectedEntries = randomizedEntries.slice(0, Math.min(30, randomizedEntries.length));
    const questionRefs = selectedEntries.map((e) => e.ref);
    const lightweightQuestions = selectedEntries.map((e) => e.lightweightQuestion);

    // Generate 6-digit clean random code
    const randomCode = generateCleanCode();
    const challengeRef = doc(collection(db, 'challenges'));

    const initialDoc: FriendChallengeDoc = {
      id: challengeRef.id,
      code: randomCode,
      hostId: currentUser.id,
      hostName: currentUser.name || 'طالب رعد',
      status: 'waiting',
      examCount: challengeExamCount,
      selectedExamIds: chosenExams.map((e) => e.id),
      questionRefs: questionRefs,
      questions: lightweightQuestions,
      participants: {
        [currentUser.id]: {
          userId: currentUser.id,
          name: currentUser.name || 'طالب رعد',
          score: 0,
          correctAnswers: 0,
          wrongAnswers: 0,
          answers: {},
          isFinished: false,
        },
      },
      createdAt: new Date().toISOString(),
    };

    setChallengeCurrentQIdx(0);
    setChallengeAnswers({});
    saveLocalChallengeRoom(initialDoc);

    if (isQuotaExceededActive()) {
      setCreatedChallenge(initialDoc);
      setCodeRegeneratedNotice('');
      return;
    }

    try {
      const cleanDoc = cleanFirestoreObject(initialDoc);
      await Promise.race([
        setDoc(challengeRef, cleanDoc),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
      ]);
      setCreatedChallenge(initialDoc);
      setCodeRegeneratedNotice('');
    } catch (e) {
      if (isQuotaExceededError(e)) {
        handleFirestoreError(e, OperationType.CREATE, `challenges/${challengeRef.id}`);
      }
      // Keep the room playable immediately even if network/quota hiccups occurred
      setCreatedChallenge(initialDoc);
      setCodeRegeneratedNotice('');
    }
  };

  // ================= HANDLER: Regenerate New Challenge Code on Demand =================
  const handleRegenerateChallengeCode = async () => {
    if (!createdChallenge) return;
    setCodeRegeneratedNotice('');
    setChallengeActionError('');
    setIsRegeneratingCode(true);

    try {
      const newCode = generateCleanCode();
      const updatedRoom: FriendChallengeDoc = {
        ...createdChallenge,
        code: newCode,
      };
      saveLocalChallengeRoom(updatedRoom);

      if (!isQuotaExceededActive()) {
        const roomRef = doc(db, 'challenges', createdChallenge.id);
        await Promise.race([
          updateDoc(roomRef, cleanFirestoreObject({
            code: newCode,
            updatedAt: new Date().toISOString(),
          })),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
        ]);
      }

      setCreatedChallenge((prev) => (prev ? { ...prev, code: newCode } : null));

      try {
        await navigator.clipboard.writeText(newCode);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2500);
      } catch {}

      setCodeRegeneratedNotice(`تم توليد كود جديد بنجاح: ${newCode} وتم نسخه تلقائياً!`);
      setTimeout(() => setCodeRegeneratedNotice(''), 4000);
    } catch (e) {
      if (isQuotaExceededError(e)) {
        handleFirestoreError(e, OperationType.UPDATE, `challenges/${createdChallenge.id}`);
      } else if ((e as Error)?.message !== 'timeout') {
        console.error('Error regenerating code:', e);
      }
      setChallengeActionError('تعذر مزامنة الكود الجديد مع الخادم، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsRegeneratingCode(false);
    }
  };

  // ================= HANDLER: Join Challenge Room =================
  const handleJoinChallenge = async () => {
    const trimmed = joinCodeInput.trim().toUpperCase();
    if (!trimmed) {
      setJoinError('يرجى إدخال رمز كود التحدي المكون من 6 خانات');
      return;
    }

    setIsJoining(true);
    setJoinError('');

    try {
      let data: FriendChallengeDoc | null = null;
      let targetDocId: string | null = null;

      if (!isQuotaExceededActive()) {
        const q = query(collection(db, 'challenges'), where('code', '==', trimmed));
        const snap = await Promise.race([
          getDocsFromServer(q).catch(() => getDocs(q)),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
        ]);

        if (!snap.empty) {
          const targetDoc = snap.docs[0];
          targetDocId = targetDoc.id;
          data = { id: targetDoc.id, ...targetDoc.data() } as FriendChallengeDoc;
        }
      }

      if (!data) {
        data = findLocalChallengeByCode(trimmed);
        if (data) targetDocId = data.id;
      }

      if (!data || !targetDocId) {
        setJoinError('لم يتم العثور على تحدي بهذا الكود! تأكد من صحة الرمز.');
        setIsJoining(false);
        return;
      }

      setChallengeCurrentQIdx(0);
      const existingMyAnswers = data.participants?.[currentUser.id]?.answers || {};
      setChallengeAnswers(existingMyAnswers);

      if (data.hostId === currentUser.id) {
        setActiveChallengeRoom(data);
        setIsJoining(false);
        return;
      }

      if (data.status === 'finished') {
        setJoinError('هذا التحدي انتهى بالفعل!');
        setIsJoining(false);
        return;
      }

      const guestParticipant: FriendChallengeParticipant = {
        userId: currentUser.id,
        name: currentUser.name || 'المتحدي الثاني',
        score: data.participants?.[currentUser.id]?.score || 0,
        correctAnswers: data.participants?.[currentUser.id]?.correctAnswers || 0,
        wrongAnswers: data.participants?.[currentUser.id]?.wrongAnswers || 0,
        answers: existingMyAnswers,
        isFinished: Boolean(data.participants?.[currentUser.id]?.isFinished),
      };

      const updatedParticipants = {
        ...(data.participants || {}),
        [currentUser.id]: guestParticipant,
      };

      if (!isQuotaExceededActive()) {
        await Promise.race([
          updateDoc(doc(db, 'challenges', targetDocId), cleanFirestoreObject({
            guestId: currentUser.id,
            guestName: currentUser.name || 'المتحدي الثاني',
            status: 'active',
            [`participants.${currentUser.id}`]: guestParticipant,
            updatedAt: new Date().toISOString(),
          })),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
        ]);
      }

      const updatedRoom: FriendChallengeDoc = {
        ...data,
        guestId: currentUser.id,
        guestName: currentUser.name || 'المتحدي الثاني',
        status: 'active',
        participants: updatedParticipants,
      };
      saveLocalChallengeRoom(updatedRoom);
      setActiveChallengeRoom(updatedRoom);
    } catch (e) {
      if (isQuotaExceededError(e)) {
        handleFirestoreError(e, OperationType.UPDATE, 'challenges');
      } else if ((e as Error)?.message !== 'timeout') {
        console.error('Error joining challenge:', e);
      }
      setJoinError('تعذر الاتصال بالخادم للانضمام للتحدي، تأكد من الإنترنت وحاول مجدداً.');
    } finally {
      setIsJoining(false);
    }
  };

  // Copy code helper
  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard.writeText(code);
    } catch {}
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // ================= IN-GAME: Submit Answer in Live Challenge (1 single Firestore write on finish — ultra-frugal) =================
  const handleAnswerChallengeQuestion = async (optIdx: number) => {
    if (!activeChallengeRoom || isSubmittingChallengeAnswer) return;

    const currentQ = activeQuestions[challengeCurrentQIdx];
    if (!currentQ) return;

    setChallengeActionError('');
    setIsSubmittingChallengeAnswer(true);

    const isCorrect = optIdx === currentQ.correctOptionIndex;
    const newAnswers = { ...challengeAnswers, [challengeCurrentQIdx]: optIdx };
    setChallengeAnswers(newAnswers);

    if (!isCorrect && currentUser?.id) {
      transferMistakeImmediately({
        userId: currentUser.id,
        examTitle: `تحدي الأصدقاء (${activeChallengeRoom.code})`,
        question: currentQ,
        studentAnswerIndex: optIdx,
      }).catch(() => {});
    }

    const currentParticipant = (activeChallengeRoom.participants || {})[currentUser.id] || {
      userId: currentUser.id,
      name: currentUser.name,
      score: 0,
      correctAnswers: 0,
      wrongAnswers: 0,
      answers: {},
      isFinished: false,
    };

    const newCorrect = (currentParticipant.correctAnswers || 0) + (isCorrect ? 1 : 0);
    const newWrong = (currentParticipant.wrongAnswers || 0) + (isCorrect ? 0 : 1);
    const isLastQuestion = challengeCurrentQIdx >= activeQuestions.length - 1;

    const participantUpdate: FriendChallengeParticipant = {
      ...currentParticipant,
      score: newCorrect,
      correctAnswers: newCorrect,
      wrongAnswers: newWrong,
      answers: newAnswers,
      isFinished: isLastQuestion,
      ...(isLastQuestion ? { finishedAt: new Date().toISOString() } : {}),
    };

    let latestParticipants: FriendChallengeDoc['participants'] = {
      ...(activeChallengeRoom.participants || {}),
      [currentUser.id]: participantUpdate,
    };
    let latestStatus = activeChallengeRoom.status;
    let winnerId = activeChallengeRoom.winnerId;
    let winnerName = activeChallengeRoom.winnerName;
    let latestGuestId = activeChallengeRoom.guestId;
    let latestGuestName = activeChallengeRoom.guestName;

    try {
      if (isLastQuestion) {
        const roomRef = doc(db, 'challenges', activeChallengeRoom.id);

        if (!isQuotaExceededActive()) {
          // Fetch latest room state first so we accurately see if opponent joined or already finished
          const latestSnap = await Promise.race([
            getDocFromServer(roomRef).catch(() => getDoc(roomRef).catch(() => null)),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
          ]);
          if (latestSnap && latestSnap.exists()) {
            const remoteData = latestSnap.data() as Partial<FriendChallengeDoc>;
            latestGuestId = remoteData.guestId || latestGuestId;
            latestGuestName = remoteData.guestName || latestGuestName;
            latestParticipants = {
              ...(remoteData.participants || {}),
              ...latestParticipants,
              [currentUser.id]: participantUpdate,
            };
          }
        }

        const otherParticipantId = Object.keys(latestParticipants).find((id) => id !== currentUser.id);
        const otherP = otherParticipantId ? latestParticipants[otherParticipantId] : null;

        if (otherP && otherP.isFinished) {
          latestStatus = 'finished';
          const myScore = newCorrect;
          const otherScore = otherP.correctAnswers || 0;
          if (myScore > otherScore) {
            winnerId = currentUser.id;
            winnerName = currentUser.name || 'طالب رعد';
          } else if (otherScore > myScore) {
            winnerId = otherP.userId;
            winnerName = otherP.name || 'المتحدي الثاني';
          } else {
            winnerId = 'tie';
            winnerName = 'تعادل أبطال!';
          }
        }

        if (!isQuotaExceededActive()) {
          const updatePayload: Record<string, any> = {
            [`participants.${currentUser.id}`]: participantUpdate,
            status: latestStatus,
            updatedAt: new Date().toISOString(),
          };
          if (winnerId) {
            updatePayload.winnerId = winnerId;
            updatePayload.winnerName = winnerName;
          }
          await Promise.race([
            updateDoc(roomRef, cleanFirestoreObject(updatePayload)),
            new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
          ]).catch((err) => {
            if (isQuotaExceededError(err)) {
              handleFirestoreError(err, OperationType.UPDATE, `challenges/${activeChallengeRoom.id}`);
            }
          });
        }
      }

      const nextRoomState: FriendChallengeDoc = {
        ...activeChallengeRoom,
        ...(latestGuestId ? { guestId: latestGuestId } : {}),
        ...(latestGuestName ? { guestName: latestGuestName } : {}),
        participants: latestParticipants,
        status: latestStatus,
        ...(winnerId ? { winnerId, winnerName } : {}),
      };
      saveLocalChallengeRoom(nextRoomState);
      setActiveChallengeRoom(nextRoomState);

      if (!isLastQuestion) {
        setTimeout(() => {
          setChallengeCurrentQIdx((prev) => prev + 1);
        }, 420);
      }
    } finally {
      setIsSubmittingChallengeAnswer(false);
    }
  };

  // Force finish challenge helper (if player is waiting and wishes to wrap up)
  const handleForceFinishChallenge = async () => {
    if (!activeChallengeRoom) return;
    setChallengeActionError('');
    try {
      let currentParticipants = activeChallengeRoom.participants || {};
      const roomRef = doc(db, 'challenges', activeChallengeRoom.id);

      if (!isQuotaExceededActive()) {
        const latestSnap = await Promise.race([
          getDocFromServer(roomRef).catch(() => getDoc(roomRef).catch(() => null)),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
        ]);
        if (latestSnap && latestSnap.exists()) {
          const remoteParts = (latestSnap.data() as Partial<FriendChallengeDoc>)?.participants || {};
          currentParticipants = {
            ...remoteParts,
            ...currentParticipants,
            ...(currentParticipants[currentUser.id] ? { [currentUser.id]: currentParticipants[currentUser.id] } : {}),
          };
        }
      }

      const pList = Object.values(currentParticipants);
      let winnerId: string | 'tie' = 'tie';
      let winnerName: string = 'تعادل أبطال!';

      if (pList.length === 1) {
        winnerId = pList[0].userId;
        winnerName = pList[0].name;
      } else if (pList.length >= 2) {
        const sorted = [...pList].sort((a, b) => (b.correctAnswers || 0) - (a.correctAnswers || 0));
        if ((sorted[0].correctAnswers || 0) > (sorted[1].correctAnswers || 0)) {
          winnerId = sorted[0].userId;
          winnerName = sorted[0].name;
        }
      }

      if (!isQuotaExceededActive()) {
        await Promise.race([
          updateDoc(roomRef, cleanFirestoreObject({
            status: 'finished',
            winnerId,
            winnerName,
            ...(currentParticipants[currentUser.id]
              ? { [`participants.${currentUser.id}`]: currentParticipants[currentUser.id] }
              : {}),
            updatedAt: new Date().toISOString(),
          })),
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), 8000)),
        ]).catch(() => {});
      }

      const finishedRoom: FriendChallengeDoc = {
        ...activeChallengeRoom,
        participants: currentParticipants,
        status: 'finished',
        winnerId,
        winnerName,
      };
      saveLocalChallengeRoom(finishedRoom);
      setActiveChallengeRoom(finishedRoom);
    } catch (e) {
      if (isQuotaExceededError(e)) {
        handleFirestoreError(e, OperationType.UPDATE, `challenges/${activeChallengeRoom.id}`);
      } else {
        console.error('Error force finishing challenge:', e);
      }
      setChallengeActionError('تعذر إنهاء التحدي حالياً، يرجى المحاولة مرة أخرى.');
    }
  };

  // Telegram Group URLs from course featuresConfig or systemSettings with fallback
  const effectiveConfig = featuresConfig || systemSettings.features;
  const mainTelegramUrl = effectiveConfig?.telegramMainGroupUrl || systemSettings.features?.telegramMainGroupUrl || 'https://t.me/raad_qiyas_main';
  const discussionTelegramUrl = effectiveConfig?.telegramDiscussionGroupUrl || systemSettings.features?.telegramDiscussionGroupUrl || 'https://t.me/raad_qiyas_discussion';

  if (!isOpen) return null;

  if (activeView === 'results') {
    return (
      <MyResultsQiyasModal
        isOpen={true}
        onClose={() => navigateBack('/features')}
        currentUser={currentUser}
        isDarkMode={isDarkMode}
        sections={sections}
        resources={resources}
        contentItems={contentItems}
        onSelectExam={onSelectExam}
      />
    );
  }

  const cardSurface = isDarkMode
    ? 'bg-[#101726]/95 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900 shadow-sm';
  const subSurface = isDarkMode
    ? 'bg-slate-950/70 border-slate-800 text-slate-200'
    : 'bg-slate-50 border-slate-200 text-slate-800';
  const mutedText = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden animate-in fade-in duration-150 ${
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
              ? 'radial-gradient(circle at 82% 12%, rgba(245, 158, 11, 0.11), transparent 42%), radial-gradient(circle at 14% 85%, rgba(37, 99, 235, 0.12), transparent 46%)'
              : 'radial-gradient(circle at 82% 12%, rgba(245, 158, 11, 0.12), transparent 44%), radial-gradient(circle at 14% 85%, rgba(37, 99, 235, 0.09), transparent 48%)',
          }}
        />
        <svg className="absolute inset-0 w-full h-full opacity-60" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="features-subtle-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke={isDarkMode ? 'rgba(148,163,184,0.055)' : 'rgba(15,23,42,0.045)'}
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#features-subtle-grid)" />
        </svg>
      </div>

      {/* ================= FULL-SCREEN TOP BAR ================= */}
      <header
        className={`relative z-10 px-4 sm:px-8 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
          isDarkMode ? 'border-slate-800/90 bg-[#0b1120]/95' : 'border-slate-200 bg-white/95'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
              activeView === 'diagnostic'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                : activeView === 'challenge'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-500'
                : activeView === 'raad_quizzes'
                ? 'bg-sky-500/15 border-sky-500/35 text-[#2AABEE]'
                : 'bg-gradient-to-tr from-amber-500/20 to-yellow-500/15 border-amber-400/40 text-amber-500'
            }`}
          >
            {activeView === 'diagnostic' ? (
              <Target className="w-5 h-5 sm:w-6 sm:h-6" />
            ) : activeView === 'challenge' ? (
              <Trophy className="w-5 h-5 sm:w-6 sm:h-6" />
            ) : activeView === 'raad_quizzes' ? (
              <svg className="w-5 h-5 sm:w-6 sm:h-6 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
              </svg>
            ) : (
              <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className={`text-base sm:text-xl font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
              {activeView === 'main'
                ? `المميزات الإضافية ${courseTitle ? `— ${courseTitle}` : ''}`
                : activeView === 'diagnostic'
                ? 'اختبار تحديد مستوى الطالب'
                : activeView === 'raad_quizzes'
                ? 'كويزات رعد'
                : 'تحدي الأصدقاء المباشر'}
            </h2>
            <p className={`text-[11px] sm:text-xs truncate ${mutedText}`}>
              {activeView === 'main'
                ? 'أدوات تفاعلية ذكية، كويزات تليجرام سريعة، تحديات حية، ومتابعة النتائج في شاشة واحدة متكاملة'
                : activeView === 'diagnostic'
                ? 'قم ببناء اختبار تشخيصي مخصص عبر أي مصدر لقياس مستواك بدقة'
                : activeView === 'raad_quizzes'
                ? 'اختر أي اختبار ليظهر لك سؤال بسؤال بوضع كويز تليجرام ومؤقت 20 ثانية لكل سؤال'
                : 'أنشئ غرفة تحدي خاصة أو انضم بكود لمنافسة أصدقائك مباشرة'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeView !== 'main' && (
            <button
              type="button"
              onClick={() => {
                setCreatedChallenge(null);
                setActiveChallengeRoom(null);
                navigateBack('/features');
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
              }`}
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع للمميزات</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
              isDarkMode
                ? 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
            }`}
            title="إغلاق والعودة للمنصة"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">إغلاق</span>
          </button>
        </div>
      </header>

      {/* ================= FULL-SCREEN SCROLLABLE CONTENT ================= */}
      <main className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8">
        {/* ================= 1. MAIN VIEW: LUXURY FULL-SCREEN SHOWCASE ================= */}
        {activeView === 'main' && (
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Editorial Overview Hero */}
            <section
              className={`rounded-3xl border p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 ${
                isDarkMode
                  ? 'bg-gradient-to-l from-[#11192d] via-[#0f1626] to-[#171b2b] border-slate-800 shadow-2xl'
                  : 'bg-gradient-to-l from-white via-amber-50/40 to-sky-50/50 border-slate-200 shadow-sm'
              }`}
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-500">
                  <Sparkles className="w-4 h-4" />
                  <span>بوابة التفوق والأدوات التفاعلية</span>
                </div>
                <h3 className={`text-lg sm:text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                  اختر الأداة المناسبة لتطوير مستواك الآن
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                  اكتشف مستواك الفعلي باختبارات تشخيصية مخصصة، نافس زملاءك في تحديات مباشرة، وتابع تقارير نتائجك الفورية.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div className={`px-4 py-3 rounded-2xl border text-center ${subSurface}`}>
                  <div className="text-lg sm:text-2xl font-black tabular-nums text-emerald-500">
                    {allPlatformExams.length}
                  </div>
                  <div className={`text-[11px] font-bold ${mutedText}`}>اختبار متاح</div>
                </div>
                <div className={`px-4 py-3 rounded-2xl border text-center ${subSurface}`}>
                  <div className="text-lg sm:text-2xl font-black tabular-nums text-amber-500">
                    {resources.length}
                  </div>
                  <div className={`text-[11px] font-bold ${mutedText}`}>مصدر تعليمي</div>
                </div>
                <div className={`px-4 py-3 rounded-2xl border text-center ${subSurface}`}>
                  <div className="text-lg sm:text-2xl font-black tabular-nums text-sky-500">
                    6
                  </div>
                  <div className={`text-[11px] font-bold ${mutedText}`}>مزايا ذكية</div>
                </div>
              </div>
            </section>

            {/* Tier 1: Core Interactive Studios (4 Balanced Cards) */}
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
              {/* 1. اختبار تحديد مستوى الطالب */}
              <div
                onClick={() => setActiveView('diagnostic')}
                className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between space-y-6 cursor-pointer relative overflow-hidden group ${cardSurface}`}
              >
                <div className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-emerald-500/10 blur-xl" />
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-600/25">
                      <Target className="w-7 h-7" />
                    </div>
                    <span className={`text-[11px] font-black ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      تشخيص ذكي شامل
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className={`text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      اختبار تحديد مستوى الطالب
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      اختبر قدراتك عبر اختيار أي مصدر وتحديد عدد الاختبارات عشوائياً أو يدوياً لكشف نقاط القوة والضعف بدقة.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className="relative z-10 w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm flex items-center justify-between shadow-lg shadow-emerald-600/20 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Target className="w-4 h-4" />
                    <span>{t.startDiagnosticBtn}</span>
                  </span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {/* 2. تحدي الأصدقاء */}
              <div
                onClick={() => setActiveView('challenge')}
                className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between space-y-6 cursor-pointer relative overflow-hidden group ${cardSurface}`}
              >
                <div className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-amber-500/12 blur-xl" />
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/25">
                      <Trophy className="w-7 h-7" />
                    </div>
                    <span className={`text-[11px] font-black ${isDarkMode ? 'text-amber-400' : 'text-amber-700'}`}>
                      منافسة حية ومباشرة
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className={`text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      تحدي الأصدقاء
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      أنشئ غرفة تحدي وشارك الكود مع صديقك، نافسه على 1 حتى 10 اختبارات مباشرة واكتشف الفائز في الترتيب اللحظي!
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className="relative z-10 w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-between shadow-lg shadow-amber-500/20 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    <span>{t.enterChallengeBtn}</span>
                  </span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {/* 3. نتائجي */}
              <div
                onClick={() => setActiveView('results')}
                className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between space-y-6 cursor-pointer relative overflow-hidden group ${cardSurface}`}
              >
                <div className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-green-500/12 blur-xl" />
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between">
                    <div
                      data-preserve-colors="true"
                      className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#006837] to-green-600 flex items-center justify-center text-white shadow-lg shadow-green-700/25"
                    >
                      <ClipboardCheck className="w-7 h-7" />
                    </div>
                    <span className={`text-[11px] font-black ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>
                      استعلام النتائج
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className={`text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      نتائجي وتقارير قياس
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      استعلم عن نتائج اختباراتك المكتملة واستعرض درجتك الكلية ومستوى أدائك في كل اختبار مع إمكانية الطباعة فوراً.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  data-preserve-colors="true"
                  className="relative z-10 w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#006837] to-green-600 hover:from-[#00552d] hover:to-green-500 text-white font-black text-xs sm:text-sm flex items-center justify-between shadow-lg shadow-green-700/20 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4" />
                    <span>عرض نتائجي</span>
                  </span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {/* 4. كويزات رعد (نظام تليجرام السريع) */}
              <div
                onClick={() => setActiveView('raad_quizzes')}
                className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between space-y-6 cursor-pointer relative overflow-hidden group ${cardSurface}`}
              >
                <div className="pointer-events-none absolute -top-12 -left-12 w-36 h-36 rounded-full bg-sky-500/12 blur-xl" />
                <div className="space-y-4 relative z-10">
                  <div className="flex items-center justify-between">
                    <div
                      data-preserve-colors="true"
                      className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2AABEE] to-[#229ED9] flex items-center justify-center text-white shadow-lg shadow-sky-500/25"
                    >
                      <svg className="w-7 h-7 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                      </svg>
                    </div>
                    <span className={`text-[11px] font-black ${isDarkMode ? 'text-[#2AABEE]' : 'text-[#0284c7]'}`}>
                      وضع كويز تليجرام
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h4 className={`text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      كويزات رعد
                    </h4>
                    <p className={`text-xs sm:text-sm leading-relaxed ${mutedText}`}>
                      اختر أي اختبار على المنصة ليظهر لك سؤال بسؤال بواجهة تليجرام السريعة مع مؤقت 20 ثانية لكل سؤال.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  data-preserve-colors="true"
                  className="relative z-10 w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#2AABEE] to-[#229ED9] hover:from-[#38b6f5] hover:to-[#2AABEE] text-white font-black text-xs sm:text-sm flex items-center justify-between shadow-lg shadow-sky-500/20 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                    </svg>
                    <span>فتح كويزات رعد</span>
                  </span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Tier 2: Official Telegram Channels (2 Spacious Horizontal Cards) */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* جروب أقسام رعد الأساسي */}
              <div className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between gap-5 ${cardSurface}`}>
                <div className="flex items-start gap-4">
                  <div className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-sky-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-sky-500/20 shrink-0">
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                    </svg>
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className={`text-[11px] font-black ${isDarkMode ? 'text-sky-400' : 'text-sky-700'}`}>
                      القناة الرسمية على تليجرام
                    </div>
                    <h4 className={`text-base sm:text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {featuresConfig?.telegramMainGroupTitle || systemSettings.features?.telegramMainGroupTitle || 'جروب أقسام رعد الأساسي'}
                    </h4>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>
                      التنبيهات الفورية، الجداول الدراسية، الشروحات وأحدث التجميعات المنقحة أولاً بأول.
                    </p>
                  </div>
                </div>

                <a
                  href={mainTelegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>انضمام إلى {featuresConfig?.telegramMainGroupTitle || 'الجروب الأساسي'}</span>
                </a>
              </div>

              {/* جروب أقسام رعد المناقشة */}
              <div className={`raad-card-interactive rounded-3xl border p-6 flex flex-col justify-between gap-5 ${cardSurface}`}>
                <div className="flex items-start gap-4">
                  <div className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20 shrink-0">
                    <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z" />
                    </svg>
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className={`text-[11px] font-black ${isDarkMode ? 'text-indigo-400' : 'text-indigo-700'}`}>
                      مجتمع المناقشات التفاعلي
                    </div>
                    <h4 className={`text-base sm:text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {featuresConfig?.telegramDiscussionGroupTitle || systemSettings.features?.telegramDiscussionGroupTitle || 'جروب أقسام رعد المناقشة'}
                    </h4>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>
                      مساحة حوارية لجميع طلاب المنصة لتبادل حلول الأسئلة المعقدة وشرح الأفكار والتحفيز.
                    </p>
                  </div>
                </div>

                <a
                  href={discussionTelegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>انضمام إلى {featuresConfig?.telegramDiscussionGroupTitle || 'جروب المناقشة'}</span>
                </a>
              </div>
            </section>
          </div>
        )}

        {/* ================= 2. SUB-VIEW: اختبار تحديد مستوى الطالب (FULL-SCREEN STUDIO) ================= */}
        {activeView === 'diagnostic' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Right Column: Configuration */}
            <div className={`lg:col-span-7 p-6 rounded-3xl border space-y-5 ${cardSurface}`}>
              <div>
                <h4 className={`text-base sm:text-lg font-black flex items-center gap-2 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                  <Target className="w-5 h-5" />
                  <span>إعدادات اختبار تحديد المستوى</span>
                </h4>
                <p className={`text-xs mt-1 ${mutedText}`}>
                  اختر المصدر الذي تود الاختبار فيه، ثم حدد طريقة انتقاء الاختبارات وعددها.
                </p>
              </div>

              {/* Step 1: Select Resource */}
              <div className="space-y-2">
                <label className="text-xs font-black block">1. اختر المصدر المراد الاختبار فيه:</label>
                <select
                  value={selectedDiagnosticResource}
                  onChange={(e) => {
                    setSelectedDiagnosticResource(e.target.value);
                    setDiagnosticManualSelectedIds([]);
                  }}
                  className={`w-full p-3.5 rounded-2xl border text-xs sm:text-sm font-bold outline-none cursor-pointer ${
                    isDarkMode ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="all">جميع المصادر والأقسام (اختبار تشخيصي شامل)</option>
                  {resources.map((res) => {
                    const sec = sections.find((s) => s.id === res.sectionId);
                    return (
                      <option key={res.id} value={res.id}>
                        {sec ? `[${sec.title}] ` : ''}{res.title}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Step 2: Choose Mode (Random vs Manual) */}
              <div className={`space-y-2.5 pt-4 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                <label className="text-xs font-black block">2. طريقة اختيار الاختبارات:</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDiagnosticMode('random')}
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      diagnosticMode === 'random'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20'
                        : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800' : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>اختيار عشوائي ذكي</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDiagnosticMode('manual')}
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      diagnosticMode === 'manual'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/20'
                        : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800' : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <FileCheck className="w-4 h-4" />
                    <span>اختيار يدوي محدد</span>
                  </button>
                </div>
              </div>

              {/* Sub-view for Random Mode */}
              {diagnosticMode === 'random' && (
                <div className="space-y-3 pt-2">
                  <label className="text-xs font-black block">3. عدد الاختبارات المراد دمجها:</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {[1, 2, 3, 5, 10, filteredDiagnosticExams.length].map((num, nIdx) => {
                      const isAll = nIdx === 5;
                      const label = isAll ? `الكل (${filteredDiagnosticExams.length})` : `${num} اختبارات`;
                      return (
                        <button
                          key={nIdx}
                          type="button"
                          onClick={() => setDiagnosticRandomCount(num)}
                          className={`px-4 py-2.5 rounded-xl text-xs font-black border tabular-nums transition cursor-pointer ${
                            diagnosticRandomCount === num
                              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                              : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800' : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2.5 pt-1">
                    <span className={`text-xs font-bold ${mutedText}`}>أو رقم مخصص:</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, filteredDiagnosticExams.length)}
                      value={diagnosticRandomCount}
                      onChange={(e) => setDiagnosticRandomCount(Math.max(1, parseInt(e.target.value) || 1))}
                      className={`w-24 p-2 rounded-xl border text-xs font-black text-center tabular-nums outline-none ${
                        isDarkMode ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                    <span className={`text-xs font-bold tabular-nums ${mutedText}`}>
                      (المتاح: {filteredDiagnosticExams.length} اختبار)
                    </span>
                  </div>

                  <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                    isDarkMode ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <Shuffle className={`w-5 h-5 shrink-0 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`} />
                      <div>
                        <span className={`text-xs font-black block ${isDarkMode ? 'text-emerald-300' : 'text-emerald-800'}`}>
                          سحب عشوائي متجدد بدون تكرار
                        </span>
                        <span className={`text-[11px] ${mutedText}`}>
                          يتم خلط الاختبارات وترتيب الأسئلة في كل محاولة.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDiagnosticShuffleCounter((c) => c + 1);
                        setDiagnosticShuffleNotice('تم تجديد وسحب باقة اختبارات عشوائية جديدة!');
                        setTimeout(() => setDiagnosticShuffleNotice(''), 3000);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة السحب العشوائي</span>
                    </button>
                  </div>

                  {diagnosticShuffleNotice && (
                    <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      isDarkMode ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                    }`}>
                      <Check className="w-4 h-4" />
                      <span>{diagnosticShuffleNotice}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Sub-view for Manual Mode */}
              {diagnosticMode === 'manual' && (
                <div className="space-y-2.5 pt-2">
                  <label className="text-xs font-black block">3. حدد الاختبارات المرغوبة:</label>
                  <div className="max-h-72 overflow-y-auto space-y-2 p-1">
                    {filteredDiagnosticExams.length === 0 ? (
                      <div className={`p-5 text-center text-xs font-bold ${mutedText}`}>
                        لا توجد اختبارات مضافة في هذا المصدر بعد
                      </div>
                    ) : (
                      filteredDiagnosticExams.map((ex) => {
                        const isChecked = diagnosticManualSelectedIds.includes(ex.id);
                        return (
                          <label
                            key={ex.id}
                            className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold cursor-pointer transition ${
                              isChecked
                                ? isDarkMode ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300' : 'bg-emerald-50 border-emerald-500 text-emerald-800'
                                : isDarkMode ? 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800' : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (isChecked) {
                                    setDiagnosticManualSelectedIds(diagnosticManualSelectedIds.filter((id) => id !== ex.id));
                                  } else {
                                    setDiagnosticManualSelectedIds([...diagnosticManualSelectedIds, ex.id]);
                                  }
                                }}
                                className="w-4 h-4 accent-emerald-600 rounded"
                              />
                              <span>{ex.title}</span>
                            </div>
                            <span className={`text-[11px] px-2.5 py-0.5 rounded-lg font-mono tabular-nums ${
                              isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                            }`}>
                              {ex.questions?.length || 0} أسئلة
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Left Column: Launch Summary & Timer */}
            <div className={`lg:col-span-5 p-6 rounded-3xl border space-y-5 lg:sticky lg:top-4 ${cardSurface}`}>
              <h5 className={`text-sm font-black pb-3 border-b ${isDarkMode ? 'border-slate-800 text-white' : 'border-slate-200 text-slate-950'}`}>
                ملخص الجلسة التشخيصية
              </h5>

              <div className="space-y-3 text-xs">
                <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${subSurface}`}>
                  <span className={`font-bold ${mutedText}`}>المصدر المحدد:</span>
                  <span className="font-black truncate max-w-[180px]">
                    {selectedDiagnosticResource === 'all'
                      ? 'جميع المصادر'
                      : resources.find((r) => r.id === selectedDiagnosticResource)?.title || 'المصدر'}
                  </span>
                </div>
                <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${subSurface}`}>
                  <span className={`font-bold ${mutedText}`}>نظام الاختيار:</span>
                  <span className="font-black text-emerald-500">
                    {diagnosticMode === 'random' ? `عشوائي (${diagnosticRandomCount})` : `يدوي (${diagnosticManualSelectedIds.length})`}
                  </span>
                </div>
                <div className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 ${subSurface}`}>
                  <span className="font-bold">المؤقت التنازلي:</span>
                  <button
                    type="button"
                    onClick={() => setDiagnosticIsTimed(!diagnosticIsTimed)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition border cursor-pointer ${
                      diagnosticIsTimed
                        ? 'bg-blue-600 text-white border-blue-500'
                        : isDarkMode ? 'bg-slate-900 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {diagnosticIsTimed ? 'مؤقت تنازلي دقيق' : 'تدريب حر بدون وقت'}
                  </button>
                </div>
              </div>

              {diagnosticError && (
                <div className={`p-3.5 rounded-2xl border text-xs font-bold text-center ${
                  isDarkMode ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800'
                }`}>
                  {diagnosticError}
                </div>
              )}

              <button
                type="button"
                onClick={handleLaunchDiagnosticExam}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-emerald-600/25 transition cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>انطلاق لبدء اختبار تحديد المستوى الآن</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= 3. SUB-VIEW: تحدي الأصدقاء (FULL-SCREEN ARENA) ================= */}
        {activeView === 'challenge' && (
          <div className="max-w-5xl mx-auto space-y-6">
            {challengeActionError && (
              <div className={`p-3.5 rounded-2xl border text-xs font-bold text-center ${
                isDarkMode ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800'
              }`}>
                {challengeActionError}
              </div>
            )}

            {/* Active Room Arena Mode */}
            {activeChallengeRoom ? (
              <div className="space-y-6">
                {/* Live Scoreboard */}
                <div className={`p-5 rounded-3xl border ${cardSurface}`}>
                  <div className={`flex items-center justify-between text-xs font-black pb-3 border-b mb-4 ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200'
                  }`}>
                    <span className="text-amber-500 flex items-center gap-1.5">
                      <Flame className="w-4 h-4 fill-amber-500" />
                      <span>تحدي مباشر الآن</span>
                    </span>
                    <span className={`font-mono ${mutedText}`}>
                      كود التحدي: {activeChallengeRoom.code}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className={`p-4 rounded-2xl border text-center ${
                      activeChallengeRoom.hostId === currentUser.id
                        ? isDarkMode ? 'bg-blue-500/15 border-blue-500/40' : 'bg-blue-50 border-blue-300'
                        : subSurface
                    }`}>
                      <div className="text-xs sm:text-sm font-black truncate">{activeChallengeRoom.hostName}</div>
                      <div className="text-xl sm:text-2xl font-black text-emerald-500 tabular-nums mt-1">
                        {activeChallengeRoom.participants[activeChallengeRoom.hostId]?.score || 0} نقطة
                      </div>
                      <div className={`text-[11px] font-bold ${mutedText}`}>
                        {activeChallengeRoom.participants[activeChallengeRoom.hostId]?.isFinished ? 'أنهى الاختبار' : 'جاري الحل...'}
                      </div>
                    </div>

                    <div className={`p-4 rounded-2xl border text-center ${
                      activeChallengeRoom.guestId === currentUser.id
                        ? isDarkMode ? 'bg-purple-500/15 border-purple-500/40' : 'bg-purple-50 border-purple-300'
                        : subSurface
                    }`}>
                      <div className="text-xs sm:text-sm font-black truncate">{activeChallengeRoom.guestName || 'في الانتظار...'}</div>
                      <div className="text-xl sm:text-2xl font-black text-emerald-500 tabular-nums mt-1">
                        {activeChallengeRoom.guestId ? (activeChallengeRoom.participants[activeChallengeRoom.guestId]?.score || 0) : 0} نقطة
                      </div>
                      <div className={`text-[11px] font-bold ${mutedText}`}>
                        {activeChallengeRoom.guestId && activeChallengeRoom.participants[activeChallengeRoom.guestId]?.isFinished ? 'أنهى الاختبار' : 'جاري الحل...'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Finished State */}
                {activeChallengeRoom.status === 'finished' ? (
                  <div className={`p-7 rounded-3xl border-2 text-center space-y-6 ${
                    isDarkMode
                      ? 'bg-gradient-to-b from-amber-950/30 via-[#101726] to-[#101726] border-amber-500/40'
                      : 'bg-gradient-to-b from-amber-50 via-white to-amber-50/40 border-amber-300 shadow-sm'
                  }`}>
                    <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-500 border border-amber-500/40 flex items-center justify-center mx-auto">
                      <Trophy className="w-8 h-8" />
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xl md:text-2xl font-black text-amber-500">
                        {activeChallengeRoom.winnerId === 'tie'
                          ? 'تعادل مشرف بين المتنافسين!'
                          : `الفائز بالمركز الأول: ${activeChallengeRoom.winnerName || 'البطل'}`}
                      </h3>
                      <p className={`text-xs sm:text-sm ${mutedText}`}>
                        {activeChallengeRoom.winnerId === currentUser.id
                          ? 'ألف مبروك! حققت انتصاراً رائعاً وتفوقت في سرعة ودقة الإجابات.'
                          : activeChallengeRoom.winnerId === 'tie'
                          ? 'كلاكما قدم أداءً متقارباً، واصلوا التدريب للوصول للـ 100%!'
                          : 'حظاً أوفر في التحدي القادم، راجع أخطاءك وتدرب لجولة جديدة!'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto">
                      {Object.values(activeChallengeRoom.participants).map((p) => (
                        <div
                          key={p.userId}
                          className={`p-4 rounded-2xl border text-right space-y-2 ${
                            activeChallengeRoom.winnerId === p.userId
                              ? isDarkMode ? 'bg-amber-500/15 border-amber-500/40' : 'bg-amber-50 border-amber-400'
                              : subSurface
                          }`}
                        >
                          <div className="font-black text-sm flex items-center justify-between">
                            <span className="truncate">{p.name}</span>
                            {activeChallengeRoom.winnerId === p.userId && (
                              <span className="text-amber-500 text-xs">الفائز</span>
                            )}
                          </div>
                          <div className="text-xs flex items-center justify-between text-emerald-500 font-bold tabular-nums">
                            <span>إجابات صحيحة:</span>
                            <span>{p.correctAnswers || 0}</span>
                          </div>
                          <div className="text-xs flex items-center justify-between text-rose-500 font-bold tabular-nums">
                            <span>إجابات خاطئة:</span>
                            <span>{p.wrongAnswers || 0}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveChallengeRoom(null);
                        setCreatedChallenge(null);
                        navigateBack('/features');
                      }}
                      className="px-8 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs md:text-sm transition cursor-pointer shadow-lg shadow-amber-500/20"
                    >
                      العودة للمميزات الرئيسية
                    </button>
                  </div>
                ) : activeChallengeRoom.participants[currentUser.id]?.isFinished ? (
                  <div className={`p-7 rounded-3xl border-2 text-center space-y-5 ${
                    isDarkMode ? 'bg-[#101726] border-amber-500/40' : 'bg-amber-50/70 border-amber-300'
                  }`}>
                    <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-500 border border-amber-500/40 flex items-center justify-center mx-auto">
                      <Clock className="w-8 h-8" />
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xl font-black text-amber-500">
                        أحسنت! لقد أنهيت جميع أسئلة التحدي بنجاح
                      </h3>
                      <p className={`text-xs sm:text-sm ${mutedText}`}>
                        نتيجتك المسجلة: {activeChallengeRoom.participants[currentUser.id]?.correctAnswers || 0} صحيحة و {activeChallengeRoom.participants[currentUser.id]?.wrongAnswers || 0} خاطئة
                      </p>
                    </div>

                    <div className={`p-4 rounded-2xl border max-w-md mx-auto text-xs space-y-2 ${subSurface}`}>
                      <div className="font-bold text-amber-500">في انتظار إنهاء صديقك لأسئلته...</div>
                      <p className={`text-[11px] ${mutedText}`}>
                        سيتم إعلان الفائز والنتيجة التفصيلية لكلاكما فور تسليم صديقك لآخر سؤال.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={handleRefreshChallengeRoom}
                        disabled={isRefreshingChallenge}
                        className={`px-5 py-3 rounded-xl border font-black text-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                          isDarkMode
                            ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                            : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                        }`}
                      >
                        <RefreshCw className={`w-4 h-4 ${isRefreshingChallenge ? 'animate-spin' : ''}`} />
                        <span>{isRefreshingChallenge ? 'جاري التحقق...' : 'تحديث حالة التحدي'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleForceFinishChallenge}
                        className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer shadow-md"
                      >
                        إعلان الفائز وعرض النتيجة الآن
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Active Question Card */
                  <div className={`p-6 sm:p-8 rounded-3xl border space-y-5 ${cardSurface}`}>
                    <div className={`flex items-center justify-between text-xs pb-3 border-b ${
                      isDarkMode ? 'border-slate-800' : 'border-slate-200'
                    }`}>
                      <span className="font-black text-blue-500 tabular-nums">
                        سؤال {challengeCurrentQIdx + 1} من {activeQuestions.length}
                      </span>
                      <span className={`font-bold ${mutedText}`}>
                        السؤال مشترك لكلا المتنافسين
                      </span>
                    </div>

                    <div className="text-sm sm:text-lg font-black leading-relaxed">
                      {activeQuestions[challengeCurrentQIdx]?.questionText}
                    </div>

                    {(() => {
                      const challengeImg = extractQuestionImageUrl(activeQuestions[challengeCurrentQIdx]);
                      if (!challengeImg) return null;
                      return (
                        <div className={`max-h-72 overflow-hidden rounded-2xl border flex items-center justify-center p-2 ${subSurface}`}>
                          <ExamQuestionImage
                            src={challengeImg}
                            alt="صورة السؤال"
                            className="max-h-64 object-contain rounded-xl"
                          />
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {activeQuestions[challengeCurrentQIdx]?.options?.map((opt, optIdx) => {
                        const isAnswered = challengeAnswers[challengeCurrentQIdx] !== undefined;
                        const isSelected = challengeAnswers[challengeCurrentQIdx] === optIdx;
                        const isCorrectChoice = activeQuestions[challengeCurrentQIdx]?.correctOptionIndex === optIdx;

                        let buttonStyle = '';
                        if (isAnswered) {
                          if (isSelected && isCorrectChoice) {
                            buttonStyle = 'bg-emerald-600 text-white border-emerald-500 shadow-md';
                          } else if (isSelected && !isCorrectChoice) {
                            buttonStyle = 'bg-rose-600 text-white border-rose-500 shadow-md';
                          } else if (isCorrectChoice) {
                            buttonStyle = isDarkMode
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/60'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-400';
                          } else {
                            buttonStyle = isDarkMode
                              ? 'bg-slate-950/60 border-slate-800 text-slate-500 opacity-60'
                              : 'bg-slate-100 border-slate-200 text-slate-500 opacity-60';
                          }
                        } else {
                          buttonStyle = isDarkMode
                            ? 'bg-slate-800/80 hover:bg-slate-800 hover:border-amber-400 border-slate-700 text-slate-100'
                            : 'bg-slate-50 hover:bg-amber-50/60 hover:border-amber-400 border-slate-200 text-slate-900';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={isAnswered || isSubmittingChallengeAnswer}
                            onClick={() => handleAnswerChallengeQuestion(optIdx)}
                            className={`p-4 rounded-2xl border text-right text-xs sm:text-sm font-bold transition flex items-center justify-between cursor-pointer disabled:cursor-not-allowed ${buttonStyle}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center font-black ${
                                isSelected ? 'bg-white/20 text-white' : isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-800'
                              }`}>
                                {optIdx === 0 ? 'أ' : optIdx === 1 ? 'ب' : optIdx === 2 ? 'ج' : 'د'}
                              </span>
                              <span>{opt}</span>
                            </div>
                            {isAnswered && (
                              <span className="font-black">
                                {isCorrectChoice ? '✓' : isSelected ? '✕' : ''}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {challengeAnswers[challengeCurrentQIdx] !== undefined && activeQuestions[challengeCurrentQIdx]?.explanation && (
                      <div className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                        isDarkMode ? 'bg-amber-500/10 border-amber-500/25 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}>
                        <strong>التوضيح: </strong>{activeQuestions[challengeCurrentQIdx]?.explanation}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : createdChallenge ? (
              /* Waiting Room for Host */
              <div className={`max-w-2xl mx-auto p-7 rounded-3xl border-2 text-center space-y-6 ${
                isDarkMode ? 'bg-[#101726] border-amber-500/40' : 'bg-white border-amber-300 shadow-sm'
              }`}>
                <div className="p-4 rounded-3xl bg-amber-500/15 text-amber-500 w-16 h-16 mx-auto flex items-center justify-center">
                  <Clock className="w-8 h-8" />
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xl font-black text-amber-500">تم إنشاء غرفة التحدي بنجاح</h4>
                  <p className={`text-xs sm:text-sm ${mutedText}`}>
                    شارك هذا الرمز مع صديقك، وبمجرد دخوله سيبدأ التحدي بينكما فوراً:
                  </p>
                </div>

                <div className={`p-5 rounded-3xl border-2 max-w-md mx-auto space-y-4 ${subSurface}`}>
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="text-center sm:text-right">
                      <span className="text-[11px] text-amber-500 font-bold block">كود التحدي الحالي:</span>
                      <span className="text-3xl sm:text-4xl font-black font-mono tracking-widest text-amber-500">
                        {createdChallenge.code}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap justify-center">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(createdChallenge.code)}
                        className="px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition flex items-center gap-1.5 cursor-pointer shadow-md"
                      >
                        {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedCode ? 'تم النسخ' : 'نسخ الكود'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRegeneratingCode}
                        onClick={handleRegenerateChallengeCode}
                        className={`px-3.5 py-2.5 rounded-xl border font-black text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          isDarkMode
                            ? 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-amber-500/40'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                        }`}
                      >
                        <RefreshCw className={`w-4 h-4 ${isRegeneratingCode ? 'animate-spin' : ''}`} />
                        <span>{isRegeneratingCode ? 'جاري التوليد...' : 'توليد كود آخر'}</span>
                      </button>
                    </div>
                  </div>

                  {codeRegeneratedNotice && (
                    <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      isDarkMode ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    }`}>
                      <Check className="w-4 h-4" />
                      <span>{codeRegeneratedNotice}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-center gap-3">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`تعال نتحدا بعض على منصة أقسام رعد! كود التحدي الخاص بي هو: ${createdChallenge.code}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-2 shadow"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>مشاركة عبر واتساب</span>
                  </a>
                </div>

                <div className={`p-3.5 rounded-2xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${subSurface} ${mutedText}`}>
                  <span>شارك الكود مع صديقك، ويمكنك بدء الحل الآن أو التحقق من انضمامه:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setChallengeCurrentQIdx(0);
                        setChallengeAnswers(createdChallenge.participants?.[currentUser.id]?.answers || {});
                        setActiveChallengeRoom({ ...createdChallenge, status: 'active' });
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>دخول ساحة التحدي الآن</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRefreshChallengeRoom}
                      disabled={isRefreshingChallenge}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingChallenge ? 'animate-spin' : ''}`} />
                      <span>{isRefreshingChallenge ? 'جاري التحقق...' : 'تحديث حالة الصديق'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Create vs Join Tab Workspace */
              <div className="space-y-6">
                <div className={`max-w-xl mx-auto grid grid-cols-2 gap-2 p-1.5 rounded-2xl border ${subSurface}`}>
                  <button
                    type="button"
                    onClick={() => setChallengeTab('create')}
                    className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
                      challengeTab === 'create'
                        ? 'bg-amber-500 text-slate-950 shadow-md'
                        : `${mutedText} hover:opacity-80`
                    }`}
                  >
                    إنشاء غرفة تحدي جديدة
                  </button>

                  <button
                    type="button"
                    onClick={() => setChallengeTab('join')}
                    className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
                      challengeTab === 'join'
                        ? 'bg-amber-500 text-slate-950 shadow-md'
                        : `${mutedText} hover:opacity-80`
                    }`}
                  >
                    الانضمام بالكود
                  </button>
                </div>

                {challengeTab === 'create' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className={`lg:col-span-7 p-6 rounded-3xl border space-y-5 ${cardSurface}`}>
                      <div>
                        <h4 className="text-base sm:text-lg font-black text-amber-500">إعدادات إنشاء التحدي</h4>
                        <p className={`text-xs mt-1 ${mutedText}`}>
                          اختر عدد الاختبارات وطريقة انتقاء الأسئلة لبدء التحدي.
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        <label className="text-xs font-black block">عدد الاختبارات بالتحدي:</label>
                        <div className="grid grid-cols-5 gap-2">
                          {[1, 3, 5, 7, 10].map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() => setChallengeExamCount(num)}
                              className={`py-3 rounded-2xl border text-xs font-black tabular-nums transition cursor-pointer ${
                                challengeExamCount === num
                                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20'
                                  : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800' : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {num} {num === 1 ? 'اختبار' : 'اختبارات'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className={`space-y-2.5 pt-4 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                        <label className="text-xs font-black block">طريقة اختيار الاختبارات:</label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => setChallengeExamSelectionMode('random')}
                            className={`p-3.5 rounded-2xl border text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                              challengeExamSelectionMode === 'random'
                                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                                : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-800 border-slate-300'
                            }`}
                          >
                            <Shuffle className="w-4 h-4" />
                            <span>عشوائياً من المنصة</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setChallengeExamSelectionMode('manual')}
                            className={`p-3.5 rounded-2xl border text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                              challengeExamSelectionMode === 'manual'
                                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                                : isDarkMode ? 'bg-slate-950 text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-800 border-slate-300'
                            }`}
                          >
                            <FileCheck className="w-4 h-4" />
                            <span>اختيار بنفسي</span>
                          </button>
                        </div>
                      </div>

                      {challengeExamSelectionMode === 'random' && (
                        <div className="space-y-3">
                          <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                            isDarkMode ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-200'
                          }`}>
                            <div className="flex items-center gap-2.5">
                              <Sparkles className="w-5 h-5 text-amber-500 shrink-0" />
                              <div>
                                <span className={`text-xs font-black block ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                                  سحب عشوائي متجدد ({challengeExamCount} {challengeExamCount === 1 ? 'اختبار' : 'اختبارات'})
                                </span>
                                <span className={`text-[11px] ${mutedText}`}>
                                  يتم خلط بنك الأسئلة وترتيبها تلقائياً في كل غرفة تحدي.
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setChallengeShuffleCounter((c) => c + 1);
                                setChallengeShuffleNotice('تم تجديد وسحب باقة اختبارات عشوائية جديدة!');
                                setTimeout(() => setChallengeShuffleNotice(''), 3000);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>إعادة السحب</span>
                            </button>
                          </div>

                          {challengeShuffleNotice && (
                            <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                              isDarkMode ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-amber-100 border-amber-300 text-amber-800'
                            }`}>
                              <Check className="w-4 h-4" />
                              <span>{challengeShuffleNotice}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {challengeExamSelectionMode === 'manual' && (
                        <div className="space-y-2.5 pt-2">
                          <label className="text-xs font-black block">
                            اختر {challengeExamCount} اختبارات:
                          </label>
                          <div className="max-h-60 overflow-y-auto space-y-2 p-1">
                            {allPlatformExams.map((ex) => {
                              const isChecked = challengeManualExamIds.includes(ex.id);
                              return (
                                <label
                                  key={ex.id}
                                  className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold cursor-pointer transition ${
                                    isChecked
                                      ? isDarkMode ? 'bg-amber-500/15 border-amber-500 text-amber-300' : 'bg-amber-50 border-amber-500 text-amber-900'
                                      : isDarkMode ? 'bg-slate-950/70 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => {
                                        if (isChecked) {
                                          setChallengeManualExamIds(challengeManualExamIds.filter((id) => id !== ex.id));
                                        } else {
                                          if (challengeManualExamIds.length < challengeExamCount) {
                                            setChallengeManualExamIds([...challengeManualExamIds, ex.id]);
                                            setChallengeActionError('');
                                          } else {
                                            setChallengeActionError(`لقد حددت بالفعل ${challengeExamCount} اختبارات!`);
                                          }
                                        }
                                      }}
                                      className="w-4 h-4 accent-amber-500 rounded"
                                    />
                                    <span>{ex.title}</span>
                                  </div>
                                  <span className={`text-[11px] px-2.5 py-0.5 rounded-lg font-mono tabular-nums ${
                                    isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                                  }`}>
                                    {ex.questions?.length || 0} أسئلة
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Launch Challenge Card */}
                    <div className={`lg:col-span-5 p-6 rounded-3xl border space-y-5 lg:sticky lg:top-4 ${cardSurface}`}>
                      <h5 className={`text-sm font-black pb-3 border-b ${isDarkMode ? 'border-slate-800 text-white' : 'border-slate-200 text-slate-950'}`}>
                        ملخص غرفة التحدي
                      </h5>
                      <div className="space-y-3 text-xs">
                        <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${subSurface}`}>
                          <span className={`font-bold ${mutedText}`}>عدد الاختبارات:</span>
                          <span className="font-black text-amber-500 tabular-nums">{challengeExamCount}</span>
                        </div>
                        <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${subSurface}`}>
                          <span className={`font-bold ${mutedText}`}>الاختيار:</span>
                          <span className="font-black">
                            {challengeExamSelectionMode === 'random' ? 'عشوائي تلقائي' : 'اختيار يدوي'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleCreateChallenge}
                        className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-amber-500/20 transition cursor-pointer"
                      >
                        <Trophy className="w-5 h-5 fill-current" />
                        <span>إنشاء التحدي واستخراج الكود</span>
                      </button>
                    </div>
                  </div>
                )}

                {challengeTab === 'join' && (
                  <div className={`max-w-xl mx-auto p-7 rounded-3xl border text-center space-y-5 ${cardSurface}`}>
                    <div className="space-y-1.5">
                      <h4 className="text-lg font-black text-amber-500">الانضمام إلى تحدي برمز الكود</h4>
                      <p className={`text-xs sm:text-sm ${mutedText}`}>
                        اكتب كود التحدي المكون من 6 خانات الذي أرسله لك صديقك للدخول فوراً:
                      </p>
                    </div>

                    <div className="max-w-xs mx-auto space-y-2">
                      <input
                        type="text"
                        maxLength={8}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="RAAD78"
                        className={`w-full p-4 rounded-2xl border text-2xl font-black font-mono text-center tracking-widest outline-none uppercase transition ${
                          isDarkMode
                            ? 'bg-slate-950 border-slate-700 text-amber-400 focus:border-amber-400'
                            : 'bg-white border-slate-300 text-amber-600 focus:border-amber-500'
                        }`}
                      />

                      {joinError && (
                        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-500 text-xs font-bold">
                          {joinError}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isJoining}
                      onClick={handleJoinChallenge}
                      className="w-full max-w-xs mx-auto py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer disabled:opacity-50"
                    >
                      {isJoining ? (
                        <span>جاري البحث والدخول...</span>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>دخول التحدي ومنافسة الصديق</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= 4. SUB-VIEW: كويزات رعد (نظام تليجرام السريع) ================= */}
        {activeView === 'raad_quizzes' && (
          <RaadTelegramQuiz
            currentUser={currentUser}
            isDarkMode={isDarkMode}
            sections={allPlatformSections || sections}
            resources={allPlatformResources || resources}
            contentItems={allPlatformContentItems || contentItems}
            courseId={courseId}
            onBackToFeatures={() => navigateBack('/features')}
          />
        )}
      </main>

      {/* ================= FULL-SCREEN FOOTER ================= */}
      <footer
        className={`relative z-10 px-4 sm:px-8 py-3 border-t flex items-center justify-between text-xs shrink-0 ${
          isDarkMode ? 'border-slate-800/90 bg-[#0b1120]/95 text-slate-400' : 'border-slate-200 bg-white/95 text-slate-600'
        }`}
      >
        <span>منصة أقسام رعد التعليمية</span>
        <button
          type="button"
          onClick={onClose}
          className={`px-5 py-2 rounded-xl font-bold transition cursor-pointer ${
            isDarkMode ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-slate-900 hover:bg-slate-800 text-white'
          }`}
        >
          العودة للمنصة
        </button>
      </footer>
    </div>
  );
};
