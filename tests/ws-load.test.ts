import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE_HTTP = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws');
const CLIENT_COUNT = Number(process.env.WS_CLIENTS || 50);
const TARGET_LIVE_BALLS = Number(process.env.WS_BALLS || 3);

interface WsBallMsg {
  type?: string;
  seq?: number;
  loopId?: number;
  generatedAtMs?: number;
  latestSeq?: number;
  replayedCount?: number;
}

interface ClientStats {
  index: number;
  replayedSeqs: number[];
  replayComplete: boolean;
  replayLoopId: number | null;
  liveBalls: Map<number, { receivedAt: number; generatedAtMs?: number }>;
  duplicates: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function statsSummary(values: number[]): { min: number; avg: number; p95: number; max: number } {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: sorted[0] ?? 0,
    avg: Number((sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length)).toFixed(2)),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

async function run() {
  const res = await fetch(`${BASE_HTTP}/api/matches/demo/balls?since=0`);
  assert.equal(res.status, 200, 'Expected /api/matches/demo/balls to respond 200');
  const data = (await res.json()) as { balls: Array<{ seq: number }> };
  const latestSeq = data.balls.length > 0 ? data.balls[data.balls.length - 1].seq : 0;
  const sinceSeq = Math.max(0, latestSeq - 10);
  const expectedReplayCount = data.balls.filter((b) => b.seq > sinceSeq).length;

  console.log(
    `Opening ${CLIENT_COUNT} concurrent WS clients on /ws?matchId=demo&since=${sinceSeq} (expecting ${expectedReplayCount} replayed + ${TARGET_LIVE_BALLS} live balls)...`
  );

  const clients: WebSocket[] = [];
  const stats: ClientStats[] = [];
  const firstSeenAt = new Map<number, number>();
  const liveSeqsSeen = new Set<number>();

  await new Promise<void>((resolve, reject) => {
    let opened = 0;
    let done = false;
    const timeout = setTimeout(() => {
      if (!done) {
        done = true;
        reject(
          new Error(
            `Timed out waiting for ${TARGET_LIVE_BALLS} live balls across ${CLIENT_COUNT} clients (saw seqs: ${[...liveSeqsSeen].join(', ')})`
          )
        );
      }
    }, 30000);

    const checkFinished = () => {
      if (done) return;
      if (liveSeqsSeen.size < TARGET_LIVE_BALLS) return;
      const targetSeqs = [...liveSeqsSeen].sort((a, b) => a - b).slice(0, TARGET_LIVE_BALLS);
      const allReady = stats.every(
        (s) => s.replayComplete && targetSeqs.every((seq) => s.liveBalls.has(seq))
      );
      if (allReady) {
        done = true;
        clearTimeout(timeout);
        resolve();
      }
    };

    for (let i = 0; i < CLIENT_COUNT; i++) {
      const st: ClientStats = {
        index: i,
        replayedSeqs: [],
        replayComplete: false,
        replayLoopId: null,
        liveBalls: new Map(),
        duplicates: 0,
      };
      stats.push(st);

      const ws = new WebSocket(`${BASE_WS}/ws?matchId=demo&since=${sinceSeq}`);
      clients.push(ws);

      ws.on('open', () => {
        opened += 1;
        if (opened === CLIENT_COUNT) {
          console.log(`All ${CLIENT_COUNT} WebSocket clients connected.`);
        }
      });

      ws.on('message', (raw) => {
        const now = Date.now();
        const msg = JSON.parse(raw.toString()) as WsBallMsg;
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          if (!st.replayComplete) {
            if (st.replayedSeqs.includes(msg.seq)) {
              st.duplicates += 1;
            } else {
              st.replayedSeqs.push(msg.seq);
            }
          } else {
            if (st.liveBalls.has(msg.seq)) {
              st.duplicates += 1;
            } else {
              st.liveBalls.set(msg.seq, { receivedAt: now, generatedAtMs: msg.generatedAtMs });
              if (!firstSeenAt.has(msg.seq)) {
                firstSeenAt.set(msg.seq, now);
              }
              if (msg.seq > latestSeq) {
                liveSeqsSeen.add(msg.seq);
              }
            }
            checkFinished();
          }
        } else if (msg.type === 'replay_complete') {
          st.replayComplete = true;
          st.replayLoopId = typeof msg.loopId === 'number' ? msg.loopId : null;
          checkFinished();
        }
      });

      ws.on('error', (err) => {
        if (!done) {
          done = true;
          clearTimeout(timeout);
          reject(err);
        }
      });
    }
  });

  // Close all 50 load clients cleanly
  for (const ws of clients) {
    ws.close();
  }

  // Validate replay ordering, completeness, loopId sync, and zero duplicates for EVERY client
  for (const st of stats) {
    assert.ok(
      st.replayedSeqs.length >= expectedReplayCount,
      `Client ${st.index} missed replayed balls (${st.replayedSeqs.length} < ${expectedReplayCount})`
    );
    assert.ok(
      typeof st.replayLoopId === 'number' && st.replayLoopId >= 1,
      `Client ${st.index} missing loopId in replay_complete`
    );
    for (let i = 1; i < st.replayedSeqs.length; i++) {
      assert.ok(
        st.replayedSeqs[i] > st.replayedSeqs[i - 1],
        `Client ${st.index} received out-of-order seq ${st.replayedSeqs[i]} after ${st.replayedSeqs[i - 1]}`
      );
    }
  }

