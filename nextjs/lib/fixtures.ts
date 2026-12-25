// Step 1 — jingcai Fixture (r2 §5 Step 1).
// Replaces the Step 0 base shapes (which carried Elo and called lib/model).
// A Fixture is built ONLY from a status.json on-sale entry (the official
// on-sale list). No Elo, no re-derived probabilities: probabilities come
// from the frozen entry itself, and are null when the frozen entry carries
// none. Replay data, ESPN schedules and stale lists are never fixtures.
//
// Adapter contract (expected status.json match-entry shape, from
// src/match_detail.py decide_state() + status.json fields_checked):
//   {
//     "match_id": "ENG1:2026-27:T024:T027",            // internal id, required
//     "league": "ENG1" | { "id": "ENG1", "name": "英超" },
//     "teams": { "home": { "team_id": "T024", "name": "伯恩茅斯" },
//                "away": { "team_id": "T027", "name": "布伦特福德" } },
//     "kickoff_time": "2026-12-03T20:00:00Z",          // ISO, required
//     "on_sale": true,                                 // must be true
//     "official": {
//       "sporttery_number": "001",                     // required, non-null
//       "official_odds": { "home": 1.80, "draw": 3.40, "away": 4.20 } | null,
//       "official_handicap_line": "-0.5" | null,
//       "sale_cutoff": "2026-12-03T19:30:00Z" | null
//     },
//     "probabilities": { ... } | null,                 // frozen probs, optional
//     // Amendment 1a/1b (contract v1.4, 2026-12-03): probabilities gains
//     // "total_goals_three_band" {"0-1","2-3","4+": p} (the three-band
//     // total-goals distribution, verbatim from the supplement), and the
//     // entry gains "model_inputs" {elo_home, elo_away, lambda_home,
//     // lambda_away, elo_source} (Elo + V1 λ, verbatim). Both are
//     // optional: null/absent on batches predating the amendment.
//     "model_inputs": { ... } | null,                 // frozen, optional
//     "updated_at": ... | null,
//     "availability_status": "..." | null
//   }
// Any entry that fails these checks throws: the build fails closed instead
// of silently dropping a match or showing a half-valid fixture. This shape
// has NOT yet been verified against a real on-sale entry (the current frozen
// list is empty, status DATA_NOT_READY); the first real DATA_READY entry is
// the verification point — if its shape differs, the adapter (not the data)
// must be fixed.
export type LeagueCode =
  | "ENG1"
  | "ESP1"
  | "ITA1"
  | "GER1"
  | "FRA1"
  | "NED1"
  | "GER2"
  | "NOR1"
  | "ENG2"
  | "POR1"
  | "NED2"
  | "FRA2"
  | "DEN1"
  | "SRB1"
  | "TUR1"
  | "CRO1"
  | "SWE1"
  | "FIN1"
  | "BEL1"
  | "KAZ1"
  | "GIB1";

export const LEAGUE_CODES: readonly LeagueCode[] = [
  "ENG1",
  "ESP1",
  "ITA1",
  "GER1",
  "FRA1",
  "NED1",
  "GER2",
  "NOR1",
  "ENG2",
  "POR1",
  "NED2",
  "FRA2",
  "DEN1",
  "SRB1",
  "TUR1",
  "CRO1",
  "SWE1",
  "FIN1",
  "BEL1",
  "KAZ1",
  "GIB1",
];

/** Display names for the twenty-one leagues (standard Chinese names, not data).
 * Extended 2026-12-03 for the Stage-1 supplementary Elo: NED1 Eredivisie
 * （荷甲）, GER2 2. Bundesliga （德乙）, NOR1 Eliteserien （挪超）, ENG2
 * Championship （英冠）. Extended 2026-12-25 fast lane: POR1/NED2/FRA2 plus
 * cup domestic codes DEN1/SRB1/TUR1/CRO1/SWE1/FIN1/BEL1/KAZ1/GIB1. */
export const LEAGUE_NAMES: Record<LeagueCode, string> = {
  ENG1: "英超",
  ESP1: "西甲",
  ITA1: "意甲",
  GER1: "德甲",
  FRA1: "法甲",
  NED1: "荷甲",
  GER2: "德乙",
  NOR1: "挪超",
  ENG2: "英冠",
  POR1: "葡超",
  NED2: "荷乙",
  FRA2: "法乙",
  DEN1: "丹超",
  SRB1: "塞超",
  TUR1: "土超",
  CRO1: "克甲",
  SWE1: "瑞超",
  FIN1: "芬超",
  BEL1: "比甲",
  KAZ1: "哈超",
  GIB1: "直布罗陀超",
};

/** One win/draw/lose probability triple (pure numbers, sum ≈ 1). */
export interface WdlProb {
  home: number;
  draw: number;
  away: number;
}

/**
 * Frozen WDL probability tracks (match_detail_contract.json
 * five_plays_layout.win_draw_lose). M0 is the pure-model track; M1 is
 * market-implied; M2/M3 are fusion tracks. The four tracks are recorded
 * and shown separately — never mixed into one number.
 */
export interface FrozenWdlTracks {
  pure_model: WdlProb; // M0
  market_implied: WdlProb | null; // M1
  fusion_50_50: WdlProb | null; // M2
  fusion_22_78: WdlProb | null; // M3
}

export interface FrozenProbabilities {
  wdl: FrozenWdlTracks;
  score_top1: { score: string; p: number } | null;
  score_top3: Array<{ score: string; p: number }>;
  total_goals_top: { band: string; p: number } | null;
  /** Three-band total-goals distribution (0-1 / 2-3 / 4+), amendment
   * 1a/1b (contract v1.4) — null on batches predating the amendment.
   * A band distribution, NOT the exact-count mode in total_goals_top:
   * the two are labelled separately and never mixed. */
  total_goals_three_band: { "0-1": number; "2-3": number; "4+": number } | null;
  half_full_top: { half_full: string; p: number } | null;
}

