import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// lib/ufc-tv.ts builds its caches with unstable_cache on load: outside Next it
// is a plain pass-through (as in lib/live-embed-callsites.test.ts).
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { Videos } from "@/components/home/home-live-slot";
import { UfcTv } from "@/components/home/ufc-tv";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";
import { UFC_YOUTUBE_CHANNEL_URL, type LiveCandidate } from "@/lib/ufc-tv";

// portada-vids (1-dic-2026, final/v2/portada.html §6): «Vídeos» is a grid of
// two TVs, UFC TV inside its frame (.tv.tv--live) and the card of the UFC's
// official channel (.tv--canal). h-7 (2-dic, «Rótulo de retransmisión»): no
// strip above the player; the broadcast band goes UNDER it, never over it
// (YouTube: nothing in front of the player), and it never invents a label:
// «En directo» in red only for a real live, «Estreno» or «Vídeo» in grey.

const pintar = (nodo: ReactNode) => renderToStaticMarkup(createElement(PlaybackTurnProvider, null, nodo));

const DIRECTO: LiveCandidate = {
  videoId: "z1PhY6ix2XY",
  title: "UFC 332 Prelims LIVE",
  channel: "ufc",
  liveBroadcastContent: "live",
  scheduledStartTime: null,
  actualStartTime: null,
  actualEndTime: null,
  duration: "P0D",
  embeddable: true,
  madeForKids: false,
  regionRestriction: null,
  ageRestricted: false,
};
const ESTRENO: LiveCandidate = { ...DIRECTO, duration: "PT12M3S" };
const BUCLE = ["eolk1_qxI28", "NcCPNVPx3O4"];

const bucle = () => pintar(UfcTv({ mode: "loop", ids: BUCLE, channels: ["ufc"] }));

/** The band: its class list, the tag's text, the h3's text and where it starts. */
function banda(html: string): { cls: string; tag: string; heading: string; source: string; start: number } | null {
  const m = /<div class="(bcast[^"]*)"><span class="bcast__tag">([\s\S]*?)<\/span><div class="bcast__txt"><h3 class="bcast__t">([\s\S]*?)<\/h3><p class="bcast__s">([\s\S]*?)<\/p>/.exec(
    html,
  );
  if (!m) return null;
  const text = (s: string) => s.replace(/<[^>]+>/g, "");
  return { cls: m[1], tag: text(m[2]), heading: text(m[3]), source: text(m[4]), start: m.index };
}

