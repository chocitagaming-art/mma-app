import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EventForecasts, ForecastHistory, FrozenForecast } from "@/lib/forecasts";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// [p-2] /eventos/[id] «Pronósticos de la velada»: the block of the forecasts
// frozen in fight_forecasts, between the card and the videos. Same harness as
// event-figures-page.test.ts. The owner's rule (1-dic): the block can never
// take the page down — a failed read, or a builder that throws, is a page
// without the block.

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

const data: {
  detail: EventDetail | null;
  forecasts: () => Promise<EventForecasts | null>;
  history: ForecastHistory | null;
} = {
  detail: null,
  forecasts: async () => null,
  history: null,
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
  getMainFightFigures: async () => ({ official: [], sample: null, scorecards: [] }),
}));
vi.mock("@/lib/queries/model-forecasts", () => ({
  getEventForecasts: () => data.forecasts(),
  getForecastHistory: async () => data.history,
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


function fc(source: FrozenForecast["source"], fightId: number, redId: number, blueId: number, pRed: number): FrozenForecast {
  return { source, fightId, redId, blueId, pRed, reason: null, lowConfidence: false, factors: [] };
}

// The 1105's real frozen model and bookmakers for those four bouts (base, 7-dic).
const FROZEN_1105: EventForecasts = {
  ours: [],
  model: [
    fc("model", 22315, 7090, 6271, 0.4287),
    { ...fc("model", 21249, 6229, 9151, 0.5668), lowConfidence: true },
    fc("model", 21251, 1807, 6543, 0.365),
    fc("model", 21253, 6295, 6347, 0.646),
  ],
  casas: [
    fc("casas", 22315, 7090, 6271, 0.605),
    fc("casas", 21249, 6229, 9151, 0.2674),
    fc("casas", 21251, 1807, 6543, 0.449),
    fc("casas", 21253, 6295, 6347, 0.615),
  ],
};

async function renderAt(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  return renderToStaticMarkup(await EventDetailPage({ params: Promise.resolve({ id: "1105" }) }));
}

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const block = (html: string) => html.match(/<section[^>]*id="pronosticos"[\s\S]*?<\/section>/)?.[0] ?? null;
const divInsideP = (html: string) => [...html.matchAll(/<p[\s>][\s\S]*?<\/p>/g)].filter((m) => /<div[\s>]/.test(m[0]));

afterEach(() => {
  vi.useRealTimers();
  data.detail = null;
  data.forecasts = async () => null;
  data.history = null;
});

// The 1105 as the base measures it (7-dic): model 9 of 14, the bookmakers 9 of 14;
// and the UFC 335 frozen on Friday 11 but not fought yet.
const HISTORY: ForecastHistory = {
  measured: 1,
  rows: [
    { eventId: 1097, name: "UFC 335: Oliveira vs. Lopes", date: "2026-12-11T23:00:00.000Z", fights: 13, sources: ["model", "casas"], finished: false, measured: false, scores: {} },
    {
      eventId: 1105,
      name: "UFC Fight Night: Adesanya vs. Kopylov",
      date: "2026-12-04T23:00:00.000Z",
      fights: 14,
      sources: ["model", "casas"],
      finished: true,
      measured: true,
      scores: {
        model: { ok: 9, n: 14, even: 0, brier: 0.2346 },
        casas: { ok: 9, n: 14, even: 0, brier: 0.2412 },
      },
    },
  ],
  totals: {
    model: { ok: 9, n: 14, even: 0, brier: 0.2346 },
    casas: { ok: 9, n: 14, even: 0, brier: 0.2412 },
  },
};
const history = (html: string) => html.match(/<section[^>]*id="historial"[\s\S]*?<\/section>/)?.[0] ?? null;

describe("/eventos/[id] · Historial de aciertos", () => {
  it("under the block: the model's hits in the measured nights, the bookmakers beside, and the night not measured yet", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    data.history = HISTORY;
    const html = await renderAt("2026-12-07T10:00:00Z");
    const h = history(html);
    expect(h).not.toBeNull();
    const t = texto(h!);
    expect(t).toContain("Historial de aciertos");
    // One night: said as one, not inflated.
    expect(t).toContain("El modelo acertó 9 de 14 en la única velada medida");
    expect(t).toContain("1 velada medida");
    expect(t).toContain("Favorito de las casas");
    expect(t).toContain("Brier 0,2346");
    expect(t).toContain("Adesanya vs. Kopylov");
    expect(t).toContain("Oliveira vs. Lopes");
    expect(t).toContain("Sin medir todavía");
    // No «Pronóstico MMA Status» column: there is no «ours» frozen.
    expect(t).not.toContain("Pronóstico MMA Status");
    expect(divInsideP(html)).toEqual([]);
  });

  it("«Cómo se mide» defines Brier as what forecasts.ts computes: the mean SQUARED error", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    data.history = HISTORY;
    const t = texto(history(await renderAt("2026-12-07T10:00:00Z"))!);
    // A 50 % forecast is 0,50 away from what happened, but scores 0,25.
    expect(t).not.toContain("distancia media");
    expect(t).toMatch(/Brier[^.]*al cuadrado/);
    expect(t).toContain("0,25");
  });

  it("no block (nothing frozen for this event) → no history either", async () => {
    setEvent();
    data.forecasts = async () => ({ ours: [], model: [], casas: [] });
    data.history = HISTORY;
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(history(html)).toBeNull();
  });

  it("the history read failed (null) → the block without the band", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    data.history = null;
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(block(html)).not.toBeNull();
    expect(history(html)).toBeNull();
  });
});

