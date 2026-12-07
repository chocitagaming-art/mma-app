import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /fighters, opción A del dueño (luchadores-a, 7-dic-2026) ────────────────
//
// Lo que se vigila aquí (las tarjetas en sí, en luchadores.spec.ts y
// campeones-oro.spec.ts):
//   · La banda «Campeones» sobre la jaula, SOLO en la vista por defecto (sin
//     búsqueda, filtros ni orden, primera página): 6 columnas en ordenador y 2
//     en el móvil. Debajo «La plantilla», sin repetir a ningún campeón.
//   · «Cargar 24 más» añade los 24 siguientes SIN recargar (el documento es el
//     mismo), sin repetir a nadie, sin mover el scroll y con el foco en el
//     primero de los nuevos; y respeta filtros y orden (los mismos que ?page=2).
//   · Debajo, «Mostrando N de T · o ve por páginas»: enlaces ?page= de verdad
//     en el HTML del servidor (los leen los buscadores). Sin JavaScript NO se
//     usan: la página entera se queda en el esqueleto (ver más abajo).
//   · Volver atrás desde una ficha abierta de lo cargado: lo cargado sigue ahí.
//
// Un solo proyecto (escritorio-light): cada test pone sus anchos.

const PLANTILLA = '[data-testid="roster-grid"] > li > a';
const BANDA = '[data-testid="champions-grid"] > li > a';

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-light", "cada test pone sus anchos: basta un proyecto");
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
});

const hrefs = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));

const columnas = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length);

test("la banda «Campeones» va sobre la jaula, en 6 columnas a 1440 y 2 a 390, y la plantilla no los repite", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  const banda = page.locator("section.champs");
  await expect(banda).toBeVisible();
  // La banda de la jaula de la web (JaulaBand: .jaula con su foto de malla).
  await expect(banda).toHaveClass(/(^|\s)jaula(\s|$)/);
  const malla = await banda
    .locator(".jaula__fondo")
    .evaluate((el) => getComputedStyle(el, "::before").backgroundImage);
  expect(malla, "la banda no lleva la foto de la malla").toMatch(/jaula-malla/);
  await expect(banda.getByRole("heading", { level: 2, name: "Campeones" })).toBeVisible();
  await expect(banda).toHaveAttribute("aria-labelledby", "h-campeones");

  const campeones = await hrefs(page, BANDA);
  expect(campeones.length, "campeones en la banda").toBeGreaterThanOrEqual(8);
  await expect(banda.getByText(`Los ${campeones.length} que llevan cinturón ahora`)).toBeVisible();
  // Todos con su placa dorada «Campeón · División» / «Campeona · División».
  for (const placa of await banda.locator("[data-champion-badge]").allTextContents()) {
    expect(placa).toMatch(/^Campe(ón|ona) · \S/);
  }
  expect(await columnas(page, "champions-grid")).toBe(6);

  // «La plantilla», con su h2, 24 y ninguno de la banda.
  await expect(page.getByRole("heading", { level: 2, name: "La plantilla" })).toBeVisible();
  const plantilla = await hrefs(page, PLANTILLA);
  expect(plantilla).toHaveLength(24);
  expect(plantilla.filter((h) => campeones.includes(h)), "la plantilla repite campeones").toEqual([]);
  await expect(page.locator(`${PLANTILLA}[data-champion]`)).toHaveCount(0);
  expect(await columnas(page, "roster-grid")).toBe(4);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await columnas(page, "champions-grid")).toBe(2);
  expect(await columnas(page, "roster-grid")).toBe(2);
  await expectNoHorizontalOverflow(page, "/fighters a 390");
});

test("con búsqueda, filtro u orden, o en la página 2, no hay banda: la lista normal", async ({ page }) => {
  for (const ruta of ["/fighters?sort=wins", "/fighters?q=silva", "/fighters?nationality=Brazil", "/fighters?page=2"]) {
    await page.goto(ruta);
    await expect(page.locator(PLANTILLA).first(), ruta).toBeVisible();
    await expect(page.locator("section.champs"), `${ruta}: la banda sale`).toHaveCount(0);
  }
  // Con orden, los campeones vuelven a su sitio en la lista, con su placa dorada.
  await page.goto("/fighters?q=van");
  await expect(page.locator(`${PLANTILLA}[data-champion="true"] [data-champion-badge]`).first()).toHaveText(
    /^Campe(ón|ona) · \S/,
  );
});

