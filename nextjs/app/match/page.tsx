// Step 1 — /match/ fixed static entry (r2 §4.1).
// Shows the frozen on-sale list state. With the current frozen batch the
// status is DATA_NOT_READY and the list is empty: the page says so and
// lists no matches. It never invents a match, a number or a prediction.
// Completed in Step 4 (P3): MatchOddsChecker + five plays per match.
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { MatchCard } from "@/app/components/MatchCard";

export default function MatchIndexPage() {
  const { status, fixtures, batch } = getFrozenData();
  return (
    <main>
      <h1>单场比赛</h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): raw enum replaced by the
            Chinese label. This page was missed in the pre-implementation
            inventory (the other five pages were fixed in the first pass);
            same one-line change as /matches/ and /picks/. */}
        数据状态：<b>{statusLabel(status.status)}</b>
        {status.reason ? `（${status.reason}）` : ""}
      </p>
      <p>数据日期：{status.date} · 冻结批次：{batch.batch_id}</p>
      {status.status === "DATA_NOT_READY" && (
        <p>
          官方在售清单暂未接通，当前没有可展示的在售比赛，也无法展示任何预测。
          清单就绪后，这里列出可选择的在售比赛。
        </p>
      )}
      {status.status !== "DATA_NOT_READY" && fixtures.length === 0 && (
        <p>当前没有在售比赛。</p>
      )}
      {fixtures.length > 0 && (
        <ul className="match-index-list">
          {fixtures.map((f) => (
            <li key={f.match_id}>
              <MatchCard f={f} />
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
