import {
  cleanExpiredCheck,
  getSessionFromDb,
  getTelegramBotToken,
  pollPendingTelegramUpdatesOnce,
  saveSessionToDb,
} from '../../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const token = String(req.query?.token || '').trim();
  if (!token) {
    return res.status(400).json({ ok: false, error: 'Missing token' });
  }

  let session = await getSessionFromDb(token);
  if (!session) {
    return res.status(404).json({ ok: false, status: 'expired', error: 'انتهت صلاحية الجلسة.' });
  }

  if (session.status === 'pending' && !cleanExpiredCheck(session)) {
    const botToken = await getTelegramBotToken();
    if (botToken) {
      await pollPendingTelegramUpdatesOnce(botToken);
      const refreshed = await getSessionFromDb(token);
      if (refreshed) session = refreshed;
    }
  }

  if (session.status === 'pending' && cleanExpiredCheck(session)) {
    await saveSessionToDb(token, { status: 'expired' });
    return res.status(200).json({ ok: false, status: 'expired', error: 'انتهت صلاحية الجلسة.' });
  }

  if (session.status === 'blocked') {
    return res.status(200).json({
      ok: false,
      status: 'blocked',
      error: session.error || 'هذا الحساب محظور من الإدارة.',
    });
  }

  if (session.status === 'verified' && session.user) {
    return res.status(200).json({
      ok: true,
      status: 'verified',
      user: session.user,
      sessionProof: session.sessionProof || '',
    });
  }

  return res.status(200).json({
    ok: true,
    status: session.status || 'pending',
    directMessageSent: Boolean(session.directMessageSent),
  });
}
