import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useSpring, useTransform } from 'framer-motion';

interface WinProbabilityBarProps {
  battingTeamShort: string;
  bowlingTeamShort: string;
  battingWinPct: number;
  bowlingWinPct: number;
  battingColor?: string;
  bowlingColor?: string;
  variant?: 'compact' | 'default' | 'featured';
  sharp?: boolean;
}

const SPRING_CONFIG = {
  stiffness: 120,
  damping: 19,
  mass: 0.9,
  restDelta: 0.05,
} as const;

/**
 * Spring-physics Win Probability bar whose fill, split marker, and displayed
 * percentages smoothly glide and settle when the live score shifts.
 */
export function WinProbabilityBar({
  battingTeamShort,
  bowlingTeamShort,
  battingWinPct,
  bowlingWinPct,
  battingColor = '#6D28D9',
  bowlingColor,
  variant = 'default',
  sharp = false,
}: WinProbabilityBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const clampedTarget = Math.max(0, Math.min(100, battingWinPct));

  const springPct = useSpring(clampedTarget, SPRING_CONFIG);
  const barWidth = useTransform(springPct, (v) => `${Math.max(0, Math.min(100, v))}%`);
  const markerLeft = useTransform(springPct, (v) => `${Math.max(2, Math.min(98, v))}%`);

  const [displayBatPct, setDisplayBatPct] = useState(clampedTarget);
  const [swingPulse, setSwingPulse] = useState(false);
  const prevTargetRef = useRef(clampedTarget);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const delta = clampedTarget - prevTargetRef.current;
    prevTargetRef.current = clampedTarget;

    if (prefersReducedMotion) {
      springPct.jump(clampedTarget);
      setDisplayBatPct(clampedTarget);
      return;
    }

    springPct.set(clampedTarget);

    if (Math.abs(delta) >= 2) {
      setSwingPulse(true);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        setSwingPulse(false);
        pulseTimerRef.current = null;
      }, 650);
    }
  }, [clampedTarget, prefersReducedMotion, springPct]);

  useEffect(() => {
    const unsubscribe = springPct.on('change', (latest) => {
      setDisplayBatPct(Math.round(Math.max(0, Math.min(100, latest))));
    });
    return () => {
      unsubscribe();
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, [springPct]);

  const displayBowlPct = Math.max(0, 100 - displayBatPct);
  const trackHeight =
    variant === 'compact' ? 'h-1.5' : variant === 'featured' ? 'h-3.5' : 'h-2.5';

  return (
    <div className="w-full">
      <div
        className={`flex items-center justify-between tabular-nums ${
          variant === 'compact'
            ? 'text-[11px] font-semibold uppercase tracking-wide text-[#655777] dark:text-[#B5AACB] mb-1.5'
            : variant === 'featured'
              ? 'text-sm font-semibold mb-2'
              : 'text-xs text-[#655777] dark:text-[#B5AACB] mb-2'
        }`}
      >
        <span className={variant === 'featured' ? 'text-[#201633] dark:text-[#F8FAFC]' : undefined}>
          {battingTeamShort}{' '}
          <strong className={variant === 'compact' ? undefined : 'text-[#201633] dark:text-[#F8FAFC]'}>
            {displayBatPct}%
          </strong>
        </span>
        {variant === 'compact' && <span>Win est.</span>}
        <span className={variant === 'featured' ? 'text-[#655777] dark:text-[#B5AACB]' : undefined}>
          {variant === 'compact' ? (
            <>
              {displayBowlPct}% {bowlingTeamShort}
            </>
          ) : (
            <>
              {bowlingTeamShort}{' '}
              <strong className={variant === 'featured' ? undefined : 'text-[#201633] dark:text-[#F8FAFC]'}>
                {displayBowlPct}%
              </strong>
            </>
          )}
        </span>
      </div>

      <div
        role="img"
        aria-label={`Estimated win probability: ${battingTeamShort} ${battingWinPct} percent, ${bowlingTeamShort} ${bowlingWinPct} percent`}
        className={`relative w-full ${trackHeight} ${sharp ? 'rounded-none' : 'rounded-full'} overflow-hidden bg-[#EDE9FE] dark:bg-[#100D1C]`}
      >
        {/* Bowling team full-track background tint when explicitly provided */}
        {bowlingColor && (
          <div
            className="absolute inset-0 opacity-30 dark:opacity-35"
            style={{ backgroundColor: bowlingColor }}
            aria-hidden="true"
          />
        )}

        {/* Spring-driven batting team bar */}
        <motion.div
          style={{ width: barWidth, backgroundColor: battingColor }}
          className={`relative h-full ${sharp ? 'rounded-none' : 'rounded-full'} will-change-[width]`}
        >
          {/* Subtle shimmer sweep on meaningful probability swings */}
          {swingPulse && !prefersReducedMotion && (
            <motion.span
              aria-hidden="true"
              initial={{ x: '-100%', opacity: 0.7 }}
              animate={{ x: '200%', opacity: 0 }}
              transition={{ duration: 0.65, ease: 'easeOut' }}
              className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
            />
          )}
        </motion.div>

        {/* Crisp split marker riding at the exact spring boundary */}
        {variant !== 'compact' && (
          <motion.span
            aria-hidden="true"
            style={{ left: markerLeft }}
            animate={
              swingPulse && !prefersReducedMotion
                ? { scale: [1, 1.45, 1] }
                : { scale: 1 }
            }
            transition={{ type: 'spring', stiffness: 360, damping: 18 }}
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 ${
              sharp ? 'w-1 h-full rounded-none' : 'w-2.5 h-2.5 rounded-full ring-2 ring-[#201633]/25 dark:ring-[#100D1C]/60 shadow-xs'
            } bg-white dark:bg-[#F8FAFC]`}
          />
        )}
      </div>
    </div>
  );
}
