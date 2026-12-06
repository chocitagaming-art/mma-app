import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds, needsUfcTvLoop, whyNoUfcTvLoop } from "./helpers";

// ── The home's shorts and the turn manager, in a real browser ──────────────
//
// s22, tanda 5 (29-nov, final/v2/portada.html; decision 1 of 27-nov): the
// short LEFT the hero. The shorts are the ticker's «▶ Shorts» (a monitor with
// a LINK to YouTube, no player of its own), at every width. What is below
// about the hero's poster, its ▶ and «Siguiente ›» is history: the tests that
// measured it now measure the ticker, and those about the hero's short making
// way for UFC TV went with it. UFC TV's own rules stay as they were.
//
// Before:
// The owner's decision of 30-sep-2026 (night): the hero short NEVER starts on
// its own. The hero shows the poster of the most recent short; a short plays
// only when the visitor taps its ▶ or «Siguiente ›», and when it ends no other
// one starts (its poster shows the next short). UFC TV and the event's live
// broadcast still start on their own when they are seen, and make way when
// the visitor puts a short on: one player at a time. Since 21-oct-2026 (the
// owner) it also goes the other way: scrolled down to UFC TV, the visitor's
// short makes way, and its poster shows that same short (here, and with the
// mouse wheel in Chromium and WebKit in e2e/short-cede.spec.ts).
//
// The rules are unit-tested in src/lib/playback-turn.test.ts and
// src/components/playback/turn-controller.test.ts; this is the other half:
// that the SERVED home page, with its real header, grid and streaming, keeps
// them (YouTube RMF and Developer Policies, DECISIONS.md 29-sep-2026):
//   · scrolling in jumps, at five viewports: the hero never mounts anything on
//     its own; never two autoplaying iframes at once (also watched between
//     stops), never an AUTOMATIC one with half or less in view below the
//     sticky header, never one under 200x200; and UFC TV does start alone;
//   · the ▶ plays the poster's short, «Siguiente ›» the one after the last
//     one played, and a short that ends untouched goes back to the poster of
//     the next one, which «Siguiente ›» plays too (none is skipped); one the
//     visitor touched INSIDE stays at its end;
//   · the ▶ works during the hero's entrance, with the headline's font still
//     on its way (until 30-sep-2026 it did nothing then);
//   · UFC TV makes way when the visitor puts a short on, and starts on its own
//     again when that short ends untouched, if it is seen, or as soon as the
//     visitor scrolls the short out of view and UFC TV into it (21-oct-2026);
//     on a tall screen, with the short still in view, it waits;
//   · a hidden tab, a pagehide (the back/forward cache) and the mobile menu
//     take away the AUTOMATIC player only: what the visitor chose (a tap on a
//     poster, or inside a player) stays, also out of view as in PiP while
//     nothing automatic is seen, and nothing starts on its own meanwhile
//     (DECISIONS.md, 30-sep-2026);
//   · prefers-reduced-motion: only posters, until a tap.
//
// No network: the shorts are canned (UFC_SHORTS_FIXTURE=list, ids
// «fixShort-NN», fixShort-01 lasts 15 s) and so is UFC TV (UFC_TV_FIXTURE=
// loop); every iframe loads the fake YouTube of e2e/helpers.ts. The live strip
// depends on the real calendar and is switched off. 🪤 Whether the home shows
// UFC TV at all is the PRODUCTION base's call. The tests ABOUT UFC TV skip,
// with the reason, when it does not (needsUfcTvLoop). The ones about the hero
// run all the same and leave out only UFC TV's own checks, with a «sin UFC
// TV» note in the report (whyNoUfcTvLoop): until 30-sep-2026 the whole scroll
// check of the hero skipped the week the owner pinned the event's broadcast.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

