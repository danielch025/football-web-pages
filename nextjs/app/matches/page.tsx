// Step 3 — P2 在售列表页 /matches/ (r2 §5 Step 3, §2.2).
// Renders the frozen on-sale list from status.json via the Step 1 data
// layer (lib/contracts + lib/fixtures). Fixtures are grouped by Beijing
// matchday (lib/matchday) and sorted by sporttery number; each group is a
// PortalMatchday section and the top bar is the LiveTicker schedule strip.
// With the current frozen batch the status is DATA_NOT_READY and the list
// is empty: the page says so, gives the real reason from status.json, and
// lists no matches. It never invents a match, an odd, a score or a
// prediction. Completed in Step 3: the /matches/ route itself; the P1
// homepage (Step 6) reuses the same components.
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { splitLifecycleFixtures } from "@/lib/lifecycle";
import { groupFixturesByMatchday } from "@/lib/matchday";
import { LiveTicker } from "@/app/components/LiveTicker";
import { FinishedMatchList } from "@/app/components/FinishedMatchList";
import { MatchStateFilter } from "@/app/components/MatchStateFilter";
import { PortalMatchday } from "@/app/components/PortalMatchday";

export default function MatchesPage() {
  const { status, fixtures, batch, homepage } = getFrozenData();
  // M10 修复（2026-12-05）：同首页分区逻辑——未开赛场次按比赛日分组，已完赛 /
  // 已结算场次各成一区（开球时间倒序），并加状态筛选。枚举源是
  // match_lifecycle.json 全量行（当前 46 行），筛选计数全部按全量行算：
  // 全部 46 / 待赛果确认 29 / 已完赛 0 / 已结算 17。状态只读派生文件，
  // 绝不以渲染时系统时间为准。
  const { unplayed, finishedOnly, settled } = splitLifecycleFixtures();
  const groups = groupFixturesByMatchday(unplayed);
  // UI fix 2026-12-03 (round 4, issue 7): the page listed only the matches
  // this batch predicted. The on-sale matches it did NOT predict must be
  // accounted for by number, teams and reason. verified = on-sale matches
  // in the official list (frozen homepage contract); predicted = this
  // batch's fixtures. When status.json carries the structured
  // uncovered_on_sale field (emitted by daily_build.py), list them;
  // older batches without the field get an honest counts-only note.
  const verifiedOnSale = homepage.listUsable.verifiedOnSaleMatches;
  const missingCount = verifiedOnSale - fixtures.length;
  const uncovered = status.uncoveredOnSale;
  return (
    <main>
      <h1>在售比赛</h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): raw enum replaced by the
            Chinese label. UI fix 2026-12-03 (round 7, issue 2): this line
            used to say "在售 {fixtures.length} 场" — but fixtures.length
            is the predicted count (8), not the on-sale count (14); the two
            readings contradicted the homepage strip. "在售" now only ever
            means the official on-sale count (see the line below and the
            homepage strip); the predicted count is labelled as such.
            step3:63 asserts this source text. */}
        数据状态：<b>{statusLabel(status.status)}</b>
        {status.reason ? `（${status.reason}）` : ""}
      </p>
      <p>
        数据日期：{status.date} · 冻结批次：{batch.batch_id} · 已出预测 {fixtures.length} 场
      </p>
      {status.status === "DATA_NOT_READY" && (
        <p>
          官方在售清单暂未接通，当前没有可展示的在售比赛，也无法展示任何预测。
          清单就绪后，这里按体彩编号、按比赛日列出在售比赛。
        </p>
      )}
      {status.status !== "DATA_NOT_READY" && fixtures.length === 0 && (
        <p>当前没有在售比赛。</p>
      )}
      {fixtures.length > 0 && (
        <MatchStateFilter
          counts={{
            unplayed: unplayed.length,
            finished: finishedOnly.length,
            settled: settled.length,
          }}
          unplayed={
            <>
              <LiveTicker fixtures={unplayed} />
              {groups.map((g, i) => (
                <PortalMatchday
                  key={g.key}
                  id={g.key}
                  fixtures={g.fixtures}
                  title={g.title}
                  description={`${g.fixtures.length} 场 · 按体彩编号排序`}
                  showAllLink={false}
                  showGuide={i === 0}
                />
              ))}
            </>
          }
          finished={
            finishedOnly.length > 0 ? (
              <section aria-label="已完赛（未结算）">
                <h2>已完赛（未结算）</h2>
                <p className="coverage-note">
                  以下场次已经完赛、结算尚未完成，按开球时间倒序。
                </p>
                <FinishedMatchList fixtures={finishedOnly} />
              </section>
            ) : null
          }
          settled={
            settled.length > 0 ? (
              <section aria-label="已结算">
                <h2>已结算</h2>
                <p className="coverage-note">
                  以下场次已完赛且已结算，终场比分与方向对错以正式结算账本为准，按开球时间倒序。
                </p>
                <FinishedMatchList fixtures={settled} />
              </section>
            ) : null
          }
        />
      )}
      {status.status === "DATA_READY" && missingCount > 0 && (
        <section aria-label="在售未出预测">
          <h2>在售未出预测（{missingCount} 场）</h2>
          {uncovered.length > 0 ? (
            <table className="data">
              <thead>
                <tr>
                  <th>体彩编号</th>
                  <th>比赛</th>
                  <th>联赛</th>
                  <th>未覆盖原因</th>
                </tr>
              </thead>
              <tbody>
                {uncovered.map((u) => (
                  <tr key={u.sportteryNumber}>
                    <td className="num">{u.sportteryNumber}</td>
                    <td>{u.match}</td>
                    <td>{u.league}</td>
                    <td>
                      {u.reason}
                      {u.alreadyPredicted ? "（上一批已出预测，本批不再重复预测）" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>
              官方清单在售 {verifiedOnSale} 场，本批已出预测 {fixtures.length} 场；另{" "}
              {missingCount} 场未在本批预测。其编号、球队与未覆盖原因自下一批次起随冻结数据一并展示——本批冻结数据未包含该结构化字段，不编造名单。
            </p>
          )}
        </section>
      )}
      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
