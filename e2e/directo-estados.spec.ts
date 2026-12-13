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
// Two projects: escritorio-dark and movil-dark (390 px). Each 20 s refresh
// a step needs is jumped with page.clock.fastForward, so no step sits out the
// 20 s. But install() does NOT stop time (only pauseAt does): the fake clock
// keeps running at real speed, so a natural refresh may also land between two
// steps (harmless: the cookie is moved before each jump) and a short timer
// such as DROP_MS fires on its own. Nothing below reads a timer-bound mark off
// the live DOM for that reason.

const STATES = ["sin", "previa", "combate", "sellando", "resultado", "entre", "terminado"] as const;
type State = (typeof STATES)[number];

const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "directo-estados: escritorio-dark and movil-dark are enough");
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

/**
 * The 5-round focus (P0-4): the cookie en_vivo_fixture_asaltos=5 schedules
 * the same focus, 18724, at five rounds (lib/live-snapshot.ts). With 3 it is
 * taken away, so the night is the 1100 as it was.
 */
async function setRounds(context: BrowserContext, baseURL: string | undefined, rounds: 3 | 5): Promise<void> {
  if (rounds === 3) {
    await context.clearCookies({ name: "en_vivo_fixture_asaltos" });
    return;
  }
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture_asaltos", value: "5", domain: host, path: "/" }]);
}

/**
 * The night's first result (P0-4, third pass): the cookie
 * en_vivo_fixture_cuotas=foco leaves odds on the focus only, so «✓ Favorito X
 * de N» has nothing to count in combate and sellando and first appears in
 * resultado (lib/live-snapshot.ts). Without it, the 1100 as it was.
 */
async function setOnlyFocusOdds(context: BrowserContext, baseURL: string | undefined, on: boolean): Promise<void> {
  if (!on) {
    await context.clearCookies({ name: "en_vivo_fixture_cuotas" });
    return;
  }
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture_cuotas", value: "foco", domain: host, path: "/" }]);
}

/**
 * d-16 (4-dic, the owner): on the phone (≤ 600 px) a video that is NOT «En
 * directo» closes AHORA, under the film's strip and the odds, so it moves on
 * purpose when they change. The canned video is «Repetición» (written by hand,
 * never 'live'), and P0-4's strict «the player does not move» is about a real
 * live broadcast: the cookie en_vivo_fixture_senal=directo serves the canned
 * video as «En directo» (lib/live-snapshot.ts). Every test here that compares
 * the player's vertical position at ≤ 600 px sets it, and checks it took
 * (expectLiveSignal); null takes it away. The layout without it:
 * directo-video-orden.spec.ts.
 */
async function setSignal(
  context: BrowserContext,
  baseURL: string | undefined,
  signal: "directo" | null,
): Promise<void> {
  if (signal === null) {
    await context.clearCookies({ name: "en_vivo_fixture_senal" });
    return;
  }
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture_senal", value: signal, domain: host, path: "/" }]);
}

/** The signal cookie must not be ignored in silence: the broadcast band says «En directo». */
async function expectLiveSignal(page: Page, label: string): Promise<void> {
  await expect(
    page.locator('.dir .tvw [data-broadcast-state="live"]'),
    `${label}: el vídeo no sale «En directo» (¿el servidor no lee la cookie en_vivo_fixture_senal?)`,
  ).toHaveCount(1);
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

type Rect = Awaited<ReturnType<typeof documentRect>>;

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

// The widths of P0-4's second pass (2-dic): the phone (360, 390), the tablet
// (768, still the ≤ 900 layout), the desktops where the review saw .st grow
// (1024, 1180) and the usual ones (1280, 1440). The third pass adds where .ev
// grew with the night's first result (901, 1100) and the wide desktops where
// ESPN's column is taller than the left one (1536, 1920).
const WIDTHS = [360, 390, 768, 901, 1024, 1100, 1180, 1280, 1440, 1536, 1920] as const;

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
  // d-16: P0-4 is about a real live broadcast (see setSignal); movil-dark measures at 390.
  await setSignal(context, baseURL, "directo");
  await openState(page, context, baseURL, "combate");
  await expectLiveSignal(page, "combate");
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
    await expectLiveSignal(page, state);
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
  test.skip(testInfo.project.name !== "movil-dark", "es la medida del móvil (390 px)");
  test.setTimeout(120_000);
  await fakeYouTubeEmbeds(page);
  // d-16: with «Repetición» the video goes under the odds on purpose (see setSignal).
  await setSignal(context, baseURL, "directo");
  for (const rounds of [3, 5] as const) {
    await setRounds(context, baseURL, rounds);
    for (const state of ["combate", "sellando", "resultado"] as const) {
      await openState(page, context, baseURL, state);
      await expectLiveSignal(page, `«${state}» a ${rounds} asaltos`);
      await expect(page.locator(".dir .st .rounds li")).toHaveCount(rounds);
      await page.evaluate(() => window.scrollTo(0, 0));
      const top = await page.locator(".dir .tvw").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      expect(
        top,
        `«${state}» a ${rounds} asaltos: el vídeo empieza a ${Math.round(top)} px, por debajo de 700`,
      ).toBeLessThan(700);
    }
  }
});

// P0-4, second pass (2-dic): the turnero above measures ONE width per project
// and the 3-round focus, and the review found .st growing elsewhere: with five
// rounds «R3 · 5:00» wrapped at 360-390 (resultado only, +33.6 px), and at
// 1024 sellando's label pushed the plates' row into two (+4, +59.5 with five
// rounds). Third pass: with the night's first result «✓ Favorito X de N»
// appeared on .ev's side and the player dropped 25-48 px at 901-1100. Here the
// SAME tab goes combate → sellando → resultado, and at every step the player's
// rectangle is measured at every width (setViewportSize) and must be EXACTLY
// the one of combate at that width; with 3 rounds, with 5, and with the first
// result of the night. One project only: the widths are set by hand.
const TURNEROS = [
  { name: "a 3 asaltos", rounds: 3, firstResult: false },
  { name: "a 5 asaltos", rounds: 5, firstResult: false },
  { name: "con el primer resultado de la noche", rounds: 3, firstResult: true },
] as const;

