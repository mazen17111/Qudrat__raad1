import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Captions,
  Move,
  X,
  ExternalLink,
} from 'lucide-react';
import { resolveVideoUrl } from '../firebase';
import { BrandLogo } from './BrandLogo';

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

interface SmartVideoPlayerProps {
  url: string;
  backupUrl?: string;
  title?: string;
  logoUrl?: string;
  onEnded?: () => void;
  className?: string;
  watermarkContent?: React.ReactNode;
  externalVideoRef?: React.RefObject<HTMLVideoElement | null>;
  pipTrigger?: number;
  pipActionRef?: React.MutableRefObject<(() => void) | null>;
  isDarkMode?: boolean;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

const formatTime = (totalSeconds: number): string => {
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
};

const isDirectBrokenSslHost = (cleanUrl: string): boolean => {
  const lower = cleanUrl.toLowerCase();
  return lower.startsWith('http://') && typeof window !== 'undefined' && window.location.protocol === 'https:';
};

const isHlsStreamUrl = (cleanUrl: string): boolean => {
  if (!cleanUrl) return false;
  const withoutQuery = cleanUrl.toLowerCase().split('?')[0].split('#')[0];
  return withoutQuery.endsWith('.m3u8') || cleanUrl.toLowerCase().includes('.m3u8?');
};

const shouldStartWithProxy = (cleanUrl: string): boolean => {
  if (!cleanUrl) return false;
  const lower = cleanUrl.toLowerCase();
  if (lower.startsWith('/api/') || lower.startsWith('/uploads/') || lower.startsWith('blob:') || lower.startsWith('data:')) {
    return false;
  }
  // Only start via proxy for HTTP links on HTTPS pages (mixed content protection)
  if (lower.startsWith('http://') && typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return true;
  }
  return false;
};

const applyHtmlVideoCaptions = (video: HTMLVideoElement | null, enabled: boolean): number => {
  if (!video || !video.textTracks) return 0;
  let trackCount = 0;
  try {
    trackCount = video.textTracks.length;
    for (let i = 0; i < trackCount; i++) {
      const track = video.textTracks[i];
      if (track) {
        track.mode = enabled ? 'showing' : 'hidden';
      }
    }
  } catch {}
  return trackCount;
};

export const SmartVideoPlayer: React.FC<SmartVideoPlayerProps> = ({
  url,
  backupUrl,
  title,
  logoUrl,
  onEnded,
  className = 'w-full h-full object-contain',
  watermarkContent,
  externalVideoRef,
  pipTrigger = 0,
  pipActionRef,
  isDarkMode,
}) => {
  const isLightMode = useIsLightTheme(isDarkMode);
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const playerWrapperRef = useRef<HTMLDivElement>(null);
  const pendingNativePipRef = useRef(false);
  const hideControlsTimerRef = useRef<number | null>(null);

  const primaryCleanUrl = resolveVideoUrl(url);
  const backupCleanUrl = resolveVideoUrl(backupUrl);

  const [trackedPrimaryUrl, setTrackedPrimaryUrl] = useState(primaryCleanUrl);
  const [useBackupUrl, setUseBackupUrl] = useState(false);

  const cleanUrl =
    useBackupUrl && backupCleanUrl && backupCleanUrl !== primaryCleanUrl
      ? backupCleanUrl
      : primaryCleanUrl;

  const [hasError, setHasError] = useState(false);
  const [useIframeFallback, setUseIframeFallback] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [autoRetryCount, setAutoRetryCount] = useState(0);
  const [useProxyFallback, setUseProxyFallback] = useState(() => shouldStartWithProxy(primaryCleanUrl));
  const [hasTriedProxy, setHasTriedProxy] = useState(() => shouldStartWithProxy(primaryCleanUrl));
  const [hasTriedDirect, setHasTriedDirect] = useState(() => !shouldStartWithProxy(primaryCleanUrl));
  const [hasLoadedMetadata, setHasLoadedMetadata] = useState(false);
  const hlsInstanceRef = useRef<any>(null);

  // Unified Custom Player UI State (matching PlatformYouTubePlayer look across ALL videos)
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const lastPointerTypeRef = useRef<string>('mouse');

  // PiP & Captions State
  const [isPiPActive, setIsPiPActive] = useState(false);
  const [isFloatingPiP, setIsFloatingPiP] = useState(false);
  const [isPiPSupported, setIsPiPSupported] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [textTrackCount, setTextTrackCount] = useState(0);

  // Draggable position for movable PiP pill
  const [pipBtnPos, setPipBtnPos] = useState<{ left: number; top: number } | null>(null);
  const pipBtnDragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originLeft: 0, originTop: 0 });
  const suppressNextPipClickRef = useRef(false);

  // Draggable position for Floating PiP fallback window
  const [floatingWinPos, setFloatingWinPos] = useState<{ x: number; y: number } | null>(null);
  const winDragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ dragging: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  // Synchronize state immediately on URL change
  if (primaryCleanUrl !== trackedPrimaryUrl) {
    const startWithProxy = shouldStartWithProxy(primaryCleanUrl);
    setTrackedPrimaryUrl(primaryCleanUrl);
    setUseBackupUrl(false);
    setHasError(false);
    setUseIframeFallback(false);
    setHasLoadedMetadata(false);
    setAutoRetryCount(0);
    setUseProxyFallback(startWithProxy);
    setHasTriedProxy(startWithProxy);
    setHasTriedDirect(!startWithProxy);
    setIsPiPActive(false);
    setIsFloatingPiP(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setIsEnded(false);
    setHasStartedOnce(false);
    setCurrentTime(0);
    setDuration(0);
  }

  const setCombinedVideoRef = useCallback(
    (node: HTMLVideoElement | null) => {
      internalVideoRef.current = node;
      if (externalVideoRef && 'current' in externalVideoRef) {
        (externalVideoRef as React.MutableRefObject<HTMLVideoElement | null>).current = node;
      }
    },
    [externalVideoRef]
  );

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

  useEffect(() => {
    setIsPiPSupported(
      typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && Boolean(document.pictureInPictureEnabled)
    );
  }, []);

  // Listen to global pause requests when student switches lessons/sections/exams
  useEffect(() => {
    const handleGlobalPause = () => {
      try {
        internalVideoRef.current?.pause();
      } catch {}
    };
    window.addEventListener('raad-pause-all-videos', handleGlobalPause);
    return () => window.removeEventListener('raad-pause-all-videos', handleGlobalPause);
  }, []);

  // Track Fullscreen & iOS Pseudo-Fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as any;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl && fsEl === playerWrapperRef.current));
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

  // Native PiP (Standard + iOS Safari webkitpresentationmodechanged) & TextTrack event listeners
  useEffect(() => {
    const video = internalVideoRef.current;
    if (!video) return;

    const handleEnterPiP = () => {
      setIsPiPActive(true);
      setIsFloatingPiP(false);
    };
    const handleLeavePiP = () => setIsPiPActive(false);

    const handleWebkitPresentation = () => {
      const mode = (video as any).webkitPresentationMode;
      if (mode === 'picture-in-picture') {
        setIsPiPActive(true);
        setIsFloatingPiP(false);
      } else {
        setIsPiPActive(false);
      }
    };

    const syncTracks = () => {
      const count = applyHtmlVideoCaptions(video, captionsEnabled);
      setTextTrackCount(count);
    };

    video.addEventListener('enterpictureinpicture', handleEnterPiP);
    video.addEventListener('leavepictureinpicture', handleLeavePiP);
    video.addEventListener('webkitpresentationmodechanged', handleWebkitPresentation);
    try {
      video.textTracks?.addEventListener?.('addtrack', syncTracks);
    } catch {}

    return () => {
      video.removeEventListener('enterpictureinpicture', handleEnterPiP);
      video.removeEventListener('leavepictureinpicture', handleLeavePiP);
      video.removeEventListener('webkitpresentationmodechanged', handleWebkitPresentation);
      try {
        video.textTracks?.removeEventListener?.('addtrack', syncTracks);
      } catch {}
    };
  }, [reloadKey, url, useProxyFallback, captionsEnabled]);

  const handleToggleCaptions = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const next = !captionsEnabled;
      setCaptionsEnabled(next);
      const count = applyHtmlVideoCaptions(internalVideoRef.current, next);
      setTextTrackCount(count);
      scheduleHideControls();
    },
    [captionsEnabled, scheduleHideControls]
  );

  const handleTogglePiP = useCallback(
    async (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (suppressNextPipClickRef.current) {
        suppressNextPipClickRef.current = false;
        return;
      }

      const video = internalVideoRef.current;
      if (!video) return;

      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          setIsPiPActive(false);
          return;
        }
      } catch {}

      if (isFloatingPiP) {
        setIsFloatingPiP(false);
        return;
      }

      // iOS Safari Native PiP support (webkitSetPresentationMode)
      const vAny = video as any;
      if (typeof vAny.webkitSupportsPresentationMode === 'function' && vAny.webkitSupportsPresentationMode('picture-in-picture')) {
        try {
          if (video.paused) {
            video.play().catch(() => {});
          }
          const nextMode = vAny.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
          vAny.webkitSetPresentationMode(nextMode);
          setIsPiPActive(nextMode === 'picture-in-picture');
          return;
        } catch (err) {
          console.warn('iOS PiP fallback:', err);
        }
      }

      if (video.readyState < 1 && isPiPSupported && typeof video.requestPictureInPicture === 'function') {
        pendingNativePipRef.current = true;
        try {
          await video.play();
        } catch {}
        if (video.readyState >= 1) {
          pendingNativePipRef.current = false;
          try {
            await video.requestPictureInPicture();
            setIsPiPActive(true);
            return;
          } catch {}
        } else {
          return;
        }
      }

      try {
        if (video.requestPictureInPicture && isPiPSupported) {
          if (video.paused) {
            video.play().catch(() => {});
          }
          await video.requestPictureInPicture();
          setIsPiPActive(true);
          return;
        }
      } catch (err) {
        console.warn('Native PiP fallback to draggable window:', err);
      }

      setIsFloatingPiP(true);
    },
    [isFloatingPiP, isPiPSupported]
  );

  if (pipActionRef) {
    pipActionRef.current = () => {
      handleTogglePiP();
    };
  }

  // Register MediaSession Auto-PiP on tab switch
  useEffect(() => {
    try {
      const ms = (navigator as any).mediaSession;
      if (ms && typeof ms.setActionHandler === 'function') {
        ms.setActionHandler('enterpictureinpicture', () => {
          const video = internalVideoRef.current;
          if (video && !document.pictureInPictureElement && video.requestPictureInPicture) {
            video.requestPictureInPicture().catch(() => {});
          }
        });
        return () => {
          try {
            ms.setActionHandler('enterpictureinpicture', null);
          } catch {}
        };
      }
    } catch {}
  }, [reloadKey, cleanUrl]);

  const lastHtmlPipTriggerRef = useRef(pipTrigger);
  useEffect(() => {
    if (pipTrigger !== lastHtmlPipTriggerRef.current) {
      lastHtmlPipTriggerRef.current = pipTrigger;
      handleTogglePiP();
    }
  }, [pipTrigger, handleTogglePiP]);

  // Global pointer drag handlers for movable PiP pill & floating PiP window
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (pipBtnDragRef.current.active && containerRef.current) {
        const dx = e.clientX - pipBtnDragRef.current.startX;
        const dy = e.clientY - pipBtnDragRef.current.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          pipBtnDragRef.current.moved = true;
        }
        if (pipBtnDragRef.current.moved) {
          const rect = containerRef.current.getBoundingClientRect();
          const nextLeft = Math.max(8, Math.min(Math.max(8, rect.width - 110), pipBtnDragRef.current.originLeft + dx));
          const nextTop = Math.max(8, Math.min(Math.max(8, rect.height - 48), pipBtnDragRef.current.originTop + dy));
          setPipBtnPos({ left: nextLeft, top: nextTop });
        }
      }

      if (winDragRef.current.dragging) {
        const dx = e.clientX - winDragRef.current.startX;
        const dy = e.clientY - winDragRef.current.startY;
        const maxX = Math.max(12, window.innerWidth - 340);
        const maxY = Math.max(12, window.innerHeight - 230);
        const nextX = Math.max(8, Math.min(maxX, winDragRef.current.originX + dx));
        const nextY = Math.max(8, Math.min(maxY, winDragRef.current.originY + dy));
        setFloatingWinPos({ x: nextX, y: nextY });
      }
    };

    const onPointerUp = () => {
      if (pipBtnDragRef.current.active && pipBtnDragRef.current.moved) {
        suppressNextPipClickRef.current = true;
        window.setTimeout(() => {
          suppressNextPipClickRef.current = false;
        }, 60);
      }
      pipBtnDragRef.current.active = false;
      pipBtnDragRef.current.moved = false;
      winDragRef.current.dragging = false;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const startDraggingPipButton = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const targetRect = e.currentTarget.getBoundingClientRect();
    pipBtnDragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: targetRect.left - containerRect.left,
      originTop: targetRect.top - containerRect.top,
    };
  };

  const startDraggingFloatingWin = (e: React.PointerEvent) => {
    if (!isFloatingPiP || !playerWrapperRef.current) return;
    const rect = playerWrapperRef.current.getBoundingClientRect();
    winDragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
  };

  // Bidirectional stall recovery
  useEffect(() => {
    const isExternalHttp = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
    if (!isExternalHttp || hasLoadedMetadata || hasError) return;

    const timer = setTimeout(() => {
      const v = internalVideoRef.current;
      if (v && (v.readyState >= 1 || (v.buffered && v.buffered.length > 0))) {
        return;
      }
      if (!useProxyFallback && !hasTriedProxy) {
        setHasTriedProxy(true);
        setUseProxyFallback(true);
        setAutoRetryCount(0);
        setHasLoadedMetadata(false);
        return;
      }
      if (useProxyFallback && cleanUrl.startsWith('https://') && !isDirectBrokenSslHost(cleanUrl) && !hasTriedDirect) {
        setHasTriedDirect(true);
        setUseProxyFallback(false);
        setAutoRetryCount(0);
        setHasLoadedMetadata(false);
      }
    }, 4500);

    return () => clearTimeout(timer);
  }, [cleanUrl, useProxyFallback, hasTriedProxy, hasTriedDirect, hasLoadedMetadata, hasError, reloadKey]);

  const handleRetryViaProxy = () => {
    setHasError(false);
    setUseIframeFallback(false);
    setHasLoadedMetadata(false);
    setAutoRetryCount(0);
    setHasTriedProxy(true);
    setUseProxyFallback(true);
    setReloadKey((prev) => prev + 1);
  };

  const handleRetryDirect = () => {
    setHasError(false);
    setUseIframeFallback(false);
    setHasLoadedMetadata(false);
    setAutoRetryCount(0);
    setHasTriedDirect(true);
    setUseProxyFallback(false);
    setReloadKey((prev) => prev + 1);
  };

  // Safe seek handler preventing browser stalls
  const safeSeek = useCallback(
    (targetSeconds: number) => {
      const video = internalVideoRef.current;
      if (!video) return;

      let target = targetSeconds;
      const dur = video.duration;

      if (dur && isFinite(dur)) {
        target = Math.max(0, Math.min(target, dur - 0.2));
      } else {
        target = Math.max(0, target);
      }

      try {
        if (video.seekable && video.seekable.length > 0) {
          const seekableEnd = video.seekable.end(video.seekable.length - 1);
          const seekableStart = video.seekable.start(0);
          if (isFinite(seekableEnd) && target > seekableEnd) {
            target = Math.max(seekableStart, seekableEnd - 0.2);
          }
        }
      } catch (e) {}

      try {
        video.currentTime = target;
        setCurrentTime(target);
        scheduleHideControls();
      } catch (err) {
        console.warn('Seek error handled safely:', err);
      }
    },
    [scheduleHideControls]
  );

  const isExternalHttpUrl = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
  const isCurrentHls = isHlsStreamUrl(cleanUrl);
  const currentEffectiveSrc =
    useProxyFallback && isExternalHttpUrl
      ? `/api/stream?url=${encodeURIComponent(cleanUrl)}`
      : cleanUrl;

  const triggerPlaybackErrorRecovery = useCallback(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    if (!useProxyFallback && isExternalHttpUrl && !hasTriedProxy) {
      setHasTriedProxy(true);
      setUseProxyFallback(true);
      setHasLoadedMetadata(false);
      return;
    }
    if (useProxyFallback && cleanUrl.startsWith('https://') && !isDirectBrokenSslHost(cleanUrl) && !hasTriedDirect) {
      setHasTriedDirect(true);
      setUseProxyFallback(false);
      setHasLoadedMetadata(false);
      return;
    }
    if (!useBackupUrl && backupCleanUrl && backupCleanUrl !== primaryCleanUrl) {
      const backupProxy = shouldStartWithProxy(backupCleanUrl);
      setUseBackupUrl(true);
      setAutoRetryCount(0);
      setHasLoadedMetadata(false);
      setUseProxyFallback(backupProxy);
      setHasTriedProxy(backupProxy);
      setHasTriedDirect(!backupProxy);
      setReloadKey((prev) => prev + 1);
      return;
    }
    // For external URLs, immediately switch to embedded iframe fallback (zero wait)
    if (isExternalHttpUrl) {
      setUseIframeFallback(true);
      setHasError(false);
      return;
    }
    // Single immediate retry for uploaded/local media before showing quiet reload button
    if (autoRetryCount < 1) {
      setAutoRetryCount((prev) => prev + 1);
      setHasLoadedMetadata(false);
      setReloadKey((prev) => prev + 1);
      return;
    }
    setHasError(true);
  }, [
    useProxyFallback,
    isExternalHttpUrl,
    hasTriedProxy,
    autoRetryCount,
    cleanUrl,
    hasTriedDirect,
    useBackupUrl,
    backupCleanUrl,
    primaryCleanUrl,
  ]);

  // Dynamic HLS (.m3u8) attachment for Chrome / Edge / Firefox / Android (native on Safari/iOS)
  useEffect(() => {
    if (!isCurrentHls || useIframeFallback || hasError) return;
    const video = internalVideoRef.current;
    if (!video) return;

    let cancelled = false;
    const destroyHls = () => {
      if (hlsInstanceRef.current) {
        try {
          hlsInstanceRef.current.destroy();
        } catch {}
        hlsInstanceRef.current = null;
      }
    };

    // Native HLS (Safari / iOS)
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = currentEffectiveSrc;
      return destroyHls;
    }

    import('hls.js')
      .then((mod) => {
        if (cancelled || !internalVideoRef.current) return;
        const Hls = mod.default;
        if (!Hls || !Hls.isSupported()) {
          internalVideoRef.current.src = currentEffectiveSrc;
          return;
        }
        destroyHls();
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 20,
        });
        hlsInstanceRef.current = hls;
        hls.loadSource(currentEffectiveSrc);
        hls.attachMedia(internalVideoRef.current);
        hls.on(Hls.Events.ERROR, (_ev: any, data: any) => {
          if (data?.fatal && !cancelled) {
            destroyHls();
            triggerPlaybackErrorRecovery();
          }
        });
      })
      .catch(() => {
        if (!cancelled && internalVideoRef.current) {
          internalVideoRef.current.src = currentEffectiveSrc;
        }
      });

    return () => {
      cancelled = true;
      destroyHls();
    };
  }, [isCurrentHls, currentEffectiveSrc, useIframeFallback, hasError, reloadKey, triggerPlaybackErrorRecovery]);

  const togglePlay = useCallback(async () => {
    const video = internalVideoRef.current;
    if (!video || hasError) return;
    try {
      if (video.paused || video.ended) {
        if (video.ended) {
          video.currentTime = 0;
        }
        if (video.error || video.networkState === 3) {
          try {
            video.load();
          } catch {}
        }
        setIsBuffering(true);
        try {
          await video.play();
        } catch (err: any) {
          const errName = err?.name || '';
          if (errName === 'AbortError') {
            setIsBuffering(false);
            return;
          }
          if (errName === 'NotAllowedError') {
            try {
              video.muted = true;
              setIsMuted(true);
              await video.play();
              scheduleHideControls();
              return;
            } catch {}
          }
          setIsBuffering(false);
          if (errName === 'NotSupportedError' || video.error) {
            triggerPlaybackErrorRecovery();
          }
          return;
        }
      } else {
        video.pause();
      }
      scheduleHideControls();
    } catch {
      setIsBuffering(false);
    }
  }, [hasError, scheduleHideControls, triggerPlaybackErrorRecovery]);

  const toggleMute = useCallback(() => {
    const video = internalVideoRef.current;
    if (!video) return;
    try {
      if (video.muted || video.volume === 0) {
        video.muted = false;
        const nextVol = volume > 0 ? volume : 100;
        video.volume = nextVol / 100;
        setVolume(nextVol);
        setIsMuted(false);
      } else {
        video.muted = true;
        setIsMuted(true);
      }
      scheduleHideControls();
    } catch {}
  }, [volume, scheduleHideControls]);

  const handleVolumeChange = (val: number) => {
    const video = internalVideoRef.current;
    setVolume(val);
    if (!video) return;
    try {
      video.volume = Math.max(0, Math.min(1, val / 100));
      if (val === 0) {
        video.muted = true;
        setIsMuted(true);
      } else {
        video.muted = false;
        setIsMuted(false);
      }
    } catch {}
  };

  const handleSpeedChange = (rate: number) => {
    const video = internalVideoRef.current;
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    if (!video) return;
    try {
      video.playbackRate = rate;
    } catch {}
  };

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
        if (isFloatingPiP) setIsFloatingPiP(false);
        const wrapper = playerWrapperRef.current as any;
        const video = internalVideoRef.current as any;
        if (wrapper?.requestFullscreen) {
          await wrapper.requestFullscreen();
        } else if (wrapper?.webkitRequestFullscreen) {
          wrapper.webkitRequestFullscreen();
        } else if (video?.webkitEnterFullscreen) {
          video.webkitEnterFullscreen();
        } else {
          // Universal mobile WebView viewport fullscreen fallback
          setIsPseudoFullscreen(true);
        }
      }
      scheduleHideControls();
    } catch {
      setIsPseudoFullscreen((prev) => !prev);
    }
  }, [isFloatingPiP, isPseudoFullscreen, scheduleHideControls]);

  // Keyboard navigation shortcuts (Space, Arrows ±5s, M, F, C for Captions)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

      const video = internalVideoRef.current;
      if (!video) return;

      if (e.code === 'ArrowRight') {
        e.preventDefault();
        safeSeek(video.currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        safeSeek(video.currentTime - 5);
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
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

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [safeSeek, togglePlay, toggleMute, toggleFullscreen, handleToggleCaptions]);

  if (!url || !url.trim()) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2 ${
          isLightMode ? 'text-slate-700 bg-[#eef3f9]' : 'text-slate-400 bg-[#060911]'
        }`}
      >
        <Play className="w-10 h-10 opacity-40 stroke-[1.5]" />
        <p className="text-xs sm:text-sm font-bold">لا يوجد رابط فيديو محدد لهذا المحتوى</p>
      </div>
    );
  }

  // 1. YouTube Detection — Instant Direct <iframe> (zero API script wait / zero delay)
  const ytMatch = cleanUrl.match(
    /(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
        dir="rtl"
      >
        {watermarkContent}
        <iframe
          key={`yt-instant-${videoId}`}
          src={`https://www.youtube.com/embed/${videoId}?rel=0&playsinline=1&modestbranding=1`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          loading="eager"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  // 2. Google Drive / Docs Detection (file/d/ID, open?id=ID, uc?id=ID, drive.usercontent.google.com/download?id=ID)
  const driveFileMatch = cleanUrl.match(/(?:drive|docs)\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const driveOpenMatch = cleanUrl.match(/(?:drive\.google\.com|drive\.usercontent\.google\.com)\/(?:open|uc|download)\?(?:.+&)?id=([a-zA-Z0-9_-]+)/i);
  const driveId = (driveFileMatch && driveFileMatch[1]) || (driveOpenMatch && driveOpenMatch[1]);
  if (driveId) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden group ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
      >
        {watermarkContent}
        <iframe
          key={`drive-${driveId}`}
          src={`https://drive.google.com/file/d/${driveId}/preview`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="eager"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  // 3. Vimeo Detection (including private hash URLs like vimeo.com/123456/abcdef)
  const vimeoPrivateMatch = cleanUrl.match(/vimeo\.com\/(?:video\/)?(\d+)\/([a-zA-Z0-9]+)/i);
  const vimeoMatch = cleanUrl.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    const vimeoId = vimeoMatch[1];
    const hashParam = vimeoPrivateMatch?.[2] ? `h=${vimeoPrivateMatch[2]}&` : '';
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden group ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
      >
        {watermarkContent}
        <iframe
          key={`vimeo-${vimeoId}`}
          src={`https://player.vimeo.com/video/${vimeoId}?${hashParam}badge=0&autopause=0&player_id=0&app_id=58479`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="eager"
        />
      </div>
    );
  }

  // 3b. Dailymotion / Streamable / Loom Embed Detection
  const dmMatch = cleanUrl.match(/(?:dailymotion\.com\/(?:video|embed\/video)\/|dai\.ly\/)([a-zA-Z0-9]+)/i);
  if (dmMatch && dmMatch[1]) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden group ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
      >
        {watermarkContent}
        <iframe
          key={`dm-${dmMatch[1]}`}
          src={`https://www.dailymotion.com/embed/video/${dmMatch[1]}`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="eager"
        />
      </div>
    );
  }

  const streamableMatch = cleanUrl.match(/streamable\.com\/(?:e\/)?([a-zA-Z0-9]+)/i);
  if (streamableMatch && streamableMatch[1]) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden group ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
      >
        {watermarkContent}
        <iframe
          key={`streamable-${streamableMatch[1]}`}
          src={`https://streamable.com/e/${streamableMatch[1]}`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="eager"
        />
      </div>
    );
  }

  const loomMatch = cleanUrl.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9]+)/i);
  if (loomMatch && loomMatch[1]) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden group ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
      >
        {watermarkContent}
        <iframe
          key={`loom-${loomMatch[1]}`}
          src={`https://www.loom.com/embed/${loomMatch[1]}`}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          loading="eager"
        />
      </div>
    );
  }

  // Determine effective streaming source (with automatic backend proxy fallback for external links)
  const isExternalHttp = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
  const effectiveSource =
    useProxyFallback && isExternalHttp
      ? `/api/stream?url=${encodeURIComponent(cleanUrl)}`
      : cleanUrl;

  // Smart iframe fallback when external URL isn't a raw HTML5 video stream
  if (useIframeFallback && isExternalHttp) {
    return (
      <div
        data-video-player="true"
        data-player-theme={isLightMode ? 'light' : 'dark'}
        className={`relative w-full h-full overflow-hidden ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`}
        dir="rtl"
      >
        {watermarkContent}
        <iframe
          key={`fallback-iframe-${cleanUrl}-${reloadKey}`}
          src={cleanUrl}
          title={title || 'مشغل الفيديو'}
          className="w-full h-full border-0"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
        />
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRetryDirect}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F1B33]/90 hover:bg-[#1D4ED8] text-white border border-white/15 text-[11px] font-bold transition cursor-pointer"
            title="إعادة التشغيل بالمشغل الأساسي"
          >
            <RefreshCw className="w-3 h-3" />
            <span>إعادة التشغيل</span>
          </button>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0F1B33]/90 hover:bg-[#1D4ED8] text-white border border-white/15 text-[11px] font-bold transition"
            title="فتح الفيديو في نافذة جديدة"
          >
            <ExternalLink className="w-3 h-3" />
            <span>فتح</span>
          </a>
        </div>
      </div>
    );
  }

  const isAnyPip = isPiPActive || isFloatingPiP;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const effectiveFullscreen = isFullscreen || isPseudoFullscreen;

  // 4. Unified Custom Branded Platform Video Player for Direct URLs, Catbox, Firebase Media & Server Uploads
  return (
    <div
      ref={containerRef}
      data-video-player="true"
      data-player-theme={isLightMode ? 'light' : 'dark'}
      className={`relative w-full h-full overflow-hidden flex items-center justify-center select-none ${
        isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'
      }`}
      dir="rtl"
    >
      {/* Inline placeholder while Floating PiP fallback is active */}
      {isFloatingPiP && (
        <div
          className={`w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 border ${
            isLightMode
              ? 'bg-slate-50 border-blue-200'
              : 'bg-[#080c17] border-blue-500/30'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
              isLightMode
                ? 'bg-blue-50 border-blue-200'
                : 'bg-blue-600/20 border-blue-500/40'
            }`}
          >
            <PictureInPicture2 className={`w-6 h-6 ${isLightMode ? 'text-blue-600' : 'text-blue-400'}`} />
          </div>
          <p className={`font-black text-sm ${isLightMode ? 'text-slate-900' : 'text-white'}`}>
            الفيديو يعمل في النافذة العائمة (PiP)
          </p>
          <button
            type="button"
            onClick={() => setIsFloatingPiP(false)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer shadow-lg"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>إعادة الفيديو للحجم الطبيعي</span>
          </button>
        </div>
      )}

      {/* Main Custom Platform Player Container */}
      <div
        ref={playerWrapperRef}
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
        style={
          isFloatingPiP && floatingWinPos
            ? { left: `${floatingWinPos.x}px`, top: `${floatingWinPos.y}px`, right: 'auto', bottom: 'auto' }
            : undefined
        }
        className={
          isFloatingPiP
            ? `fixed bottom-4 left-3 z-[9999] w-72 sm:w-96 max-w-[calc(100vw-24px)] rounded-2xl overflow-hidden shadow-2xl border flex flex-col select-none ${
                isLightMode ? 'border-blue-300 bg-white' : 'border-blue-500/60 bg-[#060911]'
              }`
            : isPseudoFullscreen
            ? `fixed inset-0 z-[99999] w-screen h-[100dvh] ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden select-none group`
            : `relative w-full h-full ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden select-none group`
        }
      >
        {/* Draggable Floating PiP Header Bar */}
        {isFloatingPiP && (
          <div
            onPointerDown={startDraggingFloatingWin}
            className={`flex items-center justify-between px-3 py-2 border-b cursor-grab active:cursor-grabbing touch-none ${
              isLightMode
                ? 'bg-slate-50 border-slate-200 text-slate-900'
                : 'bg-[#0c1324] border-white/10 text-white'
            }`}
            title="اسحب لتحريك النافذة العائمة في أي مكان"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Move className={`w-3.5 h-3.5 shrink-0 ${isLightMode ? 'text-blue-600' : 'text-sky-400'}`} />
              <BrandLogo customLogoUrl={logoUrl} size="xs" />
              <span className="text-[11px] font-bold truncate">{title || 'منصة أقسام رعد'}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setIsFloatingPiP(false)}
                className={`p-1 rounded-lg transition cursor-pointer ${
                  isLightMode
                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
                title="العودة للحجم الطبيعي"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    internalVideoRef.current?.pause();
                  } catch {}
                  setIsFloatingPiP(false);
                }}
                className={`p-1 rounded-lg transition cursor-pointer ${
                  isLightMode
                    ? 'bg-rose-100 hover:bg-rose-600 text-rose-700 hover:text-white'
                    : 'bg-rose-600/30 hover:bg-rose-600 text-rose-200 hover:text-white'
                }`}
                title="إغلاق"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Video Frame Container */}
        <div
          className={
            isFloatingPiP
              ? `relative aspect-video w-full ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden flex items-center justify-center`
              : `relative w-full h-full ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'} overflow-hidden flex items-center justify-center`
          }
        >
          {!hasError && (
            <video
              ref={setCombinedVideoRef}
              key={`vid-${effectiveSource}-${reloadKey}`}
              src={isCurrentHls ? undefined : effectiveSource}
              controls={false}
              controlsList="nodownload"
              onContextMenu={(e) => e.preventDefault()}
              preload="metadata"
              playsInline
              autoPlay={false}
              onLoadedMetadata={() => {
                const v = internalVideoRef.current;
                setHasLoadedMetadata(true);
                setHasError(false);
                if (v) {
                  if (v.duration && isFinite(v.duration)) {
                    setDuration(v.duration);
                  }
                  v.playbackRate = playbackRate;
                  v.muted = isMuted;
                  v.volume = Math.max(0, Math.min(1, volume / 100));
                }
                const count = applyHtmlVideoCaptions(v, captionsEnabled);
                setTextTrackCount(count);
                if (pendingNativePipRef.current) {
                  pendingNativePipRef.current = false;
                  if (v && v.requestPictureInPicture) {
                    v.requestPictureInPicture()
                      .then(() => setIsPiPActive(true))
                      .catch(() => setIsFloatingPiP(true));
                  }
                }
              }}
              onDurationChange={() => {
                const v = internalVideoRef.current;
                if (v && v.duration && isFinite(v.duration)) {
                  setDuration(v.duration);
                }
              }}
              onTimeUpdate={() => {
                const v = internalVideoRef.current;
                if (v) {
                  setCurrentTime(v.currentTime || 0);
                  if (v.duration && isFinite(v.duration)) {
                    setDuration(v.duration);
                  }
                }
              }}
              onPlay={() => {
                setIsPlaying(true);
                setIsEnded(false);
                setHasStartedOnce(true);
                setIsBuffering(false);
                scheduleHideControls();
              }}
              onPlaying={() => {
                setIsPlaying(true);
                setIsBuffering(false);
              }}
              onPause={() => {
                setIsPlaying(false);
                setControlsVisible(true);
              }}
              onWaiting={() => {
                setIsBuffering(true);
              }}
              onCanPlay={() => {
                setHasLoadedMetadata(true);
                setIsBuffering(false);
              }}
              onVolumeChange={() => {
                const v = internalVideoRef.current;
                if (v) {
                  setIsMuted(v.muted || v.volume === 0);
                  setVolume(Math.round(v.volume * 100));
                }
              }}
              onRateChange={() => {
                const v = internalVideoRef.current;
                if (v) setPlaybackRate(v.playbackRate);
              }}
              onEnded={() => {
                setIsPlaying(false);
                setIsBuffering(false);
                setIsEnded(true);
                setControlsVisible(true);
                if (onEnded) onEnded();
              }}
              onError={() => {
                triggerPlaybackErrorRecovery();
              }}
              className={
                isFloatingPiP
                  ? `w-full h-full object-contain ${isLightMode ? 'bg-[#eef3f9]' : 'bg-[#060911]'}`
                  : className
              }
            >
              متصفحك لا يدعم تشغيل هذا الفيديو.
            </video>
          )}

          {/* Platform Watermark */}
          {!isFloatingPiP && watermarkContent}

          {/* Movable Quick PiP Pill (available ONLY for non-YouTube videos) */}
          {!hasError && !isFloatingPiP && (
            <div
              onPointerDown={startDraggingPipButton}
              onClick={(e) => e.stopPropagation()}
              style={
                pipBtnPos
                  ? { left: `${pipBtnPos.left}px`, top: `${pipBtnPos.top}px`, right: 'auto' }
                  : undefined
              }
              className={`absolute ${pipBtnPos ? '' : 'top-3 right-3'} z-30 flex items-center gap-1 p-1 rounded-xl border shadow-lg cursor-grab active:cursor-grabbing touch-none select-none ${
                isLightMode
                  ? 'bg-white/95 border-slate-200'
                  : 'bg-[#0a0f1c]/90 border-white/15'
              }`}
              title="اسحب لتحريك زر PiP في أي مكان على الشاشة"
            >
              <span className={`px-1 ${isLightMode ? 'text-slate-500' : 'text-slate-400'}`} aria-hidden="true">
                <Move className="w-3 h-3" />
              </span>
              <button
                type="button"
                onClick={handleTogglePiP}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                  isAnyPip
                    ? 'bg-amber-500 text-slate-950 border-amber-300 shadow shadow-amber-500/30'
                    : isLightMode
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-400/35'
                }`}
                title={
                  isAnyPip
                    ? 'الخروج من النافذة العائمة (PiP)'
                    : 'تشغيل في نافذة عائمة تبقى ظاهرة حتى لو دخلت موقعاً آخر (PiP) — اسحب للتحريك'
                }
              >
                <PictureInPicture2
                  className={`w-3.5 h-3.5 ${
                    isAnyPip
                      ? 'text-slate-950'
                      : isLightMode
                      ? 'text-amber-700'
                      : 'text-amber-300'
                  }`}
                />
                <span>PiP</span>
              </button>
            </div>
          )}

          {/* Click & Touch Overlay Shield */}
          {!hasError && (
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
          )}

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
              {!isFloatingPiP && (
                <div
                  className={`pointer-events-none absolute inset-4 rounded-2xl border ${
                    isLightMode ? 'border-slate-300/75' : 'border-white/[0.06]'
                  }`}
                />
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                className={`relative w-18 h-18 sm:w-22 sm:h-22 rounded-full flex items-center justify-center transition cursor-pointer ${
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

              {!isFloatingPiP && (
                <div className="mt-4 max-w-lg space-y-1.5 px-3 relative z-10">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-bold ${
                      isLightMode
                        ? 'bg-white/95 border-amber-300 text-amber-800 shadow-sm'
                        : 'bg-white/[0.07] border-white/15 text-amber-300'
                    }`}
                  >
                    <BrandLogo customLogoUrl={logoUrl} size="xs" />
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
              )}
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

          {/* Quiet Blue Recovery Overlay (zero yellow error screen) */}
          {hasError && (
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 z-30 ${
                isLightMode ? 'bg-slate-50/95' : 'bg-[#070B14]/95'
              }`}
            >
              <div className="max-w-sm space-y-3 flex flex-col items-center">
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                  isLightMode
                    ? 'bg-blue-50 border-blue-200 text-blue-600'
                    : 'bg-[#0F1B33] border-[#1E3A5F] text-[#38BDF8]'
                }`}>
                  <RefreshCw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className={`font-bold text-sm ${isLightMode ? 'text-slate-900' : 'text-white'}`}>جاري إعادة تهيئة تشغيل الفيديو</h4>
                  <p className={`text-xs mt-1 ${isLightMode ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
                    اضغط أدناه لإعادة تحميل الدرس مباشرة
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  {isExternalHttp ? (
                    <>
                      <button
                        type="button"
                        onClick={handleRetryViaProxy}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-bold transition cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>تشغيل عبر الخادم</span>
                      </button>
                      {cleanUrl.startsWith('https://') && !isDirectBrokenSslHost(cleanUrl) && (
                        <button
                          type="button"
                          onClick={handleRetryDirect}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>تشغيل مباشر</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRetryDirect}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة تحميل الفيديو</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Corner badge while controls are auto-hidden */}
          {isPlaying && !controlsVisible && !isFloatingPiP && !hasError && (
            <div
              className={`pointer-events-none absolute bottom-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold ${
                isLightMode
                  ? 'bg-white/95 border-slate-200 text-slate-900 shadow-md'
                  : 'bg-[#090d17]/85 border-white/12 text-amber-300 shadow'
              }`}
            >
              <BrandLogo customLogoUrl={logoUrl} size="xs" />
              <span>أقسام رعد</span>
            </div>
          )}

          {/* Luxury Floating Dock Control Bar */}
          {!hasError && (
            <div
              data-video-controls-bar="true"
              onClick={(e) => e.stopPropagation()}
              className={`absolute inset-x-0 bottom-0 z-30 pt-7 pb-2 px-2 sm:pb-3 sm:px-3 transition-opacity duration-200 ${
                isLightMode
                  ? 'bg-gradient-to-t from-slate-200/85 via-slate-100/35 to-transparent'
                  : 'bg-gradient-to-t from-black/85 via-black/35 to-transparent'
              } ${controlsVisible || !isPlaying || isFloatingPiP ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            >
              <div
                className={`rounded-2xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 space-y-1.5 ${
                  isLightMode
                    ? 'bg-white/95 border-slate-200 shadow-[0_10px_28px_rgba(15,23,42,0.14)] backdrop-blur-md'
                    : 'bg-[#0a0f1c]/92 border-white/14 shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
                }`}
              >
                {/* Precision Gradient Seek Slider */}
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
                    onChange={(e) => safeSeek(Number(e.target.value))}
                    aria-label="شريط تقديم الفيديو"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-none"
                  />
                </div>

                {/* Control Buttons Row */}
                <div className={`flex items-center justify-between gap-1 sm:gap-2 ${isLightMode ? 'text-slate-900' : 'text-white'}`}>
                  {/* Right side (RTL): Play, Skip ±10s, Time, Brand Badge */}
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="p-1.5 sm:p-2 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 hover:from-blue-400 hover:to-indigo-500 text-white transition cursor-pointer shadow-md shadow-blue-600/30 shrink-0"
                      title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />}
                    </button>

                    {!isFloatingPiP && (
                      <>
                        <button
                          type="button"
                          onClick={() => safeSeek(currentTime - 10)}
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
                          onClick={() => safeSeek(currentTime + 10)}
                          className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                            isLightMode
                              ? 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800'
                              : 'bg-white/[0.08] hover:bg-white/[0.16] text-slate-200'
                          }`}
                          title="تقديم 10 ثواني"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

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
                      className={`hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                        isLightMode
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-white/[0.06] border-white/10 text-amber-300'
                      }`}
                    >
                      <BrandLogo customLogoUrl={logoUrl} size="xs" />
                      <span>أقسام رعد</span>
                    </span>
                  </div>

                  {/* Left side (RTL): Volume, CC Captions, Speed, PiP, Fullscreen */}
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

                    {!isFloatingPiP && (
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        className={`hidden md:block w-14 cursor-pointer h-1 ${isLightMode ? 'accent-blue-600' : 'accent-sky-400'}`}
                        aria-label="مستوى الصوت"
                      />
                    )}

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
                      title={
                        captionsEnabled
                          ? textTrackCount > 0
                            ? 'إلغاء الكابشن / الترجمة (C)'
                            : 'تم تفعيل وضع الكابشن (لا توجد ترجمة مدمجة في هذا الملف)'
                          : 'تشغيل الكابشن / الترجمة (C)'
                      }
                    >
                      <Captions className="w-3.5 h-3.5" />
                      <span>CC</span>
                    </button>

                    {!isFloatingPiP && (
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
                    )}

                    <button
                      type="button"
                      onClick={handleTogglePiP}
                      className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl border text-[10px] sm:text-[11px] font-bold transition cursor-pointer ${
                        isAnyPip
                          ? 'bg-amber-500 text-slate-950 border-amber-300 shadow shadow-amber-500/30'
                          : isLightMode
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-400/35'
                      }`}
                      title={
                        isAnyPip
                          ? 'إعادة الفيديو للوضع الطبيعي'
                          : 'تشغيل في نافذة عائمة تبقى معك حتى لو دخلت موقعاً آخر (PiP)'
                      }
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                      <span>PiP</span>
                    </button>

                    {!isFloatingPiP && (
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
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
