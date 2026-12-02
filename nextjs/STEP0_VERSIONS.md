# Step 0 — versions and upgrade plan

## Versions pinned in Step 0 (`package.json`)

| Package | Step 0 version | Rule |
|---|---|---|
| next | 15.5.29 (exact) | 15.x minimum after the 2026-11-03 security release |
| react | 19.0.9 (exact) | Paired with react-dom, same version line, no mixing |
| react-dom | 19.0.9 (exact) | Paired with react, same version line, no mixing |
| sharp | 0.35.6 (exact, direct dep + npm `overrides` pin) | >= 0.35.5 is the security floor; 0.35.6 (2026-11-28) or the latest stable fix version at implementation time is preferred |
| typescript | ^5.6.3 (dev) | Same line as the base |
| @types/node | ^22 (dev) | Same line as the base |
| @types/react | ^19 (dev) | Same line as the base |

Base versions (NOT used): next ^15.0.3, react/react-dom ^19.0.0 — both fall
inside disclosed React Server Components advisory ranges and must not be
frozen as the new site's baseline (r2 §1.3).

## Advisory wording (corrected per GPT final review)

- “11月3日安全发布共涉及7项公告，15.5.29修复其中适用于15.x的3项”
  （16.4.5 的发布记录列出 7 项安全公告；15.5.29 的发布记录列出其中
  适用于 15.x 的 3 项。15.5.29 仍为正确的 15.x 最低安全版本。）
- 16.x current: 16.4.6 (16.4.5 = 2026-11-03 security release; 16.4.6 =
  2026-11-09 bug-fix backport, includes all security fixes).
- 15.x is Maintenance LTS; security updates end **2027-01-31**. 16.x is
  Active LTS. Step 0.5 compares 15.5.29 vs 16.4.6 on compatibility and
  long-term maintenance cost before Step 1.

## Why 15.5.29 for the Step 0 skeleton

Smallest change from the base (15.0.3 → 15.5.29 is a patch-line upgrade;
16.x is a major-line jump, left for separate evaluation in Step 0.5).
If Step 0.5 selects 16.4.6, the skeleton upgrades then; nothing in Step 0
depends on 15.x-only behaviour.

## 16.x upgrade plan (required if 15.5.29 is the final choice)

1. **Owner:** migration executor (Orion) prepares; user gives the final nod
   before the upgrade lands (same approval rule as every other Step).
2. **Planned upgrade date:** before 2027-01-31; proposed target 2026-12-31,
   to be confirmed at the Step 0.5 review (if Step 0.5 selects 16.4.6
   directly, this plan is void).
3. **Compatibility test before upgrading:** Step 0.5 15.5.29-vs-16.4.6
   comparison, clean install + static build + client interaction, then the
   Step 10 golden-test suite (143 items) on the upgraded output.
4. **Rollback if the upgrade fails:** stay on Next.js 15.5.29 (still
   supported until 2027-01-31); revert the upgrade commit on the migration
   branch; the live v9 static site is untouched by any of this.

## Verification rules

- Step 0.5 re-checks all relevant advisories on the implementation day;
  version floors only rise, never fall.
- Lockfile is pinned (`package-lock.json` committed); `npm ls sharp` must
  show 0.35.6 (or newer), never 0.34.x. Checking `package.json` alone is
  not sufficient.
- The base `prebuild` data-pull chain is deleted: `npm run build` here is
  plain `next build` and must never fetch external data.
