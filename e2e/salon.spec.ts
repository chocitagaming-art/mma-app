import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test as base, type Browser, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// ── Salón de la Fama: el muro de caras, la clase del año y «Ver combate» ──
//
// Remodelación «Retransmisión» (s22, final/salon-de-la-fama.html), sobre las
// decisiones del dueño del 18-oct:
//   · Un muro de caras: todas en el MISMO marco cuadrado y en blanco y negro
//     (memorial). El relieve dorado del 17-oct se va, pero cada tarjeta sigue
//     diciendo lo que midió mma-ingesta (data-photo="cut|framed", tabla
//     photo_cutout): el encuadre sigue saliendo de la URL guardada.
//   · Encima de las pestañas, la promoción más reciente («Clase de 2026»), y en
//     cada pestaña de la más nueva a la más vieja SIN repetirla: su año es una
//     sola línea «… están arriba». Tres pestañas de personas; el Ala de
//     Combate es su PROPIA banda de jaula, debajo del muro, en carteles
//     (DESIGN.md, maqueta): «Ala de Combate ↓» lleva a ella y ?wing=fight,
//     el enlace de siempre, la pone a la vista.
//   · «Ver combate» dentro del modal: de póster, la miniatura real del vídeo
//     (lo ÚNICO que se pide a Google antes del clic, decisión del dueño del
//     2-dic), y el reproductor dentro del turnero (nunca dos a la vez).
//
// 🪤 La base de producción YA tiene la migración 031 y sus datos (seed del
// 18-oct: 11 vídeos, 12 photo_focus, photo_cutout medido). Por eso los asertos
// que los necesitan se EXIGEN: si un cruce roto o un escalón de la escalera
// (lib/queries/hall-of-fame.ts) los quitara, todo quedaría enmarcado y sin
// vídeo, la reserva pasaría… y un salto lo habría escondido (QA, 18-oct). Solo
// con SALON_SIN_031=1 (una base sin migrar, a propósito) se comprueba la
// reserva y se salta lo demás. Al leer la salida: 0 saltados en el Salón.
//
// Corre en Chromium Y en WebKit (el dueño mira en su iPhone; el zoom de las
// fotos de ufc.com va con transform), como careo-fotos.spec.ts. Un solo
// proyecto: cada test fija su tamaño.
//
// Sin red: las imágenes externas se sirven con un PNG de prueba (si se
// cortaran, la foto caería a la silueta y la tarjeta a «framed»), y el
// reproductor es el YouTube falso de helpers.ts.

type Motor = "chromium" | "webkit";

const HEADSHOT = readFileSync(path.join(__dirname, "fixtures", "careo-headshot.png"));

// Una base SIN la migración 031, pedida a propósito: solo entonces se aceptan
// la reserva (todo enmarcado, sin vídeo) y los saltos.
const SIN_031 = process.env.SALON_SIN_031 === "1";
const MOTIVO_031 = "SALON_SIN_031=1: base sin la migración 031, se comprueba la reserva";

// Lo que delataría que se habló con Google: el reproductor, la miniatura, el vídeo.
const GOOGLE = /youtube|ytimg|googlevideo|ggpht|doubleclick|google/;

const test = base.extend<
  { motor: Motor; pagina: Page; google: string[] },
  { abrirWebkit: () => Promise<Browser> }
>({
  motor: ["chromium", { option: true }],
  abrirWebkit: [
    async ({ playwright }, ofrecer) => {
      const lanzado: { webkit: Browser | null } = { webkit: null };
      await ofrecer(async () => {
        lanzado.webkit ??= await playwright.webkit.launch().catch((error: unknown) => {
          throw new Error(
            `No arranca WebKit: instálalo con «npx playwright install webkit». (${String(error)})`,
          );
        });
        return lanzado.webkit;
      });
      await lanzado.webkit?.close();
    },
    { scope: "worker" },
  ],
  google: async ({}, ofrecer) => {
    await ofrecer([]);
  },
  pagina: async ({ motor, browser, abrirWebkit, baseURL, google }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    // Sin service worker: el de la PWA sirve el CSS viejo (CLAUDE.md, trampas).
    const contexto = await navegador.newContext({
      baseURL,
      colorScheme: "dark",
      viewport: { width: 1280, height: 900 },
      serviceWorkers: "block",
    });
    const page = await contexto.newPage();
    page.on("request", (peticion) => {
      const url = peticion.url();
      if (!url.startsWith(baseURL ?? "http://localhost") && GOOGLE.test(new URL(url).hostname)) {
        google.push(url);
      }
    });
    await page.route("**/*", (route) => {
      const peticion = route.request();
      if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
      return peticion.resourceType() === "image"
        ? route.fulfill({ status: 200, contentType: "image/png", body: HEADSHOT })
        : route.abort();
    });
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
    // Registrado lo último: gana al comodín para youtube-nocookie.com/embed.
    await fakeYouTubeEmbeds(page);
    await ofrecer(page);
    await contexto.close();
  },
});

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija su tamaño y su tema: basta un proyecto",
  );
});

