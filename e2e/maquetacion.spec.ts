import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Geometría del hero de la portada, de UFC TV y de la foto de la ficha ────
//
// Los cambios de maquetación del 29-sep-2026, aprobados por el dueño con
// vistas previas:
//   · Portada, móvil (<768): el titular primero y el short a su derecha.
//     Antes el vídeo iba encima y llenaba la primera pantalla. Desde los
//     shorts de la UFC (variante A de la maqueta): 200 px, el mínimo de
//     YouTube, pegado al borde derecho.
//   · Portada, tablet (768-1023): dos columnas, como el escritorio.
//   · Portada, escritorio (≥1024): SIN CAMBIOS. Se prueba para que siga así.
//   · Ficha, tablet: la foto de cuerpo entero con tope de 400 px. A todo el
//     ancho (691 px a 820) la foto vertical de ufc.com se ampliaba hasta
//     enseñar solo la cabeza.
//   · Portada, UFC TV: más grande en escritorio, sin salirse de la pantalla,
//     y en móvil con el alto mínimo que pide YouTube. Ver su sección, abajo.
//
// Nada de esto lo caza el desbordamiento de routes.spec: un vídeo encima del
// titular o una foto a todo el ancho no desbordan nada. Aquí se mide la
// GEOMETRÍA: dónde cae cada caja y cuánto mide.
//
// Corre en UN proyecto: cada test fija su viewport y el tema no cambia ninguna
// medida. Y sin red de fuera: UFC TV sale enlatado y su iframe carga el
// YouTube falso de helpers.ts; las imágenes de terceros se sirven con un PNG de relleno y el resto se corta.
// 🪤 La foto de la ficha se RELLENA, no se corta: si no carga, el componente
// cae al headshot y la caja que se mide deja de existir.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

// PNG transparente de 1×1. La caja de la foto la fija el CSS, no la imagen.
const PNG_RELLENO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

// Ficha que ya usa el resto de la suite. Tiene foto athlete_bio_full_body de
// ufc.com (460×700), la que se ampliaba en tablet (comprobado el 29-sep-2026).
const FICHA = "/fighters/6493";

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija su viewport y el tema no cambia la geometría: basta un proyecto",
  );

  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return peticion.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: PNG_RELLENO })
      : route.abort();
  });
  // La franja «En directo» depende del calendario real y empujaría el hero
  // hacia abajo. Registrada DESPUÉS, esta ruta gana a la de arriba.
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  // The players the turn manager mounts get the fake YouTube (e2e/helpers.ts).
  // Registered after the catch-all above, so it wins for youtube-nocookie.
  await fakeYouTubeEmbeds(page);
});

type Caja = { left: number; right: number; top: number; bottom: number; width: number; height: number };

// s22, tanda 5 (29-nov), «Cabecera C» (final/v2/portada.html §1). ANTES se medía
// el hero de dos columnas con el short de YouTube (200 px pegado al borde a 390,
// ~280 en tablet, 330 en escritorio, la rejilla 1.05/0.95 de d3f8fd1). AHORA el
// hero es el cara a cara del próximo estelar: desde 901 px tres columnas, las
// dos esquinas a toda altura a los lados y, en medio, el titular arriba y el
// panel «Próxima velada» debajo; hasta 900, el titular, las dos esquinas una al
// lado de la otra (cortadas a la cintura) y el panel debajo. Los shorts se
// fueron a la cinta. Se mide la geometría de eso.
type HeroMedido = {
  anchoUtil: number;
  alto: number;
  h1: Caja;
  palabra: string;
  lineas: number;
  filasPorLinea: number[];
  centros: number[];
  inteligencia: Caja;
  rojo: Caja;
  azul: Caja;
  panel: Caja;
  seccion: Caja;
};

