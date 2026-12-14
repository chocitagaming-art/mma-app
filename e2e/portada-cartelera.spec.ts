import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── «Resultados» de la portada (d-2, final/v2/portada.html §3) ───────────────
//
// Cambiado el 1-dic-2026 (d-2). ANTES (desde el 29-oct) la portada pintaba la
// fila del directo (EventBoutRow) con caras grandes de 72/96 px y aquí se medía
// esa fila. AHORA «Resultados» pinta la fila de la ficha del evento pasado
// (EventCardRow, sin plegable), con caras de 60 px sobre la placa de su esquina
// (56 hasta 700; desde el 13-dic, plate-face.tsx), y el
// recuadro «Favorito de las casas X/N». Lo que se vigila, con la página servida:
//   · Una sección «Resultados» (rótulo mayor), con su recuadro y una fila por
//     combate de la cartelera estelar, cada una con su enlace a /fights/{id}.
//   · Dos caras por fila, de su tamaño, y cada fila, la caja y el botón DENTRO
//     de la sección. Sin desbordar la página (390, 768 y 1280, y un barrido).
//   · «Ver el evento completo» lleva a la ficha, que tiene los mismos combates.
//
// 🪤 SIN NOMBRES FIJOS: el último evento cambia cada semana. Todo se mide por
// estructura.

const FIXTURES = path.join(__dirname, "fixtures");
const FOTO = readFileSync(path.join(FIXTURES, "luchadores-headshot-256x160.png"));
const OTROS_ANCHOS = [360, 414, 820, 1024, 1440, 1920];
const TOLERANCIA_PX = 1;

// El service worker de la PWA sirve el CSS viejo: mediría la maquetación de antes.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }) => {
  // Las fotos de fuera, enlatadas: la geometría no depende de la red.
  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    if (peticion.resourceType() !== "image") return route.abort();
    return route.fulfill({ status: 200, contentType: "image/png", body: FOTO });
  });
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await fakeYouTubeEmbeds(page);
});

function resultados(page: Page): Locator {
  return page.locator('section[aria-labelledby="res-t"]');
}

async function abrirPortada(page: Page): Promise<Locator> {
  const respuesta = await page.goto("/");
  // A broken home (a 500) must be red, not «no last event».
  expect(respuesta?.status(), "la portada no responde 200").toBe(200);
  const seccion = resultados(page);
  const hay = await seccion.count();
  test.skip(hay === 0, "la base no trae un último evento con resultados");
  await expect(seccion, "«Resultados» sale más de una vez").toHaveCount(1);
  await expect(seccion.getByRole("heading", { level: 2, name: "Resultados" })).toBeVisible();
  await expect(seccion.locator('[data-testid="card-row"]').first()).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  // portada-8: the rest of the card is folded; open it, so every row of it is measured too.
  await seccion.locator("details.prel").evaluateAll((l) => l.forEach((d) => ((d as HTMLDetailsElement).open = true)));
  return seccion;
}

/**
 * Skip only when the main event really has no winner (a draw or no result). Codex, 4-dic: the
 * skip read the figure itself, so a figure that stopped rendering was «skipped», not red. The
 * headline row says it on its own: last-event-section.tsx adds «res-top--win» from the winner.
 */
async function saltarSinGanador(seccion: Locator): Promise<void> {
  const conGanador = await seccion.locator(".res-top.res-top--win").count();
  test.skip(conGanador === 0, "el estelar del último evento no tiene ganador (empate o sin resultado)");
}

async function asentar(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: page.viewportSize()?.height ?? 900 });
  await page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
}

/** Rows, faces and box inside the section, the faces at their size, no overflow. */
async function comprobar(page: Page, width: number): Promise<void> {
  await asentar(page, width);
  const m = await page.evaluate((tolerancia) => {
    const raiz = document.querySelector<HTMLElement>('section[aria-labelledby="res-t"]');
    if (!raiz) throw new Error("no encuentro «Resultados»");
    const caja = (el: Element) => el.getBoundingClientRect();
    const dentro = (a: DOMRect, b: DOMRect) =>
      a.left >= b.left - tolerancia && a.right <= b.right + tolerancia;
    const sec = caja(raiz);
    const fallos: string[] = [];
    const filas = [...raiz.querySelectorAll<HTMLElement>('[data-testid="card-row"]')];
    const caras: number[] = [];
    for (const fila of filas) {
      const id = fila.closest("li")?.getAttribute("data-card-row") ?? "?";
      const f = caja(fila);
      if (!dentro(f, sec)) fallos.push(`la fila ${id} se sale de la sección`);
      for (const pieza of fila.querySelectorAll<HTMLElement>(".fr__av, .fr__nm, .fr__m, .fr__p")) {
        if (!dentro(caja(pieza), f)) fallos.push(`la fila ${id}: «${pieza.className}» se sale de la fila`);
      }
      for (const av of fila.querySelectorAll<HTMLElement>(".fr__av")) caras.push(caja(av).width);
    }
    for (const sel of ["aside.acierto", ".res-foot .btn", ".titular"]) {
      const el = raiz.querySelector(sel);
      if (el && !dentro(caja(el), sec)) fallos.push(`«${sel}» se sale de la sección`);
    }
    return { filas: filas.length, caras, fallos };
  }, TOLERANCIA_PX);
  // 13-dic: the face on its plate, 60 px high (56 up to 700) and 1.02 wide.
  const lado = (width <= 700 ? 56 : 60) * 1.02;
  expect(m.filas, `a ${width}: sin filas`).toBeGreaterThan(0);
  expect(m.caras, `a ${width}: no hay dos caras por fila`).toHaveLength(m.filas * 2);
  for (const ancho of m.caras) expect.soft(ancho, `a ${width}: una cara`).toBeCloseTo(lado, 0);
  expect(m.fallos, `a ${width}`).toEqual([]);
  await expectNoHorizontalOverflow(page, `portada a ${width}`);
}