const panel = (page: Page) => page.getByRole("tabpanel");
const clase = (page: Page) => page.locator("[data-hof-latest-class]");
// La banda del Ala de Combate (section#combate), fuera de las pestañas.
const combate = (page: Page) => page.locator("section#combate");
const tarjeta = (raiz: Locator, nombre: string) => raiz.locator(`[data-hof-card="${nombre}"]`);
// Por su nombre completo (data-hof-fight): el cartel pinta los apellidos en
// grande y el nombre de pila aparte, así que su texto ya no es «A vs. B».
const pelea = (raiz: Locator, nombre: string) => raiz.locator(`[data-hof-fight*="${nombre}"]`);
// salon-peleas (28-nov): el cartel ya no abre la hoja, va a SU pelea; la hoja
// (el vídeo, o «Buscar en YouTube») se abre con su propio botón. Antes estos
// tests pulsaban el cartel entero; ahora pulsan «Ver el vídeo».
const video = (raiz: Locator, nombre: string) =>
  pelea(raiz, nombre).getByRole("button", { name: /^(Ver|Buscar) el vídeo/ });
const HUGHES_TRIGG = "Hughes vs. Frank Trigg II";
const COLEMAN_WILLIAMS = "Coleman vs. Pete Williams";

/** La promoción de cada tarjeta (data-hof-year), en el orden en que se ven. */
async function anos(raiz: Locator): Promise<number[]> {
  const valores = await raiz
    .locator("[data-hof-card], [data-hof-fight]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-hof-year")));
  return valores.map((v) => Number(v ?? NaN));
}

function decreciente(lista: number[]): boolean {
  return lista.every((n, i) => i === 0 || lista[i - 1] >= n);
}

