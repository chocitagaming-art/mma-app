import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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
