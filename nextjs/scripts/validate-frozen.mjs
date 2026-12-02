#!/usr/bin/env node
// Build-time frozen-data validation (Step 1, r2 §3.2 + §5 Step 1).
// Runs as the `prebuild` step (package.json) before every `next build`,
// and as the workflow's deeper check after its JSON-parse step.
// Checks, for the repo-root data/ dir:
//   1. all 6 frozen files exist and parse as JSON;
//   2. SHA-256 of each file matches nextjs/data/batch_manifest.json;
//   3. contract_id / version / state match the manifest;
//   4. status.json: date/state/status present, status in the API enum,
//      matches is an array.
// Any failure exits non-zero and fails the build (fail-closed). The
// per-entry fixture adaptation (strict, throws on a malformed entry) runs
// inside the Next.js build itself (lib/contracts.ts).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NEXTJS_DIR = join(HERE, "..");
const DATA_DIR = join(NEXTJS_DIR, "..", "data");
const MANIFEST_PATH = join(NEXTJS_DIR, "data", "batch_manifest.json");
const API_STATES = ["DATA_NOT_READY", "SOURCE_UNAVAILABLE", "STALE_LIST", "DATA_READY"];
const CONTRACT_FILES = [
  "history_contract.json",
  "homepage_contract.json",
  "match_detail_contract.json",
  "model_quality_contract.json",
  "picks_contract.json",
];

function fail(msg) {
  console.error(`validate-frozen: FAIL — ${msg}`);
  process.exit(1);
}
function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}
function readJson(filePath, label) {
  if (!existsSync(filePath)) fail(`${label} missing: ${filePath}`);
  const raw = readFileSync(filePath);
  try {
    return { raw, json: JSON.parse(raw.toString("utf8")) };
  } catch {
    fail(`${label} is not valid JSON: ${filePath}`);
  }
}

const { json: manifest } = readJson(MANIFEST_PATH, "batch manifest");
if (typeof manifest.batch_id !== "string" || manifest.batch_id === "") {
  fail("batch manifest has no batch_id");
}
if (typeof manifest.status_sha256 !== "string") fail("batch manifest has no status_sha256");
const expected = new Map();
for (const c of manifest.contracts ?? []) {
  if (typeof c.file !== "string" || typeof c.sha256 !== "string") {
    fail("batch manifest has a malformed contract entry");
  }
  expected.set(c.file, c);
}

// status.json
const { raw: statusRaw, json: status } = readJson(join(DATA_DIR, "status.json"), "status.json");
if (sha256(statusRaw) !== manifest.status_sha256) {
  fail(
    `status.json SHA mismatch: got ${sha256(statusRaw)}, manifest expects ${manifest.status_sha256}`,
  );
}
if (typeof status.date !== "string" || status.date === "") fail("status.json has no date");
if (typeof status.state !== "string" || status.state === "") fail("status.json has no state");
if (typeof status.status !== "string" || !API_STATES.includes(status.status)) {
  fail(`status.json has unknown status value: ${JSON.stringify(status.status)}`);
}
if (!Array.isArray(status.matches)) fail("status.json matches must be an array");

// 5 contracts
for (const file of CONTRACT_FILES) {
  const { raw, json } = readJson(join(DATA_DIR, file), file);
  const meta = expected.get(`data/${file}`);
  if (!meta) fail(`batch manifest has no entry for data/${file}`);
  if (sha256(raw) !== meta.sha256) {
    fail(`${file} SHA mismatch: got ${sha256(raw)}, manifest expects ${meta.sha256}`);
  }
  if (json.contract_id !== meta.contract_id) {
    fail(`${file} contract_id mismatch: got ${JSON.stringify(json.contract_id)}, manifest expects ${meta.contract_id}`);
  }
  if (json.version !== meta.version) {
    fail(`${file} version mismatch: got ${JSON.stringify(json.version)}, manifest expects ${meta.version}`);
  }
  if (json.state !== meta.state) {
    fail(`${file} state mismatch: got ${JSON.stringify(json.state)}, manifest expects ${meta.state}`);
  }
}

console.log(
  `validate-frozen: OK — batch ${manifest.batch_id}, 6/6 files parse, ` +
    `6/6 SHA-256 match manifest, status=${status.status}, ` +
    `state=${status.state}, matches=${status.matches.length}`,
);
