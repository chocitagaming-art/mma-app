import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-14 (3-dic-2026) · «La película del combate» of /fights/[id] with the design
// of the live mock-up (docs/experiments/2026-11-26-remodelacion/final/v2/
// directo.html, block .film): fight-film.tsx (server: scoreboard, legend,
// note) + fight-film-chart.tsx (client: the SVG drawn at the column's REAL
// width, like the mock-up's buildFilm). The unit tests prove the geometry and
// the markup; this proves what a reader gets in a real browser: the width,
// the real size of the letters, the colours of the theme, the keyboard label
// (d-5) and reduced motion.
//
// Fixed ids, as pelea.spec.ts and reparto-agarre.spec.ts:
//   · 14232 Sousa vs Miranda (finished, U-DEC, 3 rounds, with film AND grip).
//   · 3821 Dvalishvili vs O'Malley (finished, NO film: «la película del acta»).
// Both depend on the real database: if one stops having what it needs, the
// test says so in its message instead of failing on a missing locator.
//
// 🪤 Never read the green of this spec through a pipe (| tail, | tee).

const CON_PELICULA = 14232;
const SIN_PELICULA = 3821;

/** The measured canvas (after hydrating): ONE svg, class pfilm__svg--m. */
const lienzo = (page: Page) => page.locator("#pelicula figure.pfilm svg.pfilm__svg--m");

async function abrirFicha(page: Page, id: number) {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.goto(`/fights/${id}`);
  await expect(page.locator("#main-content")).toBeVisible();
  // Next streams the fight page: without walking it, the bands below are not
  // laid out and the locators do not find them (reparto-agarre.spec.ts).
  await page.evaluate(async () => {
    const paso = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += paso) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

/** Waits until the client has measured the column and drawn ONE canvas at its width. */
async function esperarLienzoMedido(page: Page): Promise<Locator> {
  const figura = page.locator("#pelicula figure.pfilm");
  await expect(figura, `/fights/${CON_PELICULA} ya no pinta la película (¿cambió la BD?)`).toHaveCount(1);
  const svg = lienzo(page);
  await expect(svg, "el cliente no llegó a medir la columna (sigue el lienzo del servidor)").toHaveCount(1);
  await svg.scrollIntoViewIfNeeded();
  await expect(svg).toBeVisible();
  // The server canvases are gone once it measures.
  await expect(page.locator("#pelicula svg.pfilm__svg:not(.pfilm__svg--m)")).toHaveCount(0);
  return svg;
}

/**
 * How far (px) the drawing is from its column: the larger of |svg box − column| and
 * |viewBox width − column|. The ResizeObserver redraws at most every 120 ms.
 *
 * 🪤 The svg box alone is NOT enough: the svg is `width:100%`, so its box follows
 * the column the moment the viewport changes, while the viewBox is still the old
 * width's until the client redraws. That is what made the 3-dic megatest read
 * 13,10 px at 390: the test went 360 → 390, the box already measured 358 and the
 * viewBox was still 328 (12 × 358 / 328 = 13,10). Only the viewBox says it redrew.
 */
function desajusteDeAncho(page: Page): Promise<number> {
  return page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>("#pelicula svg.pfilm__svg--m");
    const caja = svg?.closest<HTMLElement>(".pfilm__chart");
    if (!svg || !caja) return Number.POSITIVE_INFINITY;
    const columna = caja.clientWidth;
    const caja2 = Math.abs(svg.getBoundingClientRect().width - columna);
    // filmBox rounds the width and never draws below 280 (a column under 280 px stretches it)
    const dibujo = Math.abs(svg.viewBox.baseVal.width - Math.max(280, Math.round(columna)));
    return Math.max(caja2, dibujo);
  });
}

