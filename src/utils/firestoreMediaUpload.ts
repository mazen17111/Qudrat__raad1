import { collection, doc, setDoc } from 'firebase/firestore';
import { db, isQuotaExceededActive } from '../firebase';

const FIRESTORE_CHUNK_SIZE = 380_000;

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + step));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

function inferMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v') || lower.endsWith('.mov')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

export interface UploadedMediaResult {
  success: boolean;
  url?: string;
  backupUrl?: string;
  inlineDataUrl?: string;
  mediaId?: string;
  fileName: string;
  fileSize: string;
  savedInFirebase?: boolean;
  error?: string;
}

/**
 * Uploads any video/PDF/document reliably for both Vite/Express dev AND Vercel production:
 * 1) Tries POST /api/upload ONLY if the endpoint actually returns JSON `{ success, url }`
 *    (on Vercel static/SPA routing, non-existing /api/upload returns HTML or 404/405).
 * 2) Falls back automatically to chunked Firestore storage (`media_files/{mediaId}/chunks/{idx}`),
 *    which `/api/media/{mediaId}` streams cleanly across all browsers & devices with HTTP Range support!
 * 3) For small files (< 350 KB) when quota is tight, also supports inline dataURL fallback.
 */
export async function uploadMediaFileToPlatform(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  const sizeMb = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;

  // Step 1: Try Express /api/upload first when available (and validate strict JSON response)
  try {
    const serverRes = await new Promise<UploadedMediaResult | null>((resolve) => {
      const formData = new FormData();
      formData.append('file', file);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload');
      xhr.timeout = 25_000;

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.min(85, Math.round((event.loaded / event.total) * 85)));
        }
      };

      xhr.onload = () => {
        const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
        if (xhr.status >= 200 && xhr.status < 300 && contentType.includes('application/json')) {
          try {
            const data = JSON.parse(xhr.responseText);
            if (data?.success && data?.url) {
              const fallbackUrl =
                data.localUrl && data.localUrl !== data.url
                  ? String(data.localUrl)
                  : data.mediaId && `/api/media/${data.mediaId}` !== data.url
                  ? `/api/media/${data.mediaId}`
                  : '';
              onProgress?.(100);
              resolve({
                success: true,
                url: String(data.url),
                backupUrl: fallbackUrl || undefined,
                mediaId: data.mediaId ? String(data.mediaId) : undefined,
                fileName: data.fileName ? String(data.fileName) : file.name,
                fileSize: data.fileSize ? String(data.fileSize) : sizeMb,
                savedInFirebase: Boolean(data.savedInFirebase),
              });
              return;
            }
          } catch {}
        }
        resolve(null);
      };

      xhr.onerror = () => resolve(null);
      xhr.ontimeout = () => resolve(null);
      xhr.send(formData);
    });

    if (serverRes?.success && serverRes.url) {
      return serverRes;
    }
  } catch {}

  // Step 2: Direct Chunked Firestore Media Upload (works natively with Vercel `api/media.ts`)
  const mimeType = inferMimeType(file);
  if (!isQuotaExceededActive()) {
    try {
      const mediaId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const totalChunks = Math.max(1, Math.ceil(file.size / FIRESTORE_CHUNK_SIZE));
      const mediaRef = doc(collection(db, 'media_files'), mediaId);

      // Upload chunks first so api/media.ts never reads incomplete metadata before chunks exist
      for (let idx = 0; idx < totalChunks; idx++) {
        const start = idx * FIRESTORE_CHUNK_SIZE;
        const end = Math.min(file.size, start + FIRESTORE_CHUNK_SIZE);
        const buf = await file.slice(start, end).arrayBuffer();
        const base64 = uint8ArrayToBase64(new Uint8Array(buf));
        await setDoc(doc(mediaRef, 'chunks', String(idx)), { data: base64 });
        if (onProgress) {
          onProgress(Math.min(96, Math.round(((idx + 1) / totalChunks) * 92)));
        }
      }

      await setDoc(mediaRef, {
        storedInFirestore: true,
        size: file.size,
        chunkSize: FIRESTORE_CHUNK_SIZE,
        totalChunks,
        fileName: file.name,
        mimeType,
        createdAt: new Date().toISOString(),
      });

      onProgress?.(100);
      return {
        success: true,
        url: `/api/media/${encodeURIComponent(mediaId)}`,
        mediaId,
        fileName: file.name,
        fileSize: sizeMb,
        savedInFirebase: true,
      };
    } catch (err) {
      console.warn('Direct Firestore chunked media upload failed:', err);
    }
  }

  // Step 3: Safe inline dataURL fallback ONLY for compact files (< 350 KB)
  if (file.size > 0 && file.size <= 350 * 1024) {
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      if (dataUrl) {
        onProgress?.(100);
        return {
          success: true,
          url: dataUrl,
          inlineDataUrl: dataUrl,
          fileName: file.name,
          fileSize: sizeMb,
          savedInFirebase: false,
        };
      }
    } catch {}
  }

  return {
    success: false,
    fileName: file.name,
    fileSize: sizeMb,
    error: 'تعذر رفع الملف إلى الخادم السحابي. يرجى المحاولة مرة أخرى أو استخدام رابط مباشر.',
  };
}
