import { motion } from 'framer-motion';
import type { BallEvent } from '../shared/types.ts';

interface BallBadgeProps {
  ball: BallEvent;
  size?: 'sm' | 'md';
  animate?: boolean;
}

export function getBallShortLabel(ball: BallEvent): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'WIDE') return 'WD';
  if (ball.extraType === 'NO_BALL') return ball.runsBatter > 0 ? `${ball.runsBatter}+NB` : 'NB';
  if (ball.extraType === 'BYE') return `${ball.runsExtra}B`;
  if (ball.extraType === 'LEG_BYE') return `${ball.runsExtra}LB`;
  return String(ball.runsBatter);
}

export function getBallAriaLabel(ball: BallEvent): string {
  if (ball.isWicket) return `Over ${ball.overLabel}: Wicket, ${ball.dismissedBatter || ball.batter} out`;
  if (ball.extraType === 'WIDE') return `Over ${ball.overLabel}: Wide ball, ${ball.runsExtra} extra`;
  if (ball.extraType === 'NO_BALL') return `Over ${ball.overLabel}: No ball, ${ball.totalRuns} runs`;
  if (ball.extraType === 'BYE') return `Over ${ball.overLabel}: ${ball.runsExtra} bye${ball.runsExtra === 1 ? '' : 's'}`;
  if (ball.extraType === 'LEG_BYE') return `Over ${ball.overLabel}: ${ball.runsExtra} leg bye${ball.runsExtra === 1 ? '' : 's'}`;
  if (ball.isBoundarySix) return `Over ${ball.overLabel}: Six runs by ${ball.batter}`;
  if (ball.isBoundaryFour) return `Over ${ball.overLabel}: Four runs by ${ball.batter}`;
  if (ball.runsBatter === 0) return `Over ${ball.overLabel}: Dot ball`;
  return `Over ${ball.overLabel}: ${ball.runsBatter} run${ball.runsBatter === 1 ? '' : 's'}`;
}

export function BallBadge({ ball, size = 'md', animate = false }: BallBadgeProps) {
  const label = getBallShortLabel(ball);
  const dim =
    size === 'sm'
      ? label.length > 2
        ? 'min-w-[30px] h-7 px-1.5 text-[10px]'
        : 'w-7 h-7 text-[11px]'
      : label.length > 2
        ? 'min-w-[38px] h-9 px-2 text-[11px]'
        : 'w-9 h-9 text-xs';

  // Lavender Stadium ball semantics:
  // dot/0 neutral · 1–3 slate/plum · 4 violet outline · 6 solid lavender · W crimson · extras gold
  let styleClass =
    'bg-[#EDE9FE]/70 text-[#655777] border-[#DDD6FE] dark:bg-[#1C172B] dark:text-[#B5AACB] dark:border-[#342A49]';

  if (ball.isWicket) {
    styleClass =
      'bg-[#C42143] text-white border-[#C42143] dark:bg-[#FF6482] dark:text-[#100D1C] dark:border-[#FF6482] font-bold';
  } else if (ball.isBoundarySix) {
    styleClass =
      'bg-[#6D28D9] text-white border-[#6D28D9] dark:bg-[#C4B5FD] dark:text-[#100D1C] dark:border-[#C4B5FD] font-bold';
  } else if (ball.isBoundaryFour) {
    styleClass =
      'bg-[#EDE9FE] text-[#6D28D9] border-[#8B5CF6] border-[1.5px] dark:bg-[#8B5CF6]/15 dark:text-[#D8CBFF] dark:border-[#8B5CF6] font-bold';
  } else if (ball.extraType !== 'NONE') {
    styleClass =
      'bg-[#FBBF24]/15 text-[#875900] border-[#875900]/40 dark:bg-[#FBBF24]/15 dark:text-[#FBBF24] dark:border-[#FBBF24]/45 font-semibold';
  } else if (ball.runsBatter >= 1) {
    styleClass =
      'bg-[#FFFFFF] text-[#201633] border-[#DDD6FE] dark:bg-[#29213D] dark:text-[#F8FAFC] dark:border-[#342A49] font-semibold';
  }

  return (
    <motion.span
      initial={animate ? { scale: 0.82, opacity: 0.55 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      title={`${ball.overLabel} · ${ball.batter} vs ${ball.bowler}`}
      aria-label={getBallAriaLabel(ball)}
      className={`inline-flex items-center justify-center rounded-full border shrink-0 tabular-nums font-display tracking-tight select-none ${dim} ${styleClass}`}
    >
      {label}
    </motion.span>
  );
}
