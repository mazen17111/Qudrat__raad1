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
import { getCachedOcrEntryLocalOnly } from './questionOcrEngine';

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
  normalizedDesc: string;
  stemQuestion: string;
  stemTitle: string;
  stemOptions: string;
  stemExplanation: string;
  stemResource: string;
  stemSection: string;
  stemDesc: string;
  questionTokens: Set<string>;
  questionStemTokens: Set<string>;
  titleTokens: Set<string>;
  titleStemTokens: Set<string>;
  optionsTokens: Set<string>;
  optionsStemTokens: Set<string>;
  explanationTokens: Set<string>;
  explanationStemTokens: Set<string>;
  resourceTokens: Set<string>;
  resourceStemTokens: Set<string>;
  sectionTokens: Set<string>;
  sectionStemTokens: Set<string>;
  descTokens: Set<string>;
  descStemTokens: Set<string>;
  normalizedImagePath: string;
  stemImagePath: string;
  imagePathTokens: Set<string>;
  imagePathStemTokens: Set<string>;
  ocrText: string;
  normalizedOcr: string;
  stemOcr: string;
  ocrTokens: Set<string>;
  ocrStemTokens: Set<string>;
  allTokens: Set<string>;
  allStemTokens: Set<string>;
}

export type ImageMatchConfidence = 'exact' | 'strong' | 'possible' | 'weak';

export interface QuestionSearchResult {
  record: IndexedQuestionRecord;
  score: number; // 0..100 display percentage
  rankScore: number; // Uncapped internal ranking weight
  matchType: 'text' | 'image';
  matchLabel: string;
  matchReason: string;
  ocrSnippet?: string;
  ocrMatchScore?: number;
  confidence?: ImageMatchConfidence;
  exactMatchMethod?: 'sha256' | 'url' | 'pixel_mse';
  hammingDistance?: number; // Lower is better (0..64 for dHash)
  aHashDistance?: number; // Lower is better (0..64 for aHash)
  vHashDistance?: number; // Lower is better (0..64 for vHash)
  mse?: number; // Lower is better (0 = identical 32x32 thumbnail)
  aspectSimilarity?: number; // 0..100%
  isLowConfidence?: boolean;
}

export interface VisualFingerprint {
  key: string;
  urlKey: string;
  normalizedUrl: string;
  sha256: string; // Exact SHA-256 hex of image bytes (empty if unavailable)
  dHash: string; // 64-bit hex (9x8 horizontal gradient on normalized 64x64 grayscale)
  vHash: string; // 64-bit hex (8x9 vertical gradient on normalized 64x64 grayscale)
  aHash: string; // 64-bit hex (8x8 mean-relative hash on normalized 64x64 grayscale)
  grid12: number[]; // 12x12 = 144 contrast-normalized grayscale diagram grid (0..255)
  thumb32: number[]; // 32x32 = 1024 normalized grayscale pixels (0..255) for exact pixel MSE shortcut
  aspectRatio: number;
  updatedAt: number;
}

export interface VisualIndexStats {
  totalItems: number;
  totalExams: number;
  totalQuestions: number;
  questionsWithText: number;
  imageOnlyQuestions: number;
  totalMediaItems: number;
  totalWithImages: number;
  indexedImages: number;
  corsBlockedImages: number;
  uncachedPacks: number;
  failedImages: number;
  cacheVersionKey: string;
}

export interface UnifiedLocalCatalog {
  sections: SectionItem[];
  resources: ResourceItem[];
  contentItems: ContentItem[];
}

export const NO_MATCH_MESSAGE =
  'لم يتم العثور على نتيجة مطابقة فعلياً لبحثك. جرّب كلمة مفتاحية أقصر أو اسم الاختبار/القسم.';

export const NO_IMAGE_MATCH_MESSAGE =
  'لم يتم العثور على مطابقة واضحة لهذه الصورة. جرّب قص الرسمة أو السؤال فقط دون الهوامش الخارجية ثم أعد المحاولة.';

// v5 adds smarter 96x96 border trimming, aspect-preserving square normalization, and 12x12 correlation grid for external diagrams
const VISUAL_IDB_NAME = 'raad_question_visual_index_v5';
const VISUAL_IDB_STORE = 'fingerprints';
const VISUAL_IDB_VERSION = 1;
const VISUAL_MANIFEST_LS_KEY = 'raad_visual_index_manifest_v5';

// Minimum real composite visual similarity % for showing a match (below this = hidden noise)
const MIN_IMAGE_MATCH_SCORE = 56;

const memoryFingerprintCache = new Map<string, VisualFingerprint>();
const corsBlockedKeySet = new Set<string>();
const failedKeySet = new Set<string>();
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

