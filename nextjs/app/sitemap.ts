// Step 0 template — completed in Step 9 (adds only frozen on-sale single-match
// slugs; never lists the base /best-bets/ or /clearest-calls/ routes, which we
// do not migrate, r2 §4.2). URLs use our Pages project address (r2 §1.1).
import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE = "https://danielch025.github.io/football-web-pages";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1, lastModified: now },
    { url: `${SITE}/matches/`, changeFrequency: "daily", priority: 0.9, lastModified: now },
    { url: `${SITE}/match/`, changeFrequency: "daily", priority: 0.9, lastModified: now },
    { url: `${SITE}/picks/`, changeFrequency: "daily", priority: 0.8, lastModified: now },
    { url: `${SITE}/history/`, changeFrequency: "daily", priority: 0.7, lastModified: now },
    { url: `${SITE}/model/`, changeFrequency: "weekly", priority: 0.7 },
  ];
}
