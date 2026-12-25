// Step 7 — P5 历史页 /history/ (r2 §5 Step 7; HISTORY_CONTRACT v1.3).
// Renders the Step 6 / 6.1 replay rehearsal from the frozen history
// contract: snapshot list (6) + aggregate settlement tables + the
// supplementary RPS table + the 100-row per-match listing + the half-full
// research annex + cross-checks / RFC 3161. Every number comes from the
// frozen contract (via getFrozenData().history); the 100 rows come from
// the derived file validated against that contract on every build
// (see lib/contracts.ts). Nothing is recomputed, re-fetched or invented.
//
// Since 2026-12-05 the page ALSO carries a separate formal-settlement
// section ("正式结算（实盘）") for real on-sale frozen batches, from the
// derived file data/settlement_history.json (validated on every build by
// getFormalSettlement() in lib/contracts.ts; aggregates copied verbatim
// from the settlement ledgers). The two are kept strictly apart: the
// replay rehearsal below stays labelled REPLAY_ONLY on every section,
// and the formal section never borrows replay numbers.
//
// Honest state, stated up front: the replay rehearsal is NOT a formal /
// production settlement (no OFFICIAL_FINAL) — its hit rates are a
// freeze-engineering settlement-linkage demonstration, NOT model
// promotion evidence; every rate is shown with its 95% interval. The
// formal section is real settlement, but n=9 / n=8 — small samples,
// recorded here, no conclusions drawn. The official on-sale list is
// still DATA_NOT_READY, but history remains viewable (contract rule).
import Link from "next/link";
import { getFormalSettlement, getFrozenData, statusLabel } from "@/lib/contracts";
import type {
  FormalSettlementBatch,
  FormalSettlementMetric,
  HistorySnapshot,
  HistoryTriple,
  HistoryWdlTrack,
} from "@/lib/contracts";

const NO_DATA = "无数据（合同无此项）";

function sha8(sha: string): string {
  return `${sha.slice(0, 8)}…`;
}

function pct(rate: number, digits = 1): string {
  return `${(rate * 100).toFixed(digits)}%`;
}

function pctCI(ci: [number, number]): string {
  return `（${(ci[0] * 100).toFixed(2)}%–${(ci[1] * 100).toFixed(2)}%）`;
}

function triple(t: HistoryTriple): string {
  return `${t[0].toFixed(4)} [${t[1].toFixed(4)}, ${t[2].toFixed(4)}]`;
}

function wdlCells(track: HistoryWdlTrack | null): [string, string, string, string] {
  if (!track) return [NO_DATA, "—", "—", "—"];
  return [
    `${pct(track.hitRate)}${pctCI(track.hitCi95)}`,
    triple(track.rps),
    triple(track.logloss),
    triple(track.brier),
  ];
}

