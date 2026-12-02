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

  // Circular SVG ring math
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const totalCountdownSeconds = Math.max(1, selectedMinutes * 60);

  const progressRatio =
    mode === 'countdown'
      ? Math.max(0, Math.min(1, secondsLeft / totalCountdownSeconds))
      : ((elapsedSeconds % 60) / 60) || (elapsedSeconds > 0 && elapsedSeconds % 60 === 0 ? 1 : 0);

  const strokeDashoffset = circumference * (1 - progressRatio);
  const isLowTime = mode === 'countdown' && isRunning && secondsLeft > 0 && secondsLeft <= 60;

  const ringColor = isCompleted
    ? '#10b981'
    : isLowTime
    ? '#f59e0b'
    : primaryColor;

  const hasStarted =
    mode === 'countdown'
      ? secondsLeft < totalCountdownSeconds && secondsLeft > 0
      : elapsedSeconds > 0;

  const statusText = isCompleted
    ? 'انتهى الوقت!'
    : isRunning
    ? mode === 'countdown'
      ? 'العد التنازلي يعمل'
      : 'يحسب من البداية'
    : hasStarted
    ? 'متوقف مؤقتاً'
    : mode === 'countdown'
    ? 'جاهز للبدء'
    : 'ابدأ من الصفر';

  return (
    <div className="my-2.5 flex justify-center">
      <div
        className={`w-full max-w-2xl rounded-3xl border shadow-md relative overflow-hidden transition-colors ${
          isDarkMode
            ? 'bg-slate-900/90 border-slate-700/80 shadow-black/30'
            : 'bg-gradient-to-br from-white via-slate-50/70 to-white border-slate-200 shadow-slate-200/70'
        }`}
      >
        {/* Decorative subtle transparent corner line-art */}
        <div
          data-transparent-overlay="true"
          className="pointer-events-none select-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 220 180"
            fill="none"
            className={`absolute -left-6 -bottom-6 w-36 h-28 ${
              isDarkMode ? 'text-white opacity-[0.045]' : 'text-slate-900 opacity-[0.045]'
            }`}
          >
            <circle cx="95" cy="95" r="68" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="95" cy="95" r="46" stroke="currentColor" strokeWidth="1.25" />
            <path d="M95 55V95L122 110" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M95 20V28M95 162V170M20 95H28M162 95H170" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>

        <div className="relative z-10 p-3 sm:p-3.5 space-y-2.5">
          {/* Header Row + Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-2">
                <div
                  data-keep-circle="true"
                  data-preserve-colors="true"
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                  style={{
                    backgroundColor: primaryColor,
                  }}
                >
                  <Timer className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3
                    className={`text-xs sm:text-sm font-black leading-tight ${
                      isDarkMode ? 'text-white' : 'text-slate-950'
                    }`}
                  >
                    مؤقت التركيز والمذاكرة
                  </h3>
                  <p
                    className={`text-[10px] font-bold leading-tight ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    {mode === 'countdown'
                      ? 'حدد مدة الجلسة واضغط بدء'
                      : 'مؤقت تصاعدي يبدأ من 00:00'}
                  </p>
                </div>
              </div>

              {/* Sound toggle on mobile header */}
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                data-keep-circle="true"
                title={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
                aria-label={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
                className={`sm:hidden w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Segmented Mode Toggle + Desktop Sound Toggle */}
            <div className="flex items-center gap-1.5">
              <div
                className={`flex-1 sm:flex-none grid grid-cols-2 p-0.5 rounded-xl border ${
                  isDarkMode
                    ? 'bg-slate-950/80 border-slate-800'
                    : 'bg-slate-100 border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleModeSwitch('countdown')}
                  data-preserve-colors={mode === 'countdown' ? 'true' : undefined}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                    mode === 'countdown'
                      ? 'text-white shadow-sm'
                      : isDarkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                  style={mode === 'countdown' ? { backgroundColor: primaryColor } : undefined}
                >
                  <Timer className="w-3 h-3 shrink-0" />
                  <span>تحديد وقت</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('stopwatch')}
                  data-preserve-colors={mode === 'stopwatch' ? 'true' : undefined}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                    mode === 'stopwatch'
                      ? 'text-white shadow-sm'
                      : isDarkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                  style={mode === 'stopwatch' ? { backgroundColor: primaryColor } : undefined}
                >
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>من البداية</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                data-keep-circle="true"
                title={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
                aria-label={soundEnabled ? 'كتم صوت التنبيه' : 'تفعيل صوت التنبيه'}
                className={`hidden sm:flex w-8 h-8 rounded-full border items-center justify-center transition shrink-0 cursor-pointer ${
                  isDarkMode
                    ? 'bg-slate-800/90 border-slate-700 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Main Timer Body: Compact Circular Dial + Controls */}
          <div className="flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4">
            {/* Circular Progress Ring */}
            <div
              data-keep-circle="true"
              className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 flex items-center justify-center"
            >
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 120 120"
                aria-hidden="true"
              >
                {/* Background Ring Track */}
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={isDarkMode ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)'}
                  strokeWidth="8"
                />
                {/* Subtle Dashed Inner Ring */}
                <circle
                  cx="60"
                  cy="60"
                  r={radius - 9}
                  fill="none"
                  stroke={isDarkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.07)'}
                  strokeWidth="1"
                  strokeDasharray="2 5"
                />
                {/* Active Progress Arc */}
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  style={{
                    transition: 'stroke-dashoffset 0.35s linear, stroke 0.25s ease',
                  }}
                />
              </svg>

              {/* Center Readout */}
              <div
                data-transparent-overlay="true"
                className="absolute inset-0 flex flex-col items-center justify-center text-center px-1.5"
              >
                <span
                  dir="ltr"
                  className={`font-mono tabular-nums text-xl sm:text-2xl font-black tracking-tight leading-none ${
                    isCompleted
                      ? 'text-emerald-500'
                      : isDarkMode
                      ? 'text-white'
                      : 'text-slate-950'
                  }`}
                >
                  {displayedTime}
                </span>
                <span
                  className={`mt-1 text-[9px] font-black leading-none ${
                    isCompleted
                      ? 'text-emerald-500'
                      : isRunning
                      ? isDarkMode
                        ? 'text-slate-300'
                        : 'text-slate-700'
                      : isDarkMode
                      ? 'text-slate-400'
                      : 'text-slate-600'
                  }`}
                >
                  {statusText}
                </span>
              </div>
            </div>

            {/* Right / Bottom Controls Area */}
            <div className="flex-1 w-full space-y-2">
              {mode === 'countdown' ? (
                <div className="space-y-2">
                  {/* Preset Minute Pills */}
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    {PRESET_MINUTES.map((mins) => {
                      const isActivePreset = selectedMinutes === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => applyMinutes(mins)}
                          data-preserve-colors={isActivePreset ? 'true' : undefined}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition cursor-pointer tabular-nums ${
                            isActivePreset
                              ? 'text-white border-transparent shadow-sm'
                              : isDarkMode
                              ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400 hover:text-slate-950'
                          }`}
                          style={
                            isActivePreset
                              ? { backgroundColor: primaryColor, borderColor: accentColor }
                              : undefined
                          }
                        >
                          {mins} د
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Minutes Input + Stepper */}
                  <div
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-2xl border ${
                      isDarkMode
                        ? 'bg-slate-950/60 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-bold whitespace-nowrap ${
                        isDarkMode ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      تخصيص الدقائق:
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => applyMinutes(selectedMinutes - 1)}
                        disabled={selectedMinutes <= 1}
                        aria-label="إنقاص دقيقة"
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
                          isDarkMode
                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                        }`}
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
                        className={`w-12 h-7 text-center font-mono tabular-nums text-xs font-black rounded-lg border outline-none transition ${
                          isDarkMode
                            ? 'bg-slate-900 border-slate-700 text-white focus:border-slate-500'
                            : 'bg-white border-slate-300 text-slate-950 focus:border-slate-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => applyMinutes(selectedMinutes + 1)}
                        disabled={selectedMinutes >= 180}
                        aria-label="زيادة دقيقة"
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
                          isDarkMode
                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span
                        className={`text-[10px] font-bold ${
                          isDarkMode ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        دقيقة
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className={`px-3 py-2 rounded-xl border text-[11px] leading-relaxed font-bold ${
                    isDarkMode
                      ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  يحسب الوقت الفعلي المنقضي منذ بداية الجلسة لقياس سرعة استيعابك.
                </div>
              )}

              {/* Completion Inline Banner */}
              {isCompleted && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-black ${
                    isDarkMode
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                  <span>أحسنت! أتممت مدة الجلسة المحددة بنجاح.</span>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleRun}
                  data-preserve-colors="true"
                  className="flex-1 py-2 px-3.5 rounded-xl text-white font-black text-xs shadow-sm hover:brightness-110 active:scale-[0.99] transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: primaryColor }}
                >
                  {isRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5 shrink-0" />
                      <span>إيقاف مؤقت</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {mode === 'countdown' && secondsLeft === 0
                          ? 'تشغيل مجدداً'
                          : hasStarted
                          ? 'استئناف'
                          : 'بدء المؤقت'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  className={`py-2 px-3.5 rounded-xl border font-black text-xs transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isDarkMode
                      ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                  title="إعادة ضبط المؤقت"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>إعادة</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
