// Step 4 unit checks (run: node scripts/step4-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the five-play
// market builder (real adapter, contract-example shapes — synthetic
// entries only, never rendered, never written to frozen data), the
// reworked MatchOddsChecker (Chinese, decimal only, five plays with
// their own probabilities, no WDL-for-handicap substitution), the
// /match/[slug]/ page source (five-play sections, four WDL tracks kept
// separate, no invented data), safety stubs, frozen SHAs, B5 for the new
// code, and the post-build out/ checks (/match/ empty state, no slug
// pages, unknown slug has no page, compat page present).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFrozenData, validateMatchId } from "../lib/contracts.ts";
import { statusEntryToFixture } from "../lib/fixtures.ts";
import {
  buildFivePlayMarkets,
  fairOdds,
  formatFairOdds,
  formatPct,
} from "../lib/five-plays.ts";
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

// --- 1. five-play builder: full probabilities (real adapter) ---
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
    official_odds: { home: 1.8, draw: 3.4, away: 4.2 },
    official_handicap_line: "-0.5",
    sale_cutoff: "2026-12-03T19:30:00Z",
  },
  probabilities,
  availability_status: "ON_SALE",
});
const toFixture = (e: unknown) => statusEntryToFixture(e, validateMatchId);

const fullProbs = {
  wdl: {
    pure_model: { home: 0.45, draw: 0.28, away: 0.27 },
    market_implied: { home: 0.4, draw: 0.3, away: 0.3 },
    fusion_50_50: { home: 0.42, draw: 0.29, away: 0.29 },
    fusion_22_78: { home: 0.41, draw: 0.295, away: 0.295 },
  },
  score_top1: { score: "2:1", p: 0.12 },
  score_top3: [
    { score: "2:1", p: 0.12 },
    { score: "1:1", p: 0.1 },
    { score: "1:0", p: 0.09 },
  ],
  total_goals_top: { band: "2-3球", p: 0.42 },
  half_full_top: { half_full: "胜胜", p: 0.3 },
};
const fxFull = toFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-03T20:00:00Z", fullProbs),
);
const markets = buildFivePlayMarkets(fxFull);
check("five plays in contract order", markets.map((m) => m.id).join(",") === "win_draw_lose,handicap,score,total_goals,half_full");
check(
  "five play titles are Chinese",
  markets.map((m) => m.title).join(",") === "胜平负,让球,比分,总进球,半全场",
);
const wdl = markets[0];
check("WDL play has 3 options", wdl.options.length === 3, `${wdl.options.length}`);
check(
  "WDL option labels are 主胜/平局/客胜",
  wdl.options.map((o) => o.label).join(",") === "主胜,平局,客胜",
);
check("WDL home prob is M0 (0.45)", wdl.options[0].prob === 0.45);
check("WDL home prob is not M1 (0.40)", wdl.options[0].prob !== fullProbs.wdl.market_implied.home);
check("WDL draw prob is M0 (0.28)", wdl.options[1].prob === 0.28);
check("WDL draw prob is not M1 (0.30)", wdl.options[1].prob !== fullProbs.wdl.market_implied.draw);
check("WDL away prob is M0 (0.27)", wdl.options[2].prob === 0.27);
check("WDL away prob is not M1 (0.30)", wdl.options[2].prob !== fullProbs.wdl.market_implied.away);
check("WDL options all carry source 纯模型 M0", wdl.options.every((o) => o.source === "纯模型 M0"));
check("WDL play is not noData", wdl.noData === false);
check("WDL play is not researchOnly", wdl.researchOnly === false);
const handicap = markets[1];
check("handicap play has no options (no frozen handicap probability)", handicap.options.length === 0);
check("handicap play is noData", handicap.noData === true);
check("handicap play note says WDL prob is not substituted", handicap.note.includes("不用胜平负概率代替"));
const score = markets[2];
check("score play has 3 options (top1 deduped into top3)", score.options.length === 3, `${score.options.length}`);
check("score top1 is first (2:1, 0.12)", score.options[0].label === "2:1" && score.options[0].prob === 0.12);
check("score top3 order kept (1:1, 1:0)", score.options.map((o) => o.label).join(",") === "2:1,1:1,1:0");
check("score options all carry source 冻结矩阵", score.options.every((o) => o.source === "冻结矩阵"));
check("score play is not noData", score.noData === false);
const tg = markets[3];
check("total-goals play has 1 option", tg.options.length === 1);
check("total-goals top band is 2-3球 at 0.42", tg.options[0].label === "2-3球" && tg.options[0].prob === 0.42);
check("total-goals option source is 冻结矩阵", tg.options[0].source === "冻结矩阵");
const hf = markets[4];
check("half-full play has 1 option", hf.options.length === 1);
check("half-full top is 胜胜 at 0.30", hf.options[0].label === "胜胜" && hf.options[0].prob === 0.3);
check("half-full option source is research-only", hf.options[0].source === "研究模型（仅供参考）");
check("half-full play is researchOnly", hf.researchOnly === true);
check("half-full note names the research parameters", hf.note.includes("alpha_home=0.4594") && hf.note.includes("alpha_away=0.4397"));
check("fairOdds(0.5) is 2", fairOdds(0.5) === 2);
check("fairOdds(0.25) is 4", fairOdds(0.25) === 4);
check("fairOdds(1) is 1", fairOdds(1) === 1);
check("fairOdds(0) is null", fairOdds(0) === null);
check("fairOdds(-0.1) is null", fairOdds(-0.1) === null);
check("fairOdds(NaN) is null", fairOdds(NaN) === null);
check('formatFairOdds(0.5) is "2.00"', formatFairOdds(0.5) === "2.00");
check('formatFairOdds(0) is "—"', formatFairOdds(0) === "—");
check('formatPct(0.456) is "45.6%"', formatPct(0.456) === "45.6%");

