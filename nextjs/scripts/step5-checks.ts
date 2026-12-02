// Step 5 unit checks (run: node scripts/step5-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the parlay kernel
// (calibrateWdl / rateTier / evaluateParlay) against the shared vectors
// in parlay-test-vectors.json — the same vectors the independent Python
// reference (scripts/parlay-reference.py) checks, run here too so the two
// implementations must agree; the fixture→legs adapter (real adapter,
// contract-example shapes — synthetic entries only, never rendered,
// never written to frozen data); the reworked ParlayBuilder (Chinese,
// 体彩口径, calculator only); the /picks/ page (empty state + gates +
// blockers, builder only behind all five hard gates); the contracts.ts
// picks field; safety stubs; frozen SHAs; B5 for the new code; and the
// post-build out/ checks (/picks/ empty state, no builder markup, compat
// page present).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFrozenData } from "../lib/contracts.ts";
import { statusEntryToFixture } from "../lib/fixtures.ts";
import {
  calibrateWdl,
  evaluateParlay,
  fixtureToParlayFixture,
  fixtureToParlayLegs,
  legEV,
  rateTier,
  type ParlayLegInput,
} from "../lib/parlay-calculator.ts";
import { logoFor } from "../lib/data.ts";
import { matchProb } from "../lib/model.ts";

let failures = 0;
let skipped = 0;
function check(name: string, cond: boolean, extra = ""): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
}
function skip(name: string, reason: string): void {
  skipped++;
  console.log(`SKIP  ${name} — ${reason}`);
}
function throws(name: string, fn: () => unknown): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (e) {
    check(name, true, `threw: ${(e as Error).message.slice(0, 100)}`);
  }
}

const root = process.cwd();
const read = (rel: string): string => readFileSync(path.join(root, rel), "utf8");
const stripComments = (src: string): string =>
  src
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
const close = (a: number, b: number, tol = 1e-9): boolean => Math.abs(a - b) <= tol;

