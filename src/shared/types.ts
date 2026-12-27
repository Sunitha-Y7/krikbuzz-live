export type UserRole = 'fan' | 'admin';

export type AccountType = 'standard' | 'sample' | 'test';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  favouriteTeam: string;
  avatarColor: string;
  createdAt: string;
  isDemo?: boolean;
  isTest?: boolean;
  accountType?: AccountType;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type DeliveryOutcome =
  | 'DOT'
  | 'SINGLE'
  | 'DOUBLE'
  | 'TRIPLE'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'WIDE'
  | 'NO_BALL'
  | 'BYE'
  | 'LEG_BYE';

export type ExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';

export interface TeamInfo {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  players: string[];
  bowlers: string[];
}

export type MatchStatus = 'live' | 'upcoming' | 'completed';

export interface MatchSummary {
  id: string;
  title: string;
  tournament: string;
  format: string;
  venue: string;
  startTime: string;
  status: MatchStatus;
  maxOvers: number;
  simulated: boolean;
  teams: [TeamInfo, TeamInfo];
  toss: string;
  statusNote: string;
  currentInnings: 1 | 2;
  /** Monotonically increasing match loop identifier (starts at 1, increments on reset). */
  loopId: number;
  innings1Score?: string;
  innings2Score?: string;
  /** Monotonically increasing ball sequence number per match. Never resets. */
  seq: number;
}

export interface BallEvent {
  id: string;
  matchId: string;
  /** Match loop this delivery belongs to. */
  loopId: number;
  /** Monotonically increasing sequence number per match. Never resets across loops. */
  seq: number;
  innings: 1 | 2;
  /** 0-indexed over index (e.g. over 0 = 1st over, displayed as 0.1..0.6). Prediction overs are 1-indexed. */
  over: number;
  /** 1-indexed legal ball within the over (stays at previous count on wides/no-balls). */
  ballInOver: number;
  /** Display label such as "3.4", "3.4 wd", "3.4 b", or "3.4 lb". */
  overLabel: string;
  timestamp: string;
  battingTeamId: string;
  bowlingTeamId: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBatter: number;
  runsExtra: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  isWicket: boolean;
  dismissalKind?: string;
  dismissedBatter?: string;
  outcome: DeliveryOutcome;
  /** Post-delivery cumulative totals for that innings within the current loop. */
  scoreRuns: number;
  scoreWickets: number;
  legalBallsTotal: number;
  oversTotal: string;
  /** Deterministic template commentary (instant, never blocks live feed). */
  commentary: string;
  commentarySource: 'template' | 'gemini';
  /** Optional short event descriptor grounded in simulator generation. */
  shotDetail?: string;
  /** Server generation epoch timestamp (ms) for end-to-end receipt latency measurement. */
  generatedAtMs?: number;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
  isAtCrease: boolean;
  isOnStrike: boolean;
  battingOrder: number;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  isCurrent: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batter: string;
  dismissalKind: string;
  bowler: string;
  seq: number;
}

export interface Partnership {
  wicketNumber: number;
  batter1: string;
  batter2: string;
  runs: number;
  balls: number;
  batter1Runs: number;
  batter2Runs: number;
}

export interface OverSummary {
  innings: 1 | 2;
  /** 0-indexed over index. */
  over: number;
  /** 1-indexed over display number (1..maxOvers). */
  displayOver: number;
  bowler: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  isComplete: boolean;
  cumulativeRuns: number;
  cumulativeWickets: number;
  balls: BallEvent[];
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  overSummaries: OverSummary[];
  currentStriker: string | null;
  currentNonStriker: string | null;
  currentBowler: string | null;
  isComplete: boolean;
}

export interface WinProbabilityEstimate {
  battingTeamShort: string;
  bowlingTeamShort: string;
  battingWinPct: number;
  bowlingWinPct: number;
  isEstimate: true;
  method: string;
}

export interface InningsAISummary {
  loopId: number;
  innings: 1 | 2;
  teamShortName: string;
  scoreLabel: string;
  highlights: string[];
  source: 'gemini' | 'template';
  generatedAt: string;
}