async function marcarDocumento(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { __mismoDoc?: boolean }).__mismoDoc = true;
  });
}
const mismoDocumento = (page: Page) =>
  page.evaluate(() => (window as unknown as { __mismoDoc?: boolean }).__mismoDoc === true);

test("«Cargar 24 más» añade los 24 siguientes sin recargar, sin saltar y con el foco en el primero nuevo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const boton = page.getByRole("button", { name: "Cargar 24 más" });
  await expect(boton).toBeEnabled();
  const antes = await hrefs(page, PLANTILLA);
  const enBanda = await page.locator(BANDA).count();
  expect(antes).toHaveLength(24);
  await marcarDocumento(page);

  // Lo que debe llegar: lo mismo que la página 2 de verdad.
  const pagina2 = await page.request.get("/api/fighters/roster?page=2");
  expect(pagina2.ok()).toBe(true);
  const esperados = ((await pagina2.json()) as { items: { fighter: { id: number } }[] }).items.map(
    (i) => `/fighters/${i.fighter.id}`,
  );
  expect(esperados).toHaveLength(24);

  // 🪤 The site's footer band loads when it gets near (footer-show-lazy.tsx):
  // it unfolds and grows (316 px of its 842 in next dev, measured 7-dic-2026)
  // once the button is scrolled into view, and with the reader at the bottom
  // stickToBottom takes the scroll to the new bottom: the jump is not the
  // button's. A page that has stopped growing is not enough (the band is still
  // folded then, waiting to be near): bring it near, wait for its words
  // (.p3__sub) and for the page to stop growing, and only then measure
  // (second review, 7-dic-2026; reproduced with the JS chunks delayed 3 s).
  await boton.scrollIntoViewIfNeeded();
  await expect(page.locator("footer .p3__sub")).toBeAttached();
  await expect
    .poll(async () => {
      const antes = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.waitForTimeout(300);
      return antes === (await page.evaluate(() => document.documentElement.scrollHeight));
    })
    .toBe(true);
  await boton.scrollIntoViewIfNeeded();
  await boton.focus();
  const scrollAntes = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  await expect(page.locator(PLANTILLA)).toHaveCount(48);

  const despues = await hrefs(page, PLANTILLA);
  expect(despues.slice(0, 24), "lo de antes se ha movido").toEqual(antes);
  expect(despues.slice(24), "no son los de la página 2").toEqual(esperados);
  expect(new Set(despues).size, "hay luchadores repetidos").toBe(48);
  expect(await mismoDocumento(page), "la página se recargó").toBe(true);
  await expect(page).toHaveURL(/\/fighters$/);
  // El foco pasa al primero de los nuevos (que queda donde estaba el botón, a
  // la vista) y el scroll no salta. Con el foco en el botón, Tab se iba a la
  // paginación sin pasar por los 24 nuevos (revisión de Codex, 7-dic-2026).
  const primeroNuevo = page.locator(PLANTILLA).nth(24);
  await expect(primeroNuevo).toBeFocused();
  await expect(primeroNuevo).toBeInViewport();
  const scrollDespues = await page.evaluate(() => scrollY);
  expect(Math.abs(scrollDespues - scrollAntes), "el scroll saltó al cargar").toBeLessThanOrEqual(2);
  await page.keyboard.press("Tab");
  await expect(page.locator(PLANTILLA).nth(25)).toBeFocused();
  // Los dos contadores dicen lo mismo, con lo nuevo.
  const total = enBanda + 48;
  await expect(page.getByTestId("roster-more-count")).toHaveText(new RegExp(`^Mostrando ${total} de \\d`));
  await expect(page.locator(".ffoot .count")).toHaveText(new RegExp(`^Mostrando ${total} de \\d`));
  // Y las tarjetas nuevas son como las otras: un enlace, su línea y su placa.
  const nueva = page.locator(PLANTILLA).nth(30);
  await expect(nueva.locator(".fc__suelo")).toHaveCount(1);
  await expect(nueva).toHaveAttribute("aria-labelledby", /roster-card-\d+-name/);
});

