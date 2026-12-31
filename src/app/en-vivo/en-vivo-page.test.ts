import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { parseEventTimestamp } from "@/lib/event-time";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";
import type { EnVivoFixtureState, LiveSnapshot } from "@/lib/live-snapshot";

// «estados-directo» (tanda 6b, piece B12; META 1 of plan-t6b): /en-vivo as a
// whole, rendered on the server for each of its seven states. The data are the
// canned ones of the e2e (EN_VIVO_FIXTURE=1 + the `en_vivo_fixture` cookie):
// the frozen 1100 replayed at the instant of each state (lib/__fixtures__/
// en-vivo-estados.ts), so the page is the real chain loadLiveSnapshot →
// buildLiveView → loadLiveExtras → blocks, with no hand-written view.
//
// Each state: its h1 or plate, its srMessage EXACTLY in the page's one p.sr,
// its pace (20 s, 90 s or none), «Provisional» once it is over, and the player
// or its switched-off screen as screenOff says (P0-3: never from the page
// state). Plus the two live regions (amendment 10) and the vocabulary.

const fixture: { cookie: EnVivoFixtureState | undefined; tweak: ((s: LiveSnapshot) => LiveSnapshot) | null } = {
  cookie: undefined,
  tweak: null,
};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "en_vivo_fixture" && fixture.cookie ? { name, value: fixture.cookie } : undefined,
  }),
}));
// Canned mode never touches the base: a query here is a bug.
vi.mock("@/lib/db", () => ({
  sql: async () => {
    throw new Error("canned /en-vivo touched the base");
  },
}));
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  cacheTag: () => {},
  cacheLife: () => {},
  revalidateTag: () => {},
}));
// AutoRefresh (client) needs the app router and the Server Action.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }),
  usePathname: () => "/en-vivo",
  useSearchParams: () => new URLSearchParams(),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/app/en-vivo/actions", () => ({ refrescarDirecto: async () => ({ ok: true }) }));
// The canned event writes its video by hand: YouTube detection is never asked.
vi.mock("@/lib/ufc-tv", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ufc-tv")>()),
  getLivePick: async () => {
    throw new Error("canned /en-vivo asked YouTube for the live video");
  },
}));
// The real loadLiveSnapshot, with an optional tweak of what it returns.
vi.mock("@/lib/live-snapshot", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/live-snapshot")>();
  return {
    ...real,
    loadLiveSnapshot: async (...args: Parameters<typeof real.loadLiveSnapshot>) => {
      const snap = await real.loadLiveSnapshot(...args);
      return fixture.tweak ? fixture.tweak(snap) : snap;
    },
  };
});

const page = await import("@/app/en-vivo/page");
// The broadcast player takes its turn from the layout's provider.
const { PlaybackTurnProvider } = await import("@/components/playback/playback-turn-provider");
const LivePage = page.default;

// A Saturday afternoon in Madrid: every canned state is moved to this instant.
const NOW = "2026-12-05T13:00:00Z";

const texto = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#x27;|&quot;|&amp;/g, (m) => ({ "&nbsp;": " ", "&#x27;": "'", "&quot;": '"', "&amp;": "&" })[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();

async function render(state: EnVivoFixtureState): Promise<string> {
  fixture.cookie = state;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  return renderToStaticMarkup(createElement(PlaybackTurnProvider, null, await LivePage()));
}

