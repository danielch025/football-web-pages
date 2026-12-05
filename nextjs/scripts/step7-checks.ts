// Step 7 unit checks (run: node scripts/step7-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the contracts.ts
// history field against the raw frozen history_contract.json (sample,
// six snapshots, aggregate metrics, supplementary RPS, half-full
// research, settlement linkage, cross-checks, RFC 3161); the derived
// per-match rows (reproducible extraction, provenance SHA, credit sums
// recomputed from the rows); the formal settlement derived file
// (reproducible generation, ledger SHAs, hit counts recomputed from the
// rows, p_cal direction-only); the real history page (REPLAY_ONLY labels,
// formal settlement section present, no v9-only copy, no runtime fetch,
// no fabricated data); safety stubs; frozen SHAs; B5 for the new/changed code; and the
// post-build out/ checks (/history/ renders 100 row anchors, six
// snapshot sections, fourteen single-row theads inside .table-scroll).
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFormalSettlement, getFrozenData } from "../lib/contracts.ts";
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
const sha256 = (buf: Buffer): string => createHash("sha256").update(buf).digest("hex");
const stripComments = (src: string): string =>
  src
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");

const frozen = getFrozenData();
const rawHistory = JSON.parse(read("../data/history_contract.json")) as Record<string, unknown>;
const rawStatus = JSON.parse(read("../data/status.json")) as Record<string, unknown>;