test("«Cargar 24 más» respeta los filtros y el orden", async ({ page }) => {
  const ruta = "/fighters?nationality=Brazil&sort=wins";
  await page.goto(ruta);
  await esperarHidratacion(page);
  const antes = await hrefs(page, PLANTILLA);
  expect(antes).toHaveLength(24);
  // Lo mismo que trae la página 2 de esa lista, sin el botón de por medio.
  const otra = await page.context().newPage();
  await otra.goto(`${ruta}&page=2`);
  const pagina2 = await hrefs(otra, PLANTILLA);
  await otra.close();
  expect(pagina2.length).toBeGreaterThan(0);

  await page.getByRole("button", { name: /^Cargar \d+ más$/ }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(24 + pagina2.length);
  expect((await hrefs(page, PLANTILLA)).slice(24)).toEqual(pagina2);
  await expect(page).toHaveURL(/nationality=Brazil&sort=wins$/);
});

test("al llegar al final el botón desaparece y el foco pasa al primero de los nuevos", async ({ page }) => {
  // Una lista de 2 páginas: el primer país con entre 25 y 48 (sin nombres
  // fijos del todo: la base crece cada semana, se mira entre varios).
  let pais = "";
  let total = 0;
  for (const candidato of ["Poland", "France", "China", "Mexico", "Australia", "Japan", "Canada", "England"]) {
    const respuesta = await page.request.get(`/api/fighters/roster?nationality=${candidato}&page=1`);
    const cuantos = ((await respuesta.json()) as { total: number }).total;
    if (cuantos > 24 && cuantos <= 48) {
      pais = candidato;
      total = cuantos;
      break;
    }
  }
  expect(pais, "ningún país de la lista tiene dos páginas").not.toBe("");
  await page.goto(`/fighters?nationality=${pais}`);
  await esperarHidratacion(page);
  const boton = page.getByRole("button", { name: `Cargar ${total - 24} más` });
  await boton.click();
  await expect(page.locator(PLANTILLA)).toHaveCount(total);
  await expect(boton).toHaveCount(0);
  await expect(page.locator(PLANTILLA).nth(24)).toBeFocused();
});

// 🪤 Sin JavaScript, /fighters (como toda ruta con loading.tsx) se queda en el
// esqueleto: Next manda la página en trozos <div hidden id="S:n"> que solo un
// script coloca. Pasa igual en producción (medido el 7-dic: 0 tarjetas visibles
// en mmastatus.app/fighters con JS apagado, ni «o ve por páginas» ni
// «Siguiente»; igual en /events), así que esto NO promete usar la lista sin
// JavaScript: arreglarlo es cosa del streaming de toda la web, no de esta
// lista. Lo que SÍ se mira es lo que llega en el HTML del servidor, que es lo
// que leen los buscadores (revisión de Codex, 7-dic-2026).
const enlacesDeFicha = (html: string) =>
  [...html.matchAll(/data-testid="roster-card"[^>]*href="(\/fighters\/\d+)"/g)].map((m) => m[1]);

test("el HTML del servidor (lo que leen los buscadores): botón apagado y enlaces ?page= de verdad", async ({
  page,
}) => {
  const html = await (await page.request.get("/fighters")).text();
  // El botón llega apagado hasta hidratar: antes no haría nada.
  expect(html).toMatch(/<button type="button" class="more__btn" disabled=""[^>]*>Cargar 24 más<\/button>/);
  // «o ve por páginas»: un <details> con enlaces reales en el HTML.
  expect(html).toMatch(/<details class="more__pages"><summary>o ve por páginas<\/summary><nav class="pag" aria-label="Páginas de la plantilla"/);
  expect(html).toContain('aria-label="Ir a la página siguiente" href="/fighters?page=2"');
  // Y ?page=2 trae a los 24 siguientes, sin repetir a nadie de la 1 (banda incluida).
  const primera = enlacesDeFicha(html);
  const segunda = enlacesDeFicha(await (await page.request.get("/fighters?page=2")).text());
  expect(primera.length).toBeGreaterThan(24);
  expect(segunda).toHaveLength(24);
  expect(segunda.filter((h) => primera.includes(h)), "la página 2 repite a los de la 1").toEqual([]);
  // Con filtros, las páginas los conservan.
  const filtrada = await (await page.request.get("/fighters?nationality=Brazil&sort=wins")).text();
  expect(filtrada).toContain('href="/fighters?nationality=Brazil&amp;sort=wins&amp;page=2"');
});

test("con JavaScript, «o ve por páginas» despliega las páginas y llevan a ?page=2", async ({ page }) => {
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const nav = page.getByRole("navigation", { name: "Páginas de la plantilla" });
  await expect(nav).toBeHidden();
  await page.getByText("o ve por páginas").click();
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Ir a la página siguiente" }).click();
  await page.waitForURL(/\/fighters\?page=2$/);
  await expect(page.locator(PLANTILLA)).toHaveCount(24);
  // En la página 2 las páginas ya vienen abiertas, y no hay banda.
  await expect(page.getByRole("navigation", { name: "Páginas de la plantilla" })).toBeVisible();
  await expect(page.locator("section.champs")).toHaveCount(0);
});

test("cargar más, abrir una ficha de lo cargado y volver atrás: lo cargado sigue ahí", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  const tarjeta = page.locator(PLANTILLA).nth(40);
  const href = (await tarjeta.getAttribute("href"))!;
  await tarjeta.scrollIntoViewIfNeeded();
  await tarjeta.click();
  await page.waitForURL((url) => url.pathname === href);
  await expect(page.locator("main h1").first()).toBeVisible();

  await page.goBack();
  await page.waitForURL((url) => url.pathname === "/fighters");
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  await expect(page.locator(`${PLANTILLA}[href="${href}"]`)).toHaveCount(1);
  // Y vuelve a la altura de la tarjeta: se ve.
  await expect(page.locator(`${PLANTILLA}[href="${href}"]`)).toBeInViewport();

  // Una visita nueva (una entrada nueva del historial, no «atrás») empieza
  // limpia: 24. 🪤 No vale page.goto() a la MISMA URL: Chromium lo convierte en
  // una recarga, que conserva history.state (y lo cargado, como el scroll).
  await page.goto("/salon-de-la-fama");
  await page.goto("/fighters");
  await expect(page.locator(PLANTILLA).first()).toBeVisible();
  await expect(page.locator(PLANTILLA)).toHaveCount(24);
});

