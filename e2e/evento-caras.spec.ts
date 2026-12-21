import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page, type Request } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Las caras en la cartelera: /eventos/[id], /ufc-hoy y /en-vivo ────────
//
// El dueño, el 30-oct-2026: las caras grandes del «Último evento» de la portada
// (72 px en el móvil y 96 desde 640, con el original de ufc.com) también en
// /ufc-hoy y /en-vivo; las «Peleas canceladas» de la ficha, pequeñas. Desde el
// 29-nov (s22, tanda 4, «evento», maquetas final/v2 aprobadas el 28-nov) la
// cartelera de /eventos/[id] tiene su fila propia (EventCardRow) con la cara de
// CADA luchador a 56 px (52 hasta 700 desde r-9, 30-nov), el perdedor en gris, los bonos de fight_bonuses y la
// racha al desplegar; la fila del directo solo sale en la ficha con la velada
// en directo. Lo que se vigila aquí, con la página servida de verdad:
//   · /eventos/1093 (UFC 333: fijo, con resultados, Título, FOTN y POTN), de
//     360 a 1920: cada pieza en su esquina, caras de 56/52, gris el perdedor.
//   · /eventos/1100 (Doha, fija): la racha al desplegar, la más reciente a la
//     izquierda, antes de la velada y sin la pelea cancelada.
//   · El próximo evento: caras a color, «Favorito de las casas», el póster.
//   · Las canceladas, plegadas, siguen a 36/48 px; desde n-27 (14-dic) en placa
//     gris. Ellas y la fila del directo no se alcanzan navegando (hace falta un
//     evento con canceladas o una velada en marcha): se miden SIEMPRE metiendo
//     en la página su HTML guardado (src/components/__snapshots__/).
//   · /ufc-hoy con la fila propia (la del directo solo en directo) y /en-vivo,
//     con la fila del directo de la tanda 6b (LiveBoutRow, caras de 40/36 px).
//   · El esqueleto de carga de la ficha cae donde cae la página.
//
// 🪤 /ufc-hoy y el próximo evento cambian cada semana (/en-vivo va con datos fijos): se buscan por
// estructura, y cuando no hay qué medir el test se SALTA diciendo por qué
// (nunca «no encontré nada» callado). La 1093 es fija: si pierde algo, ROJO.
//
// Todo corre en UN proyecto (escritorio-dark): cada test fija sus anchos y el
// tema no cambia ninguna medida.

const FIXTURES = path.join(__dirname, "fixtures");
const FOTO_GUARDADA = readFileSync(path.join(FIXTURES, "luchadores-headshot-256x160.png"));
const FOTO_ORIGINAL = readFileSync(path.join(FIXTURES, "headshot-hd-500x325.png"));
const FOTO_ESPN = readFileSync(path.join(FIXTURES, "careo-headshot.png"));

const ORIGINAL = /^https:\/\/www\.ufc\.com\/images\/(?!styles\/)/;
const GUARDADA = /\/images\/styles\/event_results_athlete_headshot\//;

const EVENTO_FIJO = "/eventos/1093";
const ANCHOS_CORTOS = [360, 390, 414, 768, 1024, 1280];
// sm de Tailwind: desde aquí, caras de 96 y chevron de 40.
const SM = 640;
const LADO = (ancho: number) => (ancho >= SM ? 96 : 72);
const LADO_PEQUENO = (ancho: number) => (ancho >= SM ? 48 : 36);
const CHEVRON = (ancho: number) => (ancho >= SM ? 40 : 36);
// La placa (PlateFace, n-27) es 1,02 veces más ancha que alta.
const PLACA = 1.02;
// 72 × 1,6 y 96 × 1,6: el ancho al que se pinta la cara de ufc.com.
const SIZES = "(min-width: 640px) 154px, 116px";
// gap-1.5 entre el nombre y su ranking: 6 px. Con flex-1 eran 27-135.
const RANGO_MAX_PX = 8;
const TOLERANCIA_PX = 1;

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija sus anchos y el tema no cambia la geometría: basta un proyecto",
  );
  // Las fotos de fuera, ENLATADAS con su medida real: la geometría no depende de la red.
  await page.route("**/*", (route) => {
    const peticion = route.request();
    const url = peticion.url();
    if (url.startsWith(baseURL ?? "http://localhost")) return route.continue();
    if (peticion.resourceType() !== "image") return route.abort();
    const cuerpo = ORIGINAL.test(url)
      ? FOTO_ORIGINAL
      : url.includes("espncdn.com")
        ? FOTO_ESPN
        : FOTO_GUARDADA;
    return route.fulfill({ status: 200, contentType: "image/png", body: cuerpo });
  });
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  await fakeYouTubeEmbeds(page);
});

async function asentar(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
}

// Lo que pinta cada página cuando de verdad NO hay cartelera. Solo eso cuenta
// como «no hay qué medir»: una página que tarda, se queda en el esqueleto o se
// rompe tampoco pinta filas, y eso es ROJO, no un salto (si no, el spec del
// marcador del directo saldría verde sin haber medido nada).
//   · /ufc-hoy: sin velada candidata («Ahora mismo no hay ninguna velada
//     anunciada en el calendario.»). Con candidata, aunque el veredicto sea
//     «Hoy no hay UFC.», pinta la cartelera de la próxima: tiene que haber filas.
// /en-vivo ya no está aquí (tanda 6b, B12, enmienda 9): se abre con los datos
// fijos (cookie `en_vivo_fixture`), así que SIEMPRE tiene cartelera que medir y
// no depende del día de la semana.
const SIN_CARTELERA: Record<string, RegExp> = {
  "/ufc-hoy": /^Ahora mismo no hay ninguna velada anunciada en el calendario\.$/,
};

type Cara = {
  donde: string;
  ancho: number;
  alto: number;
  src: string;
  srcset: string | null;
  sizes: string | null;
};
type Medida = {
  filas: number;
  caras: Cara[];
  fallos: string[];
  cortados: { donde: string; visible: number; total: number; caraAlLado: boolean }[];
  rangos: { donde: string; hueco: number }[];
  chevrons: number;
  insignias: Record<"TÍTULO" | "FOTN" | "POTN" | "GANA", number>;
};

