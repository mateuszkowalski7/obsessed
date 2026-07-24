import dayjs from "dayjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisRunResult } from "@/lib/analytics/engine";
import type { MarketDataSnapshot } from "@/lib/market-data/types";
import type { DailyAnalysisOutput, InvestmentRecommendation, PortfolioSnapshot } from "@/types/domain";

type Json = Record<string, unknown>;

type FallbackEvent = {
  table: string;
  reason: string;
  at: string;
  context: Json;
};

interface FallbackState {
  marketDataSnapshots: Json[];
  recommendationHistory: Json[];
  portfolioRiskSnapshots: Json[];
  calibrationPoints: Json[];
  events: FallbackEvent[];
}

declare global {
  var __supabasePersistenceFallback: FallbackState | undefined;
}

function fallbackState() {
  if (!global.__supabasePersistenceFallback) {
    global.__supabasePersistenceFallback = {
      marketDataSnapshots: [],
      recommendationHistory: [],
      portfolioRiskSnapshots: [],
      calibrationPoints: [],
      events: [],
    };
  }
  return global.__supabasePersistenceFallback;
}

function isProd() {
  return process.env.NODE_ENV === "production";
}

function logFallbackUsed(table: string, reason: string, context: Json) {
  const event: FallbackEvent = {
    table,
    reason,
    at: new Date().toISOString(),
    context,
  };
  fallbackState().events.unshift(event);
  console.warn("[fallback_used]", JSON.stringify(event));
}

function requireSupabaseForUser(table: string, userId: string | null | undefined, supabase: SupabaseClient | null) {
  if (process.env.SUPABASE_FORCE_FAIL === "1") {
    logFallbackUsed(table, "forced_supabase_failure", {});
    if (isProd()) {
      throw new Error(`${table}: forced Supabase failure in production.`);
    }
    return false;
  }

  if (!userId) {
    logFallbackUsed(table, "missing_user_context", {});
    return false;
  }

  if (!supabase) {
    logFallbackUsed(table, "missing_supabase_client", { userId });
    if (isProd()) {
      throw new Error(`${table}: supabase client unavailable in production.`);
    }
    return false;
  }

  return true;
}

function handleWriteError(table: string, userId: string, error: unknown, context: Json) {
  const message = error instanceof Error ? error.message : String(error);
  logFallbackUsed(table, "supabase_write_error", { userId, message, ...context });
  if (isProd()) {
    throw new Error(`${table}: supabase write failed (${message}).`);
  }
}