// --- 1. kernel vs shared vectors (same file the Python reference checks) ---
const vectors = JSON.parse(read("scripts/parlay-test-vectors.json")) as {
  calibrate_cases: Array<{
    id: string;
    model: { home: number; draw: number; away: number };
    market: { home: number; draw: number; away: number } | null;
    expected: { triple: { home: number; draw: number; away: number }; market_missing: boolean };
  }>;
  tier_cases: Array<{
    id: string;
    p_cal: number | null;
    delta_points: number | null;
    amplifier_count: number | null;
    flips: number | null;
    on_sale: boolean;
    not_started: boolean;
    expected: string;
  }>;
  parlay_cases: Array<{
    id: string;
    legs: Array<{
      match_id: string;
      p_cal: number | null;
      p_model: number | null;
      p_market: number | null;
      odds: number | null;
      tier: string;
    }>;
    expected: {
      status: string;
      verdict?: string;
      combined_prob?: number;
      combined_odds?: number;
      ev?: number;
      discount_factor?: number;
      discounted_pairs?: number;
      leg_evs?: number[];
      reason?: string;
    };
  }>;
};
for (const c of vectors.calibrate_cases) {
  const got = calibrateWdl(c.model, c.market);
  check(
    `calibrate ${c.id}`,
    got.marketMissing === c.expected.market_missing &&
      close(got.triple.home, c.expected.triple.home) &&
      close(got.triple.draw, c.expected.triple.draw) &&
      close(got.triple.away, c.expected.triple.away) &&
      close(got.triple.home + got.triple.draw + got.triple.away, 1),
    `got ${got.triple.home.toFixed(4)}/${got.triple.draw.toFixed(4)}/${got.triple.away.toFixed(4)}`,
  );
}
for (const c of vectors.tier_cases) {
  const got = rateTier({
    pCal: c.p_cal,
    deltaPoints: c.delta_points,
    amplifierCount: c.amplifier_count,
    flips: c.flips,
    onSale: c.on_sale,
    notStarted: c.not_started,
  });
  check(`tier ${c.id}`, got === c.expected, `got ${got}, want ${c.expected}`);
}
const reasonZh: Record<string, string> = {
  "same match twice": "同一场比赛",
  "missing p_cal": "暂无冻结校准概率",
  "bad odds": "赔率",
  "bad p_cal": "校准概率",
  "missing odds": "暂无冻结体彩赔率",
  "single leg": "单腿不是串关",
  empty: "未选择任何腿",
};
for (const c of vectors.parlay_cases) {
  const legs: ParlayLegInput[] = c.legs.map((l) => ({
    matchId: l.match_id,
    slug: l.match_id,
    sportteryNumber: "001",
    matchLabel: l.match_id,
    leagueName: "英超",
    play: "wdl",
    selection: "主胜",
    pCal: l.p_cal,
    pModel: l.p_model,
    pMarket: l.p_market,
    odds: l.odds,
    tier: l.tier as ParlayLegInput["tier"],
  }));
  const res = evaluateParlay(legs);
  let ok = res.status === c.expected.status;
  if (ok && res.status === "CALCULATED" && c.expected.status === "CALCULATED") {
    ok =
      res.verdict === c.expected.verdict &&
      close(res.combinedProb, c.expected.combined_prob as number) &&
      close(res.combinedOdds, c.expected.combined_odds as number) &&
      close(res.ev, c.expected.ev as number) &&
      close(res.discountFactor, c.expected.discount_factor as number) &&
      res.discountedPairs === c.expected.discounted_pairs &&
      res.legs.every((el, i) => close(el.legEv, (c.expected.leg_evs as number[])[i]));
  }
  if (ok && res.status === "NOT_CALCULABLE" && c.expected.reason) {
    ok = res.reasons.join(" ").includes(reasonZh[c.expected.reason] ?? c.expected.reason);
  }
  check(`parlay ${c.id}`, ok, `got ${res.status}${res.status === "CALCULATED" ? ` ${res.verdict}` : ""}`);
}
check("legEV 0.6 x 2.0 = 0.2", close(legEV(0.6, 2.0) as number, 0.2));
check("legEV null pCal", legEV(null, 2.0) === null);
check("legEV odds 1.01 invalid", legEV(0.6, 1.01) === null);

// --- 2. Python reference cross-check (same vectors, independent code) ---
try {
  const out = execFileSync("python3", ["scripts/parlay-reference.py"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
  });
  check("python reference 194/194", out.includes("194/194 reference checks passed"));
} catch (e) {
  check("python reference runs", false, (e as Error).message.slice(0, 200));
}

