import type { AnalysisQualityMeta, DataQualityAssessment } from "@/types/domain";

export function computeAnalysisQuality(input: {
  dataQuality: DataQualityAssessment;
  agreeingSignals: number;
  conflictingSignals: number;
  missingInfoCount: number;
  uncertaintyCount: number;
}): AnalysisQualityMeta {
  const completeness = Math.max(0, 100 - input.missingInfoCount * 7);
  const freshness = Math.max(0, 100 - input.dataQuality.staleDataMinutes * 1.2);
  const signalAgreement = Math.min(100, input.agreeingSignals * 12);
  const signalConflicts = Math.min(100, input.conflictingSignals * 14);
  const sourceQuality = Math.max(0, Math.min(100, input.dataQuality.sourceReliability));
  const uncertaintyPenalty = Math.min(40, input.uncertaintyCount * 5);
  const missingInformationPenalty = Math.min(40, input.missingInfoCount * 6);

  const score = Math.max(
    1,
    Math.min(
      100,
      Math.round(
        input.dataQuality.score * 0.35 +
          completeness * 0.2 +
          freshness * 0.14 +
          signalAgreement * 0.16 +
          sourceQuality * 0.15 -
          signalConflicts * 0.12 -
          uncertaintyPenalty -
          missingInformationPenalty,
      ),
    ),
  );

  return {
    score,
    completeness: Number(completeness.toFixed(2)),
    freshness: Number(freshness.toFixed(2)),
    signalAgreement: Number(signalAgreement.toFixed(2)),
    signalConflicts: Number(signalConflicts.toFixed(2)),
    sourceQuality: Number(sourceQuality.toFixed(2)),
    uncertaintyPenalty: Number(uncertaintyPenalty.toFixed(2)),
    missingInformationPenalty: Number(missingInformationPenalty.toFixed(2)),
  };
}
