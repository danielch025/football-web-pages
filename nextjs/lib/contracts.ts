// Step 1 data layer — frozen JSON is the sole authority (r2 §3.1, A7).
// Reads the repo-root data/ dir (status.json + 5 contracts) at build time
// and validates: file presence, JSON parse, required fields, status enum,
// per-entry fixture adaptation, and SHA-256 against the frozen batch
// manifest (nextjs/data/batch_manifest.json). ANY failure throws and fails
// the build — never silently serve stale, tampered or half-valid data.
// Server-only: this module uses node:fs / node:crypto and must only be
// imported by server components and route code, never by client components.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Fixture } from "./fixtures.ts";
import { statusEntryToFixture } from "./fixtures.ts";

export const API_STATES = [
  "DATA_NOT_READY",
  "SOURCE_UNAVAILABLE",
  "STALE_LIST",
  "DATA_READY",
] as const;
export type ApiState = (typeof API_STATES)[number];

/** UI fix 2026-12-03 (round 5, issue 3): user-facing label for a frozen
 *  status enum. Pages render this instead of the raw enum (DATA_READY etc.)
 *  so no internal code is shown to users. The enum itself is unchanged and
 *  stays the authority for all logic branches; unknown values fall back to
 *  the raw string rather than inventing a label. */
export const STATUS_LABEL_ZH: Record<ApiState, string> = {
  DATA_NOT_READY: "未就绪",
  SOURCE_UNAVAILABLE: "数据源不可用",
  STALE_LIST: "清单已过期",
  DATA_READY: "已就绪",
};

export function statusLabel(status: string): string {
  return (STATUS_LABEL_ZH as Record<string, string>)[status] ?? status;
}

export const FROZEN_CONTRACT_FILES = [
  "history_contract.json",
  "homepage_contract.json",
  "match_detail_contract.json",
  "model_quality_contract.json",
  "picks_contract.json",
] as const;

export interface ContractMeta {
  file: string;
  contract_id: string;
  version: string;
  interface: string | null;
  state: string;
  sha256: string;
}

export interface FrozenStatus {
  date: string;
  state: string;
  status: ApiState;
  reason: string | null;
  detail: string | null;
  matches: unknown[];
  /**
   * UI fix 2026-12-03 (round 4, issue 7): on-sale matches this batch did
   * NOT predict, with reasons — emitted by daily_build.py as
   * status.json.uncovered_on_sale. Optional: batches generated before the
   * field existed carry none and parse as [].
   */
  uncoveredOnSale: UncoveredOnSale[];
}

/** One on-sale match the batch did not predict (status.json uncovered_on_sale). */
export interface UncoveredOnSale {
  sportteryNumber: string;
  match: string;
  league: string;
  reason: string;
  alreadyPredicted: boolean;
}

export interface BatchInfo {
  batch_id: string;
  manifest_sha256: string;
  manifest_path: string;
  status_sha256: string;
  contracts: ContractMeta[];
}

export interface PicksGate {
  id: string;
  gate: string;
  status: string;
}

export interface PicksBlocker {
  id: string;
  note: string;
  status: string;
}

/**
 * The picks contract's recommendation state (PICKS_CONTRACT), parsed and
 * strictly validated from the frozen picks_contract.json (which is
 * already SHA-checked against the batch manifest by checkFile above).
 * Step 5 reads the five hard gates, the blocker list and the track
 * admission from here — never from a second, unchecked read.
 */
export interface PicksContractState {
  version: string;
  state: string;
  status: string;
  abstentionReason: string | null;
  publishableRecommendations: number;
  recommendationStatus: string;
  verifiedOnSaleMatches: number;
  blockers: PicksBlocker[];
  hardGates: PicksGate[];
  admittedNow: string[];
  permittedTrackAfterAllGatesMet: string | null;
  rules: string[];
  whenGatesUnmet: string;
}

export interface HomepageBlocker {
  id: string;
  note: string;
  status: string;
}

export interface HomepageShortcut {
  href: string;
  label: string;
  page: number;
}

/**
 * The homepage contract's state (HOMEPAGE_CONTRACT v1.1), parsed and
 * strictly validated from the frozen homepage_contract.json (which is
 * already SHA-checked against the batch manifest by checkFile above).
 * Step 6 reads the three status questions, the blocker list, the
 * shortcuts and the freshness rule from here — never from a second,
 * unchecked read.
 *
 * Notes on the contract shape:
 * - The key is called "four_questions" but defines three questions
 *   (official_list_usable / model_state / blockers); the fourth card on
 *   the v9 page was the shortcuts card. r2 Step 6 acceptance is "首页三
 *   问齐全", so the three questions are the requirement.
 * - `wording_rule` is a writing rule, not page copy. The page renders
 *   only the quoted sentence inside it ("已核验在售场次为 0 场，当前无
 *   法确认官方实际在售比赛总数。"), extracted below; the rule's
 *   instruction text itself never appears on the page. If the rule does
 *   not start with Write '<sentence>' the build fails (fail-closed).
 * - The v9 page's "完整集成只在 B2/B10 的 P0 阻断解除……" sentence is
 *   in no frozen contract, so it is NOT rendered here. If that sentence
 *   is wanted, it belongs in a contract revision, not hardcoded copy.
 */
export interface HomepageContractState {
  version: string;
  state: string;
  listUsable: {
    question: string;
    status: string;
    answer: string;
    reason: string;
    verifiedOnSaleMatches: number;
    wordingSentence: string;
  };
  modelState: {
    question: string;
    currentModel: string;
    candidate: string;
    tracks: string;
    verifiedHistory: {
      label: string;
      rate: string;
      sample: string;
      note: string;
      source: string;
    };
  };
  blockers: {
    question: string;
    remaining: HomepageBlocker[];
    liftedNote: string;
  };
  shortcuts: HomepageShortcut[];
  rules: string[];
  freshness: {
    listValidityHours: number;
    rule: string;
    businessRuleNote: string;
  };
}

export interface FrozenData {
  status: FrozenStatus;
  fixtures: Fixture[];
  contracts: ContractMeta[];
  batch: BatchInfo;
  /** Parsed picks-contract state (gates, blockers, track admission). */
  picks: PicksContractState;
  /** Parsed homepage-contract state (three questions, blockers, shortcuts). */
  homepage: HomepageContractState;
  /** Parsed history-contract state (replay snapshots, settlement, rows). */
  history: HistoryContractState;
  /** Parsed model-quality-contract state (2001 backtest, V1.1, bootstrap). */
  model: ModelContractState;
  /** True only when the frozen status is DATA_READY (it is not, currently). */
  dataReady: boolean;
}

/** A [mean, lo, hi] triple as stored in the frozen settlement metrics. */
export type HistoryTriple = [number, number, number];

export interface HistoryWdlTrack {
  hitRate: number;
  hitCi95: [number, number];
  hitCreditSplit: number;
  n: number;
  rps: HistoryTriple;
  logloss: HistoryTriple;
  brier: HistoryTriple;
}

export interface HistoryScore31 {
  top1HitRate: number;
  top1Ci95: [number, number];
  top1CreditSplit: number;
  top3HitRate: number;
  top3Ci95: [number, number];
  top3Hits: number;
  brier: HistoryTriple;
  logloss: HistoryTriple;
  n: number;
}

export interface HistoryTotalGoals {
  top1HitRate: number;
  top1Ci95: [number, number];
  top1CreditSplit: number;
  n: number;
}

export interface HistoryHandicap {
  hitRate: number;
  hitCi95: [number, number];
  hitCreditSplit: number;
  n: number;
}

export interface HistorySnapshot {
  snapshotId: string;
  snapshotKind: string;
  modelVersion: string;
  freezeFile: string;
  freezeSha256: string;
  settlementFile: string;
  settlementSha256: string;
  freezeCoverage: string;
  settlementCoverage: string;
  m0: HistoryWdlTrack;
  m1: HistoryWdlTrack | null;
  m2: HistoryWdlTrack | null;
  m3: HistoryWdlTrack | null;
  score31: HistoryScore31;
  totalGoals: HistoryTotalGoals;
  handicap: HistoryHandicap | null;
}

export interface HistorySupplementary {
  snapshotId: string;
  totalGoalsRps: { value: number; ci95: [number, number] };
  handicapRps: { value: number; ci95: [number, number] } | null;
  handicapReason: string | null;
  score31BrierFrozen: number;
  score31BrierRecomputed: number;
  score31LoglossFrozen: number;
  score31LoglossRecomputed: number;
}

export interface HistoryRow {
  date: string;
  matchId: string;
  anchorId: string;
  home: string;
  away: string;
  actualScore: string;
  wdlHit: boolean;
  score31Top1Hit: boolean;
  totalGoalsTop1Hit: boolean;
}

/**
 * The history contract's state (HISTORY_CONTRACT v1.3), parsed and
 * strictly validated from the frozen history_contract.json (which is
 * already SHA-checked against the batch manifest by checkFile above).
 * Step 7 reads the six replay snapshots, the aggregate settlement
 * metrics, the supplementary RPS table, the half-full research annex,
 * the cross-checks, the RFC 3161 status and the per-match listing
 * metadata from here — never from a second, unchecked read.
 *
 * The 100 per-match rows themselves are NOT in the frozen contract:
 * the contract declares the rendered table in the frozen v9 history
 * page authoritative. They are extracted once by
 * scripts/extract-history-rows.py into data/history_per_match_rows.json
 * (DERIVED, with provenance) and re-validated here on every build
 * against the frozen contract (100 rows, credit sums recomputed from
 * the rows, snapshot id, null sporttery numbers, anchor ids, dates
 * inside the sample range) and against the source file SHA recorded
 * in the derived file. Any mismatch fails the build.
 *
 * Notes on the contract shape:
 * - state is REPLAY_ONLY_NON_PRODUCTION: there is NO formal/production
 *   settlement. The page must say so plainly and label every replay
 *   section REPLAY_ONLY; replay hit rates are a settlement-linkage
 *   demonstration, never model promotion evidence.
 * - EARLY snapshots have no M1/M2/M3/handicap metrics (the contract
 *   simply omits those keys). The page renders those cells as
 *   "无数据（合同无此项）" — it does NOT reuse the v9 page's Chinese
 *   reasons ("收盘赔率不得冒充早期赔率" etc.), which appear in no
 *   frozen contract.
 * - The half-full alpha values live inside the research note text
 *   ("alpha_home=0.4594, alpha_away=0.4397"); they are extracted by
 *   strict regex below (Step 6 wording_rule precedent). If the note
 *   stops carrying them, the build fails instead of rendering a
 *   guessed value.
 * - Display rounding: supplementary total-goals RPS values are kept
 *   at full precision here (EARLY_V1 0.137529 vs FINAL_V1 0.137492);
 *   the page rounds to 4 decimals as the v9 page did, so both display
 *   as 0.1375. That is a display rounding, not a data error.
 */
export interface HistoryContractState {
  version: string;
  state: string;
  sample: {
    dateRange: [string, string];
    nMatches: number;
    state: string;
    warning: string;
    definition: string;
  };
  snapshots: HistorySnapshot[];
  perMatch: {
    nRows: number;
    snapshotId: string;
    exactTies: number;
    creditSums: { wdlM0: number; score31Top1: number; score31Top3: number; totalGoalsTop1: number };
    displayColumns: string[];
    note: string;
  };
  supplementary: HistorySupplementary[];
  supplementaryNote: string;
  halfFull: {
    status: string;
    note: string;
    alphaHome: number;
    alphaAway: number;
    v1: { top1HitRate: number; top1CreditSplit: number; nWithActualHt: number };
    v1_1: { top1HitRate: number; top1CreditSplit: number; nWithActualHt: number };
  };
  settlementLinkageNote: string;
  crossChecks: {
    rehearsalFile: string;
    rehearsalSha256: string;
    rehearsalWdlHitRate: string;
    rehearsalLimitation: string;
    auditFile: string;
    auditMaxDeviation: number;
    auditScope: string;
    auditVerdict: string;
    manifestStep6: string;
    manifestStep6_1: string;
  };
  rfc3161: { status: string; note: string };
  updatedAtRule: string;
  replayRule: string;
  rows: HistoryRow[];
}

/**
 * The model-quality contract's state (MODEL_QUALITY_CONTRACT v1.1),
 * parsed and strictly validated from the frozen
 * model_quality_contract.json (which is already SHA-checked against
 * the batch manifest by checkFile above). Step 8 reads the 2001-match
 * backtest, the V1.1 comparison, the paired-bootstrap intervals, the
 * 100-match replay, the half-full research annex and the promotion
 * gates from here — never from a second, unchecked read.
 *
 * Notes on the contract shape:
 * - state is REAL_PREDICTION (v1.1): the first real pre-match batch is
 *   frozen (pred-2026-12-02, 9 fixtures, single-day batch, user-verified,
 *   no three-day verification). The page must say the prospective status
 *   FIRST (prospective_evaluation), before any historical figure, and
 *   label every historical section with its sample (2001 backtest vs
 *   100 replay, never mixed).
 * - Mean metrics carry BOTH the frozen value + frozen CI (historical
 *   frozen convention, mean +/- 1.96*SD/sqrt(n)) and the new paired
 *   bootstrap mean + CI. The page renders the frozen value/CI in the
 *   backtest tables (as the frozen v9 model page did) and the
 *   bootstrap mean/CI in the paired-bootstrap section; the two are
 *   never silently swapped.
 * - Handicap RPS has NO frozen value (frozen_value null in the
 *   contract); its only published RPS is the bootstrap mean + CI.
 * - The 1C bootstrap (separate stream per metric) and the Page-6
 *   bootstrap (one shared index set) agree on the three shared means
 *   exactly and differ only at the 4th decimal of the intervals.
 *   Each is rendered from its own contract section, never merged.
 * - V1.1 is a candidate, NOT promoted (verdict NOT_PROMOTED); the
 *   page must label it as such everywhere. No pilot backtest
 *   (n=2348, SUPERSEDED) figure appears anywhere in this contract.
 */
export interface ModelMeanMetric {
  value: number;
  ci95: [number, number];
  bootstrapMean: number;
  bootstrapCi95: [number, number];
}

export interface ModelCiPair {
  value: number;
  ci95: [number, number];
}

/** A metric with only a paired-bootstrap mean + CI (no frozen value). */
export interface ModelBootstrapOnly {
  bootstrapMean: number;
  bootstrapCi95: [number, number];
}

export interface ModelWdlTrack {
  hitRate: number;
  hitCi95: [number, number];
  /** Split credit (1/k on exact ties). Only the M0 tracks carry it;
   * M1/M2/M3 are 1A-calibre recomputed hits with no split credit. */
  hitCreditSplit: number | null;
  n: number;
  rps: ModelMeanMetric;
  brier: ModelMeanMetric;
  logloss: ModelMeanMetric;
  calibre: string;
}

export interface ModelDecile {
  bin: number;
  n: number;
  meanPred: number;
  actualRate: number;
}

export interface ModelCalibrationVersion {
  intercept: number;
  slope: number;
  mae: number;
  note: string;
  deciles: ModelDecile[];
}

