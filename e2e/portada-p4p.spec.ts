import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── «Libra por libra» de la portada (d-3, final/v2/portada.html §7) ───────
//
// Banda de jaula en el aire con su rótulo, un titular escrito desde el dato por
// pestaña, las pestañas Masculino / Femenino y seis FILAS por pestaña: número,
// cara recortada de pie sobre la línea de la fila, nombre, apodo, placa (oro
// para el campeón) y récord con su total de peleas. Hasta el 1-dic-2026 eran
// tarjetas (FighterCard).
//
// Aquí se prueba lo que solo se ve con la página servida: roles ARIA, clic,
// teclado (flechas, Inicio/Fin y el Tab), que el total cuadre con el récord de
// su fila, el tamaño y la nitidez de las caras, el oro de los campeones que
// publica /clasificacion, que ningún nombre parta una palabra y que nada
// desborde, a 1280, 768 y 390 (los seis proyectos) y a 320-375 (uno).
//
// 🪤 SIN NOMBRES FIJOS: la base es la de producción y el ranking cambia cada
// semana. Todo por estructura y por coherencia interna.
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

/** La portada con el bloque a la vista: pestañas, paneles y titular. */
async function abrirLibraPorLibra(page: Page) {
  await page.goto("/");
  const seccion = page.locator('section[aria-labelledby="p4p-t"]');
  await seccion.scrollIntoViewIfNeeded();
  const lista = seccion.getByRole("tablist", { name: "Libra por libra" });
  const masculino = lista.getByRole("tab", { name: "Masculino", exact: true });
  const femenino = lista.getByRole("tab", { name: "Femenino", exact: true });
  const panelM = page.locator(`#${await masculino.getAttribute("aria-controls")}`);
  const panelF = page.locator(`#${await femenino.getAttribute("aria-controls")}`);
  const titular = seccion.locator("[data-titular-p4p]");
  const verFemenino = async () => {
    // El clic antes de hidratar se pierde: se espera y se reintenta.
    await esperarHidratacion(page);
    await expect(async () => {
      await femenino.click();
      await expect(femenino).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
    }).toPass();
    await expect(panelF).toBeVisible();
  };
  return { seccion, lista, masculino, femenino, panelM, panelF, titular, verFemenino };
}

/** Los `/fighters/<id>` distintos de un panel. */
async function fichasDelPanel(panel: Locator): Promise<string[]> {
  const hrefs = await panel
    .locator('a[href^="/fighters/"]')
    .evaluateAll((enlaces) => enlaces.map((a) => a.getAttribute("href") ?? ""));
  return [...new Set(hrefs)];
}

/** El total de cada fila contra el récord de SU fila (fight-count.ts). */
async function comprobarTotales(panel: Locator, nombre: string): Promise<void> {
  const filas = await panel.locator("[data-p4p-row]").evaluateAll((lis) =>
    lis.map((li) => ({
      record: (li.querySelector(".p4r__rec .num")?.textContent ?? "").trim(),
      total: li.querySelector("[data-fight-count]")?.textContent?.trim() ?? null,
      comparar: li.querySelector('a[href^="/enfrentamiento?red="]')?.getAttribute("href") ?? null,
      ficha: li.querySelector('a[href^="/fighters/"]')?.getAttribute("href") ?? null,
    })),
  );
  expect(filas, `${nombre}: filas`).toHaveLength(6);
  for (const [i, fila] of filas.entries()) {
    const donde = `${nombre} #${i + 1}`;
    expect(fila.ficha, `${donde}: enlace a la ficha`).toMatch(/^\/fighters\/\d+$/);
    expect(fila.comparar, `${donde}: «Comparar»`).toBe(`/enfrentamiento?red=${fila.ficha!.split("/").pop()}`);
    const partes = /^(\d+)-(\d+)-(\d+)$/.exec(fila.record);
    const suma = partes ? Number(partes[1]) + Number(partes[2]) + Number(partes[3]) : 0;
    if (fila.total === null) {
      expect(suma, `${donde}: sin total junto al récord ${fila.record}`).toBe(0);
      continue;
    }
    const total = /^(\d+) peleas?$/.exec(fila.total);
    if (partes && total) {
      expect(Number(total[1]), `${donde}: «${fila.total}» junto a ${fila.record}`).toBe(suma);
    } else {
      expect(fila.total, `${donde}: total «${fila.total}» con récord «${fila.record}»`).toMatch(/^\d+ en UFC$/);
    }
  }
}

