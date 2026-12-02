// Step 3 unit checks (run: node scripts/step3-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the /matches/ list
// page source (frozen data only, no invented fixtures), the matchday
// sort/group helpers (real module, synthetic fixtures built ONLY through
// the real adapter from contract-example shapes — never rendered, never
// written to frozen data), PortalMatchday / LiveTicker / MatchCard Chinese
// copy (no base leftovers), safety stubs, frozen SHAs, B5 for the new code,
// and the post-build out/ checks (empty state, no fixture links, unknown
// slug has no page, compat page present).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFrozenData, validateMatchId } from "../lib/contracts.ts";
import { statusEntryToFixture } from "../lib/fixtures.ts";
import {
  beijingDateKey,
  compareSportteryNumber,
  formatMatchdayTitle,
  groupFixturesByMatchday,
  sortFixtures,
} from "../lib/matchday.ts";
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
const shaOf = (rel: string): string =>
  createHash("sha256").update(readFileSync(path.join(root, rel))).digest("hex");
const stripComments = (src: string): string =>
  src
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");

// --- 1. /matches/ page source: frozen data only ---
const pageSrc = read("app/matches/page.tsx");
check("matches page exists and imports getFrozenData", pageSrc.includes("getFrozenData"));
check("matches page imports groupFixturesByMatchday", pageSrc.includes("groupFixturesByMatchday"));
check("matches page renders LiveTicker", pageSrc.includes("<LiveTicker"));
check("matches page renders PortalMatchday", pageSrc.includes("<PortalMatchday"));
check("matches page hides the self link (showAllLink={false})", pageSrc.includes("showAllLink={false}"));
check("matches page shows DATA_NOT_READY copy", pageSrc.includes("官方在售清单暂未接通"));
check("matches page shows the frozen reason", pageSrc.includes("status.reason"));
check("matches page shows the on-sale count from frozen data", pageSrc.includes("在售 {fixtures.length} 场"));
check("matches page has no matchProb", !stripComments(pageSrc).includes("matchProb"));
check("matches page does not import lib/model", !stripComments(pageSrc).includes("lib/model"));
for (const invented of ["伯恩茅斯", "布伦特福德", "ENG1:2026-27", "体彩 001", "1.80", "3.40"]) {
  check(`matches page contains no invented fixture data (${invented})`, !pageSrc.includes(invented));
}

// --- 2. matchday helpers: sort / group / Beijing dates (real adapter) ---
const mkEntry = (
  match_id: string,
  league: string,
  homeId: string,
  homeName: string,
  awayId: string,
  awayName: string,
  number: string,
  kickoff: string,
  cutoff: string | null,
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
    official_odds: null,
    official_handicap_line: null,
    sale_cutoff: cutoff,
  },
  probabilities: null,
  availability_status: "ON_SALE",
});
const toFixture = (e: unknown) => statusEntryToFixture(e, validateMatchId);
const fxA = toFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "010", "2026-12-03T20:00:00Z", "2026-12-03T19:30:00Z"),
);
const fxB = toFixture(
  mkEntry("ESP1:2026-27:T001:T002", "ESP1", "T001", "皇家马德里", "T002", "巴塞罗那", "002", "2026-12-02T15:59:59Z", null),
);
const fxC = toFixture(
  mkEntry("FRA1:2026-27:T010:T011", "FRA1", "T010", "巴黎圣日耳曼", "T011", "马赛", "001", "2026-12-02T16:00:00Z", "2026-12-02T23:30:00Z"),
);
const fxD = toFixture(
  mkEntry("ESP1:2026-27:T003:T004", "ESP1", "T003", "皇家社会", "T004", "塞维利亚", "003", "2026-12-02T18:00:00Z", null),
);
const fxE = toFixture(
  mkEntry("ITA1:2026-27:T005:T006", "ITA1", "T005", "国际米兰", "T006", "AC米兰", "001", "2026-12-03T21:00:00Z", null),
);
check("compareSportteryNumber numeric (002 < 010)", compareSportteryNumber("002", "010") < 0);
check("compareSportteryNumber numeric (010 > 002)", compareSportteryNumber("010", "002") > 0);
check("compareSportteryNumber equal", compareSportteryNumber("001", "001") === 0);
check("compareSportteryNumber non-numeric falls back to lexicographic", compareSportteryNumber("A", "B") < 0);
check(
  "sortFixtures orders by sporttery number",
  sortFixtures([fxA, fxB, fxC]).map((f) => f.sporttery_number).join(",") === "001,002,010",
);
check(
  "sortFixtures breaks number ties by match_id",
  sortFixtures([fxE, fxC]).map((f) => f.match_id).join(",") === "FRA1:2026-27:T010:T011,ITA1:2026-27:T005:T006",
);
check("beijingDateKey 15:59:59Z stays 2026-12-02", beijingDateKey("2026-12-02T15:59:59Z") === "2026-12-02");
check("beijingDateKey 16:00:00Z rolls to 2026-12-03 (midnight rollover)", beijingDateKey("2026-12-02T16:00:00Z") === "2026-12-03");
check("beijingDateKey 20:00:00Z Dec 3 is 2026-12-04", beijingDateKey("2026-12-03T20:00:00Z") === "2026-12-04");
check("formatMatchdayTitle 2026-12-03 is 12月3日周四", formatMatchdayTitle("2026-12-02T16:00:00Z") === "12月3日周四");
check("formatMatchdayTitle 2026-12-02 is 12月2日周三", formatMatchdayTitle("2026-12-02T15:59:59Z") === "12月2日周三");
throws("beijingDateKey rejects invalid ISO", () => beijingDateKey("tomorrow"));
throws("formatMatchdayTitle rejects invalid ISO", () => formatMatchdayTitle("tomorrow"));
const groups = groupFixturesByMatchday([fxA, fxB, fxC, fxD, fxE]);
check("groupFixturesByMatchday yields 3 groups", groups.length === 3, `${groups.length}`);
check(
  "groups are chronological (Beijing dates)",
  groups.map((g) => g.key).join(",") === "2026-12-02,2026-12-03,2026-12-04",
);
check("group 2026-12-02 has only B", groups[0].fixtures.map((f) => f.match_id).join(",") === "ESP1:2026-27:T001:T002");
check(
  "group 2026-12-03 is C then D (sorted by number)",
  groups[1].fixtures.map((f) => f.match_id).join(",") === "FRA1:2026-27:T010:T011,ESP1:2026-27:T003:T004",
);
check(
  "group 2026-12-04 is E then A (001 before 010)",
  groups[2].fixtures.map((f) => f.match_id).join(",") === "ITA1:2026-27:T005:T006,ENG1:2026-27:T024:T027",
);
check("group titles are Beijing weekday titles", groups.map((g) => g.title).join("|") === "12月2日周三|12月3日周四|12月4日周五");
check("groupFixturesByMatchday([]) yields no groups", groupFixturesByMatchday([]).length === 0);

