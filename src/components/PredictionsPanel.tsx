import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Target, Trophy } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { getOpenPredictionTarget } from '../shared/cricket.ts';
import type {
  LeaderboardEntry,
  MatchSnapshot,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../shared/types.ts';

interface PredictionsPanelProps {
  matchId: string;
  snapshot: MatchSnapshot;
  user: PublicUser | null;
  token: string | null;
  myPredictions: PredictionRecord[];
  leaderboard?: LeaderboardEntry[];
  onPredictionCreated: (record: PredictionRecord) => void;
  onRequestAuth: () => void;
  onOpenLeaderboard?: () => void;
  isOnline: boolean;
  loading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
}

const BUCKETS: Array<{
  value: PredictionBucket;
  range: string;
  title: string;
  hint: string;
  accent: string;
}> = [
  {
    value: '0-5',
    range: '0–5',
    title: 'Controlled Over',
    hint: 'Tight lines, dots, or a wicket falls.',
    accent: '#34D399',
  },
  {
    value: '6-10',
    range: '6–10',
    title: 'Balanced Over',
    hint: 'Steady strike rotation plus one boundary.',
    accent: '#C4B5FD',
  },
  {
    value: '11+',
    range: '11+',
    title: 'Explosive Over',
    hint: 'Multiple boundaries or a big six.',
    accent: '#FF6482',
  },
];

function cleanSampleLabel(entry: LeaderboardEntry): string {
  return entry.name.replace(/\s*\((Sample|Demo)\)/gi, '').trim();
}

function isSampleEntry(entry: LeaderboardEntry): boolean {
  return (
    Boolean(entry.isDemo) ||
    Boolean(entry.isTest) ||
    entry.accountType === 'sample' ||
    entry.accountType === 'test' ||
    /\((Sample|Demo)\)/i.test(entry.name) ||
    entry.userId.startsWith('demo-')
  );
}

/**
 * Full-width dark-lavender Prediction Arena.
 * Server-controlled open/locked over targeting, three prominent run buckets,
 * personal accuracy summary, prediction history table, and live standings preview.
 */
export function PredictionsPanel({
  matchId,
  snapshot,
  user,
  token,
  myPredictions,
  leaderboard = [],
  onPredictionCreated,
  onRequestAuth,
  onOpenLeaderboard,
  isOnline,
  loading = false,
  loadError = null,
  onRetry,
}: PredictionsPanelProps) {
  const active = snapshot.activeInnings;
  const openTarget = getOpenPredictionTarget(snapshot.match, active);
  const nextOverAvailable = openTarget !== null;
  const currentLoopId = snapshot.match.loopId ?? 1;
  const ballsLeftInCurrentOver = active.isComplete ? 0 : 6 - (active.legalBalls % 6);
  const currentOverNumber = Math.min(snapshot.match.maxOvers, Math.floor(active.legalBalls / 6) + 1);

  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const existingForOpenOver = useMemo(() => {
    if (!openTarget) return undefined;
    return myPredictions.find(
      (p) =>
        (p.loopId ?? currentLoopId) === currentLoopId &&
        p.innings === openTarget.innings &&
        p.over === openTarget.over
    );
  }, [myPredictions, openTarget, currentLoopId]);

  const stats = useMemo(() => {
    const scored = myPredictions.filter((p) => p.status === 'scored');
    const exact = scored.filter((p) => p.points === 10).length;
    const adjacent = scored.filter((p) => p.points === 3).length;
    const totalPoints = myPredictions.reduce((sum, p) => sum + (p.points ?? 0), 0);
    const pending = myPredictions.filter((p) => p.status === 'locked').length;
    const accuracy = scored.length > 0 ? Math.round((exact / scored.length) * 100) : 0;
    return { scored: scored.length, exact, adjacent, totalPoints, pending, accuracy };
  }, [myPredictions]);

  const realPreview = useMemo(() => {
    const competitive = leaderboard.filter((e) => !isSampleEntry(e));
    if (competitive.length > 0) return { rows: competitive.slice(0, 5), isSample: false };
    return { rows: leaderboard.slice(0, 5), isSample: true };
  }, [leaderboard]);

  const handleSubmit = async () => {
    if (!user || !token) {
      onRequestAuth();
      return;
    }
    if (!openTarget) {
      setFeedback({ type: 'error', text: 'No upcoming over is currently open for predictions.' });
      return;
    }
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'You are offline. Reconnect to submit predictions.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(
        matchId,
        {
          innings: openTarget.innings,
          over: openTarget.over,
          bucket: selectedBucket,
        },
        token
      );
      onPredictionCreated(res.prediction);
      setFeedback({
        type: 'ok',
        text: `Locked ${res.prediction.bucket} runs for Innings ${res.prediction.innings}, Over ${res.prediction.over}.`,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setFeedback({ type: 'error', text: err.message });
      } else {
        setFeedback({ type: 'error', text: 'Could not submit prediction. Please retry.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Broadcast Arena Header */}
      <header className="border-b border-[#342A49] pb-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold uppercase tracking-[-0.02em] leading-[0.92] text-[#F8FAFC]">
              Prediction Arena
            </h2>
            <span
              className={`text-xs font-bold uppercase tracking-[0.14em] tabular-nums ${
                nextOverAvailable ? 'text-[#34D399]' : 'text-[#FBBF24]'
              }`}
            >
              {nextOverAvailable ? 'Open' : 'Locked'}
            </span>
          </div>
          <p className="text-xs text-[#B5AACB]">
            {snapshot.match.title} · Free non-monetary fan poll · Outcomes lock automatically on the first delivery (including extras).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold uppercase tracking-[0.12em] tabular-nums text-[#B5AACB]">
          <span>
            <strong className="text-[#34D399] mr-1">10 PTS</strong> Exact
          </span>
          <span className="opacity-35">/</span>
          <span>
            <strong className="text-[#FBBF24] mr-1">3 PTS</strong> Adjacent
          </span>
          <span className="opacity-35">/</span>
          <span>
            <strong className="text-[#F8FAFC]/75 mr-1">0 PTS</strong> Miss
          </span>
        </div>
      </header>

      {/* Match Context & Personal Stats Strip */}
      <section aria-label="Prediction status metrics" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border border-[#342A49] bg-[#1C172B] divide-x divide-y xl:divide-y-0 divide-[#342A49]">
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Current Score</div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-[#F8FAFC] mt-1">
            {active.battingTeam.shortName} {active.runs}/{active.wickets}
          </div>
          <div className="text-[11px] text-[#B5AACB] tabular-nums">
            Inn {active.innings} · {active.overs}/{snapshot.match.maxOvers} ov
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Target Over</div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-[#C4B5FD] mt-1">
            {openTarget ? `Inn ${openTarget.innings} · Ov ${openTarget.over}` : 'Closed'}
          </div>
          <div className="text-[11px] text-[#B5AACB] tabular-nums">
            {openTarget
              ? ballsLeftInCurrentOver > 0
                ? `${ballsLeftInCurrentOver} legal ball${ballsLeftInCurrentOver === 1 ? '' : 's'} left in Ov ${currentOverNumber}`
                : 'Open before first ball'
              : snapshot.match.status === 'completed'
                ? 'Match completed'
                : 'Waiting for next innings'}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Your Points</div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-[#F8FAFC] mt-1">
            {user ? stats.totalPoints : '—'}
          </div>
          <div className="text-[11px] text-[#B5AACB] tabular-nums">
            {user ? `${stats.pending} pending` : 'Sign in to track'}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Exact Hits</div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-[#34D399] mt-1">
            {user ? stats.exact : '—'}
          </div>
          <div className="text-[11px] text-[#B5AACB] tabular-nums">
            {user ? `${stats.adjacent} adjacent` : '10 pts each'}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Accuracy</div>
          <div className="font-display text-2xl font-extrabold tabular-nums text-[#F8FAFC] mt-1">
            {user ? `${stats.accuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-[#B5AACB] tabular-nums">
            {user ? `${stats.scored} scored` : 'Exact / scored'}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Window State</div>
          <div
            className={`font-display text-2xl font-extrabold uppercase mt-1 ${
              existingForOpenOver
                ? 'text-[#34D399]'
                : nextOverAvailable
                  ? 'text-[#C4B5FD]'
                  : 'text-[#FBBF24]'
            }`}
          >
            {existingForOpenOver ? 'Picked' : nextOverAvailable ? 'Open' : 'Locked'}
          </div>
          <div className="text-[11px] text-[#B5AACB]">
            Server-verified lock
          </div>
        </div>
      </section>

      {/* Main Two-Column Arena + Leaderboard Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* Bucket Picker */}
          <section aria-label="Next-over run bucket selector" className="border border-[#342A49] bg-[#1C172B]">
            <div className="px-5 py-3.5 border-b border-[#342A49] bg-[#141023] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Target className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />
                <h3 className="font-display text-xl font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                  {openTarget
                    ? `Predict Innings ${openTarget.innings} · Over ${openTarget.over}`
                    : 'Prediction Window Closed'}
                </h3>
              </div>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#B5AACB] tabular-nums">
                {openTarget
                  ? ballsLeftInCurrentOver > 0
                    ? `Locks in ${ballsLeftInCurrentOver} ball${ballsLeftInCurrentOver === 1 ? '' : 's'}`
                    : 'Open now'
                  : 'Next over unavailable'}
              </span>
            </div>

            <div className="p-5 space-y-5">
              {existingForOpenOver && openTarget ? (
                <div className="border border-[#34D399]/50 bg-[#100D1C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <Lock className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-display text-2xl font-extrabold uppercase tracking-wide text-[#F8FAFC] tabular-nums">
                        Locked: {existingForOpenOver.bucket} Runs
                      </div>
                      <p className="text-xs text-[#B5AACB] mt-1">
                        Innings {existingForOpenOver.innings}, Over {existingForOpenOver.over} will be scored automatically once the over completes.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#34D399] shrink-0">
                    Awaiting Over Result
                  </span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 border border-[#342A49] divide-y md:divide-y-0 md:divide-x divide-[#342A49]">
                    {BUCKETS.map((b) => {
                      const isSelected = selectedBucket === b.value;
                      return (
                        <button
                          key={b.value}
                          type="button"
                          disabled={!nextOverAvailable || !isOnline}
                          onClick={() => setSelectedBucket(b.value)}
                          aria-pressed={isSelected}
                          className={`relative p-5 sm:p-6 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4B5FD] disabled:opacity-45 disabled:cursor-not-allowed ${
                            isSelected ? 'bg-[#29213D]' : 'bg-[#141023] hover:bg-[#201A32]'
                          }`}
                        >
                          <div
                            aria-hidden="true"
                            className="h-[3px] w-full absolute top-0 left-0 right-0"
                            style={{ backgroundColor: isSelected ? b.accent : 'transparent' }}
                          />
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums leading-none"
                              style={{ color: isSelected ? b.accent : '#F8FAFC' }}
                            >
                              {b.range}
                            </span>
                            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB]">
                              Runs
                            </span>
                          </div>
                          <div className="font-display text-lg font-bold uppercase tracking-wide text-[#F8FAFC] mt-3">
                            {b.title}
                          </div>
                          <p className="text-xs text-[#B5AACB] mt-1 leading-relaxed">{b.hint}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                    <p className="text-xs text-[#B5AACB]">
                      {!isOnline
                        ? 'Offline — reconnect to submit a prediction.'
                        : !nextOverAvailable
                          ? 'Predictions reopen automatically when the next eligible live over starts.'
                          : 'One prediction per user per over. Locked server-side against the active match loop.'}
                    </p>
                    <button
                      type="button"
                      disabled={submitting || (!nextOverAvailable && Boolean(user)) || !isOnline}
                      onClick={() => void handleSubmit()}
                      className="px-6 min-h-[44px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      {!user
                        ? 'Sign In to Predict'
                        : submitting
                          ? 'Locking Call...'
                          : `Lock ${selectedBucket} Runs`}
                    </button>
                  </div>
                </>
              )}

              {feedback && (
                <div
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`px-4 py-3 text-xs font-medium border ${
                    feedback.type === 'ok'
                      ? 'border-[#34D399]/50 bg-[#100D1C] text-[#34D399]'
                      : 'border-[#FF6482]/50 bg-[#100D1C] text-[#FF6482]'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </div>
          </section>

          {/* Prediction History Table */}
          <section aria-label="Prediction history" className="border border-[#342A49] bg-[#1C172B]">
            <div className="px-5 py-3 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                Prediction History
              </h3>
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] tabular-nums">
                {myPredictions.length} {myPredictions.length === 1 ? 'Call' : 'Calls'}
              </span>
            </div>

            {!user ? (
              <div className="px-6 py-10 text-center space-y-3">
                <p className="text-sm text-[#B5AACB]">
                  Sign in to lock next-over calls and track your accuracy across the match.
                </p>
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF]"
                >
                  Sign In / Create Account
                </button>
              </div>
            ) : loadError ? (
              <div role="alert" className="px-6 py-8 text-center text-xs text-[#FF6482] space-y-3">
                <p>{loadError}</p>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="px-4 min-h-[38px] bg-[#FF6482] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-wider"
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : loading && myPredictions.length === 0 ? (
              <div aria-busy="true" className="px-6 py-10 text-center text-sm text-[#B5AACB]">
                Loading your prediction history...
              </div>
            ) : myPredictions.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-[#B5AACB]">
                {openTarget
                  ? `No calls locked yet. Select a run bucket for Innings ${openTarget.innings}, Over ${openTarget.over} above.`
                  : 'No predictions recorded for this match yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto kb-scroll">
                <table className="w-full text-sm min-w-[520px]">
                  <thead>
                    <tr className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] border-b border-[#342A49] bg-[#100D1C]">
                      <th className="py-2.5 px-5 text-left">Over</th>
                      <th className="py-2.5 px-4 text-left">Your Pick</th>
                      <th className="py-2.5 px-4 text-left">Actual Result</th>
                      <th className="py-2.5 px-4 text-left">Status</th>
                      <th className="py-2.5 px-5 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#342A49] tabular-nums">
                    {myPredictions.map((p) => (
                      <tr key={p.id} className="hover:bg-[#231D36] transition-colors">
                        <td className="py-3 px-5 font-semibold text-[#F8FAFC]">
                          Inn {p.innings} · Ov {p.over}
                        </td>
                        <td className="py-3 px-4 font-display text-base font-bold text-[#C4B5FD]">
                          {p.bucket} runs
                        </td>
                        <td className="py-3 px-4 text-[#B5AACB]">
                          {p.status === 'scored'
                            ? `${p.actualRuns} runs (${p.actualBucket})`
                            : 'Awaiting completion'}
                        </td>
                        <td className="py-3 px-4">
                          {p.status === 'scored' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34D399]">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Scored
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              Locked
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right font-display text-lg font-extrabold">
                          {p.status === 'scored' ? (
                            <span
                              className={
                                p.points === 10
                                  ? 'text-[#34D399]'
                                  : p.points === 3
                                    ? 'text-[#FBBF24]'
                                    : 'text-[#B5AACB]'
                              }
                            >
                              +{p.points}
                            </span>
                          ) : (
                            <span className="text-xs font-sans font-medium text-[#B5AACB]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Live Standings Preview */}
        <aside className="xl:col-span-4 border border-[#342A49] bg-[#1C172B]">
          <div className="px-5 py-3.5 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                {realPreview.isSample ? 'Sample Standings' : 'Top Predictors'}
              </h3>
            </div>
            {onOpenLeaderboard && (
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD] hover:underline whitespace-nowrap"
              >
                Full Board
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {realPreview.rows.length === 0 ? (
            <div className="px-5 py-8 text-xs text-[#B5AACB]">
              Standings populate automatically once an over completes and predictions are scored.
            </div>
          ) : (
            <ol className="divide-y divide-[#342A49]">
              {realPreview.rows.map((entry, idx) => {
                const isMe = user && entry.userId === user.id;
                return (
                  <li
                    key={entry.userId}
                    className={`px-5 py-3.5 flex items-center justify-between gap-3 tabular-nums ${
                      isMe ? 'bg-[#29213D]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-display text-xl font-extrabold w-7 shrink-0 ${
                          idx === 0 ? 'text-[#FBBF24]' : idx === 1 ? 'text-[#CBD5E1]' : 'text-[#C4B5FD]'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span
                        className="w-7 h-7 flex items-center justify-center text-[10px] font-extrabold text-[#100D1C] shrink-0"
                        style={{ backgroundColor: entry.avatarColor }}
                        aria-hidden="true"
                      >
                        {cleanSampleLabel(entry).slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#F8FAFC] truncate">
                          {cleanSampleLabel(entry)}
                          {isMe && <span className="ml-1.5 text-[10px] uppercase text-[#34D399]">You</span>}
                        </div>
                        <div className="text-[11px] text-[#B5AACB]">
                          {entry.correctPredictions}/{entry.totalPredictions} exact · {entry.accuracy}%
                        </div>
                      </div>
                    </div>
                    <div className="font-display text-xl font-extrabold text-[#F8FAFC] shrink-0">
                      {entry.totalPoints}
                      <span className="text-[10px] font-sans font-semibold text-[#B5AACB] ml-1">pts</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {realPreview.isSample && realPreview.rows.length > 0 && (
            <div className="px-5 py-2.5 border-t border-[#342A49] bg-[#141023] text-[10px] text-[#B5AACB]">
              Neutral sample preview accounts shown until real fans record scored predictions.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