for (const { name, rounds, firstResult } of TURNEROS) {
  test(`turnero ${name} en ${WIDTHS.length} anchos: el reproductor no se mueve ni cambia de tamaño`, async ({
    context,
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
    test.setTimeout(300_000);
    const page = await context.newPage();
    await fakeYouTubeEmbeds(page);
    await page.clock.install();
    await setRounds(context, baseURL, rounds);
    await setOnlyFocusOdds(context, baseURL, firstResult);
    // d-16: 360 and 390 are among the widths, so P0-4's real live (see setSignal).
    await setSignal(context, baseURL, "directo");
    await openState(page, context, baseURL, "combate");
    await expectLiveSignal(page, `combate ${name}`);
    const favourite = page.locator(".dir .ev__side .ev__cnt").nth(1);
    if (firstResult) {
      // Nothing to count yet: the line is there, hidden (its box reserved).
      await expect(favourite, "combate: la línea del favorito no está reservada").toHaveClass(/ev__cnt--hold/);
      await expect(favourite).toBeHidden();
    }
    await esperarHidratacion(page);
    await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);
    await expect(page.locator(".dir .st .rounds li"), "el foco no tiene los asaltos pedidos").toHaveCount(rounds);
    const iframe = page.locator('[data-turn="evento"] iframe');
    await expect(iframe, "el directo no llegó a montarse").toHaveCount(1, { timeout: 20_000 });
    await iframe.evaluate((node) => node.setAttribute("data-e2e-same-node", "1"));

    const atEveryWidth = async () => {
      const out: Record<number, { player: Rect; st: Rect }> = {};
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        out[width] = await settled(async () => ({
          player: await documentRect(page, '[data-turn="evento"]'),
          st: await documentRect(page, ".dir .st"),
        }));
        // The texts that matter are whole: «Combate N de M» (the <b> of the
        // line) ends inside it, and the freshness line («… la tele puede no ir
        // a la par», the warning against spoilers) is not cut.
        const text = await page.evaluate(() => {
          const line = document.querySelector(".dir .st__t") as HTMLElement;
          const bold = line.querySelector("b") as HTMLElement;
          const fresh = document.querySelector(".dir .st__fresh > span:not(.fresh__bar):not([role])") as HTMLElement;
          return {
            bold: bold.textContent,
            boldWhole: bold.getBoundingClientRect().right <= line.getBoundingClientRect().right + 0.5,
            fresh: fresh.textContent,
            freshWhole: fresh.scrollWidth <= fresh.clientWidth,
          };
        });
        expect(text.boldWhole, `${width} px: «${text.bold}» sale cortado`).toBe(true);
        expect(text.freshWhole, `${width} px: «${text.fresh}» sale cortada`).toBe(true);
      }
      return out;
    };
    const before = await atEveryWidth();
    for (const width of WIDTHS) {
      expect(before[width].player.width, `${width} px: reproductor sin ancho`).toBeGreaterThan(0);
      expect(before[width].player.height, `${width} px: reproductor sin alto`).toBeGreaterThan(0);
    }

    const isAction = (request: { method(): string; url(): string; headers(): Record<string, string> }) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/en-vivo" &&
      Boolean(request.headers()["next-action"]);
    const refreshInto = async (state: State) => {
      await setState(context, baseURL, state);
      const action = page.waitForResponse((response) => isAction(response.request()), { timeout: 20_000 });
      await page.clock.fastForward(21_000);
      expect((await action).status()).toBe(200);
      await expectCanned(page, state);
      await expectLiveSignal(page, `«${state}» ${name}`);
    };

    for (const state of ["sellando", "resultado"] as const) {
      await refreshInto(state);
      await expect(page.locator(".dir .st .rounds li")).toHaveCount(rounds);
      await expect(
        page.locator('iframe[data-e2e-same-node="1"]'),
        `«${state}»: el <iframe> del directo no es el mismo nodo`,
      ).toHaveCount(1);
      const after = await atEveryWidth();
      for (const width of WIDTHS) {
        // Exact: not a pixel up or down, wider or narrower.
        expect(
          after[width].player,
          `«${state}» ${name} y ${width} px: el reproductor se movió o cambió de tamaño`,
        ).toEqual(before[width].player);
        expect(
          after[width].st,
          `«${state}» ${name} y ${width} px: la línea de estado cambió de sitio o de alto`,
        ).toEqual(before[width].st);
      }
    }
    if (firstResult) {
      // The tally landed with the focus's result (Luna, the underdog): «0 de 1».
      await expect(favourite).not.toHaveClass(/ev__cnt--hold/);
      await expect(favourite).toBeVisible();
      await expect(favourite).toHaveText(/Favorito\s*0\s*de\s*1/);
    }

    // Still «resultado»: ESPN's figure on ONE line and clear of the rounds at
    // every width, and the longest real label with rounds beside it
    // («Por No pudo continuar · en directo», 34 characters) not cut and not
    // making .st taller. The label is changed in its own text node (React
    // keeps its nodes) and put back at once.
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const fig = await settled(() =>
        page.evaluate(() => {
          const num = document.querySelector(".dir .espn .num") as HTMLElement;
          const roundsBox = (document.querySelector(".dir .st .rounds") as HTMLElement).getBoundingClientRect();
          const label = document.querySelector(".dir .espn .lbl") as HTMLElement;
          const st = document.querySelector(".dir .st") as HTMLElement;
          const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) as Text;
          const original = textNode.data;
          const stBefore = st.getBoundingClientRect().height;
          textNode.data = "Por No pudo continuar · en directo";
          const longLabelCut = label.scrollWidth > label.clientWidth;
          const stWith = st.getBoundingClientRect().height;
          textNode.data = original;
          const n = num.getBoundingClientRect();
          const size = parseFloat(getComputedStyle(num).fontSize);
          return {
            text: num.textContent,
            oneLine: n.height <= size * 1.25,
            clear:
              n.top >= roundsBox.bottom ||
              n.bottom <= roundsBox.top ||
              n.left >= roundsBox.right ||
              n.right <= roundsBox.left,
            longLabelCut,
            stGrew: Math.round((stWith - stBefore) * 10) / 10,
          };
        }),
      );
      expect(fig.oneLine, `${width} px: «${fig.text}» salta de línea`).toBe(true);
      expect(fig.clear, `${width} px: «${fig.text}» invade los asaltos`).toBe(true);
      expect(fig.longLabelCut, `${width} px: «Por No pudo continuar · en directo» sale cortada`).toBe(false);
      expect(fig.stGrew, `${width} px: con la etiqueta más larga la línea de estado cambia de alto`).toBe(0);
    }
    await page.close();
  });
}

// «entre» has no rounds: ESPN's label is the countdown's, and the longest one
// («Empiezan las preliminares tempranas (16:00 CET) en», ~440 px) lost the time
// at 360-375 px with a one-line ellipsis. Now it takes the rounds' room on the
// phone (up to three lines): never cut, and .st just as tall. The canned
// «entre» says «Estado en ESPN · A continuación» (the main card has started),
// which is checked as it is; then the long label and the countdown it always
// comes with («180 min», three digits) go into their own text nodes (React
// keeps its nodes) and are put back at once.
test("«entre»: la etiqueta de ESPN no sale cortada en ningún ancho, ni la más larga", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(120_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await openState(page, context, baseURL, "entre");
  await esperarHidratacion(page);
  // 320 too: the small phones (and zoom), where the label's column is ~200 px.
  for (const width of [320, ...WIDTHS]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const label = document.querySelector(".dir .espn .lbl") as HTMLElement;
        const st = document.querySelector(".dir .st") as HTMLElement;
        // A clamped line hides a whole line; the 2 px of the glyphs' ink that
        // always stick out of a 1.2 line box (16 vs 14 px) are not a cut.
        const line = parseFloat(getComputedStyle(label).lineHeight);
        const cut = () => ({
          wide: label.scrollWidth > label.clientWidth,
          tall: label.scrollHeight - label.clientHeight >= line / 2,
        });
        const real = { text: label.textContent, ...cut() };
        const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) as Text;
        const figure = document
          .createTreeWalker(document.querySelector(".dir .espn .num") as HTMLElement, NodeFilter.SHOW_TEXT)
          .nextNode() as Text;
        const original = { label: textNode.data, figure: figure.data };
        const stBefore = st.getBoundingClientRect().height;
        textNode.data = "Empiezan las preliminares tempranas (16:00 CET) en";
        figure.data = "180 min";
        const long = cut();
        const stWith = st.getBoundingClientRect().height;
        textNode.data = original.label;
        figure.data = original.figure;
        return { real, long, stGrew: Math.round((stWith - stBefore) * 10) / 10 };
      }),
    );
    expect(m.real, `${width} px: «${m.real.text}» sale cortada`).toEqual({ text: m.real.text, wide: false, tall: false });
    expect(m.long, `${width} px: «Empiezan las preliminares tempranas (16:00 CET) en» sale cortada`).toEqual({
      wide: false,
      tall: false,
    });
    expect(m.stGrew, `${width} px: con la etiqueta más larga la línea de estado cambia de alto`).toBe(0);
  }
  await expectNoHorizontalOverflow(page, "/en-vivo «entre» tras recorrer los anchos");
  await page.close();
});

