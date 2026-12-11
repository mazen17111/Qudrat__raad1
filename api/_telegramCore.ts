import crypto from 'crypto';
import https from 'https';
import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  arrayUnion,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const DEFAULT_BOT_USERNAME = 'Ra3d6_bot';
export const TELEGRAM_WELCOME_MESSAGE =
  'تم تسجيل دخولك بنجاح لمنصة أقسام رعد طريقك للمئوية بإذن الله 🌹';

function getDb() {
  const existing = getApps().find((a) => a.name === 'vercelTelegramApp');
  const app = existing || initializeApp(firebaseConfig as any, 'vercelTelegramApp');
  return getFirestore(app, (firebaseConfig as any).firestoreDatabaseId);
}

export async function withTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

export function parseJsonBody(req: any): Record<string, any> {
  if (!req?.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' ? req.body : {};
}

export function normalizePhoneNumber(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '')
    .trim();
  if (!s) return null;
  if (s.startsWith('00')) {
    s = '+' + s.slice(2);
  }
  if (!s.startsWith('+')) {
    if (/^05\d{8}$/.test(s)) {
      s = '+966' + s.slice(1);
    } else if (/^5\d{8}$/.test(s)) {
      s = '+966' + s;
    } else if (/^9665\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^01[0125]\d{8}$/.test(s)) {
      s = '+20' + s.slice(1);
    } else if (/^201[0125]\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^\d{8,15}$/.test(s)) {
      s = '+' + s;
    }
  }
  const digits = s.startsWith('+') ? s.slice(1) : s;
  if (!/^\d{8,15}$/.test(digits)) return null;
  return '+' + digits;
}

export function getPhoneLookupCandidates(normalizedPhone: string): string[] {
  const candidates = new Set<string>([normalizedPhone]);
  if (normalizedPhone.startsWith('+')) {
    candidates.add(normalizedPhone.slice(1));
  }
  if (normalizedPhone.startsWith('+9665') && normalizedPhone.length === 13) {
    candidates.add('0' + normalizedPhone.slice(4));
    candidates.add(normalizedPhone.slice(4));
  }
  if (normalizedPhone.startsWith('+201') && normalizedPhone.length === 13) {
    candidates.add('0' + normalizedPhone.slice(3));
  }
  return Array.from(candidates);
}

export function sanitizeAllowedReturnOrigin(rawOrigin?: unknown, req?: any): string {
  const candidates: string[] = [];
  if (typeof rawOrigin === 'string' && rawOrigin.trim()) {
    candidates.push(rawOrigin.trim());
  }
  const headerOrigin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  if (headerOrigin) candidates.push(headerOrigin);
  const forwardedHost = String(
    req?.headers?.['x-forwarded-host'] || req?.headers?.host || ''
  ).trim();
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || 'https')
    .split(',')[0]
    .trim();
  if (forwardedHost) {
    candidates.push(`${forwardedProto === 'http' ? 'http' : 'https'}://${forwardedHost}`);
  }

  for (const cand of candidates) {
    try {
      const parsed = new URL(cand);
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
        continue;
      }
      const isAllowed =
        host === 'qudrat-raad1.vercel.app' ||
        host.endsWith('.vercel.app') ||
        host.endsWith('.run.app') ||
        isLocal ||
        (forwardedHost && host === forwardedHost.split(':')[0].toLowerCase());
      if (isAllowed) {
        return parsed.origin;
      }
    } catch {}
  }
  return '';
}

export async function getTelegramBotToken(): Promise<string | null> {
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim()) {
    return process.env.TELEGRAM_BOT_TOKEN.trim();
  }
  try {
    const db = getDb();
    const [botSnap, globSnap] = await Promise.all([
      withTimeout(getDoc(doc(db, 'system_settings', 'telegram_bot')), 1400).catch(() => null),
      withTimeout(getDoc(doc(db, 'system_settings', 'global')), 1400).catch(() => null),
    ]);
    if (botSnap?.exists() && botSnap.data()?.token) {
      return String(botSnap.data().token).trim();
    }
    if (globSnap?.exists() && globSnap.data()?.telegramBotToken) {
      return String(globSnap.data().telegramBotToken).trim();
    }
  } catch {}
  return null;
}

