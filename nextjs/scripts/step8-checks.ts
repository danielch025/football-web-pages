// Step 8 unit checks (run: node scripts/step8-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the contracts.ts
// model field against the raw frozen model_quality_contract.json
// (2001-match backtest, V1.1 comparison, paired bootstrap, 100-match
// replay, half-full research, promotion gates, state machine,
// production fields); the CalibrationChart decile mapping
// (lib/calibration.ts); the real model page (home-win-only calibration,
// V1.1 candidate labelling, no fixture data, no pilot backtest, no
// runtime fetch); safety stubs; frozen SHAs; B5 for the new/changed
// code; and the post-build out/ checks (/model/ renders the key numbers,
// 10 single-row theads inside .table-scroll, two calibration charts).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFrozenData } from "../lib/contracts.ts";
import { logoFor } from "../lib/data.ts";
import { matchProb } from "../lib/model.ts";
import { countOverPredicted, countUnderPredicted, decilesToBins } from "../lib/calibration.ts";

let failures = 0;
let skipped = 0;
function check(name: string, cond: boolean, extra = ""): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
}
function skip(name: string, reason: string): void {
  skipped++;
  console.log(`SKIP  ${name} — ${reason}`);
}
function throws(name: string, fn: () => unknown): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (e) {
    check(name, true, `threw: ${(e as Error).message.slice(0, 100)}`);
  }
}

const root = process.cwd();
const read = (rel: string): string => readFileSync(path.join(root, rel), "utf8");
const sha256 = (buf: Buffer): string => createHash("sha256").update(buf).digest("hex");
const stripComments = (src: string): string =>
  src
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
const approx = (a: number, b: number, tol = 1e-9): boolean => Math.abs(a - b) <= tol;

const frozen = getFrozenData();
const rawModel = JSON.parse(read("../data/model_quality_contract.json")) as Record<string, unknown>;
const rawBt = rawModel.metrics_backtest_2001 as Record<string, unknown>;
const rawWdl = rawBt.wdl as Record<string, unknown>;
const rawV1 = rawWdl.V1 as Record<string, unknown>;
const rawV11 = rawWdl["V1.1"] as Record<string, unknown>;
const rawPaired = rawModel.paired_comparison_v11_vs_v1 as Record<string, unknown>;
const rawHf = rawModel.half_full_research as Record<string, unknown>;

