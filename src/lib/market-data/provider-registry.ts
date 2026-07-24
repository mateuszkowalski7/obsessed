import { env, isDemoDataAllowed } from "@/lib/env";
import { DemoMarketDataProvider } from "@/lib/market-data/providers/demo-provider";
import { FinnhubMarketDataProvider } from "@/lib/market-data/providers/finnhub-provider";
import type { MarketDataProvider } from "@/lib/market-data/providers/provider.interface";

const demo = new DemoMarketDataProvider();
const finnhub = new FinnhubMarketDataProvider();

export function getMarketDataProvider(): MarketDataProvider {
  if (env.MARKETDATA_PROVIDER === "demo") {
    if (!isDemoDataAllowed()) {
      console.warn("[market-data] Demo provider requested but disabled outside developer mode. Falling back to Finnhub provider.");
      return finnhub;
    }
    console.warn("[market-data] Demo provider active. Outputs are synthetic and recommendation gate will block TRADE actions.");
    return demo;
  }

  // Single real-provider mode for this phase: Finnhub.
  return finnhub;
}
