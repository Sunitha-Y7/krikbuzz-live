import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  requireAdmin,
  requireAuth,
  sanitizeUser,
  signAuthToken,
  verifyPassword,
} from './server/auth.ts';
import { store } from './server/store.ts';
import { MatchSimulator } from './server/simulator.ts';
import {
  AI_MODEL,
  answerMatchQuestion,
  isAIConfigured,
  moderateChatMessage,
} from './server/ai.ts';
import {
  buildMatchSnapshot,
  getOpenPredictionTarget,
} from './src/shared/cricket.ts';
import type {
  AdminOverview,
  ChatMessage,
  PredictionRecord,
  ServerWsMessage,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// --- WebSocket Hub (Room-based per matchId with ordered replay barrier) ---
interface PendingWsFrame {
  serialized: string;
  isEphemeral: boolean;
  type: ServerWsMessage['type'];
  seq?: number;
}

interface WsClientSession {
  ws: WebSocket;
  replaying: boolean;
  pending: PendingWsFrame[];
}

const WS_MAX_PENDING_BUFFER = 200;
const rooms = new Map<string, Set<WsClientSession>>();

function getRoom(matchId: string): Set<WsClientSession> {
  let set = rooms.get(matchId);
  if (!set) {
    set = new Set();
    rooms.set(matchId, set);
  }
  return set;
}

function totalWsConnections(): number {
  let total = 0;
  for (const set of rooms.values()) total += set.size;
  return total;
}

const WS_EPHEMERAL_BACKPRESSURE_BYTES = 256 * 1024;
const WS_HARD_BACKPRESSURE_BYTES = 2 * 1024 * 1024;
const EPHEMERAL_WS_TYPES = new Set<ServerWsMessage['type']>(['presence', 'commentary_update']);

function safeWsSend(
  session: WsClientSession,
  serialized: string,
  room: Set<WsClientSession>,
  matchId: string,
  isEphemeral = false
): boolean {
  const { ws } = session;
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (ws.bufferedAmount > WS_HARD_BACKPRESSURE_BYTES) {
    room.delete(session);
    try {
      ws.terminate();
    } catch {
      // Ignore terminate errors
    }
    console.warn(`[ws] Terminated slow client on match "${matchId}" (bufferedAmount=${ws.bufferedAmount}B).`);
    return false;
  }
  if (isEphemeral && ws.bufferedAmount > WS_EPHEMERAL_BACKPRESSURE_BYTES) {
    return false;
  }
  try {
    ws.send(serialized);
    return true;
  } catch {
    room.delete(session);
    return false;
  }
}

function enqueueReplayBarrierFrame(
  session: WsClientSession,
  frame: PendingWsFrame,
  room: Set<WsClientSession>,
  matchId: string
): void {
  if (session.pending.length >= WS_MAX_PENDING_BUFFER) {
    // Drop oldest ephemeral frame first to preserve authoritative ball/reset events
    const ephIdx = session.pending.findIndex((f) => f.isEphemeral);
    if (ephIdx >= 0) {
      session.pending.splice(ephIdx, 1);
    } else {
      console.warn(`[ws] Pending replay buffer overflow on match "${matchId}"; closing client for clean resync.`);
      room.delete(session);
      try {
        session.ws.send(JSON.stringify({ type: 'error', code: 'BUFFER_OVERFLOW', message: 'Replay buffer overflow. Please reconnect.' }));
        session.ws.close(1013, 'Replay buffer overflow');
      } catch {
        // Ignore close errors
      }
      return;
    }
  }
  session.pending.push(frame);
}

function broadcast(matchId: string, payload: ServerWsMessage): void {
  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;
  const serialized = JSON.stringify(payload);
  const isEphemeral = EPHEMERAL_WS_TYPES.has(payload.type);
  const seq = payload.type === 'ball' ? payload.seq : undefined;
  for (const session of Array.from(room)) {
    if (session.replaying) {
      enqueueReplayBarrierFrame(session, { serialized, isEphemeral, type: payload.type, seq }, room, matchId);
      continue;
    }
    safeWsSend(session, serialized, room, matchId, isEphemeral);
  }
}

function broadcastPresence(matchId: string): void {
  const count = rooms.get(matchId)?.size ?? 0;
  broadcast(matchId, { type: 'presence', matchId, connections: count });
}

// --- Always-Live Demo Match Simulator (initialized AFTER store.init()) ---
const demoSimulator = new MatchSimulator('demo', {
  hasConnectedFans: (matchId) => (rooms.get(matchId)?.size ?? 0) > 0,
  onBall: (ball) => {
    broadcast(ball.matchId, { type: 'ball', ...ball });
  },
  onCommentaryUpdate: (matchId, seq, loopId, commentary, commentarySource) => {
    broadcast(matchId, { type: 'commentary_update', matchId, seq, loopId, commentary, commentarySource });
  },
  onOverScored: (matchId) => {
    const leaderboard = store.getLeaderboard(matchId);
    const sampleLeaderboard = store.getSampleLeaderboard(matchId);
    broadcast(matchId, { type: 'leaderboard_update', matchId, leaderboard, sampleLeaderboard });
  },
  onInningsSummary: (matchId, summary) => {
    broadcast(matchId, { type: 'innings_summary', matchId, summary });
  },
  onMatchState: (matchId, simulatorRunning, simulatorIntervalMs) => {
    const m = store.getMatch(matchId);
    broadcast(matchId, {
      type: 'match_state',
      matchId,
      simulatorRunning,
      simulatorIntervalMs,
      status: m?.status ?? 'live',
      statusNote: simulatorRunning ? 'Live ball-by-ball simulation' : 'Simulation paused by admin',
    });
  },
  onMatchReset: (matchId, snapshot) => {
    broadcast(matchId, { type: 'match_reset', matchId, snapshot });
    broadcast(matchId, {
      type: 'leaderboard_update',
      matchId,
      leaderboard: store.getLeaderboard(matchId),
      sampleLeaderboard: store.getSampleLeaderboard(matchId),
    });
  },
});

// --- Sliding-Window Rate Limiters with Periodic Expiry Pruning ---
function checkSlidingWindow(
  buckets: Map<string, number[]>,
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterMs: number; remaining: number } {
  const now = Date.now();
  const prev = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (prev.length >= maxRequests) {
    const oldest = prev[0];
    const retryAfterMs = Math.max(200, windowMs - (now - oldest));
    buckets.set(key, prev);
    return { allowed: false, retryAfterMs, remaining: 0 };
  }
  prev.push(now);
  buckets.set(key, prev);
  return { allowed: true, retryAfterMs: 0, remaining: maxRequests - prev.length };
}

function pruneSlidingWindow(buckets: Map<string, number[]>, windowMs: number, now: number): void {
  for (const [key, timestamps] of buckets.entries()) {
    const active = timestamps.filter((t) => now - t < windowMs);
    if (active.length === 0) {
      buckets.delete(key);
    } else if (active.length !== timestamps.length) {
      buckets.set(key, active);
    }
  }
}

// Chat: 5 messages per 10 seconds per user
const chatBuckets = new Map<string, number[]>();
const CHAT_LIMIT_MAX = 5;
const CHAT_LIMIT_WINDOW_MS = 10_000;
const checkChatRateLimit = (userId: string) =>
  checkSlidingWindow(chatBuckets, userId, CHAT_LIMIT_MAX, CHAT_LIMIT_WINDOW_MS);

// Ask: 10 requests per 60s per IP
const askBuckets = new Map<string, number[]>();
const ASK_LIMIT_MAX = 10;
const ASK_LIMIT_WINDOW_MS = 60_000;
const checkAskRateLimit = (ipKey: string) =>
  checkSlidingWindow(askBuckets, ipKey, ASK_LIMIT_MAX, ASK_LIMIT_WINDOW_MS);

// Auth: login 10/60s per IP + 6/60s per email; signup 8/60s per IP
const authIpBuckets = new Map<string, number[]>();
const authEmailBuckets = new Map<string, number[]>();
const signupIpBuckets = new Map<string, number[]>();
const AUTH_LIMIT_WINDOW_MS = 60_000;
const AUTH_LOGIN_IP_MAX = 10;
const AUTH_LOGIN_EMAIL_MAX = 6;
const AUTH_SIGNUP_IP_MAX = 8;

const pruneTimer = setInterval(() => {
  const now = Date.now();
  pruneSlidingWindow(chatBuckets, CHAT_LIMIT_WINDOW_MS, now);
  pruneSlidingWindow(askBuckets, ASK_LIMIT_WINDOW_MS, now);
  pruneSlidingWindow(authIpBuckets, AUTH_LIMIT_WINDOW_MS, now);
  pruneSlidingWindow(authEmailBuckets, AUTH_LIMIT_WINDOW_MS, now);
  pruneSlidingWindow(signupIpBuckets, AUTH_LIMIT_WINDOW_MS, now);
}, 60_000);
pruneTimer.unref();

// --- Express App ---
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

// Helper to build a snapshot for any match (scoped to current loopId)
function getSnapshotForMatch(matchId: string) {
  const match = store.getMatch(matchId);
  if (!match) return null;
  const loopId = match.loopId ?? 1;
  const balls = store.getBallsForLoop(matchId, loopId);
  const summaries = store.getInningsSummaries(matchId, loopId);
  const isDemo = matchId === 'demo';
  return buildMatchSnapshot(
    match,
    balls,
    summaries,
    isDemo ? demoSimulator.isRunning() : false,
    isDemo ? demoSimulator.getIntervalMs() : 2500
  );
}

// 1. Official Contract: GET /api/health -> { "status": "ok" }
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// 2. Official Contract: POST /api/auth/signup { email, password, name }
const signupSchema = z.object({
  email: z.string().email('Please enter a valid email address.').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  name: z.string().min(2, 'Name must be at least 2 characters.').max(60),
  favouriteTeam: z.string().max(8).optional(),
});

app.post('/api/auth/signup', (req, res) => {
  const ipKey = req.ip || req.socket.remoteAddress || 'unknown';
  const ipLimit = checkSlidingWindow(signupIpBuckets, ipKey, AUTH_SIGNUP_IP_MAX, AUTH_LIMIT_WINDOW_MS);
  if (!ipLimit.allowed) {
    const retrySec = Math.max(1, Math.ceil(ipLimit.retryAfterMs / 1000));
    res.setHeader('Retry-After', String(retrySec));
    res.status(429).json({
      error: `Too many signup attempts. Please wait ${retrySec}s and try again.`,
      retryAfterMs: ipLimit.retryAfterMs,
    });
    return;
  }

  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup data.' });
    return;
  }
  const existing = store.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  try {
    const user = store.createFanUser(
      parsed.data.email,
      parsed.data.name,
      parsed.data.password,
      parsed.data.favouriteTeam || 'IND'
    );
    const pub = sanitizeUser(user);
    const token = signAuthToken(pub);
    res.status(201).json({ token, user: pub });
  } catch (err) {
    console.error('[api] Signup persistence failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'Unable to persist account right now. Please retry.' });
  }
});

// 4. Official Contract: POST /api/auth/login { email, password }
const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

app.post('/api/auth/login', (req, res) => {
  const ipKey = req.ip || req.socket.remoteAddress || 'unknown';
  const ipLimit = checkSlidingWindow(authIpBuckets, ipKey, AUTH_LOGIN_IP_MAX, AUTH_LIMIT_WINDOW_MS);
  if (!ipLimit.allowed) {
    const retrySec = Math.max(1, Math.ceil(ipLimit.retryAfterMs / 1000));
    res.setHeader('Retry-After', String(retrySec));
    res.status(429).json({
      error: `Too many login attempts from this network. Please wait ${retrySec}s.`,
      retryAfterMs: ipLimit.retryAfterMs,
    });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }

  const emailKey = parsed.data.email.trim().toLowerCase();
  const emailLimit = checkSlidingWindow(authEmailBuckets, emailKey, AUTH_LOGIN_EMAIL_MAX, AUTH_LIMIT_WINDOW_MS);
  if (!emailLimit.allowed) {
    const retrySec = Math.max(1, Math.ceil(emailLimit.retryAfterMs / 1000));
    res.setHeader('Retry-After', String(retrySec));
    res.status(429).json({
      error: `Too many login attempts for this account. Please wait ${retrySec}s.`,
      retryAfterMs: emailLimit.retryAfterMs,
    });
    return;
  }

  const user = store.findUserByEmail(emailKey);
  if (!user || user.isDemo || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }
  const pub = sanitizeUser(user);
  const token = signAuthToken(pub);
  res.json({ token, user: pub });
});

// Current authenticated profile
app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = store.findUserById(req.auth!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: sanitizeUser(user) });
});

