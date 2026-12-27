import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';

interface AskMatchPanelProps {
  matchId: string;
  matchTitle: string;
  currentSeq: number;
  initialQuestion?: string | null;
  onClearInitialQuestion?: () => void;
}

interface QAItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'fallback';
  asOfSeq?: number;
}

const SUGGESTED = [
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'What is the current run rate?',
  'How many boundaries have been scored?',
  'What happened in the previous over?',
  'How many runs are needed to win?',
];

export function AskMatchPanel({
  matchId,
  matchTitle,
  currentSeq,
  initialQuestion,
  onClearInitialQuestion,
}: AskMatchPanelProps) {
  const [messages, setMessages] = useState<QAItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Ask anything about ${matchTitle}. Every answer is grounded strictly in live match ball data — if a stat isn't recorded, I will say so.`,
    },
  ]);
  const [input, setInput] = useState(initialQuestion || '');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    if (onClearInitialQuestion) onClearInitialQuestion();

    const userMsg: QAItem = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.askMatch(matchId, trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          source: res.source,
          asOfSeq: res.asOfSeq,
        },
      ]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach Ask the Match right now.';
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: msg },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `v-${Date.now()}`,
          role: 'assistant',
          text: 'Voice input is not supported in this browser. Type your question instead.',
        },
      ]);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        void ask(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <section className="rounded-2xl border border-[#DDD6FE]/80 dark:border-[#342A49]/85 bg-white/82 dark:bg-[#1C172B]/78 backdrop-blur-md overflow-hidden flex flex-col h-[500px]">
      <div className="px-4 py-2.5 border-b border-[#DDD6FE]/80 dark:border-[#342A49]/85 flex items-center justify-between gap-2 bg-[#F5F3FF]/75 dark:bg-[#100D1C]/50">
        <div>
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
            Ask the Match
          </h3>
          <p className="text-[11px] text-[#655777] dark:text-[#B5AACB] tabular-nums">
            Grounded strictly on recorded match events through ball #{currentSeq}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setMessages([
              {
                id: 'welcome-reset',
                role: 'assistant',
                text: `Conversation cleared. Ask anything about ${matchTitle}.`,
              },
            ])
          }
          className="inline-flex items-center gap-1.5 text-xs text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC] px-2.5 py-1.5 rounded-[8px] hover:bg-[#EDE9FE] dark:hover:bg-[#29213D] transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Clear
        </button>
      </div>

      <div className="px-4 py-2.5 border-b border-[#DDD6FE] dark:border-[#342A49] flex items-center gap-2 overflow-x-auto kb-scroll">
        {SUGGESTED.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void ask(q)}
            disabled={loading}
            className="text-xs px-3 py-1.5 rounded-full border border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF] dark:bg-[#100D1C] text-[#201633] dark:text-[#D8CBFF] hover:border-[#6D28D9] dark:hover:border-[#C4B5FD] whitespace-nowrap shrink-0 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto kb-scroll p-3 space-y-2.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#6D28D9] text-white dark:bg-[#C4B5FD] dark:text-[#100D1C] font-medium'
                  : 'bg-[#F5F3FF]/90 dark:bg-[#29213D]/85 text-[#201633] dark:text-[#F8FAFC] border border-[#DDD6FE]/80 dark:border-[#342A49]/85'
              }`}
            >
              <p>{m.text}</p>
              {m.role === 'assistant' && m.asOfSeq !== undefined && (
                <div className="mt-1.5 text-[10px] text-[#655777] dark:text-[#B5AACB] tabular-nums">
                  {m.source === 'gemini' ? 'Grounded Q&A response' : 'Match stats fallback'} · as of ball #{m.asOfSeq}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="rounded-xl px-4 py-2.5 text-xs bg-[#F5F3FF] dark:bg-[#29213D] text-[#655777] dark:text-[#B5AACB] border border-[#DDD6FE] dark:border-[#342A49]">
              Checking recorded match stats...
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-[#DDD6FE]/80 dark:border-[#342A49]/85 flex items-center gap-2 bg-[#F5F3FF]/75 dark:bg-[#100D1C]/50"
      >
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
            listening
              ? 'border-[#C42143] dark:border-[#FF6482] bg-[#FF6482]/15 text-[#C42143] dark:text-[#FF6482]'
              : 'border-[#DDD6FE] dark:border-[#342A49] bg-white/90 dark:bg-[#100D1C]/85 text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Ask about top scorer, wickets, run rate, or last over..."
          aria-label="Ask the Match question"
          className="flex-1 min-w-0 rounded-xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/90 dark:bg-[#100D1C]/85 px-3.5 py-2 text-sm text-[#201633] dark:text-[#F8FAFC] placeholder:text-[#655777]/70 dark:placeholder:text-[#B5AACB]/60 focus:outline-none focus:ring-2 focus:ring-[#6D28D9] dark:focus:ring-[#C4B5FD]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Submit question"
          className="min-h-[42px] px-4 rounded-xl bg-[#6D28D9] text-white hover:bg-[#5B21B6] dark:bg-[#C4B5FD] dark:text-[#100D1C] dark:hover:bg-[#D8CBFF] text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </section>
  );
}
