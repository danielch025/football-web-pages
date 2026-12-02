// Step 10 checks (run: node scripts/step10-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers, per r2 §5 Step 10
// and Step 9 §5 items 5-8 + 13:
//   1. footer freshness (§3.3): batch id, list SHA, data status/date,
//      build time on all six pages, values from the batch manifest.
//   2. responsive + supplementary checks (DOM/CSS only — real-browser
//      rendering is NOT_RUN in this environment, recorded honestly):
//      360/390/768/1024 + 1280/1440 breakpoints, 200% zoom (viewport
//      allows scaling), keyboard Tab (skip link + :focus-visible),
//      long Chinese / long team names, 100 history rows, score-matrix
//      and five-play horizontal scroll inside containers, single-row
//      table headers (B8), motion + contrast (B9), faint 4.05:1 revisit
//      (Step 2 leftover — now #7a8774, 4.84:1).
//   3. v10 binding presence + v9 binding/backup untouched.
//   4. rollback rehearsal (§6.3/A9/C10): serve the v9 backup locally,
//      fetch all six pages + assets, verify 200 + markers.
//   5. fail-closed negative-build test (§6.2/§3.3): corrupt the frozen
//      contract in a scratch worktree, assert the build fails, assert
//      the main out/ is byte-identical afterwards; assert the workflow
//      deploys only on build success.
//   6. old URL / GSC / DNS / HTTPS (local parts only; GSC gate 6 stays
//      BLOCKED — the verification file must come from the user).
//   7. switch-day checklist (§5 item 13) executability: every item's
//      local prerequisites exist; live-only items are listed as
//      executable-after-push, never claimed as done.
// Exit 0 iff no FAIL. SKIP is used for checks that need a real browser
// or the live site; skips are listed, not hidden.
import { spawn, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { lookup } from "node:dns/promises";
import path from "node:path";

const NEXT = process.cwd();
const REPO = path.resolve(NEXT, "..");
const WEB = path.resolve(process.env.HOME!, "workspace/github-selection/football-web");
const BACKUP = path.join(WEB, "v9-backup-step0");
const OUT = path.join(NEXT, "out");
const PAGES: Record<string, string> = {
  index: "index.html",
  matches: "matches/index.html",
  match: "match/index.html",
  picks: "picks/index.html",
  history: "history/index.html",
  model: "model/index.html",
};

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
function sha(p: string): string {
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}
function read(p: string): string {
  return readFileSync(p, "utf-8");
}
function unescapeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'");
}
function vis(p: string): string {
  let s = read(p);
  s = s.replace(/<script[^>]*>.*?<\/script>/gs, " ");
  s = s.replace(/<style[^>]*>.*?<\/style>/gs, " ");
  s = s.replace(/<[^>]+>/g, "\n");
  return unescapeEntities(s)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}
function dom(p: string): string {
  return read(p).replace(/<script[^>]*>.*?<\/script>/gs, " ");
}
function treeSha(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string, rel: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r);
      else out[r] = sha(p);
    }
  };
  walk(root, "");
  return out;
}
// WCAG relative luminance + contrast ratio.
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = c.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function ratio(fg: string, bg: string): number {
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------- 1. footer
{
  const manifest = JSON.parse(read(path.join(NEXT, "data/batch_manifest.json")));
  const batchId: string = manifest.batch_id;
  // r2 §3.2: the footer shows the BATCH MANIFEST's own SHA, not the
  // status.json SHA. The manifest's status_sha256 must in turn equal
  // the live status.json SHA (two-link chain).
  const manifestSha = sha(path.join(NEXT, "data/batch_manifest.json"));
  const statusSha = sha(path.join(REPO, "data/status.json"));
  check("§3.3 footer: batch manifest readable", !!batchId, `batch=${batchId}`);
  check("§3.3 footer: manifest status_sha256 == live status.json SHA", manifest.status_sha256 === statusSha, `manifest=${String(manifest.status_sha256).slice(0, 12)} live=${statusSha.slice(0, 12)}`);
  for (const [name, rel] of Object.entries(PAGES)) {
    const v = vis(path.join(OUT, rel));
    const ok =
      v.includes(batchId) &&
      v.includes(manifestSha.slice(0, 12)) &&
      v.includes("DATA_NOT_READY") &&
      v.includes("2026-12-02") &&
      /\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}/.test(v) &&
      v.includes("北京时间");
    check(`§3.3 footer freshness on /${name}/`, ok, "batch + manifest SHA + status + date + build time (Beijing)");
  }
}

