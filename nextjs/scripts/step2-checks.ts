// Step 2 unit checks (run: node scripts/step2-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: font localisation
// (next/font/local + pinned SHAs), the six-page Chinese MainNav, the B5
// source audit (every displayed time is explicit Asia/Shanghai), the safety
// stubs, frozen-data SHAs, and the post-build out/ checks (local fonts only,
// no Google Fonts fetch, nav present in the built HTML).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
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

// --- 1. Fonts: local files + pinned SHAs + license texts ---
const manifest = JSON.parse(read("app/fonts/fonts-manifest.json")) as {
  fonts: Array<{ family: string; weight: string; file: string; sha256: string }>;
  licenses: Array<{ family: string; file: string; sha256: string }>;
};
check("fonts manifest lists 5 local fonts", manifest.fonts.length === 5, `${manifest.fonts.length}`);
check("fonts manifest lists 2 OFL license texts", manifest.licenses.length === 2);
for (const f of manifest.fonts) {
  check(`${f.family} ${f.weight} file exists + SHA matches manifest`, shaOf(`app/fonts/${f.file}`) === f.sha256, f.file);
}
for (const l of manifest.licenses) {
  check(`${l.family} OFL text exists + SHA matches manifest`, shaOf(`app/fonts/${l.file}`) === l.sha256, l.file);
}
const layoutSrc = read("app/layout.tsx");
check("layout uses next/font/local", layoutSrc.includes('from "next/font/local"'));
check("layout does NOT import next/font/google", !layoutSrc.includes("next/font/google"));
for (const f of manifest.fonts) {
  check(`layout references ${f.file}`, layoutSrc.includes(f.file));
}
check("layout keeps --font-plex variable", layoutSrc.includes('"--font-plex"'));
check("layout keeps --font-barlow variable", layoutSrc.includes('"--font-barlow"'));
const cssSrc = read("app/globals.css");
check("globals.css still wires --font-barlow", cssSrc.includes("var(--font-barlow)"));
check("globals.css still wires --font-plex", cssSrc.includes("var(--font-plex)"));
const appSrc = ["app/layout.tsx", "app/page.tsx", "app/match/page.tsx", "app/match/[slug]/page.tsx"]
  .map((f) => (existsSync(path.join(root, f)) ? read(f) : ""))
  .join("\n");
check("no next/font/google anywhere in app routes", !appSrc.includes("next/font/google"));

