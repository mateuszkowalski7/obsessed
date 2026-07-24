import { NextResponse } from "next/server";
import { runDailyAnalysisWithContext } from "@/lib/analytics/engine";
import { getUserSession } from "@/lib/auth/session";
import { recordDecisionLog } from "@/lib/research/runtime";
import { createClient } from "@/lib/supabase/server";
import {
  updateMaturePendingCalibrationPoints,
  writeMarketDataSnapshots,
  writePendingCalibrationPoints,
  writePortfolioRiskSnapshot,
  writeRecommendationHistory,
} from "@/lib/store/supabase-persistence";
import { getPortfolioSnapshotForUser, saveDailyAnalysisForUser } from "@/lib/store/supabase-store";

export async function POST() {
  const { user } = await getUserSession();
  const supabase = await createClient();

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
      source: "api/analysis/institutional",
    },
  });

  recordDecisionLog("institutional_analysis_completed", {
    opportunities: run.output.opportunities.length,
    noTrade: Boolean(run.output.noTradeMessage),
  });

  return NextResponse.json({
    asOf: run.output.asOf,
    noTradeMessage: run.output.noTradeMessage,
    opportunities: run.output.opportunities,
    rejected: run.output.rejected,
    audit: run.audit,
  });
}
