import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── Los campeones actuales, en oro, en /fighters (el dueño, 29-oct-2026) ───
//
// «Bordear los cuadros donde están los CAMPEONES actuales y resaltarlos con un
// bordeado oro, solo a los actuales campeones y así con los que vayan
// llegando». Lo que se vigila:
//   · La tarjeta de un campeón actual lleva el marcador, la etiqueta visible
//     «Campeón» (el significado no va solo en el color) y el borde dorado; la
//     de cualquier otro, nada de eso. Una campeona lleva «Campeona».
//   · «Campeón» también en la descripción accesible del enlace.
//   · La etiqueta va montada en la línea sobre la que se apoya la foto, en el
//     centro, y no en una esquina de la foto: ahí tapaba el pelo de Natalia
//     Silva, Kayla Harrison y Carlos Ulberg entre 414 y 460 px, entre 640 y 700
//     y entre 1100 y 1175 (revisión visual del 29-oct-2026), y la cabeza se le
//     metía debajo al crecer con el ratón.
//   · El oro NO mueve la rejilla: mismo grosor de borde (el segundo píxel de
//     oro es un anillo que no ocupa sitio) y la misma zona de foto.
//   · Al pasar el ratón o con el foco del teclado sigue en oro y brilla más; no
//     se pone rojo.
//   · La etiqueta cumple el contraste AA en los dos temas.
//
// ── Y «Campeona» también en /clasificacion y en la ficha (el dueño, 30-oct-2026) ──
//
// Con la MISMA regla que las tarjetas (inferFighterGender: «women» en la
// división). Lo que se vigila:
//   · En /clasificacion, cada bloque de campeón dice «Campeona» en una división
//     femenina y «Campeón» en una masculina (la de su cabecera, «(F)»).
//   · La ficha de cada campeona dice «Campeona» en su insignia de la cabecera
//     y en su trayectoria de ranking (eje, titular, leyenda, hitos); la de un
//     campeón sigue diciendo «Campeón». (d-13b: la frase «El #1 (y la
//     campeona) aparecen arriba.» y los <title> de cada punto se fueron con el
//     gráfico viejo; el eje dice ahora «Campeona» en su fila de arriba.)
//   · La de una mujer que NO es campeona también dice «Campeona» en su
//     trayectoria, y nunca «Campeón».
//
// 🪤 SIN NOMBRES FIJOS: el ranking cambia cada semana. Los campeones se leen de
// /clasificacion, que es quien los publica (sus bloques dorados), y se cruzan
// por el /fighters/<id> del enlace.
//
// ── Opción A del dueño (luchadores-a, 7-dic-2026): «Cromo sin caja» ─────────
// Ya no hay marco: cada luchador se apoya en una línea de 2 px (.fc__suelo),
// DORADA si es campeón actual y del color de las reglas si no; ROJA al pasar
// el ratón y con el foco del teclado (la maqueta, .it:hover .suelo). La placa
// cuelga justo DEBAJO de la línea y dice «Campeón · División». En la vista por
// defecto los campeones tienen su banda («Campeones», champions-grid) y la
// plantilla no los repite.
//
// Corre en los seis proyectos: el dorado se mide en claro y en oscuro, y la
// etiqueta a 390, 768 y 1280. Los tres de /clasificacion y la ficha, solo en
// movil-light: comparan textos, que no dependen ni del ancho ni del tema.
//
// 🪤 Los colores se pasan a RGB pintándolos en un <canvas>. Si el navegador no
// entendiera la sintaxis (oklch), fillStyle se quedaría con el color de antes y
// dos colores ilegibles saldrían «iguales»: la comparación pasaría sin mirar
// nada. Por eso se pinta primero un CENTINELA y, si sigue ahí, el test revienta.

const TARJETAS = '[data-testid="roster-card"]';
const CENTINELA = "#fe01fd";

