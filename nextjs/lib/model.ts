// STEP 1 — SAFETY TRIPWIRE, RETAINED (not deleted).
// This module exists only so the verbatim-copied components type-check in the
// Step 0 skeleton. Its matchProb throws on every call. Step 1 removed ALL
// matchProb calls from MatchCard / PortalMatchday / LiveTicker (probabilities
// now come from the frozen contract via the Fixture); no code path may invoke
// it, and the stub stays as a tripwire so any future call fails loudly
// instead of silently computing a prediction.
// Rule (r2 §3.1, A7): frozen JSON is the sole authority for prediction results;
// lib/model.ts must NOT re-derive predictions. Do NOT "fix" this stub by
// copying the base Dixon-Coles implementation into it.
export interface MatchProb {
  home: number;
  draw: number;
  away: number;
}

export function matchProb(_eloHome: number, _eloAway: number): MatchProb {
  throw new Error(
    "Step 0 placeholder: matchProb must never be called. " +
    "Step 1 replaces this module with the frozen-contract data layer.",
  );
}
