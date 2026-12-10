import {
  fetchExternalPdfBuffer,
  isSafeExternalPdfUrl,
  MAX_PROXY_PDF_ENTRIES,
  PROXY_PDF_TTL_MS,
  proxiedPdfMemoryCache,
} from './_pdfProxyCore';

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

  if (!rawUrl || !isSafeExternalPdfUrl(rawUrl)) {
    return res.status(400).end();
  }

  const cached = proxiedPdfMemoryCache.get(rawUrl);
  if (cached && Date.now() - cached.cachedAt < PROXY_PDF_TTL_MS) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    return res.status(200).send(cached.buffer);
  }

  const fetched = await fetchExternalPdfBuffer(rawUrl);
  if (!fetched) {
    return res.status(404).end();
  }

  if (proxiedPdfMemoryCache.size >= MAX_PROXY_PDF_ENTRIES) {
    const oldestKey = proxiedPdfMemoryCache.keys().next().value;
    if (oldestKey) proxiedPdfMemoryCache.delete(oldestKey);
  }
  proxiedPdfMemoryCache.set(rawUrl, {
    buffer: fetched.buffer,
    mimeType: fetched.mimeType,
    cachedAt: Date.now(),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=3600');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  return res.status(200).send(fetched.buffer);
}
