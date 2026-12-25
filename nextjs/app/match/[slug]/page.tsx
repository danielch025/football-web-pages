// Step 4 — /match/[slug]/ (r2 §4.1 A6, §5 Step 4 P3).
// Only the frozen on-sale slugs are pre-generated (generateStaticParams
// enumerates exactly the frozen list — currently empty). dynamicParams is
// false, so any slug not in the frozen list has no page and returns 404;
// no DATA_NOT_READY empty state is fabricated for unknown slugs.
// Five plays (胜平负/让球/比分/总进球/半全场) are shown from the frozen
// entry only, each with its own probabilities; the four WDL tracks
// (M0/M1/M2/M3) are listed separately, never mixed. The MatchOddsChecker
// below is wired to the same frozen markets (fair odds = 1 / p_模型).
// With no frozen probability, a play shows "无数据" — nothing is invented.
//
// Round 11 (2026-12-03): verdict-first. The page opens with one compact
// header line and a "本场结论" card (direction + template-v2 calibrated
// probability, top scoreline, top total-goals band, top half/full, official
// odds + handicap line, one "为什么" sentence from frozen numbers only);
// the five frozen play tables move into a closed-by-default <details>.
// No new fields: no stars, no upset index, no ranks/points, no odds
// movement, no scenario five elements, no outside voices, no upset script.
// Every number on the page still comes from the frozen entry.
//
// Round 12 (2026-12-03, migration plan §3.1 items 1a + 1b): the card
// gains the three-band total-goals distribution after the 总进球档 row
// and an "Elo 与进球期望（V1）" row (both frozen in the entry, contract
// v1.4), and the "为什么" sentence gains one Elo/λ-gap clause. The 1a/1b
// rows are OMITTED — not "无数据" — when the batch predates the
// amendment: absence means "no such field yet", not a data failure, and
// the generator's fail-closed checks make a missing field in a new batch
// impossible.
import { notFound } from "next/navigation";
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { getArchivedFixture, getArchivedFixtures } from "@/lib/archived-batches";
import { historyHref, lifecycleFor } from "@/lib/lifecycle";
import { countOverPredicted } from "@/lib/calibration";
import { buildFivePlayMarkets } from "@/lib/five-plays";
import { Kickoff } from "@/app/components/Kickoff";
import { MatchOddsChecker } from "@/app/components/MatchOddsChecker";
import {
  computableAmplifiers,
  computableStars,
  displayPct,
  expectedValue,
  modelMarketDelta,
} from "@/lib/fixtures";

export const dynamicParams = false;

// Round 11: template-v2 headline probability, computed inline from the
// frozen M0/M1 (daily_build.py p_cal_method: logit pool 0.35/0.65, hard
// cap min(M1 + 0.12, 0.68), no renormalisation; headline = the capped
// value of the argmax(M0) direction). p_cal is NOT a frozen field —
// status.json carries only M0/M1/M2/M3; p_cal lives only in the
// non-frozen supplement — so it is derived here at render time from
// frozen M0/M1, and the card labels it as a derived value, never as a
// frozen field. Do NOT use the parlay calculator's
// calibrateWdl here — it is a renormalised variant for parlays and gives
// 73.8% for Juventus, which is wrong for the headline. logit inputs are
// clamped to [1e-6, 1 - 1e-6] so 0/1 boundaries cannot produce ±Infinity.
function clampP(p: number): number {
  return Math.min(Math.max(p, 1e-6), 1 - 1e-6);
}
function logit(p: number): number {
  const c = clampP(p);
  return Math.log(c / (1 - c));
}
function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}
type WdlKey = "home" | "draw" | "away";
function calibratedHeadline(
  m0: Record<WdlKey, number>,
  m1: Record<WdlKey, number> | null,
): { direction: WdlKey; pCal: number } | null {
  if (!m1) return null;
  const direction = (Object.keys(m0) as WdlKey[]).reduce((a, b) =>
    m0[a] >= m0[b] ? a : b,
  );
  const raw = sigmoid(
    0.35 * logit(m0[direction]) + 0.65 * logit(m1[direction]),
  );
  const pCal = Math.min(raw, m1[direction] + 0.12, 0.68);
  return { direction, pCal };
}
const DIRECTION_LABEL: Record<WdlKey, string> = {
  home: "主胜",
  draw: "平局",
  away: "客胜",
};