function makeTokenSets(normalized: string): { raw: Set<string>; stem: Set<string> } {
  const toks = tokenizeNormalized(normalized);
  return {
    raw: new Set(toks),
    stem: new Set(toks.map(stripArabicDefiniteArticle)),
  };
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

function extractSearchableImagePath(imageUrl: string, itemFileName?: string): string {
  const parts: string[] = [];
  if (typeof itemFileName === 'string' && itemFileName.trim()) {
    parts.push(itemFileName.replace(/\.[a-zA-Z0-9]{2,5}$/, '').replace(/[-_.]+/g, ' '));
  }
  if (
    imageUrl &&
    !imageUrl.startsWith('data:image/') &&
    !imageUrl.startsWith('blob:') &&
    !isExamImagePackUrl(imageUrl)
  ) {
    try {
      const noQuery = imageUrl.split('?')[0].split('#')[0];
      const decoded = decodeURIComponent(noQuery);
      const segments = decoded.split('/').filter(Boolean);
      const tail = segments.slice(-2).join(' ');
      if (tail) {
        parts.push(tail.replace(/\.[a-zA-Z0-9]{2,5}$/, '').replace(/[-_.]+/g, ' '));
      }
    } catch {
      parts.push(imageUrl.slice(-60).replace(/[-_.]+/g, ' '));
    }
  }
  return parts.join(' ').trim();
}

function createIndexedRecord(params: {
  key: string;
  kind: SearchItemKind;
  exam: ContentItem;
  examTitle: string;
  examNumber: number | null;
  questionIndex: number;
  questionNumber: number;
  question: ExamQuestion | null;
  questionText: string;
  optionsText: string;
  explanationText: string;
  descText: string;
  imagePathText: string;
  sectionId: string;
  sectionTitle: string;
  resourceId: string;
  resourceTitle: string;
  imageUrl: string;
}): IndexedQuestionRecord {
  const normalizedQuestion = normalizeArabicMathText(params.questionText);
  const normalizedTitle = normalizeArabicMathText(params.examTitle);
  const normalizedOptions = normalizeArabicMathText(params.optionsText);
  const normalizedExplanation = normalizeArabicMathText(params.explanationText);
  const normalizedResource = normalizeArabicMathText(params.resourceTitle);
  const normalizedSection = normalizeArabicMathText(params.sectionTitle);
  const normalizedDesc = normalizeArabicMathText(params.descText);
  const normalizedImagePath = normalizeArabicMathText(params.imagePathText);
  const ocrEntry = params.imageUrl
    ? getCachedOcrEntryLocalOnly(params.key, params.imageUrl)
    : null;
  const ocrText = ocrEntry?.status === 'ok' ? ocrEntry.rawText : '';
  const normalizedOcr = ocrText ? normalizeArabicMathText(ocrText) : '';
  const stemOcr = normalizedOcr ? buildStemmedPhrase(normalizedOcr) : '';

  const qSets = makeTokenSets(normalizedQuestion);
  const tSets = makeTokenSets(normalizedTitle);
  const oSets = makeTokenSets(normalizedOptions);
  const eSets = makeTokenSets(normalizedExplanation);
  const rSets = makeTokenSets(normalizedResource);
  const sSets = makeTokenSets(normalizedSection);
  const dSets = makeTokenSets(normalizedDesc);
  const pSets = makeTokenSets(normalizedImagePath);
  const ocrSets = makeTokenSets(normalizedOcr);

  const allTokens = new Set<string>([
    ...qSets.raw,
    ...tSets.raw,
    ...oSets.raw,
    ...eSets.raw,
    ...rSets.raw,
    ...sSets.raw,
    ...dSets.raw,
    ...pSets.raw,
    ...ocrSets.raw,
  ]);
  const allStemTokens = new Set<string>([
    ...qSets.stem,
    ...tSets.stem,
    ...oSets.stem,
    ...eSets.stem,
    ...rSets.stem,
    ...sSets.stem,
    ...dSets.stem,
    ...pSets.stem,
    ...ocrSets.stem,
  ]);

  return {
    key: params.key,
    kind: params.kind,
    exam: params.exam,
    examId: params.exam.id,
    examTitle: params.examTitle,
    examNumber: params.examNumber,
    questionIndex: params.questionIndex,
    questionNumber: params.questionNumber,
    question: params.question,
    questionText: params.questionText,
    optionsText: params.optionsText,
    explanationText: params.explanationText,
    sectionId: params.sectionId,
    sectionTitle: params.sectionTitle,
    resourceId: params.resourceId,
    resourceTitle: params.resourceTitle,
    imageUrl: params.imageUrl,
    normalizedQuestion,
    normalizedTitle,
    normalizedSection,
    normalizedResource,
    normalizedOptions,
    normalizedExplanation,
    normalizedDesc,
    normalizedImagePath,
    stemQuestion: buildStemmedPhrase(normalizedQuestion),
    stemTitle: buildStemmedPhrase(normalizedTitle),
    stemOptions: buildStemmedPhrase(normalizedOptions),
    stemExplanation: buildStemmedPhrase(normalizedExplanation),
    stemResource: buildStemmedPhrase(normalizedResource),
    stemSection: buildStemmedPhrase(normalizedSection),
    stemDesc: buildStemmedPhrase(normalizedDesc),
    stemImagePath: buildStemmedPhrase(normalizedImagePath),
    questionTokens: qSets.raw,
    questionStemTokens: qSets.stem,
    titleTokens: tSets.raw,
    titleStemTokens: tSets.stem,
    optionsTokens: oSets.raw,
    optionsStemTokens: oSets.stem,
    explanationTokens: eSets.raw,
    explanationStemTokens: eSets.stem,
    resourceTokens: rSets.raw,
    resourceStemTokens: rSets.stem,
    sectionTokens: sSets.raw,
    sectionStemTokens: sSets.stem,
    descTokens: dSets.raw,
    descStemTokens: dSets.stem,
    imagePathTokens: pSets.raw,
    imagePathStemTokens: pSets.stem,
    ocrText,
    normalizedOcr,
    stemOcr,
    ocrTokens: ocrSets.raw,
    ocrStemTokens: ocrSets.stem,
    allTokens,
    allStemTokens,
  };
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
    const descText = stripMarkupAndBase64(item.description || '');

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

          pushRecord(
            createIndexedRecord({
              key: `q::${item.id}::${qIdx}`,
              kind: 'exam_question',
              exam: item,
              examTitle,
              examNumber,
              questionIndex: qIdx,
              questionNumber: qIdx + 1,
              question: q,
              questionText,
              optionsText,
              explanationText,
              descText,
              imagePathText: extractSearchableImagePath(imageUrl, item.fileName),
              sectionId,
              sectionTitle,
              resourceId: item.resourceId || 'general',
              resourceTitle,
              imageUrl,
            })
          );
        });
      } else {
        pushRecord(
          createIndexedRecord({
            key: `exam::${item.id}`,
            kind: 'exam',
            exam: item,
            examTitle,
            examNumber,
            questionIndex: 0,
            questionNumber: 1,
            question: null,
            questionText: descText,
            optionsText: '',
            explanationText: '',
            descText,
            imagePathText: extractSearchableImagePath('', item.fileName),
            sectionId,
            sectionTitle,
            resourceId: item.resourceId || 'general',
            resourceTitle,
            imageUrl: '',
          })
        );
      }
      return;
    }

    if (item.type === 'file' || item.type === 'video') {
      pushRecord(
        createIndexedRecord({
          key: `${item.type}::${item.id}`,
          kind: item.type,
          exam: item,
          examTitle,
          examNumber,
          questionIndex: 0,
          questionNumber: 1,
          question: null,
          questionText: descText,
          optionsText: '',
          explanationText: '',
          descText,
          imagePathText: extractSearchableImagePath(item.url || '', item.fileName),
          sectionId,
          sectionTitle,
          resourceId: item.resourceId || 'general',
          resourceTitle,
          imageUrl: '',
        })
      );
    }
  });

  return records;
}

// ================= 3. STRICT PRECISION RANKED TEXT SEARCH =================

function phraseMatchesField(
  normField: string,
  stemField: string,
  normQuery: string,
  stemQuery: string
): boolean {
  if (!normField) return false;
  if (normField.includes(normQuery)) return true;
  if (stemQuery.length >= 2 && stemField.includes(stemQuery)) return true;
  return false;
}

function tokenMatchesField(
  normField: string,
  stemField: string,
  rawSet: Set<string>,
  stemSet: Set<string>,
  tok: string,
  stem: string
): 'exact' | 'prefix' | null {
  if (!normField) return null;
  if (rawSet.has(tok) || stemSet.has(stem)) return 'exact';
  // Only allow substring/prefix matching for meaningful tokens (>= 2 chars)
  if (stem.length >= 2) {
    if (normField.includes(tok) || stemField.includes(stem)) {
      return 'prefix';
    }
    for (const candidate of stemSet) {
      if (candidate.startsWith(stem)) {
        return 'prefix';
      }
    }
  }
  return null;
}

function formatMatchReasons(reasons: string[]): string {
  const unique = Array.from(new Set(reasons.filter(Boolean)));
  if (unique.length === 0) return 'مطابق في محتوى المنصة';
  if (unique.length === 1) return `مطابق في ${unique[0]}`;
  return `مطابق في ${unique[0]} و${unique[1]}`;
}

function extractOcrSnippetForQuery(ocrText: string, queryTokens: string[]): string {
  if (!ocrText) return '';
  const cleaned = ocrText.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 150) return cleaned;

  const normFull = normalizeArabicMathText(cleaned);
  let anchorIdx = -1;
  for (let i = 0; i < queryTokens.length; i++) {
    const tok = queryTokens[i];
    if (!tok) continue;
    const stem = stripArabicDefiniteArticle(tok);
    const pos = normFull.indexOf(tok) >= 0 ? normFull.indexOf(tok) : normFull.indexOf(stem);
    if (pos >= 0) {
      anchorIdx = Math.round((pos / Math.max(1, normFull.length)) * cleaned.length);
      break;
    }
  }
  if (anchorIdx < 0) return cleaned.slice(0, 150) + '…';
  const start = Math.max(0, anchorIdx - 55);
  const end = Math.min(cleaned.length, anchorIdx + 95);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < cleaned.length ? '…' : '';
  return `${prefix}${cleaned.slice(start, end).trim()}${suffix}`;
}

