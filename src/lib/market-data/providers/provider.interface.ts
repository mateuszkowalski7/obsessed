import type {
  CorporateAction,
  EarningsEvent,
  HistoricalBarsRequest,
  IntradayBarsRequest,
  MarketDataTimeframe,
  MarketQuoteDataset,
  OhlcvBar,
} from "@/lib/market-data/types";

export interface QuoteRequestOptions {
  requestedTimeframe?: MarketDataTimeframe;
  nowIso?: string;
}

export interface MarketDataProvider {
  id: "finnhub" | "demo";
  getQuotes(symbols: string[], options?: QuoteRequestOptions): Promise<MarketQuoteDataset[]>;
  getIntradayBars(request: IntradayBarsRequest): Promise<OhlcvBar[]>;
  getHistoricalBars(request: HistoricalBarsRequest): Promise<OhlcvBar[]>;
  getCorporateActions(symbol: string, from: string, to: string): Promise<CorporateAction[]>;
  getEarningsCalendar(from: string, to: string, symbols?: string[]): Promise<EarningsEvent[]>;
}
