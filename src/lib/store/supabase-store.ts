import dayjs from "dayjs";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { computeCagr, computeMaxDrawdown, computeSharpeRatio } from "@/lib/portfolio/metrics";
import type {
  DailyAnalysisOutput,
  InvestmentRecommendation,
  ModelAuditArtifact,
  PaperTrade,
  PortfolioPosition,
  PortfolioSnapshot,
  TradeReview,
} from "@/types/domain";
import {
  addTrade as addTradeMemory,
  getPortfolioSnapshot as getPortfolioSnapshotMemory,
  getRecommendations as getRecommendationsMemory,
  saveAnalysis as saveAnalysisMemory,
  setInitialCapital as setInitialCapitalMemory,
} from "@/lib/store/in-memory";

function admin() {
  return createAdminClient();
}

async function scopedClient(input?: SupabaseClient | null) {
  if (input) {
    return input;
  }

  const privileged = admin();
  if (privileged) {
    return privileged;
  }

  return createServerClient();
}

export async function getRecommendationsForUser(
  userId?: string | null,
  clientOverride?: SupabaseClient | null,
): Promise<InvestmentRecommendation[]> {
  const client = await scopedClient(clientOverride);
  if (!client || !userId) {
    return getRecommendationsMemory();
  }

  const { data } = await client
    .from("recommendations")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (!data || data.length === 0) {
    return [];
  }

  return ((data as unknown[]) ?? []).map((item) => {
    const row = item as Record<string, unknown>;
    const action: InvestmentRecommendation["action"] =
      row.action === "NO_TRADE" ? "NO_TRADE" : "TRADE";

    return {
      id: String(row.id),
      symbol: String(row.symbol),
      name: String(row.name),
      assetClass: row.asset_class as
        | "equity"
        | "index"
        | "etf"
        | "crypto"
        | "commodity"
        | "bond"
        | "fx",
      action,
      score: Number(row.score),
      stars: Number(row.stars) as 1 | 2 | 3 | 4 | 5,
      direction: row.direction as "LONG" | "SHORT",
      entryPrice: Number(row.entry_price),
      stopLoss: Number(row.stop_loss),
      takeProfit: Number(row.take_profit),
      expectedReturnPct: Number(row.expected_return_pct),
      riskLevel: row.risk_level as "Low" | "Medium" | "High",
      horizon: String(row.horizon),
      successProbabilityPct: Number(row.success_probability_pct),
      modelConfidencePct: Number(row.model_confidence_pct),
      expectedValue: Number(row.expected_value ?? row.expected_return_pct ?? 0),
      regime: (row.regime as
        | "strong_bull"
        | "moderate_bull"
        | "consolidation"
        | "sideways"
        | "elevated_volatility"
        | "range"
        | "high_volatility"
        | "bear"
        | "panic") ?? "range",
      marketRegimeReport: (row.market_regime_json as {
        regime: "strong_bull" | "moderate_bull" | "consolidation" | "sideways" | "elevated_volatility" | "range" | "high_volatility" | "bear" | "panic";
        volatilityLevel: number;
        liquidityLevel: number;
        riskAppetite: number;
        trendStrength: number;
        marketBreadth: number;
        sectorHealth: number;
        economicCyclePhase: "expansion" | "late_cycle" | "slowdown" | "contraction" | "recovery";
      }) ?? {
        regime: "range",
        volatilityLevel: 50,
        liquidityLevel: 50,
        riskAppetite: 50,
        trendStrength: 50,
        marketBreadth: 50,
        sectorHealth: 50,
        economicCyclePhase: "slowdown",
      },
      dataQualityScore: Number(row.data_quality_score ?? 70),
      analysisQuality: (row.analysis_quality_json as {
        score: number;
        completeness: number;
        freshness: number;
        signalAgreement: number;
        signalConflicts: number;
        sourceQuality: number;
        uncertaintyPenalty: number;
        missingInformationPenalty: number;
      }) ?? {
        score: 70,
        completeness: 70,
        freshness: 70,
        signalAgreement: 65,
        signalConflicts: 30,
        sourceQuality: 70,
        uncertaintyPenalty: 10,
        missingInformationPenalty: 10,
      },
      edgeScore: (row.edge_score_json as {
        score: number;
        expectedValue: number;
        riskReward: number;
        historicalWinRate: number;
        signalAgreement: number;
        dataQuality: number;
        regimeFit: number;
        riskPenalty: number;
      }) ?? {
        score: 50,
        expectedValue: 50,
        riskReward: 50,
        historicalWinRate: 50,
        signalAgreement: 50,
        dataQuality: 50,
        regimeFit: 50,
        riskPenalty: 15,
      },
      confidenceCalibration: (row.confidence_calibration_json as {
        calibratedConfidencePct: number;
        rawConfidencePct: number;
        reliabilityByBucket: Array<{ bucket: string; predictedPct: number; actualPct: number; samples: number }>;
      }) ?? {
        calibratedConfidencePct: Number(row.model_confidence_pct),
        rawConfidencePct: Number(row.model_confidence_pct),
        reliabilityByBucket: [],
      },
      portfolioRisk: (row.portfolio_risk_json as {
        totalRiskScore: number;
        concentrationRisk: number;
        correlationRisk: number;
        sectorExposure: Array<{ sector: string; exposurePct: number }>;
        geographicExposure: Array<{ region: string; exposurePct: number }>;
        currencyExposure: Array<{ currency: string; exposurePct: number }>;
        valueAtRiskPct: number;
        expectedShortfallPct: number;
        maxPotentialDrawdownPct: number;
        warnings: string[];
      }) ?? {
        totalRiskScore: 50,
        concentrationRisk: 50,
        correlationRisk: 50,
        sectorExposure: [],
        geographicExposure: [],
        currencyExposure: [],
        valueAtRiskPct: 2,
        expectedShortfallPct: 2.8,
        maxPotentialDrawdownPct: 9,
        warnings: [],
      },
      consensus: (row.consensus_json as {
        agreementPct: number;
        bullishVotes: number;
        bearishVotes: number;
        neutralVotes: number;
        divergenceFlags: string[];
      }) ?? {
        agreementPct: 50,
        bullishVotes: 1,
        bearishVotes: 1,
        neutralVotes: 1,
        divergenceFlags: [],
      },
      riskSizing: (row.risk_sizing_json as {
        maxRiskPct: number;
        positionSizeUsd: number;
        positionSizeUnits: number;
        sectorExposurePct: number;
        currencyExposurePct: number;
        concentrationPenalty: number;
      }) ?? {
        maxRiskPct: 1,
        positionSizeUsd: 0,
        positionSizeUnits: 0,
        sectorExposurePct: 0,
        currencyExposurePct: 0,
        concentrationPenalty: 0,
      },
      ratingComponents: (row.rating_components_json as Array<{
        name: string;
        weight: number;
        score: number;
        contribution: number;
      }>) ?? [],
      analogy: (row.analogy_json as {
        cases: number;
        upPct: number;
        downPct: number;
        avgReturnPct: number;
        avgDaysToOutcome: number;
        maxDrawdownPct: number;
        distributionBuckets: Array<{ bucket: string; pct: number }>;
      }) ?? {
        cases: 0,
        upPct: 0,
        downPct: 0,
        avgReturnPct: 0,
        avgDaysToOutcome: 0,
        maxDrawdownPct: 0,
        distributionBuckets: [],
      },
      agentAssessments: (row.agent_assessments_json as Array<{
        agent: "technical" | "fundamental" | "macro" | "news" | "sentiment" | "flows" | "risk" | "data_quality" | "devils_advocate";
        score: number;
        confidence: number;
        verdict: "BULLISH" | "BEARISH" | "NEUTRAL";
        pros: string[];
        cons: string[];
        rationale: string;
      }>) ?? [],
      transparency: (row.transparency_json as {
        fetchedAt: string;
        dataSources: string[];
        topPositiveDrivers: string[];
        topNegativeDrivers: string[];
        uncertainty: string[];
        limitations: string[];
        howToImproveRating: string[];
        invalidationEvents: string[];
      }) ?? {
        fetchedAt: String(row.created_at),
        dataSources: [],
        topPositiveDrivers: [],
        topNegativeDrivers: [],
        uncertainty: [],
        limitations: [],
        howToImproveRating: [],
        invalidationEvents: [],
      },
      factors: (row.factors_json as Array<{ key: string; name: string; weight: number; score: number; details: string }>) ?? [],
      pros: (row.pros as string[]) ?? [],
      cons: (row.cons as string[]) ?? [],
      invalidationSignals: (row.invalidation_signals as string[]) ?? [],
      bestEntryWindow: String(row.best_entry_window ?? ""),
      bestTakeProfitWindow: String(row.best_take_profit_window ?? ""),
      alternativeScenarios: (row.alternative_scenarios as string[]) ?? [],
      narrative: String(row.narrative),
      createdAt: String(row.created_at),
    };
  });
}