export async function writeMarketDataSnapshots(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  snapshot: MarketDataSnapshot;
}) {
  const { userId, supabase, snapshot } = params;
  const canUseSupabase = requireSupabaseForUser("market_data_snapshots", userId, supabase);

  const rows = snapshot.datasets.map((dataset) => ({
    user_id: userId,
    symbol: dataset.quote.symbol,
    asset_type: dataset.quality.instrument_type,
    provider: dataset.quality.provider,
    requested_timeframe: dataset.quality.requested_timeframe,
    price: dataset.quote.price,
    source_timestamp: dataset.quality.source_timestamp ?? null,
    fetched_at: dataset.quality.fetched_at,
    freshness_seconds: dataset.quality.freshness_seconds,
    quality_score: dataset.quality.quality_score,
    quality_status: dataset.quality.status,
    market_open: dataset.quality.diagnostics.market_open,
    session_type: dataset.quality.diagnostics.session_type,
    can_generate_analysis: dataset.quality.can_generate_analysis,
    can_generate_immediate_trade_signal: dataset.quality.can_generate_immediate_trade_signal,
    can_generate_recommendation: dataset.quality.can_generate_recommendation,
    data_age_seconds: dataset.quality.diagnostics.data_age_seconds,
    allowed_age_seconds: dataset.quality.diagnostics.allowed_age_seconds,
    source_timestamp_utc: dataset.quality.diagnostics.source_timestamp_utc ?? null,
    source_timestamp_exchange: dataset.quality.diagnostics.source_timestamp_exchange ?? null,
    source_timestamp_warsaw: dataset.quality.diagnostics.source_timestamp_warsaw ?? null,
    exchange_timezone: dataset.quality.exchange_timezone,
    missing_fields: dataset.quality.missing_fields,
    quality_metadata: {
      diagnostics: dataset.quality.diagnostics,
      error_code: dataset.quality.error_code ?? null,
      error_reason: dataset.quality.error_reason ?? null,
    },
    raw_payload: {
      quote: dataset.quote,
      quality: {
        provider: dataset.quality.provider,
        status: dataset.quality.status,
        score: dataset.quality.quality_score,
      },
    },
    snapshot_at: snapshot.asOf,
    payload: {
      canGenerateRecommendation: snapshot.canGenerateRecommendation,
      requestedTimeframe: snapshot.requestedTimeframe,
    },
  }));

  if (!canUseSupabase) {
    fallbackState().marketDataSnapshots.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  const scopedSupabase = supabase as SupabaseClient;
  const { error } = await scopedSupabase.from("market_data_snapshots").insert(rows as never);
  if (error) {
    handleWriteError("market_data_snapshots", userId!, error, { rows: rows.length });
    fallbackState().marketDataSnapshots.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  return { source: "supabase" as const, count: rows.length };
}

export async function getLatestValidMarketSnapshot(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  symbol: string;
}) {
  const symbol = params.symbol.toUpperCase();

  if (!params.userId || !params.supabase) {
    logFallbackUsed("market_data_snapshots", "read_fallback_missing_context", { symbol });
    const fallback = [...fallbackState().marketDataSnapshots]
      .reverse()
      .find((row) => String(row.symbol ?? "").toUpperCase() === symbol);
    return { source: "runtime_fallback" as const, row: fallback ?? null };
  }

  const { data, error } = await params.supabase
    .from("market_data_snapshots")
    .select("*")
    .eq("user_id", params.userId)
    .eq("symbol", symbol)
    .in("quality_status", ["fresh", "delayed", "last_valid_close", "market_closed"]) 
    .order("snapshot_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logFallbackUsed("market_data_snapshots", "read_error", {
      symbol,
      message: error.message,
    });
    const fallback = [...fallbackState().marketDataSnapshots]
      .reverse()
      .find((row) => String(row.symbol ?? "").toUpperCase() === symbol);
    return { source: "runtime_fallback" as const, row: fallback ?? null };
  }

  return { source: "supabase" as const, row: (data as Json | null) ?? null };
}

function recommendationStatus(rec: InvestmentRecommendation) {
  if (rec.action === "NO_TRADE") return "blocked";
  return "active";
}

function toHistoryRow(input: {
  userId: string;
  symbol: string;
  recommendationId: string | null;
  previous: Json | null;
  current: InvestmentRecommendation | null;
  blockedReason?: string;
  gateResult: Json;
  modelVersion: string;
  strategyVersion: string;
  changedAt: string;
}) {
  const previousEdgeContainer = input.previous
    ? (input.previous.edge_score_json as { score?: number } | undefined)
    : undefined;
  const previousRating = input.previous ? Number(input.previous.score ?? 0) : null;
  const previousEdge = input.previous ? Number(previousEdgeContainer?.score ?? 0) : null;
  const previousStatus = input.previous ? String(input.previous.action ?? "unknown") : null;

  const newRating = input.current ? input.current.score : null;
  const newEdge = input.current ? input.current.edgeScore.score : null;
  const newStatus = input.current ? recommendationStatus(input.current) : "blocked";

  return {
    user_id: input.userId,
    recommendation_id: input.recommendationId,
    symbol: input.symbol,
    old_rating: previousRating,
    new_rating: newRating,
    old_edge_score: previousEdge,
    new_edge_score: newEdge,
    old_action: previousStatus,
    new_action: input.current?.action ?? "NO_TRADE",
    old_status: previousStatus,
    new_status: newStatus,
    data_quality_gate: input.gateResult,
    model_version: input.modelVersion,
    strategy_version: input.strategyVersion,
    change_reason:
      input.blockedReason ??
      (input.previous ? "Recommendation refreshed." : "Recommendation created."),
    changed_at: input.changedAt,
    payload: {
      current: input.current,
      previous: input.previous,
      blockedReason: input.blockedReason ?? null,
    },
  };
}

