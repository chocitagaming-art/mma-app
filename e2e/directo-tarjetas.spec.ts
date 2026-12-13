import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// [n-20] The owner's three picks of 13-dic on /en-vivo: 1A (the card in the order of the night, the
// finished fights in one line), 8B (the judges' scoreboard, with «R3 · 5:00 Decisión dividida» over
// it) and 11B (the notice of a stopped fight, in the place of the strikes bar).
//
// Canned (EN_VIVO_FIXTURE=1, src/lib/__fixtures__/en-vivo-estados.ts): «tarjetas» is «resultado»
// with the cards, «parado» and «parado-sin-motivo» are «combate» with the pause, «reloj-quieto» is
// «combate» with ESPN's clock still and no pause. Every test FAILS when the page is not canned.
// Widths by hand: one project is enough.

const WIDTHS = [320, 360, 390, 430, 600, 601, 768, 900, 901, 1023, 1024, 1100, 1101, 1280, 1440] as const;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(180_000);
});

type Canned = "combate" | "resultado" | "tarjetas" | "tarjetas-final" | "parado" | "parado-sin-motivo" | "reloj-quieto";

async function openState(page: Page, context: BrowserContext, baseURL: string | undefined, state: Canned, rounds: 3 | 5 = 3) {
  const domain = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.clearCookies({ name: "en_vivo_fixture_asaltos" });
  await context.addCookies([
    { name: "en_vivo_fixture", value: state, domain, path: "/" },
    { name: "en_vivo_fixture_senal", value: "directo", domain, path: "/" },
    ...(rounds === 5 ? [{ name: "en_vivo_fixture_asaltos", value: "5", domain, path: "/" }] : []),
  ]);
  await page.goto("/en-vivo");
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    `el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «${state}»: esta prueba no mediría nada`,
  ).toHaveCount(1, { timeout: 90_000 });
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

/** The same reading twice in a row, 150 ms apart (after a resize, a media query may re-render). */
async function settled<T>(read: () => Promise<T>): Promise<T> {
  let last = JSON.stringify(await read());
  for (let tries = 0; tries < 20; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const value = await read();
    const now = JSON.stringify(value);
    if (now === last) return value;
    last = now;
  }
  throw new Error(`no se estabiliza: ${last}`);
}

/** What must not move between states (P0-4): the state line, the duel and the player. */
const readHeights = (page: Page) =>
  page.evaluate(() => {
    const box = (css: string) => {
      const r = document.querySelector(css)!.getBoundingClientRect();
      return [r.top + window.scrollY, r.height].map((n) => Math.round(n * 10) / 10);
    };
    return { st: box(".dir .st")[1], duel: box(".dir .duel")[1], player: box(".dir .tvw") };
  });

for (const [before, after, rounds] of [
  ["resultado", "tarjetas", 3],
  ["resultado", "tarjetas", 5],
  ["combate", "parado", 3],
  ["combate", "parado-sin-motivo", 3],
  ["combate", "reloj-quieto", 3],
] as const) {
  test(`de «${before}» a «${after}» (${rounds} asaltos) no se mueve nada, en cada ancho`, async ({ page, context, baseURL }) => {
    await fakeYouTubeEmbeds(page);
    const seen: Record<string, Record<number, unknown>> = {};
    for (const state of [before, after]) {
      await openState(page, context, baseURL, state, rounds);
      seen[state] = {};
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        seen[state][width] = await settled(() => readHeights(page));
      }
    }
    expect(seen[after]).toEqual(seen[before]);
  });
}

