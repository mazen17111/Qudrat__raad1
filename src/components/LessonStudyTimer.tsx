import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Timer,
  Clock,
  Volume2,
  VolumeX,
  CheckCircle2,
  Plus,
  Minus,
} from 'lucide-react';

interface LessonStudyTimerProps {
  videoId: string;
  isDarkMode: boolean;
  primaryColor?: string;
  accentColor?: string;
}

type TimerMode = 'countdown' | 'stopwatch';

interface PersistedTimerState {
  mode: TimerMode;
  selectedMinutes: number;
  endTimestampMs: number | null;
  pausedSecondsLeft: number;
  startTimestampMs: number | null;
  pausedElapsedSeconds: number;
  isRunning: boolean;
  isCompleted: boolean;
  soundEnabled: boolean;
}

const TIMER_STORAGE_KEY = 'raad_lesson_study_timer_v1';
const PRESET_MINUTES = [5, 15, 25, 45, 60];

let memoryFallbackState: PersistedTimerState | null = null;

function getDefaultTimerState(): PersistedTimerState {
  return {
    mode: 'countdown',
    selectedMinutes: 25,
    endTimestampMs: null,
    pausedSecondsLeft: 25 * 60,
    startTimestampMs: null,
    pausedElapsedSeconds: 0,
    isRunning: false,
    isCompleted: false,
    soundEnabled: true,
  };
}

function loadTimerState(): PersistedTimerState {
  try {
    const raw = window.sessionStorage.getItem(TIMER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
      const selectedMinutes =
        typeof parsed.selectedMinutes === 'number' && parsed.selectedMinutes >= 1 && parsed.selectedMinutes <= 180
          ? Math.round(parsed.selectedMinutes)
          : 25;
      const mode: TimerMode = parsed.mode === 'stopwatch' ? 'stopwatch' : 'countdown';
      const state: PersistedTimerState = {
        mode,
        selectedMinutes,
        endTimestampMs: typeof parsed.endTimestampMs === 'number' ? parsed.endTimestampMs : null,
        pausedSecondsLeft:
          typeof parsed.pausedSecondsLeft === 'number' ? Math.max(0, parsed.pausedSecondsLeft) : selectedMinutes * 60,
        startTimestampMs: typeof parsed.startTimestampMs === 'number' ? parsed.startTimestampMs : null,
        pausedElapsedSeconds:
          typeof parsed.pausedElapsedSeconds === 'number' ? Math.max(0, parsed.pausedElapsedSeconds) : 0,
        isRunning: Boolean(parsed.isRunning),
        isCompleted: Boolean(parsed.isCompleted),
        soundEnabled: parsed.soundEnabled !== false,
      };
      memoryFallbackState = state;
      return state;
    }
  } catch {
    // Ignore sessionStorage read errors
  }
  return memoryFallbackState ? { ...memoryFallbackState } : getDefaultTimerState();
}

function saveTimerState(state: PersistedTimerState): void {
  memoryFallbackState = state;
  try {
    window.sessionStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore sessionStorage write errors
  }
}

function computeDisplaySeconds(state: PersistedTimerState, nowMs: number = Date.now()): {
  secondsLeft: number;
  elapsedSeconds: number;
  expiredNow: boolean;
} {
  if (state.mode === 'countdown') {
    if (state.isRunning && state.endTimestampMs !== null) {
      const remaining = Math.ceil((state.endTimestampMs - nowMs) / 1000);
      if (remaining <= 0) {
        return { secondsLeft: 0, elapsedSeconds: state.pausedElapsedSeconds, expiredNow: true };
      }
      return { secondsLeft: remaining, elapsedSeconds: state.pausedElapsedSeconds, expiredNow: false };
    }
    return { secondsLeft: state.pausedSecondsLeft, elapsedSeconds: state.pausedElapsedSeconds, expiredNow: false };
  }

  if (state.isRunning && state.startTimestampMs !== null) {
    const elapsed = Math.max(0, Math.floor((nowMs - state.startTimestampMs) / 1000));
    return { secondsLeft: state.pausedSecondsLeft, elapsedSeconds: elapsed, expiredNow: false };
  }

  return { secondsLeft: state.pausedSecondsLeft, elapsedSeconds: state.pausedElapsedSeconds, expiredNow: false };
}

