// Step 9 — sitemap lists only our six pages + frozen on-sale single-match
// slugs (r2 §5 Step 9, §4.2). Never lists the base /best-bets/ or
// /clearest-calls/ routes, which we do not migrate. Slug entries come from
// the frozen fixture list, so with an empty on-sale list the sitemap is
// exactly the six pages; when the first on-sale entry appears, its
// /match/{slug}/ is listed automatically. URLs use our Pages project address
// (r2 §1.1); no custom domain.
import type { MetadataRoute } from "next";
import { getFrozenData } from "../lib/contracts.ts";
import type { Fixture } from "../lib/fixtures.ts";

export const dynamic = "force-static";

const SITE = "https://danielch025.github.io/football-web-pages";

function baseEntries(now: Date): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1, lastModified: now },
    { url: `${SITE}/matches/`, changeFrequency: "daily", priority: 0.9, lastModified: now },
    { url: `${SITE}/match/`, changeFrequency: "daily", priority: 0.9, lastModified: now },
    { url: `${SITE}/picks/`, changeFrequency: "daily", priority: 0.8, lastModified: now },
    { url: `${SITE}/history/`, changeFrequency: "daily", priority: 0.7, lastModified: now },
    { url: `${SITE}/model/`, changeFrequency: "weekly", priority: 0.7 },
  ];
}

/**
 * Pure entry builder (unit-tested in step9-checks.ts): six pages first,
 * then one /match/{slug}/ per frozen on-sale fixture, sorted by slug so
 * the output is deterministic. Slugs are URL-encoded — the encoded form is
 * what crawlers see in links (links use encodeURIComponent, see
 * lib/fixtures.ts; GitHub Pages decodes it back to the same file).
 */
export function buildSitemapEntries(
  fixtures: Fixture[],
  now: Date = new Date(),
): MetadataRoute.Sitemap {
  const entries = baseEntries(now);
  const slugs = [...new Set(fixtures.map((f) => f.slug))].sort();
  for (const slug of slugs) {
    entries.push({
      url: `${SITE}/match/${encodeURIComponent(slug)}/`,
      changeFrequency: "daily",
      priority: 0.9,
      lastModified: now,
    });
  }
  return entries;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const { fixtures } = getFrozenData();
  return buildSitemapEntries(fixtures);
}