// --- 2. five-play builder: null / partial probabilities, dedupe, adapter ---
const fxNull = toFixture(
  mkEntry("ESP1:2026-27:T001:T002", "ESP1", "T001", "皇家马德里", "T002", "巴塞罗那", "002", "2026-12-02T20:00:00Z", null),
);
const nullMarkets = buildFivePlayMarkets(fxNull);
check("null probabilities: all 5 plays are noData", nullMarkets.every((m) => m.noData));
check(
  "null probabilities: zero options in total",
  nullMarkets.reduce((n, m) => n + m.options.length, 0) === 0,
);
const partialProbs = {
  wdl: {
    pure_model: { home: 0.5, draw: 0.25, away: 0.25 },
    market_implied: null,
    fusion_50_50: null,
    fusion_22_78: null,
  },
  score_top1: null,
  score_top3: [],
  total_goals_top: null,
  half_full_top: null,
};
const fxPartial = toFixture(
  mkEntry("ITA1:2026-27:T005:T006", "ITA1", "T005", "国际米兰", "T006", "AC米兰", "003", "2026-12-03T21:00:00Z", partialProbs),
);
const partialMarkets = buildFivePlayMarkets(fxPartial);
check("partial: WDL still has 3 M0 options", partialMarkets[0].options.length === 3);
check("partial: WDL home prob is M0 (0.50)", partialMarkets[0].options[0].prob === 0.5);
check("partial: score is noData", partialMarkets[2].noData === true);
check("partial: total-goals is noData", partialMarkets[3].noData === true);
check("partial: half-full is noData", partialMarkets[4].noData === true);
const dedupeProbs = {
  wdl: {
    pure_model: { home: 0.4, draw: 0.3, away: 0.3 },
    market_implied: null,
    fusion_50_50: null,
    fusion_22_78: null,
  },
  score_top1: { score: "3:0", p: 0.08 },
  score_top3: [
    { score: "2:1", p: 0.12 },
    { score: "1:1", p: 0.1 },
    { score: "1:0", p: 0.09 },
  ],
  total_goals_top: null,
  half_full_top: null,
};
const fxDedupe = toFixture(
  mkEntry("GER1:2026-27:T007:T008", "GER1", "T007", "拜仁慕尼黑", "T008", "多特蒙德", "004", "2026-12-04T20:30:00Z", dedupeProbs),
);
const dedupeMarkets = buildFivePlayMarkets(fxDedupe);
check("dedupe: top1 outside top3 is included once (4 options)", dedupeMarkets[2].options.length === 4);
check("dedupe: top1 comes first (3:0)", dedupeMarkets[2].options[0].label === "3:0");
throws(
  "adapter still rejects a WDL track that does not sum to 1",
  () =>
    toFixture(
      mkEntry("FRA1:2026-27:T010:T011", "FRA1", "T010", "巴黎圣日耳曼", "T011", "马赛", "005", "2026-12-04T21:00:00Z", {
        wdl: {
          pure_model: { home: 0.2, draw: 0.2, away: 0.1 },
          market_implied: null,
          fusion_50_50: null,
          fusion_22_78: null,
        },
        score_top1: null,
        score_top3: [],
        total_goals_top: null,
        half_full_top: null,
      }),
    ),
);