// Round 12: one "X 高 N" / "X 持平" fragment for the "为什么" Elo/λ
// clause. The gap is computed from the DISPLAYED values (the caller
// passes the one-decimal Elo / two-decimal λ), so the sentence is
// arithmetically consistent with the numbers in the Elo row above —
// same rule as whyGap (round 11). The higher side is named explicitly,
// so away-favourite matches read correctly ("Elo 客队高 …"). The gap
// number rides in a .num span so it never breaks across lines.
function gapClause(homeD: number, awayD: number, label: string, decimals: number) {
  if (homeD === awayD) return <>{label}持平</>;
  return (
    <>
      {label}
      {homeD > awayD ? "主队" : "客队"}高{" "}
      <span className="num">{Math.abs(homeD - awayD).toFixed(decimals)}</span>
    </>
  );
}

// Round 13 (phase 2 narrative, contract v1.5): field labels for the
// revision history, and the display value for a before/after entry
// (null rank/points means 未核实, GPT condition A).
const AMEND_FIELD_LABEL: Record<string, string> = {
  "five_elements.tactics": "战术",
  "five_elements.squad": "阵容",
  "five_elements.environment": "环境",
  "five_elements.home_away": "主客场",
  "five_elements.motivation": "战意",
  "outside_voices.consensus": "外界声音·共识",
  "outside_voices.dissent": "外界声音·分歧",
  upset_script: "爆冷剧本",
  "odds_change.text": "赔率变化",
  "rankings.home.rank": "主队排名",
  "rankings.home.points": "主队积分",
  "rankings.away.rank": "客队排名",
  "rankings.away.points": "客队积分",
  "amplifiers.summary": "放大器",
};
function amendValue(v: string | number | null): string {
  return v === null ? "未核实" : String(v);
}

