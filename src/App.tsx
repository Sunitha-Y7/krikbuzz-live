import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
} from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Home,
  MessageSquare,
  Radio,
  Search,
  ShieldCheck,
  Target,
  User,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildCatchUpSummary,
  buildMatchSnapshot,
  getOpenPredictionTarget,
} from './shared/cricket.ts';
import {
  computeContiguousSeq,
  hasSequenceGap,
  mergeBallBatch,
  mergeBallEvent,
  trimBallCache,
} from './shared/sync.ts';
import type {
  BallEvent,
  CatchUpSummary,
  ChatMessage,
  InningsAISummary,
  LeaderboardEntry,
  MatchSnapshot,
  MatchSummary,
  PredictionRecord,
  PublicUser,
  ServerWsMessage,
} from './shared/types.ts';
import { api } from './lib/api.ts';
import { cacheMatchData, loadCachedMatchData } from './lib/offlineCache.ts';
import { MatchStreamClient, type ConnectionState } from './lib/matchStream.ts';
import { useNotifications } from './hooks/useNotifications.ts';
import { useMatchReminders } from './hooks/useMatchReminders.ts';
import { BallBadge } from './components/BallBadge.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { SeamPreloader } from './components/SeamPreloader.tsx';
import { HelicopterHero } from './components/HelicopterHero.tsx';
import { StadiumBackdrop } from './components/StadiumBackdrop.tsx';
import { EventBurstAlert, type EventFlashPayload } from './components/EventBurstAlert.tsx';
import { WinProbabilityBar } from './components/WinProbabilityBar.tsx';
import { BroadcastFaceOffScoreboard } from './components/home/BroadcastFaceOffScoreboard.tsx';
import { LiveMatchesRail } from './components/home/LiveMatchesRail.tsx';
import { LatestMomentsTimeline } from './components/home/LatestMomentsTimeline.tsx';
import { HomeFeaturePreviews } from './components/home/HomeFeaturePreviews.tsx';

