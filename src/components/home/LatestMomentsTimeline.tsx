import { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import type { BallEvent } from '../../shared/types.ts';

interface LatestMomentsTimelineProps {
  loopBalls: BallEvent[];
  secondsLeft: number;
  onRefresh: () => void;
  onOpenCommentary: () => void;
}

interface TimelineMoment {
  ball: BallEvent;
  tag: string;
  barClass: string;
  tagClass: string;
  isHighlight: boolean;
}

/**
 * Editorial dark-lavender broadcast timeline showing genuine wickets, boundaries,
 * milestones (50/100 derived strictly from recorded balls), and recent deliveries.
 */
export function LatestMomentsTimeline({
  loopBalls,
  secondsLeft,
  onRefresh,
  onOpenCommentary,
}: LatestMomentsTimelineProps) {
  const [mode, setMode] = useState<'highlights' | 'all'>('highlights');

  const moments = useMemo<TimelineMoment[]>(() => {
    const asc = [...loopBalls].sort((a, b) => a.seq - b.seq);
    const batterTotals = new Map<string, number>();

    const annotated: TimelineMoment[] = asc.map((ball) => {
      const key = `${ball.innings}:${ball.batter}`;
      const prev = batterTotals.get(key) ?? 0;
      const next = prev + ball.runsBatter;
      batterTotals.set(key, next);

      if (prev < 100 && next >= 100) {
        return {
          ball,
          tag: '100',
          barClass: 'bg-[#FBBF24]',
          tagClass: 'bg-[#FBBF24] text-[#100D1C]',
          isHighlight: true,
        };
      }
      if (prev < 50 && next >= 50) {
        return {
          ball,
          tag: '50',
          barClass: 'bg-[#FBBF24]',
          tagClass: 'bg-[#FBBF24] text-[#100D1C]',
          isHighlight: true,
        };
      }
      if (ball.isWicket) {
        return {
          ball,
          tag: 'WICKET',
          barClass: 'bg-[#FF6482]',
          tagClass: 'bg-[#FF6482] text-[#100D1C]',
          isHighlight: true,
        };
      }
      if (ball.isBoundarySix || ball.outcome === 'SIX') {
        return {
          ball,
          tag: 'SIX',
          barClass: 'bg-[#C4B5FD]',
          tagClass: 'bg-[#C4B5FD] text-[#100D1C]',
          isHighlight: true,
        };
      }
      if (ball.isBoundaryFour || ball.outcome === 'FOUR') {
        return {
          ball,
          tag: 'FOUR',
          barClass: 'bg-[#34D399]',
          tagClass: 'bg-[#34D399] text-[#100D1C]',
          isHighlight: true,
        };
      }
      if (ball.extraType !== 'NONE') {
        const label =
          ball.extraType === 'WIDE'
            ? 'WIDE'
            : ball.extraType === 'NO_BALL'
              ? 'NO BALL'
              : ball.extraType === 'BYE'
                ? 'BYE'
                : 'LEG BYE';
        return {
          ball,
          tag: label,
          barClass: 'bg-[#FBBF24]/60',
          tagClass: 'text-[#FBBF24] border border-[#FBBF24]/45',
          isHighlight: false,
        };
      }
      return {
        ball,
        tag: ball.runsBatter === 0 ? 'DOT' : `${ball.runsBatter} RUN${ball.runsBatter === 1 ? '' : 'S'}`,
        barClass: 'bg-[#342A49]',
        tagClass: 'text-[#B5AACB] border border-[#342A49]',
        isHighlight: false,
      };
    });

    const desc = annotated.reverse();
    if (mode === 'highlights') {
      const keyEvents = desc.filter((m) => m.isHighlight);
      return keyEvents.length > 0 ? keyEvents.slice(0, 6) : desc.slice(0, 6);
    }
    return desc.slice(0, 6);
  }, [loopBalls, mode]);

  return (
    <section aria-label="Latest match moments" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#342A49] pb-3">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC]">
            Latest Moments
          </h2>

          <div className="inline-flex items-center gap-4">
            {(
              [
                ['highlights', 'Key Events'],
                ['all', 'Recent Balls'],
              ] as const
            ).map(([id, label]) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`relative pb-1.5 text-xs font-bold uppercase tracking-[0.12em] whitespace-nowrap transition-colors ${
                    active ? 'text-[#C4B5FD]' : 'text-[#B5AACB] hover:text-[#F8FAFC]'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#C4B5FD]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-[11px] font-medium text-[#B5AACB] tabular-nums">Sync {secondsLeft}s</span>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[#B5AACB] hover:text-[#F8FAFC] transition-colors"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Update
          </button>
          <button
            type="button"
            onClick={onOpenCommentary}
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline whitespace-nowrap"
          >
            Full Commentary
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {moments.length === 0 ? (
        <p className="py-8 text-sm text-[#B5AACB] border-b border-[#342A49]">
          Match moments will stream here as soon as deliveries are recorded.
        </p>
      ) : (
        <ol className="divide-y divide-[#342A49] border-b border-[#342A49]">
          {moments.map(({ ball, tag, barClass, tagClass }) => (
            <li
              key={ball.id}
              className="grid grid-cols-[72px_1fr] sm:grid-cols-[96px_110px_1fr_auto] gap-3 sm:gap-5 items-start py-4 relative"
            >
              <div className="flex items-start gap-3">
                <span className={`w-[3px] h-10 shrink-0 ${barClass}`} aria-hidden="true" />
                <div className="tabular-nums">
                  <div className="font-display text-lg sm:text-xl font-extrabold leading-none text-[#F8FAFC]">
                    {ball.overLabel}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#B5AACB] mt-1">
                    Inn {ball.innings}
                  </div>
                </div>
              </div>

              <div className="hidden sm:flex items-center pt-0.5">
                <span className={`px-2 py-0.5 font-display text-xs font-extrabold uppercase tracking-[0.12em] ${tagClass}`}>
                  {tag}
                </span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 sm:hidden">
                  <span className={`px-2 py-0.5 font-display text-[11px] font-extrabold uppercase tracking-[0.12em] ${tagClass}`}>
                    {tag}
                  </span>
                  <span className="font-display text-sm font-bold tabular-nums text-[#B5AACB]">
                    {ball.scoreRuns}/{ball.scoreWickets}
                  </span>
                </div>
                <p className="text-sm text-[#F8FAFC] leading-relaxed">{ball.commentary}</p>
                <div className="text-[11px] font-medium text-[#B5AACB]">
                  {ball.batter} vs {ball.bowler}
                </div>
              </div>

              <div className="hidden sm:block text-right tabular-nums shrink-0">
                <div className="font-display text-xl font-extrabold text-[#F8FAFC] leading-none">
                  {ball.scoreRuns}/{ball.scoreWickets}
                </div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#B5AACB] mt-1">
                  After ball
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
