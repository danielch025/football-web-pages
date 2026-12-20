#!/usr/bin/env python3
"""Verify the production derived match-lifecycle file (M9 fast route).

PRODUCTION (MATCH_LIFECYCLE_V1_1, landed 2026-12-05 from the GPT-approved
v1.9 design draft daily-refresh/stage/lifecycle-v19/v1.9-合同字段设计稿-2026-12-05.md).
This is the single production checker: it re-derives the inputs
independently, re-runs the production generator twice, and checks the
live derived file nextjs/data/match_lifecycle.json against both. It
never writes the derived file.

Checks, in order:
  [version]   file version is MATCH_LIFECYCLE_V1_1; the top-level note
              carries the new first-state wording "待赛果确认" and no
              old wording ("未开赛") anywhere in the file; the changelog
              lists both V1 and V1_1 (B02, v1.7/v1.8).
  [determinism] the production generator, run twice to temp files,
              exits 0 both times and produces byte-identical output
              that is byte-identical to the live derived file.
  [freshness] the file's mtime is compared with the newest input mtime
              across ALL input files (frozen batches, ledgers, ESPN
              files); the lag in seconds is logged. The file FAILS only
              if it is stale by the B08-2 rule: a newer input exists AND
              the next 11:45 (Asia/Shanghai) refresh epoch after that
              input has passed. A fresh input inside the current cycle
              does not fail.
  [rows]      check_rows() verifies every row's eight fields per state
              (state, state_zh, final_score, final_wdl, espn_event_id,
              espn_result_file, settlement, espn_mapping_gap) with the
              JSON boolean type of espn_mapping_gap (B08-1, v1.9).
  [coverage]  the file's recorded source lists (batches, ledgers, ESPN
              result files) are exactly the discovered inputs, and every
              recorded entry's SHA matches the live file on disk.
  [settlement] every formal ledger SETTLED row is a SETTLED row in the
              file; every ESPN final matching a frozen match is reflected
              (SETTLED or FINISHED); summary_by_batch is recomputed.
  [regression] the 7 Friday matches of pred-2026-12-03 are still the
              settled scores of amendment 1.
  [probes]    run_probes() exercises the production generator's pure
              functions: B05 duplicate-merge priority, B01 three-stage
              migration, B04-1 finality (ev.status.type, completed
              strictly True, cross-checked against settle.py), B04-2
              assignment from the ESPN record, B08-1 three-state field
              mapping, B08-2 STALE negative test.

Probes use fabricated fixtures in temp dirs only; they never touch
production data. The B04-1 cross-call imports settle.py (production
settlement code) and the production generator.

Usage (from nextjs/):  python3 scripts/verify-match-lifecycle.py
  --stale-gate <derived> <newest_input_mtime> <now_epoch>
              exit 0 = not stale, exit 1 = stale (B08-2; the caller must
              pass the newest input mtime across ALL input files).
"""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
# PRODUCTION (MATCH_LIFECYCLE_V1_1, landed 2026-12-05 from the GPT-approved
# v1.9 design draft). DERIVED is the live production derived file
# (read-only here -- this script never writes it); GENERATOR is the
# production generator in this directory.
NEXTJS = HERE.parent
FOOTBALL_WEB = Path("/home/hatch/workspace/github-selection/football-web")
ARCHIVE = FOOTBALL_WEB / "daily-refresh" / "archive"
LEDGER_DIR = FOOTBALL_WEB / "settlement" / "ledger"
RESULTS_DIR = FOOTBALL_WEB / "settlement" / "results"
DERIVED = NEXTJS / "data" / "match_lifecycle.json"
GENERATOR = HERE / "generate-match-lifecycle.py"

sys.path.insert(0, str(FOOTBALL_WEB / "settlement"))
import settle  # noqa: E402  (frozen TEAM_MAP / norm_name / parse_iso)

WDL_ZH = {"home": "主胜", "draw": "平局", "away": "客胜"}
FRIDAY_SEVEN = {
    # sporttery_number -> (expected final score, expected M0 hit)
    "周五002": ("0-0", False),
    "周五003": ("3-5", True),
    "周五004": ("1-1", False),
    "周五007": ("1-0", False),
    "周五008": ("0-2", True),
    "周五009": ("1-1", False),
    "周五010": ("2-2", False),
}
OLD_WORD = "未开赛"
NEW_WORD = "待赛果确认"
PREVIOUS_VERSION = "MATCH_LIFECYCLE_V1"
EXPECTED_VERSION = "MATCH_LIFECYCLE_V1_1"

fails: list[str] = []
n_checks = 0


def check(name: str, cond: bool, extra: str = "") -> None:
    global n_checks
    n_checks += 1
    print(f"{'PASS' if cond else 'FAIL'}  {name}{f' — {extra}' if extra else ''}")
    if not cond:
        fails.append(name)


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def wdl_from_score(h: int, a: int) -> str:
    return "home" if h > a else ("away" if h < a else "draw")


def next_refresh_epoch(after_epoch: float) -> float:
    """Epoch of the next 11:45 Asia/Shanghai strictly after `after_epoch`.

    The 11:45 generation task is the only refresh that may publish a new
    derived file (M11). Pure function of its argument — no clock read —
    so tests can drive it with simulated times (B08-2, v1.9).
    """
    from datetime import datetime, timedelta, timezone
    cst = timezone(timedelta(hours=8))
    dt = datetime.fromtimestamp(after_epoch, tz=cst)
    cand = dt.replace(hour=11, minute=45, second=0, microsecond=0)
    if cand <= dt:
        cand += timedelta(days=1)
    return cand.timestamp()


def is_stale(derived_mtime: float, newest_input_mtime: float,
             now_epoch: float) -> bool:
    """STALE gate (v1.9, B08-2): the derived file is stale iff a newer
    input exists that it does not cover AND the next 11:45 refresh
    after that input has already passed. A fresh input that has not yet
    had its refresh cycle is NOT stale — the file simply has not had
    its turn to update yet."""
    if newest_input_mtime <= derived_mtime:
        return False
    return now_epoch >= next_refresh_epoch(newest_input_mtime)


def discover_batches() -> list[str]:
    """Authoritative frozen-batch list (B01, v1.8): enumerate the archive.
    Duplicated here on purpose — the verify script must not import the
    generator for its main checks."""
    found = sorted(
        d.name
        for d in ARCHIVE.iterdir()
        if d.is_dir() and d.name.startswith("pred-") and (d / "status.json").is_file()
    )
    if not found:
        print("verify-match-lifecycle: FAIL: no frozen batches", file=sys.stderr)
        sys.exit(1)
    return found


def discover_ledgers() -> list[str]:
    """Authoritative formal-ledger list (B01, v1.8): settlement_pred-*.json.
    DRAFT files are never inputs."""
    found = sorted(p.name for p in LEDGER_DIR.glob("settlement_pred-*.json"))
    if not found:
        print("verify-match-lifecycle: FAIL: no formal ledgers", file=sys.stderr)
        sys.exit(1)
    return found