// --- 3. MatchOddsChecker source: Chinese, decimal only, five plays ---
const checkerSrc = read("app/components/MatchOddsChecker.tsx");
for (const want of ["赔率检查器", "体彩赔率", "公平赔率", "隐含概率", "期望值", "五种玩法", "仅作数学核对", "无数据", "无法核对", "十进制"]) {
  check(`checker contains ${JSON.stringify(want)}`, checkerSrc.includes(want));
}
const checkerCode = stripComments(checkerSrc);
for (const gone of ["Fair odds", "bookmaker", "american", "fractional", "Kelly", "Add to parlay", "/tools/parlay", "OddsFormat", "isUpcoming", "fixtureId", "Half-Kelly", "EXPECTED VALUE", "IMPLIED / EDGE"]) {
  check(`checker no longer contains ${JSON.stringify(gone)}`, !checkerCode.includes(gone));
}
check("checker props are plays + fixtureLabel", checkerSrc.includes("plays: PlayMarket[]") && checkerSrc.includes("fixtureLabel: string"));
check("checker imports PlayMarket from lib/five-plays", checkerSrc.includes('from "@/lib/five-plays"'));
check("checker uses fairOdds/formatFairOdds/formatPct", checkerSrc.includes("fairOdds") && checkerSrc.includes("formatFairOdds") && checkerSrc.includes("formatPct"));
check("checker fair odds is 1 / p_模型 (fairOdds import, no 1/prob inline)", !/1 \/ (active|m)\.prob/.test(stripComments(checkerSrc)));
check("checker has no matchProb", !stripComments(checkerSrc).includes("matchProb"));
check("checker does not import lib/model", !stripComments(checkerSrc).includes("lib/model"));
check("checker shows the research-only footer for half-full", checkerSrc.includes("play.researchOnly") && checkerSrc.includes("仅供参考，不是正式推荐"));
check("checker input is decimal 体彩赔率 (min 1.02, step 0.01)", checkerSrc.includes('min="1.02"') && checkerSrc.includes('step="0.01"'));
check("checker has no format switcher", !checkerSrc.includes("Odds format") && !checkerSrc.includes("odds-seg"));

// --- 4. /match/[slug]/ page source: five plays, tracks separate ---
const slugSrc = read("app/match/[slug]/page.tsx");
check("slug page imports buildFivePlayMarkets", slugSrc.includes("buildFivePlayMarkets"));
check("slug page imports MatchOddsChecker", slugSrc.includes("MatchOddsChecker"));
check("slug page renders MatchOddsChecker with plays={markets}", slugSrc.includes("plays={markets}"));
check("slug page passes a fixture label", slugSrc.includes("fixtureLabel="));
check("slug page has a 五种玩法 section", slugSrc.includes("五种玩法（冻结）"));
for (const h of ["胜平负", "让球", "比分", "总进球", "半全场"]) {
  check(`slug page has a ${h} section`, slugSrc.includes(`<h3>${h}</h3>`));
}
for (const t of ["纯模型 M0", "市场隐含 M1", "融合 50/50 M2", "融合 22/78 M3"]) {
  check(`slug page lists WDL track ${t} separately`, slugSrc.includes(t));
}
check("slug page handicap says no WDL substitution", slugSrc.includes("不用胜平负概率代替"));
check("slug page half-full carries the research note", slugSrc.includes("仅供参考") && slugSrc.includes("不进主结算表"));
check("slug page shows 无数据 fallbacks", (slugSrc.match(/无数据/g) ?? []).length >= 5);
check("slug page keeps dynamicParams=false", slugSrc.includes("dynamicParams = false"));
// Step 4 probe finding (see STEP4_COMPLETION_REPORT.md §2): Next.js hands
// this dynamic param URL-encoded for colon-bearing slugs
// ("ENG1%3A2026-27%3AT024%3AT027"), so the page must decode exactly once
// before the frozen-list lookup — without it, every real single-match page
// rendered the not-found page (Step 1's probe only checked the file existed).
check("slug page decodes the URL-encoded slug once before lookup", slugSrc.includes("decodeURIComponent(rawSlug)"));
check("slug page 404s on an undecodable slug", slugSrc.includes("} catch {") && slugSrc.includes("notFound()"));
// M10 fix (2026-12-05): generateStaticParams enumerates the current batch
// PLUS the archived batches — settled single pages are now statically
// generated from the archived frozen files (SHA-verified), current batch
// first, deduped by slug. The old one-liner (fixtures.map only) no
// longer describes the enumeration.
check("slug page generateStaticParams enumerates fixtures", slugSrc.includes("getArchivedFixtures()") && slugSrc.includes("{ slug: f.slug }") && slugSrc.includes("{ slug: fixture.slug }") && slugSrc.includes("seen.has(f.slug)"));
check("slug page renders kickoff in Beijing time (Kickoff)", slugSrc.includes("<Kickoff iso={fixture.kickoff_time}"));
check("slug page has no matchProb", !stripComments(slugSrc).includes("matchProb"));
check("slug page does not import lib/model", !stripComments(slugSrc).includes("lib/model"));
for (const invented of ["伯恩茅斯", "布伦特福德", "ENG1:2026-27", "1.80", "3.40"]) {
  check(`slug page contains no invented fixture data (${invented})`, !slugSrc.includes(invented));
}