test("pestañas: roles, clic, teclado y el titular de cada una", async ({ page }) => {
  const { seccion, lista, masculino, femenino, panelM, panelF, titular, verFemenino } =
    await abrirLibraPorLibra(page);

  // La banda y su rótulo.
  await expect(seccion).toHaveClass(/\bjaula\b/);
  await expect(seccion).toHaveClass(/\bair\b/);
  await expect(seccion.getByRole("heading", { level: 2, name: "Libra por libra" })).toBeVisible();

  await expect(lista.getByRole("tab")).toHaveCount(2);
  await expect(masculino).toHaveAttribute("aria-selected", "true");
  await expect(femenino).toHaveAttribute("aria-selected", "false");
  await expect(panelM).toHaveAttribute("role", "tabpanel");
  await expect(panelF).toHaveAttribute("role", "tabpanel");
  await expect(panelM).toBeVisible();
  await expect(panelF).toBeHidden();

  const fichasM = await fichasDelPanel(panelM);
  const fichasF = await fichasDelPanel(panelF);
  expect(fichasM, "masculino: 6 luchadores distintos").toHaveLength(6);
  expect(fichasF, "femenino: 6 luchadoras distintas").toHaveLength(6);
  expect(fichasF.filter((href) => fichasM.includes(href)), "el mismo luchador en los dos paneles").toEqual([]);
  await comprobarTotales(panelM, "masculino");
  await comprobarTotales(panelF, "femenino");

  const titularM = (await titular.textContent())?.trim() ?? "";
  await verFemenino();
  await expect(masculino).toHaveAttribute("aria-selected", "false");
  await expect(panelM).toBeHidden();
  // Cada pestaña su titular (si las dos traen uno: el plan B no lo lleva).
  const titularF = (await titular.textContent())?.trim() ?? "";
  if (titularM && titularF) {
    expect(titularF, "el titular no cambia con la pestaña").not.toBe(titularM);
  }

  // Teclado (WAI-ARIA, activación automática): ← vuelve, Fin y Inicio saltan.
  await femenino.press("ArrowLeft");
  await expect(masculino).toHaveAttribute("aria-selected", "true");
  await expect(masculino).toBeFocused();
  await expect(panelM).toBeVisible();
  await expect(panelF).toBeHidden();
  await masculino.press("End");
  await expect(femenino).toBeFocused();
  await expect(femenino).toHaveAttribute("aria-selected", "true");
  await femenino.press("Home");
  await expect(masculino).toBeFocused();
  // Tabulador itinerante: solo la activa en el orden del Tab, y el Tab sale de
  // la lista hacia la primera fila del panel.
  await expect(masculino).toHaveAttribute("tabindex", "0");
  await expect(femenino).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("Tab");
  const enfocado = await page.evaluate(() => document.activeElement?.closest("[role=tabpanel]")?.id ?? null);
  expect(enfocado, "el Tab desde la pestaña no entra en el panel visible").toBe(
    await masculino.getAttribute("aria-controls"),
  );
});

// ── Caras, oro y textos ─────────────────────────────────────────────────

/** Los /fighters/<id> de los campeones que publica /clasificacion. */
async function campeonesPublicados(page: Page): Promise<Set<string>> {
  await page.goto("/clasificacion");
  const enlaces = page.locator('[data-testid="ranking-champion"] a[href^="/fighters/"]');
  await expect(enlaces.first()).toBeAttached();
  return new Set(await enlaces.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? "")));
}

