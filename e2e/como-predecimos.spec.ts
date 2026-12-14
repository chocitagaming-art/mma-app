import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { combateAnunciadoCuotas } from "./combate-anunciado";
import { expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// [p-5] «Cómo predecimos», published (14-dic-2026, option B «con dibujos»):
//   · indexable, in the footer and in the sitemap (routes.spec.ts), not in the header;
//   · the technical part folded in «Para los curiosos», and every link to it
//     goes there AND opens it: by click, again after closing it, arriving with
//     the hash, and without JavaScript;
//   · «¿Cómo lo calculamos?» next to every forecast of the model, 44 px tall.
// The text's facts are checked in src/app/como-predecimos/*.test.ts; its
// contrast over the cage photo, in jaula-contraste.spec.ts.

const RUTA = "/como-predecimos";
const HASH = "#para-los-curiosos";

test.beforeEach(({}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("escritorio"), "cada prueba pone sus anchos: basta escritorio");
});

/** The fold is open and what the link points at is really on screen, below the sticky header. */
async function abiertoYALaVista(page: Page): Promise<void> {
  const plegado = page.locator("details.cp-cur");
  await expect(plegado).toHaveAttribute("open", "");
  await expect(plegado.getByRole("heading", { name: "Tres montones de combates" })).toBeInViewport();
  const arriba = await plegado.locator("summary").evaluate((el) => el.getBoundingClientRect().bottom);
  const barra = await page.locator("[data-site-header]").first().evaluate((el) => el.getBoundingClientRect().bottom);
  expect(arriba, "el título del plegado no queda debajo de la cabecera").toBeGreaterThan(barra);
}

