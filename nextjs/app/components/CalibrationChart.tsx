import type { CalibBin } from "@/lib/record";

// Reliability diagram: predicted probability (x) vs observed frequency (y), one dot
// per bin, dashed identity line = perfect calibration. Server-rendered static SVG.
// Series green #3da95c is palette-validated against the dark panel surface.
const W = 460, H = 400, PAD = { t: 26, r: 16, b: 48, l: 48 };
// UI fix 2026-12-03 (round 5, issue 5): top/bottom padding raised (18→26,
// 44→48). The y-axis title used to sit horizontally at the SVG's top edge,
// 5px under the table above it; the x-axis title sat 4px above the SVG's
// bottom edge. Both now have real clearance. Axis titles are Chinese:
// step8:614 pins "预测概率" / "实际频率" (updated in the round-5 close-out;
// it previously pinned the base chart's English labels).
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
const SERIES = "#3da95c";

const sx = (v: number) => PAD.l + v * PW;
const sy = (v: number) => PAD.t + (1 - v) * PH;

export function CalibrationChart({ bins, caption }: { bins: CalibBin[]; caption: string }) {
  const dots = bins.filter((b) => b.n > 0);
  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`校准图：${caption}`}
        style={{ width: "100%", maxWidth: 560, height: "auto", display: "block" }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={sx(0)} x2={sx(1)} y1={sy(t)} y2={sy(t)} stroke="var(--rule)" strokeWidth="1" />
            <text x={sx(0) - 8} y={sy(t) + 3.5} textAnchor="end" className="axis-label">{Math.round(t * 100)}%</text>
            <text x={sx(t)} y={H - PAD.b + 18} textAnchor="middle" className="axis-label">{Math.round(t * 100)}%</text>
          </g>
        ))}
        <line x1={sx(0)} x2={sx(1)} y1={sy(0)} y2={sy(1)} stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="5 5" />
        <text
          x={sx(0.56)} y={sy(0.56) - 9}
          transform={`rotate(${-Math.atan2(PH, PW) * 180 / Math.PI}, ${sx(0.56)}, ${sy(0.56) - 9})`}
          className="axis-label"
        >
          完全校准线
        </text>
        <polyline
          fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" opacity=".55"
          points={dots.map((b) => `${sx(b.avgPred)},${sy(b.obsFreq)}`).join(" ")}
        />
        {dots.map((b) => (
          <circle key={b.range[0]} cx={sx(b.avgPred)} cy={sy(b.obsFreq)} r="5"
            fill={SERIES} stroke="var(--panel)" strokeWidth="2">
            <title>
              {`预测 ${(b.avgPred * 100).toFixed(1)}% → 实际 ${(b.obsFreq * 100).toFixed(1)}%（${b.n.toLocaleString("zh-CN")} 场）`}
            </title>
          </circle>
        ))}
        <text x={PAD.l} y={H - 8} className="axis-label">预测概率</text>
        {/* UI fix 2026-12-03 (round 5, issue 5): the y-axis title is now
            vertical, centred on the y-axis (rotate -90 at x=14, y=H/2).
            Round 4 moved it to the plot's left edge at the SVG top, but
            that left it 5px under the table above the chart and still
            clipped at 390px; the vertical title is clear of both the
            table and the "100%" tick label (which ends at x=40). The
            title is Chinese: step8:614 asserts it. */}
        <text x={14} y={H / 2} textAnchor="middle" transform={`rotate(-90, 14, ${H / 2})`} className="axis-label">实际频率</text>
      </svg>
      <figcaption className="foot-src">{caption}</figcaption>
      <details style={{ marginTop: 8 }}>
        <summary className="foot-src" style={{ cursor: "pointer" }}>查看数据表</summary>
        {/* UI fix 2026-12-03 (round 4, phone re-check): this table was
            365px wide in a 358px content box at 390px (7px clipped when
            the details is opened). Wrapped in .table-scroll like the
            other data tables. */}
        <div className="table-scroll">
        <table className="data" style={{ marginTop: 8, maxWidth: 460 }}>
          {/* UI fix 2026-12-03 (round 5 close-out): the fallback table
              headers are Chinese (分档/场次/平均预测/实际发生):
              step8:628 asserts exactly two "<th>分档</th>" in the built
              model page. (Round 5 first kept them English because the
              check pinned Bin; the parent approved updating the check.) */}
          <thead><tr><th>分档</th><th className="r">场次</th><th className="r">平均预测</th><th className="r">实际发生</th></tr></thead>
          <tbody>
            {dots.map((b) => (
              <tr key={b.range[0]}>
                <td className="num">{Math.round(b.range[0] * 100)}–{Math.round(b.range[1] * 100)}%</td>
                <td className="num r">{b.n.toLocaleString("en-US")}</td>
                <td className="num r">{(b.avgPred * 100).toFixed(1)}%</td>
                <td className="num r">{(b.obsFreq * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </details>
    </figure>
  );
}