def load_inputs(batches: list[str], ledger_files: list[str]):
    """Read the discovered inputs with independent code. Returns
    (frozen, settled, finals, finals_by_event_id, espn_files).

    frozen: match_id -> (row, [batch_ids]); settled: match_id -> ledger
    row; finals: (norm home, norm away, epoch) -> record; the event-id
    index mirrors the generator's B04 index, built here independently
    (same B05 merge rule, written separately, not imported).
    """
    frozen: dict[str, tuple] = {}
    for batch_id in batches:
        doc = load(ARCHIVE / batch_id / "status.json")
        for m in doc["matches"]:
            mid = m["match_id"]
            row = {
                "sporttery_number": m["official"]["sporttery_number"],
                "league": m["league"]["id"],
                "home": m["teams"]["home"]["name"],
                "away": m["teams"]["away"]["name"],
                "kickoff_beijing": m["kickoff_time"],
            }
            if mid in frozen:
                check(f"{mid}: identical across frozen batches", frozen[mid][0] == row)
                frozen[mid][1].append(batch_id)
            else:
                frozen[mid] = (row, [batch_id])
    settled: dict[str, dict] = {}
    for fname in ledger_files:
        doc = load(LEDGER_DIR / fname)
        for m in doc.get("matches", []):
            if m.get("status") != "SETTLED":
                continue
            mid = m["match_id"]
            check(f"{mid}: settled only once", mid not in settled)
            tracks = {t["track"]: t for t in m["tracks"]}
            settled[mid] = {
                "batch_id": doc["batch_id"],
                "ledger_file": fname,
                "settled_at_utc": doc["settled_at_utc"],
                "settlement_run": doc.get("settlement_run"),
                "actual": m["actual"],
                "espn_event_id": m.get("espn_event_id"),
                "m0_direction": tracks["M0"]["direction"],
                "m0_hit": bool(tracks["M0"]["hit"]),
                "score_top1_predicted": m["items"]["score_top1"]["predicted"],
                "score_top1_hit": bool(m["items"]["score_top1"]["hit"]),
            }
    finals: dict[tuple, dict] = {}
    by_event: dict[str, dict] = {}
    event_key: dict[str, tuple] = {}
    espn_files = sorted(RESULTS_DIR.rglob("espn-*.json"))

    def _rank(rec: dict) -> tuple[int, str]:
        return (0 if "amendment-" not in rec["file"] else 1, rec["file"])

    def _merge(prev: dict, rec: dict) -> dict:
        if (prev["home"], prev["away"], prev["event_id"]) != (
            rec["home"], rec["away"], rec["event_id"]):
            raise ValueError(f"ESPN finals disagree: {prev} vs {rec}")
        return prev if _rank(prev) <= _rank(rec) else rec

    for p in espn_files:
        doc = load(p)
        for ev in doc.get("events", []):
            # B04-1 (v1.9): same predicate as settle.py / the generator:
            # ev.status.type, completed strictly True.
            st = ((ev.get("status") or {}).get("type") or {})
            if st.get("state") != "post" or st.get("completed") is not True:
                continue
            comp = (ev.get("competitions") or [{}])[0]
            comps = comp.get("competitors", [])
            home = away = None
            hg = ag = None
            for c in comps:
                nm = c.get("team", {}).get("displayName", "")
                try:
                    sc = int(c.get("score"))
                except (TypeError, ValueError):
                    sc = None
                if c.get("homeAway") == "home":
                    home, hg = nm, sc
                elif c.get("homeAway") == "away":
                    away, ag = nm, sc
            if home is None or away is None or hg is None or ag is None:
                check(f"{p.name} event {ev.get('id')}: post event has numeric score", False)
                continue
            epoch = int(settle.parse_iso(ev.get("date")).timestamp())
            key = (settle.norm_name(home), settle.norm_name(away), epoch)
            rec = {"home": hg, "away": ag, "event_id": str(ev.get("id")),
                   "file": "settlement/results/" + p.relative_to(RESULTS_DIR).as_posix()}
            if key in finals:
                try:
                    finals[key] = _merge(finals[key], rec)
                except ValueError:
                    check(f"ESPN finals agree for {home} vs {away}", False)
                    continue
            else:
                finals[key] = rec
            eid = rec["event_id"]
            if eid in by_event:
                if event_key[eid] != key:
                    check(f"ESPN event {eid} under a single match key", False)
                    continue
                try:
                    by_event[eid] = _merge(by_event[eid], rec)
                except ValueError:
                    check(f"ESPN finals agree for event {eid}", False)
                    continue
            else:
                by_event[eid] = rec
                event_key[eid] = key
    return frozen, settled, finals, by_event, espn_files


def check_rows(doc: dict, label: str, expected_unplayed_zh: str,
               frozen: dict, settled: dict, finals: dict, by_event: dict) -> dict:
    """Independently re-derive every row of one derived file (production) and check it field by field. Returns the state counts.
    The B04 evidence rule is enforced here too: a SETTLED row must carry
    a non-null espn_result_file that names the frozen ESPN file whose
    post + completed event agrees with the ledger actual."""
    rows = doc.get("matches", [])
    by_id = {r["match_id"]: r for r in rows}
    check(f"[{label}] row count equals frozen union",
          len(rows) == len(frozen) and len(by_id) == len(frozen),
          f"rows {len(rows)}, frozen {len(frozen)}")
    check(f"[{label}] row ids equal frozen union", set(by_id) == set(frozen))
    state_counts = {"UNPLAYED": 0, "FINISHED": 0, "SETTLED": 0}
    for mid, (frow, batches) in frozen.items():
        r = by_id.get(mid)
        if r is None:
            continue
        check(f"[{label}] {mid}: teams/kickoff/number match status.json",
              r["sporttery_number"] == frow["sporttery_number"]
              and r["league"] == frow["league"]
              and r["home"] == frow["home"]
              and r["away"] == frow["away"]
              and r["kickoff_beijing"] == frow["kickoff_beijing"])
        check(f"[{label}] {mid}: batches listed", sorted(r["batches"]) == sorted(batches))
        home_en = settle.TEAM_MAP.get(frow["home"])
        away_en = settle.TEAM_MAP.get(frow["away"])
        mapping_gap = home_en is None or away_en is None
        check(f"[{label}] {mid}: espn_mapping_gap flag",
              r.get("espn_mapping_gap") == mapping_gap)
        # B08-1 (v1.9): the flag must be a JSON boolean, not just
        # value-equal to a Python bool (0/1 or "true" would pass an
        # equality check and break the contract).
        check(f"[{label}] {mid}: espn_mapping_gap is a JSON boolean",
              isinstance(r.get("espn_mapping_gap"), bool))
        final = None
        if not mapping_gap:
            epoch = int(settle.parse_iso(frow["kickoff_beijing"]).timestamp())
            final = finals.get((settle.norm_name(home_en), settle.norm_name(away_en), epoch))
        if mid in settled:
            s = settled[mid]
            ft = s["actual"]["full_time"]
            exp_score = f"{ft['home']}-{ft['away']}"
            check(f"[{label}] {mid}: state SETTLED", r["state"] == "SETTLED")
            check(f"[{label}] {mid}: state_zh is 已结算",
                  r["state_zh"] == "已结算")
            check(f"[{label}] {mid}: final score {exp_score} from ledger",
                  r["final_score"] == exp_score and r["final_wdl"] == s["actual"]["wdl"]
                  and r["final_wdl_zh"] == WDL_ZH[s["actual"]["wdl"]])
            if final is not None:
                check(f"[{label}] {mid}: ESPN final agrees with ledger",
                      (final["home"], final["away"]) == (ft["home"], ft["away"])
                      and r["espn_event_id"] == final["event_id"]
                      and r["espn_result_file"] == final["file"])
            elif s["espn_event_id"] is not None:
                # B04: gap row — the cited event must be found by event
                # id, and its score must agree with the ledger actual.
                ev = by_event.get(str(s["espn_event_id"]))
                check(f"[{label}] {mid}: cited ESPN event found by event id",
                      ev is not None, f"event {s['espn_event_id']}")
                if ev is not None:
                    check(f"[{label}] {mid}: cited ESPN score agrees with ledger",
                          (ev["home"], ev["away"]) == (ft["home"], ft["away"])
                          and r["espn_event_id"] == ev["event_id"]
                          and r["espn_result_file"] == ev["file"])
            else:
                check(f"[{label}] {mid}: SETTLED row has ESPN evidence", False,
                      "no key match and no ledger event id")
            check(f"[{label}] {mid}: espn_result_file is present (B04 gate)",
                  r.get("espn_result_file") is not None)
            ref = r.get("settlement") or {}
            check(f"[{label}] {mid}: settlement ref",
                  ref.get("batch_id") == s["batch_id"]
                  and ref.get("ledger_file") == s["ledger_file"]
                  and ref.get("settled_at_utc") == s["settled_at_utc"]
                  and ref.get("settlement_run") == s["settlement_run"]
                  and ref.get("m0_direction") == s["m0_direction"]
                  and ref.get("m0_direction_zh") == WDL_ZH[s["m0_direction"]]
                  and ref.get("m0_hit") == s["m0_hit"]
                  and ref.get("score_top1_predicted") == s["score_top1_predicted"]
                  and ref.get("score_top1_hit") == s["score_top1_hit"])
        elif final is not None:
            exp_score = f"{final['home']}-{final['away']}"
            check(f"[{label}] {mid}: state FINISHED", r["state"] == "FINISHED")
            # B08-1 (v1.9): the FINISHED state_zh check was missing.
            check(f"[{label}] {mid}: state_zh is 已完赛",
                  r["state_zh"] == "已完赛")
            check(f"[{label}] {mid}: final score {exp_score} from ESPN",
                  r["final_score"] == exp_score
                  and r["final_wdl"] == wdl_from_score(final["home"], final["away"])
                  and r["espn_event_id"] == final["event_id"]
                  and r["espn_result_file"] == final["file"])
            check(f"[{label}] {mid}: no settlement ref when only FINISHED",
                  r.get("settlement") is None)
        else:
            check(f"[{label}] {mid}: state UNPLAYED", r["state"] == "UNPLAYED")
            check(f"[{label}] {mid}: state_zh is {expected_unplayed_zh}",
                  r["state_zh"] == expected_unplayed_zh)
            check(f"[{label}] {mid}: no score / no refs when UNPLAYED",
                  r["final_score"] is None and r["final_wdl"] is None
                  and r["espn_event_id"] is None and r["settlement"] is None
                  and r["espn_result_file"] is None)  # B08-1 (v1.9)
        state_counts[r["state"]] = state_counts.get(r["state"], 0) + 1
    check(f"[{label}] gap rows are never FINISHED",
          all(r.get("espn_mapping_gap") is False or r["state"] != "FINISHED"
              for r in rows))
    check(f"[{label}] totals field matches recount",
          doc.get("totals") == {
              "n_matches": len(rows),
              "n_unplayed": state_counts["UNPLAYED"],
              "n_finished": state_counts["FINISHED"],
              "n_settled": state_counts["SETTLED"],
          }, str(doc.get("totals")))
    return state_counts


