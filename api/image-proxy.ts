import {
  fetchExternalImageBuffer,
  isSafeExternalImageUrl,
  MAX_PROXY_IMAGE_ENTRIES,
  PROXY_IMAGE_TTL_MS,
  proxiedImageMemoryCache,
} from './_imageProxyCore';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  let rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  if (
    rawUrl &&
    !rawUrl.startsWith('http://') &&
    !rawUrl.startsWith('https://') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(rawUrl)
  ) {
    rawUrl = `https://${rawUrl}`;
  }

  if (!rawUrl || !isSafeExternalImageUrl(rawUrl)) {
    return res.status(400).end();
  }

  const cached = proxiedImageMemoryCache.get(rawUrl);
  if (cached && Date.now() - cached.cachedAt < PROXY_IMAGE_TTL_MS) {
    res.setHeader('Content-Type', cached.mimeType);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    return res.status(200).send(cached.buffer);
  }

  const fetched = await fetchExternalImageBuffer(rawUrl);
  if (!fetched) {
    return res.status(404).end();
  }

  if (proxiedImageMemoryCache.size >= MAX_PROXY_IMAGE_ENTRIES) {
    const oldestKey = proxiedImageMemoryCache.keys().next().value;
    if (oldestKey) proxiedImageMemoryCache.delete(oldestKey);
  }
  proxiedImageMemoryCache.set(rawUrl, {
    buffer: fetched.buffer,
    mimeType: fetched.mimeType,
    cachedAt: Date.now(),
  });

  res.setHeader('Content-Type', fetched.mimeType);
  res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  return res.status(200).send(fetched.buffer);
}