export const LessonStudyTimer: React.FC<LessonStudyTimerProps> = ({
  isDarkMode,
  primaryColor = '#2563eb',
  accentColor = '#38bdf8',
}) => {
  const [timerState, setTimerState] = useState<PersistedTimerState>(() => {
    const loaded = loadTimerState();
    const { expiredNow } = computeDisplaySeconds(loaded);
    if (expiredNow) {
      const completedState: PersistedTimerState = {
        ...loaded,
        isRunning: false,
        isCompleted: true,
        endTimestampMs: null,
        pausedSecondsLeft: 0,
      };
      saveTimerState(completedState);
      return completedState;
    }
    return loaded;
  });

  const [customInput, setCustomInput] = useState<string>(() => String(timerState.selectedMinutes));
  const [, setTick] = useState<number>(0);

  const intervalRef = useRef<number | null>(null);

  const playCompletionChime = useCallback((enabled: boolean) => {
    if (!enabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.48);
      });
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 1500);
    } catch {
      // Ignore Web Audio errors if blocked by browser autoplay policy
    }
  }, []);

  const updateAndPersist = useCallback(
    (updater: (prev: PersistedTimerState) => PersistedTimerState) => {
      setTimerState((prev) => {
        const next = updater(prev);
        saveTimerState(next);
        return next;
      });
    },
    []
  );

  // Sync interval based on real timestamps (never drifts and survives exam/navigation unmounts)
  useEffect(() => {
    if (!timerState.isRunning) {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = window.setInterval(() => {
      const now = Date.now();
      if (timerState.mode === 'countdown' && timerState.endTimestampMs !== null) {
        const remaining = Math.ceil((timerState.endTimestampMs - now) / 1000);
        if (remaining <= 0) {
          updateAndPersist((prev) => {
            if (!prev.isRunning) return prev;
            return {
              ...prev,
              isRunning: false,
              isCompleted: true,
              endTimestampMs: null,
              pausedSecondsLeft: 0,
            };
          });
          playCompletionChime(timerState.soundEnabled);
          return;
        }
      }
      setTick((t) => (t + 1) % 100000);
    }, 250);

    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [
    timerState.isRunning,
    timerState.mode,
    timerState.endTimestampMs,
    timerState.soundEnabled,
    updateAndPersist,
    playCompletionChime,
  ]);

  const handleModeSwitch = (nextMode: TimerMode) => {
    if (nextMode === timerState.mode) return;
    updateAndPersist((prev) => ({
      ...prev,
      mode: nextMode,
      isRunning: false,
      isCompleted: false,
      endTimestampMs: null,
      startTimestampMs: null,
      pausedSecondsLeft: nextMode === 'countdown' ? prev.selectedMinutes * 60 : prev.pausedSecondsLeft,
      pausedElapsedSeconds: nextMode === 'stopwatch' ? 0 : prev.pausedElapsedSeconds,
    }));
  };

  const applyMinutes = (mins: number) => {
    const clamped = Math.max(1, Math.min(180, Math.round(mins)));
    setCustomInput(String(clamped));
    updateAndPersist((prev) => ({
      ...prev,
      mode: 'countdown',
      selectedMinutes: clamped,
      isRunning: false,
      isCompleted: false,
      endTimestampMs: null,
      startTimestampMs: null,
      pausedSecondsLeft: clamped * 60,
    }));
  };

  const handleCustomInputChange = (val: string) => {
    const digitsOnly = val.replace(/[^\d]/g, '').slice(0, 3);
    setCustomInput(digitsOnly);
    const parsed = parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 180) {
      updateAndPersist((prev) => ({
        ...prev,
        selectedMinutes: parsed,
        isRunning: false,
        isCompleted: false,
        endTimestampMs: null,
        pausedSecondsLeft: parsed * 60,
      }));
    }
  };

  const handleCustomInputBlur = () => {
    const parsed = parseInt(customInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      applyMinutes(timerState.selectedMinutes);
    } else {
      applyMinutes(parsed);
    }
  };

  const handleToggleRun = () => {
    const now = Date.now();
    updateAndPersist((prev) => {
      if (prev.isRunning) {
        // Pause cleanly and snapshot exact remaining/elapsed seconds
        const { secondsLeft: snapLeft, elapsedSeconds: snapElapsed } = computeDisplaySeconds(prev, now);
        return {
          ...prev,
          isRunning: false,
          endTimestampMs: null,
          startTimestampMs: null,
          pausedSecondsLeft: prev.mode === 'countdown' ? snapLeft : prev.pausedSecondsLeft,
          pausedElapsedSeconds: prev.mode === 'stopwatch' ? snapElapsed : prev.pausedElapsedSeconds,
        };
      }

      if (prev.mode === 'countdown') {
        const startSeconds = prev.pausedSecondsLeft <= 0 ? prev.selectedMinutes * 60 : prev.pausedSecondsLeft;
        return {
          ...prev,
          isRunning: true,
          isCompleted: false,
          pausedSecondsLeft: startSeconds,
          endTimestampMs: now + startSeconds * 1000,
          startTimestampMs: null,
        };
      }

      // Stopwatch mode
      return {
        ...prev,
        isRunning: true,
        isCompleted: false,
        startTimestampMs: now - prev.pausedElapsedSeconds * 1000,
        endTimestampMs: null,
      };
    });
  };

  const handleReset = () => {
    updateAndPersist((prev) => ({
      ...prev,
      isRunning: false,
      isCompleted: false,
      endTimestampMs: null,
      startTimestampMs: null,
      pausedSecondsLeft: prev.mode === 'countdown' ? prev.selectedMinutes * 60 : prev.pausedSecondsLeft,
      pausedElapsedSeconds: prev.mode === 'stopwatch' ? 0 : prev.pausedElapsedSeconds,
    }));
  };

  const setSoundEnabled = (updater: (prev: boolean) => boolean) => {
    updateAndPersist((prev) => ({
      ...prev,
      soundEnabled: updater(prev.soundEnabled),
    }));
  };

  // Format MM:SS or HH:MM:SS cleanly
  const formatTime = (totalSec: number) => {
    const safe = Math.max(0, totalSec);
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hrs > 0) {
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  };

  const { mode, selectedMinutes, isRunning, isCompleted, soundEnabled } = timerState;
  const { secondsLeft, elapsedSeconds } = computeDisplaySeconds(timerState);

  const displayedTime =
    mode === 'countdown' ? formatTime(secondsLeft) : formatTime(elapsedSeconds);

  // Compact SVG ring math
  const radius = 10;
  const circumference = 2 * Math.PI * radius;
  const totalCountdownSeconds = Math.max(1, selectedMinutes * 60);

  const progressRatio =
    mode === 'countdown'
      ? Math.max(0, Math.min(1, secondsLeft / totalCountdownSeconds))
      : ((elapsedSeconds % 60) / 60) || (elapsedSeconds > 0 && elapsedSeconds % 60 === 0 ? 1 : 0);

  const strokeDashoffset = circumference * (1 - progressRatio);
  const isLowTime = mode === 'countdown' && isRunning && secondsLeft > 0 && secondsLeft <= 60;

  const hasStarted =
    mode === 'countdown'
      ? secondsLeft < totalCountdownSeconds && secondsLeft > 0
      : elapsedSeconds > 0;

  return (
    <div className="my-0">
      <div
        className="raad-surface-sub raad-border-soft w-full rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
      >
        {/* Start: Progress Ring + Live Time + Mode Switch */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <div
              data-keep-circle="true"
              className="relative w-7 h-7 shrink-0 flex items-center justify-center"
              title="مؤقت المذاكرة"
            >
              <svg
                className="w-7 h-7 -rotate-90"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r={radius}
                  fill="none"
                  stroke={isDarkMode ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.12)'}
                  strokeWidth="2.5"
                />
                <circle
                  cx="12"
                  cy="12"
                  r={radius}
                  fill="none"
                  stroke={isCompleted ? '#10b981' : isLowTime ? '#f59e0b' : 'var(--raad-theme-accent, #38bdf8)'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{
                    transition: 'stroke-dashoffset 0.35s linear, stroke 0.25s ease',
                  }}
                />
              </svg>
              <Timer
                className={`w-3 h-3 absolute ${isCompleted ? 'text-emerald-400' : 'raad-theme-accent-text'}`}
              />
            </div>

            <div className="flex items-center gap-2">
              <span
                dir="ltr"
                className={`font-mono tabular-nums text-sm sm:text-[15px] font-bold tracking-tight leading-none ${
                  isCompleted
                    ? 'text-emerald-400'
                    : isLowTime
                    ? 'text-amber-400'
                    : isDarkMode
                    ? 'text-white'
                    : 'text-slate-950'
                }`}
              >
                {displayedTime}
              </span>
              {isCompleted && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>انتهى الوقت</span>
                </span>
              )}
            </div>
          </div>

          {/* Mode Toggle */}
          <div
            className="raad-surface raad-border-soft inline-flex p-0.5 rounded-lg border"
          >
            <button
              type="button"
              onClick={() => handleModeSwitch('countdown')}
              data-preserve-colors={mode === 'countdown' ? 'true' : undefined}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                mode === 'countdown'
                  ? 'raad-theme-btn border border-transparent'
                  : isDarkMode
                  ? 'text-[#CBD5E1] hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Timer className="w-3 h-3 shrink-0" />
              <span>تنازلي</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('stopwatch')}
              data-preserve-colors={mode === 'stopwatch' ? 'true' : undefined}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                mode === 'stopwatch'
                  ? 'raad-theme-btn border border-transparent'
                  : isDarkMode
                  ? 'text-[#CBD5E1] hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span>تصاعدي</span>
            </button>
          </div>
        </div>

        {/* End: Quick Presets + Custom Minutes + Action Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {mode === 'countdown' && (
            <div className="flex items-center gap-1.5">
              <div className="hidden md:flex items-center gap-1">
                {PRESET_MINUTES.map((mins) => {
                  const isActivePreset = selectedMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => applyMinutes(mins)}
                      data-preserve-colors={isActivePreset ? 'true' : undefined}
                      className={`h-7 px-2 rounded-md text-[11px] font-bold border transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                        isActivePreset
                          ? 'raad-theme-chip-active'
                          : 'raad-surface raad-border-soft raad-text-muted raad-theme-border-hover'
                      }`}
                    >
                      {mins}د
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyMinutes(selectedMinutes - 1)}
                  disabled={selectedMinutes <= 1}
                  aria-label="إنقاص دقيقة"
                  className="raad-surface raad-border-soft raad-theme-border-hover w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={customInput}
                  onChange={(e) => handleCustomInputChange(e.target.value)}
                  onBlur={handleCustomInputBlur}
                  aria-label="عدد الدقائق المخصص"
                  className="raad-surface raad-border-soft raad-theme-focus w-10 h-7 text-center font-mono tabular-nums text-xs font-bold rounded-md border outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => applyMinutes(selectedMinutes + 1)}
                  disabled={selectedMinutes >= 180}
                  aria-label="زيادة دقيقة"
                  className="raad-surface raad-border-soft raad-theme-border-hover w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <span className="raad-text-muted text-[11px] font-semibold px-0.5">د</span>
              </div>
            </div>
          )}

          {/* Start / Pause */}
          <button
            type="button"
            onClick={handleToggleRun}
            data-preserve-colors="true"
            className="raad-theme-btn h-7 px-3 rounded-lg border font-bold text-[11px] transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <>
                <Pause className="w-3 h-3 shrink-0" />
                <span>إيقاف</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 shrink-0" />
                <span>
                  {mode === 'countdown' && secondsLeft === 0
                    ? 'مجدداً'
                    : hasStarted
                    ? 'استئناف'
                    : 'بدء'}
                </span>
              </>
            )}
          </button>

          {/* Reset */}
          <button
            type="button"
            onClick={handleReset}
            aria-label="إعادة ضبط المؤقت"
            title="إعادة ضبط المؤقت"
            className="raad-surface raad-border-soft raad-theme-border-hover w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
            aria-label={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
            className="raad-surface raad-border-soft raad-theme-border-hover w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 opacity-65" />}
          </button>
        </div>
      </div>
    </div>
  );
};
