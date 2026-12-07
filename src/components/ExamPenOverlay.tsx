import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PenTool,
  Pen,
  Eraser,
  Undo2,
  Trash2,
  Eye,
  EyeOff,
  X,
  ChevronDown,
  MousePointerClick,
  Layers,
  SquarePen,
} from 'lucide-react';
import { useDialect } from '../utils/dialect';

export type ExamPenMode = 'overlay' | 'whiteboard' | null;

interface DrawPoint {
  x: number;
  y: number;
}

interface DrawStroke {
  points: DrawPoint[];
  color: string;
  width: number;
  isEraser: boolean;
}

interface ExamPenMenuButtonProps {
  activeMode: ExamPenMode;
  onSelectMode: (mode: ExamPenMode) => void;
  variant: 'nimr' | 'blue' | 'default';
  isDarkMode?: boolean;
  compact?: boolean;
}

/**
 * Sleek top-bar Pen button + non-clipped dropdown menu placed next to "إضافة السؤال لمجلد".
 * Uses fixed positioning computed from button bounds so overflow-x-auto containers never clip the menu.
 */
export const ExamPenMenuButton: React.FC<ExamPenMenuButtonProps> = ({
  activeMode,
  onSelectMode,
  variant,
  isDarkMode = false,
  compact = false,
}) => {
  const { t } = useDialect();
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const menuWidth = 256;
    const vw = window.innerWidth;
    // Align menu cleanly under the button while keeping inside viewport bounds
    let left = rect.left;
    if (left + menuWidth > vw - 12) {
      left = vw - menuWidth - 12;
    }
    if (left < 12) left = 12;
    setMenuPos({
      top: rect.bottom + 6,
      left,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        btnRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleReposition = () => updatePosition();
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updatePosition]);

  const handleToggleOpen = () => {
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
  };

  const buttonClassName = useMemo(() => {
    if (variant === 'blue') {
      return `h-full px-3.5 flex items-center gap-1.5 text-white text-xs sm:text-sm cursor-pointer border-l border-white/30 transition whitespace-nowrap shrink-0 ${
        activeMode
          ? 'bg-amber-400/25 text-[#ffeb3b] font-bold'
          : 'hover:bg-white/10'
      }`;
    }
    if (variant === 'nimr') {
      if (compact) {
        return `h-7 px-2 rounded text-white text-xs font-bold flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${
          activeMode
            ? 'bg-[#005B4F] ring-2 ring-amber-300/80'
            : 'bg-[#2A8C82] hover:bg-[#217068]'
        }`;
      }
      return `flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
        activeMode
          ? isDarkMode
            ? 'bg-teal-500/25 border-teal-400 text-teal-200'
            : 'bg-[#00a59a] border-[#008f85] text-white'
          : isDarkMode
          ? 'bg-slate-800 border-slate-600 text-teal-300 hover:bg-slate-700'
          : 'border-teal-300 bg-teal-50 hover:bg-teal-100 text-[#00796b]'
      }`;
    }
    return `flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
      activeMode
        ? 'bg-indigo-600 text-white border-indigo-400'
        : isDarkMode
        ? 'border-indigo-500/30 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300'
        : 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800'
    }`;
  }, [variant, activeMode, isDarkMode, compact]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggleOpen}
        data-preserve-colors={variant === 'blue' || variant === 'nimr' ? 'true' : undefined}
        className={buttonClassName}
        title={t.penToolBtn}
        aria-label={t.penToolBtn}
      >
        <PenTool className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>{t.penToolBtn}</span>}
        {!compact && (
          <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        )}
      </button>

      {isOpen && menuPos && (
        <div
          ref={menuRef}
          dir="rtl"
          data-no-hover-scale="true"
          data-exam-dark={isDarkMode ? 'true' : 'false'}
          style={{ top: menuPos.top, left: menuPos.left }}
          className={`fixed z-[99990] w-64 rounded-2xl border shadow-2xl p-1.5 space-y-1 animate-in fade-in duration-150 ${
            isDarkMode
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectMode(activeMode === 'overlay' ? null : 'overlay');
              setIsOpen(false);
            }}
            className={`w-full text-right p-2.5 rounded-xl transition flex items-start gap-2.5 cursor-pointer ${
              activeMode === 'overlay'
                ? isDarkMode
                  ? 'bg-teal-500/20 border border-teal-500/40 text-teal-200'
                  : 'bg-teal-50 border border-teal-300 text-teal-950'
                : isDarkMode
                ? 'hover:bg-slate-800 text-slate-100'
                : 'hover:bg-slate-100 text-slate-900'
            }`}
          >
            <div
              className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                isDarkMode ? 'bg-sky-500/20 text-sky-300' : 'bg-sky-100 text-sky-700'
              }`}
            >
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black flex items-center justify-between gap-1">
                <span>{t.penMenuOverlay}</span>
                {activeMode === 'overlay' && (
                  <span className="text-[10px] text-emerald-500 font-black">✓</span>
                )}
              </div>
              <p
                className={`text-[11px] mt-0.5 leading-snug ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {t.penMenuOverlayDesc}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectMode(activeMode === 'whiteboard' ? null : 'whiteboard');
              setIsOpen(false);
            }}
            className={`w-full text-right p-2.5 rounded-xl transition flex items-start gap-2.5 cursor-pointer ${
              activeMode === 'whiteboard'
                ? isDarkMode
                  ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-200'
                  : 'bg-indigo-50 border border-indigo-300 text-indigo-950'
                : isDarkMode
                ? 'hover:bg-slate-800 text-slate-100'
                : 'hover:bg-slate-100 text-slate-900'
            }`}
          >
            <div
              className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                isDarkMode ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-700'
              }`}
            >
              <SquarePen className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-black flex items-center justify-between gap-1">
                <span>{t.penMenuWhiteboard}</span>
                {activeMode === 'whiteboard' && (
                  <span className="text-[10px] text-emerald-500 font-black">✓</span>
                )}
              </div>
              <p
                className={`text-[11px] mt-0.5 leading-snug ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {t.penMenuWhiteboardDesc}
              </p>
            </div>
          </button>

          {activeMode && (
            <button
              type="button"
              onClick={() => {
                onSelectMode(null);
                setIsOpen(false);
              }}
              className={`w-full text-center py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer border-t mt-1 pt-2 ${
                isDarkMode
                  ? 'border-slate-800 text-rose-400 hover:bg-rose-500/10'
                  : 'border-slate-100 text-rose-600 hover:bg-rose-50'
              }`}
            >
              {t.penToolClose}
            </button>
          )}
        </div>
      )}
    </>
  );
};

interface ExamPenOverlayProps {
  mode: ExamPenMode;
  questionKey: string | number;
  isDarkMode: boolean;
  onClose: () => void;
  children?: React.ReactNode;
}

const PEN_WIDTH_PRESETS = [
  { label: 'رفيع جداً', value: 2.5 },
  { label: 'متوسط', value: 4.5 },
  { label: 'عريض', value: 8 },
  { label: 'سميك', value: 12 },
];

const ERASER_WIDTH_PRESETS = [
  { label: 'ممحاة صغيرة', value: 16 },
  { label: 'ممحاة متوسطة', value: 28 },
  { label: 'ممحاة كبيرة', value: 44 },
  { label: 'ممحاة ضخمة', value: 64 },
];

export const ExamPenOverlay: React.FC<ExamPenOverlayProps> = ({
  mode,
  questionKey,
  isDarkMode,
  onClose,
  children,
}) => {
  const { t } = useDialect();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Per-question stroke state stored strictly in memory (0 Firestore operations)
  const [strokesByQuestion, setStrokesByQuestion] = useState<Record<string, DrawStroke[]>>({});
  const qKeyStr = String(questionKey);
  const strokes = strokesByQuestion[qKeyStr] || [];

  const paletteColors = useMemo(
    () =>
      isDarkMode
        ? ['#f8fafc', '#38bdf8', '#facc15', '#4ade80', '#f87171']
        : ['#0f172a', '#2563eb', '#dc2626', '#059669', '#d97706'],
    [isDarkMode]
  );

  const [color, setColor] = useState<string>(() => (isDarkMode ? '#38bdf8' : '#dc2626'));
  const [penWidth, setPenWidth] = useState<number>(4.5);
  const [eraserWidth, setEraserWidth] = useState<number>(28);
  const [isEraser, setIsEraser] = useState<boolean>(false);
  const [isTemporarilyHidden, setIsTemporarilyHidden] = useState<boolean>(false);
  const [isPassthrough, setIsPassthrough] = useState<boolean>(false);

  // Reset temporary hidden / passthrough cleanly when mode changes
  useEffect(() => {
    setIsTemporarilyHidden(false);
    setIsPassthrough(false);
  }, [mode]);

  // Adjust ink color automatically when dark/light flips if currently on contrast ink
  useEffect(() => {
    setColor((prev) => {
      if (isDarkMode && prev === '#0f172a') return '#f8fafc';
      if (!isDarkMode && prev === '#f8fafc') return '#0f172a';
      return prev;
    });
  }, [isDarkMode]);

  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const drawSingleStroke = useCallback(
    (ctx: CanvasRenderingContext2D, stroke: DrawStroke) => {
      if (!stroke.points.length) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = stroke.width;

      if (stroke.isEraser) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
      }

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.beginPath();
        ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length - 1; i++) {
        const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
        const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    },
    []
  );

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    for (const st of strokes) {
      drawSingleStroke(ctx, st);
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current);
    }
    ctx.restore();
  }, [strokes, drawSingleStroke]);

  useEffect(() => {
    if (!mode) return;
    redrawCanvas();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      redrawCanvas();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [mode, redrawCanvas, isTemporarilyHidden]);

  if (!mode) {
    return <>{children}</>;
  }

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): DrawPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPassthrough && mode === 'overlay') return;
    if (isTemporarilyHidden && mode === 'whiteboard') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    activePointerIdRef.current = e.pointerId;

    const pt = getPoint(e);
    activeStrokeRef.current = {
      points: [pt],
      color,
      width: isEraser ? eraserWidth : penWidth,
      isEraser,
    };
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const pt = getPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    pts.push(pt);
    redrawCanvas();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || activePointerIdRef.current !== e.pointerId) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (finished.points.length > 0) {
      setStrokesByQuestion((prev) => ({
        ...prev,
        [qKeyStr]: [...(prev[qKeyStr] || []), finished],
      }));
    }
  };

  const handleUndo = () => {
    setStrokesByQuestion((prev) => {
      const current = prev[qKeyStr] || [];
      if (current.length === 0) return prev;
      return {
        ...prev,
        [qKeyStr]: current.slice(0, -1),
      };
    });
  };

  const handleClearAll = () => {
    setStrokesByQuestion((prev) => ({
      ...prev,
      [qKeyStr]: [],
    }));
  };

  const activeSizePresets = isEraser ? ERASER_WIDTH_PRESETS : PEN_WIDTH_PRESETS;
  const activeWidthVal = isEraser ? eraserWidth : penWidth;
  const minWidthVal = isEraser ? 10 : 2;
  const maxWidthVal = isEraser ? 80 : 18;
  const widthStep = isEraser ? 6 : 1.5;

  const adjustActiveWidth = (delta: number) => {
    if (isEraser) {
      setEraserWidth((w) => Math.min(maxWidthVal, Math.max(minWidthVal, Number((w + delta).toFixed(1)))));
    } else {
      setPenWidth((w) => Math.min(maxWidthVal, Math.max(minWidthVal, Number((w + delta).toFixed(1)))));
    }
  };

  const setPresetWidth = (val: number) => {
    if (isEraser) {
      setEraserWidth(val);
    } else {
      setPenWidth(val);
    }
  };

  const stackedToolbar = (
    <div
      dir="rtl"
      data-no-hover-scale="true"
      data-exam-dark={isDarkMode ? 'true' : 'false'}
      className={`sticky top-0 z-40 w-full flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl border shadow-lg backdrop-blur-md mb-3 ${
        isDarkMode
          ? 'bg-slate-900/95 border-slate-700/80 text-slate-100'
          : 'bg-white/98 border-slate-300 text-slate-900'
      }`}
    >
      {/* Left-to-Right Arranged Drawing Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Mode label */}
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-xl ${
            mode === 'whiteboard'
              ? isDarkMode
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'bg-indigo-50 text-indigo-800'
              : isDarkMode
              ? 'bg-teal-500/20 text-teal-300'
              : 'bg-teal-50 text-teal-800'
          }`}
        >
          {mode === 'whiteboard' ? t.penMenuWhiteboard : t.penMenuOverlay}
        </span>

        {/* Pen / Eraser */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsEraser(false);
              setIsPassthrough(false);
            }}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
              !isEraser && !isPassthrough
                ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                : isDarkMode
                ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
            title={t.penToolPen}
          >
            <Pen className="w-3.5 h-3.5" />
            <span>{t.penToolPen}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsEraser(true);
              setIsPassthrough(false);
            }}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
              isEraser && !isPassthrough
                ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                : isDarkMode
                ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
            title={t.penToolEraser}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{t.penToolEraser}</span>
          </button>
        </div>

        {/* Color Swatches */}
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded-xl border ${
            isDarkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
        >
          {paletteColors.map((c) => (
            <button
              key={c}
              type="button"
              data-theme-swatch="true"
              onClick={() => {
                setColor(c);
                setIsEraser(false);
                setIsPassthrough(false);
              }}
              className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                color === c && !isEraser
                  ? isDarkMode
                    ? 'scale-120 border-white ring-2 ring-sky-400/60'
                    : 'scale-120 border-slate-900 ring-2 ring-blue-500/50'
                  : 'border-slate-400/40 opacity-85 hover:opacity-100'
              }`}
              style={{ backgroundColor: c }}
              title={c}
            />
          ))}
        </div>

        {/* Pen / Eraser Stroke Size Controls (-, presets, +) */}
        <div
          className={`flex items-center gap-1 px-1.5 py-1 rounded-xl border ${
            isDarkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
          title={isEraser ? 'حجم الممحاة' : 'سمك القلم'}
        >
          <button
            type="button"
            onClick={() => adjustActiveWidth(-widthStep)}
            disabled={activeWidthVal <= minWidthVal}
            className="w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            title={isEraser ? 'تصغير الممحاة' : 'تصغير القلم'}
          >
            -
          </button>
          {activeSizePresets.map((sw, idx) => {
            const isSelected = Math.abs(activeWidthVal - sw.value) < 0.8;
            const dotPx = 5 + idx * 3.5;
            return (
              <button
                key={sw.value}
                type="button"
                onClick={() => setPresetWidth(sw.value)}
                className={`w-6 h-6 rounded-lg flex items-center justify-center transition cursor-pointer ${
                  isSelected
                    ? isDarkMode
                      ? 'bg-sky-500/30 text-sky-300 ring-1 ring-sky-400/50'
                      : 'bg-blue-600 text-white'
                    : isDarkMode
                    ? 'text-slate-400 hover:bg-slate-800'
                    : 'text-slate-600 hover:bg-slate-200'
                }`}
                title={sw.label}
              >
                <span
                  className="rounded-full bg-current block"
                  style={{ width: dotPx, height: dotPx }}
                />
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => adjustActiveWidth(widthStep)}
            disabled={activeWidthVal >= maxWidthVal}
            className="w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            title={isEraser ? 'تكبير الممحاة' : 'تكبير القلم'}
          >
            +
          </button>
        </div>
      </div>

      {/* Right Utility Actions: Undo, Clear, Passthrough/Hide, Close */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={strokes.length === 0}
          onClick={handleUndo}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isDarkMode
              ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
              : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
          }`}
          title={t.penToolUndo}
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span>{t.penToolUndo}</span>
        </button>

        <button
          type="button"
          disabled={strokes.length === 0}
          onClick={handleClearAll}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isDarkMode
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
              : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
          }`}
          title={t.penToolClear}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t.penToolClear}</span>
        </button>

        {mode === 'whiteboard' ? (
          <button
            type="button"
            onClick={() => setIsTemporarilyHidden(true)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer whitespace-nowrap ${
              isDarkMode
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 hover:bg-sky-500/30'
                : 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100'
            }`}
            title={t.penToolTempHide}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>{t.penToolTempHide}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsPassthrough((prev) => !prev)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer whitespace-nowrap ${
              isPassthrough
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                : isDarkMode
                ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
            }`}
            title={isPassthrough ? t.penToolPassthroughOff : t.penToolPassthroughOn}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>{isPassthrough ? t.penToolPassthroughOff : t.penToolPassthroughOn}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-black transition cursor-pointer ${
            isDarkMode
              ? 'bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white border-slate-700'
              : 'bg-slate-100 hover:bg-rose-600 text-slate-700 hover:text-white border-slate-200'
          }`}
          title={t.penToolClose}
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t.penToolClose}</span>
        </button>
      </div>
    </div>
  );

  // Whiteboard mode: neat docked bar above whiteboard (or compact restore bar when temporarily hidden)
  if (mode === 'whiteboard') {
    return (
      <div className="flex flex-col flex-1 min-h-[480px] relative">
        {isTemporarilyHidden ? (
          <div
            dir="rtl"
            data-no-hover-scale="true"
            data-exam-dark={isDarkMode ? 'true' : 'false'}
            className="sticky top-0 z-40 mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl shadow-lg border"
            style={{
              backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
              borderColor: isDarkMode ? 'rgba(56, 189, 248, 0.4)' : 'rgba(0, 90, 140, 0.35)',
            }}
          >
            <button
              type="button"
              onClick={() => setIsTemporarilyHidden(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t.penToolTempShow}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white'
                  : 'bg-slate-100 hover:bg-rose-600 text-slate-700 hover:text-white'
              }`}
              title={t.penToolClose}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          stackedToolbar
        )}

        <div className="relative flex-1 min-h-[420px]">
          {children}
          {!isTemporarilyHidden && (
            <div
              ref={containerRef}
              dir="rtl"
              data-no-hover-scale="true"
              data-exam-dark={isDarkMode ? 'true' : 'false'}
              className="absolute inset-0 z-30 rounded-2xl overflow-hidden border border-slate-500/25 shadow-inner"
              style={{
                backgroundColor: isDarkMode ? '#0f172a' : '#ffffff',
                backgroundImage: isDarkMode
                  ? 'radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(100, 116, 139, 0.2) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                className={`w-full h-full block select-none ${
                  isEraser ? 'cursor-cell touch-none' : 'cursor-crosshair touch-none'
                }`}
                style={{ touchAction: 'none' }}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Page Overlay ("الكتابة على الصفحة"): Arranged toolbar neatly ABOVE the enlarged page & image
  return (
    <div className="flex flex-col flex-1 min-h-[500px] relative">
      {stackedToolbar}
      <div
        ref={containerRef}
        dir="rtl"
        data-no-hover-scale="true"
        data-exam-dark={isDarkMode ? 'true' : 'false'}
        className={`relative flex-1 min-h-[440px] rounded-2xl p-2 sm:p-4 border transition-all ${
          isDarkMode
            ? 'border-sky-500/30 bg-slate-900/40'
            : 'border-sky-500/35 bg-sky-50/20'
        }`}
      >
        {children}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`absolute inset-0 z-30 w-full h-full block select-none rounded-2xl ${
            isPassthrough
              ? 'pointer-events-none'
              : isEraser
              ? 'cursor-cell touch-none'
              : 'cursor-crosshair touch-none'
          }`}
          style={{ touchAction: isPassthrough ? 'auto' : 'none' }}
        />
      </div>
    </div>
  );
};
