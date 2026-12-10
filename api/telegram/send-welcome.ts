import {
  getTelegramBotToken,
  parseJsonBody,
  sendTelegramWelcomeMessage,
  verifyTelegramSessionProof,
} from '../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false });
  }
  const body = parseJsonBody(req);
  const userId = String(body?.userId || '').trim();
  const telegramId = String(body?.telegramId || '').trim();
  const sessionProof = String(body?.sessionProof || '').trim();
  const botToken = await getTelegramBotToken();

  if (!userId || !telegramId || !verifyTelegramSessionProof(userId, telegramId, sessionProof, botToken)) {
    return res.status(401).json({ ok: false });
  }
  if (!botToken) {
    return res.status(422).json({ ok: false, missingToken: true });
  }

  const sent = await sendTelegramWelcomeMessage(botToken, telegramId);
  return res.status(200).json({ ok: sent });
}