// ── Revisión de Codex del 7-dic-2026 (luchadores-a) ─────────────────────────
// Cada test reproduce un hallazgo; se escribieron en rojo antes del arreglo.

type ItemApi = { fighter: { id: number }; ranking: unknown; title: string | null };
type PaginaApi = { items: ItemApi[]; page: number; totalPages: number; total: number };

const paginaApi = async (page: Page, query: string): Promise<PaginaApi> => {
  const respuesta = await page.request.get(`/api/fighters/roster?${query}`);
  expect(respuesta.ok(), query).toBe(true);
  return (await respuesta.json()) as PaginaApi;
};
const fichas = (p: PaginaApi) => p.items.map((i) => `/fighters/${i.fighter.id}`);

/** Holds the roster API requests that match until `soltar()`; then lets them through. */
async function retener(page: Page, coincide: (url: URL) => boolean) {
  let soltar!: () => void;
  const suelto = new Promise<void>((resolve) => (soltar = resolve));
  let avisar!: () => void;
  const pedida = new Promise<void>((resolve) => (avisar = resolve));
  let acabar!: () => void;
  const terminada = new Promise<void>((resolve) => (acabar = resolve));
  await page.route("**/api/fighters/roster?**", async (route) => {
    if (!coincide(new URL(route.request().url()))) return route.fallback();
    avisar();
    await suelto;
    try {
      const response = await route.fetch();
      await route.fulfill({ response });
    } catch {
      // the page aborted it: nothing to deliver
    }
    acabar();
  });
  return { pedida, soltar, terminada };
}