export function telegramBotApi<T = any>(
  botToken: string,
  method: string,
  payload?: Record<string, any>,
  timeoutMs = 3500
): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  return new Promise((resolve) => {
    const bodyStr = payload ? JSON.stringify(payload) : '{}';
    const req = https.request(
      {
        hostname: 'api.telegram.org',
        port: 443,
        path: `/bot${botToken}/${method}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
        timeout: timeoutMs,
      },
      (resp) => {
        const chunks: Buffer[] = [];
        resp.on('data', (c: Buffer) => chunks.push(c));
        resp.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve({
              ok: false,
              error_code: resp.statusCode || 500,
              description: 'Invalid JSON response',
            });
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Telegram API timeout')));
    req.on('error', (err) => {
      resolve({ ok: false, error_code: 500, description: err?.message || 'Network error' });
    });
    req.write(bodyStr);
    req.end();
  });
}

export async function getActiveBotUsername(botToken: string): Promise<string> {
  try {
    const me = await telegramBotApi<any>(botToken, 'getMe', {}, 2200);
    if (me?.ok && me?.result?.username) {
      return String(me.result.username).trim() || DEFAULT_BOT_USERNAME;
    }
  } catch {}
  return DEFAULT_BOT_USERNAME;
}

function downloadTelegramFileAsDataUrl(fileUrl: string, timeoutMs = 3500): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const req = https.get(fileUrl, { timeout: timeoutMs }, (resp) => {
        if (!resp.statusCode || resp.statusCode < 200 || resp.statusCode >= 300) {
          resp.resume();
          resolve(null);
          return;
        }
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBytes = 512 * 1024; // Cap inline avatar buffer at 512KB
        resp.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes <= maxBytes) {
            chunks.push(chunk);
          }
        });
        resp.on('end', () => {
          if (totalBytes === 0 || totalBytes > maxBytes) {
            resolve(null);
            return;
          }
          const ctypeHeader = String(resp.headers['content-type'] || '').toLowerCase();
          const mime =
            ctypeHeader.startsWith('image/png') || fileUrl.endsWith('.png')
              ? 'image/png'
              : ctypeHeader.startsWith('image/webp') || fileUrl.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
          const buf = Buffer.concat(chunks);
          resolve(`data:${mime};base64,${buf.toString('base64')}`);
        });
      });
      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
      req.on('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

/**
 * Fetches a Telegram user's current profile photo via Bot API on the server
 * and returns a compact base64 data URI without ever exposing the bot token to clients.
 */
export async function fetchTelegramCurrentUserPhotoDataUrl(
  botToken: string,
  telegramId: string | number
): Promise<string | null> {
  const tgStr = String(telegramId || '').trim();
  if (!botToken || !tgStr) return null;
  const userIdArg = /^\d+$/.test(tgStr) ? Number(tgStr) : tgStr;
  const photosResp = await telegramBotApi<{
    total_count?: number;
    photos?: Array<Array<{ file_id: string; width?: number; height?: number }>>;
  }>(botToken, 'getUserProfilePhotos', { user_id: userIdArg, limit: 1 }, 3200);

  if (!photosResp?.ok || !Array.isArray(photosResp.result?.photos) || photosResp.result.photos.length === 0) {
    return null;
  }
  const sizes = photosResp.result.photos[0];
  if (!Array.isArray(sizes) || sizes.length === 0) return null;
  // Prefer medium size (~160px–320px) for fast load and compact storage
  const picked = sizes.length >= 2 ? sizes[Math.min(sizes.length - 1, 1)] : sizes[0];
  if (!picked?.file_id) return null;

  const fileResp = await telegramBotApi<{ file_path?: string }>(
    botToken,
    'getFile',
    { file_id: picked.file_id },
    2600
  );
  const filePath = fileResp?.ok ? String(fileResp.result?.file_path || '').trim() : '';
  if (!filePath) return null;

  return await downloadTelegramFileAsDataUrl(
    `https://api.telegram.org/file/bot${botToken}/${filePath}`
  );
}

export async function syncUserEnrollmentsInDb(
  userId: string,
  courseIds: string[]
): Promise<boolean> {
  const cleanId = String(userId || '').trim();
  const cleanCourses = Array.from(
    new Set(
      (Array.isArray(courseIds) ? courseIds : [])
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );
  if (!cleanId || cleanId.startsWith('tg_') || cleanCourses.length === 0) return false;
  try {
    const db = getDb();
    await withTimeout(
      setDoc(
        doc(db, 'users', cleanId),
        {
          enrolledCourseIds: arrayUnion(...cleanCourses),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
      1500
    );
    return true;
  } catch {
    return false;
  }
}

function getSigningKey(botToken?: string | null): string {
  const base = process.env.SESSION_SECRET || botToken || '';
  if (!base) return 'raad-fallback-ephemeral';
  return crypto.createHash('sha256').update(`raad_tg_proof:${base}`).digest('hex');
}

export function signTelegramSessionProof(
  userId: string,
  telegramId: string,
  botToken?: string | null
): string {
  return crypto
    .createHmac('sha256', getSigningKey(botToken))
    .update(`${userId}:${telegramId}`)
    .digest('hex');
}

export function verifyTelegramSessionProof(
  userId: string,
  telegramId: string,
  proof: string,
  botToken?: string | null
): boolean {
  if (!userId || !telegramId || !proof || !/^[a-f0-9]{64}$/i.test(proof)) return false;
  const expected = signTelegramSessionProof(userId, telegramId, botToken);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(proof.toLowerCase(), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyTelegramWidgetHash(
  payload: Record<string, any>,
  botToken: string
): { valid: boolean; reason?: string } {
  const providedHash = typeof payload?.hash === 'string' ? payload.hash.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(providedHash)) {
    return { valid: false, reason: 'invalid_hash_format' };
  }
  const authDateNum = Number(payload?.auth_date);
  if (!Number.isFinite(authDateNum) || authDateNum <= 0) {
    return { valid: false, reason: 'invalid_auth_date' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - authDateNum > 86400 || authDateNum - nowSec > 300) {
    return { valid: false, reason: 'expired_auth_date' };
  }
  const allowedKeys = ['auth_date', 'first_name', 'id', 'last_name', 'photo_url', 'username'];
  const checkLines = allowedKeys
    .filter((k) => payload[k] !== undefined && payload[k] !== null && String(payload[k]) !== '')
    .sort()
    .map((k) => `${k}=${String(payload[k])}`);
  if (checkLines.length === 0) {
    return { valid: false, reason: 'empty_payload' };
  }
  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const computedHex = crypto
    .createHmac('sha256', secretKey)
    .update(checkLines.join('\n'))
    .digest('hex');
  const a = Buffer.from(computedHex, 'hex');
  const b = Buffer.from(providedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  return { valid: true };
}

function phoneLinkDocId(normalizedPhone: string): string {
  return normalizedPhone.replace(/\+/g, 'p_').replace(/[^a-zA-Z0-9_]/g, '_');
}

export async function recordTelegramPhoneLinkInDb(entry: {
  phone?: string | null;
  telegramId: string | number;
  chatId?: string | number;
  userId?: string;
  name?: string;
  username?: string;
}) {
  const norm = normalizePhoneNumber(entry.phone);
  const tgId = String(entry.telegramId || '').trim();
  const chatId = String(entry.chatId || tgId).trim();
  if (!norm || !tgId || !chatId) return;
  try {
    const db = getDb();
    await withTimeout(
      setDoc(
        doc(db, 'telegram_phone_links', phoneLinkDocId(norm)),
        {
          phone: norm,
          telegramId: tgId,
          chatId,
          userId: entry.userId || '',
          name: entry.name || '',
          username: entry.username || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
      1500
    ).catch(() => {});
  } catch {}
}

export async function findLinkedTelegramByPhoneInDb(normalizedPhone: string): Promise<{
  phone: string;
  telegramId: string;
  chatId: string;
  userId?: string;
} | null> {
  const db = getDb();
  try {
    const linkSnap = await withTimeout(
      getDoc(doc(db, 'telegram_phone_links', phoneLinkDocId(normalizedPhone))),
      1200
    ).catch(() => null);
    if (linkSnap?.exists()) {
      const d = linkSnap.data();
      if (d?.telegramId && !d?.isDeleted) {
        return {
          phone: normalizedPhone,
          telegramId: String(d.telegramId),
          chatId: String(d.chatId || d.telegramId),
          userId: d.userId ? String(d.userId) : undefined,
        };
      }
    }

    const candidates = getPhoneLookupCandidates(normalizedPhone);
    const snaps = await Promise.all(
      candidates.map((ph) =>
        withTimeout(getDocs(query(collection(db, 'users'), where('phone', '==', ph))), 1200).catch(
          () => null
        )
      )
    );
    for (const snap of snaps) {
      if (!snap) continue;
      for (const d of snap.docs) {
        const data = d.data();
        if (data?.isDeleted || !data?.telegramId) continue;
        return {
          phone: normalizedPhone,
          telegramId: String(data.telegramId),
          chatId: String(data.telegramChatId || data.telegramId),
          userId: d.id,
        };
      }
    }
  } catch {}
  return null;
}

export async function resolveOrCreateTelegramStudentInDb(params: {
  telegramId: string | number;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  telegramPhotoUrl?: string;
  chatId?: string | number;
  phone?: string;
  enrolledCourseIds?: string[];
}): Promise<{ user: any; blocked?: boolean; permanent?: boolean }> {
  const db = getDb();
  const tgIdStr = String(params.telegramId).trim();
  const firstName = (params.firstName || '').trim();
  const lastName = (params.lastName || '').trim();
  const username = (params.username || '').trim();
  const photoUrl = (params.photoUrl || '').trim();
  const explicitTgPhoto = (params.telegramPhotoUrl || '').trim();
  const resolvedChatId = params.chatId ? String(params.chatId).trim() : '';
  const resolvedPhone = normalizePhoneNumber(params.phone) || '';
  const incomingCourses = Array.from(
    new Set(
      (Array.isArray(params.enrolledCourseIds) ? params.enrolledCourseIds : [])
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );
  const fullName =
    [firstName, lastName].filter(Boolean).join(' ') || username || `طالب_${tgIdStr}`;
  const nowIso = new Date().toISOString();

  try {
    const isNumericTgId = /^\d+$/.test(tgIdStr);
    const [banSnap, snapStr, snapNum] = await Promise.all([
      withTimeout(getDoc(doc(db, 'banned_emails', `tg_${tgIdStr}`)), 1400).catch(() => null),
      withTimeout(getDocs(query(collection(db, 'users'), where('telegramId', '==', tgIdStr))), 1400).catch(
        () => null
      ),
      isNumericTgId
        ? withTimeout(
            getDocs(query(collection(db, 'users'), where('telegramId', '==', Number(tgIdStr)))),
            1400
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (banSnap?.exists()) {
      return { user: { telegramId: tgIdStr, isDeleted: true }, blocked: true, permanent: true };
    }

    const combinedDocs = [...(snapStr?.docs || []), ...(snapNum?.docs || [])];
    const seen = new Set<string>();
    let userDoc: any = null;
    for (const d of combinedDocs) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const data = d.data();
      if (data?.isDeleted) {
        return { user: { ...data, id: d.id }, blocked: true, permanent: true };
      }
      userDoc = d;
      break;
    }

    if (userDoc) {
      const existingData = userDoc.data();
      const existingCourses = Array.isArray(existingData.enrolledCourseIds)
        ? existingData.enrolledCourseIds
            .filter((c: unknown): c is string => typeof c === 'string')
            .map((c: string) => c.trim())
            .filter(Boolean)
        : [];
      const mergedCourses = Array.from(new Set([...existingCourses, ...incomingCourses]));
      const existingSavedPhoto = String(existingData.photoUrl || '').trim();
      const hasCustomAvatar =
        existingSavedPhoto.startsWith('raad-avatar:') || existingSavedPhoto.startsWith('data:image/');
      const nextPhotoUrl = hasCustomAvatar ? existingSavedPhoto : photoUrl || existingSavedPhoto;
      const nextTgPhotoUrl =
        explicitTgPhoto || photoUrl || String(existingData.telegramPhotoUrl || '').trim();

      const resolvedUser = {
        ...existingData,
        id: userDoc.id,
        authProvider: 'telegram',
        name: firstName || lastName ? fullName : existingData.name || fullName,
        telegramId: tgIdStr,
        telegramUsername: username || existingData.telegramUsername || '',
        photoUrl: nextPhotoUrl,
        ...(nextTgPhotoUrl ? { telegramPhotoUrl: nextTgPhotoUrl } : {}),
        enrolledCourseIds: mergedCourses,
        telegramChatId: resolvedChatId || existingData.telegramChatId || '',
        phone: resolvedPhone || existingData.phone || '',
        lastLoginAt: nowIso,
      };
      const patch: Record<string, any> = { lastLoginAt: nowIso };
      if (resolvedUser.name !== (existingData.name || '')) patch.name = resolvedUser.name;
      if (resolvedUser.telegramUsername !== (existingData.telegramUsername || '')) {
        patch.telegramUsername = resolvedUser.telegramUsername;
      }
      if (resolvedUser.photoUrl !== (existingData.photoUrl || '')) {
        patch.photoUrl = resolvedUser.photoUrl;
      }
      if (nextTgPhotoUrl && nextTgPhotoUrl !== String(existingData.telegramPhotoUrl || '')) {
        patch.telegramPhotoUrl = nextTgPhotoUrl;
      }
      if (mergedCourses.length > existingCourses.length) {
        patch.enrolledCourseIds = mergedCourses;
      }
      if (resolvedChatId && resolvedChatId !== String(existingData.telegramChatId || '')) {
        patch.telegramChatId = resolvedChatId;
      }
      if (resolvedPhone && resolvedPhone !== String(existingData.phone || '')) {
        patch.phone = resolvedPhone;
      }
      await withTimeout(updateDoc(doc(db, 'users', userDoc.id), patch), 1200).catch(() => {});
      if (resolvedUser.phone && (resolvedChatId || resolvedUser.telegramChatId)) {
        await recordTelegramPhoneLinkInDb({
          phone: resolvedUser.phone,
          telegramId: tgIdStr,
          chatId: resolvedChatId || resolvedUser.telegramChatId,
          userId: resolvedUser.id,
          name: resolvedUser.name,
          username: resolvedUser.telegramUsername,
        });
      }
      return { user: resolvedUser };
    }

    const newUserData = {
      name: fullName,
      authProvider: 'telegram',
      email: username ? `${username.toLowerCase()}@telegram.user` : `tg_${tgIdStr}@raad.platform`,
      password: `auto_tg_${tgIdStr}`,
      daysAllowed: 0,
      isUnlimited: false,
      isVip: false,
      subscriptionStatus: 'unspecified',
      subscriptionStartDate: '',
      subscriptionEndDate: '',
      isCounterPaused: false,
      pausedRemainingDays: 0,
      isIndividuallyBlocked: false,
      isIndividuallyWhitelisted: false,
      watchedVideoIds: [],
      totalExamsTaken: 0,
      averageScore: 0,
      enrolledCourseIds: incomingCourses,
      preferredThemeColor: 'default',
      telegramId: tgIdStr,
      telegramChatId: resolvedChatId,
      telegramUsername: username,
      phone: resolvedPhone,
      photoUrl,
      ...(explicitTgPhoto || photoUrl ? { telegramPhotoUrl: explicitTgPhoto || photoUrl } : {}),
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };

    const newDocRef = doc(collection(db, 'users'));
    await withTimeout(setDoc(newDocRef, newUserData), 1500).catch(() => {});
    void addDoc(collection(db, 'folders'), {
      userId: newDocRef.id,
      courseId: 'course_default_1',
      title: 'مجلد الاخطاء',
      isDefaultMistakesFolder: true,
      createdAt: nowIso,
    }).catch(() => {});

    const createdUser = { ...newUserData, id: newDocRef.id };
    if (resolvedPhone && resolvedChatId) {
      await recordTelegramPhoneLinkInDb({
        phone: resolvedPhone,
        telegramId: tgIdStr,
        chatId: resolvedChatId,
        userId: createdUser.id,
        name: createdUser.name,
        username: createdUser.telegramUsername,
      });
    }
    return { user: createdUser };
  } catch {
    const fallbackUser = {
      id: `tg_${tgIdStr}`,
      authProvider: 'telegram',
      name: fullName,
      email: username ? `${username.toLowerCase()}@telegram.user` : `tg_${tgIdStr}@raad.platform`,
      password: `auto_tg_${tgIdStr}`,
      daysAllowed: 0,
      isUnlimited: false,
      isVip: false,
      subscriptionStatus: 'unspecified',
      subscriptionStartDate: '',
      subscriptionEndDate: '',
      isCounterPaused: false,
      pausedRemainingDays: 0,
      isIndividuallyBlocked: false,
      isIndividuallyWhitelisted: false,
      watchedVideoIds: [],
      totalExamsTaken: 0,
      averageScore: 0,
      enrolledCourseIds: incomingCourses,
      preferredThemeColor: 'default',
      telegramId: tgIdStr,
      telegramChatId: resolvedChatId,
      telegramUsername: username,
      phone: resolvedPhone,
      photoUrl,
      ...(explicitTgPhoto || photoUrl ? { telegramPhotoUrl: explicitTgPhoto || photoUrl } : {}),
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };
    return { user: fallbackUser };
  }
}

export async function sendTelegramWelcomeMessage(
  botToken: string,
  chatId: string | number,
  options?: { removeKeyboard?: boolean; returnOrigin?: string; sessionToken?: string }
): Promise<boolean> {
  const cid = String(chatId || '').trim();
  if (!botToken || !cid) return false;
  const payload: Record<string, any> = {
    chat_id: cid,
    text: TELEGRAM_WELCOME_MESSAGE,
  };
  if (options?.returnOrigin && options?.sessionToken) {
    payload.reply_markup = {
      inline_keyboard: [
        [
          {
            text: '🚀 العودة للمنصة وإكمال الدخول',
            url: `${options.returnOrigin}/?tg_bot_session=${encodeURIComponent(options.sessionToken)}`,
          },
        ],
      ],
    };
  } else if (options?.removeKeyboard) {
    payload.reply_markup = { remove_keyboard: true };
  }
  const res = await telegramBotApi(botToken, 'sendMessage', payload, 3500);
  return Boolean(res.ok);
}

export async function getSessionFromDb(token: string): Promise<any | null> {
  if (!token) return null;
  try {
    const db = getDb();
    const snap = await withTimeout(getDoc(doc(db, 'telegram_login_sessions', token)), 1500);
    if (!snap.exists()) return null;
    return snap.data();
  } catch {
    return null;
  }
}

export async function saveSessionToDb(token: string, data: Record<string, any>) {
  if (!token) return;
  try {
    const db = getDb();
    await withTimeout(
      setDoc(doc(db, 'telegram_login_sessions', token), data, { merge: true }),
      1500
    ).catch(() => {});
  } catch {}
}

export async function handleTelegramBotUpdateInDb(update: any, botToken: string) {
  if (!update || typeof update !== 'object') return;
  const db = getDb();

  if (update.callback_query) {
    const cq = update.callback_query;
    const data = String(cq.data || '').trim();
    const from = cq.from;
    const chatId = String(cq.message?.chat?.id || from?.id || '').trim();
    if (data.startsWith('confirm_login:')) {
      const token = data.slice('confirm_login:'.length).trim();
      const session = await getSessionFromDb(token);
      if (!session || Date.now() > Number(session.expiresAt || 0)) {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'انتهت صلاحية هذا الطلب، يرجى إعادة المحاولة من الموقع.',
          show_alert: true,
        });
        return;
      }
      if (session.expectedTelegramId && from?.id && String(from.id) !== session.expectedTelegramId) {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'هذا الطلب يخص حساباً آخر.',
          show_alert: true,
        });
        return;
      }
      if (session.status === 'verified') {
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'تم تأكيد الدخول بالفعل ✅',
        });
        return;
      }

      const resolved = await resolveOrCreateTelegramStudentInDb({
        telegramId: from.id,
        firstName: from.first_name,
        lastName: from.last_name,
        username: from.username,
        chatId,
        phone: session.phone,
      });

      if (resolved.blocked) {
        await saveSessionToDb(token, {
          status: 'blocked',
          error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
        });
        await telegramBotApi(botToken, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'هذا الحساب محظور من الإدارة.',
          show_alert: true,
        });
        return;
      }

      const proof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id),
        botToken
      );

      await saveSessionToDb(token, {
        status: 'verified',
        user: resolved.user,
        sessionProof: proof,
      });

      await telegramBotApi(botToken, 'answerCallbackQuery', {
        callback_query_id: cq.id,
        text: 'تم تأكيد الدخول بنجاح ✅',
      });
      await sendTelegramWelcomeMessage(botToken, chatId, {
        returnOrigin: session.returnOrigin,
        sessionToken: token,
      });
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.from) return;
  const from = msg.from;
  const chatId = String(msg.chat?.id || from.id).trim();
  const text = String(msg.text || '').trim();

  if (msg.contact && msg.contact.phone_number) {
    if (msg.contact.user_id && String(msg.contact.user_id) !== String(from.id)) {
      await telegramBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: 'يرجى مشاركة رقم هاتفك الشخصي عبر الزر المخصص.',
      });
      return;
    }
    const normPhone = normalizePhoneNumber(msg.contact.phone_number);
    if (!normPhone) return;

    const resolved = await resolveOrCreateTelegramStudentInDb({
      telegramId: from.id,
      firstName: from.first_name,
      lastName: from.last_name,
      username: from.username,
      chatId,
      phone: normPhone,
    });

    if (resolved.blocked) {
      await telegramBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        text: 'هذا الحساب تم حظره نهائياً من قبل الإدارة.',
        reply_markup: { remove_keyboard: true },
      });
      return;
    }

    const pendingSnap = await withTimeout(
      getDocs(
        query(
          collection(db, 'telegram_login_sessions'),
          where('phone', '==', normPhone),
          where('status', '==', 'pending')
        )
      ),
      1400
    ).catch(() => null);

    let latestSession: any = null;
    if (pendingSnap && !pendingSnap.empty) {
      pendingSnap.docs.forEach((d) => {
        const s = d.data();
        if (Date.now() <= Number(s.expiresAt || 0)) {
          if (!latestSession || Number(s.createdAt || 0) > Number(latestSession.createdAt || 0)) {
            latestSession = { ...s, token: s.token || d.id };
          }
        }
      });
    }

    if (latestSession?.token) {
      const proof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id),
        botToken
      );
      await saveSessionToDb(latestSession.token, {
        status: 'verified',
        user: resolved.user,
        sessionProof: proof,
      });
    }

    await sendTelegramWelcomeMessage(botToken, chatId, {
      removeKeyboard: true,
      returnOrigin: latestSession?.returnOrigin,
      sessionToken: latestSession?.token,
    });
    return;
  }

  const startMatch = /^\/start(?:@\w+)?(?:\s+login_([a-zA-Z0-9_-]{8,64}))?$/i.exec(text);
  if (startMatch) {
    const token = startMatch[1];
    if (token) {
      const session = await getSessionFromDb(token);
      if (!session || Date.now() > Number(session.expiresAt || 0)) {
        await telegramBotApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: 'انتهت صلاحية رابط الدخول، يرجى العودة للمنصة وإعادة المحاولة.',
        });
        return;
      }

      const resolved = await resolveOrCreateTelegramStudentInDb({
        telegramId: from.id,
        firstName: from.first_name,
        lastName: from.last_name,
        username: from.username,
        chatId,
        phone: session.phone,
      });

      if (resolved.blocked) {
        await saveSessionToDb(token, {
          status: 'blocked',
          error: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
        });
        await telegramBotApi(botToken, 'sendMessage', {
          chat_id: chatId,
          text: 'هذا الحساب تم حظره نهائياً من قبل الإدارة ولا يمكن تسجيل الدخول به مرة أخرى.',
        });
        return;
      }

      const proof = signTelegramSessionProof(
        String(resolved.user.id || ''),
        String(resolved.user.telegramId || from.id),
        botToken
      );
      await saveSessionToDb(token, {
        status: 'verified',
        user: resolved.user,
        sessionProof: proof,
      });

      await sendTelegramWelcomeMessage(botToken, chatId, {
        removeKeyboard: true,
        returnOrigin: session.returnOrigin,
        sessionToken: token,
      });
      return;
    }

    await telegramBotApi(botToken, 'sendMessage', {
      chat_id: chatId,
      text: 'أهلاً بك في منصة أقسام رعد! 🌹\nاضغط على الزر بالأسفل لمشاركة رقم هاتفك وإتمام تسجيل الدخول:',
      reply_markup: {
        keyboard: [[{ text: '📱 مشاركة رقم هاتفي لتسجيل الدخول', request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    });
  }
}

export async function pollPendingTelegramUpdatesOnce(botToken: string) {
  try {
    const db = getDb();
    const stateRef = doc(db, 'system_settings', 'telegram_poll_cursor');
    const stateSnap = await withTimeout(getDoc(stateRef), 900).catch(() => null);
    let offset = Number(stateSnap?.data()?.offset || 0);

    const resp = await telegramBotApi<any[]>(
      botToken,
      'getUpdates',
      {
        offset,
        limit: 20,
        timeout: 0,
        allowed_updates: ['message', 'callback_query'],
      },
      2200
    );

    if (resp.ok && Array.isArray(resp.result) && resp.result.length > 0) {
      for (const upd of resp.result) {
        if (typeof upd?.update_id === 'number' && upd.update_id >= offset) {
          offset = upd.update_id + 1;
        }
        await handleTelegramBotUpdateInDb(upd, botToken).catch(() => {});
      }
      await withTimeout(setDoc(stateRef, { offset, updatedAt: Date.now() }, { merge: true }), 900).catch(
        () => {}
      );
    } else if (resp.error_code === 409) {
      const info = await telegramBotApi<any>(botToken, 'getWebhookInfo', {}, 1500);
      if (info?.result?.url && (info.result.url.includes('ais-') || info.result.last_error_message)) {
        await telegramBotApi(botToken, 'deleteWebhook', { drop_pending_updates: false }, 1500);
      }
    }
  } catch {}
}

export function cleanExpiredCheck(session: any): boolean {
  return Boolean(session?.expiresAt && Date.now() > Number(session.expiresAt));
}

export async function checkBannedByUserIdOrTg(telegramId: string): Promise<boolean> {
  try {
    const db = getDb();
    const snap = await withTimeout(getDoc(doc(db, 'banned_emails', `tg_${telegramId}`)), 1200).catch(
      () => null
    );
    return Boolean(snap?.exists());
  } catch {
    return false;
  }
}
