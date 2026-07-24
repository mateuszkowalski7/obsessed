import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { addTradeForUser } from "@/lib/store/supabase-store";
import { closeOpenPosition, monitorStopLossTakeProfit } from "@/lib/trading/lifecycle";
import { runAutomationCycle } from "@/lib/trading/automation";
import { sendTradeNotification } from "@/lib/notifications/email";

async function runPositionMonitorScheduler(request: Request) {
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
    cycleType: "monitor",
    idempotencyKey: requestIdempotencyKey ?? `monitor-${new Date().toISOString().slice(0, 16)}`,
    task: async () => {
      const triggered = await monitorStopLossTakeProfit({
        supabase,
        userId,
      });

      const closedTrades: Array<{
        symbol: string;
        reason: string;
        quantity: number;
        price: number;
        tradeId: string | null;
      }> = [];

      for (const item of triggered.closed) {
        const closeTrade = await addTradeForUser(
          userId,
          {
            symbol: item.symbol,
            side: "SELL",
            direction: item.direction,
            quantity: item.quantity,
            price: item.closePrice,
            value: Number((item.quantity * item.closePrice).toFixed(2)),
            decisionReason: `Auto-close: ${item.reason}`,
            decisionContext: {
              source: "position-monitor",
            },
          },
          supabase,
        );

        if (closeTrade.tradeId) {
          await closeOpenPosition({
            supabase,
            userId,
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

        closedTrades.push({
          symbol: item.symbol,
          reason: item.reason,
          quantity: item.quantity,
          price: item.closePrice,
          tradeId: closeTrade.tradeId,
        });
      }

      return {
        closedCount: closedTrades.length,
        closedTrades,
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
  return runPositionMonitorScheduler(request);
}

export async function POST(request: Request) {
  return runPositionMonitorScheduler(request);
}
