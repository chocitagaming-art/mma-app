import { expect, test, type Locator, type Page } from "@playwright/test";

import { fakeYouTubeEmbeds, needsUfcTvLoop } from "./helpers";

// ── The players' posters: a real link, and the keyboard focus ──────────────
//
// s22, tanda 5 (29-nov): the home's short left the hero for the ticker
// («▶ Shorts», a monitor whose thumbnail is a LINK to YouTube: no player). The
// hero short's own tests here (its link without JavaScript, its 320 px link and
// own poster, its thumbnail never under 120x70, «Siguiente ›» hidden until
// React runs, Enter putting the focus in it) now measure the ticker's monitor:
// the same rules (YouTube's RMF, no dead button), the new place. UFC TV's stay.
//
// The hero short, UFC TV and the event's live broadcast show a poster (▶)
// until the turn manager mounts their <iframe> (components/playback). Two
// things fixed before shipping the shorts (BACKLOG, «Desplegar los shorts»):
//
//   (3) Without the page's JavaScript the poster was a <button> that did
//       nothing. It is now a real link to the video on YouTube; with
//       JavaScript the click is intercepted and the player mounts here.
//       Measured on 30-sep-2026 on a local build: with JavaScript OFF the
//       home, /en-vivo and the event page stay in their loading skeleton (the
//       content streams into hidden blocks that only an inline script shows:
//       BACKLOG «La portada sin JavaScript se queda en el esqueleto»), so the
//       link is in the HTML but out of sight there. Where it shows and works
//       TODAY is JavaScript on but the app's bundles not there (slow network,
//       blocked, failed): the content shows, React never runs, and the ▶ was
//       dead. Both are tested below.
//   (5) A poster started with the keyboard is replaced by the iframe, and the
//       focus fell on <body>. It now goes into the player it mounted, but only
//       for a keyboard start: a focused iframe is how the turn manager spots a
//       player the visitor touched, so an automatic mount must never get it.
//
// No network: the shorts and UFC TV are canned (UFC_SHORTS_FIXTURE=list,
// UFC_TV_FIXTURE=loop) and every iframe loads the fake YouTube of helpers.ts.
// The live broadcast depends on the real calendar (no fixture forces it): its
// poster is the same component as UFC TV's (live-embed-player.tsx), and its
// server HTML is pinned in src/lib/live-embed-callsites.test.ts.
//
// 🪤 WHETHER THE HOME SHOWS UFC TV AT ALL IS THE PRODUCTION BASE'S CALL: the
// fixture only cans YouTube, and events.live_video_id of the next event can
// switch the slot off, or pin the event's broadcast (see needsUfcTvLoop). The
// tests that need UFC TV skip then; the hero's do not depend on it.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

const FIRST_SHORT_URL = "https://www.youtube.com/shorts/fixShort-01";
const WATCH_URL = /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/;
const TV_POSTER = "Toca para ver. UFC TV · Peleas completas";

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "the viewport is set per test and the theme changes nothing here: one project is enough",
  );
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) &&
      (process.env.UFC_SHORTS_FIXTURE !== "list" || process.env.UFC_TV_FIXTURE !== "loop"),
    "con PLAYWRIGHT_BASE_URL hacen falta UFC_SHORTS_FIXTURE=list y UFC_TV_FIXTURE=loop",
  );

  await page.route("**/*", (route) => {
    if (route.request().url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return route.abort();
  });
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  // Last, so it wins over the catch-all for youtube-nocookie.
  await fakeYouTubeEmbeds(page);
});

// The hero (the section with the h1): no player may live in it any more.
const hero = (page: Page) => page.locator("section:has(h1)").first();
const shortsButton = (page: Page) => page.locator(".ticker__sh").first();
const monitor = (page: Page) => page.getByRole("dialog", { name: "Shorts del canal oficial de la UFC" });
const tv = (page: Page) => page.locator("section[data-ufc-tv] [data-turn]");
// The poster is the only thing the server renders inside the turn's box.
const posterOf = (slot: Locator) => slot.locator(":scope > a");

async function openHome(page: Page, width = 1280, height = 800) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(shortsButton(page)).toBeVisible();
}

async function focusByKeyboard(page: Page, target: Locator) {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  expect(
    await target.evaluate((el) => el === document.activeElement && el.matches(":focus-visible")),
    "the poster did not get the keyboard focus",
  ).toBe(true);
}

/** Is the focus on this slot's iframe (the player it mounted)? */
function focusIsOnPlayer(slot: Locator): Promise<boolean> {
  return slot.evaluate((el) => {
    const iframe = el.querySelector("iframe");
    return iframe !== null && document.activeElement === iframe;
  });
}