// --- 3. PortalMatchday: Chinese copy, no base leftovers ---
const pmSrc = read("app/components/PortalMatchday.tsx");
for (const gone of ["/leagues/", "/guide/", "See all predictions", "No matches are scheduled yet", "Explore the leagues", "How to read", "Read the simple guide", "See why", "means the model expects", "always add up to 100%", "not a promise"]) {
  check(`PortalMatchday no longer contains ${JSON.stringify(gone)}`, !pmSrc.includes(gone));
}
for (const want of ["查看全部在售", "三个结果", "最可能 ≠ 一定", "当前没有在售比赛", "平局", "在售", "截止", "截止时间未冻结", "查看详情", "暂无冻结概率"]) {
  check(`PortalMatchday contains ${JSON.stringify(want)}`, pmSrc.includes(want));
}
check("PortalMatchday has showAllLink prop (default true)", pmSrc.includes("showAllLink = true"));
check("PortalMatchday has emptyState prop", pmSrc.includes("emptyState"));
check("PortalMatchday rows show sale_cutoff", pmSrc.includes("fixture.sale_cutoff"));
check("PortalMatchday rows use Kickoff time style for kickoff and cutoff", (pmSrc.match(/style="time"/g) ?? []).length === 2);
check("PortalMatchday no longer imports/calls matchProb", !stripComments(pmSrc).includes("matchProb"));
check("PortalMatchday no longer imports lib/model", !stripComments(pmSrc).includes("lib/model"));

// --- 4. LiveTicker: schedule strip, not a live-score stream ---
const ltSrc = read("app/components/LiveTicker.tsx");
check("LiveTicker label is 赛程滚动条", ltSrc.includes("赛程滚动条"));
check("LiveTicker no longer says Forecast stream", !ltSrc.includes("Forecast stream"));
check("LiveTicker aria-label is Chinese", ltSrc.includes('aria-label="在售赛程与冻结概率"'));
check("LiveTicker pause button says 暂停", ltSrc.includes('"暂停"'));
check("LiveTicker resume button says 继续", ltSrc.includes('"继续"'));
check("LiveTicker no longer contains Pause/Resume", !ltSrc.includes('"Pause"') && !ltSrc.includes('"Resume"'));
check("LiveTicker returns null on an empty list", ltSrc.includes("fixtures.length === 0") && ltSrc.includes("return null"));

// --- 5. MatchCard: Chinese labels (Step 1 leftover, r2 §2.2) ---
const mcSrc = read("app/components/MatchCard.tsx");
for (const want of ["主胜", "平局", "客胜"]) {
  check(`MatchCard label is ${want}`, mcSrc.includes(`<small>${want}</small>`));
}
for (const gone of ["Home win", "Draw", "Away win", "Estimated chances for each result"]) {
  check(`MatchCard no longer contains ${JSON.stringify(gone)}`, !mcSrc.includes(gone));
}
check("MatchCard aria-label is Chinese", mcSrc.includes("各结果冻结概率"));