/** Frozen model inputs (amendment 1a/1b, contract v1.4): Elo ratings and
 * V1 expected goals (λ), copied verbatim from the supplement, plus the
 * verbatim Elo source label. Null on batches predating the amendment.
 * λ here is the site's V1 λ — never the daily report's λ v5. */
export interface ModelInputs {
  elo_home: number;
  elo_away: number;
  lambda_home: number;
  lambda_away: number;
  elo_source: string;
}

export interface JingcaiTeam {
  team_id: string;
  name: string;
}

export interface Fixture {
  /** Internal match id, {LEAGUE}:{season}:{home_id}:{away_id}. */
  match_id: string;
  /**
   * URL slug for /match/[slug]/ — the match_id itself. Colons are valid
   * path-segment characters (RFC 3986 pchar); the build writes the file
   * under out/match/<match_id>/ and links use encodeURIComponent, which
   * GitHub Pages decodes back to the same file. Verified by the Step 1
   * colon mechanism probe (see STEP1_COMPLETION_REPORT.md).
   */
  slug: string;
  /** Official on-sale number, e.g. "001". Never derived from the internal id. */
  sporttery_number: string;
  league: { id: LeagueCode; name: string };
  home: JingcaiTeam;
  away: JingcaiTeam;
  /** ISO kickoff time. Rendered in Beijing time (Asia/Shanghai). */
  kickoff_time: string;
  on_sale: boolean;
  /** Official sporttery decimal odds (体彩赔率), or null when not frozen. */
  official_odds: WdlProb | null;
  official_handicap_line: string | null;
  /** ISO sale cutoff, or null when not frozen. */
  sale_cutoff: string | null;
  availability_status: string | null;
  /** Frozen probabilities, or null when the entry carries none. */
  probabilities: FrozenProbabilities | null;
  /** Frozen model inputs (Elo + V1 λ + source label), or null when the
   * entry's batch predates the 1a/1b amendment (contract v1.4). */
  model_inputs: ModelInputs | null;
  /** Frozen narrative block (phase 2, contract v1.5), or null when the
   * entry's batch predates the amendment or the match had no manuscript
   * entry. The page omits the whole narrative section when null. */
  narrative: NarrativeBlock | null;
}

