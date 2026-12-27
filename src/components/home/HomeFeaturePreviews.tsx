import type { FormEvent } from 'react';
import { ArrowRight, MessageSquareText, Target } from 'lucide-react';
import type { LeaderboardEntry } from '../../shared/types.ts';

interface HomeFeaturePreviewsProps {
  openPredictionOver: number | null;
  openPredictionInnings: 1 | 2;
  leaderboard: LeaderboardEntry[];
  quickAskQuestion: string;
  onQuickAskChange: (value: string) => void;
  onQuickAskSubmit: (e: FormEvent) => void;
  onSelectQuickPrompt: (prompt: string) => void;
  onOpenPredictions: () => void;
  onOpenLeaderboard: () => void;
  onOpenAsk: () => void;
}

const QUICK_PROMPTS = ['Top scorer?', 'Last over?', 'Run rate?'];

/**
 * Compact dark-lavender editorial previews for Next-Over Predictions and Ask the Match.
 */
export function HomeFeaturePreviews({
  openPredictionOver,
  openPredictionInnings,
  leaderboard,
  quickAskQuestion,
  onQuickAskChange,
  onQuickAskSubmit,
  onSelectQuickPrompt,
  onOpenPredictions,
  onOpenLeaderboard,
  onOpenAsk,
}: HomeFeaturePreviewsProps) {
  return (
    <section
      aria-label="Predictions and Ask the Match"
      className="border-t border-b border-[#342A49] grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#342A49]"
    >
      {/* Next-Over Predictions + Real Leaderboard Preview */}
      <div className="py-8 lg:pr-10 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#C4B5FD]">
              <Target className="w-3.5 h-3.5" aria-hidden="true" />
              Next-Over Call
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC]">
              {openPredictionOver !== null ? `Over ${openPredictionOver} Open` : 'Match Predictions'}
            </h2>
            <p className="text-sm text-[#B5AACB] max-w-md leading-relaxed">
              {openPredictionOver !== null
                ? `Lock your run-bucket call for Innings ${openPredictionInnings}, Over ${openPredictionOver} before the first ball is bowled.`
                : 'Make your run-bucket call for the next over and climb the fan standings.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={onOpenPredictions}
            className="inline-flex items-center gap-2 px-5 min-h-[42px] bg-[#C4B5FD] text-[#100D1C] font-display text-sm font-extrabold uppercase tracking-[0.1em] hover:bg-[#D8CBFF] transition-colors whitespace-nowrap"
          >
            Make a Prediction
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline whitespace-nowrap"
          >
            Full Leaderboard
          </button>
        </div>

        <div className="pt-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em] text-[#B5AACB] border-b border-[#342A49] pb-2">
            <span>Top Predictors</span>
            <span>Points · Acc</span>
          </div>
          {leaderboard.length === 0 ? (
            <p className="py-4 text-xs text-[#B5AACB]">
              Standings update automatically after each completed over.
            </p>
          ) : (() => {
            const competitive = leaderboard.filter(
              (e) =>
                !e.isDemo &&
                !e.isTest &&
                e.accountType !== 'sample' &&
                e.accountType !== 'test' &&
                !e.userId.startsWith('demo-')
            );
            if (competitive.length === 0) {
              return (
                <p className="py-4 text-xs text-[#B5AACB]">
                  No scored fan predictions yet. Be the first to lock a call for the next over.
                </p>
              );
            }
            const rows = competitive.slice(0, 4);
            return (
              <ol className="divide-y divide-[#342A49]/75">
                {rows.map((entry, idx) => (
                  <li
                    key={entry.userId}
                    className="py-2.5 flex items-center justify-between gap-4 text-sm tabular-nums"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-display text-lg font-extrabold text-[#C4B5FD] w-6 shrink-0">
                        #{idx + 1}
                      </span>
                      <span
                        className="w-2.5 h-2.5 shrink-0"
                        style={{ backgroundColor: entry.avatarColor }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#F8FAFC] truncate">
                        {entry.name.replace(/\s*\((Sample|Demo)\)/gi, '').trim()}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-3 shrink-0">
                      <strong className="font-display text-lg font-bold text-[#F8FAFC]">
                        {entry.totalPoints}
                      </strong>
                      <span className="text-xs text-[#B5AACB] w-10 text-right">
                        {Math.round(entry.accuracy)}%
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            );
          })()}
        </div>
      </div>

      {/* Ask the Match Preview */}
      <div className="py-8 lg:pl-10 flex flex-col justify-between space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#C4B5FD]">
            <MessageSquareText className="w-3.5 h-3.5" aria-hidden="true" />
            Match Stats Q&amp;A
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-tight leading-none text-[#F8FAFC]">
            Ask the Match
          </h2>
          <p className="text-sm text-[#B5AACB] max-w-md leading-relaxed">
            Instant answers grounded exclusively in recorded ball-by-ball events — top scorer, wicket takers, run rate, or any completed over.
          </p>
        </div>

        <div className="space-y-4">
          <form
            onSubmit={onQuickAskSubmit}
            className="flex items-stretch border-b-2 border-[#342A49] focus-within:border-[#C4B5FD] transition-colors"
          >
            <input
              type="text"
              value={quickAskQuestion}
              onChange={(e) => onQuickAskChange(e.target.value)}
              placeholder="Ask about batters, bowlers, or overs..."
              aria-label="Ask a question about the live match"
              className="flex-1 min-w-0 bg-transparent py-3 pr-3 text-sm sm:text-base text-[#F8FAFC] placeholder:text-[#B5AACB]/70 focus:outline-none"
            />
            <button
              type="submit"
              className="px-5 font-display text-sm font-extrabold uppercase tracking-[0.12em] text-[#C4B5FD] hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              Ask →
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onSelectQuickPrompt(prompt)}
                className="text-xs font-semibold uppercase tracking-[0.1em] text-[#B5AACB] hover:text-[#C4B5FD] border-b border-transparent hover:border-[#C4B5FD] pb-0.5 transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="pt-4">
            <button
              type="button"
              onClick={onOpenAsk}
              className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#C4B5FD] hover:underline"
            >
              Open Ask the Match
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
