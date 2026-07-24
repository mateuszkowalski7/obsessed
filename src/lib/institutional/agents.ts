import type { AgentAssessment } from "@/types/domain";

function clampScore(value: number) {
  return Math.max(1, Math.min(99, Math.round(value)));
}

function verdictFromScore(score: number): AgentAssessment["verdict"] {
  if (score >= 62) return "BULLISH";
  if (score <= 38) return "BEARISH";
  return "NEUTRAL";
}

function buildAgent(
  agent: AgentAssessment["agent"],
  scoreSeed: number,
  rationale: string,
): AgentAssessment {
  const score = clampScore(scoreSeed);
  return {
    agent,
    score,
    confidence: clampScore(48 + Math.abs(scoreSeed - 50) * 1.1),
    verdict: verdictFromScore(score),
    pros: [`${agent}: sygnaly wspierajace scenariusz bazowy.`],
    cons: [`${agent}: czynniki podwazajace edge.`],
    rationale,
  };
}

export function runSpecializedAgents(input: {
  momentum: number;
  volatility: number;
  sentiment: number;
  macroScore: number;
  flowScore: number;
  dataQualityScore: number;
}): AgentAssessment[] {
  const technical = buildAgent(
    "technical",
    52 + input.momentum * 35 - input.volatility * 25,
    "Ocena trendu, momentum, poziomow wsparcia/oporu i zachowania wolumenu.",
  );

  const fundamental = buildAgent(
    "fundamental",
    54 + input.momentum * 22,
    "Ocena jakosci biznesu, wyceny relatywnej i stabilnosci przeplywow pienieznych.",
  );

  const macro = buildAgent(
    "macro",
    input.macroScore,
    "Ocena rezimu stop procentowych, inflacji, wzrostu i cyklu kredytowego.",
  );

  const news = buildAgent(
    "news",
    50 + input.sentiment * 30,
    "Ocena impactu biezacego newsflow i wydarzen wysokiego ryzyka.",
  );

  const sentiment = buildAgent(
    "sentiment",
    48 + input.sentiment * 33,
    "Ocena sentymentu rynku i ryzyka crowded positioning.",
  );

  const flows = buildAgent(
    "flows",
    input.flowScore,
    "Ocena naplywow/odplywow kapitalu oraz struktury popytu instytucjonalnego.",
  );

  const risk = buildAgent(
    "risk",
    72 - input.volatility * 65,
    "Ocena relacji oczekiwanego zysku do ryzyka i potencjalnych tail risk.",
  );

  const dataQuality = buildAgent(
    "data_quality",
    input.dataQualityScore,
    "Ocena integralnosci, swiezosci i spojnosc danych zrodlowych.",
  );

  const devilsAdvocate = buildAgent(
    "devils_advocate",
    45 - input.momentum * 20 + input.volatility * 18,
    "Aktywne wyszukiwanie argumentow przeciwko transakcji i falsyfikacja tezy.",
  );

  return [
    technical,
    fundamental,
    macro,
    news,
    sentiment,
    flows,
    risk,
    dataQuality,
    devilsAdvocate,
  ];
}
