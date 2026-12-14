import { expect, test as base, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// ── [c-t6] «▶ Shorts» in /en-vivo's ticker, and the broadcast never cut ─────
//
// D7 («no Shorts on the live page») is over: /en-vivo's ticker carries
// «▶ Shorts» like the home's and the fighter page's, as the mock-up's ticker
// (final/v2/directo.html:1341). It is the page the most people watch on a
// Saturday, so what this file measures is that the broadcast is never cut by
// it, in a real browser:
//   · the ticker carries «▶ Shorts» in previa, combate and terminado, at 390
//     and at 1440 px;
//   · opening the monitor WITHOUT ▶ mounts nothing of its own, and the
//     broadcast goes to its poster while it is open: the monitor hangs over
//     the broadcast's column, and YouTube's rules say nothing in front of the
//     player (review of c-t6; e2e/lo-que-tapa.spec.ts). At no moment is the
//     open monitor's box over the broadcast while it plays on its own;
//   · the monitor's ▶ plays the short as the visitor's player: the broadcast
//     goes to its poster, and there is never more than ONE YouTube iframe in
//     the page, not even for a moment (watched on every DOM change and every
//     40 ms); in Chromium AND WebKit (the owner looks on his iPhone);
//   · closing the monitor takes the short away and the broadcast comes back
//     on its own, muted;
//   · a refresh cycle of the page (refrescarDirecto, the Server Action every
//     20 s) with the short playing, that brings a NEW short in front of it
//     ([nuevo, anterior, …]), keeps the SAME short <iframe> node: the monitor
//     keeps its short by id (pick-short.ts), never by position;
//   · review of c-t6 (Codex, 9-dic): a refresh that brings an EMPTY list with
//     the monitor open closes it and frees the broadcast (before, its blocker
//     stayed up and the broadcast waited on its poster with nothing to close);
//     and a broadcast the VISITOR put on (touched inside) never plays under
//     the open monitor: it is parked, as the videos modal parks it.
//
// Needs the server started with EN_VIVO_FIXTURE=1 and UFC_SHORTS_FIXTURE=list
// (how playwright.config.ts starts its own). Every test FAILS, it does not
// skip, when the page or its shorts are not canned (openState checks both on
// the page itself, whatever the runner's variables say): a green that
// measured the real /en-vivo of a Tuesday would be a lie. No network: the
// shorts are canned («fixShort-NN», inline SVG thumbnails) and every iframe
// loads the fake YouTube of helpers.ts. The list changes between refreshes
// with the canned cookie `en_vivo_fixture_shorts` (lib/live-snapshot.ts).
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

type Motor = "chromium" | "webkit";
type State = "previa" | "combate" | "terminado";

const test = base.extend<
  { motor: Motor; contexto: BrowserContext; pagina: Page },
  { abrirWebkit: () => Promise<Browser> }
>({
  motor: ["chromium", { option: true }],
  abrirWebkit: [
    async ({ playwright }, ofrecer) => {
      const lanzado: { webkit: Browser | null } = { webkit: null };
      await ofrecer(async () => {
        lanzado.webkit ??= await playwright.webkit.launch().catch((error: unknown) => {
          throw new Error(`No arranca WebKit: instálalo con «npx playwright install webkit». (${String(error)})`);
        });
        return lanzado.webkit;
      });
      await lanzado.webkit?.close();
    },
    { scope: "worker" },
  ],
  contexto: async ({ motor, browser, abrirWebkit, baseURL }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    // Sin service worker: el de la PWA sirve el CSS viejo (CLAUDE.md, trampas).
    const contexto = await navegador.newContext({ baseURL, viewport: { width: 1440, height: 1600 }, serviceWorkers: "block" });
    await ofrecer(contexto);
    await contexto.close();
  },
  pagina: async ({ contexto, baseURL }, ofrecer) => {
    const page = await contexto.newPage();
    await page.route("**/*", (route) => {
      if (route.request().url().startsWith(baseURL ?? "http://localhost")) return route.continue();
      return route.abort();
    });
    // Last, so it wins over the catch-all for youtube-nocookie.com/embed.
    await fakeYouTubeEmbeds(page);
    await ofrecer(page);
  },
});

// Review of c-t6 (Codex, 9-dic): no skip on the runner's variables any more.
// With PLAYWRIGHT_BASE_URL and them missing, this file used to skip whole,
// although it promised to fail. Whether the server is canned is measured on
// the page (openState), and a server that is not FAILS every test.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su tamaño: basta un proyecto");
});