app.patch('/api/auth/me', requireAuth, (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(60).optional(),
    favouriteTeam: z.string().min(2).max(8).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.' });
    return;
  }
  const updated = store.updateUserProfile(req.auth!.sub, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: sanitizeUser(updated) });
});

// 5. Official Contract: GET /api/matches
app.get('/api/matches', (_req, res) => {
  const matches = store.getMatches().map((m) => {
    const snap = getSnapshotForMatch(m.id);
    if (!snap) return m;
    return snap.match;
  });
  res.json({ matches });
});

// Match snapshot endpoint for instant hydration (supports ?includeLoopBalls=1 for active-loop hydration)
app.get('/api/matches/:id', (req, res) => {
  const snap = getSnapshotForMatch(req.params.id);
  if (!snap) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const includeLoopBalls = req.query.includeLoopBalls === '1' || req.query.includeLoopBalls === 'true';
  if (includeLoopBalls) {
    const loopId = snap.match.loopId ?? 1;
    res.json({
      ...snap,
      loopBalls: store.getBallsForLoop(req.params.id, loopId),
    });
    return;
  }
  res.json(snap);
});

// 6. Official Contract: GET /api/matches/:id/balls?since=<seq>
app.get('/api/matches/:id/balls', async (req, res) => {
  const matchId = req.params.id;
  if (!store.getMatch(matchId)) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const rawSince = req.query.since;
  const since = rawSince !== undefined ? Number(rawSince) : 0;
  if (!Number.isFinite(since) || since < 0) {
    res.status(400).json({ error: 'Invalid "since" query parameter.' });
    return;
  }
  try {
    const balls = await store.queryBallsSince(matchId, since);
    res.json({ balls });
  } catch (err) {
    console.error(`[api] Failed to query balls for "${matchId}":`, err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'Unable to load ball history right now. Please retry.' });
  }
});

