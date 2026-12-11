import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Link2,
  Palette,
  RotateCcw,
  Send,
  Sparkles,
  X,
  AlertCircle,
} from 'lucide-react';
import { StudentUser } from '../types';
import { StudentAvatar } from './StudentAvatar';
import {
  AVATAR_PRESETS,
  compressAvatarImageFile,
  encodeCustomAvatarToken,
  getStudentAvatarInitial,
  isDirectImagePhotoUrl,
  parseCustomAvatarToken,
  sliceGraphemes,
} from '../utils/studentAvatar';
import { getStudentAuthMethod } from '../utils/studentPersistenceFallback';
import {
  getCachedTelegramUser,
  getTelegramOriginalPhotoUrl,
  saveTelegramOriginalPhotoUrl,
} from '../utils/telegramUserCache';

interface EditAvatarModalProps {
  isOpen: boolean;
  currentUser: StudentUser;
  isDarkMode: boolean;
  onSave: (
    nextPhotoUrl: string,
    extra?: { telegramPhotoUrl?: string }
  ) => Promise<void> | void;
  onClose: () => void;
}

export const EditAvatarModal: React.FC<EditAvatarModalProps> = ({
  isOpen,
  currentUser,
  isDarkMode,
  onSave,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const rawSaved = (currentUser.photoUrl || currentUser.avatarUrl || '').trim();
  const parsedSavedToken = parseCustomAvatarToken(rawSaved);
  const initialMode: 'photo' | 'letter' = parsedSavedToken ? 'letter' : isDirectImagePhotoUrl(rawSaved) ? 'photo' : 'letter';

  const [mode, setMode] = useState<'photo' | 'letter'>(initialMode);
  const [photoDraft, setPhotoDraft] = useState<string>(isDirectImagePhotoUrl(rawSaved) ? rawSaved : '');
  const [urlInput, setUrlInput] = useState<string>(
    isDirectImagePhotoUrl(rawSaved) && !rawSaved.startsWith('data:') ? rawSaved : ''
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    parsedSavedToken?.preset.id || AVATAR_PRESETS[0].id
  );
  const [customGlyph, setCustomGlyph] = useState<string>(parsedSavedToken?.customGlyph || '');
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isFetchingTelegramPhoto, setIsFetchingTelegramPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isTelegramStudent = getStudentAuthMethod(currentUser) === 'telegram';

  useEffect(() => {
    if (!isOpen) return;
    const latest = (currentUser.photoUrl || currentUser.avatarUrl || '').trim();
    const parsed = parseCustomAvatarToken(latest);
    setMode(parsed ? 'letter' : isDirectImagePhotoUrl(latest) ? 'photo' : 'letter');
    setPhotoDraft(isDirectImagePhotoUrl(latest) ? latest : '');
    setUrlInput(isDirectImagePhotoUrl(latest) && !latest.startsWith('data:') ? latest : '');
    setSelectedPresetId(parsed?.preset.id || AVATAR_PRESETS[0].id);
    setCustomGlyph(parsed?.customGlyph || '');
    setError('');
    setSaving(false);
    setIsProcessingImage(false);
    setIsFetchingTelegramPhoto(false);
  }, [isOpen, currentUser.photoUrl, currentUser.avatarUrl]);

  if (!isOpen) return null;

  const defaultInitial = getStudentAvatarInitial(currentUser.name, currentUser.email);
  const previewValue =
    mode === 'photo'
      ? photoDraft.trim()
      : encodeCustomAvatarToken(selectedPresetId, customGlyph);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WEBP).');
      return;
    }

    setError('');
    setIsProcessingImage(true);
    try {
      const compressed = await compressAvatarImageFile(file);
      setPhotoDraft(compressed);
      setUrlInput('');
      setMode('photo');
    } catch (err: any) {
      setError(err?.message || 'تعذر تجهيز الصورة، يرجى تجربة صورة أخرى.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleUrlChange = (val: string) => {
    setUrlInput(val);
    setError('');
    const trimmed = val.trim();
    if (!trimmed) {
      setPhotoDraft('');
      return;
    }
    if (isDirectImagePhotoUrl(trimmed)) {
      setPhotoDraft(trimmed);
      setMode('photo');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || isProcessingImage) return;

    let finalValue = '';
    if (mode === 'photo') {
      const trimmedUrl = (photoDraft || urlInput).trim();
      if (!trimmedUrl) {
        setError('يرجى رفع صورة من جهازك أو إدخال رابط صورة صالح، أو التبديل إلى أفاتار الحرف والألوان.');
        return;
      }
      if (!isDirectImagePhotoUrl(trimmedUrl)) {
        setError('يجب أن يبدأ رابط الصورة بـ https:// أو يكون صورة مرفوعة صالحة.');
        return;
      }
      finalValue = trimmedUrl;
    } else {
      finalValue = encodeCustomAvatarToken(selectedPresetId, customGlyph);
    }

    setError('');
    setSaving(true);
    try {
      await onSave(finalValue);
    } catch {
      setError('تعذر حفظ الصورة الشخصية الآن، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (saving || isProcessingImage || isFetchingTelegramPhoto) return;
    setError('');
    setSaving(true);
    try {
      await onSave('');
    } catch {
      setError('تعذر استعادة الأفاتار الافتراضي الآن.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreTelegramPhoto = async () => {
    if (!isTelegramStudent || saving || isProcessingImage || isFetchingTelegramPhoto) return;
    setError('');
    setIsFetchingTelegramPhoto(true);

    const tgId = String(currentUser.telegramId || '').trim();
    const fallbackSavedPhoto = (() => {
      const explicit = (currentUser.telegramPhotoUrl || '').trim();
      if (explicit && isDirectImagePhotoUrl(explicit)) return explicit;
      if (tgId) {
        const stored = getTelegramOriginalPhotoUrl(tgId);
        if (stored && isDirectImagePhotoUrl(stored)) return stored;
        const cachedTg = getCachedTelegramUser(tgId);
        const cachedOrig = (cachedTg?.telegramPhotoUrl || '').trim();
        if (cachedOrig && isDirectImagePhotoUrl(cachedOrig)) return cachedOrig;
        const cachedHttp = (cachedTg?.photoUrl || '').trim();
        if (cachedHttp && cachedHttp.startsWith('http')) return cachedHttp;
      }
      const curRaw = (currentUser.photoUrl || currentUser.avatarUrl || '').trim();
      if (curRaw && curRaw.startsWith('http')) return curRaw;
      return '';
    })();

    try {
      let resolvedPhotoUrl = '';
      if (tgId) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3200);
        try {
          const resp = await fetch(
            `/api/telegram/user-photo?telegramId=${encodeURIComponent(tgId)}`,
            { cache: 'no-store', signal: controller.signal }
          );
          if (resp.ok) {
            const ctype = resp.headers.get('content-type') || '';
            if (ctype.includes('application/json')) {
              const data = await resp.json().catch(() => null);
              if (data?.ok && data?.photoUrl && isDirectImagePhotoUrl(String(data.photoUrl))) {
                resolvedPhotoUrl = String(data.photoUrl).trim();
              }
            }
          }
        } catch {
        } finally {
          window.clearTimeout(timer);
        }
      }

      if (!resolvedPhotoUrl) {
        resolvedPhotoUrl = fallbackSavedPhoto;
      }

      if (!resolvedPhotoUrl) {
        setError('لا توجد صورة حساب متاحة في التليجرام حالياً (تأكد من تفعيل ظهور صورتك في إعدادات تليجرام).');
        return;
      }

      if (tgId) {
        saveTelegramOriginalPhotoUrl(tgId, resolvedPhotoUrl);
      }
      setPhotoDraft(resolvedPhotoUrl);
      setUrlInput(resolvedPhotoUrl.startsWith('data:') ? '' : resolvedPhotoUrl);
      setMode('photo');
      setSaving(true);
      await onSave(resolvedPhotoUrl, { telegramPhotoUrl: resolvedPhotoUrl });
    } catch {
      setError('تعذر استعادة صورة التليجرام الآن، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsFetchingTelegramPhoto(false);
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[165] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      dir="rtl"
      onClick={() => {
        if (!saving && !isProcessingImage) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-3xl border p-5 sm:p-6 shadow-2xl relative max-h-[92vh] overflow-y-auto ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700/80 text-white shadow-black/70'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving || isProcessingImage}
          className={`absolute top-4 left-4 p-2 rounded-xl transition cursor-pointer ${
            isDarkMode
              ? 'text-slate-400 hover:text-white hover:bg-slate-800'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Live Avatar Preview Header */}
        <div className="flex flex-col items-center text-center space-y-2.5 mb-5">
          <div className="relative">
            <StudentAvatar
              photoUrl={previewValue}
              name={currentUser.name}
              email={currentUser.email}
              sizeClass="w-20 h-20"
              ringClass="ring-2 ring-sky-500/70 shadow-xl"
              textClass="text-2xl"
            />
            <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-sky-600 text-white border-2 border-slate-900 flex items-center justify-center shadow">
              <Camera className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-400 text-[11px] font-black">
            <Sparkles className="w-3.5 h-3.5" />
            <span>تخصيص الصورة الشخصية</span>
          </div>

          <h3 className="text-lg font-black">اختر صورتك الشخصية في المنصة</h3>
          <p className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            ارفع صورة من جهازك أو صمّم أيقونة بحرف اسمك ولونك المفضل (تُحفظ تلقائياً على حسابك).
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl border mb-4 ${
            isDarkMode ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setMode('letter');
              setError('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
              mode === 'letter'
                ? 'bg-sky-600 text-white shadow-sm'
                : isDarkMode
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>حرف وألوان</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('photo');
              setError('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition cursor-pointer ${
              mode === 'photo'
                ? 'bg-sky-600 text-white shadow-sm'
                : isDarkMode
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <ImagePlus className="w-4 h-4" />
            <span>صورة من الجهاز</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'letter' ? (
            <div className="space-y-4">
              {/* Gradient Preset Swatches */}
              <div>
                <label
                  className={`block text-xs font-black mb-2 ${
                    isDarkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  اختر خلفية الأفاتار:
                </label>
                <div className="grid grid-cols-4 gap-2.5">
                  {AVATAR_PRESETS.map((preset) => {
                    const isSelected = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        title={preset.label}
                        className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 transition cursor-pointer ${
                          isSelected
                            ? isDarkMode
                              ? 'bg-slate-800 border-sky-400'
                              : 'bg-sky-50 border-sky-600'
                            : isDarkMode
                            ? 'bg-slate-950/60 border-slate-800 hover:border-slate-600'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span
                          data-keep-circle="true"
                          className={`w-9 h-9 rounded-full ${preset.gradientClass} text-white font-black text-sm flex items-center justify-center shadow ${
                            isSelected ? 'ring-2 ring-white/80 scale-105' : ''
                          }`}
                        >
                          {sliceGraphemes(customGlyph.trim() || defaultInitial, 2)}
                        </span>
                        <span
                          className={`text-[10px] font-bold truncate max-w-full ${
                            isDarkMode ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Custom Glyph / Letter */}
              <div>
                <label
                  className={`block text-xs font-black mb-1.5 ${
                    isDarkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  الحرف أو الرمز الظاهر داخل الصورة (اختياري):
                </label>
                <input
                  type="text"
                  value={customGlyph}
                  onChange={(e) => setCustomGlyph(sliceGraphemes(e.target.value, 2))}
                  placeholder={`الافتراضي: ${defaultInitial}`}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold focus:outline-none focus:ring-2 ${
                    isDarkMode
                      ? 'bg-slate-800/90 border-slate-700 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-sky-500/25'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500/20'
                  }`}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Upload From Device Button */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessingImage || saving}
                  className={`w-full py-4 px-4 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition cursor-pointer ${
                    isDarkMode
                      ? 'bg-slate-950/60 border-slate-700 hover:border-sky-500 text-slate-200'
                      : 'bg-slate-50 border-slate-300 hover:border-sky-500 text-slate-800'
                  }`}
                >
                  <ImagePlus className="w-6 h-6 text-sky-400" />
                  <span className="text-xs font-black">
                    {isProcessingImage ? 'جاري ضغط وتجهيز الصورة...' : 'اضغط لاختيار صورة من جهازك أو المعرض'}
                  </span>
                  <span className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    يتم ضغط الصورة تلقائياً بجودة عالية وحجم خفيف
                  </span>
                </button>
              </div>

              {/* Direct Image URL Fallback */}
              <div>
                <label
                  className={`block text-xs font-black mb-1.5 ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}
                >
                  أو أدخل رابط صورة مباشر:
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute top-3 right-3.5" />
                  <input
                    type="url"
                    dir="ltr"
                    value={urlInput}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    placeholder="https://example.com/avatar.jpg"
                    className={`w-full pr-10 pl-3.5 py-2.5 text-xs font-bold rounded-xl border focus:outline-none focus:ring-2 ${
                      isDarkMode
                        ? 'bg-slate-800/90 border-slate-700 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-sky-500/25'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500/20'
                    }`}
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving || isProcessingImage || isFetchingTelegramPhoto}
              className="flex-1 min-w-[130px] py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الصورة'}</span>
            </button>

            {isTelegramStudent && (
              <button
                type="button"
                onClick={handleRestoreTelegramPhoto}
                disabled={saving || isProcessingImage || isFetchingTelegramPhoto}
                data-preserve-colors="true"
                title="استعادة وتعيين صورة حسابك الحالية في التليجرام"
                className="py-3 px-3.5 rounded-xl font-black text-xs bg-sky-500 hover:bg-sky-400 text-white border border-sky-400/50 shadow-md shadow-sky-500/20 transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isFetchingTelegramPhoto ? 'جاري الجلب...' : 'صورة التليجرام'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetDefault}
              disabled={saving || isProcessingImage || isFetchingTelegramPhoto}
              title="استعادة الأفاتار الافتراضي"
              className={`py-3 px-3.5 rounded-xl font-black text-xs border transition flex items-center gap-1.5 cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>افتراضي</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={saving || isProcessingImage || isFetchingTelegramPhoto}
              className={`py-3 px-4 rounded-xl font-black text-xs sm:text-sm border transition cursor-pointer ${
                isDarkMode
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
              }`}
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
