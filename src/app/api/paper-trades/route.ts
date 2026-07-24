import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { generateTradeReview } from "@/lib/openai/trade-review";
import { recordForecastOutcome } from "@/lib/learning/calibration";
import { addTradeReview, recordDecisionLog } from "@/lib/research/runtime";
import { writePortfolioRiskSnapshot } from "@/lib/store/supabase-persistence";
import {
  addTradeForUser,
  getLatestRecommendationForSymbol,
  saveTradeReview,
} from "@/lib/store/supabase-store";

const tradeSchema = z.object({
  symbol: z.string().min(1),
  side: z.enum(["BUY", "SELL"]),
  direction: z.enum(["LONG", "SHORT"]),
  quantity: z.number().positive(),
  price: z.number().positive(),
  initialCapital: z.number().positive().optional(),
});

export async function POST(request: Request) {
  const { user } = await getUserSession();
  const supabase = await createClient();
  const payload = await request.json();
  const parsed = tradeSchema.safeParse(payload);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const result = await addTradeForUser(user?.id, {
    symbol: parsed.data.symbol.toUpperCase(),
    side: parsed.data.side,
    direction: parsed.data.direction,
    quantity: parsed.data.quantity,
    price: parsed.data.price,
    initialCapital: parsed.data.initialCapital,
  });

  if (parsed.data.side === "SELL" && result.tradeId) {
    const forecast = await getLatestRecommendationForSymbol(
      user?.id,
      parsed.data.symbol.toUpperCase(),
    );

    const review = await generateTradeReview({
      tradeId: result.tradeId,
      symbol: parsed.data.symbol.toUpperCase(),
      side: parsed.data.side,
      direction: parsed.data.direction,
      quantity: parsed.data.quantity,
      price: parsed.data.price,
      context: "Paper trading closeout",
    });

    if (forecast) {
      const outcome = await recordForecastOutcome({
        userId: user?.id,
        supabase,
        recommendation: forecast,
        closePrice: parsed.data.price,
      });

      review.forecastAlignment = {
        directionCorrect: outcome.success,
        entryQuality: Math.abs(parsed.data.price - forecast.entryPrice) / forecast.entryPrice < 0.01 ? "good" : "average",
        stopLossQuality: Math.abs(forecast.stopLoss - forecast.entryPrice) / forecast.entryPrice <= 0.045 ? "good" : "poor",
        takeProfitQuality:
          Math.abs(forecast.takeProfit - forecast.entryPrice) / forecast.entryPrice >= 0.04
            ? "good"
            : "average",
        riskAssessmentQuality: forecast.riskLevel === "High" && outcome.success ? "average" : "good",
      };
    }

    await saveTradeReview(review);
    addTradeReview(review);
    recordDecisionLog("trade_review_saved", {
      tradeId: result.tradeId,
      symbol: parsed.data.symbol.toUpperCase(),
      score: review.score,
    });
  }

  await writePortfolioRiskSnapshot({
    userId: user?.id,
    supabase,
    portfolio: result.portfolio,
    context: {
      source: "api/paper-trades",
      side: parsed.data.side,
      symbol: parsed.data.symbol.toUpperCase(),
    },
  });

  return NextResponse.json({ status: "ok", portfolio: result.portfolio });
}