import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  Award,
  BookmarkPlus,
  RefreshCw,
  Home,
  Check,
  Zap,
  FolderPlus,
  AlertCircle,
  Target,
  PenTool,
  PanelLeftClose,
  Layers,
  X,
  Folder,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  User,
  FileText,
  Calculator,
  BookOpen,
  Star,
  Trophy,
  Medal,
  Sparkles,
  Hourglass,
  ShieldAlert,
  ShieldCheck,
  ListChecks,
  Eye,
  EyeOff,
  Lock,
  Sun,
  Moon,
  BarChart3,
  Loader2,
  BookmarkCheck,
} from 'lucide-react';
import { SafeRaadAiText } from './SafeRaadAiText';
import {
  RaadAiClientError,
  buildQuestionExplanationCacheKey,
  getCachedQuestionExplanation,
  saveCachedQuestionExplanation,
  requestRaadAiReply,
  tryConvertImageUrlToDataUrl,
} from '../utils/raadAiStorage';
import confetti from 'canvas-confetti';
import { StudentUser, ExamQuestion, FolderItem, ExamSystemType } from '../types';
import { Whiteboard } from './Whiteboard';
import { NimrExamSystem } from './systems/NimrExamSystem';
import { DefaultExamSystem } from './systems/DefaultExamSystem';
import { BlueExamSystem } from './systems/BlueExamSystem';
import {
  ExamQuestionImage,
  doesQuestionNeedImageCheck,
  extractQuestionImageUrl,
  normalizeExamQuestionsList,
  prewarmExamImagePacks,
  resolveExamImageUrl,
} from '../utils/examImagePack';
import {
  db,
  isQuotaExceededActive,
  isQuotaExceededError,
  isTransientFirestoreError,
  OperationType,
  reportFirestoreListenerError,
  runResilientFirestoreWrite,
} from '../firebase';
import { saveLocalExamAttempt } from '../utils/examAttemptsCache';
import { saveStudentSessionDurable } from '../utils/studentSessionStore';
import { queuePendingExamAttempt, queuePendingUserPatch } from '../utils/firestoreSyncQueue';
import {
  addLocalFolderQuestion,
  createLocalFolder,
  ensureStudentFoldersLoaded,
  generateLocalFolderId,
  getStudentFoldersSnapshot,
  isDefaultMistakesFolderItem,
  removeLocalFolderQuestions,
  subscribeStudentFolders,
} from '../utils/studentFoldersStore';
import {
  prepareCumulativeMistakesWrite,
  applyLocalCumulativeMistakes,
  markQuestionAsPermanentlyDeleted,
  deleteCorrectQuestionsFromFolderPermanently,
} from '../mistakesService';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  writeBatch,
} from 'firebase/firestore';

interface FolderQuestionDoc {
  id: string; // Document ID in folder_questions collection
  folderId: string;
  originalQuestionId?: string;
  questionText: string;
}

interface ExamRunnerProps {
  examTitle: string;
  examId: string;
  questions?: ExamQuestion[];
  currentUser: StudentUser;
  defaultFolders: FolderItem[];
  onFinishExam: (result?: { percentage: number; examId: string; isFolderExam?: boolean }) => void;
  onExit: () => void;
  isTimedInitial?: boolean;
  examSystem?: ExamSystemType;
  durationMinutes?: number;
  targetPercentage?: number;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  isFolderExam?: boolean;
  folderId?: string;
  folderTitle?: string;
  courseId?: string;
  courseTitle?: string;
  resultDisplayMode?: 'immediate' | 'my_results';
  onOpenMyResults?: () => void;
  onExamQuestionsRepaired?: (examId: string, repairedQuestions: ExamQuestion[]) => void;
  logoUrl?: string;
}

export type StudentLevelKey = 'excellent' | 'very_good' | 'good' | 'acceptable' | 'weak';

export interface StudentLevelData {
  key: StudentLevelKey;
  title: string; // ممتاز / جيد جداً / جيد / مقبول / ضعيف
  statusTitle: string; // مجتاز بالاختبار / غير مجتاز بالاختبار
  isPassed: boolean;
  stars: number;
  badgeGradient: string;
  badgeTextColor: string;
  badgeBorderColor: string;
  glowColor: string;
  quote: string;
}