def _espn_doc(event_id: str, home: str, away: str,
              score_home: int, score_away: int,
              date: str = "2026-12-05T03:00:00+08:00",
              state: str = "post", completed: bool = True,
              event_state=None, event_completed=None) -> dict:
    """One fabricated ESPN result doc (probe fixture only).

    Real frozen ESPN files carry the finality flag in BOTH places — the
    event-level ev.status.type (what settle.py reads) and
    competitions[0].status.type — and they agree on all 49 events in
    the 30 frozen files (0 conflicts; see TESTS). The doc therefore
    builds both, identical by default. event_state / event_completed
    override ONLY the event-level flag, to probe the precedence rule
    (B04-1): the event-level flag governs, the competitions copy never
    does. The competitors carry team ids, as real ESPN files do, so the
    doc can also be fed to settle.settle_fixtures for the cross-call.
    """
    ev_state = state if event_state is None else event_state
    ev_completed = completed if event_completed is None else event_completed
    return {"events": [{
        "id": event_id, "date": date,
        "status": {"type": {"state": ev_state, "completed": ev_completed}},
        "competitions": [{"status": {"type": {"state": state, "completed": completed}},
                          "competitors": [
                              {"homeAway": "home",
                               "team": {"id": "1", "displayName": home},
                               "score": str(score_home)},
                              {"homeAway": "away",
                               "team": {"id": "2", "displayName": away},
                               "score": str(score_away)}]}]}]}


