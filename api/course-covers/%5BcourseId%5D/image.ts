import { getApps, initializeApp } from 'firebase/app';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { fetchExternalImageBuffer, isSafeExternalImageUrl } from '../../_imageProxyCore';
import { vercelCourseCoversCache } from '../../course-covers';

function getCourseCoverDb() {
  const existing =
    getApps().find((a) => a.name === 'vercelCourseCoversApp') ||
    getApps().find((a) => a.name === 'vercelTelegramApp');
  const app = existing || initializeApp(firebaseConfig as any, 'vercelCourseCoversApp');
  return getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const rawId = req.query?.courseId;
  const courseId = (Array.isArray(rawId) ? rawId[0] : String(rawId || '')).trim();
  if (!courseId) {
    return res.status(404).end();
  }

  const reqVersion = typeof req.query?.v === 'string' ? req.query.v.trim() : '';
  const cached = vercelCourseCoversCache.get(courseId);
  if (cached?.buffer && cached.buffer.length > 0) {
    res.setHeader('Content-Type', cached.mimeType || 'image/jpeg');
    res.setHeader(
      'Cache-Control',
      reqVersion && reqVersion === String(cached.updatedAt)
        ? 'public, s-maxage=31536000, max-age=31536000, immutable'
        : 'public, s-maxage=3600, max-age=300'
    );
    return res.status(200).send(cached.buffer);
  }

  // Fallback: single-doc lookup on Firestore (cached in Vercel Edge + warm memory)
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
  } catch {}

  if (courseId === 'course_default_1') {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=300');
    return res.redirect(302, '/course-covers/course_default_1.jpg');
  }

  return res.status(404).end();
}