// P0-4, third pass (2-dic, review): from ~1371 px ESPN's column is taller than
// the left one, and previa, entre and terminado had no small line under the
// figure, so .st changed height from resultado to entre and from entre to
// combate (the player jumped 1.8-4.4 px). Every state's .st is now as tall as
// combate's, at every width.
test("la línea de estado mide lo mismo en todos los estados con velada, en cada ancho", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(240_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  const heights: Partial<Record<State, Record<number, number>>> = {};
  for (const state of ["combate", "previa", "sellando", "resultado", "entre", "terminado"] as const) {
    await openState(page, context, baseURL, state);
    heights[state] = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      heights[state]![width] = (await settled(() => documentRect(page, ".dir .st"))).height;
    }
  }
  for (const state of ["previa", "sellando", "resultado", "entre", "terminado"] as const) {
    expect(heights[state], `«${state}»: la línea de estado no mide lo mismo que en «combate»`).toEqual(heights.combate);
  }
  await page.close();
});

// P2 of the same review: in «previa» on the phone the line «12 combates · abre
// la noche Yousaf vs. Mitchell» was cut mid-surname. The opener is optional
// words (.opt) now: the phone drops them whole and the line ends clean.
// [n-18] The owner, 12-dic: in a 390 px window with the night over and a five-round main event,
// «R1 · 0:56» ran over the R5. The figure was sized on 100vw, which counts a scrollbar that takes
// room (15 px on Windows), so its row was narrower than it thought. Playwright's scrollbars take
// none: the page is narrowed by hand with the bar's 15 px, which leaves 100vw as it was.
test("[n-18] a cinco asaltos, la cifra de ESPN no pisa el R5, tampoco con una barra de scroll que ocupa sitio", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(120_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 5);
  for (const state of ["terminado", "resultado"] as const) {
    await openState(page, context, baseURL, state);
    await expect(page.locator(".dir .st .rounds li")).toHaveCount(5);
    for (const bar of [0, 15]) {
      await page.evaluate((px) => {
        document.documentElement.style.paddingRight = `${px}px`;
      }, bar);
      for (const width of [320, 360, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await settled(() =>
          page.evaluate(() => {
            const last = document.querySelector(".dir .st .rounds li:last-child")!.getBoundingClientRect();
            const num = document.querySelector(".dir .st .espn .num") as HTMLElement;
            const range = document.createRange();
            range.selectNodeContents(num);
            const text = range.getBoundingClientRect();
            const row = document.querySelector(".dir .st__r")!.getBoundingClientRect();
            return { text: num.textContent, gap: text.left - last.right, over: text.right - row.right };
          }),
        );
        const where = `«${state}», ${width} px, barra de ${bar} px: «${m.text}»`;
        expect(m.text, where).toMatch(/^R\d · \d+:\d\d$/);
        expect(m.gap, `${where} pisa el R5`).toBeGreaterThanOrEqual(6);
        expect(m.over, `${where} se sale de su fila`).toBeLessThanOrEqual(0.5);
      }
    }
  }
  await page.close();
});

