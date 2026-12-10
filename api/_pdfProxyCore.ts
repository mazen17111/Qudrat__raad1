import {
  isSafeExternalImageHostResolved,
  isSafeExternalImageUrl,
} from './_imageProxyCore';

export const isSafeExternalPdfUrl = isSafeExternalImageUrl;

const MAX_PDF_BYTES = 24 * 1024 * 1024; // 24 MB safe limit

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
    if (host === 'drive.google.com' || host === 'docs.google.com' || host === 'drive.usercontent.google.com') {
      const docMatch = u.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
      const slideMatch = u.pathname.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/);
      const sheetMatch = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);

      if (docMatch?.[1]) {
        pushTarget(`https://docs.google.com/document/d/${encodeURIComponent(docMatch[1])}/export?format=pdf`);
      } else if (slideMatch?.[1]) {
        pushTarget(`https://docs.google.com/presentation/d/${encodeURIComponent(slideMatch[1])}/export/pdf`);
      } else if (sheetMatch?.[1]) {
        pushTarget(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetMatch[1])}/export?format=pdf`);
      }

      const driveId = fileMatch?.[1] || u.searchParams.get('id') || '';
      if (driveId) {
        pushTarget(
          `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`
        );
        pushTarget(
          `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(driveId)}`
        );
      }
    }
    if (host.includes('dropbox.com')) {
      const dbUrl = new URL(clean);
      dbUrl.searchParams.delete('dl');
      dbUrl.searchParams.set('raw', '1');
      pushTarget(dbUrl.toString());
    }
    if (host === '1drv.ms' || host.includes('onedrive.live.com')) {
      const odUrl = new URL(clean);
      odUrl.searchParams.set('download', '1');
      pushTarget(odUrl.toString());
    }
  } catch {}

  pushTarget(clean);
  return targets;
}

function isPdfBuffer(buffer: Buffer, rawContentType: string): boolean {
  if (!buffer || buffer.length < 5) return false;
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  if (headerSlice.includes('%PDF-')) {
    return true;
  }
  const ctype = (rawContentType || '').toLowerCase().split(';')[0].trim();
  if (ctype === 'application/pdf' || ctype === 'application/x-pdf') {
    const startTrim = headerSlice.trimStart().toLowerCase();
    return !startTrim.startsWith('<html') && !startTrim.startsWith('<!doctype');
  }
  return false;
}

function extractDriveConfirmDownloadUrl(html: string, baseUrl: string): string | null {
  try {
    const formMatch = html.match(/<form[^>]+id=["']download-form["'][^>]+action=["']([^"']+)["']/i);
    if (formMatch?.[1]) {
      const actionUrl = new URL(formMatch[1].replace(/&amp;/g, '&'), baseUrl);
      const inputMatches = Array.from(
        html.matchAll(/<input[^>]+type=["']hidden["'][^>]+name=["']([^"']+)["'][^>]+value=["']([^"']*)["']/gi)
      );
      for (const m of inputMatches) {
        if (m[1]) actionUrl.searchParams.set(m[1], m[2] || '');
      }
      if (!actionUrl.searchParams.has('confirm')) {
        actionUrl.searchParams.set('confirm', 't');
      }
      if (isSafeExternalPdfUrl(actionUrl.toString())) {
        return actionUrl.toString();
      }
    }

    const hrefMatch = html.match(/href=["']([^"']*confirm=[^"']+)["']/i);
    if (hrefMatch?.[1]) {
      const resolved = new URL(hrefMatch[1].replace(/&amp;/g, '&'), baseUrl).toString();
      if (isSafeExternalPdfUrl(resolved)) return resolved;
    }
  } catch {}
  return null;
}

export async function fetchExternalPdfBuffer(
  rawUrl: string,
  depth = 0
): Promise<{ buffer: Buffer; mimeType: string; resolvedUrl: string } | null> {
  if (depth > 3) return null;
  const candidates = depth === 0 ? normalizeExternalPdfFetchTargets(rawUrl) : [rawUrl];

  for (const candidateUrl of candidates) {
    if (!(await isSafeExternalImageHostResolved(candidateUrl))) continue;
    let currentUrl = candidateUrl;

    try {
      for (let hop = 0; hop <= 5; hop++) {
        if (!(await isSafeExternalImageHostResolved(currentUrl))) break;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 16000);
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
        const contentLen = Number(resp.headers.get('content-length') || '0');
        if (contentLen > MAX_PDF_BYTES) break;

        const rawCtype = (resp.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
        const arrBuf = await resp.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        if (buffer.length === 0 || buffer.length > MAX_PDF_BYTES) break;

        if (isPdfBuffer(buffer, rawCtype)) {
          return { buffer, mimeType: 'application/pdf', resolvedUrl: currentUrl };
        }

        if (rawCtype.includes('text/html') || rawCtype === '' || rawCtype.includes('application/xhtml')) {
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

const g = globalThis as any;
export const proxiedPdfMemoryCache: Map<
  string,
  { buffer: Buffer; mimeType: string; cachedAt: number }
> = g.__raadVercelPdfProxyCache || (g.__raadVercelPdfProxyCache = new Map());

export const PROXY_PDF_TTL_MS = 10 * 60 * 1000;
export const MAX_PROXY_PDF_ENTRIES = 10;
