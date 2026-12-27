import { useState } from 'react';
import { Trophy } from 'lucide-react';
import type { BallEvent, LeaderboardEntry } from '../shared/types.ts';
import { BallBadge } from './BallBadge.tsx';

interface PredictorFlipCardProps {
  entry: LeaderboardEntry;
}

/**
 * Square 3D flip card for Top Predictors:
 * lifts upward on hover and spins horizontally (rotateY).
 */
export function PredictorFlipCard({ entry }: PredictorFlipCardProps) {
  const [flipped, setFlipped] = useState(false);

  return (
    <button
      type="button"
      onClick={() => setFlipped((f) => !f)}
      aria-label={`Rank ${entry.rank}: ${entry.name}, ${entry.totalPoints} points. ${flipped ? 'Showing details' : 'Flip for details'}`}
      className={`kb-flip-predictor group text-left w-full aspect-square rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] dark:focus-visible:ring-[#C4B5FD] ${
        flipped ? 'is-flipped' : ''
      }`}
    >
      <div className="kb-flip-inner">
        {/* Front Face — square badge centered layout */}
        <div
          className={`kb-flip-front rounded-3xl border p-3.5 sm:p-4 flex flex-col justify-between items-center text-center backdrop-blur-md transition-colors ${
            entry.rank === 1
              ? 'border-[#875900]/50 dark:border-[#FBBF24]/55 bg-white/84 dark:bg-[#221A34]/82 group-hover:border-[#FBBF24]'
              : 'border-[#DDD6FE]/85 dark:border-[#342A49]/90 bg-white/80 dark:bg-[#1C172B]/78 group-hover:border-[#8B5CF6] dark:group-hover:border-[#C4B5FD]'
          }`}
        >
          <div className="w-full flex items-center justify-between gap-1">
            <span
              className={`inline-flex items-center gap-1 font-display text-sm font-bold uppercase tracking-wider tabular-nums ${
                entry.rank === 1
                  ? 'text-[#875900] dark:text-[#FBBF24]'
                  : 'text-[#655777] dark:text-[#B5AACB]'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              #{entry.rank}
            </span>
          </div>

          <div className="flex flex-col items-center gap-2 min-w-0 w-full my-auto">
            <span
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-sm sm:text-base font-bold text-white shrink-0 ring-2 ring-white/25"
              style={{ backgroundColor: entry.avatarColor || '#8B5CF6' }}
              aria-hidden="true"
            >
              {entry.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="text-sm font-semibold text-[#201633] dark:text-[#F8FAFC] truncate max-w-full px-1">
              {entry.name}
            </div>
          </div>

          <div className="w-full pt-2 border-t border-[#DDD6FE]/70 dark:border-[#342A49]/75">
            <div className="font-display text-2xl sm:text-3xl font-bold tabular-nums leading-none text-[#6D28D9] dark:text-[#C4B5FD]">
              {entry.totalPoints}
              <span className="text-xs font-sans font-semibold ml-1 text-[#655777] dark:text-[#B5AACB]">
                pts
              </span>
            </div>
          </div>
        </div>

        {/* Back Face — stacked stat breakdown */}
        <div className="kb-flip-back rounded-3xl border border-[#6D28D9]/55 dark:border-[#C4B5FD]/55 bg-[#EDE9FE]/92 dark:bg-[#29213D]/92 backdrop-blur-md p-3.5 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#C4B5FD]">
            <span className="truncate">{entry.name}</span>
            <span className="tabular-nums shrink-0">#{entry.rank}</span>
          </div>

          <div className="space-y-1.5 my-auto">
            <div className="flex items-center justify-between rounded-xl bg-white/75 dark:bg-[#100D1C]/65 px-2.5 py-1.5">
              <span className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Accuracy</span>
              <span className="font-display text-lg font-bold tabular-nums leading-none text-[#201633] dark:text-[#F8FAFC]">
                {entry.accuracy}%
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/75 dark:bg-[#100D1C]/65 px-2.5 py-1.5">
              <span className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Exact</span>
              <span className="font-display text-lg font-bold tabular-nums leading-none text-[#047857] dark:text-[#34D399]">
                {entry.correctPredictions}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/75 dark:bg-[#100D1C]/65 px-2.5 py-1.5">
              <span className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Calls</span>
              <span className="font-display text-lg font-bold tabular-nums leading-none text-[#201633] dark:text-[#F8FAFC]">
                {entry.totalPredictions}
              </span>
            </div>
          </div>

          <div className="text-[10px] text-center font-medium text-[#655777] dark:text-[#B5AACB] tabular-nums">
            {entry.totalPoints} total points
          </div>
        </div>
      </div>
    </button>
  );
}

interface MomentFlipCardProps {
  ball: BallEvent;
}

function getMomentHeadline(ball: BallEvent): string {
  if (ball.isWicket) return `Wicket · ${ball.dismissalKind || 'Out'}`;
  if (ball.isBoundarySix) return 'Six runs';
  if (ball.isBoundaryFour) return 'Four runs';
  if (ball.extraType === 'WIDE') return 'Wide ball';
  if (ball.extraType === 'NO_BALL') return 'No ball';
  if (ball.extraType === 'BYE') return `${ball.runsExtra} bye${ball.runsExtra === 1 ? '' : 's'}`;
  if (ball.extraType === 'LEG_BYE') return `${ball.runsExtra} leg bye${ball.runsExtra === 1 ? '' : 's'}`;
  if (ball.runsBatter === 0) return 'Dot ball';
  return `${ball.runsBatter} run${ball.runsBatter === 1 ? '' : 's'}`;
}

/**
 * Square 3D flip card for Latest Moments:
 * subtle press-scale on hover and flips vertically like a stadium split-flap (rotateX).
 */
export function MomentFlipCard({ ball }: MomentFlipCardProps) {
  const [flipped, setFlipped] = useState(false);
  const headline = getMomentHeadline(ball);

  const hoverGlowClass = ball.isWicket
    ? 'group-hover:border-[#C42143] dark:group-hover:border-[#FF6482] group-hover:ring-2 group-hover:ring-[#FF6482]/30'
    : ball.isBoundarySix
      ? 'group-hover:border-[#6D28D9] dark:group-hover:border-[#C4B5FD] group-hover:ring-2 group-hover:ring-[#C4B5FD]/30'
      : ball.isBoundaryFour
        ? 'group-hover:border-[#047857] dark:group-hover:border-[#34D399] group-hover:ring-2 group-hover:ring-[#34D399]/25'
        : 'group-hover:border-[#8B5CF6] dark:group-hover:border-[#C4B5FD] group-hover:ring-2 group-hover:ring-[#8B5CF6]/20';

  return (
    <button
      type="button"
      onClick={() => setFlipped((f) => !f)}
      aria-label={`Over ${ball.overLabel}: ${headline}. ${flipped ? 'Showing commentary' : 'Flip for full commentary'}`}
      className={`kb-flip-moment group text-left w-full aspect-square rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] dark:focus-visible:ring-[#C4B5FD] ${
        flipped ? 'is-flipped' : ''
      }`}
    >
      <div className="kb-flip-inner">
        {/* Front Face — square scoreboard tile */}
        <div
          className={`kb-flip-front rounded-3xl border p-3.5 sm:p-4 flex flex-col justify-between backdrop-blur-md transition-all duration-200 ${hoverGlowClass} ${
            ball.isWicket
              ? 'border-[#C42143]/50 dark:border-[#FF6482]/55 bg-white/84 dark:bg-[#231526]/82'
              : ball.isBoundarySix
                ? 'border-[#6D28D9]/50 dark:border-[#C4B5FD]/55 bg-white/84 dark:bg-[#221A34]/82'
                : 'border-[#DDD6FE]/85 dark:border-[#342A49]/90 bg-white/80 dark:bg-[#1C172B]/78'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#655777] dark:text-[#B5AACB] tabular-nums">
              Ov {ball.overLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#655777] dark:text-[#B5AACB] tabular-nums">
              {ball.scoreRuns}/{ball.scoreWickets}
            </span>
          </div>

          <div className="flex flex-col items-center text-center gap-2 my-auto">
            <BallBadge ball={ball} size="md" />
            <div className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide leading-tight text-[#201633] dark:text-[#F8FAFC] line-clamp-1">
              {headline}
            </div>
          </div>

          <div className="pt-2 border-t border-[#DDD6FE]/70 dark:border-[#342A49]/75 text-center text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] truncate">
            {ball.batter} vs {ball.bowler}
          </div>
        </div>

        {/* Back Face — stadium split-flap commentary reveal */}
        <div
          className={`kb-flip-back rounded-3xl border backdrop-blur-md p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden ${
            ball.isWicket
              ? 'border-[#C42143]/60 dark:border-[#FF6482]/60 bg-[#FFF1F4]/94 dark:bg-[#2B1726]/94'
              : ball.isBoundarySix
                ? 'border-[#6D28D9]/60 dark:border-[#C4B5FD]/60 bg-[#EDE9FE]/94 dark:bg-[#29213D]/94'
                : 'border-[#6D28D9]/50 dark:border-[#C4B5FD]/50 bg-[#EDE9FE]/92 dark:bg-[#241D35]/94'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#C4B5FD] tabular-nums">
            <span className="truncate">Ov {ball.overLabel}</span>
            <span className="shrink-0">{ball.scoreRuns}/{ball.scoreWickets}</span>
          </div>

          <p className="text-xs sm:text-[13px] text-[#201633] dark:text-[#F8FAFC] leading-snug line-clamp-5 my-auto">
            {ball.commentary}
          </p>

          <div className="pt-2 border-t border-[#6D28D9]/20 dark:border-[#C4B5FD]/20 flex items-center justify-between gap-2 text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] tabular-nums">
            <span className="truncate">{ball.bowler}</span>
            <span className="shrink-0">
              {ball.totalRuns} run{ball.totalRuns === 1 ? '' : 's'}
              {ball.extraType !== 'NONE' ? ` · ${ball.extraType.replace('_', ' ')}` : ''}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
