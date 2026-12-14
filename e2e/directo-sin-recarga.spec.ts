import { expect, test, type Page, type Request } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";
import { esperarPie } from "./pie-asentado";

// s3 · «Que un refresco fallido no recargue la página ni corte el vídeo».
//
// Before: AutoRefresh called router.refresh() every 20 s and, when that RSC
// GET failed (network down, a 504 HTML from Vercel), Next 16 fell back to a
// FULL page load: the YouTube iframe was destroyed (and offline the service
// worker served /offline). Now the refresh is a Server Action (POST with a
// `next-action` header): a failure is caught, a discreet notice says «Sin
// conexión con los datos · reintento en N s», and the page stays.
//
// What proves it: a mark on `window` and on the <iframe> node survive two
// failed cycles (abort, then a 504 HTML), the document is never loaded again,
// the notice shows, and it goes away when the network is back, with no GET rsc to
// /en-vivo at any point (critique P0-2 d: a GET after the action could bring
// the full load back).
//
// Needs the server started with EN_VIVO_FIXTURE=1 (the `combate` state is
// chosen with the cookie). The test FAILS, it does not skip, on a server
// without it: a green that measured the real /en-vivo of a Tuesday would be
// a lie. The 20/40/80 s waits are jumped with page.clock, not waited for.
// One project only: it is about the network, not about the layout.

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "s3 is about the network: one project is enough");
});

type Mode = "abort" | "504" | "ok";

function isRefreshRequest(request: Request): boolean {
  const url = new URL(request.url());
  if (url.pathname !== "/en-vivo") return false;
  const headers = request.headers();
  // A prefetch of /en-vivo (a <Link> to it in view; next-router-prefetch: 1) is not a refresh:
  // the megatest of 4-dic counted one as «a GET rsc» (trace: metadata-only prefetch, aborted
  // here, harmless). The GET this file forbids is router.refresh()'s, which never carries it.
  if (headers["next-router-prefetch"]) return false;
  return Boolean(headers["next-action"]) || headers["rsc"] === "1";
}

async function failRefreshes(page: Page, mode: () => Mode) {
  await page.route("**/en-vivo*", async (route) => {
    const request = route.request();
    if (!isRefreshRequest(request)) return route.continue();
    const current = mode();
    // A GET rsc is aborted in every mode: if anything goes back to
    // router.refresh() and its GET fails, that is the full load of before.
    if (request.method() === "GET" || current === "abort") return route.abort("failed");
    if (current === "504") {
      return route.fulfill({
        status: 504,
        contentType: "text/html",
        body: "<!doctype html><title>504</title><h1>504: GATEWAY_TIMEOUT</h1>",
      });
    }
    return route.continue();
  });
}

