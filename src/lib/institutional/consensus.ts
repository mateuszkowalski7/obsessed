import type { AgentAssessment, ConsensusReport } from "@/types/domain";

export function buildConsensus(assessments: AgentAssessment[]): ConsensusReport {
  const tradable = assessments.filter((agent) => agent.agent !== "data_quality");
  const bullishVotes = tradable.filter((agent) => agent.verdict === "BULLISH").length;
  const bearishVotes = tradable.filter((agent) => agent.verdict === "BEARISH").length;
  const neutralVotes = tradable.filter((agent) => agent.verdict === "NEUTRAL").length;

  const maxVotes = Math.max(bullishVotes, bearishVotes, neutralVotes, 1);
  const agreementPct = Number(((maxVotes / tradable.length) * 100).toFixed(1));

  const divergenceFlags: string[] = [];
  if (Math.abs(bullishVotes - bearishVotes) <= 1) {
    divergenceFlags.push("Wysoka rozbieznosc miedzy agentami kierunkowymi.");
  }
  if (neutralVotes >= 3) {
    divergenceFlags.push("Znaczna liczba neutralnych ocen.");
  }

  return { agreementPct, bullishVotes, bearishVotes, neutralVotes, divergenceFlags };
}
