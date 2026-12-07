import { readFileSync } from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Browser, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /fighters: la plantilla «Retransmisión» (s22, 28-nov-2026) ──────────────
//
// Maqueta: docs/experiments/2026-11-26-remodelacion/final/luchadores.html. Lo
// que se vigila (antes, el rediseño del 17-oct: 12 tarjetas redondeadas con la
// foto encajada en su zona y una barra roja al pasar el ratón):
//   · 24 por página; 2 columnas en el móvil, 3 hasta 1100 px y 4 desde ahí.
//   · La tarjeta ENTERA es UN enlace a /fighters/<id>, con el nombre como
//     nombre accesible y sin enlaces anidados; récord, división, país y
//     guardia en la descripción; la foto, oculta al lector.
//   · Opción A (luchadores-a, 7-dic-2026), «Cromo sin caja»: sin recuadro. El
//     luchador, recortado, se apoya en una línea de 2 px (.fc__suelo); la foto
//     entera dentro de su zona (contain, abajo), sin salirse por los lados.
//   · En el móvil (≤ 900 px) solo el buscador a la vista: los cuatro <select>
//     detrás de «Filtros y orden», con aria-expanded de verdad.
//   · «Mostrando 24 de 2.904», no «of 2904».
//   · Sin desbordamiento horizontal de 360 a 1920.
//   · Al pasar el ratón Y con el foco del teclado la foto sube 5 px y la línea
//     se pone roja; sin transición con prefers-reduced-motion.
//   · Las sugerencias del buscador no quedan cortadas por nada.
//   · Si un nombre ocupa dos líneas, el récord de la fila sigue alineado.
//   · Las fotos de cuerpo entero de ufc.com se recortan desde arriba.
//
// Corre en Chromium Y en WebKit (el dueño mira en un iPhone). Un solo proyecto
// (escritorio-light): cada test recorre sus tamaños.
//
// 🪤 Las fotos externas se sirven ENLATADAS con su proporción real (ufc.com
// 256×160, ESPN ≈ 350×254).
//
// 🪤 Las tarjetas entran con una animación CSS escalonada: medir antes de que
// acabe compara tarjetas a alturas distintas. esperarTarjetas() espera a que
// acaben TODAS las animaciones de dentro de la rejilla, sea cual sea su nombre.

type Motor = "chromium" | "webkit";

const FIXTURES = path.join(__dirname, "fixtures");
const FOTO_UFC = readFileSync(path.join(FIXTURES, "luchadores-headshot-256x160.png"));
const FOTO_ESPN = readFileSync(path.join(FIXTURES, "careo-headshot.png"));

const ANCHOS = [360, 390, 768, 1024, 1280, 1920];
const POR_PAGINA = 24;

const DESPLEGABLES = ["#filter-weight-class", "#filter-nationality", "#filter-stance", "#filter-sort"];

const test = base.extend<{ motor: Motor; pagina: Page }, { abrirWebkit: () => Promise<Browser> }>({
  motor: ["chromium", { option: true }],
  // WebKit se lanza a mano, una vez por worker: los proyectos del config son Chromium.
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
  // Contexto nuevo por test y SIN service worker: el de la PWA sirve el CSS viejo.
  pagina: async ({ motor, browser, abrirWebkit, baseURL }, ofrecer) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    const contexto = await navegador.newContext({
      baseURL,
      colorScheme: "light",
      viewport: { width: 1280, height: 900 },
      serviceWorkers: "block",
    });
    const page = await contexto.newPage();
    await page.route("**/*", (route) => {
      const peticion = route.request();
      const url = peticion.url();
      if (url.startsWith(baseURL ?? "http://localhost")) return route.continue();
      if (peticion.resourceType() !== "image") return route.abort();
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: url.includes("espncdn.com") ? FOTO_ESPN : FOTO_UFC,
      });
    });
    // Registradas DESPUÉS del comodín, estas ganan.
    await page.route("**/api/live/now", (route) =>
      route.fulfill({ status: 200, json: { phase: "none" } }),
    );
    await page.route("**/api/fighters/search*", (route) => route.abort());
    await ofrecer(page);
    await contexto.close();
  },
});

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "cada test recorre sus tamaños y motores: basta un proyecto",
  );
});

// Las tarjetas de la plantilla (la cabecera, el pie y las sugerencias no van aquí).
const TARJETAS = '[data-testid="roster-grid"] a[href^="/fighters/"]';

