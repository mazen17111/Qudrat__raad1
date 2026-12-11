import crypto from 'crypto';
import {
  DEFAULT_BOT_USERNAME,
  checkBannedByUserIdOrTg,
  cleanExpiredCheck,
  fetchTelegramCurrentUserPhotoDataUrl,
  findLinkedTelegramByPhoneInDb,
  getActiveBotUsername,
  getSessionFromDb,
  getTelegramBotToken,
  handleTelegramBotUpdateInDb,
  normalizePhoneNumber,
  parseJsonBody,
  pollPendingTelegramUpdatesOnce,
  resolveOrCreateTelegramStudentInDb,
  sanitizeAllowedReturnOrigin,
  saveSessionToDb,
  sendTelegramWelcomeMessage,
  signTelegramSessionProof,
  syncUserEnrollmentsInDb,
  telegramBotApi,
  verifyTelegramSessionProof,
  verifyTelegramWidgetHash,
} from './_telegramCore';

function resolveTelegramAction(req: any): string {
  const rawParam = req.query?.__action;
  const fromQuery = (Array.isArray(rawParam) ? rawParam.join('/') : String(rawParam || ''))
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (fromQuery) return fromQuery;

  const rawPath = String(req.url || '')
    .split('?')[0]
    .replace(/^\/api\/telegram\/?/, '')
    .replace(/^\/+|\/+$/g, '');
  return rawPath;
}

export default async function handler(req: any, res: any) {
  const action = resolveTelegramAction(req);

  if (action !== 'webhook') {
    res.setHeader('Cache-Control', 'no-store');
  }

  // 1. GET /api/telegram/status
  if (action === 'status') {
    const botToken = await getTelegramBotToken();
    const botUsername = botToken ? await getActiveBotUsername(botToken) : DEFAULT_BOT_USERNAME;
    return res.status(200).json({
      ok: true,
      configured: Boolean(botToken),
      botUsername,
    });
  }

  // 2. POST /api/telegram/verify-widget
  if (action === 'verify-widget') {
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

  // 3. POST /api/telegram/resolve-user
  if (action === 'resolve-user') {
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false });
    }
    const body = parseJsonBody(req);
    const { telegramId, name, username, photoUrl, telegramPhotoUrl, user, enrolledCourseIds } = body;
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

    const incomingEnrollments: string[] = Array.isArray(enrolledCourseIds)
      ? enrolledCourseIds
      : Array.isArray(user?.enrolledCourseIds)
      ? user.enrolledCourseIds
      : [];

    if (user && typeof user === 'object' && user.id && !String(user.id).startsWith('tg_')) {
      if (incomingEnrollments.length > 0) {
        await syncUserEnrollmentsInDb(String(user.id), incomingEnrollments).catch(() => false);
      }
      return res.status(200).json({ ok: true, user, source: 'client' });
    }

    const resolved = await resolveOrCreateTelegramStudentInDb({
      telegramId: tgIdStr,
      firstName: name || user?.name || '',
      username: username || user?.telegramUsername || '',
      photoUrl: photoUrl || user?.photoUrl || '',
      telegramPhotoUrl: telegramPhotoUrl || user?.telegramPhotoUrl || '',
      chatId: tgIdStr,
      enrolledCourseIds: incomingEnrollments,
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

  // 3b. GET /api/telegram/user-photo
  if (action === 'user-photo') {
    if (req.method !== 'GET') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    try {
      const telegramId = String(req.query?.telegramId || '').trim();
      if (!telegramId) {
        return res.status(400).json({ ok: false, error: 'Missing telegramId' });
      }
      const botToken = await getTelegramBotToken();
      if (!botToken) {
        return res.status(200).json({ ok: false, hasPhoto: false, missingToken: true });
      }
      const dataUrl = await fetchTelegramCurrentUserPhotoDataUrl(botToken, telegramId);
      if (!dataUrl) {
        return res.status(200).json({ ok: false, hasPhoto: false });
      }
      return res.status(200).json({ ok: true, hasPhoto: true, photoUrl: dataUrl });
    } catch {
      return res.status(200).json({ ok: false, hasPhoto: false });
    }
  }

  // 4. POST /api/telegram/send-welcome
  if (action === 'send-welcome') {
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

  // 5. POST /api/telegram/purge-cached-user
  if (action === 'purge-cached-user') {
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false });
    }
    const body = parseJsonBody(req);
    return res.status(200).json({
      ok: true,
      purged: Boolean(body?.telegramId || body?.userId || body?.email),
    });
  }

  // 6. POST /api/telegram/webhook
  if (action === 'webhook') {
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

  // 7. POST /api/telegram/bot-login/start
  if (action === 'bot-login/start') {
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

  // 8. GET /api/telegram/bot-login/status
  if (action === 'bot-login/status') {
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

  return res.status(404).json({ ok: false, error: 'Unknown telegram route' });
}
