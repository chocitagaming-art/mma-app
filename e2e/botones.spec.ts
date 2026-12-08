import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// ── Los botones hablan como la cabecera (dueño, 29-oct-2026) ─────────────────
//
// «me doy cuenta que las letras de "Más noticias y vídeos", "Próximas
// carteleras" y etc., es decir botones, no llevan nuestra tipografía de letra
// estilo UFC». La de la cabecera: Saira Condensed, en mayúsculas, seminegrita.
// Vive en buttonVariants (src/components/ui/button.tsx, con su test unitario);
// aquí se MIDE en las páginas de verdad:
//
//   · la fuente calculada es Saira Condensed y el texto va en mayúsculas;
//   · el cuerpo no encoge: 15 px como mínimo (16 en los CTA grandes), porque
//     unas mayúsculas condensadas a 14 px se leen más pequeñas que el Archivo
//     de antes;
//   · ninguna etiqueta se sale de su botón ni la página desborda, del móvil de
//     360 a la pantalla de 1920 (cada proyecto barre sus tres anchos);
//   · cada letra de cada botón la dibuja Saira. La «→» no está en su
//     subconjunto latino: caía en la Arial de reserva, fina y 2,5 px por
//     debajo de las mayúsculas. Ahora es un icono, centrado con el botón;
//   · y el botón, más ancho, no le quita sitio al vecino: el buscador del hero
//     y la fila de la cartelera en día de velada (al final del fichero).
//
// Los CTA de la portada salen de la base de producción (el último evento, el
// próximo): si un día faltan, ese botón se salta con su motivo.

const ANCHOS: Record<string, number[]> = {
  movil: [360, 390, 414],
  tablet: [768, 820, 1024],
  escritorio: [1280, 1440, 1920],
};

const anchosDe = (proyecto: string) => ANCHOS[proyecto.split("-")[0]] ?? [];

type Medida = {
  family: string;
  transform: string;
  size: number;
  weight: number;
  visible: boolean;
  clipped: boolean;
  outside: boolean;
  text: string;
  hasSvg: boolean;
  svgOffset: number | null;
  missingGlyphs: string[];
};

// Mide el elemento que lleva el estilo: el <button data-slot="button"> de
// dentro de un <Link><Button>, o el propio enlace/botón hecho a mano.
async function medir(target: Locator): Promise<Medida> {
  return target.evaluate((root) => {
    const el =
      (root.matches('[data-slot="button"]') ? root : root.querySelector('[data-slot="button"]')) ??
      root;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const svg = el.querySelector("svg");
    const s = svg?.getBoundingClientRect();
    // Una letra la dibuja Saira si mide lo mismo con dos reservas distintas
    // detrás: si a Saira le falta, cada reserva pinta la suya, con su ancho.
    const ctx = document.createElement("canvas").getContext("2d")!;
    const width = (font: string, ch: string) => {
      ctx.font = font;
      return ctx.measureText(ch).width;
    };
    // What the label takes: the box of the contents (text and arrow), not
    // scrollWidth. The Retransmisión button (.btn) paints its parallelogram
    // with a skewed ::before that pokes ~5 px out of each side, and scrollWidth
    // counts that decoration as overflow even when every letter fits.
    const range = document.createRange();
    range.selectNodeContents(el);
    const c = range.getBoundingClientRect();
    const label = (el.textContent ?? "").toUpperCase().replace(/\s+/g, "");
    const missingGlyphs = [...new Set(label)].filter(
      (ch) =>
        width(`600 40px "Saira Condensed", monospace`, ch) !==
        width(`600 40px "Saira Condensed", serif`, ch),
    );
    return {
      family: cs.fontFamily,
      transform: cs.textTransform,
      size: parseFloat(cs.fontSize),
      weight: Number(cs.fontWeight),
      visible: r.width > 0 && r.height > 0,
      clipped: c.width > 0 && (c.left < r.left - 1 || c.right > r.right + 1),
      outside: r.left < -1 || r.right > window.innerWidth + 1,
      text: el.textContent ?? "",
      hasSvg: Boolean(svg),
      svgOffset: s && s.height > 0 ? Math.abs(s.top + s.height / 2 - (r.top + r.height / 2)) : null,
      missingGlyphs,
    };
  });
}