async function medirHero(page: Page, width: number, height: number): Promise<HeroMedido | null> {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  // The REAL page's h1: in production the root loading.tsx shows first (it
  // paints the same headline, as a <p> since 1-dic) and the page swaps in.
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toBeVisible();
  // v-3: ONE h1, and a screen reader hears the whole sentence (no line hidden or glued).
  await expect(
    page.getByRole("heading", { level: 1, name: "Estadísticas y predicciones de cada combate de la UFC", exact: true }),
  ).toHaveCount(1);
  if ((await page.locator('[data-face-off="home-hero"]').count()) === 0) return null;
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity),
  );
  await page.evaluate(() => document.fonts.ready);

  return h1.evaluate((titular) => {
    const caja = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height });
    const seccion = titular.closest("section") as HTMLElement;
    const linea = titular.querySelector(".ln") as HTMLElement;
    // v-3 (9-dic): three lines now; the TEXT of every one must fit (a block box
    // always fits: measure the glyphs with a Range, line by line).
    const lineas = [...titular.querySelectorAll<HTMLElement>(".ln")];
    const textos = lineas.map((l) => {
      const r = document.createRange();
      r.selectNodeContents(l);
      return r.getBoundingClientRect();
    });
    // Each .ln is ONE visual line (its text fragments share a top).
    const filasPorLinea = lineas.map((l) => {
      const r = document.createRange();
      r.selectNodeContents(l);
      return new Set([...r.getClientRects()].filter((c) => c.width > 0).map((c) => Math.round(c.top))).size;
    });
    const rango = {
      getBoundingClientRect: () =>
        DOMRect.fromRect({
          x: Math.min(...textos.map((t) => t.left)),
          y: Math.min(...textos.map((t) => t.top)),
          width: Math.max(...textos.map((t) => t.right)) - Math.min(...textos.map((t) => t.left)),
          height: Math.max(...textos.map((t) => t.bottom)) - Math.min(...textos.map((t) => t.top)),
        }),
    };
    const foto = (esquina: string) =>
      seccion.querySelector(`[data-face-off-corner="${esquina}"] .cara__ph`) as HTMLElement;
    return {
      anchoUtil: document.documentElement.clientWidth,
      alto: window.innerHeight,
      h1: caja(titular.getBoundingClientRect()),
      palabra: (linea.textContent ?? "").trim().toUpperCase(),
      lineas: textos.length,
      filasPorLinea,
      centros: textos.map((t) => (t.left + t.right) / 2),
      inteligencia: caja(rango.getBoundingClientRect()),
      rojo: caja(foto("red").getBoundingClientRect()),
      azul: caja(foto("blue").getBoundingClientRect()),
      panel: caja((seccion.querySelector(".cara__mid .panel") as HTMLElement).getBoundingClientRect()),
      seccion: caja(seccion.getBoundingClientRect()),
    };
  });
}

function sinCaraACara(m: HeroMedido | null): m is null {
  if (m == null) {
    test.info().annotations.push({ type: "sin cara a cara", description: "la base no trae estelar con las dos esquinas" });
    return true;
  }
  return false;
}