test("Codex 1: un «Cargar más» pendiente no se mezcla con la búsqueda que viene después", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const nueva = fichas(await paginaApi(page, "page=1"));
  const { pedida, soltar, terminada } = await retener(
    page,
    (url) => url.searchParams.get("nationality") === "Brazil" && url.searchParams.get("page") === "2",
  );
  await page.goto("/fighters?nationality=Brazil");
  await esperarHidratacion(page);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await pedida;

  // Otra búsqueda sin recargar (el chip quita el filtro: /fighters, la vista con banda).
  await page.getByRole("link", { name: "Quitar el filtro Brasil" }).click();
  await page.waitForURL(/\/fighters$/);
  await expect.poll(() => hrefs(page, PLANTILLA)).toEqual(nueva);
  const enBanda = await page.locator(BANDA).count();

  soltar();
  await terminada;
  await page.waitForTimeout(500);
  expect(await hrefs(page, PLANTILLA), "se han colado los de Brasil").toEqual(nueva);
  await expect(page.getByTestId("roster-more-count")).toHaveText(new RegExp(`^Mostrando ${enBanda + 24} de`));
  await expect(page.locator(".ffoot .count")).toHaveText(new RegExp(`^Mostrando ${enBanda + 24} de`));
  await expect(page.getByRole("button", { name: "Cargar 24 más" })).toBeVisible();
  const guardado = await page.evaluate(() => JSON.stringify(history.state) + JSON.stringify({ ...sessionStorage }));
  expect(guardado, "la entrada de historial o el almacenamiento llevan lo de Brasil").not.toContain("Brazil");
});

test("Codex 2: si un lote trae a alguien que ya está en pantalla, no se repite", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // El último de la página 1 y un campeón de la banda (el id basta: es la key).
  const primera = await paginaApi(page, "page=1");
  let campeonId = 0;
  await page.route("**/api/fighters/roster?**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("page") !== "2") return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as PaginaApi;
    // La lista se movió entre las dos peticiones: OFFSET devuelve a alguien ya
    // visto en la plantilla, y a un campeón nuevo que ya está en la banda.
    body.items[0] = primera.items[23];
    body.items[1] = { ...body.items[1], fighter: { ...body.items[1].fighter, id: campeonId } };
    await route.fulfill({ response, json: body });
  });
  const avisos: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") avisos.push(m.text());
  });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const banda = await hrefs(page, BANDA);
  campeonId = Number(banda[0].split("/").pop());
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(46);
  const todas = [...banda, ...(await hrefs(page, PLANTILLA))];
  expect(new Set(todas).size, "hay luchadores repetidos").toBe(todas.length);
  await expect(page.getByTestId("roster-more-count")).toHaveText(new RegExp(`^Mostrando ${banda.length + 46} de`));
  expect(avisos.filter((a) => /same key/.test(a)), "React avisa de keys repetidas").toEqual([]);
});

test("Codex 3: dos visitas a la misma URL no se pisan lo que cargó cada una", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);

  await page.goto("/salon-de-la-fama");
  await page.goto("/fighters");
  await esperarHidratacion(page);
  await expect(page.locator(PLANTILLA)).toHaveCount(24);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(72);

  // Atrás dos veces: la PRIMERA visita, que solo cargó un lote. Y se recarga,
  // que es cuando se lee sessionStorage.
  await page.goBack();
  await page.waitForURL(/salon-de-la-fama/);
  await page.goBack();
  await page.waitForURL(/\/fighters$/);
  await page.reload();
  await esperarHidratacion(page);
  await expect(page.locator(PLANTILLA).first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
});

