import { runDailyAnalysisWithContext } from "@/lib/analytics/engine";
import { getMarketNews } from "@/lib/market-data/provider";
import { generateInvestmentJournalReport } from "@/lib/research/journal";
import { getResearchInsights } from "@/lib/research/insights";
import { getTradeReviews } from "@/lib/research/runtime";
import { loadAutoTradeHistory } from "@/lib/trading/runtime";
import { loadBenchmarkSeries } from "@/lib/trading/automation";
import { createClient } from "@/lib/supabase/server";
import {
  updateMaturePendingCalibrationPoints,
  writeMarketDataSnapshots,
  writePendingCalibrationPoints,
  writePortfolioRiskSnapshot,
  writeRecommendationHistory,
} from "@/lib/store/supabase-persistence";
import {
  getPortfolioSnapshotForUser,
  getRecommendationsForUser,
  saveDailyAnalysisForUser,
} from "@/lib/store/supabase-store";

export async function getDashboardData(userId?: string | null) {
  const supabase = await createClient();
  const research = getResearchInsights();
  const journal = generateInvestmentJournalReport("90d");
  const reviewHistory = getTradeReviews(20);
  const autoDecisions = userId ? await loadAutoTradeHistory(userId, 20, supabase ?? null) : [];
  let recommendations = await getRecommendationsForUser(userId, supabase ?? null);
  const analysisUsage = { tier: "private", remaining: 9999, cap: 9999, allowed: true };

  if (recommendations.length === 0) {
    const run = await runDailyAnalysisWithContext();
    const saveResult = await saveDailyAnalysisForUser(userId, run.output, run.audit, supabase ?? null);

    if (supabase) {
      await writeMarketDataSnapshots({
        userId,
        supabase,
        snapshot: run.marketSnapshot,
      });
    }

    if (supabase) {
      await writeRecommendationHistory({
        userId,
        supabase,
        output: run.output,
        run,
        insertedBySymbol: saveResult.insertedBySymbol,
      });
    }

    if (supabase) {
      await writePendingCalibrationPoints({
        userId,
        supabase,
        recommendations: run.output.opportunities,
        recommendationIds: saveResult.insertedBySymbol,
        modelVersion: run.audit.model,
        strategyVersion: run.audit.factorsVersion,
        predictionTimestamp: run.output.asOf,
      });
    }

    if (supabase) {
      await updateMaturePendingCalibrationPoints({
        userId,
        supabase,
      });
    }

    recommendations = run.output.opportunities;

    const portfolio = await getPortfolioSnapshotForUser(userId, supabase ?? null);
    const benchmarkSeries = userId && supabase ? await loadBenchmarkSeries({ supabase, userId }) : [];
    if (supabase) {
      await writePortfolioRiskSnapshot({
        userId,
        supabase,
        portfolio,
        context: {
          source: "dashboard",
        },
      });
    }

    return {
      recommendations,
      portfolio,
      events: run.macroCalendar,
      news: run.newsflow.map((item) => item.headline),
      subscription: analysisUsage,
      noTradeMessage: run.output.noTradeMessage,
      watchlistSummary: run.output.watchlistSummary,
      research,
      journal,
      reviewHistory,
      autoDecisions,
      benchmarkSeries,
    };
  }

  const portfolio = await getPortfolioSnapshotForUser(userId, supabase ?? null);
  const benchmarkSeries = userId && supabase ? await loadBenchmarkSeries({ supabase, userId }) : [];
  const news = await getMarketNews();
  const events = [
    { time: "08:00", title: "CPI (EU)", impact: "High" },
    { time: "14:30", title: "Initial Jobless Claims", impact: "Medium" },
    { time: "20:00", title: "FOMC Minutes", impact: "High" },
  ];

  return {
    recommendations,
    portfolio,
    events,
    news: news.map((item) => item.headline),
    subscription: analysisUsage,
    noTradeMessage: recommendations.length === 0
      ? "Obecnie nie znaleziono okazji inwestycyjnych spełniających wymagane kryteria jakości."
      : undefined,
    watchlistSummary: {
      scanned: Math.max(40, recommendations.length * 10),
      qualified: recommendations.length,
      items: recommendations.map((item) => ({
        symbol: item.symbol,
        name: item.name,
        ratingNow: item.score,
        ratingPrev: Math.max(1, item.score - 3),
        edgeNow: item.edgeScore.score,
        edgePrev: Math.max(1, item.edgeScore.score - 4),
        riskNow: item.portfolioRisk.totalRiskScore,
        riskPrev: Math.min(100, item.portfolioRisk.totalRiskScore + 3),
        sentimentNow: item.agentAssessments.find((a) => a.agent === "sentiment")?.score ?? 50,
        sentimentPrev: (item.agentAssessments.find((a) => a.agent === "sentiment")?.score ?? 50) - 2,
        promotionReason: item.transparency.topPositiveDrivers[0] ?? "Wzrost edge score.",
      })),
    },
    research,
    journal,
    reviewHistory,
    autoDecisions,
    benchmarkSeries,
  };
}