/** The text of the page's own live region (p.sr). */
function srMessages(html: string): string[] {
  return [...html.matchAll(/<p class="sr" aria-live="polite"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => texto(m[1]));
}

/** Every live region: aria-live or role=status (an element with both counts once). */
function liveRegions(html: string): string[] {
  return [...html.matchAll(/<[a-z]+\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => /\saria-live="(polite|assertive)"/.test(tag) || /\srole="(status|alert|log)"/.test(tag));
}

/** The AutoRefresh pace written on its freshness line, or null without it. */
function pace(html: string): number | null {
  const m = /<p class="fresh st__fresh"[^>]*style="--per:(\d+)s"/.exec(html);
  return m ? Number(m[1]) : null;
}

/** The plate and the title of the switched-off screen, or null without it. */
function offScreen(html: string): { plate: string; title: string } | null {
  const m = /<span class="plate plate--dim screen__bug">([^<]*)<\/span><div class="screen__off"><b>([^<]*)<\/b>/.exec(html);
  return m ? { plate: m[1], title: m[2] } : null;
}

/** The switched-off screen's second line (under its title). */
function offWords(html: string): string | null {
  return /<div class="screen__off"><b>[^<]*<\/b><span>([^<]*)<\/span>/.exec(html)?.[1] ?? null;
}

/** The owner's switch («off» in events.live_video_id): no broadcast at all. */
const switchedOff = (s: LiveSnapshot): LiveSnapshot => (s.event ? { ...s, event: { ...s.event, liveVideoId: "off" } } : s);

const DAY_MS = 24 * 60 * 60 * 1000;

/** timestamptz::text one day later («2026-12-05 15:00:00+00» → «2026-12-06 15:00:00+00»). */
function pgPlusDay(value: string | null): string | null {
  const date = parseEventTimestamp(value);
  return date ? new Date(date.getTime() + DAY_MS).toISOString().replace("T", " ").replace(/\.\d+Z$/, "+00") : value;
}

/** The same snapshot with the event one day later (the candidate's day and slots). */
function aDayLater(s: LiveSnapshot): LiveSnapshot {
  if (!s.candidate) return s;
  const c = s.candidate;
  const day = c.eventDate
    ? new Date(Date.parse(`${String(c.eventDate).slice(0, 10)}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10)
    : c.eventDate;
  return {
    ...s,
    candidate: {
      ...c,
      eventDate: day,
      startTime: pgPlusDay(c.startTime),
      prelimsTime: pgPlusDay(c.prelimsTime),
      earlyPrelimsTime: pgPlusDay(c.earlyPrelimsTime),
    },
    event: s.event ? { ...s.event, startTime: pgPlusDay(s.event.startTime) } : s.event,
  };
}

/** The opening tag of the weigh-in's <details> and its summary text, or null without it. */
function weighInFold(html: string): { open: boolean; summary: string } | null {
  const m = /<details class="dir-wi__d"([^>]*)><summary class="dir-wi__s"><span>([^<]*)<\/span>/.exec(html);
  return m ? { open: /\sopen=""/.test(m[1]), summary: m[2] } : null;
}

/** The card's Rótulo: its title and its meta line, as text. */
function cardRotulo(html: string): string {
  const start = html.indexOf('id="card-t"');
  const from = html.lastIndexOf("<div", start) >= 0 ? html.lastIndexOf("<", start) : start;
  return texto(html.slice(from, html.indexOf('<div class="cl"', start)));
}

function count(html: string, re: RegExp): number {
  return html.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`))?.length ?? 0;
}

beforeAll(() => {
  process.env.EN_VIVO_FIXTURE = "1";
  delete process.env.VERCEL_ENV;
});

afterEach(() => {
  vi.useRealTimers();
  fixture.cookie = undefined;
  fixture.tweak = null;
});

describe("/en-vivo · estados-directo (the seven states, canned 1100)", () => {
  it("the metadata says «En directo», never «En vivo»", () => {
    expect(page.metadata.title).toBe("UFC en directo: resultados y estadísticas");
    expect(String(page.metadata.description)).not.toMatch(/en vivo/i);
  });

  it("sin: [d-20] «La sala» on its Tuesday («revive»), its h1, no pace, one live region", async () => {
    const html = await render("sin");
    expect(html).toMatch(/^<div class="dir"[^>]*data-en-vivo-fixture="sin"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    // [d-20 retoques] the canned «sin» has the card's record per round, so the replay is on the
    // page and the h1 says «Revive la última» (the owner's pick, 8-dic); the recap keeps its rótulo.
    expect(html).toMatch(/<h1 class="sala__h" id="idle-h">La sala <span>Revive la última<\/span><\/h1>/);
    expect(texto(html)).toContain("Se enciende sola el");
    // the last night told as the live page: its figures, the main event's film, the model's hits
    expect(html).toContain('data-cifra="methods"');
    expect(html).toContain("La película del estelar");
    expect(texto(html)).toMatch(/El modelo acertó \d+ de \d+/);
    // no face-off of the home, no results table of the home
    expect(html).not.toContain("data-face-off");
    expect(html).not.toContain('class="board');
    expect(srMessages(html)).toEqual(["Ahora no hay velada en directo."]);
    expect(pace(html)).toBeNull();
    expect(liveRegions(html).filter((tag) => !tag.startsWith('<span class="sr-only" aria-live'))).toHaveLength(1);
    // the film's own readout (film-chart-interactive: speaks only the point the reader picks; no refresh here)
    // and, [d-20] with the card's record, the replay's (empty on the server: it speaks only when a fight the
    // reader is playing ends)
    expect(liveRegions(html).length).toBeLessThanOrEqual(3);
    expect(html).toContain('<span class="sr-only" aria-live="polite"></span>');
    // No stage of the night: no duel, no player cell, no card.
    expect(html).not.toContain('class="ahora');
    expect(html).not.toContain('class="tvw"');
    expect(html).not.toContain('data-testid="bout-row"');
  });

  it("sin-semana: [d-20] «La sala» on its Thursday: the week, the schedule, where to watch it and the preview", async () => {
    const html = await render("sin-semana");
    expect(html).toMatch(/^<div class="dir"[^>]*data-en-vivo-fixture="sin-semana"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    expect(html).toMatch(/<h1 class="sala__h" id="idle-h">La sala <span>(Semana de la velada|Pesaje y pronóstico)<\/span><\/h1>/);
    const order = [...html.matchAll(/<section [^>]*aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    // [d-20] the porra «¿Quién gana? Tú contra el modelo» closes the Thursday
    expect(order).toEqual(["idle-h", "semana-t", "horario-t", "ver-t", "previa-t", "porra-t"]);
    expect(html).toContain("Pesaje oficial");
    expect(texto(html)).not.toMatch(/El modelo acertó/);
    expect(srMessages(html)).toEqual(["Ahora no hay velada en directo."]);
    expect(pace(html)).toBeNull();
    // The page's own region, plus the porra's hidden line: empty on the server (and so on
    // hydration), filled only from the visitor's click. The visible score is not a live region:
    // it changes with no click (the stored picks after hydration, the closing timer).
    const porraLine = (tag: string) => tag.startsWith('<p class="sr-only" aria-live="polite"');
    expect(liveRegions(html).filter((tag) => !porraLine(tag))).toHaveLength(1);
    expect(liveRegions(html).filter(porraLine)).toHaveLength(1);
    expect(html).toContain('<p class="sr-only" aria-live="polite"></p>');
    expect(html).not.toMatch(/class="sala__pscore"[^>]*aria-live/);
  });

  it("sin: [d-20] «Revive la última» above the recap, which the server sends readable (the cover is the client's)", async () => {
    const html = await render("sin");
    expect(html).toContain('aria-labelledby="revive-t"');
    expect(html).toContain('data-revive=""');
    expect(texto(html)).toContain("Revive la última");
    expect(texto(html)).toContain("Reproducir");
    // the recap is wrapped by the veil but NOT hidden in the server's markup
    expect(html).toMatch(/<div tabindex="-1" class="rvv__in" data-revive-recap="">/);
    expect(html).not.toContain("data-revive-veil");
    expect(html.indexOf('aria-labelledby="revive-t"')).toBeLessThan(html.indexOf('aria-labelledby="recap-t"'));
  });

  it("sin-viernes: [d-20] «La sala» on its Friday: «Pesaje y pronóstico», the frozen forecast as cards, the porra and the .ics", async () => {
    const html = await render("sin-viernes");
    expect(html).toMatch(/^<div class="dir"[^>]*data-en-vivo-fixture="sin-viernes"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    expect(html).toMatch(/<h1 class="sala__h" id="idle-h">La sala <span>Pesaje y pronóstico<\/span><\/h1>/);
    const order = [...html.matchAll(/<section [^>]*aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["idle-h", "semana-t", "horario-t", "ver-t", "previa-t", "porra-t"]);
    // every fight frozen: the block is «El pronóstico, congelado», drawn as cards, not rows
    expect(texto(html)).toContain("El pronóstico, congelado");
    expect(html).toContain('class="sala__prono"');
    expect(html).not.toContain('class="sala__pvl"');
    expect(html).not.toMatch(/class="sala__pv[ "]/);
    // the 1100's twelve fights, every card frozen
    expect(count(html, /<li class="sala__pc[ "][^>]*data-src="congelado"/)).toBe(12);
    expect(html).not.toContain('data-src="previa"');
    // the weigh-in is the Friday's news
    expect(html).toContain("Pesaje oficial");
    // «Listo para el …»: the broadcast fixed by hand and the model on every fight
    expect(texto(html)).toMatch(/Listo para el \p{L}+/u);
    expect(texto(html)).toMatch(/Vídeo/);
    expect(texto(html)).toMatch(/Modelo/);
    // the porra and the schedule's .ics
    expect(count(html, /class="sala__pq[ "]/)).toBeGreaterThan(0);
    // still open: the porra closes 24 h before the first segment, and the canned Friday stays short of that
    expect(html.slice(html.indexOf('aria-labelledby="porra-t"'))).not.toContain('disabled=""');
    expect(html).toMatch(/href="\/eventos\/1100\/calendario\.ics"/);
    expect(srMessages(html)).toEqual(["Ahora no hay velada en directo."]);
    expect(pace(html)).toBeNull();
  });

  it("previa: the event's h1, «Previa», «La velada empieza hoy a las 16:00.» and 90 s", async () => {
    const html = await render("previa");
    expect(html).toMatch(/^<div class="dir"[^>]*data-en-vivo-fixture="previa"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    expect(html).toMatch(/<h1 class="ev__h" id="ev-h">UFC Fight Night: Prochazka vs. Stirling<\/h1>/);
    expect(texto(html)).toContain("Previa");
    // The prelims open two hours after the previa's instant: 15:00Z = 16:00 in Madrid.
    expect(srMessages(html)).toEqual(["La velada empieza hoy a las 16:00."]);
    expect(pace(html)).toBe(90);
    expect(liveRegions(html)).toHaveLength(2);
    // [d-20] The preview is the broadcast, not «La sala»: no porra here (it closed when the room went).
    expect(html).not.toContain("porra-t");
    // The Spanish preview is on before the first slot: the player plays.
    expect(html).toContain('data-turn="evento"');
    expect(html).not.toContain("screen__off");
  });

  it("combate: «En curso», the fight on in p.sr, 20 s and the player", async () => {
    const html = await render("combate");
    expect(html).toMatch(/data-en-vivo-fixture="combate"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    expect(texto(html)).toContain("En curso");
    expect(srMessages(html)).toEqual(["En curso: Aleksandre Topuria contra Santiago Luna."]);
    expect(pace(html)).toBe(20);
    expect(liveRegions(html)).toHaveLength(2);
    expect(html).toContain('<div class="duel" data-fase="combate"');
    expect(html).toContain('data-turn="evento"');
    expect(html).not.toContain("screen__off");
  });

  it("sellando: «Esperando al ganador», its exact message, 20 s and the same player", async () => {
    const html = await render("sellando");
    expect(texto(html)).toContain("Esperando al ganador");
    // the head's plate and the duel's panel (the card's row keeps its short «Sellando»)
    expect(texto(html)).not.toMatch(/Sellando (el )?resultado/);
    expect(srMessages(html)).toEqual([
      "Combate terminado. Esperando al ganador: ESPN puede tardar varios minutos en darlo.",
    ]);
    expect(pace(html)).toBe(20);
    expect(liveRegions(html)).toHaveLength(2);
    expect(html).toContain('<div class="duel" data-fase="sellando"');
    expect(html).toContain('data-turn="evento"');
  });

  it("resultado: «Finalizada» + «Provisional», Luna's win from the data, 20 s", async () => {
    const html = await render("resultado");
    const t = texto(html);
    expect(t).toContain("Finalizada");
    expect(t).toContain("Provisional");
    const [msg] = srMessages(html);
    expect(msg).toMatch(/^Resultado provisional: Santiago Luna gana a Aleksandre Topuria por decisión/);
    expect(msg).toMatch(/, asalto 3, 5:00\. Perdió el favorito de las casas\.$/);
    expect(pace(html)).toBe(20);
    expect(liveRegions(html)).toHaveLength(2);
    expect(html).toContain('<div class="duel" data-fase="resultado"');
    expect(html).toContain('data-turn="evento"');
  });

  it("resultado (D9b): from second 0, «A continuación» with the next fight and its favourite", async () => {
    const html = await render("resultado");
    expect(html).toMatch(/<div class="duel" data-fase="resultado"[^>]* data-next=""/);
    const t = texto(html);
    expect(t).toContain("A continuación Cannonier vs. Aliskerov");
    // texto() turns each tag into a space: «casas :»
    expect(t).toMatch(/Combate 8 de 12 · Favorito de las casas ?: Aliskerov \d+\s%/);
  });

  it("entre: «Entre combates» and the next fight named, 20 s, the free stream still on", async () => {
    const html = await render("entre");
    expect(texto(html)).toContain("Entre combates");
    const [msg] = srMessages(html);
    expect(msg).toMatch(/^Entre combates\. Siguiente: .+ contra .+\.$/);
    expect(pace(html)).toBe(20);
    expect(liveRegions(html)).toHaveLength(2);
    // P0-3: «entre» never switches the player off by itself.
    expect(html).toContain('data-turn="evento"');
    expect(html).not.toContain("screen__off");
  });

  it("terminado: «Finalizado», 12 de 12, no pace, «Provisional», and the switched-off screen", async () => {
    const html = await render("terminado");
    const t = texto(html);
    expect(t).toContain("Finalizado");
    expect(t).toContain("Provisional");
    expect(srMessages(html)).toEqual(["Velada terminada: 12 de 12 combates resueltos."]);
    expect(pace(html)).toBeNull();
    expect(liveRegions(html)).toHaveLength(1);
    // The event is over: the broadcast embed paints nothing, the screen says why.
    expect(html).not.toContain('data-turn="evento"');
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="terminado"/);
    expect(t).toContain("La velada ha terminado");
  });

  it("previa with no video, the day of the event: the screen says «hoy» and the hour", async () => {
    fixture.tweak = switchedOff;
    const html = await render("previa");
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="previa"/);
    expect(offScreen(html)).toEqual({
      plate: "Hoy a las 16:00",
      title: "La velada empieza hoy a las 16:00",
    });
    // 5-dic: «La UFC emite gratis las preliminares en su canal de YouTube» did not happen in the 1105
    // (prelims only on Fight Pass). With no video, the screen promises no free signal.
    expect(offWords(html)).toBe("Si la UFC abre una emisión gratis en YouTube, saldrá aquí.");
  });

  it("previa with no video, the day before (Friday 14:00 for a Saturday 16:00): «mañana», never a bare hour gone by", async () => {
    // The pre phase opens 24 h ahead (PRE_WINDOW_MS): the same canned previa
    // with the event a day later is the Friday afternoon, no video detected.
    fixture.tweak = (s) => switchedOff(aDayLater(s));
    const html = await render("previa");
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="previa"/);
    expect(offScreen(html)).toEqual({
      plate: "Mañana a las 16:00",
      title: "La velada empieza mañana a las 16:00",
    });
    // 5-dic: «La UFC emite gratis las preliminares en su canal de YouTube» did not happen in the 1105
    // (prelims only on Fight Pass). With no video, the screen promises no free signal.
    expect(offWords(html)).toBe("Si la UFC abre una emisión gratis en YouTube, saldrá aquí.");
    // The screen and the page's live region say the same day.
    expect(srMessages(html)).toEqual(["La velada empieza mañana a las 16:00."]);
  });

  it("a prelims slot with no free video: the switched-off screen says there is no free signal", async () => {
    // «combate» plays at 17:52Z: the prelims on the air, the main card at 18:00Z.
    fixture.tweak = switchedOff;
    const html = await render("combate");
    expect(html).not.toContain('data-turn="evento"');
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="sin-senal"/);
    expect(offScreen(html)).toEqual({ plate: "Fuera de emisión", title: "Sin señal en abierto" });
  });

  it("a main card slot with no free video: the switched-off screen says the main card is not free", async () => {
    // The owner's switch («off» in events.live_video_id) on the canned night,
    // at «entre» (18:17Z, the main card on since 18:00Z).
    fixture.tweak = (s) => (s.event ? { ...s, event: { ...s.event, liveVideoId: "off" } } : s);
    const html = await render("entre");
    expect(html).not.toContain('data-turn="evento"');
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="estelar"/);
    const t = texto(html);
    expect(t).toContain("El estelar no se emite gratis");
    // 5-dic: no «solo da en abierto las preliminares»: the 1105 gave not even those.
    expect(offWords(html)).toBe("Aquí solo sale lo que la UFC emite gratis en su canal de YouTube.");
    expect(t).not.toMatch(/emite gratis las preliminares|solo da en abierto las preliminares/);
    // D4: no pay platform named.
    expect(t).not.toMatch(/ESPN\+|Fight Pass|DAZN/);
  });
  // P0-4 when the page arrives (review of 2-dic): at 769-900 px .tvw bleeds to
  // the edges and the skeleton's monitor stays in the player's 768 px column;
  // the switched-off screen went edge to edge (900 × 506 against 768 × 432).
  // It sits in the SAME column as EventLiveEmbed and the skeleton's monitor.
  it("the switched-off screen sits in the player's own column (LIVE_PLAYER_COLUMN.page), every reason", async () => {
    const column = `<div class="tvw"><div class="mx-auto w-full ${LIVE_PLAYER_COLUMN.page}"><div class="screen mon"`;
    expect(await render("terminado")).toContain(column);
    fixture.tweak = switchedOff;
    expect(await render("entre")).toContain(column);
  });
});

describe("/en-vivo · the page around the states", () => {
  const LIVE: EnVivoFixtureState[] = ["previa", "combate", "sellando", "resultado", "entre", "terminado"];

  it("one p.sr, the fixture mark on the root, and the player's cell in every live state", async () => {
    for (const state of LIVE) {
      const html = await render(state);
      expect(srMessages(html), state).toHaveLength(1);
      expect(count(html, /data-en-vivo-fixture=/), state).toBe(1);
      expect(html, state).toMatch(/^<div class="dir"/);
      // The same cell of the AHORA grid, whatever the state: one .tvw.
      expect(count(html, /<div class="tvw"/), state).toBe(1);
      expect(html, state).toContain('<section class="ahora air" aria-labelledby="ev-h">');
    }
  });

  it("the card is LiveBoutRow (finished ones, a line while the night is on): 12 rows, in two groups", async () => {
    for (const [state, lines] of [["combate", 6], ["terminado", 0]] as const) {
      const html = await render(state);
      expect(count(html, /data-testid="bout-row"/), state).toBe(12);
      expect(count(html, /class="fr fr--fin frl"/), state).toBe(lines);
      expect(count(html, /class="fr__div fr__st"/), state).toBe(12 - lines);
      expect(count(html, /<ul class="board board--dir"|<ol class="board board--dir"/), state).toBe(2);
      expect(texto(html), state).toMatch(/Cartelera estelar/);
      expect(texto(html), state).toMatch(/Preliminares/);
    }
  });

  it("the prelims go first while they are on the air, the official order once over", async () => {
    const first = (html: string) => /<p class="cl__g[^"]*"><b>([^<]+)<\/b>/.exec(html)?.[1];
    expect(first(await render("combate"))).toBe("Preliminares");
    expect(first(await render("terminado"))).toBe("Cartelera estelar");
  });

  // s22 (the owner, 3-dic, the phone): no .more anchors («… más abajo»); the
  // weigh-in folds into a <details>, closed from the fight on, open in the previa.
  it("no .more anchors any more, to the weigh-in or the face-off", async () => {
    const html = await render("combate");
    expect(html).not.toContain('class="more');
    expect(html).not.toContain('href="#pesaje"');
    fixture.tweak = (s) =>
      s.event ? { ...s, event: { ...s.event, faceoffVideoId: "dQw4w9WgXcQ", faceoffVideoTitle: "Careos" } } : s;
    const withFaceoff = await render("combate");
    expect(withFaceoff).not.toContain('href="#careo"');
    // the face-off band itself is still there
    expect(withFaceoff).toContain('id="careo"');
    // the only «más abajo» left is the film strip's own link to its legend (t1/pelicula-d)
    const rest = texto(withFaceoff).replaceAll("Leyenda y detalle, más abajo", "");
    expect(rest).not.toContain("más abajo");
  });

  it("the weigh-in folds: closed in combate, sellando, resultado, entre and terminado; open in the previa", async () => {
    for (const state of ["combate", "sellando", "resultado", "entre", "terminado"] as const) {
      const fold = weighInFold(await render(state));
      expect(fold, state).not.toBeNull();
      expect(fold?.open, state).toBe(false);
    }
    expect(weighInFold(await render("previa"))?.open).toBe(true);
  });

  it("the fold holds the whole section (rows and its player) and says what is inside, from the data", async () => {
    const html = await render("combate");
    expect(html).toContain('id="pesaje"');
    const start = html.indexOf('<details class="dir-wi__d"');
    const end = html.indexOf("</details>", start);
    const inside = html.slice(start, end);
    expect(inside).toContain('class="wib');
    expect(inside).toContain("Pesaje oficial");
    expect(inside).toMatch(/<button[^>]*aria-label="Pesaje oficial: [^"]+"[^>]*data-facade-play=""/);
    // The facade only: no iframe until played, and no playback-turn slot.
    expect(inside).not.toContain("<iframe");
    expect(inside).not.toContain("data-turn");
    // The 1100: 24 weigh-in rows.
    expect(weighInFold(html)?.summary).toBe("Ver el pesaje · 24 luchadores");
    // The video and no rows.
    fixture.tweak = (s) => ({ ...s, weighIns: [] });
    expect(weighInFold(await render("combate"))?.summary).toBe("Ver el pesaje · vídeo");
  });

  it("the fold's summary is a real <summary> with the chevron hidden from readers", async () => {
    const html = await render("combate");
    expect(html).toMatch(/<summary class="dir-wi__s"><span>[^<]+<\/span><svg[^>]*aria-hidden="true"/);
  });

  // s22: «Cartelera» while nothing is decided; one subtitle, only when a fight is on or up next.
  it("the card's Rótulo: «Cartelera · N combates» with nothing decided, «Resultados · N de M» after", async () => {
    const previa = cardRotulo(await render("previa"));
    expect(previa).toMatch(/^Cartelera /);
    expect(previa).toContain("12 combates");
    expect(previa).not.toMatch(/Resultados|de 12/);
    const combate = cardRotulo(await render("combate"));
    expect(combate).toMatch(/^Resultados /);
    expect(combate).toMatch(/\d+ de 12/);
  });

  // s22 (option D): the phone strip says «La película»; the block below hides its own
  // h3 by CSS (directo-pelicula.css, `.blk-h:has(+ .pfilm) > h3`), so it must be the
  // film's heading followed RIGHT AWAY by the film, and only when there is a film.
  it("«La película» once on phones: the strip's heading, and the block below is blk-h + figure.pfilm", async () => {
    const html = await render("combate");
    expect(html).toContain('<div class="fstrip"><div class="blk-h"><h3>La película</h3>');
    expect(html).toMatch(/<div class="blk-h" id="pelicula-detalle"><h3>La película<\/h3><p>[^<]*<\/p><\/div><figure class="pfilm">/);
    // no samples: no strip, no film, and the heading below stays (the selector does not match)
    fixture.tweak = (s) => ({ ...s, sampleSeries: new Map() });
    const bare = await render("combate");
    expect(bare).not.toContain('class="fstrip"');
    expect(bare).not.toMatch(/id="pelicula-detalle"><h3>La película<\/h3>(?:<p>[^<]*<\/p>)?<\/div><figure class="pfilm"/);
  });

  // [n-18] 601-900 px: the rounds' line does not fit beside the pills, so it goes whole under the
  // player (.rd-under), and also with the night over, when there is no strip (the pills keep their colours).
  it("[n-18] the rounds' line under the player, after .tvw and before the odds; only with a closed round", async () => {
    for (const state of ["combate", "resultado", "terminado"] as const) {
      const html = await render(state);
      const under = html.indexOf('<div class="rd-under"><p class="rd-l">');
      expect(under, state).toBeGreaterThan(html.indexOf('class="tvw"'));
      expect(under, state).toBeLessThan(html.indexOf('class="pr', under - 1));
      expect(html.slice(under).replace(/<[^>]+>/g, ""), state).toMatch(/^Asaltos con más golpes: \S+ \d · \S+ \d/);
    }
    for (const state of ["previa", "entre"] as const) expect(await render(state), state).not.toContain("rd-under");
    fixture.tweak = (s) => ({ ...s, sampleSeries: new Map() });
    expect(await render("combate")).not.toContain("rd-under");
  });

  it("the card's Rótulo in the singular: a card of one fight says «1 combate»", async () => {
    fixture.tweak = (s) => (s.event ? { ...s, event: { ...s.event, bouts: s.event.bouts.slice(0, 1) } } : s);
    const previa = cardRotulo(await render("previa"));
    expect(previa).toMatch(/^Cartelera /);
    expect(previa).toContain("1 combate");
    expect(previa).not.toContain("1 combates");
  });

  it("n-20: ONE subtitle, «en el orden de la noche», until the night is over", async () => {
    for (const state of ["previa", "combate", "resultado", "entre"] as const) {
      expect(cardRotulo(await render(state)), state).toContain("· en el orden de la noche");
    }
    expect(cardRotulo(await render("terminado"))).not.toMatch(/orden de la noche|el combate que toca/);
  });

  it("n-20: the card goes 1 → 12 while the night is on, its finished fights in one line; over, the full rows", async () => {
    /** [line or full row, the place it says] per row, down the page. */
    const rows = (html: string) =>
      [...html.matchAll(/<li data-fight="\d+">([\s\S]*?)<\/li>/g)].map(([, li]) => ({
        line: /class="fr fr--fin frl"/.test(li),
        place: Number(/Combate (\d+)/.exec(texto(li))?.[1] ?? 0),
      }));
    const combate = rows(await render("combate"));
    expect(combate.map((r) => r.line)).toEqual([...Array(6).fill(true), ...Array(6).fill(false)]);
    expect(combate.slice(0, 6).map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6]);
    // the 7th is on (it says its clock), then the ones to come
    expect(combate.slice(7).map((r) => r.place)).toEqual([8, 9, 10, 11, 12]);
    const terminado = rows(await render("terminado"));
    expect(terminado).toHaveLength(12);
    expect(terminado.some((r) => r.line)).toBe(false);
  });

  it("n-20: stopped and the writer down → the last clock, in the scoreboard AND in the film: no end made up", async () => {
    const ago = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString().replace("T", " ").replace("Z", "+00");
    fixture.tweak = (s) => {
      const row = s.liveStats.get(18724)!;
      const series = s.sampleSeries.get(18724)!;
      const end = { ...series.at(-1)!, statusName: "STATUS_END_OF_ROUND", sampledAt: ago(6 * 60_000) };
      return {
        ...s,
        liveStats: new Map(s.liveStats).set(18724, { ...row, updatedAt: ago(3 * 60_000) }),
        sampleSeries: new Map(s.sampleSeries).set(18724, [...series.slice(0, -1), end]),
      };
    };
    const page = texto(await render("parado"));
    expect(page).not.toMatch(/Combate parado|no ha terminado|esperando a ESPN|Fin del R2|Descanso/i);
    expect(page).toMatch(/1:59 quedan/);
  });

  // The block's React key must not follow its rows, or the 20 s router.refresh
  // remounts the whole block once per fight.
  it("each block keeps its React key while the night moves on (combate → sellando → resultado → entre)", async () => {
    const keysOf = async (state: EnVivoFixtureState) => {
      fixture.cookie = state;
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(NOW));
      const keys: string[] = [];
      const walk = (node: unknown): void => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!node || typeof node !== "object" || !("props" in node)) return;
        const el = node as { key: string | null; props: { className?: unknown; children?: unknown } };
        if (el.props.className === "cl") {
          keys.push(String(el.key));
          return;
        }
        walk(el.props.children);
      };
      walk(await LivePage());
      vi.useRealTimers();
      return keys;
    };
    const combate = await keysOf("combate");
    expect(combate.length).toBeGreaterThan(0);
    expect(new Set(combate).size).toBe(combate.length);
    for (const state of ["sellando", "resultado", "entre"] as const) {
      expect(await keysOf(state), state).toEqual(combate);
    }
  });

  it("vocabulary: «En directo», never «En vivo», and nothing of the model's picks", async () => {
    for (const state of [...LIVE, "sin"] as const) {
      const t = texto(await render(state));
      expect(t, state).not.toMatch(/En vivo/);
      expect(t, state).not.toMatch(/Predicción del modelo|acierta|Nuestra predicción|El modelo da/);
    }
  });
});