const FIRST_SHORT = "fixShort-01";
const SECOND_SHORT = "fixShort-02";
const THIRD_SHORT = "fixShort-03";

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "each test sets its own viewport and the theme changes nothing here: one project is enough",
  );
  // An external server (PLAYWRIGHT_BASE_URL) only counts when it was started
  // with the fixtures and Playwright is told so with the same variables; the
  // «fixShort-» and data-ufc-tv checks below still catch a lie.
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) &&
      (process.env.UFC_SHORTS_FIXTURE !== "list" || process.env.UFC_TV_FIXTURE !== "loop"),
    "con PLAYWRIGHT_BASE_URL hacen falta UFC_SHORTS_FIXTURE=list y UFC_TV_FIXTURE=loop",
  );

  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return route.abort();
  });
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  // Last, so it wins over the catch-all for youtube-nocookie.
  await fakeYouTubeEmbeds(page);
});

// The hero (the section with the h1): no player may live in it any more.
const heroPlayers = (page: Page) =>
  page.locator("section:has(h1)").first().locator('[data-turn], iframe, [data-testid="hero-short"]');
const tv = (page: Page) => page.locator("section[data-ufc-tv] [data-turn]");
const autoplaying = (page: Page) => page.locator('iframe[src*="autoplay=1"]');
// The ticker's «▶ Shorts» and the monitor it opens.
const shortsButton = (page: Page) => page.locator("main .ticker__sh, .ticker__sh").first();
const monitor = (page: Page) => page.getByRole("dialog", { name: "Shorts del canal oficial de la UFC" });

/** Load the home page at this size and wait for the ticker's «▶ Shorts» (hydrated). */
async function openHome(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(shortsButton(page)).toBeVisible();
  await esperarHidratacion(page);
}

/**
 * Whether UFC TV loops in the home's slot. When it does not (the production
 * base's call), the report says why, «sin UFC TV», and the test goes on
 * without UFC TV's own checks: what it says of the hero is still checked.
 */
async function ufcTvLoops(page: Page): Promise<boolean> {
  const why = await whyNoUfcTvLoop(page);
  if (why) test.info().annotations.push({ type: "sin UFC TV", description: why });
  return why === null;
}

// Counts autoplaying iframes, and the hero's, on EVERY DOM change (and every
// 40 ms), so a player mounted for a moment between two checks is caught too.
async function watchIframes(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __maxIframes: number; __heroIframes: number; __samples: number };
    w.__maxIframes = 0;
    w.__heroIframes = 0;
    w.__samples = 0;
    const count = () => {
      const n = document.querySelectorAll('iframe[src*="autoplay=1"]').length;
      const inHero = document.querySelectorAll('section:has(h1) iframe').length;
      w.__maxIframes = Math.max(w.__maxIframes, n);
      w.__heroIframes = Math.max(w.__heroIframes, inHero);
      w.__samples += 1;
    };
    new MutationObserver(count).observe(document.body, { childList: true, subtree: true });
    window.setInterval(count, 40);
    count();
  });
}

async function watched(page: Page): Promise<{ max: number; hero: number; samples: number }> {
  return page.evaluate(() => {
    const w = window as unknown as { __maxIframes: number; __heroIframes: number; __samples: number };
    return { max: w.__maxIframes, hero: w.__heroIframes, samples: w.__samples };
  });
}

