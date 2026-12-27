import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, Send, ShieldAlert, Users } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import type { ChatMessage, PublicUser } from '../shared/types.ts';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  onlineCount: number;
  user: PublicUser | null;
  token: string | null;
  onRequestAuth: () => void;
  isOnline: boolean;
  loading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
}

const REACTIONS = ['🔥', '🏏', '👍', '👏', '😮'];

export function FanChatPanel({
  matchId,
  messages,
  onlineCount,
  user,
  token,
  onRequestAuth,
  isOnline,
  loading = false,
  loadError = null,
  onRetry,
}: FanChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'warn'; text: string } | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const prevLenRef = useRef(messages.length);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    atBottomRef.current = isNearBottom;
    if (isNearBottom) setUnreadCount(0);
  };

  useEffect(() => {
    const delta = messages.length - prevLenRef.current;
    prevLenRef.current = messages.length;
    if (delta <= 0) return;

    if (atBottomRef.current && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    } else {
      setUnreadCount((c) => c + delta);
    }
  }, [messages.length]);

  const jumpToLatest = () => {
    if (listRef.current) {
      listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    }
    setUnreadCount(0);
    atBottomRef.current = true;
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequestAuth();
      return;
    }
    if (!isOnline) {
      setNotice({ type: 'warn', text: 'Offline — reconnect to send chat messages.' });
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setNotice(null);
    try {
      await api.sendChatMessage(matchId, trimmed, token);
      setText('');
      atBottomRef.current = true;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setNotice({ type: 'error', text: `Blocked by moderation: ${err.message}` });
        } else if (err.status === 429) {
          setNotice({ type: 'warn', text: err.message });
        } else {
          setNotice({ type: 'error', text: err.message });
        }
      } else {
        setNotice({ type: 'error', text: 'Message could not be sent. Please retry.' });
      }
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!user || !token) {
      onRequestAuth();
      return;
    }
    try {
      await api.toggleChatReaction(matchId, msgId, emoji, token);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not update reaction. Please retry.',
      });
    }
  };

  return (
    <section className="relative rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md overflow-hidden flex flex-col h-[500px]">
      <div className="px-3.5 py-2.5 border-b border-[#DDD6FE] dark:border-[#342A49] flex items-center justify-between gap-2 bg-[#F5F3FF]/70 dark:bg-[#100D1C]/50">
        <div>
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
            Live Fan Chat
          </h3>
          <p className="text-[11px] text-[#655777] dark:text-[#B5AACB]">
            Moderated room · Limit 5 messages per 10 seconds
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-[#655777] dark:text-[#B5AACB] tabular-nums">
          <Users className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" />
          <span>{onlineCount} connected</span>
        </div>
      </div>

      <div
        ref={listRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto kb-scroll p-3 space-y-2.5"
      >
        {loading && messages.length === 0 ? (
          <div aria-busy="true" className="h-full flex items-center justify-center text-sm text-[#655777] dark:text-[#B5AACB]">
            Loading fan chat...
          </div>
        ) : loadError && messages.length === 0 ? (
          <div role="alert" className="h-full flex flex-col items-center justify-center gap-3 text-center text-xs text-[#C42143] dark:text-[#FF6482]">
            <span>{loadError}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-3.5 py-1.5 rounded-lg bg-[#C42143] text-white dark:bg-[#FF6482] dark:text-[#100D1C] font-semibold"
              >
                Retry
              </button>
            )}
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-[#655777] dark:text-[#B5AACB]">
            No messages yet. Start the match conversation.
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="flex items-start gap-3">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                style={{ backgroundColor: m.userAvatarColor }}
                aria-hidden="true"
              >
                {m.userName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[#201633] dark:text-[#F8FAFC]">
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="text-[10px] font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
                      Admin
                    </span>
                  )}
                  <span className="text-[10px] text-[#655777] dark:text-[#B5AACB] tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm text-[#201633] dark:text-[#F8FAFC]/90 mt-0.5 break-words">{m.text}</p>
                <div className="flex items-center flex-wrap gap-1.5 mt-2">
                  {REACTIONS.map((emoji) => {
                    const count = m.reactions?.[emoji]?.length ?? 0;
                    const reacted = user ? m.reactions?.[emoji]?.includes(user.id) : false;
                    if (count === 0 && !reacted) {
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleReact(m.id, emoji)}
                          aria-label={`React with ${emoji}`}
                          className="text-xs px-1.5 py-0.5 rounded opacity-50 hover:opacity-100 hover:bg-[#EDE9FE] dark:hover:bg-[#29213D] transition-opacity"
                        >
                          {emoji}
                        </button>
                      );
                    }
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleReact(m.id, emoji)}
                        className={`text-xs px-2 py-0.5 rounded-full border tabular-nums transition-colors ${
                          reacted
                            ? 'border-[#6D28D9] bg-[#EDE9FE] text-[#6D28D9] dark:border-[#C4B5FD] dark:bg-[#29213D] dark:text-[#F8FAFC]'
                            : 'border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF] dark:bg-[#100D1C] text-[#655777] dark:text-[#B5AACB]'
                        }`}
                      >
                        {emoji} {count}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {unreadCount > 0 && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-20 right-4 inline-flex items-center gap-1.5 rounded-full bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] px-3 py-1.5 text-xs font-semibold transition-colors"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          {unreadCount} new
        </button>
      )}

      {notice && (
        <div
          role="alert"
          className={`mx-4 mb-2 rounded-[10px] px-3 py-2 text-xs flex items-start gap-2 border ${
            notice.type === 'error'
              ? 'border-[#C42143]/40 dark:border-[#FF6482]/40 bg-[#FF6482]/10 text-[#C42143] dark:text-[#FF6482]'
              : 'border-[#875900]/40 dark:border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#875900] dark:text-[#FBBF24]'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice.text}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="p-2.5 border-t border-[#DDD6FE] dark:border-[#342A49] flex items-center gap-2 bg-[#F5F3FF]/70 dark:bg-[#100D1C]/50">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={sending || !isOnline}
          maxLength={280}
          placeholder={user ? 'Share your match take...' : 'Sign in to join the live chat...'}
          aria-label="Chat message"
          className="flex-1 min-w-0 rounded-xl border border-[#DDD6FE] dark:border-[#342A49] bg-white dark:bg-[#100D1C] px-3.5 py-2 text-sm text-[#201633] dark:text-[#F8FAFC] placeholder:text-[#655777]/70 dark:placeholder:text-[#B5AACB]/60 focus:outline-none focus:ring-2 focus:ring-[#6D28D9] dark:focus:ring-[#C4B5FD]"
        />
        <button
          type="submit"
          disabled={sending || !isOnline || (Boolean(user) && !text.trim())}
          aria-label="Send message"
          className="min-h-[42px] px-4 rounded-xl bg-[#6D28D9] text-white hover:bg-[#5B21B6] dark:bg-[#C4B5FD] dark:text-[#100D1C] dark:hover:bg-[#D8CBFF] text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{user ? 'Send' : 'Sign In'}</span>
        </button>
      </form>
    </section>
  );
}
