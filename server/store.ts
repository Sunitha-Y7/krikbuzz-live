import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import type {
  BallEvent,
  ChatMessage,
  InningsAISummary,
  LeaderboardEntry,
  MatchSummary,
  ModerationLogEntry,
  PredictionBucket,
  PredictionRecord,
  TeamInfo,
} from '../src/shared/types.ts';
import { hashPassword, type StoredUser } from './auth.ts';
import { mergeBallBatch, trimBallCache } from '../src/shared/sync.ts';

const DATA_DIR = path.resolve(process.env.KRIKBUZZ_DATA_DIR || path.join(process.cwd(), 'data'));
const DB_FILE = path.join(DATA_DIR, 'krikbuzz-state.json');
const BALLS_ARCHIVE_DIR = path.join(DATA_DIR, 'balls-archive');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const MEMORY_BALL_CACHE_LIMIT = 600;
const MAX_FAILED_WRITES = 500;
const MAJORITY_WRITE_CONCERN = { writeConcern: { w: 'majority' as const } };
const KNOWN_TEST_EMAIL_RX = /^contract-(fan|mod)-\d+@example\.com$/i;

export const INDIA_TEAM: TeamInfo = {
  id: 'IND',
  name: 'India',
  shortName: 'IND',
  primaryColor: '#2563EB',
  players: [
    'Rohit Sharma',
    'Yashasvi Jaiswal',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Rishabh Pant',
    'Hardik Pandya',
    'Ravindra Jadeja',
    'Axar Patel',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Arshdeep Singh',
  ],
  bowlers: ['Jasprit Bumrah', 'Arshdeep Singh', 'Hardik Pandya', 'Kuldeep Yadav', 'Ravindra Jadeja', 'Axar Patel'],
};