/** Real px of every <text> of the visible film svg: CSS font-size × the svg's screen scale. */
function letrasReales(page: Page, selector: string): Promise<{ min: number; max: number; n: number }> {
  return page.evaluate((sel) => {
    const svgs = Array.from(document.querySelectorAll<SVGSVGElement>(sel)).filter(
      (s) => s.getClientRects().length > 0,
    );
    const tamanos: number[] = [];
    for (const svg of svgs) {
      const escala = svg.getScreenCTM()?.a ?? 0;
      for (const t of Array.from(svg.querySelectorAll("text"))) {
        if (t.getClientRects().length === 0) continue;
        tamanos.push(parseFloat(getComputedStyle(t).fontSize) * escala);
      }
    }
    return {
      min: tamanos.length ? Math.min(...tamanos) : 0,
      max: tamanos.length ? Math.max(...tamanos) : 0,
      n: tamanos.length,
    };
  }, selector);
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith("escritorio"),
    "cada test pone sus anchos: basta el proyecto de escritorio, en claro y en oscuro",
  );
});

test(`e2e 1280: la película de ${CON_PELICULA} ocupa su columna, roja continua y azul discontinua 7 4, agarre en color`, async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  const svg = await esperarLienzoMedido(page);

  await expect.poll(() => desajusteDeAncho(page), { message: "el svg no mide lo que su columna (±1 px)" }).toBeLessThanOrEqual(1);

  // The colours, resolved by the browser in THIS theme: a probe line with
  // stroke var(--acc)/var(--blue) inside the same figure serialises the same
  // way as the film's lines (whatever the token's colour space).
  const colores = await svg.evaluate((el) => {
    const ns = "http://www.w3.org/2000/svg";
    const sonda = (v: string) => {
      const line = document.createElementNS(ns, "line");
      line.style.stroke = `var(${v})`;
      el.appendChild(line);
      const c = getComputedStyle(line).stroke;
      line.remove();
      return c;
    };
    const roja = el.querySelector<SVGPolylineElement>(".pfilm__line--r");
    const azul = el.querySelector<SVGPolylineElement>(".pfilm__line--b");
    const bandas = Array.from(el.querySelectorAll<SVGRectElement>(".pfilm__band")).map(
      (b) => getComputedStyle(b).fill,
    );
    return {
      acc: sonda("--acc"),
      blue: sonda("--blue"),
      roja: roja ? getComputedStyle(roja).stroke : null,
      rojaDash: roja ? getComputedStyle(roja).strokeDasharray : null,
      azul: azul ? getComputedStyle(azul).stroke : null,
      azulDashAttr: azul?.getAttribute("stroke-dasharray") ?? null,
      azulDash: azul ? getComputedStyle(azul).strokeDasharray : null,
      bandas,
    };
  });

  expect(colores.roja, "falta la línea roja").not.toBeNull();
  expect(colores.azul, "falta la línea azul").not.toBeNull();
  expect(colores.roja, "la roja no es --acc").toBe(colores.acc);
  expect(colores.azul, "la azul no es --blue").toBe(colores.blue);
  expect(colores.rojaDash, "la roja es continua").toMatch(/^(none|0(px)?)$/);
  expect(colores.azulDashAttr).toBe("7 4");
  expect(colores.azulDash, "la azul es discontinua 7 4").toMatch(/^7(px)?,?\s+4(px)?$/);
  expect(colores.bandas.length, `${CON_PELICULA} ya no tiene tramos de agarre en la película (¿cambió la BD?)`).toBeGreaterThan(0);
  for (const fill of colores.bandas) {
    // the trap of an SVG rect with no CSS fill: black
    expect(fill, "un tramo de agarre se pinta negro (sin su color)").not.toMatch(/^(rgb\(0, 0, 0\)|#000|black)$/);
    expect([colores.acc, colores.blue], "el agarre va del color de quien sujeta").toContain(fill);
  }

  // decision 1 of the owner: a red ● and a blue ◆ at the end, no face
  await expect(svg.locator(".pfilm__head--r circle:not(.pfilm__pulse)")).toHaveCount(1);
  await expect(svg.locator(".pfilm__head--b rect")).toHaveCount(1);
  await expect(svg.locator("image, foreignObject")).toHaveCount(0);
});

test("e2e letra: tras hidratar, el texto del svg mide entre 12 y 13 px reales de 360 a 1440", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  await esperarLienzoMedido(page);

  for (const ancho of [360, 390, 640, 900, 1280, 1440]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await expect
      .poll(() => desajusteDeAncho(page), { message: `a ${ancho} px el svg no se redibujó al ancho de su columna` })
      .toBeLessThanOrEqual(1);
    const letras = await letrasReales(page, "#pelicula svg.pfilm__svg--m");
    expect(letras.n, `a ${ancho} px no hay ningún texto visible en la película`).toBeGreaterThan(0);
    expect(letras.min, `a ${ancho} px hay texto de ${letras.min.toFixed(2)} px`).toBeGreaterThanOrEqual(11.95);
    expect(letras.max, `a ${ancho} px hay texto de ${letras.max.toFixed(2)} px`).toBeLessThanOrEqual(13.05);
  }
});