test("portada: «Resultados» con su recuadro y una fila por combate, con su enlace, sin desbordar", async ({
  page,
}) => {
  const seccion = await abrirPortada(page);

  // The bookmakers' box: «Favorito de las casas» and X/N.
  const recuadro = seccion.locator("aside.acierto");
  if ((await recuadro.count()) > 0) {
    await expect(recuadro).toContainText("Favorito de las casas");
    await expect(recuadro.locator(".acierto__n")).toHaveText(/^\d+\/\d+$/);
  } else {
    test.info().annotations.push({ type: "aviso", description: "el último evento no tiene favorito con ganador: sin recuadro" });
  }

  // One row per fight of the main card, each linking to its fight; no fold.
  const filas = seccion.locator('ol.board > li[data-card-row]');
  const ids = await filas.evaluateAll((lis) => lis.map((li) => li.getAttribute("data-card-row")));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    await expect(seccion.locator(`li[data-card-row="${id}"] a.fr__go`)).toHaveAttribute("href", `/fights/${id}`);
  }
  await expect(seccion.locator(".tog")).toHaveCount(0);

  await comprobar(page, page.viewportSize()?.width ?? 0);
});

test("portada: el mismo barrido a 360, 414, 820, 1024, 1440 y 1920", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada ancho se fija a mano y el tema no cambia la geometría: basta un proyecto",
  );
  await abrirPortada(page);
  for (const width of OTROS_ANCHOS) {
    await comprobar(page, width);
  }
});

test("«Ver el evento completo» lleva a la ficha, con los mismos combates", async ({ page }) => {
  const seccion = await abrirPortada(page);
  const enlace = seccion.getByRole("link", { name: /Ver el evento completo/ });
  const href = await enlace.getAttribute("href");
  expect(href, "«Ver el evento completo» no lleva a la ficha del evento").toMatch(/^\/eventos\/\d+$/);
  const ids = await seccion
    .locator("li[data-card-row]")
    .evaluateAll((lis) => lis.map((li) => li.getAttribute("data-card-row")));
  await page.goto(href!);
  await expect(page.locator('[data-testid="card-row"]:visible').first()).toBeVisible();
  const aqui = new Set(
    await page.locator("li[data-card-row]").evaluateAll((lis) => lis.map((li) => li.getAttribute("data-card-row"))),
  );
  expect(ids.filter((id) => !aqui.has(id)), `${href}: combates de la portada que no están en la ficha`).toEqual([]);
});

// ── portada-res (decision 9 of 1-dic-2026) ────────────────────────────────────
// From 901 px the main event winner stands full-body BETWEEN the headline and
// the box (.rh__win, the event page's), inside the section. movil-3 (owner,
// 4-dic, it changes decision 9): on a phone (≤ 700 px) he stands beside the
// headline, a narrow column of fixed height; on the tablet (701-900) he is
// hidden and, lazy, his photo is never asked for. The box counts the whole card
// (its unit test: last-event-section.test.ts); here, the geometry and the network.