for (const [width, height] of [
  [360, 800],
  [390, 844],
  [768, 1024],
  [820, 1180],
] as const) {
  test(`portada ${width}×${height}: el titular entero arriba, las dos esquinas una al lado de la otra y el panel debajo`, async ({
    page,
  }) => {
    const m = await medirHero(page, width, height);
    if (sinCaraACara(m)) return;
    expect(m.palabra, "el titular ha cambiado: revisa qué palabra medir").toBe("ESTADÍSTICAS");
    expect(m.lineas, "el titular son tres líneas (.ln)").toBe(3);
    expect(m.filasPorLinea, "una línea del titular se parte en dos").toEqual([1, 1, 1]);
    expect(m.inteligencia.left, "una línea del titular se sale por la izquierda").toBeGreaterThanOrEqual(0);
    expect(m.inteligencia.right, "una línea del titular se sale de la pantalla").toBeLessThanOrEqual(m.anchoUtil);
    expect(m.h1.bottom, "el titular queda por debajo del pliegue").toBeLessThanOrEqual(m.alto);
    // The two corners side by side, their photo boxes level (CLS 0, same height).
    expect(m.rojo.right, "la roja no está a la izquierda de la azul").toBeLessThanOrEqual(m.azul.left + 0.5);
    expect(Math.abs(m.rojo.top - m.azul.top), "las dos fotos no empiezan a la misma altura").toBeLessThanOrEqual(1);
    expect(Math.abs(m.rojo.height - m.azul.height), "las dos cajas de foto no miden igual").toBeLessThanOrEqual(1);
    expect(m.rojo.top, "las esquinas no van debajo del titular").toBeGreaterThanOrEqual(m.h1.bottom);
    expect(m.panel.top, "el panel no va debajo de las esquinas").toBeGreaterThanOrEqual(m.rojo.bottom - 0.5);
    await expectNoHorizontalOverflow(page, `portada a ${width}×${height}`);
  });
}

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
] as const) {
  test(`portada ${width}×${height}: tres columnas, las esquinas a toda altura a los lados y el titular y el panel en medio`, async ({
    page,
  }) => {
    const m = await medirHero(page, width, height);
    if (sinCaraACara(m)) return;
    expect(m.palabra).toBe("ESTADÍSTICAS");
    expect(m.lineas, "el titular son tres líneas (.ln)").toBe(3);
    expect(m.filasPorLinea, "una línea del titular se parte en dos").toEqual([1, 1, 1]);
    // The headline centred in the page, between the two corners' columns: every line.
    for (const centro of m.centros) {
      expect(Math.abs(centro - m.anchoUtil / 2), "una línea del titular no va centrada").toBeLessThanOrEqual(3);
    }
    expect(m.rojo.right, "la esquina roja no queda a la izquierda del panel").toBeLessThanOrEqual(m.panel.left + 0.5);
    expect(m.azul.left, "la esquina azul no queda a la derecha del panel").toBeGreaterThanOrEqual(m.panel.right - 0.5);
    expect(m.panel.top, "el panel no va debajo del titular").toBeGreaterThan(m.h1.bottom);
    // The corners run the stage: their photo boxes reach above the panel, level.
    expect(m.rojo.top, "la foto roja no sube hasta la altura del titular").toBeLessThan(m.panel.top);
    expect(Math.abs(m.rojo.top - m.azul.top), "las dos fotos no empiezan a la misma altura").toBeLessThanOrEqual(1);
    expect(m.rojo.height, "foto del escritorio demasiado baja").toBeGreaterThanOrEqual(540);
    await expectNoHorizontalOverflow(page, `portada a ${width}×${height}`);
  });
}

// s22, tanda 5 (revisión del 29-nov): la maqueta v2 pone los dos nombres y la
// cuenta atrás DENTRO de la primera pantalla. Medido antes del arreglo: la placa
// del nombre acababa en y=918 a 1440×900 y en y=909 a 1366×768, y la cuenta
// atrás quedaba cortada a 1366×768 (746-800): el --stage suponía 106 px de
// cabecera y la real mide 158, y la columna del centro estiraba la rejilla.
for (const [width, height] of [
  [1440, 900],
  [1366, 768],
] as const) {
  test(`portada ${width}×${height}: los nombres de las dos esquinas y la cuenta atrás caben en la primera pantalla`, async ({
    page,
  }) => {
    const m = await medirHero(page, width, height);
    if (sinCaraACara(m)) return;
    const cajas = await page.evaluate(() => {
      const caja = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY };
      };
      const careo = document.querySelector('[data-face-off="home-hero"]') as HTMLElement;
      return {
        nombres: [...careo.querySelectorAll(".l3__name")].map(caja),
        reloj: caja(careo.querySelector('[role="timer"]')),
      };
    });
    expect(cajas.nombres, "no hay dos nombres en el cara a cara").toHaveLength(2);
    for (const nombre of cajas.nombres) {
      expect(nombre!.bottom, "el nombre de una esquina cae fuera de la primera pantalla").toBeLessThanOrEqual(height);
    }
    if (cajas.reloj) {
      expect(cajas.reloj.bottom, "la cuenta atrás queda cortada por el pliegue").toBeLessThanOrEqual(height);
    }
  });
}