// The meta of d-14: before hydrating, the server canvas the CSS shows reads
// 12-15 real px. Simulated by never loading React's chunks: the HTML (and its
// inline streaming scripts) arrives, nothing hydrates. Only the SCRIPTS are
// cut: with Turbopack the stylesheets are served from /_next/static/chunks/
// too, and a real first paint has its CSS.
test("e2e letra antes de hidratar: el lienzo de servidor que enseña el CSS, entre 12 y 15 px", async ({ page }) => {
  await page.route("**/_next/static/chunks/**", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
  for (const ancho of [360, 390, 640, 900, 1280, 1440]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.goto(`/fights/${CON_PELICULA}`);
    // The CSS did load: the widest server canvas is hidden below its breakpoint
    // (and the narrowest above it), whatever the width.
    const oculto = ancho >= 1143 ? "pfilm__svg--w288" : "pfilm__svg--w1096";
    await expect
      .poll(
        () =>
          page.evaluate(
            (cls) => {
              const el = document.querySelector(`#pelicula svg.${cls}`);
              return el ? getComputedStyle(el).display : "missing";
            },
            oculto,
          ),
        { message: `a ${ancho} px no cargó el CSS (.${oculto} no está oculto)` },
      )
      .toBe("none");
    const visibles = page.locator("#pelicula svg.pfilm__svg:visible");
    await expect(visibles, `a ${ancho} px el CSS no enseña UN lienzo de servidor`).toHaveCount(1);
    await expect(page.locator("#pelicula svg.pfilm__svg--m"), "sin JS no puede haber lienzo medido").toHaveCount(0);
    const letras = await letrasReales(page, "#pelicula svg.pfilm__svg");
    expect(letras.n, `a ${ancho} px no hay texto visible`).toBeGreaterThan(0);
    expect(letras.min, `a ${ancho} px hay texto de ${letras.min.toFixed(2)} px antes de hidratar`).toBeGreaterThanOrEqual(11.95);
    expect(letras.max, `a ${ancho} px hay texto de ${letras.max.toFixed(2)} px antes de hidratar`).toBeLessThanOrEqual(15.05);
  }
});

test("e2e arriba: las placas R1…Rn quedan por encima del área del gráfico", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  const svg = await esperarLienzoMedido(page);

  const medida = await svg.evaluate((el) => {
    const placas = Array.from(el.querySelectorAll(".pfilm__rsep rect")).map((r) => r.getBoundingClientRect());
    const rayas = Array.from(el.querySelectorAll(".pfilm__grid line")).map((l) => l.getBoundingClientRect());
    const textos = Array.from(el.querySelectorAll(".pfilm__rl")).map((t) => (t.textContent ?? "").trim());
    return {
      textos,
      fondoPlacas: Math.max(...placas.map((r) => r.bottom)),
      techoGrafico: Math.min(...rayas.map((r) => r.top)),
      rayas: rayas.length,
    };
  });
  // 14232 went the distance: three rounds fought, three plates (decision 3).
  expect(medida.textos, `${CON_PELICULA}: las placas de los asaltos disputados`).toEqual(["R1", "R2", "R3"]);
  expect(medida.rayas, "tres rayas: 0, la mitad y el máximo").toBe(3);
  expect(
    medida.fondoPlacas,
    `las placas acaban en y=${medida.fondoPlacas.toFixed(1)} y el gráfico empieza en y=${medida.techoGrafico.toFixed(1)}`,
  ).toBeLessThanOrEqual(medida.techoGrafico + 0.5);
});

