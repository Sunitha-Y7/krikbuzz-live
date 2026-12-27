import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
  MapPin,
  Search,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { MatchSnapshot, MatchSummary, TeamInfo } from '../shared/types.ts';
import type { ConnectionState } from '../lib/matchStream.ts';
import { getTeamBroadcastMeta } from '../lib/teamMedia.ts';

type StatusFilter = 'all' | 'live' | 'upcoming' | 'completed';
type FormatFilter = 'all' | 'T20' | 'ODI' | 'Test';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

interface SchedulePageProps {
  matches: MatchSummary[];
  snapshot: MatchSnapshot | null;
  loading: boolean;
  loadError: string | null;
  isOnline: boolean;
  connState: ConnectionState;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (next: StatusFilter) => void;
  isAdminUser: boolean;
  onOpenAdmin: () => void;
  onOpenMatchCentre: (matchId: string) => void;
  onRetry: () => void;
  notifPermission: NotificationPermission | 'unsupported';
  reminders: string[];
  onToggleReminder: (match: MatchSummary) => Promise<string>;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDateKey(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return toLocalDateKey(d);
}

function startOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function formatDateHeading(dateKey: string, todayKey: string): { label: string; isToday: boolean } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const label = dt.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return { label, isToday: dateKey === todayKey };
}

function formatMatchTimes(iso: string, localTz: string): { localTime: string; istTime: string | null } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return { localTime: 'TBC', istTime: null };

  const localTime = dt.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  if (localTz === 'Asia/Kolkata' || localTz === 'Asia/Calcutta') {
    return { localTime, istTime: null };
  }

  const istFormatted = dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

  return { localTime, istTime: `${istFormatted} IST` };
}

