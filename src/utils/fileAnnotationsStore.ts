export type AnnotationTool = 'pen' | 'highlighter' | 'eraser';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
}

export interface AnnotationStroke {
  id: string;
  tool: AnnotationTool;
  color: string;
  widthRatio: number; // stroke width relative to 1000px reference width
  points: NormalizedPoint[];
}

export type PageAnnotationsMap = Record<number, AnnotationStroke[]>;

const DB_NAME = 'raad_file_annotations_db_v1';
const STORE_NAME = 'annotations';
const LS_PREFIX = 'raad_file_ann_v1_';

function getStorageKey(studentId: string, fileId: string): string {
  const safeUser = (studentId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeFile = (fileId || 'file').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${LS_PREFIX}${safeUser}_${safeFile}`;
}

function openAnnotationsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function normalizeMap(raw: unknown): PageAnnotationsMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: PageAnnotationsMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const pageNum = Number(k);
    if (!Number.isFinite(pageNum) || pageNum < 0 || !Array.isArray(v)) continue;
    const validStrokes = v.filter(
      (s): s is AnnotationStroke =>
        Boolean(s) &&
        typeof s === 'object' &&
        Array.isArray((s as AnnotationStroke).points) &&
        (s as AnnotationStroke).points.length > 0
    );
    if (validStrokes.length > 0) {
      result[pageNum] = validStrokes;
    }
  }
  return result;
}

export function loadLocalAnnotationsSync(studentId: string, fileId: string): PageAnnotationsMap {
  const key = getStorageKey(studentId, fileId);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      return normalizeMap(JSON.parse(raw));
    }
  } catch {}
  return {};
}

export async function loadLocalAnnotations(
  studentId: string,
  fileId: string
): Promise<PageAnnotationsMap> {
  const key = getStorageKey(studentId, fileId);
  const lsData = loadLocalAnnotationsSync(studentId, fileId);

  const db = await openAnnotationsDb();
  if (!db) return lsData;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const idbData = normalizeMap(req.result);
        db.close();
        if (Object.keys(idbData).length > 0) {
          resolve(idbData);
        } else {
          resolve(lsData);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(lsData);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(lsData);
    }
  });
}

export async function saveLocalAnnotations(
  studentId: string,
  fileId: string,
  data: PageAnnotationsMap
): Promise<void> {
  const key = getStorageKey(studentId, fileId);
  const cleaned = normalizeMap(data);
  const isEmpty = Object.keys(cleaned).length === 0;

  try {
    if (isEmpty) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(cleaned));
    }
  } catch {}

  const db = await openAnnotationsDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (isEmpty) {
        store.delete(key);
      } else {
        store.put(cleaned, key);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve();
    }
  });
}

export function syncCanvasBackingStore(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  cssHeight: number
): { ctx: CanvasRenderingContext2D; dpr: number } | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || cssWidth <= 0 || cssHeight <= 0) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(1, Math.round(cssWidth * dpr));
  const targetH = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  return { ctx, dpr };
}

export function renderSingleStrokeToContext(
  ctx: CanvasRenderingContext2D,
  stroke: AnnotationStroke,
  cssWidth: number,
  cssHeight: number,
  dpr = 1
): void {
  if (!stroke.points || stroke.points.length === 0 || cssWidth <= 0 || cssHeight <= 0) return;

  const scaleUnit = cssWidth / 1000;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = stroke.color || '#facc15';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke.color || '#1d4ed8';
  }

  ctx.lineWidth = Math.max(1.5, (stroke.widthRatio || 3) * scaleUnit);

  const pts = stroke.points;
  ctx.beginPath();
  const firstX = pts[0].x * cssWidth;
  const firstY = pts[0].y * cssHeight;
  ctx.moveTo(firstX, firstY);

  if (pts.length === 1) {
    ctx.lineTo(firstX + 0.01, firstY + 0.01);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = ((pts[i].x + pts[i + 1].x) * 0.5) * cssWidth;
      const midY = ((pts[i].y + pts[i + 1].y) * 0.5) * cssHeight;
      ctx.quadraticCurveTo(pts[i].x * cssWidth, pts[i].y * cssHeight, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * cssWidth, last.y * cssHeight);
  }
  ctx.stroke();
  ctx.restore();
}

export function renderStrokesToCanvas(
  canvas: HTMLCanvasElement,
  strokes: AnnotationStroke[],
  cssWidth: number,
  cssHeight: number
): void {
  const synced = syncCanvasBackingStore(canvas, cssWidth, cssHeight);
  if (!synced) return;
  const { ctx, dpr } = synced;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.restore();

  for (const stroke of strokes) {
    renderSingleStrokeToContext(ctx, stroke, cssWidth, cssHeight, dpr);
  }
}