const WIDTHS = [
  ["móvil", 390],
  ["escritorio", 1440],
] as const;

async function setCookies(contexto: BrowserContext, baseURL: string | undefined, state: State) {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await contexto.addCookies([
    { name: "en_vivo_fixture", value: state, domain: host, path: "/" },
    // d-16: the canned video served as «En directo», so on the phone it sits
    // right under the duel (a replay closes AHORA at ≤ 600 px).
    { name: "en_vivo_fixture_senal", value: "directo", domain: host, path: "/" },
  ]);
}

/** /en-vivo in this canned state, at this width (tall: ticker AND player in view, no scroll). */
async function openState(page: Page, contexto: BrowserContext, baseURL: string | undefined, state: State, width: number) {
  await setCookies(contexto, baseURL, state);
  await page.setViewportSize({ width, height: 1600 });
  await page.goto("/en-vivo");
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    `el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «${state}»: esta prueba no mediría nada`,
  ).toHaveCount(1, { timeout: 90_000 });
  // The shorts too: the monitor's «Ver en YouTube» is in the DOM, closed.
  await expect(
    page.locator(".dir .shpop .short__yt"),
    "el servidor no sirve los shorts fijos (UFC_SHORTS_FIXTURE=list): esta prueba no mediría nada",
  ).toHaveAttribute("href", /^https:\/\/www\.youtube\.com\/shorts\/fixShort-\d\d$/, { timeout: 30_000 });
  await esperarHidratacion(page);
}

/** The canned shorts list of the NEXT render (a refresh): «vacia», «nuevo», or null for the plain list. */
async function setShortsList(contexto: BrowserContext, baseURL: string | undefined, mode: "vacia" | "nuevo" | null) {
  await contexto.clearCookies({ name: "en_vivo_fixture_shorts" });
  if (mode == null) return;
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await contexto.addCookies([{ name: "en_vivo_fixture_shorts", value: mode, domain: host, path: "/" }]);
}

const isRefreshAction = (request: { method(): string; url(): string; headers(): Record<string, string> }) =>
  request.method() === "POST" && new URL(request.url()).pathname === "/en-vivo" && Boolean(request.headers()["next-action"]);

// The bodies of the page's Server Actions, kept by the page itself: Next reads
// them as a stream and Chromium throws a streamed body away, so Playwright's
// response.text() failed 11 times out of 12 («No data found for resource»,
// 14-dic, the first time this file ran).
async function keepActionBodies(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __actionBodies: string[] };
    w.__actionBodies = [];
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const isAction = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).has("next-action");
      const response = await original(input, init);
      if (isAction) void response.clone().text().then((body) => w.__actionBodies.push(body));
      return response;
    };
  });
}

/** One refresh cycle of the page (AutoRefresh's Server Action), with the clock installed; its answer's body. */
async function refreshCycle(page: Page): Promise<string> {
  const bodies = () => page.evaluate(() => (window as unknown as { __actionBodies: string[] }).__actionBodies);
  const before = (await bodies()).length;
  const action = page.waitForResponse((response) => isRefreshAction(response.request()), { timeout: 20_000 });
  await page.clock.fastForward(21_000);
  const response = await action;
  expect(response.status()).toBe(200);
  await expect.poll(async () => (await bodies()).length, "el refresco no terminó de llegar").toBe(before + 1);
  const body = (await bodies())[before];
  await page.waitForTimeout(1_500);
  return body;
}

