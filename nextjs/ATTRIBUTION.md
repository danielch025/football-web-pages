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
- **Footer attribution (removed 2026-12-03):** was “界面基于 theopenmodel（MIT）”;
  removed from all pages per user decision 2026-12-03 (see addendum below).
  The MIT license text and this attribution record are kept in the repo.
- **Original copyright headers** in copied source files are kept as-is.

---

## Addendum 2026-12-03 — model engine copy (base to modify, NOT in the site)

- **What:** the theopenmodel model/prediction engine (`lib/model.ts`,
  `lib/elo-live.ts`), copied verbatim from the same fixed commit
  `37eb014e33d0889ee7cc5fe0df6d6402ec331e41` into the football-web working
  tree at `base-model/theopenmodel/` (NOT into this site repo). Per-file
  SHA-256 records: `base-model/theopenmodel/README.md`.
- **Status:** base to modify only. It is NOT in the live site and NOT wired
  into the live prediction pipeline; V1 (`src/model.py`) remains the live
  production model. Any production replacement goes through the frozen
  method-transfer preregistration (new unseen data + GPT approval).
- **Attribution:** same MIT license (full text in `LICENSE`); source and
  commit as above. The site footer attribution ("界面基于 theopenmodel
  （MIT）") is unchanged — the model copy adds no new footer requirement
  because it is not served by the site.
- **Correction to the Step 0 record above:** the "NOT reused" line listed
  `lib/` logic as not reused. That was true for the site at Step 0; the
  model engine is now reused as a modification base in the working tree
  (outside the site repo). The site itself still uses only our own frozen
  JSON contracts for data.

---

## Addendum 2026-12-03 — visible attribution removed from the pages

- **What:** per user decision 2026-12-03, all visible theopenmodel
  attribution was removed from the site pages. The only visible instance
  was the footer line in `app/layout.tsx` ("界面基于 theopenmodel（MIT）。
  仅作足球统计预测展示，不是投注或投资建议。"); it now reads only
  "仅作足球统计预测展示，不是投注或投资建议。" (disclaimer kept).
  Verified: local scratch build (live pred-2026-12-03 data) exit 0,
  12 pages, 0 occurrences of `theopenmodel` / `The Open Model` /
  `界面基于` / `based on` in the built output; golden v11 137/143
  (same 6 v9-bound failures as baseline, no new failure).
- **What stays:** the MIT `LICENSE` (full text) and this `ATTRIBUTION.md`
  remain in the repo — MIT requires the license text to be preserved in
  copies. They are no longer displayed on the pages.
- **Correction to the model addendum above:** its sentence "The site
  footer attribution … is unchanged" was true when written earlier on
  2026-12-03; the footer line was removed later the same day by this
  decision. The model copy itself still adds no footer requirement
  (it is not served by the site).
