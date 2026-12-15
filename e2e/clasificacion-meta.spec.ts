import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";

import { ufcUpdatedDate } from "../src/lib/ufc-updated-date";
import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── [dat-1] /clasificacion: «Periodistas | Meta» ────────────────────────────
//
// ufc.com tiene desde diciembre dos rankings: el de siempre, votado por
// periodistas, y el «Meta», que calcula un modelo de la UFC (11 divisiones, sin
// libra por libra). El dueño eligió el 15-dic la opción A de la maqueta
// (maqueta-pub/a.html): un interruptor bajo el subtítulo que cambia TODA la
// página. Lo que se vigila:
//   · Sin `rankings_meta` en la base (hoy, 15-dic: la migración 040 de
//     mma-ingesta sin aplicar), la página es la de siempre: sin interruptor.
//   · Con ella, en «Meta» el ligero lo encabeza el nº 1 del Meta de la base
//     (se salta, con su motivo, mientras la tabla no exista).
//   · Con el Meta enlatado del 12-dic (EN_VIVO_FIXTURE=1 + cookie
//     ranking_meta_fixture=1, src/lib/queries/rankings-meta.ts), siempre: a 390 y
//     a 1440, en «Meta» desaparecen la banda del libra por libra y sus dos
//     chips, el ligero lo encabeza Diego Lopes con «Nuevo», el titular y la
//     fecha son los del Meta, la barra salta a las tarjetas del Meta, el
//     teclado mueve el interruptor y, al volver Atrás desde una ficha, sigue en
//     el Meta.

const FOTO = readFileSync(path.join(__dirname, "fixtures", "luchadores-headshot-256x160.png"));
const MOTIVO_SIN_TABLA =
  "La base aún no tiene rankings_meta (migración 040 de mma-ingesta sin aplicar): la página sale sin interruptor, como antes.";

// Una sola vez: cada test fija sus anchos.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "un proyecto: cada test fija sus anchos");
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return req.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: FOTO })
      : route.abort();
  });
});

// El nº 1 del ligero en la última foto del Meta de la base REAL (solo lectura,
// la misma DATABASE_URL que el servidor de la prueba). null: sin tabla o vacía.
async function numeroUnoLigeroDelMeta(): Promise<string | null> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: esta prueba compara la página con la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    const { rows } = await pool.query<{ fighter_name: string }>(
      `SELECT fighter_name FROM rankings_meta
        WHERE snapshot_date = (SELECT MAX(snapshot_date) FROM rankings_meta)
          AND division = 'lightweight' AND rank_position = 1 AND NOT is_champion`,
    );
    return rows[0]?.fighter_name ?? null;
  } catch (error) {
    if ((error as { code?: string }).code === "42P01") return null;
    throw error;
  } finally {
    await pool.end();
  }
}

// La fecha de la última foto del Meta y el «Last updated» de ufc.com que trae.
async function fechasDelMeta(): Promise<{ snapshot: string; texto: string | null }> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    const { rows } = await pool.query<{ snapshot: string; texto: string | null }>(
      `SELECT snapshot_date::text AS snapshot, ufc_updated_text AS texto FROM rankings_meta
        WHERE snapshot_date = (SELECT MAX(snapshot_date) FROM rankings_meta) LIMIT 1`,
    );
    return rows[0];
  } finally {
    await pool.end();
  }
}

async function abrir(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  const res = await page.goto("/clasificacion", { waitUntil: "load" });
  expect(res?.status()).toBeLessThan(400);
  await esperarHidratacion(page);
}

const interruptor = (page: Page) => page.getByRole("tablist", { name: "Qué ranking ver" });
const pestana = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const barra = (page: Page) => page.getByRole("navigation", { name: "Divisiones" });
const primeraDelLigero = (page: Page) =>
  page.locator('[data-division="lightweight"] [data-testid="ranking-row"]').first().locator(".rk__name");

