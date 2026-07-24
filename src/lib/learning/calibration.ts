import type { InvestmentRecommendation } from "@/types/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registerCalibrationOutcome } from "@/lib/learning/confidence-calibration";
import { updateCategoryStat } from "@/lib/research/runtime";
import { finalizePendingCalibrationPoint } from "@/lib/store/supabase-persistence";

function mapAssetToCategory(assetClass: InvestmentRecommendation["assetClass"]) {
  if (assetClass === "equity") return "equities";
  if (assetClass === "etf") return "etf";
  if (assetClass === "crypto") return "crypto";
  if (assetClass === "commodity") return "commodities";
  if (assetClass === "index") return "indexes";
  return "us";
}

export async function recordForecastOutcome(input: {
  userId?: string | null;
  supabase?: SupabaseClient | null;
  recommendation: InvestmentRecommendation;
  closePrice: number;
}) {
  const expectedDirection = input.recommendation.direction;
  const success =
    expectedDirection === "LONG"
      ? input.closePrice > input.recommendation.entryPrice
      : input.closePrice < input.recommendation.entryPrice;

  const realizedReturnPct = Number(
    (((input.closePrice - input.recommendation.entryPrice) / input.recommendation.entryPrice) *
      (expectedDirection === "LONG" ? 1 : -1) *
      100).toFixed(2),
  );

  updateCategoryStat({
    category: mapAssetToCategory(input.recommendation.assetClass),
    success,
    realizedReturnPct,
    confidence: input.recommendation.modelConfidencePct,
  });

  registerCalibrationOutcome(input.recommendation.modelConfidencePct, success);

  await finalizePendingCalibrationPoint({
    userId: input.userId,
    supabase: input.supabase ?? null,
    recommendation: input.recommendation,
    closePrice: input.closePrice,
  });

  return {
    success,
    realizedReturnPct,
  };
}
