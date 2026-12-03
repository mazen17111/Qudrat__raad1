import React, { useState, useRef, useEffect } from 'react';
import { LogOut, Check, ChevronDown, Sparkles, BookOpen, Palette, Edit3 } from 'lucide-react';
import { StudentUser, CourseThemeColor } from '../types';
import {
  COURSE_COLOR_OPTIONS,
  DEFAULT_CUSTOM_THEME_HEX,
  getThemeContrastTextColor,
  normalizeThemeHex,
} from '../utils/courseThemes';
import {
  BorderRadiusStyle,
  loadSavedBorderRadiusStyle,
  saveAndApplyBorderRadiusStyle,
} from '../utils/borderRadiusTheme';
import { useDialect } from '../utils/dialect';
import { PortalBackgroundTheme, getBackgroundSurfacePalette } from '../utils/backgroundTheme';
import { StudentAvatar } from './StudentAvatar';

interface StudentProfileDropdownProps {
  currentUser: StudentUser;
  onLogout: () => void;
  onNavigateToCourses?: () => void;
  onEditDisplayName?: () => void;
  currentThemeColor: CourseThemeColor;
  onSelectThemeColor: (color: CourseThemeColor) => void;
  customThemeHex?: string;
  onSelectCustomThemeHex?: (hex: string) => void;
  borderRadiusStyle?: BorderRadiusStyle;
  onSelectBorderRadiusStyle?: (style: BorderRadiusStyle) => void;
  backgroundTheme?: PortalBackgroundTheme;
  customBackgroundHex?: string;
  isDarkMode: boolean;
}

