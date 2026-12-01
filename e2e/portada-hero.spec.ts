import { expect, test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Portada: hero siempre oscuro, sin avatar y la franja de cifras ─────────
//
// s22, tanda 5 (29-nov), «Cabecera C» (final/v2/portada.html): el hero ES el
// cara a cara del próximo estelar sobre el pabellón (components/home/home-hero.tsx,
// .cara--portada); la foto es la capa .cara__fondo, no ::before de la sección.
// Los cuatro contadores pasan a la banda de jaula con su titular «N registros de
// estadísticas detrás de cada predicción» y tres cifras (decisión 6 del 27-nov).
//
// Lo de antes:
// El rediseño del 17-oct-2026, validado por el dueño sobre un prototipo
// (docs ARCHIVO/planes/rediseno-2026-10-17, apartados 1-3):
//   1. El hero va SIEMPRE en oscuro, también con el tema claro, con la foto
//      del pabellón detrás; lo que viene después sigue el tema elegido.
//   2. La marca de agua del avatar (body::after) sale SOLO de la portada.
//   3. En el móvil, los cuatro contadores en una fila de ~78 px (antes, 2×2 y
//      250 px), y los miles con punto en todos los tamaños: 2.892, nunca
//      «2,892» (la coma del en-US de Vercel) ni «2892» (es-ES por defecto).
// Y de paso: el desplegable del buscador del hero ya no se corta en el borde
// de abajo del hero (overflow-hidden lo cortaba tras cinco resultados).
//
// Chromium Y WebKit: WebKit se lanza a mano (los proyectos de
// playwright.config.ts son todos Chromium), como en careo-fotos.spec.ts. Cada
// test abre sus propios tamaños y temas, así que basta UN proyecto.
//
// 🪤 Contextos con serviceWorkers: "block": el de la PWA sirve el CSS viejo y
// se mediría la portada de antes.

type Motor = "chromium" | "webkit";
type Tema = "light" | "dark";
type Abrir = (tema: Tema, width: number, height?: number) => Promise<Page>;

const ANCHOS = [360, 390, 768, 1024, 1280, 1920];

// r-10 (30-nov-2026): the hero's search box wears the on-air tokens, not
// shadcn's: --air-ink for the text, --air-field for the fill, --air-ink-3 for
// the placeholder (final/v2/portada.html .search__box).
const TEXTO_AIRE = "rgb(245, 243, 239)";
const CAMPO_AIRE = "rgba(12, 12, 15, 0.9)";
const PLACEHOLDER_AIRE = "rgb(154, 150, 160)";
// Lo que pinta el --popover de .dark (globals.css).
const POPOVER_OSCURO = "rgb(22, 22, 25)";

const test = base.extend<{ motor: Motor; abrir: Abrir }, { abrirWebkit: () => Promise<Browser> }>({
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
  abrir: async ({ motor, browser, abrirWebkit, baseURL }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    const contextos: BrowserContext[] = [];
    await ofrecer(async (tema, width, height = 900) => {
      const contexto = await navegador.newContext({
        baseURL,
        colorScheme: tema,
        viewport: { width, height },
        serviceWorkers: "block",
      });
      contextos.push(contexto);
      const page = await contexto.newPage();
      // Fuera de casa no se sale: ni fotos de ufc.com ni nada de terceros.
      await page.route("**/*", (route) => {
        const url = route.request().url();
        return url.startsWith(baseURL ?? "http://localhost") ? route.continue() : route.abort();
      });
      // Registradas DESPUÉS del comodín, estas ganan.
      // La franja «En directo» depende del calendario real.
      await page.route("**/api/live/now", (route) =>
        route.fulfill({ status: 200, json: { phase: "none" } }),
      );
      await fakeYouTubeEmbeds(page);
      return page;
    });
    for (const contexto of contextos) await contexto.close();
  },
});

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "cada test abre sus propios tamaños y temas: basta un proyecto",
  );
});

async function abrirPortada(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "load" });
  await esperarHidratacion(page);
}

/** La sección del hero: la única con el h1 «Inteligencia de combate». */
function hero(page: Page) {
  return page.locator("section").filter({ has: page.locator("h1") }).first();
}

