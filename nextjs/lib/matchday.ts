// Step 3 — P2 list ordering + matchday grouping (r2 §5 Step 3, §2.2).
// Pure helpers over the frozen Fixture list; no data is read or invented
// here. All displayed dates are Beijing time (Asia/Shanghai, B5): the
// matchday key and title are derived from the frozen kickoff_time with an
// explicit timeZone, so the grouping never depends on the visitor's or the
// build machine's timezone. Chinese dates have no DST, but the explicit
// timeZone is still required by the B5 audit (see scripts/step2-checks.ts).
import type { Fixture } from "./fixtures.ts";

/** Beijing date key "YYYY-MM-DD" for one frozen kickoff ISO time. */
const DATE_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function beijingDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`beijingDateKey: invalid ISO time ${JSON.stringify(iso)}`);
  return DATE_KEY.format(d);
}

/** Matchday group title, e.g. "12月3日周四" (Beijing date of kickoff). */
const TITLE = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "long",
  day: "numeric",
  weekday: "short",
});

export function formatMatchdayTitle(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`formatMatchdayTitle: invalid ISO time ${JSON.stringify(iso)}`);
  return TITLE.format(d);
}

/**
 * Compare two official sporttery numbers ("001", "010", ...). Numeric when
 * both parse as integers (so "002" < "010"), lexicographic otherwise; the
 * match_id breaks ties so the order is total and stable.
 */
export function compareSportteryNumber(a: string, b: string): number {
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) {
    const na = Number.parseInt(a, 10);
    const nb = Number.parseInt(b, 10);
    if (na !== nb) return na - nb;
    return 0;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sort fixtures by sporttery number (体彩编号); ties break by match_id. */
export function sortFixtures(fixtures: Fixture[]): Fixture[] {
  return [...fixtures].sort((x, y) => {
    const byNumber = compareSportteryNumber(x.sporttery_number, y.sporttery_number);
    return byNumber !== 0 ? byNumber : x.match_id < y.match_id ? -1 : x.match_id > y.match_id ? 1 : 0;
  });
}

export interface MatchdayGroup {
  /** Beijing date key, e.g. "2026-12-03". */
  key: string;
  /** Group title, e.g. "12月3日周四". */
  title: string;
  fixtures: Fixture[];
}

/**
 * Group fixtures by Beijing matchday. Groups are chronological; fixtures
 * inside a group are sorted by sporttery number. An empty list yields no
 * groups (the page renders the DATA_NOT_READY empty state instead).
 */
export function groupFixturesByMatchday(fixtures: Fixture[]): MatchdayGroup[] {
  const sorted = sortFixtures(fixtures);
  const groups = new Map<string, MatchdayGroup>();
  for (const f of sorted) {
    const key = beijingDateKey(f.kickoff_time);
    let g = groups.get(key);
    if (!g) {
      g = { key, title: formatMatchdayTitle(f.kickoff_time), fixtures: [] };
      groups.set(key, g);
    }
    g.fixtures.push(f);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