export function searchQuestionsByText(
  rawQuery: string,
  records: IndexedQuestionRecord[],
  options: { sectionId?: string; examId?: string; maxResults?: number } = {}
): QuestionSearchResult[] {
  const normalizedQuery = normalizeArabicMathText(rawQuery);
  if (!normalizedQuery) return [];

  const maxResults = options.maxResults ?? 60;
  const filterSectionId =
    options.sectionId && options.sectionId !== 'all' ? options.sectionId : null;
  const filterExamId =
    options.examId && options.examId !== 'all' ? options.examId : null;

  const queryStemmed = buildStemmedPhrase(normalizedQuery);
  const queryTokens = tokenizeNormalized(normalizedQuery);
  const queryStemTokens = queryTokens.map(stripArabicDefiniteArticle);

  const explicitQNumMatch = /^(?:سوال|س)\s*(\d{1,4})$/.exec(normalizedQuery);
  const explicitQNum = explicitQNumMatch ? Number(explicitQNumMatch[1]) : null;
  const explicitExamNumMatch = /^(?:اختبار|رقم|نموذج)\s*(\d{1,4})$/.exec(normalizedQuery);
  const explicitExamNum = explicitExamNumMatch ? Number(explicitExamNumMatch[1]) : null;
  const isPureNumberQuery = /^\d{1,4}$/.test(normalizedQuery);
  const pureNumberVal = isPureNumberQuery ? Number(normalizedQuery) : null;

  const results: QuestionSearchResult[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (filterSectionId && rec.sectionId !== filterSectionId) continue;
    if (filterExamId && rec.examId !== filterExamId) continue;

    const isExamKind = rec.kind === 'exam_question' || rec.kind === 'exam';
    const titleFieldLabel =
      rec.kind === 'file'
        ? 'عنوان الملف'
        : rec.kind === 'video'
        ? 'عنوان الفيديو'
        : 'عنوان الاختبار';

    let rankScore = 0;
    const reasons: string[] = [];

    // -------- PRIORITY 1 (+1000): Exact full phrase in OCR image text / question text / exam title / exact number --------
    let exactPhraseInPrimary = false;
    let matchedInOcr = false;
    if (phraseMatchesField(rec.normalizedOcr, rec.stemOcr, normalizedQuery, queryStemmed)) {
      rankScore += 1050;
      reasons.push('نص الصورة (OCR)');
      exactPhraseInPrimary = true;
      matchedInOcr = true;
    }
    if (phraseMatchesField(rec.normalizedQuestion, rec.stemQuestion, normalizedQuery, queryStemmed)) {
      rankScore += 1000;
      reasons.push(rec.kind === 'exam_question' ? 'نص السؤال' : 'الوصف');
      exactPhraseInPrimary = true;
    }
    if (phraseMatchesField(rec.normalizedTitle, rec.stemTitle, normalizedQuery, queryStemmed)) {
      rankScore += 1000;
      reasons.push(titleFieldLabel);
      exactPhraseInPrimary = true;
    }

    if (explicitQNum !== null && rec.kind === 'exam_question' && rec.questionNumber === explicitQNum) {
      rankScore += 1000;
      reasons.push('رقم السؤال');
      exactPhraseInPrimary = true;
    }
    if (explicitExamNum !== null && isExamKind && rec.examNumber === explicitExamNum) {
      rankScore += 1000;
      reasons.push('رقم الاختبار');
      exactPhraseInPrimary = true;
    }
    if (isPureNumberQuery && pureNumberVal !== null && isExamKind) {
      if (rec.kind === 'exam_question' && rec.questionNumber === pureNumberVal) {
        rankScore += 1000;
        reasons.push('رقم السؤال');
        exactPhraseInPrimary = true;
      } else if (rec.examNumber === pureNumberVal) {
        rankScore += 950;
        reasons.push('رقم الاختبار');
        exactPhraseInPrimary = true;
      }
    }

    // Exact phrase inside secondary fields
    if (phraseMatchesField(rec.normalizedOptions, rec.stemOptions, normalizedQuery, queryStemmed)) {
      rankScore += 420;
      reasons.push('الخيارات');
    }
    if (phraseMatchesField(rec.normalizedExplanation, rec.stemExplanation, normalizedQuery, queryStemmed)) {
      rankScore += 340;
      reasons.push('الشرح');
    }
    if (phraseMatchesField(rec.normalizedResource, rec.stemResource, normalizedQuery, queryStemmed)) {
      rankScore += 280;
      reasons.push('اسم المصدر');
    }
    if (phraseMatchesField(rec.normalizedSection, rec.stemSection, normalizedQuery, queryStemmed)) {
      rankScore += 240;
      reasons.push('اسم القسم');
    }
    if (phraseMatchesField(rec.normalizedDesc, rec.stemDesc, normalizedQuery, queryStemmed)) {
      rankScore += 300;
      reasons.push('وصف الاختبار');
    }
    if (phraseMatchesField(rec.normalizedImagePath, rec.stemImagePath, normalizedQuery, queryStemmed)) {
      rankScore += 260;
      reasons.push('اسم الصورة / الملف');
    }

    // -------- PRIORITY 2 (+500) & PRIORITY 3 (Exact per-token match — NO random/bigram fallback) --------
    let matchedTokenCount = 0;
    let matchedInPrimaryCount = 0;
    let meaningfulTokenHit = false;

    for (let tIdx = 0; tIdx < queryTokens.length; tIdx++) {
      const tok = queryTokens[tIdx];
      const stem = queryStemTokens[tIdx];
      if (!tok) continue;

      const hitQ = tokenMatchesField(
        rec.normalizedQuestion,
        rec.stemQuestion,
        rec.questionTokens,
        rec.questionStemTokens,
        tok,
        stem
      );
      const hitT = tokenMatchesField(
        rec.normalizedTitle,
        rec.stemTitle,
        rec.titleTokens,
        rec.titleStemTokens,
        tok,
        stem
      );
      const hitO = tokenMatchesField(
        rec.normalizedOptions,
        rec.stemOptions,
        rec.optionsTokens,
        rec.optionsStemTokens,
        tok,
        stem
      );
      const hitE = tokenMatchesField(
        rec.normalizedExplanation,
        rec.stemExplanation,
        rec.explanationTokens,
        rec.explanationStemTokens,
        tok,
        stem
      );
      const hitR = tokenMatchesField(
        rec.normalizedResource,
        rec.stemResource,
        rec.resourceTokens,
        rec.resourceStemTokens,
        tok,
        stem
      );
      const hitS = tokenMatchesField(
        rec.normalizedSection,
        rec.stemSection,
        rec.sectionTokens,
        rec.sectionStemTokens,
        tok,
        stem
      );
      const hitD = tokenMatchesField(
        rec.normalizedDesc,
        rec.stemDesc,
        rec.descTokens,
        rec.descStemTokens,
        tok,
        stem
      );
      const hitP = tokenMatchesField(
        rec.normalizedImagePath,
        rec.stemImagePath,
        rec.imagePathTokens,
        rec.imagePathStemTokens,
        tok,
        stem
      );

      const hitOcr = tokenMatchesField(
        rec.normalizedOcr,
        rec.stemOcr,
        rec.ocrTokens,
        rec.ocrStemTokens,
        tok,
        stem
      );

      if (hitQ || hitT || hitO || hitE || hitR || hitS || hitD || hitP || hitOcr) {
        matchedTokenCount += 1;
        if (stem.length >= 2 || queryTokens.length === 1) {
          meaningfulTokenHit = true;
        }
        if (hitOcr) {
          matchedInPrimaryCount += 1;
          matchedInOcr = true;
          rankScore += hitOcr === 'exact' ? 125 : 90;
          reasons.push('نص الصورة (OCR)');
        }
        if (hitQ) {
          matchedInPrimaryCount += 1;
          rankScore += hitQ === 'exact' ? 120 : 85;
          reasons.push(rec.kind === 'exam_question' ? 'نص السؤال' : 'الوصف');
        }
        if (hitT) {
          matchedInPrimaryCount += 1;
          rankScore += hitT === 'exact' ? 120 : 85;
          reasons.push(titleFieldLabel);
        }
        if (hitO) {
          rankScore += hitO === 'exact' ? 75 : 50;
          reasons.push('الخيارات');
        }
        if (hitE) {
          rankScore += hitE === 'exact' ? 65 : 40;
          reasons.push('الشرح');
        }
        if (hitD) {
          rankScore += hitD === 'exact' ? 60 : 35;
          reasons.push('وصف الاختبار');
        }
        if (hitP) {
          rankScore += hitP === 'exact' ? 55 : 35;
          reasons.push('اسم الصورة / الملف');
        }
        if (hitR) {
          rankScore += hitR === 'exact' ? 45 : 30;
          reasons.push('اسم المصدر');
        }
        if (hitS) {
          rankScore += hitS === 'exact' ? 40 : 25;
          reasons.push('اسم القسم');
        }
      }
    }

    const allTokensMatched =
      queryTokens.length >= 2 && matchedTokenCount === queryTokens.length;

    if (allTokensMatched) {
      rankScore += 500;
      if (matchedInPrimaryCount >= queryTokens.length) {
        rankScore += 250;
      }
    }

    // Strict relevance gate: NEVER return an item that does not actually contain the searched word(s)
    const hasValidMatch =
      exactPhraseInPrimary ||
      allTokensMatched ||
      (rankScore > 0 && meaningfulTokenHit);

    if (!hasValidMatch) continue;

    // Slight tie-breaker so questions with exact phrase/image sit cleanly at the top
    if (rec.kind === 'exam_question' && rec.imageUrl) {
      rankScore += 2;
    }

    // Calibrated display percentage reflecting true match tier
    let displayScore: number;
    let matchLabel: string;
    if (exactPhraseInPrimary) {
      displayScore = 100;
      matchLabel = 'تطابق كامل';
    } else if (allTokensMatched) {
      displayScore = matchedInPrimaryCount >= queryTokens.length ? 95 : 88;
      matchLabel = 'تطابق جميع الكلمات';
    } else if (rankScore >= 240) {
      displayScore = Math.min(84, Math.round(62 + (matchedTokenCount / Math.max(1, queryTokens.length)) * 22));
      matchLabel = 'تطابق قوي';
    } else {
      displayScore = Math.min(72, Math.max(35, Math.round(30 + (matchedTokenCount / Math.max(1, queryTokens.length)) * 42)));
      matchLabel = 'تطابق جزئي دقيق';
    }

    results.push({
      record: rec,
      score: displayScore,
      rankScore,
      matchType: 'text',
      matchLabel,
      matchReason: formatMatchReasons(reasons),
      ocrSnippet: matchedInOcr ? extractOcrSnippetForQuery(rec.ocrText, queryTokens) : undefined,
    });
  }

  // Sort strictly highest rankScore first (uncapped!)
  results.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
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

// ================= 4. STANDARDIZED GRAYSCALE VISUAL FINGERPRINTING =================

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

export function computeCatalogVersionKey(records: IndexedQuestionRecord[]): string {
  const imageKeys = records
    .filter((r) => Boolean(r.imageUrl))
    .map((r) => `${r.key}|${getFingerprintUrlKey(r.imageUrl)}`)
    .sort();
  let h = 2166136261;
  for (let i = 0; i < imageKeys.length; i++) {
    const s = imageKeys[i];
    for (let j = 0; j < s.length; j++) {
      h ^= s.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
  }
  return `v4-${imageKeys.length}-${(h >>> 0).toString(36)}`;
}

function saveVisualManifest(versionKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VISUAL_MANIFEST_LS_KEY, JSON.stringify({ versionKey, updatedAt: Date.now() }));
  } catch {}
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
          if (fp && fp.key && fp.dHash && fp.vHash && fp.aHash && Array.isArray(fp.thumb32)) {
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

function normalizeImageUrlForExactMatch(url: string): string {
  const raw = (url || '').trim();
  if (!raw || raw.startsWith('data:image/') || raw.startsWith('blob:')) return '';
  try {
    const parsed = new URL(raw, window.location.origin);
    parsed.hash = '';
    return parsed.href.toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

function getFingerprintUrlKey(url: string): string {
  if (url.startsWith('data:image/')) {
    let h = 2166136261;
    const step = Math.max(1, Math.floor(url.length / 240));
    for (let i = 0; i < url.length; i += step) {
      h ^= url.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `data:${url.length}:${(h >>> 0).toString(36)}`;
  }
  return url.slice(0, 280);
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function computeSha256HexFromSource(src: string, img?: HTMLImageElement | null): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    let bytes: Uint8Array | null = null;
    if (src.startsWith('data:image/')) {
      bytes = dataUrlToBytes(src);
    } else if (src.startsWith('blob:')) {
      const res = await fetch(src).catch(() => null);
      if (res && res.ok) {
        bytes = new Uint8Array(await res.arrayBuffer());
      }
    }
    if (bytes && bytes.byteLength > 0) {
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    // Fallback for external/CORS-proxied images already loaded cleanly into readable canvas:
    // hash canonical 64x64 pixel RGBA signature so re-saved identical images match deterministically
    if (img && isCanvasReadable(img)) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 64, 64);
        ctx.drawImage(img, 0, 0, 64, 64);
        const px = ctx.getImageData(0, 0, 64, 64).data;
        const copy = new Uint8Array(px.length);
        copy.set(px);
        const digest = await crypto.subtle.digest('SHA-256', copy.buffer as ArrayBuffer);
        return `px:${Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')}`;
      }
    }
    return '';
  } catch {
    return '';
  }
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
      }, 6500);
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

/**
 * Exact Hamming distance between two equal-length hex bit strings.
 * Lower distance = CLOSER match (0 means identical!).
 */
export function hammingDistance(hexA: string, hexB: string): number {
  const len = Math.min(hexA.length, hexB.length);
  if (len === 0) return 64;
  let dist = 0;
  for (let i = 0; i < len; i++) {
    let x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

function hammingSimilarityFromHex(hexA: string, hexB: string): { distance: number; similarity: number } {
  const len = Math.min(hexA.length, hexB.length);
  if (len === 0) return { distance: 64, similarity: 0 };
  const distance = hammingDistance(hexA, hexB);
  const totalBits = len * 4;
  return {
    distance,
    similarity: Math.max(0, Math.min(1, 1 - distance / totalBits)),
  };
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
  const rawCos = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  // Clamp negative correlations to 0 so dissimilar images never get inflated scores
  return Math.max(0, Math.min(1, rawCos));
}

interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function diagramGridSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < len; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= len;
  meanB /= len;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < len; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  if (varA <= 1e-4 || varB <= 1e-4) {
    return cosineSimilarity(a, b);
  }
  const r = cov / Math.sqrt(varA * varB);
  return Math.max(0, Math.min(1, r));
}

function isCanvasReadable(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 4, 4);
    ctx.getImageData(0, 0, 4, 4);
    c.width = 0;
    c.height = 0;
    return true;
  } catch {
    return false;
  }
}

