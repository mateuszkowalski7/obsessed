import OpenAI from "openai";
import { env, hasOpenAIConfig } from "@/lib/env";
import type { InvestmentRecommendation } from "@/types/domain";

let client: OpenAI | null = null;

function getClient() {
  if (!hasOpenAIConfig()) {
    return null;
  }

  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }

  return client;
}

function fallbackNarrative(recommendation: InvestmentRecommendation) {
  return [
    `Fundamentalnie ${recommendation.symbol} utrzymuje przewagę jakościową względem sektora, co wspiera scenariusz ${recommendation.direction}.`,
    "Technicznie układ ceny i wolumenu sugeruje kontynuację trendu z kontrolowanym ryzykiem, przy czym obrona stop loss pozostaje kluczowa.",
    "Makro i sentyment pozostają wspierające, ale scenariusz alternatywny zakłada wyższą zmienność wokół danych inflacyjnych i decyzji banków centralnych.",
    "Przepływy kapitału wskazują przewagę popytu instytucjonalnego, jednak istotnym czynnikiem unieważniającym byłoby wybicie poniżej wskazanych stref wsparcia.",
  ].join("\n\n");
}

export async function generateNarrative(
  recommendation: InvestmentRecommendation,
): Promise<string> {
  const openai = getClient();

  if (!openai) {
    return fallbackNarrative(recommendation);
  }

  const response = await openai.responses.create({
    model: env.OPENAI_MODEL,
    input: [
      {
        role: "system",
        content:
          "You are an institutional multi-asset investment committee. Produce detailed, evidence-heavy recommendation rationale with explicit risks and scenario analysis.",
      },
      {
        role: "user",
        content: `Build a deep investment rationale in Polish for this recommendation: ${JSON.stringify(
          recommendation,
        )}. Include: fundamental, technical, macro, sentiment, flows, valuation, risk matrix, invalidation events, pro/against arguments, timing for entry and take-profit, and alternative scenarios.`,
      },
    ],
    temperature: 0.2,
  });

  return response.output_text || fallbackNarrative(recommendation);
}