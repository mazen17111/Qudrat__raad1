import crypto from 'crypto';
import {
  findLinkedTelegramByPhoneInDb,
  getActiveBotUsername,
  getTelegramBotToken,
  normalizePhoneNumber,
  parseJsonBody,
  sanitizeAllowedReturnOrigin,
  saveSessionToDb,
  telegramBotApi,
} from '../../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = parseJsonBody(req);
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    let normalizedPhone: string | undefined;

    if (rawPhone) {
      const parsed = normalizePhoneNumber(rawPhone);
      if (!parsed) {
        return res.status(400).json({
          ok: false,
          error: 'يرجى إدخال رقم هاتف صحيح (مثال: 05xxxxxxxx أو +9665xxxxxxxx).',
        });
      }
      normalizedPhone = parsed;
    }

    const returnOrigin = sanitizeAllowedReturnOrigin(body?.origin, req);
    const botToken = await getTelegramBotToken();
    if (!botToken) {
      return res.status(422).json({
        ok: false,
        missingToken: true,
        error:
          'خدمة بوت تليجرام غير مفعّلة بالمتغيرات على الخادم حالياً؛ يمكنك إكمال الدخول مباشرة برقم الهاتف.',
      });
    }

    const activeBotUsername = await getActiveBotUsername(botToken);
    const token = crypto.randomBytes(12).toString('hex');
    const now = Date.now();
    let directMessageSent = false;
    let expectedTelegramId = '';

    if (normalizedPhone) {
      const linked = await Promise.race([
        findLinkedTelegramByPhoneInDb(normalizedPhone),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1300)),
      ]).catch(() => null);

      if (linked) {
        expectedTelegramId = linked.telegramId;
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
          2400
        ).catch(() => ({ ok: false }));
        if (sentRes?.ok) {
          directMessageSent = true;
        }
      }
    }

    await saveSessionToDb(token, {
      token,
      phone: normalizedPhone || '',
      returnOrigin,
      expectedTelegramId,
      status: 'pending',
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
      directMessageSent,
    });

    return res.status(200).json({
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
    console.error('[Vercel Bot Login Start] Error:', err?.message || err);
    return res.status(500).json({
      ok: false,
      error: 'حدث خطأ أثناء بدء تسجيل الدخول عبر البوت.',
    });
  }
}