// --- 1. contracts.ts history field vs the raw frozen contract ---
const hs = frozen.history;
check("contracts: history version 1.3", hs.version === "1.3");
check(
  "contracts: history state REPLAY_ONLY_NON_PRODUCTION",
  hs.state === "REPLAY_ONLY_NON_PRODUCTION",
);
check(
  "contracts: history version/state match raw contract",
  hs.version === (rawHistory.version as string) && hs.state === (rawHistory.state as string),
);
check("contracts: sample n=100", hs.sample.nMatches === 100);
check(
  "contracts: sample dates 2026-09-12..2026-09-20",
  hs.sample.dateRange[0] === "2026-09-12" && hs.sample.dateRange[1] === "2026-09-20",
);
check("contracts: sample state REPLAY_ONLY", hs.sample.state === "REPLAY_ONLY");
check(
  "contracts: sample warning says not a formal freeze",
  hs.sample.warning.includes("NOT a formal jingcai freeze"),
);
const rawSnaps = rawHistory.snapshots as Record<string, unknown>[];
check("contracts: exactly 6 snapshots", hs.snapshots.length === 6 && rawSnaps.length === 6);
check(
  "contracts: snapshot ids in order",
  hs.snapshots.map((s) => s.snapshotId).join(",") ===
    "EARLY_V1,EARLY_V1.1,FINAL_V1,FINAL_V1.1,FINAL_REPLAY_V1,FINAL_REPLAY_V1.1",
);
const snap = (id: string) => hs.snapshots.find((s) => s.snapshotId === id)!;
check("contracts: EARLY_V1 M0 hit 51%", snap("EARLY_V1").m0.hitRate === 0.51);
check("contracts: EARLY_V1 M0 rps 0.2034", snap("EARLY_V1").m0.rps[0] === 0.2034);
check("contracts: EARLY has no M1/M2/M3/handicap", 
  snap("EARLY_V1").m1 === null &&
    snap("EARLY_V1").m2 === null &&
    snap("EARLY_V1").m3 === null &&
    snap("EARLY_V1").handicap === null,
);
check("contracts: FINAL_V1 M1 hit 48%", snap("FINAL_V1").m1?.hitRate === 0.48);
check("contracts: FINAL_V1 M2 hit 50%", snap("FINAL_V1").m2?.hitRate === 0.5);
check("contracts: FINAL_V1 M3 hit 51%", snap("FINAL_V1").m3?.hitRate === 0.51);
check("contracts: FINAL_V1 handicap hit 44%", snap("FINAL_V1").handicap?.hitRate === 0.44);
check("contracts: FINAL_V1 score31 top1 12% / top3 28%", 
  snap("FINAL_V1").score31.top1HitRate === 0.12 && snap("FINAL_V1").score31.top3HitRate === 0.28,
);
check("contracts: FINAL_REPLAY_V1 == FINAL_V1 metrics", 
  JSON.stringify(snap("FINAL_REPLAY_V1").m0) === JSON.stringify(snap("FINAL_V1").m0),
);
check(
  "contracts: snapshot SHAs match raw contract",
  hs.snapshots.every(
    (s, i) =>
      s.freezeSha256 === (rawSnaps[i] as Record<string, unknown>).freeze_sha256 &&
      s.settlementSha256 === (rawSnaps[i] as Record<string, unknown>).settlement_sha256,
  ),
);
check(
  "contracts: FINAL_REPLAY_V1 settlement sha 4409100f…",
  snap("FINAL_REPLAY_V1").settlementSha256.startsWith("4409100f"),
);
const supp = (id: string) => hs.supplementary.find((s) => s.snapshotId === id)!;
check(
  "contracts: supplementary total-goals RPS EARLY_V1 0.137529 vs FINAL_V1 0.137492 (differ at full precision)",
  supp("EARLY_V1").totalGoalsRps.value === 0.137529 &&
    supp("FINAL_V1").totalGoalsRps.value === 0.137492,
);
check(
  "contracts: supplementary handicap RPS null for EARLY, 0.229748 for FINAL_V1",
  supp("EARLY_V1").handicapRps === null &&
    supp("EARLY_V1").handicapReason !== null &&
    supp("FINAL_V1").handicapRps?.value === 0.229748,
);
check(
  "contracts: supplementary score31 recomputation within 0.001",
  hs.supplementary.every(
    (s) =>
      Math.abs(s.score31BrierRecomputed - s.score31BrierFrozen) <= 0.001 &&
      Math.abs(s.score31LoglossRecomputed - s.score31LoglossFrozen) <= 0.001,
  ),
);
check(
  "contracts: per-match credit sums 51.0/12.0/28.0/20.0",
  hs.perMatch.creditSums.wdlM0 === 51.0 &&
    hs.perMatch.creditSums.score31Top1 === 12.0 &&
    hs.perMatch.creditSums.score31Top3 === 28.0 &&
    hs.perMatch.creditSums.totalGoalsTop1 === 20.0,
);
check("contracts: per-match display columns are the 9 expected labels", 
  hs.perMatch.displayColumns.join(",") ===
    "日期,内部编号,体彩编号,快照编号,对阵,实际比分,胜平负 M0,比分头名,总进球头名",
);
check(
  "contracts: half-full alpha 0.4594/0.4397, hit 35%, RESEARCH_ONLY",
  hs.halfFull.alphaHome === 0.4594 &&
    hs.halfFull.alphaAway === 0.4397 &&
    hs.halfFull.v1.top1HitRate === 0.35 &&
    hs.halfFull.v1_1.top1HitRate === 0.35 &&
    hs.halfFull.status === "RESEARCH_ONLY",
);
check("contracts: RFC 3161 MISSING", hs.rfc3161.status === "MISSING");
check(
  "contracts: reproduction audit PASS, max deviation 0.0",
  hs.crossChecks.auditVerdict === "PASS" && hs.crossChecks.auditMaxDeviation === 0,
);
check(
  "contracts: rehearsal WDL hit rate 51.0%",
  hs.crossChecks.rehearsalWdlHitRate === "51.0%",
);
check(
  "contracts: audit scope covers 6 snapshots, 600 records, 9x9 matrix",
  hs.crossChecks.auditScope.includes("6 snapshots") &&
    hs.crossChecks.auditScope.includes("600 records") &&
    hs.crossChecks.auditScope.includes("9x9"),
);

