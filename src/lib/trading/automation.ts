import dayjs from "dayjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PortfolioSnapshot } from "@/types/domain";
import { getMarketDataProvider } from "@/lib/market-data/provider-registry";

export type CycleType = "analysis" | "monitor";

export async function runAutomationCycle<T>(params: {
  supabase: SupabaseClient;
  userId: string;
  cycleType: CycleType;
  idempotencyKey?: string;
  task: (ctx: { idempotencyKey: string }) => Promise<T>;
}) {
  const { supabase, userId, cycleType } = params;
  const idempotencyKey =
    params.idempotencyKey ?? `${cycleType}-${dayjs().utc().format(cycleType === "analysis" ? "YYYYMMDDHH" : "YYYYMMDDHHmm")}`;

  const { data: existing } = await supabase
    .from("automation_cycles")
    .select("id,status")
    .eq("user_id", userId)
    .eq("cycle_type", cycleType)
    .eq("idempotency_key", idempotencyKey)
    .limit(1)
    .maybeSingle();

  if (existing) {
    return {
      status: "skipped" as const,
      reason: "duplicate_idempotency_key" as const,
      idempotencyKey,
    };
  }

  const runningThreshold = dayjs().subtract(cycleType === "analysis" ? 70 : 10, "minute").toISOString();
  const { data: running } = await supabase
    .from("automation_cycles")
    .select("id")
    .eq("user_id", userId)
    .eq("cycle_type", cycleType)
    .eq("status", "running")
    .gte("started_at", runningThreshold)
    .limit(1)
    .maybeSingle();

  if (running) {
    return {
      status: "skipped" as const,
      reason: "concurrent_cycle_blocked" as const,
      idempotencyKey,
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("automation_cycles")
    .insert({
      user_id: userId,
      cycle_type: cycleType,
      idempotency_key: idempotencyKey,
      status: "running",
      started_at: new Date().toISOString(),
      payload: {},
    } as never)
    .select("id")
    .single();

  if (insertError) {
    return {
      status: "skipped" as const,
      reason: "cannot_acquire_lock" as const,
      idempotencyKey,
    };
  }

  const cycleId = String((inserted as Record<string, unknown>).id);

  try {
    const result = await params.task({ idempotencyKey });

    await supabase
      .from("automation_cycles")
      .update({
        status: "success",
        finished_at: new Date().toISOString(),
        payload: {
          result,
        },
      } as never)
      .eq("id", cycleId)
      .eq("user_id", userId);

    return {
      status: "success" as const,
      idempotencyKey,
      result,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await supabase
      .from("automation_cycles")
      .update({
        status: "error",
        finished_at: new Date().toISOString(),
        error_message: message,
      } as never)
      .eq("id", cycleId)
      .eq("user_id", userId);

    return {
      status: "error" as const,
      idempotencyKey,
      error: message,
    };
  }
}

export async function recordBenchmarkPoints(params: {
  supabase: SupabaseClient;
  userId: string;
  portfolio: PortfolioSnapshot;
  timestamp?: string;
}) {
  const { supabase, userId, portfolio } = params;
  const at = params.timestamp ?? new Date().toISOString();
  const provider = getMarketDataProvider();

  const quotes = await provider.getQuotes(["VWCE", "SPY"], {
    requestedTimeframe: "daily",
    nowIso: at,
  });

  const quoteBySymbol = new Map(quotes.map((q) => [q.quote.symbol.toUpperCase(), q]));
  const vwce = quoteBySymbol.get("VWCE") ?? quoteBySymbol.get("SPY");
  const spy = quoteBySymbol.get("SPY");

  if (!vwce || !spy || !(vwce.quote.price > 0) || !(spy.quote.price > 0)) {
    return { recorded: false as const, reason: "missing_benchmark_quotes" as const };
  }

  const { data: lastVwce } = await supabase
    .from("benchmark_series_points")
    .select("payload")
    .eq("user_id", userId)
    .eq("series_name", "VWCE")
    .order("point_time", { ascending: false })
    .limit(1)
    .maybeSingle();

  const vwcePayload = (lastVwce as Record<string, unknown> | null)?.payload as Record<string, unknown> | undefined;
  const vwceShares = vwcePayload?.shares ? Number(vwcePayload.shares) : Number((portfolio.initialCapital / vwce.quote.price).toFixed(6));
  const vwceValue = Number((vwceShares * vwce.quote.price).toFixed(6));

  const { data: lastSp500 } = await supabase
    .from("benchmark_series_points")
    .select("payload")
    .eq("user_id", userId)
    .eq("series_name", "SP500")
    .order("point_time", { ascending: false })
    .limit(1)
    .maybeSingle();

  const sp500Payload = (lastSp500 as Record<string, unknown> | null)?.payload as Record<string, unknown> | undefined;
  const sp500Shares = sp500Payload?.shares
    ? Number(sp500Payload.shares)
    : Number((portfolio.initialCapital / spy.quote.price).toFixed(6));
  const sp500Value = Number((sp500Shares * spy.quote.price).toFixed(6));

  const { data: lastControl } = await supabase
    .from("benchmark_series_points")
    .select("payload")
    .eq("user_id", userId)
    .eq("series_name", "CONTROL")
    .order("point_time", { ascending: false })
    .limit(1)
    .maybeSingle();

  const controlPayload = (lastControl as Record<string, unknown> | null)?.payload as Record<string, unknown> | undefined;
  let controlCash = controlPayload?.cash ? Number(controlPayload.cash) : portfolio.initialCapital;
  let controlShares = controlPayload?.shares ? Number(controlPayload.shares) : 0;

  const bars = await provider.getHistoricalBars({
    symbol: "SPY",
    from: dayjs(at).subtract(260, "day").format("YYYY-MM-DD"),
    to: dayjs(at).format("YYYY-MM-DD"),
    resolution: "D",
  });

  const closes = bars.map((b) => b.close).filter((v) => v > 0);
  const sma200 = closes.length >= 200
    ? closes.slice(-200).reduce((acc, v) => acc + v, 0) / 200
    : spy.quote.price;

  const signal = spy.quote.price > sma200 ? "risk_on" : "risk_off";
  if (signal === "risk_on" && controlShares <= 0 && controlCash > 0) {
    controlShares = Number((controlCash / spy.quote.price).toFixed(6));
    controlCash = 0;
  }

  if (signal === "risk_off" && controlShares > 0) {
    controlCash = Number((controlShares * spy.quote.price).toFixed(6));
    controlShares = 0;
  }

  const controlValue = Number((controlCash + controlShares * spy.quote.price).toFixed(6));

  await supabase.from("benchmark_series_points").upsert([
    {
      user_id: userId,
      series_name: "AGENT",
      point_time: at,
      value: portfolio.equity,
      symbol: "PORTFOLIO",
      payload: {
        initialCapital: portfolio.initialCapital,
      },
    },
    {
      user_id: userId,
      series_name: "VWCE",
      point_time: at,
      value: vwceValue,
      symbol: vwce.quote.symbol,
      payload: {
        shares: vwceShares,
        basePrice: vwce.quote.price,
      },
    },
    {
      user_id: userId,
      series_name: "SP500",
      point_time: at,
      value: sp500Value,
      symbol: "SPY",
      payload: {
        shares: sp500Shares,
        basePrice: spy.quote.price,
      },
    },
    {
      user_id: userId,
      series_name: "CONTROL",
      point_time: at,
      value: controlValue,
      symbol: "SPY",
      payload: {
        rule: "Invested in SPY only when close > SMA200; otherwise cash.",
        signal,
        shares: controlShares,
        cash: controlCash,
        sma200,
      },
    },
  ] as never, {
    onConflict: "user_id,series_name,point_time",
  });

  return {
    recorded: true as const,
    points: {
      agent: portfolio.equity,
      vwce: vwceValue,
      sp500: sp500Value,
      control: controlValue,
    },
  };
}

export async function loadBenchmarkSeries(params: {
  supabase: SupabaseClient;
  userId: string;
  limit?: number;
}) {
  const { supabase, userId } = params;
  const { data } = await supabase
    .from("benchmark_series_points")
    .select("series_name,point_time,value,payload")
    .eq("user_id", userId)
    .order("point_time", { ascending: true })
    .limit(params.limit ?? 400);

  const grouped = new Map<string, { date: string; agent?: number; vwce?: number; sp500?: number; control?: number }>();

  (((data as Array<Record<string, unknown>> | null) ?? [])).forEach((row) => {
    const date = String(row.point_time).slice(0, 10);
    const base = grouped.get(date) ?? { date };
    const value = Number(row.value ?? 0);
    const series = String(row.series_name ?? "").toUpperCase();
    if (series === "AGENT") base.agent = value;
    if (series === "VWCE") base.vwce = value;
    if (series === "SP500") base.sp500 = value;
    if (series === "CONTROL") base.control = value;
    grouped.set(date, base);
  });

  return [...grouped.values()].map((item) => ({
    date: item.date,
    agent: item.agent ?? null,
    vwce: item.vwce ?? null,
    sp500: item.sp500 ?? null,
    control: item.control ?? null,
  }));
}
