import type { WatchlistSummary } from "@/types/domain";
import type { MarketQuote } from "@/lib/market-data/provider";

declare global {
  var __watchlistPrevious: Record<string, { rating: number; edge: number; risk: number; sentiment: number }> | undefined;
}

function previousMap() {
  if (!global.__watchlistPrevious) {
    global.__watchlistPrevious = {};
  }
  return global.__watchlistPrevious;
}

export function buildWatchlistSummary(input: {
  scannedUniverse: MarketQuote[];
  qualified: Array<{
    symbol: string;
    name: string;
    rating: number;
    edge: number;
    risk: number;
    sentiment: number;
    promotionReason: string;
  }>;
}): WatchlistSummary {
  const prev = previousMap();

  const items = input.qualified.map((item) => {
    const old = prev[item.symbol] ?? {
      rating: Math.max(0, item.rating - 3),
      edge: Math.max(0, item.edge - 4),
      risk: Math.min(100, item.risk + 2),
      sentiment: item.sentiment - 3,
    };

    prev[item.symbol] = {
      rating: item.rating,
      edge: item.edge,
      risk: item.risk,
      sentiment: item.sentiment,
    };

    return {
      symbol: item.symbol,
      name: item.name,
      ratingNow: item.rating,
      ratingPrev: old.rating,
      edgeNow: item.edge,
      edgePrev: old.edge,
      riskNow: item.risk,
      riskPrev: old.risk,
      sentimentNow: item.sentiment,
      sentimentPrev: old.sentiment,
      promotionReason: item.promotionReason,
    };
  });

  return {
    scanned: input.scannedUniverse.length,
    qualified: items.length,
    items,
  };
}
