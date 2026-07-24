import { NextResponse } from "next/server";
import { runDailyAnalysisWithContext } from "@/lib/analytics/engine";

export async function GET() {
  const run = await runDailyAnalysisWithContext();
  return NextResponse.json({
    asOf: run.output.asOf,
    watchlistSummary: run.output.watchlistSummary,
    noTradeMessage: run.output.noTradeMessage,
  });
}
