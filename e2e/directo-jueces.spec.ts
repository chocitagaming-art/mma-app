import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// /en-vivo, the owner's four picks of 7-dic (docs/experiments/2026-12-06-fallos-1105, «Nuevas»):
// - [b-jueces] «End R3» of 3 with no Final: «Fin del R3 · A los jueces», «Decisión de los jueces ·
//   ESPN cerró el R3 hace X min» (the long case of directo-1-sellando.html), never «En curso» + «—»;
// - [b-sellando-corta] the rows and the night's track say «Esperando», not «Sellando»;
// - [b-descanso] between rounds the scoreboard, the film and the row say «Descanso», not «—»;
// - [b-quedan-filas] the row's clock says what is left: «Asalto 2 · quedan 1:59».
//
// Canned (EN_VIVO_FIXTURE=1 + the en_vivo_fixture cookie, src/lib/__fixtures__/en-vivo-estados.ts):
// «jueces» is the 1100's focus (18724) 90 s after its «End R3»; «descanso», 30 s into the break
// after its «End R2»; «combate», round 2 with 1:59 left. Every test FAILS when the page is not
// canned. Widths by hand (320, 390, 1440): one project is enough.

const WIDTHS = [320, 390, 1440] as const;
const FOCUS = 18724;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
});

type Canned = "jueces" | "descanso" | "combate" | "sellando";

async function openState(page: Page, context: BrowserContext, baseURL: string | undefined, state: Canned) {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([
    { name: "en_vivo_fixture", value: state, domain: host, path: "/" },
    { name: "en_vivo_fixture_senal", value: "directo", domain: host, path: "/" },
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

/** Text and «cut» (wider than its box) of what the reader sees, for each selector. */
function readBoxes(page: Page, selectors: Record<string, string>) {
  return page.evaluate((sel) => {
    const out: Record<string, { text: string; cut: boolean } | null> = {};
    for (const [key, css] of Object.entries(sel)) {
      // the first one drawn (a phone/desktop twin may be display:none); a display:contents box has no
      // rects but its text is drawn, so it counts too
      const all = [...document.querySelectorAll<HTMLElement>(css)];
      const drawn = (e: HTMLElement) => e.getClientRects().length > 0 || getComputedStyle(e).display === "contents";
      const el = all.find(drawn) ?? null;
      out[key] = el
        ? { text: el.innerText.replace(/\s+/g, " ").trim(), cut: el.scrollWidth > el.clientWidth + 1 }
        : null;
    }
    return out;
  }, selectors);
}

test("b-jueces: al final del último asalto, «Fin del R3 · A los jueces» y «Decisión de los jueces», enteros a 320/390/1440", async ({
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "jueces");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      readBoxes(page, {
        plates: ".dir .st__pl",
        plate1: ".dir .st__pl .plate:nth-child(1)",
        plate2: ".dir .st__pl .plate:nth-child(2)",
        espn: ".dir .st .espn",
        st: ".dir .st",
        sealing: ".dir .sealing p",
        row: `.dir li[data-fight="${FOCUS}"] .fr__st`,
      }),
    );
    const label = `${width} px`;
    // (innerText follows text-transform: the plates are upper case)
    expect(m.plates?.text.toLowerCase(), label).toBe("fin del r3 a los jueces");
    expect(m.plate1!.cut, `${label}: «${m.plate1!.text}» sale cortada`).toBe(false);
    expect(m.plate2!.cut, `${label}: «${m.plate2!.text}» sale cortada`).toBe(false);
    expect(m.espn?.text.toLowerCase(), label).toContain("fin r3");
    // the small line is the desktop's (the phone keeps two lines, P0-4), as in every state
    if (width > 600) expect(m.espn?.text.toLowerCase(), label).toContain("sin ganador aún");
    expect(m.st?.text.toLowerCase(), `${label}: sigue diciendo «En curso»`).not.toContain("en curso");
    expect(m.st?.text, `${label}: el reloj vacío «—»`).not.toContain("—");
    expect(m.sealing?.text, label).toMatch(/^Decisión de los jueces/i);
    expect(m.sealing?.text, label).toMatch(/ESPN cerró el R3 hace 1 min/i);
    expect(m.sealing!.cut, `${label}: «${m.sealing!.text}» sale cortada`).toBe(false);
    expect(m.row?.text.toLowerCase(), label).toBe("esperando fin r3 · a los jueces");
    expect(m.row!.cut, `${label}: «${m.row!.text}» sale cortada`).toBe(false);
    await expectNoHorizontalOverflow(page, `/en-vivo jueces a ${label}`);
  }
  // the night's track: «Esperando», never «Sellando»
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".dir .nd--seal .nd__n")).toHaveText(/esperando/i);
  await expect(page.locator(".dir").getByText("Sellando", { exact: false })).toHaveCount(0);
  await page.close();
});

