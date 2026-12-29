import { collection, getDocsFromCache } from 'firebase/firestore';
import { db } from '../firebase';
import { ContentItem, ExamQuestion, ResourceItem, SectionItem } from '../types';
import {
  extractQuestionImageUrl,
  getCachedExamImageUrlLocalOnly,
  getExternalImageProxyUrl,
  isExamImagePackUrl,
  isValidImageSource,
  normalizeExamQuestionsList,
} from './examImagePack';
import {
  getCachedCatalogSnapshot,
  loadCachedContentItems,
  loadCachedResources,
  loadCachedSections,
} from './firestoreCache';

export type SearchItemKind = 'exam_question' | 'exam' | 'file' | 'video';

export interface IndexedQuestionRecord {
  key: string;
  kind: SearchItemKind;
  exam: ContentItem;
  examId: string;
  examTitle: string;
  examNumber: number | null;
  questionIndex: number;
  questionNumber: number;
  question: ExamQuestion | null;
  questionText: string;
  optionsText: string;
  explanationText: string;
  sectionId: string;
  sectionTitle: string;
  resourceId: string;
  resourceTitle: string;
  imageUrl: string;
  normalizedQuestion: string;
  normalizedTitle: string;
  normalizedSection: string;
  normalizedResource: string;
  normalizedOptions: string;
  normalizedExplanation: string;
  normalizedComposite: string;
  stemComposite: string;
  compactComposite: string;
  tokens: Set<string>;
  stemTokens: Set<string>;
}

export interface QuestionSearchResult {
  record: IndexedQuestionRecord;
  score: number; // 0..100
  matchType: 'text' | 'image';
  matchLabel: string;
}

export interface VisualFingerprint {
  key: string;
  urlKey: string;
  dHash: string;
  vHash: string;
  aHash: string;
  histogram: number[]; // 16-bin luminance histogram (0..100 normalized ints)
  grid: number[]; // 16x16 = 256 zero-mean scaled ints (-127..127)
  aspectRatio: number;
  avgLum: number;
  updatedAt: number;
}

export interface VisualIndexStats {
  totalItems: number;
  totalExams: number;
  totalQuestions: number;
  totalMediaItems: number;
  totalWithImages: number;
  indexedImages: number;
  uncachedPacks: number;
  failedImages: number;
}

export interface UnifiedLocalCatalog {
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
}

export const NO_MATCH_MESSAGE =
  'لم يتم العثور على سؤال مطابق تماماً في صور المنصة، جرّب قص الصورة على السؤال فقط أو البحث بكلمة مفتاحية أقصر';

const VISUAL_IDB_NAME = 'raad_question_visual_index_v2';
const VISUAL_IDB_STORE = 'fingerprints';
const VISUAL_IDB_VERSION = 1;

const memoryFingerprintCache = new Map<string, VisualFingerprint>();
let visualIdbPromise: Promise<IDBDatabase | null> | null = null;
let visualIdbLoaded = false;

// ================= 1. ARABIC & MATH NORMALIZATION =================

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function stripMarkupAndBase64(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<img[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArabicMathText(input: unknown): string {
  const cleaned = stripMarkupAndBase64(input);
  if (!cleaned) return '';

  let s = cleaned.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
  // Remove Arabic diacritics, superscript alef, Quranic marks, and tatweel
  s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
  // Normalize Arabic letters
  s = s
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  // Normalize math operators and treat underscores/separators/punctuation as spaces
  s = s
    .replace(/[×✕✖·]/g, ' * ')
    .replace(/÷/g, ' / ')
    .replace(/[−–—]/g, ' - ')
    .replace(/٪/g, '%')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/[،؛؟?!.:,;'"`()[\]{}_\\|~\-/]+/g, ' ');
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function compactMathString(normalized: string): string {
  return normalized.replace(/\s+/g, '');
}

function stripArabicDefiniteArticle(token: string): string {
  if (token.length >= 4 && token.startsWith('ال')) {
    return token.slice(2);
  }
  return token;
}

function buildStemmedPhrase(normalized: string): string {
  if (!normalized) return '';
  return normalized
    .split(' ')
    .filter(Boolean)
    .map(stripArabicDefiniteArticle)
    .join(' ');
}

function tokenizeNormalized(normalized: string): string[] {
  if (!normalized) return [];
  return normalized
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 1);
}

function buildCharBigrams(str: string): Set<string> {
  const compact = compactMathString(str);
  const out = new Set<string>();
  if (compact.length < 2) {
    if (compact.length === 1) out.add(compact);
    return out;
  }
  for (let i = 0; i < compact.length - 1; i++) {
    out.add(compact.slice(i, i + 2));
  }
  return out;
}

function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  a.forEach((gram) => {
    if (b.has(gram)) overlap += 1;
  });
  return (2 * overlap) / (a.size + b.size);
}

function extractLeadingExamNumber(title: string): number | null {
  const normalized = normalizeArabicMathText(title);
  const match = /(?:اختبار|رقم|نموذج|تجميع|درس)?\s*(\d{1,4})\b/.exec(normalized);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// ================= 2. UNIFIED LOCAL CATALOG LOADER (0 FIRESTORE SERVER READS) =================

function safeReadLocalArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mergeEntitiesById<T extends { id?: string }>(lists: T[][]): T[] {
  const map = new Map<string, T>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        // Prefer whichever version has richer questions/image metadata
        const prevAny = existing as unknown as ContentItem;
        const nextAny = item as unknown as ContentItem;
        const prevQCount = Array.isArray(prevAny.questions) ? prevAny.questions.length : 0;
        const nextQCount = Array.isArray(nextAny.questions) ? nextAny.questions.length : 0;
        if (nextQCount > prevQCount) {
          map.set(item.id, { ...existing, ...item });
        } else if (prevQCount > nextQCount) {
          map.set(item.id, { ...item, ...existing });
        } else {
          map.set(item.id, { ...existing, ...item });
        }
      }
    }
  }
  return Array.from(map.values());
}