// The hidden tab, as the browser reports it: headless Chromium keeps every tab
// "visible", so the property is overridden and the real event is dispatched to
// the provider's real listener (playback-turn-provider.tsx).
async function setTabHidden(page: Page, hidden: boolean) {
  await page.evaluate((isHidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (isHidden ? "hidden" : "visible"),
    });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

// The page going into the back/forward cache and coming back as it was
// (persisted: true), dispatched to the provider's real listeners. Playwright's
// Chromium runs without that cache, so a real round trip cannot be made here.
async function pageTransition(page: Page, type: "pagehide" | "pageshow") {
  await page.evaluate((name) => {
    window.dispatchEvent(new PageTransitionEvent(name, { persisted: true }));
  }, type);
}

async function clickCenter(locator: Locator, page: Page) {
  const box = await locator.boundingBox();
  expect(box, "no box to click").not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

// Marks the slot's current <iframe>. A remount is a NEW iframe (TurnSlot keys
// it on mountCount), so a marked one still there means it was never removed:
// the video, its sound or its PiP window went on.
async function markIframe(slot: Locator) {
  await slot.locator("iframe").evaluate((el) => el.setAttribute("data-e2e-mark", "same"));
}

function markedIframe(slot: Locator) {
  return slot.locator('iframe[data-e2e-mark="same"]');
}

// ── Scrolling in jumps (maqueta-shorts/pruebas/saltos.js) ──────────────────

const VIEWPORTS: [number, number][] = [
  [1440, 900],
  [1280, 800],
  [820, 1180],
  [390, 844],
  [360, 800],
];

type Stop = {
  y: number;
  frames: { turn: string | null; state: string | null; visible: number; ratio: number; w: number; h: number }[];
};

for (const [width, height] of VIEWPORTS) {
  // s22, tanda 5. ANTES: «el short del hero nunca arranca solo» (además del
  // resto) y, al final, se pulsaba el póster del hero para ver que el
  // vigilante sí lo contaba. AHORA no hay short en el hero: los shorts van en
  // la cinta («▶ Shorts», un monitor con un ENLACE a YouTube, sin
  // reproductor). Se mide lo mismo de UFC TV, que en el hero no hay NINGÚN
  // reproductor, y que abrir los Shorts no monta ninguno.
  test(`a saltos a ${width}x${height}: en el hero no hay vídeo; UFC TV arranca solo, con más de la mitad a la vista; uno a la vez, nunca bajo 200x200`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openHome(page, width, height);
    const tvLoops = await ufcTvLoops(page);
    await watchIframes(page);
    await page.waitForTimeout(1_500);
    await expect(heroPlayers(page), "un reproductor en el hero").toHaveCount(0);

    const maxScroll = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    const step = Math.round(height * 0.37);
    const stops: number[] = [];
    for (let y = 0; y <= maxScroll; y += step) stops.push(y);
    stops.push(maxScroll);
    for (let y = maxScroll - Math.round(step / 2); y >= 0; y -= step) stops.push(y);
    stops.push(0);

    const violations: string[] = [];
    const seen = new Set<string>();
    let autoStops = 0;
    for (const y of stops) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(800);
      const stop: Stop = await page.evaluate((top) => {
        const header = document.querySelector("header")!.getBoundingClientRect();
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const frames = [...document.querySelectorAll<HTMLIFrameElement>('iframe[src*="autoplay=1"]')];
        return {
          y: top,
          frames: frames.map((f) => {
            const slot = f.closest<HTMLElement>("[data-turn]");
            const box = (slot ?? f).getBoundingClientRect();
            const visTop = Math.max(box.top, Math.max(0, header.bottom));
            const visBottom = Math.min(box.bottom, vh);
            const visLeft = Math.max(box.left, 0);
            const visRight = Math.min(box.right, vw);
            const visible =
              (Math.max(0, visBottom - visTop) * Math.max(0, visRight - visLeft)) /
              (box.width * box.height);
            const r = f.getBoundingClientRect();
            return {
              turn: slot?.dataset.turn ?? null,
              state: slot?.dataset.turnState ?? null,
              visible: Math.round(visible * 1000) / 1000,
              // Unrounded, for the rule: 0.50008 is «more than half» (the page is right)
              // but rounds to 0.5 (7-dic, 360x800, a stop landing on the edge).
              ratio: visible,
              w: r.width,
              h: r.height,
            };
          }),
        };
      }, y);

      if (stop.frames.length > 1) violations.push(`y=${y}: ${stop.frames.length} iframes a la vez`);
      for (const f of stop.frames) {
        seen.add(`${f.turn}:${f.state}`);
        if (f.turn == null) violations.push(`y=${y}: un iframe con autoplay fuera del turnero`);
        if (f.turn === "hero") violations.push(`y=${y}: un short montado en el hero`);
        if (f.w < 200 || f.h < 200) {
          violations.push(`y=${y}: ${f.turn} montado a ${f.w}x${f.h}, menos de 200x200`);
        }
        if (f.state === "playing-auto") {
          autoStops += 1;
          if (f.ratio <= 0.5) {
            violations.push(`y=${y}: ${f.turn} automático con solo ${f.visible} a la vista`);
          }
        }
      }
    }

    const watch = await watched(page);
    test.info().annotations.push({
      type: "info",
      description:
        `${width}x${height}: ${stops.length} paradas, ${autoStops} con automático, ` +
        `vistos ${[...seen].join(", ") || "ninguno"}, vigilante ${watch.max} máx y ` +
        `${watch.hero} del hero en ${watch.samples} muestras`,
    });
    expect(violations, violations.join("\n")).toEqual([]);
    expect(watch.samples, "the iframe watcher never ran").toBeGreaterThan(0);
    expect(watch.max, "two autoplaying iframes at once between two stops").toBeLessThanOrEqual(1);
    expect(watch.hero, "a player in the hero between two stops").toBe(0);
    if (tvLoops) {
      expect(autoStops, "no automatic player at any stop").toBeGreaterThan(0);
      expect([...seen], "UFC TV never played on its own").toContain("tv-bucle:playing-auto");
    }
    // Opening the ticker's Shorts mounts no player either.
    await page.evaluate(() => window.scrollTo(0, 0));
    await shortsButton(page).click();
    await expect(monitor(page)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect((await watched(page)).hero, "the Shorts mounted a player in the hero").toBe(0);
    await expect(monitor(page).locator("iframe")).toHaveCount(0);
  });
}

// ── The ticker's «▶ Shorts» (components/broadcast/ticker-shorts.tsx) ───────
//
// s22, tanda 5. ANTES, aquí: el póster del short del hero, su ▶, «Siguiente ›»,
// el fin de un short (vuelve al póster del siguiente), el short tocado por
// dentro, el que sigue fuera de la vista como PiP y el ▶ durante la entrada
// del hero. AHORA el short no tiene reproductor propio en la portada: el
// botón de la cinta abre un monitor con la miniatura ENTERA del short, que es
// un enlace a YouTube en otra pestaña, y «Siguiente» cambia de short. Nunca
// arranca nada.

test("movil-shorts: a 390 el «▶ Shorts» de la cinta sustituye al vídeo de al lado del titular", async ({ page }) => {
  await openHome(page, 390, 844);
  await watchIframes(page);
  await expect(shortsButton(page)).toBeVisible();
  // In the first screen, above the hero, and nothing playable next to the h1.
  const caja = await shortsButton(page).boundingBox();
  expect(caja, "el botón no tiene caja").not.toBeNull();
  expect(caja!.y + caja!.height, "«▶ Shorts» fuera de la primera pantalla").toBeLessThanOrEqual(844);
  expect(Math.min(caja!.width, caja!.height), "«▶ Shorts» más pequeño que 32 px").toBeGreaterThanOrEqual(32);
  await expect(heroPlayers(page)).toHaveCount(0);
  await expect(page.getByTestId("hero-short")).toHaveCount(0);
  await page.waitForTimeout(2_000);
  expect((await watched(page)).hero, "a player in the hero").toBe(0);
});

test("pulsar «▶ Shorts» abre el monitor con el short más reciente: un enlace a YouTube en otra pestaña, sin reproductor", async ({
  page,
}) => {
  await openHome(page, 1280, 800);
  await watchIframes(page);
  await expect(monitor(page)).toBeHidden();
  await shortsButton(page).click();
  await expect(shortsButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(monitor(page)).toBeVisible();
  const enlace = monitor(page).getByRole("link", { name: /^Ver en YouTube: / });
  await expect(enlace).toHaveAttribute("href", `https://www.youtube.com/shorts/${FIRST_SHORT}`);
  await expect(enlace).toHaveAttribute("target", "_blank");
  await page.waitForTimeout(1_500);
  await expect(monitor(page).locator("iframe")).toHaveCount(0);
  expect((await watched(page)).max, "something started on its own").toBeLessThanOrEqual(1);
});

test("«Siguiente» enseña el short siguiente, y Escape cierra el monitor y devuelve el foco al botón", async ({ page }) => {
  await openHome(page, 1280, 800);
  await shortsButton(page).click();
  const enlace = monitor(page).getByRole("link", { name: /^Ver en YouTube: / });
  await expect(enlace).toHaveAttribute("href", `https://www.youtube.com/shorts/${FIRST_SHORT}`);
  await monitor(page).getByRole("button", { name: /Siguiente/ }).click();
  await expect(enlace).toHaveAttribute("href", `https://www.youtube.com/shorts/${SECOND_SHORT}`);
  await monitor(page).getByRole("button", { name: /Siguiente/ }).click();
  await expect(enlace).toHaveAttribute("href", `https://www.youtube.com/shorts/${THIRD_SHORT}`);
  await page.keyboard.press("Escape");
  await expect(monitor(page)).toBeHidden();
  await expect(shortsButton(page)).toBeFocused();
  // And the ✕ closes it too.
  await shortsButton(page).click();
  await monitor(page).getByRole("button", { name: "Cerrar los shorts" }).click();
  await expect(monitor(page)).toBeHidden();
  await expect(shortsButton(page)).toBeFocused();
});

// ── sh-1 (the owner, 1-dic-2026): the short plays HERE ──────────────────────
//
// «me gustaría que al pinchar a ver el vídeo se vea directamente en la página,
// no te lleve a una página independiente de YouTube». The monitor's ▶ mounts
// the short in the monitor itself, as the VISITOR's player of the turn manager
// (one at a time: whatever else was playing makes way). Opening the monitor
// still mounts nothing, and a small «Ver en YouTube» link stays for whoever
// wants the short there.

const playHere = (page: Page) => monitor(page).getByRole("button", { name: /^Ver: / });
const monitorPlayer = (page: Page) => monitor(page).locator("iframe");

test("sh-1: el ▶ del monitor reproduce el short ahí mismo, sin abrir otra pestaña", async ({ page }) => {
  await openHome(page, 1280, 800);
  await shortsButton(page).click();
  await expect(monitorPlayer(page)).toHaveCount(0);
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveCount(1);
  await expect(monitorPlayer(page)).toHaveAttribute("src", new RegExp(`youtube-nocookie\\.com/embed/${FIRST_SHORT}\\?`));
  // Big enough for the turn manager (200x200) and still a vertical short.
  const box = await monitorPlayer(page).boundingBox();
  expect(box, "the player has no box").not.toBeNull();
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(200);
  expect(box!.height, "the short is not vertical").toBeGreaterThan(box!.width);
  expect(page.context().pages(), "a new tab opened").toHaveLength(1);
});

test("sh-1: «Siguiente» deja el póster del short siguiente, y cerrar el monitor quita el reproductor", async ({ page }) => {
  await openHome(page, 1280, 800);
  await shortsButton(page).click();
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveCount(1);
  await monitor(page).getByRole("button", { name: /Siguiente/ }).click();
  await expect(monitorPlayer(page)).toHaveCount(0);
  await expect(monitor(page).getByRole("link", { name: /^Ver en YouTube: / })).toHaveAttribute(
    "href",
    `https://www.youtube.com/shorts/${SECOND_SHORT}`,
  );
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveAttribute("src", new RegExp(`/embed/${SECOND_SHORT}\\?`));
  await page.keyboard.press("Escape");
  await expect(monitor(page)).toBeHidden();
  await expect(page.locator(".shpop iframe"), "the short kept playing behind the closed monitor").toHaveCount(0);
});

// The narrowest phone: the monitor hangs from the ticker (absolute, 260 px
// wide), so it must still fit the screen, play at the 200x200 minimum (or the
// turn manager answers "too-small" and the ▶ only opens YouTube) and never
// push the page sideways.
test("sh-1: a 360 px el short se reproduce dentro y cabe", async ({ page }) => {
  await openHome(page, 360, 800);
  await shortsButton(page).click();
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveCount(1);
  const player = await monitorPlayer(page).boundingBox();
  const box = await monitor(page).boundingBox();
  expect(player, "the player has no box").not.toBeNull();
  expect(box, "the monitor has no box").not.toBeNull();
  expect(Math.min(player!.width, player!.height), "player under 200x200").toBeGreaterThanOrEqual(200);
  expect(box!.x, "the monitor sticks out on the left").toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, "the monitor sticks out on the right").toBeLessThanOrEqual(360);
  expect(box!.y + box!.height, "the monitor goes below the first screen").toBeLessThanOrEqual(800);
  const scroll = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(scroll.sw, "horizontal scroll").toBeLessThanOrEqual(scroll.cw);
  expect(page.context().pages(), "a new tab opened").toHaveLength(1);
});

/**
 * The home on a screen tall enough to see the ticker's «▶ Shorts» AND UFC TV
 * at once, without scrolling. Until 1-dic-2026 UFC TV sat under the hero and
 * 1280x2400 was enough; since d-1 (final/v2/portada.html §6) it closes the
 * news section, ~4.000 px down, so the height is measured, not fixed.
 */
async function openHomeWithTvInView(page: Page) {
  await openHome(page, 1280, 2400);
  const block = page.locator("section[data-ufc-tv]");
  if ((await block.count()) === 0) return; // needsUfcTvLoop says why next
  await expect(block).toBeVisible();
  const bottom = await block.evaluate((el) => Math.ceil(el.getBoundingClientRect().bottom + window.scrollY));
  await page.setViewportSize({ width: 1280, height: Math.max(2400, bottom + 200) });
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("sh-1: con UFC TV sonando solo, el ▶ del short le quita el turno: nunca dos a la vez", async ({ page }) => {
  test.setTimeout(90_000);
  await openHomeWithTvInView(page);
  await needsUfcTvLoop(page);
  await watchIframes(page);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await shortsButton(page).click();
  await playHere(page).click();
  await expect(monitorPlayer(page)).toHaveCount(1);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
  await page.waitForTimeout(1_500);
  await expect(tv(page), "UFC TV came back while the short played").toHaveAttribute("data-turn-state", "poster");
  expect((await watched(page)).max, "two autoplaying iframes at once").toBeLessThanOrEqual(1);
});

// ── UFC TV: one at a time ───────────────────────────────────────────────────
//
// UFC TV and the event's live broadcast are the same player
// (live-embed-player.tsx), so UFC TV stands for the Saturday broadcast here.
// s22, tanda 5: the halves about the hero's short (it made way for UFC TV and
// back, on a tall screen it waited) went with the short; what is UFC TV's own
// stays.

test("UFC TV arranca solo cuando se ve, y abrir los Shorts de la cinta no lo quita", async ({ page }) => {
  test.setTimeout(90_000);
  await openHomeWithTvInView(page);
  await needsUfcTvLoop(page);
  await watchIframes(page);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await markIframe(tv(page));
  // The ticker's monitor is a link, not a player: UFC TV keeps the turn.
  await shortsButton(page).click();
  await expect(monitor(page)).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(markedIframe(tv(page))).toHaveCount(1);
  await expect(autoplaying(page)).toHaveCount(1);
  expect((await watched(page)).max, "two autoplaying iframes at once").toBeLessThanOrEqual(1);
});

test("UFC TV tocado por dentro es del visitante: sigue con la pestaña oculta y fuera de la vista", async ({
  page,
}) => {
  await openHome(page, 1280, 800);
  await needsUfcTvLoop(page);
  await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await clickCenter(tv(page).locator("iframe"), page);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-user");
  await markIframe(tv(page));

  await setTabHidden(page, true);
  await page.waitForTimeout(1_500);
  await expect(markedIframe(tv(page))).toHaveCount(1);
  await setTabHidden(page, false);

  // Back to the top: UFC TV out of view, and still the same iframe.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1_500);
  await expect(markedIframe(tv(page))).toHaveCount(1);
  await expect(autoplaying(page)).toHaveCount(1);
});

// ── The hidden tab and the back/forward cache ──────────────────────────────
//
// What goes is the AUTOMATIC player; what the visitor put on stays. Two
// tests, so the visitor's half does not skip when the base leaves UFC TV out.

test("la pestaña oculta quita UFC TV (automático), que vuelve solo", async ({ page }) => {
  await openHome(page, 1280, 800);
  await needsUfcTvLoop(page);
  await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await setTabHidden(page, true);
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
  await setTabHidden(page, false);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
});


// A pagehide that is not a real unload: the page goes into the back/forward
// cache and may come back as it was. It is a hidden tab and nothing more.
test("un pagehide hacia la caché de atrás/adelante solo quita el automático: UFC TV tocado por dentro sigue, el mismo iframe", async ({
  page,
}) => {
  await openHome(page, 1280, 800);
  await needsUfcTvLoop(page);
  await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");

  // Automatic: gone on pagehide, back on its own on pageshow.
  await pageTransition(page, "pagehide");
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
  await pageTransition(page, "pageshow");
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");

  // Touched inside: the same iframe through pagehide and pageshow.
  await clickCenter(tv(page).locator("iframe"), page);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-user");
  await markIframe(tv(page));
  await pageTransition(page, "pagehide");
  await page.waitForTimeout(1_500);
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-user");
  await expect(markedIframe(tv(page))).toHaveCount(1);
  await pageTransition(page, "pageshow");
  await page.waitForTimeout(1_000);
  await expect(markedIframe(tv(page))).toHaveCount(1);
  await expect(autoplaying(page)).toHaveCount(1);
});

// ── The mobile menu (site-header.tsx, a blocker of the turn manager) ───────
//
// The same split: the open menu takes the automatic player away, and leaves
// what the visitor put on.

// By aria-controls: its name goes from «Abrir menú» to «Cerrar menú».
const hamburger = (page: Page) => page.locator('button[aria-controls="mobile-nav"]');
const mobileMenu = (page: Page) => page.locator("#mobile-nav");

test("a 390 px, el menú móvil quita UFC TV (automático), que vuelve al cerrarlo", async ({ page }) => {
  await openHome(page, 390, 844);
  await needsUfcTvLoop(page);
  const menu = mobileMenu(page);
  await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
  await hamburger(page).click();
  await expect(menu).toBeVisible();
  await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
  await expect(page.locator("iframe")).toHaveCount(0);
  await hamburger(page).click();
  await expect(menu).toBeHidden();
  await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-auto");
});


// ── prefers-reduced-motion ─────────────────────────────────────────────────

// s22, tanda 5. ANTES: también el póster del short del hero, que al tocarlo
// sonaba. AHORA en el hero no hay vídeo: con menos movimiento nada arranca solo
// en toda la página, y tocar el póster de UFC TV es el play del visitante.
test("con menos movimiento solo hay pósters, hasta que el visitante toca", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page, 1280, 800);
  const tvLoops = await ufcTvLoops(page);
  await watchIframes(page);

  // Down the whole page and back: nothing ever starts on its own.
  const maxScroll = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  for (let y = 0; y <= maxScroll; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(500);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1_000);
  expect((await watched(page)).max, "something started on its own with reduced motion").toBe(0);
  await expect(heroPlayers(page)).toHaveCount(0);

  if (tvLoops) {
    await tv(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(1_000);
    await expect(tv(page)).toHaveAttribute("data-turn-state", "poster");
    // A tap is the visitor's play.
    await tv(page).getByRole("button", { name: /^Toca para reproducir\. / }).click();
    await expect(tv(page)).toHaveAttribute("data-turn-state", "playing-user");
    await expect(autoplaying(page)).toHaveCount(1);
  }
});

// ── The keyboard focus ring on the posters (WCAG 2.4.7) ────────────────────
//
// The ▶ poster fills its TurnSlot box, and that box clips (overflow-hidden).
// The global :focus-visible ring (globals.css) is drawn 2 px OUTSIDE the
// element, so on these posters it was clipped away whole: focused, matching
// :focus-visible, and nothing on screen. The hero's poster is the only way to
// start a short, so the ring has to be drawn INSIDE the box. Checked on the
// painted pixels, not on the CSS.

/** Share of each edge of the box that has ring-red pixels in its 4 px band. */
async function ringCoverage(page: Page, slot: Locator) {
  const png = (await slot.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const { data: px, width, height } = ctx.getImageData(0, 0, img.width, img.height);
    // --ring: #d20a0a in the light theme.
    const red = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return px[i] > 150 && px[i + 1] < 90 && px[i + 2] < 90;
    };
    const BAND = 4;
    const edge = (length: number, at: (pos: number, depth: number) => [number, number]) => {
      let hit = 0;
      for (let pos = 0; pos < length; pos += 1) {
        for (let d = 0; d < BAND; d += 1) {
          const [x, y] = at(pos, d);
          if (red(x, y)) {
            hit += 1;
            break;
          }
        }
      }
      return hit / length;
    };
    return Math.min(
      edge(width, (x, d) => [x, d]),
      edge(width, (x, d) => [x, height - 1 - d]),
      edge(height, (y, d) => [d, y]),
      edge(height, (y, d) => [width - 1 - d, y]),
    );
  }, png);
}

