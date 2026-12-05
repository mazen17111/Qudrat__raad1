export function normalizePhoneNumber(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '')
    .trim();
  if (!s) return null;
  if (s.startsWith('00')) {
    s = '+' + s.slice(2);
  }
  if (!s.startsWith('+')) {
    if (/^05\d{8}$/.test(s)) {
      s = '+966' + s.slice(1);
    } else if (/^5\d{8}$/.test(s)) {
      s = '+966' + s;
    } else if (/^9665\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^01[0125]\d{8}$/.test(s)) {
      s = '+20' + s.slice(1);
    } else if (/^201[0125]\d{8}$/.test(s)) {
      s = '+' + s;
    } else if (/^\d{8,15}$/.test(s)) {
      s = '+' + s;
    }
  }
  const digits = s.startsWith('+') ? s.slice(1) : s;
  if (!/^\d{8,15}$/.test(digits)) return null;
  return '+' + digits;
}

export function getPhoneLookupCandidates(normalizedPhone: string): string[] {
  const candidates = new Set<string>();
  const clean = normalizePhoneNumber(normalizedPhone) || normalizedPhone.trim();
  if (!clean) return [];
  candidates.add(clean);
  if (clean.startsWith('+')) {
    candidates.add(clean.slice(1));
  }
  if (clean.startsWith('+9665') && clean.length === 13) {
    candidates.add('0' + clean.slice(4));
    candidates.add(clean.slice(4));
  }
  if (clean.startsWith('+201') && clean.length === 13) {
    candidates.add('0' + clean.slice(3));
  }
  return Array.from(candidates);
}