// --- 1. contracts.ts model field vs the raw frozen contract ---
const mq = frozen.model;
check("contracts: model version 1.0", mq.version === "1.0" && rawModel.version === "1.0");
check(
  "contracts: model state REPLAY_ONLY_NON_PRODUCTION",
  mq.state === "REPLAY_ONLY_NON_PRODUCTION" && rawModel.state === "REPLAY_ONLY_NON_PRODUCTION",
);
check(
  "contracts: model contract_id MODEL_QUALITY_CONTRACT",
  (rawModel.contract_id as string) === "MODEL_QUALITY_CONTRACT",
);
check(
  "contracts: the SUPERSEDED pilot backtest (2348) is mentioned only in the prohibition rule",
  (JSON.stringify(mq).match(/2348/g) ?? []).length === 1 &&
    mq.rules.some((r) => r.includes("n=2348") && r.includes("SUPERSEDED")) &&
    (JSON.stringify(rawModel).match(/2348/g) ?? []).length === 1,
);
check(
  "contracts: 4 blockers B2/B10/B8b/RFC_3161, first three 未解除, last 未就绪",
  mq.blockers.map((b) => b.id).join(",") === "B2,B10,B8b,RFC_3161" &&
    mq.blockers.slice(0, 3).every((b) => b.status === "未解除") &&
    mq.blockers[3].status === "未就绪",
);
check(
  "contracts: four tracks M0 current / M1 reference / M2+M3 experiment",
  mq.fourTracks.M0.status === "current model" &&
    mq.fourTracks.M1.status === "reference" &&
    mq.fourTracks.M2.status === "experiment" &&
    mq.fourTracks.M3.status === "experiment" &&
    (mq.fourTracks.M0.definition as string).includes("Dixon-Coles"),
);
check(
  "contracts: current V1 INTERNAL_ELO_V1, candidate V1.1 NOT promoted",
  mq.currentModel.id === "INTERNAL_ELO_V1" &&
    mq.currentModel.label === "V1" &&
    mq.candidateModel.id === "INTERNAL_ELO_V1.1" &&
    mq.candidateModel.label === "V1.1" &&
    mq.candidateModel.status.includes("NOT promoted"),
);
check(
  "contracts: prospective DATA_NOT_READY, requires are the 4 expected items",
  mq.prospective.state === "DATA_NOT_READY" &&
    JSON.stringify(
      (rawModel.prospective_evaluation as Record<string, unknown>).requires,
    ) ===
      JSON.stringify([
        "official on-sale list (B2)",
        "automation permission (B10)",
        "formal freeze with RFC 3161 timestamp",
        "settlement linkage",
      ]),
);
check(
  "contracts: backtest n=2001, dates 2025-08-15 to 2026-09-20, seasons 1751/250",
  mq.samples.backtest.n === 2001 &&
    mq.samples.backtest.dates === "2025-08-15 to 2026-09-20" &&
    mq.samples.backtest.seasons.season2025_26 === 1751 &&
    mq.samples.backtest.seasons.season2026_27 === 250,
);
check(
  "contracts: backtest per-league de.1 342 / en.1 430 / es.1 449 / fr.1 350 / it.1 430",
  mq.samples.backtest.perLeague.map((l) => `${l.code}:${l.n}`).join(",") ===
    "de.1:342,en.1:430,es.1:449,fr.1:350,it.1:430",
);
check(
  "contracts: warm-up season 2024-25, verification time 2026-12-02 01:33",
  mq.samples.backtest.warmupSeason === "2024-25" &&
    mq.samples.backtest.verificationTime === "2026-12-02 01:33",
);
check(
  "contracts: replay n=100, window 2026-09-12 to 2026-09-20, 6 snapshots in order",
  mq.samples.replay.n === 100 &&
    mq.samples.replay.window === "2026-09-12 to 2026-09-20" &&
    mq.samples.replay.snapshots.join(",") ===
      "EARLY_V1,EARLY_V1.1,FINAL_V1,FINAL_V1.1,FINAL_REPLAY_V1,FINAL_REPLAY_V1.1",
);
check("contracts: rules are 7 strings", mq.rules.length === 7);
check(
  "contracts: calibration V1 intercept -0.3752 / slope 1.2074 / MAE 0.0803",
  mq.calibration.V1.intercept === -0.3752 &&
    mq.calibration.V1.slope === 1.2074 &&
    mq.calibration.V1.mae === 0.0803,
);
check(
  "contracts: calibration V1.1 intercept 0.0992 / slope 0.8477 / MAE 0.0451",
  mq.calibration.V11.intercept === 0.0992 &&
    mq.calibration.V11.slope === 0.8477 &&
    mq.calibration.V11.mae === 0.0451,
);
check(
  "contracts: decile MAE recomputes from the deciles (both versions)",
  ["V1", "V11"].every((v) => {
    const d = v === "V1" ? mq.calibration.V1 : mq.calibration.V11;
    const recomputed = d.deciles.reduce((s, x) => s + Math.abs(x.actualRate - x.meanPred), 0) / 10;
    return Math.abs(recomputed - d.mae) < 0.0001;
  }),
);
check(
  "contracts: decile bins 1..10, n 200 (last 201), V1 bin1 mean 0.2752 / actual 0.16",
  mq.calibration.V1.deciles[0].bin === 1 &&
    mq.calibration.V1.deciles[0].meanPred === 0.2752 &&
    mq.calibration.V1.deciles[0].actualRate === 0.16 &&
    mq.calibration.V1.deciles[9].n === 201 &&
    mq.calibration.V1.deciles[9].meanPred === 0.7674 &&
    mq.calibration.V1.deciles[9].actualRate === 0.7612,
);
check(
  "contracts: V1.1 decile n matches V1 per bin, bin1 mean 0.1227",
  mq.calibration.V11.deciles.every((d, i) => d.n === mq.calibration.V1.deciles[i].n) &&
    mq.calibration.V11.deciles[0].meanPred === 0.1227,
);
check(
  "contracts: calibration verdicts — V1 10 over, V1.1 9 under / 1 over",
  countOverPredicted(mq.calibration.V1.deciles) === 10 &&
    countUnderPredicted(mq.calibration.V11.deciles) === 9 &&
    countOverPredicted(mq.calibration.V11.deciles) === 1,
);
const wdlV1M0 = mq.wdl.V1.M0;
check(
  "contracts: WDL V1 M0 hit 48.88% (978/2001), RPS 0.2136, Brier 0.6151, LogLoss 1.0278",
  wdlV1M0.hitRate === 0.4888 &&
    wdlV1M0.hitCreditSplit === 978 &&
    wdlV1M0.rps.value === 0.2136 &&
    wdlV1M0.brier.value === 0.6151 &&
    wdlV1M0.logloss.value === 1.0278,
);
check(
  "contracts: WDL V1 M1/M2/M3 hits 53.12% / 52.02% / 52.67%",
  mq.wdl.V1.M1.hitRate === 0.5312 &&
    mq.wdl.V1.M2.hitRate === 0.5202 &&
    mq.wdl.V1.M3.hitRate === 0.5267,
);
check(
  "contracts: WDL V1.1 M0 hit 49.98% (1000/2001), RPS 0.2068",
  mq.wdl.V11.M0.hitRate === 0.4998 &&
    mq.wdl.V11.M0.hitCreditSplit === 1000 &&
    mq.wdl.V11.M0.rps.value === 0.2068,
);
check(
  "contracts: baselines always-home 43.93%, uniform RPS 0.2355 / Brier 0.6667 / LogLoss 1.0986",
  mq.wdl.baselines.alwaysHome.hitRate === 0.4393 &&
    mq.wdl.baselines.uniform.rps.value === 0.2355 &&
    mq.wdl.baselines.uniform.brier.value === 0.6667 &&
    mq.wdl.baselines.uniform.logloss.value === 1.0986,
);
check(
  "contracts: calibre old rate 48.93%, GPT correction 1 match (0.05 points)",
  mq.wdl.calibreOld.rate === 48.93 &&
    mq.wdl.calibreOld.correctionMatches === 1 &&
    mq.wdl.calibreOld.correctionPoints === 0.05,
);
check(
  "contracts: M0 calibre says exact ties 0; score31 calibre says exact ties 0, top-3 boundary ties 0",
  ((rawV1.M0 as Record<string, unknown>).calibre as string).includes("exact ties 0") &&
    (((rawBt.score31 as Record<string, unknown>).V1 as Record<string, unknown>)
      .calibre as string).includes("exact ties 0") &&
    (((rawBt.score31 as Record<string, unknown>).V1 as Record<string, unknown>)
      .calibre as string).includes("top-3 boundary ties 0"),
);
check(
  "contracts: score31 V1 top1 12.09% (242) / top3 30.83% (617), Brier 0.9345, LogLoss 2.9322",
  mq.score31.V1.top1HitRate === 0.1209 &&
    mq.score31.V1.top1CreditSplit === 242 &&
    mq.score31.V1.top3HitRate === 0.3083 &&
    mq.score31.V1.top3Hits === 617 &&
    mq.score31.V1.brier.value === 0.9345 &&
    mq.score31.V1.logloss.value === 2.9322,
);
check(
  "contracts: score31 V1.1 top1 11.94% (239) / top3 30.93% (619)",
  mq.score31.V11.top1HitRate === 0.1194 &&
    mq.score31.V11.top1CreditSplit === 239 &&
    mq.score31.V11.top3HitRate === 0.3093 &&
    mq.score31.V11.top3Hits === 619,
);
check(
  "contracts: total-goals 8-band V1 top1 23.54% / RPS 0.1302 / LogLoss 1.8752; 3-band top1 46.13%",
  mq.totalGoals.V1.eight.top1HitRate === 0.2354 &&
    mq.totalGoals.V1.eight.rps.value === 0.1302 &&
    mq.totalGoals.V1.eight.logloss.value === 1.8752 &&
    mq.totalGoals.V1.three.top1HitRate === 0.4613,
);
check(
  "contracts: total-goals 8-band V1.1 top1 23.59% / RPS 0.1301; 3-band top1 45.68%",
  mq.totalGoals.V11.eight.top1HitRate === 0.2359 &&
    mq.totalGoals.V11.eight.rps.value === 0.1301 &&
    mq.totalGoals.V11.three.top1HitRate === 0.4568,
);
check(
  "contracts: 3-band note says no paired-bootstrap interval (8-band only)",
  mq.totalGoals.V1.three.note.includes("No paired-bootstrap interval for the 3-band split"),
);
check(
  "contracts: handicap V1 hit 39.98% n=1996, bootstrap RPS 0.2414 [0.2353, 0.2475]",
  mq.handicap.V1.hitRate === 0.3998 &&
    mq.handicap.V1.n === 1996 &&
    mq.handicap.V1.rpsBootstrapMean === 0.2414 &&
    mq.handicap.V1.rpsBootstrapCi95[0] === 0.2353 &&
    mq.handicap.V1.rpsBootstrapCi95[1] === 0.2475,
);
check(
  "contracts: handicap V1.1 hit 39.48%, bootstrap RPS 0.2366 [0.2317, 0.2417]",
  mq.handicap.V11.hitRate === 0.3948 &&
    mq.handicap.V11.rpsBootstrapMean === 0.2366 &&
    mq.handicap.V11.rpsBootstrapCi95[0] === 0.2317 &&
    mq.handicap.V11.rpsBootstrapCi95[1] === 0.2417,
);
check(
  "contracts: handicap line note says Bet365 reference, NOT official, DATA_NOT_READY",
  mq.handicap.V1.lineNote.includes("Bet365") &&
    mq.handicap.V1.lineNote.includes("NOT the official") &&
    mq.handicap.V1.lineNote.includes("DATA_NOT_READY"),
);
check(
  "contracts: per-league order de.1/en.1/es.1/fr.1/it.1",
  mq.perLeague.map((l) => l.code).join(",") === "de.1,en.1,es.1,fr.1,it.1",
);
const fr = mq.perLeague.find((l) => l.code === "fr.1")!;
check(
  "contracts: Ligue 1 top-3 V1 32.00% (112/350) vs V1.1 25.71% (90/350)",
  fr.top3V1.hitRate === 0.32 &&
    fr.top3V1.hits === 112 &&
    fr.top3V11.hitRate === 0.2571 &&
    fr.top3V11.hits === 90 &&
    fr.n === 350,
);
check(
  "contracts: WDL 95% intervals overlap between V1 and V1.1 in every league",
  mq.perLeague.every(
    (l) =>
      Math.max(l.wdlV1.hitCi95[0], l.wdlV11.hitCi95[0]) <=
      Math.min(l.wdlV1.hitCi95[1], l.wdlV11.hitCi95[1]),
  ),
);
check(
  "contracts: Ligue 1 top-3 regression (-6.29 pts) is the largest single-league top-3 drop",
  mq.perLeague.every(
    (l) => (l.top3V11.hitRate - l.top3V1.hitRate) * 100 >= (fr.top3V11.hitRate - fr.top3V1.hitRate) * 100 - 1e-9,
  ),
);
check(
  "contracts: McNemar 770/208/230/793, net +22, p exact 0.3157, NOT_SIGNIFICANT",
  mq.mcnemar.bothHit === 770 &&
    mq.mcnemar.v1Only === 208 &&
    mq.mcnemar.v11Only === 230 &&
    mq.mcnemar.neither === 793 &&
    mq.mcnemar.net === 22 &&
    mq.mcnemar.pExact === 0.3157 &&
    mq.mcnemar.verdict === "NOT_SIGNIFICANT",
);
check(
  "contracts: 1C bootstrap 3 diffs -0.0068 / -0.0201 / -0.0278, all exclude 0",
  mq.pairedBootstrap1C.wdlRps.mean === -0.0068 &&
    mq.pairedBootstrap1C.wdlLogloss.mean === -0.0201 &&
    mq.pairedBootstrap1C.score31Logloss.mean === -0.0278 &&
    mq.pairedBootstrap1C.wdlRps.excludesZero &&
    mq.pairedBootstrap1C.wdlLogloss.excludesZero &&
    mq.pairedBootstrap1C.score31Logloss.excludesZero,
);
check(
  "contracts: Page-6 bootstrap 10 diffs, exactly 7 exclude 0",
  mq.pairedBootstrapPage6.diffs.length === 10 &&
    mq.pairedBootstrapPage6.diffs.filter((d) => d.excludesZero).length === 7,
);
check(
  "contracts: 1C vs Page-6 shared means agree exactly; intervals differ only at the 4th decimal",
  mq.pairedBootstrap1C.wdlRps.mean === mq.pairedBootstrapPage6.diffs[0].mean &&
    mq.pairedBootstrap1C.wdlLogloss.mean === mq.pairedBootstrapPage6.diffs[2].mean &&
    mq.pairedBootstrap1C.score31Logloss.mean === mq.pairedBootstrapPage6.diffs[4].mean &&
    approx(mq.pairedBootstrap1C.wdlRps.ci95[0], mq.pairedBootstrapPage6.diffs[0].ci95[0], 0.0002) &&
    approx(mq.pairedBootstrap1C.wdlRps.ci95[1], mq.pairedBootstrapPage6.diffs[0].ci95[1], 0.0002),
);
check(
  "contracts: Page-6 source file + SHA b706b4744…",
  mq.pairedBootstrapPage6.sourceFile ===
    "data/processed/paired_bootstrap_mean_metrics.json" &&
    mq.pairedBootstrapPage6.sourceSha256.startsWith("b706b4744a7515998ed131ed1dff517f83"),
);
check(
  "contracts: Page-6 method says B=10000, seed 20261202, sampling unit match",
  mq.pairedBootstrapPage6.method.includes("B=10000") &&
    mq.pairedBootstrapPage6.method.includes("seed 20261202") &&
    mq.pairedBootstrapPage6.method.includes("sampling unit = match"),
);
check(
  "contracts: replay EARLY has no handicap, FINAL handicap hit 44%",
  mq.replay.snapshots.find((s) => s.id === "EARLY_V1")!.handicapHitRate === null &&
    mq.replay.snapshots.find((s) => s.id === "FINAL_V1")!.handicapHitRate === 0.44,
);
check(
  "contracts: replay FINAL_REPLAY_V1 M0 51.00% [41.35%, 60.58%], RPS 0.2049",
  mq.replay.snapshots.find((s) => s.id === "FINAL_REPLAY_V1")!.m0HitRate === 0.51 &&
    mq.replay.snapshots.find((s) => s.id === "FINAL_REPLAY_V1")!.m0Rps === 0.2049,
);
check(
  "contracts: replay note says NOT model-performance or promotion evidence",
  mq.replay.note.includes("NOT model-performance or promotion evidence"),
);
check(
  "contracts: half-full alphas 0.4594/0.4397, fit 1630/102, goals 2202/4891",
  mq.halfFull.alphaHome === 0.4594 &&
    mq.halfFull.alphaAway === 0.4397 &&
    mq.halfFull.fitSample.nExplicitHt === 1630 &&
    mq.halfFull.fitSample.nWithoutHt === 102 &&
    mq.halfFull.fitSample.halfTimeGoals === 2202 &&
    mq.halfFull.fitSample.fullTimeGoals === 4891,
);
check(
  "contracts: half-full test labels 2001 (OF 1871 + FD 130), marginal dev 1.78e-15",
  mq.halfFull.testLabels.n === 2001 &&
    mq.halfFull.testLabels.bySource.OF === 1871 &&
    mq.halfFull.testLabels.bySource.FD === 130 &&
    approx(mq.halfFull.marginalMaxDev, 1.7763568394002505e-15, 1e-18),
);
check(
  "contracts: half-full replay top-1 35.0% both versions; nine-class Brier 0.8157/0.8083",
  mq.halfFull.replayTop1.v1HitRate === 0.35 &&
    mq.halfFull.replayTop1.v11HitRate === 0.35 &&
    mq.halfFull.nineClass.V1.brier.bootstrapMean === 0.8157 &&
    mq.halfFull.nineClass.V11.brier.bootstrapMean === 0.8083,
);
check(
  "contracts: half-full paired diffs exclude 0; note says B9 not lifted",
  mq.halfFull.nineClass.pairedDiffBrier.excludesZero &&
    mq.halfFull.nineClass.pairedDiffLogloss.excludesZero &&
    ((rawHf.nine_class_brier_logloss as Record<string, unknown>).note as string).includes(
      "B9 not lifted",
    ),
);
check(
  "contracts: promotion 6 gates, exactly 2 blocking, verdict NOT_PROMOTED",
  mq.promotion.gates.length === 6 &&
    mq.promotion.gates.filter((g) => g.blocksPromotion).length === 2 &&
    mq.promotion.verdict === "NOT_PROMOTED",
);
check(
  "contracts: gate result strings carry the key numbers (0.3157 / 25.71 / 0.0803 / 39.98 / 12.09 / Seven of ten)",
  mq.promotion.gates[0].result.includes("0.3157") &&
    mq.promotion.gates[1].result.includes("25.71") &&
    mq.promotion.gates[2].result.includes("0.0803") &&
    mq.promotion.gates[3].result.includes("39.98") &&
    mq.promotion.gates[4].result.includes("12.09") &&
    mq.promotion.gates[5].result.includes("Seven of ten"),
);
check(
  "contracts: thresholds rule needs SAME sample/time/precision/settlement; evidence NOT_EVALUABLE; rollback recorded",
  mq.thresholds.rule.includes("SAME sample") &&
    mq.thresholds.evidenceInsufficient === "NOT_EVALUABLE" &&
    mq.thresholds.rollback.includes("rolled back to candidate"),
);
check(
  "contracts: CI methods — Wilson hit rates, frozen 1.96 mean, paired bootstrap B=10000 seed 20261202",
  mq.ciMethods.hitRates.includes("Wilson") &&
    mq.ciMethods.frozenMean.includes("1.96") &&
    mq.ciMethods.pairedBootstrap.includes("B=10000") &&
    mq.ciMethods.pairedBootstrap.includes("seed 20261202") &&
    mq.ciMethods.supplementary.includes("Per-snapshot paired bootstrap") &&
    (
      (rawModel.confidence_intervals as Record<string, unknown>)
        .supplementary_rps_bootstrap as Record<string, unknown>
    ).n_resamples === 10000 &&
    (
      (rawModel.confidence_intervals as Record<string, unknown>)
        .supplementary_rps_bootstrap as Record<string, unknown>
    ).seed === 20261202,
);
check(
  "contracts: CI note says FINAL_REPLAY = FINAL, NOT two independent verifications",
  mq.ciMethods.notIndependentNote.includes("NOT two independent verifications"),
);
check(
  "contracts: state machine has the 4 API states + NO_SELECTION / IDENTITY_MISMATCH",
  ["DATA_NOT_READY", "SOURCE_UNAVAILABLE", "STALE_LIST", "DATA_READY"].every((s) =>
    mq.stateMachine.apiStates.includes(s),
  ) && mq.stateMachine.pageStates.join(",") === "NO_SELECTION,IDENTITY_MISMATCH",
);
check(
  "contracts: production fields all null, publishing false, validity 24h, when-stale all barred",
  mq.productionFields.fieldsAllNull === true &&
    mq.productionFields.publishingAllowed === false &&
    mq.productionFields.listValidityHours === 24 &&
    mq.productionFields.whenStale.historyViewable === true &&
    mq.productionFields.whenStale.predictionsRefused === true &&
    mq.productionFields.whenStale.publishingBarred === true,
);
check(
  "contracts: freshness 24h is a business rule, not a validated optimum",
  mq.productionFields.freshnessBusinessRuleNote.includes("business rule") &&
    mq.productionFields.freshnessBusinessRuleNote.includes("not a historically validated optimal threshold"),
);

