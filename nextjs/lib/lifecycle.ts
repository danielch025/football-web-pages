// M10 比赛生命周期展示层（2026-12-05，M9 快路线派生文件只读层）。
// 状态唯一来源：nextjs/data/match_lifecycle.json（MATCH_LIFECYCLE_V1_1，
// 由 nextjs/scripts/generate-match-lifecycle.py 从 ESPN 终场结果文件 +
// M3 派生文件 settlement_history.json 派生，545 项核对全过）。
// 渲染层绝不用渲染时系统时间判定状态：UNPLAYED / FINISHED / SETTLED
// 全读该文件的 state 字段；开球后、终场比分入库前仍按待赛果确认展示。
// 本文件只读派生文件，不改生成逻辑、不碰冻结合同与账本。
import lifecycleJson from "../data/match_lifecycle.json";
import type { Fixture } from "./fixtures.ts";
import { getArchivedFixture } from "./archived-batches.ts";
import { getFrozenData } from "./contracts.ts";

export type LifecycleState = "UNPLAYED" | "FINISHED" | "SETTLED";

export const LIFECYCLE_STATE_ZH: Record<LifecycleState, string> = {
  UNPLAYED: "待赛果确认",
  FINISHED: "已完赛",
  SETTLED: "已结算",
};

export interface LifecycleSettlement {
  batchId: string;
  m0Direction: "home" | "draw" | "away";
  m0DirectionZh: string;
  m0Hit: boolean;
  scoreTop1Hit: boolean;
  scoreTop1Predicted: string;
}

export interface LifecycleEntry {
  matchId: string;
  sportteryNumber: string;
  home: string;
  away: string;
  league: string;
  kickoffBeijing: string;
  state: LifecycleState;
  stateZh: string;
  finalScore: string | null;
  finalWdl: "home" | "draw" | "away" | null;
  finalWdlZh: string | null;
  batches: string[];
  settlement: LifecycleSettlement | null;
}