function detectTrimmedBounds(img: HTMLImageElement): CropRect {
  try {
    const probeW = 96;
    const probeH = 96;
    const canvas = document.createElement('canvas');
    canvas.width = probeW;
    canvas.height = probeH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, probeW, probeH);
    ctx.drawImage(img, 0, 0, probeW, probeH);
    const data = ctx.getImageData(0, 0, probeW, probeH).data;

    // Median luminance along outer border pixels robustly ignores JPEG shadows & rounded corners
    const borderLums: number[] = [];
    for (let x = 0; x < probeW; x += 2) {
      const topIdx = x * 4;
      const botIdx = ((probeH - 1) * probeW + x) * 4;
      borderLums.push(0.299 * data[topIdx] + 0.587 * data[topIdx + 1] + 0.114 * data[topIdx + 2]);
      borderLums.push(0.299 * data[botIdx] + 0.587 * data[botIdx + 1] + 0.114 * data[botIdx + 2]);
    }
    for (let y = 0; y < probeH; y += 2) {
      const leftIdx = y * probeW * 4;
      const rightIdx = (y * probeW + (probeW - 1)) * 4;
      borderLums.push(0.299 * data[leftIdx] + 0.587 * data[leftIdx + 1] + 0.114 * data[leftIdx + 2]);
      borderLums.push(0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2]);
    }
    borderLums.sort((a, b) => a - b);
    const bgLum = borderLums[Math.floor(borderLums.length / 2)] ?? 255;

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

    canvas.width = 0;
    canvas.height = 0;

    if (maxX <= minX + 4 || maxY <= minY + 4) {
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
      sw: Math.max(12, Math.floor((x1 - x0) * img.naturalWidth)),
      sh: Math.max(12, Math.floor((y1 - y0) * img.naturalHeight)),
    };
  } catch {
    return { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  }
}

/**
 * Converts any image + crop rect into a standardized 64x64 grayscale Float32Array
 * with robust percentile contrast/lighting normalization (0..255).
 * When preserveAspect=true, centers the trimmed diagram inside a clean white square (ideal for external crops!).
 */
