import type { MarketRegimeReport } from "@/types/domain";

type RegimeInput = {
  indexMomentum: number;
  volatility: number;
  breadth: number;
  drawdown: number;
  liquidity: number;
  sectorHealth: number;
  macroPhaseBias: number;
};

function economicPhase(bias: number): MarketRegimeReport["economicCyclePhase"] {
  if (bias > 0.55) return "expansion";
  if (bias > 0.2) return "late_cycle";
  if (bias > -0.1) return "slowdown";
  if (bias > -0.45) return "contraction";
  return "recovery";
}

export function detectMarketRegime(input: RegimeInput): MarketRegimeReport {
  const volatilityLevel = Math.max(1, Math.min(100, Math.round(input.volatility * 170)));
  const liquidityLevel = Math.max(1, Math.min(100, Math.round(input.liquidity * 100)));
  const riskAppetite = Math.max(
    1,
    Math.min(100, Math.round(52 + input.indexMomentum * 180 + input.breadth * 20 - input.volatility * 55)),
  );
  const trendStrength = Math.max(1, Math.min(100, Math.round(Math.abs(input.indexMomentum) * 400)));
  const marketBreadth = Math.max(1, Math.min(100, Math.round(input.breadth * 100)));

  let regime: MarketRegimeReport["regime"] = "range";
  if (volatilityLevel >= 85 || input.drawdown < -0.15) {
    regime = "panic";
  } else if (input.drawdown < -0.08) {
    regime = "bear";
  } else if (volatilityLevel >= 68) {
    regime = "high_volatility";
  } else if (volatilityLevel >= 52) {
    regime = "elevated_volatility";
  } else if (trendStrength < 18 && marketBreadth < 44) {
    regime = "sideways";
  } else if (trendStrength < 22) {
    regime = "consolidation";
  } else if (input.indexMomentum > 0.08 && marketBreadth >= 60) {
    regime = "strong_bull";
  } else if (input.indexMomentum > 0.03) {
    regime = "moderate_bull";
  }

  return {
    regime,
    volatilityLevel,
    liquidityLevel,
    riskAppetite,
    trendStrength,
    marketBreadth,
    sectorHealth: Math.max(1, Math.min(100, Math.round(input.sectorHealth * 100))),
    economicCyclePhase: economicPhase(input.macroPhaseBias),
  };
}