// --- 2. CalibrationChart decile mapping (lib/calibration.ts) ---
const v1Bins = decilesToBins(mq.calibration.V1.deciles);
check("calibration: 10 bins", v1Bins.length === 10);
check(
  "calibration: dots use frozen means exactly (bin 1: 0.2752 / 0.16; bin 10: 0.7674 / 0.7612)",
  v1Bins[0].avgPred === 0.2752 &&
    v1Bins[0].obsFreq === 0.16 &&
    v1Bins[9].avgPred === 0.7674 &&
    v1Bins[9].obsFreq === 0.7612 &&
    v1Bins[0].n === 200 &&
    v1Bins[9].n === 201,
);
check(
  "calibration: edges are midpoints between adjacent decile means (first 0, last 1)",
  approx(v1Bins[0].range[0], 0) &&
    approx(v1Bins[0].range[1], (0.2752 + 0.3701) / 2) &&
    approx(v1Bins[9].range[0], (0.6709 + 0.7674) / 2) &&
    approx(v1Bins[9].range[1], 1) &&
    v1Bins.every((b, i) => i === 0 || approx(b.range[0], v1Bins[i - 1].range[1])),
);
check(
  "calibration: V1.1 bins use V1.1 means (bin 1: 0.1227 / 0.16; bin 10: 0.7480 / 0.7612)",
  (() => {
    const b = decilesToBins(mq.calibration.V11.deciles);
    return b[0].avgPred === 0.1227 && b[0].obsFreq === 0.16 && b[9].avgPred === 0.748 && b[9].obsFreq === 0.7612;
  })(),
);
throws("calibration: 9 deciles throws", () => decilesToBins(mq.calibration.V1.deciles.slice(0, 9)));
check(
  "calibration: shuffled input sorts to the same bins (defensive sort)",
  JSON.stringify(
    decilesToBins([...mq.calibration.V1.deciles.slice(1), mq.calibration.V1.deciles[0]]),
  ) === JSON.stringify(v1Bins),
);
throws("calibration: duplicate bin throws", () =>
  decilesToBins(
    mq.calibration.V1.deciles.map((d, i) => (i === 4 ? { ...d, bin: 6 } : d)),
  ),
);
throws("calibration: bin 11 throws", () =>
  decilesToBins(
    mq.calibration.V1.deciles.map((d, i) => (i === 9 ? { ...d, bin: 11 } : d)),
  ),
);
throws("calibration: meanPred out of (0, 1) throws", () =>
  decilesToBins(
    mq.calibration.V1.deciles.map((d, i) => (i === 0 ? { ...d, meanPred: 1.5 } : d)),
  ),
);

