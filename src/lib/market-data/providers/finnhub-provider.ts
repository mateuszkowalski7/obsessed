import dayjs from "dayjs";
import { env } from "@/lib/env";
import { getExchangeCalendar } from "@/lib/market-data/exchange-calendar";
import { evaluateMarketDataQuality } from "@/lib/market-data/quality-policy";
import type {
  CorporateAction,
  EarningsEvent,
  HistoricalBarsRequest,
  InstrumentType,
  IntradayBarsRequest,
  MarketDataTimeframe,
  MarketQuote,
  MarketQuoteDataset,
  OhlcvBar,
} from "@/lib/market-data/types";
import type { MarketDataProvider, QuoteRequestOptions } from "@/lib/market-data/providers/provider.interface";

const REQUEST_TIMEOUT_MS = 10_000;
const SUPPORTED_US_SYMBOLS = new Set(["SPY", "QQQ", "MSFT", "NVDA"]);

function mapSymbol(symbol: string) {
  if (symbol === "BTCUSD") return "BINANCE:BTCUSDT";
  return symbol;
}

function isLikelyUnsupportedSymbol(symbol: string) {
  return !SUPPORTED_US_SYMBOLS.has(symbol.toUpperCase());
}

function toInstrumentType(symbol: string): InstrumentType {
  if (symbol === "SPY" || symbol === "QQQ") return "etf";
  return "equity";
}

async function safeFetchJson(url: string): Promise<{ status: number; payload: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = (await response.json()) as unknown;
    return { status: response.status, payload };
  } finally {
    clearTimeout(timer);
  }
}

function qualityScore(input: {
  freshnessSeconds: number;
  missingFields: string[];
  hasPrice: boolean;
  hasVolume: boolean;
}) {
  if (!input.hasPrice) return 1;

  const freshnessPenalty = Math.min(65, input.freshnessSeconds / 45);
  const missingPenalty = input.missingFields.length * 15;
  const volumePenalty = input.hasVolume ? 0 : 8;
  return Math.max(1, Number((100 - freshnessPenalty - missingPenalty - volumePenalty).toFixed(2)));
}

export class FinnhubMarketDataProvider implements MarketDataProvider {
  id = "finnhub" as const;

