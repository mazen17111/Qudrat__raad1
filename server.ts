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
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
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
const FIRESTORE_QUOTA_BACKOFF_MS = 60 * 60 * 1000; // 1 hour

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
  firestoreQuotaBackoffUntil = Date.now() + FIRESTORE_QUOTA_BACKOFF_MS;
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
    telegramDb = getFirestore(fbApp, firebaseConfig.firestoreDatabaseId);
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
}

const studentLifecyclePath = path.join(uploadBaseDir, '.student-lifecycle.json');
const studentLifecycleRegistry: StudentLifecycleRegistry = {
  permanentBans: { emails: {}, telegramIds: {}, userIds: {} },
  normalDeletes: { emails: {}, telegramIds: {}, userIds: {} },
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

function parseIsoMs(iso?: unknown): number {
  if (typeof iso === 'number' && Number.isFinite(iso)) return iso;
  if (typeof iso !== 'string' || !iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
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

  purgePhoneLinksForUser(tgIdStr || null, targetUserId || null);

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

function persistTelegramUserEntry(user: any) {
  if (!user || !user.telegramId) return;
  const key = String(user.telegramId).trim();
  if (!key) return;
  telegramUsersCache.set(key, user);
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
}

loadLocalTelegramUsersCache();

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

// ================= TELEGRAM BOT MESSAGING, PHONE LINKING & LOGIN SESSIONS =================

const TELEGRAM_BOT_USERNAME = 'Ra3d6_bot';
let resolvedBotUsername = TELEGRAM_BOT_USERNAME;
const TELEGRAM_WELCOME_MESSAGE =
  'تم تسجيل دخولك بنجاح لمنصة أقسام رعد طريقك للمئوية بإذن الله 🌹';
const TELEGRAM_SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function normalizePhoneNumber(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '')
    .trim();
  if (!s) return null;
  if (s.startsWith('00')) {
    s = '+' + s.slice(2);
  }
  if (!s.startsWith('+')) {
    if (/^05\d{8}$/.test(s)) {
      s = '+966' + s.slice(1);
    } else if (/^5\d{8}$/.test(s)) {
      s = '+966' + s;
    } else if (/^9665\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^01[0125]\d{8}$/.test(s)) {
      s = '+20' + s.slice(1);
    } else if (/^201[0125]\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^\d{8,15}$/.test(s)) {
      s = '+' + s;
    }
  }
  const digits = s.startsWith('+') ? s.slice(1) : s;
  if (!/^\d{8,15}$/.test(digits)) return null;
  return '+' + digits;
}

interface TelegramPhoneLink {
  phone: string;
  telegramId: string;
  chatId: string;
  userId?: string;
  name?: string;
  username?: string;
  updatedAt: string;
}

const telegramPhoneIndexPath = path.join(uploadBaseDir, '.telegram-phone-index.json');
const telegramPhoneIndex = new Map<string, TelegramPhoneLink>();

function loadTelegramPhoneIndex() {
  try {
    if (fs.existsSync(telegramPhoneIndexPath)) {
      const parsed = JSON.parse(fs.readFileSync(telegramPhoneIndexPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object' && (v as any).telegramId) {
            telegramPhoneIndex.set(k, v as TelegramPhoneLink);
          }
        }
      }
    }
  } catch (err: any) {
    console.warn('[Telegram Phone Index] Could not load:', err.message);
  }
}

function saveTelegramPhoneIndex() {
  try {
    const obj: Record<string, TelegramPhoneLink> = {};
    telegramPhoneIndex.forEach((val, key) => {
      obj[key] = val;
    });
    const tmpPath = `${telegramPhoneIndexPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmpPath, telegramPhoneIndexPath);
  } catch (err: any) {
    console.warn('[Telegram Phone Index] Could not save:', err.message);
  }
}

function recordTelegramPhoneLink(entry: {
  phone?: string | null;
  telegramId: string | number;
  chatId?: string | number;
  userId?: string;
  name?: string;
  username?: string;
}) {
  const norm = normalizePhoneNumber(entry.phone);
  const tgId = String(entry.telegramId || '').trim();
  const chatId = String(entry.chatId || tgId).trim();
  if (!norm || !tgId || !chatId) return;
  telegramPhoneIndex.set(norm, {
    phone: norm,
    telegramId: tgId,
    chatId,
    userId: entry.userId,
    name: entry.name,
    username: entry.username,
    updatedAt: new Date().toISOString(),
  });
  saveTelegramPhoneIndex();
}

function purgePhoneLinksForUser(telegramId?: string | null, userId?: string | null) {
  let changed = false;
  for (const [phoneKey, entry] of telegramPhoneIndex.entries()) {
    if (
      (telegramId && entry.telegramId === telegramId) ||
      (userId && entry.userId === userId)
    ) {
      telegramPhoneIndex.delete(phoneKey);
      changed = true;
    }
  }
  if (changed) {
    saveTelegramPhoneIndex();
  }
}

loadTelegramPhoneIndex();

function sanitizeAllowedReturnOrigin(rawOrigin?: unknown, req?: Request): string {
  const candidates: string[] = [];
  if (typeof rawOrigin === 'string' && rawOrigin.trim()) {
    candidates.push(rawOrigin.trim());
  }
  const headerOrigin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  if (headerOrigin) candidates.push(headerOrigin);
  const forwardedHost = String(
    req?.headers?.['x-forwarded-host'] || req?.headers?.host || ''
  ).trim();
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || 'https')
    .split(',')[0]
    .trim();
  if (forwardedHost) {
    candidates.push(`${forwardedProto === 'http' ? 'http' : 'https'}://${forwardedHost}`);
  }

  for (const cand of candidates) {
    try {
      const parsed = new URL(cand);
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
        continue;
      }
      const isAllowed =
        host === 'qudrat-raad1.vercel.app' ||
        host.endsWith('.vercel.app') ||
        host.endsWith('.run.app') ||
        isLocal ||
        (forwardedHost && host === forwardedHost.split(':')[0].toLowerCase());
      if (isAllowed) {
        return parsed.origin;
      }
    } catch {}
  }
  return '';
}