// ── (3) A real link ───────────────────────────────────────────────────────

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  async function expectNewTabLink(poster: Locator) {
    await expect(poster).toHaveAttribute("target", "_blank");
    await expect(poster).toHaveAttribute("rel", "noopener noreferrer");
    // Without JavaScript it is what it does: a link, not a button.
    expect(await poster.getAttribute("role")).toBeNull();
  }

  // The measurement of 30-sep-2026, as a note and not as an assert (it is a
  // bug of its own, and these tests must not freeze it): is the poster seen?
  async function noteIfSeen(poster: Locator, name: string) {
    const seen = await poster.isVisible();
    test.info().annotations.push({
      type: "info",
      description: `sin JavaScript el póster ${name} ${seen ? "SÍ" : "NO"} se ve (el esqueleto de loading.tsx)`,
    });
  }

  // ANTES: el póster del short del hero era un enlace a YouTube en otra pestaña.
  // AHORA el hero no tiene short: sin JavaScript no hay en él ni póster ni iframe.
  test("en el hero no hay ningún reproductor ni póster de short, tampoco sin JavaScript", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(hero(page).locator('[data-turn], iframe, [data-testid="hero-short"]')).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("el póster de UFC TV es un enlace a YouTube, en otra pestaña (hoy tapado por el esqueleto)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await needsUfcTvLoop(page);

    const poster = posterOf(tv(page));
    await expect(poster).toHaveAttribute("href", WATCH_URL);
    await expectNewTabLink(poster);
    await expect(page.locator("iframe")).toHaveCount(0);
    await noteIfSeen(poster, "de UFC TV");
  });
});

test("con JavaScript pero sin los bundles, el póster abre el vídeo en YouTube", async ({
  page,
  context,
}) => {
  // The app's bundles never arrive: the inline scripts of the streaming still
  // move the content into place, but React never hydrates it.
  await page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, (route) => route.abort());
  // YouTube itself, for the tab the link opens (a context route reaches it).
  await context.route("https://www.youtube.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>YouTube (e2e stub)</title>",
    }),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await needsUfcTvLoop(page);

  const poster = tv(page).getByRole("link", { name: TV_POSTER });
  await poster.scrollIntoViewIfNeeded();
  await expect(poster).toBeVisible();
  const href = await poster.getAttribute("href");
  expect(href).toMatch(WATCH_URL);

  const [tab] = await Promise.all([context.waitForEvent("page"), poster.click()]);
  await expect(tab).toHaveURL(href!);
  // Nothing was mounted here: without React the turn manager does not exist.
  await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("con JavaScript, el clic monta el reproductor aquí, del primer vídeo del enlace", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await needsUfcTvLoop(page);
  const slot = tv(page);
  await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
  // Hydrated: the click plays here, so it is announced as a button now.
  const poster = slot.getByRole("button", { name: /^Toca para reproducir\. UFC TV · Peleas completas$/ });
  await expect(poster).toBeVisible();
  const watch = WATCH_URL.exec((await poster.getAttribute("href")) ?? "");
  expect(watch, "the poster lost its link to YouTube").not.toBeNull();

  let opened = false;
  context.on("page", () => {
    opened = true;
  });
  await poster.click();
  await expect(slot).toHaveAttribute("data-turn-state", "playing-user");
  // The same video the link opens is the first of the loop's iframe.
  const src = await slot.locator("iframe").getAttribute("src");
  expect(new URL(src!).pathname).toBe(`/embed/${watch![1]}`);
  await page.waitForTimeout(300);
  expect(opened, "the click opened YouTube as well as playing here").toBe(false);
});

// ── The Shorts' thumbnail: never under 120x70, a link to YouTube ─────────
//
// YouTube's RMF: «Any YouTube thumbnail that initiates a playback must be at
// least 120 pixels wide and 70 pixels tall». ANTES se medía la miniatura del
// hero (y bajo 340 px, nuestro póster con «Ver en YouTube»). AHORA la miniatura
// es la del monitor de la cinta, entera (no se recorta). Desde sh-1 (1-dic) su
// ▶ reproduce el short AHÍ MISMO, y el enlace «Ver en YouTube» de debajo lo
// abre en YouTube en otra pestaña, a cualquier ancho.

test("la miniatura de los Shorts mide al menos 120x70 de 320 a 1280 px, y «Ver en YouTube» abre el short allí", async ({
  page,
  context,
}) => {
  await context.route("https://www.youtube.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>YouTube (e2e stub)</title>",
    }),
  );
  const sizes: string[] = [];
  for (const width of [320, 360, 390, 768, 1024, 1280]) {
    await openHome(page, width, 800);
    await shortsButton(page).click();
    const enlace = monitor(page).getByRole("link", { name: /^Ver en YouTube: / });
    await expect(enlace, `${width} px: no monitor`).toBeVisible();
    await expect(enlace).toHaveAttribute("href", FIRST_SHORT_URL);
    const box = await monitor(page).locator("img.shpop__img").boundingBox();
    expect(box, `${width} px: no thumbnail box`).not.toBeNull();
    sizes.push(`${width}:${Math.round(box!.width)}x${Math.round(box!.height)}`);
    expect(box!.width, `${width} px: ${box!.width} wide`).toBeGreaterThanOrEqual(120);
    expect(box!.height, `${width} px: ${box!.height} high`).toBeGreaterThanOrEqual(70);
  }
  test.info().annotations.push({ type: "info", description: `miniatura: ${sizes.join(" · ")}` });
  const enlace = monitor(page).getByRole("link", { name: /^Ver en YouTube: / });
  await expect(enlace).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([context.waitForEvent("page", { timeout: 20_000 }), enlace.click()]);
  await expect(tab).toHaveURL(FIRST_SHORT_URL);
  await expect(page.locator("iframe")).toHaveCount(0);
});

