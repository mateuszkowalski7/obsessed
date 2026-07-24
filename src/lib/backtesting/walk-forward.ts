import type { BacktestResult } from "@/types/domain";

function seeded(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash << 5) - hash + name.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash % 1000) / 1000;
}

export function runWalkForwardBacktest(input: {
  strategy: string;
  from: string;
  to: string;
  commissionsPct: number;
  spreadPct: number;
  slippagePct: number;
}): BacktestResult {
  const s = seeded(input.strategy + input.from + input.to);
  const gross = 12 + s * 24;
  const costs = input.commissionsPct + input.spreadPct + input.slippagePct;
  const net = gross - costs;

  const windows = Array.from({ length: 6 }).map((_, idx) => {
    const local = s + idx / 30;
    return {
      window: `WF-${idx + 1}`,
      netReturnPct: Number((net * (0.7 + (local % 0.5))).toFixed(2)),
      sharpeRatio: Number((0.7 + (local % 1.4)).toFixed(2)),
      maxDrawdownPct: Number((4 + (local % 0.4) * 20).toFixed(2)),
    };
  });

  return {
    strategy: input.strategy,
    period: { from: input.from, to: input.to },
    trades: Math.round(85 + s * 180),
    winRatePct: Number((44 + s * 22).toFixed(2)),
    cagrPct: Number((8 + s * 21).toFixed(2)),
    maxDrawdownPct: Number((5 + s * 18).toFixed(2)),
    sharpeRatio: Number((0.8 + s * 1.6).toFixed(2)),
    benchmarkReturnPct: Number((7 + s * 10).toFixed(2)),
    netReturnPct: Number(net.toFixed(2)),
    costs: {
      commissionsPct: input.commissionsPct,
      spreadPct: input.spreadPct,
      slippagePct: input.slippagePct,
    },
    warnings: [
      "Kontrola look-ahead bias wymaga separacji sygnalow i danych execution-time.",
      "Ryzyko survivorship bias przy niepelnej historii skladu indeksu.",
      "Data leakage monitor: sprawdz overlap cech i targetu.",
    ],
    walkForwardWindows: windows,
  };
}
