import { expect, test, type Page } from "@playwright/test";

// ── El historial ESPN de la ficha, contra la base de verdad ────────────────
//
// El NOT EXISTS de fighters.detail.ts esconde las filas de fight_history_espn
// que ya están en `fights`: mismo luchador y evento a ±1 día de fecha. NO
// compara el rival: con cualquier combate de `fights` en esa ventana, la fila
// ESPN se esconde. Sus tests de vitest
// (src/lib/queries/espn-history.sql.test.ts) solo leen el TEXTO de la SQL: un
// mutante con `and false` los pasa. Aquí se mira lo que sale en la página.
//
// Casos comprobados en producción el 30-sep-2026 (SQL de solo lectura):
//
//   · 9128 Yilizhati Maimaitijiang: la semifinal del Road to UFC del
//     28-ago-2026 contra Tre'ston Vines está DOS veces en la base, como la fila
//     ESPN 82075 y como el combate 16146 (evento 1094). Tiene que salir UNA, y
//     tiene que ser la de `fights` (badge «UFC»).
//   · 6782 Cody Chovancek: su victoria sobre Raphael Uchegbu del 16-sep-2025 es
//     del Contender Series (fila ESPN 89440), que lleva etiqueta violeta.
//
// 🪤 El e2e corre contra la base de PRODUCCIÓN: si algún día se borran esas
// filas, este test falla por datos, no por código. Mírese la base antes de
// tocar el producto.
//
// ⚠️ UN SOLO PROYECTO: el contenido del historial no depende del viewport ni
// del tema (el badge lleva las clases de los dos temas a la vez; el contraste
// de cada uno se mide en src/lib/contrast.test.ts). Seis veces serían seis
// fichas más contra Neon sin ninguna señal nueva.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "el historial no depende del viewport ni del tema: un solo proyecto",
  );
});

// Filas del historial. s22 (tanda 4): antes era una <table> («#historial tbody
// tr»); ahora una lista de filas (final/ficha.html, ol.hist > li.hr), las diez
// más recientes a la vista y el resto en un <details> que sigue en el DOM.
function filasDelHistorial(page: Page) {
  return page.locator("#historial li.hr");
}

// El badge de promoción es el <span class="org" title> de la fila: el title
// repite la etiqueta porque el texto puede truncarse.
function badgeDePromocion(fila: ReturnType<typeof filasDelHistorial>) {
  return fila.locator("span.org[title]");
}

test("la semifinal del Road to UFC de 9128 sale una sola vez, la de fights", async ({ page }) => {
  await page.goto("/fighters/9128");

  const filas = filasDelHistorial(page);
  await expect(filas.first()).toBeVisible();
  // The rest of the career is folded: open it so every row is in sight.
  await page.locator("#historial details").evaluateAll((ds) => ds.forEach((d) => ((d as HTMLDetailsElement).open = true)));

  // El apóstrofo se deja libre: ESPN y UFCStats no escriben igual el nombre.
  const contraVines = filas.filter({ hasText: /Tre.ston Vines/i });
  await expect(
    contraVines,
    "el duplicado ESPN de la pelea 16146 vuelve a salir: revisa el NOT EXISTS",
  ).toHaveCount(1);
  // Identified by the event, not by the date: a date-only value is rendered
  // one day earlier when the server runs east of UTC (the megatest runs in
  // Europe/Madrid and paints "27 ago 2026"; production, in UTC, "28 ago 2026").
  await expect(contraVines).toContainText("Road To UFC: Maheshate vs. Flowers");
  // La que sobrevive es la de `fights` (UFC), no la copia de ESPN.
  await expect(badgeDePromocion(contraVines)).toHaveAttribute("title", "UFC");

  // Y el filtro no se lleva por delante lo que NO está repetido: sus peleas
  // regionales (WLF, Dragon FC…) siguen en la tabla. Sin esto, un NOT EXISTS
  // que escondiera todo el historial ESPN también daría «una sola vez».
  const titulos = await badgeDePromocion(filas).evaluateAll((badges) =>
    badges.map((badge) => badge.getAttribute("title")),
  );
  expect(
    titulos.filter((titulo) => titulo !== "UFC").length,
    `badges de la tabla: ${titulos.join(", ")}`,
  ).toBeGreaterThan(0);
});

test("una pelea del Contender Series lleva la etiqueta violeta", async ({ page }) => {
  await page.goto("/fighters/6782");

  const fila = filasDelHistorial(page).filter({ hasText: "Raphael Uchegbu" });
  await expect(fila).toHaveCount(1);

  const badge = badgeDePromocion(fila);
  await expect(badge).toHaveAttribute("title", "Contender Series");
  // Las clases de promotion-badge.ts, en los dos temas: si alguien vuelve a
  // mandar el Contender Series al gris de los regionales, cae aquí.
  for (const clase of [
    "bg-violet-500/15",
    "text-violet-800",
    "dark:bg-violet-400/15",
    "dark:text-violet-300",
  ]) {
    // Ni «/» ni «:» son especiales en una RegExp: no hace falta escaparlos.
    await expect(badge).toHaveClass(new RegExp(`(^|\\s)${clase}(\\s|$)`));
  }
  await expect(badge).not.toHaveClass(/(^|\s)bg-muted(\s|$)/);
});

test("el tile «Última pelea» cae a la fila ESPN del Contender Series", async ({ page }) => {
  // Hace falta un luchador SIN ninguna fila en `fights` (ni disputada ni
  // programada): con una pelea UFC disputada el tile la enseña a ella. Antes
  // era 6782 (Chovancek), que debutó en UFC el 17-oct y rompió el test. 6815
  // (Nuftillaev) perdió en el Contender Series de 2025 y no tiene contrato.
  //
  // s22 (tanda 4): el tile va «en el aire» (la presentación es siempre oscura),
  // así que la promoción es la placa apagada del sistema (plate--dim), no los
  // colores con tema del historial (violeta sobre negro en el tema claro no se
  // leía). Antes se buscaban las clases violetas en el tile; ahora la placa y
  // su texto, y el enlace «Ver en historial» (una fila ESPN no tiene /fights).
  await page.goto("/fighters/6815");

  const tile = page.getByTestId("last-fight");
  await expect(tile).toBeVisible();
  const placa = tile.locator(".lastf__org");
  await expect(placa).toHaveCount(1);
  await expect(placa).toHaveAttribute("title", "Contender Series");
  await expect(placa).toHaveText("Contender Series");
  await expect(placa).toHaveClass(/(^|\s)plate--dim(\s|$)/);
  await expect(tile.getByRole("link", { name: /Ver en historial/ })).toHaveAttribute("href", "#historial");
  await expect(tile.locator('a[href^="/fights/"]')).toHaveCount(0);
});
