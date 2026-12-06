import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Ficha del evento: el careo y el pesaje, en la columna del directo ──────
// Tarea 9 del BACKLOG. Medido en producción el 15-oct (3c4be45): a 1024, 1280 y
// 1920 el careo y el vídeo del pesaje empezaban 96 px a la izquierda del
// directo y del póster. En móvil y tablet no había descuadre y no debe haberlo.
// 🪤 EL DIRECTO NO SE PUEDE PROVOCAR AQUÍ (depende de la ventana real de la
// velada): se mide contra el PÓSTER, que vive en su misma columna
// (lib/live-player-column.ts: «alineado con su póster»).
// /eventos/1098 tiene careo y pesaje con vídeo y título, 24 pesos y póster
// (base, 15-oct). Si pierde alguno, el test se pone ROJO, no se salta.
//
// ── Y la línea del récord de la cartelera, sin partirse en el móvil ──────
// Visto en producción el 15-oct a 390 px en la 1098: «28-7-0 -» / «118 GANA»,
// «15-» / «6-1». Un «-118» partido se lee como «+118». Cada pieza de la línea
// (récord, cuota, GANA) puede bajar entera a la siguiente línea, pero nunca
// partirse por dentro ni salirse de la columna de su esquina.
//
// ── Y lo plegado no se mide ──────
// 🪤 Chromium (149) da caja de verdad a lo que hay dentro de un <details>
// cerrado (content-visibility: hidden), y la medida lo contaba: el 15-oct el
// «9-3-0» de Horth, plegado en la 1089, salió «fuera» en una medida a mano.
// Lo que no se ve no puede dar un rojo (ni invitar a relajar la tolerancia).
// 🪤 NO SE MIDE SOBRE UNA CANCELADA REAL: solo se pintan en eventos futuros
// (BE7), así que cualquier evento elegido dejaría de plegarla el día después
// de celebrarse. Se pliega una COPIA de una fila de la 1098 en un <details>
// sintético, con su récord sacado de la esquina: cerrado no cuenta; abierto,
// la medida tiene que cazarlo.

const EVENTO = "/eventos/1098";
const ESCRITORIO = [1024, 1280, 1920];
const SIN_CAMBIO = [390, 768];
const MOVILES = [360, 375, 390];
const TOLERANCIA_PX = 1;

const PNG_RELLENO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

// El service worker de la PWA sirve el CSS viejo: mediría la maquetación de antes.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "cada test fija su viewport y el tema no cambia la geometría: basta un proyecto",
  );
  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return peticion.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: PNG_RELLENO })
      : route.abort();
  });
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  await fakeYouTubeEmbeds(page);
});

type Caja = { left: number; right: number };
type Medida = { contenido: Caja; bloques: Record<string, Caja> };

