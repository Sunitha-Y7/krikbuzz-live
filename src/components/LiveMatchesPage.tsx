import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Info,
  MapPin,
  Search,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { BallEvent, InningsScorecard, MatchSnapshot, MatchSummary, TeamInfo } from '../shared/types.ts';
import type { ConnectionState } from '../lib/matchStream.ts';
import type { EventFlashPayload } from './EventBurstAlert.tsx';
import { BallBadge } from './BallBadge.tsx';
import { WinProbabilityBar } from './WinProbabilityBar.tsx';
import {
  getTeamBroadcastMeta,
  STADIUM_NIGHT_BACKDROP,
  type TeamBroadcastMeta,
} from '../lib/teamMedia.ts';

export type StatusFilter = 'all' | 'live' | 'upcoming' | 'completed';
export type FormatFilter = 'all' | 'T20' | 'ODI' | 'Test';

interface LiveMatchesPageProps {
  matches: MatchSummary[];
  snapshot: MatchSnapshot | null;
  activeInnings: InningsScorecard | null;
  recentBalls: BallEvent[];
  loading: boolean;
  loadError: string | null;
  isOnline: boolean;
  connState: ConnectionState;
  connLabel: string;
  isFreshLive: boolean;
  onlineCount: number;
  eventFlash: EventFlashPayload | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (next: StatusFilter) => void;
  onOpenMatchCentre: (matchId: string) => void;
  onRetry: () => void;
}

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

const FORMAT_TABS: Array<{ id: FormatFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'T20', label: 'T20' },
  { id: 'ODI', label: 'ODI' },
  { id: 'Test', label: 'Test' },
];

function formatFixtureDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date TBC';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatStartTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function matchFormatEquals(actualFormat: string, filter: FormatFilter): boolean {
  if (filter === 'all') return true;
  const f = actualFormat.trim().toLowerCase();
  return f === filter.toLowerCase();
}

function TeamShieldLogo({
  team,
  meta,
  size = 'md',
}: {
  team: TeamInfo;
  meta: TeamBroadcastMeta;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : size === 'lg'
        ? 'w-12 h-12 sm:w-14 sm:h-14 text-base sm:text-lg'
        : 'w-9 h-9 text-xs';

  if (meta.crestSrc) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden bg-[#141023] border border-[#342A49]`}
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 84%, 84% 100%, 0 100%)' }}
      >
        <img
          src={meta.crestSrc}
          alt={`${team.name} logo`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-[1.16]"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 flex items-center justify-center font-display font-extrabold tracking-wider text-white border-b-2 border-white/30`}
      style={{
        backgroundColor: team.primaryColor || '#8B5CF6',
        clipPath: 'polygon(0 0, 100% 0, 100% 82%, 82% 100%, 0 100%)',
      }}
      aria-hidden="true"
    >
      {team.shortName.slice(0, 3).toUpperCase()}
    </div>
  );
}

function FeaturedPortrait({
  team,
  meta,
  side,
}: {
  team: TeamInfo;
  meta: TeamBroadcastMeta;
  side: 'left' | 'right';
}) {
  if (!meta.portraitSrc) return null;
  const accent = team.primaryColor || '#8B5CF6';
  const fadeMask = 'linear-gradient(to top, transparent 0%, black 24%, black 100%)';

  return (
    <div className="hidden md:block relative w-36 lg:w-48 h-44 lg:h-52 shrink-0 self-end overflow-hidden pointer-events-none select-none">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-35"
        style={{
          background:
            side === 'left'
              ? `radial-gradient(ellipse 75% 65% at 55% 45%, ${accent}, transparent 74%)`
              : `radial-gradient(ellipse 75% 65% at 45% 45%, ${accent}, transparent 74%)`,
        }}
      />
      <img
        src={meta.portraitSrc}
        alt={`${meta.featuredPlayer} — ${team.name}`}
        referrerPolicy="no-referrer"
        className="relative w-full h-full object-cover object-[50%_12%] mix-blend-lighten contrast-[1.06]"
        style={{ WebkitMaskImage: fadeMask, maskImage: fadeMask }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            side === 'left'
              ? 'linear-gradient(90deg, #141023 0%, transparent 18%, transparent 86%, #141023 100%)'
              : 'linear-gradient(90deg, #141023 0%, transparent 14%, transparent 82%, #141023 100%)',
        }}
      />
      <div
        className={`absolute bottom-1 z-10 ${
          side === 'left' ? 'left-1.5 right-1 text-left' : 'left-1 right-1.5 text-right'
        }`}
      >
        {meta.featuredRole && (
          <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD] leading-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {meta.jerseyNumber ? `#${meta.jerseyNumber} · ` : ''}
            {meta.featuredRole}
          </div>
        )}
        <div className="font-display text-sm font-extrabold uppercase tracking-wider text-[#F8FAFC] leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
          {meta.featuredPlayer}
        </div>
      </div>
    </div>
  );
}

