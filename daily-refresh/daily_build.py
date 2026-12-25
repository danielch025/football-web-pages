#!/usr/bin/env python3
"""Daily prediction refresh — generalized V1 batch generator.

M4 P0 (D1, user decision 2026-12-04 08:27): M0-only branch. A match
with Elo but no HAD odds is predicted as pure-model M0 only (market
tracks null, no p_cal). See M4-P0-M0-only-分支设计-2026-12-04.md.

Derived from prediction-first-batch/build_prediction.py (first real batch
pred-2026-12-02, capture v26-20261202-224530-2ea300), generalized for daily
use. Same frozen rules, same output shapes; only the batch identity and the
counts are parameterized.

Usage:
  python3 daily_build.py --capture-id v26-20261203-1130xx-xxxxxx \\
      --date 2026-12-03 --raw-dir daily-refresh/raw/2026-12-03/<capture-id> \\
      --out-dir daily-refresh/out/2026-12-03 \\
      --base-dir daily-refresh/base/2026-12-03

Inputs:
  --raw-dir: manifest.json + 6 *.body files (SHA-verified against the
    capture manifest; fetch_latest.py produces this dir).
  --base-dir: the 5 live base contracts + history (fetched from main by
    daily_refresh.py into base/<date>/; for the 2026-12-02 dry run this is
    the v9 worktree data/ dir). The generator transforms homepage/picks/
    match_detail to their target versions (1.2/1.2/1.5) and byte-copies
    history + model_quality.

Rules enforced (fail-closed, any failure aborts before writing):
- All 6 bodies re-verified against the capture manifest (SHA-256 + length).
- Structural (not hardcoded-count) assertions: list totalCount == number of
  list matches == number of unique matchIds; per-play consistency between
  the list's poolList and the calc endpoints (a play in poolList but missing
  from its calc endpoint is an unexplained missing -> FAIL; a play absent
  from poolList and from its calc endpoint is "not offered", recorded, not
  a failure; any calc endpoint holding a match not in the list -> FAIL);
  list HAD/HHAD odds agree with calc_had/calc_hhad; covered + uncovered
  == list total.
- On sale = sellStatus is non-empty (the value varies: "2" on 2026-12-02,
  "1" on 2026-12-03; only "" means not on sale). A match is covered iff it
  is on sale AND has had + hhad odds AND both teams are in the registry AND
  it was not already predicted. Cup matches are covered on the same terms
  (user decision 2026-12-03: every on-sale match is predicted); a cup
  fixture uses the home team's league code for league.id/match_id (the site
  parser only accepts the five codes) and the competition name for
  league.name, with "cup": true on the fixture and a cup_note in the
  supplement (Elo is league-based; cup context may differ). Everything else
  is recorded as uncovered with its reasons, never fabricated; reasons are
  collected independently (a match can carry several). Teams not in
  team_map.py are uncovered ("球队无 Elo/注册映射"), never guessed.
- Already predicted = the (home team, away team, Beijing kickoff date) is
  in the live base status.json matches or in any archived frozen batch
  status.json under daily-refresh/archive/<batch_id>/status.json
  (BASE/status.json is required, fail-closed if missing; the archive is
  the union of all frozen batches, so a second run on the same day never
  re-predicts an earlier batch's matches). The current batch_id's own
  archived file is EXCLUDED from the skip set: this run (re-)generates
  that batch, so its previous version's matches are not "already predicted
  by another batch" (found 2026-12-03: without the exclusion the merge
  re-run skipped all 7 Friday matches and produced only the carried
  Juventus). Already-predicted matches are skipped, never re-predicted. If the predictable set is empty, the generator writes
  no_new_matches.json and returns exit code 3 (NO_NEW_MATCHES; the driver
  turns it into a report, not a failure) and stages no files.
- Carry-forward: a match predicted in the live base batch whose kickoff
  (Beijing) is still in the future and which is still on sale in this
  capture is carried into the new batch VERBATIM — its frozen fixture is
  copied, never recomputed; its supplement entry is re-derived from the
  frozen fixture + frozen Elo and verified against the fixture (matrix
  recomputation must reproduce the frozen M0/score/total-goals/half-full,
  and the previous supplement entry, when present, must match field for
  field). Carry source is the LIVE BASE only, never the archive: a match
  predicted in an earlier batch keeps its frozen record in that batch and
  must not be duplicated into this one. Without this, a second run on the
  same day would drop the earlier batch's not-yet-kicked-off matches from
  the site (found 2026-12-03: Juventus, kickoff 2026-12-04 04:00, would
  vanish from the prediction list after the 16:00 second run). If the
  predictable set is empty but carried fixtures exist, the batch is still
  generated (carried only).
- on_sale must be true for every fixture (the adapter rejects false).
- V1 only (INTERNAL_ELO_V1, src/model.py, frozen SHA c38ee7b7...). No V1.1,
  no M2/M3 method-transfer, no parameter changes.
- Elo from theopenmodel elo-ratings.csv only (frozen SHA fb3131df...;
  ClubElo base + the base's own Elo step, results through 2026-11-29).
  No Football-Data, no Pinnacle.
- Market probabilities M1 are de-vigged official had odds (1/odds,
  normalised). M2 = 0.5*M0 + 0.5*M1, M3 = 0.22*M0 + 0.78*M1 (linear pools,
  per match_detail_contract). All four tracks recorded separately.
- p_cal (template-v2 logit pool 0.35/0.65, cap market+12pp and <=68%) is
  computed and recorded ONLY in the supplementary JSON + daily note — the
  frozen contract has no p_cal slot and the pages do not render it.
- Amendment 1a/1b (migration plan §3.1; GPT submission sent 2026-12-03,
  implemented in parallel; effective the first batch generated after
  approval, pred-2026-12-04): each frozen status.json match entry
  additionally carries probabilities.total_goals_three_band (the
  supplement's three_band.bands verbatim: 0-1 / 2-3 / 4+ band distribution)
  and model_inputs {elo_home, elo_away, lambda_home, lambda_away,
  elo_source} (verbatim from the supplement). These are copies of
  already-computed values, not recomputation: no new data, no model change.
  Fail-closed per match: bands complete, band probabilities sum to 1±0.001,
  the argmax band contains the frozen total_goals_top exact-count mode,
  Elo/λ finite, frozen copies equal the supplement entry. Carried fixtures
  pre-dating the amendment get the two blocks backfilled from the
  re-derived + verified values (or verified equal when already present).
  Published pred-2026-12-03 is NOT rewritten. match_detail contract
  version 1.4 from this amendment on.
- Amendment M6 narrative v1.5 (GPT conditional approval 2026-12-03
  23:08; execution order satisfied: v1.4 first batch frozen and SHA
  verified, v12 rebind sealed, then v1.5): a frozen status.json match
  entry may carry a `narrative` block — the researcher's manuscript
  (daily-refresh/narrative/<batch_id>.json) merged verbatim by
  narrative_merge.py when daily_build.py is run with
  --narrative-source. Length limits (Unicode code points): five_elements
  segments 400, outside_voices segments 300, upset_script 200,
  odds_change.text 200, amplifiers.summary 200, amplifier item name 20,
  rankings.note 100, manuscript_id 100. GPT condition A (rank/points
  integers or null; UNVERIFIED forces null/null, page shows 未核实) and
  condition B (source manuscript_id + file SHA kept in the frozen block;
  the three computable amplifier items cross-checked by name and rule,
  never guessed) are enforced fail-closed by narrative_merge.py; any
  Tier-2 failure aborts the whole batch. Amendments follow GPT scheme
  (a): append-only narrative.amendments inside the frozen entry, each
  record carrying changes[{path, before, after}]. A batch run without
  --narrative-source is still contract v1.5 — it simply carries no
  narrative blocks. match_detail contract version 1.5 from this
  amendment on; pred-2026-12-04 and earlier batches stay v1.4 and are
  NOT rewritten.
- sale_cutoff is null for every fixture: no official body carries a sale
  cutoff (poolCloseDate/poolCloseTime empty in all 6 bodies). Never
  invented (STEP1 rule).
- sporttery_number is the official matchNumStr (e.g. '周三003').
- model_quality_contract.json is BYTE-COPIED from the base (live) and the
  manifest references it as-is. Accepted pairs are exactly
  v1.0/REPLAY_ONLY_NON_PRODUCTION and v1.1/REAL_PREDICTION (the v1.1 model
  contract kit is a separate batch push; its 12-02 manifest cf0322b9...
  must NEVER be reused for another batch). Any other version/state aborts
  the refresh (fail-closed). History is likewise byte-copied (frozen,
  parser-locked).

Outputs (into --out-dir, STAGING ONLY — never into the repo, never pushed):
  status.json, homepage_contract.json, picks_contract.json,
  match_detail_contract.json, history_contract.json (byte-copy),
  model_quality_contract.json (byte-copy), batch_manifest.json,
  prediction_supplement.json (NOT part of the frozen 6 files).
"""
import argparse
import copy
import csv
import glob
import hashlib
import json
import math
import os
import shutil
import statistics
import sys
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from team_map import (TEAM_MAP, LEAGUE_MAP, SUPPLEMENT_TEAM_MAP,  # noqa: E402
                      SUPPLEMENT_LEAGUE, FIVE_LEAGUE_NAMES)

FB_ROOT = "/home/hatch/workspace/github-selection/football-web"
ELO_CSV = os.path.join(
    FB_ROOT, "benchmark-theopenmodel/reference/theopenmodel/public/data/elo-ratings.csv")
ELO_SHA256 = "fb3131df4ce5712956788c2ef53b9ee262146f447b48f549ca5a8780d5b9a740"
ELO_NOTE = "theopenmodel elo-ratings.csv（截至 2026-11-29 赛果）"
SUPPLEMENT_JSON = os.path.join(HERE, "elo_supplement_clubelo_20260831.json")
SUPPLEMENT_SHA256 = "9a69e4aef107b86b9169ac09668aca40810edd90937ff4c1bb9964d268ec128c"
SUPPLEMENT_SNAPSHOT_DATE = "2026-08-31"
SUPPLEMENT_NOTE = ("补充评分截至 2026-08-31，约 3 个月未更新，仅供参考；逐队漂移典型 "
                   "±40，最大约 ±100（96 队重叠核对：均值差 0.0，标准差 40.3，"
                   "相关系数 0.9509）。")
ELO_SOURCE_96 = ("theopenmodel elo-ratings.csv (ClubElo base + base Elo step, "
                 "results through 2026-11-29)")
ALPHA_H, ALPHA_A = 0.4594, 0.4397  # half-full research alphas (preregistered)
HF_LABEL = {"H": "胜", "D": "平", "A": "负"}

# model_quality (version, state) pairs the daily refresh accepts (byte-copied
# from the live base). v1.0 = pre-v1.1-kit live state; v1.1 = REAL_PREDICTION
# after the v1.1 kit lands. Anything else aborts the refresh (fail-closed).
MQ_ACCEPTED = {("1.0", "REPLAY_ONLY_NON_PRODUCTION"),
               ("1.1", "REAL_PREDICTION")}

sys.path.insert(0, os.path.join(FB_ROOT, "src"))
import model as V1  # noqa: E402  (frozen V1, SHA c38ee7b7...)