export async function writeRecommendationHistory(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  output: DailyAnalysisOutput;
  run: AnalysisRunResult;
  insertedBySymbol: Record<string, string>;
}) {
  const { userId, supabase, output, run, insertedBySymbol } = params;
  const canUseSupabase = requireSupabaseForUser("recommendation_history", userId, supabase);

  const symbols = new Set<string>();
  output.opportunities.forEach((item) => symbols.add(item.symbol.toUpperCase()));
  output.rejected.forEach((item) => symbols.add(item.symbol.toUpperCase()));

  const previousBySymbol = new Map<string, Json>();

  if (canUseSupabase) {
    const scopedSupabase = supabase as SupabaseClient;
    for (const symbol of symbols) {
      const { data } = await scopedSupabase
        .from("recommendations")
        .select("symbol,score,action,edge_score_json,created_at")
        .eq("user_id", userId)
        .eq("symbol", symbol)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) {
        previousBySymbol.set(symbol, data as Json);
      }
    }
  }

  const gateResult = {
    canGenerateAnalysis: run.marketSnapshot.canGenerateAnalysis,
    canGenerateImmediateTradeSignal: run.marketSnapshot.canGenerateImmediateTradeSignal,
    canGenerateRecommendation: run.marketSnapshot.canGenerateRecommendation,
    issues: run.marketSnapshot.issues,
  };

  const rows: Json[] = [];

  output.opportunities.forEach((item) => {
    const symbol = item.symbol.toUpperCase();
    rows.push(
      toHistoryRow({
        userId: userId ?? "",
        symbol,
        recommendationId: insertedBySymbol[symbol] ?? null,
        previous: previousBySymbol.get(symbol) ?? null,
        current: item,
        gateResult,
        modelVersion: run.audit.model,
        strategyVersion: run.audit.factorsVersion,
        changedAt: output.asOf,
      }),
    );
  });

  output.rejected.forEach((item) => {
    const symbol = item.symbol.toUpperCase();
    rows.push(
      toHistoryRow({
        userId: userId ?? "",
        symbol,
        recommendationId: insertedBySymbol[symbol] ?? null,
        previous: previousBySymbol.get(symbol) ?? null,
        current: null,
        blockedReason: item.reason,
        gateResult,
        modelVersion: run.audit.model,
        strategyVersion: run.audit.factorsVersion,
        changedAt: output.asOf,
      }),
    );
  });

  if (rows.length === 0 && output.noTradeMessage) {
    run.marketSnapshot.datasets.forEach((dataset) => {
      const symbol = dataset.quote.symbol.toUpperCase();
      rows.push(
        toHistoryRow({
          userId: userId ?? "",
          symbol,
          recommendationId: insertedBySymbol[symbol] ?? null,
          previous: previousBySymbol.get(symbol) ?? null,
          current: null,
          blockedReason: output.noTradeMessage,
          gateResult,
          modelVersion: run.audit.model,
          strategyVersion: run.audit.factorsVersion,
          changedAt: output.asOf,
        }),
      );
    });
  }

  if (!canUseSupabase) {
    fallbackState().recommendationHistory.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  const scopedSupabase = supabase as SupabaseClient;
  const { error } = await scopedSupabase.from("recommendation_history").insert(rows as never);
  if (error) {
    handleWriteError("recommendation_history", userId!, error, { rows: rows.length });
    fallbackState().recommendationHistory.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  return { source: "supabase" as const, count: rows.length };
}

export async function getRecommendationHistory(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  symbol?: string;
  recommendationId?: string;
}) {
  if (!params.userId || !params.supabase) {
    logFallbackUsed("recommendation_history", "read_fallback_missing_context", {
      symbol: params.symbol ?? null,
      recommendationId: params.recommendationId ?? null,
    });
    let items = [...fallbackState().recommendationHistory];
    if (params.symbol) {
      const symbol = params.symbol.toUpperCase();
      items = items.filter((row) => String(row.symbol ?? "").toUpperCase() === symbol);
    }
    if (params.recommendationId) {
      items = items.filter((row) => String(row.recommendation_id ?? "") === params.recommendationId);
    }
    return { source: "runtime_fallback" as const, rows: items.slice(-50).reverse() };
  }

  let query = params.supabase
    .from("recommendation_history")
    .select("*")
    .eq("user_id", params.userId)
    .order("changed_at", { ascending: false })
    .limit(100);

  if (params.symbol) {
    query = query.eq("symbol", params.symbol.toUpperCase());
  }

  if (params.recommendationId) {
    query = query.eq("recommendation_id", params.recommendationId);
  }

  const { data, error } = await query;
  if (error) {
    logFallbackUsed("recommendation_history", "read_error", { message: error.message });
    return { source: "runtime_fallback" as const, rows: [...fallbackState().recommendationHistory].slice(-50).reverse() };
  }

  return { source: "supabase" as const, rows: (data as Json[]) ?? [] };
}