// 7. Official Contract: POST /api/matches/:id/predictions { innings, over, bucket }
const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]).default(1),
  over: z.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

app.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  const snap = getSnapshotForMatch(matchId);
  if (!snap) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const match = snap.match;
  if (match.status !== 'live') {
    res.status(409).json({
      error: `Predictions are only open for live matches. This match is currently ${match.status}.`,
    });
    return;
  }

  const loopId = match.loopId ?? 1;
  const parsed = predictionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid prediction payload. Bucket must be "0-5", "6-10", or "11+".' });
    return;
  }
  const { innings, over, bucket } = parsed.data;
  if (over > match.maxOvers) {
    res.status(400).json({ error: `Over must be between 1 and ${match.maxOvers}.` });
    return;
  }

  // Only allow predicting the single currently open next over (first delivery including wides/no-balls locks an over)
  const openTarget = getOpenPredictionTarget(match, snap.activeInnings);
  if (!openTarget) {
    res.status(409).json({
      error: 'No upcoming over is currently open for predictions in this match loop.',
    });
    return;
  }
  if (innings !== openTarget.innings || over !== openTarget.over) {
    res.status(409).json({
      error: `Only Innings ${openTarget.innings}, Over ${openTarget.over} is open for predictions right now.`,
      openTarget,
    });
    return;
  }

  // One prediction per user per over per loop
  const existing = store.findPrediction(matchId, req.auth!.sub, loopId, innings, over);
  if (existing) {
    res.status(409).json({
      error: `You have already locked a prediction (${existing.bucket}) for Innings ${innings}, Over ${over}.`,
      prediction: existing,
    });
    return;
  }

  const user = store.findUserById(req.auth!.sub);
  const record: PredictionRecord = {
    id: `pred-${crypto.randomUUID().slice(0, 12)}`,
    matchId,
    loopId,
    userId: req.auth!.sub,
    userName: user?.name || req.auth!.name,
    userAvatarColor: user?.avatarColor || '#6D28D9',
    innings,
    over,
    bucket,
    createdAt: new Date().toISOString(),
    status: 'locked',
  };
  try {
    await store.createPredictionAsync(record);
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      res.status(409).json({ error: `You have already locked a prediction for Innings ${innings}, Over ${over}.` });
      return;
    }
    console.error('[api] Prediction persistence failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'Unable to save prediction durably right now. Please retry.' });
    return;
  }
  res.status(201).json({ prediction: record });
});

