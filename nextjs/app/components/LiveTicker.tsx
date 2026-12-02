"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Fixture } from "@/lib/fixtures";
import { Kickoff } from "./Kickoff";

// Step 1: probabilities come from the frozen contract (Fixture.probabilities,
// WDL pure-model track M0) — never recomputed. lib/model.matchProb is not
// imported here. Fixtures without frozen probabilities show "无数据" in
// place of the three percentages.
function TickerItems({ fixtures, duplicate = false }: { fixtures: Fixture[]; duplicate?: boolean }) {
  return (
    <div className="live-ticker-group" aria-hidden={duplicate || undefined}>
      {fixtures.map((fixture) => {
        const p = fixture.probabilities?.wdl.pure_model ?? null;
        return (
          <Link key={`${duplicate ? "copy-" : ""}${fixture.match_id}`} href={`/match/${encodeURIComponent(fixture.slug)}/`} className="live-ticker-item" tabIndex={duplicate ? -1 : undefined}>
            <span className="live-ticker-time"><Kickoff iso={fixture.kickoff_time} style="time" /></span>
            <strong>{fixture.home.name}</strong>
            <span className="live-ticker-versus">v</span>
            <strong>{fixture.away.name}</strong>
            {p ? (
              <>
                <span className="live-ticker-prob tnum">{Math.round(p.home * 100)}</span>
                <span className="live-ticker-prob is-draw tnum">{Math.round(p.draw * 100)}</span>
                <span className="live-ticker-prob is-away tnum">{Math.round(p.away * 100)}</span>
              </>
            ) : (
              <span className="live-ticker-prob tnum">无数据</span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function LiveTicker({ fixtures }: { fixtures: Fixture[] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const element = rootRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.01 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 空列表时不渲染：滚动条只展示在售赛程，没有比赛时不留空条。
  if (fixtures.length === 0) return null;

  return (
    <div ref={rootRef} className={`live-ticker${paused || !inView ? " is-paused" : ""}`} aria-label="在售赛程与冻结概率">
      <div className="live-ticker-state"><span aria-hidden />赛程滚动条</div>
      <div className="live-ticker-window">
        <div className="live-ticker-track">
          <TickerItems fixtures={fixtures} />
          <TickerItems fixtures={fixtures} duplicate />
        </div>
      </div>
      <button className="live-ticker-toggle" type="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
        {paused ? "继续" : "暂停"}
      </button>
    </div>
  );
}
