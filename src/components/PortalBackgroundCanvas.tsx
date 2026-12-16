import React from 'react';
import {
  PortalBackgroundTheme,
  buildCustomBackgroundResolvedStyle,
  getBackgroundOption,
} from '../utils/backgroundTheme';
import { isLowEndDevice } from '../utils/performanceMode';

interface PortalBackgroundCanvasProps {
  theme?: PortalBackgroundTheme;
  customHex?: string;
  isDarkMode: boolean;
  isBlackTheme?: boolean;
}

export const PortalBackgroundCanvas: React.FC<PortalBackgroundCanvasProps> = React.memo(({
  theme = 'natural',
  customHex,
  isDarkMode,
  isBlackTheme = false,
}) => {
  const lowEnd = isLowEndDevice();
  const option = getBackgroundOption(theme);
  const useDarkPalette = isDarkMode || (isBlackTheme && theme === 'natural');

  const customResolved = theme === 'custom' ? buildCustomBackgroundResolvedStyle(customHex) : null;

  const backgroundStyle = customResolved
    ? customResolved.backgroundStyle
    : isBlackTheme && theme === 'natural'
    ? 'linear-gradient(160deg, #181b21 0%, #1a1d23 55%, #15181d 100%)'
    : useDarkPalette
    ? option.darkBackground
    : option.lightBackground;

  const motifColor = customResolved
    ? customResolved.motifColor
    : useDarkPalette
    ? option.motifColorDark
    : option.motifColorLight;
  const glowPrimary = customResolved
    ? customResolved.glowPrimary
    : useDarkPalette
    ? option.glowPrimaryDark
    : option.glowPrimaryLight;
  const glowSecondary = customResolved
    ? customResolved.glowSecondary
    : useDarkPalette
    ? option.glowSecondaryDark
    : option.glowSecondaryLight;

  if (lowEnd) {
    return (
      <div
        data-portal-bg-canvas="true"
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
        style={{ background: backgroundStyle }}
      />
    );
  }

  return (
    <div
      data-portal-bg-canvas="true"
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden transition-[background] duration-300"
      style={{ background: backgroundStyle }}
    >
      {/* Subtle Ambient Radial Light Washes */}
      <div
        data-portal-bg-artwork="true"
        className="absolute -top-32 -right-32 w-[520px] h-[520px] rounded-full"
        style={{
          background: `radial-gradient(circle, ${glowPrimary} 0%, transparent 70%)`,
        }}
      />
      <div
        data-portal-bg-artwork="true"
        className="absolute -bottom-36 -left-32 w-[560px] h-[560px] rounded-full"
        style={{
          background: `radial-gradient(circle, ${glowSecondary} 0%, transparent 72%)`,
        }}
      />

      {/* Lightweight Architectural & Educational Line-Art Drawings Across All Themes */}
      <svg
        data-portal-bg-artwork="true"
        data-portal-bg-svg="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full"
        style={{ color: motifColor }}
        fill="none"
      >
        <defs>
          <pattern
            id="raad-portal-dot-grid"
            width="44"
            height="44"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1.15" fill="currentColor" opacity="0.52" />
          </pattern>
          <radialGradient id="raad-grid-fade" cx="50%" cy="45%" r="65%">
            <stop offset="0%" stopColor="white" stopOpacity="0.9" />
            <stop offset="75%" stopColor="white" stopOpacity="0.38" />
            <stop offset="100%" stopColor="white" stopOpacity="0.08" />
          </radialGradient>
          <mask id="raad-grid-mask">
            <rect width="1440" height="900" fill="url(#raad-grid-fade)" />
          </mask>
        </defs>

        {/* Soft architectural dot matrix */}
        <rect
          width="1440"
          height="900"
          fill="url(#raad-portal-dot-grid)"
          mask="url(#raad-grid-mask)"
        />

        {/* Top-Right: Celestial compass arcs & geometric protractor */}
        <g transform="translate(1285, 115)">
          <circle cx="0" cy="0" r="155" stroke="currentColor" strokeWidth="1.2" strokeDasharray="6 8" />
          <circle cx="0" cy="0" r="110" stroke="currentColor" strokeWidth="1.1" opacity="0.85" />
          <circle cx="0" cy="0" r="64" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" opacity="0.7" />
          <polygon
            points="0,-42 36,22 -36,22"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinejoin="round"
            opacity="0.85"
          />
          <circle cx="-110" cy="0" r="3.5" fill="currentColor" />
          <circle cx="0" cy="110" r="3.5" fill="currentColor" />
          <path d="M-180 0 H-135 M0 135 V178" stroke="currentColor" strokeWidth="1" opacity="0.7" />
        </g>

        {/* Top-Left: Minimal open book & rising insight stars */}
        <g transform="translate(115, 130) rotate(-8)">
          <path
            d="M-62 -20 C-38 -30 -14 -28 0 -18 C14 -28 38 -30 62 -20 V30 C38 20 14 22 0 32 C-14 22 -38 20 -62 30 Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M0 -18 V32" stroke="currentColor" strokeWidth="1.2" />
          <path d="M-46 -6 C-32 -12 -18 -11 -10 -6" stroke="currentColor" strokeWidth="1.1" opacity="0.8" />
          <path d="M-46 8 C-32 2 -18 3 -10 8" stroke="currentColor" strokeWidth="1.1" opacity="0.8" />
          <path d="M10 -6 C18 -11 32 -12 46 -6" stroke="currentColor" strokeWidth="1.1" opacity="0.8" />
          <path d="M10 8 C18 3 32 2 46 8" stroke="currentColor" strokeWidth="1.1" opacity="0.8" />
          {/* Four-point spark */}
          <path
            d="M84 -36 L88 -26 L98 -22 L88 -18 L84 -8 L80 -18 L70 -22 L80 -26 Z"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </g>

        {/* Mid-Left: Smooth mathematical parabola & coordinate curves */}
        <g transform="translate(50, 440)">
          <path
            d="M-20 80 Q65 -55 150 40 T310 -10"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.8"
          />
          <path
            d="M-20 105 Q75 10 165 75 T320 35"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="5 6"
            opacity="0.65"
          />
          <circle cx="65" cy="-4" r="4" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="150" cy="40" r="3.5" fill="currentColor" opacity="0.7" />
          <circle cx="235" cy="14" r="4" stroke="currentColor" strokeWidth="1.3" />
        </g>

        {/* Mid-Right: Delicate hexagon lattice & geometric prism */}
        <g transform="translate(1325, 470)">
          <polygon
            points="0,-54 47,-27 47,27 0,54 -47,27 -47,-27"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <polygon
            points="0,-30 26,-15 26,15 0,30 -26,15 -26,-15"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.75"
          />
          <path d="M0 -54 V-30 M47 27 L26 15 M-47 27 L-26 15" stroke="currentColor" strokeWidth="1" opacity="0.7" />
          <circle cx="0" cy="0" r="4" stroke="currentColor" strokeWidth="1.2" />
        </g>

        {/* Bottom-Left: Golden spiral curve & orbital graduation motif */}
        <g transform="translate(145, 785)">
          <circle cx="0" cy="0" r="142" stroke="currentColor" strokeWidth="1.15" strokeDasharray="7 9" />
          <path
            d="M-90 30 A95 95 0 0 1 75 -45"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Minimalist graduation cap outline */}
          <g transform="translate(-10, -18) rotate(-10)">
            <polygon
              points="0,-24 44,-6 0,12 -44,-6"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <path
              d="M-24 4 V22 C-12 30 12 30 24 22 V4"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
            <path d="M36 -2 V20" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <circle cx="36" cy="23" r="2.8" fill="currentColor" />
          </g>
        </g>

        {/* Bottom-Right: Constellation line-art & diamond geometry */}
        <g transform="translate(1245, 775)">
          <path
            d="M-120 40 L-45 -18 L32 22 L105 -38 L165 12"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="4 5"
          />
          <circle cx="-120" cy="40" r="4" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="-45" cy="-18" r="5" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="32" cy="22" r="3.5" fill="currentColor" opacity="0.75" />
          <circle cx="105" cy="-38" r="5.5" stroke="currentColor" strokeWidth="1.3" />
          <polygon
            points="32,-56 44,-44 32,-32 20,-44"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </g>

        {/* Subtle scattered mathematical / geometric floating accents */}
        <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.78">
          {/* Plus signs */}
          <path d="M340 165 V179 M333 172 H347" />
          <path d="M1070 215 V227 M1064 221 H1076" />
          <path d="M980 795 V809 M973 802 H987" />
          <path d="M445 770 V782 M439 776 H451" />
          {/* Small rings */}
          <circle cx="515" cy="110" r="6" />
          <circle cx="910" cy="118" r="4.5" />
          <circle cx="675" cy="835" r="5.5" />
          <circle cx="1115" cy="610" r="4.5" />
          {/* Small rotated diamonds */}
          <polygon points="735,72 742,79 735,86 728,79" />
          <polygon points="315,635 322,642 315,649 308,642" />
        </g>
      </svg>
    </div>
  );
});
