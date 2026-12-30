import express, { Request, Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import http from 'http';
import https from 'https';
import { Readable } from 'stream';
import { exec } from 'child_process';
import crypto from 'crypto';
import net from 'net';
import dns from 'dns/promises';
import {
  MAX_PROXY_PDF_ENTRIES,
  PROXY_PDF_TTL_MS,
  fetchExternalPdfBuffer,
  proxiedPdfMemoryCache,
} from './api/_pdfProxyCore';
import {
  syncUserEnrollmentsInDb,
} from './api/_telegramCore';
import { handleRaadAiRequest } from './api/_raadAiCore';
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  doc,
  documentId,
  limit,
  orderBy,
  startAfter,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  getCountFromServer,
  addDoc,
  enableNetwork,
  disableNetwork,
  setLogLevel
} from 'firebase/firestore';

const app = express();
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

// Ensure upload directories exist
const uploadBaseDir = path.resolve(process.cwd(), 'uploads');
const videosDir = path.join(uploadBaseDir, 'videos');
const filesDir = path.join(uploadBaseDir, 'files');
const imagesDir = path.join(uploadBaseDir, 'images');
const cachedDir = path.join(uploadBaseDir, 'cached');

[uploadBaseDir, videosDir, filesDir, imagesDir, cachedDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Clean up orphaned temporary download/ffmpeg files in cachedDir/videosDir on boot
try {
  for (const dir of [cachedDir, videosDir]) {
    for (const fname of fs.readdirSync(dir)) {
      if (fname.includes('.tmp_') || fname.includes('.opt_') || fname.endsWith('_webtmp.mp4')) {
        try {
          fs.unlinkSync(path.join(dir, fname));
        } catch {}
      }
    }
  }
} catch {}

const VIDEO_EXT_REGEX = /\.(mp4|mov|mkv|webm|avi|m4v|wmv|flv|3gp|ts|mpeg|mpg)$/i;

function isVideoFile(mimetype?: string, filename?: string): boolean {
  const mime = (mimetype || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  if (filename && VIDEO_EXT_REGEX.test(filename)) return true;
  return false;
}

function normalizeServedMimeType(mimeType?: string, filePathOrName?: string): string {
  const lowerMime = (mimeType || '').toLowerCase().trim();
  const lowerName = (filePathOrName || '').toLowerCase().trim();

  if (
    lowerName.endsWith('.mp4') ||
    lowerName.endsWith('.m4v') ||
    lowerName.endsWith('.mov') ||
    lowerMime === 'video/mp4' ||
    lowerMime === 'video/quicktime' ||
    lowerMime === 'video/x-m4v'
  ) {
    return 'video/mp4';
  }
  if (lowerName.endsWith('.webm') || lowerMime === 'video/webm') {
    return 'video/webm';
  }
  if (lowerName.endsWith('.ogv') || lowerName.endsWith('.ogg') || lowerMime === 'video/ogg') {
    return 'video/ogg';
  }
  if (lowerName.endsWith('.mkv') || lowerMime === 'video/x-matroska') {
    return 'video/x-matroska';
  }
  if (lowerName.endsWith('.pdf') || lowerMime === 'application/pdf') {
    return 'application/pdf';
  }
  if (lowerName.endsWith('.png') || lowerMime === 'image/png') {
    return 'image/png';
  }
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') || lowerMime === 'image/jpeg') {
    return 'image/jpeg';
  }
  if (lowerName.endsWith('.webp') || lowerMime === 'image/webp') {
    return 'image/webp';
  }
  if (lowerName.endsWith('.gif') || lowerMime === 'image/gif') {
    return 'image/gif';
  }
  if (lowerName.endsWith('.svg') || lowerMime === 'image/svg+xml') {
    return 'image/svg+xml';
  }

  if (
    !lowerMime ||
    lowerMime === 'application/octet-stream' ||
    lowerMime === 'binary/octet-stream'
  ) {
    if (isVideoFile('', lowerName)) return 'video/mp4';
    return 'application/octet-stream';
  }

  return mimeType || 'application/octet-stream';
}

// Configure Multer Storage with sanitized filenames
const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (isVideoFile(file.mimetype, file.originalname)) {
      cb(null, videosDir);
    } else if ((file.mimetype || '').toLowerCase().startsWith('image/')) {
      cb(null, imagesDir);
    } else {
      cb(null, filesDir);
    }
  },
  filename: (_req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const base = path
      .basename(file.originalname || 'file', path.extname(file.originalname || ''))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'media';
    cb(null, `${timestamp}_${base}${ext.toLowerCase()}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 1024 * 1024 * 1024, // 1GB max file upload
  },
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Persistent Local Media Index (avoids Firestore reads after server restarts)
const mediaIndexPath = path.join(uploadBaseDir, '.media-index.json');
const mediaMetadataCache = new Map<string, any>();

function loadLocalMediaIndex() {
  try {
    if (fs.existsSync(mediaIndexPath)) {
      const parsed = JSON.parse(fs.readFileSync(mediaIndexPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [key, val] of Object.entries(parsed)) {
          if (val && typeof val === 'object') {
            mediaMetadataCache.set(key, val);
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('[Media Index] Could not read local index:', err.message);
  }
}

function persistLocalMediaEntry(meta: any) {
  if (!meta || !meta.id) return;
  mediaMetadataCache.set(meta.id, meta);
  try {
    const obj: Record<string, any> = {};
    mediaMetadataCache.forEach((val, key) => {
      obj[key] = val;
    });
    const tmpIndexPath = `${mediaIndexPath}.tmp`;
    fs.writeFileSync(tmpIndexPath, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmpIndexPath, mediaIndexPath);
  } catch (err: any) {
    console.warn('[Media Index] Could not persist local index:', err.message);
  }
}

loadLocalMediaIndex();

// ================= SERVER FIREBASE FIRESTORE INIT =================
let telegramDb: any = null;
let firestoreQuotaBackoffUntil = 0;
let firestoreQuotaBackoffStartedAt = 0;
const FIRESTORE_QUOTA_BACKOFF_MS = 5 * 60 * 1000; // 5 minutes (1-read probe retry when quota may have reset)

function isServerQuotaLogString(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily write units') ||
    lower.includes('free daily read units') ||
    lower.includes('daily write units') ||
    lower.includes('daily read units') ||
    lower.includes('using maximum backoff delay')
  );
}

function activateServerFirestoreQuotaBackoff() {
  const firstTrigger = Date.now() >= firestoreQuotaBackoffUntil;
  firestoreQuotaBackoffStartedAt = Date.now();
  firestoreQuotaBackoffUntil = firestoreQuotaBackoffStartedAt + FIRESTORE_QUOTA_BACKOFF_MS;
  try {
    setLogLevel('silent');
  } catch {}
  if (telegramDb) {
    void disableNetwork(telegramDb).catch(() => {});
  }
  if (firstTrigger) {
    console.warn('[Server] Firestore daily quota reached; switched server Firestore helper to local cache/registry fallback.');
  }
}

if (!(globalThis as any).__raadServerFirestoreConsolePatched) {
  (globalThis as any).__raadServerFirestoreConsolePatched = true;
  const origConsoleError = console.error.bind(console);
  const origConsoleWarn = console.warn.bind(console);
  console.error = (...args: any[]) => {
    const joined = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : '')).join(' ');
    if (joined.includes('@firebase/firestore') && isServerQuotaLogString(joined)) {
      activateServerFirestoreQuotaBackoff();
      return;
    }
    origConsoleError(...args);
  };
  console.warn = (...args: any[]) => {
    const joined = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : '')).join(' ');
    if (joined.includes('@firebase/firestore') && isServerQuotaLogString(joined)) {
      activateServerFirestoreQuotaBackoff();
      return;
    }
    origConsoleWarn(...args);
  };
}

function isServerQuotaError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toLowerCase();
  const msg = String(err.message || err || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code === 'resource_exhausted' ||
    code === '8' ||
    isServerQuotaLogString(msg)
  );
}

function isServerFirestoreQuotaBackedOff(): boolean {
  if (firestoreQuotaBackoffUntil > 0 && Date.now() >= firestoreQuotaBackoffUntil) {
    firestoreQuotaBackoffUntil = 0;
    if (telegramDb) {
      void enableNetwork(telegramDb).catch(() => {});
    }
    return false;
  }
  return Date.now() < firestoreQuotaBackoffUntil;
}

function noteServerFirestoreError(err: any) {
  if (isServerQuotaError(err)) {
    activateServerFirestoreQuotaBackoff();
  }
}

function serverWithTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server_firestore_timeout')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const fbApp = initializeApp(firebaseConfig, 'serverTelegramApp');
    try {
      telegramDb = initializeFirestore(
        fbApp,
        { experimentalAutoDetectLongPolling: true },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      telegramDb = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
    }
    console.log('[Server] Firebase Firestore initialized successfully');
  }
} catch (err: any) {
  console.warn('[Server] Firebase init notice in server.ts:', err.message);
}

const insecureHttpsAgent = new https.Agent({ rejectUnauthorized: false });

// Helper to persist uploaded media chunks into Firebase Firestore (up to 20MB)
async function saveMediaToFirebase(
  mediaId: string,
  filePath: string,
  fileName: string,
  mimeType: string,
  relativeUrl: string
): Promise<boolean> {
  if (!telegramDb || isServerFirestoreQuotaBackedOff()) return false;
  try {
    const stat = fs.statSync(filePath);
    const maxFirestoreBytes = 20 * 1024 * 1024; // 20 MB limit for chunked Firestore storage
    if (stat.size > maxFirestoreBytes) {
      const meta = {
        id: mediaId,
        fileName,
        mimeType,
        size: stat.size,
        localUrl: relativeUrl,
        storedInFirestore: false,
        createdAt: new Date().toISOString(),
      };
      persistLocalMediaEntry(meta);
      await setDoc(doc(telegramDb, 'media_files', mediaId), meta);
      return false;
    }

    const buffer = fs.readFileSync(filePath);
    const chunkSize = 480 * 1024; // 480 KB raw bytes (~640 KB base64 < 1 MiB Firestore limit)
    const totalChunks = Math.ceil(buffer.length / chunkSize);

    // Upload chunks in parallel batches of 5 for high speed
    const batchSize = 5;
    for (let i = 0; i < totalChunks; i += batchSize) {
      const promises: Promise<any>[] = [];
      for (let j = i; j < Math.min(i + batchSize, totalChunks); j++) {
        const start = j * chunkSize;
        const end = Math.min(start + chunkSize, buffer.length);
        const chunkBase64 = buffer.subarray(start, end).toString('base64');
        promises.push(
          setDoc(doc(telegramDb, 'media_files', mediaId, 'chunks', String(j)), {
            index: j,
            data: chunkBase64,
          })
        );
      }
      await Promise.all(promises);
    }

    const meta = {
      id: mediaId,
      fileName,
      mimeType,
      size: stat.size,
      localUrl: relativeUrl,
      storedInFirestore: true,
      chunkSize,
      totalChunks,
      createdAt: new Date().toISOString(),
    };
    persistLocalMediaEntry(meta);
    await setDoc(doc(telegramDb, 'media_files', mediaId), meta);
    console.log(`[Media Upload] Saved "${fileName}" (${totalChunks} chunks, ${stat.size} bytes) to Firebase Firestore!`);
    return true;
  } catch (err: any) {
    console.warn('[Media Upload] Could not persist chunks to Firebase Firestore:', err.message);
    return false;
  }
}

// Helper to stream local file with HTTP 206 Byte-Range support
function streamLocalFile(localFile: string, mimeType: string, req: Request, res: Response) {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(localFile);
  } catch {
    if (!res.headersSent) res.status(404).send('File not found');
    return;
  }
  const fileSize = stat.size;
  const range = req.headers.range;
  const contentType = normalizeServedMimeType(mimeType, localFile);

  const baseHeaders: Record<string, string | number> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Content-Disposition': 'inline',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': 'public, max-age=31536000',
  };

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    let start = parts[0] ? parseInt(parts[0], 10) : 0;
    let end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (!parts[0] && parts[1]) {
      // Suffix byte-range: bytes=-N
      const suffixLen = parseInt(parts[1], 10);
      if (!isNaN(suffixLen) && suffixLen > 0) {
        start = Math.max(0, fileSize - suffixLen);
        end = fileSize - 1;
      }
    }
    end = Math.min(fileSize - 1, isNaN(end) ? fileSize - 1 : end);
    if (isNaN(start) || start < 0 || start >= fileSize || start > end) {
      res.writeHead(416, {
        'Content-Range': `bytes */${fileSize}`,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      });
      res.end();
      return;
    }
    const chunksize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunksize,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const fileStream = fs.createReadStream(localFile, { start, end });
    fileStream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    res.on('close', () => {
      if (!fileStream.destroyed) fileStream.destroy();
    });
    fileStream.pipe(res);
  } else {
    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': fileSize,
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      const fileStream = fs.createReadStream(localFile);
      fileStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      res.on('close', () => {
        if (!fileStream.destroyed) fileStream.destroy();
      });
      fileStream.pipe(res);
    }
  }
}

// Direct byte-range streaming for /uploads/:subfolder/:filename + static fallback (never falls through to SPA HTML)
app.options('/uploads/:subfolder/:filename', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  res.status(204).end();
});

app.get('/uploads/:subfolder/:filename', (req: Request, res: Response) => {
  const rawSub = Array.isArray(req.params.subfolder) ? req.params.subfolder[0] : req.params.subfolder;
  const rawName = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
  const allowedSubfolders = new Set(['videos', 'images', 'files', 'cached']);
  if (!rawSub || !rawName || !allowedSubfolders.has(rawSub)) {
    res.status(404).send('Not found');
    return;
  }
  const safeName = path.basename(rawName);
  const targetFile = path.join(uploadBaseDir, rawSub, safeName);
  if (fs.existsSync(targetFile) && fs.statSync(targetFile).isFile()) {
    streamLocalFile(targetFile, normalizeServedMimeType('', targetFile), req, res);
    return;
  }
  res.status(404).send('Uploaded file not found');
});

app.use(
  '/uploads',
  express.static(uploadBaseDir, {
    setHeaders: (res, filePath) => {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', normalizeServedMimeType('', filePath));
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  })
);

function execCommand(cmd: string, timeoutMs = 300000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    exec(cmd, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function prepareWebPlayableVideo(
  inputPath: string
): Promise<{ filePath: string; filename: string; mimeType: string }> {
  const dir = path.dirname(inputPath);
  const baseNoExt = path.basename(inputPath, path.extname(inputPath));
  const targetMp4Path = path.join(dir, `${baseNoExt}.mp4`);
  const tmpOutPath = path.join(dir, `${baseNoExt}_webtmp.mp4`);

  let vCodec = '';
  let pixFmt = '';
  let aCodec = '';
  let hasAudio = false;

  const probe = await execCommand(
    `ffprobe -v error -show_entries stream=codec_type,codec_name,pix_fmt -of json "${inputPath}"`,
    30000
  );
  if (probe.ok && probe.stdout) {
    try {
      const info = JSON.parse(probe.stdout);
      const streams = Array.isArray(info.streams) ? info.streams : [];
      const vStream = streams.find((s: any) => s.codec_type === 'video');
      const aStream = streams.find((s: any) => s.codec_type === 'audio');
      if (vStream) {
        vCodec = String(vStream.codec_name || '').toLowerCase();
        pixFmt = String(vStream.pix_fmt || '').toLowerCase();
      }
      if (aStream) {
        hasAudio = true;
        aCodec = String(aStream.codec_name || '').toLowerCase();
      }
    } catch {}
  }

  const isWebH264 = vCodec === 'h264' && (!pixFmt || pixFmt === 'yuv420p' || pixFmt === 'yuvj420p');
  const isWebAudio = !hasAudio || aCodec === 'aac' || aCodec === 'mp3';

  let converted = false;

  if (isWebH264) {
    const fastCmd = isWebAudio
      ? `ffmpeg -y -i "${inputPath}" -c copy -movflags +faststart "${tmpOutPath}"`
      : `ffmpeg -y -i "${inputPath}" -c:v copy -c:a aac -b:a 128k -ac 2 -movflags +faststart "${tmpOutPath}"`;
    const res = await execCommand(fastCmd, 180000);
    if (res.ok && fs.existsSync(tmpOutPath) && fs.statSync(tmpOutPath).size > 1024) {
      converted = true;
    } else {
      try { if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath); } catch {}
    }
  }

  // Universal fallback / transcode (HEVC/H.265, 10-bit, yuv444p, MKV, AVI, MOV, WebM, odd screen sizes)
  if (!converted) {
    const transcodeCmd = `ffmpeg -y -i "${inputPath}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -profile:v main -level 4.1 -c:a aac -b:a 128k -ac 2 -movflags +faststart "${tmpOutPath}"`;
    const res = await execCommand(transcodeCmd, 600000);
    if (res.ok && fs.existsSync(tmpOutPath) && fs.statSync(tmpOutPath).size > 1024) {
      converted = true;
    } else {
      console.warn('[Video Transcode] Full transcode notice:', res.stderr?.slice(-400));
      try { if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath); } catch {}
    }
  }

  if (converted && fs.existsSync(tmpOutPath)) {
    try {
      if (fs.existsSync(inputPath) && inputPath !== tmpOutPath) {
        fs.unlinkSync(inputPath);
      }
      fs.renameSync(tmpOutPath, targetMp4Path);
      return {
        filePath: targetMp4Path,
        filename: path.basename(targetMp4Path),
        mimeType: 'video/mp4',
      };
    } catch {}
  }

  return {
    filePath: inputPath,
    filename: path.basename(inputPath),
    mimeType: normalizeServedMimeType('', inputPath),
  };
}

// 1. Direct Upload Endpoint for Admin (Videos, PDFs, Exam Files, Images)
app.post('/api/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, error: 'لم يتم استلام أي ملف' });
      return;
    }

    const file = req.file;
    const isVideo = isVideoFile(file.mimetype, file.originalname);
    const isImage = !isVideo && (file.mimetype || '').toLowerCase().startsWith('image/');
    const subfolder = isVideo ? 'videos' : isImage ? 'images' : 'files';

    let finalFilePath = file.path;
    let finalDiskFilename = file.filename;
    let finalMimeType = normalizeServedMimeType(file.mimetype, file.originalname);

    // Transcode/optimize any uploaded video into web-universal H.264 + AAC +faststart MP4
    if (isVideo) {
      const prepared = await prepareWebPlayableVideo(file.path);
      finalFilePath = prepared.filePath;
      finalDiskFilename = prepared.filename;
      finalMimeType = prepared.mimeType || 'video/mp4';
    }

    const relativeUrl = `/uploads/${subfolder}/${finalDiskFilename}`;
    const updatedSize = fs.existsSync(finalFilePath) ? fs.statSync(finalFilePath).size : file.size;
    const sizeMb = (updatedSize / (1024 * 1024)).toFixed(2);
    const mediaId = `med_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

    const skipFirebase =
      req.query.skipFirebase === '1' ||
      req.query.skipFirebase === 'true' ||
      req.headers['x-skip-firebase'] === '1';

    // Always index locally BEFORE Firebase attempt so quota exhaustion never breaks local playback
    persistLocalMediaEntry({
      id: mediaId,
      fileName: file.originalname,
      mimeType: finalMimeType,
      size: updatedSize,
      localUrl: relativeUrl,
      storedInFirestore: false,
      createdAt: new Date().toISOString(),
    });

    // Persist file into Firebase Firestore unless skipFirebase is explicitly requested (e.g. exam cropped images)
    const savedInFirebase = skipFirebase
      ? false
      : await saveMediaToFirebase(
          mediaId,
          finalFilePath,
          file.originalname,
          finalMimeType,
          relativeUrl
        );

    const finalPlayUrl = savedInFirebase ? `/api/media/${mediaId}` : relativeUrl;

    res.json({
      success: true,
      url: finalPlayUrl,
      localUrl: relativeUrl,
      mediaId,
      savedInFirebase,
      fileName: file.originalname,
      fileSize: `${sizeMb} MB`,
      mimeType: finalMimeType,
    });
  } catch (err: any) {
    console.error('Upload Error:', err);
    res.status(500).json({ success: false, error: err.message || 'حدث خطأ أثناء رفع الملف' });
  }
});

// 1.1 Zero-Firestore Bulk Exam Cropped Images Upload (saves directly to disk /uploads/images/ to preserve Firebase quota)
app.options('/api/upload-exam-images', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.status(204).end();
});

app.post('/api/upload-exam-images', (req: Request, res: Response) => {
  upload.array('files', 100)(req, res, (multerErr: any) => {
    if (multerErr) {
      console.error('Bulk Exam Image Multer Error:', multerErr);
      res.status(400).json({
        success: false,
        error: multerErr?.message || 'تعذر استقبال ملفات الصور',
      });
      return;
    }

    try {
      const uploadedFiles = Array.isArray(req.files) ? req.files : [];
      if (uploadedFiles.length === 0) {
        res.status(400).json({ success: false, error: 'لم يتم استلام أي صور' });
        return;
      }

      const items = uploadedFiles.map((file) => {
        const relativeUrl = `/uploads/images/${file.filename}`;
        return {
          url: relativeUrl,
          fileName: file.originalname,
          size: file.size,
        };
      });

      res.json({
        success: true,
        urls: items.map((i) => i.url),
        items,
        savedFirebaseOps: items.length * 2,
      });
    } catch (err: any) {
      console.error('Bulk Exam Image Upload Error:', err);
      res.status(500).json({ success: false, error: err.message || 'حدث خطأ أثناء رفع صور الاختبار' });
    }
  });
});

// 1.2 Pure JSON Zero-Firestore Exam Cropped Images Upload (bypasses multipart proxies if blocked)
app.post('/api/upload-exam-images-json', (req: Request, res: Response) => {
  try {
    const images = Array.isArray(req.body?.images) ? req.body.images : [];
    if (images.length === 0) {
      res.status(400).json({ success: false, error: 'لم يتم استلام أي صور' });
      return;
    }

    const urls: string[] = [];
    const stamp = Date.now();

    for (let i = 0; i < images.length; i++) {
      const item = images[i];
      const dataUrl = typeof item?.dataUrl === 'string' ? item.dataUrl : '';
      const match = /^data:image\/(webp|jpeg|jpg|png);base64,(.+)$/i.exec(dataUrl);
      if (!match) {
        res.status(400).json({ success: false, error: 'صيغة الصورة غير صالحة' });
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      const safeFilename = `${stamp}_pdfq_${i}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const targetPath = path.join(imagesDir, safeFilename);
      fs.writeFileSync(targetPath, buffer);
      urls.push(`/uploads/images/${safeFilename}`);
    }

    res.json({
      success: true,
      urls,
      savedFirebaseOps: urls.length * 2,
    });
  } catch (err: any) {
    console.error('JSON Exam Image Upload Error:', err);
    res.status(500).json({ success: false, error: err.message || 'حدث خطأ أثناء حفظ صور الاختبار' });
  }
});

