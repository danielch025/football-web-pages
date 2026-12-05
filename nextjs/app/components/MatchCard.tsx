import Link from "next/link";
import type { Fixture } from "@/lib/fixtures";
import { logoFor } from "@/lib/data";
import { Kickoff } from "./Kickoff";

// Step 1: probabilities come from the frozen contract (Fixture.probabilities,
// WDL pure-model track M0) — never recomputed. lib/model.matchProb is not
// imported here. When the frozen entry carries no probabilities, the card
// shows "暂无冻结概率" instead of a probability bar (no invented numbers).
export function MatchCard({ f }: { f: Fixture }) {
  const p = f.probabilities?.wdl.pure_model ?? null;
  // M4 P0 (M0-only): 仅模型概率场逐场标记；全轨场不加。只认冻结字段
  // market_implied 为 null（M0-only 的冻结层标记）；无冻结概率的场
  // （probabilities 为空）market_implied 为 undefined，不触发。
  const isModelOnly = f.probabilities?.wdl.market_implied === null;
  const homeLogo = logoFor(f.home.team_id);
  const awayLogo = logoFor(f.away.team_id);
  return (
    <Link href={`/match/${encodeURIComponent(f.slug)}/`} className="matchcard">
      <div className="mc-top mono">
        <span>{f.league.name} · 体彩 {f.sporttery_number}</span>
        <Kickoff iso={f.kickoff_time} />
      </div>
      <div className="mc-teams">
        <span className="mc-team">
          {homeLogo && /* eslint-disable-next-line @next/next/no-img-element */
            <img src={homeLogo} width={24} height={24} alt="" style={{ objectFit: "contain" }} />}
          {f.home.name}
        </span>
        <span className="mc-vs mono">vs</span>
        <span className="mc-team away">
          {f.away.name}
          {awayLogo && /* eslint-disable-next-line @next/next/no-img-element */
            <img src={awayLogo} width={24} height={24} alt="" style={{ objectFit: "contain" }} />}
        </span>
      </div>
      {isModelOnly && (
        <div className="mc-model-only">仅模型概率（无市场赔率，无法校准）</div>
      )}
      {p ? (
        <>
          <div className="probbar" style={{ height: 8 }} aria-hidden>
            <span className="h" style={{ width: `${(p.home * 100).toFixed(1)}%` }} />
            <span className="d" style={{ width: `${(p.draw * 100).toFixed(1)}%` }} />
            <span className="a" style={{ width: `${(p.away * 100).toFixed(1)}%` }} />
          </div>
          <div className="mc-odds mono tnum" aria-label="各结果冻结概率（纯模型）">
            {/* UI fix 2026-12-03 (round 4, issue 4): card probabilities
                were integers (80%/15%/5%) while detail pages show one
                decimal (80.0%/14.6%/5.4%). Unified to one decimal site-wide.
                Display format only — no value changes. */}
            {/* UI fix 2026-12-03 (round 5, issue 2): a non-breaking space
                before each value so the extracted text reads "主胜 80.0%"
                (was "主胜80.0%" — the <small> and <b> sit on separate lines
                visually, but the text had no space). The space lives inside
                the <b> (not the <small>): step3:180 asserts the source
                contains "<small>主胜</small>" exactly. Round 5, issue 7:
                the three values no longer carry inline colours (gold home
                win, red away win); all three inherit --ink from .mc-odds b,
                so no single outcome is visually promoted. */}
            <span><small>主胜</small><b>{"\u00A0"}{(p.home * 100).toFixed(1)}%</b></span>
            <span><small>平局</small><b>{"\u00A0"}{(p.draw * 100).toFixed(1)}%</b></span>
            <span><small>客胜</small><b>{"\u00A0"}{(p.away * 100).toFixed(1)}%</b></span>
          </div>
        </>
      ) : (
        <div className="mc-odds mono tnum">
          <span><small>暂无冻结概率（无数据）</small></span>
        </div>
      )}
    </Link>
  );
}