def run_probes() -> None:
    """B01/B02/B03/B04/B05 probes (v1.8) plus the v1.9 probes
    B04-1/B04-2/B08-1/B08-2, against the production generator's pure
    functions. No production file is read or written by the probes
    themselves (the end-to-end legs use fabricated ESPN / ledger /
    batch files in temp dirs only). Follows the M9 section 3.2 probe
    convention.
    """
    spec = importlib.util.spec_from_file_location(
        "gen_prod", str(HERE / "generate-match-lifecycle.py"))
    gen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen)

    # --- B02 code checks: version + wording constants ---
    check("B02 generator version is MATCH_LIFECYCLE_V1_1",
          gen.VERSION == "MATCH_LIFECYCLE_V1_1", gen.VERSION)
    check("B02 STATE_ZH UNPLAYED is 待赛果确认",
          gen.STATE_ZH.get("UNPLAYED") == "待赛果确认")
    check("B02 changelog carries a V1_1 entry",
          any(c.get("version") == "MATCH_LIFECYCLE_V1_1"
              for c in gen.CHANGELOG)
          and any(c.get("version") == "MATCH_LIFECYCLE_V1"
                  for c in gen.CHANGELOG))

    # --- B03a: espn_mapping_gap=true, no ledger row -> UNPLAYED ---
    # 奥萨苏纳 / 比利亚雷亚尔 are real pred-2026-12-18 teams with no
    # TEAM_MAP entry; no mapping is invented for the probe. (Fixture
    # updated 2026-12-19: the original 莱比锡红牛 / 美因茨 pair gained
    # TEAM_MAP entries in the 2026-12-18 catch-up settlement, so the
    # gap premise no longer held. Check logic unchanged.)
    gap_match = {
        "match_id": "ESP1:2026-27:T050:T074",
        "sporttery_number": "周六018",
        "league": "ESP1",
        "home": "奥萨苏纳",
        "away": "比利亚雷亚尔",
        "kickoff_beijing": "2026-12-20T01:30:00+08:00",
        "batches": ["pred-2026-12-18"],
    }
    r = gen.derive_state(gap_match, {}, {}, {})
    check("B03a gap + no ledger -> UNPLAYED",
          r["state"] == "UNPLAYED" and r["espn_mapping_gap"] is True)
    check("B03a UNPLAYED state_zh is 待赛果确认",
          r["state_zh"] == "待赛果确认")
    check("B03a UNPLAYED has no score / no refs",
          r["final_score"] is None and r["final_wdl"] is None
          and r["espn_event_id"] is None and r["espn_result_file"] is None
          and r["settlement"] is None)

    # --- B03b: espn_mapping_gap=true + valid SETTLED ledger row ---
    # State priority (unchanged from v1.7): the gap never blocks a valid
    # SETTLED ledger row. Evidence (changed in v1.8, B04): the cited
    # ESPN event must be found in the frozen files by event id.
    settled_row = {
        "batch_id": "pred-2026-12-04",
        "ledger_file": "settlement_pred-2026-12-04.json",
        "settled_at_utc": "2026-12-06T23:00:00Z",
        "settlement_run": "07:00",
        "actual": {"full_time": {"home": 2, "away": 1}, "wdl": "home"},
        "espn_event_id": "401999999",
        "m0_direction": "home", "m0_hit": True,
        "score_top1_predicted": "2-1", "score_top1_hit": True,
    }
    ev_2_1 = {"home_goals": 2, "away_goals": 1, "event_id": "401999999",
              "result_file": "settlement/results/pred-2026-12-04/espn-ger.1-20261205.json"}
    r = gen.derive_state(gap_match, {gap_match["match_id"]: settled_row},
                         {}, {"401999999": ev_2_1})
    check("B03b gap + SETTLED ledger row + ESPN evidence -> SETTLED",
          r["state"] == "SETTLED" and r["final_score"] == "2-1"
          and r["final_wdl"] == "home" and r["final_wdl_zh"] == "主胜")
    check("B03b mapping gap still flagged on a SETTLED row",
          r["espn_mapping_gap"] is True)
    check("B03b ESPN evidence found by event id, file cited (B04)",
          r["espn_event_id"] == "401999999"
          and r["espn_result_file"] == ev_2_1["result_file"])
    check("B03b settlement ref carried from the ledger row",
          r["settlement"] is not None
          and r["settlement"]["ledger_file"]
          == "settlement_pred-2026-12-04.json"
          and r["settlement"]["m0_hit"] is True
          and r["settlement"]["score_top1_hit"] is True)
    # Evidence missing -> the whole run fails (v1.8 B04 rule). The v1.7
    # expectation (espn_result_file null, ledger trusted) is superseded.
    try:
        gen.derive_state(gap_match, {gap_match["match_id"]: settled_row}, {}, {})
        check("B03b evidence missing fails the run (fail-closed)", False)
    except SystemExit as e:
        check("B03b evidence missing fails the run (fail-closed)", e.code == 1,
              f"exit {e.code}")
    # End-to-end: the cited event is found through load_espn_finals.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999999", "RB Leipzig", "Mainz 05", 2, 1,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, by_event, _ = gen.load_espn_finals()
            r = gen.derive_state(gap_match,
                                 {gap_match["match_id"]: settled_row},
                                 finals, by_event)
            check("B03b end-to-end: event-id lookup finds the file",
                  r["state"] == "SETTLED"
                  and r["espn_result_file"]
                  == "settlement/results/espn-ger.1-20261205.json",
                  str(r.get("espn_result_file")))
            check("B03b end-to-end: score comes from the ESPN record",
                  r["final_score"] == "2-1"
                  and r["espn_event_id"] == "401999999")
        finally:
            gen.RESULTS_DIR = saved

    # --- B04: gap + SETTLED ESPN evidence, three failure modes ---
    # B04a: a different event/score (0-0) verifies end-to-end as well.
    settled_0_0 = dict(settled_row, espn_event_id="401999998",
                       actual={"full_time": {"home": 0, "away": 0}, "wdl": "draw"},
                       m0_direction="draw", m0_hit=False,
                       score_top1_predicted="0-0", score_top1_hit=True)
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999998", "RB Leipzig", "Mainz 05", 0, 0,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, by_event, _ = gen.load_espn_finals()
            r = gen.derive_state(gap_match,
                                 {gap_match["match_id"]: settled_0_0},
                                 finals, by_event)
            check("B04a gap + SETTLED 0-0 with ESPN evidence -> SETTLED",
                  r["state"] == "SETTLED" and r["final_score"] == "0-0"
                  and r["final_wdl"] == "draw")
            check("B04a espn_result_file has a determinate value",
                  r["espn_result_file"]
                  == "settlement/results/espn-ger.1-20261205.json")
        finally:
            gen.RESULTS_DIR = saved
    # B04b: the cited event is absent from every frozen ESPN file.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999997", "RB Leipzig", "Mainz 05", 2, 1,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, by_event, _ = gen.load_espn_finals()
            try:
                gen.derive_state(gap_match,
                                 {gap_match["match_id"]: settled_row},
                                 finals, by_event)
                check("B04b cited event absent fails the run", False)
            except SystemExit as e:
                check("B04b cited event absent fails the run", e.code == 1,
                      f"exit {e.code}")
        finally:
            gen.RESULTS_DIR = saved
    # B04c: the cited event exists but its score disagrees with the ledger.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999999", "RB Leipzig", "Mainz 05", 1, 1,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, by_event, _ = gen.load_espn_finals()
            try:
                gen.derive_state(gap_match,
                                 {gap_match["match_id"]: settled_row},
                                 finals, by_event)
                check("B04c ESPN score vs ledger mismatch fails the run", False)
            except SystemExit as e:
                check("B04c ESPN score vs ledger mismatch fails the run",
                      e.code == 1, f"exit {e.code}")
        finally:
            gen.RESULTS_DIR = saved
    # B04d: the same event in two files — the B05 priority picks the
    # top-level file for the event-id index as well.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999999", "RB Leipzig", "Mainz 05", 2, 1,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        (td / "amendment-1").mkdir()
        (td / "amendment-1" / "espn-ger.1-20261205.json").write_text(
            json.dumps(_espn_doc("401999999", "RB Leipzig", "Mainz 05", 2, 1,
                                 date="2026-12-05T22:30:00+08:00")),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, by_event, _ = gen.load_espn_finals()
            r = gen.derive_state(gap_match,
                                 {gap_match["match_id"]: settled_row},
                                 finals, by_event)
            check("B04d duplicate event: top-level file wins in by_event",
                  by_event["401999999"]["result_file"]
                  == "settlement/results/espn-ger.1-20261205.json",
                  str(by_event.get("401999999")))
            check("B04d SETTLED cites the top-level file",
                  r["state"] == "SETTLED"
                  and r["espn_result_file"]
                  == "settlement/results/espn-ger.1-20261205.json")
        finally:
            gen.RESULTS_DIR = saved

    # --- B05a: FINISHED duplicate in two frozen files, same final ---
    top = {"home_goals": 1, "away_goals": 1, "event_id": "401875522",
           "result_file": "settlement/results/pred-2026-12-03/espn-ned.1-20261204.json"}
    amend = {"home_goals": 1, "away_goals": 1, "event_id": "401875522",
             "result_file": "settlement/results/pred-2026-12-03/amendment-1/espn-ned.1-20261204.json"}
    check("B05a top-level file wins over amendment copy",
          gen.pick_espn_final_record(top, amend) is top)
    check("B05a winner is order-independent (amendment first)",
          gen.pick_espn_final_record(amend, top) is top)
    early = dict(top, result_file="settlement/results/pred-2026-12-02/espn-ned.1-20261204.json")
    late = dict(top, result_file="settlement/results/pred-2026-12-03/espn-ned.1-20261204.json")
    check("B05a lexicographically smaller path wins (same kind)",
          gen.pick_espn_final_record(late, early) is early
          and gen.pick_espn_final_record(early, late) is early)
    amend2 = dict(amend, result_file="settlement/results/pred-2026-12-03/amendment-2/espn-ned.1-20261204.json")
    check("B05a amendment-1 wins over amendment-2",
          gen.pick_espn_final_record(amend2, amend) is amend)
    # End-to-end through derive_state with the merged winner.
    telstar = {
        "match_id": "NED1:2026-27:T124:T123",
        "sporttery_number": "周五004",
        "league": "NED1",
        "home": "特尔斯达",
        "away": "格罗宁根",
        "kickoff_beijing": "2026-12-05T03:00:00+08:00",
        "batches": ["pred-2026-12-04"],
    }
    epoch = int(settle.parse_iso(telstar["kickoff_beijing"]).timestamp())
    key = (settle.norm_name("Telstar"), settle.norm_name("FC Groningen"), epoch)
    merged = gen.pick_espn_final_record(amend, top)
    r = gen.derive_state(telstar, {}, {key: merged}, {})
    check("B05a merged duplicate -> single FINISHED row, top-level file cited",
          r["state"] == "FINISHED" and r["final_score"] == "1-1"
          and r["espn_result_file"] == top["result_file"]
          and r["espn_event_id"] == "401875522")

    # --- B05b: duplicate finals that disagree -> fail-closed ---
    diff_score = dict(top, home_goals=2)
    try:
        gen.pick_espn_final_record(top, diff_score)
        check("B05b score disagreement raises (fail-closed)", False)
    except gen.EspnFinalConflict:
        check("B05b score disagreement raises (fail-closed)", True)
    diff_event = dict(top, event_id="401875523")
    try:
        gen.pick_espn_final_record(top, diff_event)
        check("B05b event_id disagreement raises (fail-closed)", False)
    except gen.EspnFinalConflict:
        check("B05b event_id disagreement raises (fail-closed)", True)
    # End-to-end through the real load path: two fabricated ESPN files in a
    # temp dir (never production), same event, different scores.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ned.1-20261204.json").write_text(
            json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)),
            encoding="utf-8")
        (td / "amendment-1").mkdir()
        (td / "amendment-1" / "espn-ned.1-20261204.json").write_text(
            json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 2, 1)),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            gen.load_espn_finals()
            check("B05b conflicting files fail the load (SystemExit)", False)
        except SystemExit as e:
            check("B05b conflicting files fail the load (SystemExit)",
                  e.code == 1, f"exit {e.code}")
        finally:
            gen.RESULTS_DIR = saved
    # Same setup, agreeing duplicates -> load succeeds, top-level cited.
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        (td / "espn-ned.1-20261204.json").write_text(
            json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)),
            encoding="utf-8")
        (td / "amendment-1").mkdir()
        (td / "amendment-1" / "espn-ned.1-20261204.json").write_text(
            json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)),
            encoding="utf-8")
        saved = gen.RESULTS_DIR
        gen.RESULTS_DIR = td
        try:
            finals, _, _ = gen.load_espn_finals()
            # Temp dir IS the results root here, so the top-level file is
            # cited as settlement/results/espn-ned.1-20261204.json (no
            # pred-2026-12-03/ prefix, unlike the production layout).
            check("B05a agreeing duplicates load, top-level file cited",
                  finals.get(key, {}).get("result_file")
                  == "settlement/results/espn-ned.1-20261204.json",
                  str(finals.get(key, {})))
        finally:
            gen.RESULTS_DIR = saved

    # --- B05c: single-file final (regression of M9 probe 1) ---
    r = gen.derive_state(telstar, {}, {key: top}, {})
    check("B05c single-file final -> FINISHED 1-1 draw",
          r["state"] == "FINISHED" and r["final_score"] == "1-1"
          and r["final_wdl"] == "draw" and r["final_wdl_zh"] == "平局"
          and r["state_zh"] == "已完赛")  # B08-1 (v1.9): state_zh assert
    check("B05c FINISHED carries event id + file, no settlement ref",
          r["espn_event_id"] == "401875522"
          and r["espn_result_file"] == top["result_file"]
          and r["settlement"] is None)

    # --- B01: three-stage migration end-to-end (sandbox) ---
    # The same frozen batch snapshot drives three generator runs with
    # evolving inputs: no ESPN final and no ledger -> UNPLAYED; ESPN
    # post + completed, no ledger -> FINISHED; ESPN final + a valid
    # SETTLED ledger row -> SETTLED. The frozen snapshot's SHA must be
    # identical before stage 1 and after stage 3.
    telstar_status = {
        "date": "2026-12-05",
        "matches": [{
            "match_id": "NED1:2026-27:T124:T123",
            "official": {"sporttery_number": "周五004"},
            "league": {"id": "NED1"},
            "teams": {"home": {"name": "特尔斯达"},
                      "away": {"name": "格罗宁根"}},
            "kickoff_time": "2026-12-05T03:00:00+08:00",
        }],
    }
    telstar_ledger = {
        "batch_id": "pred-2026-12-05",
        "settled_at_utc": "2026-12-05T23:00:00Z",
        "settlement_run": "07:00",
        "matches": [{
            "match_id": "NED1:2026-27:T124:T123",
            "status": "SETTLED",
            "actual": {"full_time": {"home": 1, "away": 1}, "wdl": "draw"},
            "espn_event_id": "401875522",
            "tracks": [{"track": "M0", "direction": "home", "hit": False}],
            "items": {"score_top1": {"predicted": "1-1", "hit": True}},
        }],
    }
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        arch = td / "archive" / "pred-2026-12-05"
        arch.mkdir(parents=True)
        status_path = arch / "status.json"
        status_path.write_text(json.dumps(telstar_status, ensure_ascii=False),
                               encoding="utf-8")
        led_dir = td / "ledger"
        led_dir.mkdir()
        led_path = led_dir / "settlement_pred-2026-12-05.json"
        led_path.write_text(json.dumps(
            dict(telstar_ledger, matches=[]), ensure_ascii=False),
            encoding="utf-8")
        res_dir = td / "results"
        res_dir.mkdir()
        # Stage 1 needs at least one ESPN file present (the loader fails
        # on an empty results dir); an unrelated post event is harmless.
        (res_dir / "espn-eng.1-20261205.json").write_text(
            json.dumps(_espn_doc("401800000", "Arsenal", "Chelsea", 2, 0,
                                 date="2026-12-05T20:30:00+08:00")),
            encoding="utf-8")
        saved = (gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR)
        saved_argv = sys.argv
        gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR = arch.parent, led_dir, res_dir
        snapshot_before = sha256_file(status_path)
        try:
            def _run_stage(out_name: str) -> dict:
                out = td / out_name
                sys.argv = ["generate-match-lifecycle.py", "--out", str(out)]
                gen.main()
                doc = json.loads(out.read_text(encoding="utf-8"))
                rows = doc.get("matches", [])
                assert len(rows) == 1, f"expected 1 row, got {len(rows)}"
                return rows[0]

            r1 = _run_stage("stage1.json")
            check("B01 stage 1: no final, no ledger -> UNPLAYED",
                  r1["state"] == "UNPLAYED"
                  and r1["state_zh"] == "待赛果确认"
                  and r1["final_score"] is None
                  and r1["espn_result_file"] is None)
            # Stage 2: the Telstar final arrives.
            (res_dir / "espn-ned.1-20261205.json").write_text(
                json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)),
                encoding="utf-8")
            r2 = _run_stage("stage2.json")
            check("B01 stage 2: ESPN post + completed, no ledger -> FINISHED",
                  r2["state"] == "FINISHED" and r2["final_score"] == "1-1"
                  and r2["espn_event_id"] == "401875522")
            check("B01 stage 2: FINISHED cites the ESPN file",
                  r2["espn_result_file"]
                  == "settlement/results/espn-ned.1-20261205.json")
            # Stage 3: the ledger row arrives.
            led_path.write_text(json.dumps(telstar_ledger, ensure_ascii=False),
                                encoding="utf-8")
            r3 = _run_stage("stage3.json")
            check("B01 stage 3: ESPN final + SETTLED ledger row -> SETTLED",
                  r3["state"] == "SETTLED" and r3["final_score"] == "1-1"
                  and r3["settlement"] is not None
                  and r3["settlement"]["ledger_file"]
                  == "settlement_pred-2026-12-05.json")
            check("B01 stage 3: SETTLED still cites the ESPN file",
                  r3["espn_result_file"]
                  == "settlement/results/espn-ned.1-20261205.json"
                  and r3["espn_event_id"] == "401875522")
            check("B01 frozen snapshot SHA unchanged across all 3 stages",
                  sha256_file(status_path) == snapshot_before)
        finally:
            gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR = saved
            sys.argv = saved_argv

    # --- v1.9 probes: B04-1 (ev.status.type finality + settle.py
    # cross-call), B04-2 (final_score assigned from the ESPN record),
    # B08-1 (full three-state field mapping), B08-2 (STALE negative
    # test). GPT v1.8 verdict, 2026-12-05. ---

    # B04-1 negative tests: one fabricated ESPN doc per variant, loaded
    # through the real load_espn_finals path (temp dir only). The
    # Telstar key is the B05a key defined above.
    def _finals_of(doc: dict) -> dict:
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            (td / "espn-ned.1-20261205.json").write_text(
                json.dumps(doc, ensure_ascii=False), encoding="utf-8")
            saved = gen.RESULTS_DIR
            gen.RESULTS_DIR = td
            try:
                finals, _, _ = gen.load_espn_finals()
                return finals
            finally:
                gen.RESULTS_DIR = saved

    check("B04-1 state=pre is not final",
          key not in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                          1, 1, state="pre", completed=True)))
    check("B04-1 completed=false is not final",
          key not in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                          1, 1, state="post", completed=False)))
    _no_status = _espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)
    del _no_status["events"][0]["status"]
    del _no_status["events"][0]["competitions"][0]["status"]
    check("B04-1 missing status is not final",
          key not in _finals_of(_no_status))
    check("B04-1 completed='true' (string) is not final",
          key not in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                          1, 1, event_completed="true")))
    check("B04-1 completed=1 (int) is not final",
          key not in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                          1, 1, event_completed=1)))
    check("B04-1 precedence: event pre beats competitions post",
          key not in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                          1, 1, state="post", completed=True,
                                          event_state="pre", event_completed=True)))
    check("B04-1 precedence: event post beats competitions pre",
          key in _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen",
                                      1, 1, state="pre", completed=False,
                                      event_state="post", event_completed=True)))

    # B04-1 cross-call: the same fabricated event through
    # settle.settle_fixtures (production settlement code) and through
    # the production generator. Finality judgement and score must agree.
    fx = {"match_id": "NED1:2026-27:T124:T123",
          "match": "特尔斯达 vs 格罗宁根",
          "kickoff_beijing": "2026-12-05T03:00:00+08:00",
          "sporttery_number": "周五004",
          # model_only so the four tracks / p_cal are "不适用" (all
          # null); the cross-call only needs the finality judgement
          # and the actual score, not the track settlement.
          "model_only": True,
          "M0_pure_model": None, "M1_market_implied": None,
          "M2_fusion_50_50": None, "M3_fusion_22_78": None,
          "score_top1": {"score": "1-1"},
          "score_top3": [{"score": "1-1"}, {"score": "2-1"}, {"score": "0-0"}],
          "total_goals_top": {"band": "2"},
          "three_band": {"bands": {"0-1": 0.3, "2-3": 0.5}, "band": "2-3"},
          "half_full_top": {"half_full": "平平"}}
    ev_post = _espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)["events"][0]
    recs = settle.settle_fixtures(
        [fx], {key: (ev_post, "espn-ned.1-20261205.json")})
    check("B04-1 cross-call: settle.py SETTLED 1-1 for the post event",
          len(recs) == 1 and recs[0]["status"] == "SETTLED"
          and recs[0]["actual"]["full_time"] == {"home": 1, "away": 1}
          and recs[0]["espn_event_id"] == "401875522", str(recs))
    gen_finals = _finals_of(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1))
    r_x = gen.derive_state(telstar, {}, gen_finals, {})
    check("B04-1 cross-call: generator FINISHED 1-1 for the same event",
          r_x["state"] == "FINISHED" and r_x["final_score"] == "1-1"
          and r_x["espn_event_id"] == "401875522")
    ev_pre_doc = _espn_doc("401875522", "Telstar", "FC Groningen", 1, 1,
                           state="post", completed=True,
                           event_state="pre", event_completed=True)
    ev_pre = ev_pre_doc["events"][0]
    recs2 = settle.settle_fixtures(
        [fx], {key: (ev_pre, "espn-ned.1-20261205.json")})
    check("B04-1 cross-call: settle.py PENDING when event status is pre",
          len(recs2) == 1 and recs2[0]["status"] == "PENDING"
          and any("ESPN 状态非终场" in str(v)
                  for v in recs2[0].get("diagnostics", {}).values()),
          str(recs2))
    r_x2 = gen.derive_state(telstar, {}, _finals_of(ev_pre_doc), {})
    check("B04-1 cross-call: generator UNPLAYED for the same pre event",
          r_x2["state"] == "UNPLAYED")

    # B04-2: final_score must be assigned from the ESPN record, not
    # from the ledger actual. The discriminator: the ledger actual
    # carries the same numbers as FLOATS (2.0/1.0), the ESPN record
    # carries ints (2/1). A ledger-sourced assignment would render
    # "2.0-1.0"; an ESPN-sourced one renders "2-1".
    settled_float_gap = {gap_match["match_id"]: {
        "batch_id": "pred-2026-12-04",
        "ledger_file": "settlement_pred-2026-12-04.json",
        "settled_at_utc": "2026-12-06T23:00:00Z",
        "settlement_run": "07:00",
        "actual": {"full_time": {"home": 2.0, "away": 1.0}, "wdl": "home"},
        "espn_event_id": "401999999",
        "m0_direction": "home", "m0_hit": True,
        "score_top1_predicted": "2-1", "score_top1_hit": True,
    }}
    by_event_2_1 = {"401999999": {"home_goals": 2, "away_goals": 1,
                                  "event_id": "401999999",
                                  "result_file": "settlement/results/espn-ger.1-20261205.json"}}
    r = gen.derive_state(gap_match, settled_float_gap, {}, by_event_2_1)
    check("B04-2 event-id route: final_score '2-1' from ESPN ints, not '2.0-1.0'",
          r["state"] == "SETTLED" and r["final_score"] == "2-1"
          and r["final_wdl"] == "home")
    settled_float_key = {telstar["match_id"]: {
        "batch_id": "pred-2026-12-05",
        "ledger_file": "settlement_pred-2026-12-05.json",
        "settled_at_utc": "2026-12-05T23:00:00Z",
        "settlement_run": "07:00",
        "actual": {"full_time": {"home": 1.0, "away": 1.0}, "wdl": "draw"},
        "espn_event_id": "401875522",
        "m0_direction": "home", "m0_hit": False,
        "score_top1_predicted": "1-1", "score_top1_hit": True,
    }}
    r = gen.derive_state(telstar, settled_float_key, {key: top}, {})
    check("B04-2 key-match route: final_score '1-1' from ESPN ints, not '1.0-1.0'",
          r["state"] == "SETTLED" and r["final_score"] == "1-1"
          and r["final_wdl"] == "draw")

    # B08-1: full three-state field mapping — every one of the eight
    # fields (state, state_zh, final_score, final_wdl, espn_event_id,
    # espn_result_file, settlement, espn_mapping_gap) asserted per
    # state, including the null rules and the JSON boolean type.
    r_un = gen.derive_state(gap_match, {}, {}, {})
    check("B08-1 UNPLAYED mapping: 8 fields + gap flag is a bool",
          r_un["state"] == "UNPLAYED" and r_un["state_zh"] == "待赛果确认"
          and r_un["final_score"] is None and r_un["final_wdl"] is None
          and r_un["espn_event_id"] is None and r_un["espn_result_file"] is None
          and r_un["settlement"] is None
          and r_un["espn_mapping_gap"] is True
          and isinstance(r_un["espn_mapping_gap"], bool))
    r_fin = gen.derive_state(telstar, {}, {key: top}, {})
    check("B08-1 FINISHED mapping: 8 fields + gap flag is a bool",
          r_fin["state"] == "FINISHED" and r_fin["state_zh"] == "已完赛"
          and r_fin["final_score"] == "1-1" and r_fin["final_wdl"] == "draw"
          and r_fin["espn_event_id"] == "401875522"
          and r_fin["espn_result_file"] == top["result_file"]
          and r_fin["settlement"] is None
          and r_fin["espn_mapping_gap"] is False
          and isinstance(r_fin["espn_mapping_gap"], bool))
    r_set = gen.derive_state(gap_match, settled_float_gap, {}, by_event_2_1)
    check("B08-1 SETTLED mapping: 8 fields + gap flag is a bool",
          r_set["state"] == "SETTLED" and r_set["state_zh"] == "已结算"
          and r_set["final_score"] == "2-1" and r_set["final_wdl"] == "home"
          and r_set["espn_event_id"] == "401999999"
          and r_set["espn_result_file"] == by_event_2_1["401999999"]["result_file"]
          and r_set["settlement"] is not None
          and r_set["espn_mapping_gap"] is True
          and isinstance(r_set["espn_mapping_gap"], bool))

    # B08-2: STALE negative test. All times are simulated (file mtimes
    # set with os.utime; the system clock is never touched):
    #   t0        = 2026-12-05 11:45:00+08:00  (old derived file generated)
    #   t_new     = t0 + 1h                    (new ESPN input arrives)
    #   deadline  = t0 + 24h = 2026-12-06 11:45 (next 11:45 after t_new)
    #   t_now     = t0 + 25h                   (past one 11:45 cycle)
    from datetime import datetime, timedelta, timezone
    cst = timezone(timedelta(hours=8))
    t0 = int(datetime(2026, 12, 5, 11, 45, tzinfo=cst).timestamp())
    t_new = t0 + 3600
    t_now = t0 + 25 * 3600
    deadline = int(next_refresh_epoch(t_new))
    check("B08-2 deadline is the next 11:45 after the new input",
          deadline == t0 + 24 * 3600,
          f"derived {t0}, input {t_new}, deadline {deadline}, now {t_now}")
    with tempfile.TemporaryDirectory() as td:
        td = Path(td)
        arch = td / "archive" / "pred-2026-12-05"
        arch.mkdir(parents=True)
        status_path = arch / "status.json"
        status_path.write_text(json.dumps(telstar_status, ensure_ascii=False),
                               encoding="utf-8")
        led_dir = td / "ledger"
        led_dir.mkdir()
        led_path = led_dir / "settlement_pred-2026-12-05.json"
        led_path.write_text(json.dumps(
            dict(telstar_ledger, matches=[]), ensure_ascii=False),
            encoding="utf-8")
        res_dir = td / "results"
        res_dir.mkdir()
        (res_dir / "espn-eng.1-20261205.json").write_text(
            json.dumps(_espn_doc("401800000", "Arsenal", "Chelsea", 2, 0,
                                 date="2026-12-05T20:30:00+08:00")),
            encoding="utf-8")
        # Pin every input mtime to one hour before the old generation.
        for p in (status_path, led_path, res_dir / "espn-eng.1-20261205.json"):
            os.utime(p, (t0 - 3600, t0 - 3600))
        saved = (gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR)
        saved_argv = sys.argv
        gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR = arch.parent, led_dir, res_dir
        try:
            old_out = td / "old.json"
            sys.argv = ["generate-match-lifecycle.py", "--out", str(old_out)]
            gen.main()
            os.utime(old_out, (t0, t0))
            # A new ESPN input arrives one hour later; the old file is
            # not regenerated.
            new_espn = res_dir / "espn-ned.1-20261205.json"
            new_espn.write_text(
                json.dumps(_espn_doc("401875522", "Telstar", "FC Groningen", 1, 1)),
                encoding="utf-8")
            os.utime(new_espn, (t_new, t_new))
            check("B08-2 STALE: old file + newer input + past one 11:45 cycle -> stale",
                  is_stale(t0, t_new, t_now) is True,
                  f"derived {t0}, input {t_new}, now {t_now}, deadline {deadline}")
            gate = subprocess.run(
                [sys.executable, str(HERE / "verify-match-lifecycle.py"),
                 "--stale-gate", str(old_out), str(t_new), str(t_now)],
                capture_output=True, text=True)
            check("B08-2 STALE: --stale-gate exits non-zero on the old file",
                  gate.returncode != 0,
                  f"exit {gate.returncode}: {gate.stdout.strip()}")
            check("B08-2 boundary: before the deadline the same file is not stale",
                  is_stale(t0, t_new, t0 + 23 * 3600) is False)
            # Regenerate: the new file covers the new input.
            new_out = td / "new.json"
            sys.argv = ["generate-match-lifecycle.py", "--out", str(new_out)]
            gen.main()
            os.utime(new_out, (t_now, t_now))
            check("B08-2 after regeneration the new file is not stale",
                  is_stale(t_now, t_new, t_now) is False)
            gate2 = subprocess.run(
                [sys.executable, str(HERE / "verify-match-lifecycle.py"),
                 "--stale-gate", str(new_out), str(t_new), str(t_now)],
                capture_output=True, text=True)
            check("B08-2 STALE: --stale-gate exits 0 after regeneration",
                  gate2.returncode == 0,
                  f"exit {gate2.returncode}: {gate2.stdout.strip()}")
        finally:
            gen.ARCHIVE, gen.LEDGER_DIR, gen.RESULTS_DIR = saved
            sys.argv = saved_argv