describe("/eventos/[id] · Pronósticos de la velada", () => {
  it("1105 the day after: one row per fight with the model's pick, its tier and hit or miss", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    const html = await renderAt("2026-12-07T10:00:00Z");
    const b = block(html);
    expect(b).not.toBeNull();
    const t = texto(b!);
    expect(t).toContain("Pronósticos de la velada");
    expect(b!.match(/<li class="pv[ "]/g)).toHaveLength(4);
    // Model picks: Kopylov ✓, Santos ✓, Filho ✓, Tulio ✗ (Park won).
    expect(t).toContain("El modelo acertó 3 de 4");
    expect(b!.match(/data-verdict="hit"/g)).toHaveLength(3);
    expect(b!.match(/data-verdict="miss"/g)).toHaveLength(1);
    expect(t).toContain("Modelo MMA Status");
    expect(t).toMatch(/Kopylov\s*57\s*%/);
    // Santos 57 % with few data: «Media», never «Alta»; Tulio 65 % is «Alta».
    expect(t).toContain("Confianza alta");
    expect(t).toContain("Pocos datos");
    // The bookmakers to compare, and the mark where they back the other one.
    expect(t).toContain("Casas:");
    expect(t).toContain("otro favorito");
    // DESIGN rule 3: no red fill in the block.
    expect(b).not.toMatch(/plate--tally/);
    expect(divInsideP(html)).toEqual([]);
  });

  it("before the night: no hit or miss and the headline counts the tiers", async () => {
    setEvent();
    // Friday: the same card without results.
    data.detail!.bouts = data.detail!.bouts.map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
    data.forecasts = async () => FROZEN_1105;
    const html = await renderAt("2026-12-04T18:00:00Z");
    const b = block(html)!;
    expect(b).not.toMatch(/data-verdict=/);
    expect(texto(b)).toContain("El modelo: 1 combate claro, 3 de confianza media");
  });

  it("nothing frozen for the event → no block (and the rest of the page is there)", async () => {
    setEvent();
    data.forecasts = async () => ({ ours: [], model: [], casas: [] });
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(block(html)).toBeNull();
    expect(html).toContain('id="h1"');
  });

  it("on the air (main event under way, no result yet) → neither the block nor the history band", async () => {
    setEvent();
    data.detail!.bouts = data.detail!.bouts.map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
    data.forecasts = async () => FROZEN_1105;
    data.history = HISTORY;
    // Saturday 5, 22:00 UTC: one hour into the main card.
    const html = await renderAt("2026-12-05T22:00:00Z");
    expect(block(html)).toBeNull();
    expect(history(html)).toBeNull();
    expect(html).toContain('id="h1"');
  });

  it("the read failed (null) → no block", async () => {
    setEvent();
    data.forecasts = async () => null;
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(block(html)).toBeNull();
    expect(html).toContain('id="h1"');
  });

  it("even a read that THROWS does not take the page down: the page comes without the block", async () => {
    setEvent();
    data.forecasts = () => Promise.reject(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(block(html)).toBeNull();
    expect(html).toContain('id="h1"');
  });
});

describe("/eventos/[id] · chip «Predicciones pasadas» [d-12]", () => {
  const chip = (html: string) => html.match(/<a[^>]*class="[^"]*\bpv2__chip\b[^"]*"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? null;

  it("in the block's header, it takes to the history band below", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    data.history = HISTORY;
    const html = await renderAt("2026-12-07T10:00:00Z");
    const c = chip(block(html)!);
    expect(c).not.toBeNull();
    expect(c).toMatch(/href="#historial"/);
    expect(texto(c!)).toBe("Predicciones pasadas");
    expect(history(html)).not.toBeNull();
  });

  it("no history band (the read failed) → no chip: it would lead nowhere", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    data.history = null;
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(chip(html)).toBeNull();
  });
});

describe("/eventos/[id] · enlace a «Cómo predecimos» [p-5]", () => {
  it("the block links it with the same words as every other forecast of the model", async () => {
    setEvent();
    data.forecasts = async () => FROZEN_1105;
    const html = await renderAt("2026-12-07T10:00:00Z");
    expect(block(html)).toMatch(/<a[^>]*href="\/como-predecimos"[^>]*>¿Cómo lo calculamos\?<\/a>/);
  });

  // Our own forecast (model, odds and analysis) is not what that page explains:
  // it is about the model only, and says the odds never enter it.
  it("with OUR forecast as the headline, the link names what the page explains: the model", async () => {
    setEvent();
    data.forecasts = async () => ({ ...FROZEN_1105, ours: FROZEN_1105.model.map((f) => ({ ...f, source: "ours" as const })) });
    const b = block(await renderAt("2026-12-07T10:00:00Z"))!;
    expect(texto(b)).toContain("con el modelo y las casas para comparar");
    expect(b).toMatch(/<a[^>]*href="\/como-predecimos"[^>]*>Cómo funciona el modelo<\/a>/);
    expect(b).not.toContain("¿Cómo lo calculamos?");
  });
});