test("«previa»: la línea de estado no sale cortada en el móvil", async ({ context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await openState(page, context, baseURL, "previa");
  for (const width of [320, 360, 390, 768, 901, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const line = await settled(() =>
      page.locator(".dir .st__t").evaluate((el) => ({ text: el.textContent, cut: el.scrollWidth > el.clientWidth })),
    );
    expect(line.cut, `${width} px: «${line.text}» sale cortada`).toBe(false);
  }
  await page.close();
});

// [sellando] review of 6-dic: «Esperando al ganador» (2 letters more than «Sellando resultado»)
// came out «ESPERANDO AL GANAD…» in the state line at 320 px, and the foot's one line read
// «ESPN lo cerró hace menos de 1…» in the first minute (the canned «sellando» is 30 s after
// «Final», the longest «hace»). Both whole on the phone, with 3 and 5 rounds in the state line.
test("«sellando»: la placa «Esperando al ganador» y la línea del pie salen enteras en el móvil", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(120_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  for (const rounds of [3, 5] as const) {
    await setRounds(context, baseURL, rounds);
    await openState(page, context, baseURL, "sellando");
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await settled(() =>
        page.evaluate(() => {
          const cut = (el: HTMLElement) => el.scrollWidth > el.clientWidth + 1;
          const plates = [...document.querySelectorAll<HTMLElement>(".dir .st__pl .plate")];
          const plate = plates.find((el) => /esperando al ganador/i.test(el.textContent ?? ""));
          const foot = document.querySelector<HTMLElement>(".dir .sealing p");
          return {
            plate: plate ? { text: plate.textContent, cut: cut(plate) } : null,
            foot: foot ? { text: foot.innerText.replace(/\s+/g, " ").trim(), cut: cut(foot) } : null,
          };
        }),
      );
      const label = `${rounds} asaltos, ${width} px`;
      expect(m.plate, `${label}: sin la placa «Esperando al ganador»`).not.toBeNull();
      expect(m.plate!.cut, `${label}: «${m.plate!.text}» sale cortada`).toBe(false);
      expect(m.foot?.text, `${label}: la línea del pie no dice cuánto lleva`).toMatch(/ESPN lo cerró hace (menos de 1|\d+) min/);
      expect(m.foot!.cut, `${label}: «${m.foot!.text}» sale cortada`).toBe(false);
    }
  }
  await page.close();
});

// P0-4 when the page ARRIVES (amendment 14; review of 2-dic): the skeleton's
// monitor sat 26-105 px above where the player lands (no ticker band, a header
// of its own height, a monitor that did not bleed on the tablet). The skeleton
// is caught for real, as carga-brillo.spec: a client navigation from a calm
// page, with the RSC answer of /en-vivo held until it has been measured at
// every width; then the page comes in and its player is measured at the same
// widths. The skeleton stands for «combate», the state with the most of the
// night behind the player. Fourth pass: also at 800 and 900, where the XL
// figure grows with 8vw (the real duel was 8 px taller than the skeleton's
// stage at 900) and the player keeps its 768 px column while .tvw bleeds (the
// monitor was 900 × 506 against 768 × 432): the monitor's height is measured
// too, and on the phone the stage against the duel.
const SKELETON_WIDTHS = [...WIDTHS, 800, 900].sort((a, b) => a - b);
test("el esqueleto reserva el sitio del reproductor: el vídeo no salta al llegar la página", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(180_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  // d-16: the skeleton reserves the place of the «En directo» video, right under
  // the duel; a «Repetición» lands lower on the phone on purpose (see setSignal).
  await setSignal(context, baseURL, "directo");
  await setState(context, baseURL, "combate");
  await page.goto("/privacidad");
  await esperarHidratacion(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/en-vivo*", async (route) => {
    const headers = route.request().headers();
    if (headers["rsc"] && !headers["next-router-prefetch"]) await held;
    return route.continue();
  });
  type NextWindow = { next: { router: { prefetch(href: string): void; push(href: string): void } } };
  await page.evaluate(() => (window as unknown as NextWindow).next.router.prefetch("/en-vivo"));
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window as unknown as NextWindow).next.router.push("/en-vivo"));
  const monitor = page.locator(".dir.carga .dks__mon");
  await expect(monitor, "no sale el esqueleto de /en-vivo").toBeVisible();

  const skeleton: Record<number, Rect> = {};
  const stage: Record<number, Rect> = {};
  for (const width of SKELETON_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    skeleton[width] = await settled(() => documentRect(page, ".dir.carga .dks__mon"));
    stage[width] = await settled(() => documentRect(page, ".dir.carga .dks__stage"));
  }
  release();
  await expectCanned(page, "combate");
  await expectLiveSignal(page, "combate tras el esqueleto");
  await expect(page.locator(".dir.carga")).toHaveCount(0);
  for (const width of SKELETON_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const player = await settled(() => documentRect(page, '[data-turn="evento"]'));
    const gap = (key: keyof Rect) => Math.abs(player[key] - skeleton[width][key]);
    // Within a pixel: the bars' 1lh and the real lines' boxes round apart by tenths.
    expect(
      { x: gap("x") <= 1, y: gap("y") <= 1, width: gap("width") <= 1, height: gap("height") <= 1 },
      `${width} px: el monitor del esqueleto (${JSON.stringify(skeleton[width])}) y el reproductor (${JSON.stringify(player)}) no coinciden`,
    ).toEqual({ x: true, y: true, width: true, height: true });
    if (width <= 900) {
      // On the phone the duel sits above the player: its height is the stage's (--dir-duel-h).
      const duel = await settled(() => documentRect(page, ".dir .duel"));
      expect(
        Math.abs(duel.height - stage[width].height) <= 1,
        `${width} px: el escenario del esqueleto (${stage[width].height} px) y el duelo (${duel.height} px) no miden lo mismo`,
      ).toBe(true);
    }
  }

  // Fifth pass (adversarial review): with the video off (screenOff: here the
  // night is over, «terminado»), the switched-off screen was not in the
  // player's column and went edge to edge at 769-900 px (900 × 506 against the
  // monitor's 768 × 432). It is the monitor's box across (x, width) and in
  // height at every width; its top follows the duel above it, which is not
  // combate's in «terminado».
  await openState(page, context, baseURL, "terminado");
  await expect(page.locator(".dir .screen"), "«terminado» sin la pantalla apagada").toHaveCount(1);
  for (const width of SKELETON_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const screen = await settled(() => documentRect(page, ".dir .screen"));
    const gap = (key: keyof Rect) => Math.abs(screen[key] - skeleton[width][key]);
    expect(
      { x: gap("x") <= 1, width: gap("width") <= 1, height: gap("height") <= 1 },
      `${width} px: el monitor del esqueleto (${JSON.stringify(skeleton[width])}) y la pantalla apagada (${JSON.stringify(screen)}) no miden lo mismo`,
    ).toEqual({ x: true, width: true, height: true });
  }
  await page.close();
});

