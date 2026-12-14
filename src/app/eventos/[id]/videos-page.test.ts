import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EventBout, EventBoutFighter, EventDetail, EventWeighIn } from "@/lib/types";

// [d-6] (8-dic-2026) /eventos/[id]: the face-off, the press conference and the
// weigh-in are no longer three loose sections in the 768 px column but ONE
// cage band, «Vídeos de la velada», with a single player and the weigh-in table
// (maqueta-d-6). The whole page is painted here with the queries mocked, as
// event-page.test.ts does; the click and the geometry are the e2e's.

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  cacheTag: () => {},
  revalidateTag: () => {},
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/eventos/1105",
  useSearchParams: () => new URLSearchParams(),
}));

const data: { detail: EventDetail | null; weighIns: EventWeighIn[] } = { detail: null, weighIns: [] };

vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async () => data.detail,
  getEventWeighIns: async () => data.weighIns,
  getEventNeighbours: async () => ({ prev: null, next: null }),
}));
vi.mock("@/lib/queries/event-form", () => ({
  getEventForm: async () => ({}),
  getFighterBody: async () => null,
}));
vi.mock("@/lib/queries/fights", () => ({ getFightDetail: async () => null }));
vi.mock("@/lib/queries/live", () => ({ getLiveFightStats: async () => new Map() }));
vi.mock("@/lib/queries/main-fight-figures", () => ({
  getMainFightFigures: async () => ({ official: [], sample: null, scorecards: [] }),
}));
vi.mock("@/lib/queries/model-forecasts", () => ({
  getEventForecasts: async () => null,
  getForecastHistory: async () => null,
}));

const { default: EventDetailPage } = await import("@/app/eventos/[id]/page");
// The list's player is in the turn manager (ClickToPlay): the page goes inside
// its provider, as in app/layout.tsx.
const { PlaybackTurnProvider } = await import("@/components/playback/playback-turn-provider");

function fighter(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 20,
    losses: 4,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

const BOUTS: EventBout[] = [
  {
    fightId: 1,
    weightClass: "Middleweight",
    method: "KO/TKO",
    endRound: 1,
    endTime: "2:31",
    scheduledRounds: 5,
    winnerId: 10,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: 1.6,
    oddsBlue: 2.4,
    red: fighter(10, "Israel Adesanya"),
    blue: fighter(11, "Roman Kopylov"),
  } as EventBout,
];

function setEvent(videos: Partial<EventDetail>, eventDate = "2026-12-05") {
  data.detail = {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Kopylov",
    eventDate,
    location: "Riad, Arabia Saudí",
    status: eventDate < "2026-12-08" ? "completed" : "upcoming",
    startTime: `${eventDate} 18:00:00+00`,
    prelimsTime: `${eventDate} 15:00:00+00`,
    earlyPrelimsTime: null,
    imageUrl: null,
    faceoffVideoId: null,
    faceoffVideoTitle: null,
    liveVideoId: "off",
    liveVideoTitle: null,
    weighinVideoId: null,
    weighinVideoTitle: null,
    pressVideoId: null,
    pressVideoTitle: null,
    countdownVideoId: null,
    countdownVideoTitle: null,
    broadcast: null,
    ticketUrl: null,
    tagline: null,
    headliner: null,
    source: null,
    sourceId: null,
    bouts: BOUTS,
    cancelledBouts: [],
    ...videos,
  };
}

async function render(at = "2026-12-08T21:00:00Z") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at));
  return renderToStaticMarkup(
    createElement(PlaybackTurnProvider, null, await EventDetailPage({ params: Promise.resolve({ id: "1105" }) })),
  );
}

