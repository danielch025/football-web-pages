#!/usr/bin/env python3
"""Generate the derived formal-settlement file for the history page.

Source (READ-ONLY, never written): the formal settlement ledgers in
~/workspace/github-selection/football-web/settlement/ledger/:
  settlement_pred-2026-12-02.json
  settlement_pred-2026-12-03.json            (main run: 1 settled, 7 pending)
  settlement_pred-2026-12-03_amendment_1.json (09:00 top-up: the other 7)

Output (DERIVED, re-validated on every build by lib/contracts.ts):
  nextjs/data/settlement_history.json

Rules, mirroring scripts/extract-history-rows.py:
- Nothing is recomputed or invented. Per-match rows are copied from the
  ledgers; aggregate metrics are copied verbatim from the ledger
  metrics.wdl (including Wilson 95% intervals and the logloss / Brier /
  RPS triples with their intervals).
- 12-03 is shown MERGED: main run (1 settled) + amendment 1 (7 settled),
  deduplicated by match_id, sorted by kickoff_beijing. The aggregate for
  12-03 is taken from amendment 1's metrics, which is already the merged
 口径 (n_settled 8) — never recomputed here.
- p_cal carries direction hit rate + Wilson interval ONLY. Its logloss /
  brier / rps are null in the ledgers by design (p_cal is not a
  normalised distribution, so no distribution scores are computed —
  ledger per-track note: "p_cal 非归一化分布，不算分布分数"). The
  derived file keeps them null and the page renders "—（不适用）".
- The output is deterministic (sorted keys, indent 2, trailing newline):
  re-running must produce a byte-identical file.

Usage (from nextjs/):  python3 scripts/generate-settlement-history.py
Then verify:            python3 scripts/verify-settlement-history.py
"""
import hashlib
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
NEXTJS = HERE.parent
LEDGER_DIR = Path(
    "/home/hatch/workspace/github-selection/football-web/settlement/ledger"
)
OUT = NEXTJS / "data" / "settlement_history.json"

LEDGER_1202 = LEDGER_DIR / "settlement_pred-2026-12-02.json"
LEDGER_1203_MAIN = LEDGER_DIR / "settlement_pred-2026-12-03.json"
LEDGER_1203_AMEND1 = LEDGER_DIR / "settlement_pred-2026-12-03_amendment_1.json"

TRACKS = ["M0", "M1", "M2", "M3", "p_cal"]
TRACK_LABELS = {
    "M0": "M0 纯模型",
    "M1": "M1 市场隐含",
    "M2": "M2 融合 50/50（实验基线）",
    "M3": "M3 融合（实验参数）",
    "p_cal": "校准概率",
}
WDL_ZH = {"home": "主胜", "draw": "平局", "away": "客胜"}


