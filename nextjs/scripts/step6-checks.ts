// Step 6 unit checks (run: node scripts/step6-checks.ts from nextjs/).
// Node 24 runs .ts directly (type stripping). Covers: the contracts.ts
// homepage field against the raw frozen homepage_contract.json (three
// questions, blockers, shortcuts, rules, freshness); the real homepage
// (status banner + today's matches + three question cards + shortcuts,
// no fabricated data, no runtime status fetch, LiveClock kept); safety
// stubs; frozen SHAs; B5 for the new/changed code; and the post-build
// out/ checks (/ shows DATA_NOT_READY + the contract wording sentence,
// no "0 matches today" phrasing anywhere).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { getFrozenData } from "../lib/contracts.ts";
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

const frozen = getFrozenData();
const rawHomepage = JSON.parse(read("../data/homepage_contract.json")) as Record<string, unknown>;
const rawStatus = JSON.parse(read("../data/status.json")) as Record<string, unknown>;

// --- 1. contracts.ts homepage field vs the raw frozen contract ---
const hp = frozen.homepage;
check("contracts: homepage version 1.1", hp.version === "1.1");
check("contracts: homepage state REPLAY_ONLY_NON_PRODUCTION", hp.state === "REPLAY_ONLY_NON_PRODUCTION");
check(
  "contracts: homepage version/state match raw contract",
  hp.version === (rawHomepage.version as string) && hp.state === (rawHomepage.state as string),
);
const fq = rawHomepage.four_questions as Record<string, unknown>;
check(
  "contracts: four_questions defines exactly the 3 expected questions",
  Object.keys(fq).sort().join(",") === "blockers,model_state,official_list_usable",
  `got ${Object.keys(fq).sort().join(",")}`,
);
const listUsable = fq.official_list_usable as Record<string, unknown>;
check("contracts: Q1 question", hp.listUsable.question === listUsable.question);
check("contracts: Q1 status DATA_NOT_READY", hp.listUsable.status === "DATA_NOT_READY");
check("contracts: Q1 answer 不可用", hp.listUsable.answer === "不可用");
check("contracts: Q1 reason from contract", hp.listUsable.reason === listUsable.reason);
check(
  "contracts: Q1 verified 0 == fixtures 0",
  hp.listUsable.verifiedOnSaleMatches === 0 && frozen.fixtures.length === 0,
);
check(
  "contracts: wording sentence is the quoted sentence, not the rule",
  hp.listUsable.wordingSentence === "已核验在售场次为 0 场，当前无法确认官方实际在售比赛总数。",
  `got ${hp.listUsable.wordingSentence}`,
);
check(
  "contracts: wording sentence has no instruction text",
  !hp.listUsable.wordingSentence.includes("Never write") && !hp.listUsable.wordingSentence.includes("Write"),
);
const modelState = fq.model_state as Record<string, unknown>;
check("contracts: Q2 question", hp.modelState.question === modelState.question);
check("contracts: Q2 current model V1", hp.modelState.currentModel === "INTERNAL_ELO_V1");
check("contracts: Q2 candidate V1.1 unpromoted", hp.modelState.candidate === "INTERNAL_ELO_V1.1 (candidate, NOT promoted)");
check("contracts: Q2 tracks mention M2/M3", hp.modelState.tracks.includes("M2/M3"));
check(
  "contracts: Q2 verified history label + rate",
  hp.modelState.verifiedHistory.label === "V1/M0 纯模型历史命中率" &&
    hp.modelState.verifiedHistory.rate === "48.88% (978/2001 matches)",
);
check(
  "contracts: Q2 history sample + note",
  hp.modelState.verifiedHistory.sample.includes("1751") &&
    hp.modelState.verifiedHistory.note.includes("Hit rate alone"),
);
check(
  "contracts: Q2 history source Stage 1C",
  hp.modelState.verifiedHistory.source.includes("Stage 1C"),
);
const blockersQ = fq.blockers as Record<string, unknown>;
check("contracts: Q3 question", hp.blockers.question === blockersQ.question);
check(
  "contracts: Q3 four remaining blockers in order",
  hp.blockers.remaining.map((b) => b.id).join(",") === "B2,B10,B8b,RFC_3161",
);
check(
  "contracts: Q3 blocker notes + statuses",
  hp.blockers.remaining[0].status === "未解除" &&
    hp.blockers.remaining[3].status === "未就绪" &&
    hp.blockers.remaining[3].note.includes("可信时间戳"),
);
check("contracts: Q3 lifted note is B7", hp.blockers.liftedNote.includes("B7"));
const shortcuts = rawHomepage.shortcuts as Array<{ href: string; label: string; page: number }>;
check("contracts: 5 shortcuts", hp.shortcuts.length === 5);
check(
  "contracts: shortcut labels + pages match contract",
  hp.shortcuts.map((s) => `${s.page}:${s.label}`).join("|") ===
    shortcuts.map((s) => `${s.page}:${s.label}`).join("|"),
);
check("contracts: 3 rules", hp.rules.length === 3);
check("contracts: rule 2 forbids '0 matches today'", hp.rules[1].includes("0 matches today"));
check("contracts: freshness 24h", hp.freshness.listValidityHours === 24);
check(
  "contracts: freshness business-rule note present",
  hp.freshness.businessRuleNote.includes("business rule"),
);
check("contracts: freshness rule is the dual check", hp.freshness.rule.includes("Dual check"));
const pif = rawHomepage.production_interface_fields as Record<string, unknown>;
const statusEnum = pif.status_enum as string[];
check(
  "contracts: status enum covers all 4 API states",
  ["DATA_NOT_READY", "SOURCE_UNAVAILABLE", "STALE_LIST", "DATA_READY"].every((s) => statusEnum.includes(s)),
  `got ${statusEnum.join(",")}`,
);
check("contracts: frozen status still DATA_NOT_READY, 0 fixtures", frozen.status.status === "DATA_NOT_READY" && frozen.dataReady === false);
check("contracts: frozen status date + reason", frozen.status.date === rawStatus.date && frozen.status.reason === rawStatus.reason);

