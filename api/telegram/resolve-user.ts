import {
  checkBannedByUserIdOrTg,
  parseJsonBody,
  resolveOrCreateTelegramStudentInDb,
} from '../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false });
  }
  const body = parseJsonBody(req);
  const { telegramId, name, username, photoUrl, user } = body;
  const tgIdStr = String(telegramId || user?.telegramId || '').trim();
  if (!tgIdStr) {
    return res.status(400).json({ ok: false, error: 'Missing telegramId' });
  }

  if (user?.isDeleted || (await checkBannedByUserIdOrTg(tgIdStr))) {
    return res.status(401).json({
      ok: false,
      blocked: true,
      permanent: true,
      error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
    });
  }

  if (user && typeof user === 'object' && user.id && !String(user.id).startsWith('tg_')) {
    return res.status(200).json({ ok: true, user, source: 'client' });
  }

  const resolved = await resolveOrCreateTelegramStudentInDb({
    telegramId: tgIdStr,
    firstName: name || '',
    username: username || '',
    photoUrl: photoUrl || '',
    chatId: tgIdStr,
  });

  if (resolved.blocked) {
    return res.status(401).json({
      ok: false,
      blocked: true,
      permanent: Boolean(resolved.permanent),
      error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
    });
  }

  return res.status(200).json({ ok: true, user: resolved.user, source: 'firestore' });
}
