export type MarketDataStatus =
  | "fresh"
  | "delayed"
  | "last_valid_close"
  | "market_closed"
  | "stale"
  | "missing"
  | "conflicting";

export type MarketDataTimeframe = "intraday" | "4h" | "daily" | "swing";

export type SessionType =
  | "regular"
  | "pre_market"
  | "after_hours"
  | "closed"
  | "holiday"
  | "weekend"
  | "unknown";

export type InstrumentType = "equity" | "etf" | "index" | "crypto" | "fx" | "other";

export interface MarketDataDiagnostics {
  market_open: boolean;
  session_type: SessionType;
  exchange_timezone: string;
  source_timestamp_utc?: string;
  source_timestamp_exchange?: string;
  source_timestamp_warsaw?: string;
  data_age_seconds: number;
  allowed_age_seconds: number;
  requested_timeframe: MarketDataTimeframe;
  final_quality_status: MarketDataStatus;
  can_generate_analysis: boolean;
  can_generate_immediate_trade_signal: boolean;
}

export interface MarketDataQualityMeta {
  provider: string;
  fetched_at: string;
  source_timestamp?: string;
  freshness_seconds: number;
  requested_timeframe: MarketDataTimeframe;
  instrument_type: InstrumentType;
  exchange_timezone: string;
  quality_score: number;
  status: MarketDataStatus;
  missing_fields: string[];
  can_generate_recommendation: boolean;
  can_generate_analysis: boolean;
  can_generate_immediate_trade_signal: boolean;
  diagnostics: MarketDataDiagnostics;
  error_code?:
    | "api_key_missing"
    | "invalid_api_key"
    | "rate_limit_exceeded"
    | "timeout"
    | "no_data"
    | "symbol_unsupported"
    | "stale_data"
    | "provider_error";
  error_reason?: string;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  price: number;
  changePct: number;
  volume: number;
  volatility: number;
}

export interface OhlcvBar {
  symbol: string;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IntradayBarsRequest {
  symbol: string;
  intervalMinutes: 1 | 5 | 15 | 30 | 60;
  limit: number;
}

export interface HistoricalBarsRequest {
  symbol: string;
  from: string;
  to: string;
  resolution: "D" | "W" | "M";
}

export interface CorporateAction {
  symbol: string;
  type: "split" | "dividend" | "other";
  exDate: string;
  value?: number;
  ratio?: string;
}

export interface EarningsEvent {
  symbol: string;
  date: string;
  epsActual?: number;
  epsEstimate?: number;
  revenueActual?: number;
  revenueEstimate?: number;
}

export interface MarketQuoteDataset {
  quote: MarketQuote;
  quality: MarketDataQualityMeta;
}

export interface MarketDataIssue {
  symbol?: string;
  code:
    | "missing_quote"
    | "stale_quote"
    | "source_conflict"
    | "missing_volume"
    | "synthetic_data"
    | "provider_error";
  severity: "low" | "medium" | "high";
  message: string;
}

export interface MarketDataSnapshot {
  asOf: string;
  providerMode: "finnhub" | "demo";
  synthetic: boolean;
  qualityScore: number;
  requestedTimeframe: MarketDataTimeframe;
  quotes: MarketQuote[];
  datasets: MarketQuoteDataset[];
  issues: MarketDataIssue[];
  canGenerateRecommendation: boolean;
  canGenerateAnalysis: boolean;
  canGenerateImmediateTradeSignal: boolean;
}

export interface MacroEvent {
  time: string;
  title: string;
  impact: "Low" | "Medium" | "High";
  region: string;
}

export interface MarketNewsItem {
  headline: string;
  source: string;
  sentiment: number;
}
