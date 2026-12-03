// Step 8 — P6 模型页 /model/ (r2 §5 Step 8; MODEL_QUALITY_CONTRACT v1.1).
// Mirrors the frozen v9 model page's layout and sections, with every
// number sourced from the frozen model-quality contract via
// getFrozenData().model — never copied from v9, never recomputed as a
// new claim. The page shows only verified historical numbers (2001-match
// backtest and 100-match replay, in separate tables, never mixed) and
// says FIRST the prospective-evaluation status: the first real batch is
// frozen (prospective_evaluation.state = DATA_READY), settlement
// evaluation starts after the matches are played.
//
// Rules enforced here (contract rules, §7 of the r2 plan):
// - V1.1 is a candidate, NOT promoted (verdict NOT_PROMOTED); it is
//   labelled 候选未晋升 everywhere it appears.
// - CalibrationChart is used for home-win calibration ONLY (B3): the
//   contract's deciles are home-win deciles; no other play's
//   calibration is ever charted. No count-up animation is used on this
//   page (the frozen v9 rendering is static tables; animating numbers
//   would change the rendered HTML and risk numbers missing from out/ —
//   the count-up component was removed in round 10 for exactly this
//   reason: its zero start rendered "0 场" on first paint).
// - No fixture data appears anywhere: no team names, no league codes,
//   no match ids. League names are aggregate labels only (Chinese
//   labels mapped from the contract's league codes; the codes
//   themselves are never rendered).
// - The SUPERSEDED pilot backtest (n=2348) is never cited.
// - Frozen mean metrics are rendered with their frozen value + frozen
//   CI in the backtest tables; paired-bootstrap means/CIs appear only
//   in the paired-bootstrap section and for handicap RPS (whose
//   frozen_value is null in the contract).
// - The 1C bootstrap (separate stream per metric) and the Page-6
//   bootstrap (one shared index set) are rendered from their own
//   contract sections, never merged; they agree on the three shared
//   means exactly and differ only at the 4th decimal of the intervals.
import Link from "next/link";
import { getFrozenData, statusLabel } from "@/lib/contracts";
import type {
  ModelBootstrapOnly,
  ModelCiPair,
  ModelMeanMetric,
  ModelPairedDiff,
  ModelWdlTrack,
} from "@/lib/contracts";
import { CalibrationChart } from "@/app/components/CalibrationChart";
import {
  countOverPredicted,
  countUnderPredicted,
  decilesToBins,
} from "@/lib/calibration";

/** League code -> aggregate Chinese label. The codes themselves are
 * never rendered on this page (contract rule: no fixture data). */
const LEAGUE_NAMES_ZH: Record<string, string> = {
  "de.1": "德甲",
  "en.1": "英超",
  "es.1": "西甲",
  "fr.1": "法甲",
  "it.1": "意甲",
};

/** Promotion-gate labels, in the contract's gate order. */
const GATE_LABELS_ZH = [
  "McNemar（胜平负命中数）",
  "法甲比分前三",
  "校准方向",
  "让球命中率",
  "比分头名",
  "概率质量（配对自助法）",
];

/** Prospective-evaluation requirements, in the contract's order. The
 * check script asserts the contract's English list matches this order. */
const PROSPECTIVE_REQUIRES_ZH = [
  "带可信时间戳的正式冻结",
  "结算联动",
];

function pct2(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}