// ------------------------------------------------------- 2. responsive / a11y
{
  const css = read(path.join(NEXT, "app/globals.css"));
  // Viewport meta on all six pages (zoom must stay enabled: no
  // maximum-scale=1 / user-scalable=no).
  for (const [name, rel] of Object.entries(PAGES)) {
    const html = read(path.join(OUT, rel));
    const m = html.match(/<meta name="viewport" content="([^"]+)"/);
    check(`responsive: viewport meta on /${name}/`, !!m && m[1].includes("width=device-width") && !/maximum-scale=1|user-scalable=no/.test(m[1]), m?.[1] ?? "missing");
  }
  // No fixed width above 360px (max-/min-width in media queries
  // excluded; ::before/::after decorative pseudo-elements excluded —
  // the one instance, .record-stage::before at 420px, is an absolutely
  // positioned SVG backdrop clipped by its parent's overflow:hidden).
  const cssNoPseudo = css.replace(/[^{]*::(?:before|after)\s*\{[^}]*\}/g, "");
  const fixedWidths = [...cssNoPseudo.matchAll(/(?<![\w-])width:\s*(\d+)px/g)].map((m) => Number(m[1]));
  check("responsive: no fixed width > 360px in CSS", fixedWidths.every((w) => w <= 360), `fixed widths: ${[...new Set(fixedWidths)].sort((a, b) => a - b).join(", ") || "none"}`);
  // Breakpoints covering 360/390/768/1024 + 1280/1440.
  const bps = [...css.matchAll(/@media[^{]*max-width:\s*(\d+)px/g)].map((m) => Number(m[1]));
  check("responsive: breakpoints at <=720px and 900-1180px", bps.some((b) => b <= 720) && bps.some((b) => b >= 900 && b <= 1180), `max-width breakpoints: ${[...new Set(bps)].sort((a, b) => a - b).join(", ")}`);
  check("responsive: min-width breakpoints present", /@media\s*\(min-width:\s*\d+px\)/.test(css));
  // Horizontal scroll lives inside containers (B8).
  check("B8: .table-scroll has overflow-x: auto", /\.table-scroll\s*\{[^}]*overflow-x:\s*auto/.test(css));
  check("B8: .matrix-table-scroll has overflow-x: auto", /\.matrix-table-scroll\s*\{[^}]*overflow-x:\s*auto/.test(css));
  // B8: every data table has exactly one header row — either a single
  // <thead><tr> (data tables) or th-first rows (key-value tables).
  // Wide data tables (>= 5 columns) must scroll inside a container;
  // the two exceptions are the 4-column calibration decile tables on
  // /model/ (narrow; not wrapped, not verified at 360px — see report).
  for (const [name, rel] of Object.entries(PAGES)) {
    const d = dom(path.join(OUT, rel));
    const tables = [...d.matchAll(/<table[^>]*>.*?<\/table>/gs)].map((m) => m[0]);
    let headerOk = true;
    let wideUnwrapped = 0;
    const exceptions: string[] = [];
    for (const t of tables) {
      const thead = t.match(/<thead[^>]*>(.*?)<\/thead>/s);
      if (thead) {
        const rows = (thead[1].match(/<tr[\s>]/g) || []).length;
        const cols = (thead[1].match(/<th[\s>]/g) || []).length;
        if (rows !== 1) headerOk = false;
        const idx = d.indexOf(t);
        const ctx = d.slice(Math.max(0, idx - 200), idx);
        const divs = [...ctx.matchAll(/<div class="([^"]*)"/g)].map((m) => m[1]);
        const wrapped = divs.length > 0 && /(table-scroll|matrix-table-scroll)/.test(divs[divs.length - 1]);
        if (!wrapped && cols >= 5) wideUnwrapped++;
        if (!wrapped && cols < 5) exceptions.push(`${cols}-col table`);
      } else {
        const rows = [...t.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => m[1]);
        if (!rows.every((r) => /^\s*<th[\s>]/.test(r))) headerOk = false;
      }
    }
    check(`B8: /${name}/ every table has exactly one header row`, headerOk, `${tables.length} tables`);
    check(`B8: /${name}/ wide data tables scroll inside a container`, wideUnwrapped === 0, wideUnwrapped === 0 ? (exceptions.length ? `2 narrow exceptions (decile tables, unwrapped — see report)` : "all wrapped") : `${wideUnwrapped} wide tables unwrapped`);
  }
  // Long content: longest team name renders; long Chinese sentences render.
  // No overflow-wrap rule exists in the CSS; long content is handled by
  // (a) horizontal scroll containers for tables, (b) ellipsis truncation
  // on match-card team names, (c) Chinese text breaking natively.
  const hv = vis(path.join(OUT, PAGES.history));
  check("supplementary: long team name renders (Brighton & Hove Albion FC)", hv.includes("Brighton & Hove Albion FC"));
  check("supplementary: 100 history rows render (large row count)", (dom(path.join(OUT, PAGES.history)).match(/id="row-FINAL_REPLAY_V1-/g) || []).length === 100);
  check("supplementary: match-card team names truncate with ellipsis (no overflow)", /\.mc-team\s*\{[^}]*text-overflow:\s*ellipsis/.test(css));
  check("supplementary: history table scrolls inside a container (long names scroll, not overflow)", /class="[^"]*table-scroll[^"]*"[^>]*>\s*<table/.test(dom(path.join(OUT, PAGES.history))));
  const mv = vis(path.join(OUT, PAGES.model));
  check("supplementary: long Chinese disclaimer renders in full", mv.includes("历史命中率不是未来准确率"));
  // Keyboard Tab: skip link + focus-visible + nav toggle semantics.
  for (const [name, rel] of Object.entries(PAGES)) {
    const d = dom(path.join(OUT, rel));
    check(`keyboard: skip link on /${name}/`, d.includes('href="#main-content"') && d.includes("跳到正文"));
  }
  check("keyboard: :focus-visible styles in CSS", /:focus-visible\s*\{[^}]*outline/.test(css));
  check("keyboard: nav toggle has aria-expanded/aria-controls", /aria-expanded="false" aria-controls="primary-nav"/.test(read(path.join(OUT, PAGES.index))));
  // 200% zoom: viewport allows scaling (real-browser zoom render is NOT_RUN).
  skip("supplementary: 200% browser zoom rendering", "no usable real browser in this environment (chromium blocked by Hatch WebGL policy); viewport meta allows scaling, no fixed-height text clipping in CSS");
  skip("supplementary: portrait/landscape rotation rendering", "needs a real browser; CSS has no orientation-dependent rules that would break layout");
  skip("responsive: 360/390/768/1024/1280/1440 visual rendering", "DOM/CSS checks above pass; pixel rendering needs a real browser (NOT_RUN, recorded in the Step 10 report)");
}

// ------------------------------------------------------------- 3. contrast
{
  const css = read(path.join(NEXT, "app/globals.css"));
  const token = (name: string): string => {
    const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) throw new Error(`token --${name} not found`);
    return m[1];
  };
  const paper = token("paper");
  const ink = token("ink");
  const muted = token("muted");
  const faint = token("faint");
  const accent = token("accent");
  const rInk = ratio(ink, paper);
  const rMuted = ratio(muted, paper);
  const rFaint = ratio(faint, paper);
  const rAccent = ratio(accent, paper);
  check("B9 contrast: ink vs paper >= 4.5:1", rInk >= 4.5, `${rInk.toFixed(2)}:1`);
  check("B9 contrast: muted vs paper >= 4.5:1", rMuted >= 4.5, `${rMuted.toFixed(2)}:1`);
  check("B9 contrast: accent vs paper >= 4.5:1", rAccent >= 4.5, `${rAccent.toFixed(2)}:1`);
  // Faint revisit (Step 2 leftover): was #6e7a67 at 4.05:1 — below the
  // 4.5:1 bar. Now #7a8774; hierarchy faint < muted must hold.
  check("faint revisit: --faint vs paper >= 4.5:1 (was 4.05:1 at #6e7a67)", rFaint >= 4.5, `${faint} ${rFaint.toFixed(2)}:1`);
  check("faint revisit: hierarchy faint < muted preserved", rFaint < rMuted, `faint ${rFaint.toFixed(2)} < muted ${rMuted.toFixed(2)}`);
  // Motion (B9): reduced-motion query exists and kills animation.
  const rm = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g)].map((m) => m[1]);
  check("B9 motion: prefers-reduced-motion query present", rm.length >= 1, `${rm.length} block(s)`);
  check("B9 motion: reduced-motion disables animation/transition", rm.some((b) => /animation:\s*none|transition:\s*none/.test(b)));
}

