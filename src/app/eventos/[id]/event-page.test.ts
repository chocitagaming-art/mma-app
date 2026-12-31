import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LiveFightStats } from "@/lib/live-stats";
import type { EventBout, EventBoutFighter, EventDetail, EventNeighbours, FightCompetitor, FightDetail } from "@/lib/types";

// /eventos/[id] on the night of the event (s22, tanda 4, plan
// «evento-en-directo-intacto»). While the event is LIVE the card is still the
// live scoreboard's row (EventBoutRow, drawn as today: that part is tanda 6),
// with no «Favorito de las casas» box, no foot about the odds and no «Predecir
// esta pelea» (final/v2: on the air only «Ver en directo»), and «Ver en
// directo» goes right under the header. 🪤 After 00:00 UTC an American card's
// date is already «yesterday» (isUpcoming false) while the fights go on: the
// rótulo says «En directo», not «Resultados». Once the main event is over
// (a result, or ESPN 'post') the page is the results page again.
// Before this file only a static test read page.tsx's source
// (bout-row-callsites.test): it passed whatever `liveCard` was worth.

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  cacheTag: () => {},
  revalidateTag: () => {},
}));

// BackLink calls useRouter since r-2 (2ff861d); there is no app router here.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/eventos/1105",
  useSearchParams: () => new URLSearchParams(),
}));

const data: {
  detail: EventDetail | null;
  fight: FightDetail | null;
  live: Map<number, LiveFightStats>;
  neighbours: EventNeighbours;
} = { detail: null, fight: null, live: new Map(), neighbours: { prev: null, next: null } };

vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async () => data.detail,
  getEventWeighIns: async () => [],
  getEventNeighbours: async () => data.neighbours,
}));
vi.mock("@/lib/queries/event-form", () => ({
  getEventForm: async () => ({}),
  getFighterBody: async () => null,
}));
vi.mock("@/lib/queries/fights", () => ({
  getFightDetail: async () => data.fight,
}));
vi.mock("@/lib/queries/live", () => ({
  getLiveFightStats: async () => data.live,
}));
// t1/estelar-cifras: the main event's figures (event-figures-page.test.ts).
// No base in a unit test: empty, as the query degrades.
vi.mock("@/lib/queries/main-fight-figures", () => ({
  getMainFightFigures: async () => ({ official: [], sample: null, scorecards: [] }),
}));

// [p-2] The frozen forecasts' block has its own test (pronosticos-page.test.ts).
vi.mock("@/lib/queries/model-forecasts", () => ({
  getEventForecasts: async () => null,
  getForecastHistory: async () => null,
}));

const { default: EventDetailPage, generateMetadata } = await import("@/app/eventos/[id]/page");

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

function bout(
  fightId: number,
  segment: string,
  order: number,
  red: EventBoutFighter,
  blue: EventBoutFighter,
  result: { winnerId: number; method: string } | null = null,
): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method: result?.method ?? null,
    endRound: result ? 1 : null,
    endTime: result ? "2:31" : null,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: result?.winnerId ?? null,
    boutOrder: order,
    cardSegment: segment,
    status: null,
    isTitleFight: false,
    oddsRed: 1.6,
    oddsBlue: 2.4,
    red,
    blue,
  } as EventBout;
}

function corner(id: number, name: string): FightCompetitor {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    stance: "Orthodox",
    heightCm: 190,
    reachCm: 200,
    wins: 20,
    losses: 4,
    draws: 0,
  };
}

/**
 * An event with three bouts: the main event (order 1) and the co-main still
 * to go, and a prelim already decided (it gives the bookmakers' box something
 * to count once the night is a results page).
 */
