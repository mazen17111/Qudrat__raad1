import {
  getTelegramBotToken,
  parseJsonBody,
  resolveOrCreateTelegramStudentInDb,
  sendTelegramWelcomeMessage,
  signTelegramSessionProof,
  verifyTelegramWidgetHash,
} from '../_telegramCore';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const payload = parseJsonBody(req);
    if (!payload || !payload.id || !payload.hash || !payload.auth_date) {
      return res.status(400).json({
        ok: false,
        verified: false,
        error: 'بيانات التحقق من تليجرام غير مكتملة.',
      });
    }

    const botToken = await getTelegramBotToken();
    if (!botToken) {
      return res.status(422).json({
        ok: false,
        verified: false,
        missingToken: true,
        error: 'توكن البوت (TELEGRAM_BOT_TOKEN) غير مهيأ على الخادم للتحقق من توقيع تليجرام.',
      });
    }

    const check = verifyTelegramWidgetHash(payload, botToken);
    if (!check.valid) {
      return res.status(401).json({
        ok: false,
        verified: false,
        reason: check.reason,
        error: 'تعذر التحقق من توقيع تليجرام، يرجى المحاولة مرة أخرى.',
      });
    }

    const resolved = await resolveOrCreateTelegramStudentInDb({
      telegramId: payload.id,
      firstName: payload.first_name,
      lastName: payload.last_name,
      username: payload.username,
      photoUrl: payload.photo_url,
      chatId: payload.id,
    });

    if (resolved.blocked) {
      return res.status(401).json({
        ok: false,
        verified: true,
        blocked: true,
        permanent: Boolean(resolved.permanent),
        error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
      });
    }

    await sendTelegramWelcomeMessage(botToken, payload.id).catch(() => {});

    const sessionProof = signTelegramSessionProof(
      String(resolved.user?.id || ''),
      String(resolved.user?.telegramId || payload.id),
      botToken
    );

    return res.status(200).json({
      ok: true,
      verified: true,
      user: resolved.user,
      sessionProof,
    });
  } catch (err: any) {
    console.error('[Vercel Verify Widget] Error:', err?.message || err);
    return res.status(500).json({
      ok: false,
      verified: false,
      error: 'حدث خطأ أثناء التحقق من حساب تليجرام.',
    });
  }
}