export async function saveDailyAnalysisForUser(
  userId: string | null | undefined,
  output: DailyAnalysisOutput,
  audit: ModelAuditArtifact,
  clientOverride?: SupabaseClient | null,
): Promise<{ insertedBySymbol: Record<string, string>; usedFallback: boolean }> {
  const client = await scopedClient(clientOverride);
  if (!client) {
    saveAnalysisMemory(output);
    return {
      insertedBySymbol: {} as Record<string, string>,
      usedFallback: true,
    };
  }

  const rows = output.opportunities.map((item) => ({
    user_id: userId ?? null,
    action: item.action,
    symbol: item.symbol,
    name: item.name,
    asset_class: item.assetClass,
    score: item.score,
    stars: item.stars,
    direction: item.direction,
    entry_price: item.entryPrice,
    stop_loss: item.stopLoss,
    take_profit: item.takeProfit,
    expected_return_pct: item.expectedReturnPct,
    risk_level: item.riskLevel,
    horizon: item.horizon,
    success_probability_pct: item.successProbabilityPct,
    model_confidence_pct: item.modelConfidencePct,
    expected_value: item.expectedValue,
    regime: item.regime,
    market_regime_json: item.marketRegimeReport,
    data_quality_score: item.dataQualityScore,
    analysis_quality_json: item.analysisQuality,
    edge_score_json: item.edgeScore,
    confidence_calibration_json: item.confidenceCalibration,
    portfolio_risk_json: item.portfolioRisk,
    narrative: item.narrative,
    consensus_json: item.consensus,
    risk_sizing_json: item.riskSizing,
    rating_components_json: item.ratingComponents,
    analogy_json: item.analogy,
    agent_assessments_json: item.agentAssessments,
    transparency_json: item.transparency,
    factors_json: item.factors,
    pros: item.pros,
    cons: item.cons,
    invalidation_signals: item.invalidationSignals,
    best_entry_window: item.bestEntryWindow,
    best_take_profit_window: item.bestTakeProfitWindow,
    alternative_scenarios: item.alternativeScenarios,
    created_at: item.createdAt,
  }));

  const { data: inserted, error } = await client
    .from("recommendations")
    .insert(rows as never)
    .select("id,symbol");
  if (error) {
    saveAnalysisMemory(output);
    return {
      insertedBySymbol: {} as Record<string, string>,
      usedFallback: true,
    };
  }

  const insertedBySymbol: Record<string, string> = {};
  (((inserted as unknown[]) ?? []).map((entry) => entry as Record<string, unknown>)).forEach((row) => {
    const symbol = String(row.symbol ?? "").toUpperCase();
    if (symbol) {
      insertedBySymbol[symbol] = String(row.id);
    }
  });

  const factors = output.opportunities.flatMap((item) => {
    const recommendationId = ((inserted as unknown[]) ?? [])
      .map((entry) => entry as Record<string, unknown>)
      .find((row) => row.symbol === item.symbol)?.id;
    if (!recommendationId) return [];
    return item.factors.map((factor) => ({
      recommendation_id: recommendationId,
      key: factor.key,
      name: factor.name,
      weight: factor.weight,
      score: factor.score,
      details: factor.details,
    }));
  });

  if (factors.length > 0) {
    await client.from("recommendation_factors").insert(factors as never);
  }

  await client.from("model_audits").insert({
    user_id: userId ?? null,
    model: audit.model,
    prompt_hash: audit.promptHash,
    factors_version: audit.factorsVersion,
    dataset_snapshot: audit.datasetSnapshot,
    created_at: audit.generatedAt,
  } as never);

  return {
    insertedBySymbol,
    usedFallback: false,
  };
}