function stddev(values: number[]) {
  if (values.length < 2) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + ((v - mean) ** 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function classifyAssetClass(symbol: string) {
  const upper = symbol.toUpperCase();
  if (upper === "SPY" || upper === "QQQ") return "etf";
  if (upper.endsWith("USD") && upper.length === 6) return "fx";
  return "equity";
}

function buildPortfolioRiskRow(input: {
  userId: string;
  portfolio: PortfolioSnapshot;
  context: Json;
}) {
  const equity = input.portfolio.equity;
  const freeCash = input.portfolio.cash;
  const invested = Math.max(0, equity - freeCash);

  const positionValues = input.portfolio.positions.map((item) => ({
    symbol: item.symbol,
    value: Math.abs(item.quantity * item.marketPrice),
    assetClass: classifyAssetClass(item.symbol),
    currency: "USD",
    sector: "unknown",
  }));

  const totalPositionValue = positionValues.reduce((acc, row) => acc + row.value, 0);
  const topPosition = positionValues.sort((a, b) => b.value - a.value)[0];
  const largestConcentration = totalPositionValue > 0 && topPosition
    ? Number(((topPosition.value / totalPositionValue) * 100).toFixed(4))
    : 0;

  const returns = input.portfolio.equityCurve
    .slice(1)
    .map((point, idx) => (point.value - input.portfolio.equityCurve[idx].value) / input.portfolio.equityCurve[idx].value);

  const volatility = Number((stddev(returns) * Math.sqrt(252) * 100).toFixed(4));

  const sectorExposure = [
    {
      sector: "unknown",
      exposurePct: totalPositionValue > 0 ? 100 : 0,
    },
  ];

  const currencyExposure = [
    {
      currency: "USD",
      exposurePct: totalPositionValue > 0 ? 100 : 0,
    },
  ];

  const assetExposureMap = new Map<string, number>();
  positionValues.forEach((row) => {
    assetExposureMap.set(row.assetClass, (assetExposureMap.get(row.assetClass) ?? 0) + row.value);
  });
  const assetClassExposure = [...assetExposureMap.entries()].map(([assetClass, value]) => ({
    assetClass,
    exposurePct: totalPositionValue > 0 ? Number(((value / totalPositionValue) * 100).toFixed(4)) : 0,
  }));

  const breaches: Array<{ code: string; severity: string; message: string }> = [];
  if (largestConcentration > 35) {
    breaches.push({
      code: "largest_position_concentration",
      severity: "high",
      message: `Largest position concentration ${largestConcentration}% exceeds 35%.`,
    });
  }

  if (Math.abs(input.portfolio.maxDrawdownPct) > 20) {
    breaches.push({
      code: "drawdown_limit",
      severity: "high",
      message: `Drawdown ${input.portfolio.maxDrawdownPct}% exceeds 20%.`,
    });
  }

  const openRisk = Number((positionValues.reduce((acc, row) => acc + row.value, 0) * 0.02).toFixed(4));

  return {
    user_id: input.userId,
    symbol: null,
    total_risk_score: Number(Math.min(100, Math.max(0, 0.5 * largestConcentration + 0.5 * Math.abs(input.portfolio.maxDrawdownPct))).toFixed(2)),
    concentration_risk: Number(Math.min(100, largestConcentration).toFixed(2)),
    correlation_risk: 50,
    value_at_risk_pct: Number((Math.max(0.5, volatility * 0.06)).toFixed(4)),
    expected_shortfall_pct: Number((Math.max(0.7, volatility * 0.08)).toFixed(4)),
    max_potential_drawdown_pct: Math.abs(input.portfolio.maxDrawdownPct),
    portfolio_value: equity,
    free_cash: freeCash,
    invested_capital: invested,
    open_risk: openRisk,
    largest_position_concentration_pct: largestConcentration,
    positions_count: input.portfolio.positions.length,
    drawdown_pct: Math.abs(input.portfolio.maxDrawdownPct),
    volatility,
    sector_exposure: sectorExposure,
    currency_exposure: currencyExposure,
    asset_class_exposure: assetClassExposure,
    risk_breaches: breaches,
    snapshot_at: new Date().toISOString(),
    payload: {
      context: input.context,
      portfolio: {
        equity: input.portfolio.equity,
        cash: input.portfolio.cash,
        roiPct: input.portfolio.roiPct,
        pnl: input.portfolio.pnl,
      },
      tradesCount: input.portfolio.trades.length,
    },
  };
}

export async function writePortfolioRiskSnapshot(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  portfolio: PortfolioSnapshot;
  context: Json;
}) {
  const { userId, supabase, portfolio, context } = params;
  const canUseSupabase = requireSupabaseForUser("portfolio_risk_snapshots", userId, supabase);
  const row = buildPortfolioRiskRow({
    userId: userId ?? "",
    portfolio,
    context,
  });

  if (!canUseSupabase) {
    fallbackState().portfolioRiskSnapshots.push(row);
    return { source: "runtime_fallback" as const };
  }

  const scopedSupabase = supabase as SupabaseClient;
  const { error } = await scopedSupabase.from("portfolio_risk_snapshots").insert(row as never);
  if (error) {
    handleWriteError("portfolio_risk_snapshots", userId!, error, {});
    fallbackState().portfolioRiskSnapshots.push(row);
    return { source: "runtime_fallback" as const };
  }

  return { source: "supabase" as const };
}

export async function getPortfolioRiskSnapshots(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  from?: string;
  to?: string;
  limit?: number;
}) {
  const limit = params.limit ?? 100;

  if (!params.userId || !params.supabase) {
    logFallbackUsed("portfolio_risk_snapshots", "read_fallback_missing_context", {});
    return {
      source: "runtime_fallback" as const,
      rows: [...fallbackState().portfolioRiskSnapshots].slice(-limit).reverse(),
    };
  }

  let query = params.supabase
    .from("portfolio_risk_snapshots")
    .select("*")
    .eq("user_id", params.userId)
    .order("snapshot_at", { ascending: false })
    .limit(limit);

  if (params.from) {
    query = query.gte("snapshot_at", params.from);
  }

  if (params.to) {
    query = query.lte("snapshot_at", params.to);
  }

  const { data, error } = await query;
  if (error) {
    logFallbackUsed("portfolio_risk_snapshots", "read_error", { message: error.message });
    return {
      source: "runtime_fallback" as const,
      rows: [...fallbackState().portfolioRiskSnapshots].slice(-limit).reverse(),
    };
  }

  return {
    source: "supabase" as const,
    rows: (data as Json[]) ?? [],
  };
}

