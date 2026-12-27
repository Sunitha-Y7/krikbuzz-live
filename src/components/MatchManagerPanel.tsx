import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { MatchStatus, MatchSummary } from '../shared/types.ts';
import { api, ApiError } from '../lib/api.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';

interface MatchManagerPanelProps {
  matches: MatchSummary[];
  serverToken: string | null;
  serverRole: 'fan' | 'admin' | null;
  onRequestAuth: (mode?: 'login' | 'signup') => void;
  onMatchesChanged: (matches: MatchSummary[]) => void;
}

interface MatchFormState {
  id: string;
  title: string;
  tournament: string;
  format: string;
  venue: string;
  startTime: string;
  status: MatchStatus;
  maxOvers: number;
  simulated: boolean;
  toss: string;
  statusNote: string;
  currentInnings: 1 | 2;
  innings1Score: string;
  innings2Score: string;
  team1Id: string;
  team1Name: string;
  team1Short: string;
  team1Color: string;
  team1Players: string;
  team1Bowlers: string;
  team2Id: string;
  team2Name: string;
  team2Short: string;
  team2Color: string;
  team2Players: string;
  team2Bowlers: string;
}

function emptyForm(): MatchFormState {
  const slug = `match-${Date.now().toString(36).slice(-5)}`;
  return {
    id: slug,
    title: '',
    tournament: 'Indian T20 League',
    format: 'T20',
    venue: '',
    startTime: new Date(Date.now() + 1000 * 60 * 60 * 2).toISOString().slice(0, 16),
    status: 'upcoming',
    maxOvers: 20,
    simulated: false,
    toss: 'Toss pending',
    statusNote: 'Scheduled fixture',
    currentInnings: 1,
    innings1Score: '',
    innings2Score: '',
    team1Id: 'T1',
    team1Name: '',
    team1Short: '',
    team1Color: '#8B5CF6',
    team1Players: '',
    team1Bowlers: '',
    team2Id: 'T2',
    team2Name: '',
    team2Short: '',
    team2Color: '#34D399',
    team2Players: '',
    team2Bowlers: '',
  };
}

function matchToForm(m: MatchSummary): MatchFormState {
  let localStart = '';
  try {
    localStart = new Date(m.startTime).toISOString().slice(0, 16);
  } catch {
    localStart = new Date().toISOString().slice(0, 16);
  }
  return {
    id: m.id,
    title: m.title,
    tournament: m.tournament,
    format: m.format,
    venue: m.venue,
    startTime: localStart,
    status: m.status,
    maxOvers: m.maxOvers,
    simulated: m.simulated,
    toss: m.toss,
    statusNote: m.statusNote,
    currentInnings: m.currentInnings,
    innings1Score: m.innings1Score || '',
    innings2Score: m.innings2Score || '',
    team1Id: m.teams[0].id,
    team1Name: m.teams[0].name,
    team1Short: m.teams[0].shortName,
    team1Color: m.teams[0].primaryColor,
    team1Players: m.teams[0].players.join(', '),
    team1Bowlers: m.teams[0].bowlers.join(', '),
    team2Id: m.teams[1].id,
    team2Name: m.teams[1].name,
    team2Short: m.teams[1].shortName,
    team2Color: m.teams[1].primaryColor,
    team2Players: m.teams[1].players.join(', '),
    team2Bowlers: m.teams[1].bowlers.join(', '),
  };
}

function parseList(raw: string, fallback: string[]): string[] {
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : fallback;
}

