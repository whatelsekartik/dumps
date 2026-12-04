import { useState } from 'react';
import type { GalleryPhoto } from '../services/driveFolder';

interface MinimalGridProps {
  photos: GalleryPhoto[];
  activeIndex: number;
  onSelectPhoto: (index: number) => void;
  onOpenLightbox: (index: number) => void;
  darkMode: boolean;
  onPhotoError?: (photo: GalleryPhoto) => void;
}

function GridPhotoTile({
  photo,
  isActive,
  onClick,
  onDoubleClick,
  onDead,
  darkMode
}: {
  photo: GalleryPhoto;
  isActive: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
  onDead?: () => void;
  darkMode: boolean;
}) {
  const candidates = [photo.thumbnail, photo.image, ...photo.fallbacks].filter(Boolean);
  const [srcIndex, setSrcIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const src = candidates[Math.min(srcIndex, candidates.length - 1)] || photo.image;

  return (
    <button
      type="button"
      aria-label="Inspect photo"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`group relative aspect-[3/4] w-full rounded-3xl overflow-hidden transition-all duration-300 focus:outline-none ${
        isActive
          ? darkMode
            ? 'ring-2 ring-white/80 scale-[0.99]'
            : 'ring-2 ring-zinc-900/80 scale-[0.99]'
          : 'hover:scale-[1.015]'
      } ${darkMode ? 'bg-white/[0.04]' : 'bg-black/[0.04]'}`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (srcIndex < candidates.length - 1) {
            setSrcIndex(i => i + 1);
          } else if (navigator.onLine !== false) {
            // Every source failed: let the app evict this dead tile
            onDead?.();
          }
        }}
        className={`w-full h-full object-cover transition-all duration-500 group-hover:scale-105 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </button>
  );
}

export function MinimalGrid({
  photos,
  activeIndex,
  onSelectPhoto,
  onOpenLightbox,
  onPhotoError,
  darkMode
}: MinimalGridProps) {
  return (
    <div className="w-full h-full overflow-y-auto no-scrollbar px-8 sm:px-14 pt-20 pb-28">
      <div className="max-w-6xl mx-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-6">
        {photos.map((photo, idx) => (
          <GridPhotoTile
            key={photo.id}
            photo={photo}
            isActive={idx === activeIndex}
            darkMode={darkMode}
            onClick={() => onOpenLightbox(idx)}
            onDoubleClick={() => onSelectPhoto(idx)}
            onDead={() => onPhotoError?.(photo)}
          />
        ))}
      </div>
    </div>
  );
}
