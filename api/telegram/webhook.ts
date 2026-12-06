import crypto from 'crypto';
import {
  getTelegramBotToken,
  handleTelegramBotUpdateInDb,
  parseJsonBody,
} from '../_telegramCore';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true });
  }
  try {
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      return res.status(200).json({ ok: true });
    }
    const secretHeader = String(req.headers?.['x-telegram-bot-api-secret-token'] || '');
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
    if (expectedSecret) {
      const a = crypto.createHash('sha256').update(secretHeader).digest();
      const b = crypto.createHash('sha256').update(expectedSecret).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ ok: false });
      }
    }
    const body = parseJsonBody(req);
    await handleTelegramBotUpdateInDb(body, botToken);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(200).json({ ok: true });
  }
}
