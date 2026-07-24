export interface PrefilterCandidate {
  symbol: string;
  name: string;
  price: number;
  momentum: number;
  volatility: number;
  liquidityScore: number;
  qualityGateScore: number;
}

export function prefilterCandidates(candidates: PrefilterCandidate[], maxAI = 6) {
  return candidates
    .filter((item) => item.liquidityScore >= 60 && item.qualityGateScore >= 55)
    .sort((a, b) => {
      const edgeA = a.momentum * 0.7 + a.qualityGateScore * 0.3 - a.volatility * 25;
      const edgeB = b.momentum * 0.7 + b.qualityGateScore * 0.3 - b.volatility * 25;
      return edgeB - edgeA;
    })
    .slice(0, maxAI);
}
