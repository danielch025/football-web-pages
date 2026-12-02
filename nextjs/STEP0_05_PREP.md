# Step 0.5 preparation list (NOT started)

Step 0.5 runs only after Step 0 is complete and reviewed. It does NOT touch
the production Pages publish source. All 7 items must PASS before Step 1;
any failure stops the migration (no lowering of identity, data, security or
routing bars to pass). Items below are the r2 §5 checklist plus the
implementation details GPT added in the erratum final review.

1. **Security versions** — re-check Next.js / React / sharp advisories on the
   implementation day; floors only rise. Verify peer dependencies, lockfile
   and actually installed versions. `npm ls sharp` must show 0.35.6 (or
   newer), never 0.34.x. Compare Next.js 15.5.29 vs 16.4.6 on compatibility
   and long-term maintenance cost; confirm the 16.x upgrade plan
   (STEP0_VERSIONS.md) if 15.5.29 stays.
2. **Domain & basePath** — confirm the four-way consistency: production URL,
   Pages settings, DNS, basePath "/football-web-pages". Check every absolute
   reference (`href="/..."`, `src="/..."`, `fetch("/...")`, `url("/...")`),
   not just `<Link>`.
3. **Static export** — verify `output: "export"`, no API routes, no ISR, no
   `useSearchParams`; every dynamic route has `generateStaticParams`.
   Verify the six pages, dynamic routes, frozen match list and unknown-slug
   404 behaviour.
4. **GitHub Actions artifact** — checkout → Node 22 → `npm ci` → verify
   frozen JSON + batch manifest → `next build` → `out/` → upload artifact →
   download and verify on a local static server. **Do NOT run production
   deploy-pages.**
5. **Fonts** — verify font files, load paths and post-deploy rendering.
   (Step 0 keeps next/font/google; Step 2 localises via next/font/local with
   pinned SHAs. If Google Fonts is kept, two consecutive clean builds must
   both land the font files in `out/`.)
6. **GSC** — verify our own property-specific HTML verification file is
   reachable at the project path
   (`https://danielch025.github.io/football-web-pages/google-site-verification-file.html`),
   not at the github.io host root; never reuse the base token. Record asset
   URL, method and VERIFIED status.
7. **Old URLs** — verify all old `.html` URLs, the `match_id` parameter,
   encoding, basePath and unknown-match 404 behaviour. Test list:
   `index.html`, `matches.html`, `match.html` (fixed entry),
   `match.html?match_id=` valid (single-match detail),
   `match.html?match_id=` illegal (safe error or fixed entry),
   `match.html?match_id=` well-formed but not frozen (404),
   `picks.html`, `history.html`, `model.html`.
   Check encoding/decoding of real match IDs containing colons and guard
   against double-encoding. Three conditions must hold together: the static
   export generates the frozen single-match routes; `dynamicParams = false`;
   ungenerated unknown slugs really return 404.

## Implementation details carried forward from the GPT final review

- **Legacy compat HTML must actually appear in the static export output**
  (`out/`). A mapping rule written only in source is not enough.
- **B5 Beijing-time test:** set the browser runtime timezone to UTC or
  America/Denver and verify pages still show Beijing time; cover the
  Beijing-midnight date rollover (UTC date vs Beijing date).
- **E4 scope:** “all internal navigation, static assets and on-sale
  single-match paths return no 404” — but an unknown/unfrozen slug returning
  404 is expected safe behaviour, not an acceptance failure.
- **E6:** Step 0 already produced the v9 14-file backup manifest
  (`../v9-backup-manifest.md`); Step 0.5 does not redo it.