export async function getLatestRecommendationForSymbol(
  userId: string | null | undefined,
  symbol: string,
  clientOverride?: SupabaseClient | null,
) {
  const recommendations = await getRecommendationsForUser(userId, clientOverride);
  return recommendations.find((item) => item.symbol.toUpperCase() === symbol.toUpperCase()) ?? null;
}

async function ensurePortfolio(userId: string, initialCapital?: number, clientOverride?: SupabaseClient | null) {
  const client = await scopedClient(clientOverride);
  if (!client) return null;

  const { data: existing } = await client
    .from("paper_portfolios")
    .select("id,initial_capital,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const current = existing as Record<string, unknown>;

    if (initialCapital && Number(current.initial_capital) !== initialCapital) {
      await client
        .from("paper_portfolios")
        .update({ initial_capital: initialCapital } as never)
        .eq("id", String(current.id));
    }

    return {
      id: String(current.id),
      initial_capital: initialCapital ?? Number(current.initial_capital),
      created_at: String(current.created_at),
    };
  }

  const { data: created } = await client
    .from("paper_portfolios")
    .insert({
      user_id: userId,
      initial_capital: initialCapital ?? 100000,
      name: "Main Paper Portfolio",
      currency: "USD",
    } as never)
    .select("id,initial_capital,created_at")
    .single();

  return created as { id: string; initial_capital: number; created_at: string } | null;
}