/** «Campeona» si la categoría de la tarjeta es femenina («Peso Mosca (F)»). */
const etiquetaEsperada = (categoria: string) => (/\(F\)/.test(categoria) ? "Campeona" : "Campeón");

/** Los /fighters/<id> de los campeones que publica /clasificacion. */
async function campeonesPublicados(page: Page): Promise<Set<string>> {
  await page.goto("/clasificacion");
  const enlaces = page.locator('[data-testid="ranking-champion"] a[href^="/fighters/"]');
  await expect(enlaces.first()).toBeAttached();
  const hrefs = await enlaces.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  return new Set(hrefs);
}

async function esperarTarjetas(page: Page) {
  await expect(page.locator(TARJETAS).first()).toBeVisible();
  // Las tarjetas entran con una animación escalonada: se mide en reposo (todas
  // las animaciones CSS de dentro de las rejillas, sea cual sea su nombre).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const rejillas = [...document.querySelectorAll('[data-testid="roster-grid"], [data-testid="champions-grid"]')];
        return document.getAnimations().every((a) => {
          const objetivo = (a.effect as KeyframeEffect | null)?.target;
          return !objetivo || !rejillas.some((r) => r.contains(objetivo)) || a.playState === "finished";
        });
      }),
    )
    .toBe(true);
}

type Medida = {
  href: string;
  /** En qué rejilla está: la banda de campeones o la plantilla. */
  rejilla: "banda" | "plantilla" | null;
  marcador: string | null;
  etiqueta: string | null;
  categoria: string;
  /** La placa, respecto de la línea de 2 px (el suelo) y del nombre. */
  etiquetaPos: { bajoLaLinea: boolean; dentro: boolean; libreDelTexto: boolean } | null;
  describe: string;
  /** El color (RGB) de la línea sobre la que se apoya el luchador. */
  suelo: number[];
  sueloAlto: number;
  zonaAlto: number;
  alto: number;
  arriba: number;
};

/**
 * Cada tarjeta, con el color de su línea pasado a RGB por un <canvas>: así el
 * token del oro (--gold) se compara con lo que pinta el navegador, sea cual
 * sea la forma en que lo serialice.
 */
async function medirTarjetas(page: Page): Promise<{ tarjetas: Medida[]; oro: number[] }> {
  return page.evaluate(([selector, centinela]) => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 1;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
    const aRgb = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = centinela;
      ctx.fillStyle = color;
      if (ctx.fillStyle === centinela) throw new Error(`el navegador no entiende el color «${color}»`);
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const rejilla = document.querySelector<HTMLElement>('[data-testid="roster-grid"]')!;
    const sonda = document.createElement("span");
    sonda.style.color = "var(--gold, rgb(1, 2, 3))";
    rejilla.appendChild(sonda);
    const oro = aRgb(getComputedStyle(sonda).color);
    sonda.remove();
    const tarjetas = [...document.querySelectorAll<HTMLElement>(selector)].map((a) => {
      const etiqueta = a.querySelector<HTMLElement>("[data-champion-badge]");
      const zona = a.querySelector<HTMLElement>('[data-testid="roster-card-photo"]');
      const suelo = a.querySelector<HTMLElement>(".fc__suelo");
      const t = a.getBoundingClientRect();
      const e = etiqueta?.getBoundingClientRect();
      const m = suelo?.getBoundingClientRect();
      const nombre = a.querySelector<HTMLElement>(".fc__name")?.getBoundingClientRect();
      const enBanda = a.closest('[data-testid="champions-grid"]') !== null;
      const enPlantilla = a.closest('[data-testid="roster-grid"]') !== null;
      return {
        href: a.getAttribute("href") ?? "",
        rejilla: enBanda ? ("banda" as const) : enPlantilla ? ("plantilla" as const) : null,
        marcador: a.getAttribute("data-champion"),
        etiqueta: etiqueta && etiqueta.offsetWidth > 0 ? (etiqueta.textContent ?? "").trim() : null,
        // La división: la de debajo del récord o, en la banda, la de la placa.
        categoria: (a.querySelector(".fc__div")?.textContent ?? etiqueta?.textContent ?? "").trim(),
        etiquetaPos:
          e && m && nombre
            ? {
                // Colgada de la línea: empieza justo donde acaba la línea.
                bajoLaLinea: Math.abs(e.top - m.bottom) <= 1,
                dentro: e.left >= t.left - 0.5 && e.right <= t.right + 0.5,
                libreDelTexto: e.bottom <= nombre.top + 0.5,
              }
            : null,
        describe: (a.getAttribute("aria-describedby") ?? "")
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" "),
        suelo: suelo ? aRgb(getComputedStyle(suelo).backgroundColor) : [],
        sueloAlto: m?.height ?? 0,
        zonaAlto: zona?.getBoundingClientRect().height ?? 0,
        alto: t.height,
        arriba: Math.round(t.top),
      };
    });
    return { tarjetas, oro };
  }, [TARJETAS, CENTINELA] as const);
}