export interface MatchSnapshot {
  match: MatchSummary;
  innings1: InningsScorecard;
  innings2: InningsScorecard | null;
  activeInnings: InningsScorecard;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  recentBalls: BallEvent[];
  winProbability: WinProbabilityEstimate;
  inningsSummaries: InningsAISummary[];
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  lastUpdated: string;
  loopBalls?: BallEvent[];
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  loopId: number;
  userId: string;
  userName: string;
  userAvatarColor: string;
  innings: 1 | 2;
  /** 1-indexed over number matching API contract (1..maxOvers). */
  over: number;
  bucket: PredictionBucket;
  createdAt: string;
  status: 'locked' | 'scored';
  actualRuns?: number;
  actualBucket?: PredictionBucket;
  points?: number;
  scoredAt?: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  avatarColor: string;
  totalPoints: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalPredictions: number;
  accuracy: number;
  isDemo?: boolean;
  isTest?: boolean;
  accountType?: AccountType;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  userAvatarColor: string;
  text: string;
  createdAt: string;
  reactions: Record<string, string[]>;
}

export interface ModerationLogEntry {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  reason: string;
  source: 'gemini' | 'rule';
  createdAt: string;
  status: 'blocked' | 'reviewed' | 'dismissed';
}

export interface CatchUpSummary {
  fromSeq: number;
  toSeq: number;
  ballsCount: number;
  runsScored: number;
  wicketsLost: number;
  fours: number;
  sixes: number;
  battingTeamName: string;
  message: string;
}

export interface NotificationPrefs {
  wickets: boolean;
  milestones: boolean;
  inningsEnd: boolean;
  matchResult: boolean;
  predictions: boolean;
}

export interface AdminOverview {
  activeMatches: number;
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  registeredUsers: number;
  activeConnections: number;
  totalBallEvents: number;
  currentSeq: number;
  currentLoopId: number;
  totalPredictions: number;
  totalChatMessages: number;
  blockedMessages: number;
  aiConfigured: boolean;
  aiModel: string;
  persistenceMode: string;
  stage2Status: {
    mongodb: string;
    redis: string;
    multiInstanceWs: string;
  };
  apiHealth: 'ok';
  wsStatus: 'online';
}

export type AskIntentName =
  | 'score'
  | 'run_rate'
  | 'top_scorer'
  | 'top_wicket_taker'
  | 'batter'
  | 'bowler'
  | 'over'
  | 'last_over'
  | 'boundaries'
  | 'current_players'
  | 'target'
  | 'unsupported';

export interface AskParsedIntent {
  intent: AskIntentName;
  player: string | null;
  over: number | null;
  innings: 1 | 2 | null;
}

export interface ReadinessDiagnostics {
  status: 'ok' | 'degraded';
  persistenceMode: 'mongodb' | 'json';
  dbConnected: boolean;
  queuedWrites: number;
  droppedWrites: number;
  lastWriteError: string | null;
  aiConfigured: boolean;
  aiModel: string;
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  dataProvider: 'simulated' | 'external';
  externalFixturesConfigured: boolean;
  checkedAt: string;
}

export type ServerWsMessage =
  | ({ type: 'ball' } & BallEvent)
  | { type: 'commentary_update'; matchId: string; seq: number; loopId: number; commentary: string; commentarySource: 'gemini' | 'template' }
  | { type: 'chat_message'; matchId: string; message: ChatMessage }
  | { type: 'chat_reaction'; matchId: string; messageId: string; reactions: Record<string, string[]> }
  | { type: 'leaderboard_update'; matchId: string; leaderboard: LeaderboardEntry[]; sampleLeaderboard?: LeaderboardEntry[] }
  | { type: 'innings_summary'; matchId: string; summary: InningsAISummary }
  | { type: 'match_state'; matchId: string; simulatorRunning: boolean; simulatorIntervalMs: number; status: MatchStatus; statusNote: string }
  | { type: 'match_reset'; matchId: string; snapshot: MatchSnapshot }
  | { type: 'matches_updated'; matchId: string; matches: MatchSummary[] }
  | { type: 'presence'; matchId: string; connections: number }
  | { type: 'replay_complete'; matchId: string; since: number; replayedCount: number; latestSeq: number; loopId?: number }
  | { type: 'error'; message: string; code?: string };
