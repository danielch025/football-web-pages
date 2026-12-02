// Step 2 B5 verification (run from nextjs/):
//   TZ=UTC node scripts/step2-b5-checks.mjs --out /tmp/b5-utc.json
//   TZ=America/Los_Angeles node scripts/step2-b5-checks.mjs --out /tmp/b5-la.json
//   TZ=Asia/Shanghai node scripts/step2-b5-checks.mjs --out /tmp/b5-bj.json
//   node -e "compare the three JSON files — they must be identical"
// Plus, after a build:
//   node scripts/step2-b5-checks.mjs --footer
// which reads out/index.html and checks the footer build time is Beijing
// time (UTC now + 8h, tolerance 15 min).
//
// What is tested: the EXACT Intl option sets used by the app's four
// DateTimeFormat call sites (LiveClock time, Kickoff long, Kickoff
// time-only, layout buildTime), over five instants including the Beijing
// midnight rollover (2026-12-02T16:00:00Z = Beijing 2026-12-03 00:00:00).
// The same instants formatted WITHOUT an explicit timeZone (the old bug)
// are shown as a control: they differ across TZs, proving the explicit
// timeZone is what makes the output stable.
import { readFileSync, writeFileSync } from "node:fs";

const TZ = "Asia/Shanghai";
const INSTANTS = [
  "2026-12-02T15:59:59Z", // Beijing 2026-12-02 23:59:59 (just before midnight)
  "2026-12-02T16:00:00Z", // Beijing 2026-12-03 00:00:00 (midnight rollover)
  "2026-12-02T08:00:00Z", // Beijing 2026-12-02 16:00:00
  "2026-12-03T12:30:00Z", // Beijing 2026-12-03 20:30:00 (kickoff example)
  "2026-12-06T03:00:00Z", // Beijing 2026-12-06 11:00:00; Denver 2026-12-05 19:00 (date differs)
];

const FORMATTERS = {
  liveClock: new Intl.DateTimeFormat("zh-CN", {
    timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }),
  kickoffLong: new Intl.DateTimeFormat("zh-CN", {
    timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  }),
  kickoffTime: new Intl.DateTimeFormat("zh-CN", {
    timeZone: TZ, hour: "2-digit", minute: "2-digit",
  }),
  buildTime: new Intl.DateTimeFormat("zh-CN", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }),
};

const args = process.argv.slice(2);
if (args[0] === "--footer") {
  // Post-build check: the footer build time in out/index.html must be
  // Beijing time (UTC now + 8h) within 15 minutes.
  const html = readFileSync("out/index.html", "utf8");
  // React inserts <!-- --> markers between JSX text and expression nodes.
  const m = html.match(/页面构建时间\s*(?:<!--\s*-->)?\s*(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})\s*(?:<!--\s*-->)?\s*（北京时间）/);
  if (!m) {
    console.log("FAIL  footer build time not found in out/index.html");
    process.exit(1);
  }
  const [, y, mo, d, h, mi, s] = m;
  const footerMs = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) - 8 * 3600_000;
  const nowMs = Date.now();
  const diffMin = Math.abs(nowMs - footerMs) / 60000;
  console.log(`footer build time: ${m[0]} (process TZ=${process.env.TZ ?? "(unset)"})`);
  console.log(`difference from now: ${diffMin.toFixed(1)} min (tolerance 15 min)`);
  if (diffMin <= 15) console.log("PASS  footer build time is Beijing time");
  else {
    console.log("FAIL  footer build time is NOT Beijing time");
    process.exit(1);
  }
  process.exit(0);
}

const outIdx = args.indexOf("--out");
const outPath = outIdx >= 0 ? args[outIdx + 1] : null;
if (!outPath) {
  console.error("usage: node scripts/step2-b5-checks.mjs --out <file> | --footer");
  process.exit(2);
}

const results = {};
for (const iso of INSTANTS) {
  const d = new Date(iso);
  results[iso] = Object.fromEntries(
    Object.entries(FORMATTERS).map(([k, f]) => [k, f.format(d)]),
  );
}
// Control: the same instants WITHOUT an explicit timeZone (the old bug).
const naive = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
results._control_noTimeZone = Object.fromEntries(
  INSTANTS.map((iso) => [iso, naive.format(new Date(iso))]),
);
results._processTZ = process.env.TZ ?? "(unset)";
writeFileSync(outPath, JSON.stringify(results, null, 2) + "\n");

// Rollover assertions (Beijing date must flip at 16:00:00Z).
const before = results["2026-12-02T15:59:59Z"].buildTime;
const after = results["2026-12-02T16:00:00Z"].buildTime;
let ok = true;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) ok = false;
};
check("23:59:59Z renders as Beijing Dec 2", before.startsWith("2026/12/02"), before);
check("16:00:00Z renders as Beijing Dec 3 (midnight rollover)", after.startsWith("2026/12/03"), after);
check("kickoff long shows Beijing date Dec 3 after rollover", results["2026-12-02T16:00:00Z"].kickoffLong.includes("12月3日"), results["2026-12-02T16:00:00Z"].kickoffLong);
console.log(`process TZ=${results._processTZ}; wrote ${outPath}`);
console.log("control (no timeZone) for reference — these SHOULD differ across TZ runs:");
for (const iso of INSTANTS) console.log(`  ${iso} -> ${results._control_noTimeZone[iso]}`);
process.exit(ok ? 0 : 1);