async function expectVozUfc(target: Locator, nombre: string, minSize = 15): Promise<Medida> {
  const m = await medir(target);
  expect(m.family, `${nombre}: la fuente no es Saira Condensed (${m.family})`).toContain("Saira");
  expect(m.transform, `${nombre}: no va en mayúsculas`).toBe("uppercase");
  expect(m.weight, `${nombre}: peso ${m.weight}, por debajo de seminegrita`).toBeGreaterThanOrEqual(600);
  expect(m.size, `${nombre}: cuerpo de ${m.size} px, más pequeño que el del Archivo de antes`).toBeGreaterThanOrEqual(minSize);
  if (m.visible) {
    expect(m.clipped, `${nombre}: la etiqueta «${m.text}» se sale de su botón`).toBe(false);
    expect(m.outside, `${nombre}: el botón se sale de la pantalla`).toBe(false);
    expect(m.missingGlyphs, `${nombre}: letras que Saira no dibuja`).toEqual([]);
  }
  return m;
}

// Los CTA con flecha: la flecha es un icono, no la «→» de texto, y va
// centrada en vertical con el botón (las mayúsculas de Saira ya lo están).
function expectFlechaIcono(m: Medida, nombre: string) {
  expect(m.text, `${nombre}: lleva la «→» de texto, que Saira no tiene`).not.toContain("→");
  expect(m.hasSvg, `${nombre}: sin el icono de flecha`).toBe(true);
  if (m.visible) {
    expect(m.svgOffset, `${nombre}: la flecha no va centrada con el botón`).not.toBeNull();
    expect(m.svgOffset!, `${nombre}: la flecha va ${m.svgOffset} px descentrada`).toBeLessThanOrEqual(1);
  }
}

// 🪤 «load» y la hidratación no bastan: la página llega por streaming y React
// puede destapar el contenido unos cientos de ms DESPUÉS. Hasta entonces vive
// en un <div hidden id="S:1">, fuera del árbol de accesibilidad y con todo a
// 0 px: un `count()` da 0 y el test se SALTA callado («/en-vivo está en
// directo», sin estarlo), o mide «el botón mide 0.0» (visto el 29-oct).
async function abrir(page: Page, ruta: string) {
  const respuesta = await page.goto(ruta, { waitUntil: "load" });
  expect(respuesta?.status(), `HTTP en ${ruta}`).toBeLessThan(400);
  await esperarHidratacion(page);
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('div[hidden][id^="S:"]').length), {
      message: `${ruta}: el contenido sigue sin destaparse`,
    })
    .toBe(0);
  await page.evaluate(async () => {
    await document.fonts.load('600 16px "Saira Condensed"');
    await document.fonts.ready;
  });
}

test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

test("portada: los CTA de la home en Saira, mayúsculas y con su flecha centrada, de punta a punta del proyecto", async ({
  page,
}, testInfo) => {
  await abrir(page, "/");
  const feed = page.locator("section[data-home-feed]");
  const ctas: { nombre: string; target: Locator; flecha: boolean; minSize: number }[] = [
    // portada-news (1-dic-2026): one button under the news column, «Más
    // noticias en Tendencias» (a .btn--line). «Más noticias y vídeos» and
    // «Próximas carteleras» are gone (the hero already has the card's button).
    { nombre: "Más noticias en Tendencias", target: feed.getByRole("link", { name: /Más noticias en Tendencias/ }), flecha: true, minSize: 16 },
    { nombre: "Ver clasificación", target: page.getByRole("link", { name: /Ver clasificación/, includeHidden: true }), flecha: true, minSize: 16 },
    // r-4 (30-nov-2026): «Explorar plantilla» is gone (final/v2/portada.html
    // §1 has only the field); Enter sends the search (portada-hero.spec.ts).
    // s22, tanda 5: el botón rojo del hero dice a quién predice («Predecir
    // Adesanya vs Magomedov»; sin cartelera, «Predecir una pelea») y lleva su
    // flecha, como todo botón del sistema. Antes: «Predecir una pelea», sin flecha.
    { nombre: "Predecir (hero)", target: page.locator("[data-hero-predict]"), flecha: true, minSize: 16 },
  ];
  // d-2 (1-dic-2026): «Último evento» is «Resultados» (v2 §3) and its button
  // says «Ver el evento completo». Before: «Ver resultados completos».
  const resultados = page.locator('section[aria-labelledby="res-t"]').getByRole("link", { name: /Ver el evento completo/ });
  if ((await resultados.count()) > 0) {
    ctas.push({ nombre: "Ver el evento completo", target: resultados, flecha: true, minSize: 16 });
  } else {
    testInfo.annotations.push({ type: "info", description: "sin último evento en la base: «Ver el evento completo» no sale" });
  }
  // s22, tanda 5: «Ver cartelera» de la tarjeta vieja es ahora «Ver la cartelera
  // del sábado», al lado del rojo del hero (enmienda T5).
  const cartelera = page.getByRole("link", { name: /^Ver la cartelera del / });
  if ((await cartelera.count()) > 0) {
    ctas.push({ nombre: "Ver la cartelera del …", target: cartelera.first(), flecha: true, minSize: 15 });
  }

  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    for (const cta of ctas) {
      await expect(cta.target, `${cta.nombre} a ${ancho}`).toHaveCount(1);
      const m = await expectVozUfc(cta.target, `${cta.nombre} a ${ancho} px`, cta.minSize);
      if (cta.flecha) expectFlechaIcono(m, `${cta.nombre} a ${ancho} px`);
    }
    await expectNoHorizontalOverflow(page, `portada a ${ancho} px`);
  }
});

