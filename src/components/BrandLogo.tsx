import React, { useState, useEffect } from 'react';
import { Zap } from 'lucide-react';
import { DEFAULT_PLATFORM_LOGO_URL, resolvePlatformLogoUrl } from '../firebase';
import { getImageProxyUrl, normalizeDirectExternalImageUrl } from '../utils/courseCoversCache';

interface BrandLogoProps {
  customLogoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  primaryColor?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  customLogoUrl,
  size = 'md',
  primaryColor = '#d97706',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [liveStoredLogo, setLiveStoredLogo] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem('raad_platform_logo_url') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncStoredLogo = (ev?: Event) => {
      try {
        const detailLogo = (ev as CustomEvent<{ logoUrl?: string }> | undefined)?.detail?.logoUrl;
        const stored = localStorage.getItem('raad_platform_logo_url') || '';
        setLiveStoredLogo(typeof detailLogo === 'string' ? detailLogo : stored);
      } catch {}
    };
    window.addEventListener('raad-system-settings-updated', syncStoredLogo);
    window.addEventListener('storage', syncStoredLogo);
    return () => {
      window.removeEventListener('raad-system-settings-updated', syncStoredLogo);
      window.removeEventListener('storage', syncStoredLogo);
    };
  }, []);

  const resolvedBaseLogo = resolvePlatformLogoUrl(customLogoUrl || liveStoredLogo);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedBaseLogo]);

  const sizeMap = {
    xs: 'w-5 h-5 sm:w-6 sm:h-6 text-[10px]',
    sm: 'w-9 h-9 sm:w-10 sm:h-10 text-xs',
    md: 'w-12 h-12 sm:w-14 sm:h-14 text-sm',
    lg: 'w-16 h-16 sm:w-20 sm:h-20 text-base',
    xl: 'w-24 h-24 sm:w-28 sm:h-28 text-xl',
    '2xl': 'w-36 h-36 sm:w-48 sm:h-48 text-3xl',
    '3xl': 'w-40 h-40 sm:w-52 sm:h-52 text-4xl',
  };

  const iconSizeMap = {
    xs: 'w-3.5 h-3.5',
    sm: 'w-5 h-5',
    md: 'w-7 h-7',
    lg: 'w-9 h-9',
    xl: 'w-12 h-12',
    '2xl': 'w-20 h-20 sm:w-24 sm:h-24',
    '3xl': 'w-24 h-24 sm:w-28 sm:h-28',
  };

  const frameClass =
    size === 'xs'
      ? 'rounded-lg overflow-hidden shrink-0'
      : 'rounded-2xl overflow-hidden shrink-0 shadow-md';

  const normalizedLogoUrl = resolvedBaseLogo.startsWith('data:')
    ? resolvedBaseLogo
    : normalizeDirectExternalImageUrl(resolvedBaseLogo);

  if (normalizedLogoUrl && !imgFailed) {
    return (
      <div className={`${frameClass} ${sizeMap[size]}`}>
        <img
          src={normalizedLogoUrl}
          alt="شعار منصة أقسام رعد"
          referrerPolicy="no-referrer"
          onError={(ev) => {
            const imgEl = ev.currentTarget;
            if (imgEl.dataset.proxyTried !== '1') {
              const proxyUrl = getImageProxyUrl(resolvedBaseLogo);
              if (proxyUrl) {
                imgEl.dataset.proxyTried = '1';
                imgEl.src = proxyUrl;
                return;
              }
            }
            if (imgEl.dataset.fallbackDefaultTried !== '1' && normalizedLogoUrl !== DEFAULT_PLATFORM_LOGO_URL) {
              imgEl.dataset.fallbackDefaultTried = '1';
              imgEl.src = DEFAULT_PLATFORM_LOGO_URL;
              return;
            }
            setImgFailed(true);
          }}
          className="w-full h-full object-contain"
          loading="eager"
          decoding="sync"
        />
      </div>
    );
  }

  return (
    <div
      data-preserve-colors="true"
      className={`${frameClass} flex items-center justify-center text-white shadow-lg shadow-amber-500/10 font-black transition-transform transform hover:scale-105 ${sizeMap[size]}`}
      style={{
        background: `linear-gradient(135deg, ${primaryColor}, #f59e0b)`,
      }}
    >
      <Zap className={`${iconSizeMap[size]} fill-white stroke-white`} />
    </div>
  );
};