async function abrirSalon(page: Page, query = "") {
  await page.goto(`/salon-de-la-fama${query}`);
  await esperarHidratacion(page);
  await expect(page.getByRole("tab")).toHaveCount(3);
}

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(`Salón de la Fama · ${motor}`, () => {
    test.use({ motor });

    test("la última promoción va arriba, NO se repite en las pestañas y cada una va de la más nueva a la más vieja", async ({ pagina }) => {
      await abrirSalon(pagina);

      // Un solo h1 visible: el del homenaje.
      await expect(pagina.locator("h1:visible")).toHaveCount(1);
      await expect(pagina.locator("h1")).toHaveText("Salón de la Fama");

      // El bloque de la clase, encima de las pestañas.
      const bloque = clase(pagina);
      await expect(bloque).toBeVisible();
      const ano = Number(await bloque.getAttribute("data-hof-latest-class"));
      await expect(bloque.getByRole("heading", { level: 2 })).toHaveText(`Clase de ${ano}`);
      const enBloque = await anos(bloque);
      expect(enBloque.length).toBeGreaterThan(0);
      expect(enBloque.every((n) => n === ano)).toBe(true);
      const arribaBloque = (await bloque.boundingBox())!.y;
      const arribaPestanas = (await pagina.getByRole("tablist").boundingBox())!.y;
      expect(arribaBloque).toBeLessThan(arribaPestanas);

      // En las pestañas, ninguna promoción tan nueva como la del bloque: la
      // clase del año no se repite (antes se repetía entera, ajustes.md §2), y
      // donde tiene gente queda UNA línea que remite arriba.
      // Cada tarjeta y cada cartel DICE su promoción. 🪤 Sin distinguir
      // mayúsculas: innerText sigue al text-transform, y la placa dorada del
      // cartel sale «CLASE DE 2025».
      const dicenSuClase = async (raiz: Locator, donde: string) => {
        for (const texto of await raiz.locator("[data-hof-card], [data-hof-fight]").allInnerTexts()) {
          expect(texto, donde).toMatch(/clase de \d{4}/i);
        }
      };
      const deLaClase = (ala: string) =>
        bloque
          .locator("[data-hof-card], [data-hof-fight]")
          .evaluateAll((els, nombre) => els.filter((e) => e.getAttribute("data-hof-wing") === nombre).length, ala);

      for (const [ala, consulta] of [
        ["Ala Moderna", ""],
        ["Ala Pionera", "?wing=pioneer"],
        ["Ala Contribuidora", "?wing=contributor"],
      ] as const) {
        await abrirSalon(pagina, consulta);
        const pestana = pagina.getByRole("tab", { name: ala });
        await expect(pestana).toHaveAttribute("aria-selected", "true");
        // El contador va APARTE en el nombre accesible: «Ala Pionera 22»,
        // no «Ala Pionera22» (un lector de pantalla lo leía como una palabra).
        await expect(pestana).toHaveAccessibleName(new RegExp(`^${ala} \\d+$`));
        const lista = await anos(panel(pagina));
        expect(lista.length, ala).toBeGreaterThan(0);
        expect(lista.some(Number.isNaN), `${ala}: tarjeta sin data-hof-year`).toBe(false);
        expect(decreciente(lista), `${ala}: ${lista.join(", ")}`).toBe(true);
        expect(Math.max(...lista), `${ala}: la clase de ${ano} está repetida`).toBeLessThan(ano);
        await dicenSuClase(panel(pagina), ala);
        const enClase = await deLaClase(consulta.replace("?wing=", "") || "modern");
        const remite = panel(pagina).locator('a[href="#clase"]');
        await expect(remite, ala).toHaveCount(enClase > 0 ? 1 : 0);
        if (enClase > 0) await expect(remite).toContainText(`clase de ${ano}`);
        // Ningún cartel dentro de las pestañas: el Ala de Combate va aparte.
        await expect(panel(pagina).locator("[data-hof-fight]"), ala).toHaveCount(0);
      }

      // El Ala de Combate: su propia banda de jaula DEBAJO del muro, con su
      // rótulo «N peleas · desde AAAA», a la que lleva «Ala de Combate ↓».
      // ?wing=fight (el enlace de siempre) la pone a la vista sin ser pestaña.
      await abrirSalon(pagina, "?wing=fight");
      const banda = combate(pagina);
      await expect(banda).toHaveClass(/\bjaula\b/);
      await expect(banda).toBeInViewport();
      await expect(pagina.getByRole("tab", { name: "Ala Moderna" })).toHaveAttribute("aria-selected", "true");
      expect((await banda.boundingBox())!.y).toBeGreaterThan((await panel(pagina).boundingBox())!.y);
      await expect(banda.getByRole("heading", { level: 2 })).toHaveText("Ala de Combate");
      await expect(banda.locator(".rotulo__m")).toHaveText(/^\d+ peleas · desde \d{4}$/);
      const aCombate = pagina.locator('a.alas__a[href="#combate"]');
      await expect(aCombate).toHaveText(/^Ala de Combate\s*\d+$/);

      const lista = await anos(banda);
      expect(lista.length).toBeGreaterThan(0);
      expect(lista.some(Number.isNaN), "cartel sin data-hof-year").toBe(false);
      expect(decreciente(lista), lista.join(", ")).toBe(true);
      expect(Math.max(...lista), `la clase de ${ano} está repetida en los carteles`).toBeLessThan(ano);
      await dicenSuClase(banda, "Ala de Combate");
      // De vuelta a la clase del año: «Ver la clase de AAAA ↑».
      await expect(banda.locator('a[href="#clase"]')).toHaveCount(1);
      await expect(banda.locator('a[href="#clase"]')).toHaveText(`Ver la clase de ${ano}`);

      // El Ala de Combate son 11 carteles en total (arriba la de la clase, el
      // resto en su banda), cada uno con sus dos esquinas; el contador del
      // enlace y el rótulo dicen las 11.
      const peleasEnBanda = await banda.locator("[data-hof-fight]").count();
      const peleasEnBloque = await bloque.locator("[data-hof-fight]").count();
      expect(peleasEnBloque + peleasEnBanda).toBe(11);
      await expect(aCombate).toHaveText(/11$/);
      await expect(banda.locator(".rotulo__m")).toHaveText(/^11 peleas/);
      await expect(banda.locator("[data-corner]")).toHaveCount(peleasEnBanda * 2);
    });

    test("entre el titular del homenaje y «Clase de AAAA» queda aire (≥ 24 px), como en la maqueta", async ({ pagina }) => {
      for (const ancho of [390, 768, 1440]) {
        await pagina.setViewportSize({ width: ancho, height: 900 });
        await abrirSalon(pagina);
        const titular = (await pagina.locator(".hof .lh__t").boundingBox())!;
        const bloque = (await clase(pagina).boundingBox())!;
        expect(bloque.y - (titular.y + titular.height), `a ${ancho} px`).toBeGreaterThanOrEqual(24);
      }
    });

    test("todas las caras van en el mismo marco cuadrado, en blanco y negro, y el color llega sin animar el filtro", async ({ pagina }) => {
      await abrirSalon(pagina);
      const tarjetas = panel(pagina).locator("[data-hof-card]");
      const total = await tarjetas.count();
      expect(total).toBeGreaterThan(10);
      for (const modo of await tarjetas.evaluateAll((els) => els.map((e) => e.getAttribute("data-photo")))) {
        expect(["cut", "framed"]).toContain(modo);
      }

      // El mismo marco para todos (recortes, fotos con fondo y siluetas): un
      // cuadrado del mismo tamaño en toda la fila. Antes medía 128 px enmarcado
      // y 150-170 de alto en relieve.
      await abrirSalon(pagina, "?wing=pioneer");
      const marcos = await panel(pagina)
        .locator("[data-hof-card] .hof-photo")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height]));
      expect(marcos.length).toBeGreaterThan(10);
      const [ancho] = marcos[0];
      expect(ancho).toBeGreaterThan(100);
      expect(ancho).toBeLessThanOrEqual(180);
      for (const [w, h] of marcos) {
        expect(Math.abs(w - h), "cuadrado").toBeLessThanOrEqual(1);
        expect(Math.abs(w - ancho), "mismo tamaño").toBeLessThanOrEqual(1);
      }

      // En blanco y negro; el filtro no lleva transición (nunca se anima).
      const img = panel(pagina).locator("[data-hof-card] .hof-photo img").first();
      const estilo = await img.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { filter: cs.filter, transicion: cs.transitionProperty };
      });
      expect(estilo.filter).toContain("grayscale(1)");
      expect(estilo.transicion).not.toMatch(/filter|all/);

      // Los retratos 16:9 de ufc.com con su punto de la cara llevan el zoom.
      if (SIN_031) return;
      for (const nombre of ["Don Frye", "Maurice Smith", "Dan Severn"]) {
        const zoom = tarjeta(panel(pagina), nombre).locator('.hof-photo--framed img[style*="--hof-zoom"]');
        await expect(zoom, `${nombre}: sin photo_focus`).toHaveCount(1);
        const transform = await zoom.evaluate((el) => getComputedStyle(el).transform);
        expect(transform, nombre).not.toBe("none");
      }
    });

    test("móvil y 1024: las caras de la Clase son MÁS grandes que las del muro, y nada se sale ni se corta", async ({ pagina }) => {
      for (const ancho of [360, 390, 1024]) {
        await pagina.setViewportSize({ width: ancho, height: 900 });
        await abrirSalon(pagina);
        const bloque = clase(pagina);
        const grande = bloque.locator("[data-hof-card] .hof-photo").first();
        const normal = panel(pagina).locator("[data-hof-card] .hof-photo").first();
        const anchoGrande = (await grande.boundingBox())!.width;
        const anchoNormal = (await normal.boundingBox())!.width;
        expect(anchoGrande, `a ${ancho} px`).toBeGreaterThan(anchoNormal);

        // El marco cabe ENTERO en su tarjeta (a 360 se comía los bordes).
        for (const tarjetaClase of await bloque.locator("[data-hof-card]").all()) {
          const t = (await tarjetaClase.boundingBox())!;
          const m = (await tarjetaClase.locator(".hof-photo").boundingBox())!;
          expect(m.x, `a ${ancho} px`).toBeGreaterThanOrEqual(t.x - 0.5);
          expect(m.x + m.width, `a ${ancho} px`).toBeLessThanOrEqual(t.x + t.width + 0.5);
          expect(Math.round(m.width)).toBe(Math.round(m.height));
        }

        // Ningún nombre cortado, ni la línea del ala partida en dos.
        const cortes = await bloque.locator("[data-hof-card]").evaluateAll((tarjetas) =>
          tarjetas.flatMap((t) => {
            const nombre = t.querySelector("[data-hof-name]") as HTMLElement | null;
            const ala = t.querySelector(".ins__w") as HTMLElement | null;
            const fallos: string[] = [];
            if (nombre && (nombre.scrollHeight > nombre.clientHeight + 1 || nombre.scrollWidth > nombre.clientWidth + 1)) {
              fallos.push(`nombre: ${nombre.textContent}`);
            }
            if (ala && ala.getBoundingClientRect().height > 24) fallos.push(`ala partida: ${ala.textContent}`);
            return fallos;
          }),
        );
        expect(cortes, `a ${ancho} px`).toEqual([]);
      }
    });

    // r-5 (owner's review of 30-nov-2026): in the «Clase del año» fight strip
    // the tail of JĘDRZEJCZYK («Ę», «J») read as clipped by the gold rule of
    // .strip__m. With a 0.9 line box Saira's content area (ascent + descent)
    // hangs ~0.337em below .strip__a/.strip__b, so it overflowed its own box and
    // reached past the 8 px gap onto the rule (~mTop + 2 px at 390). The fix is
    // the same 0.34em bottom padding .ins__n already carries, mobile only.
    // Fails on the old CSS on both checks: scrollHeight > clientHeight and the
    // text's range bottom lands below .strip__m's top.
    test("móvil: la tira de la pelea de la Clase no corta los nombres ni se monta sobre su raya (r-5)", async ({ pagina }) => {
      for (const ancho of [360, 390]) {
        await pagina.setViewportSize({ width: ancho, height: 900 });
        await abrirSalon(pagina);
        const tira = clase(pagina).locator("[data-hof-fight].strip");
        await expect(tira, `a ${ancho} px`).toHaveCount(1);

        const medida = await tira.evaluate((strip) => {
          const cortados = Array.from(strip.querySelectorAll<HTMLElement>(".strip__a, .strip__b"))
            .filter((el) => el.scrollHeight > el.clientHeight + 1)
            .map((el) => el.textContent ?? "");
          const b = strip.querySelector(".strip__b") as HTMLElement;
          const m = strip.querySelector(".strip__m") as HTMLElement;
          // The surname is the last text node of .strip__b (after the optional <small>).
          const texto = Array.from(b.childNodes)
            .reverse()
            .find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
          const rango = document.createRange();
          if (texto) rango.selectNodeContents(texto);
          return {
            cortados,
            hayTexto: Boolean(texto),
            fondoTexto: rango.getBoundingClientRect().bottom,
            techoRaya: m.getBoundingClientRect().top,
          };
        });

        expect(medida.cortados, `a ${ancho} px`).toEqual([]);
        expect(medida.hayTexto, `a ${ancho} px: apellido de la esquina B`).toBe(true);
        expect(medida.fondoTexto, `a ${ancho} px: el apellido pisa la raya`).toBeLessThanOrEqual(medida.techoRaya);
      }
    });

    test("data-photo sigue la medida de photo_cutout (Gracie recorte; Severn y Frye con fondo) y los dos van en el mismo marco", async ({ pagina }) => {
      await abrirSalon(pagina, "?wing=pioneer");
      if (SIN_031) {
        // La reserva: sin la tabla, NADA cuenta como recorte.
        await expect(panel(pagina).locator('[data-hof-card][data-photo="framed"]')).toHaveCount(
          await panel(pagina).locator("[data-hof-card]").count(),
        );
        test.skip(true, MOTIVO_031);
      }
      // Con los datos, la Pionera TIENE recortes: 0 sería un cruce roto.
      expect(await panel(pagina).locator('[data-hof-card][data-photo="cut"]').count()).toBeGreaterThan(0);
      await expect(tarjeta(panel(pagina), "Royce Gracie")).toHaveAttribute("data-photo", "cut");
      await expect(tarjeta(panel(pagina), "Dan Severn")).toHaveAttribute("data-photo", "framed");
      // Sin foto en su ficha: el retrato oficial de ufc.com (no la silueta).
      const frye = tarjeta(panel(pagina), "Don Frye");
      await expect(frye).toHaveAttribute("data-photo", "framed");
      await expect(frye.getByRole("img", { name: "Foto de Don Frye" })).toBeVisible();

      // Recorte y foto con fondo: el mismo cuadrado (antes, 170 px de escenario
      // frente a un marco de 128).
      const gracie = (await tarjeta(panel(pagina), "Royce Gracie").locator(".hof-photo").boundingBox())!;
      const severn = (await tarjeta(panel(pagina), "Dan Severn").locator(".hof-photo").boundingBox())!;
      expect(Math.round(gracie.width)).toBe(Math.round(severn.width));
      expect(Math.round(gracie.height)).toBe(Math.round(severn.height));

      // Forrest Griffin: foto local que SÍ es un recorte.
      await abrirSalon(pagina);
      await expect(tarjeta(panel(pagina), "Forrest Griffin")).toHaveAttribute("data-photo", "cut");
    });

    test("«Ver combate»: la miniatura del vídeo de póster, nada más de Google hasta el clic y un solo reproductor", async ({ pagina, google }) => {
      await abrirSalon(pagina, "?wing=fight");
      await video(combate(pagina), HUGHES_TRIGG).click();
      const dialogo = pagina.getByRole("dialog");
      await expect(dialogo).toBeVisible();
      // Más ancho en el Ala de Combate: 768 px.
      expect(Math.round((await dialogo.locator(":scope > div").boundingBox())!.width)).toBe(768);
      // Las dos esquinas enlazan a su ficha.
      await expect(dialogo.locator('a[href^="/fighters/"]')).toHaveCount(2);

      const caja = dialogo.locator("[data-turn]");
      if (SIN_031) {
        // La reserva: sin vídeo guardado, la búsqueda en YouTube (función 9.7).
        await expect(dialogo.getByRole("link", { name: /Buscar en YouTube/ })).toHaveAttribute(
          "href",
          /^https:\/\/www\.youtube\.com\/results\?search_query=/,
        );
        await expect(pagina.locator("iframe")).toHaveCount(0);
        expect(google).toEqual([]);
        test.skip(true, MOTIVO_031);
      }
      await expect(caja).toHaveCount(1);
      // Con vídeo guardado no se ofrece la búsqueda.
      await expect(dialogo.getByRole("link", { name: /Buscar en YouTube/ })).toHaveCount(0);

      // Antes del clic: el póster con la miniatura del vídeo, ni un iframe, y
      // a Google solo se le pide esa imagen (playback/poster-art.tsx).
      const poster = caja.getByRole("button", { name: /Ver combate · UFC 52/ });
      await expect(poster).toBeVisible();
      await expect(caja).toHaveAttribute("data-turn-state", "poster");
      const miniatura = poster.locator("img[data-poster-thumb]");
      await expect(miniatura).toHaveAttribute("src", "https://i.ytimg.com/vi/E2fUq7gT8z4/hqdefault.jpg");
      await expect.poll(() => miniatura.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      await expect(poster.locator(".octagon")).toHaveCount(0);
      await pagina.waitForTimeout(800);
      await expect(pagina.locator("iframe")).toHaveCount(0);
      expect([...new Set(google)]).toEqual(["https://i.ytimg.com/vi/E2fUq7gT8z4/hqdefault.jpg"]);

      await poster.click();
      await expect(caja).toHaveAttribute("data-turn-state", "playing-user");
      await expect(pagina.locator("iframe")).toHaveCount(1);
      await expect(dialogo.locator("iframe")).toHaveAttribute(
        "src",
        "https://www.youtube-nocookie.com/embed/E2fUq7gT8z4?autoplay=1&playsinline=1&start=6646",
      );

      // Cerrar quita el reproductor.
      await dialogo.getByRole("button", { name: "Cerrar" }).click();
      await expect(dialogo).toHaveCount(0);
      await expect(pagina.locator("iframe")).toHaveCount(0);

      // Otra pelea, del mismo maratón: su capítulo, y otra vez UNO solo.
      await video(combate(pagina), COLEMAN_WILLIAMS).click();
      await pagina.getByRole("dialog").getByRole("button", { name: /Ver combate/ }).click();
      await expect(pagina.locator("iframe")).toHaveCount(1);
      await expect(pagina.getByRole("dialog").locator("iframe")).toHaveAttribute(
        "src",
        /embed\/E2fUq7gT8z4\?autoplay=1&playsinline=1&start=3016&end=3909$/,
      );
      await pagina.keyboard.press("Escape");
      await expect(pagina.locator("iframe")).toHaveCount(0);
    });

    test("a 360 px el reproductor cabe (≥200×200) y suena aquí; con Enter el foco entra en él", async ({ pagina }) => {
      await pagina.setViewportSize({ width: 360, height: 800 });
      await abrirSalon(pagina, "?wing=fight");
      await video(combate(pagina), HUGHES_TRIGG).click();
      const dialogo = pagina.getByRole("dialog");
      await expect(dialogo).toBeVisible();
      test.skip(SIN_031, MOTIVO_031);
      const caja = dialogo.locator("[data-turn]");
      await expect(caja).toHaveCount(1);

      const medida = (await caja.boundingBox())!;
      expect(medida.width).toBeGreaterThanOrEqual(200);
      expect(medida.height).toBeGreaterThanOrEqual(200);

      const poster = caja.getByRole("button", { name: /Ver combate/ });
      await poster.focus();
      await pagina.keyboard.press("Enter");
      await expect(caja).toHaveAttribute("data-turn-state", "playing-user");
      // Dentro de la web, no en YouTube: ni pestaña nueva ni navegación.
      expect(pagina.context().pages()).toHaveLength(1);
      await expect
        .poll(() => pagina.evaluate(() => document.activeElement?.tagName))
        .toBe("IFRAME");
    });

    test("el foco no sale del modal y, tras arrancar con Enter, se cierra con el teclado", async ({ pagina }) => {
      test.skip(SIN_031, MOTIVO_031);
      await abrirSalon(pagina, "?wing=fight");
      await video(combate(pagina), HUGHES_TRIGG).click();
      const dialogo = pagina.getByRole("dialog");
      await expect(dialogo).toBeVisible();
      const cerrar = dialogo.getByRole("button", { name: "Cerrar" });
      await expect(cerrar).toBeFocused();

      // Lo de detrás no se alcanza: la página queda inert mientras está abierto.
      await expect(pagina.locator("body > :not([role=dialog])").first()).toHaveJSProperty("inert", true);

      // Tab y Mayús+Tab dan la vuelta DENTRO del diálogo.
      const dentro = () => pagina.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
      for (let i = 0; i < 8; i++) {
        await pagina.keyboard.press("Tab");
        expect(await dentro(), `Tab ${i + 1}`).toBe(true);
      }
      await cerrar.focus();
      await pagina.keyboard.press("Shift+Tab");
      expect(await dentro(), "Mayús+Tab desde el ✕").toBe(true);

      // Arranca con Enter: el foco entra en el reproductor (y Escape ya no llega).
      const caja = dialogo.locator("[data-turn]");
      await caja.getByRole("button", { name: /Ver combate/ }).focus();
      await pagina.keyboard.press("Enter");
      await expect(caja).toHaveAttribute("data-turn-state", "playing-user");
      await expect.poll(() => pagina.evaluate(() => document.activeElement?.tagName)).toBe("IFRAME");

      // Mayús+Tab recorre los controles del reproductor y sale al ✕.
      for (let i = 0; i < 6 && !(await cerrar.evaluate((b) => b === document.activeElement)); i++) {
        await pagina.keyboard.press("Shift+Tab");
      }
      await expect(cerrar).toBeFocused();
      await pagina.keyboard.press("Enter");
      await expect(dialogo).toHaveCount(0);
      await expect(pagina.locator("iframe")).toHaveCount(0);
      // Y la página vuelve a ser alcanzable.
      await expect(pagina.locator("body > *").first()).toHaveJSProperty("inert", false);
    });

    test("móvil en horizontal: el reproductor cabe en el modal, con sus controles a la vista", async ({ pagina }) => {
      test.skip(SIN_031, MOTIVO_031);
      for (const [ancho, alto] of [
        [740, 360],
        [844, 390],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: alto });
        await abrirSalon(pagina, "?wing=fight");
        await video(combate(pagina), HUGHES_TRIGG).click();
        const dialogo = pagina.getByRole("dialog");
        await expect(dialogo).toBeVisible();
        const caja = dialogo.locator("[data-turn]");
        await caja.getByRole("button", { name: /Ver combate/ }).click();
        await expect(caja).toHaveAttribute("data-turn-state", "playing-user");
        const reproductor = (await dialogo.locator("iframe").boundingBox())!;
        const marco = (await dialogo.locator(":scope > div").boundingBox())!;
        expect(reproductor.height, `${ancho}×${alto}`).toBeGreaterThanOrEqual(200);
        expect(reproductor.width, `${ancho}×${alto}`).toBeGreaterThanOrEqual(200);
        expect(reproductor.y + reproductor.height, `${ancho}×${alto}`).toBeLessThanOrEqual(marco.y + marco.height);
        await pagina.keyboard.press("Escape");
        await expect(dialogo).toHaveCount(0);
      }
    });

    test("con «menos movimiento» las fotos no se animan", async ({ pagina }) => {
      await pagina.emulateMedia({ reducedMotion: "reduce" });
      await abrirSalon(pagina);
      const img = panel(pagina).locator(".hof-photo img").first();
      const duracion = await img.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
      expect(duracion).toBeLessThan(0.001);
      const tarjetaUno = panel(pagina).locator("[data-hof-card]").first();
      await tarjetaUno.hover();
      // Al pasar el ratón no crece (sin transform extra en las recortadas).
      const transform = await tarjetaUno
        .locator('.hof-photo--cut img')
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));
      for (const t of transform) expect(t).toBe("none");
    });
  });
}