// Las mayúsculas acentuadas de la lengua, todas en Saira: si un día se cambia
// el subconjunto de la fuente, los botones no se quedan con letras de reserva.
// (La «→» no está, y por eso ningún <Button> la escribe como texto: lo vigila
// button.test.ts leyendo el código. Aquí no se afirma que falte: un subconjunto
// que la añadiera no rompería nada.)
test("las acentuadas en mayúscula las dibuja Saira", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "la fuente es la misma en todos los anchos y temas: basta un proyecto",
  );
  await abrir(page, "/");
  const cobertura = await page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    const desde = (ch: string) => {
      ctx.font = `600 40px "Saira Condensed", monospace`;
      const mono = ctx.measureText(ch).width;
      ctx.font = `600 40px "Saira Condensed", serif`;
      return mono === ctx.measureText(ch).width;
    };
    return Object.fromEntries([..."ÁÉÍÓÚÑÜ"].map((ch) => [ch, desde(ch)]));
  });
  for (const ch of "ÁÉÍÓÚÑÜ") expect(cobertura[ch], `«${ch}» no está en Saira`).toBe(true);
});

test("/fighters: «Restablecer filtros», «Cargar 24 más» y la paginación, en la misma voz", async ({ page }, testInfo) => {
  // s22 (28-nov): «Restablecer filtros» is a link and only shows with a filter
  // or an order on (final/luchadores.html); before, a button that was always there.
  await abrir(page, "/fighters?sort=wins");
  const restablecer = page.getByRole("link", { name: /Restablecer filtros/ });
  // luchadores-a (7-dic): las páginas esperan plegadas bajo «o ve por páginas»,
  // y «Cargar 24 más» habla con la misma voz.
  await expect(page.getByRole("button", { name: /^Cargar \d+ más$/ })).toBeEnabled();
  await page.getByText("o ve por páginas").click();
  const cargar = page.getByRole("button", { name: /^Cargar \d+ más$/ });
  const siguiente = page.getByRole("link", { name: "Ir a la página siguiente" });
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expectVozUfc(restablecer, `Restablecer filtros a ${ancho} px`);
    await expectVozUfc(siguiente, `Siguiente (paginación) a ${ancho} px`);
    // La maqueta (Main.dc.html) lo pide a 14 px, en Saira 800 con 0,12 em de aire.
    await expectVozUfc(cargar, `Cargar 24 más a ${ancho} px`, 14);
    await expectNoHorizontalOverflow(page, `/fighters a ${ancho} px`);
  }
});

test("/tendencias: las pestañas y «Cargar más», que eran IBM Plex Mono", async ({ page }, testInfo) => {
  await abrir(page, "/tendencias");
  const activa = page.locator('nav[aria-label="Tipo de contenido"] a[aria-current="page"]');
  await expect(activa).toHaveCount(1);
  const cargar = page.getByRole("link", { name: "Cargar más" });
  const hayMas = (await cargar.count()) > 0;
  if (!hayMas) testInfo.annotations.push({ type: "info", description: "/tendencias no tiene más que cargar hoy" });
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    // Las pestañas, como las del libra por libra y el Salón: 14 px, como la cabecera.
    await expectVozUfc(activa, `pestaña activa a ${ancho} px`, 14);
    if (hayMas) await expectVozUfc(cargar, `Cargar más a ${ancho} px`);
    await expectNoHorizontalOverflow(page, `/tendencias a ${ancho} px`);
  }
});

