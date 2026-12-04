import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// d-16 (4-dic, the owner's call): where the broadcast player sits in the AHORA
// block on the phone. A video that is NOT «En directo» (the band's grey tag:
// «Repetición», «Vídeo», «Estreno») closes AHORA at ≤ 600 px, under the film's
// strip and the odds: a replay is the least urgent thing on a fight night. A
// real «En directo» stays right under the duel, as before (P0-4). Tablets and
// desktop do not change. Only grid areas move (directo-pagina.css), so a
// broadcast that turns live mid-fight moves up WITHOUT recreating its nodes.
//
// The canned night (EN_VIVO_FIXTURE=1 + the `en_vivo_fixture` cookie, as
// directo-estados.spec.ts) has a video written by hand, «Repetición»; the
// cookie en_vivo_fixture_senal=directo serves it as «En directo»
// (lib/live-snapshot.ts, withFixtureSignal). Every test FAILS, it does not
// skip, when the page is not canned or the cookie does not take: a green that
// measured the real /en-vivo of a Tuesday would be a lie.

type State = "sin" | "previa" | "combate" | "sellando" | "resultado" | "entre" | "terminado";

// The helpers below are directo-estados.spec.ts's (a spec file cannot be
// imported without registering its tests).
async function setState(context: BrowserContext, baseURL: string | undefined, state: State): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: state, domain: host, path: "/" }]);
}

/** d-16's cookie: "directo" serves the canned video as «En directo»; null takes it away. */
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

/** The broadcast band's state inside .tvw: exactly one, the one asked for. */
async function expectBroadcast(page: Page, state: "live" | "replay", label: string): Promise<void> {
  await expect(
    page.locator(`.dir .tvw [data-broadcast-state="${state}"]`),
    state === "live"
      ? `${label}: el vídeo no sale «En directo» (¿el servidor no lee la cookie en_vivo_fixture_senal?)`
      : `${label}: el vídeo de prueba no sale como «Repetición»`,
  ).toHaveCount(1);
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

type Edge = { name: string; top: number; bottom: number };

/**
 * The AHORA cells, in DOCUMENT coordinates: the ones asked for (selectors
 * under .ahora__g) that are there and visible, in that order. A missing or
 * hidden one is left out, and named in `missing`.
 */
async function cells(page: Page, selectors: readonly string[]): Promise<{ found: Edge[]; missing: string[] }> {
  return page.evaluate((selectors) => {
    const grid = document.querySelector(".dir .ahora__g");
    const found: { name: string; top: number; bottom: number }[] = [];
    const missing: string[] = [];
    for (const selector of selectors) {
      const el = grid?.querySelector(`:scope > ${selector}`);
      const shown = el != null && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
      if (!el || !shown) {
        missing.push(selector);
        continue;
      }
      const r = el.getBoundingClientRect();
      found.push({
        name: selector,
        top: Math.round((r.top + window.scrollY) * 10) / 10,
        bottom: Math.round((r.bottom + window.scrollY) * 10) / 10,
      });
    }
    return { found, missing };
  }, selectors);
}

/** Each cell ends before the next one starts (half a pixel for the rounding). */
function expectStacked(found: Edge[], label: string): void {
  for (let i = 1; i < found.length; i += 1) {
    const above = found[i - 1];
    const below = found[i];
    expect(
      above.bottom,
      `${label}: «${above.name}» (acaba en ${above.bottom}) no queda encima de «${below.name}» (empieza en ${below.top})`,
    ).toBeLessThanOrEqual(below.top + 0.5);
  }
}

const PHONE = new Set(["movil-light"]);

test("d-16 · a 390 px, sin «En directo», el vídeo va debajo de la película y de las cuotas", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.skip(!PHONE.has(testInfo.project.name), "es la medida del móvil (390 px)");
  test.setTimeout(150_000);
  await fakeYouTubeEmbeds(page);
  await setSignal(context, baseURL, null);
  for (const state of ["combate", "sellando", "resultado"] as const) {
    await openState(page, context, baseURL, state);
    await expectBroadcast(page, "replay", `«${state}»`);
    const { found, missing } = await settled(() => cells(page, [".duel", ".fstrip", ".pr", ".tvw"]));
    const names = found.map((cell) => cell.name);
    const label = `«${state}» a 390 px sin señal`;
    // The canned focus has samples and odds in these three states: all four pieces must be
    // there, or the order is not being checked at all (Codex, 4-dic).
    expect(missing, `${label}: falta una pieza de AHORA`).toEqual([]);
    expect(names[names.length - 1], `${label}: el vídeo no es lo último de AHORA`).toBe(".tvw");
    expectStacked(found, label);
  }
});

