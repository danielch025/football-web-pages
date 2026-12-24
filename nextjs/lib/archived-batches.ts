// M10 修复（2026-12-05）：旧批次冻结文件的只读取数层。
// 已结算单场页的赛前预测内容来自其结算批次的冻结 status.json 原样
// 拷贝（nextjs/data/archived_batches/，内容与 daily-refresh/archive/
// 的冻结文件逐字节一致，SHA-256 见下表）。构建时逐项校验：文件缺失、
// SHA 不符、日期/场次数不符、条目解析失败，任一即构建失败，绝不静默
// 降级、绝不回退到“无赛前预测”的空页。本模块只读，不改冻结数据、
// 不碰结算账本、不碰 V1_1 派生文件与 M11 重生成流程。
// Server-only：用 node:fs / node:crypto，只在服务端组件与路由代码里
// 引用，绝不进客户端组件。
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateMatchId } from "./contracts.ts";
import type { Fixture } from "./fixtures.ts";
import { statusEntryToFixture } from "./fixtures.ts";

/** 归档批次的赛前预测（冻结条目解析出的 Fixture）+ 来源批次。 */
export interface ArchivedFixture {
  fixture: Fixture;
  batchId: string;
  batchDate: string;
}

interface ArchivedBatchSpec {
  batchId: string;
  file: string;
  date: string;
  matches: number;
  sha256: string;
}

