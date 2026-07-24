import OpenAI from "openai";
import { z } from "zod";
import { env, hasOpenAIConfig } from "@/lib/env";
import type { TradeReview } from "@/types/domain";

const reviewSchema = z.object({
  score: z.number().min(1).max(100),
  summary: z.string(),
  whatWentWell: z.array(z.string()),
  mistakes: z.array(z.string()),
  entryQuality: z.string(),
  exitQuality: z.string(),
  lessons: z.array(z.string()),
  improvementActions: z.array(z.string()),
});

function fallback(tradeId: string): TradeReview {
  return {
    tradeId,
    score: 74,
    summary: "Trade poprawny procesowo, ale z przestrzenia na lepsze dopasowanie timingu do event-risk.",
    whatWentWell: [
      "Zachowany poziom ryzyka i wielkosc pozycji.",
      "Plan transakcyjny zawieral jasny poziom invalidacji.",
    ],
    mistakes: [
      "Wejscie wykonane zbyt blisko publikacji danych makro.",
      "Zbyt szybka realizacja zysku przy utrzymanym momentum.",
    ],
    entryQuality: "Dobre",
    exitQuality: "Srednie",
    lessons: [
      "Unikac otwierania pozycji tuz przed wydarzeniami high-impact.",
      "Czesc pozycji prowadzic trailing stopem.",
    ],
    improvementActions: [
      "Wprowadz checklist entry timing + event calendar.",
      "Standaryzuj skale-out: 50% na TP1, reszta dynamicznie.",
    ],
  };
}

export async function generateTradeReview(input: {
  tradeId: string;
  symbol: string;
  side: "BUY" | "SELL";
  direction: "LONG" | "SHORT";
  quantity: number;
  price: number;
  context?: string;
}): Promise<TradeReview> {
  if (!hasOpenAIConfig()) {
    return fallback(input.tradeId);
  }

  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const response = await client.responses.create({
    model: env.OPENAI_MODEL,
    input: [
      {
        role: "system",
        content:
          "You are a buy-side portfolio manager reviewing execution quality and decision process. Return strict JSON.",
      },
      {
        role: "user",
        content: `Oceń zakończony trade i zwróć JSON zgodny ze schematem: ${JSON.stringify(
          input,
        )}`,
      },
    ],
    temperature: 0.2,
  });

  const text = response.output_text?.trim();
  if (!text) {
    return fallback(input.tradeId);
  }

  try {
    const parsed = reviewSchema.parse(JSON.parse(text));
    return {
      tradeId: input.tradeId,
      ...parsed,
    };
  } catch {
    return fallback(input.tradeId);
  }
}