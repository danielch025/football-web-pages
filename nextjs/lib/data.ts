// Step 1 — logoFor consults the 121-team crest map (lib/teams.ts).
// Rationale (r2 §2.2): the base logoFor reads club records whose logos point at
// media.api-sports.io. MIT covers code, not API-Sports images or club trademarks,
// so that source must NOT be inherited. The map records logo: undefined for
// every team (no confirmed logo source exists), so this function returns
// undefined for all 121 known teams — and for unknown ids too. Crest therefore
// always renders its text/monogram fallback. The lookup is real (not a stub):
// if a team ever gains a confirmed local logo, the map entry is the one place
// that changes, and this function returns it.
// This function must never return an api-sports.io URL.
import { teamById } from "./teams.ts";

export function logoFor(teamId: string): string | undefined {
  return teamById(teamId)?.logo;
}
