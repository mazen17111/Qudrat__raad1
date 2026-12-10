import {
  isSafeExternalImageUrl,
  isSafeExternalImageHostResolved,
} from './_imageProxyCore';

export const MAX_PROXY_PDF_BYTES = 25 * 1024 * 1024;
export const PROXY_PDF_TTL_MS = 10 * 60 * 1000;
export const MAX_PROXY_PDF_ENTRIES = 16;

const g = globalThis as any;
export const proxiedPdfMemoryCache: Map<
  string,
  { buffer: Buffer; mimeType: string; cachedAt: number }
> = g.__raadVercelPdfProxyCache || (g.__raadVercelPdfProxyCache = new Map());

export function normalizeExternalPdfFetchTargets(rawUrl: string): string[] {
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
        pushTarget(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`);
        pushTarget(
          `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`
        );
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

export function isPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  // %PDF- may appear right at byte 0 or after a few leading whitespace/BOM bytes
  const head = buffer.subarray(0, 1024).toString('latin1');
  return head.includes('%PDF-');
}

function extractDriveConfirmDownloadUrl(html: string, baseUrl: string): string | null {
  try {
    const actionMatch = html.match(/<form[^>]+action=["']([^"']+)["'][^>]*>/i);
    const idMatch = html.match(/name=["']id["'][^>]+value=["']([^"']+)["']/i);
    const confirmMatch = html.match(/name=["']confirm["'][^>]+value=["']([^"']+)["']/i);
    const uuidMatch = html.match(/name=["']uuid["'][^>]+value=["']([^"']+)["']/i);
    if (actionMatch?.[1] && idMatch?.[1]) {
      const target = new URL(actionMatch[1].replace(/&amp;/g, '&'), baseUrl);
      target.searchParams.set('id', idMatch[1]);
      target.searchParams.set('export', 'download');
      if (confirmMatch?.[1]) target.searchParams.set('confirm', confirmMatch[1]);
      if (uuidMatch?.[1]) target.searchParams.set('uuid', uuidMatch[1]);
      if (isSafeExternalImageUrl(target.toString())) {
        return target.toString();
      }
    }

    const hrefMatch = html.match(/href=["']([^"']*confirm=[^"']+)["']/i);
    if (hrefMatch?.[1]) {
      const resolved = new URL(hrefMatch[1].replace(/&amp;/g, '&'), baseUrl).toString();
      if (isSafeExternalImageUrl(resolved)) {
        return resolved;
      }
    }
  } catch {}
  return null;
}

export async function fetchExternalPdfBuffer(
  rawUrl: string,
  depth = 0
): Promise<{ buffer: Buffer; mimeType: string; resolvedUrl: string } | null> {
  if (depth > 3 || !isSafeExternalImageUrl(rawUrl)) return null;
  const candidates = depth === 0 ? normalizeExternalPdfFetchTargets(rawUrl) : [rawUrl];

  for (const candidateUrl of candidates) {
    if (!(await isSafeExternalImageHostResolved(candidateUrl))) continue;
    let currentUrl = candidateUrl;

    try {
      for (let hop = 0; hop <= 5; hop++) {
        if (!(await isSafeExternalImageHostResolved(currentUrl))) break;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 14000);
        const resp = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'application/pdf,application/octet-stream,*/*;q=0.8',
          },
        }).finally(() => clearTimeout(timer));

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }

        if (!resp.ok) break;
        const contentLenHeader = Number(resp.headers.get('content-length') || '0');
        if (contentLenHeader > MAX_PROXY_PDF_BYTES) break;

        const rawCtype = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
        const arrBuf = await resp.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        if (buffer.length === 0 || buffer.length > MAX_PROXY_PDF_BYTES) break;

        if (isPdfBuffer(buffer)) {
          return {
            buffer,
            mimeType: 'application/pdf',
            resolvedUrl: currentUrl,
          };
        }

        if (
          rawCtype.includes('text/html') &&
          (currentUrl.includes('drive.google.com') || currentUrl.includes('googleusercontent.com'))
        ) {
          const htmlSample = buffer.subarray(0, 128 * 1024).toString('utf8');
          const confirmUrl = extractDriveConfirmDownloadUrl(htmlSample, currentUrl);
          if (confirmUrl && confirmUrl !== currentUrl) {
            const nested = await fetchExternalPdfBuffer(confirmUrl, depth + 1);
            if (nested) return nested;
          }
        }
        break;
      }
    } catch {}
  }

  return null;
}

export { isSafeExternalImageUrl };
