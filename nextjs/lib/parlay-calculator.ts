// Step 5 — parlay calculator kernel (r2 §2.2 ParlayBuilder, B1; template v2
// 改动 7 第 4–5 条). Pure functions only: no node: imports, no I/O, no
// Date formatting — safe to import from both server components and the
// client-side ParlayBuilder shell.
//
// Rules implemented (all from the frozen template, not invented here):
// - A leg's hit probability is the CALIBRATED probability p_cal (template
//   改动 7 第 1 条): logit(p_cal) = 0.35·logit(p_模型) + 0.65·logit(p_市场),
//   per outcome, then normalized to 100%; hard cap p_cal ≤ p_市场+12 点
//   and ≤ 68% (exempt only when p_市场 > 75% and |Δ| < 5 点). Without a
//   market price, p_cal = 0.8·p_模型 + 0.2·联赛先验 (主胜 44% / 平 25% /
//   客胜 31%), and the leg is auto-banned from tier A.
// - Payout uses 体彩 actual odds (official_odds); fair odds = 1 / p.
// - Tier A/B/C per template 改动 7 第 4 条 (see rateTier). Only tier A
//   legs may enter a main parlay; B is observation-only, C is banned from
//   every parlay. Amplifier count and flip count are inputs: when they
//   are unknown (null) the tier is UNRATED unless a B/C condition already
//   fires — an undetermined leg is never granted tier A (fail-closed).
// - Main-parlay verdict (template 改动 7 第 5 条): every leg EV > 0
//   (leg EV = p_cal × 体彩赔率 − 1); combined EV > +10% for a 2-leg
//   parlay, > 0 for 3+ legs; combined calibrated hit probability ≥ 30%.
// - Two legs on the SAME match must never be multiplied as independent
//   events (r2 §2.2): evaluateParlay refuses such a slip outright.
// - Two legs that are the same kind of model error (Δ same direction,
//   both |Δ| > 8 点) get the joint probability × 0.95 per offending pair
//   (template 改动 7 第 5 条; the template states the 2-leg case — the
//   per-pair extension to N legs is documented, not hidden).
// - A leg with no frozen calibrated probability or no frozen 体彩 odds
//   cannot be evaluated: WDL probabilities are never substituted for a
//   handicap probability or handicap odds (B2). The result is
//   NOT_CALCULABLE with the reason, not a silently partial number.
// - The interface calls the combined number "模型估计命中概率" (model-
//   estimated hit probability), never a verified hit rate.
import type { Fixture, WdlProb } from "./fixtures.ts";
import { fairOdds } from "./five-plays.ts";

export type Tier = "A" | "B" | "C" | "UNRATED";

/** One selectable outcome on one match — the unit the kernel evaluates. */
export interface ParlayLegInput {
  matchId: string;
  slug: string;
  sportteryNumber: string;
  matchLabel: string;
  leagueName: string;
  /** Only 胜平负 and 让球 may be parlay legs (体彩串关口径). */
  play: "wdl" | "handicap";
  /** "主胜" | "平局" | "客胜" | "让球主胜" | "让球客胜". */
  selection: string;
  /** Calibrated probability for this outcome; null = not frozen. */
  pCal: number | null;
  /** Pure-model (M0) probability for this outcome; null = not frozen. */
  pModel: number | null;
  /** Market-implied (M1) probability for this outcome; null = not frozen. */
  pMarket: number | null;
  /** 体彩 decimal odds for this outcome; null = not frozen. */
  odds: number | null;
  /** Steady-pick tier (template 改动 7 第 4 条); UNRATED = undetermined. */
  tier: Tier;
}

/** One fixture with its candidate parlay legs (what the UI renders). */
export interface ParlayFixtureView {
  matchId: string;
  slug: string;
  sportteryNumber: string;
  matchLabel: string;
  leagueName: string;
  kickoffTime: string;
  legs: ParlayLegInput[];
}

export interface EvaluatedLeg {
  leg: ParlayLegInput;
  /** Leg EV = p_cal × 体彩赔率 − 1. */
  legEv: number;
  /** Fair odds = 1 / p_cal. */
  fairOdds: number;
}

export type ParlayEvaluation =
  | {
      status: "CALCULATED";
      legs: EvaluatedLeg[];
      /** Combined calibrated hit probability ("模型估计命中概率"). */
      combinedProb: number;
      /** Combined 体彩 odds = product of leg odds. */
      combinedOdds: number;
      /** Parlay EV = combinedProb × combinedOdds − 1. */
      ev: number;
      /** 0.95 ^ (number of offending pairs); 1 when no pair offends. */
      discountFactor: number;
      discountedPairs: number;
      verdict: "MAIN" | "NOT_MAIN";
      /** Every reason the verdict (or a NOT_MAIN) rests on. */
      reasons: string[];
    }
  | { status: "NOT_CALCULABLE"; reasons: string[] };