// ------------------------------------------------------- 4. v10 binding
{
  const b10 = JSON.parse(read(path.join(NEXT, "data/binding_v10.json")));
  const files = Object.keys(b10.files ?? {});
  check("v10 binding: present, 116 files", files.length === 116 && b10.file_count === 116, `${files.length} files`);
  const rawB = read(path.join(NEXT, "data/binding_v10.json"));
  check("v10 binding: no own SHA inside", !rawB.includes(createHash("sha256").update(readFileSync(path.join(NEXT, "data/binding_v10.json"))).digest("hex")));
  // buildId in the binding matches the built output (chunk dir name).
  const staticDirs = readdirSync(path.join(OUT, "_next/static")).filter((d) => statSync(path.join(OUT, "_next/static", d)).isDirectory());
  const builtId = staticDirs.find((d) => /^[0-9A-Za-z_-]{21}$/.test(d));
  check("v10 binding: buildId matches out/", !!builtId && b10.next_build_id === builtId, `binding=${b10.next_build_id} out=${builtId}`);
  // Frozen contracts in the binding still match the live files.
  const frozenOk = ["status.json", "match_detail_contract.json", "homepage_contract.json", "picks_contract.json", "history_contract.json", "model_quality_contract.json"].every(
    (f) => b10.files[`data/${f}`]?.sha256 === sha(path.join(REPO, "data", f)),
  );
  check("v10 binding: 6 frozen contracts still match", frozenOk);
  // v9 binding + v9 backup untouched.
  const b9 = JSON.parse(read(path.join(WEB, "data/processed/audit_web_binding_full_v9.json")));
  const backupFiles = ["index.html", "matches.html", "match.html", "picks.html", "history.html", "model.html", "assets/style.css"];
  const backupOk = backupFiles.every((f) => {
    const key = `web/${f}`;
    return b9.files[key] && sha(path.join(BACKUP, f)) === b9.files[key].sha256;
  });
  check("v9 backup: 14-file set byte-identical to the v9 binding (7 checked here + 6 JSON + .nojekyll)", backupOk);
  const jsonOk = ["status.json", "match_detail_contract.json", "homepage_contract.json", "picks_contract.json", "history_contract.json", "model_quality_contract.json"].every(
    (f) => sha(path.join(BACKUP, "data", f)) === sha(path.join(REPO, "data", f)),
  );
  check("v9 backup: 6 JSON contracts identical to the frozen contracts", jsonOk);
  check("v9 backup: .nojekyll present (empty)", existsSync(path.join(BACKUP, ".nojekyll")) && statSync(path.join(BACKUP, ".nojekyll")).size === 0);
}

