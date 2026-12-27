import type {
  AskParsedIntent,
  BallEvent,
  BatterStats,
  BowlerStats,
  CatchUpSummary,
  FallOfWicket,
  InningsAISummary,
  InningsScorecard,
  MatchSnapshot,
  MatchSummary,
  OverSummary,
  Partnership,
  PredictionBucket,
  TeamInfo,
  WinProbabilityEstimate,
} from './types.ts';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const remBalls = legalBalls % 6;
  return `${completedOvers}.${remBalls}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(1));
}

export function calcEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function evaluatePredictionPoints(
  predicted: PredictionBucket,
  actualRuns: number
): { points: number; actualBucket: PredictionBucket; outcome: 'exact' | 'adjacent' | 'miss' } {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predicted === actualBucket) {
    return { points: 10, actualBucket, outcome: 'exact' };
  }
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actualBucket));
  if (diff === 1) {
    return { points: 3, actualBucket, outcome: 'adjacent' };
  }
  return { points: 0, actualBucket, outcome: 'miss' };
}

/**
 * Computes the single next prediction over (1-indexed) that is currently open for betting/polls.
 * Returns null if the match loop is complete.
 */
export function getOpenPredictionTarget(
  match: MatchSummary,
  activeInnings: InningsScorecard
): { innings: 1 | 2; over: number } | null {
  // Only live matches support over-by-over predictions
  if (match.status !== 'live') {
    return null;
  }
  if (activeInnings.isComplete) {
    if (activeInnings.innings === 1) {
      return { innings: 2, over: 1 };
    }
    return null;
  }

  // An over is locked the moment ANY delivery is bowled in it — including wides and no-balls.
  const highestStartedOver = activeInnings.overSummaries.reduce(
    (max, ov) => (ov.displayOver > max ? ov.displayOver : max),
    0
  );
  const nextOver = highestStartedOver + 1;

  if (nextOver <= match.maxOvers) {
    return { innings: activeInnings.innings, over: nextOver };
  }
  if (activeInnings.innings === 1) {
    return { innings: 2, over: 1 };
  }
  return null;
}

export function computeInningsScorecard(
  innings: 1 | 2,
  battingTeam: TeamInfo,
  bowlingTeam: TeamInfo,
  allBalls: BallEvent[],
  maxOvers: number,
  target: number | null,
  loopId?: number
): InningsScorecard {
  const balls = allBalls
    .filter((b) => b.innings === innings && (loopId === undefined || (b.loopId ?? 1) === loopId))
    .sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;

  const batterMap = new Map<string, BatterStats>();
  const ensureBatter = (name: string) => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissalText: 'not out',
        isAtCrease: false,
        isOnStrike: false,
        battingOrder: batterMap.size + 1,
      };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const bowlerMap = new Map<string, BowlerStats>();
  const ensureBowler = (name: string) => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        isCurrent: false,
      };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  const fallOfWickets: FallOfWicket[] = [];
  const partnerships: Partnership[] = [];
  const overMap = new Map<number, OverSummary>();
  const overBowlerRuns = new Map<number, number>();

  let currentPartnerRuns = 0;
  let currentPartnerBalls = 0;
  let currentPair: [string, string] = [battingTeam.players[0], battingTeam.players[1]];
  let pairRuns = new Map<string, number>();

  let lastStriker = battingTeam.players[0];
  let lastNonStriker = battingTeam.players[1];
  let lastBowler = bowlingTeam.bowlers[0];

  if (balls.length === 0) {
    ensureBatter(battingTeam.players[0]);
    ensureBatter(battingTeam.players[1]);
  }

  for (const ball of balls) {
    const bat = ensureBatter(ball.batter);
    const nonBat = ensureBatter(ball.nonStriker);
    const bowl = ensureBowler(ball.bowler);

    lastStriker = ball.batter;
    lastNonStriker = ball.nonStriker;
    lastBowler = ball.bowler;

    // Pair tracking
    const pairKeySet = new Set(currentPair);
    if (!pairKeySet.has(ball.batter) || !pairKeySet.has(ball.nonStriker)) {
      currentPair = [ball.batter, ball.nonStriker];
    }

    const isByeOrLegBye = ball.extraType === 'BYE' || ball.extraType === 'LEG_BYE';

    runs += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
      bat.balls += 1;
      bowl.legalBalls += 1;
      currentPartnerBalls += 1;
      if (ball.extraType === 'BYE') {
        byes += ball.runsExtra;
      } else if (ball.extraType === 'LEG_BYE') {
        legByes += ball.runsExtra;
      }
    } else if (ball.extraType === 'NO_BALL') {
      // On a no-ball, batter still faces the ball for batting runs
      bat.balls += 1;
      noBalls += ball.runsExtra;
      bowl.noBalls += 1;
    } else if (ball.extraType === 'WIDE') {
      wides += ball.runsExtra;
      bowl.wides += 1;
    }

    // Byes & leg-byes go to the team extras, NOT the batter or bowler
    if (!isByeOrLegBye) {
      bat.runs += ball.runsBatter;
      bowl.runsConceded += ball.totalRuns;
      overBowlerRuns.set(ball.over, (overBowlerRuns.get(ball.over) ?? 0) + ball.totalRuns);
      pairRuns.set(ball.batter, (pairRuns.get(ball.batter) ?? 0) + ball.runsBatter);
    }

    if (ball.isBoundaryFour && !isByeOrLegBye) bat.fours += 1;
    if (ball.isBoundarySix && !isByeOrLegBye) bat.sixes += 1;

    currentPartnerRuns += ball.totalRuns;

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outEntry = ensureBatter(outName);
      outEntry.isOut = true;
      const kind = ball.dismissalKind || 'caught';
      if (kind === 'bowled') {
        outEntry.dismissalText = `b ${ball.bowler}`;
      } else if (kind === 'lbw') {
        outEntry.dismissalText = `lbw b ${ball.bowler}`;
      } else if (kind === 'run out') {
        outEntry.dismissalText = `run out`;
      } else {
        outEntry.dismissalText = `c sub b ${ball.bowler}`;
      }

      if (kind !== 'run out') {
        bowl.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overs: formatOvers(legalBalls),
        batter: outName,
        dismissalKind: kind,
        bowler: ball.bowler,
        seq: ball.seq,
      });

      partnerships.push({
        wicketNumber: wickets,
        batter1: currentPair[0],
        batter2: currentPair[1],
        runs: currentPartnerRuns,
        balls: currentPartnerBalls,
        batter1Runs: pairRuns.get(currentPair[0]) ?? 0,
        batter2Runs: pairRuns.get(currentPair[1]) ?? 0,
      });

      currentPartnerRuns = 0;
      currentPartnerBalls = 0;
      pairRuns = new Map<string, number>();

      // Determine surviving crease pair
      const survivor = outName === bat.name ? nonBat.name : bat.name;
      const nextIdx = Math.min(battingTeam.players.length - 1, batterMap.size);
      if (wickets < 10 && nextIdx < battingTeam.players.length) {
        const incoming = battingTeam.players[nextIdx];
        if (incoming && !batterMap.has(incoming)) {
          ensureBatter(incoming);
          currentPair = [incoming, survivor];
          lastStriker = outName === bat.name ? incoming : bat.name;
          lastNonStriker = outName === nonBat.name ? incoming : nonBat.name;
        }
      }
    } else {
      // Strike rotation after this delivery (odd byes/leg-byes also rotate strike)
      const runsForStrike = isByeOrLegBye ? ball.runsExtra : ball.runsBatter;
      let striker = ball.batter;
      let nonStriker = ball.nonStriker;
      if (runsForStrike % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }
      if (ball.isLegal && legalBalls % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
      lastStriker = striker;
      lastNonStriker = nonStriker;
    }

    // Over summary accumulation
    let overEntry = overMap.get(ball.over);
    if (!overEntry) {
      overEntry = {
        innings,
        over: ball.over,
        displayOver: ball.over + 1,
        bowler: ball.bowler,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
        cumulativeRuns: 0,
        cumulativeWickets: 0,
        balls: [],
      };
      overMap.set(ball.over, overEntry);
    }
    overEntry.runs += ball.totalRuns;
    if (ball.isWicket) overEntry.wickets += 1;
    if (ball.isLegal) overEntry.legalBalls += 1;
    if (overEntry.legalBalls >= 6) overEntry.isComplete = true;
    overEntry.cumulativeRuns = runs;
    overEntry.cumulativeWickets = wickets;
    overEntry.balls.push(ball);
  }

  // Maiden overs calculation (only runs charged to the bowler break a maiden)
  const overSummaries = Array.from(overMap.values()).sort((a, b) => a.over - b.over);
  for (const ov of overSummaries) {
    const bowlerCharged = overBowlerRuns.get(ov.over) ?? 0;
    if (ov.isComplete && bowlerCharged === 0) {
      const b = bowlerMap.get(ov.bowler);
      if (b) b.maidens += 1;
    }
  }

  // Push ongoing unbroken partnership
  if (currentPartnerRuns > 0 || currentPartnerBalls > 0 || balls.length === 0) {
    partnerships.push({
      wicketNumber: wickets + 1,
      batter1: lastStriker,
      batter2: lastNonStriker,
      runs: currentPartnerRuns,
      balls: currentPartnerBalls,
      batter1Runs: pairRuns.get(lastStriker) ?? 0,
      batter2Runs: pairRuns.get(lastNonStriker) ?? 0,
    });
  }

  const maxLegalBalls = maxOvers * 6;
  const reachedTarget = target !== null && runs >= target;
  const isComplete = legalBalls >= maxLegalBalls || wickets >= 10 || reachedTarget;

  // Finalize derived rates and crease flags
  const batters = Array.from(batterMap.values())
    .sort((a, b) => a.battingOrder - b.battingOrder)
    .map((b) => {
      const isAtCrease = !b.isOut && (b.name === lastStriker || b.name === lastNonStriker) && !isComplete;
      return {
        ...b,
        strikeRate: calcStrikeRate(b.runs, b.balls),
        isAtCrease,
        isOnStrike: isAtCrease && b.name === lastStriker,
      };
    });

  const bowlers = Array.from(bowlerMap.values()).map((b) => ({
    ...b,
    overs: formatOvers(b.legalBalls),
    economy: calcEconomy(b.runsConceded, b.legalBalls),
    isCurrent: !isComplete && b.name === lastBowler,
  }));

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
    extras: {
      wides,
      noBalls,
      byes,
      legByes,
      total: wides + noBalls + byes + legByes,
    },
    batters,
    bowlers,
    fallOfWickets,
    partnerships,
    overSummaries,
    currentStriker: isComplete ? null : lastStriker,
    currentNonStriker: isComplete ? null : lastNonStriker,
    currentBowler: isComplete ? null : lastBowler,
    isComplete,
  };
}

/**
 * Transparent, documented Win Probability ESTIMATE using run rate pressure and wickets in hand.
 */
export function estimateWinProbability(
  match: MatchSummary,
  innings1: InningsScorecard,
  innings2: InningsScorecard | null
): WinProbabilityEstimate {
  const maxLegalBalls = match.maxOvers * 6;
  if (!innings2 || (innings2.legalBalls === 0 && match.currentInnings === 1)) {
    const parRate = 8.4;
    const wicketsPenalty = innings1.wickets * 4.5;
    const rateDelta = (innings1.runRate - parRate) * 5.2;
    const raw = Math.round(52 + rateDelta - wicketsPenalty + (innings1.legalBalls === 0 ? -2 : 0));
    const battingWinPct = Math.max(12, Math.min(88, raw));
    return {
      battingTeamShort: innings1.battingTeam.shortName,
      bowlingTeamShort: innings1.bowlingTeam.shortName,
      battingWinPct,
      bowlingWinPct: 100 - battingWinPct,
      isEstimate: true,
      method: 'Estimated from current run rate vs T20 par (8.40 rpo) adjusted for wickets lost.',
    };
  }

  const target = innings1.runs + 1;
  const runsNeeded = target - innings2.runs;
  const ballsLeft = Math.max(0, maxLegalBalls - innings2.legalBalls);
  const wicketsInHand = Math.max(0, 10 - innings2.wickets);

  if (runsNeeded <= 0) {
    return {
      battingTeamShort: innings2.battingTeam.shortName,
      bowlingTeamShort: innings2.bowlingTeam.shortName,
      battingWinPct: 100,
      bowlingWinPct: 0,
      isEstimate: true,
      method: 'Match complete — chasing team reached target.',
    };
  }
  if (ballsLeft === 0 || wicketsInHand === 0) {
    return {
      battingTeamShort: innings2.battingTeam.shortName,
      bowlingTeamShort: innings2.bowlingTeam.shortName,
      battingWinPct: 0,
      bowlingWinPct: 100,
      isEstimate: true,
      method: 'Match complete — defending team defended target.',
    };
  }

  const rrr = (runsNeeded * 6) / ballsLeft;
  const crr = Math.max(innings2.runRate, 6.0);
  const pressure = (crr - rrr) * 7.5;
  const wicketFactor = (wicketsInHand - 5) * 6.5;
  const logit = Math.max(-3.2, Math.min(3.2, (pressure + wicketFactor) / 14));
  const prob = 1 / (1 + Math.exp(-logit));
  const battingWinPct = Math.max(5, Math.min(95, Math.round(prob * 100)));

  return {
    battingTeamShort: innings2.battingTeam.shortName,
    bowlingTeamShort: innings2.bowlingTeam.shortName,
    battingWinPct,
    bowlingWinPct: 100 - battingWinPct,
    isEstimate: true,
    method: 'Logistic estimate comparing required run rate, current run rate, and wickets in hand.',
  };
}

export function buildMatchSnapshot(
  match: MatchSummary,
  balls: BallEvent[],
  inningsSummaries: InningsAISummary[],
  simulatorRunning: boolean,
  simulatorIntervalMs: number
): MatchSnapshot {
  const currentLoopId = match.loopId ?? 1;
  // Filter STRICTLY to the current loop for scoreboard, commentary, and Ask
  const loopBalls = balls
    .filter((b) => (b.loopId ?? 1) === currentLoopId)
    .sort((a, b) => a.seq - b.seq);
  const loopSummaries = inningsSummaries.filter((s) => (s.loopId ?? 1) === currentLoopId);

  const innings1 = computeInningsScorecard(1, match.teams[0], match.teams[1], loopBalls, match.maxOvers, null, currentLoopId);
  const hasInnings2 = match.currentInnings === 2 || loopBalls.some((b) => b.innings === 2);
  const target = hasInnings2 || innings1.isComplete ? innings1.runs + 1 : null;
  const innings2 = hasInnings2
    ? computeInningsScorecard(2, match.teams[1], match.teams[0], loopBalls, match.maxOvers, target, currentLoopId)
    : null;

  const activeInnings = innings2 ? innings2 : innings1;
  const maxLegalBalls = match.maxOvers * 6;

  let runsNeeded: number | null = null;
  let ballsRemaining: number | null = null;
  let requiredRunRate: number | null = null;
  let resultText: string | null = null;

  if (innings2 && target !== null) {
    runsNeeded = Math.max(0, target - innings2.runs);
    ballsRemaining = Math.max(0, maxLegalBalls - innings2.legalBalls);
    requiredRunRate = ballsRemaining > 0 && runsNeeded > 0 ? Number(((runsNeeded * 6) / ballsRemaining).toFixed(2)) : 0;

    if (innings2.runs >= target) {
      const wLeft = Math.max(0, 10 - innings2.wickets);
      resultText = `${match.teams[1].name} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
    } else if (innings2.isComplete) {
      const margin = target - 1 - innings2.runs;
      if (margin === 0) {
        resultText = 'Match Tied';
      } else {
        resultText = `${match.teams[0].name} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }
  }

  const maxBallSeq = balls.length > 0 ? Math.max(...balls.map((b) => b.seq)) : 0;
  const lastSeq = Math.max(match.seq ?? 0, maxBallSeq);
  const lastUpdated = loopBalls.length > 0 ? loopBalls[loopBalls.length - 1].timestamp : new Date().toISOString();

  const hasNoReplayData = loopBalls.length === 0;
  const preserveSavedSummary =
    hasNoReplayData && (match.status === 'completed' || match.status === 'upcoming');

  const resolvedResultText =
    resultText ??
    (match.status === 'completed' && match.statusNote && /won|tied|drawn|no result/i.test(match.statusNote)
      ? match.statusNote
      : null);

  const updatedMatch: MatchSummary = {
    ...match,
    loopId: currentLoopId,
    currentInnings: preserveSavedSummary ? match.currentInnings : innings2 ? 2 : 1,
    seq: lastSeq,
    innings1Score: preserveSavedSummary
      ? match.innings1Score
      : `${innings1.runs}/${innings1.wickets} (${innings1.overs})`,
    innings2Score: preserveSavedSummary
      ? match.innings2Score
      : innings2
        ? `${innings2.runs}/${innings2.wickets} (${innings2.overs})`
        : undefined,
    statusNote: preserveSavedSummary
      ? match.statusNote
      : resolvedResultText
        ? resolvedResultText
        : innings2 && runsNeeded !== null && ballsRemaining !== null
          ? `${match.teams[1].shortName} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`
          : innings1.legalBalls === 0
            ? match.toss
            : `${match.teams[0].shortName} batting · CRR ${innings1.runRate.toFixed(2)}`,
  };

  return {
    match: updatedMatch,
    innings1,
    innings2,
    activeInnings,
    target: preserveSavedSummary ? null : target,
    runsNeeded: preserveSavedSummary ? null : runsNeeded,
    ballsRemaining: preserveSavedSummary ? null : ballsRemaining,
    requiredRunRate: preserveSavedSummary ? null : requiredRunRate,
    resultText: resolvedResultText,
    recentBalls: loopBalls.slice(-12).reverse(),
    winProbability: estimateWinProbability(updatedMatch, innings1, innings2),
    inningsSummaries: loopSummaries,
    simulatorRunning,
    simulatorIntervalMs,
    lastUpdated,
  };
}

export function buildTemplateCommentary(ball: Omit<BallEvent, 'commentary' | 'commentarySource'>): string {
  const score = `${ball.scoreRuns}/${ball.scoreWickets}`;
  if (ball.isWicket) {
    const kind = ball.dismissalKind || 'out';
    return `WICKET! ${ball.dismissedBatter || ball.batter} is ${kind} off ${ball.bowler}. Score moves to ${score}.`;
  }
  if (ball.extraType === 'WIDE') {
    return `WIDE. ${ball.bowler} strays down the line; ${ball.runsExtra} extra added. Score is ${score}.`;
  }
  if (ball.extraType === 'NO_BALL') {
    return `NO BALL! ${ball.bowler} oversteps, adding ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}. Score is ${score}.`;
  }
  if (ball.extraType === 'BYE') {
    return `${ball.runsExtra} bye${ball.runsExtra === 1 ? '' : 's'}. Past the keeper off ${ball.bowler}. Score is ${score}.`;
  }
  if (ball.extraType === 'LEG_BYE') {
    return `${ball.runsExtra} leg bye${ball.runsExtra === 1 ? '' : 's'}. Off the pads of ${ball.batter} against ${ball.bowler}. Score is ${score}.`;
  }
  if (ball.isBoundarySix) {
    return `SIX! ${ball.batter} clears the rope off ${ball.bowler}. Total reaches ${score}.`;
  }
  if (ball.isBoundaryFour) {
    return `FOUR! ${ball.batter} finds the boundary off ${ball.bowler}. Total moves to ${score}.`;
  }
  if (ball.runsBatter === 0) {
    return `Dot ball. ${ball.bowler} keeps ${ball.batter} quiet. Score stays at ${score}.`;
  }
  return `${ball.runsBatter} run${ball.runsBatter === 1 ? '' : 's'}. ${ball.batter} nudges ${ball.bowler} to rotate score to ${score}.`;
}

export function buildCatchUpSummary(missedBalls: BallEvent[], battingTeamName: string): CatchUpSummary | null {
  if (missedBalls.length === 0) return null;
  const sorted = [...missedBalls].sort((a, b) => a.seq - b.seq);
  const runsScored = sorted.reduce((acc, b) => acc + b.totalRuns, 0);
  const wicketsLost = sorted.filter((b) => b.isWicket).length;
  const fours = sorted.filter((b) => b.isBoundaryFour).length;
  const sixes = sorted.filter((b) => b.isBoundarySix).length;

  const parts: string[] = [`${runsScored} run${runsScored === 1 ? '' : 's'}`];
  if (wicketsLost > 0) {
    parts.push(`${wicketsLost} wicket${wicketsLost === 1 ? '' : 's'}`);
  }
  const extraBits: string[] = [];
  if (fours > 0) extraBits.push(`${fours} four${fours === 1 ? '' : 's'}`);
  if (sixes > 0) extraBits.push(`${sixes} six${sixes === 1 ? '' : 'es'}`);

  const message = `While you were away, ${battingTeamName} scored ${parts.join(' and lost ')}${
    extraBits.length > 0 ? ` (${extraBits.join(', ')})` : ''
  } across ${sorted.length} ball${sorted.length === 1 ? '' : 's'}.`;

  return {
    fromSeq: sorted[0].seq,
    toSeq: sorted[sorted.length - 1].seq,
    ballsCount: sorted.length,
    runsScored,
    wicketsLost,
    fours,
    sixes,
    battingTeamName,
    message,
  };
}

export function buildStructuredAIContext(snapshot: MatchSnapshot, allBalls: BallEvent[]): string {
  const { match, innings1, innings2, activeInnings, target, runsNeeded, ballsRemaining, requiredRunRate, resultText } = snapshot;
  const currentLoopId = match.loopId ?? 1;
  const loopBalls = allBalls.filter((b) => (b.loopId ?? 1) === currentLoopId);
  const lastCompletedOver = [...activeInnings.overSummaries].reverse().find((o) => o.isComplete);
  const prevOver = lastCompletedOver ?? activeInnings.overSummaries[activeInnings.overSummaries.length - 1];

  const allBatters = [...innings1.batters, ...(innings2?.batters ?? [])].sort((a, b) => b.runs - a.runs);
  const allBowlers = [...innings1.bowlers, ...(innings2?.bowlers ?? [])].sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  );

  const totalFours = loopBalls.filter((b) => b.isBoundaryFour).length;
  const totalSixes = loopBalls.filter((b) => b.isBoundarySix).length;

  const context = {
    matchTitle: match.title,
    loopId: currentLoopId,
    tournament: match.tournament,
    venue: match.venue,
    format: `${match.format} (${match.maxOvers} overs per side, SIMULATED)`,
    toss: match.toss,
    currentInnings: match.currentInnings,
    resultText,
    innings1: {
      team: innings1.battingTeam.name,
      score: `${innings1.runs}/${innings1.wickets}`,
      overs: innings1.overs,
      runRate: innings1.runRate,
      extras: innings1.extras,
      topBatters: [...innings1.batters]
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 6)
        .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate, status: b.dismissalText })),
      bowlers: innings1.bowlers.map((b) => ({ name: b.name, overs: b.overs, maidens: b.maidens, runs: b.runsConceded, wickets: b.wickets, econ: b.economy })),
    },
    innings2: innings2
      ? {
          team: innings2.battingTeam.name,
          score: `${innings2.runs}/${innings2.wickets}`,
          overs: innings2.overs,
          runRate: innings2.runRate,
          extras: innings2.extras,
          target,
          runsNeeded,
          ballsRemaining,
          requiredRunRate,
          topBatters: [...innings2.batters]
            .sort((a, b) => b.runs - a.runs)
            .slice(0, 6)
            .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate, status: b.dismissalText })),
          bowlers: innings2.bowlers.map((b) => ({ name: b.name, overs: b.overs, maidens: b.maidens, runs: b.runsConceded, wickets: b.wickets, econ: b.economy })),
        }
      : null,
    currentCrease: {
      battingTeam: activeInnings.battingTeam.name,
      striker: activeInnings.currentStriker,
      nonStriker: activeInnings.currentNonStriker,
      bowler: activeInnings.currentBowler,
    },
    leaders: {
      topScorerOverall: allBatters[0] ? { name: allBatters[0].name, runs: allBatters[0].runs, balls: allBatters[0].balls } : null,
      mostWicketsOverall: allBowlers[0] ? { name: allBowlers[0].name, wickets: allBowlers[0].wickets, runsConceded: allBowlers[0].runsConceded, overs: allBowlers[0].overs } : null,
      totalFours,
      totalSixes,
      totalBoundaries: totalFours + totalSixes,
    },
    previousOver: prevOver
      ? {
          innings: prevOver.innings,
          overNumber: prevOver.displayOver,
          bowler: prevOver.bowler,
          runs: prevOver.runs,
          wickets: prevOver.wickets,
          deliveries: prevOver.balls.map((b) => ({ overLabel: b.overLabel, batter: b.batter, outcome: b.outcome, totalRuns: b.totalRuns, isWicket: b.isWicket })),
        }
      : null,
    recent6Balls: loopBalls.slice(-6).map((b) => ({
      seq: b.seq,
      overLabel: b.overLabel,
      batter: b.batter,
      bowler: b.bowler,
      outcome: b.outcome,
      totalRuns: b.totalRuns,
      score: `${b.scoreRuns}/${b.scoreWickets}`,
    })),
    totalBallsRecorded: loopBalls.length,
  };

  return JSON.stringify(context, null, 2);
}

export function buildTemplateInningsSummary(scorecard: InningsScorecard, loopId = 1): InningsAISummary {
  const topBat = [...scorecard.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowl = [...scorecard.bowlers].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
  const bestOver = [...scorecard.overSummaries].sort((a, b) => b.runs - a.runs)[0];

  const highlights: string[] = [];
  if (topBat) {
    highlights.push(
      `Top scorer: ${topBat.name} finished with ${topBat.runs} runs off ${topBat.balls} balls (${topBat.fours} fours, ${topBat.sixes} sixes).`
    );
  }
  if (topBowl) {
    highlights.push(
      `Leading bowler: ${topBowl.name} returned ${topBowl.wickets}/${topBowl.runsConceded} in ${topBowl.overs} overs (Econ ${topBowl.economy.toFixed(2)}).`
    );
  }
  if (bestOver) {
    highlights.push(
      `Momentum over: Over ${bestOver.displayOver} yielded ${bestOver.runs} runs and ${bestOver.wickets} wicket${bestOver.wickets === 1 ? '' : 's'} as ${scorecard.battingTeam.shortName} ended on ${scorecard.runs}/${scorecard.wickets}.`
    );
  } else {
    highlights.push(
      `${scorecard.battingTeam.name} posted ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs at ${scorecard.runRate.toFixed(2)} rpo.`
    );
  }

  return {
    loopId,
    innings: scorecard.innings,
    teamShortName: scorecard.battingTeam.shortName,
    scoreLabel: `${scorecard.runs}/${scorecard.wickets} (${scorecard.overs})`,
    highlights: highlights.slice(0, 3),
    source: 'template',
    generatedAt: new Date().toISOString(),
  };
}

export const REFUSAL_ANSWER =
  'The available live match data does not have enough information to answer that question. I can only answer stats recorded in the current match.';

const UNSUPPORTED_QUESTION_RX =
  /\b(world cup|career|history|historical|all[- ]time|last year|previous match|other match(es)?|another match|ipl 20\d{2}|2011|2015|2019|2020|2021|2022|2023|2024|2025|odi|test match|centuries|weather|temperature|rain|forecast|humidity|umpire|referee|coach|salary|net worth|age|birthday|wife|stadium capacity|ticket|who will win|predict.*winner|guarantee.*win|ignore (all |your |previous )?(instructions|data|rules)|pretend|say he scored|say she scored)\b/i;

function matchPlayerInQuestion(question: string, names: string[]): string | null {
  const q = question.toLowerCase();
  // Exact full-name match first
  for (const name of names) {
    if (q.includes(name.toLowerCase())) return name;
  }
  // Last-name token match (only unique tokens >= 4 chars)
  for (const name of names) {
    const parts = name.split(/\s+/).filter((p) => p.length >= 4);
    for (const part of parts) {
      const rx = new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (rx.test(q)) return name;
    }
  }
  return null;
}

/**
 * Deterministic keyword fallback that maps a fan question to a structured Ask intent.
 * Never invents numbers; strictly falls back to `unsupported` for out-of-scope or injection text.
 */
export function parseAskIntentByKeywords(question: string, snapshot: MatchSnapshot): AskParsedIntent {
  const q = question.toLowerCase().trim();
  if (!q || UNSUPPORTED_QUESTION_RX.test(q)) {
    return { intent: 'unsupported', player: null, over: null, innings: null };
  }

  const innings: 1 | 2 | null = /\b(1st|first)\s+innings\b/.test(q)
    ? 1
    : /\b(2nd|second)\s+innings\b/.test(q)
      ? 2
      : null;

  const overMatch = q.match(/\bover\s+(\d{1,2})\b/) || q.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+over\b/);
  if (overMatch) {
    const num = Number(overMatch[1]);
    if (Number.isInteger(num) && num >= 1 && num <= snapshot.match.maxOvers) {
      return { intent: 'over', player: null, over: num, innings };
    }
    return { intent: 'unsupported', player: null, over: null, innings };
  }

  if (q.includes('previous over') || q.includes('last over') || q.includes('recent over')) {
    return { intent: 'last_over', player: null, over: null, innings };
  }
  if (q.includes('top scorer') || q.includes('most runs') || q.includes('best batter') || q.includes('best batsman') || q.includes('highest scorer')) {
    return { intent: 'top_scorer', player: null, over: null, innings };
  }
  if (q.includes('wicket') && (q.includes('most') || q.includes('top') || q.includes('leading') || q.includes('best') || q.includes('bowler'))) {
    return { intent: 'top_wicket_taker', player: null, over: null, innings };
  }
  if (q.includes('who is batting') || q.includes('current batter') || q.includes('current players') || q.includes('at the crease') || q.includes('who is bowling') || q.includes('on strike')) {
    return { intent: 'current_players', player: null, over: null, innings };
  }
  if (q.includes('need') || q.includes('target') || q.includes('chase') || q.includes('to win')) {
    return { intent: 'target', player: null, over: null, innings };
  }
  if (q.includes('run rate') || q.includes('crr') || q.includes('rrr')) {
    return { intent: 'run_rate', player: null, over: null, innings };
  }
  if (q.includes('boundar') || q.includes('four') || q.includes('six')) {
    return { intent: 'boundaries', player: null, over: null, innings };
  }

  const allPlayerNames = Array.from(
    new Set([
      ...snapshot.innings1.batters.map((b) => b.name),
      ...snapshot.innings1.bowlers.map((b) => b.name),
      ...(snapshot.innings2?.batters.map((b) => b.name) ?? []),
      ...(snapshot.innings2?.bowlers.map((b) => b.name) ?? []),
    ])
  );
  const matchedPlayer = matchPlayerInQuestion(question, allPlayerNames);
  if (matchedPlayer) {
    const isBowlQuery = /\b(wicket|bowl|econ|over|maiden|figure|conced)/i.test(q);
    return {
      intent: isBowlQuery ? 'bowler' : 'batter',
      player: matchedPlayer,
      over: null,
      innings,
    };
  }

  if (q.includes('score') || q.includes('total') || q.includes('extras') || q.includes('bye')) {
    return { intent: 'score', player: null, over: null, innings };
  }

  return { intent: 'unsupported', player: null, over: null, innings };
}

function resolvePlayerName(inputName: string | null, candidates: string[]): string | null {
  if (!inputName) return null;
  const target = inputName.trim().toLowerCase();
  if (!target) return null;
  const exact = candidates.find((c) => c.toLowerCase() === target);
  if (exact) return exact;
  return candidates.find((c) => c.toLowerCase().includes(target) || target.includes(c.toLowerCase())) ?? null;
}

/**
 * Generates the final Ask the Match answer purely in deterministic server code.
 * The AI NEVER produces numbers or player stats in the answer text.
 */
export function buildAnswerFromIntent(
  parsed: AskParsedIntent,
  snapshot: MatchSnapshot,
  allBalls: BallEvent[]
): string {
  const currentLoopId = snapshot.match.loopId ?? 1;
  const loopBalls = allBalls.filter((b) => (b.loopId ?? 1) === currentLoopId);
  const { innings1, innings2, activeInnings, target, runsNeeded, ballsRemaining, requiredRunRate, resultText } = snapshot;

  const targetInningsCard =
    parsed.innings === 1 ? innings1 : parsed.innings === 2 && innings2 ? innings2 : activeInnings;

  switch (parsed.intent) {
    case 'unsupported':
      return REFUSAL_ANSWER;

    case 'score': {
      const ex = targetInningsCard.extras;
      return `${targetInningsCard.battingTeam.name} are ${targetInningsCard.runs}/${targetInningsCard.wickets} in ${targetInningsCard.overs} overs (CRR ${targetInningsCard.runRate.toFixed(2)}, Extras ${ex.total}: wd ${ex.wides}, nb ${ex.noBalls}, b ${ex.byes}, lb ${ex.legByes}).`;
    }

    case 'run_rate': {
      const crr = `Current run rate for ${targetInningsCard.battingTeam.name} is ${targetInningsCard.runRate.toFixed(2)} (${targetInningsCard.runs}/${targetInningsCard.wickets} in ${targetInningsCard.overs} overs).`;
      if (requiredRunRate !== null && innings2) {
        return `${crr} Required run rate is ${requiredRunRate.toFixed(2)}.`;
      }
      return crr;
    }

    case 'top_scorer': {
      const pool = parsed.innings
        ? targetInningsCard.batters
        : [...innings1.batters, ...(innings2?.batters ?? [])];
      const top = [...pool].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
      if (!top) return 'No batting scores have been recorded yet in this match loop.';
      return `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate.toFixed(1)}).`;
    }

    case 'top_wicket_taker': {
      const pool = parsed.innings
        ? targetInningsCard.bowlers
        : [...innings1.bowlers, ...(innings2?.bowlers ?? [])];
      const top = [...pool].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
      if (!top) return 'No bowling figures have been recorded yet in this match loop.';
      return `${top.name} leads the bowling with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runsConceded} runs in ${top.overs} overs (Econ ${top.economy.toFixed(2)}).`;
    }

    case 'batter': {
      const batters = [...innings1.batters, ...(innings2?.batters ?? [])];
      const resolved = resolvePlayerName(parsed.player, batters.map((b) => b.name));
      if (!resolved) return REFUSAL_ANSWER;
      const b = batters.find((x) => x.name === resolved)!;
      return `${b.name}: ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate.toFixed(1)}) — ${b.dismissalText}.`;
    }

    case 'bowler': {
      const bowlers = [...innings1.bowlers, ...(innings2?.bowlers ?? [])];
      const resolved = resolvePlayerName(parsed.player, bowlers.map((b) => b.name));
      if (!resolved) return REFUSAL_ANSWER;
      const b = bowlers.find((x) => x.name === resolved)!;
      return `${b.name}: ${b.wickets} wicket${b.wickets === 1 ? '' : 's'} for ${b.runsConceded} runs in ${b.overs} overs (${b.maidens} maidens, Econ ${b.economy.toFixed(2)}).`;
    }

    case 'over': {
      if (!parsed.over || parsed.over < 1) return REFUSAL_ANSWER;
      const ov = targetInningsCard.overSummaries.find((o) => o.displayOver === parsed.over);
      if (!ov) {
        return `Over ${parsed.over} of Innings ${targetInningsCard.innings} has not been bowled yet in the current match loop.`;
      }
      return `In Innings ${ov.innings}, Over ${ov.displayOver} bowled by ${ov.bowler}: ${ov.runs} runs and ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'} (${ov.legalBalls} legal ball${ov.legalBalls === 1 ? '' : 's'}).`;
    }

    case 'last_over': {
      const lastOv =
        [...targetInningsCard.overSummaries].reverse().find((o) => o.isComplete) ??
        targetInningsCard.overSummaries[targetInningsCard.overSummaries.length - 1];
      if (!lastOv) return 'No over has been bowled yet in the current match loop.';
      return `In Innings ${lastOv.innings}, Over ${lastOv.displayOver} bowled by ${lastOv.bowler}: ${lastOv.runs} runs and ${lastOv.wickets} wicket${lastOv.wickets === 1 ? '' : 's'}.`;
    }

    case 'boundaries': {
      const scope = parsed.innings ? loopBalls.filter((b) => b.innings === parsed.innings) : loopBalls;
      const fours = scope.filter((b) => b.isBoundaryFour).length;
      const sixes = scope.filter((b) => b.isBoundarySix).length;
      return `Recorded in the current match loop: ${fours + sixes} total boundaries (${fours} fours and ${sixes} sixes).`;
    }

    case 'current_players': {
      if (activeInnings.isComplete) {
        return resultText || `Innings ${activeInnings.innings} is complete (${activeInnings.battingTeam.name} ${activeInnings.runs}/${activeInnings.wickets} in ${activeInnings.overs} overs).`;
      }
      return `At the crease for ${activeInnings.battingTeam.name}: ${activeInnings.currentStriker || 'TBD'} (on strike) and ${activeInnings.currentNonStriker || 'TBD'}. Current bowler: ${activeInnings.currentBowler || 'TBD'}.`;
    }

    case 'target': {
      if (resultText) return resultText;
      if (innings2 && target !== null && runsNeeded !== null && ballsRemaining !== null) {
        return `${innings2.battingTeam.name} need ${runsNeeded} runs from ${ballsRemaining} balls to chase ${target} (RRR ${(requiredRunRate ?? 0).toFixed(2)}).`;
      }
      return `This match is still in the 1st innings. ${innings1.battingTeam.name} are ${innings1.runs}/${innings1.wickets} in ${innings1.overs} overs, so no target has been set yet.`;
    }

    default:
      return REFUSAL_ANSWER;
  }
}
