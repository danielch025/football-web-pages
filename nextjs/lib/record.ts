// STEP 0 PLACEHOLDER — type only, copied verbatim from base lib/record.ts.
// Step 8 maps our calibration deciles (model_quality_contract.json) onto this
// shape; the type itself does not change.
export interface CalibBin {
  range: [number, number];
  n: number;
  avgPred: number;
  obsFreq: number;
}