  async getQuotes(symbols: string[], options?: QuoteRequestOptions): Promise<MarketQuoteDataset[]> {
    const requestedTimeframe: MarketDataTimeframe = options?.requestedTimeframe ?? "daily";
    const session = getExchangeCalendar().getSessionSnapshot({
      nowIso: options?.nowIso,
      symbol: symbols[0],
    });

    if (!env.FINNHUB_API_KEY) {
      return symbols.map((symbol) => ({
        quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
        quality: {
          provider: this.id,
          fetched_at: dayjs().toISOString(),
          requested_timeframe: requestedTimeframe,
          instrument_type: toInstrumentType(symbol),
          exchange_timezone: session.exchangeTimezone,
          freshness_seconds: 99_999,
          quality_score: 1,
          status: "missing",
          missing_fields: ["api_key", "price", "source_timestamp"],
          can_generate_recommendation: false,
          can_generate_analysis: false,
          can_generate_immediate_trade_signal: false,
          diagnostics: {
            market_open: session.marketOpen,
            session_type: session.sessionType,
            exchange_timezone: session.exchangeTimezone,
            source_timestamp_utc: undefined,
            source_timestamp_exchange: undefined,
            source_timestamp_warsaw: undefined,
            data_age_seconds: 99_999,
            allowed_age_seconds: 0,
            requested_timeframe: requestedTimeframe,
            final_quality_status: "missing",
            can_generate_analysis: false,
            can_generate_immediate_trade_signal: false,
          },
          error_code: "api_key_missing",
          error_reason: "Finnhub API key is not configured.",
        },
      }));
    }

    const rows = await Promise.all(
      symbols.map(async (symbol) => {
        const fetchedAt = dayjs().toISOString();
        const upperSymbol = symbol.toUpperCase();
        if (isLikelyUnsupportedSymbol(upperSymbol)) {
          return {
            quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
            quality: {
              provider: this.id,
              fetched_at: fetchedAt,
              requested_timeframe: requestedTimeframe,
              instrument_type: toInstrumentType(symbol),
              exchange_timezone: session.exchangeTimezone,
              freshness_seconds: 99_999,
              quality_score: 1,
              status: "missing" as const,
              missing_fields: ["price", "source_timestamp"],
              can_generate_recommendation: false,
              can_generate_analysis: false,
              can_generate_immediate_trade_signal: false,
              diagnostics: {
                market_open: session.marketOpen,
                session_type: session.sessionType,
                exchange_timezone: session.exchangeTimezone,
                source_timestamp_utc: undefined,
                source_timestamp_exchange: undefined,
                source_timestamp_warsaw: undefined,
                data_age_seconds: 99_999,
                allowed_age_seconds: 0,
                requested_timeframe: requestedTimeframe,
                final_quality_status: "missing",
                can_generate_analysis: false,
                can_generate_immediate_trade_signal: false,
              },
              error_code: "symbol_unsupported",
              error_reason: "Symbol is not enabled in current provider integration scope.",
            },
          };
        }

        const mapped = mapSymbol(symbol);
        const url = `https://finnhub.io/api/v1/quote?symbol=${mapped}&token=${env.FINNHUB_API_KEY}`;

        try {
          const { status, payload } = await safeFetchJson(url);
          const body = payload as Record<string, unknown>;

          if (status === 401 || status === 403 || String(body.error ?? "").toLowerCase().includes("invalid api key")) {
            return {
              quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
              quality: {
                provider: this.id,
                fetched_at: fetchedAt,
                requested_timeframe: requestedTimeframe,
                instrument_type: toInstrumentType(symbol),
                exchange_timezone: session.exchangeTimezone,
                freshness_seconds: 99_999,
                quality_score: 1,
                status: "missing" as const,
                missing_fields: ["price", "source_timestamp"],
                can_generate_recommendation: false,
                can_generate_analysis: false,
                can_generate_immediate_trade_signal: false,
                diagnostics: {
                  market_open: session.marketOpen,
                  session_type: session.sessionType,
                  exchange_timezone: session.exchangeTimezone,
                  source_timestamp_utc: undefined,
                  source_timestamp_exchange: undefined,
                  source_timestamp_warsaw: undefined,
                  data_age_seconds: 99_999,
                  allowed_age_seconds: 0,
                  requested_timeframe: requestedTimeframe,
                  final_quality_status: "missing",
                  can_generate_analysis: false,
                  can_generate_immediate_trade_signal: false,
                },
                error_code: "invalid_api_key",
                error_reason: "Provider rejected API credentials.",
              },
            };
          }

          if (status === 429 || String(body.error ?? "").toLowerCase().includes("limit")) {
            return {
              quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
              quality: {
                provider: this.id,
                fetched_at: fetchedAt,
                requested_timeframe: requestedTimeframe,
                instrument_type: toInstrumentType(symbol),
                exchange_timezone: session.exchangeTimezone,
                freshness_seconds: 99_999,
                quality_score: 1,
                status: "missing" as const,
                missing_fields: ["price", "source_timestamp"],
                can_generate_recommendation: false,
                can_generate_analysis: false,
                can_generate_immediate_trade_signal: false,
                diagnostics: {
                  market_open: session.marketOpen,
                  session_type: session.sessionType,
                  exchange_timezone: session.exchangeTimezone,
                  source_timestamp_utc: undefined,
                  source_timestamp_exchange: undefined,
                  source_timestamp_warsaw: undefined,
                  data_age_seconds: 99_999,
                  allowed_age_seconds: 0,
                  requested_timeframe: requestedTimeframe,
                  final_quality_status: "missing",
                  can_generate_analysis: false,
                  can_generate_immediate_trade_signal: false,
                },
                error_code: "rate_limit_exceeded",
                error_reason: "Provider rate limit exceeded.",
              },
            };
          }

          if (status >= 500 || status < 200 || status >= 300) {
            return {
              quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
              quality: {
                provider: this.id,
                fetched_at: fetchedAt,
                requested_timeframe: requestedTimeframe,
                instrument_type: toInstrumentType(symbol),
                exchange_timezone: session.exchangeTimezone,
                freshness_seconds: 99_999,
                quality_score: 1,
                status: "missing" as const,
                missing_fields: ["price", "source_timestamp"],
                can_generate_recommendation: false,
                can_generate_analysis: false,
                can_generate_immediate_trade_signal: false,
                diagnostics: {
                  market_open: session.marketOpen,
                  session_type: session.sessionType,
                  exchange_timezone: session.exchangeTimezone,
                  source_timestamp_utc: undefined,
                  source_timestamp_exchange: undefined,
                  source_timestamp_warsaw: undefined,
                  data_age_seconds: 99_999,
                  allowed_age_seconds: 0,
                  requested_timeframe: requestedTimeframe,
                  final_quality_status: "missing",
                  can_generate_analysis: false,
                  can_generate_immediate_trade_signal: false,
                },
                error_code: "provider_error",
                error_reason: `Provider returned HTTP ${status}.`,
              },
            };
          }

          const numeric = body as Record<string, number>;
          const sourceTs = numeric.t ? dayjs.unix(numeric.t).toISOString() : undefined;

          const quote: MarketQuote = {
            symbol,
            name: symbol,
            price: Number(numeric.c ?? 0),
            changePct: numeric.pc ? Number((((numeric.c - numeric.pc) / numeric.pc) * 100).toFixed(4)) : 0,
            volume: 0,
            volatility: 0.2,
          };

          const missingFields: string[] = [];
          if (!(quote.price > 0)) missingFields.push("price");
          if (!sourceTs) missingFields.push("source_timestamp");
          const hasConflicts = missingFields.length > 0;

          const qualityPolicy = evaluateMarketDataQuality({
            requestedTimeframe: requestedTimeframe,
            instrumentType: toInstrumentType(symbol),
            exchangeTimezone: session.exchangeTimezone,
            session,
            sourceTimestamp: sourceTs,
            hasPrice: quote.price > 0,
            hasConflicts,
          });

          const score = qualityScore({
            freshnessSeconds: qualityPolicy.dataAgeSeconds,
            missingFields,
            hasPrice: quote.price > 0,
            hasVolume: quote.volume > 0,
          });

          const quality = {
            provider: this.id,
            fetched_at: fetchedAt,
            requested_timeframe: requestedTimeframe,
            instrument_type: toInstrumentType(symbol),
            exchange_timezone: session.exchangeTimezone,
            source_timestamp: sourceTs,
            freshness_seconds: qualityPolicy.dataAgeSeconds,
            quality_score: score,
            status: qualityPolicy.status,
            missing_fields: missingFields,
            can_generate_recommendation:
              qualityPolicy.canGenerateImmediateTradeSignal && score >= 70,
            can_generate_analysis: qualityPolicy.canGenerateAnalysis,
            can_generate_immediate_trade_signal: qualityPolicy.canGenerateImmediateTradeSignal,
            diagnostics: qualityPolicy.diagnostics,
            error_code: undefined as
              | "api_key_missing"
              | "invalid_api_key"
              | "rate_limit_exceeded"
              | "timeout"
              | "no_data"
              | "symbol_unsupported"
              | "stale_data"
              | "provider_error"
              | undefined,
            error_reason: undefined as string | undefined,
          };

          if (qualityPolicy.status === "stale") {
            quality.error_code = "stale_data";
            quality.error_reason = "Provider timestamp is too old for recommendation generation.";
          }

          if (qualityPolicy.status === "market_closed") {
            quality.error_code = "stale_data";
            quality.error_reason = "Market is closed and intraday signal requires a live session.";
          }

          if (!(quote.price > 0)) {
            quality.error_code = "no_data";
            quality.error_reason = "Provider returned empty or zero price payload.";
          }

          return {
            quote,
            quality,
          };
        } catch (error) {
          const isAbort = error instanceof Error && error.name === "AbortError";
          const errorCode = isAbort ? ("timeout" as const) : ("provider_error" as const);
          const errorReason = isAbort ? "Request to provider timed out." : "Provider request failed.";

          return {
            quote: { symbol, name: symbol, price: 0, changePct: 0, volume: 0, volatility: 0.2 },
            quality: {
              provider: this.id,
              fetched_at: fetchedAt,
              requested_timeframe: requestedTimeframe,
              instrument_type: toInstrumentType(symbol),
              exchange_timezone: session.exchangeTimezone,
              freshness_seconds: 99_999,
              quality_score: 1,
              status: "missing" as const,
              missing_fields: ["price", "source_timestamp"],
              can_generate_recommendation: false,
              can_generate_analysis: false,
              can_generate_immediate_trade_signal: false,
              diagnostics: {
                market_open: session.marketOpen,
                session_type: session.sessionType,
                exchange_timezone: session.exchangeTimezone,
                source_timestamp_utc: undefined,
                source_timestamp_exchange: undefined,
                source_timestamp_warsaw: undefined,
                data_age_seconds: 99_999,
                allowed_age_seconds: 0,
                requested_timeframe: requestedTimeframe,
                final_quality_status: "missing",
                can_generate_analysis: false,
                can_generate_immediate_trade_signal: false,
              },
              error_code: errorCode,
              error_reason: errorReason,
            },
          };
        }
      }),
    );

    return rows as MarketQuoteDataset[];
  }