test("8B: «R3 · 5:00 Decisión dividida» sobre el marcador de los jueces, entero y sin pisar los asaltos", async ({
  page,
  context,
  baseURL,
}) => {
  await fakeYouTubeEmbeds(page);
  for (const rounds of [3, 5] as const) {
    await openState(page, context, baseURL, "tarjetas", rounds);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const m = await settled(() =>
        page.evaluate(() => {
          const r = (css: string) => document.querySelector(css)!.getBoundingClientRect();
          const lbl = document.querySelector<HTMLElement>(".dir .espn .lbl")!;
          const board = document.querySelector<HTMLElement>(".dir .espn .jb")!;
          const rounds = [...document.querySelectorAll(".dir .st .rounds li")].at(-1)!.getBoundingClientRect();
          return {
            label: lbl.innerText.replace(/\s+/g, " ").trim().toLowerCase(),
            over: lbl.getBoundingClientRect().bottom <= r(".dir .espn .jb").top + 2,
            rows: [...board.querySelectorAll("tr")].map((tr) => tr.innerText.replace(/\s+/g, " ").trim().toLowerCase()),
            won: [...board.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.className === "on")),
            cut: [lbl, ...board.querySelectorAll<HTMLElement>("th")].some((e) => e.scrollWidth > e.clientWidth + 1),
            gap: Math.round(board.getBoundingClientRect().left - rounds.right),
            out: Math.round(board.getBoundingClientRect().right - r(".dir .st").right),
            name: parseFloat(getComputedStyle(board.querySelector("th")!).fontSize),
          };
        }),
      );
      const label = `${width} px, ${rounds} asaltos`;
      expect(m.label, label).toBe("r3 · 5:00 decisión dividida");
      expect(m.over, `${label}: el asalto y el tiempo no van encima`).toBe(true);
      expect(m.rows, label).toEqual(["topuria 29 28 28", "luna 28 29 29"]);
      expect(m.won, label).toEqual([
        [true, false, false],
        [false, true, true],
      ]);
      expect(m.cut, `${label}: el marcador sale cortado`).toBe(false);
      expect(m.gap, `${label}: el marcador pisa los asaltos`).toBeGreaterThanOrEqual(6);
      expect(m.out, `${label}: el marcador se sale por la derecha`).toBeLessThanOrEqual(1);
      expect(m.name, `${label}: el apellido, ilegible`).toBeGreaterThanOrEqual(10);
      await expectNoHorizontalOverflow(page, `/en-vivo tarjetas a ${label}`);
    }
    await expect(page.locator(".dir .st")).toContainText("Provisional");
    await expect(page.locator(".dir .duel .seal")).toContainText("Decisión dividida");
  }
});

test("1A: la lista va del 1 al 12, los terminados en una línea con sus tarjetas; terminada, el orden oficial", async ({
  page,
  context,
  baseURL,
}) => {
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "tarjetas");
  const rows = page.locator('.dir [data-testid="bout-row"]');
  await expect(rows).toHaveCount(12);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      rows.evaluateAll((all) =>
        all.map((a) => ({
          n: Number(a.querySelector(".frl__n")?.lastChild?.textContent ?? /Combate (\d+) de/.exec(a.textContent!)?.[1] ?? 0),
          line: a.classList.contains("frl"),
          top: Math.round(a.getBoundingClientRect().top),
          height: Math.round(a.getBoundingClientRect().height),
          // an ancestor hides it, or the text runs out of its row
          cut: a.scrollWidth > a.clientWidth + 1,
        })),
      ),
    );
    const label = `${width} px`;
    expect(m.map((r) => r.top), `${label}: las filas no bajan por orden`).toEqual(m.map((r) => r.top).sort((a, b) => a - b));
    expect(m.slice(0, 7).map((r) => r.n), label).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(m.map((r) => r.line), label).toEqual(m.map((_, i) => i < 7));
    for (const r of m.slice(0, 7)) {
      expect(r.height, `${label}: el combate ${r.n} no cabe en una línea`).toBeLessThanOrEqual(60);
      expect(r.cut, `${label}: el combate ${r.n} sale cortado`).toBe(false);
    }
  }
  await expect(rows.nth(6)).toContainText("Luna gana a Topuria");
  await expect(rows.nth(6)).toContainText("Decisión dividida");
  await expect(rows.nth(6)).toContainText("28-29, 29-28, 29-28");
  await expect(rows.nth(1)).toContainText("R2 · 0:24");

  await openState(page, context, baseURL, "tarjetas-final");
  await expect(rows).toHaveCount(12);
  await expect(page.locator(".dir .frl")).toHaveCount(0);
  await expect(rows.first()).toContainText("Navajo Stirling");
  await expect(page.locator('.dir li[data-fight="18724"] .jb td.on')).toHaveText(["29", "29", "29"]);
});