for (const width of [320, 390, 768, 1440]) {
  test(`publicada a ${width}: indexable, en el pie y no en la cabecera, sin desbordar, abierta o cerrada`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const res = await page.goto(RUTA);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Cómo predecimos" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/como-predecimos$/);
    await expect(page.locator("main")).not.toContainText(/Borrador/i);
    await expect(page.locator(`header a[href="${RUTA}"]`)).toHaveCount(0);
    await expect(page.locator(`footer a[href="${RUTA}"]`)).toHaveText("Cómo predecimos");
    await expectNoHorizontalOverflow(page, `${RUTA} a ${width}`);
    await page.locator("details.cp-cur summary").click();
    await expectNoHorizontalOverflow(page, `${RUTA} a ${width}, con el plegado abierto`);
    // The card's overflow would be cut, not scrolled: nothing sticks out of it.
    const fuera = await page.locator(".cp-card, .cp-cur__in").evaluateAll((cajas) =>
      cajas.flatMap((c) => {
        const borde = c.getBoundingClientRect().right;
        return [...c.querySelectorAll("*")]
          .filter((n) => !n.closest("svg") && n.getBoundingClientRect().right > borde + 1)
          .map((n) => `${n.className}: ${(n.textContent ?? "").slice(0, 30)}`);
      }),
    );
    expect(fuera, "se sale de su lámina").toEqual([]);
  });

  test(`los enlaces de la página a ${width} se pueden tocar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RUTA);
    const bajos = await page.locator("main .cp :is(a, summary)").evaluateAll((nodes) =>
      nodes
        // An inline link of a paragraph: its line boxes, 32 px at least (as legales.spec.ts).
        .map((n) => ({
          t: (n.textContent ?? "").trim().slice(0, 40),
          h: Math.min(...[...n.getClientRects()].map((r) => r.height)),
          min: getComputedStyle(n).display === "inline" ? 32 : 44,
        }))
        .filter((x) => x.h < x.min),
    );
    expect(bajos).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`«Para los curiosos» a ${width}: los tres enlaces bajan y lo abren, también tras cerrarlo`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RUTA);
    const plegado = page.locator("details.cp-cur");
    await expect(plegado).not.toHaveAttribute("open");
    const enlaces = page.locator(`main a[href="${HASH}"]`);
    await expect(enlaces).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await enlaces.nth(i).click();
      await abiertoYALaVista(page);
      // Closed by hand: the next link, with the SAME hash, must open it again.
      await plegado.locator("summary").click();
      await expect(plegado).not.toHaveAttribute("open");
    }
  });

  test(`«Para los curiosos» a ${width}: al llegar con la almohadilla sale abierto`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${RUTA}${HASH}`);
    await abiertoYALaVista(page);
  });

  test(`contraste de los textos a ${width}, con el plegado abierto`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${RUTA}${HASH}`);
    await abiertoYALaVista(page);
    const { violations } = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("el enlace lo abre el propio navegador, y a mano también se abre", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RUTA);
    // Not under <main>: without JS React leaves the page after the footer, and
    // como-predecimos.css shows it there.
    await page.locator(`.cp a[href="${HASH}"]`).first().click();
    const plegado = page.locator("details.cp-cur");
    await expect(plegado.getByText("3.386 combates")).toBeInViewport();
    await plegado.locator("summary").click();
    await expect(plegado.getByText("3.386 combates")).toBeHidden();
    await plegado.locator("summary").click();
    await expect(plegado.getByText("3.386 combates")).toBeVisible();
  });
});

// ── «¿Cómo lo calculamos?» ──────────────────────────────────────────────────

/** Inside `donde`, the link is there, goes to the page and can be tapped. */
async function comoCalculamos(page: Page, donde: Locator, que: string): Promise<void> {
  const enlace = donde.getByRole("link", { name: "¿Cómo lo calculamos?" });
  await expect(enlace, que).toHaveCount(1);
  await expect(enlace).toHaveAttribute("href", RUTA);
  await enlace.scrollIntoViewIfNeeded();
  await expect(enlace).toBeVisible();
  const caja = await enlace.boundingBox();
  expect(caja?.height ?? 0, `${que}: táctil de 44 px`).toBeGreaterThanOrEqual(44);
  expect(caja!.x, `${que}: se sale por la izquierda`).toBeGreaterThanOrEqual(0);
  expect(caja!.x + caja!.width, `${que}: se sale por la derecha`).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function quieta(page: Page): Promise<void> {
  await fakeYouTubeEmbeds(page);
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  // Never the real model.
  await page.route("**/api/predict", (route) => route.fulfill({ status: 500, json: { error: "no se debe llamar" } }));
}

for (const width of [320, 390, 1440]) {
  test(`el enlace junto a cada pronóstico del modelo a ${width}`, async ({ page, context, baseURL }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await quieta(page);

    // The event's forecasts (1105, frozen) and a fought fight with its frozen forecast.
    await page.goto("/eventos/1105");
    await comoCalculamos(page, page.locator("section#pronosticos"), "pronósticos de la velada");
    await expectNoHorizontalOverflow(page, `/eventos/1105 a ${width}`);
    await page.goto("/fights/21246");
    await expect(page.locator("#prediccion").getByRole("heading", { name: "¿Lo vimos venir?" })).toBeAttached();
    await comoCalculamos(page, page.locator("#prediccion"), "combate disputado");
    await expectNoHorizontalOverflow(page, `/fights/21246 a ${width}`);

    // /enfrentamiento, before and after the prediction the link stays by the button.
    await page.goto("/enfrentamiento?red=1489&blue=448");
    await comoCalculamos(page, page.locator(".enf .pr__go"), "enfrentamiento");
    await expectNoHorizontalOverflow(page, `/enfrentamiento a ${width}`);

    // The live room, canned: the frozen cards and the porra of a Friday, and a fight going on.
    for (const [estado, sitios] of [
      ["sin-viernes", ['section[aria-labelledby="previa-t"]', 'section[aria-labelledby="porra-t"]']],
      ["sin", ['section[aria-labelledby="revive-t"]']],
      ["combate", [".pr--mc"]],
    ] as const) {
      await context.addCookies([{ name: "en_vivo_fixture", value: estado, url: baseURL! }]);
      await page.goto("/en-vivo");
      await expect(page.locator(`[data-en-vivo-fixture="${estado}"]`), "servidor sin EN_VIVO_FIXTURE=1").toHaveCount(1);
      for (const sitio of sitios) await comoCalculamos(page, page.locator(`.dir ${sitio}`).first(), `en directo, ${estado}`);
      await expectNoHorizontalOverflow(page, `/en-vivo (${estado}) a ${width}`);
    }
  });

  test(`el enlace en un combate por disputar a ${width}: en el cara a cara y en «Quién gana»`, async ({ page, context, baseURL }) => {
    const id = await combateAnunciadoCuotas(true);
    test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas y sin pronóstico congelado");
    await context.addCookies([{ name: "previa_fixture", value: "1", url: baseURL! }]);
    await page.setViewportSize({ width, height: 900 });
    await quieta(page);
    await page.goto(`/fights/${id}`);
    await comoCalculamos(page, page.locator("section.cara [data-model-panel]"), "cara a cara");
    await comoCalculamos(page, page.locator("#prediccion"), "Quién gana");
    await expectNoHorizontalOverflow(page, `/fights/${id} a ${width}`);
  });
}

test("«Los dos, sobre los mismos combates» lleva al historial de la última velada medida", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await quieta(page);
  await page.goto(RUTA);
  const enlace = page.locator("main a.cp-ver");
  await expect(enlace).toHaveAttribute("href", /^\/eventos\/\d+#historial$/);
  await expect(enlace).toContainText("Ver los de la última velada");
  await enlace.click();
  await expect(page).toHaveURL(/\/eventos\/\d+#historial$/);
  const titulo = page.locator("#historial").getByRole("heading", { level: 2, name: "Historial de aciertos" });
  // The event streams in: it is there once the page has arrived, and it stays.
  await expect(titulo).toBeInViewport();
  const barra = await page.locator("[data-site-header]").first().evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await titulo.evaluate((el) => el.getBoundingClientRect().top), "debajo de la cabecera").toBeGreaterThanOrEqual(barra);
  // Straight by its address too (about:blank: else it would be a jump inside the same page).
  await page.goto("about:blank");
  await page.goto("/eventos/1105#historial");
  await expect(titulo).toBeInViewport();
});

test("el enlace lleva a la página, navegando dentro de la web",async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await quieta(page);
  await page.goto("/eventos/1105");
  await page.locator("#pronosticos").getByRole("link", { name: "¿Cómo lo calculamos?" }).click();
  await expect(page).toHaveURL(/\/como-predecimos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Cómo predecimos" })).toBeInViewport();
});