/**
 * Reads ALL local cached catalog sources simultaneously (0 Firestore server reads)
 * so the search index always reflects the exact same sections, resources, exams,
 * files, and videos shown in the platform.
 */
export function loadMergedLocalCatalogData(input?: {
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): UnifiedLocalCatalog {
  const snap = getCachedCatalogSnapshot();

  const sections = mergeEntitiesById<SectionItem>([
    safeReadLocalArray<SectionItem>('raad_cached_admin_sections'),
    loadCachedSections(),
    snap.sections || [],
    input?.sections || [],
  ]);

  const resources = mergeEntitiesById<ResourceItem>([
    safeReadLocalArray<ResourceItem>('raad_pinned_resources_v1'),
    safeReadLocalArray<ResourceItem>('raad_cached_admin_resources'),
    loadCachedResources(),
    snap.resources || [],
    input?.resources || [],
  ]);

  const rawItems = mergeEntitiesById<ContentItem>([
    safeReadLocalArray<ContentItem>('raad_cached_admin_items'),
    loadCachedContentItems(),
    snap.contentItems || [],
    input?.contentItems || [],
  ]);

  // Normalize exam question lists safely so alternate image field names are captured
  const contentItems = rawItems.map((item) => {
    if (item && item.type === 'exam' && item.questions) {
      const normalizedQs = normalizeExamQuestionsList(item.questions);
      if (normalizedQs.length > 0) {
        return { ...item, questions: normalizedQs };
      }
    }
    return item;
  });

  return { sections, resources, contentItems };
}

/**
 * Reads Firestore's offline IndexedDB persistence cache strictly locally (0 network / 0 server reads).
 * Merges anything found into the returned catalog snapshot without touching Firestore quota.
 */
export async function hydrateCatalogFromFirestoreCacheLocalOnly(): Promise<UnifiedLocalCatalog | null> {
  try {
    const [sectionsSnap, resourcesSnap, itemsSnap] = await Promise.all([
      getDocsFromCache(collection(db, 'sections')).catch(() => null),
      getDocsFromCache(collection(db, 'resources')).catch(() => null),
      getDocsFromCache(collection(db, 'content_items')).catch(() => null),
    ]);

    const sections: SectionItem[] = [];
    const resources: ResourceItem[] = [];
    const contentItems: ContentItem[] = [];

    if (sectionsSnap && !sectionsSnap.empty) {
      sectionsSnap.forEach((d) => sections.push({ id: d.id, ...d.data() } as SectionItem));
    }
    if (resourcesSnap && !resourcesSnap.empty) {
      resourcesSnap.forEach((d) => resources.push({ id: d.id, ...d.data() } as ResourceItem));
    }
    if (itemsSnap && !itemsSnap.empty) {
      itemsSnap.forEach((d) => {
        const raw = { id: d.id, ...d.data() } as ContentItem;
        if (raw.type === 'exam' && raw.questions) {
          raw.questions = normalizeExamQuestionsList(raw.questions);
        }
        contentItems.push(raw);
      });
    }

    if (sections.length === 0 && resources.length === 0 && contentItems.length === 0) {
      return null;
    }

    return { sections, resources, contentItems };
  } catch {
    return null;
  }
}

export function buildLocalQuestionIndex(input?: {
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
}): IndexedQuestionRecord[] {
  const { sections, resources, contentItems } = loadMergedLocalCatalogData(input);

  const sectionById = new Map<string, SectionItem>();
  sections.forEach((sec) => {
    if (sec?.id) sectionById.set(sec.id, sec);
  });

  const resourceById = new Map<string, ResourceItem>();
  resources.forEach((res) => {
    if (res?.id) resourceById.set(res.id, res);
  });

  const records: IndexedQuestionRecord[] = [];
  const seenKeys = new Set<string>();

  const pushRecord = (rec: IndexedQuestionRecord) => {
    if (seenKeys.has(rec.key)) return;
    seenKeys.add(rec.key);
    records.push(rec);
  };

  contentItems.forEach((item) => {
    if (!item || !item.id) return;

    const resource = resourceById.get(item.resourceId);
    const section = resource ? sectionById.get(resource.sectionId) : undefined;
    const resourceTitle = resource?.title || 'مصادر المنصة';
    const sectionTitle = section?.title || 'أقسام المنصة';
    const examTitle = item.title || 'عنصر بدون عنوان';
    const examNumber = extractLeadingExamNumber(examTitle);
    const sectionId = section?.id || resource?.sectionId || 'general';

    const normalizedTitle = normalizeArabicMathText(examTitle);
    const normalizedResource = normalizeArabicMathText(resourceTitle);
    const normalizedSection = normalizeArabicMathText(sectionTitle);
    const normalizedDesc = normalizeArabicMathText(item.description || '');

    if (item.type === 'exam') {
      const qs = Array.isArray(item.questions) ? item.questions : [];
      if (qs.length > 0) {
        qs.forEach((q, qIdx) => {
          if (!q) return;
          const questionText = stripMarkupAndBase64(q.questionText);
          const optionsText = Array.isArray(q.options)
            ? q.options.map((o) => stripMarkupAndBase64(o)).filter(Boolean).join(' ')
            : '';
          const explanationText = stripMarkupAndBase64(q.explanation);
          const imageUrl = extractQuestionImageUrl(q);

          const normalizedQuestion = normalizeArabicMathText(questionText);
          const normalizedOptions = normalizeArabicMathText(optionsText);
          const normalizedExplanation = normalizeArabicMathText(explanationText);
          const normalizedComposite = [
            normalizedQuestion,
            normalizedTitle,
            normalizedDesc,
            normalizedResource,
            normalizedSection,
            normalizedOptions,
            normalizedExplanation,
            `سوال ${qIdx + 1}`,
            `س${qIdx + 1}`,
            examNumber ? `اختبار ${examNumber}` : '',
          ]
            .filter(Boolean)
            .join(' ');

          const rawTokens = tokenizeNormalized(normalizedComposite);
          pushRecord({
            key: `q::${item.id}::${qIdx}`,
            kind: 'exam_question',
            exam: item,
            examId: item.id,
            examTitle,
            examNumber,
            questionIndex: qIdx,
            questionNumber: qIdx + 1,
            question: q,
            questionText,
            optionsText,
            explanationText,
            sectionId,
            sectionTitle,
            resourceId: item.resourceId || 'general',
            resourceTitle,
            imageUrl,
            normalizedQuestion,
            normalizedTitle,
            normalizedSection,
            normalizedResource,
            normalizedOptions,
            normalizedExplanation,
            normalizedComposite,
            stemComposite: buildStemmedPhrase(normalizedComposite),
            compactComposite: compactMathString(normalizedComposite),
            tokens: new Set<string>(rawTokens),
            stemTokens: new Set<string>(rawTokens.map(stripArabicDefiniteArticle)),
          });
        });
      } else {
        // Still index exam record itself even if questions array isn't hydrated yet
        const normalizedComposite = [
          normalizedTitle,
          normalizedDesc,
          normalizedResource,
          normalizedSection,
          examNumber ? `اختبار ${examNumber}` : '',
        ]
          .filter(Boolean)
          .join(' ');
        const rawTokens = tokenizeNormalized(normalizedComposite);
        pushRecord({
          key: `exam::${item.id}`,
          kind: 'exam',
          exam: item,
          examId: item.id,
          examTitle,
          examNumber,
          questionIndex: 0,
          questionNumber: 1,
          question: null,
          questionText: stripMarkupAndBase64(item.description || ''),
          optionsText: '',
          explanationText: '',
          sectionId,
          sectionTitle,
          resourceId: item.resourceId || 'general',
          resourceTitle,
          imageUrl: '',
          normalizedQuestion: normalizedDesc,
          normalizedTitle,
          normalizedSection,
          normalizedResource,
          normalizedOptions: '',
          normalizedExplanation: '',
          normalizedComposite,
          stemComposite: buildStemmedPhrase(normalizedComposite),
          compactComposite: compactMathString(normalizedComposite),
          tokens: new Set<string>(rawTokens),
          stemTokens: new Set<string>(rawTokens.map(stripArabicDefiniteArticle)),
        });
      }
      return;
    }

    // Index files and videos too so searching any title/section/resource finds everything
    if (item.type === 'file' || item.type === 'video') {
      const normalizedComposite = [
        normalizedTitle,
        normalizedDesc,
        normalizedResource,
        normalizedSection,
        item.type === 'file' ? 'ملف pdf' : 'فيديو شرح',
      ]
        .filter(Boolean)
        .join(' ');
      const rawTokens = tokenizeNormalized(normalizedComposite);
      pushRecord({
        key: `${item.type}::${item.id}`,
        kind: item.type,
        exam: item,
        examId: item.id,
        examTitle,
        examNumber,
        questionIndex: 0,
        questionNumber: 1,
        question: null,
        questionText: stripMarkupAndBase64(item.description || ''),
        optionsText: '',
        explanationText: '',
        sectionId,
        sectionTitle,
        resourceId: item.resourceId || 'general',
        resourceTitle,
        imageUrl: '',
        normalizedQuestion: normalizedDesc,
        normalizedTitle,
        normalizedSection,
        normalizedResource,
        normalizedOptions: '',
        normalizedExplanation: '',
        normalizedComposite,
        stemComposite: buildStemmedPhrase(normalizedComposite),
        compactComposite: compactMathString(normalizedComposite),
        tokens: new Set<string>(rawTokens),
        stemTokens: new Set<string>(rawTokens.map(stripArabicDefiniteArticle)),
      });
    }
  });

  return records;
}

// ================= 3. FLEXIBLE ARABIC + SUBSTRING + TOKEN TEXT SEARCH =================

function scoreMatchLabel(score: number): string {
  if (score >= 82) return 'تطابق ممتاز';
  if (score >= 60) return 'تطابق قوي';
  if (score >= 38) return 'تطابق قريب';
  return 'أقرب نتيجة';
}

export function searchQuestionsByText(
  rawQuery: string,
  records: IndexedQuestionRecord[],
  options: { sectionId?: string; maxResults?: number } = {}
): QuestionSearchResult[] {
  const normalizedQuery = normalizeArabicMathText(rawQuery);
  if (!normalizedQuery) return [];

  const maxResults = options.maxResults ?? 60;
  const filterSectionId =
    options.sectionId && options.sectionId !== 'all' ? options.sectionId : null;

  const queryStemmed = buildStemmedPhrase(normalizedQuery);
  const queryCompact = compactMathString(normalizedQuery);
  const queryTokens = tokenizeNormalized(normalizedQuery);
  const queryStemTokens = queryTokens.map(stripArabicDefiniteArticle);
  const queryBigrams = buildCharBigrams(queryStemmed || normalizedQuery);

  const explicitQNumMatch = /(?:سوال|س)\s*(\d{1,4})\b/.exec(normalizedQuery);
  const explicitQNum = explicitQNumMatch ? Number(explicitQNumMatch[1]) : null;
  const explicitExamNumMatch = /(?:اختبار|رقم|نموذج)\s*(\d{1,4})\b/.exec(normalizedQuery);
  const explicitExamNum = explicitExamNumMatch ? Number(explicitExamNumMatch[1]) : null;
  const isPureNumberQuery = /^\d{1,4}$/.test(queryCompact);
  const pureNumberVal = isPureNumberQuery ? Number(queryCompact) : null;

  const results: QuestionSearchResult[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (filterSectionId && rec.sectionId !== filterSectionId) continue;

    let rawScore = 0;
    const isExamItem = rec.kind === 'exam_question' || rec.kind === 'exam';

    // Layer A: Exact / stemmed substring match across ALL fields (never misses partials!)
    if (rec.normalizedQuestion && rec.normalizedQuestion.includes(normalizedQuery)) {
      rawScore += 62;
    } else if (
      queryStemmed.length >= 2 &&
      rec.stemComposite.includes(queryStemmed)
    ) {
      rawScore += 44;
    } else if (
      queryCompact.length >= 2 &&
      rec.compactComposite.includes(queryCompact)
    ) {
      rawScore += 42;
    }

    if (rec.normalizedTitle.includes(normalizedQuery) || (queryStemmed.length >= 2 && buildStemmedPhrase(rec.normalizedTitle).includes(queryStemmed))) {
      rawScore += 52;
    }
    if (rec.normalizedResource.includes(normalizedQuery) || (queryStemmed.length >= 2 && buildStemmedPhrase(rec.normalizedResource).includes(queryStemmed))) {
      rawScore += 42;
    }
    if (rec.normalizedSection.includes(normalizedQuery) || (queryStemmed.length >= 2 && buildStemmedPhrase(rec.normalizedSection).includes(queryStemmed))) {
      rawScore += 36;
    }
    if (rec.normalizedOptions && rec.normalizedOptions.includes(normalizedQuery)) {
      rawScore += 38;
    }
    if (rec.normalizedExplanation && rec.normalizedExplanation.includes(normalizedQuery)) {
      rawScore += 24;
    }

    // Layer B: Flexible token & substring-per-token matching (strips leading "ال")
    if (queryTokens.length > 0) {
      let matchedTokens = 0;
      for (let tIdx = 0; tIdx < queryTokens.length; tIdx++) {
        const tok = queryTokens[tIdx];
        const stem = queryStemTokens[tIdx];
        const hasExact = rec.tokens.has(tok) || rec.stemTokens.has(stem);
        if (hasExact) {
          matchedTokens += 1;
          continue;
        }
        if (stem.length >= 2) {
          if (rec.normalizedComposite.includes(stem) || rec.stemComposite.includes(stem)) {
            matchedTokens += 0.85;
            continue;
          }
          let prefixHit = false;
          for (const candidate of rec.stemTokens) {
            if (candidate.startsWith(stem) || (candidate.length >= 3 && stem.includes(candidate))) {
              prefixHit = true;
              break;
            }
          }
          if (prefixHit) matchedTokens += 0.72;
        }
      }
      if (matchedTokens > 0) {
        const coverage = matchedTokens / queryTokens.length;
        rawScore += coverage * 36;
        if (coverage >= 0.99 && queryTokens.length >= 2) {
          rawScore += 14;
        }
      }
    }

    // Layer C: Explicit question/exam number boost
    if (isExamItem && explicitQNum !== null && rec.questionNumber === explicitQNum) {
      rawScore += 42;
    }
    if (isExamItem && explicitExamNum !== null && rec.examNumber === explicitExamNum) {
      rawScore += 42;
    }
    if (isPureNumberQuery && pureNumberVal !== null && isExamItem) {
      if (rec.questionNumber === pureNumberVal || rec.examNumber === pureNumberVal) {
        rawScore += 76;
      }
    }

    // Layer D: Character bigram similarity (typo tolerance — catches close spellings!)
    if (queryCompact.length >= 2 && rawScore < 45) {
      const dice = diceSimilarity(queryBigrams, buildCharBigrams(rec.stemComposite || rec.normalizedComposite));
      if (dice >= 0.14) {
        rawScore += dice * 40;
      }
    }

    // Slight boost for actual questions with images when scores are close
    if (rawScore > 0 && rec.kind === 'exam_question' && rec.imageUrl) {
      rawScore += 4;
    }

    const calibrated = Math.min(99, Math.round(rawScore));
    if (calibrated >= 1) {
      results.push({
        record: rec,
        score: calibrated,
        matchType: 'text',
        matchLabel: scoreMatchLabel(calibrated),
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if ((b.record.kind === 'exam_question') !== (a.record.kind === 'exam_question')) {
      return b.record.kind === 'exam_question' ? 1 : -1;
    }
    if (Boolean(b.record.imageUrl) !== Boolean(a.record.imageUrl)) {
      return b.record.imageUrl ? 1 : -1;
    }
    return a.record.questionNumber - b.record.questionNumber;
  });

  return results.slice(0, maxResults);
}

// ================= 4. LOCAL VISUAL FINGERPRINTING (dHash + vHash + aHash + Histogram + Grid) =================

function openVisualIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (visualIdbPromise) return visualIdbPromise;

  visualIdbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(VISUAL_IDB_NAME, VISUAL_IDB_VERSION);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains(VISUAL_IDB_STORE)) {
          dbInst.createObjectStore(VISUAL_IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return visualIdbPromise;
}

export async function preloadVisualFingerprintsFromIdb(): Promise<Map<string, VisualFingerprint>> {
  if (visualIdbLoaded) return memoryFingerprintCache;
  const dbInst = await openVisualIdb();
  if (!dbInst) {
    visualIdbLoaded = true;
    return memoryFingerprintCache;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = dbInst.transaction(VISUAL_IDB_STORE, 'readonly');
      const store = tx.objectStore(VISUAL_IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        list.forEach((fp: VisualFingerprint) => {
          if (fp && fp.key && fp.dHash && Array.isArray(fp.grid) && Array.isArray(fp.histogram)) {
            memoryFingerprintCache.set(fp.key, fp);
          }
        });
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  visualIdbLoaded = true;
  return memoryFingerprintCache;
}

async function saveFingerprintBatchToIdb(batch: VisualFingerprint[]): Promise<void> {
  if (batch.length === 0) return;
  const dbInst = await openVisualIdb();
  if (!dbInst) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = dbInst.transaction(VISUAL_IDB_STORE, 'readwrite');
      const store = tx.objectStore(VISUAL_IDB_STORE);
      batch.forEach((fp) => {
        store.put(fp);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function getFingerprintUrlKey(url: string): string {
  if (url.startsWith('data:image/')) {
    let h = 2166136261;
    const step = Math.max(1, Math.floor(url.length / 200));
    for (let i = 0; i < url.length; i += step) {
      h ^= url.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `data:${url.length}:${(h >>> 0).toString(36)}`;
  }
  return url.slice(0, 260);
}

function loadImageElement(src: string, crossOrigin?: 'anonymous'): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (crossOrigin) {
        img.crossOrigin = crossOrigin;
      }
      img.referrerPolicy = 'no-referrer';
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(null);
      }, 6000);
      img.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    } catch {
      resolve(null);
    }
  });
}

function bitsToHex(bits: number[]): string {
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    const nibble =
      ((bits[i] || 0) << 3) |
      ((bits[i + 1] || 0) << 2) |
      ((bits[i + 2] || 0) << 1) |
      (bits[i + 3] || 0);
    hex += nibble.toString(16);
  }
  return hex;
}

function hammingSimilarity(hexA: string, hexB: string): number {
  const len = Math.min(hexA.length, hexB.length);
  if (len === 0) return 0;
  let dist = 0;
  for (let i = 0; i < len; i++) {
    let x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return 1 - dist / (len * 4);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA <= 0 || normB <= 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, (sim + 0.2) / 1.2));
}

function histogramIntersection(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let sumMin = 0;
  for (let i = 0; i < len; i++) {
    sumMin += Math.min(a[i], b[i]);
  }
  return Math.max(0, Math.min(1, sumMin / 100));
}

interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function detectTrimmedBounds(img: HTMLImageElement): CropRect {
  try {
    const probeW = 64;
    const probeH = 64;
    const canvas = document.createElement('canvas');
    canvas.width = probeW;
    canvas.height = probeH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
    }
    ctx.drawImage(img, 0, 0, probeW, probeH);
    const data = ctx.getImageData(0, 0, probeW, probeH).data;

    const corners = [
      0,
      (probeW - 1) * 4,
      (probeH - 1) * probeW * 4,
      ((probeH - 1) * probeW + (probeW - 1)) * 4,
    ];
    let bgLum = 0;
    corners.forEach((idx) => {
      bgLum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    });
    bgLum /= 4;

    let minX = probeW;
    let maxX = -1;
    let minY = probeH;
    let maxY = -1;
    const threshold = 22;

    for (let y = 0; y < probeH; y++) {
      for (let x = 0; x < probeW; x++) {
        const idx = (y * probeW + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (Math.abs(lum - bgLum) > threshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX + 3 || maxY <= minY + 3) {
      return { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
    }

    const pad = 2;
    const x0 = Math.max(0, minX - pad) / probeW;
    const y0 = Math.max(0, minY - pad) / probeH;
    const x1 = Math.min(probeW, maxX + 1 + pad) / probeW;
    const y1 = Math.min(probeH, maxY + 1 + pad) / probeH;

    return {
      sx: Math.floor(x0 * img.naturalWidth),
      sy: Math.floor(y0 * img.naturalHeight),
      sw: Math.max(8, Math.floor((x1 - x0) * img.naturalWidth)),
      sh: Math.max(8, Math.floor((y1 - y0) * img.naturalHeight)),
    };
  } catch {
    return { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  }
}

function sampleGrayscale(
  img: HTMLImageElement,
  rect: CropRect,
  width: number,
  height: number,
  invert: boolean
): { values: number[]; avgLum: number } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { values: new Array(width * height).fill(128), avgLum: 128 };

  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const values: number[] = [];
  let sum = 0;

  for (let i = 0; i < data.length; i += 4) {
    let lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (invert) lum = 255 - lum;
    values.push(lum);
    sum += lum;
  }

  return { values, avgLum: values.length > 0 ? sum / values.length : 128 };
}

function computeSignatureFromRect(
  key: string,
  urlKey: string,
  img: HTMLImageElement,
  rect: CropRect,
  invert: boolean
): VisualFingerprint {
  // 1. Horizontal gradient hash (dHash 9x8)
  const dSample = sampleGrayscale(img, rect, 9, 8, invert).values;
  const dBits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      dBits.push(dSample[y * 9 + x] > dSample[y * 9 + x + 1] ? 1 : 0);
    }
  }

  // 2. Vertical gradient hash (vHash 8x9)
  const vSample = sampleGrayscale(img, rect, 8, 9, invert).values;
  const vBits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      vBits.push(vSample[y * 8 + x] > vSample[(y + 1) * 8 + x] ? 1 : 0);
    }
  }

  // 3. Average hash (aHash 8x8)
  const aSampleObj = sampleGrayscale(img, rect, 8, 8, invert);
  const aBits = aSampleObj.values.map((v) => (v >= aSampleObj.avgLum ? 1 : 0));

  // 4. 16-bin luminance histogram on standardized 32x32 thumbnail
  const hSample = sampleGrayscale(img, rect, 32, 32, invert).values;
  const bins = new Array(16).fill(0);
  for (let i = 0; i < hSample.length; i++) {
    const bIdx = Math.max(0, Math.min(15, Math.floor(hSample[i] / 16)));
    bins[bIdx] += 1;
  }
  const hTotal = Math.max(1, hSample.length);
  const histogram = bins.map((count) => Math.round((count / hTotal) * 100));

  // 5. Normalized 16x16 intensity grid (zero-mean, scaled -127..127)
  const gSampleObj = sampleGrayscale(img, rect, 16, 16, invert);
  const mean = gSampleObj.avgLum;
  let variance = 0;
  for (let i = 0; i < gSampleObj.values.length; i++) {
    const diff = gSampleObj.values[i] - mean;
    variance += diff * diff;
  }
  const std = Math.sqrt(variance / gSampleObj.values.length) || 1;
  const grid = gSampleObj.values.map((v) =>
    Math.max(-127, Math.min(127, Math.round(((v - mean) / std) * 40)))
  );

  return {
    key,
    urlKey,
    dHash: bitsToHex(dBits),
    vHash: bitsToHex(vBits),
    aHash: bitsToHex(aBits),
    histogram,
    grid,
    aspectRatio: rect.sw / Math.max(1, rect.sh),
    avgLum: Math.round(gSampleObj.avgLum),
    updatedAt: Date.now(),
  };
}

