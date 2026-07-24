import dayjs from "dayjs";
import type {
  CorporateAction,
  EarningsEvent,
  HistoricalBarsRequest,
  IntradayBarsRequest,
  MarketDataTimeframe,
  MarketQuoteDataset,
  OhlcvBar,
} from "@/lib/market-data/types";
import type { MarketDataProvider, QuoteRequestOptions } from "@/lib/market-data/providers/provider.interface";

const DEMO_QUOTES = [
  { symbol: "NVDA", name: "NVIDIA", price: 182.3, changePct: 2.4, volume: 42300123, volatility: 0.26 },
  { symbol: "MSFT", name: "Microsoft", price: 428.2, changePct: 1.1, volume: 21104211, volatility: 0.18 },
  { symbol: "SPY", name: "S&P 500 ETF", price: 562.1, changePct: 0.4, volume: 51230123, volatility: 0.14 },
  { symbol: "QQQ", name: "NASDAQ 100 ETF", price: 491.6, changePct: 0.9, volume: 34100211, volatility: 0.19 },
] as const;

export class DemoMarketDataProvider implements MarketDataProvider {
  id = "demo" as const;

  async getQuotes(symbols: string[], options?: QuoteRequestOptions): Promise<MarketQuoteDataset[]> {
    const now = dayjs().toISOString();
    const requestedTimeframe: MarketDataTimeframe = options?.requestedTimeframe ?? "daily";
    return symbols.map((symbol) => {
      const found = DEMO_QUOTES.find((row) => row.symbol === symbol);
      return {
        quote: found
          ? { ...found }
          : {
              symbol,
              name: symbol,
              price: 0,
              changePct: 0,
              volume: 0,
              volatility: 0.2,
            },
        quality: {
          provider: this.id,
          fetched_at: now,
          source_timestamp: now,
          freshness_seconds: 0,
          requested_timeframe: requestedTimeframe,
          instrument_type: symbol === "SPY" || symbol === "QQQ" ? "etf" : "equity",
          exchange_timezone: "America/New_York",
          quality_score: 15,
          status: "conflicting",
          missing_fields: found ? [] : ["price", "volume"],
          can_generate_recommendation: false,
          can_generate_analysis: false,
          can_generate_immediate_trade_signal: false,
          diagnostics: {
            market_open: false,
            session_type: "closed",
            exchange_timezone: "America/New_York",
            source_timestamp_utc: now,
            source_timestamp_exchange: now,
            source_timestamp_warsaw: now,
            data_age_seconds: 0,
            allowed_age_seconds: 0,
            requested_timeframe: requestedTimeframe,
            final_quality_status: "conflicting",
            can_generate_analysis: false,
            can_generate_immediate_trade_signal: false,
          },
        },
      };
    });
  }

  async getIntradayBars(request: IntradayBarsRequest): Promise<OhlcvBar[]> {
    const now = dayjs();
    return Array.from({ length: Math.min(60, request.limit) }).map((_, idx) => ({
      symbol: request.symbol,
      timestamp: now.subtract(idx * request.intervalMinutes, "minute").toISOString(),
      open: 100,
      high: 101,
      low: 99,
      close: 100,
      volume: 0,
    }));
  }

  async getHistoricalBars(request: HistoricalBarsRequest): Promise<OhlcvBar[]> {
    return [
      {
        symbol: request.symbol,
        timestamp: dayjs(request.to).toISOString(),
        open: 100,
        high: 101,
        low: 99,
        close: 100,
        volume: 0,
      },
    ];
  }

  async getCorporateActions(symbol: string, from: string, to: string): Promise<CorporateAction[]> {
    void from;
    void to;
    return [
      {
        symbol,
        type: "other",
        exDate: dayjs().toISOString(),
      },
    ];
  }

  async getEarningsCalendar(from: string, to: string, symbols?: string[]): Promise<EarningsEvent[]> {
    void from;
    void to;
    return (symbols ?? []).map((symbol) => ({
      symbol,
      date: dayjs().add(7, "day").format("YYYY-MM-DD"),
    }));
  }
}
