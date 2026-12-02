// Step 5 — ParlayBuilder (r2 §2.2, B1; template v2 改动 7 第 4–5 条).
// Rewritten from the base shell: Chinese, 体彩串关口径 (胜平负 + 让球
// 混合), payout from frozen 体彩 odds. The calculation kernel lives in
// lib/parlay-calculator.ts and is independently verified (TS + Python
// reference on shared vectors); this file is only the interactive shell:
// fixture list, leg selection, slip display. It never computes a number
// itself beyond calling evaluateParlay.
//
// Rules visible in the UI:
// - One leg per match (two legs on the same match are never multiplied
//   as independent events); at most 8 legs.
// - Legs show their calibrated probability (校准概率 p_cal), 体彩赔率
//   and steady-pick tier (A/B/C/未定档). A leg without a frozen
//   probability or odd shows "无数据" and cannot be evaluated — WDL
//   probabilities are never substituted for handicap (B2).
// - The combined number is labelled "模型估计命中概率", never a verified
//   hit rate. A slip is "主推" only when every leg EV > 0, the combined
//   EV clears the bar (+10% for 2 legs, > 0 for 3+), the combined
//   calibrated hit probability is ≥ 30%, and every leg is tier A.
// - The user's own slip is kept in localStorage (renamed key; the base
//   key and the ?add= deep-link are gone — Step 4 removed the links that
//   fed it). Only a calculator, never a recommendation.
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  evaluateParlay,
  legEV,
  type ParlayFixtureView,
  type ParlayLegInput,
} from "@/lib/parlay-calculator";
import { Kickoff } from "@/app/components/Kickoff";

const PARLAY_STORAGE_KEY = "football-web-parlay-legs-v1";
const MAX_LEGS = 8;

interface SelectedLeg {
  fixture: ParlayFixtureView;
  leg: ParlayLegInput;
}

function legKey(fixture: ParlayFixtureView, leg: ParlayLegInput): string {
  return `${fixture.slug}|${leg.play}|${leg.selection}`;
}

function tierLabel(tier: ParlayLegInput["tier"]): string {
  return tier === "UNRATED" ? "未定档" : `${tier} 档`;
}