// --- 2. derived per-match rows (independent re-check) ---
const derivedPath = path.join(root, "data", "history_per_match_rows.json");
const derivedRaw = readFileSync(derivedPath);
const derived = JSON.parse(derivedRaw.toString("utf8")) as Record<string, unknown>;
const v9Sha = sha256(readFileSync(path.join(root, "..", "history.html")));
check(
  "rows: provenance source SHA == repo-root history.html SHA",
  (derived.provenance as Record<string, unknown>).source_sha256 === v9Sha,
  `source ${v9Sha.slice(0, 16)}…`,
);
check("rows: 100 rows", hs.rows.length === 100);
check(
  "rows: first row ENG1:2026-27:T024:T027 2-2, last row ITA1:2026-27:T113:T110",
  hs.rows[0].matchId === "ENG1:2026-27:T024:T027" &&
    hs.rows[0].actualScore === "2-2" &&
    hs.rows[99].matchId === "ITA1:2026-27:T113:T110",
);
check(
  "rows: credit sums recomputed from rows equal contract",
  hs.rows.filter((r) => r.wdlHit).length === 51 &&
    hs.rows.filter((r) => r.score31Top1Hit).length === 12 &&
    hs.rows.filter((r) => r.totalGoalsTop1Hit).length === 20,
);
check(
  "rows: anchors are row-FINAL_REPLAY_V1-{match_id}",
  hs.rows.every((r) => r.anchorId === `row-FINAL_REPLAY_V1-${r.matchId}`),
);
check(
  "rows: dates inside sample range, sorted by (date, match_id)",
  hs.rows.every((r) => r.date >= "2026-09-12" && r.date <= "2026-09-20") &&
    hs.rows.map((r) => `${r.date}|${r.matchId}`).join(",") ===
      [...hs.rows.map((r) => `${r.date}|${r.matchId}`)].sort().join(","),
);
const beforeSha = sha256(derivedRaw);
execSync("python3 scripts/extract-history-rows.py", { cwd: root, stdio: "pipe" });
const afterSha = sha256(readFileSync(derivedPath));
check("rows: extraction is reproducible (byte-identical re-run)", beforeSha === afterSha);

// --- 2b. formal settlement derived file (build-validated) ---
const settlement = getFormalSettlement();
check("settlement: version SETTLEMENT_HISTORY_V1", settlement.version === "SETTLEMENT_HISTORY_V1");
check(
  "settlement: two batches, pred-2026-12-02 then pred-2026-12-03",
  settlement.batches.map((b) => b.batchId).join(",") === "pred-2026-12-02,pred-2026-12-03",
);
check(
  "settlement: 12-02 has 9 settled rows, 12-03 has 8 (merged 1 + 7)",
  settlement.batches[0].rows.length === 9 && settlement.batches[1].rows.length === 8,
);
check(
  "settlement: 12-02 M0 6/9 (66.7%), 12-03 M0 3/8 (37.5%)",
  settlement.batches[0].aggregate.M0.hits === 6 &&
    settlement.batches[1].aggregate.M0.hits === 3 &&
    Math.abs(settlement.batches[0].aggregate.M0.hitRate - 2 / 3) < 1e-12 &&
    Math.abs(settlement.batches[1].aggregate.M0.hitRate - 0.375) < 1e-12,
);
check(
  "settlement: p_cal carries hit rate only, no distribution scores",
  settlement.batches.every(
    (b) =>
      b.aggregate.p_cal.rps === null &&
      b.aggregate.p_cal.logloss === null &&
      b.aggregate.p_cal.brier === null,
  ),
);
check(
  "settlement: ledger SHAs recorded (12-02 one, 12-03 two)",
  settlement.batches[0].ledgerShas.length === 1 &&
    settlement.batches[0].ledgerShas[0].startsWith("8145e5bb") &&
    settlement.batches[1].ledgerShas.length === 2 &&
    settlement.batches[1].ledgerShas[0].startsWith("1bc2444f") &&
    settlement.batches[1].ledgerShas[1].startsWith("76749812"),
);
const beforeSettleSha = sha256(readFileSync(path.join(root, "data", "settlement_history.json")));
execSync("python3 scripts/generate-settlement-history.py", { cwd: root, stdio: "pipe" });
const afterSettleSha = sha256(readFileSync(path.join(root, "data", "settlement_history.json")));
check("settlement: generation is reproducible (byte-identical re-run)", beforeSettleSha === afterSettleSha);