const shortsButton = (page: Page) => page.locator(".dir .ticker .ticker__sh");
const monitor = (page: Page) => page.getByRole("dialog", { name: "Shorts del canal oficial de la UFC" });
const playHere = (page: Page) => monitor(page).getByRole("button", { name: /^Ver: / });
const monitorPlayer = (page: Page) => page.locator(".shpop iframe");
const broadcast = (page: Page) => page.locator('[data-turn="evento"]');
const youtubeIframes = (page: Page) => page.locator('iframe[src^="https://www.youtube-nocookie.com/embed/"]');

/** The broadcast playing on its own, muted, and its <iframe> marked to check it is never recreated. */
async function broadcastPlaying(page: Page) {
  await expect(broadcast(page), "el directo no está en la página").toHaveCount(1);
  await expect(broadcast(page), "el directo no arrancó solo").toHaveAttribute("data-turn-state", "playing-auto", {
    timeout: 20_000,
  });
  const iframe = broadcast(page).locator("iframe");
  await expect(iframe).toHaveCount(1);
  const src = new URL((await iframe.getAttribute("src"))!);
  expect(src.searchParams.get("mute"), `mute=1 in ${src}`).toBe("1");
}

// Counts the YouTube iframes on EVERY DOM change (and every 40 ms): a swap
// that painted two for an instant between two checks is caught too.
async function watchIframes(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __max: number; __samples: number };
    w.__max = 0;
    w.__samples = 0;
    const count = () => {
      const all = document.querySelectorAll('iframe[src^="https://www.youtube-nocookie.com/embed/"]').length;
      w.__max = Math.max(w.__max, all);
      w.__samples += 1;
    };
    new MutationObserver(count).observe(document.body, { childList: true, subtree: true });
    window.setInterval(count, 40);
    count();
  });
}

/**
 * YouTube's rules: nothing in front of the player. While the broadcast plays,
 * on its own OR as the visitor's, the open monitor's box must not cross its
 * box (review of c-t6: at 1440 px it covered ~208x188 px of the playing
 * iframe; Codex, 9-dic: the visitor's one was never measured).
 */
async function expectNothingPlaysUnderMonitor(page: Page) {
  const state = await broadcast(page).getAttribute("data-turn-state");
  if (!state?.startsWith("playing-")) return;
  const [mon, player] = await Promise.all([monitor(page).boundingBox(), broadcast(page).boundingBox()]);
  if (!mon || !player) return;
  const crossX = Math.min(mon.x + mon.width, player.x + player.width) - Math.max(mon.x, player.x);
  const crossY = Math.min(mon.y + mon.height, player.y + player.height) - Math.max(mon.y, player.y);
  expect(
    crossX > 0 && crossY > 0,
    `el monitor abierto tapa la retransmisión sonando (${Math.round(crossX)}x${Math.round(crossY)} px)`,
  ).toBe(false);
}

async function watched(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __max: number; __samples: number };
    return { max: w.__max, samples: w.__samples };
  });
}

/** A tap in the middle of this box, as a finger: inside an iframe it is the visitor's «touch». */
async function clickCenter(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, "no hay caja que tocar").not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

// Codex, 9-dic: the geometric check only ran between steps. This one looks on
// every DOM change and every 20 ms: the largest area (px²) of the broadcast's
// <iframe> under the OPEN monitor, at any moment.
async function watchCover(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __covered: number; __coverSamples: number };
    w.__covered = 0;
    w.__coverSamples = 0;
    const look = () => {
      w.__coverSamples += 1;
      const frame = document.querySelector('[data-turn="evento"] iframe');
      const open = document.querySelector('.shpop[data-open="true"]');
      if (!frame || !open) return;
      const a = frame.getBoundingClientRect();
      const b = open.getBoundingClientRect();
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 0 && y > 0) w.__covered = Math.max(w.__covered, x * y);
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true });
    window.setInterval(look, 20);
    look();
  });
}

async function covered(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __covered: number; __coverSamples: number };
    return { area: w.__covered, samples: w.__coverSamples };
  });
}

