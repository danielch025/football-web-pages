#!/usr/bin/env python3
"""Independently verify nextjs/data/settlement_history.json against the
formal settlement ledgers (read-only).

Extended 2026-12-19 from the original two batches to every settled
batch discovered in settlement/ledger/ (settlement_pred-*.json grouped
by batch_id; batches whose ledger holds 0 settled rows — carried-match
dedup batches — must have no section). The pred-2026-12-02/03 specific
checks below are kept verbatim.

Checks, item by item:
- derived version + batch list equals the discovered settled batches,
  in batch_id order, pred-2026-12-02 / pred-2026-12-03 first;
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
import re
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


LEDGER_RE = re.compile(r"^settlement_(pred-\d{4}-\d{2}-\d{2})(?:_amendment_(\d+))?\.json$")


def discover_groups() -> dict:
    groups: dict = {}
    for p in sorted(LEDGER_DIR.glob("settlement_pred-*.json")):
        m = LEDGER_RE.match(p.name)
        if not m:
            check(f"ledger filename recognised: {p.name}", False)
            continue
        g = groups.setdefault(m.group(1), {"main": None, "amendments": []})
        if m.group(2) is None:
            g["main"] = p
        else:
            g["amendments"].append((int(m.group(2)), p))
    for g in groups.values():
        g["amendments"].sort()
    return groups


def main() -> None:
    groups = discover_groups()
    derived = load(DERIVED)

    check("derived version", derived.get("version") == "SETTLEMENT_HISTORY_V1")
    batches = derived.get("batches", [])
    by_batch = {b.get("batch_id"): b for b in batches}

    # Expected sections: every discovered batch with >=1 settled row in
    # main + amendments (12-03 merges main + amendment 1; amendment 2
    # holds 0 new matches and is not a source).
    expected = []
    ledger_rows_by_batch = {}
    ledger_wdl_by_batch = {}
    source_files_by_batch = {}
    for batch_id in sorted(groups):
        g = groups[batch_id]
        main_doc = load(g["main"])
        docs = [(g["main"], main_doc)]
        for _no, p in g["amendments"]:
            docs.append((p, load(p)))
        merged = {}
        for _p, doc in docs:
            for m in doc.get("matches", []):
                if m["status"] == "SETTLED":
                    merged[m["match_id"]] = m
        if not merged:
            check(f"{batch_id}: 0-settled dedup batch has no section",
                  batch_id not in by_batch)
            continue
        expected.append(batch_id)
        ledger_rows_by_batch[batch_id] = merged
        # Aggregate source: latest amendment with settled rows (12-03:
        # amendment 1 merged口径), else the main ledger.
        agg_doc = main_doc
        src_files = [g["main"]]
        for _no, p in g["amendments"]:
            doc = load(p)
            if any(m["status"] == "SETTLED" for m in doc.get("matches", [])):
                agg_doc = doc
                src_files.append(p)
        ledger_wdl_by_batch[batch_id] = agg_doc["metrics"]["wdl"]
        source_files_by_batch[batch_id] = src_files

    check("batch list equals discovered settled batches",
          [b.get("batch_id") for b in batches] == expected,
          f"{[b.get('batch_id') for b in batches]} vs {expected}")

    # --- pred-2026-12-02 / pred-2026-12-03 specific checks (verbatim) ---
    l02 = load(LEDGER_DIR / "settlement_pred-2026-12-02.json")
    l03m = load(LEDGER_DIR / "settlement_pred-2026-12-03.json")
    l03a = load(LEDGER_DIR / "settlement_pred-2026-12-03_amendment_1.json")
    b02 = by_batch["pred-2026-12-02"]
    b03 = by_batch["pred-2026-12-03"]
    check(
        "12-02 source SHA",
        [s["sha256"] for s in b02["sources"]]
        == [sha256_file(LEDGER_DIR / "settlement_pred-2026-12-02.json")],
    )
    check("12-02 n_settled", b02["n_settled"] == 9 and len(b02["rows"]) == 9)
    check("12-02 settled_at", b02["settled_at_utc"] == l02["settled_at_utc"])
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
    merged03 = {}
    for m in l03m["matches"] + l03a["matches"]:
        if m["status"] == "SETTLED":
            merged03[m["match_id"]] = m
    check("12-03 merge deduplicates to 8", len(merged03) == 8)

    # --- generic per-batch checks ---
    for batch_id in expected:
        batch = by_batch[batch_id]
        ledger_rows = ledger_rows_by_batch[batch_id]
        ledger_wdl = ledger_wdl_by_batch[batch_id]
        check(
            f"{batch_id}: source SHAs",
            [s["sha256"] for s in batch["sources"]]
            == [sha256_file(p) for p in source_files_by_batch[batch_id]],
        )
        check(
            f"{batch_id}: n_settled",
            batch["n_settled"] == len(ledger_rows) == len(batch["rows"]),
        )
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
                # Ledger hit is 1.0/0.0, or null for a 不适用 track
                # (model-only match); derived copies null as null.
                exp_hit = None if lt[name]["hit"] is None else bool(lt[name]["hit"])
                check(
                    f"{batch_id} {lm['sporttery_number']} {name} direction+hit",
                    r["tracks"][name]["direction"] == lt[name]["direction"]
                    and r["tracks"][name]["hit"] == exp_hit,
                )
        for name in TRACKS:
            agg = batch["aggregate"][name]
            lm = ledger_wdl[name]
            hits = sum(1 for r in batch["rows"] if r["tracks"][name]["hit"])
            track_n = sum(1 for r in batch["rows"]
                          if r["tracks"][name]["hit"] is not None)
            check(f"{batch_id} {name} hits recomputed from rows", agg["hits"] == hits)
            check(f"{batch_id} {name} n recomputed from rows", agg["n"] == track_n)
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