describe("UfcTv inside its frame", () => {
  it("the loop paints .tv.tv--live, the player and the band «Vídeo» under it, grey, with an h3", () => {
    const html = bucle();
    expect(html).toMatch(/^<section class="tv tv--live air"[^>]*data-ufc-tv="loop"/);
    const b = banda(html)!;
    expect(b, "no band").not.toBeNull();
    expect(b.cls).toBe("bcast");
    expect(b.tag).toBe("Vídeo");
    expect(b.heading).toBe("UFC TV: Peleas completas en bucle");
    expect(b.source).toBe("UFC TV · Peleas completas del canal oficial de la UFC, en bucle (fuente YouTube)");
  });

  // portada-14 (14-dic-2026): the mock-up's corner plate, like the channel card's, and no «Toca para ver».
  it("the still video carries its label on a plate, like the channel's card, and no visible hint", () => {
    const html = bucle();
    const visible = html.replace(/<[^>]+>/g, "|");
    expect(html).toMatch(/<span class="plate plate--dim tv__bug">(<svg[\s\S]*?<\/svg>)?UFC TV · Peleas completas<\/span>/);
    expect(visible).not.toContain("Toca para");
    // the button still says what it does to a screen reader
    expect(html).toContain('aria-label="Toca para ver. UFC TV · Peleas completas"');
  });

  it("no strip above the player: no title line, no pulsing chip", () => {
    const html = bucle();
    for (const old of ["tv__head", "tv__title", "tv__src", "live-dot"]) {
      expect(html, old).not.toContain(old);
    }
    expect(pintar(UfcTv({ mode: "live", video: DIRECTO }))).not.toContain("live-dot");
  });

  it("the band goes AFTER the player and outside it (not a descendant of [data-turn])", () => {
    const html = bucle();
    const turno = html.indexOf("data-turn=");
    expect(turno).toBeGreaterThan(-1);
    const b = banda(html)!;
    expect(b.start).toBeGreaterThan(turno);
    // The turn's box has closed before the band opens: the band's div is a
    // sibling of the player's wrapper inside .bcast-wrap.
    expect(html).toMatch(/<div class="bcast-wrap" data-broadcast-state="video"><div [^>]*data-turn="tv-bucle"[\s\S]*<\/div><div class="bcast-q"><div class="bcast">/);
  });

  it("a real live: the red tag «En directo»; a premiere: grey «Estreno»; the loop never «En directo»", () => {
    const vivo = banda(pintar(UfcTv({ mode: "live", video: DIRECTO })))!;
    expect(vivo.cls).toBe("bcast bcast--live");
    expect(vivo.tag).toBe("En directo");
    const estreno = pintar(UfcTv({ mode: "live", video: ESTRENO }));
    expect(banda(estreno)!.cls).toBe("bcast");
    expect(banda(estreno)!.tag).toBe("Estreno");
    expect(estreno).not.toContain("En directo");
    expect(estreno).not.toContain("bcast--live");
    expect(bucle()).not.toContain("En directo");
    expect(bucle()).not.toContain("Estreno");
  });

  it("the live keeps its real title and its channel, in the band", () => {
    const b = banda(pintar(UfcTv({ mode: "live", video: DIRECTO })))!;
    expect(b.heading).toBe("UFC TV: UFC 332 Prelims LIVE");
    expect(b.source).toBe("UFC TV · Canal oficial de la UFC (fuente YouTube)");
  });

  it("no column of its own: the TV takes its cell's width (EventLiveEmbed keeps the home column)", () => {
    const html = bucle();
    expect(html).not.toContain(LIVE_PLAYER_COLUMN.home);
    expect(html).not.toMatch(/\bmax-w-/);
  });
});

describe("Videos («Vídeos» of the home)", () => {
  const html = renderToStaticMarkup(
    createElement(Videos, null, createElement("section", { "data-ufc-tv": "loop" }, "TV")),
  );

  it("keeps data-home-videos, the h2 «Vídeos» and its meta with the link to Tendencias", () => {
    expect(html).toMatch(/^<div data-home-videos="" class="vids hvids">/);
    expect(html).toContain('<h2 class="rotulo__t">Vídeos</h2>');
    expect(html).toContain('href="/tendencias?tipo=videos"');
  });

  it("the TV first and then the channel's card, both in .vids__grid", () => {
    const grid = html.indexOf('class="vids__grid"');
    const tv = html.indexOf("data-ufc-tv");
    const canal = html.indexOf("tv--canal");
    expect(grid).toBeGreaterThan(-1);
    expect(tv).toBeGreaterThan(grid);
    expect(canal).toBeGreaterThan(tv);
  });

  it("the card is a.tv.tv--canal to the UFC's channel, in another tab, with «Ver el canal»", () => {
    expect(UFC_YOUTUBE_CHANNEL_URL).toBe("https://www.youtube.com/@UFC");
    const tag = /<a [^>]*class="tv tv--canal air"[^>]*>/.exec(html)?.[0];
    expect(tag, "no channel card").toBeDefined();
    expect(tag).toContain('href="https://www.youtube.com/@UFC"');
    expect(tag).toContain('target="_blank"');
    expect(tag).toMatch(/rel="[^"]*\bnoopener\b/);
    expect(html).toContain("Canal oficial de la UFC");
    expect(html).toContain("Careos, pesajes y resúmenes de cada velada.");
    expect(html).toMatch(/<span class="tv__go">Ver el canal<svg class="ico"/);
  });
});