// Toda la geometría de las filas de la página, en una pasada por el DOM.
// `zona`: la cartelera (fuera de <details>) o las canceladas (dentro).
async function medir(page: Page, zona: "cartelera" | "canceladas"): Promise<Medida> {
  return page.evaluate(
    ({ zona, tolerancia, anchoChevron }) => {
      const fallos: string[] = [];
      const caras: Cara[] = [];
      const cortados: Medida["cortados"] = [];
      const rangos: Medida["rangos"] = [];
      const insignias = { TÍTULO: 0, FOTN: 0, POTN: 0, GANA: 0 };
      let chevrons = 0;
      const caja = (el: Element) => el.getBoundingClientRect();
      const dentro = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - tolerancia &&
        a.right <= b.right + tolerancia &&
        a.top >= b.top - tolerancia &&
        a.bottom <= b.bottom + tolerancia;
      const pisa = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerancia &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerancia;
      // El ancho que el nombre NECESITA, con decimales. 🪤 scrollWidth y
      // clientWidth son enteros: un nombre cortado por medio píxel sale con
      // «…» y los dos dan lo mismo (Lebosnoyani en /eventos/1099 a 360:
      // 117,8 de 118,3 px, y scrollWidth = clientWidth = 118).
      const anchoNatural = (el: HTMLElement) => {
        const estilo = el.getAttribute("style");
        el.style.setProperty("width", "max-content");
        el.style.setProperty("max-width", "none");
        el.style.setProperty("flex", "none");
        const ancho = el.getBoundingClientRect().width;
        if (estilo === null) el.removeAttribute("style");
        else el.setAttribute("style", estilo);
        return ancho;
      };
      const fragmentos = (nodo: Node) => {
        const rango = document.createRange();
        rango.selectNodeContents(nodo);
        return [...rango.getClientRects()].filter((r) => r.width > 0);
      };
      const filas = [...document.querySelectorAll<HTMLElement>('[data-testid="bout-row"]')].filter(
        (fila) =>
          (zona === "canceladas" ? fila.closest("details[open]") : !fila.closest("details")) &&
          fila.checkVisibility(),
      );
      for (const fila of filas) {
        const estiloFila = getComputedStyle(fila);
        const rFila = caja(fila);
        const contenido = new DOMRect(
          rFila.left + parseFloat(estiloFila.paddingLeft),
          rFila.top,
          rFila.width - parseFloat(estiloFila.paddingLeft) - parseFloat(estiloFila.paddingRight),
          rFila.height,
        );
        const centro = fila.children[1] as HTMLElement | undefined;
        const esquinas = [...fila.querySelectorAll<HTMLElement>("[data-bout-corner]")];
        if (!centro || esquinas.length !== 2) {
          fallos.push(`fila sin sus dos esquinas y su centro: «${fila.textContent?.slice(0, 60)}»`);
          continue;
        }
        const nombres = esquinas.map(
          (e) => e.querySelector("p span.truncate")?.textContent?.trim() ?? "?",
        );
        const combate = `${nombres[0]} vs ${nombres[1]}`;
        const rCentro = caja(centro);
        if (!dentro(rCentro, contenido)) fallos.push(`${combate}: el centro se sale de la fila`);
        // El resultado, el peso, TÍTULO, FOTN y la píldora: dentro del centro.
        for (const pieza of centro.children) {
          if (!(pieza as HTMLElement).checkVisibility()) continue;
          const r = caja(pieza);
          if (r.width === 0) continue;
          if (!dentro(r, rCentro)) {
            fallos.push(`${combate}: «${pieza.textContent?.trim()}» se sale del centro`);
          }
          if (esquinas.some((e) => pisa(r, caja(e)))) {
            fallos.push(`${combate}: «${pieza.textContent?.trim()}» pisa una esquina`);
          }
        }
        // Las dos caras de la fila arrancan a la misma altura.
        const [arribaRoja, arribaAzul] = esquinas.map((e) => caja(e.firstElementChild ?? e).top);
        if (Math.abs(arribaRoja - arribaAzul) > tolerancia) {
          fallos.push(`${combate}: las caras no arrancan a la misma altura (${(arribaAzul - arribaRoja).toFixed(1)} px)`);
        }
        // El chevron (EventBoutDisclosure): hermano del enlace, con la altura de la fila.
        const tira = fila.parentElement?.parentElement;
        const boton = tira?.querySelector<HTMLElement>(":scope > button");
        if (boton) {
          chevrons += 1;
          const rBoton = caja(boton);
          if (Math.abs(rBoton.height - rFila.height) > tolerancia) {
            fallos.push(`${combate}: el chevron mide ${rBoton.height.toFixed(1)} px de alto y su fila ${rFila.height.toFixed(1)}`);
          }
          if (Math.abs(rBoton.top - rFila.top) > tolerancia) {
            fallos.push(`${combate}: el chevron no arranca a la altura de su fila`);
          }
          if (Math.abs(rBoton.width - anchoChevron) > 0.5) {
            fallos.push(`${combate}: el chevron mide ${rBoton.width.toFixed(1)} px de ancho (debe ${anchoChevron})`);
          }
        }
        for (const insignia of fila.querySelectorAll<HTMLElement>("span[title], span.text-win")) {
          if (!insignia.checkVisibility()) continue;
          const texto = insignia.textContent?.trim().toUpperCase() ?? "";
          if (texto in insignias) insignias[texto as keyof typeof insignias] += 1;
        }
        for (const esquina of esquinas) {
          const lado = esquina.dataset.boutCorner ?? "?";
          const cabeza = esquina.firstElementChild as HTMLElement;
          const texto = esquina.lastElementChild as HTMLElement;
          const nombre = texto.querySelector("p span.truncate")?.textContent?.trim() ?? "?";
          const donde = `${nombre} (${lado})`;
          const rEsquina = caja(esquina);
          const rCabeza = caja(cabeza);
          const rTexto = caja(texto);
          if (rCabeza.width === 0 || rTexto.width === 0) {
            fallos.push(`${donde}: la cara o el texto no tienen caja`); // sin caja = verde falso
            continue;
          }
          if (!dentro(rEsquina, contenido)) fallos.push(`${donde}: la esquina se sale de la fila`);
          if (pisa(rEsquina, rCentro)) fallos.push(`${donde}: la esquina pisa el centro (VS)`);
          if (!dentro(rCabeza, rEsquina)) fallos.push(`${donde}: la cara se sale de su esquina`);
          if (!dentro(rTexto, rEsquina)) fallos.push(`${donde}: el texto se sale de su esquina`);
          if (pisa(rCabeza, rTexto)) fallos.push(`${donde}: la cara pisa el nombre o el récord`);
          const [lineaNombre, lineaRecord] = texto.querySelectorAll("p");
          if (!lineaNombre || !lineaRecord) {
            fallos.push(`${donde}: sin la línea del nombre o la del récord`);
            continue;
          }
          if (!dentro(caja(lineaNombre), rEsquina)) fallos.push(`${donde}: el nombre se sale de su esquina`);
          const spanNombre = lineaNombre.querySelector<HTMLElement>("span.truncate");
          const caraAlLado =
            Math.min(rCabeza.bottom, rTexto.bottom) - Math.max(rCabeza.top, rTexto.top) > tolerancia;
          if (spanNombre) {
            const visible = spanNombre.getBoundingClientRect().width;
            const total = anchoNatural(spanNombre);
            if (total - visible > 0.01) {
              cortados.push({ donde, visible: +visible.toFixed(1), total: +total.toFixed(1), caraAlLado });
            }
          }
          // El ranking (#12, «C»): el <span> que sigue al nombre en su línea.
          const rango = spanNombre?.nextElementSibling as HTMLElement | null;
          if (spanNombre && rango && /^(#\d+|C)$/.test(rango.textContent?.trim() ?? "")) {
            const rNombre = caja(spanNombre);
            const rRango = caja(rango);
            const hueco = lado === "blue" ? rNombre.left - rRango.right : rRango.left - rNombre.right;
            rangos.push({ donde, hueco });
            if (!dentro(rRango, rEsquina)) fallos.push(`${donde}: el ranking se sale de su esquina`);
          }
          // Cada pieza de la línea del récord, entera y dentro de su esquina.
          for (const nodo of lineaRecord.childNodes) {
            const pieza = nodo.textContent?.trim() ?? "";
            const rects = fragmentos(nodo);
            if (!pieza || rects.length === 0) continue;
            // banderas (6-dic, a propósito): el país es una pieza con bandera y nombre,
            // centrados entre sí (tops distintos en una sola línea). En la columna de
            // 79 px de una cancelada a 390, «Estados Unidos» parte ENTRE palabras: vale,
            // mientras ninguna palabra se corte ni el país se salga de su esquina.
            if (nodo instanceof HTMLElement && nodo.classList.contains("pais")) {
              const nombre = nodo.querySelector<HTMLElement>(".pais__n");
              if (nombre && nombre.scrollWidth - nombre.clientWidth > 0.5) {
                fallos.push(`${donde}: el país «${pieza}» no cabe (palabra cortada)`);
              }
              if (rects.some((r) => !dentro(r, rTexto))) fallos.push(`${donde}: el país «${pieza}» se sale de su esquina`);
              continue;
            }
            if (new Set(rects.map((r) => Math.round(r.top))).size > 1) {
              fallos.push(`${donde}: «${pieza}» partido en dos líneas`);
            }
            if (rects.some((r) => !dentro(r, rTexto))) fallos.push(`${donde}: «${pieza}» se sale de su esquina`);
          }
          const img = cabeza.querySelector("img");
          caras.push({
            donde,
            ancho: rCabeza.width,
            alto: rCabeza.height,
            src: img?.getAttribute("src") ?? "",
            srcset: img?.getAttribute("srcset") ?? null,
            sizes: img?.getAttribute("sizes") ?? null,
          });
        }
      }
      return { filas: filas.length, caras, fallos, cortados, rangos, chevrons, insignias };
    },
    { zona, tolerancia: TOLERANCIA_PX, anchoChevron: CHEVRON(page.viewportSize()?.width ?? 0) },
  );
}

/** Las comprobaciones de la fila grande a un ancho: caras de 72/96 con su
 *  original, cada pieza en su sitio, los nombres y sin desbordar. */
async function comprobarFilasGrandes(page: Page, donde: string, width: number): Promise<Medida> {
  await asentar(page, width);
  const m = await medir(page, "cartelera");
  const lado = LADO(width);
  expect(m.filas, `${donde} a ${width}: sin filas`).toBeGreaterThan(0);
  expect(m.caras, `${donde} a ${width}: no se midieron las dos caras de cada fila`).toHaveLength(m.filas * 2);
  expect.soft(m.fallos, `${donde} a ${width}: piezas fuera de su sitio`).toEqual([]);
  for (const cara of m.caras) {
    expect.soft(cara.ancho, `${donde} a ${width}: ${cara.donde} mide ${cara.ancho} px de ancho`).toBeCloseTo(lado * PLACA, 0);
    expect.soft(cara.alto, `${donde} a ${width}: ${cara.donde} mide ${cara.alto} px de alto`).toBeCloseTo(lado, 0);
  }
  for (const cara of m.caras.filter((c) => GUARDADA.test(c.src))) {
    expect.soft(cara.srcset, `${donde}: ${cara.donde} sin el original en el srcset`).toMatch(
      / 256w, https:\/\/www\.ufc\.com\/images\/(?!styles\/).+ 500w$/,
    );
    expect.soft(cara.sizes, `${donde}: ${cara.donde}: sizes`).toBe(SIZES);
  }
  // Un nombre que no cabe NUNCA tiene la cara al lado comiéndole el ancho.
  for (const corte of m.cortados.filter((c) => c.caraAlLado)) {
    expect.soft(corte, `${donde} a ${width}: ${corte.donde} se corta con la cara al lado`).toBeUndefined();
  }
  for (const rango of m.rangos) {
    expect
      .soft(rango.hueco, `${donde} a ${width}: el ranking de ${rango.donde} queda a ${rango.hueco.toFixed(1)} px de su nombre`)
      .toBeLessThanOrEqual(RANGO_MAX_PX);
  }
  await expectNoHorizontalOverflow(page, `${donde} a ${width}`);
  return m;
}

// ── s22, tanda 4, «evento» (29-nov): la cartelera de /eventos/[id] ─────────
//
// ANTES, las tres pruebas de aquí medían en la ficha la fila del directo
// (EventBoutRow grande): caras de 72/96 px con el original, el chevron con la
// altura de su fila y TÍTULO/FOTN/POTN/GANA en el centro. AHORA la ficha pinta
// su variante propia (EventCardRow, final/v2/evento-pasado.html y
// evento-proximo.html, aprobadas el 28-nov): la cara de CADA luchador a 56 px
// (52 hasta 700; eran 40/36 hasta r-9, 30-nov-2026), el ganador a color y el perdedor en gris, «Título» y los
// bonos de fight_bonuses en placas, el botón de desplegar de 44 px y, abierto,
// la racha de los 5 últimos combates en la UFC con el más reciente a la
// IZQUIERDA. La fila del directo se sigue midiendo en /ufc-hoy (y la de /en-vivo, la suya), más
// abajo, y en la ficha solo sale con la velada en directo (tanda 6).

// r-9 (30-nov-2026): the owner wanted bigger faces, 56 px (52 on a phone);
// they were 40/36. caras-busto (11-dic, option A): no box any more, a bigger
// bust over a thin rule whose column is as tall as the photo: 76 × 88 px
// (60 × 76 on a phone), 64 × 80 in a row with a result laid on one line
// (≥ 1101 px). Every check below fails on the old CSS.
const CARA_TARJETA = (ancho: number, conResultado = false) =>
  ancho <= 700 ? 60 : conResultado && ancho >= 1101 ? 64 : 76;
const ALTO_TARJETA = (ancho: number, conResultado = false) =>
  ancho <= 700 ? 76 : conResultado && ancho >= 1101 ? 80 : 88;
const ANCHOS_TARJETA = [360, 390, 700, 701, 768, 1024, 1101, 1280, 1440, 1920];

type CaraTarjeta = { donde: string; ancho: number; alto: number; res: boolean; gris: boolean; gana: boolean | null };
type MedidaTarjeta = {
  filas: number;
  caras: CaraTarjeta[];
  fallos: string[];
  togs: { ancho: number; alto: number }[];
  titulos: number;
  fotn: number;
  potn: number;
  marcas: number;
};

async function medirTarjeta(page: Page): Promise<MedidaTarjeta> {
  return page.evaluate((tolerancia) => {
    const fallos: string[] = [];
    const caras: CaraTarjeta[] = [];
    const togs: { ancho: number; alto: number }[] = [];
    let marcas = 0;
    const caja = (el: Element) => el.getBoundingClientRect();
    const dentro = (a: DOMRect, b: DOMRect) =>
      a.left >= b.left - tolerancia &&
      a.right <= b.right + tolerancia &&
      a.top >= b.top - tolerancia &&
      a.bottom <= b.bottom + tolerancia;
    const pisa = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerancia &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerancia;
    const filas = [...document.querySelectorAll<HTMLElement>('[data-testid="card-row"]')].filter(
      (fila) => !fila.closest("details") && fila.checkVisibility(),
    );
    for (const fila of filas) {
      const rFila = caja(fila);
      const esquinas = [...fila.querySelectorAll<HTMLElement>(":scope > [data-corner]")];
      const vs = fila.querySelector(".fr__vs");
      if (esquinas.length !== 2 || !vs) {
        fallos.push(`fila sin sus dos esquinas y su «vs»: «${fila.textContent?.slice(0, 60)}»`);
        continue;
      }
      const combate = esquinas.map((e) => e.querySelector(".fr__nm")?.textContent?.trim() ?? "?").join(" vs ");
      if (pisa(caja(esquinas[0]), caja(esquinas[1]))) fallos.push(`${combate}: las dos esquinas se pisan`);
      for (const esquina of esquinas) {
        const lado = esquina.dataset.corner ?? "?";
        const donde = `${esquina.querySelector(".fr__nm")?.textContent?.trim()} (${lado})`;
        const rEsq = caja(esquina);
        if (!dentro(rEsq, rFila)) fallos.push(`${donde}: la esquina se sale de la fila`);
        if (pisa(rEsq, caja(vs))) fallos.push(`${donde}: la esquina pisa el «vs»`);
        const cara = esquina.querySelector<HTMLElement>(".fr__av");
        const nombre = esquina.querySelector<HTMLElement>(".fr__n");
        if (!cara || !nombre) {
          fallos.push(`${donde}: sin cara o sin nombre`);
          continue;
        }
        const rCara = caja(cara);
        if (rCara.width === 0) {
          fallos.push(`${donde}: la cara no tiene caja`); // sin caja = verde falso
          continue;
        }
        if (!dentro(rCara, rEsq)) fallos.push(`${donde}: la cara se sale de su esquina`);
        if (!dentro(caja(nombre), rEsq)) fallos.push(`${donde}: el nombre se sale de su esquina`);
        if (pisa(rCara, caja(nombre))) fallos.push(`${donde}: la cara pisa el nombre`);
        // caras-busto (Codex, 11-dic): the photo itself (the positioned child,
        // wider than its column) must stay inside its row, top and bottom: the
        // head painted over the row above when the column was shorter.
        const foto = cara.firstElementChild as HTMLElement | null;
        if (foto) {
          const rFoto = caja(foto);
          if (rFoto.top < rFila.top - 0.5 || rFoto.bottom > rFila.bottom + 0.5)
            fallos.push(`${donde}: la foto se sale de su fila por arriba o por abajo`);
          if (rFoto.height > rCara.height + 0.5)
            fallos.push(`${donde}: la foto (${rFoto.height} px) es más alta que su columna (${rCara.height} px)`);
        }
        // v-4 (the owner chose B, 21-dic): the winner's foot rule is thin and
        // fades at the sides like the photo; the hard 3 px bar read as a box.
        if (esquina.classList.contains("win") && cara.classList.contains("fr__av--bust")) {
          const pie = getComputedStyle(cara, "::after");
          const mascara = pie.maskImage || pie.getPropertyValue("-webkit-mask-image");
          if (parseFloat(pie.height) > 2.5) fallos.push(`${donde}: la raya del ganador mide ${pie.height} (máx. 2 px)`);
          if (!mascara || mascara === "none") fallos.push(`${donde}: la raya del ganador no se difumina como la foto`);
        }
        if (esquina.querySelector(":scope > .res")) marcas += 1;
        const img = cara.querySelector("img");
        if (!img) fallos.push(`${donde}: la cara sin <img> (ni foto ni silueta)`);
        caras.push({
          donde,
          ancho: rCara.width,
          alto: rCara.height,
          res: cara.classList.contains("fr__av--res"),
          gris: img ? getComputedStyle(img).filter.includes("grayscale") : false,
          gana: esquina.classList.contains("win") ? true : esquina.classList.contains("lose") ? false : null,
        });
      }
      // v-4 (the owner, 20-dic): on desktop «Pelea de la noche» never broke
      // and spilled out of its 96 px column, over the red corner's mark and
      // photo. Every plate of the division column stays inside it.
      const div = fila.querySelector<HTMLElement>(".fr__div");
      if (div) {
        const rDiv = caja(div);
        for (const placa of div.querySelectorAll<HTMLElement>(".plate")) {
          if (!placa.checkVisibility()) continue;
          const rPlaca = caja(placa);
          const nombre = placa.textContent?.trim() ?? "placa";
          if (rPlaca.left < rDiv.left - tolerancia || rPlaca.right > rDiv.right + tolerancia)
            fallos.push(`${combate}: la placa «${nombre}» se sale de su columna`);
          for (const esquina of esquinas)
            if (pisa(rPlaca, caja(esquina)))
              fallos.push(`${combate}: la placa «${nombre}» pisa la esquina ${esquina.dataset.corner}`);
        }
      }
      const tog = fila.querySelector<HTMLElement>(".tog");
      if (tog) {
        const r = caja(tog);
        togs.push({ ancho: r.width, alto: r.height });
        if (!dentro(r, rFila)) fallos.push(`${combate}: el botón de desplegar se sale de la fila`);
      }
    }
    const contar = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => el.checkVisibility()).length;
    return {
      filas: filas.length,
      caras,
      fallos,
      togs,
      titulos: contar('[data-testid="card-row"] .fr__div .plate--gold'),
      fotn: contar('[data-testid="card-row"] .fr__div .plate--bono'),
      potn: contar('[data-testid="card-row"] .fr__bono .plate--bono'),
      marcas,
    };
  }, TOLERANCIA_PX);
}