test("d-16 · sin «En directo», en previa, entre y terminado el vídeo cierra AHORA", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.skip(!PHONE.has(testInfo.project.name), "es la medida del móvil (390 px)");
  test.setTimeout(150_000);
  await fakeYouTubeEmbeds(page);
  await setSignal(context, baseURL, null);
  let measured = 0;
  for (const state of ["previa", "entre", "terminado"] as const) {
    await openState(page, context, baseURL, state);
    // Whatever .tvw holds here (a «Repetición» or the switched-off screen), it is not «En directo».
    await expect(
      page.locator('.dir .tvw [data-broadcast-state="live"]'),
      `«${state}»: sin la cookie de señal el vídeo no puede salir «En directo»`,
    ).toHaveCount(0);
    if ((await page.locator(".dir .ahora__g > .tvw").count()) === 0) {
      testInfo.annotations.push({ type: "d-16", description: `«${state}»: no hay .tvw en AHORA, nada que medir` });
      continue;
    }
    const m = await settled(() =>
      page.evaluate(() => {
        const grid = document.querySelector(".dir .ahora__g") as HTMLElement;
        const tvw = grid.querySelector(":scope > .tvw") as HTMLElement;
        const tvTop = Math.round((tvw.getBoundingClientRect().top + window.scrollY) * 10) / 10;
        const others = [...grid.children]
          .filter((el) => el !== tvw)
          .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              name: `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`,
              height: r.height,
              bottom: Math.round((r.bottom + window.scrollY) * 10) / 10,
            };
          })
          // an empty box (a sr-only line, a hidden strip's leftover) has no place in the order
          .filter((cell) => cell.height > 1);
        return { tvTop, others };
      }),
    );
    expect(m.others.length, `«${state}»: AHORA no tiene nada más que el vídeo`).toBeGreaterThan(0);
    measured += 1;
    const below = m.others.filter((cell) => cell.bottom > m.tvTop + 0.5);
    expect(
      below.map((cell) => `${cell.name} acaba en ${cell.bottom}`),
      `«${state}» a 390 px: el vídeo (empieza en ${m.tvTop}) no cierra AHORA`,
    ).toEqual([]);
  }
  // a run that measured nothing (no .tvw in any state) is not a pass
  expect(measured, "en ningún estado había vídeo en AHORA que medir").toBeGreaterThan(0);
});

test("d-16 · con «En directo» el vídeo sigue justo debajo del duelo", async ({ page, context, baseURL }, testInfo) => {
  test.skip(!PHONE.has(testInfo.project.name), "es la medida del móvil (390 px)");
  test.setTimeout(120_000);
  await fakeYouTubeEmbeds(page);
  await setSignal(context, baseURL, "directo");
  await openState(page, context, baseURL, "combate");
  await expectBroadcast(page, "live", "«combate» con señal");
  const tag = page.locator(".dir .tvw .bcast__tag");
  await expect(tag, "la etiqueta «En directo» no se ve").toBeVisible();
  await expect(tag).toHaveText(/En directo/i);
  const { found, missing } = await settled(() => cells(page, [".duel", ".tvw", ".fstrip", ".pr"]));
  expect(missing, "«combate» a 390 px: falta una pieza de AHORA").toEqual([]);
  expectStacked(found, "«combate» a 390 px con «En directo»");
});

