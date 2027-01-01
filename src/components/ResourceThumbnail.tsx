import React, { useEffect, useMemo, useState } from 'react';
import { Folder } from 'lucide-react';
import { ResourceItem } from '../types';
import { getImageProxyUrl, normalizeDirectExternalImageUrl } from '../utils/courseCoversCache';

export type ResourceImageSourceLike = Partial<ResourceItem> & {
  image?: string;
  coverImage?: string;
  coverUrl?: string;
  thumbnailUrl?: string;
  iconUrl?: string;
  mediaUrl?: string;
};

export function extractResourceImageRawUrl(resource?: ResourceImageSourceLike | null): string {
  if (!resource) return '';
  const candidates = [
    resource.imageUrl,
    resource.coverImage,
    resource.coverUrl,
    resource.thumbnailUrl,
    resource.image,
    resource.iconUrl,
    resource.mediaUrl,
  ];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
  }
  return '';
}

interface ResourceThumbnailProps {
  resource?: ResourceImageSourceLike | null;
  alt?: string;
  sizeClass?: string;
  roundedClass?: string;
  fallbackText?: string;
  isActive?: boolean;
  isDarkMode?: boolean;
  className?: string;
}

export const ResourceThumbnail: React.FC<ResourceThumbnailProps> = ({
  resource,
  alt = '',
  sizeClass = 'w-6 h-6',
  roundedClass = 'rounded-md',
  fallbackText,
  isActive = false,
  isDarkMode = true,
  className = '',
}) => {
  const rawUrl = extractResourceImageRawUrl(resource);

  const candidates = useMemo(() => {
    if (!rawUrl) return [] as string[];
    const list: string[] = [];
    const pushUnique = (u?: string) => {
      const clean = (u || '').trim();
      if (clean && !list.includes(clean)) list.push(clean);
    };

    const normalized = normalizeDirectExternalImageUrl(rawUrl);
    pushUnique(normalized);
    pushUnique(rawUrl);

    if (
      normalized &&
      (normalized.startsWith('http://') || normalized.startsWith('https://')) &&
      !normalized.startsWith('data:') &&
      !normalized.startsWith('blob:')
    ) {
      pushUnique(getImageProxyUrl(normalized));
    }
    return list;
  }, [rawUrl]);

  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [rawUrl]);

  const activeSrc = candidates[candidateIdx];

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => {
          setCandidateIdx((prev) => prev + 1);
        }}
        className={`${sizeClass} ${roundedClass} object-cover shrink-0 border border-white/20 bg-black/15 ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${roundedClass} inline-flex items-center justify-center shrink-0 text-[10px] font-bold tabular-nums border ${
        isActive
          ? 'bg-white/20 border-white/30 text-white'
          : isDarkMode
          ? 'bg-[#070B14] border-[#1E3A5F] text-[#94A3B8]'
          : 'bg-slate-100 border-slate-200 text-slate-600'
      } ${className}`}
    >
      {fallbackText ? fallbackText : <Folder className="w-3.5 h-3.5" />}
    </span>
  );
};