// r-8 (30-nov-2026): «Ver el combate» (old shadcn button, red outline) became
// «Dónde verlo», the system's line button (final/v2/evento-proximo.html:988).
// r-7 (30-nov-2026): the owner took «Entradas» out of the event header (the
// /eventos list keeps it). Before, this test only looked at «Entradas» when it
// was there; now it must not be there at all.
test("ficha del próximo evento: «Dónde verlo» y compañía, que eran IBM Plex Mono", async ({ page }, testInfo) => {
  await abrir(page, "/");
  const cartelera = page.getByRole("link", { name: /Ver (la )?cartelera/ });
  test.skip((await cartelera.count()) === 0, "no hay próximo evento en la base");
  const href = await cartelera.first().getAttribute("href");
  expect(href).toMatch(/^\/eventos\/\d+$/);
  await abrir(page, href!);
  const dondeVerlo = page.getByRole("button", { name: /Dónde verlo/ });
  await expect(dondeVerlo).toHaveCount(1);
  await expect(dondeVerlo).toHaveClass(/\bbtn btn--line\b/);
  await expect(dondeVerlo).toHaveAttribute("aria-controls", "donde-verlo");
  await expect(page.getByRole("link", { name: /^Entradas/ })).toHaveCount(0);
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expectVozUfc(dondeVerlo, `Dónde verlo a ${ancho} px`);
    await expectNoHorizontalOverflow(page, `${href} a ${ancho} px`);
  }

  // The panel it opens is new too (review of 30-nov): open it and check it at
  // the narrowest and widest width of this project — visible, chevron turned,
  // its four links, no red plate, no horizontal overflow.
  const anchos = anchosDe(testInfo.project.name);
  await dondeVerlo.click();
  await expect(dondeVerlo).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator("#donde-verlo");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link")).toHaveCount(4);
  const giro = await dondeVerlo.locator(".chev").evaluate((el) => getComputedStyle(el).transform);
  expect(giro, "the chevron did not turn with the panel open").not.toBe("none");
  // --tally-fill resolved to rgb() the way backgroundColor reports it (the
  // custom property itself reads back as "#d20a0a" and would never compare).
  const rojo = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.backgroundColor = "var(--tally-fill)";
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });
  const fondos = await panel
    .locator(".plate")
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(fondos.length, "the panel lost its Gratis / De pago plates").toBeGreaterThan(0);
  for (const fondo of fondos) expect(fondo, "a plate of the panel is red").not.toBe(rojo);
  for (const ancho of [anchos[0], anchos[anchos.length - 1]]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expect(panel).toBeVisible();
    await expectNoHorizontalOverflow(page, `${href} con «Dónde verlo» abierto a ${ancho} px`);
  }
});

// Uno por página: si el primero falla, los otros dos se siguen viendo.
test("/contacto: «Enviar mensaje»", async ({ page }, testInfo) => {
  await abrir(page, "/contacto");
  const enviar = page.getByRole("button", { name: /Enviar mensaje/ });
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expectVozUfc(enviar, `Enviar mensaje a ${ancho} px`, 16);
    await expectNoHorizontalOverflow(page, `/contacto a ${ancho} px`);
  }
});

test("/ufc-hoy: «Ver la velada» (o «Seguirlo en directo» si está en el aire)", async ({ page }, testInfo) => {
  await abrir(page, "/ufc-hoy");
  const velada = page.getByRole("link", { name: /^(Ver la velada|Seguirlo en directo)$/ });
  test.skip((await velada.count()) === 0, "/ufc-hoy sin velada candidata");
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await expectVozUfc(velada.first(), `/ufc-hoy a ${ancho} px`);
    await expectNoHorizontalOverflow(page, `/ufc-hoy a ${ancho} px`);
  }
});

// /en-vivo sin velada (T6b, B10: src/components/live/live-idle.tsx): «Ver la
// cartelera», el botón rojo bajo la cuenta atrás del próximo estelar, o «Ver
// próximos eventos» si no hay próximo evento. Antes dependía del día: en día de
// velada no había CTA y la prueba se saltaba sola en los 6 proyectos. Ahora va
// con la cookie del modo fijo en «sin» (datos enlatados, servidor con
// EN_VIVO_FIXTURE=1), así que mide lo mismo cualquier día, y si el servidor no
// está en modo fijo FALLA en vez de saltarse callada.
test("/en-vivo sin velada: «Ver la cartelera» o «Ver próximos eventos»", async ({ page, context, baseURL }, testInfo) => {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "sin", domain: host, path: "/" }]);
  await abrir(page, "/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="sin"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1);
  const cta = page.getByRole("link", { name: /^(Ver la cartelera|Cartelera|Ver próximos eventos)/ });
  await expect(cta.first(), "/en-vivo sin velada: falta su botón («Ver la cartelera» o «Ver próximos eventos»)").toBeVisible();
  for (const ancho of anchosDe(testInfo.project.name)) {
    await page.setViewportSize({ width: ancho, height: 900 });
    const m = await expectVozUfc(cta.first(), `/en-vivo a ${ancho} px`);
    expectFlechaIcono(m, `/en-vivo a ${ancho} px`);
    await expectNoHorizontalOverflow(page, `/en-vivo a ${ancho} px`);
  }
});

