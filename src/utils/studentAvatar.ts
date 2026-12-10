export interface AvatarPreset {
  id: string;
  label: string;
  gradientClass: string;
  bgStyle: string;
  textColor: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'sky',
    label: 'أزرق رعد',
    gradientClass: 'from-sky-500 via-blue-600 to-indigo-600',
    bgStyle: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 52%, #4f46e5 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'emerald',
    label: 'أخضر زمردي',
    gradientClass: 'from-emerald-500 via-teal-600 to-cyan-700',
    bgStyle: 'linear-gradient(135deg, #10b981 0%, #0d9488 52%, #0e7490 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'violet',
    label: 'بنفسجي ملكي',
    gradientClass: 'from-violet-500 via-purple-600 to-indigo-700',
    bgStyle: 'linear-gradient(135deg, #8b5cf6 0%, #9333ea 52%, #4338ca 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'crimson',
    label: 'عنابي أنيق',
    gradientClass: 'from-rose-500 via-red-600 to-pink-700',
    bgStyle: 'linear-gradient(135deg, #f43f5e 0%, #dc2626 52%, #be185d 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'amber',
    label: 'ذهبي دافئ',
    gradientClass: 'from-amber-500 via-orange-600 to-rose-600',
    bgStyle: 'linear-gradient(135deg, #f59e0b 0%, #ea580c 52%, #e11d48 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'ocean',
    label: 'بحري عميق',
    gradientClass: 'from-cyan-500 via-sky-700 to-blue-900',
    bgStyle: 'linear-gradient(135deg, #06b6d4 0%, #0369a1 52%, #1e3a8a 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'obsidian',
    label: 'فحمي فاخر',
    gradientClass: 'from-slate-700 via-slate-800 to-slate-950',
    bgStyle: 'linear-gradient(135deg, #334155 0%, #1e293b 52%, #020617 100%)',
    textColor: '#f8fafc',
  },
  {
    id: 'gold',
    label: 'كلاسيك ذهبي',
    gradientClass: 'from-yellow-500 via-amber-600 to-yellow-800',
    bgStyle: 'linear-gradient(135deg, #eab308 0%, #d97706 52%, #854d0e 100%)',
    textColor: '#ffffff',
  },
];

const AVATAR_TOKEN_PREFIX = 'avatar:v1:';

export function getDefaultAvatarGlyph(name?: string | null, email?: string | null): string {
  const cleanedName = (name || '').trim();
  if (cleanedName) {
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`;
    }
    return cleanedName.charAt(0);
  }
  const cleanedEmail = (email || '').trim();
  if (cleanedEmail) {
    return cleanedEmail.charAt(0).toUpperCase();
  }
  return 'ط';
}

export function encodeCustomAvatarToken(presetId: string, glyph: string): string {
  const safePreset = AVATAR_PRESETS.some((p) => p.id === presetId) ? presetId : AVATAR_PRESETS[0].id;
  const safeGlyph = Array.from((glyph || '').trim()).slice(0, 2).join('') || 'ط';
  return `${AVATAR_TOKEN_PREFIX}${safePreset}:${encodeURIComponent(safeGlyph)}`;
}

export function parseCustomAvatarToken(
  rawValue?: string | null
): { preset: AvatarPreset; glyph: string } | null {
  const clean = (rawValue || '').trim();
  if (!clean.startsWith(AVATAR_TOKEN_PREFIX)) return null;
  const body = clean.slice(AVATAR_TOKEN_PREFIX.length);
  const sepIdx = body.indexOf(':');
  if (sepIdx === -1) return null;
  const presetId = body.slice(0, sepIdx).trim();
  const encodedGlyph = body.slice(sepIdx + 1);
  let glyph = '';
  try {
    glyph = decodeURIComponent(encodedGlyph).trim();
  } catch {
    glyph = encodedGlyph.trim();
  }
  const preset = AVATAR_PRESETS.find((p) => p.id === presetId) || AVATAR_PRESETS[0];
  return {
    preset,
    glyph: Array.from(glyph).slice(0, 2).join('') || 'ط',
  };
}

export function isDirectImagePhotoUrl(value?: string | null): boolean {
  const clean = (value || '').trim();
  if (!clean) return false;
  return (
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('/') ||
    clean.startsWith('data:image/')
  );
}

/**
 * Center-crops and compresses any uploaded student profile image to a compact square JPEG data URL
 * (<= 48 KB) so it fits cleanly in Firestore user documents and localStorage.
 */
export function compressAvatarImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = (ev) => {
      const rawData = ev.target?.result;
      if (typeof rawData !== 'string' || !rawData) {
        reject(new Error('invalid_data'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        try {
          const size = 256;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('canvas_unavailable'));
            return;
          }

          const srcW = img.naturalWidth || img.width || size;
          const srcH = img.naturalHeight || img.height || size;
          const cropSide = Math.min(srcW, srcH);
          const sx = Math.max(0, Math.round((srcW - cropSide) / 2));
          const sy = Math.max(0, Math.round((srcH - cropSide) / 2));

          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);

          let out = canvas.toDataURL('image/jpeg', 0.78);
          if (out.length > 48_000) {
            out = canvas.toDataURL('image/jpeg', 0.6);
          }
          if (out.length > 48_000) {
            out = canvas.toDataURL('image/jpeg', 0.45);
          }
          if (out.length > 60_000) {
            const smallCanvas = document.createElement('canvas');
            smallCanvas.width = 180;
            smallCanvas.height = 180;
            const sctx = smallCanvas.getContext('2d');
            if (sctx) {
              sctx.fillStyle = '#0f172a';
              sctx.fillRect(0, 0, 180, 180);
              sctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, 180, 180);
              out = smallCanvas.toDataURL('image/jpeg', 0.52);
            }
          }
          resolve(out);
        } catch (err) {
          reject(err);
        }
      };
      img.src = rawData;
    };
    reader.readAsDataURL(file);
  });
}