  async getIntradayBars(request: IntradayBarsRequest): Promise<OhlcvBar[]> {
    if (!env.FINNHUB_API_KEY) return [];

    const resolutionMap: Record<IntradayBarsRequest["intervalMinutes"], string> = {
      1: "1",
      5: "5",
      15: "15",
      30: "30",
      60: "60",
    };

    const to = dayjs();
    const from = to.subtract(request.limit * request.intervalMinutes, "minute");

    const url = `https://finnhub.io/api/v1/stock/candle?symbol=${mapSymbol(request.symbol)}&resolution=${resolutionMap[request.intervalMinutes]}&from=${from.unix()}&to=${to.unix()}&token=${env.FINNHUB_API_KEY}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return [];

    const payload = (await response.json()) as {
      c?: number[];
      h?: number[];
      l?: number[];
      o?: number[];
      t?: number[];
      v?: number[];
      s?: string;
    };

    if (payload.s !== "ok" || !payload.t || !payload.c || !payload.o || !payload.h || !payload.l || !payload.v) {
      return [];
    }

    return payload.t.map((ts, idx) => ({
      symbol: request.symbol,
      timestamp: dayjs.unix(ts).toISOString(),
      open: Number(payload.o?.[idx] ?? 0),
      high: Number(payload.h?.[idx] ?? 0),
      low: Number(payload.l?.[idx] ?? 0),
      close: Number(payload.c?.[idx] ?? 0),
      volume: Number(payload.v?.[idx] ?? 0),
    }));
  }

  async getHistoricalBars(request: HistoricalBarsRequest): Promise<OhlcvBar[]> {
    if (!env.FINNHUB_API_KEY) return [];

    const from = dayjs(request.from).unix();
    const to = dayjs(request.to).unix();

    const url = `https://finnhub.io/api/v1/stock/candle?symbol=${mapSymbol(request.symbol)}&resolution=${request.resolution}&from=${from}&to=${to}&token=${env.FINNHUB_API_KEY}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return [];

    const payload = (await response.json()) as {
      c?: number[];
      h?: number[];
      l?: number[];
      o?: number[];
      t?: number[];
      v?: number[];
      s?: string;
    };

    if (payload.s !== "ok" || !payload.t || !payload.c || !payload.o || !payload.h || !payload.l || !payload.v) {
      return [];
    }

    return payload.t.map((ts, idx) => ({
      symbol: request.symbol,
      timestamp: dayjs.unix(ts).toISOString(),
      open: Number(payload.o?.[idx] ?? 0),
      high: Number(payload.h?.[idx] ?? 0),
      low: Number(payload.l?.[idx] ?? 0),
      close: Number(payload.c?.[idx] ?? 0),
      volume: Number(payload.v?.[idx] ?? 0),
    }));
  }

