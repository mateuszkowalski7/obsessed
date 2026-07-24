import dayjs from "dayjs";
import { buildFactors } from "@/lib/analytics/scoring";
import { runSpecializedAgents } from "@/lib/institutional/agents";
import { computeAnalysisQuality } from "@/lib/institutional/analysis-quality";
import { buildConsensus } from "@/lib/institutional/consensus";
import { assessDataQuality } from "@/lib/institutional/data-quality";
import { computeEdgeScore } from "@/lib/institutional/edge-score";
import { buildExplainability } from "@/lib/institutional/explainability";
import { findHistoricalAnalogies } from "@/lib/institutional/historical-analogies";
import { detectMarketRegime } from "@/lib/institutional/market-regime";
import { prefilterCandidates } from "@/lib/institutional/prefilter";
import { computePortfolioRiskReport } from "@/lib/institutional/portfolio-risk";
import { computeTransparentRating } from "@/lib/institutional/rating-engine";
import { computeRiskSizing } from "@/lib/institutional/risk-engine";
import { buildWatchlistSummary } from "@/lib/institutional/watchlist";
import { calibrateConfidence } from "@/lib/learning/confidence-calibration";
import { generateNarrative } from "@/lib/openai/client";
import type { DailyAnalysisOutput, InvestmentRecommendation, PortfolioSnapshot } from "@/types/domain";
import type { MarketQuote, MarketNewsItem } from "@/lib/market-data/provider";

function toAssetClass(symbol: string): InvestmentRecommendation["assetClass"] {
  if (symbol.endsWith("USD") && symbol.length === 6) return "fx";
  if (symbol === "BTCUSD") return "crypto";
  if (symbol === "XAUUSD") return "commodity";
  if (symbol === "SPY" || symbol === "QQQ") return "etf";
  return "equity";
}

function riskLevelByScore(score: number): InvestmentRecommendation["riskLevel"] {
  if (score < 58) return "High";
  if (score < 78) return "Medium";
  return "Low";
}

function stars(score: number): 1 | 2 | 3 | 4 | 5 {
  if (score >= 90) return 5;
  if (score >= 80) return 4;
  if (score >= 70) return 3;
  if (score >= 60) return 2;
  return 1;
}

function expectedValue(input: {
  successProbabilityPct: number;
  takeProfitPct: number;
  stopLossPct: number;
}) {
  const p = input.successProbabilityPct / 100;
  return Number((p * input.takeProfitPct - (1 - p) * input.stopLossPct).toFixed(2));
}

function minimumWhyNotBuy(base: string[]) {
  const defaults = [
    "Ryzyko wynikow kwartalnych lub guidance managementu.",
    "Wycena moze byc wymagajaca wzgledem historii i sektora.",
    "Sentyment moze szybko sie odwrocic po danych makro.",
    "Plynnosc instrumentu moze spasc w warunkach stressu.",
    "Rosnaca korelacja portfela obniza dywersyfikacje.",
  ];

  const merged = [...base, ...defaults];
  return merged.slice(0, 5);
}