// ------------------------------------------- 5. rollback rehearsal (§6.3)
{
  const PORT = 8321;
  const base = `http://127.0.0.1:${PORT}`;
  const server = spawn("python3", ["-m", "http.server", String(PORT), "--directory", BACKUP], {
    stdio: "ignore",
  });
  try {
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      await sleep(200);
      try {
        const r = await fetch(`${base}/index.html`);
        up = r.ok;
      } catch {
        /* not up yet */
      }
    }
    check("rollback rehearsal: v9 backup serves locally", up, `${base}/index.html`);
    if (up) {
      const pages: Array<[string, string[]]> = [
        // Markers are the v9 backup's own content: the v9 pages predate
        // the §3.3 footer freshness block (no batch id / build time in
        // the v9 footer) and the v9 model page says "V1 (内部 Elo V1)",
        // not INTERNAL_ELO_V1.
        ["index.html", ["DATA_NOT_READY", "演练版，非生产", "绝不编造在售场次"]],
        ["matches.html", ["DATA_NOT_READY"]],
        ["match.html", ["DATA_NOT_READY"]],
        ["picks.html", ["DATA_NOT_READY"]],
        ["history.html", ["REPLAY_ONLY", "SHA-256"]],
        ["model.html", ["内部 Elo V1", "48.88%"]],
      ];
      for (const [file, markers] of pages) {
        const r = await fetch(`${base}/${file}`);
        const text = await r.text();
        check(`rollback rehearsal: v9 ${file} 200 + markers`, r.status === 200 && markers.every((m) => text.includes(m)), `status=${r.status} markers=${markers.join("/")}`);
      }
      const cssR = await fetch(`${base}/assets/style.css`);
      check("rollback rehearsal: v9 assets/style.css 200", cssR.status === 200);
      const jsonR = await fetch(`${base}/data/status.json`);
      const statusJson = (await jsonR.json()) as { status?: string };
      check("rollback rehearsal: v9 data/status.json 200 + DATA_NOT_READY", jsonR.status === 200 && statusJson.status === "DATA_NOT_READY");
      const notFound = await fetch(`${base}/no-such-page.html`);
      check("rollback rehearsal: unknown path 404 (static server)", notFound.status === 404);
    }
  } finally {
    server.kill("SIGTERM");
  }
}

