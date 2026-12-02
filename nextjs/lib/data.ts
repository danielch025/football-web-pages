// STEP 0 PLACEHOLDER — logoFor returns undefined, so Crest always renders
// its text/monogram fallback.
// Rationale (r2 §2.2): the base logoFor reads club records whose logos point at
// media.api-sports.io. MIT covers code, not API-Sports images or club trademarks,
// so that source must NOT be inherited. Step 1 builds the 121-team crest map
// (own resources with confirmed source and usage rights, or compliant local
// resources, or Chinese team-name text fallback) and replaces this stub.
// This stub must never return an api-sports.io URL.
export function logoFor(_slug: string): string | undefined {
  return undefined;
}
