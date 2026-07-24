import type { PortfolioRiskReport, PortfolioSnapshot } from "@/types/domain";

function normalize(values: number[]) {
  const sum = values.reduce((a, b) => a + b, 0);
  if (sum <= 0) return values.map(() => 0);
  return values.map((v) => (v / sum) * 100);
}

export function computePortfolioRiskReport(
  portfolio: PortfolioSnapshot,
  candidate?: { symbol: string; allocationUsd: number },
): PortfolioRiskReport {
  const base = portfolio.positions.map((p) => ({
    symbol: p.symbol,
    exposureUsd: p.marketPrice * p.quantity,
  }));

  if (candidate) {
    base.push({ symbol: candidate.symbol, exposureUsd: candidate.allocationUsd });
  }

  const exposures = normalize(base.map((b) => b.exposureUsd));
  const maxSingle = exposures.length === 0 ? 0 : Math.max(...exposures);
  const concentrationRisk = Math.min(100, Number((maxSingle * 1.55).toFixed(2)));

  const corrApprox = exposures.reduce((acc, val) => acc + (val / 100) ** 2, 0);
  const correlationRisk = Math.min(100, Number((corrApprox * 120).toFixed(2)));

  const sigma = 0.018;
  const z95 = 1.65;
  const varPct = Number((z95 * sigma * 100).toFixed(2));
  const cvarPct = Number((varPct * 1.27).toFixed(2));

  const stressDrawdown = Number(
    Math.min(35, 6 + concentrationRisk * 0.14 + correlationRisk * 0.09).toFixed(2),
  );

  const warnings: string[] = [];
  if (concentrationRisk > 60) warnings.push("Wysoka koncentracja portfela na pojedynczych aktywach.");
  if (correlationRisk > 58) warnings.push("Wysokie ryzyko korelacyjne miedzy pozycjami.");
  if (varPct > 3.2) warnings.push("Podwyzszone jednodniowe VaR portfela.");

  return {
    totalRiskScore: Math.min(100, Number((concentrationRisk * 0.5 + correlationRisk * 0.5).toFixed(2))),
    concentrationRisk,
    correlationRisk,
    sectorExposure: [{ sector: "Technology", exposurePct: Number((maxSingle * 0.8).toFixed(2)) }],
    geographicExposure: [
      { region: "US", exposurePct: 62 },
      { region: "EU", exposurePct: 21 },
      { region: "Global", exposurePct: 17 },
    ],
    currencyExposure: [
      { currency: "USD", exposurePct: 74 },
      { currency: "EUR", exposurePct: 18 },
      { currency: "Other", exposurePct: 8 },
    ],
    valueAtRiskPct: varPct,
    expectedShortfallPct: cvarPct,
    maxPotentialDrawdownPct: stressDrawdown,
    warnings,
  };
}
