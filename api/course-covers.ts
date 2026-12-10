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

export default async function handler(req: any, res: any) {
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
