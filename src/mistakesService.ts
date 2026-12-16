import { ExamQuestion, FolderItem, FolderQuestionItem } from './types';
import { extractQuestionImageUrl } from './utils/examImagePack';
import {
  addLocalDeletedSignature,
  addLocalFolder,
  addLocalFolderQuestion,
  createLocalFolder,
  ensureStudentFoldersLoaded,
  generateLocalFolderId,
  isDefaultMistakesFolderItem,
  removeLocalFolderQuestions,
} from './utils/studentFoldersStore';

// In-memory + localStorage cache for course-specific mistakes folder IDs
const cachedCourseMistakesFolderId: Record<string, string> = {};
const getMistakesFolderMapKey = (userId: string) => `raad_mistakes_folder_map_${userId}`;

function getPersistedMistakesFolderId(userId: string, courseId: string): string | null {
  const cacheKey = `${userId}:::${courseId}`;
  if (cachedCourseMistakesFolderId[cacheKey]) {
    return cachedCourseMistakesFolderId[cacheKey];
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getMistakesFolderMapKey(userId));
      if (raw) {
        const map = JSON.parse(raw) as Record<string, string>;
        if (map[courseId]) {
          cachedCourseMistakesFolderId[cacheKey] = map[courseId];
          return map[courseId];
        }
      }
    } catch {}
  }
  return null;
}

function persistMistakesFolderId(userId: string, courseId: string, folderId: string): void {
  const cacheKey = `${userId}:::${courseId}`;
  cachedCourseMistakesFolderId[cacheKey] = folderId;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getMistakesFolderMapKey(userId));
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[courseId] = folderId;
      localStorage.setItem(getMistakesFolderMapKey(userId), JSON.stringify(map));
    } catch {}
  }
}

export function clearMistakesFolderMap(userId: string): void {
  if (!userId) return;
  const prefix = `${userId}:::`;
  Object.keys(cachedCourseMistakesFolderId).forEach((k) => {
    if (k.startsWith(prefix)) {
      delete cachedCourseMistakesFolderId[k];
    }
  });
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(getMistakesFolderMapKey(userId));
    } catch {}
  }
}

function isMistakesFolderDoc(d: { isDefaultMistakesFolder?: boolean; title?: string }): boolean {
  return isDefaultMistakesFolderItem(d);
}

/**
 * Ensures that EACH COURSE has its OWN completely separate "مجلد الأخطاء"
 * stored permanently in browser-local IndexedDB + localStorage (0 Firestore writes!).
 */
export async function getOrCreateMistakesFolderId(
  userId: string,
  courseId?: string
): Promise<string | null> {
  if (!userId) return null;
  const effectiveCourseId = courseId || 'course_default_1';

  try {
    const { folders } = await ensureStudentFoldersLoaded(userId);

    const existingMatch = folders.find((f) => {
      const folderCourse = f.courseId || 'course_default_1';
      return folderCourse === effectiveCourseId && isMistakesFolderDoc(f);
    });

    if (existingMatch?.id) {
      persistMistakesFolderId(userId, effectiveCourseId, existingMatch.id);
      return existingMatch.id;
    }

    const cachedId = getPersistedMistakesFolderId(userId, effectiveCourseId);
    if (cachedId && folders.some((f) => f.id === cachedId)) {
      return cachedId;
    }

    const createdFolder = createLocalFolder(userId, {
      courseId: effectiveCourseId,
      title: 'مجلد الأخطاء',
      isDefaultMistakesFolder: true,
    });

    persistMistakesFolderId(userId, effectiveCourseId, createdFolder.id);
    return createdFolder.id;
  } catch (err) {
    console.warn('Error in local getOrCreateMistakesFolderId for course:', effectiveCourseId, err);
    try {
      const fallbackFolder = createLocalFolder(userId, {
        courseId: effectiveCourseId,
        title: 'مجلد الأخطاء',
        isDefaultMistakesFolder: true,
      });
      persistMistakesFolderId(userId, effectiveCourseId, fallbackFolder.id);
      return fallbackFolder.id;
    } catch {
      return null;
    }
  }
}

/**
 * Records a deleted folder-question signature locally so legacy remote sync never restores it.
 * Performs ZERO Firestore writes.
 */
export async function markQuestionAsPermanentlyDeleted(params: {
  userId: string;
  courseId?: string;
  folderId?: string;
  originalQuestionId?: string;
  alternateOriginalQuestionId?: string;
  questionText?: string;
  imageUrl?: string;
}): Promise<void> {
  try {
    if (!params?.userId) return;
    addLocalDeletedSignature(params.userId, {
      courseId: params.courseId || 'course_default_1',
      folderId: params.folderId || '',
      originalQuestionId: String(params.originalQuestionId || '').trim(),
      alternateOriginalQuestionId: params.alternateOriginalQuestionId
        ? String(params.alternateOriginalQuestionId).trim()
        : undefined,
      questionText: String(params.questionText || '').trim(),
      imageUrl: String(params.imageUrl || '').trim(),
    });
  } catch (err) {
    console.warn('Note recording deleted question signature locally:', err);
  }
}

