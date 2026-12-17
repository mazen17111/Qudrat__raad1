import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { BackgroundSurfacePalette } from '../utils/backgroundTheme';

interface PortalRefreshButtonProps {
  onRefresh: () => Promise<void> | void;
  isDarkMode: boolean;
  bgSurface?: BackgroundSurfacePalette | null;
}

export const PortalRefreshButton: React.FC<PortalRefreshButtonProps> = ({
  onRefresh,
  isDarkMode,
  bgSurface,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleClick = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.resolve(onRefresh());
    } finally {
      window.setTimeout(() => setIsRefreshing(false), 450);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isRefreshing}
      style={
        bgSurface
          ? {
              backgroundColor: bgSurface.menuItemBg,
              borderColor: bgSurface.menuBorder,
              color: bgSurface.textPrimary,
            }
          : undefined
      }
      className={`p-2 rounded-xl border transition cursor-pointer disabled:opacity-70 ${
        bgSurface
          ? 'hover:opacity-90'
          : isDarkMode
          ? 'bg-[#101726] border-slate-800 text-emerald-300 hover:border-slate-600'
          : 'bg-slate-50 border-slate-200 text-emerald-700 hover:bg-slate-100'
      }`}
      title="تحديث المحتوى والبث المباشر"
      aria-label="تحديث المحتوى والبث المباشر"
    >
      <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
    </button>
  );
};
