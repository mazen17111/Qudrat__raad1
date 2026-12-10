import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  PenTool,
  Highlighter,
  Eraser,
  X,
  ZoomIn,
  ZoomOut,
  Undo2,
  Trash2,
  Hand,
  FileText,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { ContentItem, StudentUser } from '../types';
import { resolveVideoUrl } from '../firebase';
import {
  AnnotationStroke,
  AnnotationTool,
  NormalizedPoint,
  PageAnnotationsMap,
  loadLocalAnnotations,
  loadLocalAnnotationsSync,
  renderSingleStrokeToContext,
  renderStrokesToCanvas,
  saveLocalAnnotations,
  syncCanvasBackingStore,
} from '../utils/fileAnnotationsStore';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface InteractiveFileViewerModalProps {
  file: ContentItem | null;
  currentUser: StudentUser;
  isDarkMode: boolean;
  onClose: () => void;
}

type ToolMode = 'scroll' | AnnotationTool;

interface PdfPageMeta {
  pageNumber: number;
  width: number;
  height: number;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.15;

const PEN_COLORS = [
  { id: 'blue', hex: '#1d4ed8', label: 'أزرق' },
  { id: 'crimson', hex: '#dc2626', label: 'أحمر' },
  { id: 'emerald', hex: '#059669', label: 'أخضر' },
  { id: 'ink', hex: '#0f172a', label: 'داكن' },
];

const HIGHLIGHTER_COLORS = [
  { id: 'yellow', hex: '#facc15', label: 'أصفر' },
  { id: 'lime', hex: '#4ade80', label: 'أخضر فسفوري' },
  { id: 'pink', hex: '#f472b6', label: 'وردي' },
  { id: 'cyan', hex: '#38bdf8', label: 'سماوي' },
];

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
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

function buildEmbedFallbackUrl(rawUrl: string): string {
  const clean = rawUrl.trim();
  if (!clean) return '';

  // Convert Google Drive links (/view or ?id=...) into clean /preview
  const driveFileMatch = clean.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
  }
  const driveOpenMatch = clean.match(/drive\.google\.com\/open\?id=([^&#]+)/i);
  if (driveOpenMatch?.[1]) {
    return `https://drive.google.com/file/d/${driveOpenMatch[1]}/preview`;
  }
  const dropboxMatch = clean.includes('dropbox.com');
  if (dropboxMatch) {
    return clean.replace(/dl=0/g, 'raw=1');
  }
  if (/\.pdf(?:$|[?#])/i.test(clean) && /^https?:\/\//i.test(clean)) {
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(clean)}`;
  }
  return clean;
}

function isLikelyImageFile(url: string, fileName?: string): boolean {
  const target = `${url} ${fileName || ''}`.toLowerCase();
  if (target.startsWith('data:image/')) return true;
  return /\.(png|jpe?g|webp|gif|bmp|svg)(?:$|[?#\s])/i.test(target);
}

function isDriveOrDropboxLink(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('drive.google.com') ||
    lower.includes('docs.google.com/file/') ||
    lower.includes('dropbox.com')
  );
}

function isNonPdfInteractiveWebUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('youtube.com') ||
    lower.includes('youtu.be') ||
    lower.includes('vimeo.com') ||
    lower.includes('docs.google.com/forms') ||
    lower.includes('docs.google.com/spreadsheets') ||
    lower.includes('docs.google.com/presentation') ||
    lower.includes('forms.gle')
  );
}

function isLikelyPdfFile(url: string, fileName?: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerName = (fileName || '').toLowerCase();
  if (lowerUrl.startsWith('data:application/pdf')) return true;
  if (/\.pdf(?:$|[?#])/i.test(lowerUrl) || /\.pdf$/i.test(lowerName)) return true;
  if (lowerUrl.includes('/uploads/') || lowerUrl.includes('/api/media/')) return true;
  if (isDriveOrDropboxLink(lowerUrl)) return true;
  if (/^https?:\/\//i.test(lowerUrl) && !isNonPdfInteractiveWebUrl(lowerUrl)) return true;
  return false;
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 5) return false;
  const maxCheck = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i <= maxCheck; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function buildWatermarkDataUri(watermarkText: string, darkTone: boolean): string {
  const safeText = watermarkText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // Compact, balanced repetition, sharper & clearer watermark
  const ink = darkTone ? 'rgba(241, 245, 249, 0.36)' : 'rgba(15, 23, 42, 0.34)';
  const halo = darkTone ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.78)';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="220" viewBox="0 0 340 220">
    <g transform="translate(92 56) rotate(-22)">
      <text x="0" y="0" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="800" letter-spacing="0.2" fill="${ink}" stroke="${halo}" stroke-width="1.2" paint-order="stroke">${safeText}</text>
    </g>
    <g transform="translate(252 114) rotate(-22)">
      <text x="0" y="0" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="800" letter-spacing="0.2" fill="${ink}" stroke="${halo}" stroke-width="1.2" paint-order="stroke">${safeText}</text>
    </g>
    <g transform="translate(132 178) rotate(-22)">
      <text x="0" y="0" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="800" letter-spacing="0.2" fill="${ink}" stroke="${halo}" stroke-width="1.2" paint-order="stroke">${safeText}</text>
    </g>
  </svg>`;

  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

interface PageCanvasOverlayProps {
  pageNumber: number;
  toolMode: ToolMode;
  activeColor: string;
  activeWidthRatio: number;
  strokes: AnnotationStroke[];
  watermarkBg: string;
  onActivatePage?: (pageNumber: number) => void;
  onCommitStroke: (pageNumber: number, stroke: AnnotationStroke) => void;
}

const PageCanvasOverlay: React.FC<PageCanvasOverlayProps> = ({
  pageNumber,
  toolMode,
  activeColor,
  activeWidthRatio,
  strokes,
  watermarkBg,
  onActivatePage,
  onCommitStroke,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointsRef = useRef<NormalizedPoint[]>([]);
  const activePointerIdsRef = useRef<Set<number>>(new Set());
  const isDrawingRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);
  const lastErasedIdxRef = useRef<number>(0);

  const cancelScheduledFrame = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const clearLiveCanvas = useCallback(() => {
    const liveCanvas = liveCanvasRef.current;
    const container = containerRef.current;
    if (!liveCanvas || !container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const synced = syncCanvasBackingStore(liveCanvas, rect.width, rect.height);
    if (!synced) return;
    const { ctx, dpr } = synced;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.restore();
  }, []);

  const redrawCommitted = useCallback(() => {
    const committed = committedCanvasRef.current;
    const container = containerRef.current;
    if (!committed || !container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    renderStrokesToCanvas(committed, strokes, rect.width, rect.height);
    if (!isDrawingRef.current) {
      clearLiveCanvas();
    }
  }, [strokes, clearLiveCanvas]);

  useEffect(() => {
    redrawCommitted();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => redrawCommitted());
    ro.observe(container);
    return () => ro.disconnect();
  }, [redrawCommitted]);

  useEffect(() => {
    isDrawingRef.current = false;
    activePointsRef.current = [];
    activePointerIdsRef.current.clear();
    lastErasedIdxRef.current = 0;
    cancelScheduledFrame();
    return () => cancelScheduledFrame();
  }, [cancelScheduledFrame, pageNumber]);

  const flushActiveFrame = useCallback(() => {
    rafIdRef.current = null;
    if (!isDrawingRef.current || toolMode === 'scroll') return;
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pts = activePointsRef.current;
    if (pts.length === 0) return;

    if (toolMode === 'eraser') {
      const committed = committedCanvasRef.current;
      if (!committed) return;
      const synced = syncCanvasBackingStore(committed, rect.width, rect.height);
      if (!synced) return;
      const startIdx = Math.max(0, lastErasedIdxRef.current - 1);
      const slice = pts.slice(startIdx);
      if (slice.length > 0) {
        renderSingleStrokeToContext(
          synced.ctx,
          {
            id: 'live-eraser',
            tool: 'eraser',
            color: '#000000',
            widthRatio: activeWidthRatio,
            points: slice,
          },
          rect.width,
          rect.height,
          synced.dpr
        );
        lastErasedIdxRef.current = pts.length;
      }
      return;
    }

    const liveCanvas = liveCanvasRef.current;
    if (!liveCanvas) return;
    const synced = syncCanvasBackingStore(liveCanvas, rect.width, rect.height);
    if (!synced) return;
    const { ctx, dpr } = synced;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.restore();

    renderSingleStrokeToContext(
      ctx,
      {
        id: 'live-preview',
        tool: toolMode,
        color: activeColor,
        widthRatio: activeWidthRatio,
        points: pts,
      },
      rect.width,
      rect.height,
      dpr
    );
  }, [toolMode, activeColor, activeWidthRatio]);

  const scheduleLiveDraw = useCallback(() => {
    if (rafIdRef.current === null) {
      rafIdRef.current = window.requestAnimationFrame(flushActiveFrame);
    }
  }, [flushActiveFrame]);

  const toNormalizedPoint = (
    clientX: number,
    clientY: number,
    rect: DOMRect
  ): NormalizedPoint => ({
    x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
    y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointerIdsRef.current.add(e.pointerId);
    // Allow multi-finger pinch/scroll gestures without drawing accidental marks
    if (activePointerIdsRef.current.size > 1) {
      isDrawingRef.current = false;
      activePointsRef.current = [];
      lastErasedIdxRef.current = 0;
      cancelScheduledFrame();
      clearLiveCanvas();
      redrawCommitted();
      return;
    }
    if (toolMode === 'scroll') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    onActivatePage?.(pageNumber);
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isDrawingRef.current = true;
    lastErasedIdxRef.current = 0;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = toNormalizedPoint(e.clientX, e.clientY, rect);
    activePointsRef.current = [pt];
    flushActiveFrame();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdsRef.current.size > 1) return;
    if (!isDrawingRef.current || toolMode === 'scroll') return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const nativeEv = e.nativeEvent;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function'
        ? nativeEv.getCoalescedEvents()
        : [nativeEv];
    const events = coalesced && coalesced.length > 0 ? coalesced : [nativeEv];

    const pts = activePointsRef.current;
    let added = false;
    for (const ev of events) {
      const pt = toNormalizedPoint(ev.clientX, ev.clientY, rect);
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.0008) {
        pts.push(pt);
        added = true;
      }
    }
    if (added) {
      scheduleLiveDraw();
    }
  };

  const finishStroke = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (e) {
      activePointerIdsRef.current.delete(e.pointerId);
    } else {
      activePointerIdsRef.current.clear();
    }
    if (!isDrawingRef.current || toolMode === 'scroll') return;
    isDrawingRef.current = false;
    cancelScheduledFrame();
    const pts = [...activePointsRef.current];
    activePointsRef.current = [];
    lastErasedIdxRef.current = 0;
    if (pts.length === 0) {
      clearLiveCanvas();
      return;
    }

    const newStroke: AnnotationStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      tool: toolMode,
      color: activeColor,
      widthRatio: activeWidthRatio,
      points: pts,
    };

    // Immediately paint finished stroke onto committed canvas so clearing live canvas causes zero flash
    const committed = committedCanvasRef.current;
    const container = containerRef.current;
    if (committed && container) {
      const rect = container.getBoundingClientRect();
      const synced = syncCanvasBackingStore(committed, rect.width, rect.height);
      if (synced) {
        renderSingleStrokeToContext(synced.ctx, newStroke, rect.width, rect.height, synced.dpr);
      }
    }
    clearLiveCanvas();
    onCommitStroke(pageNumber, newStroke);
  };

  const isDrawingEnabled = toolMode !== 'scroll';

  return (
    <div ref={containerRef} className="absolute inset-0 z-10 overflow-hidden pointer-events-none">
      {/* Bottom Layer: Committed Strokes for This Specific Page */}
      <canvas
        ref={committedCanvasRef}
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />
      {/* Top Layer: Live Active Stroke Preview (60-120fps without redrawing existing strokes) */}
      <canvas
        ref={liveCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onLostPointerCapture={finishStroke}
        style={{
          touchAction: isDrawingEnabled ? 'none' : 'pan-x pan-y',
          cursor:
            toolMode === 'pen'
              ? 'crosshair'
              : toolMode === 'highlighter'
              ? 'cell'
              : toolMode === 'eraser'
              ? 'grab'
              : 'default',
        }}
        className={`relative w-full h-full block ${
          isDrawingEnabled ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      />
      {/* Smaller, Less-Dense & Clearer Student Watermark Layer (always passes pointer events through) */}
      <div
        data-watermark-layer="true"
        aria-hidden="true"
        className="absolute inset-0 z-20 pointer-events-none select-none"
        style={{
          backgroundImage: watermarkBg,
          backgroundRepeat: 'repeat',
          backgroundSize: '340px 220px',
        }}
      />
    </div>
  );
};

export const InteractiveFileViewerModal: React.FC<InteractiveFileViewerModalProps> = ({
  file,
  currentUser,
  isDarkMode,
  onClose,
}) => {
  // Default to smooth scrolling/browsing so touch & wheel scroll immediately work smoothly
  const [toolMode, setToolMode] = useState<ToolMode>('scroll');
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].hex);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_COLORS[0].hex);
  const [penSize, setPenSize] = useState<number>(3.4);
  const [highlighterSize, setHighlighterSize] = useState<number>(22);
  const [eraserSize, setEraserSize] = useState<number>(28);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [stageWidth, setStageWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 900
  );
  const [annotationsByPage, setAnnotationsByPage] = useState<PageAnnotationsMap>({});
  const [activePage, setActivePage] = useState<number>(1);
  const [lastSavedAt, setLastSavedAt] = useState<number>(0);

  const [viewerMode, setViewerMode] = useState<'loading' | 'pdf' | 'image' | 'iframe' | 'empty'>('loading');
  const [pdfPagesMeta, setPdfPagesMeta] = useState<PdfPageMeta[]>([]);
  const [pageImages, setPageImages] = useState<Record<number, string>>({});
  const [resolvedImageSrc, setResolvedImageSrc] = useState<string>('');
  const [resolvedIframeSrc, setResolvedIframeSrc] = useState<string>('');
  const [loadNotice, setLoadNotice] = useState<string>('');

  const dialogShellRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const priorityQueueRef = useRef<number[]>([]);
  const renderedSetRef = useRef<Set<number>>(new Set());
  const wakeRenderLoopRef = useRef<(() => void) | null>(null);
  const pinchStartRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const annotationsRef = useRef<PageAnnotationsMap>({});

  const studentScope = currentUser.id || currentUser.telegramId?.toString() || currentUser.email || 'student';
  const rawFileSource = useMemo(() => resolveVideoUrl(file), [file]);
  const backupFileSource = useMemo(() => {
    if (!file?.backupUrl) return '';
    const resolved = resolveVideoUrl(file.backupUrl);
    return resolved && resolved !== rawFileSource ? resolved : '';
  }, [file?.backupUrl, rawFileSource]);

  // Build compact watermark identity text from student Telegram ID / @username and/or Email
  const watermarkLabel = useMemo(() => {
    const parts: string[] = [];
    const tgId = currentUser.telegramId ? String(currentUser.telegramId).trim() : '';
    const tgUser = currentUser.telegramUsername
      ? `@${String(currentUser.telegramUsername).replace(/^@/, '').trim()}`
      : '';
    const email = (currentUser.email || '').trim();
    const isSyntheticTgEmail =
      email.endsWith('@telegram.user') || email.endsWith('@raad.platform');

    if (tgId) parts.push(`TG: ${tgId}`);
    if (tgUser) parts.push(tgUser);
    if (email && (!isSyntheticTgEmail || (!tgId && !tgUser))) {
      parts.push(email);
    }
    if (parts.length === 0) {
      parts.push(currentUser.name || currentUser.id || 'طالب رعد');
    }
    return parts.join(' · ');
  }, [currentUser.telegramId, currentUser.telegramUsername, currentUser.email, currentUser.name, currentUser.id]);

  const watermarkPaperBg = useMemo(
    () => buildWatermarkDataUri(watermarkLabel, false),
    [watermarkLabel]
  );
  const watermarkAdaptiveBg = useMemo(
    () => buildWatermarkDataUri(watermarkLabel, isDarkMode),
    [watermarkLabel, isDarkMode]
  );

  // Measure outer dialog width (immune to scrollbar appearance/disappearance) to prevent resize-scroll feedback loops
  useEffect(() => {
    const el = dialogShellRef.current;
    const updateWidth = () => {
      const next = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 900);
      if (next > 0) {
        setStageWidth((prev) => (Math.abs(prev - next) >= 24 ? next : prev));
      }
    };
    updateWidth();
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [file?.id]);

  const basePageWidth = useMemo(() => {
    const horizontalPadding = stageWidth < 640 ? 28 : 68;
    return Math.round(Math.min(860, Math.max(280, stageWidth - horizontalPadding)));
  }, [stageWidth]);

  const zoomScaleRef = useRef<number>(zoomScale);
  useEffect(() => {
    zoomScaleRef.current = zoomScale;
  }, [zoomScale]);

  // Ctrl/Cmd + mouse wheel zoom & two-finger pinch zoom (never blocks native single-finger or wheel scrolling)
  useEffect(() => {
    const stage = mainScrollRef.current;
    if (!stage || !file) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoomScale((prev) => clampZoom(prev + delta));
    };

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartRef.current = {
          dist: getTouchDist(e.touches[0], e.touches[1]),
          startZoom: zoomScaleRef.current,
        };
      } else {
        pinchStartRef.current = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartRef.current) {
        if (e.cancelable) e.preventDefault();
        const currentDist = getTouchDist(e.touches[0], e.touches[1]);
        const ratio = currentDist / Math.max(10, pinchStartRef.current.dist);
        setZoomScale(clampZoom(pinchStartRef.current.startZoom * ratio));
      } else if (e.touches.length < 2) {
        pinchStartRef.current = null;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartRef.current = null;
      }
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchstart', onTouchStart, { passive: true });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: true });
    stage.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [file]);

  // Prioritize rendering pages near viewport & update activePage smoothly on scroll up/down
  const enqueuePriorityPages = useCallback((pages: number[]) => {
    const next = [...priorityQueueRef.current];
    for (let i = pages.length - 1; i >= 0; i--) {
      const p = pages[i];
      if (!renderedSetRef.current.has(p)) {
        const idx = next.indexOf(p);
        if (idx !== -1) next.splice(idx, 1);
        next.unshift(p);
      }
    }
    priorityQueueRef.current = next;
    wakeRenderLoopRef.current?.();
  }, []);

  useEffect(() => {
    if (viewerMode !== 'pdf' || pdfPagesMeta.length === 0) return;
    const rootEl = mainScrollRef.current;
    if (!rootEl || typeof IntersectionObserver === 'undefined') return;

    const visibilityMap = new Map<number, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: number[] = [];
        for (const entry of entries) {
          const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber);
          if (!Number.isFinite(pageNum)) continue;
          if (entry.isIntersecting) {
            visibilityMap.set(pageNum, entry.intersectionRatio);
            newlyVisible.push(pageNum);
          } else {
            visibilityMap.delete(pageNum);
          }
        }

        if (newlyVisible.length > 0) {
          // Prioritize visible pages and their immediate neighbors above & below for smooth up/down scroll
          const expanded: number[] = [];
          for (const p of newlyVisible) {
            expanded.push(p);
            if (p - 1 >= 1) expanded.push(p - 1);
            if (p + 1 <= pdfPagesMeta.length) expanded.push(p + 1);
            if (p - 2 >= 1) expanded.push(p - 2);
            if (p + 2 <= pdfPagesMeta.length) expanded.push(p + 2);
          }
          enqueuePriorityPages(expanded);
        }

        // Update current active page indicator smoothly only when it changes
        let bestPage: number | null = null;
        let bestRatio = -1;
        visibilityMap.forEach((ratio, p) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestPage = p;
          }
        });
        if (bestPage !== null) {
          const nextPage = bestPage;
          setActivePage((prev) => (prev === nextPage ? prev : nextPage));
        }
      },
      {
        root: rootEl,
        rootMargin: '900px 0px 900px 0px',
        threshold: [0, 0.25, 0.5, 0.75],
      }
    );

    pageElementsRef.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [viewerMode, pdfPagesMeta.length, enqueuePriorityPages]);

  // Load saved local annotations immediately when file opens
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const syncLoaded = loadLocalAnnotationsSync(studentScope, file.id);
    annotationsRef.current = syncLoaded;
    setAnnotationsByPage(syncLoaded);
    void loadLocalAnnotations(studentScope, file.id).then((loaded) => {
      if (!cancelled) {
        annotationsRef.current = loaded;
        setAnnotationsByPage(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [file?.id, studentScope]);

  // Persist every drawing update immediately in localStorage + IndexedDB (0 Firestore writes)
  const persistAnnotations = useCallback(
    (nextMap: PageAnnotationsMap) => {
      if (!file) return;
      annotationsRef.current = nextMap;
      setAnnotationsByPage(nextMap);
      setLastSavedAt(Date.now());
      void saveLocalAnnotations(studentScope, file.id, nextMap);
    },
    [file, studentScope]
  );

  // Load and progressively render file content (PDF pages via pdfjs-dist, Image, or Iframe fallback)
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let activeLoadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activePdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

    setPdfPagesMeta([]);
    setPageImages({});
    renderedSetRef.current.clear();
    priorityQueueRef.current = [];
    wakeRenderLoopRef.current = null;
    setResolvedImageSrc('');
    setResolvedIframeSrc('');
    setLoadNotice('');
    setActivePage(1);
    setZoomScale(1);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }

    if (!rawFileSource) {
      setViewerMode('empty');
      return;
    }

    if (isLikelyImageFile(rawFileSource, file.fileName)) {
      setResolvedImageSrc(rawFileSource);
      setViewerMode('image');
      return;
    }

    const loadDocument = async () => {
      setViewerMode('loading');
      const sourceCandidates = [rawFileSource, backupFileSource].filter(Boolean);
      const tryOpenPdfViaProxy = async (targetUrl: string): Promise<pdfjsLib.PDFDocumentProxy> => {
        const proxyUrl = `/api/pdf-proxy?url=${encodeURIComponent(targetUrl)}`;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 16000);
        const resp = await fetch(proxyUrl, {
          method: 'GET',
          signal: controller.signal,
        }).finally(() => window.clearTimeout(timer));
        if (!resp.ok) throw new Error(`PDF proxy HTTP ${resp.status}`);
        const arrBuf = await resp.arrayBuffer();
        const bytes = new Uint8Array(arrBuf);
        if (!hasPdfMagicHeader(bytes)) throw new Error('Proxied payload is not a PDF');
        const loadingTask = pdfjsLib.getDocument({ data: bytes });
        activeLoadingTask = loadingTask;
        return await Promise.race([
          loadingTask.promise,
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('PDF parse timeout')), 12000)
          ),
        ]);
      };

      const tryOpenPdfFromSource = async (src: string): Promise<pdfjsLib.PDFDocumentProxy> => {
        if (src.startsWith('data:')) {
          const bytes = decodeDataUrlToBytes(src);
          if (!bytes) throw new Error('Invalid PDF data URI');
          const loadingTask = pdfjsLib.getDocument({ data: bytes });
          activeLoadingTask = loadingTask;
          return await Promise.race([
            loadingTask.promise,
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('PDF load timeout')), 12000)
            ),
          ]);
        }

        const isDriveUrl = src.toLowerCase().includes('drive.google.com') || src.toLowerCase().includes('docs.google.com/file/');
        if (isDriveUrl) {
          return await tryOpenPdfViaProxy(src);
        }

        const pdfDirectUrl = src.includes('dropbox.com')
          ? src.replace(/dl=0/g, 'raw=1')
          : src;

        try {
          const loadingTask = pdfjsLib.getDocument({ url: pdfDirectUrl });
          activeLoadingTask = loadingTask;
          return await Promise.race([
            loadingTask.promise,
            new Promise<never>((_, reject) =>
              window.setTimeout(() => reject(new Error('PDF load timeout')), 9000)
            ),
          ]);
        } catch (directErr) {
          if (/^https?:\/\//i.test(pdfDirectUrl)) {
            return await tryOpenPdfViaProxy(pdfDirectUrl);
          }
          throw directErr;
        }
      };

      for (const candidateSrc of sourceCandidates) {
        if (cancelled) return;
        const wantsPdf = isLikelyPdfFile(candidateSrc, file.fileName);
        if (!wantsPdf) continue;

        try {
          activePdfDoc = await tryOpenPdfFromSource(candidateSrc);

          if (cancelled || !activePdfDoc) {
            await activeLoadingTask?.destroy().catch(() => {});
            return;
          }

          const total = Math.min(activePdfDoc.numPages || 0, 150);
          if (total <= 0) throw new Error('Empty PDF');

          // 1. Collect exact page dimensions quickly in batches so scrolling container never jumps
          const metaList: PdfPageMeta[] = new Array(total);
          const batchSize = 15;
          for (let start = 1; start <= total; start += batchSize) {
            if (cancelled) return;
            const batchPromises: Promise<void>[] = [];
            const end = Math.min(total, start + batchSize - 1);
            for (let p = start; p <= end; p++) {
              batchPromises.push(
                activePdfDoc.getPage(p).then((page) => {
                  const vp = page.getViewport({ scale: 1 });
                  metaList[p - 1] = {
                    pageNumber: p,
                    width: vp.width || 595,
                    height: vp.height || 842,
                  };
                  page.cleanup();
                })
              );
            }
            await Promise.all(batchPromises);
          }

          if (cancelled) return;

          const renderSinglePage = async (pageNum: number) => {
            if (cancelled || !activePdfDoc || renderedSetRef.current.has(pageNum)) return;
            renderedSetRef.current.add(pageNum);
            try {
              const page = await activePdfDoc.getPage(pageNum);
              if (cancelled) {
                page.cleanup();
                return;
              }
              const baseViewport = page.getViewport({ scale: 1 });
              // Render at crisp high resolution (~1560px width) so handwriting & zoom stay razor sharp
              const renderScale = Math.min(
                2.5,
                Math.max(1.5, 1560 / Math.max(1, baseViewport.width))
              );
              const viewport = page.getViewport({ scale: renderScale });

              const tempCanvas = document.createElement('canvas');
              tempCanvas.width = Math.round(viewport.width);
              tempCanvas.height = Math.round(viewport.height);
              const ctx = tempCanvas.getContext('2d');
              if (ctx) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
                await page.render({ canvasContext: ctx, viewport, canvas: tempCanvas }).promise;
                const imageDataUrl = tempCanvas.toDataURL('image/jpeg', 0.91);
                if (!cancelled) {
                  setPageImages((prev) =>
                    prev[pageNum] ? prev : { ...prev, [pageNum]: imageDataUrl }
                  );
                }
              }
              page.cleanup();
            } catch {
              renderedSetRef.current.delete(pageNum);
            }
          };

          // 2. Render page 1 & page 2 right away and show PDF immediately
          await renderSinglePage(1);
          if (total >= 2 && !cancelled) {
            await renderSinglePage(2);
          }
          if (cancelled) return;

          setPdfPagesMeta(metaList);
          setViewerMode('pdf');

          // 3. Background progressive render queue (prioritizes visible viewport / scroll-up pages)
          let running = false;
          const runQueue = async () => {
            if (running || cancelled) return;
            running = true;
            try {
              while (!cancelled) {
                let nextPage: number | undefined;
                while (priorityQueueRef.current.length > 0 && nextPage === undefined) {
                  const candidate = priorityQueueRef.current.shift();
                  if (candidate && !renderedSetRef.current.has(candidate)) {
                    nextPage = candidate;
                  }
                }

                if (nextPage === undefined) {
                  for (let p = 1; p <= total; p++) {
                    if (!renderedSetRef.current.has(p)) {
                      nextPage = p;
                      break;
                    }
                  }
                }

                if (nextPage === undefined) break;

                await renderSinglePage(nextPage);
                // Yield briefly between pages so scrolling and zoom stay silky smooth
                await new Promise((r) => window.setTimeout(r, 12));
              }
            } finally {
              running = false;
            }
          };

          wakeRenderLoopRef.current = () => {
            void runQueue();
          };
          void runQueue();
          return;
        } catch {
          // Try checking if a same-origin /api/media source is actually an uploaded image
          if (candidateSrc.startsWith('/api/media/') || candidateSrc.startsWith('/uploads/')) {
            try {
              const headResp = await fetch(candidateSrc, { method: 'HEAD' });
              const ctype = (headResp.headers.get('content-type') || '').toLowerCase();
              if (ctype.startsWith('image/') && !cancelled) {
                setResolvedImageSrc(candidateSrc);
                setViewerMode('image');
                return;
              }
            } catch {}
          }
          // Try next source candidate or fall back cleanly to embedded viewer
        }
      }

      if (cancelled) return;
      const embedUrl = buildEmbedFallbackUrl(rawFileSource);
      if (embedUrl) {
        setResolvedIframeSrc(embedUrl);
        setViewerMode('iframe');
        setLoadNotice('تم فتح الملف عبر العارض المدمج — استخدم شريط الأدوات للكتابة والتظليل أو وضع التصفح للتمرير');
      } else {
        setViewerMode('empty');
      }
    };

    void loadDocument();

    return () => {
      cancelled = true;
      wakeRenderLoopRef.current = null;
      if (activeLoadingTask) {
        void activeLoadingTask.destroy().catch(() => {});
      }
    };
  }, [file?.id, rawFileSource, backupFileSource, file?.fileName]);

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

  const handleCommitStroke = useCallback(
    (pageNumber: number, stroke: AnnotationStroke) => {
      if (!file) return;
      setActivePage((prev) => (prev === pageNumber ? prev : pageNumber));
      const prevMap = annotationsRef.current;
      const current = prevMap[pageNumber] || [];
      const next: PageAnnotationsMap = {
        ...prevMap,
        [pageNumber]: [...current, stroke],
      };
      persistAnnotations(next);
    },
    [file, persistAnnotations]
  );

  const handleActivatePage = useCallback((pageNumber: number) => {
    setActivePage((prev) => (prev === pageNumber ? prev : pageNumber));
  }, []);

  const currentTargetPage = viewerMode === 'pdf' ? activePage : 1;

  const handleUndo = () => {
    const prevMap = annotationsRef.current;
    const pageStrokes = prevMap[currentTargetPage] || [];
    if (pageStrokes.length === 0) return;

    const updated = pageStrokes.slice(0, -1);
    const next: PageAnnotationsMap = { ...prevMap };
    if (updated.length > 0) {
      next[currentTargetPage] = updated;
    } else {
      delete next[currentTargetPage];
    }
    persistAnnotations(next);
  };

  const handleClearCurrentPage = () => {
    const prevMap = annotationsRef.current;
    if (!prevMap[currentTargetPage]?.length) return;
    const next: PageAnnotationsMap = { ...prevMap };
    delete next[currentTargetPage];
    persistAnnotations(next);
  };

  const hasCurrentPageStrokes = (annotationsByPage[currentTargetPage] || []).length > 0;

  if (!file) return null;

  const activeDrawColor = toolMode === 'highlighter' ? highlighterColor : penColor;
  const activeWidthRatio =
    toolMode === 'highlighter'
      ? highlighterSize
      : toolMode === 'eraser'
      ? eraserSize
      : penSize;

  const sizeConfig =
    toolMode === 'eraser'
      ? {
          value: eraserSize,
          setValue: setEraserSize,
          presets: [16, 28, 44, 68],
          min: 10,
          max: 88,
          step: 6,
          title: 'حجم الممحاة',
        }
      : toolMode === 'highlighter'
      ? {
          value: highlighterSize,
          setValue: setHighlighterSize,
          presets: [14, 22, 32, 46],
          min: 10,
          max: 60,
          step: 4,
          title: 'سمك التظليل',
        }
      : {
          value: penSize,
          setValue: setPenSize,
          presets: [2, 3.4, 6, 10],
          min: 1.5,
          max: 16,
          step: 1,
          title: 'سمك القلم',
        };

  const displayTitle = file.title || file.fileName || 'عارض الملفات التفاعلي';
  const zoomPercent = Math.round(zoomScale * 100);

  return (
    <div
      ref={dialogShellRef}
      className={`fixed inset-0 z-[130] flex flex-col overflow-hidden ${
        isDarkMode ? 'bg-[#070b14] text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
    >
      {/* ================= TOP ANNOTATION & VIEWER TOOLBAR ================= */}
      <header
        className={`relative z-30 px-3 sm:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
          isDarkMode
            ? 'bg-[#0b1120]/95 border-slate-800 text-white'
            : 'bg-white/95 border-slate-200 text-slate-900 shadow-sm'
        }`}
      >
        {/* File Title & Save Status */}
        <div className="flex items-center gap-2.5 min-w-0 max-w-full sm:max-w-[260px]">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isDarkMode
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}
          >
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black truncate">{displayTitle}</h2>
            <div className={`text-[11px] font-medium flex items-center gap-1.5 tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {viewerMode === 'pdf' && pdfPagesMeta.length > 0 && (
                <>
                  <span>صفحة {activePage} / {pdfPagesMeta.length}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className={lastSavedAt ? 'text-emerald-500 font-bold' : ''}>
                {lastSavedAt ? 'تم الحفظ محلياً' : 'حفظ محلي تلقائي'}
              </span>
            </div>
          </div>
        </div>

        {/* Drawing Tools Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Scroll / Browse Mode */}
          <button
            type="button"
            onClick={() => setToolMode('scroll')}
            aria-pressed={toolMode === 'scroll'}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
              toolMode === 'scroll'
                ? isDarkMode
                  ? 'bg-slate-100 text-slate-950 border-white shadow-sm'
                  : 'bg-slate-900 text-white border-slate-900 shadow-sm'
                : isDarkMode
                ? 'bg-[#101726] border-slate-700 text-slate-300 hover:border-slate-500'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="وضع التمرير وتصفح الملف بدون رسم"
          >
            <Hand className="w-4 h-4 shrink-0" />
            <span>تصفح</span>
          </button>

          {/* Pen Tool */}
          <button
            type="button"
            onClick={() => setToolMode('pen')}
            aria-pressed={toolMode === 'pen'}
            data-preserve-colors={toolMode === 'pen' ? 'true' : undefined}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
              toolMode === 'pen'
                ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/25'
                : isDarkMode
                ? 'bg-[#101726] border-slate-700 text-slate-300 hover:border-blue-500/60'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50'
            }`}
            title="قلم كتابة"
          >
            <PenTool className="w-4 h-4 shrink-0" />
            <span>قلم</span>
          </button>

          {/* Highlighter Tool */}
          <button
            type="button"
            onClick={() => setToolMode('highlighter')}
            aria-pressed={toolMode === 'highlighter'}
            data-preserve-colors={toolMode === 'highlighter' ? 'true' : undefined}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
              toolMode === 'highlighter'
                ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-md shadow-amber-500/25'
                : isDarkMode
                ? 'bg-[#101726] border-slate-700 text-slate-300 hover:border-amber-500/60'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-amber-50'
            }`}
            title="قلم تظليل (ماركر)"
          >
            <Highlighter className="w-4 h-4 shrink-0" />
            <span>تظليل</span>
          </button>

          {/* Eraser Tool */}
          <button
            type="button"
            onClick={() => setToolMode('eraser')}
            aria-pressed={toolMode === 'eraser'}
            data-preserve-colors={toolMode === 'eraser' ? 'true' : undefined}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
              toolMode === 'eraser'
                ? 'bg-rose-600 border-rose-500 text-white shadow-md shadow-rose-600/25'
                : isDarkMode
                ? 'bg-[#101726] border-slate-700 text-slate-300 hover:border-rose-500/60'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-rose-50'
            }`}
            title="ممحاة"
          >
            <Eraser className="w-4 h-4 shrink-0" />
            <span>ممحاة</span>
          </button>

          {/* Color Palette for active Pen or Highlighter */}
          {(toolMode === 'pen' || toolMode === 'highlighter') && (
            <div
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border ${
                isDarkMode ? 'bg-[#101726] border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {(toolMode === 'pen' ? PEN_COLORS : HIGHLIGHTER_COLORS).map((c) => {
                const isSelected = activeDrawColor === c.hex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      toolMode === 'pen' ? setPenColor(c.hex) : setHighlighterColor(c.hex)
                    }
                    aria-label={c.label}
                    title={c.label}
                    className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                      isSelected ? 'scale-110 ring-2 ring-offset-1 ring-sky-400' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          )}

          {/* Pen / Highlighter / Eraser Thickness Controls */}
          {toolMode !== 'scroll' && (
            <div
              className={`flex items-center gap-1 px-1.5 py-1 rounded-xl border ${
                isDarkMode ? 'bg-[#101726] border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
              title={sizeConfig.title}
            >
              <button
                type="button"
                onClick={() =>
                  sizeConfig.setValue((v) =>
                    Math.max(sizeConfig.min, Number((v - sizeConfig.step).toFixed(1)))
                  )
                }
                disabled={sizeConfig.value <= sizeConfig.min}
                className="w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                title={`تصغير ${sizeConfig.title}`}
              >
                -
              </button>
              {sizeConfig.presets.map((preset, idx) => {
                const isActivePreset = Math.abs(sizeConfig.value - preset) < 0.6;
                const dotPx = 5 + idx * 3.5;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => sizeConfig.setValue(preset)}
                    className={`w-6 h-6 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isActivePreset
                        ? isDarkMode
                          ? 'bg-sky-500/30 text-sky-300 ring-1 ring-sky-400/60'
                          : 'bg-blue-600 text-white'
                        : isDarkMode
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-700 hover:bg-slate-200'
                    }`}
                    title={sizeConfig.title}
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
                onClick={() =>
                  sizeConfig.setValue((v) =>
                    Math.min(sizeConfig.max, Number((v + sizeConfig.step).toFixed(1)))
                  )
                }
                disabled={sizeConfig.value >= sizeConfig.max}
                className="w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                title={`تكبير ${sizeConfig.title}`}
              >
                +
              </button>
            </div>
          )}

          {/* Undo & Clear (Strictly Scoped to Current Page) */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={!hasCurrentPageStrokes}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isDarkMode
                ? 'bg-[#101726] border-slate-700 text-slate-200 hover:border-slate-500'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title={
              viewerMode === 'pdf'
                ? `تراجع عن آخر خطوة في صفحة ${currentTargetPage}`
                : 'تراجع عن آخر خطوة'
            }
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">تراجع</span>
          </button>

          <button
            type="button"
            onClick={handleClearCurrentPage}
            disabled={!hasCurrentPageStrokes}
            className={`min-h-[38px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isDarkMode
                ? 'bg-[#101726] border-slate-700 text-rose-300 hover:border-rose-500/60'
                : 'bg-slate-50 border-slate-200 text-rose-700 hover:bg-rose-50'
            }`}
            title={
              viewerMode === 'pdf'
                ? `مسح رسم صفحة ${currentTargetPage} فقط`
                : 'مسح الرسم'
            }
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">
              {viewerMode === 'pdf' ? `مسح صـ ${currentTargetPage}` : 'مسح'}
            </span>
          </button>
        </div>

        {/* Right Utility Actions: Always-Visible Zoom + External Link + Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          {(viewerMode === 'pdf' || viewerMode === 'image' || viewerMode === 'iframe') && (
            <div
              className={`flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 py-1 rounded-xl border ${
                isDarkMode ? 'bg-[#101726] border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setZoomScale((z) => clampZoom(z - ZOOM_STEP))}
                disabled={zoomScale <= MIN_ZOOM}
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="تصغير"
                aria-label="تصغير"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoomScale(1)}
                title="إعادة الحجم الطبيعي 100%"
                className="text-[11px] sm:text-xs font-bold tabular-nums px-1.5 py-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 min-w-[42px] text-center cursor-pointer"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => setZoomScale((z) => clampZoom(z + ZOOM_STEP))}
                disabled={zoomScale >= MAX_ZOOM}
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="تكبير"
                aria-label="تكبير"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          )}

          {rawFileSource && !rawFileSource.startsWith('data:') && (
            <a
              href={rawFileSource}
              target="_blank"
              rel="noopener noreferrer"
              className={`min-h-[38px] sm:min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                isDarkMode
                  ? 'bg-[#101726] border-slate-700 text-sky-300 hover:border-sky-500/60'
                  : 'bg-slate-50 border-slate-200 text-sky-700 hover:bg-sky-50'
              }`}
              title="فتح في صفحة خارجية"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>صفحة خارجية</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            data-preserve-colors="true"
            className="min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-black flex items-center gap-1.5 whitespace-nowrap shrink-0 transition shadow-sm cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>إغلاق</span>
          </button>
        </div>
      </header>

      {loadNotice && (
        <div
          className={`px-4 py-1.5 text-[11px] font-bold text-center border-b shrink-0 ${
            isDarkMode
              ? 'bg-slate-900/90 border-slate-800 text-slate-300'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          {loadNotice}
        </div>
      )}

      {/* ================= DOCUMENT STAGE + OVERLAY + WATERMARK ================= */}
      <main
        ref={mainScrollRef}
        dir="ltr"
        style={{
          WebkitOverflowScrolling: 'touch',
          overscrollBehavior: 'contain',
          overflowAnchor: 'none',
          touchAction: 'pan-x pan-y',
        }}
        className="relative flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-auto p-3 sm:p-6"
      >
        {viewerMode === 'loading' && (
          <div dir="rtl" className="h-full flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-9 h-9 animate-spin text-emerald-500" />
            <p className="text-sm font-bold">جاري تجهيز الملف داخل المنصة...</p>
          </div>
        )}

        {viewerMode === 'empty' && (
          <div dir="rtl" className="h-full flex flex-col items-center justify-center gap-3 text-center max-w-md mx-auto">
            <AlertCircle className="w-10 h-10 text-amber-500" />
            <h3 className="text-base font-extrabold">تعذر عرض هذا الملف مباشرة</h3>
            <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              قد يكون رابط الملف غير صالح أو غير متاح للعرض الداخلي.
            </p>
          </div>
        )}

        {viewerMode === 'pdf' && (
          <div className="w-max min-w-full mx-auto flex flex-col items-center gap-5 pb-14">
            {pdfPagesMeta.map((pg) => {
              const targetWidth = Math.round(basePageWidth * zoomScale);
              const renderedSrc = pageImages[pg.pageNumber];
              return (
                <div
                  key={pg.pageNumber}
                  data-page-number={pg.pageNumber}
                  ref={(el) => {
                    if (el) {
                      pageElementsRef.current.set(pg.pageNumber, el);
                    } else {
                      pageElementsRef.current.delete(pg.pageNumber);
                    }
                  }}
                  onPointerDown={() => setActivePage((prev) => (prev === pg.pageNumber ? prev : pg.pageNumber))}
                  style={{
                    width: `${targetWidth}px`,
                    aspectRatio: `${pg.width} / ${pg.height}`,
                    contain: 'layout paint',
                  }}
                  className="relative rounded-xl overflow-hidden bg-white shadow-2xl border border-slate-300/80 select-none shrink-0"
                >
                  {renderedSrc ? (
                    <img
                      src={renderedSrc}
                      alt={`${displayTitle} - صفحة ${pg.pageNumber}`}
                      draggable={false}
                      decoding="async"
                      className="w-full h-full object-fill block pointer-events-none select-none"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-slate-50 text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin text-emerald-500/70" />
                      <span className="text-xs font-bold tabular-nums">صفحة {pg.pageNumber}</span>
                    </div>
                  )}

                  <PageCanvasOverlay
                    key={`${file.id}-page-${pg.pageNumber}`}
                    pageNumber={pg.pageNumber}
                    toolMode={toolMode}
                    activeColor={activeDrawColor}
                    activeWidthRatio={activeWidthRatio}
                    strokes={annotationsByPage[pg.pageNumber] || []}
                    watermarkBg={watermarkPaperBg}
                    onActivatePage={handleActivatePage}
                    onCommitStroke={handleCommitStroke}
                  />
                  <div className="absolute bottom-2 left-3 z-20 pointer-events-none px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-bold tabular-nums">
                    {pg.pageNumber} / {pdfPagesMeta.length}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {viewerMode === 'image' && resolvedImageSrc && (
          <div className="w-max min-w-full mx-auto flex justify-center pb-14">
            <div
              style={{ width: `${Math.round(basePageWidth * zoomScale)}px` }}
              className="relative rounded-xl overflow-hidden bg-white shadow-2xl border border-slate-300/80 select-none shrink-0"
            >
              <img
                src={resolvedImageSrc}
                alt={displayTitle}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-auto block pointer-events-none select-none"
              />
              <PageCanvasOverlay
                key={`${file.id}-image`}
                pageNumber={1}
                toolMode={toolMode}
                activeColor={activeDrawColor}
                activeWidthRatio={activeWidthRatio}
                strokes={annotationsByPage[1] || []}
                watermarkBg={watermarkPaperBg}
                onActivatePage={handleActivatePage}
                onCommitStroke={handleCommitStroke}
              />
            </div>
          </div>
        )}

        {viewerMode === 'iframe' && resolvedIframeSrc && (
          <div className="w-full h-full min-h-[420px] flex justify-center">
            <div
              style={{
                width: `${Math.round(Math.min(1152, Math.max(320, stageWidth - 40)) * zoomScale)}px`,
                height: zoomScale > 1 ? `${Math.round(80 * zoomScale)}vh` : '100%',
              }}
              className="relative rounded-2xl overflow-hidden border border-slate-700/40 shadow-2xl bg-white shrink-0"
            >
              <iframe
                src={resolvedIframeSrc}
                title={displayTitle}
                className="w-full h-full border-0 block"
                allow="autoplay; fullscreen"
              />
              <PageCanvasOverlay
                key={`${file.id}-iframe`}
                pageNumber={1}
                toolMode={toolMode}
                activeColor={activeDrawColor}
                activeWidthRatio={activeWidthRatio}
                strokes={annotationsByPage[1] || []}
                watermarkBg={watermarkAdaptiveBg}
                onActivatePage={handleActivatePage}
                onCommitStroke={handleCommitStroke}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
