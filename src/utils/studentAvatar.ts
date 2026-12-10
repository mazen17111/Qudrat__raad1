export const CUSTOM_AVATAR_PREFIX = 'raad-avatar:';

export interface AvatarGradientPreset {
  id: string;
  label: string;
  gradientClass: string;
  ringClass: string;
}

export const AVATAR_PRESETS: AvatarGradientPreset[] = [
  {
    id: 'ocean',
    label: 'أزرق سماوي',
    gradientClass: 'bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600',
    ringClass: 'ring-sky-400',
  },
  {
    id: 'emerald',
    label: 'أخضر زمردي',
    gradientClass: 'bg-gradient-to-tr from-emerald-500 via-teal-600 to-cyan-600',
    ringClass: 'ring-emerald-400',
  },
  {
    id: 'royal',
    label: 'بنفسجي ملكي',
    gradientClass: 'bg-gradient-to-tr from-violet-500 via-purple-600 to-fuchsia-600',
    ringClass: 'ring-violet-400',
  },
  {
    id: 'sunset',
    label: 'برتقالي متوهج',
    gradientClass: 'bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500',
    ringClass: 'ring-amber-400',
  },
  {
    id: 'crimson',
    label: 'أحمر ياقوتي',
    gradientClass: 'bg-gradient-to-tr from-rose-500 via-red-600 to-pink-600',
    ringClass: 'ring-rose-400',
  },
  {
    id: 'gold',
    label: 'ذهبي فاخر',
    gradientClass: 'bg-gradient-to-tr from-yellow-500 via-amber-600 to-orange-600',
    ringClass: 'ring-yellow-400',
  },
  {
    id: 'indigo',
    label: 'نيلي عميق',
    gradientClass: 'bg-gradient-to-tr from-indigo-500 via-blue-700 to-slate-800',
    ringClass: 'ring-indigo-400',
  },
  {
    id: 'midnight',
    label: 'ليلي فحمي',
    gradientClass: 'bg-gradient-to-tr from-slate-700 via-zinc-800 to-slate-950',
    ringClass: 'ring-slate-400',
  },
];

export interface ParsedCustomAvatarToken {
  preset: AvatarGradientPreset;
  customGlyph: string;
}

export function getAvatarPresetById(presetId?: string | null): AvatarGradientPreset {
  const clean = (presetId || '').trim().toLowerCase();
  return AVATAR_PRESETS.find((p) => p.id === clean) || AVATAR_PRESETS[0];
}

export function isCustomAvatarToken(raw?: string | null): boolean {
  return typeof raw === 'string' && raw.trim().startsWith(CUSTOM_AVATAR_PREFIX);
}

export function stripLoneSurrogates(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i++;
      }
    } else if (code < 0xdc00 || code > 0xdfff) {
      out += input[i];
    }
  }
  return out;
}

export function sliceGraphemes(input: string, maxUnits = 2): string {
  const clean = stripLoneSurrogates(input);
  if (!clean || maxUnits <= 0) return '';
  try {
    const SegmenterCtor = (Intl as any)?.Segmenter;
    if (typeof SegmenterCtor === 'function') {
      const segmenter = new SegmenterCtor(undefined, { granularity: 'grapheme' });
      const parts: string[] = [];
      for (const item of segmenter.segment(clean)) {
        parts.push(item.segment);
        if (parts.length >= maxUnits) break;
      }
      return parts.join('');
    }
  } catch {}
  return Array.from(clean).slice(0, maxUnits).join('');
}

export function encodeCustomAvatarToken(presetId: string, customGlyph?: string | null): string {
  const safePreset = getAvatarPresetById(presetId).id;
  const cleanedGlyph = sliceGraphemes((customGlyph || '').trim(), 3);
  if (!cleanedGlyph) {
    return `${CUSTOM_AVATAR_PREFIX}${safePreset}`;
  }
  try {
    return `${CUSTOM_AVATAR_PREFIX}${safePreset}:${encodeURIComponent(cleanedGlyph)}`;
  } catch {
    return `${CUSTOM_AVATAR_PREFIX}${safePreset}`;
  }
}

