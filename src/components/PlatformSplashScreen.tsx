import React, { useState, useEffect } from 'react';
import { Zap } from 'lucide-react';
import { DEFAULT_PLATFORM_LOGO_URL, resolvePlatformLogoUrl } from '../firebase';
import { getImageProxyUrl } from '../utils/courseCoversCache';

interface PlatformSplashScreenProps {
  logoUrl?: string;
  primaryColor?: string;
  isDarkMode: boolean;
  isFadingOut: boolean;
  progress: number;
}

export const PlatformSplashScreen: React.FC<PlatformSplashScreenProps> = ({
  logoUrl,
  primaryColor = '#d97706',
  isDarkMode,
  isFadingOut,
  progress,
}) => {
  const clampedProgress = Math.max(8, Math.min(100, Math.round(progress)));
  const resolvedLogoUrl = resolvePlatformLogoUrl(logoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedLogoUrl]);

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      aria-label="دقيقة بنحملك المحتوى"
      className={`fixed inset-0 z-[9990] flex flex-col items-center justify-center p-6 transition-opacity duration-200 select-none ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${
        isDarkMode
          ? 'bg-[#09090b] text-white'
          : 'bg-gradient-to-b from-slate-50 via-white to-amber-50/40 text-slate-900'
      }`}
    >
      {/* Subtle Ambient Background Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full opacity-25 animate-pulse"
        style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 70%)` }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full space-y-8">
        {/* Rotating Square Frame with Standalone Center Logo (No Inner Box) */}
        <div className="raad-boot-float">
          <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
            <div
              aria-hidden="true"
              data-transparent-overlay="true"
              className="absolute -inset-6 rounded-full opacity-25 animate-pulse"
              style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 72%)` }}
            />
            <div
              aria-hidden="true"
              data-transparent-overlay="true"
              className="raad-boot-halo"
              style={{
                background: `conic-gradient(from 0deg, transparent 0%, ${primaryColor} 40%, #f59e0b 70%, transparent 100%)`,
              }}
            />

            <div className="relative z-10 flex items-center justify-center w-40 h-40 sm:w-48 sm:h-48">
              {resolvedLogoUrl && !imgFailed ? (
                <img
                  src={resolvedLogoUrl}
                  alt="شعار منصة أقسام رعد"
                  referrerPolicy="no-referrer"
                  onError={(ev) => {
                    const el = ev.currentTarget;
                    if (el.dataset.proxyTried !== '1') {
                      const proxyUrl = getImageProxyUrl(resolvedLogoUrl);
                      if (proxyUrl) {
                        el.dataset.proxyTried = '1';
                        el.src = proxyUrl;
                        return;
                      }
                    }
                    if (el.dataset.fallbackDefaultTried !== '1' && resolvedLogoUrl !== DEFAULT_PLATFORM_LOGO_URL) {
                      el.dataset.fallbackDefaultTried = '1';
                      el.src = DEFAULT_PLATFORM_LOGO_URL;
                      return;
                    }
                    setImgFailed(true);
                  }}
                  loading="eager"
                  decoding="sync"
                  className="w-full h-full object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,0.28)]"
                />
              ) : (
                <Zap
                  className="w-24 h-24 sm:w-28 sm:h-28"
                  fill="currentColor"
                  style={{
                    color: primaryColor,
                    filter: `drop-shadow(0 12px 26px ${primaryColor}55)`,
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Loading Message */}
        <div className="space-y-4 w-full">
          <p
            className={`text-xl sm:text-2xl font-bold tracking-tight ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            دقيقة بنحملك المحتوى
          </p>

          {/* Progress Bar */}
          <div className="w-56 sm:w-64 mx-auto space-y-2">
            <div
              className={`w-full h-2 rounded-full overflow-hidden ${
                isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
              }`}
            >
              <div
                className="h-full rounded-full transition-all duration-300 ease-out"
                style={{
                  width: `${clampedProgress}%`,
                  background: `linear-gradient(90deg, ${primaryColor}, #10b981)`,
                }}
              />
            </div>

            <div
              className={`text-xs font-bold tabular-nums ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              %{clampedProgress}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