function toNormalizedGray64(
  img: HTMLImageElement,
  rect: CropRect,
  invert: boolean,
  preserveAspect = false
): Float32Array | null {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Fill with white before draw so transparent PNGs never turn pure black
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  if (preserveAspect) {
    const scale = Math.min(size / Math.max(1, rect.sw), size / Math.max(1, rect.sh));
    const dw = Math.max(4, rect.sw * scale);
    const dh = Math.max(4, rect.sh * scale);
    const dx = (size - dw) / 2;
    const dy = (size - dh) / 2;
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, dx, dy, dw, dh);
  } else {
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, size, size);
  }

  const data = ctx.getImageData(0, 0, size, size).data;
  canvas.width = 0;
  canvas.height = 0;

  const gray = new Float32Array(size * size);
  const sorted = new Float32Array(size * size);

  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    let lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    if (invert) lum = 255 - lum;
    gray[i] = lum;
    sorted[i] = lum;
  }

  sorted.sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];
  const span = hi - lo;

  // Reject completely blank/uniform images so we never index empty canvases
  if (span < 8) {
    return null;
  }

  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.max(0, Math.min(255, ((gray[i] - lo) / span) * 255));
  }

  return gray;
}

/**
 * Area-average downsamples a standardized 64x64 grayscale image to (outW x outH).
 */
function areaDownsample(gray64: Float32Array, outW: number, outH: number): number[] {
  const srcSize = 64;
  const out = new Array<number>(outW * outH);
  for (let y = 0; y < outH; y++) {
    const y0 = Math.floor((y * srcSize) / outH);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * srcSize) / outH));
    for (let x = 0; x < outW; x++) {
      const x0 = Math.floor((x * srcSize) / outW);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * srcSize) / outW));
      let sum = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        const rowOffset = sy * srcSize;
        for (let sx = x0; sx < x1; sx++) {
          sum += gray64[rowOffset + sx];
          count += 1;
        }
      }
      out[y * outW + x] = count > 0 ? sum / count : 0;
    }
  }
  return out;
}

function computeThumbnailMse(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 255 * 255;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sumSq += diff * diff;
  }
  return sumSq / len;
}

function computeSignatureFromRect(
  key: string,
  urlKey: string,
  normalizedUrl: string,
  sha256: string,
  img: HTMLImageElement,
  rect: CropRect,
  invert: boolean,
  preserveAspect = false
): VisualFingerprint | null {
  const gray64 = toNormalizedGray64(img, rect, invert, preserveAspect);
  if (!gray64) return null;

  // 1. Horizontal gradient hash (dHash 9x8 -> 64 bits)
  const dSample = areaDownsample(gray64, 9, 8);
  const dBits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      dBits.push(dSample[y * 9 + x] > dSample[y * 9 + x + 1] ? 1 : 0);
    }
  }

  // 2. Vertical gradient hash (vHash 8x9 -> 64 bits)
  const vSample = areaDownsample(gray64, 8, 9);
  const vBits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      vBits.push(vSample[y * 8 + x] > vSample[(y + 1) * 8 + x] ? 1 : 0);
    }
  }

  // 3. Mean-relative average hash (aHash 8x8 -> 64 bits)
  const aSample = areaDownsample(gray64, 8, 8);
  const aMean = aSample.reduce((acc, v) => acc + v, 0) / aSample.length;
  const aBits = aSample.map((v) => (v >= aMean ? 1 : 0));

  // 4. Compact 12x12 diagram layout grid (144 ints 0..255) for correlation matching across external sources
  const g12Sample = areaDownsample(gray64, 12, 12);
  const grid12 = g12Sample.map((v) => Math.max(0, Math.min(255, Math.round(v))));

  // 5. Compact 32x32 normalized grayscale thumbnail for exact pixel MSE shortcut
  const tSample = areaDownsample(gray64, 32, 32);
  const thumb32 = tSample.map((v) => Math.max(0, Math.min(255, Math.round(v))));

  return {
    key,
    urlKey,
    normalizedUrl,
    sha256,
    dHash: bitsToHex(dBits),
    vHash: bitsToHex(vBits),
    aHash: bitsToHex(aBits),
    grid12,
    thumb32,
    aspectRatio: rect.sw / Math.max(1, rect.sh),
    updatedAt: Date.now(),
  };
}

type FingerprintComputeStatus = 'ok' | 'cors_blocked' | 'failed';

interface FingerprintComputeResult {
  status: FingerprintComputeStatus;
  fingerprints: VisualFingerprint[] | null;
}

async function loadReadableImageWithStatus(
  src: string
): Promise<{ img: HTMLImageElement | null; status: 'ok' | 'cors_blocked' | 'failed' }> {
  const isData = src.startsWith('data:image/');
  const isBlob = src.startsWith('blob:');
  const isLocal = src.startsWith('/');
  const isExternalHttp = src.startsWith('http://') || src.startsWith('https://');

  let sawCorsTaint = false;
  let img = await loadImageElement(src, isData || isBlob || isLocal ? undefined : 'anonymous');

  if (img && !isCanvasReadable(img)) {
    sawCorsTaint = true;
    img = null;
  }

  if (!img && isExternalHttp) {
    const candidates: string[] = [];
    const prodProxy = getExternalImageProxyUrl(src);
    if (prodProxy) candidates.push(prodProxy);
    const devProxy = `/api/image-proxy?url=${encodeURIComponent(src)}`;
    if (!candidates.includes(devProxy)) candidates.push(devProxy);

    for (const proxyUrl of candidates) {
      const proxied = await loadImageElement(proxyUrl, 'anonymous');
      if (proxied && isCanvasReadable(proxied)) {
        img = proxied;
        break;
      }
      if (proxied && !isCanvasReadable(proxied)) {
        sawCorsTaint = true;
      }
    }
  }

  if (!img) {
    return {
      img: null,
      status: sawCorsTaint || isExternalHttp ? 'cors_blocked' : 'failed',
    };
  }

  if (!isCanvasReadable(img)) {
    return { img: null, status: 'cors_blocked' };
  }

  return { img, status: 'ok' };
}

/**
 * Shared CORS-safe readable image loader (reused by local OCR Web Worker pipeline).
 */
export async function loadReadableImageElement(src: string): Promise<HTMLImageElement | null> {
  const res = await loadReadableImageWithStatus(src);
  return res.img;
}

