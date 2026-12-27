import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
import type { EventFlashPayload } from './EventBurstAlert.tsx';

/**
 * 90-frame MS Dhoni helicopter-shot WebP sequence paths.
 * Original 1280x720 sequence loaded from `/public/hero/frames/`.
 */
export const HERO_FRAME_COUNT = 90;
export const HERO_POSTER_SRC = '/hero/poster.webp';
export const heroFrameUrl = (index: number): string =>
  `/hero/frames/frame-${String(index).padStart(3, '0')}.webp`;

interface HelicopterHeroProps {
  battingTeamShort: string;
  runs: number;
  wickets: number;
  overs: string;
  maxOvers: number;
  runRate: number;
  tournament: string;
  isFreshLive: boolean;
  connLabel: string;
  eventFlash: EventFlashPayload | null;
  onExploreLive: () => void;
  onJumpToScore: () => void;
}

const EASE_BROADCAST = [0.22, 1, 0.36, 1] as const;

type DecodedFrame = {
  source: CanvasImageSource;
  width: number;
  height: number;
  isBitmap: boolean;
};

function shouldUseStaticPoster(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  if (nav.connection?.saveData) return true;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  return false;
}

/**
 * Draw an image/bitmap onto a 2D canvas replicating CSS `object-fit: cover`
 * with exact focal coordinates so MS Dhoni stays framed cleanly at any aspect ratio.
 */
function drawCover(
  ctx: CanvasRenderingContext2D,
  frame: DecodedFrame,
  canvasW: number,
  canvasH: number,
  focalX: number,
  focalY: number
): void {
  const imgRatio = frame.width / frame.height;
  const canvasRatio = canvasW / canvasH;

  let drawW: number;
  let drawH: number;
  if (canvasRatio > imgRatio) {
    drawW = canvasW;
    drawH = canvasW / imgRatio;
  } else {
    drawH = canvasH;
    drawW = canvasH * imgRatio;
  }

  const offsetX = (canvasW - drawW) * focalX;
  const offsetY = (canvasH - drawH) * focalY;

  ctx.drawImage(frame.source, offsetX, offsetY, drawW, drawH);
}

/**
 * Full-viewport cinematic scroll-driven helicopter-shot hero.
 * Renders pre-decoded GPU bitmaps onto a <canvas> backing buffer so every
 * scroll transition paints synchronously with zero black flashes or glitches.
 */