async function focusByKeyboard(page: Page, button: Locator) {
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  expect(
    await button.evaluate((el) => el === document.activeElement && el.matches(":focus-visible")),
    "the poster did not get the keyboard focus",
  ).toBe(true);
}

// s22, tanda 5: the hero's poster left with the short; UFC TV's stays.
for (const [name, slotOf] of [["de UFC TV", tv]] as const) {
  test(`el anillo del foco del teclado se ve dentro del póster ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openHome(page, 1280, 800);
    await needsUfcTvLoop(page);
    const slot = slotOf(page);

    await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(slot).toHaveAttribute("data-turn-state", "poster");
    const button = slot.getByRole("button", { name: /^Toca para reproducir\./ });

    // Unfocused: no red along the edges (so the check below means something).
    expect(await ringCoverage(page, slot), "red on the edges before any focus").toBeLessThan(0.1);

    await focusByKeyboard(page, button);
    expect(
      await ringCoverage(page, slot),
      "the focus ring is not painted inside the box on every edge",
    ).toBeGreaterThan(0.9);
  });
}

// s22, tanda 5. ANTES: «Siguiente ›» del hero, que con Intro reproducía el
// siguiente short. AHORA: «▶ Shorts» de la cinta y el «Siguiente» de su
// monitor se alcanzan con el teclado, enseñan el anillo, y Intro abre / cambia.
test("«▶ Shorts» y «Siguiente» se alcanzan con el teclado y enseñan el anillo del foco", async ({ page }) => {
  await openHome(page, 1280, 800);
  const boton = shortsButton(page);
  await focusByKeyboard(page, boton);
  const anillo = (el: Element) => {
    const style = getComputedStyle(el);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  };
  const delBoton = await boton.evaluate(anillo);
  expect(delBoton.style, "no outline on the focused «▶ Shorts»").not.toBe("none");
  expect(delBoton.width).toBeGreaterThanOrEqual(2);
  await page.keyboard.press("Enter");
  await expect(monitor(page)).toBeVisible();
  const siguiente = monitor(page).getByRole("button", { name: /Siguiente/ });
  await focusByKeyboard(page, siguiente);
  const delSiguiente = await siguiente.evaluate(anillo);
  expect(delSiguiente.style, "no outline on the focused «Siguiente»").not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(monitor(page).getByRole("link", { name: /^Ver en YouTube: / })).toHaveAttribute(
    "href",
    `https://www.youtube.com/shorts/${SECOND_SHORT}`,
  );
});
