#!/usr/bin/env python3
"""Step 5 — parlay calculator reference implementation (independent).

Implements the same rules as nextjs/lib/parlay-calculator.ts, written
directly from the template (v2 改动 7 第 1/4/5 条) and r2 §2.2 B1 — not
by translating the TypeScript. Cross-check: both implementations must
agree on every case in parlay-test-vectors.json.

Rules:
- p_cal: logit pool 0.35 model / 0.65 market per outcome, hard cap
  (<= market + 12 pts and <= 68%, exempt when market > 75% and |Δ| < 5 pts),
  then normalize to sum 1. No market: 0.8*model + 0.2*prior (44/25/31).
- Tier A/B/C per 改动 7 第 4 条; unknown amplifier count / flip count /
  Δ can never confirm A (UNRATED unless a B/C condition already fires).
- Main parlay: every leg EV > 0; 2-leg combined EV > +10%, 3+ legs > 0;
  combined calibrated hit probability >= 30%; all legs tier A.
- Two legs on the same match: refuse (correlated events).
- Same-direction |Δ| > 8 pts pair: joint probability x0.95 per pair.
- A leg without a frozen calibrated probability or frozen sporttery odd
  cannot be evaluated (no WDL-for-handicap substitution, B2).
"""
import json
import math
import sys
from pathlib import Path

EPS = 1e-9
PRIOR = {"home": 0.44, "draw": 0.25, "away": 0.31}
KEYS = ("home", "draw", "away")


def _logit(p):
    c = min(max(p, EPS), 1 - EPS)
    return math.log(c / (1 - c))


def _sigmoid(z):
    return 1 / (1 + math.exp(-z))


def calibrate_wdl(model, market):
    """Return (triple dict, market_missing bool)."""
    if market is None:
        return (
            {k: 0.8 * model[k] + 0.2 * PRIOR[k] for k in KEYS},
            True,
        )
    pooled = {k: _sigmoid(0.35 * _logit(model[k]) + 0.65 * _logit(market[k])) for k in KEYS}
    capped = {}
    for k in KEYS:
        delta = abs(model[k] - market[k]) * 100
        exempt = market[k] > 0.75 and delta < 5
        capped[k] = pooled[k] if exempt else min(pooled[k], market[k] + 0.12, 0.68)
    total = sum(capped.values())
    return ({k: capped[k] / total for k in KEYS}, False)


def rate_tier(p_cal, delta_points, amplifier_count, flips, on_sale, not_started):
    if p_cal is None:
        return "UNRATED"
    abs_delta = None if delta_points is None else abs(delta_points)
    if (
        p_cal < 0.5
        or (abs_delta is not None and abs_delta > 15)
        or not on_sale
        or not not_started
        or (amplifier_count is not None and amplifier_count >= 4)
        or (flips is not None and flips >= 2)
    ):
        return "C"
    if (
        (amplifier_count is not None and amplifier_count == 3)
        or (abs_delta is not None and 8 < abs_delta <= 15)
        or (0.5 <= p_cal < 0.55)
    ):
        return "B"
    if (
        amplifier_count is not None
        and amplifier_count <= 2
        and abs_delta is not None
        and abs_delta <= 8
        and p_cal >= 0.55
        and on_sale
        and not_started
        and flips == 0
    ):
        return "A"
    return "UNRATED"


def leg_ev(p_cal, odds):
    if p_cal is None or odds is None:
        return None
    if not (math.isfinite(p_cal) and 0 < p_cal < 1):
        return None
    if not (math.isfinite(odds) and odds > 1.01):
        return None
    return p_cal * odds - 1