  async getCorporateActions(symbol: string, from: string, to: string): Promise<CorporateAction[]> {
    if (!env.FINNHUB_API_KEY) return [];

    const url = `https://finnhub.io/api/v1/stock/split?symbol=${mapSymbol(symbol)}&from=${from}&to=${to}&token=${env.FINNHUB_API_KEY}`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return [];

    const payload = (await response.json()) as Array<{ date?: string; fromFactor?: number; toFactor?: number }>;
    return payload.map((row) => ({
      symbol,
      type: "split",
      exDate: row.date ?? dayjs().format("YYYY-MM-DD"),
      ratio: row.fromFactor && row.toFactor ? `${row.fromFactor}:${row.toFactor}` : undefined,
    }));
  }

  async getEarningsCalendar(from: string, to: string, symbols?: string[]): Promise<EarningsEvent[]> {
    if (!env.FINNHUB_API_KEY) return [];

    const symbol = symbols?.[0] ?? "";
    const symbolQuery = symbol ? `&symbol=${mapSymbol(symbol)}` : "";
    const url = `https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}${symbolQuery}&token=${env.FINNHUB_API_KEY}`;

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return [];

    const payload = (await response.json()) as {
      earningsCalendar?: Array<{
        symbol?: string;
        date?: string;
        epsActual?: number;
        epsEstimate?: number;
        revenueActual?: number;
        revenueEstimate?: number;
      }>;
    };

    return (payload.earningsCalendar ?? []).map((row) => ({
      symbol: row.symbol ?? symbol,
      date: row.date ?? dayjs().format("YYYY-MM-DD"),
      epsActual: row.epsActual,
      epsEstimate: row.epsEstimate,
      revenueActual: row.revenueActual,
      revenueEstimate: row.revenueEstimate,
    }));
  }
}
