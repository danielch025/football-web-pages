import Link from "next/link";
import type { ReactNode } from "react";
import type { Fixture } from "@/lib/fixtures";
import { computableAmplifiers } from "@/lib/fixtures";
import { Kickoff } from "./Kickoff";

// Step 3：概率取冻结合同（Fixture.probabilities，胜平负纯模型 M0），不重算。
// lib/model.matchProb 不在此引入。无冻结概率的场次显示“暂无冻结概率”。
// 文案中文；空状态与“查看全部”链接由调用方控制（在售列表页不显示指向
// 自身的链接；空状态默认只说当前没有在售比赛，不链向不存在的页面）。
function probabilityClass(value: number, leader: number) {
  return value === leader ? "portal-match-probability is-leading" : "portal-match-probability";
}

export function PortalMatchday({
  fixtures,
  title,
  description,
  /** Unique id for this group (Beijing date key, e.g. "2026-12-04").
      Used for the section id + heading id so aria-labelledby resolves to
      this group's own heading. UI fix 2026-12-03 (round 8, issue 1):
      two groups used the same hardcoded ids, so the Dec-5 section's
      accessible name resolved to the Dec-4 heading ("12月4日周五"). */
  id,
  showAllLink = true,
  emptyState,
  showGuide = true,
}: {
  fixtures: Fixture[];
  title: string;
  description: string;
  id: string;
  /** 在售列表页本身已是全部，不再显示指向自身的链接（默认显示）。 */
  showAllLink?: boolean;
  /** 空列表时显示的内容；未传时显示默认中文空状态。 */
  emptyState?: ReactNode;
  /** Phone UX 2026-12-03 (audit P4): the probability legend appears once
      per page, not once per day group. Callers pass showGuide={false} for
      every group after the first. */
  showGuide?: boolean;
}) {
  return (
    // Phone UX follow-up 2026-12-03 (user screenshot): the match list
    // must never start invisible. data-reveal hid this whole section
    // (opacity 0) until 12% of it was in view; on a 390x683 WeChat
    // viewport only ~8% is visible at load, so the user saw an empty
    // matches area until they scrolled. The reveal animation is not
    // worth hiding the page's core content — it is removed here.
    <section className="portal-section portal-matchday" id={`matchday-${id}`} aria-labelledby={`matchday-${id}-title`}>
      <header className="portal-section-header">
        <div>
          <h2 id={`matchday-${id}-title`}>{title}</h2>
          <p>{description}</p>
        </div>
        {showAllLink && (
          <Link className="portal-section-link" href="/matches/">
            查看全部在售 <span aria-hidden>→</span>
          </Link>
        )}
      </header>

      {showGuide && (
        <details className="portal-probability-guide-details">
          <summary>如何读概率百分比</summary>
          <div className="portal-probability-guide" aria-label="如何读概率百分比">
            <div>
              <span className="portal-probability-guide-number">60%</span>
              <p>表示在 10 场类似比赛中，该结果约出现 6 次（冻结纯模型概率）。</p>
            </div>
            <div>
              <span>三个结果</span>
              <p>主胜、平局、客胜三项概率相加恒为 100%。</p>
            </div>
            <div>
              <span>最可能 ≠ 一定</span>
              <p>最高的一项只是当前最可能的估计，不是保证。</p>
            </div>
          </div>
        </details>
      )}

      {fixtures.length > 0 ? (
        <ol className="portal-match-list">
          {fixtures.map((fixture) => {
            const p = fixture.probabilities?.wdl.pure_model ?? null;
            // M4 P0 (M0-only): 仅模型概率场逐场标记；全轨场不加。
            const isModelOnly =
              fixture.probabilities?.wdl.market_implied === null;
            const leader = p ? Math.max(p.home, p.draw, p.away) : 0;
            // Round 14 (1g): the upset index is the three computable
            // amplifiers (needs model_inputs, contract v1.4); without
            // them the cell reads 未核实, never a made-up number. The
            // total-goals band is the frozen total_goals_top (v1.3).
            const wdl = fixture.probabilities?.wdl ?? null;
            const amps = wdl
              ? computableAmplifiers(
                  fixture.model_inputs ?? null,
                  wdl.pure_model,
                  wdl.market_implied,
                )
              : null;
            const tg = fixture.probabilities?.total_goals_top ?? null;

            return (
              <li key={fixture.match_id}>
                <Link className="portal-match-row" href={`/match/${encodeURIComponent(fixture.slug)}/`}>
                  <article>
                    <div className="portal-match-meta">
                      <span>{fixture.league.name}</span>
                      <span>体彩 {fixture.sporttery_number}</span>
                      <span>在售</span>
                      {isModelOnly && (
                        <span>仅模型概率（无市场赔率，无法校准）</span>
                      )}
                      <Kickoff iso={fixture.kickoff_time} style="time" />
                      {fixture.sale_cutoff && (
                        <span>
                          截止 <Kickoff iso={fixture.sale_cutoff} style="time" />
                        </span>
                      )}
                    </div>

                    <div className="portal-match-teams">
                      <span className="portal-match-team">
                        <strong>{fixture.home.name}</strong>
                      </span>
                      <span className="portal-match-versus">vs</span>
                      <span className="portal-match-team is-away">
                        <strong>{fixture.away.name}</strong>
                      </span>
                    </div>

                    {p ? (
                      <dl className="portal-match-probabilities" aria-label={`冻结概率：${fixture.home.name}胜、平局、${fixture.away.name}胜`}>
                        <div className={probabilityClass(p.home, leader)}>
                          <dt title={`${fixture.home.name}获胜`}>主胜</dt>
                          <dd>{(p.home * 100).toFixed(1)}%</dd>
                        </div>
                        <div className={probabilityClass(p.draw, leader)}>
                          <dt title="平局：双方均未获胜">平局</dt>
                          <dd>{(p.draw * 100).toFixed(1)}%</dd>
                        </div>
                        <div className={probabilityClass(p.away, leader)}>
                          <dt title={`${fixture.away.name}获胜`}>客胜</dt>
                          <dd>{(p.away * 100).toFixed(1)}%</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="portal-match-probabilities">暂无冻结概率（无数据）</p>
                    )}

                    {/* Round 14 (1g): total-goals band + upset-index
                        columns. The upset index is X/3 over the three
                        computable amplifiers (已核 3/10 项) — never x/11;
                        without model_inputs the cell reads 未核实. */}
                    <div className="portal-match-extra">
                      <span>
                        总进球档：
                        {tg ? (
                          <>
                            <span className="num">{tg.band}</span> 球{" "}
                            <span className="num">
                              {(tg.p * 100).toFixed(1)}%
                            </span>
                          </>
                        ) : (
                          "无数据"
                        )}
                      </span>
                      <span>
                        爆冷指数：
                        {amps ? `${amps.triggeredCount}/3（已核 3/10 项）` : "未核实"}
                      </span>
                    </div>

                    <span className="portal-match-open" aria-hidden>查看详情 →</span>
                  </article>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        emptyState ?? (
          <div className="portal-empty-state">
            <h3>当前没有在售比赛</h3>
            <p>官方在售清单暂未接通，或当前没有可展示的在售比赛。</p>
          </div>
        )
      )}
    </section>
  );
}
