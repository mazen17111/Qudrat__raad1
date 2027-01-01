import React, { useEffect, useState } from 'react';
import { Bot, Maximize2, Minimize2, X } from 'lucide-react';
import { ContentItem, ResourceItem, SectionItem, StudentUser } from '../types';
import { RaadAiView } from './RaadAiView';
import {
  OPEN_RAAD_AI_WIDGET_EVENT,
  OpenRaadAiWidgetDetail,
} from '../utils/raadAiStorage';

export interface RaadAiFloatingWidgetProps {
  isDarkMode: boolean;
  currentUser?: StudentUser | null;
  sections?: SectionItem[];
  resources?: ResourceItem[];
  contentItems?: ContentItem[];
  onSelectExam?: (exam: ContentItem) => void;
  hideTrigger?: boolean;
}

export const RaadAiFloatingWidget: React.FC<RaadAiFloatingWidgetProps> = ({
  isDarkMode,
  currentUser,
  sections,
  resources,
  contentItems,
  onSelectExam,
  hideTrigger = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [pendingImage, setPendingImage] = useState<OpenRaadAiWidgetDetail['initialImage']>(undefined);
  const [pendingPrompt, setPendingPrompt] = useState<string | undefined>(undefined);

  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      const custom = event as CustomEvent<OpenRaadAiWidgetDetail | undefined>;
      const detail = custom.detail;
      if (detail?.initialImage) {
        setPendingImage(detail.initialImage);
      }
      if (typeof detail?.initialPrompt === 'string') {
        setPendingPrompt(detail.initialPrompt);
      }
      if (typeof detail?.expanded === 'boolean') {
        setIsExpanded(detail.expanded);
      }
      setIsOpen(true);
    };

    window.addEventListener(OPEN_RAAD_AI_WIDGET_EVENT, onOpenEvent);
    return () => window.removeEventListener(OPEN_RAAD_AI_WIDGET_EVENT, onOpenEvent);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  return (
    <>
      {/* Floating Circular Robot Button — Bottom-Left */}
      {!hideTrigger && !isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="فتح مساعد رعد AI الذكي"
          title="رعد AI — المساعد الذكي"
          className={`ra3d-raad-ai-fab fixed bottom-4 left-4 sm:bottom-5 sm:left-5 z-[60] w-14 h-14 rounded-full border-2 shadow-xl flex items-center justify-center transition-colors cursor-pointer ${
            isDarkMode
              ? 'bg-[#0F1B33] border-[#38BDF8]/70 text-[#38BDF8] hover:bg-[#1D4ED8] hover:border-[#BAE6FD] hover:text-white'
              : 'bg-[#1D4ED8] border-[#38BDF8]/80 text-white hover:bg-[#1E40AF]'
          }`}
        >
          <Bot className="w-7 h-7" />
        </button>
      )}

      {/* Expandable Mini Panel (Left Side) — keeps current page open underneath */}
      {isOpen && (
        <>
          {isExpanded && (
            <div
              onClick={() => setIsExpanded(false)}
              className="fixed inset-0 z-[79] bg-black/55 backdrop-blur-[2px]"
              aria-hidden="true"
            />
          )}

          <div
            role="dialog"
            aria-label="رعد AI — المساعد الذكي"
            dir="rtl"
            className={`fixed z-[80] flex flex-col overflow-hidden border shadow-2xl transition-all duration-200 ${
              isExpanded
                ? 'inset-2 sm:inset-5 rounded-3xl'
                : 'bottom-4 left-4 sm:bottom-5 sm:left-5 w-[calc(100vw-2rem)] sm:w-[420px] h-[560px] max-h-[82vh] rounded-3xl'
            } ${
              isDarkMode
                ? 'bg-[#070B14] border-[#1E3A5F] text-[#F1F5F9]'
                : 'bg-[#F4F7FC] border-blue-200 text-slate-950'
            }`}
          >
            {/* Widget Top Bar with Expand/Maximize & Close */}
            <div
              className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${
                isDarkMode
                  ? 'bg-[#0F1B33] border-[#1E3A5F] text-[#F1F5F9]'
                  : 'bg-[#0F1B33] border-[#1D4ED8]/40 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#1D4ED8] border border-[#38BDF8]/60 text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black truncate text-white">
                    رعد AI
                  </div>
                  <div className="text-[10px] text-[#93C5FD] truncate">
                    {isExpanded ? 'وضع ملء الشاشة' : 'المساعد الذكي المصغّر'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsExpanded((v) => !v)}
                  aria-label={isExpanded ? 'تصغير النافذة' : 'تكبير النافذة لملء الشاشة'}
                  title={isExpanded ? 'تصغير النافذة' : 'تكبير النافذة'}
                  className="w-8 h-8 rounded-xl border border-[#38BDF8]/35 bg-[#0B1220]/70 hover:bg-[#1D4ED8] text-[#BAE6FD] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isExpanded ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="إغلاق رعد AI"
                  title="إغلاق"
                  className="w-8 h-8 rounded-xl border border-white/15 bg-[#0B1220]/70 hover:bg-rose-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Inner Workspace */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3">
              <RaadAiView
                isDarkMode={isDarkMode}
                currentUser={currentUser}
                sections={sections}
                resources={resources}
                contentItems={contentItems}
                onSelectExam={(exam) => {
                  setIsOpen(false);
                  onSelectExam?.(exam);
                }}
                compactMode={!isExpanded}
                initialImage={pendingImage}
                initialPrompt={pendingPrompt}
                onInitialPayloadConsumed={() => {
                  setPendingImage(undefined);
                  setPendingPrompt(undefined);
                }}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
};
