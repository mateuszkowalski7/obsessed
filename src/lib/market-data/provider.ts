import dayjs from "dayjs";
import { getMarketDataProvider } from "@/lib/market-data/provider-registry";
import type {
  MarketDataIssue,
  MarketDataSnapshot,
  MarketNewsItem,
  MarketDataTimeframe,
  MacroEvent,
  MarketQuote,
  MarketQuoteDataset,
} from "@/lib/market-data/types";

export type {
  MarketDataIssue,
  MarketDataSnapshot,
  MarketNewsItem,
  MacroEvent,
  MarketQuote,
  MarketQuoteDataset,
};

const WATCHLIST = ["NVDA", "MSFT", "SPY", "QQQ"];

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

declare global {
  var __marketDataCache:
    | {
        snapshotByTimeframe?: Partial<Record<MarketDataTimeframe, CacheEntry<MarketDataSnapshot>>>;
        news?: CacheEntry<MarketNewsItem[]>;
        macro?: CacheEntry<MacroEvent[]>;
      }
    | undefined;
}

function cacheStore() {
  if (!global.__marketDataCache) {
    global.__marketDataCache = {};
  }
  return global.__marketDataCache;
}

function getCached<T>(entry: CacheEntry<T> | undefined): T | null {
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return entry.value;
}

function setCachedSnapshot(value: MarketDataSnapshot, ttlMs: number) {
  const store = cacheStore();
  if (!store.snapshotByTimeframe) {
    store.snapshotByTimeframe = {};
  }
  store.snapshotByTimeframe[value.requestedTimeframe] = {
    value,
    expiresAt: Date.now() + ttlMs,
  };
}

function setCachedNews(value: MarketNewsItem[], ttlMs: number) {
  cacheStore().news = {
    value,
    expiresAt: Date.now() + ttlMs,
  };
}

function setCachedMacro(value: MacroEvent[], ttlMs: number) {
  cacheStore().macro = {
    value,
    expiresAt: Date.now() + ttlMs,
  };
}

function toIssue(dataset: MarketQuoteDataset): MarketDataIssue[] {
  const out: MarketDataIssue[] = [];
  if (dataset.quality.status === "missing") {
    out.push({
      symbol: dataset.quote.symbol,
      code: "missing_quote",
      severity: "high",
      message: "Missing quote payload from provider.",
    });
  }
  if (dataset.quality.status === "stale") {
    out.push({
      symbol: dataset.quote.symbol,
      code: "stale_quote",
      severity: "high",
      message: `Stale quote payload (${dataset.quality.freshness_seconds}s).`,
    });
  }
  if (dataset.quality.status === "market_closed") {
    out.push({
      symbol: dataset.quote.symbol,
      code: "stale_quote",
      severity: "medium",
      message: "Market is closed for intraday-driven signal generation.",
    });
  }
  if (dataset.quality.status === "conflicting") {
    out.push({
      symbol: dataset.quote.symbol,
      code: "source_conflict",
      severity: "high",
      message: "Conflicting or incomplete fields in provider payload.",
    });
  }
  if (dataset.quality.missing_fields.includes("volume")) {
    out.push({
      symbol: dataset.quote.symbol,
      code: "missing_volume",
      severity: "medium",
      message: "Missing volume field.",
    });
  }
  return out;
}

function snapshotScore(datasets: MarketQuoteDataset[]) {
  if (datasets.length === 0) return 0;
  const value =
    datasets.reduce((acc, row) => acc + row.quality.quality_score, 0) /
    datasets.length;
  return Number(value.toFixed(2));
}

export async function getMarketDataSnapshot(
  requestedTimeframe: MarketDataTimeframe = "daily",
): Promise<MarketDataSnapshot> {
  const cached = getCached(cacheStore().snapshotByTimeframe?.[requestedTimeframe]);
  if (cached) return cached;

  const provider = getMarketDataProvider();
  const datasets = await provider.getQuotes(WATCHLIST, { requestedTimeframe });
  const issues = datasets.flatMap((row) => toIssue(row));
  const synthetic = provider.id === "demo";

  if (synthetic) {
    issues.push({
      code: "synthetic_data",
      severity: "high",
      message: "Demo provider active. Recommendation generation is blocked.",
    });
  }

  const snapshot: MarketDataSnapshot = {
    asOf: dayjs().toISOString(),
    providerMode: provider.id,
    synthetic,
    qualityScore: snapshotScore(datasets),
    requestedTimeframe,
    quotes: datasets.map((row) => row.quote).filter((row) => row.price > 0),
    datasets,
    issues,
    canGenerateRecommendation: !synthetic && datasets.every((row) => row.quality.can_generate_recommendation),
    canGenerateAnalysis: !synthetic && datasets.every((row) => row.quality.can_generate_analysis),
    canGenerateImmediateTradeSignal:
      !synthetic && datasets.every((row) => row.quality.can_generate_immediate_trade_signal),
  };

  setCachedSnapshot(snapshot, 30_000);
  return snapshot;
}

export async function getMarketQuotes(
  requestedTimeframe: MarketDataTimeframe = "daily",
): Promise<MarketQuote[]> {
  const snapshot = await getMarketDataSnapshot(requestedTimeframe);
  return snapshot.quotes;
}

export async function getMacroCalendar(): Promise<MacroEvent[]> {
  const cached = getCached(cacheStore().macro);
  if (cached) return cached;

  const today = dayjs();
  const events: MacroEvent[] = [
    { time: today.hour(8).minute(0).format("HH:mm"), title: "CPI (EU)", impact: "High", region: "EU" },
    { time: today.hour(14).minute(30).format("HH:mm"), title: "Initial Jobless Claims", impact: "Medium", region: "US" },
    { time: today.hour(20).minute(0).format("HH:mm"), title: "FOMC Minutes", impact: "High", region: "US" },
  ];

  setCachedMacro(events, 120_000);
  return events;
}

export async function getMarketNews(): Promise<MarketNewsItem[]> {
  const cached = getCached(cacheStore().news);
  if (cached) return cached;

  const news = [
    { headline: "Mega-cap tech sees inflow acceleration into growth ETFs", source: "Desk", sentiment: 0.61 },
    { headline: "Options-implied volatility rises ahead of macro prints", source: "Desk", sentiment: -0.21 },
    { headline: "US real yields stabilize after central bank commentary", source: "Desk", sentiment: 0.18 },
  ];

  setCachedNews(news, 60_000);
  return news;
}

export async function getMarketUniverse() {
  return getMarketQuotes();
}
