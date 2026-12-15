import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test as base, type Browser, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// ── /clasificacion: caras grandes en relieve y el campeón con su marco dorado ──
//
// Lo pidió el dueño el 21-oct-2026: «ya que remodelamos el chip de luchadores,
// con fotos más grandes y nítidas, vamos a hacer lo mismo con el chip de
// clasificación, y seguimos manteniendo la foto del campeón con el borde dorado
// y dándole su importancia». Lo que se vigila, con cifras FIJAS del diseño
// (ranking-division-card.tsx) y no deducidas de lo que pinta la página:
//   · La cara de cada fila mide 75 px de alto (antes, un cuadrado de 36) y la
//     del campeón 120 (antes, 68 dentro de su marco de 72).
//   · El campeón conserva el marco dorado: el color de su borde es ámbar.
//   · Cada cara de ufc.com ofrece la guardada (256) y el original (500), y el
//     navegador baja el original SOLO donde hace falta: en las filas a 3x y en
//     el campeón a 2x y 3x. A 1x, ningún original en toda la página.
//   · Sin desbordamiento de 360 a 1920 y ningún nombre cortado; tampoco el
//     texto del bloque del campeón («Campeón» o «Campeona», el apodo, el
//     récord), y se miden TODOS los bloques de campeón de la página.
//   · «CAMPEONA» (30-oct-2026) mide 89,9 px y la columna de su etiqueta, 82 a
//     360: SOLO en tarjetas de menos de 21rem (336 px) la etiqueta se aprieta
//     (letter-spacing 0,1em, hueco de 4 px y trofeo de 12 px). En las demás,
//     la de siempre (0,18em, 6 px y 14 px): el 390 del dueño no cambia.
//   · La foto no repite el nombre al lector de pantalla: lo dice el enlace.
//   · En oscuro el marco sigue dorado (amber-400), no solo en claro.
//   · El foco de teclado dibuja un anillo de 2 px alrededor de TODA la fila.
//   · WebKit pinta la página entera: un drop-shadow en la <img> dentro de la
//     animación de entrada dejaba un cuadro de 32×32 sin pintar en la esquina
//     de cada tarjeta (blanco en oscuro). Las cuentas de geometría no lo ven.
//
// 🪤 Los selectores valen para la versión de antes Y para la de ahora (filas =
// `main ol > li`, caras = img con alt «Foto de…» o «Silueta de…», campeón = el
// bloque con la etiqueta «Campeón» o «Campeona», /^Campe(ón|ona)$/): contra
// producción, el test tiene que fallar por lo que mide, no por un data-testid
// que entonces no existía. Que se han medido TODOS los bloques se comprueba
// contando `.ranking-champion`, la clase con la que se pinta el bloque (también
// en la versión de antes), no por un data-testid. Con el texto exacto
// «Campeón» de la primera versión, las tres campeonas habrían dejado de
// medirse en silencio y el test habría seguido en verde (8 de 11 bloques, justo
// el mínimo que pedía).
//
// 🪤 Las fotos externas se sirven ENLATADAS con su medida real: 256×160 la
// guardada de ufc.com, 500×325 su original (un /images/ de ufc.com SIN
// /styles/) y 350×254 la de ESPN (la de verdad es 600×436, la misma forma).
//
// ── Y la barra de saltos (21-oct-2026, «haz la barra de saltos de la
// clasificación») ──
//
// Con las caras grandes la página mide 19.720 px en un móvil de 390 y no tenía
// índice. Lo que se vigila, con cifras FIJAS:
//   · Un enlace por tarjeta de división, en el orden de la página, y cada href
//     apunta al id de SU tarjeta. Cada enlace mide 40 px de alto o más.
//   · La barra va FIJA justo debajo de la cabecera del sitio (ni la tapa ni
//     deja hueco: su borde de arriba ES el de abajo de la cabecera) de 360 a
//     1920, también con el valor de reserva del CSS, el de antes de hidratar.
//   · En el móvil, una fila que se desplaza dentro de sí misma, con el borde
//     difuminado que dice que hay más; desde 1024 cabe entera. Sin
//     desbordamiento horizontal de la página en ningún ancho.
//   · Al pulsar «Pluma» (390 y 1280), la cabecera de su tarjeta queda visible
//     justo debajo de la barra, sin nada encima, y su enlace es el activo
//     (aria-current="location"). Lo mismo con el enlace directo al cargar,
//     y la fila del móvil se desplaza sola para enseñar el activo.
//   · Tras bajar miles de px, la barra sigue pegada a la cabecera y el activo
//     es la división que se ve: Pluma en 390, Semipesado en 1280.
//   · Con el teclado se llega a la barra (en su orden) y Enter salta.
//   · Con «reducir movimiento» el salto es instantáneo; sin él, suave.
// Y lo que cazó la revisión de la primera versión (21-oct), cada test visto en
// rojo contra ella:
//   · Atrás desde la ficha de un luchador vuelve al sitio EXACTO (±20 px), tras
//     un salto o un enlace directo: Chromium iba al #hash que seguía en la
//     dirección y perdía hasta una tarjeta entera.
//   · Un hash mal formado (#%) no tumba la página.
//   · La activa no se queda atrás: ni rozando la línea de 1 en 1 px (390), ni
//     en un salto de golpe al final; arriba del todo no hay ninguna.
//   · En escritorio la activa siempre se ve bajo la barra, sin parpadeos, y se
//     enciende la fila entera que se lee (las 13 divisiones, no 6).
//   · Con el menú del móvil abierto, la barra no baja con él: el menú la tapa.
//   · Cada enlace dice su división entera al lector de pantalla.
//   · Un enlace directo que hidrata tarde no devuelve a la tarjeta a quien ya
//     bajó leyendo.
//
// ── Remodelación «Retransmisión» (s22, 28-nov-2026, final/clasificacion.html) ──
//
// Lo que cambió a propósito, y cómo se mide ahora:
//   · Caras de fila de 58 px (70 en la libra por libra, 54 en el móvil) y la
//     del campeón de 124 (100 en el móvil), sobre su marco con la línea dorada
//     DEBAJO (antes: 75 y 120, con un borde dorado alrededor).
//   · La etiqueta del campeón es una placa dorada ([data-champion-label]) que
//     no se aprieta: se mide que quepa, no su letter-spacing.
//   · En el móvil (≤ 700 px) cada lista enseña sus 5 primeros y «Ver del 6 al
//     15» abre el resto: se miden las filas QUE SE VEN.
//   · Con la página mucho más corta en el móvil (19.720 → ~9.000 px a 390),
//     los recorridos largos de 390 apuntan más abajo.
//   · A 768 todo enlace y botón de <main> mide 32 px de alto o más.
//
// Corre en Chromium Y en WebKit (el dueño mira en un iPhone). Un solo proyecto
// (escritorio-dark): cada test fija su pantalla y su densidad de píxeles.

type Motor = "chromium" | "webkit";
type Pantalla = {
  width: number;
  height: number;
  dpr: number;
  tema?: "light" | "dark";
  movimiento?: "reduce" | "no-preference";
};
type Abierta = { pagina: Page; originales: string[] };
type Abrir = (pantalla: Pantalla) => Promise<Abierta>;

const FIXTURES = path.join(__dirname, "fixtures");
const FOTO_GUARDADA = readFileSync(path.join(FIXTURES, "luchadores-headshot-256x160.png"));
const FOTO_ORIGINAL = readFileSync(path.join(FIXTURES, "headshot-hd-500x325.png"));
const FOTO_ESPN = readFileSync(path.join(FIXTURES, "careo-headshot.png"));

const ORIGINAL = /^https:\/\/www\.ufc\.com\/images\/(?!styles\/)(\d{4}-\d{2}|image)\//;
const GUARDADA = /\/images\/styles\/event_results_athlete_headshot\//;
const SRCSET_HD = / 256w, https:\/\/www\.ufc\.com\/images\/(?!styles\/).+ 500w$/;

// Del 360 del móvil más estrecho al 1920 de un monitor grande, pasando por
// cada corte de la rejilla: 1 columna, 2 (md), 2 con más margen (lg), 3 (xl).
// 600 y 1240: los dos tramos en que TODAS las tarjetas son anchas (nombre de
// fila a 22 px y el campeón al lado de la foto), una columna y dos.
const ANCHOS = [360, 390, 600, 768, 1024, 1240, 1280, 1920];

// El diseño pinta 58 px (54 en el móvil) y 124 (100 en el móvil); el margen
// absorbe el redondeo de subpíxel.
const ALTO_MIN_CARA_FILA = 52;
const ALTO_MIN_CARA_CAMPEON = 96;

// Los culpables de un fallo, sin inundar la salida: los 5 primeros y la cuenta.
function resumen(culpables: string[]): string[] {
  return culpables.length <= 5 ? culpables : [...culpables.slice(0, 5), `… y ${culpables.length - 5} más`];
}

const test = base.extend<{ motor: Motor; abrir: Abrir }, { abrirWebkit: () => Promise<Browser> }>({
  motor: ["chromium", { option: true }],
  // WebKit se lanza a mano y una sola vez por worker: los proyectos de
  // playwright.config.ts son todos Chromium.
  abrirWebkit: [
    async ({ playwright }, ofrecer) => {
      const lanzado: { webkit: Browser | null } = { webkit: null };
      await ofrecer(async () => {
        lanzado.webkit ??= await playwright.webkit.launch().catch((error: unknown) => {
          throw new Error(
            `No arranca WebKit: instálalo con «npx playwright install webkit». (${String(error)})`,
          );
        });
        return lanzado.webkit;
      });
      await lanzado.webkit?.close();
    },
    { scope: "worker" },
  ],
  // Contexto nuevo por pantalla y SIN service worker (el de la PWA sirve el CSS
  // viejo) ni caché compartida: cada srcset se elige desde cero.
  abrir: async ({ motor, browser, abrirWebkit, baseURL }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    const contextos: { close: () => Promise<void> }[] = [];
    await ofrecer(async (pantalla) => {
      const contexto = await navegador.newContext({
        baseURL,
        colorScheme: pantalla.tema ?? "dark",
        reducedMotion: pantalla.movimiento ?? "no-preference",
        viewport: { width: pantalla.width, height: pantalla.height },
        deviceScaleFactor: pantalla.dpr,
        serviceWorkers: "block",
      });
      contextos.push(contexto);
      const pagina = await contexto.newPage();
      const originales: string[] = [];
      await pagina.route("**/*", (route) => {
        const peticion = route.request();
        const url = peticion.url();
        if (url.startsWith(baseURL ?? "http://localhost")) return route.continue();
        if (peticion.resourceType() !== "image") return route.abort();
        if (ORIGINAL.test(url)) {
          originales.push(url);
          return route.fulfill({ status: 200, contentType: "image/png", body: FOTO_ORIGINAL });
        }
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: url.includes("espncdn.com") ? FOTO_ESPN : FOTO_GUARDADA,
        });
      });
      // Registrada DESPUÉS del comodín, gana: la franja «En directo» depende
      // del calendario real.
      await pagina.route("**/api/live/now", (route) =>
        route.fulfill({ status: 200, json: { phase: "none" } }),
      );
      return { pagina, originales };
    });
    for (const contexto of contextos) await contexto.close();
  },
});

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija su pantalla y recorre los dos motores: basta un proyecto",
  );
});

type CaraMedida = {
  nombre: string;
  zona: "fila" | "campeon";
  alto: number;
  // ¿Está dentro de un aria-hidden? (El enlace del nombre ya dice quién es.)
  oculta: boolean;
  // Color del primer borde visible entre la cara y su bloque, como [h, s, a]
  // (tono en grados, saturación y opacidad de 0 a 1), o null si no hay borde.
  borde: [number, number, number] | null;
  // El nombre: cuántas líneas ocupa entero, cuántas enseña y si algo de él se
  // sale de su caja o queda debajo de la columna de movimiento.
  lineas: number;
  lineasVisibles: number;
  cortado: boolean;
  pisaMovimiento: boolean;
  // Solo el campeón: los textos de su bloque (fuera del nombre) que no caben
  // en su caja, a lo ancho (una elipsis) o a lo alto (un line-clamp).
  recortes: string[];
  // Solo el campeón: el texto de su placa dorada. null en una fila.
  etiqueta: { texto: string } | null;
};

