import { describe, expect, it } from "vitest";

import {
  BLOCKED_AI_TRAINING_CRAWLERS,
  BLOCKED_SEO_CRAWLERS,
  CONTENT_SIGNAL,
  robotsTxt,
} from "./robots";

// Why this exists:
// · SEO crawlers: on 31-oct-2026 a sample of 10,000 CDN requests showed
//   AhrefsBot alone at 32.4 % of the traffic. MMA and DEVAS share 1 M CDN
//   requests a month on Vercel Pro and going over moves the team to the next
//   tier (+20 $/mo). They bring no visitors.
// · AI training crawlers (u-bots, 1-dic-2026, owner's decision): they take the
//   content to train models and send nobody back. They are turned away, with
//   the express reservation of rights of art. 4 of Directive (EU) 2019/790 and
//   a Content-Signal of ai-train=no. AI SEARCH bots and the fetchers that act
//   for a person (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot…)
//   do bring visitors with a link, so they keep full access through "*".
// The test reads the TEXT that is served, not an object: Content-Signal is a
// line Next's MetadataRoute.Robots cannot write.

type Group = { agents: string[]; lines: string[] };

const linesOf = (txt: string) =>
  txt
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/#.*$/, "").trim())
    .filter(Boolean);

const field = (line: string) => line.slice(0, line.indexOf(":")).trim().toLowerCase();
const value = (line: string) => line.slice(line.indexOf(":") + 1).trim();

// RFC 9309, 2.1: a group is one or more user-agent lines followed by rules.
// Sitemap (and the non-standard Host) are not part of any group.
const groupsOf = (txt: string): Group[] => {
  const groups: Group[] = [];
  let current: Group | null = null;
  for (const line of linesOf(txt)) {
    const key = field(line);
    if (key === "sitemap" || key === "host") continue;
    if (key === "user-agent") {
      if (!current || current.lines.length > 0) {
        current = { agents: [], lines: [] };
        groups.push(current);
      }
      current.agents.push(value(line));
    } else if (current) {
      current.lines.push(line);
    }
  }
  return groups;
};

const rulesOf = (g: Group, rule: string) => g.lines.filter((l) => field(l) === rule).map(value);

// Mimics how a crawler picks its group, conservatively: a named token matches
// when it is a case-insensitive substring of the user-agent (stricter than
// RFC 9309's product-token match, so a clash is caught here before a real
// crawler sees it); "*" only applies when no named group matches.
const groupFor = (ua: string): Group | undefined => {
  const groups = groupsOf(robotsTxt());
  const named = groups.find((g) => g.agents.some((a) => a !== "*" && ua.toLowerCase().includes(a.toLowerCase())));
  return named ?? groups.find((g) => g.agents.includes("*"));
};

const expectTurnedAway = (ua: string, name: string) => {
  const g = groupFor(ua);
  expect(g, `${name} matched no group`).toBeDefined();
  expect(g!.agents, `${name} fell into "*"`).not.toContain("*");
  expect(rulesOf(g!, "disallow")).toContain("/");
  expect(rulesOf(g!, "allow")).toEqual([]);
};

const expectWelcome = (ua: string, name: string) => {
  const g = groupFor(ua);
  expect(g, `${name} matched no group`).toBeDefined();
  expect(g!.agents, `${name} has a group of its own`).toContain("*");
  expect(rulesOf(g!, "allow")).toContain("/");
  expect(rulesOf(g!, "disallow")).toEqual([]);
};

const SEO = [
  "AhrefsBot",
  "AhrefsSiteAudit",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "Bytespider",
  "BLEXBot",
  "DataForSeoBot",
];

// AI training crawlers, with the user-agent they really send where it is
// published. Google-Extended and Applebot-Extended send none: they are control
// tokens read by Googlebot and Applebot, so a synthetic one stands in.
const TRAINING: [string, string][] = [
  ["GPTBot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot"],
  ["ClaudeBot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)"],
  ["anthropic-ai", "Mozilla/5.0 (compatible; anthropic-ai/1.0)"],
  ["Claude-Web", "Mozilla/5.0 (compatible; Claude-Web/1.0)"],
  ["Google-Extended", "Google-Extended"],
  ["Applebot-Extended", "Applebot-Extended"],
  ["CCBot", "CCBot/2.0 (https://commoncrawl.org/faq/)"],
  ["Meta-ExternalAgent", "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)"],
  ["FacebookBot", "Mozilla/5.0 (compatible; FacebookBot/1.0; +https://developers.facebook.com/docs/sharing/webmasters/facebookbot/)"],
  ["cohere-ai", "Mozilla/5.0 (compatible; cohere-ai/1.0)"],
  ["cohere-training-data-crawler", "cohere-training-data-crawler/1.0"],
  ["Diffbot", "Mozilla/5.0 (compatible; Diffbot/0.1; +http://www.diffbot.com)"],
  [
    "Amazonbot",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 (Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)",
  ],
  ["Omgilibot", "Mozilla/5.0 (compatible; Omgilibot/0.4)"],
  ["Omgili", "Omgili/0.5 +http://omgili.com"],
  ["Webzio-Extended", "Webzio-Extended"],
  ["ImagesiftBot", "Mozilla/5.0 (compatible; ImagesiftBot; +imagesift.com)"],
  ["Timpibot", "Timpibot/0.9 (+http://www.timpi.io)"],
  ["PanguBot", "Mozilla/5.0 (compatible; PanguBot/1.0)"],
  ["AI2Bot", "Mozilla/5.0 (compatible) AI2Bot (+https://www.allenai.org/crawler)"],
  ["Ai2Bot-Dolma", "Ai2Bot-Dolma (+https://www.allenai.org/crawler)"],
  ["img2dataset", "img2dataset"],
  ["Kangaroo Bot", "Mozilla/5.0 (compatible; Kangaroo Bot/1.0)"],
];