app.get('/api/matches/:id/predictions/me', requireAuth, (req, res) => {
  const matchId = req.params.id;
  if (!store.getMatch(matchId)) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const predictions = store.getUserPredictions(req.auth!.sub, matchId);
  res.json({ predictions });
});

// 8. Official Contract: GET /api/matches/:id/leaderboard
app.get('/api/matches/:id/leaderboard', (req, res) => {
  const matchId = req.params.id;
  if (!store.getMatch(matchId)) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const leaderboard = store.getLeaderboard(matchId);
  const sampleLeaderboard = store.getSampleLeaderboard(matchId);
  res.json({ matchId, leaderboard, sampleLeaderboard });
});

// 9. Official Contract: POST /api/matches/:id/chat { text }
app.get('/api/matches/:id/chat', (req, res) => {
  const matchId = req.params.id;
  if (!store.getMatch(matchId)) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  res.json({ messages: store.getChatMessages(matchId, 100) });
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message cannot exceed 280 characters.'),
});

app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  if (!store.getMatch(matchId)) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }

  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat message.' });
    return;
  }

  // Rate limit: 5 messages per 10 seconds
  const limit = checkChatRateLimit(req.auth!.sub);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Rate limit exceeded (max 5 messages per 10 seconds). Please wait ${Math.ceil(limit.retryAfterMs / 1000)}s.`,
      retryAfterMs: limit.retryAfterMs,
    });
    return;
  }

  const user = store.findUserById(req.auth!.sub);
  const moderation = await moderateChatMessage(parsed.data.text);
  if (!moderation.allowed) {
    store.logModeration({
      id: `mod-${crypto.randomUUID().slice(0, 10)}`,
      matchId,
      userId: req.auth!.sub,
      userName: user?.name || req.auth!.name,
      text: parsed.data.text,
      reason: moderation.reason,
      source: moderation.source,
      createdAt: new Date().toISOString(),
      status: 'blocked',
    });
    // Official contract: HTTP 422 on abusive/inappropriate moderation rejection
    res.status(422).json({
      error: moderation.reason,
      moderated: true,
      source: moderation.source,
    });
    return;
  }

  const message: ChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 12)}`,
    matchId,
    userId: req.auth!.sub,
    userName: user?.name || req.auth!.name,
    userRole: req.auth!.role,
    userAvatarColor: user?.avatarColor || '#2563EB',
    text: parsed.data.text,
    createdAt: new Date().toISOString(),
    reactions: {},
  };

  store.appendChatMessage(message);
  broadcast(matchId, { type: 'chat_message', matchId, message });
  res.status(201).json({ message, remainingInWindow: limit.remaining });
});

