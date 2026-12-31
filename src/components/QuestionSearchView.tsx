import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  FileSearch,
  FileText,
  Image as ImageIcon,
  Maximize2,
  Pause,
  Play,
  PlayCircle,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ContentItem, ResourceItem, SectionItem } from '../types';
import { ExamQuestionImage } from '../utils/examImagePack';
import {
  compressImageForAi,
  extractQuestionOcrViaGemini,
  GeminiQuestionOcrResult,
  openRaadAiWidget,
} from '../utils/raadAiStorage';
import { subscribeCatalogUpdated } from '../utils/firestoreCache';
import {
  clearAllOcrCache,
  extractOcrTextFromQueryImage,
  getOcrStatsForItems,
  getStaticOcrIndexLoadedCount,
  loadStaticOcrIndexIfAvailable,
  OcrProgressSnapshot,
  preloadOcrCacheFromIdb,
  runLocalOcrBatch,
  terminateOcrWorker,
} from '../utils/questionOcrEngine';
import {
  buildLocalQuestionIndex,
  getCatalogScopeBreakdown,
  getSearchCatalogMetadata,
  getVisualIndexStatsSnapshot,
  hydrateCatalogFromFirestoreCacheLocalOnly,
  IndexedQuestionRecord,
  indexLocalQuestionImages,
  loadReadableImageElement,
  NO_IMAGE_MATCH_MESSAGE,
  normalizeArabicMathText,
  preloadVisualFingerprintsFromIdb,
  QuestionSearchResult,
  searchQuestionsByImageDataUrl,
  searchQuestionsByText,
  UnifiedLocalCatalog,
  VisualIndexStats,
} from '../utils/questionSearchEngine';

interface QuestionSearchViewProps {
  isDarkMode: boolean;
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
  onSelectExam?: (exam: ContentItem) => void;
}

type SearchTab = 'text' | 'image';

const EMPTY_INDEX_STATS: VisualIndexStats = {
  totalItems: 0,
  totalExams: 0,
  totalQuestions: 0,
  questionsWithText: 0,
  imageOnlyQuestions: 0,
  totalMediaItems: 0,
  totalWithImages: 0,
  indexedImages: 0,
  corsBlockedImages: 0,
  uncachedPacks: 0,
  failedImages: 0,
  cacheVersionKey: '',
};

const EMPTY_OCR_PROGRESS: OcrProgressSnapshot = {
  status: 'idle',
  total: 0,
  done: 0,
  okCount: 0,
  emptyCount: 0,
  failedCount: 0,
  timedOutCount: 0,
  skippedCount: 0,
  uncachedCount: 0,
  stageMessage: '',
  stageProgress: 0,
  currentLabel: '',
  errorMessage: '',
};

function extractNormalizedNumbers(raw: string): string[] {
  const norm = normalizeArabicMathText(raw);
  const matches = norm.match(/\d+(?:\.\d+)?/g) || [];
  return Array.from(new Set(matches));
}

function matchRecordsByGeminiOcr(
  ocr: GeminiQuestionOcrResult,
  records: IndexedQuestionRecord[],
  options: { sectionId: string; examId: string; topK?: number }
): QuestionSearchResult[] {
  const normQuestion = normalizeArabicMathText(ocr.questionText);
  const normCombined = normalizeArabicMathText(ocr.combinedText);
  const qTokens = Array.from(
    new Set(
      `${normQuestion} ${ocr.keywords.map(normalizeArabicMathText).join(' ')}`
        .split(/\s+/)
        .filter((t) => t.length >= 2)
    )
  );
  const ocrNumbers = Array.from(
    new Set([
      ...ocr.numbers.flatMap((n) => extractNormalizedNumbers(n)),
      ...extractNormalizedNumbers(ocr.combinedText),
    ])
  );
  const ocrOptionsNorm = ocr.options
    .map((o) => normalizeArabicMathText(o))
    .filter((o) => o.length >= 1);

  if (!normQuestion && qTokens.length === 0 && ocrNumbers.length === 0) {
    return [];
  }

  const topK = options.topK ?? 12;
  const results: QuestionSearchResult[] = [];

  for (const record of records) {
    if (options.sectionId !== 'all' && record.sectionId !== options.sectionId) continue;
    if (options.examId !== 'all' && record.examId !== options.examId) continue;

    const hayMain = `${record.normalizedQuestion} ${record.normalizedOcr}`.trim();
    const hayAll = `${hayMain} ${record.normalizedOptions} ${record.normalizedExplanation} ${record.normalizedTitle}`.trim();
    if (!hayAll) continue;

    // 1) Exact / near-exact phrase hit
    let phraseBonus = 0;
    if (normQuestion.length >= 10) {
      if (hayMain.includes(normQuestion)) {
        phraseBonus = 52;
      } else {
        const prefix = normQuestion.slice(0, Math.min(28, normQuestion.length));
        if (prefix.length >= 12 && hayMain.includes(prefix)) {
          phraseBonus = 34;
        }
      }
    }

    // 2) Token overlap (question + keywords)
    let matchedTokens = 0;
    for (const tk of qTokens) {
      if (hayMain.includes(tk) || record.normalizedOptions.includes(tk) || record.normalizedExplanation.includes(tk)) {
        matchedTokens += 1;
      } else if (tk.length >= 4 && hayAll.includes(tk.slice(0, tk.length - 1))) {
        matchedTokens += 0.65;
      }
    }
    const tokenRatio = qTokens.length > 0 ? matchedTokens / qTokens.length : 0;

    // 3) Numeric match (critical for quant problems)
    let matchedNumbers = 0;
    if (ocrNumbers.length > 0) {
      const recNums = new Set(extractNormalizedNumbers(hayAll));
      for (const n of ocrNumbers) {
        if (recNums.has(n)) matchedNumbers += 1;
      }
    }
    const numRatio = ocrNumbers.length > 0 ? matchedNumbers / ocrNumbers.length : 0;

    // 4) Options match bonus
    let matchedOptions = 0;
    if (ocrOptionsNorm.length > 0 && (record.normalizedOptions || record.normalizedOcr)) {
      const optHay = `${record.normalizedOptions} ${record.normalizedOcr}`;
      for (const opt of ocrOptionsNorm) {
        if (opt.length >= 2 && optHay.includes(opt)) matchedOptions += 1;
      }
    }
    const optBonus =
      ocrOptionsNorm.length > 0 ? (matchedOptions / ocrOptionsNorm.length) * 18 : 0;

    let score = phraseBonus + tokenRatio * 55 + numRatio * 24 + optBonus;
    if (normQuestion && qTokens.length >= 3 && tokenRatio < 0.22 && phraseBonus === 0) {
      score *= 0.45;
    }

    // Cap and filter out noise
    const rounded = Math.round(Math.min(99, Math.max(0, score)));
    if (rounded < 30) continue;

    // Require either strong text overlap or phrase hit when numbers alone match
    if (phraseBonus === 0 && tokenRatio < 0.25 && matchedOptions < 2) continue;

    const confidence =
      rounded >= 88 || phraseBonus >= 50
        ? 'exact'
        : rounded >= 65
        ? 'strong'
        : rounded >= 45
        ? 'possible'
        : 'weak';

    const reasonParts: string[] = [];
    if (phraseBonus >= 50) reasonParts.push('تطابق شبه كامل في نص السؤال');
    else if (qTokens.length > 0 && matchedTokens > 0) {
      reasonParts.push(`تطابق ${Math.round(tokenRatio * 100)}% من الكلمات المفتاحية`);
    }
    if (matchedNumbers > 0) {
      reasonParts.push(`تطابق ${matchedNumbers}/${ocrNumbers.length} من الأرقام`);
    }
    if (matchedOptions > 0) {
      reasonParts.push(`تطابق ${matchedOptions} خيارات`);
    }

    results.push({
      record,
      score: rounded,
      rankScore: score + (record.kind === 'exam_question' ? 4 : 0),
      matchType: 'image',
      matchLabel:
        confidence === 'exact'
          ? 'تطابق مؤكد عبر النص'
          : confidence === 'strong'
          ? 'تطابق قوي'
          : confidence === 'possible'
          ? 'تطابق قريب'
          : 'أقرب نتيجة',
      matchReason: reasonParts.join(' · ') || 'مطابقة نصية ذكية من الصورة',
      ocrSnippet: normCombined ? ocr.questionText || ocr.combinedText.slice(0, 120) : undefined,
      ocrMatchScore: rounded,
      confidence,
    });
  }

  return results.sort((a, b) => b.rankScore - a.rankScore).slice(0, topK);
}