export interface ModelScore31 {
  top1HitRate: number;
  top1Ci95: [number, number];
  top1CreditSplit: number;
  top3HitRate: number;
  top3Ci95: [number, number];
  top3Hits: number;
  brier: ModelMeanMetric;
  logloss: ModelMeanMetric;
  n: number;
  calibre: string;
}

export interface ModelTotalGoalsBands {
  top1HitRate: number;
  top1Ci95: [number, number];
  rps: ModelMeanMetric;
  logloss: ModelMeanMetric;
  n: number;
}

export interface ModelTotalGoals {
  eight: ModelTotalGoalsBands;
  three: {
    top1HitRate: number;
    top1Ci95: [number, number];
    rps: ModelCiPair;
    logloss: ModelCiPair;
    n: number;
    note: string;
  };
}

export interface ModelHandicap {
  hitRate: number;
  hitCi95: [number, number];
  n: number;
  rpsBootstrapMean: number;
  rpsBootstrapCi95: [number, number];
  lineNote: string;
}

export interface ModelLeague {
  code: string;
  name: string;
  n: number;
  wdlV1: { hitRate: number; hitCi95: [number, number] };
  wdlV11: { hitRate: number; hitCi95: [number, number] };
  top3V1: { hitRate: number; ci95: [number, number]; hits: number };
  top3V11: { hitRate: number; ci95: [number, number]; hits: number };
}

export interface ModelReplaySnapshot {
  id: string;
  m0HitRate: number;
  m0HitCi95: [number, number];
  m0Rps: number;
  scoreTop1: number;
  scoreTop3: number;
  tgTop1: number;
  handicapHitRate: number | null;
}

export interface ModelPairedDiff {
  key: string;
  label: string;
  mean: number;
  ci95: [number, number];
  excludesZero: boolean;
}

export interface ModelPromotionGate {
  gate: string;
  result: string;
  note: string;
  blocksPromotion: boolean;
}

export interface ModelContractState {
  version: string;
  state: string;
  blockers: { id: string; note: string; status: string }[];
  fourTracks: {
    M0: { definition: string; status: string };
    M1: { definition: string; status: string };
    M2: { definition: string; status: string };
    M3: { definition: string; status: string };
    candidateNote: string;
  };
  currentModel: { id: string; label: string; status: string; frozen: string };
  candidateModel: { id: string; label: string; status: string; frozen: string };
  prospective: { state: string; note: string; requires: string[] };
  samples: {
    backtest: {
      n: number;
      dates: string;
      seasons: { season2025_26: number; season2026_27: number };
      perLeague: { code: string; n: number }[];
      warmupNote: string;
      verification: string;
      /** "2026-12-02 01:33", regex-extracted from the verification string. */
      verificationTime: string;
      /** "2024-25", regex-extracted from the warm-up note. */
      warmupSeason: string;
    };
    replay: {
      n: number;
      window: string;
      sameSampleAs: string;
      snapshots: string[];
      finalReplayEqualsFinal: string;
      verification: string;
    };
    separationRule: string;
  };
  rules: string[];
  calibration: {
    method: string;
    verdict: string;
    diagnosticOnly: string;
    V1: ModelCalibrationVersion;
    V11: ModelCalibrationVersion;
  };
  wdl: {
    V1: { M0: ModelWdlTrack; M1: ModelWdlTrack; M2: ModelWdlTrack; M3: ModelWdlTrack };
    V11: { M0: ModelWdlTrack };
    baselines: {
      alwaysHome: { hitRate: number; hitCi95: [number, number]; n: number };
      uniform: { rps: ModelCiPair; brier: ModelCiPair; logloss: ModelCiPair };
    };
    /** Old 1A calibre rate + GPT-argmax correction, regex-extracted from
     * the frozen calibre strings (Step 6 wording_rule precedent). */
    calibreOld: { rate: number; correctionMatches: number; correctionPoints: number };
  };
  ciMethods: {
    hitRates: string;
    frozenMean: string;
    frozenMeanNote: string;
    pairedBootstrap: string;
    pairedBootstrapSharedIndex: string;
    pairedBootstrapFrozenNote: string;
    supplementary: string;
    notIndependentNote: string;
  };
  score31: { V1: ModelScore31; V11: ModelScore31 };
  totalGoals: { V1: ModelTotalGoals; V11: ModelTotalGoals };
  handicap: { V1: ModelHandicap; V11: ModelHandicap };
  perLeague: ModelLeague[];
  mcnemar: {
    bothHit: number;
    v1Only: number;
    v11Only: number;
    neither: number;
    net: number;
    pExact: number;
    alpha: number;
    verdict: string;
  };
  pairedBootstrap1C: {
    verdict: string;
    wdlRps: ModelPairedDiff;
    wdlLogloss: ModelPairedDiff;
    score31Logloss: ModelPairedDiff;
  };
  pairedBootstrapPage6: {
    method: string;
    verdict: string;
    sourceFile: string;
    sourceSha256: string;
    diffs: ModelPairedDiff[];
  };
  replay: {
    note: string;
    snapshots: ModelReplaySnapshot[];
  };
  halfFull: {
    status: string;
    alphaHome: number;
    alphaAway: number;
    fitSample: { nExplicitHt: number; nWithoutHt: number; halfTimeGoals: number; fullTimeGoals: number; source: string };
    testLabels: { n: number; withHtLabels: number; bySource: { OF: number; FD: number }; note: string };
    marginalMaxDev: number;
    replayTop1: { v1HitRate: number; v11HitRate: number; note: string };
    nineClass: {
      V1: { brier: ModelBootstrapOnly; logloss: ModelBootstrapOnly };
      V11: { brier: ModelBootstrapOnly; logloss: ModelBootstrapOnly };
      pairedDiffBrier: ModelPairedDiff;
      pairedDiffLogloss: ModelPairedDiff;
      note: string;
    };
  };
  promotion: { gates: ModelPromotionGate[]; rule: string; verdict: string };
  thresholds: { rule: string; evidenceInsufficient: string; rollback: string };
  stateMachine: { apiStates: string[]; pageStates: string[]; note: string };
  productionFields: {
    updateTimeSplitRule: string;
    fieldsAllNull: boolean;
    publishingAllowed: boolean;
    statusEnum: string[];
    listValidityHours: number;
    freshnessBusinessRuleNote: string;
    whenStale: { historyViewable: boolean; predictionsRefused: boolean; publishingBarred: boolean };
  };
}

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function dataDir(): string {
  const dir = path.join(process.cwd(), "..", "data");
  if (!existsSync(path.join(dir, "status.json"))) {
    throw new Error(
      `frozen data dir not found: expected ../data/status.json next to the ` +
        `Next.js app (cwd=${process.cwd()}); the repo-root data/ dir is the ` +
        `single source of frozen data (r2 §1.2)`,
    );
  }
  return dir;
}

function manifestPath(): string {
  const p = path.join(process.cwd(), "data", "batch_manifest.json");
  if (!existsSync(p)) {
    throw new Error(`batch manifest not found: ${p}`);
  }
  return p;
}