app.post('/api/matches/:id/chat/:msgId/react', requireAuth, (req, res) => {
  const schema = z.object({ emoji: z.enum(['🔥', '🏏', '👍', '👏', '😮']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Unsupported reaction emoji.' });
    return;
  }
  const updated = store.toggleReaction(req.params.id, req.params.msgId, parsed.data.emoji, req.auth!.sub);
  if (!updated) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  broadcast(req.params.id, {
    type: 'chat_reaction',
    matchId: req.params.id,
    messageId: updated.id,
    reactions: updated.reactions,
  });
  res.json({ message: updated });
});

// 10. Official Contract: POST /api/matches/:id/ask { question } -> { answer }
const askSchema = z.object({
  question: z.string().trim().min(2, 'Please ask a question.').max(300, 'Question is too long.'),
});

app.post('/api/matches/:id/ask', async (req, res) => {
  const ipKey = req.ip || req.socket.remoteAddress || 'unknown';
  const limit = checkAskRateLimit(ipKey);
  if (!limit.allowed) {
    res.status(429).json({
      error: `Ask limit reached (10 questions per minute per IP). Please retry in ${Math.ceil(limit.retryAfterMs / 1000)}s.`,
      retryAfterMs: limit.retryAfterMs,
    });
    return;
  }

  const matchId = req.params.id;
  const snapshot = getSnapshotForMatch(matchId);
  if (!snapshot) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question.' });
    return;
  }
  const balls = store.getBallsForLoop(matchId, snapshot.match.loopId ?? 1);
  const result = await answerMatchQuestion(parsed.data.question, snapshot, balls);
  res.json({
    answer: result.answer,
    source: result.source,
    matchId,
    asOfSeq: snapshot.match.seq,
  });
});

// 11. Official Contract: POST /api/matches/:id/simulate (ADMIN ONLY)
const simulateSchema = z
  .object({
    action: z.enum(['start', 'pause', 'resume', 'reset', 'step', 'speed']).default('step'),
    intervalMs: z.number().int().min(1000).max(5000).optional(),
  })
  .optional();

app.post('/api/matches/:id/simulate', requireAdmin, (req, res) => {
  const matchId = req.params.id;
  if (matchId !== 'demo') {
    res.status(400).json({ error: 'Only the live demo match ("demo") supports simulation control.' });
    return;
  }
  const parsed = simulateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid simulation command.' });
    return;
  }
  const action = parsed.data?.action ?? 'step';

  switch (action) {
    case 'start':
      demoSimulator.start();
      break;
    case 'pause':
      demoSimulator.pause();
      break;
    case 'resume':
      demoSimulator.resume();
      break;
    case 'reset':
      demoSimulator.reset();
      break;
    case 'speed':
      if (parsed.data?.intervalMs) {
        demoSimulator.setIntervalMs(parsed.data.intervalMs);
      }
      break;
    case 'step': {
      const ball = demoSimulator.step();
      res.json({ ok: true, action: 'step', ball, simulatorRunning: demoSimulator.isRunning(), seq: store.getMatch('demo')?.seq ?? 0 });
      return;
    }
  }

  res.json({
    ok: true,
    action,
    simulatorRunning: demoSimulator.isRunning(),
    simulatorIntervalMs: demoSimulator.getIntervalMs(),
    seq: store.getMatch('demo')?.seq ?? 0,
  });
});