export function MatchManagerPanel({
  matches,
  serverToken,
  serverRole,
  onRequestAuth,
  onMatchesChanged,
}: MatchManagerPanelProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);
  const [form, setForm] = useState<MatchFormState>(() => emptyForm());
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const editorRef = useFocusTrap<HTMLFormElement>(editorOpen, () => setEditorOpen(false));
  const isServerAdmin = serverRole === 'admin' && Boolean(serverToken);

  const openCreate = () => {
    setForm(emptyForm());
    setEditingExisting(false);
    setError(null);
    setSuccess(null);
    setEditorOpen(true);
  };

  const openEdit = (m: MatchSummary) => {
    setForm(matchToForm(m));
    setEditingExisting(true);
    setError(null);
    setSuccess(null);
    setEditorOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isServerAdmin || !serverToken) {
      setError('Admin JWT session required to add or customize matches.');
      return;
    }

    const cleanId = form.id.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    if (!cleanId) {
      setError('Please provide a valid match ID (letters, numbers, dashes).');
      return;
    }
    const team1Name = form.team1Name.trim();
    const team2Name = form.team2Name.trim();
    if (!team1Name || !team2Name) {
      setError('Both team names are required.');
      return;
    }

    const t1Short = (form.team1Short.trim() || team1Name.slice(0, 3)).toUpperCase();
    const t2Short = (form.team2Short.trim() || team2Name.slice(0, 3)).toUpperCase();
    const existingMatch = matches.find((m) => m.id === cleanId);

    const payload: MatchSummary = {
      id: cleanId,
      title: form.title.trim() || `${team1Name} vs ${team2Name}`,
      tournament: form.tournament.trim() || 'Krikbuzz Series',
      format: form.format.trim() || 'T20',
      venue: form.venue.trim() || 'TBD Venue',
      startTime: new Date(form.startTime || Date.now()).toISOString(),
      status: form.status,
      maxOvers: Math.max(1, Math.min(50, Number(form.maxOvers) || 20)),
      simulated: form.simulated,
      toss: form.toss.trim() || 'Toss pending',
      statusNote: form.statusNote.trim() || 'Scheduled fixture',
      currentInnings: form.currentInnings,
      innings1Score: form.innings1Score.trim() || undefined,
      innings2Score: form.innings2Score.trim() || undefined,
      seq: existingMatch?.seq ?? 0,
      loopId: existingMatch?.loopId ?? 1,
      teams: [
        {
          id: (form.team1Id.trim() || t1Short).toUpperCase(),
          name: team1Name,
          shortName: t1Short,
          primaryColor: form.team1Color || '#8B5CF6',
          players: parseList(form.team1Players, [`${t1Short} Batter 1`, `${t1Short} Batter 2`]),
          bowlers: parseList(form.team1Bowlers, [`${t1Short} Bowler 1`]),
        },
        {
          id: (form.team2Id.trim() || t2Short).toUpperCase(),
          name: team2Name,
          shortName: t2Short,
          primaryColor: form.team2Color || '#34D399',
          players: parseList(form.team2Players, [`${t2Short} Batter 1`, `${t2Short} Batter 2`]),
          bowlers: parseList(form.team2Bowlers, [`${t2Short} Bowler 1`]),
        },
      ],
    };

    setSaving(true);
    try {
      const res = await api.upsertAdminMatch(payload, serverToken);
      const saved = res.match;
      const nextList = matches.some((m) => m.id === saved.id)
        ? matches.map((m) => (m.id === saved.id ? saved : m))
        : [...matches, saved];
      onMatchesChanged(nextList);
      setSuccess(`Saved "${saved.title}" to the live server.`);
      setEditorOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save match.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (matchId: string) => {
    if (!isServerAdmin || !serverToken) return;
    setError(null);
    setSuccess(null);
    setDeletingId(matchId);
    try {
      await api.deleteAdminMatch(matchId, serverToken);
      onMatchesChanged(matches.filter((m) => m.id !== matchId));
      setConfirmDeleteId(null);
      setSuccess(`Deleted match "${matchId}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete match.');
    } finally {
      setDeletingId(null);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/90 dark:bg-[#100D1C]/85 px-3 py-2 text-xs text-[#201633] dark:text-[#F8FAFC] placeholder:text-[#655777]/70 dark:placeholder:text-[#B5AACB]/60 focus:outline-none focus:ring-2 focus:ring-[#6D28D9] dark:focus:ring-[#C4B5FD] transition-colors';

  return (
    <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden">
      <div className="px-4 py-3 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC]">
            Match Manager
          </h3>
          <p className="text-xs text-[#655777] dark:text-[#B5AACB] mt-0.5">
            Create, customize, or remove fixtures via <span className="font-mono">/api/admin/matches</span> using your admin JWT session.
          </p>
        </div>
        <button
          type="button"
          disabled={!isServerAdmin}
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] text-xs font-semibold hover:bg-[#5B21B6] dark:hover:bg-[#D8CBFF] disabled:opacity-50 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Match
        </button>
      </div>

      {/* Auth Status Strip */}
      <div className="px-4 py-2 border-b border-[#EDE9FE]/80 dark:border-[#342A49]/85 bg-[#F5F3FF]/65 dark:bg-[#100D1C]/45 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span
          className={`inline-flex items-center gap-1.5 font-semibold ${
            isServerAdmin ? 'text-[#047857] dark:text-[#34D399]' : 'text-[#875900] dark:text-[#FBBF24]'
          }`}
        >
          {isServerAdmin ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
          Server Admin JWT: {isServerAdmin ? 'Active' : 'Sign in required'}
        </span>
        {!isServerAdmin && (
          <button
            type="button"
            onClick={() => onRequestAuth('login')}
            className="text-[#6D28D9] dark:text-[#C4B5FD] font-semibold hover:underline"
          >
            Sign in as Admin
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mt-4 rounded-[10px] border border-[#C42143]/40 dark:border-[#FF6482]/40 bg-[#C42143]/10 dark:bg-[#FF6482]/10 px-3.5 py-2.5 text-xs text-[#C42143] dark:text-[#FF6482]"
        >
          {error}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="mx-5 mt-4 rounded-[10px] border border-[#047857]/35 dark:border-[#34D399]/40 bg-[#34D399]/10 px-3.5 py-2.5 text-xs text-[#047857] dark:text-[#34D399]"
        >
          {success}
        </div>
      )}

      {/* Existing Matches List */}
      {matches.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#655777] dark:text-[#B5AACB]">
          No matches found yet. Use &ldquo;Add Match&rdquo; to create a fixture.
        </div>
      ) : (
        <div className="divide-y divide-[#EDE9FE]/80 dark:divide-[#342A49]/70">
          {matches.map((m) => (
            <div
              key={m.id}
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F5F3FF]/60 dark:hover:bg-[#29213D]/35 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-[#201633] dark:text-[#F8FAFC] truncate">
                    {m.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                      m.status === 'live'
                        ? 'bg-[#C42143]/10 text-[#C42143] dark:bg-[#FF6482]/15 dark:text-[#FF6482]'
                        : m.status === 'upcoming'
                          ? 'bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#29213D] dark:text-[#D8CBFF]'
                          : 'bg-[#EDE9FE]/70 text-[#655777] dark:bg-[#29213D] dark:text-[#B5AACB]'
                    }`}
                  >
                    {m.status}
                  </span>
                  <span className="text-[10px] font-mono text-[#655777] dark:text-[#B5AACB]">
                    ID: {m.id}
                  </span>
                </div>
                <div className="text-xs text-[#655777] dark:text-[#B5AACB] mt-0.5 flex flex-wrap items-center gap-2">
                  <span>{m.tournament}</span>
                  <span aria-hidden="true">·</span>
                  <span>{m.venue}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {m.format} ({m.maxOvers} ov)
                  </span>
                  {m.innings1Score && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-medium text-[#201633] dark:text-[#D8CBFF]">
                        {m.innings1Score}
                        {m.innings2Score ? ` / ${m.innings2Score}` : ''}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!isServerAdmin}
                  onClick={() => openEdit(m)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[#DDD6FE] dark:border-[#342A49] text-xs font-medium text-[#201633] dark:text-[#F8FAFC] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D] disabled:opacity-40 transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
                {m.id !== 'demo' &&
                  (confirmDeleteId === m.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingId === m.id}
                        onClick={() => void handleDelete(m.id)}
                        className="px-2.5 py-1.5 rounded-[8px] bg-[#C42143] dark:bg-[#FF6482] text-white dark:text-[#100D1C] text-xs font-semibold disabled:opacity-60"
                      >
                        {deletingId === m.id ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-[8px] border border-[#DDD6FE] dark:border-[#342A49] text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!isServerAdmin}
                      onClick={() => setConfirmDeleteId(m.id)}
                      aria-label={`Delete ${m.title}`}
                      className="p-1.5 rounded-[8px] border border-[#C42143]/35 dark:border-[#FF6482]/35 text-[#C42143] dark:text-[#FF6482] hover:bg-[#FF6482]/10 disabled:opacity-40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Match Modal */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-editor-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#100D1C]/80 p-4 overflow-y-auto"
        >
          <form
            ref={editorRef}
            tabIndex={-1}
            onSubmit={handleSave}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto kb-scroll rounded-3xl border border-[#DDD6FE]/85 dark:border-[#342A49]/90 bg-white/95 dark:bg-[#1C172B]/95 backdrop-blur-md p-5 space-y-4 my-auto outline-none"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#EDE9FE] dark:border-[#342A49]">
              <div>
                <h4
                  id="match-editor-title"
                  className="font-display text-lg font-bold text-[#201633] dark:text-[#F8FAFC]"
                >
                  {editingExisting ? `Edit Match · ${form.id}` : 'Add New Match'}
                </h4>
                <p className="text-xs text-[#655777] dark:text-[#B5AACB]">
                  Saved directly to the backend server and broadcast to connected clients.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close match editor"
                className="p-2 rounded-lg text-[#655777] dark:text-[#B5AACB] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-[10px] border border-[#C42143]/40 dark:border-[#FF6482]/40 bg-[#C42143]/10 dark:bg-[#FF6482]/10 px-3.5 py-2.5 text-xs text-[#C42143] dark:text-[#FF6482]"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mm-id" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Match ID
                </label>
                <input
                  id="mm-id"
                  type="text"
                  required
                  disabled={editingExisting}
                  value={form.id}
                  onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                  placeholder="ipl-srh-gt"
                  className={`${inputClass} disabled:opacity-60`}
                />
              </div>
              <div>
                <label htmlFor="mm-title" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Title
                </label>
                <input
                  id="mm-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Sunrisers vs Titans"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-tournament" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Tournament / Series
                </label>
                <input
                  id="mm-tournament"
                  type="text"
                  required
                  value={form.tournament}
                  onChange={(e) => setForm((f) => ({ ...f, tournament: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-venue" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Venue
                </label>
                <input
                  id="mm-venue"
                  type="text"
                  required
                  value={form.venue}
                  onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                  placeholder="Rajiv Gandhi Stadium, Hyderabad"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-status" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Status
                </label>
                <select
                  id="mm-status"
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as MatchStatus }))}
                  className={inputClass}
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="live">Live</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="mm-format" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Format
                  </label>
                  <input
                    id="mm-format"
                    type="text"
                    required
                    value={form.format}
                    onChange={(e) => setForm((f) => ({ ...f, format: e.target.value }))}
                    placeholder="T20"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="mm-overs" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Max Overs
                  </label>
                  <input
                    id="mm-overs"
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={form.maxOvers}
                    onChange={(e) => setForm((f) => ({ ...f, maxOvers: Number(e.target.value) }))}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="mm-toss" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Toss Summary
                </label>
                <input
                  id="mm-toss"
                  type="text"
                  value={form.toss}
                  onChange={(e) => setForm((f) => ({ ...f, toss: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-note" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  Status Note
                </label>
                <input
                  id="mm-note"
                  type="text"
                  value={form.statusNote}
                  onChange={(e) => setForm((f) => ({ ...f, statusNote: e.target.value }))}
                  placeholder="Starts at 7:30 PM IST"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-inn1" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  1st Innings Score (optional)
                </label>
                <input
                  id="mm-inn1"
                  type="text"
                  value={form.innings1Score}
                  onChange={(e) => setForm((f) => ({ ...f, innings1Score: e.target.value }))}
                  placeholder="194/5 (20.0)"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="mm-inn2" className="block text-[11px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                  2nd Innings Score (optional)
                </label>
                <input
                  id="mm-inn2"
                  type="text"
                  value={form.innings2Score}
                  onChange={(e) => setForm((f) => ({ ...f, innings2Score: e.target.value }))}
                  placeholder="142/3 (15.2)"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Team 1 & Team 2 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EDE9FE] dark:border-[#342A49]">
              <div className="space-y-2.5">
                <h5 className="text-xs font-bold text-[#201633] dark:text-[#D8CBFF]">Team 1</h5>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label htmlFor="mm-t1-name" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Team 1 Name
                    </label>
                    <input
                      id="mm-t1-name"
                      type="text"
                      required
                      placeholder="Name"
                      value={form.team1Name}
                      onChange={(e) => setForm((f) => ({ ...f, team1Name: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="mm-t1-short" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Code
                    </label>
                    <input
                      id="mm-t1-short"
                      type="text"
                      required
                      placeholder="SRH"
                      value={form.team1Short}
                      onChange={(e) => setForm((f) => ({ ...f, team1Short: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="flex items-end gap-2">
                  <div>
                    <label htmlFor="mm-t1-color-picker" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Accent
                    </label>
                    <input
                      id="mm-t1-color-picker"
                      type="color"
                      value={form.team1Color}
                      onChange={(e) => setForm((f) => ({ ...f, team1Color: e.target.value }))}
                      aria-label="Team 1 accent color picker"
                      className="w-9 h-8 rounded cursor-pointer border border-[#DDD6FE] dark:border-[#342A49] bg-transparent"
                    />
                  </div>
                  <div className="flex-1">
                    <label htmlFor="mm-t1-color-hex" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Color Hex
                    </label>
                    <input
                      id="mm-t1-color-hex"
                      type="text"
                      value={form.team1Color}
                      onChange={(e) => setForm((f) => ({ ...f, team1Color: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="mm-t1-players" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Team 1 Players (comma-separated)
                  </label>
                  <input
                    id="mm-t1-players"
                    type="text"
                    placeholder="Player A, Player B, Player C"
                    value={form.team1Players}
                    onChange={(e) => setForm((f) => ({ ...f, team1Players: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="mm-t1-bowlers" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Team 1 Bowlers (comma-separated)
                  </label>
                  <input
                    id="mm-t1-bowlers"
                    type="text"
                    placeholder="Bowler A, Bowler B"
                    value={form.team1Bowlers}
                    onChange={(e) => setForm((f) => ({ ...f, team1Bowlers: e.target.value }))}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <h5 className="text-xs font-bold text-[#201633] dark:text-[#D8CBFF]">Team 2</h5>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label htmlFor="mm-t2-name" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Team 2 Name
                    </label>
                    <input
                      id="mm-t2-name"
                      type="text"
                      required
                      placeholder="Name"
                      value={form.team2Name}
                      onChange={(e) => setForm((f) => ({ ...f, team2Name: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="mm-t2-short" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Code
                    </label>
                    <input
                      id="mm-t2-short"
                      type="text"
                      required
                      placeholder="GT"
                      value={form.team2Short}
                      onChange={(e) => setForm((f) => ({ ...f, team2Short: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="flex items-end gap-2">
                  <div>
                    <label htmlFor="mm-t2-color-picker" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Accent
                    </label>
                    <input
                      id="mm-t2-color-picker"
                      type="color"
                      value={form.team2Color}
                      onChange={(e) => setForm((f) => ({ ...f, team2Color: e.target.value }))}
                      aria-label="Team 2 accent color picker"
                      className="w-9 h-8 rounded cursor-pointer border border-[#DDD6FE] dark:border-[#342A49] bg-transparent"
                    />
                  </div>
                  <div className="flex-1">
                    <label htmlFor="mm-t2-color-hex" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                      Color Hex
                    </label>
                    <input
                      id="mm-t2-color-hex"
                      type="text"
                      value={form.team2Color}
                      onChange={(e) => setForm((f) => ({ ...f, team2Color: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="mm-t2-players" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Team 2 Players (comma-separated)
                  </label>
                  <input
                    id="mm-t2-players"
                    type="text"
                    placeholder="Player X, Player Y, Player Z"
                    value={form.team2Players}
                    onChange={(e) => setForm((f) => ({ ...f, team2Players: e.target.value }))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="mm-t2-bowlers" className="block text-[10px] font-medium text-[#655777] dark:text-[#B5AACB] mb-1">
                    Team 2 Bowlers (comma-separated)
                  </label>
                  <input
                    id="mm-t2-bowlers"
                    type="text"
                    placeholder="Bowler X, Bowler Y"
                    value={form.team2Bowlers}
                    onChange={(e) => setForm((f) => ({ ...f, team2Bowlers: e.target.value }))}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#EDE9FE] dark:border-[#342A49]">
              <label htmlFor="mm-simulated" className="inline-flex items-center gap-2 text-xs text-[#655777] dark:text-[#B5AACB] cursor-pointer">
                <input
                  id="mm-simulated"
                  type="checkbox"
                  checked={form.simulated}
                  onChange={(e) => setForm((f) => ({ ...f, simulated: e.target.checked }))}
                  className="accent-[#8B5CF6]"
                />
                Mark as simulated fixture
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 rounded-[10px] border border-[#DDD6FE] dark:border-[#342A49] text-xs font-semibold text-[#201633] dark:text-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-[10px] bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] text-xs font-semibold hover:bg-[#5B21B6] dark:hover:bg-[#D8CBFF] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingExisting ? 'Save Changes' : 'Create Match'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