// P0-4, fourth pass (2-dic, review): on the phone «resultado» drew «✓ GANA LUN»
// (one wide plate with an ellipsis, in a corner of 123-158 px). The seal is a
// two-line stamp now, the surname's size taken from the corner's width and
// its length (--seal-n, written by LiveDuel). Fifth pass (adversarial review):
// on the desktop the seal wrapped into three rows (≈ 108 px) over its 5.25rem
// slot at 901-1280 and the GANA plate went over its corner (239 px with «Luna»
// in 176-233, ≈ 400 with «Della Maddalena» in 346); on the phone the name was
// cut with an ellipsis and the method line hidden. Now, at the 11 widths and
// 320: measured with the real names (Luna wins) and with two long ones put into
// the seal's and BOTH corners' name text nodes, with --seal-n and --name-n set
// to their length as the server would write them, and put back at once:
// - the surname whole inside the stamp, the stamp inside its corner, the
//   whole seal inside its slot (which keeps its height), the size readable;
// - the method line shown: on the desktop inside the corner, on the phone in
//   the foot under the winner (out of the corner's flow), inside the foot and
//   the duel;
// - each corner's name whole inside its plate, the plate inside its corner;
// - on the phone the duel (so the player) not a pixel taller.
// Sixth pass (second adversarial review): on the desktop the full name went
// over its corner with one very long word («Zabit Magomedsharipov» at 901), the
// method line shrank to 8.4 px («No pudo continuar · R1 · 0:15» at 901) and the
// duel's height followed the full name's number of lines. Now also with that
// name (and --name-w, the longest line of its two-line split, as the server
// writes it) and that method (with --seal-m): the method line at 11 px or more,
// and at every width neither corner nor the duel a pixel taller. h-7 (3-dic): the
// duel also gets the long surname's --duel-n, as the server writes it.
test("«resultado»: el sello del ganador y los nombres salen enteros en cada ancho, también con apellidos largos", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(360_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  await openState(page, context, baseURL, "resultado");
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".dir .duel .seal__w"), "«resultado» sin sello del ganador").toHaveCount(1);
  await expect(page.locator(".dir .duel .seal__m"), "«resultado» sin la línea del método").toHaveCount(1);
  // D9b (6-dic): the canned «resultado» has a next fight, so «A continuación» takes the phone's
  // foot and the method line gives way there (the state line keeps the method). This test
  // measures the line as it is drawn with no next fight: the strip taken away by its attribute
  // and display (React does not touch either again). The strip has its own test below.
  await page.evaluate(() => {
    const duel = document.querySelector(".dir .duel") as HTMLElement;
    duel.removeAttribute("data-next");
    (duel.querySelector(":scope > .nx") as HTMLElement | null)?.style.setProperty("display", "none");
  });
  const NAMES = [
    null,
    { full: "Jack Della Maddalena", last: "Della Maddalena" },
    { full: "Muhammad Mokaev", last: "Muhammad Mokaev" },
    { full: "Zabit Magomedsharipov", last: "Magomedsharipov" },
    { full: "Nyamjargal Tumendemberel", last: "Tumendemberel" },
    { full: "Li Jingliang", last: "Jingliang" },
  ] as const;
  // the fixture's line, and the longest a winner can get, as LiveDuel writes them
  // (a no-break space before each «·»)
  const METHODS = [null, "No pudo continuar\u00a0· R1\u00a0· 0:15"] as const;
  for (const width of [320, ...WIDTHS]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, methodText] of NAMES.flatMap((n) => METHODS.map((mt) => [n, mt] as const))) {
      const m = await settled(() =>
        page.evaluate(([name, methodText]) => {
          const inside = (a: DOMRect, b: DOMRect, axis: "x" | "y" | "xy") =>
            (axis === "y" || (a.left >= b.left - 0.5 && a.right <= b.right + 0.5)) &&
            (axis === "x" || (a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5));
          const textBox = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect();
          };
          const plate = document.querySelector(".dir .duel .seal__w") as HTMLElement;
          const seal = plate.closest(".seal") as HTMLElement;
          const surname = plate.querySelector(".seal__n") as HTMLElement;
          const method = seal.querySelector(".seal__m") as HTMLElement;
          const corner = plate.closest(".fx") as HTMLElement;
          const slot = plate.closest(".fx__seal") as HTMLElement;
          const duel = document.querySelector(".dir .duel") as HTMLElement;
          const foot = duel.querySelector(".duel__slot") as HTMLElement;
          const phone = window.matchMedia("(max-width: 900px)").matches;
          // h-7 (review): past a cap, a long surname shrinks in its side column instead of
          // widening it over the bodies. Only at 320 px and only for a 13-15 letter surname
          // can 12 px and 30 px bodies not both be had (92 px column: 9.6 px at 15 letters);
          // everything else keeps main's 12 px. Pending the owner's OK (see the branch notes).
          const floor = window.innerWidth < 360 && name !== null && name.last.length >= 13 ? 9.5 : 12;
          // Every text node that changes, with what it said, to put it back.
          const undo: (() => void)[] = [];
          const put = (el: HTMLElement, text: string) => {
            const node = el.firstChild as Text;
            const before = node.data;
            node.data = text;
            undo.push(() => {
              node.data = before;
            });
          };
          const setVar = (el: HTMLElement, prop: string, n: number) => {
            const before = el.style.getPropertyValue(prop);
            el.style.setProperty(prop, String(n));
            undo.push(() => el.style.setProperty(prop, before));
          };
          const duelBefore = duel.getBoundingClientRect().height;
          const slotBefore = slot.getBoundingClientRect().height;
          const corners = [...duel.querySelectorAll(".fx")] as HTMLElement[];
          const cornersBefore = corners.map((el) => el.getBoundingClientRect().height);
          const names = [...duel.querySelectorAll(".fx__name")] as HTMLElement[];
          // LiveDuel's --name-w: the longest line of the full name split in two at a space
          const nameW = (full: string) => {
            const words = full.trim().split(/\s+/);
            if (words.length < 2) return full.length;
            let best = Infinity;
            for (let i = 1; i < words.length; i += 1) {
              best = Math.min(best, Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length));
            }
            return best;
          };
          if (name) {
            // as the server writes them: --seal-n on the stamp, --name-n and --name-w on each name's plate
            put(surname, name.last);
            setVar(plate, "--seal-n", name.last.length);
            for (const p of names) {
              put(p.querySelector(".f") as HTMLElement, name.full);
              put(p.querySelector(".s") as HTMLElement, name.last);
              setVar(p, "--name-n", name.last.length);
              setVar(p, "--name-w", nameW(name.full));
            }
            // h-7: and --duel-n on the duel (the longer surname of the two, both are this one now),
            // which on the phone keeps the side columns wide enough for it
            setVar(duel, "--duel-n", name.last.length);
          }
          if (methodText) {
            put(method, methodText);
            setVar(method, "--seal-m", methodText.length);
          }
          const c = corner.getBoundingClientRect();
          const p = plate.getBoundingClientRect();
          const s = slot.getBoundingClientRect();
          const mr = method.getBoundingClientRect();
          const d = duel.getBoundingClientRect();
          const dStyle = getComputedStyle(duel);
          const duelInner = new DOMRect(
            d.left + parseFloat(dStyle.paddingLeft),
            d.top,
            d.width - parseFloat(dStyle.paddingLeft) - parseFloat(dStyle.paddingRight),
            d.height,
          );
          const shown = (el: HTMLElement) => getComputedStyle(el).display !== "none" && el.getClientRects().length > 0;
          const namesOut = names.map((p) => {
            const visible = [...p.querySelectorAll(".f, .s")].find((el) => getComputedStyle(el).display !== "none") as HTMLElement;
            const pr = p.getBoundingClientRect();
            const cr = (p.closest(".fx") as HTMLElement).getBoundingClientRect();
            return {
              text: visible.textContent,
              whole: inside(textBox(visible), pr, "x"),
              plateInCorner: inside(pr, cr, "x"),
              notCut: p.scrollWidth <= p.clientWidth + 0.5,
              readable: parseFloat(getComputedStyle(visible).fontSize) >= floor,
            };
          });
          const out = {
            text: (plate.textContent ?? "").replace(/\s+/g, " ").trim(),
            method: (method.textContent ?? "").trim(),
            seal: {
              surnameWhole: inside(textBox(surname), p, "x"),
              plateInCorner: inside(p, c, "x"),
              plateInSlot: inside(p, s, "y"),
              sealInSlot: inside(seal.getBoundingClientRect(), s, "y"),
              readable: parseFloat(getComputedStyle(surname).fontSize) >= floor,
              slotGrew: Math.round((s.height - slotBefore) * 10) / 10,
            },
            line: {
              shown: shown(method),
              readable: parseFloat(getComputedStyle(method).fontSize) >= 11,
              // desktop: in the corner and its slot; phone: in the foot, inside the duel's padding box
              placed: phone
                ? inside(mr, foot.getBoundingClientRect(), "y") && inside(mr, duelInner, "x")
                : inside(mr, c, "x") && inside(mr, s, "y"),
              notCut: method.scrollWidth <= method.clientWidth + 0.5,
            },
            names: namesOut,
            // h-7 (review): with the long surname's --duel-n each body keeps 30 px or more
            bodies: [...duel.querySelectorAll(".duel__ph--r .duel__img, .duel__ph--b .duel__img")].map((el) =>
              Math.round(el.getBoundingClientRect().width),
            ),
            cornersGrew: corners.map((el, i) => Math.round((el.getBoundingClientRect().height - cornersBefore[i]) * 10) / 10),
            duelGrew: Math.round((duel.getBoundingClientRect().height - duelBefore) * 10) / 10,
          };
          for (const back of undo.reverse()) back();
          return out;
        }, [name, methodText] as const),
      );
      const label = `${width} px, «${m.text}», «${m.method}»`;
      expect(m.text, label).toMatch(name ? new RegExp(`^Gana ${name.last}$`) : /^Gana \S/);
      expect(m.method.replace(/\s+/g, " "), label).toBe(methodText ? "No pudo continuar · R1 · 0:15" : "Decisión · R3 · 5:00");
      expect(m.seal, `${label}: el sello sale cortado, se sale de su esquina o de su hueco, o es ilegible`).toEqual({
        surnameWhole: true,
        plateInCorner: true,
        plateInSlot: true,
        sealInSlot: true,
        readable: true,
        slotGrew: 0,
      });
      expect(m.line, `${label}: «${m.method}» no se ve, se sale de su sitio, se corta o es ilegible`).toEqual({
        shown: true,
        readable: true,
        placed: true,
        notCut: true,
      });
      for (const n of m.names) {
        expect(
          { whole: n.whole, plateInCorner: n.plateInCorner, notCut: n.notCut, readable: n.readable },
          `${width} px: el nombre «${n.text}» sale cortado, se sale de su esquina o es ilegible`,
        ).toEqual({ whole: true, plateInCorner: true, notCut: true, readable: true });
      }
      expect(m.bodies, `${label}: no están las dos fotos`).toHaveLength(2);
      for (const w of m.bodies) expect(w, `${label}: la foto se queda sin sitio (${m.bodies.join(" / ")} px)`).toBeGreaterThanOrEqual(30);
      expect(m.cornersGrew, `${label}: con el nombre o el método largos las esquinas cambian de alto`).toEqual([0, 0]);
      expect(m.duelGrew, `${label}: con el nombre o el método largos el duelo cambia de alto`).toBe(0);
    }
  }
  await page.close();
});

