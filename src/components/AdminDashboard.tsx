import { useCallback, useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, StepForward, RefreshCw, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import type { AdminOverview, BallEvent, MatchSummary, ModerationLogEntry } from '../shared/types.ts';
import { MatchManagerPanel } from './MatchManagerPanel.tsx';

interface AdminDashboardProps {
  token: string | null;
  serverRole: 'fan' | 'admin' | null;
  balls: BallEvent[];
  matches: MatchSummary[];
  onMatchesChanged: (matches: MatchSummary[]) => void;
  onRequestAuth: (mode?: 'login' | 'signup') => void;
}

export function AdminDashboard({
  token,
  serverRole,
  balls,
  matches,
  onMatchesChanged,
  onRequestAuth,
}: AdminDashboardProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [logs, setLogs] = useState<ModerationLogEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(token && serverRole === 'admin'));
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [speedMs, setSpeedMs] = useState(2500);

  const hasServerAdmin = Boolean(token && serverRole === 'admin');

  const loadAll = useCallback(async () => {
    if (!token || serverRole !== 'admin') {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [ov, mod] = await Promise.all([
        api.getAdminOverview(token),
        api.getModerationLogs(token),
      ]);
      setOverview(ov);
      setLogs(mod.logs);
      setSpeedMs(ov.simulatorIntervalMs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin metrics.');
    } finally {
      setLoading(false);
    }
  }, [token, serverRole]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const sendSim = async (action: 'start' | 'pause' | 'resume' | 'reset' | 'step' | 'speed', intervalMs?: number) => {
    if (!token) {
      setError('Server JWT admin session required for simulator controls.');
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await api.controlSimulator('demo', { action, intervalMs }, token);
      setFeedback(`Simulator command "${action}" applied · Sequence #${res.seq}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Simulation command failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleModAction = async (id: string, status: 'reviewed' | 'dismissed') => {
    if (!token) return;
    try {
      const res = await api.actionModerationLog(id, status, token);
      setLogs((prev) => prev.map((l) => (l.id === id ? res.entry : l)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update moderation item.');
    }
  };

  if (loading && !overview) {
    return (
      <div className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-6 text-center text-sm text-[#655777] dark:text-[#B5AACB]">
        Loading administration console...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] drop-shadow flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#C4B5FD]" />
            Admin Dashboard
          </h2>
          <p className="text-xs text-[#E2DCF5] mt-1 drop-shadow-sm">
            Server-enforced admin controls for match simulation, moderation review, and runtime status
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/75 dark:bg-[#1C172B]/75 backdrop-blur-md text-xs font-medium text-[#201633] dark:text-[#F8FAFC] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-[10px] border border-[#C42143]/40 dark:border-[#FF6482]/40 bg-[#FF6482]/10 px-4 py-3 text-xs text-[#C42143] dark:text-[#FF6482]">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="rounded-[10px] border border-[#047857]/35 dark:border-[#34D399]/40 bg-[#34D399]/10 px-4 py-3 text-xs text-[#047857] dark:text-[#34D399]">
          {feedback}
        </div>
      )}

      {/* Server Admin Match Manager */}
      <MatchManagerPanel
        matches={matches}
        serverToken={token}
        serverRole={serverRole}
        onRequestAuth={onRequestAuth}
        onMatchesChanged={onMatchesChanged}
      />

      {!hasServerAdmin && (
        <div className="rounded-2xl border border-[#8B5CF6]/35 bg-[#EDE9FE]/75 dark:bg-[#29213D]/75 backdrop-blur-md px-4 py-2.5 text-xs text-[#201633] dark:text-[#D8CBFF]">
          Sign in with an admin account to manage matches, control the live simulator, and review chat moderation logs.
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Active WS Clients', value: overview.activeConnections },
            { label: 'Current Ball Seq', value: `#${overview.currentSeq}` },
            { label: 'Active Match Loop', value: `#${overview.currentLoopId}` },
            { label: 'Registered Fans', value: overview.registeredUsers },
            { label: 'Predictions Locked', value: overview.totalPredictions },
            { label: 'Total Ball Events', value: overview.totalBallEvents },
            { label: 'Chat Messages', value: overview.totalChatMessages },
            { label: 'Blocked Messages', value: overview.blockedMessages },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-3.5"
            >
              <div className="text-[11px] text-[#655777] dark:text-[#B5AACB]">{stat.label}</div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#201633] dark:text-[#F8FAFC] mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {hasServerAdmin && (
      <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC]">
              Simulated Match Engine (ID: demo)
            </h3>
            <p className="text-xs text-[#655777] dark:text-[#B5AACB]">
              Status:{' '}
              <strong className={overview?.simulatorRunning ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#875900] dark:text-[#FBBF24]'}>
                {overview?.simulatorRunning ? 'Running' : 'Paused'}
              </strong>{' '}
              · POST /api/matches/demo/simulate
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {overview?.simulatorRunning ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void sendSim('pause')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[#875900]/40 dark:border-[#FBBF24]/50 bg-[#FBBF24]/15 text-[#875900] dark:text-[#FBBF24] text-xs font-semibold"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void sendSim('resume')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            )}
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void sendSim('step')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[#DDD6FE] dark:border-[#342A49] text-xs font-semibold text-[#201633] dark:text-[#F8FAFC] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
            >
              <StepForward className="w-3.5 h-3.5" />
              Bowl 1 Ball
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void sendSim('reset')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] border border-[#C42143]/40 dark:border-[#FF6482]/50 bg-[#FF6482]/10 text-[#C42143] dark:text-[#FF6482] text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Match
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-[#DDD6FE] dark:border-[#342A49] flex flex-wrap items-center gap-4 text-xs">
          <label htmlFor="sim-speed" className="text-[#655777] dark:text-[#B5AACB] font-medium">
            Delivery interval: <strong className="tabular-nums text-[#201633] dark:text-[#F8FAFC]">{speedMs} ms</strong>
          </label>
          <input
            id="sim-speed"
            type="range"
            min={1000}
            max={3000}
            step={250}
            value={speedMs}
            onChange={(e) => setSpeedMs(Number(e.target.value))}
            className="w-48 accent-[#8B5CF6]"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void sendSim('speed', speedMs)}
            className="px-3 py-1.5 rounded-[8px] border border-[#DDD6FE] dark:border-[#342A49] font-medium text-[#201633] dark:text-[#F8FAFC] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
          >
            Apply Speed
          </button>
        </div>
      </section>
      )}

      {overview && (
        <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md p-4">
          <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC] mb-2.5">
            System Status (Actual Runtime)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">API Health</span>
              <span className="font-semibold text-[#047857] dark:text-[#34D399]">OK (/api/health)</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">WebSocket Hub</span>
              <span className="font-semibold text-[#047857] dark:text-[#34D399]">Online (/ws)</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">AI Provider</span>
              <span className={`font-semibold ${overview.aiConfigured ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#875900] dark:text-[#FBBF24]'}`}>
                {overview.aiConfigured ? `Gemini (${overview.aiModel})` : 'Fallback mode (key not set)'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">Storage</span>
              <span className="font-medium text-[#201633] dark:text-[#F8FAFC] text-right">{overview.persistenceMode}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">MongoDB</span>
              <span className={`font-semibold text-right ${overview.stage2Status.mongodb.startsWith('Connected') ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#875900] dark:text-[#FBBF24]'}`}>
                {overview.stage2Status.mongodb}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <span className="text-[#655777] dark:text-[#B5AACB]">Redis Pub/Sub</span>
              <span className="text-[#655777] dark:text-[#B5AACB] text-right">{overview.stage2Status.redis}</span>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85">
          <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC]">
            Chat Moderation Queue ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <div className="p-5 text-sm text-[#655777] dark:text-[#B5AACB]">
            No messages have been blocked by moderation yet.
          </div>
        ) : (
          <div className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/60">
            {logs.map((item) => (
              <div key={item.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#201633] dark:text-[#F8FAFC]">
                    {item.userName} · <span className="text-[#C42143] dark:text-[#FF6482]">{item.status}</span> · {item.source}
                  </div>
                  <div className="text-[#201633] dark:text-[#F8FAFC]/90 mt-0.5 break-words">&ldquo;{item.text}&rdquo;</div>
                  <div className="text-[#655777] dark:text-[#B5AACB] mt-0.5">{item.reason}</div>
                </div>
                {item.status === 'blocked' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleModAction(item.id, 'reviewed')}
                      className="px-2.5 py-1 rounded-[8px] border border-[#DDD6FE] dark:border-[#342A49] font-medium hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModAction(item.id, 'dismissed')}
                      className="px-2.5 py-1 rounded-[8px] border border-[#DDD6FE] dark:border-[#342A49] font-medium hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85">
          <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC]">
            Recent Ball Event Inspector
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[#655777] dark:text-[#B5AACB] bg-[#F5F3FF]/75 dark:bg-[#100D1C]/55 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85">
                <th className="py-2 px-3.5 text-left font-medium">Seq</th>
                <th className="py-2 px-2.5 text-left font-medium">Over</th>
                <th className="py-2 px-2.5 text-left font-medium">Matchup</th>
                <th className="py-2 px-2.5 text-left font-medium">Outcome</th>
                <th className="py-2 px-2.5 text-right font-medium">Score</th>
                <th className="py-2 px-3.5 text-left font-medium">Commentary Src</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/60 tabular-nums">
              {[...balls]
                .sort((a, b) => b.seq - a.seq)
                .slice(0, 12)
                .map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3.5 font-mono font-semibold text-[#201633] dark:text-[#F8FAFC]">#{b.seq}</td>
                    <td className="py-2 px-2.5 text-[#655777] dark:text-[#B5AACB]">{b.overLabel}</td>
                    <td className="py-2 px-2.5 text-[#201633] dark:text-[#F8FAFC]">
                      {b.batter} vs {b.bowler}
                    </td>
                    <td className="py-2 px-2.5 font-medium text-[#201633] dark:text-[#F8FAFC]">{b.outcome}</td>
                    <td className="py-2 px-2.5 text-right font-semibold text-[#201633] dark:text-[#F8FAFC]">
                      {b.scoreRuns}/{b.scoreWickets}
                    </td>
                    <td className="py-2 px-3.5 text-[#655777] dark:text-[#B5AACB]">{b.commentarySource}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