// --- Admin Monitoring & Moderation API (Admin Only) ---
app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const demo = store.getMatch('demo');
  const overview: AdminOverview = {
    activeMatches: store.getMatches().filter((m) => m.status === 'live').length,
    simulatorRunning: demoSimulator.isRunning(),
    simulatorIntervalMs: demoSimulator.getIntervalMs(),
    registeredUsers: store.countUsers(),
    activeConnections: totalWsConnections(),
    totalBallEvents: store.countAllBalls(),
    currentSeq: demo?.seq ?? 0,
    currentLoopId: demo?.loopId ?? 1,
    totalPredictions: store.getTotalPredictions(),
    totalChatMessages: store.countChatMessages(),
    blockedMessages: store.getModerationLogs().length,
    aiConfigured: isAIConfigured(),
    aiModel: AI_MODEL,
    persistenceMode: store.getPersistenceLabel(),
    stage2Status: {
      mongodb: store.isMongo() ? 'Connected (MongoDB)' : 'JSON fallback (MONGODB_URI not set)',
      redis: 'Not connected (single-instance mode)',
      multiInstanceWs: 'Single-instance WebSocket hub active',
    },
    apiHealth: 'ok',
    wsStatus: 'online',
  };
  res.json(overview);
});

// Safe non-secret readiness diagnostics (admin-protected)
app.get('/api/admin/readiness', requireAdmin, (_req, res) => {
  const health = store.getStorageHealth();
  const externalConfigured = Boolean(process.env.CRICKET_API_URL?.trim() && process.env.CRICKET_API_KEY?.trim());
  res.json({
    status: health.dbConnected && health.droppedWrites === 0 && !health.lastWriteError ? 'ok' : 'degraded',
    persistenceMode: health.mode,
    dbConnected: health.dbConnected,
    queuedWrites: health.queuedRetries,
    droppedWrites: health.droppedWrites,
    lastWriteError: health.lastWriteError,
    aiConfigured: isAIConfigured(),
    aiModel: AI_MODEL,
    simulatorRunning: demoSimulator.isRunning(),
    simulatorIntervalMs: demoSimulator.getIntervalMs(),
    dataProvider: externalConfigured ? 'external' : 'simulated',
    externalFixturesConfigured: externalConfigured,
    checkedAt: new Date().toISOString(),
  });
});

