#!/usr/bin/env python3
"""Archive rolled-off prediction batches before the daily build.

Root cause of the recurring BUILD_FAILED (6th time on 2026-12-17):
match_lifecycle.json keeps UNPLAYED rows for matches that have already
kicked off and rolled out of the current batch. splitLifecycleFixtures
requires every such row to have a pre-match prediction source, either the
current batch or a registered archived batch. Archiving was manual, so
the first build of the day failed whenever a batch rolled off overnight.

This script runs BEFORE daily_refresh.py. It finds UNPLAYED lifecycle
rows whose kickoff is already past and whose match_id is not covered by
any registered archived batch, then archives the frozen batch that
contains them (earliest such batch), byte-for-byte, and registers it in
archived-batches.ts. A candidate may overlap already-archived match_ids
only where the overlapping frozen entries are canonically identical
(carried-forward records copied verbatim, e.g. pred-2026-12-19 carries
20 entries identical to archived pred-2026-12-18 plus 5 new ones);
archived-batches.ts likewise de-duplicates exact repeats and rejects
conflicting ones.

Fail-closed: any ambiguity (no candidate, conflicting overlap,
SHA/date/count mismatch, duplicate match_id within a batch) exits 1
without writing. Idempotent: a second run finds no gap and exits 0.
--dry-run reports only.

It never edits frozen data, the ledger, or the model. The caller stages
the two changed paths (nextjs/data/archived_batches/<batch>.json and
nextjs/lib/archived-batches.ts) with the day's batch, same as the manual
recovery did on 2026-12-17.
"""
import argparse
import hashlib
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path

REGISTRY_RE = re.compile(
    r'batchId:\s*"(pred-[\d-]+)",\s*\n\s*file:\s*"([^"]+)",\s*\n'
    r'\s*date:\s*"([\d-]+)",\s*\n\s*matches:\s*(\d+),\s*\n'
    r'\s*sha256:\s*\n?\s*"([0-9a-f]{64})"'
)