function fail(msg: string): never {
  throw new Error(`match_lifecycle.json rejected: ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function reqString(obj: Record<string, unknown>, key: string, where: string): string {
  const v = obj[key];
  if (typeof v !== "string" || v === "") fail(`${where}.${key} must be a non-empty string`);
  return v as string;
}

function optString(obj: Record<string, unknown>, key: string, where: string): string | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") fail(`${where}.${key} must be a string or null`);
  return v;
}

/** Fail-closed structural validation of the derived file (build fails
 *  rather than rendering a wrong lifecycle state). The M9 verify script
 *  (verify-match-lifecycle.py, 545 checks) is the deep check; this is
 *  the render layer's own gate on the fields it actually displays. */
function parseLifecycle(): Map<string, LifecycleEntry> {
  const raw: unknown = lifecycleJson;
  if (!isRecord(raw)) fail("top level must be an object");
  if (raw.version !== "MATCH_LIFECYCLE_V1_1") {
    fail(`version must be MATCH_LIFECYCLE_V1_1 (got ${JSON.stringify(raw.version)})`);
  }
  const rows = raw.matches;
  if (!Array.isArray(rows)) fail("matches must be an array");
  const map = new Map<string, LifecycleEntry>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const where = `matches[${i}]`;
    if (!isRecord(r)) fail(`${where} must be an object`);
    const state = reqString(r, "state", where);
    if (state !== "UNPLAYED" && state !== "FINISHED" && state !== "SETTLED") {
      fail(`${where}.state must be UNPLAYED/FINISHED/SETTLED (got ${state})`);
    }
    const stateZh = reqString(r, "state_zh", where);
    if (stateZh !== LIFECYCLE_STATE_ZH[state as LifecycleState]) {
      fail(`${where}.state_zh must be ${LIFECYCLE_STATE_ZH[state as LifecycleState]} for state ${state}`);
    }
    const kickoff = reqString(r, "kickoff_beijing", where);
    if (Number.isNaN(new Date(kickoff).getTime())) fail(`${where}.kickoff_beijing must be valid ISO time`);
    const finalScore = optString(r, "final_score", where);
    const finalWdlRaw = optString(r, "final_wdl", where);
    if (finalWdlRaw !== null && finalWdlRaw !== "home" && finalWdlRaw !== "draw" && finalWdlRaw !== "away") {
      fail(`${where}.final_wdl must be home/draw/away or null`);
    }
    const finalWdlZh = optString(r, "final_wdl_zh", where);
    if (state === "UNPLAYED") {
      if (finalScore !== null || finalWdlRaw !== null) {
        fail(`${where} is UNPLAYED but carries a final score`);
      }
    } else {
      if (finalScore === null || !/^\d+-\d+$/.test(finalScore)) {
        fail(`${where} is ${state} but final_score is missing or malformed`);
      }
      if (finalWdlRaw === null || finalWdlZh === null) {
        fail(`${where} is ${state} but final_wdl/final_wdl_zh is missing`);
      }
    }
    let settlement: LifecycleSettlement | null = null;
    const sRaw = r.settlement;
    if (state === "SETTLED") {
      if (!isRecord(sRaw)) fail(`${where}.settlement is required when SETTLED`);
      const m0Dir = reqString(sRaw, "m0_direction", `${where}.settlement`);
      if (m0Dir !== "home" && m0Dir !== "draw" && m0Dir !== "away") {
        fail(`${where}.settlement.m0_direction must be home/draw/away`);
      }
      if (typeof sRaw.m0_hit !== "boolean") fail(`${where}.settlement.m0_hit must be a boolean`);
      if (typeof sRaw.score_top1_hit !== "boolean") {
        fail(`${where}.settlement.score_top1_hit must be a boolean`);
      }
      settlement = {
        batchId: reqString(sRaw, "batch_id", `${where}.settlement`),
        m0Direction: m0Dir,
        m0DirectionZh: reqString(sRaw, "m0_direction_zh", `${where}.settlement`),
        m0Hit: sRaw.m0_hit,
        scoreTop1Hit: sRaw.score_top1_hit,
        scoreTop1Predicted: reqString(sRaw, "score_top1_predicted", `${where}.settlement`),
      };
    } else if (sRaw !== null && sRaw !== undefined) {
      fail(`${where} is ${state} but carries a settlement block`);
    }
    const batchesRaw = r.batches;
    if (!Array.isArray(batchesRaw) || batchesRaw.length === 0 || batchesRaw.some((b) => typeof b !== "string")) {
      fail(`${where}.batches must be a non-empty string array`);
    }
    const matchId = reqString(r, "match_id", where);
    if (map.has(matchId)) fail(`duplicate match_id ${matchId}`);
    map.set(matchId, {
      matchId,
      sportteryNumber: reqString(r, "sporttery_number", where),
      home: reqString(r, "home", where),
      away: reqString(r, "away", where),
      league: reqString(r, "league", where),
      kickoffBeijing: kickoff,
      state: state as LifecycleState,
      stateZh,
      finalScore,
      finalWdl: finalWdlRaw as LifecycleEntry["finalWdl"],
      finalWdlZh,
      batches: batchesRaw as string[],
      settlement,
    });
  }
  return map;
}

let lifecycleCache: Map<string, LifecycleEntry> | null = null;

export function getLifecycleMap(): Map<string, LifecycleEntry> {
  if (!lifecycleCache) lifecycleCache = parseLifecycle();
  return lifecycleCache;
}

/** Lifecycle entry for one frozen fixture, or null when the derived
 *  file does not cover it (unknown = treated as UNPLAYED by callers,
 *  i.e. the pre-M10 behaviour — a match never disappears for lack of
 *  a lifecycle row). */
export function lifecycleFor(matchId: string): LifecycleEntry | null {
  return getLifecycleMap().get(matchId) ?? null;
}

export function isFinishedEntry(e: LifecycleEntry | null): boolean {
  return e !== null && (e.state === "FINISHED" || e.state === "SETTLED");
}

/**
 * Split one batch's frozen fixtures by lifecycle state.
 * unplayed keeps the caller's order (matchday grouping sorts it later);
 * finished is kickoff-descending (the "已完赛 / 已结算" section order),
 * ties broken by sporttery number for stability. State comes only from
 * match_lifecycle.json — never from the render-time clock.
 */
export function splitByLifecycle(fixtures: Fixture[]): {
  unplayed: Fixture[];
  finished: Fixture[];
  finishedOnly: Fixture[];
  settled: Fixture[];
} {
  const unplayed: Fixture[] = [];
  const finishedOnly: Fixture[] = [];
  const settled: Fixture[] = [];
  for (const f of fixtures) {
    const e = lifecycleFor(f.match_id);
    if (e === null || e.state === "UNPLAYED") {
      unplayed.push(f);
    } else if (e.state === "FINISHED") {
      finishedOnly.push(f);
    } else {
      settled.push(f);
    }
  }
  const byKickoffDesc = (a: Fixture, b: Fixture): number => {
    const ka = lifecycleFor(a.match_id)?.kickoffBeijing ?? a.kickoff_time;
    const kb = lifecycleFor(b.match_id)?.kickoffBeijing ?? b.kickoff_time;
    if (ka !== kb) return ka < kb ? 1 : -1;
    return a.sporttery_number < b.sporttery_number
      ? -1
      : a.sporttery_number > b.sporttery_number
        ? 1
        : 0;
  };
  finishedOnly.sort(byKickoffDesc);
  settled.sort(byKickoffDesc);
  const finished = [...finishedOnly, ...settled].sort(byKickoffDesc);
  return { unplayed, finished, finishedOnly, settled };
}

/**
 * M10 修复（2026-12-05）：按派生文件全量行枚举比赛。首页 / 列表页的
 * 枚举源从当期批次改成 match_lifecycle.json 全量行（当前 46 行）：
 * 待赛果确认场 = 派生文件全部 UNPLAYED 行（当期批次优先、归档冻结
 * 文件兜底，按开球时间升序；当期批次相对顺序与修复前首页在售区
 * 顺序一致）；完赛 / 结算场的 Fixture 取其结算批次的归档
 * 冻结文件（当期批次兜底）；同一 match_id 只出现一次，已结算态优先
 * 于待赛果确认态（结算态是终态，不得回退）。任一派生行找不到
 * Fixture 即构建失败，不静默漏行。没有生命周期行的当期场次仍按
 * 未开赛处理（旧行为——场次永不因缺行而消失）。完赛 / 结算按开球
 * 时间倒序（与 splitByLifecycle 同规则）。
 * 2026-12-06 修正：M10 修复版的 unplayed 只遍历当期批次，派生文件
 * 里已滚出当期批次的 UNPLAYED 行（12-06 为 14 场已开球场）只走
 * fail-closed 校验、不进渲染集，致首页与列表页双双丢场；本轮改
 * 为枚举全部 UNPLAYED 行。
 */
export function splitLifecycleFixtures(): {
  unplayed: Fixture[];
  finished: Fixture[];
  finishedOnly: Fixture[];
  settled: Fixture[];
} {
  const { fixtures } = getFrozenData();
  const currentById = new Map(fixtures.map((f) => [f.match_id, f]));
  const map = getLifecycleMap();
  // Unplayed: every UNPLAYED lifecycle row, not just the current batch.
  // Current-batch fixtures first (their relative order is identical to
  // the pre-fix homepage), then UNPLAYED rows that have rolled out of
  // the current batch, fixture from the archived frozen file. A row's
  // fixture must come from somewhere, or the build fails instead of
  // silently dropping a row. Merged list is kickoff-ascending, so the
  // ticker stays chronological (both sources are kickoff-ordered, so
  // the current batch's relative order is preserved).
  const unplayed: Fixture[] = [];
  const seenUnplayed = new Set<string>();
  for (const f of fixtures) {
    const e = map.get(f.match_id);
    if (e === undefined || e.state === "UNPLAYED") {
      unplayed.push(f);
      seenUnplayed.add(f.match_id);
    }
  }
  for (const e of map.values()) {
    if (e.state !== "UNPLAYED") continue;
    if (seenUnplayed.has(e.matchId)) continue;
    const fixture = getArchivedFixture(e.matchId)?.fixture;
    if (!fixture) {
      throw new Error(
        `splitLifecycleFixtures: UNPLAYED lifecycle row ${e.matchId} has no fixture in the current batch or archived batches`,
      );
    }
    unplayed.push(fixture);
    seenUnplayed.add(e.matchId);
  }
  const byKickoffAsc = (a: Fixture, b: Fixture): number => {
    const ka = lifecycleFor(a.match_id)?.kickoffBeijing ?? a.kickoff_time;
    const kb = lifecycleFor(b.match_id)?.kickoffBeijing ?? b.kickoff_time;
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.sporttery_number < b.sporttery_number
      ? -1
      : a.sporttery_number > b.sporttery_number
        ? 1
        : 0;
  };
  unplayed.sort(byKickoffAsc);
  // Finished / settled: every lifecycle row in that state, fixture from
  // its settlement batch's archived file first, current batch as fallback.
  const finishedOnly: Fixture[] = [];
  const settled: Fixture[] = [];
  for (const e of map.values()) {
    if (e.state === "UNPLAYED") continue;
    const fixture =
      getArchivedFixture(e.matchId)?.fixture ?? currentById.get(e.matchId);
    if (!fixture) {
      throw new Error(
        `splitLifecycleFixtures: lifecycle row ${e.matchId} (${e.state}) has no fixture in the current batch or archived batches`,
      );
    }
    if (e.state === "FINISHED") finishedOnly.push(fixture);
    else settled.push(fixture);
  }
  const byKickoffDesc = (a: Fixture, b: Fixture): number => {
    const ka = lifecycleFor(a.match_id)?.kickoffBeijing ?? a.kickoff_time;
    const kb = lifecycleFor(b.match_id)?.kickoffBeijing ?? b.kickoff_time;
    if (ka !== kb) return ka < kb ? 1 : -1;
    return a.sporttery_number < b.sporttery_number
      ? -1
      : a.sporttery_number > b.sporttery_number
        ? 1
        : 0;
  };
  finishedOnly.sort(byKickoffDesc);
  settled.sort(byKickoffDesc);
  const finished = [...finishedOnly, ...settled].sort(byKickoffDesc);
  return { unplayed, finished, finishedOnly, settled };
}

/**
 * History-page link for a finished match: the formal-settlement batch
 * section on /history/ carries id={batchId} (M10 修复轮加的锚点）， so
 * the link lands on that batch's rows. Batch ids are URL-safe
 * (pred-2026-12-02), no encoding needed.
 */
export function historyHref(e: LifecycleEntry): string {
  const batch = e.settlement?.batchId ?? e.batches[0];
  return `/history/#${batch}`;
}