// 冻结文件 SHA（daily-refresh/archive/ 原件实测值；拷入时逐字节核对）：
//   pred-2026-12-02: 9 场，a5bb1a97c9779de284f61c3f7bfd7c5b25b20a1f9b59724f2ec48aae3190bcc6
//   pred-2026-12-03: 8 场，3d0b62dc1c3ef28b68363ba9e9208ca9fcb39595e6ed20abcf4fc6cce23efb0b
//   pred-2026-12-05: 29 场，3cab1f15cdce405260933b6ca05cc44d67b6ec7645cc7f7e8b82056e9c0528ef
//   pred-2026-12-08: 6 场，e488163f4274b4b6680f9727bae7e33eda3eef1d0a1c578ae027bb51ea9bf38d
//   pred-2026-12-10: 2 场，1ade9e31c8f6fac188b10a3f5a507d46fea8556b9fcddce11e5c32f40b7ac171
//   pred-2026-12-11: 19 场，1045521190778f2eb94853123d0d322153bf4d47c30353bbb2a9603664c12924
//   pred-2026-12-12: 10 场，255e8fe43fb5ab9bfb438ad7a9ef13b022f095fb4b72c4a469f4542cbad6ad46
//   pred-2026-12-15: 3 场，4ffca240bb0d4fc3300048c3cc4adba15bf706bec8f98fa3db52f070d7993ef3
//   pred-2026-12-17: 1 场，5eb19ab49c521db86d4743a8e54dedb8e5bad5ab642e448a56082fe37c724316
// 新批次结算后须由 M11 流程（或后续归档轮）追加新行并更新本表，
// 不得事后改数；旧行永不改动。
// 2026-12-06 追加 pred-2026-12-05 的原因：该批 29 场中有 14 场已开球、
// 不再进入当日新批；M10 修复的 splitLifecycleFixtures 要求派生文件每行
// UNPLAYED 都有赛前预测来源，上一批滚动出当期后须先归档、构建才能过。
// 不归档则次日首批构建必败（2026-12-06 11:45 首跑已验证）。
// 2026-12-09 追加 pred-2026-12-08 的原因：该批 6 场中有 3 场已开球、
// 不再进入当日新批；其中阿斯顿维拉 vs 巴黎圣日尔曼（ENG1:2026-27:
// T026:T091）是 12-08 首预测、不在任何已归档批次里，派生文件 UNPLAYED
// 行无赛前预测来源致 2026-12-09 11:45 首跑构建失败；归档后重跑。
// 本批 6 个 match_id 与已归档 12-02/12-03/12-05 无重叠，无重复行风险。
// 2026-12-11 追加 pred-2026-12-10 的原因：该批 2 场中有 1 场（马赛 vs 维戈
// 塞尔塔，FRA1:2026-27:T089:T060，欧罗巴联赛）于 12-11 01:45 开球、不再进
// 入当日新批；ESPN 结果尚未映射，派生文件 UNPLAYED 行无赛前预测来源致
// 2026-12-11 11:45 首跑构建失败；归档后重跑。本批 2 个 match_id 与已归档
// 12-02/12-03/12-05/12-08 无重叠，无重复行风险。未选 pred-2026-12-09：
// 其 5 个 match_id 中有 3 个已在归档批次里，归档会触发重复 match_id 报错。
// 2026-12-12 追加 pred-2026-12-11 的原因：该批 19 场已于 12-11 生成并
// 暂存、M11 派生文件已纳入（73 行），但批次本身未推送（等审批卡）；
// 今日 pred-2026-12-12 顶掉它成为当期批次后，这 19 场 UNPLAYED 行的
// 赛前预测只存在于 pred-2026-12-11 冻结文件，2026-12-12 11:45 首跑
// 构建在 /matches 预渲染失败（首个缺口 GER1:2026-27:T013:T011 汉堡 vs
// 沙尔克04）；归档后重跑。本批 19 个 match_id 与已归档 12-02/12-03/
// 12-05/12-08/12-10 及当期 pred-2026-12-12 均无重叠，无重复行风险。
// 2026-12-14 追加 pred-2026-12-12 的原因：该批 10 场中 7 场（周日008
// 阿森纳 vs 伯恩茅斯 ENG1:2026-27:T025:T024、周日009 桑德兰 vs 诺丁汉
// 森林、周日011 美因茨 vs 弗赖堡、周日016 霍芬海姆 vs 拜仁慕尼黑、
// 周日018 水晶宫 vs 曼彻斯特联、周日019 那不勒斯 vs AC米兰、周日020
// 里昂 vs 马赛）已于 12-13 晚至 12-14 凌晨开球、不再进入当日新批
// pred-2026-12-14（本批仅承接其余 3 场）；派生文件 83 行仍留这 7 行为
// UNPLAYED，其赛前预测只存在于 pred-2026-12-12 冻结文件（pred-2026-12-13
// 虽承接全部 10 场，但该批未推送、已被今日批次顶掉），2026-12-14
// 11:45 首跑构建在 /matches 预渲染失败（首个缺口周日008）；归档后重跑。
// 本批 10 个 match_id 与已归档 12-02/12-03/12-05/12-08/12-10/12-11 均无
// 重叠，无重复行风险（与当期 pred-2026-12-14 重叠 3 场为承接场，归档
// 与当期重叠不触发重复检查，12-09 归档 pred-2026-12-08 已验证）。
// 2026-12-17 追加 pred-2026-12-15 的原因：该批 3 场（周三004 水晶宫
// vs 桑德兰 ENG1:2026-27:T032:T045、周三005 利物浦 vs 伯恩茅斯、
// 周三006 那不勒斯 vs 佛罗伦萨）已于 12-17 凌晨开球、不再进入当日
// 新批 pred-2026-12-17（本批仅预测周四008 阿贾克斯 vs 赫塔费 1 场）；
// 派生文件 86 行仍留这 3 行为 UNPLAYED，其赛前预测只存在于
// pred-2026-12-15 冻结文件（pred-2026-12-16 为 NO_NEW_MATCHES 未
// 推送，线上当期仍为 pred-2026-12-15），2026-12-17 11:45 首跑构建
// 失败（首个缺口周三004）；归档后重跑。本批 3 个 match_id 与已归档
// 12-02/12-03/12-05/12-08/12-10/12-11/12-12 及当期 pred-2026-12-17
// 均无重叠，无重复行风险。
// 2026-12-18 追加 pred-2026-12-17 的原因：该批仅预测 1 场（周四008
// 阿贾克斯 vs 赫塔费 NED1:2026-27:T122:T056），已于 12-18 04:00 开球、
// 不再进入当日新批 pred-2026-12-18（承接 0 场）；派生文件 87 行仍留
// 该行为 UNPLAYED，其赛前预测只存在于 pred-2026-12-17 冻结文件，
// 2026-12-18 恢复首跑构建在 / 预渲染失败（缺口即该行）；归档后重跑。
// 本批 1 个 match_id 与已归档 12-02/12-03/12-05/12-08/12-10/12-11/
// 12-12/12-15 及当期 pred-2026-12-18 均无重叠，无重复行风险。
// 2026-12-19 自动归档 pred-2026-12-18：21 场中已开球场次滚出当期批次，派生文件 UNPLAYED 行须有赛前预测来源（archive_rolled_batches.py）。
// 2026-12-21 自动归档 pred-2026-12-19：25 场中已开球场次滚出当期批次，派生文件 UNPLAYED 行须有赛前预测来源（archive_rolled_batches.py）。
// 2026-12-23 自动归档 pred-2026-12-22：1 场中已开球场次滚出当期批次，派生文件 UNPLAYED 行须有赛前预测来源（archive_rolled_batches.py）。
const ARCHIVED_BATCHES: readonly ArchivedBatchSpec[] = [
  {
    batchId: "pred-2026-12-02",
    file: "pred-2026-12-02.json",
    date: "2026-12-02",
    matches: 9,
    sha256:
      "a5bb1a97c9779de284f61c3f7bfd7c5b25b20a1f9b59724f2ec48aae3190bcc6",
  },
  {
    batchId: "pred-2026-12-03",
    file: "pred-2026-12-03.json",
    date: "2026-12-03",
    matches: 8,
    sha256:
      "3d0b62dc1c3ef28b68363ba9e9208ca9fcb39595e6ed20abcf4fc6cce23efb0b",
  },
  {
    batchId: "pred-2026-12-05",
    file: "pred-2026-12-05.json",
    date: "2026-12-05",
    matches: 29,
    sha256:
      "3cab1f15cdce405260933b6ca05cc44d67b6ec7645cc7f7e8b82056e9c0528ef",
  },
  {
    batchId: "pred-2026-12-08",
    file: "pred-2026-12-08.json",
    date: "2026-12-08",
    matches: 6,
    sha256:
      "e488163f4274b4b6680f9727bae7e33eda3eef1d0a1c578ae027bb51ea9bf38d",
  },
  {
    batchId: "pred-2026-12-10",
    file: "pred-2026-12-10.json",
    date: "2026-12-10",
    matches: 2,
    sha256:
      "1ade9e31c8f6fac188b10a3f5a507d46fea8556b9fcddce11e5c32f40b7ac171",
  },
  {
    batchId: "pred-2026-12-11",
    file: "pred-2026-12-11.json",
    date: "2026-12-11",
    matches: 19,
    sha256:
      "1045521190778f2eb94853123d0d322153bf4d47c30353bbb2a9603664c12924",
  },
  {
    batchId: "pred-2026-12-12",
    file: "pred-2026-12-12.json",
    date: "2026-12-12",
    matches: 10,
    sha256:
      "255e8fe43fb5ab9bfb438ad7a9ef13b022f095fb4b72c4a469f4542cbad6ad46",
  },
  {
    batchId: "pred-2026-12-15",
    file: "pred-2026-12-15.json",
    date: "2026-12-15",
    matches: 3,
    sha256:
      "4ffca240bb0d4fc3300048c3cc4adba15bf706bec8f98fa3db52f070d7993ef3",
  },
  {
    batchId: "pred-2026-12-17",
    file: "pred-2026-12-17.json",
    date: "2026-12-17",
    matches: 1,
    sha256:
      "5eb19ab49c521db86d4743a8e54dedb8e5bad5ab642e448a56082fe37c724316",
  },
  {
    batchId: "pred-2026-12-18",
    file: "pred-2026-12-18.json",
    date: "2026-12-18",
    matches: 21,
    sha256:
      "83d32fa817689d729117fc4bc1e4b93d606692de9de0c92067088d23eb9bd69a",
  },
  {
    batchId: "pred-2026-12-19",
    file: "pred-2026-12-19.json",
    date: "2026-12-19",
    matches: 25,
    sha256:
      "ab2c1b1b2729f790740b40a549ae91dcc8aa96d8909fa3d55609bf1ee9ad943d",
  },
  {
    batchId: "pred-2026-12-22",
    file: "pred-2026-12-22.json",
    date: "2026-12-22",
    matches: 1,
    sha256:
      "f0bbd6155f102b115349803c17a3d7c3abfbe3824b0f9a8b0c2001f7766ad8a6",
  },
];