test("d-16 · en tableta y escritorio el vídeo no se mueve por la señal", async ({ context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-light", "los anchos se ponen a mano: un proyecto basta");
  test.setTimeout(180_000);
  const page = await context.newPage();
  await fakeYouTubeEmbeds(page);
  const WIDTHS = [601, 768, 900, 1024, 1440] as const;
  type Rect = Awaited<ReturnType<typeof documentRect>>;
  const readings: Record<"replay" | "live", Record<number, Rect>> = { replay: {}, live: {} };

  for (const signal of [null, "directo"] as const) {
    const state = signal === null ? "replay" : "live";
    await setSignal(context, baseURL, signal);
    await openState(page, context, baseURL, "combate");
    await expectBroadcast(page, state, `«combate» ${signal === null ? "sin" : "con"} señal`);
    await esperarHidratacion(page);
    await page.evaluate(() => document.fonts.ready);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      readings[state][width] = await settled(() => documentRect(page, '[data-turn="evento"]'));
    }
    // The edge: d-16's media query is (max-width: 600px), 600 included.
    await page.setViewportSize({ width: 600, height: 900 });
    const edge = await settled(async () => ({
      tvw: await documentRect(page, ".dir .tvw"),
      pr: await documentRect(page, ".dir .pr"),
    }));
    if (signal === null) {
      expect(
        edge.tvw.y,
        `600 px sin señal: el vídeo (${JSON.stringify(edge.tvw)}) no va debajo de las cuotas (${JSON.stringify(edge.pr)})`,
      ).toBeGreaterThanOrEqual(edge.pr.y + edge.pr.height - 0.5);
    } else {
      expect(
        edge.tvw.y + edge.tvw.height,
        `600 px con señal: el vídeo (${JSON.stringify(edge.tvw)}) no va encima de las cuotas (${JSON.stringify(edge.pr)})`,
      ).toBeLessThanOrEqual(edge.pr.y + 0.5);
    }
  }
  for (const width of WIDTHS) {
    expect(readings.replay[width].width, `${width} px: reproductor sin ancho`).toBeGreaterThan(0);
    expect(readings.replay[width].height, `${width} px: reproductor sin alto`).toBeGreaterThan(0);
    // Exact: the signal changes the band's tag UNDER the player, never the player.
    expect(readings.live[width], `${width} px: con «En directo» el reproductor no está donde con «Repetición»`).toEqual(
      readings.replay[width],
    );
  }
  await page.close();
});

