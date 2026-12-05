// M10 比赛生命周期展示层（2026-12-05，M9 快路线派生文件只读层）。
// 状态唯一来源：nextjs/data/match_lifecycle.json（MATCH_LIFECYCLE_V1_1，
// 由 nextjs/scripts/generate-match-lifecycle.py 从 ESPN 终场结果文件 +
// M3 派生文件 settlement_history.json 派生，545 项核对全过）。
// 渲染层绝不用渲染时系统时间判定状态：UNPLAYED / FINISHED / SETTLED
// 全读该文件的 state 字段；开球后、终场比分入库前仍按待赛果确认展示。
// 本文件只读派生文件，不改生成逻辑、不碰冻结合同与账本。
import lifecycleJson from "../data/match_lifecycle.json";
import type { Fixture } from "./fixtures.ts";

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
 * History-page link for a finished match. M3 的历史页接线包尚未推送，
 * 线上历史页仍是旧版、无逐场行锚点——所以这里只链向真实存在的历史页
 * 本身（带批次参数，不编造锚点）；M3 推送后复核锚点再升级为逐行链接。
 */
export function historyHref(e: LifecycleEntry): string {
  const batch = e.settlement?.batchId ?? e.batches[0];
  return `/history/?batch=${encodeURIComponent(batch)}`;
}
