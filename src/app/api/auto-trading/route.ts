import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getRecommendationsForUser, addTradeForUser } from "@/lib/store/supabase-store";
import { getPortfolioSnapshotForUser } from "@/lib/store/supabase-store";
import { decideAutoTrade } from "@/lib/trading/auto-engine";
import { loadAutoTradeHistory, saveAutoTradeDecision } from "@/lib/trading/runtime";
import { sendTradeNotification } from "@/lib/notifications/email";
import {
  closeOpenPosition,
  monitorStopLossTakeProfit,
  upsertOpenPositionFromBuyTrade,
} from "@/lib/trading/lifecycle";
import { recordBenchmarkPoints, runAutomationCycle } from "@/lib/trading/automation";

const runSchema = z.object({
  dryRun: z.boolean().optional(),
});

export async function GET() {
  const { user } = await getUserSession();
  const supabase = await createClient();

  if (!user?.id || !supabase) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const portfolio = await getPortfolioSnapshotForUser(user.id, supabase);
  const history = await loadAutoTradeHistory(user.id, 50, supabase);

  return NextResponse.json({
    portfolio,
    history,
  });
}

export async function POST(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const payload = await request.json().catch(() => ({}));
  const parsed = runSchema.safeParse(payload);

  if (!user?.id || !supabase) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const cycle = await runAutomationCycle({
    supabase,
    userId: user.id,
    cycleType: "analysis",
    idempotencyKey: `manual-${new Date().toISOString().slice(0, 16)}-${parsed.data.dryRun ? "dry" : "live"}`,
    task: async () => {
      const closedByRisk: Array<{ symbol: string; reason: string; tradeId: string | null }> = [];

      if (!parsed.data.dryRun) {
        const triggered = await monitorStopLossTakeProfit({
          supabase,
          userId: user.id,
        });

        for (const item of triggered.closed) {
          const closeTrade = await addTradeForUser(
            user.id,
            {
              symbol: item.symbol,
              side: "SELL",
              direction: item.direction,
              quantity: item.quantity,
              price: item.closePrice,
              value: Number((item.quantity * item.closePrice).toFixed(2)),
              decisionReason: `Auto-close: ${item.reason}`,
              decisionContext: {
                source: "stop-loss-take-profit-monitor",
              },
            },
            supabase,
          );

          if (closeTrade.tradeId) {
            await closeOpenPosition({
              supabase,
              userId: user.id,
              symbol: item.symbol,
              direction: item.direction,
              closeTradeId: closeTrade.tradeId,
              closePrice: item.closePrice,
              closeTime: new Date().toISOString(),
              reason: item.reason,
            });

            await sendTradeNotification({
              type: "SELL",
              symbol: item.symbol,
              quantity: item.quantity,
              price: item.closePrice,
              reason: `Auto-close triggered: ${item.reason}`,
              timestamp: new Date().toISOString(),
            });
          }

          closedByRisk.push({
            symbol: item.symbol,
            reason: item.reason,
            tradeId: closeTrade.tradeId,
          });
        }
      }

      const recommendations = await getRecommendationsForUser(user.id, supabase);
      const portfolio = await getPortfolioSnapshotForUser(user.id, supabase);
      const decision = decideAutoTrade({
        portfolio,
        recommendations,
        dryRun: Boolean(parsed.data.dryRun),
        dataSource: "session",
      });

      if (!parsed.data.dryRun && (decision.action === "BUY" || decision.action === "SELL")) {
        const executionPrice = decision.executionPrice ?? decision.seenPrice;
        const trade = await addTradeForUser(
          user.id,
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
              action: decision.action,
              source: "auto-trading",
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
              userId: user.id,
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
                  source: "auto-trading",
                },
                timestamp: decision.createdAt,
              },
            });
          } else {
            await closeOpenPosition({
              supabase,
              userId: user.id,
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

      await saveAutoTradeDecision(user.id, decision, supabase);

      const freshPortfolio = await getPortfolioSnapshotForUser(user.id, supabase);
      const benchmark = await recordBenchmarkPoints({
        supabase,
        userId: user.id,
        portfolio: freshPortfolio,
      });

      return {
        decision,
        portfolio: freshPortfolio,
        benchmark,
        closedByRisk,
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
    ...cycle.result,
    idempotencyKey: cycle.idempotencyKey,
  });
}