function setEvent(times: { eventDate: string; prelims: string; main: string }, mainResult = false) {
  const bouts = [
    bout(1, "main", 1, fighter(10, "Israel Adesanya"), fighter(11, "Shara Magomedov"),
      mainResult ? { winnerId: 10, method: "KO/TKO" } : null),
    bout(2, "main", 2, fighter(12, "Islam Dulatov"), fighter(13, "Levan Chokheli")),
    bout(3, "prelims", 3, fighter(14, "Luke Riley"), fighter(15, "Gabriel Santos"), { winnerId: 14, method: "Decision - Unanimous" }),
  ];
  data.detail = {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    eventDate: times.eventDate,
    location: "Las Vegas, Estados Unidos",
    status: "upcoming",
    startTime: times.main,
    prelimsTime: times.prelims,
    earlyPrelimsTime: null,
    imageUrl: "https://ufc.com/poster.jpg",
    faceoffVideoId: null,
    faceoffVideoTitle: null,
    // 'off': no YouTube detection in a unit test.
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
  data.fight = {
    id: 1,
    eventId: 1105,
    eventName: "UFC Fight Night",
    eventDate: times.eventDate,
    location: "Las Vegas",
    weightClass: "Middleweight",
    scheduledRounds: 5,
    method: null,
    endRound: null,
    endTime: null,
    referee: null,
    winnerId: null,
    status: null,
    videoUrl: null,
    oddsRed: 1.6,
    oddsBlue: 2.4,
    red: corner(10, "Israel Adesanya"),
    blue: corner(11, "Shara Magomedov"),
    redStats: null,
    blueStats: null,
    scorecards: [],
  } as FightDetail;
}

// A European card: prelims 15:00 UTC, main card 18:00 UTC on the 5th.
const EUROPE = { eventDate: "2026-12-05", prelims: "2026-12-05 15:00:00+00", main: "2026-12-05 18:00:00+00" };
// An American card: prelims 23:00 UTC on the 5th, main card 03:00 UTC on the 6th.
const AMERICA = { eventDate: "2026-12-05", prelims: "2026-12-05 23:00:00+00", main: "2026-12-06 03:00:00+00" };

async function renderAt(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  return renderToStaticMarkup(await EventDetailPage({ params: Promise.resolve({ id: "1105" }) }));
}

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

afterEach(() => {
  vi.useRealTimers();
  data.detail = null;
  data.fight = null;
  data.live = new Map();
  data.neighbours = { prev: null, next: null };
});

describe("/eventos/[id] on the night of the event", () => {
  it("on the air, same UTC day: the face-off, «Ver en directo», no «Predecir» and the card with the live row", async () => {
    setEvent(EUROPE);
    const html = await renderAt("2026-12-05T19:10:00Z");
    const t = texto(html);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<a class="btn btn--go" href="\/en-vivo">[\s\S]*?Ver en directo/);
    expect(t).not.toContain("Predecir esta pelea");
    // The card: the scoreboard's row for all three bouts, not the event's own.
    expect(html.match(/data-testid="bout-row"/g)).toHaveLength(3);
    expect(html).not.toMatch(/data-card-row=/);
    // No foot about the odds and no odds headline over the card.
    expect(html).not.toContain('class="res-foot"');
    expect(html).not.toContain('class="card-top"');
  });

  it("on the air after 00:00 UTC (the date is already «yesterday»): «En directo», no bookmakers' box and «Ver en directo» under the header", async () => {
    setEvent(AMERICA);
    const html = await renderAt("2026-12-06T01:30:00Z");
    const t = texto(html);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(t).toContain("En directo");
    expect(t).not.toContain("Resultados");
    expect(html).not.toContain('class="acierto"');
    expect(t).not.toContain("Favorito de las casas");
    expect(t).not.toContain("Predecir esta pelea");
    // «Ver en directo» right under the header, before the poster's block.
    const go = html.indexOf('href="/en-vivo"');
    const resTop = html.search(/class="res-top/);
    expect(go).toBeGreaterThan(html.indexOf('id="h1"'));
    expect(resTop).toBeGreaterThan(-1);
    expect(go).toBeLessThan(resTop);
    expect(html.match(/data-testid="bout-row"/g)).toHaveLength(3);
    expect(html).not.toMatch(/data-card-row=/);
    expect(html).not.toContain('class="res-foot"');
  });

  it("main event over inside the live window (ESPN 'post'): the results page again, no «Ver en directo»", async () => {
    setEvent(AMERICA);
    data.live = new Map([
      [1, { fightId: 1, state: "post", statusName: "STATUS_FINAL", statusDetail: null, period: 3, displayClock: "5:00", updatedAt: null, byFighter: {} }],
    ]);
    const html = await renderAt("2026-12-06T05:30:00Z");
    const t = texto(html);
    expect(t).toContain("Resultados");
    expect(html).not.toContain('href="/en-vivo"');
    expect(html.match(/data-card-row=/g)).toHaveLength(3);
    expect(html).not.toContain('data-testid="bout-row"');
    expect(html).toContain('class="acierto"');
    expect(html).toContain('class="res-foot"');
  });

  it("the event page's bookmakers' box goes without the home's note about the model (portada-res)", async () => {
    // FavoriteTallyBox's `note` is the home's only (last-event-section): here
    // the box and the card carry the same count, and no promise about the model.
    setEvent(AMERICA);
    data.live = new Map([
      [1, { fightId: 1, state: "post", statusName: "STATUS_FINAL", statusDetail: null, period: 3, displayClock: "5:00", updatedAt: null, byFighter: {} }],
    ]);
    const html = await renderAt("2026-12-06T05:30:00Z");
    expect(html).toContain('class="acierto"');
    expect(html).not.toContain("acierto__nota");
    expect(texto(html)).not.toContain("Cuando guardemos la predicción del modelo");
  });
});

// [fecha-velada] The owner, 14-dic-2026: the page said «16 ene 2027» over
// «Estelar 02:00», and at 02:00 Spain is already on the 17th.
describe("/eventos/[id]: the date of an upcoming event", () => {
  const VEGAS = { eventDate: "2027-01-16", prelims: null as unknown as string, main: "2027-01-17 01:00:00+00" };
  const header = (html: string) => texto(/<p class="rotulo__m"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "");

  it("after midnight in Spain: the two days of the night, in the header and in the panel", async () => {
    setEvent(VEGAS);
    const t = texto(await renderAt("2026-12-14T12:00:00Z"));
    expect(t.match(/Noche del sáb 16 al dom 17 ene/g)?.length).toBeGreaterThanOrEqual(2);
    expect(t).toContain("Noche del sáb 16 al dom 17 ene ·\u00a002:00".replace(/\s+/g, " "));
    expect(t).not.toContain("16 ene 2027");
  });

  it("the same day in Spain: that day and its first bout's hour", async () => {
    setEvent(EUROPE);
    expect(header(await renderAt("2026-12-01T12:00:00Z"))).toContain("Sáb 5 dic · 16:00");
  });

  it("on the air past midnight it is still that night", async () => {
    setEvent(VEGAS);
    expect(texto(await renderAt("2027-01-17T01:30:00Z"))).toContain("Noche del sáb 16 al dom 17 ene");
  });

  it("a past event has no night and no hour", async () => {
    setEvent(VEGAS, true);
    const meta = header(await renderAt("2027-01-25T12:00:00Z"));
    // [juez-15] with its weekday
    expect(meta).toContain("Sáb 16 ene 2027");
    expect(meta).not.toMatch(/Noche|\d\d:\d\d/);
  });
});

// [ev-10] ufc.com's grey background is null already (absolutePoster, its own
// test): the page draws the list's badge, with no caption, and no «TBD».
describe("/eventos/[id]: a card with no poster and no rivals yet (ev-10)", () => {
  const bare = (name: string) => {
    setEvent(EUROPE);
    Object.assign(data.detail!, { name, imageUrl: null, bouts: [] });
  };

  it("the badge in the poster's place, «Rivales por anunciar» and no caption", async () => {
    bare("UFC Fight Night: TBD vs. TBD");
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(html).toMatch(/<span class="ev-badge" aria-hidden="true"><b>FN<\/b><small>Fight Night<\/small><\/span>/);
    expect(texto(/<h1[\s\S]*?<\/h1>/.exec(html)![0])).toBe("UFC Fight Night: Rivales por anunciar");
    expect(html).not.toContain("Póster oficial");
    // what is read: the JSON-LD keeps the base's name
    expect(texto(html.replace(/<script[\s\S]*?<\/script>/g, ""))).not.toContain("TBD");
  });

  it("a numbered card: its number, on the ink plate; with a poster, no badge", async () => {
    bare("UFC 337: Strickland vs. Imavov");
    expect(await renderAt("2026-12-01T12:00:00Z")).toMatch(/<span class="ev-badge ev-badge--ppv" aria-hidden="true"><b>337<\/b>/);
    setEvent(EUROPE);
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(html).not.toContain("ev-badge");
    expect(html).toContain("Póster oficial");
  });

  it("the tab says it too", async () => {
    bare("UFC Fight Night: TBD vs. TBD");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    const meta = await generateMetadata({ params: Promise.resolve({ id: "1105" }) });
    // [crece-1] with its day: three cards with no rivals shared one title
    expect(meta.title).toEqual({ absolute: "UFC Fight Night: Rivales por anunciar · Sáb 5 dic | MMA STATUS" });
    expect(meta.description).not.toContain("TBD");
  });
});

// [ev-8] final/v2/evento-proximo.html §2.
describe("/eventos/[id]: the card's rótulo", () => {
  const rotulo = (html: string) => texto(/<header class="rotulo"><span class="rotulo__w"><h2 class="rotulo__t" id="card-t">[\s\S]*?<\/header>/.exec(html)?.[0] ?? "");

  it("upcoming: «Cartelera», the bouts and how they split, over the headline", async () => {
    setEvent(EUROPE);
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(rotulo(html)).toBe("Cartelera 3 combates · 2 en la estelar y 1 preliminar · hora de España");
    expect(html.indexOf('id="card-t"')).toBeLessThan(html.indexOf('class="card-top"'));
  });

  it("one group with no segments: «Cartelera» and the bouts are said once", async () => {
    setEvent(EUROPE);
    for (const b of data.detail!.bouts) b.cardSegment = null;
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(rotulo(html)).toBe("Cartelera 3 combates · hora de España");
    expect(texto(/<div class="grp">[\s\S]*?<\/div>/.exec(html)![0])).toMatch(/^Todos los combates \d\d:\d\d$/);
  });

  it("past: with its results; on the air it stays out of sight", async () => {
    setEvent(EUROPE, true);
    expect(rotulo(await renderAt("2026-12-09T12:00:00Z"))).toBe("Cartelera con resultados 3 combates · 2 en la estelar y 1 preliminar");
    setEvent(EUROPE);
    expect(await renderAt("2026-12-05T19:10:00Z")).toContain('<h2 class="sr" id="card-t">');
  });
});

describe("/eventos/[id] before the event: the header's buttons", () => {
  // r-7 (30-nov-2026): the owner removed «Entradas» from the event header
  // (Adesanya vs. Magomedov had a ticket_url and showed it). Only the header:
  // the /eventos list keeps its «Entradas» (eventos-page.test.ts).
  it("no «Entradas» link even when the event has a ticket URL (r-7)", async () => {
    setEvent(EUROPE);
    data.detail!.ticketUrl = "https://www.ufc.com/tickets/1105";
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(html).not.toContain('href="https://www.ufc.com/tickets/1105"');
    expect(texto(html)).not.toMatch(/\bEntradas\b/);
  });

  // r-8 (30-nov-2026): «Ver el combate» in red became «Dónde verlo», a line
  // button (final/v2/evento-proximo.html:988).
  it("«Dónde verlo» is a line button in the header (r-8)", async () => {
    setEvent(EUROPE);
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(html).toMatch(/class="btn btn--line ev-watch"[^>]*>[\s\S]*?Dónde verlo/);
    expect(texto(html)).not.toContain("Ver el combate");
  });
});

describe("/eventos/[id] before the event: the headline over the card (b-esqueleto)", () => {
  // [b-esqueleto] (owner, 7-dic-2026): loading.tsx always reserves a headline
  // over the card; an upcoming card with no odds painted none and the card rose
  // ~160 px when the page replaced the skeleton. With no odds it now says the day
  // and the bouts (cardHeadlineNoOdds). This pins the page's wiring without
  // depending on which cards production has priced (e2e/evento-caras.spec.ts).
  const cardTop = (html: string) => html.match(/<div class="card-top">([\s\S]*?)<\/div>/)?.[1] ?? null;

  it("no odds at all: the headline says the day and the bouts, the figure in <b>", async () => {
    setEvent(EUROPE);
    for (const b of data.detail!.bouts) {
      b.oddsRed = null;
      b.oddsBlue = null;
      b.winnerId = null;
      b.method = null;
    }
    const html = await renderAt("2026-12-01T12:00:00Z");
    const top = cardTop(html);
    expect(top, "no card-top over the card").not.toBeNull();
    expect(top).toMatch(/class="titular titular--b"/);
    expect(top).toMatch(/<b>3<\/b> combates/);
    expect(texto(top!)).toContain("Adesanya contra Magomedov como estelar");
    expect(texto(top!)).toContain("Las casas aún no tienen cuota para ningún combate");
  });

  it("with odds: the odds' headline stays (not the no-odds one)", async () => {
    setEvent(EUROPE);
    const html = await renderAt("2026-12-01T12:00:00Z");
    const top = cardTop(html);
    expect(top, "no card-top over the card").not.toBeNull();
    expect(texto(top!)).not.toContain("Las casas aún no tienen cuota");
    expect(texto(top!)).not.toMatch(/combates, con/);
  });
});

// [n-30] «Otras veladas», at the end of the page (final/v2, both mockups).
describe("/eventos/[id]: the previous and the next event", () => {
  const neighbour = (id: number, name: string, eventDate: string) => ({
    id,
    name,
    eventDate,
    startTime: null,
    prelimsTime: null,
    earlyPrelimsTime: null,
    location: null,
  });
  const setNeighbours = () => {
    data.neighbours = {
      prev: neighbour(1100, "UFC Fight Night: Prochazka vs. Stirling", "2026-11-21"),
      next: neighbour(1097, "UFC 335: Oliveira vs. Lopes", "2026-12-12"),
    };
  };

  it("upcoming and past: both links, after everything else", async () => {
    for (const now of ["2026-12-01T12:00:00Z", "2026-12-09T12:00:00Z"]) { // the 12th is still to come in both
      setEvent(EUROPE, true);
      setNeighbours();
      const html = await renderAt(now);
      const nav = html.indexOf('aria-label="Otras veladas"');
      expect(nav, now).toBeGreaterThan(html.indexOf('id="card-t"'));
      expect(html.slice(nav)).toMatch(/href="\/eventos\/1100"[\s\S]*Anterior · 21 nov[\s\S]*href="\/eventos\/1097"[\s\S]*Siguiente · Sáb 12 dic/);
      expect(html.slice(nav)).not.toContain("<h2");
    }
  });

  it("never on the air", async () => {
    setEvent(EUROPE);
    setNeighbours();
    expect(await renderAt("2026-12-05T19:10:00Z")).not.toContain("Otras veladas");
  });

  it("no neighbours (or the read failed): the page as before, no band", async () => {
    setEvent(EUROPE);
    const html = await renderAt("2026-12-01T12:00:00Z");
    expect(html).not.toContain("Otras veladas");
    expect(html).toContain('id="card-t"');
  });
});