function getEffectiveSigningKey(): string {
  const base = process.env.SESSION_SECRET || cachedBotToken || TELEGRAM_SESSION_SIGNING_KEY;
  return crypto.createHash('sha256').update(`raad_tg_proof:${base}`).digest('hex');
}

function signTelegramSessionProof(userId: string, telegramId: string): string {
  return crypto
    .createHmac('sha256', getEffectiveSigningKey())
    .update(`${userId}:${telegramId}`)
    .digest('hex');
}

function verifyTelegramSessionProof(userId: string, telegramId: string, proof: string): boolean {
  if (!userId || !telegramId || !proof || !/^[a-f0-9]{64}$/i.test(proof)) return false;
  const expected = signTelegramSessionProof(userId, telegramId);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(proof.toLowerCase(), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function telegramBotApi<T = any>(
  botToken: string,
  method: string,
  payload?: Record<string, any>,
  timeoutMs = 5500
): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  return new Promise((resolve) => {
    const bodyStr = payload ? JSON.stringify(payload) : '{}';
    const req = https.request(
      {
        hostname: 'api.telegram.org',
        port: 443,
        path: `/bot${botToken}/${method}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
        timeout: timeoutMs,
      },
      (resp) => {
        const chunks: Buffer[] = [];
        resp.on('data', (c: Buffer) => chunks.push(c));
        resp.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            resolve(parsed);
          } catch {
            resolve({ ok: false, error_code: resp.statusCode || 500, description: 'Invalid JSON response' });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Telegram API timeout'));
    });
    req.on('error', (err) => {
      resolve({ ok: false, error_code: 500, description: err?.message || 'Network error' });
    });
    req.write(bodyStr);
    req.end();
  });
}

const recentWelcomeSentMap = new Map<string, number>();

async function sendTelegramWelcomeMessage(
  botToken: string,
  chatId: string | number,
  extraOptions?: {
    removeKeyboard?: boolean;
    force?: boolean;
    returnOrigin?: string;
    sessionToken?: string;
  }
): Promise<boolean> {
  const cid = String(chatId || '').trim();
  if (!botToken || !cid) return false;
  const now = Date.now();
  const prev = recentWelcomeSentMap.get(cid) || 0;
  if (!extraOptions?.force && now - prev < 5000) {
    return true;
  }
  recentWelcomeSentMap.set(cid, now);
  if (recentWelcomeSentMap.size > 1000) {
    for (const [k, ts] of recentWelcomeSentMap.entries()) {
      if (now - ts > 60000) recentWelcomeSentMap.delete(k);
    }
  }
  const payload: Record<string, any> = {
    chat_id: cid,
    text: TELEGRAM_WELCOME_MESSAGE,
  };
  if (extraOptions?.returnOrigin && extraOptions?.sessionToken) {
    payload.reply_markup = {
      inline_keyboard: [
        [
          {
            text: '🚀 العودة للمنصة وإكمال الدخول',
            url: `${extraOptions.returnOrigin}/?tg_bot_session=${encodeURIComponent(extraOptions.sessionToken)}`,
          },
        ],
      ],
    };
  } else if (extraOptions?.removeKeyboard) {
    payload.reply_markup = { remove_keyboard: true };
  }
  const res = await telegramBotApi(botToken, 'sendMessage', payload);
  if (!res.ok) {
    console.warn(`[Telegram Bot] sendWelcome failed for ${cid}:`, res.error_code, res.description);
  }
  return Boolean(res.ok);
}

// Resolve or provision a Telegram student (Cache-first: 0 repeated Firestore reads for known users)
async function resolveOrCreateTelegramStudent(params: {
  telegramId: string | number;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  chatId?: string | number;
  phone?: string;
}): Promise<{ user: any; blocked?: boolean; permanent?: boolean }> {
  const telegramIdStr = String(params.telegramId).trim();
  const firstName = (params.firstName || '').trim();
  const lastName = (params.lastName || '').trim();
  const username = (params.username || '').trim();
  const photoUrl = (params.photoUrl || '').trim();
  const resolvedChatId = params.chatId ? String(params.chatId).trim() : '';
  const resolvedPhone = normalizePhoneNumber(params.phone) || '';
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
      const updatedCached = {
        ...cached,
        name: (firstName || lastName) ? fullName : (cached.name || fullName),
        telegramId: telegramIdStr,
        telegramUsername: username || cached.telegramUsername || '',
        photoUrl: photoUrl || cached.photoUrl || '',
        telegramChatId: resolvedChatId || cached.telegramChatId || '',
        phone: resolvedPhone || cached.phone || '',
        lastLoginAt: nowIso,
      };

      // Only write changed profile fields to Firestore if backed by a real doc ID & changed
      if (
        telegramDb &&
        !isServerFirestoreQuotaBackedOff() &&
        cached.id &&
        !String(cached.id).startsWith('tg_')
      ) {
        const diffPayload: Record<string, any> = {};
        if (updatedCached.name !== (cached.name || '')) diffPayload.name = updatedCached.name;
        if (updatedCached.telegramUsername !== (cached.telegramUsername || '')) {
          diffPayload.telegramUsername = updatedCached.telegramUsername;
        }
        if (updatedCached.photoUrl !== (cached.photoUrl || '')) diffPayload.photoUrl = updatedCached.photoUrl;
        if (resolvedChatId && resolvedChatId !== String(cached.telegramChatId || '')) {
          diffPayload.telegramChatId = resolvedChatId;
        }
        if (resolvedPhone && resolvedPhone !== String(cached.phone || '')) {
          diffPayload.phone = resolvedPhone;
        }
        if (Object.keys(diffPayload).length > 0) {
          diffPayload.lastLoginAt = nowIso;
          updateDoc(doc(telegramDb, 'users', String(cached.id)), diffPayload)
            .catch((e) => noteServerFirestoreError(e));
        }
      }

      persistTelegramUserEntry(updatedCached);
      if (updatedCached.phone && (resolvedChatId || updatedCached.telegramChatId)) {
        recordTelegramPhoneLink({
          phone: updatedCached.phone,
          telegramId: telegramIdStr,
          chatId: resolvedChatId || updatedCached.telegramChatId,
          userId: updatedCached.id,
          name: updatedCached.name,
          username: updatedCached.telegramUsername,
        });
      }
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

      if (banSnap && banSnap.exists()) {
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
        const resolvedUser = {
          ...existingData,
          id: userDoc.id,
          name: (firstName || lastName) ? fullName : (existingData.name || fullName),
          telegramId: telegramIdStr,
          telegramUsername: username || existingData.telegramUsername || '',
          photoUrl: photoUrl || existingData.photoUrl || '',
          telegramChatId: resolvedChatId || existingData.telegramChatId || '',
          phone: resolvedPhone || existingData.phone || '',
          lastLoginAt: nowIso,
        };

        const updatePayload: Record<string, any> = {};
        if (resolvedUser.name && resolvedUser.name !== (existingData.name || '')) {
          updatePayload.name = resolvedUser.name;
        }
        if (resolvedUser.telegramUsername && resolvedUser.telegramUsername !== (existingData.telegramUsername || '')) {
          updatePayload.telegramUsername = resolvedUser.telegramUsername;
        }
        if (resolvedUser.photoUrl && resolvedUser.photoUrl !== (existingData.photoUrl || '')) {
          updatePayload.photoUrl = resolvedUser.photoUrl;
        }
        if (resolvedChatId && resolvedChatId !== String(existingData.telegramChatId || '')) {
          updatePayload.telegramChatId = resolvedChatId;
        }
        if (resolvedPhone && resolvedPhone !== String(existingData.phone || '')) {
          updatePayload.phone = resolvedPhone;
        }

        if (Object.keys(updatePayload).length > 0) {
          updatePayload.lastLoginAt = nowIso;
          // Non-blocking profile sync so Telegram login returns immediately
          updateDoc(doc(telegramDb, 'users', userDoc.id), updatePayload).catch((e) =>
            noteServerFirestoreError(e)
          );
        }

        persistTelegramUserEntry(resolvedUser);
        if (resolvedUser.phone && (resolvedChatId || resolvedUser.telegramChatId)) {
          recordTelegramPhoneLink({
            phone: resolvedUser.phone,
            telegramId: telegramIdStr,
            chatId: resolvedChatId || resolvedUser.telegramChatId,
            userId: resolvedUser.id,
            name: resolvedUser.name,
            username: resolvedUser.telegramUsername,
          });
        }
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
        phone: resolvedPhone,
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

      addDoc(collection(telegramDb, 'folders'), {
        userId: newDocRef.id,
        courseId: 'course_default_1',
        title: 'مجلد الاخطاء',
        isDefaultMistakesFolder: true,
        createdAt: nowIso,
      }).catch((e) => noteServerFirestoreError(e));

      const createdUser = { ...newUserData, id: newDocRef.id };
      persistTelegramUserEntry(createdUser);
      if (resolvedPhone && resolvedChatId) {
        recordTelegramPhoneLink({
          phone: resolvedPhone,
          telegramId: telegramIdStr,
          chatId: resolvedChatId,
          userId: createdUser.id,
          name: createdUser.name,
          username: createdUser.telegramUsername,
        });
      }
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
    phone: resolvedPhone,
    photoUrl,
    createdAt: nowIso,
    lastLoginAt: nowIso,
  };
  persistTelegramUserEntry(fallbackUser);
  if (resolvedPhone && resolvedChatId) {
    recordTelegramPhoneLink({
      phone: resolvedPhone,
      telegramId: telegramIdStr,
      chatId: resolvedChatId,
      userId: fallbackUser.id,
      name: fallbackUser.name,
      username: fallbackUser.telegramUsername,
    });
  }
  return { user: fallbackUser };
}

interface TelegramLoginSession {
  token: string;
  phone?: string;
  returnOrigin?: string;
  expectedTelegramId?: string;
  status: 'pending' | 'verified' | 'blocked' | 'expired';
  createdAt: number;
  expiresAt: number;
  directMessageSent?: boolean;
  user?: any;
  sessionProof?: string;
  error?: string;
}

function syncLoginSessionToFirestore(session: TelegramLoginSession) {
  if (!telegramDb || isServerFirestoreQuotaBackedOff() || !session?.token) return;
  const payload: Record<string, any> = {
    token: session.token,
    phone: session.phone || '',
    returnOrigin: session.returnOrigin || '',
    expectedTelegramId: session.expectedTelegramId || '',
    status: session.status,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    directMessageSent: Boolean(session.directMessageSent),
  };
  if (session.user) payload.user = session.user;
  if (session.sessionProof) payload.sessionProof = session.sessionProof;
  if (session.error) payload.error = session.error;
  setDoc(doc(telegramDb, 'telegram_login_sessions', session.token), payload, { merge: true }).catch(
    (e) => noteServerFirestoreError(e)
  );
}

const telegramLoginSessions = new Map<string, TelegramLoginSession>();
let botPollOffset = 0;
let botPollingActive = false;
let botPollingIdleUntil = 0;
let botWebhookCheckedOnce = false;

function cleanupExpiredTelegramLoginSessions() {
  const now = Date.now();
  for (const [tok, sess] of telegramLoginSessions.entries()) {
    if (now > sess.expiresAt + 5 * 60 * 1000) {
      telegramLoginSessions.delete(tok);
    } else if (sess.status === 'pending' && now > sess.expiresAt) {
      sess.status = 'expired';
    }
  }
}

async function findLinkedTelegramByPhone(normalizedPhone: string): Promise<TelegramPhoneLink | null> {
  const indexed = telegramPhoneIndex.get(normalizedPhone);
  if (indexed) {
    const lifecycle = checkStudentLifecycleStatus({
      userId: indexed.userId,
      telegramId: indexed.telegramId,
    });
    if (lifecycle.status === 'ok') {
      return indexed;
    }
  }

  for (const cached of telegramUsersCache.values()) {
    if (!cached || cached.isDeleted) continue;
    const cachedLifecycle = checkStudentLifecycleStatus({
      userId: cached.id,
      email: cached.email,
      telegramId: cached.telegramId,
    });
    if (cachedLifecycle.status !== 'ok') continue;
    if (normalizePhoneNumber(cached.phone) === normalizedPhone && (cached.telegramChatId || cached.telegramId)) {
      const link: TelegramPhoneLink = {
        phone: normalizedPhone,
        telegramId: String(cached.telegramId),
        chatId: String(cached.telegramChatId || cached.telegramId),
        userId: cached.id,
        name: cached.name,
        username: cached.telegramUsername,
        updatedAt: new Date().toISOString(),
      };
      telegramPhoneIndex.set(normalizedPhone, link);
      saveTelegramPhoneIndex();
      return link;
    }
  }

  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    try {
      const candidates = [normalizedPhone];
      if (normalizedPhone.startsWith('+9665') && normalizedPhone.length === 13) {
        candidates.push('0' + normalizedPhone.slice(4));
      }
      const snaps = await Promise.all(
        candidates.map((ph) =>
          serverWithTimeout(
            getDocs(query(collection(telegramDb, 'users'), where('phone', '==', ph))),
            1200
          ).catch(() => null)
        )
      );
      for (const snap of snaps) {
        if (!snap) continue;
        for (const d of snap.docs) {
          const data = d.data();
          if (data?.isDeleted || !data?.telegramId) continue;
          const lifecycle = checkStudentLifecycleStatus({
            userId: d.id,
            email: data.email,
            telegramId: data.telegramId,
          });
          if (lifecycle.status !== 'ok') continue;
          const link: TelegramPhoneLink = {
            phone: normalizedPhone,
            telegramId: String(data.telegramId),
            chatId: String(data.telegramChatId || data.telegramId),
            userId: d.id,
            name: data.name,
            username: data.telegramUsername,
            updatedAt: new Date().toISOString(),
          };
          telegramPhoneIndex.set(normalizedPhone, link);
          saveTelegramPhoneIndex();
          return link;
        }
      }
    } catch (err) {
      noteServerFirestoreError(err);
    }
  }

  return null;
}

async function handleTelegramBotUpdate(update: any, botToken: string) {
  if (!update || typeof update !== 'object') return;

  if (update.callback_query) {
    const cq = update.callback_query;
    const data = String(cq.data || '').trim();
    const from = cq.from;
    const chatId = String(cq.message?.chat?.id || from?.id || '').trim();
    if (data.startsWith('confirm_login:')) {
      const token = data.slice('confirm_login:'.length).trim();
      const session = telegramLoginSessions.get(token);
      if (!session || Date.now() > session.expiresAt) {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'انتهت صلاحية هذا الطلب، يرجى إعادة المحاولة من الموقع.',
          show_alert: true,
        });
        return;
      }
      if (session.expectedTelegramId && from?.id && String(from.id) !== session.expectedTelegramId) {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'هذا الطلب يخص حساباً آخر.',
          show_alert: true,
        });
        return;
      }
      if (session.status === 'verified') {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'تم تسجيل دخولك بنجاح بالفعل ✅',
        });
        return;
      }

      const resolved = await resolveOrCreateTelegramStudent({
        telegramId: from.id,
        firstName: from.first_name,
        lastName: from.last_name,
        username: from.username,
        chatId,
        phone: session.phone,
      });

      if (resolved.blocked) {
        session.status = 'blocked';
        session.error = 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.';
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'هذا الحساب محظور من الإدارة.',
          show_alert: true,
        });
        return;
      }

      session.status = 'verified';
      session.user = resolved.user;
      session.sessionProof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id)
      );
      syncLoginSessionToFirestore(session);

      await telegramBotApi(botToken, 'answerCallbackQuery', {
        callback_query_id: cq.id,
        text: 'تم تأكيد الدخول بنجاح ✅',
      });
      await sendTelegramWelcomeMessage(botToken, chatId, {
        force: true,
        returnOrigin: session.returnOrigin,
        sessionToken: token,
      });
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.from) return;
  const from = msg.from;
  const chatId = String(msg.chat?.id || from.id).trim();
  const text = String(msg.text || '').trim();

  // 1. Handle shared contact phone number inside Telegram Bot
  if (msg.contact && msg.contact.phone_number) {
    if (msg.contact.user_id && String(msg.contact.user_id) !== String(from.id)) {
      await telegramBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: 'يرجى مشاركة رقم هاتفك الشخصي عبر الزر المخصص.',
      });
      return;
    }
    const normPhone = normalizePhoneNumber(msg.contact.phone_number);
    if (!normPhone) return;

    const resolved = await resolveOrCreateTelegramStudent({
      telegramId: from.id,
      firstName: from.first_name,
      lastName: from.last_name,
      username: from.username,
      chatId,
      phone: normPhone,
    });

    if (resolved.blocked) {
      await telegramBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: 'هذا الحساب تم حظره نهائياً من قبل الإدارة.',
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    // Complete any pending browser login session waiting for this phone number
    let matchedSession: TelegramLoginSession | null = null;
    for (const sess of telegramLoginSessions.values()) {
      if (
        sess.status === 'pending' &&
        Date.now() <= sess.expiresAt &&
        sess.phone === normPhone &&
        (!matchedSession || sess.createdAt > matchedSession.createdAt)
      ) {
        matchedSession = sess;
      }
    }
    if (matchedSession) {
      matchedSession.status = 'verified';
      matchedSession.user = resolved.user;
      matchedSession.sessionProof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id)
      );
      syncLoginSessionToFirestore(matchedSession);
    }

    await sendTelegramWelcomeMessage(botToken, chatId, {
      removeKeyboard: true,
      force: true,
      returnOrigin: matchedSession?.returnOrigin,
      sessionToken: matchedSession?.token,
    });
    return;
  }

  // 2. Handle /start login_<token> deep-link confirmation
  const startMatch = /^\/start(?:@\w+)?(?:\s+login_([a-zA-Z0-9_-]{8,64}))?$/i.exec(text);
  if (startMatch) {
    const token = startMatch[1];
    if (token) {
      const session = telegramLoginSessions.get(token);
      if (!session || Date.now() > session.expiresAt) {
        await telegramBotApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: 'انتهت صلاحية رابط الدخول، يرجى العودة للمنصة وإعادة المحاولة.',
        });
        return;
      }

      const resolved = await resolveOrCreateTelegramStudent({
        telegramId: from.id,
        firstName: from.first_name,
        lastName: from.last_name,
        username: from.username,
        chatId,
        phone: session.phone,
      });

      if (resolved.blocked) {
        session.status = 'blocked';
        session.error = 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.';
        syncLoginSessionToFirestore(session);
        await telegramBotApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: session.error,
        });
        return;
      }

      session.status = 'verified';
      session.user = resolved.user;
      session.sessionProof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id)
      );
      syncLoginSessionToFirestore(session);

      await sendTelegramWelcomeMessage(botToken, chatId, {
        removeKeyboard: true,
        force: true,
        returnOrigin: session.returnOrigin,
        sessionToken: token,
      });
      return;
    }

    // Plain /start with no token -> offer 1-tap Share Phone Contact button so phone login works directly
    await telegramBotApi(botToken, 'sendMessage', {
      chat_id: chatId,
      text: 'أهلاً بك في منصة أقسام رعد! 🌹\nاضغط على الزر بالأسفل لمشاركة رقم هاتفك وإتمام تسجيل الدخول:',
      reply_markup: {
        keyboard: [[{ text: '📱 مشاركة رقم هاتفي لتسجيل الدخول', request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    });
  }
}

async function refreshResolvedBotUsername(botToken: string): Promise<string> {
  try {
    const me = await telegramBotApi<any>(botToken, 'getMe', {}, 2500);
    if (me?.ok && me?.result?.username) {
      resolvedBotUsername = String(me.result.username).trim() || TELEGRAM_BOT_USERNAME;
    }
  } catch {}
  return resolvedBotUsername;
}

async function ensureTelegramPollingReady(botToken: string) {
  if (botWebhookCheckedOnce) return;
  botWebhookCheckedOnce = true;
  void refreshResolvedBotUsername(botToken);
  try {
    const info = await telegramBotApi<any>(botToken, 'getWebhookInfo', {}, 2500);
    const url = String(info?.result?.url || '').trim();
    const hasError = Boolean(info?.result?.last_error_message);
    const appUrl = (process.env.APP_URL || '').trim();
    const isForeignOrPreviewWebhook =
      Boolean(url) &&
      (hasError ||
        url.includes('ais-dev-') ||
        url.includes('ais-pre-') ||
        (appUrl && !url.startsWith(appUrl)));
    if (isForeignOrPreviewWebhook) {
      await telegramBotApi(botToken, 'deleteWebhook', { drop_pending_updates: false }, 2500);
    }
  } catch {}
}

function triggerBotPollingWorker(keepAliveForever = false) {
  botPollingIdleUntil = keepAliveForever
    ? Math.max(botPollingIdleUntil, Date.now() + 24 * 60 * 60 * 1000)
    : Math.max(botPollingIdleUntil, Date.now() + 10 * 60 * 1000);
  if (botPollingActive) return;
  botPollingActive = true;

  (async () => {
    try {
      while (Date.now() < botPollingIdleUntil) {
        cleanupExpiredTelegramLoginSessions();
        const hasPending = Array.from(telegramLoginSessions.values()).some(
          (s) => s.status === 'pending' && Date.now() <= s.expiresAt
        );
        const botToken = await getTelegramBotToken();
        if (!botToken) break;

        await ensureTelegramPollingReady(botToken);
        const longPollSec = hasPending ? 2 : 8;
        const resp = await telegramBotApi<any[]>(
          botToken,
          'getUpdates',
          {
            offset: botPollOffset,
            timeout: longPollSec,
            allowed_updates: ['message', 'callback_query'],
          },
          (longPollSec + 4) * 1000
        );

        if (resp.ok && Array.isArray(resp.result)) {
          for (const upd of resp.result) {
            if (typeof upd?.update_id === 'number' && upd.update_id >= botPollOffset) {
              botPollOffset = upd.update_id + 1;
            }
            await handleTelegramBotUpdate(upd, botToken).catch((e) =>
              console.warn('[Telegram Poll Update Error]:', e?.message || e)
            );
          }
        } else if (resp.error_code === 409) {
          const info = await telegramBotApi<any>(botToken, 'getWebhookInfo', {}, 2500);
          if (info?.result?.url) {
            await telegramBotApi(botToken, 'deleteWebhook', { drop_pending_updates: false }, 2500);
          } else {
            await new Promise((r) => setTimeout(r, 2000));
          }
        }

        await new Promise((r) => setTimeout(r, hasPending ? 350 : 900));
      }
    } catch (err: any) {
      console.warn('[Telegram Polling Loop] Notice:', err?.message || err);
    } finally {
      botPollingActive = false;
    }
  })();
}

// Bot configuration status (never exposes token)
app.get('/api/telegram/status', async (_req: Request, res: Response) => {
  const botToken = await getTelegramBotToken();
  if (botToken && resolvedBotUsername === TELEGRAM_BOT_USERNAME) {
    await refreshResolvedBotUsername(botToken);
  }
  res.json({
    ok: true,
    configured: Boolean(botToken),
    botUsername: resolvedBotUsername,
  });
});

// Start Phone / Direct Bot Login session
app.post('/api/telegram/bot-login/start', async (req: Request, res: Response) => {
  try {
    cleanupExpiredTelegramLoginSessions();
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    let normalizedPhone: string | undefined;

    if (rawPhone) {
      const parsed = normalizePhoneNumber(rawPhone);
      if (!parsed) {
        res.status(400).json({
          ok: false,
          error: 'يرجى إدخال رقم هاتف صحيح (مثال: 05xxxxxxxx أو +9665xxxxxxxx).',
        });
        return;
      }
      normalizedPhone = parsed;
    }

    const botToken = await getTelegramBotToken();
    if (!botToken) {
      res.status(422).json({
        ok: false,
        missingToken: true,
        error:
          'البوت غير مهيأ على الخادم حالياً: يرجى إضافة TELEGRAM_BOT_TOKEN في إعدادات الأسرار (Secrets) ثم إعادة تشغيل الخادم.',
      });
      return;
    }

    const returnOrigin = sanitizeAllowedReturnOrigin(req.body?.origin, req);
    const activeBotUsername =
      resolvedBotUsername || (await refreshResolvedBotUsername(botToken)) || TELEGRAM_BOT_USERNAME;
    const token = crypto.randomBytes(12).toString('hex');
    const now = Date.now();
    const session: TelegramLoginSession = {
      token,
      phone: normalizedPhone,
      returnOrigin,
      status: 'pending',
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
    };

    let directMessageSent = false;

    if (normalizedPhone) {
      const linked = await Promise.race([
        findLinkedTelegramByPhone(normalizedPhone),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 900)),
      ]).catch(() => null);
      if (linked) {
        session.expectedTelegramId = linked.telegramId;
        const sentRes = await telegramBotApi(
          botToken,
          'sendMessage',
          {
            chat_id: linked.chatId,
            text: 'تم طلب تسجيل الدخول لحسابك في منصة أقسام رعد 📱\nاضغط على الزر بالأسفل لتأكيد دخولك الآن:',
            reply_markup: {
              inline_keyboard: [
                [{ text: '✅ تأكيد تسجيل الدخول الآن', callback_data: `confirm_login:${token}` }],
              ],
            },
          },
          2200
        ).catch(() => ({ ok: false }));
        if (sentRes?.ok) {
          directMessageSent = true;
          session.directMessageSent = true;
        }
      }
    }

    telegramLoginSessions.set(token, session);
    syncLoginSessionToFirestore(session);
    triggerBotPollingWorker(true);

    res.json({
      ok: true,
      token,
      phone: normalizedPhone || '',
      directMessageSent,
      botUsername: activeBotUsername,
      botDeepLink: directMessageSent
        ? `https://t.me/${activeBotUsername}`
        : `https://t.me/${activeBotUsername}?start=login_${token}`,
      tgDeepLink: directMessageSent
        ? `tg://resolve?domain=${activeBotUsername}`
        : `tg://resolve?domain=${activeBotUsername}&start=login_${token}`,
    });
  } catch (err: any) {
    console.error('[Telegram Bot Login Start] Error:', err?.message || err);
    res.status(500).json({
      ok: false,
      error: 'حدث خطأ أثناء بدء تسجيل الدخول عبر البوت.',
    });
  }
});

// Poll status of a pending Phone / Bot login session
app.get('/api/telegram/bot-login/status', async (req: Request, res: Response) => {
  cleanupExpiredTelegramLoginSessions();
  const token = String(req.query?.token || '').trim();
  if (!token) {
    res.status(400).json({ ok: false, error: 'Missing token' });
    return;
  }
  let session: TelegramLoginSession | undefined = telegramLoginSessions.get(token);
  if (!session && telegramDb && !isServerFirestoreQuotaBackedOff()) {
    try {
      const snap = await serverWithTimeout(getDoc(doc(telegramDb, 'telegram_login_sessions', token)), 1200);
      if (snap.exists()) {
        session = snap.data() as TelegramLoginSession;
        telegramLoginSessions.set(token, session);
      }
    } catch (e) {
      noteServerFirestoreError(e);
    }
  }
  if (!session) {
    res.status(404).json({ ok: false, status: 'expired', error: 'انتهت صلاحية الجلسة.' });
    return;
  }
  if (session.status === 'blocked') {
    res.json({
      ok: false,
      status: 'blocked',
      error: session.error || 'هذا الحساب محظور من الإدارة.',
    });
    return;
  }
  if (session.status === 'verified' && session.user) {
    res.json({
      ok: true,
      status: 'verified',
      user: session.user,
      sessionProof: session.sessionProof || '',
    });
    return;
  }
  res.json({
    ok: true,
    status: session.status,
    directMessageSent: Boolean(session.directMessageSent),
  });
});

// Optional Telegram Webhook endpoint (handles updates when server has direct public HTTPS access)
app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
  try {
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      res.status(200).json({ ok: true });
      return;
    }
    const secretHeader = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
    if (expectedSecret) {
      const a = crypto.createHash('sha256').update(secretHeader).digest();
      const b = crypto.createHash('sha256').update(expectedSecret).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ ok: false });
        return;
      }
    }
    await handleTelegramBotUpdate(req.body, botToken);
    res.json({ ok: true });
  } catch (err: any) {
    console.warn('[Telegram Webhook] Notice:', err?.message || err);
    res.status(200).json({ ok: true });
  }
});

