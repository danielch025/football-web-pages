// Step 9 unit checks (run: node scripts/step9-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the GitHub Actions
// build-only workflow file (content assertions — the file itself is NEVER
// edited by this step; a needed change goes in the report for the parent
// to decide), sitemap entries (six pages + frozen on-sale slugs), robots,
// no wrangler/Cloudflare/Umami live code, frozen SHAs, safety stubs, B5,
// the local-simulation artifact (skipped when the sim worktree is absent),
// and the v9 standalone backup presence.
// The synthetic adapter entry below is built ONLY from the frozen
// contract's own documented formats/examples (match_id example
// "ENG1:2026-27:T024:T027" from src/match_detail.py validate_match_id;
// sporttery_number "001" from the routing format example). It is a test
// fixture: never rendered, never written to frozen data.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { validateMatchId } from "../lib/contracts.ts";
import { statusEntryToFixture } from "../lib/fixtures.ts";
import { buildSitemapEntries } from "../app/sitemap.ts";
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
function note(name: string, extra = ""): void {
  console.log(`NOTE  ${name}${extra ? ` — ${extra}` : ""}`);
}
function throws(name: string, fn: () => unknown): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (e) {
    check(name, true, `threw: ${(e as Error).message.slice(0, 100)}`);
  }
}

const root = process.cwd(); // nextjs/
const repoRoot = path.join(root, "..");
const read = (rel: string): string => readFileSync(path.join(root, rel), "utf8");
const sha256 = (buf: Buffer | string): string =>
  createHash("sha256").update(buf).digest("hex");

// --- 1. workflow file: build-only, exact content -------------------------
const WF = path.join(repoRoot, ".github", "workflows", "build.yml");
check("workflow file exists at repo-root .github/workflows/build.yml", existsSync(WF));
const wf = existsSync(WF) ? readFileSync(WF, "utf8") : "";
note("workflow file SHA-256", sha256(wf).slice(0, 16));
check("workflow name is nextjs-export-build", wf.includes("name: nextjs-export-build"));
check(
  "workflow triggers on push to migration/nextjs-step0 only",
  wf.includes("branches: [migration/nextjs-step0]"),
);
check("workflow has workflow_dispatch trigger", wf.includes("workflow_dispatch:"));
check("workflow permissions are contents: read", wf.includes("permissions:\n  contents: read"));
check("workflow runs on ubuntu-latest", wf.includes("runs-on: ubuntu-latest"));
const stepLines = wf.split("\n").filter((l) => /^      - (uses|name):/.test(l));
check("workflow has exactly 6 steps", stepLines.length === 6, `got ${stepLines.length}`);
check("workflow checks out with actions/checkout@v4", wf.includes("uses: actions/checkout@v4"));
check("workflow uses actions/setup-node@v4", wf.includes("uses: actions/setup-node@v4"));
check("workflow pins Node 22 (major)", wf.includes("node-version: 22"));
check("workflow caches npm via nextjs/package-lock.json", wf.includes("cache-dependency-path: nextjs/package-lock.json"));
check("workflow installs with npm ci (frozen lockfile)", wf.includes("run: npm ci"));
check(
  "workflow frozen-JSON step asserts exactly 6 files",
  wf.includes('assert len(files) == 6, f"expected 6 frozen JSON files, got {len(files)}"'),
);
check("workflow builds with npm run build", wf.includes("run: npm run build"));
check(
  "workflow uploads artifact nextjs-export from nextjs/out/ with 7-day retention",
  wf.includes("uses: actions/upload-artifact@v4") &&
    wf.includes("name: nextjs-export") &&
    wf.includes("path: nextjs/out/") &&
    wf.includes("retention-days: 7"),
);
const wfCode = wf
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("#"))
  .join("\n");
check(
  "workflow has NO deploy step (no deploy-pages, no gh-pages deploy, no environment)",
  !/deploy-pages|actions\/deploy|peaceiris|gh-pages|environment:/.test(wfCode),
);
check("workflow has no CNAME handling", !wf.includes("CNAME"));
note(
  "workflow has no concurrency guard (r2 §6.2 lists one)",
  "recorded gap, see STEP9_COMPLETION_REPORT.md §5 — file NOT edited by this step",
);
check("workflow file has no concurrency block", !wf.includes("concurrency:"));

// --- 2. sitemap entries: six pages + frozen on-sale slugs ----------------
const SITE = "https://danielch025.github.io/football-web-pages";
const SIX = [`${SITE}/`, `${SITE}/matches/`, `${SITE}/match/`, `${SITE}/picks/`, `${SITE}/history/`, `${SITE}/model/`];
const fixedDate = new Date("2026-12-02T00:00:00Z");
const empty = buildSitemapEntries([], fixedDate);
check("sitemap with empty on-sale list has exactly 6 entries", empty.length === 6);
check(
  "sitemap six entries are our pages in order",
  empty.map((e) => e.url).join("|") === SIX.join("|"),
);
check(
  "sitemap has no base /best-bets/ or /clearest-calls/ routes",
  !empty.some((e) => e.url.includes("best-bets") || e.url.includes("clearest-calls")),
);

