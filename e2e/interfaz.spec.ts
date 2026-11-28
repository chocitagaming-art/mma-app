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

test("el botón de tema cambia el tema y el cambio sobrevive a recargar", async ({ page }) => {
  await page.goto("/");
  await esperarHidratacion(page);

  // Se asserta el CAMBIO respecto al estado inicial, nunca un valor fijo: los
  // seis proyectos arrancan con `colorScheme` forzado, así que en los tres
  // claros el clic lleva a oscuro y en los tres oscuros al revés. Y el icono del
  // botón es FIJO: no sirve para deducir el tema.
  const antes = await esOscuro(page);

  await page.getByRole("button", { name: "Cambiar tema", exact: true }).click();
  await expect.poll(() => esOscuro(page)).toBe(!antes);

  // Y se queda escrito, que es lo que hace útil el botón.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("theme"))).toBe(
    antes ? "light" : "dark",
  );

  await page.reload();
  await esperarHidratacion(page);
  await expect.poll(() => esOscuro(page)).toBe(!antes);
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
  await page.mouse.click(5, 600);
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
  test.skip(testInfo.project.name !== "escritorio-light", "el modal no depende del viewport");

  // Se corta el iframe de terceros: lo que se prueba es NUESTRO modal, no que
  // YouTube responda. El atributo src sigue estando para poder asertarlo.
  await page.route("https://www.youtube-nocookie.com/**", (route) => route.abort());

  await page.goto("/videos");

  const reproducir = page.locator('button[aria-label^="Reproducir: "]').first();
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
  test.skip(testInfo.project.name !== "escritorio-light", "las pestañas no dependen del viewport");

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
  // usa `router.replace`, que SUSTITUYE la entrada del historial. Un `goBack()`
  // sale del Salón entero. Lo que el código sí garantiza —y es lo que vale para
  // compartir un enlace— es que la URL reconstruye el ala:
  await page.goto("/salon-de-la-fama?wing=contributor");
  await expect(page.getByRole("tab", { name: "Ala Contribuidora" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("el acordeón de la cartelera despliega la comparativa", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-light", "el acordeón no depende del viewport");

  await page.goto("/eventos/357");

  // Hay uno por combate (10 en este evento): siempre .first().
  const toggle = page.getByRole("button", { name: "Ver comparativa física" }).first();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  // El id del panel lo genera useId(): se LEE, nunca se escribe a mano.
  const idPanel = await toggle.getAttribute("aria-controls");
  expect(idPanel).toBeTruthy();
  const panel = page.locator(`#${idPanel}`);

  // El panel NO se desmonta al cerrarse (es una animación de grid): el aserto
  // bueno es aria-hidden, no toHaveCount(0).
  await expect(panel).toHaveAttribute("aria-hidden", "true");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toHaveAttribute("aria-hidden", "false");
  await expect(panel).toBeVisible();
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
  const tarjeta = page.locator("section").filter({ hasText: "PRÓXIMO EVENTO" }).first();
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
  await expect(
    page.locator('header a[href="/ufc-hoy"]'),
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
  const logo = page.getByRole("link", { name: "MMA STATUS — inicio" });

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
