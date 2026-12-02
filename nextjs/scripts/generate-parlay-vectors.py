#!/usr/bin/env python3
"""One-off generator for parlay-test-vectors.json.

Expected values are computed by the independent Python reference
(parlay-reference.py). Hand-checks are asserted inline for the two cases
that can be verified by hand: the no-market fallback (0.8*model +
0.2*prior) and the 0.30 combined-probability boundary (0.6*0.5 == 0.3
exactly in IEEE double). This file is a dev-time generator, not part of
the build; the committed vectors file is the checked artifact.
"""
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("parlay_reference", HERE / "parlay-reference.py")
ref = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ref)


def leg(mid, p_cal, odds, tier, pm=None, pk=None):
    return {"match_id": mid, "p_cal": p_cal, "p_model": pm, "p_market": pk, "odds": odds, "tier": tier}


cal = []
for cid, model, market in [
    ("c1-pool", {"home": 0.50, "draw": 0.30, "away": 0.20}, {"home": 0.40, "draw": 0.30, "away": 0.30}),
    ("c2-fallback-no-market", {"home": 0.60, "draw": 0.25, "away": 0.15}, None),
    ("c3-cap", {"home": 0.80, "draw": 0.10, "away": 0.10}, {"home": 0.60, "draw": 0.20, "away": 0.20}),
    ("c4-cap-exempt", {"home": 0.82, "draw": 0.10, "away": 0.08}, {"home": 0.80, "draw": 0.12, "away": 0.08}),
    ("c5-zero-model", {"home": 0.0, "draw": 0.50, "away": 0.50}, {"home": 0.10, "draw": 0.45, "away": 0.45}),
]:
    triple, missing = ref.calibrate_wdl(model, market)
    cal.append({"id": cid, "model": model, "market": market,
                "expected": {"triple": triple, "market_missing": missing}})

assert abs(cal[1]["expected"]["triple"]["home"] - 0.568) < 1e-12
assert abs(cal[1]["expected"]["triple"]["draw"] - 0.25) < 1e-12
assert abs(cal[1]["expected"]["triple"]["away"] - 0.182) < 1e-12
assert 0.6 * 0.5 == 0.3

tiers = []
for tid, args, exp in [
    ("t01-A", (0.60, 5, 1, 0, True, True), "A"),
    ("t02-unrated-amp-unknown", (0.60, 5, None, 0, True, True), "UNRATED"),
    ("t03-unrated-flips-unknown", (0.60, 5, 1, None, True, True), "UNRATED"),
    ("t04-C-low-pcal", (0.45, 5, 1, 0, True, True), "C"),
    ("t05-C-big-delta", (0.60, 20, 1, 0, True, True), "C"),
    ("t06-B-pcal-band", (0.52, 5, 1, 0, True, True), "B"),
    ("t07-B-delta-band", (0.60, 10, 1, 0, True, True), "B"),
    ("t08-B-amp-3", (0.60, 5, 3, 0, True, True), "B"),
    ("t09-C-amp-4", (0.60, 5, 4, 0, True, True), "C"),
    ("t10-C-flips-2", (0.60, 5, 1, 2, True, True), "C"),
    ("t11-C-not-on-sale", (0.60, 5, 1, 0, False, True), "C"),
    ("t12-unrated-no-pcal", (None, 5, 1, 0, True, True), "UNRATED"),
    ("t13-unrated-delta-unknown", (0.60, None, 1, 0, True, True), "UNRATED"),
    ("t14-B-pcal-only", (0.52, None, None, None, True, True), "B"),
    ("t15-unrated-one-flip", (0.60, 5, 1, 1, True, True), "UNRATED"),
    ("t16-C-started", (0.60, 5, 1, 0, True, False), "C"),
    ("t17-B-neg-delta-band", (0.60, -12, 1, 0, True, True), "B"),
]:
    got = ref.rate_tier(*args)
    assert got == exp, (tid, got, exp)
    tiers.append({"id": tid, "p_cal": args[0], "delta_points": args[1],
                  "amplifier_count": args[2], "flips": args[3],
                  "on_sale": args[4], "not_started": args[5], "expected": exp})


