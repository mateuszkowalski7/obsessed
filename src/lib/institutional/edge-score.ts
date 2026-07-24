import type { EdgeScoreBreakdown, MarketRegimeReport } from "@/types/domain";

function regimeFit(regime: MarketRegimeReport["regime"]) {
  if (regime === "strong_bull" || regime === "moderate_bull") return 85;
  if (regime === "consolidation" || regime === "range") return 68;
  if (regime === "sideways") return 62;
  if (regime === "elevated_volatility") return 54;
  if (regime === "high_volatility") return 48;
  if (regime === "bear") return 42;
  return 30;
}

export function computeEdgeScore(input: {
  expectedValue: number;
  riskReward: number;
  historicalWinRatePct: number;
  signalAgreementPct: number;
  dataQualityScore: number;
  regime: MarketRegimeReport;
  riskPenalty: number;
}): EdgeScoreBreakdown {
  const evScore = Math.max(0, Math.min(100, 50 + input.expectedValue * 6));
  const rrScore = Math.max(0, Math.min(100, input.riskReward * 34));
  const historical = Math.max(0, Math.min(100, input.historicalWinRatePct));
  const agreement = Math.max(0, Math.min(100, input.signalAgreementPct));
  const dq = Math.max(0, Math.min(100, input.dataQualityScore));
  const regimeScore = regimeFit(input.regime.regime);
  const penalty = Math.max(0, Math.min(45, input.riskPenalty));

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        evScore * 0.24 +
          rrScore * 0.15 +
          historical * 0.17 +
          agreement * 0.15 +
          dq * 0.13 +
          regimeScore * 0.1 -
          penalty * 0.12,
      ),
    ),
  );

  return {
    score,
    expectedValue: Number(evScore.toFixed(2)),
    riskReward: Number(rrScore.toFixed(2)),
    historicalWinRate: Number(historical.toFixed(2)),
    signalAgreement: Number(agreement.toFixed(2)),
    dataQuality: Number(dq.toFixed(2)),
    regimeFit: Number(regimeScore.toFixed(2)),
    riskPenalty: Number(penalty.toFixed(2)),
  };
}
