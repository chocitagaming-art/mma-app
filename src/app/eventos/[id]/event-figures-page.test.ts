import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MainFightRaw } from "@/lib/event-figures";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// /eventos/[id] of a PAST event: the gap under «Kopylov gana a Adesanya a los
// puntos» (t1/estelar-cifras, mock-up A of 6-dic-2026) holds «El estelar, en
// cifras» and «La noche, en 4 cifras». Same harness as event-page.test.ts.
// The DOM order is the phone's order (headline, winner's photo, the main event,
// «Favorito de las casas» and the poster, the night last); on a desktop the
// grid puts the main event under the headline, in the first column, and the
// night in a row across the three (mock-up A3; e2e/evento-cifras.spec.ts
// measures it).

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

const data: { detail: EventDetail | null; raw: MainFightRaw; calls: number[] } = {
  detail: null,
  raw: { official: [], sample: null, scorecards: [] },
  calls: [],
};

vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async () => data.detail,
  getEventWeighIns: async () => [],
  getEventNeighbours: async () => ({ prev: null, next: null }),
}));
vi.mock("@/lib/queries/event-form", () => ({
  getEventForm: async () => ({}),
  getFighterBody: async () => null,
}));
vi.mock("@/lib/queries/fights", () => ({ getFightDetail: async () => null }));
vi.mock("@/lib/queries/live", () => ({ getLiveFightStats: async () => new Map() }));
vi.mock("@/lib/queries/main-fight-figures", () => ({
  getMainFightFigures: async (fightId: number) => {
    data.calls.push(fightId);
    return data.raw;
  },
}));

// [p-2] The frozen forecasts' block has its own test (pronosticos-page.test.ts).
vi.mock("@/lib/queries/model-forecasts", () => ({
  getEventForecasts: async () => null,
  getForecastHistory: async () => null,
}));

const { default: EventDetailPage } = await import("@/app/eventos/[id]/page");

function fighter(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

function bout(
  fightId: number,
  order: number,
  red: EventBoutFighter,
  blue: EventBoutFighter,
  winnerId: number,
  method: string,
  endRound: number,
  endTime: string,
  oddsRed: number,
  oddsBlue: number,
): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method,
    endRound,
    endTime,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId,
    boutOrder: order,
    cardSegment: order <= 2 ? "main" : "prelims",
    status: null,
    isTitleFight: false,
    oddsRed,
    oddsBlue,
    red,
    blue,
  };
}

// Four bouts of the 1105, with their real results and odds.
function setEvent() {
  const bouts = [
    bout(22315, 1, fighter(7090, "Israel Adesanya"), fighter(6271, "Roman Kopylov"), 6271, "Decision", 5, "5:00", 1.63, 2.339),
    bout(21249, 2, fighter(6229, "Mairon Santos"), fighter(9151, "Akbar Abdullaev"), 6229, "KO/TKO", 2, "0:44", 3.542, 1.317),
    bout(21251, 3, fighter(1807, "Bruno Silva"), fighter(6543, "Jafel Filho"), 6543, "Submission", 1, "3:24", 2.153, 1.727),
    bout(21253, 4, fighter(6295, "Marco Tulio"), fighter(6347, "JunYong Park"), 6347, "Decision", 3, "5:00", 1.552, 2.512),
  ];
  data.detail = {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Kopylov",
    eventDate: "2026-12-05",
    location: "Riad, Arabia Saudí",
    status: "upcoming",
    startTime: "2026-12-05 21:00:00+00",
    prelimsTime: "2026-12-05 18:00:00+00",
    earlyPrelimsTime: null,
    imageUrl: "https://ufc.com/poster.jpg",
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
    bouts,
    cancelledBouts: [],
  };
}

const SAMPLE_22315 = {
  "6271": { ba: 37, bl: 23, ha: 113, hl: 47, kd: 0, la: 9, ll: 6, ssa: 159, ssl: 76, sub: 0, tda: 6, tdl: 5, tsa: 176, tsl: 89, ctrl: 112 },
  "7090": { ba: 41, bl: 31, ha: 110, hl: 40, kd: 0, la: 51, ll: 43, ssa: 202, ssl: 114, sub: 0, tda: 0, tdl: 0, tsa: 210, tsl: 120, ctrl: 0 },
};

