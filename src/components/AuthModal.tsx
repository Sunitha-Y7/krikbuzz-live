import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import type { PublicUser } from '../shared/types.ts';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

const TEAMS = ['IND', 'AUS', 'MI', 'CSK', 'RCB', 'KKR', 'SRH', 'DC', 'RR', 'PBKS', 'GT', 'LSG'];

export function AuthModal({ open, initialMode = 'login', onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [favouriteTeam, setFavouriteTeam] = useState('IND');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modalRef = useFocusTrap<HTMLDivElement>(open, onClose);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode, open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    }

    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();

      if (mode === 'login') {
        const res = await api.login({ email: normalizedEmail, password });
        onAuthenticated(res.token, res.user);
        onClose();
      } else {
        const res = await api.signup({
          email: normalizedEmail,
          password,
          name: name.trim(),
          favouriteTeam,
        });
        onAuthenticated(res.token, res.user);
        onClose();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach the server. Please check your connection and retry.');
      }
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-[10px] border border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF] dark:bg-[#100D1C] px-3.5 py-2.5 text-sm text-[#201633] dark:text-[#F8FAFC] placeholder:text-[#655777]/70 dark:placeholder:text-[#B5AACB]/60 focus:outline-none focus:ring-2 focus:ring-[#6D28D9] dark:focus:ring-[#C4B5FD] transition-colors';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#100D1C]/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-3xl border border-[#DDD6FE]/85 dark:border-[#342A49]/90 bg-white/95 dark:bg-[#1C172B]/95 backdrop-blur-md p-5 shadow-md outline-none"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]"
            >
              {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create fan account'}
            </h2>
            <p className="text-xs text-[#655777] dark:text-[#B5AACB] mt-1">
              Sign in with your account to lock predictions, join fan chat, and track your rank.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-[10px] text-[#655777] dark:text-[#B5AACB] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D] hover:text-[#201633] dark:hover:text-[#F8FAFC] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#EDE9FE] dark:bg-[#100D1C] mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white dark:bg-[#29213D] text-[#201633] dark:text-[#F8FAFC]'
                : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-[8px] transition-colors whitespace-nowrap ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#29213D] text-[#201633] dark:text-[#F8FAFC]'
                : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-medium text-[#201633] dark:text-[#D8CBFF] mb-1.5"
              >
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-[#201633] dark:text-[#D8CBFF] mb-1.5"
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-[#201633] dark:text-[#D8CBFF] mb-1.5"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className={inputClass}
            />
          </div>

          {mode === 'signup' && (
            <>
              <div>
                <label
                  htmlFor="auth-confirm"
                  className="block text-xs font-medium text-[#201633] dark:text-[#D8CBFF] mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="auth-team"
                  className="block text-xs font-medium text-[#201633] dark:text-[#D8CBFF] mb-1.5"
                >
                  Favourite Team
                </label>
                <select
                  id="auth-team"
                  value={favouriteTeam}
                  onChange={(e) => setFavouriteTeam(e.target.value)}
                  className={inputClass}
                >
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {error && (
            <div
              className="rounded-[10px] border border-[#C42143]/40 dark:border-[#FF6482]/40 bg-[#C42143]/10 dark:bg-[#FF6482]/10 px-3 py-2.5 text-xs text-[#C42143] dark:text-[#FF6482]"
              role="alert"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-[10px] bg-[#6D28D9] text-white hover:bg-[#5B21B6] dark:bg-[#C4B5FD] dark:text-[#100D1C] dark:hover:bg-[#D8CBFF] py-2.5 text-sm font-semibold disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Fan Account'}
          </button>
        </form>

        <div className="mt-4 pt-4 border-t border-[#DDD6FE] dark:border-[#342A49] flex items-start gap-2 text-[11px] text-[#655777] dark:text-[#B5AACB]">
          <ShieldCheck className="w-4 h-4 shrink-0 text-[#047857] dark:text-[#34D399] mt-0.5" />
          <p>
            Passwords are hashed with scrypt and sessions use signed server Bearer JWT tokens.
          </p>
        </div>
      </div>
    </div>
  );
}