async function abrirTarjeta(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator('[data-testid="card-row"]:visible').first(), `${url} no pinta su cartelera`).toBeVisible({
    timeout: 15_000,
  });
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

test(`${EVENTO_FIJO} (UFC 333, con resultados): la cara de cada luchador, el perdedor en gris, «Título» y los bonos, de 360 a 1920`, async ({
  page,
}) => {
  await abrirTarjeta(page, EVENTO_FIJO);
  await expect(page.locator("h1")).toHaveCount(1);
  // Los bonos de la noche salen de fight_bonuses (la 1093 tiene FOTN y dos POTN).
  const bonos = page.locator("[data-bonos]");
  await expect(bonos).toContainText("Pelea de la noche");
  await expect(bonos).toContainText("Actuación de la noche");
  // La 1093 tiene bout_order: el estelar se sabe, y con él el titular y la foto del ganador.
  await expect(page.locator(".rh .ev-titular")).toHaveCount(1);
  await expect(page.locator(".rh__win")).toHaveCount(1);
  // 5.11: la bandera de cada esquina. banderas (el dueño, 6-dic, levanta F4): bandera Y país en
  // español en cada esquina, también en el móvil (antes, solo la bandera y desde 640).
  for (const ancho of [1280, 390]) {
    await asentar(page, ancho);
    const banderas = await page.locator('[data-testid="card-row"] .fr__f').evaluateAll((esquinas) =>
      esquinas.map((e) => {
        const img = e.querySelector<HTMLImageElement>(".fr__n .pais img.pais__b");
        const pais = e.querySelector<HTMLElement>(".fr__n .pais .pais__n");
        const fila = e.getBoundingClientRect();
        const caja = pais?.getBoundingClientRect();
        return {
          nombre: e.querySelector(".fr__nm")?.textContent ?? "",
          ok: !!img && img.checkVisibility() && !!pais && pais.checkVisibility() && (pais.textContent ?? "").length > 1,
          dentro: !caja || (caja.left >= fila.left - 1 && caja.right <= fila.right + 1),
        };
      }),
    );
    expect(banderas.length, "sin esquinas que medir").toBeGreaterThan(10);
    expect(banderas.filter((b) => !b.ok).map((b) => b.nombre), `esquinas sin bandera y país a ${ancho}`).toEqual([]);
    expect(banderas.filter((b) => !b.dentro).map((b) => b.nombre), `el país se sale de su esquina a ${ancho}`).toEqual([]);
  }
  for (const width of ANCHOS_TARJETA) {
    await asentar(page, width);
    const m = await medirTarjeta(page);
    const donde = `${EVENTO_FIJO} a ${width}`;
    expect(m.filas, `${donde}: sin filas`).toBeGreaterThan(5);
    expect(m.caras, `${donde}: no se midieron las dos caras de cada fila`).toHaveLength(m.filas * 2);
    expect.soft(m.fallos, `${donde}: piezas fuera de su sitio`).toEqual([]);
    for (const cara of m.caras) {
      expect.soft(cara.ancho, `${donde}: ${cara.donde} mide ${cara.ancho} px`).toBeCloseTo(CARA_TARJETA(width, cara.res), 0);
      expect.soft(cara.alto, `${donde}: ${cara.donde} mide ${cara.alto} px de alto`).toBeCloseTo(ALTO_TARJETA(width, cara.res), 0);
      // with a result, every face carries the result's column (64 px on one line)
      if (cara.gana !== null) expect.soft(cara.res, `${donde}: ${cara.donde} con resultado sin .fr__av--res`).toBe(true);
      if (cara.gana === true) expect.soft(cara.gris, `${donde}: ${cara.donde} ganó y sale en gris`).toBe(false);
      if (cara.gana === false) expect.soft(cara.gris, `${donde}: ${cara.donde} perdió y sale a color`).toBe(true);
    }
    expect.soft(m.caras.filter((c) => c.gana === true).length, `${donde}: ningún ganador`).toBeGreaterThan(5);
    expect.soft(m.marcas, `${donde}: sin las marcas V/D`).toBe(m.filas * 2);
    expect.soft(m.togs, `${donde}: filas sin botón de desplegar`).toHaveLength(m.filas);
    for (const tog of m.togs) {
      expect.soft(tog.ancho, `${donde}: el botón de desplegar`).toBeCloseTo(44, 0);
      expect.soft(tog.alto, `${donde}: el botón de desplegar`).toBeCloseTo(44, 0);
    }
    // La 1093 tiene de todo: si algo falta, la prueba no mide lo que dice.
    expect.soft(m.titulos, `${donde}: ningún «Título»`).toBeGreaterThan(0);
    expect.soft(m.fotn, `${donde}: ninguna «Pelea de la noche»`).toBeGreaterThan(0);
    expect.soft(m.potn, `${donde}: ninguna «Actuación de la noche»`).toBeGreaterThan(0);
    // «Favorito de las casas» por tramo: la 1093 tiene los tres, y con tres
    // columnas «PRELIMINARES TEMPRANAS» se montaba sobre la de al lado (108 px
    // de texto en 84-116 px de columna, de 360 a 1440).
    const etiquetas = await page.locator(".acierto__split dt").evaluateAll((dts) =>
      dts.map((dt) => {
        const caja = dt.parentElement!.getBoundingClientRect();
        const r = dt.getBoundingClientRect();
        return {
          texto: dt.textContent ?? "",
          desborda: dt.scrollWidth > dt.clientWidth + 1 || r.right > caja.right + 1,
        };
      }),
    );
    expect.soft(etiquetas.length, `${donde}: la caja no tiene los tres tramos`).toBe(3);
    expect.soft(etiquetas.filter((e) => e.desborda).map((e) => e.texto), `${donde}: tramos que se salen`).toEqual([]);
    await expectNoHorizontalOverflow(page, donde);
  }
});

