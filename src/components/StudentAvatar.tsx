import React, { useState, useEffect, useRef } from 'react';

interface StudentAvatarProps {
  photoUrl?: string | null;
  avatarUrl?: string | null;
  name?: string | null;
  sizeClass?: string;
  ringClass?: string;
  textClass?: string;
}

function getInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'ط';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`;
  }
  return cleaned.charAt(0);
}

function resolveSafePhotoSrc(photoUrl?: string | null, avatarUrl?: string | null): string {
  const candidate = (photoUrl || avatarUrl || '').trim();
  if (!candidate) return '';
  if (
    candidate.startsWith('https://') ||
    candidate.startsWith('http://') ||
    candidate.startsWith('/') ||
    candidate.startsWith('data:image/')
  ) {
    return candidate;
  }
  return '';
}

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  photoUrl,
  avatarUrl,
  name,
  sizeClass = 'w-8 h-8',
  ringClass = 'ring-2 ring-sky-500/60',
  textClass = 'text-xs',
}) => {
  const safeSrc = resolveSafePhotoSrc(photoUrl, avatarUrl);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    safeSrc ? 'loading' : 'error'
  );

  useEffect(() => {
    if (!safeSrc) {
      setImgStatus('error');
      return;
    }
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete) {
      setImgStatus(imgEl.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setImgStatus('loading');
    }
  }, [safeSrc]);

  const initials = getInitials(name);

  return (
    <div
      data-keep-circle="true"
      className={`relative rounded-full overflow-hidden bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white font-black flex items-center justify-center shadow-sm shrink-0 select-none ${sizeClass} ${ringClass} ${textClass}`}
      aria-label={name || 'صورة الطالب'}
    >
      {/* Initials fallback shown only while image is loading or if photo is unavailable/failed */}
      {(!safeSrc || imgStatus !== 'loaded') && (
        <span className="leading-none tracking-tight">{initials}</span>
      )}

      {safeSrc && imgStatus !== 'error' && (
        <img
          ref={imgRef}
          src={safeSrc}
          alt={name || 'صورة الطالب'}
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => setImgStatus('loaded')}
          onError={() => setImgStatus('error')}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
            imgStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
