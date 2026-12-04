import { LayoutGrid, Moon, RotateCcw, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircularGallery, type CircularGalleryHandle } from './Component';
import { CurvedArcIcon, FlatStripIcon, GoogleDriveEmblem } from './components/Icons';
import { MinimalGrid } from './components/MinimalGrid';
import { MinimalLightbox } from './components/MinimalLightbox';
import {
  DRIVE_FOLDER_URL,
  INITIAL_DRIVE_PHOTOS,
  fetchLiveDriveFolderPhotos,
  type GalleryPhoto
} from './services/driveFolder';

type ViewMode = 'curved' | 'flat' | 'grid';

export default function App() {
  const galleryRef = useRef<CircularGalleryHandle>(null);

  const [photos, setPhotos] = useState<GalleryPhoto[]>(INITIAL_DRIVE_PHOTOS);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('curved');
  const [arcBend, setArcBend] = useState(3.4);
  const [darkMode, setDarkMode] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const photosRef = useRef(photos);
  const refreshingRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Sync dark class on root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Re-check the public Drive folder; replaces the photo list when files were added/removed.
  const syncWithDrive = useCallback(async (): Promise<boolean> => {
    const currentIds = photosRef.current.map(p => p.id);
    const updated = await fetchLiveDriveFolderPhotos(currentIds);
    if (updated && updated.length > 0) {
      setPhotos(updated);
      return true;
    }
    return false;
  }, []);

  // Silent check on first load
  useEffect(() => {
    void syncWithDrive();
  }, [syncWithDrive]);

  // Refresh button: pull the latest folder contents, then glide back to the first frame
  const handleRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsRefreshing(true);
    const startedAt = performance.now();

    try {
      await syncWithDrive();
    } catch {
      // Offline / relays unreachable: silently keep the current photos
    }

    galleryRef.current?.reset();

    // Keep the spin visible long enough to read as feedback
    const remaining = Math.max(0, 650 - (performance.now() - startedAt));
    refreshTimerRef.current = window.setTimeout(() => {
      refreshingRef.current = false;
      setIsRefreshing(false);
    }, remaining);
  }, [syncWithDrive]);

  // Evict photos whose every URL failed (deleted/private files) so no blank card lingers
  const handlePhotoError = useCallback((imageUrl: string) => {
    setPhotos(prev => {
      const next = prev.filter(p => p.image !== imageUrl);
      return next.length === prev.length ? prev : next;
    });
  }, []);

  // Keep indices valid when the photo list shrinks (eviction / sync)
  useEffect(() => {
    setActiveIndex(i => Math.min(i, Math.max(0, photos.length - 1)));
    setLightboxIndex(i => {
      if (i === null) return null;
      if (photos.length === 0) return null;
      return Math.min(i, photos.length - 1);
    });
  }, [photos.length]);

  // Clear any pending refresh-spinner timer on unmount
  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  // Keyboard navigation when lightbox is closed
  useEffect(() => {
    if (lightboxIndex !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        galleryRef.current?.next();
      } else if (e.key === 'ArrowLeft') {
        galleryRef.current?.prev();
      } else if (e.key === 'Home') {
        galleryRef.current?.reset();
      } else if (e.key === 'r' || e.key === 'R') {
        void handleRefresh();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, handleRefresh]);

  const galleryItems = useMemo(
    () =>
      photos.map(p => ({
        image: p.image,
        fallbacks: p.fallbacks,
        text: ''
      })),
    [photos]
  );

  const effectiveBend = viewMode === 'flat' ? 0 : arcBend;

  const pillSurfaceClass = darkMode
    ? 'bg-zinc-900/78 border-white/[0.08] text-zinc-200 shadow-[0_12px_40px_rgba(0,0,0,0.55)]'
    : 'bg-white/80 border-black/[0.06] text-zinc-800 shadow-[0_12px_40px_rgba(0,0,0,0.07)]';

  const stageSurfaceClass = darkMode
    ? 'bg-[#111114] shadow-[0_40px_110px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.05]'
    : 'bg-[#ECEAE4]/70 shadow-[0_40px_100px_rgba(0,0,0,0.055)] ring-1 ring-black/[0.04]';

  return (
    <main
      className={`relative w-screen h-screen flex items-center justify-center overflow-hidden transition-colors duration-500 ${
        darkMode ? 'bg-[#09090B]' : 'bg-[#F5F4F0]'
      }`}
    >
      {/* Sole Link: Direct Google Drive Folder Reference (Zero Text) */}
      <a
        href={DRIVE_FOLDER_URL}
        target="_blank"
        rel="noopener noreferrer"
        title={DRIVE_FOLDER_URL}
        aria-label={DRIVE_FOLDER_URL}
        className={`fixed top-6 left-6 z-30 w-11 h-11 rounded-full border backdrop-blur-xl flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 ${pillSurfaceClass}`}
      >
        <GoogleDriveEmblem className="w-4.5 h-4.5" colored />
      </a>

      {/* Architectural Minimalist Gallery Frame */}
      <div
        className={`w-[93vw] h-[84vh] sm:w-[92vw] sm:h-[82vh] relative rounded-[40px] overflow-hidden transition-colors duration-500 ${stageSurfaceClass}`}
      >
        {/* Subtle radial gallery spotlight */}
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            darkMode
              ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.045),transparent_70%)]'
              : 'bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.65),transparent_72%)]'
          }`}
        />

        {viewMode === 'grid' ? (
          <MinimalGrid
            photos={photos}
            activeIndex={activeIndex}
            darkMode={darkMode}
            onOpenLightbox={idx => setLightboxIndex(idx)}
            onPhotoError={photo => handlePhotoError(photo.image)}
            onSelectPhoto={idx => {
              setActiveIndex(idx);
              setViewMode('curved');
              window.setTimeout(() => galleryRef.current?.scrollToIndex(idx), 60);
            }}
          />
        ) : (
          <div className="w-full h-full p-4 sm:p-10">
            <CircularGallery
              ref={galleryRef}
              items={galleryItems}
              bend={effectiveBend}
              showText={false}
              borderRadius={0.075}
              scrollEase={0.038}
              scrollSpeed={2.3}
              darkMode={darkMode}
              onActiveIndexChange={setActiveIndex}
              onItemOpen={idx => setLightboxIndex(idx)}
              onItemError={(_idx, item) => handlePhotoError(item.image)}
            />
          </div>
        )}

        {/* Film-Tick Scrubbing Hairlines (Pure Visual Index Indicator — Zero Text / Numbers) */}
        {viewMode !== 'grid' && photos.length > 1 && (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 sm:gap-1.5 max-w-[82vw] overflow-x-auto no-scrollbar px-3 py-1">
            {photos.map((photo, idx) => {
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={photo.id}
                  type="button"
                  aria-label="Glide to frame"
                  onClick={() => galleryRef.current?.scrollToIndex(idx)}
                  className="group py-1.5 px-0.5 flex items-center justify-center shrink-0 focus:outline-none"
                >
                  <span
                    className={`block w-0.5 rounded-full transition-all duration-300 ${
                      isCurrent
                        ? darkMode
                          ? 'h-4 bg-white'
                          : 'h-4 bg-zinc-900'
                        : darkMode
                          ? 'h-2 bg-white/25 group-hover:bg-white/60 group-hover:h-3'
                          : 'h-2 bg-zinc-900/22 group-hover:bg-zinc-900/55 group-hover:h-3'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom Minimalist Floating Icon Capsule (Zero Text) */}
        <div
          className={`absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-full border backdrop-blur-xl px-2 py-1.5 transition-all duration-300 ${pillSurfaceClass}`}
        >
          {/* Curved Circular WebGL Mode */}
          <button
            type="button"
            aria-label="Curved circular gallery"
            onClick={() => setViewMode('curved')}
            className={`w-8.5 h-8.5 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              viewMode === 'curved'
                ? darkMode
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-white'
                : 'opacity-55 hover:opacity-100'
            }`}
          >
            <CurvedArcIcon className="w-4 h-4" />
          </button>

          {/* Flat Filmstrip WebGL Mode */}
          <button
            type="button"
            aria-label="Flat filmstrip gallery"
            onClick={() => setViewMode('flat')}
            className={`w-8.5 h-8.5 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              viewMode === 'flat'
                ? darkMode
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-white'
                : 'opacity-55 hover:opacity-100'
            }`}
          >
            <FlatStripIcon className="w-4 h-4" />
          </button>

          {/* Contact Sheet Grid Mode */}
          <button
            type="button"
            aria-label="Contact sheet grid"
            onClick={() => setViewMode('grid')}
            className={`w-8.5 h-8.5 rounded-full flex items-center justify-center transition-all active:scale-95 ${
              viewMode === 'grid'
                ? darkMode
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-white'
                : 'opacity-55 hover:opacity-100'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>

          {/* Live Curvature Hairline Slider (visible in Curved WebGL mode) */}
          {viewMode === 'curved' && (
            <>
              <div className="w-px h-4 bg-current opacity-12 mx-1" />
              <div className="px-1.5 flex items-center">
                <input
                  type="range"
                  min="-4.5"
                  max="4.5"
                  step="0.1"
                  value={arcBend}
                  aria-label="Adjust circular bend intensity"
                  onChange={e => setArcBend(parseFloat(e.target.value))}
                  className="minimal-range w-14"
                />
              </div>
            </>
          )}

          <div className="w-px h-4 bg-current opacity-12 mx-1" />

          {/* Refresh: re-check the Drive folder for added/removed photos, then reset scroll */}
          <button
            type="button"
            aria-label="Refresh photos from Google Drive"
            disabled={isRefreshing}
            onClick={() => void handleRefresh()}
            className="w-8.5 h-8.5 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 transition-all active:scale-90 disabled:opacity-100"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          {/* Daylight / Darkroom Atmosphere Toggle */}
          <button
            type="button"
            aria-label="Toggle darkroom mode"
            onClick={() => setDarkMode(d => !d)}
            className="w-8.5 h-8.5 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 transition-all active:scale-90"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Full-Screen Textless Photo Lightbox */}
      <MinimalLightbox
        photos={photos}
        index={lightboxIndex}
        darkMode={darkMode}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={idx => {
          setLightboxIndex(idx);
          setActiveIndex(idx);
          galleryRef.current?.scrollToIndex(idx);
        }}
      />
    </main>
  );
}