// ── The ticker carries «▶ Shorts» in every state with a ticker ──────────────

for (const state of ["previa", "combate", "terminado"] as const) {
  for (const [name, width] of WIDTHS) {
    test(`la cinta de /en-vivo lleva ▶ Shorts · ${state} · ${name} ${width}`, async ({ pagina: page, contexto, baseURL }) => {
      test.setTimeout(120_000);
      await openState(page, contexto, baseURL, state, width);
      await expect(shortsButton(page), "la cinta no lleva «▶ Shorts»").toHaveCount(1);
      await expect(shortsButton(page)).toBeVisible();
      await expect(shortsButton(page)).toHaveAttribute("data-ready", "");
      // As the mock-up: the running text, then «▶ Shorts», then the pause.
      const order = await page.locator(".dir .ticker").evaluate((ticker) =>
        [...ticker.children].map((child) => child.className.split(" ")[0]),
      );
      expect(order.indexOf("ticker__sh")).toBeGreaterThan(order.indexOf("ticker__track"));
      expect(order.indexOf("ticker__sh")).toBeLessThan(order.indexOf("ticker__pause"));
      // The band keeps its 45 px (the skeleton's band is the same height: loading.tsx).
      const height = await page.locator(".dir .ticker").evaluate((el) => el.getBoundingClientRect().height);
      expect(Math.round(height)).toBe(45);
      // The monitor opens with the first canned short, and fits the screen.
      await shortsButton(page).click();
      await expect(monitor(page)).toBeVisible();
      await expect(monitor(page).getByRole("link", { name: /^Ver en YouTube: / })).toHaveAttribute(
        "href",
        "https://www.youtube.com/shorts/fixShort-01",
      );
      const box = await monitor(page).boundingBox();
      expect(box, "el monitor no tiene caja").not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      const scroll = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }));
      expect(scroll.sw, "scroll horizontal").toBeLessThanOrEqual(scroll.cw);
    });
  }
}

