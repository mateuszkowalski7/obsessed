import dayjs from "dayjs";
import { computeCagr, computeMaxDrawdown, computeSharpeRatio } from "@/lib/portfolio/metrics";
import type {
  DailyAnalysisOutput,
  InvestmentRecommendation,
  PaperTrade,
  PortfolioPosition,
  PortfolioSnapshot,
} from "@/types/domain";

interface RuntimeState {
  latestAnalysis: DailyAnalysisOutput | null;
  recommendations: InvestmentRecommendation[];
  initialCapital: number;
  cash: number;
  trades: PaperTrade[];
  startedAt: string;
  journal: Array<{ id: string; date: string; note: string }>;
}

declare global {
  var __obsessedState: RuntimeState | undefined;
}

function bootstrapState(): RuntimeState {
  return {
    latestAnalysis: null,
    recommendations: [],
    initialCapital: 100000,
    cash: 100000,
    trades: [],
    startedAt: dayjs().subtract(120, "day").toISOString(),
    journal: [
      {
        id: "j-1",
        date: dayjs().subtract(1, "day").toISOString(),
        note: "Dyscyplina risk management utrzymana, brak overtradingu.",
      },
    ],
  };
}

function state() {
  if (!global.__obsessedState) {
    global.__obsessedState = bootstrapState();
  }

  return global.__obsessedState;
}

export function saveAnalysis(output: DailyAnalysisOutput) {
  const s = state();
  s.latestAnalysis = output;
  s.recommendations = output.opportunities;
}

export function getRecommendations() {
  return state().recommendations;
}

export function setInitialCapital(value: number) {
  const s = state();
  s.initialCapital = value;
  s.cash = value;
  s.trades = [];
}

export function addTrade(trade: PaperTrade) {
  const s = state();
  const signed = trade.side === "BUY" ? -trade.quantity * trade.price : trade.quantity * trade.price;
  s.cash += signed;
  s.trades.unshift(trade);
}

function markPriceFor(symbol: string, fallback: number) {
  const rec = state().recommendations.find((item) => item.symbol === symbol);
  if (!rec) return fallback;

  const drift = rec.direction === "LONG" ? 1.015 : 0.985;
  return Number((rec.entryPrice * drift).toFixed(2));
}

function buildPositions(): PortfolioPosition[] {
  const grouped = new Map<string, { qty: number; total: number; direction: "LONG" | "SHORT" }>();

  state().trades.forEach((trade) => {
    const key = `${trade.symbol}:${trade.direction}`;
    const current = grouped.get(key) ?? { qty: 0, total: 0, direction: trade.direction };
    const signedQty = trade.side === "BUY" ? trade.quantity : -trade.quantity;
    grouped.set(key, {
      qty: current.qty + signedQty,
      total: current.total + signedQty * trade.price,
      direction: trade.direction,
    });
  });

  const positions: PortfolioPosition[] = [];

  grouped.forEach((value, key) => {
    if (value.qty === 0) return;
    const [symbol] = key.split(":");
    const avgPrice = Math.abs(value.total / value.qty);
    const marketPrice = markPriceFor(symbol, avgPrice);
    const pnl =
      value.direction === "LONG"
        ? (marketPrice - avgPrice) * value.qty
        : (avgPrice - marketPrice) * value.qty;
    const pnlPct = ((marketPrice - avgPrice) / avgPrice) * 100;

    positions.push({
      symbol,
      direction: value.direction,
      quantity: value.qty,
      avgPrice: Number(avgPrice.toFixed(2)),
      marketPrice,
      unrealizedPnL: Number(pnl.toFixed(2)),
      unrealizedPnLPct: Number(pnlPct.toFixed(2)),
    });
  });

  return positions;
}

export function getPortfolioSnapshot(): PortfolioSnapshot {
  const s = state();
  const positions = buildPositions();
  const marketValue = positions.reduce((acc, p) => acc + p.quantity * p.marketPrice, 0);
  const equity = s.cash + marketValue;
  const pnl = equity - s.initialCapital;
  const roiPct = (pnl / s.initialCapital) * 100;

  const equityCurve = Array.from({ length: 30 }).map((_, idx) => {
    const drift = 1 + (Math.sin(idx / 3) + idx / 20) / 80;
    return {
      date: dayjs().subtract(29 - idx, "day").format("YYYY-MM-DD"),
      value: Number((s.initialCapital * drift).toFixed(2)),
    };
  });

  if (equityCurve.length > 0) {
    equityCurve[equityCurve.length - 1].value = Number(equity.toFixed(2));
  }

  const returns = equityCurve
    .slice(1)
    .map((point, idx) => (point.value - equityCurve[idx].value) / equityCurve[idx].value);

  const closedPnLs = s.trades
    .filter((t) => t.side === "SELL")
    .map((trade) => trade.quantity * trade.price * 0.02 - trade.quantity * trade.price * 0.01);
  const wins = closedPnLs.filter((value) => value > 0);
  const losses = closedPnLs.filter((value) => value < 0);

  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));

  return {
    initialCapital: s.initialCapital,
    cash: Number(s.cash.toFixed(2)),
    equity: Number(equity.toFixed(2)),
    pnl: Number(pnl.toFixed(2)),
    roiPct: Number(roiPct.toFixed(2)),
    cagrPct: computeCagr(s.initialCapital, equity, s.startedAt),
    maxDrawdownPct: computeMaxDrawdown(equityCurve.map((point) => point.value)),
    sharpeRatio: computeSharpeRatio(returns),
    winRatePct: closedPnLs.length ? Number(((wins.length / closedPnLs.length) * 100).toFixed(2)) : 0,
    profitFactor: grossLoss === 0 ? 0 : Number((grossProfit / grossLoss).toFixed(2)),
    avgWin: wins.length ? Number((grossProfit / wins.length).toFixed(2)) : 0,
    avgLoss: losses.length
      ? Number((Math.abs(losses.reduce((a, b) => a + b, 0)) / losses.length).toFixed(2))
      : 0,
    largestWin: wins.length ? Number(Math.max(...wins).toFixed(2)) : 0,
    largestLoss: losses.length ? Number(Math.min(...losses).toFixed(2)) : 0,
    openPositionsCount: positions.length,
    closedPositionsCount: closedPnLs.length,
    positions,
    trades: s.trades,
    equityCurve,
    journal: s.journal,
  };
}