const h2s = (html: string) =>
  [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").trim());

afterEach(() => {
  vi.useRealTimers();
  data.detail = null;
  data.weighIns = [];
});

const ALL = {
  faceoffVideoId: "careo123456",
  faceoffVideoTitle: "UFC Riyadh: Faceoffs",
  pressVideoId: "prensa12345",
  pressVideoTitle: "UFC Riyadh: Post-Fight Press Conference",
  weighinVideoId: "pesaje12345",
  weighinVideoTitle: "Adesanya vs Kopylov Weigh-Ins | UFC Riyadh",
};
const WEIGH_INS: EventWeighIn[] = [
  { fightId: 1, fighterId: 10, fighterName: "Israel Adesanya", headshotUrl: null, weightLbs: 185.5, missedWeight: false },
  { fightId: 1, fighterId: 11, fighterName: "Roman Kopylov", headshotUrl: null, weightLbs: 186, missedWeight: false },
];

describe("/eventos/[id] [d-6]: «Vídeos de la velada», one player", () => {
  it("the three videos in ONE band and ONE player; the old loose sections are gone", async () => {
    setEvent(ALL);
    data.weighIns = WEIGH_INS;
    const html = await render();
    const headings = h2s(html);
    expect(headings).toContain("Vídeos de la velada");
    for (const old of ["Careo oficial", "Rueda de prensa", "Pesaje oficial"]) {
      expect(headings, `«${old}» is still a loose section`).not.toContain(old);
    }
    // ONE player: one box of the turn manager inside the band, on its poster.
    const videos = html.slice(html.indexOf('aria-labelledby="videos-t"'));
    expect(videos.match(/data-turn="clip-/g)).toHaveLength(1);
    expect(html).toContain('<ul class="srcs" aria-label="Qué ver en el reproductor">');
    // the weigh-in table goes inside the band
    const band = html.slice(html.indexOf('aria-labelledby="videos-t"'));
    expect(band).toContain('<table class="wi"');
    expect(band).toMatch(/<h3 class="rotulo__t">Pesaje oficial<\/h3>/);
  });

  it("after the night the post-fight press conference is the last published: it is on", async () => {
    setEvent(ALL);
    const html = await render();
    expect(html).toContain('aria-label="Rueda de prensa: UFC Riyadh: Post-Fight Press Conference"');
  });

  it("[countdown] with the Countdown: four entries, the Countdown first, with its real title", async () => {
    setEvent({ ...ALL, countdownVideoId: "pNMSq3ligSo", countdownVideoTitle: "UFC 335 Countdown - Full Episode" });
    const html = await render();
    const labels = [...html.matchAll(/<button[^>]*class="src"[\s\S]*?<b>([^<]*)<\/b>/g)].map((m) => m[1]);
    expect(labels).toEqual(["Countdown", "Careo oficial", "Rueda de prensa", "Pesaje oficial"]);
    expect(html).toContain("UFC 335 Countdown - Full Episode");
  });

  it("the same id twice is listed once (press = face-off)", async () => {
    setEvent({ ...ALL, pressVideoId: ALL.faceoffVideoId });
    const html = await render();
    expect(html.match(/<button[^>]*class="src"/g)).toHaveLength(2);
  });

  it("no video and no weights: no band at all", async () => {
    setEvent({});
    const html = await render();
    expect(html).not.toContain('aria-labelledby="videos-t"');
    expect(html).not.toContain("Vídeos de la velada");
  });

  it("weights but no video: no player, and the weigh-in is the band's h2", async () => {
    setEvent({});
    data.weighIns = WEIGH_INS;
    const html = await render();
    expect(html).not.toContain('data-turn="clip-');
    expect(h2s(html)).toContain("Pesaje oficial");
    expect(html).toContain('<table class="wi"');
  });

  it("an upcoming event on Thursday with the face-off only: the face-off plays, the weigh-in waits «Pronto»", async () => {
    setEvent({ faceoffVideoId: "careo123456", faceoffVideoTitle: "UFC 335: Faceoffs" }, "2026-12-12");
    const html = await render();
    expect(html).toContain('aria-label="Careo oficial: UFC 335: Faceoffs"');
    expect(html).toContain("Vie 11 dic · aún no publicado");
    expect(html).toContain("El pesaje oficial, la víspera: <b>viernes 11</b> de diciembre");
  });

  it("Friday with the weights in but the weigh-in video not matched yet: no «Pronto» over a full table", async () => {
    setEvent({ faceoffVideoId: "careo123456", faceoffVideoTitle: "UFC 335: Faceoffs" }, "2026-12-12");
    data.weighIns = WEIGH_INS;
    const html = await render("2026-12-11T19:00:00Z");
    expect(html).toContain('<table class="wi"');
    expect(html).not.toContain("aún no publicado");
    expect(html).not.toContain("la víspera");
  });

  it("Saturday 00:30 in Madrid (still Friday in UTC), no weights and no weigh-in video: the Friday is gone, no «Pronto»", async () => {
    setEvent({ faceoffVideoId: "careo123456", faceoffVideoTitle: "UFC 335: Faceoffs" }, "2026-12-12");
    const html = await render("2026-12-11T23:30:00Z");
    expect(html).toContain('aria-label="Careo oficial: UFC 335: Faceoffs"');
    expect(html).not.toContain("aún no publicado");
    expect(html).not.toContain("la víspera");
  });
});
