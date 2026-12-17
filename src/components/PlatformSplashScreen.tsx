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
  subtitle?: string;
}

export const PlatformSplashScreen: React.FC<PlatformSplashScreenProps> = ({
  logoUrl,
  primaryColor = '#d97706',
  isDarkMode,
  isFadingOut,
  progress,
  subtitle = 'جاري تجهيز حسابك ومحاضراتك بأقصى سرعة',
}) => {
  const clampedProgress = Math.max(12, Math.min(100, Math.round(progress)));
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
      aria-label="دقيقة بنحمل لك المحتوى"
      className={`fixed inset-0 z-[9990] flex flex-col items-center justify-center p-5 sm:p-8 transition-opacity duration-150 select-none ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${
        isDarkMode
          ? 'bg-[#070b14] text-white'
          : 'bg-gradient-to-b from-slate-50 via-white to-amber-50/35 text-slate-900'
      }`}
    >
      {/* Subtle Ambient Background Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-72 h-72 sm:w-[460px] sm:h-[460px] rounded-full opacity-20"
        style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 72%)` }}
      />

      {/* Luxury Framed Splash Card */}
      <div
        className={`relative z-10 w-full max-w-sm rounded-3xl border px-7 py-8 sm:px-9 sm:py-10 flex flex-col items-center text-center shadow-2xl ${
          isDarkMode
            ? 'bg-[#0d1424]/95 border-slate-800/90 shadow-black/60'
            : 'bg-white/95 border-slate-200/90 shadow-slate-300/40'
        }`}
      >
        {/* Top Accent Hairline */}
        <div
          aria-hidden="true"
          className="absolute inset-x-10 top-0 h-0.5 rounded-full opacity-80"
          style={{ background: `linear-gradient(90deg, transparent, ${primaryColor}, transparent)` }}
        />

        {/* Platform Crest with Halo Ring */}
        <div className="raad-boot-float mb-6">
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
            <div
              aria-hidden="true"
              data-transparent-overlay="true"
              className="absolute -inset-4 rounded-full opacity-20"
              style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 72%)` }}
            />
            <div
              aria-hidden="true"
              data-transparent-overlay="true"
              className="raad-boot-halo"
              style={{
                background: `conic-gradient(from 0deg, transparent 0%, ${primaryColor} 45%, #f59e0b 75%, transparent 100%)`,
              }}
            />

            <div className="relative z-10 flex items-center justify-center w-28 h-28 sm:w-32 sm:h-32">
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
                  className="w-full h-full object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.28)]"
                />
              ) : (
                <Zap
                  className="w-20 h-20 sm:w-24 sm:h-24"
                  fill="currentColor"
                  style={{
                    color: primaryColor,
                    filter: `drop-shadow(0 10px 22px ${primaryColor}55)`,
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Loading Message */}
        <div className="space-y-2.5 w-full">
          <h2
            className={`text-lg sm:text-xl font-black tracking-tight ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            دقيقة بنحمل لك المحتوى
          </h2>
          <p
            className={`text-xs font-semibold ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {subtitle}
          </p>

          {/* Sleek Progress Bar */}
          <div className="pt-3 w-full max-w-[240px] mx-auto space-y-2">
            <div
              className={`w-full h-2 rounded-full overflow-hidden ${
                isDarkMode ? 'bg-slate-800/90' : 'bg-slate-200/90'
              }`}
            >
              <div
                className="h-full rounded-full transition-all duration-200 ease-out"
                style={{
                  width: `${clampedProgress}%`,
                  background: `linear-gradient(90deg, ${primaryColor}, #10b981)`,
                }}
              />
            </div>

            <div
              className={`text-[11px] font-black tabular-nums ${
                isDarkMode ? 'text-slate-300' : 'text-slate-600'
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

