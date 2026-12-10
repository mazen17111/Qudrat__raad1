import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Folder,
  FolderPlus,
  Trash2,
  Lock,
  Play,
  AlertCircle,
  FileQuestion,
  Clock,
  Sparkles,
  Download,
  Loader2,
  CheckCircle2,
  FileText,
  Palette,
  Check,
  Search,
  Layers,
  Eye,
  EyeOff
} from 'lucide-react';
import { StudentUser, FolderItem, FolderQuestionItem, ExamQuestion } from '../types';
import { exportFolderQuestionsToPdf } from '../utils/folderPdfExport';
import { ExamQuestionImage } from '../utils/examImagePack';
import { markQuestionAsPermanentlyDeleted } from '../mistakesService';
import {
  createLocalFolder,
  ensureStudentFoldersLoaded,
  getStudentFoldersSnapshot,
  isDefaultMistakesFolderItem,
  removeLocalFolder,
  removeLocalFolderQuestions,
  removeLocalFolderQuestionsByFolder,
  subscribeStudentFolders,
  updateLocalFolder,
} from '../utils/studentFoldersStore';
import { navigateTo, useAppRoute } from '../utils/appRouter';

const parseSafeTimeMs = (iso?: string): number => {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
};

const FOLDER_COLOR_PRESETS: Array<{ id: string; label: string; hex: string }> = [
  { id: 'blue', label: 'أزرق ملكي', hex: '#3b82f6' },
  { id: 'emerald', label: 'زمردي', hex: '#10b981' },
  { id: 'amber', label: 'ذهبي كهرماني', hex: '#f59e0b' },
  { id: 'rose', label: 'ياقوتي', hex: '#f43f5e' },
  { id: 'violet', label: 'بنفسجي', hex: '#8b5cf6' },
  { id: 'cyan', label: 'سماوي', hex: '#06b6d4' },
  { id: 'indigo', label: 'نيلي', hex: '#6366f1' },
  { id: 'orange', label: 'برتقالي', hex: '#f97316' },
  { id: 'teal', label: 'فيروزي', hex: '#14b8a6' },
  { id: 'pink', label: 'وردي', hex: '#ec4899' },
];

const resolveFolderHex = (folder?: Pick<FolderItem, 'color' | 'isDefaultMistakesFolder' | 'title'> | null): string => {
  if (folder?.color && typeof folder.color === 'string') {
    const c = folder.color.trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c)) {
      if (c.length === 4) {
        return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
      }
      return c;
    }
    const preset = FOLDER_COLOR_PRESETS.find((p) => p.id === c);
    if (preset) return preset.hex;
  }
  return isDefaultMistakesFolderItem(folder) ? '#f43f5e' : '#3b82f6';
};