test("e2e 375: dos caras en el marcador, apellidos enteros y sin desbordar la página", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await abrirFicha(page, CON_PELICULA);
  await esperarLienzoMedido(page);

  const marcador = page.locator("#pelicula .pfilm__now");
  await marcador.scrollIntoViewIfNeeded();
  await expect(marcador.locator(".pfilm__av")).toHaveCount(2);
  for (const cara of await marcador.locator(".pfilm__av").all()) await expect(cara).toBeVisible();

  const nombres = await marcador.locator(".pfilm__nm").evaluateAll((els) =>
    els.map((el) => ({
      texto: (el.textContent ?? "").trim(),
      scroll: el.scrollWidth,
      client: el.clientWidth,
      elipsis: getComputedStyle(el).textOverflow,
    })),
  );
  expect(nombres).toHaveLength(2);
  for (const n of nombres) {
    expect(n.texto, "un apellido vacío en el marcador").not.toBe("");
    expect(n.texto).not.toContain("…");
    expect(n.scroll, `«${n.texto}» no cabe: ${n.scroll} > ${n.client}`).toBeLessThanOrEqual(n.client);
    expect(n.elipsis, `«${n.texto}» lleva puntos suspensivos`).not.toBe("ellipsis");
  }

  await expectNoHorizontalOverflow(page, `/fights/${CON_PELICULA} a 375 px`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

// d-15's layout on the fight page (4-dic): the surname across its whole half, face + mark + figure under it,
// the clock between the figures. With d-5's face beside a name-over-figure stack «HOLLOWAY» split at 320 px.
// The surnames are swapped in the DOM (only the text node), as directo-pelicula-movil.spec.ts does.
const APELLIDOS_LARGOS = [
  ["Holloway", "Magomedsharipov"],
  ["Daniyalbekov", "Gnizditskiy"],
  ["Hernández-Rodríguez", "Nurmagomedov"],
] as const;
const DOS_LINEAS_VALE = new Set(["Hernández-Rodríguez"]);

test("e2e móvil 320-600: marcador de d-15, apellidos enteros en una línea y el reloj sin pisar nada", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  await esperarLienzoMedido(page);
  await page.locator("#pelicula .pfilm__now").scrollIntoViewIfNeeded();

  for (const ancho of [320, 360, 390, 430, 600]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const pareja of APELLIDOS_LARGOS) {
      const m = await page.evaluate((pareja) => {
        const now = document.querySelector<HTMLElement>("#pelicula .pfilm__now")!;
        const nms = [...now.querySelectorAll<HTMLElement>(".pfilm__nm")];
        const antes = nms.map((el) => (el.firstChild as Text).data);
        nms.forEach((el, i) => ((el.firstChild as Text).data = pareja[i]));
        const caja = (el: Element) => el.getBoundingClientRect();
        const pisan = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const texto = (el: Element) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect();
        };
        const reloj = caja(now.querySelector(".pfilm__clk b")!);
        // The figure's box stretches across its grid cell (up to the clock at ≤ 640 px): what must
        // stay clear of the clock is its TEXT, measured like the surnames.
        const resto = [
          ...[...now.querySelectorAll(".pfilm__av, .pfilm__mk")].map(caja),
          ...[...now.querySelectorAll(".pfilm__num")].map(texto),
        ];
        const nowBox = caja(now);
        const out = {
          nombres: nms.map((el) => {
            const cs = getComputedStyle(el);
            const letra = parseFloat(cs.fontSize);
            const linea = parseFloat(cs.lineHeight) || letra * 1.2;
            const t = texto(el);
            return {
              texto: el.textContent ?? "",
              lineas: Math.round((caja(el).height / linea) * 100) / 100,
              entero: el.scrollWidth <= el.clientWidth + 0.5,
              dentro: t.left >= nowBox.left - 0.5 && t.right <= nowBox.right + 0.5,
              letra,
            };
          }),
          nombresAparte: !pisan(texto(nms[0]), texto(nms[1])),
          relojLibre: [...nms.map(texto), ...resto].every((b) => !pisan(reloj, b)),
          caras: [...now.querySelectorAll<HTMLElement>(".pfilm__av")].map((el) => getComputedStyle(el).display),
          desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
        nms.forEach((el, i) => ((el.firstChild as Text).data = antes[i]));
        return out;
      }, pareja);
      const que = `${ancho} px, «${pareja[0]}» contra «${pareja[1]}»`;
      expect(m.nombres, `${que}: el marcador no tiene los dos apellidos`).toHaveLength(2);
      expect(m.caras, `${que}: falta una cara`).toEqual(["block", "block"]);
      expect(m.desborde, `${que}: la página desborda de lado`).toBeLessThanOrEqual(1);
      expect(m.nombresAparte, `${que}: los dos apellidos se pisan`).toBe(true);
      expect(m.relojLibre, `${que}: el reloj pisa un apellido, una cifra o una cara`).toBe(true);
      for (const n of m.nombres) {
        const quien = `${que}, «${n.texto}»`;
        expect(n.entero, `${quien}: sale cortado`).toBe(true);
        expect(n.dentro, `${quien}: se sale del marcador`).toBe(true);
        expect(n.letra, `${quien}: letra de ${n.letra} px`).toBeGreaterThanOrEqual(12);
        const max = DOS_LINEAS_VALE.has(n.texto) ? 2.2 : 1.2;
        expect(n.lineas, `${quien}: ocupa ${n.lineas} líneas`).toBeLessThanOrEqual(max);
      }
    }
  }
});

