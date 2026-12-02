#!/usr/bin/env python3
"""Extract the 100-row per-match listing from the frozen v9 history page.

Source: the tracked repo-root history.html (v9 frozen artifact, binding v9).
The frozen history_contract.json (HISTORY_CONTRACT v1.3) carries the
per-match listing metadata (n_rows=100, credit sums, display mapping) but
NOT the rows themselves; the contract declares the rendered table in
history.html authoritative ("The page's rendered table (web/history.html,
9 columns, 100 row anchors) is authoritative"). This script mechanically
extracts those rows into nextjs/data/history_per_match_rows.json with
provenance, so the Next.js history page can render them without
hand-copying (fabrication risk) or parsing HTML at build time.

The derived file is NOT frozen data: the build (lib/contracts.ts)
re-validates it on every build against the frozen contract (100 rows,
credit sums recomputed from the rows, snapshot id, null sporttery
numbers, anchor ids, dates inside the sample range) and against the
source file SHA recorded here. Any mismatch fails the build.

Usage (from nextjs/):  python3 scripts/extract-history-rows.py
Re-run to verify reproducibility: the output must be byte-identical.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent  # repo root (migration branch)
SRC = ROOT / "history.html"
CONTRACT = ROOT / "data" / "history_contract.json"
OUT = HERE.parent / "data" / "history_per_match_rows.json"

EXPECTED_SNAPSHOT = "FINAL_REPLAY_V1"
SPORTTERY_NULL_TEXT = "无数据（未接通官方清单）"


def fail(msg: str) -> None:
    print(f"extract-history-rows: FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    src_bytes = SRC.read_bytes()
    src_sha = hashlib.sha256(src_bytes).hexdigest()
    html = src_bytes.decode("utf-8")

    contract = json.loads(CONTRACT.read_text(encoding="utf-8"))
    listing = contract["per_match_listing"]
    credit_sums = listing["credit_sums"]
    if listing["n_rows"] != 100:
        fail(f"contract per_match_listing.n_rows is {listing['n_rows']}, expected 100")
    if listing["snapshot_id"] != EXPECTED_SNAPSHOT:
        fail(f"contract per_match_listing.snapshot_id is {listing['snapshot_id']}")

    # The per-match table follows the "逐场清单" heading. Each row is
    # <tr id="row-FINAL_REPLAY_V1-{match_id}"> with 9 <td> cells.
    m = re.search(r"逐场清单", html)
    if not m:
        fail("per-match listing heading not found in source")
    tail = html[m.start():]
    row_re = re.compile(
        r'<tr id="(row-FINAL_REPLAY_V1-[^"]+)">(.*?)</tr>', re.DOTALL
    )
    rows = []
    seen_anchors = set()
    for anchor, body in row_re.findall(tail):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", body, re.DOTALL)
        if len(cells) != 9:
            fail(f"row {anchor}: expected 9 cells, got {len(cells)}")
        cells = [re.sub(r"<[^>]+>", "", c).strip() for c in cells]
        date, match_id, sporttery, snapshot_id, fixture, score, wdl, s31, tg = cells
        if anchor in seen_anchors:
            fail(f"duplicate row anchor {anchor}")
        seen_anchors.add(anchor)
        if anchor != f"row-{EXPECTED_SNAPSHOT}-{match_id}":
            fail(f"anchor {anchor} does not match match_id {match_id}")
        if snapshot_id != EXPECTED_SNAPSHOT:
            fail(f"row {anchor}: snapshot_id {snapshot_id}")
        if sporttery != SPORTTERY_NULL_TEXT:
            fail(f"row {anchor}: sporttery cell is not the null text: {sporttery!r}")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
            fail(f"row {anchor}: bad date {date!r}")
        if not re.fullmatch(
            r"(ENG1|ESP1|ITA1|GER1|FRA1):\d{4}-\d{2}:T\d{3}:T\d{3}", match_id
        ):
            fail(f"row {anchor}: bad match_id {match_id!r}")
        if not re.fullmatch(r"\d+-\d+", score):
            fail(f"row {anchor}: bad score {score!r}")
        parts = fixture.split(" vs ")
        if len(parts) != 2 or not all(p.strip() for p in parts):
            fail(f"row {anchor}: fixture does not split on ' vs ': {fixture!r}")
        for name, val in (("wdl", wdl), ("score31_top1", s31), ("total_goals_top1", tg)):
            if val not in ("命中", "未命中"):
                fail(f"row {anchor}: {name} value {val!r} is not 命中/未命中")
        rows.append(
            {
                "date": date,
                "match_id": match_id,
                "anchor_id": anchor,
                "home": parts[0].strip(),
                "away": parts[1].strip(),
                "actual_score": score,
                "wdl_m0_hit": wdl == "命中",
                "score31_top1_hit": s31 == "命中",
                "total_goals_top1_hit": tg == "命中",
            }
        )

    if len(rows) != 100:
        fail(f"extracted {len(rows)} rows, expected 100")
    keys = [(r["date"], r["match_id"]) for r in rows]
    if keys != sorted(keys):
        fail("rows are not sorted by (date, match_id) as the sample definition requires")
    date_range = contract["sample"]["date_range"]
    if not (date_range[0] <= rows[0]["date"] and rows[-1]["date"] <= date_range[1]):
        fail(f"row dates {rows[0]['date']}..{rows[-1]['date']} outside sample {date_range}")

    sums = {
        "wdl_m0": float(sum(r["wdl_m0_hit"] for r in rows)),
        "score31_top1": float(sum(r["score31_top1_hit"] for r in rows)),
        "total_goals_top1": float(sum(r["total_goals_top1_hit"] for r in rows)),
    }
    for key, want in (
        ("wdl_m0", credit_sums["wdl_m0"]),
        ("score31_top1", credit_sums["score31_top1"]),
        ("total_goals_top1", credit_sums["total_goals_top1"]),
    ):
        if sums[key] != float(want):
            fail(f"credit sum {key}: rows sum to {sums[key]}, contract says {want}")

    out = {
        "provenance": {
            "kind": "DERIVED — not frozen data; validated against the frozen contract on every build",
            "source_file": "history.html",
            "source_note": "Tracked repo-root v9 frozen artifact (binding v9); identical to football-web/web/history.html",
            "source_sha256": src_sha,
            "contract_file": "data/history_contract.json",
            "contract_id": "HISTORY_CONTRACT",
            "contract_version": contract["version"],
            "extracted_by": "nextjs/scripts/extract-history-rows.py",
            "validation": "100 rows; anchors row-FINAL_REPLAY_V1-{match_id}; sorted by (date, match_id); "
            "credit sums recomputed from rows equal contract credit_sums "
            f"(wdl_m0 {sums['wdl_m0']}, score31_top1 {sums['score31_top1']}, "
            f"total_goals_top1 {sums['total_goals_top1']}); all sporttery cells null",
        },
        "snapshot_id": EXPECTED_SNAPSHOT,
        "n_rows": 100,
        "credit_sums_recomputed": sums,
        "rows": rows,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"extract-history-rows: OK — 100 rows, source sha {src_sha[:16]}…, wrote {OUT}")
    print(
        "credit sums: wdl_m0 "
        f"{sums['wdl_m0']}, score31_top1 {sums['score31_top1']}, "
        f"total_goals_top1 {sums['total_goals_top1']}"
    )


if __name__ == "__main__":
    main()
