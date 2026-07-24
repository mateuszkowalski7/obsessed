import { NextResponse } from "next/server";
import { getMarketDataProvider } from "@/lib/market-data/provider-registry";
import type { MarketDataTimeframe } from "@/lib/market-data/types";

const ALLOWED_SYMBOLS = new Set(["SPY", "QQQ", "MSFT", "NVDA"]);

function normalizeSymbol(value: string | null) {
  return (value ?? "SPY").trim().toUpperCase();
}

function normalizeTimeframe(value: string | null): MarketDataTimeframe {
  if (value === "intraday" || value === "4h" || value === "daily" || value === "swing") {
    return value;
  }
  return "daily";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const symbol = normalizeSymbol(url.searchParams.get("symbol"));
  const requestedTimeframe = normalizeTimeframe(url.searchParams.get("timeframe"));
  if (!ALLOWED_SYMBOLS.has(symbol)) {
    return NextResponse.json(
      {
        connected: false,
        provider: "finnhub",
        symbol,
        price: 0,
        sourceTimestamp: "",
        fetchedAt: "",
        freshnessSeconds: 0,
        qualityScore: 0,
        status: "missing",
        requestedTimeframe,
        canGenerateRecommendation: false,
        canGenerateAnalysis: false,
        canGenerateImmediateTradeSignal: false,
        errorCode: "symbol_not_supported",
        reason: "Symbol is outside current integration scope.",
      },
      { status: 400 },
    );
  }

  const provider = getMarketDataProvider();
  if (provider.id !== "finnhub") {
    return NextResponse.json(
      {
        connected: false,
        provider: provider.id,
        symbol,
        price: 0,
        sourceTimestamp: "",
        fetchedAt: "",
        freshnessSeconds: 0,
        qualityScore: 0,
        status: "conflicting",
        requestedTimeframe,
        canGenerateRecommendation: false,
        canGenerateAnalysis: false,
        canGenerateImmediateTradeSignal: false,
        errorCode: "provider_mismatch",
        reason: "Finnhub is required for this integration health check.",
      },
      { status: 503 },
    );
  }

  const [dataset] = await provider.getQuotes([symbol], { requestedTimeframe });
  if (!dataset) {
    return NextResponse.json(
      {
        connected: false,
        provider: "finnhub",
        symbol,
        price: 0,
        sourceTimestamp: "",
        fetchedAt: "",
        freshnessSeconds: 0,
        qualityScore: 0,
        status: "missing",
        requestedTimeframe,
        canGenerateRecommendation: false,
        canGenerateAnalysis: false,
        canGenerateImmediateTradeSignal: false,
        errorCode: "no_data",
        reason: "No dataset received from provider.",
      },
      { status: 503 },
    );
  }

  const connected = dataset.quality.can_generate_analysis;
  const statusCode = connected ? 200 : 503;

  return NextResponse.json(
    {
      connected,
      provider: dataset.quality.provider,
      symbol,
      price: dataset.quote.price,
      sourceTimestamp: dataset.quality.source_timestamp ?? "",
      fetchedAt: dataset.quality.fetched_at,
      freshnessSeconds: dataset.quality.freshness_seconds,
      qualityScore: dataset.quality.quality_score,
      status: dataset.quality.status,
      requestedTimeframe: dataset.quality.requested_timeframe,
      canGenerateRecommendation: dataset.quality.can_generate_recommendation,
      canGenerateAnalysis: dataset.quality.can_generate_analysis,
      canGenerateImmediateTradeSignal: dataset.quality.can_generate_immediate_trade_signal,
      marketOpen: dataset.quality.diagnostics.market_open,
      sessionType: dataset.quality.diagnostics.session_type,
      exchangeTimezone: dataset.quality.diagnostics.exchange_timezone,
      sourceTimestampUtc: dataset.quality.diagnostics.source_timestamp_utc ?? "",
      sourceTimestampExchange: dataset.quality.diagnostics.source_timestamp_exchange ?? "",
      sourceTimestampWarsaw: dataset.quality.diagnostics.source_timestamp_warsaw ?? "",
      dataAgeSeconds: dataset.quality.diagnostics.data_age_seconds,
      allowedAgeSeconds: dataset.quality.diagnostics.allowed_age_seconds,
      finalQualityStatus: dataset.quality.diagnostics.final_quality_status,
      ...(connected
        ? {}
        : {
            errorCode: dataset.quality.error_code ?? "provider_error",
            reason: dataset.quality.error_reason ?? "Provider returned non-actionable data.",
            missingFields: dataset.quality.missing_fields,
          }),
    },
    { status: statusCode },
  );
}