const MemoReviewQuestionCard = React.memo<{
  q: ExamQuestion;
  idx: number;
  userAns: number | undefined;
  customFolders: FolderItem[];
  isDarkMode: boolean;
  aiExplanation?: string;
  aiLoading?: boolean;
  aiError?: string;
  aiCooldownSeconds?: number;
  aiExpanded?: boolean;
  onToggleAiExplain: (q: ExamQuestion, idx: number, userAns: number | undefined) => void;
  onRetryAiExplain: (q: ExamQuestion, idx: number, userAns: number | undefined) => void;
  onZoomImage: (url: string) => void;
  onOpenFolderModal: (q: ExamQuestion) => void;
}>(({
  q,
  idx,
  userAns,
  customFolders,
  isDarkMode,
  aiExplanation,
  aiLoading,
  aiError,
  aiCooldownSeconds,
  aiExpanded,
  onToggleAiExplain,
  onRetryAiExplain,
  onZoomImage,
  onOpenFolderModal,
}) => {
  const isCorrect = userAns === q.correctOptionIndex;
  const isUnanswered = userAns === undefined;
  const optionsArr = Array.isArray(q.options) ? q.options : [];
  const userAnsLabel =
    isUnanswered || !optionsArr[userAns]
      ? 'لم تُجب على السؤال'
      : String(optionsArr[userAns]);
  const correctAnsLabel = optionsArr[q.correctOptionIndex]
    ? String(optionsArr[q.correctOptionIndex])
    : `الخيار ${q.correctOptionIndex + 1}`;

  return (
    <div
      className={`raad-card-interactive raad-question-row p-4 sm:p-5 rounded-2xl border transition-all ${
        isCorrect
          ? isDarkMode
            ? 'bg-emerald-950/20 border-emerald-500/30'
            : 'bg-emerald-50/60 border-emerald-200/90'
          : isDarkMode
          ? 'bg-rose-950/20 border-rose-500/30'
          : 'bg-rose-50/60 border-rose-200/90'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5 sm:gap-4">
        <div className="space-y-3 flex-1 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <span className="text-[11px] sm:text-xs font-black px-2.5 py-0.5 rounded-lg bg-blue-500/20 text-blue-600 border border-blue-500/30">
              سؤال {idx + 1}{q.section ? ` · ${q.section}` : ''}
            </span>
            {q.sourceTitle && (
              <span className={`text-[11px] font-semibold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {q.sourceTitle}
              </span>
            )}

            {isCorrect ? (
              <span className="text-[11px] sm:text-xs font-black px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-600 border border-emerald-500/30 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>إجابة صحيحة ✓</span>
              </span>
            ) : (
              <span className="text-[11px] sm:text-xs font-black px-2.5 py-0.5 rounded-lg bg-rose-500/20 text-rose-600 border border-rose-500/30 flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{isUnanswered ? 'لم يتم الحل' : 'إجابة خاطئة'}</span>
              </span>
            )}

            {!isCorrect && (
              <span
                className={`badge-colored text-[10px] sm:text-[11px] font-black px-2.5 py-0.5 rounded-lg border flex items-center gap-1 ${
                  isDarkMode
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-amber-100 text-amber-800 border-amber-300'
                }`}
              >
                <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                <span>محفوظ في مجلد الأخطاء 📌</span>
              </span>
            )}

            {customFolders.map((f) => (
              <span
                key={f.id}
                className={`badge-colored text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${
                  isDarkMode
                    ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                📁 {f.title}
              </span>
            ))}
          </div>

          <h4 className={`text-sm md:text-base font-black leading-relaxed ${isDarkMode ? 'text-white' : 'text-black'}`}>
            {q.questionText}
          </h4>

          {(() => {
            const qImg = extractQuestionImageUrl(q);
            if (!qImg) return null;
            return (
              <div className="relative group max-w-md">
                <div
                  onClick={() => onZoomImage(qImg)}
                  className="rounded-xl overflow-hidden border border-slate-700 p-1 bg-black/40 cursor-pointer hover:border-amber-400 transition"
                  title="انقر لتكبير صورة السؤال"
                >
                  <ExamQuestionImage
                    key={`${q.id || idx}::${qImg}`}
                    src={qImg}
                    alt="صورة السؤال"
                    className="max-h-48 object-contain rounded-lg mx-auto"
                  />
                </div>
                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={() => onZoomImage(qImg)}
                  className="absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-black/85 hover:bg-black text-amber-300 text-[11px] font-bold border border-amber-500/40 flex items-center gap-1 shadow transition cursor-pointer"
                >
                  <ZoomIn className="w-3 h-3 text-amber-400" />
                  <span>تكبير الصورة</span>
                </button>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {(Array.isArray(q.options) ? q.options : []).map((opt, optIdx) => {
              const isCorrectChoice = optIdx === q.correctOptionIndex;
              const isUserChoice = optIdx === userAns;

              let optStyle = isDarkMode
                ? 'bg-slate-800/50 border-slate-700/70 text-slate-300'
                : 'bg-white border-slate-200 text-black font-medium';

              if (isCorrectChoice) {
                optStyle = isDarkMode
                  ? 'bg-emerald-600/25 border-emerald-500/80 text-emerald-200 font-black'
                  : 'bg-emerald-100 border-emerald-500 text-emerald-950 font-black';
              } else if (isUserChoice && !isCorrectChoice) {
                optStyle = isDarkMode
                  ? 'bg-rose-600/20 border-rose-500/60 text-rose-300 font-bold line-through'
                  : 'bg-rose-100 border-rose-500 text-rose-950 font-bold line-through';
              }

              return (
                <div
                  key={optIdx}
                  className={`p-3 rounded-xl border text-xs md:text-sm flex items-center justify-between gap-2 ${optStyle}`}
                >
                  <span className="leading-relaxed">{typeof opt === 'string' ? opt : String(opt ?? '')}</span>
                  {isCorrectChoice && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                  {isUserChoice && !isCorrectChoice && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                </div>
              );
            })}
          </div>

          {/* Compact Student Answer vs Correct Answer Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div
              className={`px-3 py-2 rounded-xl border ${
                isCorrect
                  ? isDarkMode
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : isDarkMode
                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <span className="font-bold opacity-80">إجابتك: </span>
              <span className="font-black">{userAnsLabel}</span>
            </div>
            <div
              className={`px-3 py-2 rounded-xl border ${
                isDarkMode
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              <span className="font-bold opacity-80">الإجابة الصحيحة: </span>
              <span className="font-black">{correctAnsLabel}</span>
            </div>
          </div>

          {q.explanation && (
            <div
              className={`p-3 sm:p-3.5 rounded-xl border text-xs leading-relaxed ${
                isDarkMode
                  ? 'bg-slate-800/70 border-slate-700/80 text-slate-200'
                  : 'bg-slate-50 border-slate-300 text-black font-semibold'
              }`}
            >
              <span className="font-black text-amber-600 block mb-1">💡 التوضيح وطريقة الحل:</span>
              {q.explanation}
            </div>
          )}

          {/* Raad AI Error Notice + Retry */}
          {aiError && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                isDarkMode
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  : 'bg-rose-50 border-rose-300 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span className="break-words">{aiError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(aiLoading || (aiCooldownSeconds && aiCooldownSeconds > 0))}
                  onClick={() => onRetryAiExplain(q, idx, userAns)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-[11px] font-black flex items-center gap-1 tabular-nums cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>
                    {aiCooldownSeconds && aiCooldownSeconds > 0
                      ? `انتظر ${aiCooldownSeconds} ث`
                      : 'إعادة المحاولة'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Raad AI Cached / Streaming Explanation Panel (Royal Navy & Electric Blue) */}
          {aiExplanation && aiExpanded && (
            <div
              className={`p-3.5 sm:p-4 rounded-2xl border space-y-2 ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] border-r-2 border-r-[#38BDF8] text-[#F1F5F9]'
                  : 'bg-[#F4F7FC] border-blue-200 border-r-2 border-r-[#1D4ED8] text-slate-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs font-black">
                  <Sparkles className={`w-4 h-4 ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}`} />
                  <span className={isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]'}>
                    شرح رعد AI المبسط
                  </span>
                </div>
                {aiLoading ? (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                      isDarkMode
                        ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/35 text-[#BAE6FD]'
                        : 'bg-blue-50 border-blue-300 text-[#1D4ED8]'
                    }`}
                  >
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>جاري الكتابة...</span>
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                      isDarkMode
                        ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/35 text-[#BAE6FD]'
                        : 'bg-blue-50 border-blue-300 text-[#1D4ED8]'
                    }`}
                  >
                    <BookmarkCheck className="w-3 h-3" />
                    <span>محفوظ محلياً</span>
                  </span>
                )}
              </div>
              <SafeRaadAiText text={aiExplanation} isDarkMode={isDarkMode} compact />
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0 w-full md:w-auto pt-1 md:pt-0">
          <button
            type="button"
            disabled={Boolean(aiLoading || (!aiExplanation && aiCooldownSeconds && aiCooldownSeconds > 0))}
            onClick={() => onToggleAiExplain(q, idx, userAns)}
            className={`w-full md:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap border cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed tabular-nums ${
              isDarkMode
                ? 'bg-[#0F1B33] hover:bg-[#162849] text-[#38BDF8] border-[#1E3A5F] hover:border-[#38BDF8]/65'
                : 'bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border-blue-300'
            }`}
            title={aiExplanation ? 'عرض أو إخفاء شرح رعد AI المحفوظ محلياً' : 'اشرح المسألة خطوة بخطوة عبر رعد AI'}
          >
            {aiLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>جاري الشرح...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {aiExplanation
                    ? aiExpanded
                      ? 'إخفاء شرح رعد AI'
                      : 'عرض شرح رعد AI'
                    : 'اشرح المسألة (رعد AI)'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenFolderModal(q)}
            className={`w-full md:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-black transition whitespace-nowrap shadow-sm border cursor-pointer ${
              isDarkMode
                ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40 hover:border-amber-400'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-400 font-black'
            }`}
            title="إضافة أو حذف السؤال من مجلداتك"
          >
            <FolderPlus className="w-4 h-4 text-amber-500 shrink-0" />
            <span>إدارة مجلدات السؤال</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export const getStudentLevelData = (percentage: number): StudentLevelData => {
  if (percentage >= 90) {
    return {
      key: 'excellent',
      title: 'ممتاز',
      statusTitle: 'مجتاز بالاختبار بتفوق',
      isPassed: true,
      stars: 5,
      badgeGradient: 'from-amber-400 via-yellow-500 to-amber-600',
      badgeTextColor: 'text-amber-500',
      badgeBorderColor: 'border-amber-400/50',
      glowColor: 'from-amber-500/20 via-yellow-500/10 to-transparent',
      quote: 'أداء استثنائي وتفوق باهر! حققت مرتبة الشرف والامتياز بكل جدارة 🌟',
    };
  } else if (percentage >= 80) {
    return {
      key: 'very_good',
      title: 'جيد جداً',
      statusTitle: 'مجتاز بالاختبار بتميز',
      isPassed: true,
      stars: 4,
      badgeGradient: 'from-blue-500 via-indigo-600 to-sky-500',
      badgeTextColor: 'text-blue-500',
      badgeBorderColor: 'border-blue-400/50',
      glowColor: 'from-blue-500/20 via-indigo-500/10 to-transparent',
      quote: 'مستوى رائع ومتقن! واصل الإبداع، أنت على بُعد خطوات بسيطة جداً من الدرجة الكاملة 🥈',
    };
  } else if (percentage >= 70) {
    return {
      key: 'good',
      title: 'جيد',
      statusTitle: 'مجتاز بالاختبار بنجاح',
      isPassed: true,
      stars: 3,
      badgeGradient: 'from-emerald-500 via-teal-600 to-green-500',
      badgeTextColor: 'text-emerald-500',
      badgeBorderColor: 'border-emerald-400/50',
      glowColor: 'from-emerald-500/20 via-teal-500/10 to-transparent',
      quote: 'أداء طيب وناجح! استمر في حل التمارين لتصل إلى أعلى مراتب التميز والامتياز 🥉',
    };
  } else if (percentage >= 60) {
    return {
      key: 'acceptable',
      title: 'مقبول',
      statusTitle: 'مجتاز بالاختبار',
      isPassed: true,
      stars: 2,
      badgeGradient: 'from-amber-600 via-orange-500 to-yellow-600',
      badgeTextColor: 'text-amber-600',
      badgeBorderColor: 'border-amber-400/50',
      glowColor: 'from-amber-500/20 via-orange-500/10 to-transparent',
      quote: 'تم اجتياز الاختبار بنجاح! راجع أخطاءك في مجلد الأخطاء لترتقي بمستواك نحو الامتياز 🎯',
    };
  } else {
    return {
      key: 'weak',
      title: 'ضعيف',
      statusTitle: 'غير مجتاز بالاختبار',
      isPassed: false,
      stars: 1,
      badgeGradient: 'from-rose-500 via-red-600 to-rose-700',
      badgeTextColor: 'text-rose-500',
      badgeBorderColor: 'border-rose-400/50',
      glowColor: 'from-rose-500/20 via-red-500/10 to-transparent',
      quote: 'فرصة للتعلم والتطوير! تم حفظ جميع أخطائك في مجلد الأخطاء لتتدرب عليها وتعاود المحاولة بقوة 🚀',
    };
  }
};

export interface ExamResultVisualTheme {
  rightGradient: string;
  ringColor: string;
  ringGlow: string;
  accentGlowBg: string;
  headline: string;
  levelLabel: string;
}

export const getExamResultTheme = (percentage: number, isDarkMode: boolean): ExamResultVisualTheme => {
  if (percentage >= 90) {
    return {
      rightGradient: isDarkMode
        ? 'linear-gradient(140deg, #042F2E 0%, #065F46 48%, #0F766E 100%)'
        : 'linear-gradient(140deg, #047857 0%, #059669 52%, #0D9488 100%)',
      ringColor: '#FBBF24',
      ringGlow: 'rgba(251, 191, 36, 0.45)',
      accentGlowBg: 'radial-gradient(circle at 75% 25%, rgba(251, 191, 36, 0.24), transparent 58%)',
      headline: 'أداء استثنائي يقرّبك من الدرجة الكاملة',
      levelLabel: 'ممتاز',
    };
  }
  if (percentage >= 80) {
    return {
      rightGradient: isDarkMode
        ? 'linear-gradient(140deg, #0F172A 0%, #1E3A8A 50%, #0369A1 100%)'
        : 'linear-gradient(140deg, #1E40AF 0%, #1D4ED8 50%, #0284C7 100%)',
      ringColor: '#38BDF8',
      ringGlow: 'rgba(56, 189, 248, 0.45)',
      accentGlowBg: 'radial-gradient(circle at 75% 25%, rgba(56, 189, 248, 0.22), transparent 58%)',
      headline: 'مستوى رائع ومتميز، خطوة بسيطة عن القمة',
      levelLabel: 'جيد جداً',
    };
  }
  if (percentage >= 70) {
    return {
      rightGradient: isDarkMode
        ? 'linear-gradient(140deg, #0E293E 0%, #155E75 50%, #0F766E 100%)'
        : 'linear-gradient(140deg, #164E63 0%, #0E7490 52%, #0D9488 100%)',
      ringColor: '#2DD4BF',
      ringGlow: 'rgba(45, 212, 191, 0.4)',
      accentGlowBg: 'radial-gradient(circle at 75% 25%, rgba(45, 212, 191, 0.2), transparent 58%)',
      headline: 'نتيجة موفقة! كل محاولة تقرّبك من القمة',
      levelLabel: 'جيد',
    };
  }
  if (percentage >= 50) {
    return {
      rightGradient: isDarkMode
        ? 'linear-gradient(140deg, #3B1806 0%, #92400E 52%, #B45309 100%)'
        : 'linear-gradient(140deg, #B45309 0%, #D97706 55%, #EA580C 100%)',
      ringColor: '#FCD34D',
      ringGlow: 'rgba(252, 211, 77, 0.4)',
      accentGlowBg: 'radial-gradient(circle at 75% 25%, rgba(251, 191, 36, 0.22), transparent 58%)',
      headline: 'تقدّم جيد، واصل التدريب لرفع نتيجتك',
      levelLabel: 'مقبول',
    };
  }
  return {
    rightGradient: isDarkMode
      ? 'linear-gradient(140deg, #3B0718 0%, #881337 52%, #9F1239 100%)'
      : 'linear-gradient(140deg, #9F1239 0%, #BE123C 55%, #E11D48 100%)',
    ringColor: '#FDA4AF',
    ringGlow: 'rgba(253, 164, 175, 0.4)',
    accentGlowBg: 'radial-gradient(circle at 75% 25%, rgba(251, 113, 133, 0.2), transparent 58%)',
    headline: 'بداية الطريق للتطور — راجع أخطاءك الآن',
    levelLabel: 'يحتاج للمراجعة',
  };
};

export const formatDigitalTime = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export const formatArabicTime = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m === 0) {
    return `${s} ثانية`;
  }
  if (s === 0) {
    if (m === 1) return 'دقيقة واحدة';
    if (m === 2) return 'دقيقتان';
    if (m >= 3 && m <= 10) return `${m} دقائق`;
    return `${m} دقيقة`;
  }
  let mStr = `${m} دقيقة`;
  if (m === 1) mStr = 'دقيقة واحدة';
  else if (m === 2) mStr = 'دقيقتان';
  else if (m >= 3 && m <= 10) mStr = `${m} دقائق`;

  return `${mStr} و ${s} ثانية`;
};

const StudentLevelIllustration: React.FC<{
  levelKey: StudentLevelKey;
  isDarkMode: boolean;
}> = ({ levelKey }) => {
  if (levelKey === 'excellent') {
    return (
      <svg className="w-32 h-32 md:w-40 md:h-40 drop-shadow-2xl" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="glowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r="68" fill="url(#glowGrad)" />
        <circle cx="80" cy="80" r="54" fill="#FEF3C7" fillOpacity="0.25" stroke="#F59E0B" strokeWidth="2" strokeDasharray="4 3" />
        
        {/* Base */}
        <rect x="56" y="118" width="48" height="10" rx="3" fill="#92400E" />
        <path d="M62 118 L68 98 L92 98 L98 118 Z" fill="url(#goldGrad)" />
        <rect x="73" y="94" width="14" height="6" fill="#F59E0B" />
        
        {/* Trophy Cup */}
        <path d="M50 48 Q50 94 80 94 Q110 94 110 48 Z" fill="url(#goldGrad)" />
        <path d="M54 52 Q54 88 80 88 Q106 88 106 52 Z" fill="#FBBF24" fillOpacity="0.4" />
        
        {/* Handles */}
        <path d="M50 54 C34 54 34 76 52 78" stroke="url(#goldGrad)" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M110 54 C126 54 126 76 108 78" stroke="url(#goldGrad)" strokeWidth="6" strokeLinecap="round" fill="none" />
        
        {/* Crown on top */}
        <path d="M64 42 L68 28 L80 36 L92 28 L96 42 Z" fill="#F59E0B" stroke="#B45309" strokeWidth="1.5" />
        <circle cx="68" cy="27" r="2.5" fill="#EF4444" />
        <circle cx="80" cy="35" r="3" fill="#3B82F6" />
        <circle cx="92" cy="27" r="2.5" fill="#10B981" />
        
        {/* Star in Cup */}
        <path d="M80 58 L82.5 64 L89 65 L84 69.5 L85.5 76 L80 72.5 L74.5 76 L76 69.5 L71 65 L77.5 64 Z" fill="#FEF08A" stroke="#B45309" strokeWidth="1" />
        
        {/* Laurels */}
        <path d="M40 106 Q36 84 46 68" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        <path d="M120 106 Q124 84 114 68" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        
        {/* 5 Stars */}
        <g fill="#F59E0B">
          <circle cx="34" cy="46" r="3" />
          <circle cx="54" cy="22" r="3" />
          <circle cx="80" cy="14" r="3.5" fill="#EF4444" stroke="#F59E0B" strokeWidth="1.5" />
          <circle cx="106" cy="22" r="3" />
          <circle cx="126" cy="46" r="3" />
        </g>
      </svg>
    );
  }

  if (levelKey === 'very_good') {
    return (
      <svg className="w-32 h-32 md:w-40 md:h-40 drop-shadow-2xl" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="blueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#93C5FD" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
          <linearGradient id="silverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="50%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id="blueGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#BFDBFE" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r="68" fill="url(#blueGlow)" />
        
        {/* Ribbon */}
        <path d="M62 40 L50 96 L66 88 L80 102 L70 40 Z" fill="#2563EB" />
        <path d="M98 40 L110 96 L94 88 L80 102 L90 40 Z" fill="#1D4ED8" />
        <path d="M66 40 L58 84 L70 78 Z" fill="#60A5FA" />
        <path d="M94 40 L102 84 L90 78 Z" fill="#3B82F6" />
        
        {/* Medallion Outer */}
        <circle cx="80" cy="74" r="38" fill="url(#silverGrad)" stroke="#475569" strokeWidth="2" />
        <circle cx="80" cy="74" r="32" fill="url(#blueGrad)" />
        <circle cx="80" cy="74" r="28" stroke="#93C5FD" strokeWidth="1.5" strokeDasharray="3 3" />
        
        {/* Central Star */}
        <path d="M80 54 L84 66 L96 68 L86 76 L89 88 L80 81 L71 88 L74 76 L64 68 L76 66 Z" fill="#FFFFFF" />
        
        {/* Laurels */}
        <path d="M42 98 Q36 76 46 60" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M118 98 Q124 76 114 60" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" />
        
        {/* 4 Stars banner */}
        <g fill="#F59E0B">
          <circle cx="52" cy="120" r="3" />
          <circle cx="70" cy="124" r="3.5" />
          <circle cx="90" cy="124" r="3.5" />
          <circle cx="108" cy="120" r="3" />
        </g>
      </svg>
    );
  }

  if (levelKey === 'good') {
    return (
      <svg className="w-32 h-32 md:w-40 md:h-40 drop-shadow-2xl" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="emeraldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#6EE7B7" />
            <stop offset="50%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id="emeraldGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r="68" fill="url(#emeraldGlow)" />
        
        {/* Shield */}
        <path d="M80 32 L116 46 C116 82 98 108 80 122 C62 108 44 82 44 46 Z" fill="url(#emeraldGrad)" stroke="#065F46" strokeWidth="2.5" />
        <path d="M80 40 L108 51 C108 80 94 100 80 112 C66 100 52 80 52 51 Z" fill="#34D399" fillOpacity="0.25" stroke="#A7F3D0" strokeWidth="1.5" />
        
        {/* Checkmark in shield */}
        <path d="M68 76 L76 84 L94 64" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        
        {/* Top ribbon / crown */}
        <path d="M62 30 L80 20 L98 30 Z" fill="#F59E0B" />
        <circle cx="80" cy="20" r="2.5" fill="#EF4444" />
        
        {/* 3 Stars */}
        <g fill="#F59E0B">
          <circle cx="64" cy="132" r="3" />
          <circle cx="80" cy="134" r="3.5" />
          <circle cx="96" cy="132" r="3" />
        </g>
      </svg>
    );
  }

  if (levelKey === 'acceptable') {
    return (
      <svg className="w-32 h-32 md:w-40 md:h-40 drop-shadow-2xl" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="amberGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FCD34D" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id="amberGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r="68" fill="url(#amberGlow)" />
        
        {/* Target Rings */}
        <circle cx="80" cy="80" r="46" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="3" />
        <circle cx="80" cy="80" r="34" fill="#FDE68A" stroke="#D97706" strokeWidth="2.5" />
        <circle cx="80" cy="80" r="22" fill="url(#amberGrad)" stroke="#B45309" strokeWidth="2" />
        
        {/* Bullseye check */}
        <path d="M72 80 L78 86 L90 74" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        
        {/* Compass Crosshairs */}
        <line x1="80" y1="26" x2="80" y2="38" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        <line x1="80" y1="122" x2="80" y2="134" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        <line x1="26" y1="80" x2="38" y2="80" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        <line x1="122" y1="80" x2="134" y2="80" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
        
        {/* 2 Stars */}
        <g fill="#F59E0B">
          <circle cx="70" cy="138" r="3.5" />
          <circle cx="90" cy="138" r="3.5" />
        </g>
      </svg>
    );
  }

  // weak (ضعيف / غير مجتاز)
  return (
    <svg className="w-32 h-32 md:w-40 md:h-40 drop-shadow-2xl" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="roseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FDA4AF" />
          <stop offset="50%" stopColor="#F43F5E" />
          <stop offset="100%" stopColor="#BE123C" />
        </linearGradient>
        <linearGradient id="roseGlow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FECDD3" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <circle cx="80" cy="80" r="68" fill="url(#roseGlow)" />
      
      {/* Target Base / Launchpad */}
      <circle cx="80" cy="80" r="48" fill="#FFF1F2" stroke="#F43F5E" strokeWidth="2" strokeDasharray="4 3" />
      
      {/* Training Rocket Preparing to launch */}
      <path d="M80 34 C88 44 94 62 94 84 L66 84 C66 62 72 44 80 34 Z" fill="url(#roseGrad)" stroke="#9F1239" strokeWidth="1.5" />
      <circle cx="80" cy="58" r="6" fill="#FFFFFF" stroke="#BE123C" strokeWidth="1.5" />
      <circle cx="80" cy="58" r="3" fill="#38BDF8" />
      
      {/* Fins */}
      <path d="M66 74 L52 88 L66 88 Z" fill="#E11D48" />
      <path d="M94 74 L108 88 L94 88 Z" fill="#E11D48" />
      
      {/* Launch Thruster Flames */}
      <path d="M72 86 L80 102 L88 86 Z" fill="#F59E0B" />
      <path d="M75 86 L80 96 L85 86 Z" fill="#FEF08A" />
      
      {/* Alert badge at bottom */}
      <rect x="46" y="112" width="68" height="20" rx="10" fill="#FFE4E6" stroke="#F43F5E" strokeWidth="1.5" />
      <text x="80" y="126" textAnchor="middle" fill="#E11D48" fontSize="10" fontWeight="900" fontFamily="sans-serif">
        فرصة للتعلم 🚀
      </text>
    </svg>
  );
};

export const ExamRunner: React.FC<ExamRunnerProps> = ({
  examTitle,
  examId,
  questions = [],
  currentUser,
  defaultFolders = [],
  onFinishExam,
  onExit,
  isTimedInitial = false,
  examSystem = 'nimr',
  durationMinutes,
  targetPercentage = 90,
  isDarkMode = true,
  onToggleDarkMode,
  isFolderExam = false,
  folderId,
  folderTitle,
  courseId,
  courseTitle,
  resultDisplayMode = 'immediate',
  onExamQuestionsRepaired,
  logoUrl,
}) => {
  const currentCourseId = courseId || 'course_default_1';
  const [repairedQuestionsByExamId, setRepairedQuestionsByExamId] = useState<
    Record<string, ExamQuestion[]>
  >({});
  const healedExamIdsRef = useRef<Set<string>>(new Set());
  const prewarmedExamKeyRef = useRef<string>('');

  // Normalize and guard questions to completely eliminate any possibility of an empty or broken screen
  const safeQuestions: ExamQuestion[] = useMemo(() => {
    const sourceList = repairedQuestionsByExamId[examId] || questions;
    if (Array.isArray(sourceList) && sourceList.length > 0) {
      return normalizeExamQuestionsList(sourceList).map((nq, idx) => ({
        ...nq,
        questionText: nq.questionText || (nq.imageUrl ? `سؤال رقم ${idx + 1} (انظر الصورة المرفقة)` : `سؤال ${idx + 1}`),
      }));
    }
    return [
      {
        id: 'q_default_1',
        questionText: 'سؤال تدريبي: ما ناتج قسمة 120 على 4؟',
        imageUrl: '',
        options: ['30', '25', '40', '35'],
        correctOptionIndex: 0,
        explanation: '120 ÷ 4 = 30.',
      },
      {
        id: 'q_default_2',
        questionText: 'سماء : نجوم (تناظر لفظي)',
        imageUrl: '',
        options: ['حديقة : أشجار', 'بحر : سمك', 'غابة : حيوانات', 'مدينة : سيارات'],
        correctOptionIndex: 0,
        explanation: 'العلاقة: مكانية وتكوينية (السماء تزينها النجوم والحديقة تزينها الأشجار).',
      },
      {
        id: 'q_default_3',
        questionText: 'إذا كان س + ص = 10 و س - ص = 4 ، فما قيمة س؟',
        imageUrl: '',
        options: ['7', '6', '8', '5'],
        correctOptionIndex: 0,
        explanation: 'بجمع المعادلتين: 2س = 14 => س = 7.',
      }
    ];
  }, [examId, questions, repairedQuestionsByExamId]);

  const [currentIdx, setCurrentIdx] = useState(0);

  // Prewarm all referenced Firestore image packs & self-heal stale local exam questions AT MOST ONCE per exam load
  // (Never re-fetch on question navigation or lightbox zoom)
  useEffect(() => {
    if (safeQuestions.length === 0) return;
    const examKey = `${examId || 'anon'}::${safeQuestions.length}`;
    if (prewarmedExamKeyRef.current === examKey) return;
    prewarmedExamKeyRef.current = examKey;

    let active = true;
    void (async () => {
      const packsHealthy = await prewarmExamImagePacks(safeQuestions);
      if (!active) return;
      const needsHeal =
        !isFolderExam &&
        Boolean(examId) &&
        !healedExamIdsRef.current.has(examId) &&
        !isQuotaExceededActive() &&
        (!packsHealthy || safeQuestions.some((q) => doesQuestionNeedImageCheck(q)));
      if (!needsHeal) return;

      healedExamIdsRef.current.add(examId);
      try {
        const ref = doc(db, 'content_items', examId);
        // Server check only if truly broken/missing pack and not already healed
        const snap = (await Promise.race([
          getDocFromServer(ref).catch(() => getDoc(ref)),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
        ])) as any;
        if (!active || !snap || !snap.exists?.()) return;
        const data = snap.data();
        if (!Array.isArray(data?.questions) || data.questions.length === 0) return;
        const normalizedServerQs = normalizeExamQuestionsList(data.questions);
        // Only update state/cache if question image references actually changed (avoid no-op writes/re-renders)
        const prevSig = safeQuestions.map((q) => extractQuestionImageUrl(q)).join('|');
        const nextSig = normalizedServerQs.map((q) => extractQuestionImageUrl(q)).join('|');
        if (prevSig === nextSig && normalizedServerQs.length === safeQuestions.length) return;

        await prewarmExamImagePacks(normalizedServerQs);
        if (!active) return;
        setRepairedQuestionsByExamId((prev) => ({
          ...prev,
          [examId]: normalizedServerQs,
        }));
        onExamQuestionsRepaired?.(examId, normalizedServerQs);
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [examId, isFolderExam, onExamQuestionsRepaired, safeQuestions]);

  // Eagerly preload next 2 questions' cached/resolved images for instant transitions (0 reads for failed/cached packs)
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    let active = true;
    const targets = [safeQuestions[currentIdx], safeQuestions[currentIdx + 1], safeQuestions[currentIdx + 2]].filter(
      Boolean
    ) as ExamQuestion[];
    targets.forEach((tq) => {
      const rawUrl = extractQuestionImageUrl(tq);
      if (!rawUrl || preloadedUrlsRef.current.has(rawUrl)) return;
      preloadedUrlsRef.current.add(rawUrl);
      void resolveExamImageUrl(rawUrl).then((resolved) => {
        if (!active || !resolved) return;
        const preload = new Image();
        preload.referrerPolicy = 'no-referrer';
        preload.src = resolved;
      });
    });
    return () => {
      active = false;
    };
  }, [currentIdx, safeQuestions]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [isFinished, setIsFinished] = useState(false);
  const [examStartTime, setExamStartTime] = useState<number>(() => Date.now());
  const [timeSpentSeconds, setTimeSpentSeconds] = useState<number>(0);
  const [isTimed] = useState(isTimedInitial);
  const [showMobileQuestionsList, setShowMobileQuestionsList] = useState(false);
  const [showQuestionsReview, setShowQuestionsReview] = useState(true);
  const [aiExplanations, setAiExplanations] = useState<Record<number, string>>({});
  const [aiLoadingByIdx, setAiLoadingByIdx] = useState<Record<number, boolean>>({});
  const [aiErrorByIdx, setAiErrorByIdx] = useState<Record<number, string>>({});
  const [aiExpandedByIdx, setAiExpandedByIdx] = useState<Record<number, boolean>>({});
  const [aiCooldownSeconds, setAiCooldownSeconds] = useState<number>(0);
  const [isBulkExplainingWrong, setIsBulkExplainingWrong] = useState(false);
  const aiLoadingRef = useRef<Record<number, boolean>>({});
  const aiCooldownSecondsRef = useRef<number>(0);

  useEffect(() => {
    aiCooldownSecondsRef.current = aiCooldownSeconds;
    if (aiCooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setAiCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [aiCooldownSeconds]);

  // Preload any locally cached Raad AI explanations as soon as exam finishes (0 API calls)
  useEffect(() => {
    if (!isFinished) return;
    const preloaded: Record<number, string> = {};
    safeQuestions.forEach((q, idx) => {
      const cacheKey = buildQuestionExplanationCacheKey(q, extractQuestionImageUrl(q));
      const cached = getCachedQuestionExplanation(cacheKey);
      if (cached) {
        preloaded[idx] = cached;
      }
    });
    if (Object.keys(preloaded).length > 0) {
      setAiExplanations((prev) => ({ ...preloaded, ...prev }));
    }
  }, [isFinished, safeQuestions]);

  const explainSingleQuestionWithAi = useCallback(
    async (q: ExamQuestion, idx: number, userAns: number | undefined): Promise<boolean> => {
      if (aiLoadingRef.current[idx]) return false;
      const rawImgUrl = extractQuestionImageUrl(q);
      const cacheKey = buildQuestionExplanationCacheKey(q, rawImgUrl);

      // Priority 1: instant localStorage hit (0 API calls)
      const cached = getCachedQuestionExplanation(cacheKey);
      if (cached) {
        setAiExplanations((prev) => ({ ...prev, [idx]: cached }));
        setAiExpandedByIdx((prev) => ({ ...prev, [idx]: true }));
        setAiErrorByIdx((prev) => {
          if (!prev[idx]) return prev;
          const next = { ...prev };
          delete next[idx];
          return next;
        });
        return true;
      }

      if (aiCooldownSecondsRef.current > 0) return false;

      aiLoadingRef.current[idx] = true;
      setAiLoadingByIdx((prev) => ({ ...prev, [idx]: true }));
      setAiExpandedByIdx((prev) => ({ ...prev, [idx]: true }));
      setAiErrorByIdx((prev) => {
        if (!prev[idx]) return prev;
        const next = { ...prev };
        delete next[idx];
        return next;
      });

      try {
        const opts = Array.isArray(q.options) ? q.options : [];
        const userLabel =
          userAns === undefined || !opts[userAns]
            ? 'لم يُجب الطالب على السؤال'
            : String(opts[userAns]);
        const correctLabel = opts[q.correctOptionIndex]
          ? String(opts[q.correctOptionIndex])
          : `الخيار رقم ${q.correctOptionIndex + 1}`;

        const promptLines = [
          `السؤال: ${q.questionText || '(السؤال في الصورة المرفقة)'}`,
          opts.length > 0 ? `الخيارات: ${opts.map((o, i) => `${i + 1}) ${o}`).join(' | ')}` : '',
          `إجابة الطالب: ${userLabel}`,
          `الإجابة الصحيحة: ${correctLabel}`,
          q.explanation ? `تلميح: ${q.explanation}` : '',
          'اشرح سبب صحة الإجابة خطوة بخطوة بإيجاز.',
        ].filter(Boolean);

        let imagePayload: { data: string; mimeType: string } | undefined;
        if (rawImgUrl) {
          const resolved = await resolveExamImageUrl(rawImgUrl).catch(() => rawImgUrl);
          const converted = await tryConvertImageUrlToDataUrl(resolved || rawImgUrl);
          if (converted) {
            imagePayload = converted;
          }
        }

        const explanationText = await requestRaadAiReply({
          payload: {
            action: 'explain',
            message: promptLines.join('\n'),
            image: imagePayload,
          },
        });

        saveCachedQuestionExplanation(cacheKey, explanationText);
        setAiExplanations((prev) => ({ ...prev, [idx]: explanationText }));
        setAiExpandedByIdx((prev) => ({ ...prev, [idx]: true }));
        return true;
      } catch (err) {
        if (err instanceof RaadAiClientError && err.status === 429) {
          setAiCooldownSeconds(err.retryAfterSeconds || 20);
        }
        setAiExplanations((prev) => {
          if (prev[idx]) {
            const next = { ...prev };
            delete next[idx];
            return next;
          }
          return prev;
        });
        setAiErrorByIdx((prev) => ({
          ...prev,
          [idx]: err instanceof Error ? err.message : 'تعذّر توليد الشرح حالياً.',
        }));
        return false;
      } finally {
        aiLoadingRef.current[idx] = false;
        setAiLoadingByIdx((prev) => ({ ...prev, [idx]: false }));
      }
    },
    []
  );

  const handleToggleAiExplain = useCallback(
    (q: ExamQuestion, idx: number, userAns: number | undefined) => {
      if (aiLoadingRef.current[idx]) return;
      const hasLoaded = Boolean(aiExplanations[idx]);
      if (hasLoaded) {
        setAiExpandedByIdx((prev) => ({ ...prev, [idx]: !prev[idx] }));
        return;
      }
      if (aiCooldownSecondsRef.current > 0) return;
      void explainSingleQuestionWithAi(q, idx, userAns);
    },
    [aiExplanations, explainSingleQuestionWithAi]
  );

  const handleRetryAiExplain = useCallback(
    (q: ExamQuestion, idx: number, userAns: number | undefined) => {
      if (aiLoadingRef.current[idx] || aiCooldownSecondsRef.current > 0) return;
      void explainSingleQuestionWithAi(q, idx, userAns);
    },
    [explainSingleQuestionWithAi]
  );

  const handleExplainWrongQuestions = useCallback(async () => {
    if (isBulkExplainingWrong || aiCooldownSecondsRef.current > 0) return;
    const wrongIndices = safeQuestions
      .map((q, idx) => ({ q, idx, userAns: selectedAnswers[idx] }))
      .filter(({ q, userAns }) => userAns !== q.correctOptionIndex);

    if (wrongIndices.length === 0) return;

    // Immediately expand any already-cached wrong questions
    setAiExpandedByIdx((prev) => {
      const next = { ...prev };
      wrongIndices.forEach(({ idx }) => {
        if (aiExplanations[idx]) next[idx] = true;
      });
      return next;
    });

    setIsBulkExplainingWrong(true);
    try {
      let sentAnyNetworkCall = false;
      for (const item of wrongIndices) {
        if (aiExplanations[item.idx]) continue;
        if (aiCooldownSecondsRef.current > 0) break;
        const rawImgUrl = extractQuestionImageUrl(item.q);
        const cacheKey = buildQuestionExplanationCacheKey(item.q, rawImgUrl);
        const hasCache = Boolean(getCachedQuestionExplanation(cacheKey));
        if (!hasCache && sentAnyNetworkCall) {
          await new Promise((resolve) => window.setTimeout(resolve, 1200));
          if (aiCooldownSecondsRef.current > 0) break;
        }
        const ok = await explainSingleQuestionWithAi(item.q, item.idx, item.userAns);
        if (!hasCache) sentAnyNetworkCall = true;
        // Stop early on API key missing or rate-limit errors instead of spamming failed calls
        if (!ok || aiCooldownSecondsRef.current > 0) break;
      }
    } finally {
      setIsBulkExplainingWrong(false);
    }
  }, [aiExplanations, explainSingleQuestionWithAi, isBulkExplainingWrong, safeQuestions, selectedAnswers]);

  const finishSubmittedRef = useRef<boolean>(false);
  const selectedAnswersRef = useRef<Record<number, number>>(selectedAnswers);
  useEffect(() => {
    selectedAnswersRef.current = selectedAnswers;
  }, [selectedAnswers]);

  // Exam system mode: 'nimr' | 'standard' | 'blue'
  const [systemMode, setSystemMode] = useState<ExamSystemType>(examSystem || 'nimr');

  useEffect(() => {
    if (examSystem) {
      setSystemMode(examSystem);
    }
  }, [examSystem]);

  const handleCycleExamSystem = useCallback(() => {
    const cycleOrder: ExamSystemType[] = ['blue', 'standard', 'nimr'];
    setSystemMode((prev) => {
      const idx = cycleOrder.indexOf(prev);
      return cycleOrder[idx === -1 ? 0 : (idx + 1) % cycleOrder.length];
    });
  }, []);

  // 1. Whiteboard visibility toggle: on desktop (>=1024px) start open, on mobile (<1024px) default closed so question is neatly framed in phone
  const [isWhiteboardOpen, setIsWhiteboardOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return false;
  });
  const [mobileViewMode, setMobileViewMode] = useState<'question' | 'whiteboard'>('question');

  // 2. Real-time user folders and folder questions
  const [userFolders, setUserFolders] = useState<FolderItem[]>(defaultFolders || []);
  const [userFolderQuestions, setUserFolderQuestions] = useState<FolderQuestionDoc[]>([]);
  const [showFolderModalForQ, setShowFolderModalForQ] = useState<ExamQuestion | null>(null);
  const [newFolderNameInput, setNewFolderNameInput] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [folderActionToast, setFolderActionToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const [processingFolderIds, setProcessingFolderIds] = useState<Record<string, boolean>>({});

  // 3. Silent automatic transfer of mistakes in the background
  const [autoSavedMistakeIds, setAutoSavedMistakeIds] = useState<Record<string, boolean>>({});

  // 4. Prompt to delete correctly answered questions upon returning to platform from folder exam
  const [showDeleteCorrectPrompt, setShowDeleteCorrectPrompt] = useState(false);
  const [isDeletingCorrectQuestions, setIsDeletingCorrectQuestions] = useState(false);
  const [deleteCorrectError, setDeleteCorrectError] = useState<string | null>(null);

  // 5. Zoom Question Image Lightbox
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [imageZoomScale, setImageZoomScale] = useState<number>(1);

  // 6. Section Instructions, Exam Instructions, and Equations Modals (المستطيلات الأربعة تحت الأسئلة)
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [showExamInstructionsModal, setShowExamInstructionsModal] = useState(false);
  const [showEquationsModal, setShowEquationsModal] = useState(false);

  // Student National ID: توليد رقم هوية مختلف وعشوائي لكل مستخدم (10 أرقام تبدأ بـ 10)
  const nationalId = useMemo(() => {
    if (currentUser?.nationalId && currentUser.nationalId.trim() !== '') {
      return currentUser.nationalId;
    }
    const seed = (currentUser?.id || currentUser?.email || currentUser?.name || 'std_guest');
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = ((hash << 5) - hash) + seed.charCodeAt(i);
      hash = hash & hash;
    }
    const absHash = Math.abs(hash);
    const suffix = String(absHash % 90000000 + 10000000);
    return `10${suffix}`;
  }, [currentUser]);

  // حالة زيارة الأسئلة وتمييز السؤال للمراجعة في نظام نمر
  const [visitedIndices, setVisitedIndices] = useState<Record<number, boolean>>({ 0: true });
  const [markedForReview, setMarkedForReview] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setVisitedIndices((prev) => ({ ...prev, [currentIdx]: true }));
  }, [currentIdx]);

  // تاريخ اليوم المعروض في هيدر نظام نمر
  const currentDateStr = useMemo(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  const randomSessionDigits = useMemo(() => {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }, []);

  // Calculate timer in seconds
  const totalSeconds = (durationMinutes && durationMinutes > 0)
    ? durationMinutes * 60
    : Math.max(60, safeQuestions.length * 75);

  const [timeLeft, setTimeLeft] = useState(totalSeconds);

  // Sync folders & folder_questions from permanent local studentFoldersStore (zero Firestore reads!)
  useEffect(() => {
    if (!currentUser?.id) return;

    const applyStoreSnapshot = () => {
      const snap = getStudentFoldersSnapshot(currentUser.id);
      const list: FolderItem[] = [];
      snap.folders.forEach((orig) => {
        if (!orig) return;
        const item = { ...orig };
        const matchesCourse = item.courseId
          ? item.courseId === currentCourseId
          : currentCourseId === 'course_default_1';
        if (!matchesCourse) return;
        if (isDefaultMistakesFolderItem(item)) {
          item.isDefaultMistakesFolder = true;
        }
        list.push(item);
      });

      list.sort((a, b) => {
        if (a.isDefaultMistakesFolder) return -1;
        if (b.isDefaultMistakesFolder) return 1;
        const bMs = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
        const aMs = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
        return bMs - aMs;
      });

      const records: FolderQuestionDoc[] = snap.folderQuestions.map((fq) => ({
        id: fq.id,
        folderId: fq.folderId,
        originalQuestionId: fq.originalQuestionId,
        questionText: fq.questionText || '',
      }));

      setUserFolders(list);
      setUserFolderQuestions(records);
    };

    applyStoreSnapshot();
    const unsub = subscribeStudentFolders(currentUser.id, applyStoreSnapshot);
    ensureStudentFoldersLoaded(currentUser.id).catch(() => {});

    return () => unsub();
  }, [currentUser?.id, currentCourseId]);

  // Timer effect
  useEffect(() => {
    if (!isTimed || isFinished || safeQuestions.length === 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          finishTest();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isTimed, isFinished, safeQuestions.length]);

  // Option select handler: purely records the student's selected answer during test
  const handleSelectOption = (qIdx: number, optionIdx: number) => {
    if (isFinished) return;
    setSelectedAnswers((prev) => ({
      ...prev,
      [qIdx]: optionIdx,
    }));
  };

  // Student manually ADDS question to a specific folder (100% permanent local storage, 0 Firestore writes):
  // Shows checkmark and toast: "تم اضافة السؤال الى هذا المجلد"
  const handleAddQuestionToFolder = async (question: ExamQuestion, folder: FolderItem) => {
    if (!currentUser?.id || !folder?.id) return;
    setProcessingFolderIds((prev) => ({ ...prev, [folder.id]: true }));

    try {
      const localId = generateLocalFolderId('local_fq');
      const createdAt = new Date().toISOString();
      addLocalFolderQuestion(currentUser.id, {
        id: localId,
        folderId: folder.id,
        courseId: currentCourseId,
        userId: currentUser.id,
        originalQuestionId: question.id || '',
        questionText: typeof question.questionText === 'string' ? question.questionText : String(question.questionText ?? ''),
        imageUrl: extractQuestionImageUrl(question),
        options: Array.isArray(question.options) ? question.options.map((o) => String(o ?? '')) : [],
        correctOptionIndex: typeof question.correctOptionIndex === 'number' ? question.correctOptionIndex : 0,
        explanation: typeof question.explanation === 'string' ? question.explanation : '',
        sourceExamTitle: examTitle,
        createdAt,
      });

      setFolderActionToast({ message: 'تم اضافة السؤال الى هذا المجلد' });
      setTimeout(() => setFolderActionToast(null), 2500);
    } catch (err) {
      console.error('Error adding question to local folder:', err);
      setFolderActionToast({ message: 'حدث خطأ أثناء حفظ السؤال في المجلد', isError: true });
      setTimeout(() => setFolderActionToast(null), 3000);
    } finally {
      setProcessingFolderIds((prev) => ({ ...prev, [folder.id]: false }));
    }
  };

  // Student clicks again to DELETE / REMOVE question from a folder (100% permanent local storage, 0 Firestore deletes):
  // Hides checkmark, removes from permanent local store, and shows toast: "تم حذف السؤال من هذا المجلد"
  const handleDeleteQuestionFromFolder = async (folderQuestionDocId: string, _folderTitle: string, folderId: string) => {
    if (!folderId || !currentUser?.id) return;
    setProcessingFolderIds((prev) => ({ ...prev, [folderId]: true }));

    try {
      const deletedIds = new Set<string>();
      if (folderQuestionDocId) {
        deletedIds.add(folderQuestionDocId);
      }

      const targetText = (showFolderModalForQ?.questionText || '').trim();
      const targetOrigId = (showFolderModalForQ?.id || '').trim();
      getStudentFoldersSnapshot(currentUser.id).folderQuestions.forEach((fq) => {
        if (fq.folderId !== folderId) return;
        const fqText = (fq.questionText || '').trim();
        if (
          fq.id === folderQuestionDocId ||
          (targetText && fqText === targetText) ||
          (targetOrigId && fq.originalQuestionId === targetOrigId)
        ) {
          deletedIds.add(fq.id);
        }
      });

      const idList = Array.from(deletedIds);
      if (idList.length > 0) {
        removeLocalFolderQuestions(currentUser.id, idList);
      }

      if (showFolderModalForQ) {
        await markQuestionAsPermanentlyDeleted({
          userId: currentUser.id,
          courseId: currentCourseId,
          folderId,
          originalQuestionId: showFolderModalForQ.id,
          alternateOriginalQuestionId:
            folderQuestionDocId && folderQuestionDocId !== showFolderModalForQ.id
              ? folderQuestionDocId
              : undefined,
          questionText: showFolderModalForQ.questionText,
          imageUrl: showFolderModalForQ.imageUrl,
        });
      }

      setFolderActionToast({ message: 'تم حذف السؤال من هذا المجلد' });
      setTimeout(() => setFolderActionToast(null), 2500);
    } catch (err) {
      console.error('Error removing question from local folder:', err);
      setFolderActionToast({ message: 'حدث خطأ أثناء حذف السؤال من المجلد', isError: true });
      setTimeout(() => setFolderActionToast(null), 3000);
    } finally {
      setProcessingFolderIds((prev) => ({ ...prev, [folderId]: false }));
    }
  };

  // Create new folder directly from inside exam and save question into it (0 Firestore writes)
  const handleCreateNewFolderAndAdd = async (question: ExamQuestion) => {
    const trimmed = newFolderNameInput.trim();
    if (!trimmed || !currentUser?.id) return;
    setIsCreatingFolder(true);

    try {
      const newFolderItem = createLocalFolder(currentUser.id, {
        courseId: currentCourseId,
        title: trimmed,
        isDefaultMistakesFolder: false,
      });

      setNewFolderNameInput('');
      await handleAddQuestionToFolder(question, newFolderItem);
    } catch (err) {
      console.error('Error creating local folder in exam:', err);
      setFolderActionToast({ message: 'حدث خطأ أثناء إنشاء المجلد', isError: true });
      setTimeout(() => setFolderActionToast(null), 3000);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const calculateScore = () => {
    let correct = 0;
    safeQuestions.forEach((q, idx) => {
      if (selectedAnswers[idx] === q.correctOptionIndex) {
        correct++;
      }
    });
    return correct;
  };

  const finishTest = async () => {
    // Prevent double-submission from rapid clicks or timer/click overlap
    if (finishSubmittedRef.current) return;
    finishSubmittedRef.current = true;

    // 1. Compute score & display result 100% locally in the browser with ZERO Firestore reads
    const answersSnapshot = selectedAnswersRef.current;
    let score = 0;
    safeQuestions.forEach((q, idx) => {
      if (answersSnapshot[idx] === q.correctOptionIndex) {
        score++;
      }
    });
    const total = Math.max(1, safeQuestions.length);
    const percentage = Math.round((score / total) * 100);
    const elapsed = Math.max(1, Math.round((Date.now() - examStartTime) / 1000));

    setTimeSpentSeconds(elapsed);
    setShowQuestionsReview(true);
    setIsFinished(true);

    if (resultDisplayMode !== 'my_results' && percentage >= (targetPercentage || 80)) {
      confetti({
        particleCount: 120,
        spread: 90,
        origin: { y: 0.6 },
      });
    }

    if (!currentUser?.id) {
      onFinishExam({ percentage, examId, isFolderExam });
      return;
    }

    try {
      const attemptRef = doc(collection(db, 'exam_attempts'));
      const nowIso = new Date().toISOString();
      const attemptPayload = {
        userId: currentUser.id,
        studentName: currentUser.name || 'طالب',
        studentNationalId: nationalId,
        examId: examId,
        examTitle: examTitle,
        examSystem: systemMode,
        score,
        totalQuestions: total,
        percentage,
        isTimed,
        durationSeconds: elapsed,
        targetPercentage: targetPercentage || 90,
        createdAt: nowIso,
      };

      // Save immediately to local cache so StatsModal displays the attempt instantly without extra reads
      const cachedList = saveLocalExamAttempt(currentUser.id, {
        id: attemptRef.id,
        ...attemptPayload,
      });

      // Calculate updated user totals 100% locally (eliminates historical exam_attempts getDocs read)
      const prevCount = Math.max(0, Number(currentUser.totalExamsTaken) || 0);
      const prevAvg = Math.max(0, Number(currentUser.averageScore) || 0);
      let updatedCount: number;
      let updatedAvg: number;

      if (cachedList.length >= prevCount + 1) {
        updatedCount = cachedList.length;
        updatedAvg = Math.round(
          cachedList.reduce((sum, a) => sum + (a.percentage || 0), 0) / cachedList.length
        );
      } else {
        updatedCount = prevCount + 1;
        updatedAvg = Math.round(((prevAvg * prevCount) + percentage) / updatedCount);
      }

      // 2. Save cumulative mistakes 100% locally (0 Firestore reads/writes for folders/folder_questions)
      if (!isFolderExam) {
        const wrongItems: { question: ExamQuestion; studentAnswerIndex: number }[] = [];
        safeQuestions.forEach((q, idx) => {
          const studentAns = answersSnapshot[idx];
          if (studentAns === undefined || studentAns !== q.correctOptionIndex) {
            wrongItems.push({
              question: q,
              studentAnswerIndex: typeof studentAns === 'number' ? studentAns : -1,
            });
          }
        });

        if (wrongItems.length > 0) {
          const preparedMistakes = await prepareCumulativeMistakesWrite({
            userId: currentUser.id,
            courseId: currentCourseId,
            examTitle,
            items: wrongItems,
          });
          applyLocalCumulativeMistakes(currentUser.id, currentCourseId, preparedMistakes);
        }
      }

      // Save updated exam stats to session & persistent account backup immediately
      saveStudentSessionDurable({
        ...currentUser,
        totalExamsTaken: updatedCount,
        averageScore: updatedAvg,
      });

      // 3. Commit exam result + student stats in ONE Firestore batch; queue in local sync queue if offline or quota-limited
      const userUpdatePayload: Record<string, unknown> = {
        totalExamsTaken: updatedCount,
        averageScore: updatedAvg,
      };
      let batchSynced = false;

      if (!isQuotaExceededActive() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        const batch = writeBatch(db);
        batch.set(attemptRef, attemptPayload);
        if (!currentUser.id.startsWith('tg_')) {
          batch.set(doc(db, 'users', currentUser.id), userUpdatePayload, { merge: true });
        }
        const batchRes = await runResilientFirestoreWrite(
          () => batch.commit(),
          OperationType.WRITE,
          'exam_attempts',
          4000
        );
        batchSynced = batchRes.synced;
      }

      if (!batchSynced) {
        queuePendingExamAttempt(attemptRef.id, attemptPayload as unknown as Record<string, unknown>);
        queuePendingUserPatch({
          userId: currentUser.id,
          fields: userUpdatePayload,
        });
      }

      onFinishExam({ percentage, examId, isFolderExam });
    } catch (err) {
      if (isQuotaExceededError(err)) {
        reportFirestoreListenerError(err, OperationType.WRITE, 'exam_attempts');
      } else if (!isTransientFirestoreError(err)) {
        console.warn('Note saving exam attempt:', err);
      }
      onFinishExam({ percentage, examId, isFolderExam });
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const correctFolderQuestions = useMemo(() => {
    if (!isFolderExam) return [];
    return safeQuestions.filter((q, idx) => selectedAnswers[idx] === q.correctOptionIndex);
  }, [isFolderExam, safeQuestions, selectedAnswers]);

  const wrongOrUnansweredFolderQuestionIds = useMemo(() => {
    if (!isFolderExam) return [];
    return safeQuestions
      .filter((_q, idx) => selectedAnswers[idx] !== safeQuestions[idx].correctOptionIndex)
      .map((q) => q.id)
      .filter(Boolean);
  }, [isFolderExam, safeQuestions, selectedAnswers]);

  // Exit request handler: on finished folder exams with at least 1 correct answer,
  // ask the student whether to permanently delete correctly answered questions or keep them.
  const handleRequestExit = () => {
    if (isFolderExam && isFinished && correctFolderQuestions.length > 0) {
      setDeleteCorrectError(null);
      setShowDeleteCorrectPrompt(true);
      return;
    }
    onExit();
  };

  // Student chose "نعم" — permanently delete ONLY correctly answered questions so they never return
  const handleConfirmDeleteCorrectAndExit = async () => {
    if (isDeletingCorrectQuestions) return;
    if (!currentUser?.id || correctFolderQuestions.length === 0) {
      setShowDeleteCorrectPrompt(false);
      onExit();
      return;
    }

    setIsDeletingCorrectQuestions(true);
    setDeleteCorrectError(null);

    try {
      const effectiveFolderId =
        folderId ||
        userFolderQuestions.find((fq) => correctFolderQuestions.some((cq) => cq.id === fq.id))?.folderId ||
        '';

      const deletedIds = await deleteCorrectQuestionsFromFolderPermanently({
        userId: currentUser.id,
        courseId: currentCourseId,
        folderId: effectiveFolderId || undefined,
        questions: correctFolderQuestions,
        excludeIds: wrongOrUnansweredFolderQuestionIds,
      });

      const deletedIdSet = new Set(deletedIds);
      const excludedIdSet = new Set(wrongOrUnansweredFolderQuestionIds);

      // Remove strictly the deleted doc IDs from local state, never touching wrongly answered questions
      setUserFolderQuestions((prev) =>
        prev.filter((fq) => {
          if (excludedIdSet.has(fq.id)) return true;
          if (deletedIdSet.has(fq.id)) return false;
          return true;
        })
      );

      setShowDeleteCorrectPrompt(false);
      onExit();
    } catch (err) {
      console.error('Error permanently deleting correct folder questions:', err);
      setDeleteCorrectError('حدث خطأ أثناء حذف الأسئلة من المجلد. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsDeletingCorrectQuestions(false);
    }
  };

  // Student chose "لا" — keep all questions in the folder permanently until deleted manually
  const handleKeepQuestionsAndExit = () => {
    if (isDeletingCorrectQuestions) return;
    setShowDeleteCorrectPrompt(false);
    onExit();
  };

  // Helper to find existing record for a given question in a given folder
  const findFolderQuestionMatch = (question?: ExamQuestion | null, folderId?: string) => {
    if (!question || !folderId || !Array.isArray(userFolderQuestions)) return undefined;
    try {
      const qText = (question.questionText || '').trim();
      return userFolderQuestions.find((fq) => {
        if (!fq || fq.folderId !== folderId) return false;
        if (qText) return (fq.questionText || '').trim() === qText;
        return Boolean(question.id && fq.originalQuestionId === question.id);
      });
    } catch (e) {
      return undefined;
    }
  };

  // Pre-indexed folder lookup maps so checking custom folders per question is O(1)
  const customFoldersLookup = useMemo(() => {
    const byText = new Map<string, FolderItem[]>();
    const byId = new Map<string, FolderItem[]>();
    if (!Array.isArray(userFolders) || !Array.isArray(userFolderQuestions)) {
      return { byText, byId };
    }
    const mistakeFolder = userFolders.find(
      (f) => f && (f.isDefaultMistakesFolder || f.title === 'مجلد الاخطاء' || f.title === 'مجلد الأخطاء')
    );
    const folderMap = new Map<string, FolderItem>();
    for (const f of userFolders) {
      if (f && f.id !== mistakeFolder?.id) {
        folderMap.set(f.id, f);
      }
    }
    for (const fq of userFolderQuestions) {
      if (!fq) continue;
      const folder = folderMap.get(fq.folderId);
      if (!folder) continue;
      const qText = (fq.questionText || '').trim();
      if (qText) {
        const list = byText.get(qText) || [];
        if (!list.some((item) => item.id === folder.id)) {
          list.push(folder);
          byText.set(qText, list);
        }
      }
      if (fq.originalQuestionId) {
        const list = byId.get(fq.originalQuestionId) || [];
        if (!list.some((item) => item.id === folder.id)) {
          list.push(folder);
          byId.set(fq.originalQuestionId, list);
        }
      }
    }
    return { byText, byId };
  }, [userFolders, userFolderQuestions]);

  // Helper to get all non-mistakes folders that currently contain this question
  const getCustomFoldersForQuestion = useCallback(
    (question?: ExamQuestion | null): FolderItem[] => {
      if (!question) return [];
      const qText = (question.questionText || '').trim();
      if (qText) return customFoldersLookup.byText.get(qText) || [];
      if (question.id) return customFoldersLookup.byId.get(question.id) || [];
      return [];
    },
    [customFoldersLookup]
  );

  const handleOpenZoomedImage = useCallback((url: string) => {
    setZoomedImageUrl(url || null);
    setImageZoomScale(1);
  }, []);

  // If exam has no questions at all
  if (safeQuestions.length === 0) {
    return (
      <div className={`flex flex-col items-center justify-center min-h-[500px] p-8 text-center space-y-5 rounded-3xl border shadow-xl ${
        isDarkMode ? 'bg-slate-900/90 border-slate-800 text-white' : 'bg-white border-slate-200 text-black'
      }`}>
        <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/20 text-amber-500">
          <AlertCircle className="w-12 h-12" />
        </div>
        <div className="space-y-1">
          <h3 className={`text-xl font-black ${isDarkMode ? 'text-white' : 'text-black'}`}>لا توجد أسئلة مضافة لهذا الاختبار بعد</h3>
          <p className={`text-xs max-w-md ${isDarkMode ? 'text-slate-400' : 'text-slate-700'}`}>
            لم يقم المشرف بإضافة أسئلة إلى هذا الاختبار حتى الآن، أو جارٍ تحديث المحتوى.
          </p>
        </div>
        <button
          onClick={handleRequestExit}
          className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition shadow-lg shadow-blue-600/25"
        >
          العودة للرئيسية
        </button>
      </div>
    );
  }

  // ================= 4. RESULTS / FINISHED SCREEN =================
  if (isFinished) {
    const finalDuration =
      timeSpentSeconds > 0
        ? timeSpentSeconds
        : Math.max(1, Math.round((Date.now() - examStartTime) / 1000));
    const answeredTotalInRun = Object.keys(selectedAnswers).length;

    if (resultDisplayMode === 'my_results') {
      return (
        <div
          dir="rtl"
          data-exam-root="true"
          data-exam-dark={isDarkMode ? 'true' : 'false'}
          className={`min-h-screen flex items-center justify-center p-4 sm:p-8 ${
            isDarkMode ? 'bg-[#0b101b] text-white' : 'bg-[#f4f6fa] text-slate-900'
          }`}
        >
          <div
            className={`w-full max-w-xl rounded-[28px] overflow-hidden border shadow-2xl relative ${
              isDarkMode
                ? 'bg-[#111927] border-slate-800/90 shadow-black/60'
                : 'bg-white border-slate-200/90 shadow-slate-900/10'
            }`}
          >
            {/* Top ceremonial banner */}
            <div
              data-preserve-colors="true"
              className="relative px-6 pt-8 pb-7 text-center overflow-hidden"
              style={{
                backgroundImage: isDarkMode
                  ? 'linear-gradient(140deg, #042f2e 0%, #065f46 50%, #0d9488 100%)'
                  : 'linear-gradient(140deg, #047857 0%, #059669 52%, #0d9488 100%)',
              }}
            >
              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                  className="absolute top-4 left-4 z-20 w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition cursor-pointer"
                >
                  {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}

              <div className="relative z-10 flex flex-col items-center space-y-3.5">
                <div className="w-20 h-20 rounded-3xl bg-white/15 backdrop-blur-md border border-white/30 text-amber-300 flex items-center justify-center shadow-2xl">
                  <Trophy className="w-10 h-10" />
                </div>

                <span className="text-xs font-bold text-emerald-100 tracking-wide">
                  تم تسليم الاختبار واعتماده بنجاح
                </span>

                <h2 className="text-xl sm:text-2xl font-black text-white leading-snug">
                  تم حفظ نتيجتك في قسم «نتائجي»
                </h2>
              </div>
            </div>

            {/* Body details */}
            <div className="p-6 sm:p-8 space-y-6 text-center">
              <p
                className={`text-xs sm:text-sm leading-relaxed max-w-md mx-auto font-medium ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                بناءً على إعدادات الاختبار، تم إرسال درجتك وتفاصيل أدائك في{' '}
                <strong className={isDarkMode ? 'text-white' : 'text-slate-950'}>{examTitle}</strong>{' '}
                إلى قسم <strong>«نتائجي»</strong> داخل قائمة المميزات للاطلاع عليها في أي وقت.
              </p>

              <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
                <div
                  className={`p-4 rounded-2xl border ${
                    isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <span className={`block text-[11px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    الأسئلة المجابة
                  </span>
                  <span className={`block text-xl font-black tabular-nums mt-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                    {answeredTotalInRun} / {safeQuestions.length}
                  </span>
                </div>
                <div
                  className={`p-4 rounded-2xl border ${
                    isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <span className={`block text-[11px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    الوقت المستغرق
                  </span>
                  <span className={`block text-xl font-black font-mono tabular-nums mt-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`} dir="ltr">
                    {formatDigitalTime(finalDuration)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 max-w-md mx-auto gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    finishSubmittedRef.current = false;
                    setSelectedAnswers({});
                    setCurrentIdx(0);
                    setShowQuestionsReview(false);
                    setIsFinished(false);
                    setTimeLeft(totalSeconds);
                    setExamStartTime(Date.now());
                    setTimeSpentSeconds(0);
                  }}
                  className={`w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl font-black text-xs sm:text-sm transition border cursor-pointer ${
                    isDarkMode
                      ? 'bg-[#172032] hover:bg-[#1e2940] text-white border-slate-700'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إعادة الاختبار</span>
                </button>

                <button
                  type="button"
                  data-preserve-colors="true"
                  onClick={handleRequestExit}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs sm:text-sm transition shadow-lg shadow-indigo-600/25 cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  <span>العودة للمنصة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const score = calculateScore();
    const total = Math.max(1, safeQuestions.length);
    const percentage = Math.round((score / total) * 100);
    const unansweredCount = safeQuestions.reduce(
      (acc, _q, idx) => (selectedAnswers[idx] === undefined ? acc + 1 : acc),
      0
    );
    const wrongAnsweredCount = Math.max(0, safeQuestions.length - score - unansweredCount);
    const answeredCount = Math.max(0, safeQuestions.length - unansweredCount);
    const wrongCount = safeQuestions.length - score;
    const accuracyPercent = answeredCount > 0 ? Math.round((score / answeredCount) * 100) : 0;
    const avgSecondsPerQuestion = answeredCount > 0 ? Math.max(1, Math.round(finalDuration / answeredCount)) : 0;

    const resultTheme = getExamResultTheme(percentage, isDarkMode);
    const levelData = getStudentLevelData(percentage);

    // SVG multi-track radial progress gauge math
    const gaugeRadius = 64;
    const gaugeCircumference = 2 * Math.PI * gaugeRadius;
    const clampedPct = Math.max(0, Math.min(100, percentage));
    const gaugeDashOffset = gaugeCircumference - (clampedPct / 100) * gaugeCircumference;

    const correctSharePct = Math.round((score / total) * 100);
    const wrongSharePct = Math.round((wrongAnsweredCount / total) * 100);
    const unansweredSharePct = Math.max(0, 100 - correctSharePct - wrongSharePct);

    return (
      <div
        dir="rtl"
        data-exam-root="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`min-h-screen py-6 sm:py-10 px-3.5 sm:px-6 lg:px-8 ${
          isDarkMode ? 'bg-[#0b101b] text-slate-100' : 'bg-[#f4f6fa] text-slate-900'
        }`}
      >
        <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
          {/* Top Executive Utility Header */}
          <div className="flex items-center justify-between gap-3 flex-wrap px-1">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  تقرير نتيجة الاختبار
                </span>
                <span aria-hidden="true" className={isDarkMode ? 'text-slate-600' : 'text-slate-400'}>·</span>
                <span className={`text-xs font-bold tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {currentDateStr}
                </span>
              </div>
              <h1 className={`text-lg sm:text-2xl font-black truncate mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                {examTitle}
              </h1>
            </div>

            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                title={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                aria-label={isDarkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
                className={`h-10 px-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer shrink-0 ${
                  isDarkMode
                    ? 'bg-[#111927] border-slate-800 text-amber-300 hover:bg-[#172032]'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-sm'
                }`}
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}</span>
              </button>
            )}
          </div>

          {/* ================= MASTER LUXURY RESULT SHOWCASE CARD ================= */}
          <section
            className={`rounded-[28px] overflow-hidden border shadow-2xl grid grid-cols-1 lg:grid-cols-12 items-stretch ${
              isDarkMode
                ? 'bg-[#111927] border-slate-800/90 shadow-black/60'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.08]'
            }`}
          >
            {/* HERO SCORE PAVILION (Right in RTL) */}
            <div
              data-preserve-colors="true"
              className="lg:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-center text-center relative overflow-hidden"
              style={{ backgroundImage: resultTheme.rightGradient }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ backgroundImage: resultTheme.accentGlowBg }}
              />

              {/* Subtle architectural orbital ring accent */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full border border-white/10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 -left-24 w-64 h-64 rounded-full border border-white/10"
              />

              <div className="relative z-10 flex flex-col items-center w-full space-y-5">
                {/* Rank & 5-star tier */}
                <div className="flex flex-col items-center gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white/90">
                    <Award className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{levelData.statusTitle}</span>
                    <span aria-hidden="true" className="opacity-60">·</span>
                    <span className="text-amber-300 font-black">{resultTheme.levelLabel}</span>
                  </div>

                  <div className="flex items-center gap-1" aria-label={`التقييم ${levelData.stars} من 5 نجوم`}>
                    {Array.from({ length: 5 }).map((_, starIdx) => (
                      <Star
                        key={starIdx}
                        className={`w-3.5 h-3.5 ${
                          starIdx < levelData.stars
                            ? 'text-amber-300 fill-amber-300'
                            : 'text-white/25'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Precision Multi-Track SVG Dial */}
                <div className="relative flex items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="absolute -inset-3 rounded-full opacity-35 blur-xl"
                    style={{ backgroundColor: resultTheme.ringColor }}
                  />
                  <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-full bg-slate-950/35 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-2xl">
                    <svg
                      className="w-full h-full -rotate-90 p-2"
                      viewBox="0 0 160 160"
                      aria-label={`النتيجة ${percentage} بالمئة والدرجة ${score} من ${total}`}
                    >
                      <defs>
                        <linearGradient id="resultArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                          <stop offset="55%" stopColor={resultTheme.ringColor} />
                          <stop offset="100%" stopColor={resultTheme.ringColor} />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="80"
                        cy="80"
                        r={gaugeRadius - 10}
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="1.25"
                        strokeDasharray="3 5"
                      />
                      <circle
                        cx="80"
                        cy="80"
                        r={gaugeRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="10"
                      />
                      <circle
                        cx="80"
                        cy="80"
                        r={gaugeRadius}
                        fill="none"
                        stroke="url(#resultArcGrad)"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeDashOffset}
                        style={{ filter: `drop-shadow(0 0 10px ${resultTheme.ringGlow})` }}
                        className="transition-all duration-700"
                      />
                    </svg>

                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                      <div className="flex items-baseline justify-center gap-0.5 tabular-nums leading-none" dir="ltr">
                        <span className="text-4xl sm:text-5xl font-black text-white tracking-tight">
                          {percentage}
                        </span>
                        <span className="text-lg sm:text-xl font-black text-white/85">%</span>
                      </div>
                      <span className="mt-2 px-3 py-0.5 rounded-full bg-white/15 border border-white/20 text-xs font-black text-white tabular-nums">
                        {score} من {total}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Headline & Motivational Summary */}
                <div className="space-y-1.5 max-w-xs">
                  <h2 className="text-lg sm:text-xl font-black text-white leading-snug">
                    {resultTheme.headline}
                  </h2>
                  <p className="text-xs font-medium text-white/80 leading-relaxed">
                    {levelData.quote}
                  </p>
                </div>
              </div>
            </div>

            {/* EXECUTIVE TELEMETRY DECK (Left in RTL) */}
            <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between gap-6">
              {/* Section Title + Accuracy Summary */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                      isDarkMode
                        ? 'bg-indigo-500/12 border-indigo-500/30 text-indigo-300'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    }`}
                  >
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className={`text-sm sm:text-base font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      التحليل التفصيلي للأداء
                    </h3>
                    <p className={`text-[11px] font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      ملخص الإجابات وزمن الحل بدقة
                    </p>
                  </div>
                </div>

                <div
                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-black tabular-nums ${
                    isDarkMode
                      ? 'bg-[#172032] border-slate-800 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  دقة الإجابات: {accuracyPercent}%
                </div>
              </div>

              {/* 3 Tailored Metric Cards */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                {/* صحيحة */}
                <div
                  className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col justify-between transition ${
                    isDarkMode
                      ? 'bg-emerald-500/[0.08] border-emerald-500/30'
                      : 'bg-emerald-50/70 border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[11px] sm:text-xs font-bold ${isDarkMode ? 'text-emerald-300' : 'text-emerald-800'}`}>
                      صحيحة
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between gap-1">
                    <span className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {score}
                    </span>
                    <span className="badge-colored text-[11px] font-black text-emerald-500 tabular-nums" dir="ltr">
                      {correctSharePct}%
                    </span>
                  </div>
                </div>

                {/* خاطئة */}
                <div
                  className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col justify-between transition ${
                    isDarkMode
                      ? 'bg-rose-500/[0.08] border-rose-500/30'
                      : 'bg-rose-50/70 border-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[11px] sm:text-xs font-bold ${isDarkMode ? 'text-rose-300' : 'text-rose-800'}`}>
                      خاطئة
                    </span>
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between gap-1">
                    <span className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {wrongAnsweredCount}
                    </span>
                    <span className="badge-colored text-[11px] font-black text-rose-500 tabular-nums" dir="ltr">
                      {wrongSharePct}%
                    </span>
                  </div>
                </div>

                {/* غير مجابة */}
                <div
                  className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col justify-between transition ${
                    isDarkMode
                      ? 'bg-amber-500/[0.08] border-amber-500/30'
                      : 'bg-amber-50/70 border-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[11px] sm:text-xs font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                      متروكة
                    </span>
                    <HelpCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between gap-1">
                    <span className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      {unansweredCount}
                    </span>
                    <span className="badge-colored text-[11px] font-black text-amber-500 tabular-nums" dir="ltr">
                      {unansweredSharePct}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Segmented Proportion Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className={isDarkMode ? 'text-slate-300' : 'text-slate-700'}>
                    توزيع الأسئلة ({total} سؤال)
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="badge-colored text-emerald-500 font-bold">● صحيحة</span>
                    <span className="badge-colored text-rose-500 font-bold">● خاطئة</span>
                    <span className="badge-colored text-amber-500 font-bold">● متروكة</span>
                  </div>
                </div>
                <div
                  className={`h-2.5 w-full rounded-full overflow-hidden flex gap-0.5 ${
                    isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
                  }`}
                >
                  {correctSharePct > 0 && (
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-700"
                      style={{ width: `${correctSharePct}%` }}
                    />
                  )}
                  {wrongSharePct > 0 && (
                    <div
                      className="h-full bg-rose-500 rounded-full transition-all duration-700"
                      style={{ width: `${wrongSharePct}%` }}
                    />
                  )}
                  {unansweredSharePct > 0 && (
                    <div
                      className="h-full bg-amber-500 rounded-full transition-all duration-700"
                      style={{ width: `${unansweredSharePct}%` }}
                    />
                  )}
                </div>
              </div>

              {/* Bottom Timing & Pace Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        isDarkMode ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-100 text-sky-700'
                      }`}
                    >
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <div className={`text-[11px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        الزمن المستغرق
                      </div>
                      <div className={`text-xs font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        {formatArabicTime(finalDuration)}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-base sm:text-lg font-black font-mono tabular-nums ${
                      isDarkMode ? 'text-white' : 'text-slate-950'
                    }`}
                    dir="ltr"
                  >
                    {formatDigitalTime(finalDuration)}
                  </span>
                </div>

                <div
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    isDarkMode ? 'bg-[#172032] border-slate-800' : 'bg-slate-50 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        isDarkMode ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      <ListChecks className="w-4 h-4" />
                    </div>
                    <div>
                      <div className={`text-[11px] font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                        معدل الإنجاز
                      </div>
                      <div className={`text-xs font-semibold tabular-nums ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                        {answeredCount} من {total} سؤال
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-sm sm:text-base font-black tabular-nums ${
                      isDarkMode ? 'text-white' : 'text-slate-950'
                    }`}
                  >
                    {avgSecondsPerQuestion > 0 ? `${avgSecondsPerQuestion} ث/س` : '—'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* ================= MISTAKES SYNC BANNER & ACTION DOCK ================= */}
          <section
            className={`rounded-[24px] border p-4 sm:p-6 shadow-lg space-y-4 ${
              isDarkMode
                ? 'bg-[#111927] border-slate-800/90'
                : 'bg-white border-slate-200/90 shadow-slate-900/[0.04]'
            }`}
          >
            {wrongCount > 0 ? (
              <div
                className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  isDarkMode
                    ? 'bg-indigo-500/[0.09] border-indigo-500/30'
                    : 'bg-indigo-50/80 border-indigo-200'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    isDarkMode
                      ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                      : 'bg-indigo-100 border-indigo-200 text-indigo-700'
                  }`}
                >
                  <BookmarkPlus className="w-5 h-5" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className={`text-sm font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                      تم حفظ الأسئلة غير الصحيحة في «مجلد الأخطاء»
                    </h4>
                    <span
                      className={`badge-colored text-[11px] font-black tabular-nums ${
                        isDarkMode ? 'text-indigo-300' : 'text-indigo-700'
                      }`}
                    >
                      · {wrongCount} سؤال
                    </span>
                  </div>
                  <p className={`text-xs leading-relaxed font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    يمكنك مراجعتها وإعادة التدرب عليها في أي وقت من مجلد الأخطاء للوصول إلى الدرجة الكاملة.
                  </p>
                </div>
              </div>
            ) : (
              <div
                className={`p-4 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-black ${
                  isDarkMode
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                <span>أداء مثالي! أجبت على جميع الأسئلة بشكل صحيح 100%</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                data-preserve-colors={showQuestionsReview ? undefined : 'true'}
                onClick={() => setShowQuestionsReview((prev) => !prev)}
                className={`w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl font-black text-xs sm:text-sm transition cursor-pointer ${
                  showQuestionsReview
                    ? isDarkMode
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/45'
                      : 'bg-amber-100 hover:bg-amber-200 text-slate-950 border border-amber-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20'
                }`}
              >
                {showQuestionsReview ? (
                  <>
                    <EyeOff className="w-4 h-4" />
                    <span>إخفاء مراجعة الأسئلة</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>مراجعة الأسئلة والحلول</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  finishSubmittedRef.current = false;
                  setSelectedAnswers({});
                  setCurrentIdx(0);
                  setShowQuestionsReview(false);
                  setIsFinished(false);
                  setTimeLeft(totalSeconds);
                  setExamStartTime(Date.now());
                  setTimeSpentSeconds(0);
                }}
                className={`w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl font-black text-xs sm:text-sm transition border cursor-pointer ${
                  isDarkMode
                    ? 'bg-[#172032] hover:bg-[#1e2940] text-white border-slate-700'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200'
                }`}
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة الاختبار</span>
              </button>

              <button
                type="button"
                data-preserve-colors="true"
                onClick={handleRequestExit}
                className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs sm:text-sm transition shadow-md shadow-indigo-600/20 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>العودة للمنصة</span>
              </button>
            </div>
          </section>

          {/* Detailed Question Review List (Collapsible) */}
          {showQuestionsReview && (
            <section
              className={`border rounded-[26px] p-4 sm:p-6 md:p-8 shadow-xl space-y-5 animate-in fade-in duration-200 ${
                isDarkMode ? 'bg-[#111927] border-slate-800/90' : 'bg-white border-slate-200/90'
              }`}
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${
                  isDarkMode ? 'border-[#1E3A5F]' : 'border-slate-200'
                }`}
              >
                <div>
                  <h3 className={`text-base sm:text-lg font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                    مراجعة تفصيلية لجميع الأسئلة
                  </h3>
                  <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
                    يعرض كل سؤال مع إجابتك والإجابة الصحيحة وشرح رعد AI المحفوظ محلياً
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {wrongCount > 0 && (
                    <button
                      type="button"
                      disabled={isBulkExplainingWrong || aiCooldownSeconds > 0}
                      onClick={() => void handleExplainWrongQuestions()}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed tabular-nums ${
                        isDarkMode
                          ? 'bg-[#1D4ED8] hover:bg-[#2563EB] text-white border-transparent'
                          : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-transparent'
                      }`}
                    >
                      {isBulkExplainingWrong ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>جاري شرح الأخطاء...</span>
                        </>
                      ) : aiCooldownSeconds > 0 ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>انتظر {aiCooldownSeconds} ث</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>شرح الأسئلة الخاطئة ({wrongCount})</span>
                        </>
                      )}
                    </button>
                  )}

                  <span
                    className={`text-xs font-black px-3 py-2 rounded-xl border shrink-0 tabular-nums ${
                      isDarkMode ? 'bg-[#172032] text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-900 border-slate-200'
                    }`}
                  >
                    إجمالي {safeQuestions.length} سؤال
                  </span>
                </div>
              </div>

              <div className="space-y-4">
                {safeQuestions.map((q, idx) => (
                  <MemoReviewQuestionCard
                    key={q.id || idx}
                    q={q}
                    idx={idx}
                    userAns={selectedAnswers[idx]}
                    customFolders={getCustomFoldersForQuestion(q)}
                    isDarkMode={isDarkMode}
                    aiExplanation={aiExplanations[idx]}
                    aiLoading={Boolean(aiLoadingByIdx[idx])}
                    aiError={aiErrorByIdx[idx]}
                    aiCooldownSeconds={aiCooldownSeconds}
                    aiExpanded={Boolean(aiExpandedByIdx[idx])}
                    onToggleAiExplain={handleToggleAiExplain}
                    onRetryAiExplain={handleRetryAiExplain}
                    onZoomImage={handleOpenZoomedImage}
                    onOpenFolderModal={setShowFolderModalForQ}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Folder Picker Modal (in review screen) */}
        {renderFolderModal()}

        {/* Delete Correct Questions Prompt Modal (in review screen) */}
        {renderDeleteCorrectPromptModal()}

        {/* Zoomed Question Image Lightbox (in review screen) */}
        {renderZoomedImageModal()}
      </div>
    );
  }

  // Safe active question
  const currentQ: ExamQuestion = safeQuestions[currentIdx] || safeQuestions[0] || {
    id: 'q_default',
    questionText: 'سؤال الاختبار',
    imageUrl: '',
    options: ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'],
    correctOptionIndex: 0,
    explanation: '',
  };
  const safeOptions: string[] = (Array.isArray(currentQ?.options) && currentQ.options.length > 0)
    ? currentQ.options.map((opt) => (typeof opt === 'string' ? opt : String(opt ?? '')))
    : ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'];
  const answeredCount = Object.keys(selectedAnswers).length;
  const currentQCustomFolders = getCustomFoldersForQuestion(currentQ);

  // ================= Folder Selector, Add & Delete Modal =================
  function renderFolderModal() {
    if (!showFolderModalForQ) return null;

    return (
      <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4 animate-in fade-in">
        <div className={`border rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl relative ${
          isDarkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-black'
        }`}>
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className={`text-base font-black ${isDarkMode ? 'text-white' : 'text-black'}`}>إدارة مجلدات السؤال</h3>
                  {courseTitle && (
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                      {courseTitle}
                    </span>
                  )}
                </div>
                <span className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-800 font-medium'}`}>
                  اضغط على أي مجلد للإضافة وتظهر علامة صح ✓ أو اضغط ثانية للحذف
                </span>
              </div>
            </div>
            <button
              onClick={() => setShowFolderModalForQ(null)}
              className={`p-1.5 rounded-lg transition ${
                isDarkMode ? 'bg-slate-800 text-slate-400 hover:text-white' : 'bg-slate-100 text-slate-600 hover:text-black'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Question preview snippet */}
          <div className={`p-3 rounded-xl border text-xs font-bold line-clamp-2 ${
            isDarkMode ? 'bg-slate-800/60 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-black'
          }`}>
            "{showFolderModalForQ.questionText}"
          </div>

          {/* Action toast feedback */}
          {folderActionToast && (
            <div className={`p-3 rounded-xl border text-xs font-black flex items-center gap-2 ${
              folderActionToast.isError
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-600'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
            }`}>
              {folderActionToast.isError ? (
                <AlertCircle className="w-4 h-4 text-rose-500" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              )}
              <span>{folderActionToast.message}</span>
            </div>
          )}

          {/* Existing folders list with 1-click ADD and DELETE toggle */}
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            <span className={`text-xs font-black block mb-1 ${isDarkMode ? 'text-slate-400' : 'text-black'}`}>
              المجلدات المتاحة (اضغط على المجلد للتبديل):
            </span>
            {userFolders.length === 0 ? (
              <div className={`p-4 rounded-xl text-center text-xs ${
                isDarkMode ? 'bg-slate-800/40 text-slate-400' : 'bg-slate-100 text-black'
              }`}>
                لا توجد مجلدات بعد. اكتب اسم مجلد بالأسفل لإنشائه فوراً!
              </div>
            ) : (
              userFolders.map((folder) => {
                const isMistakes = folder.isDefaultMistakesFolder || folder.title === 'مجلد الاخطاء';
                const match = findFolderQuestionMatch(showFolderModalForQ, folder.id);
                const isInFolder = !!match;
                const isProcessing = processingFolderIds[folder.id];

                return (
                  <div
                    key={folder.id}
                    onClick={async () => {
                      if (isProcessing) return;
                      if (isInFolder) {
                        const targetId = match ? match.id : '';
                        await handleDeleteQuestionFromFolder(targetId, folder.title, folder.id);
                      } else {
                        await handleAddQuestionToFolder(showFolderModalForQ, folder);
                      }
                    }}
                    className={`cursor-pointer flex items-center justify-between p-3.5 rounded-2xl border transition-all duration-150 select-none ${
                      isInFolder
                        ? isDarkMode
                          ? 'bg-emerald-950/40 border-emerald-500/60 shadow-md ring-1 ring-emerald-500/40'
                          : 'bg-emerald-50 border-emerald-500 shadow-sm ring-1 ring-emerald-400'
                        : isDarkMode
                        ? 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800 hover:border-slate-600'
                        : 'bg-white border-slate-300 hover:bg-slate-50 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Folder className={`w-5 h-5 shrink-0 ${
                        isInFolder ? 'text-emerald-500' : isMistakes ? 'text-rose-500' : 'text-blue-500'
                      }`} />
                      <div className="flex flex-col min-w-0">
                        <span className={`text-sm font-black truncate ${
                          isInFolder
                            ? isDarkMode ? 'text-emerald-300' : 'text-emerald-900'
                            : isDarkMode ? 'text-white' : 'text-black'
                        }`}>
                          {folder.title}
                        </span>
                        {isMistakes && (
                          <span className="text-[10px] text-rose-500 font-bold">مجلد الأخطاء الدائم</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isInFolder ? (
                        <div className="flex items-center gap-1.5">
                          <span className={`text-xs font-black ${
                            isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                          }`}>
                            مضاف ✓
                          </span>
                          <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-md animate-in zoom-in-75">
                            <Check className="w-5 h-5 stroke-[3]" />
                          </div>
                        </div>
                      ) : (
                        <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition ${
                          isDarkMode
                            ? 'border-slate-600 text-slate-500 hover:border-blue-400 hover:text-blue-400'
                            : 'border-slate-300 text-slate-400 hover:border-blue-500 hover:text-blue-600'
                        }`}>
                          <Plus className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Create new folder inline */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <span className={`text-xs font-black block ${isDarkMode ? 'text-slate-400' : 'text-black'}`}>
              إنشاء مجلد جديد وإضافة السؤال إليه:
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="اسم المجلد الجديد (مثال: مسائل هندسية)..."
                value={newFolderNameInput}
                onChange={(e) => setNewFolderNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreateNewFolderAndAdd(showFolderModalForQ);
                  }
                }}
                className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none focus:border-amber-400 ${
                  isDarkMode
                    ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                    : 'bg-white border-slate-300 text-black placeholder:text-slate-500 font-bold'
                }`}
              />
              <button
                type="button"
                onClick={() => handleCreateNewFolderAndAdd(showFolderModalForQ)}
                disabled={!newFolderNameInput.trim() || isCreatingFolder}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs transition flex items-center gap-1 shrink-0 shadow-md"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء وإضافة</span>
              </button>
            </div>
          </div>

          {/* Close button at bottom */}
          <div className="pt-2 flex justify-end">
            <button
              onClick={() => setShowFolderModalForQ(null)}
              className={`px-5 py-2 rounded-xl font-bold text-xs transition ${
                isDarkMode ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-black'
              }`}
            >
              تم وإغلاق
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================= Modal: هل تود حذف الأسئلة الصحيحة نهائياً أم لا؟ =================
  function renderDeleteCorrectPromptModal() {
    if (!showDeleteCorrectPrompt) return null;

    const targetFolderLabel = folderTitle || examTitle.replace(/^اختبار\s+/, '') || 'المجلد';
    const correctCount = correctFolderQuestions.length;

    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-[99999] bg-slate-950/90 flex items-center justify-center p-4 animate-in fade-in duration-200"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-md rounded-3xl border-2 p-6 sm:p-7 space-y-5 shadow-2xl relative text-right ${
            isDarkMode
              ? 'bg-slate-900 border-amber-500/40 text-white'
              : 'bg-white border-slate-300 text-slate-900'
          }`}
        >
          {/* Dismiss button to stay on score screen */}
          <button
            type="button"
            disabled={isDeletingCorrectQuestions}
            onClick={() => setShowDeleteCorrectPrompt(false)}
            className={`absolute top-4 left-4 p-1.5 rounded-xl transition cursor-pointer disabled:opacity-40 ${
              isDarkMode
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-black'
            }`}
            title="إغلاق والبقاء في صفحة النتيجة"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Icon + Title */}
          <div className="flex flex-col items-center text-center space-y-3 pt-1">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-500 flex items-center justify-center shadow-lg">
              <Trash2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className={`text-lg sm:text-xl font-black ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                هل تود حذف الأسئلة الصحيحة نهائياً؟
              </h3>
              <p className={`text-xs sm:text-sm font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                أجبت بشكل صحيح على {correctCount} {correctCount === 1 ? 'سؤال' : correctCount === 2 ? 'سؤالين' : correctCount <= 10 ? 'أسئلة' : 'سؤالاً'} في مجلد &quot;{targetFolderLabel}&quot;
              </p>
            </div>
          </div>

          {/* Explanation box */}
          <div
            className={`p-4 rounded-2xl border text-xs leading-relaxed space-y-2 ${
              isDarkMode
                ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-700 font-medium'
            }`}
          >
            <div className="flex items-start gap-2">
              <Trash2 className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>
                <strong className={isDarkMode ? 'text-rose-400' : 'text-rose-700'}>نعم:</strong>{' '}
                تُحذف الأسئلة التي أجبتها بشكل صحيح من هذا المجلد، ولن تعود مرة أخرى طالما لم تخطئ فيها مجدداً.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                <strong className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>لا:</strong>{' '}
                تبقى جميع الأسئلة محفوظة في المجلد ولن تُحذف أبداً إلا إذا قمت بحذفها يدوياً بنفسك.
              </span>
            </div>
          </div>

          {/* Error message if deletion fails */}
          {deleteCorrectError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{deleteCorrectError}</span>
            </div>
          )}

          {/* Action Buttons: نعم / لا */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={isDeletingCorrectQuestions}
              onClick={handleConfirmDeleteCorrectAndExit}
              className="w-full py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs sm:text-sm transition shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isDeletingCorrectQuestions ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>جارٍ الحذف النهائي...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>نعم، احذفها نهائياً</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isDeletingCorrectQuestions}
              onClick={handleKeepQuestionsAndExit}
              className={`w-full py-3 px-4 rounded-2xl font-black text-xs sm:text-sm transition border flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                isDarkMode
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500/50 shadow-lg shadow-emerald-600/25'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-md'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>لا، احتفظ بها في المجلد</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderZoomedImageModal() {
    if (!zoomedImageUrl) return null;
    return (
      <div
        onClick={() => setZoomedImageUrl(null)}
        className="fixed inset-0 z-[99999] flex flex-col items-center justify-center p-3 sm:p-6 bg-black/95 animate-in fade-in duration-200"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex items-center justify-between gap-3 w-full max-w-3xl mb-3 px-4 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 text-white shadow-xl"
        >
          <div className="flex items-center gap-2">
            <ZoomIn className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-black">معاينة صورة السؤال المكبرة</span>
            <span className="text-[10px] text-slate-400 font-mono">({Math.round(imageZoomScale * 100)}%)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setImageZoomScale((s) => Math.min(s + 0.25, 3))}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white transition cursor-pointer"
              title="تكبير أكثر (+)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setImageZoomScale((s) => Math.max(s - 0.25, 0.75))}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white transition cursor-pointer"
              title="تصغير (-)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setImageZoomScale(1)}
              className="px-2.5 py-1 text-[11px] rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold transition cursor-pointer"
              title="الحجم الأصلي (100%)"
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              className="p-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer mr-2"
              title="إغلاق (X)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl max-h-[80vh] overflow-auto rounded-3xl border border-slate-800 bg-slate-950/80 p-2 sm:p-4 flex items-center justify-center shadow-2xl"
        >
          <ExamQuestionImage
            key={`zoom::${zoomedImageUrl}`}
            src={zoomedImageUrl}
            alt="صورة مكبرة"
            style={{ transform: `scale(${imageZoomScale})`, transformOrigin: 'center' }}
            className="max-w-full max-h-[75vh] object-contain transition-transform duration-150 rounded-2xl select-none"
          />
        </div>

        <span className="text-[11px] text-slate-400 mt-2">
          انقر في أي مكان خارج الصورة أو اضغط على زر الإغلاق للعودة للسؤال
        </span>
      </div>
    );
  }

  // Calculate progress percent
  const progressPercent = Math.round(((currentIdx + 1) / safeQuestions.length) * 100);

  return (
    <div
      className="min-h-screen w-full flex flex-col"
      dir="rtl"
      data-exam-root="true"
      data-exam-dark={isDarkMode ? 'true' : 'false'}
    >
      {systemMode === 'nimr' && (
        <NimrExamSystem
          safeQuestions={safeQuestions}
          currentIdx={currentIdx}
          setCurrentIdx={setCurrentIdx}
          selectedAnswers={selectedAnswers}
          handleSelectOption={handleSelectOption}
          visitedIndices={visitedIndices}
          markedForReview={markedForReview}
          setMarkedForReview={setMarkedForReview}
          isTimed={isTimed}
          timeLeft={timeLeft}
          formatTime={formatTime}
          currentUser={currentUser}
          nationalId={nationalId}
          examTitle={examTitle}
          currentDateStr={currentDateStr}
          handleRequestExit={handleRequestExit}
          finishTest={finishTest}
          setShowFolderModalForQ={setShowFolderModalForQ}
          currentQCustomFolders={currentQCustomFolders}
          setZoomedImageUrl={setZoomedImageUrl}
          setImageZoomScale={setImageZoomScale}
          setShowExamInstructionsModal={setShowExamInstructionsModal}
          setShowSectionModal={setShowSectionModal}
          setShowEquationsModal={setShowEquationsModal}
          isDarkMode={isDarkMode}
          onToggleDarkMode={onToggleDarkMode}
          systemMode={systemMode}
          onCycleExamSystem={handleCycleExamSystem}
        />
      )}

      {systemMode === 'standard' && (
        <DefaultExamSystem
          safeQuestions={safeQuestions}
          currentIdx={currentIdx}
          setCurrentIdx={setCurrentIdx}
          selectedAnswers={selectedAnswers}
          handleSelectOption={handleSelectOption}
          visitedIndices={visitedIndices}
          markedForReview={markedForReview}
          setMarkedForReview={setMarkedForReview}
          isTimed={isTimed}
          timeLeft={timeLeft}
          formatTime={formatTime}
          currentUser={currentUser}
          nationalId={nationalId}
          examTitle={examTitle}
          currentDateStr={currentDateStr}
          handleRequestExit={handleRequestExit}
          finishTest={finishTest}
          setShowFolderModalForQ={setShowFolderModalForQ}
          currentQCustomFolders={currentQCustomFolders}
          setZoomedImageUrl={setZoomedImageUrl}
          setImageZoomScale={setImageZoomScale}
          setShowExamInstructionsModal={setShowExamInstructionsModal}
          setShowSectionModal={setShowSectionModal}
          setShowEquationsModal={setShowEquationsModal}
          isDarkMode={isDarkMode}
          onToggleDarkMode={onToggleDarkMode}
          systemMode={systemMode}
          onCycleExamSystem={handleCycleExamSystem}
          isWhiteboardOpen={isWhiteboardOpen}
          setIsWhiteboardOpen={setIsWhiteboardOpen}
          mobileViewMode={mobileViewMode}
          setMobileViewMode={setMobileViewMode}
          setShowMobileQuestionsList={setShowMobileQuestionsList}
          showMobileQuestionsList={showMobileQuestionsList}
          progressPercent={progressPercent}
          courseTitle={courseTitle}
          logoUrl={logoUrl}
        />
      )}

      {systemMode === 'blue' && (
        <BlueExamSystem
          safeQuestions={safeQuestions}
          currentIdx={currentIdx}
          setCurrentIdx={setCurrentIdx}
          selectedAnswers={selectedAnswers}
          handleSelectOption={handleSelectOption}
          visitedIndices={visitedIndices}
          markedForReview={markedForReview}
          setMarkedForReview={setMarkedForReview}
          isTimed={isTimed}
          timeLeft={timeLeft}
          formatTime={formatTime}
          currentUser={currentUser}
          nationalId={nationalId}
          examTitle={examTitle}
          currentDateStr={currentDateStr}
          handleRequestExit={handleRequestExit}
          finishTest={finishTest}
          setShowFolderModalForQ={setShowFolderModalForQ}
          currentQCustomFolders={currentQCustomFolders}
          setZoomedImageUrl={setZoomedImageUrl}
          setImageZoomScale={setImageZoomScale}
          setShowExamInstructionsModal={setShowExamInstructionsModal}
          setShowSectionModal={setShowSectionModal}
          setShowEquationsModal={setShowEquationsModal}
          isDarkMode={isDarkMode}
          onToggleDarkMode={onToggleDarkMode}
          systemMode={systemMode}
          onCycleExamSystem={handleCycleExamSystem}
        />
      )}
      {/* ================= MODAL: ZOOMED QUESTION IMAGE LIGHTBOX ("تكبير صورة السؤال") ================= */}
      {renderZoomedImageModal()}

      {/* ================= MODAL: هل تود حذف الأسئلة الصحيحة أم لا؟ ================= */}
      {renderDeleteCorrectPromptModal()}

      {/* ================= MODAL 1: تعليمات القسم ================= */}
      {showSectionModal && (
        <div
          onClick={() => setShowSectionModal(false)}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/90 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-3xl border-2 border-emerald-500/40 p-5 sm:p-6 shadow-2xl flex flex-col justify-between space-y-4 text-right ${
              isDarkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-400">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-emerald-400">
                    تعليمات القسم الحالي
                  </h3>
                  <span className="text-xs text-slate-400">
                    {examTitle}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSectionModal(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex items-center justify-between">
                <span className="font-bold text-emerald-200">عدد أسئلة هذا القسم:</span>
                <span className="font-black text-emerald-400 font-mono text-sm">{safeQuestions.length} سؤال</span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700 space-y-2">
                <h4 className="font-black text-emerald-300 flex items-center gap-1.5">
                  <span>📌</span>
                  <span>إرشادات الإجابة في القسم:</span>
                </h4>
                <ul className="list-disc list-inside space-y-1.5 text-slate-300 text-xs sm:text-sm">
                  <li>أجب عن جميع الأسئلة؛ لا يوجد خصم أو درجات سالبة للإجابات الخاطئة.</li>
                  <li>يمكنك التنقل بحرية بين جميع أسئلة القسم باستخدام شريط أرقام الأسئلة على اليسار.</li>
                  <li>السؤال الذي تم اختياره يظهر باللون الأخضر المميز مع تحديد خيارك فوراً.</li>
                  <li>يمكنك مراجعة وتعديل أي إجابة في أي وقت طالما لم يتم الضغط على "إنهاء الاختبار".</li>
                  <li>ينصح بتخصيص حوالي دقيقة واحدة لكل سؤال لضمان استغلال الوقت على أكمل وجه.</li>
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-emerald-500/20 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSectionModal(false)}
                className="px-6 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/30 transition cursor-pointer"
              >
                فهمت، متابعة الاختبار ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: تعليمات الاختبار ================= */}
      {showExamInstructionsModal && (
        <div
          onClick={() => setShowExamInstructionsModal(false)}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/90 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-3xl border-2 border-blue-500/40 p-5 sm:p-6 shadow-2xl flex flex-col justify-between space-y-4 text-right ${
              isDarkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-blue-500/20 text-blue-400">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-blue-400">
                    تعليمات وضوابط الاختبار المحوسب
                  </h3>
                  <span className="text-xs text-slate-400">
                    نظام نمر (منصة رعد للقدرات)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExamInstructionsModal(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-blue-950/40 border border-blue-500/30 space-y-2">
                <h4 className="font-black text-blue-300 flex items-center gap-1.5">
                  <span>🎯</span>
                  <span>الضوابط العامة للاختبار:</span>
                </h4>
                <ul className="list-disc list-inside space-y-1.5 text-slate-300 text-xs sm:text-sm">
                  <li>صمم هذا المحاكي لمحاكاة الاختبارات المحوسبة بدقة ووضوح تام.</li>
                  <li>تتضمن الشاشة صورة وبيانات الطالب ورقم الهوية والرقم المرجعي للجلسة.</li>
                  <li>الخيارات الأربعة (أ، ب، ج، د) تختار بنقرة واحدة وتُحفظ تلقائياً دون تأخير.</li>
                  <li>زر "تكبير الصورة 🔍" يتيح لك فحص الرسوم البيانية والأشكال الهندسية بوضوح كامل.</li>
                  <li>زر "المعادلات" يعرض لك القوانين الرياضية الشائعة للاستعانة بها أثناء الحل.</li>
                  <li>يمكنك إضافة السؤال للمجلدات وحفظه بالضغط على زر "إدارة مجلدات السؤال".</li>
                  <li>عند الضغط على "إنهاء الاختبار" يتم تسليم إجاباتك وعرض التقرير وتحليل المستوى.</li>
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-blue-500/20 flex justify-end">
              <button
                type="button"
                onClick={() => setShowExamInstructionsModal(false)}
                className="px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-blue-600/30 transition cursor-pointer"
              >
                إغلاق والعودة للحل ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: ورقة المعادلات والقوانين ================= */}
      {showEquationsModal && (
        <div
          onClick={() => setShowEquationsModal(false)}
          className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/90 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl border-2 border-amber-500/40 p-5 sm:p-7 shadow-2xl flex flex-col justify-between space-y-4 text-right ${
              isDarkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-amber-500/20">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-400">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-amber-400">
                    ورقة القوانين والمعادلات الرياضية
                  </h3>
                  <span className="text-xs text-slate-400">
                    القوانين المعتمدة للاختبارات الكمية للقدرات
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEquationsModal(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs sm:text-sm leading-relaxed overflow-y-auto max-h-[60vh] pr-1">
              {/* قسم 1: الهندسة والمساحات */}
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-emerald-500/30 space-y-2.5">
                <h4 className="font-black text-emerald-400 text-sm flex items-center gap-2">
                  <span>📐</span>
                  <span>الهندسة والمساحات والأشكال:</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-slate-200">
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">مساحة المثلث:</span> ½ × القاعدة × الارتفاع
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">مساحة المربع:</span> (الضلع)² = ½ × (القطر)²
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">مساحة المستطيل:</span> الطول × العرض
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">مساحة الدائرة:</span> ط × نق² | <span className="font-bold text-amber-300">محيطها:</span> 2 × ط × نق
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60 md:col-span-2">
                    <span className="font-bold text-emerald-300">نظرية فيثاغورس:</span> (الوتر)² = (الضلع الأول)² + (الضلع الثاني)²
                    <div className="text-[11px] text-slate-400 mt-1">مثلثات شهيرة: (3، 4، 5) ومضاعفاتها، (5، 12، 13)، (8، 15، 17)</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60 md:col-span-2">
                    <span className="font-bold text-amber-300">مجموع زوايا المثلث:</span> 180° | <span className="font-bold text-amber-300">الرباعي:</span> 360° | <span className="font-bold text-amber-300">المضلع:</span> (ن - 2) × 180°
                  </div>
                </div>
              </div>

              {/* قسم 2: السرعة والحركة */}
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-blue-500/30 space-y-2.5">
                <h4 className="font-black text-blue-400 text-sm flex items-center gap-2">
                  <span>⚡</span>
                  <span>السرعة والمسافة والزمن:</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-slate-200">
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-blue-300">قانون الحركة:</span> المسافة = السرعة × الزمن
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-blue-300">السرعة:</span> المسافة ÷ الزمن | <span className="font-bold text-blue-300">الزمن:</span> المسافة ÷ السرعة
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60 md:col-span-2">
                    <span className="font-bold text-blue-300">السرعة المتوسطة لذهاب وإياب بنفس المسافة:</span> (2 × ع1 × ع2) ÷ (ع1 + ع2)
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60 md:col-span-2">
                    <span className="font-bold text-blue-300">زمن اللحاق:</span> فارق المسافة بين الجسمين ÷ فارق السرعتين
                  </div>
                </div>
              </div>

              {/* قسم 3: النسب المئوية والإحصاء والجبر */}
              <div className="p-4 rounded-2xl bg-slate-800/70 border border-amber-500/30 space-y-2.5">
                <h4 className="font-black text-amber-400 text-sm flex items-center gap-2">
                  <span>📊</span>
                  <span>النسب المئوية والمتوسطات والجبر:</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-slate-200">
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">النسبة المئوية:</span> (الجزء ÷ الكل) × 100
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">المتوسط الحسابي:</span> مجموع القيم ÷ عددها
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">فرق بين مربعين:</span> س² - ص² = (س - ص)(س + ص)
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-700/60">
                    <span className="font-bold text-amber-300">المربع الكامل:</span> (س ± ص)² = س² ± 2س ص + ص²
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-amber-500/20 flex justify-end">
              <button
                type="button"
                onClick={() => setShowEquationsModal(false)}
                className="px-6 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/30 transition cursor-pointer"
              >
                إغلاق ومتابعة الاختبار ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Render Folder Picker Modal */}
      {renderFolderModal()}

    </div>
  );
};
