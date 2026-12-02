// Step 8 — calibration deciles (model_quality_contract.json) mapped onto
// the base CalibrationChart's CalibBin shape (lib/record.ts).
//
// The contract freezes, per version, ten deciles of predicted home-win
// probability: bin number, n, mean predicted p_home, actual home-win
// rate. It does NOT freeze the decile interval edges, so the chart's
// `range` field cannot be read from the contract. The chart plots its
// dots from avgPred/obsFreq only; `range` is used solely as the React
// key and for the fallback table's "Bin" label. We therefore derive
// display-only edges as the midpoints between adjacent decile means
// (Voronoi edges), with the first edge at 0 and the last at 1:
//
//   edge[0] = 0
//   edge[i] = (mean[i-1] + mean[i]) / 2   for i = 1..9
//   edge[10] = 1
//
// These edges are a presentation convention computed from frozen means,
// NOT frozen data: the page footnotes them as such, and the check script
// asserts they are exactly the midpoints (never hand-edited). Do not
// "improve" them by inventing real edges from another source.
//
// The mapping is deliberately restricted to home-win calibration only
// (r2 §2.2, B3): the contract's deciles are home-win deciles, and no
// other play's calibration is ever passed to CalibrationChart.
import type { CalibBin } from "./record.ts";
import type { ModelDecile } from "./contracts.ts";

/** Map one version's ten frozen deciles to chart bins (home-win only). */
export function decilesToBins(deciles: ModelDecile[]): CalibBin[] {
  if (deciles.length !== 10) {
    throw new Error(`calibration deciles must be exactly 10, got ${deciles.length}`);
  }
  const sorted = [...deciles].sort((a, b) => a.bin - b.bin);
  for (let i = 0; i < 10; i++) {
    if (sorted[i].bin !== i + 1) {
      throw new Error(`calibration deciles must be bins 1..10 in order, got bin ${sorted[i].bin} at position ${i}`);
    }
    if (sorted[i].n <= 0) {
      throw new Error(`calibration decile ${sorted[i].bin} has non-positive n`);
    }
    if (sorted[i].meanPred <= 0 || sorted[i].meanPred >= 1) {
      throw new Error(`calibration decile ${sorted[i].bin} meanPred out of (0, 1)`);
    }
    if (sorted[i].actualRate < 0 || sorted[i].actualRate > 1) {
      throw new Error(`calibration decile ${sorted[i].bin} actualRate out of [0, 1]`);
    }
  }
  const means = sorted.map((d) => d.meanPred);
  const edges: number[] = [0];
  for (let i = 1; i < 10; i++) edges.push((means[i - 1] + means[i]) / 2);
  edges.push(1);
  return sorted.map((d, i) => ({
    range: [edges[i], edges[i + 1]] as [number, number],
    n: d.n,
    avgPred: d.meanPred,
    obsFreq: d.actualRate,
  }));
}

/** Count deciles where the model over-predicts (actual < predicted). */
export function countOverPredicted(deciles: ModelDecile[]): number {
  return deciles.filter((d) => d.actualRate < d.meanPred).length;
}

/** Count deciles where the model under-predicts (actual > predicted). */
export function countUnderPredicted(deciles: ModelDecile[]): number {
  return deciles.filter((d) => d.actualRate > d.meanPred).length;
}
