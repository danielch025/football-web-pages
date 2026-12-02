# Step 0 — reuse / exclusion / deletion lists

Base commit: `37eb014e33d0889ee7cc5fe0df6d6402ec331e41` (verified clean before
copying; still clean after). All SHA-256 values below were computed from the
copied files and cross-checked against the base originals (16/16 match).

## Reused verbatim (16 files)

### Components — direct reuse (2)

| File | SHA-256 |
|---|---|
| app/components/CountUp.tsx | 0d04ccc012d4139f0ddc3f929c09bd96eeba7126203ef465c4ad0c9dee997631 |
| app/components/ScrollFx.tsx | fc3b0d9df595d65104e55d3d8cd87cb5459354f0983ecdcd475a4b73b34b142c |

### Components — modified reuse in Steps 2–8, copied verbatim in Step 0 (10)

| File | SHA-256 |
|---|---|
| app/components/LiveClock.tsx | ab76600b7ce36b748643f0b931522b99bcdb61810759aaf6b05b3c8bacdad55a |
| app/components/MatchCard.tsx | 086cc50a8b800ddc701d951bb9d06b9b90e9f5d14fcc0d4e58ff34d15f9f0869 |
| app/components/PortalMatchday.tsx | 9c7a106a6807a772deb6b4a951465118436b7bfbc34dfa5bb0f2aa4af84af28f |
| app/components/LiveTicker.tsx | 97325e3ea0366dc97464c94e0860be8c59a6c8b2e2d31214d95675cdd16ceaa5 |
| app/components/MatchOddsChecker.tsx | cee12b83a0ae4b627a8e5a8b1cadf73fcfa9050cfd50208a79bde5e22d358a18 |
| app/components/ParlayBuilder.tsx | 5769777bc4e794351fce422e7ecb6cd1cdd7f6e8722574bcad0a4f101ad0e39d |
| app/components/CalibrationChart.tsx | b671ed3a479514453ee0edda4b0ca779fe9413c0a6bd3d6e4329fe538c2e3ab8 |
| app/components/Crest.tsx | 00c0d7e7907b6254fd54f6c901fd6adfa617bf2b78b3b6330bc1d4dfe3e77b70 |
| app/components/Kickoff.tsx | 5c7298241040fe7e9723029e6606b387dd1543fd74d38de27edce65e41e6d33f |
| app/components/MainNav.tsx | 8011b599573673866fd1abe2bc11519bf56a0ef33952a16d472c9f73157d0fb5 |

### Other files copied verbatim (4)

| File | SHA-256 |
|---|---|
| app/globals.css (3,441 lines, dark-green + gold theme) | d45bf54a10359540608234e85aa593983ce4ce5ba1c9de1cb9fc0a93230794d9 |
| tsconfig.json | f6c45b018bb65e857354f73bf3282ee39208d00b07f081d9467fed8af020afb5 |
| LICENSE (MIT, Copyright (c) 2026 The Open Model) | 696b73c456cafb5801b2a2616fddd3597d181556d0da60933b65eeca6b2d9c13 |
| public/googlee6ec037890b1d70e.html (GSC file) | 9d2f24c537449ddcefa71893e132b5a817d971727e4e399f30e0c3c3c205cfe8 |

Note on the GSC file: it is kept byte-identical so it reaches `out/` intact,
but it verifies the base's Search Console asset, not ours (see
THIRD_PARTY_NOTICES.md and erratum E3).

## Adapted (not verbatim)

| File | What changed vs base |
|---|---|
| next.config.mjs | Added `basePath: "/football-web-pages"` (r2 §1.1); rest identical |
| app/layout.tsx | SITE URL, zh-CN, title/description, Umami removed, snapshot link removed, footer replaced with our six pages + “界面基于 theopenmodel（MIT）”; MainNav rendered without snapshot props. Full list in the file header. Step 2 finalises the shell. |
| package.json | Rewritten: next 15.5.29, react/react-dom 19.0.9, sharp 0.35.6 (+overrides); removed three.js deps, wrangler, tsx, and all data scripts incl. prebuild. See STEP0_VERSIONS.md. |

## New Step 0 files (our own, not base code)

- `app/page.tsx` — placeholder homepage (no predictions, no fixtures).
- `lib/fixtures.ts` — Fixture/League/ClubRow type shapes only.
- `lib/record.ts` — CalibBin type only.
- `lib/data.ts` — `logoFor` stub returning `undefined` (text fallback; no API-Sports).
- `lib/model.ts` — `matchProb` stub that throws; must never compute predictions.
- `app/robots.ts`, `app/sitemap.ts` — minimal templates (six pages only).
- `ATTRIBUTION.md`, `THIRD_PARTY_NOTICES.md`, `STEP0_VERSIONS.md`,
  `STEP0_REUSE.md` (this file), `STEP0_05_PREP.md`.

## Deferred (2) — NOT copied in Step 0

- MatchExplorer (user self-picks + localStorage; not a six-page requirement)
- LeagueSubnav (no concrete use in Steps 7–8)

## Excluded (21) — NOT copied

ForecastTable, SeasonOutlook, SeasonRaces, LeagueScenarioLab, WhatIfLab,
LeagueTabs, TodayPortal, LiveScores, PortalLiveFeed, PortalNewsFeed, NewsBox,
PortalLeagueRail, NewsletterSignup, MatchPicker, FollowClubButton, MyClubsBar,
Hero3D, Hero3DLoader, LiveSim, ForecastPulse, FootballDesk.

Arithmetic check: 35 = 12 reused + 2 deferred + 21 excluded. ✓

## Deleted / not copied from the base

- `data/` (base datasets, ~30M) and `public/data/` (base JSON/CSV).
- `public/images/` (base images; Crest uses text fallback in Step 0).
- `scripts/` (ClubElo / API-Football / RSS / news / snapshot fetchers).
- `worker.js`, `wrangler.jsonc` (Cloudflare deployment; deleted per r2 §7.2).
- `lib/` logic except the four placeholder shims above.
- All other base routes (34 `page.tsx` routes) and base `app/data/`.
- `node_modules/` (fresh `npm install` in Step 0; not copied).
- Dependencies NOT installed: `@react-three/drei`, `@react-three/fiber`,
  `@react-three/postprocessing`, `three` (only needed by the excluded
  dead-code Hero3D set), `wrangler`, `tsx`.

---

## 更正记录（2026-12-02，父代理复核时发现并修正）

- 原文“17/17 match”“Reused verbatim (17 files)”与“Other files copied verbatim (5)”计数有误：逐字复用文件实为 **16 个**（12 个组件 + globals.css + tsconfig.json + LICENSE + GSC 文件），“其他文件”一节实为 4 个。已逐文件核对：16/16 SHA 与底座原件一致，内容无问题，仅计数错误。