const mkEntry = (
  match_id: string,
  league: string,
  homeId: string,
  homeName: string,
  awayId: string,
  awayName: string,
  number: string,
  kickoff: string,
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
  probabilities: null,
  availability_status: "ON_SALE",
});
const toFixture = (e: unknown) => statusEntryToFixture(e, validateMatchId);
const fx1 = toFixture(
  mkEntry("ENG1:2026-27:T024:T027", "ENG1", "T024", "伯恩茅斯", "T027", "布伦特福德", "001", "2026-12-03T20:00:00Z"),
);
const fx2 = toFixture(
  mkEntry("ESP1:2026-27:T101:T102", "ESP1", "T101", "主队", "T102", "客队", "002", "2026-12-04T20:00:00Z"),
);
const two = buildSitemapEntries([fx1, fx2], fixedDate);
check("sitemap with 2 fixtures has 8 entries", two.length === 8);
check(
  "sitemap slug URLs are URL-encoded /match/{slug}/ entries",
  two[6].url === `${SITE}/match/ENG1%3A2026-27%3AT024%3AT027/` &&
    two[7].url === `${SITE}/match/ESP1%3A2026-27%3AT101%3AT102/`,
);
const dup = buildSitemapEntries([fx2, fx1, fx1], fixedDate);
check(
  "sitemap dedupes duplicate fixtures and sorts slugs",
  dup.length === 8 &&
    dup[6].url === `${SITE}/match/ENG1%3A2026-27%3AT024%3AT027/` &&
    dup[7].url === `${SITE}/match/ESP1%3A2026-27%3AT101%3AT102/`,
);
check(
  "sitemap slug entries are daily / 0.9 like the list pages",
  two.slice(6).every((e) => e.changeFrequency === "daily" && e.priority === 0.9),
);

// default export against the real frozen data (empty on-sale list today)
import sitemapDefault from "../app/sitemap.ts";
const realEntries = sitemapDefault();
check("default sitemap export on real frozen data has 6 entries", realEntries.length === 6);

// robots.txt (source + built output)
const robotsSrc = read("app/robots.ts");
check("robots source allows / and points at our sitemap", robotsSrc.includes('allow: "/"') && robotsSrc.includes(`${SITE}/sitemap.xml`));
const outDir = path.join(root, "out");
if (existsSync(path.join(outDir, "sitemap.xml"))) {
  const sm = read("out/sitemap.xml");
  check("built sitemap.xml has 6 <url> entries", (sm.match(/<url>/g) ?? []).length === 6);
  check("built sitemap.xml has no base routes", !/best-bets|clearest-calls/.test(sm));
  check("built sitemap.xml lists only our Pages address", !sm.includes("theopenmodel") && sm.includes(SITE));
  const rb = read("out/robots.txt");
  check("built robots.txt allows / and names our sitemap", rb.includes("Allow: /") && rb.includes(`${SITE}/sitemap.xml`));
} else {
  skip("built sitemap.xml / robots.txt checks", "out/ not present — run npm run build first");
}

// --- 3. no wrangler / Cloudflare / Umami live code -----------------------
const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
function walkTs(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "node_modules") walkTs(p, out);
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}
const tsFiles = [...walkTs(path.join(root, "app")), ...walkTs(path.join(root, "lib"))];
let liveHits: string[] = [];
for (const f of tsFiles) {
  const code = stripComments(readFileSync(f, "utf8"));
  if (/umami|wrangler|cloudflare|stats\.js|api\/send|worker\.js/i.test(code)) liveHits.push(f);
}
check("no Umami/wrangler/Cloudflare/worker live code in app/ + lib/ (.ts/.tsx)", liveHits.length === 0, liveHits.join(", "));
check("no wrangler.jsonc at repo root or nextjs/", !existsSync(path.join(repoRoot, "wrangler.jsonc")) && !existsSync(path.join(root, "wrangler.jsonc")));
check("no worker.js at repo root or nextjs/", !existsSync(path.join(repoRoot, "worker.js")) && !existsSync(path.join(root, "worker.js")));

