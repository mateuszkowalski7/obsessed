import { loadEnvConfig } from "@next/env";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getCalibrationPoints,
  getLatestValidMarketSnapshot,
  getPortfolioRiskSnapshots,
  getRecommendationHistory,
  writeMarketDataSnapshots,
  writePendingCalibrationPoints,
  writePortfolioRiskSnapshot,
  writeRecommendationHistory,
} from "../src/lib/store/supabase-persistence";

type CookieRecord = {
  name: string;
  value: string;
};

class CookieJar {
  private items = new Map<string, string>();

  getAll(): CookieRecord[] {
    return Array.from(this.items.entries()).map(([name, value]) => ({ name, value }));
  }

  setAll(cookies: Array<{ name: string; value: string }>) {
    for (const cookie of cookies) {
      this.items.set(cookie.name, cookie.value);
    }
  }

  headerValue(): string {
    return this.getAll()
      .map((cookie) => `${encodeURIComponent(cookie.name)}=${encodeURIComponent(cookie.value)}`)
      .join("; ");
  }
}

type AuthContext = {
  email: string;
  userId: string;
  supabase: SupabaseClient;
  cookieJar: CookieJar;
};

type HttpResult = {
  status: number;
  json: unknown;
};

function getEnv(name: string): string | null {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
}

