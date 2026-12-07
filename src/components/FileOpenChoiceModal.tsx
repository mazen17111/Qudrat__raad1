import React, { useEffect, useState } from 'react';
import { FileText, ExternalLink, PenTool, X, ChevronLeft } from 'lucide-react';
import { ContentItem } from '../types';

interface FileOpenChoiceModalProps {
  file: ContentItem | null;
  isDarkMode: boolean;
  onClose: () => void;
  onOpenInside: (file: ContentItem) => void;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const header = parts[0];
    const mimeMatch = header.match(/data:([^;]+);/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const binaryStr = atob(parts.slice(1).join(','));
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export const FileOpenChoiceModal: React.FC<FileOpenChoiceModalProps> = ({
  file,
  isDarkMode,
  onClose,
  onOpenInside,
}) => {
  const [externalBlobUrl, setExternalBlobUrl] = useState<string | null>(null);
  const rawLink = (file?.url || file?.fileData || '').trim();

  useEffect(() => {
    if (!file || !rawLink.startsWith('data:')) {
      setExternalBlobUrl(null);
      return;
    }
    const blob = dataUrlToBlob(rawLink);
    if (!blob) {
      setExternalBlobUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setExternalBlobUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, rawLink]);

  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, onClose]);

  if (!file) return null;

  const externalHref = externalBlobUrl || rawLink;
  const displayTitle = file.title || file.fileName || 'مستند ومذكرة تعليمية';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
      dir="rtl"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-open-choice-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-5 transition-colors ${
          isDarkMode
            ? 'bg-[#0f1623] border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isDarkMode
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="file-open-choice-title"
                className={`text-base sm:text-lg font-extrabold truncate ${
                  isDarkMode ? 'text-white' : 'text-slate-950'
                }`}
              >
                {displayTitle}
              </h3>
              <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                اختر طريقة فتح الملف المناسبة لك
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
              isDarkMode
                ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
            }`}
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenInside(file);
            }}
            data-preserve-colors="true"
            className="w-full p-4 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-right transition-all flex items-center justify-between gap-3 shadow-lg shadow-emerald-600/20 cursor-pointer group active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <PenTool className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-black">فتح داخل المنصة</div>
                <div className="text-xs text-emerald-100/90 mt-0.5">
                  تصفح تفاعلي مع قلم كتابة وتظليل وحفظ تلقائي لكتاباتك
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 shrink-0 transition-transform group-hover:-translate-x-1" />
          </button>

          {externalHref ? (
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className={`w-full p-4 rounded-2xl border text-right transition-all flex items-center justify-between gap-3 cursor-pointer group active:scale-[0.99] ${
                isDarkMode
                  ? 'bg-[#0b1120] hover:bg-slate-800/90 border-slate-700/90 hover:border-sky-500/60 text-white'
                  : 'bg-slate-50 hover:bg-sky-50/70 border-slate-200 hover:border-sky-400 text-slate-900'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isDarkMode
                      ? 'bg-sky-500/15 text-sky-400'
                      : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  <ExternalLink className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-black">فتح في صفحة خارجية</div>
                  <div className={`text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    عرض الملف في نافذة متصفح مستقلة
                  </div>
                </div>
              </div>
              <ChevronLeft className="w-5 h-5 shrink-0 opacity-70 transition-transform group-hover:-translate-x-1" />
            </a>
          ) : (
            <div
              className={`p-3.5 rounded-xl border text-xs font-bold text-center ${
                isDarkMode
                  ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              لا يتوفر رابط خارجي منفصل لهذا الملف حالياً
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
