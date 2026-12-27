import crypto from 'node:crypto';
import type {
  BallEvent,
  DeliveryOutcome,
  ExtraType,
  InningsAISummary,
  MatchSnapshot,
} from '../src/shared/types.ts';
import {
  buildMatchSnapshot,
  buildTemplateCommentary,
  computeInningsScorecard,
  evaluatePredictionPoints,
  formatOvers,
} from '../src/shared/cricket.ts';
import { store } from './store.ts';
import { generateBatchBallCommentary, generateInningsHighlights, isAIRateLimited } from './ai.ts';

export interface SimulatorCallbacks {
  hasConnectedFans: (matchId: string) => boolean;
  onBall: (ball: BallEvent) => void;
  onCommentaryUpdate: (matchId: string, seq: number, loopId: number, commentary: string, source: 'gemini' | 'template') => void;
  onOverScored: (matchId: string, loopId: number, innings: 1 | 2, over: number, actualRuns: number) => void;
  onInningsSummary: (matchId: string, summary: InningsAISummary) => void;
  onMatchState: (matchId: string, running: boolean, intervalMs: number) => void;
  onMatchReset: (matchId: string, snapshot: MatchSnapshot) => void;
}

const SHOT_DETAILS: Record<string, string[]> = {
  FOUR: [
    'timed drive through the covers',
    'crisp pull past square leg',
    'flick off the pads to fine leg',
    'punch down the ground',
    'late cut past backward point',
    'driven firmly past mid-off',
  ],
  SIX: [
    'lofted cleanly over long-on',
    'dispatched into the mid-wicket stands',
    'picked up effortlessly over square leg',
    'launched straight down the ground',
  ],
  SINGLE: [
    'worked into the gap',
    'guided gently to third man',
    'tapped to mid-off for a quick single',
    'pushed through mid-on to rotate strike',
    'nudged off the hip behind square',
  ],
  DOUBLE: [
    'placed neatly into deep cover',
    'turned cleanly behind square for two',
    'driven wide of long-off, good running',
  ],
  DOT: [
    'defended solidly with a straight bat',
    'played firmly back to the bowler',
    'beaten outside off on a good length',
    'blocked cleanly into the off side',
    'tucked straight to square leg, no run',
  ],
};

const DISMISSALS = ['caught', 'bowled', 'lbw', 'run out'];
const COMMENTARY_BATCH_SIZE = 5;
const COMMENTARY_FLUSH_MS = 15_000;
const COMMENTARY_MIN_INTERVAL_MS = 60_000;

export class MatchSimulator {
  private readonly matchId: string;
  private readonly callbacks: SimulatorCallbacks;
  private intervalMs = 2500;
  private running = true;
  private timer: NodeJS.Timeout | null = null;
  private restartTimeout: NodeJS.Timeout | null = null;
  private commentaryQueue: BallEvent[] = [];
  private commentaryTimer: NodeJS.Timeout | null = null;
  private commentaryInFlight = false;
  private lastCommentaryCallMs = 0;

