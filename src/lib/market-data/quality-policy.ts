import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type {
  InstrumentType,
  MarketDataDiagnostics,
  MarketDataStatus,
  MarketDataTimeframe,
} from "@/lib/market-data/types";
import type { ExchangeSessionSnapshot } from "@/lib/market-data/exchange-calendar";

dayjs.extend(utc);
dayjs.extend(timezone);

export interface MarketQualityPolicyInput {
  requestedTimeframe: MarketDataTimeframe;
  instrumentType: InstrumentType;
  exchangeTimezone: string;
  session: ExchangeSessionSnapshot;
  sourceTimestamp?: string;
  hasPrice: boolean;
  hasConflicts: boolean;
}

export interface MarketQualityPolicyResult {
  status: MarketDataStatus;
  dataAgeSeconds: number;
  allowedAgeSeconds: number;
  canGenerateAnalysis: boolean;
  canGenerateImmediateTradeSignal: boolean;
  diagnostics: MarketDataDiagnostics;
}

function openSessionAgeBudgetSeconds(timeframe: MarketDataTimeframe, instrumentType: InstrumentType) {
  const baseline =
    timeframe === "intraday"
      ? 180
      : timeframe === "4h"
        ? 900
        : timeframe === "daily"
          ? 1800
          : 3600;

  if (instrumentType === "crypto" || instrumentType === "fx") {
    return Math.max(120, Math.round(baseline * 0.75));
  }
  return baseline;
}

function closedSessionCarryBudgetSeconds(timeframe: MarketDataTimeframe) {
  if (timeframe === "intraday" || timeframe === "4h") return 0;
  return 96 * 60 * 60;
}

export function evaluateMarketDataQuality(input: MarketQualityPolicyInput): MarketQualityPolicyResult {
  const nowUtc = dayjs(input.session.nowUtc);
  const sourceTs = input.sourceTimestamp ? dayjs(input.sourceTimestamp) : null;

  const sourceTimestampUtc = sourceTs?.utc().format("YYYY-MM-DDTHH:mm:ss[Z]");
  const sourceTimestampExchange = sourceTs?.tz(input.exchangeTimezone).format("YYYY-MM-DDTHH:mm:ssZ");
  const sourceTimestampWarsaw = sourceTs?.tz("Europe/Warsaw").format("YYYY-MM-DDTHH:mm:ssZ");

  const dataAgeSeconds = sourceTs ? Math.max(0, nowUtc.diff(sourceTs, "second")) : 99_999;

  const openAgeBudget = openSessionAgeBudgetSeconds(input.requestedTimeframe, input.instrumentType);
  const closedCarryBudget = closedSessionCarryBudgetSeconds(input.requestedTimeframe);
  const allowedAgeSeconds = input.session.marketOpen ? openAgeBudget : closedCarryBudget;

  let status: MarketDataStatus = "fresh";
  let canGenerateAnalysis = true;
  let canGenerateImmediateTradeSignal = input.session.sessionType === "regular";

  if (!input.hasPrice || !sourceTs) {
    status = "missing";
    canGenerateAnalysis = false;
    canGenerateImmediateTradeSignal = false;
  } else if (input.hasConflicts) {
    status = "conflicting";
    canGenerateAnalysis = false;
    canGenerateImmediateTradeSignal = false;
  } else if (input.session.marketOpen) {
    if (dataAgeSeconds <= openAgeBudget) {
      status = "fresh";
      canGenerateAnalysis = true;
      canGenerateImmediateTradeSignal = true;
    } else if (
      (input.requestedTimeframe === "daily" || input.requestedTimeframe === "swing") &&
      dataAgeSeconds <= openAgeBudget * 4
    ) {
      status = "delayed";
      canGenerateAnalysis = true;
      canGenerateImmediateTradeSignal = false;
    } else {
      status = "stale";
      canGenerateAnalysis = false;
      canGenerateImmediateTradeSignal = false;
    }
  } else {
    if (input.requestedTimeframe === "intraday" || input.requestedTimeframe === "4h") {
      status = "market_closed";
      canGenerateAnalysis = false;
      canGenerateImmediateTradeSignal = false;
    } else if (dataAgeSeconds <= closedCarryBudget) {
      status = "last_valid_close";
      canGenerateAnalysis = true;
      canGenerateImmediateTradeSignal = false;
    } else {
      status = "stale";
      canGenerateAnalysis = false;
      canGenerateImmediateTradeSignal = false;
    }
  }

  const diagnostics: MarketDataDiagnostics = {
    market_open: input.session.marketOpen,
    session_type: input.session.sessionType,
    exchange_timezone: input.exchangeTimezone,
    source_timestamp_utc: sourceTimestampUtc,
    source_timestamp_exchange: sourceTimestampExchange,
    source_timestamp_warsaw: sourceTimestampWarsaw,
    data_age_seconds: dataAgeSeconds,
    allowed_age_seconds: allowedAgeSeconds,
    requested_timeframe: input.requestedTimeframe,
    final_quality_status: status,
    can_generate_analysis: canGenerateAnalysis,
    can_generate_immediate_trade_signal: canGenerateImmediateTradeSignal,
  };

  return {
    status,
    dataAgeSeconds,
    allowedAgeSeconds,
    canGenerateAnalysis,
    canGenerateImmediateTradeSignal,
    diagnostics,
  };
}