// AI search engines and the fetchers that act for one person: they answer
// with a link to us. They are NOT named in robots.txt and go through "*".
const AI_SEARCH: [string, string][] = [
  ["OAI-SearchBot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot"],
  ["ChatGPT-User", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"],
  ["PerplexityBot", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)"],
  ["Perplexity-User", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)"],
  ["Claude-SearchBot", "Mozilla/5.0 (compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)"],
  ["Claude-User", "Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)"],
  ["DuckAssistBot", "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)"],
  ["MistralAI-User", "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)"],
  ["YouBot", "Mozilla/5.0 (compatible; YouBot (+http://www.you.com))"],
];

describe("robots.txt", () => {
  it.each(SEO)("turns the SEO crawler %s away from the whole site", (ua) => {
    expectTurnedAway(`Mozilla/5.0 (compatible; ${ua}/7.0; +https://example.com/bot)`, ua);
  });

  it.each(TRAINING)("turns the AI training crawler %s away from the whole site", (name, ua) => {
    expectTurnedAway(ua, name);
  });

  it("names every training crawler of the list (and only those) in its blocked group", () => {
    expect([...BLOCKED_AI_TRAINING_CRAWLERS].sort()).toEqual(TRAINING.map(([n]) => n).sort());
  });

  it.each(["Googlebot", "Googlebot-Image", "Bingbot", "DuckDuckBot", "Applebot"])(
    "lets the search engine %s crawl everything",
    (ua) => {
      expectWelcome(`Mozilla/5.0 (compatible; ${ua}/2.1)`, ua);
    },
  );

  it.each(AI_SEARCH)("lets the AI search bot %s in through \"*\"", (name, ua) => {
    expectWelcome(ua, name);
  });

  it("keeps ONE allow-all group for every other crawler, with no Disallow", () => {
    const star = groupsOf(robotsTxt()).filter((g) => g.agents.includes("*"));
    expect(star).toHaveLength(1);
    expect(star[0].agents).toEqual(["*"]);
    expect(rulesOf(star[0], "allow")).toEqual(["/"]);
    expect(rulesOf(star[0], "disallow")).toEqual([]);
  });

  it("signals search=yes, ai-input=yes and ai-train=no in the \"*\" group", () => {
    expect(CONTENT_SIGNAL).toBe("search=yes, ai-input=yes, ai-train=no");
    const star = groupsOf(robotsTxt()).find((g) => g.agents.includes("*"));
    expect(rulesOf(star!, "content-signal")).toEqual([CONTENT_SIGNAL]);
  });

  it("puts the blocked groups before \"*\"", () => {
    // RFC 9309 says order does not matter, but a home-made parser that stops at
    // the first matching group still gets it right.
    const groups = groupsOf(robotsTxt());
    expect(groups.at(-1)!.agents).toEqual(["*"]);
  });

  it("states the reservation of rights of Directive (EU) 2019/790 as a comment", () => {
    const comments = robotsTxt()
      .split("\n")
      .filter((l) => l.startsWith("#"))
      .join("\n");
    expect(comments).toMatch(/2019\/790/);
    expect(comments).toMatch(/art(ículo|\.)\s*4/i);
    // Comments only: no rule may hide in them.
    expect(robotsTxt()).not.toMatch(/^[^#\n]*2019\/790/m);
  });

  it("never blocks a search engine, an AI search bot or a link-preview bot by accident", () => {
    // Checked both ways: a crawler matches its token as a case-insensitive
    // substring of its own user-agent.
    const friends = [
      "googlebot", "googlebot-image", "storebot-google", "adsbot-google", "bingbot", "bingpreview",
      "duckduckbot", "applebot", "yandexbot", "baiduspider",
      "facebookexternalhit", "twitterbot", "slackbot", "whatsapp", "telegrambot", "linkedinbot",
      "discordbot", "pinterestbot", "chrome-lighthouse",
      ...AI_SEARCH.map(([n]) => n.toLowerCase()),
    ];
    // The only allowed clash: Apple's OFFICIAL control token for training is
    // "Applebot-Extended", which contains "applebot". Applebot matches groups
    // by its full product token, so it does not read that group as its own
    // (Apple, "About Applebot"). Google's "Google-Extended" is the same idea
    // and does not even clash.
    const officialControlTokens: Record<string, string> = { "applebot-extended": "applebot" };
    for (const blocked of [...BLOCKED_SEO_CRAWLERS, ...BLOCKED_AI_TRAINING_CRAWLERS]) {
      const token = blocked.toLowerCase();
      for (const friend of friends) {
        expect(friend.includes(token), `${blocked} would also match ${friend}`).toBe(false);
        if (officialControlTokens[token] === friend) continue;
        expect(token.includes(friend), `${friend} would also match ${blocked}`).toBe(false);
      }
    }
  });

  it("still points to the sitemap and the host", () => {
    expect(robotsTxt()).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m);
    expect(robotsTxt()).toMatch(/^Host: https?:\/\/\S+$/m);
  });

  it("ends with a newline and has no CR", () => {
    expect(robotsTxt().endsWith("\n")).toBe(true);
    expect(robotsTxt()).not.toMatch(/\r/);
  });
});