// --- 3. model page source ---
const pageSrc = stripComments(read("app/model/page.tsx"));
check("page: prospective evaluation is stated FIRST (before the WDL table)", 
  pageSrc.indexOf("前瞻评估") < pageSrc.indexOf("胜平负（2001 场历史回测）"),
);
check("page: V1.1 labelled 候选未晋升", pageSrc.includes("V1.1（候选，未晋升"));
check("page: two CalibrationCharts, both captioned 主胜概率校准", 
  (pageSrc.match(/<CalibrationChart/g) ?? []).length === 2 &&
    pageSrc.includes("V1 主胜概率校准") &&
    pageSrc.includes("V1.1（候选）主胜概率校准"),
);
check("page: no CountUp on this page", !pageSrc.includes("CountUp"));
check("page: no pilot backtest (2348)", !pageSrc.includes("2348"));
check("page: no runtime fetch", !pageSrc.includes("fetch("));
check("page: no matchProb call", !pageSrc.includes("matchProb("));
check(
  "page: all 14 sections present",
  [
    "模型表现与数据状态",
    "评估样本",
    "胜平负（2001 场历史回测）",
    "比分 31 类",
    "总进球（2001 场历史回测）",
    "让球（2001 场历史回测",
    "分联赛（2001 场历史回测）",
    "校准（只作诊断估计，不作重校准）",
    "V1.1 对比与晋升门槛：未晋升",
    "配对自助法：本轮 10 个差值",
    "100 场重放样本",
    "半全场（只作研究）",
    "95% 区间方法",
    "数据契约与失败关闭",
  ].every((h) => pageSrc.includes(h)),
);
check(
  "page: league codes appear only in the label map / lookup, never as rendered text",
  pageSrc.includes("{LEAGUE_NAMES_ZH[l.code]}") &&
    (pageSrc.match(/"(de|en|es|fr|it)\.1": "/g) ?? []).length === 5,
);
check(
  "page: 10 .table-scroll wrappers (one per wide table)",
  (pageSrc.match(/className="table-scroll"/g) ?? []).length === 10,
);
check(
  "page: decile-edge footnote discloses the midpoint convention",
  pageSrc.includes("十分位区间边界按相邻档预测均值的中点划定，仅作图表展示"),
);
check(
  "page: score31 note omits the two v9-only sentences (no 其它类当头名 counts, no 28/31 comparison)",
  !pageSrc.includes("由“其它”类当头名") && !pageSrc.includes("28 类与 31 类"),
);

// --- 4. safety stubs (unchanged) ---
throws("safety: matchProb throws on every call", () => matchProb(1500, 1500));
check("safety: logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("safety: logoFor returns undefined for an unknown team", logoFor("T999") === undefined);

// --- 5. frozen SHAs (6 files vs batch manifest) ---
const manifest = JSON.parse(read("data/batch_manifest.json")) as Record<string, unknown>;
const manifestContracts = manifest.contracts as Record<string, unknown>[];
for (const c of manifestContracts) {
  const file = c.file as string;
  const sum = sha256(readFileSync(path.join(root, "..", file)));
  check(`frozen: ${file} SHA matches manifest`, sum === c.sha256);
}
check(
  "frozen: status.json SHA matches manifest",
  sha256(readFileSync(path.join(root, "..", "data", "status.json"))) === manifest.status_sha256,
);

// --- 6. B5: no time formatting in the new/changed code ---
for (const f of ["lib/calibration.ts", "app/model/page.tsx", "lib/contracts.ts"]) {
  const src = read(f);
  check(`B5: ${f} has no DateTimeFormat`, !src.includes("DateTimeFormat"));
  check(`B5: ${f} has no toLocale* date call`, !/toLocale(Date|Time|String)/.test(src));
}

// --- 7. post-build out/ checks (skipped before the first build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "model", "index.html"))) {
  skip("out/: /model/ checks", "out/ not built yet — run npm run build, then re-run this script");
} else {
  const strip = (s: string) => s.replace(/<!-- -->/g, "");
  const mdl = strip(read("out/model/index.html"));
  check("out/: /model/ states DATA_NOT_READY", mdl.includes("DATA_NOT_READY"));
  check(
    "out/: prospective evaluation comes before the WDL table",
    mdl.indexOf("前瞻评估") < mdl.indexOf("胜平负（2001 场历史回测）"),
  );
  check("out/: /model/ shows WDL V1 M0 48.88% [46.69%, 51.07%]", mdl.includes("48.88% [46.69%, 51.07%]"));
  check("out/: /model/ shows M0 credit 978/2001", mdl.includes("978/2001"));
  check("out/: /model/ shows old 1A rate 48.93%", mdl.includes("48.93%"));
  check("out/: /model/ shows WDL RPS 0.2136 and LogLoss 1.0278", mdl.includes("0.2136") && mdl.includes("1.0278"));
  check("out/: /model/ shows V1.1 M0 49.98% [47.79%, 52.16%]", mdl.includes("49.98% [47.79%, 52.16%]"));
  check("out/: /model/ shows score31 top1 12.09% (242) / top3 30.83% (617)", mdl.includes("12.09%") && mdl.includes("30.83%"));
  check("out/: /model/ shows total-goals 8-band top1 23.54% / RPS 0.1302", mdl.includes("23.54%") && mdl.includes("0.1302"));
  check("out/: /model/ shows handicap V1 39.98% and bootstrap RPS 0.2414", mdl.includes("39.98%") && mdl.includes("0.2414"));
  check("out/: /model/ shows Ligue 1 top-3 25.71% vs 32.00%", mdl.includes("25.71%") && mdl.includes("32.00%"));
  check("out/: /model/ shows calibration MAE 0.0803 -> 0.0451", mdl.includes("0.0803") && mdl.includes("0.0451"));
  check("out/: /model/ shows decile means 0.2752 / 0.7674 / 0.1227 / 0.7480", 
    mdl.includes("0.2752") && mdl.includes("0.7674") && mdl.includes("0.1227") && mdl.includes("0.7480"),
  );
  check("out/: /model/ shows McNemar p = 0.3157, counts 770/208/230/793", 
    mdl.includes("0.3157") && mdl.includes("770") && mdl.includes("208") && mdl.includes("230") && mdl.includes("793"),
  );
  check("out/: /model/ shows Page-6 diff -0.0068 [-0.0115, -0.0022]", mdl.includes("-0.0068") && mdl.includes("-0.0115"));
  check("out/: /model/ shows replay FINAL_REPLAY_V1 51.00% [41.35%, 60.58%]", mdl.includes("51.00%") && mdl.includes("41.35%"));
  check("out/: /model/ shows half-full 35.0% and nine-class Brier 0.8157", mdl.includes("35.0%") && mdl.includes("0.8157"));
  check("out/: /model/ shows V1.1 候选未晋升", mdl.includes("V1.1（候选，未晋升"));
  check("out/: /model/ shows 10 of 10 bootstrap intervals exclude-0 count (7)", mdl.includes("10 个区间中 7 个不含 0"));
  check("out/: /model/ shows the two home-win calibration captions", 
    mdl.includes("V1 主胜概率校准") && mdl.includes("V1.1（候选）主胜概率校准"),
  );
  check("out/: /model/ renders two calibration SVGs", (mdl.match(/<svg/g) ?? []).length >= 2);
  check("out/: /model/ keeps the base chart's English axis labels (hand-written SVG unchanged)", 
    mdl.includes("Predicted probability") && mdl.includes("Observed frequency"),
  );
  check("out/: /model/ has no league codes (aggregate labels only)", 
    !["de.1", "en.1", "es.1", "fr.1", "it.1"].some((code) => mdl.includes(code)),
  );
  check("out/: /model/ has no pilot backtest (2348)", !mdl.includes("2348"));
  check("out/: /model/ has no team/match fixture ids", !mdl.includes("T024") && !mdl.includes("ENG1:"));
  const theadCount = (mdl.match(/<thead>/g) ?? []).length;
  check(
    "out/: /model/ has 12 single-row theads (10 data tables + 2 chart fallback tables)",
    theadCount === 12,
    `got ${theadCount}`,
  );
  check(
    "out/: /model/ has exactly 2 chart fallback theads (Bin/Outcomes/Avg predicted/Observed)",
    (mdl.match(/<th>Bin<\/th>/g) ?? []).length === 2,
  );
  check(
    "out/: /model/ every thead has exactly one row",
    (mdl.match(/<thead>/g) ?? []).length === (mdl.match(/<thead><tr>/g) ?? []).length,
  );
  const scrollCount = (mdl.match(/class="table-scroll"/g) ?? []).length;
  check("out/: /model/ wraps all wide tables in .table-scroll", scrollCount === 10, `got ${scrollCount}`);
  const wdlThead = /胜平负（2001 场历史回测）[\s\S]*?<thead>([\s\S]*?)<\/thead>/.exec(mdl);
  check(
    "out/: WDL thead has exactly 5 th cells (one row)",
    wdlThead !== null && (wdlThead[1].match(/<th>/g) ?? []).length === 5,
  );
  const decileMatches = [...mdl.matchAll(/<thead>([\s\S]*?)<\/thead>/g)].map((m) => m[1]);
  check(
    "out/: decile thead has exactly 6 th cells",
    decileMatches.some((t) => (t.match(/<th>/g) ?? []).length === 6 && t.includes("十分位")),
  );
  check(
    "out/: 5 local woff2 in out/",
    readdirSync(path.join(outDir, "_next", "static", "media")).filter((f) => f.endsWith(".woff2")).length === 5,
  );
  check("out/: GSC file present", existsSync(path.join(outDir, "googlee6ec037890b1d70e.html")));
  const outFiles: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html") || e.name.endsWith(".txt")) outFiles.push(p);
    }
  };
  walk(outDir);
  let googleFonts = 0;
  for (const f of outFiles) {
    const t = readFileSync(f, "utf8");
    if (t.includes("fonts.googleapis.com") || t.includes("fonts.gstatic.com")) googleFonts++;
  }
  check("out/: no Google Fonts URLs in built HTML/TXT", googleFonts === 0);
  for (const p of ["", "match", "matches", "picks", "history"]) {
    const t = strip(read(`out/${p}/index.html`));
    check(`out/: /${p}/ still shows DATA_NOT_READY`, t.includes("DATA_NOT_READY"));
  }
  check(
    "out/: out/match/ has only the fixed entry (no slug subdirs)",
    readdirSync(path.join(outDir, "match")).filter((f) => f !== "index.html" && f !== "index.txt").length === 0,
  );
  for (const f of ["matches.html", "match.html", "picks.html", "history.html", "model.html"]) {
    check(`out/: compat page ${f} still present`, existsSync(path.join(outDir, f)));
  }
  check("out/: /history/ still has 100 row anchors", 
    (strip(read("out/history/index.html")).match(/id="row-FINAL_REPLAY_V1-/g) ?? []).length === 100,
  );
}

console.log(`\nstep8 checks: ${failures === 0 ? "ALL PASS" : `${failures} FAILURES`} (${skipped} skipped)`);
if (failures > 0) process.exit(1);