// Track active disk cache jobs so simultaneous byte-range requests don't re-read Firestore chunks
const inFlightFirestoreDiskCaches = new Map<string, Promise<string | null>>();

function getCachedMediaDiskPath(meta: any): string {
  const mime = normalizeServedMimeType(meta?.mimeType, meta?.fileName);
  const ext = mime === 'video/webm' ? '.webm' : mime === 'video/ogg' ? '.ogv' : '.mp4';
  return path.join(cachedDir, `${meta.id}${ext}`);
}

async function cacheFirestoreMediaToDisk(meta: any): Promise<string | null> {
  if (!meta?.id || !meta?.totalChunks || !telegramDb) return null;
  const targetPath = getCachedMediaDiskPath(meta);
  if (fs.existsSync(targetPath)) {
    try {
      if (fs.statSync(targetPath).size >= Math.min(1024, meta.size || 1024)) {
        return targetPath;
      }
    } catch {}
  }

  const existing = inFlightFirestoreDiskCaches.get(meta.id);
  if (existing) return existing;

  const job = (async (): Promise<string | null> => {
    const tmpPath = `${targetPath}.tmp_${Date.now()}`;
    try {
      const fd = fs.openSync(tmpPath, 'w');
      try {
        const batchSize = 6;
        for (let i = 0; i < meta.totalChunks; i += batchSize) {
          const indices = [];
          for (let j = i; j < Math.min(i + batchSize, meta.totalChunks); j++) {
            indices.push(j);
          }
          const snaps = await Promise.all(
            indices.map((idx) => getDoc(doc(telegramDb, 'media_files', meta.id, 'chunks', String(idx))))
          );
          for (const snap of snaps) {
            if (!snap.exists()) {
              throw new Error('Missing chunk');
            }
            const buf = Buffer.from(snap.data().data, 'base64');
            fs.writeSync(fd, buf);
          }
        }
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmpPath, targetPath);
      const localUrl = `/uploads/cached/${path.basename(targetPath)}`;
      persistLocalMediaEntry({
        ...meta,
        mimeType: normalizeServedMimeType(meta.mimeType, targetPath),
        localUrl,
      });
      return targetPath;
    } catch (err: any) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      console.warn(`[Media Cache] Could not cache ${meta.id} to disk:`, err.message);
      return null;
    } finally {
      inFlightFirestoreDiskCaches.delete(meta.id);
    }
  })();

  inFlightFirestoreDiskCaches.set(meta.id, job);
  return job;
}

// Helper to stream media metadata/chunks stored in Firebase Firestore
async function streamMediaDocFromFirestore(meta: any, req: Request, res: Response) {
  // Prefer local cached disk file whenever available (0 Firestore chunk reads & full range support)
  const diskTarget = getCachedMediaDiskPath(meta);
  if (fs.existsSync(diskTarget) && fs.statSync(diskTarget).size > 0) {
    streamLocalFile(diskTarget, normalizeServedMimeType(meta.mimeType, diskTarget), req, res);
    return;
  }

  // Trigger background disk cache so subsequent seeks/plays use SSD instead of Firestore reads
  void cacheFirestoreMediaToDisk(meta);

  const totalSize: number = meta.size;
  const chunkSize: number = meta.chunkSize;
  const mimeType: string = normalizeServedMimeType(meta.mimeType, meta.fileName);
  const range = req.headers.range;

  let start = 0;
  let end = totalSize - 1;
  let statusCode = 200;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    start = parts[0] ? parseInt(parts[0], 10) : 0;
    end = parts[1] ? Math.min(totalSize - 1, parseInt(parts[1], 10)) : totalSize - 1;
    if (isNaN(start) || start < 0 || start >= totalSize || start > end) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
        'Access-Control-Allow-Origin': '*',
      });
      res.end();
      return;
    }
    statusCode = 206;
  }

  const headers: Record<string, string | number> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': mimeType,
    'Content-Disposition': 'inline',
    'Content-Length': end - start + 1,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': 'public, max-age=31536000',
  };
  if (statusCode === 206) {
    headers['Content-Range'] = `bytes ${start}-${end}/${totalSize}`;
  }

  res.writeHead(statusCode, headers);

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const startChunk = Math.floor(start / chunkSize);
  const endChunk = Math.floor(end / chunkSize);

  let aborted = false;
  res.on('close', () => {
    aborted = true;
  });

  for (let cIdx = startChunk; cIdx <= endChunk; cIdx++) {
    if (aborted) break;
    const chunkSnap = await getDoc(doc(telegramDb, 'media_files', meta.id, 'chunks', String(cIdx)));
    if (!chunkSnap.exists()) {
      res.end();
      return;
    }
    const buf = Buffer.from(chunkSnap.data().data, 'base64');
    const chunkByteStart = cIdx * chunkSize;
    const sliceStart = Math.max(0, start - chunkByteStart);
    const sliceEnd = Math.min(buf.length, end - chunkByteStart + 1);
    const outSlice = buf.subarray(sliceStart, sliceEnd);

    const ok = res.write(outSlice);
    if (!ok) {
      await new Promise<void>((resolve) => res.once('drain', resolve));
    }
  }
  if (!res.writableEnded) res.end();
}

// 1.5 Stream Media Stored in Firebase Firestore (with Local Disk Cache + HTTP 206 Range Support)
app.options('/api/media/:mediaId', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  res.status(204).end();
});

app.get('/api/media/:mediaId', async (req: Request, res: Response) => {
  try {
    const rawMediaId = req.params.mediaId;
    const mediaId = Array.isArray(rawMediaId) ? rawMediaId[0] : rawMediaId;
    if (!mediaId) {
      res.status(400).send('Missing mediaId');
      return;
    }

    // 0-read fast path: check cached/local file directly on disk by mediaId
    for (const ext of ['.mp4', '.webm', '.ogv']) {
      const cachedDirect = path.join(cachedDir, `${mediaId}${ext}`);
      if (fs.existsSync(cachedDirect) && fs.statSync(cachedDirect).size > 0) {
        streamLocalFile(cachedDirect, normalizeServedMimeType('', cachedDirect), req, res);
        return;
      }
    }

    let meta = mediaMetadataCache.get(mediaId);
    const missingTs = missingMediaCache.get(mediaId);
    const isNegativelyCached = Boolean(missingTs && Date.now() - missingTs < MISSING_MEDIA_TTL_MS);
    if (!meta && !isNegativelyCached && telegramDb) {
      try {
        const snap = await getDoc(doc(telegramDb, 'media_files', mediaId));
        if (snap.exists()) {
          meta = snap.data();
          persistLocalMediaEntry(meta);
        } else {
          missingMediaCache.set(mediaId, Date.now());
        }
      } catch (fsErr: any) {
        console.warn(`[Media Lookup] Firestore lookup warning for ${mediaId}:`, fsErr.message);
      }
    }

    if (!meta) {
      res.status(404).send('Media not found');
      return;
    }

    // Fast path: check if file exists on local disk cache
    if (meta.localUrl && meta.localUrl.startsWith('/uploads/')) {
      const localRel = meta.localUrl.replace(/^\/uploads\//, '');
      const localFile = path.join(uploadBaseDir, localRel);
      if (fs.existsSync(localFile) && fs.statSync(localFile).isFile()) {
        streamLocalFile(localFile, normalizeServedMimeType(meta.mimeType, localFile), req, res);
        return;
      }
    }

    // Read chunks directly from Firebase Firestore
    if (!meta.storedInFirestore || !telegramDb) {
      res.status(404).send('Media file data unavailable');
      return;
    }

    await streamMediaDocFromFirestore(meta, req, res);
  } catch (err: any) {
    console.error('[Firebase Media Stream Error]:', err);
    if (!res.headersSent) {
      res.status(500).send('Error streaming Firebase media');
    }
  }
});

// Helper for streaming external HTTP/HTTPS URLs with full redirect following & expired-SSL tolerance
function normalizeExternalVideoUrl(rawUrl: string): string {
  let clean = rawUrl.trim();
  if (clean.includes('dropbox.com')) {
    clean = clean.replace(/[?&]dl=0/, '?raw=1');
    if (!clean.includes('raw=1') && !clean.includes('dl=1')) {
      clean += clean.includes('?') ? '&raw=1' : '?raw=1';
    }
  }
  return clean;
}

function isNormalAbortError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || '').toUpperCase();
  return (
    msg === 'aborted' ||
    msg.includes('aborted') ||
    code === 'ECONNRESET' ||
    code === 'ERR_STREAM_PREMATURE_CLOSE' ||
    code === 'EPIPE'
  );
}

function detectVideoFormat(rawUrl: string, upstreamContentType = ''): { ext: string; mimeType: string; isMp4Muxable: boolean } {
  let pathname = rawUrl.toLowerCase();
  try {
    pathname = new URL(rawUrl).pathname.toLowerCase();
  } catch {}
  const cType = upstreamContentType.toLowerCase();

  if (pathname.endsWith('.webm') || cType.includes('video/webm')) {
    return { ext: '.webm', mimeType: 'video/webm', isMp4Muxable: false };
  }
  if (pathname.endsWith('.ogv') || pathname.endsWith('.ogg') || cType.includes('video/ogg')) {
    return { ext: '.ogv', mimeType: 'video/ogg', isMp4Muxable: false };
  }
  if (pathname.endsWith('.mkv') || cType.includes('x-matroska')) {
    return { ext: '.mkv', mimeType: 'video/x-matroska', isMp4Muxable: true };
  }
  if (pathname.endsWith('.mov') || cType.includes('video/quicktime')) {
    return { ext: '.mov', mimeType: 'video/mp4', isMp4Muxable: true };
  }
  if (pathname.endsWith('.m4v') || cType.includes('video/x-m4v')) {
    return { ext: '.mp4', mimeType: 'video/mp4', isMp4Muxable: true };
  }
  return { ext: '.mp4', mimeType: 'video/mp4', isMp4Muxable: true };
}

function streamExternalUrl(
  rawUrl: string,
  req: Request,
  res: Response,
  redirectCount = 0,
  ignoreRange = false,
  retryAttempt = 0
) {
  if (res.writableEnded || res.destroyed) return;

  if (redirectCount > 10) {
    if (!res.headersSent) res.status(502).send('Too many redirects');
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    if (!res.headersSent) res.status(400).send('Invalid URL');
    return;
  }

  const isHttps = parsedUrl.protocol === 'https:';
  const clientLib = isHttps ? https : http;

  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: '*/*',
    'Accept-Encoding': 'identity',
  };

  if (req.headers.range && !ignoreRange) {
    headers['Range'] = req.headers.range;
  }

  let clientAborted = false;
  let activeUpstreamRes: http.IncomingMessage | null = null;

  const options: https.RequestOptions = {
    hostname: parsedUrl.hostname,
    port: parsedUrl.port || (isHttps ? 443 : 80),
    path: parsedUrl.pathname + parsedUrl.search,
    method: req.method === 'HEAD' ? 'HEAD' : 'GET',
    headers,
    timeout: 30000,
    ...(isHttps ? { agent: insecureHttpsAgent, rejectUnauthorized: false } : {}),
  };

  const cleanupCloseListener = () => {
    res.off('close', onClientClose);
  };

  const upstreamReq = clientLib.request(options, (upstreamRes) => {
    activeUpstreamRes = upstreamRes;
    const status = upstreamRes.statusCode || 200;

    if (clientAborted || res.destroyed) {
      cleanupCloseListener();
      upstreamRes.destroy();
      return;
    }

    // Follow 301/302/303/307/308 redirects
    if ([301, 302, 303, 307, 308].includes(status) && upstreamRes.headers.location) {
      cleanupCloseListener();
      upstreamRes.resume();
      const nextUrl = new URL(upstreamRes.headers.location, parsedUrl).toString();
      streamExternalUrl(nextUrl, req, res, redirectCount + 1, ignoreRange, retryAttempt);
      return;
    }

    // Handle 416 Range Not Satisfiable by retrying without Range header
    if (status === 416 && req.headers.range && !ignoreRange) {
      cleanupCloseListener();
      upstreamRes.resume();
      streamExternalUrl(rawUrl, req, res, redirectCount, true, retryAttempt);
      return;
    }

    // Retry once on transient upstream 5xx / 429 before headers are sent
    if ([429, 500, 502, 503, 504].includes(status) && retryAttempt < 1) {
      cleanupCloseListener();
      upstreamRes.resume();
      setTimeout(() => {
        streamExternalUrl(rawUrl, req, res, redirectCount, ignoreRange, retryAttempt + 1);
      }, 350);
      return;
    }

    const upstreamContentType = (upstreamRes.headers['content-type'] || '').toLowerCase();
    if (upstreamContentType.includes('text/html') || status >= 400) {
      cleanupCloseListener();
      upstreamRes.resume();
      if (!res.headersSent) {
        res.status(status >= 400 ? status : 502).send('Upstream returned non-media response');
      }
      return;
    }

    const detected = detectVideoFormat(rawUrl, upstreamContentType);
    let finalContentType = upstreamRes.headers['content-type'] || detected.mimeType;
    if (
      !upstreamContentType ||
      upstreamContentType === 'application/octet-stream' ||
      upstreamContentType === 'binary/octet-stream' ||
      upstreamContentType === 'video/quicktime'
    ) {
      finalContentType = detected.mimeType;
    }

    const responseHeaders: Record<string, string | string[]> = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Accept-Ranges': upstreamRes.headers['accept-ranges'] || 'bytes',
      'Content-Type': finalContentType,
    };

    if (upstreamRes.headers['content-range']) {
      responseHeaders['Content-Range'] = upstreamRes.headers['content-range'];
    }
    const upstreamLen = upstreamRes.headers['content-length'];
    if (upstreamLen && !(req.method === 'HEAD' && upstreamLen === '0')) {
      responseHeaders['Content-Length'] = upstreamLen;
    }

    if (!res.headersSent) {
      res.writeHead(status, responseHeaders);
    }

    if (req.method === 'HEAD') {
      cleanupCloseListener();
      upstreamRes.destroy();
      if (!res.writableEnded) res.end();
      return;
    }

    upstreamRes.on('error', (err) => {
      cleanupCloseListener();
      if (!clientAborted && !isNormalAbortError(err)) {
        console.warn('[Stream Proxy] Upstream stream error:', err.message);
      }
      if (!res.writableEnded) res.end();
    });

    upstreamRes.on('end', () => {
      cleanupCloseListener();
    });

    upstreamRes.pipe(res);
  });

  function onClientClose() {
    if (!res.writableFinished) {
      clientAborted = true;
      if (activeUpstreamRes && !activeUpstreamRes.destroyed) {
        activeUpstreamRes.unpipe(res);
        activeUpstreamRes.destroy();
      }
      if (!upstreamReq.destroyed) {
        upstreamReq.destroy();
      }
    }
  }

  res.on('close', onClientClose);

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('Upstream timeout'));
  });

  upstreamReq.on('error', (err) => {
    cleanupCloseListener();
    if (clientAborted || isNormalAbortError(err)) {
      if (!res.writableEnded) res.end();
      return;
    }
    if (!res.headersSent && retryAttempt < 1) {
      setTimeout(() => {
        streamExternalUrl(rawUrl, req, res, redirectCount, ignoreRange, retryAttempt + 1);
      }, 350);
      return;
    }
    console.error('[Stream Proxy] Request error for', rawUrl, ':', err.message);
    if (!res.headersSent) {
      res.status(502).send(`Error streaming media: ${err.message}`);
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  upstreamReq.end();
}

// External video caching + ffmpeg +faststart + Firebase persistence helpers
const validatedExternalCacheFiles = new Set<string>();

async function isValidPlayableVideoFile(filePath: string): Promise<boolean> {
  if (!fs.existsSync(filePath)) return false;
  try {
    if (fs.statSync(filePath).size < 1024) return false;
  } catch {
    return false;
  }
  const probe = await execCommand(
    `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 "${filePath}"`,
    15000
  );
  return probe.ok && probe.stdout.trim().length > 0;
}

function getExternalCacheKey(cleanUrl: string): string {
  return 'ext_' + crypto.createHash('sha256').update(cleanUrl).digest('hex').slice(0, 24);
}

async function findCachedExternalVideo(
  cacheKey: string
): Promise<{ filePath: string; mimeType: string; ext: string } | null> {
  const candidates: Array<{ ext: string; mimeType: string }> = [
    { ext: '.mp4', mimeType: 'video/mp4' },
    { ext: '.webm', mimeType: 'video/webm' },
    { ext: '.ogv', mimeType: 'video/ogg' },
    { ext: '.mkv', mimeType: 'video/x-matroska' },
  ];
  for (const c of candidates) {
    const p = path.join(cachedDir, `${cacheKey}${c.ext}`);
    if (fs.existsSync(p)) {
      try {
        if (fs.statSync(p).size <= 1024) {
          fs.unlinkSync(p);
          continue;
        }
        if (validatedExternalCacheFiles.has(p)) {
          return { filePath: p, mimeType: c.mimeType, ext: c.ext };
        }
        const valid = await isValidPlayableVideoFile(p);
        if (valid) {
          validatedExternalCacheFiles.add(p);
          return { filePath: p, mimeType: c.mimeType, ext: c.ext };
        }
        console.warn(`[Mirror Cache] Evicting corrupted cached video: ${p}`);
        fs.unlinkSync(p);
      } catch {}
    }
  }
  return null;
}

const inFlightMirrors = new Map<
  string,
  Promise<{ cachedFile?: string; cachedUrl?: string; mediaId?: string; savedInFirebase?: boolean }>
>();

function downloadExternalVideoToFile(
  rawUrl: string,
  destPath: string,
  redirectCount = 0
): Promise<{ ok: boolean; mimeType: string }> {
  return new Promise((resolve) => {
    if (redirectCount > 10) {
      resolve({ ok: false, mimeType: '' });
      return;
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      resolve({ ok: false, mimeType: '' });
      return;
    }

    let settled = false;
    const finish = (ok: boolean, mimeType = '') => {
      if (settled) return;
      settled = true;
      if (!ok) {
        try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
      }
      resolve({ ok, mimeType });
    };

    const isHttps = parsedUrl.protocol === 'https:';
    const clientLib = isHttps ? https : http;
    const req = clientLib.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: '*/*',
        },
        timeout: 300000,
        ...(isHttps ? { agent: insecureHttpsAgent, rejectUnauthorized: false } : {}),
      },
      (resp) => {
        const status = resp.statusCode || 200;
        if ([301, 302, 303, 307, 308].includes(status) && resp.headers.location) {
          resp.resume();
          const nextUrl = new URL(resp.headers.location, parsedUrl).toString();
          settled = true;
          downloadExternalVideoToFile(nextUrl, destPath, redirectCount + 1).then(resolve);
          return;
        }
        const cType = (resp.headers['content-type'] || '').toLowerCase();
        if (status >= 400 || cType.includes('text/html')) {
          resp.resume();
          finish(false, cType);
          return;
        }
        const contentLen = parseInt(resp.headers['content-length'] || '0', 10);
        // Cap server background mirroring at 512MB to support larger lessons safely
        if (contentLen > 512 * 1024 * 1024) {
          resp.resume();
          finish(false, cType);
          return;
        }

        const outStream = fs.createWriteStream(destPath);
        let writtenBytes = 0;
        let streamAborted = false;

        resp.on('aborted', () => {
          streamAborted = true;
          outStream.destroy();
          finish(false, cType);
        });
        resp.on('data', (chunk: Buffer) => {
          writtenBytes += chunk.length;
          if (writtenBytes > 512 * 1024 * 1024) {
            streamAborted = true;
            resp.destroy();
            outStream.destroy();
            finish(false, cType);
          }
        });
        resp.on('error', () => {
          streamAborted = true;
          outStream.destroy();
          finish(false, cType);
        });
        outStream.on('finish', () => {
          const isComplete =
            !streamAborted &&
            resp.complete !== false &&
            (contentLen <= 0 || writtenBytes >= contentLen);
          finish(isComplete, cType || 'video/mp4');
        });
        outStream.on('error', () => {
          finish(false, cType);
        });
        resp.pipe(outStream);
      }
    );

    req.on('timeout', () => {
      req.destroy();
      finish(false, '');
    });
    req.on('error', () => {
      finish(false, '');
    });
    req.end();
  });
}

