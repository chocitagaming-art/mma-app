import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow, openFoldsOnPhone } from "./helpers";

// El reparto de agarre, comprobado sobre la página REAL.
//
// [pc-pelicula] 8-dic-2026 (opción A «Retransmisión», hueco 5 «La pelea»): la
// barra plana de FightGrip y su <details> se jubilan. El dibujo va como bandas
// por asalto (rojo · nadie · azul) dentro de «la película del acta» (sin
// muestras del directo) o dentro de la película (con ellas); las cifras, a la
// tabla «Agarrados o de pie» de las cifras completas (grip-table.tsx). Las
// trampas que vigilaba la e2e vieja se mantienen sobre las piezas nuevas.

async function abrirFicha(page: Page, id: number) {
  await page.goto(`/fights/${id}`);
  await expect(page.locator("#main-content")).toBeVisible();
  // Next sirve la ficha por streaming: sin recorrerla, las secciones de abajo
  // no llegan a maquetarse y los locators de Playwright no las encuentran.
  await page.evaluate(async () => {
    const paso = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += paso) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });  // pc-orden (8-dic-2026): on the phone the full figures are folded; open them.
  await openFoldsOnPhone(page);
}

const tabla = (page: Page) => page.getByTestId("grip-table");

test("14232 publica los seis relojes del acta y el total, que es el criterio de aceptación", async ({ page }) => {
  // R1 64/147 · R2 57/31 · R3 48/53 (rojo/azul). Se comprueba sobre el texto
  // RENDERIZADO: la única prueba que ejecuta la tubería entera de una vez.
  await abrirFicha(page, 14232);
  const t = tabla(page);
  await expect(t).toBeVisible();
  for (const reloj of ["1:04", "2:27", "0:57", "0:31", "0:48", "0:53"]) {
    await expect(t.getByText(reloj, { exact: false }), `falta el reloj ${reloj} en la tabla de 14232`).not.toHaveCount(0);
  }
  // El total del combate: los tres porcentajes suman 100 (repartirPorcentajes).
  const total = t.locator("tr.pacta__tot");
  await expect(total).toContainText("2:49");
  await expect(total).toContainText("19 %");
  await expect(total).toContainText("8:20");
  await expect(total).toContainText("55 %");
  await expect(total).toContainText("3:51");
  await expect(total).toContainText("26 %");
  await expect(total).toContainText("15:00");
});

test("14232 (con película): el agarre va DENTRO de la película, en bandas por asalto, y no hay barra plana", async ({ page }) => {
  await abrirFicha(page, 14232);
  const bandas = page.locator("#pelicula figure.pfilm").getByTestId("acta-grip-rounds");
  await expect(bandas).toBeVisible();
  await expect(bandas.locator(".pacta__grip")).toHaveCount(3);
  await expect(page.getByTestId("fight-grip")).toHaveCount(0);
  await expect(page.getByTestId("grip-bar")).toHaveCount(0);
});

test("🪤 no publica «100 %» ni «0 %» cuando el acta dice otra cosa", async ({ page }) => {
  // 3850, Rozenstruik vs Tuivasa: 1 s y 1 s de agarre en 900. Un segundo medido
  // no se publica como 0 %: se declara pequeño.
  await abrirFicha(page, 3850);
  const total = tabla(page).locator("tr.pacta__tot");
  await expect(total).toBeVisible();
  await expect(total).toContainText("99 %");
  await expect(total).not.toContainText("100 %");
  await expect(total).toContainText("<1 %");
});

