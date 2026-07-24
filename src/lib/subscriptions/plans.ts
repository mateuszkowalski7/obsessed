import type { SubscriptionTier, UsageLimits } from "@/types/domain";

export const PLAN_LIMITS: Record<SubscriptionTier, UsageLimits> = {
  free: { tier: "free", dailyAnalyses: 1, deepDivePerDay: 1, maxOpenPositions: 3 },
  basic: { tier: "basic", dailyAnalyses: 3, deepDivePerDay: 3, maxOpenPositions: 7 },
  pro: { tier: "pro", dailyAnalyses: 20, deepDivePerDay: 20, maxOpenPositions: 25 },
  institutional: {
    tier: "institutional",
    dailyAnalyses: 1000,
    deepDivePerDay: 1000,
    maxOpenPositions: 500,
  },
};

export function getPlanLimits(tier: SubscriptionTier) {
  return PLAN_LIMITS[tier] ?? PLAN_LIMITS.free;
}