function fail(msg: string): never {
  throw new Error(`status.json match entry rejected: ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function reqString(
  obj: Record<string, unknown>,
  key: string,
  where: string,
): string {
  const v = obj[key];
  if (typeof v !== "string" || v === "") fail(`${where}.${key} must be a non-empty string`);
  return v as string;
}

function optString(obj: Record<string, unknown>, key: string, where: string): string | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") fail(`${where}.${key} must be a string or null`);
  return v;
}

function optWdl(obj: unknown, where: string): WdlProb | null {
  if (obj === null || obj === undefined) return null;
  if (!isRecord(obj)) fail(`${where} must be an object {home,draw,away} or null`);
  const out: WdlProb = { home: NaN, draw: NaN, away: NaN };
  for (const k of ["home", "draw", "away"] as const) {
    const v = obj[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      fail(`${where}.${k} must be a finite number`);
    }
    out[k] = v;
  }
  return out;
}

function optProbTriple(obj: unknown, where: string): WdlProb | null {
  const w = optWdl(obj, where);
  if (w === null) return null;
  for (const k of ["home", "draw", "away"] as const) {
    if (w[k] < 0 || w[k] > 1) fail(`${where}.${k} must be a probability in [0,1]`);
  }
  const sum = w.home + w.draw + w.away;
  if (Math.abs(sum - 1) > 0.02) {
    fail(`${where} must sum to 1 (got ${sum.toFixed(4)})`);
  }
  return w;
}

function parseProbabilities(raw: unknown, where: string): FrozenProbabilities | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) fail(`${where}.probabilities must be an object or null`);
  const wdlRaw = raw.wdl;
  if (!isRecord(wdlRaw)) fail(`${where}.probabilities.wdl is required when probabilities is present`);
  const pure = optProbTriple(wdlRaw.pure_model, `${where}.probabilities.wdl.pure_model`);
  if (pure === null) fail(`${where}.probabilities.wdl.pure_model (M0) is required`);
  const top3Raw = raw.score_top3;
  let top3: Array<{ score: string; p: number }> = [];
  if (top3Raw !== null && top3Raw !== undefined) {
    if (!Array.isArray(top3Raw)) fail(`${where}.probabilities.score_top3 must be an array`);
    top3 = top3Raw.map((e, i) => {
      if (!isRecord(e) || typeof e.score !== "string" || typeof e.p !== "number") {
        fail(`${where}.probabilities.score_top3[${i}] must be {score, p}`);
      }
      return { score: e.score, p: e.p };
    });
  }
  const top1Raw = raw.score_top1;
  const top1 =
    top1Raw === null || top1Raw === undefined
      ? null
      : isRecord(top1Raw) && typeof top1Raw.score === "string" && typeof top1Raw.p === "number"
        ? { score: top1Raw.score, p: top1Raw.p }
        : fail(`${where}.probabilities.score_top1 must be {score, p} or null`);
  const tgRaw = raw.total_goals_top;
  const tg =
    tgRaw === null || tgRaw === undefined
      ? null
      : isRecord(tgRaw) && typeof tgRaw.band === "string" && typeof tgRaw.p === "number"
        ? { band: tgRaw.band, p: tgRaw.p }
        : fail(`${where}.probabilities.total_goals_top must be {band, p} or null`);
  // Amendment 1a/1b: the three-band distribution is optional (absent on
  // batches predating contract v1.4) but, when present, is validated the
  // same way the generator checks it: exact band keys, probabilities in
  // [0,1], sum 1±0.001, and — ONLY on an exact tie for the max band — the
  // mode's band must be IN the set of max bands (GPT condition 3, mirrored
  // from daily_build.py). With no tie there is no assertion: the 4+ band
  // aggregates 4/5/6/7+ goals, so P(4+) can exceed P(2-3) while the
  // exact-count mode is still 3 goals (band 2-3).
  const tbRaw = raw.total_goals_three_band;
  let tb: FrozenProbabilities["total_goals_three_band"] = null;
  if (tbRaw !== null && tbRaw !== undefined) {
    if (!isRecord(tbRaw)) {
      fail(`${where}.probabilities.total_goals_three_band must be an object or null`);
    }
    const tbOut = { "0-1": NaN, "2-3": NaN, "4+": NaN };
    for (const k of ["0-1", "2-3", "4+"] as const) {
      const v = tbRaw[k];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) {
        fail(`${where}.probabilities.total_goals_three_band.${k} must be a probability in [0,1]`);
      }
      tbOut[k] = v;
    }
    if (Math.abs(tbOut["0-1"] + tbOut["2-3"] + tbOut["4+"] - 1) > 0.001) {
      fail(`${where}.probabilities.total_goals_three_band must sum to 1`);
    }
    if (tg !== null) {
      // GPT condition 3 (mirrors daily_build.py): ONLY on an exact tie
      // for the max band, the mode's band must be IN the set of max bands
      // — not just equal to the first max the program happens to pick.
      // With no tie there is no assertion.
      const maxV = Math.max(tbOut["0-1"], tbOut["2-3"], tbOut["4+"]);
      const maxBands = (Object.keys(tbOut) as Array<keyof typeof tbOut>).filter(
        (k) => tbOut[k] === maxV,
      );
      const modeBand =
        tg.band === "0" || tg.band === "1"
          ? "0-1"
          : tg.band === "2" || tg.band === "3"
            ? "2-3"
            : "4+";
      if (maxBands.length > 1 && !maxBands.includes(modeBand as keyof typeof tbOut)) {
        fail(
          `${where}.probabilities.total_goals_three_band max bands (${maxBands.join(",")}) ` +
            `do not contain total_goals_top mode (${tg.band} -> ${modeBand})`,
        );
      }
    }
    tb = tbOut;
  }
  const hfRaw = raw.half_full_top;
  const hf =
    hfRaw === null || hfRaw === undefined
      ? null
      : isRecord(hfRaw) && typeof hfRaw.half_full === "string" && typeof hfRaw.p === "number"
        ? { half_full: hfRaw.half_full, p: hfRaw.p }
        : fail(`${where}.probabilities.half_full_top must be {half_full, p} or null`);
  return {
    wdl: {
      pure_model: pure,
      market_implied: optProbTriple(wdlRaw.market_implied, `${where}.probabilities.wdl.market_implied`),
      fusion_50_50: optProbTriple(wdlRaw.fusion_50_50, `${where}.probabilities.wdl.fusion_50_50`),
      fusion_22_78: optProbTriple(wdlRaw.fusion_22_78, `${where}.probabilities.wdl.fusion_22_78`),
    },
    score_top1: top1,
    score_top3: top3,
    total_goals_top: tg,
    total_goals_three_band: tb,
    half_full_top: hf,
  };
}

/** Parse the frozen model_inputs block (amendment 1a/1b, contract v1.4).
 * Optional: absent/null on batches predating the amendment. When present,
 * Elo must be finite and λ finite POSITIVE (GPT condition 3), and
 * elo_source a non-empty string. */
function parseModelInputs(raw: unknown, where: string): ModelInputs | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) fail(`${where}.model_inputs must be an object or null`);
  const out: ModelInputs = {
    elo_home: NaN,
    elo_away: NaN,
    lambda_home: NaN,
    lambda_away: NaN,
    elo_source: "",
  };
  for (const k of ["elo_home", "elo_away"] as const) {
    const v = raw[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      fail(`${where}.model_inputs.${k} must be a finite number`);
    }
    out[k] = v;
  }
  for (const k of ["lambda_home", "lambda_away"] as const) {
    const v = raw[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
      fail(`${where}.model_inputs.${k} must be a finite positive number`);
    }
    out[k] = v;
  }
  const src = raw.elo_source;
  if (typeof src !== "string" || src === "") {
    fail(`${where}.model_inputs.elo_source must be a non-empty string`);
  }
  out.elo_source = src;
  return out;
}

/** Parse the frozen narrative block (phase 2, contract v1.5).
 * Optional: absent/null on batches predating the amendment. When
 * present, every text field is validated the same way the generator
 * checks it (narrative_merge.py): Unicode code-point lengths —
 * Array.from(text).length, the JS side of the GPT-approved counting
 * rule — per-segment limits, no truncation, forbidden tier-label
 * phrases rejected. Rankings follow GPT condition A (rank/points are
 * integers or null; UNVERIFIED forces null/null and the page shows
 * 未核实). Amendments follow GPT scheme (a): an append-only array of
 * {amendment_id, amended_at, reason, source, changes[{path, before,
 * after}]}. The site does NOT re-verify the amplifiers against M0/M1/λ
 * or the odds_change numbers against frozen odds — the generator owns
 * those cross-checks at merge time; the parser here validates shape,
 * types, lengths and forbidden phrases as build-time defence in depth.
 * A malformed block fails the build (fail-closed); a missing block
 * renders as no narrative section at all. */
export interface NarrativeSource {
  manuscript_id: string;
  manuscript_file: string | null;
  sha256: string;
  batch_id: string | null;
}
export interface NarrativeRankingSide {
  league_name: string;
  rank: number | null;
  points: number | null;
  verification_status: "VERIFIED" | "UNVERIFIED";
  verified_via: string | null;
}
export interface NarrativeRankings {
  home: NarrativeRankingSide;
  away: NarrativeRankingSide;
  note: string | null;
}
export interface NarrativeOddsChange {
  text: string;
  had_prev: WdlProb;
  had_now: WdlProb;
  prev_batch: string | null;
}
export interface NarrativeAmplifierItem {
  id: number;
  name: string;
  triggered: boolean;
  count: number;
}
export interface NarrativeAmplifiers {
  triggered_count: number;
  items: NarrativeAmplifierItem[];
  summary: string;
  caliber: string;
}
export interface NarrativeAmendmentChange {
  path: string;
  before: string | number | null;
  after: string | number | null;
}
export interface NarrativeAmendment {
  amendment_id: string;
  amended_at: string;
  reason: string;
  source: string;
  changes: NarrativeAmendmentChange[];
}
export interface NarrativeBlock {
  source: NarrativeSource;
  five_elements: {
    tactics: string | null;
    squad: string | null;
    environment: string | null;
    home_away: string | null;
    motivation: string | null;
  } | null;
  outside_voices: { consensus: string | null; dissent: string | null } | null;
  upset_script: string | null;
  rankings: NarrativeRankings | null;
  odds_change: NarrativeOddsChange | null;
  amplifiers: NarrativeAmplifiers | null;
  amendments: NarrativeAmendment[];
}

const NARRATIVE_LIMIT_FIVE = 400;
const NARRATIVE_LIMIT_VOICES = 300;
const NARRATIVE_LIMIT_SCRIPT = 200;
const NARRATIVE_LIMIT_ODDS_TEXT = 200; // round-13 proposal, see rules doc
const NARRATIVE_LIMIT_AMPS_SUMMARY = 200; // round-13 proposal
const NARRATIVE_LIMIT_AMP_NAME = 20; // round-13 proposal
const NARRATIVE_LIMIT_RANK_NOTE = 100; // round-13 proposal
const NARRATIVE_AMP_NAMES: Record<number, string> = {
  1: "总进球期望低",
  2: "实力差小",
  3: "强队 3 天内第二场",
  4: "强队轮换",
  5: "动机不对称",
  6: "风格错配",
  7: "弱队主场",
  8: "场地/天气劣化",
  9: "强队核心缺阵",
  10: "模型–市场差",
};
const NARRATIVE_AMENDABLE_PATHS = new Set([
  "five_elements.tactics",
  "five_elements.squad",
  "five_elements.environment",
  "five_elements.home_away",
  "five_elements.motivation",
  "outside_voices.consensus",
  "outside_voices.dissent",
  "upset_script",
  "odds_change.text",
  "rankings.home.rank",
  "rankings.home.points",
  "rankings.away.rank",
  "rankings.away.points",
  "amplifiers.summary",
]);
const NARRATIVE_FORBIDDEN_SCRIPT = [
  /[ABC]\s*档/,
  /禁胆/,
  /结构性冷门风险/,
  /最危险/,
  /条放大器/,
  /干净胆/,
];
const NARRATIVE_FORBIDDEN_TEXT = NARRATIVE_FORBIDDEN_SCRIPT.slice(0, 3);

function cplen(s: string): number {
  // GPT-approved counting: Unicode code points, not UTF-8 bytes.
  return Array.from(s).length;
}

function checkNarrativeText(
  v: unknown,
  where: string,
  limit: number,
  forbidden: RegExp[],
): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") fail(`${where} must be a string or null`);
  if (v === "") return null;
  if (cplen(v) > limit) {
    fail(`${where} is ${cplen(v)} code points, exceeds limit ${limit}`);
  }
  for (const pat of forbidden) {
    if (pat.test(v)) {
      fail(`${where} contains a forbidden tier-label phrase (${pat})`);
    }
  }
  return v;
}

function parseNarrativeRankingSide(
  raw: unknown,
  where: string,
): NarrativeRankingSide | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) fail(`${where} must be an object or null`);
  const league = raw.league_name;
  if (typeof league !== "string" || league === "") {
    fail(`${where}.league_name must be a non-empty string`);
  }
  const vs = raw.verification_status;
  if (vs !== "VERIFIED" && vs !== "UNVERIFIED") {
    fail(`${where}.verification_status must be VERIFIED or UNVERIFIED`);
  }
  const rank = raw.rank;
  const points = raw.points;
  for (const [name, v] of [
    ["rank", rank],
    ["points", points],
  ] as const) {
    if (v !== null && (typeof v !== "number" || !Number.isInteger(v))) {
      fail(`${where}.${name} must be an integer or null`);
    }
  }
  if (vs === "UNVERIFIED") {
    if (rank !== null || points !== null) {
      fail(`${where}: UNVERIFIED requires rank and points null`);
    }
  } else {
    if (rank === null || points === null) {
      fail(`${where}: VERIFIED requires integer rank and points`);
    }
    if ((rank as number) < 1 || (points as number) < 0) {
      fail(`${where}: rank >= 1 and points >= 0 required`);
    }
  }
  const via = raw.verified_via;
  if (via !== null && via !== undefined && typeof via !== "string") {
    fail(`${where}.verified_via must be a string or null`);
  }
  return {
    league_name: league,
    rank: rank as number | null,
    points: points as number | null,
    verification_status: vs,
    verified_via: (via as string | null) ?? null,
  };
}

function parseNarrative(raw: unknown, where: string): NarrativeBlock | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) fail(`${where}.narrative must be an object or null`);
  const srcRaw = raw.source;
  if (!isRecord(srcRaw)) fail(`${where}.narrative.source is required`);
  const manuscriptId = srcRaw.manuscript_id;
  if (typeof manuscriptId !== "string" || manuscriptId === "") {
    fail(`${where}.narrative.source.manuscript_id must be a non-empty string`);
  }
  if (cplen(manuscriptId) > 100) {
    fail(`${where}.narrative.source.manuscript_id exceeds 100 code points`);
  }
  const sha = srcRaw.sha256;
  if (typeof sha !== "string" || sha === "") {
    fail(`${where}.narrative.source.sha256 must be a non-empty string`);
  }
  const srcFile = srcRaw.manuscript_file;
  if (srcFile !== null && srcFile !== undefined && typeof srcFile !== "string") {
    fail(`${where}.narrative.source.manuscript_file must be a string or null`);
  }
  const srcBatch = srcRaw.batch_id;
  if (srcBatch !== null && srcBatch !== undefined && typeof srcBatch !== "string") {
    fail(`${where}.narrative.source.batch_id must be a string or null`);
  }
  const source: NarrativeSource = {
    manuscript_id: manuscriptId,
    manuscript_file: (srcFile as string | null) ?? null,
    sha256: sha,
    batch_id: (srcBatch as string | null) ?? null,
  };

  let five: NarrativeBlock["five_elements"] = null;
  const fiveRaw = raw.five_elements;
  if (fiveRaw !== null && fiveRaw !== undefined) {
    if (!isRecord(fiveRaw)) fail(`${where}.narrative.five_elements must be an object or null`);
    five = {
      tactics: checkNarrativeText(fiveRaw.tactics, `${where}.narrative.five_elements.tactics`, NARRATIVE_LIMIT_FIVE, NARRATIVE_FORBIDDEN_TEXT),
      squad: checkNarrativeText(fiveRaw.squad, `${where}.narrative.five_elements.squad`, NARRATIVE_LIMIT_FIVE, NARRATIVE_FORBIDDEN_TEXT),
      environment: checkNarrativeText(fiveRaw.environment, `${where}.narrative.five_elements.environment`, NARRATIVE_LIMIT_FIVE, NARRATIVE_FORBIDDEN_TEXT),
      home_away: checkNarrativeText(fiveRaw.home_away, `${where}.narrative.five_elements.home_away`, NARRATIVE_LIMIT_FIVE, NARRATIVE_FORBIDDEN_TEXT),
      motivation: checkNarrativeText(fiveRaw.motivation, `${where}.narrative.five_elements.motivation`, NARRATIVE_LIMIT_FIVE, NARRATIVE_FORBIDDEN_TEXT),
    };
    if (Object.values(five).every((v) => v === null)) five = null;
  }

  let voices: NarrativeBlock["outside_voices"] = null;
  const voicesRaw = raw.outside_voices;
  if (voicesRaw !== null && voicesRaw !== undefined) {
    if (!isRecord(voicesRaw)) fail(`${where}.narrative.outside_voices must be an object or null`);
    voices = {
      consensus: checkNarrativeText(voicesRaw.consensus, `${where}.narrative.outside_voices.consensus`, NARRATIVE_LIMIT_VOICES, NARRATIVE_FORBIDDEN_TEXT),
      dissent: checkNarrativeText(voicesRaw.dissent, `${where}.narrative.outside_voices.dissent`, NARRATIVE_LIMIT_VOICES, NARRATIVE_FORBIDDEN_TEXT),
    };
    if (voices.consensus === null && voices.dissent === null) voices = null;
  }

  const upset = checkNarrativeText(
    raw.upset_script,
    `${where}.narrative.upset_script`,
    NARRATIVE_LIMIT_SCRIPT,
    NARRATIVE_FORBIDDEN_SCRIPT,
  );

  let rankings: NarrativeRankings | null = null;
  const rkRaw = raw.rankings;
  if (rkRaw !== null && rkRaw !== undefined) {
    if (!isRecord(rkRaw)) fail(`${where}.narrative.rankings must be an object or null`);
    const home = parseNarrativeRankingSide(rkRaw.home, `${where}.narrative.rankings.home`);
    const away = parseNarrativeRankingSide(rkRaw.away, `${where}.narrative.rankings.away`);
    if (home === null && away === null) {
      rankings = null;
    } else if (home === null || away === null) {
      fail(`${where}.narrative.rankings: home and away must both be present`);
    } else {
      const note = rkRaw.note;
      if (note !== null && note !== undefined) {
        if (typeof note !== "string" || note === "") {
          fail(`${where}.narrative.rankings.note must be a non-empty string or null`);
        }
        if (cplen(note) > NARRATIVE_LIMIT_RANK_NOTE) {
          fail(`${where}.narrative.rankings.note exceeds ${NARRATIVE_LIMIT_RANK_NOTE} code points`);
        }
      }
      rankings = { home, away, note: (note as string | null) ?? null };
    }
  }

  let odds: NarrativeOddsChange | null = null;
  const oddsRaw = raw.odds_change;
  if (oddsRaw !== null && oddsRaw !== undefined) {
    if (!isRecord(oddsRaw)) fail(`${where}.narrative.odds_change must be an object or null`);
    const text = checkNarrativeText(oddsRaw.text, `${where}.narrative.odds_change.text`, NARRATIVE_LIMIT_ODDS_TEXT, []);
    if (text === null) fail(`${where}.narrative.odds_change.text is required when odds_change is present`);
    const readOdds = (key: string): WdlProb => {
      const o = oddsRaw[key];
      if (!isRecord(o)) fail(`${where}.narrative.odds_change.${key} must be {home,draw,away}`);
      const out: WdlProb = { home: NaN, draw: NaN, away: NaN };
      for (const k of ["home", "draw", "away"] as const) {
        const v = o[k];
        if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
          fail(`${where}.narrative.odds_change.${key}.${k} must be a positive finite number`);
        }
        out[k] = v;
      }
      return out;
    };
    const prevBatch = oddsRaw.prev_batch;
    if (prevBatch !== null && prevBatch !== undefined && typeof prevBatch !== "string") {
      fail(`${where}.narrative.odds_change.prev_batch must be a string or null`);
    }
    odds = {
      text,
      had_prev: readOdds("had_prev"),
      had_now: readOdds("had_now"),
      prev_batch: (prevBatch as string | null) ?? null,
    };
  }

  let amps: NarrativeAmplifiers | null = null;
  const ampsRaw = raw.amplifiers;
  if (ampsRaw !== null && ampsRaw !== undefined) {
    if (!isRecord(ampsRaw)) fail(`${where}.narrative.amplifiers must be an object or null`);
    const itemsRaw = ampsRaw.items;
    if (!Array.isArray(itemsRaw) || itemsRaw.length !== 10) {
      fail(`${where}.narrative.amplifiers.items must be an array of exactly 10 items`);
    }
    const seen = new Set<number>();
    const items: NarrativeAmplifierItem[] = itemsRaw.map((it, i) => {
      const iw = `${where}.narrative.amplifiers.items[${i}]`;
      if (!isRecord(it)) fail(`${iw} must be an object`);
      const id = it.id;
      if (typeof id !== "number" || !Number.isInteger(id) || !(id in NARRATIVE_AMP_NAMES)) {
        fail(`${iw}.id must be one of 1..10`);
      }
      if (seen.has(id)) fail(`${where}.narrative.amplifiers: duplicate id ${id}`);
      seen.add(id);
      const name = it.name;
      if (typeof name !== "string" || name === "") fail(`${iw}.name must be a non-empty string`);
      if (cplen(name) > NARRATIVE_LIMIT_AMP_NAME) fail(`${iw}.name exceeds ${NARRATIVE_LIMIT_AMP_NAME} code points`);
      if (name !== NARRATIVE_AMP_NAMES[id]) fail(`${iw}.name ${JSON.stringify(name)} != frozen name for id ${id}`);
      const trig = it.triggered;
      const count = it.count;
      if (typeof trig !== "boolean") fail(`${iw}.triggered must be a boolean`);
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
        fail(`${iw}.count must be a non-negative integer`);
      }
      if (id === 10 ? count > 2 : count > 1) fail(`${iw}.count out of range for id ${id}`);
      if (trig !== count > 0) fail(`${iw}: triggered must equal (count > 0)`);
      return { id, name, triggered: trig, count };
    });
    items.sort((a, b) => a.id - b.id);
    const total = items.reduce((s, it) => s + it.count, 0);
    const tc = ampsRaw.triggered_count;
    if (typeof tc !== "number" || !Number.isInteger(tc) || tc !== total) {
      fail(`${where}.narrative.amplifiers.triggered_count must equal the sum of item counts (${total})`);
    }
    const summary = checkNarrativeText(ampsRaw.summary, `${where}.narrative.amplifiers.summary`, NARRATIVE_LIMIT_AMPS_SUMMARY, []);
    if (summary === null) fail(`${where}.narrative.amplifiers.summary is required when amplifiers is present`);
    for (const it of items) {
      if (it.triggered && !summary.includes(it.name)) {
        fail(`${where}.narrative.amplifiers.summary must name every triggered item; missing ${JSON.stringify(it.name)}`);
      }
    }
    if (!summary.includes(String(tc))) {
      fail(`${where}.narrative.amplifiers.summary must contain the triggered count ${tc}`);
    }
    const caliber = ampsRaw.caliber;
    if (typeof caliber !== "string" || caliber === "") {
      fail(`${where}.narrative.amplifiers.caliber must be a non-empty string`);
    }
    amps = { triggered_count: tc, items, summary, caliber };
  }

  const amendments: NarrativeAmendment[] = [];
  const amdsRaw = raw.amendments;
  if (amdsRaw !== null && amdsRaw !== undefined) {
    if (!Array.isArray(amdsRaw)) fail(`${where}.narrative.amendments must be an array or null`);
    const seenIds = new Set<string>();
    for (const [i, a] of amdsRaw.entries()) {
      const aw = `${where}.narrative.amendments[${i}]`;
      if (!isRecord(a)) fail(`${aw} must be an object`);
      const aid = a.amendment_id;
      if (typeof aid !== "string" || aid === "") fail(`${aw}.amendment_id must be a non-empty string`);
      if (seenIds.has(aid)) fail(`${aw}: duplicate amendment_id ${JSON.stringify(aid)}`);
      seenIds.add(aid);
      const at = a.amended_at;
      if (typeof at !== "string" || Number.isNaN(Date.parse(at))) fail(`${aw}.amended_at must be an ISO timestamp`);
      for (const k of ["reason", "source"] as const) {
        if (typeof a[k] !== "string" || a[k] === "") fail(`${aw}.${k} must be a non-empty string`);
      }
      const changesRaw = a.changes;
      if (!Array.isArray(changesRaw) || changesRaw.length === 0) {
        fail(`${aw}.changes must be a non-empty array`);
      }
      const changes: NarrativeAmendmentChange[] = changesRaw.map((ch, j) => {
        const cw = `${aw}.changes[${j}]`;
        if (!isRecord(ch)) fail(`${cw} must be an object`);
        const path = ch.path;
        if (typeof path !== "string" || !NARRATIVE_AMENDABLE_PATHS.has(path)) {
          fail(`${cw}.path ${JSON.stringify(path)} is not amendable`);
        }
        const before = ch.before;
        const after = ch.after;
        for (const [nm, v] of [
          ["before", before],
          ["after", after],
        ] as const) {
          if (v !== null && typeof v !== "string" && typeof v !== "number") {
            fail(`${cw}.${nm} must be a string, number or null`);
          }
        }
        return { path, before: before as string | number | null, after: after as string | number | null };
      });
      amendments.push({
        amendment_id: aid,
        amended_at: at,
        reason: a.reason as string,
        source: a.source as string,
        changes,
      });
    }
  }

  return {
    source,
    five_elements: five,
    outside_voices: voices,
    upset_script: upset,
    rankings,
    odds_change: odds,
    amplifiers: amps,
    amendments,
  };
}

/**
 * Adapt one status.json match entry to a Fixture. Strict: any missing or
 * malformed required field throws and fails the build (fail-closed).
 * `validateId` is injected so the adapter stays pure: it must accept the
 * match_id format check from lib/contracts.ts (which mirrors
 * src/match_detail.py validate_match_id, minus the server-side registry
 * membership check — membership is enforced by frozen-list membership).
 */
export function statusEntryToFixture(
  entry: unknown,
  validateId: (raw: string) => { ok: true; id: string } | { ok: false; reason: string },
): Fixture {
  if (!isRecord(entry)) fail("entry must be an object");
  const where = `match ${JSON.stringify(entry.match_id ?? null)}`;

  const matchId = reqString(entry, "match_id", where);
  const checked = validateId(matchId);
  if (!checked.ok) fail(`match_id ${JSON.stringify(matchId)} invalid: ${checked.reason}`);
  const idParts = matchId.split(":");
  const leagueCode = idParts[0] as LeagueCode;
  const homeId = idParts[2];
  const awayId = idParts[3];

  // League: string code, or {id, name}.
  let league: Fixture["league"];
  const leagueRaw = entry.league;
  if (typeof leagueRaw === "string") {
    if (!(LEAGUE_CODES as readonly string[]).includes(leagueRaw)) {
      fail(`${where}.league has unknown code ${JSON.stringify(leagueRaw)}`);
    }
    league = { id: leagueRaw as LeagueCode, name: LEAGUE_NAMES[leagueRaw as LeagueCode] };
  } else if (isRecord(leagueRaw) && typeof leagueRaw.id === "string") {
    if (!(LEAGUE_CODES as readonly string[]).includes(leagueRaw.id)) {
      fail(`${where}.league.id has unknown code ${JSON.stringify(leagueRaw.id)}`);
    }
    league = {
      id: leagueRaw.id as LeagueCode,
      name:
        typeof leagueRaw.name === "string" && leagueRaw.name !== ""
          ? leagueRaw.name
          : LEAGUE_NAMES[leagueRaw.id as LeagueCode],
    };
  } else {
    fail(`${where}.league must be a league code string or {id, name}`);
  }
  if (league.id !== leagueCode) {
    fail(`${where}.league (${league.id}) does not match match_id league (${leagueCode})`);
  }

  // Teams: {home: {team_id, name}, away: {...}}; ids must match match_id.
  const teamsRaw = entry.teams;
  if (!isRecord(teamsRaw)) fail(`${where}.teams must be {home, away}`);
  const readTeam = (side: string): JingcaiTeam => {
    const t = teamsRaw[side];
    if (!isRecord(t)) fail(`${where}.teams.${side} must be {team_id, name}`);
    const teamId = reqString(t, "team_id", `${where}.teams.${side}`);
    const name = reqString(t, "name", `${where}.teams.${side}`);
    return { team_id: teamId, name };
  };
  const home = readTeam("home");
  const away = readTeam("away");
  if (home.team_id !== homeId || away.team_id !== awayId) {
    fail(
      `${where}.teams ids (${home.team_id}/${away.team_id}) do not match ` +
        `match_id teams (${homeId}/${awayId})`,
    );
  }
  if (home.team_id === away.team_id) fail(`${where}: home and away team ids are identical`);

  const kickoff = reqString(entry, "kickoff_time", where);
  if (Number.isNaN(Date.parse(kickoff))) fail(`${where}.kickoff_time is not a valid ISO time`);

  if (entry.on_sale !== true) {
    fail(`${where}.on_sale must be true (the frozen list is the on-sale list)`);
  }

  const official = entry.official;
  if (!isRecord(official)) fail(`${where}.official must be an object`);
  const sportteryNumber = official.sporttery_number;
  if (typeof sportteryNumber !== "string" || sportteryNumber === "") {
    fail(`${where}.official.sporttery_number is required (identity rule: no official number, no match shown)`);
  }
  const officialOdds = optWdl(official.official_odds, `${where}.official.official_odds`);
  if (officialOdds !== null) {
    for (const k of ["home", "draw", "away"] as const) {
      if (officialOdds[k] <= 0) fail(`${where}.official.official_odds.${k} must be a positive decimal odd`);
    }
  }
  const handicap = optString(official, "official_handicap_line", `${where}.official`);
  const cutoff = optString(official, "sale_cutoff", `${where}.official`);
  if (cutoff !== null && Number.isNaN(Date.parse(cutoff))) {
    fail(`${where}.official.sale_cutoff is not a valid ISO time`);
  }

  return {
    match_id: matchId,
    slug: matchId,
    sporttery_number: sportteryNumber,
    league,
    home,
    away,
    kickoff_time: kickoff,
    on_sale: true,
    official_odds: officialOdds,
    official_handicap_line: handicap,
    sale_cutoff: cutoff,
    availability_status: optString(entry, "availability_status", where),
    probabilities: parseProbabilities(entry.probabilities, where),
    model_inputs: parseModelInputs(entry.model_inputs, where),
    narrative: parseNarrative(entry.narrative, where),
  };
}

// ---------------------------------------------------------------------------
// Round 14 (M1 computable items 1c–1g): display-only derivations from
// frozen data. No new frozen fields, no model change, no new file.
// ---------------------------------------------------------------------------

/** One-decimal displayed percentage — the number the page shows. */
export function displayPct(p: number): number {
  return parseFloat((p * 100).toFixed(1));
}

/**
 * 1c — model–market gap |Δ| on the headline direction (argmax M0).
 * Computed from the DISPLAYED one-decimal percentages (same rule as the
 * round-11 whyGap), so the shown gap is arithmetically consistent with
 * the two shown percentages; the raw-value gap would round differently
 * (Juventus raw 6.84 → 6.8 vs displayed 80.0 − 73.1 = 6.9). Returns null
 * when there is no market track (M1). Market caliber is 体彩去水 M1 —
 * NOT the daily report's European-average odds.
 */
export interface ModelMarketDelta {
  direction: keyof WdlProb;
  m0Pct: number;
  m1Pct: number;
  deltaAbs: number;
}

export function modelMarketDelta(
  m0: WdlProb,
  m1: WdlProb | null,
): ModelMarketDelta | null {
  if (!m1) return null;
  const direction = (Object.keys(m0) as (keyof WdlProb)[]).reduce((a, b) =>
    m0[a] >= m0[b] ? a : b,
  );
  const m0Pct = displayPct(m0[direction]);
  const m1Pct = displayPct(m1[direction]);
  return {
    direction,
    m0Pct,
    m1Pct,
    deltaAbs: parseFloat(Math.abs(m0Pct - m1Pct).toFixed(1)),
  };
}

/**
 * 1d — expected value (information only, never a recommendation):
 * EV = p_cal × official odds − 1 on the headline direction, computed
 * from the DISPLAYED one-decimal p_cal (same rule as 1c) so the shown
 * EV matches the shown p_cal and odds exactly. p_cal here is the
 * render-time derived value (logit pool 0.35/0.65, cap
 * min(M1 + 0.12, 0.68)); it is identical to the supplement's p_cal
 * (verified field-by-field on pred-2026-12-03).
 */
export function expectedValue(pCalPct: number, odds: number): number {
  return (pCalPct / 100) * odds - 1;
}

/**
 * 1e — the three COMPUTABLE amplifiers (NARRATIVE_RULES.md §4).
 * id 1: λ_h + λ_a < 2.3 (total-goals expectation low).
 * id 2: |λ_h − λ_a| < 0.4 (small strength gap).
 * id 10: model–market gap tiers — |Δ| < 10 → 0, 10 ≤ |Δ| < 20 → 1,
 * |Δ| ≥ 20 → 2.
 * Evaluated on the RAW frozen values (λ to full precision, |Δ| from
 * raw M0/M1), exactly as the generator's cross-check does — NOT from
 * the displayed one-decimal values, so the page agrees with the
 * generator's amplifier accounting. The other 7 of the 10 amplifiers
 * are researcher-supplied and are NOT computable here: they render as
 * 未核实. The ≥4-item threshold from the full 10-item set MUST NOT be
 * applied to this 3-item subset. Returns null when model_inputs or
 * the market track is missing (v1.3 batches: the whole 1e/1f block is
 * omitted, never a placeholder).
 */
export interface ComputableAmplifier {
  id: 1 | 2 | 10;
  name: string;
  triggered: number; // id 10 counts 0/1/2; ids 1/2 count 0/1
}

export interface ComputableAmplifiers {
  items: ComputableAmplifier[];
  triggeredCount: number;
}

export function computableAmplifiers(
  mi: ModelInputs | null,
  m0: WdlProb,
  m1: WdlProb | null,
): ComputableAmplifiers | null {
  if (!mi || !m1) return null;
  const direction = (Object.keys(m0) as (keyof WdlProb)[]).reduce((a, b) =>
    m0[a] >= m0[b] ? a : b,
  );
  const deltaRaw = Math.abs(m0[direction] - m1[direction]) * 100;
  const id10 = deltaRaw >= 20 ? 2 : deltaRaw >= 10 ? 1 : 0;
  const items: ComputableAmplifier[] = [
    {
      id: 1,
      name: NARRATIVE_AMP_NAMES[1],
      triggered: mi.lambda_home + mi.lambda_away < 2.3 ? 1 : 0,
    },
    {
      id: 2,
      name: NARRATIVE_AMP_NAMES[2],
      triggered: Math.abs(mi.lambda_home - mi.lambda_away) < 0.4 ? 1 : 0,
    },
    { id: 10, name: NARRATIVE_AMP_NAMES[10], triggered: id10 },
  ];
  return {
    items,
    triggeredCount: items.reduce((s, it) => s + it.triggered, 0),
  };
}

/**
 * 1f — computable star rating (max ★★★). Uses the DISPLAYED values
 * (one-decimal p_cal and |Δ|) so the stars match the numbers on the
 * page. ★★★: p_cal ≥ 52% and |Δ| ≤ 12 and total triggered ≤ 3.
 * ★: p_cal < 50%. Otherwise ★★. Labelled on the page as
 * “可算星级（仅 3 项放大器），不是日报星级”.
 */
export function computableStars(
  pCalPct: number,
  deltaAbs: number,
  triggeredCount: number,
): 1 | 2 | 3 {
  if (pCalPct >= 52 && deltaAbs <= 12 && triggeredCount <= 3) return 3;
  if (pCalPct < 50) return 1;
  return 2;
}
