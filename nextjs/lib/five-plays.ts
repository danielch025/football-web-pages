// Step 4 — five-play markets built ONLY from a frozen Fixture
// (r2 §5 Step 4, §2.2 MatchOddsChecker, B2; match_detail_contract.json
// five_plays_layout).
//
// Each play carries its OWN frozen probabilities. A win/draw/lose
// probability is never reused for another play — in particular, WDL
// probabilities must not stand in for a handicap probability (B2): the
// frozen entry carries no handicap probability at all, so the handicap
// play has no options and cannot be checked. No probability is computed
// here: every number comes from fixture.probabilities, and is absent
// (noData) when the frozen entry carries none.
// Fair odds = 1 / p_model (r2 §2.2). The checker uses the pure-model
// track (M0) for win/draw/lose; the market-implied (M1) and fusion
// (M2/M3) tracks are shown separately on the page, never mixed in.
import type { Fixture, FrozenProbabilities } from "./fixtures.ts";

export type PlayId =
  | "win_draw_lose"
  | "handicap"
  | "score"
  | "total_goals"
  | "half_full";

export interface PlayOption {
  /** Stable id within the play (e.g. "home", "2:1", "2-3球", "胜胜"). */
  id: string;
  /** Chinese label shown to the user. */
  label: string;
  /** Frozen probability, 0..1. */
  prob: number;
  /** Track label shown with every probability, e.g. "纯模型 M0". */
  source: string;
}

export interface PlayMarket {
  id: PlayId;
  title: string;
  note: string;
  options: PlayOption[];
  /** True when the play has no frozen probability at all. */
  noData: boolean;
  /** True only for half-full: RESEARCH_ONLY per the contract. */
  researchOnly: boolean;
}

/** Fair (zero-margin) decimal odds for a model probability, or null. */
export function fairOdds(prob: number): number | null {
  if (!Number.isFinite(prob) || prob <= 0) return null;
  return 1 / prob;
}

/** Fair odds formatted to two decimals ("—" when there is no probability). */
export function formatFairOdds(prob: number): string {
  const f = fairOdds(prob);
  return f === null ? "—" : f.toFixed(2);
}

/** Probability formatted as a percentage with one decimal. */
export function formatPct(prob: number): string {
  return `${(prob * 100).toFixed(1)}%`;
}

const WDL_LABELS: Array<{ id: "home" | "draw" | "away"; label: string }> = [
  { id: "home", label: "主胜" },
  { id: "draw", label: "平局" },
  { id: "away", label: "客胜" },
];

/**
 * Build the five-play market list for one frozen fixture. The order is
 * the contract order: 胜平负 / 让球 / 比分 / 总进球 / 半全场.
 * When fixture.probabilities is null, every play is noData.
 */
export function buildFivePlayMarkets(fixture: Fixture): PlayMarket[] {
  const p: FrozenProbabilities | null = fixture.probabilities;

  const wdl: PlayMarket = {
    id: "win_draw_lose",
    title: "胜平负",
    note: "核对器只用纯模型 M0；市场隐含 M1 与融合 M2/M3 见上方，分开列示，不混用。",
    options:
      p === null
        ? []
        : WDL_LABELS.map(({ id, label }) => ({
            id,
            label,
            prob: p.wdl.pure_model[id],
            source: "纯模型 M0",
          })),
    noData: p === null,
    researchOnly: false,
  };

  const handicap: PlayMarket = {
    id: "handicap",
    title: "让球",
    note: "官方让球线见上方；让球概率未冻结，不用胜平负概率代替，暂无法核对。",
    options: [],
    noData: true,
    researchOnly: false,
  };

  const scoreOptions: PlayOption[] = [];
  if (p !== null) {
    const seen = new Set<string>();
    const push = (score: string, prob: number): void => {
      if (seen.has(score)) return;
      seen.add(score);
      scoreOptions.push({ id: `score-${score}`, label: score, prob, source: "冻结矩阵" });
    };
    if (p.score_top1 !== null) push(p.score_top1.score, p.score_top1.p);
    for (const e of p.score_top3) push(e.score, e.p);
  }
  const score: PlayMarket = {
    id: "score",
    title: "比分",
    note: "冻结矩阵比分头名与前三（31 类概率排序；“其他”类也可能为头名）。",
    options: scoreOptions,
    noData: scoreOptions.length === 0,
    researchOnly: false,
  };

  const totalGoals: PlayMarket = {
    id: "total_goals",
    title: "总进球",
    note: "冻结矩阵总进球最多一档（8 档：0、1、2、3、4、5、6、7+ 球）。",
    options:
      p !== null && p.total_goals_top !== null
        ? [
            {
              id: `total-goals-${p.total_goals_top.band}`,
              label: p.total_goals_top.band,
              prob: p.total_goals_top.p,
              source: "冻结矩阵",
            },
          ]
        : [],
    noData: p === null || p.total_goals_top === null,
    researchOnly: false,
  };

  const halfFull: PlayMarket = {
    id: "half_full",
    title: "半全场",
    note: "研究模型：半场拆分另有假设（alpha_home=0.4594、alpha_away=0.4397 为研究参数，非比赛预测），仅供参考，不是正式推荐，不进主结算表。",
    options:
      p !== null && p.half_full_top !== null
        ? [
            {
              id: `half-full-${p.half_full_top.half_full}`,
              label: p.half_full_top.half_full,
              prob: p.half_full_top.p,
              source: "研究模型（仅供参考）",
            },
          ]
        : [],
    noData: p === null || p.half_full_top === null,
    researchOnly: true,
  };

  return [wdl, handicap, score, totalGoals, halfFull];
}