// --- 6. Safety stubs + frozen SHAs (re-asserted) ---
throws("matchProb still throws on every call", () => matchProb(1500, 1500));
check("logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("logoFor returns undefined for an unknown team", logoFor("T999") === undefined);
const manifest = JSON.parse(read("data/batch_manifest.json")) as {
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const shaOfRepo = (rel: string): string =>
  createHash("sha256").update(readFileSync(path.join(root, "..", rel))).digest("hex");
check("status.json SHA matches batch manifest", shaOfRepo("data/status.json") === manifest.status_sha256);
for (const c of manifest.contracts) {
  check(`${c.file} SHA matches batch manifest`, shaOfRepo(c.file) === c.sha256);
}
const frozen = getFrozenData();
check("frozen list is still empty (0 on-sale matches)", frozen.fixtures.length === 0);
check("frozen status is still DATA_NOT_READY", frozen.status.status === "DATA_NOT_READY");

// --- 7. B5: new code pins Beijing time ---
const mdSrc = read("lib/matchday.ts");
check(
  "matchday.ts has exactly 2 DateTimeFormat call sites",
  [...mdSrc.matchAll(/new Intl\.DateTimeFormat\(/g)].length === 2,
);
for (const m of mdSrc.matchAll(/new Intl\.DateTimeFormat\(([^)]*)\)/g)) {
  check("matchday.ts DateTimeFormat pins Asia/Shanghai", m[1].includes('timeZone: "Asia/Shanghai"'), m[0].slice(0, 80));
}
check("matchday.ts has no toLocaleDateString/toLocaleTimeString", !/toLocale(Date|Time)String/.test(mdSrc));
check("matches page has no DateTimeFormat (delegates to helpers/components)", !/new Intl\.DateTimeFormat/.test(pageSrc));
check("matches page has no toLocaleDateString/toLocaleTimeString", !/toLocale(Date|Time)String/.test(pageSrc));

// --- 8. Post-build out/ checks (run after npm run build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "matches", "index.html"))) {
  skip("out/ checks", "no /matches/ build output yet — run after npm run build");
} else {
  const matchesHtml = read("out/matches/index.html");
  // React inserts <!-- --> between JSX text and expressions in the static
  // HTML (e.g. "在售 <!-- -->0<!-- --> 场"); strip them for text-content
  // assertions — the rendered text is unaffected.
  const matchesText = matchesHtml.replace(/<!-- -->/g, "");
  check("built /matches/ page exists", true);
  check("built /matches/ shows 在售比赛", matchesText.includes("在售比赛"));
  check("built /matches/ shows DATA_NOT_READY", matchesText.includes("DATA_NOT_READY"));
  check(
    "built /matches/ shows the frozen reason",
    matchesText.includes("B2 sporttery list unreachable / B10 automation permission pending"),
  );
  check("built /matches/ shows 在售 0 场", matchesText.includes("在售 0 场"));
  check("built /matches/ shows the frozen date", matchesText.includes("数据日期：2026-12-02"));
  check("built /matches/ footer shows frozen batch disclosure", matchesText.includes("冻结批次"));
  const matchHrefs = [...matchesHtml.matchAll(/href="(\/football-web-pages\/match\/[^"]*)"/g)].map((m) => m[1]);
  check(
    "built /matches/ links to no match page (0 fixtures, no dangling slugs)",
    matchHrefs.every((h) => h === "/football-web-pages/match/"),
    matchHrefs.length ? `found: ${matchHrefs.join(", ")}` : "only the fixed /match/ entry (nav/footer)",
  );
  check("built /matches/ has no LiveTicker markup (empty list renders null)", !matchesHtml.includes("live-ticker"));
  check("built /matches/ has no invented fixture rows", !matchesHtml.includes("portal-match-list"));
  check("built /matches/ nav highlights 在售", matchesHtml.includes("is-active") && matchesHtml.includes("/football-web-pages/matches/"));
  check("built /matches/ has no Google Fonts URLs", !/fonts\.g(oogleapis|static)\.com/.test(matchesHtml));
  check("compat matches.html is still in out/", existsSync(path.join(outDir, "matches.html")));
  check(
    "compat matches.html still points to /matches/",
    read("out/matches.html").includes("/football-web-pages/matches/"),
  );
  const matchDir = existsSync(path.join(outDir, "match")) ? readdirSync(path.join(outDir, "match")) : [];
  check(
    "out/match/ has only the fixed entry files (no slug pages for unlisted ids)",
    matchDir.sort().join(",") === "index.html,index.txt",
    matchDir.join(","),
  );  check("built index.html still renders", read("out/index.html").includes("足球预测"));
  check("built /match/ fixed entry still renders", read("out/match/index.html").includes("单场详情"));
}

console.log(`\nstep3 checks: ${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`}${skipped ? ` (${skipped} skipped)` : ""}`);
process.exit(failures === 0 ? 0 : 1);