function mirrorAndOptimizeExternalUrl(
  rawUrl: string
): Promise<{ cachedFile?: string; cachedUrl?: string; mediaId?: string; savedInFirebase?: boolean }> {
  const cleanUrl = normalizeExternalVideoUrl(rawUrl);
  const cacheKey = getExternalCacheKey(cleanUrl);

  const existing = inFlightMirrors.get(cacheKey);
  if (existing) return existing;

  const job = (async () => {
    const alreadyCached = await findCachedExternalVideo(cacheKey);
    if (alreadyCached) {
      const cachedMeta = mediaMetadataCache.get(cacheKey);
      return {
        cachedFile: alreadyCached.filePath,
        cachedUrl: `/uploads/cached/${cacheKey}${alreadyCached.ext}`,
        mediaId: cacheKey,
        savedInFirebase: Boolean(cachedMeta?.storedInFirestore),
      };
    }

    const preDetected = detectVideoFormat(cleanUrl);
    const rawExt = preDetected.ext || '.mp4';
    const tmpPath = path.join(cachedDir, `${cacheKey}.tmp_${Date.now()}${rawExt}`);
    try {
      const dl = await downloadExternalVideoToFile(cleanUrl, tmpPath);
      if (!dl.ok || !fs.existsSync(tmpPath)) {
        return {};
      }
      const stat = fs.statSync(tmpPath);
      if (stat.size < 1024) {
        try { fs.unlinkSync(tmpPath); } catch {}
        return {};
      }
      // Verify file is not an HTML error document
      const fd = fs.openSync(tmpPath, 'r');
      const headBuf = Buffer.alloc(64);
      fs.readSync(fd, headBuf, 0, 64, 0);
      fs.closeSync(fd);
      const headText = headBuf.toString('utf8').trimStart().toLowerCase();
      if (headText.startsWith('<!doctype') || headText.startsWith('<html') || headText.startsWith('<head')) {
        try { fs.unlinkSync(tmpPath); } catch {}
        return {};
      }

      // Normalize/transcode to universal web-playable H.264/AAC +faststart MP4
      const prepared = await prepareWebPlayableVideo(tmpPath);
      const valid = await isValidPlayableVideoFile(prepared.filePath);
      if (!valid) {
        try { if (fs.existsSync(prepared.filePath)) fs.unlinkSync(prepared.filePath); } catch {}
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
        console.warn(`[Mirror Cache] Discarding invalid video download for ${cleanUrl}`);
        return {};
      }

      const finalExt = path.extname(prepared.filePath) || '.mp4';
      const finalMime = prepared.mimeType || 'video/mp4';
      const finalPath = path.join(cachedDir, `${cacheKey}${finalExt}`);
      if (prepared.filePath !== finalPath) {
        fs.renameSync(prepared.filePath, finalPath);
      }
      validatedExternalCacheFiles.add(finalPath);

      const relativeUrl = `/uploads/cached/${cacheKey}${finalExt}`;
      const finalStat = fs.statSync(finalPath);
      persistLocalMediaEntry({
        id: cacheKey,
        fileName: `${cacheKey}${finalExt}`,
        mimeType: finalMime,
        size: finalStat.size,
        localUrl: relativeUrl,
        storedInFirestore: false,
        createdAt: new Date().toISOString(),
      });

      const savedInFirebase = await saveMediaToFirebase(
        cacheKey,
        finalPath,
        `${cacheKey}${finalExt}`,
        finalMime,
        relativeUrl
      );

      console.log(`[Mirror Cache] Ready "${cacheKey}${finalExt}" (Firebase=${savedInFirebase}) for ${cleanUrl}`);
      return { cachedFile: finalPath, cachedUrl: relativeUrl, mediaId: cacheKey, savedInFirebase };
    } catch {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      return {};
    } finally {
      inFlightMirrors.delete(cacheKey);
    }
  })();

  inFlightMirrors.set(cacheKey, job);
  return job;
}

// 1.8 Mirror & Optimize Direct External Video URL into Fast Cache + Firebase Firestore
app.post('/api/mirror-video', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl || (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://'))) {
      res.json({ success: true, playUrl: rawUrl, savedInFirebase: false, skipped: true });
      return;
    }

    const lower = rawUrl.toLowerCase();
    // Skip YouTube / Google Drive / Vimeo iframe links
    if (
      lower.includes('youtube.com') ||
      lower.includes('youtu.be') ||
      lower.includes('drive.google.com') ||
      lower.includes('vimeo.com')
    ) {
      res.json({ success: true, playUrl: rawUrl, savedInFirebase: false, skipped: true });
      return;
    }

    const cleanUrl = normalizeExternalVideoUrl(rawUrl);
    const mirrorPromise = mirrorAndOptimizeExternalUrl(cleanUrl);
    const result = await Promise.race([
      mirrorPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
    ]);

    if (result && result.mediaId) {
      res.json({
        success: true,
        savedInFirebase: Boolean(result.savedInFirebase),
        playUrl: result.savedInFirebase ? `/api/media/${result.mediaId}` : cleanUrl,
        cachedLocalUrl: result.cachedUrl || `/uploads/cached/${result.mediaId}.mp4`,
        originalUrl: cleanUrl,
      });
      return;
    }

    // Large video continues caching + faststart optimization in background
    mirrorPromise.catch(() => {});
    res.json({
      success: true,
      savedInFirebase: false,
      backgroundCaching: true,
      playUrl: cleanUrl,
      originalUrl: cleanUrl,
    });
  } catch (err: any) {
    res.json({
      success: true,
      savedInFirebase: false,
      playUrl: String(req.body?.url || ''),
    });
  }
});

// 2. High-Performance Stream Proxy Route
// Supports Byte-Ranges (HTTP 206) for ANY external or local video URL (including Catbox .mp4, .mov, .webm, .mkv)
// Uses +faststart local disk cache or Firebase Firestore chunks if cached, otherwise streams directly & caches in background
app.options('/api/stream', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
  res.status(204).end();
});

app.get('/api/stream', async (req: Request, res: Response) => {
  const targetUrl = req.query.url as string;
  if (!targetUrl) {
    res.status(400).send('Missing url parameter');
    return;
  }

  // If local upload path
  if (targetUrl.startsWith('/uploads/')) {
    const localRel = targetUrl.replace(/^\/uploads\//, '');
    const localFile = path.join(uploadBaseDir, localRel);
    if (fs.existsSync(localFile)) {
      const detected = detectVideoFormat(localFile);
      streamLocalFile(localFile, detected.mimeType, req, res);
      return;
    }
    res.status(404).send('Local file not found');
    return;
  }

  const normalizedUrl = normalizeExternalVideoUrl(targetUrl);
  const cacheKey = getExternalCacheKey(normalizedUrl);

  // 1. Instant SSD +faststart stream if already cached (validates integrity first)
  const cachedEntry = await findCachedExternalVideo(cacheKey);
  if (cachedEntry) {
    streamLocalFile(cachedEntry.filePath, cachedEntry.mimeType, req, res);
    return;
  }

  // 2. Check Firebase Firestore chunks if previously mirrored (with negative cache to avoid repeated Range request reads)
  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    try {
      let meta = mediaMetadataCache.get(cacheKey);
      const missingTs = missingMediaCache.get(cacheKey);
      const isNegativelyCached = Boolean(missingTs && Date.now() - missingTs < MISSING_MEDIA_TTL_MS);
      if (!meta && !isNegativelyCached) {
        const snap = await serverWithTimeout(getDoc(doc(telegramDb, 'media_files', cacheKey)), 2500);
        if (snap.exists()) {
          meta = snap.data();
          mediaMetadataCache.set(cacheKey, meta);
        } else {
          missingMediaCache.set(cacheKey, Date.now());
        }
      }
      if (meta && meta.storedInFirestore) {
        await streamMediaDocFromFirestore(meta, req, res);
        return;
      }
    } catch (err) {
      noteServerFirestoreError(err);
    }
  }

  // 3. Kick off background mirror + faststart optimization while streaming live immediately
  mirrorAndOptimizeExternalUrl(normalizedUrl).catch(() => {});
  streamExternalUrl(normalizedUrl, req, res);
});

// ================= TELEGRAM WIDGET & LOCAL USER CACHE =================

const missingMediaCache = new Map<string, number>();
const MISSING_MEDIA_TTL_MS = 10 * 60 * 1000; // 10 minutes
let cachedBotToken: string | null = process.env.TELEGRAM_BOT_TOKEN || null;
let lastBotTokenLookupAt = 0;
const BOT_TOKEN_NEGATIVE_TTL_MS = 5 * 60 * 1000;

// Persistent Local Telegram User Cache (keeps Telegram login seamless without repeated Firestore reads)
const telegramUsersCachePath = path.join(uploadBaseDir, '.telegram-users-cache.json');
const telegramUsersCache = new Map<string, any>();

// Persistent Student Lifecycle Registry (tracks normal deletes & permanent bans across quota exhaustion/restarts)
const SERVER_BAN_FRESH_START_CUTOFF_MS = Date.parse('2026-12-08T15:53:00.000Z');

interface ServerBannedAccountMeta {
  key: string;
  userId?: string;
  name?: string;
  email?: string;
  telegramId?: string;
  banType: 'permanent_ban' | 'individual_block' | 'status_ban';
  reason?: string;
  bannedAt: string;
  keptConfirmedAt?: string;
  keptBannedAfterReset?: boolean;
}

interface StudentLifecycleRegistry {
  permanentBans: {
    emails: Record<string, number>;
    telegramIds: Record<string, number>;
    userIds: Record<string, number>;
  };
  normalDeletes: {
    emails: Record<string, number>;
    telegramIds: Record<string, number>;
    userIds: Record<string, number>;
  };
  banResetV1Done?: boolean;
  banResetV1At?: number;
  bannedAccountsMeta?: Record<string, ServerBannedAccountMeta>;
}

const studentLifecyclePath = path.join(uploadBaseDir, '.student-lifecycle.json');
const studentLifecycleRegistry: StudentLifecycleRegistry = {
  permanentBans: { emails: {}, telegramIds: {}, userIds: {} },
  normalDeletes: { emails: {}, telegramIds: {}, userIds: {} },
  banResetV1Done: false,
  banResetV1At: 0,
  bannedAccountsMeta: {},
};

function normalizeLifecycleEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

function normalizeLifecycleTelegramId(telegramId?: string | number | null): string {
  return telegramId !== undefined && telegramId !== null ? String(telegramId).trim() : '';
}

function normalizeLifecycleUserId(userId?: string | null): string {
  return String(userId || '').trim();
}

function buildServerBannedAccountKey(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): string {
  const tgId = normalizeLifecycleTelegramId(params.telegramId);
  if (tgId) return `tg:${tgId}`;
  const cleanEmail = normalizeLifecycleEmail(params.email);
  if (cleanEmail) return `email:${cleanEmail}`;
  const uid = normalizeLifecycleUserId(params.userId);
  if (uid) return `uid:${uid}`;
  return '';
}

