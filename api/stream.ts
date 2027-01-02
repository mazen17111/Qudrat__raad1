import { Readable } from 'node:stream';

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h === '0.0.0.0' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function normalizeTargetUrl(raw: string): string | null {
  let clean = (raw || '').trim();
  if (!clean) return null;
  if (clean.startsWith('//')) clean = `https:${clean}`;
  if (!/^https?:\/\//i.test(clean)) return null;

  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isBlockedHostname(parsed.hostname)) return null;

    // Normalize Dropbox links to raw binary download
    if (parsed.hostname.toLowerCase().includes('dropbox.com')) {
      if (parsed.searchParams.get('dl') === '0') {
        parsed.searchParams.delete('dl');
      }
      if (!parsed.searchParams.has('raw') && parsed.searchParams.get('dl') !== '1') {
        parsed.searchParams.set('raw', '1');
      }
      return parsed.toString();
    }

    // Normalize Google Drive direct download links
    const driveFile = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
    if (parsed.hostname.toLowerCase().includes('drive.google.com') && driveFile?.[1]) {
      return `https://drive.google.com/uc?export=download&id=${driveFile[1]}`;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

function guessContentType(upstreamType: string | null, urlStr: string): string {
  const lowerType = (upstreamType || '').toLowerCase().split(';')[0].trim();
  if (
    lowerType.startsWith('video/') ||
    lowerType.startsWith('audio/') ||
    lowerType.includes('mpegurl') ||
    lowerType.includes('mp2t')
  ) {
    return upstreamType || lowerType;
  }
  const lowerUrl = urlStr.toLowerCase().split('?')[0];
  if (lowerUrl.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
  if (lowerUrl.endsWith('.mpd')) return 'application/dash+xml';
  if (lowerUrl.endsWith('.webm')) return 'video/webm';
  if (lowerUrl.endsWith('.ogg') || lowerUrl.endsWith('.ogv')) return 'video/ogg';
  if (lowerUrl.endsWith('.mov')) return 'video/mp4';
  if (lowerUrl.endsWith('.m4v') || lowerUrl.endsWith('.mp4')) return 'video/mp4';
  return lowerType && lowerType !== 'application/octet-stream' ? lowerType : 'video/mp4';
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    return res.status(204).end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).end();
  }

  const rawParam = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  const targetUrl = normalizeTargetUrl(typeof rawParam === 'string' ? rawParam : '');
  if (!targetUrl) {
    return res.status(400).send('Invalid video url');
  }

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: '*/*',
  };

  if (typeof req.headers?.range === 'string' && req.headers.range.trim()) {
    headers.Range = req.headers.range.trim();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status === 404 ? 404 : 502).end();
    }

    const upstreamContentType = upstream.headers.get('content-type');
    // Reject HTML pages masquerading as video streams so client can switch to iframe fallback cleanly
    if (upstreamContentType && upstreamContentType.toLowerCase().includes('text/html') && !targetUrl.toLowerCase().endsWith('.m3u8')) {
      return res.status(415).send('Upstream returned HTML instead of video stream');
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    res.setHeader('Content-Type', guessContentType(upstreamContentType, upstream.url || targetUrl));
    res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(upstream.status);

    if (req.method === 'HEAD' || !upstream.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    nodeStream.on('error', () => {
      try {
        if (!res.headersSent) res.status(502);
        res.end();
      } catch {}
    });
    nodeStream.pipe(res);
  } catch {
    clearTimeout(timeout);
    if (!res.headersSent) {
      return res.status(502).send('Stream proxy unavailable');
    }
    try {
      res.end();
    } catch {}
  }
}