const igual = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 2);

// luchadores-a (7-dic, option A): the gold is the 2 px floor line the fighter
// stands on, and the gold plate «Campeón · División» hangs under it. Before
// (s22) it was a gilt line on the base of a boxed frame.
test("/fighters: los campeones actuales llevan la línea de oro y la placa, y nadie más", async ({ page }) => {
  const campeones = await campeonesPublicados(page);
  expect(campeones.size, "/clasificacion no publica campeones").toBeGreaterThan(0);

  let vistosCampeones = 0;
  let vistasCampeonas = 0;
  let vistosOtros = 0;
  // La vista por defecto (la banda + la plantilla sin ellos) y la de más
  // victorias (la lista normal, con los campeones en su sitio).
  for (const ruta of ["/fighters", "/fighters?sort=wins"]) {
    await page.goto(ruta);
    await esperarTarjetas(page);
    await expectNoHorizontalOverflow(page, ruta);
    const { tarjetas, oro } = await medirTarjetas(page);
    expect(tarjetas.filter((t) => t.rejilla === "plantilla"), `${ruta}: tarjetas de la plantilla`).toHaveLength(24);
    expect(oro, "el token --gold no existe").not.toEqual([1, 2, 3]);

    if (ruta === "/fighters") {
      // La banda lleva a TODOS los campeones que publica /clasificacion, y la
      // plantilla no repite a ninguno.
      const banda = new Set(tarjetas.filter((t) => t.rejilla === "banda").map((t) => t.href));
      expect([...banda].sort(), "la banda no lleva a los campeones de /clasificacion").toEqual([...campeones].sort());
      const repetidos = tarjetas.filter((t) => t.rejilla === "plantilla" && campeones.has(t.href));
      expect(repetidos.map((t) => t.href), "la plantilla repite campeones").toEqual([]);
    } else {
      expect(tarjetas.filter((t) => t.rejilla === "banda"), `${ruta}: con otro orden no hay banda`).toHaveLength(0);
    }

    for (const t of tarjetas) {
      const donde = `${ruta} ${t.href}`;
      expect(t.sueloAlto, `${donde}: la línea no mide 2 px`).toBeCloseTo(2, 0);
      if (campeones.has(t.href)) {
        vistosCampeones += 1;
        const esperada = etiquetaEsperada(t.categoria);
        if (esperada === "Campeona") vistasCampeonas += 1;
        expect(t.marcador, `${donde}: campeón sin marcador`).toBe("true");
        expect(t.etiqueta, `${donde} (${t.categoria}): la etiqueta visible`).toMatch(new RegExp(`^${esperada} · \\S`));
        expect(t.etiquetaPos, `${donde}: sin etiqueta, línea o nombre que medir`).not.toBeNull();
        const pos = t.etiquetaPos!;
        expect(pos.bajoLaLinea, `${donde}: la etiqueta no cuelga de la línea`).toBe(true);
        expect(pos.dentro, `${donde}: la etiqueta se sale de la tarjeta`).toBe(true);
        expect(pos.libreDelTexto, `${donde}: la etiqueta pisa el nombre`).toBe(true);
        expect(t.describe, `${donde}: el lector no oye «${esperada}»`).toMatch(new RegExp(`^${esperada}\\b`));
        expect(igual(t.suelo, oro), `${donde}: la línea no es dorada (${JSON.stringify(t.suelo)})`).toBe(true);
      } else {
        vistosOtros += 1;
        expect(t.marcador, `${donde}: no es campeón y lleva marcador`).toBeNull();
        expect(t.etiqueta, `${donde}: no es campeón y lleva la etiqueta`).toBeNull();
        expect(t.describe, `${donde}: no es campeón y el lector oye «Campeón»`).not.toMatch(/Campe(ón|ona)/);
        expect(igual(t.suelo, oro), `${donde}: no es campeón y su línea es dorada`).toBe(false);
      }
    }

    // La rejilla no se mueve: en cada rejilla todas las zonas de foto miden lo
    // mismo y, en cada fila, todas las tarjetas tienen el mismo alto.
    for (const cual of ["banda", "plantilla"] as const) {
      const deEsta = tarjetas.filter((t) => t.rejilla === cual);
      if (!deEsta.length) continue;
      const zonas = new Set(deEsta.map((t) => Math.round(t.zonaAlto)));
      expect([...zonas], `${ruta} (${cual}): zonas de foto de altos distintos`).toHaveLength(1);
      const filas = new Map<number, number[]>();
      for (const t of deEsta) filas.set(t.arriba, [...(filas.get(t.arriba) ?? []), t.alto]);
      for (const [arriba, altos] of filas) {
        expect(Math.max(...altos) - Math.min(...altos), `${ruta} (${cual}), fila en y=${arriba}: altos ${altos}`).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(vistosCampeones, "ningún campeón en las páginas mirada").toBeGreaterThan(0);
  expect(vistasCampeonas, "ninguna campeona: «Campeona» no se ha probado").toBeGreaterThan(0);
  expect(vistosOtros, "ningún no campeón en las páginas miradas").toBeGreaterThan(0);
});

test("/fighters: al pasar el ratón y con el teclado, la línea del campeón se pone roja y vuelve al oro", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("escritorio"), "el hover de verdad es del escritorio");
  await page.goto("/fighters");
  await esperarTarjetas(page);
  const campeon = page.locator(`${TARJETAS}[data-champion="true"]`).first();
  await expect(campeon, "la primera página no trae campeones").toBeVisible();

  const estado = () =>
    campeon.evaluate((a, centinela) => {
      const lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = 1;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
      const aRgb = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = centinela;
        ctx.fillStyle = color;
        if (ctx.fillStyle === centinela) throw new Error(`el navegador no entiende el color «${color}»`);
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",");
      };
      const suelo = a.querySelector<HTMLElement>(".fc__suelo")!;
      const sonda = document.createElement("span");
      sonda.style.color = "var(--gold, rgb(1, 2, 3))";
      a.appendChild(sonda);
      const oro = aRgb(getComputedStyle(sonda).color);
      sonda.style.color = "var(--acc, rgb(1, 2, 3))";
      const rojo = aRgb(getComputedStyle(sonda).color);
      sonda.remove();
      return { suelo: aRgb(getComputedStyle(suelo).backgroundColor), oro, rojo };
    }, CENTINELA);

  const reposo = await estado();
  expect(reposo.oro, "falta el token --gold").not.toBe("1,2,3");
  expect(reposo.rojo, "falta el token --acc").not.toBe("1,2,3");
  expect(reposo.suelo, "en reposo la línea es dorada").toBe(reposo.oro);

  await campeon.hover();
  await expect.poll(async () => (await estado()).suelo, { message: "al pasar el ratón la línea no se pone roja" }).toBe(reposo.rojo);

  // Con el TECLADO (Shift antes del foco enciende :focus-visible también en WebKit).
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await estado()).suelo).toBe(reposo.oro);
  await page.keyboard.press("Shift");
  await campeon.focus();
  await expect.poll(async () => (await estado()).suelo, { message: "con el foco la línea no se pone roja" }).toBe(reposo.rojo);
  // Y el foco se VE: contorno de 2 px en el rojo del sistema.
  const contorno = await campeon.evaluate((a) => {
    const e = getComputedStyle(a);
    return { estilo: e.outlineStyle, ancho: parseFloat(e.outlineWidth) };
  });
  expect(contorno.estilo).toBe("solid");
  expect(contorno.ancho).toBeGreaterThanOrEqual(2);
});

