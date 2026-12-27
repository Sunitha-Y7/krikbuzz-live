import type { BallEvent } from './types.ts';

/**
 * Idempotently merges a single BallEvent into an ascending seq-sorted array.
 * Duplicate seq values are ignored (returns the original reference when unchanged).
 */
export function mergeBallEvent(existing: BallEvent[], incoming: BallEvent): {
  balls: BallEvent[];
  isDuplicate: boolean;
} {
  if (existing.some((b) => b.seq === incoming.seq)) {
    return { balls: existing, isDuplicate: true };
  }
  const last = existing[existing.length - 1];
  if (!last || incoming.seq > last.seq) {
    return { balls: [...existing, incoming], isDuplicate: false };
  }
  return {
    balls: [...existing, incoming].sort((a, b) => a.seq - b.seq),
    isDuplicate: false,
  };
}

/**
 * Idempotently merges a batch of BallEvents into an ascending seq-sorted array.
 */
export function mergeBallBatch(existing: BallEvent[], incoming: BallEvent[]): BallEvent[] {
  if (incoming.length === 0) return existing;
  const bySeq = new Map<number, BallEvent>();
  for (const b of existing) bySeq.set(b.seq, b);
  for (const b of incoming) {
    if (!bySeq.has(b.seq)) {
      bySeq.set(b.seq, b);
    }
  }
  return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
}

/**
 * Computes the highest contiguous sequence number reachable from `startSeq`
 * without any missing integer sequence in `balls`.
 *
 * Example:
 * - balls=[1,2,3,5,6], startSeq=0 -> returns 3 (stops before gap at 4)
 * - balls=[10,11,12], startSeq=9 -> returns 12
 * - balls=[10,12], startSeq=10 -> returns 10 (gap at 11)
 * - balls=[10,11,12], startSeq=0 -> returns 12 (fresh connect window anchored at min seq)
 */
export function computeContiguousSeq(balls: BallEvent[], startSeq: number): number {
  if (balls.length === 0) return Math.max(0, startSeq);
  const seqSet = new Set<number>();
  let minSeq = Infinity;
  for (const b of balls) {
    seqSet.add(b.seq);
    if (b.seq < minSeq) minSeq = b.seq;
  }

  let cursor = startSeq;
  if (cursor <= 0) {
    // Anchor at the first retained ball when no prior contiguous cursor exists
    cursor = minSeq;
  } else if (!seqSet.has(cursor) && !seqSet.has(cursor + 1)) {
    // No continuity from cursor yet; cannot advance past gap
    return cursor;
  }

  while (seqSet.has(cursor + 1)) {
    cursor += 1;
  }
  return cursor;
}

/**
 * Returns true if receiving `incomingSeq` creates a sequence gap above `lastContiguousSeq`.
 */
export function hasSequenceGap(incomingSeq: number, lastContiguousSeq: number): boolean {
  if (lastContiguousSeq <= 0) return false;
  return incomingSeq > lastContiguousSeq + 1;
}

/**
 * Keeps only the most recent `limit` balls while preserving every ball belonging to `activeLoopId`.
 */
export function trimBallCache(balls: BallEvent[], activeLoopId: number, limit = 600): BallEvent[] {
  if (balls.length <= limit) return balls;
  const activeLoopBalls = balls.filter((b) => (b.loopId ?? activeLoopId) === activeLoopId);
  if (activeLoopBalls.length >= limit) {
    return activeLoopBalls.sort((a, b) => a.seq - b.seq);
  }
  const activeSeqs = new Set(activeLoopBalls.map((b) => b.seq));
  const olderBalls = balls
    .filter((b) => !activeSeqs.has(b.seq))
    .sort((a, b) => a.seq - b.seq);
  const olderKeep = limit - activeLoopBalls.length;
  return [...olderBalls.slice(-olderKeep), ...activeLoopBalls].sort((a, b) => a.seq - b.seq);
}
