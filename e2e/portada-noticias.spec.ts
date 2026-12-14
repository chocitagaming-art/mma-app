import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test as base, type Browser, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── La portada: «Noticias» (portada-news, 1-dic-2026, final/v2/portada.html §6) ──
//
//   · La noticia más reciente con foto, grande (.lead, su titular h3 encima de
//     la foto), y al lado una columna de 5 (.story): 3 con foto y las 2
//     últimas solo con texto (.story--txt). A 1280 van lado a lado (7fr/5fr);
//     a 900 o menos, una debajo de la otra. Un solo botón, «Más noticias en
//     Tendencias». Los vídeos ya NO están en Noticias (decisión 10 del dueño,
//     1-dic: deshace R10 del 18-oct): están en Tendencias y en «Vídeos».
//   · El modal de vídeos (la caja de luz de YtLite/VideoModal) se probaba
//     aquí, con los 3 vídeos de la portada. Se ha MUDADO a /tendencias?tipo=
//     videos, el mismo componente: nada del reproductor hasta el clic (se mira
//     en el registro de red: una captura de Playwright concede activación de
//     usuario y no prueba nada), 200×200 por dentro a 360 px, «Ver en YouTube»
//     a 220 px, el menú móvil, el foco atrapado, el anillo de foco y el ✕ en
//     horizontal. Los tres «uno a la vez» con UFC TV y los Shorts se han ido:
//     el modal ya no convive con UFC TV en ninguna página (lo cubren los
//     unitarios de turn-controller).
//
// Corre en Chromium Y en WebKit (el dueño mira en su iPhone). Un solo
// proyecto: cada test fija su tamaño.
//
// 🪤 Los vídeos de /tendencias vienen de la API REAL de YouTube (no hay datos
// falsos para getUfcVideos): el día que no devuelva ninguno, los tests del
// modal se saltan con su motivo. Al leer la salida, mira cuántos se ejecutaron.
//
// Sin red: las imágenes externas (fotos de noticias, miniaturas de YouTube) se
// sirven con un PNG de prueba y todo iframe carga el YouTube falso de helpers.

type Motor = "chromium" | "webkit";

const IMAGEN = readFileSync(path.join(__dirname, "fixtures", "careo-headshot.png"));

// Lo que cada página pidió al «YouTube» falso (fakeYouTubeEmbeds), en orden.
const PEDIDOS = new WeakMap<Page, string[]>();
const pedidos = (page: Page) => PEDIDOS.get(page) ?? [];

const test = base.extend<
  { motor: Motor; pagina: Page },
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
  pagina: async ({ motor, browser, abrirWebkit, baseURL }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    // Sin service worker: el de la PWA sirve el CSS viejo (CLAUDE.md, trampas).
    const contexto = await navegador.newContext({
      baseURL,
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block",
    });
    const page = await contexto.newPage();
    await page.route("**/*", (route) => {
      const peticion = route.request();
      if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
      return peticion.resourceType() === "image"
        ? route.fulfill({ status: 200, contentType: "image/png", body: IMAGEN })
        : route.abort();
    });
    await page.route("**/api/live/now", (route) =>
      route.fulfill({ status: 200, json: { phase: "none", live: false, eventId: null, eventName: null, daysUntil: null } }),
    );
    // Registrado lo último: gana al comodín para youtube-nocookie.com/embed.
    PEDIDOS.set(page, await fakeYouTubeEmbeds(page));
    await ofrecer(page);
    await contexto.close();
  },
});

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su tamaño: basta un proyecto");
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) &&
      (process.env.UFC_SHORTS_FIXTURE !== "list" || process.env.UFC_TV_FIXTURE !== "loop"),
    "con PLAYWRIGHT_BASE_URL hacen falta UFC_SHORTS_FIXTURE=list y UFC_TV_FIXTURE=loop",
  );
});

const seccion = (page: Page) => page.locator("section[data-home-feed]");
// «Noticias» without «Vídeos»: the live slot closes the same section.
const noticias = (page: Page) => seccion(page).locator(".news");
// /tendencias?tipo=videos: every piece is a video (the river of cards).
const videos = (page: Page) => page.locator('main [data-feed-item="video"]');
const facadeDe = (pieza: Locator) => pieza.locator('button[data-facade-play]');
const dialogo = (page: Page) => page.getByRole("dialog");
const reproductorDelModal = (page: Page) => dialogo(page).locator("[data-turn]");
const hamburguesa = (page: Page) => page.locator('button[aria-controls="mobile-nav"]');

async function abrirPortada(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await esperarHidratacion(page);
  await expect(seccion(page)).toBeAttached();
}