/**
 * Cada etiqueta «Campeón» que casa con `selector`: su texto contra su PROPIO
 * fondo, con los colores que resuelve el navegador (un <canvas> pasa cualquier
 * sintaxis CSS, oklch incluido, a RGB).
 */
async function medirEtiquetas(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((nodos, centinela) => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 1;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
    const aRgba = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = centinela;
      ctx.fillStyle = color;
      if (ctx.fillStyle === centinela) throw new Error(`el navegador no entiende el color «${color}»`);
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    return nodos.map((n) => {
      const estilo = getComputedStyle(n);
      const texto = aRgba(estilo.color);
      const fondo = aRgba(estilo.backgroundColor);
      const [claro, oscuro] = [lum(texto), lum(fondo)].sort((a, b) => b - a);
      return {
        opaco: fondo[3] === 1,
        ratio: Math.round(((claro + 0.05) / (oscuro + 0.05)) * 100) / 100,
        tamano: parseFloat(estilo.fontSize),
      };
    });
  }, CENTINELA);
}

type BloqueDeCampeon = {
  division: string;
  /** La cabecera de su tarjeta: «Peso Gallo (F)». */
  categoria: string;
  /** El texto de la placa dorada del bloque ([data-champion-label]), o null si no la tiene. */
  etiqueta: string | null;
  href: string | null;
};