// --- 2. homepage page source ---
const page = stripComments(read("app/page.tsx"));
check("page: reads frozen data via getFrozenData", page.includes("getFrozenData"));
check("page: renders the three questions from the contract", page.includes("homepage.listUsable.question") && page.includes("homepage.modelState.question") && page.includes("homepage.blockers.question"));
check("page: renders wording sentence", page.includes("homepage.listUsable.wordingSentence"));
check("page: verified count via CountUp", page.includes("CountUp") && page.includes("homepage.listUsable.verifiedOnSaleMatches"));
check("page: today's matches via LiveTicker + PortalMatchday", page.includes("LiveTicker") && page.includes("PortalMatchday") && page.includes("groupFixturesByMatchday"));
check("page: empty matches text when 0 fixtures", page.includes("当前没有在售比赛"));
check("page: DATA_READY branch links to /matches/", page.includes("官方清单已接通") && page.includes('href="/matches/"'));
check("page: banner covers all 4 statuses", ["DATA_NOT_READY", "SOURCE_UNAVAILABLE", "STALE_LIST", "DATA_READY"].every((s) => page.includes(`"${s}"`)));
check("page: shortcut route map 2-6", [2, 3, 4, 5, 6].every((n) => page.includes(`${n}: "/`)));
check("page: unmapped shortcut page throws", page.includes("has no route mapping"));
check("page: renders blockers from contract", page.includes("homepage.blockers.remaining"));
check("page: renders lifted note", page.includes("homepage.blockers.liftedNote"));
check("page: renders shortcuts from contract", page.includes("homepage.shortcuts"));
check("page: renders rules from contract", page.includes("homepage.rules"));
check("page: renders freshness hours + note", page.includes("homepage.freshness.listValidityHours") && page.includes("homepage.freshness.businessRuleNote"));
check("page: LiveClock kept on the homepage", page.includes("LiveClock"));
check("page: no fabricated data", !page.includes("Math.random") && !page.includes("hardcode"));
check("page: no '今天 0 场' phrasing", !page.includes("今天 0 场"));
check("page: no '0 场比赛' phrasing", !page.includes("0 场比赛"));
check("page: no v9-only '完整集成只在' sentence", !page.includes("完整集成只在"));
check("page: no runtime status.json fetch", !page.includes("fetch(") && !page.includes("status.json"));
check("page: no DateTimeFormat / toLocale*", !page.includes("DateTimeFormat") && !page.includes("toLocale"));
check("page: no matchProb", !page.includes("matchProb"));
check("page: no English question labels", !/\b(Is the official list|Model state|blockers remaining)\b/i.test(page));

// --- 3. safety stubs ---
throws("safety: matchProb throws", () => matchProb(1500, 1500));
check("safety: logoFor returns undefined", logoFor("T024") === undefined && logoFor("T999") === undefined);

// --- 4. frozen SHAs vs manifest ---
const manifest = JSON.parse(read("data/batch_manifest.json")) as {
  status_sha256: string;
  contracts: Array<{ file: string; sha256: string }>;
};
const sha = (buf: Buffer): string => createHash("sha256").update(buf).digest("hex");
check(
  "frozen: status.json SHA matches manifest",
  sha(readFileSync(path.join(root, "..", "data", "status.json"))) === manifest.status_sha256,
);
for (const c of manifest.contracts) {
  check(
    `frozen: ${c.file} SHA matches manifest`,
    sha(readFileSync(path.join(root, "..", c.file))) === c.sha256,
  );
}

// --- 5. B5: new/changed code formats no times ---
for (const rel of ["app/page.tsx", "lib/contracts.ts"]) {
  const src = read(rel);
  check(`B5: ${rel} has no DateTimeFormat/toLocale*`, !src.includes("DateTimeFormat") && !src.includes("toLocale"));
}

