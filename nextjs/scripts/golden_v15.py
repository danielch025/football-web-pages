#!/usr/bin/env python3
"""Step 11 golden tests, v15 (re-run of the v14 143 on the Next.js output,
re-bound to the unplayed-enumeration fix + the live pred-2026-12-06 batch:
27 on sale, 15 fixtures + 14 archived unplayed + 17 settled, DATA_READY).

v13 changes vs v12 (state-aware rebind to the 1.6 contract):
  G081 - contract v1.4 -> v1.6: the v1.5 narrative definition block is now
  part of the contract ("narrative" in dc, no narrative data in any frozen
  match entry); the v1.6 lifecycle definition block is asserted in full
  (11 keys, 3 states with zh, 8 rule keys, TEAM_MAP version ids in
  sources, field_spec 8 keys, changelog cites MATCH_LIFECYCLE_V1_1).
  G092/G106/G107 - live counts re-bound: on sale 41 -> 50, predicted
  22 -> 29, uncovered 19 -> 21, list 60 -> 50, not on sale 19 -> 0;
  the homepage wording now names the five major leagues and the single
  M0-only match (model-only probability, no market odds).
  G077/G078/G103 - unchanged (state-aware checks derive counts from the
  frozen contracts; registry unchanged).
  G131 - reads the v13 reproducibility artifact (v13 rebuild
  idempotency), not the v12 file.

v14 changes vs v13 (M10 fix: lifecycle enumeration over the full derived
file; settled single pages generated from archived batches):
  G077 - matches-page link set is now the frozen current-batch ids PLUS
  the lifecycle SETTLED ids (archived batches), not the current batch
  alone: the finished zone legitimately links settled single pages.
  First v14 run (before this rebind): 142/143, only G077 failed
  (linked=46 frozen=29) — the failure was exactly this intended
  change, no other assertion moved.

v15 changes vs v14 (unplayed-enumeration fix 2026-12-06 + batch roll
pred-2026-12-05 -> pred-2026-12-06):
  G077 - matches-page link set is now the frozen current-batch ids PLUS
  ALL lifecycle ids (UNPLAYED + FINISHED + SETTLED, derived from
  match_lifecycle.json): archived UNPLAYED rows render on /matches/
  since the 2026-12-06 fix, so the finished-zone-only derivation is
  no longer the full link set.
  G092/G106/G107 - live counts re-bound to pred-2026-12-06: on sale
  50 -> 27, predicted 29 -> 15, uncovered 21 -> 12, list 50 -> 27,
  not on sale 0 -> 0; the homepage wording sentence and the picks
  contract verified_on_sale_matches follow the frozen contracts.
  First v15 run (before this rebind): 139/143, failures
  [G077, G092, G106, G107] — G077 the intended change, the other
  three the batch roll, no other assertion moved.

Structure (r2 §8.4: business assertions must not be lowered; selectors and
wording may adapt):
  G001-G064  model 1A/1B/1C, re-executed from the frozen test_golden.py
             (lines 1-299) — write-free by construction.
  G065-G072  Step 6 freeze engineering, re-executed from test_golden.py
             (lines 301-505) with the metadata write neutralised
             (``with open(_meta_path6, "w")`` -> ``if False:``); the
             frozen records are never written.
  G073-G076  Step 6.1/7, re-executed from test_golden.py (lines 507-695)
             with the metadata write neutralised the same way.
  G077-G114  web tests, adapted to nextjs/out/ (visible-text extraction
             strips <script>/<style> so RSC payload copies are not
             double-counted; phrase matching is whitespace-normalised).
  G115-G123  newly implemented from preregistration-web-page6-quality.md
             (defined in v9, never executed then).
  G124-G143  web tests, adapted as G077-G114.

The runner is READ-ONLY except for its own receipt
(nextjs/data/golden_tests_v15.json). It never writes into
~/workspace/github-selection/football-web, never re-runs the v9 builders
as-is (they would overwrite frozen v9 records), and never edits a
failing assertion to make it pass.

Usage: python3 scripts/golden_v15.py
Exit 0 iff all 143 tests PASS.
"""
import hashlib
import html as _html
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

BRANCH = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NEXT = os.path.join(BRANCH, "nextjs")
OUT = os.path.join(NEXT, "out")
DATA = os.path.join(BRANCH, "data")          # frozen 6 JSON (repo root)
NDATA = os.path.join(NEXT, "data")           # batch manifest, history rows
WEB = os.path.expanduser("~/workspace/github-selection/football-web")
SRC = os.path.join(WEB, "src")
WEBDATA = os.path.join(WEB, "data")
RECEIPT = os.path.join(NDATA, "golden_tests_v15.json")

RESULTS = []