async function computeFingerprintsForImageUrl(
  key: string,
  src: string,
  includeVariants: boolean,
  originalUrl?: string
): Promise<FingerprintComputeResult> {
  const loaded = await loadReadableImageWithStatus(src);
  if (loaded.status !== 'ok' || !loaded.img) {
    return { status: loaded.status === 'cors_blocked' ? 'cors_blocked' : 'failed', fingerprints: null };
  }
  const img = loaded.img;

  const fullRect: CropRect = { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  try {
    const trimmedRect = detectTrimmedBounds(img);
    const urlKey = getFingerprintUrlKey(originalUrl || src);
    const normalizedUrl = normalizeImageUrlForExactMatch(originalUrl || src);
    const sha256 = await computeSha256HexFromSource(src, img);

    const primary = computeSignatureFromRect(key, urlKey, normalizedUrl, sha256, img, trimmedRect, false, true);
    const trimmedStretched = computeSignatureFromRect(`${key}_str`, urlKey, normalizedUrl, sha256, img, trimmedRect, false, false);
    const fullFp = computeSignatureFromRect(`${key}_raw`, urlKey, normalizedUrl, sha256, img, fullRect, false, true);

    if (!includeVariants) {
      const chosen = primary ?? trimmedStretched ?? fullFp;
      if (!chosen) return { status: 'failed', fingerprints: null };
      return {
        status: 'ok',
        fingerprints: [{ ...chosen, key }],
      };
    }

    const variants: VisualFingerprint[] = [];
    if (primary) variants.push(primary);
    if (trimmedStretched) variants.push(trimmedStretched);
    const cropDiff =
      Math.abs(trimmedRect.sw - fullRect.sw) > fullRect.sw * 0.05 ||
      Math.abs(trimmedRect.sh - fullRect.sh) > fullRect.sh * 0.05;
    if (fullFp && (cropDiff || variants.length === 0)) {
      variants.push(fullFp);
    }
    const invertedFp = computeSignatureFromRect(`${key}_inv`, urlKey, normalizedUrl, sha256, img, trimmedRect, true, true);
    if (invertedFp) variants.push(invertedFp);

    if (variants.length === 0) {
      return { status: 'failed', fingerprints: null };
    }
    return { status: 'ok', fingerprints: variants };
  } catch {
    return { status: 'cors_blocked', fingerprints: null };
  }
}

function compareSinglePair(a: VisualFingerprint, b: VisualFingerprint): {
  score: number;
  dHashDist: number;
  aHashDist: number;
  vHashDist: number;
  mse: number;
  aspectSimilarity: number;
  exactMatchMethod?: 'sha256' | 'url' | 'pixel_mse';
} {
  // Tier 0: Exact match shortcuts (SHA-256 / exact normalized URL)
  if (a.sha256 && b.sha256 && a.sha256 === b.sha256) {
    return {
      score: 100,
      dHashDist: 0,
      aHashDist: 0,
      vHashDist: 0,
      mse: 0,
      aspectSimilarity: 100,
      exactMatchMethod: 'sha256',
    };
  }
  if (a.normalizedUrl && b.normalizedUrl && a.normalizedUrl === b.normalizedUrl) {
    return {
      score: 100,
      dHashDist: 0,
      aHashDist: 0,
      vHashDist: 0,
      mse: 0,
      aspectSimilarity: 100,
      exactMatchMethod: 'url',
    };
  }

  // Lower Hamming distance = CLOSER match (0 = exact)
  const d = hammingSimilarityFromHex(a.dHash, b.dHash);
  const v = hammingSimilarityFromHex(a.vHash, b.vHash);
  const ah = hammingSimilarityFromHex(a.aHash, b.aHash);
  const gridSim = diagramGridSimilarity(a.grid12 || [], b.grid12 || []);
  const mse = Math.round(computeThumbnailMse(a.thumb32, b.thumb32));

  const arA = Math.max(0.05, a.aspectRatio || 1);
  const arB = Math.max(0.05, b.aspectRatio || 1);
  const arRatio = Math.min(arA, arB) / Math.max(arA, arB);
  const softAr = Math.pow(arRatio, 0.75);

  // Near-identical normalized pixels (re-saved / compressed copy of same question!)
  if (mse <= 20 && d.distance <= 2) {
    return {
      score: 100,
      dHashDist: d.distance,
      aHashDist: ah.distance,
      vHashDist: v.distance,
      mse,
      aspectSimilarity: Math.round(arRatio * 100),
      exactMatchMethod: 'pixel_mse',
    };
  }

  // Hybrid similarity tuned for external screenshots & cropped diagrams:
  // dHash (28%) + 12x12 layout correlation (28%) + aHash (18%) + vHash (12%) + soft aspect ratio (14%)
  const rawScore =
    d.similarity * 0.28 +
    gridSim * 0.28 +
    ah.similarity * 0.18 +
    v.similarity * 0.12 +
    softAr * 0.14;

  return {
    score: Math.max(0, Math.min(99, Math.round(rawScore * 100))),
    dHashDist: d.distance,
    aHashDist: ah.distance,
    vHashDist: v.distance,
    mse,
    aspectSimilarity: Math.round(arRatio * 100),
  };
}

function compareQueryVariantsToIndexed(
  variants: VisualFingerprint[],
  indexed: VisualFingerprint
): {
  score: number;
  dHashDist: number;
  aHashDist: number;
  vHashDist: number;
  mse: number;
  aspectSimilarity: number;
  exactMatchMethod?: 'sha256' | 'url' | 'pixel_mse';
} {
  let best: {
    score: number;
    dHashDist: number;
    aHashDist: number;
    vHashDist: number;
    mse: number;
    aspectSimilarity: number;
    exactMatchMethod?: 'sha256' | 'url' | 'pixel_mse';
  } = {
    score: -1,
    dHashDist: 64,
    aHashDist: 64,
    vHashDist: 64,
    mse: 255 * 255,
    aspectSimilarity: 0,
  };

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const isInverted = v.key.endsWith('_inv');
    const cmp = compareSinglePair(v, indexed);
    if (cmp.exactMatchMethod) {
      return cmp;
    }
    const adjustedScore = cmp.score - (isInverted ? 2 : 0);

    if (
      adjustedScore > best.score ||
      (adjustedScore === best.score && cmp.mse < best.mse) ||
      (adjustedScore === best.score && cmp.mse === best.mse && cmp.dHashDist < best.dHashDist)
    ) {
      best = {
        ...cmp,
        score: adjustedScore,
      };
    }
  }

  return {
    ...best,
    score: Math.max(0, best.score),
  };
}