// D9b (the owner, 6-dic, option 1 of directo-4-resultado): «A continuación» from second 0 of
// «resultado». On the desktop it sits on top of the duel and the corners and the glove go under
// it; on the phone, where the duel has no free top (--dir-duel-h), it takes the foot's fixed box
// in place of the bar and the method line (P0-4: the player's place is measured by the «entre»
// test below, which compares «resultado» too). At every width: shown, whole, readable, and on
// nothing of the corners.
test("«resultado»: la franja «A continuación» sale entera y no pisa nada, en cada ancho", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(180_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  await openState(page, context, baseURL, "resultado");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".dir .duel > .nx"), "«resultado» sin la franja «A continuación»").toHaveCount(1);
  for (const width of [320, ...WIDTHS]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const duel = document.querySelector(".dir .duel") as HTMLElement;
        const nx = duel.querySelector(":scope > .nx") as HTMLElement;
        const r = (el: Element) => el.getBoundingClientRect();
        const shown = (el: Element | null) =>
          el != null && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
        const whole = (el: HTMLElement) => el.scrollWidth <= el.clientWidth + 1;
        const px = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
        const [h, p, w] = [".nx__h", ".nx__p", ".nx__w"].map((s) => nx.querySelector(s) as HTMLElement);
        const n = r(nx);
        const d = r(duel);
        const slot = r(duel.querySelector(":scope > .duel__slot") as HTMLElement);
        const pieces = [...duel.querySelectorAll(".fx .plate, .fx__name, .fx__sub, .fx__big .num, .mid img")].filter(shown);
        const under = pieces.every((el) => r(el).top >= n.bottom - 0.5);
        // the photos' boxes too (review of 6-dic): a full-body cut-out fills its box from the
        // top, so a box that starts above the strip's bottom puts both heads under it
        const photosUnder = [...duel.querySelectorAll(":scope > .duel__ph")].every((el) => r(el).top >= n.bottom - 0.5);
        return {
          phone: window.innerWidth <= 900,
          text: nx.innerText.replace(/\s+/g, " ").trim(),
          shown: shown(nx),
          inDuel: n.left >= d.left - 0.5 && n.right <= d.right + 0.5 && n.top >= d.top - 0.5 && n.bottom <= d.bottom + 0.5,
          whole: whole(h) && whole(p),
          readable: px(w) >= 11 && px(p) >= 10.5,
          inFoot: Math.abs(n.top - slot.top) <= 0.5 && Math.abs(n.height - slot.height) <= 0.5,
          methodShown: shown(duel.querySelector(".seal__m")),
          under,
          photosUnder,
        };
      }),
    );
    const label = `${width} px, «${m.text}»`;
    expect(m.text, label).toMatch(/^A continuación Cannonier vs\. Aliskerov Combate 8 de 12 · Favorito( de las casas)?: Aliskerov \d+ %$/i);
    expect({ shown: m.shown, inDuel: m.inDuel, whole: m.whole, readable: m.readable }, `${label}: no se ve, se sale, se corta o es ilegible`).toEqual({
      shown: true,
      inDuel: true,
      whole: true,
      readable: true,
    });
    if (m.phone) {
      expect({ inFoot: m.inFoot, methodShown: m.methodShown }, `${label}: en el móvil no ocupa la caja del pie`).toEqual({
        inFoot: true,
        methodShown: false,
      });
    } else {
      expect(m.under, `${label}: las esquinas o el guante quedan bajo la franja`).toBe(true);
      expect(m.photosUnder, `${label}: la franja tapa la cabeza de las fotos`).toBe(true);
    }
  }
  await page.close();
});

// P0-4, fourth pass: «entre» had no XL figure, so on the phone its duel was
// 76 px shorter (246.4 against 322.4) and the player sat 76 px higher than in
// «combate» and «resultado» (601.9 against 677.9 at 390): it jumped when the
// next fight started. «entre» holds the figure's box now. At every width the
// player, .st and the duel's top are exactly those of «combate» and
// «resultado»; on the phone the whole duel, and on the desktop (where the
// duel also stretches to the odds' column beside it, which has a wait line in
// «combate» and none in «entre») its reserved boxes: the figure, the seal
// slot and the foot.
test("«entre»: el reproductor y el duelo no cambian respecto a «combate» y «resultado», en cada ancho", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(240_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  // d-16: 360 and 390 are among the widths, so P0-4's real live (see setSignal).
  await setSignal(context, baseURL, "directo");
  type Reading = { player: Rect; st: Rect; duel: Partial<Rect>; boxes: number[] };
  const readings: Partial<Record<State, Record<number, Reading>>> = {};
  for (const state of ["combate", "resultado", "entre"] as const) {
    await openState(page, context, baseURL, state);
    await expectLiveSignal(page, `«${state}»`);
    await page.evaluate(() => document.fonts.ready);
    readings[state] = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      readings[state]![width] = await settled(async () => {
        const duel = await documentRect(page, ".dir .duel");
        const boxes = await page.evaluate(() =>
          [".fx--r .fx__big", ".fx--r .fx__seal", ".fx--b .fx__big", ".fx--b .fx__seal", ".duel__slot"].map(
            (sel) =>
              Math.round((document.querySelector(`.dir .duel ${sel}`) as HTMLElement).getBoundingClientRect().height * 10) / 10,
          ),
        );
        return {
          player: await documentRect(page, '[data-turn="evento"]'),
          st: await documentRect(page, ".dir .st"),
          duel: width <= 900 ? duel : { x: duel.x, y: duel.y, width: duel.width },
          boxes,
        };
      });
    }
  }
  for (const state of ["combate", "resultado"] as const) {
    for (const width of WIDTHS) {
      const entre = readings.entre![width];
      const other = readings[state]![width];
      expect(entre.player, `${width} px: el reproductor en «entre» no está donde en «${state}»`).toEqual(other.player);
      expect(entre.st, `${width} px: la línea de estado en «entre» no es la de «${state}»`).toEqual(other.st);
      expect(entre.duel, `${width} px: el duelo en «entre» no es el de «${state}»`).toEqual(other.duel);
      expect(entre.boxes, `${width} px: las cajas reservadas del duelo en «entre» no son las de «${state}»`).toEqual(
        other.boxes,
      );
    }
  }
  await page.close();
});

