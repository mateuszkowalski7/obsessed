import assert from "node:assert/strict";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { evaluateMarketDataQuality } from "@/lib/market-data/quality-policy";
import type { ExchangeSessionSnapshot } from "@/lib/market-data/exchange-calendar";

dayjs.extend(utc);
dayjs.extend(timezone);

function run() {
  const exchangeTimezone = "America/New_York";

  // Regression: DST summer offset should be -04:00 in exchange timezone.
  const summerSession: ExchangeSessionSnapshot = {
    marketOpen: false,
    sessionType: "after_hours",
    exchangeTimezone,
    nowUtc: "2026-07-24T00:00:00Z",
    nowExchange: "2026-07-23T20:00:00-04:00",
    nowWarsaw: "2026-07-24T02:00:00+02:00",
    isTradingDay: true,
  };

  const summer = evaluateMarketDataQuality({
    requestedTimeframe: "daily",
    instrumentType: "etf",
    exchangeTimezone,
    session: summerSession,
    sourceTimestamp: "2026-07-23T20:00:00Z",
    hasPrice: true,
    hasConflicts: false,
  });

  assert.equal(summer.status, "last_valid_close");
  assert.equal(summer.canGenerateAnalysis, true);
  assert.equal(summer.canGenerateImmediateTradeSignal, false);
  assert.match(summer.diagnostics.source_timestamp_exchange ?? "", /-04:00$/);

  // Regression: DST winter offset should be -05:00 in exchange timezone.
  const winterSession: ExchangeSessionSnapshot = {
    marketOpen: false,
    sessionType: "after_hours",
    exchangeTimezone,
    nowUtc: "2026-12-08T00:00:00Z",
    nowExchange: "2026-12-07T19:00:00-05:00",
    nowWarsaw: "2026-12-08T01:00:00+01:00",
    isTradingDay: true,
  };

  const winter = evaluateMarketDataQuality({
    requestedTimeframe: "daily",
    instrumentType: "etf",
    exchangeTimezone,
    session: winterSession,
    sourceTimestamp: "2026-12-07T21:00:00Z",
    hasPrice: true,
    hasConflicts: false,
  });

  assert.equal(winter.status, "last_valid_close");
  assert.match(winter.diagnostics.source_timestamp_exchange ?? "", /-05:00$/);

  // Regression: shortened session close behavior must still block intraday immediate entry.
  const shortenedSessionClosed: ExchangeSessionSnapshot = {
    marketOpen: false,
    sessionType: "after_hours",
    exchangeTimezone,
    nowUtc: "2026-11-27T19:30:00Z",
    nowExchange: "2026-11-27T14:30:00-05:00",
    nowWarsaw: "2026-11-27T20:30:00+01:00",
    isTradingDay: true,
  };

  const shortenedIntraday = evaluateMarketDataQuality({
    requestedTimeframe: "intraday",
    instrumentType: "etf",
    exchangeTimezone,
    session: shortenedSessionClosed,
    sourceTimestamp: dayjs("2026-11-27T18:00:00Z").toISOString(),
    hasPrice: true,
    hasConflicts: false,
  });

  assert.equal(shortenedIntraday.status, "market_closed");
  assert.equal(shortenedIntraday.canGenerateAnalysis, false);
  assert.equal(shortenedIntraday.canGenerateImmediateTradeSignal, false);

  console.log("market-hours regression tests passed");
}

run();
