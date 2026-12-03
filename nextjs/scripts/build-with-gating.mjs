#!/usr/bin/env node
// Step 1 build wrapper — invoked as `npm run build` (package.json).
// Pipeline: validate frozen data -> type-check the FULL tree (including the
// match route) -> gate the dynamic match route -> `next build` -> restore.
//
// Why the gate exists (r2 §4.1 + a hard Next.js constraint):
// /match/[slug]/ pre-generates exactly the frozen on-sale slugs
// (dynamicParams=false). Next.js 15.5.29 with `output: "export"` refuses to
// build a dynamic route whose generateStaticParams returns [] — it throws
// `Page "/match/[slug]" is missing "generateStaticParams()"` (verified:
// node_modules/next/dist/build/index.js checks
// `prerenderedRoutes.length > 0`). With an empty frozen list (the current
// DATA_NOT_READY state) there are no match pages to generate, so the route
// is stashed for the duration of the build and restored afterwards (finally
// block — restore happens even if the build fails). When the frozen list has
// >=1 slug the route stays and builds normally.
// The route file is ALWAYS present in the committed tree; only the build
// output omits it while the list is empty. A stale stash (interrupted run)
// is restored at the start of the next run.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NEXTJS_DIR = join(HERE, "..");
const ROUTE_DIR = join(NEXTJS_DIR, "app", "match", "[slug]");
const STASH_DIR = join(NEXTJS_DIR, ".route-stash", "match-[slug]");
const STASH_PARENT = dirname(STASH_DIR);

function log(msg) {
  console.log(`build-with-gating: ${msg}`);
}
function run(cmd, args, label) {
  const r = spawnSync(cmd, args, { cwd: NEXTJS_DIR, stdio: "inherit", shell: false });
  if (r.error) {
    console.error(`build-with-gating: ${label} failed to start: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`build-with-gating: ${label} exited ${r.status}`);
    process.exit(r.status ?? 1);
  }
}
function readFrozenCount() {
  const statusPath = join(NEXTJS_DIR, "..", "data", "status.json");
  const status = JSON.parse(readFileSync(statusPath, "utf8"));
  if (!Array.isArray(status.matches)) {
    throw new Error("status.json matches must be an array");
  }
  return status.matches.length;
}

let stashed = false;
try {
  // 1. Validate frozen data (fails the build on tamper / schema problems).
  run("node", ["scripts/validate-frozen.mjs"], "validate-frozen");
  // 2. Type-check the FULL tree, including the match route (next build's own
  // type check would skip it while stashed).
  run("npx", ["tsc", "--noEmit"], "tsc --noEmit");
  // 3. Self-heal a stale stash from an interrupted run.
  if (existsSync(STASH_DIR) && !existsSync(ROUTE_DIR)) {
    log("restoring stale stash from an interrupted run");
    mkdirSync(dirname(ROUTE_DIR), { recursive: true });
    renameSync(STASH_DIR, ROUTE_DIR);
  }
  // 4. Gate: stash the dynamic route iff the frozen list is empty.
  const count = readFrozenCount();
  if (count === 0) {
    log("frozen on-sale list is empty (0 slugs) — stashing app/match/[slug]/ for this build");
    mkdirSync(STASH_PARENT, { recursive: true });
    renameSync(ROUTE_DIR, STASH_DIR);
    stashed = true;
  } else {
    log(`frozen on-sale list has ${count} slug(s) — /match/[slug]/ builds normally`);
  }
  // 4b. UI fix 2026-12-03 (round 7, issue 3): one build timestamp for the
  // whole build. The footer used to format new Date() per page, so pages
  // rendered a second apart showed different times. Format exactly like
  // layout.tsx's fallback; the env var is inherited by `next build`.
  process.env.MUSE_BUILD_TIME = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
  log(`build timestamp for this build: ${process.env.MUSE_BUILD_TIME}`);
  // 5. The build itself.
  run("npx", ["next", "build"], "next build");
} finally {
  if (stashed) {
    if (existsSync(STASH_DIR)) {
      mkdirSync(dirname(ROUTE_DIR), { recursive: true });
      renameSync(STASH_DIR, ROUTE_DIR);
      log("restored app/match/[slug]/");
    }
    if (existsSync(STASH_PARENT)) rmSync(STASH_PARENT, { recursive: true, force: true });
  }
}
