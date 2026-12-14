import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Ficha del evento: «Vídeos de la velada» [d-6] ─────────────────────────
// Hasta el 8-dic-2026 el careo, la rueda de prensa y el pesaje eran tres
// secciones sueltas en la columna de 768 px del directo (tarea 9, 15-oct).
// [d-6] (maqueta-d-6-reproductor-pesaje.html, elegida por el dueño): UNA banda
// de jaula con UN reproductor y su lista al lado (en una columna por debajo de
// 1000 px), y debajo el pesaje a dos columnas, titular y nota a la izquierda y
// tabla a la derecha (una columna por debajo de 1100 px).
// /eventos/1098 tiene careo y pesaje con vídeo y título y 24 pesos (base,
// 15-oct). Si pierde alguno, el test se pone ROJO, no se salta.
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
const UNA_COLUMNA = [390, 768];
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
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  await fakeYouTubeEmbeds(page);
});

async function abrir(page: Page): Promise<void> {
  await page.goto(EVENTO);
  await expect(
    page.getByRole("heading", { level: 2, name: "Vídeos de la velada", exact: true }),
    `${EVENTO} ya no pinta «Vídeos de la velada»: elige otro evento con careo y pesaje`,
  ).toBeVisible();
  await expect(page.locator("section.evv .srcs .src"), `${EVENTO}: la lista no tiene careo y pesaje`).toHaveCount(2);
  await expect(page.locator("section.evv table.wi tbody tr").first()).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

async function asentar(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
}

type Rect = { left: number; right: number; top: number; bottom: number };
type Banda = { contenido: Rect; bloques: Record<string, Rect> };

/** The band's content box and its blocks: the player, the list, the weigh-in's left column and its table. */
async function medirBanda(page: Page, width: number): Promise<Banda> {
  await asentar(page, width);
  return page.evaluate(() => {
    const caja = (el: Element | null | undefined, que: string) => {
      if (!el) throw new Error(`no encuentro ${que}`);
      const r = el.getBoundingClientRect();
      if (r.width === 0) throw new Error(`${que} sin caja`); // sin caja = verde falso
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const banda = document.querySelector("section.evv > .wrap") as HTMLElement;
    const estilo = getComputedStyle(banda);
    const c = caja(banda, "la banda");
    return {
      contenido: { ...c, left: c.left + parseFloat(estilo.paddingLeft), right: c.right - parseFloat(estilo.paddingRight) },
      bloques: {
        "el reproductor": caja(banda.querySelector(".evv__screen"), "el reproductor"),
        "la lista": caja(banda.querySelector(".srcs"), "la lista de vídeos"),
        "el titular del pesaje": caja(banda.querySelector(".wib__head"), "el titular del pesaje"),
        "la tabla del pesaje": caja(banda.querySelector("table.wi")?.parentElement, "la tabla del pesaje"),
      },
    };
  });
}

test(`${EVENTO} en escritorio: la lista al lado del reproductor y el pesaje a dos columnas [d-6]`, async ({ page }) => {
  await abrir(page);
  for (const width of ESCRITORIO) {
    const m = await medirBanda(page, width);
    const b = m.bloques;
    expect.soft(b["la lista"].left, `a ${width}: la lista no va a la derecha del reproductor`).toBeGreaterThan(b["el reproductor"].right);
    expect.soft(Math.abs(b["la lista"].top - b["el reproductor"].top), `a ${width}: la lista no empieza a la altura del reproductor`)
      .toBeLessThanOrEqual(TOLERANCIA_PX);
    if (width > 1100) {
      expect.soft(b["la tabla del pesaje"].left, `a ${width}: la tabla no va a la derecha del titular`).toBeGreaterThan(b["el titular del pesaje"].right);
    } else {
      expect.soft(b["la tabla del pesaje"].top, `a ${width}: la tabla no va debajo del titular`).toBeGreaterThanOrEqual(b["el titular del pesaje"].bottom);
    }
    for (const [que, c] of Object.entries(b)) {
      expect.soft(c.left, `a ${width}: ${que} se sale por la izquierda`).toBeGreaterThanOrEqual(m.contenido.left - TOLERANCIA_PX);
      expect.soft(c.right, `a ${width}: ${que} se sale por la derecha`).toBeLessThanOrEqual(m.contenido.right + TOLERANCIA_PX);
    }
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

test(`${EVENTO} en móvil y tablet: una sola columna, a todo el ancho [d-6]`, async ({ page }) => {
  await abrir(page);
  for (const width of UNA_COLUMNA) {
    const m = await medirBanda(page, width);
    const b = m.bloques;
    expect.soft(b["la lista"].top, `a ${width}: la lista no va debajo del reproductor`).toBeGreaterThanOrEqual(b["el reproductor"].bottom);
    expect.soft(b["la tabla del pesaje"].top, `a ${width}: la tabla no va debajo del titular`).toBeGreaterThanOrEqual(b["el titular del pesaje"].bottom);
    for (const [que, c] of Object.entries(b)) {
      expect.soft(Math.abs(c.left - m.contenido.left), `a ${width}: ${que} ya no empieza en el borde`).toBeLessThanOrEqual(TOLERANCIA_PX);
      expect.soft(Math.abs(c.right - m.contenido.right), `a ${width}: ${que} ya no llega al borde`).toBeLessThanOrEqual(TOLERANCIA_PX);
    }
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

// [d-6] ONE player for the night's videos (the old sections each had theirs),
// and the weigh-in in the new .wi table (13.12: no rounded box, no grey header
// row, one row per bout). The table and the ▶ must be there first, so an empty
// band cannot give a green by construction.
//
// The player is the turn manager's (ClickToPlay, Codex's review of 8-dic): its
// ▶ is the poster's link inside the turn's box ([data-turn] a, role=button
// once hydrated). Before the ▶: no iframe and NO request to YouTube's player
// (youtube.com/embed or youtube-nocookie.com/embed); after it, one iframe; a
// swap in the list takes it back to a poster, again with no request.
// Verified on the real HTML of the band with a throwaway page and no base (8-dic);
// PENDIENTE de ejecutar en el megatest: needs the 1098 in the base.
test(`${EVENTO}: un solo reproductor; la lista cambia el vídeo y el ▶ monta ESE vídeo [d-6]`, async ({ page }) => {
  // Every request to YouTube's player, whoever answers it (fakeYouTubeEmbeds
  // for -nocookie, the beforeEach's abort for the rest): this route is the
  // last one registered, so it sees them first, and hands them on.
  const embeds: string[] = [];
  await page.route(/^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//, (route) => {
    embeds.push(route.request().url());
    return route.fallback();
  });
  await abrir(page);
  const banda = page.locator("section.evv");
  for (const viejo of ["Careo oficial", "Rueda de prensa", "Pesaje oficial"]) {
    await expect(page.getByRole("heading", { level: 2, name: viejo, exact: true }), `«${viejo}» sigue siendo una sección suelta`).toHaveCount(0);
  }
  const play = banda.locator(".evv__screen [data-turn] a");
  await expect(play, "no hay un solo ▶ (el del turnero) en la banda").toHaveCount(1);
  await expect(play).toHaveAttribute("role", "button");
  await expect(banda.locator("iframe"), "hay un iframe de YouTube antes del ▶").toHaveCount(0);
  expect(embeds, "se pidió el reproductor de YouTube antes del ▶").toEqual([]);

  // The weigh-in: sale encendido el último publicado (el pesaje, después del careo).
  // 🪤 Las entradas se buscan EN LA LISTA (.srcs .src), no por su nombre: el ▶
  // se llama «Pesaje oficial: <título>» y un getByRole(/^Pesaje oficial/) daba
  // con dos botones y cortaba por modo estricto (lo cazó la revisión del 8-dic).
  const entrada = (rotulo: string) =>
    banda.locator(".srcs .src").filter({ has: page.locator("b", { hasText: rotulo }) });
  const careo = entrada("Careo oficial");
  const pesaje = entrada("Pesaje oficial");
  await expect(careo, "la lista no tiene una sola entrada del careo").toHaveCount(1);
  await expect(pesaje, "la lista no tiene una sola entrada del pesaje").toHaveCount(1);
  await expect(pesaje).toHaveAttribute("aria-pressed", "true");
  await expect(careo).toHaveAttribute("aria-pressed", "false");
  await expect(play).toHaveAttribute("aria-label", /^Pesaje oficial: /);

  await careo.click();
  await expect(careo).toHaveAttribute("aria-pressed", "true");
  await expect(pesaje).toHaveAttribute("aria-pressed", "false");
  await expect(play).toHaveAttribute("aria-label", /^Careo oficial: /);
  await expect(play).toHaveCount(1);
  await expect(banda.locator("iframe"), "cambiar de vídeo montó un iframe").toHaveCount(0);
  expect(embeds, "cambiar de vídeo pidió el reproductor de YouTube").toEqual([]);
  const id = /\/vi\/([^/]+)\//.exec((await play.locator("img").getAttribute("src")) ?? "")?.[1];
  expect(id, "la portada del careo no lleva su id").toBeTruthy();
  await play.click();
  const iframe = banda.locator("iframe");
  await expect(iframe).toHaveCount(1);
  await expect(iframe).toHaveAttribute("src", `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`);
  // 🪤 This is NOT «the live broadcast stops»: the 1098 is over, so its page
  // has no broadcast at all (EventLiveEmbed paints nothing, eventOver) and
  // this can only catch another YouTube iframe somewhere else on the page.
  // The broadcast + ▶ pair is turn-controller.test.ts («the event page…»),
  // and that the band's player is in the turn is event-videos.test.ts.
  await expect(page.locator('iframe[src*="youtube"]'), "hay otro iframe de YouTube en la página, fuera de la banda").toHaveCount(1);

  // A swap while it plays: back to the new video's poster, nothing of YouTube's
  // player for it until its ▶.
  const pedidos = embeds.length;
  await pesaje.click();
  await expect(pesaje).toHaveAttribute("aria-pressed", "true");
  await expect(banda.locator("iframe"), "cambiar de vídeo dejó el iframe montado").toHaveCount(0);
  await expect(play).toHaveAttribute("aria-label", /^Pesaje oficial: /);
  expect(embeds.slice(pedidos), "cambiar de vídeo pidió el reproductor de YouTube").toEqual([]);

  // The keyboard (Codex, 8-dic): the ▶ is before the list, so a keyboard pick
  // moves the focus to the ▶ of the video picked; Tab goes back into the list.
  await careo.focus();
  await page.keyboard.press("Enter");
  await expect(careo).toHaveAttribute("aria-pressed", "true");
  await expect(play, "tras elegir con el teclado, el foco no está en el ▶ del careo").toBeFocused();
  await expect(play).toHaveAttribute("aria-label", /^Careo oficial: /);
  await page.keyboard.press("Tab");
  await expect(careo, "el Tab desde el ▶ no vuelve a la lista").toBeFocused();

  // The table (13.12): one row per bout, never the old box or grey header.
  const wib = banda.locator(".wib");
  await expect(wib.locator(".rounded-lg"), "el pesaje sigue con una caja redondeada").toHaveCount(0);
  await expect(wib.locator("tr.bg-muted\\/40"), "el pesaje sigue con la cabecera gris").toHaveCount(0);
  await expect(wib.locator("table.wi tbody tr").first().locator("td")).toHaveCount(3);
  // 5.2: el ✓ de «dio el peso» y el límite en kilos.
  await expect(wib.locator(".wi__ok").first()).toBeVisible();
  await expect(wib.locator("td.wi__k i").first()).toHaveText(/^\d+,\d kg$/);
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
      const body = document.querySelector("section.evv table.wi tbody");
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
    // [juez-10] The «·» before the odds (.fr__dot) is apart: it hangs from its
    // piece and is cut out when the piece opens a line (e2e/evento-pulido.spec.ts).
    const fragmentos = (nodo: Node) => {
      const textos = document.createTreeWalker(nodo, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let t: Node | null = nodo.nodeType === Node.TEXT_NODE ? nodo : textos.nextNode(); t; t = textos.nextNode()) {
        if (t.parentElement?.closest(".fr__dot")) continue;
        const rango = document.createRange();
        rango.selectNodeContents(t);
        rects.push(...rango.getClientRects());
      }
      return rects.filter((r) => r.width > 0);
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