// --- 5. Safety stubs + frozen SHAs (re-asserted) ---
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

// --- 6. B5: new code adds no time formatting ---
for (const f of ["lib/five-plays.ts", "app/components/MatchOddsChecker.tsx", "app/match/[slug]/page.tsx"]) {
  check(`${f} has no DateTimeFormat`, !/new Intl\.DateTimeFormat/.test(read(f)), f);
  check(`${f} has no toLocaleDateString/toLocaleTimeString`, !/toLocale(Date|Time)String/.test(read(f)), f);
}

// --- 7. Post-build out/ checks (run after npm run build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "match", "index.html"))) {
  skip("out/ checks", "no /match/ build output yet — run after npm run build");
} else {
  const matchHtml = read("out/match/index.html");
  const matchText = matchHtml.replace(/<!-- -->/g, "");
  check("built /match/ page exists", true);
  check("built /match/ shows 单场详情", matchText.includes("单场详情"));
  check("built /match/ shows DATA_NOT_READY", matchText.includes("DATA_NOT_READY"));
  check("built /match/ shows the no-match copy", matchText.includes("官方在售清单暂未接通"));
  check("built /match/ shows the frozen reason", matchText.includes("B2 sporttery list unreachable / B10 automation permission pending"));
  check("built /match/ footer shows frozen batch disclosure", matchText.includes("冻结批次"));
  const matchHrefs = [...matchHtml.matchAll(/href="(\/football-web-pages\/match\/[^"]*)"/g)].map((m) => m[1]);
  check(
    "built /match/ links to no match page (0 fixtures, no dangling slugs)",
    matchHrefs.every((h) => h === "/football-web-pages/match/"),
    matchHrefs.length ? `found: ${matchHrefs.join(", ")}` : "only the fixed /match/ entry (nav/footer)",
  );
  check("built /match/ has no Google Fonts URLs", !/fonts\.g(oogleapis|static)\.com/.test(matchHtml));
  const matchDir = existsSync(path.join(outDir, "match")) ? readdirSync(path.join(outDir, "match")) : [];
  check(
    "out/match/ has only the fixed entry files (no slug pages for unlisted ids)",
    matchDir.sort().join(",") === "index.html,index.txt",
    matchDir.join(","),
  );
  check("compat match.html is still in out/", existsSync(path.join(outDir, "match.html")));
  check(
    "compat match.html still points to /match/",
    read("out/match.html").includes("/football-web-pages/match/"),
  );
  check("built index.html still renders", read("out/index.html").includes("足球预测"));
  check("built /matches/ still renders", read("out/matches/index.html").includes("在售比赛"));
  const woff2 = existsSync(path.join(outDir, "_next", "static", "media"))
    ? readdirSync(path.join(outDir, "_next", "static", "media")).filter((f) => f.endsWith(".woff2"))
    : [];
  check("built media/ still has 5 local woff2 (Step 2 fonts)", woff2.length === 5, `${woff2.length}`);
}

console.log(`\nstep4 checks: ${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`}${skipped ? ` (${skipped} skipped)` : ""}`);
process.exit(failures === 0 ? 0 : 1);
