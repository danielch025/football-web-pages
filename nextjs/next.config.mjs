/** @type {import('next').NextConfig} */
// Copied from theopenmodel base (commit 37eb014e) and adapted for Step 0:
// basePath "/football-web-pages" added per r2 §1.1 (production site has no custom
// domain; canonical address https://danielch025.github.io/football-web-pages/).
// If the Pages path ever changes, basePath must change with it and the canonical
// URL must be re-verified (r2 §1.1); do not change it silently.
export default {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: "/football-web-pages",
};
