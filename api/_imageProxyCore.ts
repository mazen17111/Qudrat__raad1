import net from 'net';
import dns from 'dns/promises';

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (
    clean === '::1' ||
    clean === '::' ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  const parts = clean.split('.').map((n) => Number(n));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function isSafeExternalImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateOrReservedIp(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function isSafeExternalImageHostResolved(rawUrl: string): Promise<boolean> {
  if (!isSafeExternalImageUrl(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    const lookedUp = await Promise.race([
      dns.lookup(host, { all: true }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (Array.isArray(lookedUp) && lookedUp.length > 0) {
      return lookedUp.every((rec) => !isPrivateOrReservedIp(rec.address));
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeExternalImageFetchTargets(rawUrl: string): string[] {
  let clean = rawUrl.trim();
  if (
    clean &&
    !clean.startsWith('http://') &&
    !clean.startsWith('https://') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/|$)/.test(clean)
  ) {
    clean = `https://${clean}`;
  }

  const targets: string[] = [];
  const pushTarget = (u: string) => {
    if (u && !targets.includes(u)) targets.push(u);
  };

  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const driveId = fileMatch?.[1] || u.searchParams.get('id') || '';
      if (driveId) {
        pushTarget(`https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`);
        pushTarget(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`);
      }
    }
    if (host.includes('dropbox.com')) {
      const dbUrl = new URL(clean);
      dbUrl.searchParams.delete('dl');
      dbUrl.searchParams.set('raw', '1');
      pushTarget(dbUrl.toString());
    }
  } catch {}

  pushTarget(clean);
  return targets;
}

export function detectImageMimeFromBuffer(buffer: Buffer, headerMime: string): string | null {
  const ctype = (headerMime || '').toLowerCase().split(';')[0].trim();
  if (ctype.startsWith('image/')) return ctype;
  if (!buffer || buffer.length < 4) return null;

  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) {
    return 'image/gif';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    /^(?:avif|avis|heic|mif1)/i.test(buffer.subarray(8, 12).toString('ascii'))
  ) {
    return 'image/avif';
  }
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return 'image/x-icon';
  }
  const head = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'image/svg+xml';
  }
  return null;
}

export function extractImageUrlFromHtml(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
    /<img[^>]+id=["'](?:main-image|image|full-image|direct-image)[^"']*["'][^>]+src=["']([^"']+)["']/i,
    /<img[^>]+src=["']([^"']+\.(?:png|jpe?g|webp|gif|avif|bmp)(?:\?[^"']*)?)["']/i,
  ];
  for (const rx of patterns) {
    const match = html.match(rx);
    if (match?.[1]) {
      try {
        const resolved = new URL(match[1].replace(/&amp;/g, '&').trim(), baseUrl).toString();
        if (isSafeExternalImageUrl(resolved)) {
          return resolved;
        }
      } catch {}
    }
  }
  return null;
}

export async function fetchExternalImageBuffer(
  rawUrl: string,
  depth = 0
): Promise<{ buffer: Buffer; mimeType: string; resolvedUrl: string } | null> {
  if (depth > 4) return null;
  const candidates = depth === 0 ? normalizeExternalImageFetchTargets(rawUrl) : [rawUrl];

  for (const candidateUrl of candidates) {
    if (!(await isSafeExternalImageHostResolved(candidateUrl))) continue;
    let currentUrl = candidateUrl;

    try {
      for (let hop = 0; hop <= 4; hop++) {
        if (!(await isSafeExternalImageHostResolved(currentUrl))) break;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          },
        }).finally(() => clearTimeout(timer));

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }

        if (!resp.ok) break;
        const rawCtype = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
        const arrBuf = await resp.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) break;

        const detectedMime = detectImageMimeFromBuffer(buffer, rawCtype);
        if (detectedMime) {
          return { buffer, mimeType: detectedMime, resolvedUrl: currentUrl };
        }

        if (rawCtype.includes('text/html') || rawCtype === '' || rawCtype.includes('application/xhtml')) {
          const htmlSample = buffer.subarray(0, 128 * 1024).toString('utf8');
          const extracted = extractImageUrlFromHtml(htmlSample, currentUrl);
          if (extracted && extracted !== currentUrl) {
            const nested = await fetchExternalImageBuffer(extracted, depth + 1);
            if (nested) return nested;
          }
        }
        break;
      }
    } catch {}
  }

  return null;
}

const g = globalThis as any;
export const proxiedImageMemoryCache: Map<
  string,
  { buffer: Buffer; mimeType: string; cachedAt: number }
> = g.__raadVercelImageProxyCache || (g.__raadVercelImageProxyCache = new Map());

export const PROXY_IMAGE_TTL_MS = 10 * 60 * 1000;
export const MAX_PROXY_IMAGE_ENTRIES = 40;