test("un refresco fallido no recarga la página ni corta el vídeo", async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "combate", domain: host, path: "/" }]);
  await fakeYouTubeEmbeds(page);
  await page.clock.install();

  await page.goto("/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="combate"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
  await esperarHidratacion(page);
  // AutoRefresh marks its freshness line data-fresh="run" only once mounted
  // (tanda 6b, B8 + amendment 11: the server render never says «run», and the
  // line has no «Actualizado hace N s» any more): before that, jumping the
  // clock would jump nothing.
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);

  // The broadcast takes its turn once more than half of it is in view. The
  // event's own slot by its id: another player (the ticker, «lo que cae»)
  // could mount a [data-turn] before it.
  const slot = page.locator('[data-turn="evento"]');
  await slot.scrollIntoViewIfNeeded();
  const iframe = slot.locator("iframe");
  await expect(iframe, "el directo no llegó a montarse").toHaveCount(1, { timeout: 20_000 });
  await iframe.evaluate((node) => node.setAttribute("data-e2e-same-node", "1"));
  await page.evaluate(() => {
    (window as unknown as { __sinRecarga: number }).__sinRecarga = 1;
  });

  // A real page load, not framenavigated: Playwright also fires that one for
  // same-document navigations (Next's history.replaceState after a refresh).
  let documentLoads = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });
  const url = page.url();
  const refreshes: { method: string; action: boolean }[] = [];
  page.on("request", (request) => {
    if (isRefreshRequest(request)) {
      refreshes.push({ method: request.method(), action: Boolean(request.headers()["next-action"]) });
    }
  });

  let mode: Mode = "abort";
  await failRefreshes(page, () => mode);

  const notice = page.getByRole("status").filter({ hasText: "Sin conexión con los datos" });
  const stillHere = async (label: string) => {
    expect(documentLoads, `${label}: la página se volvió a cargar entera`).toBe(0);
    expect(page.url(), `${label}: la página cambió de dirección`).toBe(url);
    expect(
      await page.evaluate(() => (window as unknown as { __sinRecarga?: number }).__sinRecarga),
      `${label}: se perdió el marcador de window (la página se recargó)`,
    ).toBe(1);
    await expect(
      page.locator('iframe[data-e2e-same-node="1"]'),
      `${label}: el <iframe> del directo no es el mismo nodo`,
    ).toHaveCount(1);
  };

  // Cycle 1: the network is down (abort).
  let next = page.waitForRequest(isRefreshRequest, { timeout: 15_000 });
  await page.clock.fastForward(21_000);
  await next;
  await page.waitForTimeout(1_500);
  await stillHere("tras el corte de red");
  await expect(notice, "no se ve el aviso de reintento").toBeVisible();
  await expect(notice).toContainText(/reintento en \d+ s/);

  // Cycle 2: Vercel answers with a 504 HTML. The wait has grown to 40 s.
  mode = "504";
  next = page.waitForRequest(isRefreshRequest, { timeout: 15_000 });
  await page.clock.fastForward(41_000);
  const response = await (await next).response();
  expect(response?.status()).toBe(504);
  await page.waitForTimeout(1_500);
  await stillHere("tras el 504");
  await expect(notice).toBeVisible();

  // The network is back (a GET rsc would still be aborted): the next cycle
  // goes through and the notice goes away, with no navigation.
  mode = "ok";
  next = page.waitForRequest(isRefreshRequest, { timeout: 15_000 });
  await page.clock.fastForward(81_000);
  const good = await (await next).response();
  expect(good?.status()).toBe(200);
  await expect(notice, "el aviso no se fue al volver la red").toHaveCount(0);
  await page.waitForTimeout(1_500);
  await stillHere("tras recuperar");

  expect(refreshes.length, "no hubo tres ciclos de refresco").toBeGreaterThanOrEqual(3);
  expect(
    refreshes.filter((one) => one.method === "GET"),
    "salió un GET rsc a /en-vivo: el refresco no fue solo por la Server Action",
  ).toEqual([]);
  expect(refreshes.every((one) => one.method === "POST" && one.action)).toBe(true);
});

// Critique P0-2 c: after a deployment, an open tab calls an action the server
// no longer knows (UnrecognizedActionError). Retrying it would say «Sin
// conexión» all night: the client falls back ONCE to the router's refresh
// (a GET rsc), which is what brings the new deployment.
test("una pestaña de un despliegue anterior vuelve una vez al refresco del router", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "combate", domain: host, path: "/" }]);
  await fakeYouTubeEmbeds(page);
  await page.clock.install();
  await page.goto("/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="combate"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
  await esperarHidratacion(page);
  // AutoRefresh marks its freshness line data-fresh="run" only once mounted
  // (tanda 6b, B8 + amendment 11: the server render never says «run», and the
  // line has no «Actualizado hace N s» any more): before that, jumping the
  // clock would jump nothing.
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);

  await page.route("**/en-vivo*", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.headers()["next-action"]) {
      return route.fulfill({
        status: 404,
        headers: { "x-nextjs-action-not-found": "1" },
        contentType: "text/plain",
        body: "Server action not found.",
      });
    }
    return route.continue();
  });

  const fallback = page.waitForRequest(
    (request) =>
      request.method() === "GET" &&
      new URL(request.url()).pathname === "/en-vivo" &&
      request.headers()["rsc"] === "1",
    { timeout: 15_000 },
  );
  await page.clock.fastForward(21_000);
  await fallback;

  // Once: the following failed cycles do not ask the router again.
  let moreGets = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && request.headers()["rsc"] === "1" && new URL(request.url()).pathname === "/en-vivo") {
      moreGets += 1;
    }
  });
  const nextPost = page.waitForRequest(
    (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]),
    { timeout: 15_000 },
  );
  await page.clock.fastForward(41_000);
  await nextPost;
  await page.waitForTimeout(1_500);
  expect(moreGets, "volvió a pedir el refresco del router más de una vez").toBe(0);
});