// --- 2. MainNav: six pages, Chinese, no base leftovers ---
const navSrc = read("app/components/MainNav.tsx");
const wantLinks: Array<[string, string]> = [
  ["/", "首页"],
  ["/matches/", "在售"],
  ["/match/", "单场"],
  ["/picks/", "推荐"],
  ["/history/", "历史"],
  ["/model/", "模型"],
];
for (const [href, label] of wantLinks) {
  check(`nav has ${label} -> ${href}`, navSrc.includes(`href: "${href}"`) && navSrc.includes(`label: "${label}"`));
}
check("nav has exactly 6 links", (navSrc.match(/href: "/g) ?? []).length === 6);
for (const gone of ["Today", "Season outlook", "Predictions", "Track record", "Free data", "Tools", "How it works", "Try a prediction", "snapshotHref", "snapshotLabel", "/leagues/", "/record/", "/data/", "/tools/", "/guide/", "/#live", "COMPACT", "hide-sm"]) {
  check(`nav no longer contains ${gone}`, !navSrc.includes(gone));
}
check('nav aria-label is 主导航', navSrc.includes('aria-label="主导航"'));
check("nav toggle labels are Chinese", navSrc.includes("打开菜单") && navSrc.includes("关闭菜单"));
check("layout renders <MainNav /> without props", layoutSrc.includes("<MainNav />"));
for (const [href, label] of wantLinks) {
  check(`footer keeps ${label} -> ${href}`, layoutSrc.includes(`href="${href}"`) && layoutSrc.includes(`>${label}<`));
}

// --- 3. B5 source audit: every displayed time is explicit Asia/Shanghai ---
const timeFiles = [
  "app/components/LiveClock.tsx",
  "app/components/Kickoff.tsx",
  "app/layout.tsx",
  "app/sitemap.ts",
  "app/robots.ts",
  "lib/matchday.ts", // Step 3: Beijing matchday key + title (2 call sites)
];
let dtfCount = 0;
for (const f of timeFiles) {
  const src = read(f);
  // A call site passes if it pins Asia/Shanghai literally, or via the
  // file's TIME_ZONE constant (whose definition is asserted below).
  const hasTzConst = /const TIME_ZONE = "Asia\/Shanghai"/.test(src);
  const found = [...src.matchAll(/new Intl\.DateTimeFormat\(([^)]*)\)/g)];
  for (const m of found) {
    dtfCount++;
    check(
      `${f}: DateTimeFormat has explicit timeZone Asia/Shanghai`,
      m[1].includes('timeZone: "Asia/Shanghai"') || (m[1].includes("timeZone: TIME_ZONE") && hasTzConst),
      m[0].slice(0, 80),
    );
  }
  if (src.includes("TIME_ZONE")) {
    check(`${f}: TIME_ZONE constant is "Asia/Shanghai"`, hasTzConst);
  }
}
check("6 DateTimeFormat call sites audited (LiveClock 1, Kickoff 2, layout 1, matchday 2)", dtfCount === 6, `${dtfCount}`);
for (const f of ["app/components/LiveClock.tsx", "app/components/Kickoff.tsx", "app/layout.tsx", "lib/matchday.ts"]) {
  check(`${f}: no DateTimeFormat(undefined ...)`, !read(f).includes("DateTimeFormat(undefined"));
  check(`${f}: no toLocaleDateString/toLocaleTimeString`, !/toLocale(Date|Time)String/.test(read(f)));
}
const clockSrc = read("app/components/LiveClock.tsx");
check("LiveClock locale is explicit zh-CN", clockSrc.includes('DateTimeFormat("zh-CN"'));
check("LiveClock aria-label says 北京时间", clockSrc.includes("北京时间 ${time}"));
check('LiveClock visible label says 北京时间', clockSrc.includes(">北京时间<"));
for (const gone of ["Local time", "model live"]) {
  check(`LiveClock no longer contains ${gone}`, !clockSrc.includes(gone));
}
const kickoffSrc = read("app/components/Kickoff.tsx");
for (const [seg, u] of [["d", "天"], ["h", "时"], ["m", "分"], ["s", "秒"]] as const) {
  check(`Countdown label uses seg(${seg}, "${u}")`, kickoffSrc.includes(`seg(${seg}, "${u}")`));
}
for (const gone of ['"days"', '"hrs"', '"min"', '"sec"']) {
  check(`Countdown no longer contains ${gone}`, !kickoffSrc.includes(gone));
}
// sitemap lastModified is build-time metadata (ISO UTC in the XML), not a
// displayed time; the check is that it is never formatted for display.
check("sitemap lastModified is raw build-time Date (not displayed)", read("app/sitemap.ts").includes("lastModified: now"));

// --- 4. Safety stubs + frozen data + tsconfig decision ---
throws("matchProb still throws on every call", () => matchProb(1500, 1500));
check("logoFor returns undefined for a known team", logoFor("T024") === undefined);
check("logoFor returns undefined for an unknown team", logoFor("T999") === undefined);
const batchManifest = JSON.parse(read("data/batch_manifest.json")) as {
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const shaOfRepo = (rel: string): string =>
  createHash("sha256").update(readFileSync(path.join(root, "..", rel))).digest("hex");
check("status.json SHA matches batch manifest", shaOfRepo("data/status.json") === batchManifest.status_sha256);
for (const c of batchManifest.contracts) {
  check(`${c.file} SHA matches batch manifest`, shaOfRepo(c.file) === c.sha256);
}
const tsconfig = JSON.parse(read("tsconfig.json")) as { compilerOptions: { allowImportingTsExtensions?: boolean } };
check(
  "tsconfig keeps allowImportingTsExtensions (Step 2 review: KEEP — see report §7)",
  tsconfig.compilerOptions.allowImportingTsExtensions === true,
);

// --- 5. Post-build out/ checks (run after npm run build) ---
const outDir = path.join(root, "out");
if (!existsSync(outDir)) {
  skip("out/ checks", "no build output yet — run after npm run build");
} else {
  const mediaDir = path.join(outDir, "_next", "static", "media");
  const woff2 = readdirSync(mediaDir).filter((f) => f.endsWith(".woff2"));
  check("out/ media has exactly 5 local woff2 files (no Google Fonts subsets)", woff2.length === 5, `${woff2.length}: ${woff2.join(", ")}`);
  for (const f of manifest.fonts) {
    const built = woff2.find((w) => shaOf(path.join("out", "_next", "static", "media", w)) === f.sha256);
    check(`built woff2 for ${f.family} ${f.weight} is byte-identical to the local source`, built !== undefined, built ?? "not found");
  }
  const cssFiles = readdirSync(path.join(outDir, "_next", "static", "css")).filter((f) => f.endsWith(".css"));
  const cssAll = cssFiles.map((f) => read(path.join("out", "_next", "static", "css", f))).join("\n");
  check("built CSS has no Google Fonts URLs", !/fonts\.g(oogleapis|static)\.com/.test(cssAll));
  const indexHtml = read("out/index.html");
  check("built index.html has no Google Fonts URLs", !/fonts\.g(oogleapis|static)\.com/.test(indexHtml));
  for (const [href, label] of wantLinks) {
    check(`built index.html nav has ${label} -> /football-web-pages${href}`, indexHtml.includes(`/football-web-pages${href}`) && indexHtml.includes(`>${label}<`));
  }
  check("built index.html footer shows frozen batch disclosure", indexHtml.includes("冻结批次"));
  check("built index.html footer shows 北京时间 build time", indexHtml.includes("页面构建时间") && indexHtml.includes("北京时间"));
}

console.log(`\nstep2 checks: ${failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`}${skipped ? ` (${skipped} skipped)` : ""}`);
process.exit(failures === 0 ? 0 : 1);