// ── Lo que un botón más ancho le quita al vecino (revisión del 29-oct) ───────
//
// Medir solo las etiquetas no basta. La letra nueva ensancha los botones, y
// donde un botón comparte fila, cada píxel que gana lo pierde el de al lado:
//
//   · El texto de ayuda del buscador del hero («Buscar luchadores, eventos o
//     noticias...») se cortaba a 1024 (el iPad en horizontal) y desde 916
//     cuando «Explorar plantilla» compartía su fila. r-4 (30-nov-2026): ese
//     botón ya no está, el campo ocupa toda la columna, y se sigue midiendo
//     que la ayuda cabe entera de 768 a 1280.
//   · En día de velada, «Ver en directo (hoy)» se pone al lado de «Ver
//     cartelera»: a 16 px los dos dejaban de caber en una fila a 390 y 414 px,
//     los iPhone más comunes, donde antes cabían.
//
// Cada test fija sus anchos y el hero es oscuro en los dos temas: basta un
// proyecto.
test.describe("lo que un botón más ancho le quita al vecino", () => {
  // Sin el service worker de la PWA, como portada-hero.spec.ts: estos tests
  // recargan la portada y miden cajas, y el SW sirve el CSS que tenga guardado.
  test.use({ serviceWorkers: "block" });

  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "escritorio-light",
      "cada test fija sus anchos y el tema no cambia la geometría: basta un proyecto",
    );
  });

  test("portada: el texto de ayuda del buscador cabe entero de 768 a 1280", async ({ page }) => {
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
    await abrir(page, "/");
    const medirBuscador = () =>
      page.evaluate(() => {
        const campo = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
        const cs = getComputedStyle(campo);
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        return {
          ayuda: ctx.measureText(campo.placeholder).width,
          hueco: campo.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        };
      });
    // Without the button the field has the whole column: the hint fits whole
    // everywhere it fitted before (916+) and now also on the iPad portrait.
    for (const ancho of [768, 820, 920, 1024, 1280]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      const m = await medirBuscador();
      expect(
        m.ayuda,
        `a ${ancho} px el texto de ayuda (${m.ayuda.toFixed(1)} px) no cabe en el campo (${m.hueco.toFixed(1)} px)`,
      ).toBeLessThanOrEqual(m.hueco + 0.5);
    }
  });

  // s22, tanda 5. ANTES: en día de velada «Ver en directo» (rojo) se ponía al
  // lado de «Ver cartelera» y se medía que cupieran en una fila a 390 y 414.
  // AHORA el hero tiene UN botón rojo («Predecir …»): «Ver en directo» va en
  // línea, y en el móvil cada botón ocupa su fila. Se mide que sale, que no es
  // rojo, que sigue habiendo un solo rojo, la voz y que nada desborda.
  test("portada: en día de velada, «Ver en directo» sale en línea, sin un segundo botón rojo y sin desbordar", async ({
    page,
  }) => {
    let directo = { phase: "pre", live: false, daysUntil: 0 as number | null };
    await page.route("**/api/live/now", (route) =>
      route.fulfill({ status: 200, json: { ...directo, eventId: null, eventName: null } }),
    );
    await abrir(page, "/");
    const casos = [
      { fase: { phase: "pre", live: false, daysUntil: 0 }, etiqueta: "Ver en directo (hoy)" },
      { fase: { phase: "pre", live: false, daysUntil: 1 }, etiqueta: "Ver en directo (mañana)" },
      { fase: { phase: "live", live: true, daysUntil: 0 }, etiqueta: "Ver en directo" },
    ];
    const hero = page.locator("section:has(h1)").first();
    for (const caso of casos) {
      directo = caso.fase;
      await page.evaluate(() => sessionStorage.removeItem("mma-live-now"));
      await abrir(page, "/");
      const enDirecto = hero.getByRole("link", { name: caso.etiqueta, exact: true });
      await expect(enDirecto, `el CTA «${caso.etiqueta}»`).toBeVisible();
      await expect(enDirecto).toHaveClass(/btn--line/);
      await expect(hero.locator(".btn--go"), "botones rojos en el hero").toHaveCount(1);
      for (const ancho of [360, 390, 414, 1280]) {
        await page.setViewportSize({ width: ancho, height: 900 });
        await expectVozUfc(enDirecto, `${caso.etiqueta} a ${ancho} px`);
        await expectNoHorizontalOverflow(page, `portada con el CTA de directo a ${ancho} px`);
      }
    }
  });

});