// --- 4. frozen SHAs vs batch manifest -------------------------------------
import { readFileSync as rfs } from "node:fs";
const manifest = JSON.parse(rfs(path.join(root, "data", "batch_manifest.json"), "utf8")) as {
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const frozenRoot = path.join(repoRoot, "data");
const statusHash = sha256(rfs(path.join(frozenRoot, "status.json")));
check("status.json SHA matches batch manifest", statusHash === manifest.status_sha256);
let frozenOk = true;
for (const c of manifest.contracts) {
  const h = sha256(rfs(path.join(repoRoot, c.file)));
  if (h !== c.sha256) frozenOk = false;
}
check("all 5 frozen contracts SHA-match the batch manifest", frozenOk);

// --- 5. safety stubs ------------------------------------------------------
throws("matchProb still throws on every call", () => matchProb(1500, 1500));
check("logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("logoFor returns undefined for an unknown team", logoFor("T999") === undefined);

// --- 6. B5: sitemap adds no time formatting --------------------------------
const sitemapSrc = read("app/sitemap.ts");
check("sitemap.ts has no DateTimeFormat / toLocale* calls", !/DateTimeFormat|toLocale/.test(sitemapSrc));

// --- 7. local-simulation artifact (skipped when sim worktree absent) ------
const SIM = path.join(root, "..", "..", "football-web-pages-step0-sim", "nextjs", "out");
const SIM_DATA = path.join(root, "..", "..", "football-web-pages-step0-sim", "data");
if (!existsSync(SIM)) {
  skip("sim-artifact checks (6 routes, compat pages, GSC, fonts, no frozen JSON)", "sim worktree out/ absent — run the Step 9 local simulation first");
} else {
  const simRead = (rel: string): string => readFileSync(path.join(SIM, rel), "utf8");
  const simExists = (rel: string): boolean => existsSync(path.join(SIM, rel));
  for (const r of ["index.html", "matches/index.html", "match/index.html", "picks/index.html", "history/index.html", "model/index.html"]) {
    check(`sim artifact has ${r}`, simExists(r));
  }
  for (const c of ["matches.html", "match.html", "picks.html", "history.html", "model.html"]) {
    check(`sim artifact has compat page ${c}`, simExists(c));
  }
  check(
    "sim artifact GSC file is byte-identical to the base file",
    simExists("googlee6ec037890b1d70e.html") &&
      sha256(simRead("googlee6ec037890b1d70e.html")).startsWith("9d2f24c5"),
  );
  const media = existsSync(path.join(SIM, "_next", "static", "media"))
    ? readdirSync(path.join(SIM, "_next", "static", "media")).filter((f) => f.endsWith(".woff2"))
    : [];
  check("sim artifact has exactly 5 local woff2 fonts", media.length === 5, `got ${media.length}`);
  const simSitemap = simExists("sitemap.xml") ? simRead("sitemap.xml") : "";
  check("sim artifact sitemap.xml has 6 <url> entries", (simSitemap.match(/<url>/g) ?? []).length === 6);
  let googleFonts = 0;
  const walkOut = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkOut(p);
      else if (/\.(html|css|js|txt)$/.test(e.name)) {
        if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(readFileSync(p, "utf8"))) googleFonts++;
      }
    }
  };
  walkOut(SIM);
  check("sim artifact has no Google Fonts URLs", googleFonts === 0);
  const simJson: string[] = [];
  const walkJson = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkJson(p);
      else if (e.name.endsWith(".json")) simJson.push(p);
    }
  };
  walkJson(SIM);
  check("sim artifact publishes no frozen data/*.json files", simJson.length === 0, simJson.join(", "));
  check(
    "sim artifact has no /match/ slug subdirectories (empty on-sale list)",
    !existsSync(path.join(SIM, "match")) || readdirSync(path.join(SIM, "match")).every((f) => f.startsWith("index.")),
  );
  // sim worktree frozen data is a pristine copy of the same commit
  let simFrozenOk = true;
  if (existsSync(SIM_DATA)) {
    if (sha256(rfs(path.join(SIM_DATA, "status.json"))) !== manifest.status_sha256) simFrozenOk = false;
    for (const c of manifest.contracts) {
      if (sha256(rfs(path.join(SIM_DATA, c.file.replace(/^data\//, "")))) !== c.sha256) simFrozenOk = false;
    }
  } else simFrozenOk = false;
  check("sim worktree frozen data SHA-matches the batch manifest", simFrozenOk);
}

// --- 8. v9 standalone backup presence -------------------------------------
const V9 = path.join(root, "..", "..", "football-web", "v9-backup-step0");
const V9_FILES = [
  ".nojekyll",
  "assets/style.css",
  "data/history_contract.json",
  "data/homepage_contract.json",
  "data/match_detail_contract.json",
  "data/model_quality_contract.json",
  "data/picks_contract.json",
  "data/status.json",
  "history.html",
  "index.html",
  "match.html",
  "matches.html",
  "model.html",
  "picks.html",
];
if (!existsSync(V9)) {
  skip("v9 backup presence checks", "v9-backup-step0 absent");
} else {
  const missing = V9_FILES.filter((f) => !existsSync(path.join(V9, f)));
  check("v9 standalone backup has all 14 publishable files", missing.length === 0, missing.join(", "));
  let total = 0;
  for (const f of V9_FILES) total += statSync(path.join(V9, f)).size;
  check("v9 backup totals 270,822 bytes (Step 0 record)", total === 270822, `got ${total}`);
  check("v9 backup manifest exists", existsSync(path.join(V9, "v9-backup-manifest.md")));
}

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURES`} (${skipped} skipped)`);
if (failures > 0) process.exit(1);