/**
 * Deletes ONLY the correctly answered questions from a specific folder locally & permanently
 * so they stay removed unless the student later answers them incorrectly again.
 * Performs ZERO Firestore reads or deletes.
 */
export async function deleteCorrectQuestionsFromFolderPermanently({
  userId,
  courseId,
  folderId,
  questions,
  excludeIds = [],
}: {
  userId: string;
  courseId?: string;
  folderId?: string;
  questions: ExamQuestion[];
  excludeIds?: string[];
}): Promise<string[]> {
  if (!userId || !Array.isArray(questions) || questions.length === 0) return [];
  const effectiveCourseId = courseId || 'course_default_1';
  const deletedDocIds: string[] = [];
  const excludedIdSet = new Set(excludeIds.map((id) => (id || '').trim()).filter(Boolean));

  try {
    const { folderQuestions } = await ensureStudentFoldersLoaded(userId);
    const candidateDocs = folderQuestions.filter((fq) =>
      folderId ? fq.folderId === folderId : true
    );

    const isSyntheticId = (id: string) =>
      !id ||
      id.startsWith('fq_') ||
      id.startsWith('q_default_') ||
      id.startsWith('temp_');

    const realTargetIds = new Set(
      questions
        .map((q) => (q.id || '').trim())
        .filter((id) => !isSyntheticId(id) && !excludedIdSet.has(id))
    );

    const syntheticQuestions = questions.filter((q) => isSyntheticId((q.id || '').trim()));
    const syntheticSignatures = syntheticQuestions.map((q) => ({
      text: (q.questionText || '').trim(),
      imageUrl: (q.imageUrl || '').trim(),
    }));

    const matchedDocsToDelete: Array<{
      docId: string;
      folderId: string;
      originalQuestionId: string;
      questionText: string;
      imageUrl: string;
    }> = [];

    const matchedDocIdSet = new Set<string>();

    candidateDocs.forEach((data) => {
      if (excludedIdSet.has(data.id)) return;

      const docFolderId = String(data.folderId || '');
      if (folderId && docFolderId !== folderId) return;

      const docText = String(data.questionText || '').trim();
      const docImage = String(data.imageUrl || '').trim();
      const docOrigId = String(data.originalQuestionId || '').trim();

      const matchesById = realTargetIds.has(data.id);
      const matchesSynthetic =
        folderId &&
        syntheticSignatures.length > 0 &&
        syntheticSignatures.some(
          (sig) => sig.text !== '' && sig.text === docText && sig.imageUrl === docImage
        );

      if (matchesById || matchesSynthetic) {
        matchedDocsToDelete.push({
          docId: data.id,
          folderId: docFolderId || folderId || '',
          originalQuestionId: docOrigId || data.id,
          questionText: docText,
          imageUrl: docImage,
        });
        matchedDocIdSet.add(data.id);
      }
    });

    for (const item of matchedDocsToDelete) {
      deletedDocIds.push(item.docId);
      await markQuestionAsPermanentlyDeleted({
        userId,
        courseId: effectiveCourseId,
        folderId: item.folderId,
        originalQuestionId: item.originalQuestionId,
        alternateOriginalQuestionId:
          item.originalQuestionId !== item.docId ? item.docId : undefined,
        questionText: item.questionText,
        imageUrl: item.imageUrl,
      });
    }

    for (const q of questions) {
      const qId = (q.id || '').trim();
      if (!qId || excludedIdSet.has(qId) || matchedDocIdSet.has(qId) || isSyntheticId(qId)) {
        continue;
      }

      deletedDocIds.push(qId);
      await markQuestionAsPermanentlyDeleted({
        userId,
        courseId: effectiveCourseId,
        folderId: folderId || '',
        originalQuestionId: qId,
        questionText: (q.questionText || '').trim(),
        imageUrl: (q.imageUrl || '').trim(),
      });
    }

    if (deletedDocIds.length > 0) {
      removeLocalFolderQuestions(userId, deletedDocIds);
    }

    return deletedDocIds;
  } catch (err) {
    console.warn('Note deleting correct questions from local folder:', err);
    return deletedDocIds;
  }
}

function isGenericQuestionPlaceholder(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  return /^سؤال(\s+رقم)?\s*\d+(\s*\(انظر الصورة المرفقة\))?$/i.test(t);
}

