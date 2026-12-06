import {
  DEFAULT_BOT_USERNAME,
  getActiveBotUsername,
  getTelegramBotToken,
} from '../_telegramCore';

export default async function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const botToken = await getTelegramBotToken();
  const botUsername = botToken ? await getActiveBotUsername(botToken) : DEFAULT_BOT_USERNAME;
  return res.status(200).json({
    ok: true,
    configured: Boolean(botToken),
    botUsername,
  });
}