function isCanvasReadable(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 2, 2);
    ctx.getImageData(0, 0, 2, 2);
    return true;
  } catch {
    return false;
  }
}

async function computeFingerprintsForImageUrl(
  key: string,
  src: string,
  includeVariants: boolean
): Promise<VisualFingerprint[] | null> {
  const isData = src.startsWith('data:image/');
  const isLocal = src.startsWith('/');
  let img = await loadImageElement(src, isData || isLocal ? undefined : 'anonymous');

  // If tainted/CORS-blocked, silently try BOTH dev (/api/image-proxy) and prod (/api/proxy?kind=image)
  if ((!img || !isCanvasReadable(img)) && !isData && !isLocal) {
    const candidates: string[] = [];
    if (src.startsWith('http://') || src.startsWith('https://')) {
      candidates.push(`/api/image-proxy?url=${encodeURIComponent(src)}`);
      const prodProxy = getExternalImageProxyUrl(src);
      if (prodProxy && !candidates.includes(prodProxy)) candidates.push(prodProxy);
    }
    for (const proxyUrl of candidates) {
      const proxied = await loadImageElement(proxyUrl, 'anonymous');
      if (proxied && isCanvasReadable(proxied)) {
        img = proxied;
        break;
      }
    }
  }

  if (!img || !isCanvasReadable(img)) return null;

  const fullRect: CropRect = { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  try {
    const trimmedRect = detectTrimmedBounds(img);
    const urlKey = getFingerprintUrlKey(src);
    const primary = computeSignatureFromRect(key, urlKey, img, trimmedRect, false);
    if (!includeVariants) {
      return [primary];
    }
    const variants: VisualFingerprint[] = [primary];
    const cropDiff =
      Math.abs(trimmedRect.sw - fullRect.sw) > fullRect.sw * 0.06 ||
      Math.abs(trimmedRect.sh - fullRect.sh) > fullRect.sh * 0.06;
    if (cropDiff) {
      variants.push(computeSignatureFromRect(`${key}_raw`, urlKey, img, fullRect, false));
    }
    // Also add luminance-inverted variant for dark/light screenshot mismatches
    variants.push(computeSignatureFromRect(`${key}_inv`, urlKey, img, trimmedRect, true));
    return variants;
  } catch {
    return null;
  }
}

function compareSinglePair(a: VisualFingerprint, b: VisualFingerprint): number {
  const dSim = hammingSimilarity(a.dHash, b.dHash);
  const vSim = hammingSimilarity(a.vHash, b.vHash);
  const aSim = hammingSimilarity(a.aHash, b.aHash);
  const histSim = histogramIntersection(a.histogram, b.histogram);
  const gSim = cosineSimilarity(a.grid, b.grid);

  // Balanced multi-signal score (robust to crops, screenshots, compression, and small aspect differences)
  const base = dSim * 0.26 + vSim * 0.16 + aSim * 0.14 + histSim * 0.16 + gSim * 0.28;
  return Math.max(0, Math.min(100, Math.round(base * 100)));
}

function compareQueryVariantsToIndexed(
  variants: VisualFingerprint[],
  indexed: VisualFingerprint
): number {
  let best = 0;
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const isInverted = v.key.endsWith('_inv');
    const raw = compareSinglePair(v, indexed) - (isInverted ? 2 : 0);
    if (raw > best) best = raw;
  }
  return best;
}