// --- 3. fixture -> legs adapter (real adapter, synthetic entries) ---
const mkEntry = (
  match_id: string,
  league: string,
  homeId: string,
  homeName: string,
  awayId: string,
  awayName: string,
  number: string,
  kickoff: string,
  probabilities: unknown,
  officialOdds: unknown = { home: 1.8, draw: 3.4, away: 4.2 },
) => ({
  match_id,
  league,
  teams: {
    home: { team_id: homeId, name: homeName },
    away: { team_id: awayId, name: awayName },
  },
  kickoff_time: kickoff,
  on_sale: true,
  official: {
    sporttery_number: number,
    official_odds: officialOdds,
    official_handicap_line: "-0.5",
    sale_cutoff: "2026-12-03T19:30:00Z",
  },
  probabilities,
  availability_status: "ON_SALE",
});
const NOW = new Date("2026-12-02T12:00:00Z");
const fullProbs = {
  wdl: {
    // Home leg: pCal ≈ 0.62 (≥55%), Δ = +5 pts (≤8) → UNRATED while the
    // amplifier/flip counts are unfrozen (never A yet). Draw/away legs
    // have pCal < 50% → C. These numbers are chosen deliberately so the
    // three tier outcomes are all exercised by the adapter tests below.
    pure_model: { home: 0.65, draw: 0.2, away: 0.15 },
    market_implied: { home: 0.6, draw: 0.22, away: 0.18 },
    fusion_50_50: { home: 0.625, draw: 0.21, away: 0.165 },
    fusion_22_78: { home: 0.61, draw: 0.216, away: 0.174 },
  },
  score_top1: { score: "2:1", p: 0.12 },
  score_top3: [
    { score: "1:1", p: 0.1 },
    { score: "1:0", p: 0.09 },
  ],
  total_goals_top: { band: "2-3球", p: 0.42 },
  half_full_top: { half_full: "胜胜", p: 0.3 },
};
const fullFixture = statusEntryToFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-03T20:00:00Z", fullProbs),
  (raw: string) => ({ ok: true as const, id: raw }),
);
const fullLegs = fixtureToParlayLegs(fullFixture, NOW);
check("adapter: 5 legs (3 WDL + 2 handicap)", fullLegs.length === 5);
const wdlLegs = fullLegs.filter((l) => l.play === "wdl");
const hcLegs = fullLegs.filter((l) => l.play === "handicap");
check("adapter: WDL legs use M0/M1 calibration", (() => {
  const cal = calibrateWdl(fullProbs.wdl.pure_model, fullProbs.wdl.market_implied);
  return (
    close(wdlLegs[0].pCal as number, cal.triple.home) &&
    close(wdlLegs[1].pCal as number, cal.triple.draw) &&
    close(wdlLegs[2].pCal as number, cal.triple.away)
  );
})());
check("adapter: WDL odds from official_odds", wdlLegs[0].odds === 1.8 && wdlLegs[1].odds === 3.4 && wdlLegs[2].odds === 4.2);
check(
  "adapter: handicap legs have no prob/odds (B2, no WDL substitution)",
  hcLegs.length === 2 && hcLegs.every((l) => l.pCal === null && l.odds === null && l.tier === "UNRATED"),
);
check(
  "adapter: home leg UNRATED while amplifier/flip counts are unfrozen (never A yet); low-pCal legs are C",
  wdlLegs[0].tier === "UNRATED" &&
    wdlLegs[1].tier === "C" &&
    wdlLegs[2].tier === "C" &&
    wdlLegs.every((l) => l.tier !== "A"),
);
check(
  "adapter: fixture view groups legs",
  (() => {
    const view = fixtureToParlayFixture(fullFixture, NOW);
    return view.legs.length === 5 && view.sportteryNumber === "001" && view.matchLabel === "伯恩茅斯 vs 布伦特福德";
  })(),
);
const noProbFixture = statusEntryToFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-03T20:00:00Z", null),
  (raw: string) => ({ ok: true as const, id: raw }),
);
const noProbLegs = fixtureToParlayLegs(noProbFixture, NOW);
check(
  "adapter: no probabilities -> WDL legs pCal null, tier UNRATED",
  noProbLegs.filter((l) => l.play === "wdl").every((l) => l.pCal === null && l.tier === "UNRATED"),
);
const noMarketProbs = {
  ...fullProbs,
  wdl: { ...fullProbs.wdl, market_implied: null },
};
const noMarketFixture = statusEntryToFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-03T20:00:00Z", noMarketProbs),
  (raw: string) => ({ ok: true as const, id: raw }),
);
const noMarketLegs = fixtureToParlayLegs(noMarketFixture, NOW);
check(
  "adapter: no market -> fallback calibration 0.608/0.21/0.182, home leg UNRATED (auto-banned from A)",
  close(noMarketLegs[0].pCal as number, 0.608) &&
    close(noMarketLegs[1].pCal as number, 0.21) &&
    close(noMarketLegs[2].pCal as number, 0.182) &&
    noMarketLegs[0].tier === "UNRATED" &&
    noMarketLegs.filter((l) => l.play === "wdl").every((l) => l.tier !== "A"),
);
const pastFixture = statusEntryToFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-01T20:00:00Z", fullProbs),
  (raw: string) => ({ ok: true as const, id: raw }),
);
const pastLegs = fixtureToParlayLegs(pastFixture, NOW);
check(
  "adapter: kickoff passed -> WDL legs tier C (started matches cannot be A/B)",
  pastLegs.filter((l) => l.play === "wdl").every((l) => l.tier === "C"),
);