test("e2e d-5: Tab abre la etiqueta y la lee el lector; Inicio y flecha derecha la mueven; Escape la cierra", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  await esperarLienzoMedido(page);

  const isla = page.locator("#pelicula .pfilm__chart .film__plot");
  await expect(isla).toHaveAttribute("tabindex", "0");
  const etiqueta = isla.locator(".film__tip");
  const voz = isla.locator('[aria-live="polite"]');

  // The real keyboard path: Tab from the top until the film's group has the focus.
  let llego = false;
  for (let i = 0; i < 120 && !llego; i += 1) {
    await page.keyboard.press("Tab");
    llego = await isla.evaluate((el) => document.activeElement === el);
  }
  expect(llego, "con Tab no se llega a la película").toBe(true);

  // A keyboard focus opens it at the final result.
  await expect(etiqueta).toHaveClass(/\bon\b/);
  await expect(etiqueta).not.toHaveText("");
  await expect(voz).not.toHaveText("");

  await page.keyboard.press("Home");
  await expect(etiqueta).toHaveClass(/\bon\b/);
  const alPrincipio = (await etiqueta.textContent()) ?? "";
  await page.keyboard.press("ArrowRight");
  await expect(etiqueta, "la flecha derecha no movió la etiqueta").not.toHaveText(alPrincipio);
  await expect(voz).not.toHaveText("");
  // House words (decision 5): never «control» on screen nor in what is read aloud.
  expect(((await etiqueta.textContent()) ?? "").toLowerCase()).not.toContain("control");
  expect(((await voz.textContent()) ?? "").toLowerCase()).not.toContain("control");

  await page.keyboard.press("Escape");
  await expect(etiqueta).not.toHaveClass(/\bon\b/);
});

