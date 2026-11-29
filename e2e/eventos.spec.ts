import { expect, test, webkit, type Browser, type Page } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// /eventos in the Retransmisión design (s22, tanda 4, final/eventos.html),
// against the real base. The layout with a made-up calendar is pinned in
// src/app/eventos/eventos-page.test.ts; here, what only the real page shows:
//   · one visible h1 and ONE cage band at the top holding the header AND the
//     card of the week; in ?view=pasados the headline says «N veladas
//     celebradas» and the card of the week is gone;
//   · i9: no broadcast channel (PPV, ESPN+…) anywhere in the page;
//   · «1 pelea», never «1 peleas»;
//   · i10: the search works on the iPhone. A WebKit of its own at 390 px with
//     a touch screen: type, see the suggestion, TAP it and land on the event;
//     type nonsense and read the empty state; clear the box and the list goes.
//     Until 29-nov a tap went nowhere: Safari does not focus a <button> on
//     click, the blur came with relatedTarget = null and the list closed (and
//     unmounted the option) before its click.

const EVENTO_306 = { id: 357, nombre: "UFC 306" };

async function abrir(page: Page, url: string): Promise<void> {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.goto(url);
  await expect(page.locator("main h1")).toHaveCount(1);
}

test.describe("la página", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("escritorio") && testInfo.project.name !== "movil-dark", "basta escritorio y un móvil");
  });

  test("próximos: un h1, una sola banda de jaula con la velada de la semana dentro, sin canal de emisión", async ({ page }) => {
    await abrir(page, "/eventos");
    await expect(page.locator("main h1:visible")).toHaveText("Eventos");
    await expect(page.locator("main .titular").first()).toHaveText(/veladas? anunciadas?|Ninguna velada anunciada/);
    await expect(page.locator("main section.jaula")).toHaveCount(1);
    const semana = page.locator("main section.jaula [data-week]");
    // With anything announced, the week's card is in the band; with nothing, the empty state.
    if ((await semana.count()) === 0) {
      await expect(page.getByText("Próximos eventos en camino")).toBeVisible();
    } else {
      await expect(semana.getByText("Próxima velada")).toBeVisible();
      await expect(semana.getByRole("link", { name: /^Ver la cartelera/ })).toHaveAttribute("href", /^\/eventos\/\d+$/);
      // …and it is not repeated in the list below.
      const enlace = await semana.getByRole("link", { name: /^Ver la cartelera/ }).getAttribute("href");
      await expect(page.locator(`[data-event-row] a.ev__go[href="${enlace}"]`)).toHaveCount(0);
    }
    const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    expect(main, "i9: el canal de emisión adivinado").not.toMatch(/\bPPV\b|ESPN\+|Emisión/);
    expect(main).not.toMatch(/\b1 peleas\b/);
  });

  test("pasados: «N veladas celebradas», sin la velada de la semana, y «1 pelea» en singular", async ({ page }) => {
    await abrir(page, "/eventos?view=pasados");
    await expect(page.locator("main .titular").first()).toHaveText(/^[\d.]+ veladas celebradas/);
    await expect(page.locator("[data-week]")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Pasados/ })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("[data-event-row]").first()).toBeVisible();
    const main = (await page.locator("main").innerText()).replace(/\s+/g, " ");
    expect(main).not.toMatch(/\b1 peleas\b/);
    expect(main).not.toMatch(/\bPPV\b|ESPN\+|Emisión/);
  });
});

test.describe("i10 · el buscador en el iPhone (WebKit a 390, táctil)", () => {
  let browser: Browser;

  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "movil-light", "abre su propio WebKit: basta un proyecto");
  });
  test.beforeAll(async ({}, testInfo) => {
    if (testInfo.project.name !== "movil-light") return;
    browser = await webkit.launch();
  });
  test.afterAll(async () => {
    await browser?.close();
  });

  test("escribir, tocar una sugerencia y llegar; sin resultados lo dice; al borrar se cierra", async ({}, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      baseURL: testInfo.project.use.baseURL,
    });
    try {
      const page = await context.newPage();
      await abrir(page, "/eventos");
      await esperarHidratacion(page);
      const buscador = page.getByRole("combobox", { name: "Buscar evento por nombre" });
      const lista = page.getByRole("listbox", { name: "Resultados de búsqueda de eventos" });

      // A real search (one row: event 357), and a TAP on it: the i10 bug.
      await buscador.tap();
      await buscador.fill(EVENTO_306.nombre);
      const opcion = lista.getByRole("option", { name: new RegExp(EVENTO_306.nombre, "i") });
      await expect(opcion).toBeVisible();
      await opcion.tap();
      // Until 29-nov the tap went nowhere: the URL never changed.
      await page.waitForURL(`**/eventos/${EVENTO_306.id}`, { timeout: 15_000 });
      await expect(page.locator("main h1").first()).toBeVisible();

      // Back on /eventos, nonsense: the empty state, inside the list.
      await abrir(page, "/eventos");
      await esperarHidratacion(page);
      await buscador.tap();
      await buscador.fill("zzqxw");
      await expect(lista.getByText(/Ningún evento con «zzqxw»/)).toBeVisible();
      // Clearing the box closes the list.
      await buscador.fill("");
      await expect(lista).toBeHidden();
      await expect(buscador).toHaveAttribute("aria-expanded", "false");
    } finally {
      await context.close();
    }
  });
});
