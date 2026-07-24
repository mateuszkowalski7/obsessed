import type { DataQualityAssessment } from "@/types/domain";

export function assessDataQuality(input: {
  missingFields: string[];
  conflicts: string[];
  staleDataMinutes: number;
  sourceCount: number;
  sourceReliability: number;
}): DataQualityAssessment {
  const freshnessPenalty = Math.min(25, input.staleDataMinutes / 6);
  const completenessPenalty = input.missingFields.length * 6;
  const conflictsPenalty = input.conflicts.length * 8;
  const sourceBonus = Math.min(8, input.sourceCount * 1.5 + input.sourceReliability * 0.06);

  const score = Math.max(
    1,
    Math.min(100, Math.round(100 - freshnessPenalty - completenessPenalty - conflictsPenalty + sourceBonus)),
  );

  return {
    score,
    missingFields: input.missingFields,
    conflicts: input.conflicts,
    staleDataMinutes: input.staleDataMinutes,
    sourceReliability: Number(input.sourceReliability.toFixed(2)),
  };
}
