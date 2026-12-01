import { SITE_URL as SITE } from "@/lib/site-url";

// The text of /robots.txt (served by app/robots.txt/route.ts). It is written
// by hand and not with Next's MetadataRoute.Robots because that type only
// knows userAgent/allow/disallow/crawlDelay: it cannot write the
// Content-Signal line nor the comment with the reservation of rights.
//
// Each token is matched by crawlers against their own user-agent, so a token
// must never be a piece of the name of a search engine, an AI search bot or a
// link-preview bot (robots.test.ts checks it both ways).

// Crawlers of SEO tools (backlink indexes, rank trackers) and ByteDance's
// scraper. They bring no visitors and, on 31-oct-2026, AhrefsBot alone was
// 32.4 % of a 10,000-request sample of our CDN traffic: MMA and DEVAS share
// 1 M CDN requests a month on Vercel Pro, and going over moves the team to the
// next tier.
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

// Crawlers that collect pages to TRAIN AI models (u-bots, owner's decision of
// 1-dic-2026). They send nobody back. Google-Extended and Applebot-Extended are
// not crawlers but control tokens: Googlebot and Applebot read them to leave
// our pages out of training while still crawling for search. Amazonbot is here
// on purpose: Amazon says it may train on what it crawls, and it brings no
// visitors to a site in Spanish. Bytespider is already in the SEO group.
// Robots that ignore robots.txt are stopped by Vercel's firewall (AI Crawlers =
// Deny), not by this file.
//
// NOT here, on purpose: AI search engines and the fetchers that act for one
// person (OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User,
// Claude-SearchBot, Claude-User, DuckAssistBot, MistralAI-User, YouBot). They
// answer with a link to us and go through "*".
export const BLOCKED_AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "Claude-Web",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Meta-ExternalAgent",
  "FacebookBot",
  "cohere-ai",
  "cohere-training-data-crawler",
  "Diffbot",
  "Amazonbot",
  "Omgilibot",
  "Omgili",
  "Webzio-Extended",
  "ImagesiftBot",
  "Timpibot",
  "PanguBot",
  "AI2Bot",
  "Ai2Bot-Dolma",
  "img2dataset",
  "Kangaroo Bot",
] as const;

// Cloudflare's Content Signals Policy (contentsignals.org): search engines may
// index us, AI may use a page to answer a person (with a link), and nobody may
// train on it.
export const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=no";

// The comment is in Spanish: it is what a person reads at /robots.txt.
const RESERVATION = [
  "# MMA Status",
  "#",
  "# Reserva expresa de derechos: conforme al artículo 4, apartado 3, de la",
  "# Directiva (UE) 2019/790, el titular se reserva el uso de los contenidos de",
  "# este sitio para la minería de textos y datos, incluido el entrenamiento de",
  "# modelos de inteligencia artificial.",
  "#",
  "# Content-Signal: search = indexar para un buscador; ai-input = usar una",
  "# página para responder a una persona, con enlace; ai-train = entrenar o",
  "# ajustar un modelo de IA.",
];

const group = (agents: readonly string[], rules: string[]) => [...agents.map((ua) => `User-Agent: ${ua}`), ...rules];

export function robotsTxt(): string {
  // The blocked groups go FIRST: RFC 9309 says order does not matter, but a
  // home-made parser that stops at the first matching group still gets it right.
  const blocks = [
    RESERVATION,
    group(BLOCKED_SEO_CRAWLERS, ["Disallow: /"]),
    group(BLOCKED_AI_TRAINING_CRAWLERS, ["Disallow: /"]),
    group(["*"], [`Content-Signal: ${CONTENT_SIGNAL}`, "Allow: /"]),
    [`Host: ${SITE}`, `Sitemap: ${SITE}/sitemap.xml`],
  ];
  return blocks.map((b) => b.join("\n")).join("\n\n") + "\n";
}