function getOptionsKey(options?: string[]): string {
  if (!Array.isArray(options) || options.length === 0) return '';
  return options.map((o) => String(o || '').trim()).join('||');
}

function getQuestionDedupeSignature(question: ExamQuestion): string {
  const qId = (question.id || '').trim();
  const qText = (question.questionText || '').trim();
  const qImg = extractQuestionImageUrl(question);
  const qOpts = getOptionsKey(question.options);

  if (qImg) {
    return isGenericQuestionPlaceholder(qText)
      ? `img::${qImg}|||${qOpts}`
      : `txtimg::${qText}|||${qImg}`;
  }
  if (qText && !isGenericQuestionPlaceholder(qText)) {
    return `txt::${qText}`;
  }
  return `gen::${qId}|||${qText}|||${qOpts}`;
}

function isQuestionAlreadyInFolder(
  folderQuestions: FolderQuestionItem[],
  folderId: string,
  question: ExamQuestion
): boolean {
  const qId = (question.id || '').trim();
  const qText = (question.questionText || '').trim();
  const qImg = extractQuestionImageUrl(question);
  const qOpts = getOptionsKey(question.options);
  const qIsGeneric = isGenericQuestionPlaceholder(qText);

  return folderQuestions.some((data) => {
    if (data.folderId !== folderId) return false;
    const dText = String(data.questionText || '').trim();
    const dImg = extractQuestionImageUrl(data);
    const dOrigId = String(data.originalQuestionId || '').trim();
    const dOpts = getOptionsKey(data.options);

    if (qImg || dImg) {
      if (qImg !== dImg) return false;
      if (!qIsGeneric && !isGenericQuestionPlaceholder(dText)) {
        return qText === dText;
      }
      return qText === dText && (qOpts === '' || dOpts === '' || qOpts === dOpts);
    }

    if (!qIsGeneric && !isGenericQuestionPlaceholder(dText)) {
      return qText === dText;
    }

    if (qText === dText && qOpts && dOpts) {
      return qOpts === dOpts;
    }
    return Boolean(qId && dOrigId && qId === dOrigId && qText === dText);
  });
}

export type MistakeFolderQuestionPayload = FolderQuestionItem & {
  studentChoiceIndex?: number | null;
  isAutoTransferredMistake?: boolean;
};

export interface PreparedCumulativeMistakesResult {
  folderToCreate: {
    folder: FolderItem;
  } | null;
  newQuestions: Array<{
    record: MistakeFolderQuestionPayload;
  }>;
}

/**
 * Prepares cumulative mistakes locally without touching Firestore:
 * - Preserves all existing mistakes in the student's permanent local course mistakes folder.
 * - Deduplicates against existing folder questions by actual question content.
 * - Performs ZERO Firestore writes.
 */
export async function prepareCumulativeMistakesWrite({
  userId,
  courseId,
  examTitle,
  items,
}: {
  userId: string;
  courseId?: string;
  examTitle?: string;
  items: Array<{ question: ExamQuestion; studentAnswerIndex?: number }>;
}): Promise<PreparedCumulativeMistakesResult> {
  if (!userId || !Array.isArray(items) || items.length === 0) {
    return { folderToCreate: null, newQuestions: [] };
  }

  const effectiveCourseId = courseId || 'course_default_1';
  const { folders, folderQuestions } = await ensureStudentFoldersLoaded(userId);

  const existingFolder = folders.find((f) => {
    const folderCourse = f.courseId || 'course_default_1';
    return folderCourse === effectiveCourseId && isMistakesFolderDoc(f);
  });

  let folderId: string;
  let folderToCreate: PreparedCumulativeMistakesResult['folderToCreate'] = null;

  if (existingFolder?.id) {
    folderId = existingFolder.id;
    persistMistakesFolderId(userId, effectiveCourseId, folderId);
  } else {
    folderId = generateLocalFolderId('local_mistakes');
    folderToCreate = {
      folder: {
        id: folderId,
        userId,
        courseId: effectiveCourseId,
        title: 'مجلد الأخطاء',
        isDefaultMistakesFolder: true,
        createdAt: new Date().toISOString(),
      },
    };
  }

  const seenInBatch = new Set<string>();
  const newQuestions: PreparedCumulativeMistakesResult['newQuestions'] = [];
  const baseTime = Date.now();

  items.forEach(({ question, studentAnswerIndex }, idx) => {
    if (!question) return;
    const sig = getQuestionDedupeSignature(question);
    if (seenInBatch.has(sig)) return;
    seenInBatch.add(sig);

    if (existingFolder && isQuestionAlreadyInFolder(folderQuestions, folderId, question)) {
      return;
    }

    const record: MistakeFolderQuestionPayload = {
      id: `${generateLocalFolderId('local_fq')}_${idx}`,
      folderId,
      courseId: effectiveCourseId,
      userId,
      originalQuestionId: question.id || '',
      questionText: typeof question.questionText === 'string' ? question.questionText : String(question.questionText ?? ''),
      imageUrl: extractQuestionImageUrl(question),
      options: Array.isArray(question.options) ? question.options.map((o) => String(o ?? '')) : [],
      correctOptionIndex:
        typeof question.correctOptionIndex === 'number' ? question.correctOptionIndex : 0,
      explanation: typeof question.explanation === 'string' ? question.explanation : '',
      sourceExamTitle: examTitle || 'اختبار في المنصة',
      studentChoiceIndex: typeof studentAnswerIndex === 'number' ? studentAnswerIndex : null,
      isAutoTransferredMistake: true,
      createdAt: new Date(baseTime + idx).toISOString(),
    };

    newQuestions.push({ record });
  });

  return { folderToCreate, newQuestions };
}