function readJsonFile(filePath: string, label: string): { raw: Buffer; json: unknown } {
  let raw: Buffer;
  try {
    raw = readFileSync(filePath);
  } catch {
    throw new Error(`frozen data unreadable: ${label} (${filePath})`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new Error(`frozen data is not valid JSON: ${label} (${filePath})`);
  }
  return { raw, json };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * UI fix 2026-12-03 (round 4, issue 7): parse status.json.uncovered_on_sale
 * (on-sale matches the batch did not predict, with reasons). Optional:
 * batches generated before the field existed have none and parse as [].
 * When present, every entry is shape-checked — fail-closed on malformed
 * data, like the rest of this file's parsing.
 */
function parseUncoveredOnSale(v: unknown): UncoveredOnSale[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) {
    throw new Error("status.json uncovered_on_sale must be an array");
  }
  return v.map((e) => {
    if (!isRecord(e)) {
      throw new Error("status.json uncovered_on_sale entries must be objects");
    }
    const sn = e.sporttery_number;
    const m = e.match;
    const l = e.league;
    const r = e.reason;
    const ap = e.already_predicted;
    if (
      typeof sn !== "string" || sn === "" ||
      typeof m !== "string" || m === "" ||
      typeof l !== "string" || l === "" ||
      typeof r !== "string" || r === "" ||
      typeof ap !== "boolean"
    ) {
      throw new Error("status.json uncovered_on_sale entry has a malformed field");
    }
    return { sportteryNumber: sn, match: m, league: l, reason: r, alreadyPredicted: ap };
  });
}

/**
 * match_id format validation — TS mirror of src/match_detail.py
 * validate_match_id() and web/match.html validateMatchId(), MINUS the
 * team-league membership check: the static site does not embed the
 * 184-team registry (match_detail_contract.json routing note: the
 * membership check is server-side only). Membership is enforced by
 * frozen-list membership itself — a slug only exists if it is in the
 * official on-sale list (generateStaticParams enumerates exactly that).
 * League codes (extended 2026-12-03 for the Stage-1 supplementary Elo,
 * extended again 2026-12-25 fast lane): the original five
 * (ENG1/ESP1/ITA1/GER1/FRA1) plus NED1 (Eredivisie), GER2 (2. Bundesliga),
 * NOR1 (Eliteserien), ENG2 (Championship), POR1 (Primeira Liga),
 * NED2 (Eerste Divisie), FRA2 (Ligue 2), and the cup domestic codes
 * DEN1/SRB1/TUR1/CRO1/SWE1/FIN1/BEL1/KAZ1/GIB1.
 * Team ids T001-T184 (121 original + T122-T129 Stage-1 supplementary +
 * T130-T183 fast-lane supplementary + T184 Lincoln Red Imps follow-up;
 * West Ham/Burnley/Wolves/Southampton/Montpellier reuse existing ids).
 */
export function validateMatchId(
  raw: unknown,
): { ok: true; id: string } | { ok: false; reason: string } {
  if (typeof raw !== "string") return { ok: false, reason: "match_id is not a string" };
  if (raw === "") return { ok: false, reason: "match_id is empty" };
  if (raw.length > 64) return { ok: false, reason: "match_id too long (>64 chars)" };
  if (/%[0-9A-Fa-f]{2}/.test(raw)) {
    return {
      ok: false,
      reason: "match_id still contains a %XX escape after one decode (double-encoded or undecoded input rejected)",
    };
  }
  if (/[\s/\\]/.test(raw) || raw.includes("..") || [...raw].some((c) => c.charCodeAt(0) < 32)) {
    return { ok: false, reason: "match_id contains whitespace, control characters or a path separator" };
  }
  const m = /^(ENG1|ESP1|ITA1|GER1|FRA1|NED1|GER2|NOR1|ENG2|POR1|NED2|FRA2|DEN1|SRB1|TUR1|CRO1|SWE1|FIN1|BEL1|KAZ1|GIB1):(\d{4})-(\d{2}):(T\d{3}):(T\d{3})$/.exec(raw);
  if (!m) {
    return {
      ok: false,
      reason: "match_id format must be {LEAGUE_ID}:{season}:{home_id}:{away_id} (e.g. ENG1:2026-27:T024:T027)",
    };
  }
  const [, , yyyy, yy, home, away] = m;
  if (parseInt(yy, 10) !== (parseInt(yyyy, 10) + 1) % 100) {
    return { ok: false, reason: `season arithmetic mismatch: ${yyyy}-${yy} is not a consecutive season` };
  }
  for (const team of [home, away]) {
    const n = parseInt(team.slice(1), 10);
    if (n < 1 || n > 184) {
      return { ok: false, reason: `team id out of registry range T001-T184: ${team}` };
    }
  }
  if (home === away) return { ok: false, reason: "home and away team ids are identical" };
  return { ok: true, id: raw };
}

let cached: FrozenData | null = null;

/**
 * Load + validate the whole frozen batch. Throws on any problem (missing
 * file, bad JSON, missing field, unknown status value, SHA mismatch
 * against the manifest, malformed match entry). Called during static
 * prerender, so a throw fails the build — fail-closed by design.
 */
export function getFrozenData(): FrozenData {
  if (cached) return cached;
  const dir = dataDir();

  const manifestFile = manifestPath();
  const manifestRaw = readFileSync(manifestFile);
  const manifestSha = sha256Hex(manifestRaw);
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestRaw.toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new Error(`batch manifest is not valid JSON: ${manifestFile}`);
  }
  if (typeof manifest.batch_id !== "string" || manifest.batch_id === "") {
    throw new Error(`batch manifest has no batch_id: ${manifestFile}`);
  }
  if (typeof manifest.status_sha256 !== "string") {
    throw new Error(`batch manifest has no status_sha256: ${manifestFile}`);
  }
  const manifestContracts = manifest.contracts;
  if (!Array.isArray(manifestContracts)) {
    throw new Error(`batch manifest has no contracts list: ${manifestFile}`);
  }
  const expected = new Map<string, ContractMeta>();
  for (const c of manifestContracts) {
    if (!isRecord(c) || typeof c.file !== "string" || typeof c.sha256 !== "string") {
      throw new Error(`batch manifest has a malformed contract entry: ${manifestFile}`);
    }
    expected.set(c.file, {
      file: c.file,
      contract_id: typeof c.contract_id === "string" ? c.contract_id : "",
      version: typeof c.version === "string" ? c.version : "",
      interface: typeof c.interface === "string" ? c.interface : null,
      state: typeof c.state === "string" ? c.state : "",
      sha256: c.sha256,
    });
  }

  const checkFile = (rel: string, label: string): { raw: Buffer; json: unknown } => {
    const { raw, json } = readJsonFile(path.join(dir, rel), label);
    const sum = sha256Hex(raw);
    const want = rel === "status.json" ? manifest.status_sha256 : expected.get(`data/${rel}`)?.sha256;
    if (typeof want !== "string" || sum !== want) {
      throw new Error(
        `frozen data SHA mismatch: ${label} sha256=${sum}, manifest expects ${String(want)} — ` +
          `refusing to build on tampered or out-of-batch data`,
      );
    }
    return { raw, json };
  };

  // status.json
  const { json: statusJson } = checkFile("status.json", "status.json");
  if (!isRecord(statusJson)) throw new Error("status.json must be a JSON object");
  const statusValue = statusJson.status;
  if (typeof statusValue !== "string" || !(API_STATES as readonly string[]).includes(statusValue)) {
    throw new Error(`status.json has unknown status value: ${JSON.stringify(statusValue)}`);
  }
  if (typeof statusJson.date !== "string" || statusJson.date === "") {
    throw new Error("status.json has no date");
  }
  if (typeof statusJson.state !== "string" || statusJson.state === "") {
    throw new Error("status.json has no state");
  }
  if (!Array.isArray(statusJson.matches)) {
    throw new Error("status.json matches must be an array");
  }
  const status: FrozenStatus = {
    date: statusJson.date,
    state: statusJson.state,
    status: statusValue as ApiState,
    reason: typeof statusJson.reason === "string" ? statusJson.reason : null,
    detail: typeof statusJson.detail === "string" ? statusJson.detail : null,
    matches: statusJson.matches,
    uncoveredOnSale: parseUncoveredOnSale(statusJson.uncovered_on_sale),
  };

  // 5 contracts: presence, metadata, SHA (already checked above).
  const contracts: ContractMeta[] = [];
  let picksJson: unknown = null;
  let homepageJson: unknown = null;
  let historyJson: unknown = null;
  let modelJson: unknown = null;
  for (const file of FROZEN_CONTRACT_FILES) {
    const { json } = checkFile(file, file);
    if (!isRecord(json)) throw new Error(`${file} must be a JSON object`);
    if (file === "picks_contract.json") picksJson = json;
    if (file === "homepage_contract.json") homepageJson = json;
    if (file === "history_contract.json") historyJson = json;
    if (file === "model_quality_contract.json") modelJson = json;
    const meta = expected.get(`data/${file}`);
    if (!meta) throw new Error(`batch manifest has no entry for data/${file}`);
    if (typeof json.contract_id !== "string" || json.contract_id !== meta.contract_id) {
      throw new Error(`${file} contract_id mismatch: got ${JSON.stringify(json.contract_id)}, manifest expects ${meta.contract_id}`);
    }
    if (typeof json.version !== "string" || json.version !== meta.version) {
      throw new Error(`${file} version mismatch: got ${JSON.stringify(json.version)}, manifest expects ${meta.version}`);
    }
    if (typeof json.state !== "string" || json.state !== meta.state) {
      throw new Error(`${file} state mismatch: got ${JSON.stringify(json.state)}, manifest expects ${meta.state}`);
    }
    contracts.push(meta);
  }

  // Picks contract state: strict parse of the already SHA-checked
  // picks_contract.json. Any malformed field fails the build.
  if (!isRecord(picksJson)) throw new Error("picks_contract.json must be a JSON object");
  const reqStr = (obj: Record<string, unknown>, key: string): string => {
    const v = obj[key];
    if (typeof v !== "string" || v === "") throw new Error(`picks_contract.json.${key} must be a non-empty string`);
    return v;
  };
  const optStr = (obj: Record<string, unknown>, key: string): string | null => {
    const v = obj[key];
    if (v === null || v === undefined) return null;
    if (typeof v !== "string") throw new Error(`picks_contract.json.${key} must be a string or null`);
    return v;
  };
  const reqNum = (obj: Record<string, unknown>, key: string): number => {
    const v = obj[key];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`picks_contract.json.${key} must be a finite number`);
    return v;
  };
  const reqStrArr = (obj: Record<string, unknown>, key: string): string[] => {
    const v = obj[key];
    if (!Array.isArray(v) || v.some((e) => typeof e !== "string")) {
      throw new Error(`picks_contract.json.${key} must be an array of strings`);
    }
    return v as string[];
  };
  const currentState = picksJson.current_state;
  if (!isRecord(currentState)) throw new Error("picks_contract.json.current_state must be an object");
  const blockersRaw = currentState.blockers;
  if (!Array.isArray(blockersRaw)) throw new Error("picks_contract.json.current_state.blockers must be an array");
  const blockers: PicksBlocker[] = blockersRaw.map((b, i) => {
    if (!isRecord(b)) throw new Error(`picks_contract.json.current_state.blockers[${i}] must be an object`);
    return { id: reqStr(b, "id"), note: reqStr(b, "note"), status: reqStr(b, "status") };
  });
  const gatesRaw = picksJson.hard_gates_for_recommendations;
  if (!Array.isArray(gatesRaw)) throw new Error("picks_contract.json.hard_gates_for_recommendations must be an array");
  const hardGates: PicksGate[] = gatesRaw.map((g, i) => {
    if (!isRecord(g)) throw new Error(`picks_contract.json.hard_gates_for_recommendations[${i}] must be an object`);
    return { id: reqStr(g, "id"), gate: reqStr(g, "gate"), status: reqStr(g, "status") };
  });
  const admission = picksJson.track_admission;
  if (!isRecord(admission)) throw new Error("picks_contract.json.track_admission must be an object");
  const picks: PicksContractState = {
    version: reqStr(picksJson, "version"),
    state: reqStr(picksJson, "state"),
    status: reqStr(currentState, "status"),
    abstentionReason: optStr(currentState, "abstention_reason"),
    publishableRecommendations: reqNum(currentState, "publishable_recommendations"),
    recommendationStatus: reqStr(currentState, "recommendation_status"),
    verifiedOnSaleMatches: reqNum(currentState, "verified_on_sale_matches"),
    blockers,
    hardGates,
    admittedNow: reqStrArr(admission, "admitted_now"),
    permittedTrackAfterAllGatesMet: optStr(admission, "permitted_track_after_all_gates_met"),
    rules: reqStrArr(picksJson, "rules"),
    whenGatesUnmet: reqStr(picksJson, "when_gates_unmet"),
  };

  // Homepage contract state: strict parse of the already SHA-checked
  // homepage_contract.json. Any malformed field fails the build.
  if (!isRecord(homepageJson)) throw new Error("homepage_contract.json must be a JSON object");
  if (reqStr(homepageJson, "contract_id") !== "HOMEPAGE_CONTRACT") {
    throw new Error(`homepage_contract.json contract_id must be HOMEPAGE_CONTRACT`);
  }
  const fourQuestions = homepageJson.four_questions;
  if (!isRecord(fourQuestions)) throw new Error("homepage_contract.json.four_questions must be an object");
  const listUsableRaw = fourQuestions.official_list_usable;
  if (!isRecord(listUsableRaw)) throw new Error("homepage_contract.json.four_questions.official_list_usable must be an object");
  const wordingRule = reqStr(listUsableRaw, "wording_rule");
  const wordingMatch = /^Write '([^']+)'/.exec(wordingRule);
  if (!wordingMatch) {
    throw new Error("homepage_contract.json wording_rule must start with Write '<sentence>'");
  }
  const modelStateRaw = fourQuestions.model_state;
  if (!isRecord(modelStateRaw)) throw new Error("homepage_contract.json.four_questions.model_state must be an object");
  const verifiedHistoryRaw = modelStateRaw.verified_history;
  if (!isRecord(verifiedHistoryRaw)) throw new Error("homepage_contract.json.four_questions.model_state.verified_history must be an object");
  const homeBlockersQ = fourQuestions.blockers;
  if (!isRecord(homeBlockersQ)) throw new Error("homepage_contract.json.four_questions.blockers must be an object");
  const homeBlockersRaw = homeBlockersQ.remaining;
  if (!Array.isArray(homeBlockersRaw)) throw new Error("homepage_contract.json.four_questions.blockers.remaining must be an array");
  const remaining: HomepageBlocker[] = homeBlockersRaw.map((b, i) => {
    if (!isRecord(b)) throw new Error(`homepage_contract.json.four_questions.blockers.remaining[${i}] must be an object`);
    return { id: reqStr(b, "id"), note: reqStr(b, "note"), status: reqStr(b, "status") };
  });
  const shortcutsRaw = homepageJson.shortcuts;
  if (!Array.isArray(shortcutsRaw)) throw new Error("homepage_contract.json.shortcuts must be an array");
  const shortcuts: HomepageShortcut[] = shortcutsRaw.map((s, i) => {
    if (!isRecord(s)) throw new Error(`homepage_contract.json.shortcuts[${i}] must be an object`);
    const page = s.page;
    if (typeof page !== "number" || !Number.isFinite(page)) {
      throw new Error(`homepage_contract.json.shortcuts[${i}].page must be a finite number`);
    }
    return { href: reqStr(s, "href"), label: reqStr(s, "label"), page };
  });
  const productionFields = homepageJson.production_interface_fields;
  if (!isRecord(productionFields)) throw new Error("homepage_contract.json.production_interface_fields must be an object");
  const freshnessRaw = productionFields.freshness_thresholds;
  if (!isRecord(freshnessRaw)) throw new Error("homepage_contract.json.production_interface_fields.freshness_thresholds must be an object");
  const statusEnumRaw = productionFields.status_enum;
  if (!Array.isArray(statusEnumRaw) || statusEnumRaw.some((e) => typeof e !== "string")) {
    throw new Error("homepage_contract.json.production_interface_fields.status_enum must be an array of strings");
  }
  for (const s of API_STATES) {
    if (!(statusEnumRaw as string[]).includes(s)) {
      throw new Error(`homepage_contract.json status_enum is missing ${s}`);
    }
  }
  const homepage: HomepageContractState = {
    version: reqStr(homepageJson, "version"),
    state: reqStr(homepageJson, "state"),
    listUsable: {
      question: reqStr(listUsableRaw, "question"),
      status: reqStr(listUsableRaw, "status"),
      answer: reqStr(listUsableRaw, "answer"),
      reason: reqStr(listUsableRaw, "reason"),
      verifiedOnSaleMatches: reqNum(listUsableRaw, "verified_on_sale_matches"),
      wordingSentence: wordingMatch[1],
    },
    modelState: {
      question: reqStr(modelStateRaw, "question"),
      currentModel: reqStr(modelStateRaw, "current_model"),
      candidate: reqStr(modelStateRaw, "candidate"),
      tracks: reqStr(modelStateRaw, "tracks"),
      verifiedHistory: {
        label: reqStr(verifiedHistoryRaw, "label"),
        rate: reqStr(verifiedHistoryRaw, "v1_wdl_hit_rate"),
        sample: reqStr(verifiedHistoryRaw, "sample"),
        note: reqStr(verifiedHistoryRaw, "note"),
        source: reqStr(verifiedHistoryRaw, "source"),
      },
    },
    blockers: {
      question: reqStr(homeBlockersQ, "question"),
      remaining,
      liftedNote: reqStr(homeBlockersQ, "lifted_note"),
    },
    shortcuts,
    rules: reqStrArr(homepageJson, "rules"),
    freshness: {
      listValidityHours: reqNum(freshnessRaw, "list_validity_hours"),
      rule: reqStr(freshnessRaw, "rule"),
      businessRuleNote: reqStr(freshnessRaw, "business_rule_note"),
    },
  };

  // History contract state: strict parse of the already SHA-checked
  // history_contract.json. Any malformed field fails the build.
  if (!isRecord(historyJson)) throw new Error("history_contract.json must be a JSON object");
  if (reqStr(historyJson, "contract_id") !== "HISTORY_CONTRACT") {
    throw new Error("history_contract.json contract_id must be HISTORY_CONTRACT");
  }
  if (reqStr(historyJson, "state") !== "REPLAY_ONLY_NON_PRODUCTION") {
    throw new Error("history_contract.json state must be REPLAY_ONLY_NON_PRODUCTION");
  }
  const reqPair = (obj: Record<string, unknown>, key: string): [number, number] => {
    const v = obj[key];
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      v.some((e) => typeof e !== "number" || !Number.isFinite(e))
    ) {
      throw new Error(`history_contract.json.${key} must be a [number, number] pair`);
    }
    return v as [number, number];
  };
  const reqTriple = (obj: Record<string, unknown>, key: string): HistoryTriple => {
    const v = obj[key];
    if (
      !Array.isArray(v) ||
      v.length !== 3 ||
      v.some((e) => typeof e !== "number" || !Number.isFinite(e))
    ) {
      throw new Error(`history_contract.json.${key} must be a [mean, lo, hi] triple`);
    }
    const [mean, lo, hi] = v as number[];
    if (lo > mean || mean > hi) {
      throw new Error(`history_contract.json.${key} is not ordered [mean, lo, hi]: ${JSON.stringify(v)}`);
    }
    return [mean, lo, hi];
  };
  const reqRate = (obj: Record<string, unknown>, key: string): number => {
    const v = reqNum(obj, key);
    if (v < 0 || v > 1) throw new Error(`history_contract.json.${key} must be a rate in [0, 1]`);
    return v;
  };
  const reqSha = (obj: Record<string, unknown>, key: string): string => {
    const v = reqStr(obj, key);
    if (!/^[0-9a-f]{64}$/.test(v)) throw new Error(`history_contract.json.${key} must be a 64-hex SHA-256`);
    return v;
  };
  const parseWdlTrack = (raw: unknown, label: string): HistoryWdlTrack => {
    if (!isRecord(raw)) throw new Error(`history_contract.json ${label} must be an object`);
    const n = reqNum(raw, "n");
    if (n !== 100) throw new Error(`history_contract.json ${label}.n must be 100`);
    return {
      hitRate: reqRate(raw, "hit_rate"),
      hitCi95: reqPair(raw, "hit_ci95"),
      hitCreditSplit: reqNum(raw, "hit_credit_split"),
      n,
      rps: reqTriple(raw, "rps"),
      logloss: reqTriple(raw, "logloss"),
      brier: reqTriple(raw, "brier"),
    };
  };
  const parseScore31 = (raw: unknown, label: string): HistoryScore31 => {
    if (!isRecord(raw)) throw new Error(`history_contract.json ${label} must be an object`);
    const n = reqNum(raw, "n");
    if (n !== 100) throw new Error(`history_contract.json ${label}.n must be 100`);
    return {
      top1HitRate: reqRate(raw, "top1_hit_rate"),
      top1Ci95: reqPair(raw, "top1_ci95"),
      top1CreditSplit: reqNum(raw, "top1_credit_split"),
      top3HitRate: reqRate(raw, "top3_hit_rate"),
      top3Ci95: reqPair(raw, "top3_ci95"),
      top3Hits: reqNum(raw, "top3_hits"),
      brier: reqTriple(raw, "brier"),
      logloss: reqTriple(raw, "logloss"),
      n,
    };
  };
  const sampleRaw = historyJson.sample;
  if (!isRecord(sampleRaw)) throw new Error("history_contract.json.sample must be an object");
  const dateRangeRaw = sampleRaw.date_range;
  if (
    !Array.isArray(dateRangeRaw) ||
    dateRangeRaw.length !== 2 ||
    dateRangeRaw.some((e) => typeof e !== "string")
  ) {
    throw new Error("history_contract.json.sample.date_range must be a [string, string] pair");
  }
  const sample = {
    dateRange: dateRangeRaw as [string, string],
    nMatches: reqNum(sampleRaw, "n_matches"),
    state: reqStr(sampleRaw, "state"),
    warning: reqStr(sampleRaw, "warning"),
    definition: reqStr(sampleRaw, "definition"),
  };
  if (sample.nMatches !== 100) throw new Error("history_contract.json.sample.n_matches must be 100");
  if (sample.state !== "REPLAY_ONLY") throw new Error("history_contract.json.sample.state must be REPLAY_ONLY");

  const EXPECTED_SNAPSHOTS = [
    "EARLY_V1",
    "EARLY_V1.1",
    "FINAL_V1",
    "FINAL_V1.1",
    "FINAL_REPLAY_V1",
    "FINAL_REPLAY_V1.1",
  ];
  const snapshotsRaw = historyJson.snapshots;
  if (!Array.isArray(snapshotsRaw) || snapshotsRaw.length !== 6) {
    throw new Error("history_contract.json.snapshots must be an array of exactly 6 snapshots");
  }
  const snapshots: HistorySnapshot[] = snapshotsRaw.map((s, i) => {
    if (!isRecord(s)) throw new Error(`history_contract.json.snapshots[${i}] must be an object`);
    const id = reqStr(s, "snapshot_id");
    if (id !== EXPECTED_SNAPSHOTS[i]) {
      throw new Error(`history_contract.json.snapshots[${i}].snapshot_id must be ${EXPECTED_SNAPSHOTS[i]}, got ${id}`);
    }
    const kind = reqStr(s, "snapshot_kind");
    if (kind !== "EARLY" && kind !== "FINAL" && kind !== "FINAL_REPLAY") {
      throw new Error(`history_contract.json.snapshots[${i}].snapshot_kind must be EARLY/FINAL/FINAL_REPLAY`);
    }
    const modelVersion = reqStr(s, "model_version");
    if (modelVersion !== "INTERNAL_ELO_V1" && modelVersion !== "INTERNAL_ELO_V1.1") {
      throw new Error(`history_contract.json.snapshots[${i}].model_version is not a known model`);
    }
    if (reqStr(s, "freeze_coverage") !== "100/100" || reqStr(s, "settlement_coverage") !== "100/100") {
      throw new Error(`history_contract.json.snapshots[${i}] coverage must be 100/100`);
    }
    const metrics = s.metrics;
    if (!isRecord(metrics)) throw new Error(`history_contract.json.snapshots[${i}].metrics must be an object`);
    // EARLY snapshots carry no M1/M2/M3/handicap keys at all; FINAL and
    // FINAL_REPLAY carry all of them. Any other combination is a
    // contract change and fails the build instead of silently rendering
    // a half-populated table.
    const trackKeys = ["M1_market_implied", "M2_fusion_50_50", "M3_fusion_22_78", "handicap"];
    for (const k of trackKeys) {
      const present = metrics[k] !== undefined;
      if (kind === "EARLY" && present) {
        throw new Error(`history_contract.json.snapshots[${i}] is EARLY but carries ${k}`);
      }
      if (kind !== "EARLY" && !present) {
        throw new Error(`history_contract.json.snapshots[${i}] is ${kind} but lacks ${k}`);
      }
    }
    const parseHandicap = (raw: unknown): HistoryHandicap => {
      if (!isRecord(raw)) throw new Error(`history_contract.json.snapshots[${i}].handicap must be an object`);
      const n = reqNum(raw, "n");
      if (n !== 100) throw new Error(`history_contract.json.snapshots[${i}].handicap.n must be 100`);
      return {
        hitRate: reqRate(raw, "hit_rate"),
        hitCi95: reqPair(raw, "hit_ci95"),
        hitCreditSplit: reqNum(raw, "hit_credit_split"),
        n,
      };
    };
    return {
      snapshotId: id,
      snapshotKind: kind,
      modelVersion,
      freezeFile: reqStr(s, "freeze_file"),
      freezeSha256: reqSha(s, "freeze_sha256"),
      settlementFile: reqStr(s, "settlement_file"),
      settlementSha256: reqSha(s, "settlement_sha256"),
      freezeCoverage: "100/100",
      settlementCoverage: "100/100",
      m0: parseWdlTrack(metrics.M0_pure_model, `snapshots[${i}].M0_pure_model`),
      m1: kind === "EARLY" ? null : parseWdlTrack(metrics.M1_market_implied, `snapshots[${i}].M1_market_implied`),
      m2: kind === "EARLY" ? null : parseWdlTrack(metrics.M2_fusion_50_50, `snapshots[${i}].M2_fusion_50_50`),
      m3: kind === "EARLY" ? null : parseWdlTrack(metrics.M3_fusion_22_78, `snapshots[${i}].M3_fusion_22_78`),
      score31: parseScore31(metrics.score31, `snapshots[${i}].score31`),
      totalGoals: (() => {
        const tg = metrics.total_goals_8;
        if (!isRecord(tg)) throw new Error(`history_contract.json.snapshots[${i}].total_goals_8 must be an object`);
        const n = reqNum(tg, "n");
        if (n !== 100) throw new Error(`history_contract.json.snapshots[${i}].total_goals_8.n must be 100`);
        return {
          top1HitRate: reqRate(tg, "top1_hit_rate"),
          top1Ci95: reqPair(tg, "top1_ci95"),
          top1CreditSplit: reqNum(tg, "top1_credit_split"),
          n,
        };
      })(),
      handicap: kind === "EARLY" ? null : parseHandicap(metrics.handicap),
    };
  });

  // Settlement linkage: file-level, per snapshot — the settlement file
  // and the source snapshot SHA must agree with the snapshot registry.
  const linkageRaw = historyJson.settlement_linkage;
  if (!isRecord(linkageRaw)) throw new Error("history_contract.json.settlement_linkage must be an object");
  const linkagePer = linkageRaw.per_snapshot;
  if (!Array.isArray(linkagePer) || linkagePer.length !== 6) {
    throw new Error("history_contract.json.settlement_linkage.per_snapshot must have 6 entries");
  }
  linkagePer.forEach((entry, i) => {
    if (!isRecord(entry)) throw new Error(`history_contract.json.settlement_linkage.per_snapshot[${i}] must be an object`);
    const snap = snapshots[i];
    if (reqStr(entry, "snapshot_id") !== snap.snapshotId) {
      throw new Error(`settlement linkage[${i}] snapshot_id does not match the snapshot registry`);
    }
    if (reqStr(entry, "settlement_file") !== snap.settlementFile) {
      throw new Error(`settlement linkage[${i}] settlement_file does not match the snapshot registry`);
    }
    if (reqSha(entry, "settlement_sha256") !== snap.settlementSha256) {
      throw new Error(`settlement linkage[${i}] settlement_sha256 does not match the snapshot registry`);
    }
    if (reqSha(entry, "source_snapshot_sha256") !== snap.freezeSha256) {
      throw new Error(`settlement linkage[${i}] source_snapshot_sha256 does not match the snapshot freeze SHA`);
    }
  });

  const perMatchRaw = historyJson.per_match_listing;
  if (!isRecord(perMatchRaw)) throw new Error("history_contract.json.per_match_listing must be an object");
  if (reqNum(perMatchRaw, "n_rows") !== 100) {
    throw new Error("history_contract.json.per_match_listing.n_rows must be 100");
  }
  if (reqStr(perMatchRaw, "snapshot_id") !== "FINAL_REPLAY_V1") {
    throw new Error("history_contract.json.per_match_listing.snapshot_id must be FINAL_REPLAY_V1");
  }
  if (reqNum(perMatchRaw, "exact_ties") !== 0) {
    throw new Error("history_contract.json.per_match_listing.exact_ties must be 0");
  }
  const creditRaw = perMatchRaw.credit_sums;
  if (!isRecord(creditRaw)) throw new Error("history_contract.json.per_match_listing.credit_sums must be an object");
  const creditSums = {
    wdlM0: reqNum(creditRaw, "wdl_m0"),
    score31Top1: reqNum(creditRaw, "score31_top1"),
    score31Top3: reqNum(creditRaw, "score31_top3"),
    totalGoalsTop1: reqNum(creditRaw, "total_goals_top1"),
  };
  if (
    creditSums.wdlM0 !== 51.0 ||
    creditSums.score31Top1 !== 12.0 ||
    creditSums.score31Top3 !== 28.0 ||
    creditSums.totalGoalsTop1 !== 20.0
  ) {
    throw new Error(`history_contract.json credit_sums are not 51.0/12.0/28.0/20.0: ${JSON.stringify(creditSums)}`);
  }
  const displayRaw = perMatchRaw.display_mapping;
  if (!isRecord(displayRaw)) throw new Error("history_contract.json.per_match_listing.display_mapping must be an object");
  const displayColumns = displayRaw.display_columns;
  if (
    !Array.isArray(displayColumns) ||
    displayColumns.length !== 9 ||
    displayColumns.some((e) => typeof e !== "string")
  ) {
    throw new Error("history_contract.json display_mapping.display_columns must be 9 strings");
  }
  const perMatch = {
    nRows: 100,
    snapshotId: "FINAL_REPLAY_V1",
    exactTies: 0,
    creditSums,
    displayColumns: displayColumns as string[],
    note: reqStr(perMatchRaw, "note"),
  };

  const suppRaw = historyJson.supplementary_metrics;
  if (!isRecord(suppRaw)) throw new Error("history_contract.json.supplementary_metrics must be an object");
  const suppPer = suppRaw.per_snapshot;
  if (!Array.isArray(suppPer) || suppPer.length !== 6) {
    throw new Error("history_contract.json.supplementary_metrics.per_snapshot must have 6 entries");
  }
  const supplementary: HistorySupplementary[] = suppPer.map((entry, i) => {
    if (!isRecord(entry)) throw new Error(`history_contract.json supplementary per_snapshot[${i}] must be an object`);
    if (reqStr(entry, "snapshot_id") !== EXPECTED_SNAPSHOTS[i]) {
      throw new Error(`supplementary per_snapshot[${i}] snapshot_id must be ${EXPECTED_SNAPSHOTS[i]}`);
    }
    const tgRps = entry.total_goals_rps;
    if (!isRecord(tgRps)) throw new Error(`supplementary per_snapshot[${i}].total_goals_rps must be an object`);
    const hdRps = entry.handicap_rps;
    if (!isRecord(hdRps)) throw new Error(`supplementary per_snapshot[${i}].handicap_rps must be an object`);
    const score31supp = entry.score31;
    if (!isRecord(score31supp)) throw new Error(`supplementary per_snapshot[${i}].score31 must be an object`);
    const brierFrozen = reqNum(score31supp, "brier_frozen");
    const brierRecomputed = reqNum(score31supp, "brier_recomputed");
    const llFrozen = reqNum(score31supp, "logloss_frozen");
    const llRecomputed = reqNum(score31supp, "logloss_recomputed");
    if (Math.abs(brierRecomputed - brierFrozen) > 0.001 || Math.abs(llRecomputed - llFrozen) > 0.001) {
      throw new Error(`supplementary per_snapshot[${i}] score31 recomputation deviates from frozen by >0.001`);
    }
    let handicapRps: { value: number; ci95: [number, number] } | null = null;
    let handicapReason: string | null = null;
    if (hdRps.status === "NOT_AVAILABLE") {
      handicapReason = reqStr(hdRps, "reason");
    } else {
      handicapRps = { value: reqNum(hdRps, "value"), ci95: reqPair(hdRps, "ci95_bootstrap") };
    }
    return {
      snapshotId: EXPECTED_SNAPSHOTS[i],
      totalGoalsRps: { value: reqNum(tgRps, "value"), ci95: reqPair(tgRps, "ci95_bootstrap") },
      handicapRps,
      handicapReason,
      score31BrierFrozen: brierFrozen,
      score31BrierRecomputed: brierRecomputed,
      score31LoglossFrozen: llFrozen,
      score31LoglossRecomputed: llRecomputed,
    };
  });

  const halfRaw = historyJson.half_full_research;
  if (!isRecord(halfRaw)) throw new Error("history_contract.json.half_full_research must be an object");
  if (reqStr(halfRaw, "status") !== "RESEARCH_ONLY") {
    throw new Error("history_contract.json.half_full_research.status must be RESEARCH_ONLY");
  }
  const halfNote = reqStr(halfRaw, "note");
  const alphaMatch = /alpha_home=([0-9.]+),\s*alpha_away=([0-9.]+)/.exec(halfNote);
  if (!alphaMatch) {
    throw new Error("history_contract.json.half_full_research.note must carry alpha_home=… and alpha_away=…");
  }
  const parseHalfModel = (raw: unknown, label: string) => {
    if (!isRecord(raw)) throw new Error(`history_contract.json.half_full_research.${label} must be an object`);
    return {
      top1HitRate: reqRate(raw, "top1_hit_rate"),
      top1CreditSplit: reqNum(raw, "top1_credit_split"),
      nWithActualHt: reqNum(raw, "n_with_actual_ht"),
    };
  };
  const halfV1 = parseHalfModel(halfRaw.v1, "v1");
  const halfV1_1 = parseHalfModel(halfRaw.v1_1, "v1_1");
  if (halfV1.nWithActualHt !== 100 || halfV1_1.nWithActualHt !== 100) {
    throw new Error("half-full research n_with_actual_ht must be 100");
  }

  const crossRaw = historyJson.cross_checks;
  if (!isRecord(crossRaw)) throw new Error("history_contract.json.cross_checks must be an object");
  const rehearsalRaw = crossRaw.rehearsal_1a;
  if (!isRecord(rehearsalRaw)) throw new Error("history_contract.json.cross_checks.rehearsal_1a must be an object");
  const auditRaw = crossRaw.reproduction_audit_6_1;
  if (!isRecord(auditRaw)) throw new Error("history_contract.json.cross_checks.reproduction_audit_6_1 must be an object");
  const manifestsRaw = crossRaw.manifests;
  if (!isRecord(manifestsRaw)) throw new Error("history_contract.json.cross_checks.manifests must be an object");
  if (reqNum(auditRaw, "max_deviation") !== 0) {
    throw new Error("history_contract.json reproduction audit max_deviation must be 0.0");
  }
  if (reqStr(auditRaw, "verdict") !== "PASS") {
    throw new Error("history_contract.json reproduction audit verdict must be PASS");
  }
  const crossChecks = {
    rehearsalFile: reqStr(rehearsalRaw, "file"),
    rehearsalSha256: reqSha(rehearsalRaw, "sha256"),
    rehearsalWdlHitRate: reqStr(rehearsalRaw, "wdl_hit_rate_both_calibres"),
    rehearsalLimitation: reqStr(rehearsalRaw, "limitation"),
    auditFile: reqStr(auditRaw, "file"),
    auditMaxDeviation: 0,
    auditScope: reqStr(auditRaw, "scope"),
    auditVerdict: "PASS",
    manifestStep6: reqSha(manifestsRaw, "step6"),
    manifestStep6_1: reqSha(manifestsRaw, "step6_1"),
  };

  const rfcRaw = historyJson.rfc3161;
  if (!isRecord(rfcRaw)) throw new Error("history_contract.json.rfc3161 must be an object");
  if (reqStr(rfcRaw, "status") !== "MISSING") {
    throw new Error("history_contract.json.rfc3161.status must be MISSING");
  }
  const replayRuleRaw = historyJson.replay_fixture_data_rule;
  if (!isRecord(replayRuleRaw)) throw new Error("history_contract.json.replay_fixture_data_rule must be an object");

  const history: HistoryContractState = {
    version: reqStr(historyJson, "version"),
    state: "REPLAY_ONLY_NON_PRODUCTION",
    sample,
    snapshots,
    perMatch,
    supplementary,
    supplementaryNote: reqStr(suppRaw, "note"),
    halfFull: {
      status: "RESEARCH_ONLY",
      note: halfNote,
      alphaHome: parseFloat(alphaMatch[1]),
      alphaAway: parseFloat(alphaMatch[2]),
      v1: halfV1,
      v1_1: halfV1_1,
    },
    settlementLinkageNote: reqStr(linkageRaw, "current_replay_state"),
    crossChecks,
    rfc3161: { status: "MISSING", note: reqStr(rfcRaw, "note") },
    updatedAtRule: reqStr(historyJson, "updated_at_rule"),
    replayRule: reqStr(replayRuleRaw, "rule"),
    rows: [],
  };

  // Derived per-match rows: extracted once from the frozen v9 history
  // page (see scripts/extract-history-rows.py). Re-validated here on
  // every build against the frozen contract and the source file SHA —
  // never trusted on its own.
  const rowsPath = path.join(process.cwd(), "data", "history_per_match_rows.json");
  const v9Path = path.join(process.cwd(), "..", "history.html");
  let v9Raw: Buffer;
  try {
    v9Raw = readFileSync(v9Path);
  } catch {
    throw new Error(`derived rows source unreadable: repo-root history.html (${v9Path})`);
  }
  const v9Sha = sha256Hex(v9Raw);
  const { json: rowsJson } = readJsonFile(rowsPath, "history_per_match_rows.json");
  if (!isRecord(rowsJson)) throw new Error("history_per_match_rows.json must be a JSON object");
  const provenance = rowsJson.provenance;
  if (!isRecord(provenance)) throw new Error("history_per_match_rows.json must carry a provenance block");
  if (provenance.source_sha256 !== v9Sha) {
    throw new Error(
      `derived rows provenance mismatch: recorded source SHA ${String(provenance.source_sha256)}, ` +
        `repo-root history.html is ${v9Sha} — re-run scripts/extract-history-rows.py`,
    );
  }
  if (provenance.contract_version !== history.version) {
    throw new Error(
      `derived rows were extracted against contract version ${String(provenance.contract_version)}, ` +
        `current history contract is ${history.version} — re-run scripts/extract-history-rows.py`,
    );
  }
  if (rowsJson.snapshot_id !== "FINAL_REPLAY_V1" || rowsJson.n_rows !== 100) {
    throw new Error("history_per_match_rows.json must be the FINAL_REPLAY_V1 listing with n_rows 100");
  }
  const rowsRaw = rowsJson.rows;
  if (!Array.isArray(rowsRaw) || rowsRaw.length !== 100) {
    throw new Error("history_per_match_rows.json rows must be an array of exactly 100 rows");
  }
  const rows: HistoryRow[] = rowsRaw.map((r, i) => {
    if (!isRecord(r)) throw new Error(`history_per_match_rows.json rows[${i}] must be an object`);
    const matchId = reqStr(r, "match_id");
    const idCheck = validateMatchId(matchId);
    if (!idCheck.ok) throw new Error(`history_per_match_rows.json rows[${i}] bad match_id: ${idCheck.reason}`);
    const date = reqStr(r, "date");
    if (date < sample.dateRange[0] || date > sample.dateRange[1]) {
      throw new Error(`history_per_match_rows.json rows[${i}] date ${date} is outside the sample range`);
    }
    if (reqStr(r, "anchor_id") !== `row-FINAL_REPLAY_V1-${matchId}`) {
      throw new Error(`history_per_match_rows.json rows[${i}] anchor_id does not match its match_id`);
    }
    const score = reqStr(r, "actual_score");
    if (!/^\d+-\d+$/.test(score)) {
      throw new Error(`history_per_match_rows.json rows[${i}] bad actual_score ${score}`);
    }
    const boolField = (key: string): boolean => {
      const v = r[key];
      if (typeof v !== "boolean") throw new Error(`history_per_match_rows.json rows[${i}].${key} must be a boolean`);
      return v;
    };
    return {
      date,
      matchId,
      anchorId: `row-FINAL_REPLAY_V1-${matchId}`,
      home: reqStr(r, "home"),
      away: reqStr(r, "away"),
      actualScore: score,
      wdlHit: boolField("wdl_m0_hit"),
      score31Top1Hit: boolField("score31_top1_hit"),
      totalGoalsTop1Hit: boolField("total_goals_top1_hit"),
    };
  });
  const rowKeys = rows.map((r) => `${r.date}|${r.matchId}`);
  const sortedKeys = [...rowKeys].sort();
  if (rowKeys.join(",") !== sortedKeys.join(",")) {
    throw new Error("history_per_match_rows.json rows are not sorted by (date, match_id)");
  }
  if (new Set(rowKeys).size !== 100) {
    throw new Error("history_per_match_rows.json rows contain duplicates");
  }
  const recomputed = {
    wdlM0: rows.filter((r) => r.wdlHit).length,
    score31Top1: rows.filter((r) => r.score31Top1Hit).length,
    totalGoalsTop1: rows.filter((r) => r.totalGoalsTop1Hit).length,
  };
  if (
    recomputed.wdlM0 !== creditSums.wdlM0 ||
    recomputed.score31Top1 !== creditSums.score31Top1 ||
    recomputed.totalGoalsTop1 !== creditSums.totalGoalsTop1
  ) {
    throw new Error(
      `derived rows credit sums ${JSON.stringify(recomputed)} do not match contract credit_sums ` +
        `${JSON.stringify(creditSums)}`,
    );
  }
  history.rows = rows;

  // Model-quality contract state: strict parse of the already
  // SHA-checked model_quality_contract.json. Any malformed field fails
  // the build. Model-local helpers carry the correct file label (the
  // shared reqStr/reqNum above say "picks_contract.json" in their
  // messages, which would mislabel a model-contract failure).
  if (!isRecord(modelJson)) throw new Error("model_quality_contract.json must be a JSON object");
  const MQ = "model_quality_contract.json";
  const mStr = (obj: Record<string, unknown>, key: string, where = MQ): string => {
    const v = obj[key];
    if (typeof v !== "string" || v === "") throw new Error(`${where}.${key} must be a non-empty string`);
    return v;
  };
  const mNum = (obj: Record<string, unknown>, key: string, where = MQ): number => {
    const v = obj[key];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}.${key} must be a finite number`);
    return v;
  };
  const mBool = (obj: Record<string, unknown>, key: string, where = MQ): boolean => {
    const v = obj[key];
    if (typeof v !== "boolean") throw new Error(`${where}.${key} must be a boolean`);
    return v;
  };
  const mStrArr = (obj: Record<string, unknown>, key: string, where = MQ): string[] => {
    const v = obj[key];
    if (!Array.isArray(v) || v.some((e) => typeof e !== "string")) {
      throw new Error(`${where}.${key} must be an array of strings`);
    }
    return v as string[];
  };
  const mPair = (v: unknown, where: string): [number, number] => {
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      typeof v[0] !== "number" ||
      typeof v[1] !== "number" ||
      !Number.isFinite(v[0]) ||
      !Number.isFinite(v[1])
    ) {
      throw new Error(`${where} must be a [number, number] pair`);
    }
    return [v[0], v[1]];
  };
  const mMean = (v: unknown, where: string): ModelMeanMetric => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return {
      value: mNum(v, "value", where),
      ci95: mPair(v.ci95, `${where}.ci95`),
      bootstrapMean: mNum(v, "bootstrap_mean", where),
      bootstrapCi95: mPair(v.bootstrap_ci95, `${where}.bootstrap_ci95`),
    };
  };
  const mCiPair = (v: unknown, where: string): ModelCiPair => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return { value: mNum(v, "value", where), ci95: mPair(v.ci95, `${where}.ci95`) };
  };
  const mBootOnly = (v: unknown, where: string): ModelBootstrapOnly => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return {
      bootstrapMean: mNum(v, "bootstrap_mean", where),
      bootstrapCi95: mPair(v.bootstrap_ci95, `${where}.bootstrap_ci95`),
    };
  };
  const mWdlTrack = (v: unknown, where: string): ModelWdlTrack => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    const credit = v.hit_credit_split;
    return {
      hitRate: mNum(v, "hit_rate", where),
      hitCi95: mPair(v.hit_ci95, `${where}.hit_ci95`),
      hitCreditSplit:
        credit === undefined || credit === null ? null : mNum(v, "hit_credit_split", where),
      n: mNum(v, "n", where),
      rps: mMean(v.rps, `${where}.rps`),
      brier: mMean(v.brier, `${where}.brier`),
      logloss: mMean(v.logloss, `${where}.logloss`),
      calibre: mStr(v, "calibre", where),
    };
  };
  const mDeciles = (v: unknown, where: string): ModelDecile[] => {
    if (!Array.isArray(v) || v.length !== 10) throw new Error(`${where} must be an array of exactly 10 deciles`);
    return v.map((d, i) => {
      if (!isRecord(d)) throw new Error(`${where}[${i}] must be an object`);
      const bin = mNum(d, "bin", `${where}[${i}]`);
      if (bin !== i + 1) throw new Error(`${where} deciles must be bins 1..10 in order, got ${bin} at position ${i}`);
      return {
        bin,
        n: mNum(d, "n", `${where}[${i}]`),
        meanPred: mNum(d, "mean_pred_p_home", `${where}[${i}]`),
        actualRate: mNum(d, "actual_home_win_rate", `${where}[${i}]`),
      };
    });
  };
  const mCalibVersion = (v: unknown, where: string): ModelCalibrationVersion => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    const deciles = mDeciles(v.deciles, `${where}.deciles`);
    const mae = mNum(v, "decile_mae", where);
    const recomputed = deciles.reduce((s, d) => s + Math.abs(d.actualRate - d.meanPred), 0) / 10;
    if (Math.abs(recomputed - mae) > 0.0001) {
      throw new Error(`${where}.decile_mae ${mae} does not match the deciles (recomputed ${recomputed.toFixed(6)})`);
    }
    return {
      intercept: mNum(v, "intercept", where),
      slope: mNum(v, "slope", where),
      mae,
      note: mStr(v, "note", where),
      deciles,
    };
  };
  const mDiff = (v: unknown, where: string, label: string): ModelPairedDiff => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    const mean = mNum(v, "mean", where);
    const ci95 = mPair(v.ci95 ?? v.ci95_percentile, `${where}.ci95`);
    return { key: where, label, mean, ci95, excludesZero: ci95[0] > 0 || ci95[1] < 0 };
  };

  if (mStr(modelJson, "contract_id") !== "MODEL_QUALITY_CONTRACT") {
    throw new Error("model_quality_contract.json contract_id must be MODEL_QUALITY_CONTRACT");
  }
  if (mStr(modelJson, "version") !== "1.1") {
    throw new Error("model_quality_contract.json version must be 1.1");
  }
  if (mStr(modelJson, "state") !== "REAL_PREDICTION") {
    throw new Error("model_quality_contract.json state must be REAL_PREDICTION");
  }
  const mqBlockersRaw = modelJson.blockers;
  if (!Array.isArray(mqBlockersRaw) || mqBlockersRaw.length !== 4) {
    throw new Error("model_quality_contract.json blockers must be an array of 4");
  }
  const mqBlockers = mqBlockersRaw.map((b, i) => {
    if (!isRecord(b)) throw new Error(`model_quality_contract.json blockers[${i}] must be an object`);
    return { id: mStr(b, "id"), note: mStr(b, "note"), status: mStr(b, "status") };
  });
  if (mqBlockers.map((b) => b.id).join(",") !== "B2,B10,B8b,RFC_3161") {
    throw new Error("model_quality_contract.json blockers must be B2,B10,B8b,RFC_3161 in order");
  }
  const fourTracksRaw = modelJson.four_tracks;
  if (!isRecord(fourTracksRaw)) throw new Error("model_quality_contract.json four_tracks must be an object");
  const trackDef = (key: string) => {
    const t = fourTracksRaw[key];
    if (!isRecord(t)) throw new Error(`model_quality_contract.json four_tracks.${key} must be an object`);
    return { definition: mStr(t, "definition"), status: mStr(t, "status") };
  };
  const modelVersionsRaw = modelJson.model_versions;
  if (!isRecord(modelVersionsRaw)) throw new Error("model_quality_contract.json model_versions must be an object");
  const versionDef = (key: string) => {
    const t = modelVersionsRaw[key];
    if (!isRecord(t)) throw new Error(`model_quality_contract.json model_versions.${key} must be an object`);
    return { id: mStr(t, "id"), label: mStr(t, "label"), status: mStr(t, "status"), frozen: mStr(t, "frozen") };
  };
  const currentModel = versionDef("current");
  const candidateModel = versionDef("candidate");
  if (currentModel.label !== "V1" || candidateModel.label !== "V1.1") {
    throw new Error("model_quality_contract.json model_versions must be V1 (current) and V1.1 (candidate)");
  }
  if (!candidateModel.status.includes("NOT promoted")) {
    throw new Error("model_quality_contract.json candidate V1.1 must be labelled NOT promoted");
  }
  const prospectiveRaw = modelJson.prospective_evaluation;
  if (!isRecord(prospectiveRaw)) throw new Error("model_quality_contract.json prospective_evaluation must be an object");
  if (mStr(prospectiveRaw, "state") !== "DATA_READY") {
    throw new Error("model_quality_contract.json prospective_evaluation state must be DATA_READY");
  }
  const samplesRaw = modelJson.samples;
  if (!isRecord(samplesRaw)) throw new Error("model_quality_contract.json samples must be an object");
  const btRaw = samplesRaw.backtest_2001;
  if (!isRecord(btRaw)) throw new Error("model_quality_contract.json samples.backtest_2001 must be an object");
  if (mNum(btRaw, "n") !== 2001) throw new Error("model_quality_contract.json backtest sample n must be 2001");
  const btPerLeague = btRaw.per_league;
  if (!isRecord(btPerLeague)) throw new Error("model_quality_contract.json samples.backtest_2001.per_league must be an object");
  const leagueOrder = ["de.1", "en.1", "es.1", "fr.1", "it.1"];
  const btLeagueCounts = leagueOrder.map((code) => {
    const n = btPerLeague[code];
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new Error(`model_quality_contract.json backtest per_league.${code} must be a finite number`);
    }
    return { code, n };
  });
  const btSeasons = btRaw.seasons;
  if (!isRecord(btSeasons)) throw new Error("model_quality_contract.json samples.backtest_2001.seasons must be an object");
  const rpRaw = samplesRaw.replay_100;
  if (!isRecord(rpRaw)) throw new Error("model_quality_contract.json samples.replay_100 must be an object");
  if (mNum(rpRaw, "n") !== 100) throw new Error("model_quality_contract.json replay sample n must be 100");
  const rulesRaw = modelJson.rules;
  if (!Array.isArray(rulesRaw) || rulesRaw.length !== 7 || rulesRaw.some((r) => typeof r !== "string")) {
    throw new Error("model_quality_contract.json rules must be an array of 7 strings");
  }
  if (rulesRaw.join(" ").includes("2348")) {
    // The only permitted mention of the SUPERSEDED pilot backtest is
    // the prohibition rule itself; its figures must never appear.
    const mentions = (JSON.stringify(modelJson).match(/2348/g) ?? []).length;
    if (mentions !== 1 || !rulesRaw.some((r) => r.includes("n=2348") && r.includes("SUPERSEDED"))) {
      throw new Error("model_quality_contract.json must mention 2348 only in the prohibition rule");
    }
  }
  const calRaw = modelJson.calibration;
  if (!isRecord(calRaw)) throw new Error("model_quality_contract.json calibration must be an object");
  const calV1 = mCalibVersion(calRaw.V1, "model_quality_contract.json calibration.V1");
  const calV11 = mCalibVersion(calRaw["V1.1"], "model_quality_contract.json calibration.V1.1");

  const bt2001Raw = modelJson.metrics_backtest_2001;
  if (!isRecord(bt2001Raw)) throw new Error("model_quality_contract.json metrics_backtest_2001 must be an object");
  const wdlRaw = bt2001Raw.wdl;
  if (!isRecord(wdlRaw)) throw new Error("model_quality_contract.json metrics_backtest_2001.wdl must be an object");
  const wdlV1Raw = wdlRaw.V1;
  if (!isRecord(wdlV1Raw)) throw new Error("model_quality_contract.json wdl.V1 must be an object");
  const wdlV1M0 = mWdlTrack(wdlV1Raw.M0, "model_quality_contract.json wdl.V1.M0");
  const wdlV1M1 = mWdlTrack(wdlV1Raw.M1, "model_quality_contract.json wdl.V1.M1");
  const wdlV1M2 = mWdlTrack(wdlV1Raw.M2, "model_quality_contract.json wdl.V1.M2");
  const wdlV1M3 = mWdlTrack(wdlV1Raw.M3, "model_quality_contract.json wdl.V1.M3");
  const wdlV11Raw = wdlRaw["V1.1"];
  if (!isRecord(wdlV11Raw)) throw new Error("model_quality_contract.json wdl.V1.1 must be an object");
  const wdlV11M0 = mWdlTrack(wdlV11Raw.M0, "model_quality_contract.json wdl.V1.1.M0");
  if (wdlV1M0.hitCreditSplit === null || wdlV11M0.hitCreditSplit === null) {
    throw new Error("model_quality_contract.json M0 tracks must carry hit_credit_split");
  }
  if (wdlV1M1.hitCreditSplit !== null || wdlV1M2.hitCreditSplit !== null || wdlV1M3.hitCreditSplit !== null) {
    throw new Error("model_quality_contract.json M1/M2/M3 tracks must not carry hit_credit_split");
  }
  const baselinesRaw = wdlV1Raw.baselines;
  if (!isRecord(baselinesRaw)) throw new Error("model_quality_contract.json wdl.V1.baselines must be an object");
  const ahRaw = baselinesRaw.always_home;
  if (!isRecord(ahRaw)) throw new Error("model_quality_contract.json wdl baselines.always_home must be an object");
  const uniRaw = baselinesRaw.uniform;
  if (!isRecord(uniRaw)) throw new Error("model_quality_contract.json wdl baselines.uniform must be an object");
  // Old 1A calibre rate + GPT-argmax correction, extracted from the
  // frozen calibre strings (Step 6 wording_rule precedent: strict
  // regex, build fails if the frozen wording stops carrying them).
  const oldRateMatch = /1A report's (\d+\.\d+)% is the old/.exec(wdlV1M0.calibre);
  if (!oldRateMatch) throw new Error("model_quality_contract.json wdl.V1.M0 calibre must carry the old 1A rate");
  const correctionMatch = /was (\d+) match \(([\d.]+) points\)/.exec(wdlV1M1.calibre);
  if (!correctionMatch) throw new Error("model_quality_contract.json wdl.V1.M1 calibre must carry the GPT correction");
  const calibreOld = {
    rate: parseFloat(oldRateMatch[1]),
    correctionMatches: parseInt(correctionMatch[1], 10),
    correctionPoints: parseFloat(correctionMatch[2]),
  };

  const score31Raw = bt2001Raw.score31;
  if (!isRecord(score31Raw)) throw new Error("model_quality_contract.json score31 must be an object");
  const mScore31 = (v: unknown, where: string): ModelScore31 => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return {
      top1HitRate: mNum(v, "top1_hit_rate", where),
      top1Ci95: mPair(v.top1_ci95, `${where}.top1_ci95`),
      top1CreditSplit: mNum(v, "top1_hits_split_credit", where),
      top3HitRate: mNum(v, "top3_hit_rate", where),
      top3Ci95: mPair(v.top3_ci95, `${where}.top3_ci95`),
      top3Hits: mNum(v, "top3_hits", where),
      brier: mMean(v.brier, `${where}.brier`),
      logloss: mMean(v.logloss, `${where}.logloss`),
      n: mNum(v, "n", where),
      calibre: mStr(v, "calibre", where),
    };
  };
  const score31V1 = mScore31(score31Raw.V1, "model_quality_contract.json score31.V1");
  const score31V11 = mScore31(score31Raw["V1.1"], "model_quality_contract.json score31.V1.1");
  const tgRaw = bt2001Raw.total_goals;
  if (!isRecord(tgRaw)) throw new Error("model_quality_contract.json total_goals must be an object");
  const mTotalGoals = (v: unknown, where: string): ModelTotalGoals => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    const eightRaw = v.eight_bands;
    if (!isRecord(eightRaw)) throw new Error(`${where}.eight_bands must be an object`);
    const threeRaw = v.three_bands;
    if (!isRecord(threeRaw)) throw new Error(`${where}.three_bands must be an object`);
    return {
      eight: {
        top1HitRate: mNum(eightRaw, "top1_hit_rate", `${where}.eight_bands`),
        top1Ci95: mPair(eightRaw.top1_ci95, `${where}.eight_bands.top1_ci95`),
        rps: mMean(eightRaw.rps, `${where}.eight_bands.rps`),
        logloss: mMean(eightRaw.logloss, `${where}.eight_bands.logloss`),
        n: mNum(eightRaw, "n", `${where}.eight_bands`),
      },
      three: {
        top1HitRate: mNum(threeRaw, "top1_hit_rate", `${where}.three_bands`),
        top1Ci95: mPair(threeRaw.top1_ci95, `${where}.three_bands.top1_ci95`),
        rps: mCiPair(threeRaw.rps, `${where}.three_bands.rps`),
        logloss: mCiPair(threeRaw.logloss, `${where}.three_bands.logloss`),
        n: mNum(threeRaw, "n", `${where}.three_bands`),
        note: mStr(threeRaw, "note", `${where}.three_bands`),
      },
    };
  };
  const tgV1 = mTotalGoals(tgRaw.V1, "model_quality_contract.json total_goals.V1");
  const tgV11 = mTotalGoals(tgRaw["V1.1"], "model_quality_contract.json total_goals.V1.1");
  const hdRaw = bt2001Raw.handicap;
  if (!isRecord(hdRaw)) throw new Error("model_quality_contract.json handicap must be an object");
  const mHandicap = (v: unknown, where: string): ModelHandicap => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    const rpsRaw = v.rps;
    if (!isRecord(rpsRaw)) throw new Error(`${where}.rps must be an object`);
    if (rpsRaw.frozen_value !== null) {
      throw new Error(`${where}.rps.frozen_value must be null (no frozen handicap RPS was published)`);
    }
    return {
      hitRate: mNum(v, "hit_rate", where),
      hitCi95: mPair(v.hit_ci95, `${where}.hit_ci95`),
      n: mNum(v, "n", where),
      rpsBootstrapMean: mNum(rpsRaw, "bootstrap_mean", `${where}.rps`),
      rpsBootstrapCi95: mPair(rpsRaw.bootstrap_ci95, `${where}.rps.bootstrap_ci95`),
      lineNote: mStr(v, "line_note", where),
    };
  };
  const hdV1 = mHandicap(hdRaw.V1, "model_quality_contract.json handicap.V1");
  const hdV11 = mHandicap(hdRaw["V1.1"], "model_quality_contract.json handicap.V1.1");
  const perLeagueRaw = bt2001Raw.per_league;
  if (!Array.isArray(perLeagueRaw) || perLeagueRaw.length !== 5) {
    throw new Error("model_quality_contract.json per_league must be an array of 5 leagues");
  }
  const mLeagueHit = (v: unknown, where: string): { hitRate: number; hitCi95: [number, number] } => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return { hitRate: mNum(v, "hit_rate", where), hitCi95: mPair(v.hit_ci95, `${where}.hit_ci95`) };
  };
  const perLeague: ModelLeague[] = perLeagueRaw.map((L, i) => {
    if (!isRecord(L)) throw new Error(`model_quality_contract.json per_league[${i}] must be an object`);
    const code = mStr(L, "league_code");
    if (code !== leagueOrder[i]) {
      throw new Error(`model_quality_contract.json per_league[${i}] must be ${leagueOrder[i]}, got ${code}`);
    }
    const wdlL = L.wdl;
    if (!isRecord(wdlL)) throw new Error(`model_quality_contract.json per_league[${i}].wdl must be an object`);
    const top3L = L.score31_top3;
    if (!isRecord(top3L)) throw new Error(`model_quality_contract.json per_league[${i}].score31_top3 must be an object`);
    const mTop3 = (v: unknown, where: string) => {
      if (!isRecord(v)) throw new Error(`${where} must be an object`);
      return {
        hitRate: mNum(v, "hit_rate", where),
        ci95: mPair(v.ci95, `${where}.ci95`),
        hits: mNum(v, "hits", where),
      };
    };
    return {
      code,
      name: mStr(L, "league_name"),
      n: mNum(L, "n"),
      wdlV1: mLeagueHit(wdlL.V1, `per_league[${i}].wdl.V1`),
      wdlV11: mLeagueHit(wdlL["V1.1"], `per_league[${i}].wdl.V1.1`),
      top3V1: mTop3(top3L.V1, `per_league[${i}].score31_top3.V1`),
      top3V11: mTop3(top3L["V1.1"], `per_league[${i}].score31_top3.V1.1`),
    };
  });

  const pairedRaw = modelJson.paired_comparison_v11_vs_v1;
  if (!isRecord(pairedRaw)) throw new Error("model_quality_contract.json paired_comparison_v11_vs_v1 must be an object");
  const mcnRaw = pairedRaw.mcnemar_wdl;
  if (!isRecord(mcnRaw)) throw new Error("model_quality_contract.json mcnemar_wdl must be an object");
  const mcnemar = {
    bothHit: mNum(mcnRaw, "both_hit"),
    v1Only: mNum(mcnRaw, "v1_only"),
    v11Only: mNum(mcnRaw, "v11_only"),
    neither: mNum(mcnRaw, "neither"),
    net: mNum(mcnRaw, "net_v11_minus_v1_hits"),
    pExact: mNum(mcnRaw, "p_exact_two_sided"),
    alpha: mNum(mcnRaw, "alpha"),
    verdict: mStr(mcnRaw, "verdict"),
  };
  if (mcnemar.bothHit + mcnemar.v1Only + mcnemar.v11Only + mcnemar.neither !== 2001) {
    throw new Error("model_quality_contract.json McNemar counts must sum to 2001");
  }
  if (mcnemar.net !== mcnemar.v11Only - mcnemar.v1Only) {
    throw new Error("model_quality_contract.json McNemar net must equal v11_only - v1_only");
  }
  const pb1cRaw = pairedRaw.paired_bootstrap;
  if (!isRecord(pb1cRaw)) throw new Error("model_quality_contract.json paired_bootstrap (1C) must be an object");
  const pb1c = {
    verdict: mStr(pb1cRaw, "verdict"),
    wdlRps: mDiff(pb1cRaw.wdl_rps_diff, "model_quality_contract.json paired_bootstrap.wdl_rps_diff", "胜平负 RPS"),
    wdlLogloss: mDiff(pb1cRaw.wdl_logloss_diff, "model_quality_contract.json paired_bootstrap.wdl_logloss_diff", "胜平负对数损失"),
    score31Logloss: mDiff(pb1cRaw.score31_logloss_diff, "model_quality_contract.json paired_bootstrap.score31_logloss_diff", "比分 31 类对数损失"),
  };
  const pb6Raw = pairedRaw.paired_bootstrap_page6;
  if (!isRecord(pb6Raw)) throw new Error("model_quality_contract.json paired_bootstrap_page6 must be an object");
  const pb6DiffsRaw = pb6Raw.diffs;
  if (!isRecord(pb6DiffsRaw)) throw new Error("model_quality_contract.json paired_bootstrap_page6.diffs must be an object");
  const pb6Labels: [string, string][] = [
    ["wdl_rps", "胜平负 RPS"],
    ["wdl_brier", "胜平负 Brier"],
    ["wdl_logloss", "胜平负对数损失"],
    ["score31_brier", "比分 31 类 Brier"],
    ["score31_logloss", "比分 31 类对数损失"],
    ["tg8_rps", "总进球 8 档 RPS"],
    ["tg8_logloss", "总进球 8 档对数损失"],
    ["hc_rps", "让球 RPS"],
    ["hf9_brier", "半全场 9 类 Brier"],
    ["hf9_logloss", "半全场 9 类对数损失"],
  ];
  const pb6Diffs = pb6Labels.map(([key, label]) =>
    mDiff(pb6DiffsRaw[key], `model_quality_contract.json paired_bootstrap_page6.diffs.${key}`, label),
  );
  if (pb6Diffs.filter((d) => d.excludesZero).length !== 7) {
    throw new Error("model_quality_contract.json Page-6 bootstrap must have exactly 7 of 10 intervals excluding 0");
  }
  if (pb1c.wdlRps.mean !== pb6Diffs[0].mean || pb1c.wdlLogloss.mean !== pb6Diffs[2].mean || pb1c.score31Logloss.mean !== pb6Diffs[4].mean) {
    throw new Error("model_quality_contract.json 1C and Page-6 bootstrap shared means must agree exactly");
  }

  const replayRaw = modelJson.metrics_replay_100;
  if (!isRecord(replayRaw)) throw new Error("model_quality_contract.json metrics_replay_100 must be an object");
  const replaySnapsRaw = replayRaw.per_snapshot;
  if (!isRecord(replaySnapsRaw)) throw new Error("model_quality_contract.json metrics_replay_100.per_snapshot must be an object");
  const replayOrder = ["EARLY_V1", "EARLY_V1.1", "FINAL_V1", "FINAL_V1.1", "FINAL_REPLAY_V1", "FINAL_REPLAY_V1.1"];
  const replaySnapshots: ModelReplaySnapshot[] = replayOrder.map((id) => {
    const s = replaySnapsRaw[id];
    if (!isRecord(s)) throw new Error(`model_quality_contract.json replay snapshot ${id} must be an object`);
    const m0 = s.M0_pure_model;
    if (!isRecord(m0)) throw new Error(`model_quality_contract.json replay ${id}.M0_pure_model must be an object`);
    const s31 = s.score31;
    if (!isRecord(s31)) throw new Error(`model_quality_contract.json replay ${id}.score31 must be an object`);
    const tg = s.total_goals_8;
    if (!isRecord(tg)) throw new Error(`model_quality_contract.json replay ${id}.total_goals_8 must be an object`);
    const hd = s.handicap;
    const m0RpsRaw = m0.rps;
    if (!Array.isArray(m0RpsRaw) || m0RpsRaw.length !== 3) {
      throw new Error(`model_quality_contract.json replay ${id}.M0_pure_model.rps must be a [value, lo, hi] triple`);
    }
    return {
      id,
      m0HitRate: mNum(m0, "hit_rate", `${id}.M0_pure_model`),
      m0HitCi95: mPair(m0.hit_ci95, `${id}.M0_pure_model.hit_ci95`),
      m0Rps: mNum({ v: m0RpsRaw[0] }, "v", `${id}.M0_pure_model.rps`),
      scoreTop1: mNum(s31, "top1_hit_rate", `${id}.score31`),
      scoreTop3: mNum(s31, "top3_hit_rate", `${id}.score31`),
      tgTop1: mNum(tg, "top1_hit_rate", `${id}.total_goals_8`),
      handicapHitRate:
        hd === undefined || hd === null
          ? null
          : isRecord(hd)
            ? mNum(hd, "hit_rate", `${id}.handicap`)
            : (() => {
                throw new Error(`model_quality_contract.json replay ${id}.handicap must be an object or absent`);
              })(),
    };
  });
  const replayFinal = replaySnapshots.find((s) => s.id === "FINAL_V1")!;
  const replayFinalReplay = replaySnapshots.find((s) => s.id === "FINAL_REPLAY_V1")!;
  const replayFinal11 = replaySnapshots.find((s) => s.id === "FINAL_V1.1")!;
  const replayFinalReplay11 = replaySnapshots.find((s) => s.id === "FINAL_REPLAY_V1.1")!;
  if (
    replayFinal.m0HitRate !== replayFinalReplay.m0HitRate ||
    replayFinal.m0Rps !== replayFinalReplay.m0Rps ||
    replayFinal11.m0HitRate !== replayFinalReplay11.m0HitRate ||
    replayFinal11.m0Rps !== replayFinalReplay11.m0Rps
  ) {
    throw new Error("model_quality_contract.json FINAL_REPLAY metrics must equal FINAL metrics");
  }

  const hfRaw = modelJson.half_full_research;
  if (!isRecord(hfRaw)) throw new Error("model_quality_contract.json half_full_research must be an object");
  if (mStr(hfRaw, "status") !== "RESEARCH_ONLY") {
    throw new Error("model_quality_contract.json half_full_research status must be RESEARCH_ONLY");
  }
  const hfFitRaw = hfRaw.alpha_fit_sample;
  if (!isRecord(hfFitRaw)) throw new Error("model_quality_contract.json half_full alpha_fit_sample must be an object");
  const hfTestRaw = hfRaw.test_labels;
  if (!isRecord(hfTestRaw)) throw new Error("model_quality_contract.json half_full test_labels must be an object");
  const hfBySource = hfTestRaw.by_source;
  if (!isRecord(hfBySource)) throw new Error("model_quality_contract.json half_full test_labels.by_source must be an object");
  const hfMarginalRaw = hfRaw.marginal_consistency_all_test;
  if (!isRecord(hfMarginalRaw)) throw new Error("model_quality_contract.json half_full marginal_consistency must be an object");
  const hfNineRaw = hfRaw.nine_class_brier_logloss;
  if (!isRecord(hfNineRaw)) throw new Error("model_quality_contract.json half_full nine_class_brier_logloss must be an object");
  const hfNineVersion = (v: unknown, where: string) => {
    if (!isRecord(v)) throw new Error(`${where} must be an object`);
    return { brier: mBootOnly(v.brier, `${where}.brier`), logloss: mBootOnly(v.logloss, `${where}.logloss`) };
  };
  const hfReplayRaw = hfRaw.replay_top1;
  if (!isRecord(hfReplayRaw)) throw new Error("model_quality_contract.json half_full replay_top1 must be an object");
  const halfFull = {
    status: mStr(hfRaw, "status"),
    alphaHome: mNum(hfRaw, "alpha_home"),
    alphaAway: mNum(hfRaw, "alpha_away"),
    fitSample: {
      nExplicitHt: mNum(hfFitRaw, "n_explicit_ht"),
      nWithoutHt: mNum(hfFitRaw, "n_without_ht"),
      halfTimeGoals: mNum(hfFitRaw, "half_time_goals"),
      fullTimeGoals: mNum(hfFitRaw, "full_time_goals"),
      source: mStr(hfFitRaw, "source"),
    },
    testLabels: {
      n: mNum(hfTestRaw, "n"),
      withHtLabels: mNum(hfTestRaw, "with_ht_labels"),
      bySource: { OF: mNum(hfBySource, "OF"), FD: mNum(hfBySource, "FD") },
      note: mStr(hfTestRaw, "note"),
    },
    marginalMaxDev: mNum(hfMarginalRaw, "max_abs_9class_sum_dev"),
    replayTop1: {
      v1HitRate: mNum(hfReplayRaw, "v1_top1_hit_rate"),
      v11HitRate: mNum(hfReplayRaw, "v11_top1_hit_rate"),
      note: mStr(hfReplayRaw, "note"),
    },
    nineClass: {
      V1: hfNineVersion(hfNineRaw.V1, "half_full nine_class.V1"),
      V11: hfNineVersion(hfNineRaw["V1.1"], "half_full nine_class.V1.1"),
      pairedDiffBrier: mDiff(hfNineRaw.paired_diff_brier, "half_full nine_class.paired_diff_brier", "半全场 9 类 Brier"),
      pairedDiffLogloss: mDiff(hfNineRaw.paired_diff_logloss, "half_full nine_class.paired_diff_logloss", "半全场 9 类对数损失"),
      note: mStr(hfNineRaw, "note"),
    },
  };

  const promoRaw = modelJson.promotion_gates;
  if (!isRecord(promoRaw)) throw new Error("model_quality_contract.json promotion_gates must be an object");
  if (mStr(promoRaw, "verdict") !== "NOT_PROMOTED") {
    throw new Error("model_quality_contract.json promotion verdict must be NOT_PROMOTED");
  }
  const promoGatesRaw = promoRaw.gates;
  if (!Array.isArray(promoGatesRaw) || promoGatesRaw.length !== 6) {
    throw new Error("model_quality_contract.json promotion_gates.gates must be an array of 6");
  }
  const promoGates: ModelPromotionGate[] = promoGatesRaw.map((g, i) => {
    if (!isRecord(g)) throw new Error(`model_quality_contract.json promotion_gates.gates[${i}] must be an object`);
    return {
      gate: mStr(g, "gate"),
      result: mStr(g, "result"),
      note: mStr(g, "note"),
      blocksPromotion: mBool(g, "blocks_promotion"),
    };
  });
  const expectedGateTokens = ["McNemar", "Ligue 1", "Calibration", "Handicap", "Score31 top-1", "Probability quality"];
  promoGates.forEach((g, i) => {
    if (!g.gate.includes(expectedGateTokens[i])) {
      throw new Error(`model_quality_contract.json promotion gate ${i} must be about ${expectedGateTokens[i]}, got ${g.gate}`);
    }
  });
  if (promoGates.filter((g) => g.blocksPromotion).length !== 2) {
    throw new Error("model_quality_contract.json promotion gates must have exactly 2 blocking gates");
  }
  const thresholdsRaw = modelJson.promotion_thresholds;
  if (!isRecord(thresholdsRaw)) throw new Error("model_quality_contract.json promotion_thresholds must be an object");
  const smRaw = modelJson.state_machine;
  if (!isRecord(smRaw)) throw new Error("model_quality_contract.json state_machine must be an object");
  const smApiRaw = smRaw.api_states;
  if (!Array.isArray(smApiRaw) || smApiRaw.some((s) => typeof s !== "string")) {
    throw new Error("model_quality_contract.json state_machine.api_states must be an array of strings");
  }
  for (const s of API_STATES) {
    if (!(smApiRaw as string[]).includes(s)) throw new Error(`model_quality_contract.json state_machine.api_states is missing ${s}`);
  }
  const prodRaw = modelJson.production_interface_fields;
  if (!isRecord(prodRaw)) throw new Error("model_quality_contract.json production_interface_fields must be an object");
  const prodFieldsRaw = prodRaw.fields;
  if (!isRecord(prodFieldsRaw)) throw new Error("model_quality_contract.json production_interface_fields.fields must be an object");
  const prodFieldKeys = ["official_last_update_time", "last_successful_fetch_at", "server_generated_at", "official_list_version", "data_source", "freshness", "cache_state", "failure_reason"];
  let fieldsAllNull = true;
  for (const k of prodFieldKeys) {
    if (prodFieldsRaw[k] !== null) fieldsAllNull = false;
  }
  if (prodFieldsRaw.publishing_allowed !== false) {
    throw new Error("model_quality_contract.json production_interface_fields.publishing_allowed must be false");
  }
  const prodFreshRaw = prodRaw.freshness_thresholds;
  if (!isRecord(prodFreshRaw)) throw new Error("model_quality_contract.json production_interface_fields.freshness_thresholds must be an object");
  if (mNum(prodFreshRaw, "list_validity_hours") !== 24) {
    throw new Error("model_quality_contract.json freshness list_validity_hours must be 24");
  }
  const prodWhenStaleRaw = prodFreshRaw.when_stale;
  if (!isRecord(prodWhenStaleRaw)) throw new Error("model_quality_contract.json freshness when_stale must be an object");
  const whenStale = {
    historyViewable: mBool(prodWhenStaleRaw, "history_viewable"),
    predictionsRefused: mBool(prodWhenStaleRaw, "predictions_refused"),
    publishingBarred: mBool(prodWhenStaleRaw, "publishing_barred"),
  };
  if (!whenStale.historyViewable || !whenStale.predictionsRefused || !whenStale.publishingBarred) {
    throw new Error("model_quality_contract.json freshness when_stale must be history viewable + predictions refused + publishing barred");
  }
  const prodStatusEnum = prodRaw.status_enum;
  if (!Array.isArray(prodStatusEnum) || prodStatusEnum.some((s) => typeof s !== "string")) {
    throw new Error("model_quality_contract.json production_interface_fields.status_enum must be an array of strings");
  }
  const ciRaw = modelJson.confidence_intervals;
  if (!isRecord(ciRaw)) throw new Error("model_quality_contract.json confidence_intervals must be an object");
  const ciHitRaw = ciRaw.hit_rates;
  if (!isRecord(ciHitRaw)) throw new Error("model_quality_contract.json confidence_intervals.hit_rates must be an object");
  const ciFrozenRaw = ciRaw.mean_metrics_frozen;
  if (!isRecord(ciFrozenRaw)) throw new Error("model_quality_contract.json confidence_intervals.mean_metrics_frozen must be an object");
  const ciPbRaw = ciRaw.paired_bootstrap_page6_mean_metrics;
  if (!isRecord(ciPbRaw)) throw new Error("model_quality_contract.json confidence_intervals.paired_bootstrap_page6_mean_metrics must be an object");
  const ciSuppRaw = ciRaw.supplementary_rps_bootstrap;
  if (!isRecord(ciSuppRaw)) throw new Error("model_quality_contract.json confidence_intervals.supplementary_rps_bootstrap must be an object");
  if (mStr(ciPbRaw, "source_sha256") !== mStr(pb6Raw, "source_sha256")) {
    throw new Error("model_quality_contract.json paired-bootstrap source SHA must agree across sections");
  }

  const model: ModelContractState = {
    version: mStr(modelJson, "version"),
    state: mStr(modelJson, "state"),
    blockers: mqBlockers,
    fourTracks: {
      M0: trackDef("M0"),
      M1: trackDef("M1"),
      M2: trackDef("M2"),
      M3: trackDef("M3"),
      candidateNote: mStr(fourTracksRaw, "candidate_note"),
    },
    currentModel,
    candidateModel,
    prospective: {
      state: mStr(prospectiveRaw, "state"),
      note: mStr(prospectiveRaw, "note"),
      requires: mStrArr(prospectiveRaw, "requires"),
    },
    samples: {
      backtest: {
        n: mNum(btRaw, "n"),
        dates: mStr(btRaw, "dates"),
        seasons: {
          season2025_26: mNum(btSeasons, "2025-26"),
          season2026_27: mNum(btSeasons, "2026-27_to_2026-09-20"),
        },
        perLeague: btLeagueCounts,
        warmupNote: mStr(btRaw, "warmup_not_in_evaluation"),
        verification: mStr(btRaw, "verification"),
        verificationTime: (() => {
          const v = mStr(btRaw, "verification");
          const m = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/.exec(v);
          if (!m) throw new Error("model_quality_contract.json backtest verification must carry a timestamp");
          return m[1];
        })(),
        warmupSeason: (() => {
          const w = mStr(btRaw, "warmup_not_in_evaluation");
          const m = /(\d{4}-\d{2}) season/.exec(w);
          if (!m) throw new Error("model_quality_contract.json backtest warm-up note must carry a season");
          return m[1];
        })(),
      },
      replay: {
        n: mNum(rpRaw, "n"),
        window: mStr(rpRaw, "window"),
        sameSampleAs: mStr(rpRaw, "same_sample_as"),
        snapshots: mStrArr(rpRaw, "snapshots"),
        finalReplayEqualsFinal: mStr(rpRaw, "final_replay_equals_final"),
        verification: mStr(rpRaw, "verification"),
      },
      separationRule: mStr(samplesRaw, "separation_rule"),
    },
    rules: rulesRaw as string[],
    calibration: {
      method: mStr(calRaw, "method"),
      verdict: mStr(calRaw, "verdict"),
      diagnosticOnly: mStr(calRaw, "diagnostic_only"),
      V1: calV1,
      V11: calV11,
    },
    wdl: {
      V1: { M0: wdlV1M0, M1: wdlV1M1, M2: wdlV1M2, M3: wdlV1M3 },
      V11: { M0: wdlV11M0 },
      baselines: {
        alwaysHome: {
          hitRate: mNum(ahRaw, "hit_rate"),
          hitCi95: mPair(ahRaw.hit_ci95, "wdl baselines.always_home.hit_ci95"),
          n: mNum(ahRaw, "n"),
        },
        uniform: {
          rps: mCiPair(uniRaw.rps, "wdl baselines.uniform.rps"),
          brier: mCiPair(uniRaw.brier, "wdl baselines.uniform.brier"),
          logloss: mCiPair(uniRaw.logloss, "wdl baselines.uniform.logloss"),
        },
      },
      calibreOld,
    },
    score31: { V1: score31V1, V11: score31V11 },
    totalGoals: { V1: tgV1, V11: tgV11 },
    handicap: { V1: hdV1, V11: hdV11 },
    perLeague,
    mcnemar,
    pairedBootstrap1C: pb1c,
    pairedBootstrapPage6: {
      method: mStr(pb6Raw, "method"),
      verdict: mStr(pb6Raw, "verdict"),
      sourceFile: mStr(pb6Raw, "source_file"),
      sourceSha256: mStr(pb6Raw, "source_sha256"),
      diffs: pb6Diffs,
    },
    replay: { note: mStr(replayRaw, "note"), snapshots: replaySnapshots },
    halfFull,
    promotion: {
      gates: promoGates,
      rule: mStr(promoRaw, "promotion_rule"),
      verdict: mStr(promoRaw, "verdict"),
    },
    thresholds: {
      rule: mStr(thresholdsRaw, "rule"),
      evidenceInsufficient: mStr(thresholdsRaw, "evidence_insufficient"),
      rollback: mStr(thresholdsRaw, "rollback"),
    },
    ciMethods: {
      hitRates: mStr(ciHitRaw, "method"),
      frozenMean: mStr(ciFrozenRaw, "method"),
      frozenMeanNote: mStr(ciFrozenRaw, "note"),
      pairedBootstrap: mStr(ciPbRaw, "method"),
      pairedBootstrapSharedIndex: mStr(ciPbRaw, "shared_index_sets"),
      pairedBootstrapFrozenNote: mStr(ciPbRaw, "frozen_convention_note"),
      supplementary: mStr(ciSuppRaw, "method"),
      notIndependentNote: mStr(ciRaw, "not_independent_evidence_note"),
    },
    stateMachine: {
      apiStates: smApiRaw as string[],
      pageStates: (() => {
        const ps = smRaw.page_states;
        if (!Array.isArray(ps) || ps.some((s) => typeof s !== "string")) {
          throw new Error("model_quality_contract.json state_machine.page_states must be an array of strings");
        }
        return ps as string[];
      })(),
      note: mStr(smRaw, "note"),
    },
    productionFields: {
      updateTimeSplitRule: mStr((() => {
        const ut = prodRaw.update_time_split;
        if (!isRecord(ut)) throw new Error("model_quality_contract.json production_interface_fields.update_time_split must be an object");
        return ut;
      })(), "rule"),
      fieldsAllNull,
      publishingAllowed: false,
      statusEnum: prodStatusEnum as string[],
      listValidityHours: 24,
      freshnessBusinessRuleNote: mStr(prodFreshRaw, "business_rule_note"),
      whenStale,
    },
  };

  // On-sale fixtures: every entry must adapt strictly, or the build fails.
  const fixtures = status.matches.map((entry) => statusEntryToFixture(entry, validateMatchId));

  cached = {
    status,
    fixtures,
    contracts,
    batch: {
      batch_id: manifest.batch_id as string,
      manifest_sha256: manifestSha,
      manifest_path: "nextjs/data/batch_manifest.json",
      status_sha256: manifest.status_sha256 as string,
      contracts,
    },
    picks,
    homepage,
    history,
    model,
    dataReady: status.status === "DATA_READY",
  };
  return cached;
}

// ---------------------------------------------------------------------------
// Formal (production) settlement — DERIVED file, not a frozen contract.
// ---------------------------------------------------------------------------

/**
 * Formal settlement of real on-sale frozen batches, derived by
 * scripts/generate-settlement-history.py from the settlement ledgers
 * (football-web/settlement/ledger/, read-only) into
 * data/settlement_history.json (SETTLEMENT_HISTORY_V1).
 *
 * This is deliberately NOT part of the frozen history contract: the
 * contract (HISTORY_CONTRACT v1.3) is REPLAY_ONLY_NON_PRODUCTION and its
 * manifest SHAs are pinned; formal settlement arrives per batch from the
 * settlement pipeline and must not rewrite frozen history. The derived
 * file is re-validated here on every build, like
 * history_per_match_rows.json above: structure, ledger SHAs (64 hex),
 * per-row fields, per-track hit counts recomputed from the rows against
 * the copied aggregates, and the p_cal rule — direction hit rate only,
 * never logloss / Brier / RPS (p_cal is not a normalised distribution,
 * so no distribution scores exist for it; a non-null value fails the
 * build rather than rendering a fabricated number). Aggregate metrics
 * are copied verbatim from the ledgers, never recomputed here.
 */
export type SettlementDirection = "home" | "draw" | "away";

export interface FormalSettlementTrackRow {
  // null only for a 不适用 track of a model-only match (no market
  // odds): directionZh is then "—（不适用）" and hit is null. The
  // ledger records nulls; nothing is invented at render time.
  direction: SettlementDirection | null;
  directionZh: string;
  hit: boolean | null;
}

export interface FormalSettlementRow {
  matchId: string;
  sportteryNumber: string;
  kickoffBeijing: string;
  home: string;
  away: string;
  actualScore: string;
  actualWdl: SettlementDirection;
  actualWdlZh: string;
  tracks: Record<string, FormalSettlementTrackRow>;
}

export interface FormalSettlementMetric {
  label: string;
  n: number;
  hits: number;
  hitRate: number;
  hitCi95: [number, number];
  rps: number | null;
  rpsCi95: [number, number] | null;
  logloss: number | null;
  loglossCi95: [number, number] | null;
  brier: number | null;
  brierCi95: [number, number] | null;
}

export interface FormalSettlementBatch {
  batchId: string;
  settlementRun: string;
  settledAtUtc: string;
  settledAtBeijing: string;
  settledAtMainUtc: string | null;
  nSettled: number;
  note: string;
  ledgerShas: string[];
  rows: FormalSettlementRow[];
  aggregate: Record<string, FormalSettlementMetric>;
}

export interface FormalSettlement {
  version: string;
  batches: FormalSettlementBatch[];
}

const SETTLEMENT_TRACKS = ["M0", "M1", "M2", "M3", "p_cal"] as const;
const SETTLEMENT_WDL_ZH: Record<SettlementDirection, string> = {
  home: "主胜",
  draw: "平局",
  away: "客胜",
};

let settlementCached: FormalSettlement | null = null;

export function getFormalSettlement(): FormalSettlement {
  if (settlementCached) return settlementCached;
  const label = "settlement_history.json";
  const filePath = path.join(process.cwd(), "data", label);
  const { json } = readJsonFile(filePath, label);
  if (!isRecord(json)) throw new Error(`${label} must be a JSON object`);
  if (json.version !== "SETTLEMENT_HISTORY_V1") {
    throw new Error(`${label} version must be SETTLEMENT_HISTORY_V1`);
  }
  const batchesRaw = json.batches;
  // Extended 2026-12-19: every settled batch gets a section (the
  // 2026-12-18 catch-up settlement added pred-2026-12-04..17). The
  // first two sections stay pinned to the original batches; the rest
  // must follow in ascending batch_id order with no duplicates.
  if (!Array.isArray(batchesRaw) || batchesRaw.length < 2) {
    throw new Error(`${label} must carry at least 2 batches`);
  }
  const sStr = (obj: Record<string, unknown>, key: string, where: string): string => {
    const v = obj[key];
    if (typeof v !== "string" || v === "") {
      throw new Error(`${label} ${where}.${key} must be a non-empty string`);
    }
    return v;
  };
  const sNum = (obj: Record<string, unknown>, key: string, where: string): number => {
    const v = obj[key];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new Error(`${label} ${where}.${key} must be a finite number`);
    }
    return v;
  };
  const sPair = (v: unknown, where: string): [number, number] => {
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      typeof v[0] !== "number" ||
      typeof v[1] !== "number" ||
      !Number.isFinite(v[0]) ||
      !Number.isFinite(v[1])
    ) {
      throw new Error(`${label} ${where} must be a [number, number] pair`);
    }
    return [v[0], v[1]];
  };
  const sDir = (v: unknown, where: string): SettlementDirection => {
    if (v !== "home" && v !== "draw" && v !== "away") {
      throw new Error(`${label} ${where} must be home/draw/away`);
    }
    return v;
  };

  const batches: FormalSettlementBatch[] = batchesRaw.map((bRaw, bi) => {
    const where = `batches[${bi}]`;
    if (!isRecord(bRaw)) throw new Error(`${label} ${where} must be an object`);
    const batchId = sStr(bRaw, "batch_id", where);
    if (bi === 0 && batchId !== "pred-2026-12-02") {
      throw new Error(`${label} batches[0] must be pred-2026-12-02`);
    }
    if (bi === 1 && batchId !== "pred-2026-12-03") {
      throw new Error(`${label} batches[1] must be pred-2026-12-03`);
    }
    if (bi > 0) {
      const prevId = (batchesRaw[bi - 1] as Record<string, unknown>).batch_id;
      if (typeof prevId !== "string" || batchId <= prevId) {
        throw new Error(`${label} batches must be in ascending batch_id order`);
      }
    }
    const sources = bRaw.sources;
    if (!Array.isArray(sources) || sources.length < 1) {
      throw new Error(`${label} ${where}.sources must be a non-empty array`);
    }
    const ledgerShas = sources.map((s, si) => {
      if (!isRecord(s)) throw new Error(`${label} ${where}.sources[${si}] must be an object`);
      const sha = sStr(s, "sha256", `${where}.sources[${si}]`);
      if (!/^[0-9a-f]{64}$/.test(sha)) {
        throw new Error(`${label} ${where}.sources[${si}].sha256 must be 64 hex chars`);
      }
      sStr(s, "file", `${where}.sources[${si}]`);
      return sha;
    });
    const rowsRaw = bRaw.rows;
    if (!Array.isArray(rowsRaw) || rowsRaw.length < 1) {
      throw new Error(`${label} ${where}.rows must be a non-empty array`);
    }
    const rows: FormalSettlementRow[] = rowsRaw.map((rRaw, ri) => {
      const rw = `${where}.rows[${ri}]`;
      if (!isRecord(rRaw)) throw new Error(`${label} ${rw} must be an object`);
      const matchId = sStr(rRaw, "match_id", rw);
      const idCheck = validateMatchId(matchId);
      if (!idCheck.ok) throw new Error(`${label} ${rw} bad match_id: ${idCheck.reason}`);
      const actualScore = sStr(rRaw, "actual_score", rw);
      if (!/^\d+-\d+$/.test(actualScore)) {
        throw new Error(`${label} ${rw} bad actual_score ${actualScore}`);
      }
      const actualWdl = sDir(rRaw.actual_wdl, `${rw}.actual_wdl`);
      if (sStr(rRaw, "actual_wdl_zh", rw) !== SETTLEMENT_WDL_ZH[actualWdl]) {
        throw new Error(`${label} ${rw} actual_wdl_zh does not match actual_wdl`);
      }
      const tracksRaw = rRaw.tracks;
      if (!isRecord(tracksRaw)) throw new Error(`${label} ${rw}.tracks must be an object`);
      const tracks: Record<string, FormalSettlementTrackRow> = {};
      for (const name of SETTLEMENT_TRACKS) {
        const t = tracksRaw[name];
        if (!isRecord(t)) throw new Error(`${label} ${rw}.tracks.${name} must be an object`);
        if (t.direction === null) {
          // 不适用 track (model-only match, no market odds).
          if (t.direction_zh !== "—（不适用）" || t.hit !== null) {
            throw new Error(
              `${label} ${rw}.tracks.${name} null direction must carry —（不适用） and null hit`,
            );
          }
          tracks[name] = { direction: null, directionZh: "—（不适用）", hit: null };
          continue;
        }
        const direction = sDir(t.direction, `${rw}.tracks.${name}.direction`);
        if (sStr(t, "direction_zh", `${rw}.tracks.${name}`) !== SETTLEMENT_WDL_ZH[direction]) {
          throw new Error(`${label} ${rw}.tracks.${name}.direction_zh does not match direction`);
        }
        if (typeof t.hit !== "boolean") {
          throw new Error(`${label} ${rw}.tracks.${name}.hit must be a boolean`);
        }
        tracks[name] = { direction, directionZh: SETTLEMENT_WDL_ZH[direction], hit: t.hit };
      }
      return {
        matchId,
        sportteryNumber: sStr(rRaw, "sporttery_number", rw),
        kickoffBeijing: sStr(rRaw, "kickoff_beijing", rw),
        home: sStr(rRaw, "home", rw),
        away: sStr(rRaw, "away", rw),
        actualScore,
        actualWdl,
        actualWdlZh: SETTLEMENT_WDL_ZH[actualWdl],
        tracks,
      };
    });
    const ids = rows.map((r) => r.matchId);
    if (new Set(ids).size !== ids.length) {
      throw new Error(`${label} ${where}.rows contain duplicate match_id`);
    }
    const kickoffs = rows.map((r) => r.kickoffBeijing);
    if (kickoffs.join(",") !== [...kickoffs].sort().join(",")) {
      throw new Error(`${label} ${where}.rows must be sorted by kickoff_beijing`);
    }
    const nSettled = sNum(bRaw, "n_settled", where);
    if (nSettled !== rows.length) {
      throw new Error(`${label} ${where}.n_settled must equal rows.length`);
    }
    const aggRaw = bRaw.aggregate;
    if (!isRecord(aggRaw)) throw new Error(`${label} ${where}.aggregate must be an object`);
    const aggregate: Record<string, FormalSettlementMetric> = {};
    for (const name of SETTLEMENT_TRACKS) {
      const a = aggRaw[name];
      const aw = `${where}.aggregate.${name}`;
      if (!isRecord(a)) throw new Error(`${label} ${aw} must be an object`);
      const hitRate = sNum(a, "hit_rate", aw);
      if (hitRate < 0 || hitRate > 1) throw new Error(`${label} ${aw}.hit_rate out of [0,1]`);
      const hitCi95 = sPair(a.hit_ci95, `${aw}.hit_ci95`);
      if (hitCi95[0] > hitRate || hitRate > hitCi95[1]) {
        throw new Error(`${label} ${aw}.hit_rate outside its hit_ci95`);
      }
      // Per-track denominator: a model-only match drops out of the
      // market-derived tracks (e.g. pred-2026-12-05 M1 n=12 of 13
      // settled), so n is the track's own, checked against the rows.
      const trackN = sNum(a, "n", aw);
      const rowTrackN = rows.filter((r) => r.tracks[name].hit !== null).length;
      if (trackN !== rowTrackN) {
        throw new Error(
          `${label} ${aw}.n ${trackN} does not match applicable rows ${rowTrackN}`,
        );
      }
      const hits = sNum(a, "hits", aw);
      if (hits !== Math.round(hitRate * trackN)) {
        throw new Error(`${label} ${aw}.hits does not match hit_rate * n`);
      }
      const recomputed = rows.filter((r) => r.tracks[name].hit === true).length;
      if (recomputed !== hits) {
        throw new Error(
          `${label} ${aw}.hits ${hits} does not match hits recomputed from rows ${recomputed}`,
        );
      }
      const metric = (key: string): { value: number | null; ci: [number, number] | null } => {
        const v = a[key];
        const ci = a[`${key}_ci95`];
        if (name === "p_cal") {
          if (v !== null || ci !== null) {
            throw new Error(`${label} ${aw}.${key} must be null for p_cal (not a normalised distribution)`);
          }
          return { value: null, ci: null };
        }
        if (typeof v !== "number" || !Number.isFinite(v)) {
          throw new Error(`${label} ${aw}.${key} must be a finite number`);
        }
        const pair = sPair(ci, `${aw}.${key}_ci95`);
        if (pair[0] > v || v > pair[1]) {
          throw new Error(`${label} ${aw}.${key} outside its ci95`);
        }
        return { value: v, ci: pair };
      };
      const rps = metric("rps");
      const logloss = metric("logloss");
      const brier = metric("brier");
      aggregate[name] = {
        label: sStr(a, "label", aw),
        n: trackN,
        hits,
        hitRate,
        hitCi95,
        rps: rps.value,
        rpsCi95: rps.ci,
        logloss: logloss.value,
        loglossCi95: logloss.ci,
        brier: brier.value,
        brierCi95: brier.ci,
      };
    }
    return {
      batchId,
      settlementRun: sStr(bRaw, "settlement_run", where),
      settledAtUtc: sStr(bRaw, "settled_at_utc", where),
      settledAtBeijing: sStr(bRaw, "settled_at_beijing", where),
      settledAtMainUtc:
        typeof bRaw.settled_at_main_utc === "string" ? bRaw.settled_at_main_utc : null,
      nSettled,
      note: sStr(bRaw, "note", where),
      ledgerShas,
      rows,
      aggregate,
    };
  });
  settlementCached = { version: "SETTLEMENT_HISTORY_V1", batches };
  return settlementCached;
}