/** La banda de las cifras (antes, la franja de los cuatro contadores). */
function cifras(page: Page) {
  return page.locator("section").filter({ has: page.locator("[data-cifras]") });
}

/** La banda del libra por libra (d-3, 1-dic-2026): banda de jaula, siempre en el aire. */
function libraPorLibra(page: Page) {
  return page.locator('section[aria-labelledby="p4p-t"]');
}

/** Luminancia relativa (0 negro, 1 blanco) de un `rgb(...)`/`rgba(...)`. */
function luminancia(color: string): number {
  const partes = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(color);
  if (!partes) throw new Error(`color que este test no sabe leer: ${color}`);
  const canal = (valor: string) => {
    const c = Number(valor) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(partes[1]) + 0.7152 * canal(partes[2]) + 0.0722 * canal(partes[3]);
}

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(motor, () => {
    test.use({ motor });

    // hero-oscuro (s22, tanda 5). ANTES: la foto era el ::before de la sección
    // con opacidad 0,7/0,75 y dos degradados en ::after, sobre --background de
    // .dark (rgb 11,11,13). AHORA: la sección es .cara--portada (.air + .dark),
    // fondo de plató rgb(8, 8, 10), y la foto ORIGINAL del pabellón es la capa
    // .cara__fondo, con el velo .cara__velo encima. Lo demás se mide igual: la
    // foto pedida es UNA y la de su tamaño, caché inmutable, y lo de después
    // del hero sigue el tema elegido.
    test("con el tema claro el hero sale oscuro, con el pabellón detrás, y lo de después sigue claro", async ({
      abrir,
    }) => {
      for (const width of [390, 1280]) {
        for (const tema of ["light", "dark"] as const) {
          const donde = `[${motor}] ${width} px, tema ${tema}`;
          // The phone gets its own crop (≤ 640 px, retransmision.css --img-pabellon).
          const movil = width <= 640;
          const foto = movil ? "/hero/arena-movil.v" : "/hero/arena.v";
          const fotoPedida = movil ? /^\/hero\/arena-movil\.v\d+\.webp$/ : /^\/hero\/arena\.v\d+\.webp$/;
          const page = await abrir(tema, width);
          await abrirPortada(page);
          const seccion = hero(page);
          await expect(seccion, `${donde}: el hero no es el escenario del pabellón`).toHaveClass(/cara--portada/);

          const medida = await seccion.evaluate((el) => {
            const estilo = getComputedStyle(el);
            const capaEl = el.querySelector(":scope > .cara__fondo");
            const veloEl = el.querySelector(":scope > .cara__velo");
            const capa = capaEl ? getComputedStyle(capaEl) : null;
            const input = el.querySelector<HTMLElement>('[role="combobox"]');
            const titular = el.querySelector("h1");
            return {
              fondo: estilo.backgroundColor,
              esquema: estilo.colorScheme,
              texto: titular ? getComputedStyle(titular).color : "",
              capaImagen: capa?.backgroundImage ?? "",
              capaZ: capa?.zIndex ?? "",
              capaPosicion: capa?.position ?? "",
              velo: veloEl ? getComputedStyle(veloEl).backgroundImage : "",
              inputTexto: input ? getComputedStyle(input).color : "",
            };
          });
          expect(medida.fondo, `${donde}: fondo del hero`).toBe("rgb(8, 8, 10)");
          expect(medida.texto, `${donde}: color del titular`).toBe("rgb(245, 243, 239)");
          expect(medida.inputTexto, `${donde}: texto del buscador del hero`).toBe(TEXTO_AIRE);
          expect(medida.esquema, `${donde}: color-scheme del hero`).toBe("dark");
          expect(medida.capaImagen, `${donde}: imagen de la capa`).toContain(foto);
          expect(medida.capaPosicion, `${donde}: capa absoluta`).toBe("absolute");
          expect(medida.capaZ, `${donde}: capa detrás del contenido`).toBe("-1");
          expect(medida.velo, `${donde}: el velo oscuro sobre la foto`).toContain("linear-gradient");

          const pedidas = () =>
            page.evaluate(() =>
              performance
                .getEntriesByType("resource")
                .map((entrada) => new URL(entrada.name).pathname)
                .filter((ruta) => ruta.startsWith("/hero/arena")),
            );
          await expect
            .poll(pedidas, { message: `${donde}: el navegador no pidió la foto del hero` })
            .toHaveLength(1);
          const [pedida] = await pedidas();
          expect(pedida, `${donde}: foto del hero descargada`).toMatch(fotoPedida);
          const tamano = await page.evaluate(async (src) => {
            const img = new Image();
            img.src = src;
            await img.decode();
            return { w: img.naturalWidth, h: img.naturalHeight };
          }, pedida);
          expect(tamano.w, `${donde}: la foto no decodifica`).toBeGreaterThan(700);
          const respuesta = await page.request.get(pedida);
          expect(respuesta.headers()["cache-control"], `${donde}: caché de la foto`).toContain("immutable");

          // Desde d-3 (1-dic-2026) el libra por libra es una banda de jaula, y las
          // bandas de jaula van en el aire con los dos temas (DESIGN.md §2 y §7):
          // texto claro sobre oscuro, también con el tema claro. Que el hero
          // oscuro no arrastre a .dark lo de después lo mide su propio
          // `dentroDeDark`: el libra por libra no cae dentro de .dark.
          const p4p = await libraPorLibra(page).evaluate((el) => ({
            color: getComputedStyle(el.querySelector("h2") ?? el).color,
            enElAire: el.classList.contains("air"),
            dentroDeDark: Boolean(el.closest(".dark")),
          }));
          expect(p4p.enElAire, `${donde}: el libra por libra no va en el aire`).toBe(true);
          expect(luminancia(p4p.color), `${donde}: texto del libra por libra`).toBeGreaterThan(0.8);
          if (tema === "light") {
            expect(p4p.dentroDeDark, `${donde}: el libra por libra cae dentro de .dark`).toBe(false);
          }
          await page.context().close();
        }
      }
    });

    // una-protagonista (s22, tanda 5): el cara a cara del próximo estelar UNA
    // vez (UpNextHero fundido en el hero) y un solo botón rojo, «Predecir
    // <estelar>» con la pelea ya cargada. Nada se reproduce en el hero: los
    // shorts se fueron a la cinta.
    test("una-protagonista: un solo cara a cara y un solo botón rojo, con la pelea cargada", async ({ abrir }) => {
      for (const width of [390, 1280]) {
        const donde = `[${motor}] ${width} px`;
        const page = await abrir("light", width);
        await abrirPortada(page);
        const seccion = hero(page);
        await expect(page.locator("[data-face-off]"), `${donde}: cara a cara en la portada`).toHaveCount(1);
        await expect(page.getByText("PRÓXIMO EVENTO", { exact: true }), `${donde}: la tarjeta vieja`).toHaveCount(0);
        await expect(seccion.locator(".btn--go"), `${donde}: botones rojos en el hero`).toHaveCount(1);
        await expect(
          seccion.locator('[data-turn], iframe, [data-testid="hero-short"]'),
          `${donde}: un vídeo en el hero`,
        ).toHaveCount(0);
        const caraACara = await page.locator('[data-face-off="home-hero"]').count();
        const rojo = seccion.locator(".btn--go");
        if (caraACara === 1) {
          await expect(seccion.locator("[data-face-off-corner]")).toHaveCount(2);
          await expect(rojo).toHaveAttribute("href", /^\/enfrentamiento\?red=\d+&blue=\d+$/);
          await expect(rojo).toHaveText(/^Predecir .+ vs .+$/);
        } else {
          test.info().annotations.push({ type: "sin cara a cara", description: "la base no tiene estelar con las dos esquinas" });
          await expect(rojo).toHaveAttribute("href", "/enfrentamiento");
          await expect(rojo).toHaveText(/Predecir una pelea/);
        }
        await page.context().close();
      }
    });

    test("sin avatar en la portada; en /fighters sigue, también al llegar navegando desde la portada", async ({
      abrir,
    }) => {
      const marca = (page: Page) =>
        page.evaluate(() => {
          const estilo = getComputedStyle(document.body, "::after");
          return { display: estilo.display, imagen: estilo.backgroundImage };
        });

      for (const tema of ["light", "dark"] as const) {
        const donde = `[${motor}] tema ${tema}`;
        const page = await abrir(tema, 1280);
        await abrirPortada(page);
        expect((await marca(page)).display, `${donde}: avatar en la portada`).toBe("none");

        // Navegación de cliente (el formulario del hero hace router.push):
        // la raíz de la portada se desmonta y el avatar tiene que volver.
        // r-4 (30-nov-2026): no «Explorar plantilla» any more; Enter in the
        // empty field sends the form by implicit submission → /fighters.
        await hero(page).getByRole("combobox").press("Enter");
        await page.waitForURL(/\/fighters$/);
        await expect
          .poll(async () => (await marca(page)).display, {
            message: `${donde}: el avatar no vuelve al navegar a /fighters`,
          })
          .not.toBe("none");

        await page.context().close();

        // Y cargando las páginas de cero, cada una en una pestaña nueva. 🪤 Un
        // page.goto() justo después de la navegación de cliente lo corta en WebKit
        // el replaceState con el que Next hidrata («interrupted by another
        // navigation»): no es una segunda carga, la red pide UN documento.
        for (const ruta of ["/fighters", "/eventos"]) {
          const nueva = await abrir(tema, 1280);
          await nueva.goto(ruta, { waitUntil: "load" });
          const otra = await marca(nueva);
          expect(otra.display, `${donde}: avatar en ${ruta}`).not.toBe("none");
          expect(otra.imagen, `${donde}: imagen del avatar en ${ruta}`).toContain("hero-watermark.webp");
          await nueva.context().close();
        }
      }
    });

    // franja-cifras (s22, tanda 5, decisión 6 del 27-nov). ANTES: una franja de
    // cuatro contadores (el cuarto, «Registros de stats»), una fila ≤ 100 px en
    // el móvil y 2×2 en la tablet. AHORA: una banda de jaula con el titular
    // «N registros de estadísticas detrás de cada predicción» (la cifra en <b>,
    // la entonación B) y tres cifras; los miles, con punto en todos los tamaños.
    test("franja-cifras: «registros de estadísticas» en el titular, tres cifras y miles con punto", async ({
      abrir,
    }) => {
      for (const width of ANCHOS) {
        const donde = `[${motor}] ${width} px`;
        const page = await abrir("light", width);
        await abrirPortada(page);
        const banda = cifras(page);
        await expect(banda, `${donde}: la banda de las cifras`).toHaveCount(1);
        await banda.scrollIntoViewIfNeeded();
        const titular = banda.locator("[data-cifras]");
        await expect(titular).toHaveText(/^[\d.]+ registros de estadísticas detrás de cada predicción$/);
        const medida = await banda.evaluate((el) => ({
          clave: (el.querySelector("[data-cifras] b")?.textContent ?? "").trim(),
          numeros: [...el.querySelectorAll(".score__c .num")].map((n) => (n.textContent ?? "").trim()),
          oscuro: getComputedStyle(el).backgroundColor,
        }));
        expect(medida.numeros, `${donde}: tres cifras`).toHaveLength(3);
        for (const numero of [medida.clave, ...medida.numeros]) {
          expect(numero, `${donde}: «${numero}» no es un número`).toMatch(/^[\d.]+$/);
          if (Number(numero.replace(/\./g, "")) >= 1000) {
            expect(numero, `${donde}: «${numero}» sin el punto de miles`).toMatch(/^\d{1,3}(\.\d{3})+$/);
          }
        }
        // Una banda de jaula: siempre en el aire, también con el tema claro.
        expect(luminancia(medida.oscuro), `${donde}: fondo de la banda ${medida.oscuro}`).toBeLessThan(0.02);
        await page.context().close();
      }
    });

    // r-11 (30-nov-2026): on desktop the 24ch headline left the right half of
    // the band empty and the three counts sat in ~400 px columns, in one row.
    // Now (≥ 901 px) headline left and the counts stacked on the right; on the
    // phone, stacked under the headline as before. FAILS on the old CSS at
    // 1440: .score sat under the headline (s.left = t.left, s.top > t.bottom)
    // and the three .num shared the same top.
    test("franja-cifras r-11: en escritorio el titular y el marcador van lado a lado; en móvil, apilados", async ({
      abrir,
    }) => {
      for (const width of [390, 1440]) {
        const donde = `[${motor}] ${width} px`;
        const page = await abrir("light", width);
        await abrirPortada(page);
        const banda = cifras(page);
        await banda.scrollIntoViewIfNeeded();
        const m = await banda.evaluate((el) => {
          const caja = (q: Element | null) => {
            const r = q!.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          };
          const wrap = el.querySelector(":scope > .wrap")!;
          return {
            t: caja(el.querySelector("[data-cifras]")),
            s: caja(el.querySelector(".score")),
            nums: [...el.querySelectorAll(".score__c .num")].map((n) => caja(n)),
            wrapRight: wrap.getBoundingClientRect().right - parseFloat(getComputedStyle(wrap).paddingRight),
          };
        });
        expect(m.nums, `${donde}: tres cifras`).toHaveLength(3);
        if (width >= 901) {
          expect(m.s.left, `${donde}: el marcador va a la derecha del titular`).toBeGreaterThanOrEqual(m.t.right);
          expect(m.s.top, `${donde}: titular y marcador comparten franja`).toBeLessThan(m.t.bottom);
          expect(m.nums[1].top, `${donde}: cifras apiladas (2.ª)`).toBeGreaterThan(m.nums[0].bottom);
          expect(m.nums[2].top, `${donde}: cifras apiladas (3.ª)`).toBeGreaterThan(m.nums[1].bottom);
          expect(m.s.right, `${donde}: la banda usa el ancho`).toBeGreaterThan(m.wrapRight - 2);
        } else {
          expect(m.s.top, `${donde}: en el móvil el marcador va debajo`).toBeGreaterThanOrEqual(m.t.bottom);
          expect(Math.abs(m.s.left - m.t.left), `${donde}: alineado a la izquierda`).toBeLessThanOrEqual(1);
        }
        await page.context().close();
      }
    });

    // r-4 (30-nov-2026): «Explorar plantilla» fell under the field on the
    // iPhone and was the hero's FIRST button, before the red «Predecir …».
    // FAILS on the old code: the first .btn in .hh__top was that button.
    test("r-4: en el iPhone el primer botón del hero es el rojo y no hay «Explorar plantilla»", async ({ abrir }) => {
      for (const width of [390, 1280]) {
        const donde = `[${motor}] ${width} px`;
        const page = await abrir("light", width, 844);
        await abrirPortada(page);
        const top = hero(page).locator(".hh__top");
        await expect(hero(page).getByText("Explorar plantilla"), `${donde}: el botón viejo`).toHaveCount(0);
        await expect(top.locator('button[type="submit"]'), `${donde}: botón de enviar`).toHaveCount(0);
        await expect(top.locator("a.btn, button.btn").first(), `${donde}: primer botón`).toHaveAttribute(
          "data-hero-predict",
          "",
        );
        await page.context().close();
      }
    });

    // r-10 (30-nov-2026): the box was shadcn's `dark:bg-input/30` (30 % of
    // #2a2a2e over the cage photo) with a #a1a1aa placeholder: 1.39-2.24:1.
    // FAILS on the old code: background rgba(42, 42, 46, 0.3) (or its oklab).
    test("r-10: el buscador del hero es el campo del aire, opaco y con placeholder legible", async ({ abrir }) => {
      for (const width of [390, 1440]) {
        const donde = `[${motor}] ${width} px`;
        const page = await abrir("light", width, 844);
        await abrirPortada(page);
        const estilo = await page.locator('.hh__search input[role="combobox"]').evaluate((el) => ({
          fondo: getComputedStyle(el).backgroundColor,
          placeholder: getComputedStyle(el, "::placeholder").color,
          texto: getComputedStyle(el).color,
        }));
        expect(estilo.fondo, `${donde}: fondo del campo`).toBe(CAMPO_AIRE);
        expect(estilo.placeholder, `${donde}: color del placeholder`).toBe(PLACEHOLDER_AIRE);
        expect(estilo.texto, `${donde}: color del texto`).toBe(TEXTO_AIRE);
        await page.context().close();
      }
    });

    test("el desplegable del buscador del hero se ve entero, encima del cara a cara y oscuro", async ({
      abrir,
    }) => {
      // Resultados enlatados: el buscador real gasta cupo del limitador, y aquí
      // solo importa que la lista sea más alta que lo que queda de hero.
      const resultados = {
        fighters: Array.from({ length: 6 }, (_, i) => ({
          id: 900_000 + i,
          name: `Luchador de prueba ${i + 1}`,
          headshotUrl: null,
          nationality: "España",
        })),
        events: Array.from({ length: 3 }, (_, i) => ({
          id: 900_100 + i,
          name: `Evento de prueba ${i + 1}`,
          eventDate: `2026-10-1${i}`,
          location: "Madrid",
        })),
        news: Array.from({ length: 3 }, (_, i) => ({
          id: 900_200 + i,
          url: `https://example.com/noticia-${i + 1}`,
          headline: `Noticia de prueba ${i + 1}`,
          source: "Prueba",
          publishedAt: `2026-10-1${i}`,
        })),
      };

      for (const width of [390, 1280]) {
        const donde = `[${motor}] ${width} px, tema claro`;
        const page = await abrir("light", width);
        await page.route("**/api/search?*", (route) =>
          route.fulfill({ status: 200, json: resultados }),
        );
        await abrirPortada(page);
        const seccion = hero(page);
        const buscador = seccion.getByRole("combobox");
        await buscador.click();
        await buscador.pressSequentially("prueba", { delay: 30 });
        const lista = page.getByRole("listbox", { name: "Resultados de búsqueda" });
        await expect(lista.getByRole("option")).toHaveCount(12);

        // s22, tanda 5. ANTES el buscador iba al pie del hero y la lista colgaba
        // POR DEBAJO de él (lo que se medía es que no la cortara el borde). AHORA
        // va arriba del cara a cara y la lista cae encima de las esquinas y del
        // panel: se mide que se ve entera y por encima de lo que tapa (el punto
        // de su pie y el de su centro son de la lista), y que va oscura.
        await page.getByRole("option").last().scrollIntoViewIfNeeded();
        const medida = await seccion.evaluate((el) => {
          const caja = el.querySelector('[role="listbox"]')!.parentElement as HTMLElement;
          const r = caja.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const enLista = (y: number) => {
            const arriba = document.elementFromPoint(x, y);
            return Boolean(arriba && caja.contains(arriba));
          };
          const pie = Math.min(r.bottom - 4, window.innerHeight - 4);
          return {
            pie: enLista(pie),
            centro: enLista(Math.min(r.top + r.height / 2, window.innerHeight - 4)),
            dentroDelHero: r.bottom <= el.getBoundingClientRect().bottom,
            fondo: getComputedStyle(caja).backgroundColor,
          };
        });
        expect(medida.dentroDelHero, `${donde}: la lista se sale del hero (lo corta su overflow)`).toBe(true);
        expect(medida.pie, `${donde}: el pie de la lista queda tapado`).toBe(true);
        expect(medida.centro, `${donde}: el centro de la lista queda tapado`).toBe(true);
        expect(medida.fondo, `${donde}: fondo de la lista`).toBe(POPOVER_OSCURO);
        await page.context().close();
      }
    });

    test("la portada no desborda en horizontal de 360 a 1920, en claro y oscuro", async ({ abrir }) => {
      for (const width of ANCHOS) {
        for (const tema of ["light", "dark"] as const) {
          const page = await abrir(tema, width);
          await abrirPortada(page);
          await expectNoHorizontalOverflow(page, `[${motor}] portada a ${width} px, tema ${tema}`);
          await page.context().close();
        }
      }
    });
  });
}

// s22, tanda 5: el orden de final/v2/portada.html — hero (con su comparativa),
// Resultados del último evento y DESPUÉS la banda de cifras. ANTES el «Último
// evento» iba detrás de las cifras y de los favoritos.
test("orden-v2: el «Último evento» va antes de la banda de cifras", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  // d-2 (1-dic-2026): the section is «Resultados» now (v2 §3, aria-labelledby res-t).
  const ultimo = page.locator('section[aria-labelledby="res-t"]').first();
  test.skip((await ultimo.count()) === 0, "la base no trae un último evento con resultados");
  const banda = cifras(page);
  await expect(banda).toHaveCount(1);
  const antes = await ultimo.evaluate(
    (a, b) => (a.compareDocumentPosition(b as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    await banda.elementHandle(),
  );
  expect(antes, "el «Último evento» no va antes de la banda de cifras").toBe(true);
});