function imageMatchLabelAndReason(
  score: number,
  dHashDist: number,
  aHashDist: number,
  mse: number,
  exactMatchMethod?: 'sha256' | 'url' | 'pixel_mse'
): {
  label: string;
  reason: string;
  confidence: ImageMatchConfidence;
} {
  if (exactMatchMethod === 'sha256') {
    return {
      label: 'تطابق مؤكد',
      reason: 'تطابق مباشر ببصمة الملف الدقيقة (SHA-256) 100%',
      confidence: 'exact',
    };
  }
  if (exactMatchMethod === 'url') {
    return {
      label: 'تطابق مؤكد',
      reason: 'تطابق مباشر برابط الصورة داخل المنصة 100%',
      confidence: 'exact',
    };
  }
  if (exactMatchMethod === 'pixel_mse' || score >= 96) {
    return {
      label: 'تطابق مؤكد',
      reason: `تطابق بصري شبه مطابق (MSE: ${mse} · dHash: ${dHashDist}/64)`,
      confidence: 'exact',
    };
  }
  if (score >= 74) {
    return {
      label: 'تطابق عالي',
      reason: `تطابق عالي (dHash: ${dHashDist}/64 · aHash: ${aHashDist}/64 · شبكة 12×12)`,
      confidence: 'strong',
    };
  }
  if (score >= MIN_IMAGE_MATCH_SCORE) {
    return {
      label: 'رسمة مشابهة',
      reason: `رسمة مشابهة (dHash: ${dHashDist}/64 · aHash: ${aHashDist}/64 · شبكة 12×12)`,
      confidence: 'possible',
    };
  }
  return {
    label: 'تشابه ضعيف',
    reason: `أقرب صورة تشخيصياً — مسافة بعيدة (dHash: ${dHashDist}/64 · MSE: ${mse})`,
    confidence: 'weak',
  };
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
    corsBlockedKeySet.clear();
    failedKeySet.clear();
  }

  const withImages = records.filter((r) => Boolean(r.imageUrl));
  const totalExams = new Set(
    records
      .filter((r) => r.kind === 'exam_question' || r.kind === 'exam')
      .map((r) => r.examId)
  ).size;
  const examQuestionRecords = records.filter((r) => r.kind === 'exam_question');
  const totalQuestions = examQuestionRecords.length;
  const questionsWithText = examQuestionRecords.filter((r) => r.normalizedQuestion.length > 0).length;
  const imageOnlyQuestions = examQuestionRecords.filter(
    (r) => r.normalizedQuestion.length === 0 && Boolean(r.imageUrl)
  ).length;
  const totalMediaItems = records.filter((r) => r.kind === 'file' || r.kind === 'video').length;

  let uncachedPacks = 0;
  let corsBlockedImages = 0;
  let failedImages = 0;
  let indexedImages = 0;
  const toProcess: IndexedQuestionRecord[] = [];

  for (let i = 0; i < withImages.length; i++) {
    const rec = withImages[i];
    const existing = memoryFingerprintCache.get(rec.key);
    const expectedUrlKey = getFingerprintUrlKey(rec.imageUrl);
    if (!options.forceRebuild && existing && existing.urlKey === expectedUrlKey) {
      indexedImages += 1;
      corsBlockedKeySet.delete(rec.key);
      failedKeySet.delete(rec.key);
      continue;
    }
    toProcess.push(rec);
  }

  const totalToProcess = toProcess.length;
  let done = 0;
  const pendingWrites: VisualFingerprint[] = [];
  const concurrency = 4;

  const cacheVersionKey = computeCatalogVersionKey(records);

  const makeStats = (): VisualIndexStats => ({
    totalItems: records.length,
    totalExams,
    totalQuestions,
    questionsWithText,
    imageOnlyQuestions,
    totalMediaItems,
    totalWithImages: withImages.length,
    indexedImages,
    corsBlockedImages,
    uncachedPacks,
    failedImages,
    cacheVersionKey,
  });

  options.onProgress?.({ ...makeStats(), done, total: totalToProcess });

  const processOne = async (rec: IndexedQuestionRecord) => {
    if (options.signal?.aborted) return;
    try {
      // Strictly local-only resolution — 0 Firestore server reads!
      const localSrc = await getCachedExamImageUrlLocalOnly(rec.imageUrl);
      if (!localSrc) {
        if (isExamImagePackUrl(rec.imageUrl)) {
          uncachedPacks += 1;
        } else {
          failedImages += 1;
          failedKeySet.add(rec.key);
        }
        return;
      }
      if (!isValidImageSource(localSrc)) {
        failedImages += 1;
        failedKeySet.add(rec.key);
        return;
      }

      const computed = await computeFingerprintsForImageUrl(rec.key, localSrc, false, rec.imageUrl);
      if (computed.status === 'ok' && computed.fingerprints && computed.fingerprints[0]) {
        const fp: VisualFingerprint = {
          ...computed.fingerprints[0],
          urlKey: getFingerprintUrlKey(rec.imageUrl),
          normalizedUrl: normalizeImageUrlForExactMatch(rec.imageUrl),
        };
        memoryFingerprintCache.set(rec.key, fp);
        corsBlockedKeySet.delete(rec.key);
        failedKeySet.delete(rec.key);
        pendingWrites.push(fp);
        indexedImages += 1;
      } else if (computed.status === 'cors_blocked') {
        corsBlockedImages += 1;
        corsBlockedKeySet.add(rec.key);
      } else {
        failedImages += 1;
        failedKeySet.add(rec.key);
      }
    } catch {
      failedImages += 1;
      failedKeySet.add(rec.key);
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

  saveVisualManifest(cacheVersionKey);
  return makeStats();
}

function computeOcrTextSimilarity(
  queryOcrNorm: string,
  queryOcrStems: string[],
  candidateOcrNorm: string,
  candidateOcrStems: Set<string>
): number {
  if (!queryOcrNorm || !candidateOcrNorm || queryOcrStems.length === 0 || candidateOcrStems.size === 0) {
    return 0;
  }

  // Exact substring containment (very strong signal for cropped screenshots!)
  const queryStemPhrase = queryOcrStems.join(' ');
  const candStemPhrase = buildStemmedPhrase(candidateOcrNorm);
  if (queryOcrNorm.length >= 10 && candidateOcrNorm.includes(queryOcrNorm)) {
    return 96;
  }
  if (queryStemPhrase.length >= 10 && candStemPhrase.includes(queryStemPhrase)) {
    return 92;
  }

  // Meaningful token overlap (ignore 1-char noise from OCR)
  const meaningfulQuery = Array.from(new Set(queryOcrStems.filter((t) => t.length >= 2)));
  if (meaningfulQuery.length === 0) return 0;

  let hits = 0;
  for (let i = 0; i < meaningfulQuery.length; i++) {
    const tok = meaningfulQuery[i];
    if (candidateOcrStems.has(tok) || (tok.length >= 3 && candStemPhrase.includes(tok))) {
      hits += 1;
    }
  }
  if (hits === 0) return 0;

  const queryCoverage = hits / meaningfulQuery.length;
  const candCoverage = hits / Math.max(1, candidateOcrStems.size);

  // Guard against weak single-word coincidences (e.g. only "أوجد" matching 100 questions)
  if (hits === 1 && meaningfulQuery.length >= 3) {
    return 0;
  }

  const blended = queryCoverage * 0.72 + candCoverage * 0.28;
  return Math.max(0, Math.min(95, Math.round(blended * 100)));
}

export async function searchQuestionsByImageDataUrl(
  queryDataUrl: string,
  records: IndexedQuestionRecord[],
  options: {
    sectionId?: string;
    examId?: string;
    queryOriginalUrl?: string;
    queryOcrText?: string;
    topK?: number;
    minScore?: number;
  } = {}
): Promise<{
  results: QuestionSearchResult[];
  topDiagnosticResults: QuestionSearchResult[];
  comparedCount: number;
  totalIndexedCount: number;
  corsBlockedCount: number;
  uncachedPacks: number;
  bestScore: number;
  bestDistance: number | null;
}> {
  await preloadVisualFingerprintsFromIdb();

  const totalIndexedCount = records.reduce(
    (acc, r) => (r.imageUrl && memoryFingerprintCache.has(r.key) ? acc + 1 : acc),
    0
  );

  const queryOcrNorm = options.queryOcrText ? normalizeArabicMathText(options.queryOcrText) : '';
  const queryOcrStems = queryOcrNorm
    ? tokenizeNormalized(queryOcrNorm).map(stripArabicDefiniteArticle)
    : [];

  const queryRes = await computeFingerprintsForImageUrl(
    '__query__',
    queryDataUrl,
    true,
    options.queryOriginalUrl
  );
  if (
    (queryRes.status !== 'ok' || !queryRes.fingerprints || queryRes.fingerprints.length === 0) &&
    !queryOcrNorm
  ) {
    return {
      results: [],
      topDiagnosticResults: [],
      comparedCount: 0,
      totalIndexedCount,
      corsBlockedCount: 0,
      uncachedPacks: 0,
      bestScore: 0,
      bestDistance: null,
    };
  }

  const filterSectionId =
    options.sectionId && options.sectionId !== 'all' ? options.sectionId : null;
  const filterExamId =
    options.examId && options.examId !== 'all' ? options.examId : null;
  const maxResults = options.topK ?? 12;
  const minScore = options.minScore ?? MIN_IMAGE_MATCH_SCORE;

  let comparedCount = 0;
  let corsBlockedCount = 0;
  let uncachedPacks = 0;
  let bestScore = 0;
  let bestDistance: number | null = null;
  const allScored: QuestionSearchResult[] = [];

  const queryVariants = queryRes.status === 'ok' && queryRes.fingerprints ? queryRes.fingerprints : [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec.imageUrl) continue;
    if (filterSectionId && rec.sectionId !== filterSectionId) continue;
    if (filterExamId && rec.examId !== filterExamId) continue;

    const fp = memoryFingerprintCache.get(rec.key);

    // Compute OCR fusion score against cached image OCR text (+ written questionText if present)
    const combinedNormText = `${rec.normalizedOcr} ${rec.normalizedQuestion}`.trim();
    const combinedStemSet = new Set<string>([
      ...rec.ocrStemTokens,
      ...rec.questionStemTokens,
    ]);
    const ocrMatchScore = queryOcrNorm
      ? computeOcrTextSimilarity(queryOcrNorm, queryOcrStems, combinedNormText, combinedStemSet)
      : 0;

    if (!fp && ocrMatchScore < 42) {
      if (corsBlockedKeySet.has(rec.key)) {
        corsBlockedCount += 1;
      } else if (isExamImagePackUrl(rec.imageUrl)) {
        uncachedPacks += 1;
      }
      continue;
    }

    comparedCount += 1;

    let visualScore = 0;
    let dHashDist = 64;
    let aHashDist = 64;
    let vHashDist = 64;
    let mse = 255 * 255;
    let aspectSimilarity = 0;
    let exactMatchMethod: 'sha256' | 'url' | 'pixel_mse' | undefined;

    if (fp && queryVariants.length > 0) {
      const cmp = compareQueryVariantsToIndexed(queryVariants, fp);
      visualScore = cmp.score;
      dHashDist = cmp.dHashDist;
      aHashDist = cmp.aHashDist;
      vHashDist = cmp.vHashDist;
      mse = cmp.mse;
      aspectSimilarity = cmp.aspectSimilarity;
      exactMatchMethod = cmp.exactMatchMethod;
    }

    // Fuse visual score with OCR match when exact match isn't already 100%
    let finalScore = visualScore;
    let usedOcrBoost = false;
    if (!exactMatchMethod && ocrMatchScore >= 42) {
      if (fp && visualScore >= 40) {
        finalScore = Math.max(visualScore, Math.round(visualScore * 0.52 + ocrMatchScore * 0.48));
      } else {
        // Strong cropped-screenshot rescue via OCR text match
        finalScore = Math.max(visualScore, Math.round(ocrMatchScore * 0.9));
      }
      usedOcrBoost = true;
    }

    if (
      finalScore > bestScore ||
      (finalScore === bestScore && (bestDistance === null || dHashDist < bestDistance))
    ) {
      bestScore = finalScore;
      bestDistance = dHashDist;
    }

    const meta = imageMatchLabelAndReason(
      finalScore,
      dHashDist,
      aHashDist,
      mse,
      exactMatchMethod
    );

    const reasonText =
      usedOcrBoost && !exactMatchMethod
        ? `${meta.reason} · تطابق نص OCR بنسبة ${ocrMatchScore}%`
        : meta.reason;

    const confidence: ImageMatchConfidence = exactMatchMethod
      ? 'exact'
      : finalScore >= 74
      ? 'strong'
      : finalScore >= minScore
      ? 'possible'
      : 'weak';

    allScored.push({
      record: rec,
      score: finalScore,
      rankScore:
        (exactMatchMethod ? 100000 : 0) +
        finalScore * 100 +
        ocrMatchScore * 12 +
        Math.max(0, 1000 - Math.min(1000, Math.round(Math.sqrt(mse)))) +
        (64 - dHashDist),
      matchType: 'image',
      matchLabel: exactMatchMethod
        ? 'تطابق مؤكد'
        : usedOcrBoost && confidence !== 'weak'
        ? confidence === 'strong'
          ? 'تطابق عالي + نص'
          : 'رسمة مشابهة + نص'
        : meta.label,
      matchReason: reasonText,
      ocrMatchScore: ocrMatchScore > 0 ? ocrMatchScore : undefined,
      ocrSnippet: usedOcrBoost && rec.ocrText ? rec.ocrText.slice(0, 140) : undefined,
      confidence,
      exactMatchMethod,
      hammingDistance: dHashDist,
      aHashDistance: aHashDist,
      vHashDistance: vHashDist,
      mse,
      aspectSimilarity,
      isLowConfidence: !exactMatchMethod && finalScore < minScore,
    });
  }

  // Exact match always #1; then strictly highest fused similarity, OCR score, lowest MSE, lowest Hamming distance!
  allScored.sort((a, b) => {
    if (Boolean(b.exactMatchMethod) !== Boolean(a.exactMatchMethod)) {
      return b.exactMatchMethod ? 1 : -1;
    }
    if (b.score !== a.score) return b.score - a.score;
    if ((b.ocrMatchScore ?? 0) !== (a.ocrMatchScore ?? 0)) {
      return (b.ocrMatchScore ?? 0) - (a.ocrMatchScore ?? 0);
    }
    if ((a.mse ?? 999999) !== (b.mse ?? 999999)) {
      return (a.mse ?? 999999) - (b.mse ?? 999999);
    }
    return (a.hammingDistance ?? 64) - (b.hammingDistance ?? 64);
  });

  const strongMatches = allScored.filter((item) => !item.isLowConfidence);

  return {
    results: strongMatches.slice(0, maxResults),
    topDiagnosticResults: allScored.slice(0, 5),
    comparedCount,
    totalIndexedCount,
    corsBlockedCount,
    uncachedPacks,
    bestScore,
    bestDistance,
  };
}

