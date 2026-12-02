#!/usr/bin/env node
// One-off generator for the frozen batch manifest (Step 1, r2 §3.2).
// Reads the 6 frozen files in the repo-root data/ dir, computes SHA-256,
// and writes nextjs/data/batch_manifest.json. Refuses to write if any file's
// SHA differs from the v9 backup manifest (v9-backup-manifest.md) — the
// independent in-repo record. The manifest itself is then the committed,
// immutable reference that every build re-verifies (validate-frozen.mjs).
// NOTE on location: r2 §3.2 places the manifest at the frozen-data entry
// (data/). It lives in nextjs/data/ instead, because the frozen Actions
// workflow asserts exactly 6 JSON files in data/ and this step must not
// modify the workflow file. The manifest will move to data/ when the
// workflow is next revised with approval.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const DATA_DIR = join(REPO, "data");
const OUT = join(HERE, "..", "data", "batch_manifest.json");

// SHA-256 recorded in v9-backup-manifest.md (14-file backup, all MATCH).
// Independent check: the generator refuses if a file no longer matches.
const EXPECTED_SHA256 = {
  "data/history_contract.json":
    "bf5e72448e3eba6151970c9b3d8d7a707838e4844be5129a129d0130080145ca",
  "data/homepage_contract.json":
    "7a9a209f4dcf12d8cd99631242d9ac282133fd806bb13e40d9e3f5d516698674",
  "data/match_detail_contract.json":
    "27c224581a63c6846d37457d444d027007802ffe2bb0fbd9ab553725dcf5493d",
  "data/model_quality_contract.json":
    "65eb6f9843b00cab0f3ecab2d2ab0d35ba2da232fa6cb6e1522a33e34a574a5b",
  "data/picks_contract.json":
    "87f7622669cb713be8de0e90ff6d9e56ea40bd9896dfd065424cc90a4ffd81dd",
  "data/status.json":
    "4931aedd9547e1382274dbbcffcc51a53ab2af0ecba2d3fc440f64cf056718e3",
};

const CONTRACT_FILES = [
  "data/history_contract.json",
  "data/homepage_contract.json",
  "data/match_detail_contract.json",
  "data/model_quality_contract.json",
  "data/picks_contract.json",
];

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

const contracts = [];
for (const rel of CONTRACT_FILES) {
  const raw = readFileSync(join(REPO, rel));
  const sum = sha256(raw);
  if (sum !== EXPECTED_SHA256[rel]) {
    throw new Error(
      `${rel}: SHA-256 ${sum} does not match the v9 backup manifest ` +
        `(${EXPECTED_SHA256[rel]}); refusing to generate the manifest`,
    );
  }
  const json = JSON.parse(raw.toString("utf8"));
  contracts.push({
    file: rel,
    contract_id: json.contract_id ?? null,
    version: json.version ?? null,
    interface: json.interface ?? null,
    state: json.state ?? null,
    sha256: sum,
  });
}

const statusRaw = readFileSync(join(DATA_DIR, "status.json"));
const statusSum = sha256(statusRaw);
if (statusSum !== EXPECTED_SHA256["data/status.json"]) {
  throw new Error(
    `data/status.json: SHA-256 ${statusSum} does not match the v9 backup ` +
      `manifest (${EXPECTED_SHA256["data/status.json"]}); refusing to generate`,
  );
}
const status = JSON.parse(statusRaw.toString("utf8"));

const manifest = {
  batch_id: "v9-2026-12-02",
  batch_note:
    "Step 1 冻结批次清单：描述仓库根目录 data/ 的 6 份冻结文件。批次 ID 由 Step 1 指定（该批次此前无记录 ID）；文件内容本身未改动。",
  freeze_timestamp_utc: null,
  freeze_timestamp_beijing: null,
  freeze_timestamp_note:
    "6 份合同内未记录原始冻结时刻；本清单以绑定 AUDIT_WEB_BINDING_FULL_V9 的生成时刻（run_utc 2026-12-02T06:03:48Z，北京时间 2026-12-02 14:03:48）作为来源锚点。首次真实 DATA_READY 批次须记录真实冻结时刻。",
  source_binding: "AUDIT_WEB_BINDING_FULL_V9",
  source_binding_run_utc: "2026-12-02T06:03:48Z",
  source_binding_run_beijing: "2026-12-02T14:03:48+08:00",
  source_binding_file: "data/processed/audit_web_binding_full_v9.json",
  status_sha256: statusSum,
  status: {
    date: status.date ?? null,
    state: status.state ?? null,
    status: status.status ?? null,
    matches: Array.isArray(status.matches) ? status.matches.length : null,
  },
  contracts,
  generated_by: "nextjs/scripts/generate-batch-manifest.mjs (Step 1, 2026-12-02)",
  generated_note:
    "本文件为已提交的冻结清单；构建时由 scripts/validate-frozen.mjs 重新计算比对，任一文件 SHA 或合同元数据不符即构建失败。",
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`wrote ${OUT}`);
console.log(`batch_id=${manifest.batch_id} status_sha256=${statusSum.slice(0, 16)}…`);
for (const c of contracts) {
  console.log(`  ${c.file} ${c.contract_id} v${c.version} ${c.sha256.slice(0, 16)}…`);
}