type FotoMedida = { marco: Caja & { height: number }; columna: Caja; escenario: Caja & { height: number } };

/**
 * Carga la ficha a ese tamaño y mide la caja de la foto (.fh__frame), la de su
 * columna (.fh__photo) y la de la presentación entera (.fh).
 *
 * s22 (tanda 4, «ficha-orden», final/ficha.html): la foto va A TODA ALTURA en
 * la presentación. ANTES esta prueba medía el hero viejo (alturas fijas de 420 /
 * 480 / 540 px y la foto llenando su columna); AHORA mide el escenario: en
 * escritorio la caja de la foto es el alto de la presentación menos 8 px, y en
 * móvil y tablet min(118vw, 500 px) con el tope de 400 px de ancho que se puso
 * el 29-sep-2026 (sin él, la foto de ufc.com a todo el ancho de una tablet solo
 * enseñaba la cabeza).
 */
async function medirFotoFicha(
  page: Page,
  width: number,
  height: number,
): Promise<FotoMedida | null> {
  await page.setViewportSize({ width, height });
  await page.goto(FICHA);

  const foto = page.getByRole("img", { name: /^Foto de cuerpo entero de / });
  // Sin foto en la BD el componente pinta el headshot y no hay caja que medir.
  const hayFoto = await foto
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!hayFoto) return null;

  return foto.evaluate((img) => {
    const caja = (r: DOMRect) => ({
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });
    const marco = img.closest(".fh__frame") as HTMLElement;
    return {
      marco: caja(marco.getBoundingClientRect()),
      columna: caja((marco.closest(".fh__photo") as HTMLElement).getBoundingClientRect()),
      escenario: caja((marco.closest(".fh__in") as HTMLElement).getBoundingClientRect()),
    };
  });
}

test("ficha: la foto va a toda altura en escritorio y en tablet no pasa de 400 px de ancho", async ({
  page,
}) => {
  const tablet = await medirFotoFicha(page, 820, 1180);
  test.skip(
    tablet === null,
    `${FICHA} ya no tiene foto de cuerpo entero en la BD: elige otra ficha con foto de ufc.com`,
  );
  const { marco, columna } = tablet as FotoMedida;
  expect(marco.width, "la foto vuelve a ir a todo el ancho en tablet").toBeLessThanOrEqual(400.5);
  expect(marco.width, "la caja de la foto se ha encogido").toBeGreaterThanOrEqual(300);
  expect(marco.height, "en tablet la caja mide min(118vw, 500 px)").toBeCloseTo(500, 0);
  expect(
    Math.abs((marco.left + marco.right) / 2 - (columna.left + columna.right) / 2),
    "la foto no está centrada en su columna",
  ).toBeLessThanOrEqual(1);
  await expectNoHorizontalOverflow(page, `${FICHA} a 820×1180`);

  // Móvil: la caja llena el ancho y mide min(118vw, 500 px) de alto.
  const movil = (await medirFotoFicha(page, 390, 844)) as FotoMedida;
  expect(movil, "390: la foto ha desaparecido").not.toBeNull();
  expect(Math.abs(movil.marco.width - movil.columna.width), "390: la foto no llena su columna").toBeLessThanOrEqual(1);
  expect(movil.marco.height, "390: alto de la caja").toBeCloseTo(Math.min(390 * 1.18, 500), 0);
  await expectNoHorizontalOverflow(page, `${FICHA} a 390×844`);

  // Escritorio: a toda altura, pegada abajo, y dentro de su columna de 470 px.
  for (const [width, height] of [
    [1280, 800],
    [1440, 900],
  ] as const) {
    const medida = (await medirFotoFicha(page, width, height)) as FotoMedida;
    expect(medida, `${width}: la foto ha desaparecido`).not.toBeNull();
    const { marco: m, columna: c, escenario: e } = medida;
    expect(m.height, `${width}: la foto no va a toda altura`).toBeGreaterThanOrEqual(e.height - 8.5);
    expect(Math.abs(m.bottom - e.bottom), `${width}: la foto no apoya en el suelo`).toBeLessThanOrEqual(1);
    expect(m.width, `${width}: la columna de la foto pasa de 470 px`).toBeLessThanOrEqual(470.5);
    expect(m.left, `${width}: la foto se sale de su columna`).toBeGreaterThanOrEqual(c.left - 0.5);
    expect(m.right, `${width}: la foto se sale de su columna`).toBeLessThanOrEqual(c.right + 0.5);
    await expectNoHorizontalOverflow(page, `${FICHA} a ${width}×${height}`);
  }
});