function renderHighlightedArabicText(
  text: string,
  query: string,
  isDarkMode: boolean
): React.ReactNode {
  if (!text) return null;
  const normQuery = normalizeArabicMathText(query);
  if (!normQuery) return text;
  const queryStems = Array.from(
    new Set(
      normQuery
        .split(' ')
        .map((t) => (t.length >= 4 && t.startsWith('ال') ? t.slice(2) : t))
        .filter((t) => t.length >= 2)
    )
  );
  if (queryStems.length === 0) return text;

  const parts = text.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part)) return part;
    const normWord = normalizeArabicMathText(part);
    const stemWord = normWord.length >= 4 && normWord.startsWith('ال') ? normWord.slice(2) : normWord;
    const matched = queryStems.some(
      (qStem) =>
        normWord === qStem ||
        stemWord === qStem ||
        stemWord.startsWith(qStem) ||
        normWord.includes(qStem)
    );
    if (!matched) return part;
    return (
      <mark
        key={`${idx}-${part}`}
        className={`rounded px-0.5 font-bold ${
          isDarkMode
            ? 'bg-[#D4AF37]/30 text-[#F8E28A]'
            : 'bg-amber-200/80 text-stone-950'
        }`}
      >
        {part}
      </mark>
    );
  });
}

function mergeCatalogArrays<T extends { id?: string }>(primary: T[], secondary: T[]): T[] {
  if (secondary.length === 0) return primary;
  if (primary.length === 0) return secondary;
  const map = new Map<string, T>();
  for (const item of secondary) {
    if (item && typeof item.id === 'string' && item.id) {
      map.set(item.id, item);
    }
  }
  for (const item of primary) {
    if (item && typeof item.id === 'string' && item.id) {
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else {
        const prevQ = Array.isArray((prev as unknown as ContentItem).questions)
          ? (prev as unknown as ContentItem).questions!.length
          : 0;
        const nextQ = Array.isArray((item as unknown as ContentItem).questions)
          ? (item as unknown as ContentItem).questions!.length
          : 0;
        map.set(item.id, prevQ > nextQ ? { ...item, ...prev } : { ...prev, ...item });
      }
    }
  }
  return Array.from(map.values());
}

