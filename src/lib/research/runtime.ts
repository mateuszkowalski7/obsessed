import dayjs from "dayjs";
import type { BacktestResult, TradeReview } from "@/types/domain";

interface CategoryPerf {
  category: string;
  trades: number;
  wins: number;
  avgReturnPct: number;
  confidenceCalibration: number;
}

interface ResearchState {
  tradeReviews: TradeReview[];
  categoryStats: Record<string, CategoryPerf>;
  strategyStats: Array<{ strategy: string; sharpe: number; cagrPct: number; updatedAt: string }>;
  modelRank: Array<{ model: string; score: number }>;
  dataSourceRank: Array<{ source: string; score: number }>;
  backtests: BacktestResult[];
  decisionLog: Array<{ time: string; event: string; payload: Record<string, unknown> }>;
}

declare global {
  var __researchState: ResearchState | undefined;
}

function bootstrap(): ResearchState {
  return {
    tradeReviews: [],
    categoryStats: {
      equities: { category: "equities", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      etf: { category: "etf", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      crypto: { category: "crypto", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      commodities: { category: "commodities", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      indexes: { category: "indexes", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      gpw: { category: "gpw", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
      us: { category: "us", trades: 0, wins: 0, avgReturnPct: 0, confidenceCalibration: 1 },
    },
    strategyStats: [],
    modelRank: [
      { model: "gpt-5.3-codex", score: 81 },
      { model: "classical-rule-engine", score: 76 },
    ],
    dataSourceRank: [
      { source: "finnhub", score: 78 },
      { source: "alphavantage", score: 71 },
      { source: "macro-calendar", score: 74 },
    ],
    backtests: [],
    decisionLog: [],
  };
}

function state() {
  if (!global.__researchState) {
    global.__researchState = bootstrap();
  }
  return global.__researchState;
}

export function recordDecisionLog(event: string, payload: Record<string, unknown>) {
  state().decisionLog.unshift({ time: dayjs().toISOString(), event, payload });
}

export function addTradeReview(review: TradeReview) {
  state().tradeReviews.unshift(review);
}

export function getTradeReviews(limit = 25) {
  return state().tradeReviews.slice(0, limit);
}

export function updateCategoryStat(input: {
  category: string;
  success: boolean;
  realizedReturnPct: number;
  confidence: number;
}) {
  const s = state();
  const current = s.categoryStats[input.category] ?? {
    category: input.category,
    trades: 0,
    wins: 0,
    avgReturnPct: 0,
    confidenceCalibration: 1,
  };

  const trades = current.trades + 1;
  const wins = current.wins + (input.success ? 1 : 0);
  const avgReturnPct = Number(
    ((current.avgReturnPct * current.trades + input.realizedReturnPct) / trades).toFixed(2),
  );

  const expectedWinProb = Math.max(0.01, Math.min(0.99, input.confidence / 100));
  const actual = input.success ? 1 : 0;
  const calibrationError = Math.abs(expectedWinProb - actual);
  const confidenceCalibration = Number(
    Math.max(0.4, Math.min(1.4, current.confidenceCalibration + (0.5 - calibrationError) * 0.05)).toFixed(3),
  );

  s.categoryStats[input.category] = {
    category: input.category,
    trades,
    wins,
    avgReturnPct,
    confidenceCalibration,
  };
}

export function getCategoryStats() {
  return Object.values(state().categoryStats).map((row) => ({
    ...row,
    winRatePct: row.trades === 0 ? 0 : Number(((row.wins / row.trades) * 100).toFixed(2)),
  }));
}

export function addBacktest(result: BacktestResult) {
  const s = state();
  s.backtests.unshift(result);
  s.strategyStats = [
    ...s.strategyStats.filter((item) => item.strategy !== result.strategy),
    {
      strategy: result.strategy,
      sharpe: result.sharpeRatio,
      cagrPct: result.cagrPct,
      updatedAt: dayjs().toISOString(),
    },
  ].sort((a, b) => b.sharpe - a.sharpe);
}

export function getResearchSnapshot() {
  const s = state();
  return {
    categoryStats: getCategoryStats(),
    strategyStats: s.strategyStats.slice(0, 12),
    modelRank: s.modelRank,
    dataSourceRank: s.dataSourceRank,
    backtests: s.backtests.slice(0, 10),
    decisionLog: s.decisionLog.slice(0, 50),
  };
}
