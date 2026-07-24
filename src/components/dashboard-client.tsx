"use client";

import { useMemo, useState } from "react";
import { Activity, CalendarClock, ChartCandlestick, Landmark, Newspaper, Search } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { InvestmentRecommendation, PortfolioSnapshot, AutoTradeDecision } from "@/types/domain";

interface DashboardClientProps {
  recommendations: InvestmentRecommendation[];
  portfolio: PortfolioSnapshot;
  events: Array<{ time: string; title: string; impact: string }>;
  news: string[];
  noTradeMessage?: string;
  watchlistSummary: {
    scanned: number;
    qualified: number;
    items: Array<{
      symbol: string;
      name: string;
      ratingNow: number;
      ratingPrev: number;
      edgeNow: number;
      edgePrev: number;
      riskNow: number;
      riskPrev: number;
      sentimentNow: number;
      sentimentPrev: number;
      promotionReason: string;
    }>;
  };
  journal: {
    period: string;
    insights: Array<{ id: string; question: string; answer: string }>;
    repeatedMistakes: Array<{ mistake: string; count: number }>;
  };
  reviewHistory: Array<{
    tradeId: string;
    score: number;
    summary: string;
    whatWentWell: string[];
    mistakes: string[];
    entryQuality: string;
    exitQuality: string;
    lessons: string[];
    improvementActions: string[];
  }>;
  research: {
    categoryStats: Array<{
      category: string;
      trades: number;
      winRatePct: number;
      avgReturnPct: number;
      confidenceCalibration: number;
    }>;
    strategyStats: Array<{ strategy: string; sharpe: number; cagrPct: number; updatedAt: string }>;
    modelRank: Array<{ model: string; score: number }>;
    dataSourceRank: Array<{ source: string; score: number }>;
  };
  subscription: {
    tier: string;
    remaining: number;
    cap: number;
    allowed: boolean;
  };
  autoDecisions: AutoTradeDecision[];
  benchmarkSeries: Array<{ date: string; agent: number | null; vwce: number | null; sp500: number | null; control: number | null }>;
}

function Stars({ count }: { count: number }) {
  return <span className="tracking-widest text-amber-300">{"★".repeat(count)}</span>;
}

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass-panel p-4 md:p-5">
      <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-300">{title}</h2>
        <span className="text-cyan-300">{icon}</span>
      </div>
      {children}
    </section>
  );
}

