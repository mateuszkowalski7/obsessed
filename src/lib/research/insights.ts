import { getResearchSnapshot } from "@/lib/research/runtime";

export function getResearchInsights() {
  const snapshot = getResearchSnapshot();
  const bestStrategies = [...snapshot.strategyStats].sort((a, b) => b.sharpe - a.sharpe).slice(0, 5);

  const hypothesis = [
    {
      name: "Momentum + data quality filter",
      status: "in_progress",
      note: "Wyniki wskazuja na wyzsza stabilnosc przy ograniczeniu sygnalow z niska jakoscia danych.",
    },
    {
      name: "Mean reversion in high volatility",
      status: "candidate",
      note: "Wymaga ostroznego modelowania kosztow transakcyjnych.",
    },
  ];

  return {
    ...snapshot,
    bestStrategies,
    hypothesis,
    correlationDiscoveries: [
      {
        pair: "Real yields vs Nasdaq",
        relation: "ujemna korelacja",
        strength: 0.62,
      },
      {
        pair: "Volatility regime vs win rate",
        relation: "nieliniowa",
        strength: 0.54,
      },
    ],
  };
}