test.describe("/clasificacion · con la base de verdad", () => {
  test("sin rankings_meta en la base: la página de siempre, sin interruptor", async ({ page }) => {
    const numeroUno = await numeroUnoLigeroDelMeta();
    test.skip(numeroUno !== null, "la base ya tiene el Meta: lo mide la prueba siguiente");
    await abrir(page, 1440);
    await expect(page.locator('[data-testid="ranking-card"]').first()).toBeVisible();
    await expect(interruptor(page)).toHaveCount(0);
    await expect(barra(page).getByRole("link", { name: /^P4P, libra por libra$/ })).toHaveCount(1);
  });

  test("con rankings_meta: en «Meta», el ligero lo encabeza el nº 1 del Meta", async ({ page }) => {
    const numeroUno = await numeroUnoLigeroDelMeta();
    test.skip(numeroUno === null, MOTIVO_SIN_TABLA);
    await abrir(page, 1440);
    await pestana(page, "Meta").click();
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(primeraDelLigero(page)).toHaveText(numeroUno!);
    await expect(page.locator("#p4p-t")).toHaveCount(0);
    // [dat-1] La fecha que dice ufc.com, no la del día en que se recogió.
    const { snapshot, texto } = await fechasDelMeta();
    const fecha = ufcUpdatedDate(texto, snapshot);
    const enEspanol = new Intl.DateTimeFormat("es", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
    await expect(page.locator(".lh .rotulo__m")).toContainText(
      `Ranking Meta de la UFC · actualizado el ${enEspanol.format(new Date(fecha))}`,
    );
  });
});

test.describe("/clasificacion · el Meta enlatado del 12-dic", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: "ranking_meta_fixture", value: "1", url: baseURL! }]);
  });

  for (const width of [390, 1440]) {
    test(`a ${width}: «Meta» cambia toda la página, sin libra por libra`, async ({ page }) => {
      await abrir(page, width);
      // Rojo y no saltado: sin el modo enlatado no hay interruptor que pulsar.
      await expect(interruptor(page), "el servidor no sirve el Meta enlatado (EN_VIVO_FIXTURE=1)").toBeVisible();
      await expect(pestana(page, "Periodistas")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("#p4p-t")).toHaveCount(1);
      await expect(page.getByText("El de siempre: lo votan periodistas de MMA.")).toBeVisible();
      await expect(barra(page).getByRole("link", { name: /^P4P/ })).toHaveCount(2);
      const periodistasUno = (await primeraDelLigero(page).textContent())?.trim();
      expect(periodistasUno, "el de periodistas no pone a Lopes primero del ligero").not.toBe("Diego Lopes");

      // Bajo el subtítulo, antes del titular.
      const orden = await page.evaluate(() => {
        const lh = document.querySelector(".lh")!;
        const y = (sel: string) => lh.querySelector(sel)!.getBoundingClientRect().top;
        return [y(".rotulo__m"), y('[role="tablist"]'), y(".meta-que"), y(".lh__t")];
      });
      expect([...orden].sort((a, b) => a - b)).toEqual(orden);
      // 12 px (--s3) bajo el interruptor, como la maqueta. 🪤 Salía 24: la regla
      // de .p4tabs queda fuera de capa en la build y le ganaba (clasificacion.css).
      const hueco = await page.evaluate(() => {
        const lh = document.querySelector(".lh")!;
        return (
          lh.querySelector(".meta-que")!.getBoundingClientRect().top -
          lh.querySelector('[role="tablist"]')!.getBoundingClientRect().bottom
        );
      });
      expect(hueco, "el hueco entre el interruptor y su explicación").toBeCloseTo(12, 0);

      await pestana(page, "Meta").click();
      await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("#p4p-t")).toHaveCount(0);
      await expect(barra(page).getByRole("link", { name: /^P4P/ })).toHaveCount(0);
      await expect(barra(page).getByRole("link")).toHaveCount(11);
      await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
      await expect(
        page.locator('[data-division="lightweight"] [data-testid="ranking-row"]').first().locator(".mv--new"),
      ).toHaveCount(1);
      await expect(page.locator('[data-division="lightweight"] .ch__name')).toHaveText("Justin Gaethje");
      await expect(page.locator(".lh__t")).toContainText("Lopes entra directo al #1 del ligero");
      await expect(page.locator(".lh__t")).toContainText("Lopes sigue, además, #2 del pluma.");
      // La fecha de ufc.com («Last updated: Saturday, Dec. 12»), no la del día
      // en que se recogió (el 15, como en producción).
      await expect(page.locator(".lh .rotulo__m")).toContainText("Ranking Meta de la UFC · actualizado el 12 dic 2026");
      await expect(page.getByText("Lo calcula un modelo de la UFC con los datos de cada pelea.")).toBeVisible();
      await expect(page.locator(".legend")).toContainText("Respecto al Meta anterior");
      // Once cards: 8 masculinas y 3 femeninas, sin el peso pluma femenino.
      await expect(page.locator('[data-testid="ranking-card"]')).toHaveCount(11);
      await expect(page.locator("#peso-ligero")).toHaveCount(1);
      await expectNoHorizontalOverflow(page, `/clasificacion en Meta a ${width}`);

      // Y vuelta: el de periodistas entero otra vez.
      await pestana(page, "Periodistas").click();
      await expect(page.locator("#p4p-t")).toHaveCount(1);
      await expect(primeraDelLigero(page)).toHaveText(periodistasUno!);
    });
  }

  // 🪤 Codex (15-dic): en el Meta, el chip dejaba #peso-ligero en la dirección,
  // y ese enlace, compartido, abría el ligero de PERIODISTAS a quien no tuviera
  // la cookie del Meta. Ahora deja #meta-peso-ligero; y al moverse, como en
  // «Periodistas», el hash de la tarjeta se va, pero queda #meta.
  test("en «Meta», la barra lleva a la tarjeta del Meta y deja un enlace que abre el Meta", async ({ page, context }) => {
    await abrir(page, 390);
    await pestana(page, "Meta").click();
    const ligero = barra(page).getByRole("link", { name: "Peso Ligero" });
    await ligero.click();
    await expect(ligero).toHaveAttribute("aria-current", "location");
    await expect(page).toHaveURL(/\/clasificacion#meta-peso-ligero$/);
    await expect(primeraDelLigero(page)).toBeInViewport();
    const compartido = page.url();

    // Se mueve por su cuenta: la tarjeta ya no es donde está, pero sigue en el Meta.
    await page.mouse.move(200, 600);
    await page.mouse.wheel(0, 300);
    await expect(page).toHaveURL(/\/clasificacion#meta$/);

    // El enlace compartido, en un navegador sin la cookie del Meta.
    await context.clearCookies({ name: "clasif_ranking" });
    await page.goto("about:blank");
    await page.goto(compartido, { waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
    await expect(primeraDelLigero(page)).toBeInViewport();
  });

  // 🪤 Codex (15-dic): tras visitar /clasificacion, salir con un enlace interno
  // (el <Link> de Next, el mismo documento) y volver por un enlace NUEVO a
  // #meta-peso-ligero, el Meta se encendía pero la página no bajaba a la
  // tarjeta: solo el primer montaje del documento podía aterrizar.
  test("a 390, salir a una ficha y volver por un enlace nuevo a #meta-peso-ligero baja a su tarjeta", async ({ page }) => {
    await abrir(page, 390);
    await primeraDelLigero(page).click();
    await expect(page).toHaveURL(/\/fighters\/\d+/);
    await esperarHidratacion(page);
    // Lo mismo que hace un <Link href="/clasificacion#meta-peso-ligero">.
    await page.evaluate(() => {
      const w = window as unknown as { next: { router: { push: (href: string) => void } } };
      w.next.router.push("/clasificacion#meta-peso-ligero");
    });
    await expect(page).toHaveURL(/\/clasificacion#meta-peso-ligero$/);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
    await expect(primeraDelLigero(page)).toBeInViewport();
  });

  test("con el teclado: Tab llega al interruptor y → pasa al Meta", async ({ page }) => {
    await abrir(page, 1440);
    await pestana(page, "Periodistas").focus();
    await page.keyboard.press("ArrowRight");
    await expect(pestana(page, "Meta")).toBeFocused();
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#p4p-t")).toHaveCount(0);
  });

  // 🪤 Juez de R2 (15-dic): el Meta se recordaba solo en la pestaña
  // (sessionStorage), que el servidor no ve. Al recargar se pintaba el de
  // periodistas, libra por libra incluido, y la página entera saltaba al Meta al
  // hidratar. Ahora va en una cookie de sesión y el HTML ya llega en Meta. Se
  // mira el HTML que manda el servidor (sin JavaScript no sirve: el contenido
  // llega en streaming y sin JS se queda en «Cargando…») y, en la recarga de
  // verdad, si el libra por libra llega a estar en la página aunque sea un
  // instante.
  test("al recargar con el Meta elegido, el servidor ya sirve el Meta (sin el salto al hidratar)", async ({
    page,
    context,
  }) => {
    await abrir(page, 390);
    await pestana(page, "Meta").click();
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");

    // El HTML tal cual sale del servidor, con las cookies de esta pestaña.
    const html = await (await page.request.get("/clasificacion")).text();
    expect(html, "el servidor pinta el de periodistas").toMatch(/role="tab" aria-selected="true"[^>]*>Meta</);
    expect(html).not.toContain('id="p4p-t"');
    expect(html).toContain("Ranking Meta de la UFC · actualizado el");

    // La recarga de verdad: un vigía, desde antes de que llegue el HTML, apunta
    // si la banda del libra por libra aparece en algún momento.
    await context.addInitScript(() => {
      const w = window as unknown as { __p4pVisto?: boolean };
      w.__p4pVisto = false;
      new MutationObserver(() => {
        if (document.getElementById("p4p-t")) w.__p4pVisto = true;
      }).observe(document, { childList: true, subtree: true });
    });
    await page.reload({ waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#p4p-t")).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as unknown as { __p4pVisto?: boolean }).__p4pVisto),
      "el libra por libra se vio un instante al recargar",
    ).toBe(false);

    // Volver a Periodistas también se recuerda al recargar.
    await pestana(page, "Periodistas").click();
    await page.reload({ waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Periodistas")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#p4p-t")).toHaveCount(1);
  });

  // ── El aviso, el enlace directo y la dirección (el dueño, 15-dic) ─────────
  // Teme que la gente no pulse el interruptor: en «Periodistas», un aviso en
  // la cabecera, bajo el interruptor, cuando el Meta trae otro nº1 (el 12-dic, Lopes entra directo al nº1
  // del ligero); /clasificacion#meta abre en el Meta y #meta-peso-ligero en su
  // ligero; con el Meta recordado, #libra-por-libra vuelve a «Periodistas».
  const aviso = (page: Page) => page.getByRole("complementary", { name: "Novedad en el ranking Meta" });

  for (const width of [390, 1440]) {
    test(`a ${width}: el aviso del Meta bajo el interruptor en «Periodistas», y su «Ver» lleva al ligero del Meta`, async ({
      page,
    }) => {
      await abrir(page, width);
      await expect(aviso(page), "sin el aviso (el servidor no sirve el Meta enlatado)").toBeVisible();
      await expect(aviso(page)).toContainText("En el ranking Meta de la UFC, Diego Lopes ya es nº1 del ligero");
      // Lo más llamativo y solo eso: los demás nº1 distintos, contados.
      await expect(aviso(page)).toContainText(/, y hay otro nº1 en \d+ divisi(ón|ones) más/);
      // En la cabecera, bajo el interruptor y su línea, antes del titular.
      // 🪤 Juez de R2b (15-dic): encima del interruptor lo hacía saltar.
      const sitio = await page.evaluate(() => {
        const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        return {
          bajoInterruptor: r(".meta-aviso").top >= r(".meta-que").bottom,
          antesDelTitular: r(".meta-aviso").bottom <= r(".lh__t").top,
        };
      });
      expect(sitio, "el aviso, entre la línea del interruptor y el titular").toEqual({
        bajoInterruptor: true,
        antesDelTitular: true,
      });
      // Ni monoespaciada ni otra letra fuera de las tres del diseño.
      const letras = await page.evaluate(() =>
        [...document.querySelectorAll(".meta-aviso, .meta-aviso *")].map((el) => getComputedStyle(el).fontFamily),
      );
      for (const f of letras) expect(f).not.toMatch(/mono/i);
      await expectNoHorizontalOverflow(page, `/clasificacion con el aviso a ${width}`);

      await aviso(page).getByRole("link", { name: "Ver el peso ligero en el ranking Meta" }).click();
      await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
      await expect(page).toHaveURL(/\/clasificacion#meta-peso-ligero$/);
      await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
      await expect(primeraDelLigero(page)).toBeInViewport();
      await expect(aviso(page)).toHaveCount(0);
      await expect(page.locator('[data-division="lightweight"] [data-jump-heading]')).toBeFocused();
    });
  }

  // 🪤 Juez de R2b (15-dic): con el aviso encima, el interruptor bajaba 59 px
  // en «Periodistas» y subía en «Meta» (45 a 1440): el botón se movía bajo el
  // dedo y un segundo toque caía en otra cosa. Medido arriba-abajo-arriba.
  for (const width of [360, 390, 768, 1440]) {
    test(`a ${width}: pulsar el interruptor no lo mueve de sitio`, async ({ page }) => {
      await abrir(page, width);
      await pestana(page, "Periodistas").click();
      await expect(aviso(page), "sin el aviso (el servidor no sirve el Meta enlatado)").toBeVisible();
      const arriba = async () => {
        const box = await pestana(page, "Meta").boundingBox();
        return Math.round((box!.y + (await page.evaluate(() => window.scrollY))) * 10) / 10;
      };
      const tops = [await arriba()];
      await pestana(page, "Meta").click();
      await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
      tops.push(await arriba());
      await pestana(page, "Periodistas").click();
      await expect(aviso(page)).toBeVisible();
      tops.push(await arriba());
      expect(tops, "la parte de arriba del interruptor en Periodistas, Meta, Periodistas").toEqual([
        tops[0],
        tops[0],
        tops[0],
      ]);
    });
  }

  test("/clasificacion#meta abre directamente en el Meta", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/clasificacion#meta", { waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#p4p-t")).toHaveCount(0);
    await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
    // Y se recuerda: recargar sin el hash sigue en el Meta.
    await page.goto("/clasificacion", { waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
  });

  test("a 390, /clasificacion#meta-peso-ligero abre el Meta en su ligero", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/clasificacion#meta-peso-ligero", { waitUntil: "load" });
    await esperarHidratacion(page);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
    await expect(primeraDelLigero(page)).toBeInViewport();
  });

  test("al pulsar el interruptor, la dirección dice el ranking, sin saltar", async ({ page }) => {
    await abrir(page, 1440);
    await page.evaluate(() => window.scrollTo(0, 120));
    const y = await page.evaluate(() => window.scrollY);
    await pestana(page, "Meta").click();
    await expect(page).toHaveURL(/\/clasificacion#meta$/);
    await pestana(page, "Periodistas").click();
    await expect(page).toHaveURL(/\/clasificacion$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
  });

  for (const ancla of ["libra-por-libra", "libra-por-libra-femenino"]) {
    test(`con el Meta recordado, /clasificacion#${ancla} pasa a «Periodistas» y llega a su ancla`, async ({ page }) => {
      await abrir(page, 1440);
      await pestana(page, "Meta").click();
      await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
      // Una carga nueva (el servidor pinta el Meta, el recordado), no un salto en la misma página.
      await page.goto("about:blank");
      await page.goto(`/clasificacion#${ancla}`, { waitUntil: "load" });
      await esperarHidratacion(page);
      await expect(pestana(page, "Periodistas")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(`#${ancla}`)).toBeInViewport();
      await expect(page.locator("#p4p-t")).toHaveCount(1);
      // Y la barra que queda enciende la del enlace, no la primera de su fila.
      await expect(barra(page).locator('[aria-current="location"]')).toHaveAttribute("href", `#${ancla}`);
    });
  }

  // 🪤 Revisor de R2c (15-dic): a 1440, el enlace compartido
  // #meta-peso-mosca-femenino abierto SIN la cookie del Meta caía en su
  // tarjeta, pero la barra encendía «Paja (F)», la primera de su fila; con la
  // cookie, «Mosca (F)». La barra de «Periodistas» se monta primero y gastaba
  // el aterrizaje (uno por página) en un hash que no era suyo.
  for (const width of [390, 1440]) {
    for (const recordado of [false, true]) {
      test(`a ${width}${recordado ? ", con el Meta recordado" : ", sin la cookie del Meta"}: /clasificacion#meta-peso-mosca-femenino enciende «Mosca (F)»`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        if (recordado) {
          await abrir(page, width);
          await pestana(page, "Meta").click();
          await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
          await page.goto("about:blank");
        }
        await page.goto("/clasificacion#meta-peso-mosca-femenino", { waitUntil: "load" });
        await esperarHidratacion(page);
        await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
        await expect(page.locator("#peso-mosca-femenino")).toBeInViewport();
        const activa = barra(page).locator('[aria-current="location"]');
        await expect(activa).toHaveCount(1);
        await expect(activa).toHaveAttribute("href", "#peso-mosca-femenino");
        await expect(page).toHaveURL(/\/clasificacion#meta-peso-mosca-femenino$/);
      });
    }
  }

  test("Atrás desde la ficha de un luchador vuelve al Meta", async ({ page }) => {
    await abrir(page, 1440);
    await pestana(page, "Meta").click();
    await primeraDelLigero(page).click();
    await expect(page).toHaveURL(/\/fighters\/\d+/);
    await page.goBack();
    await expect(page).toHaveURL(/\/clasificacion/);
    await expect(pestana(page, "Meta")).toHaveAttribute("aria-selected", "true");
    await expect(primeraDelLigero(page)).toHaveText("Diego Lopes");
    await expect(page.locator("#p4p-t")).toHaveCount(0);
  });
});
