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
// two TVs, UFC TV inside its frame (.tv.tv--live, with its plate) and the card
// of the UFC's official channel (.tv--canal). The plate is a heading in a strip
// ABOVE the player, never over it (YouTube: nothing in front of the player),
// and it never invents a label: «En directo» or «Estreno» only when it is.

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

/** The plate: the h3 that carries tv__bug, as [opening tag, text]. */
function placa(html: string): { tag: string; text: string; start: number; end: number } | null {
  const m = /<h3 [^>]*class="[^"]*\btv__bug\b[^"]*"[^>]*>([\s\S]*?)<\/h3>/.exec(html);
  if (!m) return null;
  return {
    tag: m[0].slice(0, m[0].indexOf(">") + 1),
    text: m[1].replace(/<[^>]+>/g, ""),
    start: m.index,
    end: m.index + m[0].length,
  };
}

describe("UfcTv inside its frame", () => {
  it("the loop paints .tv.tv--live with the plate «UFC TV · Peleas completas» as a heading", () => {
    const html = bucle();
    expect(html).toMatch(/^<section class="tv tv--live air"[^>]*data-ufc-tv="loop"/);
    const p = placa(html)!;
    expect(p, "no plate").not.toBeNull();
    expect(p.tag).toContain("plate plate--dim tv__bug");
    expect(p.text).toBe("UFC TV · Peleas completas");
  });

  it("the plate goes before the player and outside it (not a descendant of [data-turn])", () => {
    const html = bucle();
    const p = placa(html)!;
    const turno = html.indexOf("data-turn=");
    expect(turno).toBeGreaterThan(-1);
    // The whole heading closes before the player's box opens.
    expect(p.end).toBeLessThan(html.lastIndexOf("<", turno));
  });

  it("a real live says «UFC TV · En directo»; a premiere, «UFC TV · Estreno»; the loop never «En directo»", () => {
    expect(placa(pintar(UfcTv({ mode: "live", video: DIRECTO })))!.text).toBe("UFC TV · En directo");
    const estreno = pintar(UfcTv({ mode: "live", video: ESTRENO }));
    expect(placa(estreno)!.text).toBe("UFC TV · Estreno");
    expect(estreno).not.toContain("En directo");
    expect(bucle()).not.toContain("En directo");
    expect(bucle()).not.toContain("Estreno");
  });

  it("the live keeps its real title and its channel", () => {
    const html = pintar(UfcTv({ mode: "live", video: DIRECTO }));
    expect(html).toContain("UFC 332 Prelims LIVE");
    expect(html).toContain("Canal oficial de la UFC (fuente YouTube)");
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