// UFC 48 (1009): los ocho combates con bout_order a NULL, y el primero por id
// (Shamrock contra Leopoldo) NO es el estelar. El estelar fue la única pelea
// por el título, Mir contra Sylvia: el titular y la foto salen de ella. Antes
// la cabecera titulaba «Shamrock tumba a Leopoldo» con Shamrock de cuerpo entero.
test("/eventos/1009 (UFC 48, sin bout_order): el titular y el ganador salen de la pelea por el título, no de la primera", async ({
  page,
}) => {
  await abrirTarjeta(page, "/eventos/1009");
  const titular = page.locator(".rh .ev-titular");
  await expect(titular).toContainText("Mir");
  await expect(titular).not.toContainText("Shamrock");
  await expect(page.locator(".rh__win figcaption")).toContainText("Frank Mir");
  // Sin récord en el pie: el de la fila no es el que le dejó la victoria.
  await expect(page.locator(".rh__win figcaption")).not.toContainText(/\d+-\d+-\d+/);
});

// UFC Doha (1100), fija: Brian Ortega tenía un combate con Moicano el 19-sep
// que se canceló (status='cancelled') y NO puede salir en su racha; y ninguna
// pelea suya del 21-nov o después (sería mirar al futuro). Sus bonos (u-bonos,
// cargados el 30-nov desde la Wikipedia): cuatro «Actuación de la noche»
// (Stirling, Albazi, Nurgozhay, Mitchell) y NINGUNA «Pelea de la noche», que esa
// noche no se dio. Hasta el 30-nov no había filas y aquí se exigía cero.
const DOHA = "/eventos/1100";