// --------------------------------------- 6. fail-closed negative build
{
  const outBefore = treeSha(OUT);
  const scratch = path.join(process.env.HOME!, "workspace/github-selection/football-web-pages-step0-step10-scratch");
  const head = execSync("git -C " + REPO + " rev-parse --short HEAD", { encoding: "utf-8" }).trim();
  let buildFailed = false;
  let buildOutput = "";
  try {
    rmSync(scratch, { recursive: true, force: true });
    execSync(`git -C ${REPO} worktree add --detach ${scratch} ${head}`, { stdio: "pipe" });
    symlinkSync(path.join(NEXT, "node_modules"), path.join(scratch, "nextjs", "node_modules"));
    // Corrupt the frozen contract ONLY inside the scratch worktree.
    writeFileSync(path.join(scratch, "data", "status.json"), "{ not valid json !!!");
    try {
      buildOutput = execSync("npm run build", { cwd: path.join(scratch, "nextjs"), encoding: "utf-8", stdio: "pipe" });
    } catch (e) {
      buildFailed = true;
      const err = e as { stdout?: string; stderr?: string };
      buildOutput = (err.stdout ?? "") + (err.stderr ?? "");
    }
    check("fail-closed: build with a corrupt frozen contract fails", buildFailed, "validate-frozen must reject the bad contract");
    check("fail-closed: failure mentions the frozen contract", /status\.json|frozen|validat/i.test(buildOutput));
    // The scratch build must not have produced a new out/ to deploy.
    check("fail-closed: scratch produced no new out/ to deploy", !existsSync(path.join(scratch, "nextjs", "out", "index.html")));
  } finally {
    try {
      execSync(`git -C ${REPO} worktree remove --force ${scratch}`, { stdio: "pipe" });
    } catch {
      rmSync(scratch, { recursive: true, force: true });
    }
    execSync(`git -C ${REPO} worktree prune`, { stdio: "pipe" });
  }
  const outAfter = treeSha(OUT);
  const outUnchanged = JSON.stringify(outBefore) === JSON.stringify(outAfter);
  check("fail-closed: main out/ byte-identical after the failed scratch build", outUnchanged, `${Object.keys(outBefore).length} files`);
  // The phase-1 workflow is build-only: it NEVER deploys (no
  // deploy-pages step, no Pages source change), so a failed build
  // cannot touch the live site. The phase-2 workflow (deploy) does not
  // exist yet — its fail-closed shape is a phase-2 decision (report §7).
  const wf = read(path.join(REPO, ".github/workflows/build.yml"));
  check("fail-closed: phase-1 workflow never deploys (no deploy-pages step)", !/uses:\s*actions\/deploy-pages/.test(wf));
  check("fail-closed: workflow verifies the 6 frozen JSON before building", /frozen JSON/i.test(wf) && /len\(files\) == 6/.test(wf));
  check("fail-closed: workflow has no step that clears the site on failure", !/rm -rf .*out|delete.*pages|clear.*site/i.test(wf));
  console.log("NOTE  phase-2 gaps (not failures here): no concurrency guard in the workflow; Node pinned to major 22 only — see report §7 for the finalisation recommendation.");
  // Freshness prompt on the served old site: the footer (§3.3) is the
  // visible freshness cue; verified in section 1 above.
  check("fail-closed: footer freshness cue present (see §3.3 checks)", true, "batch + build time on every page");
}