// Mide las caras de las filas y de los campeones, y sus nombres, en UN solo
// evaluate. Con la maquetación hecha basta: las cajas de las fotos tienen su
// tamaño por CSS aunque la imagen no haya llegado (loading="lazy").
function medir(pagina: Page): Promise<CaraMedida[]> {
  return pagina.evaluate(() => {
    const CARA = 'img[alt^="Foto de "], img[alt^="Silueta de "]';
    const lienzo = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

    function hsa(color: string): [number, number, number] | null {
      if (!lienzo) return null;
      lienzo.clearRect(0, 0, 1, 1);
      lienzo.fillStyle = color;
      lienzo.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = lienzo.getImageData(0, 0, 1, 1).data;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const d = max - min;
      let h = 0;
      if (d > 0) {
        if (max === r) h = 60 * (((g - b) / d) % 6);
        else if (max === g) h = 60 * ((b - r) / d + 2);
        else h = 60 * ((r - g) / d + 4);
      }
      if (h < 0) h += 360;
      return [Math.round(h), max === 0 ? 0 : d / max, a / 255];
    }

    // Líneas que ocupa el TEXTO del nombre (las que no caben en un line-clamp
    // siguen maquetadas, solo ocultas). Solo nodos de texto: la bandera que
    // iba dentro del enlace en la versión de antes contaría como otra línea.
    function lineasDe(el: Element): number {
      const tops: number[] = [];
      const recorrido = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
        if (!nodo.textContent?.trim()) continue;
        const rango = document.createRange();
        rango.selectNodeContents(nodo);
        for (const r of rango.getClientRects()) if (r.width > 0) tops.push(r.top);
      }
      tops.sort((a, b) => a - b);
      return tops.filter((top, i) => i === 0 || top - tops[i - 1] > 4).length;
    }

    function nombre(bloque: Element, img: HTMLImageElement, zona: "fila" | "campeon") {
      const enlace =
        bloque.querySelector<HTMLElement>('a[href^="/fighters/"]') ??
        bloque.querySelector<HTMLElement>("span.truncate, span.line-clamp-2");
      const movimiento = zona === "fila" ? bloque.querySelector('[role="img"]') : null;
      const cajaNombre = enlace?.getBoundingClientRect();
      const cajaMovimiento = movimiento?.getBoundingClientRect();
      const cortados = enlace
        ? [enlace, ...enlace.querySelectorAll("*")].filter(
            (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline",
          )
        : [];
      const visibles = enlace ? Math.round(enlace.getBoundingClientRect().height / (parseFloat(getComputedStyle(enlace).lineHeight) || 1)) : 0;
      return {
        nombre: (enlace?.textContent ?? img.alt).trim(),
        lineas: enlace ? lineasDe(enlace) : 0,
        lineasVisibles: visibles,
        cortado: cortados.length > 0,
        pisaMovimiento:
          cajaNombre != null && cajaMovimiento != null && cajaNombre.right > cajaMovimiento.left + 0.5,
      };
    }

    // Elementos con texto propio del bloque (no el nombre, que se mide
    // aparte) cuyo contenido se sale de su caja: a lo ancho siempre; a lo alto
    // solo con line-clamp (un texto con leading-none asoma por arriba y por
    // abajo sin estar cortado). Los `inline` no tienen caja que medir.
    function recortesDe(bloque: Element): string[] {
      const enlace = bloque.querySelector('a[href^="/fighters/"]');
      return [...bloque.querySelectorAll<HTMLElement>("*")]
        .filter((el) => !enlace?.contains(el) && !el.contains(enlace))
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
        .filter((el) => getComputedStyle(el).display !== "inline")
        .filter((el) => {
          const clamp = getComputedStyle(el).getPropertyValue("-webkit-line-clamp");
          const conClamp = clamp !== "" && clamp !== "none";
          return el.scrollWidth > el.clientWidth + 1 || (conClamp && el.scrollHeight > el.clientHeight + 1);
        })
        .map((el) => el.textContent?.trim() ?? "");
    }

    const medidas: CaraMedida[] = [];
    for (const fila of document.querySelectorAll("main ol > li")) {
      const img = fila.querySelector<HTMLImageElement>(CARA);
      // Las filas plegadas del móvil (del 6 al 15) no se ven: no se miden.
      if (!img || fila.getClientRects().length === 0) continue;
      medidas.push({
        zona: "fila",
        alto: img.getBoundingClientRect().height,
        oculta: img.closest('[aria-hidden="true"]') != null,
        borde: null,
        recortes: [],
        etiqueta: null,
        ...nombre(fila, img, "fila"),
      });
    }
    const etiquetas = [...document.querySelectorAll<HTMLElement>("main [data-champion-label]")].filter((p) =>
      /^Campe(ón|ona)$/.test(p.textContent?.trim() ?? ""),
    );
    for (const etiqueta of etiquetas) {
      let bloque: Element | null = etiqueta.parentElement;
      while (bloque && !bloque.querySelector(CARA)) bloque = bloque.parentElement;
      const img = bloque?.querySelector<HTMLImageElement>(CARA);
      if (!bloque || !img) continue;
      // La raya dorada donde se apoya la cara: desde d-8 (7-dic-2026, sin el
      // cuadro gris) es el borde de ABAJO del propio bloque del campeón.
      const marco = bloque.closest(".ch") ?? bloque;
      const estiloMarco = marco ? getComputedStyle(marco) : null;
      medidas.push({
        zona: "campeon",
        alto: img.getBoundingClientRect().height,
        oculta: img.closest('[aria-hidden="true"]') != null,
        borde:
          estiloMarco && parseFloat(estiloMarco.borderBottomWidth) >= 1.5 ? hsa(estiloMarco.borderBottomColor) : null,
        recortes: recortesDe(bloque),
        etiqueta: { texto: etiqueta.textContent?.trim() ?? "" },
        ...nombre(bloque, img, "campeon"),
      });
    }
    return medidas;
  });
}

// Dorado: tono ámbar (el oro del sistema, #f4b740, es 40°; el de claro,
// #875800, 39°; el rojo de la marca es 0° y el gris no tiene saturación),
// saturado y casi opaco.
function sinMarcoDorado(campeones: CaraMedida[]): string[] {
  return campeones
    .filter(
      (m) => m.borde == null || m.borde[0] < 25 || m.borde[0] > 55 || m.borde[1] < 0.6 || m.borde[2] < 0.6,
    )
    .map((m) => `${m.nombre} (${m.borde ? `${m.borde[0]}° s${m.borde[1].toFixed(2)} a${m.borde[2].toFixed(2)}` : "sin borde"})`);
}

// Píxeles SIN PINTAR (alfa < 10) de una captura. Se decodifica en una página
// en blanco aparte (about:blank, sin la CSP del sitio): un PNG con un canvas.
async function sinPintar(decodificador: Page, captura: Buffer): Promise<number> {
  return decodificador.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = img.width;
    lienzo.height = img.height;
    const ctx = lienzo.getContext("2d");
    if (!ctx) return -1;
    ctx.drawImage(img, 0, 0);
    const datos = ctx.getImageData(0, 0, lienzo.width, lienzo.height).data;
    let n = 0;
    for (let i = 3; i < datos.length; i += 4) if (datos[i] < 10) n++;
    return n;
  }, captura.toString("base64"));
}

type CaraCargada = {
  zona: "fila" | "campeon";
  nombre: string;
  src: string;
  srcset: string | null;
  actual: string; // currentSrc: lo que el navegador ha elegido y bajado
  ancho: number; // ancho REAL del fichero bajado
};

// Recorre la página para que entren todas las caras (loading="lazy"), espera a
// que TODAS hayan cargado y lee qué fichero eligió cada una.
// 🪤 Con srcset, naturalWidth NO es el ancho del fichero (es el ancho dividido
// por su densidad): el real se lee abriendo currentSrc en una imagen aparte,
// que sale de la caché.
async function cargarCaras(pagina: Page): Promise<CaraCargada[]> {
  const CARAS = 'main img[alt^="Foto de "], main img[alt^="Silueta de "]';
  await expect(pagina.locator(CARAS).first()).toBeAttached();
  await pagina.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 40));
    }
    window.scrollTo(0, 0);
  });
  // Solo las que se pintan: las filas plegadas del móvil (display: none) no
  // bajan su foto hasta que se abren, y eso es lo que se quiere.
  await expect
    .poll(() =>
      pagina.evaluate(
        (sel) =>
          [...document.querySelectorAll<HTMLImageElement>(sel)]
            .filter((img) => img.getClientRects().length > 0)
            .every((img) => img.complete && img.naturalWidth > 0),
        CARAS,
      ),
    )
    .toBe(true);
  return pagina.evaluate(async (sel) => {
    const lista = [...document.querySelectorAll<HTMLImageElement>(sel)].filter((img) => img.getClientRects().length > 0);
    return Promise.all(
      lista.map(async (img) => {
        const sonda = new Image();
        sonda.src = img.currentSrc;
        await sonda.decode().catch(() => undefined);
        // Campeón: la cara que no está en una fila (la de su bloque dorado).
        const enFila = img.closest("ol > li") != null;
        return {
          zona: (enFila ? "fila" : "campeon") as "fila" | "campeon",
          nombre: img.alt,
          src: img.getAttribute("src") ?? "",
          srcset: img.getAttribute("srcset"),
          actual: img.currentSrc,
          ancho: sonda.naturalWidth,
        };
      }),
    );
  }, CARAS);
}

// ── La barra de saltos ──

const BARRA = 'nav[aria-label="Divisiones"]';
// La cabecera de cada tarjeta: la franja con el nombre de la división (el
// primer hijo de la tarjeta, en la versión de antes y en la de ahora).
const CABECERA_TARJETA = '[data-testid="ranking-card"] > div:first-child';
// Un salto deja la cabecera de la tarjeta 12 px bajo la barra (+1 del borde
// de la tarjeta). Hasta 24: margen para el redondeo, nunca otra tarjeta.
const HUECO_MAX_BAJO_LA_BARRA = 24;
const ALTO_MIN_ENLACE = 40;

async function esperarListas(pagina: Page, donde: string): Promise<void> {
  // Con la página en streaming, el esqueleto de loading.tsx va primero.
  await expect
    .poll(() => pagina.locator("main ol > li").count(), { message: `${donde} las listas` })
    .toBeGreaterThanOrEqual(150);
}

// 🪤 Las listas llegan en el HTML y se pintan ANTES de que la barra hidrate
// (en WebKit se vio: la altura medida aún no estaba). Un clic antes de
// hidratar es el salto nativo, sin suavidad ni foco en la tarjeta: los tests
// que pulsan esperan a la señal de la barra, la altura de la cabecera que
// escribe al montar.
async function esperarBarraHidratada(pagina: Page, donde: string): Promise<void> {
  await expect
    .poll(() => pagina.evaluate(() => document.documentElement.style.getPropertyValue("--site-header-height")), {
      message: `${donde} la barra hidratada (mide la cabecera)`,
    })
    .toMatch(/^\d+(\.\d+)?px$/);
}

type Situacion = {
  cabeceraSitio: number; // borde de abajo de la cabecera del sitio
  barraArriba: number;
  barraAbajo: number;
  alto: number; // innerHeight
  tarjeta: { arriba: number; abajo: number; tapada: string | null } | null;
  activos: string[]; // href de los enlaces con aria-current="location"
  hash: string;
  scrollY: number;
};

// Dónde está todo AHORA. «tapada»: lo que hay en el punto medio de la cabecera
// de la tarjeta si no es la propia tarjeta (la barra, la cabecera del sitio).
function situacion(pagina: Page, id: string | null): Promise<Situacion> {
  return pagina.evaluate(
    ({ id, barra, cabecera }) => {
      const sitio = document.querySelector("header")!.getBoundingClientRect();
      const nav = document.querySelector(barra)?.getBoundingClientRect();
      const objetivo = id ? document.getElementById(id) : null;
      const franja = objetivo?.querySelector(cabecera) ?? null;
      let tarjeta: Situacion["tarjeta"] = null;
      if (franja) {
        const caja = franja.getBoundingClientRect();
        const encima = document.elementFromPoint(caja.left + caja.width / 2, caja.top + caja.height / 2);
        tarjeta = {
          arriba: caja.top,
          abajo: caja.bottom,
          tapada: encima && franja.contains(encima) ? null : (encima?.outerHTML.slice(0, 80) ?? "nada"),
        };
      }
      return {
        cabeceraSitio: sitio.bottom,
        barraArriba: nav?.top ?? NaN,
        barraAbajo: nav?.bottom ?? NaN,
        alto: innerHeight,
        tarjeta,
        activos: [...document.querySelectorAll(`${barra} [aria-current="location"]`)].map(
          (a) => a.getAttribute("href") ?? "",
        ),
        hash: location.hash,
        scrollY: Math.round(scrollY),
      };
    },
    { id, barra: BARRA, cabecera: CABECERA_TARJETA },
  );
}