const EPS = 1e-9;
/** League prior used when no market price exists (template 改动 7 第 1 条). */
export const LEAGUE_PRIOR: WdlProb = { home: 0.44, draw: 0.25, away: 0.31 };

function logit(p: number): number {
  const c = Math.min(Math.max(p, EPS), 1 - EPS);
  return Math.log(c / (1 - c));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export interface CalibratedWdl {
  triple: WdlProb;
  /** True when no market price existed (fallback used; leg auto-banned from A). */
  marketMissing: boolean;
}

/**
 * Calibrate a WDL triple (template 改动 7 第 1 条). With a market price:
 * per-outcome logit pool 0.35 model / 0.65 market, then the hard cap
 * (≤ market + 12 点 and ≤ 68%, exempt when market > 75% and |Δ| < 5 点),
 * then normalize to sum 1. Without a market price: 0.8·model + 0.2·prior.
 */
export function calibrateWdl(model: WdlProb, market: WdlProb | null): CalibratedWdl {
  if (market === null) {
    return {
      triple: {
        home: 0.8 * model.home + 0.2 * LEAGUE_PRIOR.home,
        draw: 0.8 * model.draw + 0.2 * LEAGUE_PRIOR.draw,
        away: 0.8 * model.away + 0.2 * LEAGUE_PRIOR.away,
      },
      marketMissing: true,
    };
  }
  const pooled: WdlProb = { home: 0, draw: 0, away: 0 };
  for (const k of ["home", "draw", "away"] as const) {
    pooled[k] = sigmoid(0.35 * logit(model[k]) + 0.65 * logit(market[k]));
  }
  const capped: WdlProb = { home: 0, draw: 0, away: 0 };
  for (const k of ["home", "draw", "away"] as const) {
    const deltaPoints = Math.abs(model[k] - market[k]) * 100;
    const exempt = market[k] > 0.75 && deltaPoints < 5;
    capped[k] = exempt ? pooled[k] : Math.min(pooled[k], market[k] + 0.12, 0.68);
  }
  const sum = capped.home + capped.draw + capped.away;
  return {
    triple: {
      home: capped.home / sum,
      draw: capped.draw / sum,
      away: capped.away / sum,
    },
    marketMissing: false,
  };
}

export interface TierInput {
  /** Calibrated probability for the selected outcome; null = unknown. */
  pCal: number | null;
  /** Model − market difference in percentage points; null = unknown. */
  deltaPoints: number | null;
  /** Upset-amplifier triggers (0–11); null = unknown (not frozen). */
  amplifierCount: number | null;
  /** Number of odds flips today; null = unknown (not frozen). */
  flips: number | null;
  /** On sale (official list confirms it). */
  onSale: boolean;
  /** Kickoff is still in the future at build time. */
  notStarted: boolean;
}

/**
 * Steady-pick tier (template 改动 7 第 4 条), checked C first, then B,
 * then A; anything undetermined is UNRATED, never A:
 * - C: ≥4 条, |Δ| > 15, p_cal < 50%, 翻转 ≥2 次, 未开售/已开球.
 * - B: 3 条, 8 < |Δ| ≤ 15, 50% ≤ p_cal < 55% (observation only).
 * - A: ≤2 条, |Δ| ≤ 8, p_cal ≥ 55%, 已开售未开球, 当日未翻转.
 * Unknown amplifier count / flip count / Δ can never confirm A.
 */
export function rateTier(input: TierInput): Tier {
  const { pCal, deltaPoints, amplifierCount, flips, onSale, notStarted } = input;
  if (pCal === null) return "UNRATED";
  const absDelta = deltaPoints === null ? null : Math.abs(deltaPoints);
  if (
    pCal < 0.5 ||
    (absDelta !== null && absDelta > 15) ||
    !onSale ||
    !notStarted ||
    (amplifierCount !== null && amplifierCount >= 4) ||
    (flips !== null && flips >= 2)
  ) {
    return "C";
  }
  if (
    (amplifierCount !== null && amplifierCount === 3) ||
    (absDelta !== null && absDelta > 8 && absDelta <= 15) ||
    (pCal >= 0.5 && pCal < 0.55)
  ) {
    return "B";
  }
  if (
    amplifierCount !== null &&
    amplifierCount <= 2 &&
    absDelta !== null &&
    absDelta <= 8 &&
    pCal >= 0.55 &&
    onSale &&
    notStarted &&
    flips === 0
  ) {
    return "A";
  }
  return "UNRATED";
}

/** Single-leg EV = p_cal × 体彩赔率 − 1 (null when inputs are invalid). */
export function legEV(pCal: number | null, odds: number | null): number | null {
  if (pCal === null || odds === null) return null;
  if (!Number.isFinite(pCal) || pCal <= 0 || pCal >= 1) return null;
  if (!Number.isFinite(odds) || odds <= 1.01) return null;
  return pCal * odds - 1;
}

function validProb(p: number | null): p is number {
  return p !== null && Number.isFinite(p) && p > 0 && p < 1;
}

function validOdds(o: number | null): o is number {
  return o !== null && Number.isFinite(o) && o > 1.01;
}

/**
 * Evaluate a proposed parlay slip. Returns NOT_CALCULABLE (with reasons)
 * when the slip cannot be computed honestly — too few legs, two legs on
 * the same match, a leg without a frozen calibrated probability or frozen
 * 体彩 odds, or an invalid probability/odd. Otherwise returns the
 * combined numbers plus the MAIN / NOT_MAIN verdict.
 */
export function evaluateParlay(legs: ParlayLegInput[]): ParlayEvaluation {
  const reasons: string[] = [];
  if (legs.length === 0) {
    return { status: "NOT_CALCULABLE", reasons: ["未选择任何腿：串关至少需要 2 腿。"] };
  }
  if (legs.length === 1) {
    return {
      status: "NOT_CALCULABLE",
      reasons: ["只选了 1 腿：单腿不是串关，串关至少需要 2 腿（单腿期望可单独查看）。"],
    };
  }
  const seen = new Set<string>();
  for (const leg of legs) {
    if (seen.has(leg.matchId)) {
      return {
        status: "NOT_CALCULABLE",
        reasons: [
          `同一场比赛（${leg.matchLabel}）选了两腿：同一场比赛的不同玩法不得当成相互独立事件相乘，无法计算联合命中概率。`,
        ],
      };
    }
    seen.add(leg.matchId);
  }
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const n = `第 ${i + 1} 腿（${leg.matchLabel} · ${leg.selection}）`;
    if (leg.pCal === null) {
      return {
        status: "NOT_CALCULABLE",
        reasons: [`${n}暂无冻结校准概率，无法计算串关期望（不以胜平负概率代替让球概率）。`],
      };
    }
    if (!validProb(leg.pCal)) {
      return {
        status: "NOT_CALCULABLE",
        reasons: [`${n}校准概率 ${String(leg.pCal)} 不在 (0, 1) 区间内，无法计算。`],
      };
    }
    if (leg.odds === null) {
      return {
        status: "NOT_CALCULABLE",
        reasons: [`${n}暂无冻结体彩赔率，无法计算串关期望。`],
      };
    }
    if (!validOdds(leg.odds)) {
      return {
        status: "NOT_CALCULABLE",
        reasons: [`${n}体彩赔率 ${String(leg.odds)} 无效：赔率须为大于 1.01 的有限数。`],
      };
    }
  }

  const evaluated: EvaluatedLeg[] = legs.map((leg) => ({
    leg,
    legEv: (leg.pCal as number) * (leg.odds as number) - 1,
    fairOdds: fairOdds(leg.pCal as number) as number,
  }));

  // Same-kind model error: two legs whose Δ has the same direction and
  // both |Δ| > 8 点 get the joint probability × 0.95 per offending pair.
  let discountedPairs = 0;
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) {
      const a = legs[i];
      const b = legs[j];
      if (a.pModel === null || a.pMarket === null || b.pModel === null || b.pMarket === null) {
        continue;
      }
      const da = (a.pModel - a.pMarket) * 100;
      const db = (b.pModel - b.pMarket) * 100;
      if (da !== 0 && db !== 0 && Math.sign(da) === Math.sign(db) && Math.abs(da) > 8 && Math.abs(db) > 8) {
        discountedPairs++;
      }
    }
  }
  const discountFactor = Math.pow(0.95, discountedPairs);
  const rawProb = legs.reduce((acc, leg) => acc * (leg.pCal as number), 1);
  const combinedProb = rawProb * discountFactor;
  const combinedOdds = legs.reduce((acc, leg) => acc * (leg.odds as number), 1);
  const ev = combinedProb * combinedOdds - 1;

  if (discountedPairs > 0) {
    reasons.push(
      `有 ${discountedPairs} 对腿同为模型高估热门的同类错误（差值同向且均大于 8 点），联合命中概率已 ×${discountFactor.toFixed(4)}。`,
    );
  }
  let verdict: "MAIN" | "NOT_MAIN" = "MAIN";
  for (let i = 0; i < evaluated.length; i++) {
    if (evaluated[i].legEv <= 0) {
      verdict = "NOT_MAIN";
      reasons.push(`第 ${i + 1} 腿期望值 ${(evaluated[i].legEv * 100).toFixed(1)}% ≤ 0：主推串要求每腿期望 > 0。`);
    }
    if (evaluated[i].leg.tier !== "A") {
      verdict = "NOT_MAIN";
      const t = evaluated[i].leg.tier;
      reasons.push(
        `第 ${i + 1} 腿档位为${t === "UNRATED" ? "未定档" : `${t} 档`}：只有 A 档腿可入主推串${t === "UNRATED" ? "（放大器条数/翻转情况未冻结，无法定为 A 档）" : ""}。`,
      );
    }
  }
  if (combinedProb < 0.3) {
    verdict = "NOT_MAIN";
    reasons.push(`联合校准命中率 ${(combinedProb * 100).toFixed(1)}% < 30%：主推串要求 ≥ 30%。`);
  }
  if (legs.length === 2) {
    if (ev <= 0.1) {
      verdict = "NOT_MAIN";
      reasons.push(`二串期望值 ${(ev * 100).toFixed(1)}% ≤ +10%：主推二串要求期望 > +10%（安全垫）。`);
    }
  } else if (ev <= 0) {
    verdict = "NOT_MAIN";
    reasons.push(`串关期望值 ${(ev * 100).toFixed(1)}% ≤ 0：主推串要求合计期望 > 0。`);
  }
  if (verdict === "MAIN") {
    reasons.push("符合主推串全部条件：每腿期望 > 0、二串期望 > +10%（3 腿及以上合计期望 > 0）、联合校准命中率 ≥ 30%、全部腿为 A 档。");
  }

  return {
    status: "CALCULATED",
    legs: evaluated,
    combinedProb,
    combinedOdds,
    ev,
    discountFactor,
    discountedPairs,
    verdict,
    reasons,
  };
}

