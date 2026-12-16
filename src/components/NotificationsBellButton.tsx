import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Pin, X } from 'lucide-react';
import { NotificationColor, PlatformNotification } from '../types';
import { BackgroundSurfacePalette } from '../utils/backgroundTheme';

export interface NotificationColorMeta {
  id: NotificationColor;
  label: string;
  swatchBg: string;
  cardDark: string;
  cardLight: string;
  iconBoxDark: string;
  iconBoxLight: string;
  titleDark: string;
  titleLight: string;
  pinBadgeDark: string;
  pinBadgeLight: string;
}

export const NOTIFICATION_COLOR_STYLES: Record<NotificationColor, NotificationColorMeta> = {
  blue: {
    id: 'blue',
    label: 'أزرق سماوي',
    swatchBg: 'bg-blue-500',
    cardDark: 'bg-blue-950/60 border-blue-500/45 text-blue-50',
    cardLight: 'bg-blue-50 border-blue-300 text-blue-950',
    iconBoxDark: 'bg-blue-500/20 text-blue-300 border-blue-400/35',
    iconBoxLight: 'bg-blue-100 text-blue-700 border-blue-200',
    titleDark: 'text-blue-200',
    titleLight: 'text-blue-900',
    pinBadgeDark: 'bg-blue-500/25 text-blue-200 border-blue-400/40',
    pinBadgeLight: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  emerald: {
    id: 'emerald',
    label: 'أخضر زمردي',
    swatchBg: 'bg-emerald-500',
    cardDark: 'bg-emerald-950/60 border-emerald-500/45 text-emerald-50',
    cardLight: 'bg-emerald-50 border-emerald-300 text-emerald-950',
    iconBoxDark: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    iconBoxLight: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    titleDark: 'text-emerald-200',
    titleLight: 'text-emerald-900',
    pinBadgeDark: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40',
    pinBadgeLight: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  amber: {
    id: 'amber',
    label: 'ذهبي / أصفر',
    swatchBg: 'bg-amber-500',
    cardDark: 'bg-amber-950/60 border-amber-500/45 text-amber-50',
    cardLight: 'bg-amber-50 border-amber-300 text-amber-950',
    iconBoxDark: 'bg-amber-500/20 text-amber-300 border-amber-400/35',
    iconBoxLight: 'bg-amber-100 text-amber-800 border-amber-200',
    titleDark: 'text-amber-200',
    titleLight: 'text-amber-900',
    pinBadgeDark: 'bg-amber-500/25 text-amber-200 border-amber-400/40',
    pinBadgeLight: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  rose: {
    id: 'rose',
    label: 'أحمر عاجل',
    swatchBg: 'bg-rose-500',
    cardDark: 'bg-rose-950/65 border-rose-500/50 text-rose-50',
    cardLight: 'bg-rose-50 border-rose-300 text-rose-950',
    iconBoxDark: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
    iconBoxLight: 'bg-rose-100 text-rose-700 border-rose-200',
    titleDark: 'text-rose-200',
    titleLight: 'text-rose-900',
    pinBadgeDark: 'bg-rose-500/25 text-rose-200 border-rose-400/40',
    pinBadgeLight: 'bg-rose-100 text-rose-800 border-rose-300',
  },
  purple: {
    id: 'purple',
    label: 'بنفسجي ملكي',
    swatchBg: 'bg-purple-500',
    cardDark: 'bg-purple-950/60 border-purple-500/45 text-purple-50',
    cardLight: 'bg-purple-50 border-purple-300 text-purple-950',
    iconBoxDark: 'bg-purple-500/20 text-purple-300 border-purple-400/35',
    iconBoxLight: 'bg-purple-100 text-purple-700 border-purple-200',
    titleDark: 'text-purple-200',
    titleLight: 'text-purple-900',
    pinBadgeDark: 'bg-purple-500/25 text-purple-200 border-purple-400/40',
    pinBadgeLight: 'bg-purple-100 text-purple-800 border-purple-300',
  },
  cyan: {
    id: 'cyan',
    label: 'تركواز هادئ',
    swatchBg: 'bg-cyan-500',
    cardDark: 'bg-cyan-950/60 border-cyan-500/45 text-cyan-50',
    cardLight: 'bg-cyan-50 border-cyan-300 text-cyan-950',
    iconBoxDark: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/35',
    iconBoxLight: 'bg-cyan-100 text-cyan-700 border-cyan-200',
    titleDark: 'text-cyan-200',
    titleLight: 'text-cyan-900',
    pinBadgeDark: 'bg-cyan-500/25 text-cyan-200 border-cyan-400/40',
    pinBadgeLight: 'bg-cyan-100 text-cyan-800 border-cyan-300',
  },
};

export function getNotificationColorMeta(color?: string): NotificationColorMeta {
  if (color && color in NOTIFICATION_COLOR_STYLES) {
    return NOTIFICATION_COLOR_STYLES[color as NotificationColor];
  }
  return NOTIFICATION_COLOR_STYLES.blue;
}

export function isNotificationVisibleToStudent(
  notification: PlatformNotification,
  studentId?: string,
  telegramId?: string | number,
  activeCourseId?: string,
  enrolledCourseIds?: string[]
): boolean {
  const target = (notification.targetUserId || '').trim();
  if (target) {
    let userMatched = false;
    if (studentId && target === studentId.trim()) userMatched = true;
    if (!userMatched && telegramId !== undefined && telegramId !== null && String(telegramId).trim()) {
      const tgKey = `tg_${String(telegramId).trim()}`;
      if (target === tgKey || target === String(telegramId).trim()) userMatched = true;
    }
    if (!userMatched) return false;
  }

  const targetCourse = (notification.targetCourseId || '').trim();
  if (targetCourse && targetCourse !== 'all') {
    if (activeCourseId && activeCourseId.trim()) {
      return activeCourseId.trim() === targetCourse;
    }
    if (Array.isArray(enrolledCourseIds)) {
      return enrolledCourseIds.includes(targetCourse);
    }
  }

  return true;
}

export function sortPlatformNotifications(list?: PlatformNotification[]): PlatformNotification[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
      return a.isPinned ? -1 : 1;
    }
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });
}

