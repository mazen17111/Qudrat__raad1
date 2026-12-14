import { getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { fetchExternalImageBuffer, isSafeExternalImageUrl } from './_imageProxyCore';

export interface VercelCourseCoverRecord {
  courseId: string;
  imageUrl: string;
  mimeType?: string;
  buffer?: Buffer;
  dataUrl?: string;
  serverImageUrl: string;
  updatedAt: number;
}

const g = globalThis as any;
export const vercelCourseCoversCache: Map<string, VercelCourseCoverRecord> =
  g.__raadVercelCourseCoversCache || (g.__raadVercelCourseCoversCache = new Map());

function getCourseCoverDb() {
  const existing =
    getApps().find((a) => a.name === 'vercelCourseCoversApp') ||
    getApps().find((a) => a.name === 'vercelTelegramApp');
  const app = existing || initializeApp(firebaseConfig as any, 'vercelCourseCoversApp');
  return getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
}

function serializeCoverEntry(rec: VercelCourseCoverRecord) {
  return {
    courseId: rec.courseId,
    imageUrl: rec.imageUrl,
    ...(rec.mimeType ? { mimeType: rec.mimeType } : {}),
    ...(rec.dataUrl ? { dataUrl: rec.dataUrl } : {}),
    serverImageUrl: rec.serverImageUrl,
    updatedAt: rec.updatedAt,
  };
}

function extractRequestedCourseId(req: any): string {
  const rawQuery = req.query?.courseId;
  const fromQuery = (Array.isArray(rawQuery) ? rawQuery[0] : String(rawQuery || '')).trim();
  if (fromQuery) return fromQuery;

  const urlPath = String(req.url || '').split('?')[0];
  const match = urlPath.match(/\/api\/course-covers\/([^/]+)\/image\/?$/);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return '';
}

async function handleCoverImageGet(req: any, res: any, courseId: string) {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const reqVersion = typeof req.query?.v === 'string' ? req.query.v.trim() : '';
  const reqVersionNum = Number(reqVersion) || 0;
  const cached = vercelCourseCoversCache.get(courseId);
  if (
    cached?.buffer &&
    cached.buffer.length > 0 &&
    (!reqVersionNum || reqVersionNum <= cached.updatedAt)
  ) {
    res.setHeader('Content-Type', cached.mimeType || 'image/jpeg');
    res.setHeader(
      'Cache-Control',
      reqVersion && reqVersion === String(cached.updatedAt)
        ? 'public, s-maxage=31536000, max-age=31536000, immutable'
        : 'public, s-maxage=3600, max-age=300'
    );
    return res.status(200).send(cached.buffer);
  }

  try {
    const db = getCourseCoverDb();
    const snap = await Promise.race([
      getDoc(doc(db, 'courses', courseId)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);

    if (snap?.exists()) {
      const data = snap.data() as { imageUrl?: string; imageVersion?: number };
      const imageUrl = typeof data?.imageUrl === 'string' ? data.imageUrl.trim() : '';
      const updatedAt = Number(data?.imageVersion) || Date.now();

      const dataMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (dataMatch) {
        const mimeType = dataMatch[1].toLowerCase();
        const buffer = Buffer.from(dataMatch[2], 'base64');
        if (buffer.length > 0) {
          vercelCourseCoversCache.set(courseId, {
            courseId,
            imageUrl,
            mimeType,
            buffer,
            serverImageUrl: `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${updatedAt}`,
            updatedAt,
          });
          res.setHeader('Content-Type', mimeType);
          res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=300');
          return res.status(200).send(buffer);
        }
      }

      if (imageUrl && isSafeExternalImageUrl(imageUrl)) {
        const fetched = await fetchExternalImageBuffer(imageUrl);
        if (fetched && fetched.buffer.length > 0) {
          vercelCourseCoversCache.set(courseId, {
            courseId,
            imageUrl,
            mimeType: fetched.mimeType,
            buffer: fetched.buffer,
            serverImageUrl: `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${updatedAt}`,
            updatedAt,
          });
          res.setHeader('Content-Type', fetched.mimeType);
          res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=300');
          return res.status(200).send(fetched.buffer);
        }
      }
    }

    if (courseId === 'course_default_1') {
      const pinnedUrl = 'https://x02.me/i/A1MkePd.png';
      const fetched = await fetchExternalImageBuffer(pinnedUrl);
      if (fetched && fetched.buffer.length > 0) {
        const updatedAt = 1796835461497;
        vercelCourseCoversCache.set(courseId, {
          courseId,
          imageUrl: pinnedUrl,
          mimeType: fetched.mimeType,
          buffer: fetched.buffer,
          serverImageUrl: `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${updatedAt}`,
          updatedAt,
        });
        res.setHeader('Content-Type', fetched.mimeType);
        res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=300');
        return res.status(200).send(fetched.buffer);
      }
    }
  } catch {}

  return res.status(404).end();
}

export default async function handler(req: any, res: any) {
  const courseIdParam = extractRequestedCourseId(req);
  if (courseIdParam) {
    return handleCoverImageGet(req, res, courseIdParam);
  }

  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const covers: Record<string, any> = {};
    let maxVer = 0;
    vercelCourseCoversCache.forEach((rec, id) => {
      covers[id] = serializeCoverEntry(rec);
      maxVer = Math.max(maxVer, rec.updatedAt || 0);
    });
    return res.status(200).json({ ok: true, covers, version: maxVer });
  }

  if (req.method === 'POST') {
    let body: any = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const incoming = Array.isArray(body?.covers)
      ? body.covers
      : body?.courseId
      ? [{ courseId: body.courseId, imageUrl: body.imageUrl, imageVersion: body.imageVersion }]
      : [];

    const covers: Record<string, any> = {};
    let maxVer = 0;

    await Promise.all(
      incoming.slice(0, 30).map(async (item: any) => {
        const courseId = typeof item?.courseId === 'string' ? item.courseId.trim() : '';
        const imageUrl = typeof item?.imageUrl === 'string' ? item.imageUrl.trim() : '';
        if (!courseId || !imageUrl) return;

        const existing = vercelCourseCoversCache.get(courseId);
        const ts = Math.max(Number(item?.imageVersion || item?.updatedAt) || 0, Date.now());
        const serverImageUrl = `/api/course-covers/${encodeURIComponent(courseId)}/image?v=${ts}`;

        if (
          existing &&
          existing.imageUrl === imageUrl &&
          existing.buffer &&
          existing.updatedAt >= (Number(item?.imageVersion) || 0)
        ) {
          covers[courseId] = serializeCoverEntry(existing);
          maxVer = Math.max(maxVer, existing.updatedAt);
          return;
        }

        const dataUriMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (dataUriMatch) {
          try {
            const mimeType = dataUriMatch[1].toLowerCase();
            const buffer = Buffer.from(dataUriMatch[2], 'base64');
            if (buffer.length > 0 && buffer.length <= 6 * 1024 * 1024) {
              const rec: VercelCourseCoverRecord = {
                courseId,
                imageUrl,
                mimeType,
                buffer,
                dataUrl: imageUrl.length <= 280_000 ? imageUrl : undefined,
                serverImageUrl,
                updatedAt: ts,
              };
              vercelCourseCoversCache.set(courseId, rec);
              covers[courseId] = serializeCoverEntry(rec);
              maxVer = Math.max(maxVer, ts);
              return;
            }
          } catch {}
        }

        if (isSafeExternalImageUrl(imageUrl)) {
          const fetched = await fetchExternalImageBuffer(imageUrl);
          if (fetched && fetched.buffer.length > 0 && fetched.buffer.length <= 6 * 1024 * 1024) {
            const dataUrl =
              fetched.buffer.length <= 220_000
                ? `data:${fetched.mimeType};base64,${fetched.buffer.toString('base64')}`
                : undefined;
            const rec: VercelCourseCoverRecord = {
              courseId,
              imageUrl,
              mimeType: fetched.mimeType,
              buffer: fetched.buffer,
              ...(dataUrl ? { dataUrl } : {}),
              serverImageUrl,
              updatedAt: ts,
            };
            vercelCourseCoversCache.set(courseId, rec);
            covers[courseId] = serializeCoverEntry(rec);
            maxVer = Math.max(maxVer, ts);
            return;
          }
        }
      })
    );

    return res.status(200).json({ ok: true, covers, version: maxVer });
  }

  return res.status(405).json({ ok: false });
}