const hexToRgba = (hex: string, alpha: number): string => {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(59, 130, 246, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(59, 130, 246, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

interface FoldersModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: StudentUser;
  courseId?: string;
  courseTitle?: string;
  logoUrl?: string;
  onStartFolderExam: (folderTitle: string, questions: ExamQuestion[], isTimed: boolean, folderId?: string) => void;
  isDarkMode?: boolean;
}

const FolderColorSwatches: React.FC<{
  selectedHex: string;
  onSelectColor: (hex: string) => void;
  isDarkMode: boolean;
  compact?: boolean;
}> = ({ selectedHex, onSelectColor, isDarkMode, compact = false }) => {
  const normalizedSelected = selectedHex.toLowerCase();

  return (
    <div className="flex items-center flex-wrap gap-1.5">
      {FOLDER_COLOR_PRESETS.map((preset) => {
        const isCurrent = preset.hex.toLowerCase() === normalizedSelected;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectColor(preset.hex);
            }}
            title={preset.label}
            aria-label={`اختيار لون ${preset.label}`}
            className={`${compact ? 'w-5 h-5' : 'w-6 h-6'} rounded-full flex items-center justify-center transition-transform cursor-pointer border ${
              isCurrent
                ? isDarkMode
                  ? 'border-white scale-110 ring-2 ring-white/30'
                  : 'border-slate-900 scale-110 ring-2 ring-slate-900/20'
                : isDarkMode
                ? 'border-white/20 hover:scale-105'
                : 'border-slate-300 hover:scale-105'
            }`}
            style={{ backgroundColor: preset.hex }}
          >
            {isCurrent && <Check className="w-3 h-3 text-white drop-shadow" />}
          </button>
        );
      })}

      {/* Custom Hex Color Picker */}
      <label
        onClick={(e) => e.stopPropagation()}
        title="اختر لوناً مخصصاً"
        className={`${compact ? 'h-5 px-1.5 text-[10px]' : 'h-6 px-2 text-[11px]'} rounded-full border flex items-center gap-1 font-bold cursor-pointer transition ${
          isDarkMode
            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-slate-500'
            : 'bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-400'
        }`}
      >
        <Palette className="w-3 h-3" />
        <span>مخصص</span>
        <input
          type="color"
          value={selectedHex}
          onChange={(e) => onSelectColor(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
  );
};

const MemoFolderSidebarItem = React.memo<{
  folder: FolderItem;
  isSelected: boolean;
  count: number;
  isDarkMode: boolean;
  isColorPickerOpen: boolean;
  onSelect: (folder: FolderItem) => void;
  onDelete: (folder: FolderItem) => void;
  onToggleColorPicker: (folderId: string) => void;
  onChangeColor: (folderId: string, hex: string) => void;
}>(({
  folder,
  isSelected,
  count,
  isDarkMode,
  isColorPickerOpen,
  onSelect,
  onDelete,
  onToggleColorPicker,
  onChangeColor,
}) => {
  const isMistakes = isDefaultMistakesFolderItem(folder);
  const folderHex = resolveFolderHex(folder);

  return (
    <div
      onClick={() => onSelect(folder)}
      className={`rounded-2xl border cursor-pointer transition-colors duration-150 overflow-hidden ${
        isSelected
          ? isDarkMode
            ? 'text-white shadow-lg'
            : 'text-slate-900 shadow-md'
          : isDarkMode
          ? 'bg-slate-900/60 border-slate-800/90 hover:bg-slate-800/80 text-slate-200'
          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
      }`}
      style={
        isSelected
          ? {
              backgroundColor: hexToRgba(folderHex, isDarkMode ? 0.14 : 0.1),
              borderColor: hexToRgba(folderHex, isDarkMode ? 0.65 : 0.55),
            }
          : undefined
      }
    >
      <div className="p-3.5 flex items-center justify-between gap-2.5 group">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: hexToRgba(folderHex, isDarkMode ? 0.18 : 0.14),
              borderColor: hexToRgba(folderHex, isDarkMode ? 0.42 : 0.35),
              color: folderHex,
            }}
          >
            {isMistakes ? <AlertCircle className="w-5 h-5" /> : <Folder className="w-5 h-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-sm font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                {folder.title}
              </span>
              <span
                className="text-[11px] px-2 py-0.5 rounded-lg font-black tabular-nums border shrink-0"
                style={{
                  backgroundColor: hexToRgba(folderHex, isDarkMode ? 0.16 : 0.12),
                  borderColor: hexToRgba(folderHex, 0.32),
                  color: isDarkMode ? '#f8fafc' : '#0f172a',
                }}
              >
                {count} {isMistakes ? 'خطأ' : 'سؤال'}
              </span>
            </div>
            <span className={`text-[11px] block mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {isMistakes ? 'مجلد الأخطاء التلقائي الدائم' : 'مجلد خاص من إنشائك'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleColorPicker(folder.id);
            }}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              isColorPickerOpen
                ? isDarkMode
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-200 text-slate-900'
                : isDarkMode
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="تخصيص لون المجلد"
          >
            <Palette className="w-3.5 h-3.5" style={{ color: folderHex }} />
          </button>

          {isMistakes ? (
            <div
              className={`p-1.5 rounded-lg ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}
              title="يمنع حذفه"
            >
              <Lock className="w-3.5 h-3.5" />
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(folder);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
              title="حذف هذا المجلد"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Folder Color Selector */}
      {isColorPickerOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`px-3.5 pb-3 pt-2 border-t ${
            isDarkMode ? 'border-slate-800/80 bg-slate-950/50' : 'border-slate-200/80 bg-slate-50/90'
          }`}
        >
          <div className={`text-[11px] font-bold mb-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
            تخصيص لون المجلد:
          </div>
          <FolderColorSwatches
            selectedHex={folderHex}
            onSelectColor={(hex) => onChangeColor(folder.id, hex)}
            isDarkMode={isDarkMode}
            compact
          />
        </div>
      )}
    </div>
  );
});

const MemoFolderQuestionCard = React.memo<{
  q: FolderQuestionItem;
  idx: number;
  isDarkMode: boolean;
  accentHex: string;
  showAnswers: boolean;
  onZoomImage: (url: string) => void;
  onDeleteQuestion: (q: FolderQuestionItem) => void;
}>(({ q, idx, isDarkMode, accentHex, showAnswers, onZoomImage, onDeleteQuestion }) => {
  const safeOptions = Array.isArray(q.options) ? q.options : [];
  const safeQuestionText = typeof q.questionText === 'string' ? q.questionText : String(q.questionText ?? '');
  const safeExplanation = typeof q.explanation === 'string' ? q.explanation : '';
  const safeSourceExamTitle = typeof q.sourceExamTitle === 'string' ? q.sourceExamTitle : '';
  const safeImageUrl = typeof q.imageUrl === 'string' ? q.imageUrl : '';

  return (
    <div
      className={`p-5 sm:p-7 rounded-3xl border space-y-4 transition-colors duration-150 ${
        isDarkMode
          ? 'bg-[#101726]/95 border-slate-800 hover:border-slate-700 text-slate-100'
          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900 shadow-sm'
      }`}
    >
      <div className="flex items-start justify-between gap-3.5">
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-3 mb-3 flex-wrap">
            <span
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-sm font-black shrink-0 tabular-nums border"
              style={{
                backgroundColor: hexToRgba(accentHex, isDarkMode ? 0.18 : 0.12),
                borderColor: hexToRgba(accentHex, 0.35),
                color: isDarkMode ? '#f8fafc' : '#0f172a',
              }}
            >
              {idx + 1}
            </span>
            <span className={`text-base sm:text-lg md:text-xl font-black leading-relaxed flex-1 min-w-[220px] ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}>
              {safeQuestionText}
            </span>
            {safeSourceExamTitle && (
              <span
                className={`text-xs font-bold px-3 py-1 rounded-lg border shrink-0 ${
                  isDarkMode
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                من: {safeSourceExamTitle}
              </span>
            )}
          </div>

          {safeImageUrl && (
            <div
              onClick={() => onZoomImage(safeImageUrl)}
              className={`my-4 max-w-3xl w-full rounded-2xl overflow-hidden border p-3 sm:p-4 shadow-sm cursor-pointer transition ${
                isDarkMode
                  ? 'border-emerald-500/30 bg-slate-950/70 hover:border-emerald-400'
                  : 'border-slate-200 bg-slate-50 hover:border-emerald-400'
              }`}
              title="انقر لتكبير صورة السؤال"
            >
              <ExamQuestionImage
                src={safeImageUrl}
                alt="صورة السؤال"
                loading="lazy"
                decoding="async"
                className="max-h-[400px] sm:max-h-[500px] w-auto max-w-full object-contain mx-auto rounded-xl"
              />
            </div>
          )}

          {showAnswers && (
            <>
              {safeOptions.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
                  {safeOptions.map((opt, oIdx) => {
                    const isCorrect = oIdx === q.correctOptionIndex;
                    return (
                      <div
                        key={oIdx}
                        className={`px-4 py-3 rounded-xl text-sm sm:text-base border flex items-center gap-2.5 ${
                          isCorrect
                            ? isDarkMode
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 font-black'
                              : 'bg-emerald-50 border-emerald-400 text-emerald-800 font-black'
                            : isDarkMode
                            ? 'bg-slate-900/60 border-slate-800 text-slate-300 font-medium'
                            : 'bg-slate-50 border-slate-200 text-slate-700 font-medium'
                        }`}
                      >
                        {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                        <span>{typeof opt === 'string' ? opt : String(opt ?? '')}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {safeExplanation && (
                <div
                  className={`text-xs sm:text-sm p-4 rounded-2xl mt-3.5 border leading-relaxed ${
                    isDarkMode
                      ? 'text-blue-200 bg-blue-950/35 border-blue-500/25'
                      : 'text-blue-900 bg-blue-50 border-blue-200'
                  }`}
                >
                  <strong className="font-black">توضيح الحل: </strong>
                  {safeExplanation}
                </div>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDeleteQuestion(q)}
          className={`p-2 rounded-xl transition cursor-pointer shrink-0 ${
            isDarkMode
              ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
              : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
          }`}
          title="حذف السؤال من هذا المجلد (لن يعود طالما لم تخطئ فيه مجدداً)"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

export const FoldersModal: React.FC<FoldersModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  courseId,
  courseTitle,
  logoUrl,
  onStartFolderExam,
  isDarkMode = true,
}) => {
  const route = useAppRoute();
  const routeFolderId = route.kind === 'folders' ? route.folderId : null;
  const currentCourseId = courseId || 'course_default_1';
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<FolderItem | null>(null);
  const [folderQuestions, setFolderQuestions] = useState<FolderQuestionItem[]>([]);
  const [newFolderTitle, setNewFolderTitle] = useState('');
  const [newFolderColor, setNewFolderColor] = useState('#3b82f6');
  const [isCreating, setIsCreating] = useState(false);
  const [colorPickerFolderId, setColorPickerFolderId] = useState<string | null>(null);
  const [questionSearch, setQuestionSearch] = useState('');
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [showTimedPrompt, setShowTimedPrompt] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<FolderItem | null>(null);
  const [showDeleteAllQuestionsModal, setShowDeleteAllQuestionsModal] = useState(false);
  const [isClearingQuestions, setIsClearingQuestions] = useState(false);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [isDeletingFolder, setIsDeletingFolder] = useState(false);
  const [folderCounts, setFolderCounts] = useState<Record<string, number>>({});
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showPdfModePrompt, setShowPdfModePrompt] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);

  // Sync folders, per-folder counts, and selected folder questions from permanent local studentFoldersStore (zero Firestore writes!)
  useEffect(() => {
    if (!isOpen || !currentUser?.id) return;
    let cancelled = false;
    let isCreatingDefault = false;

    const applyStoreSnapshot = () => {
      if (cancelled) return;
      const snap = getStudentFoldersSnapshot(currentUser.id);
      const list: FolderItem[] = [];
      let hasMistakes = false;

      snap.folders.forEach((orig) => {
        if (!orig) return;
        const item = { ...orig };
        const isMistakes = isDefaultMistakesFolderItem(item);
        const folderCourse = item.courseId || 'course_default_1';
        if (folderCourse === currentCourseId) {
          if (isMistakes) {
            hasMistakes = true;
            item.isDefaultMistakesFolder = true;
            item.title = 'مجلد الأخطاء';
          }
          list.push(item);
        }
      });

      // Provision default mistakes folder permanently in local storage once initial hydration completes (0 Firestore writes)
      if (snap.hasLoadedOnce && !hasMistakes && !isCreatingDefault) {
        isCreatingDefault = true;
        try {
          const created = createLocalFolder(currentUser.id, {
            courseId: currentCourseId,
            title: 'مجلد الأخطاء',
            color: '#f43f5e',
            isDefaultMistakesFolder: true,
          });
          if (!list.some((f) => f.id === created.id)) {
            list.push(created);
          }
        } catch (err) {
          console.warn('Error creating local default mistakes folder:', err);
          isCreatingDefault = false;
        }
      }

      list.sort((a, b) => {
        if (a.isDefaultMistakesFolder) return -1;
        if (b.isDefaultMistakesFolder) return 1;
        return parseSafeTimeMs(b.createdAt) - parseSafeTimeMs(a.createdAt);
      });

      const counts: Record<string, number> = {};
      snap.folderQuestions.forEach((qItem) => {
        if (qItem?.folderId) {
          counts[qItem.folderId] = (counts[qItem.folderId] || 0) + 1;
        }
      });

      setFolders(list);
      setFolderCounts(counts);
      setSelectedFolder((prev) => {
        if (routeFolderId) {
          const fromRoute = list.find((f) => f.id === routeFolderId);
          if (fromRoute) return fromRoute;
        }
        if (prev && list.some((f) => f.id === prev.id)) {
          return list.find((f) => f.id === prev.id) || list[0];
        }
        return list[0] || null;
      });
    };

    applyStoreSnapshot();
    const unsub = subscribeStudentFolders(currentUser.id, applyStoreSnapshot);

    if (!getStudentFoldersSnapshot(currentUser.id).hasLoadedOnce) {
      setLoadingQuestions(true);
    }
    ensureStudentFoldersLoaded(currentUser.id)
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setLoadingQuestions(false);
          applyStoreSnapshot();
        }
      });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [isOpen, currentUser?.id, currentCourseId, routeFolderId]);

  // Derive selected folder's questions directly from unified local store
  useEffect(() => {
    if (!isOpen || !currentUser?.id || !selectedFolder?.id) {
      setFolderQuestions([]);
      return;
    }

    const syncSelectedQuestions = () => {
      const { folderQuestions: allQ } = getStudentFoldersSnapshot(currentUser.id);
      const list = allQ
        .filter((qItem) => qItem && qItem.folderId === selectedFolder.id)
        .sort((a, b) => parseSafeTimeMs(b.createdAt) - parseSafeTimeMs(a.createdAt));
      setFolderQuestions(list);
      setLoadingQuestions(false);
    };

    syncSelectedQuestions();
    const unsub = subscribeStudentFolders(currentUser.id, syncSelectedQuestions);
    return () => unsub();
  }, [isOpen, currentUser?.id, selectedFolder?.id]);

  useEffect(() => {
    setQuestionSearch('');
  }, [selectedFolder?.id]);

  const totalSavedQuestions = useMemo(() => {
    return folders.reduce((sum, f) => sum + (folderCounts[f.id] || 0), 0);
  }, [folders, folderCounts]);

  const filteredQuestions = useMemo(() => {
    const query = questionSearch.trim().toLowerCase();
    if (!query) return folderQuestions;
    return folderQuestions.filter((q) => {
      const text = (q.questionText || '').toLowerCase();
      const source = (q.sourceExamTitle || '').toLowerCase();
      return text.includes(query) || source.includes(query);
    });
  }, [folderQuestions, questionSearch]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderTitle.trim();
    if (!trimmed || !currentUser?.id) return;
    try {
      const created = createLocalFolder(currentUser.id, {
        courseId: currentCourseId,
        title: trimmed,
        color: newFolderColor,
        isDefaultMistakesFolder: false,
      });
      setSelectedFolder(created);
      setNewFolderTitle('');
      setIsCreating(false);
    } catch (err) {
      console.error('Error creating local folder:', err);
      setFolderNotice('حدث خطأ أثناء إنشاء المجلد محلياً، يرجى المحاولة ثانية.');
      setTimeout(() => setFolderNotice(null), 4000);
    }
  };

  const handleChangeFolderColor = useCallback(
    (folderId: string, hex: string) => {
      if (!currentUser?.id || !folderId || !hex) return;
      updateLocalFolder(currentUser.id, folderId, { color: hex });
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, color: hex } : f)));
      setSelectedFolder((prev) => (prev && prev.id === folderId ? { ...prev, color: hex } : prev));
    },
    [currentUser?.id]
  );

  const handleToggleColorPicker = useCallback((folderId: string) => {
    setColorPickerFolderId((prev) => (prev === folderId ? null : folderId));
  }, []);

  const handleDeleteFolder = useCallback((folder: FolderItem) => {
    if (isDefaultMistakesFolderItem(folder)) {
      setFolderNotice('يمنع حذف مجلد الاخطاء، فهو مخصص لتوثيق نقاط الضعف والمراجعة دائماً.');
      setTimeout(() => setFolderNotice(null), 4000);
      return;
    }
    setFolderToDelete(folder);
  }, []);

  const confirmDeleteFolder = async () => {
    if (!folderToDelete || !currentUser?.id) return;
    setIsDeletingFolder(true);
    try {
      const targetId = folderToDelete.id;
      removeLocalFolder(currentUser.id, targetId);
      if (selectedFolder?.id === targetId) {
        const remaining = folders.filter((f) => f.id !== targetId);
        setSelectedFolder(remaining[0] || null);
      }
      setFolderToDelete(null);
    } catch (err) {
      console.error('Error deleting local folder:', err);
    } finally {
      setIsDeletingFolder(false);
    }
  };

  const handleDeleteQuestion = useCallback(
    async (qItem: FolderQuestionItem) => {
      if (!currentUser?.id || !qItem?.id) return;
      try {
        const removedIds = [qItem.id];

        if (selectedFolder?.id && qItem.questionText) {
          const duplicates = getStudentFoldersSnapshot(currentUser.id).folderQuestions.filter(
            (fq) => fq.folderId === selectedFolder.id && fq.questionText === qItem.questionText && fq.id !== qItem.id
          );
          duplicates.forEach((dup) => {
            removedIds.push(dup.id);
          });
        }

        removeLocalFolderQuestions(currentUser.id, removedIds);

        await markQuestionAsPermanentlyDeleted({
          userId: currentUser.id,
          courseId: currentCourseId,
          folderId: selectedFolder?.id,
          originalQuestionId: qItem.originalQuestionId,
          alternateOriginalQuestionId: qItem.originalQuestionId !== qItem.id ? qItem.id : undefined,
          questionText: qItem.questionText,
          imageUrl: qItem.imageUrl,
        });

        setFolderQuestions((prev) => prev.filter((item) => !removedIds.includes(item.id)));
      } catch (err) {
        console.error('Error deleting question locally:', err);
      }
    },
    [currentUser?.id, currentCourseId, selectedFolder?.id]
  );

  const confirmDeleteAllQuestionsInFolder = async () => {
    if (!selectedFolder || !currentUser?.id) return;
    setIsClearingQuestions(true);
    try {
      const storeSnap = getStudentFoldersSnapshot(currentUser.id);
      const cachedForFolder = storeSnap.folderQuestions.filter((fq) => fq.folderId === selectedFolder.id);
      const targetQuestions: FolderQuestionItem[] =
        folderQuestions.length > 0 ? folderQuestions : cachedForFolder;

      await Promise.all(
        targetQuestions.map((data) =>
          markQuestionAsPermanentlyDeleted({
            userId: currentUser.id,
            courseId: currentCourseId,
            folderId: selectedFolder.id,
            originalQuestionId: data.originalQuestionId,
            alternateOriginalQuestionId: data.originalQuestionId !== data.id ? data.id : undefined,
            questionText: data.questionText,
            imageUrl: data.imageUrl,
          })
        )
      );

      removeLocalFolderQuestionsByFolder(currentUser.id, selectedFolder.id);
      setFolderQuestions([]);
      setShowDeleteAllQuestionsModal(false);
      setFolderNotice(`تم حذف جميع الأسئلة من مجلد "${selectedFolder.title}" ولن تعود طالما لم تخطئ فيها مجدداً ✓`);
      setTimeout(() => setFolderNotice(null), 4000);
    } catch (err) {
      console.error('Error deleting all questions in folder:', err);
      setFolderNotice('حدث خطأ أثناء حذف الأسئلة، يرجى المحاولة ثانية');
      setTimeout(() => setFolderNotice(null), 4000);
    } finally {
      setIsClearingQuestions(false);
    }
  };

  const startExamWithMode = (isTimed: boolean) => {
    if (!selectedFolder || folderQuestions.length === 0) return;
    const examQuestions: ExamQuestion[] = folderQuestions.map((fq, idx) => ({
      id: fq.id || `fq_${idx}`,
      questionText: typeof fq.questionText === 'string' ? fq.questionText : String(fq.questionText ?? ''),
      imageUrl: typeof fq.imageUrl === 'string' ? fq.imageUrl : '',
      options: Array.isArray(fq.options) ? fq.options : [],
      correctOptionIndex: typeof fq.correctOptionIndex === 'number' ? fq.correctOptionIndex : 0,
      explanation: typeof fq.explanation === 'string' ? fq.explanation : '',
    }));
    setShowTimedPrompt(false);
    onStartFolderExam(selectedFolder.title, examQuestions, isTimed, selectedFolder.id);
  };

  const handleExportFolderPdf = async (includeSolutions: boolean) => {
    if (!selectedFolder || isExportingPdf) return;
    setShowPdfModePrompt(false);

    const storeSnap = getStudentFoldersSnapshot(currentUser.id);
    const liveQuestions = storeSnap.folderQuestions
      .filter((qItem) => qItem.folderId === selectedFolder.id)
      .sort((a, b) => parseSafeTimeMs(b.createdAt) - parseSafeTimeMs(a.createdAt));

    const questionsToExport =
      liveQuestions.length > 0 || storeSnap.hasLoadedOnce ? liveQuestions : folderQuestions;

    if (questionsToExport.length === 0) {
      setFolderNotice('لا توجد أسئلة حالياً في هذا المجلد لتصديرها كملف PDF.');
      setTimeout(() => setFolderNotice(null), 3500);
      return;
    }

    setIsExportingPdf(true);
    try {
      await exportFolderQuestionsToPdf({
        folderTitle: selectedFolder.title,
        courseTitle,
        studentName: currentUser.name,
        logoUrl,
        isMistakesFolder: isDefaultMistakesFolderItem(selectedFolder),
        questions: questionsToExport,
        includeSolutions,
      });
      const countText =
        questionsToExport.length === 1
          ? 'سؤال واحد'
          : questionsToExport.length === 2
          ? 'سؤالين'
          : questionsToExport.length <= 10
          ? `${questionsToExport.length} أسئلة`
          : `${questionsToExport.length} سؤالاً`;
      const modeText = includeSolutions ? 'محلول بالإجابات' : 'غير محلول (أسئلة فقط)';
      setFolderNotice(`تم تحميل ملف PDF (${modeText}) يحتوي على ${countText} من "${selectedFolder.title}" بنجاح ✓`);
      setTimeout(() => setFolderNotice(null), 4000);
    } catch (err) {
      console.error('Error exporting folder PDF locally:', err);
      setFolderNotice('حدث خطأ أثناء إنشاء ملف الـ PDF محلياً، يرجى المحاولة مرة أخرى.');
      setTimeout(() => setFolderNotice(null), 4000);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleZoomImage = useCallback((url: string) => {
    setZoomedImage(url || null);
  }, []);

  if (!isOpen) return null;

  const activeFolderHex = resolveFolderHex(selectedFolder);

  return (
    <div
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-contain animate-in fade-in duration-150 text-right ${
        isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
      }`}
      dir="rtl"
    >
      {/* Subtle Ambient Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 transition-colors duration-300"
          style={{
            background: `radial-gradient(circle at 84% 12%, ${hexToRgba(
              activeFolderHex,
              isDarkMode ? 0.14 : 0.11
            )}, transparent 44%), radial-gradient(circle at 14% 86%, rgba(59, 130, 246, ${
              isDarkMode ? 0.11 : 0.08
            }), transparent 48%)`,
          }}
        />
        <svg className="absolute inset-0 w-full h-full opacity-55" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="folders-subtle-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke={isDarkMode ? 'rgba(148,163,184,0.055)' : 'rgba(15,23,42,0.045)'}
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#folders-subtle-grid)" />
        </svg>
      </div>

      {/* ================= FULL-SCREEN TOP BAR ================= */}
      <header
        className={`sticky top-0 z-20 px-4 sm:px-8 py-3.5 border-b flex items-center justify-between gap-3 backdrop-blur-md ${
          isDarkMode ? 'border-slate-800/90 bg-[#0b1120]/95' : 'border-slate-200 bg-white/95'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: hexToRgba(activeFolderHex, isDarkMode ? 0.16 : 0.12),
              borderColor: hexToRgba(activeFolderHex, 0.35),
              color: activeFolderHex,
            }}
          >
            <Folder className="w-5 h-5" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className={`text-lg sm:text-xl font-black truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                مجلداتي الخاصة
              </h2>
              {courseTitle && (
                <span
                  className={`px-2.5 py-0.5 text-[11px] font-bold rounded-lg border ${
                    isDarkMode
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {courseTitle}
                </span>
              )}
            </div>
            <p className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              خصّص لون كل مجلد، راجع أخطاءك، صدّر PDF أو اختبر نفسك مباشرة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Summary KPI Badges */}
          <div
            className={`hidden sm:flex items-center gap-3 px-3.5 py-2 rounded-xl border text-xs font-bold tabular-nums ${
              isDarkMode
                ? 'bg-slate-900/90 border-slate-800 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-500" />
              {folders.length} مجلدات
            </span>
            <span className={isDarkMode ? 'text-slate-700' : 'text-slate-300'}>|</span>
            <span>{totalSavedQuestions} سؤال محفوظ</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-black flex items-center gap-1.5 transition cursor-pointer ${
              isDarkMode
                ? 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200 hover:text-white'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
            }`}
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">إغلاق</span>
          </button>
        </div>
      </header>

      {/* ================= FULL-SCREEN WORKSPACE GRID ================= */}
      <div className="relative z-10">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-start">
          {/* Folders Sidebar */}
          <aside
            className={`lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-l p-4 sm:p-5 flex flex-col lg:sticky lg:top-[73px] lg:max-h-[calc(100dvh-73px)] lg:overflow-y-auto ${
              isDarkMode
                ? 'border-slate-800/90 bg-[#0b1120]/75'
                : 'border-slate-200 bg-white/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-3.5 shrink-0">
              <div>
                <span className={`text-sm font-black block ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  قائمة المجلدات
                </span>
                <span className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  اختر مجلداً لعرض محتواه أو تعديل لونه
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsCreating((prev) => !prev)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-md shadow-blue-600/20 transition cursor-pointer shrink-0"
              >
                <FolderPlus className="w-4 h-4" />
                <span>مجلد جديد</span>
              </button>
            </div>

            {/* New folder creation form with color picker */}
            {isCreating && (
              <form
                onSubmit={handleCreateFolder}
                className={`mb-4 p-3.5 rounded-2xl border space-y-3 shrink-0 ${
                  isDarkMode
                    ? 'bg-slate-900/95 border-slate-700'
                    : 'bg-slate-50 border-slate-200 shadow-sm'
                }`}
              >
                <div>
                  <label className={`text-xs font-black block mb-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                    اسم المجلد الجديد
                  </label>
                  <input
                    type="text"
                    placeholder="مثال: مسائل الهندسة، قوانين التناسب..."
                    value={newFolderTitle}
                    onChange={(e) => setNewFolderTitle(e.target.value)}
                    className={`w-full px-3 py-2.5 text-xs sm:text-sm rounded-xl border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isDarkMode
                        ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                    }`}
                    autoFocus
                  />
                </div>

                <div>
                  <span className={`text-[11px] font-bold block mb-2 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    لون المجلد:
                  </span>
                  <FolderColorSwatches
                    selectedHex={newFolderColor}
                    onSelectColor={setNewFolderColor}
                    isDarkMode={isDarkMode}
                    compact
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsCreating(false)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer ${
                      isDarkMode ? 'text-slate-400 hover:text-white bg-slate-800' : 'text-slate-700 bg-slate-200 hover:bg-slate-300'
                    }`}
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 text-white font-black rounded-xl transition cursor-pointer"
                  >
                    إنشاء المجلد
                  </button>
                </div>
              </form>
            )}

            {/* List of folders */}
            <div className="space-y-2.5 flex-1">
              {folders.map((f) => (
                <MemoFolderSidebarItem
                  key={f.id}
                  folder={f}
                  isSelected={selectedFolder?.id === f.id}
                  count={folderCounts[f.id] || 0}
                  isDarkMode={isDarkMode}
                  isColorPickerOpen={colorPickerFolderId === f.id}
                  onSelect={(folder) => {
                    setSelectedFolder(folder);
                    navigateTo(`/folders/${encodeURIComponent(folder.id)}`, { replace: true });
                  }}
                  onDelete={handleDeleteFolder}
                  onToggleColorPicker={handleToggleColorPicker}
                  onChangeColor={handleChangeFolderColor}
                />
              ))}
            </div>
          </aside>

          {/* Main Active Folder Workspace */}
          <main className="lg:col-span-8 xl:col-span-9 p-4 sm:p-6 lg:p-8 flex flex-col">
            {selectedFolder ? (
              <div className="flex flex-col">
                {/* Active Folder Hero Header Card */}
                <div
                  className={`p-4 sm:p-5 rounded-3xl border mb-4 shrink-0 space-y-4 ${
                    isDarkMode
                      ? 'bg-[#101726]/95 border-slate-800 text-white'
                      : 'bg-white border-slate-200 text-slate-900 shadow-sm'
                  }`}
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${hexToRgba(
                      activeFolderHex,
                      isDarkMode ? 0.14 : 0.08
                    )} 0%, transparent 62%)`,
                    borderColor: hexToRgba(activeFolderHex, isDarkMode ? 0.35 : 0.28),
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: hexToRgba(activeFolderHex, isDarkMode ? 0.2 : 0.15),
                          borderColor: hexToRgba(activeFolderHex, 0.45),
                          color: activeFolderHex,
                        }}
                      >
                        {isDefaultMistakesFolderItem(selectedFolder) ? (
                          <AlertCircle className="w-6 h-6" />
                        ) : (
                          <Folder className="w-6 h-6" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h3 className={`text-xl sm:text-2xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                            {selectedFolder.title}
                          </h3>
                          <span
                            className="text-xs px-2.5 py-0.5 rounded-lg border font-black tabular-nums"
                            style={{
                              backgroundColor: hexToRgba(activeFolderHex, isDarkMode ? 0.18 : 0.12),
                              borderColor: hexToRgba(activeFolderHex, 0.35),
                              color: isDarkMode ? '#f8fafc' : '#0f172a',
                            }}
                          >
                            {folderQuestions.length} سؤال
                          </span>
                        </div>
                        <p className={`text-xs sm:text-sm mt-1 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                          {selectedFolder.isDefaultMistakesFolder
                            ? 'تُجمع هنا تلقائياً كل الأسئلة التي تحتاج مراجعة للوصول إلى الدرجة الكاملة.'
                            : 'أسئلة قمت بحفظها وتنظيمها بنفسك للمراجعة المركّزة.'}
                        </p>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDeleteAllQuestionsModal(true)}
                        disabled={folderQuestions.length === 0 || isClearingQuestions}
                        className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-black transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                          isDarkMode
                            ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                        }`}
                        title="حذف جميع الأسئلة في هذا المجلد"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف الأسئلة</span>
                      </button>

                      {!isDefaultMistakesFolderItem(selectedFolder) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFolder(selectedFolder)}
                          className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            isDarkMode
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                          }`}
                          title="حذف هذا المجلد ومحتوياته بالكامل"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف المجلد</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowPdfModePrompt(true)}
                        disabled={folderQuestions.length === 0 || isExportingPdf}
                        className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-black transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                          isDarkMode
                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                        }`}
                        title="تحميل الأسئلة الموجودة حالياً في المجلد كملف PDF"
                      >
                        {isExportingPdf ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {isExportingPdf
                            ? 'جاري تجهيز الـ PDF...'
                            : `تحميل PDF (${folderQuestions.length})`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowTimedPrompt(true)}
                        disabled={folderQuestions.length === 0}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/20 transition cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>ابدأ اختبار على المجلد</span>
                      </button>
                    </div>
                  </div>

                  {/* Per-Folder Custom Color Strip + Show Answers Toggle + Question Search */}
                  <div
                    className={`pt-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
                      isDarkMode ? 'border-slate-800/80' : 'border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-center flex-wrap gap-3">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className={`text-xs font-black flex items-center gap-1.5 ${
                          isDarkMode ? 'text-slate-300' : 'text-slate-700'
                        }`}>
                          <Palette className="w-3.5 h-3.5" style={{ color: activeFolderHex }} />
                          <span>لون المجلد:</span>
                        </span>
                        <FolderColorSwatches
                          selectedHex={activeFolderHex}
                          onSelectColor={(hex) => handleChangeFolderColor(selectedFolder.id, hex)}
                          isDarkMode={isDarkMode}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowAnswers((prev) => !prev)}
                        aria-pressed={showAnswers}
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-black transition cursor-pointer shrink-0 ${
                          showAnswers
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-sm'
                            : isDarkMode
                            ? 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        }`}
                        title={showAnswers ? 'إخفاء الإجابات وتوضيح الحل' : 'إظهار الإجابات وتوضيح الحل'}
                      >
                        {showAnswers ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{showAnswers ? 'عرض الإجابات: مفعّل' : 'عرض الإجابات'}</span>
                      </button>
                    </div>

                    {folderQuestions.length > 0 && (
                      <div className="relative w-full sm:w-64">
                        <Search className={`w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 ${
                          isDarkMode ? 'text-slate-500' : 'text-slate-400'
                        }`} />
                        <input
                          type="text"
                          value={questionSearch}
                          onChange={(e) => setQuestionSearch(e.target.value)}
                          placeholder="ابحث داخل أسئلة المجلد..."
                          className={`w-full pr-9 pl-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-blue-500/35 ${
                            isDarkMode
                              ? 'bg-slate-900/90 border-slate-700 text-white placeholder:text-slate-500'
                              : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Questions List */}
                <div className="space-y-4 pb-8">
                  {loadingQuestions ? (
                    <div className={`py-16 text-center text-sm font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      جاري تحميل الأسئلة...
                    </div>
                  ) : folderQuestions.length === 0 ? (
                    <div
                      className={`py-20 px-6 text-center rounded-3xl border space-y-3.5 ${
                        isDarkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <div
                        className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center border"
                        style={{
                          backgroundColor: hexToRgba(activeFolderHex, isDarkMode ? 0.14 : 0.1),
                          borderColor: hexToRgba(activeFolderHex, 0.3),
                          color: activeFolderHex,
                        }}
                      >
                        <FileQuestion className="w-8 h-8" />
                      </div>
                      <div className={`text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                        هذا المجلد لا يحتوي على أسئلة بعد
                      </div>
                      <p className={`text-xs sm:text-sm max-w-md mx-auto leading-relaxed ${
                        isDarkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}>
                        عندما تخطئ في أي اختبار مرفوع على المنصة، ينتقل الخطأ فورياً إلى مجلد الأخطاء، ويمكنك أيضاً حفظ أي سؤال يدوياً في مجلداتك الخاصة للتدرب عليها في أي وقت.
                      </p>
                    </div>
                  ) : filteredQuestions.length === 0 ? (
                    <div
                      className={`py-14 text-center rounded-3xl border ${
                        isDarkMode ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      لا توجد نتائج مطابقة لعبارة البحث "{questionSearch}".
                    </div>
                  ) : (
                    filteredQuestions.map((q, idx) => (
                      <MemoFolderQuestionCard
                        key={q.id || idx}
                        q={q}
                        idx={idx}
                        isDarkMode={isDarkMode}
                        accentHex={activeFolderHex}
                        showAnswers={showAnswers}
                        onZoomImage={handleZoomImage}
                        onDeleteQuestion={handleDeleteQuestion}
                      />
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className={`py-24 text-center text-sm font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                اختر مجلداً من القائمة لعرض الأسئلة المحفوظة فيه
              </div>
            )}
          </main>
        </div>
      </div>

      {/* In-app Notice / Alert Toast */}
      {folderNotice && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] max-w-md w-full px-4 animate-in slide-in-from-top-4 duration-200">
          <div
            className={`border-2 px-5 py-3.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3 text-xs md:text-sm font-bold text-right ${
              isDarkMode
                ? 'bg-amber-950 border-amber-500/80 text-amber-100'
                : 'bg-amber-50 border-amber-400 text-amber-950'
            }`}
          >
            <span>{folderNotice}</span>
            <button
              type="button"
              onClick={() => setFolderNotice(null)}
              className={`p-1 rounded-lg ${
                isDarkMode ? 'hover:bg-amber-900/60 text-amber-300' : 'hover:bg-amber-200/70 text-amber-800'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Folder Deletion Confirmation */}
      {folderToDelete && (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#070b14]/95' : 'bg-slate-900/60'
          }`}
        >
          <div
            className={`border rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-right space-y-6 ${
              isDarkMode ? 'bg-[#101726] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-2xl w-fit mx-auto">
              <Trash2 className="w-8 h-8" />
            </div>

            <div className="text-center space-y-2">
              <h3 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                حذف المجلد: "{folderToDelete.title}"؟
              </h3>
              <p className={`text-xs leading-relaxed px-2 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                هل أنت متأكد من رغبتك في حذف هذا المجلد؟ سيتم إزالة المجلد ومحتوياته المحفوظة.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                disabled={isDeletingFolder}
                onClick={confirmDeleteFolder}
                className="w-full py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs md:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeletingFolder ? 'جاري الحذف...' : 'نعم، حذف المجلد نهائياً'}</span>
              </button>

              <button
                type="button"
                disabled={isDeletingFolder}
                onClick={() => setFolderToDelete(null)}
                className={`w-full py-3 rounded-2xl text-xs font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700'
                    : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                }`}
              >
                إلغاء التراجع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete ALL Questions in Folder Modal */}
      {showDeleteAllQuestionsModal && selectedFolder && (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#070b14]/95' : 'bg-slate-900/60'
          }`}
        >
          <div
            className={`max-w-md w-full border rounded-3xl p-6 text-right space-y-4 shadow-2xl ${
              isDarkMode ? 'bg-[#101726] border-rose-500/30 text-white' : 'bg-white border-rose-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className={`text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  حذف كافة الأسئلة في المجلد
                </h4>
                <p className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  مجلد: {selectedFolder.title}
                </p>
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border text-xs leading-relaxed font-bold ${
                isDarkMode
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              هل أنت متأكد من رغبتك في حذف جميع الأسئلة ({folderQuestions.length} سؤال) من مجلد "{selectedFolder.title}" نهائياً؟
              <br />
              <span className="text-rose-500 font-black">ملاحظة:</span> سيتم حذف الأسئلة بالكامل من المجلد، ولن تعود مجدداً طالما لم تخطئ فيها مرة أخرى.
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteAllQuestionsModal(false)}
                disabled={isClearingQuestions}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                إلغاء التراجع
              </button>
              <button
                type="button"
                onClick={confirmDeleteAllQuestionsInFolder}
                disabled={isClearingQuestions}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition shadow-lg shadow-rose-600/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isClearingQuestions ? 'جاري الحذف...' : 'نعم، احذف كافة الأسئلة'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Timed vs Untimed Exam Launcher */}
      {showTimedPrompt && selectedFolder && (
        <div
          className={`fixed inset-0 z-[110] flex flex-col overflow-y-auto animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
          }`}
        >
          <header
            className={`px-4 sm:px-8 py-4 border-b flex items-center justify-between gap-4 shrink-0 ${
              isDarkMode ? 'border-slate-800 bg-[#0b1120]' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center border"
                style={{
                  backgroundColor: hexToRgba(activeFolderHex, isDarkMode ? 0.16 : 0.12),
                  borderColor: hexToRgba(activeFolderHex, 0.35),
                  color: activeFolderHex,
                }}
              >
                <Folder className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`text-lg sm:text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  إعداد اختبار المجلد: {selectedFolder.title}
                </h3>
                <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {folderQuestions.length} سؤال جاهز للتدريب المباشر
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTimedPrompt(false)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
            >
              <X className="w-4 h-4" />
              <span>رجوع</span>
            </button>
          </header>

          <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
            <div className="max-w-3xl w-full space-y-6">
              <div className="text-center space-y-2">
                <h4 className={`text-2xl sm:text-3xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  اختر أسلوب الاختبار المناسب للمراجعة
                </h4>
                <p className={`text-sm ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  اختبار الأسئلة التي قمت بحفظها يساعدك على سد الثغرات وتثبيت القوانين بدقة.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <button
                  type="button"
                  onClick={() => startExamWithMode(true)}
                  className={`group p-7 rounded-3xl border text-right space-y-4 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#101726] border-blue-500/35 hover:border-blue-400 shadow-xl shadow-blue-950/20'
                      : 'bg-white border-blue-200 hover:border-blue-400 shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="p-3 rounded-2xl bg-blue-500/15 text-blue-500">
                      <Clock className="w-7 h-7" />
                    </div>
                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-lg border ${
                        isDarkMode
                          ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                      }`}
                    >
                      مؤقت تنازلي
                    </span>
                  </div>
                  <div>
                    <h5 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      اختبار بوقت محدد
                    </h5>
                    <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      لقياس سرعتك ومحاكاة ضغط الوقت في الاختبار الفعلي بدقة عالية.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => startExamWithMode(false)}
                  className={`group p-7 rounded-3xl border text-right space-y-4 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#101726] border-emerald-500/35 hover:border-emerald-400 shadow-xl shadow-emerald-950/20'
                      : 'bg-white border-emerald-200 hover:border-emerald-400 shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-500">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-lg border ${
                        isDarkMode
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      تدريب حر
                    </span>
                  </div>
                  <div>
                    <h5 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      تدريب هادئ بدون وقت
                    </h5>
                    <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      للتركيز واستيعاب الأفكار والحل على السبورة الذكية بهدوء تام.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen PDF Export Mode Chooser */}
      {showPdfModePrompt && selectedFolder && (
        <div
          className={`fixed inset-0 z-[115] flex flex-col overflow-y-auto animate-in fade-in duration-150 ${
            isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f7fb] text-slate-900'
          }`}
        >
          <header
            className={`px-4 sm:px-8 py-4 border-b flex items-center justify-between gap-4 shrink-0 ${
              isDarkMode ? 'border-slate-800 bg-[#0b1120]' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`text-lg sm:text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  تصدير مجلد "{selectedFolder.title}" كملف PDF
                </h3>
                <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {folderQuestions.length} سؤال جاهز للتصدير الفوري
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPdfModePrompt(false)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
              }`}
            >
              <X className="w-4 h-4" />
              <span>رجوع</span>
            </button>
          </header>

          <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
            <div className="max-w-3xl w-full space-y-6">
              <div className="text-center space-y-2">
                <h4 className={`text-2xl sm:text-3xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  اختر صيغة ملف الـ PDF
                </h4>
                <p className={`text-sm ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  يُجهّز الملف فورياً للطباعة أو المراجعة عبر الهاتف والتابلت.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <button
                  type="button"
                  onClick={() => handleExportFolderPdf(true)}
                  className={`group p-7 rounded-3xl border text-right space-y-4 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#101726] border-emerald-500/35 hover:border-emerald-400 shadow-xl'
                      : 'bg-white border-emerald-200 hover:border-emerald-500 shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-500">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-lg border ${
                        isDarkMode
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      مع الحلول
                    </span>
                  </div>
                  <div>
                    <h5 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      ملف PDF محلول
                    </h5>
                    <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      يتضمن الأسئلة مع تحديد الإجابات الصحيحة وتوضيح الحل للمراجعة السريعة.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleExportFolderPdf(false)}
                  className={`group p-7 rounded-3xl border text-right space-y-4 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#101726] border-blue-500/35 hover:border-blue-400 shadow-xl'
                      : 'bg-white border-blue-200 hover:border-blue-500 shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="p-3 rounded-2xl bg-blue-500/15 text-blue-500">
                      <FileText className="w-7 h-7" />
                    </div>
                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-lg border ${
                        isDarkMode
                          ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                      }`}
                    >
                      أسئلة فقط
                    </span>
                  </div>
                  <div>
                    <h5 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      ملف PDF غير محلول
                    </h5>
                    <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      يحتوي على الأسئلة والصور والخيارات فقط بدون إظهار الإجابات للتدرب الذاتي.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for zooming question image in Folders */}
      {zoomedImage && (
        <div
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/95 animate-in fade-in duration-150 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center">
            <ExamQuestionImage
              src={zoomedImage}
              alt="صورة السؤال مكبرة"
              className="max-w-full max-h-[85vh] object-contain rounded-2xl border-2 border-emerald-500 shadow-2xl bg-white"
            />
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="mt-3 px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold border border-slate-700 hover:bg-slate-700 transition cursor-pointer"
            >
              إغلاق العرض المكبر ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
