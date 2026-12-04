import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GalleryPhoto } from '../services/driveFolder';

interface MinimalLightboxProps {
  photos: GalleryPhoto[];
  index: number | null;
  onClose: () => void;
  onChangeIndex: (newIndex: number) => void;
  darkMode: boolean;
}

export function MinimalLightbox({
  photos,
  index,
  onClose,
  onChangeIndex,
  darkMode
}: MinimalLightboxProps) {
  const [fallbackIdx, setFallbackIdx] = useState(0);

  useEffect(() => {
    setFallbackIdx(0);
  }, [index, photos]);

  useEffect(() => {
    if (index === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        onChangeIndex((index + 1) % photos.length);
      } else if (e.key === 'ArrowLeft') {
        onChangeIndex((index - 1 + photos.length) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [index, photos.length, onClose, onChangeIndex]);

  if (index === null || !photos[index]) return null;

  const photo = photos[index];
  const candidateUrls = [photo.fullUrl, photo.image, ...photo.fallbacks].filter(Boolean);
  const activeSrc = candidateUrls[Math.min(fallbackIdx, candidateUrls.length - 1)] || photo.image;

  const btnStyle = darkMode
    ? 'bg-white/10 hover:bg-white/20 text-white border-white/10'
    : 'bg-black/[0.06] hover:bg-black/[0.12] text-zinc-900 border-black/[0.06]';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center backdrop-blur-2xl transition-colors duration-300 ${
        darkMode ? 'bg-black/90' : 'bg-[#F5F4F0]/94'
      }`}
      onClick={onClose}
    >
      {/* Top-Right Close Button */}
      <button
        type="button"
        aria-label="Close"
        onClick={e => {
          e.stopPropagation();
          onClose();
        }}
        className={`fixed top-6 right-6 z-10 w-10 h-10 rounded-full border flex items-center justify-center backdrop-blur-md transition-all active:scale-95 ${btnStyle}`}
      >
        <X className="w-4 h-4" />
      </button>

      {/* Previous */}
      {photos.length > 1 && (
        <button
          type="button"
          aria-label="Previous"
          onClick={e => {
            e.stopPropagation();
            onChangeIndex((index - 1 + photos.length) % photos.length);
          }}
          className={`fixed left-4 sm:left-8 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-md transition-all active:scale-95 z-10 ${btnStyle}`}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {/* High-Resolution Photograph */}
      <div
        className="relative max-w-[86vw] max-h-[82vh] flex items-center justify-center"
        onClick={e => e.stopPropagation()}
      >
        <img
          key={photo.id}
          src={activeSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => {
            if (fallbackIdx < candidateUrls.length - 1) {
              setFallbackIdx(i => i + 1);
            }
          }}
          className="max-w-[84vw] max-h-[82vh] w-auto h-auto object-contain rounded-3xl shadow-[0_32px_90px_rgba(0,0,0,0.28)] transition-opacity duration-300"
        />
      </div>

      {/* Next */}
      {photos.length > 1 && (
        <button
          type="button"
          aria-label="Next"
          onClick={e => {
            e.stopPropagation();
            onChangeIndex((index + 1) % photos.length);
          }}
          className={`fixed right-4 sm:right-8 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-md transition-all active:scale-95 z-10 ${btnStyle}`}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}

      {/* Pure Visual Hairline Tick Strip (Zero Text / Zero Numbers) */}
      {photos.length > 1 && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-1 sm:gap-1.5 max-w-[88vw] overflow-x-auto no-scrollbar px-3 py-1"
          onClick={e => e.stopPropagation()}
        >
          {photos.map((p, idx) => {
            const active = idx === index;
            return (
              <button
                key={p.id}
                type="button"
                aria-label="Jump to photo"
                onClick={() => onChangeIndex(idx)}
                className="group py-2 px-0.5 flex items-center justify-center shrink-0 focus:outline-none"
              >
                <span
                  className={`block w-0.5 rounded-full transition-all duration-250 ${
                    active
                      ? darkMode
                        ? 'h-4.5 bg-white'
                        : 'h-4.5 bg-zinc-900'
                      : darkMode
                        ? 'h-2 bg-white/25 group-hover:bg-white/65 group-hover:h-3'
                        : 'h-2 bg-zinc-900/22 group-hover:bg-zinc-900/60 group-hover:h-3'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
