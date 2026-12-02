#!/usr/bin/env python3
"""Generate the v10 binding manifest (Step 10).

Lists every file that determines the delivered Next.js output with its
SHA-256: all files under nextjs/out/, the six frozen contracts, the batch
manifest, the derived history rows, and the source files that generate the
pages (pages, lib, components, styles, config, workflow, check scripts,
completion reports).

The manifest must NOT contain its own hash (it lives in nextjs/data/,
outside out/, and is excluded from the file list by construction).

Usage: python3 scripts/generate_binding_v10.py
Writes: nextjs/data/binding_v10.json
"""
import glob
import hashlib
import json
import os
import subprocess
from datetime import datetime, timezone

NEXT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRANCH = os.path.dirname(NEXT)
OUT = os.path.join(NEXT, "out")
DATA = os.path.join(BRANCH, "data")
NDATA = os.path.join(NEXT, "data")
DEST = os.path.join(NDATA, "binding_v10.json")


def sha(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def rel(path: str, base: str) -> str:
    return os.path.relpath(path, base)


def collect() -> dict:
    files = {}
    # 1. Everything in the delivered output.
    for dirpath, _dirs, names in os.walk(OUT):
        for n in names:
            p = os.path.join(dirpath, n)
            files["out/" + rel(p, OUT)] = {
                "sha256": sha(p),
                "bytes": os.path.getsize(p),
            }
    # 2. The six frozen contracts (repo root data/).
    for n in sorted(os.listdir(DATA)):
        p = os.path.join(DATA, n)
        if os.path.isfile(p):
            files["data/" + n] = {"sha256": sha(p), "bytes": os.path.getsize(p)}
    # 3. Batch manifest + derived history rows.
    for n in ("batch_manifest.json", "history_per_match_rows.json"):
        p = os.path.join(NDATA, n)
        files["nextjs/data/" + n] = {"sha256": sha(p), "bytes": os.path.getsize(p)}
    # 4. Source files that generate the pages.
    patterns = [
        "app/**/page.tsx",
        "app/**/layout.tsx",
        "app/globals.css",
        "app/fonts/*.json",
        "app/components/*.tsx",
        "lib/*.ts",
        "next.config.*",
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        ".github/workflows/build.yml",
        "scripts/*.mjs",
        "scripts/*.py",
        "scripts/*.ts",
        "STEP*_COMPLETION_REPORT.md",
        "STEP*_CLOSURE.md",
    ]
    for pat in patterns:
        for p in sorted(glob.glob(os.path.join(NEXT, pat), recursive=True)):
            if os.path.isfile(p):
                key = "nextjs/" + rel(p, NEXT)
                if key not in files:
                    files[key] = {"sha256": sha(p), "bytes": os.path.getsize(p)}
    return files


def git_head() -> dict:
    def run(args):
        r = subprocess.run(["git"] + args, cwd=BRANCH,
                           capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else None

    head = run(["rev-parse", "HEAD"])
    dirty = run(["status", "--porcelain"]) or ""
    return {"commit": head, "dirty_files": [l for l in dirty.splitlines() if l]}


def main() -> int:
    files = collect()
    build_id = None
    bid_path = os.path.join(NEXT, ".next", "BUILD_ID")
    if os.path.exists(bid_path):
        build_id = open(bid_path, encoding="utf-8").read().strip()
    manifest = json.load(open(os.path.join(NDATA, "batch_manifest.json"),
                              encoding="utf-8"))
    binding = {
        "binding_version": "v10",
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "git": git_head(),
        "next_build_id": build_id,
        "batch_id": manifest.get("batch_id"),
        "batch_manifest_sha256": sha(os.path.join(NDATA, "batch_manifest.json")),
        "frozen_contracts_sha256": {
            n: sha(os.path.join(DATA, n)) for n in sorted(os.listdir(DATA))
            if os.path.isfile(os.path.join(DATA, n))
        },
        "file_count": len(files),
        "files": files,
    }
    with open(DEST, "w", encoding="utf-8") as f:
        json.dump(binding, f, ensure_ascii=False, indent=2, sort_keys=True)
    total = sum(v["bytes"] for v in files.values())
    print(f"binding v10: {len(files)} files, {total} bytes -> {DEST}")
    print(f"batch: {binding['batch_id']}, buildId: {build_id}")
    print(f"git HEAD: {binding['git']['commit']}, dirty: {len(binding['git']['dirty_files'])} files")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