function parseIsoMs(iso?: unknown): number {
  if (typeof iso === 'number' && Number.isFinite(iso)) return iso;
  if (typeof iso !== 'string' || !iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isServerBanStatusString(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim().toLowerCase();
  return (
    s === 'banned' ||
    s === 'blocked' ||
    s === 'suspended' ||
    s === 'locked' ||
    s === 'permanently_banned'
  );
}

function isServerBanDocEffectiveAfterReset(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  if (data.keptBannedAfterReset === true) return true;
  const cutoff = Math.max(
    SERVER_BAN_FRESH_START_CUTOFF_MS,
    Number(studentLifecycleRegistry.banResetV1At || 0)
  );
  const ts = Math.max(parseIsoMs(data.bannedAt), parseIsoMs(data.deletedAt));
  return ts >= cutoff;
}

function clearLegacyBanFieldsOnServerStudent(st: any): boolean {
  if (!st || typeof st !== 'object') return false;
  let changed = false;
  if (st.isIndividuallyBlocked) {
    st.isIndividuallyBlocked = false;
    changed = true;
  }
  if (st.blockedReason !== undefined && st.blockedReason !== null) {
    delete st.blockedReason;
    changed = true;
  }
  if (st.blockedCustomMessage) {
    st.blockedCustomMessage = '';
    changed = true;
  }
  if (st.isDeleted) {
    st.isDeleted = false;
    changed = true;
  }
  if (st.deletedAt) {
    delete st.deletedAt;
    changed = true;
  }
  if (st.blockedAt) {
    delete st.blockedAt;
    changed = true;
  }
  if (st.keptBannedAfterReset) {
    delete st.keptBannedAfterReset;
    changed = true;
  }
  for (const field of ['banned', 'blocked', 'suspended', 'locked', 'isBanned', 'isBlocked']) {
    if (st[field]) {
      delete st[field];
      changed = true;
    }
  }
  if (isServerBanStatusString(st.status)) {
    st.status = 'active';
    changed = true;
  }
  if (isServerBanStatusString(st.accountStatus)) {
    st.accountStatus = 'active';
    changed = true;
  }
  return changed;
}

function loadStudentLifecycleRegistry() {
  try {
    if (fs.existsSync(studentLifecyclePath)) {
      const parsed = JSON.parse(fs.readFileSync(studentLifecyclePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        if (parsed.permanentBans) {
          Object.assign(studentLifecycleRegistry.permanentBans.emails, parsed.permanentBans.emails || {});
          Object.assign(studentLifecycleRegistry.permanentBans.telegramIds, parsed.permanentBans.telegramIds || {});
          Object.assign(studentLifecycleRegistry.permanentBans.userIds, parsed.permanentBans.userIds || {});
        }
        if (parsed.normalDeletes) {
          Object.assign(studentLifecycleRegistry.normalDeletes.emails, parsed.normalDeletes.emails || {});
          Object.assign(studentLifecycleRegistry.normalDeletes.telegramIds, parsed.normalDeletes.telegramIds || {});
          Object.assign(studentLifecycleRegistry.normalDeletes.userIds, parsed.normalDeletes.userIds || {});
        }
        if (parsed.banResetV1Done === true) {
          studentLifecycleRegistry.banResetV1Done = true;
        }
        if (typeof parsed.banResetV1At === 'number' && Number.isFinite(parsed.banResetV1At)) {
          studentLifecycleRegistry.banResetV1At = parsed.banResetV1At;
        }
        if (parsed.bannedAccountsMeta && typeof parsed.bannedAccountsMeta === 'object') {
          studentLifecycleRegistry.bannedAccountsMeta = parsed.bannedAccountsMeta;
        }
      }
    }
  } catch (err: any) {
    console.warn('[Lifecycle Registry] Could not read registry:', err.message);
  }
}

function saveStudentLifecycleRegistry() {
  try {
    const tmpPath = `${studentLifecyclePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(studentLifecycleRegistry), 'utf8');
    fs.renameSync(tmpPath, studentLifecyclePath);
  } catch (err: any) {
    console.warn('[Lifecycle Registry] Could not save registry:', err.message);
  }
}

function checkStudentLifecycleStatus(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): { status: 'ok' | 'permanently_banned' | 'normal_deleted'; deletedAt?: number } {
  const uid = normalizeLifecycleUserId(params.userId);
  const email = normalizeLifecycleEmail(params.email);
  const tgId = normalizeLifecycleTelegramId(params.telegramId);

  if (
    (uid && studentLifecycleRegistry.permanentBans.userIds[uid]) ||
    (email && studentLifecycleRegistry.permanentBans.emails[email]) ||
    (tgId && studentLifecycleRegistry.permanentBans.telegramIds[tgId])
  ) {
    return { status: 'permanently_banned' };
  }

  let deletedAt = 0;
  if (uid && studentLifecycleRegistry.normalDeletes.userIds[uid]) {
    deletedAt = Math.max(deletedAt, studentLifecycleRegistry.normalDeletes.userIds[uid]);
  }
  if (email && studentLifecycleRegistry.normalDeletes.emails[email]) {
    deletedAt = Math.max(deletedAt, studentLifecycleRegistry.normalDeletes.emails[email]);
  }
  if (tgId && studentLifecycleRegistry.normalDeletes.telegramIds[tgId]) {
    deletedAt = Math.max(deletedAt, studentLifecycleRegistry.normalDeletes.telegramIds[tgId]);
  }

  if (deletedAt > 0) {
    return { status: 'normal_deleted', deletedAt };
  }
  return { status: 'ok' };
}

loadStudentLifecycleRegistry();

function purgeTelegramUserFromServerCache(telegramId?: string | number | null, userId?: string | null): boolean {
  const tgIdStr = normalizeLifecycleTelegramId(telegramId);
  const targetUserId = normalizeLifecycleUserId(userId);
  let changed = false;

  if (tgIdStr && telegramUsersCache.has(tgIdStr)) {
    telegramUsersCache.delete(tgIdStr);
    changed = true;
  }

  if (targetUserId) {
    for (const [k, val] of telegramUsersCache.entries()) {
      if (val && val.id === targetUserId) {
        telegramUsersCache.delete(k);
        changed = true;
      }
    }
  }

  if (changed) {
    try {
      const obj: Record<string, any> = {};
      telegramUsersCache.forEach((val, k) => {
        obj[k] = val;
      });
      const tmpPath = `${telegramUsersCachePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmpPath, telegramUsersCachePath);
    } catch (err: any) {
      console.warn('[Telegram Cache] Could not update cache after purge:', err.message);
    }
  }
  return changed;
}

function loadLocalTelegramUsersCache() {
  try {
    if (fs.existsSync(telegramUsersCachePath)) {
      const parsed = JSON.parse(fs.readFileSync(telegramUsersCachePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object') {
            telegramUsersCache.set(String(k), v);
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('[Telegram Cache] Could not load local cache:', err.message);
  }
}

function sanitizeServerStudentForStorage(raw: any): any {
  if (!raw || typeof raw !== 'object') return raw;
  const copy = { ...raw };
  if (copy.isIndividuallyBlocked === false || copy.blockedReason === null) {
    delete copy.blockedReason;
  }
  if (copy.isIndividuallyBlocked === false || copy.blockedAt === null) {
    delete copy.blockedAt;
  }
  if (copy.pausedAt === null) {
    delete copy.pausedAt;
  }
  if (copy.certificateIssued === null) {
    delete copy.certificateIssued;
  }
  return copy;
}

function persistTelegramUserEntry(
  user: any,
  options: { fromAdmin?: boolean; replaceEnrollments?: boolean } = {}
) {
  if (!user || !user.telegramId) return;
  const key = String(user.telegramId).trim();
  if (!key) return;
  const cleanUser = sanitizeServerStudentForStorage(user);
  telegramUsersCache.set(key, cleanUser);
  try {
    const obj: Record<string, any> = {};
    telegramUsersCache.forEach((val, k) => {
      obj[k] = val;
    });
    const tmpPath = `${telegramUsersCachePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmpPath, telegramUsersCachePath);
  } catch (err: any) {
    console.warn('[Telegram Cache] Could not persist local cache:', err.message);
  }
  if (!cleanUser.isDeleted) {
    upsertStudentInServerDirectory(cleanUser, options);
  }
}

loadLocalTelegramUsersCache();

// Persistent Shared Students Directory (tracks all Email, Google, and Telegram logins across browsers even during Firestore quota limits)
const studentsDirectoryFilePath = path.join(uploadBaseDir, 'students_directory.json');
const studentsSyncMetaFilePath = path.join(uploadBaseDir, '.students_sync_meta.json');
const studentsDirectoryCache = new Map<string, any>();
let studentsDirectoryVersion = Date.now();
let lastServerFirestoreUsersCount: number | null = null;
let lastServerFirestoreSyncedCount: number | null = null;
let lastServerFirestoreCountCheckAt = 0;
let inFlightServerFirestoreSync: Promise<void> | null = null;
const studentsDirectorySseClients = new Set<Response>();

function loadServerStudentsSyncMeta() {
  try {
    if (fs.existsSync(studentsSyncMetaFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(studentsSyncMetaFilePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.lastSyncedCount === 'number' && parsed.lastSyncedCount >= 0) {
          lastServerFirestoreSyncedCount = parsed.lastSyncedCount;
        }
        if (typeof parsed.lastUsersCount === 'number' && parsed.lastUsersCount >= 0) {
          lastServerFirestoreUsersCount = parsed.lastUsersCount;
        }
      }
    }
  } catch {}
}

function saveServerStudentsSyncMeta() {
  try {
    const tmpPath = `${studentsSyncMetaFilePath}.tmp`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({
        lastSyncedCount: lastServerFirestoreSyncedCount,
        lastUsersCount: lastServerFirestoreUsersCount,
        updatedAt: Date.now(),
      }),
      'utf8'
    );
    fs.renameSync(tmpPath, studentsSyncMetaFilePath);
  } catch {}
}

loadServerStudentsSyncMeta();

function broadcastStudentsDirectoryUpdate(reason = 'update') {
  studentsDirectoryVersion = Date.now();
  if (studentsDirectorySseClients.size === 0) return;
  const activeCount = getCombinedActiveStudentsDirectory().length;
  const payload = JSON.stringify({
    type: 'updated',
    reason,
    count: activeCount,
    version: studentsDirectoryVersion,
    firestoreCount: lastServerFirestoreUsersCount,
  });
  studentsDirectorySseClients.forEach((clientRes) => {
    try {
      clientRes.write(`data: ${payload}\n\n`);
    } catch {
      studentsDirectorySseClients.delete(clientRes);
    }
  });
}

function isStudentActiveOnServer(st: any): boolean {
  if (!st || typeof st !== 'object' || !st.id) return false;
  if (
    st.isDeleted &&
    isServerBanDocEffectiveAfterReset({
      deletedAt: st.deletedAt,
      keptBannedAfterReset: st.keptBannedAfterReset,
    })
  ) {
    return false;
  }
  const lifecycle = checkStudentLifecycleStatus({
    userId: String(st.id),
    email: st.email ? String(st.email) : undefined,
    telegramId: st.telegramId !== undefined && st.telegramId !== null ? String(st.telegramId) : undefined,
  });
  if (lifecycle.status === 'permanently_banned') return false;
  if (
    lifecycle.status === 'normal_deleted' &&
    parseIsoMs(st.createdAt) <= (lifecycle.deletedAt || 0)
  ) {
    return false;
  }
  return true;
}

function loadServerStudentsDirectory() {
  try {
    if (fs.existsSync(studentsDirectoryFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(studentsDirectoryFilePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const list = Array.isArray(parsed) ? parsed : Object.values(parsed);
        for (const st of list) {
          if (isStudentActiveOnServer(st)) {
            studentsDirectoryCache.set(String(st.id), st);
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('[Students Directory] Could not read directory:', err.message);
  }
}

function saveServerStudentsDirectory() {
  try {
    const obj: Record<string, any> = {};
    studentsDirectoryCache.forEach((val, k) => {
      obj[k] = val;
    });
    const tmpPath = `${studentsDirectoryFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmpPath, studentsDirectoryFilePath);
  } catch (err: any) {
    console.warn('[Students Directory] Could not persist directory:', err.message);
  }
}

function normalizeServerCourseIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(
      ids
        .filter((cid): cid is string => typeof cid === 'string')
        .map((cid) => cid.trim())
        .filter(Boolean)
    )
  );
}

function upsertStudentInServerDirectory(
  rawStudentInput: any,
  options: { fromAdmin?: boolean; replaceEnrollments?: boolean; deferDiskSave?: boolean } = {}
): boolean {
  const rawStudent = sanitizeServerStudentForStorage(rawStudentInput);
  if (!isStudentActiveOnServer(rawStudent)) return false;
  const { fromAdmin = false, replaceEnrollments = false, deferDiskSave = false } = options;

  let targetId = String(rawStudent.id).trim();
  const tgId = rawStudent.telegramId !== undefined && rawStudent.telegramId !== null
    ? String(rawStudent.telegramId).trim()
    : '';
  const cleanEmail = typeof rawStudent.email === 'string' ? rawStudent.email.trim().toLowerCase() : '';

  let existing = studentsDirectoryCache.get(targetId);

  // Deduplicate tg_ fallback IDs against real Firestore IDs for same Telegram/email account
  if (!existing && (tgId || cleanEmail)) {
    for (const [k, cand] of studentsDirectoryCache.entries()) {
      const candTg = cand?.telegramId !== undefined && cand?.telegramId !== null ? String(cand.telegramId).trim() : '';
      const candEmail = typeof cand?.email === 'string' ? cand.email.trim().toLowerCase() : '';
      if ((tgId && candTg && tgId === candTg) || (cleanEmail && candEmail && cleanEmail === candEmail && !cleanEmail.endsWith('@telegram.user'))) {
        if (targetId.startsWith('tg_') && !k.startsWith('tg_')) {
          targetId = k;
          existing = cand;
        } else if (!targetId.startsWith('tg_') && k.startsWith('tg_')) {
          existing = cand;
          studentsDirectoryCache.delete(k);
        } else {
          existing = cand;
          if (k !== targetId) {
            studentsDirectoryCache.delete(k);
          }
        }
        break;
      }
    }
  }

  const incomingAdminEnrollMs = parseIsoMs(rawStudent.adminEnrolledUpdatedAt);
  const existingAdminEnrollMs = parseIsoMs(existing?.adminEnrolledUpdatedAt);
  const incomingCoursesOverride =
    (fromAdmin && replaceEnrollments) ||
    (incomingAdminEnrollMs > 0 && incomingAdminEnrollMs > existingAdminEnrollMs);

  const mergedCourses = incomingCoursesOverride
    ? normalizeServerCourseIds(rawStudent.enrolledCourseIds)
    : fromAdmin && existing
    ? normalizeServerCourseIds(
        Array.isArray(rawStudent.enrolledCourseIds)
          ? rawStudent.enrolledCourseIds
          : existing.enrolledCourseIds
      )
    : normalizeServerCourseIds([
        ...(existing?.enrolledCourseIds || []),
        ...(rawStudent.enrolledCourseIds || []),
      ]);

  const mergedStudent = sanitizeServerStudentForStorage(
    existing
      ? fromAdmin
        ? {
            ...existing,
            ...rawStudent,
            id: targetId,
            enrolledCourseIds: mergedCourses,
          }
        : {
            ...rawStudent,
            ...existing,
            id: targetId,
            name: rawStudent.name || existing.name,
            email: rawStudent.email || existing.email,
            photoUrl: rawStudent.photoUrl || existing.photoUrl,
            telegramUsername: rawStudent.telegramUsername || existing.telegramUsername,
            lastLoginAt: rawStudent.lastLoginAt || existing.lastLoginAt || new Date().toISOString(),
            enrolledCourseIds: mergedCourses,
          }
      : {
          ...rawStudent,
          id: targetId,
          enrolledCourseIds: mergedCourses,
        }
  );

  if (fromAdmin && mergedStudent.isIndividuallyBlocked === false) {
    delete mergedStudent.blockedReason;
    delete mergedStudent.blockedAt;
    mergedStudent.blockedCustomMessage = '';
    mergedStudent.keptBannedAfterReset = false;
  }

  studentsDirectoryCache.set(targetId, mergedStudent);
  if (fromAdmin && tgId && telegramUsersCache.has(tgId) && !deferDiskSave) {
    telegramUsersCache.set(tgId, mergedStudent);
    try {
      const tgObj: Record<string, any> = {};
      telegramUsersCache.forEach((val, k) => {
        tgObj[k] = val;
      });
      const tmpTgPath = `${telegramUsersCachePath}.tmp`;
      fs.writeFileSync(tmpTgPath, JSON.stringify(tgObj), 'utf8');
      fs.renameSync(tmpTgPath, telegramUsersCachePath);
    } catch {}
  }

  if (!existing && typeof lastServerFirestoreUsersCount === 'number' && !deferDiskSave) {
    lastServerFirestoreUsersCount = Math.max(
      lastServerFirestoreUsersCount + 1,
      getCombinedActiveStudentsDirectory().length
    );
    saveServerStudentsSyncMeta();
  }
  if (!deferDiskSave) {
    saveServerStudentsDirectory();
    broadcastStudentsDirectoryUpdate('upsert');
  }
  return true;
}

function purgeStudentFromServerDirectory(params: {
  userId?: string | null;
  email?: string | null;
  telegramId?: string | number | null;
}): boolean {
  const uid = normalizeLifecycleUserId(params.userId);
  const cleanEmail = normalizeLifecycleEmail(params.email);
  const tgId = normalizeLifecycleTelegramId(params.telegramId);
  let changed = false;

  for (const [k, st] of studentsDirectoryCache.entries()) {
    const stTg = st?.telegramId !== undefined && st?.telegramId !== null ? String(st.telegramId).trim() : '';
    const stEmail = typeof st?.email === 'string' ? st.email.trim().toLowerCase() : '';
    if (
      (uid && (k === uid || st?.id === uid)) ||
      (cleanEmail && stEmail === cleanEmail) ||
      (tgId && stTg === tgId)
    ) {
      studentsDirectoryCache.delete(k);
      changed = true;
    }
  }

  if (changed) {
    const remainingCount = getCombinedActiveStudentsDirectory().length;
    if (typeof lastServerFirestoreUsersCount === 'number') {
      lastServerFirestoreUsersCount = Math.min(lastServerFirestoreUsersCount, remainingCount);
    }
    if (typeof lastServerFirestoreSyncedCount === 'number') {
      lastServerFirestoreSyncedCount = Math.min(lastServerFirestoreSyncedCount, remainingCount);
    }
    saveServerStudentsSyncMeta();
    saveServerStudentsDirectory();
    broadcastStudentsDirectoryUpdate('purge');
  }
  return changed;
}

function getCombinedActiveStudentsDirectory(): any[] {
  const byId = new Map<string, any>();

  const consider = (st: any) => {
    if (!isStudentActiveOnServer(st)) return;
    const idStr = String(st.id).trim();
    const prev = byId.get(idStr);
    if (!prev) {
      byId.set(idStr, {
        ...st,
        enrolledCourseIds: normalizeServerCourseIds(st.enrolledCourseIds),
      });
    } else {
      byId.set(idStr, {
        ...prev,
        ...st,
        enrolledCourseIds: normalizeServerCourseIds([
          ...(prev.enrolledCourseIds || []),
          ...(st.enrolledCourseIds || []),
        ]),
      });
    }
  };

  telegramUsersCache.forEach((st) => consider(st));
  studentsDirectoryCache.forEach((st) => consider(st));

  const list = Array.from(byId.values());
  list.sort((a, b) => parseIsoMs(b.createdAt) - parseIsoMs(a.createdAt));
  return list;
}

loadServerStudentsDirectory();

function applyServerLegacyBanResetOnce() {
  if (studentLifecycleRegistry.banResetV1Done) return;

  studentLifecycleRegistry.permanentBans = { emails: {}, telegramIds: {}, userIds: {} };
  studentLifecycleRegistry.bannedAccountsMeta = {};

  let tgCacheChanged = false;
  telegramUsersCache.forEach((st) => {
    if (clearLegacyBanFieldsOnServerStudent(st)) {
      tgCacheChanged = true;
    }
  });
  if (tgCacheChanged) {
    try {
      const obj: Record<string, any> = {};
      telegramUsersCache.forEach((val, k) => {
        obj[k] = val;
      });
      const tmpPath = `${telegramUsersCachePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
      fs.renameSync(tmpPath, telegramUsersCachePath);
    } catch (err: any) {
      console.warn('[Ban Reset] Could not persist cleaned Telegram cache:', err.message);
    }
  }

  let dirChanged = false;
  studentsDirectoryCache.forEach((st) => {
    if (clearLegacyBanFieldsOnServerStudent(st)) {
      dirChanged = true;
    }
  });
  if (dirChanged) {
    saveServerStudentsDirectory();
  }

  studentLifecycleRegistry.banResetV1Done = true;
  studentLifecycleRegistry.banResetV1At = Date.now();
  saveStudentLifecycleRegistry();
  console.log('[Ban Reset] Legacy pre-reset bans & locks cleared on server for fresh start.');
}

applyServerLegacyBanResetOnce();

/**
 * Quota-saving count-first sync:
 * Costs ONLY 1 Firestore read unit via `getCountFromServer(collection('users'))` on checks.
 * Only reads user documents (`getDocs`) if the count actually changed or server directory is empty.
 */
let lastServerFirestoreQuotaBlocked = false;

async function syncServerStudentsFromFirestoreByCount(forceFull = false): Promise<void> {
  if (!telegramDb || isServerFirestoreQuotaBackedOff()) {
    if (isServerFirestoreQuotaBackedOff()) {
      lastServerFirestoreQuotaBlocked = true;
    }
    return;
  }
  const now = Date.now();
  if (!forceFull && now - lastServerFirestoreCountCheckAt < 45_000) {
    return;
  }
  if (inFlightServerFirestoreSync) {
    return inFlightServerFirestoreSync;
  }

  inFlightServerFirestoreSync = (async () => {
    lastServerFirestoreCountCheckAt = Date.now();
    try {
      const countSnap = await serverWithTimeout(
        getCountFromServer(collection(telegramDb, 'users')),
        2500
      );
      lastServerFirestoreQuotaBlocked = false;
      const firestoreCount = Number(countSnap?.data()?.count ?? 0);
      const prevUsersCount = lastServerFirestoreUsersCount;
      lastServerFirestoreUsersCount = firestoreCount;

      const needsFullSync =
        forceFull ||
        lastServerFirestoreSyncedCount === null ||
        firestoreCount !== lastServerFirestoreSyncedCount ||
        (firestoreCount > 0 && studentsDirectoryCache.size === 0);

      if (!needsFullSync) {
        if (prevUsersCount !== firestoreCount) {
          saveServerStudentsSyncMeta();
        }
        return;
      }

      if (prevUsersCount !== firestoreCount) {
        saveServerStudentsSyncMeta();
      }

      const allRemoteDocs: Array<{ id: string; data: any }> = [];
      const seenPageIds = new Set<string>();
      const PAGE_SIZE = 100;
      let lastDoc: any = null;
      for (let page = 0; page < 40; page++) {
        const pageQ = lastDoc
          ? query(collection(telegramDb, 'users'), orderBy(documentId()), startAfter(lastDoc), limit(PAGE_SIZE))
          : query(collection(telegramDb, 'users'), orderBy(documentId()), limit(PAGE_SIZE));
        const pageSnap = await serverWithTimeout(getDocs(pageQ), 6000);
        if (!pageSnap || pageSnap.empty) break;
        pageSnap.forEach((d: any) => {
          if (!seenPageIds.has(d.id)) {
            seenPageIds.add(d.id);
            allRemoteDocs.push({ id: d.id, data: d.data() || {} });
          }
        });
        if (pageSnap.docs.length < PAGE_SIZE) break;
        lastDoc = pageSnap.docs[pageSnap.docs.length - 1];
      }
      if (allRemoteDocs.length === 0 && firestoreCount > 0) return;

      const remoteIds = new Set<string>();
      let anyUpdated = false;
      allRemoteDocs.forEach((item) => {
        const raw = { id: item.id, ...item.data };
        if (
          raw.isDeleted &&
          !isServerBanDocEffectiveAfterReset({
            deletedAt: raw.deletedAt,
            keptBannedAfterReset: raw.keptBannedAfterReset,
          })
        ) {
          clearLegacyBanFieldsOnServerStudent(raw);
        }
        if (isStudentActiveOnServer(raw)) {
          remoteIds.add(item.id);
          if (upsertStudentInServerDirectory(raw, { fromAdmin: true, deferDiskSave: true })) {
            anyUpdated = true;
          }
        }
      });

      // Prune stale non-fallback IDs that were deleted directly from Firestore
      for (const [k] of studentsDirectoryCache.entries()) {
        if (!k.startsWith('tg_') && !remoteIds.has(k)) {
          studentsDirectoryCache.delete(k);
          anyUpdated = true;
        }
      }

      lastServerFirestoreSyncedCount = firestoreCount;
      saveServerStudentsSyncMeta();
      if (anyUpdated) {
        saveServerStudentsDirectory();
        broadcastStudentsDirectoryUpdate('firestore_count_sync');
      }
      console.log(
        `[Students Sync] Synchronized directory from Firestore (count=${firestoreCount}, active=${getCombinedActiveStudentsDirectory().length}).`
      );
    } catch (err) {
      if (isServerQuotaError(err)) {
        lastServerFirestoreQuotaBlocked = true;
      }
      noteServerFirestoreError(err);
    } finally {
      inFlightServerFirestoreSync = null;
    }
  })();

  return inFlightServerFirestoreSync;
}

// Non-blocking bootstrap sync 1s after server startup so uploads/students_directory.json stays accurate
setTimeout(() => {
  void syncServerStudentsFromFirestoreByCount(false);
}, 1000);

function collectServerBannedAccounts(): ServerBannedAccountMeta[] {
  const byKey = new Map<string, ServerBannedAccountMeta>();

  const upsert = (entry: ServerBannedAccountMeta) => {
    const key =
      entry.key ||
      buildServerBannedAccountKey({
        userId: entry.userId,
        email: entry.email,
        telegramId: entry.telegramId,
      });
    if (!key) return;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...entry, key });
      return;
    }
    byKey.set(key, {
      ...prev,
      ...entry,
      key,
      name: entry.name || prev.name,
      email: entry.email || prev.email,
      telegramId: entry.telegramId || prev.telegramId,
      userId: entry.userId || prev.userId,
      reason: entry.reason || prev.reason,
      keptConfirmedAt: entry.keptConfirmedAt || prev.keptConfirmedAt,
      keptBannedAfterReset: Boolean(prev.keptBannedAfterReset || entry.keptBannedAfterReset),
      banType:
        prev.banType === 'permanent_ban' || entry.banType === 'permanent_ban'
          ? 'permanent_ban'
          : entry.banType || prev.banType,
    });
  };

  Object.values(studentLifecycleRegistry.bannedAccountsMeta || {}).forEach((meta) => {
    if (meta) upsert(meta);
  });

  Object.entries(studentLifecycleRegistry.permanentBans.emails || {}).forEach(([email, ts]) => {
    upsert({
      key: `email:${email}`,
      email,
      banType: 'permanent_ban',
      reason: 'حظر دائم على الحساب',
      bannedAt: new Date(ts).toISOString(),
    });
  });

  Object.entries(studentLifecycleRegistry.permanentBans.telegramIds || {}).forEach(([tgId, ts]) => {
    upsert({
      key: `tg:${tgId}`,
      telegramId: tgId,
      banType: 'permanent_ban',
      reason: 'حظر دائم على حساب تليجرام',
      bannedAt: new Date(ts).toISOString(),
    });
  });

  Object.entries(studentLifecycleRegistry.permanentBans.userIds || {}).forEach(([uid, ts]) => {
    upsert({
      key: `uid:${uid}`,
      userId: uid,
      banType: 'permanent_ban',
      reason: 'حظر دائم على الحساب',
      bannedAt: new Date(ts).toISOString(),
    });
  });

  const scanStudent = (st: any) => {
    if (!st || !st.id) return;
    const hasBan = Boolean(
      st.isIndividuallyBlocked ||
        st.isDeleted ||
        st.banned ||
        st.blocked ||
        st.suspended ||
        st.locked ||
        isServerBanStatusString(st.status)
    );
    if (!hasBan) return;
    const blockedAtMs = parseIsoMs(st.blockedAt);
    const deletedAtMs = parseIsoMs(st.deletedAt);
    const isEffective =
      st.keptBannedAfterReset === true ||
      blockedAtMs >= SERVER_BAN_FRESH_START_CUTOFF_MS ||
      deletedAtMs >= SERVER_BAN_FRESH_START_CUTOFF_MS ||
      (st.isIndividuallyBlocked === true && blockedAtMs === 0);
    if (!isEffective) return;

    const key = buildServerBannedAccountKey({
      userId: st.id,
      email: st.email,
      telegramId: st.telegramId,
    });
    upsert({
      key,
      userId: String(st.id),
      name: st.name ? String(st.name) : undefined,
      email: st.email ? String(st.email) : undefined,
      telegramId: st.telegramId !== undefined && st.telegramId !== null ? String(st.telegramId) : undefined,
      banType: st.isDeleted ? 'permanent_ban' : 'individual_block',
      reason:
        (typeof st.blockedCustomMessage === 'string' && st.blockedCustomMessage.trim()) ||
        (st.blockedReason === 'maintenance'
          ? 'قفل فردي بسبب الصيانة'
          : st.blockedReason === 'subscription'
            ? 'قفل فردي بسبب انتهاء الاشتراك'
            : 'قفل فردي من المشرف'),
      bannedAt: String(st.blockedAt || st.deletedAt || st.createdAt || new Date().toISOString()),
      keptBannedAfterReset: Boolean(st.keptBannedAfterReset),
    });
  };

  telegramUsersCache.forEach(scanStudent);
  studentsDirectoryCache.forEach(scanStudent);

  return Array.from(byKey.values()).sort((a, b) => parseIsoMs(b.bannedAt) - parseIsoMs(a.bannedAt));
}

// Helper to resolve bot token from env or Firestore (parallelized & deduplicated)
let botTokenLookupPromise: Promise<string | null> | null = null;
async function getTelegramBotToken(): Promise<string | null> {
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim()) {
    cachedBotToken = process.env.TELEGRAM_BOT_TOKEN.trim();
    return cachedBotToken;
  }
  if (cachedBotToken) return cachedBotToken;
  if (isServerFirestoreQuotaBackedOff()) return null;
  if (Date.now() - lastBotTokenLookupAt < BOT_TOKEN_NEGATIVE_TTL_MS) {
    return null;
  }
  if (botTokenLookupPromise) {
    return botTokenLookupPromise;
  }
  lastBotTokenLookupAt = Date.now();
  botTokenLookupPromise = (async () => {
    if (telegramDb) {
      try {
        const [botSnap, globSnap] = await Promise.all([
          serverWithTimeout(getDoc(doc(telegramDb, 'system_settings', 'telegram_bot')), 1200).catch(() => null),
          serverWithTimeout(getDoc(doc(telegramDb, 'system_settings', 'global')), 1200).catch(() => null),
        ]);
        if (botSnap && botSnap.exists() && botSnap.data().token) {
          cachedBotToken = String(botSnap.data().token).trim();
          return cachedBotToken;
        }
        if (globSnap && globSnap.exists() && globSnap.data().telegramBotToken) {
          cachedBotToken = String(globSnap.data().telegramBotToken).trim();
          return cachedBotToken;
        }
      } catch (e) {
        noteServerFirestoreError(e);
      }
    }
    return null;
  })().finally(() => {
    botTokenLookupPromise = null;
  });
  return botTokenLookupPromise;
}

// Verify official Telegram Login Widget HMAC-SHA256 signature using Bot Token
function verifyTelegramWidgetHash(
  payload: Record<string, any>,
  botToken: string
): { valid: boolean; reason?: string } {
  const providedHash = typeof payload?.hash === 'string' ? payload.hash.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(providedHash)) {
    return { valid: false, reason: 'invalid_hash_format' };
  }

  const authDateNum = Number(payload?.auth_date);
  if (!Number.isFinite(authDateNum) || authDateNum <= 0) {
    return { valid: false, reason: 'invalid_auth_date' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - authDateNum > 86400 || authDateNum - nowSec > 300) {
    return { valid: false, reason: 'expired_auth_date' };
  }

  const allowedKeys = ['auth_date', 'first_name', 'id', 'last_name', 'photo_url', 'username'];
  const checkLines = allowedKeys
    .filter((k) => payload[k] !== undefined && payload[k] !== null && String(payload[k]) !== '')
    .sort()
    .map((k) => `${k}=${String(payload[k])}`);

  if (checkLines.length === 0) {
    return { valid: false, reason: 'empty_payload' };
  }

  const dataCheckString = checkLines.join('\n');
  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const computedHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHex, 'hex');
  const b = Buffer.from(providedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'signature_mismatch' };
  }

  return { valid: true };
}

// Resolve or provision a Telegram student (Cache-first: 0 repeated Firestore reads for known users)
async function resolveOrCreateTelegramStudent(params: {
  telegramId: string | number;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  chatId?: string | number;
}): Promise<{ user: any; blocked?: boolean; permanent?: boolean }> {
  const telegramIdStr = String(params.telegramId).trim();
  const firstName = (params.firstName || '').trim();
  const lastName = (params.lastName || '').trim();
  const username = (params.username || '').trim();
  const photoUrl = (params.photoUrl || '').trim();
  const resolvedChatId = params.chatId ? String(params.chatId).trim() : '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || username || `طالب_${telegramIdStr}`;
  const nowIso = new Date().toISOString();

  const lifecycle = checkStudentLifecycleStatus({ telegramId: telegramIdStr });
  if (lifecycle.status === 'permanently_banned') {
    return { user: { telegramId: telegramIdStr, isDeleted: true }, blocked: true, permanent: true };
  }
  const deletedAt = lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0;

  // 1. Check persistent server cache FIRST (0 Firestore reads!)
  const cached = telegramUsersCache.get(telegramIdStr);
  if (cached) {
    if (cached.isDeleted) {
      return { user: cached, blocked: true, permanent: true };
    }
    const isStaleFromNormalDelete = deletedAt > 0 && parseIsoMs(cached.createdAt) <= deletedAt;
    if (isStaleFromNormalDelete) {
      purgeTelegramUserFromServerCache(telegramIdStr, cached.id);
    } else {
      const dirEntry =
        (cached.id ? studentsDirectoryCache.get(String(cached.id)) : null) ||
        studentsDirectoryCache.get(`tg_${telegramIdStr}`);
      const cachedCourses = Array.isArray(cached.enrolledCourseIds)
        ? cached.enrolledCourseIds.filter((c: unknown): c is string => typeof c === 'string' && Boolean(c.trim()))
        : [];
      const dirCourses = Array.isArray(dirEntry?.enrolledCourseIds)
        ? dirEntry.enrolledCourseIds.filter((c: unknown): c is string => typeof c === 'string' && Boolean(c.trim()))
        : [];
      const dirAdminEnrollMs = parseIsoMs(dirEntry?.adminEnrolledUpdatedAt);
      const cachedAdminEnrollMs = parseIsoMs(cached.adminEnrolledUpdatedAt);
      const mergedCourses =
        dirEntry && dirAdminEnrollMs > 0 && dirAdminEnrollMs >= cachedAdminEnrollMs
          ? dirCourses
          : Array.from(new Set([...cachedCourses, ...dirCourses]));
      const existingPhoto = typeof cached.photoUrl === 'string' ? cached.photoUrl.trim() : '';
      const hasCustomPhoto =
        existingPhoto.startsWith('raad-avatar:') || existingPhoto.startsWith('data:image/');

      const updatedCached = sanitizeServerStudentForStorage({
        ...cached,
        ...(dirEntry && !dirEntry.isDeleted ? dirEntry : {}),
        name: (firstName || lastName) ? fullName : (dirEntry?.name || cached.name || fullName),
        telegramId: telegramIdStr,
        telegramUsername: username || cached.telegramUsername || '',
        photoUrl: hasCustomPhoto ? existingPhoto : (existingPhoto || photoUrl || ''),
        telegramChatId: resolvedChatId || cached.telegramChatId || '',
        enrolledCourseIds: mergedCourses,
        lastLoginAt: nowIso,
      });

      persistTelegramUserEntry(updatedCached, { fromAdmin: Boolean(dirEntry) });
      return { user: updatedCached };
    }
  }

  // 2. Cache miss -> single parallel Firestore lookup batch (if available and not quota-backed off)
  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    try {
      const isNumericTgId = /^\d+$/.test(telegramIdStr);
      const qStr = query(collection(telegramDb, 'users'), where('telegramId', '==', telegramIdStr));
      const qNum = isNumericTgId
        ? query(collection(telegramDb, 'users'), where('telegramId', '==', Number(telegramIdStr)))
        : null;

      const [banSnap, snapStr, snapNum] = await Promise.all([
        serverWithTimeout(getDoc(doc(telegramDb, 'banned_emails', `tg_${telegramIdStr}`)), 1200).catch(() => null),
        serverWithTimeout(getDocs(qStr), 1200).catch(() => null),
        qNum ? serverWithTimeout(getDocs(qNum), 1200).catch(() => null) : Promise.resolve(null),
      ]);

      if (banSnap && banSnap.exists() && isServerBanDocEffectiveAfterReset(banSnap.data())) {
        studentLifecycleRegistry.permanentBans.telegramIds[telegramIdStr] = Date.now();
        saveStudentLifecycleRegistry();
        return { user: { telegramId: telegramIdStr, isDeleted: true }, blocked: true, permanent: true };
      }

      const combinedDocs = [
        ...(snapStr?.docs || []),
        ...(snapNum?.docs || []),
      ];
      const seenDocIds = new Set<string>();

      let userDoc: any = null;
      for (const d of combinedDocs) {
        if (seenDocIds.has(d.id)) continue;
        seenDocIds.add(d.id);
        const data = d.data();
        if (data.isDeleted) {
          const deletedUser = { ...data, id: d.id };
          studentLifecycleRegistry.permanentBans.telegramIds[telegramIdStr] = Date.now();
          saveStudentLifecycleRegistry();
          persistTelegramUserEntry(deletedUser);
          return { user: deletedUser, blocked: true, permanent: true };
        }
        const docLifecycle = checkStudentLifecycleStatus({
          userId: d.id,
          email: data.email,
          telegramId: telegramIdStr,
        });
        if (docLifecycle.status === 'permanently_banned') {
          return { user: { ...data, id: d.id, isDeleted: true }, blocked: true, permanent: true };
        }
        const docDeletedAt = Math.max(deletedAt, docLifecycle.deletedAt || 0);
        if (docDeletedAt > 0 && parseIsoMs(data.createdAt) <= docDeletedAt) {
          // Stale document remaining from a previous Normal Delete -> purge in background & do NOT restore
          deleteDoc(doc(telegramDb, 'users', d.id)).catch((e) => noteServerFirestoreError(e));
          continue;
        }
        userDoc = d;
        break;
      }

      if (userDoc) {
        const existingData = userDoc.data();
        const existingCourses = Array.isArray(existingData.enrolledCourseIds)
          ? existingData.enrolledCourseIds.filter((c: unknown): c is string => typeof c === 'string' && Boolean(c.trim()))
          : [];
        const cachedCourses = Array.isArray(cached?.enrolledCourseIds)
          ? cached.enrolledCourseIds.filter((c: unknown): c is string => typeof c === 'string' && Boolean(c.trim()))
          : [];
        const dirEntry = studentsDirectoryCache.get(userDoc.id) || studentsDirectoryCache.get(`tg_${telegramIdStr}`);
        const dirCourses = Array.isArray(dirEntry?.enrolledCourseIds)
          ? dirEntry.enrolledCourseIds.filter((c: unknown): c is string => typeof c === 'string' && Boolean(c.trim()))
          : [];
        const mergedCourseIds = Array.from(new Set([...existingCourses, ...cachedCourses, ...dirCourses]));

        const resolvedUser = {
          ...existingData,
          id: userDoc.id,
          name: (firstName || lastName) ? fullName : (existingData.name || fullName),
          telegramId: telegramIdStr,
          telegramUsername: username || existingData.telegramUsername || '',
          photoUrl: photoUrl || existingData.photoUrl || '',
          telegramChatId: resolvedChatId || existingData.telegramChatId || '',
          enrolledCourseIds: mergedCourseIds,
          lastLoginAt: nowIso,
        };

        if (mergedCourseIds.length > existingCourses.length) {
          void updateDoc(doc(telegramDb, 'users', userDoc.id), { enrolledCourseIds: mergedCourseIds }).catch((e) =>
            noteServerFirestoreError(e)
          );
        }

        persistTelegramUserEntry(resolvedUser);
        return { user: resolvedUser };
      }

      // Create new student in Firestore without blocking login on slow writes or folder creation
      const newUserData = {
        name: fullName,
        email: username ? `${username.toLowerCase()}@telegram.user` : `tg_${telegramIdStr}@raad.platform`,
        password: `auto_tg_${telegramIdStr}`,
        daysAllowed: 0,
        isUnlimited: false,
        isVip: false,
        subscriptionStatus: 'unspecified',
        subscriptionStartDate: '',
        subscriptionEndDate: '',
        isCounterPaused: false,
        pausedRemainingDays: 0,
        isIndividuallyBlocked: false,
        isIndividuallyWhitelisted: false,
        watchedVideoIds: [],
        totalExamsTaken: 0,
        averageScore: 0,
        enrolledCourseIds: [],
        preferredThemeColor: 'default',
        telegramId: telegramIdStr,
        telegramChatId: resolvedChatId,
        telegramUsername: username,
        photoUrl,
        createdAt: nowIso,
        lastLoginAt: nowIso,
      };
      const newDocRef = doc(collection(telegramDb, 'users'));
      const setUserPromise = setDoc(newDocRef, newUserData).catch((e) => noteServerFirestoreError(e));
      await Promise.race([
        setUserPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 650)),
      ]);

      const createdUser = { ...newUserData, id: newDocRef.id };
      persistTelegramUserEntry(createdUser);
      return { user: createdUser };
    } catch (dbErr) {
      noteServerFirestoreError(dbErr);
      console.warn('[Telegram Resolve] Firestore fallback notice:', (dbErr as any)?.message || dbErr);
    }
  }

  // 3. Zero-Firestore local profile fallback (fresh unique ID if previously normal-deleted so old storage never collides)
  const fallbackId = deletedAt > 0 ? `tg_${telegramIdStr}_${Date.now()}` : `tg_${telegramIdStr}`;
  const fallbackUser = {
    id: fallbackId,
    name: fullName,
    email: username ? `${username.toLowerCase()}@telegram.user` : `tg_${telegramIdStr}@raad.platform`,
    password: `auto_tg_${telegramIdStr}`,
    daysAllowed: 0,
    isUnlimited: false,
    isVip: false,
    subscriptionStatus: 'unspecified',
    subscriptionStartDate: '',
    subscriptionEndDate: '',
    isCounterPaused: false,
    pausedRemainingDays: 0,
    isIndividuallyBlocked: false,
    isIndividuallyWhitelisted: false,
    watchedVideoIds: [],
    totalExamsTaken: 0,
    averageScore: 0,
    enrolledCourseIds: [],
    preferredThemeColor: 'default',
    telegramId: telegramIdStr,
    telegramChatId: resolvedChatId,
    telegramUsername: username,
    photoUrl,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };
  persistTelegramUserEntry(fallbackUser);
  return { user: fallbackUser };
}

// Verify official Telegram Login Widget payload (HMAC-SHA256 hash) & return authenticated StudentUser
app.post('/api/telegram/verify-widget', async (req: Request, res: Response) => {
  try {
    const payload = req.body || {};
    if (!payload || !payload.id || !payload.hash || !payload.auth_date) {
      res.status(400).json({
        ok: false,
        verified: false,
        error: 'بيانات التحقق من تليجرام غير مكتملة.',
      });
      return;
    }

    const botToken = await getTelegramBotToken();
    if (!botToken) {
      res.status(503).json({
        ok: false,
        verified: false,
        missingToken: true,
        error: 'توكن البوت (TELEGRAM_BOT_TOKEN) غير مهيأ على الخادم للتحقق من توقيع تليجرام.',
      });
      return;
    }

    const check = verifyTelegramWidgetHash(payload, botToken);
    if (!check.valid) {
      res.status(401).json({
        ok: false,
        verified: false,
        reason: check.reason,
        error: 'تعذر التحقق من توقيع تليجرام، يرجى المحاولة مرة أخرى.',
      });
      return;
    }

    const resolved = await resolveOrCreateTelegramStudent({
      telegramId: payload.id,
      firstName: payload.first_name,
      lastName: payload.last_name,
      username: payload.username,
      photoUrl: payload.photo_url,
    });

    if (resolved.blocked) {
      res.status(403).json({
        ok: false,
        verified: true,
        blocked: true,
        permanent: Boolean(resolved.permanent),
        error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
      });
      return;
    }

    res.json({
      ok: true,
      verified: true,
      user: resolved.user,
    });
  } catch (err: any) {
    console.error('[Telegram Verify Widget] Error:', err?.message || err);
    res.status(500).json({
      ok: false,
      verified: false,
      error: 'حدث خطأ أثناء التحقق من حساب تليجرام.',
    });
  }
});

// Resolve or cache Telegram student profile smoothly even when Firestore quota is temporarily reached
app.post('/api/telegram/resolve-user', async (req: Request, res: Response) => {
  const { telegramId, name, username, photoUrl, user, replaceEnrollments, fromAdmin } = req.body || {};
  const isFromAdmin = Boolean(fromAdmin);
  const tgIdStr = String(telegramId || user?.telegramId || '').trim();
  if (!tgIdStr) {
    res.status(400).json({ ok: false, error: 'Missing telegramId' });
    return;
  }

  const lifecycle = checkStudentLifecycleStatus({
    userId: user?.id,
    email: user?.email,
    telegramId: tgIdStr,
  });

  if (lifecycle.status === 'permanently_banned') {
    res.status(403).json({
      ok: false,
      blocked: true,
      permanent: true,
      error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
    });
    return;
  }
  const deletedAt = lifecycle.status === 'normal_deleted' ? lifecycle.deletedAt || 0 : 0;

  // If client passed a freshly authenticated/synced user, cache it locally (rejecting stale pre-delete docs)
  if (user && typeof user === 'object' && user.id) {
    if (user.isDeleted) {
      res.status(403).json({
        ok: false,
        blocked: true,
        permanent: true,
        error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
      });
      return;
    }
    if (deletedAt > 0 && parseIsoMs(user.createdAt) <= deletedAt) {
      res.json({ ok: false, stale: true, deletedAt });
      return;
    }

    const existingCached = telegramUsersCache.get(tgIdStr);
    const existingValid =
      existingCached &&
      !existingCached.isDeleted &&
      (deletedAt === 0 || parseIsoMs(existingCached.createdAt) > deletedAt);

    const incomingCourseIds = Array.isArray(user.enrolledCourseIds) ? user.enrolledCourseIds : [];
    const existingCourseIds =
      existingValid && Array.isArray(existingCached?.enrolledCourseIds)
        ? existingCached.enrolledCourseIds
        : [];
    const mergedCourseIds: string[] = Array.from(
      new Set(
        (replaceEnrollments ? incomingCourseIds : [...existingCourseIds, ...incomingCourseIds])
          .filter((cid: unknown): cid is string => typeof cid === 'string')
          .map((cid: string) => cid.trim())
          .filter(Boolean)
      )
    );

    const mergedPayload = sanitizeServerStudentForStorage({
      ...user,
      telegramId: tgIdStr,
      enrolledCourseIds: mergedCourseIds,
    });
    if (isFromAdmin && mergedPayload.isIndividuallyBlocked === false) {
      delete mergedPayload.blockedReason;
      delete mergedPayload.blockedAt;
      mergedPayload.blockedCustomMessage = '';
      mergedPayload.keptBannedAfterReset = false;
    }
    persistTelegramUserEntry(mergedPayload, {
      fromAdmin: isFromAdmin,
      replaceEnrollments: Boolean(replaceEnrollments),
    });
    if (mergedCourseIds.length > 0 && !isServerFirestoreQuotaBackedOff()) {
      if (!String(user.id).startsWith('tg_')) {
        void syncUserEnrollmentsInDb(String(user.id), mergedCourseIds).catch(() => false);
      } else if (telegramDb) {
        // Sync Telegram fallback user enrollments by resolving/creating real Firestore user doc
        void (async () => {
          try {
            const qStr = query(collection(telegramDb, 'users'), where('telegramId', '==', tgIdStr));
            const snap = await serverWithTimeout(getDocs(qStr), 2200).catch(() => null);
            const targetDoc = snap?.docs?.[0];
            if (targetDoc) {
              const prevList = Array.isArray(targetDoc.data()?.enrolledCourseIds)
                ? targetDoc.data().enrolledCourseIds
                : [];
              const nextUnion = Array.from(new Set([...prevList, ...mergedCourseIds]));
              await updateDoc(doc(telegramDb, 'users', targetDoc.id), {
                enrolledCourseIds: nextUnion,
                updatedAt: new Date().toISOString(),
              });
              persistTelegramUserEntry(
                { ...mergedPayload, id: targetDoc.id, enrolledCourseIds: nextUnion },
                { fromAdmin: isFromAdmin, replaceEnrollments: Boolean(replaceEnrollments) }
              );
            } else {
              const created = await resolveOrCreateTelegramStudent({
                telegramId: tgIdStr,
                firstName: user.name,
                username: user.telegramUsername,
                photoUrl: user.photoUrl,
              });
              if (created?.user?.id && !String(created.user.id).startsWith('tg_')) {
                await syncUserEnrollmentsInDb(String(created.user.id), mergedCourseIds);
              }
            }
          } catch {}
        })();
      }
    }
    res.json({ ok: true, user: telegramUsersCache.get(tgIdStr), source: 'cached' });
    return;
  }

  // Check server's persistent cache first
  const cached = telegramUsersCache.get(tgIdStr);
  if (cached) {
    if (cached.isDeleted) {
      res.status(403).json({
        ok: false,
        blocked: true,
        permanent: true,
        error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
      });
      return;
    }
    if (deletedAt > 0 && parseIsoMs(cached.createdAt) <= deletedAt) {
      purgeTelegramUserFromServerCache(tgIdStr, cached.id);
    } else {
      const dirEntry =
        (cached.id ? studentsDirectoryCache.get(String(cached.id)) : null) ||
        studentsDirectoryCache.get(`tg_${tgIdStr}`);
      const baseCached = dirEntry && !dirEntry.isDeleted ? { ...cached, ...dirEntry } : cached;
      const existingCachedPhoto = String(baseCached.photoUrl || '').trim();
      const hasCustomLocal =
        existingCachedPhoto.startsWith('raad-avatar:') || existingCachedPhoto.startsWith('data:image/');
      res.json({
        ok: true,
        user: sanitizeServerStudentForStorage({
          ...baseCached,
          telegramUsername: username || baseCached.telegramUsername || '',
          photoUrl: hasCustomLocal ? existingCachedPhoto : photoUrl || existingCachedPhoto,
          ...(photoUrl ? { telegramPhotoUrl: photoUrl } : {}),
          lastLoginAt: new Date().toISOString(),
        }),
        source: 'server-cache',
      });
      return;
    }
  }

  // Try Firestore in parallel with tight timeout only if not quota backed off
  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    try {
      const isNumericTgId = /^\d+$/.test(tgIdStr);
      const [banSnap, snapStr, snapNum] = await Promise.all([
        serverWithTimeout(getDoc(doc(telegramDb, 'banned_emails', `tg_${tgIdStr}`)), 1200).catch(() => null),
        serverWithTimeout(
          getDocs(query(collection(telegramDb, 'users'), where('telegramId', '==', tgIdStr))),
          1200
        ).catch(() => null),
        isNumericTgId
          ? serverWithTimeout(
              getDocs(query(collection(telegramDb, 'users'), where('telegramId', '==', Number(tgIdStr)))),
              1200
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (banSnap && banSnap.exists() && isServerBanDocEffectiveAfterReset(banSnap.data())) {
        studentLifecycleRegistry.permanentBans.telegramIds[tgIdStr] = Date.now();
        saveStudentLifecycleRegistry();
        res.status(403).json({
          ok: false,
          blocked: true,
          permanent: true,
          error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
        });
        return;
      }

      const combinedDocs = [...(snapStr?.docs || []), ...(snapNum?.docs || [])];
      const seenDocIds = new Set<string>();

      for (const d of combinedDocs) {
        if (seenDocIds.has(d.id)) continue;
        seenDocIds.add(d.id);
        const data = d.data();
        if (
          data.isDeleted &&
          isServerBanDocEffectiveAfterReset({
            deletedAt: data.deletedAt,
            keptBannedAfterReset: data.keptBannedAfterReset,
          })
        ) {
          studentLifecycleRegistry.permanentBans.telegramIds[tgIdStr] = Date.now();
          saveStudentLifecycleRegistry();
          res.status(403).json({
            ok: false,
            blocked: true,
            permanent: true,
            error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
          });
          return;
        }
        if (deletedAt > 0 && parseIsoMs(data.createdAt) <= deletedAt) {
          deleteDoc(doc(telegramDb, 'users', d.id)).catch((e) => noteServerFirestoreError(e));
          continue;
        }
        const resolved: any = { id: d.id, ...data, telegramId: tgIdStr, lastLoginAt: new Date().toISOString() };
        const resolvedBlockedAtMs = parseIsoMs(resolved.blockedAt);
        if (
          resolved.isDeleted ||
          (resolved.isIndividuallyBlocked &&
            !resolved.keptBannedAfterReset &&
            resolvedBlockedAtMs > 0 &&
            resolvedBlockedAtMs < SERVER_BAN_FRESH_START_CUTOFF_MS)
        ) {
          clearLegacyBanFieldsOnServerStudent(resolved);
        }
        persistTelegramUserEntry(resolved);
        res.json({ ok: true, user: resolved, source: 'firestore' });
        return;
      }
    } catch (err) {
      noteServerFirestoreError(err);
    }
  }

  const nowIso = new Date().toISOString();
  const fallbackId = deletedAt > 0 ? `tg_${tgIdStr}_${Date.now()}` : `tg_${tgIdStr}`;
  const fallbackUser = {
    id: fallbackId,
    name: name || username || `طالب_${tgIdStr}`,
    email: username ? `${String(username).toLowerCase()}@telegram.raad` : `tg_${tgIdStr}@telegram.raad`,
    password: `tg_${tgIdStr}_pass`,
    telegramId: tgIdStr,
    telegramUsername: username || '',
    photoUrl: photoUrl || '',
    daysAllowed: 0,
    isUnlimited: false,
    isVip: false,
    subscriptionStatus: 'unspecified',
    subscriptionStartDate: '',
    subscriptionEndDate: '',
    isCounterPaused: false,
    pausedRemainingDays: 0,
    isIndividuallyBlocked: false,
    isIndividuallyWhitelisted: false,
    watchedVideoIds: [],
    totalExamsTaken: 0,
    averageScore: 0,
    enrolledCourseIds: [],
    preferredThemeColor: 'default',
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };
  persistTelegramUserEntry(fallbackUser);
  res.json({ ok: true, user: fallbackUser, source: 'fallback' });
});

// Admin Student Lifecycle Endpoint: records normal delete reset or permanent ban on disk + purges caches
app.post('/api/admin/student-lifecycle', async (req: Request, res: Response) => {
  const { action, userId, email, telegramId, name, reason, timestamp } = req.body || {};
  const ts = typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : Date.now();
  const uid = normalizeLifecycleUserId(userId);
  const cleanEmail = normalizeLifecycleEmail(email);
  const tgId = normalizeLifecycleTelegramId(telegramId);
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim()
      : 'حذف نهائي وحظر دائم من قبل الإدارة';

  if (action === 'permanent_delete') {
    if (uid) studentLifecycleRegistry.permanentBans.userIds[uid] = ts;
    if (cleanEmail) studentLifecycleRegistry.permanentBans.emails[cleanEmail] = ts;
    if (tgId) studentLifecycleRegistry.permanentBans.telegramIds[tgId] = ts;
    const metaKey = buildServerBannedAccountKey({ userId: uid, email: cleanEmail, telegramId: tgId });
    if (metaKey) {
      studentLifecycleRegistry.bannedAccountsMeta = studentLifecycleRegistry.bannedAccountsMeta || {};
      studentLifecycleRegistry.bannedAccountsMeta[metaKey] = {
        key: metaKey,
        userId: uid || undefined,
        name: cleanName || undefined,
        email: cleanEmail || undefined,
        telegramId: tgId || undefined,
        banType: 'permanent_ban',
        reason: cleanReason,
        bannedAt: new Date(ts).toISOString(),
        keptBannedAfterReset: true,
      };
    }
  } else {
    if (uid) studentLifecycleRegistry.normalDeletes.userIds[uid] = ts;
    if (cleanEmail) studentLifecycleRegistry.normalDeletes.emails[cleanEmail] = ts;
    if (tgId) studentLifecycleRegistry.normalDeletes.telegramIds[tgId] = ts;
  }

  saveStudentLifecycleRegistry();
  const purgedTg = purgeTelegramUserFromServerCache(tgId, uid);
  const purgedDir = purgeStudentFromServerDirectory({ userId: uid, email: cleanEmail, telegramId: tgId });
  const purged = purgedTg || purgedDir;
  if (!purgedDir) {
    const remainingCount = getCombinedActiveStudentsDirectory().length;
    if (typeof lastServerFirestoreUsersCount === 'number') {
      lastServerFirestoreUsersCount = Math.min(lastServerFirestoreUsersCount, remainingCount);
    }
    if (typeof lastServerFirestoreSyncedCount === 'number') {
      lastServerFirestoreSyncedCount = Math.min(lastServerFirestoreSyncedCount, remainingCount);
    }
    saveServerStudentsSyncMeta();
    broadcastStudentsDirectoryUpdate('purge');
  }

  // Authoritative Firestore cleanup (direct ID + telegramId/email duplicates + permanent ban docs)
  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    const ops: Promise<any>[] = [];
    const userDocIdsToDelete = new Set<string>();
    if (uid && !uid.startsWith('tg_')) {
      userDocIdsToDelete.add(uid);
    }
    try {
      const lookupPromises: Promise<any>[] = [];
      if (tgId) {
        lookupPromises.push(
          serverWithTimeout(getDocs(query(collection(telegramDb, 'users'), where('telegramId', '==', tgId))), 2200).catch(() => null)
        );
        if (/^\d+$/.test(tgId)) {
          lookupPromises.push(
            serverWithTimeout(getDocs(query(collection(telegramDb, 'users'), where('telegramId', '==', Number(tgId)))), 2200).catch(() => null)
          );
        }
      }
      if (cleanEmail && !cleanEmail.endsWith('@telegram.user') && !cleanEmail.endsWith('@raad.platform')) {
        lookupPromises.push(
          serverWithTimeout(getDocs(query(collection(telegramDb, 'users'), where('email', '==', cleanEmail))), 2200).catch(() => null)
        );
      }
      const snaps = await Promise.all(lookupPromises);
      snaps.forEach((snap) => {
        snap?.forEach?.((d: any) => {
          if (d?.id) userDocIdsToDelete.add(d.id);
        });
      });
    } catch {}

    userDocIdsToDelete.forEach((docId) => {
      ops.push(
        serverWithTimeout(deleteDoc(doc(telegramDb, 'users', docId)), 2500).catch((e) => noteServerFirestoreError(e))
      );
    });

    if (action === 'permanent_delete') {
      if (cleanEmail) {
        ops.push(
          serverWithTimeout(
            setDoc(doc(telegramDb, 'banned_emails', cleanEmail.replace(/[@.]/g, '_')), {
              email: cleanEmail,
              name: cleanName || undefined,
              userId: uid || undefined,
              telegramId: tgId || undefined,
              bannedAt: new Date(ts).toISOString(),
              reason: cleanReason,
              keptBannedAfterReset: true,
            }),
            2500
          ).catch((e) => noteServerFirestoreError(e))
        );
      }
      if (tgId) {
        ops.push(
          serverWithTimeout(
            setDoc(doc(telegramDb, 'banned_emails', `tg_${tgId}`), {
              telegramId: tgId,
              email: cleanEmail || `tg_${tgId}@raad.platform`,
              name: cleanName || undefined,
              userId: uid || undefined,
              bannedAt: new Date(ts).toISOString(),
              reason: cleanReason,
              keptBannedAfterReset: true,
            }),
            2500
          ).catch((e) => noteServerFirestoreError(e))
        );
      }
    }
    if (ops.length > 0) {
      await Promise.allSettled(ops);
    }
  }

  res.json({ ok: true, purged, timestamp: ts });
});

app.get('/api/admin/banned-accounts', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const accounts = collectServerBannedAccounts();
  res.json({
    ok: true,
    accounts,
    banResetV1At: studentLifecycleRegistry.banResetV1At || SERVER_BAN_FRESH_START_CUTOFF_MS,
  });
});

app.post('/api/admin/banned-accounts/decision', (req: Request, res: Response) => {
  const { decision, key, userId, email, telegramId, name, reason, banType } = req.body || {};
  const uid = normalizeLifecycleUserId(userId);
  const cleanEmail = normalizeLifecycleEmail(email);
  const tgId = normalizeLifecycleTelegramId(telegramId);
  const resolvedKey =
    typeof key === 'string' && key.trim()
      ? key.trim()
      : buildServerBannedAccountKey({ userId: uid, email: cleanEmail, telegramId: tgId });

  const matchesTarget = (st: any): boolean => {
    if (!st || typeof st !== 'object') return false;
    const stUid = normalizeLifecycleUserId(st.id);
    const stEmail = normalizeLifecycleEmail(st.email);
    const stTg = normalizeLifecycleTelegramId(st.telegramId);
    if (uid && stUid === uid) return true;
    if (cleanEmail && stEmail === cleanEmail) return true;
    if (tgId && stTg === tgId) return true;
    return false;
  };

  if (decision === 'unban') {
    if (uid) delete studentLifecycleRegistry.permanentBans.userIds[uid];
    if (cleanEmail) delete studentLifecycleRegistry.permanentBans.emails[cleanEmail];
    if (tgId) delete studentLifecycleRegistry.permanentBans.telegramIds[tgId];

    if (studentLifecycleRegistry.bannedAccountsMeta) {
      for (const [mKey, meta] of Object.entries(studentLifecycleRegistry.bannedAccountsMeta)) {
        const matchesMeta =
          (resolvedKey && mKey === resolvedKey) ||
          (uid && normalizeLifecycleUserId(meta?.userId) === uid) ||
          (cleanEmail && normalizeLifecycleEmail(meta?.email) === cleanEmail) ||
          (tgId && normalizeLifecycleTelegramId(meta?.telegramId) === tgId);
        if (matchesMeta) {
          delete studentLifecycleRegistry.bannedAccountsMeta[mKey];
        }
      }
    }
    saveStudentLifecycleRegistry();

    let tgChanged = false;
    telegramUsersCache.forEach((st) => {
      if (matchesTarget(st) && clearLegacyBanFieldsOnServerStudent(st)) {
        tgChanged = true;
      }
    });
    if (tgChanged) {
      try {
        const obj: Record<string, any> = {};
        telegramUsersCache.forEach((val, k) => {
          obj[k] = val;
        });
        const tmpPath = `${telegramUsersCachePath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
        fs.renameSync(tmpPath, telegramUsersCachePath);
      } catch {}
    }

    let dirChanged = false;
    studentsDirectoryCache.forEach((st) => {
      if (matchesTarget(st) && clearLegacyBanFieldsOnServerStudent(st)) {
        dirChanged = true;
      }
    });
    if (dirChanged) {
      saveServerStudentsDirectory();
    }
    broadcastStudentsDirectoryUpdate('unban');

    res.json({ ok: true, decision: 'unban', accounts: collectServerBannedAccounts() });
    return;
  }

  if (decision === 'keep') {
    const confirmedIso = new Date().toISOString();
    const ts = Date.now();
    if (banType === 'permanent_ban') {
      if (uid) studentLifecycleRegistry.permanentBans.userIds[uid] = ts;
      if (cleanEmail) studentLifecycleRegistry.permanentBans.emails[cleanEmail] = ts;
      if (tgId) studentLifecycleRegistry.permanentBans.telegramIds[tgId] = ts;
    }

    if (resolvedKey) {
      studentLifecycleRegistry.bannedAccountsMeta = studentLifecycleRegistry.bannedAccountsMeta || {};
      const prev = studentLifecycleRegistry.bannedAccountsMeta[resolvedKey];
      studentLifecycleRegistry.bannedAccountsMeta[resolvedKey] = {
        key: resolvedKey,
        userId: uid || prev?.userId,
        name: (typeof name === 'string' && name.trim()) || prev?.name,
        email: cleanEmail || prev?.email,
        telegramId: tgId || prev?.telegramId,
        banType: banType === 'permanent_ban' ? 'permanent_ban' : prev?.banType || 'individual_block',
        reason: (typeof reason === 'string' && reason.trim()) || prev?.reason || 'إبقاء الحظر من لوحة الإدارة',
        bannedAt: prev?.bannedAt || confirmedIso,
        keptConfirmedAt: confirmedIso,
        keptBannedAfterReset: true,
      };
    }
    saveStudentLifecycleRegistry();

    let dirChanged = false;
    studentsDirectoryCache.forEach((st) => {
      if (matchesTarget(st)) {
        st.isIndividuallyBlocked = true;
        st.keptBannedAfterReset = true;
        if (!st.blockedAt) st.blockedAt = confirmedIso;
        dirChanged = true;
      }
    });
    if (dirChanged) saveServerStudentsDirectory();

    res.json({
      ok: true,
      decision: 'keep',
      keptConfirmedAt: confirmedIso,
      accounts: collectServerBannedAccounts(),
    });
    return;
  }

  res.status(400).json({ ok: false, error: 'Invalid decision' });
});

app.post('/api/student-lifecycle/check', (req: Request, res: Response) => {
  const { userId, email, telegramId } = req.body || {};
  const result = checkStudentLifecycleStatus({ userId, email, telegramId });
  res.json({ ok: true, ...result });
});

const purgedUserTimestamps = new Map<string, number>();

// Purge server-side cached Telegram user & session when admin deletes a student (0 Firestore ops)
app.post('/api/telegram/purge-cached-user', (req: Request, res: Response) => {
  const { telegramId, userId, email } = req.body || {};
  const tgIdStr = normalizeLifecycleTelegramId(telegramId);
  const targetUserId = normalizeLifecycleUserId(userId);
  const cleanEmail = normalizeLifecycleEmail(email);
  const now = Date.now();
  if (targetUserId) {
    purgedUserTimestamps.set(targetUserId, now);
    studentLifecycleRegistry.normalDeletes.userIds[targetUserId] = now;
  }
  if (tgIdStr) {
    purgedUserTimestamps.set(`tg:${tgIdStr}`, now);
    studentLifecycleRegistry.normalDeletes.telegramIds[tgIdStr] = now;
  }
  if (cleanEmail) {
    studentLifecycleRegistry.normalDeletes.emails[cleanEmail] = now;
  }
  saveStudentLifecycleRegistry();
  const purgedTg = purgeTelegramUserFromServerCache(tgIdStr, targetUserId);
  const purgedDir = purgeStudentFromServerDirectory({ userId: targetUserId, email: cleanEmail, telegramId: tgIdStr });
  if (!purgedDir) {
    const remainingCount = getCombinedActiveStudentsDirectory().length;
    if (typeof lastServerFirestoreUsersCount === 'number') {
      lastServerFirestoreUsersCount = Math.min(lastServerFirestoreUsersCount, remainingCount);
    }
    if (typeof lastServerFirestoreSyncedCount === 'number') {
      lastServerFirestoreSyncedCount = Math.min(lastServerFirestoreSyncedCount, remainingCount);
    }
    saveServerStudentsSyncMeta();
    broadcastStudentsDirectoryUpdate('purge');
  }
  const changed = purgedTg || purgedDir;
  res.json({ ok: true, purged: changed });
});

app.get('/api/students-directory/meta', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (String(req.query.checkFirestore || '') === '1') {
    await Promise.race([
      syncServerStudentsFromFirestoreByCount(false),
      new Promise<void>((resolve) => setTimeout(resolve, 2200)),
    ]);
  }
  const students = getCombinedActiveStudentsDirectory();
  res.json({
    ok: true,
    count: students.length,
    version: studentsDirectoryVersion,
    firestoreCount: lastServerFirestoreUsersCount,
    firestoreQuotaBlocked: isServerFirestoreQuotaBackedOff() || lastServerFirestoreQuotaBlocked,
  });
});

app.get('/api/students-directory/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  studentsDirectorySseClients.add(res);
  const current = getCombinedActiveStudentsDirectory();
  res.write(
    `data: ${JSON.stringify({
      type: 'init',
      count: current.length,
      version: studentsDirectoryVersion,
      firestoreCount: lastServerFirestoreUsersCount,
      firestoreQuotaBlocked: isServerFirestoreQuotaBackedOff() || lastServerFirestoreQuotaBlocked,
    })}\n\n`
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      studentsDirectorySseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    studentsDirectorySseClients.delete(res);
  });
});