/** La caja de la cara: 128×80, y 80×50 en el móvil (≤ 600 px). */
const cajaDeLaCara = (ancho: number) => (ancho <= 600 ? { ancho: 80, alto: 50 } : { ancho: 128, alto: 80 });
const SIZES = "(max-width: 600px) 80px, 128px";
// La copia guardada de ufc.com, la que tiene original detrás (headshot-hd.ts).
const GUARDADA = /\/images\/styles\/event_results_athlete_headshot\//;

async function medirFilas(panel: Locator) {
  return panel.locator("[data-p4p-row]").evaluateAll((lis) =>
    lis.map((li) => {
      const caja = li.querySelector<HTMLElement>("[data-p4p-photo]")!;
      const img = caja.querySelector("img");
      const nombre = li.querySelector<HTMLElement>(".p4r__name")!;
      const k = caja.getBoundingClientRect();
      const fila = li.getBoundingClientRect();
      // Palabras del nombre partidas por la mitad: un Range por palabra.
      const rotas: string[] = [];
      const textos = document.createTreeWalker(nombre, NodeFilter.SHOW_TEXT);
      for (let n = textos.nextNode(); n; n = textos.nextNode()) {
        for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) rotas.push(m[0]);
        }
      }
      const placa = li.querySelector<HTMLElement>("[data-champion-badge]");
      // Every plate (gold or grey) stays inside its column and off «Comparar».
      const quien = li.querySelector<HTMLElement>(".p4r__who")!.getBoundingClientRect();
      const comparar = li.querySelector<HTMLElement>(".p4r__cmp")!.getBoundingClientRect();
      const placaChoca = [...li.querySelectorAll<HTMLElement>(".p4r__sub .plate")].some((el) => {
        const q = el.getBoundingClientRect();
        const pisa = q.right > comparar.left && q.left < comparar.right && q.bottom > comparar.top && q.top < comparar.bottom;
        return q.right > quien.right + 0.5 || pisa;
      });
      return {
        href: nombre.getAttribute("href") ?? "",
        nombre: (nombre.textContent ?? "").trim(),
        campeon: li.getAttribute("data-champion"),
        placa: placa && placa.offsetWidth > 0 ? placa.innerText.replace(/\s+/g, " ").trim() : null,
        placaOro: placa ? getComputedStyle(placa).backgroundColor : null,
        numero: getComputedStyle(li.querySelector(".p4r__n")!).color,
        caja: { ancho: k.width, alto: k.height },
        // De pie sobre la línea de la fila: el pie de la caja en el borde inferior.
        apoyo: Math.abs(k.bottom - (fila.bottom - parseFloat(getComputedStyle(li).borderBottomWidth))),
        src: img?.getAttribute("src") ?? "",
        srcset: img?.getAttribute("srcset") ?? null,
        sizes: img?.getAttribute("sizes") ?? null,
        desborda: nombre.scrollWidth > nombre.clientWidth + 1 || li.scrollWidth > li.clientWidth + 1,
        rotas,
        placaChoca,
      };
    }),
  );
}