// h-7 (owner, 2-dic, «A + mezcla»): the corners' names and figures went over the
// two bodies. Now, on the phone and the tablet (≤ 900) and on the desktop from
// 1000 px (901-999 keeps the old duel: its middle column is too narrow for two
// bodies and the glove; review of h-7: from 1150 left 1024, the iPad on its side,
// with the old duel), the corners are side columns and the bodies own the
// middle one, apart, with the glove between them. At every one of those widths
// and in the four phases with a player: no visible piece of a corner (plates,
// name, record, figure, seal, method line, «Provisional») and not the glove
// (nor «Golpes sig.» under it) touches a photo's box (the clipping box of the
// cut-out), the glove sits between the two boxes, and each box keeps some room.
// movil-1 (owner, 4-dic): the previa too, on the phone (≤ 600 px: its countdown went to the
// duel's foot, a strip that must not reach a body either, and the bodies to combate's box),
// and, in the phone's previa, no body is cut at its sides («no me gusta que se le corta el
// brazo»: the cut-out fits inside its box) and both start at the same height («las fotos de un
// cara a cara, siempre a la misma altura», DECISIONS 11-oct: the review of movil-1 measured
// Bryczek 48 px lower than Daniyalbekov at 390 with the fitted photos on the floor).
test("h-7: ni los rótulos de las esquinas ni el guante pisan a los luchadores, en cada ancho", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(300_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await setOnlyFocusOdds(context, baseURL, false);
  const PHONE = [320, 360, 390, 430, 600];
  for (const state of ["previa", "combate", "sellando", "resultado", "entre"] as const) {
    await openState(page, context, baseURL, state);
    await page.evaluate(() => document.fonts.ready);
    const widths = state === "previa" ? PHONE : [...PHONE, 768, 900, 1000, 1024, 1100, 1180, 1280, 1440, 1920];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const m = await settled(() =>
        page.evaluate((previa) => {
          const duel = document.querySelector(".dir .duel") as HTMLElement;
          const visible = (el: Element) => {
            const cs = getComputedStyle(el);
            return el.getClientRects().length > 0 && cs.visibility !== "hidden" && cs.display !== "none";
          };
          const box = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          };
          type Box = ReturnType<typeof box>;
          const overlap = (a: Box, b: Box) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
          const photos = [...duel.querySelectorAll(".duel__ph--r .duel__img, .duel__ph--b .duel__img")].map(box);
          const pieces = [
            ...duel.querySelectorAll(
              ".fx .fx__id > .plate, .fx > .plate, .fx__name, .fx__sub, .fx__big .num, .fx__big small, .seal__w, .seal__m, .seal__p",
            ),
            // the previa's countdown strip at the foot (the other phases have no countdown)
            ...(previa ? duel.querySelectorAll(".clockrow") : []),
          ].filter(visible);
          const glove = duel.querySelector(".mid img") as HTMLElement;
          const midText = duel.querySelector(".mid span") as HTMLElement;
          const over = [...pieces, glove, ...(visible(midText) ? [midText] : [])]
            .filter((el) => photos.some((p) => overlap(box(el), p)))
            .map((el) => `${el.className || el.tagName}: «${(el.textContent ?? "").trim().slice(0, 24)}»`);
          const g = box(glove);
          // the cut-out inside its box, side to side (the headshot fallback has no such <img>)
          const cut = [...duel.querySelectorAll(".duel__ph--r .duel__img, .duel__ph--b .duel__img")]
            .map((el) => [box(el), el.querySelector('img[data-testid="face-off-photo"]')] as const)
            .filter(([, img]) => img !== null)
            .filter(([b, img]) => {
              const r = box(img!);
              return r.left < b.left - 0.5 || r.right > b.right + 0.5;
            })
            .map(([b, img]) => `${Math.round(img!.getBoundingClientRect().width)} px en ${Math.round(b.right - b.left)}`);
          // where each visible photo starts (the <img>, or the headshot fallback's square), from its box's top
          const tops = [...duel.querySelectorAll(".duel__ph--r .duel__img, .duel__ph--b .duel__img")].map((el) => {
            const shot = el.querySelector('[data-testid="face-off-photo"]');
            return shot ? Math.round((shot.getBoundingClientRect().top - el.getBoundingClientRect().top) * 10) / 10 : null;
          });
          // Codex, 4-dic: «tops» is relative to each box, so moving one whole box down 8 px went
          // unseen. The same height is measured on the page too.
          const pageTops = [...duel.querySelectorAll(".duel__ph--r .duel__img, .duel__ph--b .duel__img")].map((el) => {
            const shot = el.querySelector('[data-testid="face-off-photo"]');
            return shot ? Math.round(shot.getBoundingClientRect().top * 10) / 10 : null;
          });
          // Codex, 4-dic: a clip-path (inset(0 20%)) cuts a body at its sides and leaves every
          // getBoundingClientRect() as it was, so «cut» stayed empty. Nothing from the duel down to
          // the photo may clip it.
          const clipped = [...duel.querySelectorAll('.duel__ph--r [data-testid="face-off-photo"], .duel__ph--b [data-testid="face-off-photo"]')]
            .flatMap((shot) => {
              const out: string[] = [];
              for (let el: Element | null = shot; el && el !== duel; el = el.parentElement) {
                const clip = getComputedStyle(el).clipPath;
                if (clip && clip !== "none") out.push(`${el.className || el.tagName}: ${clip}`);
              }
              return out;
            });
          // Codex, 4-dic: a hidden countdown (visibility:hidden keeps its room) just fell out of
          // «pieces». In the previa it must be there AND be seen.
          const clock = previa
            ? [...duel.querySelectorAll(".clockrow")].map((el) => ({
                seen: visible(el) && Number(getComputedStyle(el).opacity) > 0,
                height: Math.round(el.getBoundingClientRect().height),
              }))
            : [];
          return {
            photos: photos.length,
            over,
            between: photos.length === 2 && g.left >= photos[0].right - 0.5 && g.right <= photos[1].left + 0.5,
            widths: photos.map((p) => Math.round(p.right - p.left)),
            cut,
            tops,
            pageTops,
            clipped,
            clock,
          };
        }, state === "previa"),
      );
      const label = `«${state}» a ${width} px`;
      expect(m.photos, `${label}: no están las dos fotos`).toBe(2);
      expect(m.over, `${label}: esto pisa a un luchador`).toEqual([]);
      expect(m.between, `${label}: el guante no está entre los dos cuerpos`).toBe(true);
      for (const w of m.widths) expect(w, `${label}: la foto se queda sin sitio (${m.widths.join(" / ")} px)`).toBeGreaterThanOrEqual(30);
      if (state === "previa") {
        expect(m.clock.map((c) => c.seen), `${label}: la cuenta atrás no está o no se ve`).toEqual([true]);
        expect(m.clock[0]?.height ?? 0, `${label}: la cuenta atrás no tiene alto`).toBeGreaterThan(0);
        expect(m.cut, `${label}: a un luchador se le corta un lado`).toEqual([]);
        expect(m.clipped, `${label}: algo recorta a un luchador (clip-path)`).toEqual([]);
        expect(m.tops.length, `${label}: faltan fotos`).toBe(2);
        expect(
          Math.abs((m.tops[0] ?? NaN) - (m.tops[1] ?? NaN)),
          `${label}: las dos fotos no empiezan a la misma altura (${m.tops.join(" / ")} px)`,
        ).toBeLessThanOrEqual(1);
        expect(m.pageTops.length, `${label}: faltan fotos`).toBe(2);
        expect(
          Math.abs((m.pageTops[0] ?? NaN) - (m.pageTops[1] ?? NaN)),
          `${label}: las dos fotos no empiezan a la misma altura en la página (${m.pageTops.join(" / ")} px)`,
        ).toBeLessThanOrEqual(1);
      }
    }
  }
  await page.close();
});