// --- 4. ParlayBuilder source (Chinese shell, calculator only) ---
const builder = stripComments(read("app/components/ParlayBuilder.tsx"));
check("builder: Chinese title 串关核算", builder.includes("串关核算"));
check("builder: labels it 模型估计命中概率", builder.includes("模型估计命中概率"));
check("builder: says 只作计算器", builder.includes("只作计算器"));
check("builder: no 'True hit probability'", !builder.includes("True hit probability"));
check("builder: no '真实命中率'", !builder.includes("真实命中率"));
check("builder: no base storage key tom_", !builder.includes("tom_parlay_legs_v1"));
check("builder: renamed storage key", builder.includes("football-web-parlay-legs-v1"));
check("builder: no ?add= deep-link", !builder.includes('"add"') && !builder.includes("URLSearchParams"));
check("builder: no manual book-odds input", !builder.includes("bookParlayOdds") && !builder.includes("COMPARE BOOKMAKER"));
check("builder: no English pick labels", !/\b(BTTS|Over 2\.5|ALL LEAGUES|Clear all|Reality check)\b/.test(builder));
check("builder: no matchProb", !builder.includes("matchProb"));
check("builder: uses evaluateParlay from the kernel", builder.includes("evaluateParlay"));
check("builder: one leg per fixture", builder.includes("l.fixture.slug === fixture.slug"));
check("builder: max 8 legs", builder.includes("MAX_LEGS = 8"));
check("builder: tier badges A/B/C/未定档", builder.includes("未定档") && builder.includes("档"));
check("builder: no useSearchParams", !builder.includes("useSearchParams"));

// --- 5. picks page source ---
const picksPage = stripComments(read("app/picks/page.tsx"));
check("page: reads frozen data via getFrozenData", picksPage.includes("getFrozenData"));
check("page: empty state shows abstention reason", picksPage.includes("abstentionReason"));
check("page: shows blocker list", picksPage.includes("阻断清单") && picksPage.includes("picks.blockers"));
check("page: shows five hard gates", picksPage.includes("五硬门槛") && picksPage.includes("picks.hardGates"));
check("page: builder only when all gates MET + DATA_READY + fixtures", picksPage.includes("dataReady && fixtures.length > 0 && gatesMet"));
check("page: gates check requires all 5 MET", picksPage.includes('g.status === "MET"') && picksPage.includes("hardGates.length === 5"));
check("page: no fabricated data", !picksPage.includes("Math.random") && !picksPage.includes("hardcode"));
check("page: no DateTimeFormat / toLocale*", !picksPage.includes("DateTimeFormat") && !picksPage.includes("toLocale"));
check("page: no matchProb", !picksPage.includes("matchProb"));
check("page: links back home", picksPage.includes('href="/"'));

// --- 6. contracts.ts picks field matches the frozen contract ---
const frozen = getFrozenData();
check("contracts: picks status DATA_NOT_READY", frozen.picks.status === "DATA_NOT_READY");
check("contracts: picks publishable 0", frozen.picks.publishableRecommendations === 0);
check("contracts: picks recommendation NOT_OPEN", frozen.picks.recommendationStatus === "NOT_OPEN");
check("contracts: picks 5 hard gates all UNMET", frozen.picks.hardGates.length === 5 && frozen.picks.hardGates.every((g) => g.status === "UNMET"));
check("contracts: picks admitted_now empty", frozen.picks.admittedNow.length === 0);
check("contracts: picks permitted track M0", frozen.picks.permittedTrackAfterAllGatesMet === "M0");
check("contracts: picks 4 blockers", frozen.picks.blockers.length === 4);
check("contracts: picks rules present", frozen.picks.rules.length > 0 && frozen.picks.rules[0].includes("fabricated"));
check("contracts: picks whenGatesUnmet present", frozen.picks.whenGatesUnmet.includes("empty state"));
check("contracts: frozen list still 0 fixtures", frozen.fixtures.length === 0 && frozen.dataReady === false);