// --- 3. history page source ---
const pageSrc = stripComments(read("app/history/page.tsx"));
check("page: REPLAY_ONLY label present", pageSrc.includes("REPLAY_ONLY"));
check(
  "page: formal settlement section present, both batches named",
  pageSrc.includes("正式结算（实盘）") &&
    pageSrc.includes("pred-2026-12-02") &&
    pageSrc.includes("pred-2026-12-03"),
);
check("page: no longer claims formal settlement is absent", !pageSrc.includes("正式结算：无"));
check("page: sample warning rendered (not a formal freeze)", pageSrc.includes("这不是正式竞彩冻结"));
check("page: renders all four r2 sections", 
  pageSrc.includes("快照清单") &&
    pageSrc.includes("汇总结算表") &&
    pageSrc.includes("逐场清单") &&
    pageSrc.includes("半全场研究附录"),
);
check("page: absent metrics render as 无数据（合同无此项）", pageSrc.includes("无数据（合同无此项）"));
check("page: sporttery column renders null text", pageSrc.includes("无数据（未接通官方清单）"));
check("page: no v9-only M1/M2/M3 reason (not in any contract)", !pageSrc.includes("收盘赔率不得冒充"));
check("page: no runtime status fetch", !pageSrc.includes('fetch('));
check("page: no matchProb call", !pageSrc.includes("matchProb("));
check("page: tables wrapped in .table-scroll (7 in source; aggregate renders 6×, formal batches 2× each)", (pageSrc.match(/className="table-scroll"/g) ?? []).length === 7);
check("page: row anchors use the contract anchor id", pageSrc.includes('id={r.anchorId}'));
check("page: RPS values formatted to 4 decimals (display rounding)", pageSrc.includes("toFixed(4)"));

