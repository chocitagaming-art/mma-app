import { test, expect, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// ── Fase 13B · tema, navegación, modales y acordeón ────────────────────────
//
// Es el ÚNICO fichero nuevo de la fase 13 que corre en varios proyectos, y es a
// propósito: aquí el viewport SÍ cambia el resultado (la hamburguesa es
// `lg:hidden`, el flyout es `hidden lg:flex`). Puede permitírselo porque NO
// toca ni una ruta con freno: `/api/live/now` y `/api/health` no tienen
// limitador, y sin favoritos en localStorage la portada no llama a
// `/api/fighters/upcoming`.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

// El chip "En vivo" de la cabecera es un componente cliente que aparece o no
// según el CALENDARIO REAL, y cuando aparece añade un <a href="/en-vivo"> que
// colisiona con el del pie. Se neutraliza en todo el fichero para que los tests
// no dependan de si hay velada esta noche.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/live/now", (route) =>
    route.fulfill({ status: 200, json: { phase: "none" } }),
  );
});

// The home page, /en-vivo and the event pages mount YouTube players on their
// own (the turn manager): they get the fake YouTube of e2e/helpers.ts.
test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

const esEscritorio = (nombre: string) => nombre.startsWith("escritorio");

// La puerta de hidratación vive en helpers.ts desde el 28-sep-2026, porque
// e2e/portada-p4p.spec.ts la necesita igual (el clic en una pestaña antes de
// hidratar se pierde).
const esOscuro = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains("dark"));

// d-9 «todo negro» (owner, 8-dic-2026): there is no light theme and no theme
// button any more. The worst case is checked on purpose: the system asks for
// light AND an old visitor kept «light» in localStorage from the old button.
test("todo negro: con el sistema en claro y un «light» guardado, la web sale oscura y sin botón de tema", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("theme", "light"));
  await page.goto("/");
  await esperarHidratacion(page);

  expect(await esOscuro(page)).toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.classList.contains("light")),
  ).toBe(false);
  // The page itself paints dark: the body's background is near black.
  const fondo = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const [r, g, b] = (fondo.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  expect(Math.max(r, g, b), `fondo del body: ${fondo}`).toBeLessThan(40);
  expect(
    await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),
  ).toBe("dark");

  // No theme button, neither on desktop nor on the phone bar.
  await expect(page.getByRole("button", { name: "Cambiar tema" })).toHaveCount(0);
  await expect(page.locator(".c1__tg-s")).toHaveCount(0);

  // And no empty slot where the phone's button was: the phone bar has three
  // tracks (menu, mark, chip), not four.
  if (!esEscritorio(testInfo.project.name)) {
    const pistas = await page
      .locator(".c1__bar")
      .first()
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
    if ((page.viewportSize()?.width ?? 0) <= 980) expect(pistas).toBe(3);
  }

  // It stays dark after a reload too.
  await page.reload();
  await esperarHidratacion(page);
  expect(await esOscuro(page)).toBe(true);
});

