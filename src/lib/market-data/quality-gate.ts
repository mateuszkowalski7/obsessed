import type { MarketDataIssue, MarketDataSnapshot } from "@/lib/market-data/types";

export interface DataQualityGate {
  can_generate_recommendation: boolean;
  can_generate_analysis: boolean;
  can_generate_immediate_trade_signal: boolean;
  reasons: string[];
  blockingIssues: MarketDataIssue[];
}

export function evaluateDataQualityGate(snapshot: MarketDataSnapshot): DataQualityGate {
  const reasons: string[] = [];
  const blockingIssues: MarketDataIssue[] = [];

  if (snapshot.synthetic) {
    reasons.push("Provider is running in demo mode.");
  }

  snapshot.datasets.forEach((dataset) => {
    const status = dataset.quality.status;
    if (status === "stale" || status === "missing" || status === "conflicting" || status === "market_closed") {
      reasons.push(`${dataset.quote.symbol}: status=${status}`);
      blockingIssues.push({
        symbol: dataset.quote.symbol,
        code:
          status === "stale"
            ? "stale_quote"
            : status === "missing"
              ? "missing_quote"
              : status === "conflicting"
                ? "source_conflict"
                : "stale_quote",
        severity: "high",
        message: `Data gate blocked for ${dataset.quote.symbol}: ${status}.`,
      });
    }

    if (dataset.quality.missing_fields.length > 0) {
      reasons.push(`${dataset.quote.symbol}: missing_fields=${dataset.quality.missing_fields.join(",")}`);
    }

    if (!dataset.quality.can_generate_analysis) {
      reasons.push(`${dataset.quote.symbol}: analysis_disabled`);
    }

    if (!dataset.quality.can_generate_immediate_trade_signal) {
      reasons.push(`${dataset.quote.symbol}: immediate_trade_signal_disabled`);
    }

    if (!dataset.quality.can_generate_recommendation) {
      reasons.push(`${dataset.quote.symbol}: quality_score=${dataset.quality.quality_score}`);
    }
  });

  const can_generate_analysis =
    !snapshot.synthetic && snapshot.datasets.every((dataset) => dataset.quality.can_generate_analysis);
  const can_generate_immediate_trade_signal =
    !snapshot.synthetic && snapshot.datasets.every((dataset) => dataset.quality.can_generate_immediate_trade_signal);
  const can_generate_recommendation =
    !snapshot.synthetic && snapshot.datasets.every((dataset) => dataset.quality.can_generate_recommendation);

  return {
    can_generate_recommendation,
    can_generate_analysis,
    can_generate_immediate_trade_signal,
    reasons: [...new Set(reasons)],
    blockingIssues,
  };
}
