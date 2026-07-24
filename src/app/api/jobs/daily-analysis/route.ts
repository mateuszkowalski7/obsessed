import { NextResponse } from "next/server";
import { runDailyAnalysisWithContext } from "@/lib/analytics/engine";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  writeMarketDataSnapshots,
  writePendingCalibrationPoints,
  writeRecommendationHistory,
} from "@/lib/store/supabase-persistence";
import { saveDailyAnalysisForUser } from "@/lib/store/supabase-store";
import { getPortfolioSnapshotForUser, getRecommendationsForUser, addTradeForUser } from "@/lib/store/supabase-store";
import { decideAutoTrade } from "@/lib/trading/auto-engine";
import { saveAutoTradeDecision } from "@/lib/trading/runtime";
import { sendTradeNotification } from "@/lib/notifications/email";
import { closeOpenPosition, upsertOpenPositionFromBuyTrade } from "@/lib/trading/lifecycle";
import { recordBenchmarkPoints, runAutomationCycle } from "@/lib/trading/automation";

async function runDailyAnalysisScheduler(request: Request) {
  const requestIdempotencyKey = request.headers.get("x-idempotency-key");
  const auth = request.headers.get("authorization");
  if (!env.CRON_SECRET || auth !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = request.headers.get("x-user-id") ?? process.env.CRON_USER_ID ?? null;
  if (!userId) {
    return NextResponse.json({
      error: "Missing scheduler user scope. Provide x-user-id header or CRON_USER_ID.",
    }, { status: 400 });
  }

  const supabase = createAdminClient();
  if (!supabase) {
    return NextResponse.json({
      error: "SUPABASE_SERVICE_ROLE_KEY is required for scheduler endpoint.",
    }, { status: 500 });
  }

  const cycle = await runAutomationCycle({
    supabase,
    userId,
    cycleType: "analysis",
    idempotencyKey: requestIdempotencyKey ?? `analysis-${new Date().toISOString().slice(0, 13)}`,
    task: async ({ idempotencyKey }) => {
      const run = await runDailyAnalysisWithContext();
      const saveResult = await saveDailyAnalysisForUser(userId, run.output, run.audit, supabase);

      await writeMarketDataSnapshots({
        userId,
        supabase,
        snapshot: run.marketSnapshot,
      });

      await writeRecommendationHistory({
        userId,
        supabase,
        output: run.output,
        run,
        insertedBySymbol: saveResult.insertedBySymbol,
      });

      await writePendingCalibrationPoints({
        userId,
        supabase,
        recommendations: run.output.opportunities,
        recommendationIds: saveResult.insertedBySymbol,
        modelVersion: run.audit.model,
        strategyVersion: run.audit.factorsVersion,
        predictionTimestamp: run.output.asOf,
      });

      const recommendations = await getRecommendationsForUser(userId, supabase);
      const portfolio = await getPortfolioSnapshotForUser(userId, supabase);
      const decision = decideAutoTrade({
        portfolio,
        recommendations,
        dataSource: "cron",
      });

      if (decision.action === "BUY" || decision.action === "SELL") {
        const executionPrice = decision.executionPrice ?? decision.seenPrice;
        const trade = await addTradeForUser(
          userId,
          {
            symbol: decision.symbol,
            side: decision.action,
            direction: decision.direction,
            quantity: decision.quantity,
            price: executionPrice,
            value: decision.value,
            stopLoss: decision.stopLoss,
            takeProfit: decision.takeProfit,
            decisionReason: decision.reason,
            decisionContext: {
              source: "cron-auto-trading",
              idempotencyKey,
            },
          },
          supabase,
        );

        decision.executionPrice = executionPrice;
        decision.executedTradeId = trade.tradeId;
        decision.executionStatus = trade.tradeId ? "executed" : "error";

        if (trade.tradeId) {
          if (decision.action === "BUY") {
            await upsertOpenPositionFromBuyTrade({
              supabase,
              userId,
              tradeId: trade.tradeId,
              trade: {
                id: trade.tradeId,
                symbol: decision.symbol,
                direction: decision.direction,
                quantity: decision.quantity,
                price: executionPrice,
                side: "BUY",
                value: decision.value,
                stopLoss: decision.stopLoss,
                takeProfit: decision.takeProfit,
                decisionReason: decision.reason,
                decisionContext: {
                  source: "cron-auto-trading",
                },
                timestamp: decision.createdAt,
              },
            });
          } else {
            await closeOpenPosition({
              supabase,
              userId,
              symbol: decision.symbol,
              direction: decision.direction,
              closeTradeId: trade.tradeId,
              closePrice: executionPrice,
              closeTime: decision.createdAt,
              reason: "SIGNAL_SELL",
            });
          }

          await sendTradeNotification({
            type: decision.action,
            symbol: decision.symbol,
            quantity: decision.quantity,
            price: executionPrice,
            reason: decision.reason,
            timestamp: decision.createdAt,
          });
        }
      }

      await saveAutoTradeDecision(userId, decision, supabase);

      const freshPortfolio = await getPortfolioSnapshotForUser(userId, supabase);
      const benchmark = await recordBenchmarkPoints({
        supabase,
        userId,
        portfolio: freshPortfolio,
      });

      return {
        analyzedAt: run.output.asOf,
        opportunities: run.output.opportunities.length,
        model: run.audit.model,
        promptHash: run.audit.promptHash,
        autoDecision: decision,
        benchmark,
      };
    },
  });

  if (cycle.status !== "success") {
    return NextResponse.json({
      status: cycle.status,
      reason: "reason" in cycle ? cycle.reason : cycle.error,
      idempotencyKey: cycle.idempotencyKey,
    });
  }
  return NextResponse.json({
    status: "ok",
    idempotencyKey: cycle.idempotencyKey,
    ...cycle.result,
  });
}

export async function GET(request: Request) {
  return runDailyAnalysisScheduler(request);
}

export async function POST(request: Request) {
  return runDailyAnalysisScheduler(request);
}