/** Cada bloque de campeón de /clasificacion, con la cabecera de su tarjeta. */
async function bloquesDeCampeon(page: Page): Promise<BloqueDeCampeon[]> {
  await page.goto("/clasificacion");
  // 🪤 En streaming, React deja el contenido unos cientos de ms en un div
  // oculto fuera de <main>: se espera a que el primer bloque SE VEA en <main>
  // (la página no tiene más Suspense: entra todo a la vez).
  await expect(page.locator('main [data-testid="ranking-champion"]').first()).toBeVisible();
  return page.locator('main [data-testid="ranking-card"]').evaluateAll((tarjetas) =>
    tarjetas
      .filter((t) => t.querySelector('[data-testid="ranking-champion"]'))
      .map((t) => {
        const bloque = t.querySelector('[data-testid="ranking-champion"]')!;
        // Remodelación s22: the label is the gold plate of the block
        // ([data-champion-label]), no longer a <p>.
        const etiqueta = bloque.querySelector("[data-champion-label]");
        return {
          division: t.getAttribute("data-division") ?? "",
          categoria: t.querySelector("h3")?.textContent?.trim() ?? "",
          etiqueta: etiqueta?.textContent?.trim() ?? null,
          href: bloque.querySelector('a[href^="/fighters/"]')?.getAttribute("href") ?? null,
        };
      }),
  );
}

