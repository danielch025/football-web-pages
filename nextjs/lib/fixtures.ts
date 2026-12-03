// Step 1 — jingcai Fixture (r2 §5 Step 1).
// Replaces the Step 0 base shapes (which carried Elo and called lib/model).
// A Fixture is built ONLY from a status.json on-sale entry (the official
// on-sale list). No Elo, no re-derived probabilities: probabilities come
// from the frozen entry itself, and are null when the frozen entry carries
// none. Replay data, ESPN schedules and stale lists are never fixtures.
//
// Adapter contract (expected status.json match-entry shape, from
// src/match_detail.py decide_state() + status.json fields_checked):
//   {
//     "match_id": "ENG1:2026-27:T024:T027",            // internal id, required
//     "league": "ENG1" | { "id": "ENG1", "name": "英超" },
//     "teams": { "home": { "team_id": "T024", "name": "伯恩茅斯" },
//                "away": { "team_id": "T027", "name": "布伦特福德" } },
//     "kickoff_time": "2026-12-03T20:00:00Z",          // ISO, required
//     "on_sale": true,                                 // must be true
//     "official": {
//       "sporttery_number": "001",                     // required, non-null
//       "official_odds": { "home": 1.80, "draw": 3.40, "away": 4.20 } | null,
//       "official_handicap_line": "-0.5" | null,
//       "sale_cutoff": "2026-12-03T19:30:00Z" | null
//     },
//     "probabilities": { ... } | null,                 // frozen probs, optional
//     "updated_at": ... | null,
//     "availability_status": "..." | null
//   }
// Any entry that fails these checks throws: the build fails closed instead
// of silently dropping a match or showing a half-valid fixture. This shape
// has NOT yet been verified against a real on-sale entry (the current frozen
// list is empty, status DATA_NOT_READY); the first real DATA_READY entry is
// the verification point — if its shape differs, the adapter (not the data)
// must be fixed.
export type LeagueCode =
  | "ENG1"
  | "ESP1"
  | "ITA1"
  | "GER1"
  | "FRA1"
  | "NED1"
  | "GER2"
  | "NOR1"
  | "ENG2";

export const LEAGUE_CODES: readonly LeagueCode[] = [
  "ENG1",
  "ESP1",
  "ITA1",
  "GER1",
  "FRA1",
  "NED1",
  "GER2",
  "NOR1",
  "ENG2",
];

/** Display names for the nine leagues (standard Chinese names, not data).
 * Extended 2026-12-03 for the Stage-1 supplementary Elo: NED1 Eredivisie
 * （荷甲）, GER2 2. Bundesliga （德乙）, NOR1 Eliteserien （挪超）, ENG2
 * Championship （英冠）. */
export const LEAGUE_NAMES: Record<LeagueCode, string> = {
  ENG1: "英超",
  ESP1: "西甲",
  ITA1: "意甲",
  GER1: "德甲",
  FRA1: "法甲",
  NED1: "荷甲",
  GER2: "德乙",
  NOR1: "挪超",
  ENG2: "英冠",
};

/** One win/draw/lose probability triple (pure numbers, sum ≈ 1). */
export interface WdlProb {
  home: number;
  draw: number;
  away: number;
}

/**
 * Frozen WDL probability tracks (match_detail_contract.json
 * five_plays_layout.win_draw_lose). M0 is the pure-model track; M1 is
 * market-implied; M2/M3 are fusion tracks. The four tracks are recorded
 * and shown separately — never mixed into one number.
 */
export interface FrozenWdlTracks {
  pure_model: WdlProb; // M0
  market_implied: WdlProb | null; // M1
  fusion_50_50: WdlProb | null; // M2
  fusion_22_78: WdlProb | null; // M3
}

export interface FrozenProbabilities {
  wdl: FrozenWdlTracks;
  score_top1: { score: string; p: number } | null;
  score_top3: Array<{ score: string; p: number }>;
  total_goals_top: { band: string; p: number } | null;
  half_full_top: { half_full: string; p: number } | null;
}

export interface JingcaiTeam {
  team_id: string;
  name: string;
}

export interface Fixture {
  /** Internal match id, {LEAGUE}:{season}:{home_id}:{away_id}. */
  match_id: string;
  /**
   * URL slug for /match/[slug]/ — the match_id itself. Colons are valid
   * path-segment characters (RFC 3986 pchar); the build writes the file
   * under out/match/<match_id>/ and links use encodeURIComponent, which
   * GitHub Pages decodes back to the same file. Verified by the Step 1
   * colon mechanism probe (see STEP1_COMPLETION_REPORT.md).
   */
  slug: string;
  /** Official on-sale number, e.g. "001". Never derived from the internal id. */
  sporttery_number: string;
  league: { id: LeagueCode; name: string };
  home: JingcaiTeam;
  away: JingcaiTeam;
  /** ISO kickoff time. Rendered in Beijing time (Asia/Shanghai). */
  kickoff_time: string;
  on_sale: boolean;
  /** Official sporttery decimal odds (体彩赔率), or null when not frozen. */
  official_odds: WdlProb | null;
  official_handicap_line: string | null;
  /** ISO sale cutoff, or null when not frozen. */
  sale_cutoff: string | null;
  availability_status: string | null;
  /** Frozen probabilities, or null when the entry carries none. */
  probabilities: FrozenProbabilities | null;
}