async function abrirVideos(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/tendencias?tipo=videos");
  await esperarHidratacion(page);
}

async function necesitaVideos(page: Page) {
  test.skip(
    (await videos(page).count()) === 0,
    "/tendencias?tipo=videos no trae ningún vídeo hoy: la API real de YouTube no devolvió ninguno",
  );
}

/** Where each piece of «Noticias» falls: the lead, the column and the stories. */
async function medirNoticias(page: Page) {
  return noticias(page).evaluate((el) => {
    const caja = (e: Element | null) => {
      const r = e?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width } : null;
    };
    const historias = [...el.querySelectorAll(".story")];
    return {
      news: caja(el),
      lead: caja(el.querySelector(".lead")),
      // .hnews__side, not .side: that class is /contacto's, site-wide.
      side: caja(el.querySelector(".hnews__side")),
      historias: historias.map(caja),
      deTexto: historias.filter((h) => h.classList.contains("story--txt")).length,
      ultimasDeTexto: historias.slice(-2).every((h) => h.classList.contains("story--txt")),
      fotosEnTexto: el.querySelectorAll(".story--txt img").length,
    };
  });
}

// Opens the video with a real click, centred by hand first (so Playwright
// scrolls nothing on its own).
async function abrirVideo(page: Page, pieza: Locator) {
  await pieza.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await facadeDe(pieza).click();
  await expect(dialogo(page)).toBeVisible();
}

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(`portada · Noticias · ${motor}`, () => {
    test.use({ motor });

    test("a 1280 la grande a la izquierda (≈7fr) y la columna de 5 a la derecha; 2 solo texto; sin vídeos ni «Reproducir»", async ({
      pagina,
    }) => {
      await abrirPortada(pagina, 1280);
      await expect(seccion(pagina).getByRole("heading", { level: 2, name: "Noticias", exact: true })).toBeVisible();
      await expect(pagina.getByRole("heading", { name: "Noticias y vídeos", includeHidden: true })).toHaveCount(0);
      // The lead's headline is an h3 (the h2 is «Noticias»).
      await expect(noticias(pagina).locator(".lead h3")).toHaveCount(1);
      await expect(noticias(pagina).locator(".lead h2")).toHaveCount(0);

      const m = await medirNoticias(pagina);
      expect(m.historias.length, "historias en la columna").toBe(5);
      // Real data: a story without a picture among the first three of the
      // column also goes as text (pickHomeNews), so «at least 2, the last two»;
      // the exact 3+2 is home-news.test.ts's.
      expect(m.deTexto, "historias solo de texto").toBeGreaterThanOrEqual(2);
      expect(m.ultimasDeTexto, "las 2 últimas de la columna no son solo texto").toBe(true);
      expect(m.fotosEnTexto, "una historia de texto con foto").toBe(0);
      // Side by side: the lead on the left, the column on its right, both at
      // the top. 7fr/5fr of what is left after the gap: the lead, ~55-60 %.
      expect(m.lead!.right, "la columna no va a la derecha de la grande").toBeLessThan(m.side!.left);
      expect(Math.abs(m.lead!.top - m.side!.top), "la grande y la columna no empiezan a la misma altura").toBeLessThanOrEqual(2);
      const parte = m.lead!.width / m.news!.width;
      expect(parte, `la grande ocupa ${Math.round(parte * 100)} % del ancho`).toBeGreaterThan(0.5);
      expect(parte).toBeLessThan(0.62);

      // No video in «Noticias», and no play button.
      await expect(seccion(pagina).locator('[data-feed-item="video"]')).toHaveCount(0);
      await expect(noticias(pagina).locator('button[data-facade-play]')).toHaveCount(0);
      // Every piece is a news story that opens outside.
      const piezas = noticias(pagina).locator("[data-feed-item]");
      await expect(piezas).toHaveCount(6);
      for (const pieza of await piezas.all()) {
        await expect(pieza).toHaveAttribute("data-feed-item", "news");
        await expect(pieza).toHaveAttribute("target", "_blank");
      }
      await expectNoHorizontalOverflow(pagina, `portada a 1280 px (${motor})`);
    });

    // The owner's review, 2-dic: on a PC the lead ended well above the column
    // and left a hole under it. Now it stretches to the column's height and
    // its picture fills it (only above 900 px: below, one under the other).
    for (const ancho of [1024, 1280, 1440, 1920]) {
      test(`a ${ancho} px la grande baja hasta el final de la columna y su foto la llena: sin hueco`, async ({
        pagina,
      }) => {
        await abrirPortada(pagina, ancho);
        const m = await noticias(pagina).evaluate((el) => {
          const b = (e: Element | null) => e?.getBoundingClientRect() ?? null;
          const lead = el.querySelector(".lead");
          return {
            lead: b(lead),
            side: b(el.querySelector(".hnews__side")),
            img: b(lead?.querySelector(".lead__img") ?? null),
          };
        });
        expect(
          Math.abs(m.lead!.bottom - m.side!.bottom),
          `la grande acaba en ${Math.round(m.lead!.bottom)} y la columna en ${Math.round(m.side!.bottom)}`,
        ).toBeLessThanOrEqual(2);
        expect(Math.abs(m.img!.bottom - m.lead!.bottom), "la foto no llega al pie de la grande").toBeLessThanOrEqual(2);
        expect(Math.abs(m.img!.top - m.lead!.top), "la foto no empieza arriba de la grande").toBeLessThanOrEqual(2);
      });
    }

    test("un solo botón, «Más noticias en Tendencias», bajo la columna; sin «Próximas carteleras»", async ({ pagina }) => {
      await abrirPortada(pagina, 1280);
      const mas = seccion(pagina).getByRole("link", { name: /Más noticias en Tendencias/ });
      await expect(mas).toHaveCount(1);
      await expect(mas).toHaveAttribute("href", "/tendencias");
      await expect(seccion(pagina).getByRole("link", { name: /Próximas carteleras|Más noticias y vídeos/ })).toHaveCount(0);
      const m = await medirNoticias(pagina);
      const boton = await mas.boundingBox();
      expect(boton!.y, "el botón no va debajo de la columna").toBeGreaterThanOrEqual(m.historias[4]!.bottom - 1);
      expect(boton!.x, "el botón no va en la columna de la derecha").toBeGreaterThanOrEqual(m.side!.left - 1);
      // /contacto's «.side a» (underlined, 8 px of padding) must not reach it,
      // nor its 2 px rule on top of the column.
      const estilo = await mas.evaluate((a) => {
        const css = getComputedStyle(a);
        const columna = a.closest(".hnews__side");
        return {
          raya: css.textDecorationLine,
          relleno: parseFloat(css.paddingTop),
          fuente: parseFloat(css.fontSize),
          bordeColumna: columna ? getComputedStyle(columna).borderTopWidth : null,
        };
      });
      expect(estilo.raya, "el botón sale subrayado").toBe("none");
      // .btn's own padding is 0.75em (not «.side a»'s 8 px).
      expect(estilo.relleno, "el botón lleva el relleno de «.side a»").toBeCloseTo(0.75 * estilo.fuente, 0);
      expect(estilo.bordeColumna, "la columna lleva la raya de /contacto").toBe("0px");
    });

    for (const ancho of [360, 390, 768]) {
      test(`a ${ancho} px una sola columna: la grande arriba y las 5 debajo, sin desborde`, async ({ pagina }) => {
        await abrirPortada(pagina, ancho, 844);
        const m = await medirNoticias(pagina);
        expect(m.side!.top, "la columna no va debajo de la grande").toBeGreaterThanOrEqual(m.lead!.bottom - 1);
        expect(Math.round(m.lead!.width)).toBe(Math.round(m.news!.width));
        // The column takes the lane too (/contacto's «.side{max-width:68ch}»
        // under 1000 px cut it to ~600 px at 768).
        expect(Math.round(m.side!.width), "la columna no ocupa todo el carril").toBe(Math.round(m.news!.width));
        // The stories with a picture, at 104 px (the mock-up), headline beside it.
        const foto = await noticias(pagina).locator(".story:not(.story--txt) .story__img").first().boundingBox();
        expect(Math.round(foto!.width)).toBe(104);
        // The button fits and can be tapped (44 px at least).
        const boton = await seccion(pagina).getByRole("link", { name: /Más noticias en Tendencias/ }).boundingBox();
        expect(boton!.height).toBeGreaterThanOrEqual(44);
        await expectNoHorizontalOverflow(pagina, `portada a ${ancho} px (${motor})`);
      });
    }
  });

  test.describe(`modal de vídeos (en /tendencias?tipo=videos) · ${motor}`, () => {
    test.use({ motor });

    test("nada del reproductor hasta el clic (registro de red); al abrir, un solo reproductor y del visitante", async ({
      pagina,
    }) => {
      await pagina.emulateMedia({ reducedMotion: "reduce" });
      await abrirVideos(pagina, 1280);
      await necesitaVideos(pagina);
      const pieza = videos(pagina).first();
      const id = (await pieza.getAttribute("data-feed-id"))!.slice(2);
      await pieza.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await pagina.waitForTimeout(1_000);
      expect(pedidos(pagina), "se pidió el reproductor antes del clic").toEqual([]);
      await expect(pagina.locator("iframe")).toHaveCount(0);

      await abrirVideo(pagina, pieza);
      await expect(reproductorDelModal(pagina)).toHaveAttribute("data-turn-state", "playing-user");
      await expect(pagina.locator("iframe")).toHaveCount(1);
      expect(pedidos(pagina).map((u) => new URL(u).pathname)).toEqual([`/embed/${id}`]);

      await pagina.keyboard.press("Escape");
      await expect(dialogo(pagina)).toHaveCount(0);
      await expect(pagina.locator("iframe")).toHaveCount(0);
      // The focus goes back to the thumbnail that opened it.
      await expect(facadeDe(pieza)).toBeFocused();
    });

    test("a 360 px el reproductor del modal mide al menos 200×200 por dentro y arranca", async ({ pagina }) => {
      await abrirVideos(pagina, 360, 740);
      await necesitaVideos(pagina);
      await abrirVideo(pagina, videos(pagina).first());
      await expect(reproductorDelModal(pagina)).toHaveAttribute("data-turn-state", "playing-user");
      const caja = await reproductorDelModal(pagina).evaluate((el) => ({
        ancho: el.clientWidth,
        alto: el.clientHeight,
        // Inside the modal's 16 px margin (sub-pixel rounding aside).
        fuera:
          el.getBoundingClientRect().left < 15.5 || el.getBoundingClientRect().right > window.innerWidth - 15.5,
      }));
      expect(caja.ancho, "ancho por dentro del borde").toBeGreaterThanOrEqual(200);
      expect(caja.alto, "alto por dentro del borde").toBeGreaterThanOrEqual(200);
      expect(caja.fuera, "la caja se come el margen de 16 px o se sale de la pantalla").toBe(false);
    });

    test("en una pantalla de 220 px no cabe un reproductor legal: no se monta, y el póster lleva a YouTube", async ({
      pagina,
    }) => {
      await abrirVideos(pagina, 220, 700);
      await necesitaVideos(pagina);
      const pieza = videos(pagina).first();
      const id = (await pieza.getAttribute("data-feed-id"))!.slice(2);
      await abrirVideo(pagina, pieza);
      await expect(reproductorDelModal(pagina)).toHaveAttribute("data-turn-state", "poster");
      await expect(pagina.locator("iframe")).toHaveCount(0);
      expect(pedidos(pagina)).toEqual([]);
      // A link (not a button: it can only open YouTube), announced in that order.
      const enlace = reproductorDelModal(pagina).getByRole("link", {
        name: "Ver en YouTube (se abre en otra pestaña)",
        exact: true,
      });
      await expect(enlace).toHaveAttribute("href", `https://www.youtube.com/watch?v=${id}`);
      await expect(enlace).toHaveAttribute("target", "_blank");
    });

    // Remodelación s22 (28-nov): with the full-screen mobile menu open,
    // everything behind it is inert («lo de detrás queda dormido»); once it is
    // closed the video plays in the modal, not blocked (QA de R10).
    for (const ancho of [390, 768]) {
      test(`a ${ancho} px, con el menú móvil abierto lo de detrás está dormido, y al cerrarlo el vídeo se ve dentro del modal`, async ({ pagina }) => {
        await abrirVideos(pagina, ancho, 844);
        await necesitaVideos(pagina);
        await hamburguesa(pagina).click();
        await expect(pagina.locator("#mobile-nav")).toBeVisible();
        const pieza = videos(pagina).first();
        const id = (await pieza.getAttribute("data-feed-id"))!.slice(2);
        await expect
          .poll(() => pieza.evaluate((el) => !!el.closest("[inert]")), { message: "el vídeo de detrás sigue tocable" })
          .toBe(true);
        await pagina.keyboard.press("Escape");
        await expect(pagina.locator("#mobile-nav")).toBeHidden();
        await expect.poll(() => pieza.evaluate((el) => !!el.closest("[inert]"))).toBe(false);
        await pieza.evaluate((el) => el.scrollIntoView({ block: "end" }));
        await facadeDe(pieza).click();
        await expect(dialogo(pagina)).toBeVisible();
        await expect(reproductorDelModal(pagina)).toHaveAttribute("data-turn-state", "playing-user");
        expect(pedidos(pagina).map((u) => new URL(u).pathname)).toEqual([`/embed/${id}`]);
        await pagina.keyboard.press("Escape");
        await expect(dialogo(pagina)).toHaveCount(0);
        await expect(pagina.locator("iframe")).toHaveCount(0);
      });
    }

    test("el foco no sale del modal: lo de detrás queda inert y Tab da la vuelta dentro", async ({ pagina }) => {
      await pagina.emulateMedia({ reducedMotion: "reduce" });
      await abrirVideos(pagina, 1280);
      await necesitaVideos(pagina);
      await abrirVideo(pagina, videos(pagina).first());
      const cerrar = dialogo(pagina).getByRole("button", { name: "Cerrar vídeo" });
      await expect(cerrar).toBeFocused();
      await expect(pagina.locator("body > :not([role=dialog])").first()).toHaveJSProperty("inert", true);
      const dentro = () => pagina.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
      for (let i = 0; i < 6; i++) {
        await pagina.keyboard.press("Tab");
        expect(await dentro(), `Tab ${i + 1}`).toBe(true);
      }
      await cerrar.focus();
      await pagina.keyboard.press("Shift+Tab");
      expect(await dentro(), "Mayús+Tab desde el ✕").toBe(true);
      await cerrar.focus();
      await pagina.keyboard.press("Enter");
      await expect(dialogo(pagina)).toHaveCount(0);
      await expect(pagina.locator("body > *").first()).toHaveJSProperty("inert", false);
    });

    test("con el teclado, el anillo de foco del vídeo se ve ENCIMA de la miniatura", async ({ pagina }) => {
      // 18-oct: the ring drawn inwards fell UNDER the thumbnail (next/image
      // with fill is positioned and paints over its parent's outline), and the
      // outer one was cut by the card's overflow-hidden: Tab changed not one
      // pixel. The facade is compared before and after.
      await pagina.emulateMedia({ reducedMotion: "reduce" });
      await abrirVideos(pagina, 1280);
      await necesitaVideos(pagina);
      const pieza = videos(pagina).first();
      await pieza.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const boton = facadeDe(pieza);
      await expect
        .poll(() => boton.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
        .toBe(true);
      await pagina.mouse.move(0, 0);
      const antes = await boton.screenshot({ animations: "disabled" });
      // To the button by keyboard (Shift+Tab and Tab), so :focus-visible counts.
      await boton.focus();
      await pagina.keyboard.press("Shift+Tab");
      await pagina.keyboard.press("Tab");
      await expect(boton).toBeFocused();
      expect(await boton.evaluate((el) => el.matches(":focus-visible")), "foco de teclado").toBe(true);
      const anillo = await boton.evaluate((el) => {
        const after = getComputedStyle(el, "::after");
        return { sombra: after.boxShadow, z: after.zIndex, posicion: after.position };
      });
      expect(anillo.sombra, "el ::after dibuja el anillo").not.toBe("none");
      expect(anillo.posicion).toBe("absolute");
      expect(anillo.z, "el anillo va por encima de la miniatura").toBe("10");
      const despues = await boton.screenshot({ animations: "disabled" });
      expect(despues.equals(antes), "con el foco, la fachada tiene que cambiar (el anillo se ve)").toBe(false);
    });

    for (const [w, h] of [
      [844, 390],
      [740, 360],
      [667, 375],
      [390, 844],
      [1440, 900],
    ] as const) {
      test(`a ${w}×${h}: el ✕ del modal se ve entero, recto y de 44 px, y la ventana, recta y sin sombra`, async ({ pagina }) => {
        await abrirVideos(pagina, w, h);
        await necesitaVideos(pagina);
        await abrirVideo(pagina, videos(pagina).first());
        const caja = await dialogo(pagina)
          .getByRole("button", { name: "Cerrar vídeo" })
          .evaluate((b) => {
            const r = b.getBoundingClientRect();
            return { arriba: r.top, abajo: r.bottom };
          });
        expect(caja.arriba, "el ✕ se sale por arriba").toBeGreaterThanOrEqual(0);
        expect(caja.abajo).toBeLessThanOrEqual(h);
        expect(caja.abajo - caja.arriba, "el ✕ mide 44 px").toBeGreaterThanOrEqual(44);
        // glob-10 (14-dic): ni esquinas redondeadas ni sombra en nada de la ventana.
        const blandas = await dialogo(pagina).evaluate((d) => {
          const ventana = d.querySelector(".aspect-video")!;
          return [ventana, ...ventana.querySelectorAll("button, .aspect-video")]
            .map((el) => getComputedStyle(el))
            .filter((s) => s.borderTopLeftRadius !== "0px" || s.boxShadow !== "none").length;
        });
        expect(blandas, "piezas redondeadas o con sombra").toBe(0);
      });
    }
  });
}