def evaluate_parlay(legs):
    """legs: list of dicts with p_cal/p_model/p_market/odds/tier/match_id.
    Returns ("CALCULATED", result dict) or ("NOT_CALCULABLE", reasons)."""
    if not legs:
        return ("NOT_CALCULABLE", ["empty"])
    if len(legs) == 1:
        return ("NOT_CALCULABLE", ["single leg"])
    seen = set()
    for leg in legs:
        if leg["match_id"] in seen:
            return ("NOT_CALCULABLE", ["same match twice"])
        seen.add(leg["match_id"])
    for leg in legs:
        if leg["p_cal"] is None:
            return ("NOT_CALCULABLE", ["missing p_cal"])
        if not (math.isfinite(leg["p_cal"]) and 0 < leg["p_cal"] < 1):
            return ("NOT_CALCULABLE", ["bad p_cal"])
        if leg["odds"] is None:
            return ("NOT_CALCULABLE", ["missing odds"])
        if not (math.isfinite(leg["odds"]) and leg["odds"] > 1.01):
            return ("NOT_CALCULABLE", ["bad odds"])
    pairs = 0
    for i in range(len(legs)):
        for j in range(i + 1, len(legs)):
            a, b = legs[i], legs[j]
            if None in (a["p_model"], a["p_market"], b["p_model"], b["p_market"]):
                continue
            da = (a["p_model"] - a["p_market"]) * 100
            db = (b["p_model"] - b["p_market"]) * 100
            if da != 0 and db != 0 and math.copysign(1, da) == math.copysign(1, db) \
                    and abs(da) > 8 and abs(db) > 8:
                pairs += 1
    factor = 0.95 ** pairs
    raw = 1.0
    for leg in legs:
        raw *= leg["p_cal"]
    combined_prob = raw * factor
    combined_odds = 1.0
    for leg in legs:
        combined_odds *= leg["odds"]
    ev = combined_prob * combined_odds - 1
    verdict = "MAIN"
    for leg in legs:
        if leg_ev(leg["p_cal"], leg["odds"]) <= 0:
            verdict = "NOT_MAIN"
        if leg["tier"] != "A":
            verdict = "NOT_MAIN"
    if combined_prob < 0.30:
        verdict = "NOT_MAIN"
    if len(legs) == 2:
        if ev <= 0.10:
            verdict = "NOT_MAIN"
    elif ev <= 0:
        verdict = "NOT_MAIN"
    return ("CALCULATED", {
        "combined_prob": combined_prob,
        "combined_odds": combined_odds,
        "ev": ev,
        "discount_factor": factor,
        "discounted_pairs": pairs,
        "verdict": verdict,
        "leg_evs": [leg_ev(l["p_cal"], l["odds"]) for l in legs],
    })


def _close(a, b, tol=1e-9):
    return abs(a - b) <= tol


def main():
    here = Path(__file__).resolve().parent
    vectors = json.loads((here / "parlay-test-vectors.json").read_text(encoding="utf-8"))
    failures = 0
    total = 0

    def check(name, cond, extra=""):
        nonlocal failures, total
        total += 1
        print(f"{'PASS' if cond else 'FAIL'}  {name}{(' — ' + extra) if extra else ''}")
        if not cond:
            failures += 1

    for case in vectors["calibrate_cases"]:
        triple, missing = calibrate_wdl(case["model"], case["market"])
        exp = case["expected"]
        check(f"calibrate {case['id']} market_missing", missing == exp["market_missing"])
        for k in KEYS:
            check(f"calibrate {case['id']} {k}", _close(triple[k], exp["triple"][k]),
                  f"got {triple[k]:.12f}, want {exp['triple'][k]:.12f}")
        check(f"calibrate {case['id']} sums to 1", _close(sum(triple.values()), 1.0))

    for case in vectors["tier_cases"]:
        got = rate_tier(case["p_cal"], case["delta_points"], case["amplifier_count"],
                        case["flips"], case["on_sale"], case["not_started"])
        check(f"tier {case['id']}", got == case["expected"], f"got {got}, want {case['expected']}")

    for case in vectors["parlay_cases"]:
        status, result = evaluate_parlay(case["legs"])
        exp = case["expected"]
        check(f"parlay {case['id']} status", status == exp["status"],
              f"got {status}, want {exp['status']}")
        if exp["status"] == "CALCULATED":
            check(f"parlay {case['id']} verdict", result["verdict"] == exp["verdict"],
                  f"got {result['verdict']}, want {exp['verdict']}")
            for field in ("combined_prob", "combined_odds", "ev", "discount_factor"):
                check(f"parlay {case['id']} {field}",
                      _close(result[field], exp[field]),
                      f"got {result[field]:.12f}, want {exp[field]:.12f}")
            check(f"parlay {case['id']} discounted_pairs",
                  result["discounted_pairs"] == exp["discounted_pairs"])
            for idx, want_ev in enumerate(exp["leg_evs"]):
                check(f"parlay {case['id']} leg_ev[{idx}]",
                      _close(result["leg_evs"][idx], want_ev),
                      f"got {result['leg_evs'][idx]:.12f}, want {want_ev:.12f}")
        else:
            check(f"parlay {case['id']} reason", exp["reason"] in result,
                  f"got {result}, want reason containing {exp['reason']!r}")

    print(f"\n{total - failures}/{total} reference checks passed")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