async function comprobarPanel(panel: Locator, nombre: "masculino" | "femenino", campeones: Set<string>, ancho: number) {
  const caja = cajaDeLaCara(ancho);
  const filas = await medirFilas(panel);
  expect(filas, `${nombre} a ${ancho}: filas`).toHaveLength(6);
  let hd = 0;
  let deOro = 0;
  const numeros = new Map<boolean, string>();
  for (const f of filas) {
    const donde = `${nombre} a ${ancho} ${f.href}`;
    expect(f.caja.ancho, `${donde}: ancho de la cara`).toBeCloseTo(caja.ancho, 0);
    expect(f.caja.alto, `${donde}: alto de la cara`).toBeCloseTo(caja.alto, 0);
    expect(f.apoyo, `${donde}: la cara no se apoya en la línea de la fila`).toBeLessThanOrEqual(1);
    if (GUARDADA.test(f.src)) {
      hd += 1;
      expect(f.srcset, `${donde}: srcset`).toMatch(/ 256w, https:\/\/www\.ufc\.com\/images\/.+ 500w$/);
      expect(f.sizes, `${donde}: sizes`).toBe(SIZES);
    }
    expect(f.desborda, `${donde}: «${f.nombre}» se sale de su fila`).toBe(false);
    expect(f.rotas, `${donde}: «${f.nombre}» parte palabras por la mitad`).toEqual([]);
    expect(f.placaChoca, `${donde}: la placa se sale de su columna o pisa «Comparar»`).toBe(false);
    numeros.set(f.campeon === "true", f.numero);
    if (campeones.has(f.href)) {
      deOro += 1;
      expect(f.campeon, `${donde}: campeón sin marcador`).toBe("true");
      // ≤ 700 px la placa dice solo «Campeón» / «Campeona» (la división se esconde).
      const esperada = nombre === "femenino" ? "Campeona" : "Campeón";
      // innerText (only what shows) comes upper-cased by the plate's CSS: compare without case.
      expect(f.placa, `${donde}: placa`).toMatch(
        ancho <= 700 ? new RegExp(`^${esperada}$`, "i") : new RegExp(`^${esperada}( · .+)?$`, "i"),
      );
    } else {
      expect(f.campeon, `${donde}: no es campeón y lleva marcador`).toBeNull();
      expect(f.placa, `${donde}: no es campeón y lleva la placa`).toBeNull();
    }
  }
  // El número del campeón, en oro: distinto del de los demás.
  if (numeros.has(true) && numeros.has(false)) {
    expect(numeros.get(true), `${nombre}: el número del campeón no va en oro`).not.toBe(numeros.get(false));
  }
  return { hd, deOro };
}

test("las caras, de pie sobre la fila y nítidas; los campeones en oro; nada desborda", async ({ page }) => {
  const campeones = await campeonesPublicados(page);
  expect(campeones.size, "/clasificacion no publica campeones").toBeGreaterThan(0);
  const ancho = page.viewportSize()!.width;
  const { panelM, panelF, verFemenino } = await abrirLibraPorLibra(page);
  const visto = await comprobarPanel(panelM, "masculino", campeones, ancho);
  await verFemenino();
  const vistoF = await comprobarPanel(panelF, "femenino", campeones, ancho);
  expect(visto.hd + vistoF.hd, "ninguna cara de ufc.com con original: la nitidez no se ha probado").toBeGreaterThan(0);
  expect(visto.deOro + vistoF.deOro, "ningún campeón en el libra por libra: el oro no se ha probado").toBeGreaterThan(0);
  await expectNoHorizontalOverflow(page, "portada, libra por libra");
});

// Los móviles estrechos, por debajo de los 390 de los proyectos (320: iPhone SE
// de 1.ª generación; 344: Galaxy Fold por fuera). La geometría no depende del
// tema: un solo proyecto.
test("a 320, 344, 360 y 375 px ningún nombre parte una palabra y nada desborda", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "geometría: basta un proyecto");
  const campeones = await campeonesPublicados(page);
  for (const ancho of [320, 344, 360, 375]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    const { panelM, panelF, verFemenino } = await abrirLibraPorLibra(page);
    await comprobarPanel(panelM, "masculino", campeones, ancho);
    await verFemenino();
    await comprobarPanel(panelF, "femenino", campeones, ancho);
    await expectNoHorizontalOverflow(page, `portada a ${ancho}, libra por libra`);
  }
});