export const QuestionSearchView: React.FC<QuestionSearchViewProps> = ({
  isDarkMode,
  sections,
  resources,
  contentItems,
  onSelectExam,
}) => {
  const [activeTab, setActiveTab] = useState<SearchTab>('text');
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [selectedExamId, setSelectedExamId] = useState<string>('all');
  const [showSectionGallery, setShowSectionGallery] = useState(false);

  // Offline Firestore cache snapshot (strictly local IndexedDB, 0 server reads)
  const [offlineCatalog, setOfflineCatalog] = useState<UnifiedLocalCatalog | null>(null);
  const [catalogVersionTick, setCatalogVersionTick] = useState(0);

  // Image search state
  const [queryImageUrl, setQueryImageUrl] = useState<string | null>(null);
  const [queryImageName, setQueryImageName] = useState<string>('');
  const [compressedQueryImage, setCompressedQueryImage] = useState<{
    dataUrl: string;
    mimeType: string;
    label: string;
    contentHash: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isMatchingImage, setIsMatchingImage] = useState(false);
  const [imageResults, setImageResults] = useState<QuestionSearchResult[]>([]);
  const [diagnosticImageResults, setDiagnosticImageResults] = useState<QuestionSearchResult[]>([]);
  const [imageComparedCount, setImageComparedCount] = useState<number>(0);
  const [imageTotalIndexedCount, setImageTotalIndexedCount] = useState<number>(0);
  const [hasRunImageSearch, setHasRunImageSearch] = useState(false);
  const [imageNotice, setImageNotice] = useState<string>('');
  const [imageBestScore, setImageBestScore] = useState<number>(0);
  const [imageBestDistance, setImageBestDistance] = useState<number | null>(null);

  // Local visual index state (100% client-side, 0 Firestore server reads)
  const [indexStats, setIndexStats] = useState<VisualIndexStats>(EMPTY_INDEX_STATS);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState<{ done: number; total: number } | null>(null);

  // Local OCR index state (on-demand Web Worker + IndexedDB, 0 Firestore server reads)
  const [ocrVersionTick, setOcrVersionTick] = useState(0);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressSnapshot>(EMPTY_OCR_PROGRESS);
  const [isQueryOcrRunning, setIsQueryOcrRunning] = useState(false);
  const [queryOcrPreview, setQueryOcrPreview] = useState<string>('');

  // Lightbox zoom modal
  const [zoomedResult, setZoomedResult] = useState<QuestionSearchResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const indexAbortRef = useRef<AbortController | null>(null);
  const isIndexingRef = useRef(false);
  const lastAutoIndexedKeyRef = useRef<string>('');
  const ocrPauseRef = useRef(false);
  const ocrCancelRef = useRef(false);
  const activeImageMatchIdRef = useRef(0);
  const bgMicroBatchStartedRef = useRef(false);
  const staticJsonReadyRef = useRef(false);

  // Hydrate strictly from Firestore offline IndexedDB cache once on mount (0 network/server reads)
  useEffect(() => {
    let active = true;
    void hydrateCatalogFromFirestoreCacheLocalOnly().then((cached) => {
      if (active && cached) {
        setOfflineCatalog(cached);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-refresh in-memory index whenever the local platform catalog updates
  useEffect(() => {
    const unsubscribe = subscribeCatalogUpdated(() => {
      setCatalogVersionTick((v) => v + 1);
    });
    return () => unsubscribe();
  }, []);

  const buildFreshRecords = useCallback(
    (extraOffline?: UnifiedLocalCatalog | null): IndexedQuestionRecord[] => {
      const offline = extraOffline ?? offlineCatalog;
      return buildLocalQuestionIndex({
        sections: offline ? mergeCatalogArrays(sections, offline.sections) : sections,
        resources: offline ? mergeCatalogArrays(resources, offline.resources) : resources,
        contentItems: offline ? mergeCatalogArrays(contentItems, offline.contentItems) : contentItems,
      });
    },
    [sections, resources, contentItems, offlineCatalog]
  );

  // Build unified index strictly from props + ALL localStorage caches + offline IndexedDB + cached OCR text (0 server reads)
  const records = useMemo(() => {
    void catalogVersionTick;
    void ocrVersionTick;
    return buildFreshRecords();
  }, [buildFreshRecords, catalogVersionTick, ocrVersionTick]);

  // Preload cached OCR entries + Priority #1 static `/questions-ocr-index.json` once on mount (never blocks UI!)
  useEffect(() => {
    let active = true;
    void preloadOcrCacheFromIdb()
      .then(() => {
        if (active) setOcrVersionTick((v) => v + 1);
        return loadStaticOcrIndexIfAvailable();
      })
      .then((mergedCount) => {
        if (!active) return;
        if (getStaticOcrIndexLoadedCount() > 0) {
          staticJsonReadyRef.current = true;
        }
        if (mergedCount > 0) {
          setOcrVersionTick((v) => v + 1);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const ocrImageTargets = useMemo(
    () =>
      records
        .filter((r) => Boolean(r.imageUrl))
        .map((r) => ({
          key: r.key,
          imageUrl: r.imageUrl,
          label: `${r.examTitle} — س${r.questionNumber}`,
        })),
    [records]
  );

  const ocrCacheStats = useMemo(() => {
    void ocrVersionTick;
    return getOcrStatsForItems(ocrImageTargets);
  }, [ocrImageTargets, ocrVersionTick]);

  // Subtle background micro-batch: reads only 3 unread images silently on open IF static JSON index is absent
  useEffect(() => {
    if (bgMicroBatchStartedRef.current) return;
    if (ocrImageTargets.length === 0) return;
    if (staticJsonReadyRef.current || getStaticOcrIndexLoadedCount() > 0) return;

    const timer = window.setTimeout(() => {
      if (bgMicroBatchStartedRef.current) return;
      if (staticJsonReadyRef.current || getStaticOcrIndexLoadedCount() > 0) return;
      if (ocrCacheStats.totalCached >= ocrImageTargets.length) return;
      if (ocrProgress.status === 'running' || ocrProgress.status === 'initializing') return;

      bgMicroBatchStartedRef.current = true;
      ocrPauseRef.current = false;
      ocrCancelRef.current = false;
      let lastDone = -1;
      void runLocalOcrBatch({
        items: ocrImageTargets,
        loadReadableImg: loadReadableImageElement,
        maxItems: 3,
        shouldPause: () => ocrPauseRef.current,
        shouldCancel: () => ocrCancelRef.current,
        onProgress: (snap) => {
          // Keep background micro-batch subtle — never show heavy blocking overlay
          if (snap.status === 'completed' || snap.status === 'paused' || snap.done !== lastDone) {
            lastDone = snap.done;
            setOcrVersionTick((v) => v + 1);
          }
          if (snap.status === 'completed' || snap.status === 'paused' || snap.status === 'error') {
            setOcrProgress((prev) => (prev.status === 'idle' ? EMPTY_OCR_PROGRESS : snap));
          }
        },
      });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [ocrImageTargets, ocrCacheStats.totalCached, ocrProgress.status]);

  // Live catalog metadata (sections, exams, real instant suggestions — 0 Firestore reads)
  const catalogMeta = useMemo(() => getSearchCatalogMetadata(records), [records]);
  const availableSections = catalogMeta.sections;
  const availableExams = useMemo(() => {
    if (selectedSectionId === 'all') return catalogMeta.exams;
    return catalogMeta.exams.filter((e) => e.sectionId === selectedSectionId);
  }, [catalogMeta.exams, selectedSectionId]);

  // Debounce text input locally (0 Firestore ops)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(rawQuery.trim());
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  // Local-only visual fingerprinting helper (never calls Firestore server)
  const runLocalVisualIndexing = useCallback(
    async (targetRecords: IndexedQuestionRecord[], forceRebuild = false): Promise<VisualIndexStats> => {
      indexAbortRef.current?.abort();
      const controller = new AbortController();
      indexAbortRef.current = controller;

      isIndexingRef.current = true;
      setIsIndexing(true);
      setIndexProgress({ done: 0, total: 0 });
      try {
        const stats = await indexLocalQuestionImages(targetRecords, {
          forceRebuild,
          signal: controller.signal,
          onProgress: (p) => {
            setIndexStats({
              totalItems: p.totalItems,
              totalExams: p.totalExams,
              totalQuestions: p.totalQuestions,
              questionsWithText: p.questionsWithText,
              imageOnlyQuestions: p.imageOnlyQuestions,
              totalMediaItems: p.totalMediaItems,
              totalWithImages: p.totalWithImages,
              indexedImages: p.indexedImages,
              corsBlockedImages: p.corsBlockedImages,
              uncachedPacks: p.uncachedPacks,
              failedImages: p.failedImages,
              cacheVersionKey: p.cacheVersionKey,
            });
            setIndexProgress({ done: p.done, total: p.total });
          },
        });
        setIndexStats(stats);
        return stats;
      } finally {
        if (indexAbortRef.current === controller) {
          isIndexingRef.current = false;
          setIsIndexing(false);
          setIndexProgress(null);
        }
      }
    },
    []
  );

  // Sync saved IndexedDB fingerprints and auto-index newly cached local images once per catalog version
  useEffect(() => {
    let active = true;
    void preloadVisualFingerprintsFromIdb().then(() => {
      if (!active) return;
      const snapshot = getVisualIndexStatsSnapshot(records);
      setIndexStats(snapshot);
      const stateKey = `${catalogVersionTick}:${records.length}:${snapshot.totalWithImages}`;
      if (
        snapshot.indexedImages < snapshot.totalWithImages &&
        !isIndexingRef.current &&
        lastAutoIndexedKeyRef.current !== stateKey
      ) {
        lastAutoIndexedKeyRef.current = stateKey;
        void runLocalVisualIndexing(records, false);
      }
    });
    return () => {
      active = false;
    };
  }, [records, catalogVersionTick, runLocalVisualIndexing]);

  // Abort any running indexing/OCR loop cleanly on unmount
  useEffect(() => {
    return () => {
      indexAbortRef.current?.abort();
      ocrCancelRef.current = true;
      void terminateOcrWorker();
    };
  }, []);

  // On-demand local OCR batch runner with pause/resume (0 Firestore ops)
  const handleStartOrResumeOcr = useCallback(
    async (forceRebuild = false) => {
      if (ocrImageTargets.length === 0) return;
      ocrPauseRef.current = false;
      ocrCancelRef.current = false;

      let lastSyncedDone = -1;
      await runLocalOcrBatch({
        items: ocrImageTargets,
        loadReadableImg: loadReadableImageElement,
        forceRebuild,
        shouldPause: () => ocrPauseRef.current,
        shouldCancel: () => ocrCancelRef.current,
        onProgress: (snap) => {
          setOcrProgress(snap);
          // Refresh search index immediately on EVERY completed image so results appear live during indexing
          if (
            snap.status === 'completed' ||
            snap.status === 'paused' ||
            snap.status === 'error' ||
            snap.done !== lastSyncedDone
          ) {
            lastSyncedDone = snap.done;
            setOcrVersionTick((v) => v + 1);
          }
        },
      });
    },
    [ocrImageTargets]
  );

  const handlePauseOcr = useCallback(() => {
    ocrPauseRef.current = true;
  }, []);

  const handleClearOcrCache = useCallback(async () => {
    ocrCancelRef.current = true;
    await clearAllOcrCache();
    setOcrProgress(EMPTY_OCR_PROGRESS);
    setOcrVersionTick((v) => v + 1);
  }, []);

  // Close lightbox on Escape key
  useEffect(() => {
    if (!zoomedResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedResult(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedResult]);

  // Run visual comparison + optional OCR fusion for cropped screenshots (always exact match #1 first)
  const runImageMatch = useCallback(
    async (dataUrl: string, overrideRecords?: IndexedQuestionRecord[]) => {
      const matchId = activeImageMatchIdRef.current + 1;
      activeImageMatchIdRef.current = matchId;

      const targetRecords = overrideRecords ?? buildFreshRecords();
      setIsMatchingImage(true);
      setIsQueryOcrRunning(false);
      setQueryOcrPreview('');
      setHasRunImageSearch(false);
      setImageNotice('');
      try {
        // Ensure any newly cached local images are fingerprinted first (0 Firestore server reads)
        const preStats = getVisualIndexStatsSnapshot(targetRecords);
        if (preStats.indexedImages === 0 && preStats.totalWithImages > 0 && !isIndexingRef.current) {
          await runLocalVisualIndexing(targetRecords, false);
        }
        const res = await searchQuestionsByImageDataUrl(dataUrl, targetRecords, {
          sectionId: selectedSectionId,
          examId: selectedExamId,
          topK: 12,
        });
        if (activeImageMatchIdRef.current !== matchId) return;

        setImageResults(res.results);
        setDiagnosticImageResults(res.topDiagnosticResults);
        setImageComparedCount(res.comparedCount);
        setImageTotalIndexedCount(res.totalIndexedCount);
        setImageBestScore(res.bestScore);
        setImageBestDistance(res.bestDistance);
        setHasRunImageSearch(true);
        setShowSectionGallery(false);

        const hasExactVisualMatch = res.results.some((r) => Boolean(r.exactMatchMethod));
        const hasAnyCachedOcr = targetRecords.some((r) => r.normalizedOcr.length > 0);

        if (res.comparedCount === 0 && !hasAnyCachedOcr) {
          if (selectedSectionId !== 'all' || selectedExamId !== 'all') {
            setImageNotice(
              'لا توجد صور مفهرسة محلياً ضمن هذا الفلتر حالياً. اضغط «مقارنة مع جميع الأقسام» للبحث في كل الصور المفهرسة.'
            );
          } else if (res.corsBlockedCount > 0) {
            setImageNotice(
              `تعذّر قراءة ${res.corsBlockedCount} صورة بسبب CORS، لذلك لم تتوفر صور كافية للمقارنة في المتصفح.`
            );
          } else if (res.uncachedPacks > 0) {
            setImageNotice(
              'صور الاختبارات لم تُحفظ محلياً على هذا الجهاز بعد؛ افتح الاختبار مرة واحدة لتُخزّن صوره محلياً وتظهر فوراً في البحث بالصورة.'
            );
          } else {
            setImageNotice(
              'تعذّر قراءة بصمة الصورة المرفوعة أو لا توجد صور محلية جاهزة للمقارنة. اضغط «تحديث الفهرس» ثم أعد المحاولة.'
            );
          }
          return;
        }

        // Layer 2: Gemini Smart OCR extraction + fuzzy Arabic/numbers matching (with local Tesseract fallback)
        if (!hasExactVisualMatch) {
          setIsQueryOcrRunning(true);
          setImageNotice(
            res.results.length === 0
              ? 'جاري استخراج نص السؤال والأرقام من الصورة بدقة عبر الذكاء الاصطناعي لمطابقتها...'
              : 'جاري قراءة نص الصورة لتحسين ترتيب النتائج ونسب التطابق...'
          );

          let geminiOcr: GeminiQuestionOcrResult | null = null;
          let fallbackExtractedText = '';

          try {
            const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
            geminiOcr = await extractQuestionOcrViaGemini({
              dataUrl,
              mimeType: mimeMatch?.[1] || 'image/jpeg',
            });
          } catch {
            // Graceful fallback to local OCR if rate-limited or offline and cached OCR exists
            if (hasAnyCachedOcr) {
              fallbackExtractedText = await extractOcrTextFromQueryImage(
                dataUrl,
                loadReadableImageElement,
                { timeoutMs: 3500 }
              );
            }
          }

          if (activeImageMatchIdRef.current !== matchId) return;
          setIsQueryOcrRunning(false);

          const extractedPreview = geminiOcr?.questionText || geminiOcr?.combinedText || fallbackExtractedText;
          if (extractedPreview) {
            setQueryOcrPreview(extractedPreview.slice(0, 140));
          }

          const mergedMap = new Map<string, QuestionSearchResult>();
          for (const vr of res.results) {
            mergedMap.set(vr.record.key, vr);
          }

          if (geminiOcr && (geminiOcr.questionText || geminiOcr.keywords.length > 0 || geminiOcr.numbers.length > 0)) {
            const ocrMatches = matchRecordsByGeminiOcr(geminiOcr, targetRecords, {
              sectionId: selectedSectionId,
              examId: selectedExamId,
              topK: 12,
            });
            for (const om of ocrMatches) {
              const existing = mergedMap.get(om.record.key);
              if (!existing) {
                mergedMap.set(om.record.key, om);
              } else {
                const combinedScore = Math.min(99, Math.max(existing.score, om.score) + 4);
                mergedMap.set(om.record.key, {
                  ...existing,
                  score: combinedScore,
                  rankScore: Math.max(existing.rankScore, om.rankScore) + 12,
                  confidence:
                    combinedScore >= 88
                      ? 'exact'
                      : combinedScore >= 65
                      ? 'strong'
                      : existing.confidence,
                  matchLabel: combinedScore >= 88 ? 'تطابق بصري ونصي مؤكد' : existing.matchLabel,
                  matchReason: `${om.matchReason} · ${existing.matchReason}`,
                  ocrSnippet: om.ocrSnippet || existing.ocrSnippet,
                });
              }
            }
          } else if (fallbackExtractedText && hasAnyCachedOcr) {
            const fused = await searchQuestionsByImageDataUrl(dataUrl, targetRecords, {
              sectionId: selectedSectionId,
              examId: selectedExamId,
              queryOcrText: fallbackExtractedText,
              topK: 12,
            });
            if (activeImageMatchIdRef.current !== matchId) return;
            for (const fr of fused.results) {
              const existing = mergedMap.get(fr.record.key);
              if (!existing || fr.rankScore > existing.rankScore) {
                mergedMap.set(fr.record.key, fr);
              }
            }
          }

          const finalResults = Array.from(mergedMap.values())
            .sort((a, b) => b.rankScore - a.rankScore)
            .slice(0, 12);

          if (finalResults.length > 0) {
            setImageResults(finalResults);
            setDiagnosticImageResults([]);
            setImageBestScore(finalResults[0].score);
            setImageNotice(
              geminiOcr
                ? 'تم دمج قراءة النص والأرقام بالذكاء الاصطناعي مع المطابقة البصرية للحصول على أدق نتيجة.'
                : 'تم دمج المطابقة البصرية مع النص المستخرج لرفع دقة الترتيب.'
            );
            return;
          }

          if (extractedPreview) {
            setImageNotice(
              'لم نجد تطابقاً مؤكداً داخل المنصة — يمكنك الضغط على «اشرح الصورة مباشرة عبر رعد AI» للحصول على حل فوري.'
            );
            return;
          }
        }

        if (res.results.length === 0) {
          setImageNotice(
            `تمت مقارنة صورتك مع ${res.comparedCount} من أصل ${res.totalIndexedCount} صورة مفهرسة — لم توجد مطابقة واضحة (أعلى تشابه فعلي: ${res.bestScore}%). يمكنك شرح الصورة مباشرة عبر رعد AI.`
          );
        }
      } catch {
        setImageResults([]);
        setDiagnosticImageResults([]);
        setImageComparedCount(0);
        setImageBestScore(0);
        setImageBestDistance(null);
        setHasRunImageSearch(true);
        setImageNotice('تعذّر تحليل الصورة المرفوعة، جرّب اختيار صورة أخرى بصيغة PNG أو JPG.');
      } finally {
        if (activeImageMatchIdRef.current === matchId) {
          setIsMatchingImage(false);
          setIsQueryOcrRunning(false);
        }
      }
    },
    [buildFreshRecords, selectedSectionId, selectedExamId, runLocalVisualIndexing]
  );

  // Re-run image matching if user changes the section/exam filter while an image is loaded
  useEffect(() => {
    if (activeTab === 'image' && queryImageUrl && hasRunImageSearch) {
      void runImageMatch(queryImageUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSectionId, selectedExamId]);

  const handleImageFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        setImageNotice('يرجى اختيار ملف صورة صالح (PNG / JPG / WebP).');
        return;
      }
      setImageNotice('');
      setActiveTab('image');
      setQueryImageName(file.name || 'صورة ملصقة');
      try {
        const compressed = await compressImageForAi(file);
        setCompressedQueryImage(compressed);
        setQueryImageUrl(compressed.dataUrl);
        void runImageMatch(compressed.dataUrl);
      } catch {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          if (!result) return;
          setCompressedQueryImage({
            dataUrl: result,
            mimeType: file.type || 'image/jpeg',
            label: file.name || 'صورة السؤال',
            contentHash: `${file.name}_${file.size}_${file.lastModified}`,
          });
          setQueryImageUrl(result);
          void runImageMatch(result);
        };
        reader.onerror = () => {
          setImageNotice('تعذّرت قراءة ملف الصورة، حاول مجدداً.');
        };
        reader.readAsDataURL(file);
      }
    },
    [runImageMatch]
  );

  // Global paste handler (Ctrl+V / Paste) while this view is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleImageFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageFile]);

  const handleClipboardPasteButton = async () => {
    setImageNotice('');
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
        setImageNotice('اضغط Ctrl+V (أو لصق من لوحة المفاتيح) مباشرة بعد نسخ الصورة.');
        return;
      }
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          handleImageFile(new File([blob], 'clipboard-image.png', { type: imageType }));
          return;
        }
      }
      setImageNotice('لا توجد صورة في الحافظة حالياً. انسخ صورة السؤال ثم اضغط Ctrl+V.');
    } catch {
      setImageNotice('تعذّر الوصول للحافظة تلقائياً؛ يمكنك لصق الصورة مباشرة بالضغط على Ctrl+V.');
    }
  };

  const handleClearQueryImage = () => {
    activeImageMatchIdRef.current += 1;
    setIsQueryOcrRunning(false);
    setQueryOcrPreview('');
    setQueryImageUrl(null);
    setCompressedQueryImage(null);
    setQueryImageName('');
    setImageResults([]);
    setDiagnosticImageResults([]);
    setImageComparedCount(0);
    setImageTotalIndexedCount(0);
    setImageBestScore(0);
    setImageBestDistance(null);
    setHasRunImageSearch(false);
    setImageNotice('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleExplainUploadedImageWithRaadAi = useCallback(() => {
    if (!queryImageUrl) return;
    const payload =
      compressedQueryImage ?? {
        dataUrl: queryImageUrl,
        mimeType: queryImageUrl.match(/^data:([^;]+);base64,/)?.[1] || 'image/jpeg',
        label: queryImageName || 'صورة السؤال',
        contentHash: `img_${Date.now()}`,
      };
    openRaadAiWidget({
      initialImage: payload,
      initialPrompt: 'اشرح هذه المسألة خطوة بخطوة',
    });
  }, [compressedQueryImage, queryImageName, queryImageUrl]);

  const handleManualRefreshIndex = async () => {
    setImageNotice('');
    const cached = await hydrateCatalogFromFirestoreCacheLocalOnly();
    if (cached) {
      setOfflineCatalog(cached);
    }
    setCatalogVersionTick((c) => c + 1);
    const freshRecords = buildFreshRecords(cached ?? offlineCatalog);
    lastAutoIndexedKeyRef.current = '';
    const stats = await runLocalVisualIndexing(freshRecords, true);
    if (queryImageUrl) {
      await runImageMatch(queryImageUrl, freshRecords);
    } else if (stats.indexedImages > 0 || stats.totalQuestions > 0) {
      setImageNotice(
        `تم تحديث الفهرس المحلي بنجاح: ${stats.totalQuestions} سؤال و ${stats.indexedImages} صورة جاهزة للمطابقة الفورية.`
      );
    }
  };

  // Client-side instant text search results
  const textResults = useMemo(() => {
    if (!debouncedQuery) return [];
    return searchQuestionsByText(debouncedQuery, records, {
      sectionId: selectedSectionId,
      examId: selectedExamId,
      maxResults: 60,
    });
  }, [debouncedQuery, records, selectedSectionId, selectedExamId]);

  const scopeBreakdown = useMemo(
    () => getCatalogScopeBreakdown(records, selectedSectionId, selectedExamId),
    [records, selectedSectionId, selectedExamId]
  );

  // Gallery mode: browse every question image in the currently selected section/exam
  const sectionGalleryResults = useMemo<QuestionSearchResult[]>(() => {
    if (!showSectionGallery) return [];
    return records
      .filter((r) => {
        if (!r.imageUrl) return false;
        if (selectedSectionId !== 'all' && r.sectionId !== selectedSectionId) return false;
        if (selectedExamId !== 'all' && r.examId !== selectedExamId) return false;
        return true;
      })
      .map((rec) => ({
        record: rec,
        score: 100,
        rankScore: 1,
        matchType: 'image' as const,
        matchLabel: 'عرض كل صور القسم',
        matchReason: `السؤال ${rec.questionNumber} من ${rec.examTitle}`,
      }));
  }, [showSectionGallery, records, selectedSectionId, selectedExamId]);

  // Hide very weak visual matches so students only see real high-confidence or similar-diagram hits
  const activeResults = showSectionGallery
    ? sectionGalleryResults
    : activeTab === 'text'
    ? textResults
    : imageResults;

  const showNoMatchState =
    !showSectionGallery &&
    (activeTab === 'text'
      ? debouncedQuery.length > 0 && textResults.length === 0
      : hasRunImageSearch && !isMatchingImage && imageResults.length === 0);

  // Live summary counts calculated directly from current unified index (zero stale zero-frames)
  const liveQuestionCount = useMemo(
    () => records.filter((r) => r.kind === 'exam_question').length,
    [records]
  );
  const liveQuestionsWithText = useMemo(
    () => records.filter((r) => r.kind === 'exam_question' && r.normalizedQuestion.length > 0).length,
    [records]
  );
  const liveImageOnlyQuestions = useMemo(
    () =>
      records.filter(
        (r) => r.kind === 'exam_question' && r.normalizedQuestion.length === 0 && Boolean(r.imageUrl)
      ).length,
    [records]
  );
  const liveExamCount = useMemo(
    () =>
      new Set(
        records
          .filter((r) => r.kind === 'exam_question' || r.kind === 'exam')
          .map((r) => r.examId)
      ).size,
    [records]
  );
  const liveMediaCount = useMemo(
    () => records.filter((r) => r.kind === 'file' || r.kind === 'video').length,
    [records]
  );
  const liveWithImagesCount = useMemo(
    () => records.filter((r) => Boolean(r.imageUrl)).length,
    [records]
  );

  // Theme tokens matching the Obsidian & Champagne Gold identity
  const shellPanel = isDarkMode
    ? 'bg-[#111318] border-[#D4AF37]/18 text-[#F8F5EE]'
    : 'bg-white border-stone-200 text-stone-900 shadow-sm';
  const surfaceElevated = isDarkMode
    ? 'bg-[#171A21] border-[#D4AF37]/15 text-[#F4EFE6]'
    : 'bg-[#FAF8F4] border-stone-200 text-stone-900';
  const mutedCopy = isDarkMode ? 'text-[#A6A095]' : 'text-stone-600';
  const goldText = isDarkMode ? 'text-[#E2C15A]' : 'text-[#8F6B12]';
  const goldButton = isDarkMode
    ? 'bg-[#D4AF37] hover:bg-[#E2C15A] text-[#0A0B0E]'
    : 'bg-[#9A7418] hover:bg-[#826112] text-white';

  const progressPct =
    indexProgress && indexProgress.total > 0
      ? Math.min(100, Math.round((indexProgress.done / indexProgress.total) * 100))
      : 0;

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-8">
      {/* Control Workspace */}
      <section className={`rounded-3xl border p-5 sm:p-7 space-y-5 ${shellPanel}`}>
        {/* Prominent Unified Index Counter Banner */}
        <div
          className={`rounded-2xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${surfaceElevated}`}
        >
          <div className="space-y-0.5 min-w-0">
            <p className={`text-sm font-black ${isDarkMode ? 'text-[#F8F5EE]' : 'text-stone-950'}`}>
              تمت فهرسة{' '}
              <span className={`tabular-nums ${goldText}`}>{liveQuestionCount}</span> سؤال
              <span aria-hidden="true" className="mx-1.5 opacity-40">
                ·
              </span>
              تمت فهرسة{' '}
              <span className={`tabular-nums ${goldText}`}>{indexStats.indexedImages}</span> صورة
              فعلياً
              <span aria-hidden="true" className="mx-1.5 opacity-40">
                /
              </span>
              تعذّر قراءة{' '}
              <span
                className={`tabular-nums ${
                  indexStats.corsBlockedImages > 0
                    ? isDarkMode
                      ? 'text-amber-400'
                      : 'text-amber-700'
                    : goldText
                }`}
              >
                {indexStats.corsBlockedImages}
              </span>{' '}
              صورة بسبب CORS
            </p>
            <p className={`text-[11px] font-semibold tabular-nums ${mutedCopy}`}>
              {liveExamCount} اختبار
              <span aria-hidden="true" className="mx-1.5 opacity-50">
                ·
              </span>
              {liveMediaCount} ملف وفيديو
              <span aria-hidden="true" className="mx-1.5 opacity-50">
                ·
              </span>
              {liveWithImagesCount} صورة متاحة
              <span aria-hidden="true" className="mx-1.5 opacity-50">
                ·
              </span>
              {liveQuestionsWithText} بنص مكتوب / {liveImageOnlyQuestions} صورة فقط
              {indexStats.cacheVersionKey && (
                <>
                  <span aria-hidden="true" className="mx-1.5 opacity-50">
                    ·
                  </span>
                  <span dir="ltr">{indexStats.cacheVersionKey}</span>
                </>
              )}
              {indexStats.uncachedPacks > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 opacity-50">
                    ·
                  </span>
                  <span>{indexStats.uncachedPacks} حزمة صور لم تُحفظ محلياً بعد</span>
                </>
              )}
              {indexStats.failedImages > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 opacity-50">
                    ·
                  </span>
                  <span>{indexStats.failedImages} صورة تالفة أو فارغة</span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={handleManualRefreshIndex}
            disabled={isIndexing}
            className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isDarkMode
                ? 'bg-[#111318] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                : 'bg-white border-stone-300 text-[#826112] hover:bg-stone-100'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isIndexing ? 'animate-spin' : ''}`} />
            <span>{isIndexing ? 'جاري الفهرسة...' : 'تحديث الفهرس'}</span>
          </button>
        </div>

        {/* Slim Non-Blocking OCR Inline Control (works silently in background, never blocks typing/search) */}
        {ocrImageTargets.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className={`text-[11px] font-semibold flex items-center gap-1.5 min-w-0 ${mutedCopy}`}>
              <FileSearch className={`w-3.5 h-3.5 shrink-0 ${goldText}`} />
              <span className="truncate">
                {ocrProgress.status === 'running' || ocrProgress.status === 'initializing'
                  ? `قراءة النصوص بالخلفية: ${ocrProgress.done}/${ocrImageTargets.length} (البحث متاح فوراً)`
                  : ocrProgress.status === 'error'
                  ? ocrProgress.errorMessage
                  : ocrCacheStats.okCount > 0
                  ? `نصوص جاهزة من الصور: ${ocrCacheStats.okCount}/${ocrImageTargets.length}${
                      staticJsonReadyRef.current ? ' (فهرس ثابت فوري)' : ''
                    }${ocrCacheStats.unreadCount > 0 ? ` · ${ocrCacheStats.unreadCount} لم تُقرأ بعد` : ''}`
                  : `فهرسة نصوص الصور بالخلفية متاحة (640px · 3.5ث/صورة) دون تعطيل البحث`}
              </span>
            </p>

            <div className="flex items-center gap-1.5 shrink-0">
              {ocrProgress.status === 'running' || ocrProgress.status === 'initializing' ? (
                <button
                  type="button"
                  onClick={handlePauseOcr}
                  className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    isDarkMode
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
                      : 'bg-amber-50 border-amber-400 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <Pause className="w-3 h-3 shrink-0" />
                  <span>إيقاف القراءة</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartOrResumeOcr(false)}
                  className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                      : 'bg-white border-stone-300 text-[#826112] hover:bg-stone-100'
                  }`}
                >
                  <Play className="w-3 h-3 shrink-0" />
                  <span>
                    {ocrProgress.status === 'paused' ||
                    (ocrCacheStats.totalCached > 0 &&
                      ocrCacheStats.totalCached < ocrImageTargets.length)
                      ? 'استئناف القراءة'
                      : 'فهرسة كل النصوص'}
                  </span>
                </button>
              )}

              {ocrCacheStats.totalCached > 0 &&
                ocrProgress.status !== 'running' &&
                ocrProgress.status !== 'initializing' && (
                  <button
                    type="button"
                    onClick={() => void handleClearOcrCache()}
                    title="مسح كاش النصوص لإعادة القراءة"
                    className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-bold flex items-center transition-colors cursor-pointer ${
                      isDarkMode
                        ? 'bg-[#111318] border-white/10 text-[#A6A095] hover:text-rose-300 hover:border-rose-400/35'
                        : 'bg-white border-stone-200 text-stone-500 hover:text-rose-700 hover:border-rose-300'
                    }`}
                  >
                    <Trash2 className="w-3 h-3 shrink-0" />
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Top Row: Segmented Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="طريقة البحث عن الأسئلة"
            className={`inline-flex items-center p-1 rounded-2xl border self-start ${
              isDarkMode ? 'bg-[#0A0B0E] border-[#D4AF37]/18' : 'bg-stone-100 border-stone-200'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'text'}
              onClick={() => setActiveTab('text')}
              className={`min-h-[40px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'text'
                  ? goldButton
                  : isDarkMode
                  ? 'text-[#C8C1B4] hover:text-[#F8F5EE]'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>البحث بالكتابة</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'image'}
              onClick={() => setActiveTab('image')}
              className={`min-h-[40px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'image'
                  ? goldButton
                  : isDarkMode
                  ? 'text-[#C8C1B4] hover:text-[#F8F5EE]'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>البحث بالصورة</span>
            </button>
          </div>
        </div>

        {/* Thin Local Indexing Progress Bar */}
        {isIndexing && indexProgress && indexProgress.total > 0 && (
          <div className="space-y-1.5">
            <div className={`flex items-center justify-between text-[11px] font-bold tabular-nums ${mutedCopy}`}>
              <span>جاري بناء بصمات الصور محلياً على جهازك</span>
              <span dir="ltr">
                {indexProgress.done} / {indexProgress.total} ({progressPct}%)
              </span>
            </div>
            <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDarkMode ? 'bg-white/[0.08]' : 'bg-stone-200'}`}>
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isDarkMode ? 'bg-[#D4AF37]' : 'bg-[#9A7418]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Quick Filters: Section Pills + Exam Select + Browse All Images */}
        <div className="space-y-3">
          {availableSections.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedSectionId('all');
                  setSelectedExamId('all');
                }}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSectionId === 'all'
                    ? isDarkMode
                      ? 'bg-[#D4AF37]/16 border-[#D4AF37]/50 text-[#E2C15A]'
                      : 'bg-amber-50 border-amber-400 text-[#826112]'
                    : isDarkMode
                    ? 'bg-[#0A0B0E]/60 border-white/10 text-[#C8C1B4] hover:text-white'
                    : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                }`}
              >
                جميع الأقسام
              </button>
              {availableSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setSelectedSectionId(sec.id);
                    setSelectedExamId('all');
                  }}
                  className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedSectionId === sec.id
                      ? isDarkMode
                        ? 'bg-[#D4AF37]/16 border-[#D4AF37]/50 text-[#E2C15A]'
                        : 'bg-amber-50 border-amber-400 text-[#826112]'
                      : isDarkMode
                      ? 'bg-[#0A0B0E]/60 border-white/10 text-[#C8C1B4] hover:text-white'
                      : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {sec.title}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {availableExams.length > 0 && (
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                aria-label="تصفية حسب الاختبار"
                className={`min-h-[40px] flex-1 px-3.5 rounded-xl border text-xs font-bold outline-none transition-colors cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#0A0B0E] border-[#D4AF37]/22 text-[#F4EFE6] focus:border-[#D4AF37]'
                    : 'bg-[#FAF8F4] border-stone-300 text-stone-900 focus:border-[#9A7418]'
                }`}
              >
                <option value="all">جميع الاختبارات ({availableExams.length})</option>
                {availableExams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.imageCount > 0 ? `${ex.imageCount} صورة` : `${ex.questionCount} سؤال`})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowSectionGallery((prev) => !prev)}
              className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showSectionGallery
                  ? goldButton + ' border-transparent'
                  : isDarkMode
                  ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                  : 'bg-white border-stone-300 text-[#826112] hover:bg-stone-100'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{showSectionGallery ? 'إخفاء معرض الصور' : 'عرض كل صور القسم'}</span>
            </button>
          </div>
        </div>

        {/* TAB 1: TEXT SEARCH */}
        {activeTab === 'text' && (
          <div className="space-y-3">
            <div className="relative">
              <Search
                className={`w-5 h-5 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none ${
                  isDarkMode ? 'text-[#D4AF37]' : 'text-[#9A7418]'
                }`}
              />
              <input
                type="text"
                value={rawQuery}
                onChange={(e) => {
                  setRawQuery(e.target.value);
                  if (showSectionGallery) setShowSectionGallery(false);
                }}
                placeholder="ابحث بنص السؤال، رقم السؤال، اسم الاختبار، القسم، الملف، أو اسم الصورة..."
                aria-label="ابحث عن سؤال"
                className={`w-full min-h-[52px] pr-12 pl-12 rounded-2xl border text-sm sm:text-base font-medium outline-none transition-colors ${
                  isDarkMode
                    ? 'bg-[#0A0B0E] border-[#D4AF37]/25 text-[#F8F5EE] placeholder:text-[#7C766C] focus:border-[#D4AF37]'
                    : 'bg-[#FAF8F4] border-stone-300 text-stone-950 placeholder:text-stone-400 focus:border-[#9A7418]'
                }`}
              />
              {rawQuery && (
                <button
                  type="button"
                  onClick={() => setRawQuery('')}
                  aria-label="مسح البحث"
                  className={`absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    isDarkMode
                      ? 'text-[#A6A095] hover:text-white hover:bg-white/10'
                      : 'text-stone-500 hover:text-stone-900 hover:bg-stone-200'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Instant Real Suggestions pulled strictly from the live local catalog */}
            {!rawQuery && catalogMeta.suggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`text-[11px] font-bold ml-1 ${mutedCopy}`}>اقتراحات سريعة:</span>
                {catalogMeta.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setRawQuery(suggestion);
                      setShowSectionGallery(false);
                    }}
                    className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      isDarkMode
                        ? 'bg-[#171A21] border-white/10 text-[#E2C15A] hover:border-[#D4AF37]/40'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:border-[#9A7418]/50'
                    }`}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            <p className={`text-xs leading-relaxed ${mutedCopy}`}>
              يدعم البحث تطبيع الحروف العربية تلقائياً (أ/إ/آ، ة/ه، ى/ي)، حذف التشكيل و«ال» التعريف، والبحث في نص السؤال ورقمه واسم الاختبار والقسم واسم الصورة/الملف.
            </p>
          </div>
        )}

        {/* TAB 2: IMAGE SEARCH */}
        {activeTab === 'image' && (
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleImageFile(e.target.files?.[0])}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleImageFile(e.target.files?.[0])}
            />

            {!queryImageUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleImageFile(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-2xl border border-dashed p-6 sm:p-9 text-center space-y-5 transition-colors ${
                  isDragging
                    ? isDarkMode
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                      : 'border-[#9A7418] bg-amber-50'
                    : isDarkMode
                    ? 'border-[#D4AF37]/30 bg-[#0A0B0E]/70'
                    : 'border-stone-300 bg-[#FAF8F4]'
                }`}
              >
                <div
                  className={`w-14 h-14 mx-auto rounded-2xl border flex items-center justify-center ${
                    isDarkMode
                      ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A]'
                      : 'bg-white border-stone-200 text-[#9A7418]'
                  }`}
                >
                  <Upload className="w-6 h-6" />
                </div>

                <div className="space-y-1.5 max-w-md mx-auto">
                  <h4 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-[#F8F5EE]' : 'text-stone-950'}`}>
                    ارفع صورة السؤال أو الصقها مباشرة
                  </h4>
                  <p className={`text-xs leading-relaxed ${mutedCopy}`}>
                    اسحب الصورة هنا أو اضغط Ctrl+V للصق لقطة شاشة. تُعرض فقط النتائج ذات التشابه البصري الحقيقي مرتبةً من أقل مسافة فرق إلى الأعلى.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${goldButton}`}
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>رفع صورة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isDarkMode
                        ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#F4EFE6] hover:bg-[#1E222B]'
                        : 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100'
                    }`}
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>التقاط بالكاميرا</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClipboardPasteButton}
                    className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isDarkMode
                        ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                        : 'bg-white border-stone-300 text-[#826112] hover:bg-stone-100'
                    }`}
                  >
                    <ClipboardPaste className="w-4 h-4 shrink-0" />
                    <span>لصق من الحافظة</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row items-center gap-5 ${surfaceElevated}`}>
                <div
                  className={`w-full md:w-64 h-44 rounded-xl overflow-hidden border flex items-center justify-center shrink-0 ${
                    isDarkMode ? 'bg-[#0A0B0E] border-[#D4AF37]/20' : 'bg-white border-stone-200'
                  }`}
                >
                  <img
                    src={queryImageUrl}
                    alt="معاينة الصورة المرفوعة"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="flex-1 w-full space-y-3 text-right">
                  <div className="space-y-1">
                    <div className={`text-sm font-black ${isDarkMode ? 'text-[#F8F5EE]' : 'text-stone-950'}`}>
                      {isMatchingImage
                        ? 'جاري مقارنة الصورة بصور المنصة المفهرسة...'
                        : hasRunImageSearch
                        ? imageResults.length > 0
                          ? `تم العثور على ${imageResults.length} صورة مطابقة`
                          : 'لا توجد صورة مطابقة بوضوح'
                        : 'الصورة جاهزة للمطابقة'}
                    </div>
                    <p className={`text-xs truncate ${mutedCopy}`}>
                      {queryImageName || 'صورة السؤال المرفوعة'}
                      <span aria-hidden="true" className="mx-1.5 opacity-50">
                        ·
                      </span>
                      مطابقة بصرية محلية متعددة المعايير (بصمة الحواف والإضاءة والشبكة)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${goldButton}`}
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>استبدال الصورة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void runImageMatch(queryImageUrl)}
                      disabled={isMatchingImage}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        isDarkMode
                          ? 'bg-[#111318] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                          : 'bg-white border-stone-300 text-[#826112] hover:bg-stone-100'
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isMatchingImage ? 'animate-spin' : ''}`} />
                      <span>إعادة الفحص</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearQueryImage}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isDarkMode
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                          : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>إزالة</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExplainUploadedImageWithRaadAi}
                      className={`min-h-[40px] px-4 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isDarkMode
                          ? 'bg-[#1D4ED8] border-[#38BDF8]/60 text-white hover:bg-[#1E40AF]'
                          : 'bg-[#1D4ED8] border-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                      }`}
                    >
                      <Bot className="w-4 h-4 shrink-0" />
                      <span>اشرح الصورة مباشرة عبر رعد AI</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {(imageNotice || isQueryOcrRunning || queryOcrPreview) && (
              <div className="space-y-1 px-1">
                {imageNotice && (
                  <p
                    role="status"
                    className={`text-xs font-semibold leading-relaxed ${goldText}`}
                  >
                    {imageNotice}
                  </p>
                )}
                {queryOcrPreview && (
                  <p className={`text-[11px] font-medium truncate ${mutedCopy}`}>
                    نص مقروء من صورتك: «{queryOcrPreview}»
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Results Header */}
      {activeResults.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
          <div className="space-y-0.5">
            <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-[#F8F5EE]' : 'text-stone-950'}`}>
              {showSectionGallery
                ? `صور القسم (${activeResults.length})`
                : `النتائج المطابقة (${activeResults.length})`}
            </h3>
            {activeTab === 'image' && imageComparedCount > 0 && (
              <p className={`text-[11px] font-semibold tabular-nums ${mutedCopy}`}>
                تمت مقارنة صورتك مع {imageComparedCount} من أصل {imageTotalIndexedCount || indexStats.indexedImages} صورة مفهرسة
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'image' && selectedSectionId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedSectionId('all')}
                className={`min-h-[34px] px-3 rounded-xl border text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A] hover:bg-[#1E222B]'
                    : 'bg-amber-50 border-amber-300 text-[#826112] hover:bg-amber-100'
                }`}
              >
                مقارنة مع كل الأقسام ({indexStats.indexedImages})
              </button>
            )}
            <span className={`text-xs ${mutedCopy}`}>مرتبة من أقل مسافة فرق إلى الأعلى</span>
          </div>
        </div>
      )}

      {/* Results Grid */}
      {activeResults.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {activeResults.map((res) => {
            const { record, score, matchLabel } = res;
            const snippet =
              record.questionText && record.questionText.length > 1
                ? record.questionText.slice(0, 140)
                : '';

            const isExamKind = record.kind === 'exam_question' || record.kind === 'exam';
            const kindLabel =
              record.kind === 'exam_question'
                ? `السؤال ${record.questionNumber}`
                : record.kind === 'exam'
                ? 'اختبار'
                : record.kind === 'file'
                ? 'ملف PDF'
                : 'فيديو شرح';

            const mediaUrl = !isExamKind ? record.exam.url || '' : '';

            return (
              <article
                key={record.key}
                className={`rounded-2xl border overflow-hidden flex flex-col justify-between transition-colors ${
                  isDarkMode
                    ? 'bg-[#111318] border-[#D4AF37]/16 hover:border-[#D4AF37]/40'
                    : 'bg-white border-stone-200 hover:border-[#9A7418]/50 shadow-sm'
                }`}
              >
                <div className="flex flex-col">
                  {/* Image or Type Preview Header */}
                  {record.imageUrl ? (
                    <div
                      className={`relative h-52 w-full border-b flex items-center justify-center overflow-hidden ${
                        isDarkMode ? 'bg-[#0A0B0E] border-[#D4AF37]/12' : 'bg-[#FAF8F4] border-stone-100'
                      }`}
                    >
                      <ExamQuestionImage
                        src={record.imageUrl}
                        alt={`صورة السؤال ${record.questionNumber} من ${record.examTitle}`}
                        loading="lazy"
                        className="max-h-full max-w-full object-contain p-2"
                      />
                    </div>
                  ) : (
                    <div
                      className={`h-32 w-full border-b px-4 flex flex-col items-center justify-center text-center gap-1.5 ${
                        isDarkMode ? 'bg-[#0A0B0E] border-[#D4AF37]/12 text-[#A6A095]' : 'bg-[#FAF8F4] border-stone-100 text-stone-500'
                      }`}
                    >
                      {record.kind === 'file' ? (
                        <>
                          <FileText className="w-6 h-6 opacity-75" />
                          <span className="text-xs font-semibold">ملف PDF تعليمي</span>
                        </>
                      ) : record.kind === 'video' ? (
                        <>
                          <PlayCircle className="w-6 h-6 opacity-75" />
                          <span className="text-xs font-semibold">فيديو شرح</span>
                        </>
                      ) : record.kind === 'exam' ? (
                        <>
                          <BookOpen className="w-6 h-6 opacity-75" />
                          <span className="text-xs font-semibold">اختبار في المنصة</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-5 h-5 opacity-60" />
                          <span className="text-xs font-semibold">سؤال نصي بدون صورة مرفقة</span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Clean Unboxed Metadata & Content */}
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className={`text-[11px] font-semibold flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${mutedCopy}`}>
                      <span>{record.sectionTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{record.resourceTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{kindLabel}</span>
                    </div>

                    <h4 className={`text-sm sm:text-[15px] font-black leading-snug ${isDarkMode ? 'text-[#F8F5EE]' : 'text-stone-950'}`}>
                      {record.examTitle}
                    </h4>

                    {snippet && (
                      <p className={`text-xs leading-relaxed line-clamp-2 ${mutedCopy}`}>
                        {activeTab === 'text' && debouncedQuery
                          ? renderHighlightedArabicText(snippet, debouncedQuery, isDarkMode)
                          : snippet}
                      </p>
                    )}

                    {res.ocrSnippet && (
                      <p
                        className={`text-[11px] leading-relaxed line-clamp-2 rounded-lg border px-2.5 py-1.5 ${
                          isDarkMode
                            ? 'bg-[#0A0B0E]/80 border-[#D4AF37]/15 text-[#D8D1C4]'
                            : 'bg-amber-50/60 border-amber-200/80 text-stone-700'
                        }`}
                      >
                        <span className={`font-black ml-1 ${goldText}`}>من الصورة:</span>
                        {activeTab === 'text' && debouncedQuery
                          ? renderHighlightedArabicText(res.ocrSnippet, debouncedQuery, isDarkMode)
                          : res.ocrSnippet}
                      </p>
                    )}

                    {/* Options with Correct Answer Highlighted (when question data is available) */}
                    {record.question && Array.isArray(record.question.options) && record.question.options.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {record.question.options.map((opt, optIdx) => {
                          const isCorrect = optIdx === record.question?.correctOptionIndex;
                          return (
                            <div
                              key={optIdx}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-2 ${
                                isCorrect
                                  ? isDarkMode
                                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                  : isDarkMode
                                  ? 'bg-[#0A0B0E]/60 border-white/10 text-[#C8C2B8]'
                                  : 'bg-stone-50 border-stone-200 text-stone-700'
                              }`}
                            >
                              <span className="leading-snug">{opt}</span>
                              {isCorrect && (
                                <span className="flex items-center gap-1 shrink-0 text-[10px] font-black">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>الصحيحة</span>
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Explanation Preview (when available) */}
                    {record.question?.explanation && (
                      <p
                        className={`text-[11px] leading-relaxed rounded-lg border px-2.5 py-1.5 ${
                          isDarkMode
                            ? 'bg-[#0F1B33]/80 border-[#38BDF8]/25 text-[#DBEAFE]'
                            : 'bg-blue-50/80 border-blue-200 text-slate-800'
                        }`}
                      >
                        <span className={`font-black ml-1 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`}>
                          الشرح:
                        </span>
                        {record.question.explanation}
                      </p>
                    )}

                    {/* Match Score & Confidence Row */}
                    {!showSectionGallery ? (
                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span
                            className={
                              res.confidence === 'exact'
                                ? isDarkMode
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : res.confidence === 'weak'
                                ? isDarkMode
                                  ? 'text-rose-300'
                                  : 'text-rose-700'
                                : goldText
                            }
                          >
                            {matchLabel}
                          </span>
                          <span className={`tabular-nums ${goldText}`} dir="ltr">
                            {score}%
                          </span>
                        </div>
                        <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDarkMode ? 'bg-white/[0.08]' : 'bg-stone-200'}`}>
                          <div
                            className={`h-full rounded-full ${
                              res.confidence === 'exact'
                                ? 'bg-emerald-500'
                                : res.confidence === 'weak'
                                ? 'bg-rose-400/70'
                                : isDarkMode
                                ? 'bg-[#D4AF37]'
                                : 'bg-[#9A7418]'
                            }`}
                            style={{ width: `${Math.max(8, Math.min(100, score))}%` }}
                          />
                        </div>
                        <p className={`text-[11px] font-semibold leading-snug ${mutedCopy}`}>
                          سبب التطابق: {res.matchReason}
                        </p>
                      </div>
                    ) : (
                      <p className={`text-[11px] font-semibold leading-snug ${mutedCopy}`}>
                        {res.matchReason}
                      </p>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div
                  className={`px-4 sm:px-5 pb-4 sm:pb-5 pt-2 flex items-center gap-2 ${
                    record.imageUrl && isExamKind && onSelectExam ? 'grid grid-cols-2' : 'flex'
                  }`}
                >
                  {record.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setZoomedResult(res)}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isExamKind && onSelectExam ? '' : 'w-full'
                      } ${
                        isDarkMode
                          ? 'bg-[#171A21] border-[#D4AF37]/22 text-[#F4EFE6] hover:bg-[#1E222B]'
                          : 'bg-stone-50 border-stone-300 text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                      <span>تكبير الصورة</span>
                    </button>
                  )}

                  {isExamKind && onSelectExam ? (
                    <button
                      type="button"
                      onClick={() => onSelectExam(record.exam)}
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        record.imageUrl ? '' : 'w-full'
                      } ${goldButton}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>{record.kind === 'exam' ? 'فتح الاختبار' : 'الانتقال إلى الاختبار'}</span>
                    </button>
                  ) : !isExamKind && mediaUrl ? (
                    <a
                      href={mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-[42px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 w-full ${goldButton}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>{record.kind === 'file' ? 'فتح الملف' : 'فتح الفيديو'}</span>
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Polite Empty / Diagnostic Zero-Match State */}
      {showNoMatchState && (
        <section
          className={`rounded-3xl border px-6 py-12 text-center space-y-3 ${shellPanel}`}
        >
          <div
            className={`w-12 h-12 mx-auto rounded-2xl border flex items-center justify-center ${
              isDarkMode
                ? 'bg-[#171A21] border-[#D4AF37]/25 text-[#E2C15A]'
                : 'bg-stone-50 border-stone-200 text-[#9A7418]'
            }`}
          >
            <Search className="w-5 h-5" />
          </div>
          <p className={`text-sm sm:text-base font-bold max-w-xl mx-auto leading-relaxed ${isDarkMode ? 'text-[#F4EFE6]' : 'text-stone-900'}`}>
            {activeTab === 'image'
              ? NO_IMAGE_MATCH_MESSAGE
              : `تم فحص ${scopeBreakdown.totalItems} عنصراً — 0 تطابق نصي للكلمة «${debouncedQuery}»`}
          </p>
          {activeTab === 'text' ? (
            <div className="space-y-2 max-w-xl mx-auto">
              <p className={`text-xs font-semibold tabular-nums ${mutedCopy}`}>
                {scopeBreakdown.withTextQuestions} سؤال يحتوي على نص مكتوب
                <span aria-hidden="true" className="mx-1.5 opacity-50">
                  ·
                </span>
                {scopeBreakdown.imageOnlyQuestions} سؤال صورة فقط بدون نص
                <span aria-hidden="true" className="mx-1.5 opacity-50">
                  ·
                </span>
                {scopeBreakdown.exams} اختبار
                <span aria-hidden="true" className="mx-1.5 opacity-50">
                  ·
                </span>
                {scopeBreakdown.media} ملف وفيديو
              </p>
              {scopeBreakdown.withTextQuestions === 0 && scopeBreakdown.imageOnlyQuestions > 0 && (
                <p className={`text-xs font-bold leading-relaxed ${goldText}`}>
                  {ocrCacheStats.okCount < ocrImageTargets.length
                    ? 'ملاحظة: أغلب أسئلة هذا الفهرس صور بدون نص مكتوب — اضغط «فهرسة النصوص محلياً» أعلاه لقراءة نصوصها والبحث داخلها بالكتابة، أو استخدم «البحث بالصورة».'
                    : 'لم يُعثر على هذه العبارة داخل النصوص المقروءة من الصور — جرّب كلمة أقصر أو استخدم «البحث بالصورة».'}
                </p>
              )}
              {selectedSectionId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSectionId('all')}
                  className={`mt-2 min-h-[38px] px-4 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#171A21] border-[#D4AF37]/30 text-[#E2C15A] hover:bg-[#1E222B]'
                      : 'bg-amber-50 border-amber-300 text-[#826112] hover:bg-amber-100'
                  }`}
                >
                  البحث في جميع الأقسام ({records.length} عنصر)
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {imageBestScore > 0 && (
                <p className={`text-xs font-semibold tabular-nums ${mutedCopy}`}>
                  أعلى تشابه فعلي تم قياسه: {imageBestScore}%
                  {imageBestDistance !== null ? ` · أقل مسافة فرق dHash: ${imageBestDistance}/64` : ''}
                </p>
              )}
              {queryImageUrl && (
                <button
                  type="button"
                  onClick={handleExplainUploadedImageWithRaadAi}
                  className="mt-2 min-h-[44px] px-5 mx-auto rounded-xl border text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition-colors cursor-pointer bg-[#1D4ED8] border-[#38BDF8]/60 text-white hover:bg-[#1E40AF]"
                >
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>اشرح الصورة مباشرة عبر رعد AI</span>
                </button>
              )}
              {selectedSectionId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSectionId('all')}
                  className={`min-h-[38px] px-4 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#171A21] border-[#D4AF37]/30 text-[#E2C15A] hover:bg-[#1E222B]'
                      : 'bg-amber-50 border-amber-300 text-[#826112] hover:bg-amber-100'
                  }`}
                >
                  مقارنة مع كل صور المنصة ({indexStats.indexedImages})
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Subtle Initial Guidance State */}
      {!showSectionGallery && activeTab === 'text' && !debouncedQuery && (
        <section className={`rounded-3xl border px-6 py-10 text-center space-y-2 ${shellPanel}`}>
          <p className={`text-sm font-bold ${isDarkMode ? 'text-[#F4EFE6]' : 'text-stone-900'}`}>
            اكتب أي كلمة من السؤال أو رقم السؤال أو اسم الاختبار أو القسم أو اضغط «عرض كل صور القسم»
          </p>
          <p className={`text-xs ${mutedCopy}`}>
            يمكنك أيضاً استخدام قائمة الاختبارات أو الاقتراحات السريعة أعلاه للوصول الفوري حتى للأسئلة المصوّرة.
          </p>
        </section>
      )}

      {/* Lightbox Image Zoom Modal */}
      {zoomedResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تكبير صورة السؤال"
          onClick={() => setZoomedResult(null)}
          className="fixed inset-0 z-[70] bg-black/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92vh] rounded-3xl border border-[#D4AF37]/25 bg-[#111318] text-[#F8F5EE] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#D4AF37]/15 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-black truncate">{zoomedResult.record.examTitle}</div>
                <div className="text-[11px] text-[#A6A095] truncate">
                  {zoomedResult.record.sectionTitle} · {zoomedResult.record.resourceTitle} · السؤال {zoomedResult.record.questionNumber} · تطابق {zoomedResult.score}%
                </div>
              </div>
              <button
                type="button"
                onClick={() => setZoomedResult(null)}
                aria-label="إغلاق المعاينة"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#D4AF37]/25 bg-[#171A21] hover:bg-[#1E222B] text-[#E2C15A] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-6 flex items-center justify-center bg-[#0A0B0E]">
              <ExamQuestionImage
                src={zoomedResult.record.imageUrl}
                alt={`صورة مكبرة للسؤال ${zoomedResult.record.questionNumber}`}
                className="max-w-full max-h-[68vh] object-contain rounded-xl"
              />
            </div>

            {onSelectExam && (
              <div className="px-4 sm:px-6 py-3.5 border-t border-[#D4AF37]/15 flex items-center justify-end gap-3 bg-[#111318]">
                <button
                  type="button"
                  onClick={() => {
                    const targetExam = zoomedResult.record.exam;
                    setZoomedResult(null);
                    onSelectExam(targetExam);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C15A] text-[#0A0B0E] text-xs sm:text-sm font-black flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>الانتقال إلى الاختبار</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
