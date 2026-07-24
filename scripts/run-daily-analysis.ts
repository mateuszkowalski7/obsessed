import { runDailyAnalysisWithContext } from "../src/lib/analytics/engine";
import { saveDailyAnalysisForUser } from "../src/lib/store/supabase-store";

async function main() {
  const run = await runDailyAnalysisWithContext();
  await saveDailyAnalysisForUser(null, run.output, run.audit);

  console.log("[daily-analysis] completed", {
    asOf: run.output.asOf,
    opportunities: run.output.opportunities.map((item) => ({
      symbol: item.symbol,
      score: item.score,
      direction: item.direction,
      confidence: item.modelConfidencePct,
    })),
    model: run.audit.model,
    promptHash: run.audit.promptHash,
  });
}

main().catch((error) => {
  console.error("[daily-analysis] failed", error);
  process.exitCode = 1;
});