export function HelicopterHero({
  battingTeamShort,
  runs,
  wickets,
  overs,
  maxOvers,
  runRate,
  tournament,
  isFreshLive,
  connLabel,
  eventFlash,
  onExploreLive,
  onJumpToScore,
}: HelicopterHeroProps) {
  const trackRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const copyWrapRef = useRef<HTMLDivElement | null>(null);

  const prefersReducedMotion = useReducedMotion();
  const [staticFallback, setStaticFallback] = useState<boolean>(false);
  const [canvasHasFrame, setCanvasHasFrame] = useState<boolean>(false);

  useEffect(() => {
    setStaticFallback(shouldUseStaticPoster());
  }, []);

  const sequenceActive = !prefersReducedMotion && !staticFallback;

  useEffect(() => {
    if (!sequenceActive) return;

    const canvas = canvasRef.current;
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!canvas || !track || !stage) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let cancelled = false;
    let isHeroVisible = true;
    let rafId: number | null = null;

    // Decode state with bounded nearest-frame GPU memory cache
    const loadingSet = new Set<number>();
    const readyFrames = new Map<number, DecodedFrame>();
    let failedCount = 0;
    const isNarrowViewport = window.innerWidth < 768;
    const MAX_CACHED_FRAMES = isNarrowViewport ? 10 : 18;
    const PREFETCH_RADIUS = isNarrowViewport ? 3 : 6;

    // Canvas pixel dimensions & focal point
    let viewW = 0;
    let viewH = 0;
    let dpr = 1;
    let focalX = 0.62;
    let focalY = 0.18;

    // Smooth scroll interpolation state
    let targetProgress = 0;
    let smoothProgress = 0;
    let lastDrawnIdx = -1;
    let lastDrawnDist = Infinity;
    let hasPaintedFrame = false;

    const measureCanvas = () => {
      const rect = stage.getBoundingClientRect();
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      if (nextW !== viewW || nextH !== viewH || nextDpr !== dpr) {
        viewW = nextW;
        viewH = nextH;
        dpr = nextDpr;
        canvas.width = Math.round(viewW * dpr);
        canvas.height = Math.round(viewH * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        focalX = viewW < 640 ? 0.67 : 0.62;
        focalY = viewW < 640 ? 0.22 : 0.18;
        // Pre-fill with dark lavender ground so an unpainted buffer never flashes pure black
        if (!hasPaintedFrame) {
          ctx.fillStyle = '#100D1C';
          ctx.fillRect(0, 0, viewW, viewH);
        }
        // Force redraw on next paint after resize
        lastDrawnIdx = -1;
        lastDrawnDist = Infinity;
      }
    };

    const computeTargetProgress = (): number => {
      const rect = track.getBoundingClientRect();
      const travel = Math.max(1, track.offsetHeight - stage.offsetHeight);
      return Math.max(0, Math.min(1, -rect.top / travel));
    };

    const paintNearest = (wantedIdx: number, force = false) => {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const idx of readyFrames.keys()) {
        const dist = Math.abs(idx - wantedIdx);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
      if (bestIdx < 0) return;

      // Only redraw if we got a better frame, the index changed, or forced (resize)
      if (!force && bestIdx === lastDrawnIdx && bestDist >= lastDrawnDist) return;

      const frame = readyFrames.get(bestIdx);
      if (!frame) return;

      drawCover(ctx, frame, viewW, viewH, focalX, focalY);
      lastDrawnIdx = bestIdx;
      lastDrawnDist = bestDist;

      if (!hasPaintedFrame) {
        hasPaintedFrame = true;
        setCanvasHasFrame(true);
      }
    };

    const evictFarthestFrames = (anchorIdx: number) => {
      while (readyFrames.size > MAX_CACHED_FRAMES) {
        let farthestIdx = -1;
        let farthestDist = -1;
        for (const idx of readyFrames.keys()) {
          if (idx === lastDrawnIdx || idx === anchorIdx) continue;
          const dist = Math.abs(idx - anchorIdx);
          if (dist > farthestDist) {
            farthestDist = dist;
            farthestIdx = idx;
          }
        }
        if (farthestIdx < 0) break;
        const evicted = readyFrames.get(farthestIdx);
        if (evicted?.isBitmap) {
          (evicted.source as ImageBitmap).close();
        }
        readyFrames.delete(farthestIdx);
      }
    };

    const decodeFrame = async (index: number): Promise<void> => {
      if (cancelled || index < 0 || index >= HERO_FRAME_COUNT) return;
      if (readyFrames.has(index) || loadingSet.has(index)) return;
      loadingSet.add(index);

      try {
        const res = await fetch(heroFrameUrl(index), { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;

        let decoded: DecodedFrame;
        if (typeof createImageBitmap === 'function') {
          const bitmap = await createImageBitmap(blob);
          if (cancelled) {
            bitmap.close();
            return;
          }
          decoded = {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            isBitmap: true,
          };
        } else {
          const objectUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.decoding = 'async';
          img.src = objectUrl;
          await img.decode();
          URL.revokeObjectURL(objectUrl);
          if (cancelled) return;
          decoded = {
            source: img,
            width: img.naturalWidth,
            height: img.naturalHeight,
            isBitmap: false,
          };
        }

        const wanted = Math.round(smoothProgress * (HERO_FRAME_COUNT - 1));
        readyFrames.set(index, decoded);
        evictFarthestFrames(wanted);

        // Immediately sharpen the displayed frame if this one is closer to current scroll
        if (Math.abs(index - wanted) < lastDrawnDist || lastDrawnIdx < 0) {
          paintNearest(wanted, true);
        }
      } catch {
        failedCount += 1;
        if (!cancelled && failedCount >= 10 && readyFrames.size === 0) {
          setStaticFallback(true);
        }
      } finally {
        loadingSet.delete(index);
      }
    };

    const prefetchWindowAround = (centerIdx: number) => {
      if (cancelled || !isHeroVisible) return;
      const targets: number[] = [centerIdx];
      for (let d = 1; d <= PREFETCH_RADIUS; d++) {
        if (centerIdx + d < HERO_FRAME_COUNT) targets.push(centerIdx + d);
        if (centerIdx - d >= 0) targets.push(centerIdx - d);
      }
      for (const idx of targets) {
        if (loadingSet.size >= 4) break;
        if (!readyFrames.has(idx) && !loadingSet.has(idx)) {
          void decodeFrame(idx);
        }
      }
    };

    // Warm the initial frame + nearby window without downloading/decoding all 90 into GPU memory at once
    void decodeFrame(0);
    prefetchWindowAround(0);

    const renderFrame = () => {
      rafId = null;
      if (cancelled || !isHeroVisible) return;

      const diff = targetProgress - smoothProgress;
      if (Math.abs(diff) > 0.0005) {
        // Responsive yet silky glide on mouse-wheel ticks & trackpad inertia
        smoothProgress += diff * 0.24;
      } else {
        smoothProgress = targetProgress;
      }

      const wantedIdx = Math.round(smoothProgress * (HERO_FRAME_COUNT - 1));
      paintNearest(wantedIdx);
      prefetchWindowAround(wantedIdx);
      evictFarthestFrames(wantedIdx);

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${smoothProgress.toFixed(4)})`;
      }
      if (copyWrapRef.current) {
        const shiftY = -smoothProgress * 22;
        copyWrapRef.current.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0)`;
      }

      if (Math.abs(targetProgress - smoothProgress) > 0.0005) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const scheduleRender = () => {
      if (!isHeroVisible) return;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onScroll = () => {
      if (!isHeroVisible) return;
      targetProgress = computeTargetProgress();
      scheduleRender();
    };

    const onResize = () => {
      measureCanvas();
      targetProgress = computeTargetProgress();
      paintNearest(Math.round(smoothProgress * (HERO_FRAME_COUNT - 1)), true);
      scheduleRender();
    };

    // Pause animation loop & prefetch work whenever the hero scrolls offscreen
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              const visible = Boolean(entry?.isIntersecting);
              isHeroVisible = visible;
              if (!visible && rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
              } else if (visible) {
                targetProgress = computeTargetProgress();
                scheduleRender();
              }
            },
            { rootMargin: '120px 0px' }
          )
        : null;
    observer?.observe(track);

    // Initial synchronous setup
    measureCanvas();
    targetProgress = computeTargetProgress();
    smoothProgress = targetProgress;
    scheduleRender();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      // Free decoded GPU bitmaps cleanly on unmount
      for (const frame of readyFrames.values()) {
        if (frame.isBitmap) {
          (frame.source as ImageBitmap).close();
        }
      }
      readyFrames.clear();
    };
  }, [sequenceActive]);

  return (
    <section
      ref={trackRef}
      aria-label="MS Dhoni helicopter shot cinematic hero"
      className={`relative w-full overflow-x-clip bg-[#100D1C] text-[#F8FAFC] ${
        sequenceActive ? 'h-[168svh] sm:h-[180svh]' : 'min-h-[84svh]'
      }`}
    >
      <div
        ref={stageRef}
        className={
          sequenceActive
            ? 'sticky top-0 h-[100svh] w-full overflow-hidden bg-[#100D1C]'
            : 'relative min-h-[84svh] w-full overflow-hidden bg-[#100D1C]'
        }
      >
        {/* Static poster always underneath so first paint is instant and never flashes blank */}
        <img
          src={HERO_POSTER_SRC}
          alt="MS Dhoni executing a helicopter shot — promotional archive footage"
          loading="eager"
          decoding="sync"
          className="absolute inset-0 w-full h-full object-cover object-[67%_22%] sm:object-[62%_18%] select-none pointer-events-none"
        />

        {/* Flicker-free GPU canvas drawing pre-decoded WebP bitmaps */}
        {sequenceActive && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className={`absolute inset-0 w-full h-full block transition-opacity duration-200 pointer-events-none ${
              canvasHasFrame ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Crisp lavender-black editorial scrims for text legibility without blurring footage */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(16,13,28,0.92) 0%, rgba(16,13,28,0.68) 28%, rgba(16,13,28,0.14) 56%, rgba(16,13,28,0.0) 76%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-28 pointer-events-none bg-gradient-to-b from-[#100D1C]/82 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-52 sm:h-60 pointer-events-none bg-gradient-to-t from-[#100D1C] via-[#100D1C]/62 to-transparent"
        />
        {/* Subtle lavender-violet ambient rim along the left editorial edge */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 46% 52% at 6% 78%, rgba(139,92,246,0.20), transparent 72%)',
          }}
        />

        {/* Foreground Content: Balanced upper-left editorial title + unclipped live score readout */}
        <div
          ref={copyWrapRef}
          className="relative z-10 h-full w-full px-4 sm:px-6 lg:px-10 xl:px-14 flex flex-col justify-center pt-20 pb-14 sm:pt-24 sm:pb-16 lg:pt-24 lg:pb-16 will-change-transform"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 lg:gap-12 my-auto w-full">
            {/* Editorial Headline Block */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE_BROADCAST }}
              className="max-w-xl lg:-mt-16"
            >
              <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#C4B5FD] mb-3.5">
                <span className="inline-block w-8 h-[1.5px] bg-[#8B5CF6]" aria-hidden="true" />
                <span>{tournament}</span>
              </div>

              <h1 className="font-display font-extrabold uppercase text-[#F8FAFC] leading-[0.86] tracking-[-0.02em] text-[52px] sm:text-[74px] lg:text-[96px]">
                <span className="block">Every Ball.</span>
                <span className="block text-[#C4B5FD]">Every Moment.</span>
              </h1>

              <p className="mt-4 text-base sm:text-lg text-[#D8CBFF] font-normal tracking-wide">
                The game never stops.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={onExploreLive}
                  className="inline-flex items-center gap-2.5 px-6 min-h-[46px] bg-[#C4B5FD] text-[#100D1C] font-display text-base font-extrabold uppercase tracking-[0.1em] hover:bg-[#D8CBFF] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8FAFC]"
                >
                  Explore Live Matches
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onJumpToScore}
                  className="group inline-flex items-center gap-2 py-2 border-b border-[#C4B5FD]/55 hover:border-[#C4B5FD] text-xs font-bold uppercase tracking-[0.14em] text-[#F8FAFC] hover:text-[#C4B5FD] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
                >
                  Live scoreboard
                  <ArrowDown
                    className="w-3.5 h-3.5 transition-transform group-hover:translate-y-0.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </motion.div>

            {/* Right: Integrated cinematic transparent broadcast live score overlay */}
            <motion.button
              type="button"
              onClick={onJumpToScore}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.1, ease: EASE_BROADCAST }}
              aria-label={`Jump to live scoreboard: ${battingTeamShort} ${runs} for ${wickets} in ${overs} overs`}
              className="group relative self-start lg:self-end text-left pl-4 sm:pl-5 py-1.5 pr-2 bg-transparent border-l-2 border-[#C4B5FD]/85 hover:border-[#F8FAFC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
              style={{
                textShadow: '0 2px 18px rgba(16, 13, 28, 0.96), 0 1px 4px rgba(0, 0, 0, 0.92)',
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10"
                style={{
                  background:
                    'radial-gradient(ellipse at 35% 55%, rgba(16, 13, 28, 0.68) 0%, rgba(16, 13, 28, 0.32) 52%, transparent 78%)',
                }}
              />
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#D8CBFF]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isFreshLive ? 'bg-[#FF6482] live-ring' : 'bg-[#FBBF24]'
                  }`}
                  aria-hidden="true"
                />
                <span>{connLabel}</span>
                <span className="text-[#B5AACB]/85">· Simulated</span>
                {eventFlash && (
                  <span
                    className={`ml-1 text-[10px] font-extrabold tracking-[0.18em] ${
                      eventFlash.tone === 'wicket'
                        ? 'text-[#FF6482]'
                        : eventFlash.tone === 'milestone'
                          ? 'text-[#FBBF24]'
                          : eventFlash.tone === 'six'
                            ? 'text-[#C4B5FD]'
                            : 'text-[#34D399]'
                    }`}
                  >
                    {eventFlash.label.split('·')[0].trim()}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
                <span className="font-display text-xl sm:text-2xl font-bold uppercase tracking-[0.08em] text-[#C4B5FD]">
                  {battingTeamShort}
                </span>
                <span
                  key={`${runs}-${wickets}`}
                  className="kb-digit-bump inline-block font-display text-5xl sm:text-6xl font-extrabold leading-[0.88] tracking-[-0.02em] text-[#F8FAFC] min-w-[3.1ch]"
                >
                  {runs}/{wickets}
                </span>
                <span className="font-display text-lg font-medium text-[#D8CBFF]/95">
                  {overs}/{maxOvers} ov
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-[11px] font-medium tracking-wide text-[#D8CBFF]/90 tabular-nums">
                <span>CRR {runRate.toFixed(2)}</span>
                <span className="opacity-45">·</span>
                <span className="group-hover:text-[#C4B5FD] transition-colors inline-flex items-center gap-1">
                  Scoreboard
                  <ArrowDown className="w-3 h-3 transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
                </span>
              </div>
            </motion.button>
          </div>
        </div>

        {/* Visible archive footage attribution */}
        <div className="absolute bottom-3.5 right-4 sm:right-6 lg:right-8 z-20 text-[10px] sm:text-[11px] font-medium tracking-wide text-[#F8FAFC]/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] pointer-events-none select-none">
          Promotional archive · Footage edit: J.Zeditz
        </div>

        {/* Subtle bottom scroll progress hairline */}
        {sequenceActive && (
          <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#342A49] z-20 pointer-events-none" aria-hidden="true">
            <div
              ref={progressBarRef}
              className="h-full w-full origin-left bg-[#C4B5FD]"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