test("el rojo va a la izquierda y el azul a la derecha, en ese orden en el DOM", async ({ page }) => {
  // --corner-red y --corner-blue tienen luminancia casi idéntica: en escala de
  // grises lo único que desambigua a las dos esquinas es la POSICIÓN.
  await abrirFicha(page, 14232);
  const html = (await tabla(page).locator("thead").innerHTML()) ?? "";
  const rojo = html.indexOf("pacta__tr");
  const azul = html.indexOf("pacta__tb");
  expect(rojo).toBeGreaterThan(-1);
  expect(azul).toBeGreaterThan(-1);
  expect(rojo, "el azul aparece antes que el rojo").toBeLessThan(azul);
  const banda = page.locator("#pelicula .pacta__grip").first();
  const clases = await banda.evaluate((el) => [...el.children].map((c) => c.className));
  expect(clases.join(" ")).toMatch(/pacta__g--red[\s\S]*pacta__g--blue/);
});

test("los números por asalto son datos de TABLA, con sus cabeceras", async ({ page }) => {
  await abrirFicha(page, 14232);
  const t = tabla(page);
  await expect(t.locator("caption")).toHaveText("Agarrados o de pie");
  await expect(t.locator('th[scope="col"]')).toHaveCount(4);
  await expect(t.locator('th[scope="row"]')).toHaveCount(4); // 3 asaltos + el combate
  await expect(t.locator("tbody td")).toHaveCount(12);
  // Y el carril que puede desbordar se recorre con teclado.
  const carril = page.locator('[role="region"][aria-label^="Agarrados o de pie"]');
  await expect(carril).toHaveAttribute("tabindex", "0");
});

test("un cero MEDIDO se publica aunque su tramo no se dibuje (3821, sin película)", async ({ page }) => {
  // 3821: O'Malley no llegó a sujetar ni un segundo. Su tramo no se pinta,
  // pero la cifra sí, porque ese cero es un dato medido.
  await abrirFicha(page, 3821);
  await expect(page.getByTestId("acta-film")).toBeVisible();
  const total = tabla(page).locator("tr.pacta__tot");
  await expect(total.locator("td").last()).toHaveText(/0:00\s*0 %/);
  await expect(page.locator("#pelicula .pacta__g--blue")).toHaveCount(0);
});

test("🪤 la banda no puede afirmar CERO donde la tabla publica «<1 %»", async ({ page }) => {
  // El fallo original (15-ago): 284 tramos con segundos medidos desaparecían
  // del dibujo. Una caja de 0,33 px existe en el árbol y no pinta nada, así que
  // se miden los PÍXELES, no la geometría. 3211, asalto 3: Almakhan 1 SEGUNDO.
  await page.setViewportSize({ width: 375, height: 812 });
  await abrirFicha(page, 3211);
  await expect(tabla(page)).toContainText("<1 %");

  const banda = page.locator("#pelicula .pacta__grip").nth(2);
  await banda.scrollIntoViewIfNeeded();
  const colores = await banda.evaluate((el) =>
    ([...el.children] as HTMLElement[])
      .filter((h) => /pacta__g--(red|blue)/.test(h.className))
      .map((h) => getComputedStyle(h).backgroundColor),
  );
  expect(colores).toHaveLength(2);

  const png = await banda.screenshot();
  const pintados = await page.evaluate(
    async ({ datos, colores }) => {
      const blob = new Blob([new Uint8Array(datos)], { type: "image/png" });
      const bitmap = await createImageBitmap(blob);
      const lienzo = document.createElement("canvas");
      lienzo.width = bitmap.width;
      lienzo.height = bitmap.height;
      const ctx = lienzo.getContext("2d")!;
      ctx.drawImage(bitmap, 0, 0);
      const fila = ctx.getImageData(0, Math.floor(bitmap.height / 2), bitmap.width, 1).data;
      const aRgb = (css: string) => (css.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      return colores.map((css) => {
        const [r, g, b] = aRgb(css);
        let n = 0;
        for (let i = 0; i < fila.length; i += 4) {
          if (Math.abs(fila[i] - r) <= 12 && Math.abs(fila[i + 1] - g) <= 12 && Math.abs(fila[i + 2] - b) <= 12) n += 1;
        }
        return n;
      });
    },
    { datos: [...png], colores },
  );
  for (const [i, n] of pintados.entries()) {
    expect(n, `el tramo ${colores[i]} no pinta NI UN PIXEL, y su cifra se publica igual`).toBeGreaterThan(0);
  }
});

for (const id of [14232, 3422]) {
  test(`a 375 px la ficha ${id} entera no desborda`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await abrirFicha(page, id);
    await expectNoHorizontalOverflow(page, `/fights/${id} a 375 px`);
  });
}

