import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Ficha del evento: la rueda de prensa, en el reproductor de la velada ────
// Decisión del dueño del 22-oct-2026: la ficha tenía sitio para el careo, el
// pesaje y el directo, pero no para la RUEDA DE PRENSA. Va en un sitio nuevo
// del evento (migración 033 de mma-ingesta: events.press_video_id y
// press_video_title), y se fija SOLO a mano con fijar_videos_evento.
// [d-6] (8-dic): ya no es una sección suelta bajo el careo, sino una entrada de
// la lista del reproductor único («Vídeos de la velada»), entre el careo y el
// pesaje.
//
// /eventos/1093 (UFC 333) lleva el vídeo que eligió el dueño: g3h-jwpkxJU, del
// canal «MMA Español». ⚠️ NO es el de la UFC (el oficial, en inglés, es
// DHLdj5yFWmw): es una resubida en español. Por eso se exige el TÍTULO REAL a
// la vista y como nombre del reproductor, que es lo único que dice qué es.
// Y tiene careo con vídeo (hVvIw8K754c, 22-oct). Si el evento pierde el careo o
// la rueda, el test se pone ROJO, no se salta.

const EVENTO = "/eventos/1093";
const VIDEO = "g3h-jwpkxJU";
const TITULO = "UFC 333: CONFERENCIA DE PRENSA COMPLETA EN ESPAÑOL";
const ANCHOS = [360, 390, 768, 1024, 1280, 1920];
const TOLERANCIA_PX = 1;

const PNG_RELLENO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

// El service worker de la PWA sirve el CSS viejo: mediría la maquetación de antes.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija su viewport y el tema no cambia la geometría: basta un proyecto",
  );
  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return peticion.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: PNG_RELLENO })
      : route.abort();
  });
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
  await fakeYouTubeEmbeds(page);
});

function banda(page: Page): Locator {
  return page.locator("section.evv");
}

function entrada(page: Page, rotulo: string): Locator {
  return banda(page).locator(".srcs .src").filter({ has: page.locator("b", { hasText: rotulo }) });
}