function formatArabicNotificationTime(iso?: string): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('ar-SA', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function readSeenIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeSeenIds(storageKey: string, ids: string[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids.slice(-200)));
  } catch {}
}

interface NotificationsBellButtonProps {
  notifications?: PlatformNotification[];
  studentId?: string;
  telegramId?: string | number;
  studentEmail?: string;
  activeCourseId?: string;
  enrolledCourseIds?: string[];
  initialReadIds?: string[];
  onMarkNotificationsRead?: (allReadIds: string[]) => void;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
}

function mergeReadIds(...lists: Array<unknown>): string[] {
  const seen = new Set<string>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item === 'string' && item.trim()) {
        seen.add(item.trim());
      }
    }
  }
  return Array.from(seen).slice(-200);
}

export const NotificationsBellButton: React.FC<NotificationsBellButtonProps> = ({
  notifications,
  studentId,
  telegramId,
  studentEmail,
  activeCourseId,
  enrolledCourseIds,
  initialReadIds,
  onMarkNotificationsRead,
  isDarkMode,
  bgSurface,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const storageKey = `raad_read_notifications_${studentId || 'guest'}`;
  const tgKey =
    telegramId !== undefined && telegramId !== null && String(telegramId).trim()
      ? `raad_read_notifications_tg_${String(telegramId).trim()}`
      : null;
  const emailKey =
    typeof studentEmail === 'string' && studentEmail.trim()
      ? `raad_read_notifications_email_${studentEmail.trim().toLowerCase()}`
      : null;

  const persistSeenKeys = (ids: string[]) => {
    writeSeenIds(storageKey, ids);
    if (tgKey && tgKey !== storageKey) writeSeenIds(tgKey, ids);
    if (emailKey && emailKey !== storageKey) writeSeenIds(emailKey, ids);
  };

  const sortedNotifications = useMemo(
    () =>
      sortPlatformNotifications(notifications).filter((n) =>
        isNotificationVisibleToStudent(n, studentId, telegramId, activeCourseId, enrolledCourseIds)
      ),
    [notifications, studentId, telegramId, activeCourseId, enrolledCourseIds]
  );

  const [seenIds, setSeenIds] = useState<string[]>(() =>
    mergeReadIds(
      readSeenIds(storageKey),
      tgKey ? readSeenIds(tgKey) : [],
      emailKey ? readSeenIds(emailKey) : [],
      initialReadIds
    )
  );

  useEffect(() => {
    const merged = mergeReadIds(
      readSeenIds(storageKey),
      tgKey ? readSeenIds(tgKey) : [],
      emailKey ? readSeenIds(emailKey) : [],
      initialReadIds
    );
    setSeenIds((prev) => {
      const prevCombined = mergeReadIds(prev, merged);
      if (prev.length === prevCombined.length && prevCombined.every((id, idx) => prev[idx] === id)) {
        return prev;
      }
      return prevCombined;
    });
    persistSeenKeys(merged);
  }, [storageKey, tgKey, emailKey, initialReadIds]);

  const seenSet = useMemo(() => new Set(seenIds), [seenIds]);

  const unreadCount = useMemo(
    () => sortedNotifications.filter((n) => !seenSet.has(n.id)).length,
    [sortedNotifications, seenSet]
  );

  const markAllVisibleAsReadNow = () => {
    const unreadIds = sortedNotifications.map((n) => n.id).filter((id) => !seenSet.has(id));
    if (unreadIds.length > 0) {
      const merged = mergeReadIds(seenIds, unreadIds);
      setSeenIds(merged);
      persistSeenKeys(merged);
      onMarkNotificationsRead?.(merged);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    markAllVisibleAsReadNow();

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, sortedNotifications, seenIds, seenSet, storageKey, tgKey, emailKey, onMarkNotificationsRead]);

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        markAllVisibleAsReadNow();
      }
      return next;
    });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label="الإشعارات"
        title="الإشعارات والتنبيهات"
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.menuItemBg,
                borderColor: bgSurface.menuBorder,
              }
            : undefined
        }
        className={`relative p-2 rounded-xl border transition cursor-pointer ${
          bgSurface
            ? isDarkMode
              ? 'text-sky-300'
              : 'text-slate-800'
            : isOpen
            ? isDarkMode
              ? 'bg-sky-500/15 border-sky-500/60 text-sky-300'
              : 'bg-sky-50 border-sky-400 text-sky-700'
            : isDarkMode
            ? 'bg-[#101726] border-slate-800 text-slate-200 hover:border-slate-600'
            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
        }`}
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'animate-pulse text-amber-400' : ''}`} />
        {unreadCount > 0 && (
          <span
            data-preserve-colors="true"
            className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm border border-white/25 tabular-nums"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          dir="rtl"
          role="dialog"
          aria-label="قائمة الإشعارات"
          className={`fixed inset-x-3 top-[70px] sm:inset-x-auto sm:absolute sm:top-full sm:left-0 sm:mt-2 sm:w-[390px] z-[80] rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in duration-150 ${
            isDarkMode
              ? 'bg-[#0f1623] border-slate-700/90 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {/* Drawer Header */}
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
              isDarkMode ? 'border-slate-800 bg-[#0b1120]' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-extrabold truncate">إشعارات المنصة</h3>
                <p className={`text-[10px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  {sortedNotifications.length > 0
                    ? `${sortedNotifications.length} إشعار متاح للطلاب`
                    : 'لا توجد إشعارات جديدة'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                isDarkMode
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
              }`}
              aria-label="إغلاق الإشعارات"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Notifications List */}
          <div className="max-h-[65vh] sm:max-h-[420px] overflow-y-auto p-3 space-y-2.5">
            {sortedNotifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <div
                  className={`w-12 h-12 mx-auto rounded-2xl flex items-center justify-center ${
                    isDarkMode ? 'bg-slate-800/80 text-slate-400' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Bell className="w-6 h-6" />
                </div>
                <p className="text-xs sm:text-sm font-bold">لا توجد إشعارات حالياً</p>
                <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  ستظهر هنا جميع الرسائل والتنبيهات المرسلة من الإدارة فور نشرها.
                </p>
              </div>
            ) : (
              sortedNotifications.map((item) => {
                const palette = getNotificationColorMeta(item.color);
                const formattedTime = formatArabicNotificationTime(item.createdAt);
                return (
                  <div
                    key={item.id}
                    data-preserve-colors="true"
                    className={`rounded-xl border p-3.5 space-y-2 transition ${
                      isDarkMode ? palette.cardDark : palette.cardLight
                    } ${
                      item.isPinned
                        ? isDarkMode
                          ? 'ring-1 ring-amber-400/60 shadow-lg shadow-amber-950/20'
                          : 'ring-1 ring-amber-400/70 shadow-md shadow-amber-100/80'
                        : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                            isDarkMode ? palette.iconBoxDark : palette.iconBoxLight
                          }`}
                        >
                          {item.isPinned ? (
                            <Pin className="w-3.5 h-3.5" />
                          ) : (
                            <Bell className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          {item.title && item.title.trim() ? (
                            <h4
                              className={`text-xs sm:text-sm font-extrabold truncate ${
                                isDarkMode ? palette.titleDark : palette.titleLight
                              }`}
                            >
                              {item.title}
                            </h4>
                          ) : (
                            <h4
                              className={`text-xs font-bold ${
                                isDarkMode ? palette.titleDark : palette.titleLight
                              }`}
                            >
                              رسالة من الإدارة
                            </h4>
                          )}
                          {formattedTime && (
                            <span className="text-[10px] opacity-75 block tabular-nums">
                              {formattedTime}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {item.targetCourseId && item.targetCourseId !== 'all' && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              isDarkMode
                                ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                                : 'bg-sky-100 text-sky-900 border-sky-300'
                            }`}
                          >
                            {item.targetCourseTitle || 'كورس محدد'}
                          </span>
                        )}
                        {item.targetUserId && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              isDarkMode
                                ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            خاص بك
                          </span>
                        )}
                        {item.isPinned && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                              isDarkMode ? palette.pinBadgeDark : palette.pinBadgeLight
                            }`}
                          >
                            <Pin className="w-3 h-3" />
                            <span>مثبت</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words font-medium">
                      {item.message}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface PinnedNotificationsStripProps {
  notifications?: PlatformNotification[];
  studentId?: string;
  telegramId?: string | number;
  activeCourseId?: string;
  enrolledCourseIds?: string[];
  isDarkMode: boolean;
  className?: string;
}

export const PinnedNotificationsStrip: React.FC<PinnedNotificationsStripProps> = ({
  notifications,
  studentId,
  telegramId,
  activeCourseId,
  enrolledCourseIds,
  isDarkMode,
  className = '',
}) => {
  const pinnedList = useMemo(
    () =>
      sortPlatformNotifications(notifications).filter(
        (n) =>
          n.isPinned &&
          isNotificationVisibleToStudent(n, studentId, telegramId, activeCourseId, enrolledCourseIds)
      ),
    [notifications, studentId, telegramId, activeCourseId, enrolledCourseIds]
  );

  if (pinnedList.length === 0) return null;

  return (
    <div className={`space-y-2.5 ${className}`}>
      {pinnedList.map((item) => {
        const palette = getNotificationColorMeta(item.color);
        return (
          <div
            key={item.id}
            data-preserve-colors="true"
            className={`p-3.5 sm:p-4 rounded-2xl border flex items-start sm:items-center gap-3 shadow-sm ${
              isDarkMode ? palette.cardDark : palette.cardLight
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                isDarkMode ? palette.iconBoxDark : palette.iconBoxLight
              }`}
            >
              <Pin className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {item.title && item.title.trim() && (
                  <strong
                    className={`text-xs sm:text-sm font-extrabold ${
                      isDarkMode ? palette.titleDark : palette.titleLight
                    }`}
                  >
                    {item.title}
                  </strong>
                )}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                    isDarkMode ? palette.pinBadgeDark : palette.pinBadgeLight
                  }`}
                >
                  <Pin className="w-2.5 h-2.5" />
                  <span>إشعار مثبت</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words font-medium">
                {item.message}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
