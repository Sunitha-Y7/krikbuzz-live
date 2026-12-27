import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Edit3, LogOut, ShieldCheck, Volume2, VolumeX, X } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import type {
  LeaderboardEntry,
  NotificationPrefs,
  PredictionRecord,
  PublicUser,
} from '../shared/types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface ProfileViewProps {
  user: PublicUser | null;
  token: string | null;
  onRequestAuth: (mode?: 'login' | 'signup') => void;
  onLogout: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onOpenAdmin: () => void;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  notifPrefs: NotificationPrefs;
  notifPermission: NotificationPermission | 'unsupported';
  onRequestNotifPermission: () => Promise<NotificationPermission | 'unsupported'>;
  onToggleNotifPref: (key: keyof NotificationPrefs) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

const TEAMS = ['IND', 'AUS', 'MI', 'CSK', 'RCB', 'KKR', 'SRH', 'DC', 'RR', 'PBKS', 'GT', 'LSG'];

/**
 * Full-width dark-lavender Fan Performance Centre.
 * Includes inline profile editing (display name & favourite team), real prediction stats,
 * competitive fan rank, audio/alert controls, PWA install option, and session controls.
 */
export function ProfileView({
  user,
  token,
  onRequestAuth,
  onLogout,
  onUserUpdated,
  onOpenAdmin,
  myPredictions,
  leaderboard,
  notifPrefs,
  notifPermission,
  onRequestNotifPermission,
  onToggleNotifPref,
  soundEnabled,
  onToggleSound,
}: ProfileViewProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(user?.name ?? '');
  const [draftTeam, setDraftTeam] = useState(user?.favouriteTeam ?? 'IND');
  const [saving, setSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraftName(user?.name ?? '');
    setDraftTeam(user?.favouriteTeam ?? 'IND');
  }, [user?.name, user?.favouriteTeam]);

  const competitiveBoard = useMemo(
    () =>
      leaderboard.filter(
        (e) =>
          !e.isDemo &&
          !e.isTest &&
          e.accountType !== 'sample' &&
          e.accountType !== 'test' &&
          !e.userId.startsWith('demo-')
      ),
    [leaderboard]
  );
  const myCompetitiveRank = useMemo(() => {
    if (!user) return null;
    const idx = competitiveBoard.findIndex((e) => e.userId === user.id);
    if (idx < 0) return null;
    return { rank: idx + 1, entry: competitiveBoard[idx], totalFans: competitiveBoard.length };
  }, [user, competitiveBoard]);

  const stats = useMemo(() => {
    const totalPoints = myPredictions.reduce((sum, p) => sum + (p.points ?? 0), 0);
    const scored = myPredictions.filter((p) => p.status === 'scored');
    const exact = scored.filter((p) => p.points === 10).length;
    const adjacent = scored.filter((p) => p.points === 3).length;
    const pending = myPredictions.filter((p) => p.status === 'locked').length;
    const accuracy = scored.length > 0 ? Math.round((exact / scored.length) * 100) : 0;
    return { totalPoints, scored: scored.length, exact, adjacent, pending, accuracy, total: myPredictions.length };
  }, [myPredictions]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    const trimmed = draftName.trim();
    if (trimmed.length < 2) {
      setProfileFeedback({ type: 'error', text: 'Display name must be at least 2 characters.' });
      return;
    }
    setSaving(true);
    setProfileFeedback(null);
    try {
      const res = await api.updateMe({ name: trimmed, favouriteTeam: draftTeam }, token);
      onUserUpdated(res.user);
      setEditing(false);
      setProfileFeedback({ type: 'ok', text: 'Profile updated.' });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTeamQuickChange = async (team: string) => {
    if (!token || !user) return;
    setSaving(true);
    setProfileFeedback(null);
    try {
      const res = await api.updateMe({ favouriteTeam: team }, token);
      onUserUpdated(res.user);
      setProfileFeedback({ type: 'ok', text: `Favourite team set to ${team}.` });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to update team.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full space-y-6 pt-1">
      {/* Header */}
      <header className="border-b border-[#342A49] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[#F8FAFC]">
            Profile
          </h1>
          <p className="text-xs text-[#B5AACB]">
            Your fan identity, prediction statistics, broadcast audio preferences, and app installation options.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton compact />
          {user && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-4 min-h-[38px] border border-[#342A49] text-xs font-bold uppercase tracking-[0.1em] text-[#F8FAFC] hover:border-[#FF6482] hover:text-[#FF6482] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          )}
        </div>
      </header>

      {/* Signed-Out Prompt OR Fan Identity & KPI Band */}
      {!user ? (
        <section className="border border-[#342A49] bg-[#1C172B] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-3xl font-extrabold uppercase tracking-tight text-[#F8FAFC]">
              Create Your Fan Performance Profile
            </h2>
            <p className="text-sm text-[#B5AACB] leading-relaxed">
              Sign in to lock next-over predictions, climb the competitive fan leaderboard, save your favourite team, and participate in moderated match chat.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onRequestAuth('login')}
              className="px-6 min-h-[44px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onRequestAuth('signup')}
              className="px-6 min-h-[44px] border border-[#342A49] text-[#F8FAFC] font-display text-sm font-extrabold uppercase tracking-[0.12em] hover:border-[#C4B5FD] hover:text-[#C4B5FD] transition-colors"
            >
              Create Account
            </button>
          </div>
        </section>
      ) : (
        <section className="border border-[#342A49] bg-[#1C172B]">
          {/* Identity Row */}
          <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-[#342A49]">
            <div className="flex items-center gap-4 min-w-0">
              <div
                className="w-16 h-16 flex items-center justify-center font-display text-2xl font-extrabold text-[#100D1C] shrink-0"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-wide text-[#F8FAFC] truncate">
                    {user.name}
                  </h2>
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C4B5FD]">
                    {user.role}
                  </span>
                </div>
                <div className="text-xs text-[#B5AACB] mt-0.5 truncate">
                  {user.email} · Team: <strong className="text-[#F8FAFC]">{user.favouriteTeam}</strong>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {!editing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setProfileFeedback(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[40px] border border-[#342A49] text-xs font-bold uppercase tracking-[0.1em] text-[#F8FAFC] hover:border-[#C4B5FD] hover:text-[#C4B5FD] transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit Profile
                </button>
              )}
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[40px] bg-[#C4B5FD] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  Admin Dashboard
                </button>
              )}
            </div>
          </div>

          {/* Inline Profile Editor */}
          {editing && (
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="p-5 sm:p-6 bg-[#141023] border-b border-[#342A49] grid grid-cols-1 md:grid-cols-[1fr_200px_auto] gap-4 items-end"
            >
              <div>
                <label htmlFor="profile-name" className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] mb-1.5">
                  Display Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={60}
                  className="w-full min-h-[42px] px-3 bg-[#100D1C] border border-[#342A49] text-sm text-[#F8FAFC] focus:outline-none focus:border-[#C4B5FD]"
                />
              </div>
              <div>
                <label htmlFor="profile-team-edit" className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] mb-1.5">
                  Favourite Team
                </label>
                <select
                  id="profile-team-edit"
                  value={draftTeam}
                  onChange={(e) => setDraftTeam(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-[#100D1C] border border-[#342A49] text-sm font-semibold text-[#F8FAFC] focus:outline-none focus:border-[#C4B5FD]"
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-xs font-extrabold uppercase tracking-[0.12em] hover:bg-[#D8CBFF] disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setDraftName(user.name);
                    setDraftTeam(user.favouriteTeam);
                  }}
                  className="inline-flex items-center gap-1 px-4 min-h-[42px] border border-[#342A49] text-xs font-bold uppercase tracking-[0.1em] text-[#B5AACB] hover:text-[#F8FAFC]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </form>
          )}

          {profileFeedback && (
            <div
              role={profileFeedback.type === 'error' ? 'alert' : 'status'}
              className={`px-5 py-2.5 text-xs font-medium border-b border-[#342A49] ${
                profileFeedback.type === 'ok'
                  ? 'bg-[#100D1C] text-[#34D399]'
                  : 'bg-[#100D1C] text-[#FF6482]'
              }`}
            >
              {profileFeedback.text}
            </div>
          )}

          {/* Performance KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-[#342A49] tabular-nums">
            <div className="p-4 sm:p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Total Points</div>
              <div className="font-display text-3xl font-extrabold text-[#F8FAFC] mt-1">{stats.totalPoints}</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Accuracy</div>
              <div className="font-display text-3xl font-extrabold text-[#34D399] mt-1">{stats.accuracy}%</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Fan Rank</div>
              <div className="font-display text-3xl font-extrabold text-[#C4B5FD] mt-1">
                {myCompetitiveRank ? `#${myCompetitiveRank.rank}` : '—'}
              </div>
              {myCompetitiveRank && (
                <div className="text-[10px] text-[#B5AACB]">of {myCompetitiveRank.totalFans} ranked</div>
              )}
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Exact Hits</div>
              <div className="font-display text-3xl font-extrabold text-[#F8FAFC] mt-1">{stats.exact}</div>
              <div className="text-[10px] text-[#B5AACB]">{stats.adjacent} adjacent</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB]">Predictions</div>
              <div className="font-display text-3xl font-extrabold text-[#F8FAFC] mt-1">{stats.total}</div>
              <div className="text-[10px] text-[#B5AACB]">{stats.pending} pending</div>
            </div>
            <div className="p-4 sm:p-5">
              <label htmlFor="fav-team-quick" className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] mb-1.5">
                Favourite Team
              </label>
              <select
                id="fav-team-quick"
                disabled={saving}
                value={user.favouriteTeam}
                onChange={(e) => void handleTeamQuickChange(e.target.value)}
                className="w-full min-h-[36px] bg-[#100D1C] border border-[#342A49] px-2.5 text-sm font-bold text-[#F8FAFC] focus:outline-none focus:border-[#C4B5FD]"
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      )}

      {/* Full-Width Settings & Recent Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Notifications & Broadcast Audio */}
        <section aria-label="Broadcast alerts and audio" className="lg:col-span-5 border border-[#342A49] bg-[#1C172B]">
          <div className="px-5 py-3.5 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-3">
            <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[#F8FAFC] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#C4B5FD]" aria-hidden="true" />
              Alerts &amp; Stadium Audio
            </h3>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void onRequestNotifPermission()}
                className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#C4B5FD] hover:underline whitespace-nowrap"
              >
                Enable Browser Alerts
              </button>
            )}
            {notifPermission === 'granted' && (
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#34D399]">
                Granted
              </span>
            )}
            {notifPermission === 'denied' && (
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#FF6482]">
                Blocked
              </span>
            )}
          </div>

          <div className="divide-y divide-[#342A49]">
            <label className="px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#231D36] transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#C4B5FD] shrink-0" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#B5AACB] shrink-0" aria-hidden="true" />
                )}
                <div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">Stadium Sound Effects</div>
                  <div className="text-[11px] text-[#B5AACB]">Applause and announcer calls for 4s, 6s, and wickets</div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={onToggleSound}
                className="w-4 h-4 accent-[#8B5CF6] shrink-0"
              />
            </label>

            {(
              [
                ['wickets', 'Wickets', 'Alert whenever a wicket falls live'],
                ['milestones', '50s & 100s Milestones', 'Celebrate half-centuries and centuries'],
                ['inningsEnd', 'Innings Completion', 'Summary alert at the innings break'],
                ['matchResult', 'Match Result & Reminders', 'Final result and scheduled fixture alerts'],
                ['predictions', 'Prediction Scores', 'Notify when your over call is scored'],
              ] as Array<[keyof NotificationPrefs, string, string]>
            ).map(([key, label, hint]) => (
              <label
                key={key}
                className="px-5 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#231D36] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F8FAFC]">{label}</div>
                  <div className="text-[11px] text-[#B5AACB]">{hint}</div>
                </div>
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  onChange={() => onToggleNotifPref(key)}
                  className="w-4 h-4 accent-[#8B5CF6] shrink-0"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Recent Prediction Calls & App Info */}
        <section aria-label="Recent predictions and app installation" className="lg:col-span-7 space-y-6">
          <div className="border border-[#342A49] bg-[#1C172B]">
            <div className="px-5 py-3.5 border-b border-[#342A49] bg-[#141023] flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                Recent Prediction Calls
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B5AACB] tabular-nums">
                {stats.scored} scored · {stats.pending} pending
              </span>
            </div>

            {!user || myPredictions.length === 0 ? (
              <div className="px-5 py-8 text-sm text-[#B5AACB]">
                {user
                  ? 'No predictions recorded yet. Open the Prediction Arena during a live over to lock your first call.'
                  : 'Sign in to review your scored and pending prediction history.'}
              </div>
            ) : (
              <div className="divide-y divide-[#342A49] tabular-nums">
                {myPredictions.slice(0, 8).map((p) => (
                  <div key={p.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="font-semibold text-[#F8FAFC]">
                        Inn {p.innings} · Ov {p.over} — Picked <span className="text-[#C4B5FD]">{p.bucket} runs</span>
                      </div>
                      <div className="text-[11px] text-[#B5AACB]">
                        {p.status === 'scored'
                          ? `Actual: ${p.actualRuns} runs (${p.actualBucket})`
                          : 'Locked · awaiting over completion'}
                      </div>
                    </div>
                    <div className="font-display text-lg font-extrabold">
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
                          +{p.points} pts
                        </span>
                      ) : (
                        <span className="text-xs font-sans font-semibold text-[#FBBF24]">Pending</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-[#342A49] bg-[#1C172B] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="font-display text-base font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                Broadcast App &amp; Display
              </div>
              <p className="text-xs text-[#B5AACB] mt-0.5">
                Runs exclusively in Midnight Lavender dark mode for optimal live-score contrast. Cached scorecards stay available offline.
              </p>
            </div>
            <PWAInstallButton />
          </div>
        </section>
      </div>
    </div>
  );
}