function requireEnv(name: string): string {
  const value = getEnv(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getAdminEmail() {
  return (getEnv("SUPABASE_ADMIN_EMAIL") ?? "mateusz.akc@gmail.com").toLowerCase();
}

function buildCredentials() {
  return {
    email: getAdminEmail(),
    password: requireEnv("SUPABASE_ADMIN_PASSWORD"),
  };
}

async function authAdmin(): Promise<AuthContext> {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey =
    getEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ?? requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  const cookieJar = new CookieJar();
  const supabase = createBrowserClient(url, publishableKey, {
    isSingleton: false,
    cookies: {
      getAll: () => cookieJar.getAll(),
      setAll: (cookies) => cookieJar.setAll(cookies),
    },
  });

  const { email, password } = buildCredentials();
  const signIn = await supabase.auth.signInWithPassword({ email, password });

  if (signIn.error) {
    throw new Error(`Admin sign-in failed: ${signIn.error.message}`);
  }

  const userResp = await supabase.auth.getUser();
  if (userResp.error || !userResp.data.user) {
    throw new Error(`Admin session missing after auth: ${userResp.error?.message ?? "unknown error"}`);
  }

  const sessionEmail = userResp.data.user.email?.toLowerCase() ?? "";
  if (sessionEmail !== email) {
    throw new Error(`Authenticated user email mismatch. Expected ${email}, got ${sessionEmail || "<empty>"}.`);
  }

  return {
    email,
    userId: userResp.data.user.id,
    supabase,
    cookieJar,
  };
}

function buildFixtures(nowIso: string) {
  const recommendation = {
    symbol: "SPY",
    direction: "LONG",
    action: "BUY",
    score: 88,
    edgeScore: { score: 0.7231 },
    successProbabilityPct: 67.5,
    horizon: "1-2 weeks",
    regime: "risk_on",
    analysisQuality: { score: 0.92 },
    expectedValue: {
      expected_return_pct: 4.2,
      expected_value_usd: 420,
    },
    stopLoss: 510,
    takeProfit: 548,
    entryPrice: 522,
  };

  const marketSnapshot = {
    asOf: nowIso,
    requestedTimeframe: "swing",
    canGenerateRecommendation: true,
    canGenerateAnalysis: true,
    canGenerateImmediateTradeSignal: true,
    issues: [],
    datasets: [
      {
        quote: {
          symbol: "SPY",
          price: 523.42,
          timestamp: nowIso,
        },
        quality: {
          instrument_type: "etf",
          provider: "integration_test",
          requested_timeframe: "swing",
          source_timestamp: nowIso,
          fetched_at: nowIso,
          freshness_seconds: 30,
          quality_score: 97,
          status: "fresh",
          can_generate_analysis: true,
          can_generate_immediate_trade_signal: true,
          can_generate_recommendation: true,
          exchange_timezone: "America/New_York",
          missing_fields: [],
          error_code: null,
          error_reason: null,
          diagnostics: {
            market_open: true,
            session_type: "regular",
            data_age_seconds: 30,
            allowed_age_seconds: 900,
            source_timestamp_utc: nowIso,
            source_timestamp_exchange: nowIso,
            source_timestamp_warsaw: nowIso,
          },
        },
      },
    ],
  };

  const analysisOutput = {
    asOf: nowIso,
    opportunities: [recommendation],
    rejected: [],
    noTradeMessage: null,
  };

  const run = {
    marketSnapshot,
    audit: {
      model: "gpt-5.3-codex",
      factorsVersion: "integration-test",
    },
  };

  const portfolio = {
    equity: 100000,
    cash: 40000,
    pnl: 1800,
    roiPct: 1.8,
    maxDrawdownPct: -4.6,
    positions: [
      {
        symbol: "SPY",
        quantity: 100,
        marketPrice: 523.42,
      },
    ],
    equityCurve: [
      { value: 99500 },
      { value: 100000 },
    ],
    trades: [],
  };

  return {
    recommendation,
    marketSnapshot,
    analysisOutput,
    run,
    portfolio,
  };
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function fetchJson(url: string, cookieHeader: string): Promise<HttpResult> {
  const response = await fetch(url, {
    headers: {
      Cookie: cookieHeader,
    },
  });
  const json = await response.json();
  return { status: response.status, json };
}

function readSource(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const maybeSource = (result as Record<string, unknown>).source;
  return typeof maybeSource === "string" ? maybeSource : null;
}

function readRowsCount(result: unknown): number {
  if (!result || typeof result !== "object") return 0;
  const maybeRows = (result as Record<string, unknown>).rows;
  if (Array.isArray(maybeRows)) return maybeRows.length;
  return 0;
}

async function countMarketSnapshots(supabase: SupabaseClient, userId: string) {
  const { count, error } = await supabase
    .from("market_data_snapshots")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Unable to count market_data_snapshots: ${error.message}`);
  }

  return count ?? 0;
}

async function runSeed(admin: AuthContext) {
  const nowIso = new Date().toISOString();
  const fixtures = buildFixtures(nowIso);

  const marketWrite = await writeMarketDataSnapshots({
    userId: admin.userId,
    supabase: admin.supabase,
    snapshot: fixtures.marketSnapshot as never,
  });

  const historyWrite = await writeRecommendationHistory({
    userId: admin.userId,
    supabase: admin.supabase,
    output: fixtures.analysisOutput as never,
    run: fixtures.run as never,
    insertedBySymbol: {},
  });

  const calibrationWrite = await writePendingCalibrationPoints({
    userId: admin.userId,
    supabase: admin.supabase,
    recommendations: fixtures.analysisOutput.opportunities as never,
    recommendationIds: {},
    modelVersion: "gpt-5.3-codex",
    strategyVersion: "integration-test",
    predictionTimestamp: nowIso,
  });

  const riskWrite = await writePortfolioRiskSnapshot({
    userId: admin.userId,
    supabase: admin.supabase,
    portfolio: fixtures.portfolio as never,
    context: {
      source: "verify-supabase-persistence",
    },
  });

  assert(marketWrite.source === "supabase", "market_data_snapshots write did not use supabase");
  assert(historyWrite.source === "supabase", "recommendation_history write did not use supabase");
  assert(calibrationWrite.source === "supabase", "calibration_points write did not use supabase");
  assert(riskWrite.source === "supabase", "portfolio_risk_snapshots write did not use supabase");

  const marketRead = await getLatestValidMarketSnapshot({
    userId: admin.userId,
    supabase: admin.supabase,
    symbol: "SPY",
  });
  const historyRead = await getRecommendationHistory({
    userId: admin.userId,
    supabase: admin.supabase,
    symbol: "SPY",
  });
  const riskRead = await getPortfolioRiskSnapshots({
    userId: admin.userId,
    supabase: admin.supabase,
    limit: 10,
  });
  const calibrationRead = await getCalibrationPoints({
    userId: admin.userId,
    supabase: admin.supabase,
    status: "pending",
    limit: 10,
  });

  assert(marketRead.source === "supabase" && !!marketRead.row, "market_data_snapshots read did not return supabase row");
  assert(historyRead.source === "supabase" && historyRead.rows.length > 0, "recommendation_history read is empty");
  assert(riskRead.source === "supabase" && riskRead.rows.length > 0, "portfolio_risk_snapshots read is empty");
  assert(calibrationRead.source === "supabase" && calibrationRead.rows.length > 0, "calibration_points read is empty");

  return {
    writes: {
      market: marketWrite.source,
      history: historyWrite.source,
      calibration: calibrationWrite.source,
      risk: riskWrite.source,
    },
    reads: {
      market: marketRead.source,
      history: historyRead.source,
      calibration: calibrationRead.source,
      risk: riskRead.source,
      counts: {
        history: historyRead.rows.length,
        calibration: calibrationRead.rows.length,
        risk: riskRead.rows.length,
      },
    },
  };
}

async function verifyHttpSources(baseUrl: string, admin: AuthContext) {
  const headers = admin.cookieJar.headerValue();

  const market = await fetchJson(`${baseUrl}/api/diagnostics/market-data-snapshot?symbol=SPY`, headers);
  const history = await fetchJson(`${baseUrl}/api/recommendations/history?symbol=SPY`, headers);
  const risk = await fetchJson(`${baseUrl}/api/portfolio/risk-snapshots?limit=10`, headers);
  const calibration = await fetchJson(`${baseUrl}/api/calibration/points?status=pending`, headers);

  assert(market.status === 200, `market endpoint status ${market.status}`);
  assert(history.status === 200, `history endpoint status ${history.status}`);
  assert(risk.status === 200, `risk endpoint status ${risk.status}`);
  assert(calibration.status === 200, `calibration endpoint status ${calibration.status}`);

  assert(readSource(market.json) === "supabase", "market endpoint source is not supabase");
  assert(readSource(history.json) === "supabase", "history endpoint source is not supabase");
  assert(readSource(risk.json) === "supabase", "risk endpoint source is not supabase");
  assert(readSource(calibration.json) === "supabase", "calibration endpoint source is not supabase");

  assert(readRowsCount(history.json) > 0, "history endpoint returned no rows");
  assert(readRowsCount(risk.json) > 0, "risk endpoint returned no rows");
  assert(readRowsCount(calibration.json) > 0, "calibration endpoint returned no rows");

  return {
    marketSource: readSource(market.json),
    historySource: readSource(history.json),
    riskSource: readSource(risk.json),
    calibrationSource: readSource(calibration.json),
    historyCount: readRowsCount(history.json),
    riskCount: readRowsCount(risk.json),
    calibrationCount: readRowsCount(calibration.json),
  };
}

async function verifyReadAfterRestart(admin: AuthContext) {
  const marketRead = await getLatestValidMarketSnapshot({
    userId: admin.userId,
    supabase: admin.supabase,
    symbol: "SPY",
  });
  const historyRead = await getRecommendationHistory({
    userId: admin.userId,
    supabase: admin.supabase,
    symbol: "SPY",
  });
  const riskRead = await getPortfolioRiskSnapshots({
    userId: admin.userId,
    supabase: admin.supabase,
    limit: 10,
  });
  const calibrationRead = await getCalibrationPoints({
    userId: admin.userId,
    supabase: admin.supabase,
    status: "pending",
    limit: 10,
  });

  assert(marketRead.source === "supabase" && !!marketRead.row, "post-restart market read missing supabase row");
  assert(historyRead.source === "supabase" && historyRead.rows.length > 0, "post-restart history read is empty");
  assert(riskRead.source === "supabase" && riskRead.rows.length > 0, "post-restart risk read is empty");
  assert(calibrationRead.source === "supabase" && calibrationRead.rows.length > 0, "post-restart calibration read is empty");

  return {
    market: marketRead.source,
    history: historyRead.source,
    risk: riskRead.source,
    calibration: calibrationRead.source,
    counts: {
      history: historyRead.rows.length,
      risk: riskRead.rows.length,
      calibration: calibrationRead.rows.length,
    },
  };
}

async function verifyForcedFallback(admin: AuthContext) {
  const beforeCount = await countMarketSnapshots(admin.supabase, admin.userId);

  const nowIso = new Date().toISOString();
  const snapshot = {
    asOf: nowIso,
    requestedTimeframe: "swing",
    canGenerateRecommendation: true,
    canGenerateAnalysis: true,
    canGenerateImmediateTradeSignal: true,
    issues: [],
    datasets: [
      {
        quote: {
          symbol: "SPY",
          price: 530,
          timestamp: nowIso,
        },
        quality: {
          instrument_type: "etf",
          provider: "forced_fallback_test",
          requested_timeframe: "swing",
          source_timestamp: nowIso,
          fetched_at: nowIso,
          freshness_seconds: 10,
          quality_score: 90,
          status: "fresh",
          can_generate_analysis: true,
          can_generate_immediate_trade_signal: true,
          can_generate_recommendation: true,
          exchange_timezone: "America/New_York",
          missing_fields: [],
          error_code: null,
          error_reason: null,
          diagnostics: {
            market_open: true,
            session_type: "regular",
            data_age_seconds: 10,
            allowed_age_seconds: 900,
            source_timestamp_utc: nowIso,
            source_timestamp_exchange: nowIso,
            source_timestamp_warsaw: nowIso,
          },
        },
      },
    ],
  };

  process.env.SUPABASE_FORCE_FAIL = "1";
  const writeResult = await writeMarketDataSnapshots({
    userId: admin.userId,
    supabase: admin.supabase,
    snapshot: snapshot as never,
  });
  delete process.env.SUPABASE_FORCE_FAIL;

  assert(writeResult.source === "runtime_fallback", "forced failure did not switch to runtime_fallback");

  const afterCount = await countMarketSnapshots(admin.supabase, admin.userId);
  assert(afterCount === beforeCount, "forced fallback unexpectedly changed Supabase row count");

  return {
    source: writeResult.source,
    rowCountBefore: beforeCount,
    rowCountAfter: afterCount,
  };
}

async function main() {
  loadEnvConfig(process.cwd());

  const mode = process.argv[2] ?? "seed";
  const baseUrl = getEnv("PERSISTENCE_VERIFY_BASE_URL");

  const admin = await authAdmin();

  const output: Record<string, unknown> = {
    mode,
    user: {
      email: admin.email,
      userId: admin.userId,
    },
  };

  if (mode === "seed") {
    output.seed = await runSeed(admin);
  }

  if (mode === "verify") {
    output.verify = await verifyReadAfterRestart(admin);
  }

  if (mode === "fallback") {
    output.fallback = await verifyForcedFallback(admin);
  }

  if (baseUrl) {
    output.http = await verifyHttpSources(baseUrl, admin);
  }

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ ok: false, error: message }, null, 2));
  process.exit(1);
});