describe("/en-vivo · the source keeps its guards", () => {
  const src = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8");

  it("paints the card with LiveBoutRow and never with EventBoutRow", () => {
    expect(src).toMatch(/<LiveBoutRow\b/);
    expect(src).not.toMatch(/<EventBoutRow\b/);
  });

  it("the switched-off screen comes from screenOff, never from the page state", () => {
    expect(src).toMatch(/screenOff\(/);
    expect(src).not.toMatch(/state\s*===\s*"entre"[^\n]*screen/);
  });
});

describe("/en-vivo · directo-pagina.css (the player's cell and the anchors)", () => {
  // The layout itself is measured by the e2e (B13, in series at integration:
  // no browser in the pieces); this pins the rules it depends on.
  const css = readFileSync(fileURLToPath(new URL("./directo-pagina.css", import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  /** Every declaration (property → value) of the rules whose selector list holds `selector`, in order. */
  function decls(selector: string): Map<string, string> {
    const want = selector.replace(/\s+/g, " ").trim();
    const out = new Map<string, string>();
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const list = sel.split(",").map((s) => s.replace(/\s+/g, " ").trim());
      if (!list.includes(want)) continue;
      for (const d of body.split(";")) {
        const i = d.indexOf(":");
        if (i > 0) out.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
      }
    }
    return out;
  }

  it("the player sits on top of its cell by markup now (h-7): no CSS reorders the embed's old labels", () => {
    // The labels are the broadcast band, the player's NEXT sibling
    // (broadcast-band.test.ts checks the order in EventLiveEmbed's HTML).
    expect(decls(".dir .tvw section > div").size).toBe(0);
    expect(decls(".dir .tvw section > div > h2").size).toBe(0);
    expect(decls(".dir .tvw section > div > p").size).toBe(0);
    expect(css).not.toMatch(/\.tvw section h2/);
  });

  it("the switched-off screen and the skeleton's monitor reserve what the player does (min-h-[202px])", () => {
    expect(decls(".dir .screen").get("min-height")).toBe("202px");
    expect(decls(".dir .dks__mon").get("min-height")).toBe("202px");
  });

  // With aspect-ratio and an auto width, min-height: 202px transfers to the
  // width (202 × 16/9 = 359 px): in the desktop's 300-340 px column the
  // switched-off screen went 359 px wide, over its cell (e2e, 2-dic). An
  // explicit width, as the skeleton's monitor has, keeps it in the column.
  it("the switched-off screen takes its column's width, as the skeleton's monitor (no 359 px from min-height)", () => {
    expect(decls(".dir .screen").get("aspect-ratio")).toBe("16 / 9");
    expect(decls(".dir .screen").get("width")).toBe("100%");
  });

  it("the anchors' targets clear the fixed header, and no dead .wib margin rule (mt-8 is a utility: it wins)", () => {
    for (const target of [".dir .dir-wi", ".dir .dir-vid"]) {
      expect(decls(target).get("scroll-margin-top"), target).toBe("calc(var(--site-header-height,65px) + var(--s4))");
    }
    expect(decls(".dir .dir-wi .wib").size).toBe(0);
  });

  it("s22: the weigh-in fold's summary is a 44 px+ target with its own marker, and nothing of .more is left", () => {
    const s = decls(".dir .dir-wi__s");
    expect(parseInt(s.get("min-height") ?? "0", 10)).toBeGreaterThanOrEqual(44);
    expect(s.get("list-style")).toBe("none");
    expect(s.get("cursor")).toBe("pointer");
    expect(decls(".dir .dir-wi__s::-webkit-details-marker").get("display")).toBe("none");
    expect(decls(".dir .dir-wi__s:focus-visible").get("outline")).toMatch(/2px solid/);
    expect(decls(".dir .dir-wi__d[open] .dir-wi__chev").get("transform")).toBe("rotate(180deg)");
    expect(css).not.toMatch(/\.more\b/);
  });
});
