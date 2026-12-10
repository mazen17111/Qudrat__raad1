import React, { useState, useEffect, useRef } from 'react';
import {
  AVATAR_PRESETS,
  getDefaultAvatarGlyph,
  isDirectImagePhotoUrl,
  parseCustomAvatarToken,
} from '../utils/studentAvatar';

interface StudentAvatarProps {
  photoUrl?: string | null;
  avatarUrl?: string | null;
  name?: string | null;
  sizeClass?: string;
  ringClass?: string;
  textClass?: string;
}

function resolveSafePhotoSrc(photoUrl?: string | null, avatarUrl?: string | null): string {
  const first = (photoUrl || '').trim();
  if (isDirectImagePhotoUrl(first)) return first;
  const second = (avatarUrl || '').trim();
  if (isDirectImagePhotoUrl(second)) return second;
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
  const customToken = parseCustomAvatarToken(avatarUrl) || parseCustomAvatarToken(photoUrl);
  const activePreset = customToken?.preset || AVATAR_PRESETS[0];
  const displayGlyph = customToken?.glyph || getDefaultAvatarGlyph(name);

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

  return (
    <div
      data-keep-circle="true"
      style={{
        background: activePreset.bgStyle,
        color: activePreset.textColor,
      }}
      className={`relative rounded-full overflow-hidden font-black flex items-center justify-center shadow-sm shrink-0 select-none ${sizeClass} ${ringClass} ${textClass}`}
      aria-label={name || 'صورة الطالب'}
    >
      {/* Initials fallback shown while image is loading or when no image URL is active */}
      {(!safeSrc || imgStatus !== 'loaded') && (
        <span className="leading-none tracking-tight">{displayGlyph}</span>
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

