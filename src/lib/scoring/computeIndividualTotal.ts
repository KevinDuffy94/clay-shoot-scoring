export function computeIndividualTotal(scores: { hits: number }[]): number {
  return scores.reduce((sum, score) => sum + score.hits, 0);
}
