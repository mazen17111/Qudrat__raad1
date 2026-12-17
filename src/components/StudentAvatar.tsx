import React, { useState, useEffect, useRef } from 'react';
import {
  AVATAR_PRESETS,
  getStudentAvatarInitial,
  isDirectImagePhotoUrl,
  parseCustomAvatarToken,
} from '../utils/studentAvatar';

import { getImageProxyUrl } from '../utils/courseCoversCache';

interface StudentAvatarProps {
  photoUrl?: string | null;
  avatarUrl?: string | null;
  name?: string | null;
  email?: string | null;
  sizeClass?: string;
  ringClass?: string;
  textClass?: string;
}

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  photoUrl,
  avatarUrl,
  name,
  email,
  sizeClass = 'w-8 h-8',
  ringClass = 'ring-2 ring-sky-500/60',
  textClass = 'text-xs',
}) => {
  const rawCandidate = (photoUrl || avatarUrl || '').trim();
  const customToken = parseCustomAvatarToken(rawCandidate);
  const safeSrc = !customToken && isDirectImagePhotoUrl(rawCandidate) ? rawCandidate : '';

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    safeSrc ? 'loading' : 'error'
  );
  const [useProxy, setUseProxy] = useState(false);

  const effectiveSrc = useProxy && safeSrc ? getImageProxyUrl(safeSrc) || safeSrc : safeSrc;

  useEffect(() => {
    setUseProxy(false);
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

  const initials = customToken?.customGlyph || getStudentAvatarInitial(name, email);
  const bgGradientClass = customToken?.preset.gradientClass || AVATAR_PRESETS[0].gradientClass;

  return (
    <div
      data-keep-circle="true"
      className={`relative rounded-full overflow-hidden ${bgGradientClass} text-white font-black flex items-center justify-center shadow-sm shrink-0 select-none ${sizeClass} ${ringClass} ${textClass}`}
      aria-label={name || email || 'صورة الطالب'}
    >
      {/* Initials / custom glyph shown when no image is used, while loading, or on load failure */}
      {(!effectiveSrc || imgStatus !== 'loaded') && (
        <span className="leading-none tracking-tight">{initials}</span>
      )}

      {effectiveSrc && imgStatus !== 'error' && (
        <img
          ref={imgRef}
          src={effectiveSrc}
          alt={name || email || 'صورة الطالب'}
          referrerPolicy="no-referrer"
          loading="eager"
          decoding="async"
          onLoad={(e) => {
            if (e.currentTarget && e.currentTarget.naturalWidth === 0) {
              if (!useProxy && getImageProxyUrl(safeSrc)) {
                setUseProxy(true);
                return;
              }
              setImgStatus('error');
              return;
            }
            setImgStatus('loaded');
          }}
          onError={() => {
            if (!useProxy && getImageProxyUrl(safeSrc)) {
              setUseProxy(true);
              return;
            }
            setImgStatus('error');
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 ${
            imgStatus === 'loaded' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
