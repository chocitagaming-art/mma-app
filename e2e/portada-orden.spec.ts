import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds, whyNoUfcTvLoop } from "./helpers";

// ── The home's order (d-1, final/v2/portada.html) ──────────────────────────
//
// The v2 mock-up, top to bottom: the C header (face-off + tape), Resultados,
// the database band, Tus favoritos, Noticias with Vídeos (UFC TV went DOWN
// there: it used to sit between the hero and Resultados) and Libra por libra.
// page.tsx marks each block with data-home-section; this pins their order in
// the HTML AND on screen, on a desktop and on a phone, and that UFC TV sits in
// the news section, after the news.
//
// 🪤 UFC TV at all is the production base's call (whyNoUfcTvLoop): when the
// owner silences the slot, its invisible mark must still be inside the news
// section, and only the measuring of the player is left out.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

const ORDEN = ["cabecera", "resultados", "cifras", "favoritos", "noticias", "libra-por-libra"];

const VIEWPORTS: { nombre: string; width: number; height: number }[] = [
  { nombre: "escritorio", width: 1280, height: 800 },
  { nombre: "móvil", width: 390, height: 844 },
];

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "each test sets its own viewport and the theme changes no order: one project is enough",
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
  await fakeYouTubeEmbeds(page);
});

type Bloque = { nombre: string; top: number; height: number };

function leerBloques(page: Page): Promise<Bloque[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-home-section]")].map((el) => {
      const r = el.getBoundingClientRect();
      return { nombre: el.dataset.homeSection ?? "", top: r.top + window.scrollY, height: r.height };
    }),
  );
}

for (const { nombre, width, height } of VIEWPORTS) {
  test(`portada en ${nombre} (${width}x${height}): el orden de la v2, y UFC TV en «Vídeos», después de las noticias`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await esperarHidratacion(page);

    const noticias = page.locator('[data-home-section="noticias"] section[data-home-feed]');
    await expect(noticias).toBeAttached();
    // The slot streams in (its own <Suspense>): wait for the player or for its
    // silent mark, both INSIDE the news section.
    const hueco = noticias.locator("[data-home-videos], [data-live-slot]");
    await expect(hueco.first(), "el hueco de UFC TV no está dentro de Noticias").toBeAttached();
    // Nothing of the slot may be left anywhere else (between the hero and
    // Resultados, where it used to be): everything of it is inside Noticias.
    const delHueco = "[data-ufc-tv], [data-live-slot], [data-home-videos]";
    await expect(page.locator(delHueco), "parte del hueco de UFC TV fuera de Noticias").toHaveCount(
      await noticias.locator(delHueco).count(),
    );

    const bloques = await leerBloques(page);
    expect(bloques.map((b) => b.nombre), "el orden de las secciones en el HTML").toEqual(ORDEN);
    // On screen too: every block with a box starts below the one before it
    // (an empty «favoritos», with no stars saved, has no box and is skipped).
    const conCaja = bloques.filter((b) => b.height > 0);
    for (let i = 1; i < conCaja.length; i += 1) {
      expect(
        conCaja[i].top,
        `${conCaja[i].nombre} (${conCaja[i].top}) no va por debajo de ${conCaja[i - 1].nombre} (${conCaja[i - 1].top})`,
      ).toBeGreaterThanOrEqual(conCaja[i - 1].top + conCaja[i - 1].height - 1);
    }

    const motivo = await whyNoUfcTvLoop(page);
    if (motivo) {
      test.info().annotations.push({ type: "sin UFC TV", description: motivo });
      return;
    }
    const videos = noticias.locator("[data-home-videos]");
    await expect(videos.locator("section[data-ufc-tv]")).toBeVisible();
    await expect(videos.getByText("Vídeos", { exact: true })).toBeVisible();
    const medida = await noticias.evaluate((seccion) => {
      const piezas = [...seccion.querySelectorAll<HTMLElement>("[data-feed-item]")].filter(
        (el) => el.getBoundingClientRect().height > 0,
      );
      const finNoticias = Math.max(...piezas.map((el) => el.getBoundingClientRect().bottom));
      const tv = seccion.querySelector<HTMLElement>("[data-home-videos]")!.getBoundingClientRect();
      return { piezas: piezas.length, finNoticias, tvTop: tv.top };
    });
    expect(medida.piezas, "Noticias sin piezas").toBeGreaterThan(0);
    expect(medida.tvTop, "UFC TV no va después de las noticias").toBeGreaterThanOrEqual(medida.finNoticias);
  });
}