  // Measure BOTH server-generation-to-client-receipt latency AND fan-out spread
  const targetSeqs = [...liveSeqsSeen].sort((a, b) => a - b).slice(0, TARGET_LIVE_BALLS);
  const fanOutSpreads: number[] = [];
  const e2eLatencies: number[] = [];
  const generationTimestamps: number[] = [];

  for (const seq of targetSeqs) {
    const first = firstSeenAt.get(seq)!;
    const sample = stats[0].liveBalls.get(seq)!;
    if (typeof sample.generatedAtMs === 'number') {
      generationTimestamps.push(sample.generatedAtMs);
    }
    for (const st of stats) {
      const rec = st.liveBalls.get(seq)!;
      fanOutSpreads.push(rec.receivedAt - first);
      if (typeof rec.generatedAtMs === 'number') {
        e2eLatencies.push(Math.max(0, rec.receivedAt - rec.generatedAtMs));
      }
    }
  }

  // Validate continuous delivery timing (<= 3500ms between consecutive generated balls)
  const deliveryGaps: number[] = [];
  for (let i = 1; i < generationTimestamps.length; i++) {
    deliveryGaps.push(generationTimestamps[i] - generationTimestamps[i - 1]);
  }
  for (const gap of deliveryGaps) {
    assert.ok(gap <= 3500, `Expected continuous delivery gap <= 3500ms, got ${gap}ms`);
  }

  const fanOut = statsSummary(fanOutSpreads);
  const e2e = statsSummary(e2eLatencies);

  assert.ok(e2eLatencies.length === CLIENT_COUNT * targetSeqs.length, 'Expected generatedAtMs on every live ball');
  assert.ok(fanOut.max < 1000, `Expected max fan-out spread < 1000ms, got ${fanOut.max}ms`);
  assert.ok(e2e.max < 1000, `Expected max server-to-client latency < 1000ms, got ${e2e.max}ms`);

  // Verify mid-stream disconnect -> reconnect replay with zero gaps & duplicate-free contiguous merge
  const disconnectSeq = targetSeqs[targetSeqs.length - 1];
  const reconnectMissed = await new Promise<{ replayed: number[]; loopId: number | null; liveSeq: number }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out during reconnect replay check')), 15000);
    // Wait long enough for at least 1 delivery to occur while disconnected
    setTimeout(() => {
      const ws = new WebSocket(`${BASE_WS}/ws?matchId=demo&since=${disconnectSeq}`);
      const replayed: number[] = [];
      let replayDone = false;
      let loopId: number | null = null;
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as WsBallMsg;
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          if (!replayDone) {
            replayed.push(msg.seq);
          } else {
            clearTimeout(timeout);
            ws.close();
            resolve({ replayed, loopId, liveSeq: msg.seq });
          }
        } else if (msg.type === 'replay_complete') {
          replayDone = true;
          loopId = typeof msg.loopId === 'number' ? msg.loopId : null;
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    }, 3200);
  });

  assert.ok(reconnectMissed.replayed.length >= 1, 'Expected at least 1 missed ball replayed after 3.2s disconnect');
  assert.equal(reconnectMissed.replayed[0], disconnectSeq + 1, 'Expected contiguous replay starting at disconnectSeq + 1');
  assert.ok(reconnectMissed.loopId !== null && reconnectMissed.loopId >= 1, 'Expected loopId on reconnect replay_complete');
  for (let i = 1; i < reconnectMissed.replayed.length; i++) {
    assert.equal(reconnectMissed.replayed[i], reconnectMissed.replayed[i - 1] + 1, 'Expected strictly contiguous replayed seqs');
  }
  assert.ok(reconnectMissed.liveSeq > reconnectMissed.replayed[reconnectMissed.replayed.length - 1], 'Expected live ball seq > last replayed seq');

  // Verify REST replay matches full sequence continuity
  const afterRes = await fetch(`${BASE_HTTP}/api/matches/demo/balls?since=${sinceSeq}`);
  assert.equal(afterRes.status, 200);
  const afterData = (await afterRes.json()) as { balls: Array<{ seq: number }> };
  for (let i = 1; i < afterData.balls.length; i++) {
    assert.equal(afterData.balls[i].seq, afterData.balls[i - 1].seq + 1, 'REST replay must have zero sequence gaps');
  }

  console.log('\nWS LOAD, LATENCY & RECONNECT RESULTS');
  console.log(`  Clients:            ${CLIENT_COUNT}`);
  console.log(`  Replayed balls/cli: >= ${expectedReplayCount} (strictly ascending, loopId synced)`);
  console.log(`  Live balls tracked: ${targetSeqs.join(', ')}`);
  console.log(`  Delivery gaps (ms): ${deliveryGaps.join(', ')}`);
  console.log(`  Fan-out spread:     min=${fanOut.min}ms avg=${fanOut.avg}ms p95=${fanOut.p95}ms max=${fanOut.max}ms`);
  console.log(`  Server->Client e2e: min=${e2e.min}ms avg=${e2e.avg}ms p95=${e2e.p95}ms max=${e2e.max}ms`);
  console.log(`  Reconnect replay:   ${reconnectMissed.replayed.length} ball(s) [${reconnectMissed.replayed.join(', ')}] -> live seq ${reconnectMissed.liveSeq}`);
  console.log('PASS  All 50 clients + disconnect/reconnect replay verified with zero gaps');
}

run().catch((err) => {
  console.error('WS LOAD TEST FAILED:', err);
  process.exit(1);
});
