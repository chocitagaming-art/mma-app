import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventVideosBand } from "@/components/evento/event-videos-band";
import { EventVideosPlayer } from "@/components/evento/event-videos";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";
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
  countdownVideoId: null,
  countdownVideoTitle: null,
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

// The player is in the turn manager (ClickToPlay): painted inside its
// provider, as in app/layout.tsx.
const paint = (node: ReactElement) => renderToStaticMarkup(createElement(PlaybackTurnProvider, null, node));
const player = (input: EventVideosInput) => paint(createElement(EventVideosPlayer, buildEventVideos(input)));

function band(input: EventVideosInput, weighIns: EventWeighIn[] = []) {
  return paint(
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
    expect(html.match(/data-turn="clip-/g)).toHaveLength(1);
  });

  // Codex's review of d-6 (8-dic): with the event's live broadcast playing
  // above, a ▶ here left TWO YouTube iframes sounding. The player is now a box
  // of the turn manager (one player at a time on the whole page). The click
  // and the broadcast making way are e2e (evento-columna.spec.ts); here, what
  // the server sends: the box, on its poster, and nothing of YouTube's player.
  it("the player is the turn manager's: its box, on its poster, and no iframe or embed URL before the ▶", () => {
    const html = player(ALL);
    expect(html).toMatch(/<div class="relative [^"]*" data-turn="clip-[^"]+" data-turn-state="poster">/);
    expect(html).not.toContain("<iframe");
    expect(html).not.toMatch(/youtube(-nocookie)?\.com\/embed\//);
    // The ▶ is a real link to the video on YouTube (no JavaScript: it opens
    // there), named by what it plays.
    expect(html).toMatch(
      /<a href="https:\/\/www\.youtube\.com\/watch\?v=pesaje12345" target="_blank" rel="noopener noreferrer" aria-label="Pesaje oficial: UFC 335 Official Weigh-Ins"/,
    );
  });

  it("without the turn manager above it, it does not paint (it cannot play outside the turn)", () => {
    expect(() => renderToStaticMarkup(createElement(EventVideosPlayer, buildEventVideos(ALL)))).toThrow(
      /PlaybackTurnProvider/,
    );
  });

  it("the poster asks for sddefault (hqdefault kept a stale picture for hours, 30-oct)", () => {
    expect(player(ALL)).toContain('src="https://i.ytimg.com/vi/pesaje12345/sddefault.jpg"');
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

// [countdown] (11-dic-2026) The UFC «Countdown» episode, the first video of the
// week: first in the list, with its own icon, same design as the others.
describe("EventVideosPlayer: the Countdown", () => {
  const WITH_COUNTDOWN: EventVideosInput = {
    ...ALL,
    countdownVideoId: "pNMSq3ligSo",
    countdownVideoTitle: "UFC 335 Countdown - Full Episode",
  };

  it("four entries, in the week's order: Countdown, careo, rueda de prensa, pesaje", () => {
    expect(buttons(player(WITH_COUNTDOWN)).map((b) => /<b>([^<]*)<\/b>/.exec(b)?.[1])).toEqual([
      "Countdown",
      "Careo oficial",
      "Rueda de prensa",
      "Pesaje oficial",
    ]);
  });

  it("its entry shows its real title, is not on (the weigh-in is the last published) and has its own icon", () => {
    const [countdown, careo, , pesaje] = buttons(player(WITH_COUNTDOWN));
    expect(text(countdown)).toBe("Countdown UFC 335 Countdown - Full Episode");
    expect(countdown).toContain('aria-pressed="false"');
    expect(pesaje).toContain('aria-pressed="true"');
    const icon = (b: string) => /<svg[\s\S]*?<\/svg>/.exec(b)?.[0];
    expect(icon(countdown)).toBeDefined();
    expect(icon(countdown)).not.toBe(icon(pesaje));
    expect(icon(countdown)).not.toBe(icon(careo));
  });

  it("only the countdown: it is on, in the player and on the band, with its REAL title", () => {
    const html = player({ ...BASE, countdownVideoId: "pNMSq3ligSo", countdownVideoTitle: "UFC 335 Countdown - Full Episode" });
    expect(html).toContain('aria-label="Countdown: UFC 335 Countdown - Full Episode"');
    expect(html).toContain('<h3 class="bcast__t">UFC 335 Countdown - Full Episode</h3>');
    expect(html).toMatch(/\/vi\/pNMSq3ligSo\//);
  });

  it("without the countdown the list is exactly today's", () => {
    // Written by hand, not compared with itself: ALL already has no countdown.
    const html = player(ALL);
    const list = buttons(html);
    expect(list.map((b) => /<b>([^<]*)<\/b>/.exec(b)?.[1])).toEqual(["Careo oficial", "Rueda de prensa", "Pesaje oficial"]);
    expect(list.map((b) => /aria-pressed="(true|false)"/.exec(b)?.[1])).toEqual(["false", "false", "true"]);
    expect(html).not.toMatch(/countdown/i);
    const countdownIcon = /<svg[\s\S]*?<\/svg>/.exec(buttons(player(WITH_COUNTDOWN))[0])?.[0];
    expect(countdownIcon).toBeDefined();
    expect(html).not.toContain(countdownIcon);
  });

  it("the band's rótulo names it first", () => {
    expect(text(band(WITH_COUNTDOWN))).toContain(
      "Countdown, careo, rueda de prensa y pesaje · en el mismo reproductor",
    );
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
    expect(html.match(/data-turn="clip-/g)).toHaveLength(1);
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
    expect(html).not.toContain("data-turn=");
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