// --- 6. probe residue ---
check("probe residue: no STEP6_PROBE in TS/TSX", (() => {
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...walk(p));
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const files = [...walk(path.join(root, "lib")), ...walk(path.join(root, "app")), ...walk(path.join(root, "scripts"))].filter(
    (f) => f !== path.join(root, "scripts", "step6-checks.ts"), // this file names the token in its own check
  );
  return files.every((f) => !readFileSync(f, "utf8").includes("STEP6_PROBE"));
})());

// --- 7. post-build out/ checks (skipped before the first build) ---
const outDir = path.join(root, "out");
if (!existsSync(path.join(outDir, "index.html"))) {
  skip("out: / checks", "out/ not built yet — rerun after npm run build");
} else {
  const homeRaw = readFileSync(path.join(outDir, "index.html"), "utf8");
  // React inserts <!-- --> between JSX text and expressions in static
  // HTML; strip those separators before text assertions (Step 3 lesson).
  const home = homeRaw.replace(/<!-- -->/g, "");
  check("out: / shows DATA_NOT_READY", home.includes("DATA_NOT_READY"));
  check("out: / shows the real reason", home.includes("B2 sporttery list unreachable"));
  check("out: / shows the contract wording sentence", home.includes("已核验在售场次为 0 场，当前无法确认官方实际在售比赛总数。"));
  check("out: / has no '今天 0 场' phrasing", !home.includes("今天 0 场"));
  check("out: / has no '0 场比赛' phrasing", !home.includes("0 场比赛"));
  // The contract rule itself quotes the forbidden phrase ("…must never
  // be written as '0 matches today'"). The page must not state it as a
  // fact anywhere else: after removing the rule's own quotation (visible
  // HTML entity form + the React Flight payload plain-quote form), zero
  // occurrences may remain.
  const withoutRuleQuote = home.replace(
    /written as (?:&#x27;|\\?')0 matches today(?:&#x27;|\\?')/g,
    "",
  );
  check(
    "out: / '0 matches today' appears only inside the rule quotation",
    !withoutRuleQuote.toLowerCase().includes("0 matches today"),
  );
  check("out: / three questions present", home.includes("今天官方清单是否可用？") && home.includes("模型状态如何？") && home.includes("还剩哪些阻断？"));
  check("out: / model V1 + 48.88% present", home.includes("INTERNAL_ELO_V1") && home.includes("48.88%"));
  check("out: / four blockers present", ["B2", "B10", "B8b", "RFC_3161"].every((b) => home.includes(b)));
  check("out: / B7 lifted note present", home.includes("B7"));
  check(
    "out: / five shortcut labels present",
    ["竞彩比赛列表", "单场详情", "历史冻结与结算", "推荐", "模型表现与数据状态"].every((l) => home.includes(l)),
  );
  check(
    "out: / shortcuts link the new routes (basePath-prefixed)",
    ["/matches/", "/match/", "/picks/", "/history/", "/model/"].every((r) =>
      home.includes(`href="/football-web-pages${r}"`),
    ),
  );
  check("out: / shows 今日场次 empty text", home.includes("当前没有在售比赛"));
  check("out: / has no fixture rows", !home.includes("portal-match-list"));
  check("out: / has no live ticker markup", !home.includes("live-ticker"));
  check("out: / LiveClock present", home.includes("live-clock") && home.includes("北京时间"));
  check("out: / no v9-only sentence", !home.includes("完整集成只在"));
  check("out: /match/ still empty state", readFileSync(path.join(outDir, "match", "index.html"), "utf8").includes("DATA_NOT_READY"));
  check("out: /matches/ still empty state", readFileSync(path.join(outDir, "matches", "index.html"), "utf8").includes("DATA_NOT_READY"));
  check("out: /picks/ still empty state", readFileSync(path.join(outDir, "picks", "index.html"), "utf8").includes("DATA_NOT_READY"));
  check("out: no slug pages under /match/", !readdirSync(path.join(outDir, "match")).some((e) => e !== "index.html" && e !== "index.txt"));
  const media = readdirSync(path.join(outDir, "_next", "static", "media")).filter((e) => e.endsWith(".woff2"));
  check("out: 5 local woff2", media.length === 5, `${media.length} files`);
  check("out: GSC file present", existsSync(path.join(outDir, "googlee6ec037890b1d70e.html")));
  check("out: no Google Fonts URLs", !homeRaw.includes("fonts.googleapis.com") && !homeRaw.includes("fonts.gstatic.com"));
  check("out: compat pages present", ["matches.html", "match.html", "picks.html", "history.html", "model.html"].every((f) => existsSync(path.join(outDir, f))));
}

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURES`} (${skipped} skipped)`);
process.exit(failures === 0 ? 0 : 1);
