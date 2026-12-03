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
import { getFrozenData } from "@/lib/contracts";
import { groupFixturesByMatchday } from "@/lib/matchday";
import { LiveTicker } from "@/app/components/LiveTicker";
import { PortalMatchday } from "@/app/components/PortalMatchday";

export default function MatchesPage() {
  const { status, fixtures, batch } = getFrozenData();
  const groups = groupFixturesByMatchday(fixtures);
  return (
    <main>
      <h1>在售比赛</h1>
      <p>
        数据状态：<b>{status.status}</b>
        {status.reason ? `（${status.reason}）` : ""}
      </p>
      <p>
        数据日期：{status.date} · 冻结批次：{batch.batch_id} · 在售 {fixtures.length} 场
      </p>
      {fixtures.length > 0 && <LiveTicker fixtures={fixtures} />}
      {status.status === "DATA_NOT_READY" && (
        <p>
          官方在售清单暂未接通，当前没有可展示的在售比赛，也无法展示任何预测。
          清单就绪后，这里按体彩编号、按比赛日列出在售比赛。
        </p>
      )}
      {status.status !== "DATA_NOT_READY" && fixtures.length === 0 && (
        <p>当前没有在售比赛。</p>
      )}
      {groups.map((g, i) => (
        <PortalMatchday
          key={g.key}
          fixtures={g.fixtures}
          title={g.title}
          description={`${g.fixtures.length} 场 · 按体彩编号排序`}
          showAllLink={false}
          showGuide={i === 0}
        />
      ))}
      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
