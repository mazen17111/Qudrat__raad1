import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  AlertCircle,
  RefreshCw,
  Zap,
  Captions,
} from 'lucide-react';

declare global {
  interface Window {
    YT?: {
      Player: new (element: HTMLElement | string, options: Record<string, any>) => any;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ytApiPromises = new WeakMap<Window, Promise<NonNullable<Window['YT']>>>();

function loadYouTubeIframeApiInWindow(targetWin: Window): Promise<NonNullable<Window['YT']>> {
  if (targetWin.YT && typeof targetWin.YT.Player === 'function') {
    return Promise.resolve(targetWin.YT);
  }
  const existing = ytApiPromises.get(targetWin);
  if (existing) return existing;

  const promise = new Promise<NonNullable<Window['YT']>>((resolve, reject) => {
    const doc = targetWin.document;
    const existingScript = doc.querySelector('script[src*="youtube.com/iframe_api"]');
    const prevReady = targetWin.onYouTubeIframeAPIReady;

    targetWin.onYouTubeIframeAPIReady = () => {
      if (prevReady) {
        try {
          prevReady();
        } catch {}
      }
      if (targetWin.YT && typeof targetWin.YT.Player === 'function') {
        resolve(targetWin.YT);
      }
    };

    if (!existingScript) {
      const script = doc.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromises.delete(targetWin);
        reject(new Error('Failed to load YouTube Player API'));
      };
      doc.head.appendChild(script);
    }

    const pollTimer = window.setInterval(() => {
      if (targetWin.YT && typeof targetWin.YT.Player === 'function') {
        window.clearInterval(pollTimer);
        resolve(targetWin.YT);
      }
    }, 150);

    window.setTimeout(() => {
      window.clearInterval(pollTimer);
      if (!targetWin.YT || typeof targetWin.YT.Player !== 'function') {
        ytApiPromises.delete(targetWin);
        reject(new Error('YouTube Player API timeout'));
      }
    }, 12000);
  });

  ytApiPromises.set(targetWin, promise);
  return promise;
}

function formatTime(totalSeconds: number): string {
  if (!isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const sec = Math.floor(totalSeconds);
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function applyYouTubeCaptionsOption(player: any, enable: boolean) {
  if (!player) return;
  try {
    if (enable) {
      player.loadModule?.('captions');
      const tracks = player.getOption?.('captions', 'tracklist');
      if (Array.isArray(tracks) && tracks.length > 0) {
        const arTrack = tracks.find((t: any) => String(t.languageCode || '').startsWith('ar'));
        player.setOption?.('captions', 'track', arTrack || tracks[0]);
      } else {
        player.setOption?.('captions', 'track', { languageCode: 'ar' });
      }
    } else {
      player.setOption?.('captions', 'track', {});
      player.unloadModule?.('captions');
    }
  } catch {}
}

function useIsLightTheme(isDarkModeProp?: boolean): boolean {
  const [docIsLight, setDocIsLight] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light')
  );

  useEffect(() => {
    if (isDarkModeProp !== undefined || typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setDocIsLight(root.classList.contains('light'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [isDarkModeProp]);

  return isDarkModeProp !== undefined ? !isDarkModeProp : docIsLight;
}

interface PlatformYouTubePlayerProps {
  videoId: string;
  title?: string;
  onEnded?: () => void;
  watermarkContent?: React.ReactNode;
  isDarkMode?: boolean;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const PlatformYouTubePlayer: React.FC<PlatformYouTubePlayerProps> = ({
  videoId,
  title,
  onEnded,
  watermarkContent,
  isDarkMode,
}) => {
  const isLightMode = useIsLightTheme(isDarkMode);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const playerMountRef = useRef<HTMLDivElement>(null);
  const playerInstanceRef = useRef<any>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [maskInitialTitle, setMaskInitialTitle] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const captionsEnabledRef = useRef(false);
  captionsEnabledRef.current = captionsEnabled;

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  const hideControlsTimerRef = useRef<number | null>(null);
  const initialMaskTimerRef = useRef<number | null>(null);
  const pendingPlayRef = useRef(false);
  const lastPointerTypeRef = useRef<string>('mouse');

  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    setControlsVisible(true);
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
      setShowSpeedMenu(false);
    }, 3200);
  }, []);

  // Listen to global pause requests (when switching lessons/tabs/exams)
  useEffect(() => {
    const handleGlobalPause = () => {
      try {
        playerInstanceRef.current?.pauseVideo?.();
      } catch {}
    };
    window.addEventListener('raad-pause-all-videos', handleGlobalPause);
    return () => window.removeEventListener('raad-pause-all-videos', handleGlobalPause);
  }, []);

  // Track fullscreen & iOS pseudo-fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as any;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl && fsEl === wrapperRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!isPseudoFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPseudoFullscreen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onEsc);
    };
  }, [isPseudoFullscreen]);

  // Initialize hidden-branding YT Player instance
  useEffect(() => {
    let cancelled = false;
    setIsReady(false);
    setHasError(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setIsEnded(false);
    setHasStartedOnce(false);
    setMaskInitialTitle(false);
    setCurrentTime(0);
    setDuration(0);

    loadYouTubeIframeApiInWindow(window)
      .then((YT) => {
        if (cancelled || !playerMountRef.current) return;

        playerMountRef.current.innerHTML = '';
        const targetDiv = document.createElement('div');
        targetDiv.className = 'w-full h-full';
        playerMountRef.current.appendChild(targetDiv);

        const player = new YT.Player(targetDiv, {
          host: 'https://www.youtube-nocookie.com',
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 0,
            modestbranding: 1,
            rel: 0,
            fs: 0,
            iv_load_policy: 3,
            disablekb: 1,
            playsinline: 1,
            enablejsapi: 1,
            cc_load_policy: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev: any) => {
              if (cancelled) return;
              playerInstanceRef.current = ev.target;
              try {
                const iframe = ev.target.getIframe?.();
                if (iframe) {
                  iframe.style.width = '100%';
                  iframe.style.height = '100%';
                  iframe.style.pointerEvents = 'none';
                  iframe.setAttribute('tabindex', '-1');
                  iframe.setAttribute('playsinline', '1');
                  iframe.setAttribute('webkit-playsinline', '1');
                  iframe.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture');
                }
                const dur = Number(ev.target.getDuration?.() || 0);
                if (dur > 0) setDuration(dur);
                if (pendingPlayRef.current) {
                  pendingPlayRef.current = false;
                  ev.target.playVideo?.();
                }
              } catch {}
              setIsReady(true);
            },
            onApiChange: (ev: any) => {
              if (cancelled) return;
              applyYouTubeCaptionsOption(ev.target, captionsEnabledRef.current);
            },
            onStateChange: (ev: any) => {
              if (cancelled) return;
              const state = ev.data;
              if (state === 1) {
                setIsPlaying(true);
                setIsBuffering(false);
                setIsEnded(false);
                setHasStartedOnce(true);
                setMaskInitialTitle(true);
                if (initialMaskTimerRef.current) {
                  window.clearTimeout(initialMaskTimerRef.current);
                }
                initialMaskTimerRef.current = window.setTimeout(() => {
                  setMaskInitialTitle(false);
                }, 4500);
                try {
                  const dur = Number(ev.target.getDuration?.() || 0);
                  if (dur > 0) setDuration(dur);
                } catch {}
                scheduleHideControls();
              } else if (state === 2) {
                setIsPlaying(false);
                setIsBuffering(false);
                setControlsVisible(true);
              } else if (state === 3) {
                setIsBuffering(true);
              } else if (state === 0) {
                setIsPlaying(false);
                setIsBuffering(false);
                setIsEnded(true);
                setControlsVisible(true);
                if (onEndedRef.current) onEndedRef.current();
              }
            },
            onError: () => {
              if (cancelled) return;
              setHasError(true);
              setIsBuffering(false);
            },
          },
        });

        playerInstanceRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });

    return () => {
      cancelled = true;
      if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
      if (initialMaskTimerRef.current) window.clearTimeout(initialMaskTimerRef.current);
      try {
        playerInstanceRef.current?.destroy?.();
      } catch {}
      playerInstanceRef.current = null;
    };
  }, [videoId, reloadNonce, scheduleHideControls]);

  // Smooth progress polling while playing
  useEffect(() => {
    if (!isReady) return;
    const timer = window.setInterval(() => {
      const p = playerInstanceRef.current;
      if (!p) return;
      try {
        const cur = Number(p.getCurrentTime?.() || 0);
        const dur = Number(p.getDuration?.() || 0);
        if (!isNaN(cur)) setCurrentTime(cur);
        if (dur > 0 && !isNaN(dur)) setDuration(dur);
      } catch {}
    }, 250);
    return () => window.clearInterval(timer);
  }, [isReady]);

  const togglePlay = useCallback(() => {
    const p = playerInstanceRef.current;
    if (!p || !isReady) {
      pendingPlayRef.current = true;
      setIsBuffering(true);
      return;
    }
    try {
      if (isPlaying) {
        p.pauseVideo();
      } else {
        if (isEnded) {
          p.seekTo(0, true);
        }
        p.playVideo();
      }
      scheduleHideControls();
    } catch {}
  }, [isReady, isPlaying, isEnded, scheduleHideControls]);

  const seekToSeconds = useCallback(
    (sec: number) => {
      const p = playerInstanceRef.current;
      if (!p || !isReady) return;
      const clamped = Math.max(0, duration > 0 ? Math.min(sec, duration) : sec);
      try {
        p.seekTo(clamped, true);
        setCurrentTime(clamped);
        scheduleHideControls();
      } catch {}
    },
    [isReady, duration, scheduleHideControls]
  );

  const toggleMute = useCallback(() => {
    const p = playerInstanceRef.current;
    if (!p || !isReady) return;
    try {
      if (isMuted) {
        p.unMute();
        const nextVol = volume > 0 ? volume : 100;
        p.setVolume(nextVol);
        setVolume(nextVol);
        setIsMuted(false);
      } else {
        p.mute();
        setIsMuted(true);
      }
      scheduleHideControls();
    } catch {}
  }, [isReady, isMuted, volume, scheduleHideControls]);

  const handleVolumeChange = (val: number) => {
    const p = playerInstanceRef.current;
    setVolume(val);
    if (!p || !isReady) return;
    try {
      p.setVolume(val);
      if (val === 0) {
        p.mute();
        setIsMuted(true);
      } else {
        p.unMute();
        setIsMuted(false);
      }
    } catch {}
  };

  const handleSpeedChange = (rate: number) => {
    const p = playerInstanceRef.current;
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    if (!p || !isReady) return;
    try {
      p.setPlaybackRate(rate);
    } catch {}
  };

  const handleToggleCaptions = useCallback(() => {
    const next = !captionsEnabled;
    setCaptionsEnabled(next);
    captionsEnabledRef.current = next;
    applyYouTubeCaptionsOption(playerInstanceRef.current, next);
    scheduleHideControls();
  }, [captionsEnabled, scheduleHideControls]);

  const toggleFullscreen = useCallback(async () => {
    try {
      const doc = document as any;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
      if (fsEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          doc.webkitExitFullscreen();
        }
        setIsPseudoFullscreen(false);
      } else if (isPseudoFullscreen) {
        setIsPseudoFullscreen(false);
      } else {
        const el = wrapperRef.current as any;
        if (el?.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el?.webkitRequestFullscreen) {
          el.webkitRequestFullscreen();
        } else {
          // iPhone Safari / Telegram & Instagram in-app WebView viewport fullscreen fallback
          setIsPseudoFullscreen(true);
        }
      }
      scheduleHideControls();
    } catch {
      setIsPseudoFullscreen((prev) => !prev);
    }
  }, [isPseudoFullscreen, scheduleHideControls]);

  // Keyboard shortcuts (Space, Left/Right Arrows, M, F, C for Captions)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
      if (!isReady) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekToSeconds(currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekToSeconds(currentTime - 5);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleToggleCaptions();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isReady, currentTime, togglePlay, seekToSeconds, toggleMute, toggleFullscreen, handleToggleCaptions]);

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const effectiveFullscreen = isFullscreen || isPseudoFullscreen;

  return (
    <div
      ref={wrapperRef}
      data-video-player="true"
      data-player-theme={isLightMode ? 'light' : 'dark'}
      onPointerDown={(e) => {
        lastPointerTypeRef.current = e.pointerType || 'mouse';
        scheduleHideControls();
      }}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => {
        if (isPlaying && lastPointerTypeRef.current !== 'touch') {
          setControlsVisible(false);
          setShowSpeedMenu(false);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={
        isPseudoFullscreen
          ? `fixed inset-0 z-[99999] w-screen h-[100dvh] ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden select-none group`
          : `relative w-full h-full ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden select-none group`
      }
      dir="rtl"
    >
      {/* Video Frame Container */}
      <div className={`relative w-full h-full ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden`}>
        <div
          ref={playerMountRef}
          data-transparent-overlay="true"
          className="w-full h-full pointer-events-none select-none"
        />

        {/* Platform Watermark */}
        {watermarkContent}

        {/* Top Mask during first ~4.5s of playback to cover any initial video title */}
        {isPlaying && maskInitialTitle && (
          <div
            data-video-controls-bar="true"
            className={`pointer-events-none absolute top-0 inset-x-0 h-16 z-10 flex items-start justify-end px-4 pt-3 ${
              isLightMode
                ? 'bg-gradient-to-b from-white/95 via-white/80 to-transparent'
                : 'bg-gradient-to-b from-black/95 via-black/70 to-transparent'
            }`}
          >
            <div
              className={`flex items-center gap-2 px-3 py-1 rounded-xl border text-[11px] font-bold ${
                isLightMode
                  ? 'bg-white/95 border-slate-200 text-slate-900 shadow-md'
                  : 'bg-[#0b1120]/90 border-white/15 text-white shadow-lg'
              }`}
            >
              <Zap className={`w-3.5 h-3.5 ${isLightMode ? 'text-amber-600' : 'text-amber-400'}`} />
              <span className="truncate max-w-[220px] sm:max-w-md">{title || 'منصة أقسام رعد التعليمية'}</span>
            </div>
          </div>
        )}

        {/* Full Transparent Click & Touch Shield */}
        <div
          data-transparent-overlay="true"
          onClick={() => {
            if (lastPointerTypeRef.current === 'touch' && isPlaying && !controlsVisible) {
              scheduleHideControls();
              return;
            }
            togglePlay();
          }}
          onDoubleClick={toggleFullscreen}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute inset-0 z-10 cursor-pointer"
        />

        {/* Luxury Cinema Studio Idle / Paused / Ended Cover */}
        {(!isPlaying || isEnded) && !hasError && (
          <div
            onClick={togglePlay}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center p-5 text-center cursor-pointer transition-opacity duration-200"
            style={{
              background: isLightMode
                ? 'radial-gradient(ellipse at 50% 42%, rgba(59, 130, 246, 0.14) 0%, rgba(248, 250, 252, 0.96) 56%, rgba(236, 242, 250, 0.99) 100%)'
                : 'radial-gradient(ellipse at 50% 42%, rgba(37, 99, 235, 0.22) 0%, rgba(11, 16, 30, 0.94) 55%, rgba(6, 9, 17, 0.98) 100%)',
            }}
          >
            {/* Subtle framing accent corners */}
            <div
              className={`pointer-events-none absolute inset-4 rounded-2xl border ${
                isLightMode ? 'border-slate-300/75' : 'border-white/[0.06]'
              }`}
            />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              className={`relative w-18 h-18 sm:w-22 sm:h-22 rounded-full flex items-center justify-center transition cursor-pointer group/play ${
                isLightMode
                  ? 'bg-blue-500/12 hover:bg-blue-500/20 ring-1 ring-blue-500/35 shadow-[0_14px_38px_-6px_rgba(37,99,235,0.32)]'
                  : 'bg-white/[0.08] hover:bg-white/[0.14] ring-1 ring-white/25 shadow-[0_0_45px_-6px_rgba(59,130,246,0.55)]'
              }`}
              title={isEnded ? 'إعادة تشغيل الدرس' : 'تشغيل الدرس'}
            >
              <span className="w-13 h-13 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-blue-700 text-white flex items-center justify-center shadow-lg shadow-blue-600/40 ring-1 ring-white/30">
                {isEnded ? (
                  <RotateCcw className="w-6 h-6 sm:w-7 sm:h-7" />
                ) : (
                  <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current -mr-0.5" />
                )}
              </span>
            </button>

            <div className="mt-4 max-w-lg space-y-1.5 px-3 relative z-10">
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold ${
                  isLightMode
                    ? 'bg-white/95 border-amber-300 text-amber-800 shadow-sm'
                    : 'bg-white/[0.07] border-white/15 text-amber-300'
                }`}
              >
                <Zap className={`w-3.5 h-3.5 ${isLightMode ? 'text-amber-600' : 'text-amber-400'}`} />
                <span>استوديو أقسام رعد التعليمي</span>
              </div>
              {title && (
                <h4
                  className={`font-black text-sm sm:text-lg line-clamp-2 pt-0.5 ${
                    isLightMode ? 'text-slate-900' : 'text-white drop-shadow-sm'
                  }`}
                >
                  {title}
                </h4>
              )}
              <p className={`text-[11px] sm:text-xs ${isLightMode ? 'text-slate-700 font-bold' : 'text-slate-300 font-medium'}`}>
                {isEnded
                  ? 'انتهى الدرس — اضغط لإعادة المشاهدة'
                  : hasStartedOnce
                  ? 'تم إيقاف الفيديو مؤقتاً — اضغط للاستمرار'
                  : 'اضغط لبدء العرض بجودة عالية'}
              </p>
            </div>
          </div>
        )}

        {/* Buffering Indicator */}
        {isBuffering && isPlaying && !hasError && (
          <div
            data-transparent-overlay="true"
            className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center ${
              isLightMode ? 'bg-slate-900/15 backdrop-blur-[1px]' : 'bg-black/35'
            }`}
          >
            <div
              className={`flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-bold shadow-xl ${
                isLightMode
                  ? 'bg-white/95 border-slate-200 text-slate-900'
                  : 'bg-[#0b1120]/95 border-white/15 text-white'
              }`}
            >
              <RefreshCw className={`w-4 h-4 animate-spin ${isLightMode ? 'text-blue-600' : 'text-amber-400'}`} />
              <span>جاري التحميل...</span>
            </div>
          </div>
        )}

        {/* Error State */}
        {hasError && (
          <div
            className={`absolute inset-0 z-30 flex flex-col items-center justify-center p-6 text-center space-y-3 ${
              isLightMode ? 'bg-slate-50/95' : 'bg-[#060911]/95'
            }`}
          >
            <AlertCircle className={`w-10 h-10 ${isLightMode ? 'text-amber-600' : 'text-amber-400'}`} />
            <div>
              <h4 className={`font-bold text-sm ${isLightMode ? 'text-slate-900' : 'text-white'}`}>تعذر تشغيل الفيديو حالياً</h4>
              <p className={`text-xs mt-1 ${isLightMode ? 'text-slate-600' : 'text-slate-400'}`}>
                يرجى التحقق من اتصال الإنترنت ثم الضغط لإعادة التحميل
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setHasError(false);
                setReloadNonce((n) => n + 1);
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shadow-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة تحميل الفيديو</span>
            </button>
          </div>
        )}

        {/* Corner shield when controls auto-hide */}
        {isPlaying && !controlsVisible && !hasError && (
          <div
            className={`pointer-events-none absolute bottom-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold ${
              isLightMode
                ? 'bg-white/95 border-slate-200 text-slate-900 shadow-md'
                : 'bg-[#090d17]/85 border-white/12 text-amber-300 shadow'
            }`}
          >
            <Zap className={`w-3 h-3 ${isLightMode ? 'text-amber-600' : 'text-amber-400'}`} />
            <span>أقسام رعد</span>
          </div>
        )}

        {/* Luxury Floating Dock Control Bar (No PiP on YouTube) */}
        {!hasError && (
          <div
            data-video-controls-bar="true"
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 z-30 pt-7 pb-2 px-2 sm:pb-3 sm:px-3 transition-opacity duration-200 ${
              isLightMode
                ? 'bg-gradient-to-t from-slate-200/85 via-slate-100/35 to-transparent'
                : 'bg-gradient-to-t from-black/85 via-black/35 to-transparent'
            } ${controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          >
            <div
              className={`rounded-2xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 space-y-1.5 ${
                isLightMode
                  ? 'bg-white/95 border-slate-200 shadow-[0_10px_28px_rgba(15,23,42,0.14)] backdrop-blur-md'
                  : 'bg-[#0a0f1c]/92 border-white/14 shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
              }`}
            >
              {/* Precision Seek Slider */}
              <div data-transparent-overlay="true" className="relative w-full h-5 sm:h-4 flex items-center group/seek touch-none" dir="ltr">
                <div
                  data-progress-track="true"
                  className={`w-full h-1 group-hover/seek:h-1.5 rounded-full overflow-hidden relative transition-all ${
                    isLightMode ? 'bg-slate-200' : 'bg-white/20'
                  }`}
                >
                  <div
                    data-seek-fill="true"
                    className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-amber-400 transition-all duration-100"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div
                  data-seek-fill="true"
                  className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white transition-transform group-hover/seek:scale-125 ${
                    isLightMode
                      ? 'shadow-md ring-2 ring-blue-600'
                      : 'shadow-[0_0_10px_rgba(56,189,248,0.85)] ring-2 ring-sky-400'
                  }`}
                  style={{ left: `${progressPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.5}
                  value={Math.min(currentTime, duration || 100)}
                  onChange={(e) => seekToSeconds(Number(e.target.value))}
                  aria-label="شريط تقديم الفيديو"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-none"
                />
              </div>

              {/* Control Buttons Row */}
              <div className={`flex items-center justify-between gap-1 sm:gap-2 ${isLightMode ? 'text-slate-900' : 'text-white'}`}>
                {/* Right side (RTL): Play, Skip ±10s, Time, Studio Mark */}
                <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="p-1.5 sm:p-2 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 hover:from-blue-400 hover:to-indigo-500 text-white transition cursor-pointer shadow-md shadow-blue-600/30 shrink-0"
                    title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => seekToSeconds(currentTime - 10)}
                    className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                      isLightMode
                        ? 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200'
                    }`}
                    title="ترجيع 10 ثواني"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => seekToSeconds(currentTime + 10)}
                    className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                      isLightMode
                        ? 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200'
                    }`}
                    title="تقديم 10 ثواني"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>

                  <span
                    className={`text-[10px] sm:text-xs font-mono font-bold tabular-nums px-1.5 py-0.5 rounded-lg whitespace-nowrap ${
                      isLightMode
                        ? 'text-slate-900 bg-slate-100 border border-slate-200'
                        : 'text-slate-100 bg-white/[0.06]'
                    }`}
                    dir="ltr"
                  >
                    {formatTime(currentTime)} <span className={isLightMode ? 'text-slate-500' : 'text-slate-400'}>/</span> {formatTime(duration)}
                  </span>

                  <span
                    className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                      isLightMode
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-white/[0.06] border-white/10 text-amber-300'
                    }`}
                  >
                    <Zap className={`w-3 h-3 ${isLightMode ? 'text-amber-600' : 'text-amber-400'}`} />
                    <span>أقسام رعد</span>
                  </span>
                </div>

                {/* Left side (RTL): Volume, CC Captions, Speed, Fullscreen */}
                <div className="flex items-center gap-1 sm:gap-1.5 relative shrink-0">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`p-1.5 rounded-xl transition cursor-pointer ${
                      isLightMode
                        ? 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200'
                    }`}
                    title={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isLightMode ? 'text-rose-600' : 'text-rose-400'}`} />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    )}
                  </button>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className={`hidden md:block w-14 cursor-pointer h-1 ${isLightMode ? 'accent-blue-600' : 'accent-sky-400'}`}
                    aria-label="مستوى الصوت"
                  />

                  <button
                    type="button"
                    onClick={handleToggleCaptions}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-[10px] sm:text-[11px] font-black transition cursor-pointer ${
                      captionsEnabled
                        ? isLightMode
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow shadow-emerald-600/25'
                          : 'bg-emerald-500 text-slate-950 border-emerald-300 shadow shadow-emerald-500/30'
                        : isLightMode
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200 border-white/12'
                    }`}
                    title={captionsEnabled ? 'إلغاء الكابشن / الترجمة (C)' : 'تشغيل الكابشن / الترجمة (C)'}
                  >
                    <Captions className="w-3.5 h-3.5" />
                    <span>CC</span>
                  </button>

                  {/* Speed selector */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowSpeedMenu((s) => !s)}
                      className={`px-2 py-1 rounded-xl border text-[10px] sm:text-[11px] font-mono font-bold tabular-nums transition cursor-pointer ${
                        isLightMode
                          ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-900'
                          : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/12 text-slate-100'
                      }`}
                      title="سرعة التشغيل"
                    >
                      {playbackRate}x
                    </button>
                    {showSpeedMenu && (
                      <div
                        className={`absolute bottom-full left-0 mb-2 border rounded-xl p-1 flex flex-col gap-0.5 min-w-[70px] z-40 ${
                          isLightMode
                            ? 'bg-white border-slate-200 shadow-xl'
                            : 'bg-[#0c1322] border-white/15 shadow-2xl'
                        }`}
                      >
                        {SPEED_OPTIONS.map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => handleSpeedChange(spd)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums text-center cursor-pointer transition ${
                              playbackRate === spd
                                ? 'bg-blue-600 text-white'
                                : isLightMode
                                ? 'text-slate-800 hover:bg-slate-100'
                                : 'text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Fullscreen Button */}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className={`p-1.5 rounded-xl transition cursor-pointer ${
                      isLightMode
                        ? 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200'
                    }`}
                    title={effectiveFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                  >
                    {effectiveFullscreen ? <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