// ── salon-peleas (28-nov-2026): cada pelea enlaza a SU combate ─────────────
//
// hall_of_fame.fight_id (migración 034) dice el combate exacto de cada fila.
// 7 de las 11 tienen revancha: buscar por el par de luchadores llevaría a la
// pelea equivocada (Silva-Sonnen I es /fights/10222, no la revancha). Se
// compara con la base REAL, leída aquí en solo lectura (la misma DATABASE_URL
// que el servidor de la prueba).
async function filasDelAlaDeCombate(): Promise<{ nombre: string; id: number | null }[]> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: esta prueba compara cada cartel con la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    const { rows } = await pool.query<{ display_name: string; fight_id: number | null }>(
      "SELECT display_name, fight_id FROM hall_of_fame WHERE wing = 'fight' ORDER BY display_name",
    );
    return rows.map((r) => ({ nombre: r.display_name, id: r.fight_id }));
  } finally {
    await pool.end();
  }
}

test.describe("Salón de la Fama · cada pelea enlaza a SU combate (fight_id)", () => {
  test("cada cartel y la tira de la clase llevan al fight_id de su fila, con imagen; Silva-Sonnen I → /fights/10222", async ({
    pagina,
  }) => {
    const filas = await filasDelAlaDeCombate();
    expect(filas, "las 11 peleas del Ala de Combate").toHaveLength(11);
    for (const fila of filas) expect(fila.id, `${fila.nombre}: sin fight_id`).not.toBeNull();
    expect(filas.find((f) => f.nombre === "Anderson Silva vs. Chael Sonnen I")?.id).toBe(10222);
    expect(new Set(filas.map((f) => f.id)).size, "un combate distinto por fila").toBe(11);

    await abrirSalon(pagina);
    const banda = combate(pagina);
    let enBanda = 0;
    for (const fila of filas) {
      const tarjeta = pagina.locator(`[data-hof-fight="${fila.nombre}"]`);
      await expect(tarjeta, fila.nombre).toHaveCount(1);
      if ((await banda.locator(`[data-hof-fight="${fila.nombre}"]`).count()) === 1) {
        enBanda++;
        // El cartel: UN enlace, a su combate, y su imagen (póster, foto o cara a cara).
        await expect(tarjeta.locator('a[href^="/fights/"]'), fila.nombre).toHaveCount(1);
        await expect(tarjeta.locator('a[href^="/fights/"]'), fila.nombre).toHaveAttribute("href", `/fights/${fila.id}`);
        await expect(tarjeta.locator(".cartel__img"), fila.nombre).toHaveCount(1);
        await expect(tarjeta.locator(".cartel__src"), fila.nombre).toHaveText(/^(Póster|Foto de la pelea|Cara a cara)$/);
        // Ni enlace dentro de enlace ni botón dentro de enlace.
        await expect(tarjeta.locator("a a, a button, button a, button button"), fila.nombre).toHaveCount(0);
      } else {
        // La pelea de la clase del año (la tira de arriba): su hoja lleva a su combate.
        await tarjeta.click();
        const dialogo = pagina.getByRole("dialog");
        await expect(dialogo.getByRole("link", { name: "Ir a la pelea" })).toHaveAttribute("href", `/fights/${fila.id}`);
        await pagina.keyboard.press("Escape");
        await expect(dialogo).toHaveCount(0);
      }
    }
    expect(enBanda, "carteles en la banda").toBe(10);

    // Pulsar el cartel (no solo el texto del enlace) lleva a ESA pelea.
    await pelea(banda, "Anderson Silva vs. Chael Sonnen I").click();
    await expect(pagina).toHaveURL(/\/fights\/10222$/);
  });

  // Until now only the reviewer's eye covered the new poster on a phone: here,
  // at 390 and 768, the document does not scroll sideways, «Ir a la pelea» and
  // «Ver el vídeo» are big enough to tap (44 px on the phone, 32 at 768) and
  // there is still one h1. d-9 (8-dic-2026): it measured the light theme; there
  // is none now, so it measures the dark page with the SYSTEM asking for light
  // (the worst case), and checks the page stays dark.
  test("con el sistema en claro a 390 y 768: sigue oscuro, sin desborde, táctiles del cartel ≥ 44 / ≥ 32 px y un solo h1", async ({ pagina }) => {
    await pagina.emulateMedia({ colorScheme: "light" });
    for (const [ancho, minimo] of [
      [390, 44],
      [768, 32],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 900 });
      await abrirSalon(pagina, "?wing=fight");
      await expect(pagina.locator("html")).toHaveClass(/\bdark\b/);
      await expect(pagina.locator("h1:visible"), `a ${ancho} px`).toHaveCount(1);
      const desborde = await pagina.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(desborde, `a ${ancho} px`).toBeLessThanOrEqual(0);

      const tactiles = combate(pagina).locator(".cartel__go, .cartel__vid");
      // 10 posters in the band, each with its link and its video button.
      expect(await tactiles.count(), `a ${ancho} px`).toBe(20);
      for (const alto of await tactiles.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
        expect(alto, `a ${ancho} px`).toBeGreaterThanOrEqual(minimo);
      }
    }
  });
});

