// Step 5 — P4 推荐页 /picks/ (r2 §5 Step 5, §2.2 ParlayBuilder, B1;
// PICKS_CONTRACT v1.1; template v2 改动 7 第 4–5 条).
// The page shows a recommendation only when ALL five hard gates pass
// (GATE_OFFICIAL_LIST / GATE_IDENTITY / GATE_OFFICIAL_ODDS /
// GATE_FORMAL_FREEZE / GATE_ADMITTED_MODEL) and the frozen status is
// DATA_READY with fixtures on sale. Until then it shows only the empty
// state and the blocker list (contract when_gates_unmet): no
// recommendations, no rankings, no parlays, no steady picks, no simulated
// tickets, no replay data presented as today's picks. The ParlayBuilder
// below is a calculator only — it never issues a recommendation by
// itself, and its legs come from frozen fixtures only.
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import { lifecycleFor } from "@/lib/lifecycle";
import { fixtureToParlayFixture } from "@/lib/parlay-calculator";
import { ParlayBuilder } from "@/app/components/ParlayBuilder";

// Phone UX 2026-12-03 (audit P5): the NOT_OPEN empty state is one short
// Chinese line; the English gate docs sit behind a "技术细节" collapsible.
// The unmet-gate count and names come from the frozen contract, so the
// line stays true when gates change. On the live batch (3 gates met,
// GATE_FORMAL_FREEZE + GATE_ADMITTED_MODEL unmet) it reads exactly:
// "今日推荐暂未开放：还差 2 项——可信时间戳、模型准入".
// The "No recommendations" sub-line stays: golden G107 asserts it, and
// the blocker ids (B2/B10/B8b/RFC 3161) stay in the DOM inside the
// collapsible for the same reason.
const GATE_NAMES_ZH: Record<string, string> = {
  GATE_OFFICIAL_LIST: "官方清单",
  GATE_IDENTITY: "身份核对",
  GATE_OFFICIAL_ODDS: "官方赔率",
  GATE_FORMAL_FREEZE: "可信时间戳",
  GATE_ADMITTED_MODEL: "模型准入",
};

export default function PicksPage() {
  const { status, fixtures, batch, picks, dataReady } = getFrozenData();
  const gatesMet =
    picks.hardGates.length === 5 && picks.hardGates.every((g) => g.status === "MET");
  const showBuilder = dataReady && fixtures.length > 0 && gatesMet;
  // M10（2026-12-05）推荐口径（写死）：推荐只准用未开赛场次；已完赛 /
  // 已结算场次不得进入推荐。状态只读 match_lifecycle.json；无生命周期
  // 行的场次按未开赛处理。门禁未闭合、页面仍是诚实空状态，不加推荐内容。
  const parlayFixtures = showBuilder
    ? fixtures
        .filter((f) => {
          const e = lifecycleFor(f.match_id);
          return e === null || e.state === "UNPLAYED";
        })
        .map((f) => fixtureToParlayFixture(f))
    : [];
  const unmetGates = picks.hardGates.filter((g) => g.status !== "MET");
  const unmetNames = unmetGates.map((g) => GATE_NAMES_ZH[g.id] ?? g.id);
  const emptyHeadline =
    unmetGates.length === 0
      ? "今日推荐暂未开放"
      : `今日推荐暂未开放：还差 ${unmetGates.length} 项——${unmetNames.join("、")}`;

  return (
    <main>
      <h1>推荐</h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): raw enum replaced by the
            Chinese label. */}
        数据状态：<b>{statusLabel(status.status)}</b>
        {status.reason ? `（${status.reason}）` : ""}
      </p>
      <p>
        {/* UI fix 2026-12-03 (round 7, issue 2): was "在售
            {fixtures.length} 场" — fixtures.length is the predicted count
            (8), not the on-sale count (14). "在售" now only ever means the
            official on-sale count; the predicted count is labelled. */}
        数据日期：{status.date} · 冻结批次：{batch.batch_id} · 已出预测 {fixtures.length} 场 ·
        可发布推荐 {picks.publishableRecommendations} 条
      </p>
      {/* UI fix 2026-12-03 (round 5, issue 3): "推荐状态：NOT_OPEN" reads
          as an internal code; "暂未开放" says the same to a user. The
          blocker ids (B2/B10/B8b/RFC_3161) and the five hard gates stay in
          the "技术细节" collapsible below (golden G107 asserts they are
          in the page), and "No recommendations." stays (G107 asserts it).
          UI fix 2026-12-03 (round 6, issue 1b): the abstention reason
          (gate codes GATE_FORMAL_FREEZE / GATE_ADMITTED_MODEL) also moved
          into the fold; the body keeps only the plain fallback line. */}
      <p>推荐状态：{picks.recommendationStatus === "NOT_OPEN" ? "暂未开放" : picks.recommendationStatus === "OPEN" ? "已开放" : picks.recommendationStatus}</p>

      {!showBuilder && (
        <>
          <p className="empty-state">
            <b>{emptyHeadline}</b>
          </p>
          <p className="empty-state-sub">No recommendations.</p>
          <p>当前没有可发布的推荐。</p>
          <p>口径：推荐只准用待赛果确认场次；已完赛场次不进入推荐。</p>
          <p>
            <Link href="/matches/">查看在售比赛 →</Link>
          </p>
          <details className="tech-details">
            <summary>技术细节</summary>
            <p>{picks.whenGatesUnmet}</p>
            <p>
              {picks.abstentionReason ??
                "当前没有可发布的推荐。"}
            </p>
            <h2>阻断清单</h2>
            <ul>
              {picks.blockers.map((b) => (
                <li key={b.id}>
                  {b.id}（{b.note}）：{b.status}
                </li>
              ))}
            </ul>
            <h2>五硬门槛（推荐准入）</h2>
            <ul>
              {picks.hardGates.map((g) => (
                <li key={g.id}>
                  {g.gate}：{g.status}
                </li>
              ))}
            </ul>
            <h2>概率轨道</h2>
            <p>
              全部五门通过后，唯一可用轨道为
              {picks.permittedTrackAfterAllGatesMet ?? "未定"}（纯模型）；当前已准入轨道：
              {picks.admittedNow.length === 0 ? "无" : picks.admittedNow.join("、")}。
              四轨（纯模型 M0 / 市场隐含 M1 / 融合 M2 / 融合 M3）分开记录、分开呈现，绝不混用。
            </p>
            <h2>规则</h2>
            <ul>
              {picks.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </details>
        </>
      )}

      {showBuilder && (
        <>
          <p>
            五硬门槛已全部通过，当前唯一可用轨道为纯模型 M0。下方为串关计算器（只作计算器，不直接给推荐）：
            腿只能从 A 档选，每腿期望须大于 0，二串期望须大于 +10%，联合校准命中率须 ≥ 30%。
            口径：推荐只准用待赛果确认场次；已完赛场次不进入推荐。
          </p>
          <ParlayBuilder fixtures={parlayFixtures} />
        </>
      )}

      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