test("Codex 4: al cambiar el orden los contadores vuelven a empezar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const derrotas = fichas(await paginaApi(page, "sort=losses&page=1"));
  await page.goto("/fighters?sort=wins");
  await esperarHidratacion(page);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  await expect(page.getByTestId("roster-more-count")).toHaveText(/^Mostrando 48 de/);

  await page.getByLabel("Ordenar por").selectOption("losses");
  await page.waitForURL(/sort=losses$/);
  await expect.poll(() => hrefs(page, PLANTILLA)).toEqual(derrotas);
  await expect(page.getByTestId("roster-more-count")).toHaveText(/^Mostrando 24 de/);
  await expect(page.locator(".ffoot .count")).toHaveText(/^Mostrando 24 de/);
});

test("Codex 5: un lote vacío deja el foco en el recuento, no en la nada", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/fighters/roster?**", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("page") !== "2") return route.fallback();
    await route.fulfill({ status: 200, json: { items: [], page: 2, totalPages: 2, total: 24 } });
  });
  await page.goto("/fighters?sort=name");
  await esperarHidratacion(page);
  const boton = page.getByRole("button", { name: "Cargar 24 más" });
  await expect(boton).toBeEnabled();
  await boton.focus();
  await page.keyboard.press("Enter");
  await expect(boton).toHaveCount(0);
  await expect(page.getByTestId("roster-more-count")).toBeFocused();
});

test("Codex 6: tras cargar dos lotes, «Siguiente» lleva a la página que aún no se ve", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const boton = page.getByRole("button", { name: "Cargar 24 más" });
  await boton.click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  await boton.click();
  await expect(page.locator(PLANTILLA)).toHaveCount(72);
  await page.getByText("o ve por páginas").click();
  const nav = page.getByRole("navigation", { name: "Páginas de la plantilla" });
  await expect(nav.getByRole("link", { name: "Ir a la página siguiente" })).toHaveAttribute("href", "/fighters?page=4");
  await expect(nav.locator('[aria-current="page"]')).toHaveText("3");
});

// La prueba SQL (fighters.list.campeones.sql.test.ts) solo mira la FORMA de la
// consulta: con un `exists` que dejara de mirar al luchador de fuera, sus
// expresiones regulares seguirían en verde. Esto lo mira en la base de verdad,
// en solo lectura, contra lo que dicen los rankings por otro camino (el número
// del titular y la placa salen de getRankings en JS, no del predicado SQL).
test("Codex 8: en la base, la banda son todos los campeones y solo ellos, y la plantilla ninguno", async ({ page }) => {
  await page.goto("/fighters");
  const banda = await hrefs(page, BANDA);
  const titular = (await page.getByText(/ de [\d.]+ llevan cinturón/).first().textContent()) ?? "";
  const campeones = Number(/(\d+) de [\d.]+ llevan cinturón/.exec(titular)?.[1]);
  expect(campeones, `titular: «${titular}»`).toBeGreaterThan(0);
  // champions: "only" → tantos como dicen los rankings, cada uno con su título.
  expect(banda).toHaveLength(campeones);
  const placas = await page.locator(`${BANDA} [data-champion-badge]`).allTextContents();
  expect(placas).toHaveLength(campeones);
  for (const placa of placas) expect(placa).toMatch(/^Campe(ón|ona) · \S/);

  // champions: "exclude" → en relevancia los campeones irían primero: ni uno
  // en la página 1, y el total es el de la lista sin filtrar menos ellos.
  const sin = await paginaApi(page, "page=1");
  expect(sin.items.filter((i) => i.title).map((i) => i.fighter.id), "campeones en la plantilla").toEqual([]);
  expect(fichas(sin).filter((h) => banda.includes(h))).toEqual([]);
  const todos = await paginaApi(page, "sort=name&page=1");
  expect(sin.total + campeones).toBe(todos.total);
});