test("/clasificacion: «Campeona» en las divisiones femeninas y «Campeón» en las masculinas", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "compara textos: no depende del ancho ni del tema");
  const bloques = await bloquesDeCampeon(page);
  const mujeres = bloques.filter((b) => etiquetaEsperada(b.categoria) === "Campeona");
  // Sin una de cada, el test pasaría sin haber mirado la mitad de la regla.
  expect(mujeres.length, "ninguna división femenina con campeona: «Campeona» no se ha probado").toBeGreaterThan(0);
  expect(bloques.length - mujeres.length, "ninguna división masculina con campeón").toBeGreaterThan(0);
  for (const b of bloques) {
    expect(b.etiqueta, `${b.division} (${b.categoria}): la etiqueta del campeón`).toBe(etiquetaEsperada(b.categoria));
  }
});

test("la ficha de cada campeona dice «Campeona» (insignia, frase y trayectoria), y la de un campeón «Campeón»", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "compara textos: no depende del ancho ni del tema");
  test.setTimeout(120_000);
  const bloques = (await bloquesDeCampeon(page)).filter((b) => b.href);
  const campeonas = bloques.filter((b) => etiquetaEsperada(b.categoria) === "Campeona");
  // El control: UN campeón (el primero que publica /clasificacion).
  const campeon = bloques.find((b) => etiquetaEsperada(b.categoria) === "Campeón");
  expect(campeonas.length, "/clasificacion no publica ninguna campeona con ficha").toBeGreaterThan(0);
  expect(campeon, "/clasificacion no publica ningún campeón con ficha").toBeDefined();

  for (const b of [...campeonas, campeon!]) {
    const esperada = etiquetaEsperada(b.categoria);
    const otra = esperada === "Campeona" ? "Campeón" : "Campeona";
    const donde = `${b.href} (${b.categoria})`;
    await page.goto(b.href!);
    // La placa de la presentación: una sola, y en su género. s22 (tanda 4):
    // era una insignia roja de shadcn (data-slot="badge"); ahora es la placa
    // DORADA del sistema (oro solo para campeones), data-testid="fighter-champion".
    const insignia = page.locator('main [data-testid="fighter-champion"]');
    await expect(insignia, `${donde}: insignias de campeón`).toHaveCount(1);
    await expect(insignia, `${donde}: la insignia`).toHaveText(esperada);
    await expect(insignia, `${donde}: la placa es la dorada`).toHaveClass(/(^|\s)plate--gold(\s|$)/);
    // «Trayectoria de ranking» (d-13b, .rk): su eje, su titular, su leyenda y
    // sus hitos dicen «Campeona»/«Campeón» en su género, y nunca el otro. Se lee
    // el texto de TODA la sección (las dos pestañas y los dos dibujos, el ancho
    // y el estrecho, aunque uno esté oculto): el género no puede depender de la
    // pestaña ni del ancho.
    const trayectoria = (await page.locator("main .rk").textContent()) ?? "";
    expect(trayectoria, `${donde}: la trayectoria no dice «${esperada}»`).toContain(esperada);
    expect(trayectoria, `${donde}: «${otra}» en la trayectoria`).not.toMatch(new RegExp(otra, "i"));
  }
});