export const AUSTRALIA_TEAM: TeamInfo = {
  id: 'AUS',
  name: 'Australia',
  shortName: 'AUS',
  primaryColor: '#EAB308',
  players: [
    'Travis Head',
    'Mitchell Marsh',
    'David Warner',
    'Glenn Maxwell',
    'Marcus Stoinis',
    'Tim David',
    'Matthew Wade',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
  bowlers: ['Mitchell Starc', 'Josh Hazlewood', 'Pat Cummins', 'Adam Zampa', 'Glenn Maxwell', 'Marcus Stoinis'],
};

export const MI_TEAM: TeamInfo = {
  id: 'MI',
  name: 'Mumbai Indians',
  shortName: 'MI',
  primaryColor: '#1D4ED8',
  players: ['Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya', 'Tim David', 'Jasprit Bumrah'],
  bowlers: ['Jasprit Bumrah', 'Hardik Pandya'],
};

export const CSK_TEAM: TeamInfo = {
  id: 'CSK',
  name: 'Chennai Super Kings',
  shortName: 'CSK',
  primaryColor: '#FACC15',
  players: ['Ruturaj Gaikwad', 'Devon Conway', 'Ajinkya Rahane', 'Shivam Dube', 'Ravindra Jadeja', 'MS Dhoni', 'Matheesha Pathirana'],
  bowlers: ['Ravindra Jadeja', 'Matheesha Pathirana'],
};

export const RCB_TEAM: TeamInfo = {
  id: 'RCB',
  name: 'Royal Challengers Bengaluru',
  shortName: 'RCB',
  primaryColor: '#DC2626',
  players: ['Virat Kohli', 'Faf du Plessis', 'Rajat Patidar', 'Glenn Maxwell', 'Dinesh Karthik', 'Mohammed Siraj'],
  bowlers: ['Mohammed Siraj', 'Glenn Maxwell'],
};

export const KKR_TEAM: TeamInfo = {
  id: 'KKR',
  name: 'Kolkata Knight Riders',
  shortName: 'KKR',
  primaryColor: '#7C3AED',
  players: ['Sunil Narine', 'Phil Salt', 'Shreyas Iyer', 'Andre Russell', 'Rinku Singh', 'Varun Chakravarthy'],
  bowlers: ['Sunil Narine', 'Varun Chakravarthy'],
};

export const SRH_TEAM: TeamInfo = {
  id: 'SRH',
  name: 'Sunrisers Hyderabad',
  shortName: 'SRH',
  primaryColor: '#F97316',
  players: ['Travis Head', 'Abhishek Sharma', 'Aiden Markram', 'Heinrich Klaasen', 'Nitish Reddy', 'Pat Cummins'],
  bowlers: ['Pat Cummins', 'Bhuvneshwar Kumar'],
};

export const ENG_TEAM: TeamInfo = {
  id: 'ENG',
  name: 'England',
  shortName: 'ENG',
  primaryColor: '#1E40AF',
  players: ['Jos Buttler', 'Phil Salt', 'Ben Duckett', 'Harry Brook', 'Liam Livingstone', 'Sam Curran', 'Jofra Archer'],
  bowlers: ['Jofra Archer', 'Sam Curran', 'Mark Wood', 'Adil Rashid'],
};

export const SA_TEAM: TeamInfo = {
  id: 'SA',
  name: 'South Africa',
  shortName: 'SA',
  primaryColor: '#16A34A',
  players: ['Temba Bavuma', 'Aiden Markram', 'Quinton de Kock', 'Heinrich Klaasen', 'David Miller', 'Kagiso Rabada'],
  bowlers: ['Kagiso Rabada', 'Anrich Nortje', 'Keshav Maharaj'],
};

const HOUR_MS = 1000 * 60 * 60;

export const INITIAL_MATCHES: MatchSummary[] = [
  // LIVE
  {
    id: 'demo',
    title: 'India vs Australia — 3rd T20I',
    tournament: 'Bilateral T20 Series',
    format: 'T20',
    venue: 'Wankhede Stadium, Mumbai',
    startTime: new Date().toISOString(),
    status: 'live',
    maxOvers: 20,
    simulated: true,
    teams: [INDIA_TEAM, AUSTRALIA_TEAM],
    toss: 'India won the toss and elected to bat first',
    statusNote: 'Live ball-by-ball simulation',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  // FUTURE (UPCOMING)
  {
    id: 'ipl-mi-csk',
    title: 'Mumbai Indians vs Chennai Super Kings',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: 'M. A. Chidambaram Stadium, Chennai',
    startTime: new Date(Date.now() + HOUR_MS * 4).toISOString(),
    status: 'upcoming',
    maxOvers: 20,
    simulated: true,
    teams: [MI_TEAM, CSK_TEAM],
    toss: 'Toss at 7:00 PM IST',
    statusNote: 'Upcoming simulated fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  {
    id: 'ipl-srh-rcb',
    title: 'Sunrisers Hyderabad vs Royal Challengers Bengaluru',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: 'Rajiv Gandhi Intl. Stadium, Hyderabad',
    startTime: new Date(Date.now() + HOUR_MS * 28).toISOString(),
    status: 'upcoming',
    maxOvers: 20,
    simulated: true,
    teams: [SRH_TEAM, RCB_TEAM],
    toss: 'Toss scheduled 30m prior',
    statusNote: 'Upcoming simulated fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  {
    id: 'ind-eng-odi2',
    title: 'India vs England — 2nd ODI',
    tournament: 'Champions ODI Series',
    format: 'ODI',
    venue: 'Eden Gardens, Kolkata',
    startTime: new Date(Date.now() + HOUR_MS * 52).toISOString(),
    status: 'upcoming',
    maxOvers: 50,
    simulated: true,
    teams: [INDIA_TEAM, ENG_TEAM],
    toss: 'Toss at 1:00 PM IST',
    statusNote: 'Upcoming simulated ODI fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  {
    id: 'ipl-kkr-mi',
    title: 'Kolkata Knight Riders vs Mumbai Indians',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: 'Eden Gardens, Kolkata',
    startTime: new Date(Date.now() + HOUR_MS * 76).toISOString(),
    status: 'upcoming',
    maxOvers: 20,
    simulated: true,
    teams: [KKR_TEAM, MI_TEAM],
    toss: 'Toss at 7:00 PM IST',
    statusNote: 'Upcoming simulated fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  {
    id: 'ind-sa-test1',
    title: 'India vs South Africa — 1st Test',
    tournament: 'World Test Series',
    format: 'Test',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    startTime: new Date(Date.now() + HOUR_MS * 124).toISOString(),
    status: 'upcoming',
    maxOvers: 90,
    simulated: true,
    teams: [INDIA_TEAM, SA_TEAM],
    toss: 'Day 1 starts 9:30 AM IST',
    statusNote: 'Upcoming simulated Test fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  {
    id: 'aus-eng-t20',
    title: 'Australia vs England — 1st T20I',
    tournament: 'Bilateral T20 Series',
    format: 'T20',
    venue: 'Melbourne Cricket Ground, Melbourne',
    startTime: new Date(Date.now() + HOUR_MS * 148).toISOString(),
    status: 'upcoming',
    maxOvers: 20,
    simulated: true,
    teams: [AUSTRALIA_TEAM, ENG_TEAM],
    toss: 'Toss scheduled 30m prior',
    statusNote: 'Upcoming simulated fixture',
    currentInnings: 1,
    loopId: 1,
    seq: 0,
  },
  // PAST (COMPLETED)
  {
    id: 'ipl-rcb-kkr',
    title: 'Royal Challengers Bengaluru vs Kolkata Knight Riders',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    startTime: new Date(Date.now() - HOUR_MS * 18).toISOString(),
    status: 'completed',
    maxOvers: 20,
    simulated: true,
    teams: [RCB_TEAM, KKR_TEAM],
    toss: 'KKR won the toss and elected to bowl',
    statusNote: 'KKR won by 6 wickets (Simulated result)',
    currentInnings: 2,
    loopId: 1,
    innings1Score: '182/6 (20.0)',
    innings2Score: '186/4 (18.2)',
    seq: 0,
  },
  {
    id: 'ind-aus-2t20',
    title: 'India vs Australia — 2nd T20I',
    tournament: 'Bilateral T20 Series',
    format: 'T20',
    venue: 'Arun Jaitley Stadium, New Delhi',
    startTime: new Date(Date.now() - HOUR_MS * 44).toISOString(),
    status: 'completed',
    maxOvers: 20,
    simulated: true,
    teams: [INDIA_TEAM, AUSTRALIA_TEAM],
    toss: 'India won the toss and elected to bat first',
    statusNote: 'IND won by 15 runs (Simulated result)',
    currentInnings: 2,
    loopId: 1,
    innings1Score: '204/5 (20.0)',
    innings2Score: '189/8 (20.0)',
    seq: 0,
  },
  {
    id: 'ipl-csk-srh',
    title: 'Sunrisers Hyderabad vs Chennai Super Kings',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: 'M. A. Chidambaram Stadium, Chennai',
    startTime: new Date(Date.now() - HOUR_MS * 70).toISOString(),
    status: 'completed',
    maxOvers: 20,
    simulated: true,
    teams: [SRH_TEAM, CSK_TEAM],
    toss: 'CSK won the toss and elected to field',
    statusNote: 'CSK won by 7 wickets (Simulated result)',
    currentInnings: 2,
    loopId: 1,
    innings1Score: '176/7 (20.0)',
    innings2Score: '178/3 (18.4)',
    seq: 0,
  },
  {
    id: 'ind-eng-odi1',
    title: 'England vs India — 1st ODI',
    tournament: 'Champions ODI Series',
    format: 'ODI',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    startTime: new Date(Date.now() - HOUR_MS * 96).toISOString(),
    status: 'completed',
    maxOvers: 50,
    simulated: true,
    teams: [ENG_TEAM, INDIA_TEAM],
    toss: 'England won the toss and elected to bat first',
    statusNote: 'IND won by 6 wickets (Simulated result)',
    currentInnings: 2,
    loopId: 1,
    innings1Score: '287/9 (50.0)',
    innings2Score: '291/4 (46.3)',
    seq: 0,
  },
  {
    id: 'ind-aus-1t20',
    title: 'Australia vs India — 1st T20I',
    tournament: 'Bilateral T20 Series',
    format: 'T20',
    venue: 'IS Bindra Stadium, Mohali',
    startTime: new Date(Date.now() - HOUR_MS * 120).toISOString(),
    status: 'completed',
    maxOvers: 20,
    simulated: true,
    teams: [AUSTRALIA_TEAM, INDIA_TEAM],
    toss: 'India won the toss and elected to bowl first',
    statusNote: 'IND won by 8 wickets (Simulated result)',
    currentInnings: 2,
    loopId: 1,
    innings1Score: '168/9 (20.0)',
    innings2Score: '171/2 (17.1)',
    seq: 0,
  },
];

const DEMO_PLAYER_ROSTER = [
  { id: 'demo-user-1', name: 'Arjun M. (Sample)', team: 'IND', color: '#8B5CF6' },
  { id: 'demo-user-2', name: 'Priya R. (Sample)', team: 'AUS', color: '#34D399' },
  { id: 'demo-user-3', name: 'Vikram S. (Sample)', team: 'MI', color: '#60A5FA' },
  { id: 'demo-user-4', name: 'Ananya D. (Sample)', team: 'CSK', color: '#FBBF24' },
  { id: 'demo-user-5', name: 'Kabir N. (Sample)', team: 'RCB', color: '#F472B6' },
  { id: 'demo-user-6', name: 'Neha T. (Sample)', team: 'KKR', color: '#A78BFA' },
] as const;

function createDemoLeaderboardUsers(): StoredUser[] {
  return DEMO_PLAYER_ROSTER.map((u) => ({
    id: u.id,
    email: `${u.id}@sample.invalid`,
    name: u.name,
    role: 'fan',
    favouriteTeam: u.team,
    avatarColor: u.color,
    createdAt: new Date(Date.now() - HOUR_MS * 48).toISOString(),
    isDemo: true,
    accountType: 'sample',
    passwordHash: '',
  }));
}

interface CounterDoc {
  _id: string;
  seq: number;
  loopId: number;
}

interface PersistedState {
  users: StoredUser[];
  matches: Record<string, MatchSummary>;
  balls: Record<string, BallEvent[]>;
  predictions: PredictionRecord[];
  chat: Record<string, ChatMessage[]>;
  moderationLogs: ModerationLogEntry[];
  inningsSummaries: Record<string, InningsAISummary[]>;
}

const AVATAR_COLORS = ['#8B5CF6', '#34D399', '#60A5FA', '#FBBF24', '#F472B6', '#A78BFA'];

function emptyState(): PersistedState {
  return {
    users: createDemoLeaderboardUsers(),
    matches: {},
    balls: {},
    predictions: [],
    chat: {
      demo: [
        {
          id: 'chat-welcome-1',
          matchId: 'demo',
          userId: 'demo-user-1',
          userName: 'Arjun M. (Sample)',
          userRole: 'fan',
          userAvatarColor: '#8B5CF6',
          text: 'Pitch looks true under lights tonight. Calling 185+ if the top order builds a platform.',
          createdAt: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
          reactions: { '🔥': ['demo-user-2'], '🏏': ['demo-user-3'] },
        },
        {
          id: 'chat-welcome-2',
          matchId: 'demo',
          userId: 'demo-user-2',
          userName: 'Priya R. (Sample)',
          userRole: 'fan',
          userAvatarColor: '#34D399',
          text: 'Locked 6–10 runs for the next over. Curious to see how the bowlers attack the middle overs.',
          createdAt: new Date(Date.now() - 1000 * 60 * 1).toISOString(),
          reactions: { '👍': ['demo-user-1'] },
        },
      ],
    },
    moderationLogs: [],
    inningsSummaries: {},
  };
}

interface FailedWriteEntry {
  label: string;
  op: () => Promise<unknown>;
  attempts: number;
  lastError: string;
  queuedAt: string;
}

class KrikbuzzStore {
  private state: PersistedState = emptyState();
  private saveTimer: NodeJS.Timeout | null = null;
  private mongoClient: MongoClient | null = null;
  private db: Db | null = null;
  private mode: 'mongodb' | 'json' = 'json';
  private initialized = false;
  private pendingOps = new Set<Promise<unknown>>();
  private failedWrites: FailedWriteEntry[] = [];
  private droppedWrites = 0;
  private flushingFailed = false;
  private lastWriteError: string | null = null;
  private durableBallCounts = new Map<string, number>();

  public isMongo(): boolean {
    return this.mode === 'mongodb';
  }

  public getStorageHealth(): {
    mode: 'mongodb' | 'json';
    dbConnected: boolean;
    queuedRetries: number;
    droppedWrites: number;
    lastWriteError: string | null;
  } {
    return {
      mode: this.mode,
      dbConnected: this.mode === 'mongodb' ? Boolean(this.db) : true,
      queuedRetries: this.failedWrites.length,
      droppedWrites: this.droppedWrites,
      lastWriteError: this.lastWriteError,
    };
  }

  public getPersistenceLabel(): string {
    return this.mode === 'mongodb'
      ? 'MongoDB (majority write concern, indexed durable replay)'
      : 'Local JSON + NDJSON ball archive (MONGODB_URI not set)';
  }

  private getArchivePath(matchId: string): string {
    const safeId = matchId.replace(/[^a-zA-Z0-9-_]/g, '_');
    return path.join(BALLS_ARCHIVE_DIR, `${safeId}.ndjson`);
  }

  private appendBallToArchive(ball: BallEvent): void {
    if (this.mode !== 'json') return;
    try {
      if (!fs.existsSync(BALLS_ARCHIVE_DIR)) {
        fs.mkdirSync(BALLS_ARCHIVE_DIR, { recursive: true });
      }
      fs.appendFileSync(this.getArchivePath(ball.matchId), `${JSON.stringify(ball)}\n`, 'utf8');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastWriteError = msg;
      console.error(`[store] Failed to append ball seq=${ball.seq} to durable archive:`, msg);
      throw err;
    }
  }

  private readArchiveBalls(matchId: string, predicate?: (b: BallEvent) => boolean): BallEvent[] {
    const file = this.getArchivePath(matchId);
    if (!fs.existsSync(file)) return [];
    const out: BallEvent[] = [];
    try {
      const content = fs.readFileSync(file, 'utf8');
      for (const line of content.split('\n')) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as BallEvent;
          if (!predicate || predicate(parsed)) {
            out.push(parsed);
          }
        } catch {
          // Skip truncated trailing line if any
        }
      }
    } catch (err) {
      console.error(`[store] Failed reading ball archive for "${matchId}":`, err instanceof Error ? err.message : err);
    }
    return out;
  }

  /**
   * Initializes persistence ONCE before the match simulator starts.
   * - If MONGODB_URI is set: connects to MongoDB, creates unique indexes, loads all collections into memory.
   *   If connection/load fails, throws a clear error so the server stops cleanly.
   * - If MONGODB_URI is NOT set: falls back to local JSON file.
   */
  public async init(): Promise<void> {
    if (this.initialized) return;

    const mongoUri = process.env.MONGODB_URI?.trim();
    if (mongoUri) {
      await this.initMongo(mongoUri);
    } else {
      console.warn('[store] MONGODB_URI not set — using local JSON file fallback (data/krikbuzz-state.json).');
      this.mode = 'json';
      this.state = this.loadJsonState();
    }

    // Ensure baseline matches and normalize loopId / seq for older persisted records
    for (const m of INITIAL_MATCHES) {
      if (!this.state.matches[m.id]) {
        this.state.matches[m.id] = { ...m };
        this.persistMatch(this.state.matches[m.id]);
      }
    }

    for (const [matchId, match] of Object.entries(this.state.matches)) {
      if (!match.loopId || match.loopId < 1) match.loopId = 1;
      if (!this.state.balls[matchId]) this.state.balls[matchId] = [];
      if (!this.state.chat[matchId]) this.state.chat[matchId] = [];
      if (!this.state.inningsSummaries[matchId]) this.state.inningsSummaries[matchId] = [];

      // Prevent stale simulated fixtures from staying permanently "upcoming" long after their scheduled start
      if (match.id !== 'demo' && match.simulated && match.status === 'upcoming') {
        const startMs = new Date(match.startTime).getTime();
        if (Number.isFinite(startMs) && Date.now() - startMs > HOUR_MS * 4) {
          match.status = 'completed';
          match.statusNote = match.statusNote?.includes('result')
            ? match.statusNote
            : 'Completed simulated fixture (date elapsed)';
          this.persistMatch(match);
        }
      }

      // Normalize legacy ball loopId and ensure match.seq never goes backwards
      let maxSeq = match.seq ?? 0;
      let maxLoop = match.loopId;
      for (const b of this.state.balls[matchId]) {
        if (!b.loopId || b.loopId < 1) b.loopId = 1;
        if (b.seq > maxSeq) maxSeq = b.seq;
        if (b.loopId > maxLoop) maxLoop = b.loopId;
      }

      // Reconcile JSON snapshot state with the append-only NDJSON archive (recovers crashes between append & flush)
      if (this.mode === 'json') {
        const archivePath = this.getArchivePath(matchId);
        if (fs.existsSync(archivePath)) {
          const archivedAll = this.readArchiveBalls(matchId);
          if (archivedAll.length > 0) {
            let recovered = 0;
            const knownSeqs = new Set(this.state.balls[matchId].map((b) => b.seq));
            for (const ab of archivedAll) {
              if (!ab.loopId || ab.loopId < 1) ab.loopId = 1;
              if (ab.seq > maxSeq) maxSeq = ab.seq;
              if (ab.loopId > maxLoop) maxLoop = ab.loopId;
              if (!knownSeqs.has(ab.seq) && (ab.seq > (match.seq ?? 0) || ab.loopId >= maxLoop)) {
                this.state.balls[matchId].push(ab);
                knownSeqs.add(ab.seq);
                recovered += 1;
              }
            }
            if (recovered > 0) {
              console.log(`[store] Reconciled ${recovered} ball(s) from NDJSON archive for "${matchId}" (seq=${maxSeq}, loopId=${maxLoop}).`);
            }
            this.durableBallCounts.set(matchId, Math.max(archivedAll.length, this.state.balls[matchId].length));
          }
        } else if (this.state.balls[matchId].length > 0) {
          try {
            if (!fs.existsSync(BALLS_ARCHIVE_DIR)) fs.mkdirSync(BALLS_ARCHIVE_DIR, { recursive: true });
            const sorted = [...this.state.balls[matchId]].sort((a, b) => a.seq - b.seq);
            fs.writeFileSync(
              archivePath,
              `${sorted.map((b) => JSON.stringify(b)).join('\n')}\n`,
              'utf8'
            );
          } catch (err) {
            console.error(`[store] Failed to initialize durable archive for "${matchId}":`, err);
          }
        }
      }

      match.seq = maxSeq;
      match.loopId = maxLoop;

      if (!this.durableBallCounts.has(matchId)) {
        const archiveCount = this.mode === 'json' ? this.readArchiveBalls(matchId).length : 0;
        this.durableBallCounts.set(matchId, Math.max(archiveCount, this.state.balls[matchId].length));
      }
      this.state.balls[matchId] = trimBallCache(
        [...this.state.balls[matchId]].sort((a, b) => a.seq - b.seq),
        match.loopId,
        MEMORY_BALL_CACHE_LIMIT
      );

      for (const s of this.state.inningsSummaries[matchId]) {
        if (!s.loopId || s.loopId < 1) s.loopId = match.loopId;
      }
    }

    for (const p of this.state.predictions) {
      if (p.loopId === undefined || p.loopId === null) {
        p.loopId = p.over < 0 ? 0 : 1;
      }
    }

    this.seedDemoLeaderboardBaseline();
    this.ensureConfiguredAccounts();
    this.initialized = true;
    await this.flush();
  }

  private describeMongoUriIssue(rawUri: string): string {
    const hints: string[] = [];
    if (/[<>]/.test(rawUri)) hints.push('contains < or > placeholders (remove angle brackets around the password)');
    if ((rawUri.match(/@/g) || []).length > 1) hints.push('contains multiple @ characters (URL-encode special characters in the password, e.g. @ -> %40)');
    if (/^\s*['"]|['"]\s*$/.test(rawUri)) hints.push('wrapped in quotes (remove surrounding quotes)');
    try {
      const parsed = new URL(rawUri.replace(/^['"]|['"]$/g, ''));
      const dbPath = parsed.pathname.replace(/^\/+/, '');
      if (!dbPath) hints.push('missing database name in path (add /krikbuzz_live before ?)');
      const authSource = parsed.searchParams.get('authSource');
      if (authSource && authSource !== 'admin') {
        hints.push(`authSource=${authSource} (MongoDB Atlas database users authenticate against authSource=admin)`);
      }
      if (!parsed.password) hints.push('password segment is empty');
    } catch {
      hints.push('URI could not be parsed (check protocol mongodb+srv:// and URL-encode special characters in password)');
    }
    return hints.length > 0 ? ` Hints: ${hints.join('; ')}.` : ' Verify the krikbuzz_app password in Atlas Database Access (URL-encode special characters like @ : / ? # % + &).';
  }

  private async initMongo(uri: string): Promise<void> {
    const normalizedUri = uri.replace(/^(['"])(.*)\1$/, '$2').trim();
    try {
      const client = new MongoClient(normalizedUri, { serverSelectionTimeoutMS: 8000 });
      await client.connect();
      const db = client.db(); // Uses database from URI path (or default)
      await db.command({ ping: 1 });

      // Required unique & replay indexes (including durable loopId replay index)
      await Promise.all([
        db.collection('users').createIndex({ email: 1 }, { unique: true }),
        db.collection('balls').createIndex({ matchId: 1, seq: 1 }, { unique: true }),
        db.collection('balls').createIndex({ matchId: 1, loopId: 1, seq: 1 }),
        db.collection('predictions').createIndex(
          { matchId: 1, userId: 1, loopId: 1, innings: 1, over: 1 },
          { unique: true }
        ),
        db.collection('matches').createIndex({ id: 1 }, { unique: true }),
        db.collection('chat').createIndex({ matchId: 1, createdAt: 1 }),
        db.collection('summaries').createIndex({ matchId: 1, loopId: 1, innings: 1 }, { unique: true }),
      ]);

      const [
        users,
        matches,
        predictions,
        chat,
        moderationLogs,
        summaries,
        counters,
      ] = await Promise.all([
        db.collection<StoredUser>('users').find({}, { projection: { _id: 0 } }).toArray(),
        db.collection<MatchSummary>('matches').find({}, { projection: { _id: 0 } }).toArray(),
        db.collection<PredictionRecord>('predictions').find({}, { projection: { _id: 0 } }).toArray(),
        db.collection<ChatMessage>('chat').find({}, { projection: { _id: 0 } }).sort({ createdAt: 1 }).toArray(),
        db.collection<ModerationLogEntry>('moderationLogs').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(200).toArray(),
        db.collection<InningsAISummary & { matchId: string }>('summaries').find({}, { projection: { _id: 0 } }).toArray(),
        db.collection<CounterDoc>('counters').find({}).toArray(),
      ]);

      const nextState = emptyState();
      if (users.length > 0) {
        nextState.users = users;
      } else {
        for (const u of nextState.users) {
          await db.collection('users').updateOne(
            { email: u.email },
            { $setOnInsert: u },
            { upsert: true, ...MAJORITY_WRITE_CONCERN }
          );
        }
      }

      nextState.matches = {};
      for (const m of matches) {
        nextState.matches[m.id] = m;
      }

      // Restore counters (authoritative monotonic seq + loopId per match)
      for (const c of counters) {
        const matchId = c._id.startsWith('match:') ? c._id.slice(6) : c._id;
        const m = nextState.matches[matchId];
        if (m) {
          m.seq = Math.max(m.seq ?? 0, c.seq ?? 0);
          m.loopId = Math.max(m.loopId ?? 1, c.loopId ?? 1);
        }
      }

      // Load bounded recent cache per match + active loop balls (full history stays durably indexed in MongoDB)
      nextState.balls = {};
      let totalLoadedBalls = 0;
      for (const m of Object.values(nextState.matches)) {
        const activeLoop = m.loopId ?? 1;
        const [recentDesc, activeLoopBalls, totalCount] = await Promise.all([
          db.collection<BallEvent>('balls')
            .find({ matchId: m.id }, { projection: { _id: 0 } })
            .sort({ seq: -1 })
            .limit(MEMORY_BALL_CACHE_LIMIT)
            .toArray(),
          db.collection<BallEvent>('balls')
            .find({ matchId: m.id, loopId: activeLoop }, { projection: { _id: 0 } })
            .sort({ seq: 1 })
            .toArray(),
          db.collection('balls').countDocuments({ matchId: m.id }),
        ]);
        const merged = mergeBallBatch(recentDesc.reverse(), activeLoopBalls);
        nextState.balls[m.id] = trimBallCache(merged, activeLoop, MEMORY_BALL_CACHE_LIMIT);
        this.durableBallCounts.set(m.id, totalCount);
        totalLoadedBalls += nextState.balls[m.id].length;
        if (recentDesc.length > 0) {
          m.seq = Math.max(m.seq ?? 0, recentDesc[0].seq);
        }
      }

      nextState.predictions = predictions;

      nextState.chat = {};
      for (const msg of chat) {
        if (!nextState.chat[msg.matchId]) nextState.chat[msg.matchId] = [];
        nextState.chat[msg.matchId].push(msg);
      }
      if (!nextState.chat.demo || nextState.chat.demo.length === 0) {
        nextState.chat.demo = emptyState().chat.demo;
        for (const msg of nextState.chat.demo) {
          await db.collection('chat').updateOne(
            { id: msg.id },
            { $setOnInsert: msg },
            { upsert: true, ...MAJORITY_WRITE_CONCERN }
          );
        }
      }

      nextState.moderationLogs = moderationLogs;

      nextState.inningsSummaries = {};
      for (const s of summaries) {
        const { matchId, ...rest } = s;
        if (!nextState.inningsSummaries[matchId]) nextState.inningsSummaries[matchId] = [];
        nextState.inningsSummaries[matchId].push(rest);
      }

      this.mongoClient = client;
      this.db = db;
      this.state = nextState;
      this.mode = 'mongodb';
      console.log(`[store] Connected to MongoDB. Loaded ${users.length} users, ${totalLoadedBalls} cached balls (full history indexed), ${predictions.length} predictions.`);
    } catch (err) {
      const baseMsg = err instanceof Error ? err.message : String(err);
      const hint = /auth/i.test(baseMsg) ? this.describeMongoUriIssue(uri) : '';
      throw new Error(`[store] MongoDB connection/load failed: ${baseMsg}${hint}`);
    }
  }

  private loadJsonState(): PersistedState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (parsed && parsed.matches && parsed.balls && Array.isArray(parsed.users)) {
          return {
            users: parsed.users,
            matches: parsed.matches,
            balls: parsed.balls,
            predictions: Array.isArray(parsed.predictions) ? parsed.predictions : [],
            chat: parsed.chat ?? {},
            moderationLogs: Array.isArray(parsed.moderationLogs) ? parsed.moderationLogs : [],
            inningsSummaries: parsed.inningsSummaries ?? {},
          };
        }
      }
    } catch (err) {
      console.warn('[store] Failed to load JSON state, starting fresh:', err);
    }
    return emptyState();
  }

  private async executeWriteWithRetry(label: string, op: () => Promise<unknown>, retries = 2): Promise<void> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await op();
        if (this.failedWrites.length === 0) this.lastWriteError = null;
        return;
      } catch (err) {
        const code = (err as { code?: number })?.code;
        if (code === 11000) throw err; // Duplicate key is semantic, not transient
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 150 * Math.pow(2, attempt)));
        }
      }
    }
    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    this.lastWriteError = `${label}: ${msg}`;
    throw lastErr;
  }

  private trackWrite(label: string, op: () => Promise<unknown>): void {
    const tracked = this.executeWriteWithRetry(label, op, 2)
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[store] Persistent write queued for retry (${label}):`, msg);
        if (this.failedWrites.length >= MAX_FAILED_WRITES) {
          this.droppedWrites += 1;
          const dropped = this.failedWrites.shift();
          console.error(`[store] CRITICAL: Retry queue full (${MAX_FAILED_WRITES}); dropped write "${dropped?.label}". Total dropped=${this.droppedWrites}`);
          this.lastWriteError = `Retry queue overflow — dropped ${this.droppedWrites} write(s); latest=${label}`;
        }
        this.failedWrites.push({
          label,
          op,
          attempts: 1,
          lastError: msg,
          queuedAt: new Date().toISOString(),
        });
      })
      .finally(() => {
        this.pendingOps.delete(tracked);
      });
    this.pendingOps.add(tracked);
  }

  public async flushFailedWrites(): Promise<number> {
    if (!this.db || this.flushingFailed || this.failedWrites.length === 0) return 0;
    this.flushingFailed = true;
    let recovered = 0;
    try {
      const remaining: FailedWriteEntry[] = [];
      const batch = this.failedWrites.splice(0, this.failedWrites.length);
      for (const entry of batch) {
        try {
          await entry.op();
          recovered += 1;
        } catch (err) {
          entry.attempts += 1;
          entry.lastError = err instanceof Error ? err.message : String(err);
          remaining.push(entry);
        }
      }
      this.failedWrites.unshift(...remaining.slice(0, MAX_FAILED_WRITES));
      if (this.failedWrites.length === 0) this.lastWriteError = null;
      return recovered;
    } finally {
      this.flushingFailed = false;
    }
  }

  private persistUser(user: StoredUser): void {
    if (this.db) {
      const db = this.db;
      this.trackWrite(`user:${user.id}`, () =>
        db.collection('users').updateOne({ email: user.email }, { $set: user }, { upsert: true, ...MAJORITY_WRITE_CONCERN })
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistMatch(match: MatchSummary): void {
    if (this.db) {
      const db = this.db;
      const { seq, loopId, ...metaOnly } = match;
      this.trackWrite(`match:${match.id}`, () =>
        db.collection('matches').updateOne(
          { id: match.id },
          {
            $set: metaOnly,
            $max: { seq: seq ?? 0, loopId: loopId ?? 1 },
          },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
      this.trackWrite(`counter:${match.id}`, () =>
        db.collection<CounterDoc>('counters').updateOne(
          { _id: `match:${match.id}` },
          { $max: { seq: seq ?? 0, loopId: loopId ?? 1 } },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistCounter(matchId: string, seq: number, loopId: number): void {
    if (this.db) {
      const db = this.db;
      this.trackWrite(`counter:${matchId}:${seq}`, () =>
        db.collection<CounterDoc>('counters').updateOne(
          { _id: `match:${matchId}` },
          { $max: { seq, loopId } },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
    }
  }

  private persistBallInsert(ball: BallEvent): void {
    if (this.db) {
      const db = this.db;
      const doc = { ...ball };
      this.trackWrite(`ball:${ball.matchId}:${ball.seq}`, () =>
        db.collection('balls').updateOne(
          { matchId: doc.matchId, seq: doc.seq },
          { $setOnInsert: doc },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
    } else {
      this.appendBallToArchive(ball);
      this.scheduleSave();
    }
  }

  private persistBallCommentary(matchId: string, seq: number, commentary: string, source: 'gemini' | 'template'): void {
    if (this.db) {
      const db = this.db;
      this.trackWrite(`commentary:${matchId}:${seq}`, () =>
        db.collection('balls').updateOne(
          { matchId, seq },
          { $set: { commentary, commentarySource: source } },
          MAJORITY_WRITE_CONCERN
        )
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistPrediction(record: PredictionRecord): void {
    if (this.db) {
      const db = this.db;
      const doc = { ...record };
      this.trackWrite(`prediction:${record.id}`, () =>
        db.collection('predictions').updateOne(
          {
            matchId: doc.matchId,
            userId: doc.userId,
            loopId: doc.loopId,
            innings: doc.innings,
            over: doc.over,
          },
          { $set: doc },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistChatMessage(msg: ChatMessage): void {
    if (this.db) {
      const db = this.db;
      const doc = { ...msg };
      this.trackWrite(`chat:${msg.id}`, () =>
        db.collection('chat').updateOne({ id: doc.id }, { $set: doc }, { upsert: true, ...MAJORITY_WRITE_CONCERN })
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistModeration(entry: ModerationLogEntry): void {
    if (this.db) {
      const db = this.db;
      const doc = { ...entry };
      this.trackWrite(`moderation:${entry.id}`, () =>
        db.collection('moderationLogs').updateOne({ id: doc.id }, { $set: doc }, { upsert: true, ...MAJORITY_WRITE_CONCERN })
      );
    } else {
      this.scheduleSave();
    }
  }

  private persistSummary(matchId: string, summary: InningsAISummary): void {
    if (this.db) {
      const db = this.db;
      const doc = { ...summary, matchId };
      this.trackWrite(`summary:${matchId}:${summary.loopId}:${summary.innings}`, () =>
        db.collection('summaries').updateOne(
          { matchId, loopId: summary.loopId, innings: summary.innings },
          { $set: doc },
          { upsert: true, ...MAJORITY_WRITE_CONCERN }
        )
      );
    } else {
      this.scheduleSave();
    }
  }

  private scheduleSave(): void {
    if (this.mode !== 'json') return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.flushSync();
      } catch (err) {
        console.error('[store] Background JSON save failed:', err instanceof Error ? err.message : err);
      }
    }, 350);
  }

  public async flush(): Promise<void> {
    if (this.mode === 'mongodb') {
      if (this.pendingOps.size > 0) {
        await Promise.allSettled([...this.pendingOps]);
      }
      await this.flushFailedWrites();
      return;
    }
    this.flushSync();
  }

  public flushSync(): void {
    if (this.mode !== 'json') return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state), 'utf8');
      fs.renameSync(tmp, DB_FILE);
      if (this.failedWrites.length === 0) {
        this.lastWriteError = null;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastWriteError = msg;
      console.error('[store] Failed to persist JSON state:', msg);
      throw err;
    }
  }

  public async close(): Promise<void> {
    await this.flush();
    if (this.mongoClient) {
      await this.mongoClient.close();
      this.mongoClient = null;
      this.db = null;
    }
  }

  /**
   * Provisions configured accounts from environment variables at startup.
   * Never stores plaintext passwords or logs credential values.
   */
  private ensureConfiguredAccounts(): void {
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD?.trim();
    if (adminEmail && adminPassword) {
      const existing = this.findUserByEmail(adminEmail);
      const hash = hashPassword(adminPassword);
      if (existing) {
        existing.role = 'admin';
        existing.isDemo = false;
        existing.passwordHash = hash;
        this.persistUser(existing);
      } else {
        const admin: StoredUser = {
          id: 'admin-env',
          email: adminEmail,
          name: 'Match Administrator',
          role: 'admin',
          favouriteTeam: 'IND',
          avatarColor: '#C4B5FD',
          createdAt: new Date().toISOString(),
          passwordHash: hash,
        };
        this.state.users.push(admin);
        this.persistUser(admin);
      }
      console.log(`[store] Admin account synced from environment (${adminEmail}).`);
    }

    const fanEmail = process.env.TEST_FAN_EMAIL?.trim().toLowerCase();
    const fanPassword = process.env.TEST_FAN_PASSWORD?.trim();
    if (fanEmail && fanPassword) {
      const existing = this.findUserByEmail(fanEmail);
      const hash = hashPassword(fanPassword);
      if (existing) {
        existing.role = 'fan';
        existing.isDemo = false;
        existing.passwordHash = hash;
        this.persistUser(existing);
      } else {
        const fan: StoredUser = {
          id: 'fan-test-env',
          email: fanEmail,
          name: 'Test Fan',
          role: 'fan',
          favouriteTeam: 'IND',
          avatarColor: '#8B5CF6',
          createdAt: new Date().toISOString(),
          passwordHash: hash,
        };
        this.state.users.push(fan);
        this.persistUser(fan);
      }
      console.log(`[store] Test fan account synced from environment (${fanEmail}).`);
    }
  }

  private seedDemoLeaderboardBaseline(): void {
    // Sync demo roster users (upgrades older fan placeholder names safely without touching real accounts)
    for (const d of DEMO_PLAYER_ROSTER) {
      const existing = this.state.users.find((u) => u.id === d.id);
      if (existing) {
        const changed =
          existing.accountType !== 'sample' ||
          (existing.isDemo && (existing.name !== d.name || existing.favouriteTeam !== d.team || existing.avatarColor !== d.color));
        if (changed) {
          existing.name = d.name;
          existing.favouriteTeam = d.team;
          existing.avatarColor = d.color;
          existing.isDemo = true;
          existing.accountType = 'sample';
          this.persistUser(existing);
        }
      } else {
        const added: StoredUser = {
          id: d.id,
          email: `${d.id}@sample.invalid`,
          name: d.name,
          role: 'fan',
          favouriteTeam: d.team,
          avatarColor: d.color,
          createdAt: new Date(Date.now() - HOUR_MS * 48).toISOString(),
          isDemo: true,
          accountType: 'sample',
          passwordHash: '',
        };
        this.state.users.push(added);
        this.persistUser(added);
      }
    }

    // Update existing seeded prediction display names & colors for demo roster
    for (const p of this.state.predictions) {
      if (!p.userId.startsWith('demo-user-')) continue;
      const roster = DEMO_PLAYER_ROSTER.find((d) => d.id === p.userId);
      if (roster && (p.userName !== roster.name || p.userAvatarColor !== roster.color)) {
        p.userName = roster.name;
        p.userAvatarColor = roster.color;
        this.persistPrediction(p);
      }
    }

    // Update welcome chat author names & replace legacy celebrity-authored copy
    const neutralChatCopy: Record<string, string> = {
      'chat-welcome-1': 'Pitch looks true under lights tonight. Calling 185+ if the top order builds a platform.',
      'chat-welcome-2': 'Locked 6–10 runs for the next over. Curious to see how the bowlers attack the middle overs.',
    };
    for (const msgList of Object.values(this.state.chat)) {
      for (const m of msgList) {
        if (!m.userId.startsWith('demo-user-')) continue;
        const roster = DEMO_PLAYER_ROSTER.find((d) => d.id === m.userId);
        const nextText = neutralChatCopy[m.id];
        const changed =
          (roster && (m.userName !== roster.name || m.userAvatarColor !== roster.color)) ||
          (nextText && m.text !== nextText);
        if (changed) {
          if (roster) {
            m.userName = roster.name;
            m.userAvatarColor = roster.color;
          }
          if (nextText) m.text = nextText;
          this.persistChatMessage(m);
        }
      }
    }

    const baselineResults: Array<{ userId: string; results: Array<{ over: number; bucket: PredictionBucket; actualRuns: number; actualBucket: PredictionBucket; points: number }> }> = [
      {
        userId: 'demo-user-1',
        results: [
          { over: -3, bucket: '6-10', actualRuns: 8, actualBucket: '6-10', points: 10 },
          { over: -2, bucket: '11+', actualRuns: 14, actualBucket: '11+', points: 10 },
          { over: -1, bucket: '6-10', actualRuns: 4, actualBucket: '0-5', points: 3 },
        ],
      },
      {
        userId: 'demo-user-2',
        results: [
          { over: -3, bucket: '6-10', actualRuns: 8, actualBucket: '6-10', points: 10 },
          { over: -2, bucket: '6-10', actualRuns: 14, actualBucket: '11+', points: 3 },
          { over: -1, bucket: '0-5', actualRuns: 4, actualBucket: '0-5', points: 10 },
        ],
      },
      {
        userId: 'demo-user-3',
        results: [
          { over: -3, bucket: '0-5', actualRuns: 8, actualBucket: '6-10', points: 3 },
          { over: -2, bucket: '11+', actualRuns: 14, actualBucket: '11+', points: 10 },
          { over: -1, bucket: '6-10', actualRuns: 4, actualBucket: '0-5', points: 3 },
        ],
      },
      {
        userId: 'demo-user-4',
        results: [
          { over: -3, bucket: '6-10', actualRuns: 8, actualBucket: '6-10', points: 10 },
          { over: -2, bucket: '0-5', actualRuns: 14, actualBucket: '11+', points: 0 },
          { over: -1, bucket: '6-10', actualRuns: 4, actualBucket: '0-5', points: 3 },
        ],
      },
      {
        userId: 'demo-user-5',
        results: [
          { over: -3, bucket: '6-10', actualRuns: 8, actualBucket: '6-10', points: 10 },
          { over: -2, bucket: '0-5', actualRuns: 14, actualBucket: '11+', points: 0 },
          { over: -1, bucket: '11+', actualRuns: 4, actualBucket: '0-5', points: 0 },
        ],
      },
      {
        userId: 'demo-user-6',
        results: [
          { over: -3, bucket: '0-5', actualRuns: 8, actualBucket: '6-10', points: 3 },
          { over: -2, bucket: '6-10', actualRuns: 14, actualBucket: '11+', points: 3 },
          { over: -1, bucket: '6-10', actualRuns: 4, actualBucket: '0-5', points: 3 },
        ],
      },
    ];

    const baseline = baselineResults.map((b) => {
      const roster = DEMO_PLAYER_ROSTER.find((r) => r.id === b.userId)!;
      return { userId: b.userId, name: roster.name, color: roster.color, results: b.results };
    });

    for (const group of baseline) {
      for (const r of group.results) {
        const recId = `seed-${group.userId}-${r.over}`;
        if (this.state.predictions.some((p) => p.id === recId)) continue;
        const rec: PredictionRecord = {
          id: recId,
          matchId: 'demo',
          loopId: 0,
          userId: group.userId,
          userName: group.name,
          userAvatarColor: group.color,
          innings: 1,
          over: r.over,
          bucket: r.bucket,
          createdAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
          status: 'scored',
          actualRuns: r.actualRuns,
          actualBucket: r.actualBucket,
          points: r.points,
          scoredAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
        };
        this.state.predictions.push(rec);
        this.persistPrediction(rec);
      }
    }
  }

  // --- Users ---
  public findUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    return this.state.users.find((u) => u.email === normalized);
  }

  public findUserById(id: string): StoredUser | undefined {
    return this.state.users.find((u) => u.id === id);
  }

  public createFanUser(email: string, name: string, password: string, favouriteTeam = 'IND'): StoredUser {
    const normalized = email.trim().toLowerCase();
    const user: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 12)}`,
      email: normalized,
      name: name.trim(),
      role: 'fan', // Strictly enforce fan role on public signup
      accountType: 'standard', // Public signup can never assign sample/test flags
      isDemo: false,
      isTest: false,
      favouriteTeam,
      avatarColor: AVATAR_COLORS[this.state.users.length % AVATAR_COLORS.length],
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };
    this.state.users.push(user);
    this.persistUser(user);
    if (this.mode === 'json') {
      try {
        this.flushSync();
      } catch (err) {
        const idx = this.state.users.findIndex((u) => u.id === user.id);
        if (idx >= 0) this.state.users.splice(idx, 1);
        throw err;
      }
    }
    return user;
  }

  public updateUserProfile(userId: string, patch: { name?: string; favouriteTeam?: string }): StoredUser | null {
    const user = this.findUserById(userId);
    if (!user) return null;
    if (patch.name?.trim()) user.name = patch.name.trim().slice(0, 60);
    if (patch.favouriteTeam?.trim()) user.favouriteTeam = patch.favouriteTeam.trim().slice(0, 8).toUpperCase();
    this.persistUser(user);
    return user;
  }

  public isSampleAccount(user: StoredUser | undefined, userId?: string): boolean {
    if (user?.isDemo || user?.accountType === 'sample') return true;
    return Boolean(userId && userId.startsWith('demo-user-'));
  }

  public isTestAccount(user: StoredUser | undefined): boolean {
    if (!user) return false;
    return Boolean(user.isTest || user.accountType === 'test');
  }

  public cleanupTestAccounts(dryRun = true): {
    dryRun: boolean;
    backupPath: string | null;
    matchedUsers: Array<{ id: string; email: string; name: string; reason: string }>;
    removedPredictions: number;
    removedChatMessages: number;
  } {
    const matched: Array<{ user: StoredUser; reason: string }> = [];
    for (const u of this.state.users) {
      if (u.role === 'admin' || this.isSampleAccount(u, u.id)) continue;
      if (this.isTestAccount(u)) {
        matched.push({ user: u, reason: 'explicit isTest/accountType=test flag' });
      } else if (KNOWN_TEST_EMAIL_RX.test(u.email)) {
        matched.push({ user: u, reason: 'automated contract-test email pattern' });
      }
    }

    const matchedIds = new Set(matched.map((m) => m.user.id));
    const removedPredictions = this.state.predictions.filter((p) => matchedIds.has(p.userId)).length;
    let removedChatMessages = 0;
    for (const list of Object.values(this.state.chat)) {
      removedChatMessages += list.filter((m) => matchedIds.has(m.userId)).length;
    }

    let backupPath: string | null = null;
    if (!dryRun && matched.length > 0) {
      if (!fs.existsSync(BACKUPS_DIR)) {
        fs.mkdirSync(BACKUPS_DIR, { recursive: true });
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      backupPath = path.join(BACKUPS_DIR, `pre-test-cleanup-${stamp}.json`);
      fs.writeFileSync(backupPath, JSON.stringify(this.state, null, 2), 'utf8');

      this.state.users = this.state.users.filter((u) => !matchedIds.has(u.id));
      this.state.predictions = this.state.predictions.filter((p) => !matchedIds.has(p.userId));
      for (const [mId, list] of Object.entries(this.state.chat)) {
        this.state.chat[mId] = list.filter((m) => !matchedIds.has(m.userId));
      }

      if (this.db) {
        const db = this.db;
        const ids = Array.from(matchedIds);
        this.trackWrite(`cleanup:users:${stamp}`, () =>
          db.collection('users').deleteMany({ id: { $in: ids } }, MAJORITY_WRITE_CONCERN)
        );
        this.trackWrite(`cleanup:predictions:${stamp}`, () =>
          db.collection('predictions').deleteMany({ userId: { $in: ids } }, MAJORITY_WRITE_CONCERN)
        );
        this.trackWrite(`cleanup:chat:${stamp}`, () =>
          db.collection('chat').deleteMany({ userId: { $in: ids } }, MAJORITY_WRITE_CONCERN)
        );
      } else {
        this.flushSync();
      }
    }

    return {
      dryRun,
      backupPath,
      matchedUsers: matched.map((m) => ({
        id: m.user.id,
        email: m.user.email,
        name: m.user.name,
        reason: m.reason,
      })),
      removedPredictions,
      removedChatMessages,
    };
  }

  public countUsers(): number {
    return this.state.users.filter((u) => !this.isSampleAccount(u, u.id) && !this.isTestAccount(u)).length;
  }

  // --- Matches & Balls ---
  public getMatches(): MatchSummary[] {
    return Object.values(this.state.matches);
  }

  public getMatch(matchId: string): MatchSummary | undefined {
    return this.state.matches[matchId];
  }

  public updateMatch(matchId: string, patch: Partial<MatchSummary>): MatchSummary | undefined {
    const m = this.state.matches[matchId];
    if (!m) return undefined;
    Object.assign(m, patch);
    this.persistMatch(m);
    return m;
  }

  public upsertMatch(match: MatchSummary): MatchSummary {
    const cleanId = match.id.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const existing = this.state.matches[cleanId];
    const saved: MatchSummary = {
      ...match,
      id: cleanId,
      loopId: existing ? Math.max(existing.loopId ?? 1, match.loopId ?? 1) : Math.max(1, match.loopId ?? 1),
      seq: existing ? Math.max(existing.seq ?? 0, match.seq ?? 0) : Math.max(0, match.seq ?? 0),
    };
    this.state.matches[cleanId] = saved;
    if (!this.state.balls[cleanId]) this.state.balls[cleanId] = [];
    if (!this.state.chat[cleanId]) this.state.chat[cleanId] = [];
    if (!this.state.inningsSummaries[cleanId]) this.state.inningsSummaries[cleanId] = [];
    this.persistMatch(saved);
    if (this.mode === 'json') this.flushSync();
    return saved;
  }

  public deleteMatch(matchId: string): boolean {
    if (matchId === 'demo') return false;
    if (!this.state.matches[matchId]) return false;
    delete this.state.matches[matchId];
    delete this.state.balls[matchId];
    delete this.state.chat[matchId];
    delete this.state.inningsSummaries[matchId];
    if (this.db) {
      const db = this.db;
      this.trackWrite(`deleteMatch:${matchId}:match`, () => db.collection('matches').deleteOne({ id: matchId }, MAJORITY_WRITE_CONCERN));
      this.trackWrite(`deleteMatch:${matchId}:balls`, () => db.collection('balls').deleteMany({ matchId }, MAJORITY_WRITE_CONCERN));
      this.trackWrite(`deleteMatch:${matchId}:chat`, () => db.collection('chat').deleteMany({ matchId }, MAJORITY_WRITE_CONCERN));
      this.trackWrite(`deleteMatch:${matchId}:summaries`, () => db.collection('summaries').deleteMany({ matchId }, MAJORITY_WRITE_CONCERN));
    } else {
      this.flushSync();
    }
    this.durableBallCounts.delete(matchId);
    return true;
  }

  /** Fast synchronous read from the bounded in-memory cache (latest window + full active loop). */
  public getBalls(matchId: string, since = 0): BallEvent[] {
    const list = this.state.balls[matchId] ?? [];
    if (since <= 0) return [...list].sort((a, b) => a.seq - b.seq);
    return list.filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq);
  }

  /** Returns true when the bounded in-memory cache holds every ball strictly after `since`. */
  public canServeSinceFromMemory(matchId: string, since = 0): boolean {
    const cached = this.state.balls[matchId] ?? [];
    const oldestCachedSeq = cached.length > 0 ? cached[0].seq : 0;
    const totalKnown = this.durableBallCounts.get(matchId) ?? cached.length;
    if (since <= 0) {
      return totalKnown <= cached.length && oldestCachedSeq <= 1;
    }
    return cached.length > 0 && since >= oldestCachedSeq - 1;
  }

  /**
   * Authoritative durable replay query: serves from memory when `since` is within the bounded cache window,
   * otherwise falls back to indexed MongoDB query or the append-only durable NDJSON archive.
   */
  public async queryBallsSince(matchId: string, since = 0): Promise<BallEvent[]> {
    const cached = this.state.balls[matchId] ?? [];
    if (this.canServeSinceFromMemory(matchId, since)) {
      return this.getBalls(matchId, since);
    }

    if (this.db) {
      const filter = since > 0 ? { matchId, seq: { $gt: since } } : { matchId };
      const rows = await this.db
        .collection<BallEvent>('balls')
        .find(filter, { projection: { _id: 0 } })
        .sort({ seq: 1 })
        .toArray();
      return mergeBallBatch(rows, since > 0 ? cached.filter((b) => b.seq > since) : cached);
    }

    // JSON durable NDJSON archive fallback
    const archived = this.readArchiveBalls(matchId, (b) => since <= 0 || b.seq > since);
    return mergeBallBatch(archived, since > 0 ? cached.filter((b) => b.seq > since) : cached);
  }

  public getBallsForLoop(matchId: string, loopId: number): BallEvent[] {
    const list = this.state.balls[matchId] ?? [];
    return list.filter((b) => (b.loopId ?? 1) === loopId).sort((a, b) => a.seq - b.seq);
  }

  public async queryBallsForLoop(matchId: string, loopId: number): Promise<BallEvent[]> {
    const activeLoop = this.state.matches[matchId]?.loopId ?? 1;
    const cached = this.getBallsForLoop(matchId, loopId);
    if (loopId === activeLoop || cached.length > 0) {
      return cached;
    }
    if (this.db) {
      return this.db
        .collection<BallEvent>('balls')
        .find({ matchId, loopId }, { projection: { _id: 0 } })
        .sort({ seq: 1 })
        .toArray();
    }
    return this.readArchiveBalls(matchId, (b) => (b.loopId ?? 1) === loopId).sort((a, b) => a.seq - b.seq);
  }

  public appendBall(ball: BallEvent): void {
    const stamped: BallEvent = ball.generatedAtMs ? ball : { ...ball, generatedAtMs: Date.now() };
    if (!this.state.balls[stamped.matchId]) {
      this.state.balls[stamped.matchId] = [];
    }
    const existing = this.state.balls[stamped.matchId].find((b) => b.seq === stamped.seq);
    if (existing) return; // Idempotency guard

    const match = this.state.matches[stamped.matchId];
    const activeLoop = match?.loopId ?? stamped.loopId ?? 1;

    this.state.balls[stamped.matchId].push(stamped);
    this.state.balls[stamped.matchId] = trimBallCache(
      this.state.balls[stamped.matchId],
      activeLoop,
      MEMORY_BALL_CACHE_LIMIT
    );
    this.durableBallCounts.set(
      stamped.matchId,
      (this.durableBallCounts.get(stamped.matchId) ?? 0) + 1
    );

    this.persistBallInsert(stamped);

    if (match) {
      match.seq = Math.max(match.seq ?? 0, stamped.seq);
      match.currentInnings = stamped.innings;
      this.persistCounter(stamped.matchId, match.seq, match.loopId ?? 1);
      if (this.mode === 'json') {
        this.scheduleSave();
      } else {
        const db = this.db!;
        const seqVal = match.seq;
        const innVal = match.currentInnings;
        this.trackWrite(`match-seq:${stamped.matchId}:${seqVal}`, () =>
          db.collection('matches').updateOne(
            { id: stamped.matchId },
            { $set: { seq: seqVal, currentInnings: innVal } },
            MAJORITY_WRITE_CONCERN
          )
        );
      }
    }

    if (this.db && this.failedWrites.length > 0 && !this.flushingFailed) {
      void this.flushFailedWrites();
    }
  }

  public updateBallCommentary(matchId: string, seq: number, commentary: string, source: 'gemini' | 'template'): BallEvent | null {
    const list = this.state.balls[matchId];
    if (!list) return null;
    const ball = list.find((b) => b.seq === seq);
    if (!ball) return null;
    ball.commentary = commentary;
    ball.commentarySource = source;
    this.persistBallCommentary(matchId, seq, commentary, source);
    return ball;
  }

  /**
   * Starts a fresh match loop WITHOUT resetting `seq`, WITHOUT deleting predictions,
   * and WITHOUT deleting historical ball/summary records from durable storage.
   * Only trims the bounded in-memory cache (retaining the active loop + recent prior balls).
   */
  public resetMatch(matchId: string): MatchSummary | undefined {
    const current = this.state.matches[matchId];
    const template = INITIAL_MATCHES.find((m) => m.id === matchId);
    const preservedSeq = Math.max(
      current?.seq ?? 0,
      ...(this.state.balls[matchId] ?? []).map((b) => b.seq)
    );
    const nextLoopId = (current?.loopId ?? 1) + 1;

    const base = current ?? template;
    if (!base) return undefined;

    const updated: MatchSummary = {
      ...base,
      startTime: new Date().toISOString(),
      seq: preservedSeq,
      loopId: nextLoopId,
      status: 'live',
      currentInnings: 1,
      innings1Score: undefined,
      innings2Score: undefined,
      statusNote: base.toss || 'Live ball-by-ball simulation',
    };
    this.state.matches[matchId] = updated;

    // Trim ONLY the in-memory cache; FULL durable history stays untouched in MongoDB / NDJSON archive!
    this.state.balls[matchId] = trimBallCache(
      this.state.balls[matchId] ?? [],
      nextLoopId,
      MEMORY_BALL_CACHE_LIMIT
    );
    if ((this.state.inningsSummaries[matchId] ?? []).length > 20) {
      this.state.inningsSummaries[matchId] = this.state.inningsSummaries[matchId].slice(-20);
    }

    // Predictions, historical balls, and historical summaries are NEVER deleted on reset!
    this.persistMatch(updated);
    if (this.mode === 'json') {
      this.flushSync();
    }
    return updated;
  }

  public getInningsSummaries(matchId: string, loopId?: number): InningsAISummary[] {
    const list = this.state.inningsSummaries[matchId] ?? [];
    if (loopId === undefined) return list;
    return list.filter((s) => (s.loopId ?? 1) === loopId);
  }

  public saveInningsSummary(matchId: string, summary: InningsAISummary): void {
    if (!this.state.inningsSummaries[matchId]) {
      this.state.inningsSummaries[matchId] = [];
    }
    const idx = this.state.inningsSummaries[matchId].findIndex(
      (s) => (s.loopId ?? 1) === summary.loopId && s.innings === summary.innings
    );
    if (idx >= 0) {
      this.state.inningsSummaries[matchId][idx] = summary;
    } else {
      this.state.inningsSummaries[matchId].push(summary);
    }
    this.persistSummary(matchId, summary);
  }

  // --- Predictions ---
  public findPrediction(
    matchId: string,
    userId: string,
    loopId: number,
    innings: 1 | 2,
    over: number
  ): PredictionRecord | undefined {
    return this.state.predictions.find(
      (p) =>
        p.matchId === matchId &&
        p.userId === userId &&
        (p.loopId ?? 1) === loopId &&
        p.innings === innings &&
        p.over === over
    );
  }

  public createPrediction(record: PredictionRecord): PredictionRecord {
    this.state.predictions.push(record);
    this.persistPrediction(record);
    if (this.mode === 'json') this.flushSync();
    return record;
  }

  /**
   * Reliable prediction persistence: awaits majority-acknowledged MongoDB insert (or atomic JSON flush).
   * Rolls back in-memory state if persistence fails so callers never receive a false 201.
   */
  public async createPredictionAsync(record: PredictionRecord): Promise<PredictionRecord> {
    this.state.predictions.push(record);
    try {
      if (this.db) {
        const db = this.db;
        await this.executeWriteWithRetry(
          `prediction:${record.id}`,
          () => db.collection('predictions').insertOne({ ...record }, MAJORITY_WRITE_CONCERN),
          2
        );
      } else {
        this.flushSync();
      }
      return record;
    } catch (err) {
      const idx = this.state.predictions.findIndex((p) => p.id === record.id);
      if (idx >= 0) this.state.predictions.splice(idx, 1);
      throw err;
    }
  }

  public getUserPredictions(userId: string, matchId?: string): PredictionRecord[] {
    return this.state.predictions
      .filter((p) => p.userId === userId && (!matchId || p.matchId === matchId) && p.over > 0)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getPendingPredictionsForOver(
    matchId: string,
    loopId: number,
    innings: 1 | 2,
    over: number
  ): PredictionRecord[] {
    return this.state.predictions.filter(
      (p) =>
        p.matchId === matchId &&
        (p.loopId ?? 1) === loopId &&
        p.innings === innings &&
        p.over === over &&
        p.status === 'locked'
    );
  }

  public getAllPendingPredictions(matchId?: string): PredictionRecord[] {
    return this.state.predictions.filter(
      (p) => (!matchId || p.matchId === matchId) && p.status === 'locked' && p.over > 0
    );
  }

  public scorePrediction(id: string, actualRuns: number, actualBucket: PredictionBucket, points: number): PredictionRecord | null {
    const rec = this.state.predictions.find((p) => p.id === id);
    if (!rec || rec.status === 'scored') return null; // Prevent duplicate rewards
    rec.status = 'scored';
    rec.actualRuns = actualRuns;
    rec.actualBucket = actualBucket;
    rec.points = points;
    rec.scoredAt = new Date().toISOString();
    this.persistPrediction(rec);
    if (this.mode === 'json') this.flushSync();
    return rec;
  }

  public getTotalPredictions(): number {
    return this.state.predictions.filter((p) => p.over > 0).length;
  }

  private buildLeaderboardEntries(
    matchId: string,
    filter: (user: StoredUser | undefined, userId: string) => boolean
  ): LeaderboardEntry[] {
    const map = new Map<string, Omit<LeaderboardEntry, 'rank' | 'accuracy'>>();
    for (const p of this.state.predictions) {
      if (p.matchId !== matchId || p.status !== 'scored') continue;
      const user = this.findUserById(p.userId);
      if (!filter(user, p.userId)) continue;
      let entry = map.get(p.userId);
      if (!entry) {
        const isSample = this.isSampleAccount(user, p.userId);
        const isTest = this.isTestAccount(user);
        entry = {
          userId: p.userId,
          name: user?.name || p.userName,
          avatarColor: user?.avatarColor || p.userAvatarColor,
          totalPoints: 0,
          correctPredictions: 0,
          adjacentPredictions: 0,
          totalPredictions: 0,
          isDemo: isSample,
          isTest,
          accountType: isSample ? 'sample' : isTest ? 'test' : 'standard',
        };
        map.set(p.userId, entry);
      }
      entry.totalPoints += p.points ?? 0;
      entry.totalPredictions += 1;
      if (p.points === 10) entry.correctPredictions += 1;
      if (p.points === 3) entry.adjacentPredictions += 1;
    }

    const sorted = Array.from(map.values())
      .map((e) => ({
        ...e,
        accuracy: e.totalPredictions > 0 ? Math.round((e.correctPredictions / e.totalPredictions) * 100) : 0,
      }))
      .sort((a, b) => b.totalPoints - a.totalPoints || b.accuracy - a.accuracy || a.name.localeCompare(b.name));

    return sorted.map((e, i) => ({ ...e, rank: i + 1 }));
  }

  /** Competitive fan prediction leaderboard — strictly excludes sample and test accounts. */
  public getLeaderboard(matchId: string, opts?: { includeSample?: boolean; includeTest?: boolean }): LeaderboardEntry[] {
    const includeSample = Boolean(opts?.includeSample);
    const includeTest = Boolean(opts?.includeTest);
    return this.buildLeaderboardEntries(matchId, (user, userId) => {
      if (!includeSample && this.isSampleAccount(user, userId)) return false;
      if (!includeTest && this.isTestAccount(user)) return false;
      return true;
    });
  }

  /** Clearly separated illustrative sample preview standings. */
  public getSampleLeaderboard(matchId: string): LeaderboardEntry[] {
    return this.buildLeaderboardEntries(matchId, (user, userId) => this.isSampleAccount(user, userId));
  }

  // --- Chat & Moderation ---
  public getChatMessages(matchId: string, limit = 100): ChatMessage[] {
    const list = this.state.chat[matchId] ?? [];
    return list.slice(-limit);
  }

  public appendChatMessage(msg: ChatMessage): void {
    if (!this.state.chat[msg.matchId]) {
      this.state.chat[msg.matchId] = [];
    }
    this.state.chat[msg.matchId].push(msg);
    if (this.state.chat[msg.matchId].length > 250) {
      this.state.chat[msg.matchId] = this.state.chat[msg.matchId].slice(-250);
    }
    this.persistChatMessage(msg);
  }

  public toggleReaction(matchId: string, messageId: string, emoji: string, userId: string): ChatMessage | null {
    const list = this.state.chat[matchId] ?? [];
    const msg = list.find((m) => m.id === messageId);
    if (!msg) return null;
    if (!msg.reactions[emoji]) msg.reactions[emoji] = [];
    const idx = msg.reactions[emoji].indexOf(userId);
    if (idx >= 0) {
      msg.reactions[emoji].splice(idx, 1);
      if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
    } else {
      msg.reactions[emoji].push(userId);
    }
    this.persistChatMessage(msg);
    return msg;
  }

  public logModeration(entry: ModerationLogEntry): void {
    this.state.moderationLogs.unshift(entry);
    if (this.state.moderationLogs.length > 200) {
      this.state.moderationLogs = this.state.moderationLogs.slice(0, 200);
    }
    this.persistModeration(entry);
  }

  public getModerationLogs(): ModerationLogEntry[] {
    return this.state.moderationLogs;
  }

  public updateModerationStatus(id: string, status: 'reviewed' | 'dismissed'): ModerationLogEntry | null {
    const item = this.state.moderationLogs.find((m) => m.id === id);
    if (!item) return null;
    item.status = status;
    this.persistModeration(item);
    return item;
  }

  public countChatMessages(): number {
    return Object.values(this.state.chat).reduce((acc, list) => acc + list.length, 0);
  }

  public countAllBalls(): number {
    let total = 0;
    for (const [matchId, list] of Object.entries(this.state.balls)) {
      total += Math.max(list.length, this.durableBallCounts.get(matchId) ?? 0);
    }
    return total;
  }
}

export const store = new KrikbuzzStore();