/**
 * Editorial dark-lavender Live Matches Directory page.
 * Preserves the real WebSocket-backed snapshot for the featured match,
 * never redirects unavailable fixtures to an unrelated demo match,
 * and groups listings cleanly into Currently Live, Upcoming, and Completed.
 */
export function LiveMatchesPage({
  matches,
  snapshot,
  activeInnings,
  recentBalls,
  loading,
  loadError,
  isOnline,
  connState,
  connLabel,
  isFreshLive,
  onlineCount,
  eventFlash,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onOpenMatchCentre,
  onRetry,
}: LiveMatchesPageProps) {
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [expandedFixtureId, setExpandedFixtureId] = useState<string | null>(null);

  const sourceMatches = useMemo<MatchSummary[]>(() => {
    if (matches.length > 0) return matches;
    if (snapshot) return [snapshot.match];
    return [];
  }, [matches, snapshot]);

  const counts = useMemo(() => {
    const live = sourceMatches.filter((m) => m.status === 'live').length;
    const upcoming = sourceMatches.filter((m) => m.status === 'upcoming').length;
    const completed = sourceMatches.filter((m) => m.status === 'completed').length;
    return { all: sourceMatches.length, live, upcoming, completed };
  }, [sourceMatches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceMatches.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!matchFormatEquals(m.format, formatFilter)) return false;
      if (q) {
        const hay = [
          m.title,
          m.tournament,
          m.venue,
          m.format,
          m.teams[0].name,
          m.teams[0].shortName,
          m.teams[1].name,
          m.teams[1].shortName,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [sourceMatches, statusFilter, formatFilter, searchQuery]);

  const grouped = useMemo(() => {
    return {
      live: filteredMatches.filter((m) => m.status === 'live'),
      upcoming: filteredMatches.filter((m) => m.status === 'upcoming'),
      completed: filteredMatches.filter((m) => m.status === 'completed'),
    };
  }, [filteredMatches]);

  // Show the rich Esports Face-Off featured match only when the authoritative live match passes active filters
  const featuredLiveMatch = useMemo(() => {
    if (!snapshot || !activeInnings) return null;
    const inFiltered = filteredMatches.some((m) => m.id === snapshot.match.id);
    if (!inFiltered || snapshot.match.status !== 'live') return null;
    return snapshot;
  }, [snapshot, activeInnings, filteredMatches]);

  const resetFilters = () => {
    onSearchChange('');
    onStatusFilterChange('all');
    setFormatFilter('all');
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== 'all' || formatFilter !== 'all';

  // Connection state badge color
  const connToneClass =
    !isOnline || connState === 'offline'
      ? 'text-[#FBBF24] border-[#FBBF24]/50'
      : isFreshLive
        ? 'text-[#FF6482] border-[#FF6482]/50'
        : 'text-[#C4B5FD] border-[#342A49]';

  if (loading && sourceMatches.length === 0) {
    return (
      <div className="space-y-6 pt-3 animate-pulse" aria-busy="true" aria-label="Loading live matches">
        <div className="border-b border-[#342A49] pb-4 flex justify-between gap-4">
          <div className="h-10 w-64 bg-[#1C172B]" />
          <div className="h-10 w-56 bg-[#1C172B]" />
        </div>
        <div className="h-72 border border-[#342A49] bg-[#1C172B]" />
        <div className="space-y-2">
          <div className="h-20 border border-[#342A49] bg-[#1C172B]" />
          <div className="h-20 border border-[#342A49] bg-[#1C172B]" />
        </div>
      </div>
    );
  }

  if (loadError && sourceMatches.length === 0) {
    return (
      <div role="alert" className="border border-[#FF6482]/45 bg-[#1C172B] px-6 py-12 text-center space-y-4">
        <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[#FF6482]">
          Unable to Load Live Matches
        </div>
        <p className="text-sm text-[#B5AACB] max-w-md mx-auto">{loadError}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-6 min-h-[44px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  // Featured live match derived values
  const featuredTeamA = featuredLiveMatch?.match.teams[0] ?? null;
  const featuredTeamB = featuredLiveMatch?.match.teams[1] ?? null;
  const featuredMetaA = featuredTeamA ? getTeamBroadcastMeta(featuredTeamA) : null;
  const featuredMetaB = featuredTeamB ? getTeamBroadcastMeta(featuredTeamB) : null;

  const teamAScore =
    featuredLiveMatch && featuredTeamA
      ? featuredLiveMatch.innings1.battingTeam.id === featuredTeamA.id
        ? `${featuredLiveMatch.innings1.runs}/${featuredLiveMatch.innings1.wickets} (${featuredLiveMatch.innings1.overs})`
        : featuredLiveMatch.innings2 && featuredLiveMatch.innings2.battingTeam.id === featuredTeamA.id
          ? `${featuredLiveMatch.innings2.runs}/${featuredLiveMatch.innings2.wickets} (${featuredLiveMatch.innings2.overs})`
          : 'Yet to bat'
      : '';

  const teamBScore =
    featuredLiveMatch && featuredTeamB
      ? featuredLiveMatch.innings1.battingTeam.id === featuredTeamB.id
        ? `${featuredLiveMatch.innings1.runs}/${featuredLiveMatch.innings1.wickets} (${featuredLiveMatch.innings1.overs})`
        : featuredLiveMatch.innings2 && featuredLiveMatch.innings2.battingTeam.id === featuredTeamB.id
          ? `${featuredLiveMatch.innings2.runs}/${featuredLiveMatch.innings2.wickets} (${featuredLiveMatch.innings2.overs})`
          : 'Yet to bat'
      : '';

  const scoreAnimKey = activeInnings
    ? `${activeInnings.innings}-${activeInnings.runs}-${activeInnings.wickets}-${activeInnings.legalBalls}`
    : '';

  const eventBanner =
    eventFlash?.tone === 'wicket'
      ? {
          glyph: 'W',
          tag: 'WICKET DOWN',
          accentHex: '#FF6482',
          accentBg: 'bg-[#FF6482] text-[#100D1C]',
          accentText: 'text-[#FF6482]',
          durationSec: 2.4,
        }
      : eventFlash?.tone === 'six'
        ? {
            glyph: '6',
            tag: 'MAXIMUM',
            accentHex: '#C4B5FD',
            accentBg: 'bg-[#C4B5FD] text-[#100D1C]',
            accentText: 'text-[#C4B5FD]',
            durationSec: 2.0,
          }
        : eventFlash?.tone === 'four'
          ? {
              glyph: '4',
              tag: 'BOUNDARY',
              accentHex: '#34D399',
              accentBg: 'bg-[#34D399] text-[#100D1C]',
              accentText: 'text-[#34D399]',
              durationSec: 1.8,
            }
          : eventFlash?.tone === 'milestone'
            ? {
                glyph: /CENTURY/i.test(eventFlash.label) ? '100' : '50',
                tag: /CENTURY/i.test(eventFlash.label) ? 'CENTURY' : 'HALF-CENTURY',
                accentHex: '#FBBF24',
                accentBg: 'bg-[#FBBF24] text-[#100D1C]',
                accentText: 'text-[#FBBF24]',
                durationSec: 2.8,
              }
            : null;

  const renderMatchGroup = (
    heading: string,
    items: MatchSummary[],
    accentDotClass: string,
    groupByDate: boolean
  ) => {
    if (items.length === 0) return null;

    // Optional date/tournament grouping header inside Upcoming / Completed
    const sections: Array<{ label: string | null; rows: MatchSummary[] }> = [];
    if (groupByDate) {
      const map = new Map<string, MatchSummary[]>();
      for (const item of items) {
        const key = `${formatFixtureDate(item.startTime)} · ${item.tournament}`;
        const list = map.get(key) ?? [];
        list.push(item);
        map.set(key, list);
      }
      for (const [label, rows] of map.entries()) {
        sections.push({ label, rows });
      }
    } else {
      sections.push({ label: null, rows: items });
    }

    return (
      <section aria-label={heading} className="space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#342A49] pb-2">
          <div className="flex items-center gap-2.5">
            <span className={`w-2 h-2 shrink-0 ${accentDotClass}`} aria-hidden="true" />
            <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-[0.06em] text-[#F8FAFC] leading-none">
              {heading}
            </h2>
          </div>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] tabular-nums">
            {items.length} {items.length === 1 ? 'match' : 'matches'}
          </span>
        </div>

        <div className="space-y-3">
          {sections.map((section) => (
            <div key={section.label ?? heading} className="border border-[#342A49] bg-[#1C172B]">
              {section.label && (
                <div className="px-4 sm:px-5 py-1.5 border-b border-[#342A49] bg-[#141023] text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                  {section.label}
                </div>
              )}

              <div className="divide-y divide-[#342A49]">
                {section.rows.map((m) => {
                  const hasLiveCentre = m.id === 'demo' && Boolean(snapshot);
                  const isLive = m.status === 'live';
                  const isExpanded = expandedFixtureId === m.id;
                  const meta0 = getTeamBroadcastMeta(m.teams[0]);
                  const meta1 = getTeamBroadcastMeta(m.teams[1]);
                  const score1 =
                    hasLiveCentre && snapshot ? snapshot.match.innings1Score : m.innings1Score;
                  const score2 =
                    hasLiveCentre && snapshot ? snapshot.match.innings2Score : m.innings2Score;
                  const statusNote =
                    hasLiveCentre && snapshot ? snapshot.match.statusNote : m.statusNote;
                  const startClock = formatStartTime(m.startTime);

                  const handleRowAction = () => {
                    if (hasLiveCentre) {
                      onOpenMatchCentre(m.id);
                    } else {
                      setExpandedFixtureId((prev) => (prev === m.id ? null : m.id));
                    }
                  };

                  return (
                    <div key={m.id}>
                      <div
                        className="group relative grid grid-cols-1 lg:grid-cols-[150px_1fr_1.15fr_190px] gap-3 lg:gap-6 items-center px-4 sm:px-5 py-4 hover:bg-[#231D36] transition-colors"
                      >
                        {/* Left thin team color accent */}
                        <span
                          aria-hidden="true"
                          className="hidden sm:block absolute left-0 top-0 bottom-0 w-[3px]"
                          style={{
                            backgroundColor: isLive
                              ? '#FF6482'
                              : m.status === 'completed'
                                ? '#34D399'
                                : '#342A49',
                          }}
                        />

                        {/* Col 1: Status & Data Origin */}
                        <div className="flex lg:flex-col items-center lg:items-start gap-2.5 lg:gap-1 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${
                              isLive
                                ? 'text-[#FF6482]'
                                : m.status === 'completed'
                                  ? 'text-[#34D399]'
                                  : 'text-[#C4B5FD]'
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
                              m.simulated ? 'text-[#C4B5FD]' : 'text-[#B5AACB]'
                            }`}
                          >
                            {m.simulated ? 'Simulated' : 'Official Fixture'}
                          </span>
                          <span className="lg:hidden ml-auto text-[10px] font-bold uppercase tracking-[0.12em] text-[#B5AACB]">
                            {m.format} · {m.maxOvers} ov
                          </span>
                        </div>

                        {/* Col 2: Teams & Scores */}
                        <div className="space-y-2 min-w-0">
                          <div className="flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-2.5 min-w-0">
                              <TeamShieldLogo team={m.teams[0]} meta={meta0} size="sm" />
                              <span className="text-sm sm:text-[15px] font-semibold text-[#F8FAFC] truncate">
                                {m.teams[0].name}
                              </span>
                            </span>
                            <span className="font-display text-lg sm:text-xl font-extrabold tabular-nums text-[#F8FAFC] shrink-0">
                              {score1 || '—'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-2.5 min-w-0">
                              <TeamShieldLogo team={m.teams[1]} meta={meta1} size="sm" />
                              <span className="text-sm sm:text-[15px] font-semibold text-[#F8FAFC] truncate">
                                {m.teams[1].name}
                              </span>
                            </span>
                            <span className="font-display text-lg sm:text-xl font-extrabold tabular-nums text-[#F8FAFC] shrink-0">
                              {score2 || '—'}
                            </span>
                          </div>
                        </div>

                        {/* Col 3: Competition, Venue, Time & Result */}
                        <div className="min-w-0 space-y-1 text-xs text-[#B5AACB]">
                          <div className="font-semibold uppercase tracking-[0.1em] text-[10px] text-[#C4B5FD] truncate">
                            {m.tournament} · {m.format} · {m.maxOvers} ov
                          </div>
                          <div className="flex items-center gap-1.5 truncate">
                            <MapPin className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                            <span className="truncate">{m.venue}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                            <span className={m.status === 'completed' ? 'text-[#34D399] font-medium' : 'text-[#F8FAFC]/85'}>
                              {statusNote}
                            </span>
                            {m.status === 'upcoming' && startClock && (
                              <span className="inline-flex items-center gap-1 text-[#B5AACB] tabular-nums">
                                <Clock className="w-3 h-3" aria-hidden="true" />
                                {startClock}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Col 4: Action */}
                        <div className="flex lg:justify-end">
                          <button
                            type="button"
                            onClick={handleRowAction}
                            aria-expanded={hasLiveCentre ? undefined : isExpanded}
                            className={`w-full lg:w-auto inline-flex items-center justify-center gap-2 px-4 min-h-[42px] font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                              hasLiveCentre
                                ? 'bg-[#C4B5FD] text-[#100D1C] hover:bg-[#D8CBFF]'
                                : 'border border-[#342A49] text-[#F8FAFC] hover:border-[#C4B5FD] hover:text-[#C4B5FD]'
                            }`}
                          >
                            {hasLiveCentre ? (
                              <>
                                Match Centre
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </>
                            ) : (
                              <>
                                {isExpanded ? 'Hide Details' : 'Fixture Info'}
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Honest Inline Fixture Info Drawer for matches without live WebSocket telemetry */}
                      <AnimatePresence initial={false}>
                        {!hasLiveCentre && isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            className="overflow-hidden border-t border-[#342A49] bg-[#100D1C]"
                          >
                            <div className="px-4 sm:px-5 py-4 space-y-4">
                              <div className="flex items-start gap-2.5 border-l-2 border-[#8B5CF6] pl-3 py-0.5 text-xs text-[#D8CBFF]">
                                <Info className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
                                <p>
                                  {m.status === 'upcoming'
                                    ? 'Ball-by-ball Match Centre stream is not available yet for this upcoming fixture. Below is the official schedule metadata synced from the server.'
                                    : 'No live ball-by-ball Match Centre replay is available for this completed fixture. Showing the saved match summary from the server.'}
                                </p>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                                    Toss / Schedule
                                  </div>
                                  <div className="text-[#F8FAFC] mt-0.5">{m.toss || 'TBC'}</div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                                    Venue
                                  </div>
                                  <div className="text-[#F8FAFC] mt-0.5">{m.venue}</div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                                    Format & Date
                                  </div>
                                  <div className="text-[#F8FAFC] mt-0.5 tabular-nums">
                                    {m.format} ({m.maxOvers} ov) · {formatFixtureDate(m.startTime)}
                                    {startClock ? ` · ${startClock}` : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#342A49]">
                                {[m.teams[0], m.teams[1]].map((team) => {
                                  const tm = getTeamBroadcastMeta(team);
                                  return (
                                    <div key={team.id} className="space-y-1.5">
                                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F8FAFC]">
                                        <span
                                          className="w-1.5 h-3.5 shrink-0"
                                          style={{ backgroundColor: team.primaryColor || '#8B5CF6' }}
                                          aria-hidden="true"
                                        />
                                        <span>{team.name}</span>
                                        {tm.captain && (
                                          <span className="text-[10px] font-semibold text-[#C4B5FD] normal-case tracking-normal ml-auto">
                                            Capt: {tm.captain}
                                          </span>
                                        )}
                                      </div>
                                      {team.players.length > 0 ? (
                                        <div className="flex items-start gap-1.5 text-[11px] text-[#B5AACB]">
                                          <Users className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-60" aria-hidden="true" />
                                          <span>{team.players.join(' · ')}</span>
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-[#B5AACB]">Squad list not published yet.</p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-7 sm:space-y-8 pt-1">
      {/* 1. Compact Professional Page Header + Working Search & Filters */}
      <header className="border-b border-[#342A49] pb-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[#F8FAFC]">
                Live Matches
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#FF6482]/50 text-[#FF6482] text-[11px] font-bold uppercase tracking-[0.14em] tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6482] live-ring" aria-hidden="true" />
                {counts.live} Live
              </span>
              <span className={`inline-flex items-center gap-1.5 px-2 py-1 border text-[10px] font-bold uppercase tracking-[0.14em] ${connToneClass}`}>
                {isFreshLive ? (
                  <Wifi className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                )}
                {connLabel}
              </span>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-72 shrink-0">
            <Search
              className="w-4 h-4 text-[#B5AACB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search team, venue, tournament..."
              aria-label="Search live matches and fixtures"
              className="w-full pl-9 pr-9 min-h-[42px] bg-[#1C172B] border border-[#342A49] text-xs text-[#F8FAFC] placeholder:text-[#B5AACB]/70 focus:outline-none focus:border-[#C4B5FD] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="p-1.5 absolute right-1.5 top-1/2 -translate-y-1/2 text-[#B5AACB] hover:text-[#F8FAFC]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Status & Format Filter Bar — compact, single-row horizontally scrollable on mobile */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#342A49]/70">
          {/* Status tabs */}
          <div
            role="tablist"
            aria-label="Filter by match status"
            className="flex items-center gap-1 overflow-x-auto kb-scroll pb-0.5"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStatusFilterChange(tab.id)}
                  className={`relative px-3 min-h-[38px] text-xs font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active
                      ? 'bg-[#C4B5FD] text-[#100D1C]'
                      : 'text-[#B5AACB] hover:text-[#F8FAFC] hover:bg-[#1C172B]'
                  }`}
                >
                  {tab.label}
                  <span className={`ml-1.5 tabular-nums ${active ? 'opacity-70' : 'opacity-55'}`}>
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Format tabs */}
          <div
            role="tablist"
            aria-label="Filter by match format"
            className="flex items-center gap-1 overflow-x-auto kb-scroll pb-0.5"
          >
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] mr-1.5 shrink-0">
              Format
            </span>
            {FORMAT_TABS.map((fmt) => {
              const active = formatFilter === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFormatFilter(fmt.id)}
                  className={`px-3 min-h-[34px] border text-[11px] font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active
                      ? 'border-[#C4B5FD] text-[#C4B5FD] bg-[#1C172B]'
                      : 'border-[#342A49] text-[#B5AACB] hover:text-[#F8FAFC] hover:border-[#8B5CF6]'
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Offline warning inline notice */}
      {(!isOnline || connState === 'offline') && (
        <div
          role="status"
          className="border-l-2 border-[#FBBF24] bg-[#1C172B] px-4 py-2.5 text-xs text-[#F8FAFC] flex items-center gap-2.5"
        >
          <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <span>Showing cached match data while offline. Live updates will resume automatically on reconnect.</span>
        </div>
      )}

      {/* 2. Featured Live Match — Esports-Inspired Broadcast Face-Off */}
      {featuredLiveMatch && activeInnings && featuredTeamA && featuredTeamB && featuredMetaA && featuredMetaB && (
        <section
          aria-label="Featured live match"
          className="relative border border-[#342A49] bg-[#1C172B] overflow-hidden"
        >
          {/* Team color dual hairline */}
          <div className="h-[3px] w-full flex" aria-hidden="true">
            <div className="flex-1" style={{ backgroundColor: featuredTeamA.primaryColor || '#8B5CF6' }} />
            <div className="flex-1" style={{ backgroundColor: featuredTeamB.primaryColor || '#C4B5FD' }} />
          </div>

          {/* Subtle cinematic stadium backdrop without hurting readability */}
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
            <img
              src={STADIUM_NIGHT_BACKDROP}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-[0.12] scale-[1.03]"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(16,13,28,0.88) 0%, rgba(20,16,35,0.92) 55%, rgba(28,23,43,0.98) 100%)',
              }}
            />
          </div>

          {/* Top Featured Meta Bar */}
          <div className="relative z-10 border-b border-[#342A49] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B5AACB]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[#FF6482]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6482] live-ring" aria-hidden="true" />
                Featured Live
              </span>
              <span className="opacity-35" aria-hidden="true">|</span>
              <span className="truncate">{featuredLiveMatch.match.tournament}</span>
              <span className="hidden sm:inline opacity-35" aria-hidden="true">|</span>
              <span className="hidden sm:inline truncate">{featuredLiveMatch.match.venue}</span>
            </div>

            <div className="flex items-center gap-3 tabular-nums shrink-0">
              <span
                className={`px-2 py-0.5 border text-[10px] tracking-[0.14em] ${
                  featuredLiveMatch.match.simulated
                    ? 'border-[#8B5CF6]/65 text-[#C4B5FD]'
                    : 'border-[#34D399]/65 text-[#34D399]'
                }`}
              >
                {featuredLiveMatch.match.simulated ? 'Simulated Match' : 'Official Match'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                {onlineCount}
              </span>
            </div>
          </div>

          {/* Inline Broadcast Event Ribbon */}
          <AnimatePresence initial={false}>
            {eventFlash && eventBanner && (
              <motion.div
                key={eventFlash.id}
                role="status"
                aria-live="polite"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22 }}
                className="relative z-10 overflow-hidden border-b border-[#342A49]"
              >
                <div className="bg-[#141023]">
                  <div className="flex items-stretch min-h-[50px]">
                    <div
                      className={`w-[58px] sm:w-[68px] shrink-0 flex items-center justify-center ${eventBanner.accentBg}`}
                      style={{ clipPath: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)' }}
                    >
                      <span className="font-display text-2xl sm:text-3xl font-extrabold leading-none tabular-nums">
                        {eventBanner.glyph}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 px-3.5 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] leading-none shrink-0 ${eventBanner.accentText}`}>
                          {eventBanner.tag}
                        </span>
                        <span className="h-3.5 w-[1px] bg-[#342A49] shrink-0" aria-hidden="true" />
                        <span className="font-display text-base sm:text-lg font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC] truncate">
                          {eventFlash.label.replace(/^(WICKET|SIX|FOUR|FIFTY|CENTURY)\s*·\s*/i, '')}
                        </span>
                      </div>
                      {eventFlash.sublabel && (
                        <span className="text-xs font-semibold text-[#D8CBFF] tabular-nums shrink-0">
                          {eventFlash.sublabel}
                        </span>
                      )}
                    </div>
                  </div>
                  <motion.div
                    aria-hidden="true"
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: eventBanner.durationSec, ease: 'linear' }}
                    className="h-[2px] w-full origin-left"
                    style={{ backgroundColor: eventBanner.accentHex }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Esports VS Face-Off Row */}
          <div className="relative z-10 border-b border-[#342A49] grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch">
            {/* Team A */}
            <div className="flex items-end justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 md:pb-0 min-w-0">
              <div className="space-y-1.5 min-w-0 self-center md:pb-5">
                <div className="flex items-center gap-3">
                  <TeamShieldLogo team={featuredTeamA} meta={featuredMetaA} size="lg" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                      {activeInnings.battingTeam.id === featuredTeamA.id ? 'Batting' : 'Bowling'}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase leading-none text-[#F8FAFC] truncate">
                      {featuredTeamA.name}
                    </h2>
                  </div>
                </div>
                <div className="font-display text-xl font-bold tabular-nums text-[#F8FAFC]">
                  {teamAScore}
                </div>
                {featuredMetaA.captain && (
                  <div className="text-[11px] text-[#B5AACB]">
                    Captain: <strong className="text-[#F8FAFC] font-semibold">{featuredMetaA.captain} (C)</strong>
                  </div>
                )}
              </div>
              <FeaturedPortrait team={featuredTeamA} meta={featuredMetaA} side="left" />
            </div>

            {/* Central VS */}
            <div className="flex md:flex-col items-center justify-center gap-2 px-5 py-2 md:py-4 border-y md:border-y-0 md:border-x border-[#342A49] bg-[#100D1C]/85">
              <span className="font-display text-3xl sm:text-4xl font-extrabold italic tracking-[0.06em] text-[#C4B5FD] leading-none">
                VS
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] whitespace-nowrap tabular-nums">
                {featuredLiveMatch.match.format} · {featuredLiveMatch.match.maxOvers} OV
              </span>
            </div>

            {/* Team B */}
            <div className="flex flex-row-reverse md:flex-row items-end justify-between gap-3 px-4 sm:px-6 pt-3 pb-4 md:pt-4 md:pb-0 min-w-0">
              <FeaturedPortrait team={featuredTeamB} meta={featuredMetaB} side="right" />
              <div className="space-y-1.5 min-w-0 self-center md:pb-5 md:text-right flex flex-col md:items-end">
                <div className="flex items-center md:flex-row-reverse gap-3">
                  <TeamShieldLogo team={featuredTeamB} meta={featuredMetaB} size="lg" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                      {activeInnings.battingTeam.id === featuredTeamB.id ? 'Batting' : 'Bowling'}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase leading-none text-[#F8FAFC] truncate">
                      {featuredTeamB.name}
                    </h2>
                  </div>
                </div>
                <div className="font-display text-xl font-bold tabular-nums text-[#F8FAFC]">
                  {teamBScore}
                </div>
                {featuredMetaB.captain && (
                  <div className="text-[11px] text-[#B5AACB]">
                    Captain: <strong className="text-[#F8FAFC] font-semibold">{featuredMetaB.captain} (C)</strong>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Real-Time Score Priority Band */}
          <div className="relative z-10 px-4 sm:px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5" aria-live="polite">
                <span className="font-display text-lg sm:text-xl font-bold uppercase tracking-[0.1em] text-[#C4B5FD]">
                  {activeInnings.battingTeam.shortName}
                </span>
                <span
                  key={scoreAnimKey}
                  className="font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold tabular-nums leading-[0.86] text-[#F8FAFC] kb-digit-bump"
                >
                  {activeInnings.runs}/{activeInnings.wickets}
                </span>
                <span className="font-display text-xl sm:text-2xl font-medium tabular-nums text-[#B5AACB]">
                  ({activeInnings.overs}/{featuredLiveMatch.match.maxOvers}.0 ov)
                </span>
                {featuredLiveMatch.resultText ? (
                  <span className="text-sm font-semibold text-[#34D399]">{featuredLiveMatch.resultText}</span>
                ) : featuredLiveMatch.runsNeeded !== null && featuredLiveMatch.ballsRemaining !== null ? (
                  <span className="text-sm font-semibold text-[#C4B5FD] tabular-nums">
                    Need {featuredLiveMatch.runsNeeded} off {featuredLiveMatch.ballsRemaining} balls
                  </span>
                ) : (
                  <span className="text-xs font-medium text-[#B5AACB]">{featuredLiveMatch.match.statusNote}</span>
                )}
              </div>

              {/* Metrics inline hairline row */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums text-[#B5AACB]">
                <span>
                  CRR <strong className="text-[#F8FAFC] font-bold ml-1">{activeInnings.runRate.toFixed(2)}</strong>
                </span>
                {featuredLiveMatch.requiredRunRate !== null && (
                  <span>
                    RRR{' '}
                    <strong className="text-[#C4B5FD] font-bold ml-1">
                      {featuredLiveMatch.requiredRunRate.toFixed(2)}
                    </strong>
                  </span>
                )}
                {featuredLiveMatch.target !== null && (
                  <span>
                    Target <strong className="text-[#F8FAFC] font-bold ml-1">{featuredLiveMatch.target}</strong>
                  </span>
                )}
                <span className="sm:hidden truncate">{featuredLiveMatch.match.venue}</span>
              </div>

              {/* Recent Balls + Win Prob */}
              <div className="flex flex-col md:flex-row md:items-center gap-4 pt-3 border-t border-[#342A49]">
                <div className="flex items-center gap-1.5 overflow-x-auto kb-scroll pb-0.5 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] mr-2 shrink-0">
                    Recent
                  </span>
                  {recentBalls.map((b) => (
                    <BallBadge
                      key={b.id}
                      ball={b}
                      size="sm"
                      animate={b.isBoundaryFour || b.isBoundarySix || b.isWicket}
                    />
                  ))}
                </div>
                <div className="w-full md:w-64 shrink-0 md:ml-auto">
                  <WinProbabilityBar
                    battingTeamShort={featuredLiveMatch.winProbability.battingTeamShort}
                    bowlingTeamShort={featuredLiveMatch.winProbability.bowlingTeamShort}
                    battingWinPct={featuredLiveMatch.winProbability.battingWinPct}
                    bowlingWinPct={featuredLiveMatch.winProbability.bowlingWinPct}
                    battingColor={activeInnings.battingTeam.primaryColor || '#8B5CF6'}
                    bowlingColor={activeInnings.bowlingTeam.primaryColor || '#C4B5FD'}
                    variant="compact"
                    sharp
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenMatchCentre(featuredLiveMatch.match.id)}
              className="w-full lg:w-auto lg:self-center inline-flex items-center justify-center gap-2.5 px-6 min-h-[48px] bg-[#C4B5FD] text-[#100D1C] font-display text-base font-extrabold uppercase tracking-[0.1em] hover:bg-[#D8CBFF] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8FAFC]"
            >
              View Match Centre
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* 3. Organized Match Listings */}
      {filteredMatches.length === 0 ? (
        <div className="border border-[#342A49] bg-[#1C172B] px-6 py-12 text-center space-y-4">
          <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[#F8FAFC]">
            No Matches Found
          </div>
          <p className="text-sm text-[#B5AACB] max-w-md mx-auto">
            {hasActiveFilters
              ? 'No matches match your current search, status, or format filters.'
              : 'There are no matches published from the live server right now.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {renderMatchGroup('Currently Live', grouped.live, 'bg-[#FF6482]', false)}
          {renderMatchGroup('Upcoming', grouped.upcoming, 'bg-[#C4B5FD]', true)}
          {renderMatchGroup('Completed', grouped.completed, 'bg-[#34D399]', true)}
        </div>
      )}
    </div>
  );
}
