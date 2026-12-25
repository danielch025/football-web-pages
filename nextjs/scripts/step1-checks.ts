// Step 1 unit checks (run: node scripts/step1-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Tests the REAL modules
// (lib/contracts, lib/fixtures, lib/teams, lib/data, lib/model) — no copies
// of the logic under test.
// The synthetic adapter entry below is built ONLY from the frozen contract's
// own documented formats/examples (match_id example "ENG1:2026-27:T024:T027"
// from src/match_detail.py validate_match_id; sporttery_number "001" from the
// routing format example). It is a test fixture: never rendered, never
// written to frozen data.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getFrozenData, validateMatchId } from "../lib/contracts.ts";
import { statusEntryToFixture } from "../lib/fixtures.ts";
import { TEAMS, TEAM_COUNT, crestStatus } from "../lib/teams.ts";
import { logoFor } from "../lib/data.ts";
import { matchProb } from "../lib/model.ts";

let failures = 0;
function check(name: string, cond: boolean, extra = ""): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
}
function throws(name: string, fn: () => unknown): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (e) {
    check(name, true, `threw: ${(e as Error).message.slice(0, 100)}`);
  }
}
function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// --- 1. Manifest SHA recomputation (independent of the manifest file) ---
const dataDir = path.join(process.cwd(), "..", "data");
const manifestPath = path.join(process.cwd(), "data", "batch_manifest.json");
const manifestRaw = readFileSync(manifestPath);
const manifestSha = createHash("sha256").update(manifestRaw).digest("hex");
const manifest = JSON.parse(manifestRaw.toString("utf8")) as {
  batch_id: string;
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const shaOf = (rel: string): string =>
  createHash("sha256").update(readFileSync(path.join(process.cwd(), "..", rel))).digest("hex");
check("manifest batch_id is v9-2026-12-02", manifest.batch_id === "v9-2026-12-02");
check("status.json SHA matches manifest", shaOf("data/status.json") === manifest.status_sha256);
for (const c of manifest.contracts) {
  check(`${c.file} SHA matches manifest`, shaOf(c.file) === c.sha256);
}
// Cross-check against the v9 backup manifest values (second independent record).
const backupSha: Record<string, string> = {
  "data/history_contract.json":
    "bf5e72448e3eba6151970c9b3d8d7a707838e4844be5129a129d0130080145ca",
  "data/homepage_contract.json":
    "7a9a209f4dcf12d8cd99631242d9ac282133fd806bb13e40d9e3f5d516698674",
  "data/match_detail_contract.json":
    "27c224581a63c6846d37457d444d027007802ffe2bb0fbd9ab553725dcf5493d",
  "data/model_quality_contract.json":
    "65eb6f9843b00cab0f3ecab2d2ab0d35ba2da232fa6cb6e1522a33e34a574a5b",
  "data/picks_contract.json":
    "87f7622669cb713be8de0e90ff6d9e56ea40bd9896dfd065424cc90a4ffd81dd",
  "data/status.json":
    "4931aedd9547e1382274dbbcffcc51a53ab2af0ecba2d3fc440f64cf056718e3",
};
for (const [rel, want] of Object.entries(backupSha)) {
  check(`${rel} SHA matches v9 backup manifest`, shaOf(rel) === want);
}

// --- 2. Frozen data load (real current state) ---
const frozen = getFrozenData();
check("status is DATA_NOT_READY", frozen.status.status === "DATA_NOT_READY", frozen.status.status);
check("state is REPLAY_ONLY_NON_PRODUCTION", frozen.status.state === "REPLAY_ONLY_NON_PRODUCTION");
check("frozen fixtures is empty (0 on-sale matches)", frozen.fixtures.length === 0);
check("5 contracts loaded", frozen.contracts.length === 5);
check("dataReady is false", frozen.dataReady === false);
check("batch manifest SHA in loader matches file", frozen.batch.manifest_sha256 === manifestSha);

// --- 3. validateMatchId cases ---
const validIds = ["ENG1:2026-27:T024:T027", "FRA1:2025-26:T075:T076", "GER1:2024-25:T001:T003", "GIB1:2026-27:T184:T076"];
for (const id of validIds) {
  const r = validateMatchId(id);
  check(`validateMatchId accepts ${id}`, r.ok === true);
}
const invalidIds: Array<[string, string]> = [
  ["", "empty"],
  ["001", "not a match id"],
  ["ENG1:2026-27:T024:T027 ".trim() + " ", "trailing space"],
  ["ENG1%3A2026-27%3AT024%3AT027", "double-encoded (%XX present)"],
  ["ENG1:2026-27:T024/T027", "path separator"],
  ["ENG1:2026-27:T024:..", "traversal"],
  ["XXX1:2026-27:T024:T027", "unknown league"],
  ["ENG1:2026-28:T024:T027", "season not consecutive"],
  ["ENG1:2026-27:T000:T027", "team id below range"],
  ["ENG1:2026-27:T024:T185", "team id above range"],
  ["ENG1:2026-27:T024:T024", "home == away"],
  ["ENG1:2026-27:T024:T027:EXTRA", "extra segment"],
];
for (const [id, why] of invalidIds) {
  const r = validateMatchId(id);
  check(`validateMatchId rejects (${why})`, r.ok === false, JSON.stringify(id));
}
check(
  "validateMatchId rejects >64 chars",
  validateMatchId(`ENG1:2026-27:T024:T027${"x".repeat(50)}`).ok === false,
);
check("validateMatchId rejects non-string", validateMatchId(123).ok === false);

// --- 4. Adapter: field-by-field mapping (contract-example entry) ---
const entry = {
  match_id: "ENG1:2026-27:T024:T027",
  league: "ENG1",
  teams: {
    home: { team_id: "T024", name: "伯恩茅斯" },
    away: { team_id: "T027", name: "布伦特福德" },
  },
  kickoff_time: "2026-12-03T20:00:00Z",
  on_sale: true,
  official: {
    sporttery_number: "001",
    official_odds: { home: 1.8, draw: 3.4, away: 4.2 },
    official_handicap_line: "-0.5",
    sale_cutoff: "2026-12-03T19:30:00Z",
  },
  probabilities: {
    wdl: {
      pure_model: { home: 0.5, draw: 0.28, away: 0.22 },
      market_implied: { home: 0.48, draw: 0.29, away: 0.23 },
      fusion_50_50: null,
      fusion_22_78: null,
    },
    score_top1: { score: "1:0", p: 0.12 },
    score_top3: [
      { score: "1:0", p: 0.12 },
      { score: "2:1", p: 0.1 },
      { score: "1:1", p: 0.09 },
    ],
    total_goals_top: { band: "2", p: 0.25 },
    half_full_top: null,
  },
  availability_status: "ON_SALE",
};
const f = statusEntryToFixture(entry, validateMatchId);
check("adapter: slug == match_id", f.slug === "ENG1:2026-27:T024:T027");
check("adapter: sporttery_number", f.sporttery_number === "001");
check("adapter: league id+name", f.league.id === "ENG1" && f.league.name === "英超");
check("adapter: home team", f.home.team_id === "T024" && f.home.name === "伯恩茅斯");
check("adapter: away team", f.away.team_id === "T027" && f.away.name === "布伦特福德");
check("adapter: kickoff_time", f.kickoff_time === "2026-12-03T20:00:00Z");
check("adapter: on_sale true", f.on_sale === true);
check("adapter: official_odds", deepEqual(f.official_odds, { home: 1.8, draw: 3.4, away: 4.2 }));
check("adapter: handicap line", f.official_handicap_line === "-0.5");
check("adapter: sale_cutoff", f.sale_cutoff === "2026-12-03T19:30:00Z");
check(
  "adapter: probabilities M0",
  deepEqual(f.probabilities?.wdl.pure_model, { home: 0.5, draw: 0.28, away: 0.22 }),
);
check(
  "adapter: probabilities M1 kept separate from M0",
  deepEqual(f.probabilities?.wdl.market_implied, { home: 0.48, draw: 0.29, away: 0.23 }),
);
check("adapter: score_top3 kept", (f.probabilities?.score_top3.length ?? 0) === 3);
check("adapter: availability_status", f.availability_status === "ON_SALE");

// Adapter rejections (fail-closed).
const base = (): Record<string, unknown> => JSON.parse(JSON.stringify(entry)) as Record<string, unknown>;
throws("adapter rejects entry without sporttery_number", () => {
  const e = base();
  (e.official as Record<string, unknown>).sporttery_number = null;
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects on_sale=false entry", () => {
  const e = base();
  e.on_sale = false;
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects teams ids not matching match_id", () => {
  const e = base();
  ((e.teams as Record<string, unknown>).home as Record<string, unknown>).team_id = "T001";
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects invalid match_id", () => {
  const e = base();
  e.match_id = "001";
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects league mismatch with match_id", () => {
  const e = base();
  e.league = "ESP1";
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects probabilities not summing to 1", () => {
  const e = base();
  ((e.probabilities as Record<string, unknown>).wdl as Record<string, unknown>).pure_model = {
    home: 0.5,
    draw: 0.5,
    away: 0.5,
  };
  statusEntryToFixture(e, validateMatchId);
});
throws("adapter rejects bad kickoff_time", () => {
  const e = base();
  e.kickoff_time = "tomorrow";
  statusEntryToFixture(e, validateMatchId);
});
// Probabilities optional: entry without them adapts with probabilities null.
const noProb = base();
delete noProb.probabilities;
const f2 = statusEntryToFixture(noProb, validateMatchId);
check("adapter: entry without probabilities -> null", f2.probabilities === null);

// --- 5. Teams map (184; extended 2026-12-03 from 121 for the Stage-1
// supplementary Elo, 2026-12-25 fast lane to 183: T130-T183 new,
// 2026-12-25 follow-up to 184: T184 Lincoln Red Imps) ---
check("TEAM_COUNT is 184", TEAM_COUNT === 184);
check("TEAMS has 184 entries", TEAMS.length === 184);
check(
  "TEAMS covers T001-T184 exactly",
  TEAMS.map((t) => t.team_id).sort().join(",") ===
    Array.from({ length: 184 }, (_, i) => `T${String(i + 1).padStart(3, "0")}`).join(","),
);
check("every team has a non-empty name", TEAMS.every((t) => t.name.trim() !== ""));
check("every team logo is undefined", TEAMS.every((t) => t.logo === undefined));
check("crestStatus known team is text-fallback", crestStatus("T024") === "text-fallback");
check("crestStatus unknown team is unknown-team", crestStatus("T999") === "unknown-team");
check("logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("logoFor returns undefined for an unknown team", logoFor("T999") === undefined);

// --- 6. Safety tripwires ---
throws("matchProb throws on every call", () => matchProb(1500, 1500));
const componentFiles = ["app/components/MatchCard.tsx", "app/components/PortalMatchday.tsx", "app/components/LiveTicker.tsx"];
for (const rel of componentFiles) {
  const src = readFileSync(path.join(process.cwd(), rel), "utf8");
  // Strip line comments: the Step 1 header notes mention matchProb by name.
  const code = src
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
  check(`${rel} no longer imports/calls matchProb`, !code.includes("matchProb"));
  check(`${rel} no longer imports lib/model`, !code.includes("lib/model"));
}

console.log(failures === 0 ? "\nstep1-checks: ALL PASS" : `\nstep1-checks: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