test("b-jueces: el reproductor no se mueve entre «sellando» y «jueces» (P0-4), a 320/390/1440", async ({
  context,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  const tops: Record<string, Record<number, number>> = {};
  for (const state of ["sellando", "jueces"] as const) {
    await openState(page, context, baseURL, state);
    tops[state] = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      tops[state]![width] = await settled(() =>
        page.locator(".dir .tvw").evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY)),
      );
    }
  }
  for (const width of WIDTHS) {
    expect(tops.jueces![width], `${width} px: el vídeo salta entre «sellando» y «jueces»`).toBe(tops.sellando![width]);
  }
  await page.close();
});

test("b-descanso: «Asalto 2 · Descanso» en el marcador, la película y la fila, entero a 320/390/1440", async ({
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "descanso");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      readBoxes(page, {
        espn: ".dir .st .espn",
        espnValue: ".dir .st .espn .num",
        clk: ".dir .pfilm__clk",
        row: `.dir li[data-fight="${FOCUS}"] .fr__st`,
      }),
    );
    const label = `${width} px`;
    expect(m.espn?.text.toLowerCase(), label).toMatch(/asalto 2\s+descanso/);
    expect(m.espn?.text, `${label}: sin «quedan» en el descanso`).not.toMatch(/quedan/i);
    expect(m.espn?.text, `${label}: el «—» de antes`).not.toContain("—");
    expect(m.espnValue!.cut, `${label}: «${m.espnValue!.text}» sale cortada`).toBe(false);
    expect(m.clk?.text.toLowerCase(), label).toMatch(/asalto 2\s*descanso/);
    expect(m.clk!.cut, `${label}: «${m.clk!.text}» sale cortada`).toBe(false);
    expect(m.row?.text.toLowerCase(), label).toMatch(/asalto 2 · descanso$/);
    expect(m.row!.cut, `${label}: «${m.row!.text}» sale cortada`).toBe(false);
    await expectNoHorizontalOverflow(page, `/en-vivo descanso a ${label}`);
  }
  await page.close();
});

test("b-quedan-filas: la fila del combate dice «Asalto 2 · quedan 1:59», como el marcador, entera a 320/390/1440", async ({
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "combate");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      readBoxes(page, { espn: ".dir .st .espn", row: `.dir li[data-fight="${FOCUS}"] .fr__st` }),
    );
    const label = `${width} px`;
    expect(m.row?.text.toLowerCase(), label).toMatch(/asalto 2 · quedan 1:59$/);
    expect(m.row!.cut, `${label}: «${m.row!.text}» sale cortada`).toBe(false);
    // the same clock as the scoreboard
    expect(m.espn?.text.toLowerCase(), label).toMatch(/asalto 2 · quedan\s+1:59/);
    await expectNoHorizontalOverflow(page, `/en-vivo combate a ${label}`);
  }
  await page.close();
});

// [b-descanso] «R2 DESCANSO» on one line reached the blue figure at 320 (seen in the first capture,
// 7-dic): on the phone the strip stacks it. Measured as d-15's «el reloj no pisa»: the figures at
// three digits (the widest a fight reaches), by their text box.
test("b-descanso: en la tira del móvil, «Descanso» no pisa las cifras ni las marcas (320 y 390)", async ({
  context,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "descanso");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const strip = document.querySelector(".dir .fstrip .pfilm__now") as HTMLElement;
        const nums = [...strip.querySelectorAll(".pfilm__num")];
        const undo = nums.map((el) => {
          const node = el.firstChild as Text;
          const before = node.data;
          node.data = "119";
          return () => {
            node.data = before;
          };
        });
        const textBox = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const clock = strip.querySelector(".pfilm__clk") as HTMLElement;
        const c = clock.getBoundingClientRect();
        const overlap = (b: DOMRect) =>
          Math.min(c.right, b.right) - Math.max(c.left, b.left) > 0.5 &&
          Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top) > 0.5;
        const hits = [
          ...nums.map((el) => ({ what: `cifra «${el.textContent}»`, box: textBox(el) })),
          ...[...strip.querySelectorAll(".pfilm__mk")].map((el, i) => ({ what: `marca ${i}`, box: el.getBoundingClientRect() })),
        ]
          .filter((p) => overlap(p.box))
          .map((p) => p.what);
        const text = clock.innerText.replace(/\s+/g, " ").trim();
        undo.forEach((f) => f());
        return { text, hits };
      }),
    );
    expect(m.text.toLowerCase(), `${width} px`).toMatch(/asalto 2 descanso$/);
    expect(m.hits, `${width} px: «${m.text}» pisa ${m.hits.join(", ")}`).toEqual([]);
  }
  await page.close();
});