// Codex, 4-dic: the previa was only opened up to 600 px, so a copy of the phone's «grid-row: 3»
// for 601-900 (the countdown to the duel's foot on the tablet too) went unseen. Above the phone
// the countdown stays where it was: the duel's first row, above both corners.
test("movil-1: por encima de 600 px la cuenta atrás de la previa sigue arriba", async ({
  context,
  baseURL,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  await setRounds(context, baseURL, 3);
  await openState(page, context, baseURL, "previa");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [601, 768, 900, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const duel = document.querySelector(".dir .duel") as HTMLElement;
        const clock = [...duel.querySelectorAll(":scope > .clockrow")];
        const corners = [...duel.querySelectorAll(":scope > .fx")].map((el) => el.getBoundingClientRect().top);
        const r = clock[0]?.getBoundingClientRect();
        const cs = clock[0] ? getComputedStyle(clock[0]) : null;
        return {
          clocks: clock.length,
          seen: !!cs && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0 && (r?.height ?? 0) > 0,
          bottom: r ? Math.round(r.bottom) : null,
          corners: corners.map(Math.round),
        };
      }),
    );
    const label = `previa a ${width} px`;
    expect(m.clocks, `${label}: no hay cuenta atrás`).toBe(1);
    expect(m.seen, `${label}: la cuenta atrás no se ve`).toBe(true);
    expect(m.corners.length, `${label}: faltan las esquinas`).toBe(2);
    for (const top of m.corners) {
      expect(m.bottom!, `${label}: la cuenta atrás ya no va encima de las esquinas`).toBeLessThanOrEqual(top + 1);
    }
  }
  await page.close();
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

// 5-dic, the owner's capture (~17:30, ~1475 px): in «Resultados» the «Por empezar» rows carry the corner
// dot and the «Finalizada» ones the wider V/D box, so the red corner's face and name slid ~15 px right
// and the blue's ~15 px left. The mark now sits in one fixed slot (.fr__mk). Measured on the TEXT of
// each name (a Range over its first text node), not on its box: the text is what the eye lines up.
// [n-20] With the night on the finished fights are one line (.frl: no faces, no corners), so the full
// finished rows are measured in «terminado» and the ones to come in «entre»: both in the same place.
test("«Resultados»: los nombres y las caras de las filas terminadas y por empezar van alineados, en cada ancho", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await fakeYouTubeEmbeds(page);
  const read = () =>
    page.evaluate(() => {
      const textOf = (el: Element) => {
        const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
        if (!node) throw new Error("un nombre sin texto");
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect();
      };
      return [...document.querySelectorAll('.dir a[data-testid="bout-row"]:not(.frl)')].map((row) => {
        const red = row.querySelector(".fr__f--r") as HTMLElement;
        const blue = row.querySelector(".fr__f--b") as HTMLElement;
        return {
          fin: row.classList.contains("fr--fin"),
          redText: Math.round(textOf(red.querySelector(".fr__n")!).left * 10) / 10,
          blueText: Math.round(textOf(blue.querySelector(".fr__n")!).right * 10) / 10,
          redFace: Math.round((red.querySelector(".fr__av") as HTMLElement).getBoundingClientRect().left * 10) / 10,
          blueFace: Math.round((blue.querySelector(".fr__av") as HTMLElement).getBoundingClientRect().right * 10) / 10,
        };
      });
    });
  const rows: Record<number, Awaited<ReturnType<typeof read>>> = {};
  for (const state of ["entre", "terminado"] as const) {
    await openState(page, context, baseURL, state);
    for (const width of [...WIDTHS, 1475]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await settled(read);
      expect(m.length, `${width} px: «${state}» sin filas enteras`).toBeGreaterThan(0);
      expect(m.every((r) => r.fin === (state === "terminado")), `${width} px: «${state}» con filas de otro estado`).toBe(true);
      rows[width] = [...(rows[width] ?? []), ...m];
    }
  }
  for (const width of [...WIDTHS, 1475]) {
    const m = rows[width];
    for (const key of ["redText", "blueText", "redFace", "blueFace"] as const) {
      const values = m.map((r) => r[key]);
      const spread = Math.max(...values) - Math.min(...values);
      expect(spread, `${width} px: ${key} va de ${Math.min(...values)} a ${Math.max(...values)} px según la fila`).toBeLessThanOrEqual(1);
    }
  }
});

// (c) of the 5-dic list: back to the tab, a pass at once. AutoRefresh already did it (s3/T3-A, `due`):
// with the tab hidden the timer only notes the pass is due, and visibilitychange → visible asks for it
// straight away. Checked here, not assumed: no Server Action while hidden, then one within 5 s of
// coming back with the clock standing still (the next natural pass is 20 s away).
test("al volver a la pestaña, si tocaba una pasada, se pide en el acto", async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "it is about timers, not the layout: one project");
  await fakeYouTubeEmbeds(page);
  await page.clock.install();
  await openState(page, context, baseURL, "combate");
  await esperarHidratacion(page);
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);

  let actions = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/en-vivo" && request.headers()["next-action"]) {
      actions += 1;
    }
  });
  const setTabHidden = (hidden: boolean) =>
    page.evaluate((isHidden) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (isHidden ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);

  await setTabHidden(true);
  await page.clock.fastForward(21_000);
  await page.waitForTimeout(1_000);
  expect(actions, "con la pestaña oculta no se pide ninguna pasada").toBe(0);

  const back = page.waitForRequest(
    (request) => request.method() === "POST" && new URL(request.url()).pathname === "/en-vivo" && Boolean(request.headers()["next-action"]),
    { timeout: 5_000 },
  );
  await setTabHidden(false);
  await back;
  expect(actions).toBe(1);
});
