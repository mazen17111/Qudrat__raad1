import React from 'react';
import { BrandLogo } from './BrandLogo';

interface PlatformSplashScreenProps {
  logoUrl?: string;
  primaryColor?: string;
  isDarkMode: boolean;
  isFadingOut: boolean;
  progress: number;
}

export const PlatformSplashScreen: React.FC<PlatformSplashScreenProps> = ({
  logoUrl,
  primaryColor = '#059669',
  isDarkMode,
  isFadingOut,
  progress,
}) => {
  const clampedProgress = Math.max(8, Math.min(100, Math.round(progress)));

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      aria-label="دقيقة بنحملك المحتوى"
      className={`fixed inset-0 z-[9990] flex flex-col items-center justify-center p-6 transition-opacity duration-500 select-none ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${
        isDarkMode
          ? 'bg-slate-950 text-white'
          : 'bg-gradient-to-b from-slate-50 via-white to-emerald-50/40 text-slate-900'
      }`}
    >
      {/* Subtle Ambient Background Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full opacity-25 animate-pulse"
        style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 70%)` }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full space-y-7">
        {/* Uploaded Platform Logo Showcase */}
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            data-transparent-overlay="true"
            className="absolute -inset-6 rounded-3xl opacity-30 animate-pulse"
            style={{ background: `radial-gradient(circle, ${primaryColor} 0%, transparent 72%)` }}
          />
          <div className="raad-boot-float">
            <div
              aria-hidden="true"
              data-transparent-overlay="true"
              className="raad-boot-halo"
              style={{
                background: `conic-gradient(from 0deg, transparent 0%, ${primaryColor} 40%, #f59e0b 70%, transparent 100%)`,
              }}
            />
            <div
              className={`relative p-4 sm:p-5 rounded-3xl border shadow-2xl transition-transform duration-700 ${
                isDarkMode
                  ? 'bg-slate-900/90 border-slate-800 shadow-black/50'
                  : 'bg-white border-slate-200/90 shadow-slate-200/80'
              }`}
            >
              <BrandLogo
                customLogoUrl={logoUrl}
                size="3xl"
                primaryColor={primaryColor}
              />
            </div>
          </div>
        </div>

        {/* Loading Message */}
        <div className="space-y-4 w-full">
          <p
            className={`text-xl sm:text-2xl font-black tracking-tight ${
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

            {/* Subtle Pulsing Dots */}
            <div className="flex items-center justify-center gap-1.5 pt-1" aria-hidden="true">
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: primaryColor, animationDelay: '0ms' }}
              />
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: primaryColor, animationDelay: '150ms' }}
              />
              <span
                className="w-2 h-2 rounded-full animate-bounce"
                style={{ backgroundColor: primaryColor, animationDelay: '300ms' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
