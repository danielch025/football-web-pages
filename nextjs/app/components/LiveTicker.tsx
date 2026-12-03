// Phone UX 2026-12-03 (audit P2): the auto-scrolling marquee is gone.
// It concatenated probabilities without separators ("85114"), cut items
// mid-scroll, and its "暂停" button read as a stray label. The strip is
// now static and swipeable: one line per match, formatted
// "03:30 利物浦 v 桑德兰 · 主胜 85% / 平局 11% / 客 4%". Server component
// (no client state, no animation, no duplication). Probabilities come
// from the frozen contract (Fixture.probabilities, WDL pure-model track
// M0) — never recomputed. Fixtures without frozen probabilities show
// "无数据" in place of the three percentages.
import Link from "next/link";
import type { Fixture } from "@/lib/fixtures";
import { Kickoff } from "./Kickoff";

export function LiveTicker({ fixtures }: { fixtures: Fixture[] }) {
  // Empty list renders nothing: the strip only shows on-sale fixtures.
  if (fixtures.length === 0) return null;

  return (
    <div className="ticker-strip" aria-label="在售赛程与冻结概率">
      <span className="ticker-strip-label">在售赛程</span>
      <div className="ticker-strip-list">
        {fixtures.map((fixture) => {
          const p = fixture.probabilities?.wdl.pure_model ?? null;
          return (
            <Link
              key={fixture.match_id}
              href={`/match/${encodeURIComponent(fixture.slug)}/`}
              className="ticker-strip-item"
            >
              <span className="ticker-strip-time">
                <Kickoff iso={fixture.kickoff_time} style="time" />
              </span>
              <strong>
                {fixture.home.name} v {fixture.away.name}
              </strong>
              {p ? (
                <span className="ticker-strip-probs">
                  {/* UI fix 2026-12-03 (round 4, issue 4): integer percents
                      (80%/15%/5%) unified to one decimal (80.0%/14.6%/5.4%)
                      like the detail pages. Display format only. */}
                  {/* UI fix 2026-12-03 (round 5, issue 2): "平" unified to
                      "平局" so the ticker matches the cards and the
                      detail pages (only the label changed; values are the
                      same frozen WDL percentages). */}
                  主胜 {(p.home * 100).toFixed(1)}% / 平局 {(p.draw * 100).toFixed(1)}% / 客{" "}
                  {(p.away * 100).toFixed(1)}%
                </span>
              ) : (
                <span className="ticker-strip-probs">无数据</span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
