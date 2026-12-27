import { ArrowRight } from 'lucide-react';
import type { MatchSnapshot, MatchSummary, TeamInfo } from '../../shared/types.ts';
import { getTeamBroadcastMeta } from '../../lib/teamMedia.ts';

function MiniTeamLogo({ team }: { team: TeamInfo }) {
  const src = getTeamBroadcastMeta(team).crestSrc;
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="w-5 h-5 object-cover shrink-0 bg-[#141023] border border-[#342A49]"
      />
    );
  }
  return (
    <span
      className="w-5 h-5 inline-flex items-center justify-center font-display text-[9px] font-extrabold text-white shrink-0 tracking-tight"
      style={{ backgroundColor: team.primaryColor || '#8B5CF6' }}
      aria-hidden="true"
    >
      {team.shortName.slice(0, 3).toUpperCase()}
    </span>
  );
}

interface LiveMatchesRailProps {
  matches: MatchSummary[];
  snapshot: MatchSnapshot;
  filter: 'all' | 'live' | 'upcoming' | 'completed';
  onFilterChange: (next: 'all' | 'live' | 'upcoming' | 'completed') => void;
  onOpenMatch: (match: MatchSummary) => void;
  onOpenSchedule: () => void;
  onResetFilters: () => void;
}

const FILTER_TABS: Array<{ id: 'all' | 'live' | 'upcoming' | 'completed'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

/**
 * Horizontally structured dark-lavender broadcast match centre using sharp
 * rectangular rows and thin hairline rules. Explicitly separates simulated demo
 * matches from official scheduled fixtures.
 */
export function LiveMatchesRail({
  matches,
  snapshot,
  filter,
  onFilterChange,
  onOpenMatch,
  onOpenSchedule,
  onResetFilters,
}: LiveMatchesRailProps) {
  return (
    <section aria-label="Live and upcoming matches" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#342A49] pb-3">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC]">
            Match Centre
          </h2>

          <div
            role="tablist"
            aria-label="Filter matches by status"
            className="inline-flex flex-wrap items-center gap-x-5 gap-y-2 max-w-full overflow-visible"
          >
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => onFilterChange(tab.id)}
                  className={`relative pb-1.5 text-xs font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active ? 'text-[#C4B5FD]' : 'text-[#B5AACB] hover:text-[#F8FAFC]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#C4B5FD]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSchedule}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline whitespace-nowrap"
        >
          Full Schedule
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {matches.length === 0 ? (
        <div className="border-b border-[#342A49] py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#B5AACB]">No matches match the current filter.</p>
          <button
            type="button"
            onClick={onResetFilters}
            className="self-start text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline"
          >
            Show all matches
          </button>
        </div>
      ) : (
        <div className="border-b border-[#342A49] divide-y divide-[#342A49]">
          {matches.map((m) => {
            const isDemo = m.id === 'demo';
            const isLive = m.status === 'live';
            const score1 = isDemo ? snapshot.match.innings1Score : m.innings1Score;
            const score2 = isDemo ? snapshot.match.innings2Score : m.innings2Score;
            const statusText = isDemo ? snapshot.match.statusNote : m.statusNote;

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenMatch(m)}
                className="group w-full text-left py-4 px-2 sm:px-4 grid grid-cols-1 md:grid-cols-[150px_1fr_1fr_160px] gap-3 md:gap-6 items-center hover:bg-[#1C172B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4B5FD]"
              >
                <div className="flex md:flex-col items-center md:items-start gap-2.5 md:gap-1">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${
                      isLive
                        ? 'text-[#FF6482]'
                        : m.status === 'completed'
                          ? 'text-[#34D399]'
                          : 'text-[#B5AACB]'
                    }`}
                  >
                    {isLive && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#FF6482] live-ring"
                        aria-hidden="true"
                      />
                    )}
                    {isLive ? 'Live' : m.status === 'upcoming' ? 'Upcoming' : 'Completed'}
                  </span>
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-[0.1em] ${
                      m.simulated ? 'text-[#C4B5FD]' : 'text-[#B5AACB]/75'
                    }`}
                  >
                    {m.simulated ? 'Simulated' : 'Official Fixture'}
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#B5AACB] truncate">
                    {m.tournament} · {m.format}
                  </div>
                  <div className="text-xs text-[#B5AACB]/80 truncate mt-0.5">{m.venue}</div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#F8FAFC] min-w-0">
                      <MiniTeamLogo team={m.teams[0]} />
                      <span className="truncate">{m.teams[0].name}</span>
                    </span>
                    <span className="font-display text-lg font-extrabold tabular-nums text-[#F8FAFC] shrink-0">
                      {score1 || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#F8FAFC] min-w-0">
                      <MiniTeamLogo team={m.teams[1]} />
                      <span className="truncate">{m.teams[1].name}</span>
                    </span>
                    <span className="font-display text-lg font-extrabold tabular-nums text-[#F8FAFC] shrink-0">
                      {score2 || '—'}
                    </span>
                  </div>
                </div>

                <div className="flex md:flex-col items-center md:items-end justify-between gap-1 text-right">
                  <span className="text-[11px] text-[#B5AACB] truncate max-w-[200px] md:max-w-[155px]">
                    {statusText}
                  </span>
                  <span className="inline-flex items-center gap-1 font-display text-xs font-extrabold uppercase tracking-[0.14em] text-[#C4B5FD] shrink-0">
                    {isDemo ? 'Match Centre' : 'Details'}
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