test("el menú móvil se abre, se cierra con Escape y devuelve el foco", async ({ page }, testInfo) => {
  test.skip(esEscritorio(testInfo.project.name), "la hamburguesa es lg:hidden");

  await page.goto("/");
  await esperarHidratacion(page);

  // 🪤 El locator va por `aria-controls` y NO por el aria-label: al abrir, el
  // label pasa de "Abrir menú" a "Cerrar menú" y un locator por nombre guardado
  // en una constante dejaría de casar en el segundo uso.
  const hamburguesa = page.locator('button[aria-controls="mobile-nav"]');
  // 🪤 Y el nav va por id: hay DOS <nav aria-label="Navegación principal">
  // (escritorio y móvil), así que el rol con nombre viola strict mode.
  const navMovil = page.locator("#mobile-nav");

  await expect(hamburguesa).toBeVisible();
  await expect(hamburguesa).toHaveAttribute("aria-expanded", "false");
  await expect(navMovil).toBeHidden();

  await hamburguesa.click();
  await expect(hamburguesa).toHaveAttribute("aria-expanded", "true");
  await expect(navMovil).toBeVisible();

  // El enlace se busca DENTRO del menú: "Enfrentamiento" suelto son 3 nodos en
  // el DOM (nav escritorio, nav móvil y pie).
  await expect(navMovil.getByRole("link", { name: "Enfrentamiento", exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(navMovil).toBeHidden();
  await expect(hamburguesa).toHaveAttribute("aria-expanded", "false");
  await expect(hamburguesa).toBeFocused();
});

// s22 (28-nov): «Luchadores» is a DISCLOSURE, not a menu. Until then it imitated
// role=menu (aria-haspopup="menu", role=menuitem) without the arrow keys a menu
// promises. Now: a <button> with aria-expanded + aria-controls that shows a list
// of plain links; Enter/Space or a click opens it, Escape closes it and gives the
// focus back to the button, a click outside closes it. No role=menu anywhere.
test("el desplegable «Luchadores» es un botón que despliega enlaces normales", async ({ page }, testInfo) => {
  test.skip(!esEscritorio(testInfo.project.name), "el desplegable solo existe en la cabecera de escritorio");

  await page.goto("/");
  await esperarHidratacion(page);

  const nav = page.locator('header nav[aria-label="Navegación principal"]:not(#mobile-nav)');
  const boton = nav.getByRole("button", { name: "Luchadores", exact: true });
  await expect(boton).toBeVisible();
  await expect(boton).toHaveAttribute("aria-expanded", "false");
  // Never the menu pattern: no haspopup, no menu, no menuitem in the header.
  await expect(page.locator("header [aria-haspopup]")).toHaveCount(0);
  await expect(page.locator('header [role="menu"], header [role="menuitem"]')).toHaveCount(0);

  const idPanel = await boton.getAttribute("aria-controls");
  expect(idPanel, "el botón no dice qué despliega").toBeTruthy();
  const panel = page.locator(`#${idPanel}`);
  await expect(panel).toBeHidden();

  // Keyboard: Enter opens it, the links are plain links reached with Tab.
  await boton.focus();
  await page.keyboard.press("Enter");
  await expect(boton).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toBeVisible();
  const todos = panel.getByRole("link", { name: /Todos los luchadores/ });
  const salon = panel.getByRole("link", { name: /Salón de la Fama/ });
  await expect(todos).toHaveAttribute("href", "/fighters");
  await expect(salon).toHaveAttribute("href", "/salon-de-la-fama");
  await page.keyboard.press("Tab");
  await expect(todos).toBeFocused();

  // Escape closes it and the focus goes back to the button.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(boton).toHaveAttribute("aria-expanded", "false");
  await expect(boton).toBeFocused();

  // A click toggles it; a click outside closes it.
  await boton.click();
  await expect(panel).toBeVisible();
  // Outside = the hero's headline, plain text. It was page.mouse.click(5, 600),
  // but since [portada] (6-dic) the home draws no header strip, the page sits
  // 48 px higher and (5, 600) landed on a fighter's photo link of the hero.
  const titular = page.locator("main h1").first();
  const ancho = (await titular.boundingBox())!.width;
  await titular.click({ position: { x: ancho - 10, y: 10 } });
  await expect(page).toHaveURL(/\/$/);
  await expect(panel).toBeHidden();
  await expect(boton).toHaveAttribute("aria-expanded", "false");

  // And the Salón link takes you there.
  await boton.click();
  await salon.click();
  await page.waitForURL(/\/salon-de-la-fama$/);
  await expect(panel).toBeHidden();
});

test("el modal de vídeo se abre, bloquea el scroll y se cierra con Escape", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el modal no depende del viewport");

  // Se corta el iframe de terceros: lo que se prueba es NUESTRO modal, no que
  // YouTube responda. El atributo src sigue estando para poder asertarlo.
  await page.route("https://www.youtube-nocookie.com/**", (route) => route.abort());

  // The channel directory (/videos until s22, tanda 4; now a 308 to this tab).
  await page.goto("/tendencias?tipo=canales");

  const reproducir = page.locator('button[data-facade-play]').first();
  // Los vídeos vienen de la API de YouTube: si ese día no devuelve nada, no hay
  // nada que abrir y se dice, en vez de fallar por algo ajeno.
  //
  // 🪤 Se ESPERA en vez de contar: React sirve el contenido en streaming dentro
  // de un `<div hidden>` y lo coloca después, así que un `count()` justo tras el
  // `goto` puede dar 0 con los vídeos ya en el DOM y saltarse el test en verde.
  const hayVideos = await reproducir
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!hayVideos, "la API de YouTube no ha devuelto vídeos");

  await reproducir.click();

  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toHaveAttribute("aria-modal", "true");
  await expect(dialogo.locator("iframe")).toHaveAttribute(
    "src",
    /^https:\/\/www\.youtube-nocookie\.com\/embed\//,
  );
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await expect(dialogo.getByRole("button", { name: "Cerrar vídeo" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveCount(0);
  // Y devuelve el scroll: si no, la página se queda muerta tras cerrar.
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
});

test("las pestañas del Salón cambian de ala y la URL las recuerda", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "las pestañas no dependen del viewport");

  await page.goto("/salon-de-la-fama");

  // 🪤 SIN `exact`: el nombre accesible del tab incluye el contador de la
  // insignia ("Ala Moderna 19"), así que `exact: true` daría CERO nodos. Tres
  // pestañas: el Ala de Combate es su propia banda (s22, salon.spec.ts).
  const contribuidora = page.getByRole("tab", { name: "Ala Contribuidora" });
  await expect(page.getByRole("tab")).toHaveCount(3);
  await expect(page.getByRole("tab", { name: "Ala Moderna" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await contribuidora.click();
  await expect(page).toHaveURL(/[?&]wing=contributor/);
  await expect(contribuidora).toHaveAttribute("aria-selected", "true");

  // 🚫 Aquí NO se prueba el botón atrás, y no es un olvido: `hall-of-fame-tabs`
  // escribe la URL con `history.replaceState` (d-10; antes `router.replace`),
  // que SUSTITUYE la entrada del historial. Un `goBack()` sale del Salón entero
  // (volver desde una ficha sí se prueba, en salon.spec.ts). Lo que el código
  // garantiza aquí —y es lo que vale para compartir un enlace— es que la URL
  // reconstruye el ala, y desde d-10 la pinta el servidor:
  await page.goto("/salon-de-la-fama?wing=contributor");
  await expect(page.getByRole("tab", { name: "Ala Contribuidora" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("el acordeón de la cartelera despliega la comparativa", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el acordeón no depende del viewport");

  await page.goto("/eventos/357");

  // s22, tanda 4, «evento»: ANTES el botón «Ver comparativa física» de
  // EventBoutRow (panel con aria-hidden, animación de grid). AHORA la fila
  // propia de la cartelera (EventCardRow): su botón de 44 px se llama «Cómo
  // llegaban … y …» y el panel (racha + comparativa física, 5.19) va con
  // `hidden` mientras está cerrado. Uno por combate: siempre .first().
  const toggle = page.getByRole("button", { name: /^Cómo llegaban / }).first();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  // El id del panel lo genera useId(): se LEE, nunca se escribe a mano.
  const idPanel = await toggle.getAttribute("aria-controls");
  expect(idPanel).toBeTruthy();
  const panel = page.locator(`[id="${idPanel}"]`);
  await expect(panel).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("table", { name: /^Comparativa física/ })).toBeVisible();

  // Y con el teclado (n-27, 14-dic): Enter la cierra y la barra la abre, sin
  // irse al combate. Antes solo se pulsaba con el ratón.
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(panel.getByRole("table", { name: /^Comparativa física/ })).toBeVisible();
  await expect(page).toHaveURL(/\/eventos\/357$/);
});

// ─────────────────────────────────────────────────────────────────────────────
// PEGAR TAL CUAL AL FINAL DE e2e/interfaz.spec.ts (después de la línea 115, el
// cierre del test del flyout). No hace falta ningún import nuevo: `test`,
// `expect` y `esEscritorio` ya están arriba en el fichero.
// Los dos salen ROJOS contra el HEAD de hoy (be53baa) — medido el 6-ago contra
// producción: en la tarjeta hay 0 enlaces a /ufc-hoy y en el <header> hay 2.
// ─────────────────────────────────────────────────────────────────────────────

// ── Encargo del 6-ago: "UFC hoy" sale del menú de arriba y su sitio lo ocupa
// la línea de horarios de la tarjeta de próximo evento ──────────────────────

test("desde la home se llega a /ufc-hoy sin tocar el menú ni el pie", async ({ page }) => {
  await page.goto("/");

  // La tarjeta la pinta `src/app/page.tsx:124` SOLO si hay próximo evento en la
  // BD. Si un día no lo hay no es una regresión de este cambio: se dice y se
  // salta, en vez de teñir de rojo algo que no se ha tocado.
  // s22, tanda 5: la tarjeta «PRÓXIMO EVENTO» se fundió en el hero; la fecha de
  // «Próxima velada», en su panel, es ahora el enlace (función 1.12).
  const tarjeta = page.locator("section").filter({ hasText: "Próxima velada" }).first();
  const hayTarjeta = await tarjeta
    .waitFor({ state: "visible", timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!hayTarjeta, "no hay próximo evento en la BD: no hay tarjeta que probar");

  // 🪤 Se busca DENTRO de la tarjeta y por NOMBRE ACCESIBLE, no por href: un
  // `a[href="/ufc-hoy"]` suelto también casaría con el del pie, y entonces el
  // test seguiría verde con la tarjeta rota, que es justo lo que hay que cazar.
  const horarios = tarjeta.getByRole("link", { name: /horarios en españa/i });
  await expect(horarios, "la línea de horarios de la tarjeta no es un enlace").toHaveCount(1);
  await expect(horarios).toBeVisible();
  await expect(horarios).toHaveAttribute("href", "/ufc-hoy");

  // El nombre accesible NO puede ser solo la hora: "23:00 CEST" en una lista de
  // enlaces de un lector de pantalla no dice a dónde lleva.
  await expect(horarios).toHaveAccessibleName(/horarios en españa/i);

  // Y que SE NOTA que es enlace sin pasar el ratón: el subrayado va puesto
  // siempre, no en :hover. Tailwind v4 mete los `hover:` dentro de
  // `@media (hover: hover)`, así que un subrayado solo-hover sería texto muerto
  // en el móvil, que es donde se lee esta tarjeta.
  await expect(horarios).toHaveCSS("text-decoration-line", "underline");

  await horarios.click();
  await expect(page).toHaveURL(/\/ufc-hoy$/);
});

test("«UFC hoy» ya no está en el nav de arriba pero sigue en el pie", async ({ page }) => {
  await page.goto("/");

  // 🪤 El nav móvil está SIEMPRE en el DOM (lleva el atributo `hidden`, no se
  // desmonta), así que aquí se cuenta presencia y no visibilidad: toHaveCount,
  // nunca toBeVisible. Por eso este test no depende del viewport.
  // s22, tanda 5: ANTES `header a[...]`, que ahora también casaría con el
  // <header class="rotulo"> de «Próxima velada» del hero, cuya fecha SÍ enlaza
  // a /ufc-hoy a propósito (función 1.12). La cabecera del sitio es el banner.
  await expect(
    page.getByRole("banner").locator('a[href="/ufc-hoy"]'),
    "sigue habiendo un «UFC hoy» en la cabecera",
  ).toHaveCount(0);
  await expect(
    page.locator('#mobile-nav a[href="/ufc-hoy"]'),
    "sigue habiendo un «UFC hoy» en el menú móvil",
  ).toHaveCount(0);

  // 🪤 CONTROLES POSITIVOS. Sin ellos este test se pondría verde si alguien se
  // cargara la cabecera entera: dos ausencias no prueban nada por sí solas.
  await expect(page.locator('header a[href="/tendencias"]')).toHaveCount(2);
  await expect(page.locator('header a[href="/eventos"]')).toHaveCount(2);

  // El pie NO se toca: es el que sostiene el enlace en las 3.659 páginas.
  await expect(
    page.locator('footer a[href="/ufc-hoy"]'),
    "el pie ha perdido el enlace a /ufc-hoy",
  ).toHaveCount(1);
});

test("el menú móvil abierto ya no enseña «UFC hoy»", async ({ page }, testInfo) => {
  test.skip(esEscritorio(testInfo.project.name), "la hamburguesa es lg:hidden");

  await page.goto("/");
  await esperarHidratacion(page);

  const hamburguesa = page.locator('button[aria-controls="mobile-nav"]');
  const navMovil = page.locator("#mobile-nav");
  await hamburguesa.click();
  await expect(navMovil).toBeVisible();

  await expect(navMovil.getByRole("link", { name: "UFC hoy", exact: true })).toHaveCount(0);
  // Control positivo: sus dos vecinos de lista siguen ahí y VISIBLES.
  await expect(navMovil.getByRole("link", { name: "Eventos", exact: true })).toBeVisible();
  await expect(navMovil.getByRole("link", { name: "Tendencias", exact: true })).toBeVisible();
});

// La cabecera de escritorio es una rejilla de tres zonas con el logo en medio.
// Al quitar el Maestro y Gimnasios (11-oct-2026) la derecha se quedó con 2
// enlaces frente a 4 y se veía coja (captura del dueño). Este test fija el
// reparto: el MISMO número de enlaces a cada lado del logo, y el logo centrado.
test("la cabecera de escritorio lleva los mismos enlaces a cada lado del logo", async ({
  page,
}, testInfo) => {
  test.skip(!esEscritorio(testInfo.project.name), "las dos navs son hidden lg:flex");

  await page.goto("/");
  await esperarHidratacion(page);

  // 🪤 Por el atributo y dentro de <header>: hay DOS navs «Navegación principal»
  // (escritorio y #mobile-nav) y el pie tiene los mismos enlaces.
  const izquierda = page.locator('header nav[aria-label="Navegación principal"]:not(#mobile-nav)');
  const derecha = page.locator('header nav[aria-label="Navegación secundaria"]');
  const logo = page.getByRole("link", { name: "MMA Status, ir a la portada" });

  for (const ancho of [1024, 1280, 1920]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expect(izquierda).toBeVisible();
    await expect(derecha).toBeVisible();

    // A la izquierda, «Luchadores» es el botón del desplegable (s22: un
    // <button aria-expanded> más su lista oculta): se cuentan los enlaces y ese
    // botón de primer nivel.
    const nIzquierda = await izquierda.locator(":scope > a, :scope > div > button[aria-expanded]").count();
    const nDerecha = await derecha.locator(":scope > a").count();
    expect(nIzquierda, `enlaces a la izquierda a ${ancho} px`).toBe(3);
    expect(nDerecha, `enlaces a la derecha a ${ancho} px`).toBe(nIzquierda);

    // El logo en el centro de la ventana (la rejilla usa minmax(0,1fr) a los
    // lados). 2 px de margen por el redondeo del subpíxel.
    const caja = await logo.boundingBox();
    expect(caja, "el logo no se ve").not.toBeNull();
    const centro = caja!.x + caja!.width / 2;
    const anchoUtil = await page.evaluate(() => document.documentElement.clientWidth);
    expect(Math.abs(centro - anchoUtil / 2), `logo descentrado a ${ancho} px`).toBeLessThanOrEqual(2);
  }
});

// Logo «Piloto y placa» (s22, owner 28-nov). Before: the old wordmark as an <img>
// (/brand/wordmark.webp), which never painted without network. Now: an inline
// SVG named «MMA Status» (outlines, no font, no request), «MMA» in the air ink
// (the header is always on air, so it reads in both themes), and the 3+3 still
// on ONE line at 1024 px.
test("la cabecera lleva el logo nuevo en línea, con su nombre y legible", async ({ page }, testInfo) => {
  await page.goto("/");
  await esperarHidratacion(page);

  const enlace = page.locator("header [data-header-row]").getByRole("link", { name: "MMA Status, ir a la portada" });
  await expect(enlace).toBeVisible();
  const marca = enlace.getByRole("img", { name: "MMA Status" });
  await expect(marca).toBeVisible();
  expect(await marca.evaluate((el) => el.tagName.toLowerCase())).toBe("svg");
  await expect(enlace.locator("img")).toHaveCount(0);

  // «MMA» takes the link's colour (the air ink, ~#f5f3ef) whatever the theme.
  const tinta = await marca.evaluate((svg) => getComputedStyle(svg.querySelector("[data-ink]")!).fill);
  const [r, g, b] = tinta.match(/\d+/g)!.map(Number);
  expect(Math.min(r, g, b), `«MMA» no se lee sobre el negro: ${tinta}`).toBeGreaterThan(200);

  if (esEscritorio(testInfo.project.name)) {
    await page.setViewportSize({ width: 1024, height: 900 });
    const fila = page.locator("header [data-header-row]");
    // Vertical centres of the six entries and the logo: one line = one centre
    // (± 3 px of rounding), and every label on a single line of text.
    const piezas = await fila.evaluate((row) =>
      [...row.querySelectorAll<HTMLElement>(".hdr__nav .nav-a, .logo")]
        .filter((el) => el.offsetParent !== null)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { centro: r.top + r.height / 2, alto: r.height, izq: r.left, der: r.right };
        }),
    );
    expect(piezas.length).toBe(7);
    // Nothing overlaps: the wider logo pushed «Tendencias» 16 px under it at 1024.
    const enOrden = [...piezas].sort((a, b) => a.izq - b.izq);
    for (let i = 1; i < enOrden.length; i++) {
      expect(enOrden[i].izq, `la pieza ${i} se monta sobre la anterior a 1024`).toBeGreaterThanOrEqual(enOrden[i - 1].der - 0.5);
    }
    const centros = piezas.map((p) => p.centro);
    expect(Math.max(...centros) - Math.min(...centros), `la cabecera parte en dos líneas a 1024`).toBeLessThanOrEqual(3);
    const textos = await fila.evaluate((row) =>
      [...row.querySelectorAll<HTMLElement>(".hdr__nav .nav-a")].flatMap((el) =>
        // Each visible label (text node) on one line box: one rect.
        [...el.childNodes]
          .filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
          .map((n) => {
            const range = document.createRange();
            range.selectNodeContents(n);
            return [...range.getClientRects()].filter((r) => r.width > 0).length;
          }),
      ),
    );
    expect(textos.every((n) => n === 1), "algún enlace de la cabecera parte su texto").toBe(true);
    // And nothing squeezed under 32 px (the theme button went down to 27 px).
    const apretados = await fila.evaluate((row) =>
      [...row.querySelectorAll<HTMLElement>("a, button")]
        .filter((el) => el.offsetParent !== null)
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width < 32 || r.height < 32).length,
    );
    expect(apretados, "algún control de la cabecera queda por debajo de 32 px a 1024").toBe(0);
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desborde).toBeLessThanOrEqual(0);
  }
});

// r-3 (30-nov-2026): on phones the chip of the bar (auto track) took its whole
// width first and the mark, held at max-content (151 px), ran out of its 1fr
// track, so once the header folded on scroll the chip painted over «STATUS»
// (at 430 with «Próxima 12d 04h», at 390 with «● En directo»). Now (≤ 900)
// the mark may shrink in proportion and «Próxima» hides up to 479 px. FAILS on
// the old CSS: ~30 px of overlap at 430 (a) and ~50 px at 390 (b).
test("en el móvil el chip de la cabecera no pisa el logo al hacer scroll", async ({ page }, testInfo) => {
  test.skip(!esEscritorio(testInfo.project.name), "sets its own widths: one project is enough");
  const cuentaAtras = () => ({
    phase: "none",
    live: false,
    eventId: 357,
    eventName: "UFC 306",
    daysUntil: 12,
    prelimsAt: new Date(Date.now() + (12 * 24 + 4) * 3600_000 + 120_000).toISOString(),
  });
  const directo = () => ({ phase: "live", live: true, eventId: 357, eventName: "UFC 306", daysUntil: 0 });

  for (const [nombre, payload] of [
    ["cuenta atrás", cuentaAtras],
    ["en directo", directo],
  ] as const) {
    // Registered after the file's beforeEach: this one wins.
    await page.unroute("**/api/live/now");
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: payload() }));
    for (const ancho of [390, 430]) {
      const donde = `${nombre} a ${ancho} px`;
      await page.setViewportSize({ width: ancho, height: 844 });
      await page.goto("/");
      await esperarHidratacion(page);
      await page.evaluate(() => window.scrollTo(0, 400));
      await expect(page.locator('header[data-site-header][data-compact="true"]'), `${donde}: la cabecera no se pliega`).toHaveCount(1);
      const chip = page.locator("header [data-header-row] a.c1__mini");
      await expect(chip, `${donde}: el chip no sale`).toBeVisible();
      const logo = await page.locator("header [data-header-row] .logo-ac").boundingBox();
      const caja = await chip.boundingBox();
      expect(logo, `${donde}: el logo no se ve`).not.toBeNull();
      expect(logo!.width, `${donde}: el logo encoge de más`).toBeGreaterThan(40);
      expect(logo!.x + logo!.width, `${donde}: el chip pisa el logo`).toBeLessThanOrEqual(caja!.x + 0.5);
      if (nombre === "cuenta atrás" && ancho === 390) {
        // With the countdown the mark keeps (almost) its 32 px: measured 30.97 in
        // the build of 30-nov (it gives up ~3 % to the 1fr track). Below 29 px
        // (−10 %) it would read as a smaller brand.
        expect(logo!.height, `${donde}: el logo pierde su tamaño`).toBeGreaterThanOrEqual(29);
      }
    }
  }

  // 901-980 px keeps the 40 px mark (189 wide): the fix is scoped to ≤ 900.
  await page.setViewportSize({ width: 960, height: 800 });
  await page.goto("/");
  await esperarHidratacion(page);
  const marca = await page.locator("header [data-header-row] .logo-ac").boundingBox();
  expect(marca!.height, "a 960 px el logo baja de 40 px").toBeGreaterThanOrEqual(39);
});