test("portada-res: a 1280 la foto del ganador va entre el titular y la caja, dentro de la sección", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el ancho se fija a mano: basta un proyecto");
  await page.setViewportSize({ width: 1280, height: 900 });
  const seccion = await abrirPortada(page);
  const figura = seccion.locator("figure.rh__win");
  await saltarSinGanador(seccion);
  await expect(figura, "hay ganador y no se pinta su figura").toHaveCount(1);
  await expect(figura).toBeVisible();
  await expect(figura.locator("figcaption")).toContainText("Gana");
  await asentar(page, 1280);
  const m = await page.evaluate(() => {
    const raiz = document.querySelector<HTMLElement>('section[aria-labelledby="res-t"]')!;
    const r = (sel: string) => raiz.querySelector(sel)?.getBoundingClientRect() ?? null;
    return { sec: r(".wrap"), titular: r(".res-top .titular"), figura: r("figure.rh__win"), caja: r("aside.acierto") };
  });
  expect(m.titular, "no hay titular").not.toBeNull();
  expect(m.figura, "no hay figura").not.toBeNull();
  expect(m.figura!.width, "la figura no ocupa su columna").toBeGreaterThan(150);
  expect(m.figura!.height, "la figura no tiene alto").toBeGreaterThan(300);
  expect(m.titular!.right, "el titular pisa la figura").toBeLessThanOrEqual(m.figura!.left + TOLERANCIA_PX);
  if (m.caja) expect(m.figura!.right, "la figura pisa la caja").toBeLessThanOrEqual(m.caja.left + TOLERANCIA_PX);
  expect(m.figura!.left).toBeGreaterThanOrEqual(m.sec!.left - TOLERANCIA_PX);
  expect(m.figura!.right).toBeLessThanOrEqual(m.sec!.right + TOLERANCIA_PX);
  // The photo inside its figure (no spill over the rótulo or the board).
  const foto = await figura.locator('[data-testid="face-off-photo"]').first().boundingBox();
  if (foto) {
    expect(foto.y).toBeGreaterThanOrEqual(m.figura!.top - TOLERANCIA_PX);
    expect(foto.y + foto.height).toBeLessThanOrEqual(m.figura!.bottom + TOLERANCIA_PX);
  }
  await expectNoHorizontalOverflow(page, "portada a 1280 con el ganador");
});

test("movil-3: a 390 la foto del ganador va al lado del titular, dentro de la sección y sin crecer", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el ancho se fija a mano: basta un proyecto");
  await page.setViewportSize({ width: 390, height: 844 });
  const seccion = await abrirPortada(page);
  const figura = seccion.locator("figure.rh__win");
  await saltarSinGanador(seccion);
  await expect(figura, "hay ganador y no se pinta su figura").toHaveCount(1);
  await figura.scrollIntoViewIfNeeded();
  await expect(figura).toBeVisible();
  await expect(figura.locator("figcaption")).toContainText("Gana");
  await asentar(page, 390);
  const m = await page.evaluate(() => {
    const raiz = document.querySelector<HTMLElement>('section[aria-labelledby="res-t"]')!;
    const r = (sel: string) => raiz.querySelector(sel)?.getBoundingClientRect() ?? null;
    return { sec: r(".wrap"), titular: r(".res-top .titular"), figura: r("figure.rh__win"), caja: r("aside.acierto") };
  });
  expect(m.titular, "no hay titular").not.toBeNull();
  expect(m.figura, "no hay figura").not.toBeNull();
  expect(m.figura!.width, "la figura no tiene ancho").toBeGreaterThan(90);
  // a fixed height: a standing photo made it 764 px when the row followed the image
  expect(m.figura!.height, "la figura crece con la foto").toBeLessThan(300);
  expect(m.titular!.right, "el titular pisa la figura").toBeLessThanOrEqual(m.figura!.left + TOLERANCIA_PX);
  if (m.caja) expect(m.caja.top, "la caja no va debajo del titular y la figura").toBeGreaterThanOrEqual(m.figura!.bottom - TOLERANCIA_PX);
  expect(m.figura!.left).toBeGreaterThanOrEqual(m.sec!.left - TOLERANCIA_PX);
  expect(m.figura!.right).toBeLessThanOrEqual(m.sec!.right + TOLERANCIA_PX);
  const foto = await figura.locator('[data-testid="face-off-photo"]').first().boundingBox();
  if (foto) {
    expect(foto.y).toBeGreaterThanOrEqual(m.figura!.top - TOLERANCIA_PX);
    expect(foto.y + foto.height).toBeLessThanOrEqual(m.figura!.bottom + TOLERANCIA_PX);
  }
  await expectNoHorizontalOverflow(page, "portada a 390 con el ganador");
  // what the figure CARRIES stays inside it too, side to side, also with the longest surnames
  // (review of movil-3: «MAGOMEDSHARIPOV» widened the «auto» track and ran 10 px out at 390,
  // off the screen at 320). The name is the real one first, then a long one written in.
  for (const [width, nombre] of [
    [390, null],
    [390, "Zabit Magomedsharipov"],
    [320, "Zabit Magomedsharipov"],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    const fuera = await page.evaluate((nombre) => {
      const fig = document.querySelector<HTMLElement>('section[aria-labelledby="res-t"] figure.rh__win')!;
      if (nombre) fig.querySelector("figcaption b")!.textContent = nombre;
      const f = fig.getBoundingClientRect();
      return [".rh__ph", '[data-testid="face-off-photo"]', "figcaption", "figcaption b"]
        .map((sel) => [sel, fig.querySelector(sel)?.getBoundingClientRect()] as const)
        .filter(([, r]) => r && r.width > 0 && (r.left < f.left - 0.5 || r.right > f.right + 0.5))
        .map(([sel, r]) => `${sel}: ${Math.round(r!.left)}-${Math.round(r!.right)} en ${Math.round(f.left)}-${Math.round(f.right)}`);
    }, nombre);
    expect(fuera, `${width} px${nombre ? ` con «${nombre}»` : ""}: algo se sale de la figura`).toEqual([]);
  }
  await expectNoHorizontalOverflow(page, "portada a 320 con un apellido largo");
});

