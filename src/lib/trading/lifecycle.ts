import dayjs from "dayjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaperTrade } from "@/types/domain";
import { getMarketDataProvider } from "@/lib/market-data/provider-registry";
import type { MarketQuoteDataset } from "@/lib/market-data/types";

export type PositionExitReason = "STOP_LOSS" | "TAKE_PROFIT" | "SIGNAL_SELL" | "MANUAL";

export interface PositionLifecycle {
  id: string;
  user_id: string;
  symbol: string;
  direction: "LONG" | "SHORT";
  status: "OPEN" | "CLOSED";
  open_trade_id: string | null;
  close_trade_id: string | null;
  open_time: string;
  close_time: string | null;
  open_price: number;
  close_price: number | null;
  quantity: number;
  entry_value: number;
  exit_value: number | null;
  commission_paid: number;
  slippage_paid: number;
  pnl_nominal: number | null;
  pnl_pct: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  entry_reason: string | null;
  exit_reason: string | null;
  metadata: Record<string, unknown>;
}

function feeForTrade(notional: number) {
  return Number((Math.abs(notional) * 0.0008).toFixed(6));
}

function slippageForTrade(notional: number) {
  return Number((Math.abs(notional) * 0.0005).toFixed(6));
}

function toNumber(value: unknown, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export async function upsertOpenPositionFromBuyTrade(params: {
  supabase: SupabaseClient;
  userId: string;
  tradeId: string;
  trade: PaperTrade;
}) {
  const { supabase, userId, tradeId, trade } = params;

  const { data: existing } = await supabase
    .from("paper_positions")
    .select("id")
    .eq("user_id", userId)
    .eq("symbol", trade.symbol)
    .eq("direction", trade.direction)
    .eq("status", "OPEN")
    .limit(1)
    .maybeSingle();

  if (existing) {
    return { skipped: true as const, reason: "already_open" as const };
  }

  const notional = Number((trade.quantity * trade.price).toFixed(6));
  const commission = feeForTrade(notional);
  const slippage = slippageForTrade(notional);

  const payload = {
    user_id: userId,
    symbol: trade.symbol,
    direction: trade.direction,
    status: "OPEN",
    open_trade_id: tradeId,
    open_time: trade.timestamp,
    open_price: trade.price,
    quantity: trade.quantity,
    entry_value: notional,
    commission_paid: commission,
    slippage_paid: slippage,
    stop_loss: trade.stopLoss ?? null,
    take_profit: trade.takeProfit ?? null,
    entry_reason: trade.decisionReason ?? "BUY",
    metadata: {
      decisionContext: trade.decisionContext ?? null,
    },
  };

  const { data, error } = await supabase
    .from("paper_positions")
    .insert(payload as never)
    .select("id")
    .single();

  if (error) {
    return { skipped: true as const, reason: "insert_failed" as const, error: error.message };
  }

  return {
    skipped: false as const,
    positionId: String((data as Record<string, unknown>).id),
  };
}

export async function closeOpenPosition(params: {
  supabase: SupabaseClient;
  userId: string;
  symbol: string;
  direction: "LONG" | "SHORT";
  closeTradeId: string;
  closePrice: number;
  closeTime: string;
  reason: PositionExitReason;
}) {
  const { supabase, userId } = params;

  const { data: open } = await supabase
    .from("paper_positions")
    .select("*")
    .eq("user_id", userId)
    .eq("symbol", params.symbol)
    .eq("direction", params.direction)
    .eq("status", "OPEN")
    .order("open_time", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!open) {
    return { closed: false as const, reason: "no_open_position" as const };
  }

  const row = open as Record<string, unknown>;
  const qty = toNumber(row.quantity, 0);
  const entry = toNumber(row.entry_value, 0);
  const exit = Number((qty * params.closePrice).toFixed(6));
  const commission = Number((toNumber(row.commission_paid, 0) + feeForTrade(exit)).toFixed(6));
  const slippage = Number((toNumber(row.slippage_paid, 0) + slippageForTrade(exit)).toFixed(6));
  const pnlNominal = Number((exit - entry - commission - slippage).toFixed(6));
  const pnlPct = entry > 0 ? Number(((pnlNominal / entry) * 100).toFixed(6)) : 0;

  const { error } = await supabase
    .from("paper_positions")
    .update({
      status: "CLOSED",
      close_trade_id: params.closeTradeId,
      close_time: params.closeTime,
      close_price: params.closePrice,
      exit_value: exit,
      commission_paid: commission,
      slippage_paid: slippage,
      pnl_nominal: pnlNominal,
      pnl_pct: pnlPct,
      exit_reason: params.reason,
      updated_at: params.closeTime,
    } as never)
    .eq("id", String(row.id))
    .eq("status", "OPEN");

  if (error) {
    return { closed: false as const, reason: "update_failed" as const, error: error.message };
  }

  return {
    closed: true as const,
    positionId: String(row.id),
    pnlNominal,
    pnlPct,
    exitReason: params.reason,
  };
}

export async function loadOpenPositions(
  supabase: SupabaseClient,
  userId: string,
): Promise<PositionLifecycle[]> {
  const { data } = await supabase
    .from("paper_positions")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "OPEN")
    .order("open_time", { ascending: true });

  return ((data as Array<Record<string, unknown>> | null) ?? []).map((row) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    symbol: String(row.symbol),
    direction: (row.direction as "LONG" | "SHORT") ?? "LONG",
    status: (row.status as "OPEN" | "CLOSED") ?? "OPEN",
    open_trade_id: row.open_trade_id ? String(row.open_trade_id) : null,
    close_trade_id: row.close_trade_id ? String(row.close_trade_id) : null,
    open_time: String(row.open_time),
    close_time: row.close_time ? String(row.close_time) : null,
    open_price: toNumber(row.open_price, 0),
    close_price: row.close_price ? toNumber(row.close_price, 0) : null,
    quantity: toNumber(row.quantity, 0),
    entry_value: toNumber(row.entry_value, 0),
    exit_value: row.exit_value ? toNumber(row.exit_value, 0) : null,
    commission_paid: toNumber(row.commission_paid, 0),
    slippage_paid: toNumber(row.slippage_paid, 0),
    pnl_nominal: row.pnl_nominal ? toNumber(row.pnl_nominal, 0) : null,
    pnl_pct: row.pnl_pct ? toNumber(row.pnl_pct, 0) : null,
    stop_loss: row.stop_loss ? toNumber(row.stop_loss, 0) : null,
    take_profit: row.take_profit ? toNumber(row.take_profit, 0) : null,
    entry_reason: row.entry_reason ? String(row.entry_reason) : null,
    exit_reason: row.exit_reason ? String(row.exit_reason) : null,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
  }));
}