app.get('/api/students-directory', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const currentBefore = getCombinedActiveStudentsDirectory();
  const forceSync = String(req.query.sync || '') === '1';
  if (forceSync || (currentBefore.length <= 1 && lastServerFirestoreSyncedCount === null)) {
    await Promise.race([
      syncServerStudentsFromFirestoreByCount(forceSync),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);
  }
  const students = getCombinedActiveStudentsDirectory();
  res.json({
    ok: true,
    students,
    count: students.length,
    version: studentsDirectoryVersion,
    firestoreCount: lastServerFirestoreUsersCount,
    firestoreQuotaBlocked: isServerFirestoreQuotaBackedOff() || lastServerFirestoreQuotaBlocked,
  });
});

app.post('/api/students-directory', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const fromAdmin = Boolean(body.fromAdmin);
    const replaceEnrollments = Boolean(body.replaceEnrollments);
    let updatedCount = 0;

    if (body.student && typeof body.student === 'object') {
      if (upsertStudentInServerDirectory(body.student, { fromAdmin, replaceEnrollments })) {
        updatedCount += 1;
      }
    }
    if (Array.isArray(body.students)) {
      for (const st of body.students) {
        if (upsertStudentInServerDirectory(st, { fromAdmin, replaceEnrollments, deferDiskSave: true })) {
          updatedCount += 1;
        }
      }
      if (updatedCount > 0) {
        saveServerStudentsDirectory();
        broadcastStudentsDirectoryUpdate('batch_upsert');
      }
    }

    const combined = getCombinedActiveStudentsDirectory();
    res.json({
      ok: true,
      updatedCount,
      count: combined.length,
      version: studentsDirectoryVersion,
      firestoreCount: lastServerFirestoreUsersCount,
    });
  } catch {
    res.status(400).json({ ok: false });
  }
});