test(`${DOHA}: al desplegar, la racha antes de la velada, la más reciente a la IZQUIERDA y sin la cancelada`, async ({
  page,
}) => {
  await abrirTarjeta(page, DOHA);
  const bonos = page.locator("[data-bonos]");
  await expect(bonos).toContainText("Actuación de la noche");
  await expect(bonos, "Doha no dio «Pelea de la noche»: no se inventa").not.toContainText("Pelea de la noche");
  await expect(page.locator('[data-testid="card-row"] .fr__div .plate--bono:visible')).toHaveCount(0);
  for (const width of [390, 1440]) {
    await asentar(page, width);
    const fila = page.locator('[data-card-row]').filter({ hasText: "Brian Ortega" });
    const boton = fila.locator(".tog");
    if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
    const panel = fila.locator('[data-testid="card-row-panel"]');
    await expect(panel).toBeVisible();
    const cuadros = await panel.locator(".rx__f--b .racha li[data-date]").evaluateAll((lis) =>
      lis.map((li) => ({ fecha: li.getAttribute("data-date") ?? "", x: li.getBoundingClientRect().left })),
    );
    expect(cuadros.length, `a ${width}: Ortega sin cuadros de racha`).toBeGreaterThan(1);
    expect(cuadros.length).toBeLessThanOrEqual(5);
    // Más reciente a la izquierda: de izquierda a derecha, las fechas bajan.
    const porX = [...cuadros].sort((a, b) => a.x - b.x).map((c) => c.fecha);
    expect(porX, `a ${width}: la racha no va de la más reciente (izquierda) a la más antigua`).toEqual(
      [...porX].sort().reverse(),
    );
    for (const c of cuadros) {
      expect(c.fecha < "2026-11-21", `a ${width}: ${c.fecha} es de la velada o posterior`).toBe(true);
      expect(c.fecha, "la pelea cancelada con Moicano (19-sep) cuenta en la racha").not.toBe("2026-09-19");
    }
    // Y la comparativa física (5.19) sigue en el mismo desplegable.
    await expect(panel.getByRole("table", { name: /^Comparativa física/ })).toBeVisible();
    await expectNoHorizontalOverflow(page, `${DOHA} desplegado a ${width}`);
    await boton.click();
    await expect(panel).toBeHidden();
  }
});

/**
 * El próximo evento, por el «Ver la cartelera del …» del hero de la portada
 * (s22, tanda 5: antes, el «Ver cartelera» de la tarjeta «PRÓXIMO EVENTO»).
 */
async function proximoEvento(page: Page): Promise<string | null> {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const enlace = page
    .locator("section:has(h1)")
    .first()
    .getByRole("link", { name: /^Ver la cartelera del / });
  if ((await enlace.count()) === 0) return null;
  const href = await enlace.first().getAttribute("href");
  expect(href, "el enlace «Ver cartelera» no lleva a un evento").toMatch(/^\/eventos\/\d+$/);
  return href;
}

test("el próximo evento: las caras a color, «Favorito de las casas» en cada fila y el póster junto a los botones", async ({
  page,
}) => {
  const href = await proximoEvento(page);
  test.skip(href === null, "la portada no tiene próximo evento: no hay cartelera próxima que medir");
  await abrirTarjeta(page, href!);
  for (const width of [390, 768, 1024, 1440]) {
    await asentar(page, width);
    const m = await medirTarjeta(page);
    const donde = `${href} a ${width}`;
    expect(m.caras, `${donde}: no se midieron las dos caras de cada fila`).toHaveLength(m.filas * 2);
    expect.soft(m.fallos, `${donde}: piezas fuera de su sitio`).toEqual([]);
    for (const cara of m.caras) {
      expect.soft(cara.gris, `${donde}: ${cara.donde} en gris en una velada sin disputar`).toBe(false);
      expect.soft(cara.ancho, `${donde}: ${cara.donde}`).toBeCloseTo(CARA_TARJETA(width), 0);
      expect.soft(cara.alto, `${donde}: ${cara.donde} de alto`).toBeCloseTo(ALTO_TARJETA(width), 0);
    }
    expect.soft(m.marcas, `${donde}: marcas V/D en una velada sin disputar`).toBe(0);
    await expectNoHorizontalOverflow(page, donde);
  }
  // 5.12: el ranking (#n o C) sigue pegado al nombre en la fila del próximo.
  const rangos = await page.locator('[data-testid="card-row"] .fr__n small i').allTextContents();
  expect(
    rangos.filter((t) => /^(#\d+|C) · $/.test(t)).length,
    `${href}: ninguna fila enseña el ranking (#n o C) junto al nombre`,
  ).toBeGreaterThan(0);
  // rotulo-casas: lo que sale de las cuotas dice «Favorito de las casas».
  const filas = page.locator('[data-testid="card-row"]');
  const total = await filas.count();
  await expect(filas.locator(".fr__fav", { hasText: "Favorito de las casas" })).toHaveCount(total);
  await expect(page.locator('[data-testid="card-row"]', { hasText: "Favorito del mercado" })).toHaveCount(0);
  // El póster (5.2), si lo hay, dentro del evento y AL LADO de los botones.
  const poster = page.locator(".ev-poster img");
  if ((await poster.count()) === 0) {
    test.info().annotations.push({ type: "aviso", description: `${href} no tiene póster: no se ha medido` });
    return;
  }
  await asentar(page, 1280);
  const [p, b] = await Promise.all([poster.boundingBox(), page.locator(".ev-act__btns").boundingBox()]);
  expect(p && b, "sin póster o sin botones").toBeTruthy();
  expect(b!.x, "los botones no van a la derecha del póster").toBeGreaterThan(p!.x + p!.width);
  expect(b!.y, "los botones no van a la altura del póster").toBeLessThan(p!.y + p!.height);
});

// final/v2/evento-proximo.html §1: el estelar del próximo evento, en el cara a
// cara único (data-face-off="event"), con el h1 dentro, las dos fotos a la
// misma altura, «Próxima velada» y «Predecir esta pelea» con la pareja cargada.
test("el próximo evento: el estelar en cara a cara, con «Próxima velada» y «Predecir esta pelea»", async ({ page }) => {
  const href = await proximoEvento(page);
  test.skip(href === null, "la portada no tiene próximo evento: no hay estelar que medir");
  await abrirTarjeta(page, href!);
  const cara = page.locator('[data-face-off="event"]');
  test.skip(
    (await cara.count()) === 0,
    `${href}: sin estelar conocido o con un rival por anunciar, la cabecera va sin cara a cara`,
  );
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(cara.locator("h1")).toHaveCount(1);
  await expect(cara.getByRole("heading", { level: 2, name: "Próxima velada" })).toBeVisible();
  const predecir = cara.getByRole("link", { name: /Predecir esta pelea/ });
  await expect(predecir).toHaveAttribute("href", /^\/enfrentamiento\?red=\d+&blue=\d+$/);
  await expect(cara.locator(".ev-poster img")).toHaveAttribute("loading", "lazy");
  for (const width of [390, 768, 1024, 1440]) {
    await asentar(page, width);
    const fotos = await cara.locator(".cara__ph").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), alto: Math.round(r.height) };
      }),
    );
    expect(fotos, `${href} a ${width}: no hay dos fotos`).toHaveLength(2);
    expect(Math.abs(fotos[0].top - fotos[1].top), `${href} a ${width}: las cabezas no van a la par`).toBeLessThanOrEqual(1);
    expect(fotos[0].alto, `${href} a ${width}`).toBe(fotos[1].alto);
    await expectNoHorizontalOverflow(page, `${href} (cara a cara) a ${width}`);
  }
});

// n-27 (14-dic): neither row can be reached on a normal weekday, so nothing
// measured them between nights. Their saved HTML (pinned to the component by
// event-bout-row.test.ts), in the real page with its real CSS, every day.
const COPIAS = path.join(__dirname, "..", "src", "components", "__snapshots__");

async function meterFila(page: Page, copia: string, cancelada: boolean): Promise<void> {
  const html = readFileSync(path.join(COPIAS, `event-bout-row.${copia}.html`), "utf8");
  await page.evaluate(
    ({ html, cancelada }) => {
      document.querySelector("#fila-guardada")?.remove();
      const caja = document.createElement("div");
      caja.id = "fila-guardada";
      caja.className = "evd";
      caja.innerHTML = cancelada
        ? `<section class="band"><div class="wrap"><details open class="ev-cancel"><summary>Peleas canceladas (1)</summary><div class="ev-cancel__rows">${html}</div></details></div></section>`
        : `<section class="band"><div class="wrap"><div class="board">${html}</div></div></section>`;
      document.querySelector("main")!.prepend(caja);
    },
    { html, cancelada },
  );
}