// ── UFC TV: la tele de «Vídeos», al lado del canal oficial ─────────────────
//
// portada-vids (1-dic-2026, final/v2/portada.html §6, decisión 11 del dueño):
// UFC TV va en una rejilla de dos teles, 1.6fr / 1fr, con la tarjeta «Canal
// oficial de la UFC» a su derecha (~715 px a 1280 en vez de los 1024 de la
// columna de t2-5-2, 29-sep). Lo que se mide aquí:
//   · En escritorio, la tele y la tarjeta van lado a lado, en la misma fila,
//     y la tele mide lo que le toca de la rejilla (1,6 de 2,6 partes).
//   · El vídeo llena la tele de lado a lado y es 16:9; el rótulo (h-7, 2-dic)
//     va DEBAJO del vídeo, no sobre él (las normas de YouTube).
//   · En una ventana de escritorio normal la tele entera (vídeo y rótulo) cabe
//     bajo la cabecera fija.
//   · En el móvil, una columna: la tarjeta del canal debajo, «Ver el canal» con
//     44 px de toque, y un visor de al menos 200 px de alto (norma de YouTube).
//
// El webServer arranca con UFC_TV_FIXTURE=loop, así que es el bucle enlatado,
// sin red. And since the turn manager the iframe only exists while UFC TV holds
// the turn, so each test brings it to the middle of the screen first and waits
// for it to mount on its own; then it measures the player's box (TurnSlot,
// with the border) and the iframe inside it (the viewer YouTube measures). El
// directo del EVENTO va arriba, bajo el hero, con su propia columna: su ancho
// lo vigila src/lib/live-embed-callsites.test.ts.

type CajaTv = { left: number; top: number; bottom: number; width: number; height: number };

type UfcTvMedido = {
  ventana: number;
  // La cabecera es sticky: al bajar, es lo que tapa la parte de arriba.
  cabecera: number;
  // La tele entera (section.tv--live) y la rejilla que la contiene.
  tele: CajaTv;
  rejilla: { width: number; gap: number };
  canal: CajaTv;
  // The broadcast band under the player (h-7).
  rotulo: CajaTv;
  // El enlace «Ver el canal» (su zona de toque).
  verCanal: { height: number };
  // The player's box (TurnSlot), border included.
  marco: CajaTv;
  // Lo de DENTRO del borde: el iframe, el reproductor que mide YouTube.
  visor: { width: number; height: number };
};