test("portada-res: a 820 la figura no se ve y no se pide su foto", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada ancho se fija a mano: basta un proyecto");
  for (const width of [820]) {
    await page.setViewportSize({ width, height: 900 });
    const pedidas: string[] = [];
    const apuntar = (req: { url: () => string }) => pedidas.push(req.url());
    page.on("request", apuntar);
    const seccion = await abrirPortada(page);
    const figura = seccion.locator("figure.rh__win");
    if ((await figura.count()) === 0) {
      page.off("request", apuntar);
      test.info().annotations.push({ type: "aviso", description: `a ${width}: el estelar no tiene ganador, sin figura` });
      continue;
    }
    await expect(figura, `a ${width}: la figura se ve`).toBeHidden();
    // The box is still there, whole: the phone gets the same count.
    await seccion.locator("aside.acierto").scrollIntoViewIfNeeded();
    await asentar(page, width);
    const urls = await figura.locator("img").evaluateAll((imgs) =>
      imgs.flatMap((img) => {
        const el = img as HTMLImageElement;
        const set = (el.getAttribute("srcset") ?? "")
          .split(",")
          .map((s) => s.trim().split(/\s+/)[0])
          .filter(Boolean)
          .map((u) => new URL(u, location.href).href);
        return [el.src, ...set].filter(Boolean);
      }),
    );
    page.off("request", apuntar);
    expect(urls.length, `a ${width}: la figura no lleva foto`).toBeGreaterThan(0);
    expect(pedidas.filter((u) => urls.includes(u)), `a ${width}: se pidió la foto del ganador`).toEqual([]);
  }
});

// A6 review (P2): the unit test of `sections` (proximo-evento.sql.test.ts) is a
// mock; THIS one runs against the real database (the megatest's e2e gate is
// its only gate with DATABASE_URL). The home and /eventos/[id] read the card by
// two different paths (getLastEventResults filters the cancelled bouts in SQL,
// getEventDetail brings them and splits them itself): with a real event, odd
// segments or card_segment NULL included, both must count the same night.
test("portada-res: con la base real, la portada cuenta la velada igual que su ficha", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "son datos, no geometría: basta un proyecto");
  const seccion = await abrirPortada(page);
  const meta = (await seccion.locator(".rotulo__m").first().textContent()) ?? "";
  const peleas = /(\d+) peleas?\b/.exec(meta);
  expect(peleas, `el meta de la portada no dice «N peleas»: «${meta}»`).not.toBeNull();
  const total = Number(peleas![1]);
  const recuadro = seccion.locator("aside.acierto .acierto__n");
  const cuentaPortada = (await recuadro.count()) > 0 ? (await recuadro.textContent())?.trim() : null;

  const href = await seccion.getByRole("link", { name: /Ver el evento completo/ }).getAttribute("href");
  expect(href).toMatch(/^\/eventos\/\d+$/);
  await page.goto(href!);
  await expect(page.locator('[data-testid="card-row"]:visible').first()).toBeVisible();

  // Every non-cancelled bout is a row of the event page, and the page's own
  // meta says the same number. Rows of «Peleas canceladas» (.ev-cancel, only
  // while the event is still 'upcoming', minutes after its main event) are out.
  const filas = await page
    .locator("li[data-card-row]")
    .evaluateAll((lis) => lis.filter((li) => !li.closest(".ev-cancel")).length);
  expect(filas, `${href}: la portada dice ${total} peleas y la ficha pinta ${filas} filas`).toBe(total);
  await expect(page.locator(".dh .rotulo__m").first()).toContainText(`${total} pelea`);
  // And the box: the same X/N on both pages (decision 9: the whole card). The
  // event page hides it while the event is upcoming or live: nothing to compare.
  const recuadroFicha = page.locator("aside.acierto .acierto__n");
  if (cuentaPortada && (await recuadroFicha.count()) === 0) {
    test.info().annotations.push({ type: "aviso", description: `${href} aún no enseña la caja (evento recién acabado)` });
  } else if (cuentaPortada) {
    await expect(recuadroFicha.first()).toHaveText(cuentaPortada);
  } else {
    await expect(page.locator("aside.acierto")).toHaveCount(0);
  }
});