def exp_for(legs):
    status, res = ref.evaluate_parlay(legs)
    if status == "CALCULATED":
        return {"status": status, "verdict": res["verdict"],
                "combined_prob": res["combined_prob"], "combined_odds": res["combined_odds"],
                "ev": res["ev"], "discount_factor": res["discount_factor"],
                "discounted_pairs": res["discounted_pairs"], "leg_evs": res["leg_evs"]}
    return {"status": status, "reason": res[0]}


par = []


def add(pid, legs):
    par.append({"id": pid, "legs": legs, "expected": exp_for(legs)})


add("p01-main-two-legs", [
    leg("M1", 0.60, 2.00, "A", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p02-leg-ev-negative", [
    leg("M1", 0.40, 2.00, "A", 0.42, 0.40),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p03-combined-ev-below-10pct", [
    leg("M1", 0.60, 1.70, "A", 0.62, 0.60),
    leg("M2", 0.60, 1.70, "A", 0.58, 0.60)])
add("p04-combined-prob-below-30", [
    leg("M1", 0.50, 2.50, "A", 0.52, 0.50),
    leg("M2", 0.50, 2.50, "A", 0.48, 0.50)])
add("p05-same-match", [
    leg("M1", 0.60, 2.00, "A", 0.62, 0.55),
    leg("M1", 0.60, 2.00, "A", 0.58, 0.60)])
add("p06-handicap-no-prob", [
    leg("M1", None, 2.00, "A", None, None),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p07-invalid-odds-low", [
    leg("M1", 0.60, 1.00, "A", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p08-invalid-odds-101", [
    leg("M1", 0.60, 1.01, "A", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p09-prob-zero", [
    leg("M1", 0.0, 2.00, "A", 0.02, 0.01),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p10-prob-one", [
    leg("M1", 1.0, 2.00, "A", 0.98, 0.97),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p11-discount-pair", [
    leg("M1", 0.60, 2.00, "A", 0.65, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.67, 0.55)])
add("p12-discount-opposite", [
    leg("M1", 0.60, 2.00, "A", 0.65, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.43, 0.55)])
add("p13-discount-one-below-8", [
    leg("M1", 0.60, 2.00, "A", 0.65, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.60, 0.55)])
add("p14-three-legs-ev-0-to-10", [
    leg("M1", 0.70, 1.45, "A", 0.70, 0.68),
    leg("M2", 0.70, 1.45, "A", 0.70, 0.68),
    leg("M3", 0.70, 1.45, "A", 0.70, 0.68)])
add("p15-tier-B-leg", [
    leg("M1", 0.60, 2.00, "B", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p16-tier-C-leg", [
    leg("M1", 0.60, 2.00, "C", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p17-tier-unrated-leg", [
    leg("M1", 0.60, 2.00, "UNRATED", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p18-single-leg", [leg("M1", 0.60, 2.00, "A", 0.62, 0.55)])
add("p19-empty", [])
add("p20-discount-three-pairs", [
    leg("M1", 0.70, 1.60, "A", 0.72, 0.62),
    leg("M2", 0.70, 1.60, "A", 0.72, 0.62),
    leg("M3", 0.70, 1.60, "A", 0.72, 0.62)])
add("p21-odds-null", [
    leg("M1", 0.60, None, "A", 0.62, 0.55),
    leg("M2", 0.60, 2.00, "A", 0.58, 0.60)])
add("p22-combined-prob-boundary-30", [
    leg("M1", 0.60, 2.00, "A", 0.62, 0.60),
    leg("M2", 0.50, 2.20, "A", 0.52, 0.50)])
add("p23-eight-legs", [
    leg(f"M{i}", 0.90, 1.20, "A", 0.90, 0.88) for i in range(1, 9)])

vectors = {"calibrate_cases": cal, "tier_cases": tiers, "parlay_cases": par}
with open(HERE / "parlay-test-vectors.json", "w", encoding="utf-8") as f:
    json.dump(vectors, f, ensure_ascii=False, indent=1)
print(f"wrote parlay-test-vectors.json: {len(cal)} calibrate + {len(tiers)} tier + {len(par)} parlay")
for p in par:
    print(p["id"], "->", p["expected"]["status"], p["expected"].get("verdict", p["expected"].get("reason")))
