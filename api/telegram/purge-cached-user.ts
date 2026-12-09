import { parseJsonBody } from '../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false });
  }
  const body = parseJsonBody(req);
  return res.status(200).json({
    ok: true,
    purged: Boolean(body?.telegramId || body?.userId || body?.email),
  });
}