test("la fila del directo, de su copia guardada: cada pieza en su sitio de 320 a 1440, en la placa de su esquina", async ({
  page,
}) => {
  await abrirTarjeta(page, DOHA);
  for (const copia of ["fila-grande.terminada", "fila-grande.por-empezar"]) {
    await meterFila(page, copia, false);
    for (const width of [320, ...ANCHOS_CORTOS, 1440]) {
      const m = await comprobarFilasGrandes(page, copia, width);
      expect(m.filas, `${copia} a ${width}`).toBe(1);
      expect(m.chevrons, `${copia} a ${width}: sin el botón de la comparativa`).toBe(1);
      // El ganador dice GANA; el perdedor, en gris. Sin resultado, ni lo uno ni lo otro.
      const terminada = copia.endsWith("terminada");
      expect.soft(m.insignias.GANA, `${copia} a ${width}: GANA`).toBe(terminada ? 1 : 0);
      expect.soft(m.insignias["TÍTULO"], `${copia} a ${width}: Título`).toBe(1);
      const placas = await page.locator("#fila-guardada .pf").evaluateAll((els) => els.map((el) => [...el.classList]));
      expect.soft(placas[0], `${copia}: la roja`).toContain("pf--red");
      expect.soft(placas[1], `${copia}: la azul`).toContain("pf--blue");
      expect.soft(placas.map((c) => c.includes("pf--dim")), `${copia}: en gris, solo quien pierde`).toEqual([false, terminada]);
    }
  }
});

test("la fila de «Peleas canceladas», de su copia guardada: pequeña, en placa gris y cada pieza en su sitio", async ({
  page,
}) => {
  await abrirTarjeta(page, DOHA);
  await meterFila(page, "fila-de-siempre.sin-comparativa", true);
  for (const width of [320, ...ANCHOS_CORTOS, 1440]) {
    await asentar(page, width);
    const m = await medir(page, "canceladas");
    expect(m.filas, `a ${width}`).toBe(1);
    expect.soft(m.fallos, `a ${width}: piezas fuera de su sitio`).toEqual([]);
    for (const cara of m.caras) {
      expect.soft(cara.alto, `a ${width}: ${cara.donde}`).toBeCloseTo(LADO_PEQUENO(width), 0);
      expect.soft(cara.ancho, `a ${width}: ${cara.donde}`).toBeCloseTo(LADO_PEQUENO(width) * PLACA, 0);
      // The copy is rendered outside Next, with next/image's own srcset: what must
      // not be there is ufc.com's original.
      expect.soft(cara.srcset ?? "", `${cara.donde} sin original`).not.toContain("500w");
    }
    await expect(page.locator("#fila-guardada .pf--none")).toHaveCount(2);
    await expectNoHorizontalOverflow(page, `canceladas a ${width}`);
  }
});

// The review of 14-dic: the comparison's button takes 36 px from the row and the
// «Título» plate 50 more, and a long country ended under the plate (at 390, «Kazajistán»,
// «Azerbaiyán», «República Dominicana»). The widest word of each corner, with and
// without the button and the plate, around every width where the row changes.
test("ningún país se sale de su esquina, con y sin botón, con y sin «Título», de 320 a 1440", async ({ page }) => {
  await abrirTarjeta(page, DOHA);
  const parejas = [
    ["Kazajistán", "República Democrática del Congo"],
    ["Bosnia y Herzegovina", "Azerbaiyán"],
    ["República Dominicana", "Luxemburgo"],
  ];
  for (const copia of [
    "fila-de-siempre.con-comparativa",
    "fila-de-siempre.sin-comparativa",
    "fila-grande.terminada",
    "fila-grande.por-empezar",
  ]) {
    const cancelada = copia.startsWith("fila-de-siempre");
    for (const titulo of [true, false]) {
      await meterFila(page, copia, cancelada);
      if (!titulo) await page.locator("#fila-guardada .plate--gold").evaluate((el) => el.remove());
      for (const width of [320, 346, 360, 380, 381, 390, 400, 403, 404, 412, 430, 639, 640, 768, 1024, 1440]) {
        await asentar(page, width);
        for (const pareja of parejas) {
          await page.locator("#fila-guardada .pais__n").evaluateAll(
            (els, pareja) => els.forEach((el, i) => (el.textContent = pareja[i])),
            pareja,
          );
          const m = await medir(page, cancelada ? "canceladas" : "cartelera");
          expect(m.filas, `${copia} a ${width}`).toBeGreaterThan(0);
          expect.soft(m.fallos, `${copia} a ${width}, ${titulo ? "con" : "sin"} «Título»: ${pareja.join(" / ")}`).toEqual([]);
        }
      }
    }
  }
});

test("las «Peleas canceladas» de un evento futuro siguen pequeñas (36/48 px)", async ({ page }) => {
  // La de la semana, si tiene; si no, la primera de «Próximos» que tenga.
  await page.goto("/eventos");
  const enlaces = await page.locator('a[href^="/eventos/"]').evaluateAll((as) =>
    [...new Set(as.map((a) => a.getAttribute("href") ?? ""))].filter((h) => /^\/eventos\/\d+$/.test(h)),
  );
  let conCanceladas: string | null = null;
  for (const href of enlaces.slice(0, 10)) {
    await page.goto(href);
    if ((await page.locator("summary", { hasText: "Peleas canceladas" }).count()) > 0) {
      conCanceladas = href;
      break;
    }
  }
  test.skip(conCanceladas === null, "ningún evento de «Próximos» tiene peleas canceladas");
  await abrirTarjeta(page, conCanceladas!);
  await page.locator("summary", { hasText: "Peleas canceladas" }).click();
  for (const width of [390, 1280]) {
    await asentar(page, width);
    const m = await medir(page, "canceladas");
    expect(m.filas, `${conCanceladas} a ${width}: no se ven las canceladas al abrirlas`).toBeGreaterThan(0);
    expect.soft(m.fallos, `${conCanceladas} a ${width}: canceladas fuera de su sitio`).toEqual([]);
    for (const cara of m.caras) {
      expect.soft(cara.alto, `${conCanceladas} a ${width}: cancelada ${cara.donde}`).toBeCloseTo(LADO_PEQUENO(width), 0);
      expect.soft(cara.srcset, `${conCanceladas}: cancelada ${cara.donde} sin original`).toBeNull();
    }
    // Y la cartelera de al lado, con su fila propia (s22, tanda 4: antes la
    // fila grande de 72/96 px; ahora la cara de 56 px, 52 hasta 700, r-9).
    const cartelera = await medirTarjeta(page);
    expect(cartelera.caras.length).toBeGreaterThan(0);
    for (const cara of cartelera.caras) {
      expect.soft(cara.ancho, `${conCanceladas} a ${width}: ${cara.donde}`).toBeCloseTo(CARA_TARJETA(width, cara.res), 0);
    }
  }
});

// s22, tanda 4 (final/v2/ufc-hoy.html). BEFORE: /ufc-hoy drew the live row
// every day (caras de 72/96 con el original). NOW, out of the live window, the
// event page's own row (EventCardRow: the face of every fighter, 56/52 px since r-9, no
// photo → silhouette) and the main event's two faces in the side panel; with
// the event LIVE it is still the scoreboard's row, measured as before (tanda 6).
test("/ufc-hoy: la cartelera con la cara de cada luchador y el estelar con sus dos caras", async ({ page }) => {
  await page.goto("/ufc-hoy");
  await esperarHidratacion(page);
  const directo = page.locator('[data-testid="bout-row"]:visible').first();
  const tarjeta = page.locator('[data-testid="card-row"]:visible').first();
  const vacio = page.locator("p:visible").filter({ hasText: SIN_CARTELERA["/ufc-hoy"] }).first();
  await expect(directo.or(tarjeta).or(vacio).first(), "/ufc-hoy no pinta cartelera ni dice que no haya velada").toBeVisible({
    timeout: 15_000,
  });
  test.skip(
    await vacio.isVisible(),
    "/ufc-hoy dice «Ahora mismo no hay ninguna velada anunciada en el calendario.»: no pinta cartelera",
  );
  await page.evaluate(() => document.fonts.ready);
  if (await directo.isVisible()) {
    // La velada en directo: la fila del directo, igual que antes.
    for (const width of ANCHOS_CORTOS) await comprobarFilasGrandes(page, "/ufc-hoy", width);
    return;
  }
  for (const width of ANCHOS_TARJETA) {
    await asentar(page, width);
    const m = await medirTarjeta(page);
    const donde = `/ufc-hoy a ${width}`;
    expect(m.filas, `${donde}: sin filas`).toBeGreaterThan(0);
    expect(m.caras, `${donde}: no se midieron las dos caras de cada fila`).toHaveLength(m.filas * 2);
    expect.soft(m.fallos, `${donde}: piezas fuera de su sitio`).toEqual([]);
    for (const cara of m.caras) {
      expect.soft(cara.ancho, `${donde}: ${cara.donde} mide ${cara.ancho} px`).toBeCloseTo(CARA_TARJETA(width, cara.res), 0);
    }
    // Lo destacado: el estelar con sus dos caras (foto o silueta), si se sabe cuál es.
    const estelar = page.locator(".vel__x");
    if ((await estelar.count()) > 0) {
      const caras = await page.locator(".vel__face").evaluateAll((els) =>
        els.map((el) => ({ img: !!el.querySelector("img"), ancho: el.getBoundingClientRect().width })),
      );
      expect.soft(caras, `${donde}: el estelar sin sus dos caras`).toHaveLength(2);
      for (const c of caras) {
        expect.soft(c.img, `${donde}: una cara del estelar sin <img>`).toBe(true);
        expect.soft(c.ancho, `${donde}: cara del estelar`).toBeCloseTo((width <= 640 ? 80 : 104) * 1.02, 0);
      }
    }
    await expectNoHorizontalOverflow(page, donde);
  }
});

