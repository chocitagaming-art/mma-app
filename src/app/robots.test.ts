import { describe, expect, it } from "vitest";

import robots, { BLOCKED_SEO_CRAWLERS } from "./robots";

// Why this exists: on 31-oct-2026 a sample of 10,000 CDN requests showed
// AhrefsBot alone at 32.4 % of the traffic. MMA and DEVAS share 1 M CDN
// requests a month on Vercel Pro and the cycle ending 13-nov was on track to
// finish at ~0.83-0.94 M: going over moves the team to the next tier (+20 $/mo).
// SEO-tool crawlers bring no visitors, so robots.txt turns them away while
// search engines (Google, Bing) keep full access.

type Rule = { userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[] };

const rulesOf = (): Rule[] => {
  const r = robots().rules;
  return Array.isArray(r) ? r : [r];
};

const agentsOf = (rule: Rule): string[] =>
  rule.userAgent === undefined ? [] : Array.isArray(rule.userAgent) ? rule.userAgent : [rule.userAgent];

const asList = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// Mimics how a crawler picks its group: the most specific user-agent match
// wins, "*" only applies when no named group matches (RFC 9309, 2.2.1).
const ruleFor = (ua: string): Rule | undefined => {
  const rules = rulesOf();
  const named = rules.find((r) => agentsOf(r).some((a) => a !== "*" && ua.toLowerCase().includes(a.toLowerCase())));
  return named ?? rules.find((r) => agentsOf(r).includes("*"));
};

describe("robots.txt", () => {
  it.each([
    "AhrefsBot",
    "AhrefsSiteAudit",
    "SemrushBot",
    "MJ12bot",
    "DotBot",
    "Bytespider",
    "BLEXBot",
    "DataForSeoBot",
  ])("turns %s away from the whole site", (ua) => {
    const rule = ruleFor(`Mozilla/5.0 (compatible; ${ua}/7.0; +https://example.com/bot)`);
    expect(rule, `${ua} matched no group`).toBeDefined();
    expect(agentsOf(rule!)).not.toContain("*");
    expect(asList(rule!.disallow)).toContain("/");
    expect(asList(rule!.allow)).toEqual([]);
  });

  it.each(["Googlebot", "Googlebot-Image", "Bingbot", "DuckDuckBot", "Applebot"])(
    "lets the search engine %s crawl everything",
    (ua) => {
      const rule = ruleFor(`Mozilla/5.0 (compatible; ${ua}/2.1)`);
      expect(rule).toBeDefined();
      expect(agentsOf(rule!)).toContain("*");
      expect(asList(rule!.allow)).toContain("/");
      expect(asList(rule!.disallow)).toEqual([]);
    },
  );

  it("keeps a plain allow-all group for every other crawler", () => {
    const star = rulesOf().filter((r) => agentsOf(r).includes("*"));
    expect(star).toHaveLength(1);
    expect(asList(star[0].allow)).toEqual(["/"]);
  });

  it("never blocks a search engine or a link-preview bot by accident", () => {
    // Search engines plus the bots that draw link previews when someone shares
    // a page (WhatsApp, Telegram, X…). Checked both ways: a crawler matches its
    // token as a case-insensitive substring of its own user-agent.
    const friends = [
      "googlebot", "googlebot-image", "storebot-google", "adsbot-google", "bingbot", "bingpreview",
      "duckduckbot", "applebot", "yandexbot", "baiduspider",
      "facebookexternalhit", "twitterbot", "slackbot", "whatsapp", "telegrambot", "linkedinbot",
      "discordbot", "pinterestbot", "chrome-lighthouse",
    ];
    for (const blocked of BLOCKED_SEO_CRAWLERS) {
      const token = blocked.toLowerCase();
      for (const friend of friends) {
        expect(friend.includes(token), `${blocked} would also match ${friend}`).toBe(false);
        expect(token.includes(friend), `${friend} would also match ${blocked}`).toBe(false);
      }
    }
  });

  it("still points to the sitemap", () => {
    expect(robots().sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