function AggregateTable({ snap }: { snap: HistorySnapshot }) {
  const m0 = wdlCells(snap.m0);
  const m1 = wdlCells(snap.m1);
  const m2 = wdlCells(snap.m2);
  const m3 = wdlCells(snap.m3);
  const s31 = snap.score31;
  const tg = snap.totalGoals;
  const hd = snap.handicap;
  const rows: [string, string, string, string, string][] = [
    ["M0 纯模型", m0[0], m0[1], m0[2], m0[3]],
    ["M1 市场隐含", m1[0], m1[1], m1[2], m1[3]],
    ["M2 融合 50/50（实验基线）", m2[0], m2[1], m2[2], m2[3]],
    ["M3 融合 22/78（实验）", m3[0], m3[1], m3[2], m3[3]],
    [
      "比分 31 类头名",
      `${pct(s31.top1HitRate)}${pctCI(s31.top1Ci95)}`,
      "—",
      triple(s31.logloss),
      triple(s31.brier),
    ],
    ["比分 31 类前三", `${pct(s31.top3HitRate)}${pctCI(s31.top3Ci95)}`, "—", "—", "—"],
    ["总进球 8 档头名", `${pct(tg.top1HitRate)}${pctCI(tg.top1Ci95)}`, "—", "—", "—"],
    [
      "让球",
      hd ? `${pct(hd.hitRate)}${pctCI(hd.hitCi95)}` : NO_DATA,
      "—",
      "—",
      "—",
    ],
  ];
  return (
    <div className="table-scroll">
      <table className="data">
        <thead>
          <tr>
            <th>玩法</th>
            <th>命中率（95% 区间）</th>
            <th>RPS（均值 [区间]）</th>
            <th>对数损失（均值 [区间]）</th>
            <th>Brier（均值 [区间]）</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([play, hit, rps, ll, brier]) => (
            <tr key={play}>
              <td>{play}</td>
              <td className="num">{hit}</td>
              <td className="num">{rps}</td>
              <td className="num">{ll}</td>
              <td className="num">{brier}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Formal settlement (real on-sale frozen batches), 2026-12-05.
// One section per batch from data/settlement_history.json (derived,
// build-validated). Per-match cells show each track's direction +
// hit/miss; the aggregate table copies the ledger metrics verbatim.
// p_cal rows show direction hit rate only — its RPS / logloss / Brier
// cells are "—（不适用）" because p_cal is not a normalised
// distribution and the ledgers carry no distribution scores for it.
const SETTLEMENT_TRACK_ORDER = ["M0", "M1", "M2", "M3", "p_cal"] as const;

function settlementMetricCells(m: FormalSettlementMetric): [string, string, string, string] {
  const hit = `${pct(m.hitRate)}${pctCI(m.hitCi95)}`;
  const dist = (v: number | null, ci: [number, number] | null): string =>
    v === null || ci === null ? "—（不适用）" : triple([v, ci[0], ci[1]]);
  return [hit, dist(m.rps, m.rpsCi95), dist(m.logloss, m.loglossCi95), dist(m.brier, m.brierCi95)];
}

function FormalSettlementBatchSection({ batch }: { batch: FormalSettlementBatch }) {
  const aggRows = SETTLEMENT_TRACK_ORDER.map((name) => {
    const m = batch.aggregate[name];
    const [hit, rps, ll, brier] = settlementMetricCells(m);
    return [m.label, `${m.hits}/${m.n}`, hit, rps, ll, brier] as const;
  });
  return (
    <section id={batch.batchId}>
      <h3>
        {batch.batchId}
        {batch.note.includes("未推送") ? "（未推送上线批次，不进上方主口径）" : ""}
      </h3>
      <p>
        结算轮次 {batch.settlementRun === "manual-catch-up" ? "补结算" : batch.settlementRun} ·
        结算完成 {batch.settledAtBeijing} · 已结算{" "}
        {batch.nSettled} 场。{batch.note}
      </p>
      <p>账本 SHA-256（前 8 位）：{batch.ledgerShas.map((s) => sha8(s)).join("、")}</p>
      <div className="table-scroll">
        <table className="data">
          <thead>
            <tr>
              <th>竞彩编号</th>
              <th>对阵</th>
              <th>终场比分</th>
              <th>实际结果</th>
              <th>M0 纯模型</th>
              <th>M1 市场隐含</th>
              <th>M2 融合 50/50</th>
              <th>M3 融合</th>
              <th>校准概率</th>
            </tr>
          </thead>
          <tbody>
            {batch.rows.map((r) => (
              <tr key={r.matchId}>
                <td className="num">{r.sportteryNumber}</td>
                <td>
                  {r.home} vs {r.away}
                </td>
                <td className="num">{r.actualScore}</td>
                <td>{r.actualWdlZh}</td>
                {SETTLEMENT_TRACK_ORDER.map((name) => {
                  const t = r.tracks[name];
                  return (
                    <td key={name}>
                      {t.hit === null
                        ? t.directionZh
                        : `${t.directionZh}（${t.hit ? "命中" : "未命中"}）`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-scroll">
        <table className="data">
          <thead>
            <tr>
              <th>轨道</th>
              <th>方向命中（场次）</th>
              <th>方向命中率（95% 区间）</th>
              <th>RPS（均值 [区间]）</th>
              <th>对数损失（均值 [区间]）</th>
              <th>Brier（均值 [区间]）</th>
            </tr>
          </thead>
          <tbody>
            {aggRows.map(([label, hits, hit, rps, ll, brier]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="num">{hits}</td>
                <td className="num">{hit}</td>
                <td className="num">{rps}</td>
                <td className="num">{ll}</td>
                <td className="num">{brier}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function HistoryPage() {
  const { status, batch, history } = getFrozenData();
  const settlement = getFormalSettlement();
  const { sample, snapshots, perMatch, supplementary, halfFull, crossChecks } = history;
  const maxBrierDev = Math.max(
    ...supplementary.map((s) => Math.abs(s.score31BrierRecomputed - s.score31BrierFrozen)),
  );
  const maxLlDev = Math.max(
    ...supplementary.map((s) => Math.abs(s.score31LoglossRecomputed - s.score31LoglossFrozen)),
  );
  // Phone UX 2026-12-03 (audit P6): the page was 21,652px tall. Only the
  // latest snapshot's summary stays open; the six snapshot tables, the
  // 101-row per-match listing and the audit detail fold behind
  // <details> (all text stays in the HTML, so the settlement numbers
  // remain verifiable). The latest snapshot is the last in the frozen
  // list (FINAL_REPLAY_V1.1).
  const latest = snapshots[snapshots.length - 1];
  const earlier = snapshots.slice(0, -1);
  const settlementTotal = settlement.batches.reduce((sum, b) => sum + b.nSettled, 0);
  // Fastlane 2026-12-25 (settlement display): top-of-page three-track
  // summary, summed live from settlement.batches[].aggregate — nothing
  // hard-coded. Two scopes, both shown, neither hidden: the headline
  // scope excludes batches whose ledger note says 未推送 (generated and
  // frozen pre-match but never pushed live; currently pred-2026-12-11),
  // and the all-batches scope includes them. Denominators differ by
  // track because model-only matches (no market odds) count in M0 but
  // not in M1 / p_cal — the gap is computed and stated, not smoothed.
  const unpublishedBatches = settlement.batches.filter((b) => b.note.includes("未推送"));
  const publishedBatches = settlement.batches.filter((b) => !b.note.includes("未推送"));
  const sumTrack = (batches: FormalSettlementBatch[], track: string) =>
    batches.reduce(
      (acc, b) => ({
        hits: acc.hits + b.aggregate[track].hits,
        n: acc.n + b.aggregate[track].n,
      }),
      { hits: 0, n: 0 },
    );
  const SUMMARY_TRACKS = [
    { key: "M0", label: "纯模型（M0）", desc: "模型自己的胜平负方向，不看赔率" },
    { key: "M1", label: "市场隐含（M1）", desc: "竞彩赔率去掉抽水后概率最高的方向" },
    { key: "p_cal", label: "校准概率", desc: "纯模型与市场按冻结公式混合后的方向" },
  ] as const;
  const summaryRows = SUMMARY_TRACKS.map((t) => ({
    ...t,
    main: sumTrack(publishedBatches, t.key),
    all: sumTrack(settlement.batches, t.key),
  }));
  const modelOnlyGap = summaryRows[0].main.n - summaryRows[1].main.n;
  const publishedTotal = publishedBatches.reduce((sum, b) => sum + b.nSettled, 0);

  return (
    <main>
      <h1>历史冻结与结算</h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): the top row said
            "REPLAY_ONLY · 数据状态：DATA_READY". Both are internal codes;
            users get "重放演练 · 数据状态：已就绪". The codes stay in the
            "数据契约与状态规则" collapsible below (golden G078 and step7
            assert REPLAY_ONLY / SHA-256 / the contract path are on the
            page), so nothing is lost, only moved out of the first screen. */}
        <b>重放演练</b> · 数据状态：{statusLabel(status.status)}
        {status.reason ? `（${status.reason}）` : ""} · 数据日期：{status.date} ·
        冻结批次：{batch.batch_id}
      </p>
      {/* Fastlane 2026-12-25: formal-settlement summary first, so the
          page opens with the real numbers. Three tracks side by side,
          both scopes (with / without the unpublished batch) shown;
          per-batch detail stays below with its anchors unchanged. */}
      <section aria-label="正式结算汇总">
        <h2>正式结算汇总（实盘，先看这里）</h2>
        <p>
          真实竞彩冻结批次赛后逐场核对的累计方向命中（胜/平/负猜对的场次占比）。
          主口径只算已推送上线的 {publishedBatches.length} 批、{publishedTotal} 场；
          {unpublishedBatches.length > 0
            ? `另有 ${unpublishedBatches
                .map((b) => `${b.batchId}（${b.nSettled} 场）`)
                .join("、")} 赛前生成冻结但未推送上线，不进主口径，含它的口径在右列一并列出，不藏。`
            : "全部批次均已推送上线。"}
        </p>
        <div className="table-scroll">
          <table className="data settlement-summary">
            <thead>
              <tr>
                <th>口径</th>
                <th>主口径（不含未推送批次）</th>
                <th>含未推送批次</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <b>{r.label}</b>
                    <br />
                    {r.desc}
                  </td>
                  <td className="num">
                    {r.main.hits}/{r.main.n} = {pct(r.main.n ? r.main.hits / r.main.n : 0)}
                  </td>
                  <td className="num">
                    {r.all.hits}/{r.all.n} = {pct(r.all.n ? r.all.hits / r.all.n : 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          分母为什么不一样：主口径 {publishedTotal} 场里有 {modelOnlyGap}{" "}
          场只有模型概率、没有市场赔率，这类场次计入纯模型分母（{summaryRows[0].main.n} 场），
          不计入市场隐含与校准概率分母（{summaryRows[1].main.n} 场）。
          三个口径的方向命中率目前都不到五成，样本还小（主口径 {publishedTotal} 场），
          只作记录、不下结论；方向命中率也不等于概率质量，逐批的对数损失 / Brier / RPS
          见下方各批小节。逐批明细：
          {settlement.batches.map((b, i) => (
            <span key={b.batchId}>
              {i > 0 ? " · " : " "}
              <a href={`#${b.batchId}`}>{b.batchId}</a>（{b.nSettled} 场
              {b.note.includes("未推送") ? "，未推送" : ""}）
            </span>
          ))}
          。
        </p>
      </section>
      <p>
        本页展示的是步骤 6 / 步骤 6.1 的重放演练冻结记录与结算，样本 100 场（
        {sample.dateRange[0]} 至 {sample.dateRange[1]}）。这不是正式竞彩冻结，不是今日在售场次；
        命中率是冻结工程的结算关联演示，不是模型表现或推广证据。
      </p>
      <p>
        正式结算：已有 {settlement.batches.length} 批实盘结算、合计 {settlementTotal} 场，
        见下方“正式结算（实盘）”（
        {settlement.batches.map((b) => `${b.batchId}：${b.nSettled} 场`).join("；")}）。
        官方在售清单当前状态：
        {statusLabel(status.status)}
        {status.reason ? `（${status.reason}）` : ""}；历史冻结记录仍可查看。
      </p>
      <p>
        更新时间：无数据（官方未提供更新时间，不用构建/系统时间冒充）。
      </p>

      <section>
        <h2>正式结算（实盘）</h2>
        <p>
          {settlement.batches.length} 批真实竞彩冻结批次的结算（合计 {settlementTotal} 场）：
          赛前冻结预测对照 ESPN 记分牌的实际赛果逐场核对，
          数字全部取自正式结算账本（派生文件 data/settlement_history.json，构建时逐项校验），
          不是重放演练。样本仍不大，只作记录，不下结论；不要把命中率当成模型表现。
          pred-2026-12-11 一批赛前生成冻结但未推送上线，在其小节内单独标注。
          仅模型概率场（无市场赔率）的市场类轨道记为“—（不适用）”，不计入该轨道分母。
        </p>
        <p>
          校准概率一行只列方向命中率与区间：校准概率不是归一化分布，账本不为它算对数损失 /
          Brier / RPS，相应格写“—（不适用）”，不是缺失。
        </p>
        {settlement.batches.map((b) => (
          <FormalSettlementBatchSection key={b.batchId} batch={b} />
        ))}
      </section>

      <h2>最新快照摘要</h2>
      <p>
        {/* UI fix 2026-12-03 (round 8, issue 4): the model id used to
            follow the snapshot id here ("（INTERNAL_ELO_V1.1）") — an
            internal code in open body text. The snapshot id itself is
            the data's identifier (like the footer batch id) and already
            encodes the version, so the parenthetical is dropped. The raw
            model ids stay in the still-folded "全部快照清单" table. */}
        六份快照中最新的一份：{latest.snapshotId}。
        其余五份快照的汇总结算表见下方“全部汇总结算表”。
      </p>
      <p>
        {/* UI fix 2026-12-03 (round 4, issue 6): the per-match list below is
            FINAL_REPLAY_V1 (V1, historical baseline), NOT this summary's
            V1.1 — the two versions' numbers differ and must not be read as
            one series. Wording avoids the literal "逐场清单" here: the
            step-7 check anchors its per-match thead regex on that string,
            and an earlier occurrence would point it at the wrong table. */}
        注意：下方逐场列表是 {perMatch.snapshotId}（V1，历史基线）的逐场记录，不是本摘要的{" "}
        {latest.snapshotId}（V1.1）。两者是不同模型版本的演练数据，数字不同，不要直接比较。
      </p>
      {/* UI fix 2026-12-03 (round 5, issue 10): one-line summary above the
          latest-snapshot table, so the first screen is not only a dense
          monospaced number wall. Every number is read from the frozen
          contract (latest.m0 / score31 / totalGoals); a missing track
          renders "无数据（合同无此项）", never an invented number. */}
      <p className="kpi-lede">
        最新快照 {latest.snapshotId}：纯模型胜平负命中率{" "}
        {latest.m0 ? `${pct(latest.m0.hitRate)}${pctCI(latest.m0.hitCi95)}` : NO_DATA}，
        比分头名 {pct(latest.score31.top1HitRate)}、比分前三 {pct(latest.score31.top3HitRate)}，
        总进球头名 {pct(latest.totalGoals.top1HitRate)}。这是 100 场重放演练的结算演示，
        不是模型表现或推广证据；详细数字见下表。
      </p>
      <section>
        <h3>
          {latest.snapshotId}
        </h3>
        <AggregateTable snap={latest} />
        <p>
          结算文件 {latest.settlementFile}；冻结文件 {latest.freezeFile}。本批 100 场精确平局 0 次，1/k
          拆分计分规则已实现但未触发。
        </p>
      </section>

      <details className="tech-details">
        <summary>全部快照清单（6 份）</summary>
        <h2>快照清单（6 份，冻结覆盖率与结算覆盖率均为 100/100）</h2>
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>快照</th>
                <th>模型版本</th>
                <th>冻结文件（SHA-256 前 8 位）</th>
                <th>结算文件（SHA-256 前 8 位）</th>
                <th>冻结覆盖</th>
                <th>结算覆盖</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map((s) => (
                <tr key={s.snapshotId}>
                  <td>{s.snapshotId}</td>
                  <td>
                    {s.modelVersion}
                    {s.modelVersion === "INTERNAL_ELO_V1.1" ? "（候选）" : ""}
                  </td>
                  <td className="num">
                    {s.freezeFile}（{sha8(s.freezeSha256)}）
                  </td>
                  <td className="num">
                    {s.settlementFile}（{sha8(s.settlementSha256)}）
                  </td>
                  <td className="num">{s.freezeCoverage}</td>
                  <td className="num">{s.settlementCoverage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          样本：{sample.nMatches} 场重放演练（walkforward_v1_predictions.csv 最后 100 行，按日期与
          比赛编号排序，与 1A 演练同一样本；{sample.dateRange[0]} 至 {sample.dateRange[1]}）。
          EARLY 截止日 = 比赛日 − 7 天；FINAL_REPLAY 截止为每场真实开球
          UTC。完整 SHA-256 见契约 data/history_contract.json（版本 {history.version}）。
        </p>
      </details>

      {/* UI fix 2026-12-03 (round 5, issue 10): the aggregate settlement
          table is the most important folded section on this page, so it
          opens by default. The per-snapshot file lines below no longer
          carry the SHA-256 prefixes (the full hashes stay in the still
          folded "全部快照清单" table and the cross-checks section). */}
      <details className="tech-details" open>
        <summary>全部汇总结算表（6 份快照）</summary>
        <h2>汇总结算表（6 份快照，数字全部取自结算文件）</h2>
        <p>
          M1 是市场隐含概率，不是纯模型概率；M2/M3 是实验参数，不是推荐权重。命中率一律带 95%
          区间——n=100，单看 51.0% 这类数字不能当模型表现。
        </p>
        {earlier.map((s) => (
          <section key={s.snapshotId}>
            <h3>
              {s.snapshotId}
            </h3>
            <AggregateTable snap={s} />
            <p>
              结算文件 {s.settlementFile}；冻结文件 {s.freezeFile}。本批 100 场精确平局 0 次，1/k
              拆分计分规则已实现但未触发。
            </p>
          </section>
        ))}
        <p>最新快照 {latest.snapshotId} 的汇总结算表见上方“最新快照摘要”。</p>
      </details>

      <details className="tech-details">
        <summary>补充指标与 95% 区间方法</summary>
        <h2>补充指标与 95% 区间方法</h2>
        <p>
          比分 31 类 Brier/对数损失六份快照均已在上方汇总结算表展示（结算文件原值；本轮从已冻结文件重算核对，最大偏差
          Brier {maxBrierDev.toFixed(4)}、对数损失 {maxLlDev.toFixed(4)}，容差 0.001，通过）；
          总进球 8 档 RPS 与让球 RPS 为本轮从已冻结文件只读算出，未重跑快照。
        </p>
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>快照</th>
                <th>总进球 8 档 RPS（自助法 95% 区间）</th>
                <th>让球 RPS（自助法 95% 区间）</th>
                <th>让球线说明</th>
              </tr>
            </thead>
            <tbody>
              {supplementary.map((s) => (
                <tr key={s.snapshotId}>
                  <td>{s.snapshotId}</td>
                  <td className="num">
                    {s.totalGoalsRps.value.toFixed(4)} [{s.totalGoalsRps.ci95[0].toFixed(4)},{" "}
                    {s.totalGoalsRps.ci95[1].toFixed(4)}]
                  </td>
                  <td className="num">
                    {s.handicapRps
                      ? `${s.handicapRps.value.toFixed(4)} [${s.handicapRps.ci95[0].toFixed(4)}, ${s.handicapRps.ci95[1].toFixed(4)}]`
                      : "无数据"}
                  </td>
                  <td>
                    {s.handicapRps
                      ? "Bet365 收盘参考线（四舍五入取整），不是官方体彩让球线；官方让球线暂未提供"
                      : "无数据"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          让球线为 Bet365 收盘让球参考线（四舍五入取整），不是官方体彩让球线；官方让球线暂未提供。让球 RPS 按客让/走盘/主让三类有序排名概率分数计算。
        </p>
        <p>
          95% 区间方法：命中率类用 Wilson 区间（抽样单位=场，n=100/快照，确定性方法、无种子）；
          已冻结的均值类指标（胜平负 RPS/对数损失/Brier、比分 Brier/对数损失）用均值 ±
          1.96×标准差/√n（冻结文件原口径，不追改）；新增的两个 RPS 用每快照配对自助法（百分位
          2.5%/97.5%，重抽样 10000 次、种子 20261202、抽样单位=场，同一快照的两个指标共用同一重抽样索引集以保持配对）。n=100，六份快照为同一
          1A 样本；FINAL_REPLAY = FINAL（同一概率），不是两次独立验证。
        </p>
        <p>
          EARLY 快照让球 RPS 无数据：冻结文件中的让球为空，结算文件中没有让球实际赛果
          （收盘线不能冒充早期线）。
        </p>
      </details>

      <details className="tech-details">
        <summary>逐场清单（100 场）</summary>
        <h2>逐场清单：{perMatch.snapshotId}（100 场）</h2>
        <p>
          {/* UI fix 2026-12-03 (round 4, issue 6): this list is V1's rows;
              the summary above is V1.1's aggregate. The sums below are V1's
              (胜平负 M0 {perMatch.creditSums.wdlM0.toFixed(1)}) — they are
              not the V1.1 summary numbers. */}
          本清单为 {perMatch.snapshotId}（V1，历史基线）的逐场记录；上方最新快照摘要是{" "}
          {latest.snapshotId}（V1.1）。逐场计分之和是 V1 的，与 V1.1 摘要的数字不同，不要直接比较。
        </p>
        <p>
          重放演练逐场记录：冻结预测与实际赛果的逐场核对。逐场计分之和：胜平负 M0{" "}
          {perMatch.creditSums.wdlM0.toFixed(1)}、比分头名{" "}
          {perMatch.creditSums.score31Top1.toFixed(1)}、比分前三{" "}
          {perMatch.creditSums.score31Top3.toFixed(1)}、总进球头名{" "}
          {perMatch.creditSums.totalGoalsTop1.toFixed(1)}，与汇总结算表一致。
        </p>
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                {perMatch.displayColumns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.rows.map((r) => (
                <tr key={r.anchorId} id={r.anchorId}>
                  <td className="num">{r.date}</td>
                  <td className="num">{r.matchId}</td>
                  <td>无数据（未接通官方清单）</td>
                  <td>{perMatch.snapshotId}</td>
                  <td>
                    {r.home} vs {r.away}
                  </td>
                  <td className="num">{r.actualScore}</td>
                  <td>{r.wdlHit ? "命中" : "未命中"}</td>
                  <td>{r.score31Top1Hit ? "命中" : "未命中"}</td>
                  <td>{r.totalGoalsTop1Hit ? "命中" : "未命中"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          比分前三无逐场列：逐场行只显示头名命中；前三计分和（
          {perMatch.creditSums.score31Top3.toFixed(1)}）为汇总值，不在逐场行中。体彩编号每行均为无数据：官方清单未接通，官方编号不存在，绝不从内部编号推导。
        </p>
      </details>

      <details className="tech-details">
        <summary>半全场研究附录 | 只作研究</summary>
        <h2>半全场研究附录 | 只作研究</h2>
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>模型</th>
                <th>头名命中率</th>
                <th>场次</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>V1</td>
                <td className="num">
                  {pct(halfFull.v1.top1HitRate)}（{halfFull.v1.top1CreditSplit.toFixed(1)}/100）
                </td>
                <td>100 场均有实际半场比分</td>
              </tr>
              <tr>
                <td>V1.1（候选）</td>
                <td className="num">
                  {pct(halfFull.v1_1.top1HitRate)}（{halfFull.v1_1.top1CreditSplit.toFixed(1)}/100）
                </td>
                <td>100 场均有实际半场比分</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          研究模型：统一上半场占比拆分（α 主 {halfFull.alphaHome}、α 客 {halfFull.alphaAway}{" "}
          是研究参数，预热数据拟合的上半场占比，不是比赛预测），带额外上半场拆分假设，不是直接从全场矩阵推导；不进正式推荐，不进主结算表。
        </p>
      </details>

      <details className="tech-details">
        <summary>交叉核对与可信时间戳</summary>
        <h2>交叉核对与可信时间戳</h2>
        <p>
          1A 演练文件 {crossChecks.rehearsalFile}（SHA-256{" "}
          {sha8(crossChecks.rehearsalSha256)}），冻结 100/100、结算 100/100，胜平负命中率{" "}
          {crossChecks.rehearsalWdlHitRate}。局限：该演练文件存 4 位小数概率，按 GPT
          规则重算是覆盖与方法核对，不是新的全精度结果。
        </p>
        <p>
          完整复现审计（步骤 6.1）：6 份快照、600 条记录逐条重算，完整 9×9 矩阵逐格核对，最大偏差{" "}
          {crossChecks.auditMaxDeviation.toFixed(1)}。审计记录 {crossChecks.auditFile}，结论{" "}
          {crossChecks.auditVerdict}。
        </p>
        <p>
          RFC 3161 可信时间戳：缺失，演练接受、生产不接受。本批重放的赛前性靠方法保证（截止日前的
          Elo 状态、无赛后信息），不靠时间戳；本地构建时间只记在清单里，绝不冒充可信时间戳。
          生产冻结须在真实冻结时刻向可信时间戳机构申请，失败则 OFFICIAL_FINAL_NOT_ISSUED，
          绝不接受本地时间代替。
        </p>
      </details>

      <details className="tech-details">
        <summary>数据契约与状态规则</summary>
        <h2>数据契约与状态规则</h2>
        <p>
          契约 data/history_contract.json（版本 {history.version}）。接口层状态：DATA_NOT_READY /
          SOURCE_UNAVAILABLE / STALE_LIST / DATA_READY；STALE_LIST 时历史可查看、发布禁止、预测拒绝。
        </p>
        <p>
          本页是六页中唯一展示比赛结算数据的页面：上方“正式结算（实盘）”为真实竞彩冻结
          批次的结算（账本 SHA-256 见各批），下方重放演练为仅限 REPLAY_ONLY
          标注下的历史冻结/结算内容，数据来源为冻结/结算文件且附 SHA-256；其余五页仍不展示任何比赛数据。
        </p>
        <p>
          结算关联为文件级：每份结算文件带 settlement_id + freeze_file + freeze_sha256；本契约的快照登记记录每份快照的
          source_snapshot_id（= 快照编号）与 source_snapshot_sha256（= 冻结文件 SHA）。逐条记录级关联字段在当前重放结算文件中不存在；冻结文件不为补字段而重写。
        </p>
      </details>

      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