// Review of 14-dic [p-5]: a tap on «Volver arriba» (or any plain #… link)
// while a refresh was on its way. HashHistory gave the new history entry to the
// router with the address in it, which dispatches a router action: Next threw
// away the refresh in course and, because it had revalidated, asked for the
// page again with a GET rsc. That GET is router.refresh()'s: when it fails,
// the full page load of above. Here it always fails, as in a network hiccup.
test("«Volver arriba» con un refresco en camino: los datos llegan, sin GET rsc ni recarga, y los refrescos siguen", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  const shorts = async (mode: "vacia" | null) => {
    await context.clearCookies({ name: "en_vivo_fixture_shorts" });
    if (mode) await context.addCookies([{ name: "en_vivo_fixture_shorts", value: mode, domain: host, path: "/" }]);
  };
  await context.addCookies([{ name: "en_vivo_fixture", value: "combate", domain: host, path: "/" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fakeYouTubeEmbeds(page);
  await page.clock.install();
  await page.goto("/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="combate"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
  await esperarHidratacion(page);
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);
  // What a refresh changes on screen: the ticker's «▶ Shorts», there or not.
  const shortsButton = page.locator(".dir .ticker .ticker__sh");
  await expect(shortsButton).toHaveCount(1);

  let documentLoads = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });
  const gets: string[] = [];
  let release = () => {};
  let held: Promise<void> | null = null;
  await page.route("**/en-vivo*", async (route) => {
    const request = route.request();
    if (!isRefreshRequest(request)) return route.continue();
    if (request.method() === "GET") {
      gets.push(request.url());
      return route.abort("failed");
    }
    const answer = await route.fetch();
    await held;
    return route.fulfill({ response: answer });
  });
  const cycle = async () => {
    const asked = page.waitForRequest(isRefreshRequest, { timeout: 15_000 });
    await page.clock.fastForward(21_000);
    return asked;
  };

  const up = page.locator("footer .p3__up");
  await esperarPie(page);
  await shorts("vacia");
  held = new Promise((resolve) => (release = resolve));
  const request = await cycle();
  await up.click();
  await expect(page).toHaveURL(/\/en-vivo#main-content$/);
  await expect(page.locator("main h1").first()).toBeInViewport();
  release();
  expect((await request.response())?.status()).toBe(200);
  await expect(shortsButton, "los datos del refresco no llegaron a la página").toHaveCount(0);
  await page.waitForTimeout(1_500);
  expect(gets, "el enlace tiró el refresco en camino: Next volvió a pedir la página con un GET rsc").toEqual([]);
  expect(documentLoads, "la página se volvió a cargar entera").toBe(0);

  // The next refresh comes as always, and leaves the reader where he is now.
  held = null;
  await shorts(null);
  await page.evaluate(() => window.scrollTo({ top: 700, behavior: "instant" }));
  await cycle();
  await expect(shortsButton, "después del enlace ya no llegan los refrescos").toHaveCount(1);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY), "el refresco movió la página").toBe(700);
  expect(gets).toEqual([]);
  expect(documentLoads).toBe(0);
});