test("d-16 · de «Repetición» a «En directo» en mitad del combate, el vídeo sube y es el MISMO nodo", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  test.skip(!PHONE.has(testInfo.project.name), "es la medida del móvil (390 px)");
  test.setTimeout(180_000);
  // Tall, so the player is in view wherever the grid puts it (it takes its
  // turn, and mounts the iframe, only in view) and nothing has to scroll.
  await page.setViewportSize({ width: 390, height: 1600 });
  await fakeYouTubeEmbeds(page);
  await page.clock.install();
  await setSignal(context, baseURL, null);
  await openState(page, context, baseURL, "combate");
  await expectBroadcast(page, "replay", "«combate» sin señal");
  await esperarHidratacion(page);
  // AutoRefresh is mounted (amendment 11): before that, jumping the clock jumps nothing.
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);

  const slot = page.locator('[data-turn="evento"]');
  await slot.scrollIntoViewIfNeeded();
  const iframe = slot.locator("iframe");
  await expect(iframe, "el directo no llegó a montarse").toHaveCount(1, { timeout: 20_000 });
  // Both the <iframe> and the player's box: neither may be recreated by the move.
  await iframe.evaluate((node) => node.setAttribute("data-e2e-same-node", "iframe"));
  await slot.evaluate((node) => node.setAttribute("data-e2e-same-node", "caja"));

  // A node taken out of the tree and put back keeps its mark: watch the removals too.
  await page.evaluate(() => {
    const w = window as unknown as { __e2eRemoved: number };
    w.__e2eRemoved = 0;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.removedNodes)
          if (
            n instanceof Element &&
            (n.matches("[data-e2e-same-node]") || n.querySelector("[data-e2e-same-node]") != null)
          )
            w.__e2eRemoved += 1;
    }).observe(document.body, { childList: true, subtree: true });
  });

  let documentLoads = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });

  const isAction = (request: { method(): string; url(): string; headers(): Record<string, string> }) =>
    request.method() === "POST" &&
    new URL(request.url()).pathname === "/en-vivo" &&
    Boolean(request.headers()["next-action"]);

  // One refresh with the signal cookie moved: the Server Action's POST carries it.
  const refreshWith = async (signal: "directo" | null) => {
    await setSignal(context, baseURL, signal);
    const action = page.waitForResponse((response) => isAction(response.request()), { timeout: 20_000 });
    await page.clock.fastForward(21_000);
    expect((await action).status()).toBe(200);
    await expectCanned(page, "combate");
    await expectBroadcast(
      page,
      signal === null ? "replay" : "live",
      signal === null ? "vuelta a «Repetición»" : "paso a «En directo»",
    );
  };

  const sameNodes = async (label: string) => {
    expect(documentLoads, `${label}: la página se volvió a cargar entera`).toBe(0);
    expect(
      await page.evaluate(() => (window as unknown as { __e2eRemoved: number }).__e2eRemoved),
      `${label}: el reproductor salió del árbol (sacado y vuelto a meter)`,
    ).toBe(0);
    await expect(
      page.locator('iframe[data-e2e-same-node="iframe"]'),
      `${label}: el <iframe> del directo no es el mismo nodo`,
    ).toHaveCount(1);
    await expect(
      page.locator('[data-turn="evento"][data-e2e-same-node="caja"]'),
      `${label}: la caja del reproductor no es el mismo nodo`,
    ).toHaveCount(1);
  };

  const order = async () => {
    const { found, missing } = await settled(() => cells(page, [".duel", ".tvw", ".fstrip", ".pr"]));
    expect(missing, "«combate» a 390 px: falta una pieza de AHORA").toEqual([]);
    const at = Object.fromEntries(found.map((cell) => [cell.name, cell]));
    return { tvw: at[".tvw"], fstrip: at[".fstrip"], pr: at[".pr"], duel: at[".duel"] };
  };

  // Before: «Repetición», the video under the film and the odds.
  const before = await order();
  expect(before.tvw.top, "sin señal el vídeo no va debajo de la película").toBeGreaterThanOrEqual(before.fstrip.bottom - 0.5);
  expect(before.tvw.top, "sin señal el vídeo no va debajo de las cuotas").toBeGreaterThanOrEqual(before.pr.bottom - 0.5);

  // The broadcast turns live: the video moves up, right under the duel, the same nodes.
  await refreshWith("directo");
  const live = await order();
  expect(live.tvw.top, "con «En directo» el vídeo no va debajo del duelo").toBeGreaterThanOrEqual(live.duel.bottom - 0.5);
  expect(live.tvw.bottom, "con «En directo» el vídeo no sube encima de la película").toBeLessThanOrEqual(
    live.fstrip.top + 0.5,
  );
  await sameNodes("paso a «En directo»");

  // And back: the video goes down again, still the same nodes.
  await refreshWith(null);
  const after = await order();
  expect(after.tvw.top, "de vuelta a «Repetición» el vídeo no baja").toBeGreaterThanOrEqual(after.pr.bottom - 0.5);
  await sameNodes("vuelta a «Repetición»");
});