export async function indexLocalQuestionImages(
  records: IndexedQuestionRecord[],
  options: {
    forceRebuild?: boolean;
    onProgress?: (stats: VisualIndexStats & { done: number; total: number }) => void;
    signal?: AbortSignal;
  } = {}
): Promise<VisualIndexStats> {
  await preloadVisualFingerprintsFromIdb();

  if (options.forceRebuild) {
    memoryFingerprintCache.clear();
  }

  const withImages = records.filter((r) => Boolean(r.imageUrl));
  const totalExams = new Set(records.filter((r) => r.kind === 'exam_question' || r.kind === 'exam').map((r) => r.examId)).size;
  const totalQuestions = records.filter((r) => r.kind === 'exam_question').length;
  const totalMediaItems = records.filter((r) => r.kind === 'file' || r.kind === 'video').length;

  let uncachedPacks = 0;
  let failedImages = 0;
  let indexedImages = 0;
  const toProcess: IndexedQuestionRecord[] = [];

  for (let i = 0; i < withImages.length; i++) {
    const rec = withImages[i];
    const existing = memoryFingerprintCache.get(rec.key);
    const expectedUrlKey = getFingerprintUrlKey(rec.imageUrl);
    if (!options.forceRebuild && existing && existing.urlKey === expectedUrlKey) {
      indexedImages += 1;
      continue;
    }
    toProcess.push(rec);
  }

  const totalToProcess = toProcess.length;
  let done = 0;
  const pendingWrites: VisualFingerprint[] = [];
  const concurrency = 4;

  const makeStats = (): VisualIndexStats => ({
    totalItems: records.length,
    totalExams,
    totalQuestions,
    totalMediaItems,
    totalWithImages: withImages.length,
    indexedImages,
    uncachedPacks,
    failedImages,
  });

  options.onProgress?.({ ...makeStats(), done, total: totalToProcess });

  const processOne = async (rec: IndexedQuestionRecord) => {
    if (options.signal?.aborted) return;
    try {
      // Strictly local-only resolution — 0 Firestore reads!
      const localSrc = await getCachedExamImageUrlLocalOnly(rec.imageUrl);
      if (!localSrc) {
        if (isExamImagePackUrl(rec.imageUrl)) {
          uncachedPacks += 1;
        } else {
          failedImages += 1;
        }
        return;
      }
      if (!isValidImageSource(localSrc)) {
        failedImages += 1;
        return;
      }

      const computed = await computeFingerprintsForImageUrl(rec.key, localSrc, false);
      if (computed && computed[0]) {
        const fp: VisualFingerprint = {
          ...computed[0],
          urlKey: getFingerprintUrlKey(rec.imageUrl),
        };
        memoryFingerprintCache.set(rec.key, fp);
        pendingWrites.push(fp);
        indexedImages += 1;
      } else {
        failedImages += 1;
      }
    } catch {
      failedImages += 1;
    }
  };

  for (let i = 0; i < toProcess.length; i += concurrency) {
    if (options.signal?.aborted) break;
    const chunk = toProcess.slice(i, i + concurrency);
    await Promise.all(chunk.map(processOne));
    done = Math.min(totalToProcess, i + chunk.length);

    if (pendingWrites.length >= 16) {
      const flushBatch = pendingWrites.splice(0, pendingWrites.length);
      await saveFingerprintBatchToIdb(flushBatch);
    }

    options.onProgress?.({ ...makeStats(), done, total: totalToProcess });
  }

  if (pendingWrites.length > 0) {
    await saveFingerprintBatchToIdb(pendingWrites);
  }

  return makeStats();
}

