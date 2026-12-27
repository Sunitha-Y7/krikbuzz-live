import type {
  AdminOverview,
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchSnapshot,
  MatchSummary,
  ModerationLogEntry,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../shared/types.ts';

export class ApiError extends Error {
  public readonly status: number;
  public readonly data: Record<string, unknown>;

  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    throw new ApiError(res.status, (json.error as string) || `Request failed (${res.status})`, json);
  }
  return json as T;
}

export const api = {
  health: () => requestJson<{ status: string }>('/api/health'),

  signup: (body: { email: string; password: string; name: string; favouriteTeam?: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMe: (token: string) => requestJson<{ user: PublicUser }>('/api/auth/me', {}, token),

  updateMe: (body: { name?: string; favouriteTeam?: string }, token: string) =>
    requestJson<{ user: PublicUser }>(
      '/api/auth/me',
      { method: 'PATCH', body: JSON.stringify(body) },
      token
    ),

  getMatches: () => requestJson<{ matches: MatchSummary[] }>('/api/matches'),

  getMatchSnapshot: (matchId: string, includeLoopBalls = false) =>
    requestJson<MatchSnapshot>(
      `/api/matches/${matchId}${includeLoopBalls ? '?includeLoopBalls=1' : ''}`
    ),

  getBallsSince: (matchId: string, since = 0) =>
    requestJson<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`),

  submitPrediction: (
    matchId: string,
    body: { innings: 1 | 2; over: number; bucket: PredictionBucket },
    token: string
  ) =>
    requestJson<{ prediction: PredictionRecord }>(
      `/api/matches/${matchId}/predictions`,
      { method: 'POST', body: JSON.stringify(body) },
      token
    ),

  getMyPredictions: (matchId: string, token: string) =>
    requestJson<{ predictions: PredictionRecord[] }>(
      `/api/matches/${matchId}/predictions/me`,
      {},
      token
    ),

  getLeaderboard: (matchId: string) =>
    requestJson<{ matchId: string; leaderboard: LeaderboardEntry[]; sampleLeaderboard?: LeaderboardEntry[] }>(
      `/api/matches/${matchId}/leaderboard`
    ),

  getChatMessages: (matchId: string) =>
    requestJson<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`),

  sendChatMessage: (matchId: string, text: string, token: string) =>
    requestJson<{ message: ChatMessage; remainingInWindow: number }>(
      `/api/matches/${matchId}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    ),

  toggleChatReaction: (matchId: string, msgId: string, emoji: string, token: string) =>
    requestJson<{ message: ChatMessage }>(
      `/api/matches/${matchId}/chat/${msgId}/react`,
      { method: 'POST', body: JSON.stringify({ emoji }) },
      token
    ),

  askMatch: (matchId: string, question: string) =>
    requestJson<{ answer: string; source: 'gemini' | 'fallback'; asOfSeq: number }>(
      `/api/matches/${matchId}/ask`,
      { method: 'POST', body: JSON.stringify({ question }) }
    ),

  controlSimulator: (
    matchId: string,
    body: { action: 'start' | 'pause' | 'resume' | 'reset' | 'step' | 'speed'; intervalMs?: number },
    token: string
  ) =>
    requestJson<{ ok: boolean; action: string; simulatorRunning: boolean; simulatorIntervalMs?: number; seq: number }>(
      `/api/matches/${matchId}/simulate`,
      { method: 'POST', body: JSON.stringify(body) },
      token
    ),

  getAdminOverview: (token: string) =>
    requestJson<AdminOverview>('/api/admin/overview', {}, token),

  getModerationLogs: (token: string) =>
    requestJson<{ logs: ModerationLogEntry[] }>('/api/admin/moderation', {}, token),

  actionModerationLog: (logId: string, status: 'reviewed' | 'dismissed', token: string) =>
    requestJson<{ entry: ModerationLogEntry }>(
      `/api/admin/moderation/${logId}/action`,
      { method: 'POST', body: JSON.stringify({ status }) },
      token
    ),

  upsertAdminMatch: (match: MatchSummary, token: string) =>
    requestJson<{ match: MatchSummary }>(
      '/api/admin/matches',
      { method: 'POST', body: JSON.stringify(match) },
      token
    ),

  deleteAdminMatch: (matchId: string, token: string) =>
    requestJson<{ ok: boolean; deletedId: string }>(
      `/api/admin/matches/${encodeURIComponent(matchId)}`,
      { method: 'DELETE' },
      token
    ),
};