def main() -> None:
    # --- the live derived file under verification (read-only) ---
    if not DERIVED.is_file():
        print(f"verify-match-lifecycle: derived file missing: {DERIVED}")
        sys.exit(1)
    try:
        doc = load(DERIVED)
    except Exception as e:  # noqa: BLE001 - fail-closed on a bad file
        print(f"verify-match-lifecycle: derived file unreadable: {e}")
        sys.exit(1)
    doc_text = DERIVED.read_text(encoding="utf-8")

    # --- discover inputs once (one consistent snapshot for this run) ---
    batches = discover_batches()
    ledger_files = discover_ledgers()
    check("discovered batches are pred-* dirs with status.json",
          len(batches) >= 3, str(batches))
    check("discovered ledgers exclude DRAFT files",
          all(not f.startswith("settlement_DRAFT_") for f in ledger_files),
          str(ledger_files))
    frozen, settled, finals, by_event, espn_files = load_inputs(batches, ledger_files)
    check("frozen union is non-empty", len(frozen) > 0, f"{len(frozen)} matches")
    check("settled rows found", len(settled) > 0, f"{len(settled)} settled")
    newest_input_mtime = max(
        [ (ARCHIVE / b / "status.json").stat().st_mtime for b in batches ]
        + [ (LEDGER_DIR / f).stat().st_mtime for f in ledger_files ]
        + [ p.stat().st_mtime for p in espn_files ]
    )
    on_disk_espn = {"settlement/results/" + p.relative_to(RESULTS_DIR).as_posix(): sha256_file(p)
                    for p in espn_files}

    # --- version / note / changelog (B02) ---
    check("[prod] version is MATCH_LIFECYCLE_V1_1",
          doc.get("version") == EXPECTED_VERSION,
          str(doc.get("version")))
    note = doc.get("note", "")
    check("[prod] note uses 待赛果确认",
          NEW_WORD in note, note[:60])
    check("[prod] note has no old wording",
          OLD_WORD not in note)
    check("[prod] output contains no old wording anywhere",
          OLD_WORD not in doc_text)
    changelog = doc.get("changelog", [])
    check("[prod] changelog has V1 and V1_1 entries",
          any(c.get("version") == PREVIOUS_VERSION for c in changelog)
          and any(c.get("version") == EXPECTED_VERSION for c in changelog),
          str([c.get("version") for c in changelog]))
    check("[prod] batches equal discovered batches (B08 gate)",
          doc.get("batches") == batches,
          f"file {doc.get('batches')}, discovered {batches}")

    # --- determinism: re-run the PRODUCTION generator twice to temp
    # files; the live file must be byte-identical to a fresh run. ---
    with tempfile.TemporaryDirectory() as td:
        tmp1 = Path(td) / "match_lifecycle_run1.json"
        tmp2 = Path(td) / "match_lifecycle_run2.json"
        procs = []
        for tmp in (tmp1, tmp2):
            procs.append(subprocess.run(
                [sys.executable, str(GENERATOR), "--out", str(tmp)],
                capture_output=True, text=True, cwd=str(NEXTJS),
            ))
        check("production generator re-run 1 exit 0", procs[0].returncode == 0,
              procs[0].stderr.strip()[-300:])
        check("production generator re-run 2 exit 0", procs[1].returncode == 0,
              procs[1].stderr.strip()[-300:])
        if procs[0].returncode != 0 or procs[1].returncode != 0:
            print("verify-match-lifecycle: production generator failed, aborting")
            print(f"verify-match-lifecycle: {n_checks} checks, {len(fails)} failures")
            sys.exit(1)
        check("production re-runs are byte-identical",
              tmp1.read_bytes() == tmp2.read_bytes())
        check("live derived file is byte-identical to a fresh run",
              tmp1.read_bytes() == DERIVED.read_bytes())

    # --- freshness / STALE gate (B08-2, v1.9) ---
    # The lag is logged; the file FAILS only when it is stale by the
    # B08-2 rule (a newer input exists AND the next 11:45 refresh epoch
    # after that input has passed). A fresh input inside the current
    # 11:45 cycle does not fail the check.
    derived_mtime = DERIVED.stat().st_mtime
    now_epoch = time.time()
    lag = derived_mtime - newest_input_mtime
    deadline = next_refresh_epoch(newest_input_mtime)
    check("[prod] freshness lag is logged",
          True, f"lag {lag:.1f}s (derived {derived_mtime:.0f}, "
          f"newest input {newest_input_mtime:.0f}, deadline {deadline:.0f})")
    check("[prod] derived file is not stale (B08-2)",
          not is_stale(derived_mtime, newest_input_mtime, now_epoch),
          f"derived {derived_mtime:.0f}, newest input {newest_input_mtime:.0f}, "
          f"deadline {deadline:.0f}, now {now_epoch:.0f}")

    # --- rows: independent re-derivation + B08 gates ---
    counts = check_rows(doc, "prod", NEW_WORD,
                        frozen, settled, finals, by_event)
    # B08 full-coverage gate: sources recorded in the file must be
    # exactly the discovered input files, SHAs matching.
    src = doc.get("sources", {})
    check("[prod] B08 recorded batches cover discovered batches",
          [e["file"] for e in src.get("frozen_batches", [])]
          == [f"daily-refresh/archive/{b}/status.json" for b in batches])
    check("[prod] B08 recorded ledgers cover discovered ledgers",
          [e["file"] for e in src.get("ledgers", [])]
          == [f"settlement/ledger/{f}" for f in ledger_files])
    check("[prod] B08 recorded ESPN files equal files on disk",
          {e["file"]: e["sha256"] for e in src.get("espn_results", [])}
          == on_disk_espn)
    for entry in (src.get("frozen_batches", []) + src.get("ledgers", [])
                  + src.get("espn_results", [])):
        p = FOOTBALL_WEB / entry["file"]
        check(f"[prod] B08 SHA {entry['file']}",
              p.exists() and sha256_file(p) == entry["sha256"])
    # Every ledger SETTLED row appears as a SETTLED row.
    rows = {r["match_id"]: r for r in doc.get("matches", [])}
    check("[prod] B08 every ledger SETTLED row is a SETTLED row",
          all(rows.get(mid, {}).get("state") == "SETTLED"
              for mid in settled),
          f"{len(settled)} ledger rows")
    # Every ESPN post + completed event matching a frozen match is
    # reflected as FINISHED or SETTLED.
    key_to_mid = {}
    for mid, (frow, _) in frozen.items():
        he = settle.TEAM_MAP.get(frow["home"])
        ae = settle.TEAM_MAP.get(frow["away"])
        if he is None or ae is None:
            continue
        epoch = int(settle.parse_iso(frow["kickoff_beijing"]).timestamp())
        key_to_mid[(settle.norm_name(he), settle.norm_name(ae), epoch)] = mid
    unreflected = []
    for key, rec in finals.items():
        mid = key_to_mid.get(key)
        if mid is None:
            continue
        r = rows.get(mid)
        if r is None or r["state"] not in ("FINISHED", "SETTLED"):
            unreflected.append((mid, key))
        elif r["final_score"] != f"{rec['home']}-{rec['away']}":
            unreflected.append((mid, "score mismatch"))
    check("[prod] B08 every matching ESPN final is reflected",
          not unreflected, str(unreflected[:3]))
    # Summary per batch recomputed from rows.
    for batch_id in batches:
        in_batch = [r for r in rows.values() if batch_id in r["batches"]]
        exp = {
            "n_total": len(in_batch),
            "n_unplayed": sum(1 for r in in_batch if r["state"] == "UNPLAYED"),
            "n_finished": sum(1 for r in in_batch if r["state"] == "FINISHED"),
            "n_settled": sum(1 for r in in_batch if r["state"] == "SETTLED"),
        }
        check(f"[prod] summary_by_batch {batch_id}",
              doc.get("summary_by_batch", {}).get(batch_id) == exp,
              str(doc.get("summary_by_batch", {}).get(batch_id)))

    # --- pinned regression: the 7 Friday matches of pred-2026-12-03 ---
    # Scope by batch as well as number: sporttery numbers repeat every
    # week, so number-only matching collides with later batches' Friday
    # matches (e.g. pred-2026-12-11 周五004/周五008).
    friday = [r for r in rows.values()
              if r["sporttery_number"] in FRIDAY_SEVEN
              and "pred-2026-12-03" in r["batches"]]
    check("[prod] 7 Friday matches present", len(friday) == 7, f"got {len(friday)}")
    for r in friday:
        exp_score, exp_hit = FRIDAY_SEVEN[r["sporttery_number"]]
        check(f"[prod] {r['sporttery_number']} {r['home']} vs {r['away']}: "
              f"SETTLED {exp_score} M0 hit={exp_hit}",
              r["state"] == "SETTLED" and r["final_score"] == exp_score
              and r["settlement"]["m0_hit"] == exp_hit
              and r["settlement"]["ledger_file"]
              == "settlement_pred-2026-12-03_amendment_1.json")

    # --- v1.9 probes: B04-1 + B04-2 + B08-1 + B08-2 (plus B01/B05) ---
    run_probes()

    print()
    print(f"verify-match-lifecycle: {n_checks} checks, {len(fails)} failures")
    if fails:
        print("FAILURES:")
        for f in fails:
            print(f"  - {f}")
        sys.exit(1)
    print("verify-match-lifecycle: ALL CHECKS PASSED")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--stale-gate":
        # STALE gate only (v1.9, B08-2):
        #   verify-match-lifecycle.py --stale-gate <derived-file>
        #       <newest-input-epoch> <now-epoch>
        # Exit 1 when the derived file is stale, 0 when fresh.
        if len(sys.argv) != 5:
            print("usage: verify-match-lifecycle.py --stale-gate "
                  "<derived-file> <newest-input-epoch> <now-epoch>",
                  file=sys.stderr)
            sys.exit(2)
        derived_path = Path(sys.argv[2])
        newest = float(sys.argv[3])
        now = float(sys.argv[4])
        if not derived_path.is_file():
            print(f"STALE: derived file missing: {derived_path}")
            sys.exit(1)
        d_mtime = derived_path.stat().st_mtime
        deadline = next_refresh_epoch(newest)
        if is_stale(d_mtime, newest, now):
            print(f"STALE: derived mtime {d_mtime:.0f} predates newest input "
                  f"{newest:.0f}; refresh deadline {deadline:.0f} has "
                  f"passed (now {now:.0f})")
            sys.exit(1)
        print(f"OK: derived file is fresh (mtime {d_mtime:.0f} >= newest "
              f"input {newest:.0f} or deadline {deadline:.0f} not reached)")
        sys.exit(0)
    main()
