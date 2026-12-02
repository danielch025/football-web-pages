// Step 0 template — completed in Step 9 (sitemap/robots list only our six
// pages and on-sale single-match slugs). The sitemap URL uses our Pages
// project address (r2 §1.1); no custom domain.
import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://danielch025.github.io/football-web-pages/sitemap.xml",
  };
}
