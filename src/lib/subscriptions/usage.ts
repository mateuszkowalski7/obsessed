import dayjs from "dayjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanLimits } from "@/lib/subscriptions/plans";
import type { SubscriptionTier } from "@/types/domain";

async function getUserTier(userId: string): Promise<SubscriptionTier> {
  const admin = createAdminClient();
  if (!admin) return "free";

  const { data } = await admin
    .from("user_subscriptions")
    .select("tier,status")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const row = data as Record<string, unknown> | null;
  if (!row || row.status !== "active") return "free";
  if (["basic", "pro", "institutional"].includes(String(row.tier))) {
    return row.tier as SubscriptionTier;
  }

  return "free";
}

export async function assertUsageLimit(
  userId: string,
  feature: "daily_analysis" | "deep_dive" | "paper_trade",
) {
  const admin = createAdminClient();
  if (!admin) {
    return { allowed: true, tier: "free" as SubscriptionTier, remaining: 999, cap: 999 };
  }

  const tier = await getUserTier(userId);
  const limits = getPlanLimits(tier);
  const cap =
    feature === "daily_analysis"
      ? limits.dailyAnalyses
      : feature === "deep_dive"
        ? limits.deepDivePerDay
        : limits.maxOpenPositions;

  const start = dayjs().startOf("day").toISOString();
  const end = dayjs().endOf("day").toISOString();

  const { count } = await admin
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", start)
    .lte("created_at", end);

  const used = count ?? 0;
  const remaining = Math.max(0, cap - used);

  return {
    allowed: used < cap,
    tier,
    remaining,
    cap,
  };
}

export async function recordUsageEvent(
  userId: string,
  feature: "daily_analysis" | "deep_dive" | "paper_trade",
  metadata: Record<string, unknown> = {},
) {
  const admin = createAdminClient();
  if (!admin) return;

  await admin.from("usage_events").insert({
    user_id: userId,
    feature,
    metadata,
  } as never);
}