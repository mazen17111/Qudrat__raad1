import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  X,
  Palette,
  Image as ImageIcon,
  Upload,
  RotateCcw,
  AlertCircle,
  Loader2,
  Link2,
} from 'lucide-react';
import { StudentUser } from '../types';
import { StudentAvatar } from './StudentAvatar';
import {
  AVATAR_PRESETS,
  compressAvatarImageFile,
  encodeCustomAvatarToken,
  getDefaultAvatarGlyph,
  isDirectImagePhotoUrl,
  parseCustomAvatarToken,
} from '../utils/studentAvatar';

interface EditAvatarModalProps {
  isOpen: boolean;
  currentUser: StudentUser;
  isDarkMode: boolean;
  onSave: (payload: { photoUrl: string; avatarUrl: string }) => Promise<void> | void;
  onClose: () => void;
}

export const EditAvatarModal: React.FC<EditAvatarModalProps> = ({
  isOpen,
  currentUser,
  isDarkMode,
  onSave,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const existingToken =
    parseCustomAvatarToken(currentUser.avatarUrl) ||
    parseCustomAvatarToken(currentUser.photoUrl);
  const existingDirectPhoto = isDirectImagePhotoUrl(currentUser.photoUrl)
    ? (currentUser.photoUrl || '').trim()
    : isDirectImagePhotoUrl(currentUser.avatarUrl)
    ? (currentUser.avatarUrl || '').trim()
    : '';

  const [mode, setMode] = useState<'initials' | 'photo'>(() =>
    existingDirectPhoto ? 'photo' : 'initials'
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => existingToken?.preset.id || AVATAR_PRESETS[0].id
  );
  const [customGlyph, setCustomGlyph] = useState<string>(
    () => existingToken?.glyph || getDefaultAvatarGlyph(currentUser.name, currentUser.email)
  );
  const [photoDraft, setPhotoDraft] = useState<string>(() => existingDirectPhoto);
  const [photoLinkInput, setPhotoLinkInput] = useState<string>(() =>
    existingDirectPhoto && !existingDirectPhoto.startsWith('data:') ? existingDirectPhoto : ''
  );
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const token =
      parseCustomAvatarToken(currentUser.avatarUrl) ||
      parseCustomAvatarToken(currentUser.photoUrl);
    const directImg = isDirectImagePhotoUrl(currentUser.photoUrl)
      ? (currentUser.photoUrl || '').trim()
      : isDirectImagePhotoUrl(currentUser.avatarUrl)
      ? (currentUser.avatarUrl || '').trim()
      : '';

    setMode(directImg ? 'photo' : 'initials');
    setSelectedPresetId(token?.preset.id || AVATAR_PRESETS[0].id);
    setCustomGlyph(token?.glyph || getDefaultAvatarGlyph(currentUser.name, currentUser.email));
    setPhotoDraft(directImg);
    setPhotoLinkInput(directImg && !directImg.startsWith('data:') ? directImg : '');
    setProcessingImage(false);
    setSaving(false);
    setError('');
  }, [isOpen, currentUser.avatarUrl, currentUser.photoUrl, currentUser.name, currentUser.email]);

  if (!isOpen) return null;

  const currentToken = encodeCustomAvatarToken(
    selectedPresetId,
    customGlyph.trim() || getDefaultAvatarGlyph(currentUser.name, currentUser.email)
  );

  const previewPhotoUrl = mode === 'photo' ? photoDraft.trim() : '';
  const previewAvatarUrl = currentToken;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WEBP).');
      return;
    }
    setError('');
    setProcessingImage(true);
    try {
      const compressed = await compressAvatarImageFile(file);
      setPhotoDraft(compressed);
      setPhotoLinkInput('');
      setMode('photo');
    } catch {
      setError('تعذر معالجة الصورة المختارة، جرب صورة أخرى أو رابطاً مباشراً.');
    } finally {
      setProcessingImage(false);
    }
  };

  const handleApplyLink = () => {
    const clean = photoLinkInput.trim();
    if (!clean) {
      setError('اكتب رابط الصورة المباشر أولاً.');
      return;
    }
    if (!/^https?:\/\//i.test(clean) && !clean.startsWith('data:image/')) {
      setError('يرجى إدخال رابط صورة يبدأ بـ https://');
      return;
    }
    setError('');
    setPhotoDraft(clean);
    setMode('photo');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || processingImage) return;

    const finalToken = encodeCustomAvatarToken(
      selectedPresetId,
      customGlyph.trim() || getDefaultAvatarGlyph(currentUser.name, currentUser.email)
    );

    if (mode === 'photo' && !photoDraft.trim()) {
      setError('اختر صورة من جهازك أو ضع رابط صورة، أو اختر وضع الحرف والألوان.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onSave({
        photoUrl: mode === 'photo' ? photoDraft.trim() : '',
        avatarUrl: finalToken,
      });
    } catch {
      setError('تعذر حفظ الصورة الشخصية الآن، حاول مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[165] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      dir="rtl"
      onClick={() => {
        if (!saving && !processingImage) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl relative ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700/80 text-white shadow-black/70'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving || processingImage}
          className={`absolute top-4 left-4 p-2 rounded-xl transition cursor-pointer ${
            isDarkMode
              ? 'text-slate-400 hover:text-white hover:bg-slate-800'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Preview Header */}
        <div className="flex flex-col items-center text-center gap-2.5 mb-5">
          <div className="relative">
            <StudentAvatar
              photoUrl={previewPhotoUrl}
              avatarUrl={previewAvatarUrl}
              name={currentUser.name}
              sizeClass="w-20 h-20"
              ringClass="ring-2 ring-sky-500/80 shadow-xl"
              textClass="text-2xl"
            />
            <span className="absolute -bottom-1 -left-1 w-7 h-7 rounded-full bg-sky-600 text-white flex items-center justify-center border-2 border-slate-900 shadow">
              <Camera className="w-3.5 h-3.5" />
            </span>
          </div>

          <div>
            <h3 className="text-lg font-black">تخصيص الصورة الشخصية</h3>
            <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              اختر حرفاً مميزاً بألوانك أو ارفع صورة لحسابك
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div
          className={`grid grid-cols-2 gap-1.5 p-1 rounded-2xl border mb-5 ${
            isDarkMode ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setMode('initials');
              setError('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'initials'
                ? 'bg-sky-600 text-white shadow'
                : isDarkMode
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>حرف وألوان</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('photo');
              setError('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'photo'
                ? 'bg-sky-600 text-white shadow'
                : isDarkMode
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>صورة خاصة</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'initials' ? (
            <div className="space-y-4">
              <div>
                <label
                  className={`block text-xs font-black mb-1.5 ${
                    isDarkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  الحرف أو الرمز داخل الصورة (حرف أو حرفان):
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={customGlyph}
                  onChange={(e) => setCustomGlyph(e.target.value)}
                  placeholder={getDefaultAvatarGlyph(currentUser.name, currentUser.email)}
                  className={`w-full px-4 py-2.5 text-center text-base font-black tracking-wider rounded-xl border focus:outline-none focus:ring-2 ${
                    isDarkMode
                      ? 'bg-slate-800/90 border-slate-700 text-white focus:border-sky-500 focus:ring-sky-500/25'
                      : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-sky-500 focus:ring-sky-500/20'
                  }`}
                />
              </div>

              <div>
                <div
                  className={`text-xs font-black mb-2 ${
                    isDarkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  اختر تدرج اللون:
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {AVATAR_PRESETS.map((preset) => {
                    const selected = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        className="flex flex-col items-center gap-1 cursor-pointer group"
                      >
                        <div
                          data-keep-circle="true"
                          style={{ background: preset.bgStyle, color: preset.textColor }}
                          className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-black shadow transition ${
                            selected
                              ? isDarkMode
                                ? 'ring-2 ring-offset-2 ring-offset-slate-900 ring-white scale-110'
                                : 'ring-2 ring-offset-2 ring-offset-white ring-slate-900 scale-110'
                              : 'opacity-85 group-hover:opacity-100 group-hover:scale-105'
                          }`}
                        >
                          {selected ? (
                            <Check className="w-4 h-4 stroke-[3]" />
                          ) : (
                            customGlyph.trim() || getDefaultAvatarGlyph(currentUser.name, currentUser.email)
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-bold truncate max-w-full ${
                            selected
                              ? 'text-sky-400'
                              : isDarkMode
                              ? 'text-slate-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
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
                disabled={processingImage}
                className={`w-full py-3.5 px-4 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-black transition cursor-pointer ${
                  isDarkMode
                    ? 'border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/15 text-sky-300'
                    : 'border-sky-400 bg-sky-50 hover:bg-sky-100 text-sky-700'
                }`}
              >
                {processingImage ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تجهيز وضغط الصورة...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>اختيار صورة من جهازك أو الاستوديو</span>
                  </>
                )}
              </button>

              <div className="space-y-1.5">
                <label
                  className={`block text-[11px] font-bold ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  أو ضع رابط صورة مباشر:
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 absolute top-3 right-3" />
                    <input
                      type="url"
                      dir="ltr"
                      value={photoLinkInput}
                      onChange={(e) => setPhotoLinkInput(e.target.value)}
                      placeholder="https://example.com/avatar.jpg"
                      className={`w-full pr-9 pl-3 py-2 text-xs font-bold rounded-xl border focus:outline-none focus:ring-2 ${
                        isDarkMode
                          ? 'bg-slate-800/90 border-slate-700 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-sky-500/25'
                          : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500/20'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyLink}
                    className={`px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer shrink-0 ${
                      isDarkMode
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-sky-700'
                    }`}
                  >
                    معاينة
                  </button>
                </div>
              </div>

              {photoDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDraft('');
                    setPhotoLinkInput('');
                    setMode('initials');
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-400 hover:text-rose-300 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إزالة الصورة والعودة لأفاتار الحرف</span>
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving || processingImage}
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الصورة الشخصية'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={saving || processingImage}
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
