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

/** The second line of the .more anchor to `href`, or null without it. */
function moreLine(html: string, href: "#pesaje" | "#careo"): string | null {
  const m = new RegExp(`<a class="more__a" href="${href}">[\\s\\S]*?<b>[^<]*</b><span>([^<]*)</span>`).exec(html);
  return m ? m[1] : null;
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
    expect(page.metadata.title).toBe("En directo");
    expect(String(page.metadata.description)).not.toMatch(/en vivo/i);
  });

  it("sin: the idle stage, its h1, no pace, one live region", async () => {
    const html = await render("sin");
    expect(html).toMatch(/^<div class="dir"[^>]*data-en-vivo-fixture="sin"/);
    expect(count(html, /<h1[ >]/)).toBe(1);
    expect(texto(html)).toContain("Ahora no hay velada en directo");
    expect(srMessages(html)).toEqual(["Ahora no hay velada en directo."]);
    expect(pace(html)).toBeNull();
    expect(liveRegions(html)).toHaveLength(1);
    // No stage of the night: no duel, no player cell, no card.
    expect(html).not.toContain('class="ahora');
    expect(html).not.toContain('class="tvw"');
    expect(html).not.toContain('data-testid="bout-row"');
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

  it("sellando: «Sellando resultado», its exact message, 20 s and the same player", async () => {
    const html = await render("sellando");
    expect(texto(html)).toContain("Sellando resultado");
    expect(srMessages(html)).toEqual([
      "Combate terminado. Sellando el resultado; el ganador llega en uno o dos minutos.",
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
      title: "La señal se abre hoy a las 16:00",
    });
  });

  it("previa with no video, the day before (Friday 14:00 for a Saturday 16:00): «mañana», never a bare hour gone by", async () => {
    // The pre phase opens 24 h ahead (PRE_WINDOW_MS): the same canned previa
    // with the event a day later is the Friday afternoon, no video detected.
    fixture.tweak = (s) => switchedOff(aDayLater(s));
    const html = await render("previa");
    expect(html).toMatch(/<div class="screen mon"[^>]*data-off="previa"/);
    expect(offScreen(html)).toEqual({
      plate: "Mañana a las 16:00",
      title: "La señal se abre mañana a las 16:00",
    });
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

  it("the card is LiveBoutRow: 12 rows with their state column, in two groups", async () => {
    for (const state of ["combate", "terminado"] as const) {
      const html = await render(state);
      expect(count(html, /data-testid="bout-row"/), state).toBe(12);
      expect(count(html, /class="fr__div fr__st"/), state).toBe(12);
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

  it("the weigh-in stays its own block, reachable from a .more anchor", async () => {
    const html = await render("combate");
    expect(html).toMatch(/<a class="more__a" href="#pesaje"/);
    expect(html).toContain('id="pesaje"');
    expect(texto(html)).toContain("Pesaje oficial");
    // The 1100 has no face-off video: no anchor to nowhere.
    expect(html).not.toContain('href="#careo"');
  });

  it("the .more anchors only promise what is there: video and weights, only the weights, only the video", async () => {
    // The 1100: 24 weigh-in rows and the weigh-in video.
    expect(moreLine(await render("combate"), "#pesaje")).toBe("Prochazka vs. Stirling · el vídeo y los pesos, más abajo");
    // A Friday: the rows are in, the video (written by hand, migration 029) is not.
    fixture.tweak = (s) => (s.event ? { ...s, event: { ...s.event, weighinVideoId: null, weighinVideoTitle: null } } : s);
    const rowsOnly = moreLine(await render("combate"), "#pesaje");
    expect(rowsOnly).toBe("Prochazka vs. Stirling · los pesos, más abajo");
    expect(rowsOnly).not.toContain("vídeo");
    // The video and no rows.
    fixture.tweak = (s) => ({ ...s, weighIns: [] });
    expect(moreLine(await render("combate"), "#pesaje")).toBe("Prochazka vs. Stirling · el vídeo, más abajo");
  });

  it("the face-off anchor names the event, as the mock-up does, never the main event's pair", async () => {
    // The face-off video may not be the main event's (the 17 s short of UFC 331).
    fixture.tweak = (s) =>
      s.event ? { ...s, event: { ...s.event, faceoffVideoId: "dQw4w9WgXcQ", faceoffVideoTitle: "Careos" } } : s;
    expect(moreLine(await render("combate"), "#careo")).toBe("UFC Fight Night: Prochazka vs. Stirling · el vídeo, más abajo");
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
});
