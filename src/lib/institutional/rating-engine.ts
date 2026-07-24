import type { RatingComponent } from "@/types/domain";

export const RATING_WEIGHTS = {
  technical: 0.22,
  fundamental: 0.2,
  macro: 0.15,
  sentiment: 0.1,
  flows: 0.1,
  risk: 0.15,
  dataQuality: 0.08,
} as const;

export interface RatingInput {
  technical: number;
  fundamental: number;
  macro: number;
  sentiment: number;
  flows: number;
  risk: number;
  dataQuality: number;
}

function clampScore(score: number) {
  return Math.max(0, Math.min(100, score));
}

export function computeTransparentRating(input: RatingInput): {
  score: number;
  components: RatingComponent[];
} {
  const components: RatingComponent[] = [
    { name: "Analiza techniczna", weight: RATING_WEIGHTS.technical, score: clampScore(input.technical), contribution: 0 },
    { name: "Fundamenty", weight: RATING_WEIGHTS.fundamental, score: clampScore(input.fundamental), contribution: 0 },
    { name: "Makroekonomia", weight: RATING_WEIGHTS.macro, score: clampScore(input.macro), contribution: 0 },
    { name: "Sentyment", weight: RATING_WEIGHTS.sentiment, score: clampScore(input.sentiment), contribution: 0 },
    { name: "Przeplywy kapitalu", weight: RATING_WEIGHTS.flows, score: clampScore(input.flows), contribution: 0 },
    { name: "Ryzyko", weight: RATING_WEIGHTS.risk, score: clampScore(input.risk), contribution: 0 },
    { name: "Jakosc danych", weight: RATING_WEIGHTS.dataQuality, score: clampScore(input.dataQuality), contribution: 0 },
  ].map((component) => ({
    ...component,
    contribution: Number((component.score * component.weight).toFixed(2)),
  }));

  const score = Number(
    components.reduce((acc, component) => acc + component.contribution, 0).toFixed(0),
  );

  return { score, components };
}
