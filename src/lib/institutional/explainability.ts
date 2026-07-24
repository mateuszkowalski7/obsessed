import type { InvestmentRecommendation } from "@/types/domain";

export function buildExplainability(recommendation: InvestmentRecommendation) {
  const positive = recommendation.ratingComponents
    .slice()
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 4)
    .map((item) => `${item.name}: +${item.contribution.toFixed(2)}`);

  const negative = recommendation.ratingComponents
    .slice()
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((item) => `${item.name}: ${item.score}/100`);

  const missingGap = Math.max(0, 90 - recommendation.score);
  const steps = [
    `Zwiekszyc wynik techniczny/fundamentalny lacznie o ~${Math.ceil(missingGap * 0.45)} pkt.`,
    `Podniesc jakosc analizy powyzej ${Math.max(90, recommendation.analysisQuality.score + 8)}/100.`,
    "Zmniejszyc niepewnosc event-driven i poprawic zgodnosc sygnalow miedzy agentami.",
  ];

  return {
    whyThisRating: `Rating ${recommendation.score}/100 wynika z sumy komponentow wazonych i filtra edge score ${recommendation.edgeScore.score}/100.`,
    topDrivers: positive,
    ratingDrags: negative,
    keyData: recommendation.transparency.dataSources,
    howToReachNinety: steps,
    invalidationEvents: recommendation.invalidationSignals,
    whyNotBuy: recommendation.cons.length >= 5
      ? recommendation.cons.slice(0, 5)
      : [
          ...recommendation.cons,
          "Ryzyko eventowe (wyniki kwartalne / decyzje bankow centralnych).",
          "Niepewnosc sentymentu po publikacjach makro.",
          "Mozliwy wzrost zmiennosci i slippage.",
          "Potencjalne pogorszenie plynnosci instrumentu.",
          "Ograniczona przewaga przy aktualnej strukturze portfela.",
        ].slice(0, 5),
  };
}