// Segunda revisión (7-dic-2026). Al recargar, la página 1 sale nueva del
// servidor y los lotes guardados son de otro momento: si la lista se movió
// entre medias, lo guardado puede traer a alguien que ya está arriba.
test("Revisión 1: al recargar, lo guardado que ya está en la página 1 no se repite", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const avisos: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") avisos.push(m.text());
  });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const banda = await hrefs(page, BANDA);
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  const ultimoDeLaPrimera = Number((await hrefs(page, PLANTILLA))[23].split("/").pop());

  // La lista se movió: el primero guardado es ahora alguien de la página 1.
  await page.evaluate((id) => {
    const tag = (history.state as { mmaRoster: { entry: string } }).mmaRoster;
    const key = `mma:roster:${tag.entry}`;
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as { items: { fighter: { id: number } }[] };
    saved.items[0].fighter.id = id;
    sessionStorage.setItem(key, JSON.stringify(saved));
  }, ultimoDeLaPrimera);

  await page.reload();
  await esperarHidratacion(page);
  await expect(page.locator(PLANTILLA)).toHaveCount(47);
  const todas = await hrefs(page, PLANTILLA);
  expect(new Set(todas).size, "hay luchadores repetidos").toBe(47);
  await expect(page.getByTestId("roster-more-count")).toHaveText(new RegExp(`^Mostrando ${banda.length + 47} de`));
  expect(avisos.filter((a) => /same key/.test(a)), "React avisa de keys repetidas").toEqual([]);
});

// Segunda revisión (7-dic-2026): una clave por visita y nada las borraba. Se
// quedan las 10 últimas (ROSTER_SAVED_VISITS en src/lib/roster-view.ts).
test("Revisión 2: lo guardado de /fighters no crece sin límite", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  // 30 visitas de antes: la mitad con fecha y la mitad como las guardaba el código viejo.
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) {
      const saved = i % 2 ? { lastPage: 2, items: [], at: i } : { lastPage: 2, items: [] };
      sessionStorage.setItem(`mma:roster:vieja-${i}`, JSON.stringify(saved));
    }
  });
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);

  const claves = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("mma:roster:")));
  expect(claves.length, "se acumulan las visitas guardadas").toBeLessThanOrEqual(10);
  const propia = await page.evaluate(
    () => `mma:roster:${(history.state as { mmaRoster: { entry: string } }).mmaRoster.entry}`,
  );
  expect(claves, "se ha borrado la de esta visita").toContain(propia);
  expect(claves, "se ha quedado una vieja sin fecha en vez de una reciente").toContain("mma:roster:vieja-29");
  // Y lo de otras partes del sitio no se toca.
  await page.evaluate(() => sessionStorage.setItem("otra:cosa", "1"));
  await page.getByRole("button", { name: "Cargar 24 más" }).click();
  await expect(page.locator(PLANTILLA)).toHaveCount(72);
  expect(await page.evaluate(() => sessionStorage.getItem("otra:cosa"))).toBe("1");
});

// Segunda revisión (7-dic-2026), buscando por qué saltaba la prueba del foco:
// con el lector al final de la página, el botón queda arriba de la pantalla y
// ninguna tarjeta a la vista. Chrome ancla el scroll al primero que ve, el
// propio bloque del botón, y al llegar las 24 lo sigue hacia abajo: 2.198 px
// de salto, y el foco en una tarjeta fuera de la pantalla.
test("Revisión 3: desde el final de la página, «Cargar 24 más» no mueve el scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/fighters");
  await esperarHidratacion(page);
  const alFinal = () => page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await alFinal();
  await expect(page.locator("footer .p3__sub")).toBeAttached();
  await expect
    .poll(async () => {
      const antes = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.waitForTimeout(300);
      return antes === (await page.evaluate(() => document.documentElement.scrollHeight));
    })
    .toBe(true);
  await alFinal();
  const boton = page.getByRole("button", { name: "Cargar 24 más" });
  await expect(boton).toBeInViewport();
  await expect(page.locator(PLANTILLA).nth(23)).not.toBeInViewport();
  const scrollAntes = await page.evaluate(() => scrollY);
  await boton.click();
  await expect(page.locator(PLANTILLA)).toHaveCount(48);
  const primeroNuevo = page.locator(PLANTILLA).nth(24);
  await expect(primeroNuevo).toBeFocused();
  await expect(primeroNuevo).toBeInViewport();
  const scrollDespues = await page.evaluate(() => scrollY);
  expect(Math.abs(scrollDespues - scrollAntes), "el scroll saltó al cargar").toBeLessThanOrEqual(2);
});
