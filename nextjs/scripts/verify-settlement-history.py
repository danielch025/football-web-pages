#!/usr/bin/env python3
"""Independently verify nextjs/data/settlement_history.json against the
three formal settlement ledgers (read-only).

Checks, item by item (exit 1 on the first mismatch):
- derived version + exactly two batches, pred-2026-12-02 then pred-2026-12-03;
- per batch: source ledger SHA-256s match the ledger files on disk;
- per batch: row count, and every row's match_id / sporttery number /
  teams / full-time score / actual WDL equals the ledger row (12-03
  merged from main run + amendment 1, deduplicated by match_id);
- per track per row: direction + hit equal the ledger track entry;
- per track: aggregate hit count recomputed from the rows equals the
  derived aggregate, and the aggregate hit_rate / hit_ci95 / logloss /
  brier / rps + their intervals equal the ledger metrics.wdl verbatim
  (12-03 aggregates compared against amendment 1, the merged口径);
- p_cal: logloss / brier / rps are null in both ledger and derived file,
  and the derived file carries no distribution-score value for p_cal.

Usage (from nextjs/):  python3 scripts/verify-settlement-history.py
"""
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
NEXTJS = HERE.parent
LEDGER_DIR = Path(
    "/home/hatch/workspace/github-selection/football-web/settlement/ledger"
)
DERIVED = NEXTJS / "data" / "settlement_history.json"

TRACKS = ["M0", "M1", "M2", "M3", "p_cal"]
fails = []


def check(name: str, cond: bool, extra: str = "") -> None:
    print(f"{'PASS' if cond else 'FAIL'}  {name}{f' — {extra}' if extra else ''}")
    if not cond:
        fails.append(name)


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main() -> None:
    ledgers = {
        "pred-2026-12-02": load(LEDGER_DIR / "settlement_pred-2026-12-02.json"),
        "pred-2026-12-03-main": load(LEDGER_DIR / "settlement_pred-2026-12-03.json"),
        "pred-2026-12-03-amend1": load(
            LEDGER_DIR / "settlement_pred-2026-12-03_amendment_1.json"
        ),
    }
    derived = load(DERIVED)

    check("derived version", derived.get("version") == "SETTLEMENT_HISTORY_V1")
    batches = derived.get("batches", [])
    check("two batches", len(batches) == 2)
    check(
        "batch order",
        [b.get("batch_id") for b in batches]
        == ["pred-2026-12-02", "pred-2026-12-03"],
    )

    # --- 12-02: single ledger, 9/9 settled ---
    b02 = batches[0]
    l02 = ledgers["pred-2026-12-02"]
    check(
        "12-02 source SHA",
        [s["sha256"] for s in b02["sources"]]
        == [sha256_file(LEDGER_DIR / "settlement_pred-2026-12-02.json")],
    )
    check("12-02 n_settled", b02["n_settled"] == 9 and len(b02["rows"]) == 9)
    check("12-02 settled_at", b02["settled_at_utc"] == l02["settled_at_utc"])

    # --- 12-03: main (1) + amend1 (7), merged 8 ---
    b03 = batches[1]
    l03m = ledgers["pred-2026-12-03-main"]
    l03a = ledgers["pred-2026-12-03-amend1"]
    check(
        "12-03 source SHAs",
        [s["sha256"] for s in b03["sources"]]
        == [
            sha256_file(LEDGER_DIR / "settlement_pred-2026-12-03.json"),
            sha256_file(LEDGER_DIR / "settlement_pred-2026-12-03_amendment_1.json"),
        ],
    )
    check("12-03 n_settled", b03["n_settled"] == 8 and len(b03["rows"]) == 8)
    check("12-03 settled_at is amendment time", b03["settled_at_utc"] == l03a["settled_at_utc"])
    check("12-03 main settled_at recorded", b03["settled_at_main_utc"] == l03m["settled_at_utc"])

    merged = {}
    for m in l03m["matches"] + l03a["matches"]:
        if m["status"] == "SETTLED":
            merged[m["match_id"]] = m
    check("12-03 merge deduplicates to 8", len(merged) == 8)

    cases = [
        ("pred-2026-12-02", b02, {m["match_id"]: m for m in l02["matches"]}, l02["metrics"]["wdl"]),
        ("pred-2026-12-03", b03, merged, l03a["metrics"]["wdl"]),
    ]
    for batch_id, batch, ledger_rows, ledger_wdl in cases:
        by_id = {r["match_id"]: r for r in batch["rows"]}
        check(f"{batch_id}: row ids match ledger", set(by_id) == set(ledger_rows))
        for mid, lm in ledger_rows.items():
            r = by_id.get(mid)
            if r is None:
                continue
            ft = lm["actual"]["full_time"]
            check(
                f"{batch_id} {lm['sporttery_number']} score/teams/wdl",
                r["sporttery_number"] == lm["sporttery_number"]
                and r["home"] == lm["home"]
                and r["away"] == lm["away"]
                and r["actual_score"] == f"{ft['home']}-{ft['away']}"
                and r["actual_wdl"] == lm["actual"]["wdl"],
            )
            lt = {t["track"]: t for t in lm["tracks"]}
            for name in TRACKS:
                check(
                    f"{batch_id} {lm['sporttery_number']} {name} direction+hit",
                    r["tracks"][name]["direction"] == lt[name]["direction"]
                    and r["tracks"][name]["hit"] == bool(lt[name]["hit"]),
                )
        for name in TRACKS:
            agg = batch["aggregate"][name]
            lm = ledger_wdl[name]
            hits = sum(1 for r in batch["rows"] if r["tracks"][name]["hit"])
            check(f"{batch_id} {name} hits recomputed from rows", agg["hits"] == hits)
            check(
                f"{batch_id} {name} hit_rate + CI verbatim",
                agg["hit_rate"] == lm["hit_rate"] and agg["hit_ci95"] == lm["hit_ci95"],
            )
            for key in ("logloss", "brier", "rps"):
                # p_cal carries no distribution-score keys at all in the
                # ledger (only hit_rate / hit_ci95); .get keeps that honest.
                check(
                    f"{batch_id} {name} {key} + CI verbatim",
                    agg.get(key) == lm.get(key)
                    and agg.get(f"{key}_ci95") == lm.get(f"{key}_ci95"),
                )
            if name == "p_cal":
                check(
                    f"{batch_id} p_cal has no distribution scores",
                    agg["logloss"] is None
                    and agg["brier"] is None
                    and agg["rps"] is None
                    and lm["logloss"] is None
                    and lm["brier"] is None
                    and lm["rps"] is None,
                )

    print()
    if fails:
        print(f"verify-settlement-history: {len(fails)} FAILURES")
        sys.exit(1)
    print("verify-settlement-history: ALL CHECKS PASSED")


if __name__ == "__main__":
    main()
