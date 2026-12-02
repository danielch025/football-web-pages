// STEP 0 PLACEHOLDER — MUST NEVER COMPUTE PREDICTIONS.
// This module exists only so the verbatim-copied components (MatchCard,
// PortalMatchday, LiveTicker) type-check in the Step 0 skeleton. Its matchProb
// throws on every call: no Step 0 code path may invoke it, and the placeholder
// homepage does not render those components with data.
// Rule (r2 §3.1, A7): frozen JSON is the sole authority for prediction results;
// lib/model.ts must NOT re-derive predictions. Step 1 removes the matchProb
// calls from MatchCard / PortalMatchday / LiveTicker (probabilities then come
// from the frozen contract) and deletes this stub. Do NOT "fix" this stub by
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
