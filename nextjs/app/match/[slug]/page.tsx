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
import { notFound } from "next/navigation";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { countOverPredicted } from "@/lib/calibration";
import { buildFivePlayMarkets } from "@/lib/five-plays";
import { Kickoff } from "@/app/components/Kickoff";
import { MatchOddsChecker } from "@/app/components/MatchOddsChecker";

export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: string }> {
  const { fixtures } = getFrozenData();
  return fixtures.map((f) => ({ slug: f.slug }));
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
  const fixture = fixtures.find((f) => f.slug === slug);
  if (!fixture) notFound();

  const wdl = fixture.probabilities?.wdl ?? null;
  const probs = fixture.probabilities;
  const markets = buildFivePlayMarkets(fixture);

  return (
    <main>
      <h1>
        {fixture.home.name} vs {fixture.away.name}
      </h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): the internal match id is
            not shown to users; the 体彩编号 stays as the public id. */}
        {fixture.league.name} · 体彩编号 {fixture.sporttery_number}
      </p>
      <p>
        开球时间：<Kickoff iso={fixture.kickoff_time} />
      </p>
      <p>在售状态：{fixture.on_sale ? "在售" : "未在售"}</p>
      <p>
        官方赔率（体彩）：
        {fixture.official_odds
          ? `胜 ${fixture.official_odds.home} / 平局 ${fixture.official_odds.draw} / 负 ${fixture.official_odds.away}`
          : "无数据"}
      </p>
      <p>官方让球线：{fixture.official_handicap_line ?? "无数据"}</p>
      <p>
        销售截止：
        {fixture.sale_cutoff ? <Kickoff iso={fixture.sale_cutoff} /> : "无数据"}
      </p>

      <h2>五种玩法（冻结）</h2>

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
        {/* UI fix 2026-12-03 (round 5, issue 11): an honest risk note in
            the probability area. Every number is read from the frozen
            model contract at build time (calibration V1: intercept,
            slope, decile MAE, the count of over-predicted deciles via
            countOverPredicted; backtest n; this match's pure-model home
            win). No number is hard-coded, and the note only renders when
            frozen WDL probabilities exist. */}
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

      <MatchOddsChecker
        plays={markets}
        fixtureLabel={`${fixture.home.name} vs ${fixture.away.name}（体彩 ${fixture.sporttery_number}）`}
      />

      <p>
        数据状态：{statusLabel(status.status)} · 数据日期：{status.date} · 冻结批次：
        {batch.batch_id}
      </p>
    </main>
  );
}