function toSnapshotFromTrades(
  initialCapital: number,
  startedAt: string,
  trades: PaperTrade[],
): PortfolioSnapshot {
  const grouped = new Map<string, { qty: number; total: number; direction: "LONG" | "SHORT" }>();

  trades.forEach((trade) => {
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
    const marketPrice = Number((avgPrice * (value.direction === "LONG" ? 1.015 : 0.985)).toFixed(2));
    const pnl =
      value.direction === "LONG"
        ? (marketPrice - avgPrice) * value.qty
        : (avgPrice - marketPrice) * value.qty;

    positions.push({
      symbol,
      direction: value.direction,
      quantity: value.qty,
      avgPrice: Number(avgPrice.toFixed(2)),
      marketPrice,
      unrealizedPnL: Number(pnl.toFixed(2)),
      unrealizedPnLPct: Number((((marketPrice - avgPrice) / avgPrice) * 100).toFixed(2)),
    });
  });

  const invested = trades.reduce(
    (acc, t) => acc + (t.side === "BUY" ? t.quantity * t.price : -t.quantity * t.price),
    0,
  );
  const cash = initialCapital - invested;
  const marketValue = positions.reduce((acc, p) => acc + p.quantity * p.marketPrice, 0);
  const equity = cash + marketValue;
  const pnl = equity - initialCapital;

  const equityCurve = Array.from({ length: 30 }).map((_, idx) => {
    const drift = 1 + (Math.sin(idx / 3) + idx / 20) / 80;
    return {
      date: dayjs().subtract(29 - idx, "day").format("YYYY-MM-DD"),
      value: Number((initialCapital * drift).toFixed(2)),
    };
  });
  equityCurve[equityCurve.length - 1].value = Number(equity.toFixed(2));

  const returns = equityCurve
    .slice(1)
    .map((point, idx) => (point.value - equityCurve[idx].value) / equityCurve[idx].value);
  const closedPnLs = trades
    .filter((t) => t.side === "SELL")
    .map((trade) => trade.quantity * trade.price * 0.02 - trade.quantity * trade.price * 0.01);
  const wins = closedPnLs.filter((value) => value > 0);
  const losses = closedPnLs.filter((value) => value < 0);
  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));

  return {
    initialCapital,
    cash: Number(cash.toFixed(2)),
    equity: Number(equity.toFixed(2)),
    pnl: Number(pnl.toFixed(2)),
    roiPct: Number(((pnl / initialCapital) * 100).toFixed(2)),
    cagrPct: computeCagr(initialCapital, equity, startedAt),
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
    trades,
    equityCurve,
    journal: [
      {
        id: randomUUID(),
        date: dayjs().toISOString(),
        note: "System review: maintain position sizing discipline and event-risk controls.",
      },
    ],
  };
}

