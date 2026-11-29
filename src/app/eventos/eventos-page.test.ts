import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { EventBout, EventDetail, EventListResult, UpcomingEventItem } from "@/lib/types";

// /eventos in the Retransmisión design (s22, tanda 4, final/eventos.html). The
// page against the real base is measured in e2e/eventos.spec.ts (and the
// WebKit search, i10); here, with a made-up calendar:
//   · one h1, «Eventos», inside the cage band, with the headline from the data;
//   · the card of the week INSIDE that same band (poster, «Próxima velada»,
//     days left, estelar and co-estelar, «Favorito de las casas», «Ver la
//     cartelera», «Entradas»), and not repeated in the list below;
//   · the list by month: poster thumbnail or typographic badge, «1 pelea»,
//     «Cartelera por confirmar», «Rivales por anunciar», the tier label;
//   · NO broadcast channel anywhere (i9: the scraper guesses it from the name);
//   · ?view=pasados: «N veladas celebradas», no card of the week, the year in
//     the count, the pages keep the year, and the empty states (4.8, 4.12).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/eventos",
  useSearchParams: () => new URLSearchParams(),
}));

const data: {
  upcoming: UpcomingEventItem[];
  past: EventListResult;
  years: number[];
  detail: EventDetail | null;
} = {
  upcoming: [],
  past: { events: [], total: 0, page: 1, totalPages: 1 },
  years: [],
  detail: null,
};
const askedPast: unknown[][] = [];
vi.mock("@/lib/queries/events", () => ({
  getUpcomingEvents: async () => data.upcoming,
  getPastEvents: async (...args: unknown[]) => {
    askedPast.push(args);
    return data.past;
  },
  getEventYears: async () => data.years,
  getEventDetail: async () => data.detail,
}));

const { default: EventosPage } = await import("@/app/eventos/page");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function upcoming(id: number, name: string, eventDate: string | null, extra: Partial<UpcomingEventItem> = {}): UpcomingEventItem {
  return {
    id,
    name,
    headliner: null,
    eventDate,
    startTime: null,
    location: "T-Mobile Arena, Las Vegas (EE. UU.)",
    imageUrl: null,
    // i9: the base still holds the guess; the page must not print it.
    broadcast: id % 2 ? "PPV" : "ESPN+ / Fight Pass",
    ticketUrl: null,
    tagline: null,
    fightCount: 12,
    tier: "fight_night",
    ...extra,
  };
}

function fighter(id: number, name: string, rank: number | null) {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

function bout(fightId: number, red: ReturnType<typeof fighter>, blue: ReturnType<typeof fighter>, extra: Partial<EventBout> = {}): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 5,
    winnerId: null,
    boutOrder: fightId,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red,
    blue,
    ...extra,
  };
}

const WEEK = upcoming(1105, "UFC Fight Night: Adesanya vs. Magomedov", "2026-12-05", {
  location: "The Venue, Riad (Arabia Saudí)",
  imageUrl: "https://www.ufc.com/poster-1105.jpg",
  ticketUrl: "https://www.ufc.com/tickets/1105",
  startTime: "2026-12-05 18:00:00+00",
  fightCount: 14,
});

const DETAIL = {
  id: 1105,
  name: WEEK.name,
  eventDate: "2026-12-05",
  location: WEEK.location,
  status: "upcoming",
  startTime: "2026-12-05 18:00:00+00",
  prelimsTime: "2026-12-05 15:00:00+00",
  earlyPrelimsTime: null,
  imageUrl: WEEK.imageUrl,
  broadcast: "ESPN+ / Fight Pass",
  bouts: [
    bout(1, fighter(10, "Israel Adesanya", 9), fighter(11, "Shara Magomedov", 14), { oddsRed: 1.6, oddsBlue: 2.3 }),
    bout(2, fighter(12, "Ian Machado Garry", 0), fighter(13, "Shavkat Amosov", 12), { weightClass: "Welterweight" }),
    bout(3, fighter(14, "Otro Uno", null), fighter(15, "Otro Dos", null)),
  ],
  cancelledBouts: [],
} as unknown as EventDetail;

