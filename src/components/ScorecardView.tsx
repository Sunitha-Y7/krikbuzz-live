import { useState } from 'react';
import type { MatchSnapshot } from '../shared/types.ts';

interface ScorecardViewProps {
  snapshot: MatchSnapshot;
}

export function ScorecardView({ snapshot }: ScorecardViewProps) {
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(snapshot.match.currentInnings);

  const innings =
    selectedInnings === 2 && snapshot.innings2 ? snapshot.innings2 : snapshot.innings1;

  return (
    <div className="space-y-3.5">
      {/* Innings Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#EDE9FE]/85 dark:bg-[#1C172B]/80 backdrop-blur-md border border-[#DDD6FE] dark:border-[#342A49]">
          <button
            type="button"
            onClick={() => setSelectedInnings(1)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              innings.innings === 1
                ? 'bg-white dark:bg-[#29213D] text-[#201633] dark:text-[#F8FAFC]'
                : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
            }`}
          >
            {snapshot.innings1.battingTeam.shortName} Innings ·{' '}
            <span className="tabular-nums">
              {snapshot.innings1.runs}/{snapshot.innings1.wickets}
            </span>
          </button>
          {snapshot.innings2 && (
            <button
              type="button"
              onClick={() => setSelectedInnings(2)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                innings.innings === 2
                  ? 'bg-white dark:bg-[#29213D] text-[#201633] dark:text-[#F8FAFC]'
                  : 'text-[#655777] dark:text-[#B5AACB] hover:text-[#201633] dark:hover:text-[#F8FAFC]'
              }`}
            >
              {snapshot.innings2.battingTeam.shortName} Innings ·{' '}
              <span className="tabular-nums">
                {snapshot.innings2.runs}/{snapshot.innings2.wickets}
              </span>
            </button>
          )}
        </div>
        <div className="text-xs text-[#655777] dark:text-[#B5AACB] tabular-nums">
          Run Rate {innings.runRate.toFixed(2)} · Overs {innings.overs} / {snapshot.match.maxOvers}.0
        </div>
      </div>

      {/* Batting Table — sleek compact density, rounded-2xl */}
      <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md overflow-hidden">
        <div
          className="h-0.5 w-full"
          style={{ backgroundColor: innings.battingTeam.primaryColor || '#8B5CF6' }}
          aria-hidden="true"
        />
        <div className="px-3.5 py-2 border-b border-[#DDD6FE] dark:border-[#342A49] flex items-center justify-between">
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
            {innings.battingTeam.name} Batting
          </h3>
          <span className="text-xs font-semibold text-[#655777] dark:text-[#B5AACB] tabular-nums">
            {innings.runs}/{innings.wickets} ({innings.overs})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] text-[#655777] dark:text-[#B5AACB] border-b border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/70 dark:bg-[#100D1C]/50">
                <th className="py-1.5 px-3.5 text-left font-medium">Batter</th>
                <th className="py-1.5 px-2 text-right font-medium">R</th>
                <th className="py-1.5 px-2 text-right font-medium">B</th>
                <th className="py-1.5 px-2 text-right font-medium">4s</th>
                <th className="py-1.5 px-2 text-right font-medium">6s</th>
                <th className="py-1.5 px-3.5 text-right font-medium">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDE9FE] dark:divide-[#342A49]/60">
              {innings.batters.map((b) => (
                <tr key={b.name} className={b.isAtCrease ? 'bg-[#EDE9FE]/55 dark:bg-[#29213D]/60' : ''}>
                  <td className="py-1.5 px-3.5">
                    <div className="font-medium text-[#201633] dark:text-[#F8FAFC] flex items-center gap-1.5">
                      <span>{b.name}</span>
                      {b.isOnStrike && (
                        <span className="text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]" title="On strike">
                          *
                        </span>
                      )}
                      {b.runs >= 50 && (
                        <span className="text-[10px] font-bold text-[#875900] dark:text-[#FBBF24]" title="Milestone">
                          {b.runs >= 100 ? '100' : '50'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#655777] dark:text-[#B5AACB]">{b.dismissalText}</div>
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold tabular-nums text-[#201633] dark:text-[#F8FAFC]">{b.runs}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.balls}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.fours}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.sixes}</td>
                  <td className="py-1.5 px-3.5 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.strikeRate.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-3.5 py-2 border-t border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/70 dark:bg-[#100D1C]/50 flex flex-wrap items-center justify-between gap-2 text-xs text-[#655777] dark:text-[#B5AACB]">
          <span>
            Extras: <strong className="text-[#201633] dark:text-[#F8FAFC] tabular-nums">{innings.extras.total}</strong>{' '}
            (wd {innings.extras.wides}, nb {innings.extras.noBalls}, b {innings.extras.byes}, lb {innings.extras.legByes})
          </span>
          <span className="tabular-nums font-semibold text-[#201633] dark:text-[#F8FAFC]">
            Total {innings.runs}/{innings.wickets} in {innings.overs} ov
          </span>
        </div>
      </section>

      {/* Bowling Table */}
      <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md overflow-hidden">
        <div
          className="h-0.5 w-full"
          style={{ backgroundColor: innings.bowlingTeam.primaryColor || '#C4B5FD' }}
          aria-hidden="true"
        />
        <div className="px-3.5 py-2 border-b border-[#DDD6FE] dark:border-[#342A49]">
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
            {innings.bowlingTeam.name} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] text-[#655777] dark:text-[#B5AACB] border-b border-[#DDD6FE] dark:border-[#342A49] bg-[#F5F3FF]/70 dark:bg-[#100D1C]/50">
                <th className="py-1.5 px-3.5 text-left font-medium">Bowler</th>
                <th className="py-1.5 px-2 text-right font-medium">O</th>
                <th className="py-1.5 px-2 text-right font-medium">M</th>
                <th className="py-1.5 px-2 text-right font-medium">R</th>
                <th className="py-1.5 px-2 text-right font-medium">W</th>
                <th className="py-1.5 px-3.5 text-right font-medium">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDE9FE] dark:divide-[#342A49]/60">
              {innings.bowlers.map((b) => (
                <tr key={b.name} className={b.isCurrent ? 'bg-[#EDE9FE]/55 dark:bg-[#29213D]/60' : ''}>
                  <td className="py-1.5 px-3.5 font-medium text-[#201633] dark:text-[#F8FAFC]">
                    {b.name}
                    {b.isCurrent && (
                      <span className="ml-1.5 text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]">*</span>
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.overs}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.maidens}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.runsConceded}</td>
                  <td className="py-1.5 px-2 text-right font-semibold tabular-nums text-[#201633] dark:text-[#F8FAFC]">{b.wickets}</td>
                  <td className="py-1.5 px-3.5 text-right tabular-nums text-[#655777] dark:text-[#B5AACB]">{b.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fall of Wickets & Partnerships */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-3.5">
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC] mb-2">
            Fall of Wickets
          </h3>
          {innings.fallOfWickets.length === 0 ? (
            <p className="text-xs text-[#655777] dark:text-[#B5AACB]">No wickets have fallen in this innings yet.</p>
          ) : (
            <div className="divide-y divide-[#EDE9FE] dark:divide-[#342A49]/60 text-xs">
              {innings.fallOfWickets.map((fow) => (
                <div key={fow.seq} className="py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[#201633] dark:text-[#F8FAFC]">
                    <strong className="tabular-nums text-[#C42143] dark:text-[#FF6482]">
                      {fow.score}/{fow.wicketNumber}
                    </strong>{' '}
                    · {fow.batter}
                  </span>
                  <span className="text-[#655777] dark:text-[#B5AACB] tabular-nums">
                    {fow.overs} ov · {fow.dismissalKind}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-3.5">
          <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC] mb-2">
            Partnerships
          </h3>
          <div className="space-y-2">
            {innings.partnerships.map((p, idx) => {
              const maxRuns = Math.max(...innings.partnerships.map((x) => x.runs), 1);
              const pct = Math.max(6, Math.round((p.runs / maxRuns) * 100));
              return (
                <div key={`${p.wicketNumber}-${idx}`} className="text-xs">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[#655777] dark:text-[#B5AACB] truncate">
                      {p.batter1} &amp; {p.batter2}
                    </span>
                    <span className="tabular-nums font-semibold text-[#201633] dark:text-[#F8FAFC] shrink-0">
                      {p.runs} ({p.balls})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EDE9FE] dark:bg-[#100D1C] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#6D28D9] dark:bg-[#C4B5FD] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