function TeamLogoMini({ team }: { team: TeamInfo }) {
  const meta = getTeamBroadcastMeta(team);
  if (meta.crestSrc) {
    return (
      <div
        className="w-6 h-6 shrink-0 overflow-hidden bg-[#141023] border border-[#342A49]"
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
    <span
      className="w-6 h-6 shrink-0 inline-flex items-center justify-center font-display text-[10px] font-extrabold text-white tracking-tight"
      style={{
        backgroundColor: team.primaryColor || '#8B5CF6',
        clipPath: 'polygon(0 0, 100% 0, 100% 82%, 82% 100%, 0 100%)',
      }}
      aria-hidden="true"
    >
      {team.shortName.slice(0, 3).toUpperCase()}
    </span>
  );
}

/**
 * Editorial dark-lavender cricket Match Schedule page.
 * Features an interactive weekly + expandable monthly calendar, real date dots,
 * local + IST timezone times, real multi-facet filters, chronological date groups,
 * browser-honest match reminders, and inline fixture/result drawers.
 */
export function SchedulePage({
  matches,
  snapshot,
  loading,
  loadError,
  isOnline,
  connState,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  isAdminUser,
  onOpenAdmin,
  onOpenMatchCentre,
  onRetry,
  notifPermission,
  reminders,
  onToggleReminder,
}: SchedulePageProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);
  const localTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    } catch {
      return 'Local';
    }
  }, []);

  const [viewMonth, setViewMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [weekAnchor, setWeekAnchor] = useState<Date>(() => startOfWeek(today));
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [monthExpanded, setMonthExpanded] = useState<boolean>(false);

  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [tournamentFilter, setTournamentFilter] = useState<string>('all');
  const [expandedFixtureId, setExpandedFixtureId] = useState<string | null>(null);

  const [reminderFeedback, setReminderFeedback] = useState<{ id: string; text: string } | null>(null);

  const sourceMatches = useMemo<MatchSummary[]>(() => {
    if (matches.length > 0) return matches;
    if (snapshot) return [snapshot.match];
    return [];
  }, [matches, snapshot]);

  // Real available tournaments strictly from API data
  const tournaments = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const m of sourceMatches) {
      if (m.tournament.trim()) set.add(m.tournament.trim());
    }
    return Array.from(set).sort();
  }, [sourceMatches]);

  // Index of actual matches per local calendar date for calendar indicators
  const dateMatchStatusMap = useMemo(() => {
    const map = new Map<string, { live: number; upcoming: number; completed: number; total: number }>();
    for (const m of sourceMatches) {
      const key = parseIsoDateKey(m.startTime);
      if (!key) continue;
      const cur = map.get(key) ?? { live: 0, upcoming: 0, completed: 0, total: 0 };
      cur[m.status] += 1;
      cur.total += 1;
      map.set(key, cur);
    }
    return map;
  }, [sourceMatches]);

  // Weekly 7-day strip starting at weekAnchor
  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekAnchor.getFullYear(), weekAnchor.getMonth(), weekAnchor.getDate() + i);
      return { date: d, key: toLocalDateKey(d) };
    });
  }, [weekAnchor]);

  // Expandable full month grid cells (aligned Sun–Sat)
  const monthCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ date: Date; key: string; inMonth: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ date: d, key: toLocalDateKey(d), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, key: toLocalDateKey(d), inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const nextOffset = cells.length - (startWeekday + daysInMonth) + 1;
      const d = new Date(year, month + 1, nextOffset);
      cells.push({ date: d, key: toLocalDateKey(d), inMonth: false });
    }
    return cells;
  }, [viewMonth]);

  // Apply all real filters chronologically
  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceMatches
      .filter((m) => {
        if (selectedDateKey) {
          const k = parseIsoDateKey(m.startTime);
          if (k !== selectedDateKey) return false;
        }
        if (statusFilter !== 'all' && m.status !== statusFilter) return false;
        if (formatFilter !== 'all' && m.format.trim().toLowerCase() !== formatFilter.toLowerCase()) {
          return false;
        }
        if (tournamentFilter !== 'all' && m.tournament !== tournamentFilter) return false;
        if (q) {
          const hay = [
            m.title,
            m.tournament,
            m.venue,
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
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [sourceMatches, selectedDateKey, statusFilter, formatFilter, tournamentFilter, searchQuery]);

  // Group filtered fixtures chronologically by local date
  const dateGroups = useMemo(() => {
    const map = new Map<string, MatchSummary[]>();
    for (const m of filteredMatches) {
      const key = parseIsoDateKey(m.startTime) ?? 'tbc';
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'tbc') return 1;
      if (b === 'tbc') return -1;
      return a.localeCompare(b);
    });
  }, [filteredMatches]);

  const monthTitle = viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const shiftMonth = (delta: number) => {
    const next = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + delta, 1);
    setViewMonth(next);
    setWeekAnchor(startOfWeek(next));
  };

  const shiftWeek = (delta: number) => {
    const next = new Date(weekAnchor.getFullYear(), weekAnchor.getMonth(), weekAnchor.getDate() + delta * 7);
    setWeekAnchor(next);
    setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setWeekAnchor(startOfWeek(now));
    setSelectedDateKey(toLocalDateKey(now));
  };

  const handleSelectDate = (d: Date, key: string) => {
    if (selectedDateKey === key) {
      setSelectedDateKey(null);
      return;
    }
    setSelectedDateKey(key);
    setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    setWeekAnchor(startOfWeek(d));
  };

  const handleToggleReminder = async (match: MatchSummary) => {
    const message = await onToggleReminder(match);
    setReminderFeedback({ id: match.id, text: message });
  };

  const resetAllFilters = () => {
    setSelectedDateKey(null);
    onSearchChange('');
    onStatusFilterChange('all');
    setFormatFilter('all');
    setTournamentFilter('all');
  };

  const hasFilters =
    Boolean(selectedDateKey) ||
    searchQuery.trim().length > 0 ||
    statusFilter !== 'all' ||
    formatFilter !== 'all' ||
    tournamentFilter !== 'all';

  if (loading && sourceMatches.length === 0) {
    return (
      <div className="space-y-5 pt-2 animate-pulse" aria-busy="true" aria-label="Loading schedule">
        <div className="h-12 w-64 bg-[#1C172B]" />
        <div className="h-28 border border-[#342A49] bg-[#1C172B]" />
        <div className="space-y-2">
          <div className="h-20 border border-[#342A49] bg-[#1C172B]" />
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
          Unable to Load Schedule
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

  return (
    <div className="space-y-6 pt-1">
      {/* 1. Compact Header */}
      <header className="border-b border-[#342A49] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[#F8FAFC]">
              Schedule
            </h1>
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#C4B5FD] tabular-nums">
              {sourceMatches.length} {sourceMatches.length === 1 ? 'Fixture' : 'Fixtures'}
            </span>
          </div>
          <p className="text-xs text-[#B5AACB] tabular-nums">
            Times shown in your local timezone ({localTz})
            {localTz !== 'Asia/Kolkata' && localTz !== 'Asia/Calcutta' ? ' with IST equivalent' : ''}.
            {' '}Simulated schedule — no external live cricket fixture API configured.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdminUser && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-[#C4B5FD] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Manage Matches
            </button>
          )}
        </div>
      </header>

      {/* Offline Banner */}
      {(!isOnline || connState === 'offline') && (
        <div
          role="status"
          className="border-l-2 border-[#FBBF24] bg-[#1C172B] px-4 py-2.5 text-xs text-[#F8FAFC] flex items-center gap-2.5"
        >
          <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <span>Offline — showing cached schedule data. Reminders remain stored locally.</span>
        </div>
      )}

      {/* 2. Interactive Calendar Header (Weekly Selector + Expandable Monthly Grid) */}
      <section aria-label="Fixture calendar" className="border border-[#342A49] bg-[#1C172B]">
        {/* Month / Navigation Controls */}
        <div className="px-3 sm:px-5 py-3 border-b border-[#342A49] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="w-9 h-9 border border-[#342A49] flex items-center justify-center text-[#B5AACB] hover:text-[#F8FAFC] hover:border-[#C4B5FD] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-[#F8FAFC] min-w-[160px] sm:min-w-[190px] text-center">
              {monthTitle}
            </h2>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="w-9 h-9 border border-[#342A49] flex items-center justify-center text-[#B5AACB] hover:text-[#F8FAFC] hover:border-[#C4B5FD] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={jumpToToday}
              className="px-3 min-h-[36px] border border-[#342A49] text-[11px] font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:border-[#C4B5FD] hover:bg-[#141023] transition-colors"
            >
              Today
            </button>
            {selectedDateKey && (
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                className="px-3 min-h-[36px] border border-[#8B5CF6]/60 text-[11px] font-bold uppercase tracking-[0.12em] text-[#F8FAFC] hover:border-[#C4B5FD] transition-colors"
              >
                All Dates
              </button>
            )}
            <button
              type="button"
              onClick={() => setMonthExpanded((v) => !v)}
              aria-expanded={monthExpanded}
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] border border-[#342A49] text-[11px] font-bold uppercase tracking-[0.12em] text-[#F8FAFC] hover:border-[#C4B5FD] hover:text-[#C4B5FD] transition-colors"
            >
              <CalendarIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Month</span>
              {monthExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Horizontal Weekly Date Selector */}
        <div className="flex items-stretch">
          <button
            type="button"
            onClick={() => shiftWeek(-1)}
            aria-label="Previous week"
            className="hidden sm:flex w-10 shrink-0 items-center justify-center border-r border-[#342A49] text-[#B5AACB] hover:text-[#F8FAFC] hover:bg-[#231D36] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex-1 overflow-x-auto kb-scroll">
            <div className="grid grid-cols-7 min-w-[460px] divide-x divide-[#342A49]">
              {weekDays.map(({ date, key }) => {
                const isSelected = selectedDateKey === key;
                const isToday = key === todayKey;
                const info = dateMatchStatusMap.get(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectDate(date, key)}
                    aria-pressed={isSelected}
                    aria-label={`${date.toDateString()}${info ? `, ${info.total} scheduled` : ', no matches'}`}
                    className={`relative py-3 px-1 flex flex-col items-center justify-center gap-1 min-h-[70px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4B5FD] ${
                      isSelected
                        ? 'bg-[#C4B5FD] text-[#100D1C]'
                        : 'bg-[#1C172B] text-[#F8FAFC] hover:bg-[#231D36]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase tracking-[0.14em] ${
                        isSelected ? 'text-[#100D1C]/75' : isToday ? 'text-[#C4B5FD]' : 'text-[#B5AACB]'
                      }`}
                    >
                      {DAY_LABELS[date.getDay()]}
                    </span>
                    <span className="font-display text-2xl font-extrabold leading-none tabular-nums">
                      {date.getDate()}
                    </span>
                    <span className="h-1.5 flex items-center gap-1" aria-hidden="true">
                      {info && info.live > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]' : 'bg-[#FF6482]'}`}
                        />
                      )}
                      {info && info.upcoming > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]/80' : 'bg-[#C4B5FD]'}`}
                        />
                      )}
                      {info && info.completed > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]/60' : 'bg-[#34D399]'}`}
                        />
                      )}
                    </span>
                    {isToday && !isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-0 h-[2px] bg-[#8B5CF6]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => shiftWeek(1)}
            aria-label="Next week"
            className="hidden sm:flex w-10 shrink-0 items-center justify-center border-l border-[#342A49] text-[#B5AACB] hover:text-[#F8FAFC] hover:bg-[#231D36] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Expandable Monthly Calendar Grid */}
        <AnimatePresence initial={false}>
          {monthExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-[#342A49] bg-[#141023]"
            >
              <div className="p-3 sm:p-4">
                <div className="grid grid-cols-7 border-b border-[#342A49] pb-2 mb-1 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                  {DAY_LABELS.map((lbl) => (
                    <span key={lbl}>{lbl}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-px bg-[#342A49]">
                  {monthCells.map(({ date, key, inMonth }) => {
                    const isSelected = selectedDateKey === key;
                    const isToday = key === todayKey;
                    const info = dateMatchStatusMap.get(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectDate(date, key)}
                        aria-pressed={isSelected}
                        className={`min-h-[46px] sm:min-h-[54px] p-1.5 flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4B5FD] ${
                          isSelected
                            ? 'bg-[#C4B5FD] text-[#100D1C]'
                            : inMonth
                              ? 'bg-[#1C172B] text-[#F8FAFC] hover:bg-[#231D36]'
                              : 'bg-[#100D1C] text-[#B5AACB]/40 hover:bg-[#1C172B]'
                        }`}
                      >
                        <span
                          className={`font-display text-sm sm:text-base font-bold tabular-nums leading-none ${
                            isToday && !isSelected ? 'text-[#C4B5FD]' : ''
                          }`}
                        >
                          {date.getDate()}
                        </span>
                        <span className="h-1.5 flex items-center gap-0.5" aria-hidden="true">
                          {info && info.live > 0 && (
                            <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]' : 'bg-[#FF6482]'}`} />
                          )}
                          {info && info.upcoming > 0 && (
                            <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]/80' : 'bg-[#C4B5FD]'}`} />
                          )}
                          {info && info.completed > 0 && (
                            <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#100D1C]/60' : 'bg-[#34D399]'}`} />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {/* Tiny factual legend */}
                <div className="mt-3 flex flex-wrap items-center gap-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#B5AACB]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF6482]" /> Live
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C4B5FD]" /> Upcoming
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" /> Completed
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 3. Multi-Facet Filters (Format, Status, Tournament, Team Search) */}
      <section aria-label="Schedule filters" className="border-b border-[#342A49] pb-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status tabs */}
          <div
            role="tablist"
            aria-label="Filter by status"
            className="flex items-center gap-1 overflow-x-auto kb-scroll pb-0.5"
          >
            {(['all', 'live', 'upcoming', 'completed'] as StatusFilter[]).map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStatusFilterChange(st)}
                  className={`px-3 min-h-[38px] text-xs font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active
                      ? 'bg-[#C4B5FD] text-[#100D1C]'
                      : 'text-[#B5AACB] hover:text-[#F8FAFC] hover:bg-[#1C172B]'
                  }`}
                >
                  {st === 'all' ? 'All Status' : st}
                </button>
              );
            })}
          </div>

          {/* Search & Tournament dropdown */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {tournaments.length > 0 && (
              <select
                value={tournamentFilter}
                onChange={(e) => setTournamentFilter(e.target.value)}
                aria-label="Filter by tournament or series"
                className="min-h-[40px] px-3 bg-[#1C172B] border border-[#342A49] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#C4B5FD]"
              >
                <option value="all">All Tournaments</option>
                {tournaments.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            <div className="relative sm:w-64">
              <Search
                className="w-4 h-4 text-[#B5AACB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search team or venue..."
                aria-label="Search scheduled teams or venues"
                className="w-full pl-9 pr-8 min-h-[40px] bg-[#1C172B] border border-[#342A49] text-xs text-[#F8FAFC] placeholder:text-[#B5AACB]/70 focus:outline-none focus:border-[#C4B5FD]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="p-1.5 absolute right-1 top-1/2 -translate-y-1/2 text-[#B5AACB] hover:text-[#F8FAFC]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Format Row + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Filter by format"
            className="flex items-center gap-1 overflow-x-auto kb-scroll pb-0.5"
          >
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] mr-1.5 shrink-0">
              Format
            </span>
            {(['all', 'T20', 'ODI', 'Test'] as FormatFilter[]).map((fmt) => {
              const active = formatFilter === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFormatFilter(fmt)}
                  className={`px-3 min-h-[34px] border text-[11px] font-bold uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active
                      ? 'border-[#C4B5FD] text-[#C4B5FD] bg-[#1C172B]'
                      : 'border-[#342A49] text-[#B5AACB] hover:text-[#F8FAFC] hover:border-[#8B5CF6]'
                  }`}
                >
                  {fmt === 'all' ? 'All Formats' : fmt}
                </button>
              );
            })}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline whitespace-nowrap"
            >
              Reset Filters
            </button>
          )}
        </div>
      </section>

      {/* 4. Chronological Fixture Timeline Grouped by Date */}
      {dateGroups.length === 0 ? (
        <div className="border border-[#342A49] bg-[#1C172B] px-6 py-12 text-center space-y-4">
          <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[#F8FAFC]">
            {selectedDateKey ? 'No Fixtures on This Date' : 'No Matching Fixtures'}
          </div>
          <p className="text-sm text-[#B5AACB] max-w-md mx-auto">
            {selectedDateKey
              ? `There are no scheduled matches on ${formatDateHeading(selectedDateKey, todayKey).label}. Empty dates are never padded with placeholder games.`
              : 'Adjust your status, format, tournament, or search filters to view available fixtures.'}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
            >
              Show All Scheduled Dates
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-7">
          {dateGroups.map(([dateKey, items]) => {
            const { label, isToday } =
              dateKey === 'tbc'
                ? { label: 'Date TBC', isToday: false }
                : formatDateHeading(dateKey, todayKey);

            return (
              <section key={dateKey} aria-label={`Fixtures on ${label}`} className="space-y-2">
                <div className="flex items-center justify-between border-b border-[#342A49] pb-2">
                  <div className="flex items-center gap-3">
                    <h3 className="font-display text-xl sm:text-2xl font-extrabold uppercase tracking-[0.06em] text-[#F8FAFC] leading-none">
                      {label}
                    </h3>
                    {isToday && (
                      <span className="px-2 py-0.5 border border-[#C4B5FD]/55 text-[#C4B5FD] text-[10px] font-bold uppercase tracking-[0.14em]">
                        Today
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] tabular-nums">
                    {items.length} {items.length === 1 ? 'Match' : 'Matches'}
                  </span>
                </div>

                <div className="border border-[#342A49] bg-[#1C172B] divide-y divide-[#342A49]">
                  {items.map((m) => {
                    const hasLiveCentre = m.id === 'demo' && Boolean(snapshot);
                    const isLive = m.status === 'live';
                    const isUpcoming = m.status === 'upcoming';
                    const isCompleted = m.status === 'completed';
                    const isExpanded = expandedFixtureId === m.id;
                    const isReminded = reminders.includes(m.id);

                    const { localTime, istTime } = formatMatchTimes(m.startTime, localTz);
                    const score1 =
                      hasLiveCentre && snapshot ? snapshot.match.innings1Score : m.innings1Score;
                    const score2 =
                      hasLiveCentre && snapshot ? snapshot.match.innings2Score : m.innings2Score;
                    const note =
                      hasLiveCentre && snapshot ? snapshot.match.statusNote : m.statusNote;
                    const winnerIdx = (() => {
                      if (!isCompleted || !note || !/\bwon\b/i.test(note)) return -1;
                      const lower = note.toLowerCase();
                      const matchIdx = m.teams.findIndex((t) => {
                        const sn = t.shortName.toLowerCase();
                        const nm = t.name.toLowerCase();
                        return new RegExp(`\\b${sn}\\b\\s+won`, 'i').test(note) || lower.startsWith(`${nm} won`);
                      });
                      return matchIdx;
                    })();

                    return (
                      <div key={m.id}>
                        <div className="relative grid grid-cols-1 lg:grid-cols-[165px_1fr_1.1fr_235px] gap-4 lg:gap-6 items-center px-4 sm:px-5 py-4 hover:bg-[#231D36] transition-colors">
                          {/* Subtle status vertical edge */}
                          <span
                            aria-hidden="true"
                            className="hidden sm:block absolute left-0 top-0 bottom-0 w-[3px]"
                            style={{
                              backgroundColor: isLive
                                ? '#FF6482'
                                : isCompleted
                                  ? '#34D399'
                                  : '#8B5CF6',
                            }}
                          />

                          {/* Col 1: Start Time + Status */}
                          <div className="flex lg:flex-col items-baseline lg:items-start justify-between lg:justify-start gap-2 lg:gap-1 min-w-0">
                            <div className="space-y-0.5 tabular-nums">
                              <div className="font-display text-lg font-extrabold text-[#F8FAFC] leading-none">
                                {isLive ? 'IN PROGRESS' : localTime}
                              </div>
                              {!isLive && istTime && (
                                <div className="text-[11px] font-medium text-[#B5AACB]">{istTime}</div>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] ${
                                  isLive
                                    ? 'text-[#FF6482]'
                                    : isCompleted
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
                                {isLive ? 'Live' : isUpcoming ? 'Upcoming' : 'Completed'}
                              </span>
                              <span className="text-[10px] uppercase tracking-[0.1em] text-[#B5AACB]">
                                · {m.simulated ? 'Simulated' : 'Official'}
                              </span>
                            </div>
                          </div>

                          {/* Col 2: Tournament, Format & Venue */}
                          <div className="min-w-0 space-y-1 text-xs">
                            <div className="font-bold uppercase tracking-[0.12em] text-[10px] text-[#C4B5FD] truncate">
                              {m.tournament} · {m.format} · {m.maxOvers} ov
                            </div>
                            <div className="text-[#F8FAFC]/90 font-medium truncate">{m.title}</div>
                            {m.venue && (
                              <div className="flex items-center gap-1.5 text-[11px] text-[#B5AACB] truncate">
                                <MapPin className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                                <span className="truncate">{m.venue}</span>
                              </div>
                            )}
                          </div>

                          {/* Col 3: Teams, Real Logos & Scores / Result */}
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-2.5 min-w-0">
                                <TeamLogoMini team={m.teams[0]} />
                                <span className={`text-sm font-semibold truncate ${winnerIdx === 0 ? 'text-[#34D399]' : 'text-[#F8FAFC]'}`}>
                                  {m.teams[0].name}
                                </span>
                                {winnerIdx === 0 && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.14em] bg-[#34D399]/15 border border-[#34D399]/50 text-[#34D399] shrink-0">
                                    Won
                                  </span>
                                )}
                              </span>
                              <span className={`font-display text-lg font-extrabold tabular-nums shrink-0 ${winnerIdx === 0 ? 'text-[#34D399]' : winnerIdx === 1 ? 'text-[#B5AACB]' : 'text-[#F8FAFC]'}`}>
                                {score1 || '—'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-2.5 min-w-0">
                                <TeamLogoMini team={m.teams[1]} />
                                <span className={`text-sm font-semibold truncate ${winnerIdx === 1 ? 'text-[#34D399]' : 'text-[#F8FAFC]'}`}>
                                  {m.teams[1].name}
                                </span>
                                {winnerIdx === 1 && (
                                  <span className="px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.14em] bg-[#34D399]/15 border border-[#34D399]/50 text-[#34D399] shrink-0">
                                    Won
                                  </span>
                                )}
                              </span>
                              <span className={`font-display text-lg font-extrabold tabular-nums shrink-0 ${winnerIdx === 1 ? 'text-[#34D399]' : winnerIdx === 0 ? 'text-[#B5AACB]' : 'text-[#F8FAFC]'}`}>
                                {score2 || '—'}
                              </span>
                            </div>
                            {note && (
                              <div
                                className={`text-[11px] pt-0.5 truncate ${
                                  isCompleted ? 'text-[#34D399] font-semibold' : 'text-[#B5AACB]'
                                }`}
                              >
                                {note}
                              </div>
                            )}
                          </div>

                          {/* Col 4: Reminder + Match Action */}
                          <div className="flex flex-wrap sm:flex-nowrap lg:flex-col items-stretch lg:items-end justify-end gap-2">
                            {isUpcoming && (
                              <button
                                type="button"
                                onClick={() => void handleToggleReminder(m)}
                                aria-pressed={isReminded}
                                className={`flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-3 min-h-[38px] border text-[11px] font-bold uppercase tracking-[0.1em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                                  isReminded
                                    ? 'border-[#C4B5FD] bg-[#29213D] text-[#C4B5FD]'
                                    : 'border-[#342A49] text-[#B5AACB] hover:border-[#C4B5FD] hover:text-[#F8FAFC]'
                                }`}
                              >
                                {isReminded ? (
                                  <>
                                    <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                                    Reminder Set
                                  </>
                                ) : notifPermission === 'denied' ? (
                                  <>
                                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                                    Remind Me
                                  </>
                                ) : (
                                  <>
                                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                                    Remind Me
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (hasLiveCentre) {
                                  onOpenMatchCentre(m.id);
                                } else {
                                  setExpandedFixtureId((prev) => (prev === m.id ? null : m.id));
                                }
                              }}
                              aria-expanded={hasLiveCentre ? undefined : isExpanded}
                              className={`flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 px-4 min-h-[40px] font-display text-xs font-extrabold uppercase tracking-[0.12em] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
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
                              ) : isCompleted ? (
                                <>
                                  {isExpanded ? 'Hide Result' : 'View Result'}
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </>
                              ) : (
                                <>
                                  {isExpanded ? 'Hide Details' : 'Fixture Info'}
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </>
                              )}
                            </button>

                            {isUpcoming && reminderFeedback?.id === m.id && (
                              <p className="w-full lg:text-right text-[10px] leading-snug text-[#C4B5FD]">
                                {reminderFeedback.text}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Inline Fixture / Result Drawer (no fake redirects to unrelated demo match) */}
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
                                    {isCompleted
                                      ? `Saved result summary for this completed fixture. Full ball-by-ball Match Centre scorecard replay is not available from the API for this match.`
                                      : `Scheduled fixture synced from the server. Live Match Centre telemetry becomes available when a match goes live.`}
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
                                    <div className="text-[#F8FAFC] mt-0.5">{m.venue || 'TBC'}</div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                                      Start Time
                                    </div>
                                    <div className="text-[#F8FAFC] mt-0.5 tabular-nums">
                                      {localTime}
                                      {istTime ? ` (${istTime})` : ''}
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
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
