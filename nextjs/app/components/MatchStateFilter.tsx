// M10 比赛列表页状态筛选（2026-12-05）。
// 客户端小组件：仅切换三个已渲染分区（待赛果确认 / 已完赛 / 已结算）的显隐，
// 不取数、不改数。默认"全部"。JS 关闭时三个分区全部可见（内容不依赖筛选）。
"use client";

import { useState } from "react";
import type { ReactNode } from "react";

type Filter = "all" | "unplayed" | "finished" | "settled";

const FILTER_LABELS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "unplayed", label: "待赛果确认" },
  { id: "finished", label: "已完赛" },
  { id: "settled", label: "已结算" },
];

export function MatchStateFilter({
  counts,
  unplayed,
  finished,
  settled,
}: {
  counts: { unplayed: number; finished: number; settled: number };
  unplayed: ReactNode;
  finished: ReactNode;
  settled: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const countFor = (id: Filter): number =>
    id === "all"
      ? counts.unplayed + counts.finished + counts.settled
      : id === "unplayed"
        ? counts.unplayed
        : id === "finished"
          ? counts.finished
          : counts.settled;
  return (
    <div>
      <div className="match-filter" role="group" aria-label="按比赛状态筛选">
        {FILTER_LABELS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.label}（{countFor(f.id)} 场）
          </button>
        ))}
      </div>
      {(filter === "all" || filter === "unplayed") && <div>{unplayed}</div>}
      {(filter === "all" || filter === "finished") && (
        <div>
          {counts.finished === 0 && filter === "finished" ? (
            <p>当前没有已完赛未结算的场次。</p>
          ) : (
            finished
          )}
        </div>
      )}
      {(filter === "all" || filter === "settled") && (
        <div>
          {counts.settled === 0 && filter === "settled" ? (
            <p>当前没有已结算的场次。</p>
          ) : (
            settled
          )}
        </div>
      )}
    </div>
  );
}
