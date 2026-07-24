import dayjs from "dayjs";
import { createHash } from "node:crypto";
import { getMacroCalendar, getMarketDataSnapshot, getMarketNews, getMarketQuotes } from "@/lib/market-data/provider";
import { evaluateDataQualityGate } from "@/lib/market-data/quality-gate";
import type { MarketDataSnapshot } from "@/lib/market-data/types";
import { runInstitutionalOrchestration } from "@/lib/institutional/orchestrator";
import { env } from "@/lib/env";
import type { DailyAnalysisOutput, ModelAuditArtifact } from "@/types/domain";

export interface AnalysisRunResult {
  output: DailyAnalysisOutput;
  macroCalendar: Awaited<ReturnType<typeof getMacroCalendar>>;
  newsflow: Awaited<ReturnType<typeof getMarketNews>>;
  audit: ModelAuditArtifact;
  marketSnapshot: MarketDataSnapshot;
}

function buildAudit(
  datasetSnapshot: Record<string, unknown>,
): ModelAuditArtifact {
  const promptSource = JSON.stringify({
    model: env.OPENAI_MODEL,
    factorsVersion: "v2.0",
    datasetKeys: Object.keys(datasetSnapshot),
  });

  return {
    model: env.OPENAI_MODEL,
    datasetSnapshot,
    promptHash: createHash("sha256").update(promptSource).digest("hex"),
    factorsVersion: "v2.0",
    generatedAt: dayjs().toISOString(),
  };
}

export async function runDailyAnalysis(): Promise<DailyAnalysisOutput> {
  const snapshot = await getMarketDataSnapshot("daily");
  const gate = evaluateDataQualityGate(snapshot);

  if (!gate.can_generate_analysis) {
    return {
      asOf: dayjs().toISOString(),
      opportunities: [],
      rejected: snapshot.datasets.map((dataset) => ({
        symbol: dataset.quote.symbol,
        reason: `Data Quality Gate: status=${dataset.quality.status}, score=${dataset.quality.quality_score}, missing=${dataset.quality.missing_fields.join(",") || "none"}`,
      })),
      noTradeMessage: "Dzisiaj brak okazji spelniajacych wymagania wiarygodnosci danych (Data Quality Gate).",
    };
  }

  const quotes = snapshot.quotes;
  const newsflow = await getMarketNews();
  const output = await runInstitutionalOrchestration({ quotes, newsflow });

  if (!gate.can_generate_immediate_trade_signal) {
    const planned = output.opportunities.map((item) => ({
      ...item,
      action: "NO_TRADE" as const,
      bestEntryWindow: "CZEKAJ NA OTWARCIE - planowane wejscie po wznowieniu regularnej sesji.",
    }));

    return {
      ...output,
      opportunities: planned,
      noTradeMessage:
        output.noTradeMessage ??
        "Dane nadaja sie do analizy daily/swing na ostatnim prawidlowym zamknieciu, ale sygnal natychmiastowego wejscia jest zablokowany.",
    };
  }

  return output;
}

export async function runDailyAnalysisWithContext(): Promise<AnalysisRunResult> {
  const [output, macroCalendar, newsflow, quotes, snapshot] = await Promise.all([
    runDailyAnalysis(),
    getMacroCalendar(),
    getMarketNews(),
    getMarketQuotes("daily"),
    getMarketDataSnapshot("daily"),
  ]);

  const audit = buildAudit({
    symbols: quotes.map((quote) => quote.symbol),
    macroEventsCount: macroCalendar.length,
    newsItemsCount: newsflow.length,
    marketData: {
      asOf: snapshot.asOf,
      providerMode: snapshot.providerMode,
      requestedTimeframe: snapshot.requestedTimeframe,
      synthetic: snapshot.synthetic,
      qualityScore: snapshot.qualityScore,
      canGenerateAnalysis: snapshot.canGenerateAnalysis,
      canGenerateImmediateTradeSignal: snapshot.canGenerateImmediateTradeSignal,
      canGenerateRecommendation: snapshot.canGenerateRecommendation,
      issueCount: snapshot.issues.length,
      issues: snapshot.issues.slice(0, 25),
      datasets: snapshot.datasets.map((dataset) => ({
        symbol: dataset.quote.symbol,
        provider: dataset.quality.provider,
        fetched_at: dataset.quality.fetched_at,
        source_timestamp: dataset.quality.source_timestamp,
        freshness_seconds: dataset.quality.freshness_seconds,
        quality_score: dataset.quality.quality_score,
        status: dataset.quality.status,
        missing_fields: dataset.quality.missing_fields,
        requested_timeframe: dataset.quality.requested_timeframe,
        diagnostics: dataset.quality.diagnostics,
        can_generate_analysis: dataset.quality.can_generate_analysis,
        can_generate_immediate_trade_signal: dataset.quality.can_generate_immediate_trade_signal,
        can_generate_recommendation: dataset.quality.can_generate_recommendation,
      })),
    },
    generatedAt: output.asOf,
  });

  return {
    output,
    macroCalendar,
    newsflow,
    audit,
    marketSnapshot: snapshot,
  };
}