// La frase «El #1 (y la campeona)…» sale en la ficha de CUALQUIER mujer con
// trayectoria, no solo en la de una campeona: la regla «es mujer» de la ficha
// (detail.latestWeightClass) no puede depender de que tenga el título. Se
// abre la ficha del #1 de cada división femenina (sin el libra por libra, que
// mezcla campeonas), leído de /clasificacion: sin nombres fijos. Si alguna fue
// campeona (Zhang Weili lo fue), sus puntos de entonces dicen «Campeona».
test("la ficha de una mujer que no es campeona dice «Campeona» en su trayectoria, y nunca «Campeón»", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "compara textos: no depende del ancho ni del tema");
  test.setTimeout(120_000);
  await page.goto("/clasificacion");
  await expect(page.locator('main [data-testid="ranking-card"]').first()).toBeVisible();
  const aspirantes = await page
    .locator('main [data-testid="ranking-card"][data-division^="womens_"]:not([data-division*="pound"])')
    .evaluateAll((tarjetas) =>
      tarjetas
        .map((t) => ({
          division: t.getAttribute("data-division") ?? "",
          // El #1 de la lista (el campeón va en su bloque, fuera de la lista).
          href: t.querySelector('ol > li a[href^="/fighters/"]')?.getAttribute("href") ?? null,
        }))
        .filter((a) => a.href),
    );
  expect(aspirantes.length, "/clasificacion no publica ninguna división femenina con aspirantes").toBeGreaterThan(0);
  testInfo.annotations.push({
    type: "fichas",
    description: aspirantes.map((a) => `${a.href} (${a.division})`).join(", "),
  });

  for (const a of aspirantes) {
    const donde = `${a.href} (#1 de ${a.division})`;
    await page.goto(a.href!);
    // d-13b: el eje de su división arranca en la fila de la campeona
    // («Campeona» en el ancho, «C» en el estrecho), la tenga o no.
    const trayectoria = (await page.locator("main .rk").textContent()) ?? "";
    expect(trayectoria, `${donde}: la trayectoria no dice «Campeona»`).toContain("Campeona");
    expect(trayectoria, `${donde}: «Campeón» en la trayectoria`).not.toMatch(/campeón/i);
  }
});

test("la etiqueta «Campeón» cumple el contraste AA, en /fighters y en la portada", async ({ page }) => {
  const tema = test.info().project.name.endsWith("-dark") ? "dark" : "light";
  const medidas: { donde: string; opaco: boolean; ratio: number; tamano: number }[] = [];

  await page.goto("/fighters");
  await esperarTarjetas(page);
  await esperarHidratacion(page);
  await expect(page.locator("html")).toHaveClass(new RegExp(`(^|\\s)${tema}(\\s|$)`));

  // axe, por si alguna etiqueta incumple de forma que él sí sabe decidir.
  const { violations } = await new AxeBuilder({ page })
    .include('[data-testid="roster-grid"]')
    .include('[data-testid="champions-grid"]')
    .withRules(["color-contrast"])
    .analyze();
  const deEtiquetas = violations.flatMap((v) =>
    v.nodes
      .filter((n) => n.html.includes("data-champion-badge"))
      .map((n) => `${v.id}: ${n.failureSummary ?? n.html}`),
  );
  expect(deEtiquetas, deEtiquetas.join("\n")).toEqual([]);

  // 🪤 Y lo que axe NO decide (la banda va sobre la foto de la jaula): la
  // etiqueta lleva un fondo propio y OPACO justo para que su contraste no
  // dependa de lo que haya detrás: se mide su texto contra ese fondo.
  for (const m of await medirEtiquetas(page, `${TARJETAS} [data-champion-badge]`)) {
    medidas.push({ donde: "/fighters", ...m });
  }

  // La portada: las dos pestañas (la oculta también tiene sus colores). Desde
  // d-3 (1-dic-2026) son filas con la placa dorada del sistema, no tarjetas.
  await page.goto("/");
  await esperarHidratacion(page);
  for (const m of await medirEtiquetas(page, "[data-p4p-row] [data-champion-badge]")) {
    medidas.push({ donde: "portada", ...m });
  }

  expect(medidas.filter((m) => m.donde === "/fighters").length, "/fighters sin etiquetas").toBeGreaterThan(0);
  expect(medidas.filter((m) => m.donde === "portada").length, "portada sin etiquetas").toBeGreaterThan(0);
  for (const [i, m] of medidas.entries()) {
    expect(m.opaco, `${m.donde} etiqueta ${i}: su fondo no es opaco, la medida no vale`).toBe(true);
    // Texto pequeño (11 px): AA pide 4,5.
    expect(m.tamano, `${m.donde} etiqueta ${i}: tamaño`).toBeLessThan(18.66);
    expect(m.ratio, `${m.donde} etiqueta ${i}: contraste ${m.ratio}:1 en ${tema}`).toBeGreaterThanOrEqual(4.5);
  }
});