function archivedDir(): string {
  const dir = path.join(process.cwd(), "data", "archived_batches");
  if (!existsSync(path.join(dir, ARCHIVED_BATCHES[0].file))) {
    throw new Error(
      `archived batches dir not found: expected data/archived_batches/${ARCHIVED_BATCHES[0].file} ` +
        `under the Next.js app (cwd=${process.cwd()})`,
    );
  }
  return dir;
}

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const rec = value as Record<string, unknown>;
    return `{${Object.keys(rec)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(rec[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

let cached: ArchivedFixture[] | null = null;

/**
 * 全量归档赛前预测（按批次、按文件内顺序）。任一文件校验失败即抛错。
 * 后续批次原样承接的冻结条目可与已归档条目完全相同：只保留最早
 * 来源一份；同 match_id 但条目内容不同仍是冲突，构建失败。
 */
export function getArchivedFixtures(): ArchivedFixture[] {
  if (cached) return cached;
  const dir = archivedDir();
  const out: ArchivedFixture[] = [];
  const seen = new Map<string, string>();
  for (const spec of ARCHIVED_BATCHES) {
    const filePath = path.join(dir, spec.file);
    let raw: Buffer;
    try {
      raw = readFileSync(filePath);
    } catch {
      throw new Error(
        `archived batch unreadable: ${spec.batchId} (${filePath}) — ` +
          `settled single-match pages cannot be generated without it`,
      );
    }
    const sum = sha256Hex(raw);
    if (sum !== spec.sha256) {
      throw new Error(
        `archived batch SHA mismatch: ${spec.batchId} sha256=${sum}, ` +
          `expected ${spec.sha256} — refusing to build on tampered archived data`,
      );
    }
    let json: unknown;
    try {
      json = JSON.parse(raw.toString("utf8"));
    } catch {
      throw new Error(`archived batch is not valid JSON: ${spec.batchId} (${filePath})`);
    }
    if (typeof json !== "object" || json === null || Array.isArray(json)) {
      throw new Error(`archived batch must be a JSON object: ${spec.batchId}`);
    }
    const rec = json as Record<string, unknown>;
    if (rec.date !== spec.date) {
      throw new Error(
        `archived batch date mismatch: ${spec.batchId} date=${JSON.stringify(rec.date)}, expected ${spec.date}`,
      );
    }
    if (rec.state !== "REAL_PREDICTION") {
      throw new Error(
        `archived batch state mismatch: ${spec.batchId} state=${JSON.stringify(rec.state)}, expected REAL_PREDICTION`,
      );
    }
    if (!Array.isArray(rec.matches) || rec.matches.length !== spec.matches) {
      throw new Error(
        `archived batch match count mismatch: ${spec.batchId} has ` +
          `${Array.isArray(rec.matches) ? rec.matches.length : "non-array"}, expected ${spec.matches}`,
      );
    }
    for (const entry of rec.matches as unknown[]) {
      const fixture = statusEntryToFixture(entry, validateMatchId);
      const canonical = canonicalJson(entry);
      const previous = seen.get(fixture.match_id);
      if (previous !== undefined) {
        if (previous !== canonical) {
          throw new Error(
            `archived batch conflicting duplicate match_id: ${fixture.match_id} ` +
              `appears with different frozen entries in archived batches`,
          );
        }
        continue;
      }
      seen.set(fixture.match_id, canonical);
      out.push({ fixture, batchId: spec.batchId, batchDate: spec.date });
    }
  }
  cached = out;
  return out;
}

/** 单场归档赛前预测（按 match_id），没有即 null（调用方决定 404）。 */
export function getArchivedFixture(matchId: string): ArchivedFixture | null {
  return getArchivedFixtures().find((a) => a.fixture.match_id === matchId) ?? null;
}