export function generateStaticParams(): Array<{ slug: string }> {
  const { fixtures } = getFrozenData();
  const seen = new Set<string>();
  const slugs: Array<{ slug: string }> = [];
  for (const f of fixtures) {
    if (!seen.has(f.slug)) {
      seen.add(f.slug);
      slugs.push({ slug: f.slug });
    }
  }
  // M10 修复（2026-12-05）：已结算旧批次单场页同样静态生成（终场横幅
  // 落点，选 A）。当期批次优先，去重后追加归档批次的场次；归档文件
  // 缺失或 SHA 不符时 getArchivedFixtures 即抛错，构建失败、不静默
  // 漏页。
  for (const { fixture } of getArchivedFixtures()) {
    if (!seen.has(fixture.slug)) {
      seen.add(fixture.slug);
      slugs.push({ slug: fixture.slug });
    }
  }
  return slugs;
}

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  // Next.js hands this dynamic param URL-encoded for colon-bearing slugs
  // (observed at prerender: "ENG1%3A2026-27%3AT024%3AT027"); the frozen
  // list stores the decoded id, so decode exactly once before the lookup.
  // A value that still contains a %XX escape after one decode, or an
  // invalid escape, is not in the list (or throws here) and 404s.
  let slug: string;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    notFound();
  }
  const { status, fixtures, batch, model } = getFrozenData();
  // M10 修复（2026-12-05）：先查当期批次，查不到再查归档批次（已结算
  // 旧场次的赛前预测内容只在归档冻结文件里）。两边都没有即 404。
  // 归档场的页脚显示其来源批次（批次号与数据日期），不是当期批次。
  let fixture = fixtures.find((f) => f.slug === slug);
  let sourceBatchId = batch.batch_id;
  let sourceBatchDate = status.date;
  if (!fixture) {
    const archived = getArchivedFixture(slug);
    if (!archived) notFound();
    fixture = archived.fixture;
    sourceBatchId = archived.batchId;
    sourceBatchDate = archived.batchDate;
  }

  const wdl = fixture.probabilities?.wdl ?? null;
  const probs = fixture.probabilities;
  const markets = buildFivePlayMarkets(fixture);
  const headline =
    wdl && wdl.market_implied
      ? calibratedHeadline(wdl.pure_model, wdl.market_implied)
      : null;
  // "为什么" uses only frozen numbers: the M0–M1 gap on the headline
  // direction plus the official odds. The gap is computed from the
  // one-decimal percentages actually shown in the sentence (80.0 − 73.1
  // = 6.9 for Juventus), so the sentence is arithmetically consistent
  // with the two numbers beside it; the raw-value gap would round to
  // 6.8 and contradict the displayed 80.0/73.1.
  // Round 12 (amendment 1a/1b, contract v1.4): Elo/λ ARE in the frozen
  // entry now (fixture.model_inputs, copied verbatim from the
  // supplement). The "为什么" Elo/λ clause below uses the DISPLAYED
  // values (one-decimal Elo, two-decimal λ), so the sentence matches
  // the numbers in the Elo row — same rule as whyGap. λ here is the
  // site's V1 λ (Juventus 2.65/0.61) — never the daily report's λ v5.
  const whyGap =
    headline && wdl?.market_implied
      ? parseFloat((wdl.pure_model[headline.direction] * 100).toFixed(1)) -
        parseFloat((wdl.market_implied[headline.direction] * 100).toFixed(1))
      : null;
  const whyOdds =
    headline && fixture.official_odds
      ? fixture.official_odds[headline.direction]
      : null;
  const mi = fixture.model_inputs ?? null;
  // M4 P0 (M0-only, 2026-12-04, 用户拍板 D1): Elo 在、无胜平负赔率 →
  // 只出纯模型 M0。冻结层的标记就是 market_implied 为 null（设计文档 §2：
  // null 本身就是标记）；supplement 的 model_only 标记不进冻结合同，
  // 渲染层只认冻结字段。全轨场（market_implied 非 null）此分支永不触发。
  const isModelOnly = wdl !== null && wdl.market_implied === null;
  const m0Direction: WdlKey | null =
    isModelOnly && wdl
      ? (Object.keys(wdl.pure_model) as WdlKey[]).reduce((a, b) =>
          wdl.pure_model[a] >= wdl.pure_model[b] ? a : b,
        )
      : null;
  const m0DirectionPct: number | null =
    wdl && m0Direction !== null ? wdl.pure_model[m0Direction] : null;
  // 极端值提示：方向侧进球期望 ≥ 4 才写（拜仁主队 4.85 为直播至今最极端
  // 的单场 λ；低于此值不写极端提示，避免把普通场说成极端）。
  const m0DirSide =
    m0Direction === "home" ? "主队" : m0Direction === "away" ? "客队" : null;
  // Round 13: the frozen narrative block (phase 2, contract v1.5), or
  // null when the batch predates the amendment or the match had no
  // manuscript entry — the whole "本场分析" section is omitted then.
  const nr = fixture.narrative ?? null;
  const eloHomeD = mi !== null ? parseFloat(mi.elo_home.toFixed(1)) : null;
  const eloAwayD = mi !== null ? parseFloat(mi.elo_away.toFixed(1)) : null;
  const lamHomeD = mi !== null ? parseFloat(mi.lambda_home.toFixed(2)) : null;
  const lamAwayD = mi !== null ? parseFloat(mi.lambda_away.toFixed(2)) : null;
  const m0DirLambda: number | null =
    m0Direction === "home" ? lamHomeD : m0Direction === "away" ? lamAwayD : null;
  const eloGapAbs: number | null =
    eloHomeD !== null && eloAwayD !== null
      ? Math.abs(eloHomeD - eloAwayD)
      : null;
  const m0Extreme = m0DirLambda !== null && m0DirLambda >= 4;
  // Round 14 (M1 1c–1g): displayed |Δ| (from the displayed M0/M1),
  // expected value (from the displayed p_cal × official odds), the three
  // computable amplifiers and the computable stars. All null when the
  // batch predates the amendment — the rows/section are omitted then,
  // never a placeholder.
  const delta = wdl ? modelMarketDelta(wdl.pure_model, wdl.market_implied) : null;
  // M10（2026-12-05）：生命周期状态只读 match_lifecycle.json（M9 派生
  // 文件），绝不以渲染时系统时间为准。已完赛态在结论卡之上显示终场
  // 比分横条；已结算态追加方向对错行与历史页结算链接。赛前预测内容
  // （结论卡及以下）原样保留，不得改写或隐藏。
  const lc = lifecycleFor(fixture.match_id);
  const isFinished = lc !== null && lc.state !== "UNPLAYED";
  const isSettled = lc !== null && lc.state === "SETTLED" && lc.settlement !== null;
  const amps = wdl
    ? computableAmplifiers(mi, wdl.pure_model, wdl.market_implied)
    : null;
  const pCalPct = headline ? displayPct(headline.pCal) : null;
  const ev =
    headline && whyOdds !== null && pCalPct !== null
      ? expectedValue(pCalPct, whyOdds)
      : null;
  const stars =
    headline && delta && amps && pCalPct !== null
      ? computableStars(pCalPct, delta.deltaAbs, amps.triggeredCount)
      : null;

  return (
    <main>
      <h1>
        {fixture.home.name} vs {fixture.away.name}
      </h1>
      {/* Round 11: the six header lines collapse into one compact line;
          odds and the handicap line move into the verdict card below. */}
      <p className="match-meta">
        {/* UI fix 2026-12-03 (round 5, issue 3): the internal match id is
            not shown to users; the 体彩编号 stays as the public id. */}
        {fixture.league.name} · 体彩编号 {fixture.sporttery_number} | 开球时间：
        <Kickoff iso={fixture.kickoff_time} />
        {/* Fastlane 2026-12-25: a finished/settled match must not claim
            在售 in the header next to its settlement banner. Lifecycle
            state (match_lifecycle.json via lifecycleFor) decides:
            settled/finished show the settled wording and drop the sale
            cutoff; only unplayed matches show 在售状态 + 销售截止. */}
        {isSettled ? (
          <> | 状态：已结算（终场比分与对错见下方）</>
        ) : isFinished ? (
          <> | 状态：已完赛，结算待完成</>
        ) : (
          <>
            {" "}
            | 在售状态：{fixture.on_sale ? "在售" : "未在售"} | 销售截止：
            {fixture.sale_cutoff ? <Kickoff iso={fixture.sale_cutoff} /> : "无数据"}
          </>
        )}
      </p>

      {/* M10 修复（2026-12-05）：终场比分横条，置于结论卡之上、不遮挡结论卡。
          比分与对错来自 match_lifecycle.json（ESPN 终场比分 + 正式结算账本）；
          赛前预测（下方结论卡）是冻结记录，原样保留。历史页链接指向
          历史页对应批次锚点（#pred-2026-12-03 形式）。已结算旧场次的
          单场页由归档批次静态生成，不再 404。 */}
      {isFinished && lc && lc.finalScore !== null && (
        <section className="final-score-strip" aria-label="终场比分">
          <p>
            <b>{lc.stateZh}</b> · 终场比分：{fixture.home.name}{" "}
            <span className="num">{lc.finalScore}</span> {fixture.away.name}
            {lc.finalWdlZh ? `（${lc.finalWdlZh}）` : ""}
          </p>
          {isSettled && lc.settlement ? (
            <p>
              方向对错：纯模型方向 {lc.settlement.m0DirectionZh}，
              {lc.settlement.m0Hit ? "命中" : "未命中"} ·{" "}
              <Link href={historyHref(lc)}>
                查看历史页结算（{lc.settlement.batchId}）→
              </Link>
            </p>
          ) : (
            <p>结算尚未完成，结算后见历史页。</p>
          )}
        </section>
      )}

      {/* Round 11: verdict card — every row is one frozen fact, numbers
          ride in .num spans (white-space: nowrap) so they never break
          across lines; see globals.css .verdict-card .num. Missing
          frozen data renders "无数据", never an invented number — except
          the round-12 1a/1b rows, which are omitted entirely when the
          batch predates the amendment (contract v1.4). */}
      <section className="verdict-card" aria-label="本场结论">
        <h2>本场结论</h2>
        <ul>
          <li>
            方向：
            {headline ? (
              <>
                {DIRECTION_LABEL[headline.direction]}{" "}
                <span className="num">{(headline.pCal * 100).toFixed(1)}%</span>
                （校准概率，由冻结纯模型与市场概率按冻结公式派生）
              </>
            ) : isModelOnly &&
              m0Direction !== null &&
              m0DirectionPct !== null ? (
              <>
                {DIRECTION_LABEL[m0Direction]}{" "}
                <span className="num">{(m0DirectionPct * 100).toFixed(1)}%</span>
                （仅模型概率，无市场赔率，无法校准）
              </>
            ) : (
              "无数据"
            )}
          </li>
          <li>
            最可能比分：
            {probs?.score_top1 ? (
              <>
                <span className="num">{probs.score_top1.score}</span>{" "}
                <span className="num">
                  {(probs.score_top1.p * 100).toFixed(1)}%
                </span>
                {probs.score_top3.length > 0 && (
                  <>
                    （前三：
                    {probs.score_top3.map((e, i) => (
                      <span key={e.score}>
                        {i > 0 && " / "}
                        <span className="num">{e.score}</span>{" "}
                        <span className="num">
                          {(e.p * 100).toFixed(1)}%
                        </span>
                      </span>
                    ))}
                    ）
                  </>
                )}
              </>
            ) : (
              "无数据"
            )}
          </li>
          <li>
            总进球档：
            {probs?.total_goals_top ? (
              <>
                <span className="num">{probs.total_goals_top.band}</span> 球{" "}
                <span className="num">
                  {(probs.total_goals_top.p * 100).toFixed(1)}%
                </span>
                {/* Round 12 (1a): the three-band distribution is a band
                    distribution, not the exact-count mode above — labelled
                    separately, never mixed. Omitted when the batch
                    predates the amendment (contract v1.4). Display values
                    are rounded to one decimal, so the three may sum to
                    99.9–100.1%. */}
                {probs.total_goals_three_band && (
                  <>
                    （三档分布：0-1 球{" "}
                    <span className="num">
                      {(probs.total_goals_three_band["0-1"] * 100).toFixed(1)}%
                    </span>{" "}
                    / 2-3 球{" "}
                    <span className="num">
                      {(probs.total_goals_three_band["2-3"] * 100).toFixed(1)}%
                    </span>{" "}
                    / 4+ 球{" "}
                    <span className="num">
                      {(probs.total_goals_three_band["4+"] * 100).toFixed(1)}%
                    </span>
                    ）
                  </>
                )}
              </>
            ) : (
              "无数据"
            )}
          </li>
          <li>
            半全场：
            {probs?.half_full_top ? (
              <>
                {probs.half_full_top.half_full}{" "}
                <span className="num">
                  {(probs.half_full_top.p * 100).toFixed(1)}%
                </span>
                {/* Round 14: half-full is RESEARCH_ONLY in the frozen
                    contract (five_plays_layout.half_full) — the verdict
                    card now says so, matching the five-plays fold. No
                    alternatives, no derivation, no reference section. */}
                （研究模型，仅供参考）
              </>
            ) : (
              "无数据"
            )}
          </li>
          <li>
            官方赔率：
            {fixture.official_odds ? (
              <>
                胜 <span className="num">{fixture.official_odds.home.toFixed(2)}</span>{" "}
                / 平局{" "}
                <span className="num">{fixture.official_odds.draw.toFixed(2)}</span>{" "}
                / 负 <span className="num">{fixture.official_odds.away.toFixed(2)}</span>
                ，让球线{" "}
                <span className="num">
                  {fixture.official_handicap_line ?? "无数据"}
                </span>
              </>
            ) : isModelOnly ? (
              <>
                无胜平负赔率
                {fixture.official_handicap_line ? (
                  <>
                    ，让球线{" "}
                    <span className="num">{fixture.official_handicap_line}</span>{" "}
                    见下方
                  </>
                ) : (
                  "，无让球线"
                )}
              </>
            ) : (
              "无数据"
            )}
          </li>
          {/* Round 14 (1c): model–market gap |Δ| on the headline
              direction, from the DISPLAYED M0/M1 (same rule as whyGap).
              Market caliber is 体彩去水 M1 — not the daily report's
              European-average odds. Omitted when there is no market
              track. */}
          {delta && headline && (
            <li>
              模型–市场差值：
              {DIRECTION_LABEL[delta.direction]}方向纯模型{" "}
              <span className="num">{delta.m0Pct.toFixed(1)}%</span>，市场隐含{" "}
              <span className="num">{delta.m1Pct.toFixed(1)}%</span>，相差{" "}
              <span className="num">{delta.deltaAbs.toFixed(1)}</span> 个百分点
              （市场口径：体彩去水 M1，与日报欧洲均价口径不同）
            </li>
          )}
          {/* Round 14 (1d): expected value, information only — never a
              recommendation. EV = displayed p_cal × official odds − 1.
              p_cal is the render-time derived value; the src-note says
              so and that it matches the supplement's p_cal. */}
          {headline && whyOdds !== null && pCalPct !== null && ev !== null && (
            <li>
              期望值：
              校准概率 <span className="num">{pCalPct.toFixed(1)}%</span> × 官方
              {DIRECTION_LABEL[headline.direction]}赔率{" "}
              <span className="num">{whyOdds.toFixed(2)}</span> − 1 ={" "}
              <span className="num">{(ev * 100).toFixed(1)}%</span>
              （{ev > 0 ? "正期望" : ev < 0 ? "负期望" : "期望为零"}；仅作信息展示，不是推荐）
              <br />
              <span className="src-note">
                校准概率为渲染层派生值（体彩市场口径），取值与补充文件 p_cal 一致
              </span>
            </li>
          )}
          {/* Round 12 (1b): Elo + V1 λ, frozen in the entry (contract
              v1.4). OMITTED — not "无数据" — when the batch predates the
              amendment. Elo is shown to one decimal, λ to two decimals
              (Juventus V1: 2.65/0.61); the Elo source label is copied
              verbatim from the frozen entry. */}
          {mi && (
            <li>
              Elo 与进球期望（V1）：
              主队 <span className="num">{mi.elo_home.toFixed(1)}</span> / 客队{" "}
              <span className="num">{mi.elo_away.toFixed(1)}</span>；进球期望主队{" "}
              <span className="num">{mi.lambda_home.toFixed(2)}</span> / 客队{" "}
              <span className="num">{mi.lambda_away.toFixed(2)}</span>
              <br />
              <span className="src-note">Elo 来源：{mi.elo_source}</span>
            </li>
          )}
          <li>
            为什么：
            {headline && whyGap !== null && whyOdds !== null && wdl?.market_implied ? (
              <>
                纯模型{DIRECTION_LABEL[headline.direction]}{" "}
                <span className="num">
                  {(wdl.pure_model[headline.direction] * 100).toFixed(1)}%
                </span>
                ，比市场隐含{" "}
                <span className="num">
                  {(wdl.market_implied[headline.direction] * 100).toFixed(1)}%
                </span>{" "}
                {whyGap >= 0 ? "高" : "低"}{" "}
                <span className="num">{Math.abs(whyGap).toFixed(1)}</span>{" "}
                个百分点；官方{DIRECTION_LABEL[headline.direction]}赔率{" "}
                <span className="num">{whyOdds.toFixed(2)}</span>
                {mi !== null &&
                eloHomeD !== null &&
                eloAwayD !== null &&
                lamHomeD !== null &&
                lamAwayD !== null ? (
                  <>
                    ；{gapClause(eloHomeD, eloAwayD, "Elo ", 1)}，
                    {gapClause(lamHomeD, lamAwayD, "进球期望", 2)}。
                  </>
                ) : (
                  "。"
                )}
              </>
            ) : isModelOnly &&
              m0Direction !== null &&
              m0DirectionPct !== null ? (
              <>
                纯模型{DIRECTION_LABEL[m0Direction]}{" "}
                <span className="num">{(m0DirectionPct * 100).toFixed(1)}%</span>
                （仅模型概率，无市场赔率，无法校准）
                {mi !== null &&
                eloHomeD !== null &&
                eloAwayD !== null &&
                lamHomeD !== null &&
                lamAwayD !== null ? (
                  <>
                    ；{gapClause(eloHomeD, eloAwayD, "Elo ", 1)}，
                    {gapClause(lamHomeD, lamAwayD, "进球期望", 2)}。
                    {m0Extreme &&
                    m0DirLambda !== null &&
                    m0DirSide !== null &&
                    eloGapAbs !== null ? (
                      <>
                        {m0DirSide}进球期望{" "}
                        <span className="num">{m0DirLambda.toFixed(2)}</span> 是 V1
                        在约{" "}
                        <span className="num">{Math.round(eloGapAbs)}</span> 分
                        Elo 差下的极端值，
                        {DIRECTION_LABEL[m0Direction]}{" "}
                        <span className="num">
                          {(m0DirectionPct * 100).toFixed(1)}%
                        </span>{" "}
                        宜按偏高理解。
                      </>
                    ) : null}
                  </>
                ) : (
                  "。"
                )}
              </>
            ) : (
              "无数据"
            )}
          </li>
        </ul>
      </section>

      {/* UI fix 2026-12-03 (round 5, issue 11): an honest risk note in
          the probability area. Every number is read from the frozen
          model contract at build time (calibration V1: intercept,
          slope, decile MAE, the count of over-predicted deciles via
          countOverPredicted; backtest n; this match's pure-model home
          win). No number is hard-coded, and the note only renders when
          frozen WDL probabilities exist. Round 11: moved out of the
          胜平负 section to sit directly under the verdict card; the
          wording and every number are unchanged. */}
      {wdl && (
        /* Round 9: numbers ride in .num spans (white-space: nowrap) so
           they never break across lines; see globals.css .risk-note .num. */
        <p className="risk-note">
          风险提示：历史回测显示，当前模型（V1）的主胜概率系统性偏高——
          <span className="num">{model.samples.backtest.n}</span> 场回测的 <span className="num">10</span> 个主胜概率分档中，
          <span className="num">{countOverPredicted(model.calibration.V1.deciles)}</span> 档的预测高于实际发生率，
          平均绝对误差 <span className="num">{(model.calibration.V1.mae * 100).toFixed(2)}</span> 个百分点
          （校准截距 <span className="num">{model.calibration.V1.intercept.toFixed(4)}</span>、斜率{" "}
          <span className="num">{model.calibration.V1.slope.toFixed(4)}</span>）。本场主胜{" "}
          <span className="num">{(wdl.pure_model.home * 100).toFixed(1)}%</span> 是纯模型估计，宜按偏高来理解，
          不是结果保证。数字来源：冻结模型合同的校准诊断。
        </p>
      )}

      {/* Round 14 (1e/1f): computable amplifiers + stars. Rendered ONLY
          when the batch carries model_inputs (contract v1.4) — on v1.3
          batches the whole section is omitted, never a placeholder. The
          ≥4-item threshold from the full 10-item set is NOT applied to
          this 3-item subset; the other 7 items are researcher-supplied
          and render as 未核实. */}
      {amps && headline && delta && pCalPct !== null && stars !== null && (
        <section className="computable" aria-label="爆冷指数与信心星级（可算部分）">
          <h2>爆冷指数与信心星级（可算部分）</h2>
          <p>
            爆冷指数：已核 3/10 项，触发{" "}
            <span className="num">{amps.triggeredCount}</span> 条（
            {amps.items.map((it, i) => (
              <span key={it.id}>
                {i > 0 && "；"}
                {it.name}：{it.triggered > 0 ? `触发 ${it.triggered} 条` : "未触发"}
              </span>
            ))}
            ）
          </p>
          <p>
            可算星级：
            <span className="num">{"★".repeat(stars)}</span>
            （仅 3 项放大器），不是日报星级
          </p>
          <p className="src-note">
            其余 7 项：未核实。站口径：体彩市场（M1）与站 V1 进球期望；3 项可算由生成器复核，其余 7 项研究员供给；与日报欧洲市场口径不同，条数不可直接对比。
          </p>
        </section>
      )}

      {/* Round 13 (phase 2 narrative, contract v1.5): "本场分析" — the
          research narrative from the day's daily-report manuscript,
          frozen in the entry. OMITTED entirely (not "无数据") when the
          batch predates the amendment or the match had no manuscript
          entry. Block order is fixed: rankings → odds change → five
          elements → outside voices → upset script → amplifiers. Text
          is rendered verbatim; numbers ride in .num spans. */}
      {nr && (
        <section className="narrative" aria-label="本场分析">
          <h2>
            本场分析
            {nr.amendments.length > 0 && (
              <span className="amended-flag">
                已修订 ·{" "}
                {nr.amendments[nr.amendments.length - 1].amended_at
                  .slice(0, 16)
                  .replace("T", " ")}
              </span>
            )}
          </h2>
          {nr.rankings && (
            <p>
              联赛排名：主队 {fixture.home.name}{" "}
              {nr.rankings.home.verification_status === "UNVERIFIED" ? (
                "未核实"
              ) : (
                <>
                  {nr.rankings.home.league_name}第{" "}
                  <span className="num">{nr.rankings.home.rank}</span>（
                  <span className="num">{nr.rankings.home.points}</span>{" "}
                  分）
                </>
              )}{" "}
              vs 客队 {fixture.away.name}{" "}
              {nr.rankings.away.verification_status === "UNVERIFIED" ? (
                "未核实"
              ) : (
                <>
                  {nr.rankings.away.league_name}第{" "}
                  <span className="num">{nr.rankings.away.rank}</span>（
                  <span className="num">{nr.rankings.away.points}</span>{" "}
                  分）
                </>
              )}
              {nr.rankings.note && <>（{nr.rankings.note}）</>}
            </p>
          )}
          {nr.odds_change && (
            <p>
              赔率变化：{nr.odds_change.text}
              {nr.odds_change.prev_batch && (
                <span className="src-note">
                  （对比{nr.odds_change.prev_batch}）
                </span>
              )}
            </p>
          )}
          {nr.five_elements && (
            <div>
              <h3>场景五要素</h3>
              <ul>
                {nr.five_elements.tactics && (
                  <li>
                    <strong>战术：</strong>
                    {nr.five_elements.tactics}
                  </li>
                )}
                {nr.five_elements.squad && (
                  <li>
                    <strong>阵容：</strong>
                    {nr.five_elements.squad}
                  </li>
                )}
                {nr.five_elements.environment && (
                  <li>
                    <strong>环境：</strong>
                    {nr.five_elements.environment}
                  </li>
                )}
                {nr.five_elements.home_away && (
                  <li>
                    <strong>主客场：</strong>
                    {nr.five_elements.home_away}
                  </li>
                )}
                {nr.five_elements.motivation && (
                  <li>
                    <strong>战意：</strong>
                    {nr.five_elements.motivation}
                  </li>
                )}
              </ul>
            </div>
          )}
          {nr.outside_voices && (
            <div>
              <h3>外界声音</h3>
              {nr.outside_voices.consensus && (
                <p>共识：{nr.outside_voices.consensus}</p>
              )}
              {nr.outside_voices.dissent && (
                <p>分歧：{nr.outside_voices.dissent}</p>
              )}
            </div>
          )}
          {nr.upset_script && (
            <div>
              <h3>爆冷剧本</h3>
              <p>{nr.upset_script}</p>
            </div>
          )}
          {nr.amplifiers && (
            <p>
              放大器：{nr.amplifiers.summary}
              <br />
              <span className="src-note">{nr.amplifiers.caliber}</span>
            </p>
          )}
          <p className="src-note">
            分析文字来自{nr.source.manuscript_id}，与日报逐场卡同源；数字概率见上方结论卡（站
            V1）。
          </p>
          {nr.amendments.length > 0 && (
            <details className="narrative-amendments">
              <summary>修订历史（{nr.amendments.length} 条）</summary>
              <ul>
                {nr.amendments.map((a) => (
                  <li key={a.amendment_id}>
                    <p>
                      {a.amended_at.slice(0, 16).replace("T", " ")} ·{" "}
                      {a.reason} · 来源：{a.source}
                    </p>
                    <ul>
                      {a.changes.map((ch, i) => (
                        <li key={i}>
                          {AMEND_FIELD_LABEL[ch.path] ?? ch.path}：
                          {amendValue(ch.before)} → {amendValue(ch.after)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {/* Round 11: the five frozen play tables, unchanged in content,
          inside a closed-by-default <details>. */}
      <details className="plays-details">
        <summary>五种玩法（冻结）· 详细概率</summary>

        <section>
          <h3>胜平负</h3>
          {wdl ? (
            <ul>
              <li>
                {/* UI fix 2026-12-03 (round 5, issue 2): the draw label is
                    "平局" here, as on the cards, the ticker and the odds
                    checker — was the single character "平". Values unchanged. */}
                纯模型 M0：胜 {(wdl.pure_model.home * 100).toFixed(1)}% / 平局{" "}
                {(wdl.pure_model.draw * 100).toFixed(1)}% / 负{" "}
                {(wdl.pure_model.away * 100).toFixed(1)}%
              </li>
              <li>
                市场隐含 M1：
                {wdl.market_implied
                  ? `胜 ${(wdl.market_implied.home * 100).toFixed(1)}% / 平局 ${(wdl.market_implied.draw * 100).toFixed(1)}% / 负 ${(wdl.market_implied.away * 100).toFixed(1)}%`
                  : "无数据"}
              </li>
              <li>
                融合 50/50 M2：
                {wdl.fusion_50_50
                  ? `胜 ${(wdl.fusion_50_50.home * 100).toFixed(1)}% / 平局 ${(wdl.fusion_50_50.draw * 100).toFixed(1)}% / 负 ${(wdl.fusion_50_50.away * 100).toFixed(1)}%`
                  : "无数据"}
              </li>
              <li>
                融合 22/78 M3：
                {wdl.fusion_22_78
                  ? `胜 ${(wdl.fusion_22_78.home * 100).toFixed(1)}% / 平局 ${(wdl.fusion_22_78.draw * 100).toFixed(1)}% / 负 ${(wdl.fusion_22_78.away * 100).toFixed(1)}%`
                  : "无数据"}
              </li>
            </ul>
          ) : (
            <p>暂无冻结概率（无数据）。</p>
          )}
          <p>四轨分开列示；核对器只用纯模型 M0，市场隐含与融合轨不混用。</p>
        </section>

        <section>
          <h3>让球</h3>
          <p>官方让球线：{fixture.official_handicap_line ?? "无数据"}</p>
          <p>参考线：无数据</p>
          <p>让球概率：无数据（官方未冻结让球概率，不用胜平负概率代替）。</p>
        </section>

        <section>
          <h3>比分</h3>
          {probs && (probs.score_top1 !== null || probs.score_top3.length > 0) ? (
            <ul>
              {probs.score_top1 !== null && (
                <li>
                  头名 {probs.score_top1.score}：{(probs.score_top1.p * 100).toFixed(1)}%
                  （冻结矩阵）
                </li>
              )}
              {probs.score_top3.map((e) => (
                <li key={e.score}>
                  前三 {e.score}：{(e.p * 100).toFixed(1)}%（冻结矩阵）
                </li>
              ))}
            </ul>
          ) : (
            <p>暂无冻结概率（无数据）。</p>
          )}
        </section>

        <section>
          <h3>总进球</h3>
          {probs?.total_goals_top ? (
            <p>
              最多一档 {probs.total_goals_top.band}：
              {(probs.total_goals_top.p * 100).toFixed(1)}%（冻结矩阵）
            </p>
          ) : (
            <p>暂无冻结概率（无数据）。</p>
          )}
        </section>

        <section>
          <h3>半全场</h3>
          {probs?.half_full_top ? (
            <p>
              最多一项 {probs.half_full_top.half_full}：
              {(probs.half_full_top.p * 100).toFixed(1)}%（研究模型，仅供参考）
            </p>
          ) : (
            <p>暂无冻结概率（无数据）。</p>
          )}
          <p>
            研究模型：半场拆分另有假设（alpha_home=0.4594、alpha_away=0.4397
            为研究参数，非比赛预测），仅供参考，不是正式推荐，不进主结算表。
          </p>
        </section>
      </details>

      <MatchOddsChecker
        plays={markets}
        fixtureLabel={`${fixture.home.name} vs ${fixture.away.name}（体彩 ${fixture.sporttery_number}）`}
      />

      <p>
        数据状态：{statusLabel(status.status)} · 数据日期：{sourceBatchDate} · 冻结批次：
        {sourceBatchId}
      </p>
    </main>
  );
}