export function ParlayBuilder({ fixtures }: { fixtures: ParlayFixtureView[] }) {
  const [leagueFilter, setLeagueFilter] = useState<string>("all");
  const [legs, setLegs] = useState<SelectedLeg[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const legByKey = useMemo(() => {
    const map = new Map<string, SelectedLeg["leg"]>();
    const fixtureByKey = new Map<string, ParlayFixtureView>();
    for (const f of fixtures) {
      for (const leg of f.legs) {
        map.set(legKey(f, leg), leg);
        fixtureByKey.set(legKey(f, leg), f);
      }
    }
    return { map, fixtureByKey };
  }, [fixtures]);

  useEffect(() => {
    const restored: SelectedLeg[] = [];
    try {
      const raw = localStorage.getItem(PARLAY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        for (const key of parsed) {
          const leg = legByKey.map.get(key);
          const fixture = legByKey.fixtureByKey.get(key);
          if (leg && fixture && !restored.some((l) => l.fixture.slug === fixture.slug)) {
            restored.push({ fixture, leg });
          }
        }
      }
    } catch {
      /* ignore storage errors */
    }
    if (restored.length > 0) setLegs(restored.slice(0, MAX_LEGS));
    setHydrated(true);
  }, [legByKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        PARLAY_STORAGE_KEY,
        JSON.stringify(legs.map((l) => legKey(l.fixture, l.leg))),
      );
    } catch {
      /* ignore storage errors */
    }
  }, [legs, hydrated]);

  const leagues = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of fixtures) map.set(f.leagueName, f.leagueName);
    return Array.from(map.keys());
  }, [fixtures]);

  const visible = useMemo(
    () => (leagueFilter === "all" ? fixtures : fixtures.filter((f) => f.leagueName === leagueFilter)),
    [fixtures, leagueFilter],
  );

  function toggleLeg(fixture: ParlayFixtureView, leg: ParlayLegInput) {
    setLegs((prev) => {
      const existing = prev.find((l) => l.fixture.slug === fixture.slug);
      if (existing && existing.leg.selection === leg.selection && existing.leg.play === leg.play) {
        return prev.filter((l) => l.fixture.slug !== fixture.slug);
      }
      const next: SelectedLeg = { fixture, leg };
      if (existing) {
        return prev.map((l) => (l.fixture.slug === fixture.slug ? next : l));
      }
      if (prev.length >= MAX_LEGS) return prev;
      return [...prev, next];
    });
  }

  const evaluation = useMemo(
    () => evaluateParlay(legs.map((l) => l.leg)),
    [legs],
  );

  return (
    <div>
      <div className="scenario-tabs" role="tablist" aria-label="按联赛筛选">
        <button
          type="button"
          role="tab"
          aria-selected={leagueFilter === "all"}
          onClick={() => setLeagueFilter("all")}
          style={leagueFilter === "all" ? { color: "var(--accent)", boxShadow: "inset 0 -2px 0 var(--accent)" } : undefined}
        >
          全部联赛（{fixtures.length}）
        </button>
        {leagues.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={leagueFilter === name}
            onClick={() => setLeagueFilter(name)}
            style={leagueFilter === name ? { color: "var(--accent)", boxShadow: "inset 0 -2px 0 var(--accent)" } : undefined}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="parlay-grid">
        <section>
          <span className="eyebrow plain" style={{ display: "block", marginBottom: 12 }}>
            01 · 每场比赛最多选 1 腿，最多选 {MAX_LEGS} 腿
          </span>
          <div className="parlay-list">
            {visible.map((f) => {
              const activeLeg = legs.find((l) => l.fixture.slug === f.slug)?.leg;
              return (
                <div key={f.slug} className="parlay-row">
                  <div className="parlay-row-head">
                    <Link href={`/match/${encodeURIComponent(f.slug)}/`} className="parlay-row-title">
                      {f.matchLabel}
                    </Link>
                    <span className="parlay-row-meta">
                      {f.leagueName} · 体彩编号 {f.sportteryNumber} · 开球{" "}
                      <Kickoff iso={f.kickoffTime} style="time" />
                    </span>
                  </div>
                  <div className="parlay-picks">
                    {f.legs.map((leg) => {
                      const selected = activeLeg?.play === leg.play && activeLeg?.selection === leg.selection;
                      const noData = leg.pCal === null || leg.odds === null;
                      return (
                        <button
                          key={`${leg.play}-${leg.selection}`}
                          type="button"
                          onClick={() => toggleLeg(f, leg)}
                          className={`parlay-pick-btn tnum${selected ? " is-selected" : ""}`}
                          aria-label={`${leg.selection}，校准概率${leg.pCal === null ? "无数据" : `${(leg.pCal * 100).toFixed(1)}%`}，${tierLabel(leg.tier)}`}
                        >
                          <span>{leg.selection}</span>
                          <b>{noData ? "无数据" : `${(leg.pCal as number * 100).toFixed(0)}%`}</b>
                          <span>{tierLabel(leg.tier)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="parlay-slip">
          <div className="parlay-slip-head">
            <span className="eyebrow plain">02 · 串关核算（{legs.length}/{MAX_LEGS} 腿）</span>
            {legs.length > 0 && (
              <button
                type="button"
                onClick={() => setLegs([])}
                className="parlay-clear-btn"
              >
                全部清除
              </button>
            )}
          </div>

          {legs.length === 0 ? (
            <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 14, marginBottom: 0 }}>
              在左侧选 2 腿或更多，算出联合校准命中率（模型估计命中概率）、体彩赔付与期望值。主推串只认 A 档腿，且每腿期望须大于 0。
            </p>
          ) : (
            <>
              <div className="parlay-legs">
                {legs.map(({ fixture, leg }) => {
                  const ev = legEV(leg.pCal, leg.odds);
                  return (
                    <div key={legKey(fixture, leg)} className="parlay-leg">
                      <span>
                        <b className="parlay-leg-label">{leg.selection}</b>
                        <span className="parlay-leg-match">
                          {fixture.matchLabel} · 体彩编号 {fixture.sportteryNumber} · {tierLabel(leg.tier)}
                        </span>
                      </span>
                      <span className="mono tnum" style={{ fontWeight: 600, fontSize: 13 }}>
                        {leg.pCal === null ? "无数据" : `${(leg.pCal * 100).toFixed(1)}%`}
                        {leg.odds !== null && ` · ${leg.odds.toFixed(2)}`}
                        {ev !== null && ` · 期望 ${(ev * 100).toFixed(1)}%`}
                      </span>
                    </div>
                  );
                })}
              </div>

              {evaluation.status === "NOT_CALCULABLE" ? (
                <div style={{ marginTop: 14, fontSize: 13.5, color: "var(--ink-soft)" }}>
                  <p style={{ margin: 0 }}>无法计算这张串关：</p>
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                    {evaluation.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  <div className="parlay-summary">
                    <div className="parlay-kpi">
                      <span className="parlay-kpi-label">模型估计命中概率</span>
                      <strong className="parlay-kpi-big tnum">{(evaluation.combinedProb * 100).toFixed(1)}%</strong>
                    </div>
                    <div className="parlay-kpi">
                      <span className="parlay-kpi-label">体彩串关赔率</span>
                      <strong className="parlay-kpi-val tnum">{evaluation.combinedOdds.toFixed(2)}</strong>
                    </div>
                    <div className="parlay-kpi">
                      <span className="parlay-kpi-label">串关期望值</span>
                      <strong className="parlay-kpi-val tnum">
                        {evaluation.ev >= 0 ? "+" : ""}{(evaluation.ev * 100).toFixed(1)}%
                      </strong>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--ink-soft)", paddingTop: 4, borderTop: "1px solid var(--rule)" }}>
                      {evaluation.verdict === "MAIN" ? "符合主推串条件。" : "不作主推。"}
                      {evaluation.discountedPairs > 0 && (
                        <> 联合命中概率已按同类错误折扣 ×{evaluation.discountFactor.toFixed(4)}。</>
                      )}
                    </div>
                    <ul style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "8px 0 0", paddingLeft: 18 }}>
                      {evaluation.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </>
          )}

          <p className="foot-src" style={{ marginTop: 16 }}>
            只作计算器，不直接给推荐。模型估计命中概率是模型估计值，未经验证；期望值为正不保证赢球。腿越多，不确定性放大越快——三腿各 70% 也只有约 34% 联合命中。
          </p>
        </aside>
      </div>
    </div>
  );
}