async function render(params: Record<string, string> = {}) {
  return renderToStaticMarkup(await EventosPage({ searchParams: Promise.resolve(params) }));
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // The mock-up's «today»: Friday 27 Nov 2026, noon in Madrid.
  vi.setSystemTime(new Date("2026-11-27T11:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

describe("/eventos · próximos", () => {
  it("un h1 en la banda de jaula, el titular del dato y los enlaces Próximos / Pasados con su número", async () => {
    data.upcoming = [
      WEEK,
      upcoming(1106, "UFC 335: Oliveira vs. Lopes", "2026-12-12", { fightCount: 8 }),
      upcoming(1107, "UFC Fight Night: Pyfer vs. Nickal", "2027-02-13", { fightCount: 1 }),
    ];
    data.past = { events: [], total: 795, page: 1, totalPages: 34 };
    data.detail = DETAIL;
    const html = await render();
    const t = texto(html);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 class="rotulo__t" id="h1">Eventos<\/h1>/);
    // Every rule of eventos.css hangs from .evts (after the poster's preload link).
    expect(html.replace(/^(<link [^>]*\/>)+/, "")).toMatch(/^<div class="evts">/);
    expect(t).toContain("Calendario y resultados de la UFC · hoy, viernes 27 nov");
    expect(t).toContain("3 veladas anunciadas hasta febrero");
    expect(t).toContain("Y 795 ya celebradas");
    expect(html).toMatch(/<a aria-current="page" href="\/eventos"[^>]*>Próximos <small>3<\/small><\/a>/);
    expect(html).toMatch(/<a href="\/eventos\?view=pasados"[^>]*>Pasados <small>795<\/small><\/a>/);
    // The search box keeps its accessible name (e2e/buscadores.spec.ts).
    expect(html).toContain('aria-label="Buscar evento por nombre"');
  });

  it("la velada de la semana va DENTRO de la misma banda y no se repite en la lista", async () => {
    const html = await render();
    const t = texto(html);
    // One cage band at the top, holding both the header and the week's card.
    expect(html.match(/class="band jaula air encendida/g)).toHaveLength(1);
    const banda = html.slice(0, html.indexOf("</section>"));
    expect(banda).toContain("data-week");
    expect(banda).toContain("Próxima velada");
    expect(banda).toMatch(/<img[^>]+src="https:\/\/www\.ufc\.com\/poster-1105\.jpg"[^>]+width="768"[^>]+height="512"/);
    expect(texto(banda)).toContain("Adesanya vs. Magomedov");
    expect(texto(banda)).toContain("UFC Fight Night · 14 peleas");
    // 8 days in Madrid from Friday 27 to Saturday 5.
    expect(texto(banda)).toMatch(/8 días/);
    expect(texto(banda)).toContain("Preliminares a las 16:00 y estelar a las 19:00 (hora de España)");
    expect(texto(banda)).toContain("Estelar Israel Adesanya #9 vs. Shara Magomedov #14 · Peso Medio");
    expect(texto(banda)).toContain("Co-estelar Ian Machado Garry Campeón vs. Shavkat Amosov #12 · Peso Wélter");
    expect(banda).toContain("Favorito de las casas");
    expect(banda).toContain("Las casas de apuestas dan a Israel Adesanya un 59 % y a Shara Magomedov un 41 %");
    expect(banda).toMatch(/class="btn btn--go" href="\/eventos\/1105"[^>]*>Ver la cartelera/);
    expect(banda).toMatch(/class="btn btn--line" href="https:\/\/www\.ufc\.com\/tickets\/1105"/);
    // Below, only the other two.
    const lista = html.slice(html.indexOf("</section>"));
    expect(lista).not.toContain('href="/eventos/1105"');
    expect(t).toContain("Oliveira vs. Lopes");
  });

  it("la parrilla por meses: placa tipográfica sin póster, «1 pelea» y sin canal de emisión (i9)", async () => {
    const html = await render();
    const t = texto(html);
    expect(html).toMatch(/<h3 class="month">Diciembre <small>2026<\/small><\/h3>/);
    expect(html).toMatch(/<h3 class="month">Febrero <small>2027<\/small><\/h3>/);
    expect(html.match(/data-event-row/g)).toHaveLength(2);
    expect(t).toContain("1 pelea");
    expect(t).not.toMatch(/\b1 peleas\b/);
    // UFC 335 has no poster: its number in an ink plate.
    expect(html).toMatch(/ev__k ev__k--ppv[^>]*><span><b>335<\/b><small>UFC<\/small>/);
    // i9: the guessed channel is nowhere.
    expect(t).not.toMatch(/PPV|ESPN\+|Fight Pass|Emisión/);
    expect(t).toContain("Las fechas son las de la sede");
  });

  it("con póster: miniatura con tamaño reservado y en diferido; el tipo de velada rotulado; por confirmar", async () => {
    data.upcoming = [
      WEEK,
      upcoming(1108, "UFC: TBD vs. TBD", "2026-12-11", { fightCount: 0 }),
      upcoming(1109, "UFC Fight Night: Rodriguez vs. Garcia", "2027-01-16", {
        imageUrl: "https://www.ufc.com/poster-1109.jpg",
        ticketUrl: "https://www.ufc.com/tickets/1109",
      }),
      upcoming(1110, "Dana White's Contender Series 2027: Week 1", "2027-01-20", { tier: "dwcs", fightCount: 5 }),
    ];
    const html = await render();
    const t = texto(html);
    expect(html).toMatch(/<img[^>]+alt="Póster de UFC Fight Night: Rodriguez vs. Garcia"[^>]+loading="lazy"[^>]+width="144"[^>]+height="144"/);
    expect(t).toContain("Rivales por anunciar");
    expect(t).toContain("Cartelera por confirmar");
    expect(t).toContain("Contender Series");
    expect(html).toMatch(/aria-label="Entradas para UFC Fight Night: Rodriguez vs. Garcia \(web oficial\)"/);
    // A row without tickets has no «Entradas».
    expect(html).not.toContain('aria-label="Entradas para UFC: TBD vs. TBD');
  });

  it("sin próximos: «Próximos eventos en camino» y ninguna velada de la semana (4.8)", async () => {
    data.upcoming = [];
    data.detail = null;
    const html = await render();
    const t = texto(html);
    expect(t).toContain("Próximos eventos en camino");
    expect(html).not.toContain("data-week");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });
});

describe("/eventos · pasados", () => {
  it("«N veladas celebradas», sin la velada de la semana, con el filtro de año y las páginas", async () => {
    data.upcoming = [WEEK];
    data.detail = DETAIL;
    data.years = [2026, 2025, 2019];
    data.past = {
      events: [
        { id: 1100, name: "UFC Fight Night: Prochazka vs. Stirling", eventDate: "2026-11-21", location: "Doha (Catar)", imageUrl: null, fightCount: 1 },
        { id: 1099, name: "UFC 334: Gane vs. Hokit", eventDate: "2026-11-14", location: "Nueva York", imageUrl: "https://x/p.jpg", fightCount: 13 },
      ],
      total: 795,
      page: 1,
      totalPages: 34,
    };
    const html = await render({ view: "pasados" });
    const t = texto(html);
    expect(t).toContain("795 veladas celebradas");
    expect(t).toContain("La última, Prochazka vs. Stirling (21 nov)");
    expect(html).not.toContain("data-week");
    expect(html).toMatch(/<a aria-current="page" href="\/eventos\?view=pasados"/);
    expect(t).toContain("795 eventos celebrados");
    expect(t).toContain("1 pelea");
    expect(t).not.toMatch(/\b1 peleas\b/);
    expect(html).toContain('id="filter-anio"');
    expect(html).toContain('aria-label="Páginas de eventos pasados"');
    expect(html).toContain('href="/eventos?view=pasados&amp;page=2"');
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });

  it("con un año: «Eventos de 2019», y las páginas no pierden el año", async () => {
    data.past = { ...data.past, total: 30, totalPages: 2 };
    askedPast.length = 0;
    const html = await render({ view: "pasados", anio: "2019" });
    expect(texto(html)).toMatch(/Eventos de 2019 · 30 celebrados/);
    expect(askedPast).toContainEqual([1, 2019]);
    expect(html).toContain('href="/eventos?view=pasados&amp;anio=2019&amp;page=2"');
  });

  it("sin eventos: «No hay eventos para mostrar» (4.12)", async () => {
    data.past = { events: [], total: 0, page: 1, totalPages: 0 };
    const html = await render({ view: "pasados", anio: "1990" });
    expect(texto(html)).toContain("No hay eventos para mostrar");
  });
});