const WDL_LEG_DEFS: Array<{
  id: "home" | "draw" | "away";
  label: string;
}> = [
  { id: "home", label: "主胜" },
  { id: "draw", label: "平局" },
  { id: "away", label: "客胜" },
];

/**
 * Build the candidate parlay legs for one frozen fixture. WDL legs use
 * the frozen M0 (pure model) and M1 (market-implied) tracks, calibrated
 * by calibrateWdl, with odds from official_odds. Handicap legs are
 * emitted with no probability and no odds: the frozen entry carries
 * neither (B2 — never substitute a WDL probability or odd). Tier comes
 * from rateTier with amplifierCount/flips unknown (null) until the picks
 * pipeline freezes them — so a leg can be C or B from frozen numbers
 * alone, but never A yet (see rateTier).
 */
export function fixtureToParlayLegs(fixture: Fixture, now: Date = new Date()): ParlayLegInput[] {
  const base = {
    matchId: fixture.match_id,
    slug: fixture.slug,
    sportteryNumber: fixture.sporttery_number,
    matchLabel: `${fixture.home.name} vs ${fixture.away.name}`,
    leagueName: fixture.league.name,
  };
  const notStarted = Date.parse(fixture.kickoff_time) > now.getTime();
  const legs: ParlayLegInput[] = [];
  const probs = fixture.probabilities;
  const calibrated = probs === null ? null : calibrateWdl(probs.wdl.pure_model, probs.wdl.market_implied);
  for (const { id, label } of WDL_LEG_DEFS) {
    const pModel = probs === null ? null : probs.wdl.pure_model[id];
    const pMarket = probs === null || probs.wdl.market_implied === null ? null : probs.wdl.market_implied[id];
    const pCal = calibrated === null ? null : calibrated.triple[id];
    const deltaPoints = pModel === null || pMarket === null ? null : (pModel - pMarket) * 100;
    legs.push({
      ...base,
      play: "wdl",
      selection: label,
      pCal,
      pModel,
      pMarket,
      odds: fixture.official_odds === null ? null : fixture.official_odds[id],
      tier: rateTier({
        pCal,
        deltaPoints,
        amplifierCount: null,
        flips: null,
        onSale: fixture.on_sale,
        notStarted,
      }),
    });
  }
  const line = fixture.official_handicap_line;
  for (const label of ["让球主胜", "让球客胜"] as const) {
    legs.push({
      ...base,
      play: "handicap",
      selection: line === null ? label : `${label}（${line}）`,
      pCal: null,
      pModel: null,
      pMarket: null,
      odds: null,
      tier: "UNRATED",
    });
  }
  return legs;
}

/** Group a fixture's candidate legs for the ParlayBuilder UI. */
export function fixtureToParlayFixture(fixture: Fixture, now: Date = new Date()): ParlayFixtureView {
  return {
    matchId: fixture.match_id,
    slug: fixture.slug,
    sportteryNumber: fixture.sporttery_number,
    matchLabel: `${fixture.home.name} vs ${fixture.away.name}`,
    leagueName: fixture.league.name,
    kickoffTime: fixture.kickoff_time,
    legs: fixtureToParlayLegs(fixture, now),
  };
}