export async function runInstitutionalOrchestration(input: {
  quotes: MarketQuote[];
  newsflow: MarketNewsItem[];
  portfolio?: PortfolioSnapshot;
}): Promise<DailyAnalysisOutput> {
  const prefiltered = prefilterCandidates(
    input.quotes.map((quote) => ({
      symbol: quote.symbol,
      name: quote.name,
      price: quote.price,
      momentum: quote.changePct,
      volatility: quote.volatility,
      liquidityScore: Math.min(100, Math.round(Math.log10(Math.max(1, quote.volume + 1)) * 20)),
      qualityGateScore: Math.max(45, 70 - quote.volatility * 35 + Math.max(0, quote.changePct) * 4),
    })),
    6,
  );

  const newsSentiment =
    input.newsflow.length === 0
      ? 0
      : input.newsflow.reduce((acc, item) => acc + item.sentiment, 0) / input.newsflow.length;

  const basePortfolio: PortfolioSnapshot =
    input.portfolio ??
    ({
      initialCapital: 100000,
      cash: 100000,
      equity: 100000,
      pnl: 0,
      roiPct: 0,
      cagrPct: 0,
      maxDrawdownPct: 0,
      sharpeRatio: 0,
      winRatePct: 0,
      profitFactor: 0,
      avgWin: 0,
      avgLoss: 0,
      largestWin: 0,
      largestLoss: 0,
      openPositionsCount: 0,
      closedPositionsCount: 0,
      positions: [],
      trades: [],
      equityCurve: [],
      journal: [],
    } as PortfolioSnapshot);

  const recs = await Promise.all(
    prefiltered.map(async (candidate) => {
      const regime = detectMarketRegime({
        indexMomentum: candidate.momentum / 100,
        volatility: candidate.volatility,
        breadth: 0.55 + Math.max(0, candidate.momentum) / 20,
        drawdown: -candidate.volatility / 2,
        liquidity: Math.min(1, candidate.liquidityScore / 100),
        sectorHealth: 0.58 + Math.max(0, candidate.momentum) / 40,
        macroPhaseBias: newsSentiment,
      });

      const dataQuality = assessDataQuality({
        missingFields: [],
        conflicts: candidate.volatility > 0.45 ? ["volatility_source_conflict"] : [],
        staleDataMinutes: 4,
        sourceCount: 3,
        sourceReliability: 88,
      });

      const agents = runSpecializedAgents({
        momentum: candidate.momentum / 8,
        volatility: candidate.volatility,
        sentiment: newsSentiment,
        macroScore: 60 + candidate.momentum * 2,
        flowScore: 58 + candidate.momentum * 3,
        dataQualityScore: dataQuality.score,
      });

      const consensus = buildConsensus(agents);
      const analogy = findHistoricalAnalogies(candidate.symbol);

      const rating = computeTransparentRating({
        technical: agents.find((item) => item.agent === "technical")?.score ?? 50,
        fundamental: agents.find((item) => item.agent === "fundamental")?.score ?? 50,
        macro: agents.find((item) => item.agent === "macro")?.score ?? 50,
        sentiment: agents.find((item) => item.agent === "sentiment")?.score ?? 50,
        flows: agents.find((item) => item.agent === "flows")?.score ?? 50,
        risk: agents.find((item) => item.agent === "risk")?.score ?? 50,
        dataQuality: dataQuality.score,
      });

      const direction: InvestmentRecommendation["direction"] =
        consensus.bullishVotes >= consensus.bearishVotes ? "LONG" : "SHORT";

      const entryPrice = candidate.price;
      const stopDistance = entryPrice * (0.025 + candidate.volatility * 0.03);
      const stopLoss = direction === "LONG" ? entryPrice - stopDistance : entryPrice + stopDistance;
      const takeProfit =
        direction === "LONG"
          ? entryPrice + stopDistance * 2.6
          : entryPrice - stopDistance * 2.6;

      const rawSuccessProbabilityPct = Math.max(
        35,
        Math.min(92, Math.round(rating.score * 0.68 + consensus.agreementPct * 0.24 - (100 - dataQuality.score) * 0.18)),
      );

      const stopLossPct = Number((Math.abs(entryPrice - stopLoss) / entryPrice * 100).toFixed(2));
      const takeProfitPct = Number((Math.abs(takeProfit - entryPrice) / entryPrice * 100).toFixed(2));
      const ev = expectedValue({ successProbabilityPct: rawSuccessProbabilityPct, takeProfitPct, stopLossPct });

      const riskReward = Number((takeProfitPct / Math.max(0.1, stopLossPct)).toFixed(2));

      const analysisQuality = computeAnalysisQuality({
        dataQuality,
        agreeingSignals: consensus.bullishVotes + consensus.bearishVotes,
        conflictingSignals: Math.min(consensus.bullishVotes, consensus.bearishVotes),
        missingInfoCount: 0,
        uncertaintyCount: consensus.divergenceFlags.length,
      });

      const portfolioRisk = computePortfolioRiskReport(basePortfolio, {
        symbol: candidate.symbol,
        allocationUsd: basePortfolio.equity * 0.08,
      });

      const edge = computeEdgeScore({
        expectedValue: ev,
        riskReward,
        historicalWinRatePct: analogy.upPct,
        signalAgreementPct: consensus.agreementPct,
        dataQualityScore: analysisQuality.score,
        regime,
        riskPenalty: portfolioRisk.totalRiskScore * 0.6 + candidate.volatility * 25,
      });

      const modelConfidenceRaw = Math.max(
        20,
        Math.min(96, Math.round(consensus.agreementPct * 0.58 + analysisQuality.score * 0.24 + edge.score * 0.18)),
      );

      const confidenceCalibration = calibrateConfidence(modelConfidenceRaw);
      const modelConfidencePct = Math.max(
        1,
        Math.min(99, Math.round(confidenceCalibration.calibratedConfidencePct * (analysisQuality.score < 70 ? 0.92 : 1))),
      );

      const riskSizing = computeRiskSizing({
        portfolio: basePortfolio,
        entryPrice,
        stopLoss,
        riskLevel: riskLevelByScore(rating.score),
        sectorExposurePct: 14,
        currencyExposurePct: candidate.symbol.endsWith("USD") ? 18 : 10,
        correlationPenalty: 7,
      });

      const factors = buildFactors({
        symbol: candidate.symbol,
        name: candidate.name,
        basePrice: candidate.price,
        directionBias: direction,
        signalStrength: rating.score,
        volatility: candidate.volatility,
      });

      const topPos = [...rating.components]
        .sort((a, b) => b.contribution - a.contribution)
        .slice(0, 3)
        .map((item) => `${item.name} (${item.contribution.toFixed(2)})`);

      const topNeg = [...rating.components]
        .sort((a, b) => a.score - b.score)
        .slice(0, 2)
        .map((item) => `${item.name} (${item.score})`);

      const whyNotBuy = minimumWhyNotBuy([
        ...agents.find((agent) => agent.agent === "devils_advocate")?.cons ?? [],
        ...topNeg.map((value) => `Najsłabszy komponent ratingu: ${value}`),
      ]);

      const recommendation: InvestmentRecommendation = {
        id: `${candidate.symbol}-${dayjs().format("YYYYMMDDHHmmss")}`,
        symbol: candidate.symbol,
        name: candidate.name,
        assetClass: toAssetClass(candidate.symbol),
        action: "TRADE",
        score: rating.score,
        stars: stars(rating.score),
        direction,
        entryPrice: Number(entryPrice.toFixed(2)),
        stopLoss: Number(stopLoss.toFixed(2)),
        takeProfit: Number(takeProfit.toFixed(2)),
        expectedReturnPct: takeProfitPct,
        riskLevel: riskLevelByScore(rating.score),
        horizon: "3-8 weeks",
        successProbabilityPct: Math.max(1, Math.min(99, modelConfidencePct)),
        modelConfidencePct,
        expectedValue: ev,
        regime: regime.regime,
        marketRegimeReport: regime,
        dataQualityScore: dataQuality.score,
        analysisQuality,
        edgeScore: edge,
        confidenceCalibration,
        portfolioRisk,
        consensus,
        riskSizing,
        ratingComponents: rating.components,
        analogy,
        agentAssessments: agents,
        transparency: {
          fetchedAt: dayjs().toISOString(),
          dataSources: ["market_quotes", "macro_calendar", "newsflow"],
          topPositiveDrivers: topPos,
          topNegativeDrivers: topNeg,
          uncertainty: consensus.divergenceFlags,
          limitations: [
            "Brak pelnego order book L2 i transakcji dark pool w tym przebiegu.",
            "Brak realtime earnings transcript sentiment dla wszystkich instrumentow.",
          ],
          howToImproveRating: [
            "Zwiekszenie zgodnosci agentow (consensus) poprzez potwierdzenie sygnalow przeplywow.",
            "Podniesienie jakosci danych przez dodatkowe zrodla fundamentalne i microstructure.",
            "Obnizenie ryzyka koncentracji portfela.",
          ],
          invalidationEvents: [
            "Nagly wzrost zmiennosci i spadek plynnosci.",
            "Istotna negatywna rewizja guidance / dane makro sprzeczne z teza.",
          ],
        },
        factors,
        pros: [
          "Ocena wieloagentowa wskazuje dodatnia przewage statystyczna.",
          "Expected Value pozostaje dodatnie po uwzglednieniu ryzyka.",
          "Konsensus modeli i metod nie wykazuje krytycznych konfliktow.",
        ],
        cons: [
          "Model nadal jest wrazliwy na szoki event-driven.",
          "W scenariuszu wysokiej zmiennosci wymagana szybka redukcja ryzyka.",
          ...whyNotBuy,
        ],
        invalidationSignals: [
          "Spadek jakosci danych poniżej 65/100.",
          "Silny konflikt agentow: consensus agreement < 45%.",
        ],
        bestEntryWindow: "Retest poziomu wybicia przy stabilnej plynnosci.",
        bestTakeProfitWindow: "Przy sygnale slabnacego momentum i wzroscie implied vol.",
        alternativeScenarios: [
          "Base: realizacja TP zgodnie z scenariuszem trendowym.",
          "Alt: range-bound - skracanie pozycji i aktywny trailing stop.",
        ],
        narrative: "",
        createdAt: dayjs().toISOString(),
      };

      const explainability = buildExplainability(recommendation);
      recommendation.cons = explainability.whyNotBuy;
      recommendation.transparency.topPositiveDrivers = explainability.topDrivers;
      recommendation.transparency.topNegativeDrivers = explainability.ratingDrags;
      recommendation.transparency.howToImproveRating = explainability.howToReachNinety;
      recommendation.transparency.invalidationEvents = explainability.invalidationEvents;

      recommendation.narrative = await generateNarrative(recommendation);
      return recommendation;
    }),
  );

  const qualityFiltered = recs
    .filter(
      (item) =>
        item.expectedValue > 0 &&
        item.dataQualityScore >= 65 &&
        item.analysisQuality.score >= 68 &&
        item.edgeScore.score >= 62 &&
        item.score >= 67,
    )
    .sort((a, b) => b.expectedValue - a.expectedValue)
    .slice(0, 5);

  const watchlistSummary = buildWatchlistSummary({
    scannedUniverse: input.quotes,
    qualified: recs.map((item) => ({
      symbol: item.symbol,
      name: item.name,
      rating: item.score,
      edge: item.edgeScore.score,
      risk: item.portfolioRisk.totalRiskScore,
      sentiment: item.agentAssessments.find((a) => a.agent === "sentiment")?.score ?? 50,
      promotionReason: item.transparency.topPositiveDrivers[0] ?? "Wzrost przewagi wieloczynnikowej.",
    })),
  });

  if (qualityFiltered.length === 0) {
    return {
      asOf: dayjs().toISOString(),
      opportunities: [],
      rejected: recs.map((item) => ({
        symbol: item.symbol,
        reason: "Brak wystarczajacej przewagi statystycznej lub niewystarczajaca jakosc danych.",
      })),
      noTradeMessage:
        "Obecnie nie znaleziono okazji inwestycyjnych spełniających wymagane kryteria jakości.",
      watchlistSummary,
    };
  }

  return {
    asOf: dayjs().toISOString(),
    opportunities: qualityFiltered,
    rejected: recs
      .filter((item) => !qualityFiltered.some((good) => good.symbol === item.symbol))
      .map((item) => ({
        symbol: item.symbol,
        reason: "Odrzucono po filtrze EV/jakosci danych/ryzyka.",
      })),
    watchlistSummary,
  };
}