export function getVisualIndexStatsSnapshot(records: IndexedQuestionRecord[]): VisualIndexStats {
  const withImages = records.filter((r) => Boolean(r.imageUrl));
  const totalExams = new Set(
    records
      .filter((r) => r.kind === 'exam_question' || r.kind === 'exam')
      .map((r) => r.examId)
  ).size;
  const examQuestionRecords = records.filter((r) => r.kind === 'exam_question');
  const totalQuestions = examQuestionRecords.length;
  const questionsWithText = examQuestionRecords.filter((r) => r.normalizedQuestion.length > 0).length;
  const imageOnlyQuestions = examQuestionRecords.filter(
    (r) => r.normalizedQuestion.length === 0 && Boolean(r.imageUrl)
  ).length;
  const totalMediaItems = records.filter((r) => r.kind === 'file' || r.kind === 'video').length;

  let indexedImages = 0;
  let corsBlockedImages = 0;
  let uncachedPacks = 0;
  let failedImages = 0;

  for (let i = 0; i < withImages.length; i++) {
    const rec = withImages[i];
    const existing = memoryFingerprintCache.get(rec.key);
    if (existing && existing.urlKey === getFingerprintUrlKey(rec.imageUrl)) {
      indexedImages += 1;
    } else if (corsBlockedKeySet.has(rec.key)) {
      corsBlockedImages += 1;
    } else if (failedKeySet.has(rec.key)) {
      failedImages += 1;
    } else if (isExamImagePackUrl(rec.imageUrl)) {
      uncachedPacks += 1;
    }
  }

  return {
    totalItems: records.length,
    totalExams,
    totalQuestions,
    questionsWithText,
    imageOnlyQuestions,
    totalMediaItems,
    totalWithImages: withImages.length,
    indexedImages,
    corsBlockedImages,
    uncachedPacks,
    failedImages,
    cacheVersionKey: computeCatalogVersionKey(records),
  };
}

export function getCatalogScopeBreakdown(
  records: IndexedQuestionRecord[],
  sectionId?: string,
  examId?: string
): {
  totalItems: number;
  questions: number;
  withTextQuestions: number;
  imageOnlyQuestions: number;
  exams: number;
  media: number;
} {
  const filterSection = sectionId && sectionId !== 'all' ? sectionId : null;
  const filterExam = examId && examId !== 'all' ? examId : null;
  const scoped = records.filter((r) => {
    if (filterSection && r.sectionId !== filterSection) return false;
    if (filterExam && r.examId !== filterExam) return false;
    return true;
  });
  const questionRecs = scoped.filter((r) => r.kind === 'exam_question');
  return {
    totalItems: scoped.length,
    questions: questionRecs.length,
    withTextQuestions: questionRecs.filter((r) => r.normalizedQuestion.length > 0).length,
    imageOnlyQuestions: questionRecs.filter(
      (r) => r.normalizedQuestion.length === 0 && Boolean(r.imageUrl)
    ).length,
    exams: new Set(
      scoped
        .filter((r) => r.kind === 'exam_question' || r.kind === 'exam')
        .map((r) => r.examId)
    ).size,
    media: scoped.filter((r) => r.kind === 'file' || r.kind === 'video').length,
  };
}

export interface SearchExamOption {
  id: string;
  title: string;
  sectionId: string;
  sectionTitle: string;
  questionCount: number;
  imageCount: number;
}

export function getSearchCatalogMetadata(records: IndexedQuestionRecord[]): {
  sections: { id: string; title: string; imageCount: number }[];
  exams: SearchExamOption[];
  suggestions: string[];
} {
  const sectionMap = new Map<string, { id: string; title: string; imageCount: number }>();
  const examMap = new Map<string, SearchExamOption>();

  for (const r of records) {
    if (r.sectionId && r.sectionTitle) {
      const existingSec = sectionMap.get(r.sectionId) ?? {
        id: r.sectionId,
        title: r.sectionTitle,
        imageCount: 0,
      };
      if (r.imageUrl) existingSec.imageCount += 1;
      sectionMap.set(r.sectionId, existingSec);
    }

    if (r.kind === 'exam_question' || r.kind === 'exam') {
      const existingExam = examMap.get(r.examId) ?? {
        id: r.examId,
        title: r.examTitle,
        sectionId: r.sectionId,
        sectionTitle: r.sectionTitle,
        questionCount: 0,
        imageCount: 0,
      };
      if (r.kind === 'exam_question') existingExam.questionCount += 1;
      if (r.imageUrl) existingExam.imageCount += 1;
      examMap.set(r.examId, existingExam);
    }
  }

  const sections = Array.from(sectionMap.values());
  const exams = Array.from(examMap.values());

  // Dynamic real suggestions pulled strictly from actual platform catalog items (0 hardcoded mocks)
  const suggestionSet = new Set<string>();
  sections.slice(0, 3).forEach((s) => suggestionSet.add(s.title));
  exams.slice(0, 5).forEach((e) => suggestionSet.add(e.title));
  if (records.some((r) => r.kind === 'exam_question')) {
    suggestionSet.add('سؤال 1');
  }

  return {
    sections,
    exams,
    suggestions: Array.from(suggestionSet).slice(0, 8),
  };
}
