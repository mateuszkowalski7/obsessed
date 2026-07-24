import type { InvestmentRecommendation, PortfolioSnapshot, AutoTradeDecision } from "@/types/domain";

const MIN_BUY_SCORE = 78;
const MAX_POSITIONS = 6;
const RISK_PER_TRADE_PCT = 0.015;
const MAX_POSITION_NOTIONAL_PCT = 0.25;
const MIN_FREE_CASH = 2_000;
const MAX_DAILY_LOSS_PCT = 3.5;
const STRATEGY_VERSION = "paper-mvp-v1";

function floorToLot(value: number) {
  return Math.max(0, Math.floor(value));
}

function positionExists(portfolio: PortfolioSnapshot, symbol: string) {
  return portfolio.positions.some((p) => p.symbol.toUpperCase() === symbol.toUpperCase() && p.quantity > 0);
}

function computeBuyQuantity(portfolio: PortfolioSnapshot, recommendation: InvestmentRecommendation) {
  const riskCapital = portfolio.equity * RISK_PER_TRADE_PCT;
  const stopDistance = Math.max(0.01, Math.abs(recommendation.entryPrice - recommendation.stopLoss));
  const qtyByRisk = riskCapital / stopDistance;
  const maxNotional = portfolio.cash * 0.3;
  const qtyByCash = maxNotional / recommendation.entryPrice;
  return floorToLot(Math.min(qtyByRisk, qtyByCash));
}

function buildHoldDecision(input: {
  recommendation: InvestmentRecommendation;
  reason: string;
  timestamp: string;
  dataSource: string;
}): AutoTradeDecision {
  return {
    id: `${input.recommendation.symbol}-${input.timestamp}-hold`,
    symbol: input.recommendation.symbol,
    action: "HOLD",
    direction: input.recommendation.direction,
    score: input.recommendation.score,
    quantity: 0,
    seenPrice: input.recommendation.entryPrice,
    executionPrice: null,
    value: 0,
    stopLoss: input.recommendation.stopLoss,
    takeProfit: input.recommendation.takeProfit,
    reason: input.reason,
    noBuyReason: input.reason,
    strategyVersion: STRATEGY_VERSION,
    dryRun: false,
    dataSource: input.dataSource,
    executionStatus: "blocked",
    executedTradeId: null,
    createdAt: input.timestamp,
  };
}

export function decideAutoTrade(input: {
  portfolio: PortfolioSnapshot;
  recommendations: InvestmentRecommendation[];
  timestamp?: string;
  dataSource?: string;
  dryRun?: boolean;
  isPriceFresh?: boolean;
  hasPriceCompleteness?: boolean;
}): AutoTradeDecision {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const dataSource = input.dataSource ?? "finnhub";
  const candidate = [...input.recommendations]
    .filter((r) => r.action === "TRADE")
    .sort((a, b) => b.score - a.score)[0];

  if (!candidate) {
    return {
      id: `none-${timestamp}`,
      symbol: "CASH",
      action: "HOLD",
      direction: "LONG",
      score: 0,
      quantity: 0,
      seenPrice: 0,
      executionPrice: null,
      value: 0,
      stopLoss: 0,
      takeProfit: 0,
      reason: "Brak kwalifikujacych sie rekomendacji.",
      noBuyReason: "Brak kwalifikujacych sie rekomendacji.",
      strategyVersion: STRATEGY_VERSION,
      dryRun: Boolean(input.dryRun),
      dataSource,
      executionStatus: "skipped",
      executedTradeId: null,
      createdAt: timestamp,
    };
  }

  if (input.isPriceFresh === false || input.hasPriceCompleteness === false) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: "Brak zlecenia: dane cenowe sa nieaktualne lub niepelne.",
      timestamp,
      dataSource,
    });
  }

  const dailyPnlPct = input.portfolio.initialCapital > 0
    ? Number((((input.portfolio.pnl / input.portfolio.initialCapital) * 100)).toFixed(4))
    : 0;

  if (dailyPnlPct <= -MAX_DAILY_LOSS_PCT) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: `Brak zlecenia: osiagnieto limit dziennej straty (${MAX_DAILY_LOSS_PCT}%).`,
      timestamp,
      dataSource,
    });
  }

  const hasPosition = positionExists(input.portfolio, candidate.symbol);

  if (hasPosition && candidate.score <= 60) {
    const pos = input.portfolio.positions.find((p) => p.symbol.toUpperCase() === candidate.symbol.toUpperCase());
    const qty = floorToLot(Math.abs(pos?.quantity ?? 0));
    if (qty > 0) {
      return {
        id: `${candidate.symbol}-${timestamp}-sell`,
        symbol: candidate.symbol,
        action: "SELL",
        direction: candidate.direction,
        score: candidate.score,
        quantity: qty,
        seenPrice: candidate.entryPrice,
        executionPrice: candidate.entryPrice,
        value: Number((qty * candidate.entryPrice).toFixed(2)),
        stopLoss: candidate.stopLoss,
        takeProfit: candidate.takeProfit,
        reason: "Pozycja zamknieta: score spadl ponizej progu obrony (<=60).",
        strategyVersion: STRATEGY_VERSION,
        dryRun: Boolean(input.dryRun),
        dataSource,
        executionStatus: "planned",
        executedTradeId: null,
        createdAt: timestamp,
      };
    }
  }

  if (hasPosition) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: "Brak nowego wejscia: pozycja dla symbolu juz istnieje.",
      timestamp,
      dataSource,
    });
  }

  if (input.portfolio.openPositionsCount >= MAX_POSITIONS) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: "Brak nowego wejscia: osiagnieto limit otwartych pozycji.",
      timestamp,
      dataSource,
    });
  }

  if (input.portfolio.cash < MIN_FREE_CASH) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: `Brak nowego wejscia: gotowka ponizej minimum (${MIN_FREE_CASH}).`,
      timestamp,
      dataSource,
    });
  }

  if (candidate.score < MIN_BUY_SCORE) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: `Brak nowego wejscia: score ${candidate.score} poniżej progu ${MIN_BUY_SCORE}.`,
      timestamp,
      dataSource,
    });
  }

  const quantity = computeBuyQuantity(input.portfolio, candidate);
  if (quantity <= 0) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: "Brak nowego wejscia: za niski budzet lub zbyt szeroki stop-loss.",
      timestamp,
      dataSource,
    });
  }

  const notional = Number((quantity * candidate.entryPrice).toFixed(2));
  const maxAllowedNotional = Number((input.portfolio.equity * MAX_POSITION_NOTIONAL_PCT).toFixed(2));
  if (notional > maxAllowedNotional) {
    return buildHoldDecision({
      recommendation: candidate,
      reason: `Brak nowego wejscia: przekroczony limit pozycji (${MAX_POSITION_NOTIONAL_PCT * 100}% kapitalu).`,
      timestamp,
      dataSource,
    });
  }

  return {
    id: `${candidate.symbol}-${timestamp}-buy`,
    symbol: candidate.symbol,
    action: "BUY",
    direction: candidate.direction,
    score: candidate.score,
    quantity,
    seenPrice: candidate.entryPrice,
    executionPrice: candidate.entryPrice,
    value: notional,
    stopLoss: candidate.stopLoss,
    takeProfit: candidate.takeProfit,
    reason: "Wejscie: wysoki score, dodatni edge i wolny limit pozycji.",
    strategyVersion: STRATEGY_VERSION,
    dryRun: Boolean(input.dryRun),
    dataSource,
    executionStatus: "planned",
    executedTradeId: null,
    createdAt: timestamp,
  };
}
