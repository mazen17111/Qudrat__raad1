import { getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

function getMediaDb() {
  const existing =
    getApps().find((a) => a.name === 'vercelMediaApp') ||
    getApps().find((a) => a.name === 'vercelTelegramApp');
  const app = existing || initializeApp(firebaseConfig as any, 'vercelMediaApp');
  return getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
}

function guessMime(mimeType?: string, fileName?: string): string {
  const m = (mimeType || '').toLowerCase().trim();
  const f = (fileName || '').toLowerCase().trim();
  if (f.endsWith('.mp4') || f.endsWith('.m4v') || f.endsWith('.mov') || m === 'video/mp4') return 'video/mp4';
  if (f.endsWith('.webm') || m === 'video/webm') return 'video/webm';
  if (f.endsWith('.pdf') || m === 'application/pdf') return 'application/pdf';
  if (f.endsWith('.png') || m === 'image/png') return 'image/png';
  if (f.endsWith('.jpg') || f.endsWith('.jpeg') || m === 'image/jpeg') return 'image/jpeg';
  if (f.endsWith('.webp') || m === 'image/webp') return 'image/webp';
  return m && m !== 'application/octet-stream' ? m : 'application/octet-stream';
}

function extractMediaId(req: any): string {
  const rawId = req.query?.mediaId;
  const fromQuery = (Array.isArray(rawId) ? rawId[0] : String(rawId || '')).trim();
  if (fromQuery) return fromQuery;

  const urlPath = String(req.url || '').split('?')[0];
  const match = urlPath.match(/\/api\/media\/([^/?#]+)/);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return '';
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    return res.status(204).end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).end();
  }

  const mediaId = extractMediaId(req);
  if (!mediaId) return res.status(400).send('Missing mediaId');

  try {
    const db = getMediaDb();
    const snap = await getDoc(doc(db, 'media_files', mediaId));
    if (!snap.exists()) {
      return res.status(404).send('Media not found');
    }
    const meta = snap.data() as any;
    if (!meta?.storedInFirestore) {
      return res.status(404).send('Media unavailable');
    }

    const totalSize = Number(meta.size) || 0;
    const chunkSize = Number(meta.chunkSize) || 1;
    const mimeType = guessMime(meta.mimeType, meta.fileName);
    const range = typeof req.headers?.range === 'string' ? req.headers.range : '';

    let start = 0;
    let end = totalSize - 1;
    let statusCode = 200;

    if (range && totalSize > 0) {
      const parts = range.replace(/bytes=/, '').split('-');
      start = parts[0] ? parseInt(parts[0], 10) : 0;
      end = parts[1]
        ? Math.min(totalSize - 1, parseInt(parts[1], 10))
        : Math.min(totalSize - 1, start + 2 * 1024 * 1024 - 1);
      if (isNaN(start) || start < 0 || start >= totalSize || start > end) {
        res.setHeader('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }
      statusCode = 206;
    }

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Length', String(Math.max(0, end - start + 1)));
    res.setHeader('Cache-Control', 'public, s-maxage=31536000, max-age=31536000, immutable');
    if (statusCode === 206) {
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    }

    if (req.method === 'HEAD') {
      return res.status(statusCode).end();
    }

    const startChunk = Math.floor(start / chunkSize);
    const endChunk = Math.floor(end / chunkSize);
    const partsOut: Buffer[] = [];
    for (let cIdx = startChunk; cIdx <= endChunk; cIdx++) {
      const chunkSnap = await getDoc(doc(db, 'media_files', mediaId, 'chunks', String(cIdx)));
      if (!chunkSnap.exists()) break;
      const buf = Buffer.from(chunkSnap.data().data, 'base64');
      const chunkByteStart = cIdx * chunkSize;
      const sliceStart = Math.max(0, start - chunkByteStart);
      const sliceEnd = Math.min(buf.length, end - chunkByteStart + 1);
      partsOut.push(buf.subarray(sliceStart, sliceEnd));
    }
    return res.status(statusCode).send(Buffer.concat(partsOut));
  } catch {
    return res.status(500).send('Media stream error');
  }
}