def sha256(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def load_json(path):
    with open(path, "rb") as f:
        raw = f.read()
    return raw, json.loads(raw.decode("utf-8"))


def logit(p):
    return math.log(p / (1.0 - p))


def sigmoid(x):
    return 1.0 / (1.0 + math.exp(-x))


def bj_hhmmss(utc_iso):
    """'2026-12-02T14:45:30.425059Z' -> '22:45:30' (Beijing)."""
    dt = datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
    return dt.astimezone(timezone(timedelta(hours=8))).strftime("%H:%M:%S")


def assert_supplement_equal(derived, prev, mid):
    """Field-for-field comparison of a derived carried supplement entry
    against the previous run's entry (excluding the carried_from_batch
    marker). Numbers compare within 1e-12; everything else must be equal.
    Aborts (fail-closed) on any mismatch."""
    def cmp(a, b, path):
        if isinstance(a, float) or isinstance(b, float):
            assert isinstance(a, (int, float)) and isinstance(b, (int, float)), \
                (mid, path, a, b)
            assert abs(float(a) - float(b)) < 1e-12, (mid, path, a, b)
        elif isinstance(a, dict):
            assert isinstance(b, dict) and set(a) == set(b), \
                (mid, path, sorted(a), sorted(b))
            for k in a:
                cmp(a[k], b[k], f"{path}.{k}")
        elif isinstance(a, list):
            assert isinstance(b, list) and len(a) == len(b), (mid, path)
            for i, (x, y) in enumerate(zip(a, b)):
                cmp(x, y, f"{path}[{i}]")
        else:
            assert a == b, (mid, path, a, b)
    for k, v in derived.items():
        if k == "carried_from_batch":
            continue
        assert k in prev, (mid, "missing key in previous entry", k)
        cmp(v, prev[k], k)
    extra = set(prev) - set(derived)
    assert not extra, (mid, "extra keys in previous entry", extra)


def main():
    ap = argparse.ArgumentParser(description="Daily V1 prediction batch generator")
    ap.add_argument("--capture-id", required=True)
    ap.add_argument("--date", required=True, help="Beijing date YYYY-MM-DD")
    ap.add_argument("--raw-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--base-dir", required=True,
                    help="live base contracts dir (5 contracts + history)")
    ap.add_argument("--elo-csv", default=ELO_CSV)
    ap.add_argument("--supplement-json", default=SUPPLEMENT_JSON,
                    help="Stage-1 supplementary Elo (ClubElo snapshot 2026-08-31)")
    ap.add_argument("--season", default="2026-27",
                    help="season label in match_id (update at season boundary)")
    # Phase 2 narrative merge (M6 v1.5, contract defines `narrative`):
    # optional manuscript file (daily-refresh/narrative/<batch_id>.json).
    # Runs only when --narrative-source is passed; the production driver
    # (daily_refresh.py) passes it when a manuscript exists for the batch.
    # A run without it is still contract v1.5 and carries no narrative
    # blocks. A Tier-2 merge failure aborts the run before any file is
    # written (see narrative_merge.py).
    ap.add_argument("--narrative-source", default=None,
                    help="narrative manuscript JSON (contract v1.5, see "
                         "narrative_merge.py)")
    args = ap.parse_args()

    CAPTURE_ID = args.capture_id
    BEIJING_DATE = args.date
    BATCH_ID = f"pred-{BEIJING_DATE}"
    RAW, OUT, BASE = args.raw_dir, args.out_dir, args.base_dir
    os.makedirs(OUT, exist_ok=True)

    # ---- 1. re-verify the 6 bodies against the capture manifest ---------
    manifest_raw, manifest = load_json(os.path.join(RAW, "manifest.json"))
    assert manifest["capture_id"] == CAPTURE_ID, manifest["capture_id"]
    assert manifest["beijing_date"] == BEIJING_DATE, manifest["beijing_date"]
    assert manifest["batch_status"] == "COMPLETE", manifest["batch_status"]
    assert manifest["failure_ledger"] == [], manifest["failure_ledger"]
    batch_started = manifest["batch_started_at_utc"]
    batch_finished = manifest["batch_finished_at_utc"]
    eps = {e["endpoint"]: e for e in manifest["endpoints"]}
    assert set(eps) == {"list_uniform", "calc_had", "calc_hhad", "calc_crs",
                        "calc_ttg", "calc_hafu"}, set(eps)
    bodies = {}
    for eid, rec in eps.items():
        raw = open(os.path.join(RAW, eid + ".body"), "rb").read()
        assert len(raw) == rec["actual_length"], (eid, len(raw), rec["actual_length"])
        assert sha256(raw) == rec["raw_sha256"], eid
        assert rec["http_status"] == 200, eid
        bodies[eid] = json.loads(raw.decode("utf-8"))
    print(f"bodies verified: 6/6 SHA + length OK, capture {CAPTURE_ID}")

    # ---- 2. parse the official list (structural assertions only) --------
    # Empty-list day (officially nothing on sale, e.g. 2026-12-23): the
    # list value is {totalCount: 0, lastUpdateTime} with NO matchInfoList,
    # and each calc value is {vtoolsConfig} only (no matchInfoList, no
    # totalCount). Treat a missing matchInfoList as empty ONLY under that
    # shape; the count assertions below still fail closed on any other
    # combination (totalCount > 0 without matchInfoList, calc records
    # without a list entry, offered plays missing from calc, ...). An
    # empty list then flows to the NO_NEW_MATCHES exit in section 4b.
    lst = bodies["list_uniform"]["value"]
    list_update = lst["lastUpdateTime"]
    matches = []
    for day in lst.get("matchInfoList") or []:
        matches.extend(day["subMatchList"])
    total = lst["totalCount"]
    assert len(matches) == total, (len(matches), total)
    assert len({m["matchId"] for m in matches}) == total, "list matchIds not unique"
    by_id = {m["matchId"]: m for m in matches}

    # Calc endpoints indexed by matchId (same matchInfoList/subMatchList
    # shape as the list body; each record carries all five play fields).
    calcs = {}
    for eid in ("calc_had", "calc_hhad", "calc_crs", "calc_ttg", "calc_hafu"):
        calcs[eid] = {}
        for day in bodies[eid]["value"].get("matchInfoList") or []:
            for rec in day["subMatchList"]:
                assert rec["matchId"] not in calcs[eid], (eid, rec["matchId"])
                calcs[eid][rec["matchId"]] = rec
        assert len(calcs[eid]) == bodies[eid]["value"].get("totalCount", 0), eid

    # On-sale = non-empty sellStatus ("2" on 2026-12-02, "1" on 2026-12-03;
    # "" = not on sale). The list's poolList is the authority for which
    # plays a match offers; the calc endpoints must agree with it per play
    # (fail-closed). A match need not have all 5 plays (e.g. Ajax 2043201
    # offers no HAD); it needs had (+hhad) to be predictable.
    PLAY_ENDPOINTS = {"HAD": "calc_had", "HHAD": "calc_hhad", "CRS": "calc_crs",
                      "TTG": "calc_ttg", "HAFU": "calc_hafu"}
    on_sale_ids = {m["matchId"] for m in matches if m["sellStatus"] != ""}
    for eid, cmap in calcs.items():
        for mid in cmap:
            assert mid in by_id, (eid, mid, "calc match not in list")
    for m in matches:
        if m["matchId"] not in on_sale_ids:
            continue
        # poolList entries are dicts with a poolCode ("HAD", "HHAD", ...);
        # not-on-sale matches carry [''] (filtered out as empty).
        offered = set()
        for p in (m.get("poolList") or []):
            code = p.get("poolCode") if isinstance(p, dict) else p
            if code:
                offered.add(code)
        for pool, eid in PLAY_ENDPOINTS.items():
            present = m["matchId"] in calcs[eid]
            if pool in offered:
                assert present, (m["matchId"], pool, "offered but missing from", eid)
            else:
                assert not present, (m["matchId"], pool, "not offered but present in", eid)
    print(f"list {total} matches; on sale {len(on_sale_ids)}; "
          f"per-play poolList/calc agreement OK for all on-sale matches")

    for mid in sorted(calcs["calc_had"]):
        lo = {o["poolCode"]: o for o in by_id[mid]["oddsList"]}
        ch = calcs["calc_had"][mid]["had"]
        assert lo["HAD"]["h"] == ch["h"] and lo["HAD"]["d"] == ch["d"] and lo["HAD"]["a"] == ch["a"], mid
    for mid in sorted(calcs["calc_hhad"]):
        lo = {o["poolCode"]: o for o in by_id[mid]["oddsList"]}
        assert float(lo["HHAD"]["goalLine"]) == float(calcs["calc_hhad"][mid]["hhad"]["goalLine"]), mid
    print("list HAD/HHAD odds agree with calc_had/calc_hhad for all matches that have them")

    # ---- 3. Elo (theopenmodel elo-ratings.csv only, frozen SHA) ---------
    elo_raw = open(args.elo_csv, "rb").read()
    assert sha256(elo_raw) == ELO_SHA256, "elo-ratings.csv SHA mismatch (file changed?)"
    ELO_LEAGUE_CODE = {"premier-league": "ENG1", "la-liga": "ESP1",
                       "serie-a": "ITA1", "bundesliga": "GER1", "ligue-1": "FRA1"}
    elo = {}
    elo_league = {}
    with open(args.elo_csv, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            elo[row["club"]] = float(row["elo"])
            assert row["league"] in ELO_LEAGUE_CODE, row["league"]
            elo_league[row["club"]] = ELO_LEAGUE_CODE[row["league"]]
    assert len(elo) == 96, len(elo)
    print(f"Elo source: elo-ratings.csv SHA {ELO_SHA256[:12]}..., {len(elo)} teams, "
          f"5 leagues (ClubElo base + base's own Elo step, results through 2026-11-29)")

    # ---- 3b. supplementary Elo (Stage 1, ClubElo snapshot 2026-08-31) ---
    # Only clubs NOT in the 96-team Elo; an existing rating is never
    # overridden. SHA-verified, fail-closed. # The supplement's 68 mapped clubs
    # (SUPPLEMENT_TEAM_MAP) now HAVE registry team_ids (T122-T129; West Ham
    # reuses T047) and league codes (registry + parser extended 2026-12-03),
    # so they are merged into the working Elo and CAN be covered. The
    # remaining 431 supplement clubs have no registry id and stay uncovered.
    supp_raw = open(args.supplement_json, "rb").read()
    assert sha256(supp_raw) == SUPPLEMENT_SHA256, \
        "elo_supplement_clubelo_20260831.json SHA mismatch (file changed?)"
    supp_doc = json.loads(supp_raw.decode("utf-8"))
    elo_supplement = supp_doc["ratings"]
    assert supp_doc["snapshot_date"] == SUPPLEMENT_SNAPSHOT_DATE
    assert supp_doc["teams"] == len(elo_supplement) == 498, len(elo_supplement)
    assert not (set(elo_supplement) & set(elo)), \
        "supplement overlaps the 96-team Elo (an existing rating would be overridden)"
    SUPP_MAPPED = set(SUPPLEMENT_TEAM_MAP.values())
    assert len(SUPP_MAPPED) == 68, len(SUPP_MAPPED)
    assert SUPP_MAPPED <= set(elo_supplement), \
        "a mapped supplement club is missing from the supplement file"
    assert set(SUPPLEMENT_LEAGUE) == SUPP_MAPPED, \
        "SUPPLEMENT_LEAGUE keys do not match the mapped supplement clubs"
    elo.update({c: elo_supplement[c] for c in SUPP_MAPPED})
    for c, code in SUPPLEMENT_LEAGUE.items():
        elo_league[c] = code
    print(f"Elo supplement: {len(elo_supplement)} teams from the ClubElo snapshot "
          f"{SUPPLEMENT_SNAPSHOT_DATE} (SHA {SUPPLEMENT_SHA256[:12]}...); "
          "existing 96-team ratings never overridden; "
          f"working Elo now {len(elo)} teams (96 + 68 mapped supplement), "
          f"{len(set(elo_league.values()))} league codes")

    # ---- 4. coverage ------------------------------------------------------
    # Already-predicted skip: a match already predicted in the live base
    # batch OR in any earlier frozen batch (status.json matches, by home/
    # away team + Beijing kickoff date) is never re-predicted — frozen
    # predictions are not re-issued, and re-predicting would settle the
    # same match twice. The live base only holds the most recent batch, so
    # a second run on the same day would otherwise re-predict matches from
    # earlier batches (found 2026-12-03: Spurs-Fulham, predicted in
    # pred-2026-12-02, absent from the live 1-match pred-2026-12-03 base).
    # The skip set is therefore the union of BASE/status.json (required,
    # fail-closed if missing; the v9 dry-run base has 0 matches) and every
    # archived frozen batch status.json under daily-refresh/archive/
    # <batch_id>/status.json (missing/empty archive dir = 0 archived
    # matches; an archived file that fails to parse aborts the run).
    base_status_raw, base_status = load_json(os.path.join(BASE, "status.json"))
    already_keys = set()
    for fx in base_status.get("matches", []):
        already_keys.add((fx["teams"]["home"]["name"],
                          fx["teams"]["away"]["name"],
                          fx["kickoff_time"][:10]))
    n_live = len(already_keys)
    n_archived = 0
    archive_dir = os.path.join(HERE, "archive")
    if os.path.isdir(archive_dir):
        for batch_id in sorted(os.listdir(archive_dir)):
            # The current batch's own archived file is EXCLUDED: this run
            # (re-)generates that batch, so its previous version's matches
            # are not "already predicted by another batch" (found 2026-12-03:
            # the 16:00 run archived pred-2026-12-03 with 7 Friday matches;
            # the merge re-run of the same batch_id then skipped all 7 and
            # produced only the carried Juventus). The newest generated
            # status.json for the current batch is the frozen record only
            # AFTER this run succeeds (the driver overwrites the archive).
            if batch_id == BATCH_ID:
                print(f"skip set: excluding this batch's own archive ({batch_id})")
                continue
            arch_path = os.path.join(archive_dir, batch_id, "status.json")
            if not os.path.isfile(arch_path):
                continue
            _, arch_status = load_json(arch_path)
            for fx in arch_status.get("matches", []):
                already_keys.add((fx["teams"]["home"]["name"],
                                  fx["teams"]["away"]["name"],
                                  fx["kickoff_time"][:10]))
                n_archived += 1
    print(f"skip set: {len(already_keys)} predicted matches "
          f"({n_live} live base + {n_archived} archived)")

    # Phase 2 narrative preparation (round 13): previous-batch frozen
    # odds per match_id, for the odds_change "上一版" check (decision 4).
    # Lookup order: live base fixtures first, then archived batches
    # (excluding this batch's own archive — same exclusion as the skip
    # set). A match with no entry has no previous frozen record.
    prev_odds_map = {}
    for fx in base_status.get("matches", []):
        odds = fx.get("official", {}).get("official_odds")
        if odds is not None:
            prev_odds_map[fx["match_id"]] = dict(odds)
    if os.path.isdir(archive_dir):
        for batch_id in sorted(os.listdir(archive_dir)):
            if batch_id == BATCH_ID:
                continue
            arch_path = os.path.join(archive_dir, batch_id, "status.json")
            if not os.path.isfile(arch_path):
                continue
            _, arch_status = load_json(arch_path)
            for fx in arch_status.get("matches", []):
                if fx["match_id"] in prev_odds_map:
                    continue
                odds = fx.get("official", {}).get("official_odds")
                if odds is not None:
                    prev_odds_map[fx["match_id"]] = dict(odds)

    # Cup matches are covered when both teams are in Elo (user decision
    # 2026-12-03: every on-sale match is predicted). The league no longer
    # gates coverage; a match is covered iff on sale AND has had + hhad
    # odds AND both teams are in the registry AND it was not already
    # predicted. Reasons are collected independently (a match can carry
    # several), so nothing is hidden behind the first failing check.
    # M4 P0 (D1): third category — model-only predictions. A match
    # qualifies iff it is on sale AND both teams are in the registry
    # AND it was not already predicted AND it has NO HAD odds. A
    # match WITH HAD odds but no HHAD does NOT qualify (M1 exists,
    # so it is a full prediction or nothing — never silently
    # downgraded). The only reasons a model-only match may carry are
    # the two odds reasons; any other reason keeps it uncovered.
    covered, model_only, uncovered = [], [], []
    for m in sorted(matches, key=lambda x: x["matchNum"]):
        mid, league_cn = m["matchId"], m["leagueAllName"]
        on_sale = m["sellStatus"] != ""
        has_had = mid in calcs["calc_had"]
        has_hhad = mid in calcs["calc_hhad"]
        teams_known = (m["homeTeamAllName"] in TEAM_MAP
                       and m["awayTeamAllName"] in TEAM_MAP)
        already = (on_sale and (m["homeTeamAllName"], m["awayTeamAllName"],
                                m["matchDate"]) in already_keys)
        reasons = []
        if not on_sale:
            reasons.append("未开售（sellStatus 为空）")
        if already:
            reasons.append("已在上一批预测过")
        if on_sale and not has_had:
            reasons.append("无胜平负赔率")
        if on_sale and not has_hhad:
            reasons.append("无让球赔率")
        if on_sale and not teams_known:
            reasons.append("球队无 Elo/注册映射")
        if not reasons:
            covered.append(m)
        elif (on_sale and teams_known and not already and not has_had
              and set(reasons) <= {"无胜平负赔率", "无让球赔率"}):
            model_only.append(m)
        else:
            uncovered.append({"matchNumStr": m["matchNumStr"], "matchId": mid,
                              "match": f"{m['homeTeamAllName']} vs {m['awayTeamAllName']}",
                              "league": league_cn, "reason": "；".join(reasons)})
    assert len(covered) + len(model_only) + len(uncovered) == total
    print(f"coverage: {len(covered)} covered, {len(model_only)} model-only, "
          f"{len(uncovered)} uncovered")
    for u in uncovered:
        print("  uncovered:", u["matchNumStr"], u["match"], "-", u["reason"])

    # Supplementary-Elo resolution (diagnostics only; does NOT change
    # coverage — a team still needs a TEAM_MAP entry for its registry
    # team_id before it can be covered). Records every team in this batch
    # that resolves via the supplement but is NOT in TEAM_MAP, with the
    # staleness disclosure and why the match still cannot be predicted.
    # The 68 mapped supplement teams are in TEAM_MAP now, so they no longer
    # appear here. Empty when no unmapped team in the batch resolves via
    # the supplement (so a 96-team-only batch is byte-identical to before
    # this change).
    elo_resolution = []
    _seen_res = set()
    for m in sorted(matches, key=lambda x: x["matchNum"]):
        for side, name in (("home", m["homeTeamAllName"]),
                           ("away", m["awayTeamAllName"])):
            if name in TEAM_MAP or name not in SUPPLEMENT_TEAM_MAP:
                continue
            if name in _seen_res:
                continue
            _seen_res.add(name)
            club = SUPPLEMENT_TEAM_MAP[name]
            assert club in elo_supplement, (name, club)
            other = (m["awayTeamAllName"] if side == "home"
                     else m["homeTeamAllName"])
            other_rated = (other in TEAM_MAP
                           or other in SUPPLEMENT_TEAM_MAP)
            elo_resolution.append({
                "team": name,
                "elo_club": club,
                "source": "supplement_clubelo_20260831",
                "rating": elo_supplement[club],
                "snapshot_date": SUPPLEMENT_SNAPSHOT_DATE,
                "match": f"{m['homeTeamAllName']} vs {m['awayTeamAllName']}",
                "sporttery_number": m["matchNumStr"],
                "why_still_uncovered": (
                    "有补充评分，但无注册映射（无 team_id）"
                    "且对手" + ("有评分" if other_rated else "无评分")
                    + "——本场仍无法预测；须先为该队分配注册 id 与联赛码。"),
            })
    elo_resolution_doc = None
    if elo_resolution:
        elo_resolution_doc = {
            "supplement_file": "elo_supplement_clubelo_20260831.json",
            "supplement_sha256": SUPPLEMENT_SHA256,
            "snapshot_date": SUPPLEMENT_SNAPSHOT_DATE,
            "note": SUPPLEMENT_NOTE,
            "scale_check": supp_doc["scale_check"],
            "teams": elo_resolution,
        }
        for r in elo_resolution:
            print(f"  supplement resolution: {r['team']} ({r['elo_club']}) = "
                  f"{r['rating']:.2f} (snapshot {SUPPLEMENT_SNAPSHOT_DATE}); "
                  f"{r['sporttery_number']} {r['match']} still uncovered")

    # counts used by every per-batch string below
    n_total, n_sale = total, len(on_sale_ids)
    n_pred_full = len(covered)
    n_pred_m0 = len(model_only)
    n_pred = n_pred_full + n_pred_m0
    unc_sale = [u for u in uncovered if "未开售" not in u["reason"]]
    unc_nosale = [u for u in uncovered if "未开售" in u["reason"]]
    # UI fix 2026-12-03 (round 4, issue 7): the matches page must list the
    # on-sale matches this batch did NOT predict (number, teams, league,
    # reason) instead of silently omitting them. The structured list is
    # emitted into status.json as uncovered_on_sale (the on-sale subset of
    # the uncovered list); the site renders it when present.
    # already_predicted flags matches covered by an earlier batch (their
    # reason is "已在上一批预测过" — they are accounted for, not missing).
    uncovered_on_sale = [{
        "sporttery_number": u["matchNumStr"],
        "match": u["match"],
        "league": u["league"],
        "reason": u["reason"],
        "already_predicted": "已在上一批预测过" in u["reason"],
    } for u in unc_sale]
    n_unc_sale, n_nosale = len(unc_sale), len(unc_nosale)
    nosale_five = sum(1 for u in unc_nosale
                      if u["league"] in FIVE_LEAGUE_NAMES)
    nosale_new = sum(1 for u in unc_nosale
                     if u["league"] in LEAGUE_MAP
                     and u["league"] not in FIVE_LEAGUE_NAMES)
    nosale_other = n_nosale - nosale_five - nosale_new
    # Not-on-sale split for the status detail: when no new-league match is
    # present the text is EXACTLY the old wording (byte-identical for old
    # batches); a new-league match adds its own bucket ("新增联赛").
    if nosale_new == 0:
        nosale_detail = f"（{nosale_five} 场五大联赛、{nosale_other} 场其他联赛）"
    else:
        nosale_detail = (f"（{nosale_five} 场五大联赛、{nosale_new} 场新增联赛、"
                         f"{nosale_other} 场其他联赛）")
    # Neutral "其他赛事" label only when every on-sale uncovered match is
    # outside LEAGUE_MAP; otherwise plain "未覆盖" (never mislabel). A
    # non-LEAGUE_MAP competition is NOT necessarily a cup — it can be
    # another league (e.g. 澳大利亚超级联赛 / 日本职业联赛) — so the old
    # "杯赛"/"cup" wording mislabelled those. "其他赛事" /
    # "other-competition" covers both cups and other leagues.
    # (2026-12-25 follow-up; wording only — coverage is unchanged.)
    other_only = all(u["league"] not in LEAGUE_MAP for u in unc_sale)
    unc_label = "其他赛事" if other_only else ""
    unc_label_en = "other-competition " if other_only else ""
    batch_window = f"{bj_hhmmss(batch_started)}-{bj_hhmmss(batch_finished)}"

    # Predicted-set phrasing (cup-aware, league-aware). When no cup match
    # is predicted AND no new-league match is predicted, the phrases are
    # EXACTLY the old five-league wording, so a league-only batch is
    # unchanged; cup matches get their own wording; a new-league match
    # switches the league part to league-agnostic "联赛" (never call a
    # non-five-league match "五大联赛").
    n_pred_league = sum(1 for m in covered + model_only
                      if m["leagueAllName"] in LEAGUE_MAP)
    n_pred_five = sum(1 for m in covered + model_only
                    if m["leagueAllName"] in FIVE_LEAGUE_NAMES)
    n_pred_new = n_pred_league - n_pred_five
    n_pred_cup = n_pred - n_pred_league

    def pred_phrase_cn():
        if n_pred_new == 0:
            if n_pred_cup == 0:
                base = f"{n_pred} 场五大联赛"
            elif n_pred_league == 0:
                base = f"{n_pred} 场杯赛"
            else:
                base = f"{n_pred} 场（{n_pred_league} 场五大联赛、{n_pred_cup} 场杯赛）"
        elif n_pred_cup == 0:
            base = f"{n_pred} 场联赛"
        else:
            base = f"{n_pred} 场（{n_pred_league} 场联赛、{n_pred_cup} 场杯赛）"
        if n_pred_m0:
            base += f"（其中 {n_pred_m0} 场仅模型概率，无市场赔率）"
        return base

    def pred_phrase_en():
        if n_pred_new == 0:
            if n_pred_cup == 0:
                base = f"{n_pred} five-league on-sale matches"
            elif n_pred_league == 0:
                base = f"{n_pred} cup on-sale match{'es' if n_pred != 1 else ''}"
            else:
                base = f"{n_pred} on-sale matches ({n_pred_league} five-league, {n_pred_cup} cup)"
        elif n_pred_cup == 0:
            base = f"{n_pred} league on-sale matches"
        else:
            base = f"{n_pred} on-sale matches ({n_pred_league} league, {n_pred_cup} cup)"
        if n_pred_m0:
            base += f" (including {n_pred_m0} model-only, no market odds)"
        return base

    # Short form for changelog lines: exactly the old "{n} five-league
    # predicted" when no cup match is predicted and no new-league match is
    # predicted, so a league-only batch's changelog is unchanged.
    def pred_phrase_en_short():
        if n_pred_new == 0:
            if n_pred_cup == 0:
                base = f"{n_pred} five-league predicted"
            elif n_pred_league == 0:
                base = f"{n_pred} cup predicted"
            else:
                base = f"{n_pred} predicted ({n_pred_league} five-league, {n_pred_cup} cup)"
        elif n_pred_cup == 0:
            base = f"{n_pred} league predicted"
        else:
            base = f"{n_pred} predicted ({n_pred_league} league, {n_pred_cup} cup)"
        if n_pred_m0:
            base += f" ({n_pred_m0} model-only)"
        return base

    # ---- 4b. carry-forward candidates -------------------------------------
    # A match predicted in the live base batch whose kickoff (Beijing) is
    # still in the future and which is still on sale in this capture is
    # carried into the new batch VERBATIM (see section 5b). Carry source is
    # the LIVE BASE only, never the archive: a match predicted in an earlier
    # batch (e.g. Spurs-Fulham, pred-2026-12-02) keeps its frozen record in
    # that batch and must not be duplicated into this one. A base fixture
    # is carried iff its kickoff is in the future AND it is still on sale
    # in this capture (same home/away/date key); anything else stays
    # uncovered with its reasons. The carry set is decided here (before the
    # NO_NEW_MATCHES check) so that a run with no NEW predictable matches
    # but pending carried fixtures still generates a batch.
    now_bj = datetime.now(timezone(timedelta(hours=8)))
    on_sale_keys = {(m["homeTeamAllName"], m["awayTeamAllName"], m["matchDate"])
                    for m in matches if m["sellStatus"] != ""}
    carried_from_batch = f"pred-{base_status['date']}"
    carry_fx = []
    carry_skipped = []
    for fx in base_status.get("matches", []):
        key = (fx["teams"]["home"]["name"], fx["teams"]["away"]["name"],
               fx["kickoff_time"][:10])
        assert key in already_keys, ("live base fixture missing from skip set", key)
        ko = datetime.fromisoformat(fx["kickoff_time"])
        if ko > now_bj and key in on_sale_keys:
            carry_fx.append(fx)
        else:
            carry_skipped.append((fx["official"]["sporttery_number"],
                                  fx["teams"]["home"]["name"],
                                  fx["teams"]["away"]["name"],
                                  "kicked off" if ko <= now_bj else "no longer on sale"))
    print(f"carry-forward: {len(carry_fx)} base fixture(s) to carry "
          f"from {carried_from_batch} "
          f"({len(carry_skipped)} base fixture(s) not carried)")
    for s in carry_skipped:
        print(f"  not carried: {s[0]} {s[1]} vs {s[2]} ({s[3]})")

    # No new predictable matches: report, stage nothing, exit 3 (the driver
    # turns this into NO_NEW_MATCHES; it is NOT a failure). A run with no
    # new matches BUT carried fixtures still generates (carried only).
    if not covered and not model_only and not carry_fx:
        result = {
            "result": "NO_NEW_MATCHES",
            "batch_id": BATCH_ID,
            "capture_id": CAPTURE_ID,
            "beijing_date": BEIJING_DATE,
            "batch_started_at_utc": batch_started,
            "batch_finished_at_utc": batch_finished,
            "official_list_last_update_time": list_update,
            "coverage": {"list_total": n_total, "on_sale": n_sale,
                         "predicted": 0, "uncovered": uncovered},
            "reason": ("no new predictable matches: every on-sale match is "
                       "already predicted, uncovered, or not on sale"),
        }
        if elo_resolution_doc is not None:
            result["elo_resolution"] = elo_resolution_doc
        with open(os.path.join(OUT, "no_new_matches.json"), "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2, ensure_ascii=False, sort_keys=True)
            f.write("\n")
        print("NO_NEW_MATCHES: no new predictable matches; "
              "no staging files written (see no_new_matches.json)")
        return 3

    # ---- 5. run V1 on the covered matches --------------------------------
    fixtures, supplement = [], []
    used_supplement = []  # ClubElo names whose supplement rating a fixture used
    lam_h_list, lam_a_list = [], []
    # M4 P0: model-only matches are generated by the same V1 path;
    # only the market-dependent part is skipped (odds / M1 / M2 / M3
    # / p_cal are null). The frozen fixture still carries M0, score
    # top1/top3, total-goals, half-full, three-band and model_inputs.
    model_only_ids = {m["matchId"] for m in model_only}
    for m in covered + model_only:
        mid = m["matchId"]
        # Cup matches (user decision 2026-12-03: every on-sale match is
        # predicted): league.id / match_id use the home team's league code
        # (the site parser accepts the registered codes; a league not in
        # LEAGUE_MAP is a cup/other competition), league.name is the
        # competition name so the page shows it is a cup match. Elo is
        # league-based; cup context may differ (noted in the supplement).
        is_cup = m["leagueAllName"] not in LEAGUE_MAP
        if is_cup:
            code = elo_league[TEAM_MAP[m["homeTeamAllName"]][1]]
            league_name = m["leagueAllName"]
        else:
            code, league_name = LEAGUE_MAP[m["leagueAllName"]]
        h_id, h_elo_name = TEAM_MAP[m["homeTeamAllName"]]
        a_id, a_elo_name = TEAM_MAP[m["awayTeamAllName"]]
        elo_h, elo_a = elo[h_elo_name], elo[a_elo_name]
        # Supplementary-Elo disclosure (mandatory): a fixture using a
        # supplement rating names the supplement + snapshot date + staleness
        # in its elo_source. The elo_supplement_used flag appears ONLY on
        # such fixtures, so a 96-team-only batch is unchanged.
        supp_sides = [s for s, n in (("主队", h_elo_name), ("客队", a_elo_name))
                      if n in SUPP_MAPPED]
        if supp_sides:
            elo_source_fx = (ELO_SOURCE_96 + "; ClubElo snapshot 2026-08-31 supplement for "
                             + "、".join(supp_sides)
                             + "（评分截至 2026-08-31，约 3 个月未更新，仅供参考）")
            used_supplement.extend(n for n in (h_elo_name, a_elo_name)
                                   if n in SUPP_MAPPED)
        else:
            elo_source_fx = ELO_SOURCE_96
        lh, la = V1.lambdas(elo_h, elo_a)
        lam_h_list.append(lh)
        lam_a_list.append(la)
        matrix = V1.dixon_coles_matrix(lh, la)
        plays = V1.derive_plays(matrix)
        m0 = {"home": plays["p_home"], "draw": plays["p_draw"], "away": plays["p_away"]}
        is_m0only = mid in model_only_ids
        if is_m0only:
            # No HAD odds exist for this match (verified: not in
            # calc_had AND not in the list poolList). All market
            # tracks are null — never fabricated, never derived
            # from the handicap line.
            assert mid not in calcs["calc_had"], (mid, "M0-only but HAD present")
            odds, m1, m2, m3 = None, None, None, None
        else:
            had = calcs["calc_had"][mid]["had"]
            odds = {"home": float(had["h"]), "draw": float(had["d"]), "away": float(had["a"])}
            inv = {k: 1.0 / v for k, v in odds.items()}
            tot = sum(inv.values())
            m1 = {k: v / tot for k, v in inv.items()}
            m2 = {k: 0.5 * m0[k] + 0.5 * m1[k] for k in m0}
            m3 = {k: 0.22 * m0[k] + 0.78 * m1[k] for k in m0}
        for name, tr in (("M0", m0), ("M1", m1), ("M2", m2), ("M3", m3)):
            if tr is None:
                continue
            s = sum(tr.values())
            assert abs(s - 1.0) < 1e-9, (mid, name, s)
        top31 = V1.top_classes_31(matrix, k=3)
        score_top1 = {"score": top31[0][0], "p": top31[0][1]}
        score_top3 = [{"score": s, "p": p} for s, p in top31]
        tg8 = V1.total_goals_probs_8(matrix)
        tg_band, tg_p = max(tg8.items(), key=lambda kv: kv[1])
        hf9 = V1.half_full_probs(matrix, ALPHA_H, ALPHA_A)
        assert abs(sum(hf9.values()) - 1.0) < 1e-9
        hf_key, hf_p = max(hf9.items(), key=lambda kv: kv[1])
        hf_label = HF_LABEL[hf_key[0]] + HF_LABEL[hf_key[1]]
        # The handicap line is frozen when offered (Bayern HAS an
        # HHAD line); null when the match offers no HHAD either.
        # M0-only never blocks on the handicap line.
        goal_line = (calcs["calc_hhad"][mid]["hhad"]["goalLine"]
                     if mid in calcs["calc_hhad"] else None)
        if goal_line is not None:
            assert goal_line != "", mid
        t = m["matchTime"]
        if len(t.split(":")) == 2:
            t += ":00"
        ko = f"{m['matchDate']}T{t}+08:00"
        datetime.fromisoformat(ko)
        match_id = f"{code}:{args.season}:{h_id}:{a_id}"
        fixtures.append({
            "match_id": match_id,
            "league": {"id": code, "name": league_name},
            "teams": {"home": {"team_id": h_id, "name": m["homeTeamAllName"]},
                      "away": {"team_id": a_id, "name": m["awayTeamAllName"]}},
            "kickoff_time": ko,
            "on_sale": True,
            "official": {
                "sporttery_number": m["matchNumStr"],
                "official_odds": odds,
                "official_handicap_line": goal_line,
                "sale_cutoff": None,
            },
            "probabilities": {
                "wdl": {"pure_model": m0, "market_implied": m1,
                        "fusion_50_50": m2, "fusion_22_78": m3},
                "score_top1": score_top1,
                "score_top3": score_top3,
                "total_goals_top": {"band": tg_band, "p": tg_p},
                "total_goals_three_band": dict(plays["bands"]),
                "half_full_top": {"half_full": hf_label, "p": hf_p},
            },
            # Amendment 1a/1b: frozen copies of the supplement's model
            # inputs (verbatim; see the fail-closed checks below).
            "model_inputs": {"elo_home": elo_h, "elo_away": elo_a,
                             "lambda_home": lh, "lambda_away": la,
                             "elo_source": elo_source_fx},
            "availability_status": None,
        })
        if is_cup:
            fixtures[-1]["cup"] = True
        if is_m0only:
            # D1: no p_cal for a model-only match (p_cal needs the
            # market track). The p_cal track does not count this
            # match in settlement. p_cal_direction is left null —
            # it is a p_cal concept, never the M0 argmax in disguise.
            pcal_raw, pcal_capped = None, None
            direction = None
        else:
            pcal_raw, pcal_capped = {}, {}
            for k in m0:
                v = sigmoid(0.35 * logit(m0[k]) + 0.65 * logit(m1[k]))
                pcal_raw[k] = v
                pcal_capped[k] = min(v, m1[k] + 0.12, 0.68)
            direction = max(m0, key=m0.get)
        supplement.append({
            "match_id": match_id, "sporttery_number": m["matchNumStr"],
            "match": f"{m['homeTeamAllName']} vs {m['awayTeamAllName']}",
            "kickoff_beijing": ko, "elo_home": elo_h, "elo_away": elo_a,
            "elo_source": elo_source_fx,
            "lambda_home": lh, "lambda_away": la,
            "official_odds_had": odds, "official_handicap_line": goal_line,
            "M0_pure_model": m0, "M1_market_implied": m1,
            "M2_fusion_50_50": m2, "M3_fusion_22_78": m3,
            "p_cal_logit_35_65_capped": pcal_capped,
            "p_cal_logit_35_65_uncapped": pcal_raw,
            "p_cal_direction": direction,
            "p_cal_direction_p": (pcal_capped[direction] if pcal_capped is not None else None),
            "score_top1": score_top1, "score_top3": score_top3,
            "total_goals_top": {"band": tg_band, "p": tg_p},
            "half_full_top": {"half_full": hf_label, "p": hf_p},
            "three_band": {"band": plays["band"], "p": plays["p_band"],
                           "bands": plays["bands"]},
        })
        if is_m0only:
            supplement[-1]["model_only"] = True
            supplement[-1]["model_only_note"] = (
                "仅模型概率（无市场赔率，无法校准）。无胜平负赔率："
                "M1/M2/M3/p_cal 均不适用；本场不计入 p_cal 轨道与市场轨道结算。")
            assert fixtures[-1]["official"]["official_odds"] is None, (match_id, "M0-only odds not null")
            assert fixtures[-1]["probabilities"]["wdl"]["market_implied"] is None, (match_id, "M0-only M1 not null")
            assert fixtures[-1]["probabilities"]["wdl"]["fusion_50_50"] is None, (match_id, "M0-only M2 not null")
            assert fixtures[-1]["probabilities"]["wdl"]["fusion_22_78"] is None, (match_id, "M0-only M3 not null")
            assert supplement[-1]["M1_market_implied"] is None, (match_id, "supp M1 not null")
            assert supplement[-1]["M2_fusion_50_50"] is None, (match_id, "supp M2 not null")
            assert supplement[-1]["M3_fusion_22_78"] is None, (match_id, "supp M3 not null")
            assert supplement[-1]["p_cal_logit_35_65_capped"] is None, (match_id, "supp p_cal capped not null")
            assert supplement[-1]["p_cal_logit_35_65_uncapped"] is None, (match_id, "supp p_cal raw not null")
            assert supplement[-1]["p_cal_direction"] is None, (match_id, "supp p_cal direction not null")
            assert supplement[-1]["p_cal_direction_p"] is None, (match_id, "supp p_cal direction_p not null")
        # Amendment 1a/1b fail-closed checks: the frozen copies above must
        # be complete, sum to 1, agree with the frozen exact-count mode,
        # and equal the supplement entry field for field. Any failure aborts
        # the batch before anything is written.
        tb_fx = fixtures[-1]["probabilities"]["total_goals_three_band"]
        assert set(tb_fx) == {"0-1", "2-3", "4+"} and all(
            isinstance(v, (int, float)) and math.isfinite(v)
            for v in tb_fx.values()
        ), (match_id, "three_band incomplete", tb_fx)
        assert abs(sum(tb_fx.values()) - 1.0) <= 0.001, \
            (match_id, "three_band sum", sum(tb_fx.values()))
        # GPT condition 3: ONLY on an exact tie for the max band, the
        # mode's band must be IN the set of max bands — not just equal to
        # the first max the program happens to pick. With no tie there is
        # no assertion: the 4+ band aggregates 4/5/6/7+ goals, so P(4+)
        # can exceed P(2-3) while the exact-count mode is still 3 goals
        # (band 2-3); the band is defined by the exact-count mode.
        tb_max = max(tb_fx.values())
        tb_max_bands = {k for k, v in tb_fx.items() if v == tb_max}
        tg_band_map = {"0": "0-1", "1": "0-1", "2": "2-3", "3": "2-3",
                       "4": "4+", "5": "4+", "6": "4+", "7+": "4+"}
        assert len(tb_max_bands) == 1 or tg_band_map[tg_band] in tb_max_bands, \
            (match_id, "three_band mode band not among max bands",
             tg_band_map[tg_band], sorted(tb_max_bands))
        mi_fx = fixtures[-1]["model_inputs"]
        for k in ("elo_home", "elo_away"):
            assert isinstance(mi_fx[k], (int, float)) \
                and math.isfinite(mi_fx[k]), \
                (match_id, f"model_inputs {k} not finite", mi_fx)
        for k in ("lambda_home", "lambda_away"):
            assert isinstance(mi_fx[k], (int, float)) \
                and math.isfinite(mi_fx[k]) and mi_fx[k] > 0, \
                (match_id, f"model_inputs {k} not finite positive", mi_fx)
        assert isinstance(mi_fx["elo_source"], str) \
            and mi_fx["elo_source"] != "", \
            (match_id, "model_inputs elo_source empty")
        assert mi_fx["elo_source"] == supplement[-1]["elo_source"], \
            (match_id, "model_inputs elo_source != supplement")
        assert tb_fx == supplement[-1]["three_band"]["bands"], \
            (match_id, "three_band frozen != supplement")
        if supp_sides:
            supplement[-1]["elo_supplement_used"] = True
        if is_cup:
            supplement[-1]["cup"] = True
            supplement[-1]["cup_note"] = (
                f"杯赛（{m['leagueAllName']}）。Elo 为联赛口径（基于联赛赛果计算），"
                "杯赛背景（轮换、战意）可能有差异；市场赔率已反映杯赛背景，"
                "校准概率仍按 0.35/0.65 融合。")
        print(f"  {m['matchNumStr']} {m['homeTeamAllName']} vs {m['awayTeamAllName']}" 
              f"{' (M0-only)' if is_m0only else ''}: "
              f"Elo {elo_h}/{elo_a} lam {lh:.3f}/{la:.3f} "
              f"M0 {m0['home']:.3f}/{m0['draw']:.3f}/{m0['away']:.3f} "
              f"top1 {score_top1['score']} {score_top1['p']:.3f} "
              f"TG {tg_band} {tg_p:.3f} HF {hf_label} {hf_p:.3f}")
    if lam_h_list:
        print(f"lambda means: home {statistics.mean(lam_h_list):.3f} "
              f"(backtest 1.71), away {statistics.mean(lam_a_list):.3f} (backtest 1.00)")
    assert len({f["match_id"] for f in fixtures}) == n_pred
    assert len({f["official"]["sporttery_number"] for f in fixtures}) == n_pred
    print(f"identity 1:1 verified ({n_pred} internal match_ids <-> "
          f"{n_pred} official numbers <-> {n_pred} official matchIds)")

    # ---- 5b. carry-forward: append the carried fixtures verbatim --------
    # The frozen fixture dict (status.json match entry) is deep-copied:
    # every frozen number (M0/M1/M2/M3, score top1/top3, total goals,
    # half-full, official odds/handicap, kickoff) is reused as-is, never
    # recomputed. The supplement entry (p_cal, Elo, lambda, three-band) is
    # re-derived from the frozen fixture + frozen Elo and VERIFIED against
    # the fixture: recomputing the V1 matrix from the carried teams' Elo
    # must reproduce the frozen M0/score/total-goals/half-full (1e-9), and
    # the previous supplement entry, when present at
    # daily-refresh/out/<base date>/prediction_supplement.json, must match
    # the derived entry field for field. Any mismatch aborts (fail-closed).
    carried = []  # (fixture dict, supplement entry) pairs
    backfilled = []  # carried match_ids whose 1a/1b blocks were backfilled
    carried_fixtures_doc = []
    carry_note = None
    if carry_fx:
        # Amendment 1a/1b (GPT condition 5): the previous batch's
        # supplement is the cross-check source for carried fixtures. One
        # batch date can have more than one supplement (morning run
        # out/<date>/ + second run out/<date>-2/); merge all of them for
        # the base batch id, so a carried match is never "missing" just
        # because it was predicted in the second run. Duplicates across
        # runs must agree field-for-field (same comparison as the carry
        # cross-check). A carried match with no record in ANY of them
        # aborts the batch — fail-closed.
        prev_by_id = {}
        prev_sources = []
        for prev_path in sorted(glob.glob(os.path.join(
                HERE, "out", base_status["date"] + "*",
                "prediction_supplement.json"))):
            _, prev_supp = load_json(prev_path)
            if prev_supp.get("batch_id") != "pred-" + base_status["date"]:
                continue
            prev_sources.append(prev_path)
            for e in prev_supp["fixtures"]:
                if e["match_id"] in prev_by_id:
                    # Compare without the carried_from_batch marker (it
                    # differs legitimately between runs: the morning entry
                    # is a fresh prediction, the -2 entry is a carry).
                    a = {k: v for k, v in e.items()
                         if k != "carried_from_batch"}
                    b = {k: v for k, v in prev_by_id[e["match_id"]].items()
                         if k != "carried_from_batch"}
                    assert_supplement_equal(a, b, e["match_id"])
                prev_by_id[e["match_id"]] = e
        assert prev_sources, \
            ("no previous supplement found for carry cross-check",
             base_status["date"])
        print(f"carry cross-check source: {', '.join(prev_sources)} "
              f"({len(prev_by_id)} fixture(s))")
        for fx in carry_fx:
            mid = fx["match_id"]
            assert mid not in {f["match_id"] for f in fixtures}, \
                (mid, "carried fixture also newly predicted")
            h_name = fx["teams"]["home"]["name"]
            a_name = fx["teams"]["away"]["name"]
            h_id, h_elo_name = TEAM_MAP[h_name]
            a_id, a_elo_name = TEAM_MAP[a_name]
            assert fx["teams"]["home"]["team_id"] == h_id, (mid, "home team_id")
            assert fx["teams"]["away"]["team_id"] == a_id, (mid, "away team_id")
            elo_h_c, elo_a_c = elo[h_elo_name], elo[a_elo_name]
            lh_c, la_c = V1.lambdas(elo_h_c, elo_a_c)
            # Verify the recomputed V1 matrix reproduces the frozen fixture.
            matrix_c = V1.dixon_coles_matrix(lh_c, la_c)
            plays_c = V1.derive_plays(matrix_c)
            wdl_fx = fx["probabilities"]["wdl"]
            # M4 P0: a carried model-only fixture has null market
            # tracks; verify M0 only and assert the nulls (a market
            # track appearing on a carried M0-only fixture is a
            # data error, not a silent upgrade).
            is_carried_m0only = wdl_fx["market_implied"] is None
            if is_carried_m0only:
                assert wdl_fx["fusion_50_50"] is None, (mid, "carried M0-only M2 not null")
                assert wdl_fx["fusion_22_78"] is None, (mid, "carried M0-only M3 not null")
            for k in ("home", "draw", "away"):
                assert abs(plays_c[f"p_{k}"] - wdl_fx["pure_model"][k]) < 1e-9, \
                    (mid, "M0", k)
                if not is_carried_m0only:
                    assert abs(0.5 * wdl_fx["pure_model"][k]
                               + 0.5 * wdl_fx["market_implied"][k]
                               - wdl_fx["fusion_50_50"][k]) < 1e-12, (mid, "M2", k)
                    assert abs(0.22 * wdl_fx["pure_model"][k]
                               + 0.78 * wdl_fx["market_implied"][k]
                               - wdl_fx["fusion_22_78"][k]) < 1e-12, (mid, "M3", k)
            top31_c = V1.top_classes_31(matrix_c, k=3)
            assert top31_c[0][0] == fx["probabilities"]["score_top1"]["score"], \
                (mid, "top1 score")
            assert abs(top31_c[0][1] - fx["probabilities"]["score_top1"]["p"]) < 1e-9, \
                (mid, "top1 p")
            for (s_c, p_c), s_fx in zip(top31_c, fx["probabilities"]["score_top3"]):
                assert s_c == s_fx["score"] and abs(p_c - s_fx["p"]) < 1e-9, \
                    (mid, "top3")
            tg8_c = V1.total_goals_probs_8(matrix_c)
            tg_band_c, tg_p_c = max(tg8_c.items(), key=lambda kv: kv[1])
            assert tg_band_c == fx["probabilities"]["total_goals_top"]["band"], \
                (mid, "TG band")
            assert abs(tg_p_c - fx["probabilities"]["total_goals_top"]["p"]) < 1e-9, \
                (mid, "TG p")
            hf9_c = V1.half_full_probs(matrix_c, ALPHA_H, ALPHA_A)
            hf_key_c, hf_p_c = max(hf9_c.items(), key=lambda kv: kv[1])
            hf_label_c = HF_LABEL[hf_key_c[0]] + HF_LABEL[hf_key_c[1]]
            assert hf_label_c == fx["probabilities"]["half_full_top"]["half_full"], \
                (mid, "HF label")
            assert abs(hf_p_c - fx["probabilities"]["half_full_top"]["p"]) < 1e-9, \
                (mid, "HF p")
            # Derive the supplement entry from the frozen fixture + frozen Elo.
            # M4 P0: a carried model-only fixture has no p_cal.
            if is_carried_m0only:
                pcal_raw_c, pcal_capped_c = None, None
                direction_c = None
            else:
                pcal_raw_c, pcal_capped_c = {}, {}
                for k in ("home", "draw", "away"):
                    v = sigmoid(0.35 * logit(wdl_fx["pure_model"][k])
                                + 0.65 * logit(wdl_fx["market_implied"][k]))
                    pcal_raw_c[k] = v
                    pcal_capped_c[k] = min(v, wdl_fx["market_implied"][k] + 0.12, 0.68)
                direction_c = max(wdl_fx["pure_model"], key=wdl_fx["pure_model"].get)
            supp_sides_c = [s for s, n in (("主队", h_elo_name), ("客队", a_elo_name))
                            if n in SUPP_MAPPED]
            if supp_sides_c:
                elo_source_c = (ELO_SOURCE_96 + "; ClubElo snapshot 2026-08-31 supplement for "
                                + "、".join(supp_sides_c)
                                + "（评分截至 2026-08-31，约 3 个月未更新，仅供参考）")
                used_supplement.extend(n for n in (h_elo_name, a_elo_name)
                                       if n in SUPP_MAPPED)
            else:
                elo_source_c = ELO_SOURCE_96
            entry_c = {
                "match_id": mid,
                "sporttery_number": fx["official"]["sporttery_number"],
                "match": f"{h_name} vs {a_name}",
                "kickoff_beijing": fx["kickoff_time"],
                "elo_home": elo_h_c, "elo_away": elo_a_c,
                "elo_source": elo_source_c,
                "lambda_home": lh_c, "lambda_away": la_c,
                "official_odds_had": (dict(fx["official"]["official_odds"])
                                    if fx["official"]["official_odds"] is not None else None),
                "official_handicap_line": fx["official"]["official_handicap_line"],
                "M0_pure_model": dict(wdl_fx["pure_model"]),
                "M1_market_implied": (dict(wdl_fx["market_implied"])
                                    if wdl_fx["market_implied"] is not None else None),
                "M2_fusion_50_50": (dict(wdl_fx["fusion_50_50"])
                                  if wdl_fx["fusion_50_50"] is not None else None),
                "M3_fusion_22_78": (dict(wdl_fx["fusion_22_78"])
                                  if wdl_fx["fusion_22_78"] is not None else None),
                "p_cal_logit_35_65_capped": pcal_capped_c,
                "p_cal_logit_35_65_uncapped": pcal_raw_c,
                "p_cal_direction": direction_c,
                "p_cal_direction_p": (pcal_capped_c[direction_c] if pcal_capped_c is not None else None),
                "score_top1": dict(fx["probabilities"]["score_top1"]),
                "score_top3": [dict(s) for s in fx["probabilities"]["score_top3"]],
                "total_goals_top": dict(fx["probabilities"]["total_goals_top"]),
                "half_full_top": dict(fx["probabilities"]["half_full_top"]),
                "three_band": {"band": plays_c["band"], "p": plays_c["p_band"],
                               "bands": plays_c["bands"]},
                "carried_from_batch": carried_from_batch,
            }
            if fx.get("cup"):
                entry_c["cup"] = True
                entry_c["cup_note"] = (
                    f"杯赛（{fx['league']['name']}）。Elo 为联赛口径（基于联赛赛果计算），"
                    "杯赛背景（轮换、战意）可能有差异；市场赔率已反映杯赛背景，"
                    "校准概率仍按 0.35/0.65 融合。")
            if supp_sides_c:
                entry_c["elo_supplement_used"] = True
            if is_carried_m0only:
                entry_c["model_only"] = True
                entry_c["model_only_note"] = (
                    "仅模型概率（无市场赔率，无法校准）。无胜平负赔率："
                    "M1/M2/M3/p_cal 均不适用；本场不计入 p_cal 轨道与市场轨道结算。")
            # Cross-check against the previous supplement entry (fail-closed,
            # GPT condition 5: a carried match with no previous-supplement
            # record aborts the batch — the backfill is only "verified"
            # because the re-derived values equal the previous supplement).
            assert mid in prev_by_id, \
                (mid, "carried match has no record in previous supplement")
            assert_supplement_equal(entry_c, prev_by_id[mid], mid)
            print(f"  cross-check vs previous supplement: {mid} identical")
            fx_copy = copy.deepcopy(fx)
            # Amendment 1a/1b: a carried fixture whose base batch predates
            # the amendment (e.g. pred-2026-12-03) has no new blocks. The
            # two blocks are backfilled from the re-derived + verified
            # values above (plays_c / elo / lambda), which equal entry_c
            # and — via the cross-check just done — the previous supplement
            # entry; the backfill is verified, not invented. When the base
            # already carries the blocks, verify equality instead.
            tb_c = dict(plays_c["bands"])
            mi_c = {"elo_home": elo_h_c, "elo_away": elo_a_c,
                    "lambda_home": lh_c, "lambda_away": la_c,
                    "elo_source": elo_source_c}
            backfilled_here = ("total_goals_three_band"
                               not in fx_copy.get("probabilities", {})) or \
                              ("model_inputs" not in fx_copy)
            if backfilled_here:
                backfilled.append(mid)
            if "total_goals_three_band" in fx_copy.get("probabilities", {}):
                assert fx_copy["probabilities"]["total_goals_three_band"] == tb_c, \
                    (mid, "carried three_band != re-derived")
            else:
                fx_copy["probabilities"]["total_goals_three_band"] = tb_c
            if "model_inputs" in fx_copy:
                assert fx_copy["model_inputs"] == mi_c, \
                    (mid, "carried model_inputs != re-derived")
            else:
                fx_copy["model_inputs"] = mi_c
            assert fx_copy["probabilities"]["total_goals_three_band"] == \
                entry_c["three_band"]["bands"], (mid, "carried three_band != entry_c")
            assert fx_copy["model_inputs"]["elo_home"] == entry_c["elo_home"] and \
                fx_copy["model_inputs"]["elo_away"] == entry_c["elo_away"] and \
                fx_copy["model_inputs"]["lambda_home"] == entry_c["lambda_home"] and \
                fx_copy["model_inputs"]["lambda_away"] == entry_c["lambda_away"] and \
                fx_copy["model_inputs"]["elo_source"] == entry_c["elo_source"], \
                (mid, "carried model_inputs != entry_c")
            fixtures.append(fx_copy)
            supplement.append(entry_c)
            carried.append((fx_copy, entry_c))
            carried_fixtures_doc.append({
                "match_id": mid,
                "sporttery_number": fx["official"]["sporttery_number"],
                "match": f"{h_name} vs {a_name}",
                "kickoff_beijing": fx["kickoff_time"],
                "carried_from_batch": carried_from_batch,
            })
            lam_h_list.append(lh_c)
            lam_a_list.append(la_c)
            print(f"  carried: {fx['official']['sporttery_number']} {h_name} vs {a_name} "
                  f"(from {carried_from_batch}, frozen values verbatim"
                  + ("; 1a/1b blocks backfilled from re-derived verified values)"
                     if backfilled_here else ")"))
        # Chronological order (kickoff, then official number): the carried
        # fixtures sort before the new ones when they kick off earlier, and
        # the new fixtures keep their matchNum order (already kickoff order).
        fixtures.sort(key=lambda f: (f["kickoff_time"],
                                     f["official"]["sporttery_number"]))
        supplement.sort(key=lambda e: (e["kickoff_beijing"],
                                       e["sporttery_number"]))
        carry_note = ("Carried forward: "
                      + ", ".join(f"{fx['official']['sporttery_number']} "
                                  f"{fx['teams']['home']['name']} vs "
                                  f"{fx['teams']['away']['name']}"
                                  for fx, _ in carried)
                      + f" from {carried_from_batch} "
                        "(frozen values verbatim, not recomputed"
                      + (f"; 1a/1b blocks backfilled from re-derived verified "
                         f"values for {', '.join(backfilled)}" if backfilled else "")
                      + ").")
        print(f"carry-forward applied: {len(carried)} fixture(s); "
              f"lambda means now home "
              f"{statistics.mean(lam_h_list):.3f} / away "
              f"{statistics.mean(lam_a_list):.3f} (merged batch)")

    # ---- 5c. recompute the batch counts from the MERGED fixture list ----
    # Section 4 counted only the new predictions; carried fixtures are part
    # of this batch's predicted set, and their uncovered entries leave the
    # uncovered list. The phrase closures read these variables at call time
    # (section 6+), so reassigning them here updates every downstream use.
    if carried:
        n_pred = len(fixtures)
        n_pred_cup = sum(1 for f in fixtures if f.get("cup"))
        n_pred_league = n_pred - n_pred_cup
        FIVE_CODES = {LEAGUE_MAP[n][0] for n in FIVE_LEAGUE_NAMES}
        n_pred_five = sum(1 for f in fixtures
                          if not f.get("cup") and f["league"]["id"] in FIVE_CODES)
        n_pred_new = n_pred_league - n_pred_five
        n_pred_m0 = sum(1 for f in fixtures
                        if f["probabilities"]["wdl"]["market_implied"] is None)
        n_pred_full = n_pred - n_pred_m0
        carried_nums = {fx["official"]["sporttery_number"] for fx, _ in carried}
        uncovered = [u for u in uncovered if u["matchNumStr"] not in carried_nums]
        unc_sale = [u for u in uncovered if "未开售" not in u["reason"]]
        unc_nosale = [u for u in uncovered if "未开售" in u["reason"]]
        uncovered_on_sale = [{
            "sporttery_number": u["matchNumStr"],
            "match": u["match"],
            "league": u["league"],
            "reason": u["reason"],
            "already_predicted": "已在上一批预测过" in u["reason"],
        } for u in unc_sale]
        n_unc_sale, n_nosale = len(unc_sale), len(unc_nosale)
        nosale_five = sum(1 for u in unc_nosale if u["league"] in FIVE_LEAGUE_NAMES)
        nosale_new = sum(1 for u in unc_nosale
                         if u["league"] in LEAGUE_MAP
                         and u["league"] not in FIVE_LEAGUE_NAMES)
        nosale_other = n_nosale - nosale_five - nosale_new
        if nosale_new == 0:
            nosale_detail = f"（{nosale_five} 场五大联赛、{nosale_other} 场其他联赛）"
        else:
            nosale_detail = (f"（{nosale_five} 场五大联赛、{nosale_new} 场新增联赛、"
                             f"{nosale_other} 场其他联赛）")
        other_only = all(u["league"] not in LEAGUE_MAP for u in unc_sale)
        unc_label = "其他赛事" if other_only else ""
        unc_label_en = "other-competition " if other_only else ""
        assert len(fixtures) == n_pred
        assert len({f["match_id"] for f in fixtures}) == n_pred
        assert len({f["official"]["sporttery_number"] for f in fixtures}) == n_pred
        print(f"merged batch: {n_pred} predicted "
              f"({n_pred - len(carried)} new + {len(carried)} carried), "
              f"{n_unc_sale} on-sale uncovered")

    # Phase 2 narrative merge (M6 v1.5): merge the researcher's
    # manuscript into the frozen fixtures. Runs only when
    # --narrative-source is passed. A Tier-2 failure aborts the run
    # before any file is written (no partial frozen result, no manifest
    # update).
    narrative_summary = None
    if args.narrative_source:
        import narrative_merge
        try:
            narrative_summary = narrative_merge.merge_narrative_into_fixtures(
                fixtures, args.narrative_source, prev_odds_map)
        except narrative_merge.NarrativeError as e:
            print(f"NARRATIVE MERGE FAILED: {e}", file=sys.stderr)
            return 1
        print(f"narrative merged: {len(narrative_summary['matches_with_narrative'])} "
              f"matches with narrative, "
              f"{len(narrative_summary['omitted'])} omitted "
              f"(source {narrative_summary['source_file']})")

    # ---- 6. write the staging files --------------------------------------
    def load_base(name):
        with open(os.path.join(BASE, name), encoding="utf-8") as f:
            return json.load(f)

    def dump(name, obj):
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            json.dump(obj, f, indent=2, ensure_ascii=False, sort_keys=True)
            f.write("\n")

    # Elo source note for the status detail: exactly ELO_NOTE when no
    # supplement rating was used (byte-identical for old batches); the
    # supplement clause is appended only when a fixture used one.
    if used_supplement:
        elo_note_detail = (ELO_NOTE + "；补充评分（ClubElo 快照 2026-08-31）用于 "
                           + "、".join(sorted(set(used_supplement)))
                           + "，约 3 个月未更新，仅供参考")
    else:
        elo_note_detail = ELO_NOTE

    # M4 P0: counts of matches that actually carry odds / a handicap
    # line (a model-only match carries neither the HAD odds nor, in
    # general, a handicap line — Bayern happens to have one).
    n_with_odds = sum(1 for f in fixtures
                    if f["official"].get("official_odds") is not None)
    n_with_handicap = sum(1 for f in fixtures
                          if f["official"].get("official_handicap_line") is not None)
    status = {
        "date": BEIJING_DATE,
        "detail": (f"来源批次 {CAPTURE_ID}（北京日期 {BEIJING_DATE}；"
                   f"批次抓取 {batch_window} 北京时间；官方清单最后更新 "
                   f"{list_update}）。单日批次数据，未经三日验证，用户自行验证。"
                   f"官方清单共 {n_total} 场：在售 {n_sale} 场（{pred_phrase_cn()}已出 V1 预测，"
                   f"{n_unc_sale} 场{unc_label}未覆盖）；未开售 {n_nosale} 场{nosale_detail}。"
                   "销售截止时间官方体未提供，sale_cutoff 为空。"
                   f"模型 V1（INTERNAL_ELO_V1），Elo 取 {elo_note_detail}。"),
        "fields_checked": ["sporttery_number", "league", "teams", "kickoff_time",
                           "on_sale", "official_odds", "official_handicap_line",
                           "sale_cutoff", "updated_at", "availability_status"],
        "interface": "PLAY_LAYER_INTERFACE_STEP7 v1.0",
        "matches": fixtures,
        "official_fields": {
            "official_handicap_line": f"{n_with_handicap} 场有值（见 matches[].official.official_handicap_line）" + (f"；{n_pred_m0} 场仅模型概率无让球线" if n_pred_m0 and n_with_handicap != n_pred else ""),
            "official_odds": f"{n_with_odds} 场有值（见 matches[].official.official_odds）" + (f"；{n_pred_m0} 场仅模型概率，无胜平负赔率" if n_pred_m0 else ""),
            "on_sale": True,
            "sale_cutoff": None,
            "sporttery_number": f"{n_pred} 场有值（见 matches[].official.sporttery_number）",
        },
        "reason": ("单日批次数据，未经三日验证，用户自行验证。"
                   f"官方清单 {n_total} 场，在售 {n_sale} 场，其中 {pred_phrase_cn()}已出预测"
                   f"（其余 {n_unc_sale} 场{unc_label}暂未覆盖）；另 {n_nosale} 场未开售。"),
        "state": "REAL_PREDICTION",
        "status": "DATA_READY",
        # UI fix 2026-12-03 (round 4, issue 7): on-sale matches this batch
        # did not predict, with reasons (see uncovered_on_sale above).
        "uncovered_on_sale": uncovered_on_sale,
    }

    # "First real" wording applies only when the base is still the v9
    # state (DATA_NOT_READY -> REAL_PREDICTION transition). Later batches
    # refresh an already-REAL_PREDICTION contract.
    def is_first(name, v9_version):
        return load_base(name).get("version") == v9_version

    first_home = is_first("homepage_contract.json", "1.1")
    first_picks = is_first("picks_contract.json", "1.1")
    first_md = is_first("match_detail_contract.json", "1.2")

    home = load_base("homepage_contract.json")
    home["version"] = "1.2"
    home["state"] = "REAL_PREDICTION"
    lu = home["four_questions"]["official_list_usable"]
    lu["answer"] = "可用"
    lu["status"] = "DATA_READY"
    lu["verified_on_sale_matches"] = n_sale
    lu["reason"] = (f"官方清单已接通（v2.6 探针，批次 {CAPTURE_ID}，"
                    f"官方最后更新 {list_update}）；在售 {n_sale} 场，其中 {pred_phrase_cn()}"
                    f"已出预测，{n_unc_sale} 场{unc_label}暂未覆盖。")
    lu["wording_rule"] = (
        f"Write '已核验在售场次为 {n_sale} 场，其中 {pred_phrase_cn()}已出预测，"
        f"{n_unc_sale} 场{unc_label}暂未覆盖；官方清单共 {n_total} 场，另 {n_nosale} 场未开售。'. "
        f"The count is verified ON-SALE matches ({n_sale}), not predicted "
        f"matches ({n_pred}) and not matches played today. Never write the "
        "predicted count as the on-sale count.")
    home["four_questions"]["blockers"]["remaining"] = [
        {"id": "B8b", "note": "模型验证（V1.1 仍是候选）", "status": "未解除"},
        {"id": "RFC_3161", "note": "可信时间戳链路", "status": "未就绪"},
    ]
    home["four_questions"]["blockers"]["lifted_note"] = (
        "B7 多源历史完整性已解除（B7_MULTI_SOURCE_HISTORICAL_COMPLETENESS_PASS）。"
        f"B2 体彩官方在售清单已解除（v2.6 探针 {BEIJING_DATE} 开发验收 A/B/C 通过，"
        f"批次 {CAPTURE_ID}）。"
        "B10 体彩自动化使用权限已确认（用户 2026-12-02 14:21 决定：完整官方响应体"
        "存入私有 COS 属探针授权范围）。")
    if first_home:
        home["changelog"].insert(0, {
            "basis": f"First real prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"official_list_usable is now DATA_READY / 可用 with {n_sale} verified on-sale matches ({pred_phrase_en_short()}, {n_unc_sale} {unc_label_en}matches uncovered); wording rule updated to state the {n_sale}/{n_pred} split.",
                "B2 and B10 lifted from blockers.remaining (see lifted_note for evidence); remaining blockers are B8b and RFC_3161.",
                "Contract state is now REAL_PREDICTION (single-day batch, user-verified, no three-day verification).",
            ],
            "date": BEIJING_DATE,
            "version": "1.2",
        })
    else:
        home["changelog"].insert(0, {
            "basis": f"Prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"Refreshed to batch {BATCH_ID}: {n_sale} verified on-sale matches ({pred_phrase_en_short()}, {n_unc_sale} uncovered), {n_nosale} not on sale; wording rule updated to the new counts.",
                "official_list_usable stays DATA_READY; B2/B10 stay lifted; remaining blockers unchanged (B8b, RFC_3161).",
                "Contract state stays REAL_PREDICTION (single-day batch, user-verified, no three-day verification).",
            ],
            "date": BEIJING_DATE,
            "version": "1.2",
        })

    picks = load_base("picks_contract.json")
    picks["version"] = "1.2"
    picks["state"] = "REAL_PREDICTION"
    cs = picks["current_state"]
    cs["status"] = "DATA_READY"
    cs["verified_on_sale_matches"] = n_sale
    cs["official_list_usable"] = True
    cs["publishable_recommendations"] = 0
    cs["recommendations_open"] = False
    cs["recommendation_status"] = "NOT_OPEN"
    cs["abstention_reason"] = ("正式冻结未完成（GATE_FORMAL_FREEZE：无 RFC 3161 可信时间戳；"
                               "GATE_ADMITTED_MODEL：模型准入流程未完成）。"
                               f"官方清单与赔率已接通，{n_pred} 场预测见在售列表与单场页；推荐仍不开。")
    for b in cs["blockers"]:
        if b["id"] == "B2":
            b["status"] = "已解除"
        elif b["id"] == "B10":
            b["status"] = "已确认"
    gate_status = {"GATE_OFFICIAL_LIST": "MET", "GATE_IDENTITY": "MET",
                   "GATE_OFFICIAL_ODDS": "MET", "GATE_FORMAL_FREEZE": "UNMET",
                   "GATE_ADMITTED_MODEL": "UNMET"}
    for g in picks["hard_gates_for_recommendations"]:
        g["status"] = gate_status[g["id"]]
    for g in picks["track_admission"]["gates"]:
        g["status"] = gate_status[g["id"]]
    picks["track_admission"]["note"] = (
        "M0 is the only permitted track once ALL five hard gates are met; it is NOT "
        "already admitted. admitted_now is empty because not all five gates are MET "
        "(GATE_FORMAL_FREEZE and GATE_ADMITTED_MODEL remain UNMET).")
    rf_new = {
        "match_id": "No recommendation record (NOT_OPEN).",
        "sporttery_match_id": "Null (no recommendation record; official list connected).",
        "sale_status": f"Null (no recommendation record; official list connected, {n_pred} fixtures ON_SALE).",
        "kickoff_utc": "Null (no recommendation record; kickoff times in status.json fixtures).",
        "official_last_update_time": f"Null (no recommendation record; list lastUpdateTime {list_update}, see status.json detail).",
        "abstention_reason": cs["abstention_reason"],
    }
    for f in picks["record_fields"]:
        if f["field"] in rf_new:
            f["current_state"] = rf_new[f["field"]]
    if first_picks:
        picks["changelog"].insert(0, {
            "basis": f"First real prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"current_state is now DATA_READY with {n_sale} verified on-sale matches; official_list_usable true; recommendations stay NOT_OPEN with 0 publishable.",
                f"GATE_OFFICIAL_LIST / GATE_IDENTITY / GATE_OFFICIAL_ODDS are MET (evidence: v2.6 dev acceptance A/B/C + this batch's 1:1 identity check + complete five-play odds for the {n_pred} predicted matches); GATE_FORMAL_FREEZE (no RFC 3161 timestamp) and GATE_ADMITTED_MODEL remain UNMET, so no recommendation is issued.",
                "B2 lifted (已解除), B10 confirmed (已确认) in the blocker list; B8b and RFC_3161 unchanged.",
                "Contract state is now REAL_PREDICTION (single-day batch, user-verified, no three-day verification).",
            ],
            "date": BEIJING_DATE,
            "version": "1.2",
        })
    else:
        picks["changelog"].insert(0, {
            "basis": f"Prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"Refreshed to batch {BATCH_ID}: current_state stays DATA_READY with {n_sale} verified on-sale matches; recommendations stay NOT_OPEN with 0 publishable.",
                "Hard gates unchanged: GATE_OFFICIAL_LIST / GATE_IDENTITY / GATE_OFFICIAL_ODDS MET; GATE_FORMAL_FREEZE and GATE_ADMITTED_MODEL remain UNMET.",
            ],
            "date": BEIJING_DATE,
            "version": "1.2",
        })

    md = load_base("match_detail_contract.json")
    # Amendment 1a/1b: contract version 1.4 from the first batch generated
    # after GPT approval (pred-2026-12-04). The frozen status.json match
    # entries gain probabilities.total_goals_three_band + model_inputs.
    # Amendment M6 narrative v1.5 (GPT conditional approval 2026-12-03
    # 23:08; order satisfied: v1.4 first batch + v12 rebind sealed):
    # contract version 1.5 from this amendment on. The frozen status.json
    # match entries may carry a `narrative` block (see md["narrative"]
    # below); the base contract in main stays v1.3 until the first v1.5
    # batch is staged. A batch without a manuscript is still v1.5.
    # Amendment v1.6 lifecycle (GPT approval 2026-12-05, v1.9 design
    # draft APPROVED, conversation 6b1376d5; order: v1.9 approved ->
    # generator landing v1.6 (contract definition block + derived
    # file MATCH_LIFECYCLE_V1_1 + state_zh sync) -> v13 rebind):
    # contract version 1.6 from this amendment on. The frozen
    # status.json match_detail contract gains the md["lifecycle"]
    # definition block (see below); lifecycle DATA stays in the
    # derived file, never in the frozen batch (route A). Batches
    # predating v1.6 stay as frozen, no backfill.
    md["version"] = "1.6"
    md["state"] = "REAL_PREDICTION"
    md["five_plays_layout"]["win_draw_lose"]["values_now"] = (
        f"{n_pred} 场有冻结四轨概率（M0/M1/M2/M3 分开）" if not n_pred_m0 else
        f"{n_pred_full} 场四轨 + {n_pred_m0} 场仅 M0（无市场赔率，无法校准）")
    md["five_plays_layout"]["score_31"]["values_now"] = f"{n_pred} 场有冻结 31 类头名/前三"
    md["five_plays_layout"]["total_goals_8"]["values_now"] = f"{n_pred} 场有冻结 8 档最多一档"
    md["five_plays_layout"]["half_full"]["values_now"] = f"{n_pred} 场有冻结 9 类最多一项（研究模型，仅供参考）"
    md["five_plays_layout"]["handicap"]["values_now"] = f"官方让球线 {n_with_handicap} 场有值；让球概率仍无数据（不用胜平负概率代替）"
    # Amendment 1a/1b (GPT condition 1): the v1.4 contract defines the two
    # new frozen fields (type, range, source, display caliber, missing
    # handling). Written by the generator so the first amended batch
    # carries the definitions atomically with the data; the base contract
    # in main stays v1.3 until that batch is staged.
    md["five_plays_layout"]["total_goals_three_band"] = {
        "fields": ["band_0_1", "band_2_3", "band_4_plus"],
        "note": (
            "Three-band total-goals distribution (0-1 / 2-3 / 4+), copied verbatim "
            "from the batch supplement (three_band.bands). A band distribution, NOT "
            "the exact-count mode in total_goals_8: the two are labelled separately "
            "and never merged into one indicator. Each band: finite number in [0,1]; "
            "the three sum to 1 within 0.001. The argmax band — on an exact tie, the "
            "set of max bands — must contain the total_goals_top exact-count mode "
            "(0/1 -> 0-1, 2/3 -> 2-3, 4/5/6/7+ -> 4+). Frozen values keep the "
            "supplement's raw numbers (never rounded to percentages first); "
            "percentages are formatted to one decimal in the UI only. Missing "
            "handling: absent on batches predating v1.4; the generator's fail-closed "
            "checks make a missing field in a v1.4 batch impossible; the site omits "
            "the three-band text when absent."),
        "values_now": f"{n_pred} 场有冻结三档总进球分布（0-1/2-3/4+）",
    }
    md["model_inputs"] = {
        "fields": ["elo_home", "elo_away", "lambda_home", "lambda_away", "elo_source"],
        "note": (
            "V1 model inputs, copied verbatim from the batch supplement (NOT "
            "recomputed, NOT a new prediction): Elo ratings and V1 expected goals "
            "λ. Elo source per match: theopenmodel elo-ratings.csv (ClubElo base + "
            "base Elo step, results through 2026-11-29) for teams in the 96-team "
            "table; teams outside it use the ClubElo 2026-08-31 snapshot supplement "
            "(about 3 months stale, reference only) — the per-match elo_source "
            "string records which source applies. If home and away sources ever "
            "differ, a single elo_source cannot express it and per-side source "
            "fields must be added (no mixed writing). Elo: finite numbers, shown to "
            "one decimal. λ: finite POSITIVE numbers, shown to two decimals; this is "
            "the site V1 λ, never the daily report λ v5. elo_source: non-empty, "
            "verbatim. Missing handling: absent/null on batches predating v1.4; the "
            "generator's fail-closed checks make a missing field in a v1.4 batch "
            "impossible; the site omits the Elo row when absent."),
        "values_now": f"{n_pred} 场有冻结 Elo 与 V1 λ",
    }
    # Amendment M6 narrative v1.5 (GPT conditional approval 2026-12-03
    # 23:08; order satisfied: v1.4 first batch frozen and SHA verified,
    # v12 rebind sealed, then v1.5). The frozen status.json match entries
    # may carry a `narrative` block: the researcher's manuscript merged
    # verbatim by narrative_merge.py, fail-closed. The definition is
    # written here so the first v1.5 batch carries it atomically with the
    # data; pred-2026-12-04 and earlier batches stay v1.4 and are NOT
    # rewritten. Field definitions, limits and rules are the frozen
    # rules of narrative/NARRATIVE_RULES.md; the site parser
    # (nextjs/lib/fixtures.ts parseNarrative) mirrors them.
    n_narr = (len(narrative_summary["matches_with_narrative"])
              if narrative_summary is not None else 0)
    md["narrative"] = {
        "fields": ["source", "five_elements", "outside_voices",
                   "upset_script", "rankings", "odds_change",
                   "amplifiers", "amendments"],
        "note": (
            "Narrative text for a match, from the researcher's daily "
            "manuscript (same source as the daily report's per-match "
            "cards). All text is copied verbatim from the manuscript by "
            "the generator; the generator never rewrites it. Numbers "
            "(probabilities, Elo, expected goals) stay on the conclusion "
            "card (site V1) and are never taken from the narrative. "
            "Length counting: Unicode code points — Python len(text), "
            "JavaScript Array.from(text).length; punctuation, spaces and "
            "newlines count; UTF-8 bytes do not. No truncation, no "
            "silent compression; each segment is checked separately; any "
            "over-limit segment aborts the WHOLE batch (no output files, "
            "no manifest update)."),
        "source": {
            "fields": ["manuscript_id", "manuscript_file", "sha256",
                       "batch_id"],
            "note": (
                "Traceability (GPT condition B): manuscript_id is a "
                "non-empty string (at most 100 code points); "
                "manuscript_file is the researcher manuscript file name "
                "(string or null); sha256 is the SHA-256 of the "
                "manuscript file itself, computed by the generator at "
                "merge time; batch_id is the manuscript's batch (string "
                "or null). The generator verifies the frozen block "
                "equals the manuscript field-for-field."),
        },
        "five_elements": {
            "fields": ["tactics", "squad", "environment", "home_away",
                       "motivation"],
            "limit_code_points": 400,
            "note": (
                "Five independent text segments (tactics / squad / "
                "environment / home_away / motivation), each at most 400 "
                "code points. A missing, null or empty segment is "
                "omitted. Forbidden tier-label phrases ([ABC]档, 禁胆, "
                "结构性冷门风险) are rejected anywhere in these segments."),
        },
        "outside_voices": {
            "fields": ["consensus", "dissent"],
            "limit_code_points": 300,
            "note": (
                "Two text segments (consensus / dissent), each at most "
                "300 code points. Same forbidden phrases as "
                "five_elements; a missing, null or empty segment is "
                "omitted."),
        },
        "upset_script": {
            "limit_code_points": 200,
            "note": (
                "One text segment, at most 200 code points. Upset script "
                "only, no tier label (decision 3): forbidden phrases are "
                "[ABC]档, 禁胆, 结构性冷门风险, 最危险, 条放大器, "
                "干净胆. A missing, null or empty script is omitted."),
        },
        "rankings": {
            "fields": ["home", "away", "note"],
            "note": (
                "Home and away sides, each {league_name, rank, points, "
                "verification_status, verified_via?}; note at most 100 "
                "code points. GPT condition A: rank/points are integers "
                "or null ONLY, never strings; UNVERIFIED requires rank "
                "and points null (the page shows 未核实); VERIFIED "
                "requires integer rank >= 1 and points >= 0. Cup matches "
                "use the team's league ranking and league_name must name "
                "the league, never presented as a cup ranking. Home and "
                "away must both be present when rankings is present."),
        },
        "odds_change": {
            "fields": ["text", "had_prev", "had_now", "prev_batch"],
            "limit_code_points_text": 200,
            "note": (
                "'上一版' is the same match's frozen official odds in the "
                "previous batch (live base first, then archive, excluding "
                "this batch). had_now must equal this batch's frozen "
                "official odds; had_prev must equal the previous-batch "
                "frozen odds (per side, exact). A match with no previous "
                "frozen record must omit odds_change. Unchanged odds: "
                "text is exactly '赔率无变化'. Changed odds: text "
                "contains '→' and both the previous and current odds "
                "(two decimals) for each changed side. text is at most "
                "200 code points."),
        },
        "amplifiers": {
            "fields": ["triggered_count", "items", "summary", "caliber"],
            "note": (
                "Exactly 10 items, ids 1-10, with frozen names (1 "
                "总进球期望低, 2 实力差小, 3 强队 3 天内第二场, 4 强队轮换, "
                "5 动机不对称, 6 风格错配, 7 弱队主场, 8 场地/天气劣化, "
                "9 强队核心缺阵, 10 模型–市场差). Each item: name at most "
                "20 code points, triggered is boolean and must equal "
                "(count > 0); count is 0 or 1, except id 10 which is 0, "
                "1 or 2; triggered_count equals the sum of item counts. "
                "summary is at most 200 code points and must name every "
                "triggered item and contain the triggered count. caliber "
                "is the fixed generator string stating the site caliber "
                "(体彩 market M1 and site V1 expected goals; not the "
                "daily report's European-market caliber). Three items are "
                "cross-checked by the generator against the frozen "
                "fixture (GPT condition B; direction = argmax of "
                "pure-model M0): id 1 counts 1 iff lambda_home + "
                "lambda_away < 2.3; id 2 counts 1 iff |lambda_home - "
                "lambda_away| < 0.4; id 10 counts 0 iff |M0-M1| < 10.0, "
                "1 iff in [10.0, 20.0), 2 iff >= 20.0 (percentage "
                "points, 体彩 market M1). The other 7 items are "
                "researcher-supplied. Any mismatch aborts the whole "
                "batch."),
        },
        "amendments": {
            "note": (
                "Append-only array inside the frozen entry (scheme (a); "
                "no seventh frozen file). Each record: {amendment_id, "
                "amended_at (ISO-8601), reason, source, changes [{path, "
                "before, after}]} with a non-empty changes array — a "
                "record with only a description is rejected. Amendable "
                "paths: five_elements.tactics/squad/environment/"
                "home_away/motivation, outside_voices.consensus/"
                "dissent, upset_script, odds_change.text, "
                "rankings.home/away.rank/points, amplifiers.summary. "
                "League names and amplifier items are NOT amendable. "
                "before must equal the current frozen value exactly; "
                "after passes the same length and forbidden-phrase "
                "checks. Amendment ids are unique; the morning original "
                "is permanently retained (recoverable from the first "
                "record's before values plus the pre-amendment frozen "
                "batch). Every amend is a NEW frozen revision: status "
                "SHA recomputed, manifest updated with "
                "previous_status_sha256 and a revision number, "
                "re-verified and re-bound; the old SHA, content and "
                "version stay traceable. The page shows the current "
                "text; revision history is folded by default and shows "
                "time, reason, field and before/after when expanded; no "
                "history section when there are no records."),
        },
        "missing_handling": (
            "A match with no manuscript entry carries no narrative "
            "block; a missing, null or empty sub-block is omitted. The "
            "page omits the whole narrative section when the block is "
            "absent, and never writes '无数据' for narrative. "
            "Manuscript entries for matches outside the batch are "
            "skipped with a WARNING (listed in the supplement), not a "
            "batch failure."),
        "fail_closed": (
            "Tier-2 failures abort the whole batch: wrong types, "
            "over-limit lengths, forbidden tier-label phrases, rankings "
            "type/consistency violations, amplifier cross-check "
            "mismatches, odds_change number mismatches, duplicate "
            "match_id in the source, invalid source JSON, missing "
            "source file. Non-zero exit, no output files, no manifest "
            "update."),
        "rendering": (
            "Narrative section titled '本场分析', after the risk notes "
            "and before the five-play fold; block order: rankings, "
            "odds_change, five_elements, outside_voices, upset_script, "
            "amplifiers. Full text shown, never summarised. Source line "
            "in small print: analysis text is from the day's manuscript, "
            "same source as the daily report's per-match cards; numbers "
            "are on the conclusion card (site V1). An amended entry "
            "shows '已修订 · <latest amended_at>'."),
        "values_now": (
            f"{n_narr} 场有冻结叙事（研究员源稿）" if n_narr else
            "本批无研究员源稿，未冻结叙事"),
    }
    # Amendment v1.6 lifecycle (GPT approval 2026-12-05, v1.9 design
    # draft APPROVED, conversation 6b1376d5; order: v1.9 approved ->
    # generator landing v1.6 -> derived file MATCH_LIFECYCLE_V1_1 ->
    # v13 rebind). The frozen status.json match_detail contract gains
    # the md["lifecycle"] definition block below (field spec + rules).
    # Lifecycle DATA is never written into the frozen batch (route A):
    # it lives in the derived file nextjs/data/match_lifecycle.json
    # (MATCH_LIFECYCLE_V1_1), joined to the frozen snapshot by match_id.
    # Batches predating v1.6 stay as frozen (no backfill, no rewrite).
    md["lifecycle"] = {
        "fields": ["state", "state_zh", "final_score", "final_wdl",
                   "espn_event_id", "espn_result_file", "settlement",
                   "espn_mapping_gap"],
        "settlement_fields": ["batch_id", "ledger_file", "settled_at_utc",
                              "settlement_run", "m0_direction", "m0_hit",
                              "score_top1_predicted", "score_top1_hit"],
        "field_spec": {
            "state": {"type": "string",
                      "values": ["UNPLAYED", "FINISHED", "SETTLED"],
                      "required": True},
            "state_zh": {"type": "string",
                         "values": ["待赛果确认", "已完赛", "已结算"],
                         "required": True},
            "final_score": {"type": "string or null",
                            "required": "Required when FINISHED / SETTLED; must be null when UNPLAYED"},
            "final_wdl": {"type": "string or null",
                          "values": ["home", "draw", "away"],
                          "required": "Same presence as final_score"},
            "espn_event_id": {"type": "string or null",
                              "required": "Required when FINISHED / SETTLED"},
            "espn_result_file": {"type": "string or null",
                                 "required": "Required when FINISHED / SETTLED, no null exception"},
            "settlement": {"type": "object or null",
                           "required": "Required when SETTLED"},
            "espn_mapping_gap": {"type": "boolean",
                                 "required": True,
                                 "note": "Always boolean, never null"},
        },
        "note": (
            "Lifecycle field spec and rules (v1.9 design draft sections "
            "2-4). The contract is the authoritative DEFINITION of the "
            "lifecycle object; the authoritative live DATA is the "
            "derived file match_lifecycle.json (MATCH_LIFECYCLE_V1_1). "
            "Frozen batches never carry lifecycle data (route A)."),
        "states": {
            "UNPLAYED": {
                "zh": "待赛果确认",
                "definition": (
                    "No valid final-whistle evidence and no settlement "
                    "ledger row. Means 'no valid final result or "
                    "settlement record yet', NOT 'the match has not "
                    "started'. A match past kickoff with no final "
                    "result on file stays in this state."),
            },
            "FINISHED": {
                "zh": "已完赛",
                "definition": (
                    "A frozen ESPN result file carries a post + "
                    "completed event with a final score for this match, "
                    "and the settlement ledger has no row for it yet."),
            },
            "SETTLED": {
                "zh": "已结算",
                "definition": (
                    "The formal settlement ledger has a SETTLED row for "
                    "this match. Final score plus pure-model direction "
                    "hit/miss, with a link to the history-page "
                    "settlement row of the same batch."),
            },
        },
        "rules": {
            "priority": (
                "1. Ledger has a SETTLED row -> SETTLED. 2. Else a "
                "frozen ESPN file has a post + completed final -> "
                "FINISHED. 3. Else UNPLAYED. Judgement inputs are only "
                "the frozen batch kickoff time and the frozen files "
                "(ESPN result files, settlement ledger); never the "
                "render-time system clock; never kickoff + 90 minutes."),
            "final_state_reading": (
                "Identical to settle.py settle_fixtures(): read "
                "ev.status.type; state == 'post' and completed is True "
                "(strict identity, not truthiness). The copy at "
                "competitions[0].status.type never takes part in the "
                "final-whistle judgement."),
            "settled_score_source": (
                "SETTLED: find the ESPN evidence first (key match or "
                "the section 4.7 event_id route), check the ledger "
                "actual for consistency, then assign final_score from "
                "the ESPN record (home_goals-away_goals) and derive "
                "final_wdl from the ESPN final score. The ledger actual "
                "is a consistency check only, never the assignment "
                "source. settlement is copied from the formal ledger."),
            "espn_evidence_required": (
                "FINISHED / SETTLED rows must carry espn_event_id and "
                "espn_result_file, verifiable against a frozen ESPN "
                "file; no null exception. Missing or inconsistent "
                "evidence fails the whole batch (fail-closed)."),
            "finished_multi_file": (
                "Same ESPN event key in several frozen files with "
                "several post + completed finals: consistency gate "
                "first (any difference in home_goals, away_goals or "
                "event_id fails the whole batch); then a top-level file "
                "beats amendment- copies; then the smallest "
                "result_file lexicographically. The choice is "
                "order-independent."),
            "event_id_route": (
                "A SETTLED row with no TEAM_MAP key match (gap) but "
                "with espn_event_id in the ledger: look the event up "
                "by event_id across all frozen ESPN result files; the "
                "event must be post + completed and its ESPN score "
                "must equal the ledger actual.full_time, or the whole "
                "batch fails. No TEAM_MAP is needed for this route."),
            "stickiness": (
                "Final-whistle state is sticky: any file showing post "
                "+ completed makes the event final; a pre state in "
                "another file never overrides it. Two final records "
                "with different scores or event_ids fail the whole "
                "batch."),
            "hard_rules": [
                "No live in-progress state: no live match data source, no guessing.",
                "State is judged only from frozen match data, ESPN final files and the formal settlement ledger, never from the render-time system clock.",
                "A match past kickoff with no final evidence on file stays UNPLAYED (待赛果确认); never guess a score, never claim it has not started.",
            ],
        },
        "display_priority": {
            "note": (
                "on_sale keeps only the pre-match sale fact from the "
                "batch; it is not a live sale state and must never be "
                "reused as a lifecycle state. FINISHED and SETTLED are "
                "unconditionally removed from the on-sale zone; "
                "lifecycle decides whether a match has finished or "
                "settled. UNPLAYED must never be presented as a live "
                "'not started yet' or 'currently on sale' fact."),
        },
        "sources": {
            "final_score": "Frozen ESPN result files under settlement/results/ (only source).",
            "settlement": "Formal settlement ledger under settlement/ledger/ (only source).",
            "team_map": (
                "settle.py TEAM_MAP (frozen mapping, NOT copied into "
                "this contract). Version ids: settle.py full file "
                "SHA-256 f7dd5fb2e6600133e23c466e02b92ef44205499482099"
                "cd47424cfbd28b4be61; TEAM_MAP literal block (lines "
                "136-161) SHA-256 3d91c831d55987dd21f5a17ab45660709c4"
                "a3f04b581dc97581fbd1ffc85dba4; 38 entries."),
        },
        "missing_handling": (
            "UNPLAYED: final_score, final_wdl, espn_event_id, "
            "espn_result_file and settlement are null; keys are never "
            "omitted. espn_mapping_gap is always boolean, never null. "
            "espn_mapping_gap=true only blocks the ESPN key-matched "
            "FINISHED judgement; it never blocks a ledger SETTLED "
            "judgement (SETTLED takes the section 4.7 event_id route). "
            "A valid SETTLED ledger record always wins over a mapping "
            "gap. Never invent a mapping."),
        "changelog": (
            "Revision basis: GPT verdict on the v1.7 design draft "
            "(conversation 6b1376d5); M9 record, B07-revised edition; "
            "derived file version MATCH_LIFECYCLE_V1_1."),
        "values_now": (
            "生命周期状态不在冻结批次内，见派生文件 "
            "match_lifecycle.json（MATCH_LIFECYCLE_V1_1），按 match_id 关联"),
    }
    md["api_states"]["DATA_READY"]["render"] = (
        "Five plays from the frozen matrix, tracks kept separate. "
        + (f"First real DATA_READY batch {BEIJING_DATE} ({BATCH_ID}, {n_pred} fixtures); "
           if first_md else f"DATA_READY batch {BEIJING_DATE} ({BATCH_ID}, {n_pred} fixtures); ")
        + "sale cutoff is not provided by the official bodies "
          "(sale_cutoff null, shown as 无数据).")
    if first_md:
        md["changelog"].insert(0, {
            "basis": f"First real prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"five_plays_layout values_now updated from 无数据 to the {n_pred}-fixture frozen values (handicap probabilities still absent by design).",
                "api_states.DATA_READY render note updated: DATA_READY is now reached (the v9 'unreachable in this stage' clause removed); sale cutoff remains unavailable from the official bodies.",
                "Contract state is now REAL_PREDICTION (single-day batch, user-verified, no three-day verification).",
                "Amendment 1a/1b: frozen status.json match entries gain probabilities.total_goals_three_band (0-1/2-3/4+ band distribution) and model_inputs {elo_home, elo_away, lambda_home, lambda_away, elo_source} (verbatim from the supplement; fail-closed per-match checks in the generator).",
                "Amendment M6 narrative v1.5 (GPT conditional approval 2026-12-03): frozen status.json match entries may carry a narrative block (researcher manuscript merged verbatim, fail-closed; field definitions, limits and GPT conditions A/B in md.narrative).",
                "Amendment v1.6 lifecycle (GPT approval 2026-12-05, v1.9 design draft APPROVED): frozen status.json match_detail contract gains md.lifecycle definition block (states/rules/display_priority/sources/missing_handling/changelog; field spec per v1.9 design draft section 2); lifecycle DATA stays in the derived file match_lifecycle.json (MATCH_LIFECYCLE_V1_1), never in the frozen batch (route A).",
            ],
            "date": BEIJING_DATE,
            "version": "1.6",
        })
    else:
        md["changelog"].insert(0, {
            "basis": f"Prediction batch {BATCH_ID} "
                     f"(capture {CAPTURE_ID}, {n_pred} fixtures).",
            "changes": [
                f"Refreshed to batch {BATCH_ID}: five_plays_layout values_now updated to the new {n_pred}-fixture frozen values.",
                "sale cutoff remains unavailable from the official bodies.",
                "Amendment 1a/1b: frozen status.json match entries gain probabilities.total_goals_three_band (0-1/2-3/4+ band distribution) and model_inputs {elo_home, elo_away, lambda_home, lambda_away, elo_source} (verbatim from the supplement; fail-closed per-match checks in the generator).",
                "Amendment M6 narrative v1.5 (GPT conditional approval 2026-12-03): frozen status.json match entries may carry a narrative block (researcher manuscript merged verbatim, fail-closed; field definitions, limits and GPT conditions A/B in md.narrative).",
                "Amendment v1.6 lifecycle (GPT approval 2026-12-05, v1.9 design draft APPROVED): frozen status.json match_detail contract gains md.lifecycle definition block (states/rules/display_priority/sources/missing_handling/changelog; field spec per v1.9 design draft section 2); lifecycle DATA stays in the derived file match_lifecycle.json (MATCH_LIFECYCLE_V1_1), never in the frozen batch (route A).",
            ],
            "date": BEIJING_DATE,
            "version": "1.6",
        })

    # history + model_quality: byte-identical copies of the base (frozen).
    # model_quality must be one of the accepted live pairs (v1.0/REPLAY_ONLY
    # or v1.1/REAL_PREDICTION); abort if the base is anything else.
    shutil.copyfile(os.path.join(BASE, "history_contract.json"),
                    os.path.join(OUT, "history_contract.json"))
    shutil.copyfile(os.path.join(BASE, "model_quality_contract.json"),
                    os.path.join(OUT, "model_quality_contract.json"))
    mq_base = load_base("model_quality_contract.json")
    assert (mq_base["version"], mq_base["state"]) in MQ_ACCEPTED, (
        f"base model_quality is v{mq_base['version']} / {mq_base['state']} — "
        "expected v1.0/REPLAY_ONLY_NON_PRODUCTION or v1.1/REAL_PREDICTION; aborting")

    dump("status.json", status)
    dump("homepage_contract.json", home)
    dump("picks_contract.json", picks)
    dump("match_detail_contract.json", md)

    # ---- 7. batch manifest (real freeze moment = now) --------------------
    now_utc = datetime.now(timezone.utc)
    now_bj = now_utc.astimezone(timezone(timedelta(hours=8)))
    freeze_utc = now_utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now_utc.microsecond // 1000:03d}Z"
    freeze_bj = now_bj.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now_bj.microsecond // 1000:03d}+08:00"
    contract_meta = []
    for name in ("history_contract.json", "homepage_contract.json",
                 "match_detail_contract.json", "model_quality_contract.json",
                 "picks_contract.json"):
        raw = open(os.path.join(OUT, name), "rb").read()
        j = json.loads(raw.decode("utf-8"))
        contract_meta.append({
            "file": f"data/{name}",
            "contract_id": j.get("contract_id"),
            "version": j.get("version"),
            "interface": j.get("interface"),
            "state": j.get("state"),
            "sha256": sha256(raw),
        })
    status_raw = open(os.path.join(OUT, "status.json"), "rb").read()
    first_word = "First real prediction" if (first_home and first_picks and first_md) else "Prediction"
    # Manifest model/Elo note: exactly the old string when no supplement
    # rating was used; a supplement clause is inserted only when one was.
    model_note = ("Model: INTERNAL_ELO_V1 (src/model.py, frozen). Elo: theopenmodel "
                  "elo-ratings.csv (ClubElo base + base Elo step, results through "
                  "2026-11-29).")
    if used_supplement:
        model_note += (" Supplement Elo (ClubElo snapshot 2026-08-31) used for "
                       + ", ".join(sorted(set(used_supplement)))
                       + " （评分截至 2026-08-31，约 3 个月未更新，仅供参考）.")
    model_note += (" Market M1 from official had odds (de-vigged); "
                   "M2/M3 linear fusions per contract. p_cal (template-v2 logit "
                   "0.35/0.65) is recorded only in the staging supplement, not in "
                   "the frozen contracts (no slot).")
    if n_pred_m0:
        model_note += (f" {n_pred_m0} match(es) model-only (no HAD odds): "
                       "M0 only, market tracks null, no p_cal; excluded from "
                       "p_cal and market-track settlement.")
    # P0-9 dual freshness (2026-12-04): the manifest must carry both
    # timestamps in machine-readable UTC, so validate-frozen.mjs can check
    # them. last_successful_fetch_at = end of the capture window that
    # fetched the official list (batch_finished_at_utc from the capture
    # manifest). official_last_update_time = the official body's own
    # lastUpdateTime ("YYYY-MM-DD HH:MM:SS", Beijing wall time) converted
    # to UTC — NEVER the fetch/build time, so re-fetching the same old
    # list cannot refresh official freshness. A lastUpdateTime in an
    # unexpected format fails the batch loudly here, instead of writing
    # a manifest the validator would (correctly) refuse.
    try:
        official_update_utc = (
            datetime.strptime(list_update, "%Y-%m-%d %H:%M:%S")
            .replace(tzinfo=timezone(timedelta(hours=8)))
            .astimezone(timezone.utc)
            .strftime("%Y-%m-%dT%H:%M:%SZ")
        )
    except (ValueError, TypeError) as e:
        raise ValueError(
            f"official lastUpdateTime has unexpected format: {list_update!r}"
        ) from e
    manifest_out = {
        "batch_id": BATCH_ID,
        "created_at_utc": freeze_utc,
        "freeze_timestamp_utc": freeze_utc,
        "freeze_timestamp_beijing": freeze_bj,
        "last_successful_fetch_at_utc": batch_finished,
        "official_last_update_time_utc": official_update_utc,
        "status": {"date": BEIJING_DATE, "state": "REAL_PREDICTION",
                   "status": "DATA_READY", "matches": n_pred},
        "status_sha256": sha256(status_raw),
        "contracts": contract_meta,
        "notes": [
            f"{first_word} batch ({BATCH_ID}). Source: v2.6 capture "
            f"{CAPTURE_ID} (Beijing date {BEIJING_DATE}; batch抓取 "
            f"{batch_window} Beijing; official list lastUpdateTime "
            f"{list_update}). All 6 bodies SHA-verified against the "
            "capture manifest before use.",
            "Single-day batch, NOT three-day verified; the user verifies the "
            "data and the predictions himself (P15 three-day gate revoked "
            "2026-12-02 23:01). Never present this batch as three-day verified.",
            f"Coverage: official list {n_total} matches; {n_sale} on sale; "
            f"{pred_phrase_en()} predicted with frozen V1; "
            f"{n_unc_sale} on-sale {unc_label_en}matches and {n_nosale} "
            "not-on-sale matches uncovered (see staging note for reasons).",
            *([carry_note] if carry_note else []),
            model_note,
            f"Known gaps: sale_cutoff is null for all {n_pred} fixtures (no official "
            "body carries a sale cutoff); 6 of 7 data_ready_gates verified "
            "(cutoff gate partial). Recommendations stay NOT_OPEN "
            "(GATE_FORMAL_FREEZE: no RFC 3161 timestamp; GATE_ADMITTED_MODEL "
            "unmet). History contract is byte-identical v9 (frozen, "
            "parser-locked); model contract is byte-identical "
            f"v{mq_base['version']} (frozen, parser-locked).",
        ],
    }
    dump("batch_manifest.json", manifest_out)

    # Batch-level Elo source: exactly the old string when no supplement
    # rating was used; when one was used the "was NOT used" clause is
    # replaced by the supplement disclosure (which teams, snapshot date,
    # staleness).
    if used_supplement:
        elo_source_batch = ("theopenmodel public/data/elo-ratings.csv (96 teams, 5 leagues; "
                            "ClubElo base + base's own Elo step K=20, results 2026-08-15 to "
                            "2026-11-29, file updated 2026-12-01T21:52:53Z); "
                            "ClubElo snapshot 2026-08-31 supplement USED for "
                            + ", ".join(sorted(set(used_supplement)))
                            + " （评分截至 2026-08-31，约 3 个月未更新，仅供参考）; "
                            "S2A internal Elo (2023-24) was NOT used.")
    else:
        elo_source_batch = ("theopenmodel public/data/elo-ratings.csv (96 teams, 5 leagues; "
                            "ClubElo base + base's own Elo step K=20, results 2026-08-15 to "
                            "2026-11-29, file updated 2026-12-01T21:52:53Z); "
                            "ClubElo snapshot clubelo-latest.csv is frozen ~2026-08-31 and "
                            "was NOT used; S2A internal Elo (2023-24) was NOT used.")
    supp = {
        "batch_id": BATCH_ID,
        "capture_id": CAPTURE_ID,
        "beijing_date": BEIJING_DATE,
        "batch_started_at_utc": batch_started,
        "batch_finished_at_utc": batch_finished,
        "official_list_last_update_time": list_update,
        "freeze_timestamp_utc": freeze_utc,
        "freeze_timestamp_beijing": freeze_bj,
        "source_body_sha256": {e: eps[e]["raw_sha256"] for e in eps},
        "source_body_length": {e: eps[e]["actual_length"] for e in eps},
        "model": "INTERNAL_ELO_V1 (src/model.py)",
        "elo_source": elo_source_batch,
        "market_method": "M1 = de-vigged official had odds: p_i = (1/odds_i) / sum(1/odds)." + (" Model-only matches have no HAD odds: M1/M2/M3 null." if n_pred_m0 else ""),
        "fusion_method": "M2 = 0.5*M0 + 0.5*M1; M3 = 0.22*M0 + 0.78*M1 (linear pools, per contract)." + (" Model-only matches: no fusion (null)." if n_pred_m0 else ""),
        "p_cal_method": ("logit(p_cal) = 0.35*logit(M0) + 0.65*logit(M1) per outcome, "
                         "capped at min(M1 + 0.12, 0.68) — the cap is HARD, so the three "
                         "capped values are NOT renormalised (renormalising would push a "
                         "capped value back above the cap). Headline is the capped p_cal "
                         "of the predicted direction only, as in template v2. "
                         "Recorded here only; the frozen contracts have no p_cal slot."),
        "lambda_backtest_means": {"home": 1.71, "away": 1.00},
        "lambda_this_batch": {"home_mean": statistics.mean(lam_h_list) if lam_h_list else None,
                              "away_mean": statistics.mean(lam_a_list) if lam_a_list else None,
                              "home_min": min(lam_h_list) if lam_h_list else None,
                              "home_max": max(lam_h_list) if lam_h_list else None,
                              "away_min": min(lam_a_list) if lam_a_list else None,
                              "away_max": max(lam_a_list) if lam_a_list else None},
        "coverage": {"list_total": n_total, "on_sale": n_sale, "predicted": n_pred,
                     "predicted_full_track": n_pred_full,
                     "predicted_model_only": n_pred_m0,
                     "uncovered": uncovered},
        "fixtures": supplement,
        "carried_fixtures": carried_fixtures_doc,
        "data_ready_gates": {
            "official_interface_call_succeeds": True,
            "returned_json_complete": True,
            "official_sporttery_numbers_valid": True,
            "identity_unique_1_to_1": True,
            "odds_for_all_five_plays_present": (True if not n_pred_m0 else
             f"PARTIAL（{n_pred_m0} 场仅模型概率，无胜平负赔率；其余 {n_pred_full} 场五玩法赔率齐全）"),
            "sale_status_and_cutoff_confirmable": "PARTIAL (status yes; cutoff no — no official body carries a sale cutoff; sale_cutoff null)",
            "list_within_validity_period": True,
        },
    }
    if elo_resolution_doc is not None:
        supp["elo_resolution"] = elo_resolution_doc
    # Phase 2 narrative (M6 v1.5): which matches got a narrative block
    # and from which manuscript (traceability; the frozen narrative
    # itself lives in status.json).
    if narrative_summary is not None:
        supp["narrative"] = narrative_summary
    dump("prediction_supplement.json", supp)

    # ---- 8. self-verification --------------------------------------------
    for name in ("status.json", "homepage_contract.json", "picks_contract.json",
                 "match_detail_contract.json", "history_contract.json",
                 "model_quality_contract.json", "batch_manifest.json"):
        raw, j = load_json(os.path.join(OUT, name))
        assert isinstance(j, dict), name
    st_raw, st = load_json(os.path.join(OUT, "status.json"))
    assert st["status"] == "DATA_READY" and st["state"] == "REAL_PREDICTION"
    assert len(st["matches"]) == n_pred
    man_raw, man = load_json(os.path.join(OUT, "batch_manifest.json"))
    assert man["status_sha256"] == sha256(st_raw)
    for c in man["contracts"]:
        raw = open(os.path.join(OUT, os.path.basename(c["file"])), "rb").read()
        assert sha256(raw) == c["sha256"], c["file"]
        j = json.loads(raw.decode("utf-8"))
        assert j["contract_id"] == c["contract_id"] and j["version"] == c["version"] \
            and j["state"] == c["state"], c["file"]
    for name in ("history_contract.json", "model_quality_contract.json"):
        a = open(os.path.join(BASE, name), "rb").read()
        b = open(os.path.join(OUT, name), "rb").read()
        assert a == b, name
    mq_out = json.loads(open(os.path.join(OUT, "model_quality_contract.json"),
                             encoding="utf-8").read())
    assert (mq_out["version"], mq_out["state"]) in MQ_ACCEPTED, \
        "model_quality in out/ is not an accepted live version — aborting"
    print("self-verification passed: 7 files parse; manifest SHAs match; "
          f"history + model_quality byte-identical to base (model_quality v{mq_out['version']} guard OK)")
    print("staging files in:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