export const StudentProfileDropdown: React.FC<StudentProfileDropdownProps> = ({
  currentUser,
  onLogout,
  onNavigateToCourses,
  onEditDisplayName,
  currentThemeColor,
  onSelectThemeColor,
  customThemeHex,
  onSelectCustomThemeHex,
  borderRadiusStyle,
  onSelectBorderRadiusStyle,
  backgroundTheme,
  customBackgroundHex,
  isDarkMode,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useDialect();
  const bgSurface = React.useMemo(
    () => getBackgroundSurfacePalette(backgroundTheme, isDarkMode, customBackgroundHex),
    [backgroundTheme, isDarkMode, customBackgroundHex]
  );
  const [localRadiusStyle, setLocalRadiusStyle] = useState<BorderRadiusStyle>(() =>
    loadSavedBorderRadiusStyle()
  );
  const dropdownRef = useRef<HTMLDivElement>(null);
  const activeRadiusStyle: BorderRadiusStyle = borderRadiusStyle ?? localRadiusStyle;

  const handleRadiusSelect = (style: BorderRadiusStyle) => {
    setLocalRadiusStyle(style);
    saveAndApplyBorderRadiusStyle(style);
    onSelectBorderRadiusStyle?.(style);
  };

  // Close on outside click or escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleMyAccountClick = () => {
    setIsOpen(false);
    if (onNavigateToCourses) {
      onNavigateToCourses();
    }
  };

  const handleLogoutClick = () => {
    setIsOpen(false);
    onLogout();
  };

  const handleColorClick = (color: CourseThemeColor) => {
    onSelectThemeColor(color);
  };

  return (
    <div className="relative" ref={dropdownRef} dir="rtl">
      {/* ================= زر الطالب (Trigger Button) ================= */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        data-bg-surface={bgSurface?.tone}
        style={
          bgSurface
            ? {
                backgroundColor: bgSurface.menuItemBg,
                borderColor: bgSurface.menuBorder,
                color: bgSurface.textPrimary,
              }
            : undefined
        }
        className={`flex items-center gap-2 p-1 sm:pr-2.5 sm:pl-2 rounded-lg border transition shadow-xs cursor-pointer select-none group ${
          bgSurface
            ? isOpen
              ? 'ring-2 ring-sky-400/40 shadow-md'
              : ''
            : isOpen
            ? isDarkMode
              ? 'bg-slate-700/90 border-sky-500/70 ring-2 ring-sky-500/30'
              : 'bg-white border-sky-400 ring-2 ring-sky-400/30 shadow-md'
            : isDarkMode
            ? 'bg-slate-800/80 border-slate-700/80 hover:bg-slate-750 hover:border-slate-600'
            : 'bg-slate-100/90 border-slate-300 hover:bg-white hover:border-slate-400'
        }`}
        title="اضغط لفتح القائمة وتخصيص الألوان"
      >
        {/* الصورة الدائرية */}
        <StudentAvatar
          photoUrl={currentUser?.photoUrl}
          avatarUrl={currentUser?.avatarUrl}
          name={currentUser?.name}
          sizeClass="w-8 h-8"
          ringClass="ring-2 ring-emerald-500/70"
          textClass="text-xs"
        />

        {/* الاسم والمعرف */}
        <div className="hidden sm:flex flex-col text-right min-w-0 pr-0.5">
          <span className={`text-xs font-black truncate max-w-[140px] group-hover:text-sky-400 transition-colors ${
            isDarkMode ? 'text-white' : 'text-slate-900'
          }`}>
            {currentUser?.name || 'طالب رعد'}
          </span>
          {currentUser?.telegramUsername ? (
            <span className="text-[10px] text-sky-400 font-bold truncate max-w-[140px]" dir="ltr">
              @{currentUser.telegramUsername}
            </span>
          ) : currentUser?.email ? (
            <span className={`text-[10px] font-medium truncate max-w-[140px] ${
              isDarkMode ? 'text-slate-400' : 'text-slate-600'
            }`} dir="ltr">
              {currentUser.email}
            </span>
          ) : null}
        </div>

        {/* سهم مؤشر القائمة */}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-sky-400' : ''
          }`}
        />
      </button>

      {/* ================= القائمة المنسدلة (Dropdown Menu) ================= */}
      {isOpen && (
        <div
          data-no-hover-scale="true"
          data-bg-surface={bgSurface?.tone}
          style={
            bgSurface
              ? {
                  backgroundColor: bgSurface.menuElevatedBg,
                  borderColor: bgSurface.menuBorder,
                  color: bgSurface.textPrimary,
                  backdropFilter: 'blur(16px)',
                }
              : undefined
          }
          className={`absolute left-0 sm:right-auto sm:left-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95 duration-150 ${
            bgSurface
              ? ''
              : isDarkMode
              ? 'bg-slate-900 border-slate-700/90 text-white shadow-slate-950/80'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
          }`}
        >
          {/* 1. ترويسة بيانات الطالب */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className="p-2 pb-3 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3"
          >
            <StudentAvatar
              photoUrl={currentUser?.photoUrl}
              avatarUrl={currentUser?.avatarUrl}
              name={currentUser?.name}
              sizeClass="w-10 h-10"
              ringClass="ring-2 ring-emerald-500/70"
              textClass="text-sm"
            />
            <div className="min-w-0 flex-1 text-right">
              <div className="text-sm font-black truncate text-slate-900 dark:text-white">
                {currentUser?.name || 'طالب رعد'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                {currentUser?.telegramUsername ? `@${currentUser.telegramUsername}` : (currentUser?.email || '')}
              </div>
            </div>
          </div>

          {/* 2. الخيارات الرئيسية (أولاً: حسابي، ثانياً: تسجيل خروج) */}
          <div className="space-y-1">
            {/* أولاً: كلمة حسابي (تنتقل لواجهة الكورسات) */}
            <button
              type="button"
              onClick={handleMyAccountClick}
              className={`w-full flex items-center gap-2.5 p-2.5 rounded-lg text-xs font-black transition cursor-pointer ${
                isDarkMode
                  ? 'hover:bg-slate-800 text-slate-200 hover:text-white'
                  : 'hover:bg-slate-100 text-slate-800 hover:text-black'
              }`}
            >
              <div className="w-8 h-8 rounded-md bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="text-right flex-1">
                <div className="font-black text-xs">حسابي</div>
                <div className="text-[10px] text-slate-400 font-normal">{t.goToCoursesSub}</div>
              </div>
            </button>

            {onEditDisplayName && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onEditDisplayName();
                }}
                className={`w-full flex items-center gap-2.5 p-2.5 rounded-lg text-xs font-black transition cursor-pointer ${
                  isDarkMode
                    ? 'hover:bg-slate-800 text-slate-200 hover:text-white'
                    : 'hover:bg-slate-100 text-slate-800 hover:text-black'
                }`}
              >
                <div className="w-8 h-8 rounded-md bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div className="text-right flex-1">
                  <div className="font-black text-xs">تعديل الاسم الظاهر</div>
                  <div className="text-[10px] text-slate-400 font-normal">تغيير اسمك في المنصة</div>
                </div>
              </button>
            )}

            {/* ثانياً: كلمة تسجيل خروج */}
            <button
              type="button"
              onClick={handleLogoutClick}
              className="w-full flex items-center gap-2.5 p-2.5 rounded-lg text-xs font-black transition cursor-pointer text-rose-500 dark:text-rose-400 hover:bg-rose-500/10"
            >
              <div className="w-8 h-8 rounded-md bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <LogOut className="w-4 h-4" />
              </div>
              <div className="text-right flex-1">
                <div className="font-black text-xs">تسجيل خروج</div>
                <div className="text-[10px] text-rose-400/80 font-normal">الخروج الآمن من المنصة</div>
              </div>
            </button>
          </div>

          {/* فاصل */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className="my-2.5 border-t border-slate-200 dark:border-slate-800"
          />

          {/* 3. دوائر الألوان لتخصيص الكورس من الداخل */}
          <div className="p-1 text-right">
            <div className="flex items-center justify-between gap-1 mb-2">
              <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>تخصيص لون الكورس 🎨:</span>
              </span>
              <span className="text-[10px] font-bold text-sky-500">
                {currentThemeColor === 'custom'
                  ? 'لون مخصص'
                  : COURSE_COLOR_OPTIONS.find((c) => c.id === currentThemeColor)?.label || 'الافتراضي'}
              </span>
            </div>

            {/* شبكة الدوائر للألوان الثمانية */}
            <div className="grid grid-cols-4 gap-2 pt-1 px-1">
              {COURSE_COLOR_OPTIONS.map((option) => {
                const isSelected = currentThemeColor === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleColorClick(option.id)}
                    className="flex flex-col items-center gap-1 group cursor-pointer"
                    title={option.label}
                  >
                    <div
                      data-theme-swatch="true"
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200 ${option.circleClass} ${
                        isSelected
                          ? isDarkMode
                            ? 'ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110 shadow-lg'
                            : 'ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110 shadow-lg'
                          : 'opacity-85 hover:opacity-100 hover:scale-105'
                      }`}
                    >
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-white stroke-[3] drop-shadow-sm" />
                      )}
                    </div>
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-sky-400 transition-colors">
                      {option.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* اختيار لون مخصص حر للمنصة */}
            {onSelectCustomThemeHex && (
              <label
                data-theme-swatch="true"
                className={`relative mt-2.5 w-full px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] font-black transition cursor-pointer ${
                  currentThemeColor === 'custom'
                    ? isDarkMode
                      ? 'bg-slate-800 border-white text-white ring-1 ring-white/40'
                      : 'bg-slate-100 border-slate-900 text-slate-900'
                    : isDarkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-200 hover:bg-slate-800'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <input
                  type="color"
                  value={normalizeThemeHex(customThemeHex, DEFAULT_CUSTOM_THEME_HEX)}
                  onChange={(e) => onSelectCustomThemeHex(e.target.value)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  aria-label="تحديد لون مخصص للمنصة"
                />
                <span className="flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>اختر لون مخصص براحتك</span>
                </span>
                <span
                  data-theme-swatch="true"
                  data-keep-circle="true"
                  className="w-5 h-5 rounded-full border border-white/50 flex items-center justify-center shrink-0"
                  style={{
                    background:
                      currentThemeColor === 'custom'
                        ? normalizeThemeHex(customThemeHex, DEFAULT_CUSTOM_THEME_HEX)
                        : 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
                  }}
                >
                  {currentThemeColor === 'custom' && (
                    <Check
                      className="w-3 h-3 stroke-[3]"
                      style={{
                        color: getThemeContrastTextColor(
                          normalizeThemeHex(customThemeHex, DEFAULT_CUSTOM_THEME_HEX)
                        ),
                      }}
                    />
                  )}
                </span>
              </label>
            )}

            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-2 font-medium">
              يتحول شكل الكورس من الداخل فوراً للون المختار
            </p>
          </div>

          {/* فاصل */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className="my-2.5 border-t border-slate-200 dark:border-slate-800"
          />

          {/* 4. شكل الحواف (حواف منحنية / حواف عادية حادة) - حفظ محلي 100% بدون فايربيس */}
          <div className="p-1 text-right">
            <div className="flex items-center justify-between gap-1 mb-2">
              <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <span
                  data-radius-preview={activeRadiusStyle}
                  className="inline-block w-3.5 h-3.5 border-2 border-sky-500 bg-sky-500/20"
                />
                <span>شكل الحواف:</span>
              </span>
              <span className="text-[10px] font-bold text-sky-500">
                {activeRadiusStyle === 'rounded' ? 'حواف منحنية' : 'حواف عادية'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleRadiusSelect('rounded')}
                aria-pressed={activeRadiusStyle === 'rounded'}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-[11px] font-black transition cursor-pointer ${
                  activeRadiusStyle === 'rounded'
                    ? isDarkMode
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 ring-2 ring-sky-400/50 shadow-md'
                      : 'bg-sky-50 border-sky-600 text-sky-700 ring-2 ring-sky-500/35 shadow-sm'
                    : isDarkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                }`}
              >
                <span
                  data-radius-preview="rounded"
                  className={`w-4 h-4 border-2 shrink-0 flex items-center justify-center ${
                    activeRadiusStyle === 'rounded'
                      ? 'border-sky-400 bg-sky-500/25'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف منحنية</span>
                {activeRadiusStyle === 'rounded' && (
                  <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 stroke-[3]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleRadiusSelect('sharp')}
                aria-pressed={activeRadiusStyle === 'sharp'}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-[11px] font-black transition cursor-pointer ${
                  activeRadiusStyle === 'sharp'
                    ? isDarkMode
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 ring-2 ring-sky-400/50 shadow-md'
                      : 'bg-sky-50 border-sky-600 text-sky-700 ring-2 ring-sky-500/35 shadow-sm'
                    : isDarkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                }`}
              >
                <span
                  data-radius-preview="sharp"
                  className={`w-4 h-4 border-2 shrink-0 flex items-center justify-center ${
                    activeRadiusStyle === 'sharp'
                      ? 'border-sky-400 bg-sky-500/25'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف عادية (حادة)</span>
                {activeRadiusStyle === 'sharp' && (
                  <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 stroke-[3]" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
