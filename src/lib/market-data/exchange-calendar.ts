import dayjs from "dayjs";
import Holidays from "date-holidays";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { SessionType } from "@/lib/market-data/types";

dayjs.extend(utc);
dayjs.extend(timezone);

export interface ExchangeSessionSnapshot {
  marketOpen: boolean;
  sessionType: SessionType;
  exchangeTimezone: string;
  nowUtc: string;
  nowExchange: string;
  nowWarsaw: string;
  isTradingDay: boolean;
  holidayName?: string;
}

export interface ExchangeCalendar {
  getSessionSnapshot(input?: { nowIso?: string; symbol?: string }): ExchangeSessionSnapshot;
}

const EXCHANGE_TIMEZONE = "America/New_York";
const WARSAW_TIMEZONE = "Europe/Warsaw";
const PREMARKET_START_MINUTES = 4 * 60;
const REGULAR_START_MINUTES = 9 * 60 + 30;
const REGULAR_END_MINUTES = 16 * 60;
const AFTER_HOURS_END_MINUTES = 20 * 60;

export class UsEquityExchangeCalendar implements ExchangeCalendar {
  private readonly holidays = new Holidays("US");

  getSessionSnapshot(input?: { nowIso?: string; symbol?: string }): ExchangeSessionSnapshot {
    void input?.symbol;

    const nowUtc = input?.nowIso ? dayjs(input.nowIso).utc() : dayjs.utc();
    const exchangeNow = nowUtc.tz(EXCHANGE_TIMEZONE);
    const warsawNow = nowUtc.tz(WARSAW_TIMEZONE);

    const weekday = exchangeNow.day();
    const isWeekend = weekday === 0 || weekday === 6;
    const holidayInfo = this.holidays.isHoliday(exchangeNow.toDate());
    let holidayName: string | undefined;
    if (Array.isArray(holidayInfo)) {
      holidayName = holidayInfo[0]?.name;
    } else if (holidayInfo && typeof holidayInfo === "object" && "name" in holidayInfo) {
      holidayName = (holidayInfo as { name?: string }).name;
    }

    const isHoliday = Boolean(holidayInfo);
    const isTradingDay = !isWeekend && !isHoliday;

    const minutes = exchangeNow.hour() * 60 + exchangeNow.minute();
    let sessionType: SessionType = "closed";

    if (isWeekend) {
      sessionType = "weekend";
    } else if (isHoliday) {
      sessionType = "holiday";
    } else if (minutes >= REGULAR_START_MINUTES && minutes < REGULAR_END_MINUTES) {
      sessionType = "regular";
    } else if (minutes >= PREMARKET_START_MINUTES && minutes < REGULAR_START_MINUTES) {
      sessionType = "pre_market";
    } else if (minutes >= REGULAR_END_MINUTES && minutes < AFTER_HOURS_END_MINUTES) {
      sessionType = "after_hours";
    }

    return {
      marketOpen: sessionType === "regular",
      sessionType,
      exchangeTimezone: EXCHANGE_TIMEZONE,
      nowUtc: nowUtc.toISOString(),
      nowExchange: exchangeNow.toISOString(),
      nowWarsaw: warsawNow.toISOString(),
      isTradingDay,
      holidayName,
    };
  }
}

let singleton: ExchangeCalendar | null = null;

export function getExchangeCalendar() {
  if (!singleton) {
    singleton = new UsEquityExchangeCalendar();
  }
  return singleton;
}
