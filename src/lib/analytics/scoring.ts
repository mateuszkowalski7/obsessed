import { FACTOR_LIBRARY } from "@/lib/analytics/factor-library";
import type { AnalysisFactor, RiskLevel } from "@/types/domain";

export interface SignalInput {
  symbol: string;
  name: string;
  basePrice: number;
  directionBias: "LONG" | "SHORT";
  signalStrength: number;
  volatility: number;
}

function clamp(min: number, max: number, value: number) {
  return Math.max(min, Math.min(max, value));
}

function seeded(symbol: string, salt: string) {
  const source = `${symbol}:${salt}`;
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash % 1000) / 1000;
}

export function buildFactors(signal: SignalInput): AnalysisFactor[] {
  return FACTOR_LIBRARY.map((factor) => {
    const noise = seeded(signal.symbol, factor.key) * 20 - 10;
    const score = clamp(45, 98, signal.signalStrength + noise);

    return {
      key: factor.key,
      name: factor.name,
      weight: factor.weight,
      score,
      details: factor.description,
    };
  });
}

export function computeScore(factors: AnalysisFactor[]) {
  const weighted = factors.reduce((acc, factor) => acc + factor.score * factor.weight, 0);
  return clamp(1, 99, Number(weighted.toFixed(0)));
}

export function toRiskLevel(volatility: number, score: number): RiskLevel {
  if (volatility > 0.4 || score < 60) {
    return "High";
  }

  if (volatility > 0.22 || score < 80) {
    return "Medium";
  }

  return "Low";
}

export function toStars(score: number): 1 | 2 | 3 | 4 | 5 {
  if (score >= 90) return 5;
  if (score >= 80) return 4;
  if (score >= 70) return 3;
  if (score >= 60) return 2;
  return 1;
}