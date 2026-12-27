import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Crown, Medal, Target, Trophy } from 'lucide-react';
import type { LeaderboardEntry, MatchSnapshot, PublicUser } from '../shared/types.ts';
import { getTeamBroadcastMeta } from '../lib/teamMedia.ts';

type LeaderboardTab = 'players' | 'fans';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  sampleEntries?: LeaderboardEntry[];
  currentUser: PublicUser | null;
  snapshot?: MatchSnapshot | null;
  matchTitle?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenPredictions?: () => void;
  onRequestAuth?: () => void;
}

const RANK_STYLE: Record<1 | 2 | 3, { bar: string; accent: string; label: string; height: string }> = {
  1: {
    bar: 'bg-[#FBBF24]',
    accent: 'text-[#FBBF24]',
    label: 'Leader',
    height: 'sm:min-h-[224px]',
  },
  2: {
    bar: 'bg-[#CBD5E1]',
    accent: 'text-[#CBD5E1]',
    label: 'Second',
    height: 'sm:min-h-[206px]',
  },
  3: {
    bar: 'bg-[#D97706]',
    accent: 'text-[#F59E0B]',
    label: 'Third',
    height: 'sm:min-h-[192px]',
  },
};

function isExcludedEntry(entry: LeaderboardEntry): boolean {
  return (
    Boolean(entry.isDemo) ||
    Boolean(entry.isTest) ||
    entry.accountType === 'sample' ||
    entry.accountType === 'test' ||
    entry.userId.startsWith('demo-')
  );
}

function cleanDisplayName(name: string): string {
  return name.replace(/\s*\((Sample|Demo)\)/gi, '').trim();
}

function getInitials(name: string): string {
  const clean = cleanDisplayName(name);
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase() || 'FN';
}