// ── The turn manager: the monitor never cuts the broadcast for good ─────────

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(`el ▶ del short y la retransmisión · ${motor}`, () => {
    test.use({ motor });

    for (const [name, width] of WIDTHS) {
      test(`${name} ${width}: abrir el monitor la pasa a póster (nada suena detrás); el ▶ pone el short, nunca 2 iframes; cerrar la devuelve, muda`, async ({
        pagina: page,
        contexto,
        baseURL,
      }) => {
        test.setTimeout(120_000);
        await openState(page, contexto, baseURL, "combate", width);
        await broadcastPlaying(page);
        await watchIframes(page);

        // Opening the monitor WITHOUT ▶ mounts nothing of its own, and the
        // broadcast waits on its poster: nothing plays behind the monitor.
        await shortsButton(page).click();
        await expect(monitor(page)).toBeVisible();
        await expect(broadcast(page), "la retransmisión sigue sonando con el monitor abierto").toHaveAttribute(
          "data-turn-state",
          "poster",
        );
        await page.waitForTimeout(1_500);
        await expect(monitorPlayer(page), "abrir el monitor montó un reproductor").toHaveCount(0);
        await expect(broadcast(page), "la retransmisión volvió con el monitor abierto").toHaveAttribute(
          "data-turn-state",
          "poster",
        );
        await expect(youtubeIframes(page)).toHaveCount(0);
        await expectNothingPlaysUnderMonitor(page);

        // ▶: the short plays in the monitor, the broadcast waits on its poster.
        await playHere(page).click();
        await expect(monitorPlayer(page)).toHaveCount(1);
        await expect(monitorPlayer(page)).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/fixShort-01\?/);
        await expect(broadcast(page)).toHaveAttribute("data-turn-state", "poster");
        await page.waitForTimeout(1_500);
        await expect(broadcast(page), "la retransmisión volvió con el short sonando").toHaveAttribute(
          "data-turn-state",
          "poster",
        );
        await expect(youtubeIframes(page)).toHaveCount(1);
        await expectNothingPlaysUnderMonitor(page);
        expect(page.context().pages(), "se abrió otra pestaña").toHaveLength(1);

        // Closing the monitor: the short goes, the broadcast comes back on its own, muted.
        await monitor(page).getByRole("button", { name: "Cerrar los shorts" }).click();
        await expect(monitor(page)).toBeHidden();
        await expect(monitorPlayer(page), "el short sigue sonando tras el monitor cerrado").toHaveCount(0);
        await broadcastPlaying(page);

        const watch = await watched(page);
        expect(watch.samples, "el vigilante de iframes no llegó a correr").toBeGreaterThan(0);
        expect(watch.max, "dos iframes de YouTube a la vez en algún momento").toBe(1);
      });
    }

    // Codex, 9-dic: a broadcast the VISITOR put on (they unmuted it: a tap
    // inside makes it theirs) used to go on playing under the open monitor at
    // 1440 px. Its blocker parks it, as the videos modal does: back to its
    // poster, and it does not come back on its own; its ▶ starts it again.
    test("escritorio 1440: la retransmisión que puso el VISITANTE no suena nunca bajo el monitor: se aparca y vuelve solo con su ▶", async ({
      pagina: page,
      contexto,
      baseURL,
    }) => {
      test.setTimeout(120_000);
      await openState(page, contexto, baseURL, "combate", 1440);
      await broadcastPlaying(page);
      // A tap inside the playing iframe: from now on it is the visitor's.
      await clickCenter(page, broadcast(page).locator("iframe"));
      await expect(broadcast(page), "el toque dentro no la hizo del visitante").toHaveAttribute(
        "data-turn-state",
        "playing-user",
      );
      await watchIframes(page);
      await watchCover(page);

      await shortsButton(page).click();
      await expect(monitor(page)).toBeVisible();
      await expect(broadcast(page), "la retransmisión del visitante sigue sonando bajo el monitor").toHaveAttribute(
        "data-turn-state",
        "poster",
      );
      await expectNothingPlaysUnderMonitor(page);
      await page.waitForTimeout(1_500);
      await expect(broadcast(page)).toHaveAttribute("data-turn-state", "poster");
      await expect(youtubeIframes(page)).toHaveCount(0);

      // Closed: parked, it does not come back on its own (as with the videos modal).
      await monitor(page).getByRole("button", { name: "Cerrar los shorts" }).click();
      await expect(monitor(page)).toBeHidden();
      await page.waitForTimeout(2_000);
      await expect(broadcast(page), "la del visitante volvió sola tras cerrar el monitor").toHaveAttribute(
        "data-turn-state",
        "poster",
      );
      // Its ▶ (the poster): theirs again.
      await clickCenter(page, broadcast(page));
      await expect(broadcast(page)).toHaveAttribute("data-turn-state", "playing-user");

      const cover = await covered(page);
      expect(cover.samples, "el vigilante del monitor no llegó a correr").toBeGreaterThan(0);
      expect(cover.area, `el monitor abierto tapó la retransmisión sonando (${Math.round(cover.area)} px²)`).toBe(0);
      expect((await watched(page)).max, "dos iframes de YouTube a la vez en algún momento").toBe(1);
      expect(page.context().pages(), "se abrió otra pestaña").toHaveLength(1);
    });
  });
}

