import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// /ufc-hoy in the Retransmisión design (s22, tanda 4, final/v2/ufc-hoy.html,
// approved on 28-nov). Before: a card with «Sí/No» and the hours, and the card
// drawn with the live scoreboard's row (EventBoutRow) every day of the week.
// Now: the answer on the cage seen from the front (the verdict word on a white
// plate, a single h1), the evening in Spanish time in the side panel with the
// main event's two FACES (no photo → silhouette), «Dónde verlo en España» in its
// own band and the card with the event page's own row (EventCardRow: the face
// of every fighter). While the event is LIVE the card is still the scoreboard's
// row, drawn as today (plan «evento-en-directo-intacto»: that part is tanda 6).
// Every function of funciones.md §12 stays: the five cases, «dentro de N días»,
// «ninguna velada anunciada», the three segments with the early prelims,
// «Seguirlo en directo», «Ver la velada», where to watch it and the card.

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  cacheTag: () => {},
  revalidateTag: () => {},
}));

const data: { candidate: LiveEventCandidate | null; detail: EventDetail | null } = { candidate: null, detail: null };

vi.mock("@/lib/queries/live", () => ({
  getLiveEventCandidate: async () => data.candidate,
}));
vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async () => data.detail,
}));
vi.mock("@/lib/queries/event-form", () => ({
  getEventForm: async () => ({}),
}));

const { default: UfcHoyPage } = await import("@/app/ufc-hoy/page");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function fighter(id: number, name: string, headshotUrl: string | null): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl,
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

function bout(fightId: number, segment: string, order: number, red: EventBoutFighter, blue: EventBoutFighter, odds: [number, number] | null = null): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: order,
    cardSegment: segment,
    status: null,
    isTitleFight: false,
    oddsRed: odds?.[0] ?? null,
    oddsBlue: odds?.[1] ?? null,
    red,
    blue,
  } as EventBout;
}

const BOUTS = [
  bout(1, "main", 1, fighter(7090, "Israel Adesanya", "https://ufc.com/a.png"), fighter(6914, "Shara Magomedov", null), [1.6, 2.4]),
  bout(2, "main", 2, fighter(1, "Islam Dulatov", null), fighter(2, "Levan Chokheli", null), [1.55, 2.5]),
  bout(3, "prelims", 3, fighter(3, "Luke Riley", null), fighter(4, "Gabriel Santos", null)),
];

function setEvent(early: boolean, bouts: EventBout[] = BOUTS) {
  data.candidate = {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    location: "Riad, Arabia Saudí",
    broadcast: null,
    eventDate: "2026-12-05",
    earlyPrelimsTime: early ? "2026-12-05 14:00:00+00" : null,
    prelimsTime: "2026-12-05 15:00:00+00",
    startTime: "2026-12-05 18:00:00+00",
    mainEventFinished: false,
  };
  data.detail = { id: 1105, name: data.candidate.name, eventDate: "2026-12-05", bouts, cancelledBouts: [] } as unknown as EventDetail;
}

async function renderAt(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  return renderToStaticMarkup(await UfcHoyPage());
}

afterEach(() => {
  vi.useRealTimers();
  data.candidate = null;
  data.detail = null;
});

