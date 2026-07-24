import { NextResponse } from "next/server";
import { z } from "zod";
import { runWalkForwardBacktest } from "@/lib/backtesting/walk-forward";
import { addBacktest, recordDecisionLog } from "@/lib/research/runtime";

const requestSchema = z.object({
  strategy: z.string().min(2),
  from: z.string().min(4),
  to: z.string().min(4),
  commissionsPct: z.number().min(0).max(20).default(0.08),
  spreadPct: z.number().min(0).max(20).default(0.05),
  slippagePct: z.number().min(0).max(20).default(0.06),
});

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const result = runWalkForwardBacktest(parsed.data);
  addBacktest(result);
  recordDecisionLog("backtest_completed", {
    strategy: parsed.data.strategy,
    netReturnPct: result.netReturnPct,
    sharpeRatio: result.sharpeRatio,
  });

  return NextResponse.json(result);
}