test("11B: el aviso ocupa el sitio de la barra de golpes, entero, con el reloj a la vista y dicho una sola vez", async ({
  page,
  context,
  baseURL,
}) => {
  await fakeYouTubeEmbeds(page);
  const waits = /^(No ha terminado: el|El combate no ha terminado\. El) reloj espera en 1:59/;
  for (const [state, title, line, said, inTheCard] of [
    ["parado", "combate parado · golpe bajo", waits, "Combate parado por golpe bajo", /Parado\s*Golpe bajo · quedan 1:59/i],
    ["parado-sin-motivo", "combate parado", waits, "Combate parado:", /Parado\s*Asalto 2 · quedan 1:59/i],
    [
      "reloj-quieto",
      "el reloj está parado",
      /^(En 1:59|ESPN lo tiene en 1:59 del asalto 2) desde hace más de un minuto( y aún no dice por qué\.)?$/,
      "El reloj está parado y ESPN aún no dice por qué.",
      /En curso\s*Asalto 2 · quedan 1:59/i,
    ],
  ] as const) {
    await openState(page, context, baseURL, state);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const m = await settled(() =>
        page.evaluate(() => {
          const p = document.querySelector<HTMLElement>(".dir .duel__slot .paused p")!;
          const seen = [...p.children].filter((e) => e.getClientRects().length > 0) as HTMLElement[];
          const slot = document.querySelector(".dir .duel__slot")!.getBoundingClientRect();
          const band = p.parentElement!.getBoundingClientRect();
          return {
            texts: seen.map((e) => e.innerText.replace(/\s+/g, " ").trim()),
            cut: p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1,
            inside: band.top >= slot.top - 1 && band.bottom <= slot.bottom + 1,
          };
        }),
      );
      const label = `«${state}» a ${width} px`;
      expect(m.texts[0].toLowerCase(), label).toBe(title);
      expect(m.texts[1], label).toMatch(line);
      expect(m.cut, `${label}: el aviso sale cortado («${m.texts.join(" / ")}»)`).toBe(false);
      expect(m.inside, `${label}: el aviso se sale de su sitio`).toBe(true);
    }
    await expect(page.locator(".dir .duel .lb__bar"), "la barra y el aviso, a la vez").toHaveCount(0);
    await expect(page.locator(".dir .st .espn")).toContainText("1:59");
    await expect(page.locator(".dir .st")).toContainText("En curso");
    await expect(page.locator(".dir"), "un combate parado no es ni el final ni el descanso").not.toContainText(
      /Esperando al ganador|Decisión de los jueces|Descanso/i,
    );
    // the screen reader: the page's live region says it, the notice is in none
    const region = page.locator('p.sr[aria-live="polite"]');
    await expect(region).toHaveCount(1);
    await expect(region).toContainText(said);
    expect(await page.locator(".dir .paused").evaluate((el) => el.closest("[aria-live], [role=status], [role=alert]") === null)).toBe(true);
    await expect(page.locator('.dir li[data-fight="18724"] .fr__st')).toContainText(inTheCard);
    if (state === "reloj-quieto") {
      await expect(page.locator(".dir"), "un reloj quieto puede ser el final").not.toContainText(/combate parado|no ha terminado/i);
    }
  }
});

test("11B: con movimiento reducido el aviso se queda quieto", async ({ page, context, baseURL }) => {
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "parado");
  const running = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".dir .pz")].flatMap((el) => el.getAnimations({ subtree: true })).filter((a) => a.playState === "running").length,
    );
  // control: without the preference something breathes, so «still» below is the media query
  expect(await running()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await running()).toBe(0);
});