/** Carga la portada a ese tamaño y mide «Vídeos»: la tele de UFC TV y la tarjeta del canal. */
async function medirUfcTv(page: Page, width: number, height: number): Promise<UfcTvMedido> {
  // An external server started with UFC_TV_FIXTURE=loop can be declared by
  // exporting the same variable to Playwright (as the shorts' e2e runs do on
  // port 3200); the data-ufc-tv="loop" check below still catches a lie.
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) && process.env.UFC_TV_FIXTURE !== "loop",
    "con PLAYWRIGHT_BASE_URL no hay UFC_TV_FIXTURE: el contenido depende del día",
  );
  await page.setViewportSize({ width, height });
  await page.goto("/");

  // 🪤 El hueco llega por streaming (va en <Suspense>): se espera al bloque, no
  // al `load`. Y se sale como en e2e/ufc-tv.spec.ts cuando la portada no pinta
  // UFC TV por el estado de la base, que es decisión del dueño y no un fallo.
  const bloque = page.locator("section[data-ufc-tv]");
  const huecoEvento = page.getByRole("heading", { name: "Retransmisión oficial" });
  const callado = page.locator("[data-live-slot]");
  await expect(bloque.or(huecoEvento).or(callado).first()).toBeAttached();

  const motivo = (await callado.count()) > 0 ? await callado.getAttribute("data-live-slot") : null;
  test.skip(
    motivo !== null,
    `el hueco se calla a propósito (${motivo}): lo manda events.live_video_id, no UFC TV`,
  );
  test.skip(
    (await huecoEvento.count()) > 0,
    "el próximo evento tiene live_video_id a mano: la portada enseña ese directo, no UFC TV",
  );

  // 🪤 ESTAR EN EL DOM NO ES TENER CAJA. React mete lo que llega por streaming
  // en un <div hidden> y solo después lo mueve a su sitio: medido nada más
  // aparecer, la columna medía 0 (visto el 29-sep-2026).
  await expect(bloque).toBeVisible();
  // Un servidor ya vivo en el puerto E2E_PORT (reuseExistingServer, a mano) sin UFC_TV_FIXTURE
  // mediría lo de YouTube de verdad: que falle con su motivo, no con una medida rara.
  await expect(bloque, "¿reuseExistingServer reutilizó un server sin UFC_TV_FIXTURE?").toHaveAttribute(
    "data-ufc-tv",
    "loop",
  );
  // The iframe mounts only with the turn: more than half in view below the
  // sticky header for 400 ms.
  const turno = bloque.locator("[data-turn]");
  await turno.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(turno).toHaveAttribute("data-turn-state", "playing-auto");
  await expect(turno.locator("iframe")).toHaveCount(1);
  // Los rótulos cambian de alto con la fuente (font-display: swap).
  await page.evaluate(() => document.fonts.ready);
  // What the sticky header covers once you scroll down to the block: its
  // bottom edge on screen. Since the remodel (s22, 28-nov) its strip scrolls
  // away and only the bar sticks, so this is less than its full height.
  const cabecera = await page
    .getByRole("banner")
    .evaluate((el) => Math.max(0, el.getBoundingClientRect().bottom));

  const medida = await bloque.evaluate((tele) => {
    const caja = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const rejilla = tele.parentElement as HTMLElement;
    const canal = rejilla.querySelector(".tv--canal") as HTMLElement;
    const turno = tele.querySelector("[data-turn]") as HTMLElement;
    const iframe = turno.querySelector("iframe") as HTMLIFrameElement;
    return {
      ventana: window.innerHeight,
      tele: caja(tele),
      rejilla: { width: rejilla.getBoundingClientRect().width, gap: parseFloat(getComputedStyle(rejilla).columnGap) || 0 },
      canal: caja(canal),
      rotulo: caja(tele.querySelector(".bcast") as HTMLElement),
      verCanal: { height: (canal.querySelector(".tv__go") as HTMLElement).getBoundingClientRect().height },
      marco: caja(turno),
      visor: { width: iframe.clientWidth, height: iframe.clientHeight },
    };
  });
  return { cabecera, ...medida };
}

/** El vídeo llena su tele de lado a lado y es 16:9 (en escritorio no manda el mínimo). */
function expectVideo169(m: UfcTvMedido, contexto: string) {
  expect(
    Math.abs(m.marco.width - m.tele.width),
    `${contexto}: el vídeo (${m.marco.width}) no llena su tele (${m.tele.width})`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(m.marco.height - (m.marco.width * 9) / 16),
    `${contexto}: el vídeo no es 16:9 (${m.marco.width}×${m.marco.height})`,
  ).toBeLessThanOrEqual(1);
  // The band is a strip under the player, never laid over it.
  expect(m.rotulo.top, `${contexto}: el rótulo tapa el vídeo`).toBeGreaterThanOrEqual(m.marco.bottom - 0.5);
}

