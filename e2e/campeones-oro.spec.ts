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
//   · La ficha de cada campeona dice «Campeona» en su insignia roja de la
//     cabecera, «El #1 (y la campeona) aparecen arriba.» y «Campeona» en los
//     puntos de su trayectoria; la de un campeón sigue diciendo «Campeón».
//   · La de una mujer que NO es campeona también dice «(y la campeona)», y
//     ningún punto suyo dice «Campeón».
//
// 🪤 SIN NOMBRES FIJOS: el ranking cambia cada semana. Los campeones se leen de
// /clasificacion, que es quien los publica (sus bloques dorados), y se cruzan
// por el /fighters/<id> del enlace.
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
  // las animaciones CSS de dentro de la rejilla, sea cual sea su nombre).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const rejilla = document.querySelector('[data-testid="roster-grid"]');
        return document.getAnimations().every((a) => {
          const objetivo = (a.effect as KeyframeEffect | null)?.target;
          return !objetivo || !rejilla?.contains(objetivo) || a.playState === "finished";
        });
      }),
    )
    .toBe(true);
}

type Medida = {
  href: string;
  marcador: string | null;
  etiqueta: string | null;
  categoria: string;
  /** La placa, respecto de la base del marco (la línea de la foto) y del apodo. */
  etiquetaPos: { sobreLaLinea: boolean; dentro: boolean; libreDelTexto: boolean } | null;
  describe: string;
  /** Los colores (RGB) que pinta la sombra del marco: el filete dorado va ahí. */
  marco: number[][];
  zonaAlto: number;
  alto: number;
  arriba: number;
};

