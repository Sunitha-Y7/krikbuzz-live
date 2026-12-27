import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import type { BallEvent, MatchSnapshot } from '../shared/types.ts';
import { WinProbabilityBar } from './WinProbabilityBar.tsx';

interface AnalyticsViewProps {
  snapshot: MatchSnapshot;
  balls: BallEvent[];
}

export function AnalyticsView({ snapshot, balls }: AnalyticsViewProps) {
  const { innings1, innings2, winProbability } = snapshot;

  const maxOversSeen = Math.max(
    innings1.overSummaries.length,
    innings2?.overSummaries.length ?? 0,
    1
  );
  const wormData = Array.from({ length: maxOversSeen }, (_, i) => {
    const o1 = innings1.overSummaries.find((o) => o.over === i);
    const o2 = innings2?.overSummaries.find((o) => o.over === i);
    return {
      over: `Ov ${i + 1}`,
      inn1: o1?.cumulativeRuns ?? null,
      inn2: o2?.cumulativeRuns ?? null,
      inn1W: o1?.wickets ?? 0,
      inn2W: o2?.wickets ?? 0,
    };
  });

  const active = snapshot.activeInnings;
  const manhattanData = active.overSummaries.map((o) => ({
    over: `Ov ${o.displayOver}`,
    runs: o.runs,
    wickets: o.wickets,
    bowler: o.bowler,
  }));

  const scoringBreakdown = [
    { label: 'Dots', count: balls.filter((b) => b.isLegal && b.totalRuns === 0 && !b.isWicket).length, color: '#655777' },
    { label: '1s', count: balls.filter((b) => b.runsBatter === 1).length, color: '#B5AACB' },
    { label: '2s / 3s', count: balls.filter((b) => b.runsBatter === 2 || b.runsBatter === 3).length, color: '#8B5CF6' },
    { label: '4s', count: balls.filter((b) => b.isBoundaryFour).length, color: '#34D399' },
    { label: '6s', count: balls.filter((b) => b.isBoundarySix).length, color: '#C4B5FD' },
    { label: 'Extras', count: balls.filter((b) => b.extraType !== 'NONE').length, color: '#FBBF24' },
    { label: 'Wickets', count: balls.filter((b) => b.isWicket).length, color: '#FF6482' },
  ];

  const totalFours = balls.filter((b) => b.isBoundaryFour).length;
  const totalSixes = balls.filter((b) => b.isBoundarySix).length;
  const team1Color = innings1.battingTeam.primaryColor || '#8B5CF6';
  const team2Color = innings2?.battingTeam.primaryColor || '#C4B5FD';

  const runRatePoints = [
    { label: `${innings1.battingTeam.shortName} CRR`, value: innings1.runRate, color: '#8B5CF6' },
    ...(innings2
      ? [
          { label: `${innings2.battingTeam.shortName} CRR`, value: innings2.runRate, color: '#C4B5FD' },
          ...(snapshot.requiredRunRate !== null
            ? [{ label: 'Required RR', value: snapshot.requiredRunRate, color: '#FF6482' }]
            : []),
        ]
      : [{ label: 'T20 Par Ref (est.)', value: 8.4, color: '#655777' }]),
  ];

  const tooltipStyle = {
    backgroundColor: '#1C172B',
    borderColor: '#342A49',
    borderRadius: 10,
    fontSize: 12,
    color: '#F8FAFC',
  };

  return (
    <div className="space-y-3.5">
      {/* Win Probability Estimate */}
      <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 className="font-display text-lg font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
            Win Probability (Model Estimate)
          </h3>
          <span className="text-[11px] text-[#655777] dark:text-[#B5AACB]">
            Estimated · Not a betting odds feed
          </span>
        </div>
        <WinProbabilityBar
          battingTeamShort={winProbability.battingTeamShort}
          bowlingTeamShort={winProbability.bowlingTeamShort}
          battingWinPct={winProbability.battingWinPct}
          bowlingWinPct={winProbability.bowlingWinPct}
          battingColor="#8B5CF6"
          bowlingColor="#342A49"
          variant="featured"
        />
        <p className="mt-2.5 text-[11px] text-[#655777] dark:text-[#B5AACB]">
          Method: {winProbability.method}
        </p>
      </section>

      {/* Worm & Manhattan Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-4">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
              Worm Chart — Cumulative Runs
            </h3>
            <p className="text-xs text-[#655777] dark:text-[#B5AACB]">
              Actual over-by-over scoring progression from recorded deliveries
            </p>
          </div>
          <div className="h-64 w-full" aria-label={`Worm chart comparing cumulative runs per over for ${innings1.battingTeam.name}${innings2 ? ` and ${innings2.battingTeam.name}` : ''}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={wormData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(181,170,203,0.18)" />
                <XAxis dataKey="over" tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <YAxis tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="inn1"
                  name={`${innings1.battingTeam.shortName} Runs`}
                  stroke={team1Color}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls
                />
                {innings2 && (
                  <Line
                    type="monotone"
                    dataKey="inn2"
                    name={`${innings2.battingTeam.shortName} Runs`}
                    stroke={team2Color}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-4">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
              Manhattan Chart — {active.battingTeam.shortName} Runs / Over
            </h3>
            <p className="text-xs text-[#655777] dark:text-[#B5AACB]">
              Crimson bars denote overs where a wicket fell
            </p>
          </div>
          <div className="h-64 w-full" aria-label={`Manhattan bar chart showing runs scored per over for ${active.battingTeam.name}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={manhattanData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(181,170,203,0.18)" />
                <XAxis dataKey="over" tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <YAxis tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="runs" name="Runs" radius={[4, 4, 0, 0]}>
                  {manhattanData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.wickets > 0 ? '#FF6482' : '#C4B5FD'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Boundary Distribution & Run Rate Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-4">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC]">
              Delivery &amp; Boundary Distribution
            </h3>
            <span className="text-xs text-[#655777] dark:text-[#B5AACB] tabular-nums">
              {totalFours} fours · {totalSixes} sixes
            </span>
          </div>
          <div className="h-56 w-full" aria-label={`Delivery distribution: ${totalFours} fours and ${totalSixes} sixes across ${balls.length} deliveries`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoringBreakdown} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(181,170,203,0.18)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#B5AACB' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Deliveries" radius={[4, 4, 0, 0]}>
                  {scoringBreakdown.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DDD6FE] dark:border-[#342A49] bg-white/85 dark:bg-[#1C172B]/80 backdrop-blur-md p-4 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold tracking-tight text-[#201633] dark:text-[#F8FAFC] mb-1">
              Run Rate Comparison
            </h3>
            <p className="text-xs text-[#655777] dark:text-[#B5AACB] mb-5">
              Actual scoring tempo versus par reference or required chase rate
            </p>
            <div className="space-y-4">
              {runRatePoints.map((pt) => {
                const widthPct = Math.min(100, Math.max(8, (pt.value / 14) * 100));
                return (
                  <div key={pt.label}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#201633] dark:text-[#F8FAFC] font-medium">{pt.label}</span>
                      <span className="tabular-nums font-bold text-[#201633] dark:text-[#F8FAFC]">
                        {pt.value.toFixed(2)} rpo
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#EDE9FE] dark:bg-[#100D1C] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${widthPct}%`, backgroundColor: pt.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#DDD6FE] dark:border-[#342A49] grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#201633] dark:text-[#F8FAFC]">
                {balls.length}
              </div>
              <div className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Total Balls</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#6D28D9] dark:text-[#C4B5FD]">
                {totalFours * 4 + totalSixes * 6}
              </div>
              <div className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Boundary Runs</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#C42143] dark:text-[#FF6482]">
                {balls.filter((b) => b.isWicket).length}
              </div>
              <div className="text-[11px] text-[#655777] dark:text-[#B5AACB]">Wickets</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