// Admin Full Student Accounts Reset ("تصفير جميع حسابات الطلاب"): wipes server student/telegram/lifecycle caches cleanly
app.post('/api/students-directory/reset', (_req: Request, res: Response) => {
  try {
    studentsDirectoryCache.clear();
    telegramUsersCache.clear();
    studentLifecycleRegistry.permanentBans = { emails: {}, telegramIds: {}, userIds: {} };
    studentLifecycleRegistry.normalDeletes = { emails: {}, telegramIds: {}, userIds: {} };
    studentLifecycleRegistry.bannedAccountsMeta = {};
    lastServerFirestoreUsersCount = 0;
    lastServerFirestoreSyncedCount = 0;
    lastServerFirestoreCountCheckAt = Date.now();
    try {
      const tmpTg = `${telegramUsersCachePath}.tmp`;
      fs.writeFileSync(tmpTg, JSON.stringify({}), 'utf8');
      fs.renameSync(tmpTg, telegramUsersCachePath);
    } catch {}
    try {
      const tgSessionsPath = path.join(uploadBaseDir, '.telegram-sessions.json');
      if (fs.existsSync(tgSessionsPath)) {
        const tmpSess = `${tgSessionsPath}.tmp`;
        fs.writeFileSync(tmpSess, JSON.stringify({}), 'utf8');
        fs.renameSync(tmpSess, tgSessionsPath);
      }
    } catch {}
    saveServerStudentsDirectory();
    saveStudentLifecycleRegistry();
    saveServerStudentsSyncMeta();
    broadcastStudentsDirectoryUpdate('reset');
    res.json({ ok: true, count: 0, version: studentsDirectoryVersion, firestoreCount: 0 });
  } catch {
    res.status(500).json({ ok: false });
  }
});