async function esperarTarjetas(pagina: Page) {
  await expect(pagina.locator(TARJETAS).first()).toBeVisible();
  // Hasta que acabe la entrada escalonada de todas las tarjetas (cualquier
  // animación CSS cuyo elemento esté dentro de la rejilla).
  await expect
    .poll(() =>
      pagina.evaluate(() => {
        const rejilla = document.querySelector('[data-testid="roster-grid"]');
        return document.getAnimations().every((a) => {
          const objetivo = (a.effect as KeyframeEffect | null)?.target;
          return !objetivo || !rejilla?.contains(objetivo) || a.playState === "finished";
        });
      }),
    )
    .toBe(true);
}

async function abrir(pagina: Page, ruta: string, ancho: number, alto = 900) {
  await pagina.setViewportSize({ width: ancho, height: alto });
  await pagina.goto(ruta);
  await esperarTarjetas(pagina);
}

for (const motor of ["chromium", "webkit"] as const) {
  test.describe(motor, () => {
    test.use({ motor });

    test("24 por página, en 2 columnas a 390, 3 a 768 y a 1024, y 4 a 1280", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 390);
      for (const [ancho, columnas] of [
        [390, 2],
        [768, 3],
        [1024, 3],
        [1280, 4],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: 900 });
        const medida = await pagina.evaluate((selector) => {
          const tarjetas = [...document.querySelectorAll<HTMLElement>(selector)];
          const arriba = tarjetas[0]?.getBoundingClientRect().top ?? NaN;
          const enFila = tarjetas.filter(
            (t) => Math.abs(t.getBoundingClientRect().top - arriba) < 1,
          ).length;
          const rejilla = document.querySelector<HTMLElement>('[data-testid="roster-grid"]');
          const pistas = rejilla
            ? getComputedStyle(rejilla).gridTemplateColumns.split(" ").filter(Boolean).length
            : 0;
          return { total: tarjetas.length, enFila, pistas };
        }, TARJETAS);
        expect(medida.total, `[${motor}] ${ancho} px: una página son ${POR_PAGINA} tarjetas`).toBe(POR_PAGINA);
        expect(medida.pistas, `[${motor}] ${ancho} px: columnas de la rejilla`).toBe(columnas);
        expect(medida.enFila, `[${motor}] ${ancho} px: tarjetas en la primera fila`).toBe(columnas);
      }
    });

    test("cada tarjeta es UN enlace a /fighters/<id> con el nombre como nombre accesible", async ({
      pagina,
    }) => {
      await abrir(pagina, "/fighters", 1280);
      const tarjetas = pagina.locator(TARJETAS);
      await expect(tarjetas).toHaveCount(POR_PAGINA);

      const datos = await tarjetas.evaluateAll((enlaces) =>
        enlaces.map((a) => ({
          href: a.getAttribute("href"),
          anidados: a.querySelectorAll("a").length,
          dentroDeOtro: a.parentElement?.closest("a") !== null,
          nombre: (a.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .join(" ")
            .trim(),
          conFoto: a.querySelector('[data-testid="roster-card-photo"] img') !== null,
          apodo: a.querySelector(".fc__nick")?.textContent?.trim() ?? "",
          describe: (a.getAttribute("aria-describedby") ?? "")
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .join(" "),
          fotoOculta: a.querySelector('[data-testid="roster-card-photo"]')?.getAttribute("aria-hidden"),
          conRecord: /\d+-\d+-\d+/.test(a.textContent ?? ""),
        })),
      );
      const hrefs = new Set<string>();
      for (const [i, d] of datos.entries()) {
        expect(d.href, `tarjeta ${i}`).toMatch(/^\/fighters\/\d+$/);
        expect(d.anidados, `tarjeta ${i}: enlaces anidados`).toBe(0);
        expect(d.dentroDeOtro, `tarjeta ${i}: está dentro de otro enlace`).toBe(false);
        expect(d.nombre.length, `tarjeta ${i}: sin nombre accesible`).toBeGreaterThan(0);
        expect(d.conFoto, `tarjeta ${i}: la foto no está dentro del enlace`).toBe(true);
        expect(d.conRecord, `tarjeta ${i}: el récord no está dentro del enlace`).toBe(true);
        expect(d.describe, `tarjeta ${i}: la descripción no lleva el récord`).toMatch(/\d+-\d+-\d+/);
        expect(d.describe, `tarjeta ${i}: la descripción no dice la nacionalidad`).toContain("Nacionalidad:");
        expect(d.describe, `tarjeta ${i}: la descripción no dice la guardia`).toContain("Guardia:");
        if (d.apodo) {
          expect(d.describe, `tarjeta ${i}: el apodo no se anuncia`).toContain(d.apodo);
        }
        expect(d.fotoOculta, `tarjeta ${i}: la foto repite el nombre al lector`).toBe("true");
        hrefs.add(d.href!);
      }
      expect(hrefs.size, "dos tarjetas apuntan al mismo luchador").toBe(POR_PAGINA);

      const primero = datos[0]!;
      const enlace = pagina.getByRole("link", { name: primero.nombre, exact: true });
      await expect(enlace).toHaveCount(1);
      await expect(enlace).toHaveAttribute("href", primero.href!);
    });

    test("en el móvil los desplegables esperan detrás de «Filtros y orden»", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 390);
      await esperarHidratacion(pagina);

      const boton = pagina.getByRole("button", { name: /Filtros y orden/ });
      await expect(boton).toBeVisible();
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      await expect(boton).toContainText("Peso, país, guardia");
      const alto = (await boton.boundingBox())!.height;
      expect(alto, "el botón mide al menos 44 px de alto (diana táctil)").toBeGreaterThanOrEqual(44);

      const controla = await boton.getAttribute("aria-controls");
      expect(controla, "el botón dice qué despliega").toBeTruthy();
      const panel = pagina.locator(`#${controla}`);
      for (const desplegable of DESPLEGABLES) {
        await expect(panel.locator(desplegable), `${desplegable} dentro del panel`).toHaveCount(1);
        await expect(pagina.locator(desplegable), `${desplegable} oculto`).toBeHidden();
      }
      await expect(pagina.getByRole("combobox", { name: "Buscar por nombre del luchador" })).toBeVisible();

      await boton.click();
      await expect(boton).toHaveAttribute("aria-expanded", "true");
      for (const desplegable of DESPLEGABLES) {
        await expect(pagina.locator(desplegable), `${desplegable} visible`).toBeVisible();
        // Native <select>, 56 px tall like the search box (final/luchadores.html).
        await expect(pagina.locator(desplegable)).toHaveJSProperty("tagName", "SELECT");
      }

      await boton.click();
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      for (const desplegable of DESPLEGABLES) {
        await expect(pagina.locator(desplegable), `${desplegable} oculto otra vez`).toBeHidden();
      }
    });

    test("con filtros activos el botón del móvil dice cuántos, y en escritorio no existe", async ({
      pagina,
    }) => {
      await abrir(pagina, "/fighters?stance=Southpaw&sort=wins", 390);
      const boton = pagina.getByRole("button", { name: /Filtros y orden/ });
      await expect(boton).toContainText("2 activos");
      // Cerrado al cargar: las tarjetas quedan arriba.
      await expect(boton).toHaveAttribute("aria-expanded", "false");
      await expect(pagina.locator("#filter-stance")).toBeHidden();
      // Los <select> llegan con el valor de la URL.
      await expect(pagina.locator("#filter-stance")).toHaveValue("Southpaw");
      await expect(pagina.locator("#filter-sort")).toHaveValue("wins");
      // Y «Restablecer filtros» sale (sin filtros no sale: no hay nada que quitar).
      await expect(pagina.getByRole("link", { name: "Restablecer filtros" })).toHaveAttribute("href", "/fighters");
      // El filtro activo, como un chip que lo quita.
      await expect(pagina.getByRole("link", { name: /Quitar el filtro .*Zurda/ })).toHaveAttribute(
        "href",
        "/fighters?sort=wins",
      );

      await pagina.setViewportSize({ width: 1280, height: 900 });
      await expect(boton).toBeHidden();
      for (const desplegable of DESPLEGABLES) {
        await expect(pagina.locator(desplegable), `${desplegable} en escritorio`).toBeVisible();
      }
    });

    test("sin filtros no hay «Restablecer filtros», y la cabecera lleva un solo h1", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 1280);
      await expect(pagina.getByRole("link", { name: "Restablecer filtros" })).toHaveCount(0);
      const h1 = pagina.locator("h1:visible");
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText("Luchadores");
      // El titular escrito con el dato y el enlace al Salón.
      await expect(pagina.locator(".lh__t")).toContainText(/llevan cinturón/);
      await expect(pagina.locator(".lh__t").getByRole("link", { name: "Salón de la Fama" })).toHaveAttribute(
        "href",
        "/salon-de-la-fama",
      );
    });

    test("el resumen dice «de» con punto de millares, no «of», y cuenta la banda y la plantilla", async ({
      pagina,
    }) => {
      await abrir(pagina, "/fighters", 1280);
      const resumen = pagina.locator("main p", { hasText: /^Mostrando/ });
      await expect(resumen).toHaveCount(1);
      const texto = ((await resumen.textContent()) ?? "").replace(/\s+/g, " ").trim();
      expect(texto).not.toMatch(/\bof\b/);
      // luchadores-a: en pantalla, los campeones de la banda + 24 de la plantilla.
      const enPantalla = await pagina.locator('[data-testid="roster-card"]').count();
      expect(enPantalla).toBeGreaterThan(POR_PAGINA);
      expect(texto).toMatch(new RegExp(`^Mostrando ${enPantalla} de \\d{1,3}(\\.\\d{3})+ luchadores$`));
      // El de debajo del botón dice lo mismo.
      const total = texto.match(/de (\S+) luchadores/)![1];
      await expect(pagina.getByTestId("roster-more-count")).toHaveText(`Mostrando ${enPantalla} de ${total}`);
    });

    test("sin desbordamiento horizontal de 360 a 1920, en claro y en oscuro", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 360);
      for (const tema of ["light", "dark"] as const) {
        await pagina.emulateMedia({ colorScheme: tema });
        for (const ancho of ANCHOS) {
          await pagina.setViewportSize({ width: ancho, height: 900 });
          await expectNoHorizontalOverflow(pagina, `[${motor}] /fighters a ${ancho} px (${tema})`);
        }
      }
    });

    test("sin recuadro: la foto entera se apoya en la línea de 2 px y no se sale por los lados", async ({
      pagina,
    }) => {
      // Ventana muy alta: las fotos van en lazy y tienen que cargar TODAS.
      await abrir(pagina, "/fighters", 360, 6000);
      for (const ancho of ANCHOS) {
        await pagina.setViewportSize({ width: ancho, height: 6000 });
        await expect
          .poll(() =>
            pagina.evaluate((selector) =>
              [...document.querySelectorAll<HTMLImageElement>(`${selector} [data-testid="roster-card-photo"] img`)].every(
                (img) => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0,
              ),
            TARJETAS),
          )
          .toBe(true);

        const medidas = await pagina.evaluate((selector) =>
          [...document.querySelectorAll<HTMLElement>(selector)].map((tarjeta) => {
            const escenario = tarjeta.querySelector<HTMLElement>('[data-testid="roster-card-photo"]');
            const suelo = tarjeta.querySelector<HTMLElement>(".fc__suelo");
            const img = escenario?.querySelector("img");
            if (!escenario || !suelo || !img) return null;
            const t = tarjeta.getBoundingClientRect();
            const e = escenario.getBoundingClientRect();
            const l = suelo.getBoundingClientRect();
            const c = img.getBoundingClientRect();
            const estilo = getComputedStyle(tarjeta);
            return {
              cuerpoEntero: decodeURIComponent(img.src).includes("athlete_bio_full_body"),
              ajuste: getComputedStyle(img).objectFit,
              posicion: getComputedStyle(img).objectPosition,
              recorta: getComputedStyle(escenario).overflow,
              escenarioAlto: e.height,
              escenarioAbajo: e.bottom,
              lineaArriba: l.top,
              lineaAlto: l.height,
              lineaAncho: l.width,
              tarjetaAncho: t.width,
              fotoAbajo: c.bottom,
              fotoIzq: c.left,
              fotoDer: c.right,
              tarjetaIzq: t.left,
              tarjetaDer: t.right,
              // sin recuadro: ni borde, ni sombra, ni fondo en la tarjeta
              caja: [estilo.borderTopWidth, estilo.boxShadow, estilo.backgroundColor].join(" | "),
            };
          }),
        TARJETAS);

        expect(medidas.length, `${ancho} px: tarjetas`).toBe(POR_PAGINA);
        for (const [i, m] of medidas.entries()) {
          const donde = `[${motor}] ${ancho} px, tarjeta ${i}`;
          expect(m, `${donde}: sin zona de foto, línea o <img>`).not.toBeNull();
          const d = m!;
          expect(d.caja, `${donde}: la tarjeta tiene recuadro`).toBe("0px | none | rgba(0, 0, 0, 0)");
          // La maqueta: 200 px de foto en ordenador, 150 en el móvil.
          expect(d.escenarioAlto, `${donde}: alto de la foto`).toBe(ancho <= 640 ? 150 : 200);
          expect(d.ajuste, `${donde}: la foto no va entera`).toBe(d.cuerpoEntero ? "cover" : "contain");
          expect(d.posicion, `${donde}: posición de la foto`).toMatch(d.cuerpoEntero ? /^50% 0(%|px)$/ : /^50% 100%$/);
          expect(["hidden", "clip"], `${donde}: la zona no recorta`).toContain(d.recorta);
          // De pie sobre la línea: la foto acaba donde empieza la línea, de 2 px y tan ancha como la tarjeta.
          expect(Math.abs(d.fotoAbajo - d.escenarioAbajo), `${donde}: la foto no llega abajo`).toBeLessThanOrEqual(1);
          expect(Math.abs(d.lineaArriba - d.escenarioAbajo), `${donde}: la línea no está bajo la foto`).toBeLessThanOrEqual(1);
          expect(d.lineaAlto, `${donde}: grosor de la línea`).toBeCloseTo(2, 0);
          expect(Math.abs(d.lineaAncho - d.tarjetaAncho), `${donde}: la línea no cruza la tarjeta`).toBeLessThanOrEqual(1);
          expect(d.fotoIzq, `${donde}: la foto se va por la izquierda`).toBeGreaterThanOrEqual(d.tarjetaIzq - 1);
          expect(d.fotoDer, `${donde}: la foto se va por la derecha`).toBeLessThanOrEqual(d.tarjetaDer + 1);
        }
      }
    });

    test("al pasar el ratón y con el foco del teclado, la foto sube y la línea se pone roja", async ({
      pagina,
    }) => {
      await abrir(pagina, "/fighters", 1280);
      const tarjeta = pagina.locator(`${TARJETAS}:not([data-champion])`).first();
      const estado = () =>
        tarjeta.evaluate((a) => {
          const foto = a.querySelector<HTMLElement>('[data-testid="roster-card-photo"] .fc__img');
          const suelo = a.querySelector<HTMLElement>(".fc__suelo");
          const sonda = document.createElement("span");
          sonda.style.color = "var(--acc)";
          a.appendChild(sonda);
          const rojo = getComputedStyle(sonda).color;
          sonda.remove();
          return {
            foto: foto ? getComputedStyle(foto).transform : "sin caja",
            suelo: suelo ? getComputedStyle(suelo).backgroundColor : "sin línea",
            rojo,
          };
        });
      const reposo = await estado();
      expect(reposo.foto).toBe("none");
      expect(reposo.suelo, "en reposo la línea ya es roja").not.toBe(reposo.rojo);

      await tarjeta.hover();
      // translateY(-5px) → matrix(1, 0, 0, 1, 0, -5).
      await expect.poll(async () => (await estado()).foto).toMatch(/^matrix\(1, 0, 0, 1, 0, -5\)$/);
      await expect.poll(async () => (await estado()).suelo, { message: "la línea no se pone roja" }).toBe(reposo.rojo);

      await pagina.mouse.move(1, 1);
      await expect.poll(async () => (await estado()).foto).toBe("none");
      // 🪤 Tab no vale en los dos motores (WebKit se salta los enlaces): un foco
      // puesto justo después de usar el TECLADO enciende :focus-visible.
      await pagina.keyboard.press("Shift");
      await tarjeta.focus();
      await expect(tarjeta).toBeFocused();
      expect(await tarjeta.evaluate((a) => a.matches(":focus-visible")), "sin :focus-visible").toBe(true);
      await expect.poll(async () => (await estado()).foto).toMatch(/^matrix\(1, 0, 0, 1, 0, -5\)$/);
      await expect.poll(async () => (await estado()).suelo, { message: "con el foco la línea no se pone roja" }).toBe(reposo.rojo);
      // El foco se ve: contorno sólido de 2 px separado de la tarjeta.
      const contorno = await tarjeta.evaluate((a) => {
        const e = getComputedStyle(a);
        return [e.outlineStyle, e.outlineWidth, e.outlineOffset].join(" ");
      });
      expect(contorno).toBe("solid 2px 4px");
    });

    test("con prefers-reduced-motion la foto y la línea no se animan", async ({ pagina }) => {
      const medir = () =>
        pagina.locator(TARJETAS).first().evaluate((a) => {
          const foto = a.querySelector<HTMLElement>('[data-testid="roster-card-photo"] .fc__img');
          const suelo = a.querySelector<HTMLElement>(".fc__suelo");
          const segundos = (valor: string) =>
            Math.max(...valor.split(",").map((v) => (v.trim().endsWith("ms") ? parseFloat(v) / 1000 : parseFloat(v))));
          return {
            foto: foto ? segundos(getComputedStyle(foto).transitionDuration) : -1,
            suelo: suelo ? segundos(getComputedStyle(suelo).transitionDuration) : -1,
          };
        });

      await pagina.emulateMedia({ reducedMotion: "no-preference" });
      await abrir(pagina, "/fighters", 1280);
      for (const [que, s] of Object.entries(await medir())) {
        expect(s, `${que}: sin reduced-motion debería animarse`).toBeGreaterThanOrEqual(0.15);
      }

      await pagina.emulateMedia({ reducedMotion: "reduce" });
      for (const [que, s] of Object.entries(await medir())) {
        expect(s, `${que}: transición con reduced-motion`).toBeGreaterThanOrEqual(0);
        expect(s, `${que}: transición con reduced-motion`).toBeLessThanOrEqual(0.001);
      }
    });

    test("si un nombre ocupa dos líneas, el récord de su fila sigue alineado", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 360);
      // luchadores-a: con los nombres de la maqueta (22 / 19 px, muy estrechos)
      // ningún nombre de la primera página parte en dos. El caso se fuerza: la
      // primera tarjeta lleva un nombre real de los largos de la base, repetido
      // («Yoshihiro Akiyama Yoshihiro Akiyama», que parte a cualquier ancho).
      await pagina.locator(`${TARJETAS} .fc__name`).first().evaluate((n) => {
        n.textContent = "Yoshihiro Akiyama Yoshihiro Akiyama Yoshihiro Akiyama";
      });
      let partidos = 0;
      for (const ancho of [360, 390, 768, 1024]) {
        await pagina.setViewportSize({ width: ancho, height: 900 });
        const filas = await pagina.evaluate((selector) => {
          const porFila = new Map<number, { record: number; lineasNombre: number }[]>();
          for (const tarjeta of document.querySelectorAll<HTMLElement>(selector)) {
            const fila = Math.round(tarjeta.getBoundingClientRect().top);
            const nombre = tarjeta.querySelector<HTMLElement>(".fc__name");
            const record = tarjeta.querySelector<HTMLElement>(".fc__meta");
            if (!nombre || !record) continue;
            const alto = parseFloat(getComputedStyle(nombre).lineHeight);
            porFila.set(fila, [
              ...(porFila.get(fila) ?? []),
              {
                record: record.getBoundingClientRect().top,
                lineasNombre: Math.round(nombre.getBoundingClientRect().height / alto),
              },
            ]);
          }
          return [...porFila.values()];
        }, TARJETAS);
        expect(filas.flat().length, `${ancho} px: tarjetas medidas`).toBe(POR_PAGINA);
        for (const [f, fila] of filas.entries()) {
          partidos += fila.filter((t) => t.lineasNombre > 1).length;
          const donde = `[${motor}] ${ancho} px, fila ${f} (líneas de nombre: ${fila.map((t) => t.lineasNombre).join("/")})`;
          const records = fila.map((t) => t.record);
          expect(Math.max(...records) - Math.min(...records), `${donde}: récords desalineados`).toBeLessThanOrEqual(1);
        }
      }
      expect(partidos, "ningún nombre ocupa dos líneas: la prueba no mira el caso").toBeGreaterThan(0);
    });

    test("«/» lleva al buscador, y en la página 1 «Anterior» sigue en su caja, apagado", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 1280);
      await esperarHidratacion(pagina);
      const buscador = pagina.getByRole("combobox", { name: "Buscar por nombre del luchador" });

      // La tecla «/» de la maqueta: se ve en escritorio, oculta al lector.
      const tecla = pagina.locator(".search kbd");
      await expect(tecla, "falta la tecla «/» del buscador").toHaveText("/");
      await expect(tecla).toHaveAttribute("aria-hidden", "true");
      await expect(tecla).toBeVisible();
      await pagina.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await pagina.keyboard.press("/");
      await expect(buscador, "«/» no lleva el foco al buscador").toBeFocused();
      await expect(buscador, "la «/» se escribe en la caja").toHaveValue("");
      // Escribiendo en un campo, «/» es una barra y nada más.
      await buscador.fill("a");
      await pagina.keyboard.press("/");
      await expect(buscador).toHaveValue("a/");

      // Las páginas esperan plegadas bajo «o ve por páginas» (luchadores-a).
      await pagina.locator(".more__pages > summary").click();
      // El lado sin destino: un span con la misma caja de 44 × 44 y su marco, apagado.
      const apagado = pagina.locator('.pag span.pag__s[aria-disabled="true"]');
      await expect(apagado).toHaveCount(1);
      const caja = await apagado.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const estilo = getComputedStyle(el);
        return { ancho: r.width, alto: r.height, sombra: estilo.boxShadow, opacidad: Number(estilo.opacity) };
      });
      expect(caja.alto).toBeGreaterThanOrEqual(44);
      expect(caja.ancho).toBeGreaterThanOrEqual(44);
      expect(caja.sombra, "«Anterior» apagado sin el marco de las demás").toMatch(/inset/);
      expect(caja.opacidad).toBeLessThan(1);
    });

    test("en el móvil las sugerencias del buscador no quedan cortadas", async ({ pagina }) => {
      // Diez sugerencias enlatadas. Registrada DESPUÉS del abort del fixture: esta gana.
      await pagina.route("**/api/fighters/search*", (route) =>
        route.fulfill({
          status: 200,
          json: Array.from({ length: 10 }, (_, i) => ({
            id: 900000 + i,
            name: `Jon Prueba ${i + 1}`,
            headshotUrl: null,
            nationality: "Spain",
          })),
        }),
      );
      await abrir(pagina, "/fighters", 390, 844);
      await esperarHidratacion(pagina);
      const buscador = pagina.getByRole("combobox", { name: "Buscar por nombre del luchador" });
      await buscador.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80));
      await buscador.fill("jon");
      const ultima = pagina.getByRole("option", { name: /Jon Prueba 10/ });
      await expect(ultima).toHaveCount(1);
      await expect(buscador).toHaveAttribute("aria-expanded", "true");
      const lista = pagina.locator(`#${await buscador.getAttribute("aria-controls")}`);
      await expect(lista).toBeVisible();
      await expect(lista).toHaveAttribute("role", "listbox");

      const medida = await lista.evaluate((caja) => {
        const r = caja.getBoundingClientRect();
        const recortan: string[] = [];
        for (let el = caja.parentElement; el && el !== document.body; el = el.parentElement) {
          if (["hidden", "clip", "auto", "scroll"].includes(getComputedStyle(el).overflowY)) {
            const e = el.getBoundingClientRect();
            if (e.bottom < r.bottom - 1) {
              recortan.push(`${el.tagName}.${String(el.className).slice(0, 60)} acaba en ${Math.round(e.bottom)}`);
            }
          }
        }
        const punto = document.elementFromPoint(r.left + r.width / 2, r.bottom - 6);
        return { abajo: r.bottom, alto: window.innerHeight, recortan, tocaLaLista: punto !== null && caja.contains(punto) };
      });
      expect(medida.recortan, "un antepasado corta la lista de sugerencias").toEqual([]);
      expect(medida.abajo, "la lista se sale de la ventana").toBeLessThanOrEqual(medida.alto);
      expect(medida.tocaLaLista, "el final de la lista queda tapado").toBe(true);

      // axe con la lista ABIERTA: nada interactivo dentro de un option
      // (nested-interactive, WCAG 4.1.2). Antes el <a> iba dentro del li[role=option].
      const axe = await new AxeBuilder({ page: pagina })
        .include(`#${await buscador.getAttribute("aria-controls")}`)
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        axe.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} nodos`),
        `[${motor}] axe con las sugerencias abiertas`,
      ).toEqual([]);

      // Teclado: ↓ marca la primera (aria-activedescendant), Escape cierra.
      await buscador.press("ArrowDown");
      const activa = await buscador.getAttribute("aria-activedescendant");
      expect(activa, "↓ no marca ninguna sugerencia").toBeTruthy();
      await expect(pagina.locator(`#${activa}`)).toHaveAttribute("aria-selected", "true");
      await buscador.press("Escape");
      await expect(lista).toBeHidden();
      await expect(buscador).toHaveAttribute("aria-expanded", "false");

      // Y la última sugerencia se alcanza desplazando la lista, y lleva a su ficha.
      await buscador.fill("jon ");
      await expect(ultima).toBeVisible();
      await ultima.scrollIntoViewIfNeeded();
      await expect(ultima).toBeInViewport({ ratio: 1 });
      const visible = await ultima.evaluate((b) => {
        const r = b.getBoundingClientRect();
        const punto = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return punto !== null && b.contains(punto);
      });
      expect(visible, "la última sugerencia queda tapada").toBe(true);
      // La opción ES el enlace (role=option sobre el <a>): lleva a su ficha.
      await expect(ultima).toHaveAttribute("href", "/fighters/900009");
    });

    test("las fotos de cuerpo entero de ufc.com se recortan desde arriba", async ({ pagina }) => {
      // ~60 luchadores tienen athlete_bio_full_body (cabeza-muslo, 460×700).
      await abrir(pagina, "/fighters?q=Livingston", 1280);
      const ajustes = await pagina.evaluate(
        (selector) =>
          [...document.querySelectorAll<HTMLImageElement>(`${selector} [data-testid="roster-card-photo"] img`)]
            .filter((img) => decodeURIComponent(img.src).includes("athlete_bio_full_body"))
            .map((img) => ({ ajuste: getComputedStyle(img).objectFit, posicion: getComputedStyle(img).objectPosition })),
        TARJETAS,
      );
      expect(ajustes.length, "ninguna foto athlete_bio_full_body en ?q=Livingston").toBeGreaterThan(0);
      for (const a of ajustes) {
        expect(a.ajuste).toBe("cover");
        expect(a.posicion).toMatch(/^50% 0(%|px)$/);
      }
    });

    // s22 (28-nov), the reviewer: in WebKit, «Luchadores» opened with the
    // keyboard and then a MOUSE click on a link closed the list on mousedown
    // (WebKit does not focus a link on click: the button blurred with
    // relatedTarget = null) and the click never reached «Salón de la Fama».
    test("abierto con el teclado, un clic del ratón en «Salón de la Fama» lleva allí", async ({ pagina }) => {
      await abrir(pagina, "/fighters", 1280);
      await esperarHidratacion(pagina);
      const nav = pagina.locator('header nav[aria-label="Navegación principal"]:not(#mobile-nav)');
      const boton = nav.getByRole("button", { name: "Luchadores", exact: true });
      await boton.focus();
      await pagina.keyboard.press("Enter");
      await expect(boton).toHaveAttribute("aria-expanded", "true");
      const salon = pagina.locator("#nav-luchadores").getByRole("link", { name: /Salón de la Fama/ });
      const caja = await salon.boundingBox();
      expect(caja, "el enlace del desplegable no se ve").not.toBeNull();
      await pagina.mouse.click(caja!.x + caja!.width / 2, caja!.y + caja!.height / 2);
      await pagina.waitForURL(/\/salon-de-la-fama$/);
    });

    // A phone hides the pages between 1, the current one and the last
    // (.pag__mid): the «…» has to stand where THOSE jump (before, page 5 read
    // «1 5 … 121» on a phone, as if they were next to each other).
    test("en el móvil la página 5 se lee «1 … 5 … N», y en escritorio «1 2 3 4 5 6 … N»", async ({ pagina }) => {
      const leer = () =>
        pagina.locator(".pag").evaluate((nav) =>
          [...nav.children]
            .filter((el) => !el.classList.contains("pag__s") && getComputedStyle(el).display !== "none")
            .map((el) => (el.textContent ?? "").trim())
            .join(" "),
        );
      await abrir(pagina, "/fighters?page=5", 390);
      expect(await leer()).toMatch(/^1 … 5 … \d+$/);
      await abrir(pagina, "/fighters?page=5", 1280);
      expect(await leer()).toMatch(/^1 2 3 4 5 6 … \d+$/);
    });

    test("el enlace al Salón de la entradilla es una diana de 32 px a 390 y a 768", async ({ pagina }) => {
      for (const ancho of [390, 768]) {
        await abrir(pagina, "/fighters", ancho);
        const enlace = pagina.locator(".lh__t").getByRole("link", { name: "Salón de la Fama" });
        const alto = await enlace.evaluate((el) => el.getBoundingClientRect().height);
        expect(alto, `a ${ancho} px la diana mide ${alto} px`).toBeGreaterThanOrEqual(32);
      }
    });
  });
}