def load_json(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def match_ids(status):
    return [m["match_id"] for m in status["matches"]]


def canonical_entry(entry):
    return json.dumps(entry, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"))


def entries_by_id(status):
    return {m["match_id"]: canonical_entry(m) for m in status["matches"]}


def conflicting_overlap(entries, covered_entries):
    return sorted(
        match_id
        for match_id, entry in entries.items()
        if match_id in covered_entries and covered_entries[match_id] != entry
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, help="ui-fix2 worktree root")
    ap.add_argument(
        "--archive-dir",
        required=True,
        help="daily-refresh/archive holding pred-*/status.json",
    )
    ap.add_argument(
        "--now",
        default=None,
        help="ISO time with offset; default: now in Asia/Shanghai terms "
        "of the lifecycle kickoff strings (compared as aware datetimes)",
    )
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    repo = Path(args.repo)
    archive_dir = Path(args.archive_dir)
    registry_path = repo / "nextjs/lib/archived-batches.ts"
    archived_dir = repo / "nextjs/data/archived_batches"
    lifecycle_path = repo / "nextjs/data/match_lifecycle.json"

    now = (
        datetime.fromisoformat(args.now)
        if args.now
        else datetime.now().astimezone()
    )

    registry_text = registry_path.read_text(encoding="utf-8")
    registered = {
        m.group(1): {
            "file": m.group(2),
            "date": m.group(3),
            "matches": int(m.group(4)),
            "sha256": m.group(5),
        }
        for m in REGISTRY_RE.finditer(registry_text)
    }
    if not registered:
        print("FAIL: no registered archived batches parsed", file=sys.stderr)
        return 1

    covered_entries = {}
    for batch_id, spec in registered.items():
        path = archived_dir / spec["file"]
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != spec["sha256"]:
            print(f"FAIL: SHA mismatch for registered {batch_id}", file=sys.stderr)
            return 1
        status = json.loads(raw)
        ids = match_ids(status)
        if len(ids) != spec["matches"] or len(set(ids)) != len(ids):
            print(f"FAIL: count/duplicate mismatch in {batch_id}", file=sys.stderr)
            return 1
        entries = entries_by_id(status)
        conflicts = conflicting_overlap(entries, covered_entries)
        if conflicts:
            print(
                f"FAIL: {batch_id} has conflicting overlap with earlier "
                f"archived batch: {conflicts}",
                file=sys.stderr,
            )
            return 1
        covered_entries.update(entries)
    covered = set(covered_entries)

    lifecycle = load_json(lifecycle_path)
    gap_rows = []
    for row in lifecycle["matches"]:
        if row["state"] != "UNPLAYED" or row["match_id"] in covered:
            continue
        kickoff = datetime.fromisoformat(row["kickoff_beijing"])
        if kickoff <= now:
            gap_rows.append(row)

    if not gap_rows:
        print("OK: no rolled-off gap; nothing to archive")
        return 0

    gap_ids = {r["match_id"] for r in gap_rows}
    print(f"gap: {len(gap_ids)} kicked-off UNPLAYED rows uncovered: "
          f"{sorted(gap_ids)}")

    # Candidate frozen batches: contain at least one gap id, are not
    # registered, and overlap the archived set only with canonically
    # identical carried-forward entries. Conflicting overlap remains
    # fail-closed; archived-batches.ts applies the same rule at build.
    candidates = []
    for status_path in sorted(archive_dir.glob("pred-*/status.json")):
        batch_id = status_path.parent.name
        if batch_id in registered:
            continue
        status = load_json(status_path)
        ids_list = match_ids(status)
        ids = set(ids_list)
        if len(ids) != len(ids_list):
            print(f"FAIL: duplicate match_id in candidate {batch_id}",
                  file=sys.stderr)
            return 1
        entries = entries_by_id(status)
        if ids & gap_ids and not conflicting_overlap(entries, covered_entries):
            candidates.append((batch_id, status_path, status, ids, entries))

    # Archive earliest candidates first until the gap is covered.
    # Earliest matters: pred-2026-12-13 carried the same 10 matches as
    # pred-2026-12-12 but was never pushed; the manual recovery archived
    # pred-2026-12-12. Earliest reproduces every manual choice so far.
    chosen = []
    remaining = set(gap_ids)
    for batch_id, status_path, status, ids, entries in candidates:
        if not remaining:
            break
        if ids & remaining:
            conflicts = conflicting_overlap(entries, covered_entries)
            if conflicts:
                print(
                    f"FAIL: {batch_id} has conflicting overlap with "
                    f"archived/chosen batch: {conflicts}",
                    file=sys.stderr,
                )
                return 1
            chosen.append((batch_id, status_path, status, ids))
            remaining -= ids
            covered_entries.update(entries)
    if remaining:
        print(
            "FAIL: no frozen batch with only exact-duplicate overlap "
            f"covers {sorted(remaining)}",
            file=sys.stderr,
        )
        return 1

    for batch_id, status_path, status, ids in chosen:
        date = batch_id.removeprefix("pred-")
        if status.get("date") != date or status.get("state") != "REAL_PREDICTION":
            print(f"FAIL: {batch_id} date/state mismatch", file=sys.stderr)
            return 1
        raw = status_path.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        print(f"archive {batch_id}: {len(ids)} matches, sha256 {sha}")
        if args.dry_run:
            continue
        dest = archived_dir / f"{batch_id}.json"
        if dest.exists() and dest.read_bytes() != raw:
            print(f"FAIL: {dest} exists with different bytes", file=sys.stderr)
            return 1
        shutil.copyfile(status_path, dest)
        if hashlib.sha256(dest.read_bytes()).hexdigest() != sha:
            print(f"FAIL: copy of {batch_id} not byte-identical", file=sys.stderr)
            return 1
        entry = (
            "  {\n"
            f'    batchId: "{batch_id}",\n'
            f'    file: "{batch_id}.json",\n'
            f'    date: "{date}",\n'
            f"    matches: {len(ids)},\n"
            "    sha256:\n"
            f'      "{sha}",\n'
            "  },\n"
        )
        marker = "];\n\nfunction archivedDir"
        if registry_text.count(marker) != 1:
            print("FAIL: registry insertion marker not unique", file=sys.stderr)
            return 1
        registry_text = registry_text.replace(marker, entry + marker)
        comment = (
            f"// {now.date().isoformat()} 自动归档 {batch_id}："
            f"{len(ids)} 场中已开球场次滚出当期批次，"
            "派生文件 UNPLAYED 行须有赛前预测来源（archive_rolled_batches.py）。\n"
        )
        anchor = "const ARCHIVED_BATCHES"
        registry_text = registry_text.replace(anchor, comment + anchor, 1)
        registry_path.write_text(registry_text, encoding="utf-8")

    print("OK: archived " + ", ".join(c[0] for c in chosen)
          + (" (dry-run, nothing written)" if args.dry_run else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
