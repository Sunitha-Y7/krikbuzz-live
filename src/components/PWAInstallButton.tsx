import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const dialogRef = useFocusTrap<HTMLDivElement>(showIOSGuide, () => setShowIOSGuide(false));

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 font-display font-extrabold uppercase tracking-[0.1em] transition-colors whitespace-nowrap shrink-0 bg-[#C4B5FD] text-[#100D1C] hover:bg-[#D8CBFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8FAFC] ${
          compact ? 'px-3.5 min-h-[38px] text-xs' : 'px-5 min-h-[42px] text-sm'
        }`}
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 border border-[#342A49] px-3.5 min-h-[38px] text-xs font-bold uppercase tracking-[0.1em] text-[#F8FAFC] hover:border-[#C4B5FD] hover:text-[#C4B5FD] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#100D1C]/88 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div
              ref={dialogRef}
              tabIndex={-1}
              className="w-full max-w-sm border border-[#342A49] bg-[#1C172B] p-6 outline-none"
            >
              <div className="flex items-center justify-between mb-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-xl font-extrabold uppercase tracking-wide text-[#F8FAFC]"
                >
                  Add Krikbuzz Live
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation instructions"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#B5AACB] hover:text-[#F8FAFC] hover:bg-[#29213D]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-[#B5AACB]">
                <li>1. Tap the Share icon in the Safari browser bar.</li>
                <li>2. Scroll down and select Add to Home Screen.</li>
                <li>3. Launch Krikbuzz Live anytime from your home screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full bg-[#C4B5FD] text-[#100D1C] min-h-[42px] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