// Lo que no cuadra de un salto a `id` (vacío = la cabecera de su tarjeta está
// entera a la vista, justo bajo la barra, sin nada encima, y la barra pegada
// a la cabecera del sitio).
function problemasDelSalto(s: Situacion, id: string): string[] {
  const p: string[] = [];
  if (Math.abs(s.barraArriba - s.cabeceraSitio) > 0.5) {
    p.push(`la barra empieza en ${s.barraArriba} y la cabecera acaba en ${s.cabeceraSitio}`);
  }
  if (!s.tarjeta) return [...p, `no existe la tarjeta #${id}`];
  if (s.tarjeta.arriba < s.barraAbajo - 0.5) p.push(`la cabecera de #${id} (${s.tarjeta.arriba}) queda debajo de la barra (${s.barraAbajo})`);
  if (s.tarjeta.arriba > s.barraAbajo + HUECO_MAX_BAJO_LA_BARRA) p.push(`la cabecera de #${id} queda a ${(s.tarjeta.arriba - s.barraAbajo).toFixed(1)} px de la barra`);
  if (s.tarjeta.abajo > s.alto) p.push(`la cabecera de #${id} se sale por abajo (${s.tarjeta.abajo} > ${s.alto})`);
  if (s.tarjeta.tapada) p.push(`la cabecera de #${id} está tapada por ${s.tarjeta.tapada}`);
  return p;
}

async function esperarAterrizaje(pagina: Page, id: string, donde: string): Promise<void> {
  await expect
    .poll(async () => problemasDelSalto(await situacion(pagina, id), id), { message: `${donde} el salto a #${id}` })
    .toEqual([]);
}

// Bajar leyendo como un visitante, con la rueda (no con un scroll de script):
// `px` en golpes de 100.
async function bajarLeyendo(pagina: Page, px: number): Promise<void> {
  const { width, height } = pagina.viewportSize()!;
  await pagina.mouse.move(width / 2, Math.round(height * 0.6));
  for (let hecho = 0; hecho < px; hecho += 100) {
    await pagina.mouse.wheel(0, 100);
    await pagina.waitForTimeout(40);
  }
}

// scrollY cuando la página ya no se mueve: dos lecturas iguales seguidas.
async function scrollQuieto(pagina: Page): Promise<number> {
  let antes = NaN;
  for (let i = 0; i < 30; i++) {
    await pagina.waitForTimeout(300);
    const y = await pagina.evaluate(() => Math.round(scrollY));
    if (y === antes) return y;
    antes = y;
  }
  return antes;
}