describe("/ufc-hoy", () => {
  it("a week before: «No», the evening in Spanish time with its three segments and the main event's faces", async () => {
    setEvent(true);
    const html = await renderAt("2026-11-29T12:00:00+01:00");
    const t = texto(html);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html.match(/>(Sí|No)<\/p>/g)).toEqual([">No</p>"]);
    expect(html).toMatch(/<section class="band jaula air encendida jaula--frente hoy"[^>]*aria-labelledby="h1"/);
    expect(t).toContain("Hoy no hay UFC.");
    expect(t).toContain("dentro de 6 días");
    expect(t).toContain("Horarios de España (península)");
    // 12.5: the three segments, early prelims included, in Madrid time.
    const horas = /<dl class="horas"[^>]*>([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? "";
    expect(texto(horas)).toBe("Preliminares tempranas 15:00 Preliminares 16:00 Cartelera estelar 19:00");
    // The main event: both faces, a photo for Adesanya and a silhouette for Magomedov.
    // Each on its corner's plate (13-dic), red first.
    const faces = html.match(/<span class="pf pf--(?:red|blue) vel__face"[\s\S]*?<\/span>/g) ?? [];
    expect(faces.map((face) => /pf--(red|blue)/.exec(face)![1])).toEqual(["red", "blue"]);
    expect(html).toContain("Israel Adesanya en la esquina roja, Shara Magomedov en la azul");
    for (const face of faces) expect(face).toMatch(/<img /);
    // One red action: the card; «Dónde verlo» jumps to its band.
    expect(html).toMatch(/<a class="btn btn--go" href="\/eventos\/1105">Ver la velada/);
    expect(html).toMatch(/<a class="btn btn--line" href="#ver">Dónde verlo/);
    expect(html.match(/class="btn btn--go"/g)).toHaveLength(1);
    // 12.8 where to watch, free and paid.
    const watch = /<ul class="watch"[^>]*>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? "";
    expect(watch.match(/<li/g)).toHaveLength(4);
    expect(texto(watch)).toContain("Gratis");
    expect(texto(watch)).toContain("De pago");
    // 12.9 the card with the event page's own row: a face for every fighter.
    expect(html.match(/data-card-row=/g)).toHaveLength(3);
    expect(html).not.toContain('data-testid="bout-row"');
    expect(t).toContain("Cartelera de la próxima velada");
    expect(t).toMatch(/el favorito más claro de la noche/);
  });

  // [e-titular] Ronda 3 (7-dic-2026): an evening weeks away with no odds yet gets
  // the event page's own headline (cardHeadlineNoOdds), the day and the bouts.
  it("e-titular: with no odds yet, the event page's headline without odds over the card", async () => {
    setEvent(true, BOUTS.map((b) => ({ ...b, oddsRed: null, oddsBlue: null })));
    const html = await renderAt("2026-11-29T12:00:00+01:00");
    const card = texto(html.slice(html.indexOf('id="cartelera"')));
    expect(card).toContain("Sábado 5 de diciembre: 3 combates, con Adesanya contra Magomedov como estelar");
    expect(card).toContain(
      "Las casas aún no tienen cuota para ningún combate. Cuando la pongan, aquí saldrá el favorito más claro de la noche.",
    );
    expect(html.match(/class="card-top"/g)).toHaveLength(1);
  });

  // [fecha-velada] The page said «domingo, 17 de enero» and, lower down, «Sábado 16 de enero».
  it("fecha-velada: a night after midnight in Spain, the same two days in every place", async () => {
    setEvent(false, BOUTS.map((b) => ({ ...b, oddsRed: null, oddsBlue: null })));
    Object.assign(data.candidate!, { eventDate: "2027-01-16", prelimsTime: null, startTime: "2027-01-17 01:00:00+00" });
    Object.assign(data.detail!, { eventDate: "2027-01-16", startTime: "2027-01-17 01:00:00+00" });
    const t = texto(await renderAt("2026-12-14T12:00:00+01:00"));
    expect(t).toContain("la noche del sáb 16 al dom 17 ene, a las 02:00");
    expect(t.match(/noche del sáb 16 al dom 17 ene/gi)?.length).toBeGreaterThanOrEqual(4);
    expect(t).not.toMatch(/16 de enero|17 de enero/);
  });

  // [ev-13] The box writes each segment's hour; the clock under it repeated them, and ran in seconds.
  it("ev-13: the clock has days, hours and minutes, and the hours are written once", async () => {
    setEvent(false);
    const html = await renderAt("2026-11-29T12:00:00+01:00");
    const clock = /<div class="clock">([\s\S]*?)<\/div>/.exec(html)![1];
    expect([...clock.matchAll(/<small>([^<]+)<\/small>/g)].map((m) => m[1])).toEqual(["días", "horas", "min"]);
    expect(html).not.toContain("clock__sub");
    const panel = texto(html.slice(html.indexOf('class="panel vel"'), html.indexOf("</aside>")));
    expect(panel.match(/19:00/g), "the main card's hour, once in the box").toHaveLength(1);
    // its name says Spain's hour, whatever the server's zone
    expect(html).toContain('aria-label="Cuenta atrás hasta las preliminares del sábado 5 de diciembre a las 16:00"');
  });

  it("e-titular: live, no headline over the card (the scoreboard's rows), odds or not", async () => {
    setEvent(false, BOUTS.map((b) => ({ ...b, oddsRed: null, oddsBlue: null })));
    const html = await renderAt("2026-12-05T20:10:00+01:00");
    expect(html).not.toContain('class="card-top"');
    expect(html).not.toContain("Las casas aún no tienen cuota");
  });

  it("in the air: «Sí», «Seguirlo en directo» and the card still with the live row", async () => {
    setEvent(false);
    const html = await renderAt("2026-12-05T20:10:00+01:00");
    const t = texto(html);
    expect(html.match(/>(Sí|No)<\/p>/g)).toEqual([">Sí</p>"]);
    expect(t).toContain("Hay UFC ahora mismo, en directo.");
    expect(html).toMatch(/<a class="btn btn--go" href="\/en-vivo">Seguirlo en directo/);
    expect(html).toContain('data-testid="bout-row"');
    expect(html).not.toMatch(/data-card-row=/);
    expect(t).toContain("La cartelera");
  });

  it("no evening announced: says so, no card, and points at the calendar", async () => {
    const html = await renderAt("2026-11-29T12:00:00+01:00");
    const t = texto(html);
    expect(html.match(/>(Sí|No)<\/p>/g)).toEqual([">No</p>"]);
    expect(t).toContain("Ahora mismo no hay ninguna velada anunciada en el calendario.");
    expect(html).toMatch(/<a class="btn btn--line" href="\/eventos">Ver el calendario/);
    expect(html).not.toContain('class="watch"');
    expect(html).not.toMatch(/data-card-row=/);
  });
});
