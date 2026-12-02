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

import { EventLiveEmbed } from "@/components/event-live-embed";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";

// h-7, option 2 «Rótulo de retransmisión» (the owner, 2-dic): the event's
// broadcast (home, /en-vivo, the event page) gets the band UNDER the player.
// The red tag only for a real live; the player first, so on /en-vivo it stays
// where the skeleton reserved it (P0-4).

const pintar = (nodo: ReactNode) => renderToStaticMarkup(createElement(PlaybackTurnProvider, null, nodo));
const evento = (props: Partial<Parameters<typeof EventLiveEmbed>[0]> = {}) =>
  pintar(
    EventLiveEmbed({
      videoId: "qM-h-OudTqM",
      videoTitle: "UFC 330 | Previa del Evento ¡EN VIVO!",
      channel: "ufc-es",
      eventName: "UFC 330",
      ...props,
    }),
  );

const tagOf = (html: string) => /<span class="bcast__tag">([\s\S]*?)<\/span>/.exec(html)?.[1].replace(/<[^>]+>/g, "");

describe("EventLiveEmbed with the broadcast band", () => {
  it("the player first, then the band: nothing of the band above or inside [data-turn]", () => {
    const html = evento();
    const turno = html.indexOf('data-turn="evento"');
    const band = html.search(/<div class="bcast( bcast--live)?">/);
    const wrap = html.indexOf('<div class="bcast-wrap"');
    expect(turno).toBeGreaterThan(-1);
    expect(wrap).toBeGreaterThan(-1);
    expect(wrap).toBeLessThan(turno);
    expect(band).toBeGreaterThan(turno);
    // The old labels above the player are gone (the band has them now).
    const before = html.slice(0, turno);
    expect(before).not.toMatch(/<h2|<p\b/);
    expect(before).not.toContain("Retransmisión oficial");
  });

  it("the heading keeps the block's name, «Retransmisión oficial», for a screen reader, with the real title", () => {
    const html = evento();
    expect(html).toMatch(
      /<h2 class="bcast__t"><span class="sr-only">Retransmisión oficial: <\/span>UFC 330 \| Previa del Evento ¡EN VIVO!<\/h2>/,
    );
    expect(html).toContain(
      '<p class="bcast__s"><b>Retransmisión oficial</b> · En abierto en el canal oficial de UFC Español (fuente YouTube)</p>',
    );
  });

  it("no state given → grey «Vídeo»: a title saying «¡EN VIVO!» is not enough", () => {
    const html = evento();
    expect(tagOf(html)).toBe("Vídeo");
    expect(html).toContain('<div class="bcast">');
    expect(html).not.toContain("bcast--live");
    expect(html).not.toContain("En directo<");
  });

  it("a real live (state live) → the red tag «En directo», with its square light", () => {
    const html = evento({ state: "live" });
    expect(html).toContain('<div class="bcast bcast--live">');
    expect(html).toContain('<span class="bcast__tag"><i aria-hidden="true"></i>En directo</span>');
  });

  it("a replay → grey «Repetición», and the title does not say the state twice", () => {
    const html = evento({
      state: "replay",
      videoTitle: "UFC Fight Night: Prochazka vs. Stirling · En directo (repetición)",
      channel: null,
    });
    expect(tagOf(html)).toBe("Repetición");
    expect(html).not.toContain("bcast--live");
    expect(html).toMatch(/<span class="sr-only">Retransmisión oficial: <\/span>UFC Fight Night: Prochazka vs\. Stirling<\/h2>/);
    // The iframe's accessible name keeps the whole title.
    expect(html).toContain("En abierto en el canal oficial de la UFC (fuente YouTube)");
  });

  it("the same gates as before: no title or the event over → nothing", () => {
    expect(EventLiveEmbed({ videoId: "qM-h-OudTqM", videoTitle: null, eventName: "UFC 330", state: "live" })).toBeNull();
    expect(
      EventLiveEmbed({ videoId: "qM-h-OudTqM", videoTitle: "x", eventName: "UFC 330", state: "live", eventOver: true }),
    ).toBeNull();
  });
});

describe("broadcast-band.css", () => {
  const css = readFileSync(fileURLToPath(new URL("./broadcast-band.css", import.meta.url)), "utf8");
  const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{[^{}]*\}/g)].flatMap((m) =>
    m[1].split(",").map((s) => s.trim()),
  );

  it("every rule hangs from .bcast-wrap (the CSS stays loaded after a client navigation)", () => {
    expect(selectors.length).toBeGreaterThan(5);
    for (const sel of selectors) expect(sel, sel).toMatch(/^\.bcast-wrap(\s|$)/);
  });

  it("nothing styles the player's box, and nothing moves", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/\[data-turn|iframe/);
    expect(rules).not.toMatch(/transition|animation/);
  });

  it("red only on the live tag and line", () => {
    const red = selectors.filter((sel) => {
      const body = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      return /tally/.test(body);
    });
    expect(red.sort()).toEqual([".bcast-wrap .bcast--live", ".bcast-wrap .bcast--live .bcast__tag"]);
  });
});