// Abre la ficha de un luchador de la tarjeta `id` que esté a la vista bajo la barra.
async function abrirLuchador(pagina: Page, id: string, donde: string): Promise<void> {
  const href = await pagina.evaluate(
    ({ id, barra }) => {
      const bajo = document.querySelector(barra)!.getBoundingClientRect().bottom;
      const enlace = [...document.querySelectorAll(`[id="${id}"] a[href^="/fighters/"]`)].find((a) => {
        const caja = a.getBoundingClientRect();
        return caja.top > bajo + 10 && caja.bottom < innerHeight - 10;
      });
      return enlace?.getAttribute("href") ?? null;
    },
    { id, barra: BARRA },
  );
  expect(href, `${donde} un luchador de #${id} a la vista`).not.toBeNull();
  await pagina.locator(`[id="${id}"] a[href="${href}"]`).first().click();
  await pagina.waitForURL(/\/fighters\//);
  // Que la ficha se pinte: Atrás necesita la entrada del historial ya hecha.
  await expect(pagina.locator("main h1").first()).toBeVisible();
}

// Lo que oye un lector de pantalla en cada enlace, por href: la división
// entera, con lo que se ve dentro (WCAG 2.5.3).
const NOMBRES: Record<string, string> = {
  "#libra-por-libra": "P4P, libra por libra",
  "#libra-por-libra-femenino": "P4P (F), libra por libra femenino",
  "#peso-mosca": "Peso Mosca",
  "#peso-gallo": "Peso Gallo",
  "#peso-pluma": "Peso Pluma",
  "#peso-ligero": "Peso Ligero",
  "#peso-welter": "Peso Wélter",
  "#peso-medio": "Peso Medio",
  "#peso-semipesado": "Peso Semipesado",
  "#peso-pesado": "Peso Pesado",
  "#peso-paja-femenino": "Peso Paja (F), femenino",
  "#peso-mosca-femenino": "Peso Mosca (F), femenino",
  "#peso-gallo-femenino": "Peso Gallo (F), femenino",
  "#peso-pluma-femenino": "Peso Pluma (F), femenino",
};

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(motor, () => {
    test.use({ motor });

    test("la barra de saltos: un enlace por tarjeta, fija bajo la cabecera y sin desbordar, de 360 a 1920", async ({
      abrir,
    }) => {
      test.setTimeout(150_000);
      for (const ancho of ANCHOS) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1 });
        const donde = `[${motor} ${ancho}]`;
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, donde);
        await expect(pagina.locator(BARRA), `${donde} la barra de saltos`).toBeVisible();

        const datos = await pagina.evaluate((barra) => {
          const nav = document.querySelector(barra)!;
          const lista = nav.querySelector("ul")!;
          const enlaces = [...nav.querySelectorAll("a")];
          // El id de cada tarjeta: el del primer antepasado con id dentro de <main>.
          const tarjetas = [...document.querySelectorAll('[data-testid="ranking-card"]')].map((tarjeta) => {
            for (let el = tarjeta.parentElement; el && el.tagName !== "MAIN"; el = el.parentElement) {
              if (el.id) return el.id;
            }
            return tarjeta.id || null;
          });
          return {
            hrefs: enlaces.map((a) => a.getAttribute("href") ?? ""),
            existen: enlaces.map((a) => document.getElementById((a.getAttribute("href") ?? "#").slice(1)) != null),
            tarjetas,
            altos: enlaces.map((a) => a.getBoundingClientRect().height),
            nav: { right: nav.getBoundingClientRect().right },
            fila: { scroll: lista.scrollWidth, visible: lista.clientWidth },
          };
        }, BARRA);

        expect(datos.tarjetas.length, `${donde} tarjetas de división`).toBeGreaterThanOrEqual(12);
        expect(datos.hrefs.length, `${donde} un enlace por tarjeta`).toBe(datos.tarjetas.length);
        expect(datos.existen.every(Boolean), `${donde} cada href apunta a un id que existe: ${datos.hrefs.join(" ")}`).toBe(true);
        expect(datos.hrefs, `${donde} cada enlace, a SU tarjeta y en el orden de la página`).toEqual(
          datos.tarjetas.map((id) => `#${id}`),
        );
        const bajos = datos.altos.filter((alto) => alto < ALTO_MIN_ENLACE);
        expect(bajos, `${donde} enlaces de menos de ${ALTO_MIN_ENLACE} px de alto`).toEqual([]);

        // Sin desbordar: ni la página ni la barra pasan del ancho de la pantalla.
        await expectNoHorizontalOverflow(pagina, `/clasificacion ${donde}`);
        expect(datos.nav.right, `${donde} borde derecho de la barra`).toBeLessThanOrEqual(ancho + 0.5);
        // Desde 1280, con los rótulos de grupo (clas-3; sin ellos cabía desde 1024).
        if (ancho >= 1280) {
          expect(datos.fila.scroll, `${donde} la fila cabe entera (${datos.fila.scroll} de ${datos.fila.visible} px)`).toBeLessThanOrEqual(datos.fila.visible + 1);
        }
        if (ancho <= 600) {
          expect(datos.fila.scroll, `${donde} la fila se desplaza dentro de sí misma`).toBeGreaterThan(datos.fila.visible);
          // Que hay más: el borde de la fila se difumina (una máscara en degradado).
          await expect
            .poll(
              () =>
                pagina.evaluate((barra) => {
                  const estilo = getComputedStyle(document.querySelector(`${barra} ul`)!);
                  return estilo.maskImage || estilo.getPropertyValue("-webkit-mask-image");
                }, BARRA),
              { message: `${donde} el borde difuminado de la fila` },
            )
            .toContain("gradient");
        }

        // Bajando miles de px: pegada a la cabecera, sin taparla ni dejar hueco.
        await pagina.evaluate(() => window.scrollTo(0, 4000));
        await expect
          .poll(async () => {
            const s = await situacion(pagina, null);
            return s.barraArriba - s.cabeceraSitio;
          }, { message: `${donde} la barra, pegada a la cabecera a 4000 px` })
          .toBeCloseTo(0, 0);
        // Al hidratar, la barra escribe la altura MEDIDA de la cabecera.
        await esperarBarraHidratada(pagina, donde);
        // Y con el valor de reserva del CSS (el de antes de hidratar): la
        // altura medida se quita un momento y se vuelve a poner.
        const reserva = await pagina.evaluate((barra) => {
          const raiz = document.documentElement;
          const medida = raiz.style.getPropertyValue("--site-header-height");
          raiz.style.removeProperty("--site-header-height");
          const hueco = document.querySelector(barra)!.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom;
          if (medida) raiz.style.setProperty("--site-header-height", medida);
          return { medida, hueco };
        }, BARRA);
        expect(Math.abs(reserva.hueco), `${donde} hueco entre cabecera y barra con el valor de reserva`).toBeLessThanOrEqual(0.5);
        await pagina.context().close();
      }
    });

    for (const ancho of [390, 1280]) {
      test(`al pulsar «Pluma» en ${ancho}, la cabecera de su tarjeta queda a la vista justo bajo la barra`, async ({
        abrir,
      }) => {
        const { pagina } = await abrir({ width: ancho, height: 844, dpr: 1 });
        const donde = `[${motor} ${ancho}]`;
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, donde);
        await esperarBarraHidratada(pagina, donde);
        await pagina.locator(`${BARRA} a[href="#peso-pluma"]`).click();
        await expect
          .poll(async () => problemasDelSalto(await situacion(pagina, "peso-pluma"), "peso-pluma"), {
            message: `${donde} tras pulsar «Pluma»`,
          })
          .toEqual([]);
        const s = await situacion(pagina, "peso-pluma");
        expect(s.activos, `${donde} el activo`).toEqual(["#peso-pluma"]);
        expect(s.hash, `${donde} la dirección`).toBe("#peso-pluma");
        // El foco sigue en la tarjeta, como tras un salto nativo.
        expect(
          await pagina.evaluate(() => document.getElementById("peso-pluma")?.contains(document.activeElement) ?? false),
          `${donde} el foco, dentro de la tarjeta de Pluma`,
        ).toBe(true);
        await pagina.context().close();
      });

      test(`el enlace directo /clasificacion#peso-pluma en ${ancho} carga con su tarjeta a la vista`, async ({
        abrir,
      }) => {
        const { pagina } = await abrir({ width: ancho, height: 844, dpr: 1 });
        const donde = `[${motor} ${ancho} #peso-pluma]`;
        await pagina.goto("/clasificacion#peso-pluma");
        await esperarListas(pagina, donde);
        await expect
          .poll(async () => problemasDelSalto(await situacion(pagina, "peso-pluma"), "peso-pluma"), {
            message: `${donde} al cargar`,
          })
          .toEqual([]);
        await expect(pagina.locator(`${BARRA} a[href="#peso-pluma"]`), `${donde} el activo`).toHaveAttribute(
          "aria-current",
          "location",
        );
        await pagina.context().close();
      });
    }

    test("en el móvil, la fila se desplaza sola para enseñar el activo (y la página no se mueve por ella)", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 #peso-gallo-femenino]`;
      // La última división: su enlace queda a más de 800 px a la derecha.
      await pagina.goto("/clasificacion#peso-gallo-femenino");
      await esperarListas(pagina, donde);
      await expect
        .poll(async () => problemasDelSalto(await situacion(pagina, "peso-gallo-femenino"), "peso-gallo-femenino"), {
          message: `${donde} al cargar`,
        })
        .toEqual([]);
      const enlace = pagina.locator(`${BARRA} a[href="#peso-gallo-femenino"]`);
      await expect(enlace, `${donde} el activo`).toHaveAttribute("aria-current", "location");
      await expect
        .poll(
          () =>
            enlace.evaluate((a) => {
              const fila = a.closest("ul")!.getBoundingClientRect();
              const caja = a.getBoundingClientRect();
              return caja.left >= fila.left - 0.5 && caja.right <= fila.right + 0.5;
            }),
          { message: `${donde} el enlace activo, entero dentro de la fila` },
        )
        .toBe(true);
      // La fila se movió; la página sigue en la tarjeta.
      expect(problemasDelSalto(await situacion(pagina, "peso-gallo-femenino"), "peso-gallo-femenino")).toEqual([]);
      await pagina.context().close();
    });

    test("en el móvil, la flecha de 44 px avisa de que la fila sigue, la desplaza y se va al llegar al final", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1, movimiento: "reduce" });
      const donde = `[${motor} 390 flechas]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const derecha = pagina.getByRole("button", { name: "Ver más divisiones" });
      const izquierda = pagina.getByRole("button", { name: "Ver las divisiones anteriores" });
      const fila = pagina.locator(`${BARRA} ul`);
      // Sin desplazar: flecha a la derecha, ninguna a la izquierda.
      await expect(derecha, `${donde} la flecha derecha con la fila sin desplazar`).toBeVisible();
      await expect(izquierda, `${donde} sin flecha izquierda al principio`).toBeHidden();
      const medidas = () =>
        pagina.evaluate((barra) => {
          const nav = document.querySelector(barra)!;
          const flecha = nav.querySelector<HTMLElement>('button[aria-label="Ver más divisiones"]');
          const f = flecha && !flecha.hidden ? flecha.getBoundingClientRect() : null;
          return {
            barra: nav.getBoundingClientRect().height,
            flecha: f ? { ancho: f.width, alto: f.height } : null,
            scrollY: Math.round(scrollY),
          };
        }, BARRA);
      const antes = await medidas();
      expect(antes.flecha, `${donde} la flecha mide 44 px de ancho y el alto de la fila`).toEqual({ ancho: 44, alto: 48 });
      expect(antes.barra, `${donde} la barra sigue en 48 + 1 px`).toBe(49);

      await derecha.click();
      await expect
        .poll(() => fila.evaluate((ul) => ul.scrollLeft), { message: `${donde} la fila, desplazada tras pulsar` })
        .toBeGreaterThan(100);
      await expect(izquierda, `${donde} con la fila desplazada, flecha izquierda`).toBeVisible();
      expect((await medidas()).scrollY, `${donde} la página no se mueve por la flecha`).toBe(antes.scrollY);

      // Hasta el final: la flecha derecha se va. Tras cada pulsación se
      // espera a que las flechas digan lo que ve la fila (el observador
      // responde un momento después del desplazamiento).
      const flechasAlDia = () =>
        expect
          .poll(
            () =>
              fila.evaluate((ul) => {
                const en = (nombre: string) =>
                  !ul.parentElement!.querySelector<HTMLElement>(`button[aria-label="${nombre}"]`)!.hidden;
                const inicio = ul.scrollLeft <= 1;
                const fin = ul.scrollLeft >= ul.scrollWidth - ul.clientWidth - 1;
                return en("Ver las divisiones anteriores") === !inicio && en("Ver más divisiones") === !fin;
              }),
            { message: `${donde} las flechas, al día con la fila` },
          )
          .toBe(true);
      await flechasAlDia();
      for (let i = 0; i < 6 && (await derecha.isVisible()); i++) {
        await derecha.click();
        await flechasAlDia();
      }
      await expect(derecha, `${donde} al final de la fila, sin flecha derecha`).toBeHidden();
      expect(
        await fila.evaluate((ul) => ul.scrollLeft >= ul.scrollWidth - ul.clientWidth - 1),
        `${donde} la fila, al final`,
      ).toBe(true);
      expect((await medidas()).barra, `${donde} la barra, del mismo alto`).toBe(49);

      // Y la izquierda vuelve al principio.
      for (let i = 0; i < 6 && (await izquierda.isVisible()); i++) {
        await izquierda.click();
        await flechasAlDia();
      }
      await expect(izquierda, `${donde} de vuelta al principio, sin flecha izquierda`).toBeHidden();
      await expect(derecha, `${donde} de vuelta al principio, flecha derecha`).toBeVisible();

      // Con el teclado: la flecha que se va con el foco encima no lo tira al
      // <body> (WCAG 2.4.3). Lo pasa al último enlace de la fila (o al primero,
      // de vuelta). Antes de la revisión de la Tanda 3 (28-nov) acababa en BODY.
      const foco = () =>
        pagina.evaluate((barra) => {
          const el = document.activeElement;
          if (!el || el === document.body) return "BODY";
          if (!el.closest(barra)) return `fuera: ${el.tagName}`;
          return el.getAttribute("aria-label") ?? el.textContent ?? el.tagName;
        }, BARRA);
      const enlaces = pagina.locator(`${BARRA} ul a`);
      const ultimo = await enlaces.last().getAttribute("aria-label");
      const primero = await enlaces.first().getAttribute("aria-label");
      await derecha.focus();
      for (let i = 0; i < 6 && (await derecha.isVisible()); i++) {
        await pagina.keyboard.press("Enter");
        await flechasAlDia();
      }
      await expect(derecha, `${donde} con el teclado, al final de la fila`).toBeHidden();
      await expect.poll(foco, { message: `${donde} el foco, tras la última pulsación a la derecha` }).toBe(ultimo);
      await izquierda.focus();
      for (let i = 0; i < 6 && (await izquierda.isVisible()); i++) {
        await pagina.keyboard.press("Enter");
        await flechasAlDia();
      }
      await expect(izquierda, `${donde} con el teclado, de vuelta al principio`).toBeHidden();
      await expect.poll(foco, { message: `${donde} el foco, tras la última pulsación a la izquierda` }).toBe(primero);
      await pagina.context().close();
    });

    // clas-3 (14-dic): los rótulos de grupo de la maqueta, de 701 px en adelante.
    // En el móvil, solo la raya. Donde la fila no cabe, la flecha y el fundido.
    test("rótulos de grupo: en el móvil no, en la tableta sí y se nota que hay más", async ({ abrir }) => {
      for (const [ancho, vistos] of [
        [390, []],
        [820, ["Libra por libra", "Masculino", "Femenino"]],
      ] as const) {
        const { pagina } = await abrir({ width: ancho, height: 844, dpr: 1 });
        const donde = `[${motor} ${ancho} rótulos]`;
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, donde);
        await esperarBarraHidratada(pagina, donde);
        expect(await pagina.locator(`${BARRA} .jump__g:visible`).allTextContents(), donde).toEqual(vistos);
        await expect(pagina.getByRole("button", { name: "Ver más divisiones" }), `${donde} la flecha`).toBeVisible();
        await expect(pagina.getByRole("button", { name: "Ver las divisiones anteriores" }), `${donde} al principio`).toBeHidden();
        await expect(pagina.locator(`${BARRA} ul[data-more-after]`), `${donde} el fundido`).toHaveCount(1);
        expect(await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${donde} desborde`).toBe(0);
        await pagina.context().close();
      }
    });

    test("de 1280 en adelante la fila cabe entera, con sus rótulos: sin flechas", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 1280, height: 844, dpr: 1 });
      const donde = `[${motor} 1280 flechas]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      await expect(pagina.locator(`${BARRA} button:visible`), `${donde} flechas a la vista`).toHaveCount(0);
      await expect(pagina.locator(`${BARRA} .jump__g:visible`), `${donde} los rótulos`).toHaveCount(3);
      await pagina.context().close();
    });

    // La división que se ve: la primera de la columna de la izquierda que
    // cruza la línea de bajo la barra. Se baja hasta dejar su tarjeta 300 px
    // por encima de esa línea, bien dentro de ella.
    // 390: Semipesado (con 5 filas por lista en el móvil, Pluma ya no queda a
    // más de 3.000 px).
    for (const [ancho, id] of [
      [390, "peso-semipesado"],
      [1280, "peso-semipesado"],
    ] as const) {
      test(`tras bajar miles de px en ${ancho}, la barra sigue pegada y el activo es ${id}`, async ({ abrir }) => {
        const { pagina } = await abrir({ width: ancho, height: 844, dpr: 1 });
        const donde = `[${motor} ${ancho}]`;
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, donde);
        await expect(pagina.locator(BARRA), `${donde} la barra de saltos`).toBeVisible();
        const destino = await pagina.evaluate(
          ({ id, barra }) => {
            const tarjeta = document.getElementById(id)!.getBoundingClientRect();
            const sitio = document.querySelector("header")!.getBoundingClientRect().height;
            const alto = document.querySelector(barra)!.getBoundingClientRect().height;
            return Math.round(tarjeta.top + scrollY - sitio - alto + 300);
          },
          { id, barra: BARRA },
        );
        expect(destino, `${donde} la tarjeta de ${id} está a miles de px`).toBeGreaterThan(3000);
        await pagina.evaluate((y) => window.scrollTo(0, y), destino);
        await expect
          .poll(async () => {
            const s = await situacion(pagina, id);
            return { pegada: Math.abs(s.barraArriba - s.cabeceraSitio) <= 0.5, activos: s.activos };
          }, { message: `${donde} a ${destino} px` })
          .toEqual({ pegada: true, activos: [`#${id}`] });
        await pagina.context().close();
      });
    }

    test("con el teclado se llega a la barra en su orden, y Enter salta", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 1280, height: 844, dpr: 1 });
      const donde = `[${motor} 1280 teclado]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const enBarra = () =>
        pagina.evaluate((barra) => {
          const a = document.activeElement;
          return a?.closest(barra) ? a.getAttribute("href") : null;
        }, BARRA);
      if (motor === "chromium") {
        // Desde lo alto: Tab hasta entrar en la barra (cabecera del sitio antes).
        let primero: string | null = null;
        for (let i = 0; i < 25 && !primero; i++) {
          await pagina.keyboard.press("Tab");
          primero = await enBarra();
        }
        expect(primero, `${donde} el primer enlace al que llega el Tab`).toBe("#libra-por-libra");
        // P4P (F), Mosca, Gallo, Pluma.
        for (let i = 0; i < 4; i++) await pagina.keyboard.press("Tab");
      } else {
        // WebKit, como Safari, no lleva el Tab a los enlaces: foco por script.
        await pagina.locator(`${BARRA} a[href="#peso-pluma"]`).focus();
      }
      expect(await enBarra(), `${donde} el foco, en «Pluma»`).toBe("#peso-pluma");
      // El anillo de la casa (2 px), dibujado DENTRO del enlace: fuera, la fila lo cortaría.
      const anillo = await pagina.evaluate(() => {
        const a = document.activeElement!;
        const estilo = getComputedStyle(a);
        return { visible: a.matches(":focus-visible"), grosor: estilo.outlineWidth, desplazamiento: estilo.outlineOffset };
      });
      expect(anillo, `${donde} el anillo de foco`).toEqual({ visible: true, grosor: "2px", desplazamiento: "-2px" });
      await pagina.keyboard.press("Enter");
      await expect
        .poll(async () => problemasDelSalto(await situacion(pagina, "peso-pluma"), "peso-pluma"), {
          message: `${donde} tras Enter`,
        })
        .toEqual([]);
      expect(
        await pagina.evaluate(() => document.getElementById("peso-pluma")?.contains(document.activeElement) ?? false),
        `${donde} el foco, dentro de la tarjeta de Pluma`,
      ).toBe(true);
      await pagina.context().close();
    });

    test("en el móvil, el enlace con el foco siempre está a la vista en la fila, fuera del difuminado", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 foco]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const enlaces = pagina.locator(`${BARRA} a`);
      const total = await enlaces.count();
      expect(total, `${donde} enlaces`).toBeGreaterThanOrEqual(12);
      const ocultos: string[] = [];
      for (let i = 0; i < total; i++) {
        if (motor === "chromium") {
          if (i === 0) await enlaces.first().focus();
          else await pagina.keyboard.press("Tab");
        } else {
          // WebKit, como Safari, no lleva el Tab a los enlaces: foco por script.
          await enlaces.nth(i).focus();
        }
        const caja = await pagina.evaluate((barra) => {
          const a = document.activeElement as HTMLElement;
          const fila = a.closest("ul");
          if (!fila || !a.closest(barra)) return null;
          const f = fila.getBoundingClientRect();
          const c = a.getBoundingClientRect();
          // El difuminado (44 px, bajo la flecha) solo existe donde la fila aún se desplaza.
          const difuminado = parseFloat(getComputedStyle(fila).scrollPaddingInlineStart) || 0;
          const izquierda = fila.scrollLeft <= 0.5 ? f.left : f.left + difuminado;
          const derecha = fila.scrollLeft >= fila.scrollWidth - fila.clientWidth - 0.5 ? f.right : f.right - difuminado;
          return { texto: a.textContent, dentro: c.left >= izquierda - 0.5 && c.right <= derecha + 0.5 };
        }, BARRA);
        if (!caja?.dentro) ocultos.push(caja?.texto ?? `enlace ${i} sin foco`);
      }
      expect(ocultos, `${donde} enlaces con el foco fuera de la vista o bajo el difuminado`).toEqual([]);
      await pagina.context().close();
    });

    test("con «reducir movimiento» el salto es instantáneo; sin él, suave", async ({ abrir }) => {
      for (const movimiento of ["reduce", "no-preference"] as const) {
        const { pagina } = await abrir({ width: 390, height: 844, dpr: 1, movimiento });
        const donde = `[${motor} 390 ${movimiento}]`;
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, donde);
        await expect(pagina.locator(BARRA), `${donde} la barra de saltos`).toBeVisible();
        await esperarBarraHidratada(pagina, donde);
        // Pulsado y medido en el mismo script: dos fotogramas después del clic.
        const tras2 = await pagina.evaluate(async (barra) => {
          document.querySelector<HTMLElement>(`${barra} a[href="#peso-pluma"]`)!.click();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return scrollY;
        }, BARRA);
        await expect
          .poll(async () => problemasDelSalto(await situacion(pagina, "peso-pluma"), "peso-pluma"), {
            message: `${donde} al final del salto`,
          })
          .toEqual([]);
        const final = (await situacion(pagina, "peso-pluma")).scrollY;
        if (movimiento === "reduce") {
          expect(Math.abs(tras2 - final), `${donde} a los 2 fotogramas ya está (${tras2} de ${final})`).toBeLessThanOrEqual(2);
        } else {
          expect(tras2, `${donde} a los 2 fotogramas sigue de camino (${tras2} de ${final})`).toBeLessThan(final - 100);
        }
        await pagina.context().close();
      }
    });

    // 🪤 Atrás desde la ficha de un luchador, el recorrido de siempre: saltar a
    // una división, bajar leyendo, abrir un luchador y volver. Chromium vuelve
    // al #hash si sigue en la dirección, no a donde estaba el visitante (a 390,
    // 6.253 → 5.653: la tarjeta entera desde arriba; medido el 21-oct). Por eso
    // los tres recorridos: dentro de la tarjeta del salto, más allá de ella con
    // un desplazamiento de script (ni rueda ni dedo), y desde un enlace directo.
    for (const [ancho, recorridos] of [
      [390, ["salto", "salto y más allá", "enlace directo"]],
      [1280, ["salto"]],
    ] as const) {
      test(`Atrás desde un luchador vuelve al sitio exacto en ${ancho} (${recorridos.join(", ")})`, async ({ abrir }) => {
        test.setTimeout(150_000);
        for (const recorrido of recorridos) {
          const { pagina } = await abrir({ width: ancho, height: 844, dpr: 1 });
          const donde = `[${motor} ${ancho} ${recorrido}]`;
          await pagina.goto(recorrido === "enlace directo" ? "/clasificacion#peso-pluma" : "/clasificacion");
          await esperarListas(pagina, donde);
          await esperarBarraHidratada(pagina, donde);
          if (recorrido !== "enlace directo") await pagina.locator(`${BARRA} a[href="#peso-pluma"]`).click();
          await esperarAterrizaje(pagina, "peso-pluma", donde);
          let tarjeta = "peso-pluma";
          if (recorrido === "salto y más allá") {
            tarjeta = "peso-medio";
            await pagina.evaluate((barra) => {
              const medio = document.getElementById("peso-medio")!.getBoundingClientRect().top + scrollY;
              const bajo = document.querySelector(barra)!.getBoundingClientRect().bottom;
              window.scrollTo(0, Math.round(medio - bajo + 200));
            }, BARRA);
          } else {
            // Sin salir de la tarjeta del salto: en el móvil mide ~520 px (5 filas).
            await bajarLeyendo(pagina, ancho === 390 ? 200 : 600);
          }
          const antes = await scrollQuieto(pagina);
          await abrirLuchador(pagina, tarjeta, donde);
          await pagina.goBack();
          await esperarListas(pagina, `${donde} al volver`);
          const despues = await scrollQuieto(pagina);
          expect(Math.abs(despues - antes), `${donde} scrollY al volver: ${despues} (antes, ${antes})`).toBeLessThanOrEqual(20);
          await pagina.context().close();
        }
      });
    }

    // 🪤 Un enlace con el %-escape roto (#%, o uno cortado al copiarlo):
    // decodeURIComponent lanzaba un URIError al montar la barra, y React
    // desmontaba la página entera hasta error.tsx («La transmisión se cortó»).
    test("con un hash mal formado (#% o un %-escape cortado), la página carga entera, con su barra y sin errores", async ({
      abrir,
    }) => {
      for (const hash of ["%", "peso-pluma%E0%A4%A"]) {
        const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
        const donde = `[${motor} 390 #${hash}]`;
        const errores: string[] = [];
        pagina.on("pageerror", (error) => errores.push(String(error)));
        pagina.on("console", (mensaje) => {
          if (mensaje.type() === "error" && /URI/i.test(mensaje.text())) errores.push(mensaje.text().slice(0, 120));
        });
        await pagina.goto(`/clasificacion#${hash}`);
        await esperarListas(pagina, donde);
        await esperarBarraHidratada(pagina, donde);
        // El error llegaba al montar, con la página ya pintada: se mira después.
        await pagina.waitForTimeout(1000);
        expect(errores, `${donde} errores`).toEqual([]);
        await expect(pagina.locator(BARRA), `${donde} la barra`).toBeVisible();
        expect(await pagina.locator('[data-testid="ranking-card"]').count(), `${donde} tarjetas`).toBeGreaterThanOrEqual(12);
        await pagina.context().close();
      }
    });

    // 🪤 La activa se quedaba atrás. El observador vigila una franja de 1 px en
    // la línea de lectura y avisa cuando una tarjeta la toca; la regla exigía
    // que su cabecera hubiera PASADO la línea. Avisada con la cabecera dentro
    // de ese píxel, encendía la anterior y, sin más avisos, la dejaba toda la
    // tarjeta (1.415 px de «Pluma» leídos como «Gallo»; medido el 21-oct). De
    // 1 en 1 px por el borde de cada tarjeta, el aviso cae siempre en él.
    test("bajando de 1 en 1 px por el borde de cada tarjeta (390), la activa es la que se lee; arriba del todo, ninguna", async ({
      abrir,
    }) => {
      test.setTimeout(90_000);
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = "[" + motor + " 390, de 1 en 1 px]";
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      // Suave: si falla, el barrido de abajo se mide igual.
      await expect
        .configure({ soft: true })
        .poll(async () => (await situacion(pagina, null)).activos, { message: `${donde} arriba del todo` })
        .toEqual([]);
      const fallos = await pagina.evaluate(async (barra) => {
        const fotograma = () => new Promise((r) => requestAnimationFrame(r));
        const nav = document.querySelector(barra)!;
        const activa = () => nav.querySelector('[aria-current="location"]')?.getAttribute("href")?.slice(1) ?? null;
        const tarjetas = [...nav.querySelectorAll("a")].map((a) => document.getElementById(a.getAttribute("href")!.slice(1))!);
        const fallos: string[] = [];
        for (const tarjeta of tarjetas) {
          const arriba = tarjeta.getBoundingClientRect().top + scrollY;
          // Donde acaba la barra YA PEGADA (su `top` fijo + su alto), no donde
          // está ahora: arriba del todo aún no se ha pegado. 🪤 Con la tarjeta
          // de la libra por libra corta del móvil (5 filas, s22), medirla sin
          // pegar dejaba la línea por encima de la tarjeta.
          const bajo = parseFloat(getComputedStyle(nav).top) + nav.getBoundingClientRect().height;
          // Su cabecera, de 30 px bajo la barra hasta el borde de la barra: la
          // línea de lectura está en medio. Y después 300 px más, de golpe.
          for (let d = 30; d >= 0; d--) {
            window.scrollTo(0, arriba - bajo - d);
            await fotograma();
          }
          window.scrollTo(0, arriba - bajo + 300);
          await fotograma();
          await fotograma();
          await new Promise((r) => setTimeout(r, 50));
          if (activa() !== tarjeta.id) fallos.push(`leyendo #${tarjeta.id}, la barra dice #${activa()}`);
        }
        return fallos;
      }, BARRA);
      expect(fallos, `${donde} divisiones leídas con otra encendida`).toEqual([]);
      await pagina.context().close();
    });

    // 🪤 Un salto de un hueco a otro (la tecla Fin desde arriba, instantánea en
    // WebKit) no hace cruzar la línea a ninguna tarjeta: sin otro aviso, la
    // barra se quedaba en «P4P» al final de la página.
    test("un salto de golpe al final y de vuelta arriba (Fin e Inicio): al final, la última; arriba, ninguna", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 Fin e Inicio]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const ultima = await pagina.locator(`${BARRA} a`).last().getAttribute("href");
      const activos = async () => (await situacion(pagina, null)).activos;
      await pagina.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(activos, { message: `${donde} al final` }).toEqual([ultima]);
      await pagina.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(activos, { message: `${donde} arriba` }).toEqual([]);
      await pagina.context().close();
    });

    // 🪤 [dat-1] Con el Meta, la cabecera (interruptor, su explicación y el
    // aviso) baja la primera tarjeta a ~970 px en una pantalla de 844: arriba
    // del todo no se ve NINGUNA tarjeta, y al final tampoco (el pie lo llena).
    // Un salto de golpe de un extremo al otro no cambiaba la visibilidad de
    // ninguna ni cruzaba la línea: los observadores de la barra no avisaban y
    // no se encendía nada. Saltos de golpe a sitios que no pasan por la línea,
    // en los dos rankings y en cuatro anchos: tras cada uno, la activa es la de
    // la fila que se lee (la primera de su fila, sin salto de la barra).
    for (const ancho of [360, 390, 768, 1440]) {
      test(`saltos de golpe en ${ancho} (arriba, final, una tarjeta, arriba), en «Periodistas» y en «Meta»: la barra siempre acierta`, async ({
        abrir,
      }) => {
        test.setTimeout(90_000);
        const { pagina } = await abrir({ width: ancho, height: ancho < 700 ? 844 : 900, dpr: 1 });
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, `[${motor} ${ancho}]`);
        await esperarBarraHidratada(pagina, `[${motor} ${ancho}]`);
        const modos = (await pagina.getByRole("tab", { name: "Meta", exact: true }).count()) > 0 ? ["Periodistas", "Meta"] : ["Periodistas"];
        for (const modo of modos) {
          const donde = `[${motor} ${ancho} ${modo}]`;
          if (modo === "Meta") {
            await pagina.getByRole("tab", { name: "Meta", exact: true }).click();
            await expect(pagina.getByRole("tab", { name: "Meta", exact: true })).toHaveAttribute("aria-selected", "true");
            await esperarBarraHidratada(pagina, donde);
          }
          // Lo que la barra debe encender con la página en `y`, medido aparte:
          // la tarjeta que cruza la línea (bajo la barra pegada) o, en un hueco,
          // la siguiente; al final, la última fila; por encima de todas, ninguna.
          // Siempre la primera de su fila (sin un salto de la barra que prefiera otra).
          const saltar = (y: number | "final" | string) =>
            pagina.evaluate(
              ({ y, barra }) => {
                const nav = document.querySelector(barra)!;
                const ids = [...nav.querySelectorAll("a")].map((a) => a.getAttribute("href")!.slice(1));
                const tarjetas = ids.map((id) => document.getElementById(id)!);
                let destino: number;
                if (y === "final") destino = document.documentElement.scrollHeight;
                else if (typeof y === "number") destino = y;
                else {
                  const t = document.getElementById(y)!;
                  destino = t.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(t).scrollMarginTop) + 40;
                }
                window.scrollTo(0, destino);
                // La línea de lectura: donde cae la cabecera de una tarjeta tras un
                // salto (su scroll-margin-top) y 8 px más.
                const linea = parseFloat(getComputedStyle(tarjetas[0]).scrollMarginTop) + 8;
                const cajas = tarjetas.map((t) => {
                  const r = t.getBoundingClientRect();
                  return { id: t.id, top: r.top, bottom: r.bottom };
                });
                const fila = (id: string) => {
                  const c = cajas.find((b) => b.id === id)!;
                  return cajas.filter((b) => Math.abs(b.top - c.top) < 1)[0].id;
                };
                const cruza = cajas.find((b) => b.top <= linea + 1 && b.bottom >= linea);
                if (cruza) return fila(cruza.id);
                if (!cajas.some((b) => b.bottom < linea)) return null;
                const sig = cajas.find((b) => b.top > linea + 1);
                return fila(sig ? sig.id : cajas[cajas.length - 1].id);
              },
              { y, barra: BARRA },
            );
          const activa = async () => (await situacion(pagina, null)).activos.map((h) => h.slice(1));
          const mitad = await pagina.evaluate(
            (barra) => {
              const ids = [...document.querySelectorAll(`${barra} a`)].map((a) => a.getAttribute("href")!.slice(1));
              return ids[Math.floor(ids.length / 2)];
            },
            BARRA,
          );
          for (const y of [0, "final", 0, mitad, "final", mitad, 0] as const) {
            const esperada = await saltar(y);
            await expect
              .poll(activa, { message: `${donde} tras el salto a ${y}` })
              .toEqual(esperada ? [esperada] : []);
          }
        }
        await pagina.context().close();
      });
    }

    // clas-4 (14-dic): al volver arriba, la fila se quedaba en «Pesado». Con el
    // dedo puesto en ella no se mueve: manda el dedo.
    test("de vuelta arriba, la fila de divisiones vuelve a su principio, salvo con el dedo en ella", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 volver arriba]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const fila = pagina.locator(`${BARRA} ul`);
      const corrida = () => fila.evaluate((ul) => Math.round(ul.scrollLeft));
      const activos = async () => (await situacion(pagina, null)).activos;
      const alFinal = async () => {
        await pagina.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect.poll(corrida, { message: `${donde} al final, la fila sigue a la división` }).toBeGreaterThan(300);
      };
      await alFinal();
      await pagina.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(corrida, { message: `${donde} arriba, la fila al principio` }).toBe(0);

      await alFinal();
      await fila.evaluate((ul) => ul.dispatchEvent(new Event("touchstart", { bubbles: true })));
      const puesta = await corrida();
      await pagina.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(activos, { message: `${donde} arriba, ninguna activa` }).toEqual([]);
      await pagina.waitForTimeout(600);
      expect(await corrida(), `${donde} con el dedo en la fila, no se mueve`).toBeGreaterThanOrEqual(puesta);
      await pagina.context().close();
    });

    // En escritorio se leen dos o tres divisiones a la vez, una fila. 🪤 Antes
    // solo se encendía la de la izquierda (6 de 13 divisiones en toda la
    // página a 1280); en los huecos se encendía la de la DERECHA de la fila de
    // arriba durante 20 px (Mosca → Pluma → Ligero), y con la fila femenina
    // llenando la pantalla la barra decía «Pesado».
    test("en escritorio (1280), bajando a pasos cortos: la activa siempre se ve, sin parpadeos, y se enciende la fila que se lee", async ({
      abrir,
    }) => {
      test.setTimeout(150_000);
      const { pagina } = await abrir({ width: 1280, height: 900, dpr: 1 });
      const donde = `[${motor} 1280 a pasos de 8 px]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const PASO = 8;
      const r = await pagina.evaluate(
        async ({ barra, PASO }) => {
          const dosFotogramas = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
          const nav = document.querySelector(barra)!;
          const enlaces = [...nav.querySelectorAll("a")];
          const tarjetas = enlaces.map((a) => document.getElementById(a.getAttribute("href")!.slice(1))!);
          const max = document.documentElement.scrollHeight - innerHeight;
          const tramos: { activa: string | null; desde: number; hasta: number }[] = [];
          const encendidas = new Set<string>();
          const fuera: string[] = [];
          for (let y = 0; y <= max; y += PASO) {
            window.scrollTo(0, y);
            await dosFotogramas();
            const activa = nav.querySelector('[aria-current="location"]')?.getAttribute("href")?.slice(1) ?? null;
            for (const a of enlaces) {
              if (a.hasAttribute("aria-current") || a.hasAttribute("data-in-view")) encendidas.add(a.getAttribute("href")!.slice(1));
            }
            const ultimo = tramos[tramos.length - 1];
            if (ultimo && ultimo.activa === activa) ultimo.hasta = y;
            else tramos.push({ activa, desde: y, hasta: y });
            // La activa (o otra de su fila) se ve bajo la barra, si se ve alguna tarjeta.
            const bajo = nav.getBoundingClientRect().bottom;
            const seVe = (el: Element) => {
              const caja = el.getBoundingClientRect();
              return caja.bottom > bajo + 1 && caja.top < innerHeight - 1;
            };
            if (activa && tarjetas.some(seVe)) {
              const suya = document.getElementById(activa)!.getBoundingClientRect().top;
              const fila = tarjetas.filter((t) => Math.abs(t.getBoundingClientRect().top - suya) < 1);
              if (!fila.some(seVe)) fuera.push(`a ${y} px, #${activa} sin verse`);
            }
          }
          return { tramos, encendidas: [...encendidas], fuera, total: enlaces.length };
        },
        { barra: BARRA, PASO },
      );
      expect.soft(r.tramos[0].activa, `${donde} arriba del todo`).toBeNull();
      const cortos = r.tramos
        .slice(1, -1)
        .filter((t) => t.hasta - t.desde + PASO < 40)
        .map((t) => `#${t.activa} solo ${t.hasta - t.desde + PASO} px (a ${t.desde})`);
      expect.soft(resumen(cortos), `${donde} parpadeos: estados de menos de 40 px`).toEqual([]);
      expect.soft(resumen(r.fuera), `${donde} la activa, fuera de la vista`).toEqual([]);
      expect(r.encendidas.length, `${donde} divisiones encendidas alguna vez: ${r.encendidas.join(" ")}`).toBe(r.total);
      await pagina.context().close();
    });

    // 🪤 La barra seguía la altura de la cabecera ENTERA: con el menú del
    // móvil abierto (424 px a 390) bajaba con él y se quedaba flotando debajo,
    // pulsable, como una segunda franja de navegación.
    test("con el menú del móvil abierto, la barra se queda en su sitio y el menú la tapa", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 menú]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      await pagina.evaluate(() => window.scrollTo(0, 3000));
      const antes = await situacion(pagina, null);
      expect(Math.abs(antes.barraArriba - antes.cabeceraSitio), `${donde} pegada, con el menú cerrado`).toBeLessThanOrEqual(0.5);
      await pagina.getByRole("button", { name: "Abrir menú" }).click();
      await expect(pagina.locator("#mobile-nav"), `${donde} el menú`).toBeVisible();
      // La cabecera ya ha crecido: se deja a la barra su fotograma para seguirla.
      await pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300)))));
      const abierto = await pagina.evaluate((barra) => {
        const nav = document.querySelector(barra)!.getBoundingClientRect();
        const encima = document.elementFromPoint(nav.left + nav.width / 2, nav.top + nav.height / 2);
        return { arriba: nav.top, tapada: Boolean(encima?.closest("header")) };
      }, BARRA);
      expect(abierto.arriba, `${donde} la barra, con el menú abierto`).toBeCloseTo(antes.barraArriba, 0);
      expect(abierto.tapada, `${donde} el menú, por encima de la barra`).toBe(true);
      await pagina.keyboard.press("Escape");
      await expect(pagina.locator("#mobile-nav"), `${donde} el menú, cerrado`).toBeHidden();
      const despues = await situacion(pagina, null);
      expect(Math.abs(despues.barraArriba - despues.cabeceraSitio), `${donde} pegada, al cerrar el menú`).toBeLessThanOrEqual(0.5);
      await pagina.context().close();
    });

    test("cada enlace dice al lector de pantalla su división entera, con lo que se ve dentro", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 1280, height: 844, dpr: 1 });
      const donde = `[${motor} 1280 nombres]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      await expect(pagina.locator(BARRA), `${donde} la barra de saltos`).toBeVisible();
      const enlaces = pagina.locator(`${BARRA} a`);
      const total = await enlaces.count();
      expect(total, `${donde} enlaces`).toBeGreaterThanOrEqual(12);
      for (let i = 0; i < total; i++) {
        const enlace = enlaces.nth(i);
        const href = (await enlace.getAttribute("href")) ?? "";
        const visible = ((await enlace.textContent()) ?? "").trim();
        expect(NOMBRES[href], `${donde} ${href}, una división conocida`).toBeDefined();
        await expect(enlace, `${donde} ${href}`).toHaveAccessibleName(NOMBRES[href]);
        expect(NOMBRES[href], `${donde} ${href}: el nombre contiene lo que se ve («${visible}»)`).toContain(visible);
      }
      await pagina.context().close();
    });

    // 🪤 Un enlace directo en un móvil que hidrata tarde. Al hidratar, la barra
    // corrige el enlace que WebKit no siempre aterriza, pero devolvía a la
    // tarjeta a quien ya había bajado leyendo (8.153 → 5.653; medido el
    // 21-oct). Los scripts de la app se retienen: la página se pinta (la revela
    // un script en línea del streaming) y no hidrata hasta soltarlos.
    test("un enlace directo que hidrata tarde: no devuelve a la tarjeta a quien ya bajó, y lleva a ella si la página sigue arriba", async ({
      abrir,
    }) => {
      for (const caso of ["ya bajó", "sigue arriba"] as const) {
        const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
        const donde = `[${motor} 390 #peso-pluma, ${caso}]`;
        let soltar = () => {};
        const retenidos = new Promise<void>((resolver) => (soltar = resolver));
        // Solo el JavaScript: con el CSS retenido, React no revela el contenido.
        await pagina.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (ruta) => {
          await retenidos;
          await ruta.continue();
        });
        await pagina.goto("/clasificacion#peso-pluma", { waitUntil: "commit" });
        await esperarListas(pagina, donde);
        // El aterrizaje del propio navegador, si lo hace.
        await pagina.waitForTimeout(800);
        if (caso === "ya bajó") await bajarLeyendo(pagina, 2500);
        else await pagina.evaluate(() => window.scrollTo(0, 0));
        const antes = await scrollQuieto(pagina);
        soltar();
        await esperarBarraHidratada(pagina, donde);
        if (caso === "ya bajó") {
          // Una corrección al hidratar llega en el mismo fotograma: se le da margen.
          await pagina.waitForTimeout(800);
          const despues = await pagina.evaluate(() => Math.round(scrollY));
          expect(Math.abs(despues - antes), `${donde} scrollY tras hidratar: ${despues} (antes, ${antes})`).toBeLessThanOrEqual(2);
        } else {
          await esperarAterrizaje(pagina, "peso-pluma", donde);
        }
        await pagina.context().close();
      }
    });

    test("de 360 a 1920: caras grandes, campeón con marco dorado, nombres enteros y sin desbordamiento", async ({
      abrir,
    }) => {
      test.setTimeout(120_000);
      for (const ancho of ANCHOS) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1 });
        await pagina.goto("/clasificacion");
        const donde = `[${motor} ${ancho}]`;
        // Con la página en streaming (un servidor sin la caché del ISR), el
        // esqueleto de loading.tsx va primero: se mide cuando están las listas.
        await expect
          .poll(() => pagina.locator("main ol > li").count(), { message: `${donde} las listas` })
          .toBeGreaterThanOrEqual(150);
        await expectNoHorizontalOverflow(pagina, `/clasificacion ${donde}`);

        const medidas = await medir(pagina);
        const filas = medidas.filter((m) => m.zona === "fila");
        const campeones = medidas.filter((m) => m.zona === "campeon");
        // 14 listas de hasta 15 y 12 campeones (11 hoy, con un título vacante):
        // con menos, la página no ha pintado la clasificación entera. En el
        // móvil, 5 por lista y el botón que abre el resto.
        const movil = ancho <= 700;
        expect(filas.length, `${donde} filas con cara a la vista`).toBeGreaterThanOrEqual(movil ? 60 : 150);
        const listas = await pagina.evaluate(() =>
          [...document.querySelectorAll("main ol")].map((ol) => {
            const filasDe = [...ol.querySelectorAll(":scope > li")];
            const boton = document.querySelector<HTMLElement>(`button[aria-controls="${ol.id}"]`);
            return {
              id: ol.id,
              total: filasDe.length,
              vistas: filasDe.filter((li) => li.getClientRects().length > 0).length,
              boton: boton && boton.getClientRects().length > 0 ? (boton.textContent ?? "").trim() : null,
            };
          }),
        );
        const listasMal = listas
          .filter((l) =>
            movil && l.total > 5
              ? l.vistas !== 5 || l.boton !== `Ver del 6 al ${l.total}`
              : l.vistas !== l.total || l.boton !== null,
          )
          .map((l) => `${l.id}: ${l.vistas} de ${l.total} a la vista, botón «${l.boton}»`);
        expect(listasMal, `${donde} listas (${movil ? "5 y «Ver del 6 al N»" : "enteras y sin botón"})`).toEqual([]);
        expect(campeones.length, `${donde} campeones con cara`).toBeGreaterThanOrEqual(8);
        // Y TODOS los bloques de campeón medidos: uno cuya etiqueta no
        // reconociera el selector saldría de la cuenta en silencio.
        const bloques = await pagina.locator("main .ranking-champion").count();
        expect(campeones.length, `${donde} bloques de campeón medidos (de ${bloques})`).toBe(bloques);

        const filasBajas = filas
          .filter((m) => m.alto < ALTO_MIN_CARA_FILA)
          .map((m) => `${m.nombre} (${m.alto.toFixed(1)} px)`);
        expect.soft(resumen(filasBajas), `${donde} caras de fila de menos de ${ALTO_MIN_CARA_FILA} px`).toEqual([]);

        const campeonesBajos = campeones
          .filter((m) => m.alto < ALTO_MIN_CARA_CAMPEON)
          .map((m) => `${m.nombre} (${m.alto.toFixed(1)} px)`);
        expect
          .soft(resumen(campeonesBajos), `${donde} caras de campeón de menos de ${ALTO_MIN_CARA_CAMPEON} px`)
          .toEqual([]);

        expect.soft(resumen(sinMarcoDorado(campeones)), `${donde} campeones sin el marco dorado`).toEqual([]);

        const cortados = medidas
          .filter((m) => m.cortado || m.lineas > m.lineasVisibles || m.pisaMovimiento)
          .map((m) => `${m.nombre} (${m.lineas}/${m.lineasVisibles} líneas${m.cortado ? ", se sale" : ""}${m.pisaMovimiento ? ", pisa el movimiento" : ""})`);
        expect.soft(resumen(cortados), `${donde} nombres cortados o encima del movimiento`).toEqual([]);

        const recortes = campeones.flatMap((m) => m.recortes.map((texto) => `${m.nombre}: «${texto}»`));
        expect.soft(resumen(recortes), `${donde} textos cortados en el bloque del campeón`).toEqual([]);

        // El lector de pantalla oye el nombre UNA vez (el enlace), no también
        // el alt de la foto: la cara va dentro de un aria-hidden. No depende
        // del ancho: basta mirarlo en el primero.
        if (ancho === ANCHOS[0]) {
          const visibles = medidas.filter((m) => !m.oculta).map((m) => m.nombre);
          expect
            .soft(resumen(visibles), `${donde} caras que repiten el nombre al lector de pantalla`)
            .toEqual([]);
        }
        await pagina.context().close();
      }
    });

    // Libra por libra con foto de MEDIO CUERPO (opción B del dueño, 28-nov,
    // final/v2/clasificacion-medio-cuerpo.html). Cifras FIJAS de la maqueta:
    // fila de 148 px con la foto a 132 de ancho (140 la del #1); en el móvil,
    // 108 y 80. La foto es la full_body_url de ufc.com (athlete_bio_full_body)
    // y su caja tiene la forma del fichero, 460×700, aunque llegue otro: la
    // ruta enlatada sirve una de 256×160, así que si la caja dependiera del
    // fichero mediría 50 de alto y no 201 (la página saltaría al cargar).
    // De la cuarta fila en adelante, lazy. Sin foto que cargue, la cara.
    test("libra por libra: foto de medio cuerpo con caja fija y lazy fuera de la primera pantalla, de 390 a 1440", async ({
      abrir,
    }) => {
      test.setTimeout(120_000);
      for (const ancho of [390, 768, 1024, 1440]) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1 });
        await pagina.goto("/clasificacion");
        const donde = `[${motor} ${ancho}]`;
        await esperarListas(pagina, donde);
        await expectNoHorizontalOverflow(pagina, `/clasificacion ${donde}`);
        const movil = ancho <= 700;
        const filas = await pagina.evaluate(() =>
          ["libra-por-libra-l", "libra-por-libra-femenino-l"].flatMap((id) =>
            [...document.querySelectorAll<HTMLLIElement>(`#${id} > li`)]
              .filter((li) => li.getClientRects().length > 0)
              .map((li, i) => {
                const img = li.querySelector<HTMLImageElement>("img.rk__body");
                const caja = img?.getBoundingClientRect();
                return {
                  donde: `${id} #${i + 1}`,
                  alto: li.getBoundingClientRect().height,
                  src: img?.getAttribute("src") ?? null,
                  carga: img?.getAttribute("loading") ?? null,
                  ancho: caja?.width ?? 0,
                  altoFoto: caja?.height ?? 0,
                  oculta: img?.closest('[aria-hidden="true"]') != null,
                  mascara: img
                    ? getComputedStyle(img.parentElement!).getPropertyValue("mask-image") ||
                      getComputedStyle(img.parentElement!).getPropertyValue("-webkit-mask-image")
                    : "",
                };
              }),
          ),
        );
        expect(filas.length, `${donde} filas del libra por libra a la vista`).toBe(movil ? 10 : 30);
        const altoMin = movil ? 108 : 148;
        // Las dos listas lado a lado pero estrechas (901-1180): foto de 100
        // (104 el #1), para que el nombre no se parta (prueba de abajo).
        const estrecha = ancho > 900 && ancho <= 1180;
        for (const f of filas) {
          const uno = f.donde.endsWith("#1");
          const anchoFoto = movil ? 80 : estrecha ? (uno ? 104 : 100) : uno ? 140 : 132;
          expect.soft(f.src ?? "(sin foto de cuerpo)", `${donde} ${f.donde}: la full_body_url`).toMatch(/athlete_bio_full_body/);
          expect.soft(f.alto, `${donde} ${f.donde}: alto de la fila`).toBeGreaterThanOrEqual(altoMin - 0.5);
          expect.soft(f.ancho, `${donde} ${f.donde}: ancho de la foto`).toBeCloseTo(anchoFoto, 0);
          expect.soft(f.altoFoto, `${donde} ${f.donde}: alto de la foto (forma 460×700)`).toBeCloseTo((anchoFoto * 700) / 460, 0);
          expect.soft(f.oculta, `${donde} ${f.donde}: oculta al lector (lo dice el enlace)`).toBe(true);
          expect.soft(f.mascara, `${donde} ${f.donde}: la máscara que funde la cintura`).toContain("gradient");
          const n = Number(f.donde.split("#")[1]);
          expect.soft(f.carga, `${donde} ${f.donde}: carga`).toBe(n <= 3 ? "eager" : "lazy");
        }
        // El titular de la Tanda 3 se conserva. Sus cifras salen del ranking
        // del día (ranking-headlines.ts): «7 de los 8 primeros…» o «Los 5
        // primeros…», así que se mira la forma, no el número.
        await expect(pagina.locator(".p4pband .titular").first()).toContainText(
          /\d+ de los \d+ primeros llevan cinturón|Los \d+ primeros llevan cinturón/,
        );
        await pagina.context().close();
      }
    });

    // A 1024 las dos listas van lado a lado y la foto de 132 dejaba el nombre
    // en 84 px: «ISLAM / MAKHAC / HEV», «KAYLA / HARRISO / N». Un nombre se
    // parte solo entre palabras: cada palabra cabe entera en UNA línea (un
    // Range por palabra da un solo rectángulo).
    test("libra por libra: ningún nombre se parte a media palabra, de 390 a 1440", async ({ abrir }) => {
      test.setTimeout(120_000);
      for (const ancho of [390, 768, 1024, 1150, 1440]) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1 });
        await pagina.goto("/clasificacion");
        const donde = `[${motor} ${ancho}]`;
        await esperarListas(pagina, donde);
        const partidos = await pagina.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".rks--p4p .rk__name")]
            .filter((el) => el.getClientRects().length > 0)
            .flatMap((el) => {
              const texto = el.firstChild;
              if (!texto || texto.nodeType !== Node.TEXT_NODE) return [];
              const contenido = texto.textContent ?? "";
              const malos: string[] = [];
              for (const m of contenido.matchAll(/\S+/g)) {
                const r = document.createRange();
                r.setStart(texto, m.index!);
                r.setEnd(texto, m.index! + m[0].length);
                const lineas = new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
                if (lineas.size > 1) malos.push(`${contenido}: «${m[0]}» en ${lineas.size} líneas`);
              }
              return malos;
            }),
        );
        expect(partidos, `${donde} nombres partidos a media palabra`).toEqual([]);
        await pagina.context().close();
      }
    });

    // Entre 901 y ~1250 px las dos listas van lado a lado y la placa dorada
    // («Campeón · Semipesado», una línea que no se parte) se salía de su
    // columna y tapaba el récord («15-1-0»). Lo que se mide: en cada fila
    // visible, ningún rectángulo de la placa, el país, el nombre o el apodo
    // pasa del borde izquierdo del récord de SU fila. A 901 el país
    // («Emiratos Árabes Unidos») tampoco cabía en la columna de 105 px.
    test("libra por libra: la placa, el país, el nombre y el apodo no pisan el récord, de 390 a 1440", async ({ abrir }) => {
      test.setTimeout(180_000);
      for (const ancho of [390, 901, 960, 1024, 1100, 1181, 1250, 1440]) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1 });
        await pagina.goto("/clasificacion");
        const donde = `[${motor} ${ancho}]`;
        await esperarListas(pagina, donde);
        const medidas = await pagina.evaluate(() =>
          [...document.querySelectorAll<HTMLLIElement>(".rks--p4p > li.rk--mc")]
            .filter((li) => li.getClientRects().length > 0)
            .map((li) => {
              const rec = li.querySelector<HTMLElement>(".rk__rec");
              const borde = rec?.getBoundingClientRect().left ?? Number.POSITIVE_INFINITY;
              const nombre = li.querySelector(".rk__name")?.textContent?.trim() ?? "?";
              // Dentro de .rk__who: la placa «Nuevo» del movimiento va a la
              // derecha del récord a propósito.
              const pisan = [".plate", ".rk__pais", ".rk__name", ".rk__nick"].flatMap((sel) =>
                [...li.querySelectorAll<HTMLElement>(`.rk__who ${sel}`)].flatMap((el) =>
                  [...el.getClientRects()]
                    .filter((r) => r.width > 0 && r.right > borde + 0.5)
                    .map((r) => `${nombre} ${sel} +${Math.round(r.right - borde)} px sobre «${rec?.textContent ?? ""}»`),
                ),
              );
              return { tieneRec: rec != null && rec.getClientRects().length > 0, pisan };
            }),
        );
        expect(medidas.length, `${donde} filas medidas`).toBeGreaterThanOrEqual(10);
        expect(medidas.every((m) => m.tieneRec), `${donde} cada fila enseña su récord`).toBe(true);
        expect(resumen(medidas.flatMap((m) => m.pisan)), `${donde} algo pisa el récord`).toEqual([]);
        await pagina.context().close();
      }
    });

    test("libra por libra: si la foto de cuerpo no carga, la fila enseña la cara, sin hueco roto", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 1024, height: 900, dpr: 1 });
      // Registrada después del comodín de `abrir`, gana: ninguna foto de cuerpo llega.
      await pagina.route(/athlete_bio_full_body/, (route) => route.fulfill({ status: 404, body: "" }));
      await pagina.goto("/clasificacion");
      const donde = `[${motor} 1024, sin fotos de cuerpo]`;
      await esperarListas(pagina, donde);
      const primera = pagina.locator("#libra-por-libra-l > li").first();
      await expect(primera.locator("img.rk__body"), `${donde} la foto rota se retira`).toHaveCount(0);
      const cara = primera.locator('img[alt^="Foto de "], img[alt^="Silueta de "]');
      await expect(cara, `${donde} la cara de reserva`).toHaveCount(1);
      await expect
        .poll(() => cara.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
          message: `${donde} la cara de reserva se pinta`,
        })
        .toBe(true);
      expect((await primera.boundingBox())?.height ?? 0, `${donde} la fila no encoge`).toBeGreaterThanOrEqual(147.5);
      await pagina.context().close();
    });

    test("cada cara de ufc.com baja la copia que necesita: la de 256 a 1x, el original en el campeón a 2x y en todo a 3x", async ({
      abrir,
    }) => {
      test.setTimeout(120_000);
      for (const dpr of [1, 2, 3]) {
        const { pagina, originales } = await abrir({ width: 390, height: 844, dpr });
        await pagina.goto("/clasificacion");
        const deUfc = (await cargarCaras(pagina)).filter((c) => GUARDADA.test(c.src));
        const donde = `[${motor} 390@${dpr}x]`;
        const campeones = deUfc.filter((c) => c.zona === "campeon");
        const filas = deUfc.filter((c) => c.zona === "fila");
        expect(campeones.length, `${donde} campeones con cara de ufc.com (event_results)`).toBeGreaterThan(0);
        expect(filas.length, `${donde} filas con cara de ufc.com (event_results)`).toBeGreaterThan(0);

        for (const cara of deUfc) {
          expect(
            cara.srcset ?? "(sin srcset)",
            `${donde} ${cara.nombre}: srcset con la guardada y el original`,
          ).toMatch(SRCSET_HD);
        }
        // Nitidez = px del fichero / px pintados × DPR. En el móvil, fila: 86 px
        // de ancho; campeón: 160. La de 256 basta mientras ancho × DPR ≤ 256.
        const quiereOriginal = (c: CaraCargada) => (c.zona === "campeon" ? dpr >= 2 : dpr >= 3);
        for (const cara of deUfc) {
          if (quiereOriginal(cara)) {
            expect(cara.actual, `${donde} ${cara.zona} ${cara.nombre}: baja el original`).toMatch(ORIGINAL);
            expect(cara.ancho, `${donde} ${cara.zona} ${cara.nombre}: ancho del fichero`).toBeGreaterThanOrEqual(500);
          } else {
            expect(cara.actual, `${donde} ${cara.zona} ${cara.nombre}: sigue con la de 256`).toMatch(GUARDADA);
            expect(cara.ancho, `${donde} ${cara.zona} ${cara.nombre}: ancho del fichero`).toBe(256);
          }
        }
        if (dpr === 1) {
          expect(originales, `${donde} ningún original en toda la página a 1x`).toEqual([]);
        }
        await pagina.context().close();
      }
    });

    test("en oscuro: el marco del campeón sigue dorado y el texto de su bloque cabe", async ({ abrir }) => {
      test.setTimeout(60_000);
      // 390: la tarjeta estrecha (el nombre bajo la foto); 1280: las tres
      // columnas (estrecha también) y la pareja libra por libra (ancha).
      for (const ancho of [390, 1280]) {
        const { pagina } = await abrir({ width: ancho, height: 900, dpr: 1, tema: "dark" });
        await pagina.goto("/clasificacion");
        const donde = `[${motor} ${ancho} oscuro]`;
        await expect(pagina.locator("html"), `${donde} el tema`).toHaveClass(/(^|\s)dark(\s|$)/);
        await expect
          .poll(() => pagina.locator("main ol > li").count(), { message: `${donde} las listas` })
          .toBeGreaterThanOrEqual(150);
        const campeones = (await medir(pagina)).filter((m) => m.zona === "campeon");
        expect(campeones.length, `${donde} campeones con cara`).toBeGreaterThanOrEqual(8);
        const bloques = await pagina.locator("main .ranking-champion").count();
        expect(campeones.length, `${donde} bloques de campeón medidos (de ${bloques})`).toBe(bloques);
        expect.soft(resumen(sinMarcoDorado(campeones)), `${donde} campeones sin el marco dorado`).toEqual([]);
        const recortes = campeones.flatMap((m) => m.recortes.map((texto) => `${m.nombre}: «${texto}»`));
        expect.soft(resumen(recortes), `${donde} textos cortados en el bloque del campeón`).toEqual([]);
        await pagina.context().close();
      }
    });

    test("el foco de teclado rodea la fila entera con un anillo de 2 px", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      await pagina.goto("/clasificacion");
      const enlace = pagina.locator('main ol > li a[href^="/fighters/"]').first();
      await expect(enlace).toBeVisible();
      // Foco por script: WebKit, como Safari, no lleva el Tab a los enlaces.
      // Sin un clic antes, los dos motores lo tratan como de teclado
      // (:focus-visible), y se comprueba abajo.
      await enlace.focus();
      const anillo = await enlace.evaluate((a) => {
        const estilo = getComputedStyle(a, "::after");
        const fila = a.closest("li")?.getBoundingClientRect();
        return {
          deTeclado: a.matches(":focus-visible"),
          contenido: estilo.content,
          grosor: estilo.outlineWidth,
          trazo: estilo.outlineStyle,
          ancho: parseFloat(estilo.width) || 0,
          alto: parseFloat(estilo.height) || 0,
          anchoFila: fila?.width ?? 0,
          altoFila: fila?.height ?? 0,
        };
      });
      const donde = `[${motor} 390]`;
      expect(anillo.deTeclado, `${donde} el enlace de la fila 1 tiene :focus-visible`).toBe(true);
      // El anillo de toda la web (globals.css, :focus-visible) es de 2 px.
      expect.soft(anillo.grosor, `${donde} grosor del anillo`).toBe("2px");
      expect.soft(anillo.trazo, `${donde} trazo del anillo`).toBe("solid");
      // Dibujado en el ::after estirado del enlace: la fila entera, no el texto.
      expect.soft(anillo.contenido, `${donde} el ::after del enlace existe`).not.toBe("none");
      expect.soft(anillo.ancho, `${donde} ancho del anillo (fila: ${anillo.anchoFila} px)`).toBeGreaterThanOrEqual(anillo.anchoFila - 2);
      expect.soft(anillo.alto, `${donde} alto del anillo (fila: ${anillo.altoFila} px)`).toBeGreaterThanOrEqual(anillo.altoFila - 2);
      await pagina.context().close();
    });

    // Regla del dueño (s22): a 768, todo lo que se pulsa mide 32 px de alto o
    // más. Antes de la remodelación, ~190 enlaces de nombre se quedaban por
    // debajo (el texto, sin su fila).
    test("a 768, todo enlace y botón de la página mide 32 px de alto o más", async ({ abrir }) => {
      const { pagina } = await abrir({ width: 768, height: 1024, dpr: 1 });
      const donde = `[${motor} 768]`;
      await pagina.goto("/clasificacion");
      await esperarListas(pagina, donde);
      const { total, bajos } = await pagina.evaluate(() => {
        const pulsables = [...document.querySelectorAll<HTMLElement>("main a, main button")].filter(
          (el) => el.getClientRects().length > 0,
        );
        return {
          total: pulsables.length,
          bajos: pulsables
            .filter((el) => el.getBoundingClientRect().height < 32)
            .map((el) => `${(el.textContent ?? "").trim().slice(0, 24)} (${el.getBoundingClientRect().height.toFixed(1)} px)`),
        };
      });
      expect(total, `${donde} enlaces y botones`).toBeGreaterThanOrEqual(150);
      expect(resumen(bajos), `${donde} de menos de 32 px`).toEqual([]);
      await pagina.context().close();
    });

    // final/clasificacion.html: en el móvil, el top 5 y «Ver del 6 al 15».
    test("en el móvil, «Ver del 6 al 15» abre el resto, lleva el foco a la fila 6 y vuelve a plegar", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 «Ver del 6 al 15»]`;
      await pagina.goto("/clasificacion#peso-pluma");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      const lista = pagina.locator("#peso-pluma ol");
      const boton = pagina.locator('#peso-pluma button[aria-controls="peso-pluma-l"]');
      const vistas = () =>
        lista.evaluate((ol) => [...ol.children].filter((li) => li.getClientRects().length > 0).length);
      const total = await lista.locator(":scope > li").count();
      expect(total, `${donde} filas de Pluma`).toBeGreaterThan(5);
      expect(await vistas(), `${donde} plegada`).toBe(5);
      await expect(boton).toHaveText(`Ver del 6 al ${total}`);
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      await boton.click();
      await expect(boton).toHaveAttribute("aria-expanded", "true");
      expect(await vistas(), `${donde} abierta`).toBe(total);
      expect(
        await pagina.evaluate(() => document.activeElement?.closest("li")?.querySelector(".rk__n")?.textContent?.trim()),
        `${donde} el foco, en la fila 6`,
      ).toBe("6");
      await expect(boton).toHaveText("Ver solo los 5 primeros");
      await boton.click();
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      expect(await vistas(), `${donde} plegada otra vez`).toBe(5);
      await pagina.context().close();
    });

    // Revisión de la Tanda 3 (28-nov): el foco iba al primer ENLACE de las
    // filas reveladas. Un luchador sin ficha (sin fighterId) se pinta con un
    // <span>, y el foco saltaba a la fila 7, o a ninguna. Se simula quitando el
    // enlace de la fila 6 antes de abrir: el foco tiene que quedar en la fila 6.
    test("en el móvil, si la fila 6 no tiene enlace, «Ver del 6 al 15» lleva el foco a la propia fila 6", async ({
      abrir,
    }) => {
      const { pagina } = await abrir({ width: 390, height: 844, dpr: 1 });
      const donde = `[${motor} 390 fila 6 sin enlace]`;
      await pagina.goto("/clasificacion#peso-pluma");
      await esperarListas(pagina, donde);
      await esperarBarraHidratada(pagina, donde);
      await pagina.locator("#peso-pluma ol > li").nth(5).evaluate((li) => {
        const a = li.querySelector("a");
        if (!a) throw new Error("la fila 6 no tenía enlace");
        const span = document.createElement("span");
        span.className = a.className;
        span.textContent = a.textContent;
        a.replaceWith(span);
      });
      await pagina.locator('#peso-pluma button[aria-controls="peso-pluma-l"]').click();
      expect(
        await pagina.evaluate(() => {
          const el = document.activeElement;
          return el?.closest("li")?.querySelector(".rk__n")?.textContent?.trim() ?? el?.tagName ?? null;
        }),
        `${donde} el foco, en la fila 6`,
      ).toBe("6");
      await pagina.context().close();
    });

    // Revisión de la Tanda 3 (28-nov): el CSS que importa una ruta sigue
    // cargado tras navegar en el cliente, y clasificacion.css tenía clases sin
    // ámbito (.group, .more, .legend…). `.group + .group` daba 72 px de margen
    // a las tarjetas de /eventos (que llevan la utilidad `group` de Tailwind)
    // al llegar desde /clasificacion. Se compara con /eventos cargada directa.
    if (motor === "chromium") {
      test("navegar en el cliente de /clasificacion a /eventos no cambia los márgenes de /eventos", async ({
        abrir,
      }) => {
        const { pagina } = await abrir({ width: 1440, height: 900, dpr: 1 });
        const margenes = () =>
          pagina.evaluate(() =>
            [...document.querySelectorAll("main [data-event-row], main .month")].map((el) => getComputedStyle(el).marginTop),
          );
        // s22, tanda 4 (29-nov): /eventos is rows and month headings now, not
        // the cards with Tailwind's `group`; the leak it watches is the same.
        await pagina.goto("/eventos");
        await expect.poll(() => pagina.locator("main [data-event-row]").count()).toBeGreaterThanOrEqual(2);
        const directa = await margenes();
        await pagina.goto("/clasificacion");
        await esperarListas(pagina, "[chromium 1440 fuga de CSS]");
        await pagina.evaluate(() => ((window as unknown as { __sinRecargar: boolean }).__sinRecargar = true));
        await pagina.locator('header a[href="/eventos"]:visible').first().click();
        await pagina.waitForURL(/\/eventos$/);
        await expect
          .poll(() => pagina.locator("main [data-event-row], main .month").count())
          .toBe(directa.length);
        expect(
          await pagina.evaluate(() => (window as unknown as { __sinRecargar?: boolean }).__sinRecargar === true),
          "la navegación fue en el cliente (sin recargar)",
        ).toBe(true);
        expect(await margenes(), "márgenes de /eventos tras venir de /clasificacion").toEqual(directa);
        await pagina.context().close();
      });
    }

    if (motor === "webkit") {
      test("WebKit pinta la página entera: ningún cuadro sin pintar al bajar", async ({ abrir }) => {
        test.setTimeout(90_000);
        for (const pantalla of [
          { width: 1280, height: 900, dpr: 1 },
          { width: 390, height: 844, dpr: 2 },
        ]) {
          const { pagina } = await abrir({ ...pantalla, tema: "dark" });
          const decodificador = await pagina.context().newPage();
          await pagina.goto("/clasificacion");
          await expect.poll(() => pagina.locator("main ol > li").count()).toBeGreaterThanOrEqual(150);
          const huecos: string[] = [];
          // Las 4 primeras pantallas: la libra por libra y las primeras
          // divisiones con campeón (el cuadro salía en TODAS las tarjetas).
          for (let n = 0; n < 4; n++) {
            await pagina.evaluate((y) => window.scrollTo(0, y), n * pantalla.height);
            // Con las caras de la pantalla ya pintadas y la entrada acabada:
            // el cuadro aparecía al pintar la cara, no antes.
            await expect
              .poll(() =>
                pagina.evaluate(() =>
                  [...document.querySelectorAll<HTMLImageElement>("main img")]
                    .filter((img) => {
                      const caja = img.getBoundingClientRect();
                      return caja.bottom > 0 && caja.top < innerHeight;
                    })
                    .every((img) => img.complete),
                ),
              )
              .toBe(true);
            await pagina.evaluate(() =>
              Promise.all(
                document
                  .getAnimations()
                  .filter((a) => a.effect?.getTiming().iterations !== Infinity)
                  .map((a) => a.finished.catch(() => undefined)),
              ),
            );
            const sinPintarAqui = await sinPintar(decodificador, await pagina.screenshot());
            if (sinPintarAqui !== 0) huecos.push(`pantalla ${n + 1}: ${sinPintarAqui} px`);
          }
          expect
            .soft(huecos, `[webkit ${pantalla.width}@${pantalla.dpr}x oscuro] píxeles sin pintar`)
            .toEqual([]);
          await pagina.context().close();
        }
      });
    }
  });
}

// Codex sobre d-8 (7-dic-2026): con la foto del campeón a 190 px fijos, a 320 px
// el texto se quedaba con 82 px. Ahora la foto encoge con la pantalla; aquí se
// mide con los campeones reales que no se sale nada del bloque ni se corta
// ningún nombre dentro de una palabra.
test("a 320 px, el bloque del campeón cabe entero: nada se sale y ningún apellido se parte", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/clasificacion");
  await expect.poll(() => page.locator('main [data-testid="ranking-champion"]').count()).toBeGreaterThanOrEqual(8);
  const fallos = await page.evaluate(() => {
    const malos: string[] = [];
    for (const bloque of document.querySelectorAll<HTMLElement>('main [data-testid="ranking-champion"]')) {
      const caja = bloque.getBoundingClientRect();
      const nombre = bloque.querySelector<HTMLElement>(".ch__name")?.textContent?.trim() ?? "?";
      for (const el of bloque.querySelectorAll<HTMLElement>(".ch__txt *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > caja.right + 0.5) malos.push(`${nombre}: «${el.textContent?.trim()}» se sale ${Math.round(r.right - caja.right)} px`);
      }
      // Un apellido partido: alguna palabra del nombre ocupa dos líneas.
      const enlace = bloque.querySelector<HTMLElement>(".ch__name");
      if (enlace) {
        const recorrido = document.createTreeWalker(enlace, NodeFilter.SHOW_TEXT);
        for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
          const texto = nodo.textContent ?? "";
          let i = 0;
          for (const palabra of texto.split(" ")) {
            if (palabra) {
              const rango = document.createRange();
              rango.setStart(nodo, i);
              rango.setEnd(nodo, i + palabra.length);
              const tops = new Set([...rango.getClientRects()].filter((c) => c.width > 0).map((c) => Math.round(c.top)));
              if (tops.size > 1) malos.push(`${nombre}: «${palabra}» partida en ${tops.size} líneas`);
            }
            i += palabra.length + 1;
          }
        }
      }
    }
    return malos;
  });
  expect(fallos).toEqual([]);
});
