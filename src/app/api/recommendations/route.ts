import { NextResponse } from "next/server";
import { runDailyAnalysisWithContext } from "@/lib/analytics/engine";
import { getUserSession } from "@/lib/auth/session";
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

export async function GET(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const refresh = searchParams.get("refresh") === "1";
  const current = await getRecommendationsForUser(user?.id);

  if (refresh || current.length === 0) {
    const run = await runDailyAnalysisWithContext();
    const saveResult = await saveDailyAnalysisForUser(user?.id, run.output, run.audit);

    await writeMarketDataSnapshots({
      userId: user?.id,
      supabase,
      snapshot: run.marketSnapshot,
    });

    await writeRecommendationHistory({
      userId: user?.id,
      supabase,
      output: run.output,
      run,
      insertedBySymbol: saveResult.insertedBySymbol,
    });

    await writePendingCalibrationPoints({
      userId: user?.id,
      supabase,
      recommendations: run.output.opportunities,
      recommendationIds: saveResult.insertedBySymbol,
      modelVersion: run.audit.model,
      strategyVersion: run.audit.factorsVersion,
      predictionTimestamp: run.output.asOf,
    });

    await updateMaturePendingCalibrationPoints({
      userId: user?.id,
      supabase,
    });

    const portfolio = await getPortfolioSnapshotForUser(user?.id);
    await writePortfolioRiskSnapshot({
      userId: user?.id,
      supabase,
      portfolio,
      context: {
        source: "api/recommendations",
        refresh,
      },
    });

    return NextResponse.json({
      asOf: run.output.asOf,
      recommendations: run.output.opportunities,
      noTradeMessage: run.output.noTradeMessage,
      watchlistSummary: run.output.watchlistSummary,
      macroCalendar: run.macroCalendar,
      newsflow: run.newsflow,
    });
  }

  return NextResponse.json({ recommendations: current });
}