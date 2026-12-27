import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, ChevronUp, Eye, Users } from 'lucide-react';
import type { BallEvent, InningsScorecard, MatchSnapshot, TeamInfo } from '../../shared/types.ts';
import type { EventFlashPayload } from '../EventBurstAlert.tsx';
import { BallBadge } from '../BallBadge.tsx';
import { WinProbabilityBar } from '../WinProbabilityBar.tsx';

import {
  getTeamBroadcastMeta as getTeamMeta,
  type TeamBroadcastMeta,
} from '../../lib/teamMedia.ts';

interface BroadcastFaceOffScoreboardProps {
  snapshot: MatchSnapshot;
  activeInnings: InningsScorecard;
  recentBalls: BallEvent[];
  isFreshLive: boolean;
  connLabel: string;
  onlineCount: number;
  eventFlash: EventFlashPayload | null;
  onOpenMatchCentre: () => void;
  onOpenPredictions: () => void;
}

/**
 * Broadcast-grade player portrait cutout with feathered dark-lavender edges so it
 * integrates cleanly onto the esports VS stage with zero harsh rectangular border.
 */
function FaceOffPlayerPortrait({
  team,
  meta,
  side,
}: {
  team: TeamInfo;
  meta: TeamBroadcastMeta;
  side: 'left' | 'right';
}) {
  const accent = team.primaryColor || '#8B5CF6';
  const fadeMask =
    side === 'left'
      ? 'linear-gradient(to top, transparent 0%, black 22%, black 100%)'
      : 'linear-gradient(to top, transparent 0%, black 22%, black 100%)';

  if (meta.portraitSrc) {
    return (
      <div className="relative w-32 sm:w-44 lg:w-52 h-44 sm:h-52 lg:h-60 shrink-0 self-end overflow-hidden pointer-events-none select-none">
        {/* Subtle team-colored rim backdrop glow behind player */}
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
          className="relative w-full h-full object-cover object-[50%_12%] mix-blend-lighten contrast-[1.06] brightness-[1.04]"
          style={{
            WebkitMaskImage: fadeMask,
            maskImage: fadeMask,
          }}
        />
        {/* Side edge feather into stage surface */}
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
        {/* Bottom broadcast nameplate */}
        <div
          className={`absolute bottom-1.5 z-10 ${
            side === 'left' ? 'left-1.5 right-2 text-left' : 'left-2 right-1.5 text-right'
          }`}
        >
          <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#C4B5FD] leading-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            #{meta.jerseyNumber} · {meta.featuredRole}
          </div>
          <div className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wider text-[#F8FAFC] leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
            {meta.featuredPlayer}
          </div>
        </div>
      </div>
    );
  }

  // Sharp typographic jersey-number identity panel for franchise teams without photo slot
  return (
    <div
      className={`relative w-32 sm:w-40 lg:w-44 h-40 sm:h-48 lg:h-52 shrink-0 self-end flex flex-col justify-end p-3 overflow-hidden select-none border-t ${
        side === 'left' ? 'text-left' : 'text-right'
      }`}
      style={{
        borderColor: `${accent}88`,
        background: `linear-gradient(180deg, ${accent}24 0%, #141023 88%)`,
      }}
    >
      <div
        aria-hidden="true"
        className={`absolute -top-3 ${
          side === 'left' ? 'right-1' : 'left-1'
        } font-display text-[88px] sm:text-[104px] font-extrabold leading-none tracking-tighter opacity-20 select-none`}
        style={{ color: accent }}
      >
        {meta.jerseyNumber}
      </div>
      <div className="relative z-10">
        <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#C4B5FD]">
          {meta.featuredRole}
        </div>
        <div className="font-display text-lg font-extrabold uppercase tracking-wide text-[#F8FAFC] leading-tight">
          {meta.featuredPlayer}
        </div>
      </div>
    </div>
  );
}

function TeamCrestBox({ team, meta }: { team: TeamInfo; meta: TeamBroadcastMeta }) {
  if (meta.crestSrc) {
    return (
      <div
        className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 overflow-hidden bg-[#141023] border border-[#342A49] flex items-center justify-center"
        style={{
          clipPath: 'polygon(0 0, 100% 0, 100% 84%, 84% 100%, 0 100%)',
        }}
      >
        <img
          src={meta.crestSrc}
          alt={`${team.name} emblem`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-[1.16]"
        />
      </div>
    );
  }

  return (
    <div
      className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center font-display font-extrabold text-base sm:text-lg tracking-wider text-white shrink-0 border-b-2 border-white/35"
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

interface RibbonBanner {
  key: string;
  glyph: string;
  tag: string;
  headline: string;
  detail: string;
  accentHex: string;
  accentBg: string;
  accentText: string;
  durationSec: number | null;
}

/**
 * Esports-inspired Team Face-Off + broadcast real-time scoreboard.
 * Dark lavender editorial palette (#100D1C / #1C172B / #342A49 / #C4B5FD / #8B5CF6)
 * with sharp geometry, thin hairlines, and non-interrupting inline event ribbons.
 */
export function BroadcastFaceOffScoreboard({
  snapshot,
  activeInnings,
  recentBalls,
  isFreshLive,
  connLabel,
  onlineCount,
  eventFlash,
  onOpenMatchCentre,
  onOpenPredictions,
}: BroadcastFaceOffScoreboardProps) {
  const [showXI, setShowXI] = useState(false);
  const [inningsBreakBanner, setInningsBreakBanner] = useState(false);
  const prevInningsRef = useRef<1 | 2>(snapshot.match.currentInnings);

  const [teamA, teamB] = snapshot.match.teams;
  const battingAccent = activeInnings.battingTeam.primaryColor || '#8B5CF6';
  const bowlingAccent = activeInnings.bowlingTeam.primaryColor || '#C4B5FD';

  useEffect(() => {
    const prev = prevInningsRef.current;
    const curr = snapshot.match.currentInnings;
    prevInningsRef.current = curr;

    if (prev === 1 && curr === 2) {
      setInningsBreakBanner(true);
      const t = window.setTimeout(() => setInningsBreakBanner(false), 4500);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [snapshot.match.currentInnings]);

  const isInningsBreakActive =
    inningsBreakBanner || (snapshot.innings1.isComplete && !snapshot.innings2 && snapshot.match.status === 'live');

  const activeRibbon = useMemo<RibbonBanner | null>(() => {
    if (eventFlash) {
      if (eventFlash.tone === 'wicket') {
        return {
          key: `ef-${eventFlash.id}`,
          glyph: 'W',
          tag: 'WICKET DOWN',
          headline: eventFlash.label.replace(/^WICKET\s*·\s*/i, ''),
          detail: eventFlash.sublabel || '',
          accentHex: '#FF6482',
          accentBg: 'bg-[#FF6482] text-[#100D1C]',
          accentText: 'text-[#FF6482]',
          durationSec: 2.4,
        };
      }
      if (eventFlash.tone === 'milestone') {
        const isCentury = /CENTURY/i.test(eventFlash.label);
        return {
          key: `ef-${eventFlash.id}`,
          glyph: isCentury ? '100' : '50',
          tag: isCentury ? 'CENTURY' : 'HALF-CENTURY',
          headline: eventFlash.label.replace(/^(CENTURY|FIFTY)\s*·\s*/i, ''),
          detail: eventFlash.sublabel || '',
          accentHex: '#FBBF24',
          accentBg: 'bg-[#FBBF24] text-[#100D1C]',
          accentText: 'text-[#FBBF24]',
          durationSec: 2.8,
        };
      }
      if (eventFlash.tone === 'six') {
        return {
          key: `ef-${eventFlash.id}`,
          glyph: '6',
          tag: 'MAXIMUM',
          headline: eventFlash.label.replace(/^SIX\s*·\s*/i, ''),
          detail: eventFlash.sublabel || 'Maximum',
          accentHex: '#C4B5FD',
          accentBg: 'bg-[#C4B5FD] text-[#100D1C]',
          accentText: 'text-[#C4B5FD]',
          durationSec: 2.0,
        };
      }
      return {
        key: `ef-${eventFlash.id}`,
        glyph: '4',
        tag: 'BOUNDARY',
        headline: eventFlash.label.replace(/^FOUR\s*·\s*/i, ''),
        detail: eventFlash.sublabel || 'Boundary',
        accentHex: '#34D399',
        accentBg: 'bg-[#34D399] text-[#100D1C]',
        accentText: 'text-[#34D399]',
        durationSec: 1.8,
      };
    }

    if (isInningsBreakActive) {
      return {
        key: 'innings-break',
        glyph: 'IB',
        tag: 'INNINGS BREAK',
        headline: `${snapshot.innings1.battingTeam.shortName} ${snapshot.innings1.runs}/${snapshot.innings1.wickets} (${snapshot.innings1.overs})`,
        detail: snapshot.target !== null ? `Target ${snapshot.target}` : 'Second innings coming up',
        accentHex: '#C4B5FD',
        accentBg: 'bg-[#C4B5FD] text-[#100D1C]',
        accentText: 'text-[#C4B5FD]',
        durationSec: null,
      };
    }

    return null;
  }, [eventFlash, isInningsBreakActive, snapshot.innings1, snapshot.target]);

  const currentBatters = useMemo(
    () => activeInnings.batters.filter((b) => b.isAtCrease),
    [activeInnings]
  );
  const currentBowler = useMemo(
    () => activeInnings.bowlers.find((b) => b.isCurrent) ?? null,
    [activeInnings]
  );
  const currentPartnership = useMemo(() => {
    if (!activeInnings.partnerships.length) return null;
    return activeInnings.partnerships[activeInnings.partnerships.length - 1];
  }, [activeInnings]);
  const inningsBoundaries = useMemo(() => {
    const fours = activeInnings.batters.reduce((s, b) => s + b.fours, 0);
    const sixes = activeInnings.batters.reduce((s, b) => s + b.sixes, 0);
    return { fours, sixes };
  }, [activeInnings]);
  const projectedScore = useMemo(() => {
    if (activeInnings.legalBalls < 6) return null;
    return Math.round(activeInnings.runRate * snapshot.match.maxOvers);
  }, [activeInnings, snapshot.match.maxOvers]);

  const teamAScore =
    snapshot.innings1.battingTeam.id === teamA.id
      ? `${snapshot.innings1.runs}/${snapshot.innings1.wickets} (${snapshot.innings1.overs})`
      : snapshot.innings2 && snapshot.innings2.battingTeam.id === teamA.id
        ? `${snapshot.innings2.runs}/${snapshot.innings2.wickets} (${snapshot.innings2.overs})`
        : 'Yet to bat';

  const teamBScore =
    snapshot.innings1.battingTeam.id === teamB.id
      ? `${snapshot.innings1.runs}/${snapshot.innings1.wickets} (${snapshot.innings1.overs})`
      : snapshot.innings2 && snapshot.innings2.battingTeam.id === teamB.id
        ? `${snapshot.innings2.runs}/${snapshot.innings2.wickets} (${snapshot.innings2.overs})`
        : 'Yet to bat';

  const teamAMeta = getTeamMeta(teamA);
  const teamBMeta = getTeamMeta(teamB);
  const teamAIsBatting = activeInnings.battingTeam.id === teamA.id;
  const teamBIsBatting = activeInnings.battingTeam.id === teamB.id;

  const scoreAnimKey = `${activeInnings.innings}-${activeInnings.runs}-${activeInnings.wickets}-${activeInnings.legalBalls}`;

  return (
    <section
      id="live-scoreboard-anchor"
      aria-label="Featured live match face-off and broadcast scoreboard"
      className="scroll-mt-16 border-b border-[#342A49] bg-[#1C172B] w-full"
    >
      {/* Top Dual Jersey Identity Hairline */}
      <div className="h-[3px] w-full flex" aria-hidden="true">
        <div className="flex-1" style={{ backgroundColor: teamA.primaryColor || '#8B5CF6' }} />
        <div className="flex-1" style={{ backgroundColor: teamB.primaryColor || '#C4B5FD' }} />
      </div>

      {/* Embedded Broadcast Meta Bar */}
      <div className="border-b border-[#342A49] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B5AACB]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 ${
              isFreshLive ? 'text-[#FF6482]' : 'text-[#FBBF24]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isFreshLive ? 'bg-[#FF6482] live-ring' : 'bg-[#FBBF24]'
              }`}
              aria-hidden="true"
            />
            {connLabel}
          </span>
          <span className="opacity-35" aria-hidden="true">|</span>
          <span className="truncate">{snapshot.match.tournament}</span>
          <span className="hidden sm:inline opacity-35" aria-hidden="true">|</span>
          <span className="hidden sm:inline truncate">{snapshot.match.venue}</span>
        </div>

        <div className="flex items-center gap-3 tabular-nums shrink-0">
          {snapshot.match.simulated && (
            <span className="text-[#C4B5FD] text-[10px] tracking-[0.14em]">
              Simulated Match
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            {onlineCount} watching
          </span>
        </div>
      </div>

      {/* Inline Broadcast Event Transition Ribbon (NO full-screen interruption) */}
      <AnimatePresence initial={false} mode="wait">
        {activeRibbon && (
          <motion.div
            key={activeRibbon.key}
            role="status"
            aria-live="polite"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-[#342A49]"
          >
            <div className="bg-[#141023]">
              <div className="flex items-stretch min-h-[52px]">
                <div
                  className={`w-[62px] sm:w-[74px] shrink-0 flex items-center justify-center ${activeRibbon.accentBg}`}
                  style={{ clipPath: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)' }}
                >
                  <span className="font-display text-2xl sm:text-3xl font-extrabold leading-none tabular-nums">
                    {activeRibbon.glyph}
                  </span>
                </div>
                <div className="flex-1 min-w-0 px-3.5 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] leading-none shrink-0 ${activeRibbon.accentText}`}>
                      {activeRibbon.tag}
                    </span>
                    <span className="h-3.5 w-[1px] bg-[#342A49] shrink-0" aria-hidden="true" />
                    <span className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC] truncate">
                      {activeRibbon.headline}
                    </span>
                  </div>
                  {activeRibbon.detail && (
                    <span className="text-xs font-semibold tracking-wide text-[#D8CBFF] tabular-nums shrink-0">
                      {activeRibbon.detail}
                    </span>
                  )}
                </div>
              </div>
              {activeRibbon.durationSec !== null && (
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: activeRibbon.durationSec, ease: 'linear' }}
                  className="h-[2px] w-full origin-left"
                  style={{ backgroundColor: activeRibbon.accentHex }}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Esports-Inspired Team Face-Off Stage */}
      <div className="relative overflow-hidden border-b border-[#342A49] bg-[#141023]">
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 pointer-events-none opacity-15"
          style={{ background: `linear-gradient(105deg, ${teamA.primaryColor || '#8B5CF6'} 0%, transparent 72%)` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 w-1/2 pointer-events-none opacity-15"
          style={{ background: `linear-gradient(-105deg, ${teamB.primaryColor || '#C4B5FD'} 0%, transparent 72%)` }}
        />

        <div className="relative grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch">
          {/* Team A */}
          <div className="flex items-end justify-between gap-3 sm:gap-4 px-4 sm:px-6 lg:px-8 pt-5 pb-0 min-w-0">
            <div className="pb-6 space-y-2.5 min-w-0 self-center">
              <div className="flex items-center gap-3">
                <TeamCrestBox team={teamA} meta={teamAMeta} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                    <span>{teamAIsBatting ? 'Batting' : 'Bowling'}</span>
                    {teamAIsBatting && (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: teamA.primaryColor || '#8B5CF6' }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase leading-[0.95] tracking-tight text-[#F8FAFC] truncate">
                    {teamA.name}
                  </h2>
                </div>
              </div>
              <div className="font-display text-xl sm:text-2xl font-bold tabular-nums text-[#F8FAFC]">
                {teamAScore}
              </div>
              <div className="text-[11px] font-medium text-[#B5AACB]">
                Captain: <strong className="text-[#F8FAFC] font-semibold">{teamAMeta.captain} (C)</strong>
              </div>
            </div>
            <div className="hidden sm:flex items-end self-end shrink-0">
              <FaceOffPlayerPortrait team={teamA} meta={teamAMeta} side="left" />
            </div>
          </div>

          {/* Bold Central VS Composition */}
          <div className="flex md:flex-col items-center justify-center gap-2 px-4 sm:px-6 py-2.5 md:py-5 border-t border-b md:border-t-0 md:border-b-0 md:border-l md:border-r border-[#342A49] bg-[#100D1C]">
            <span className="hidden md:block w-[1px] h-6 bg-[#342A49]" aria-hidden="true" />
            <span className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold italic tracking-[0.06em] text-[#C4B5FD] leading-none px-1 select-none">
              VS
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#B5AACB] whitespace-nowrap tabular-nums">
              {snapshot.match.format} · {snapshot.match.maxOvers} OV
            </span>
            <span className="hidden md:block w-[1px] h-6 bg-[#342A49]" aria-hidden="true" />
          </div>

          {/* Team B */}
          <div className="flex flex-row-reverse md:flex-row items-end justify-between gap-3 sm:gap-4 px-4 sm:px-6 lg:px-8 pt-5 pb-0 min-w-0">
            <div className="hidden sm:flex items-end self-end shrink-0">
              <FaceOffPlayerPortrait team={teamB} meta={teamBMeta} side="right" />
            </div>
            <div className="pb-6 space-y-2.5 min-w-0 md:text-right flex flex-col md:items-end self-center">
              <div className="flex items-center md:flex-row-reverse gap-3">
                <TeamCrestBox team={teamB} meta={teamBMeta} />
                <div className="min-w-0">
                  <div className="flex items-center md:justify-end gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                    <span>{teamBIsBatting ? 'Batting' : 'Bowling'}</span>
                    {teamBIsBatting && (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: teamB.primaryColor || '#C4B5FD' }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase leading-[0.95] tracking-tight text-[#F8FAFC] truncate">
                    {teamB.name}
                  </h2>
                </div>
              </div>
              <div className="font-display text-xl sm:text-2xl font-bold tabular-nums text-[#F8FAFC]">
                {teamBScore}
              </div>
              <div className="text-[11px] font-medium text-[#B5AACB]">
                Captain: <strong className="text-[#F8FAFC] font-semibold">{teamBMeta.captain} (C)</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Broadcast Score Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] items-stretch border-b border-[#342A49]">
        <div className="px-4 sm:px-6 lg:px-8 py-6 space-y-5 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2" aria-live="polite">
            <span className="font-display text-xl sm:text-2xl font-bold uppercase tracking-[0.1em] text-[#C4B5FD]">
              {activeInnings.battingTeam.shortName}
            </span>
            <span
              key={scoreAnimKey}
              className="font-display text-[60px] sm:text-[78px] lg:text-[92px] font-extrabold tabular-nums leading-[0.84] tracking-[-0.025em] text-[#F8FAFC] kb-digit-bump"
            >
              {activeInnings.runs}/{activeInnings.wickets}
            </span>
            <span className="font-display text-2xl sm:text-3xl font-medium tabular-nums text-[#B5AACB]">
              ({activeInnings.overs} / {snapshot.match.maxOvers}.0 ov)
            </span>
            {snapshot.resultText ? (
              <span className="text-sm font-semibold text-[#34D399]">{snapshot.resultText}</span>
            ) : snapshot.runsNeeded !== null && snapshot.ballsRemaining !== null ? (
              <span className="text-sm font-semibold text-[#C4B5FD] tabular-nums">
                Need {snapshot.runsNeeded} off {snapshot.ballsRemaining} ball{snapshot.ballsRemaining === 1 ? '' : 's'}
              </span>
            ) : (
              <span className="text-xs font-medium text-[#B5AACB]">{snapshot.match.statusNote}</span>
            )}
          </div>

          {/* Current Batters & Bowler */}
          <div className="grid grid-cols-1 md:grid-cols-[1.25fr_1fr] gap-4 pt-4 border-t border-[#342A49]">
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                At the crease
              </div>
              {currentBatters.length === 0 ? (
                <p className="text-sm text-[#B5AACB]">Waiting for batters to take guard.</p>
              ) : (
                <div className="space-y-1.5 tabular-nums text-sm">
                  {currentBatters.map((b) => (
                    <div key={b.name} className="flex items-center justify-between gap-4">
                      <span className="font-semibold text-[#F8FAFC] truncate">
                        {b.name}
                        {b.isOnStrike && (
                          <span className="ml-1 text-[#C4B5FD]" aria-label="On strike">*</span>
                        )}
                      </span>
                      <span className="flex items-baseline gap-3 shrink-0 text-[#B5AACB]">
                        <strong className="font-display text-lg font-bold text-[#F8FAFC]">
                          {b.runs}
                        </strong>
                        <span>({b.balls})</span>
                        <span className="hidden sm:inline text-xs">
                          {b.fours}×4 · {b.sixes}×6 · SR {b.strikeRate.toFixed(0)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 md:border-l md:border-[#342A49] md:pl-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                Current bowler
              </div>
              {currentBowler ? (
                <div className="flex items-center justify-between gap-4 tabular-nums text-sm">
                  <span className="font-semibold text-[#F8FAFC] truncate">{currentBowler.name}</span>
                  <span className="flex items-baseline gap-3 shrink-0 text-[#B5AACB]">
                    <strong className="font-display text-lg font-bold text-[#F8FAFC]">
                      {currentBowler.wickets}-{currentBowler.runsConceded}
                    </strong>
                    <span>({currentBowler.overs})</span>
                    <span className="hidden sm:inline text-xs">Econ {currentBowler.economy.toFixed(2)}</span>
                  </span>
                </div>
              ) : (
                <p className="text-sm text-[#B5AACB]">Between overs.</p>
              )}
            </div>
          </div>

          {/* Recent Deliveries + Sharp Spring Win Probability */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 pt-4 border-t border-[#342A49]">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 kb-scroll min-w-0">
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
            <div className="w-full md:w-72 shrink-0">
              <WinProbabilityBar
                battingTeamShort={snapshot.winProbability.battingTeamShort}
                bowlingTeamShort={snapshot.winProbability.bowlingTeamShort}
                battingWinPct={snapshot.winProbability.battingWinPct}
                bowlingWinPct={snapshot.winProbability.bowlingWinPct}
                battingColor={battingAccent}
                bowlingColor={bowlingAccent}
                variant="compact"
                sharp
              />
            </div>
          </div>
        </div>

        {/* Right Primary Actions Rail */}
        <div className="flex flex-wrap sm:flex-nowrap lg:flex-col justify-center gap-3 px-4 sm:px-6 lg:px-7 py-4 lg:py-6 border-t lg:border-t-0 lg:border-l border-[#342A49] bg-[#100D1C] lg:w-60 shrink-0">
          <button
            type="button"
            onClick={onOpenMatchCentre}
            className="flex-1 lg:flex-none inline-flex items-center justify-center gap-2 px-5 min-h-[46px] bg-[#C4B5FD] text-[#100D1C] font-display text-base font-extrabold uppercase tracking-[0.08em] hover:bg-[#D8CBFF] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8FAFC]"
          >
            Match Centre
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenPredictions}
            className="flex-1 lg:flex-none inline-flex items-center justify-center px-5 min-h-[44px] border border-[#342A49] text-[#F8FAFC] font-display text-sm font-bold uppercase tracking-[0.1em] hover:border-[#C4B5FD] hover:text-[#C4B5FD] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
          >
            Predict Next Over
          </button>
          <button
            type="button"
            onClick={() => setShowXI((v) => !v)}
            aria-expanded={showXI}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B5AACB] hover:text-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Playing XI
            {showXI ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Playing XI Hairline Drawer */}
      <AnimatePresence initial={false}>
        {showXI && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-[#342A49] bg-[#100D1C]"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#342A49]">
              {[teamA, teamB].map((team) => (
                <div key={team.id} className="px-4 sm:px-6 lg:px-8 py-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
                      <span
                        className="inline-block w-1.5 h-4 shrink-0"
                        style={{ backgroundColor: team.primaryColor || '#8B5CF6' }}
                        aria-hidden="true"
                      />
                      {team.name} XI
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">
                      {team.players.length} named
                    </span>
                  </div>
                  {team.players.length === 0 ? (
                    <p className="text-xs text-[#B5AACB]">Squad list not published yet.</p>
                  ) : (
                    <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                      {team.players.map((player, idx) => {
                        const isBowler = team.bowlers.includes(player);
                        const isCaptain = getTeamMeta(team).captain === player;
                        return (
                          <li
                            key={player}
                            className="flex items-baseline justify-between gap-2 border-b border-[#342A49]/70 pb-1"
                          >
                            <span className="text-[#F8FAFC] truncate">
                              <span className="text-[#B5AACB] tabular-nums mr-2 font-semibold">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              {player}
                              {isCaptain && (
                                <span className="ml-1.5 text-[10px] font-bold text-[#FBBF24]">(C)</span>
                              )}
                            </span>
                            {isBowler && (
                              <span className="text-[9px] font-bold uppercase tracking-wider text-[#C4B5FD] shrink-0">
                                Bowl
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Open 6-Metric Broadcast Strip */}
      <div
        aria-label="Live match statistics"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-[#342A49] tabular-nums"
      >
        {[
          { label: 'CRR', value: activeInnings.runRate.toFixed(2), sub: 'Runs / over' },
          {
            label: 'RRR',
            value: snapshot.requiredRunRate !== null ? snapshot.requiredRunRate.toFixed(2) : '—',
            sub: snapshot.requiredRunRate !== null ? 'Required rate' : '1st innings',
          },
          {
            label: snapshot.target !== null ? 'Target' : 'Projected',
            value:
              snapshot.target !== null
                ? String(snapshot.target)
                : projectedScore !== null
                  ? String(projectedScore)
                  : '—',
            sub: snapshot.target !== null ? 'To win' : 'At current CRR',
          },
          {
            label: 'Required',
            value: snapshot.runsNeeded !== null ? String(snapshot.runsNeeded) : '—',
            sub:
              snapshot.ballsRemaining !== null
                ? `${snapshot.ballsRemaining} balls left`
                : `${snapshot.match.maxOvers * 6 - activeInnings.legalBalls} balls left`,
          },
          {
            label: 'Partnership',
            value: currentPartnership ? String(currentPartnership.runs) : '0',
            sub: currentPartnership ? `Off ${currentPartnership.balls} balls` : 'Opening stand',
          },
          {
            label: 'Boundaries',
            value: String(inningsBoundaries.fours + inningsBoundaries.sixes),
            sub: `${inningsBoundaries.fours}×4 · ${inningsBoundaries.sixes}×6`,
          },
        ].map((metric) => (
          <div key={metric.label} className="px-4 sm:px-5 py-3.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
              {metric.label}
            </div>
            <div className="font-display text-2xl sm:text-3xl font-extrabold leading-tight text-[#F8FAFC] mt-0.5">
              {metric.value}
            </div>
            <div className="text-[11px] text-[#B5AACB]">{metric.sub}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