// Trigger welcome message on saved-account re-login (verified via server-issued HMAC proof)
app.post('/api/telegram/send-welcome', async (req: Request, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const telegramId = String(req.body?.telegramId || '').trim();
  const sessionProof = String(req.body?.sessionProof || '').trim();
  if (!userId || !telegramId || !verifyTelegramSessionProof(userId, telegramId, sessionProof)) {
    res.status(401).json({ ok: false });
    return;
  }
  const botToken = await getTelegramBotToken();
  if (!botToken) {
    res.status(422).json({ ok: false, missingToken: true });
    return;
  }
  const cached = telegramUsersCache.get(telegramId);
  const chatId = cached?.telegramChatId || telegramId;
  const sent = await sendTelegramWelcomeMessage(botToken, chatId);
  res.json({ ok: sent });
});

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
      res.status(422).json({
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
      chatId: payload.id,
    });

    if (resolved.blocked) {
      res.status(401).json({
        ok: false,
        verified: true,
        blocked: true,
        permanent: Boolean(resolved.permanent),
        error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
      });
      return;
    }

    // Send Telegram bot welcome message in background (requires write access granted by widget)
    void sendTelegramWelcomeMessage(botToken, payload.id).catch(() => {});

    const sessionProof = signTelegramSessionProof(
      String(resolved.user?.id || ''),
      String(resolved.user?.telegramId || payload.id)
    );

    res.json({
      ok: true,
      verified: true,
      user: resolved.user,
      sessionProof,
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
  const { telegramId, name, username, photoUrl, user } = req.body || {};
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
    res.status(401).json({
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
      res.status(401).json({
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
    persistTelegramUserEntry({ ...user, telegramId: tgIdStr });
    res.json({ ok: true, user: telegramUsersCache.get(tgIdStr), source: 'cached' });
    return;
  }

  // Check server's persistent cache first
  const cached = telegramUsersCache.get(tgIdStr);
  if (cached) {
    if (cached.isDeleted) {
      res.status(401).json({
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
      res.json({
        ok: true,
        user: {
          ...cached,
          telegramUsername: username || cached.telegramUsername || '',
          photoUrl: photoUrl || cached.photoUrl || '',
          lastLoginAt: new Date().toISOString(),
        },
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

      if (banSnap && banSnap.exists()) {
        studentLifecycleRegistry.permanentBans.telegramIds[tgIdStr] = Date.now();
        saveStudentLifecycleRegistry();
        res.status(401).json({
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
        if (data.isDeleted) {
          studentLifecycleRegistry.permanentBans.telegramIds[tgIdStr] = Date.now();
          saveStudentLifecycleRegistry();
          res.status(401).json({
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
        const resolved = { id: d.id, ...data, telegramId: tgIdStr, lastLoginAt: new Date().toISOString() };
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
app.post('/api/admin/student-lifecycle', (req: Request, res: Response) => {
  const { action, userId, email, telegramId, timestamp } = req.body || {};
  const ts = typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : Date.now();
  const uid = normalizeLifecycleUserId(userId);
  const cleanEmail = normalizeLifecycleEmail(email);
  const tgId = normalizeLifecycleTelegramId(telegramId);

  if (action === 'permanent_delete') {
    if (uid) studentLifecycleRegistry.permanentBans.userIds[uid] = ts;
    if (cleanEmail) studentLifecycleRegistry.permanentBans.emails[cleanEmail] = ts;
    if (tgId) studentLifecycleRegistry.permanentBans.telegramIds[tgId] = ts;
  } else {
    if (uid) studentLifecycleRegistry.normalDeletes.userIds[uid] = ts;
    if (cleanEmail) studentLifecycleRegistry.normalDeletes.emails[cleanEmail] = ts;
    if (tgId) studentLifecycleRegistry.normalDeletes.telegramIds[tgId] = ts;
  }

  saveStudentLifecycleRegistry();
  const purged = purgeTelegramUserFromServerCache(tgId, uid);

  // Best-effort background Firestore cleanup if online and not quota-backed off
  if (telegramDb && !isServerFirestoreQuotaBackedOff()) {
    if (uid && !uid.startsWith('tg_')) {
      serverWithTimeout(deleteDoc(doc(telegramDb, 'users', uid)), 2500).catch((e) => noteServerFirestoreError(e));
    }
    if (action === 'permanent_delete') {
      if (cleanEmail) {
        serverWithTimeout(
          setDoc(doc(telegramDb, 'banned_emails', cleanEmail), {
            email: cleanEmail,
            bannedAt: new Date(ts).toISOString(),
            reason: 'حذف نهائي وحظر دائم من قبل الإدارة',
          }),
          2500
        ).catch((e) => noteServerFirestoreError(e));
      }
      if (tgId) {
        serverWithTimeout(
          setDoc(doc(telegramDb, 'banned_emails', `tg_${tgId}`), {
            telegramId: tgId,
            email: cleanEmail || `tg_${tgId}@raad.platform`,
            bannedAt: new Date(ts).toISOString(),
            reason: 'حذف نهائي وحظر دائم من قبل الإدارة',
          }),
          2500
        ).catch((e) => noteServerFirestoreError(e));
      }
    }
  }

  res.json({ ok: true, purged, timestamp: ts });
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
  const changed = purgeTelegramUserFromServerCache(tgIdStr, targetUserId);
  res.json({ ok: true, purged: changed });
});

async function startServer() {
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
    app.get('*', (_req, res) => {
      applyNoStoreHtmlHeaders(res);
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
    // Pre-warm Telegram bot token cache & keep bot update polling active when configured
    void getTelegramBotToken()
      .then((tok) => {
        if (tok) {
          triggerBotPollingWorker(true);
        }
      })
      .catch(() => {});
  });
}

startServer();