// Shared fallback unified catalog snapshot (helps brand-new devices load real courses/content even during Firestore daily quota exhaustion)
const catalogSnapshotFilePath = path.join(uploadBaseDir, 'catalog_snapshot.json');
interface ServerCatalogSnapshot {
  version: number;
  updatedAt: number;
  courses: any[];
  sections: any[];
  resources: any[];
  contentItems: any[];
  deletedIds?: {
    courses?: string[];
    sections?: string[];
    resources?: string[];
    contentItems?: string[];
  };
}
let serverCatalogSnapshotCache: ServerCatalogSnapshot | null = (() => {
  try {
    if (fs.existsSync(catalogSnapshotFilePath)) {
      const raw = fs.readFileSync(catalogSnapshotFilePath, 'utf-8');
      const parsed = JSON.parse(raw) as ServerCatalogSnapshot;
      if (parsed && Array.isArray(parsed.courses)) {
        return parsed;
      }
    }
  } catch {}
  return null;
})();

const platformSyncSseClients = new Set<Response>();
const platformSettingsSnapshotFilePath = path.join(uploadBaseDir, 'platform_settings_snapshot.json');
const loadedSettingsSnapshot = (() => {
  try {
    if (fs.existsSync(platformSettingsSnapshotFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(platformSettingsSnapshotFilePath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        return {
          settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : parsed,
          version: Number(parsed.version) || 0,
        };
      }
    }
  } catch {}
  return { settings: null as any, version: 0 };
})();
let platformSettingsSnapshot: any = loadedSettingsSnapshot.settings;
const platformSyncVersions = {
  catalogVersion: Number(serverCatalogSnapshotCache?.version) || 0,
  notificationsVersion: 0,
  coversVersion: 0,
  settingsVersion: loadedSettingsSnapshot.version,
};

function savePlatformSettingsSnapshotFile(settingsObj: any, ver: number) {
  try {
    const tmpPath = `${platformSettingsSnapshotFilePath}.tmp`;
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ version: ver, updatedAt: Date.now(), settings: settingsObj }),
      'utf-8'
    );
    fs.renameSync(tmpPath, platformSettingsSnapshotFilePath);
  } catch {}
}

function broadcastPlatformSyncUpdate(
  kind: 'catalog' | 'notifications' | 'covers' | 'settings',
  version: number
) {
  const safeVer = Math.max(Number(version) || Date.now(), 1);
  if (kind === 'catalog') {
    platformSyncVersions.catalogVersion = Math.max(platformSyncVersions.catalogVersion, safeVer);
  } else if (kind === 'notifications') {
    platformSyncVersions.notificationsVersion = Math.max(platformSyncVersions.notificationsVersion, safeVer);
  } else if (kind === 'covers') {
    platformSyncVersions.coversVersion = Math.max(platformSyncVersions.coversVersion, safeVer);
  } else if (kind === 'settings') {
    platformSyncVersions.settingsVersion = Math.max(platformSyncVersions.settingsVersion, safeVer);
  }

  if (platformSyncSseClients.size === 0) return;
  const payload = JSON.stringify({
    type: 'sync',
    kind,
    ...platformSyncVersions,
    ...(kind === 'settings' && platformSettingsSnapshot ? { settingsSnapshot: platformSettingsSnapshot } : {}),
  });
  platformSyncSseClients.forEach((clientRes) => {
    try {
      clientRes.write(`data: ${payload}\n\n`);
    } catch {
      platformSyncSseClients.delete(clientRes);
    }
  });
}

app.get('/api/platform-sync/settings', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    settingsVersion: platformSyncVersions.settingsVersion,
    settings: platformSettingsSnapshot,
  });
});

app.post('/api/platform-sync/settings', (req: Request, res: Response) => {
  try {
    const incoming = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : req.body;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ ok: false });
      return;
    }
    const ver = Number(req.body?.version) || Date.now();
    if (platformSettingsSnapshot && ver < platformSyncVersions.settingsVersion) {
      res.json({ ok: true, settingsVersion: platformSyncVersions.settingsVersion, skippedStale: true });
      return;
    }
    const prevAnn = platformSettingsSnapshot?.announcement;
    const nextAnn = (incoming as any).announcement;
    const prevAnnMs = Date.parse(String(prevAnn?.updatedAt || '')) || 0;
    const nextAnnMs = Date.parse(String(nextAnn?.updatedAt || '')) || 0;
    const preservedAnnouncement =
      prevAnn && nextAnn && prevAnnMs > 0 && nextAnnMs > 0 && prevAnnMs > nextAnnMs
        ? prevAnn
        : nextAnn ?? prevAnn;

    platformSettingsSnapshot = {
      ...(platformSettingsSnapshot || {}),
      ...incoming,
      ...(preservedAnnouncement ? { announcement: preservedAnnouncement } : {}),
    };
    savePlatformSettingsSnapshotFile(platformSettingsSnapshot, ver);
    broadcastPlatformSyncUpdate('settings', ver);
    res.json({ ok: true, settingsVersion: platformSyncVersions.settingsVersion });
  } catch {
    res.status(400).json({ ok: false });
  }
});

app.get('/api/platform-sync/meta', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    ...platformSyncVersions,
    ...(platformSettingsSnapshot ? { settingsSnapshot: platformSettingsSnapshot } : {}),
  });
});

app.get('/api/platform-sync/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  platformSyncSseClients.add(res);
  res.write(
    `data: ${JSON.stringify({
      type: 'init',
      ...platformSyncVersions,
    })}\n\n`
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      platformSyncSseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    platformSyncSseClients.delete(res);
  });
});

function isDurableServerQuestionImg(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (!s) return false;
  if (s.startsWith('fbpack://local_')) return false;
  const lower = s.toLowerCase();
  if (lower.startsWith('/uploads/') || lower.includes('/uploads/images/')) return false;
  return true;
}

function mergeServerCatalogEntities<T extends { id?: string; imageVersion?: number; imageUrl?: string }>(
  existing: T[],
  incoming: T[],
  deletedIds: string[] = []
): T[] {
  const deletedSet = new Set(deletedIds);
  const parseTs = (v?: unknown): number => {
    if (typeof v !== 'string' || !v) return 0;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : 0;
  };
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item?.id && !deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (!item?.id || deletedSet.has(item.id)) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevTs = Math.max(parseTs((prev as any)?.updatedAt), parseTs((prev as any)?.createdAt));
    const nextTs = Math.max(parseTs((item as any)?.updatedAt), parseTs((item as any)?.createdAt));
    const keepPrev = prevTs > nextTs && nextTs > 0;

    const prevImgVer = Number((prev as any)?.imageVersion) || 0;
    const nextImgVer = Number((item as any)?.imageVersion) || 0;
    const merged: any = keepPrev ? { ...item, ...prev } : { ...prev, ...item };
    if (prevImgVer > nextImgVer && (prev as any)?.imageUrl && (!item.imageUrl || nextImgVer === 0)) {
      merged.imageUrl = (prev as any).imageUrl;
      merged.imageVersion = prevImgVer;
    } else if (nextImgVer > 0) {
      merged.imageVersion = Math.max(prevImgVer, nextImgVer);
    }

    if (merged.type === 'exam' && Array.isArray((prev as any)?.questions) && Array.isArray((item as any)?.questions)) {
      const baseQs: any[] = keepPrev ? (prev as any).questions : (item as any).questions;
      const otherQs: any[] = keepPrev ? (item as any).questions : (prev as any).questions;
      merged.questions = baseQs.map((q: any, idx: number) => {
        const currentImg = typeof q?.imageUrl === 'string' ? q.imageUrl.trim() : '';
        if (isDurableServerQuestionImg(currentImg)) return q;
        const otherMatch = otherQs.find((oq: any) => oq?.id && oq.id === q?.id) || otherQs[idx];
        const otherImg = typeof otherMatch?.imageUrl === 'string' ? otherMatch.imageUrl.trim() : '';
        return isDurableServerQuestionImg(otherImg) ? { ...q, imageUrl: otherImg } : q;
      });
    }

    map.set(item.id, merged as T);
  }
  return Array.from(map.values());
}

app.get('/api/catalog-snapshot', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!serverCatalogSnapshotCache || !Array.isArray(serverCatalogSnapshotCache.courses) || serverCatalogSnapshotCache.courses.length === 0) {
    if (String(req.query.metaOnly || '') === '1') {
      return res.json({ ok: true, hasSnapshot: false, version: 0, updatedAt: 0 });
    }
    return res.status(404).json({ ok: false, snapshot: null });
  }
  if (String(req.query.metaOnly || '') === '1') {
    return res.json({
      ok: true,
      hasSnapshot: true,
      version: Number(serverCatalogSnapshotCache.version) || 0,
      updatedAt: Number(serverCatalogSnapshotCache.updatedAt) || 0,
    });
  }
  return res.json({ ok: true, snapshot: serverCatalogSnapshotCache });
});

app.post('/api/catalog-snapshot', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const prev = serverCatalogSnapshotCache || {
      version: 0,
      updatedAt: 0,
      courses: [],
      sections: [],
      resources: [],
      contentItems: [],
      deletedIds: { courses: [], sections: [], resources: [], contentItems: [] },
    };
    const deletedIds = {
      courses: Array.isArray(body.deletedIds?.courses) ? body.deletedIds.courses : prev.deletedIds?.courses || [],
      sections: Array.isArray(body.deletedIds?.sections) ? body.deletedIds.sections : prev.deletedIds?.sections || [],
      resources: Array.isArray(body.deletedIds?.resources) ? body.deletedIds.resources : prev.deletedIds?.resources || [],
      contentItems: Array.isArray(body.deletedIds?.contentItems) ? body.deletedIds.contentItems : prev.deletedIds?.contentItems || [],
    };
    const nextVersion = Math.max(Number(body.version) || Date.now(), Number(prev.version) || 0);
    const nextUpdatedAt = Math.max(Number(body.updatedAt) || Date.now(), Number(prev.updatedAt) || 0);
    const next: ServerCatalogSnapshot = {
      version: nextVersion,
      updatedAt: nextUpdatedAt,
      courses: Array.isArray(body.courses)
        ? mergeServerCatalogEntities(prev.courses, body.courses, deletedIds.courses)
        : prev.courses,
      sections: Array.isArray(body.sections)
        ? mergeServerCatalogEntities(prev.sections, body.sections, deletedIds.sections)
        : prev.sections,
      resources: Array.isArray(body.resources)
        ? mergeServerCatalogEntities(prev.resources, body.resources, deletedIds.resources)
        : prev.resources,
      contentItems: Array.isArray(body.contentItems)
        ? mergeServerCatalogEntities(prev.contentItems, body.contentItems, deletedIds.contentItems)
        : prev.contentItems,
      deletedIds,
    };
    serverCatalogSnapshotCache = next;
    fs.writeFile(catalogSnapshotFilePath, JSON.stringify(next), 'utf-8', () => {});
    broadcastPlatformSyncUpdate('catalog', next.version);
    if (Array.isArray(next.courses) && next.courses.length > 0) {
      void Promise.all(
        next.courses.map((c: any) => cacheServerCourseCover(c?.id, c?.imageUrl, c?.imageVersion || next.version))
      )
        .then((entries) => {
          let maxCoverVer = 0;
          entries.forEach((e) => {
            if (e?.updatedAt) maxCoverVer = Math.max(maxCoverVer, e.updatedAt);
          });
          if (maxCoverVer > platformSyncVersions.coversVersion) {
            broadcastPlatformSyncUpdate('covers', maxCoverVer);
          }
        })
        .catch(() => {});
    }
    return res.json({ ok: true, version: next.version, updatedAt: next.updatedAt });
  } catch {
    return res.status(400).json({ ok: false });
  }
});

// Shared fallback persistent admin notifications snapshot (ensures notifications survive quota exhaustion for both new and existing students)
const notificationsSnapshotFilePath = path.join(uploadBaseDir, 'notifications_snapshot.json');
interface ServerNotificationsSnapshot {
  version: number;
  updatedAt: number;
  notifications: any[];
  deletedIds: string[];
}
let serverNotificationsSnapshotCache: ServerNotificationsSnapshot | null = (() => {
  try {
    if (fs.existsSync(notificationsSnapshotFilePath)) {
      const raw = fs.readFileSync(notificationsSnapshotFilePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ServerNotificationsSnapshot>;
      if (parsed && Array.isArray(parsed.notifications)) {
        return {
          version: Number(parsed.version) || 0,
          updatedAt: Number(parsed.updatedAt) || 0,
          notifications: parsed.notifications,
          deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
        };
      }
    }
  } catch {}
  return null;
})();

function parseNotifTs(item: any): number {
  const raw = item?.updatedAt || item?.createdAt;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function mergeServerNotifications(
  existing: any[],
  incoming: any[],
  deletedIds: string[] = []
): any[] {
  const deletedSet = new Set(deletedIds.filter((id) => typeof id === 'string' && Boolean(id.trim())));
  const map = new Map<string, any>();

  for (const item of existing) {
    if (item && typeof item.id === 'string' && item.id && !deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string' || !item.id || deletedSet.has(item.id)) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      map.set(item.id, parseNotifTs(item) >= parseNotifTs(prev) ? { ...prev, ...item } : prev);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const tb = Date.parse(String(b?.createdAt || '')) || 0;
    const ta = Date.parse(String(a?.createdAt || '')) || 0;
    return tb - ta;
  });
}

app.get('/api/notifications-snapshot', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!serverNotificationsSnapshotCache) {
    return res.json({
      ok: true,
      hasSnapshot: false,
      snapshot: {
        version: 0,
        updatedAt: 0,
        notifications: [],
        deletedIds: [],
      },
    });
  }
  return res.json({
    ok: true,
    hasSnapshot: true,
    snapshot: serverNotificationsSnapshotCache,
  });
});

app.post('/api/notifications-snapshot', (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const prev: ServerNotificationsSnapshot = serverNotificationsSnapshotCache || {
      version: 0,
      updatedAt: 0,
      notifications: [],
      deletedIds: [],
    };
    const incomingList = Array.isArray(body.notifications) ? body.notifications : [];
    const incomingIds = new Set(
      incomingList
        .map((n: any) => (typeof n?.id === 'string' ? n.id.trim() : ''))
        .filter(Boolean)
    );
    const bodyDeleted = Array.isArray(body.deletedIds) ? body.deletedIds : [];
    const bodyRemoved = Array.isArray(body.removedIds) ? body.removedIds : [];
    const removedSet = new Set(
      bodyRemoved.filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim()))
    );

    const nextDeleted = Array.from(
      new Set([
        ...prev.deletedIds.filter((id) => !incomingIds.has(id) || removedSet.has(id)),
        ...bodyDeleted.filter((id: unknown): id is string => typeof id === 'string' && Boolean(id.trim())),
        ...Array.from(removedSet),
      ])
    ).slice(-300);

    const nextNotifications = mergeServerNotifications(
      prev.notifications,
      incomingList,
      nextDeleted
    );

    const next: ServerNotificationsSnapshot = {
      version: Math.max(Number(body.version) || Date.now(), prev.version || 0),
      updatedAt: Math.max(Number(body.updatedAt) || Date.now(), prev.updatedAt || 0),
      notifications: nextNotifications,
      deletedIds: nextDeleted,
    };

    serverNotificationsSnapshotCache = next;
    fs.writeFile(notificationsSnapshotFilePath, JSON.stringify(next), 'utf-8', () => {});
    broadcastPlatformSyncUpdate('notifications', next.version);
    return res.json({ ok: true, snapshot: next });
  } catch {
    return res.status(400).json({ ok: false });
  }
});

if (serverNotificationsSnapshotCache?.version) {
  platformSyncVersions.notificationsVersion = Number(serverNotificationsSnapshotCache.version) || 0;
}

// Persistent Course Cover Images Vault (saves uploaded & external course cover images on disk + metadata so old & new students never lose course covers)
const courseCoversFilePath = path.join(uploadBaseDir, 'course_covers.json');
interface ServerCourseCoverEntry {
  courseId: string;
  imageUrl: string;
  localFileName?: string;
  mimeType?: string;
  dataUrl?: string;
  serverImageUrl: string;
  updatedAt: number;
}

function buildVersionedServerCoverUrl(courseId: string, updatedAt: number): string {
  return `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${updatedAt}`;
}

function cleanupOldCourseCoverFiles(safeId: string, keepFileName?: string) {
  try {
    const prefix = `course_cover_${safeId}.`;
    const files = fs.readdirSync(imagesDir);
    for (const f of files) {
      if (f.startsWith(prefix) && f !== keepFileName) {
        try {
          fs.unlinkSync(path.join(imagesDir, f));
        } catch {}
      }
    }
  } catch {}
}

const serverCourseCoversCache = new Map<string, ServerCourseCoverEntry>();
try {
  if (fs.existsSync(courseCoversFilePath)) {
    const raw = fs.readFileSync(courseCoversFilePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.values(parsed as Record<string, ServerCourseCoverEntry>).forEach((entry) => {
        if (entry?.courseId) {
          const ts = Number(entry.updatedAt) || Date.now();
          const versionedUrl = buildVersionedServerCoverUrl(entry.courseId, ts);
          serverCourseCoversCache.set(entry.courseId, {
            ...entry,
            updatedAt: ts,
            serverImageUrl: versionedUrl,
          });
          platformSyncVersions.coversVersion = Math.max(platformSyncVersions.coversVersion, ts);
        }
      });
    }
  }
} catch {}