// Codex (3-dic): the hour of each mark lived only in a <title> inside role="img", which nobody reads.
// Now each stop says its marks: the label shows them (.pfilm__ev) and the live region reads them. The
// voice must CHANGE on every key (checking it is «not empty» passed with the first announcement kept).
test("e2e d-5: con el teclado se oyen las marcas de cada muestra y la voz cambia en cada tecla", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  await esperarLienzoMedido(page);

  const isla = page.locator("#pelicula .pfilm__chart .film__plot");
  const voz = isla.locator('[aria-live="polite"]');
  const eventos = isla.locator(".film__tip .pfilm__ev");
  await isla.focus();
  // the last stop's announcement: the walk below ends there
  await page.keyboard.press("End");
  await expect(voz).not.toHaveText("");
  const final = (await voz.textContent()) ?? "";
  await page.keyboard.press("Home");
  await expect(voz, "Inicio no cambió la voz").not.toHaveText(final);
  let antes = (await voz.textContent()) ?? "";
  let conMarcas = /Derribo de|Intento de sumisión|Caída \(KD\)/.test(antes) ? 1 : 0;
  for (let i = 0; i < 300 && antes !== final; i += 1) {
    await page.keyboard.press("ArrowRight");
    await expect(voz, `la voz no cambió en la tecla ${i + 1}`).not.toHaveText(antes);
    const ahora = (await voz.textContent()) ?? "";
    if (/Derribo de|Intento de sumisión|Caída \(KD\)/.test(ahora)) {
      conMarcas += 1;
      // the label says the same marks on its third line
      await expect(eventos).toHaveCount(1);
      const linea = ((await eventos.textContent()) ?? "").split(" · ")[0];
      expect(ahora, "la etiqueta y la voz no dicen la misma marca").toContain(linea);
    }
    expect(ahora.toLowerCase()).not.toContain("control");
    antes = ahora;
  }
  expect(antes, "con la flecha derecha no se llegó a la última parada").toBe(final);
  expect(conMarcas, `${CON_PELICULA} tiene marcas: alguna tecla debía anunciarlas`).toBeGreaterThan(0);
});