// --- 7. safety stubs ---
throws("safety: matchProb throws", () => matchProb(1500, 1500));
check("safety: logoFor returns undefined", logoFor("T024") === undefined && logoFor("T999") === undefined);

// --- 8. frozen SHAs vs manifest ---
const manifest = JSON.parse(read("data/batch_manifest.json")) as {
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const sha = (buf: Buffer): string => createHash("sha256").update(buf).digest("hex");
check(
  "frozen: status.json SHA matches manifest",
  sha(readFileSync(path.join(root, "..", "data", "status.json"))) === manifest.status_sha256,
);
for (const c of manifest.contracts) {
  check(
    `frozen: ${c.file} SHA matches manifest`,
    sha(readFileSync(path.join(root, "..", c.file))) === c.sha256,
  );
}

// --- 9. B5: new code formats no times ---
for (const rel of ["lib/parlay-calculator.ts", "app/components/ParlayBuilder.tsx", "app/picks/page.tsx"]) {
  const src = read(rel);
  check(`B5: ${rel} has no DateTimeFormat/toLocale*`, !src.includes("DateTimeFormat") && !src.includes("toLocale"));
}
check("probe residue: no STEP5_PROBE in TS/TSX", (() => {
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...walk(p));
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const files = [...walk(path.join(root, "lib")), ...walk(path.join(root, "app")), ...walk(path.join(root, "scripts"))].filter(
    (f) => f !== path.join(root, "scripts", "step5-checks.ts"), // this file names the token in its own check
  );
  return files.every((f) => !readFileSync(f, "utf8").includes("STEP5_PROBE"));
})());

// --- 10. post-build out/ checks (skipped before the first build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "picks", "index.html"))) {
  skip("out: /picks/ checks", "out/ not built yet — rerun after npm run build");
} else {
  const picksHtmlRaw = readFileSync(path.join(outDir, "picks", "index.html"), "utf8");
  // React inserts <!-- --> between JSX text and expressions in static
  // HTML; strip those separators before text assertions (Step 3 lesson).
  const picksHtml = picksHtmlRaw.replace(/<!-- -->/g, "");
  check("out: /picks/ shows DATA_NOT_READY", picksHtml.includes("DATA_NOT_READY"));
  check("out: /picks/ shows the real reason", picksHtml.includes("B2 sporttery list unreachable"));
  check("out: /picks/ shows blocker list", picksHtml.includes("阻断清单") && picksHtml.includes("B2"));
  check("out: /picks/ shows five hard gates", picksHtml.includes("五硬门槛"));
  check("out: /picks/ shows 0 publishable recommendations", picksHtml.includes("可发布推荐 0 条"));
  check("out: /picks/ has no ParlayBuilder markup", !picksHtml.includes("串关核算") && !picksHtml.includes("模型估计命中概率"));
  check("out: /picks/ has no fixture rows", !picksHtml.includes("parlay-row"));
  check("out: picks.html compat page present", existsSync(path.join(outDir, "picks.html")));
  check("out: /match/ still empty state", readFileSync(path.join(outDir, "match", "index.html"), "utf8").includes("DATA_NOT_READY"));
  check("out: /matches/ still empty state", readFileSync(path.join(outDir, "matches", "index.html"), "utf8").includes("DATA_NOT_READY"));
  check("out: no slug pages under /match/", !readdirSync(path.join(outDir, "match")).some((e) => e !== "index.html" && e !== "index.txt"));
  const media = readdirSync(path.join(outDir, "_next", "static", "media")).filter((e) => e.endsWith(".woff2"));
  check("out: 5 local woff2", media.length === 5, `${media.length} files`);
  check("out: GSC file present", existsSync(path.join(outDir, "googlee6ec037890b1d70e.html")));
  check("out: no Google Fonts URLs", !readFileSync(path.join(outDir, "index.html"), "utf8").includes("fonts.googleapis.com"));
}

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURES`} (${skipped} skipped)`);
process.exit(failures === 0 ? 0 : 1);