// ── /en-vivo, el marcador del directo ──
// Tanda 6b, B12 (enmienda 9): la cartelera de /en-vivo es la fila del directo
// (LiveBoutRow, final/v2/directo.html): columna de estado de 150 px con su placa
// y su línea, caras de 40 px (36 a ≤ 480, D6) en TODAS las filas y una clase
// .fr--{fin|live|seal|next|pend} por estado. Sin desplegable (D3). Se abre con
// los datos fijos (EN_VIVO_FIXTURE=1 y la cookie), así que mide lo mismo un
// martes que un sábado; contra un servidor sin ese modo es ROJO, no un salto.

type BloqueEnVivo = {
  estado: string;
  clase: string;
  /** [n-20] el combate terminado con la velada en marcha: una línea, sin caras ni placa */
  linea: boolean;
  filaTop: number;
  caras: number[];
  columna: number;
};

async function bloquesEnVivo(page: Page): Promise<BloqueEnVivo[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="bout-row"]')]
      .filter((fila) => fila.checkVisibility())
      .map((fila) => {
        const st = fila.querySelector<HTMLElement>(".fr__st");
        return {
          estado: st?.textContent?.replace(/\s+/g, " ").trim() ?? "",
          clase: [...fila.classList].find((c) => c.startsWith("fr--")) ?? "",
          linea: fila.classList.contains("frl"),
          filaTop: Math.round(fila.getBoundingClientRect().top + window.scrollY),
          caras: [...fila.querySelectorAll<HTMLElement>(".fr__av")].map((c) =>
            Math.round(c.getBoundingClientRect().width),
          ),
          columna: st ? Math.round(st.getBoundingClientRect().width) : 0,
        };
      }),
  );
}

// [b-sellando-corta] 7-dic: the sealing row's plate is «Esperando» (it was «Sellando»).
const PLACA_EN_VIVO = /^(Finalizada|En curso|Esperando|A continuación|Por empezar)/;
// c4 (4-dic): 56 px desde 1240 px, como /eventos; 40 en medio y 36 en el móvil.
const CARA_EN_VIVO = (ancho: number) => (ancho <= 480 ? 36 : ancho >= 1240 ? 56 : 40);

for (const fijo of ["combate", "previa"] as const) {
  test(`/en-vivo (${fijo}): la fila del directo, con su columna de estado y las caras de 56/40/36 px${fijo === "combate" ? ", y el refresco quieto" : ""}`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    const host = new URL(baseURL ?? "http://localhost:3217").hostname;
    await context.addCookies([{ name: "en_vivo_fixture", value: fijo, domain: host, path: "/" }]);
    await page.goto("/en-vivo");
    await expect(
      page.locator(`[data-en-vivo-fixture="${fijo}"]`),
      "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
    ).toHaveCount(1, { timeout: 90_000 });
    await esperarHidratacion(page);
    await page.evaluate(() => document.fonts.ready);

    for (const width of ANCHOS_CORTOS) {
      await asentar(page, width);
      const donde = `/en-vivo (${fijo}) a ${width}`;
      const bloques = await bloquesEnVivo(page);
      // La 1100 tiene 12 combates.
      expect(bloques.length, `${donde}: filas`).toBe(12);
      for (const b of bloques) {
        expect.soft(b.clase, `${donde}: una fila sin su clase de estado`).toMatch(/^fr--(fin|live|seal|next|pend)$/);
        expect.soft(b.linea, `${donde}: en una línea, solo los terminados`).toBe(b.clase === "fr--fin");
        if (b.linea) continue;
        expect.soft(b.estado, `${donde}: la columna de estado dice «${b.estado}»`).toMatch(PLACA_EN_VIVO);
        expect.soft(b.caras, `${donde}: las caras de «${b.estado}»`).toEqual([CARA_EN_VIVO(width), CARA_EN_VIVO(width)]);
        // Por encima de 1100 la columna de estado es la de la maqueta: 150 px.
        if (width > 1100) expect.soft(b.columna, `${donde}: la columna de estado`).toBeCloseTo(150, 0);
      }
      const enCurso = bloques.filter((b) => b.clase === "fr--live");
      if (fijo === "combate") {
        expect(enCurso.map((b) => b.estado.slice(0, 8)), `${donde}: un combate «En curso»`).toEqual(["En curso"]);
      } else {
        expect(enCurso, `${donde}: en la previa no hay nada en curso`).toEqual([]);
      }
      await expectNoHorizontalOverflow(page, donde);
    }
    if (fijo !== "combate") return;

    // El refresco del directo (AutoRefresh cada 20 s; desde s3 es la Server
    // Action refrescarDirecto, un POST con cabecera next-action, no un GET rsc):
    // nada se mueve si no cambia nada. Los datos fijos son el mismo instante en
    // cada pasada, así que no cambia nada.
    await asentar(page, 390);
    const antes = await bloquesEnVivo(page);
    const refresco = page.waitForRequest(
      (peticion: Request) =>
        new URL(peticion.url()).pathname === "/en-vivo" &&
        peticion.method() === "POST" &&
        Boolean(peticion.headers()["next-action"]),
      { timeout: 45_000 },
    );
    await (await refresco).response();
    await page.waitForTimeout(1_000);
    const despues = await bloquesEnVivo(page);
    expect(despues.map((b) => b.estado), "el refresco cambió los estados (¿cambió el directo de verdad?)").toEqual(
      antes.map((b) => b.estado),
    );
    expect(despues.map((b) => b.filaTop), "el refresco movió las filas").toEqual(antes.map((b) => b.filaTop));
  });
}

// ── El esqueleto de carga de la ficha, contra la página que llega ──
// De «Próximos» se pincha la primera velada con póster y cartelera, con la
// navegación RSC RETENIDA (la cabecera rsc, sin next-router-prefetch):
// mientras, se ve loading.tsx. Se mide y se suelta.
//
// s22, tanda 4, «evento» (29-nov). ANTES se medían el póster grande encima del
// título, la fila grande (caras de 72/96) y la columna del chevron. AHORA: el
// póster pequeño junto a los botones (.ev-poster), la primera fila de la
// cartelera (.fr), la cara de 56/52 px (.fr__av, r-9) y el botón de 44 px (.tog).
//
// 🪤 TOLERANCIA DECLARADA de la primera fila y del póster: el esqueleto no sabe
// qué evento llega y dibuja un h1 de una línea y una fila de botones; un
// nombre de dos líneas o los botones partidos en el móvil mueven la cartelera.
// Medido el 29-nov con la 1097 (UFC 335): sin la línea de la sede el
// esqueleto caía 48 px arriba a 390, 47 a 768 y 12 a 1280.
const TOLERANCIA_PRIMERA_FILA: Record<number, number> = { 390: 60, 768: 40, 1280: 30 };
// La altura de una fila: la real crece si un nombre parte de línea.
const TOLERANCIA_ALTO_FILA = 40;
// 🪤 EL TITULAR SOBRE LA CARTELERA SALE DE LAS CUOTAS (cardHeadline): una
// velada lejana no tiene ninguna y la página no lo pinta. El esqueleto lo
// reserva siempre (dibuja la de la semana, la que más se abre). Megatest de
// t1/integra-1206, 6-dic: acabada la 1105, la 1097 pasó a «la semana» y la
// primera fila de «Próximos» fue la 1104 (16-ene, 0 de 13 combates con cuotas):
// su cartelera caía 155-165 px más arriba que la del esqueleto, igual en main
// (loading.tsx y esa condición no cambian en la rama). Sin titular en la página
// real, a la fila del esqueleto se le descontaba SU bloque del titular.
// [b-esqueleto] (el dueño, 7-dic): ya no. Sin cuotas la página pinta también un
// titular (la fecha y los combates, cardHeadlineNoOdds), así que la página real
// LLEVA SIEMPRE titular y la primera fila se compara sin descuento.