// «▶ Shorts» is a plain button that only React understands: without the
// app's bundles it would be a dead button. ANTES lo era «Siguiente ›» del hero;
// AHORA, el botón de la cinta: hasta que React corre no se enseña (visibility:
// hidden, guarda su sitio y sale del orden del tabulador).
test("con JavaScript pero sin los bundles, «▶ Shorts» no se enseña: sería un botón muerto", async ({ page }) => {
  await page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
  const boton = page.locator(".ticker__sh");
  await expect(boton).toHaveCount(1);
  await expect(boton).toBeHidden();
});

test("con JavaScript, «▶ Shorts» se enseña en cuanto React corre", async ({ page }) => {
  await openHome(page);
  await expect(shortsButton(page)).toBeVisible();
  await expect(shortsButton(page)).toHaveAccessibleName(/Shorts/);
});

// ── (5) The keyboard focus ────────────────────────────────────────────────

for (const key of ["Enter", "Space"] as const) {
  test(`${key} en el póster de UFC TV: el foco entra en el reproductor que monta`, async ({
    page,
  }) => {
    // Reduced motion: nothing starts on its own, so the poster waits for us.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openHome(page);
    await needsUfcTvLoop(page);
    const slot = tv(page);
    await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const poster = slot.getByRole("button", { name: /^Toca para reproducir\. UFC TV/ });

    let opened = false;
    page.context().on("page", () => {
      opened = true;
    });
    await focusByKeyboard(page, poster);
    await page.keyboard.press(key);
    await expect(slot).toHaveAttribute("data-turn-state", "playing-user");
    await expect.poll(() => focusIsOnPlayer(slot), { message: "the focus is not on the player" }).toBe(true);
    // A keyboard start is not a trip to YouTube as well.
    await page.waitForTimeout(300);
    expect(opened, `${key} opened YouTube as well as playing here`).toBe(false);
  });
}

test("con el ratón el foco no se mueve al reproductor", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await needsUfcTvLoop(page);
  const slot = tv(page);
  await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));

  await slot.getByRole("button", { name: /^Toca para reproducir\. UFC TV/ }).click();
  await expect(slot).toHaveAttribute("data-turn-state", "playing-user");
  await page.waitForTimeout(300);
  expect(await focusIsOnPlayer(slot), "a mouse start moved the focus into the player").toBe(false);
});

// The poster is replaced by the iframe when the player mounts. With the
// keyboard focus on UFC TV's poster, an AUTOMATIC mount dropped the focus on
// <body> (in main those players were iframes from the start). Now nothing
// starts on its own while the focus is inside its box; when it leaves, it does.
test("con el foco del teclado en el póster de UFC TV, no arranca solo; al salir el foco, sí", async ({
  page,
}) => {
  await openHome(page, 1280, 600);
  await needsUfcTvLoop(page);
  const slot = tv(page);
  const poster = slot.getByRole("button", { name: TV_POSTER });
  // Below the fold at the top: nothing of it is seen yet.
  expect(await slot.evaluate((el) => el.getBoundingClientRect().top >= window.innerHeight)).toBe(true);

  // Tab to it: the browser brings it into view.
  await poster.evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  expect(
    await poster.evaluate((el) => el === document.activeElement && el.matches(":focus-visible")),
    "the poster did not get the keyboard focus",
  ).toBe(true);
  // Well over half of it in view (the header band aside), well over 400 ms.
  await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1_200);
  await expect(slot).toHaveAttribute("data-turn-state", "poster");
  await expect(slot.locator("iframe")).toHaveCount(0);
  expect(
    await poster.evaluate((el) => el === document.activeElement),
    "the focus left the poster (on <body>?)",
  ).toBe(true);

  // Tab out: the focus is somewhere else, and UFC TV starts on its own.
  await page.keyboard.press("Tab");
  await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(slot).toHaveAttribute("data-turn-state", "playing-auto");
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  expect(await focusIsOnPlayer(slot), "an automatic mount took the focus").toBe(false);
});

test("un montaje automático nunca se lleva el foco", async ({ page }) => {
  await openHome(page);
  await needsUfcTvLoop(page);
  // Nothing plays at the top (the hero has no player); UFC TV waits below the
  // fold. The focus sits on the ticker's «▶ Shorts» (s22, tanda 5: before, on
  // the hero's «Siguiente ›»), which is only focused.
  await expect(hero(page).locator("iframe")).toHaveCount(0);
  const next = shortsButton(page);
  await next.focus();

  // A scroll (not the keyboard) brings UFC TV in: an automatic mount.
  await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await page.waitForTimeout(300);
  expect(await next.evaluate((el) => el === document.activeElement)).toBe(true);
  expect(await focusIsOnPlayer(tv(page))).toBe(false);
});