for (const [width, height] of [
  [1280, 800],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`portada ${width}×${height}: UFC TV y el canal lado a lado (1.6fr/1fr), la tele 16:9 y entera bajo la cabecera`, async ({
    page,
  }) => {
    const m = await medirUfcTv(page, width, height);
    const contexto = `UFC TV a ${width}×${height}`;

    // Same row, the TV on the left.
    expect(m.tele.left, `${contexto}: la tele no va a la izquierda del canal`).toBeLessThan(m.canal.left);
    expect(Math.abs(m.tele.top - m.canal.top), `${contexto}: la tele y el canal no van en la misma fila`).toBeLessThanOrEqual(1);
    // 1.6 of the 2.6 parts of the grid (after the gap).
    const esperado = ((m.rejilla.width - m.rejilla.gap) * 1.6) / 2.6;
    expect(
      Math.abs(m.tele.width - esperado),
      `${contexto}: la tele mide ${m.tele.width} y no ${esperado.toFixed(1)}`,
    ).toBeLessThanOrEqual(1);
    expectVideo169(m, contexto);
    // The channel's card fills its cell's height (the row's).
    expect(Math.abs(m.canal.height - m.tele.height), `${contexto}: la tarjeta del canal no llega abajo`).toBeLessThanOrEqual(1);
    // Scrolled down to it, the sticky header covers its height: the TV
    // (plate and video) must fit in what is left of the window.
    expect(
      m.cabecera + m.tele.height,
      `${contexto}: cabecera (${m.cabecera}) + tele (${m.tele.height}) no caben en ${m.ventana} px`,
    ).toBeLessThanOrEqual(m.ventana);
    await expectNoHorizontalOverflow(page, `portada a ${width}×${height}`);
  });
}

for (const [width, height] of [
  [360, 800],
  [390, 844],
] as const) {
  test(`portada ${width}×${height}: una columna, el canal debajo con 44 px de toque, y el visor de UFC TV de al menos 200 px de alto`, async ({
    page,
  }) => {
    // En 16:9 medía 183 px a 360 y 199 a 390, por debajo de los 200×200 que
    // pide YouTube para un reproductor incrustado.
    const m = await medirUfcTv(page, width, height);
    expect(m.visor.height, `alto del visor de UFC TV, dentro del borde, a ${width}`).toBeGreaterThanOrEqual(
      200,
    );
    expect(m.visor.width, `ancho del visor de UFC TV a ${width}`).toBeGreaterThanOrEqual(200);
    // El mínimo le da alto, no ancho: sigue llenando su tele.
    expect(
      Math.abs(m.marco.width - m.tele.width),
      `a ${width}, el vídeo (${m.marco.width}) no llena su tele (${m.tele.width})`,
    ).toBeLessThanOrEqual(0.5);
    expect(Math.abs(m.tele.width - m.rejilla.width), `a ${width}, la tele no ocupa el carril`).toBeLessThanOrEqual(0.5);
    expect(m.canal.top, `a ${width}, la tarjeta del canal no va debajo de la tele`).toBeGreaterThanOrEqual(m.tele.bottom);
    expect(m.canal.height, `a ${width}, la tarjeta del canal mide menos de 220 px`).toBeGreaterThanOrEqual(219.5);
    expect(m.verCanal.height, `a ${width}, «Ver el canal» no llega a 44 px de toque`).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page, `portada a ${width}×${height}`);
  });
}