test("e2e d-5: la película se dibuja al entrar en pantalla; con movimiento reducido, ninguna animación", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // `soloLineas`: count only the 1.1 s draw of `.pfilm__lines`, not the 300 ms
  // CSS pulse of the heads, which starts only once the island sets [data-drawn] at the end of the draw
  // and would make the control green even if the lines never drew.
  const animacionesDeLaPelicula = (soloLineas = false) =>
    page.evaluate(
      (soloLineas) =>
        document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          if (!(target instanceof Element) || target.closest("#pelicula") == null) return false;
          return soloLineas ? target.matches(".pfilm__lines") : true;
        }).length,
      soloLineas,
    );

  // Control: without the preference the LINES do draw in when the film enters
  // the screen, so «none» below is the media query and not a film that never
  // moves. This also proves drawTarget finds the measured canvas's group when
  // the IntersectionObserver fires (the canvas changes when it measures).
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.goto(`/fights/${CON_PELICULA}`);
  const chart = page.locator("#pelicula .pfilm__chart");
  await expect(lienzo(page), "el cliente no llegó a medir la columna").toHaveCount(1);
  await chart.scrollIntoViewIfNeeded();
  await expect
    .poll(() => animacionesDeLaPelicula(true), {
      message: "sin movimiento reducido las líneas de la película no se dibujaron al entrar",
    })
    .toBeGreaterThan(0);
  // once, and finite: it ends (the e2e that wait on document.getAnimations() rely on it)
  await expect.poll(() => animacionesDeLaPelicula(true), { timeout: 5_000 }).toBe(0);
  await expect(page.locator("#pelicula [data-drawing]")).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/fights/${CON_PELICULA}`);
  await expect(lienzo(page)).toHaveCount(1);
  await chart.scrollIntoViewIfNeeded();
  // give the IntersectionObserver and the pulse their chance to (wrongly) start
  await page.waitForTimeout(600);
  expect(await animacionesDeLaPelicula(), "con movimiento reducido algo de la película se mueve").toBe(0);
  await expect(page.locator("#pelicula [data-drawing]")).toHaveCount(0);

  // Codex (3-dic): the preference switched on AFTER mounting, while the film is still below the fold.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`/fights/${CON_PELICULA}`);
  await expect(lienzo(page)).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  const abajo = await chart.evaluate((el) => el.getBoundingClientRect().top > window.innerHeight);
  expect(abajo, "a 1280×800 la película ya está a la vista al cargar: esta fase no mediría nada").toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await chart.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  expect(await animacionesDeLaPelicula(), "con movimiento reducido activado tarde, la película se dibujó igual").toBe(0);
  await expect(page.locator("#pelicula [data-drawing]")).toHaveCount(0);
  await expect(page.locator("#pelicula [data-drawn]")).toHaveCount(0);
});

// [pc-pelicula] 8-dic-2026: without samples, «La pelea» is «la película del acta» (acta-film.tsx).
test(`e2e sin película: ${SIN_PELICULA} no pinta figure.pfilm y sí la película del acta`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, SIN_PELICULA);
  await expect(page.getByTestId("acta-film"), `${SIN_PELICULA} ya no tiene película del acta (¿cambió la BD?)`).toBeVisible();
  await expect(page.locator("figure.pfilm")).toHaveCount(0);
  await expect(page.locator("#pelicula svg.pfilm__svg")).toHaveCount(0);
});

// [b-acta] 7-dic-2026: with the official record per round the bars are the
// record's, the very figures of «Asalto a asalto» under the film (owner's
// pick). 21254 Andrusca vs Osmanli (1105): ESPN said R1 14/24 · 17/72; the
// record says 14 · 14, 13 · 17, 7 · 10, and its bars add up to the big figure
// (34 | 41). At 390 «· acta oficial» wraps whole, never «acta / oficial».
const CON_ACTA = 21254;

for (const width of [1440, 390]) {
  test(`e2e b-acta ${width}: ${CON_ACTA}, las barras por asalto son las del acta`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await abrirFicha(page, CON_ACTA);
    const rb = page.locator("#pelicula .pfilm__rb");
    await expect(rb, `${CON_ACTA} ya no tiene barras por asalto (¿cambió la BD?)`).toBeVisible();
    await expect(rb.locator(".pfilm__rbh")).toContainText("acta oficial");
    const cifras = await rb.locator(".pfilm__rbr b").allInnerTexts();
    expect(cifras, "R1 rojo, R1 azul, R2 rojo…").toEqual(["14", "14", "13", "17", "7", "10"]);
    await expect(rb.locator("small")).toHaveCount(0);
    // the same figures as «Asalto a asalto», and the sum is the big figure
    await expect(page.locator("#pelicula .pfilm__num")).toHaveText(["34", "41"]);
    // …not ESPN's line round by round (blue climbs 17 in R1 over a bar of 14), but the sums agree: no note
    // ([e-nota-acta] Ronda 3: only when the sum is off)
    await expect(page.locator("#pelicula .pfilm__nota")).not.toContainText("Las barras por asalto son del acta oficial");
    const sufijo = rb.locator(".pfilm__rbh span");
    const caja = await sufijo.boundingBox();
    expect(caja, "«· acta oficial» se ve").not.toBeNull();
    // one line of text: its height is the line's, never two
    const alto = await sufijo.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || el.getBoundingClientRect().height);
    expect(caja!.height).toBeLessThanOrEqual(alto * 1.5);
  });
}