export function parseCustomAvatarToken(raw?: string | null): ParsedCustomAvatarToken | null {
  if (!isCustomAvatarToken(raw)) return null;
  const body = (raw || '').trim().slice(CUSTOM_AVATAR_PREFIX.length);
  const sepIdx = body.indexOf(':');
  if (sepIdx === -1) {
    return {
      preset: getAvatarPresetById(body),
      customGlyph: '',
    };
  }
  const presetId = body.slice(0, sepIdx);
  const rawGlyph = body.slice(sepIdx + 1);
  let decodedGlyph = '';
  try {
    decodedGlyph = sliceGraphemes(decodeURIComponent(rawGlyph).trim(), 3);
  } catch {
    decodedGlyph = sliceGraphemes(rawGlyph.trim(), 3);
  }
  return {
    preset: getAvatarPresetById(presetId),
    customGlyph: decodedGlyph,
  };
}

export function isDirectImagePhotoUrl(raw?: string | null): boolean {
  const candidate = (raw || '').trim();
  if (!candidate) return false;
  return (
    candidate.startsWith('https://') ||
    candidate.startsWith('http://') ||
    candidate.startsWith('/') ||
    candidate.startsWith('data:image/')
  );
}

/**
 * Extracts a clean display character/initial from student's name or email.
 * Supports Arabic, Latin, and email usernames cleanly.
 */
export function getStudentAvatarInitial(name?: string | null, email?: string | null): string {
  const cleanedName = (name || '').trim();
  if (cleanedName && !cleanedName.includes('@')) {
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const firstChar = Array.from(parts[0])[0] || '';
      const secondChar = Array.from(parts[1])[0] || '';
      const isArabic = /[\u0600-\u06FF]/.test(firstChar);
      // Arabic connected/separate letters look cleanest as a single crisp character unless Latin
      return isArabic ? firstChar : `${firstChar}${secondChar}`.toUpperCase();
    }
    const first = Array.from(cleanedName)[0] || '';
    if (first) {
      return /[a-z]/i.test(first) ? first.toUpperCase() : first;
    }
  }

  const emailLocal = (email || cleanedName || '').split('@')[0]?.trim() || '';
  const emailFirst = Array.from(emailLocal)[0] || '';
  if (emailFirst) {
    return /[a-z]/i.test(emailFirst) ? emailFirst.toUpperCase() : emailFirst;
  }

  return 'ط';
}

/**
 * Compresses an uploaded image file to a compact square JPEG DataURL (<= 85KB)
 * so it persists cleanly in Firestore (users doc) and localStorage without quota issues.
 */
export function compressAvatarImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة المختار.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('ملف الصورة فارغ أو غير صالح.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('تعذر معالجة الصورة، يرجى اختيار صورة صالحة.'));
      img.onload = () => {
        try {
          const MAX_SIDE = 240;
          const srcW = Math.max(1, img.naturalWidth || img.width);
          const srcH = Math.max(1, img.naturalHeight || img.height);
          const minSide = Math.min(srcW, srcH);
          const sx = Math.floor((srcW - minSide) / 2);
          const sy = Math.floor((srcH - minSide) / 2);

          const canvas = document.createElement('canvas');
          const targetSide = Math.min(MAX_SIDE, minSide);
          canvas.width = Math.max(96, targetSide);
          canvas.height = Math.max(96, targetSide);

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }

          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, canvas.width, canvas.height);

          const qualities = [0.84, 0.72, 0.58, 0.44];
          let output = canvas.toDataURL('image/jpeg', qualities[0]);
          for (const q of qualities.slice(1)) {
            if (output.length <= 85_000) break;
            output = canvas.toDataURL('image/jpeg', q);
          }

          if (output.length > 110_000) {
            const smallerCanvas = document.createElement('canvas');
            smallerCanvas.width = 160;
            smallerCanvas.height = 160;
            const smallCtx = smallerCanvas.getContext('2d');
            if (smallCtx) {
              smallCtx.drawImage(canvas, 0, 0, 160, 160);
              output = smallerCanvas.toDataURL('image/jpeg', 0.65);
            }
          }

          resolve(output);
        } catch {
          reject(new Error('تعذر ضغط الصورة المختارة.'));
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