test("3422 Oliveira-Topuria (sin película): la película del acta, como la maqueta", async ({ page }) => {
  await abrirFicha(page, 3422);
  const film = page.getByTestId("acta-film");
  await expect(film).toBeVisible();
  await expect(page.locator("#pelicula .rotulo__t")).toHaveText("La pelea");
  await expect(film.locator(".titular")).toContainText("Así lo resolvió en 147 segundos");
  // cinco asaltos previstos, cuatro sin pelear, la marca del KO en el primero
  await expect(film.locator(".pacta__r")).toHaveCount(5);
  await expect(film.locator(".pacta__r:not(.pacta__r--on)")).toHaveCount(4);
  await expect(film.locator(".pacta__ko")).toHaveText("KO · 2:27");
  // golpes que entraron de los lanzados, el agarre y lo que pasó
  await expect(film.locator(".pacta__sb--r b")).toHaveText(/9\s*de 16/);
  await expect(film.locator(".pacta__sb--b b")).toHaveText(/21\s*de 29/);
  await expect(film.locator(".pacta__grip")).toHaveAttribute(
    "aria-label",
    "Oliveira tuvo sujeto a Topuria 0:21; nadie sujetó a nadie 1:05; Topuria tuvo sujeto a Oliveira 1:01",
  );
  await expect(film.locator(".pacta__ev")).toHaveText(["Topuria tumbó a Oliveira 1 vez", "0 de 2 derribos de Oliveira"]);
  // la banda plana vieja ya no existe
  await expect(page.getByTestId("fight-grip")).toHaveCount(0);
});

// ------------------------------------------------- los nombres, una sola forma

test("la tabla de asaltos y la del agarre nombran igual al mismo luchador", async ({ page }) => {
  await abrirFicha(page, 14232);
  // textContent y no innerText: no depende del layout (flaky el 15-ago).
  const enAgarre = ((await tabla(page).locator("thead .pacta__tr").textContent()) ?? "").trim();
  const enTabla = ((await page.getByRole("region", { name: /Desglose por asaltos/i }).locator(".mir__h .l").first().textContent()) ?? "").trim();
  expect(enAgarre).not.toBe("");
  expect(enTabla).not.toBe("");
  expect(enAgarre.toUpperCase()).toBe(`${enTabla.toUpperCase()} SUJETA`);
});

test("🪤 el lector de pantalla NO pierde el nombre completo al unificar", async ({ page }) => {
  await abrirFicha(page, 14232);
  // «Silva» lo publican 22 luchadores distintos: sin nombre delante no es una abreviatura.
  const desglose = page.getByRole("region", { name: /Desglose por asaltos/i });
  const etiqueta = (await desglose.getAttribute("aria-label")) ?? "";
  const celda = ((await desglose.locator(".mir__h .l").first().textContent()) ?? "").trim().toUpperCase();
  expect(etiqueta.toUpperCase()).toContain(celda);
  expect(etiqueta.length).toBeGreaterThan(celda.length * 2);
  expect(etiqueta).toMatch(/\w+ \w+ contra \w+ \w+/);
});

test("🪤 Zhang Weili se publica «Zhang», no «Weili»", async ({ page }) => {
  // Weili es su NOMBRE DE PILA; en chino el apellido va delante (lista revisada a mano).
  await abrirFicha(page, 4353);
  const texto = `${await tabla(page).innerText()} ${await page.locator("#pelicula").innerText()}`;
  expect(texto).toContain("Zhang");
  expect(texto).not.toMatch(/\bWeili\b/);
});