type MedidaCarga = {
  poster: { left: number; top: number; width: number; height: number } | null;
  primeraFila: number | null;
  altoFila: number | null;
  /** Del titular sobre la cartelera (.card-top) a su rótulo (.grp); null si no hay titular. */
  bloqueTitular: number | null;
  cara: number | null;
  boton: number | null;
};

async function medirCarga(page: Page, que: "esqueleto" | "real"): Promise<MedidaCarga> {
  return page.evaluate((que) => {
    const visible = (el: Element) => (el as HTMLElement).checkVisibility();
    const fila = [
      ...document.querySelectorAll(que === "real" ? '[data-testid="card-row"]' : "[data-skeleton-row]"),
    ].find(visible);
    const posterEl = [
      ...document.querySelectorAll(que === "real" ? ".ev-poster img" : "[data-skeleton-poster] > :first-child"),
    ].find(visible);
    const r = posterEl?.getBoundingClientRect();
    const titular = [...document.querySelectorAll(".card-top")].find(visible);
    const rotulo = titular ? [...document.querySelectorAll(".grp")].find(visible) : undefined;
    return {
      poster: r ? { left: r.left, top: r.top + window.scrollY, width: r.width, height: r.height } : null,
      primeraFila: fila ? fila.getBoundingClientRect().top + window.scrollY : null,
      altoFila: fila ? fila.getBoundingClientRect().height : null,
      bloqueTitular:
        titular && rotulo ? rotulo.getBoundingClientRect().top - titular.getBoundingClientRect().top : null,
      cara: fila?.querySelector(".fr__av")?.getBoundingClientRect().width ?? null,
      boton: fila?.querySelector(".tog")?.getBoundingClientRect().width ?? null,
    };
  }, que);
}

test("el esqueleto de la ficha cae donde cae la página: póster, primera fila, caras y botón, a 390, 768 y 1280", async ({
  page,
}) => {
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/eventos");
    // La primera velada de «Próximos» CON póster y con cartelera: el esqueleto
    // dibuja siempre el póster y las filas. Cuál es cambia cada semana.
    const fila = page
      .locator("[data-event-row]")
      .filter({ has: page.locator('img[alt^="Póster de"]') })
      .filter({ hasNotText: "Cartelera por confirmar" })
      .locator("a.ev__go")
      .first();
    const semana = page
      .locator("[data-week]")
      .filter({ has: page.locator(".wk__poster") })
      .filter({ hasNotText: "Cartelera por confirmar" })
      .locator(".wk__name a")
      .first();
    const tarjeta = (await fila.count()) > 0 ? fila : semana;
    test.skip(
      (await tarjeta.count()) === 0,
      "ninguna velada de «Próximos» tiene póster y cartelera: el esqueleto no tiene con qué compararse",
    );
    const href = (await tarjeta.getAttribute("href")) ?? "";
    expect(href).toMatch(/^\/eventos\/\d+$/);
    await esperarHidratacion(page);

    // Se retiene la navegación a la ficha hasta haber medido el esqueleto.
    let soltar = () => {};
    const suelta = new Promise<void>((ok) => {
      soltar = ok;
    });
    await page.route(`**${href}*`, async (route) => {
      const cabeceras = route.request().headers();
      if (cabeceras["rsc"] && !cabeceras["next-router-prefetch"]) await suelta;
      return route.continue();
    });
    await tarjeta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800); // que llegue el prefetch del esqueleto
    await tarjeta.click();
    await expect(
      page.locator("[data-skeleton-row]:visible").first(),
      `${href} a ${width}: no sale el esqueleto de la ficha`,
    ).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const esqueleto = await medirCarga(page, "esqueleto");
    soltar();
    await expect(page.locator('[data-testid="card-row"]:visible').first()).toBeVisible();
    await esperarHidratacion(page);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0));
    const real = await medirCarga(page, "real");
    await page.unroute(`**${href}*`);

    const donde = `${href} a ${width}`;
    console.log(`${donde}: esqueleto ${JSON.stringify(esqueleto)} · real ${JSON.stringify(real)}`);
    expect(esqueleto.poster, `${donde}: el esqueleto sin póster`).not.toBeNull();
    expect(real.poster, `${donde}: la tarjeta tenía póster y la ficha no`).not.toBeNull();
    for (const k of ["left", "width", "height"] as const) {
      expect.soft(Math.abs(esqueleto.poster![k] - real.poster![k]), `${donde}: póster, ${k}`).toBeLessThanOrEqual(1);
    }
    expect
      .soft(Math.abs(esqueleto.poster!.top - real.poster!.top), `${donde}: póster, top`)
      .toBeLessThanOrEqual(TOLERANCIA_PRIMERA_FILA[width]);
    expect.soft(esqueleto.cara, `${donde}: la cara del esqueleto`).toBeCloseTo(real.cara ?? 0, 0);
    expect.soft(esqueleto.boton, `${donde}: el botón de desplegar`).toBeCloseTo(real.boton ?? 0, 0);
    expect
      .soft(Math.abs((esqueleto.altoFila ?? 0) - (real.altoFila ?? 0)), `${donde}: alto de la primera fila`)
      .toBeLessThanOrEqual(TOLERANCIA_ALTO_FILA);
    expect(esqueleto.bloqueTitular, `${donde}: el esqueleto sin titular sobre la cartelera`).not.toBeNull();
    // [b-esqueleto]: con o sin cuotas, la página pinta su titular sobre la cartelera.
    expect(real.bloqueTitular, `${donde}: la página sin titular sobre la cartelera`).not.toBeNull();
    expect
      .soft(
        Math.abs((esqueleto.primeraFila ?? 0) - (real.primeraFila ?? 0)),
        `${donde}: la primera fila del esqueleto en y=${esqueleto.primeraFila} y la real en y=${real.primeraFila}`,
      )
      .toBeLessThanOrEqual(TOLERANCIA_PRIMERA_FILA[width]);
  }
});

// [b-esqueleto] (el dueño, 7-dic-2026): una velada próxima lleva SIEMPRE titular
// sobre la cartelera. Con cuotas, el favorito más claro (cardHeadline); sin ellas
// (una velada lejana: la 1104 a 7-dic, 0 de 13 combates con cuota), la fecha y los
// combates (cardHeadlineNoOdds). FALLA con el código viejo en la que no tiene cuotas.
// Depende de lo que haya en la base: cuando las casas pongan cuota a todas, ya no
// pasa por el camino sin cuotas. El cableado de la página lo fija, sin base,
// src/app/eventos/[id]/event-page.test.ts («the headline over the card»). Aquí no se
// sale en verde sin mirar nada: tiene que haber veladas y al menos una con filas.
test("toda velada próxima con cartelera lleva titular sobre ella, tenga cuotas o no", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/eventos");
  const hrefs = await page.evaluate(() => {
    const out = new Set<string>();
    for (const el of document.querySelectorAll<HTMLElement>("[data-event-row], [data-week]")) {
      if (/Cartelera por confirmar/.test(el.textContent ?? "")) continue;
      const a = el.querySelector<HTMLAnchorElement>('a[href^="/eventos/"]');
      const href = a?.getAttribute("href");
      if (href && /^\/eventos\/\d+$/.test(href)) out.add(href);
    }
    return [...out].slice(0, 4);
  });
  expect(hrefs.length, "no hay veladas en «Próximos» con cartelera: la prueba no mira nada").toBeGreaterThan(0);
  const miradas: string[] = [];
  for (const href of hrefs) {
    await page.goto(href);
    const filas = page.locator('[data-testid="card-row"]');
    if ((await filas.count()) === 0) {
      // En directo o sin filas: no aplica, pero queda dicho.
      testInfo.annotations.push({ type: "sin filas", description: href });
      continue;
    }
    // El <p> de la página: el esqueleto de loading.tsx dibuja un <div class="titular">.
    const titular = page.locator(".card-top p.titular:visible");
    await expect(titular, `${href}: sin titular sobre la cartelera`).toBeVisible();
    await expect(titular.locator("b"), `${href}: el titular sin su cifra`).toHaveText(/^\d+$/);
    const sinCuotas = /\d+ combates?(, con | en la cartelera)/.test((await titular.textContent()) ?? "");
    miradas.push(`${href} (${sinCuotas ? "sin cuotas" : "con cuotas"})`);
  }
  expect(miradas.length, `ninguna de ${hrefs.join(", ")} tiene filas: la prueba no mira nada`).toBeGreaterThan(0);
  testInfo.annotations.push({ type: "titulares mirados", description: miradas.join(", ") });
});