export function DashboardClient({ recommendations, portfolio, events, news, subscription, noTradeMessage, watchlistSummary, journal, reviewHistory, autoDecisions, research, benchmarkSeries }: DashboardClientProps) {
  void subscription;
  const [tradingSymbol, setTradingSymbol] = useState(recommendations[0]?.symbol ?? "NVDA");
  const [quantity, setQuantity] = useState(10);
  const [initialCapital, setInitialCapital] = useState(portfolio.initialCapital);
  const [message, setMessage] = useState<string | null>(null);
  const [backtestInfo, setBacktestInfo] = useState<string | null>(null);

  const selected = useMemo(
    () => recommendations.find((item) => item.symbol === tradingSymbol) ?? recommendations[0],
    [recommendations, tradingSymbol],
  );

  const topMistakes = useMemo(() => {
    const bucket = new Map<string, number>();
    reviewHistory.forEach((review) => {
      review.mistakes.forEach((mistake) => {
        bucket.set(mistake, (bucket.get(mistake) ?? 0) + 1);
      });
    });
    return [...bucket.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [reviewHistory]);

  async function executeTrade(side: "BUY" | "SELL") {
    if (!selected) return;
    setMessage("Przetwarzanie transakcji...");

    const res = await fetch("/api/paper-trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: selected.symbol,
        side,
        direction: selected.direction,
        quantity,
        price: selected.entryPrice,
        stopLoss: selected.stopLoss,
        takeProfit: selected.takeProfit,
        decisionReason: `Manual ${side} from dashboard`,
      }),
    });

    if (!res.ok) {
      setMessage("Nie udalo sie zapisac transakcji.");
      return;
    }

    setMessage(`Zapisano ${side} ${quantity} x ${selected.symbol} (paper trade). Odswiez strone.`);
  }

  async function saveInitialCapital() {
    const res = await fetch("/api/portfolio/capital", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initialCapital }),
    });

    if (!res.ok) {
      setMessage("Nie udalo sie zapisac budzetu startowego.");
      return;
    }

    setMessage("Budzet startowy zapisany. Odswiez dashboard.");
  }

  async function runAutoDecision(dryRun = false) {
    setMessage(dryRun ? "Symulacja decyzji auto-trading..." : "Uruchamianie auto-trading...");
    const res = await fetch("/api/auto-trading", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dryRun }),
    });

    if (!res.ok) {
      setMessage("Auto-trading nie powiodl sie.");
      return;
    }

    const payload = (await res.json()) as { decision: AutoTradeDecision };
    const d = payload.decision;
    setMessage(`Auto-decyzja: ${d.action} ${d.symbol} | ${d.reason}`);
  }

  const benchmarkCurve = useMemo(() => {
    return benchmarkSeries;
  }, [benchmarkSeries]);

  async function runQuickBacktest() {
    setBacktestInfo("Uruchamianie walk-forward backtest...");
    const res = await fetch("/api/research/backtest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        strategy: "edge-multi-agent-v1",
        from: "2018-01-01",
        to: "2026-06-30",
        commissionsPct: 0.08,
        spreadPct: 0.06,
        slippagePct: 0.07,
      }),
    });

    if (!res.ok) {
      setBacktestInfo("Backtest nie powiodl sie.");
      return;
    }

    const payload = (await res.json()) as {
      netReturnPct: number;
      sharpeRatio: number;
      maxDrawdownPct: number;
      benchmarkReturnPct: number;
    };

    setBacktestInfo(
      `Backtest OK | Net ${payload.netReturnPct}% | Sharpe ${payload.sharpeRatio} | MaxDD ${payload.maxDrawdownPct}% | Benchmark ${payload.benchmarkReturnPct}%`,
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-1 flex-col gap-4 px-4 py-4 md:px-6 md:py-6">
      <header className="glass-panel flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:p-5">
        <div>
          <p className="text-xs uppercase tracking-[0.32em] text-cyan-300">Obsessed Alpha Terminal</p>
          <h1 className="mt-1 text-2xl font-semibold text-white md:text-3xl">AI Investment Decision Engine</h1>
          <p className="mt-2 text-sm text-slate-300">
            Ranking najlepszych okazji dnia z wieloczynnikowym modelem instytucjonalnym.
          </p>
          <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate-400">
            Tryb prywatny single-user | Bez limitow SaaS
          </p>
        </div>
        <div className="flex w-full max-w-sm items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
          <Search size={16} className="text-slate-400" />
          <input
            placeholder="Szukaj aktywa..."
            className="w-full bg-transparent text-sm text-slate-200 outline-none"
          />
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Portfolio Snapshot" icon={<Landmark size={16} />}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="stat-item"><span>Equity</span><strong>${portfolio.equity.toLocaleString()}</strong></div>
            <div className="stat-item"><span>PnL</span><strong>${portfolio.pnl.toLocaleString()}</strong></div>
            <div className="stat-item"><span>ROI</span><strong>{portfolio.roiPct}%</strong></div>
            <div className="stat-item"><span>CAGR</span><strong>{portfolio.cagrPct}%</strong></div>
            <div className="stat-item"><span>Max DD</span><strong>{portfolio.maxDrawdownPct}%</strong></div>
            <div className="stat-item"><span>Sharpe</span><strong>{portfolio.sharpeRatio}</strong></div>
            <div className="stat-item"><span>Win Rate</span><strong>{portfolio.winRatePct}%</strong></div>
            <div className="stat-item"><span>Profit Factor</span><strong>{portfolio.profitFactor}</strong></div>
          </div>
        </Panel>

        <Panel title="Portfolio Curve" icon={<Activity size={16} />}>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={portfolio.equityCurve}>
                <defs>
                  <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2dd4bf" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="#2dd4bf" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="date" hide />
                <YAxis hide domain={["dataMin - 2000", "dataMax + 2000"]} />
                <Tooltip
                  contentStyle={{
                    background: "#0f172a",
                    border: "1px solid #1e293b",
                    color: "#e2e8f0",
                  }}
                />
                <Area type="monotone" dataKey="value" stroke="#2dd4bf" fill="url(#equityGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Paper Trading" icon={<ChartCandlestick size={16} />}>
          <div className="space-y-3 text-sm">
            <select
              className="w-full rounded-md border border-slate-700 bg-slate-950/70 px-3 py-2 text-slate-200"
              value={tradingSymbol}
              onChange={(event) => setTradingSymbol(event.target.value)}
            >
              {recommendations.map((item) => (
                <option key={item.id} value={item.symbol}>
                  {item.symbol} ({item.direction})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value || 1))}
              className="w-full rounded-md border border-slate-700 bg-slate-950/70 px-3 py-2 text-slate-200"
            />
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => executeTrade("BUY")} className="rounded-md bg-emerald-400 px-3 py-2 font-semibold text-slate-950 hover:bg-emerald-300">BUY</button>
              <button onClick={() => executeTrade("SELL")} className="rounded-md bg-rose-400 px-3 py-2 font-semibold text-slate-950 hover:bg-rose-300">SELL</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => runAutoDecision(false)} className="rounded-md border border-cyan-700 bg-cyan-500/10 px-3 py-2 font-semibold text-cyan-100 hover:bg-cyan-500/20">AUTO RUN</button>
              <button onClick={() => runAutoDecision(true)} className="rounded-md border border-slate-700 bg-slate-900/70 px-3 py-2 font-semibold text-slate-100 hover:bg-slate-800">AUTO DRY-RUN</button>
            </div>
            <div className="rounded-md border border-slate-800 bg-slate-900/60 p-3">
              <p className="mb-2 text-xs uppercase tracking-[0.15em] text-slate-400">Budzet startowy</p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={initialCapital}
                  onChange={(event) => setInitialCapital(Number(event.target.value || 0))}
                  className="w-full rounded-md border border-slate-700 bg-slate-950/70 px-3 py-2 text-slate-200"
                />
                <button onClick={saveInitialCapital} className="rounded-md border border-emerald-700 bg-emerald-500/10 px-3 py-2 font-semibold text-emerald-100 hover:bg-emerald-500/20">Save</button>
              </div>
            </div>
            {selected && (
              <p className="text-xs text-slate-300">
                Entry {selected.entryPrice} | SL {selected.stopLoss} | TP {selected.takeProfit}
              </p>
            )}
            {message && <p className="text-xs text-cyan-200">{message}</p>}
          </div>
        </Panel>
      </div>

      <Panel title="Agent vs VWCE vs S&P 500 vs Control" icon={<Activity size={16} />}>
        <div className="h-64 w-full">
          {benchmarkCurve.length === 0 && (
            <p className="text-sm text-slate-400">Brak trwałych punktów benchmarków. Uruchom scheduler daily-analysis.</p>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={benchmarkCurve}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis dataKey="date" hide />
              <YAxis hide />
              <Tooltip
                contentStyle={{
                  background: "#0f172a",
                  border: "1px solid #1e293b",
                  color: "#e2e8f0",
                }}
              />
              <Area type="monotone" dataKey="agent" stroke="#2dd4bf" fill="rgba(45,212,191,0.2)" />
              <Area type="monotone" dataKey="vwce" stroke="#60a5fa" fill="rgba(96,165,250,0.15)" />
              <Area type="monotone" dataKey="sp500" stroke="#34d399" fill="rgba(52,211,153,0.12)" />
              <Area type="monotone" dataKey="control" stroke="#f59e0b" fill="rgba(245,158,11,0.12)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Auto Decision History" icon={<CalendarClock size={16} />}>
        <div className="space-y-2 text-sm">
          {autoDecisions.length === 0 && <p className="text-slate-400">Brak historii auto-decyzji.</p>}
          {autoDecisions.slice(0, 20).map((decision) => (
            <div key={decision.id} className="rounded-md border border-slate-800 bg-slate-900/60 p-3">
              <p className="font-semibold text-slate-100">
                {decision.action} {decision.symbol} | qty {decision.quantity} | ${decision.executionPrice ?? decision.seenPrice}
              </p>
              <p className="text-slate-300">{decision.reason}</p>
              {decision.action === "HOLD" && <p className="text-amber-200">Dlaczego nie kupilo: {decision.noBuyReason ?? decision.reason}</p>}
              <p className="text-xs text-slate-400">{decision.createdAt}</p>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="glass-panel xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4 md:px-5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-300">Top Opportunities</h2>
            <span className="text-xs text-slate-400">Ocena AI + scenariusze alternatywne</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.16em] text-slate-400">
                  <th className="px-4 py-3">Asset</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Rating</th>
                  <th className="px-4 py-3">Direction</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Stop</th>
                  <th className="px-4 py-3">Take Profit</th>
                  <th className="px-4 py-3">Potential</th>
                  <th className="px-4 py-3">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {recommendations.map((item) => (
                  <tr key={item.id} className="border-t border-slate-800/80 text-slate-200 hover:bg-slate-900/60">
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-semibold">{item.symbol}</p>
                        <p className="text-xs text-slate-400">{item.name}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-cyan-200">{item.score}/100</td>
                    <td className="px-4 py-3"><Stars count={item.stars} /></td>
                    <td className="px-4 py-3">{item.direction}</td>
                    <td className="px-4 py-3">{item.entryPrice}</td>
                    <td className="px-4 py-3">{item.stopLoss}</td>
                    <td className="px-4 py-3">{item.takeProfit}</td>
                    <td className="px-4 py-3 text-emerald-300">{item.expectedReturnPct}%</td>
                    <td className="px-4 py-3">{item.modelConfidencePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {recommendations.length === 0 && noTradeMessage && (
              <div className="px-4 py-6 text-sm text-amber-200">{noTradeMessage}</div>
            )}
          </div>
        </section>

        <div className="space-y-4">
          <Panel title="Macro Calendar" icon={<CalendarClock size={16} />}>
            <ul className="space-y-3 text-sm text-slate-200">
              {events.map((event) => (
                <li key={`${event.time}-${event.title}`} className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <span>{event.time} {event.title}</span>
                  <strong className="text-cyan-200">{event.impact}</strong>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Newsflow" icon={<Newspaper size={16} />}>
            <ul className="space-y-2 text-sm text-slate-200">
              {news.map((line) => (
                <li key={line} className="rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                  {line}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Heatmap" icon={<Activity size={16} />}>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {recommendations.map((item) => (
                <div
                  key={item.symbol}
                  className="rounded-md border border-slate-700 px-3 py-2"
                  style={{
                    background:
                      item.score > 85
                        ? "linear-gradient(135deg, rgba(16,185,129,0.28), rgba(16,185,129,0.08))"
                        : "linear-gradient(135deg, rgba(245,158,11,0.28), rgba(245,158,11,0.08))",
                  }}
                >
                  <p className="font-semibold text-slate-100">{item.symbol}</p>
                  <p className="text-slate-300">{item.score}/100</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <section className="glass-panel p-4 md:p-5">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-300">AI Deep Dive (Top Idea)</h2>
        {recommendations[0] && (
          <article className="mt-3 space-y-3 text-sm leading-7 text-slate-200">
            <p>
              <strong>{recommendations[0].name}</strong> | Ocena {recommendations[0].score}/100 | {recommendations[0].direction}
            </p>
            <p>
              Rating: {recommendations[0].score}/100 | Jakosc analizy: {recommendations[0].analysisQuality.score}/100 | Edge Score: {recommendations[0].edgeScore.score}/100
            </p>
            <p>
              EV: {recommendations[0].expectedValue}% | Regime: {recommendations[0].regime} | Data quality: {recommendations[0].dataQualityScore}/100
            </p>
            <p>{recommendations[0].narrative}</p>
            <p><strong>Za:</strong> {recommendations[0].pros.join(" ")}</p>
            <p><strong>Dlaczego NIE kupowac:</strong> {recommendations[0].cons.join(" ")}</p>
            <p><strong>Uniewaznienie:</strong> {recommendations[0].invalidationSignals.join(" ")}</p>
            <p><strong>Alternatywne scenariusze:</strong> {recommendations[0].alternativeScenarios.join(" ")}</p>
            <p>
              <strong>Transparentnosc:</strong> Dane: {recommendations[0].transparency.dataSources.join(", ")} | Pobrane: {recommendations[0].transparency.fetchedAt}
            </p>
            <p>
              <strong>Jak podniesc rating do 90:</strong> {recommendations[0].transparency.howToImproveRating.join(" ")}
            </p>
          </article>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Inteligentna Watchlista AI" icon={<Search size={16} />}>
          <p className="mb-3 text-sm text-slate-300">
            Dzisiaj sposrod {watchlistSummary.scanned} obserwowanych instrumentow tylko {watchlistSummary.qualified} spelnia wymagane kryteria jakosci.
          </p>
          <div className="space-y-2 text-sm">
            {watchlistSummary.items.slice(0, 6).map((item) => (
              <div key={item.symbol} className="rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                <p className="font-semibold text-slate-100">{item.symbol} - {item.name}</p>
                <p className="text-slate-300">
                  Rating {item.ratingPrev} to {item.ratingNow} | Edge {item.edgePrev} to {item.edgeNow} | Risk {item.riskPrev} to {item.riskNow}
                </p>
                <p className="text-cyan-200">Powod awansu: {item.promotionReason}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="AI Investment Journal" icon={<Newspaper size={16} />}>
          <p className="mb-3 text-xs uppercase tracking-[0.15em] text-slate-400">Okres: {journal.period}</p>
          <div className="space-y-2 text-sm">
            {journal.insights.map((item) => (
              <div key={item.id} className="rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                <p className="font-semibold text-slate-100">{item.question}</p>
                <p className="text-slate-300">{item.answer}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="AI Trade Review History" icon={<Activity size={16} />}>
          <div className="space-y-3 text-sm">
            {reviewHistory.length === 0 && <p className="text-slate-400">Brak zakonczonych transakcji do oceny.</p>}
            {reviewHistory.slice(0, 6).map((review) => (
              <div key={review.tradeId} className="rounded-md border border-slate-800 bg-slate-900/60 p-3">
                <p className="font-semibold text-slate-100">Trade {review.tradeId.slice(0, 8)} | Score {review.score}/100</p>
                <p className="mt-1 text-slate-300">{review.summary}</p>
                {review.mistakes.length > 0 && (
                  <p className="mt-1 text-rose-200">Bledy: {review.mistakes.join(" ")}</p>
                )}
              </div>
            ))}
            {topMistakes.length > 0 && (
              <div className="rounded-md border border-slate-800 bg-slate-900/70 p-3">
                <p className="mb-1 text-xs uppercase tracking-[0.15em] text-slate-400">Ranking bledow</p>
                {topMistakes.map(([mistake, count]) => (
                  <p key={mistake} className="text-slate-300">
                    {mistake} x{count}
                  </p>
                ))}
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Research Rankings" icon={<ChartCandlestick size={16} />}>
          <div className="space-y-4 text-sm">
            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.16em] text-slate-400">Kategorie skutecznosci</p>
              <div className="space-y-2">
                {research.categoryStats.slice(0, 6).map((row) => (
                  <div key={row.category} className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                    <span>{row.category}</span>
                    <span className="text-cyan-200">WR {row.winRatePct}% | Cal {row.confidenceCalibration}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.16em] text-slate-400">Ranking strategii</p>
              <div className="space-y-2">
                {research.strategyStats.slice(0, 4).map((row) => (
                  <div key={row.strategy} className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
                    <span>{row.strategy}</span>
                    <span className="text-emerald-200">Sharpe {row.sharpe} | CAGR {row.cagrPct}%</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.16em] text-slate-400">Konsensus modeli i zrodel</p>
              <p className="text-slate-300">
                Modele: {research.modelRank.map((m) => `${m.model}(${m.score})`).join(" | ")}
              </p>
              <p className="text-slate-300">
                Zrodla: {research.dataSourceRank.map((d) => `${d.source}(${d.score})`).join(" | ")}
              </p>
            </div>

            <div>
              <button
                onClick={runQuickBacktest}
                className="rounded-md border border-indigo-700 bg-indigo-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-[0.15em] text-indigo-200 hover:bg-indigo-500/20"
              >
                Run Walk-Forward Backtest
              </button>
              {backtestInfo && <p className="mt-2 text-xs text-slate-300">{backtestInfo}</p>}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}