/**
 * Cada tarjeta, con los colores de la sombra de su marco pasados a RGB por un
 * <canvas>: así el token del oro (--gold-ink, que cambia con el tema) se
 * compara con lo que pinta el navegador, sea cual sea la forma en que lo serialice.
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
    const colores = (sombra: string) => (sombra.match(/(rgba?|oklch|oklab|color)\([^)]*\)/g) ?? []).map(aRgb);
    const rejilla = document.querySelector<HTMLElement>('[data-testid="roster-grid"]')!;
    const sonda = document.createElement("span");
    sonda.style.color = "var(--gold-ink, rgb(1, 2, 3))";
    rejilla.appendChild(sonda);
    const oro = aRgb(getComputedStyle(sonda).color);
    sonda.remove();
    const tarjetas = [...document.querySelectorAll<HTMLElement>(selector)].map((a) => {
      const etiqueta = a.querySelector<HTMLElement>("[data-champion-badge]");
      const zona = a.querySelector<HTMLElement>('[data-testid="roster-card-photo"]');
      const marco = a.querySelector<HTMLElement>(".fc__frame");
      const t = a.getBoundingClientRect();
      const e = etiqueta?.getBoundingClientRect();
      const m = marco?.getBoundingClientRect();
      const apodo = a.querySelector<HTMLElement>(".fc__nick")?.getBoundingClientRect();
      return {
        href: a.getAttribute("href") ?? "",
        marcador: a.getAttribute("data-champion"),
        etiqueta: etiqueta && etiqueta.offsetWidth > 0 ? (etiqueta.textContent ?? "").trim() : null,
        categoria: (a.querySelector(".fc__div")?.textContent ?? "").trim(),
        etiquetaPos:
          e && m && apodo
            ? {
                // Montada en la base del marco: empieza por encima y acaba por debajo.
                sobreLaLinea: e.top < m.bottom - 2 && e.bottom > m.bottom,
                dentro: e.left >= t.left && e.right <= t.right,
                libreDelTexto: e.bottom <= apodo.top + 0.5,
              }
            : null,
        describe: (a.getAttribute("aria-describedby") ?? "")
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" "),
        marco: marco ? colores(getComputedStyle(marco).boxShadow) : [],
        zonaAlto: zona?.getBoundingClientRect().height ?? 0,
        alto: t.height,
        arriba: Math.round(t.top),
      };
    });
    return { tarjetas, oro };
  }, [TARJETAS, CENTINELA] as const);
}

const igual = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 2);
const conOro = (colores: number[][], oro: number[]) => colores.some((c) => igual(c, oro));

// s22 (28-nov, final/luchadores.html): the gold is a 2 px gilt line on the base of
// the photo frame and a gold «Campeón» plate mounted on that line. Before, the
// whole card border was gold, with a halo, and the badge was centred.
test("/fighters: los campeones actuales llevan el oro y la etiqueta, y nadie más", async ({ page }) => {
  const campeones = await campeonesPublicados(page);
  expect(campeones.size, "/clasificacion no publica campeones").toBeGreaterThan(0);

  let vistosCampeones = 0;
  let vistasCampeonas = 0;
  let vistosOtros = 0;
  // La primera página (por relevancia: los campeones primero) y la de más
  // victorias (veteranos): entre las dos salen campeones y no campeones.
  for (const ruta of ["/fighters", "/fighters?sort=wins"]) {
    await page.goto(ruta);
    await esperarTarjetas(page);
    await expectNoHorizontalOverflow(page, ruta);
    const { tarjetas, oro } = await medirTarjetas(page);
    expect(tarjetas, `${ruta}: tarjetas`).toHaveLength(24);
    expect(oro, "el token --gold-ink no existe").not.toEqual([1, 2, 3]);

    for (const t of tarjetas) {
      const donde = `${ruta} ${t.href}`;
      if (campeones.has(t.href)) {
        vistosCampeones += 1;
        const esperada = etiquetaEsperada(t.categoria);
        if (esperada === "Campeona") vistasCampeonas += 1;
        expect(t.marcador, `${donde}: campeón sin marcador`).toBe("true");
        expect(t.etiqueta, `${donde} (${t.categoria}): la etiqueta visible`).toBe(esperada);
        expect(t.etiquetaPos, `${donde}: sin etiqueta, marco o apodo que medir`).not.toBeNull();
        const pos = t.etiquetaPos!;
        expect(pos.sobreLaLinea, `${donde}: la etiqueta no va montada en la base del marco`).toBe(true);
        expect(pos.dentro, `${donde}: la etiqueta se sale de la tarjeta`).toBe(true);
        expect(pos.libreDelTexto, `${donde}: la etiqueta pisa el apodo`).toBe(true);
        expect(t.describe, `${donde}: el lector no oye «${esperada}»`).toMatch(new RegExp(`^${esperada}\\b`));
        expect(conOro(t.marco, oro), `${donde}: el marco no lleva el filete dorado (${JSON.stringify(t.marco)})`).toBe(true);
      } else {
        vistosOtros += 1;
        expect(t.marcador, `${donde}: no es campeón y lleva marcador`).toBeNull();
        expect(t.etiqueta, `${donde}: no es campeón y lleva la etiqueta`).toBeNull();
        expect(t.describe, `${donde}: no es campeón y el lector oye «Campeón»`).not.toMatch(/Campe(ón|ona)/);
        expect(conOro(t.marco, oro), `${donde}: no es campeón y su marco lleva oro`).toBe(false);
      }
    }

    // La rejilla no se mueve: todas las zonas de foto miden lo mismo y, en
    // cada fila, todas las tarjetas tienen el mismo alto.
    const zonas = new Set(tarjetas.map((t) => Math.round(t.zonaAlto)));
    expect([...zonas], `${ruta}: zonas de foto de altos distintos`).toHaveLength(1);
    const filas = new Map<number, number[]>();
    for (const t of tarjetas) filas.set(t.arriba, [...(filas.get(t.arriba) ?? []), t.alto]);
    for (const [arriba, altos] of filas) {
      expect(Math.max(...altos) - Math.min(...altos), `${ruta}, fila en y=${arriba}: altos ${altos}`).toBeLessThanOrEqual(1);
    }
  }
  expect(vistosCampeones, "ningún campeón en las páginas mirada").toBeGreaterThan(0);
  expect(vistasCampeonas, "ninguna campeona: «Campeona» no se ha probado").toBeGreaterThan(0);
  expect(vistosOtros, "ningún no campeón en las páginas miradas").toBeGreaterThan(0);
});

test("/fighters: al pasar el ratón y con el teclado, el campeón sigue en oro y su marco se enciende", async ({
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
      const marco = a.querySelector<HTMLElement>(".fc__frame")!;
      const sombra = getComputedStyle(marco).boxShadow;
      const sonda = document.createElement("span");
      sonda.style.color = "var(--gold-ink)";
      a.appendChild(sonda);
      const oro = aRgb(getComputedStyle(sonda).color);
      // The reds of the system, from its tokens (no literal: if a token changes
      // value the test keeps guarding against it). The sentinel catches a
      // missing token.
      const rojos = ["--acc", "--tally-fill", "--tally-hot"].map((token) => {
        sonda.style.color = `var(${token}, rgb(1, 2, 3))`;
        return aRgb(getComputedStyle(sonda).color);
      });
      sonda.remove();
      return {
        sombra,
        colores: (sombra.match(/(rgba?|oklch|oklab|color)\([^)]*\)/g) ?? []).map(aRgb),
        oro,
        rojos,
      };
    }, CENTINELA);

  const reposo = await estado();
  expect(reposo.colores, "en reposo el marco lleva el oro").toContain(reposo.oro);

  await campeon.hover();
  await expect.poll(async () => (await estado()).sombra, { message: "el marco no se enciende" }).not.toBe(reposo.sombra);
  const encima = await estado();
  expect(encima.colores, "al pasar el ratón el marco deja el oro").toContain(encima.oro);
  expect(encima.rojos, "falta un token del rojo (--acc, --tally-fill, --tally-hot)").not.toContain("1,2,3");
  for (const rojo of encima.rojos) {
    expect(encima.colores, "al pasar el ratón el marco se pone rojo").not.toContain(rojo);
  }

  // Con el TECLADO (Shift antes del foco enciende :focus-visible también en WebKit).
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await estado()).sombra).toBe(reposo.sombra);
  await page.keyboard.press("Shift");
  await campeon.focus();
  await expect.poll(async () => (await estado()).sombra, { message: "el foco no enciende el marco" }).not.toBe(reposo.sombra);
  expect((await estado()).colores, "con el foco el marco deja el oro").toContain(reposo.oro);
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
    // La frase de «Trayectoria de ranking».
    const articulo = esperada === "Campeona" ? "la campeona" : "el campeón";
    await expect(page.locator("main"), `${donde}: la frase de la trayectoria`).toContainText(
      `El #1 (y ${articulo}) aparecen arriba.`,
    );
    // Los puntos de la trayectoria (el <title> de cada uno): alguno de campeón,
    // y ninguno del otro género.
    const puntos = await page
      .locator("main svg circle > title")
      .evaluateAll((ts) => ts.map((t) => t.textContent ?? ""));
    expect(
      puntos.filter((p) => p.includes(` — ${esperada} (`)).length,
      `${donde}: ningún punto «${esperada}» en la trayectoria (${puntos.length} puntos)`,
    ).toBeGreaterThan(0);
    expect(
      puntos.filter((p) => p.includes(` — ${otra} (`)),
      `${donde}: puntos «${otra}» en la trayectoria`,
    ).toEqual([]);
  }
});

// La frase «El #1 (y la campeona)…» sale en la ficha de CUALQUIER mujer con
// trayectoria, no solo en la de una campeona: la regla «es mujer» de la ficha
// (detail.latestWeightClass) no puede depender de que tenga el título. Se
// abre la ficha del #1 de cada división femenina (sin el libra por libra, que
// mezcla campeonas), leído de /clasificacion: sin nombres fijos. Si alguna fue
// campeona (Zhang Weili lo fue), sus puntos de entonces dicen «Campeona».
test("la ficha de una mujer que no es campeona dice «la campeona» en su trayectoria, y nunca «Campeón»", async ({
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
    await expect(page.locator("main"), `${donde}: la frase de la trayectoria`).toContainText(
      "El #1 (y la campeona) aparecen arriba.",
    );
    const puntos = await page
      .locator("main svg circle > title")
      .evaluateAll((ts) => ts.map((t) => t.textContent ?? ""));
    expect(puntos.length, `${donde}: la trayectoria sin puntos`).toBeGreaterThan(0);
    expect(
      puntos.filter((p) => p.includes(" — Campeón (")),
      `${donde}: puntos «Campeón» en la trayectoria`,
    ).toEqual([]);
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
    .withRules(["color-contrast"])
    .analyze();
  const deEtiquetas = violations.flatMap((v) =>
    v.nodes
      .filter((n) => n.html.includes("data-champion-badge"))
      .map((n) => `${v.id}: ${n.failureSummary ?? n.html}`),
  );
  expect(deEtiquetas, deEtiquetas.join("\n")).toEqual([]);

  // 🪤 Y lo que axe NO decide: deja la etiqueta en `incomplete` («the
  // background could not be determined due to a pseudo element») por el
  // ::after de la tarjeta, la barra que se enciende abajo. La etiqueta lleva
  // un fondo propio y OPACO justo para que su contraste no dependa de lo que
  // haya detrás: se mide su texto contra ese fondo.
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