function fail(msg: string): never {
  throw new Error(`status.json match entry rejected: ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function reqString(
  obj: Record<string, unknown>,
  key: string,
  where: string,
): string {
  const v = obj[key];
  if (typeof v !== "string" || v === "") fail(`${where}.${key} must be a non-empty string`);
  return v as string;
}

function optString(obj: Record<string, unknown>, key: string, where: string): string | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") fail(`${where}.${key} must be a string or null`);
  return v;
}

function optWdl(obj: unknown, where: string): WdlProb | null {
  if (obj === null || obj === undefined) return null;
  if (!isRecord(obj)) fail(`${where} must be an object {home,draw,away} or null`);
  const out: WdlProb = { home: NaN, draw: NaN, away: NaN };
  for (const k of ["home", "draw", "away"] as const) {
    const v = obj[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      fail(`${where}.${k} must be a finite number`);
    }
    out[k] = v;
  }
  return out;
}

function optProbTriple(obj: unknown, where: string): WdlProb | null {
  const w = optWdl(obj, where);
  if (w === null) return null;
  for (const k of ["home", "draw", "away"] as const) {
    if (w[k] < 0 || w[k] > 1) fail(`${where}.${k} must be a probability in [0,1]`);
  }
  const sum = w.home + w.draw + w.away;
  if (Math.abs(sum - 1) > 0.02) {
    fail(`${where} must sum to 1 (got ${sum.toFixed(4)})`);
  }
  return w;
}

function parseProbabilities(raw: unknown, where: string): FrozenProbabilities | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) fail(`${where}.probabilities must be an object or null`);
  const wdlRaw = raw.wdl;
  if (!isRecord(wdlRaw)) fail(`${where}.probabilities.wdl is required when probabilities is present`);
  const pure = optProbTriple(wdlRaw.pure_model, `${where}.probabilities.wdl.pure_model`);
  if (pure === null) fail(`${where}.probabilities.wdl.pure_model (M0) is required`);
  const top3Raw = raw.score_top3;
  let top3: Array<{ score: string; p: number }> = [];
  if (top3Raw !== null && top3Raw !== undefined) {
    if (!Array.isArray(top3Raw)) fail(`${where}.probabilities.score_top3 must be an array`);
    top3 = top3Raw.map((e, i) => {
      if (!isRecord(e) || typeof e.score !== "string" || typeof e.p !== "number") {
        fail(`${where}.probabilities.score_top3[${i}] must be {score, p}`);
      }
      return { score: e.score, p: e.p };
    });
  }
  const top1Raw = raw.score_top1;
  const top1 =
    top1Raw === null || top1Raw === undefined
      ? null
      : isRecord(top1Raw) && typeof top1Raw.score === "string" && typeof top1Raw.p === "number"
        ? { score: top1Raw.score, p: top1Raw.p }
        : fail(`${where}.probabilities.score_top1 must be {score, p} or null`);
  const tgRaw = raw.total_goals_top;
  const tg =
    tgRaw === null || tgRaw === undefined
      ? null
      : isRecord(tgRaw) && typeof tgRaw.band === "string" && typeof tgRaw.p === "number"
        ? { band: tgRaw.band, p: tgRaw.p }
        : fail(`${where}.probabilities.total_goals_top must be {band, p} or null`);
  const hfRaw = raw.half_full_top;
  const hf =
    hfRaw === null || hfRaw === undefined
      ? null
      : isRecord(hfRaw) && typeof hfRaw.half_full === "string" && typeof hfRaw.p === "number"
        ? { half_full: hfRaw.half_full, p: hfRaw.p }
        : fail(`${where}.probabilities.half_full_top must be {half_full, p} or null`);
  return {
    wdl: {
      pure_model: pure,
      market_implied: optProbTriple(wdlRaw.market_implied, `${where}.probabilities.wdl.market_implied`),
      fusion_50_50: optProbTriple(wdlRaw.fusion_50_50, `${where}.probabilities.wdl.fusion_50_50`),
      fusion_22_78: optProbTriple(wdlRaw.fusion_22_78, `${where}.probabilities.wdl.fusion_22_78`),
    },
    score_top1: top1,
    score_top3: top3,
    total_goals_top: tg,
    half_full_top: hf,
  };
}

/**
 * Adapt one status.json match entry to a Fixture. Strict: any missing or
 * malformed required field throws and fails the build (fail-closed).
 * `validateId` is injected so the adapter stays pure: it must accept the
 * match_id format check from lib/contracts.ts (which mirrors
 * src/match_detail.py validate_match_id, minus the server-side registry
 * membership check — membership is enforced by frozen-list membership).
 */
export function statusEntryToFixture(
  entry: unknown,
  validateId: (raw: string) => { ok: true; id: string } | { ok: false; reason: string },
): Fixture {
  if (!isRecord(entry)) fail("entry must be an object");
  const where = `match ${JSON.stringify(entry.match_id ?? null)}`;

  const matchId = reqString(entry, "match_id", where);
  const checked = validateId(matchId);
  if (!checked.ok) fail(`match_id ${JSON.stringify(matchId)} invalid: ${checked.reason}`);
  const idParts = matchId.split(":");
  const leagueCode = idParts[0] as LeagueCode;
  const homeId = idParts[2];
  const awayId = idParts[3];

  // League: string code, or {id, name}.
  let league: Fixture["league"];
  const leagueRaw = entry.league;
  if (typeof leagueRaw === "string") {
    if (!(LEAGUE_CODES as readonly string[]).includes(leagueRaw)) {
      fail(`${where}.league has unknown code ${JSON.stringify(leagueRaw)}`);
    }
    league = { id: leagueRaw as LeagueCode, name: LEAGUE_NAMES[leagueRaw as LeagueCode] };
  } else if (isRecord(leagueRaw) && typeof leagueRaw.id === "string") {
    if (!(LEAGUE_CODES as readonly string[]).includes(leagueRaw.id)) {
      fail(`${where}.league.id has unknown code ${JSON.stringify(leagueRaw.id)}`);
    }
    league = {
      id: leagueRaw.id as LeagueCode,
      name:
        typeof leagueRaw.name === "string" && leagueRaw.name !== ""
          ? leagueRaw.name
          : LEAGUE_NAMES[leagueRaw.id as LeagueCode],
    };
  } else {
    fail(`${where}.league must be a league code string or {id, name}`);
  }
  if (league.id !== leagueCode) {
    fail(`${where}.league (${league.id}) does not match match_id league (${leagueCode})`);
  }

  // Teams: {home: {team_id, name}, away: {...}}; ids must match match_id.
  const teamsRaw = entry.teams;
  if (!isRecord(teamsRaw)) fail(`${where}.teams must be {home, away}`);
  const readTeam = (side: string): JingcaiTeam => {
    const t = teamsRaw[side];
    if (!isRecord(t)) fail(`${where}.teams.${side} must be {team_id, name}`);
    const teamId = reqString(t, "team_id", `${where}.teams.${side}`);
    const name = reqString(t, "name", `${where}.teams.${side}`);
    return { team_id: teamId, name };
  };
  const home = readTeam("home");
  const away = readTeam("away");
  if (home.team_id !== homeId || away.team_id !== awayId) {
    fail(
      `${where}.teams ids (${home.team_id}/${away.team_id}) do not match ` +
        `match_id teams (${homeId}/${awayId})`,
    );
  }
  if (home.team_id === away.team_id) fail(`${where}: home and away team ids are identical`);

  const kickoff = reqString(entry, "kickoff_time", where);
  if (Number.isNaN(Date.parse(kickoff))) fail(`${where}.kickoff_time is not a valid ISO time`);

  if (entry.on_sale !== true) {
    fail(`${where}.on_sale must be true (the frozen list is the on-sale list)`);
  }

  const official = entry.official;
  if (!isRecord(official)) fail(`${where}.official must be an object`);
  const sportteryNumber = official.sporttery_number;
  if (typeof sportteryNumber !== "string" || sportteryNumber === "") {
    fail(`${where}.official.sporttery_number is required (identity rule: no official number, no match shown)`);
  }
  const officialOdds = optWdl(official.official_odds, `${where}.official.official_odds`);
  if (officialOdds !== null) {
    for (const k of ["home", "draw", "away"] as const) {
      if (officialOdds[k] <= 0) fail(`${where}.official.official_odds.${k} must be a positive decimal odd`);
    }
  }
  const handicap = optString(official, "official_handicap_line", `${where}.official`);
  const cutoff = optString(official, "sale_cutoff", `${where}.official`);
  if (cutoff !== null && Number.isNaN(Date.parse(cutoff))) {
    fail(`${where}.official.sale_cutoff is not a valid ISO time`);
  }

  return {
    match_id: matchId,
    slug: matchId,
    sporttery_number: sportteryNumber,
    league,
    home,
    away,
    kickoff_time: kickoff,
    on_sale: true,
    official_odds: officialOdds,
    official_handicap_line: handicap,
    sale_cutoff: cutoff,
    availability_status: optString(entry, "availability_status", where),
    probabilities: parseProbabilities(entry.probabilities, where),
  };
}
