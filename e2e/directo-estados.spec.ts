import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// /en-vivo in its seven states (tanda 6b, B13; META 3 and 5 of plan-t6b).
//
// The states come from the canned 1100 (EN_VIVO_FIXTURE=1 on the server + the
// `en_vivo_fixture` cookie, src/lib/__fixtures__/en-vivo-estados.ts): every
// state is an instant of the SAME night, with the same focus fight (18724,
// the last prelim) and the same broadcast video, so combate → sellando →
// resultado can be chained in one tab by changing the cookie between two
// refreshes (the cookie travels in the Server Action's POST).
//
// Every test FAILS, it does not skip, when the page is not canned
// ([data-en-vivo-fixture] missing): a green that measured the real /en-vivo of
// a Tuesday would be a lie. Against production they are red on purpose
// (VERCEL_ENV=production ignores the cookie), as directo-sin-recarga.
//
// Two projects: escritorio-light and movil-light (390 px). Each 20 s refresh
// a step needs is jumped with page.clock.fastForward, so no step sits out the
// 20 s. But install() does NOT stop time (only pauseAt does): the fake clock
// keeps running at real speed, so a natural refresh may also land between two
// steps (harmless: the cookie is moved before each jump) and a short timer
// such as DROP_MS fires on its own. Nothing below reads a timer-bound mark off
// the live DOM for that reason.

const STATES = ["sin", "previa", "combate", "sellando", "resultado", "entre", "terminado"] as const;
type State = (typeof STATES)[number];

const PROJECTS = new Set(["escritorio-light", "movil-light"]);

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "directo-estados: escritorio-light and movil-light are enough");
});

async function setState(context: BrowserContext, baseURL: string | undefined, state: State): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: state, domain: host, path: "/" }]);
}

async function expectCanned(page: Page, state: State): Promise<void> {
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    `el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «${state}»: esta prueba no mediría nada`,
  ).toHaveCount(1, { timeout: 90_000 });
}

async function openState(page: Page, context: BrowserContext, baseURL: string | undefined, state: State) {
  await setState(context, baseURL, state);
  await page.goto("/en-vivo");
  await expectCanned(page, state);
}

/** The box in DOCUMENT coordinates (scroll anchoring must not hide a jump). */
async function documentRect(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round((r.left + window.scrollX) * 10) / 10,
      y: Math.round((r.top + window.scrollY) * 10) / 10,
      width: Math.round(r.width * 10) / 10,
      height: Math.round(r.height * 10) / 10,
    };
  });
}

test("los 7 estados se pintan sin desborde lateral", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  await fakeYouTubeEmbeds(page);
  for (const state of STATES) {
    await openState(page, context, baseURL, state);
    // One live region of the page's own (the p.sr), with the state's message.
    await expect(page.locator('p.sr[aria-live="polite"]'), `«${state}»: falta el p.sr`).toHaveCount(1);
    await expect(page.locator('p.sr[aria-live="polite"]')).not.toBeEmpty();
    await expectNoHorizontalOverflow(page, `/en-vivo «${state}»`);
  }
});