function saveCourseCoversMetadataToDisk() {
  try {
    const obj: Record<string, ServerCourseCoverEntry> = {};
    serverCourseCoversCache.forEach((val, key) => {
      obj[key] = val;
    });
    const tmpPath = `${courseCoversFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf-8');
    fs.renameSync(tmpPath, courseCoversFilePath);
  } catch {}
}

function getExtFromImageMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('svg')) return 'svg';
  return 'jpg';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) {
    return true;
  }
  const parts = clean.split('.').map((n) => Number(n));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isSafeExternalImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateOrReservedIp(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function isSafeExternalImageHostResolved(rawUrl: string): Promise<boolean> {
  if (!isSafeExternalImageUrl(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const lookedUp = await Promise.race([
      dns.lookup(host, { all: true }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (Array.isArray(lookedUp) && lookedUp.length > 0) {
      return lookedUp.every((rec) => !isPrivateOrReservedIp(rec.address));
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeExternalImageFetchTargets(rawUrl: string): string[] {
  let clean = rawUrl.trim();
  if (
    clean &&
    !clean.startsWith('http://') &&
    !clean.startsWith('https://') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(clean)
  ) {
    clean = `https://${clean}`;
  }
  const targets: string[] = [];
  const pushTarget = (u: string) => {
    if (u && !targets.includes(u)) targets.push(u);
  };

  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const driveId = fileMatch?.[1] || u.searchParams.get('id') || '';
      if (driveId) {
        pushTarget(`https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`);
        pushTarget(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`);
      }
    }
    if (host.includes('dropbox.com')) {
      const dbUrl = new URL(clean);
      dbUrl.searchParams.delete('dl');
      dbUrl.searchParams.set('raw', '1');
      pushTarget(dbUrl.toString());
    }
  } catch {}

  pushTarget(clean);
  return targets;
}

function detectImageMimeFromBuffer(buffer: Buffer, headerMime: string): string | null {
  const ctype = (headerMime || '').toLowerCase().split(';')[0].trim();
  if (ctype.startsWith('image/')) return ctype;
  if (!buffer || buffer.length < 4) return null;

  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
    return 'image/gif';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    /^(?:avif|avis|heic|mif1)/i.test(buffer.subarray(8, 12).toString('ascii'))
  ) {
    return 'image/avif';
  }
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return 'image/x-icon';
  }
  const head = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'image/svg+xml';
  }
  return null;
}

function extractImageUrlFromHtml(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
    /<img[^>]+id=["'](?:main-image|image|full-image|direct-image)[^"']*["'][^>]+src=["']([^"']+)["']/i,
    /<img[^>]+src=["']([^"']+\.(?:png|jpe?g|webp|gif|avif|bmp)(?:\?[^"']*)?)["']/i,
  ];
  for (const rx of patterns) {
    const match = html.match(rx);
    if (match?.[1]) {
      try {
        const resolved = new URL(match[1].replace(/&amp;/g, '&').trim(), baseUrl).toString();
        if (isSafeExternalImageUrl(resolved)) {
          return resolved;
        }
      } catch {}
    }
  }
  return null;
}

const proxiedImageMemoryCache = new Map<
  string,
  { buffer: Buffer; mimeType: string; cachedAt: number }
>();
const PROXY_IMAGE_TTL_MS = 10 * 60 * 1000;
const MAX_PROXY_IMAGE_ENTRIES = 40;

async function fetchExternalImageBuffer(
  rawUrl: string,
  depth = 0
): Promise<{ buffer: Buffer; mimeType: string; resolvedUrl: string } | null> {
  if (depth > 4) return null;
  const candidates = depth === 0 ? normalizeExternalImageFetchTargets(rawUrl) : [rawUrl];

  for (const candidateUrl of candidates) {
    if (!(await isSafeExternalImageHostResolved(candidateUrl))) continue;
    let currentUrl = candidateUrl;

    try {
      for (let hop = 0; hop <= 4; hop++) {
        if (!(await isSafeExternalImageHostResolved(currentUrl))) break;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          },
        }).finally(() => clearTimeout(timer));

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }

        if (!resp.ok) break;
        const rawCtype = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
        const arrBuf = await resp.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) break;

        const detectedMime = detectImageMimeFromBuffer(buffer, rawCtype);
        if (detectedMime) {
          return { buffer, mimeType: detectedMime, resolvedUrl: currentUrl };
        }

        if (rawCtype.includes('text/html') || rawCtype === '' || rawCtype.includes('application/xhtml')) {
          const htmlSample = buffer.subarray(0, 128 * 1024).toString('utf8');
          const extracted = extractImageUrlFromHtml(htmlSample, currentUrl);
          if (extracted && extracted !== currentUrl) {
            const nested = await fetchExternalImageBuffer(extracted, depth + 1);
            if (nested) return nested;
          }
        }
        break;
      }
    } catch {}
  }

  return null;
}

async function cacheServerCourseCover(
  courseId?: string,
  rawImageUrl?: string,
  incomingVersion?: number | string
): Promise<ServerCourseCoverEntry | null> {
  if (!courseId || !rawImageUrl || typeof courseId !== 'string' || typeof rawImageUrl !== 'string') {
    return null;
  }
  const cleanId = courseId.trim();
  const cleanUrl = rawImageUrl.trim();
  if (!cleanId || !cleanUrl) return null;

  const safeId = cleanId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const existing = serverCourseCoversCache.get(cleanId);
  const parsedIncomingVer = Number(incomingVersion) || 0;
  const urlChanged = Boolean(existing && existing.imageUrl !== cleanUrl);
  const versionAdvanced = Boolean(existing && parsedIncomingVer > (Number(existing.updatedAt) || 0));

  if (existing && !urlChanged && !versionAdvanced && existing.localFileName) {
    const existingDiskPath = path.join(imagesDir, path.basename(existing.localFileName));
    if (fs.existsSync(existingDiskPath)) {
      const ts = Number(existing.updatedAt) || Date.now();
      const versioned = buildVersionedServerCoverUrl(cleanId, ts);
      if (existing.serverImageUrl !== versioned || existing.updatedAt !== ts) {
        const refreshed: ServerCourseCoverEntry = {
          ...existing,
          updatedAt: ts,
          serverImageUrl: versioned,
        };
        serverCourseCoversCache.set(cleanId, refreshed);
        saveCourseCoversMetadataToDisk();
        return refreshed;
      }
      return existing;
    }
  }

  const nextVersion = Math.max(parsedIncomingVer, Date.now(), Number(existing?.updatedAt || 0) + (urlChanged ? 1 : 0));
  const serverImageUrl = buildVersionedServerCoverUrl(cleanId, nextVersion);

  const syncCoverIntoServerCatalog = (entry: ServerCourseCoverEntry) => {
    if (!serverCatalogSnapshotCache || !Array.isArray(serverCatalogSnapshotCache.courses)) return;
    let updatedCatalogCourse = false;
    serverCatalogSnapshotCache.courses = serverCatalogSnapshotCache.courses.map((c: any) => {
      if (c?.id === cleanId) {
        if (c.imageUrl !== entry.imageUrl || (Number(c.imageVersion) || 0) < entry.updatedAt) {
          updatedCatalogCourse = true;
          return {
            ...c,
            imageUrl: entry.imageUrl,
            imageVersion: entry.updatedAt,
          };
        }
      }
      return c;
    });
    if (updatedCatalogCourse) {
      serverCatalogSnapshotCache.version = Math.max(Number(serverCatalogSnapshotCache.version) || 0, entry.updatedAt);
      serverCatalogSnapshotCache.updatedAt = Math.max(Number(serverCatalogSnapshotCache.updatedAt) || 0, entry.updatedAt);
      fs.writeFile(catalogSnapshotFilePath, JSON.stringify(serverCatalogSnapshotCache), 'utf-8', () => {});
    }
  };

  // Case 1: Inline Data URI uploaded from Admin device
  const dataUriMatch = cleanUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (dataUriMatch) {
    try {
      const mimeType = dataUriMatch[1].toLowerCase();
      const buffer = Buffer.from(dataUriMatch[2], 'base64');
      if (buffer.length > 0 && buffer.length <= 6 * 1024 * 1024) {
        const ext = getExtFromImageMime(mimeType);
        const fileName = `course_cover_${safeId}.${ext}`;
        cleanupOldCourseCoverFiles(safeId, fileName);
        fs.writeFileSync(path.join(imagesDir, fileName), buffer);
        const entry: ServerCourseCoverEntry = {
          courseId: cleanId,
          imageUrl: cleanUrl,
          localFileName: fileName,
          mimeType,
          dataUrl: cleanUrl.length <= 360_000 ? cleanUrl : undefined,
          serverImageUrl,
          updatedAt: nextVersion,
        };
        serverCourseCoversCache.set(cleanId, entry);
        saveCourseCoversMetadataToDisk();
        syncCoverIntoServerCatalog(entry);
        return entry;
      }
    } catch {}
  }

  // Case 2: Local server upload path (/uploads/...) -> vault directly onto course cover file
  if (cleanUrl.startsWith('/uploads/')) {
    try {
      const rel = cleanUrl.split('?')[0].replace(/^\/uploads\//, '');
      const absCandidate = path.resolve(uploadBaseDir, rel);
      if (absCandidate.startsWith(uploadBaseDir) && fs.existsSync(absCandidate)) {
        const buffer = fs.readFileSync(absCandidate);
        if (buffer.length > 0 && buffer.length <= 6 * 1024 * 1024) {
          const mimeType = normalizeServedMimeType('', absCandidate);
          const ext = getExtFromImageMime(mimeType);
          const fileName = `course_cover_${safeId}.${ext}`;
          cleanupOldCourseCoverFiles(safeId, fileName);
          fs.writeFileSync(path.join(imagesDir, fileName), buffer);
          const inlineFallback =
            buffer.length <= 240_000 ? `data:${mimeType};base64,${buffer.toString('base64')}` : undefined;
          const entry: ServerCourseCoverEntry = {
            courseId: cleanId,
            imageUrl: serverImageUrl,
            localFileName: fileName,
            mimeType,
            ...(inlineFallback ? { dataUrl: inlineFallback } : {}),
            serverImageUrl,
            updatedAt: nextVersion,
          };
          serverCourseCoversCache.set(cleanId, entry);
          saveCourseCoversMetadataToDisk();
          syncCoverIntoServerCatalog(entry);
          return entry;
        }
      }
    } catch {}
  }

  // Case 3: Pointing directly to our own /api/course-covers/:id/image -> keep existing vaulted file intact
  if (cleanUrl.startsWith('/api/course-covers/') && existing?.localFileName) {
    const existingDiskPath = path.join(imagesDir, path.basename(existing.localFileName));
    if (fs.existsSync(existingDiskPath)) {
      const ts = Math.max(Number(existing.updatedAt) || 0, parsedIncomingVer, Date.now());
      const keptEntry: ServerCourseCoverEntry = {
        ...existing,
        imageUrl: buildVersionedServerCoverUrl(cleanId, ts),
        serverImageUrl: buildVersionedServerCoverUrl(cleanId, ts),
        updatedAt: ts,
      };
      serverCourseCoversCache.set(cleanId, keptEntry);
      saveCourseCoversMetadataToDisk();
      syncCoverIntoServerCatalog(keptEntry);
      return keptEntry;
    }
  }

  // Case 4: External HTTP/HTTPS URL -> download cleanly via resilient fetcher and vault on server disk
  if (isSafeExternalImageUrl(cleanUrl)) {
    try {
      const fetched = await fetchExternalImageBuffer(cleanUrl);
      if (fetched && fetched.buffer.length > 0 && fetched.buffer.length <= 6 * 1024 * 1024) {
        const ext = getExtFromImageMime(fetched.mimeType);
        const fileName = `course_cover_${safeId}.${ext}`;
        cleanupOldCourseCoverFiles(safeId, fileName);
        fs.writeFileSync(path.join(imagesDir, fileName), fetched.buffer);
        const inlineFallback =
          fetched.buffer.length <= 240_000
            ? `data:${fetched.mimeType};base64,${fetched.buffer.toString('base64')}`
            : undefined;
        const entry: ServerCourseCoverEntry = {
          courseId: cleanId,
          imageUrl: cleanUrl,
          localFileName: fileName,
          mimeType: fetched.mimeType,
          ...(inlineFallback ? { dataUrl: inlineFallback } : {}),
          serverImageUrl,
          updatedAt: nextVersion,
        };
        serverCourseCoversCache.set(cleanId, entry);
        saveCourseCoversMetadataToDisk();
        syncCoverIntoServerCatalog(entry);
        return entry;
      }
    } catch {}
  }

  // Preserve valid local file if URL looks non-direct (.html webpage) or external download failed temporarily
  const cleanIsNonDirect = /\.(html?|php|aspx?|jsp)(\?.*|#.*)?$/i.test(cleanUrl);
  const preserveExistingLocal =
    Boolean(existing?.localFileName) &&
    (!urlChanged || cleanIsNonDirect);
  if (urlChanged && !cleanIsNonDirect) {
    cleanupOldCourseCoverFiles(safeId);
  }
  const fallbackEntry: ServerCourseCoverEntry = {
    courseId: cleanId,
    imageUrl: cleanUrl,
    ...(preserveExistingLocal && existing?.localFileName ? { localFileName: existing.localFileName } : {}),
    ...(preserveExistingLocal && existing?.mimeType ? { mimeType: existing.mimeType } : {}),
    ...(preserveExistingLocal && existing?.dataUrl ? { dataUrl: existing.dataUrl } : {}),
    serverImageUrl,
    updatedAt: nextVersion,
  };
  serverCourseCoversCache.set(cleanId, fallbackEntry);
  saveCourseCoversMetadataToDisk();
  syncCoverIntoServerCatalog(fallbackEntry);
  return fallbackEntry;
}

app.get('/api/course-covers', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const covers: Record<string, ServerCourseCoverEntry> = {};
  serverCourseCoversCache.forEach((entry, id) => {
    covers[id] = entry;
  });
  return res.json({ ok: true, covers, version: platformSyncVersions.coversVersion });
});

app.post('/api/course-covers', async (req: Request, res: Response) => {
  try {
    const incoming = Array.isArray(req.body?.covers)
      ? req.body.covers
      : req.body?.courseId
      ? [{ courseId: req.body.courseId, imageUrl: req.body.imageUrl, imageVersion: req.body.imageVersion }]
      : [];
    const results = await Promise.all(
      incoming
        .slice(0, 50)
        .map((item: any) =>
          cacheServerCourseCover(item?.courseId, item?.imageUrl, item?.imageVersion || item?.updatedAt)
        )
    );
    const covers: Record<string, ServerCourseCoverEntry> = {};
    let maxCoverVer = 0;
    results.forEach((entry) => {
      if (entry) {
        covers[entry.courseId] = entry;
        maxCoverVer = Math.max(maxCoverVer, Number(entry.updatedAt) || 0);
      }
    });
    if (maxCoverVer > 0) {
      broadcastPlatformSyncUpdate('covers', maxCoverVer);
    }
    return res.json({ ok: true, covers, version: platformSyncVersions.coversVersion });
  } catch {
    return res.status(400).json({ ok: false });
  }
});

app.get('/api/course-covers/:courseId/image', async (req: Request, res: Response) => {
  const courseId = String(req.params.courseId || '').trim();
  if (!courseId) return res.status(404).end();

  let entry = serverCourseCoversCache.get(courseId);
  if (!entry && serverCatalogSnapshotCache?.courses) {
    const foundCourse = serverCatalogSnapshotCache.courses.find((c: any) => c?.id === courseId);
    if (foundCourse?.imageUrl) {
      entry =
        (await cacheServerCourseCover(
          courseId,
          foundCourse.imageUrl,
          foundCourse.imageVersion || serverCatalogSnapshotCache.version
        )) || undefined;
    }
  }
  if (!entry && courseId === 'course_default_1') {
    entry =
      (await cacheServerCourseCover(
        'course_default_1',
        'https://x02.me/i/A1MkePd.png',
        1796835461497
      )) || undefined;
  }

  const reqVersion = typeof req.query.v === 'string' ? req.query.v.trim() : '';
  const hasMatchingVersion = Boolean(reqVersion && entry?.updatedAt && reqVersion === String(entry.updatedAt));
  const cacheHeader = hasMatchingVersion
    ? 'public, max-age=31536000, immutable'
    : 'no-cache, no-store, must-revalidate';

  if (entry?.localFileName) {
    const diskPath = path.join(imagesDir, path.basename(entry.localFileName));
    if (fs.existsSync(diskPath)) {
      res.setHeader('Content-Type', entry.mimeType || 'image/jpeg');
      res.setHeader('Cache-Control', cacheHeader);
      return res.sendFile(diskPath);
    }
  }

  if (entry?.dataUrl) {
    const m = entry.dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (m) {
      res.setHeader('Content-Type', m[1]);
      res.setHeader('Cache-Control', cacheHeader);
      return res.send(Buffer.from(m[2], 'base64'));
    }
  }

  if (entry?.imageUrl && isSafeExternalImageUrl(entry.imageUrl)) {
    const refreshed = await cacheServerCourseCover(courseId, entry.imageUrl, entry.updatedAt);
    if (refreshed?.localFileName) {
      const diskPath = path.join(imagesDir, path.basename(refreshed.localFileName));
      if (fs.existsSync(diskPath)) {
        res.setHeader('Content-Type', refreshed.mimeType || 'image/jpeg');
        res.setHeader(
          'Cache-Control',
          reqVersion && reqVersion === String(refreshed.updatedAt)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache, no-store, must-revalidate'
        );
        return res.sendFile(diskPath);
      }
    }
  }

  return res.status(404).end();
});

app.get('/api/image-proxy', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl || !isSafeExternalImageUrl(rawUrl)) {
    return res.status(400).end();
  }

  const cached = proxiedImageMemoryCache.get(rawUrl);
  if (cached && Date.now() - cached.cachedAt < PROXY_IMAGE_TTL_MS) {
    res.setHeader('Content-Type', cached.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    return res.send(cached.buffer);
  }

  const fetched = await fetchExternalImageBuffer(rawUrl);
  if (!fetched) {
    return res.status(404).end();
  }

  if (proxiedImageMemoryCache.size >= MAX_PROXY_IMAGE_ENTRIES) {
    const oldestKey = proxiedImageMemoryCache.keys().next().value;
    if (oldestKey) proxiedImageMemoryCache.delete(oldestKey);
  }
  proxiedImageMemoryCache.set(rawUrl, {
    buffer: fetched.buffer,
    mimeType: fetched.mimeType,
    cachedAt: Date.now(),
  });

  res.setHeader('Content-Type', fetched.mimeType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  return res.send(fetched.buffer);
});

app.options('/api/pdf-proxy', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return res.status(204).end();
});

app.get('/api/pdf-proxy', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl || !isSafeExternalImageUrl(rawUrl)) {
    return res.status(400).end();
  }

  const cached = proxiedPdfMemoryCache.get(rawUrl);
  if (cached && Date.now() - cached.cachedAt < PROXY_PDF_TTL_MS) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    return res.send(cached.buffer);
  }

  const fetched = await fetchExternalPdfBuffer(rawUrl);
  if (!fetched) {
    return res.status(404).end();
  }

  if (proxiedPdfMemoryCache.size >= MAX_PROXY_PDF_ENTRIES) {
    const oldestKey = proxiedPdfMemoryCache.keys().next().value;
    if (oldestKey) proxiedPdfMemoryCache.delete(oldestKey);
  }
  proxiedPdfMemoryCache.set(rawUrl, {
    buffer: fetched.buffer,
    mimeType: fetched.mimeType,
    cachedAt: Date.now(),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  return res.send(fetched.buffer);
});

async function startServer() {
  // Raad AI server-side endpoint (Gemini Interactions API + optional Telegram feedback)
  app.options('/api/raad-ai', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(204).end();
  });

  app.post('/api/raad-ai', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const result = await handleRaadAiRequest({
        method: req.method,
        body: req.body,
        headers: req.headers,
        remoteAddress: req.socket?.remoteAddress || '',
      });
      return res.status(result.status).json(result.body);
    } catch (err) {
      console.error('[Server /api/raad-ai] Error:', err instanceof Error ? err.message : err);
      return res.status(500).json({
        ok: false,
        error: 'حدث خطأ داخلي غير متوقع في رعد AI.',
      });
    }
  });

  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 15 * 60 * 1000;

  const applyNoStoreHtmlHeaders = (res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  };

  if (!isProd) {
    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        (req.path === '/' ||
          req.path === '/index.html' ||
          req.path === '/version.json' ||
          (!req.path.startsWith('/api/') && !req.path.includes('.')))
      ) {
        applyNoStoreHtmlHeaders(res);
      }
      next();
    });
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || filePath.endsWith('version.json')) {
            applyNoStoreHtmlHeaders(res);
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('/{*splat}', (_req, res) => {
      applyNoStoreHtmlHeaders(res);
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
    // Pre-warm Telegram bot token cache so first Telegram login executes in milliseconds
    void getTelegramBotToken().catch(() => {});
  });
}

startServer().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