/**
 * Applies prepared cumulative mistakes to the permanent local IndexedDB + localStorage store immediately.
 */
export function applyLocalCumulativeMistakes(
  userId: string,
  courseId: string | undefined,
  prepared: PreparedCumulativeMistakesResult
): void {
  if (!userId) return;
  const effectiveCourseId = courseId || 'course_default_1';
  if (prepared.folderToCreate) {
    addLocalFolder(userId, prepared.folderToCreate.folder);
    persistMistakesFolderId(userId, effectiveCourseId, prepared.folderToCreate.folder.id);
  }
  prepared.newQuestions.forEach(({ record }) => addLocalFolderQuestion(userId, record));
}

/**
 * Transfers multiple mistaken questions from an exam directly to permanent local storage
 * (ZERO Firestore reads or writes).
 */
export async function transferMistakesBatch({
  userId,
  courseId,
  examTitle,
  items,
}: {
  userId: string;
  courseId?: string;
  examTitle?: string;
  items: Array<{ question: ExamQuestion; studentAnswerIndex?: number }>;
}): Promise<number> {
  if (!userId || !Array.isArray(items) || items.length === 0) return 0;

  try {
    const effectiveCourseId = courseId || 'course_default_1';
    const prepared = await prepareCumulativeMistakesWrite({
      userId,
      courseId: effectiveCourseId,
      examTitle,
      items,
    });

    if (!prepared.folderToCreate && prepared.newQuestions.length === 0) {
      return 0;
    }

    applyLocalCumulativeMistakes(userId, effectiveCourseId, prepared);
    return prepared.newQuestions.length;
  } catch (err) {
    console.warn('Note saving batch mistakes locally:', err);
    return 0;
  }
}

/**
 * Transfers a single mistaken question cumulatively into the student's permanent local course mistakes folder
 * (ZERO Firestore reads or writes).
 */
export async function transferMistakeImmediately({
  userId,
  courseId,
  examTitle,
  question,
  studentAnswerIndex,
}: {
  userId: string;
  courseId?: string;
  examTitle?: string;
  question: ExamQuestion;
  studentAnswerIndex?: number;
}): Promise<boolean> {
  if (!userId || !question) return false;
  const effectiveCourseId = courseId || 'course_default_1';

  try {
    const folderId = await getOrCreateMistakesFolderId(userId, effectiveCourseId);
    if (!folderId) {
      return false;
    }

    const { folderQuestions } = await ensureStudentFoldersLoaded(userId);
    if (isQuestionAlreadyInFolder(folderQuestions, folderId, question)) {
      return false;
    }

    const record: MistakeFolderQuestionPayload = {
      id: generateLocalFolderId('local_fq'),
      folderId,
      courseId: effectiveCourseId,
      userId,
      originalQuestionId: question.id || '',
      questionText: typeof question.questionText === 'string' ? question.questionText : String(question.questionText ?? ''),
      imageUrl: extractQuestionImageUrl(question),
      options: Array.isArray(question.options) ? question.options.map((o) => String(o ?? '')) : [],
      correctOptionIndex:
        typeof question.correctOptionIndex === 'number' ? question.correctOptionIndex : 0,
      explanation: typeof question.explanation === 'string' ? question.explanation : '',
      sourceExamTitle: examTitle || 'اختبار في المنصة',
      studentChoiceIndex: typeof studentAnswerIndex === 'number' ? studentAnswerIndex : null,
      isAutoTransferredMistake: true,
      createdAt: new Date().toISOString(),
    };

    addLocalFolderQuestion(userId, record);
    return true;
  } catch (err) {
    console.warn('Note transferring mistake locally:', err);
    return false;
  }
}