// turnero-intacto (P0-4): from «combate» to «sellando» to «resultado» the
// player does not move, does not resize and is the same <iframe> node; «lo que
// cae» marks the result ([data-cae]) and never the player nor an ancestor of
// it. Then «entre», which is already in the main card (see below), keeps the
// same node too.
test("turnero: combate → sellando → resultado sin mover el reproductor, y cae el resultado", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(180_000);
  await fakeYouTubeEmbeds(page);
  await page.clock.install();
  await openState(page, context, baseURL, "combate");
  await esperarHidratacion(page);
  // AutoRefresh is mounted (amendment 11): before that, jumping the clock jumps nothing.
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);

  const slot = page.locator('[data-turn="evento"]');
  await slot.scrollIntoViewIfNeeded();
  const iframe = slot.locator("iframe");
  await expect(iframe, "el directo no llegó a montarse").toHaveCount(1, { timeout: 20_000 });
  await iframe.evaluate((node) => node.setAttribute("data-e2e-same-node", "1"));
  const before = await documentRect(page, '[data-turn="evento"]');
  expect(before.width).toBeGreaterThan(0);
  expect(before.height).toBeGreaterThan(0);

  let documentLoads = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });

  const isAction = (request: { method(): string; url(): string; headers(): Record<string, string> }) =>
    request.method() === "POST" &&
    new URL(request.url()).pathname === "/en-vivo" &&
    Boolean(request.headers()["next-action"]);

  // One refresh with the cookie moved to `state`: the Server Action's POST
  // carries it, and the root's mark says the new state arrived.
  const refreshInto = async (state: State) => {
    await setState(context, baseURL, state);
    const action = page.waitForResponse((response) => isAction(response.request()), { timeout: 20_000 });
    await page.clock.fastForward(21_000);
    expect((await action).status()).toBe(200);
    await expectCanned(page, state);
  };

  const samePlayer = async (label: string) => {
    expect(documentLoads, `${label}: la página se volvió a cargar entera`).toBe(0);
    await expect(
      page.locator('iframe[data-e2e-same-node="1"]'),
      `${label}: el <iframe> del directo no es el mismo nodo`,
    ).toHaveCount(1);
  };

  await refreshInto("sellando");
  await samePlayer("sellando");
  expect(await documentRect(page, '[data-turn="evento"]'), "sellando: el reproductor se movió o cambió de tamaño").toEqual(
    before,
  );

  // «Lo que cae» is RECORDED, not looked up: data-cae lives DROP_MS (2 s) on
  // a setTimeout that the installed clock lets run in real time, so a check
  // on the live DOM after the POST and expectCanned would race it. The
  // observer is armed before the refresh and writes down every element that
  // takes the mark, and whether it was the player or held it.
  type Fell = { fight: string; onPlayer: boolean };
  await page.evaluate(() => {
    const record: Fell[] = [];
    (window as unknown as { __cae: Fell[] }).__cae = record;
    new MutationObserver((mutations) => {
      const player = document.querySelector('[data-turn="evento"]');
      for (const mutation of mutations) {
        const el = mutation.target as Element;
        const fight = el.getAttribute("data-cae");
        if (fight == null) continue; // the mark going off
        record.push({ fight, onPlayer: player != null && el.contains(player) });
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["data-cae"] });
  });
  const fell = (): Promise<Fell[]> => page.evaluate(() => (window as unknown as { __cae: Fell[] }).__cae);

  await refreshInto("resultado");
  // The focus (18724, EN_VIVO_FIXTURE_FOCUS) went sealing → finished under our eyes.
  await expect
    .poll(async () => (await fell()).map((entry) => entry.fight), {
      message: "no cayó el resultado del foco ([data-cae] de 18724)",
      timeout: 5_000,
    })
    .toContain("18724");
  expect(
    (await fell()).filter((entry) => entry.onPlayer),
    "data-cae cayó sobre el reproductor o sobre un ancestro suyo",
  ).toEqual([]);
  await samePlayer("resultado");
  expect(
    await documentRect(page, '[data-turn="evento"]'),
    "resultado: el reproductor se movió o cambió de tamaño",
  ).toEqual(before);

  // «entre» is NOT between two prelims: POST_18724 + 15.5 min ≈ 18:17Z is past
  // the main card's start (18:00Z), and the next fight, 18721, is the first of
  // the main card (lib/__fixtures__/en-vivo-estados.ts). The player keeps its
  // node because screenOff returns null whenever a titled video is written
  // (liveVideoId), whatever the segment. So what this proves is: with the
  // video written, the screen does not switch off when the main card comes.
  // P0-3 between two real prelims is NOT covered: the 1100 has no such instant
  // outside «resultado» (only 18724 is followed by a gap > RESULT_MAX_MS).
  await refreshInto("entre");
  await samePlayer("entre (ya en el tramo estelar, con liveVideoId escrito)");
});

test("a 390 px el vídeo asoma por encima de 700 px", async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "es la medida del móvil (390 px)");
  await fakeYouTubeEmbeds(page);
  for (const state of ["combate", "sellando", "resultado"] as const) {
    await openState(page, context, baseURL, state);
    await page.evaluate(() => window.scrollTo(0, 0));
    const top = await page.locator(".dir .tvw").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    expect(top, `«${state}»: el vídeo empieza a ${Math.round(top)} px, por debajo de 700`).toBeLessThan(700);
  }
});

test("movimiento reducido: los puntos del directo se quedan quietos", async ({ page, context, baseURL }) => {
  await fakeYouTubeEmbeds(page);
  const dotAnimations = () =>
    page.locator(".dir .dot").evaluateAll((dots) =>
      dots.map((dot) => ({
        name: getComputedStyle(dot).animationName,
        running: dot.getAnimations().length,
      })),
    );

  // Control: without the preference the live dots breathe, so «still» below
  // is the media query and not a page with no animation at all.
  await openState(page, context, baseURL, "combate");
  const moving = await dotAnimations();
  expect(moving.length, "no hay ningún .dot en «combate»").toBeGreaterThan(0);
  expect(moving.some((dot) => dot.name !== "none"), "ningún punto respira sin movimiento reducido").toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expectCanned(page, "combate");
  const still = await dotAnimations();
  expect(still.length).toBeGreaterThan(0);
  expect(still.filter((dot) => dot.name !== "none" || dot.running > 0), "un .dot sigue animado").toEqual([]);
});

test("teclado: el foco se ve en las filas de la cartelera", async ({ page, context, baseURL }) => {
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "combate");
  await esperarHidratacion(page);
  await expect(page.getByTestId("bout-row").first()).toBeVisible();

  let onRow = false;
  for (let presses = 0; presses < 150 && !onRow; presses += 1) {
    await page.keyboard.press("Tab");
    onRow = await page.evaluate(() => document.activeElement?.matches('a[data-testid="bout-row"]') ?? false);
  }
  expect(onRow, "con el tabulador no se llega a ninguna fila de la cartelera").toBe(true);

  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    return {
      focusVisible: el.matches(":focus-visible"),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
    };
  });
  expect(ring.focusVisible).toBe(true);
  expect(ring.outlineStyle, "la fila con foco no lleva contorno").not.toBe("none");
  expect(ring.outlineWidth).toBeGreaterThanOrEqual(2);
});