  constructor(matchId: string, callbacks: SimulatorCallbacks) {
    this.matchId = matchId;
    this.callbacks = callbacks;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getIntervalMs(): number {
    return this.intervalMs;
  }

  public setIntervalMs(ms: number): void {
    this.intervalMs = Math.max(1000, Math.min(3000, Math.round(ms)));
    if (this.running) {
      this.restartLoop();
    }
    this.callbacks.onMatchState(this.matchId, this.running, this.intervalMs);
  }

  public init(): void {
    // Score any finished overs that were pending before a restart
    this.scoreUnscoredFinishedOvers();

    const match = store.getMatch(this.matchId);
    const currentLoop = match?.loopId ?? 1;
    const existingLoopBalls = store.getBallsForLoop(this.matchId, currentLoop);
    if (existingLoopBalls.length === 0) {
      // Seed 14 opening balls silently so the match centre opens alive
      for (let i = 0; i < 14; i++) {
        this.generateNextBall(false);
      }
    }
    this.start();
  }

  /**
   * Startup & pre-reset recovery sweep: scores any locked predictions whose over has already completed
   * or whose innings/loop finished.
   */
  public scoreUnscoredFinishedOvers(): number {
    const match = store.getMatch(this.matchId);
    if (!match) return 0;
    const pending = store.getAllPendingPredictions(this.matchId);
    if (pending.length === 0) return 0;

    let scoredCount = 0;
    const byLoop = new Map<number, typeof pending>();
    for (const pred of pending) {
      const l = pred.loopId ?? 1;
      if (!byLoop.has(l)) byLoop.set(l, []);
      byLoop.get(l)!.push(pred);
    }

    for (const [loopId, preds] of byLoop.entries()) {
      const loopBalls = store.getBallsForLoop(this.matchId, loopId);
      if (loopBalls.length === 0) continue;

      const inn1 = computeInningsScorecard(1, match.teams[0], match.teams[1], loopBalls, match.maxOvers, null, loopId);
      const inn2 = computeInningsScorecard(2, match.teams[1], match.teams[0], loopBalls, match.maxOvers, inn1.runs + 1, loopId);

      for (const pred of preds) {
        const card = pred.innings === 1 ? inn1 : inn2;
        const ovSummary = card.overSummaries.find((o) => o.displayOver === pred.over);
        const shouldScore = Boolean(ovSummary && (ovSummary.isComplete || card.isComplete));
        if (shouldScore && ovSummary) {
          const evalRes = evaluatePredictionPoints(pred.bucket, ovSummary.runs);
          const updated = store.scorePrediction(pred.id, ovSummary.runs, evalRes.actualBucket, evalRes.points);
          if (updated) scoredCount += 1;
        }
      }
    }

    if (scoredCount > 0) {
      console.log(`[simulator] Recovery sweep scored ${scoredCount} pending prediction(s) for "${this.matchId}".`);
    }
    return scoredCount;
  }

  public start(): void {
    this.running = true;
    this.restartLoop();
    this.callbacks.onMatchState(this.matchId, true, this.intervalMs);
  }

  public pause(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
    this.callbacks.onMatchState(this.matchId, false, this.intervalMs);
  }

  public resume(): void {
    this.start();
  }

  public reset(): void {
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
    // Score any finished overs from the ending loop BEFORE incrementing loopId
    const scoredBeforeReset = this.scoreUnscoredFinishedOvers();

    // Clear queued commentary from the old loop
    this.commentaryQueue = [];
    if (this.commentaryTimer) {
      clearTimeout(this.commentaryTimer);
      this.commentaryTimer = null;
    }

    const updatedMatch = store.resetMatch(this.matchId);
    if (!updatedMatch) return;

    // ZERO silent deliveries on reset: every generated delivery is persisted & broadcast live!
    const snapshot = this.getSnapshot();
    this.callbacks.onMatchReset(this.matchId, snapshot);
    if (scoredBeforeReset > 0) {
      this.callbacks.onOverScored(this.matchId, updatedMatch.loopId - 1, 2, 0, 0);
    }
    if (this.running) {
      this.restartLoop();
    }
  }

  public step(): BallEvent | null {
    return this.generateNextBall(true);
  }

  public getSnapshot(): MatchSnapshot {
    const match = store.getMatch(this.matchId)!;
    const currentLoopId = match.loopId ?? 1;
    const balls = store.getBallsForLoop(this.matchId, currentLoopId);
    const summaries = store.getInningsSummaries(this.matchId, currentLoopId);
    return buildMatchSnapshot(match, balls, summaries, this.running, this.intervalMs);
  }

  private restartLoop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (!this.running) return;
      this.generateNextBall(true);
    }, this.intervalMs);
  }

  private pickBowler(bowlers: string[], overIndex: number, prevOverBowler: string | null): string {
    const candidate = bowlers[overIndex % bowlers.length];
    if (candidate === prevOverBowler && bowlers.length > 1) {
      return bowlers[(overIndex + 1) % bowlers.length];
    }
    return candidate;
  }

  /**
   * Context-aware realistic T20 outcome distribution:
   * - Considers innings phase (powerplay / middle / death), wickets remaining,
   *   chase required run rate pressure, and previous delivery outcome.
   * - Naturally produces varied overs without artificial consecutive-boundary or
   *   consecutive-wicket clusters, while still allowing them to genuinely occur.
   */
  private rollDelivery(ctx: {
    overIndex: number;
    maxOvers: number;
    wickets: number;
    innings: 1 | 2;
    requiredRunRate: number | null;
    prevBallWasWicket: boolean;
    prevBallWasBoundary: boolean;
    ballsSinceLastBigEvent: number;
    ballsSinceLastWicket: number;
    ballsSinceLastSix: number;
  }): {
    outcome: DeliveryOutcome;
    runsBatter: number;
    runsExtra: number;
    extraType: ExtraType;
    isLegal: boolean;
    isWicket: boolean;
    dismissalKind?: string;
    shotDetail?: string;
  } {
    const isPowerplay = ctx.overIndex < Math.min(6, Math.ceil(ctx.maxOvers * 0.3));
    const isDeath = ctx.overIndex >= Math.max(0, ctx.maxOvers - 5);

    // Balanced T20 pacing (~7.2 RPO, ~1 big event per ~22-26s) so 4s, 6s, and wickets feel earned without spamming
    let wDot = isPowerplay ? 34 : isDeath ? 24 : 30;
    let wSingle = isPowerplay ? 36 : isDeath ? 35 : 42;
    let wDouble = isPowerplay ? 12 : isDeath ? 14 : 13;
    let wTriple = 0.8;
    let wFour = isPowerplay ? 9.5 : isDeath ? 9.2 : 6.8;
    let wSix = isPowerplay ? 2.4 : isDeath ? 4.6 : 2.3;
    let wWicket = isPowerplay ? 3.2 : isDeath ? 4.2 : 2.8;
    let wWide = isDeath ? 2.8 : 2.0;
    let wNoBall = isDeath ? 0.7 : 0.4;
    let wBye = 0.7;
    let wLegBye = 1.4;

    // Gentle chase pressure adjustment (avoid turning high-RRR chases into non-stop boundary spam)
    if (ctx.innings === 2 && ctx.requiredRunRate !== null) {
      if (ctx.requiredRunRate >= 11.5) {
        wDot -= 2.5;
        wSingle -= 1.5;
        wFour += 1.6;
        wSix += 1.2;
        wWicket += 0.7;
      } else if (ctx.requiredRunRate <= 6.5) {
        wSingle += 4;
        wSix -= 0.7;
        wWicket -= 0.6;
      }
    }

    // Wickets in hand / tailender realism
    if (ctx.wickets >= 8) {
      wDot += 12;
      wFour -= 3.5;
      wSix -= 1.4;
      wWicket += 1.2;
    } else if (ctx.wickets >= 6) {
      wDot += 4;
      wSingle += 3;
      wFour -= 1.4;
      wSix -= 0.6;
    }

    // Natural tempo pacing after big events so 4, 6, and wicket don't constantly fire back-to-back
    if (ctx.ballsSinceLastBigEvent <= 1) {
      wDot += 12;
      wSingle += 8;
      wFour *= 0.28;
      wSix *= 0.22;
      wWicket *= 0.25;
    } else if (ctx.ballsSinceLastBigEvent === 2) {
      wDot += 6;
      wSingle += 4;
      wFour *= 0.55;
      wSix *= 0.45;
      wWicket *= 0.55;
    }

    // Settling after a wicket & spacing out sixes for dramatic pacing
    if (ctx.prevBallWasWicket) {
      wWicket *= 0.25;
      wFour *= 0.45;
      wSix *= 0.3;
    } else if (ctx.ballsSinceLastWicket < 10) {
      wWicket *= 0.65;
    }
    if (ctx.ballsSinceLastSix < 8) {
      wSix *= 0.55;
    }
    if (ctx.prevBallWasBoundary) {
      wFour *= 0.45;
    }

    const weights: Array<{ key: DeliveryOutcome; w: number }> = [
      { key: 'DOT', w: Math.max(10, wDot) },
      { key: 'SINGLE', w: Math.max(14, wSingle) },
      { key: 'DOUBLE', w: Math.max(4, wDouble) },
      { key: 'TRIPLE', w: Math.max(0.2, wTriple) },
      { key: 'FOUR', w: Math.max(0.5, wFour) },
      { key: 'SIX', w: Math.max(0.2, wSix) },
      { key: 'WICKET', w: Math.max(0.3, wWicket) },
      { key: 'WIDE', w: Math.max(1.0, wWide) },
      { key: 'NO_BALL', w: Math.max(0.2, wNoBall) },
      { key: 'BYE', w: Math.max(0.2, wBye) },
      { key: 'LEG_BYE', w: Math.max(0.4, wLegBye) },
    ];

    const total = weights.reduce((s, item) => s + item.w, 0);
    let r = Math.random() * total;
    let picked: DeliveryOutcome = 'SINGLE';
    for (const item of weights) {
      r -= item.w;
      if (r <= 0) {
        picked = item.key;
        break;
      }
    }

    switch (picked) {
      case 'DOT':
        return {
          outcome: 'DOT',
          runsBatter: 0,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: false,
          shotDetail: SHOT_DETAILS.DOT[Math.floor(Math.random() * SHOT_DETAILS.DOT.length)],
        };
      case 'SINGLE':
        return {
          outcome: 'SINGLE',
          runsBatter: 1,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: false,
          shotDetail: SHOT_DETAILS.SINGLE[Math.floor(Math.random() * SHOT_DETAILS.SINGLE.length)],
        };
      case 'DOUBLE':
        return {
          outcome: 'DOUBLE',
          runsBatter: 2,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: false,
          shotDetail: SHOT_DETAILS.DOUBLE[Math.floor(Math.random() * SHOT_DETAILS.DOUBLE.length)],
        };
      case 'TRIPLE':
        return { outcome: 'TRIPLE', runsBatter: 3, runsExtra: 0, extraType: 'NONE', isLegal: true, isWicket: false };
      case 'FOUR':
        return {
          outcome: 'FOUR',
          runsBatter: 4,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: false,
          shotDetail: SHOT_DETAILS.FOUR[Math.floor(Math.random() * SHOT_DETAILS.FOUR.length)],
        };
      case 'SIX':
        return {
          outcome: 'SIX',
          runsBatter: 6,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: false,
          shotDetail: SHOT_DETAILS.SIX[Math.floor(Math.random() * SHOT_DETAILS.SIX.length)],
        };
      case 'WICKET': {
        const dismissalKind = DISMISSALS[Math.floor(Math.random() * DISMISSALS.length)];
        return {
          outcome: 'WICKET',
          runsBatter: 0,
          runsExtra: 0,
          extraType: 'NONE',
          isLegal: true,
          isWicket: true,
          dismissalKind,
        };
      }
      case 'WIDE':
        return { outcome: 'WIDE', runsBatter: 0, runsExtra: 1, extraType: 'WIDE', isLegal: false, isWicket: false };
      case 'NO_BALL':
        return {
          outcome: 'NO_BALL',
          runsBatter: Math.random() < 0.35 ? 1 : 0,
          runsExtra: 1,
          extraType: 'NO_BALL',
          isLegal: false,
          isWicket: false,
        };
      case 'BYE': {
        const extraRuns = Math.random() < 0.8 ? 1 : 2;
        return { outcome: 'BYE', runsBatter: 0, runsExtra: extraRuns, extraType: 'BYE', isLegal: true, isWicket: false };
      }
      case 'LEG_BYE':
      default: {
        const extraRuns = Math.random() < 0.82 ? 1 : 2;
        return { outcome: 'LEG_BYE', runsBatter: 0, runsExtra: extraRuns, extraType: 'LEG_BYE', isLegal: true, isWicket: false };
      }
    }
  }

  private enqueueCommentary(ball: BallEvent): void {
    // Only spend Gemini quota when at least one fan is connected and not in 429 backoff
    if (!this.callbacks.hasConnectedFans(this.matchId) || isAIRateLimited()) {
      return;
    }
    this.commentaryQueue.push(ball);
    if (this.commentaryQueue.length > COMMENTARY_BATCH_SIZE) {
      this.commentaryQueue = this.commentaryQueue.slice(-COMMENTARY_BATCH_SIZE);
    }
    const elapsed = Date.now() - this.lastCommentaryCallMs;
    const waitMs = elapsed >= COMMENTARY_MIN_INTERVAL_MS
      ? COMMENTARY_FLUSH_MS
      : COMMENTARY_MIN_INTERVAL_MS - elapsed;
    if (!this.commentaryTimer && !this.commentaryInFlight) {
      this.commentaryTimer = setTimeout(() => {
        this.commentaryTimer = null;
        void this.flushCommentaryQueue();
      }, Math.max(1000, waitMs));
    }
  }

  private async flushCommentaryQueue(): Promise<void> {
    if (this.commentaryInFlight || this.commentaryQueue.length === 0) return;
    if (!this.callbacks.hasConnectedFans(this.matchId) || isAIRateLimited()) {
      this.commentaryQueue = [];
      return;
    }
    if (Date.now() - this.lastCommentaryCallMs < COMMENTARY_MIN_INTERVAL_MS) {
      if (!this.commentaryTimer) {
        const remaining = COMMENTARY_MIN_INTERVAL_MS - (Date.now() - this.lastCommentaryCallMs);
        this.commentaryTimer = setTimeout(() => {
          this.commentaryTimer = null;
          void this.flushCommentaryQueue();
        }, Math.max(1000, remaining));
      }
      return;
    }

    this.commentaryInFlight = true;
    this.lastCommentaryCallMs = Date.now();
    const batch = this.commentaryQueue.splice(0, COMMENTARY_BATCH_SIZE);
    try {
      const results = await generateBatchBallCommentary(batch);
      const currentLoopId = store.getMatch(this.matchId)?.loopId ?? 1;
      for (const r of results) {
        const orig = batch.find((b) => b.seq === r.seq);
        if (!orig) continue;
        if (r.source === 'gemini' && orig.loopId === currentLoopId) {
          store.updateBallCommentary(this.matchId, r.seq, r.text, 'gemini');
          this.callbacks.onCommentaryUpdate(this.matchId, r.seq, orig.loopId, r.text, 'gemini');
        }
      }
    } finally {
      this.commentaryInFlight = false;
    }
  }

  private generateNextBall(emitLive: boolean, fromAutoRestart = false): BallEvent | null {
    const match = store.getMatch(this.matchId);
    if (!match) return null;

    const currentLoopId = match.loopId ?? 1;
    const loopBalls = store.getBallsForLoop(this.matchId, currentLoopId);
    const innings1 = computeInningsScorecard(1, match.teams[0], match.teams[1], loopBalls, match.maxOvers, null, currentLoopId);
    const innings2Started = match.currentInnings === 2 || innings1.isComplete || loopBalls.some((b) => b.innings === 2);

    let activeInningsNum: 1 | 2 = innings2Started ? 2 : 1;
    let target: number | null = innings2Started ? innings1.runs + 1 : null;
    let card = innings2Started
      ? computeInningsScorecard(2, match.teams[1], match.teams[0], loopBalls, match.maxOvers, target, currentLoopId)
      : innings1;

    // If match finished, restart immediately into next loopId with zero 12s silence gap (seq NEVER resets)
    if (activeInningsNum === 2 && card.isComplete) {
      if (fromAutoRestart) return null;
      this.reset();
      return this.generateNextBall(emitLive, true);
    }

    // Transition from innings 1 to innings 2 seamlessly
    if (activeInningsNum === 1 && card.isComplete) {
      activeInningsNum = 2;
      target = innings1.runs + 1;
      store.updateMatch(this.matchId, { currentInnings: 2 });
      card = computeInningsScorecard(2, match.teams[1], match.teams[0], loopBalls, match.maxOvers, target, currentLoopId);
    }

    const battingTeam = activeInningsNum === 1 ? match.teams[0] : match.teams[1];
    const bowlingTeam = activeInningsNum === 1 ? match.teams[1] : match.teams[0];

    const prevBallsInInnings = loopBalls.filter((b) => b.innings === activeInningsNum);
    const overIndex = Math.floor(card.legalBalls / 6);
    const legalInThisOver = card.legalBalls % 6;
    const prevOverBall = [...prevBallsInInnings].reverse().find((b) => b.over === overIndex - 1);
    const currentOverBall = [...prevBallsInInnings].reverse().find((b) => b.over === overIndex);

    const bowler = currentOverBall
      ? currentOverBall.bowler
      : this.pickBowler(bowlingTeam.bowlers, overIndex, prevOverBall?.bowler ?? null);

    const striker = card.currentStriker || battingTeam.players[0];
    const nonStriker = card.currentNonStriker || battingTeam.players[1];

    const lastBallInInnings = prevBallsInInnings[prevBallsInInnings.length - 1] ?? null;
    const distanceFromEnd = (predicate: (b: BallEvent) => boolean): number => {
      for (let i = prevBallsInInnings.length - 1; i >= 0; i--) {
        if (predicate(prevBallsInInnings[i])) {
          return prevBallsInInnings.length - i;
        }
      }
      return 99;
    };
    const ballsSinceLastBigEvent = distanceFromEnd(
      (b) => b.isWicket || b.isBoundaryFour || b.isBoundarySix
    );
    const ballsSinceLastWicket = distanceFromEnd((b) => b.isWicket);
    const ballsSinceLastSix = distanceFromEnd((b) => b.isBoundarySix);

    const ballsRemaining = Math.max(1, match.maxOvers * 6 - card.legalBalls);
    const rrr =
      activeInningsNum === 2 && target !== null
        ? ((target - card.runs) * 6) / ballsRemaining
        : null;

    const roll = this.rollDelivery({
      overIndex,
      maxOvers: match.maxOvers,
      wickets: card.wickets,
      innings: activeInningsNum,
      requiredRunRate: rrr,
      prevBallWasWicket: Boolean(lastBallInInnings?.isWicket),
      prevBallWasBoundary: Boolean(lastBallInInnings && (lastBallInInnings.isBoundaryFour || lastBallInInnings.isBoundarySix)),
      ballsSinceLastBigEvent,
      ballsSinceLastWicket,
      ballsSinceLastSix,
    });
    const totalRuns = roll.runsBatter + roll.runsExtra;
    const newLegalTotal = card.legalBalls + (roll.isLegal ? 1 : 0);
    const newScoreRuns = card.runs + totalRuns;
    const newScoreWickets = card.wickets + (roll.isWicket ? 1 : 0);

    // Strictly monotonic per-match seq across ALL loops (never resets)
    const allRetainedBalls = store.getBalls(this.matchId);
    const lastRetainedSeq = allRetainedBalls.length > 0 ? allRetainedBalls[allRetainedBalls.length - 1].seq : 0;
    const nextSeq = Math.max(match.seq ?? 0, lastRetainedSeq) + 1;

    const ballInOver = roll.isLegal ? legalInThisOver + 1 : legalInThisOver;
    const overLabel =
      roll.extraType === 'WIDE'
        ? `${overIndex}.${legalInThisOver} wd`
        : roll.extraType === 'NO_BALL'
          ? `${overIndex}.${legalInThisOver} nb`
          : roll.extraType === 'BYE'
            ? `${overIndex}.${ballInOver} b`
            : roll.extraType === 'LEG_BYE'
              ? `${overIndex}.${ballInOver} lb`
              : `${overIndex}.${ballInOver}`;

    const nowMs = Date.now();
    const baseBall: Omit<BallEvent, 'commentary' | 'commentarySource'> = {
      id: `ball-${this.matchId}-${nextSeq}-${crypto.randomBytes(2).toString('hex')}`,
      matchId: this.matchId,
      loopId: currentLoopId,
      seq: nextSeq,
      innings: activeInningsNum,
      over: overIndex,
      ballInOver,
      overLabel,
      timestamp: new Date(nowMs).toISOString(),
      generatedAtMs: nowMs,
      battingTeamId: battingTeam.id,
      bowlingTeamId: bowlingTeam.id,
      batter: striker,
      nonStriker,
      bowler,
      runsBatter: roll.runsBatter,
      runsExtra: roll.runsExtra,
      totalRuns,
      extraType: roll.extraType,
      isLegal: roll.isLegal,
      isBoundaryFour: roll.runsBatter === 4,
      isBoundarySix: roll.runsBatter === 6,
      isWicket: roll.isWicket,
      dismissalKind: roll.dismissalKind,
      dismissedBatter: roll.isWicket ? striker : undefined,
      outcome: roll.outcome,
      scoreRuns: newScoreRuns,
      scoreWickets: newScoreWickets,
      legalBallsTotal: newLegalTotal,
      oversTotal: formatOvers(newLegalTotal),
      shotDetail: roll.shotDetail,
    };

    const ball: BallEvent = {
      ...baseBall,
      commentary: buildTemplateCommentary(baseBall),
      commentarySource: 'template',
    };

    store.appendBall(ball);

    // Check over completion & evaluate predictions atomically for this loop
    const overCompleted = roll.isLegal && newLegalTotal % 6 === 0;
    const updatedLoopBalls = store.getBallsForLoop(this.matchId, currentLoopId);
    const updatedCard = computeInningsScorecard(
      activeInningsNum,
      battingTeam,
      bowlingTeam,
      updatedLoopBalls,
      match.maxOvers,
      target,
      currentLoopId
    );

    if (overCompleted || updatedCard.isComplete) {
      const displayOver = overIndex + 1;
      const overSummary = updatedCard.overSummaries.find((o) => o.over === overIndex);
      if (overSummary && emitLive) {
        const pending = store.getPendingPredictionsForOver(this.matchId, currentLoopId, activeInningsNum, displayOver);
        if (pending.length > 0) {
          for (const pred of pending) {
            const evalRes = evaluatePredictionPoints(pred.bucket, overSummary.runs);
            store.scorePrediction(pred.id, overSummary.runs, evalRes.actualBucket, evalRes.points);
          }
          this.callbacks.onOverScored(this.matchId, currentLoopId, activeInningsNum, displayOver, overSummary.runs);
        }
      }
    }

    // Trigger AI innings summary when an innings finishes (validated against scorecard facts)
    if (updatedCard.isComplete && emitLive) {
      void generateInningsHighlights(updatedCard, currentLoopId).then((summary) => {
        store.saveInningsSummary(this.matchId, summary);
        this.callbacks.onInningsSummary(this.matchId, summary);
      });
    }

    if (emitLive) {
      // Broadcast immediately — NEVER wait on AI!
      this.callbacks.onBall(ball);
      // Batch AI commentary only when fans are connected & not rate-limited
      this.enqueueCommentary(ball);
    }

    return ball;
  }
}
