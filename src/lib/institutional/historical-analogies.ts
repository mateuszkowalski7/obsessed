import type { HistoricalAnalogyStats } from "@/types/domain";

function seeded(symbol: string) {
  let hash = 0;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash << 5) - hash + symbol.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash % 1000) / 1000;
}

export function findHistoricalAnalogies(symbol: string): HistoricalAnalogyStats {
  const seed = seeded(symbol);
  const cases = 80 + Math.round(seed * 120);
  const upPct = Number((48 + seed * 30).toFixed(1));
  const downPct = Number((100 - upPct).toFixed(1));
  const avgReturnPct = Number((-2 + seed * 11).toFixed(2));
  const avgDaysToOutcome = Math.round(6 + seed * 24);
  const maxDrawdownPct = Number((4 + seed * 14).toFixed(2));

  return {
    cases,
    upPct,
    downPct,
    avgReturnPct,
    avgDaysToOutcome,
    maxDrawdownPct,
    distributionBuckets: [
      { bucket: "<-5%", pct: Number((12 - seed * 4).toFixed(1)) },
      { bucket: "-5% to 0%", pct: Number((22 - seed * 2).toFixed(1)) },
      { bucket: "0% to 5%", pct: Number((33 + seed * 3).toFixed(1)) },
      { bucket: ">5%", pct: Number((33 + seed * 3).toFixed(1)) },
    ],
  };
}