export async function writePendingCalibrationPoints(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  recommendations: InvestmentRecommendation[];
  recommendationIds: Record<string, string>;
  modelVersion: string;
  strategyVersion: string;
  predictionTimestamp: string;
}) {
  const { userId, supabase } = params;
  const canUseSupabase = requireSupabaseForUser("calibration_points", userId, supabase);

  const rows = params.recommendations.map((item) => ({
    user_id: userId,
    recommendation_id: params.recommendationIds[item.symbol.toUpperCase()] ?? null,
    symbol: item.symbol,
    model_name: "recommendation-engine",
    model_version: params.modelVersion,
    strategy_version: params.strategyVersion,
    predicted_direction: item.direction,
    predicted_confidence_pct: item.successProbabilityPct,
    rating: item.score,
    edge_score: item.edgeScore.score,
    requested_timeframe: item.horizon,
    market_regime: item.regime,
    analysis_quality_score: item.analysisQuality.score,
    prediction_timestamp: params.predictionTimestamp,
    evaluation_horizon: item.horizon,
    outcome_status: "pending",
    observed_at: params.predictionTimestamp,
    payload: {
      expectedValue: item.expectedValue,
      stopLoss: item.stopLoss,
      takeProfit: item.takeProfit,
    },
  }));

  if (rows.length === 0) {
    return { source: "supabase" as const, count: 0 };
  }

  if (!canUseSupabase) {
    fallbackState().calibrationPoints.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  const scopedSupabase = supabase as SupabaseClient;
  const { error } = await scopedSupabase.from("calibration_points").insert(rows as never);
  if (error) {
    handleWriteError("calibration_points", userId!, error, { rows: rows.length });
    fallbackState().calibrationPoints.push(...rows);
    return { source: "runtime_fallback" as const, count: rows.length };
  }

  return { source: "supabase" as const, count: rows.length };
}

export async function finalizePendingCalibrationPoint(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  recommendation: InvestmentRecommendation;
  closePrice: number;
  outcomeTimestamp?: string;
}) {
  const { userId, supabase, recommendation, closePrice } = params;
  const canUseSupabase = requireSupabaseForUser("calibration_points", userId, supabase);
  const outcomeTimestamp = params.outcomeTimestamp ?? new Date().toISOString();

  const success = recommendation.direction === "LONG"
    ? closePrice > recommendation.entryPrice
    : closePrice < recommendation.entryPrice;
  const realizedReturnPct = Number(
    (((closePrice - recommendation.entryPrice) / recommendation.entryPrice) *
      (recommendation.direction === "LONG" ? 1 : -1) *
      100).toFixed(4),
  );

  if (!canUseSupabase) {
    logFallbackUsed("calibration_points", "update_pending_fallback", {
      symbol: recommendation.symbol,
    });
    fallbackState().calibrationPoints.push({
      symbol: recommendation.symbol,
      outcome_status: success ? "success" : "failure",
      realized_return_pct: realizedReturnPct,
      outcome_timestamp: outcomeTimestamp,
      pending_update: true,
    });
    return { source: "runtime_fallback" as const };
  }

  const scopedSupabase = supabase as SupabaseClient;
  const { data: pending, error: pendingError } = await scopedSupabase
    .from("calibration_points")
    .select("id")
    .eq("user_id", userId)
    .eq("symbol", recommendation.symbol)
    .eq("outcome_status", "pending")
    .order("prediction_timestamp", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (pendingError) {
    handleWriteError("calibration_points", userId!, pendingError, { step: "select_pending" });
    return { source: "runtime_fallback" as const };
  }

  if (!pending) {
    logFallbackUsed("calibration_points", "missing_pending_record", {
      symbol: recommendation.symbol,
    });
    return { source: "runtime_fallback" as const };
  }

  const brierError = Number((((recommendation.successProbabilityPct / 100) - (success ? 1 : 0)) ** 2).toFixed(6));

  const { error } = await scopedSupabase
    .from("calibration_points")
    .update({
      outcome_status: success ? "success" : "failure",
      realized_success: success,
      realized_return_pct: realizedReturnPct,
      outcome_timestamp: outcomeTimestamp,
      brier_error: brierError,
      observed_at: outcomeTimestamp,
      updated_at: outcomeTimestamp,
    } as never)
    .eq("id", (pending as { id: string }).id)
    .eq("user_id", userId);

  if (error) {
    handleWriteError("calibration_points", userId!, error, { step: "update_pending" });
    return { source: "runtime_fallback" as const };
  }

  return { source: "supabase" as const };
}

export async function getCalibrationPoints(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  status?: "pending" | "success" | "failure";
  limit?: number;
}) {
  const limit = params.limit ?? 100;

  if (!params.userId || !params.supabase) {
    logFallbackUsed("calibration_points", "read_fallback_missing_context", {});
    let rows = [...fallbackState().calibrationPoints];
    if (params.status) {
      rows = rows.filter((row) => String(row.outcome_status ?? "pending") === params.status);
    }
    return { source: "runtime_fallback" as const, rows: rows.slice(-limit).reverse() };
  }

  let query = params.supabase
    .from("calibration_points")
    .select("*")
    .eq("user_id", params.userId)
    .order("prediction_timestamp", { ascending: false })
    .limit(limit);

  if (params.status) {
    query = query.eq("outcome_status", params.status);
  }

  const { data, error } = await query;
  if (error) {
    logFallbackUsed("calibration_points", "read_error", { message: error.message });
    return { source: "runtime_fallback" as const, rows: [...fallbackState().calibrationPoints].slice(-limit).reverse() };
  }

  return { source: "supabase" as const, rows: (data as Json[]) ?? [] };
}

