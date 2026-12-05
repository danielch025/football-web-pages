// M10 已完赛 / 已结算场次列表（2026-12-05）。
// 与 PortalMatchday 的区别：这不是"在售"列表——每行显示终场比分与
// 方向对错（已结算态），不写"在售"，不重复赛前概率表（赛前预测内容
// 在单场页原样保留，这里只补完赛后的事实）。状态、比分、对错全读
// match_lifecycle.json（lib/lifecycle），绝不用渲染时系统时间判定。
// 列表按开球时间倒序，由调用方（splitByLifecycle）排好序传进来。
import Link from "next/link";
import type { Fixture } from "@/lib/fixtures";
import { historyHref, lifecycleFor } from "@/lib/lifecycle";
import { Kickoff } from "./Kickoff";

export function FinishedMatchList({ fixtures }: { fixtures: Fixture[] }) {
  if (fixtures.length === 0) return null;
  return (
    <ol className="portal-match-list finished-match-list">
      {fixtures.map((fixture) => {
        const lc = lifecycleFor(fixture.match_id);
        // 调用方只应传入 splitByLifecycle 分出的已完赛场次；没有生命
        // 周期行的场次出现在这里是数据错误，构建时失败、不静默漏行。
        if (!lc || lc.state === "UNPLAYED" || lc.finalScore === null) {
          throw new Error(
            `FinishedMatchList: fixture ${fixture.match_id} has no finished lifecycle entry`,
          );
        }
        const settled = lc.state === "SETTLED" && lc.settlement !== null;
        return (
          <li key={fixture.match_id}>
            <Link className="portal-match-row" href={`/match/${encodeURIComponent(fixture.slug)}/`}>
              <article>
                <div className="portal-match-meta">
                  <span>{fixture.league.name}</span>
                  <span>体彩 {fixture.sporttery_number}</span>
                  <span className="lifecycle-badge">{lc.stateZh}</span>
                  <Kickoff iso={fixture.kickoff_time} style="time" />
                </div>

                <div className="portal-match-teams">
                  <span className="portal-match-team">
                    <strong>{fixture.home.name}</strong>
                  </span>
                  <span className="finished-score" aria-label={`终场比分 ${lc.finalScore}`}>
                    <span className="num">{lc.finalScore}</span>
                  </span>
                  <span className="portal-match-team is-away">
                    <strong>{fixture.away.name}</strong>
                  </span>
                </div>

                <p className="finished-result">
                  终场比分：{fixture.home.name}{" "}
                  <span className="num">{lc.finalScore}</span> {fixture.away.name}
                  {lc.finalWdlZh ? `（${lc.finalWdlZh}）` : ""}
                  {settled && lc.settlement ? (
                    <>
                      ；纯模型方向 {lc.settlement.m0DirectionZh}，
                      {lc.settlement.m0Hit ? "命中" : "未命中"}
                    </>
                  ) : (
                    "；结算尚未完成"
                  )}
                </p>

                <span className="portal-match-open" aria-hidden>查看详情 →</span>
              </article>
            </Link>
            {settled && (
              <p className="finished-history-link">
                <Link href={historyHref(lc)}>
                  查看历史页结算（{lc.settlement!.batchId}）→
                </Link>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