export async function searchQuestionsByImageDataUrl(
  queryDataUrl: string,
  records: IndexedQuestionRecord[],
  options: { sectionId?: string; topK?: number } = {}
): Promise<{
  results: QuestionSearchResult[];
  comparedCount: number;
  uncachedPacks: number;
}> {
  await preloadVisualFingerprintsFromIdb();

  const queryVariants = await computeFingerprintsForImageUrl('__query__', queryDataUrl, true);
  if (!queryVariants || queryVariants.length === 0) {
    return { results: [], comparedCount: 0, uncachedPacks: 0 };
  }

  const filterSectionId =
    options.sectionId && options.sectionId !== 'all' ? options.sectionId : null;
  const topK = options.topK ?? 5;

  let comparedCount = 0;
  let uncachedPacks = 0;
  const scored: QuestionSearchResult[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec.imageUrl) continue;
    if (filterSectionId && rec.sectionId !== filterSectionId) continue;

    const fp = memoryFingerprintCache.get(rec.key);
    if (!fp) {
      if (isExamImagePackUrl(rec.imageUrl)) uncachedPacks += 1;
      continue;
    }

    comparedCount += 1;
    const score = compareQueryVariantsToIndexed(queryVariants, fp);
    scored.push({
      record: rec,
      score,
      matchType: 'image',
      matchLabel: scoreMatchLabel(score),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Never falsely return empty when indexed images exist: always show top 5 closest matches!
  // If there are additional strong matches (>= 65%), include up to 12.
  const strongCount = scored.filter((r) => r.score >= 65).length;
  const limit = Math.min(scored.length, Math.max(topK, Math.min(12, strongCount)));

  return {
    results: scored.slice(0, limit),
    comparedCount,
    uncachedPacks,
  };
}

export function getVisualIndexStatsSnapshot(records: IndexedQuestionRecord[]): VisualIndexStats {
  const withImages = records.filter((r) => Boolean(r.imageUrl));
  const totalExams = new Set(records.filter((r) => r.kind === 'exam_question' || r.kind === 'exam').map((r) => r.examId)).size;
  const totalQuestions = records.filter((r) => r.kind === 'exam_question').length;
  const totalMediaItems = records.filter((r) => r.kind === 'file' || r.kind === 'video').length;

  let indexedImages = 0;
  let uncachedPacks = 0;

  for (let i = 0; i < withImages.length; i++) {
    const rec = withImages[i];
    const existing = memoryFingerprintCache.get(rec.key);
    if (existing && existing.urlKey === getFingerprintUrlKey(rec.imageUrl)) {
      indexedImages += 1;
    } else if (isExamImagePackUrl(rec.imageUrl)) {
      uncachedPacks += 1;
    }
  }

  return {
    totalItems: records.length,
    totalExams,
    totalQuestions,
    totalMediaItems,
    totalWithImages: withImages.length,
    indexedImages,
    uncachedPacks,
    failedImages: 0,
  };
}