const ScorecardView = lazy(() => import('./components/ScorecardView.tsx').then((m) => ({ default: m.ScorecardView })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView.tsx').then((m) => ({ default: m.AnalyticsView })));
const PredictionsPanel = lazy(() => import('./components/PredictionsPanel.tsx').then((m) => ({ default: m.PredictionsPanel })));
const FanChatPanel = lazy(() => import('./components/FanChatPanel.tsx').then((m) => ({ default: m.FanChatPanel })));
const AskMatchPanel = lazy(() => import('./components/AskMatchPanel.tsx').then((m) => ({ default: m.AskMatchPanel })));
const LeaderboardView = lazy(() => import('./components/LeaderboardView.tsx').then((m) => ({ default: m.LeaderboardView })));
const ProfileView = lazy(() => import('./components/ProfileView.tsx').then((m) => ({ default: m.ProfileView })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard.tsx').then((m) => ({ default: m.AdminDashboard })));
const LiveMatchesPage = lazy(() => import('./components/LiveMatchesPage.tsx').then((m) => ({ default: m.LiveMatchesPage })));
const SchedulePage = lazy(() => import('./components/SchedulePage.tsx').then((m) => ({ default: m.SchedulePage })));

function SectionFallback({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="w-full space-y-4 py-4 animate-pulse">
      <div className="h-10 w-60 bg-[#1C172B]" />
      <div className="h-44 border border-[#342A49] bg-[#1C172B]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-24 border border-[#342A49] bg-[#1C172B]" />
        <div className="h-24 border border-[#342A49] bg-[#1C172B]" />
        <div className="h-24 border border-[#342A49] bg-[#1C172B]" />
      </div>
    </div>
  );
}
import {
  loadSoundPreference,
  playMatchSound,
  playUnmuteConfirm,
  saveSoundPreference,
  stopStadiumApplause,
  unlockMatchAudio,
} from './lib/soundEffects.ts';

type MainView = 'home' | 'live' | 'match-centre' | 'schedule' | 'predictions' | 'leaderboard' | 'chat' | 'profile' | 'admin';
type MatchTab = 'overview' | 'commentary' | 'scorecard' | 'analytics' | 'predictions' | 'chat' | 'ask';

const LIVE_MATCH_ID = 'demo';

const REVEAL_VIEWPORT = { once: true, amount: 0.15 } as const;
const CARD_EASE = [0.22, 1, 0.36, 1] as const;

function TeamCrest({ shortName, color }: { shortName: string; color: string }) {
  return (
    <span
      className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 border border-white/20 shadow-xs"
      style={{ backgroundColor: color || '#8B5CF6' }}
      aria-hidden="true"
    >
      {shortName.slice(0, 3).toUpperCase()}
    </span>
  );
}

export default function App() {
  // Dark lavender theme only: permanently enforce dark class and reject saved light preferences
  useEffect(() => {
    document.documentElement.classList.add('dark');
    try {
      localStorage.removeItem('krikbuzz-theme');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Stadium audio & subtle broadcast chime preference for live 4s, 6s, wickets & milestones
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundPreference());
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    saveSoundPreference(soundEnabled);
    if (!soundEnabled) {
      stopStadiumApplause();
    }
  }, [soundEnabled]);

  // Unlock AudioContext & prepare MP3 elements on first user gesture
  useEffect(() => {
    const handleGesture = () => {
      unlockMatchAudio();
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        playUnmuteConfirm();
      } else {
        stopStadiumApplause();
      }
      return next;
    });
  }, []);

  // Smooth page scroll progress bar
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  // Navigation
  const [view, setView] = useState<MainView>('home');
  const [matchTab, setMatchTab] = useState<MatchTab>('overview');
  const [scheduleFilter, setScheduleFilter] = useState<'all' | 'live' | 'upcoming' | 'completed'>('all');
  const [commentaryFilter, setCommentaryFilter] = useState<'all' | 'boundaries' | 'wickets'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAskQuestion, setQuickAskQuestion] = useState('');
  const [pendingAskQuestion, setPendingAskQuestion] = useState<string | null>(null);

  // Presentational UI state
  const [scoreboardCollapsed, setScoreboardCollapsed] = useState(false);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [scorePulse, setScorePulse] = useState(false);
  const [headerSolid, setHeaderSolid] = useState(false);
  const [headerSearchOpen, setHeaderSearchOpen] = useState(false);
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setHeaderSolid(window.scrollY > 48);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (headerSearchOpen) {
      headerSearchInputRef.current?.focus();
    }
  }, [headerSearchOpen]);

  // Auth (Server JWT stays in memory only)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');

  // Match & Real-Time State
  const [serverMatches, setServerMatches] = useState<MatchSummary[]>([]);
  const [matchMeta, setMatchMeta] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsAISummary[]>([]);
  const [simRunning, setSimRunning] = useState(true);
  const [simIntervalMs, setSimIntervalMs] = useState(2500);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [onlineCount, setOnlineCount] = useState(1);
  const [catchUp, setCatchUp] = useState<CatchUpSummary | null>(null);
  const catchUpTimerRef = useRef<number | null>(null);
  const lastCatchUpBatchKeyRef = useRef<string | null>(null);

  const dismissCatchUp = useCallback(() => {
    if (catchUpTimerRef.current !== null) {
      window.clearTimeout(catchUpTimerRef.current);
      catchUpTimerRef.current = null;
    }
    setCatchUp(null);
  }, []);

  const showCatchUpOnce = useCallback((summary: CatchUpSummary, batchKey: string) => {
    if (lastCatchUpBatchKeyRef.current === batchKey) return;
    lastCatchUpBatchKeyRef.current = batchKey;
    if (catchUpTimerRef.current !== null) {
      window.clearTimeout(catchUpTimerRef.current);
    }
    setCatchUp(summary);
    catchUpTimerRef.current = window.setTimeout(() => {
      catchUpTimerRef.current = null;
      setCatchUp(null);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (catchUpTimerRef.current !== null) {
        window.clearTimeout(catchUpTimerRef.current);
      }
    };
  }, []);
  const [eventFlash, setEventFlash] = useState<EventFlashPayload | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  // Social & Predictions
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [sampleLeaderboard, setSampleLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [predictionsLoading, setPredictionsLoading] = useState(false);
  const [predictionsError, setPredictionsError] = useState<string | null>(null);

  const lastContiguousSeqRef = useRef<number>(0);
  const currentLoopIdRef = useRef<number>(1);
  const gapRecoveryInFlightRef = useRef<boolean>(false);
  const ballsRef = useRef<BallEvent[]>([]);
  useEffect(() => {
    ballsRef.current = balls;
  }, [balls]);

  // Hold Latest Moments timeline snapshot for 60s so fans can read calmly
  const [momentsSeqCap, setMomentsSeqCap] = useState<number | null>(null);
  const [momentsRefreshAt, setMomentsRefreshAt] = useState<number>(() => Date.now() + 60_000);
  const [momentsSecondsLeft, setMomentsSecondsLeft] = useState<number>(60);

  const refreshMomentSnapshot = useCallback(() => {
    const current = ballsRef.current;
    if (current.length > 0) {
      const maxSeq = Math.max(...current.map((b) => b.seq));
      setMomentsSeqCap(maxSeq);
      setMomentsRefreshAt(Date.now() + 60_000);
      setMomentsSecondsLeft(60);
    }
  }, []);

  useEffect(() => {
    if (momentsSeqCap === null && balls.length > 0) {
      const maxSeq = Math.max(...balls.map((b) => b.seq));
      setMomentsSeqCap(maxSeq);
      setMomentsRefreshAt(Date.now() + 60_000);
      setMomentsSecondsLeft(60);
    }
  }, [balls, momentsSeqCap]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((momentsRefreshAt - Date.now()) / 1000);
      if (remaining <= 0) {
        refreshMomentSnapshot();
      } else {
        setMomentsSecondsLeft(remaining);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [momentsRefreshAt, refreshMomentSnapshot]);

  const matchMetaRef = useRef<MatchSummary | null>(null);
  const isReconnectingRef = useRef<boolean>(false);
  const replayCompleteRef = useRef<boolean>(false);
  const replayedBatchRef = useRef<BallEvent[]>([]);
  const streamRef = useRef<MatchStreamClient | null>(null);
  const commentaryScrollRef = useRef<HTMLDivElement | null>(null);
  const prevScoreKeyRef = useRef<string | null>(null);

  const notifications = useNotifications();
  const isAdminUser = user?.role === 'admin';
  const matches = serverMatches;
  const { reminders: matchReminders, toggleReminder: toggleMatchReminder } = useMatchReminders(
    matches,
    notifications.permission,
    notifications.requestPermission,
    notifications.notify
  );

  // Keep refs in sync so WebSocket effect NEVER tears down on re-render
  useEffect(() => {
    ballsRef.current = balls;
    if (balls.length > 0) {
      const contiguous = computeContiguousSeq(balls, lastContiguousSeqRef.current);
      if (contiguous > lastContiguousSeqRef.current) {
        lastContiguousSeqRef.current = contiguous;
      }
    }
  }, [balls]);

  useEffect(() => {
    matchMetaRef.current = matchMeta;
    if (matchMeta?.loopId && matchMeta.loopId > currentLoopIdRef.current) {
      currentLoopIdRef.current = matchMeta.loopId;
    }
  }, [matchMeta]);

  const tokenRef = useRef<string | null>(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const notificationsRef = useRef(notifications);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const currentLoopId = matchMeta?.loopId ?? 1;

  // Balls strictly for the currently active loop (scoreboard, feed, commentary, recent pills)
  const loopBalls = useMemo(
    () => balls.filter((b) => (b.loopId ?? currentLoopId) === currentLoopId),
    [balls, currentLoopId]
  );

  // Derived authoritative snapshot calculated deterministically from current loop ball events
  const snapshot: MatchSnapshot | null = useMemo(() => {
    if (!matchMeta) return null;
    const loopSummaries = inningsSummaries.filter((s) => (s.loopId ?? currentLoopId) === currentLoopId);
    return buildMatchSnapshot(matchMeta, loopBalls, loopSummaries, simRunning, simIntervalMs);
  }, [matchMeta, loopBalls, inningsSummaries, currentLoopId, simRunning, simIntervalMs]);

  // Subtle 280ms score pulse only on genuine updates after initial mount
  const activeScoreKey = snapshot
    ? `${snapshot.activeInnings.innings}:${snapshot.activeInnings.runs}/${snapshot.activeInnings.wickets}:${snapshot.activeInnings.legalBalls}`
    : null;

  useEffect(() => {
    if (!activeScoreKey) return;
    if (prevScoreKeyRef.current === null) {
      prevScoreKeyRef.current = activeScoreKey;
      return;
    }
    if (prevScoreKeyRef.current !== activeScoreKey) {
      prevScoreKeyRef.current = activeScoreKey;
      setScorePulse(true);
      const t = window.setTimeout(() => setScorePulse(false), 320);
      return () => window.clearTimeout(t);
    }
  }, [activeScoreKey]);

  // Persist snapshot & balls to IndexedDB for offline resilience
  useEffect(() => {
    if (!snapshot || balls.length === 0) return;
    const t = setTimeout(() => {
      void cacheMatchData(LIVE_MATCH_ID, snapshot, balls);
    }, 600);
    return () => clearTimeout(t);
  }, [snapshot, balls]);

  // Load user's predictions when signed in with server token
  const refreshMyPredictions = useCallback(async (authToken: string) => {
    setPredictionsLoading(true);
    setPredictionsError(null);
    try {
      const res = await api.getMyPredictions(LIVE_MATCH_ID, authToken);
      setMyPredictions(res.predictions);
    } catch {
      setPredictionsError('Unable to load your predictions. Please retry.');
    } finally {
      setPredictionsLoading(false);
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const res = await api.getLeaderboard(LIVE_MATCH_ID);
      setLeaderboard(res.leaderboard);
      if (Array.isArray(res.sampleLeaderboard)) {
        setSampleLeaderboard(res.sampleLeaderboard);
      }
    } catch {
      setLeaderboardError('Unable to load leaderboard rankings. Please retry.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const refreshChat = useCallback(async () => {
    setChatLoading(true);
    setChatError(null);
    try {
      const res = await api.getChatMessages(LIVE_MATCH_ID);
      setChatMessages(res.messages);
    } catch {
      setChatError('Unable to load fan chat messages. Please retry.');
    } finally {
      setChatLoading(false);
    }
  }, []);

  const refreshMyPredictionsRef = useRef(refreshMyPredictions);
  useEffect(() => {
    refreshMyPredictionsRef.current = refreshMyPredictions;
  }, [refreshMyPredictions]);

  const refreshLeaderboardRef = useRef(refreshLeaderboard);
  useEffect(() => {
    refreshLeaderboardRef.current = refreshLeaderboard;
  }, [refreshLeaderboard]);

  const refreshChatRef = useRef(refreshChat);
  useEffect(() => {
    refreshChatRef.current = refreshChat;
  }, [refreshChat]);

  const recoverSequenceGap = useCallback(async (fromSeq: number) => {
    if (gapRecoveryInFlightRef.current) return;
    gapRecoveryInFlightRef.current = true;
    try {
      streamRef.current?.requestSync();
      const [ballsRes, snapRes] = await Promise.all([
        api.getBallsSince(LIVE_MATCH_ID, fromSeq),
        api.getMatchSnapshot(LIVE_MATCH_ID),
      ]);
      if (snapRes.match.loopId && snapRes.match.loopId >= currentLoopIdRef.current) {
        currentLoopIdRef.current = snapRes.match.loopId;
        setMatchMeta(snapRes.match);
        setInningsSummaries(snapRes.inningsSummaries);
      }
      if (ballsRes.balls.length > 0) {
        setBalls((prev) => {
          const merged = mergeBallBatch(prev, ballsRes.balls);
          ballsRef.current = merged;
          const contiguous = computeContiguousSeq(merged, lastContiguousSeqRef.current);
          if (contiguous > lastContiguousSeqRef.current) {
            lastContiguousSeqRef.current = contiguous;
          }
          return merged;
        });
      }
    } catch {
      // Next reconnect or incoming gap check will retry automatically
    } finally {
      gapRecoveryInFlightRef.current = false;
    }
  }, []);

  const recoverSequenceGapRef = useRef(recoverSequenceGap);
  useEffect(() => {
    recoverSequenceGapRef.current = recoverSequenceGap;
  }, [recoverSequenceGap]);

  useEffect(() => {
    if (token) {
      void refreshMyPredictions(token);
    } else {
      setMyPredictions([]);
    }
  }, [token, refreshMyPredictions]);

  // Merge balls idempotently by `seq`, tracking last contiguous sequence & recovering gaps
  const applyIncomingBall = useCallback((incoming: BallEvent, isLiveEvent: boolean) => {
    const existing = ballsRef.current;
    const isDuplicate = existing.some((b) => b.seq === incoming.seq);

    // Sync loopId forward if a newer loop delivery arrives before match_reset
    if (incoming.loopId && incoming.loopId > currentLoopIdRef.current) {
      currentLoopIdRef.current = incoming.loopId;
      setMatchMeta((prev) => (prev && incoming.loopId > prev.loopId ? { ...prev, loopId: incoming.loopId } : prev));
    }

    let prevBatterRuns = 0;
    if (!isDuplicate) {
      for (const b of existing) {
        if (b.loopId === incoming.loopId && b.innings === incoming.innings && b.batter === incoming.batter) {
          prevBatterRuns += b.runsBatter;
        }
      }
    }
    const newBatterRuns = prevBatterRuns + incoming.runsBatter;

    const priorContiguous = lastContiguousSeqRef.current;
    const gapDetected = isLiveEvent && !isDuplicate && hasSequenceGap(incoming.seq, priorContiguous);

    setBalls((prev) => {
      const merged = mergeBallEvent(prev, incoming);
      if (merged.isDuplicate) return prev;
      ballsRef.current = merged.balls;
      const contiguous = computeContiguousSeq(merged.balls, lastContiguousSeqRef.current);
      if (contiguous > lastContiguousSeqRef.current) {
        lastContiguousSeqRef.current = contiguous;
      }
      return merged.balls;
    });

    if (gapDetected) {
      void recoverSequenceGapRef.current(priorContiguous);
    }

    if (isLiveEvent && !isDuplicate) {
      const triggerFlash = (payload: EventFlashPayload, durationMs: number) => {
        if (flashTimerRef.current !== null) {
          window.clearTimeout(flashTimerRef.current);
        }
        setEventFlash(payload);
        flashTimerRef.current = window.setTimeout(() => {
          setEventFlash(null);
          flashTimerRef.current = null;
        }, durationMs);
      };

      const crossedHundred = prevBatterRuns < 100 && newBatterRuns >= 100;
      const crossedFifty = prevBatterRuns < 50 && newBatterRuns >= 50;
      const soundKey = `${incoming.matchId}:${incoming.seq}`;
      const isSix = incoming.isBoundarySix || incoming.outcome === 'SIX';
      const isFour = incoming.isBoundaryFour || incoming.outcome === 'FOUR';

      if (crossedHundred || crossedFifty) {
        const milestone = crossedHundred ? 100 : 50;
        const label = crossedHundred
          ? `CENTURY · ${incoming.batter}`
          : `FIFTY · ${incoming.batter}`;
        triggerFlash(
          {
            id: incoming.seq,
            label,
            sublabel: `${newBatterRuns} runs · ${incoming.scoreRuns}/${incoming.scoreWickets} (${incoming.overLabel} ov)`,
            tone: 'milestone',
          },
          2800
        );
        // Preserve FOUR/SIX applause + voice call when a boundary crosses a 50/100 milestone
        if (isSix) {
          playMatchSound('six', soundEnabledRef.current, soundKey);
        } else if (isFour) {
          playMatchSound('four', soundEnabledRef.current, soundKey);
        } else {
          playMatchSound('milestone', soundEnabledRef.current, soundKey);
        }
        notificationsRef.current.notify(
          crossedHundred ? 'Century!' : 'Half-Century!',
          `${incoming.batter} reaches ${milestone} (${newBatterRuns}*)`,
          'milestones'
        );
      } else if (incoming.isWicket) {
        triggerFlash(
          {
            id: incoming.seq,
            label: `WICKET · ${incoming.dismissedBatter || incoming.batter}`,
            sublabel: `${incoming.dismissalKind || 'Out'} · ${incoming.scoreRuns}/${incoming.scoreWickets} (${incoming.overLabel} ov)`,
            tone: 'wicket',
          },
          2400
        );
        playMatchSound('wicket', soundEnabledRef.current, soundKey);
        notificationsRef.current.notify(
          'Wicket!',
          `${incoming.dismissedBatter || incoming.batter} out (${incoming.dismissalKind || 'out'}) · ${incoming.scoreRuns}/${incoming.scoreWickets}`,
          'wickets'
        );
      } else if (isSix) {
        triggerFlash(
          {
            id: incoming.seq,
            label: `SIX · ${incoming.batter}`,
            sublabel: `${incoming.scoreRuns}/${incoming.scoreWickets} (${incoming.overLabel} ov)`,
            tone: 'six',
          },
          2000
        );
        playMatchSound('six', soundEnabledRef.current, soundKey);
      } else if (isFour) {
        triggerFlash(
          {
            id: incoming.seq,
            label: `FOUR · ${incoming.batter}`,
            sublabel: `${incoming.scoreRuns}/${incoming.scoreWickets} (${incoming.overLabel} ov)`,
            tone: 'four',
          },
          1800
        );
        playMatchSound('four', soundEnabledRef.current, soundKey);
      }
    }
  }, []);

  const applyIncomingBallRef = useRef(applyIncomingBall);
  useEffect(() => {
    applyIncomingBallRef.current = applyIncomingBall;
  }, [applyIncomingBall]);

  // Initial Hydration (IndexedDB first for instant offline display, then authoritative API)
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const cached = await loadCachedMatchData(LIVE_MATCH_ID);
      if (!cancelled && cached.snapshot && cached.balls.length > 0) {
        setMatchMeta(cached.snapshot.match);
        setBalls(cached.balls);
        setInningsSummaries(cached.snapshot.inningsSummaries);
        setCachedAt(cached.cachedAt);
        currentLoopIdRef.current = Math.max(currentLoopIdRef.current, cached.snapshot.match.loopId ?? 1);
        lastContiguousSeqRef.current = computeContiguousSeq(cached.balls, 0);
        setLoading(false);
      }

      try {
        const [matchesRes, snapRes, lbRes, chatRes] = await Promise.all([
          api.getMatches(),
          api.getMatchSnapshot(LIVE_MATCH_ID, true),
          api.getLeaderboard(LIVE_MATCH_ID),
          api.getChatMessages(LIVE_MATCH_ID),
        ]);
        if (cancelled) return;

        // Guard against delayed initial REST response overwriting newer WS state
        const snapLoopId = snapRes.match.loopId ?? 1;
        const snapSeq = snapRes.match.seq ?? 0;
        const isStaleSnapshot =
          snapLoopId < currentLoopIdRef.current ||
          (snapLoopId === currentLoopIdRef.current && snapSeq < lastContiguousSeqRef.current);

        setServerMatches(matchesRes.matches);
        if (!isStaleSnapshot) {
          setMatchMeta(snapRes.match);
          currentLoopIdRef.current = Math.max(currentLoopIdRef.current, snapLoopId);
          setInningsSummaries(snapRes.inningsSummaries);
          setSimRunning(snapRes.simulatorRunning);
          setSimIntervalMs(snapRes.simulatorIntervalMs);
        }

        const initialLoopBalls = Array.isArray(snapRes.loopBalls)
          ? snapRes.loopBalls
          : snapRes.recentBalls;
        setBalls((prev) => {
          const activeLoop = Math.max(currentLoopIdRef.current, snapLoopId);
          const merged = trimBallCache(mergeBallBatch(prev, initialLoopBalls), activeLoop, 600);
          ballsRef.current = merged;
          const contiguous = computeContiguousSeq(merged, 0);
          if (contiguous > lastContiguousSeqRef.current) {
            lastContiguousSeqRef.current = contiguous;
          }
          return merged;
        });

        setLeaderboard(lbRes.leaderboard);
        if (Array.isArray(lbRes.sampleLeaderboard)) {
          setSampleLeaderboard(lbRes.sampleLeaderboard);
        }
        setChatMessages(chatRes.messages);
        setLeaderboardError(null);
        setChatError(null);
        setLoadError(null);
      } catch {
        if (!cancelled && !cached.snapshot) {
          setLoadError('Unable to reach the Krikbuzz Live server. Check connectivity and retry.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Rock-Solid WebSocket Real-Time Stream (mounts ONCE — zero reconnect glitch on rerenders!)
  useEffect(() => {
    const stream = new MatchStreamClient({
      matchId: LIVE_MATCH_ID,
      getLastSeq: () => lastContiguousSeqRef.current,
      onStatusChange: (status) => {
        setConnState(status);
        if (status === 'connecting' || status === 'reconnecting' || status === 'offline') {
          replayCompleteRef.current = false;
          if (status === 'reconnecting' || status === 'offline') {
            isReconnectingRef.current = true;
            replayedBatchRef.current = [];
          }
        }
      },
      onMessage: (msg: ServerWsMessage) => {
        switch (msg.type) {
          case 'ball': {
            const { type: _t, ...ball } = msg;
            const isLiveEvent = replayCompleteRef.current && !isReconnectingRef.current;
            if (isReconnectingRef.current) {
              replayedBatchRef.current.push(ball);
            }
            applyIncomingBallRef.current(ball, isLiveEvent);
            break;
          }
          case 'replay_complete': {
            const wasReconnecting = isReconnectingRef.current;
            const serverLoopId = msg.loopId;
            if (typeof serverLoopId === 'number' && serverLoopId !== currentLoopIdRef.current) {
              if (serverLoopId > currentLoopIdRef.current) {
                currentLoopIdRef.current = serverLoopId;
              }
              void recoverSequenceGapRef.current(Math.max(0, lastContiguousSeqRef.current));
            }
            if (wasReconnecting && replayedBatchRef.current.length > 0) {
              const activeLoop = serverLoopId ?? matchMetaRef.current?.loopId ?? currentLoopIdRef.current;
              const currentLoopReplay = replayedBatchRef.current.filter(
                (b) => (b.loopId ?? activeLoop) === activeLoop
              );
              const targetBatch = currentLoopReplay.length > 0 ? currentLoopReplay : replayedBatchRef.current;
              const firstSeq = targetBatch[0]?.seq ?? 0;
              const lastSeq = targetBatch[targetBatch.length - 1]?.seq ?? 0;
              const batchKey = `${activeLoop}:${firstSeq}-${lastSeq}`;
              const teamName = matchMetaRef.current?.teams[
                (matchMetaRef.current.currentInnings === 2 ? 1 : 0)
              ]?.name ?? 'The batting side';
              const summary = buildCatchUpSummary(targetBatch, teamName);
              if (summary) showCatchUpOnce(summary, batchKey);
            }
            isReconnectingRef.current = false;
            replayCompleteRef.current = true;
            replayedBatchRef.current = [];

            // Verify contiguous sequence caught up to server latestSeq; trigger recovery if still behind
            if (msg.latestSeq > lastContiguousSeqRef.current) {
              void recoverSequenceGapRef.current(lastContiguousSeqRef.current);
            }
            // Refresh chat, leaderboard, and predictions after reconnect so nothing missed during outage stays stale
            if (wasReconnecting) {
              void refreshChatRef.current();
              void refreshLeaderboardRef.current();
              if (tokenRef.current) {
                void refreshMyPredictionsRef.current(tokenRef.current);
              }
            }
            break;
          }
          case 'commentary_update': {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq
                  ? { ...b, commentary: msg.commentary, commentarySource: msg.commentarySource }
                  : b
              )
            );
            break;
          }
          case 'chat_message': {
            setChatMessages((prev) =>
              prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]
            );
            break;
          }
          case 'chat_reaction': {
            setChatMessages((prev) =>
              prev.map((m) => (m.id === msg.messageId ? { ...m, reactions: msg.reactions } : m))
            );
            break;
          }
          case 'leaderboard_update': {
            setLeaderboard(msg.leaderboard);
            if (Array.isArray(msg.sampleLeaderboard)) {
              setSampleLeaderboard(msg.sampleLeaderboard);
            }
            if (tokenRef.current) void refreshMyPredictionsRef.current(tokenRef.current);
            break;
          }
          case 'innings_summary': {
            setInningsSummaries((prev) => {
              const filtered = prev.filter((s) => s.innings !== msg.summary.innings);
              return [...filtered, msg.summary];
            });
            notificationsRef.current.notify(
              `Innings ${msg.summary.innings} Complete`,
              `${msg.summary.teamShortName} posted ${msg.summary.scoreLabel}`,
              'inningsEnd'
            );
            break;
          }
          case 'match_state': {
            setSimRunning(msg.simulatorRunning);
            setSimIntervalMs(msg.simulatorIntervalMs);
            setMatchMeta((prev) =>
              prev ? { ...prev, status: msg.status, statusNote: msg.statusNote } : prev
            );
            break;
          }
          case 'matches_updated': {
            setServerMatches(msg.matches);
            const updatedDemo = msg.matches.find((m) => m.id === LIVE_MATCH_ID);
            if (updatedDemo) setMatchMeta(updatedDemo);
            break;
          }
          case 'match_reset': {
            const newLoopId = msg.snapshot.match.loopId ?? 1;
            currentLoopIdRef.current = newLoopId;
            setMatchMeta(msg.snapshot.match);
            setInningsSummaries([]);
            dismissCatchUp();
            lastCatchUpBatchKeyRef.current = null;
            // Idempotently keep any balls from the new loop (or newer seq) so nothing received after reset is dropped
            setBalls((prev) => {
              const kept = prev.filter((b) => (b.loopId ?? 0) >= newLoopId || b.seq > msg.snapshot.match.seq);
              const incoming = msg.snapshot.recentBalls.filter((b) => (b.loopId ?? newLoopId) >= newLoopId);
              const merged = mergeBallBatch(kept, incoming);
              ballsRef.current = merged;
              const contiguous = computeContiguousSeq(merged, msg.snapshot.match.seq);
              lastContiguousSeqRef.current = Math.max(lastContiguousSeqRef.current, contiguous);
              return merged;
            });
            if (tokenRef.current) void refreshMyPredictionsRef.current(tokenRef.current);
            break;
          }
          case 'presence': {
            setOnlineCount(msg.connections);
            break;
          }
        }
      },
    });

    streamRef.current = stream;
    stream.connect();
    return () => {
      stream.disconnect();
      streamRef.current = null;
    };
  }, []);

  // Browser online/offline recovery listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      isReconnectingRef.current = true;
      replayedBatchRef.current = [];
      streamRef.current?.connect();
    };
    const onOffline = () => {
      setIsOnline(false);
      setConnState('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const openAuth = (mode: 'login' | 'signup' = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setView('home');
  };

  const handleOpenLiveMatch = (tab: MatchTab = 'overview') => {
    setMatchTab(tab);
    setView('match-centre');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAskQuestion.trim()) return;
    setPendingAskQuestion(quickAskQuestion.trim());
    setQuickAskQuestion('');
    handleOpenLiveMatch('ask');
  };

  // Filtered matches for Schedule / Discovery (live first, then upcoming, then completed)
  const filteredMatches = useMemo(() => {
    const list = matches.length > 0 ? matches : snapshot ? [snapshot.match] : [];
    const statusOrder: Record<MatchSummary['status'], number> = {
      live: 0,
      upcoming: 1,
      completed: 2,
    };
    return list
      .filter((m) => {
        if (scheduleFilter !== 'all' && m.status !== scheduleFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            m.title.toLowerCase().includes(q) ||
            m.tournament.toLowerCase().includes(q) ||
            m.venue.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);
  }, [matches, snapshot, scheduleFilter, searchQuery]);

  // Filtered Commentary (latest first, current loop only)
  const commentaryList = useMemo(() => {
    const sorted = [...loopBalls].sort((a, b) => b.seq - a.seq);
    if (commentaryFilter === 'boundaries') {
      return sorted.filter((b) => b.isBoundaryFour || b.isBoundarySix);
    }
    if (commentaryFilter === 'wickets') {
      return sorted.filter((b) => b.isWicket);
    }
    return sorted;
  }, [loopBalls, commentaryFilter]);

  // Group commentary deliveries by innings + over (ball.over is 0-indexed)
  const commentaryByOver = useMemo(() => {
    const groups: Array<{
      key: string;
      innings: number;
      overNumber: number;
      balls: BallEvent[];
      runsInOver: number;
      wicketsInOver: number;
    }> = [];
    const map = new Map<string, typeof groups[number]>();

    for (const ball of commentaryList) {
      const displayOver = ball.over + 1;
      const key = `${ball.innings}-${displayOver}`;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          innings: ball.innings,
          overNumber: displayOver,
          balls: [],
          runsInOver: 0,
          wicketsInOver: 0,
        };
        map.set(key, group);
        groups.push(group);
      }
      group.balls.push(ball);
      group.runsInOver += ball.totalRuns;
      if (ball.isWicket) group.wicketsInOver += 1;
    }

    return groups;
  }, [commentaryList]);

  const activeInnings = snapshot?.activeInnings;
  const recent6 = useMemo(() => [...loopBalls].sort((a, b) => a.seq - b.seq).slice(-8), [loopBalls]);
  const currentBatters = useMemo(
    () => activeInnings?.batters.filter((b) => b.isAtCrease) ?? [],
    [activeInnings]
  );
  const currentBowler = useMemo(
    () => activeInnings?.bowlers.find((b) => b.isCurrent) ?? null,
    [activeInnings]
  );
  const currentPartnership = useMemo(() => {
    if (!activeInnings?.partnerships.length) return null;
    return activeInnings.partnerships[activeInnings.partnerships.length - 1];
  }, [activeInnings]);
  const inningsBoundaries = useMemo(() => {
    if (!activeInnings) return { fours: 0, sixes: 0 };
    const fours = activeInnings.batters.reduce((s, b) => s + b.fours, 0);
    const sixes = activeInnings.batters.reduce((s, b) => s + b.sixes, 0);
    return { fours, sixes };
  }, [activeInnings]);
  const projectedScore = useMemo(() => {
    if (!activeInnings || !snapshot) return null;
    if (activeInnings.legalBalls < 6) return null;
    return Math.round(activeInnings.runRate * snapshot.match.maxOvers);
  }, [activeInnings, snapshot]);

  const isFreshLive = isOnline && connState === 'connected' && snapshot?.match.status === 'live';

  const connLabel =
    !isOnline || connState === 'offline'
      ? 'Offline · Cached'
      : connState === 'connected'
        ? 'Live'
        : connState === 'reconnecting'
          ? 'Reconnecting'
          : 'Connecting';

  const battingAccent = activeInnings?.battingTeam.primaryColor || '#8B5CF6';
  const bowlingAccent = activeInnings?.bowlingTeam.primaryColor || '#C4B5FD';

  // Live broadcast ticker items built exclusively from real match state
  const tickerItems = useMemo(() => {
    if (!snapshot || !activeInnings) return [];
    const items: string[] = [
      `${activeInnings.battingTeam.shortName} ${activeInnings.runs}/${activeInnings.wickets} (${activeInnings.overs} ov)`,
      `CRR ${activeInnings.runRate.toFixed(2)}`,
    ];
    if (snapshot.requiredRunRate !== null) {
      items.push(`Need ${snapshot.runsNeeded} off ${snapshot.ballsRemaining} · RRR ${snapshot.requiredRunRate.toFixed(2)}`);
    } else if (projectedScore !== null) {
      items.push(`Proj. ${projectedScore} at current rate`);
    }
    for (const b of currentBatters) {
      items.push(`${b.name}${b.isOnStrike ? '*' : ''} ${b.runs} (${b.balls})`);
    }
    if (currentBowler) {
      items.push(`${currentBowler.name} ${currentBowler.wickets}-${currentBowler.runsConceded} (${currentBowler.overs})`);
    }
    if (currentPartnership) {
      items.push(`Partnership ${currentPartnership.runs} (${currentPartnership.balls})`);
    }
    items.push(`${onlineCount} fan${onlineCount === 1 ? '' : 's'} watching live`);
    items.push(`4s: ${inningsBoundaries.fours} · 6s: ${inningsBoundaries.sixes}`);
    return items;
  }, [snapshot, activeInnings, projectedScore, currentBatters, currentBowler, currentPartnership, onlineCount, inningsBoundaries]);

  const homeTimelineBalls = useMemo(() => {
    if (momentsSeqCap === null) return loopBalls;
    return loopBalls.filter((b) => b.seq <= momentsSeqCap);
  }, [loopBalls, momentsSeqCap]);

  const homeOpenPrediction = useMemo(() => {
    if (!snapshot || !activeInnings) return null;
    return getOpenPredictionTarget(snapshot.match, activeInnings);
  }, [snapshot, activeInnings]);

  const isHomeHeroNav = view === 'home' && !headerSolid;

  return (
    <div className="min-h-screen overflow-x-clip bg-[#100D1C] text-[#F8FAFC] flex flex-col relative">
      {view !== 'home' && view !== 'live' && view !== 'schedule' && <StadiumBackdrop />}
      <SeamPreloader />
      {view !== 'home' && view !== 'live' && <EventBurstAlert eventFlash={eventFlash} />}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Refined Sports Navigation Bar — integrates over hero on Home, solidifies cleanly on scroll */}
      <header
        className={`${
          view === 'home' ? 'fixed top-0 left-0 right-0' : 'sticky top-0'
        } z-40 h-14 transition-colors duration-250 border-b ${
          isHomeHeroNav
            ? 'bg-gradient-to-b from-[#100D1C]/86 via-[#100D1C]/40 to-transparent border-transparent text-[#F8FAFC]'
            : 'bg-[#100D1C] border-[#342A49] text-[#F8FAFC]'
        }`}
      >
        <motion.div
          style={{ scaleX: smoothProgress }}
          className="absolute top-0 left-0 right-0 h-[2px] origin-left bg-[#C4B5FD] z-50 pointer-events-none"
          aria-hidden="true"
        />
        <div className="w-full h-full px-4 sm:px-6 lg:px-10 xl:px-14 flex items-center justify-between gap-3 sm:gap-5">
          {/* Zone 1: Brand Mark & Wordmark */}
          <button
            type="button"
            onClick={() => setView('home')}
            aria-label="Krikbuzz Live home"
            className="font-display text-lg sm:text-xl font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-2.5 min-h-[44px] text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] pr-1"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <span>
              Krikbuzz <span className="text-[#C4B5FD]">Live</span>
            </span>
          </button>

          {/* Zone 2: Desktop Single-Line Primary Nav */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-semibold uppercase tracking-[0.1em] h-full">
            {(
              [
                ['home', 'Home'],
                ['live', 'Live Matches'],
                ['schedule', 'Schedule'],
                ['leaderboard', 'Leaderboard'],
              ] as Array<[MainView, string]>
            ).map(([id, label]) => {
              const active = view === id || (id === 'live' && view === 'match-centre');
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setView(id)}
                  className={`relative whitespace-nowrap shrink-0 h-full inline-flex items-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                    active ? 'text-[#F8FAFC]' : 'text-[#B5AACB] hover:text-[#F8FAFC]'
                  }`}
                >
                  {label}
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#C4B5FD]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Search + Admin (if admin) + Stadium Sound + Account (No theme switcher — dark lavender only) */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {headerSearchOpen ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setView('schedule');
                  setHeaderSearchOpen(false);
                }}
                className="flex items-center border-b border-[#C4B5FD]/55 pb-0.5 mr-1"
              >
                <input
                  ref={headerSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search matches..."
                  aria-label="Search matches"
                  className="w-28 sm:w-44 bg-transparent text-xs py-1 pr-1 text-[#F8FAFC] placeholder:text-[#B5AACB] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setHeaderSearchOpen(false)}
                  aria-label="Close search"
                  className="p-1 text-[#B5AACB] hover:text-[#F8FAFC]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setHeaderSearchOpen(true)}
                aria-label="Search matches"
                title="Search matches"
                className="min-h-[40px] min-w-[36px] md:min-h-[36px] md:min-w-[36px] flex items-center justify-center text-[#B5AACB] hover:text-[#F8FAFC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            {isAdminUser && (
              <button
                type="button"
                onClick={() => setView('admin')}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 min-h-[34px] border text-[11px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                  view === 'admin'
                    ? 'border-[#C4B5FD] bg-[#C4B5FD] text-[#100D1C]'
                    : 'border-[#342A49] text-[#C4B5FD] hover:border-[#8B5CF6]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin
              </button>
            )}

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute stadium sound' : 'Enable stadium sound'}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Stadium sound on — click to mute' : 'Stadium sound muted — click to enable'}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-2 sm:px-2.5 border text-[10px] font-bold uppercase tracking-[0.1em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD] ${
                soundEnabled
                  ? 'border-[#C4B5FD]/45 text-[#C4B5FD] hover:border-[#C4B5FD]'
                  : 'border-[#342A49] text-[#B5AACB] hover:text-[#F8FAFC] hover:border-[#8B5CF6]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden lg:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => setView('profile')}
                className="inline-flex items-center gap-2 px-2.5 sm:px-3 min-h-[34px] border border-[#342A49] text-[11px] font-bold uppercase tracking-wider text-[#F8FAFC] whitespace-nowrap shrink-0 hover:border-[#C4B5FD] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4B5FD]"
              >
                <span
                  className="w-5 h-5 flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[96px] truncate">{user.name.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="px-3.5 sm:px-4 min-h-[34px] bg-[#C4B5FD] text-[#100D1C] text-[11px] font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F8FAFC]"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Broadcast Ticker Strip (kept above internal pages; placed seamlessly below hero on Home) */}
      {view !== 'home' && view !== 'live' && view !== 'schedule' && tickerItems.length > 0 && (
        <div
          aria-label="Live match ticker"
          className="relative z-10 kb-ticker-wrap border-b border-[#DDD6FE] dark:border-[#342A49] bg-[#EDE9FE]/80 dark:bg-[#1C172B]/85 backdrop-blur-md overflow-hidden h-8 flex items-center"
        >
          <div className="px-3 h-full flex items-center gap-1.5 bg-[#6D28D9] dark:bg-[#8B5CF6] text-white text-[10px] font-bold uppercase tracking-wider shrink-0 z-10">
            <span className={`w-1.5 h-1.5 rounded-full bg-white ${isFreshLive ? 'animate-pulse' : 'opacity-60'}`} />
            {isFreshLive ? 'On Air' : 'Match Feed'}
          </div>
          <div className="overflow-hidden flex-1">
            <div className="kb-ticker-track items-center gap-6 px-4 text-xs font-medium text-[#201633] dark:text-[#D8CBFF] tabular-nums">
              {[...tickerItems, ...tickerItems].map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-6 whitespace-nowrap">
                  <span>{item}</span>
                  <span className="w-1 h-1 rounded-full bg-[#8B5CF6]/60" aria-hidden="true" />
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Offline / Reconnecting Banner */}
      {!isOnline || connState === 'offline' ? (
        <div
          role="status"
          className={`${
            view === 'home' ? 'fixed top-14 left-0 right-0' : 'relative'
          } z-30 bg-[#FBBF24] text-[#100D1C] text-xs font-semibold px-4 py-2 text-center flex items-center justify-center gap-2`}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Offline — showing last cached scorecard
            {cachedAt ? ` from ${new Date(cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.
            Missed balls will recover automatically when you reconnect.
          </span>
        </div>
      ) : connState === 'reconnecting' ? (
        <div
          role="status"
          className={`${
            view === 'home' ? 'fixed top-14 left-0 right-0' : 'relative'
          } z-30 bg-[#29213D] border-b border-[#8B5CF6]/40 text-[#D8CBFF] text-xs font-semibold px-4 py-2 text-center flex items-center justify-center gap-2`}
        >
          <Wifi className="w-3.5 h-3.5 shrink-0 animate-pulse" />
          <span>Reconnecting to live match stream… missed balls will replay automatically.</span>
        </div>
      ) : null}

      {/* Catch-up Recovery Banner (auto-dismisses after 3.2s, never shifts page layout) */}
      <AnimatePresence>
        {catchUp && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            role="status"
            aria-live="polite"
            className="fixed top-14 left-0 right-0 z-30 bg-[#1C172B]/95 backdrop-blur-sm border-b border-[#8B5CF6]/55 text-[#F8FAFC] px-4 sm:px-6 lg:px-10 py-2 text-xs shadow-lg"
          >
            <div className="w-full flex items-center justify-between gap-3">
              <p>
                <strong className="text-[#C4B5FD]">Caught up:</strong> {catchUp.message}
              </p>
              <button
                type="button"
                onClick={dismissCatchUp}
                aria-label="Dismiss catch-up summary"
                className="p-1.5 text-[#B5AACB] hover:text-[#F8FAFC] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-bleed scroll-driven helicopter shot hero on Home */}
      {!loading && view === 'home' && snapshot && activeInnings && (
        <HelicopterHero
          battingTeamShort={activeInnings.battingTeam.shortName}
          runs={activeInnings.runs}
          wickets={activeInnings.wickets}
          overs={activeInnings.overs}
          maxOvers={snapshot.match.maxOvers}
          runRate={activeInnings.runRate}
          tournament={snapshot.match.tournament}
          isFreshLive={isFreshLive}
          connLabel={connLabel}
          eventFlash={eventFlash}
          onExploreLive={() => handleOpenLiveMatch('overview')}
          onJumpToScore={() => {
            document.getElementById('live-scoreboard-anchor')?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }}
        />
      )}

      {/* Seamless Broadcast Ticker transitioning hero into live scoreboard on Home */}
      {!loading && view === 'home' && tickerItems.length > 0 && (
        <div
          aria-label="Live match ticker"
          className="relative z-10 kb-ticker-wrap border-t border-b border-[#342A49] bg-[#1C172B] overflow-hidden h-9 flex items-center"
        >
          <div className="px-4 h-full flex items-center gap-2 bg-[#C4B5FD] text-[#100D1C] text-[10px] font-extrabold uppercase tracking-[0.16em] shrink-0 z-10">
            <span
              className={`w-1.5 h-1.5 rounded-full bg-current ${isFreshLive ? 'animate-pulse' : 'opacity-60'}`}
            />
            {isFreshLive ? 'Live Wire' : 'Match Feed'}
          </div>
          <div className="overflow-hidden flex-1">
            <div className="kb-ticker-track items-center gap-7 px-5 text-xs font-semibold text-[#D8CBFF] tabular-nums tracking-wide">
              {[...tickerItems, ...tickerItems, ...tickerItems, ...tickerItems].map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-7 whitespace-nowrap">
                  <span>{item}</span>
                  <span className="w-1 h-1 bg-[#8B5CF6]/70" aria-hidden="true" />
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        id="main-content"
        className={`relative z-10 flex-1 w-full pb-24 md:pb-16 ${
          view === 'home'
            ? 'pt-0 px-0 home-editorial'
            : 'pt-3 sm:pt-4 px-4 sm:px-6 lg:px-10 xl:px-14'
        }`}
      >
        {loading ? (
          <div className={`space-y-4 animate-pulse ${view === 'home' ? 'pt-20 px-4 sm:px-6 lg:px-10 xl:px-14' : ''}`} aria-busy="true" aria-label="Loading live match data">
            <div className="h-9 w-56 bg-[#EDE9FE]/80 dark:bg-[#1C172B]/80" />
            <div className="h-44 border border-[#DDD6FE] dark:border-[#342A49] bg-[#EDE9FE]/60 dark:bg-[#1C172B]/70" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="h-16 bg-[#EDE9FE]/70 dark:bg-[#1C172B]/70" />
              <div className="h-16 bg-[#EDE9FE]/70 dark:bg-[#1C172B]/70" />
              <div className="h-16 bg-[#EDE9FE]/70 dark:bg-[#1C172B]/70" />
              <div className="h-16 bg-[#EDE9FE]/70 dark:bg-[#1C172B]/70" />
            </div>
          </div>
        ) : loadError && !snapshot ? (
          <div role="alert" className={`${view === 'home' ? 'mx-4 sm:mx-6 lg:mx-10 xl:mx-14 mt-20' : ''} rounded-2xl border border-[#C42143]/40 dark:border-[#FF6482]/40 bg-white/85 dark:bg-[#1C172B]/85 backdrop-blur-md py-8 px-4 text-center`}>
            <p className="text-sm font-medium text-[#C42143] dark:text-[#FF6482] mb-4">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 min-h-[42px] rounded-xl bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] font-display text-sm font-bold uppercase tracking-wider hover:bg-[#5B21B6] dark:hover:bg-[#D8CBFF] transition-colors"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {/* ---------------- HOME VIEW (Redesigned Cinematic Broadcast Edition) ---------------- */}
            {view === 'home' && snapshot && activeInnings && (
              <div className="space-y-12 sm:space-y-16 lg:space-y-20">
                <BroadcastFaceOffScoreboard
                  snapshot={snapshot}
                  activeInnings={activeInnings}
                  recentBalls={recent6}
                  isFreshLive={isFreshLive}
                  connLabel={connLabel}
                  onlineCount={onlineCount}
                  eventFlash={eventFlash}
                  onOpenMatchCentre={() => handleOpenLiveMatch('overview')}
                  onOpenPredictions={() => handleOpenLiveMatch('predictions')}
                />

                <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 space-y-12 sm:space-y-16 lg:space-y-20">
                  <LiveMatchesRail
                    matches={filteredMatches}
                    snapshot={snapshot}
                    filter={scheduleFilter}
                    onFilterChange={setScheduleFilter}
                    onOpenMatch={(m) => (m.id === 'demo' ? handleOpenLiveMatch('overview') : setView('schedule'))}
                    onOpenSchedule={() => setView('schedule')}
                    onResetFilters={() => {
                      setScheduleFilter('all');
                      setSearchQuery('');
                    }}
                  />

                  <LatestMomentsTimeline
                    loopBalls={homeTimelineBalls}
                    secondsLeft={momentsSecondsLeft}
                    onRefresh={refreshMomentSnapshot}
                    onOpenCommentary={() => handleOpenLiveMatch('commentary')}
                  />

                  <HomeFeaturePreviews
                    openPredictionOver={homeOpenPrediction ? homeOpenPrediction.over : null}
                    openPredictionInnings={homeOpenPrediction ? homeOpenPrediction.innings : activeInnings.innings}
                    leaderboard={leaderboard}
                    quickAskQuestion={quickAskQuestion}
                    onQuickAskChange={setQuickAskQuestion}
                    onQuickAskSubmit={handleQuickAskSubmit}
                    onSelectQuickPrompt={(prompt) => {
                      setPendingAskQuestion(prompt);
                      handleOpenLiveMatch('ask');
                    }}
                    onOpenPredictions={() => handleOpenLiveMatch('predictions')}
                    onOpenLeaderboard={() => setView('leaderboard')}
                    onOpenAsk={() => handleOpenLiveMatch('ask')}
                  />
                </div>
              </div>
            )}

            {/* ---------------- LIVE MATCHES DIRECTORY PAGE ---------------- */}
            {view === 'live' && (
              <Suspense fallback={<SectionFallback label="Loading live matches" />}>
                <LiveMatchesPage
                  matches={matches}
                  snapshot={snapshot}
                  activeInnings={activeInnings ?? null}
                  recentBalls={recent6}
                  loading={loading}
                  loadError={loadError}
                  isOnline={isOnline}
                  connState={connState}
                  connLabel={connLabel}
                  isFreshLive={isFreshLive}
                  onlineCount={onlineCount}
                  eventFlash={eventFlash}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  statusFilter={scheduleFilter}
                  onStatusFilterChange={setScheduleFilter}
                  onOpenMatchCentre={(matchId) => {
                    if (matchId === LIVE_MATCH_ID) {
                      handleOpenLiveMatch('overview');
                    }
                  }}
                  onRetry={() => window.location.reload()}
                />
              </Suspense>
            )}

            {/* ---------------- LIVE MATCH CENTRE (Preserved untouched) ---------------- */}
            {view === 'match-centre' && snapshot && activeInnings && (
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={() => setView('live')}
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:text-[#F8FAFC] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  All Live Matches
                </button>
                {/* Compact Sticky Scoreboard Header (stays visible across all tabs) */}
                <section
                  aria-label="Live scoreboard"
                  className={`sticky top-14 z-20 border border-[#342A49] bg-[#1C172B] overflow-hidden ${
                    eventFlash ? 'event-pulse-ring' : ''
                  }`}
                >
                  <div className="h-[3px] w-full flex" aria-hidden="true">
                    <div className="flex-1" style={{ backgroundColor: battingAccent }} />
                    <div className="flex-1" style={{ backgroundColor: bowlingAccent }} />
                  </div>

                  <div className="px-4 sm:px-6 pt-3.5 pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#655777] dark:text-[#B5AACB] mb-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`font-semibold inline-flex items-center gap-1.5 uppercase tracking-wide ${
                            isFreshLive
                              ? 'text-[#C42143] dark:text-[#FF6482]'
                              : 'text-[#875900] dark:text-[#FBBF24]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isFreshLive
                                ? 'bg-[#C42143] dark:bg-[#FF6482] live-ring'
                                : 'bg-[#875900] dark:bg-[#FBBF24]'
                            }`}
                            aria-hidden="true"
                          />
                          {connLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-medium text-[#201633] dark:text-[#F8FAFC]">
                          {snapshot.match.title}
                        </span>
                        <span aria-hidden="true" className="hidden sm:inline">·</span>
                        <span className="hidden sm:inline text-[#6D28D9] dark:text-[#C4B5FD] font-medium">
                          Simulated
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 tabular-nums shrink-0">
                        <span className="inline-flex items-center gap-1.5">
                          {isFreshLive ? (
                            <Wifi className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" />
                          ) : (
                            <WifiOff className="w-3.5 h-3.5 text-[#875900] dark:text-[#FBBF24]" />
                          )}
                          <span className="hidden sm:inline">{onlineCount} watching</span>
                        </span>
                        <span aria-hidden="true" className="hidden sm:inline">·</span>
                        <span>Seq #{snapshot.match.seq}</span>
                        <span className="hidden md:inline" aria-hidden="true">·</span>
                        <span className="hidden md:inline">
                          {new Date(snapshot.lastUpdated).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => setScoreboardCollapsed((c) => !c)}
                          aria-expanded={!scoreboardCollapsed}
                          aria-label={scoreboardCollapsed ? 'Expand scoreboard details' : 'Compact scoreboard'}
                          className="md:hidden min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-md border border-[#DDD6FE] dark:border-[#342A49] text-[#655777] dark:text-[#B5AACB]"
                        >
                          {scoreboardCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                      <div aria-live="polite" className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <TeamCrest shortName={activeInnings.battingTeam.shortName} color={battingAccent} />
                          <span className="font-display text-lg sm:text-xl font-semibold text-[#655777] dark:text-[#D8CBFF]">
                            {activeInnings.battingTeam.name}
                          </span>
                          <span
                            className={`font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-[#201633] dark:text-[#F8FAFC] tabular-nums leading-none px-1 -mx-1 ${
                              scorePulse && eventFlash ? 'score-updated' : ''
                            }`}
                          >
                            {activeInnings.runs}/{activeInnings.wickets}
                          </span>
                          <span className="font-display text-lg sm:text-xl font-medium text-[#655777] dark:text-[#B5AACB] tabular-nums">
                            ({activeInnings.overs} / {snapshot.match.maxOvers}.0)
                          </span>
                        </div>

                        {!scoreboardCollapsed && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#655777] dark:text-[#B5AACB] tabular-nums">
                            <span>
                              CRR <strong className="text-[#201633] dark:text-[#F8FAFC]">{activeInnings.runRate.toFixed(2)}</strong>
                            </span>
                            {snapshot.target !== null && (
                              <>
                                <span>
                                  Target <strong className="text-[#201633] dark:text-[#F8FAFC]">{snapshot.target}</strong>
                                </span>
                                <span>
                                  Need <strong className="text-[#6D28D9] dark:text-[#C4B5FD]">{snapshot.runsNeeded}</strong> in{' '}
                                  <strong className="text-[#201633] dark:text-[#F8FAFC]">{snapshot.ballsRemaining}</strong> balls
                                </span>
                                <span>
                                  RRR <strong className="text-[#201633] dark:text-[#F8FAFC]">{(snapshot.requiredRunRate ?? 0).toFixed(2)}</strong>
                                </span>
                              </>
                            )}
                            {snapshot.innings2 && (
                              <span>
                                {snapshot.innings1.battingTeam.shortName} 1st inn:{' '}
                                <strong className="text-[#201633] dark:text-[#F8FAFC]">
                                  {snapshot.innings1.runs}/{snapshot.innings1.wickets} ({snapshot.innings1.overs})
                                </strong>
                              </span>
                            )}
                            <span className="hidden lg:inline">{snapshot.match.venue}</span>
                          </div>
                        )}
                      </div>

                      <AnimatePresence>
                        {eventFlash && (
                          <motion.div
                            key={eventFlash.id}
                            initial={{ opacity: 0, scale: 0.7, y: 6 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                            className={`px-3.5 py-1.5 rounded-xl font-display text-sm sm:text-base font-bold tracking-wide shrink-0 ${
                              eventFlash.tone === 'wicket'
                                ? 'bg-[#C42143] text-white dark:bg-[#FF6482] dark:text-[#100D1C]'
                                : eventFlash.tone === 'milestone'
                                  ? 'bg-[#875900] text-white dark:bg-[#FBBF24] dark:text-[#100D1C]'
                                  : eventFlash.tone === 'six'
                                    ? 'bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C]'
                                    : 'bg-[#047857] text-white dark:bg-[#34D399] dark:text-[#100D1C]'
                            }`}
                          >
                            {eventFlash.label}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {!scoreboardCollapsed && (
                      <div className="mt-3.5 pt-3 border-t border-[#EDE9FE] dark:border-[#342A49] flex items-center gap-2 overflow-x-auto pb-0.5 kb-scroll">
                        <span className="text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mr-0.5 shrink-0">
                          Recent:
                        </span>
                        {recent6.map((b, i) => (
                          <BallBadge key={b.id} ball={b} animate={i === recent6.length - 1} />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Match Centre Tabs with sliding layoutId underline */}
                  <div
                    role="tablist"
                    aria-label="Match centre sections"
                    className="border-t border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/80 dark:bg-[#100D1C]/75 px-2 sm:px-4 flex items-center gap-1 overflow-x-auto kb-scroll"
                  >
                    {(
                      [
                        ['overview', 'Overview'],
                        ['commentary', 'Commentary'],
                        ['scorecard', 'Scorecard'],
                        ['analytics', 'Stats'],
                        ['predictions', 'Predictions'],
                        ['chat', 'Fan Chat'],
                        ['ask', 'Ask AI'],
                      ] as Array<[MatchTab, string]>
                    ).map(([id, label]) => {
                      const active = matchTab === id;
                      return (
                        <button
                          key={id}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setMatchTab(id)}
                          className={`relative px-3.5 min-h-[44px] md:min-h-[42px] text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] dark:focus-visible:ring-[#C4B5FD] ${
                            active
                              ? 'text-[#201633] dark:text-[#F8FAFC]'
                              : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
                          }`}
                        >
                          {label}
                          {active && (
                            <motion.span
                              layoutId="match-tab-underline"
                              transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                              className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#6D28D9] dark:bg-[#C4B5FD]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Animated Tab Content */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={matchTab}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: CARD_EASE }}
                  >
                    {matchTab === 'overview' && (
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                        <div className="lg:col-span-2 space-y-3.5">
                          <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 flex items-center justify-between">
                              <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC]">
                                At the Crease
                              </h3>
                              <span className="text-[11px] text-[#655777] dark:text-[#B5AACB] tabular-nums">
                                {snapshot.match.statusNote}
                              </span>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-[11px] text-[#655777] dark:text-[#B5AACB] border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-[#F5F3FF]/75 dark:bg-[#100D1C]/50">
                                    <th className="py-1.5 px-3.5 text-left font-medium">Batter</th>
                                    <th className="py-1.5 px-2 text-right font-medium">R</th>
                                    <th className="py-1.5 px-2 text-right font-medium">B</th>
                                    <th className="py-1.5 px-2 text-right font-medium">4s</th>
                                    <th className="py-1.5 px-2 text-right font-medium">6s</th>
                                    <th className="py-1.5 px-3.5 text-right font-medium">SR</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/75 tabular-nums">
                                  {currentBatters.map((b) => (
                                    <tr key={b.name} className="hover:bg-[#F5F3FF]/50 dark:hover:bg-[#29213D]/30 transition-colors">
                                      <td className="py-2 px-3.5 font-semibold text-[#201633] dark:text-[#F8FAFC]">
                                        {b.name}
                                        {b.isOnStrike && (
                                          <span className="ml-1.5 text-[#6D28D9] dark:text-[#C4B5FD]" aria-label="on strike">*</span>
                                        )}
                                      </td>
                                      <td className="py-2 px-2 text-right font-bold text-[#201633] dark:text-[#F8FAFC]">{b.runs}</td>
                                      <td className="py-2 px-2 text-right text-[#655777] dark:text-[#B5AACB]">{b.balls}</td>
                                      <td className="py-2 px-2 text-right text-[#655777] dark:text-[#B5AACB]">{b.fours}</td>
                                      <td className="py-2 px-2 text-right text-[#655777] dark:text-[#B5AACB]">{b.sixes}</td>
                                      <td className="py-2 px-3.5 text-right text-[#655777] dark:text-[#B5AACB]">{b.strikeRate.toFixed(1)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <div className="border-t border-[#DDD6FE]/80 dark:border-[#342A49]/85 overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-[11px] text-[#655777] dark:text-[#B5AACB] border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-[#F5F3FF]/75 dark:bg-[#100D1C]/50">
                                    <th className="py-1.5 px-3.5 text-left font-medium">Bowler</th>
                                    <th className="py-1.5 px-2 text-right font-medium">O</th>
                                    <th className="py-1.5 px-2 text-right font-medium">R</th>
                                    <th className="py-1.5 px-2 text-right font-medium">W</th>
                                    <th className="py-1.5 px-3.5 text-right font-medium">Econ</th>
                                  </tr>
                                </thead>
                                <tbody className="tabular-nums">
                                  {currentBowler && (
                                    <tr>
                                      <td className="py-2 px-3.5 font-semibold text-[#201633] dark:text-[#F8FAFC]">{currentBowler.name}</td>
                                      <td className="py-2 px-2 text-right text-[#655777] dark:text-[#B5AACB]">{currentBowler.overs}</td>
                                      <td className="py-2 px-2 text-right text-[#655777] dark:text-[#B5AACB]">{currentBowler.runsConceded}</td>
                                      <td className="py-2 px-2 text-right font-bold text-[#C42143] dark:text-[#FF6482]">{currentBowler.wickets}</td>
                                      <td className="py-2 px-3.5 text-right text-[#655777] dark:text-[#B5AACB]">{currentBowler.economy.toFixed(2)}</td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </section>

                          {snapshot.inningsSummaries.length > 0 && (
                            <section className="rounded-2xl border border-[#8B5CF6]/40 bg-[#EDE9FE]/75 dark:bg-[#29213D]/78 backdrop-blur-md p-4">
                              {snapshot.inningsSummaries.map((sum) => (
                                <div key={sum.innings} className="mb-3 last:mb-0">
                                  <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC] mb-2">
                                    Innings {sum.innings} Summary · {sum.teamShortName} {sum.scoreLabel}
                                  </h3>
                                  <ul className="space-y-1.5 text-sm text-[#201633]/90 dark:text-[#F8FAFC]/90 list-disc pl-5">
                                    {sum.highlights.map((h, i) => (
                                      <li key={i}>{h}</li>
                                    ))}
                                  </ul>
                                  <div className="mt-2 text-[11px] text-[#655777] dark:text-[#B5AACB]">
                                    Source: {sum.source === 'gemini' ? 'Gemini grounded summary' : 'Factual match summary'}
                                  </div>
                                </div>
                              ))}
                            </section>
                          )}

                          <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
                            <div className="flex items-center justify-between mb-2.5">
                              <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC]">
                                Live Ball-by-Ball Commentary
                              </h3>
                              <button
                                type="button"
                                onClick={() => setMatchTab('commentary')}
                                className="text-xs font-semibold text-[#6D28D9] dark:text-[#D8CBFF] hover:underline"
                              >
                                View all
                              </button>
                            </div>
                            <div className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/75">
                              {loopBalls.length === 0 ? (
                                <div className="py-5 text-center text-sm text-[#655777] dark:text-[#B5AACB]">
                                  Waiting for the next delivery of this innings...
                                </div>
                              ) : (
                                [...loopBalls]
                                  .sort((a, b) => b.seq - a.seq)
                                  .slice(0, 6)
                                  .map((b) => (
                                    <div key={b.id} className="py-2 flex items-start gap-3">
                                      <BallBadge ball={b} size="sm" />
                                      <div className="min-w-0 flex-1 text-sm">
                                        <div className="text-[11px] text-[#655777] dark:text-[#B5AACB] tabular-nums mb-0.5">
                                          Over {b.overLabel} · {b.scoreRuns}/{b.scoreWickets}
                                          {b.commentarySource === 'gemini' && ' · AI'}
                                        </div>
                                        <p className="text-[#201633] dark:text-[#F8FAFC]/90 leading-snug">{b.commentary}</p>
                                      </div>
                                    </div>
                                  ))
                              )}
                            </div>
                          </section>
                        </div>

                        <div className="space-y-3.5">
                          <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC]">
                                Win Probability
                              </h3>
                              <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#29213D] dark:text-[#D8CBFF]">
                                Model Estimate
                              </span>
                            </div>
                            <div className="mb-1">
                              <WinProbabilityBar
                                battingTeamShort={snapshot.winProbability.battingTeamShort}
                                bowlingTeamShort={snapshot.winProbability.bowlingTeamShort}
                                battingWinPct={snapshot.winProbability.battingWinPct}
                                bowlingWinPct={snapshot.winProbability.bowlingWinPct}
                                battingColor={battingAccent}
                                variant="default"
                              />
                            </div>
                            <p className="mt-2 text-[11px] text-[#655777] dark:text-[#B5AACB]">
                              Illustrative probability derived from current score and wickets; carries match uncertainty.
                            </p>
                            <button
                              type="button"
                              onClick={() => setMatchTab('analytics')}
                              className="mt-3 text-xs font-semibold text-[#6D28D9] dark:text-[#D8CBFF] hover:underline"
                            >
                              Explore Worm &amp; Manhattan charts
                            </button>
                          </section>

                          <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
                            <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC] mb-1">
                              Next-Over Prediction
                            </h3>
                            <p className="text-xs text-[#655777] dark:text-[#B5AACB] mb-3">
                              {(() => {
                                const openTarget = getOpenPredictionTarget(snapshot.match, activeInnings);
                                return openTarget
                                  ? `Fan poll: pick 0–5, 6–10, or 11+ runs for Innings ${openTarget.innings}, Over ${openTarget.over} before it starts.`
                                  : 'No upcoming over is currently open for predictions.';
                              })()}
                            </p>
                            <button
                              type="button"
                              onClick={() => setMatchTab('predictions')}
                              className="w-full min-h-[40px] rounded-xl bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] text-xs font-semibold hover:bg-[#5B21B6] dark:hover:bg-[#D8CBFF] transition-colors"
                            >
                              Open Predictions
                            </button>
                          </section>

                          <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
                            <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC] mb-1">
                              Ask the Match AI
                            </h3>
                            <p className="text-xs text-[#655777] dark:text-[#B5AACB] mb-3">
                              Ask with text or voice about live match numbers grounded in event data.
                            </p>
                            <button
                              type="button"
                              onClick={() => setMatchTab('ask')}
                              className="w-full min-h-[40px] rounded-xl border border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/85 dark:bg-[#29213D]/85 text-xs font-semibold text-[#201633] dark:text-[#F8FAFC] hover:border-[#6D28D9] dark:hover:border-[#C4B5FD] transition-colors"
                            >
                              Open Ask the Match
                            </button>
                          </section>
                        </div>
                      </div>
                    )}

                    {matchTab === 'commentary' && (
                      <section className="relative rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 flex flex-wrap items-center justify-between gap-2 bg-[#F5F3FF]/75 dark:bg-[#100D1C]/50">
                          <h3 className="font-display text-base font-bold text-[#201633] dark:text-[#F8FAFC]">
                            Ball-by-Ball Commentary ({commentaryList.length})
                          </h3>
                          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EDE9FE] dark:bg-[#100D1C]">
                            {(['all', 'boundaries', 'wickets'] as const).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => setCommentaryFilter(f)}
                                className={`px-3 min-h-[30px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                                  commentaryFilter === f
                                    ? 'bg-white dark:bg-[#29213D] text-[#6D28D9] dark:text-[#C4B5FD]'
                                    : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
                                }`}
                              >
                                {f}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div
                          ref={commentaryScrollRef}
                          onScroll={(e) => setShowJumpLatest(e.currentTarget.scrollTop > 180)}
                          className="max-h-[640px] overflow-y-auto kb-scroll"
                        >
                          {commentaryByOver.length === 0 ? (
                            <div className="p-8 text-center text-sm text-[#655777] dark:text-[#B5AACB]">
                              No deliveries match this filter yet.
                            </div>
                          ) : (
                            commentaryByOver.map((group) => (
                              <div key={group.key}>
                                <div className="sticky top-0 z-10 px-4 py-2 bg-[#EDE9FE]/95 dark:bg-[#29213D]/95 border-y border-[#DDD6FE] dark:border-[#342A49] flex items-center justify-between text-xs tabular-nums">
                                  <span className="font-display font-bold text-[#201633] dark:text-[#F8FAFC]">
                                    Innings {group.innings} · Over {group.overNumber}
                                  </span>
                                  <span className="text-[#655777] dark:text-[#D8CBFF] font-medium">
                                    {group.runsInOver} run{group.runsInOver === 1 ? '' : 's'}
                                    {group.wicketsInOver > 0 && (
                                      <span className="ml-2 text-[#C42143] dark:text-[#FF6482] font-semibold">
                                        · {group.wicketsInOver} wkt{group.wicketsInOver === 1 ? '' : 's'}
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/75">
                                  {group.balls.map((b) => (
                                    <div
                                      key={b.id}
                                      className={`px-4 py-2.5 flex items-start gap-3 ${
                                        b.isWicket
                                          ? 'bg-[#C42143]/6 dark:bg-[#FF6482]/8'
                                          : b.isBoundarySix
                                            ? 'bg-[#6D28D9]/6 dark:bg-[#C4B5FD]/7'
                                            : ''
                                      }`}
                                    >
                                      <BallBadge ball={b} />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#655777] dark:text-[#B5AACB] tabular-nums">
                                          <strong className="text-[#201633] dark:text-[#F8FAFC]">{b.overLabel}</strong>
                                          <span aria-hidden="true">·</span>
                                          <span>{b.scoreRuns}/{b.scoreWickets}</span>
                                          <span aria-hidden="true">·</span>
                                          <span>{b.commentarySource === 'gemini' ? 'Gemini AI' : 'Factual'}</span>
                                        </div>
                                        <p className="text-sm text-[#201633] dark:text-[#F8FAFC]/95 mt-1 leading-relaxed">
                                          {b.commentary}
                                        </p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))
                          )}
                        </div>

                        <AnimatePresence>
                          {showJumpLatest && (
                            <motion.button
                              type="button"
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 10 }}
                              onClick={() => commentaryScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                              className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3.5 min-h-[36px] rounded-full bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] text-xs font-semibold"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                              Jump to latest
                            </motion.button>
                          )}
                        </AnimatePresence>
                      </section>
                    )}

                    {matchTab === 'scorecard' && (
                      <Suspense fallback={<SectionFallback label="Loading scorecard" />}>
                        <ScorecardView snapshot={snapshot} />
                      </Suspense>
                    )}

                    {matchTab === 'analytics' && (
                      <Suspense fallback={<SectionFallback label="Loading analytics" />}>
                        <AnalyticsView snapshot={snapshot} balls={loopBalls} />
                      </Suspense>
                    )}

                    {matchTab === 'predictions' && (
                      <Suspense fallback={<SectionFallback label="Loading predictions" />}>
                        <PredictionsPanel
                          matchId={LIVE_MATCH_ID}
                          snapshot={snapshot}
                          user={user}
                          token={token}
                          myPredictions={myPredictions}
                          leaderboard={leaderboard}
                          onPredictionCreated={(rec) => setMyPredictions((prev) => [rec, ...prev])}
                          onRequestAuth={() => openAuth('login')}
                          onOpenLeaderboard={() => setView('leaderboard')}
                          isOnline={isOnline}
                          loading={predictionsLoading}
                          loadError={predictionsError}
                          onRetry={token ? () => void refreshMyPredictions(token) : undefined}
                        />
                      </Suspense>
                    )}

                    {matchTab === 'chat' && (
                      <Suspense fallback={<SectionFallback label="Loading fan chat" />}>
                        <FanChatPanel
                          matchId={LIVE_MATCH_ID}
                          messages={chatMessages}
                          onlineCount={onlineCount}
                          user={user}
                          token={token}
                          onRequestAuth={() => openAuth('login')}
                          isOnline={isOnline}
                          loading={chatLoading}
                          loadError={chatError}
                          onRetry={() => void refreshChat()}
                        />
                      </Suspense>
                    )}

                    {matchTab === 'ask' && (
                      <Suspense fallback={<SectionFallback label="Loading Ask the Match" />}>
                        <AskMatchPanel
                          matchId={LIVE_MATCH_ID}
                          matchTitle={snapshot.match.title}
                          currentSeq={snapshot.match.seq}
                          initialQuestion={pendingAskQuestion}
                          onClearInitialQuestion={() => setPendingAskQuestion(null)}
                        />
                      </Suspense>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            )}

            {/* ---------------- SCHEDULE VIEW (Redesigned Broadcast Calendar Edition) ---------------- */}
            {view === 'schedule' && (
              <Suspense fallback={<SectionFallback label="Loading schedule" />}>
                <SchedulePage
                  matches={matches}
                  snapshot={snapshot}
                  loading={loading}
                  loadError={loadError}
                  isOnline={isOnline}
                  connState={connState}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  statusFilter={scheduleFilter}
                  onStatusFilterChange={setScheduleFilter}
                  isAdminUser={isAdminUser}
                  onOpenAdmin={() => setView('admin')}
                  onOpenMatchCentre={(matchId) => {
                    if (matchId === LIVE_MATCH_ID) {
                      handleOpenLiveMatch('overview');
                    }
                  }}
                  onRetry={() => window.location.reload()}
                  notifPermission={notifications.permission}
                  reminders={matchReminders}
                  onToggleReminder={toggleMatchReminder}
                />
              </Suspense>
            )}

            {/* ---------------- PREDICTIONS ARENA (Full Width) ---------------- */}
            {view === 'predictions' && snapshot && (
              <Suspense fallback={<SectionFallback label="Loading Prediction Arena" />}>
                <PredictionsPanel
                  matchId={LIVE_MATCH_ID}
                  snapshot={snapshot}
                  user={user}
                  token={token}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  onPredictionCreated={(rec) => setMyPredictions((prev) => [rec, ...prev])}
                  onRequestAuth={() => openAuth('login')}
                  onOpenLeaderboard={() => setView('leaderboard')}
                  isOnline={isOnline}
                  loading={predictionsLoading}
                  loadError={predictionsError}
                  onRetry={token ? () => void refreshMyPredictions(token) : undefined}
                />
              </Suspense>
            )}

            {/* ---------------- LEADERBOARD VIEW ---------------- */}
            {view === 'leaderboard' && (
              <Suspense fallback={<SectionFallback label="Loading leaderboard" />}>
                <LeaderboardView
                  entries={leaderboard}
                  sampleEntries={sampleLeaderboard}
                  currentUser={user}
                  snapshot={snapshot}
                  matchTitle={snapshot?.match.title}
                  loading={leaderboardLoading}
                  error={leaderboardError}
                  onRetry={() => void refreshLeaderboard()}
                  onOpenPredictions={() => setView('predictions')}
                  onRequestAuth={() => openAuth('login')}
                />
              </Suspense>
            )}

            {/* ---------------- DEDICATED CHAT VIEW (Mobile Bottom Nav) ---------------- */}
            {view === 'chat' && (
              <div className="w-full">
                <Suspense fallback={<SectionFallback label="Loading fan chat" />}>
                  <FanChatPanel
                    matchId={LIVE_MATCH_ID}
                    messages={chatMessages}
                    onlineCount={onlineCount}
                    user={user}
                    token={token}
                    onRequestAuth={() => openAuth('login')}
                    isOnline={isOnline}
                    loading={chatLoading}
                    loadError={chatError}
                    onRetry={() => void refreshChat()}
                  />
                </Suspense>
              </div>
            )}

            {/* ---------------- PROFILE VIEW ---------------- */}
            {view === 'profile' && (
              <Suspense fallback={<SectionFallback label="Loading profile" />}>
                <ProfileView
                  user={user}
                  token={token}
                  onRequestAuth={(mode) => openAuth(mode || 'login')}
                  onLogout={handleLogout}
                  onUserUpdated={setUser}
                  onOpenAdmin={() => setView('admin')}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  notifPrefs={notifications.prefs}
                  notifPermission={notifications.permission}
                  onRequestNotifPermission={notifications.requestPermission}
                  onToggleNotifPref={notifications.togglePref}
                  soundEnabled={soundEnabled}
                  onToggleSound={toggleSound}
                />
              </Suspense>
            )}

            {/* ---------------- ADMIN DASHBOARD ---------------- */}
            {view === 'admin' && (
              isAdminUser ? (
                <Suspense fallback={<SectionFallback label="Loading admin dashboard" />}>
                  <AdminDashboard
                    token={token}
                    serverRole={user?.role ?? null}
                    balls={loopBalls}
                    matches={matches}
                    onMatchesChanged={(next) => {
                      setServerMatches(next);
                      const updatedDemo = next.find((m) => m.id === LIVE_MATCH_ID);
                      if (updatedDemo) setMatchMeta((prev) => (prev ? { ...prev, ...updatedDemo } : updatedDemo));
                    }}
                    onRequestAuth={(mode) => openAuth(mode || 'login')}
                  />
                </Suspense>
              ) : (
                <div className="max-w-md mx-auto border border-[#342A49] bg-[#1C172B] p-6 text-center">
                  <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-[#F8FAFC] mb-2">
                    Admin Sign In Required
                  </h2>
                  <p className="text-xs text-[#B5AACB] mb-5 leading-relaxed">
                    Sign in with the configured administrator account to manage matches, control the live simulator, and review moderation logs.
                  </p>
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
                  >
                    Sign In as Admin
                  </button>
                </div>
              )
            )}
          </>
        )}
      </main>

      {/* Desktop Footer */}
      <footer className="relative z-10 hidden md:block border-t border-[#342A49] bg-[#100D1C] py-6 mt-auto">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 flex flex-wrap items-center justify-between gap-3 text-xs text-[#B5AACB]">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-5 h-5" />
            <span className="font-semibold text-[#F8FAFC]">Krikbuzz Live</span>
            <span className="opacity-45">·</span>
            <span>The game never stops</span>
          </div>
          <div className="uppercase tracking-[0.12em] text-[10px] font-semibold">
            Archive hero edit: J.Zeditz · Real-time cricket match centre
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (5 touch-friendly thumb targets, >=44px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#342A49] bg-[#100D1C] pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {(
            [
              ['home', 'Home', Home],
              ['live', 'Live', Radio],
              ['predictions', 'Predict', Target],
              ['chat', 'Chat', MessageSquare],
              ['profile', 'Profile', User],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = view === id || (id === 'live' && view === 'match-centre');
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setView(id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] text-[10px] font-semibold transition-colors duration-150 ${
                  active ? 'text-[#C4B5FD]' : 'text-[#B5AACB]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Auth Modal */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
          if (newUser.role === 'admin') {
            setView('admin');
          }
        }}
      />
    </div>
  );
}
