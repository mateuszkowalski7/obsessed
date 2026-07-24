import type { ConfidenceCalibrationReport } from "@/types/domain";

interface CalibrationRecord {
  predicted: number;
  success: boolean;
}

declare global {
  var __confidenceCalibrationRecords: CalibrationRecord[] | undefined;
}

function records() {
  if (!global.__confidenceCalibrationRecords) {
    global.__confidenceCalibrationRecords = [];
  }
  return global.__confidenceCalibrationRecords;
}

function bucketLabel(low: number, high: number) {
  return `${low}-${high}`;
}

export function registerCalibrationOutcome(predictedPct: number, success: boolean) {
  records().push({ predicted: Math.max(1, Math.min(99, predictedPct)), success });
  if (records().length > 1200) {
    records().shift();
  }
}

export function calibrateConfidence(rawConfidencePct: number): ConfidenceCalibrationReport {
  const points = records();

  const bins = [
    [50, 59],
    [60, 69],
    [70, 79],
    [80, 89],
    [90, 99],
  ] as const;

  const reliabilityByBucket = bins.map(([low, high]) => {
    const subset = points.filter((item) => item.predicted >= low && item.predicted <= high);
    const actual = subset.length === 0 ? low : (subset.filter((row) => row.success).length / subset.length) * 100;
    const predicted = subset.length === 0
      ? (low + high) / 2
      : subset.reduce((acc, row) => acc + row.predicted, 0) / subset.length;

    return {
      bucket: bucketLabel(low, high),
      predictedPct: Number(predicted.toFixed(2)),
      actualPct: Number(actual.toFixed(2)),
      samples: subset.length,
    };
  });

  const targetBin = reliabilityByBucket.find((row) => {
    const [low, high] = row.bucket.split("-").map(Number);
    return rawConfidencePct >= low && rawConfidencePct <= high;
  });

  const calibratedConfidencePct = targetBin
    ? Number((rawConfidencePct + (targetBin.actualPct - targetBin.predictedPct)).toFixed(2))
    : rawConfidencePct;

  return {
    calibratedConfidencePct: Math.max(1, Math.min(99, calibratedConfidencePct)),
    rawConfidencePct,
    reliabilityByBucket,
  };
}