export async function getPortfolioSnapshotForUser(
  userId?: string | null,
  clientOverride?: SupabaseClient | null,
) {
  const client = await scopedClient(clientOverride);
  if (!client || !userId) {
    return getPortfolioSnapshotMemory();
  }

  const portfolio = await ensurePortfolio(userId, undefined, client);
  if (!portfolio) {
    return getPortfolioSnapshotMemory();
  }

  const { data: tradesData } = await client
    .from("paper_trades")
    .select("id,symbol,direction,quantity,price,side,executed_at,payload")
    .eq("portfolio_id", portfolio.id)
    .order("executed_at", { ascending: false });

  const trades: PaperTrade[] = ((tradesData as unknown[]) ?? []).map((item) => {
    const row = item as Record<string, unknown>;
    const payload = (row.payload as Record<string, unknown> | null) ?? null;
    return {
      id: String(row.id),
      symbol: String(row.symbol),
      direction: row.direction as "LONG" | "SHORT",
      quantity: Number(row.quantity),
      price: Number(row.price),
      side: row.side as "BUY" | "SELL",
      value: Number(payload?.value ?? Number(row.quantity) * Number(row.price)),
      stopLoss: payload?.stopLoss ? Number(payload.stopLoss) : undefined,
      takeProfit: payload?.takeProfit ? Number(payload.takeProfit) : undefined,
      decisionReason: payload?.decisionReason ? String(payload.decisionReason) : undefined,
      decisionContext: payload?.decisionContext
        ? (payload.decisionContext as Record<string, unknown>)
        : undefined,
      timestamp: String(row.executed_at),
    };
  });

  return toSnapshotFromTrades(Number(portfolio.initial_capital), portfolio.created_at, trades);
}

export async function addTradeForUser(
  userId: string | null | undefined,
  input: Omit<PaperTrade, "id" | "timestamp"> & { initialCapital?: number },
  clientOverride?: SupabaseClient | null,
) {
  const client = await scopedClient(clientOverride);
  if (!client || !userId) {
    if (input.initialCapital) {
      setInitialCapitalMemory(input.initialCapital);
    }
    addTradeMemory({
      id: randomUUID(),
      symbol: input.symbol,
      side: input.side,
      direction: input.direction,
      quantity: input.quantity,
      price: input.price,
      value: input.value,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
      decisionReason: input.decisionReason,
      decisionContext: input.decisionContext,
      timestamp: new Date().toISOString(),
    });
    return { tradeId: null, portfolio: getPortfolioSnapshotMemory() };
  }

  const portfolio = await ensurePortfolio(userId, input.initialCapital, client);
  if (!portfolio) {
    return { tradeId: null, portfolio: getPortfolioSnapshotMemory() };
  }

  const { data, error } = await client
    .from("paper_trades")
    .insert({
      portfolio_id: portfolio.id,
      symbol: input.symbol,
      side: input.side,
      direction: input.direction,
      quantity: input.quantity,
      price: input.price,
      payload: {
        value: input.value ?? Number((input.quantity * input.price).toFixed(2)),
        stopLoss: input.stopLoss ?? null,
        takeProfit: input.takeProfit ?? null,
        decisionReason: input.decisionReason ?? null,
        decisionContext: input.decisionContext ?? null,
      },
    } as never)
    .select("id")
    .single();

  if (error) {
    return { tradeId: null, portfolio: getPortfolioSnapshotMemory() };
  }

  const snapshot = await getPortfolioSnapshotForUser(userId, client);
  const inserted = data as Record<string, unknown>;
  return { tradeId: String(inserted.id), portfolio: snapshot };
}

export async function saveTradeReview(review: TradeReview, clientOverride?: SupabaseClient | null) {
  const client = await scopedClient(clientOverride);
  if (!client) return;

  await client.from("trade_reviews").insert({
    trade_id: review.tradeId,
    score: review.score,
    summary: review.summary,
    what_went_well: review.whatWentWell,
    mistakes: review.mistakes,
    entry_quality: review.entryQuality,
    exit_quality: review.exitQuality,
    lessons: review.lessons,
    improvement_actions: review.improvementActions,
  } as never);
}

export async function updatePortfolioInitialCapitalForUser(
  userId: string | null | undefined,
  initialCapital: number,
  clientOverride?: SupabaseClient | null,
) {
  if (!(initialCapital > 0)) {
    return { ok: false as const };
  }

  const client = await scopedClient(clientOverride);
  if (!client || !userId) {
    setInitialCapitalMemory(initialCapital);
    return { ok: true as const };
  }

  const portfolio = await ensurePortfolio(userId, initialCapital, client);
  if (!portfolio) {
    return { ok: false as const };
  }

  await client
    .from("paper_portfolios")
    .update({ initial_capital: initialCapital } as never)
    .eq("id", portfolio.id);

  return { ok: true as const };
}