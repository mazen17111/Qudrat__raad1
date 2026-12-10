import React, { useState, useRef, useEffect } from 'react';
import { LogOut, Check, ChevronDown, BookOpen, Palette, Edit3, Camera } from 'lucide-react';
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
  onEditAvatar?: () => void;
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
  onEditAvatar,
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
        className={`flex items-center gap-2.5 px-2 py-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border transition-all cursor-pointer select-none group ${
          bgSurface
            ? isOpen
              ? 'ring-2 ring-sky-400/40 shadow-md'
              : ''
            : isOpen
            ? isDarkMode
              ? 'bg-[#172033] border-sky-500/60 ring-2 ring-sky-500/20'
              : 'bg-white border-sky-500 ring-2 ring-sky-500/20 shadow-sm'
            : isDarkMode
            ? 'bg-[#101726] border-slate-800 hover:border-slate-600'
            : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
        }`}
        title="فتح قائمة الطالب وتخصيص المظهر"
      >
        <StudentAvatar
          photoUrl={currentUser?.photoUrl}
          avatarUrl={currentUser?.avatarUrl}
          name={currentUser?.name}
          sizeClass="w-8 h-8"
          ringClass="ring-1 ring-emerald-500/60"
          textClass="text-xs"
        />

        <div className="hidden sm:flex flex-col text-right min-w-0">
          <span
            className={`text-xs font-bold truncate max-w-[130px] transition-colors ${
              isDarkMode ? 'text-white group-hover:text-sky-300' : 'text-slate-900 group-hover:text-blue-700'
            }`}
          >
            {currentUser?.name || 'طالب رعد'}
          </span>
          {currentUser?.telegramUsername ? (
            <span className="text-[10px] text-sky-400 font-semibold truncate max-w-[130px]" dir="ltr">
              @{currentUser.telegramUsername}
            </span>
          ) : currentUser?.email ? (
            <span
              className={`text-[10px] font-medium truncate max-w-[130px] ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
              dir="ltr"
            >
              {currentUser.email}
            </span>
          ) : null}
        </div>

        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-sky-400' : ''
          }`}
        />
      </button>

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
                  backdropFilter: 'blur(18px)',
                }
              : undefined
          }
          className={`absolute left-0 mt-2.5 w-76 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border shadow-2xl p-3.5 z-50 animate-in fade-in zoom-in-95 duration-150 ${
            bgSurface
              ? ''
              : isDarkMode
              ? 'bg-[#0f1623] border-slate-800 text-white shadow-black/70'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
          }`}
        >
          {/* Student Header */}
          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`pb-3 mb-2.5 border-b flex items-center gap-3 ${
              isDarkMode ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            {onEditAvatar ? (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onEditAvatar();
                }}
                className="relative group/avatar cursor-pointer shrink-0"
                title="تغيير الصورة الشخصية"
              >
                <StudentAvatar
                  photoUrl={currentUser?.photoUrl}
                  avatarUrl={currentUser?.avatarUrl}
                  name={currentUser?.name}
                  sizeClass="w-10 h-10"
                  ringClass="ring-1 ring-emerald-500/60 group-hover/avatar:ring-sky-400 transition"
                  textClass="text-sm"
                />
                <span className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-sky-600 text-white flex items-center justify-center border border-slate-900 shadow">
                  <Camera className="w-2.5 h-2.5" />
                </span>
              </button>
            ) : (
              <StudentAvatar
                photoUrl={currentUser?.photoUrl}
                avatarUrl={currentUser?.avatarUrl}
                name={currentUser?.name}
                sizeClass="w-10 h-10"
                ringClass="ring-1 ring-emerald-500/60"
                textClass="text-sm"
              />
            )}
            <div className="min-w-0 flex-1 text-right">
              <div className={`text-sm font-bold truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                {currentUser?.name || 'طالب رعد'}
              </div>
              <div className={`text-[11px] truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`} dir="ltr">
                {currentUser?.telegramUsername ? `@${currentUser.telegramUsername}` : currentUser?.email || ''}
              </div>
            </div>
          </div>

          {/* Account Actions */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={handleMyAccountClick}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                isDarkMode
                  ? 'hover:bg-white/5 text-slate-200 hover:text-white'
                  : 'hover:bg-slate-100 text-slate-800 hover:text-slate-950'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="text-right flex-1">
                <div className="font-bold text-xs">حسابي</div>
                <div className={`text-[10px] font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  {t.goToCoursesSub}
                </div>
              </div>
            </button>

            {onEditAvatar && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onEditAvatar();
                }}
                className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'hover:bg-white/5 text-slate-200 hover:text-white'
                    : 'hover:bg-slate-100 text-slate-800 hover:text-slate-950'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4" />
                </div>
                <div className="text-right flex-1">
                  <div className="font-bold text-xs">تغيير الصورة الشخصية</div>
                  <div className={`text-[10px] font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    اختيار حرف بألوانك أو رفع صورة
                  </div>
                </div>
              </button>
            )}

            {onEditDisplayName && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onEditDisplayName();
                }}
                className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDarkMode
                    ? 'hover:bg-white/5 text-slate-200 hover:text-white'
                    : 'hover:bg-slate-100 text-slate-800 hover:text-slate-950'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div className="text-right flex-1">
                  <div className="font-bold text-xs">تعديل الاسم الظاهر</div>
                  <div className={`text-[10px] font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    تغيير اسمك في المنصة والشهادات
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogoutClick}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer text-rose-500 hover:bg-rose-500/10"
            >
              <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <LogOut className="w-4 h-4" />
              </div>
              <div className="text-right flex-1">
                <div className="font-bold text-xs">تسجيل خروج</div>
                <div className="text-[10px] text-rose-400/80 font-medium">الخروج الآمن من المنصة</div>
              </div>
            </button>
          </div>

          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`my-3 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}
          />

          {/* Course Theme Colors */}
          <div className="px-1 text-right">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className={`text-[11px] font-bold flex items-center gap-1.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                <Palette className="w-3.5 h-3.5 text-sky-400" />
                <span>تخصيص لون الكورس</span>
              </span>
              <span className="text-[10px] font-bold text-sky-500">
                {currentThemeColor === 'custom'
                  ? 'لون مخصص'
                  : COURSE_COLOR_OPTIONS.find((c) => c.id === currentThemeColor)?.label || 'الافتراضي'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-0.5">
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
                            ? 'ring-2 ring-offset-2 ring-offset-[#0f1623] ring-white scale-110'
                            : 'ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110'
                          : 'opacity-85 hover:opacity-100 hover:scale-105'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </div>
                    <span className={`text-[9px] font-semibold transition-colors ${isDarkMode ? 'text-slate-400 group-hover:text-sky-300' : 'text-slate-500 group-hover:text-blue-700'}`}>
                      {option.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {onSelectCustomThemeHex && (
              <label
                data-theme-swatch="true"
                className={`relative mt-3 w-full px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] font-bold transition cursor-pointer ${
                  currentThemeColor === 'custom'
                    ? isDarkMode
                      ? 'bg-slate-800 border-white text-white'
                      : 'bg-slate-100 border-slate-900 text-slate-900'
                    : isDarkMode
                    ? 'bg-[#0b1120] border-slate-800 text-slate-200 hover:border-slate-600'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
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
          </div>

          <div
            style={bgSurface ? { borderColor: bgSurface.dividerColor } : undefined}
            className={`my-3 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}
          />

          {/* Border Radius Switcher */}
          <div className="px-1 text-right">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className={`text-[11px] font-bold flex items-center gap-1.5 ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                <span
                  data-radius-preview={activeRadiusStyle}
                  className="inline-block w-3.5 h-3.5 border-2 border-sky-500 bg-sky-500/20"
                />
                <span>شكل الحواف</span>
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
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                  activeRadiusStyle === 'rounded'
                    ? isDarkMode
                      ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                      : 'bg-sky-50 border-sky-600 text-sky-700'
                    : isDarkMode
                    ? 'bg-[#0b1120] border-slate-800 text-slate-300 hover:border-slate-600'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span
                  data-radius-preview="rounded"
                  className={`w-3.5 h-3.5 border-2 shrink-0 ${
                    activeRadiusStyle === 'rounded'
                      ? 'border-sky-400 bg-sky-500/20'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف منحنية</span>
              </button>

              <button
                type="button"
                onClick={() => handleRadiusSelect('sharp')}
                aria-pressed={activeRadiusStyle === 'sharp'}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                  activeRadiusStyle === 'sharp'
                    ? isDarkMode
                      ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                      : 'bg-sky-50 border-sky-600 text-sky-700'
                    : isDarkMode
                    ? 'bg-[#0b1120] border-slate-800 text-slate-300 hover:border-slate-600'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span
                  data-radius-preview="sharp"
                  className={`w-3.5 h-3.5 border-2 shrink-0 ${
                    activeRadiusStyle === 'sharp'
                      ? 'border-sky-400 bg-sky-500/20'
                      : 'border-slate-400 dark:border-slate-500'
                  }`}
                />
                <span>حواف عادية</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
