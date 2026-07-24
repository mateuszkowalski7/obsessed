import type { PortfolioSnapshot, RiskSizing } from "@/types/domain";

export function computeRiskSizing(input: {
  portfolio: PortfolioSnapshot;
  entryPrice: number;
  stopLoss: number;
  riskLevel: "Low" | "Medium" | "High";
  sectorExposurePct: number;
  currencyExposurePct: number;
  correlationPenalty: number;
}): RiskSizing {
  const riskBudgetPct = input.riskLevel === "High" ? 0.4 : input.riskLevel === "Medium" ? 0.8 : 1.2;
  const baseRiskUsd = input.portfolio.equity * (riskBudgetPct / 100);
  const perUnitRisk = Math.max(0.0001, Math.abs(input.entryPrice - input.stopLoss));

  const concentrationPenalty = Math.max(
    0,
    Number((input.sectorExposurePct * 0.35 + input.currencyExposurePct * 0.2 + input.correlationPenalty).toFixed(2)),
  );

  const adjustedRiskUsd = Math.max(50, baseRiskUsd * (1 - concentrationPenalty / 100));
  const positionSizeUnits = Math.max(1, Math.floor(adjustedRiskUsd / perUnitRisk));

  return {
    maxRiskPct: Number(riskBudgetPct.toFixed(2)),
    positionSizeUsd: Number((positionSizeUnits * input.entryPrice).toFixed(2)),
    positionSizeUnits,
    sectorExposurePct: input.sectorExposurePct,
    currencyExposurePct: input.currencyExposurePct,
    concentrationPenalty,
  };
}