// Entre el móvil y el escritorio (revisión del 1-dic-2026: entre 901 y ~1030 px
// las dos columnas dejaban ~100 px al nombre, partían «MAKHACHE/V» y la placa
// tapaba «Comparar»). La geometría no depende del tema: un solo proyecto.
test("de 601 a 1180 px ningún nombre parte una palabra, la placa no pisa «Comparar» y nada desborda", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-light", "geometría: basta un proyecto");
  const campeones = await campeonesPublicados(page);
  for (const ancho of [601, 700, 901, 960, 1024, 1100, 1101, 1180]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    const { panelM, panelF, verFemenino } = await abrirLibraPorLibra(page);
    await comprobarPanel(panelM, "masculino", campeones, ancho);
    await verFemenino();
    await comprobarPanel(panelF, "femenino", campeones, ancho);
    await expectNoHorizontalOverflow(page, `portada a ${ancho}, libra por libra`);
  }
});

// [s22] 3-dic (owner: «en móvil … bien puesto todo»): «Comparar» is a 44 x 44 px
// target with 8 px clear of what comes before it (the record or the fight
// count), without moving its row. The CSS (padding + negative margin) is pinned
// in src/app/portada-movil-css.test.ts; here, what the phone paints.
test("a 320 y 390 px «Comparar» se toca en 44 × 44 px y deja 8 px al récord", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "geometría: basta un proyecto");
  for (const ancho of [320, 390]) {
    await page.setViewportSize({ width: ancho, height: 844 });
    const { panelM } = await abrirLibraPorLibra(page);
    const medidas = await panelM.locator(".p4r__cmp").evaluateAll((links) =>
      links.map((a) => {
        const r = a.getBoundingClientRect();
        const prev = a.previousElementSibling?.getBoundingClientRect() ?? null;
        // Same line as the element before it: the gap must stay clear.
        // (By its text line: the 44 px box reaches 6 px into the line above when it wraps.)
        const centro = (r.top + r.bottom) / 2;
        const juntos = prev !== null && prev.top < centro && prev.bottom > centro;
        return { ancho: r.width, alto: r.height, hueco: juntos ? r.left - prev!.right : null };
      }),
    );
    expect(medidas.length, `${ancho}: hay filas`).toBeGreaterThan(0);
    for (const m of medidas) {
      expect(m.ancho, `${ancho}: ancho de «Comparar»`).toBeGreaterThanOrEqual(44);
      expect(m.alto, `${ancho}: alto de «Comparar»`).toBeGreaterThanOrEqual(44);
      if (m.hueco !== null) expect(m.hueco, `${ancho}: hueco con el récord`).toBeGreaterThanOrEqual(7.5);
    }
  }
});

// [h-11] 3-dic: in the next card's co-main the «vs» hung at the end of the red
// side's line («… 17-2-0 VS» / «YAROSLAV AMOSOV»). On a phone it opens the blue
// side's line. Only when the card has a co-main (the base is production's).
test("a 390 px el «VS» del co-estelar abre la línea del azul", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "geometría: basta un proyecto");
  await page.goto("/");
  const co = page.locator(".co__m").first();
  test.skip((await co.count()) === 0, "la próxima velada no tiene co-estelar");
  const g = await co.evaluate((m) => {
    const vs = m.querySelector<HTMLElement>(".vsx")!;
    // The text box of «vs» itself, not the forced break before it.
    const range = document.createRange();
    range.selectNodeContents(vs.lastChild ?? vs);
    const v = [...range.getClientRects()].pop()!;
    const caja = m.getBoundingClientRect();
    const azul = vs.nextElementSibling ?? vs.nextSibling?.parentElement ?? vs;
    const a = (azul as HTMLElement).getBoundingClientRect();
    return { vsIzq: v.left - caja.left, vsTop: v.top, rojoTop: caja.top, azulTop: a.top, alto: v.height };
  });
  expect(g.vsIzq, "el «VS» empieza la línea").toBeLessThan(2);
  expect(g.vsTop - g.rojoTop, "el «VS» no se queda en la línea del rojo").toBeGreaterThan(g.alto / 2);
  expect(Math.abs(g.azulTop - g.vsTop), "el azul va en la misma línea que su «VS»").toBeLessThan(g.alto);
});