async function renderAt(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  return renderToStaticMarkup(await EventDetailPage({ params: Promise.resolve({ id: "1105" }) }));
}

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Every <p>…</p> of the page holding a <div> (React #418 on hydration). */
const divInsideP = (html: string) => [...html.matchAll(/<p[\s>][\s\S]*?<\/p>/g)].filter((m) => /<div[\s>]/.test(m[0]));

afterEach(() => {
  vi.useRealTimers();
  data.detail = null;
  data.raw = { official: [], sample: null, scorecards: [] };
  data.calls = [];
});

describe("/eventos/[id], past event: the figures under the headline", () => {
  it("1105 the day after: «El estelar, en cifras» and «La noche, en 4 cifras», in the phone's order", async () => {
    setEvent();
    data.raw = { official: [], sample: SAMPLE_22315, scorecards: [] };
    const html = await renderAt("2026-12-06T20:00:00Z");
    const t = texto(html);
    expect(data.calls).toEqual([22315]);
    expect(html).toMatch(/class="res-top res-top--cifras"/);

    // The main event: the headline with its red figure, the lede, the mirror.
    expect(html).toMatch(/<p class="titular titular--b ecf__t">Adesanya conectó <b>38<\/b> golpes más, y perdió/);
    expect(t).toContain("Kopylov ganó con la lucha: 5 derribos de 6 y casi 2 minutos de control.");
    const ecf = html.slice(html.indexOf('class="ecf"'), html.indexOf('class="ncf"'));
    expect(ecf.match(/class="mir__r"/g)).toHaveLength(6);
    // «Gana» on the winner's side only (blue, on the right).
    expect(ecf.match(/>Gana</g)).toHaveLength(1);
    expect(ecf).toMatch(/<span class="r" role="columnheader"><span class="plate plate--tally ecf__gana">Gana<\/span>Kopylov/);
    expect(texto(ecf)).toContain("Tarjetas de los jueces");
    expect(texto(ecf)).toContain("Salen cuando la UFC las publique.");

    // The night: four boxes with their figures, and no «X/14» again.
    const ncf = html.slice(html.indexOf('class="ncf"'));
    expect(texto(ncf)).toContain("La noche, en 4 cifras");
    expect(ncf.match(/data-cifra=/g)).toHaveLength(4);
    expect(texto(ncf)).toContain("1 · 1 · 2");
    expect(texto(ncf)).toContain("3:24");
    // «1.er» with its letters raised, as the mock-up (1.<sup>er</sup>); the text stays one string.
    expect(ncf).toContain("Jafel Filho somete a Silva en el 1.<sup>er</sup> asalto.");
    expect(ncf).toContain("La más rápida: Jafel Filho, 1.<sup>er</sup> asalto");
    expect(ncf).not.toMatch(/1\.er/);
    // texto() folds the no-break space of «27 %» into a plain one.
    expect(texto(ncf)).toContain("27 %");
    expect(texto(ncf)).toContain("La mayor sorpresa para las casas. Mairon Santos tumba a Abdullaev en el 2.º asalto.");
    // 25:00 + 5:44 + 3:24 + 15:00 = 49:08.
    expect(texto(ncf)).toContain("49 min");

    // DOM order = the phone's order (A3): headline, photo, the main event, the
    // bookmakers' box and the poster, and the night LAST.
    const at = (needle: string) => html.indexOf(needle);
    expect(at('class="titular ev-titular"')).toBeGreaterThan(-1);
    expect(at('class="titular ev-titular"')).toBeLessThan(at('class="rh__win"'));
    expect(at('class="rh__win"')).toBeLessThan(at('class="ecf"'));
    expect(at('class="ecf"')).toBeLessThan(at('class="acierto"'));
    expect(at('class="acierto"')).toBeLessThan(at('class="ev-poster"'));
    expect(at('class="ev-poster"')).toBeLessThan(at('class="ncf"'));
    // Both are the grid's own children (its areas place them), no wrapper.
    expect(html).not.toContain("res-cifras");
    const top = html.slice(at('class="res-top'));
    expect(top).toMatch(/<\/div><section class="ncf"/);
    // As many columns as boxes when the night runs across the page.
    expect(ncf).toMatch(/^class="ncf" aria-labelledby="ncf-t" data-noche-cifras="4" style="--ncf-n:4"/);

    expect(divInsideP(html)).toEqual([]);
  });

  it("sin estadísticas del estelar: no hay bloque del estelar, pero sí la noche", async () => {
    setEvent();
    const html = await renderAt("2026-12-06T20:00:00Z");
    expect(html).not.toContain('class="ecf"');
    expect(texto(html)).not.toContain("El estelar, en cifras");
    expect(html).toContain('class="ncf"');
    // The class that puts the night back under the headline (evento.css; the
    // e2e measures it): without it the first column is the headline alone.
    expect(html).toMatch(/class="res-top res-top--cifras res-top--sin-estelar"/);
  });

  it("con las del estelar, la cabecera no lleva res-top--sin-estelar", async () => {
    setEvent();
    data.raw = { official: [], sample: SAMPLE_22315, scorecards: [] };
    const html = await renderAt("2026-12-06T20:00:00Z");
    expect(html).toContain('class="ecf"');
    expect(html).not.toContain("res-top--sin-estelar");
  });

  it("a los 8 días, sin tarjetas: la línea de las tarjetas no sale", async () => {
    setEvent();
    data.raw = { official: [], sample: SAMPLE_22315, scorecards: [] };
    const html = await renderAt("2026-12-13T12:00:00Z");
    expect(html).toContain('class="ecf"');
    expect(texto(html)).not.toContain("Tarjetas de los jueces");
  });

  it("con tarjetas: las de verdad, rojo a la izquierda", async () => {
    setEvent();
    data.raw = {
      official: [],
      sample: SAMPLE_22315,
      scorecards: [
        { judgeName: "Mike Bell", redScore: 47, blueScore: 48 },
        { judgeName: "Derek Cleary", redScore: 47, blueScore: 48 },
        { judgeName: "Sal D'amato", redScore: 48, blueScore: 47 },
      ],
    };
    const html = await renderAt("2026-12-20T12:00:00Z");
    const t = texto(html);
    expect(t).toContain("Tarjetas de los jueces");
    expect(html.match(/class="ecf__card"/g)).toHaveLength(3);
    expect(t).toContain("47 : 48 Bell");
    expect(t).not.toContain("Salen cuando la UFC las publique.");
  });

  it("a future event: neither block, and the figures are not even asked for", async () => {
    setEvent();
    data.detail!.eventDate = "2026-12-19";
    data.detail!.startTime = "2026-12-19 21:00:00+00";
    data.detail!.prelimsTime = "2026-12-19 18:00:00+00";
    data.detail!.bouts = data.detail!.bouts.map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
    const html = await renderAt("2026-12-06T20:00:00Z");
    expect(data.calls).toEqual([]);
    expect(html).not.toContain('class="ecf"');
    expect(html).not.toContain('class="ncf"');
    expect(html).not.toContain("res-top--cifras");
  });

  it("el día del evento, antes de medianoche UTC: aún es próximo", async () => {
    setEvent();
    data.detail!.bouts = data.detail!.bouts.map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
    const html = await renderAt("2026-12-05T22:00:00Z");
    expect(data.calls).toEqual([]);
    expect(html).not.toContain('class="ncf"');
  });

  it("en directo pasada la medianoche UTC: ni la noche ni el estelar, aunque haya resultados", async () => {
    // An American card: the civil date is already yesterday's (so the event is
    // no longer «upcoming»), but the main card is on the air. The prelims have
    // results; the main event and co-main have none yet. Only the live gate
    // (!liveCard) keeps half a night out of «La noche, en N cifras».
    setEvent();
    data.raw = { official: [], sample: SAMPLE_22315, scorecards: [] };
    data.detail!.startTime = "2026-12-06 03:00:00+00";
    data.detail!.prelimsTime = "2026-12-06 01:00:00+00";
    data.detail!.bouts = data.detail!.bouts.map((b, i) =>
      i < 2 ? { ...b, winnerId: null, method: null, endRound: null, endTime: null } : b,
    );
    const html = await renderAt("2026-12-06T03:30:00Z");
    expect(data.calls).toEqual([]);
    expect(html).not.toContain('class="ncf"');
    expect(html).not.toContain('class="ecf"');
    expect(html).not.toContain("res-top--cifras");
  });
});
