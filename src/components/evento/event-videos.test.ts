import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventVideosBand } from "@/components/evento/event-videos-band";
import { EventVideosPlayer } from "@/components/evento/event-videos";
import { buildEventVideos, type EventVideosInput } from "@/lib/event-videos";
import type { EventBout, EventBoutFighter, EventWeighIn } from "@/lib/types";

// [d-6] (8-dic-2026) «Vídeos de la velada» of /eventos/[id]: ONE player (the
// face-off, the press conference and the weigh-in) with its list, and the
// weigh-in table beside its headline (maqueta-d-6: 1.1, 2.2, 3.1, 4.1, 5.2).
// Painted on the server (vitest runs in «node»): the click that switches the
// video and the geometry are e2e/evento-columna.spec.ts and rueda-prensa.spec.ts.

const BASE: EventVideosInput = {
  eventName: "UFC 335: Pereira vs. Ankalaev 3",
  eventDate: "2026-12-12",
  upcoming: false,
  faceoffVideoId: null,
  faceoffVideoTitle: null,
  pressVideoId: null,
  pressVideoTitle: null,
  weighinVideoId: null,
  weighinVideoTitle: null,
  // Thursday 10 Dec 2026 in Madrid (the maqueta's «jueves»).
  today: "2026-12-10",
  hasWeighIns: false,
};
const ALL: EventVideosInput = {
  ...BASE,
  faceoffVideoId: "careo123456",
  faceoffVideoTitle: "UFC 335: Faceoffs",
  pressVideoId: "prensa12345",
  pressVideoTitle: "UFC 335: Pre-Fight Press Conference",
  weighinVideoId: "pesaje12345",
  weighinVideoTitle: "UFC 335 Official Weigh-Ins",
};

function fighter(id: number, name: string): EventBoutFighter {
  return { id, name, nickname: null, headshotUrl: null, nationality: null, wins: 0, losses: 0, draws: 0, rank: null, heightCm: null } as EventBoutFighter;
}
const BOUTS: EventBout[] = [
  {
    fightId: 10,
    weightClass: "Light Heavyweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 5,
    winnerId: null,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: true,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(1, "Alex Pereira"),
    blue: fighter(2, "Magomed Ankalaev"),
  } as EventBout,
];
const WEIGH_INS: EventWeighIn[] = [
  { fightId: 10, fighterId: 1, fighterName: "Alex Pereira", headshotUrl: null, weightLbs: 205, missedWeight: false },
  { fightId: 10, fighterId: 2, fighterName: "Magomed Ankalaev", headshotUrl: null, weightLbs: 204.5, missedWeight: false },
];

const player = (input: EventVideosInput) => renderToStaticMarkup(createElement(EventVideosPlayer, buildEventVideos(input)));