// ── d-10 (1-dic-2026): el ala la pinta el servidor, de una vez ────────────
//
// Antes, las pestañas leían ?wing= en el cliente (useSearchParams) dentro de
// un <Suspense> cuyo respaldo era una cabecera provisional: el HTML de
// ?wing=contributor llegaba con 2 <h1 y 2 `lh hof"`, el esqueleto de la
// PORTADA (pcarga) delante, y el ala buena aparecía 75-480 ms después. Y cada
// cambio de pestaña (router.replace) volvía a pedir la página al servidor.
// Ahora: el servidor lee ?wing=, el Salón tiene su propio loading.tsx, y la
// pestaña cambia en el acto escribiendo la URL con history.replaceState.
test.describe("Salón de la Fama · el ala llega pintada del servidor (d-10)", () => {
  test("el HTML de ?wing=pioneer trae un solo h1, una sola cabecera y la pestaña Pionera ya elegida", async ({
    request,
  }) => {
    const respuesta = await request.get("/salon-de-la-fama?wing=pioneer");
    expect(respuesta.status()).toBe(200);
    const html = await respuesta.text();
    expect(html.match(/<h1[\s>]/g) ?? [], "h1 en el HTML").toHaveLength(1);
    expect(html.match(/ lh hof"/g) ?? [], "cabeceras del homenaje en el HTML").toHaveLength(1);
    // El esqueleto propio del Salón viaja en el HTML (loading.tsx de d-10).
    //
    // 🪤 NO se puede exigir «sin pcarga» (megatest D1, 1-dic): Next 16 manda
    // el respaldo del loading.tsx RAÍZ (el de la portada) como primer límite de
    // <main> en TODAS las rutas dinámicas, aunque tengan loading propio; el
    // propio va dentro, en el primer <div hidden id="S:…">, y React los cambia
    // en cuanto llega. Visto en el HTML de /salon-de-la-fama y de /fights/3821
    // (que tiene su loading.tsx desde hace semanas). Quitarlo es otra tarea:
    // toca el loading.tsx raíz y a todas las rutas, no al Salón.
    expect(html, "el esqueleto del Salón en el HTML").toContain('class="hof-load carga"');
    expect(html.indexOf('class="hof-load carga"'), "el esqueleto del Salón, antes que el muro").toBeLessThan(
      html.indexOf('role="tablist"'),
    );
    const pionera = html.match(/<button[^>]*role="tab"[^>]*>Ala Pionera\b/)?.[0] ?? "";
    expect(pionera, "la pestaña Pionera en el HTML").not.toBe("");
    expect(pionera).toContain('aria-selected="true"');
  });

  test("cambiar de pestaña escribe ?wing= en la URL sin volver a pedir la página al servidor", async ({ pagina }) => {
    await abrirSalon(pagina);
    // Solo las peticiones RSC de la PROPIA página: las fichas del muro que
    // entran en pantalla se precargan solas (/fighters/<id>), y esas no cuentan.
    const rsc: string[] = [];
    pagina.on("request", (peticion) => {
      const url = new URL(peticion.url());
      if (url.pathname !== "/salon-de-la-fama") return;
      if (url.searchParams.has("_rsc") || peticion.headers()["rsc"]) rsc.push(peticion.url());
    });

    const contribuidora = pagina.getByRole("tab", { name: "Ala Contribuidora" });
    await contribuidora.click();
    await expect(pagina).toHaveURL(/\/salon-de-la-fama\?wing=contributor$/);
    await expect(contribuidora).toHaveAttribute("aria-selected", "true");
    await expect(panel(pagina).locator('[data-hof-wing="contributor"]').first()).toBeVisible();

    await pagina.getByRole("tab", { name: "Ala Moderna" }).click();
    await expect(pagina).toHaveURL(/\/salon-de-la-fama$/);
    await expect(pagina.getByRole("tab", { name: "Ala Moderna" })).toHaveAttribute("aria-selected", "true");

    // Margen para una petición que saliera tarde.
    await pagina.waitForTimeout(500);
    expect(rsc, "peticiones RSC del Salón al cambiar de pestaña").toEqual([]);
  });

  // 🪤 La trampa del caché del router: al volver atrás, Next pinta la página
  // con las props de su PRIMERA pintura (aquí, el Ala Moderna del servidor),
  // aunque la pestaña cambiara después la URL a ?wing=pioneer.
  test("elegir Pionera, abrir una ficha y volver atrás deja la pestaña en Pionera", async ({ pagina }) => {
    await abrirSalon(pagina);
    await pagina.getByRole("tab", { name: "Ala Pionera" }).click();
    await expect(pagina).toHaveURL(/\?wing=pioneer$/);

    const ficha = panel(pagina).locator('a[data-hof-wing="pioneer"]').first();
    await ficha.click();
    await expect(pagina).toHaveURL(/\/fighters\/\d+$/);

    await pagina.goBack();
    await expect(pagina).toHaveURL(/\/salon-de-la-fama\?wing=pioneer$/);
    await expect(pagina.getByRole("tab", { name: "Ala Pionera" })).toHaveAttribute("aria-selected", "true");
    await expect(pagina.getByRole("tab", { name: "Ala Moderna" })).toHaveAttribute("aria-selected", "false");
    await expect(panel(pagina).locator("[data-hof-card]").first()).toHaveAttribute("data-hof-wing", "pioneer");
  });

  // 🪤 A4: Next guarda la página con una clave SIN los parámetros de búsqueda
  // (layout-router.js), así que una navegación suave que solo cambia ?wing= no
  // vuelve a montar el Salón. La pestaña tiene que seguir a la URL igualmente:
  // si no, la URL queda en /salon-de-la-fama con la Pionera elegida y quien
  // comparte el enlace manda la Moderna.
  for (const llegada of ["por enlace", "por pestaña"] as const) {
    test(`desde la Pionera (${llegada}), «Salón de la Fama» del pie deja la URL sin ?wing= y el Ala Moderna elegida`, async ({
      pagina,
    }) => {
      if (llegada === "por enlace") {
        await abrirSalon(pagina, "?wing=pioneer");
      } else {
        await abrirSalon(pagina);
        await pagina.getByRole("tab", { name: "Ala Pionera" }).click();
        await expect(pagina).toHaveURL(/\?wing=pioneer$/);
      }
      await expect(pagina.getByRole("tab", { name: "Ala Pionera" })).toHaveAttribute("aria-selected", "true");

      await pagina.getByRole("contentinfo").getByRole("link", { name: "Salón de la Fama", exact: true }).click();
      await expect(pagina).toHaveURL(/\/salon-de-la-fama$/);
      await expect(pagina.getByRole("tab", { name: "Ala Moderna" })).toHaveAttribute("aria-selected", "true");
      await expect(pagina.getByRole("tab", { name: "Ala Pionera" })).toHaveAttribute("aria-selected", "false");
      await expect(panel(pagina).locator("[data-hof-card]").first()).toHaveAttribute("data-hof-wing", "modern");
    });
  }
});