function pct1(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function ciPct(ci: [number, number]): string {
  return `[${(ci[0] * 100).toFixed(2)}%, ${(ci[1] * 100).toFixed(2)}%]`;
}

function ci4(ci: [number, number]): string {
  return `[${ci[0].toFixed(4)}, ${ci[1].toFixed(4)}]`;
}

/** "48.88% [46.69%, 51.07%]" — hit rate with its Wilson 95% interval. */
function hit(rate: number, ci: [number, number]): string {
  return `${pct2(rate)} ${ciPct(ci)}`;
}

/** "12.09%（242 场） [10.74%, 13.60%]" — hit rate with split credit. */
function hitHits(rate: number, hits: number, ci: [number, number]): string {
  return `${pct2(rate)}（${hits} 场） ${ciPct(ci)}`;
}

/** Frozen mean metric: "0.2136 [0.2070, 0.2202]". */
function mean(m: ModelMeanMetric): string {
  return `${m.value.toFixed(4)} ${ci4(m.ci95)}`;
}

/** Frozen value + CI without a bootstrap mean (uniform baseline RPS). */
function ciPair(m: ModelCiPair): string {
  return `${m.value.toFixed(4)} ${ci4(m.ci95)}`;
}

/** Bootstrap-only metric (handicap RPS, half-full 9-class): mean + CI. */
function bootMean(b: ModelBootstrapOnly): string {
  return `${b.bootstrapMean.toFixed(4)} ${ci4(b.bootstrapCi95)}`;
}

/** Paired-bootstrap difference: "-0.0068 [-0.0115, -0.0022]". */
function diff(d: ModelPairedDiff): string {
  return `${d.mean.toFixed(4)} ${ci4(d.ci95)}`;
}

/** Points difference in prose, v9 style ("−6.29 点"). */
function points(pp: number): string {
  if (pp === 0) return "0 点";
  const sign = pp < 0 ? "−" : "+";
  return `${sign}${Math.abs(pp).toFixed(2)} 点`;
}

function wdlRow(label: string, t: ModelWdlTrack): [string, string, string, string, string] {
  return [label, hit(t.hitRate, t.hitCi95), mean(t.rps), mean(t.brier), mean(t.logloss)];
}

export default function ModelPage() {
  const { status, batch, model } = getFrozenData();
  const { wdl, score31, totalGoals, handicap, perLeague, calibration } = model;
  const fr = perLeague.find((l) => l.code === "fr.1")!;
  const ligueTop3DiffPoints = (fr.top3V11.hitRate - fr.top3V1.hitRate) * 100;
  const ligueTop3DiffMatches = fr.top3V11.hits - fr.top3V1.hits;
  const calV1Over = countOverPredicted(calibration.V1.deciles);
  const calV1Under = countUnderPredicted(calibration.V1.deciles);
  const calV11Over = countOverPredicted(calibration.V11.deciles);
  const calV11Under = countUnderPredicted(calibration.V11.deciles);
  const calVerdict = (over: number, under: number): string =>
    over === 10 ? "10 档全高估主胜" : `${under} 档低估、${over} 档高估`;
  const warmupN = model.halfFull.fitSample.nExplicitHt + model.halfFull.fitSample.nWithoutHt;
  const handicapMissing = 2001 - handicap.V1.n;
  const pb6 = model.pairedBootstrapPage6;
  const pb6Excluding = pb6.diffs.filter((d) => d.excludesZero);
  const pb6Including = pb6.diffs.filter((d) => !d.excludesZero);
  const hcDiff = pb6.diffs.find((d) => d.key.endsWith("hc_rps"))!;
  const finalReplayV1 = model.replay.snapshots.find((s) => s.id === "FINAL_REPLAY_V1")!;
  const mcnemar = model.mcnemar;
  const pb1c = model.pairedBootstrap1C;
  const gates = model.promotion.gates;
  const gateResult = (i: number): string => {
    switch (i) {
      case 0:
        return `p = ${mcnemar.pExact}（精确双侧），α=${mcnemar.alpha} 下不显著；命中数提升 +${mcnemar.net} 场本身不显著`;
      case 1:
        return `V1.1\u00A0${pct2(fr.top3V11.hitRate)}（${fr.top3V11.hits}/${fr.n} 场）对 V1\u00A0${pct2(fr.top3V1.hitRate)}（${fr.top3V1.hits}/${fr.n} 场），${points(ligueTop3DiffPoints)}、${ligueTop3DiffMatches} 场；单联赛实质退化，单独阻断晋升`;
      case 2:
        return `误差 ${calibration.V1.mae.toFixed(4)} → ${calibration.V11.mae.toFixed(4)} 变小但方向反了（V1 全高估，V1.1 矫枉过正）；未达到“已校准”`;
      case 3:
        return `${pct2(handicap.V1.hitRate)} → ${pct2(handicap.V11.hitRate)}（${points((handicap.V11.hitRate - handicap.V1.hitRate) * 100)}）；小幅退化，单独不决定`;
      case 4:
        return `${pct2(score31.V1.top1HitRate)} → ${pct2(score31.V11.top1HitRate)}（${points((score31.V11.top1HitRate - score31.V1.top1HitRate) * 100)}）；小幅退化，单独不决定`;
      case 5:
        return `10 个区间中 ${pb6Excluding.length} 个不含 0；V1.1 的优势在概率质量，不在命中数`;
      default:
        return gates[i].result;
    }
  };

  return (
    <main>
      <h1>模型表现与数据状态</h1>
      <p>
        {/* UI fix 2026-12-03 (round 5, issue 3): raw enum replaced by the
            Chinese label (statusLabel). */}
        <b>{statusLabel(status.status)}</b>
        {status.reason ? `（${status.reason}）` : ""} · 数据日期：{status.date} ·
        冻结批次：{batch.batch_id}
      </p>
      <p>
        前瞻评估：<b>{statusLabel(model.prospective.state)}</b>——首批赛前预测已冻结
        （冻结批次：{batch.batch_id}），结算评估待比赛结束后进行；单日批次数据，
        未经三日验证，用户自行验证。启动完整前瞻评估仍须：
        {PROSPECTIVE_REQUIRES_ZH.join("、")}。
      </p>
      <p>
        本页只展示已验证的历史数字，不展示任何预测；历史命中率不是未来准确率，仅凭命中率不能
        代表模型整体质量。
      </p>
      <div className="table-scroll">
        <table className="data kv">
        <tbody>
          <tr>
            <th>当前模型</th>
            <td>V1（内部 Elo V1，Dixon-Coles 矩阵）</td>
          </tr>
          <tr>
            <th>候选模型</th>
            <td>V1.1（候选，未晋升，不取代 V1）</td>
          </tr>
          <tr>
            <th>概率轨道</th>
            <td>
              M0 纯模型（当前） / M1 市场隐含参考 / M2 融合 50/50 实验 / M3 融合 22/78
              实验（四轨道分开，绝不混算）
            </td>
          </tr>
          <tr>
            <th>阻断</th>
            {/* UI fix 2026-12-03 (round 5, issue 3): was "B2 已解除、B10
                已确认、B8b 未解除、RFC_3161 未就绪" — internal ids in the
                first screen. Now each blocker's short name (the note up to
                "——") plus its status; the full id + note list moves to the
                "技术细节" collapsible at the bottom. */}
            <td>{model.blockers.map((b) => `${b.note.split("——")[0]}：${b.status}`).join("、")}</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2>评估样本（两个样本分开，绝不混算）</h2>
      <div className="table-scroll">
        <table className="data kv">
        <tbody>
          <tr>
            <th>2001 场历史回测</th>
            <td>
              五大联赛，{model.samples.backtest.dates.replace(" to ", " 至 ")}；
              {model.samples.backtest.seasons.season2025_26} 场为 2025-26 赛季，
              {model.samples.backtest.seasons.season2026_27} 场为 2026-27 赛季截至 2026-09-20；
              分联赛
              {model.samples.backtest.perLeague
                .map((l) => `${LEAGUE_NAMES_ZH[l.code]} ${l.n}`)
                .join(" / ")}
              场。预热集 {model.samples.backtest.warmupSeason} 赛季 {warmupN}
              场只用于 Elo 预热与 λ 拟合，不计入评估。来源：阶段 1C 验证（GPT，
              {model.samples.backtest.verificationTime}，有条件通过）。
            </td>
          </tr>
          <tr>
            <th>100 场重放样本</th>
            <td>
              {model.samples.replay.window}，同一 1A 样本（不是独立样本）；
              六份快照 {model.samples.replay.snapshots.join("、")}。
              FINAL_REPLAY = FINAL（同一概率），不是两次独立验证。来源：步骤 6 / 6.1（GPT）：
              重放专用冻结工程有条件通过；非正式冻结。
            </td>
          </tr>
        </tbody>
        </table>
      </div>
      <p>
        两个样本绝不混算：回测数字与重放数字分表展示，各有样本量与区间。
      </p>

      <h2>胜平负（2001 场历史回测）</h2>
      <div className="table-scroll">
        <table className="data m-card m-wdl">
          <thead>
            <tr>
              <th>轨道 / 模型</th>
              <th>命中率 [95% 区间]</th>
              <th>RPS [95% 区间]</th>
              <th>Brier [95% 区间]</th>
              <th>对数损失 [95% 区间]</th>
            </tr>
          </thead>
          <tbody>
            {[
              wdlRow("M0 纯模型（V1，当前）", wdl.V1.M0),
              wdlRow("M1 市场隐含参考（V1）", wdl.V1.M1),
              wdlRow("M2 融合 50/50 实验（V1）", wdl.V1.M2),
              wdlRow("M3 融合 22/78 实验（V1）", wdl.V1.M3),
              wdlRow("M0 纯模型（V1.1，候选）", wdl.V11.M0),
            ].map((r) => (
              <tr key={r[0]}>
                <th>{r[0]}</th>
                <td className="num">{r[1]}</td>
                <td className="num">{r[2]}</td>
                <td className="num">{r[3]}</td>
                <td className="num">{r[4]}</td>
              </tr>
            ))}
            <tr>
              <th>基线：常猜主胜</th>
              <td className="num">{hit(wdl.baselines.alwaysHome.hitRate, wdl.baselines.alwaysHome.hitCi95)}</td>
              <td className="num">—</td>
              <td className="num">—</td>
              <td className="num">—</td>
            </tr>
            <tr>
              <th>基线：均匀分布</th>
              <td className="num">—</td>
              <td className="num">{ciPair(wdl.baselines.uniform.rps)}</td>
              <td className="num">{wdl.baselines.uniform.brier.value.toFixed(4)}</td>
              <td className="num">{wdl.baselines.uniform.logloss.value.toFixed(4)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        V1 M0 胜平负命中率 {pct2(wdl.V1.M0.hitRate)}（{wdl.V1.M0.hitCreditSplit}/2001 场）为 GPT
        取最大值口径（全精度概率判、精确平局拆分计分、无方向优先；本批精确平局 0 场）；
        1A 报告的 {wdl.calibreOld.rate}% 是旧口径（四舍五入后取最大值），以 {pct2(wdl.V1.M0.hitRate)}
        为准。M1/M2/M3 命中率（{pct2(wdl.V1.M1.hitRate)} / {pct2(wdl.V1.M2.hitRate)} /{" "}
        {pct2(wdl.V1.M3.hitRate)}）为 1A 口径（四舍五入后取最大值，从存储的 4 位小数概率重算
        核对一致），未按 GPT 取最大值规则重算；V1 M0 的同类修正为 {wdl.calibreOld.correctionMatches}{" "}
        场（{wdl.calibreOld.correctionPoints} 点），量级可比，但重算值以正式重算为准。M1 是市场
        隐含参考，不是纯模型概率；M2/M3 是实验，不是推荐权重。
      </p>

      <h2>比分 31 类（2001 场历史回测，按全部 31 类概率排序）</h2>
      <div className="table-scroll">
        <table className="data m-card m-score31">
          <thead>
            <tr>
              <th>模型</th>
              <th>头名 [95% 区间]</th>
              <th>前三 [95% 区间]</th>
              <th>Brier [95% 区间]</th>
              <th>对数损失 [95% 区间]</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>V1（当前）</th>
              <td className="num">
                {hitHits(score31.V1.top1HitRate, score31.V1.top1CreditSplit, score31.V1.top1Ci95)}
              </td>
              <td className="num">
                {hitHits(score31.V1.top3HitRate, score31.V1.top3Hits, score31.V1.top3Ci95)}
              </td>
              <td className="num">{mean(score31.V1.brier)}</td>
              <td className="num">{mean(score31.V1.logloss)}</td>
            </tr>
            <tr>
              <th>V1.1（候选）</th>
              <td className="num">
                {hitHits(score31.V11.top1HitRate, score31.V11.top1CreditSplit, score31.V11.top1Ci95)}
              </td>
              <td className="num">
                {hitHits(score31.V11.top3HitRate, score31.V11.top3Hits, score31.V11.top3Ci95)}
              </td>
              <td className="num">{mean(score31.V11.brier)}</td>
              <td className="num">{mean(score31.V11.logloss)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        头名/前三按全部 31 类概率排序（含“其它”类）；精确平局 0 次，前三边界平局 0 次。
      </p>

      <h2>总进球（2001 场历史回测）</h2>
      <div className="table-scroll">
        <table className="data m-card m-ttg">
          <thead>
            <tr>
              <th>模型</th>
              <th>8 档头名 [95% 区间]</th>
              <th>8 档 RPS [95% 区间]</th>
              <th>8 档对数损失 [95% 区间]</th>
              <th>三档头名 [95% 区间]</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>V1（当前）</th>
              <td className="num">{hit(totalGoals.V1.eight.top1HitRate, totalGoals.V1.eight.top1Ci95)}</td>
              <td className="num">{mean(totalGoals.V1.eight.rps)}</td>
              <td className="num">{mean(totalGoals.V1.eight.logloss)}</td>
              <td className="num">{hit(totalGoals.V1.three.top1HitRate, totalGoals.V1.three.top1Ci95)}</td>
            </tr>
            <tr>
              <th>V1.1（候选）</th>
              <td className="num">{hit(totalGoals.V11.eight.top1HitRate, totalGoals.V11.eight.top1Ci95)}</td>
              <td className="num">{mean(totalGoals.V11.eight.rps)}</td>
              <td className="num">{mean(totalGoals.V11.eight.logloss)}</td>
              <td className="num">{hit(totalGoals.V11.three.top1HitRate, totalGoals.V11.three.top1Ci95)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>三档无配对自助法区间（统计文件只覆盖 8 档）；冻结区间为准。</p>

      <h2>让球（2001 场历史回测，n={handicap.V1.n}）</h2>
      <div className="table-scroll">
        <table className="data m-card m-hc">
          <thead>
            <tr>
              <th>模型</th>
              <th>命中率 [95% 区间]</th>
              <th>样本</th>
              <th>RPS（配对自助法区间）</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>V1（当前）</th>
              <td className="num">{hit(handicap.V1.hitRate, handicap.V1.hitCi95)}</td>
              <td className="num">n={handicap.V1.n}</td>
              <td className="num">
                {handicap.V1.rpsBootstrapMean.toFixed(4)} {ci4(handicap.V1.rpsBootstrapCi95)}
              </td>
            </tr>
            <tr>
              <th>V1.1（候选）</th>
              <td className="num">{hit(handicap.V11.hitRate, handicap.V11.hitCi95)}</td>
              <td className="num">n={handicap.V11.n}</td>
              <td className="num">
                {handicap.V11.rpsBootstrapMean.toFixed(4)} {ci4(handicap.V11.rpsBootstrapCi95)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        让球线为 Bet365 收盘让球参考线（四舍五入取整），不是官方体彩让球线；官方让球线暂未提供。2001 场中有 {handicapMissing} 场无让球线，故 n={handicap.V1.n}。
        让球 RPS 是本轮首次有区间的回测指标（以前只发布了命中率）。配对差值 V1.1−V1 为{" "}
        {diff(hcDiff)}，{hcDiff.excludesZero ? "不含 0，达显著" : "含 0，未达显著"}。
      </p>

      <h2>分联赛（2001 场历史回测）</h2>
      <div className="table-scroll">
        <table className="data m-card m-league">
          <thead>
            <tr>
              <th>联赛</th>
              <th>n</th>
              <th>胜平负 V1</th>
              <th>胜平负 V1.1</th>
              <th>比分前三 V1</th>
              <th>比分前三 V1.1</th>
            </tr>
          </thead>
          <tbody>
            {perLeague.map((l) => (
              <tr key={LEAGUE_NAMES_ZH[l.code]}>
                <th>{LEAGUE_NAMES_ZH[l.code]}</th>
                <td className="num">{l.n}</td>
                <td className="num">{hit(l.wdlV1.hitRate, l.wdlV1.hitCi95)}</td>
                <td className="num">{hit(l.wdlV11.hitRate, l.wdlV11.hitCi95)}</td>
                <td className="num">{hitHits(l.top3V1.hitRate, l.top3V1.hits, l.top3V1.ci95)}</td>
                <td className="num">{hitHits(l.top3V11.hitRate, l.top3V11.hits, l.top3V11.ci95)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        法甲比分前三：V1.1{"\u00A0"}{pct2(fr.top3V11.hitRate)}（{fr.top3V11.hits}/{fr.n} 场）对 V1{"\u00A0"}
        {pct2(fr.top3V1.hitRate)}（{fr.top3V1.hits}/{fr.n} 场），{points(ligueTop3DiffPoints)}、
        {ligueTop3DiffMatches} 场，是分联赛里最大的单项退化，单独就足以阻断 V1.1 晋升。
        胜平负口径下各联赛区间均重叠，无严重单联赛退化。
      </p>

      <h2>校准（只作诊断估计，不作重校准）</h2>
      <div className="table-scroll">
        <table className="data m-card m-cal">
          <thead>
            <tr>
              <th>模型</th>
              <th>截距</th>
              <th>斜率</th>
              <th>十分位平均绝对误差</th>
              <th>结论</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>V1（当前）</th>
              <td className="num">{calibration.V1.intercept.toFixed(4)}</td>
              <td className="num">{calibration.V1.slope.toFixed(4)}</td>
              <td className="num">{calibration.V1.mae.toFixed(4)}</td>
              <td>{calVerdict(calV1Over, calV1Under)}</td>
            </tr>
            <tr>
              <th>V1.1（候选）</th>
              <td className="num">{calibration.V11.intercept.toFixed(4)}</td>
              <td className="num">{calibration.V11.slope.toFixed(4)}</td>
              <td className="num">{calibration.V11.mae.toFixed(4)}</td>
              <td>{calVerdict(calV11Over, calV11Under)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <CalibrationChart
        bins={decilesToBins(calibration.V1.deciles)}
        caption="V1 主胜概率校准（2001 场历史回测，主胜概率十分位）"
      />
      <CalibrationChart
        bins={decilesToBins(calibration.V11.deciles)}
        caption="V1.1（候选）主胜概率校准（2001 场历史回测，主胜概率十分位）"
      />
      <div className="table-scroll">
        <table className="data m-card m-deciles">
          <thead>
            <tr>
              <th>十分位</th>
              <th>n</th>
              <th>V1 预测主胜均值</th>
              <th>V1 实际主胜率</th>
              <th>V1.1 预测主胜均值</th>
              <th>V1.1 实际主胜率</th>
            </tr>
          </thead>
          <tbody>
            {calibration.V1.deciles.map((d, i) => (
              <tr key={d.bin}>
                <th>第 {d.bin} 档</th>
                <td className="num">{d.n}</td>
                <td className="num">{d.meanPred.toFixed(4)}</td>
                <td className="num">{d.actualRate.toFixed(4)}</td>
                <td className="num">{calibration.V11.deciles[i].meanPred.toFixed(4)}</td>
                <td className="num">{calibration.V11.deciles[i].actualRate.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        方法：实际主胜示性变量 ~ 截距 + 斜率 × logit（预测主胜概率），在测试集上估计截距/斜率
        与分档误差，只作诊断报告、不用于改任何参数；诊断性估计允许，分档误差计算允许。禁止
        在同一 2001 场测试集上拟合重校准映射并应用到概率上，也禁止据此改任何模型参数。V1 误差
        变小但 V1.1 矫枉过正、方向反了，仍未达到“已校准”。任何校准修正都须另写预注册、在预热
        集上做，绝不在同一 2001 场测试集上重校准。
      </p>
      <p>
        图表的十分位区间边界按相邻档预测均值的中点划定，仅作图表展示；合同冻结的是各档预测均值
        与实际主胜率，未冻结区间边界。
      </p>

      <h2>V1.1 对比与晋升门槛：未晋升</h2>
      <div className="table-scroll">
        <table className="data kv">
        <tbody>
          <tr>
            <th>McNemar（胜平负命中数）</th>
            <td>
              都对 {mcnemar.bothHit} 场、只 V1 对 {mcnemar.v1Only} 场、只 V1.1 对 {mcnemar.v11Only}{" "}
              场、都错 {mcnemar.neither} 场；净 +{mcnemar.net} 场；精确二项双侧 p = {mcnemar.pExact}，
              不显著（α={mcnemar.alpha} 事先定死）
            </td>
          </tr>
          <tr>
            <th>配对自助法（10000 次，种子 20261202）</th>
            <td>
              胜平负 RPS 差 {diff(pb1c.wdlRps)}；胜平负对数损失差 {diff(pb1c.wdlLogloss)}；31 类
              对数损失差 {diff(pb1c.score31Logloss)}；三个区间都不含 0，概率质量改善显著。与
              McNemar 不矛盾：命中数是粗粒度离散指标，RPS/对数损失用的是完整概率信息。
            </td>
          </tr>
          <tr>
            <th>配对自助法（本轮 10 个区间，共享重抽样索引集）</th>
            <td>
              10 个区间中 {pb6Excluding.length} 个不含 0（{pb6Excluding.map((d) => d.label).join("、")}
              ）；{pb6Including.map((d) => d.label).join("、")}含 0。结论与阶段 1C 的 3 区间自助法
              一致；本轮为预注册的第 6 页计算（配对自助法，B=10000，种子 20261202，抽样单位=场）
            </td>
          </tr>
          <tr>
            <th>法甲比分前三</th>
            <td>
              V1.1{"\u00A0"}{pct2(fr.top3V11.hitRate)} 对 V1{"\u00A0"}{pct2(fr.top3V1.hitRate)}，
              {points(ligueTop3DiffPoints)}（n={fr.n}），单独就足以阻断晋升
            </td>
          </tr>
          <tr>
            <th>校准</th>
            <td>
              误差 {calibration.V1.mae.toFixed(4)} → {calibration.V11.mae.toFixed(4)}，但方向反了，
              仍未达到“已校准”
            </td>
          </tr>
          <tr>
            <th>让球 / 比分头名</th>
            <td>
              让球 {pct2(handicap.V1.hitRate)} → {pct2(handicap.V11.hitRate)}（
              {points((handicap.V11.hitRate - handicap.V1.hitRate) * 100)}）；比分头名{" "}
              {pct2(score31.V1.top1HitRate)} → {pct2(score31.V11.top1HitRate)}（
              {points((score31.V11.top1HitRate - score31.V1.top1HitRate) * 100)}）
            </td>
          </tr>
          <tr>
            <th>结论</th>
            <td>
              V1.1 仍是候选，未晋升；模型验证阻断未解除。概率质量的优势不构成晋升，须等法甲专项诊断、
              分联赛配对区间与预热集上的 V1.2 校准候选（在新未见数据上验证）后再由 GPT 裁定。
              证据不足时结论为 NOT_EVALUABLE（不可评估）；晋升后若在阻断门上退化，回滚为候选，
              回滚有记录。
            </td>
          </tr>
        </tbody>
        </table>
      </div>
      <div className="table-scroll">
        <table className="data m-card m-gates">
          <thead>
            <tr>
              <th>晋升门槛</th>
              <th>结果</th>
              <th>是否阻断晋升</th>
            </tr>
          </thead>
          <tbody>
            {GATE_LABELS_ZH.map((label, i) => (
              <tr key={i}>
                <th>{label}</th>
                <td>{gateResult(i)}</td>
                <td>{gates[i].blocksPromotion ? "是" : "否"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        晋升规则：V1.1 仍是候选，直到 GPT 就专门的晋升案裁定（含法甲诊断、分联赛配对区间、
        以及在预热集上做的 V1.2 校准候选、在新未见数据上验证）。任何单方晋升都不允许。
      </p>

      <h2>配对自助法：本轮 10 个差值（V1.1 − V1）</h2>
      <p>
        方法：配对自助法，百分位区间 2.5% / 97.5%，95%；B=10000，种子 20261202，抽样单位=场。
        每次重抽样用同一索引集横跨全部 n=2001 指标与两个版本（配对设计）；让球子集（n=1996）
        用自己的 Random(20261202) 流。来源：{pb6.sourceFile}。
      </p>
      <div className="table-scroll">
        <table className="data m-card m-pb">
          <thead>
            <tr>
              <th>差值</th>
              <th>均值</th>
              <th>95% 区间</th>
              <th>是否含 0</th>
            </tr>
          </thead>
          <tbody>
            {pb6.diffs.map((d) => (
              <tr key={d.key}>
                <th>{d.label}</th>
                <td className="num">{d.mean.toFixed(4)}</td>
                <td className="num">{ci4(d.ci95)}</td>
                <td>{d.excludesZero ? "不含 0" : "含 0"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        10 个区间中 {pb6Excluding.length} 个不含 0（胜平负三项、比分两项、半全场两项）；
        总进球两项与让球 RPS 含 0。与阶段 1C 的 3 区间自助法结论一致（均值完全一致，区间只在
        第 4 位小数不同，源于共享重抽样索引集的设计差异）。
      </p>

      <h2>100 场重放样本（与 2001 场回测分开；不是模型表现证据）</h2>
      <div className="table-scroll">
        <table className="data m-card m-replay">
          <thead>
            <tr>
              <th>快照</th>
              <th>胜平负 M0</th>
              <th>胜平负 M0 RPS</th>
              <th>比分头名 / 前三</th>
              <th>总进球头名</th>
              <th>让球</th>
            </tr>
          </thead>
          <tbody>
            {model.replay.snapshots.map((s) => (
              <tr key={s.id}>
                <th>{s.id}</th>
                <td className="num">{hit(s.m0HitRate, s.m0HitCi95)}</td>
                <td className="num">{s.m0Rps.toFixed(4)}</td>
                <td className="num">
                  {pct2(s.scoreTop1)} / {pct2(s.scoreTop3)}
                </td>
                <td className="num">{pct2(s.tgTop1)}</td>
                <td className="num">
                  {s.handicapHitRate === null ? "无数据" : pct2(s.handicapHitRate)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        n=100，区间很宽（FINAL_REPLAY_V1 M0 命中率 {pct1(finalReplayV1.m0HitRate)}{" "}
        {ciPct(finalReplayV1.m0HitCi95)}）；六份快照为同一 1A 样本；FINAL_REPLAY = FINAL，不是
        两次独立验证。本表不是模型表现或推广证据。EARLY 快照让球为无数据（早期快照无
        让球线）。
      </p>

      <h2>半全场（只作研究）</h2>
      <div className="table-scroll">
        <table className="data kv">
        <tbody>
          <tr>
            <th>半场占比参数</th>
            <td>
              α 主 {model.halfFull.alphaHome}、α 客 {model.halfFull.alphaAway}
              （研究参数，不是比赛预测）
            </td>
          </tr>
          <tr>
            <th>拟合样本</th>
            <td>
              预热集有显式半场字段的 {model.halfFull.fitSample.nExplicitHt} 场（半场进球{" "}
              {model.halfFull.fitSample.halfTimeGoals} / 全场进球{" "}
              {model.halfFull.fitSample.fullTimeGoals}）；另 {model.halfFull.fitSample.nWithoutHt}{" "}
              场无半场信息，不进拟合
            </td>
          </tr>
          <tr>
            <th>测试集标签</th>
            <td>
              {model.halfFull.testLabels.n} 场全部有半场标签（显式字段{" "}
              {model.halfFull.testLabels.bySource.OF} 场 + 交叉核对{" "}
              {model.halfFull.testLabels.bySource.FD} 场，
              {model.halfFull.testLabels.n - model.halfFull.testLabels.withHtLabels} 场无标签；
              交叉核对的 {model.halfFull.testLabels.bySource.FD} 场只作评估标签）
            </td>
          </tr>
          <tr>
            <th>边际一致性（2001 场）</th>
            <td>
              9 类概率和最大偏差 {model.halfFull.marginalMaxDev.toExponential(2)}；
              边际化回全场胜平负最大偏差 {model.halfFull.marginalMaxDev.toExponential(2)}
              （浮点误差内完全一致）
            </td>
          </tr>
          <tr>
            <th>100 场重放头名</th>
            <td>
              {pct1(model.halfFull.replayTop1.v1HitRate)}（V1 与 V1.1 相同）；
              {pct1(model.halfFull.replayTop1.v1HitRate)} 这一数字本身不能证明校准，不进主结算表
            </td>
          </tr>
          <tr>
            <th>九类 Brier / 对数损失</th>
            <td>
              已算（本轮）：V1 布里尔 {bootMean(model.halfFull.nineClass.V1.brier)}、
              对数损失 {bootMean(model.halfFull.nineClass.V1.logloss)}；V1.1 布里尔{" "}
              {bootMean(model.halfFull.nineClass.V11.brier)}、对数损失{" "}
              {bootMean(model.halfFull.nineClass.V11.logloss)}
              （配对自助法区间，B=10000，种子 20261202）。配对差值：布里尔{" "}
              {diff(model.halfFull.nineClass.pairedDiffBrier)}，对数损失{" "}
              {diff(model.halfFull.nineClass.pairedDiffLogloss)}，
              {model.halfFull.nineClass.pairedDiffBrier.excludesZero &&
              model.halfFull.nineClass.pairedDiffLogloss.excludesZero
                ? "均不含 0（V1.1 更优）"
                : "含 0"}
              ；但半全场仍只作研究，不因此晋升
            </td>
          </tr>
        </tbody>
        </table>
      </div>
      <p>半全场只作研究，不进正式推荐；模型准入阻断未解除。</p>

      <h2>95% 区间方法</h2>
      <p>
        命中率类：Wilson 区间 95%（抽样单位=场，确定性方法、无种子）。已冻结的均值类指标
        （胜平负 RPS/对数损失/Brier、比分 Brier/对数损失、总进球 RPS/对数损失）：均值 ±
        1.96×标准差/√n（冻结文件与验证文件原口径，不追改）。新增的补充 RPS（总进球/让球，
        100 场重放）：每快照配对自助法（百分位 2.5%/97.5%，重抽样 10000 次、种子 20261202、
        抽样单位=场，同一快照的两个指标共用同一重抽样索引集）。本轮新增的均值类配对自助法
        区间（胜平负/比分/总进球/让球/半全场，2001 场）：百分位 2.5%/97.5%，重抽样 10000
        次、种子 20261202、抽样单位=场，每次重抽样用同一索引集横跨全部指标与两个版本
        （配对设计）；冻结的旧区间为历史冻结惯例，原样保留、不追改。区间只描述本样本的
        抽样不确定性。
      </p>
      <p>
        回测 n=2001；重放 n=100，六份快照为同一 1A 样本；FINAL_REPLAY = FINAL（同一概率），
        不是两次独立验证。区间只描述本样本的抽样不确定性。
      </p>

      {/* Phone UX 2026-12-03 (audit P10/P11): the contract/audit detail
          folds behind a collapsible; the text is unchanged and stays in
          the HTML. Golden G124 still finds "数据契约与失败关闭" content
          and data/model_quality_contract.json in the page text. */}
      <details className="tech-details">
        <summary>技术细节</summary>
        <h2>数据契约与失败关闭</h2>
        <p>
          契约见 <code>data/model_quality_contract.json</code>（版本 {model.version}）：模型版本、
          四轨道边界、两个样本定义、95% 区间方法、校准、晋升门槛、半全场研究附录、阻断清单。
          接口层状态：{model.stateMachine.apiStates.join(" / ")}；页面层状态：无选中 /
          身份不匹配。接口失败显示 SOURCE_UNAVAILABLE（附 reason_code），绝不伪装成已确认的
          DATA_NOT_READY。更新时间只取官方值，三项拆分，
          {model.productionFields.fieldsAllNull ? "当前均为 null，页面显示“无数据”" : "当前有官方值"}。
          清单有效期 {model.productionFields.listValidityHours} 小时（业务规则，未经历史验证
          的最优阈值）；超期任一侧 → STALE_LIST；官方时间缺失 → UNCONFIRMED，不发布。
          逾期时{model.productionFields.whenStale.historyViewable ? "历史可查看" : "历史不可查看"}、
          {model.productionFields.whenStale.predictionsRefused ? "预测拒绝" : "预测不拒绝"}、
          {model.productionFields.whenStale.publishingBarred ? "发布禁止" : "发布不禁止"}。
        </p>
        {/* UI fix 2026-12-03 (round 5, issue 3): the blocker id + full
            note list used to sit under the summary table on the first
            screen; it now lives here, in the technical details. The
            summary table above shows each blocker's short name + status. */}
        <p>
          阻断清单：{model.blockers.map((b) => `${b.id}：${b.note}`).join("；")}。
        </p>
      </details>

      <p>
        <Link href="/">返回首页</Link>
      </p>
    </main>
  );
}