function band(input: EventVideosInput, weighIns: EventWeighIn[] = []) {
  return renderToStaticMarkup(
    createElement(EventVideosBand, {
      videos: buildEventVideos(input),
      weighIns,
      bouts: BOUTS,
      eventDate: input.eventDate,
      sede: "Las Vegas",
    }),
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const buttons = (html: string): string[] => html.match(/<button[^>]*class="src"[\s\S]*?<\/button>/g) ?? [];

describe("EventVideosPlayer: one player and its list", () => {
  it("ONE player for the three videos, not three", () => {
    const html = player(ALL);
    expect(html.match(/data-facade-play/g)).toHaveLength(1);
  });

  it("the list, in publication order, names each video by what it is", () => {
    const html = player(ALL);
    expect(html).toContain('<ul class="srcs" aria-label="Qué ver en el reproductor">');
    expect(buttons(html).map((b) => /<b>([^<]*)<\/b>/.exec(b)?.[1])).toEqual([
      "Careo oficial",
      "Rueda de prensa",
      "Pesaje oficial",
    ]);
  });

  it("the last published is on: pressed in the list, in the player and on the band with its REAL title", () => {
    const html = player(ALL);
    const [careo, prensa, pesaje] = buttons(html);
    expect(careo).toContain('aria-pressed="false"');
    expect(prensa).toContain('aria-pressed="false"');
    expect(pesaje).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Pesaje oficial: UFC 335 Official Weigh-Ins"');
    expect(html).toContain('<h3 class="bcast__t">UFC 335 Official Weigh-Ins</h3>');
    expect(html).toContain("<b>Pesaje oficial</b> · Vídeo alojado en YouTube");
    expect(html).toMatch(/\/vi\/pesaje12345\//);
  });

  it("each entry shows the video's real title under its name", () => {
    const [careo] = buttons(player(ALL));
    expect(text(careo)).toBe("Careo oficial UFC 335: Faceoffs");
  });

  it("Thursday, only the face-off: the face-off plays, and the weigh-in waits disabled, «Pronto», with its day", () => {
    const html = player({ ...BASE, upcoming: true, faceoffVideoId: "careo123456", faceoffVideoTitle: "UFC 335: Faceoffs" });
    expect(html).toContain('aria-label="Careo oficial: UFC 335: Faceoffs"');
    const [careo, pesaje] = buttons(html);
    expect(careo).toContain('aria-pressed="true"');
    expect(pesaje).toMatch(/<button[^>]*disabled=""/);
    expect(pesaje).not.toContain("aria-pressed");
    expect(text(pesaje)).toBe("Pesaje oficial Vie 11 dic · aún no publicado Pronto");
  });

  it("without a title the fallback goes only to the ▶'s accessible name, never on screen", () => {
    const html = player({ ...BASE, faceoffVideoId: "careo123456" });
    expect(html).toContain('aria-label="Careo oficial: Careo · UFC 335: Pereira vs. Ankalaev 3"');
    expect(html.replace(/aria-label="[^"]*"/g, "")).not.toContain("Careo · UFC 335");
  });

  it("no video: nothing", () => {
    expect(player(BASE)).toBe("");
  });

  it("no «Vídeos de peleas» group (3.1: no fight has a video to list here)", () => {
    expect(player(ALL)).not.toContain("Vídeos de peleas");
  });

  it("claims no channel: the videos are third parties' as often as the UFC's", () => {
    expect(player(ALL)).not.toMatch(/canal oficial|Rueda de prensa oficial/i);
  });
});

describe("EventVideosBand: «Vídeos de la velada» and the weigh-in", () => {
  it("nothing to show (no video, no weights): no band", () => {
    expect(band(BASE)).toBe("");
  });

  it("videos and weights: the cage band, its h2, the player, and the weigh-in in two columns with an h3", () => {
    const html = band(ALL, WEIGH_INS);
    expect(html).toMatch(/^<section class="band jaula air encendida evv" aria-labelledby="videos-t">/);
    expect(html).toMatch(/<h2 class="rotulo__t" id="videos-t">Vídeos de la velada<\/h2>/);
    expect(text(html)).toContain("Careo, rueda de prensa y pesaje · en el mismo reproductor");
    expect(html.match(/data-facade-play/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="wib wib--dos">/);
    expect(html).toMatch(/<h3 class="rotulo__t">Pesaje oficial<\/h3>/);
    expect(text(html)).toContain("Viernes 11 dic · Las Vegas");
    expect(html).toContain("<table class=\"wi\"");
    expect(html).toContain('<p class="titular titular--b">Todos dieron el peso</p>');
    // the old loose sections are gone
    expect(html).not.toMatch(/<h2[^>]*>[\s\S]{0,60}(Careo oficial|Rueda de prensa|Pesaje oficial)/);
  });

  it("the headline and the note on the left, the table on the right", () => {
    const html = band(ALL, WEIGH_INS);
    const wib = html.slice(html.indexOf('<div class="wib wib--dos">'));
    const head = wib.indexOf('class="wib__head"');
    const note = wib.indexOf('class="wi-note"');
    const rows = wib.indexOf('class="wib__rows"');
    expect(head).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(head);
    expect(rows).toBeGreaterThan(note);
  });

  it("weights but no video: no player, the table alone, and «Pesaje oficial» is the band's h2", () => {
    const html = band(BASE, WEIGH_INS);
    expect(html).not.toContain("data-facade-play");
    expect(html).not.toContain("Vídeos de la velada");
    expect(html).toMatch(/aria-labelledby="videos-t"/);
    expect(html).toMatch(/<h2 class="rotulo__t" id="videos-t">Pesaje oficial<\/h2>/);
    expect(html).toContain("<table class=\"wi\"");
  });

  it("Thursday (upcoming, videos, no weights yet): the weigh-in's day, the eve of the night", () => {
    const html = band({ ...BASE, upcoming: true, faceoffVideoId: "careo123456" });
    expect(html).toContain(
      '<p class="titular titular--b">El pesaje oficial, la víspera: <b>viernes 11</b> de diciembre<small>La tabla con el peso de los 2 luchadores aparece aquí en cuanto la publica la UFC.</small></p>',
    );
    expect(html).not.toContain("<table");
  });

  it("Saturday, the night itself (still «upcoming»), videos and no weights: no «la víspera» for a Friday that is gone", () => {
    const html = band({ ...BASE, upcoming: true, today: "2026-12-12", faceoffVideoId: "careo123456" });
    expect(html).not.toContain("la víspera");
    expect(html).not.toContain("aún no publicado");
    expect(html).not.toContain("wib");
  });

  it("a past event with videos and no weights: no promise of a weigh-in", () => {
    const html = band({ ...BASE, faceoffVideoId: "careo123456" });
    expect(html).not.toContain("la víspera");
    expect(html).not.toContain("wib");
  });

  it("one video: its name in the rótulo, without «en el mismo reproductor»", () => {
    const html = band({ ...BASE, faceoffVideoId: "careo123456" });
    expect(text(html)).toContain("Vídeos de la velada Careo");
    expect(html).not.toContain("en el mismo reproductor");
  });
});
