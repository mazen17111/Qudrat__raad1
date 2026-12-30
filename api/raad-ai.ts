import { handleRaadAiRequest } from './_raadAiCore';

function parseBodyIfNeeded(body: unknown): unknown {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const result = await handleRaadAiRequest({
    method: req.method,
    body: parseBodyIfNeeded(req.body),
    headers: req.headers,
    remoteAddress: req.socket?.remoteAddress || '',
  });

  return res.status(result.status).json(result.body);
}