function horizonToDays(horizon: string | null | undefined) {
  if (!horizon) return 5;
  const lower = horizon.toLowerCase();
  if (lower.includes("day") || lower.includes("daily")) return 1;
  if (lower.includes("week")) {
    const matches = lower.match(/(\d+)/g);
    if (!matches || matches.length === 0) return 7;
    const max = Number(matches[matches.length - 1]);
    return Number.isFinite(max) ? max * 7 : 7;
  }
  if (lower.includes("month")) return 30;
  return 5;
}

export async function updateMaturePendingCalibrationPoints(params: {
  userId: string | null | undefined;
  supabase: SupabaseClient | null;
  nowIso?: string;
  limit?: number;
}) {
  const { userId, supabase } = params;
  if (!userId || !supabase) {
    logFallbackUsed("calibration_points", "maturation_process_missing_context", {});
    return { source: "runtime_fallback" as const, updated: 0 };
  }

  const now = dayjs(params.nowIso ?? new Date().toISOString());

  const { data: pendingRows, error: pendingError } = await supabase
    .from("calibration_points")
    .select("id,symbol,predicted_direction,prediction_timestamp,evaluation_horizon,recommendation_id,predicted_confidence_pct")
    .eq("user_id", userId)
    .eq("outcome_status", "pending")
    .order("prediction_timestamp", { ascending: true })
    .limit(params.limit ?? 200);

  if (pendingError) {
    handleWriteError("calibration_points", userId, pendingError, { step: "load_pending_maturation" });
    return { source: "runtime_fallback" as const, updated: 0 };
  }

  let updated = 0;

  for (const row of (pendingRows as Array<Record<string, unknown>>) ?? []) {
    const predictionTs = dayjs(String(row.prediction_timestamp));
    const matureAfterDays = horizonToDays((row.evaluation_horizon as string | undefined) ?? undefined);
    if (now.diff(predictionTs, "day") < matureAfterDays) {
      continue;
    }

    const symbol = String(row.symbol ?? "").toUpperCase();
    const direction = String(row.predicted_direction ?? "LONG").toUpperCase();

    const { data: recRow } = await supabase
      .from("recommendations")
      .select("entry_price")
      .eq("id", String(row.recommendation_id ?? ""))
      .eq("user_id", userId)
      .maybeSingle();

    const entryPrice = Number((recRow as Record<string, unknown> | null)?.entry_price ?? 0);
    if (!(entryPrice > 0)) {
      continue;
    }

    const { data: snapshotRow } = await supabase
      .from("market_data_snapshots")
      .select("price,snapshot_at")
      .eq("user_id", userId)
      .eq("symbol", symbol)
      .order("snapshot_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const closePrice = Number((snapshotRow as Record<string, unknown> | null)?.price ?? 0);
    if (!(closePrice > 0)) {
      continue;
    }

    const success = direction === "LONG" ? closePrice > entryPrice : closePrice < entryPrice;
    const realizedReturnPct = Number((((closePrice - entryPrice) / entryPrice) * (direction === "LONG" ? 1 : -1) * 100).toFixed(4));
    const brierError = Number((((Number(row.predicted_confidence_pct ?? 50) / 100) - (success ? 1 : 0)) ** 2).toFixed(6));

    const { error: updateError } = await supabase
      .from("calibration_points")
      .update({
        outcome_status: success ? "success" : "failure",
        realized_success: success,
        realized_return_pct: realizedReturnPct,
        outcome_timestamp: (snapshotRow as Record<string, unknown> | null)?.snapshot_at ?? now.toISOString(),
        brier_error: brierError,
        observed_at: now.toISOString(),
      } as never)
      .eq("id", String(row.id))
      .eq("user_id", userId);

    if (updateError) {
      handleWriteError("calibration_points", userId, updateError, {
        step: "mature_update",
        calibrationPointId: String(row.id),
      });
      continue;
    }

    updated += 1;
  }

  return { source: "supabase" as const, updated };
}

export function getFallbackEvents(limit = 100) {
  return fallbackState().events.slice(0, limit);
}
