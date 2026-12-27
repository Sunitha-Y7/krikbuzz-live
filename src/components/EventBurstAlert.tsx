import { useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

export type EventFlashTone = 'four' | 'six' | 'wicket' | 'milestone';

export interface EventFlashPayload {
  id: number;
  label: string;
  sublabel?: string;
  tone: EventFlashTone;
}

interface EventBurstAlertProps {
  eventFlash: EventFlashPayload | null;
}

interface ToneSpec {
  accentHex: string;
  accentBg: string;
  accentText: string;
  glowColor: string;
  kicker: string;
  badgeGlyph: string;
  durationSec: number;
  sparks: string[];
}

const TONE_SPEC: Record<EventFlashTone, ToneSpec> = {
  wicket: {
    accentHex: '#FF6482',
    accentBg: 'bg-[#FF6482] text-[#100D1C]',
    accentText: 'text-[#FF6482]',
    glowColor: 'rgba(255, 100, 130, 0.24)',
    kicker: 'WICKET DOWN',
    badgeGlyph: 'W',
    durationSec: 2.4,
    sparks: ['#FF6482', '#FFFFFF', '#FBBF24'],
  },
  milestone: {
    accentHex: '#FBBF24',
    accentBg: 'bg-[#FBBF24] text-[#100D1C]',
    accentText: 'text-[#FBBF24]',
    glowColor: 'rgba(251, 191, 36, 0.24)',
    kicker: 'MILESTONE',
    badgeGlyph: '50',
    durationSec: 2.8,
    sparks: ['#FBBF24', '#C4B5FD', '#FFFFFF'],
  },
  six: {
    accentHex: '#C4B5FD',
    accentBg: 'bg-[#C4B5FD] text-[#100D1C]',
    accentText: 'text-[#C4B5FD]',
    glowColor: 'rgba(139, 92, 246, 0.28)',
    kicker: 'MAXIMUM',
    badgeGlyph: '6',
    durationSec: 2.0,
    sparks: ['#C4B5FD', '#8B5CF6', '#FFFFFF'],
  },
  four: {
    accentHex: '#34D399',
    accentBg: 'bg-[#34D399] text-[#100D1C]',
    accentText: 'text-[#34D399]',
    glowColor: 'rgba(52, 211, 153, 0.22)',
    kicker: 'BOUNDARY',
    badgeGlyph: '4',
    durationSec: 1.8,
    sparks: ['#34D399', '#C4B5FD', '#FFFFFF'],
  },
};

function buildMicroSparks(seed: number, colors: string[]) {
  return Array.from({ length: 12 }, (_, idx) => {
    const spreadX = (idx % 2 === 0 ? -1 : 1) * (120 + ((idx * 37 + seed * 11) % 105));
    const spreadY = ((idx % 5) - 2) * 18 + ((seed % 3) - 1) * 6;
    const width = idx % 3 === 0 ? 18 : 10;
    return {
      idx,
      tx: spreadX,
      ty: spreadY,
      width,
      color: colors[idx % colors.length],
      delay: (idx % 4) * 0.03,
    };
  });
}

/**
 * Sharp, dark-lavender broadcast event banner for 4, 6, Wicket, and 50/100 milestones.
 * Styled like a live international cricket TV graphic with an angled numeral block,
 * hairline accent frame, animated timer bar, and subtle GPU-composited spark streaks.
 */
export function EventBurstAlert({ eventFlash }: EventBurstAlertProps) {
  const prefersReducedMotion = useReducedMotion();

  const sparks = useMemo(() => {
    if (!eventFlash || prefersReducedMotion) return [];
    return buildMicroSparks(eventFlash.id, TONE_SPEC[eventFlash.tone].sparks);
  }, [eventFlash, prefersReducedMotion]);

  const spec = eventFlash ? TONE_SPEC[eventFlash.tone] : null;
  const isCentury = eventFlash?.tone === 'milestone' && /CENTURY/i.test(eventFlash.label);
  const displayGlyph = isCentury ? '100' : spec?.badgeGlyph ?? '';
  const displayKicker = isCentury ? 'CENTURY' : eventFlash?.tone === 'milestone' ? 'HALF-CENTURY' : spec?.kicker ?? '';
  const cleanTitle = eventFlash
    ? eventFlash.label.replace(/^(WICKET|SIX|FOUR|FIFTY|CENTURY)\s*·\s*/i, '').trim()
    : '';

  return (
    <AnimatePresence>
      {eventFlash && spec && (
        <div
          key={eventFlash.id}
          aria-live="polite"
          role="status"
          className="fixed top-16 sm:top-[68px] inset-x-0 z-50 pointer-events-none flex justify-center px-3 sm:px-6"
        >
          {/* Subtle top stadium broadcast wash */}
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.85, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
              className="fixed inset-x-0 top-0 h-56 pointer-events-none"
              style={{
                background: `radial-gradient(ellipse 55% 80% at 50% 0%, ${spec.glowColor}, transparent 74%)`,
              }}
            />
          )}

          <div className="relative flex items-center justify-center w-full max-w-[540px]">
            {/* Directional broadcast speed-line sparks */}
            {!prefersReducedMotion && (
              <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center overflow-visible">
                {sparks.map((s) => (
                  <motion.span
                    key={s.idx}
                    initial={{ x: 0, y: 0, opacity: 0.95, scaleX: 0.4 }}
                    animate={{
                      x: s.tx,
                      y: s.ty,
                      opacity: [0.95, 0.7, 0],
                      scaleX: [0.4, 1.35, 0.25],
                    }}
                    exit={{ opacity: 0 }}
                    transition={{
                      duration: 0.65,
                      delay: s.delay,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="absolute h-[2px]"
                    style={{
                      width: s.width,
                      backgroundColor: s.color,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Sharp Broadcast Scoreboard Graphic */}
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -16, scale: 0.94 }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : eventFlash.tone === 'wicket'
                    ? { opacity: 1, y: 0, scale: 1, x: [0, -6, 6, -3, 3, 0] }
                    : { opacity: 1, y: 0, scale: 1, x: 0 }
              }
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.96 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.18 }
                  : eventFlash.tone === 'wicket'
                    ? {
                        y: { type: 'spring', stiffness: 460, damping: 24 },
                        scale: { type: 'spring', stiffness: 460, damping: 24 },
                        x: { duration: 0.38, ease: 'easeInOut' },
                        opacity: { duration: 0.14 },
                      }
                    : { type: 'spring', stiffness: 420, damping: 25 }
              }
              className="relative w-full overflow-hidden bg-[#141023]/96 border border-[#342A49] shadow-[0_14px_38px_rgba(0,0,0,0.62)] backdrop-blur-md"
              style={{
                borderTopColor: spec.accentHex,
                borderTopWidth: '2px',
                clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%)',
              }}
            >
              <div className="flex items-stretch min-h-[62px]">
                {/* Left Numeral / Glyph Tile */}
                <div
                  className={`w-[72px] sm:w-[82px] shrink-0 flex flex-col items-center justify-center px-2 ${spec.accentBg}`}
                  style={{
                    clipPath: 'polygon(0 0, 100% 0, 86% 100%, 0 100%)',
                  }}
                >
                  <span className="font-display text-3xl sm:text-4xl font-extrabold leading-none tracking-tight tabular-nums">
                    {displayGlyph}
                  </span>
                </div>

                {/* Right Broadcast Copy */}
                <div className="flex-1 min-w-0 px-3.5 sm:px-4 py-2.5 flex flex-col justify-center">
                  <div className="flex items-center gap-2">
                    <span className={`font-display text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.2em] leading-none ${spec.accentText}`}>
                      {displayKicker}
                    </span>
                    <span className="h-[1px] flex-1 bg-[#342A49]" aria-hidden="true" />
                    <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] shrink-0">
                      Live
                    </span>
                  </div>

                  <div className="mt-1 flex items-baseline justify-between gap-3 min-w-0">
                    <span className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC] truncate">
                      {cleanTitle || displayKicker}
                    </span>
                    {eventFlash.sublabel && (
                      <span className="text-[11px] sm:text-xs font-semibold text-[#D8CBFF] tabular-nums shrink-0 text-right">
                        {eventFlash.sublabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Animated Display Countdown Sweep */}
              <motion.div
                aria-hidden="true"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: spec.durationSec, ease: 'linear' }}
                className="h-[2px] w-full origin-left"
                style={{ backgroundColor: spec.accentHex }}
              />
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