// ── /tendencias (s22, tanda 4, final/tendencias.html) ──────────────────────
// Before, the Canales tab opened every channel at once (19.000 px of
// thumbnails on a phone). Now ONE shelf: beside the index from 900 px, and on
// a phone right under the channel it belongs to. «Todo» opens with the lead
// story and the three at its side; on a phone they stack. Nothing of this
// overflows, but a shelf at the bottom of twelve channels would not either.
for (const width of [1440, 1024]) {
  test(`tendencias ${width}: el estante del canal va al lado del índice, arriba`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/tendencias?tipo=canales");
    const canal = page.locator("a[data-channel]").first();
    const hay = await canal.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    test.skip(!hay, "YouTube no ha devuelto canales");
    const indice = await page.locator(".chans--a").boundingBox();
    const estante = await page.locator("[data-channel-shelf]").boundingBox();
    expect(indice && estante).toBeTruthy();
    expect(estante!.x, "el estante no va a la derecha del índice").toBeGreaterThan(indice!.x + indice!.width);
    expect(Math.abs(estante!.y - indice!.y), "el estante no arranca a la altura del índice").toBeLessThanOrEqual(2);
    await expectNoHorizontalOverflow(page, `/tendencias?tipo=canales a ${width}`);
  });
}

test("tendencias 390: el estante se abre justo debajo de su canal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tendencias?tipo=canales");
  const canales = page.locator("a[data-channel]");
  const hay = await canales.first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
  test.skip(!hay || (await canales.count()) < 3, "YouTube no ha devuelto canales suficientes");
  const tercero = canales.nth(2);
  const slug = await tercero.getAttribute("data-channel");
  await page.goto(`/tendencias?tipo=canales&canal=${slug}`);
  // In production the page streams in behind its loading.tsx: the shelf is
  // there but hidden until it is revealed (seen against production on 1-dic).
  await expect(page.locator("[data-channel-shelf]")).toBeVisible({ timeout: 20_000 });
  const elegido = await page.locator(`a[data-channel="${slug}"]`).boundingBox();
  const estante = await page.locator("[data-channel-shelf]").boundingBox();
  const siguiente = await page.locator("a[data-channel]").nth(3).boundingBox();
  expect(Math.abs(estante!.y - (elegido!.y + elegido!.height)), "el estante no va pegado bajo su canal").toBeLessThanOrEqual(2);
  if (siguiente) expect(siguiente.y, "el canal siguiente no va después del estante").toBeGreaterThanOrEqual(estante!.y + estante!.height - 1);
  expect(estante!.width, "el estante no ocupa la columna").toBeGreaterThan(390 - 2 * 16 - 2);
  await expectNoHorizontalOverflow(page, "/tendencias?tipo=canales a 390");
});

for (const [width, height, lado] of [
  [1440, 900, true],
  [390, 844, false],
] as const) {
  test(`tendencias ${width}: la noticia principal y las tres de al lado ${lado ? "en dos columnas" : "una debajo de otra"}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/tendencias");
    const lead = page.locator("[data-lead]");
    const hay = await lead.waitFor({ state: "visible", timeout: 10_000 }).then(() => true).catch(() => false);
    test.skip(!hay, "el feed de hoy no abre con una noticia");
    const rLead = (await lead.boundingBox())!;
    const historias = page.locator("[data-story]");
    await expect(historias).toHaveCount(3);
    const rPrimera = (await historias.first().boundingBox())!;
    if (lado) {
      expect(rPrimera.x, "las de al lado no van a la derecha").toBeGreaterThan(rLead.x + rLead.width);
      expect(Math.abs(rPrimera.y - rLead.y), "las de al lado no arrancan arriba").toBeLessThanOrEqual(2);
    } else {
      expect(rPrimera.y, "en el móvil la primera de al lado no va debajo").toBeGreaterThan(rLead.y + rLead.height - 1);
      // The lead fills the column (16 px gutters) and fits the first screen.
      expect(rLead.width).toBeCloseTo(390 - 32, 0);
    }
    await expectNoHorizontalOverflow(page, `/tendencias a ${width}`);
  });
}
