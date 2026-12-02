# Attribution — UI reuse from theopenmodel

- **Source project:** theopenmodel (The Open Model)
- **Original repository:** https://github.com/Hicruben/theopenmodel
  (upstream of the reference clone used for this migration; the base was
  published as the `world-cup-2026-prediction-model` repository)
- **Fixed reuse commit:** `37eb014e33d0889ee7cc5fe0df6d6402ec331e41`
  (verified clean before copying; no later upstream commit is used)
- **License:** MIT — full text in `LICENSE` (Copyright (c) 2026 The Open Model).
- **What was reused (Step 0):** 12 React components verbatim
  (`app/components/`: CountUp, ScrollFx, LiveClock, MatchCard, PortalMatchday,
  LiveTicker, MatchOddsChecker, ParlayBuilder, CalibrationChart, Crest, Kickoff,
  MainNav), `app/globals.css`, `tsconfig.json`, `public/googlee6ec037890b1d70e.html`
  (GSC file, byte-identical), plus an adapted `app/layout.tsx` and
  `next.config.mjs` (basePath added). Per-file SHA-256 records: `STEP0_REUSE.md`.
- **Our modifications (Step 0):** `app/layout.tsx` adapted (site URL, zh-CN,
  Umami removed, snapshot link removed, footer replaced with our six pages and
  the attribution line); `next.config.mjs` gained `basePath: "/football-web-pages"`;
  `package.json` rewritten with patched versions (Next.js 15.5.29, React 19.0.9,
  sharp 0.35.6) and without the base data scripts; new placeholder files
  (`app/page.tsx`, `lib/fixtures.ts`, `lib/record.ts`, `lib/data.ts`,
  `lib/model.ts`) are our own scaffolding, not base code. Component-level
  modifications (data sources, Chinese copy, Beijing time) happen in Steps 2–8.
- **NOT reused:** base data files (`data/`, `public/data/`), base scripts
  (ClubElo / API-Football / RSS / news / snapshot), `worker.js` / `wrangler.jsonc`,
  `lib/` logic (except the four placeholder shims above, which are our own),
  the other 21 components, the 2 deferred components, all other base routes,
  base predictions, base news, base season simulation. No base data is used:
  all data comes from our own frozen JSON contracts (Step 1).
- **Footer attribution (kept):** “界面基于 theopenmodel（MIT）”.
- **Original copyright headers** in copied source files are kept as-is.