// Admin-only test account audit & cleanup (creates timestamped backup before removing anything)
app.post('/api/admin/cleanup-test-accounts', requireAdmin, (req, res) => {
  const dryRun = req.body?.dryRun !== false;
  try {
    const result = store.cleanupTestAccounts(dryRun);
    if (!dryRun && result.matchedUsers.length > 0) {
      broadcast('demo', {
        type: 'leaderboard_update',
        matchId: 'demo',
        leaderboard: store.getLeaderboard('demo'),
        sampleLeaderboard: store.getSampleLeaderboard('demo'),
      });
    }
    res.json(result);
  } catch (err) {
    console.error('[api] Test-account cleanup failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'Cleanup failed safely before completing.' });
  }
});

app.get('/api/admin/moderation', requireAdmin, (_req, res) => {
  res.json({ logs: store.getModerationLogs() });
});

app.post('/api/admin/moderation/:logId/action', requireAdmin, (req, res) => {
  const schema = z.object({ status: z.enum(['reviewed', 'dismissed']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid moderation action.' });
    return;
  }
  const updated = store.updateModerationStatus(req.params.logId, parsed.data.status);
  if (!updated) {
    res.status(404).json({ error: 'Moderation entry not found.' });
    return;
  }
  res.json({ entry: updated });
});

// Admin-only match management (create / customize / delete fixtures)
const teamInfoSchema = z.object({
  id: z.string().trim().min(1).max(16),
  name: z.string().trim().min(1).max(60),
  shortName: z.string().trim().min(1).max(10),
  primaryColor: z.string().trim().regex(/^#[0-9A-Fa-f]{3,8}$/, 'Color must be a valid hex code.'),
  players: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  bowlers: z.array(z.string().trim().min(1).max(40)).min(1).max(15),
});

const adminMatchSchema = z.object({
  id: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9-_]+$/, 'Match ID can only contain letters, numbers, dashes, and underscores.'),
  title: z.string().trim().min(2).max(120),
  tournament: z.string().trim().min(1).max(80),
  format: z.string().trim().min(1).max(20),
  venue: z.string().trim().min(1).max(120),
  startTime: z.string().trim().min(1).max(64),
  status: z.enum(['live', 'upcoming', 'completed']),
  maxOvers: z.number().int().min(1).max(50),
  simulated: z.boolean().default(true),
  teams: z.tuple([teamInfoSchema, teamInfoSchema]),
  toss: z.string().trim().max(180).default('Toss pending'),
  statusNote: z.string().trim().max(180).default('Scheduled fixture'),
  currentInnings: z.union([z.literal(1), z.literal(2)]).default(1),
  innings1Score: z.string().trim().max(40).optional(),
  innings2Score: z.string().trim().max(40).optional(),
  seq: z.number().int().min(0).default(0),
  loopId: z.number().int().min(1).default(1),
});

app.post('/api/admin/matches', requireAdmin, (req, res) => {
  const parsed = adminMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid match details.' });
    return;
  }
  const saved = store.upsertMatch(parsed.data);
  const all = store.getMatches().map((m) => getSnapshotForMatch(m.id)?.match ?? m);
  broadcast('demo', { type: 'matches_updated', matchId: 'demo', matches: all });
  res.status(201).json({ match: saved });
});

app.delete('/api/admin/matches/:id', requireAdmin, (req, res) => {
  const matchId = req.params.id;
  if (matchId === 'demo') {
    res.status(400).json({ error: 'The live demo match cannot be deleted.' });
    return;
  }
  const ok = store.deleteMatch(matchId);
  if (!ok) {
    res.status(404).json({ error: 'Match not found.' });
    return;
  }
  const all = store.getMatches().map((m) => getSnapshotForMatch(m.id)?.match ?? m);
  broadcast('demo', { type: 'matches_updated', matchId: 'demo', matches: all });
  res.json({ ok: true, deletedId: matchId });
});

// Unknown API routes return clean JSON 404
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// --- HTTP Server + Native WebSocket Upgrade ---
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

httpServer.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  if (url.pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, url);
    });
  } else {
    socket.destroy();
  }
});

wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, url: URL) => {
  const matchId = url.searchParams.get('matchId') || 'demo';
  const rawSince = url.searchParams.get('since');
  const parsedSince = rawSince !== null ? Number(rawSince) : NaN;
  const hasValidSince = Number.isFinite(parsedSince) && parsedSince >= 0;

  if (!store.getMatch(matchId)) {
    ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found.` }));
    ws.close();
    return;
  }

  const room = getRoom(matchId);
  const session: WsClientSession = { ws, replaying: false, pending: [] };
  room.add(session);

  const match = store.getMatch(matchId)!;
  const activeLoopId = match.loopId ?? 1;
  const latestSeq = match.seq ?? 0;

  const finishReplayBarrier = (missed: ReturnType<typeof store.getBalls>, sinceVal: number) => {
    if (ws.readyState !== WebSocket.OPEN) {
      session.pending = [];
      session.replaying = false;
      return;
    }

    let lastSentSeq = sinceVal;
    for (const ball of missed) {
      if (ball.seq <= sinceVal) continue;
      if (!safeWsSend(session, JSON.stringify({ type: 'ball', ...ball }), room, matchId, false)) {
        session.pending = [];
        session.replaying = false;
        return;
      }
      if (ball.seq > lastSentSeq) lastSentSeq = ball.seq;
    }

    // Flush live frames buffered while replay ran, strictly deduplicated & ordered after lastSentSeq
    const buffered = session.pending.splice(0, session.pending.length);
    const deferredNonBall: PendingWsFrame[] = [];
    const queuedBalls: PendingWsFrame[] = [];
    for (const frame of buffered) {
      if (frame.type === 'ball' && typeof frame.seq === 'number') {
        if (frame.seq > lastSentSeq) queuedBalls.push(frame);
      } else {
        deferredNonBall.push(frame);
      }
    }
    queuedBalls.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

    let maxBufferedSeq = lastSentSeq;
    const seenBallSeq = new Set<number>();
    for (const frame of queuedBalls) {
      if (typeof frame.seq !== 'number' || seenBallSeq.has(frame.seq)) continue;
      seenBallSeq.add(frame.seq);
      if (!safeWsSend(session, frame.serialized, room, matchId, false)) {
        session.replaying = false;
        return;
      }
      if (frame.seq > maxBufferedSeq) maxBufferedSeq = frame.seq;
    }

    session.replaying = false;

    const currMatch = store.getMatch(matchId);
    safeWsSend(
      session,
      JSON.stringify({
        type: 'replay_complete',
        matchId,
        since: sinceVal,
        replayedCount: missed.length,
        latestSeq: Math.max(latestSeq, currMatch?.seq ?? 0, maxBufferedSeq),
        loopId: currMatch?.loopId ?? activeLoopId,
      }),
      room,
      matchId,
      false
    );

    for (const frame of deferredNonBall) {
      safeWsSend(session, frame.serialized, room, matchId, frame.isEphemeral);
    }
  };

  const runBarrierReplay = (sinceVal: number) => {
    if (session.replaying) return;
    if (store.canServeSinceFromMemory(matchId, sinceVal)) {
      finishReplayBarrier(store.getBalls(matchId, sinceVal), sinceVal);
      return;
    }
    session.replaying = true;
    session.pending = [];
    void store
      .queryBallsSince(matchId, sinceVal)
      .then((missed) => finishReplayBarrier(missed, sinceVal))
      .catch((err) => {
        console.error(`[ws] Replay query failed for "${matchId}":`, err instanceof Error ? err.message : err);
        session.pending = [];
        session.replaying = false;
        safeWsSend(
          session,
          JSON.stringify({
            type: 'error',
            code: 'REPLAY_FAILED',
            message: 'Unable to replay missed deliveries right now. Please retry sync.',
          }),
          room,
          matchId,
          false
        );
      });
  };

  if (hasValidSince) {
    runBarrierReplay(parsedSince);
  } else {
    // Send recent 12 balls from the current loop immediately on fresh connect
    const initial = store.getBallsForLoop(matchId, activeLoopId).slice(-12);
    for (const ball of initial) {
      if (!safeWsSend(session, JSON.stringify({ type: 'ball', ...ball }), room, matchId, false)) break;
    }
    safeWsSend(
      session,
      JSON.stringify({
        type: 'replay_complete',
        matchId,
        since: 0,
        replayedCount: initial.length,
        latestSeq: Math.max(latestSeq, initial.length > 0 ? initial[initial.length - 1].seq : 0),
        loopId: activeLoopId,
      }),
      room,
      matchId,
      false
    );
  }

  broadcastPresence(matchId);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; since?: number };
      if (msg.type === 'ping') {
        safeWsSend(session, JSON.stringify({ type: 'pong', ts: Date.now() }), room, matchId, true);
      } else if (msg.type === 'sync' && typeof msg.since === 'number' && Number.isFinite(msg.since) && msg.since >= 0) {
        runBarrierReplay(msg.since);
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    room.delete(session);
    session.pending = [];
    session.replaying = false;
    broadcastPresence(matchId);
  });

  ws.on('error', () => {
    room.delete(session);
    session.pending = [];
    session.replaying = false;
    broadcastPresence(matchId);
  });
});

// --- Frontend Serving (Vite dev middleware or built dist/) ---
async function startServer() {
  try {
    await store.init();
  } catch (err) {
    console.error('[krikbuzz-live] Fatal startup error initializing database:', err instanceof Error ? err.message : err);
    process.exit(1);
  }

  demoSimulator.init();

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[krikbuzz-live] Server listening on http://0.0.0.0:${PORT} (WebSocket /ws ready)`);
    console.log(`[krikbuzz-live] Storage: ${store.getPersistenceLabel()}`);
    console.log(`[krikbuzz-live] Demo match "demo" simulator running every ${demoSimulator.getIntervalMs()}ms`);
  });
}

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  demoSimulator.pause();
  try {
    await store.close();
  } catch {
    store.flushSync();
  }
  process.exit(0);
}

process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });

void startServer();
