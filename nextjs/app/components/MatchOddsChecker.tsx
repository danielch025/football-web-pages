// Step 4 — MatchOddsChecker reworked (r2 §2.2, B2; Step 4 P3).
// Base version was English, offered American/fractional formats, a
// Kelly-sizing readout and an "Add to parlay" link to /tools/parlay/
// (which does not exist in our site). This version:
//   - takes the five plays, each with its OWN frozen probabilities
//     (PlayMarket[] from lib/five-plays.ts); a win/draw/lose probability
//     is never reused for another play — the handicap play has no frozen
//     probability, so it has no options and cannot be checked;
//   - is Chinese throughout; decimal odds only (体彩口径);
//   - checks a user-entered 体彩赔率 against the model: fair odds =
//     1 / p_模型, plus implied probability, edge and expected value;
//   - drops Kelly sizing (a staking suggestion, not a check) and the
//     parlay link; it is a checker only, not a recommendation.
"use client";

import { useState } from "react";
import type { PlayMarket } from "@/lib/five-plays";
import { fairOdds, formatFairOdds, formatPct } from "@/lib/five-plays";

export function MatchOddsChecker({
  plays,
  fixtureLabel,
}: {
  plays: PlayMarket[];
  fixtureLabel: string;
}) {
  const [playId, setPlayId] = useState<string>(plays[0]?.id ?? "");
  const [selectedId, setSelectedId] = useState<string>("");
  const [bookOddsInput, setBookOddsInput] = useState<string>("");

  const play: PlayMarket | undefined =
    plays.find((p) => p.id === playId) ?? plays[0];
  if (!play) return null;
  const active = play.options.find((o) => o.id === selectedId) ?? play.options[0];

  const selectPlay = (id: string): void => {
    setPlayId(id);
    const next = plays.find((p) => p.id === id);
    setSelectedId(next?.options[0]?.id ?? "");
  };

  const fairDec = active ? fairOdds(active.prob) : null;
  const parsedBook = Number(bookOddsInput);
  const hasBook =
    bookOddsInput.trim() !== "" && Number.isFinite(parsedBook) && parsedBook > 1.01;

  const impliedProb = hasBook ? 1 / parsedBook : null;
  const edge = active && impliedProb != null ? active.prob - impliedProb : null;
  const ev = active && hasBook ? active.prob * parsedBook - 1 : null;

  return (
    <section className="panel" style={{ marginTop: 22 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span className="eyebrow plain">赔率检查器</span>
        <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>{fixtureLabel}</span>
      </div>

      <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "10px 0 14px" }}>
        公平赔率 = <span className="mono">1 ÷ 模型概率</span>（零抽水）。先选一种玩法、再选一个结果，
        然后输入体彩赔率，核对数学期望。五种玩法各用各自的冻结概率，胜平负概率不代替让球概率。
      </p>

      <div className="odds-markets" role="group" aria-label="五种玩法">
        {plays.map((p) => {
          const isSelected = p.id === play.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPlay(p.id)}
              className={`odds-market-btn${isSelected ? " is-selected" : ""}`}
              aria-pressed={isSelected}
            >
              <div
                className="mono"
                style={{
                  fontSize: 10.5,
                  color: "var(--muted)",
                  marginBottom: 4,
                  textTransform: "uppercase",
                  letterSpacing: ".04em",
                }}
              >
                {p.title}
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-soft)" }}>
                {p.noData ? "无数据" : `${p.options.length} 个结果`}
              </div>
            </button>
          );
        })}
      </div>

      <p style={{ fontSize: 13, color: "var(--ink-soft)", margin: "14px 0 0" }}>{play.note}</p>

      {play.noData || !active ? (
        <p style={{ fontSize: 13.5, margin: "12px 0 0" }}>
          该玩法暂无冻结概率（无数据），无法核对。
        </p>
      ) : (
        <>
          <div className="odds-markets" style={{ marginTop: 12 }}>
            {play.options.map((m) => {
              const isSelected = m.id === active.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className={`odds-market-btn${isSelected ? " is-selected" : ""}`}
                >
                  <div
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      color: "var(--muted)",
                      marginBottom: 4,
                      textTransform: "uppercase",
                      letterSpacing: ".04em",
                    }}
                  >
                    {m.label} · {m.source}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 6,
                    }}
                  >
                    <strong
                      className="mono tnum"
                      style={{
                        fontSize: 17,
                        /* UI fix 2026-12-03 (round 6, issue 2a): the selected
                           option's fair odds used to render in gold while
                           the other two stayed ink; all three now share the
                           same number colour, selection shown by the 2px
                           underline on the button only. */
                        color: "var(--ink)",
                      }}
                    >
                      {formatFairOdds(m.prob)}
                    </strong>
                    <span className="mono tnum" style={{ fontSize: 11.5, color: "var(--ink-soft)" }}>
                      {formatPct(m.prob)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop: "1px solid var(--rule)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 14,
              alignItems: "end",
            }}
          >
            <div>
              <label
                htmlFor="sporttery-odds-input"
                className="mono"
                style={{
                  display: "block",
                  fontSize: 10.5,
                  letterSpacing: ".05em",
                  color: "var(--muted)",
                  marginBottom: 6,
                }}
              >
                输入体彩赔率（十进制）——“{active.label}”
              </label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  id="sporttery-odds-input"
                  type="number"
                  step="0.01"
                  min="1.02"
                  placeholder={fairDec !== null ? `公平赔率：${fairDec.toFixed(2)}` : "公平赔率：—"}
                  value={bookOddsInput}
                  onChange={(e) => setBookOddsInput(e.target.value)}
                  className="parlay-input tnum"
                  style={{ width: 150 }}
                />
                {bookOddsInput && (
                  <button
                    type="button"
                    onClick={() => setBookOddsInput("")}
                    className="parlay-clear-btn"
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            {hasBook && impliedProb != null && edge != null && ev != null ? (
              <div className={`odds-ev-box${ev > 0 ? " is-pos" : ""}`}>
                <div>
                  <div className="mono" style={{ fontSize: 10, letterSpacing: ".05em", color: "var(--muted)" }}>
                    隐含概率 / 差值
                  </div>
                  <div
                    className="mono tnum"
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      color: edge >= 0 ? "var(--win)" : "var(--loss)",
                    }}
                  >
                    {formatPct(impliedProb)}（{edge >= 0 ? "+" : ""}
                    {(edge * 100).toFixed(1)}%）
                  </div>
                </div>
                <div>
                  <div className="mono" style={{ fontSize: 10, letterSpacing: ".05em", color: "var(--muted)" }}>
                    期望值
                  </div>
                  <div
                    className="mono tnum"
                    style={{
                      fontSize: 14,
                      fontWeight: 700,
                      color: ev > 0 ? "var(--win)" : "var(--loss)",
                    }}
                  >
                    {ev >= 0 ? "+" : ""}
                    {(ev * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                输入体彩十进制赔率（例如{" "}
                <b className="mono tnum" style={{ color: "var(--ink)" }}>
                  {fairDec !== null ? (fairDec * 1.05).toFixed(2) : "—"}
                </b>
                ），查看该赔率是否高于模型盈亏平衡价{" "}
                <b className="mono tnum" style={{ color: "var(--accent)" }}>
                  {fairDec !== null ? fairDec.toFixed(2) : "—"}
                </b>
                。
              </div>
            )}
          </div>
        </>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginTop: 14,
        }}
      >
        <p className="foot-src" style={{ margin: 0 }}>
          仅作数学核对。模型概率为估计值，存在不确定性；期望值为正不保证赢球。
          {play.researchOnly ? "半全场为研究模型，仅供参考，不是正式推荐。" : ""}
        </p>
      </div>
    </section>
  );
}