def fail(msg: str) -> None:
    print(f"generate-settlement-history: FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def load(p: Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001 - fail-closed with the cause
        fail(f"cannot read {p}: {e}")
        raise AssertionError("unreachable")


def beijing_str(utc_iso: str) -> str:
    """'2026-12-03T22:56:40Z' -> '2026-12-04 06:56（北京时间）' (data, not
    runtime formatting: the page renders this literal string)."""
    dt = datetime.strptime(utc_iso, "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=timezone.utc
    )
    bj = dt + timedelta(hours=8)
    return bj.strftime("%Y-%m-%d %H:%M") + "（北京时间）"


def settled_row(m: dict) -> dict:
    actual = m.get("actual")
    if m.get("status") != "SETTLED" or not actual:
        fail(f"match {m.get('match_id')} is not SETTLED; generator only emits settled rows")
    ft = actual["full_time"]
    tracks = {}
    for t in m["tracks"]:
        name = t["track"]
        if name not in TRACKS:
            fail(f"unexpected track {name} in {m['match_id']}")
        tracks[name] = {
            "direction": t["direction"],
            "direction_zh": WDL_ZH[t["direction"]],
            "hit": bool(t["hit"]),
        }
    if sorted(tracks) != sorted(TRACKS):
        fail(f"match {m['match_id']} does not carry all five tracks")
    return {
        "match_id": m["match_id"],
        "sporttery_number": m["sporttery_number"],
        "kickoff_beijing": m["kickoff_beijing"],
        "home": m["home"],
        "away": m["away"],
        "actual_score": f"{ft['home']}-{ft['away']}",
        "actual_wdl": actual["wdl"],
        "actual_wdl_zh": WDL_ZH[actual["wdl"]],
        "tracks": tracks,
    }


def aggregate(metrics_wdl: dict, n_settled: int) -> dict:
    out = {}
    for name in TRACKS:
        m = metrics_wdl[name]
        if m.get("logloss") is None and name != "p_cal":
            fail(f"track {name}: logloss is null but track is not p_cal")
        if name == "p_cal" and (
            m.get("logloss") is not None
            or m.get("brier") is not None
            or m.get("rps") is not None
        ):
            fail("p_cal must not carry logloss/brier/rps (ledger design)")
        out[name] = {
            "label": TRACK_LABELS[name],
            "n": n_settled,
            "hits": int(round(m["hit_rate"] * n_settled)),
            "hit_rate": m["hit_rate"],
            "hit_ci95": m["hit_ci95"],
            "rps": m.get("rps"),
            "rps_ci95": m.get("rps_ci95"),
            "logloss": m.get("logloss"),
            "logloss_ci95": m.get("logloss_ci95"),
            "brier": m.get("brier"),
            "brier_ci95": m.get("brier_ci95"),
        }
    return out


def build_batch_1202() -> dict:
    ledger = load(LEDGER_1202)
    if ledger["batch_id"] != "pred-2026-12-02":
        fail("12-02 ledger batch_id mismatch")
    settled = [m for m in ledger["matches"] if m["status"] == "SETTLED"]
    if len(settled) != 9 or len(ledger["matches"]) != 9:
        fail(f"12-02 ledger must hold 9/9 settled, got {len(settled)}/{len(ledger['matches'])}")
    rows = [settled_row(m) for m in settled]
    rows.sort(key=lambda r: r["kickoff_beijing"])
    return {
        "batch_id": "pred-2026-12-02",
        "settlement_run": ledger["settlement_run"],
        "settled_at_utc": ledger["settled_at_utc"],
        "settled_at_beijing": beijing_str(ledger["settled_at_utc"]),
        "n_settled": 9,
        "n_pending": 0,
        "note": "主跑账本一次结算 9 场。",
        "sources": [
            {
                "file": "settlement/ledger/settlement_pred-2026-12-02.json",
                "sha256": sha256_file(LEDGER_1202),
                "role": "主跑账本（全部 9 场）",
            }
        ],
        "rows": rows,
        "aggregate": aggregate(ledger["metrics"]["wdl"], 9),
    }


def build_batch_1203() -> dict:
    main = load(LEDGER_1203_MAIN)
    amend = load(LEDGER_1203_AMEND1)
    if main["batch_id"] != "pred-2026-12-03" or amend["batch_id"] != "pred-2026-12-03":
        fail("12-03 ledger batch_id mismatch")
    if amend.get("amends", {}).get("sha256") != sha256_file(LEDGER_1203_MAIN):
        fail("amendment 1 does not record the main 12-03 ledger SHA")
    main_settled = [m for m in main["matches"] if m["status"] == "SETTLED"]
    amend_settled = [m for m in amend["matches"] if m["status"] == "SETTLED"]
    if len(main_settled) != 1 or len(amend_settled) != 7:
        fail(f"12-03 must merge 1 main + 7 amendment settled, got {len(main_settled)} + {len(amend_settled)}")
    merged = {m["match_id"]: m for m in main_settled + amend_settled}
    if len(merged) != 8:
        fail("12-03 merged rows must deduplicate to 8 by match_id")
    rows = [settled_row(m) for m in merged.values()]
    rows.sort(key=lambda r: r["kickoff_beijing"])
    return {
        "batch_id": "pred-2026-12-03",
        "settlement_run": main["settlement_run"],
        "settled_at_utc": amend["settled_at_utc"],
        "settled_at_beijing": beijing_str(amend["settled_at_utc"]),
        "settled_at_main_utc": main["settled_at_utc"],
        "n_settled": 8,
        "n_pending": 0,
        "note": "主跑 07:00 结算 1 场，09:00 修订 1 补记 7 场；逐场为两份账本合并（按比赛编号去重，共 8 场），聚合指标取修订 1 的合并口径。",
        "sources": [
            {
                "file": "settlement/ledger/settlement_pred-2026-12-03.json",
                "sha256": sha256_file(LEDGER_1203_MAIN),
                "role": "主跑账本（1 场已结算）",
            },
            {
                "file": "settlement/ledger/settlement_pred-2026-12-03_amendment_1.json",
                "sha256": sha256_file(LEDGER_1203_AMEND1),
                "role": "修订 1（补记 7 场；聚合指标为合并口径）",
            },
        ],
        "rows": rows,
        # Aggregates come from amendment 1: its metrics are already the
        # merged 8-match口径. Never recomputed here.
        "aggregate": aggregate(amend["metrics"]["wdl"], 8),
    }


def main() -> None:
    for p in (LEDGER_1202, LEDGER_1203_MAIN, LEDGER_1203_AMEND1):
        if not p.exists():
            fail(f"ledger missing: {p}")
    doc = {
        "version": "SETTLEMENT_HISTORY_V1",
        "generated_by": "nextjs/scripts/generate-settlement-history.py",
        "note": "派生文件：只读三份正式结算账本生成，不改写账本、不重算聚合指标。"
        "12-03 为主跑 + 修订 1 的合并口径（8 场）。p_cal 只给方向命中率，"
        "不给对数损失 / Brier / RPS（账本设计：校准概率非归一化分布）。",
        "batches": [build_batch_1202(), build_batch_1203()],
    }
    text = json.dumps(doc, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    OUT.write_text(text, encoding="utf-8")
    print(f"generate-settlement-history: wrote {OUT}")
    print(f"  sha256: {hashlib.sha256(text.encode('utf-8')).hexdigest()}")
    for b in doc["batches"]:
        print(f"  {b['batch_id']}: {b['n_settled']} settled, "
              f"M0 {b['aggregate']['M0']['hits']}/{b['n_settled']}")


if __name__ == "__main__":
    main()