function FanAvatar({
  name,
  avatarColor,
  size = 'sm',
}: {
  name: string;
  avatarColor: string;
  size?: 'sm' | 'lg' | 'xl';
}) {
  const sizeClass =
    size === 'xl'
      ? 'w-14 h-14 text-xl'
      : size === 'lg'
        ? 'w-12 h-12 text-lg'
        : 'w-9 h-9 text-xs';

  return (
    <div
      className={`shrink-0 flex items-center justify-center font-display font-extrabold text-[#100D1C] ${sizeClass}`}
      style={{ backgroundColor: avatarColor || '#C4B5FD' }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}

/**
 * Full-width dark-lavender two-tab Leaderboard:
 *  A. Player Rankings (default): authentic batting & bowling tables derived strictly from live match scorecard.
 *  B. Fan Prediction Rankings: genuine registered fans only (excludes sample & test accounts server- and client-side).
 *     Renders only actual occupied podium slots (no empty 3rd-place boxes).
 */
export function LeaderboardView({
  entries,
  sampleEntries = [],
  currentUser,
  snapshot = null,
  matchTitle,
  loading = false,
  error = null,
  onRetry,
  onOpenPredictions,
  onRequestAuth,
}: LeaderboardViewProps) {
  const [activeTab, setActiveTab] = useState<LeaderboardTab>('players');
  const [showSamplePreview, setShowSamplePreview] = useState(false);
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [rankDeltas, setRankDeltas] = useState<Map<string, number>>(new Map());

  const competitiveEntries = useMemo(() => {
    return entries
      .filter((e) => !isExcludedEntry(e))
      .sort((a, b) => b.totalPoints - a.totalPoints || b.accuracy - a.accuracy || a.name.localeCompare(b.name))
      .map((e, idx) => ({ ...e, rank: idx + 1 }));
  }, [entries]);

  const resolvedSampleEntries = useMemo(() => {
    const source = sampleEntries.length > 0 ? sampleEntries : entries.filter((e) => e.isDemo || e.accountType === 'sample' || e.userId.startsWith('demo-'));
    return source
      .filter((e) => !e.isTest && e.accountType !== 'test')
      .sort((a, b) => b.totalPoints - a.totalPoints || b.accuracy - a.accuracy || a.name.localeCompare(b.name))
      .map((e, idx) => ({ ...e, rank: idx + 1 }));
  }, [entries, sampleEntries]);

  useEffect(() => {
    const prev = prevRanksRef.current;
    if (prev.size > 0 && competitiveEntries.length > 0) {
      const deltas = new Map<string, number>();
      for (const e of competitiveEntries) {
        const oldRank = prev.get(e.userId);
        if (oldRank !== undefined && oldRank !== e.rank) {
          deltas.set(e.userId, oldRank - e.rank);
        }
      }
      if (deltas.size > 0) {
        setRankDeltas(deltas);
        const t = window.setTimeout(() => setRankDeltas(new Map()), 4500);
        const nextMap = new Map<string, number>();
        competitiveEntries.forEach((e) => nextMap.set(e.userId, e.rank));
        prevRanksRef.current = nextMap;
        return () => window.clearTimeout(t);
      }
    }
    const nextMap = new Map<string, number>();
    competitiveEntries.forEach((e) => nextMap.set(e.userId, e.rank));
    prevRanksRef.current = nextMap;
    return undefined;
  }, [competitiveEntries]);

  const myCompetitive = useMemo(
    () => (currentUser ? competitiveEntries.find((e) => e.userId === currentUser.id) ?? null : null),
    [currentUser, competitiveEntries]
  );

  // Only render podium slots that actually contain ranked fans — never render empty placeholder columns
  const podiumRows = useMemo(() => {
    const top3 = competitiveEntries.slice(0, 3);
    if (top3.length === 3) return [top3[1], top3[0], top3[2]];
    return top3;
  }, [competitiveEntries]);

  const podiumGridClass =
    podiumRows.length === 1
      ? 'grid-cols-1 max-w-md'
      : podiumRows.length === 2
        ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl'
        : 'grid-cols-1 sm:grid-cols-3';

  // Team metadata lookup for authentic crests strictly from match teams
  const teamCrestMap = useMemo(() => {
    const map = new Map<string, { crestSrc?: string; primaryColor: string }>();
    if (!snapshot) return map;
    for (const t of snapshot.match.teams) {
      const meta = getTeamBroadcastMeta(t);
      map.set(t.shortName, { crestSrc: meta.crestSrc, primaryColor: t.primaryColor });
    }
    return map;
  }, [snapshot]);

  // Real match player performances derived strictly from active innings scorecards
  const matchPerformers = useMemo(() => {
    if (!snapshot) return { batters: [], bowlers: [] };
    const inningsList = [snapshot.innings1, snapshot.innings2].filter((x): x is NonNullable<typeof x> => Boolean(x));

    const batters = inningsList
      .flatMap((inn) =>
        inn.batters
          .filter((b) => b.balls > 0 || b.runs > 0)
          .map((b) => ({
            ...b,
            teamShort: inn.battingTeam.shortName,
            innings: inn.innings,
          }))
      )
      .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);

    const bowlers = inningsList
      .flatMap((inn) =>
        inn.bowlers
          .filter((bw) => bw.legalBalls > 0)
          .map((bw) => ({
            ...bw,
            teamShort: inn.bowlingTeam.shortName,
            innings: inn.innings,
          }))
      )
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

    return { batters, bowlers };
  }, [snapshot]);

  return (
    <div className="space-y-6 pt-1 w-full">
      {/* Header */}
      <header className="border-b border-[#342A49] pb-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[#F8FAFC]">
              Leaderboard
            </h1>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#C4B5FD] tabular-nums">
              {activeTab === 'players'
                ? `${matchPerformers.batters.length + matchPerformers.bowlers.length} Active Figures`
                : `${competitiveEntries.length} Ranked ${competitiveEntries.length === 1 ? 'Fan' : 'Fans'}`}
            </span>
          </div>
          <p className="text-xs text-[#B5AACB]">
            {matchTitle ? `${matchTitle} · ` : ''}
            {activeTab === 'players'
              ? `Live match batting & bowling figures derived directly from recorded ball events (${snapshot?.match.simulated ? 'Simulated Match' : 'Official Feed'}).`
              : 'Competitive fan prediction standings exclude sample preview and automated test accounts.'}
          </p>
        </div>

        {/* Two Functional Primary Tabs */}
        <div role="tablist" aria-label="Leaderboard sections" className="inline-flex border border-[#342A49] bg-[#141023] self-start lg:self-end">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'players'}
            onClick={() => setActiveTab('players')}
            className={`px-4 sm:px-5 min-h-[42px] font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
              activeTab === 'players'
                ? 'bg-[#C4B5FD] text-[#100D1C]'
                : 'text-[#B5AACB] hover:text-[#F8FAFC]'
            }`}
          >
            Player Rankings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fans'}
            onClick={() => setActiveTab('fans')}
            className={`px-4 sm:px-5 min-h-[42px] font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
              activeTab === 'fans'
                ? 'bg-[#C4B5FD] text-[#100D1C]'
                : 'text-[#B5AACB] hover:text-[#F8FAFC]'
            }`}
          >
            Fan Prediction Rankings
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="border border-[#FF6482]/45 bg-[#1C172B] px-4 py-3 text-xs text-[#FF6482] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-4 min-h-[36px] bg-[#FF6482] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-wider"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* TAB A: PLAYER RANKINGS (Default) */}
      {activeTab === 'players' && (
        <section aria-label="Match player rankings" className="space-y-6">
          {!snapshot || (matchPerformers.batters.length === 0 && matchPerformers.bowlers.length === 0) ? (
            <div className="border border-[#342A49] bg-[#1C172B] px-6 py-12 text-center space-y-2">
              <Trophy className="w-7 h-7 text-[#C4B5FD] mx-auto opacity-80" aria-hidden="true" />
              <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[#F8FAFC]">
                Awaiting Match Figures
              </div>
              <p className="text-sm text-[#B5AACB] max-w-md mx-auto">
                Batting and bowling tables populate strictly from live ball-by-ball deliveries in the active match.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Top Batters */}
              <div className="border border-[#342A49] bg-[#1C172B] overflow-hidden">
                <div className="px-5 py-3 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold uppercase tracking-[0.08em] text-[#C4B5FD]">
                    Batting Leaders
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                    {snapshot.match.simulated ? 'Simulated Match Stats' : 'Live Stats'}
                  </span>
                </div>
                <div className="overflow-x-auto kb-scroll">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead>
                      <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] border-b border-[#342A49] bg-[#100D1C]">
                        <th className="py-2.5 px-4 text-left w-10">#</th>
                        <th className="py-2.5 px-3 text-left">Batter</th>
                        <th className="py-2.5 px-3 text-right">R</th>
                        <th className="py-2.5 px-3 text-right">B</th>
                        <th className="py-2.5 px-3 text-right">4s/6s</th>
                        <th className="py-2.5 px-4 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#342A49] tabular-nums">
                      {matchPerformers.batters.map((b, idx) => {
                        const teamMeta = teamCrestMap.get(b.teamShort);
                        return (
                          <tr key={`${b.innings}-${b.name}`} className="hover:bg-[#231D36] transition-colors">
                            <td className="py-3 px-4 font-display text-lg font-extrabold text-[#C4B5FD]">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {teamMeta?.crestSrc ? (
                                  <img
                                    src={teamMeta.crestSrc}
                                    alt={`${b.teamShort} crest`}
                                    className="w-6 h-6 object-cover shrink-0 border border-[#342A49]"
                                  />
                                ) : (
                                  <span
                                    className="w-6 h-6 shrink-0 inline-flex items-center justify-center text-[9px] font-extrabold text-white"
                                    style={{ backgroundColor: teamMeta?.primaryColor || '#8B5CF6' }}
                                    aria-hidden="true"
                                  >
                                    {b.teamShort.slice(0, 3)}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#F8FAFC] truncate">
                                    {b.name}
                                    {b.isAtCrease && <span className="ml-1 text-[#C4B5FD]">*</span>}
                                  </div>
                                  <div className="text-[10px] uppercase tracking-[0.12em] text-[#B5AACB]">
                                    {b.teamShort} · Inn {b.innings}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-display text-xl font-extrabold text-[#F8FAFC]">
                              {b.runs}
                            </td>
                            <td className="py-3 px-3 text-right text-[#B5AACB]">{b.balls}</td>
                            <td className="py-3 px-3 text-right text-[#B5AACB]">
                              {b.fours}/{b.sixes}
                            </td>
                            <td className="py-3 px-4 text-right text-[#34D399] font-semibold">
                              {b.strikeRate.toFixed(1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Top Bowlers */}
              <div className="border border-[#342A49] bg-[#1C172B] overflow-hidden">
                <div className="px-5 py-3 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold uppercase tracking-[0.08em] text-[#C4B5FD]">
                    Bowling Leaders
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                    {snapshot.match.simulated ? 'Simulated Match Stats' : 'Live Stats'}
                  </span>
                </div>
                <div className="overflow-x-auto kb-scroll">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead>
                      <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] border-b border-[#342A49] bg-[#100D1C]">
                        <th className="py-2.5 px-4 text-left w-10">#</th>
                        <th className="py-2.5 px-3 text-left">Bowler</th>
                        <th className="py-2.5 px-3 text-right">O</th>
                        <th className="py-2.5 px-3 text-right">R</th>
                        <th className="py-2.5 px-3 text-right">W</th>
                        <th className="py-2.5 px-4 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#342A49] tabular-nums">
                      {matchPerformers.bowlers.map((bw, idx) => {
                        const teamMeta = teamCrestMap.get(bw.teamShort);
                        return (
                          <tr key={`${bw.innings}-${bw.name}`} className="hover:bg-[#231D36] transition-colors">
                            <td className="py-3 px-4 font-display text-lg font-extrabold text-[#C4B5FD]">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {teamMeta?.crestSrc ? (
                                  <img
                                    src={teamMeta.crestSrc}
                                    alt={`${bw.teamShort} crest`}
                                    className="w-6 h-6 object-cover shrink-0 border border-[#342A49]"
                                  />
                                ) : (
                                  <span
                                    className="w-6 h-6 shrink-0 inline-flex items-center justify-center text-[9px] font-extrabold text-white"
                                    style={{ backgroundColor: teamMeta?.primaryColor || '#8B5CF6' }}
                                    aria-hidden="true"
                                  >
                                    {bw.teamShort.slice(0, 3)}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#F8FAFC] truncate">{bw.name}</div>
                                  <div className="text-[10px] uppercase tracking-[0.12em] text-[#B5AACB]">
                                    {bw.teamShort} · Inn {bw.innings}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right text-[#B5AACB]">{bw.overs}</td>
                            <td className="py-3 px-3 text-right text-[#B5AACB]">{bw.runsConceded}</td>
                            <td className="py-3 px-3 text-right font-display text-xl font-extrabold text-[#FF6482]">
                              {bw.wickets}
                            </td>
                            <td className="py-3 px-4 text-right text-[#C4B5FD] font-semibold">
                              {bw.economy.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB B: FAN PREDICTION RANKINGS */}
      {activeTab === 'fans' && (
        <section aria-label="Competitive fan prediction rankings" className="space-y-6">
          {/* Scoring Rule Line */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#342A49] pb-3 text-[11px] font-bold uppercase tracking-[0.12em] tabular-nums text-[#B5AACB]">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong className="text-[#34D399] mr-1">10 PTS</strong> Exact Bucket
              </span>
              <span className="opacity-35">/</span>
              <span>
                <strong className="text-[#FBBF24] mr-1">3 PTS</strong> Adjacent Bucket
              </span>
              <span className="opacity-35">/</span>
              <span>
                <strong className="text-[#F8FAFC]/75 mr-1">0 PTS</strong> Miss
              </span>
            </div>
            <span className="text-[#D8CBFF]">Real Registered Fans Only</span>
          </div>

          {/* Personal Standing or Unranked CTA */}
          {myCompetitive ? (
            <div className="border border-[#C4B5FD]/55 bg-[#1C172B] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <FanAvatar name={myCompetitive.name} avatarColor={myCompetitive.avatarColor} size="sm" />
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD]">
                    Your Competitive Standing · You
                  </div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">{myCompetitive.name}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-6 tabular-nums text-xs">
                <div>
                  <span className="text-[#B5AACB] mr-1.5">Rank</span>
                  <strong className="font-display text-2xl font-extrabold text-[#F8FAFC]">#{myCompetitive.rank}</strong>
                </div>
                <div>
                  <span className="text-[#B5AACB] mr-1.5">Points</span>
                  <strong className="font-display text-2xl font-extrabold text-[#C4B5FD]">{myCompetitive.totalPoints}</strong>
                </div>
                <div>
                  <span className="text-[#B5AACB] mr-1.5">Exact</span>
                  <strong className="font-display text-xl font-bold text-[#F8FAFC]">
                    {myCompetitive.correctPredictions}/{myCompetitive.totalPredictions}
                  </strong>
                </div>
                <div>
                  <span className="text-[#B5AACB] mr-1.5">Accuracy</span>
                  <strong className="font-display text-xl font-bold text-[#34D399]">{myCompetitive.accuracy}%</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-[#342A49] bg-[#141023] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD]">
                  {currentUser ? 'Unranked So Far' : 'Join the Prediction Standings'}
                </div>
                <p className="text-xs text-[#B5AACB]">
                  {currentUser
                    ? 'Lock a call for the next over. Your rank appears automatically once that over finishes.'
                    : 'Sign in and predict run buckets for upcoming overs to compete with other registered fans.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {!currentUser && onRequestAuth && (
                  <button
                    type="button"
                    onClick={onRequestAuth}
                    className="px-4 min-h-[38px] border border-[#C4B5FD] text-[#C4B5FD] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#1C172B] transition-colors"
                  >
                    Sign In
                  </button>
                )}
                {onOpenPredictions && (
                  <button
                    type="button"
                    onClick={onOpenPredictions}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[38px] bg-[#C4B5FD] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
                  >
                    Make a Prediction
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {loading && competitiveEntries.length === 0 ? (
            <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading fan rankings">
              <div className="h-44 border border-[#342A49] bg-[#1C172B]" />
              <div className="h-48 border border-[#342A49] bg-[#1C172B]" />
            </div>
          ) : competitiveEntries.length === 0 ? (
            <div className="border border-[#342A49] bg-[#1C172B] px-6 py-12 text-center space-y-2">
              <Target className="w-7 h-7 text-[#C4B5FD] mx-auto opacity-85" aria-hidden="true" />
              <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[#F8FAFC]">
                No Scored Fan Predictions Yet
              </div>
              <p className="text-sm text-[#B5AACB] max-w-md mx-auto">
                Competitive standings appear exclusively once real registered fans have completed, scored over predictions.
              </p>
            </div>
          ) : (
            <>
              {/* Dynamic Podium: only occupied positions render */}
              {podiumRows.length > 0 && (
                <div className={`grid items-end gap-4 ${podiumGridClass}`}>
                  {podiumRows.map((entry) => {
                    const pos = (entry.rank <= 3 ? entry.rank : 3) as 1 | 2 | 3;
                    const style = RANK_STYLE[pos];
                    const isMe = currentUser && entry.userId === currentUser.id;
                    const delta = rankDeltas.get(entry.userId) ?? 0;

                    return (
                      <motion.div
                        layout
                        key={entry.userId}
                        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                        className={`border border-[#342A49] bg-[#1C172B] flex flex-col justify-between ${style.height} ${
                          podiumRows.length === 3
                            ? pos === 1
                              ? 'sm:order-2 border-[#FBBF24]/55'
                              : pos === 2
                                ? 'sm:order-1'
                                : 'sm:order-3'
                            : pos === 1
                              ? 'border-[#FBBF24]/55'
                              : ''
                        } ${isMe ? 'ring-1 ring-[#C4B5FD]' : ''}`}
                      >
                        <div className={`h-[4px] w-full ${style.bar}`} aria-hidden="true" />
                        <div className="p-5 flex flex-col justify-between flex-1 gap-5">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${style.accent}`}>
                              {pos === 1 ? <Crown className="w-3.5 h-3.5" aria-hidden="true" /> : <Medal className="w-3.5 h-3.5" aria-hidden="true" />}
                              #{entry.rank} · {style.label}
                            </span>
                            {delta !== 0 && (
                              <span
                                className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${
                                  delta > 0 ? 'text-[#34D399]' : 'text-[#FF6482]'
                                }`}
                              >
                                {delta > 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                                {Math.abs(delta)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3.5 min-w-0">
                            <FanAvatar name={entry.name} avatarColor={entry.avatarColor} size={pos === 1 ? 'xl' : 'lg'} />
                            <div className="min-w-0">
                              <div className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-[#F8FAFC] leading-tight truncate">
                                {entry.name}
                              </div>
                              <div className="text-[11px] text-[#B5AACB]">
                                Fan Predictor{isMe ? ' · YOU' : ''}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#342A49] tabular-nums">
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#B5AACB]">Points</div>
                              <div className={`font-display text-2xl sm:text-3xl font-extrabold mt-1 ${pos === 1 ? 'text-[#FBBF24]' : 'text-[#F8FAFC]'}`}>
                                {entry.totalPoints}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#B5AACB]">Exact</div>
                              <div className="font-display text-xl font-bold mt-1 text-[#F8FAFC]">
                                {entry.correctPredictions}
                                <span className="text-xs font-medium text-[#B5AACB]">/{entry.totalPredictions}</span>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#B5AACB]">Accuracy</div>
                              <div className="font-display text-xl font-bold mt-1 text-[#34D399]">
                                {entry.accuracy}%
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}

              <div className="border border-[#342A49] bg-[#1C172B] overflow-hidden">
                <div className="px-5 py-3 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold uppercase tracking-[0.08em] text-[#F8FAFC]">
                    Competitive Fan Standings
                  </h2>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                    Excludes sample &amp; test accounts
                  </span>
                </div>

                <div className="overflow-x-auto kb-scroll">
                  <table className="w-full text-sm min-w-[540px]">
                    <thead>
                      <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] border-b border-[#342A49] bg-[#100D1C]">
                        <th className="py-2.5 px-5 text-left w-20">Rank</th>
                        <th className="py-2.5 px-4 text-left">Fan</th>
                        <th className="py-2.5 px-4 text-right w-24">Points</th>
                        <th className="py-2.5 px-4 text-right w-20">Exact</th>
                        <th className="py-2.5 px-4 text-right w-20">Total</th>
                        <th className="py-2.5 px-5 text-right w-36">Accuracy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#342A49]">
                      {competitiveEntries.map((entry) => {
                        const isMe = currentUser && entry.userId === currentUser.id;
                        const delta = rankDeltas.get(entry.userId) ?? 0;
                        return (
                          <motion.tr
                            layout="position"
                            key={entry.userId}
                            transition={{ duration: 0.25 }}
                            className={isMe ? 'bg-[#29213D]' : 'hover:bg-[#231D36] transition-colors'}
                          >
                            <td className="py-3 px-5 tabular-nums font-display text-xl font-extrabold text-[#F8FAFC]">
                              <span className="inline-flex items-center gap-2">
                                #{entry.rank}
                                {delta !== 0 && (
                                  <span className={`inline-flex items-center text-[10px] font-bold ${delta > 0 ? 'text-[#34D399]' : 'text-[#FF6482]'}`}>
                                    {delta > 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                                    {Math.abs(delta)}
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <FanAvatar name={entry.name} avatarColor={entry.avatarColor} size="sm" />
                                <span className="font-semibold text-[#F8FAFC]">
                                  {entry.name}
                                  {isMe && (
                                    <span className="ml-2 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider bg-[#34D399]/15 border border-[#34D399]/50 text-[#34D399]">
                                      YOU
                                    </span>
                                  )}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-display text-xl font-extrabold tabular-nums text-[#F8FAFC]">
                              {entry.totalPoints}
                            </td>
                            <td className="py-3 px-4 text-right tabular-nums text-[#34D399] font-semibold">
                              {entry.correctPredictions}
                            </td>
                            <td className="py-3 px-4 text-right tabular-nums text-[#B5AACB]">
                              {entry.totalPredictions}
                            </td>
                            <td className="py-3 px-5 text-right tabular-nums font-semibold text-[#F8FAFC]">
                              {entry.accuracy}%
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Optional Collapsed Sample Reference Table */}
          {resolvedSampleEntries.length > 0 && (
            <div className="border border-[#342A49] bg-[#141023]">
              <button
                type="button"
                onClick={() => setShowSamplePreview((v) => !v)}
                aria-expanded={showSamplePreview}
                className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#1C172B] transition-colors"
              >
                <div>
                  <span className="font-display text-sm font-extrabold uppercase tracking-[0.12em] text-[#D8CBFF]">
                    Sample Scoring Preview ({resolvedSampleEntries.length})
                  </span>
                  <p className="text-[11px] text-[#B5AACB]">
                    Illustrative non-competitive accounts showing how 10/3/0 scoring ranks fans.
                  </p>
                </div>
                {showSamplePreview ? (
                  <ChevronUp className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                )}
              </button>

              {showSamplePreview && (
                <div className="overflow-x-auto kb-scroll border-t border-[#342A49]">
                  <table className="w-full text-sm min-w-[480px]">
                    <thead>
                      <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] border-b border-[#342A49] bg-[#100D1C]">
                        <th className="py-2 px-5 text-left w-16">#</th>
                        <th className="py-2 px-4 text-left">Sample Account</th>
                        <th className="py-2 px-4 text-right w-24">Points</th>
                        <th className="py-2 px-4 text-right w-24">Exact</th>
                        <th className="py-2 px-5 text-right w-28">Accuracy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#342A49]/80 tabular-nums">
                      {resolvedSampleEntries.map((entry) => (
                        <tr key={entry.userId}>
                          <td className="py-2.5 px-5 font-display text-base font-bold text-[#B5AACB]">{entry.rank}</td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-3">
                              <FanAvatar name={entry.name} avatarColor={entry.avatarColor} size="sm" />
                              <span className="text-[#D8CBFF] font-medium">{cleanDisplayName(entry.name)}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-display text-lg font-bold text-[#D8CBFF]">
                            {entry.totalPoints}
                          </td>
                          <td className="py-2.5 px-4 text-right text-[#B5AACB]">
                            {entry.correctPredictions}/{entry.totalPredictions}
                          </td>
                          <td className="py-2.5 px-5 text-right text-[#B5AACB]">{entry.accuracy}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