export async function loadRecentlyClosedPositions(
  supabase: SupabaseClient,
  userId: string,
  limit = 20,
): Promise<PositionLifecycle[]> {
  const { data } = await supabase
    .from("paper_positions")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "CLOSED")
    .order("close_time", { ascending: false })
    .limit(limit);

  return ((data as Array<Record<string, unknown>> | null) ?? []).map((row) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    symbol: String(row.symbol),
    direction: (row.direction as "LONG" | "SHORT") ?? "LONG",
    status: (row.status as "OPEN" | "CLOSED") ?? "CLOSED",
    open_trade_id: row.open_trade_id ? String(row.open_trade_id) : null,
    close_trade_id: row.close_trade_id ? String(row.close_trade_id) : null,
    open_time: String(row.open_time),
    close_time: row.close_time ? String(row.close_time) : null,
    open_price: toNumber(row.open_price, 0),
    close_price: row.close_price ? toNumber(row.close_price, 0) : null,
    quantity: toNumber(row.quantity, 0),
    entry_value: toNumber(row.entry_value, 0),
    exit_value: row.exit_value ? toNumber(row.exit_value, 0) : null,
    commission_paid: toNumber(row.commission_paid, 0),
    slippage_paid: toNumber(row.slippage_paid, 0),
    pnl_nominal: row.pnl_nominal ? toNumber(row.pnl_nominal, 0) : null,
    pnl_pct: row.pnl_pct ? toNumber(row.pnl_pct, 0) : null,
    stop_loss: row.stop_loss ? toNumber(row.stop_loss, 0) : null,
    take_profit: row.take_profit ? toNumber(row.take_profit, 0) : null,
    entry_reason: row.entry_reason ? String(row.entry_reason) : null,
    exit_reason: row.exit_reason ? String(row.exit_reason) : null,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
  }));
}

export async function monitorStopLossTakeProfit(params: {
  supabase: SupabaseClient;
  userId: string;
}) {
  const { supabase, userId } = params;
  const openPositions = await loadOpenPositions(supabase, userId);
  if (openPositions.length === 0) {
    return {
      closed: [] as Array<{
        positionId: string;
        symbol: string;
        direction: "LONG" | "SHORT";
        quantity: number;
        reason: PositionExitReason;
        closePrice: number;
      }>,
    };
  }

  const symbols = [...new Set(openPositions.map((p) => p.symbol.toUpperCase()))];
  const provider = getMarketDataProvider();
  const quotes = await provider.getQuotes(symbols, {
    requestedTimeframe: "intraday",
    nowIso: dayjs().toISOString(),
  });

  const quoteMap = new Map<string, MarketQuoteDataset>();
  quotes.forEach((q) => quoteMap.set(q.quote.symbol.toUpperCase(), q));

  const closed: Array<{
    positionId: string;
    symbol: string;
    direction: "LONG" | "SHORT";
    quantity: number;
    reason: PositionExitReason;
    closePrice: number;
  }> = [];

  for (const position of openPositions) {
    const dataset = quoteMap.get(position.symbol.toUpperCase());
    if (!dataset) continue;

    if (
      !dataset.quality.can_generate_immediate_trade_signal ||
      dataset.quality.missing_fields.includes("price") ||
      !(dataset.quote.price > 0)
    ) {
      continue;
    }

    const price = dataset.quote.price;
    let reason: PositionExitReason | null = null;

    if (position.direction === "LONG") {
      if (position.stop_loss && price <= position.stop_loss) {
        reason = "STOP_LOSS";
      } else if (position.take_profit && price >= position.take_profit) {
        reason = "TAKE_PROFIT";
      }
    } else {
      if (position.stop_loss && price >= position.stop_loss) {
        reason = "STOP_LOSS";
      } else if (position.take_profit && price <= position.take_profit) {
        reason = "TAKE_PROFIT";
      }
    }

    if (!reason) continue;

    closed.push({
      positionId: position.id,
      symbol: position.symbol,
      direction: position.direction,
      quantity: position.quantity,
      reason,
      closePrice: price,
    });
  }

  return { closed };
}