// --- 4. safety stubs (unchanged) ---
throws("safety: matchProb throws on every call", () => matchProb(1500, 1500));
check("safety: logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("safety: logoFor returns undefined for an unknown team", logoFor("T999") === undefined);

// --- 5. frozen SHAs (6 files vs batch manifest) ---
const manifest = JSON.parse(read("data/batch_manifest.json")) as Record<string, unknown>;
const manifestContracts = manifest.contracts as Record<string, unknown>[];
for (const c of manifestContracts) {
  const file = c.file as string;
  const sum = sha256(readFileSync(path.join(root, "..", file)));
  check(`frozen: ${file} SHA matches manifest`, sum === c.sha256);
}
check(
  "frozen: status.json SHA matches manifest",
  sha256(readFileSync(path.join(root, "..", "data", "status.json"))) === manifest.status_sha256,
);
check(
  "frozen: status is DATA_NOT_READY with 0 matches",
  (rawStatus.status as string) === "DATA_NOT_READY" &&
    Array.isArray(rawStatus.matches) &&
    (rawStatus.matches as unknown[]).length === 0,
);

// --- 6. B5: no time formatting in the new/changed code ---
for (const f of ["lib/contracts.ts", "app/history/page.tsx", "app/globals.css"]) {
  const src = read(f);
  check(`B5: ${f} has no DateTimeFormat`, !src.includes("DateTimeFormat"));
  check(`B5: ${f} has no toLocale* date call`, !/toLocale(Date|Time|String)/.test(src));
}

// --- 7. post-build out/ checks (skipped before the first build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "history", "index.html"))) {
  skip("out/: /history/ checks", "out/ not built yet — run npm run build, then re-run this script");
} else {
  const strip = (s: string) => s.replace(/<!-- -->/g, "");
  const hist = strip(read("out/history/index.html"));
  check("out/: /history/ contains REPLAY_ONLY", hist.includes("REPLAY_ONLY"));
  check(
    "out/: /history/ shows formal settlement, both batches",
    hist.includes("正式结算（实盘）") &&
      hist.includes("pred-2026-12-02") &&
      hist.includes("pred-2026-12-03") &&
      !hist.includes("正式结算：无"),
  );
  check(
    "out/: /history/ formal aggregates 66.7% (12-02) and 37.5% (12-03) with Wilson intervals",
    hist.includes("66.7%") &&
      hist.includes("35.42%") &&
      hist.includes("37.5%") &&
      hist.includes("13.68%"),
  );
  check(
    "out/: /history/ has 100 row anchors",
    (hist.match(/id="row-FINAL_REPLAY_V1-/g) ?? []).length === 100,
  );
  check(
    "out/: /history/ lists all 6 snapshot ids",
    ["EARLY_V1", "EARLY_V1.1", "FINAL_V1", "FINAL_V1.1", "FINAL_REPLAY_V1", "FINAL_REPLAY_V1.1"].every(
      (id) => hist.includes(id),
    ),
  );
  check("out/: /history/ shows M0 51.0% with 95% interval", hist.includes("51.0%") && hist.includes("41.35%"));
  check("out/: /history/ shows total-goals RPS 0.1375", hist.includes("0.1375"));
  check("out/: /history/ shows handicap RPS 0.2297", hist.includes("0.2297"));
  check("out/: /history/ shows half-full 35.0%", hist.includes("35.0%"));
  check("out/: /history/ shows RFC 3161 缺失", hist.includes("RFC 3161 可信时间戳：缺失"));
  check("out/: /history/ has no v9-only M1/M2/M3 reason", !hist.includes("收盘赔率不得冒充"));
  // NOTE: count the <td>-wrapped form, not the bare text — the embedded
  // RSC flight payload duplicates most visible strings, so the bare text
  // occurs ~199 times in index.html while the table cells are exactly 100.
  check(
    "out/: /history/ shows the null sporttery text in exactly 100 table cells (one per row)",
    (hist.match(/<td>无数据（未接通官方清单）<\/td>/g) ?? []).length === 100,
  );
  const theadCount = (hist.match(/<thead>/g) ?? []).length;
  check("out/: /history/ has 14 single-row theads (one per table)", theadCount === 14, `got ${theadCount}`);
  const scrollCount = (hist.match(/class="table-scroll"/g) ?? []).length;
  check("out/: /history/ wraps all tables in .table-scroll", scrollCount === 14, `got ${scrollCount}`);
  const perMatchThead = /逐场清单[\s\S]*?<thead>([\s\S]*?)<\/thead>/.exec(hist);
  check(
    "out/: per-match thead has exactly 9 th cells",
    perMatchThead !== null && (perMatchThead[1].match(/<th>/g) ?? []).length === 9,
  );
  check(
    "out/: 5 local woff2 in out/",
    readdirSync(path.join(outDir, "_next", "static", "media")).filter((f) => f.endsWith(".woff2")).length === 5,
  );
  check(
    "out/: our GSC file present with the verified SHA",
    existsSync(path.join(outDir, "google28d7bd3d09dc688c.html")) &&
      sha256(readFileSync(path.join(outDir, "google28d7bd3d09dc688c.html"))) ===
        "3cb123075aaa70bf2397da28e6cc2a65a6c551605faf5d0fecffa6a8db9ee425",
  );
  const outFiles: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html") || e.name.endsWith(".txt")) outFiles.push(p);
    }
  };
  walk(outDir);
  let googleFonts = 0;
  for (const f of outFiles) {
    const t = readFileSync(f, "utf8");
    if (t.includes("fonts.googleapis.com") || t.includes("fonts.gstatic.com")) googleFonts++;
  }
  check("out/: no Google Fonts URLs in built HTML/TXT", googleFonts === 0);
  for (const p of ["match", "matches", "picks"]) {
    const t = strip(read(`out/${p}/index.html`));
    check(`out/: /${p}/ still shows DATA_NOT_READY`, t.includes("DATA_NOT_READY"));
  }
  check(
    "out/: out/match/ has only the fixed entry (no slug subdirs)",
    readdirSync(path.join(outDir, "match")).filter((f) => f !== "index.html" && f !== "index.txt").length === 0,
  );
  for (const f of ["matches.html", "match.html", "picks.html", "history.html", "model.html"]) {
    check(`out/: compat page ${f} still present`, existsSync(path.join(outDir, f)));
  }
}

console.log(`\nstep7 checks: ${failures === 0 ? "ALL PASS" : `${failures} FAILURES`} (${skipped} skipped)`);
if (failures > 0) process.exit(1);
