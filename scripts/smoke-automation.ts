import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required env: ${name}`);
  }
  return value;
}

async function main() {
  const baseUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const cronSecret = requiredEnv("CRON_SECRET");
  const userId = requiredEnv("CRON_USER_ID");
  const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceRole = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

  const supabase = createClient(supabaseUrl, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const checks: CheckResult[] = [];
  const startedAt = new Date().toISOString();

  const dailyKey = `smoke-analysis-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const monitorKey = `smoke-monitor-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const smokeTag = `smoke-${Date.now()}-${randomUUID().slice(0, 6)}`;

  const { count: preBenchCountRaw, error: preBenchError } = await supabase
    .from("benchmark_series_points")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (preBenchError) {
    throw new Error(`Count query failed for benchmark_series_points: ${preBenchError.message}`);
  }
  const preBenchCount = preBenchCountRaw ?? 0;

  const { count: preDecisionCountRaw, error: preDecisionError } = await supabase
    .from("auto_trade_decisions")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (preDecisionError) {
    throw new Error(`Count query failed for auto_trade_decisions: ${preDecisionError.message}`);
  }
  const preDecisionCount = preDecisionCountRaw ?? 0;

  const { count: preCycleCountRaw, error: preCycleError } = await supabase
    .from("automation_cycles")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (preCycleError) {
    throw new Error(`Count query failed for automation_cycles: ${preCycleError.message}`);
  }
  const preCycleCount = preCycleCountRaw ?? 0;

  const { data: portfolioRow } = await supabase
    .from("paper_portfolios")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  let portfolioId = (portfolioRow as Record<string, unknown> | null)?.id
    ? String((portfolioRow as Record<string, unknown>).id)
    : null;

  if (!portfolioId) {
    const { data: createdPortfolio, error: createPortfolioError } = await supabase
      .from("paper_portfolios")
      .insert({
        user_id: userId,
        initial_capital: 100000,
        name: "Main Paper Portfolio",
        currency: "USD",
      } as never)
      .select("id")
      .single();

    if (createPortfolioError) {
      throw new Error(`Cannot create portfolio for smoke test: ${createPortfolioError.message}`);
    }

    portfolioId = String((createdPortfolio as Record<string, unknown>).id);
  }

  const { data: seedTrade, error: seedTradeError } = await supabase
    .from("paper_trades")
    .insert({
      portfolio_id: portfolioId,
      symbol: "SPY",
      side: "BUY",
      direction: "LONG",
      quantity: 0.0001,
      price: 100,
      payload: {
        value: 0.01,
        decisionReason: "Smoke test open trade",
        decisionContext: {
          smokeTag,
        },
      },
      external_id: smokeTag,
    } as never)
    .select("id")
    .single();

  if (seedTradeError) {
    throw new Error(`Cannot seed paper trade for smoke test: ${seedTradeError.message}`);
  }

  const openTradeId = String((seedTrade as Record<string, unknown>).id);

  const { data: seededPosition, error: seededPositionError } = await supabase
    .from("paper_positions")
    .insert({
      user_id: userId,
      symbol: "SPY",
      direction: "LONG",
      status: "OPEN",
      open_trade_id: openTradeId,
      open_time: startedAt,
      open_price: 100,
      quantity: 0.0001,
      entry_value: 0.01,
      commission_paid: 0,
      slippage_paid: 0,
      stop_loss: 999999,
      take_profit: null,
      entry_reason: "Smoke seed",
      metadata: {
        smokeTag,
      },
    } as never)
    .select("id")
    .single();

  if (seededPositionError) {
    throw new Error(`Cannot seed paper position for smoke test: ${seededPositionError.message}`);
  }

  const seededPositionId = String((seededPosition as Record<string, unknown>).id);

  const callScheduler = async (path: string, idempotencyKey: string) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cronSecret}`,
        "x-user-id": userId,
        "x-idempotency-key": idempotencyKey,
      },
    });

    const body = await response.json().catch(() => ({}));
    return { response, body };
  };

  const daily = await callScheduler("/api/jobs/daily-analysis", dailyKey);
  checks.push({
    name: "daily-analysis response",
    pass: daily.response.ok && daily.body.status === "ok",
    detail: `status=${daily.response.status}, bodyStatus=${String(daily.body?.status ?? "n/a")}`,
  });

  const monitor = await callScheduler("/api/jobs/position-monitor", monitorKey);
  checks.push({
    name: "position-monitor response",
    pass: monitor.response.ok && monitor.body.status === "ok",
    detail: `status=${monitor.response.status}, bodyStatus=${String(monitor.body?.status ?? "n/a")}`,
  });

  const { count: postBenchCountRaw, error: postBenchError } = await supabase
    .from("benchmark_series_points")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (postBenchError) {
    throw new Error(`Count query failed for benchmark_series_points after run: ${postBenchError.message}`);
  }
  const postBenchCount = postBenchCountRaw ?? 0;

  const { count: postDecisionCountRaw, error: postDecisionError } = await supabase
    .from("auto_trade_decisions")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (postDecisionError) {
    throw new Error(`Count query failed for auto_trade_decisions after run: ${postDecisionError.message}`);
  }
  const postDecisionCount = postDecisionCountRaw ?? 0;

  const { count: postCycleCountRaw, error: postCycleError } = await supabase
    .from("automation_cycles")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", userId);
  if (postCycleError) {
    throw new Error(`Count query failed for automation_cycles after run: ${postCycleError.message}`);
  }
  const postCycleCount = postCycleCountRaw ?? 0;

  checks.push({
    name: "benchmark_series_points write",
    pass: postBenchCount >= preBenchCount + 4,
    detail: `before=${preBenchCount}, after=${postBenchCount}`,
  });

  checks.push({
    name: "auto_trade_decisions write",
    pass: postDecisionCount >= preDecisionCount + 1,
    detail: `before=${preDecisionCount}, after=${postDecisionCount}`,
  });

  checks.push({
    name: "automation_cycles write",
    pass: postCycleCount >= preCycleCount + 2,
    detail: `before=${preCycleCount}, after=${postCycleCount}`,
  });

  const { data: cycleRows, error: cycleRowsError } = await supabase
    .from("automation_cycles")
    .select("cycle_type,status,idempotency_key")
    .eq("user_id", userId)
    .in("idempotency_key", [dailyKey, monitorKey]);

  if (cycleRowsError) {
    throw new Error(`Cannot validate automation cycles rows: ${cycleRowsError.message}`);
  }

  const cycleByKey = new Map(
    ((cycleRows as Array<Record<string, unknown>> | null) ?? []).map((row) => [String(row.idempotency_key), row]),
  );

  checks.push({
    name: "daily cycle persisted",
    pass: cycleByKey.get(dailyKey)?.status === "success",
    detail: `found=${cycleByKey.has(dailyKey)} status=${String(cycleByKey.get(dailyKey)?.status ?? "n/a")}`,
  });

  checks.push({
    name: "monitor cycle persisted",
    pass: cycleByKey.get(monitorKey)?.status === "success",
    detail: `found=${cycleByKey.has(monitorKey)} status=${String(cycleByKey.get(monitorKey)?.status ?? "n/a")}`,
  });

  const { data: seededPositionAfter, error: seededPositionAfterError } = await supabase
    .from("paper_positions")
    .select("status,close_trade_id,exit_reason")
    .eq("id", seededPositionId)
    .maybeSingle();

  if (seededPositionAfterError) {
    throw new Error(`Cannot validate seeded position after monitor run: ${seededPositionAfterError.message}`);
  }

  const seededStatus = (seededPositionAfter as Record<string, unknown> | null)?.status;
  const seededCloseTradeId = (seededPositionAfter as Record<string, unknown> | null)?.close_trade_id;

  checks.push({
    name: "paper_positions write",
    pass: seededStatus === "CLOSED" && Boolean(seededCloseTradeId),
    detail: `status=${String(seededStatus ?? "n/a")} closeTradeId=${String(seededCloseTradeId ?? "n/a")}`,
  });

  const closeTradeId = seededCloseTradeId ? String(seededCloseTradeId) : null;
  await supabase.from("paper_positions").delete().eq("id", seededPositionId);
  await supabase.from("paper_trades").delete().eq("id", openTradeId);
  if (closeTradeId) {
    await supabase.from("paper_trades").delete().eq("id", closeTradeId);
  }

  const passed = checks.every((check) => check.pass);

  const report = {
    status: passed ? "PASS" : "FAIL",
    startedAt,
    finishedAt: new Date().toISOString(),
    dailyScheduler: {
      httpStatus: daily.response.status,
      bodyStatus: daily.body?.status,
      idempotencyKey: dailyKey,
    },
    positionMonitorScheduler: {
      httpStatus: monitor.response.status,
      bodyStatus: monitor.body?.status,
      idempotencyKey: monitorKey,
    },
    checks,
  };

  console.log(JSON.stringify(report, null, 2));

  if (!passed) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({
    status: "FAIL",
    error: error instanceof Error ? error.message : String(error),
  }, null, 2));
  process.exit(1);
});
