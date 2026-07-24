import { randomUUID } from "node:crypto";
import type { AutoTradeDecision } from "@/types/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

declare global {
  var __autoTradingHistory: AutoTradeDecision[] | undefined;
}

function memoryState() {
  if (!global.__autoTradingHistory) {
    global.__autoTradingHistory = [];
  }
  return global.__autoTradingHistory;
}

export async function saveAutoTradeDecision(
  userId: string | null | undefined,
  decision: AutoTradeDecision,
  clientOverride?: SupabaseClient | null,
) {
  const client = clientOverride ?? createAdminClient();
  if (!client || !userId) {
    memoryState().unshift({
      ...decision,
      reason: `[EMERGENCY_FALLBACK] ${decision.reason}`,
    });
    return;
  }

  await client.from("auto_trade_decisions").insert({
    user_id: userId,
    happened_at: decision.createdAt,
    instrument: decision.symbol,
    action: decision.action,
    score: decision.score ?? null,
    seen_price: decision.seenPrice,
    executed_price: decision.executionPrice ?? null,
    reason: decision.reason,
    no_buy_reason: decision.noBuyReason ?? null,
    strategy_version: decision.strategyVersion,
    dry_run: decision.dryRun,
    data_source: decision.dataSource,
    execution_status: decision.executionStatus,
    trade_id: decision.executedTradeId ?? null,
    idempotency_key: decision.id,
    payload: {
      autoDecision: decision,
    },
  } as never);
}

export async function loadAutoTradeHistory(
  userId: string | null | undefined,
  limit = 50,
  clientOverride?: SupabaseClient | null,
): Promise<AutoTradeDecision[]> {
  const client = clientOverride ?? createAdminClient();
  if (!client || !userId) {
    return memoryState().slice(0, limit);
  }

  const { data } = await client
    .from("auto_trade_decisions")
    .select("*")
    .eq("user_id", userId)
    .order("happened_at", { ascending: false })
    .limit(limit);

  const mapped = ((data as Array<Record<string, unknown>> | null) ?? [])
    .map((row) => {
      return {
        id: String(row.id ?? randomUUID()),
        symbol: String(row.instrument ?? "CASH"),
        action: (row.action as "BUY" | "SELL" | "HOLD") ?? "HOLD",
        direction: "LONG",
        score: row.score ? Number(row.score) : undefined,
        quantity: Number((row.payload as Record<string, unknown> | null)?.autoDecision
          ? ((row.payload as Record<string, unknown>).autoDecision as Record<string, unknown>).quantity ?? 0
          : 0),
        seenPrice: Number(row.seen_price ?? 0),
        executionPrice: row.executed_price ? Number(row.executed_price) : null,
        value: Number((row.payload as Record<string, unknown> | null)?.autoDecision
          ? ((row.payload as Record<string, unknown>).autoDecision as Record<string, unknown>).value ?? 0
          : 0),
        stopLoss: Number((row.payload as Record<string, unknown> | null)?.autoDecision
          ? ((row.payload as Record<string, unknown>).autoDecision as Record<string, unknown>).stopLoss ?? 0
          : 0),
        takeProfit: Number((row.payload as Record<string, unknown> | null)?.autoDecision
          ? ((row.payload as Record<string, unknown>).autoDecision as Record<string, unknown>).takeProfit ?? 0
          : 0),
        reason: String(row.reason ?? ""),
        noBuyReason: row.no_buy_reason ? String(row.no_buy_reason) : undefined,
        strategyVersion: String(row.strategy_version ?? "paper-mvp-v1"),
        dryRun: Boolean(row.dry_run),
        dataSource: String(row.data_source ?? "unknown"),
        executionStatus: (row.execution_status as "planned" | "executed" | "blocked" | "skipped" | "error") ?? "planned",
        executedTradeId: row.trade_id ? String(row.trade_id) : null,
        createdAt: String(row.happened_at ?? new Date().toISOString()),
      } as AutoTradeDecision;
    })
    .filter((item): item is AutoTradeDecision => Boolean(item));

  return mapped;
}
