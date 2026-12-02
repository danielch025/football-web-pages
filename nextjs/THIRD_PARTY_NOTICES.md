# Third-party notices

This file records the licenses of third-party code, data and assets used (or
deliberately NOT used) by this project. MIT must not be read as covering data,
images or trademarks.

## Code

- **theopenmodel** — MIT License (Copyright (c) 2026 The Open Model).
  Full text: `LICENSE`. Reused files: see `ATTRIBUTION.md` / `STEP0_REUSE.md`.
- **Next.js 15.5.29** — MIT License (Vercel). Installed via npm; license text
  in `node_modules/next/LICENSE` after install.
- **React 19.0.9 / React DOM 19.0.9** — MIT License (Meta). License text in
  `node_modules/react/LICENSE` and `node_modules/react-dom/LICENSE` after install.
- **sharp 0.35.6** — Apache License 2.0. License text in
  `node_modules/sharp/LICENSE` after install.
- **TypeScript / @types/node / @types/react** — dev-only; Apache-2.0 / MIT
  (see their package metadata after install).

## Fonts (Step 0: loaded via next/font/google; localisation is a Step 2 item)

- **Barlow Condensed** — SIL Open Font License 1.1.
- **IBM Plex Mono** — SIL Open Font License 1.1.
- Step 2 localises both via `next/font/local` with pinned font-file SHAs and
  keeps the corresponding OFL license files here. Until then, no font files
  are bundled in this repository.

## Deliberately NOT reused

- **Base data (CC BY 4.0)** — not reused. Our data comes only from our own
  frozen JSON contracts; the base CC BY 4.0 obligation is therefore not
  triggered by this UI-only reuse.
- **API-Sports club crests (`media.api-sports.io`)** — NOT inherited. MIT
  covers code, not API-Sports images or club trademarks. Crest handling:
  own resources with confirmed source and usage rights first, compliant local
  resources second, Chinese team-name text fallback otherwise (r2 §2.2).
  Step 1 builds the 121-team crest map and records each team's source.
- **FlagCDN flags** — not reused; usage conditions to be checked separately
  if ever needed.
- **Base GSC verification file** (`googlee6ec037890b1d70e.html`) — kept
  byte-identical in `public/` because the base file must reach `out/` intact,
  BUT it verifies the base's Search Console asset, not ours. Our own asset
  verification uses our own property-specific HTML file (Step 10); never
  assume the base token verifies our site (r2 §7.2 + erratum E3).