def check(tid, name, ok, actual=""):
    RESULTS.append({"id": tid, "name": name,
                    "result": "PASS" if ok else "FAIL", "actual": str(actual)})
    print(f"[{'PASS' if ok else 'FAIL'}] {tid} {name}: {actual}")


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def jload(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def raw(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def vis(path):
    """Visible text of a built page: scripts/styles stripped, tags removed,
    entities unescaped, blank lines dropped. Avoids counting RSC payload
    copies of the same text."""
    s = raw(path)
    s = re.sub(r"<script[^>]*>.*?</script>", " ", s, flags=re.S)
    s = re.sub(r"<style[^>]*>.*?</style>", " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", "\n", s)
    s = _html.unescape(s)
    return "\n".join(ln.strip() for ln in s.splitlines() if ln.strip())


def dom(path):
    """Raw HTML with <script> blocks removed (for attribute counts such as
    row anchors, thead, tables)."""
    s = raw(path)
    return re.sub(r"<script[^>]*>.*?</script>", " ", s, flags=re.S)


def norm(s):
    return re.sub(r"\s+", "", s)


def vcontains(path, phrase):
    """Whitespace-normalised visible-text containment."""
    return norm(phrase) in norm(vis(path))


# ---------------------------------------------------------------------------
# G001-G076: re-execute the frozen test_golden.py sections.
# ---------------------------------------------------------------------------
def run_frozen_part(label, line_from, line_to, preamble, expected_ids,
                    neutralise=None):
    """Cut lines [line_from, line_to] (1-based, inclusive) from the frozen
    test_golden.py, prepend `preamble`, neutralise the metadata write if
    named, run in a temp dir with cwd=WEB, and record each expected id."""
    tg = os.path.join(SRC, "test_golden.py")
    lines = open(tg, encoding="utf-8").read().splitlines(keepends=True)
    cut = "".join(lines[line_from - 1:line_to])
    if neutralise:
        assert neutralise in cut, f"{label}: neutralise target not found"
        cut = cut.replace(neutralise, "if False:  # v11: metadata write disabled\n", 1)
    script = preamble + cut
    with tempfile.TemporaryDirectory(prefix="golden_v11_") as td:
        p = os.path.join(td, f"part_{label}.py")
        with open(p, "w", encoding="utf-8") as f:
            f.write(script)
        r = subprocess.run([sys.executable, p], cwd=WEB,
                           capture_output=True, text=True, timeout=600)
    passes = len(re.findall(r"\[PASS\]", r.stdout))
    all_pass = "ALL PASS" in r.stdout
    ok = r.returncode == 0 and all_pass and passes == len(expected_ids)
    detail = (f"exit={r.returncode} all_pass={all_pass} "
              f"pass_lines={passes}/{len(expected_ids)}")
    if not ok:
        detail += "\nSTDOUT tail:\n" + "\n".join(r.stdout.splitlines()[-15:])
        detail += "\nSTDERR tail:\n" + "\n".join(r.stderr.splitlines()[-10:])
    for tid in expected_ids:
        check(tid, f"frozen part {label}", ok, detail)
    return ok


def run_parts():
    # The frozen test script must be the v9-bound one, or the line ranges
    # below may not mean what they meant in v9.
    binding = jload(os.path.join(WEBDATA, "processed",
                                 "audit_web_binding_full_v9.json"))
    bound_tg = binding["files"]["src/test_golden.py"]["sha256"]
    actual_tg = sha(os.path.join(SRC, "test_golden.py"))
    check("G000", "test_golden.py is the v9-bound file (line ranges valid)",
          actual_tg == bound_tg, f"{actual_tg[:12]} vs bound {bound_tg[:12]}")
    if actual_tg != bound_tg:
        return False

    # Record the three metadata files' SHAs before the parts run; the
    # parts must not rewrite them (their writes are neutralised).
    meta_files = {
        "golden_tests_step6.json": os.path.join(WEBDATA, "processed",
                                                "golden_tests_step6.json"),
        "golden_tests_step6_1.json": os.path.join(WEBDATA, "processed",
                                                  "golden_tests_step6_1.json"),
        "golden_tests_1C.csv": os.path.join(WEBDATA, "processed",
                                            "golden_tests_1C.csv"),
    }
    before = {k: sha(p) for k, p in meta_files.items() if os.path.exists(p)}

    # Part A runs from a temp-dir copy, so its own __file__-based
    # sys.path insert would point at the temp dir; insert SRC first.
    pre_a = (
        "import os, sys\n"
        f"sys.path.insert(0, {SRC!r})\n"
    )
    pre_b = (
        "import math, os, sys\n"
        f"sys.path.insert(0, {SRC!r})\n"
        "from model import lambdas, dixon_coles_matrix, derive_plays\n"
    )
    pre_c = (
        "import math, os, sys\n"
        f"sys.path.insert(0, {SRC!r})\n"
        "import json as _json, hashlib as _hashlib, datetime as _dt\n"
        "from model import lambdas, dixon_coles_matrix, derive_plays\n"
        "from model import lambdas, dixon_coles_matrix\n"
        "def _sha6(path):\n"
        "    h = _hashlib.sha256()\n"
        "    with open(path, 'rb') as f:\n"
        "        for chunk in iter(lambda: f.read(1 << 20), b''):\n"
        "            h.update(chunk)\n"
        "    return h.hexdigest()\n"
    )
    ok = True
    ok &= run_frozen_part("A", 1, 299, pre_a,
                   [f"G{i:03d}" for i in range(1, 65)])
    ok &= run_frozen_part("B", 301, 505, pre_b,
                   [f"G{i:03d}" for i in range(65, 73)],
                   neutralise='with open(_meta_path6, "w") as _f:')
    ok &= run_frozen_part("C", 507, 695, pre_c,
                   [f"G{i:03d}" for i in range(73, 77)],
                   neutralise='with open(_meta_path61, "w") as _f:')
    after = {k: sha(p) for k, p in meta_files.items() if os.path.exists(p)}
    check("G000b", "frozen v9 metadata files unchanged by the parts run",
          before == after, f"{len(before)} files, unchanged={before == after}")
    return ok


# ---------------------------------------------------------------------------
# G077-G114: web tests adapted to nextjs/out/. The ID -> name mapping is
# the v9 one (data/processed/golden_tests_web.json, 58 entries); business
# assertions are kept, selectors/wording adapted to the Next.js output.
# ---------------------------------------------------------------------------
PAGES = {
    "index": "index.html",
    "matches": "matches/index.html",
    "match": "match/index.html",
    "picks": "picks/index.html",
    "history": "history/index.html",
    "model": "model/index.html",
}
FIXTURE_VALUES = ("Bournemouth", "Brentford", "ENG1:", "T024", "T027")


def _out(rel):
    return os.path.join(OUT, rel)


def _w(rel):
    return os.path.join(WEB, rel)


def _wd(rel):
    return os.path.join(WEBDATA, rel)


def test_g077_g114():
    status = jload(os.path.join(DATA, "status.json"))
    manifest = jload(os.path.join(NDATA, "batch_manifest.json"))
    b9 = jload(_wd("processed/audit_web_binding_full_v9.json"))
    sys.path.insert(0, SRC)
    import match_detail as _md

    # G077 — Page 2 state-aware (status.json + matches page).
    # DATA_READY (live): the matches page lists exactly the frozen
    # fixtures (link set == frozen match_ids, counts agree with the
    # manifest), no empty-state text, no v9 fixture values.
    # v15 (unplayed-enumeration fix): the link set is the frozen
    # current-batch ids PLUS ALL lifecycle ids (UNPLAYED + FINISHED +
    # SETTLED, derived from match_lifecycle.json, not hard-coded):
    # archived UNPLAYED rows now render on /matches/ too, and the
    # finished zone legitimately links settled single pages. (The M10
    # acceptance checks separately assert the homepage on-sale section
    # slugs == frozen ids PLUS archived UNPLAYED ids, not frozen alone.)
    # DATA_NOT_READY: the v9 empty-state assertions (branch preserved,
    # not exercised on the live DATA_READY run).
    import urllib.parse as _up77
    _st77 = status.get("status")
    _frozen77 = [m["match_id"] for m in status.get("matches", [])]
    _m77 = vis(_out(PAGES["matches"]))
    _dom77 = dom(_out(PAGES["matches"]))
    _linked77 = {_up77.unquote(x)
                 for x in re.findall(r'/match/([^/<>]+)/', _dom77)}
    _n77 = manifest["status"]["matches"]
    _lc77 = jload(os.path.join(NDATA, "match_lifecycle.json"))
    _lc77_ids = {m["match_id"] for m in _lc77.get("matches", [])}
    if _st77 == "DATA_READY":
        ok = ("已就绪" in _m77
              and "官方在售清单暂未接通" not in _m77
              and "DATA_NOT_READY" not in _m77
              and ("已出预测" + str(_n77) + "场") in norm(_m77)
              and _linked77 == set(_frozen77) | _lc77_ids
              and len(_frozen77) == _n77
              and not any(v in _m77 for v in FIXTURE_VALUES))
        _branch77 = "DATA_READY"
    else:
        ok = (_st77 == "DATA_NOT_READY"
              and status.get("matches") == []
              and all(v is None for v in status.get("official_fields", {}).values())
              and "DATA_NOT_READY" in _m77
              and "官方在售清单暂未接通" in _m77
              and vcontains(_out(PAGES["matches"]), "在售 0 场")
              and _dom77.count("match_id") == 0
              and not any(v in _m77 for v in FIXTURE_VALUES))
        _branch77 = "DATA_NOT_READY"
    check("G077", "Page 2 state-aware (DATA_READY: frozen fixtures listed; DATA_NOT_READY: empty state)",
          ok, "branch=" + _branch77 + " status=" + str(_st77) + " manifest_matches=" + str(_n77) + " linked=" + str(len(_linked77)) + " frozen=" + str(len(_frozen77)) + " lifecycle=" + str(len(_lc77_ids)))

    # G078 — no fabricated official data, split (GPT r2) into three
    # assertion classes. (a) State-independent invariants: no placeholder
    # text, no v9 fixture values outside history, history carries
    # REPLAY_ONLY + contract + SHA-256. (b) DATA_NOT_READY-only: the
    # empty-state branch must still exist in the page sources (code-level
    # on live DATA_READY data; the rendered check runs only when the
    # live status really is DATA_NOT_READY). (c) DATA_READY-only: the
    # live pages show the frozen batch consistently (counts derived
    # from the frozen status + homepage contract, not hard-coded).
    ok78a = True
    det78a = []
    for name, rel in PAGES.items():
        v = vis(_out(rel))
        if "框架占位 · 未实现" in v:
            ok78a = False
            det78a.append(name + ": placeholder present")
        if name != "history" and any(f in v for f in FIXTURE_VALUES):
            ok78a = False
            det78a.append(name + ": v9 fixture value present")
    hv = vis(_out(PAGES["history"]))
    ok78a = ok78a and "REPLAY_ONLY" in hv and "data/history_contract.json" in hv \
        and "SHA-256" in hv
    _matches_src78 = raw(os.path.join(NEXT, "app", "matches", "page.tsx"))
    _index_src78 = raw(os.path.join(NEXT, "app", "page.tsx"))
    _picks_src78 = raw(os.path.join(NEXT, "app", "picks", "page.tsx"))
    ok78b = ("官方在售清单暂未接通" in _matches_src78
             and 'status.status === "DATA_NOT_READY"' in _matches_src78
             and 'case "DATA_NOT_READY"' in _index_src78
             and "No recommendations" in _picks_src78)
    if status.get("status") == "DATA_NOT_READY":
        ok78b = ok78b and "DATA_NOT_READY" in vis(_out(PAGES["matches"])) \
            and "官方在售清单暂未接通" in vis(_out(PAGES["matches"]))
    _hc78 = jload(os.path.join(DATA, "homepage_contract.json"))
    _n_sale78 = _hc78["four_questions"]["official_list_usable"]["verified_on_sale_matches"]
    _n_pred78 = len(status.get("matches", []))
    if status.get("status") == "DATA_READY":
        _ix78 = vis(_out(PAGES["index"]))
        _mt78 = vis(_out(PAGES["matches"]))
        _pk78 = vis(_out(PAGES["picks"]))
        _slug78 = _out("match/" + status["matches"][0]["match_id"] + "/index.html")
        ok78c = ("官方清单已接通" in _ix78
                 and ("在售" + str(_n_sale78) + "场") in norm(_ix78)
                 and ("已出预测" + str(_n_pred78) + "场") in norm(_ix78)
                 and "已就绪" in _mt78
                 and ("已出预测" + str(_n_pred78) + "场") in norm(_mt78)
                 and "已就绪" in _pk78
                 and "可发布推荐0条" in norm(_pk78)
                 and "推荐状态：暂未开放" in norm(_pk78)
                 and "已就绪" in vis(_slug78))
    else:
        ok78c = True  # DATA_READY-only branch: not applicable on this run
    check("G078", "no fabricated official data, split: (a) invariants + (b) DATA_NOT_READY-only branch + (c) DATA_READY-only live consistency",
          ok78a and ok78b and ok78c,
          "invariants=" + str(ok78a) + " (" + ("; ".join(det78a) or "clean") + ") not_ready_branch=" + str(ok78b) + " ready_live=" + str(ok78c) + " live_status=" + str(status.get("status")) + " on_sale=" + str(_n_sale78) + " predicted=" + str(_n_pred78))

    # G079 — handicap reference lines: original + rounded + rule + probs.
    rec = jload(_wd("processed/handicap_reference_lines_web.json"))
    s = rec["summary"]
    recs = rec["records"]
    hb = [r for r in recs
          if abs(r["original_bet365_ah_line"]
                 - (int(r["original_bet365_ah_line"]) + 0.5)) < 1e-9]
    hb_ok = all(r["rounded_line_reference"]
                == round(r["original_bet365_ah_line"]) for r in hb)
    four = all(r.get("rounding_rule", "").startswith("Python round()")
               and r.get("resulting_probabilities") is not None
               and r.get("play_probabilities_match_freeze")
               and r.get("rounded_line_matches_original") for r in recs)
    ok = (s["verdict"] == "PASS" and s["n_records"] == 200
          and s["n_missing_original_line"] == 0
          and s["n_round_mismatches"] == 0
          and s["n_probability_mismatches"] == 0
          and len(recs) == 200 and hb_ok and four)
    check("G079", "handicap reference lines: 200 records, 0 missing/round/prob mismatch, half-to-even",
          ok, f"verdict={s['verdict']} records={len(recs)} half-boundary={len(hb)} ok={hb_ok} four_fields={four}")

    # G080 — web hash binding (9 files) + fallback rule + six pages exist.
    web9 = ["web/index.html", "web/matches.html", "web/match.html",
            "web/picks.html", "web/history.html", "web/model.html",
            "web/style.css", "web/googlee6ec037890b1d70e.html",
            "web/.nojekyll"]
    hold = all(os.path.exists(_w(k)) and sha(_w(k)) == b9["files"][k]["sha256"]
               for k in web9 if k in b9["files"])
    hold_n = sum(1 for k in web9
                 if k in b9["files"] and os.path.exists(_w(k))
                 and sha(_w(k)) == b9["files"][k]["sha256"])
    ok = (hold_n == len([k for k in web9 if k in b9["files"]])
          and _md.FALLBACK_RULE
          == "KICKOFF_TIME_UNAVAILABLE -> PREVIOUS_DAY_ELO_FALLBACK"
          and all(os.path.exists(_out(r)) for r in PAGES.values()))
    check("G080", "v9 web binding (9 files) untouched + fallback rule defined + six out/ pages exist",
          ok, f"web_files_match={hold_n}/{len(web9)} fallback_rule={_md.FALLBACK_RULE[:20]}...")

    # G081 — page-3 contract v1.6 (live) + five-play layout.
    # v1.6 = v1.5 (model_inputs (1a) + three-band values (1b) + narrative
    # definition block) + lifecycle definition block (v1.9 design draft).
    # No narrative DATA in any frozen match entry (0 manuscripts in this
    # batch); lifecycle data lives only in the derived file (route A).
    dc = jload(os.path.join(DATA, "match_detail_contract.json"))
    slug_src = raw(os.path.join(NEXT, "app", "match", "[slug]", "page.tsx"))
    _lc81 = dc.get("lifecycle", {})
    _st81 = jload(os.path.join(DATA, "status.json"))
    ok81a = (dc.get("contract_id") == "MATCH_DETAIL_CONTRACT"
             and dc.get("version") == "1.6"
             and dc.get("state") == "REAL_PREDICTION"
             and "narrative" in dc
             and not any("narrative" in m for m in _st81["matches"])
             and set(_lc81.keys())
             == {"fields", "settlement_fields", "field_spec", "note", "states",
                 "rules", "display_priority", "sources", "missing_handling",
                 "changelog", "values_now"}
             and _lc81["fields"]
             == ["state", "state_zh", "final_score", "final_wdl",
                 "espn_event_id", "espn_result_file", "settlement",
                 "espn_mapping_gap"]
             and set(_lc81["field_spec"].keys())
             == {"state", "state_zh", "final_score", "final_wdl",
                 "espn_event_id", "espn_result_file", "settlement",
                 "espn_mapping_gap"}
             and set(_lc81["states"].keys()) == {"FINISHED", "SETTLED", "UNPLAYED"}
             and _lc81["states"]["FINISHED"]["zh"] == "已完赛"
             and _lc81["states"]["SETTLED"]["zh"] == "已结算"
             and _lc81["states"]["UNPLAYED"]["zh"] == "待赛果确认"
             and set(_lc81["rules"].keys())
             == {"espn_evidence_required", "event_id_route",
                 "final_state_reading", "finished_multi_file", "hard_rules",
                 "priority", "settled_score_source", "stickiness"}
             and "f7dd5fb2e660" in _lc81["sources"]["team_map"]
             and "3d91c831d559" in _lc81["sources"]["team_map"]
             and "38 entries" in _lc81["sources"]["team_map"]
             and "MATCH_LIFECYCLE_V1_1" in _lc81["changelog"]
             and "MATCH_LIFECYCLE_V1_1" in _lc81["values_now"]
             and "route A" in _lc81["note"]
             and dc.get("model_inputs", {}).get("fields")
             == ["elo_home", "elo_away", "lambda_home", "lambda_away", "elo_source"]
             and set(dc.get("api_states", {}).keys())
             == {"DATA_NOT_READY", "SOURCE_UNAVAILABLE", "STALE_LIST", "DATA_READY"}
             and set(dc.get("page_states", {}).keys())
             == {"NO_SELECTION", "IDENTITY_MISMATCH"}
             and set(dc.get("failure_mapping", {}).keys())
             == {"HTTP_500", "REQUEST_TIMEOUT", "INVALID_JSON",
                 "MISSING_STATUS", "UNKNOWN_STATUS"}
             and all(dc["failure_mapping"][k]["api_state"] == "SOURCE_UNAVAILABLE"
                     for k in dc.get("failure_mapping", {}))
             and dc["five_plays_layout"]["win_draw_lose"]["fields"]
             == ["M0_pure_model", "M1_market_implied", "M2_fusion_50_50",
                 "M3_fusion_22_78"]
             and dc["five_plays_layout"]["half_full"]["status"] == "RESEARCH_ONLY"
             and dc["routing"]["production"] == "/match/[match_id] (Next.js)"
             and dc["routing"]["static_prototype"] == "match.html?match_id={match_id}")
    ok81b = (all(h in slug_src for h in ("胜平负", "让球", "比分", "总进球", "半全场"))
             and all(t in slug_src for t in ("纯模型 M0", "市场隐含 M1",
                                            "融合 50/50 M2", "融合 22/78 M3"))
             and "官方让球线" in slug_src and "参考线" in slug_src
             and ("只作研究" in slug_src or "为研究参数" in slug_src)
             and "已就绪" in vis(_out(PAGES["match"]))
             and "官方在售清单暂未接通" not in vis(_out(PAGES["match"]))
             and "已就绪" in vis(_out("match/" + status["matches"][0]["match_id"] + "/index.html"))
             and "胜平负" in vis(_out("match/" + status["matches"][0]["match_id"] + "/index.html"))
             and "官方赔率" in vis(_out("match/" + status["matches"][0]["match_id"] + "/index.html")))
    # T024 appears in the slug source only inside a // comment (line 31)
    # documenting the Step 4 slug-encoding observation, not as rendered
    # fixture data; strip comments before the fixture check.
    _slug_code = re.sub(r"//[^\n]*", "", slug_src)
    _slug_code = re.sub(r"/\*.*?\*/", "", _slug_code, flags=re.S)
    ok81c = (not any(v in _slug_code for v in ("Bournemouth", "Brentford", "ENG1:", "T024"))
             and not any(v in vis(_out(PAGES["match"])) for v in FIXTURE_VALUES)
             and "STATUS_UNAVAILABLE" not in slug_src)
    ok81d = not any(v in json.dumps(dc, ensure_ascii=False)
                    for v in ("Bournemouth", "Brentford", "T024"))
    check("G081", "page-3 contract v1.6 + five-play layout, live DATA_READY render, no retired STATUS_UNAVAILABLE",
          ok81a and ok81b and ok81c and ok81d,
          f"contract={ok81a} slug_source={ok81b} no_fixture={ok81c} contract_clean={ok81d}")

    # G082 — unified-state decision matrix (14 cases, match_detail.decide_state).
    _VALID82 = "ENG1:2026-27:T024:T027"
    _ABSENT82 = "ENG1:2026-27:T024:T028"
    _cases82 = [
        (("http_error", None, None), ("SOURCE_UNAVAILABLE", "HTTP_500")),
        (("timeout", None, None), ("SOURCE_UNAVAILABLE", "REQUEST_TIMEOUT")),
        (("bad_json", None, None), ("SOURCE_UNAVAILABLE", "INVALID_JSON")),
        (("missing_status", {}, None), ("SOURCE_UNAVAILABLE", "MISSING_STATUS")),
        (("ok", {"status": "DATA_NOT_READY", "matches": []}, _VALID82), ("DATA_NOT_READY", None)),
        (("ok", {"status": "DATA_NOT_READY", "matches": [{"match_id": "X"}]}, None), ("DATA_NOT_READY", None)),
        (("ok", {"status": "WEIRD"}, None), ("SOURCE_UNAVAILABLE", "UNKNOWN_STATUS")),
        (("ok", {"status": "SOURCE_UNAVAILABLE"}, None), ("SOURCE_UNAVAILABLE", "UNKNOWN_STATUS")),
        (("ok", {"status": "STALE_LIST"}, None), ("STALE_LIST", None)),
        (("ok", {"status": "DATA_READY", "matches": []}, None), ("NO_SELECTION", None)),
        (("ok", {"status": "DATA_READY", "matches": [{"match_id": _VALID82, "official": {"sporttery_number": "001"}}]}, _ABSENT82), ("IDENTITY_MISMATCH", None)),
        (("ok", {"status": "DATA_READY", "matches": [{"match_id": _VALID82, "official": {"sporttery_number": None}}]}, _VALID82), ("IDENTITY_MISMATCH", None)),
        (("ok", {"status": "DATA_READY", "matches": [{"match_id": _VALID82, "official": {"sporttery_number": "001"}}]}, _VALID82), ("DATA_READY", None)),
        (("ok", {"status": "DATA_READY", "matches": [{"match_id": _VALID82, "official": {"sporttery_number": "001"}}]}, "../etc/passwd"), ("IDENTITY_MISMATCH", None)),
    ]
    _bad82 = []
    for _c, _want in _cases82:
        _got = _md.decide_state(*_c)
        if (_got[0], _got[2]) != _want:
            _bad82.append((_c, _want, _got))
    ok82b = ("decodeURIComponent(rawSlug)" in slug_src
             and "notFound()" in slug_src
             and "dynamicParams = false" in slug_src
             and set(dc["failure_mapping"].keys())
             == {"HTTP_500", "REQUEST_TIMEOUT", "INVALID_JSON",
                 "MISSING_STATUS", "UNKNOWN_STATUS"})
    check("G082", "unified-state decision matrix (14 cases, SOURCE_UNAVAILABLE + reason_code)",
          not _bad82 and ok82b, f"matrix_failures={_bad82 or 'none'} slug_mirror={ok82b}")

    # G083 — production interface fields reserved (defined, not live).
    hc = jload(os.path.join(DATA, "homepage_contract.json"))
    pf83 = dc["production_interface_fields"]
    ok = (pf83["fields"] == {
              "data_source": None, "official_last_update_time": None,
              "last_successful_fetch_at": None, "server_generated_at": None,
              "freshness": None, "failure_reason": None, "cache_state": None,
              "official_list_version": None, "publishing_allowed": False}
          and pf83["status_enum"] == ["DATA_NOT_READY", "SOURCE_UNAVAILABLE",
                                      "STALE_LIST", "DATA_READY"]
          and "update_time_split" in pf83
          and "Never use build/system time" in pf83["update_time_split"]["rule"]
          and pf83["freshness_thresholds"]["list_validity_hours"] == 24)
    check("G083", "production interface fields reserved (9 fields null, publishing not allowed)",
          ok, "PIF fields/publishing_allowed/status_enum/update_time_split verified")

    # G084 — fallback synthetic test (3 branches + real-data sweep).
    sy84 = jload(_wd("processed/fallback_synthetic_test_6_1.json"))
    ok84a = (sy84["verdict"] == "PASS"
             and all(c["pass"] for c in sy84["cases"])
             and len(sy84["cases"]) == 3)
    ok84b = (_md.resolve_elo_cutoff("2026-09-12", "2026-09-12T14:00:00Z", True)["path"] == "kickoff"
             and _md.resolve_elo_cutoff("2026-09-12", None, True)["path"] == _md.FALLBACK_RULE
             and _md.resolve_elo_cutoff("2026-09-12", None, True)["elo_cutoff_date"] == "2026-09-11"
             and _md.resolve_elo_cutoff("2026-09-12", None, True)["staleness_days"] == 1
             and _md.resolve_elo_cutoff("2026-08-14", None, False)["path"] == "NOT_AVAILABLE"
             and _md.resolve_elo_cutoff("2026-08-14", None, False)["fallback_used"] is False)
    ok84c = (sy84["real_data_sweep"]["n_training_matches"] == 3733
             and sy84["real_data_sweep"]["n_missing_kickoff"] == 0
             and sy84["real_data_sweep"]["n_fallback_in_sample"] == 0
             and sy84["three_way_audit_evidence"]["max_dev_prevday_vs_kickoff"] == 0.0)
    check("G084", "fallback synthetic test (3 branches + real-data sweep 3733/3733)",
          ok84a and ok84b and ok84c,
          f"record={ok84a} resolver={ok84b} sweep={ok84c}")

    # G085 — Page-1 draft hash binding (11 files) + audit-trail exception.
    bd85 = jload(_wd("processed/audit_web_binding_page1_draft.json"))
    _UNTOUCHED85 = {"preregistration-web-page1-homepage.md",
                    "data/processed/fallback_lag_precision.json",
                    "data/processed/render_check_page1.json"}
    ok85a = (len(bd85["files"]) == 11
             and all(sha(_w(rel)) == info["sha256"]
                     for rel, info in bd85["files"].items()
                     if rel in _UNTOUCHED85)
             and "data/processed/audit_web_binding_page1_draft.json"
             not in bd85["files"])
    ex85 = jload(_wd("processed/audit_trail_exception_6_1.json"))
    ok85b = (ex85["status"] == "AUDIT_TRAIL_EXCEPTION_NOT_RETAINED"
             and ex85["what_is_missing"] == [
                 "first audit script SHA-256", "first audit result",
                 "600 mismatch records from the first run"])
    check("G085", "Page-1 draft binding untouched files hold + audit-trail exception registered",
          ok85a and ok85b, f"draft_untouched={ok85a} exception={ok85b}")

    # G086 — rendering static preconditions; real-browser NOT_RUN.
    rc86 = jload(_wd("processed/render_check_page3.json"))
    ok = (rc86["static_preconditions_pass"] is True
          and rc86["real_browser_render"]["status"] == "NOT_RUN"
          and len(rc86["real_browser_render"]["reason"]) > 0
          and all(os.path.exists(_out(r)) for r in PAGES.values())
          and len([f for f in os.listdir(os.path.join(NEXT, "app", "fonts"))
                   if f.endswith(".woff2")]) == 5)
    check("G086", "rendering static preconditions pass; real-browser NOT_RUN (chrome unusable, recorded)",
          ok, f"v9_record_static={rc86['static_preconditions_pass']} real={rc86['real_browser_render']['status']} woff2=5")

    # G087 — match_id validation (valid + 8 invalid) + safe_detail_path.
    _bad87 = ["../etc/passwd", "ENG1%3A2026-27%3AT024%3AT027",
              "ENG1:2026-27:T024", "FRA9:2026-27:T024:T027",
              "ENG1:2026-27:T999:T027", "ENG1:2026-27:T024:T024",
              "ENG1:2026-28:T024:T027", ""]
    ok87a = _md.validate_match_id("ENG1:2026-27:T024:T027")[0] is True
    ok87b = all(_md.validate_match_id(x)[0] is False for x in _bad87)
    ok87c = (_md.safe_detail_path("ENG1:2026-27:T024:T027")
             == "data/match_detail/ENG1%3A2026-27%3AT024%3AT027.json")
    try:
        _md.safe_detail_path("../etc/passwd")
        ok87d = False
    except ValueError:
        ok87d = True
    check("G087", "match_id validation (valid + 8 invalid) + safe_detail_path raises on invalid",
          ok87a and ok87b and ok87c and ok87d,
          f"valid={ok87a} invalid8={ok87b} path={ok87c} raises={ok87d}")

    # G088 — unified state enums + reason codes.
    ok88a = (set(dc["api_states"].keys()) == {"DATA_NOT_READY", "SOURCE_UNAVAILABLE",
                                              "STALE_LIST", "DATA_READY"}
             and set(dc["page_states"].keys()) == {"NO_SELECTION", "IDENTITY_MISMATCH"}
             and "STATUS_UNAVAILABLE" not in dc["api_states"]
             and "STATUS_UNAVAILABLE" not in dc["page_states"])
    ok88b = all(_md.decide_state(kind, None, None)[2] == code for kind, code in
                (("http_error", "HTTP_500"), ("timeout", "REQUEST_TIMEOUT"),
                 ("bad_json", "INVALID_JSON"), ("missing_status", "MISSING_STATUS")))
    ok88c = (_md.decide_state("ok", {"status": "WEIRD"}, None)[2] == "UNKNOWN_STATUS"
             and _md.decide_state("ok", {"status": "DATA_NOT_READY"}, None)[2] is None
             and _md.decide_state("ok", {"status": "DATA_READY", "matches": []}, None)[2] is None)
    ok88d = "STATUS_UNAVAILABLE" not in slug_src
    check("G088", "unified state enums + reason codes (API 4 + page 2, 5 failure kinds)",
          ok88a and ok88b and ok88c and ok88d,
          f"enums={ok88a} codes={ok88b} none_codes={ok88c} slug_clean={ok88d}")

    # G089 — M3 order + experiment/research labels.
    wdl89 = dc["five_plays_layout"]["win_draw_lose"]
    ok89a = ("pure model 22% / market 78%" in wdl89["note"]
             and "0.22*M0 + 0.78*M1" in wdl89["note"]
             and "pure model 50% / market 50%" in wdl89["note"]
             and "experiment" in wdl89["note"])
    hf89 = dc["five_plays_layout"]["half_full"]
    ok89b = ("0.4594" in hf89["note"] and "0.4397" in hf89["note"]
             and "research parameters" in hf89["note"])
    ok89c = ("融合 22/78 M3" in slug_src
             and "alpha_home=0.4594" in slug_src
             and "alpha_away=0.4397" in slug_src
             and "研究参数" in slug_src)
    check("G089", "M3 order (pure model 22% / market 78%) + experiment/research labels",
          ok89a and ok89b and ok89c,
          f"contract_m3={ok89a} contract_alpha={ok89b} slug={ok89c}")

    # G090 — split update times + STALE thresholds + hard DATA_READY gates.
    pf90 = hc["production_interface_fields"]
    ok90a = (pf90["fields"] == pf83["fields"]
             and pf90["freshness_thresholds"] == pf83["freshness_thresholds"]
             and pf90["data_ready_gates"] == pf83["data_ready_gates"])
    ok90b = (pf90["freshness_thresholds"]["list_validity_hours"] == 24
             and pf90["freshness_thresholds"]["when_stale"]["history_viewable"] is True
             and pf90["freshness_thresholds"]["when_stale"]["publishing_barred"] is True
             and pf90["freshness_thresholds"]["when_stale"]["predictions_refused"] is True
             and len(pf90["data_ready_gates"]) == 7
             and "official interface call succeeds" in pf90["data_ready_gates"]
             and any("sale cutoff" in g for g in pf90["data_ready_gates"]))
    check("G090", "split update times + STALE 24h + 7 DATA_READY gates (shared definition)",
          ok90a and ok90b, f"shared={ok90a} thresholds+gates={ok90b}")

    # G091 — fallback lag precision (T2/T4/T5/T6 + real-data sweep).
    lg91 = jload(_wd("processed/fallback_lag_precision.json"))
    cases91 = {c["id"]: c for c in lg91["cases"]}
    ok91a = (lg91["verdict"] == "PASS"
             and cases91["T2_precise"]["lag"]["fallback_cutoff_date"] == "2026-09-11"
             and cases91["T2_precise"]["lag"]["calendar_day_lag"] == 1
             and cases91["T2_precise"]["lag"]["elapsed_hours_to_kickoff"] == 15.0
             and cases91["T4_dst_changeover"]["lag"]["elapsed_hours_to_kickoff"] == 14.0
             and cases91["T5_midnight_kickoff"]["lag"]["elapsed_hours_to_kickoff"] == 0.5
             and cases91["T5_midnight_kickoff"]["lag"]["calendar_day_lag"] == 1
             and cases91["T6_timezone_matters"]["lag_london"]["elapsed_hours_to_kickoff"] == 13.0
             and cases91["T6_timezone_matters"]["lag_madrid"]["elapsed_hours_to_kickoff"] == 14.0)
    kick91 = jload(_wd("processed/kickoff_times_6_1.json"))["table"]
    ok91b = (_md.fallback_lag("2026-09-12", kick91["ENG1:2026-27:T024:T027"]["kickoff_utc"],
                             "Europe/London")["elapsed_hours_to_kickoff"] == 15.0
             and lg91["real_data_sweep"]["n_missing_kickoff"] == 0
             and lg91["real_data_sweep"]["fallback_triggered"] == 0)
    check("G091", "fallback lag precision (T2 15.0h / T4 14.0h / T5 0.5h / T6 13.0h vs 14.0h)",
          ok91a and ok91b, f"cases={ok91a} recompute+sweep={ok91b}")

    # G092 — homepage contract v1.2 (live) + four status cards.
    # Live values: DATA_READY, 27 on-sale; the page renders the Chinese
    # wording (contract keeps the English backtest strings).
    hp92 = hc
    ok92a = (hp92["contract_id"] == "HOMEPAGE_CONTRACT" and hp92["version"] == "1.2"
             and hp92["four_questions"]["official_list_usable"]["status"] == "DATA_READY"
             and hp92["four_questions"]["official_list_usable"]["verified_on_sale_matches"] == 27
             and "今天 0 场比赛" not in hp92["four_questions"]["official_list_usable"]["wording_rule"]
             and "已核验在售场次为 27 场，其中 15 场五大联赛（其中 1 场仅模型概率，无市场赔率）已出预测，12 场暂未覆盖；官方清单共 27 场，另 0 场未开售。" in hp92["four_questions"]["official_list_usable"]["wording_rule"]
             and hp92["four_questions"]["model_state"]["current_model"] == "INTERNAL_ELO_V1"
             and hp92["four_questions"]["model_state"]["candidate"].startswith("INTERNAL_ELO_V1.1")
             and hp92["four_questions"]["model_state"]["verified_history"]["label"] == "V1/M0 纯模型历史命中率"
             and hp92["four_questions"]["model_state"]["verified_history"]["v1_wdl_hit_rate"] == "48.88% (978/2001 matches)"
             and "2025-26 season 1751 matches" in hp92["four_questions"]["model_state"]["verified_history"]["sample"]
             and "2026-27 season 250 matches to 2026-09-20" in hp92["four_questions"]["model_state"]["verified_history"]["sample"]
             and "2025-08-15 to 2026-09-20" in hp92["four_questions"]["model_state"]["verified_history"]["sample"]
             and "same sample definition as the corresponding freeze report" in hp92["four_questions"]["model_state"]["verified_history"]["sample"]
             and "Hit rate alone does not represent overall model quality" in hp92["four_questions"]["model_state"]["verified_history"]["note"]
             and "Historical backtest only, not a prediction" in hp92["four_questions"]["model_state"]["verified_history"]["note"]
             and [b["id"] for b in hp92["four_questions"]["blockers"]["remaining"]] == ["B8b", "RFC_3161"]
             and len(hp92["shortcuts"]) == 5)
    ix92 = vis(_out(PAGES["index"]))
    # norm() strips ALL whitespace; the live page renders the Chinese
    # backtest sample lines (the contract keeps the English originals,
    # checked in ok92a). "Stage 1C" and the English note are contract
    # text only and are not rendered on the live homepage.
    ix92n = norm(ix92)
    ok92b = ("已核验在售场次" in ix92
             and "已核验在售场次为27场，其中15场五大联赛（其中1场仅模型概率，无市场赔率）已出预测，12场暂未覆盖；官方清单共27场，另0场未开售。" in ix92n
             and ix92.count("今天 0 场比赛") == 0
             and "V1/M0纯模型历史命中率" in ix92n and "48.88%" in ix92
             and "2025-26赛季1751场" in ix92n
             and "2026-27赛季至2026-09-20共250场" in ix92n
             and "2025-08-15至2026-09-20" in ix92n
             and "已就绪" in ix92
             and "官方清单已接通" in ix92
             and "在售27场" in ix92n
             and "B2" in ix92 and "B10" in ix92 and "B8b" in ix92
             and "RFC_3161" in ix92
             and "框架占位 · 未实现" not in ix92)
    ok92c = not any(s in ix92 for s in ("Bournemouth", "Brentford", "ENG1:", "T024"))
    check("G092", "homepage contract v1.2 + four status cards, live DATA_READY render (no fabricated matches/numbers)",
          ok92a and ok92b and ok92c,
          f"contract={ok92a} page={ok92b} no_fixture={ok92c}")

    # G093 — binding order (draft + post-run final) + change records.
    ok93a = (len(bd85["files"]) == 11
             and "data/processed/audit_web_binding_page1_draft.json" not in bd85["files"]
             and bd85.get("golden_tests_receipt", {}).get("status") == "PENDING_POST_RUN")
    cr93a = jload(_wd("processed/test_rule_change_g078.json"))
    cr93b = jload(_wd("processed/test_rule_change_page3_conditions.json"))
    ok93b = (cr93a["first_failure"]["status"] == "CAPTURED"
             and cr93a["first_failure"]["failed_tests"] == ["G078", "G081", "G082", "G083", "G085"]
             and cr93a["first_failure"]["first_fail_output_retention"] == "NOT_RETAINED (Page-3 stage only)"
             and cr93b["first_failure"]["status"] == "CAPTURED"
             and cr93b["first_failure"]["failed_tests"] == ["G078", "G081", "G082", "G083", "G085"])
    check("G093", "binding order (draft + post-run final) + change records first failure CAPTURED",
          ok93a and ok93b, f"draft={ok93a} records={ok93b}")

    # G094 — Page-1 rendering static preconditions; real-browser NOT_RUN.
    rc94 = jload(_wd("processed/render_check_page1.json"))
    ok = (rc94["static_preconditions_pass"] is True
          and rc94["static_preconditions"]["viewport_meta_all_pages"] is True
          and rc94["static_preconditions"]["no_fixed_width_over_360px"] is True
          and rc94["static_preconditions"]["breakpoints_present"] is True
          and rc94["real_browser_render"]["status"] == "NOT_RUN"
          and rc94["real_browser_render"]["widths_required_px"] == [360, 390, 768, 1024]
          and len(rc94["real_browser_render"]["reason"]) > 0)
    check("G094", "Page-1 rendering static preconditions pass; real-browser NOT_RUN",
          ok, f"static={rc94['static_preconditions_pass']} real={rc94['real_browser_render']['status']}")

    # G095 — history contract v1.3.
    hc95 = jload(os.path.join(DATA, "history_contract.json"))
    sn95 = {s["snapshot_id"]: s for s in hc95["snapshots"]}
    ok95a = (hc95["contract_id"] == "HISTORY_CONTRACT" and hc95["version"] == "1.3"
             and len(hc95["snapshots"]) == 6
             and all(s["freeze_coverage"] == "100/100" for s in hc95["snapshots"])
             and all(s["n_not_available"] == 0 for s in hc95["snapshots"])
             and hc95["sample"]["date_range"] == ["2026-09-12", "2026-09-20"]
             and hc95["sample"]["n_matches"] == 100
             and hc95["sample"]["state"] == "REPLAY_ONLY"
             and hc95["state"] == "REPLAY_ONLY_NON_PRODUCTION"
             and hc95["production_interface_fields"]["fields"]
             == dc["production_interface_fields"]["fields"]
             and "No RFC 3161" in hc95["rfc3161"]["note"]
             and hc95["half_full_research"]["status"] == "RESEARCH_ONLY"
             and hc95["per_match_listing"]["display_mapping"]["display_columns"]
             == ["日期", "内部编号", "体彩编号", "快照编号", "对阵", "实际比分",
                 "胜平负 M0", "比分头名", "总进球头名"])
    ok95b = True
    for sid, s in sn95.items():
        for key, sha_key in (("freeze_file", "freeze_sha256"),
                             ("settlement_file", "settlement_sha256")):
            fname = s[key]
            sub = "step6.1" if "step6_1" in fname else "step6"
            p = os.path.join(WEB, "data/freeze", sub, fname)
            if not os.path.exists(p) or sha(p) != s[sha_key]:
                ok95b = False
    check("G095", "history contract v1.3 (6 snapshots, hashes, coverage, REPLAY_ONLY, display mapping)",
          ok95a and ok95b, f"contract={ok95a} file_hashes={ok95b}")

    # G096 — aggregate settlement figures match settlement files exactly.
    hc96 = jload(os.path.join(DATA, "history_contract.json"))
    ok96 = True
    bad96 = []
    for s in hc96["snapshots"]:
        fname = s["settlement_file"]
        sub = "step6.1" if "step6_1" in fname else "step6"
        p = os.path.join(WEB, "data/freeze", sub, fname)
        d = jload(p)
        m_file = d["metrics"]
        m_ct = s["metrics"]
        for track in ("M0_pure_model", "M1_market_implied", "M2_fusion_50_50",
                      "M3_fusion_22_78"):
            if track in m_ct and track in m_file:
                if abs(m_ct[track]["hit_rate"] - m_file[track]["hit_rate"]) > 1e-9 \
                        or abs(m_ct[track]["hit_credit_split"]
                               - m_file[track]["hit_credit_split"]) > 1e-9:
                    ok96 = False
                    bad96.append((s["snapshot_id"], track))
        if "score31" in m_ct and "score31" in m_file:
            if abs(m_ct["score31"]["top1_hit_rate"]
                   - m_file["score31"]["top1_hit_rate"]) > 1e-9:
                ok96 = False
                bad96.append((s["snapshot_id"], "score31"))
    hv96 = vis(_out(PAGES["history"]))
    ok96 = ok96 and "51.0%" in hv96 and "12.0%" in hv96 and "20.0%" in hv96
    check("G096", "aggregate settlement figures match settlement files exactly (6 snapshots)",
          ok96, f"mismatches={bad96 or 'none'} page_shows_FINAL_REPLAY_V1_rates={'51.0%' in hv96}")

    # G097 — per-match listing matches freeze + settlement files.
    # G097 — per-match listing matches freeze + settlement files.
    # v9 implementation adapted: the Next.js history page renders the
    # same 9 columns, but cells carry class="num" and React inserts
    # <!-- --> around " vs ". Rows are parsed from the scripts-stripped
    # page (the RSC payload duplicates them).
    st97 = jload(os.path.join(WEB, "data/freeze/step6.1/settlement_step6_1_FINAL_REPLAY_V1.json"))
    fr97 = {r["match_id"]: r for r in
            jload(os.path.join(WEB, "data/freeze/step6.1/freeze_step6_1_FINAL_REPLAY_V1.json"))["matches"]}
    hi97 = dom(_out(PAGES["history"]))
    rows97 = re.findall(
        r'<tr id="row-FINAL_REPLAY_V1-([^"]+)"><td[^>]*>2026-09-\d{2}</td>'
        r'<td[^>]*>([^<]+)</td><td>([^<]+)</td><td>([^<]+)</td>'
        r'<td>([^<]+)<!-- --> vs <!-- -->([^<]+)</td><td[^>]*>(\d+)-(\d+)</td>'
        r'<td>([^<]+)</td><td>([^<]+)</td><td>([^<]+)</td></tr>', hi97)
    ok97a = len(rows97) == 100
    ok97b = True
    for _anchor, _mid, _sp, _snap, _home, _away, _hg, _ag, _m0, _sc, _tg in rows97:
        _x = next((m for m in st97["matches"] if m["match_id"] == _mid), None)
        _f = fr97.get(_mid)
        if _x is None or _f is None:
            ok97b = False
            break
        ok97b = (ok97b and _anchor == _mid
                 and _sp == "无数据（未接通官方清单）"
                 and _snap == "FINAL_REPLAY_V1"
                 # React HTML-escapes & in team names (Brighton &amp; Hove);
                 # the freeze file holds the raw name — unescape before
                 # comparing, as the page displays the same name.
                 and _f["home"] == _html.unescape(_home) and _f["away"] == _html.unescape(_away)
                 and _x["actual_hg"] == int(_hg) and _x["actual_ag"] == int(_ag)
                 and _m0 == ("命中" if _x["M0_pure_model"]["credit"] == 1.0 else "未命中")
                 and _sc == ("命中" if _x["score31"]["top1_credit"] == 1.0 else "未命中")
                 and _tg == ("命中" if _x["total_goals_8"]["top1_credit"] == 1.0 else "未命中"))
    ok97c = (sum(x["M0_pure_model"]["credit"] for x in st97["matches"]) == 51.0
             and sum(x["score31"]["top1_credit"] for x in st97["matches"]) == 12.0
             and sum(x["score31"]["top3_hit"] for x in st97["matches"]) == 28.0
             and sum(x["total_goals_8"]["top1_credit"] for x in st97["matches"]) == 20.0
             and sum(1 for x in st97["matches"] if x["M0_pure_model"].get("argmax_tie")) == 0
             and '<tr id="row-FINAL_REPLAY_V1-ENG1:2026-27:T024:T027"><td class="num">2026-09-12</td><td class="num">ENG1:2026-27:T024:T027</td><td>无数据（未接通官方清单）</td><td>FINAL_REPLAY_V1</td><td>AFC Bournemouth<!-- --> vs <!-- -->Brentford FC</td><td class="num">2-2</td><td>未命中</td><td>未命中</td><td>未命中</td></tr>' in hi97)
    ok = ok97a and ok97b and ok97c
    check("G097", "per-match listing matches freeze + settlement files (100 rows, credit sums equal metrics)",
          ok, f"rows={len(rows97)} rows-match-files={ok97b} sums+sample-row={ok97c}")

    # G098 — half-full research annex (35.0%, research only).
    hfr = hc96["half_full_research"]
    ok = (hfr["status"] == "RESEARCH_ONLY"
          and hfr["v1"]["top1_hit_rate"] == 0.35
          and hfr["v1"]["top1_credit_split"] == 35.0
          and hfr["v1_1"]["top1_hit_rate"] == 0.35
          and vcontains(_out(PAGES["history"]), "35.0%（35.0/100）")
          and "只作研究" in hv96
          and "半全场" in hv96)
    check("G098", "half-full research annex (35.0% both arms, research only, not in main settlement table)",
          ok, f"contract_v1={hfr['v1']['top1_hit_rate']} page_shows_35.0%={'35.0%' in hv96}")

    # G099 — RFC 3161 missing + replay caveats honestly recorded.
    ok = ("缺失，演练接受、生产不接受" in hv96
          and "OFFICIAL_FINAL_NOT_ISSUED" in hv96
          and "不是正式竞彩冻结" in hv96
          and "不是模型表现或推广证据" in hv96
          and "n=100" in hv96
          and "No RFC 3161" in hc96["rfc3161"]["note"])
    check("G099", "RFC 3161 missing + replay caveats honestly recorded",
          ok, "page + contract both state the RFC 3161 gap and the replay-only caveat")

    # G100 — G078 rule change recorded (old/new/diff/first failure CAPTURED).
    cr100 = jload(_wd("processed/test_rule_change_g078.json"))
    ok = (cr100["first_failure"]["status"] == "CAPTURED"
          and cr100["first_failure"]["failed_tests"]
          == ["G078", "G081", "G082", "G083", "G085"]
          and "old_rule" in cr100 and "new_rule" in cr100
          and "assertion_diff" in cr100 and "reason" in cr100)
    check("G100", "G078 rule change recorded (old/new/diff/first failure CAPTURED)",
          ok, f"first_failure={cr100['first_failure']['status']} failed={cr100['first_failure']['failed_tests']}")

    # G101 — binding order (draft + post-run final v5 + receipt).
    # v9 implementation verbatim: the Page-6 draft binding (16 files)
    # holds except the two change records, which were amended after
    # drafting (their first_failure CAPTURED entries hash into the
    # post-run v5 binding); v4-unchanged 35 still hold.
    bd101 = jload(_wd("processed/audit_web_binding_page6_draft.json"))
    rec101 = {"data/processed/test_rule_change_g078.json",
              "data/processed/test_rule_change_page6.json"}
    ok101a = (len(bd101["files"]) == 16
              and all(sha(_w(rel)) == info["sha256"]
                      for rel, info in bd101["files"].items()
                      if rel not in rec101)
              and rec101 <= set(bd101["files"].keys()))
    ok101a2 = (any(a.get("amendment_id") == "G078_PAGE6_MODEL"
                   and a["first_failure"]["status"] == "CAPTURED"
                   for a in jload(_wd("processed/test_rule_change_g078.json")).get("amendments", []))
               and all(u["first_failure"]["status"] == "CAPTURED"
                       for u in jload(_wd("processed/test_rule_change_page6.json"))["updates"]
                       if u["test"] != "G114")
               and all(u["first_failure"]["status"] == "NOT_APPLICABLE"
                       for u in jload(_wd("processed/test_rule_change_page6.json"))["updates"]
                       if u["test"] == "G114"))
    ok101b = ("data/processed/audit_web_binding_page6_draft.json"
              not in bd101["files"])
    ok101c = (bd101["v4_unchanged_still_hold"] is True
              and bd101["v4_unchanged_checked"] == 35
              and bd101["golden_tests_receipt"]["status"] == "PENDING_POST_RUN")
    _v4excl101 = {"web/model.html", "web/index.html", "src/web_build_page1.py",
                  "src/test_golden.py",
                  "data/processed/test_rule_change_g078.json",
                  "src/match_detail.py",
                  "web/data/history_contract.json",
                  "web/data/picks_contract.json",
                  "src/web_build_page5.py",
                  "data/processed/audit_web_binding_page5_draft.json",
                  "src/web_build.py", "src/web_build_page3.py",
                  "src/web_build_page4.py", "web/assets/style.css",
                  "web/match.html", "web/matches.html", "web/picks.html",
                  "data/processed/golden_tests_web.json"}
    ok101d = all(sha(_w(rel)) == info["sha256"]
                 for rel, info in jload(_wd("processed/audit_web_binding_full_v4.json"))["files"].items()
                 if rel not in _v4excl101)
    ok = ok101a and ok101a2 and ok101b and ok101c and ok101d
    check("G101", "binding order (draft + post-run final v5 + receipt)",
          ok, f"hashes={ok101a} record-captured={ok101a2} no-own-hash={ok101b} v4-unchanged={ok101c} v4-hold={ok101d}")

    # G102 — Page-5 rendering static preconditions; real-browser NOT_RUN.
    rc102 = jload(_wd("processed/render_check_page5.json"))
    ok = (rc102["static_preconditions_pass"] is True
          and rc102["real_browser_render"]["status"] == "NOT_RUN"
          and len(rc102["real_browser_render"]["reason"]) > 0)
    check("G102", "Page-5 rendering static preconditions pass; real-browser NOT_RUN",
          ok, f"static={rc102['static_preconditions_pass']} real={rc102['real_browser_render']['status']}")

    # G103 — team-league membership hard check (v12: 9-league CSV registry;
    # re-bound 2026-12-25 fast lane + follow-up to the 21-league registry).
    # The CSV is the live 21-league registry (184 teams, SHA 09b03112...;
    # 129 -> 183 in the 2026-12-25 fast lane, +T184 Lincoln Red Imps /
    # GIB1 in the follow-up). Registry parameters only were re-bound
    # (team/league counts, per-league counts, both CSV SHAs, new-row
    # count); every other G103 assertion is unchanged. NED2 is a
    # registered league with zero registry teams (its official
    # leagueAllName is in LEAGUE_MAP, but no covered team's domestic
    # league is NED2 yet) — recorded explicitly in ok103d, not hidden.
    # The generated
    # league_team_registry.py module stays FROZEN at the v9 binding
    # (121 teams / 5 leagues, SHA 1364d8f1...): regenerating it breaks
    # the v4/v5 binding-inheritance holds (G101/G109/G121/G132, verified
    # by experiment in the v12 work), and its only consumer besides
    # this test is validate_match_id, whose T001-T121 range + 5-league
    # regex the frozen v1.4 contract itself still documents — so the
    # module/CSV divergence is RECORDED here (ok103e), not silently
    # resolved by v12. Validator-cap alignment is M4 follow-up.
    import league_team_registry as _ltr
    sys.path.insert(0, SRC)
    from league_team_registry import team_in_league_season as _in103
    from match_detail import validate_match_id as _valid103
    _cases103 = [("ENG1:2026-27:T024:T027", True),
                 ("GER1:2026-27:T002:T003", True),
                 ("GER1:2025-26:T001:T003", True),
                 ("ENG1:2026-27:T001:T002", False),
                 ("ENG1:2026-27:T024:T001", False),
                 ("GER1:2026-27:T001:T003", False),
                 ("GER1:2024-25:T002:T003", False)]
    ok103a = all(_valid103(c)[0] == want for c, want in _cases103)
    ok103b = all(_valid103(c)[1] == c for c, want in _cases103 if want)
    _lts103 = _ltr.LEAGUE_TEAM_SEASONS
    ok103c = (_ltr.N_TEAMS == 121 and len(_lts103) == 5
              and {lg: len(set(t for members in seasons.values() for t in members))
                   for lg, seasons in _lts103.items()}
              == {"ENG1": 25, "ESP1": 26, "ITA1": 24, "GER1": 23, "FRA1": 23}
              and sha(os.path.join(SRC, "league_team_registry.py"))
              == b9["files"]["src/league_team_registry.py"]["sha256"])
    import csv as _csv103
    with open(_wd("processed/team_registry.csv"), newline="") as _f:
        _rows103 = list(_csv103.DictReader(_f))
    _srcsha103 = None
    for line in open(os.path.join(SRC, "league_team_registry.py"),
                     encoding="utf-8"):
        if "SOURCE_SHA256" in line and len(line.split('"')) >= 2:
            _srcsha103 = line.split('"')[1]
            break
    _csvsha103 = sha(_wd("processed/team_registry.csv"))
    _counts103 = {}
    for _r103 in _rows103:
        _counts103[_r103["league_id"]] = _counts103.get(_r103["league_id"], 0) + 1
    with open(_wd("processed/league_registry.csv"), newline="") as _f:
        _leagues103 = [r["league_id"] for r in _csv103.DictReader(_f)]
    _old103 = [r for r in _rows103 if r["league_id"] in _lts103]
    _new103 = [r for r in _rows103 if r["league_id"] not in _lts103]
    ok103d = (len(_rows103) == 184
              and len({r["team_id"] for r in _rows103}) == 184
              and len({r["canonical"] for r in _rows103}) == 184
              and _counts103 == {"ENG1": 25, "ESP1": 26, "ITA1": 24, "GER1": 23,
                                 "FRA1": 23, "NED1": 12, "GER2": 5, "NOR1": 5,
                                 "ENG2": 15, "POR1": 14, "FRA2": 2, "DEN1": 2,
                                 "SRB1": 1, "TUR1": 1, "CRO1": 1, "SWE1": 1,
                                 "FIN1": 1, "BEL1": 1, "KAZ1": 1, "GIB1": 1}
              and sorted(_leagues103) == sorted(list(_counts103) + ["NED2"])
              and sha(_wd("processed/league_registry.csv"))
              == "bfa8adba11417f5a1750342ab8e686a3526ede3102b380ce52a846fcee808ae3"
              and _csvsha103 == "09b031122212deff16a54d6aa60f0f3a24af962c0635bb288145cf7c764d1b4b"
              and all(set(r["seasons"].split(";")) <= {"2024-25", "2025-26", "2026-27"}
                      for r in _rows103)
              and all(_in103(r["team_id"], r["league_id"], s)
                      for r in _old103 for s in r["seasons"].split(";"))
              and all(not _in103(r["team_id"], r["league_id"], s)
                      for r in _old103
                      for s in ("2024-25", "2025-26", "2026-27")
                      if s not in r["seasons"].split(";"))
              and len(_new103) == 63
              and all(r["league_id"] in _leagues103 for r in _new103))
    ok103e = (_srcsha103 == "d4740f73964b19461568701f84c70da7c5f11867df69d59ab6af653437fa5f8c"
              and _srcsha103 != _csvsha103
              and not _in103("T125", "GER2", "2026-27")
              and _valid103("GER2:2026-27:T125:T126")[0] is False)
    check("G103", "team-league membership hard check (frozen 121-team module + 21-league CSV registry cross-check)",
          ok103a and ok103b and ok103c and ok103d and ok103e,
          "cases=" + str(ok103a) + " normalize=" + str(ok103b) + " module_frozen=" + str(ok103c) + " csv21=" + str(ok103d) + " divergence_recorded=" + str(ok103e) + " csv_sha=" + _csvsha103[:12] + " module_srcsha=" + str(_srcsha103)[:12])

    # G104 — dual freshness (fetch AND official time; official missing => UNCONFIRMED).
    from match_detail import check_freshness as _fresh104
    ok104a = (_fresh104(2, 2)[0] == "FRESH"
              and _fresh104(25, 2)[0] == "STALE_LIST"
              and _fresh104(2, 25)[0] == "STALE_LIST"
              and _fresh104(2, None)[0] == "UNCONFIRMED"
              and _fresh104(None, None)[0] == "UNCONFIRMED"
              and _fresh104(None, 2)[0] == "UNCONFIRMED"
              and _fresh104(24, 24)[0] == "FRESH"
              and _fresh104(24.0001, 2)[0] == "STALE_LIST")
    _f104 = [jload(os.path.join(DATA, p))["production_interface_fields"]["freshness_thresholds"]
             for p in ("match_detail_contract.json", "homepage_contract.json",
                       "history_contract.json")]
    ok104b = (_f104[0] == _f104[1] == _f104[2]
              and _f104[0]["list_validity_hours"] == 24
              and "dual check" in _f104[0]["rule"].lower()
              and "official" in _f104[0]["rule"].lower()
              and "fetch" in _f104[0]["rule"].lower()
              and _f104[0]["official_time_missing"]["state"] == "UNCONFIRMED"
              and _f104[0]["official_time_missing"]["publishing_allowed"] is False
              and _f104[0]["business_rule_note"].startswith(
                  "24 hours is a business rule, not a historically validated optimal threshold."))
    check("G104", "dual freshness (either stale => STALE_LIST; official missing => UNCONFIRMED; 24h fresh)",
          ok104a and ok104b, f"cases={ok104a} contracts_identical={ok104b}")

    # G105 — EXPECTATION_REPAIR_RUN_NOT_RETAINED registered separately.
    # v9 implementation verbatim (the record has no "status" key).
    er105 = jload(_wd("processed/audit_exception_expectation_repair_run.json"))
    ok105a = (er105["exception_id"] == "EXPECTATION_REPAIR_RUN_NOT_RETAINED"
              and er105["stage"] == "Page 1 homepage (preregistration 2026-12-02 02:40 CST)"
              and er105["run"]["exit_code"] == 1
              and er105["run"]["failed_tests"] == ["G083", "G085", "G090", "G092"]
              and er105["run"]["output_retention"].startswith("NOT_RETAINED")
              and er105["run"]["output_retained"] is False
              and er105["final_result"].startswith("94/94 PASS, exit 0")
              and len(er105["four_modifications"]) == 4
              and all("old_expectation" in m and "new_expectation" in m and "reason" in m
                      for m in er105["four_modifications"])
              and {m["test"] for m in er105["four_modifications"]} == {"G083", "G085", "G090", "G092"})
    ok105b = (jload(_wd("processed/audit_trail_exception_6_1.json"))["exception_id"]
              == "AUDIT_TRAIL_EXCEPTION_NOT_RETAINED"
              and er105["exception_id"] != "AUDIT_TRAIL_EXCEPTION_NOT_RETAINED"
              and er105.get("distinct_from", "").startswith("AUDIT_TRAIL_EXCEPTION_NOT_RETAINED"))
    ok = ok105a and ok105b
    check("G105", "EXPECTATION_REPAIR_RUN_NOT_RETAINED registered separately from the G078 exception",
          ok, f"record={ok105a} distinct={ok105b}")

    # G106 — homepage wording (live v1.2): the 27-field direct sentence,
    # 48.88% labelled V1/M0, '今天 0 场比赛' removed.
    ix106 = vis(_out(PAGES["index"]))
    ok = ("今天 0 场比赛" not in ix106
          and "已核验在售场次为27场，其中15场五大联赛（其中1场仅模型概率，无市场赔率）已出预测，12场暂未覆盖；官方清单共27场，另0场未开售。" in norm(ix106)
          and "V1/M0纯模型历史命中率" in norm(ix106) and "48.88%" in ix106)
    check("G106", "homepage wording: live 27-field sentence present, 48.88% labelled V1/M0, '今天 0 场比赛' removed",
          ok, "live sentence + V1/M0 label present, removed phrase absent")

    # G107 — picks contract v1.2 (live) + DATA_READY refuse-recommendation state.
    # Recommendations stay NOT_OPEN (GATE_FORMAL_FREEZE + GATE_ADMITTED_MODEL
    # UNMET); the page shows the empty state with the blocker list.
    pc107 = jload(os.path.join(DATA, "picks_contract.json"))
    _gates107 = {g["id"]: g["status"] for g in pc107["hard_gates_for_recommendations"]}
    _tgates107 = {g["id"]: g["status"] for g in pc107["track_admission"]["gates"]}
    ok107a = (pc107["contract_id"] == "PICKS_CONTRACT" and pc107["version"] == "1.2"
              and "narrative" not in pc107
              and [f["field"] for f in pc107["record_fields"]]
              == ["match_id", "sporttery_match_id", "sale_status", "kickoff_utc",
                  "official_last_update_time", "model_version", "probability_track",
                  "probabilities", "recommendation_status", "abstention_reason",
                  "source_snapshot_sha256", "recommendation_generated_at"]
              and all("type" in f and "null_rule" in f for f in pc107["record_fields"])
              and set(pc107["four_tracks"].keys()) >= {"M0", "M1", "M2", "M3"}
              and "INTERNAL_ELO_V1" in pc107["four_tracks"]["M0"]["definition"]
              and "pure model" in pc107["four_tracks"]["M0"]["definition"]
              and pc107["four_tracks"]["M0"]["status"] == "current model"
              and "Market-implied" in pc107["four_tracks"]["M1"]["definition"]
              and "NOT a pure-model" in pc107["four_tracks"]["M1"]["definition"]
              and pc107["four_tracks"]["M1"]["status"] == "reference"
              and "50/50" in pc107["four_tracks"]["M2"]["definition"]
              and pc107["four_tracks"]["M2"]["status"] == "experiment"
              and "22/78" in pc107["four_tracks"]["M3"]["definition"]
              and "pure model 22% / market 78%" in pc107["four_tracks"]["M3"]["definition"]
              and pc107["four_tracks"]["M3"]["status"] == "experiment"
              and "V1.1" in pc107["four_tracks"]["candidate_note"]
              and len(pc107["hard_gates_for_recommendations"]) == 5
              and _gates107 == {"GATE_OFFICIAL_LIST": "MET", "GATE_IDENTITY": "MET",
                                "GATE_OFFICIAL_ODDS": "MET", "GATE_FORMAL_FREEZE": "UNMET",
                                "GATE_ADMITTED_MODEL": "UNMET"}
              and pc107["current_state"]["status"] == "DATA_READY"
              and pc107["current_state"]["verified_on_sale_matches"] == 27
              and pc107["current_state"]["publishable_recommendations"] == 0
              and pc107["current_state"]["recommendation_status"] == "NOT_OPEN"
              and pc107["current_state"]["recommendations_open"] is False
              and "GATE_FORMAL_FREEZE" in pc107["current_state"]["abstention_reason"]
              and pc107["explanation_risk_structure"]["values_now"] is None
              and pc107["track_admission"]["permitted_track_after_all_gates_met"] == "M0"
              and pc107["track_admission"]["admitted_now"] == []
              and len(pc107["track_admission"]["gates"]) == 5
              and _tgates107 == _gates107
              and "NOT already admitted" in pc107["track_admission"]["note"])
    pk107 = vis(_out(PAGES["picks"]))
    picks_src = raw(os.path.join(NEXT, "app", "picks", "page.tsx"))
    ok107b = ("已就绪" in pk107
              and "No recommendations" in pk107
              and "推荐状态：暂未开放" in norm(pk107)
              and "可发布推荐0条" in norm(pk107)
              and "DATA_NOT_READY" not in pk107
              and "48.88%" not in pk107
              and "框架占位 · 未实现" not in pk107
              and "五硬门槛已全部通过" not in pk107
              and not any(s in pk107 for s in ("Bournemouth", "Brentford", "ENG1:", "T024"))
              and pk107.count("串关") == 0 and pk107.count("稳胆") == 0
              and "只作计算器" in picks_src
              and "B2" in pk107 and "B10" in pk107 and "B8b" in pk107
              and "RFC_3161" in pk107)
    check("G107", "picks contract v1.2 + DATA_READY refuse-recommendation state (NOT_OPEN, 0 publishable)",
          ok107a and ok107b,
          f"contract={ok107a} page={ok107b} (prohibition in English; 只作计算器 in page source)")

    # G108 — change records complete (8 updates + 12 new tests).
    cr108 = jload(_wd("processed/test_rule_change_page4.json"))
    ok108a = (len(cr108["updates"]) == 8
              and {u["test"] for u in cr108["updates"]}
              == {"G078", "G081", "G085", "G092", "G095", "G097", "G100", "G101"}
              and all("old_rule" in u and "new_rule" in u and "reason" in u
                      and "assertion_diff" in u for u in cr108["updates"])
              and all(u["first_failure"]["status"] == "CAPTURED"
                      and u["first_failure"]["exit_code"] == 1
                      and u["first_failure"]["failed_tests"]
                      == ["G078", "G081", "G085", "G092", "G095", "G097", "G100", "G101"]
                      and u["first_failure"]["sha256"]
                      == "e8cea2ad2317ede1c96ed640341522979a3e721573e4d1060e1a9ae28101f6a9"
                      and os.path.exists(_w(u["first_failure"]["output_file"]))
                      and sha(_w(u["first_failure"]["output_file"]))
                      == u["first_failure"]["sha256"]
                      for u in cr108["updates"])
              and cr108["new_tests"] == [f"G{i}" for i in range(103, 115)]
              and cr108["old_files_snapshot"]["baseline_run"].startswith(
                  "Baseline 102/102 PASS, exit 0"))
    ok108b = all(sha(os.path.join(_w(cr108["old_files_snapshot"]["directory"]),
                                 rel.replace("/", "_") + ".before")) == info
                 for rel, info in cr108["old_files_snapshot"]["files"].items())
    check("G108", "change records complete: 8 expectation updates + 12 new tests, first failures CAPTURED",
          ok108a and ok108b, f"updates={ok108a} old_files={ok108b}")

    # G109 — binding order v5 (Page-6 draft + final + receipt).
    bd109 = jload(_wd("processed/audit_web_binding_page6_draft.json"))
    _RECORD109 = {"data/processed/test_rule_change_g078.json",
                  "data/processed/test_rule_change_page6.json"}
    ok109a = (len(bd109["files"]) == 16
              and all(sha(_w(rel)) == info["sha256"]
                      for rel, info in bd109["files"].items()
                      if rel not in _RECORD109)
              and _RECORD109 <= set(bd109["files"].keys()))
    ok109a2 = all(any(a.get("amendment_id") == _aid
                      and a["first_failure"]["status"] == "CAPTURED"
                      for a in jload(_wd("processed/test_rule_change_g078.json")).get("amendments", []))
                  for _aid in ("G078_PAGE6_MODEL",))
    ok109a3 = all(u["first_failure"]["status"] in ("CAPTURED", "NOT_APPLICABLE")
                  for u in jload(_wd("processed/test_rule_change_page6.json"))["updates"])
    ok109b = ("data/processed/audit_web_binding_page6_draft.json"
              not in bd109["files"])
    ok109c = (bd109["v4_unchanged_still_hold"] is True
              and bd109["v4_unchanged_checked"] == 35
              and bd109["golden_tests_receipt"]["status"] == "PENDING_POST_RUN")
    _EXCL109 = {"web/model.html", "web/index.html", "src/web_build_page1.py",
                "src/test_golden.py", "data/processed/test_rule_change_g078.json",
                "src/match_detail.py", "web/data/history_contract.json",
                "web/data/picks_contract.json", "src/web_build_page5.py",
                "data/processed/audit_web_binding_page5_draft.json",
                "src/web_build.py", "src/web_build_page3.py",
                "src/web_build_page4.py", "web/assets/style.css",
                "web/match.html", "web/matches.html", "web/picks.html",
                "data/processed/golden_tests_web.json"}
    b4 = jload(_wd("processed/audit_web_binding_full_v4.json"))
    ok109d = all(sha(_w(rel)) == info["sha256"]
                 for rel, info in b4["files"].items() if rel not in _EXCL109)
    check("G109", "binding order v5 (Page-6 draft + final + receipt; 35 v4-unchanged hold)",
          ok109a and ok109a2 and ok109a3 and ok109b and ok109c and ok109d,
          f"draft={ok109a} records={ok109a2 and ok109a3} no_own={ok109b} v4={ok109c} v4_hold={ok109d}")

    # G110 — Page-4 rendering static preconditions; real-browser NOT_RUN.
    rc110 = jload(_wd("processed/render_check_page4.json"))
    ok = (rc110["static_preconditions_pass"] is True
          and rc110["real_browser_render"]["status"] == "NOT_RUN"
          and len(rc110["real_browser_render"]["reason"]) > 0)
    check("G110", "Page-4 rendering static preconditions pass; real-browser NOT_RUN",
          ok, f"static={rc110['static_preconditions_pass']} real={rc110['real_browser_render']['status']}")

    # G111 — history record fields (14 GPT fields + simulated_as_of_utc) + linkage.
    rf111 = hc96["record_fields"]
    linkage111 = "snapshot_sha256" in json.dumps(hc96["settlement_linkage"])
    ok = (len(rf111) == 15
          and [f["field"] for f in rf111]
          == ["snapshot_id", "match_id", "sporttery_match_id", "model_version",
              "probability_track", "freeze_type", "frozen_at_utc",
              "simulated_as_of_utc", "kickoff_utc", "probability_precision",
              "snapshot_sha256", "timestamp_status", "settlement_status",
              "result_source", "settled_at_utc"]
          and linkage111)
    check("G111", "history record fields (15: 14 GPT + simulated_as_of_utc) + snapshot SHA-256 linkage",
          ok, f"fields={len(rf111)} linkage_present={'snapshot_sha256' in json.dumps(hc96['settlement_linkage'])}")

    # G112 — supplementary metrics: score31 Brier/LogLoss recomputed + TG/handicap RPS.
    sup112 = hc96["supplementary_metrics"]
    chk112 = sup112["score31_recomputation_check"]
    ok = (chk112["verdict"] == "PASS"
          and chk112["max_abs_diff_brier"] < 0.001
          and chk112["max_abs_diff_logloss"] < 0.001
          and sup112["bootstrap"]["n_resamples"] == 10000
          and sup112["bootstrap"]["seed"] == 20261202
          and "Bet365" in sup112["method"]["handicap_rps"]
          and "0.1375" in hv96 and "0.2297" in hv96
          and "Bet365" in hv96)
    check("G112", "supplementary metrics: score31 Brier/LogLoss recomputed (diff < 0.001) + TG/handicap RPS, Bet365 reference line",
          ok, f"recompute={chk112['verdict']} max_diff_brier={chk112['max_abs_diff_brier']} bootstrap_seed={sup112['bootstrap']['seed']}")

    # G113 — 95% interval method disclosed.
    ci113 = hc96["confidence_intervals"]
    ok = ("Wilson" in ci113["hit_rates"]["method"]
          and "1.96" in json.dumps(ci113)
          and ci113["hit_rates"]["method"] == "Wilson score interval, 95%"
          and "Wilson" in hv96 and "1.96" in hv96
          and "10000" in hv96 and "20261202" in hv96)
    check("G113", "95% interval method disclosed (Wilson / mean ± 1.96 SD/√n / paired bootstrap B=10000 seed 20261202)",
          ok, "Wilson + 1.96 + 10000 + 20261202 on the history page and in the contract")

    # G114 — per-match table: 9 columns, ids separated, snapshot per row, anchors.
    hd114 = dom(_out(PAGES["history"]))
    theads = re.findall(r"<thead.*?</thead>", hd114, flags=re.S)
    per_match = [t for t in theads if "胜平负 M0" in t]
    cols114 = len(re.findall(r"<th[\s>]", per_match[0])) if per_match else 0
    anchors114 = hd114.count('id="row-FINAL_REPLAY_V1-')
    ok = (len(per_match) == 1
          and cols114 == 9
          and anchors114 == 100
          and hd114.count("<td>FINAL_REPLAY_V1</td>") >= 100
          and "内部编号" in per_match[0] and "体彩编号" in per_match[0])
    check("G114", "per-match table: 9 columns, internal vs sporttery ids separated, snapshot per row, 100 anchors",
          ok, f"per_match_thead={len(per_match)} cols={cols114} anchors={anchors114}")

# ---------------------------------------------------------------------------
# G115-G123: newly implemented from preregistration-web-page6-quality.md
# (defined in v9, never executed then).
# ---------------------------------------------------------------------------
def test_g115_g123():
    mc = jload(os.path.join(DATA, "model_quality_contract.json"))
    mv = vis(_out(PAGES["model"]))
    b9 = jload(_wd("processed/audit_web_binding_full_v9.json"))

    # G115 — quality contract v1.1 (v11 rebind: version 1.1, prospective DATA_READY).
    # Note: the preregistration said the half-full nine-class Brier/LogLoss
    # would be NOT_COMPUTED, but the delivered contract computes them via
    # the paired-bootstrap stats file (G127 asserts exactly that: half-full
    # nine-class COMPUTED with the published values 0.8157/0.8083). The
    # delivered state is asserted here, and the deviation is recorded in
    # the Step 10 report.
    ok = (mc.get("contract_id") == "MODEL_QUALITY_CONTRACT"
          and mc.get("version") == "1.1"
          and set(mc.get("metric_definitions", {}).keys())
          >= {"win_draw_lose", "score_31_classes", "total_goals_8_bands",
              "handicap", "half_full_9_classes", "confidence_intervals"}
          and mc.get("samples", {}).get("backtest_2001", {}).get("n") == 2001
          and mc.get("samples", {}).get("replay_100", {}).get("n") == 100
          and mc.get("prospective_evaluation", {}).get("state") == "DATA_READY"
          and mc.get("promotion_thresholds", {}).get("verdict") == "NOT_PROMOTED"
          and mc.get("half_full_research", {}).get("status") == "RESEARCH_ONLY"
          and abs(mc["half_full_research"]["nine_class_brier_logloss"]["V1"]["brier"]["bootstrap_mean"] - 0.8157) < 1e-4
          and abs(mc["half_full_research"]["nine_class_brier_logloss"]["V1.1"]["brier"]["bootstrap_mean"] - 0.8083) < 1e-4)
    check("G115", "quality contract v1.1 (V1 current / V1.1 candidate, metric definitions, prospective first, NOT_PROMOTED)",
          ok, f"contract={mc.get('contract_id')} v={mc.get('version')} verdict={mc.get('promotion_thresholds', {}).get('verdict')}")

    # G116 — 2001-match backtest table == source files.
    mb = mc["metrics_backtest_2001"]
    wdl = mb["wdl"]
    m0 = wdl["V1"]["M0"]
    ok = (abs(m0["hit_rate"] - 0.4888) < 1e-4
          and m0["hit_credit_split"] == 978.0 and m0["n"] == 2001
          and abs(m0["rps"]["value"] - 0.2136) < 1e-4
          and abs(m0["logloss"]["value"] - 1.0278) < 1e-4
          and abs(wdl["V1"]["M1"]["hit_rate"] - 0.5312) < 1e-4
          and abs(wdl["V1"]["M2"]["hit_rate"] - 0.5202) < 1e-4
          and abs(wdl["V1"]["M3"]["hit_rate"] - 0.5267) < 1e-4
          and abs(mb["score31"]["V1"]["top1_hit_rate"] - 0.1209) < 1e-4
          and abs(mb["score31"]["V1"]["top3_hit_rate"] - 0.3083) < 1e-4
          and mb["handicap"]["V1"]["n"] == 1996
          and abs(mb["handicap"]["V1"]["hit_rate"] - 0.3998) < 1e-4
          and "48.88%" in mv and "978" in mv and "2001" in mv
          and "43.93%" in mv and "0.2355" in mv and "1.0986" in mv)
    check("G116", "2001-match backtest table == source files (WDL 48.88%/978/2001, RPS 0.2136, LogLoss 1.0278)",
          ok, f"V1 M0 {m0['hit_rate']} credit={m0['hit_credit_split']} n={m0['n']} handicap_n={mb['handicap']['V1']['n']}")

    # G117 — calibration deciles.
    cal = mc["calibration"]
    d1 = cal["V1"]["deciles"]
    d11 = cal["V1.1"]["deciles"]
    ok = (len(d1) == 10 and len(d11) == 10
          and all(d["mean_pred_p_home"] > d["actual_home_win_rate"] for d in d1)
          and sum(1 for d in d11 if d["mean_pred_p_home"] < d["actual_home_win_rate"]) == 9
          and abs(cal["V1"]["decile_mae"] - 0.0803) < 1e-4
          and abs(cal["V1.1"]["decile_mae"] - 0.0451) < 1e-4
          and "只作诊断估计" in mv and "不作重校准" in mv)
    check("G117", "calibration deciles (V1 10/10 over, V1.1 9 under 1 over, MAE 0.0803/0.0451, diagnostic only)",
          ok, f"V1_over={sum(1 for d in d1 if d['mean_pred_p_home'] > d['actual_home_win_rate'])}/10 V1.1_under={sum(1 for d in d11 if d['mean_pred_p_home'] < d['actual_home_win_rate'])}/10")

    # G118 — V1.1 promotion thresholds.
    pc = mc["paired_comparison_v11_vs_v1"]["mcnemar_wdl"]
    ok = (pc["p_exact_two_sided"] == 0.3157
          and pc["both_hit"] == 770 and pc["v1_only"] == 208
          and pc["v11_only"] == 230 and pc["neither"] == 793
          and pc["net_v11_minus_v1_hits"] == 22
          and "未晋升" in mv and "仍是候选" in mv
          and "已晋升" not in mv and "已通过" not in mv and "可上线" not in mv)
    check("G118", "V1.1 promotion thresholds (McNemar p=0.3157, 770/208/230/793, net +22; NOT_PROMOTED)",
          ok, f"p={pc['p_exact_two_sided']} counts={pc['both_hit']}/{pc['v1_only']}/{pc['v11_only']}/{pc['neither']}")

    # G119 — 100-match replay separated from the backtest.
    mr = mc["metrics_replay_100"]["per_snapshot"]
    fr = mr["FINAL_REPLAY_V1"]
    ok = (len(mr) == 6
          and fr["M0_pure_model"]["hit_rate"] == 0.51
          and fr["M0_pure_model"]["hit_ci95"] == [0.4135, 0.6058]
          and "不是模型表现或推广证据" in mv)
    check("G119", "100-match replay separated (6 snapshots, FINAL_REPLAY_V1 M0 51.0% [41.35, 60.58], not evidence)",
          ok, f"snapshots={len(mr)} FINAL_REPLAY_V1 M0={fr['M0_pure_model']['hit_rate']} CI={fr['M0_pure_model']['hit_ci95']}")

    # G120 — no fabricated wording.
    all_vis = "".join(vis(_out(r)) for r in PAGES.values())
    # "未来准确率" occurs once, inside the disclaimer "历史命中率不是
    # 未来准确率" (the model page explicitly denies it); strip that
    # disclaimer before checking the forbidden wording.
    all_vis_nodisclaimer = all_vis.replace("不是未来准确率", "")
    # Fixture values appear only on the history page under REPLAY_ONLY.
    hist_only = all(s not in "".join(vis(_out(PAGES[k])) for k in PAGES if k != "history")
                    for s in ("Bournemouth", "Brentford", "ENG1:", "T024"))
    ok = (not any(s in all_vis_nodisclaimer for s in ("未来准确率", "预测准确率", "已晋升",
                                                      "已通过", "可上线"))
          and "2348" not in all_vis
          and "框架占位 · 未实现" not in all_vis
          and hist_only)
    check("G120", "no fabricated wording (no future-accuracy/promoted claims, no pilot numbers, no fixture values outside history)",
          ok, f"forbidden_words_absent={not any(s in all_vis_nodisclaimer for s in ('未来准确率','预测准确率','已晋升','已通过','可上线'))} pilot_2348_absent={'2348' not in all_vis} fixture_history_only={hist_only}")

    # G121 — binding order v5 (draft + post-run final v5 + receipt).
    # Draft hashes hold except the two change records (amended after
    # drafting, same treatment as v9 G101a); the v5 final holds except
    # the 9 close-out-modified files, the 9 files the v8 title rename
    # (临界 -> 足球预测, title text only) changed after v5, and
    # golden_tests_web.json (rewritten by the final golden run after
    # the v5 binding was generated). Every excluded file's current SHA
    # must equal its v9-binding SHA, proving the post-v5 change is
    # exactly the documented one and nothing else drifted.
    # Preregistration said "draft 9 files / final v5 60 files"; the
    # delivered draft has 16 files and v5 has 64 (recorded in the
    # Step 10 report as a preregistration-vs-delivery discrepancy).
    bd121 = jload(_wd("processed/audit_web_binding_page6_draft.json"))
    b5121 = jload(_wd("processed/audit_web_binding_full_v5.json"))
    b9121 = jload(_wd("processed/audit_web_binding_full_v9.json"))
    raw121 = open(_wd("processed/audit_web_binding_full_v5.json"), "rb").read()
    rec121 = {"data/processed/test_rule_change_g078.json",
              "data/processed/test_rule_change_page6.json"}
    co121 = {"web/model.html", "web/data/model_quality_contract.json",
             "data/processed/paired_bootstrap_mean_metrics.json",
             "src/web_build_page6.py", "src/paired_bootstrap_stats.py",
             "src/web_build_page5.py", "src/test_golden.py",
             "data/processed/audit_web_binding_page5_draft.json",
             "data/processed/audit_web_binding_page6_draft.json"}
    v8_121 = {"src/web_build.py", "src/web_build_page1.py",
              "src/web_build_page3.py", "src/web_build_page4.py",
              "web/assets/style.css", "web/index.html", "web/match.html",
              "web/matches.html", "web/picks.html"}
    excl121 = co121 | v8_121 | {"data/processed/golden_tests_web.json"}
    ok = (len(bd121["files"]) == 16
          and "src/test_golden.py" not in bd121["files"]
          and "data/processed/golden_tests_web.json" not in bd121["files"]
          and "data/processed/audit_web_binding_page6_draft.json" not in bd121["files"]
          and all(sha(_w(rel)) == info["sha256"]
                  for rel, info in bd121["files"].items()
                  if rel not in rec121)
          and rec121 <= set(bd121["files"].keys())
          and len(b5121["files"]) == 64
          and hashlib.sha256(raw121).hexdigest().encode() not in raw121
          and all(sha(_w(k)) == v["sha256"]
                  for k, v in b5121["files"].items() if k not in excl121)
          and all(sha(_w(k)) == b9121["files"][k]["sha256"]
                  for k in excl121 if k in b9121["files"])
          and b5121.get("run_receipt") is not None
          and os.path.exists(_w(b5121["run_receipt"])))
    check("G121", "binding order v5 (Page-6 draft 16 files + final v5 64 files + receipt)",
          ok, "draft 16 (records excluded) + final 64 (19 documented post-v5 changes excluded, all match v9) + receipt exists")

    # G122 — Page-6 rendering check (static preconditions; real-browser NOT_RUN).
    rc122 = jload(_wd("processed/render_check_page6.json"))
    ok = (rc122["static_preconditions_pass"] is True
          and rc122["real_browser_render"]["status"] == "NOT_RUN"
          and len(rc122["real_browser_render"]["reason"]) > 0)
    check("G122", "Page-6 rendering static preconditions pass; real-browser NOT_RUN",
          ok, f"static={rc122['static_preconditions_pass']} real={rc122['real_browser_render']['status']}")

    # G123 — change records complete (Page 6).
    cr123 = jload(_wd("processed/test_rule_change_page6.json"))
    ok123a = (len(cr123["updates"]) == 7
              and {u["test"] for u in cr123["updates"]}
              == {"G078", "G095", "G100", "G101", "G107", "G109", "G114"}
              and all("old_rule" in u and "new_rule" in u and "reason" in u
                      and "assertion_diff" in u for u in cr123["updates"])
              and all(u["first_failure"]["status"] == "CAPTURED"
                      for u in cr123["updates"] if u["test"] != "G114")
              and all(u["first_failure"]["status"] == "NOT_APPLICABLE"
                      for u in cr123["updates"] if u["test"] == "G114")
              and cr123["new_tests"] == [f"G{i}" for i in range(124, 132)])
    ok123b = all(sha(os.path.join(_w(cr123["old_files_snapshot"]["directory"]),
                                 rel.replace("/", "_") + ".before")) == info
                 for rel, info in cr123["old_files_snapshot"]["files"].items())
    g078 = jload(_wd("processed/test_rule_change_g078.json"))
    ok123c = any(a.get("amendment_id") == "G078_PAGE6_MODEL"
                 and a.get("first_failure", {}).get("status") == "CAPTURED"
                 for a in g078.get("amendments", []))
    check("G123", "change records complete (7 updates + G078_PAGE6_MODEL amendment + first failures CAPTURED + old snapshots)",
          ok123a and ok123b and ok123c,
          f"updates={ok123a} old_files={ok123b} amendment={ok123c}")

# ---------------------------------------------------------------------------
# G124-G143: web tests adapted to nextjs/out/.
# ---------------------------------------------------------------------------
def test_g124_g143():
    mc = jload(os.path.join(DATA, "model_quality_contract.json"))
    mv = vis(_out(PAGES["model"]))
    b9 = jload(_wd("processed/audit_web_binding_full_v9.json"))
    sys.path.insert(0, SRC)

    # G124 — quality contract v1.1 (v11 rebind: version 1.1, prospective DATA_READY first, promotion thresholds).
    ok = (mc.get("contract_id") == "MODEL_QUALITY_CONTRACT"
          and mc.get("version") == "1.1"
          and set(mc.get("metric_definitions", {}).keys())
          >= {"win_draw_lose", "score_31_classes", "total_goals_8_bands",
              "handicap", "half_full_9_classes", "confidence_intervals"}
          and mc.get("prospective_evaluation", {}).get("state") == "DATA_READY"
          and mv.find("前瞻评估") < mv.find("48.88%")
          and "data/model_quality_contract.json" in mv
          and "data/quality_contract.json" not in mv
          and mc.get("promotion_thresholds", {}).get("verdict") == "NOT_PROMOTED")
    check("G124", "quality contract v1.1 (renamed, per-play definitions, prospective first, promotion thresholds)",
          ok, "contract v1.1 + prospective section before 48.88% on the model page + renamed link")

    # G125 — dual freshness priority + single shared source.
    from match_detail import check_freshness as _fresh125
    ok = (_fresh125(25, None)[0] == "STALE_LIST"
          and _fresh125(2, None)[0] == "UNCONFIRMED"
          and _fresh125(2, 2)[0] == "FRESH"
          and mc["production_interface_fields"]["freshness_thresholds"]
          == jload(os.path.join(DATA, "match_detail_contract.json"))["production_interface_fields"]["freshness_thresholds"])
    check("G125", "dual freshness priority (fetch stale wins, official missing UNCONFIRMED) + single shared source",
          ok, "stale-wins + UNCONFIRMED + model PIF freshness == detail PIF freshness")

    # G126 — audit exception for Page-4 debug rounds, registered separately.
    ex126 = jload(_wd("processed/change_records/page6_quality/audit_exception_page4_debug_runs_not_retained.json"))
    ok126a = (ex126["exception_id"] == "AUDIT_EXCEPTION_PAGE4_DEBUG_RUNS_NOT_RETAINED"
              and ex126["rounds"] == 6
              and "Test-side errors only" in ex126["scope"]
              and ex126["per_round_exit_codes"] is None
              and ex126["per_round_exit_codes_retention"] == "NOT_RETAINED"
              and ex126["per_round_full_outputs"] == "NOT_RETAINED"
              and ex126["grep_summaries"].startswith("NOT_RETAINED"))
    _known126 = {t for e in ex126["known_failures"] for t in e["tests"]}
    ok126b = ({"G085", "G103", "G104", "G105", "G107", "G108"} <= _known126
              and all("tests" in e and "cause" in e for e in ex126["known_failures"]))
    ok126c = (ex126["final_receipt"]["exit_code"] == 0
              and os.path.exists(_w(ex126["final_receipt"]["file"]))
              and ex126["final_receipt"]["web_section_tests"] == 38
              and ex126["final_receipt"]["web_section_pass"] == 38)
    ok126d = all(jload(_wd(p))["exception_id"] != ex126["exception_id"]
                 for p in ("processed/audit_trail_exception_6_1.json",
                           "processed/audit_exception_expectation_repair_run.json"))
    check("G126", "audit exception for Page-4 debug rounds registered separately (6 rounds, NOT_RETAINED, 114/114 receipt)",
          ok126a and ok126b and ok126c and ok126d,
          f"rounds={ok126a} known={ok126b} receipt={ok126c} separate={ok126d}")

    # G127 — paired-bootstrap stats file.
    bt127 = jload(_wd("processed/paired_bootstrap_mean_metrics.json"))
    sha127 = sha(_wd("processed/paired_bootstrap_mean_metrics.json"))
    ok127a = (sha127 == "b706b4744a7515998ed131ed1dff517f832799a31ecb0564714d7f3acdc83f72"
              and all((v.get("verdict") == "PASS" if isinstance(v, dict) else v == "PASS")
                      for v in bt127["cross_checks"].values())
              and bt127["not_computed"] == [])
    ok127b = (bt127["method"]["n_resamples"] == 10000
              and bt127["method"]["seed"] == 20261202
              and bt127["method"]["sampling_unit"] == "match"
              and "shared resample index set" in bt127["method"]["rng"]
              and "No frozen file was rewritten" in bt127["method"]["frozen_convention_note"])
    _d127 = bt127["paired_differences_v11_minus_v1"]
    _excl127 = [k for k, d in _d127.items() if d["ci95"][0] > 0 or d["ci95"][1] < 0]
    ok127c = (len(_d127) == 10 and len(_excl127) == 7
              and set(_excl127) == {"wdl_rps", "wdl_brier", "wdl_logloss",
                                    "score31_brier", "score31_logloss",
                                    "hf9_brier", "hf9_logloss"})
    _hf127 = bt127["metrics"]["half_full_9class"]
    ok127d = (abs(_hf127["V1"]["brier"]["bootstrap_mean"] - 0.8157) < 1e-4
              and abs(_hf127["V1.1"]["brier"]["bootstrap_mean"] - 0.8083) < 1e-4
              and abs(_hf127["V1"]["logloss"]["bootstrap_mean"] - 1.9074) < 1e-4
              and abs(_hf127["V1.1"]["logloss"]["bootstrap_mean"] - 1.8859) < 1e-4)
    check("G127", "paired-bootstrap stats file (all cross-checks PASS, 10 diffs, 7 exclude 0, half-full computed)",
          ok127a and ok127b and ok127c and ok127d,
          f"sha={ok127a} method={ok127b} diffs={len(_d127)} exclude={len(_excl127)} half_full={ok127d}")

    # G128 — model page shows verified history only.
    ok = ("data/model_quality_contract.json" in mv
          and "data/quality_contract.json" not in mv
          and "未晋升" in mv and "仍是候选" in mv
          and "不是模型表现证据" in mv
          and "不是模型表现或推广证据" in mv
          and "只作研究" in mv
          and "49.98%" in mv and "0.8157" in mv and "0.8083" in mv
          and "配对自助法" in mv)
    check("G128", "model page shows verified history only (renamed link, V1.1 candidate not promoted, replay not evidence)",
          ok, "renamed contract link + 未晋升/仍是候选 + replay-not-evidence + half-full research-only")

    # G129 — change records complete (Page 6).
    cr129 = jload(_wd("processed/test_rule_change_page6.json"))
    ok129a = (len(cr129["updates"]) == 7
              and {u["test"] for u in cr129["updates"]}
              == {"G078", "G095", "G100", "G101", "G107", "G109", "G114"}
              and all("old_rule" in u and "new_rule" in u and "reason" in u
                      and "assertion_diff" in u for u in cr129["updates"])
              and all(u["first_failure"]["status"] == "CAPTURED"
                      and u["first_failure"]["exit_code"] == 1
                      and u["first_failure"]["failed_tests"]
                      == ["G078", "G095", "G100", "G101", "G107", "G109"]
                      and u["first_failure"]["sha256"]
                      == "35ee377a59777ebf129ded1404c8baf1e5223dcb1135d7d750896805dd44be75"
                      and os.path.exists(_w(u["first_failure"]["output_file"]))
                      and sha(_w(u["first_failure"]["output_file"]))
                      == u["first_failure"]["sha256"]
                      for u in cr129["updates"] if u["test"] != "G114")
              and all(u["first_failure"]["status"] == "NOT_APPLICABLE"
                      for u in cr129["updates"] if u["test"] == "G114")
              and cr129["new_tests"] == [f"G{i}" for i in range(124, 132)]
              and cr129["old_files_snapshot"]["baseline_run"].startswith(
                  "data/processed/change_records/page6_quality/baseline_run_20261202.txt (114/114 PASS, exit 0, before any change)"))
    ok129b = all(sha(os.path.join(_w(cr129["old_files_snapshot"]["directory"]),
                                 rel.replace("/", "_") + ".before")) == info
                 for rel, info in cr129["old_files_snapshot"]["files"].items())
    check("G129", "change records complete: 7 expectation updates + 8 new tests, first failures CAPTURED, G114 NOT_APPLICABLE",
          ok129a and ok129b, f"updates={ok129a} old_files={ok129b}")

    # G130 — Page-1 builder refactor: guards refuse rebuild on the real tree.
    _src130 = raw(os.path.join(SRC, "web_build_page1.py"))
    ok130a = ("from production_fields import" in _src130
              and "def guard_change_records" in _src130
              and "def guard_no_newer_targets" in _src130
              and "PROD_FIELDS = {" not in _src130
              and "FRESHNESS_THRESHOLDS = {" not in _src130
              and "DATA_READY_GATES = {" not in _src130)
    _g78_before130 = sha(_wd("processed/test_rule_change_g078.json"))
    _run130 = subprocess.run([sys.executable, "src/web_build_page1.py", "build"],
                             cwd=WEB, capture_output=True, text=True, timeout=300)
    _g78_after130 = sha(_wd("processed/test_rule_change_g078.json"))
    ok130b = (_run130.returncode != 0
              and ("guard" in (_run130.stdout + _run130.stderr).lower()
                   or "refus" in (_run130.stdout + _run130.stderr).lower())
              and _g78_before130 == _g78_after130)
    _vrf130 = raw(_wd("processed/change_records/page6_quality/page1_builder_refactor_verification_2026-12-02.md"))
    ok130c = ("IDENTICAL" in _vrf130
              and os.path.exists(_wd("processed/change_records/page6_quality/first_failure_page1_old_build_step0_2026-12-02.txt")))
    check("G130", "Page-1 builder refactor: guards refuse rebuild on the real tree + A/B proof IDENTICAL",
          ok130a and ok130b and ok130c,
          f"source={ok130a} refuse rc={_run130.returncode} g078_unchanged={_g78_before130 == _g78_after130} proof={ok130c}")

    # G131 — Page-6 rendering static preconditions + build idempotency (v13).
    rc131 = jload(_wd("processed/render_check_page6.json"))
    ok131a = (rc131["static_preconditions_pass"] is True
              and rc131["static_preconditions"]["viewport_meta_all_pages"] is True
              and rc131["static_preconditions"]["no_fixed_width_over_360px"] is True
              and rc131["static_preconditions"]["breakpoints_present"] is True)
    ok131b = (rc131["real_browser_render"]["status"] == "NOT_RUN"
              and rc131["real_browser_render"]["widths_required_px"] == [360, 390, 768, 1024]
              and len(rc131["real_browser_render"]["reason"]) > 0)
    repro131 = jload(os.path.join(NDATA, "build_reproducibility_v13.json"))
    ok131c = (repro131.get("verdict") == "PASS"
              and repro131.get("record") == "BUILD_REPRODUCIBILITY_V13")
    check("G131", "Page-6 rendering static preconditions + Next.js build idempotent (v13 reproducibility PASS)",
          ok131a and ok131b and ok131c,
          f"static={ok131a} real={rc131['real_browser_render']['status']} rebuild_repro={repro131.get('verdict')} record={repro131.get('record')}")

    # G132 — v5 binding inheritance table.
    inh132 = jload(_wd("processed/binding_inheritance_v4_to_v5.json"))
    v5b132 = jload(_wd("processed/audit_web_binding_full_v5.json"))
    _mod132 = {e["file"] for e in inh132["modified_after_rebinding"]}
    _new132 = {e["file"] for e in inh132["new"]}
    ok132a = (inh132["record_id"] == "BINDING_INHERITANCE_V4_TO_V5"
              and inh132["v4_total"] == 53 and inh132["v5_total"] == 64
              and inh132["unchanged_count"] == 44
              and inh132["modified_count"] == 9
              and inh132["new_count"] == 11 and inh132["dropped_count"] == 0
              and inh132["arithmetic"]["unchanged_plus_modified"] == 53
              and inh132["arithmetic"]["unchanged_plus_modified_plus_new"] == 64
              and inh132["arithmetic"]["equals_v4_total"] is True
              and inh132["arithmetic"]["equals_v5_total"] is True
              and len(inh132["unchanged"]) == 44
              and len(_mod132) == 9
              and len(_new132) == 11
              and set(inh132["unchanged"]) | _mod132 | _new132 == set(v5b132["files"])
              and all(e["v5_sha256"] == v5b132["files"][e["file"]]["sha256"]
                      for e in inh132["modified_after_rebinding"])
              and all(e["v5_sha256"] == v5b132["files"][e["file"]]["sha256"]
                      for e in inh132["new"]))
    _CLOSEOUT_MOD132 = {
        "web/model.html", "web/data/model_quality_contract.json",
        "data/processed/paired_bootstrap_mean_metrics.json",
        "src/web_build_page6.py", "src/paired_bootstrap_stats.py",
        "src/web_build_page5.py", "src/test_golden.py",
        "data/processed/audit_web_binding_page5_draft.json",
        "data/processed/audit_web_binding_page6_draft.json"}
    _V8_RENAMED132 = {
        "src/web_build.py", "src/web_build_page3.py", "src/web_build_page4.py",
        "web/assets/style.css", "web/match.html", "web/matches.html",
        "web/picks.html"}
    ok132b = all(sha(_w(rel)) == info["sha256"]
                 for rel, info in v5b132["files"].items()
                 if rel in inh132["unchanged"]
                 and rel not in _CLOSEOUT_MOD132 and rel not in _V8_RENAMED132)
    check("G132", "v5 binding inheritance: v4=53, v5=64, unchanged 44 + modified 9 + new 11 = 64, dropped 0",
          ok132a and ok132b, f"table={ok132a} unchanged_hold={ok132b}")

    # G133 — McNemar discordant pairs rebuildable.
    v1c = jload(_wd("processed/verify_1c.json"))
    mcn = v1c["mcnemar_wdl"]
    pw = v1c["paired_wdl"]
    import math as _m133
    n_disc = 438
    k = 208
    # Exact two-sided binomial p: 2 * P(X <= min(k, n-k)) with p=0.5.
    _p133 = 2 * sum(_m133.comb(n_disc, i) * 0.5 ** n_disc for i in range(0, k + 1))
    ok = (mcn["v1_only"] == 208 and mcn["v11_only"] == 230
          and mcn["discordant_n"] == 438
          and pw["both_hit"] == 770 and pw["neither"] == 793
          and abs(mcn["p_exact_two_sided"] - 0.3157) < 1e-4
          and abs(_p133 - 0.3157) < 1e-4)
    check("G133", "McNemar rebuildable: both 770, V1-only 208, V1.1-only 230, neither 793, discordant 438, p=0.3157",
          ok, f"recomputed_p={_p133:.4f} recorded_p={mcn['p_exact_two_sided']}")

    # G134 — G129/G131 traceability table (v9 implementation verbatim).
    tr134 = jload(_wd("processed/traceability_g129_g131.json"))
    by134 = {e["test"]: e for e in tr134["tests"]}
    ok134a = (tr134["record_id"] == "TRACEABILITY_G129_G131"
              and set(by134) == {"G129", "G131"}
              and all(set(e) == {"test", "requirement", "duty", "source",
                                 "assertions", "result"}
                      for e in tr134["tests"])
              and "item 3" in by134["G129"]["requirement"]
              and "real-browser" in by134["G131"]["requirement"]
              and by134["G129"]["duty"].startswith("Change records complete")
              and by134["G131"]["duty"].startswith("Page-6 rendering")
              and all(e["result"].startswith("PASS") for e in tr134["tests"])
              and len(by134["G129"]["assertions"]) == 5
              and len(by134["G131"]["assertions"]) == 4)
    ok134b = (len(tr134["paired_bootstrap_cross_checks_six_pass"]) == 6
              and {c["key"] for c in tr134["paired_bootstrap_cross_checks_six_pass"]}
              == {"a_replay_wdl_vs_stored_csv", "b_e_replay_means_vs_frozen",
                  "c_half_full_marginal_consistency", "d_value_ranges",
                  "f_handicap_hit_rate", "half_time_labels"}
              and all(c["verdict"] == "PASS"
                      for c in tr134["paired_bootstrap_cross_checks_six_pass"])
              and all(c["key"] in bt127["cross_checks"]
                      and bt127["cross_checks"][c["key"]]["verdict"] == "PASS"
                      for c in tr134["paired_bootstrap_cross_checks_six_pass"]))
    ok = ok134a and ok134b
    check("G134", "G129/G131 traceability table: duties named per test; six paired-bootstrap cross-check groups named, all PASS",
          ok, f"table={ok134a} six_cross_checks={ok134b}")

    # G135 — 100-match replay is a subset of the 2001-match backtest.
    import csv as _csv135
    sub135 = jload(_wd("processed/replay_subset_check_1c.json"))
    with open(_wd("processed/verify_1c_wdl.csv"), encoding="utf-8") as _f:
        _back135 = {r["match_id"] for r in _csv135.DictReader(_f)}
    _reh135 = jload(os.path.join(WEB, "data/rehearsal/freeze_rehearsal_100.json"))
    _replay135 = {m["match_id"] for m in _reh135["matches"]}
    ok135a = (len(_back135) == 2001 and len(_replay135) == 100
              and _replay135 <= _back135 and len(_replay135 & _back135) == 100)
    ok135b = (sub135["record_id"] == "REPLAY_SUBSET_CHECK_1C"
              and sub135["intersection"]["n"] == 100
              and sub135["intersection"]["replay_outside_backtest"] == 0
              and "SUBSET" in sub135["intersection"]["conclusion"]
              and sub135["backtest"]["n"] == 2001 and sub135["replay"]["n"] == 100
              and all(v["identical_id_set_to_rehearsal"] is True and v["n"] == 100
                      for v in sub135["freeze_files_match_rehearsal"].values())
              and "never merged" in sub135["ledgers_separate"]["rule"]
              and "no n=2101" in sub135["ledgers_separate"]["rule"])
    check("G135", "100-match replay is a subset of the 2001-match backtest (100/100, 0 outside)",
          ok135a and ok135b, f"recomputed={ok135a} record={ok135b}")

    # G136 — calibration wording: diagnostic estimation permitted,
    # fitting/applying a recalibrator on the same 2001-match set prohibited.
    cal136 = mc["calibration"]
    ok = ("DIAGNOSTIC ONLY" in str(cal136.get("diagnostic_only", ""))
          and "PROHIBITED" in str(cal136.get("diagnostic_only", ""))
          and "禁止在同一2001场测试集上拟合重校准映射并应用到概率上" in norm(mv))
    check("G136", "calibration wording: diagnostic estimation permitted; fitting/applying a recalibrator on the same 2001 set prohibited",
          ok, "contract diagnostic_only + page prohibition (whitespace-normalised)")

    # G137 — v9 history page + contract + render check + G078 record untouched.
    ok = all(sha(_w(k)) == b9["files"][k]["sha256"] for k in
             ("web/history.html", "web/data/history_contract.json",
              "data/processed/render_check_page5.json",
              "data/processed/test_rule_change_g078.json"))
    check("G137", "v9 history page + contract + render check + G078 record byte-identical to the v9 binding",
          ok, "4 files match v9 binding SHAs (migration touched nothing there)")

    # G138 — Page-6 build-script loss accident record complete.
    acc138 = jload(_wd("processed/change_records/page6_quality/build_script_loss_accident_record.json"))
    v5b138 = jload(_wd("processed/audit_web_binding_full_v5.json"))
    ok138a = (acc138["record_id"] == "BUILD_SCRIPT_LOSS_ACCIDENT_PAGE6"
              and acc138["status"] == "PERMANENT_ENGINEERING_ACCIDENT_RECORD"
              and acc138["files"]["backup_968_line_script_ab_new"]["lines"] == 968
              and acc138["files"]["backup_968_line_script_p1old"]["lines"] == 968
              and acc138["files"]["backup_968_line_script_ab_new"]["sha256"]
              == acc138["files"]["backup_968_line_script_p1old"]["sha256"]
              == "d1e48f6a09ad04249aa4e2ace28769e9b6afaa7264ba35ee33ca3a049ff3a3f6"
              and acc138["files"]["backups_identical"] is True
              and acc138["files"]["tail"]["lines"] == 614
              and acc138["files"]["tail"]["sha256"]
              == "c92cf5c5749a1c87f403bef66b1f7c6990727d52dd60d30e145179cea0cbb4aa"
              and acc138["files"]["final_script"]["lines"] == 1913
              and acc138["files"]["final_script"]["sha256"]
              == "2cd63d0ca97723d1bf69e85986268e5e30645ff87a3ef94566729df9d6a9bbfd"
              and acc138["files"]["final_script"]["sha256"]
              == v5b138["files"]["src/web_build_page6.py"]["sha256"])
    ok138b = (acc138["functions_before"]["count"] == 15
              and acc138["functions_after"]["count"] == 25
              and len(acc138["functions_added"]) == 10
              and acc138["functions_removed"] == [])
    _diff138 = os.path.join(WEB, acc138["diff"]["file"])
    ok138c = (os.path.exists(_diff138)
              and acc138["diff"]["lines"] == 1330
              and sum(1 for _ in open(_diff138, encoding="utf-8")) == 1330
              and sha(_diff138) == acc138["diff"]["sha256"])
    check("G138", "Page-6 build-script loss accident record complete (968-line backups, 614-line tail, 1913-line script, 15/25 functions, 1330-line diff)",
          ok138a and ok138b and ok138c,
          f"hashes={ok138a} functions={ok138b} diff={ok138c}")

    # G139 — close-out draft binding.
    dr139 = jload(_wd("processed/audit_web_binding_closeout_draft.json"))
    _CLOSEOUT_MOD139 = {
        "web/model.html", "web/data/model_quality_contract.json",
        "data/processed/paired_bootstrap_mean_metrics.json",
        "src/web_build_page6.py", "src/paired_bootstrap_stats.py",
        "src/web_build_page5.py", "src/test_golden.py",
        "data/processed/audit_web_binding_page5_draft.json",
        "data/processed/audit_web_binding_page6_draft.json"}
    ok = (dr139["audit_id"] == "AUDIT_WEB_BINDING_CLOSEOUT_DRAFT"
          and dr139["v5_unchanged_checked"] == 54
          and dr139["v5_unchanged_still_hold"] is True
          and dr139["golden_tests_receipt"]["status"] == "PENDING_POST_RUN"
          and dr139["supersedes_v5_files"] == sorted(_CLOSEOUT_MOD139)
          and all(sha(_w(rel)) == info["sha256"]
                  for rel, info in dr139["files"].items()))
    check("G139", "close-out draft binding: hashes match, v5_unchanged_checked 54, supersedes = 9-file close-out set, receipt PENDING_POST_RUN",
          ok, f"files={len(dr139['files'])} v5_unchanged={dr139['v5_unchanged_checked']}")

    # G140 — Page-5 old bind refuses.
    _v3b140 = sha(_wd("processed/audit_web_binding_full_v3.json"))
    _run140 = subprocess.run([sys.executable, "src/web_build_page5.py", "bind"],
                             cwd=WEB, capture_output=True, text=True, timeout=300)
    _v3a140 = sha(_wd("processed/audit_web_binding_full_v3.json"))
    ok = (_run140.returncode != 0
          and "REFUSED" in (_run140.stdout + _run140.stderr)
          and _v3b140 == _v3a140)
    check("G140", "Page-5 old bind refuses (non-zero + REFUSED, v3 binding byte-identical)",
          ok, f"rc={_run140.returncode} v3_unchanged={_v3b140 == _v3a140}")

    # G141 — G134/G138 first-failure-output NOT_RETAINED exception, own record.
    ex141 = jload(_wd("processed/audit_exception_test_authoring_g134_g138.json"))
    ok = (ex141.get("exception_id")
          == "TEST_AUTHORING_FAILURE_OUTPUT_NOT_RETAINED_G134_G138"
          and ex141.get("status") == "TEST_AUTHORING_FAILURE_OUTPUT_NOT_RETAINED")
    check("G141", "G134/G138 first-failure-output NOT_RETAINED exception registered as its own record",
          ok, f"exception_id={ex141.get('exception_id')}")

    # G142 — Page-5 51/54 verification counts reconciled.
    # v9 implementation verbatim: the difference is ONE-DIRECTIONAL
    # (page-5 skip set minus closeout skip set, intersected with v5
    # files) — web/history.html is skipped by the closeout builder but
    # not by the page-5 builder, so it is NOT in the difference.
    import ast as _ast142
    def _set142(path, name):
        _tree = _ast142.parse(raw(os.path.join(WEB, path)))
        for _node in _tree.body:
            if (isinstance(_node, _ast142.Assign)
                    and any(getattr(_t, "id", "") == name for _t in _node.targets)):
                return set(_ast142.literal_eval(_node.value))
        raise AssertionError("set %s not found in %s" % (name, path))
    rec142 = jload(_wd("processed/page5_count_51_54_reconciliation.json"))
    v5b142 = jload(_wd("processed/audit_web_binding_full_v5.json"))
    v6b142 = jload(_wd("processed/audit_web_binding_full_v6.json"))
    _v5files142 = set(v5b142["files"])
    _p5skip142 = (_set142("src/web_build_page5.py", "MODIFIED_THIS_STAGE")
                  | _set142("src/web_build_page5.py", "CLOSEOUT_MODIFIED_IN_V5")
                  | _set142("src/web_build_page5.py", "REGENERATING_BUILD_ARTIFACTS"))
    _coskip142 = (_set142("src/web_build_closeout.py", "MODIFIED_CLOSEOUT")
                  | _set142("src/web_build_closeout.py", "REGENERATING_BUILD_ARTIFACTS"))
    _p5count142 = len(_v5files142 - _p5skip142 - {"data/processed/golden_tests_web.json"})
    _cocount142 = len(_v5files142 - _coskip142 - {"data/processed/golden_tests_web.json"})
    _diff142 = sorted((_p5skip142 & _v5files142) - _coskip142)
    ok142a = (_p5count142 == 51 and _cocount142 == 54
              and len(_v5files142) == 64
              and _diff142 == ["data/processed/render_check_page5.json",
                               "data/processed/test_rule_change_g078.json",
                               "web/data/history_contract.json"])
    ok142b = (rec142["record_id"] == "PAGE5_COUNT_51_54_RECONCILIATION"
              and rec142["counts"]["page5_real_tree_run"]["count"] == 51
              and rec142["counts"]["closeout_draft"]["count"] == 54
              and [r["path"] for r in rec142["difference_table"]] == _diff142
              and all(r["hash_in_v5"] == v5b142["files"][r["path"]]["sha256"]
                      and r["hash_in_v6"] == v6b142["files"][r["path"]]["sha256"]
                      and sha(_w(r["path"])) == r["hash_in_v5"]
                      for r in rec142["difference_table"])
              and all(r["excluded_by_page5_step0"] is True
                      and r["excluded_by_closeout_step0"] is False
                      for r in rec142["difference_table"]))
    ok = ok142a and ok142b
    check("G142", "Page-5 51/54 counts reconciled (3-file difference: render_check_page5, test_rule_change_g078, history_contract)",
          ok, f"page5={_p5count142} closeout={_cocount142} diff={_diff142} record={ok142b}")

    # G143 — Page-5 stale text registered as a legacy item; v10 page is correct.
    # ok143a is the v9 implementation verbatim (the record itself).
    # ok143b is adapted: v9 asserted the stale "版本 1.0" was STILL
    # present in web/history.html (lines 35/260) and fixed "at next
    # page regeneration". The Next.js migration IS that next
    # regeneration: the v10 history page shows version 1.3 and no stale
    # 1.0, so the legacy item is now FIXED by this regeneration (the
    # record stays as the audit trail of the fix).
    leg143 = jload(_wd("processed/page5_legacy_stale_text.json"))
    ok143a = (leg143["record_id"] == "PAGE5_LEGACY_STALE_TEXT"
              and leg143["status"] == "LEGACY_ITEM_REGISTERED"
              and len(leg143["items"]) == 2
              and "fix at next page regeneration" in leg143["fix_at"].lower()
              and "do not silently fix" in leg143["fix_at"].lower())
    qc143 = jload(os.path.join(DATA, "history_contract.json"))
    hv143 = norm(vis(_out(PAGES["history"])))
    # React splits "版本" and "1.3" into separate text children; norm()
    # strips all whitespace, so check the spaceless forms.
    ok143b = ("版本1.3" in hv143
              and "版本1.0" not in hv143
              and qc143["version"] == "1.3"
              and any("Known follow-up, not fixed here" in n
                      and "7-column table" in n
                      for n in qc143["per_match_listing"]["display_mapping"]["notes"]))
    ok = ok143a and ok143b
    check("G143", "Page-5 stale text registered as legacy item; v10 history page shows contract version 1.3 (no stale 1.0)",
          ok, f"record={ok143a} page_fixed={ok143b} legacy_items={len(leg143['items'])} status={leg143['status']}")


# ---------------------------------------------------------------------------
# Main.
# ---------------------------------------------------------------------------
def main():
    ok = True
    ok &= run_parts()
    test_g077_g114()
    test_g115_g123()
    test_g124_g143()

    golden = [r for r in RESULTS if re.match(r"^G\d{3}$", r["id"])
              and r["id"] not in ("G000", "G000b")]
    harness = [r for r in RESULTS if r["id"] in ("G000", "G000b")]
    n_pass = sum(1 for r in golden if r["result"] == "PASS")
    n_fail = [r["id"] for r in golden if r["result"] != "PASS"]
    harness_ok = all(r["result"] == "PASS" for r in harness)
    receipt = {
        "stage": "STEP11 golden tests v15",
        "run_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": ("v9 numbering discrepancy recorded honestly: v9 claimed 143/143 "
                 "but only 134 tests were executed (G115-G123 were defined, never "
                 "implemented). v10 executes all 143: G001-G076 re-executed from "
                 "the frozen test_golden.py, G077-G114 + G124-G143 adapted to "
                 "nextjs/out/, G115-G123 implemented here for the first time. "
                 "v13 re-binds four state-bound assertions to the live v1.6 "
                 "batch pred-2026-12-05 (G081 contract 1.4 -> 1.6 with the "
                 "lifecycle definition block; G092/G106/G107 counts 41/22/19/60/19 "
                 "-> 50/29/21/50/0); G077/G078/G103 unchanged from v12 "
                 "(state-aware counts from the frozen contracts; 9-league CSV "
                 "registry with the 121-team module frozen at the v9 binding, "
                 "divergence recorded). "
                 "v14 (M10 fix) re-binds G077: the matches-page link set is "
                 "frozen current-batch ids PLUS lifecycle SETTLED ids "
                 "(archived batches, single pages now statically generated); "
                 "first v14 run was 142/143 with only G077 failing (linked=46 "
                 "frozen=29), the intended change. "
                 "v15 (unplayed-enumeration fix) re-binds G077: the matches-page "
                 "link set is frozen current-batch ids PLUS all lifecycle ids "
                 "(UNPLAYED + FINISHED + SETTLED, derived from "
                 "match_lifecycle.json); G092/G106/G107 re-bound to the live "
                 "pred-2026-12-06 batch (on sale 27, predicted 15, uncovered "
                 "12); first v15 run was 139/143 with only [G077, G092, G106, "
                 "G107] failing (G077 the intended change, the rest the batch "
                 "roll). "
                 "G131 reads the v13 reproducibility artifact (v13 rebuild "
                 "idempotency verified separately). Real-browser rendering remains NOT_RUN (chromium "
                 "unusable in this environment); responsive checks are DOM/CSS-based "
                 "(see step10-checks). The runner is read-only except this receipt."),
        "total": len(golden),
        "passed": n_pass,
        "failed": n_fail,
        "harness_checks_pass": harness_ok,
        "tests": golden,
        "exit_code": 0 if (n_pass == 143 and not n_fail and harness_ok) else 1,
    }
    with open(RECEIPT, "w", encoding="utf-8") as f:
        json.dump(receipt, f, ensure_ascii=False, indent=2, sort_keys=True)
    print(f"\nGOLDEN V15: {n_pass}/{len(golden)} PASS; failed={n_fail or 'none'}; "
          f"harness={harness_ok}; receipt={RECEIPT}")
    return 0 if receipt["exit_code"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