describe("the CSS of «Vídeos» (app/portada-feed.css)", () => {
  const css = readFileSync(fileURLToPath(new URL("../../app/portada-feed.css", import.meta.url)), "utf8");
  it("the two TVs side by side, 1.6fr/1fr, and one column from 900 px down", () => {
    expect(css).toMatch(/\.hvids \.vids__grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.6fr\)\s+minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@media \(max-width: 900px\)\s*\{[\s\S]*\.hvids \.vids__grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
  it("the backgrounds are the site's own photos: the cage for UFC TV (from 901 px), the arena for the channel", () => {
    expect(css).toMatch(/@media \(min-width: 901px\)\s*\{\s*\.hvids \.tv--live\s*\{[^}]*var\(--img-frente\)/);
    expect(css).toMatch(/\.hvids \.tv--canal\s*\{[^}]*var\(--img-pabellon\)/);
  });
  it("the plate of UFC TV is NOT laid over the player (only the channel's card puts it on top)", () => {
    expect(css).not.toMatch(/\.hvids \.tv--live \.tv__bug\s*\{[^}]*position:\s*absolute/);
    expect(css).not.toMatch(/\.hvids \.tv__bug\s*\{[^}]*position:\s*absolute/);
  });
  it("UFC TV keeps its player at the top of the TV: a two-line title must not lift it (Codex, 3-dic)", () => {
    // With justify-content:center, any spare height in the cell is split above
    // and below: a taller band (a two-line title) eats some of it and the
    // player moves up, out of line with the channel's card next to it.
    const rule = /\.hvids \.tv--live\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule, "no .hvids .tv--live rule found").toMatch(/display:\s*flex/);
    expect(rule).not.toMatch(/justify-content:\s*center/);
    expect(rule).toMatch(/justify-content:\s*flex-start/);
  });
});

/** `css` without its `@media (min-width: 901px) { … }` blocks, and those blocks' bodies. */
function splitDesktop(css: string): { rest: string; desktop: string } {
  let rest = css;
  let desktop = "";
  for (;;) {
    const at = rest.search(/@media \(min-width: 901px\)\s*\{/);
    if (at < 0) return { rest, desktop };
    const open = rest.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < rest.length; end++) {
      if (rest[end] === "{") depth++;
      else if (rest[end] === "}" && --depth === 0) break;
    }
    desktop += rest.slice(open + 1, end);
    rest = rest.slice(0, at) + rest.slice(end + 1);
  }
}

describe("the TV frame does not cost a phone a photo", () => {
  it(".tv--live paints the cage photo only from 901 px up (121 KB under a 90 % veil)", () => {
    // A CSS background is fetched as soon as its box is laid out, on screen or
    // not: the cage photo under .tv--live cost every visit to the home 121 KB
    // (also on a phone) to show through at 10 %, and it is the same photo the
    // footer stopped fetching on 30-nov (e2e/carga-ligera.spec.ts, .is-far).
    // Same rule the owner chose for the results box (decision 9 of 1-dic: the
    // photo only from 901 px). The channel's card keeps its arena photo.
    const css = readFileSync(fileURLToPath(new URL("../../app/portada-feed.css", import.meta.url)), "utf8");
    const { rest, desktop } = splitDesktop(css);
    const rules = [...rest.matchAll(/([^{}]*\.tv--live[^{}]*)\{([^{}]*)\}/g)];
    expect(rules.length, "no .tv--live rule found").toBeGreaterThan(0);
    for (const [, selector, body] of rules) {
      expect(body, `${selector.trim()} paints a picture below 901 px`).not.toMatch(/url\(|var\(--img-/);
    }
    expect(desktop).toMatch(/\.hvids \.tv--live\s*\{[^}]*background-image:\s*var\(--img-frente\)/);
  });
});