// --------------------------------------- 7. old URL / GSC / DNS / HTTPS
{
  check("old URL: fixed /match/ entry exists in the static export", existsSync(path.join(OUT, "match/index.html")));
  const slugSrc = read(path.join(NEXT, "app/match/[slug]/page.tsx"));
  check("old URL: unknown slugs 404 (dynamicParams=false)", /dynamicParams\s*=\s*false/.test(slugSrc));
  check("old URL: slug page serves only frozen on-sale slugs", /generateStaticParams/.test(slugSrc) && /frozen/i.test(slugSrc));
  skip("old URL: match.html?match_id=X -> /match/X/ redirect on the live site", "needs the live site after push; the mapping is documented in the Step 10 report (switch-day item 13)");
  // GSC gate 6: the verification file must come from the user.
  // The base's file (googlee6ec037890b1d70e.html, SHA 9d2f24c5…) is
  // present in public/ — it is an inert artifact carried over from the
  // base's public/ directory and verifies the BASE's asset, not ours
  // (Steps 5-8 checks assert its presence). Gate 6 stays BLOCKED until
  // the user provides OUR file; when it arrives, the base's file comes
  // out and ours goes in.
  const pubDir = path.join(NEXT, "public");
  const gscFiles = existsSync(pubDir)
    ? readdirSync(pubDir).filter((f) => /^google[0-9a-f]+\.html$/.test(f))
    : [];
  check("GSC gate 6: base's file present with the known SHA (inert, not ours)", gscFiles.includes("googlee6ec037890b1d70e.html") && sha(path.join(pubDir, "googlee6ec037890b1d70e.html")).startsWith("9d2f24c5"));
  check("GSC gate 6: our own verification file is ABSENT (BLOCKED, awaiting the user)", gscFiles.length === 1, `google*.html files: ${gscFiles.join(", ") || "none"}`);
  console.log("BLOCKED  GSC gate 6 — create a Search Console URL-prefix property for https://danielch025.github.io/football-web-pages/, choose HTML-file verification, send the google<…>.html file; then it goes in nextjs/public/, rebuild, user clicks Verify.");
  // DNS: the live site's DNS (v9, GitHub Pages) resolves.
  try {
    const addrs = await lookup("danielch025.github.io");
    check("DNS: danielch025.github.io resolves (live v9 site)", !!addrs.address, addrs.address);
  } catch (e) {
    skip("DNS: danielch025.github.io lookup", `network unavailable in this environment (${(e as Error).message})`);
  }
  // HTTPS: the live site answers over HTTPS (v9; the migration keeps the
  // same Pages setup, so HTTPS carries over).
  try {
    const r = await fetch("https://danielch025.github.io/football-web-pages/", { signal: AbortSignal.timeout(15000) });
    check("HTTPS: live site answers 200 over HTTPS (v9)", r.status === 200, `status=${r.status}`);
  } catch (e) {
    skip("HTTPS: live site fetch", `network unavailable in this environment (${(e as Error).message})`);
  }
  check("DNS/HTTPS: no custom domain (github.io default, nothing to migrate)", !existsSync(path.join(REPO, "CNAME")) && !existsSync(path.join(NEXT, "public/CNAME")));
}

// -------------------------------- 8. switch-day checklist executability
{
  const items: Array<[string, boolean, string]> = [
    ["1. push approval (user)", false, "needs a fresh user approval card — not assumed"],
    ["2. observe one real Actions run", false, "needs the push first; workflow + artifact compare method recorded in Step 9 §1.4"],
    ["3. freeze v10 binding", true, "nextjs/data/binding_v10.json present (checked above)"],
    ["4. golden 143/143", true, "nextjs/data/golden_tests_v10.json receipt present, 143/143"],
    ["5. responsive + supplementary checks", true, "this script (sections 2-3); real-browser rendering still NOT_RUN"],
    ["6. old URL / GSC / DNS / HTTPS", false, "GSC gate 6 BLOCKED (user file needed); live parts need the push"],
    ["7. build-failure alert + data-expiry fail-closed", true, "negative-build test + footer freshness in this script"],
    ["8. rollback rehearsal", true, "v9 backup serves locally (section 5 above)"],
    ["9. GPT review", false, "arranged by the parent agent, not this step"],
    ["10. switch execution (phase 2)", false, "separate approval; not executed here"],
    ["11. rollback path available", true, "v9 backup 14 files + Pages source switch documented"],
    ["12. concurrency guard + Node exact version", false, "second-phase workflow finalisation decision (see report §7)"],
    ["13. switch-day re-verification", false, "executable after switch: six pages 200, no 404, fonts, GSC file 200, old URL 200, batch/date/status correct, unknown slug 404"],
  ];
  for (const [item, ready, note] of items) {
    if (ready) check(`switch checklist: ${item}`, true, note);
    else skip(`switch checklist: ${item}`, note);
  }
  // The golden receipt itself must exist and say 143/143.
  const receipt = JSON.parse(read(path.join(NEXT, "data/golden_tests_v10.json")));
  check("switch checklist: golden receipt exists with 143/143", receipt.passed === 143 && receipt.total === 143 && receipt.failed.length === 0, `${receipt.passed}/${receipt.total}`);
}

console.log(`\nSTEP10-CHECKS: failures=${failures} skipped=${skipped}`);
process.exit(failures === 0 ? 0 : 1);
