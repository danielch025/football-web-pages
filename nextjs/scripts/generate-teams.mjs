#!/usr/bin/env node
// One-off generator for the 184-team crest map (Step 1, r2 §2.2).
// Source: football-web/data/processed/team_registry.csv (read-only).
// Emits nextjs/lib/teams.ts: team_id + canonical name + logo: undefined for
// every team. No team has a confirmed logo source (API-Sports
// media.api-sports.io must NOT be inherited), so Crest renders the team-name
// text fallback for all 184 teams.
// NOTE: the map carries ONLY team_id + display name for crest fallback. It
// deliberately does NOT embed league membership or season validity — the
// match_id validation registry stays server-side only
// (match_detail_contract.json routing note).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CSV =
  "/home/hatch/workspace/github-selection/football-web/data/processed/team_registry.csv";
const OUT = join(HERE, "..", "lib", "teams.ts");

const raw = readFileSync(CSV);
const csvSha = createHash("sha256").update(raw).digest("hex");

const lines = raw.toString("utf8").trim().split("\n");
const header = lines[0].split(",");
if (header[0] !== "team_id" || header[1] !== "canonical") {
  throw new Error(`unexpected registry header: ${lines[0]}`);
}
const teams = [];
for (const line of lines.slice(1)) {
  // canonical names contain commas in a few cases ("1. FC Heidenheim 1846"
  // has none, but parse defensively: team_id is first, seasons last).
  const parts = line.split(",");
  const team_id = parts[0];
  const seasons = parts[parts.length - 1];
  const canonical = parts.slice(1, parts.length - 3).join(",").trim();
  if (!/^T\d{3}$/.test(team_id) || !canonical) {
    throw new Error(`bad registry row: ${line}`);
  }
  teams.push({ team_id, name: canonical, _seasons: seasons });
}
teams.sort((a, b) => a.team_id.localeCompare(b.team_id));
if (teams.length !== 184) throw new Error(`expected 184 teams, got ${teams.length}`);
const ids = new Set(teams.map((t) => t.team_id));
if (ids.size !== 184) throw new Error("duplicate team_id in registry");
for (let n = 1; n <= 184; n++) {
  if (!ids.has(`T${String(n).padStart(3, "0")}`)) {
    throw new Error(`missing team_id T${String(n).padStart(3, "0")}`);
  }
}

const entries = teams
  .map(
    (t) =>
      `  { team_id: "${t.team_id}", name: ${JSON.stringify(t.name)}, logo: undefined },`,
  )
  .join("\n");

const ts = `// GENERATED — do not hand-edit. Regenerate with scripts/generate-teams.mjs.
// Source: football-web/data/processed/team_registry.csv
// (SHA-256 ${csvSha}).
// 184-team crest map (r2 §2.2, Step 1; extended 2026-12-03 to 129 teams, 2026-12-25 fast lane to 183 teams,
// 2026-12-25 follow-up to 184 teams (T184 Lincoln Red Imps) /
// 21 leagues for the supplementary Elo (Stage-1 + 2026-12-25 fast lane + follow-up): every team has logo: undefined —
// no team has a confirmed logo source (API-Sports media.api-sports.io must
// NOT be inherited). Crest renders the team-name text fallback for all 184.
// This map carries ONLY team_id + display name for crest fallback. It does
// NOT embed league membership or season validity — the match_id validation
// registry stays server-side only (match_detail_contract.json routing note).
export interface TeamEntry {
  team_id: string;
  name: string;
  logo: undefined;
}

export const TEAMS: TeamEntry[] = [
${entries}
];

export const TEAM_COUNT = 184;

export function teamById(teamId: string): TeamEntry | undefined {
  return TEAMS.find((t) => t.team_id === teamId);
}

/** Crest status for a team id: every known team is text-fallback (no logo). */
export function crestStatus(teamId: string): "text-fallback" | "unknown-team" {
  return teamById(teamId) ? "text-fallback" : "unknown-team";
}
`;
writeFileSync(OUT, ts, "utf8");
console.log(`wrote ${OUT} (${teams.length} teams, registry SHA ${csvSha.slice(0, 16)}…)`);
