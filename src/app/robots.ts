import type { MetadataRoute } from "next";

import { SITE_URL as SITE } from "@/lib/site-url";

// Crawlers of SEO tools (backlink indexes, rank trackers) and ByteDance's
// scraper. They bring no visitors and, on 31-oct-2026, AhrefsBot alone was
// 32.4 % of a 10,000-request sample of our CDN traffic: MMA and DEVAS share
// 1 M CDN requests a month on Vercel Pro, and going over moves the team to the
// next tier. Search engines (Googlebot, Bingbot, DuckDuckBot, Applebot…) are
// NOT here and keep full access through the "*" group.
// Each token is matched by crawlers as a substring of their user-agent, so a
// token must never be a piece of a search engine's name (robots.test.ts).
export const BLOCKED_SEO_CRAWLERS = [
  "AhrefsBot",
  "AhrefsSiteAudit",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "Bytespider",
  "BLEXBot",
  "DataForSeoBot",
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    // The blocked group goes FIRST: RFC 9309 says order does not matter, but a
    // home-made parser that stops at the first matching group still gets it right.
    rules: [
      { userAgent: [...BLOCKED_SEO_CRAWLERS], disallow: "/" },
      { userAgent: "*", allow: "/" },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