async function abrir(page: Page): Promise<void> {
  await page.goto(EVENTO);
  for (const rotulo of ["Careo oficial", "Pesaje oficial"]) {
    await expect(
      page.getByRole("heading", { level: 2, name: rotulo, exact: true }),
      `${EVENTO} ya no pinta «${rotulo}»: elige otro evento con careo, pesaje y póster`,
    ).toBeVisible();
  }
  await expect(page.getByRole("img", { name: /^Póster de / })).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

async function asentar(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
}

async function medir(page: Page, width: number): Promise<Medida> {
  await asentar(page, width);
  return page.evaluate(() => {
    const caja = (el: Element | null | undefined, que: string) => {
      if (!el) throw new Error(`no encuentro ${que}`);
      const r = el.getBoundingClientRect();
      if (r.width === 0) throw new Error(`${que} sin caja`); // sin caja = verde falso
      return { left: r.left, right: r.right };
    };
    const seccion = (rotulo: string) => {
      const h2 = [...document.querySelectorAll("h2")].find((h) => h.textContent?.trim() === rotulo);
      return { h2, sec: h2?.closest("section") };
    };
    const careo = seccion("Careo oficial");
    const pesaje = seccion("Pesaje oficial");
    const cont = careo.sec?.parentElement as HTMLElement; // el max-w-5xl de la página
    const estilo = getComputedStyle(cont);
    const c = cont.getBoundingClientRect();
    const video = (sec?: Element | null) =>
      sec?.querySelector('button[data-facade-play], iframe');
    return {
      contenido: {
        left: c.left + parseFloat(estilo.paddingLeft),
        right: c.right - parseFloat(estilo.paddingRight),
      },
      bloques: {
        "el rótulo del careo": caja(careo.h2, "el rótulo del careo"),
        "el vídeo del careo": caja(video(careo.sec), "el vídeo del careo"),
        "el rótulo del pesaje": caja(pesaje.h2, "el rótulo del pesaje"),
        "el vídeo del pesaje": caja(video(pesaje.sec), "el vídeo del pesaje"),
        // El marco con borde, no la <table> (que va 1 px por dentro).
        "la tabla del pesaje": caja(pesaje.sec?.querySelector("table")?.parentElement, "la tabla del pesaje"),
      },
    };
  });
}

// s22, tanda 4, «evento» (29-nov): ANTES la columna se medía contra el póster,
// que iba grande y centrado encima del título con el mismo ancho (768 px).
// AHORA el póster va pequeño en la cabecera (junto a los botones o bajo la caja
// de las casas, final/v2) y ya no sirve de regla: careo y pesaje se miden
// contra la columna en sí, 768 px y centrada en el contenido de la página.
const COLUMNA_PX = 768;

test(`${EVENTO} en escritorio: careo y pesaje en la columna del directo (768 px, centrada)`, async ({ page }) => {
  await abrir(page);
  for (const width of ESCRITORIO) {
    const m = await medir(page, width);
    const ancho = m.contenido.right - m.contenido.left;
    // Si la columna no dejara hueco a los lados, el test no probaría nada.
    expect(ancho - COLUMNA_PX, `a ${width}: el contenido ya no deja margen a la columna`).toBeGreaterThan(60);
    const centro = (m.contenido.left + m.contenido.right) / 2;
    for (const [que, c] of Object.entries(m.bloques)) {
      expect.soft(Math.abs(c.right - c.left - COLUMNA_PX), `a ${width}: ${que} mide ${(c.right - c.left).toFixed(1)} px`)
        .toBeLessThanOrEqual(TOLERANCIA_PX);
      expect.soft(Math.abs((c.left + c.right) / 2 - centro), `a ${width}: ${que} no está centrado`)
        .toBeLessThanOrEqual(TOLERANCIA_PX);
    }
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

test(`${EVENTO} en móvil y tablet: careo y pesaje a todo el ancho, como antes`, async ({ page }) => {
  await abrir(page);
  for (const width of SIN_CAMBIO) {
    const m = await medir(page, width);
    for (const [que, c] of Object.entries(m.bloques)) {
      expect.soft(Math.abs(c.left - m.contenido.left), `a ${width}: ${que} ya no empieza en el borde`)
        .toBeLessThanOrEqual(TOLERANCIA_PX);
      expect.soft(Math.abs(c.right - m.contenido.right), `a ${width}: ${que} ya no llega al borde`)
        .toBeLessThanOrEqual(TOLERANCIA_PX);
    }
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

// ── 13.12 (tanda 6b, B4, amendment 4): the weigh-ins with the new design ──────
// The old look was a rounded box around the table (`rounded-lg border bg-card`),
// a grey header row (`tr.bg-muted/40`) and the video in the rounded frame of
// YouTubeFacade. The new one: a .wi table, one row per bout, and the video in
// the monitor look. Counted INSIDE the weigh-in section only (the face-off and
// the press conference keep their frame on purpose). The section is the h2's
// closest <section>, as in medir(): `section:has(h2…)` would also match an
// ancestor section. The table and the ▶ must be there first, so an empty
// section cannot give a green by construction.
// PENDIENTE de enseñar en rojo en la integración (amendment 4): run in series on
// a worktree at d1e18cd (`-g "13.12"`), where the old component should give 2
// `.rounded-lg` (the table's box and the ▶) and 1 `tr.bg-muted/40`; paste the
// red and the green output and only then rewrite this line. Not run yet.
// /en-vivo (META 5) is checked by B12/B13 with the fixed-mode cookie.
test(`${EVENTO}: el pesaje sin la caja redondeada ni la cabecera gris de antes [13.12]`, async ({ page }) => {
  await abrir(page);
  const pesaje = page
    .getByRole("heading", { level: 2, name: "Pesaje oficial", exact: true })
    .locator("xpath=ancestor::section[1]");
  await expect(pesaje).toHaveCount(1);
  await expect(pesaje.locator("table tbody tr").first()).toBeVisible();
  await expect(pesaje.locator('button[data-facade-play]')).toBeVisible();
  await expect(pesaje.locator(".rounded-lg"), "el pesaje sigue con una caja redondeada").toHaveCount(0);
  await expect(pesaje.locator("tr.bg-muted\\/40"), "el pesaje sigue con la cabecera gris").toHaveCount(0);
  // One row per bout: a red side and a blue side, never the old one row per fighter.
  await expect(pesaje.locator("table.wi tbody tr").first().locator("td")).toHaveCount(3);
});

// ── 13.12: on the phone, the division and the plate stay inside their cell ──
// Measured by the review at 360 px (Saira): «SEMIPESADO» (the 1100's main
// event) ran 152-241 px in a 148-212 cell, and «No dio el peso» was 133 px in a
// 124 px cell. /eventos/1098 may have neither, so the test lights a COPY of its
// first row the hard way: «Semipesado» in the middle and the plate on both
// sides. Without the copy, a green could mean «nothing long to measure».
// PENDIENTE de ejecutar en la integración (en serie): red before the phone
// rules of pesaje.css (font-stretch 75 % on .wi__k, the plate unstretched).
test(`${EVENTO} en el móvil: la división y la placa del pesaje no se salen de su celda [13.12]`, async ({ page }) => {
  await abrir(page);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const fuera = await page.evaluate(() => {
      const h2 = [...document.querySelectorAll("h2")].find((h) => h.textContent?.trim() === "Pesaje oficial");
      const body = h2?.closest("section")?.querySelector("table.wi tbody");
      const first = body?.querySelector("tr");
      if (!body || !first) return ["no hay filas en el pesaje"];
      body.querySelector("tr[data-e2e-largo]")?.remove();
      const row = first.cloneNode(true) as HTMLTableRowElement;
      row.setAttribute("data-e2e-largo", "");
      row.classList.add("miss");
      const k = row.querySelector("td.wi__k");
      if (!k) return ["la fila no tiene la celda de la división"];
      k.replaceChildren(document.createTextNode("Semipesado"), Object.assign(document.createElement("b"), { textContent: "205 lb" }));
      for (const miss of row.querySelectorAll(".wi__miss")) {
        if (!miss.querySelector(".plate")) {
          miss.append(Object.assign(document.createElement("span"), { className: "plate", textContent: "No dio el peso" }));
        }
      }
      body.append(row);
      const out: string[] = [];
      const inside = (what: string, inner: DOMRect, cell: DOMRect) => {
        if (inner.left < cell.left - 1 || inner.right > cell.right + 1) {
          out.push(`${what}: ${inner.left.toFixed(0)}-${inner.right.toFixed(0)} en una celda de ${cell.left.toFixed(0)}-${cell.right.toFixed(0)}`);
        }
      };
      const range = document.createRange();
      range.selectNodeContents(k);
      inside("«Semipesado»", range.getBoundingClientRect(), k.getBoundingClientRect());
      const plates = row.querySelectorAll(".plate");
      if (plates.length !== 2) out.push(`se esperaban 2 placas y hay ${plates.length}`);
      for (const plate of plates) {
        const cell = plate.closest("td");
        if (cell) inside("la placa «No dio el peso»", plate.getBoundingClientRect(), cell.getBoundingClientRect());
      }
      return out;
    });
    expect.soft(fuera, `a ${width} px`).toEqual([]);
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

type Lineas = { revisadas: number; ocultas: number; ganas: number; partidas: string[]; fuera: string[] };

// Solo hace falta la cartelera (no el careo ni el pesaje de los otros tests).
async function abrirCartelera(page: Page, evento: string): Promise<void> {
  await page.goto(evento);
  await expect(page.locator('[data-testid="card-row"]').first()).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

async function medirLineas(page: Page, width: number): Promise<Lineas> {
  await asentar(page, width);
  return page.evaluate(() => {
    // Cada pieza de la segunda línea de una esquina (texto suelto o span)
    // tiene que caber en UNA línea (se cuentan las alturas distintas de sus
    // fragmentos: un texto que se parte da dos) y quedarse DENTRO de la
    // columna de texto de su esquina. 🪤 Lo segundo es lo que cazó la
    // revisión del 15-oct: con nowrap en todas las piezas y sin espacio entre
    // ellas, la línea entera no saltaba nunca y pisaba el «VS» o la foto
    // azul, sin desbordar el documento (la tarjeta lleva overflow-hidden).
    const fragmentos = (nodo: Node) => {
      const rango = document.createRange();
      rango.selectNodeContents(nodo);
      return [...rango.getClientRects()].filter((r) => r.width > 0);
    };
    const partidas: string[] = [];
    const fuera: string[] = [];
    let revisadas = 0;
    let ocultas = 0;
    let ganas = 0;
    // s22, tanda 4, «evento»: la fila propia de la ficha (EventCardRow). ANTES
    // [data-bout-corner] y su segundo <p>; AHORA [data-corner] y la línea del
    // récord (.fr__n small), dentro de la columna del nombre (.fr__n). «GANA»
    // ya no es texto: el ganador es la esquina .win (con su marca V).
    for (const esquina of document.querySelectorAll("[data-corner]")) {
      // Plegada o sin pintar: no se ve, no cuenta (ver el encabezado). El
      // selector va aparte de checkVisibility() para no depender de cómo
      // pliegue cada navegador el <details>.
      if (esquina.closest("details:not([open])") || !esquina.checkVisibility()) {
        ocultas += 1;
        continue;
      }
      const lado = esquina.getAttribute("data-corner");
      const columna = esquina.querySelector(".fr__n")?.getBoundingClientRect();
      const linea = esquina.querySelector(".fr__n small");
      if (!columna || !linea) continue;
      if (esquina.classList.contains("win")) ganas += 1;
      for (const pieza of linea.childNodes) {
        // banderas (6-dic): the country piece is flag <img> + name. The flag is
        // nudged down to centre on the text, so its box never shares the text's
        // top: measure the NAME only (the flag cannot wrap on its own).
        const nodo =
          pieza instanceof Element && pieza.classList.contains("pais") ? (pieza.querySelector(".pais__n") ?? pieza) : pieza;
        const texto = nodo.textContent?.trim() ?? "";
        const rects = fragmentos(nodo);
        if (!texto || rects.length === 0) continue; // sin caja no cuenta como revisada
        revisadas += 1;
        if (new Set(rects.map((r) => Math.round(r.top))).size > 1) partidas.push(`«${texto}» (${lado})`);
        const sale = rects.some((r) => r.left < columna.left - 1 || r.right > columna.right + 1);
        if (sale) fuera.push(`«${texto}» (${lado})`);
      }
    }
    return { revisadas, ocultas, ganas, partidas, fuera };
  });
}

async function expectLineasEnteras(page: Page, m: Lineas, que: string): Promise<void> {
  expect.soft(m.partidas, `${que}: piezas partidas en dos líneas`).toEqual([]);
  expect.soft(m.fuera, `${que}: piezas que se salen de su esquina (pisan el VS o la foto)`).toEqual([]);
  await expectNoHorizontalOverflow(page, que);
}

test(`${EVENTO} en el móvil: el récord y la cuota nunca se parten por dentro ni se salen de su esquina`, async ({ page }) => {
  await abrirCartelera(page, EVENTO);
  for (const width of MOVILES) {
    const m = await medirLineas(page, width);
    // Sin piezas o sin ningún GANA, el test no estaría mirando lo que se rompía.
    expect(m.revisadas, `a ${width}: no encuentro las líneas del récord`).toBeGreaterThan(20);
    expect(m.ganas, `a ${width}: ${EVENTO} ya no tiene ganadores que pintar`).toBeGreaterThan(5);
    await expectLineasEnteras(page, m, `${EVENTO} a ${width}`);
  }
});

test(`${EVENTO} en el móvil: lo plegado en un <details> no se mide; desplegado, cumple lo mismo`, async ({ page }) => {
  await abrirCartelera(page, EVENTO);
  // Una COPIA (no la fila de React) de la primera fila, en un <details> cerrado
  // justo debajo de ella: mismo ancho, como las canceladas de la página.
  const record = await page.evaluate(() => {
    const fila = document.querySelector('[data-testid="card-row"]');
    if (!fila) throw new Error("no encuentro la primera fila");
    const plegado = document.createElement("details");
    plegado.dataset.e2e = "plegado";
    plegado.innerHTML = "<summary>Peleas canceladas (1)</summary>";
    plegado.append(fila.cloneNode(true));
    fila.after(plegado);
    const pieza = plegado.querySelector<HTMLElement>('[data-corner="red"] .fr__n small > span');
    if (!pieza?.textContent) throw new Error("la copia no tiene récord");
    // Fuera de su columna (pisa el VS): si se midiera, sería un rojo.
    pieza.dataset.e2e = "fuera";
    pieza.style.position = "relative";
    pieza.style.left = "120px";
    return pieza.textContent.trim();
  });
  const plegado = page.locator('details[data-e2e="plegado"]');
  const esquinas = await plegado.locator("[data-corner]").count();
  expect(esquinas, "la copia plegada no trae sus dos esquinas").toBe(2);
  const cerrado = new Map<number, number>();
  for (const width of MOVILES) {
    const m = await medirLineas(page, width);
    // Cerrado no se ve: ni el récord sacado de la esquina da un rojo...
    await expectLineasEnteras(page, m, `${EVENTO} plegado a ${width}`);
    // ...ni se cuenta: exactamente sus dos esquinas, ni una visible de más.
    expect.soft(m.ocultas, `a ${width}: se está midiendo lo plegado`).toBe(esquinas);
    expect(m.revisadas, `a ${width}: no encuentro las líneas del récord`).toBeGreaterThan(20);
    cerrado.set(width, m.revisadas);
  }
  // Abierto ya se ve: entra en la medida y la medida caza el récord desplazado...
  await plegado.locator("summary").click();
  await expect(plegado).toHaveAttribute("open", "");
  for (const width of MOVILES) {
    const m = await medirLineas(page, width);
    expect(m.ocultas, `a ${width}: con el <details> abierto aún salta esquinas`).toBe(0);
    expect(m.fuera, `a ${width}: abierto, el récord fuera de su esquina no se caza`).toEqual([`«${record}» (red)`]);
  }
  // ...y, vuelto a su sitio, cumple lo mismo que el resto de la cartelera.
  await plegado.locator('[data-e2e="fuera"]').evaluate((el) => el.removeAttribute("style"));
  for (const width of MOVILES) {
    const m = await medirLineas(page, width);
    expect(m.revisadas - (cerrado.get(width) ?? 0), `a ${width}: lo desplegado no se mide`)
      .toBeGreaterThanOrEqual(esquinas);
    await expectLineasEnteras(page, m, `${EVENTO} desplegado a ${width}`);
  }
});
