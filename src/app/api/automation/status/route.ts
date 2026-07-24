import dayjs from "dayjs";
import { NextResponse } from "next/server";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function getSchedulerHealth(input: {
  lastRunAt: string | null;
  lastStatus: string | null;
  staleAfterMinutes: number;
}) {
  if (!input.lastRunAt) {
    return "never_run" as const;
  }

  if (input.lastStatus === "running") {
    return "running" as const;
  }

  const isStale = dayjs().diff(dayjs(input.lastRunAt), "minute") > input.staleAfterMinutes;
  if (isStale) {
    return "stale" as const;
  }

  if (input.lastStatus === "error") {
    return "error_recent" as const;
  }

  return "healthy" as const;
}

export async function GET() {
  const { user } = await getUserSession();
  const supabase = await createClient();

  if (!user?.id || !supabase) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [
    lastSuccess,
    lastError,
    lastDailyRun,
    lastDailySuccess,
    lastDailyError,
    lastMonitorRun,
    lastMonitorSuccess,
    lastMonitorError,
    openPositionsResult,
    decisionsResult,
  ] = await Promise.all([
    supabase
      .from("automation_cycles")
      .select("id,cycle_type,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("status", "success")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,cycle_type,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("status", "error")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "analysis")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "analysis")
      .eq("status", "success")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "analysis")
      .eq("status", "error")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "monitor")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "monitor")
      .eq("status", "success")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("automation_cycles")
      .select("id,status,started_at,finished_at,idempotency_key,error_message")
      .eq("user_id", user.id)
      .eq("cycle_type", "monitor")
      .eq("status", "error")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("paper_positions")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", user.id)
      .eq("status", "OPEN"),
    supabase
      .from("auto_trade_decisions")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", user.id),
  ]);

  const lastDailyRunData = (lastDailyRun.data as Record<string, unknown> | null) ?? null;
  const lastMonitorRunData = (lastMonitorRun.data as Record<string, unknown> | null) ?? null;

  const dailyStatus = getSchedulerHealth({
    lastRunAt: lastDailyRunData?.started_at ? String(lastDailyRunData.started_at) : null,
    lastStatus: lastDailyRunData?.status ? String(lastDailyRunData.status) : null,
    staleAfterMinutes: 24 * 60 + 30,
  });

  const monitorStatus = getSchedulerHealth({
    lastRunAt: lastMonitorRunData?.started_at ? String(lastMonitorRunData.started_at) : null,
    lastStatus: lastMonitorRunData?.status ? String(lastMonitorRunData.status) : null,
    staleAfterMinutes: 20,
  });

  return NextResponse.json({
    lastSuccessfulCycle: lastSuccess.data ?? null,
    lastErrorCycle: lastError.data ?? null,
    lastDailyAnalysisRunAt: lastDailyRunData?.started_at ?? null,
    lastPositionMonitorRunAt: lastMonitorRunData?.started_at ?? null,
    openPositionsCount: openPositionsResult.count ?? 0,
    autoDecisionsCount: decisionsResult.count ?? 0,
    schedulers: {
      dailyAnalysis: {
        status: dailyStatus,
        lastRun: lastDailyRun.data ?? null,
        lastSuccess: lastDailySuccess.data ?? null,
        lastError: lastDailyError.data ?? null,
      },
      positionMonitor: {
        status: monitorStatus,
        lastRun: lastMonitorRun.data ?? null,
        lastSuccess: lastMonitorSuccess.data ?? null,
        lastError: lastMonitorError.data ?? null,
      },
    },
  });
}
