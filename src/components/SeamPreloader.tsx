import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark.tsx';

const SEEN_STORAGE_KEY = 'krikbuzz-preloader-seen';

function shouldShowPreloader(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  try {
    return localStorage.getItem(SEEN_STORAGE_KEY) !== '1';
  } catch {
    return false;
  }
}

/**
 * First-visit-only spinning seam preloader (< 1 second total).
 * Never blocks on video, API, or WebSocket data.
 */
export function SeamPreloader() {
  const [visible, setVisible] = useState<boolean>(() => shouldShowPreloader());
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) return;

    try {
      localStorage.setItem(SEEN_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }

    const fadeTimer = window.setTimeout(() => setFading(true), 620);
    const hideTimer = window.setTimeout(() => setVisible(false), 840);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F5F3FF] dark:bg-[#100D1C] transition-opacity duration-200 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center gap-4">
        <BrandMark className="w-16 h-16" tile={false} spinSeam />
        <p className="font-display text-3xl font-bold uppercase tracking-[0.08em] text-[#201633] dark:text-[#F8FAFC] leading-none">
          Krikbuzz{' '}
          <span className="text-[#6D28D9] dark:text-[#C4B5FD]">Live</span>
        </p>
        <div className="h-[2px] w-16 bg-[#DDD6FE] dark:bg-[#342A49] overflow-hidden">
          <div className="h-full w-full bg-[#6D28D9] dark:bg-[#C4B5FD] origin-left animate-pulse" />
        </div>
      </div>
    </div>
  );
}