// Codex, 9-dic (Alta): with the monitor open, a refresh that brought an empty
// list hid the button, the monitor and the short, but left the monitor «open»
// and its blocker up: the broadcast stayed on its poster for the rest of the
// night, with nothing on screen to close.
test("con el monitor abierto, un refresco con la lista VACÍA lo cierra y libera la retransmisión; cuando vuelve la lista, el monitor sigue cerrado", async ({
  pagina: page,
  contexto,
  baseURL,
}) => {
  test.setTimeout(150_000);
  await page.clock.install();
  await keepActionBodies(page);
  await openState(page, contexto, baseURL, "combate", 1440);
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);
  await broadcastPlaying(page);

  await shortsButton(page).click();
  await expect(monitor(page)).toBeVisible();
  await expect(broadcast(page)).toHaveAttribute("data-turn-state", "poster");

  await setShortsList(contexto, baseURL, "vacia");
  await refreshCycle(page);
  await expect(shortsButton(page), "la cinta sigue con «▶ Shorts» sin shorts").toHaveCount(0);
  await expect(page.locator(".shpop"), "el monitor sigue en la página sin shorts").toHaveCount(0);
  // The blocker went with it: the broadcast comes back on its own, muted.
  await broadcastPlaying(page);
  await broadcast(page).locator("iframe").evaluate((node) => node.setAttribute("data-e2e-same-node", "evento"));

  // The list comes back: «▶ Shorts» again, the monitor CLOSED, the broadcast untouched.
  await setShortsList(contexto, baseURL, null);
  await refreshCycle(page);
  await expect(shortsButton(page)).toHaveCount(1);
  await expect(shortsButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(monitor(page)).toBeHidden();
  await expect(broadcast(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await expect(
    page.locator('[data-turn="evento"] iframe[data-e2e-same-node="evento"]'),
    "volver la lista quitó la retransmisión",
  ).toHaveCount(1);
});

// Review of c-t6 (Codex, 9-dic): the refresh used to bring the SAME list, so
// the old index-based monitor passed too. Now it brings a new upload in front
// ([fixShort-00, fixShort-01, …]): a monitor that kept position 0 would jump
// to fixShort-00 and its player, keyed by the id, would be a new <iframe>.
test("un ciclo de refrescarDirecto que trae [nuevo, anterior, …] con «anterior» sonando → el mismo nodo iframe (marcado)", async ({
  pagina: page,
  contexto,
  baseURL,
}) => {
  test.setTimeout(150_000);
  await page.clock.install();
  await keepActionBodies(page);
  await openState(page, contexto, baseURL, "combate", 1440);
  // AutoRefresh is mounted (amendment 11): before that, jumping the clock jumps nothing.
  await expect(page.locator('[data-fresh="run"]')).toHaveCount(1);
  await broadcastPlaying(page);
  await watchIframes(page);

  await shortsButton(page).click();
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveCount(1);
  await expect(monitorPlayer(page)).toHaveAttribute("src", /\/embed\/fixShort-01\?/);
  await expect(broadcast(page)).toHaveAttribute("data-turn-state", "poster");
  await monitorPlayer(page).evaluate((node) => node.setAttribute("data-e2e-same-node", "short"));

  let documentLoads = 0;
  page.on("domcontentloaded", () => {
    documentLoads += 1;
  });
  // The next render brings a new short in FRONT of the one playing.
  await setShortsList(contexto, baseURL, "nuevo");
  const body = await refreshCycle(page);
  // The client got that order: the new one first, then the one playing.
  const fresh = body.indexOf("fixShort-00");
  const before = body.indexOf("fixShort-01");
  expect(fresh, "el refresco no trajo el short nuevo (¿cookie en_vivo_fixture_shorts sin modo enlatado?)").toBeGreaterThan(-1);
  expect(before, "el refresco no trajo el short que sonaba").toBeGreaterThan(-1);
  expect(fresh, "el short nuevo no llegó DELANTE del que sonaba").toBeLessThan(before);

  expect(documentLoads, "la página se volvió a cargar entera").toBe(0);
  await expect(page.locator('iframe[data-e2e-same-node="short"]'), "el <iframe> del short no es el mismo nodo").toHaveCount(1);
  await expect(monitorPlayer(page)).toHaveAttribute("src", /\/embed\/fixShort-01\?/);
  await expect(broadcast(page), "el refresco devolvió la retransmisión con el short sonando").toHaveAttribute(
    "data-turn-state",
    "poster",
  );
  const watch = await watched(page);
  expect(watch.max, "dos iframes de YouTube a la vez en algún momento").toBe(1);
});