async function abrir(page: Page): Promise<void> {
  await page.goto(EVENTO);
  await expect(
    entrada(page, "Careo oficial"),
    `${EVENTO} ya no tiene el careo en el reproductor: sin él no hay contra qué ordenar la rueda`,
  ).toHaveCount(1);
  await expect(
    entrada(page, "Rueda de prensa"),
    `${EVENTO} no tiene «Rueda de prensa» en la lista: ¿está aplicada la 033 y fijado ${VIDEO}?`,
  ).toHaveCount(1);
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

/** Puts the press conference in the player (the list keeps one on at a time). */
async function ponerRueda(page: Page): Promise<Locator> {
  const rueda = entrada(page, "Rueda de prensa");
  await rueda.click();
  await expect(rueda).toHaveAttribute("aria-pressed", "true");
  return banda(page).getByRole("button", { name: `Rueda de prensa: ${TITULO}`, exact: true });
}

test(`${EVENTO}: la rueda de prensa, con el título real del vídeo y justo después del careo en la lista`, async ({ page }) => {
  await abrir(page);
  // En la lista, con su título real debajo del nombre.
  await expect(entrada(page, "Rueda de prensa")).toContainText(TITULO);

  const play = await ponerRueda(page);
  // El título que pone el vídeo, a la vista (en el rótulo) y como nombre del ▶.
  await expect(banda(page).locator(".bcast__t")).toHaveText(TITULO);
  await expect(play).toBeVisible();
  // Y es ESE vídeo, no otro con el mismo nombre: la miniatura lleva el id.
  await expect(play.locator("img")).toHaveAttribute("src", new RegExp(`/vi/${VIDEO}/`));

  // Orden de la lista: careo, rueda de prensa y, si ya lo hay, pesaje.
  const nombres = await banda(page).locator(".srcs .src b").allTextContents();
  expect(nombres.slice(0, 2)).toEqual(["Careo oficial", "Rueda de prensa"]);
  if (nombres.length > 2) expect(nombres[2]).toBe("Pesaje oficial");

  // Un solo reproductor, y el mismo vídeo no se enseña dos veces en la página.
  await expect(banda(page).locator(".evv__screen [data-turn] a")).toHaveCount(1);
  await expect(page.locator(`img[src*="${VIDEO}"], iframe[src*="${VIDEO}"]`)).toHaveCount(1);
});

test(`${EVENTO}: con la rueda puesta, su rótulo va bajo el vídeo y nada se sale, de 360 a 1920`, async ({ page }) => {
  await abrir(page);
  await ponerRueda(page);
  for (const width of ANCHOS) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
    );
    const m = await page.evaluate(() => {
      const caja = (el: Element | null | undefined, que: string) => {
        if (!el) throw new Error(`no encuentro ${que}`);
        const r = el.getBoundingClientRect();
        if (r.width === 0) throw new Error(`${que} sin caja`); // sin caja = verde falso
        return { left: r.left, right: r.right };
      };
      const b = document.querySelector("section.evv");
      return {
        video: caja(b?.querySelector(".evv__screen [data-turn]"), "el vídeo de la rueda"),
        // [h-10] 3-dic: the title lives in the broadcast band under the video.
        rotulo: caja(b?.querySelector(".bcast"), "el rótulo de la rueda"),
      };
    });
    expect.soft(Math.abs(m.rotulo.left - m.video.left), `a ${width}: el rótulo no empieza donde el vídeo`).toBeLessThanOrEqual(TOLERANCIA_PX);
    expect.soft(Math.abs(m.rotulo.right - m.video.right), `a ${width}: el rótulo no acaba donde el vídeo`).toBeLessThanOrEqual(TOLERANCIA_PX);
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

test(`${EVENTO}: el ▶ de la rueda de prensa monta ESE vídeo en su sitio`, async ({ page }) => {
  await abrir(page);
  const play = await ponerRueda(page);
  await play.click();
  const iframe = banda(page).locator("iframe");
  await expect(iframe).toHaveAttribute("src", `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&playsinline=1`);
  await expect(iframe).toHaveAttribute("title", TITULO);
});

// La portada de los vídeos del evento: sddefault, y hqdefault de reserva. El
// 30-oct-2026 YouTube sirvió durante horas la portada VIEJA del pesaje de la
// 1099 en hqdefault (13 de 40) y la buena en sddefault (40 de 40). Un vídeo
// subido por debajo de 480p no tiene sddefault: YouTube contesta 404 con una
// imagen gris de 120×90, y la fachada tiene que caer a hqdefault, no quedarse
// en gris. El beforeEach contesta las imágenes de fuera con un PNG de 1×1:
// aquí la de sddefault lleva una de tamaño real (o el 404).
const FOTO_REAL = readFileSync(path.join(__dirname, "fixtures", "headshot-hd-500x325.png"));
const SDDEFAULT = /^https:\/\/i\.ytimg\.com\/vi\/[^/]+\/sddefault\.jpg/;

test(`${EVENTO}: la portada de los vídeos pide sddefault, y cae a hqdefault si YouTube no tiene ese tamaño`, async ({
  page,
}) => {
  await page.route(SDDEFAULT, (route) => route.fulfill({ status: 200, contentType: "image/png", body: FOTO_REAL }));
  await abrir(page);
  for (const rotulo of ["Careo oficial", "Rueda de prensa"]) {
    await entrada(page, rotulo).click();
    const portada = banda(page).locator(".evv__screen [data-turn] a img").first();
    await expect(portada, `${rotulo}: la portada no es la de sddefault`).toHaveAttribute("src", SDDEFAULT);
    // The covers are loading="lazy": the browser fetches them only near the
    // screen. Since the A3 (6-dic: «El estelar, en cifras» and «La noche» in
    // the header) the press conference's sits 290 px lower (3813 at 1280) and
    // was never fetched (naturalWidth 0 in the megatest of t1/integra-1206;
    // 3/3 green on main, 3/3 red on the branch). Go to it, as a reader would.
    await portada.scrollIntoViewIfNeeded();
    await expect
      .poll(() => portada.evaluate((img: HTMLImageElement) => img.naturalWidth), { message: `${rotulo}: no cargó` })
      .toBe(500);
  }

  // Un vídeo sin sddefault: 404 y la imagen gris (aquí, el PNG de 1×1).
  await page.unroute(SDDEFAULT);
  await page.route(SDDEFAULT, (route) =>
    route.fulfill({ status: 404, contentType: "image/png", body: PNG_RELLENO }),
  );
  await page.reload();
  await abrir(page);
  for (const rotulo of ["Careo oficial", "Rueda de prensa"]) {
    await entrada(page, rotulo).click();
    const portada = banda(page).locator(".evv__screen [data-turn] a img").first();
    await portada.scrollIntoViewIfNeeded(); // lazy: it falls back only once fetched
    await expect(portada, `${rotulo}: sin sddefault no cayó a hqdefault`).toHaveAttribute(
      "src",
      /^https:\/\/i\.ytimg\.com\/vi\/[^/]+\/hqdefault\.jpg$/,
    );
  }
});
