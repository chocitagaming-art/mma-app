import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { PREMIUM_TILE } from "../src/components/fighter/premium-tile";
import { medirContrasteEnDegradados } from "./contraste-degradado";
import { expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";
import { esperarPie, fijarPie } from "./pie-asentado";

// T8 de la película — la primera auditoría de accesibilidad automática del repo.
//
// QUÉ CUBRE Y QUÉ NO, para que nadie la dé por más de lo que es:
//
//   SÍ  · contraste de TEXTO (WCAG 1.4.3) en los dos temas, que es donde se
//         cuelan las etiquetas grises sobre fondos claros. Incluido el texto
//         sobre DEGRADADO, pero eso NO lo mide axe: ver el 🪤 de abajo.
//   SÍ  · semántica de tabla: caption, scope, cabeceras con datos debajo. El
//         bloque de agarre pinta sus asaltos como tabla justo por esto.
//   SÍ  · aria-hidden que contenga algo enfocable — la regla que pilla el
//         patrón de plegado de event-bout-disclosure.tsx:79 si alguien mete un
//         enlace o un botón dentro de un panel cerrado.
//   NO  · el contraste de los GRÁFICOS (WCAG 1.4.11). axe-core no implementa
//         esa regla: solo mide texto. El contraste de la barra de agarre lo
//         vigila src/lib/contrast.test.ts, que lee globals.css y calcula los
//         ratios contra la superficie real y contra los colores adyacentes.
//
// Las dos redes juntas cubren el bloque entero. Ninguna sola basta.
//
// 🪤 Y HASTA EL 15-AGO-2026 ESTA CABECERA MENTÍA. Decía que el contraste de
// texto estaba cubierto, y para todo lo que va dentro de un tile era falso:
// axe-core no resuelve un fondo en DEGRADADO —y los tiles de la ficha son
// `bg-gradient-to-b from-card to-muted/60`—, así que no lo declara violación,
// lo deja en `incomplete`. Este fichero solo leía `violations`. Resultado: 29
// nodos de texto del bloque de agarre nunca se midieron, y por ese hueco se
// publicó durante cuatro días una línea a 4,01:1 en las 8.612 fichas.
//
// La lección no es «axe es limitado»: es que un vigilante tiene que declarar lo
// que NO mira, y este afirmaba lo contrario en su propia cabecera. Ahora los
// `incomplete` de contraste se resuelven en e2e/contraste-degradado.ts y los
// que ni ese resolvedor sabe decidir se cuentan y se congelan, para que un nodo
// nuevo no pueda volver a desaparecer en silencio.

// 14232 es el combate del maquetado: Sousa (rojo) vs Miranda (azul), U-DEC, y
// el ÚNICO tipo de ficha donde conviven los tres bloques (película + agarre +
// asalto a asalto). Son 32 combates de 8.612.
// 3821 es una ficha normal, de las 8.580 que NO tienen película: ahí el bloque
// de agarre queda pegado a "Asalto a asalto" sin nada en medio.
// s22 (tanda 4): la ficha del luchador en el diseño nuevo, con la de un
// debutante sin peleas en la UFC (estados vacíos, nunca ceros). u-i6e (1-dic):
// era la 9133 (Kropschot), que se fusiona en la 9150; ahora la 263 (Lucas
// Camacho: 0 peleas en `fights`, 7 de historial fuera de la UFC, 0 noticias).
// s22 (tanda 4, «evento», 29-nov): la ficha del evento en el diseño nuevo, una
// pasada (1093, UFC 333: titular, ganador, caja de las casas, bonos, Título,
// caras en gris) y una próxima lejana (1101, feb-2027: póster junto a los
// botones, «Favorito de las casas» por fila).
// s22 (tanda 4, «tendencias-ufchoy», 29-nov): Tendencias (la noticia principal,
// el río y las pestañas sobre la jaula), su pestaña «Canales» (índice y un
// estante) y ¿Hay UFC hoy? (el veredicto en placa blanca, el panel, «Dónde
// verlo» y la cartelera con la fila propia).
const FICHAS = [
  { url: "/fights/14232", que: "los tres bloques" },
  { url: "/fights/3821", que: "sin película" },
  { url: "/fighters/6493", que: "ficha del luchador" },
  { url: "/fighters/263", que: "ficha de un debutante" },
  { url: "/eventos/1093", que: "evento pasado" },
  { url: "/eventos/1101", que: "evento próximo" },
  { url: "/tendencias", que: "tendencias" },
  { url: "/tendencias?tipo=canales", que: "tendencias, canales" },
  { url: "/ufc-hoy", que: "hay UFC hoy" },
  { url: "/como-predecimos", que: "cómo predecimos" },
] as const;

// Las reglas se declaran por etiqueta y no por nombre: así, cuando axe añada
// comprobaciones nuevas a WCAG 2.1 AA, entran solas.
const ETIQUETAS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Espera a que el tema esté REALMENTE aplicado antes de medir nada.
 *
 * 🪤 Sin esto la auditoría era una moneda al aire, y se cazó midiendo: next-themes
 * ponía la clase `light`/`dark` en el <html> desde JavaScript, así que había una
 * ventana de ~100 ms en la que el documento no tenía ninguna de las dos y se
 * pintaba con la paleta clara. Desde d-9 («todo negro», 8-dic-2026) solo hay
 * tema oscuro y `dark` viene ya en el HTML servido; se sigue comprobando por si
 * alguien la quita.
 *
 * Apareció como 4 tests "flaky" en el megatest: fallaban a la primera y pasaban
 * al reintento. Un vigilante que unas veces mira y otras no es peor que ninguno,
 * porque enseña a ignorar sus rojos.
 */
async function esperarTema(page: Page) {
  await expect(page.locator("html")).toHaveClass(/(^|\s)dark(\s|$)/);
}

/**
 * Recorre la página entera y espera a que la altura deje de moverse.
 *
 * 🪤 ESTO NO ES PRECAUCIÓN: sin ello la auditoría es decorativa. Next sirve la
 * ficha por streaming, así que el contenido llega dentro de contenedores
 * ocultos y un script en línea lo coloca después. Mientras está ahí, cada
 * elemento mide 0x0 — y axe SALTA todo lo que mide cero, sin avisar de nada.
 *
 * Medido el 11-ago-2026 en /fights/3821 a 1280 px:
 *
 *     altura del cuerpo antes de asentar . . . 1.257 px  ->  0 violaciones
 *     altura después de asentar  . . . . . . . 3.477 px  ->  2 violaciones
 *
 * Dos tercios de la página no se estaban auditando, y la puerta salía verde.
 */
async function asentar(page: Page) {
  await page.waitForLoadState("load");
  await page.evaluate(async () => {
    const paso = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += paso) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
  });
  // [n-26] The footer's band brings its words by fetch once it is near: without
  // waiting for them, the audit measured the poster (.p3e) only some times.
  await esperarPie(page);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });

  let previa = -1;
  for (let i = 0; i < 20; i += 1) {
    const altura = await page.evaluate(() => document.body.scrollHeight);
    if (altura === previa) {
      return;
    }
    previa = altura;
    await page.waitForTimeout(100);
  }
}

/**
 * Abre todos los <details> antes de auditar.
 *
 * Sin esto el desplegable del bloque de agarre NO se audita: el contenido de un
 * <details> cerrado está oculto y axe salta lo oculto, así que la tabla de
 * asaltos —que es justo la parte con semántica que hay que vigilar— quedaría
 * fuera del alcance del vigilante sin que nadie se enterara.
 */
async function abrirDesplegables(page: Page) {
  await page.evaluate(() => {
    for (const d of Array.from(document.querySelectorAll("details"))) {
      d.open = true;
    }
  });
}

/**
 * DEUDA CONOCIDA. Hoy: NINGUNA.
 *
 * Aquí vivían tres nodos de tema oscuro anotados el 11-ago-2026, y los tres se
 * arreglaron el 15-ago (ver el commit del bloque 2):
 *
 *   · botón con blanco sobre --primary oscuro . . . . . 3,88:1
 *   · distintivo «Ganador» sobre --corner-red oscuro . . 3,57:1
 *   · la tabla de round-by-round.tsx sin recorrido por teclado
 *
 * 🪤 Y LA LISTA ESTABA MAL, que es lo que hay que recordar. Anotaba el rojo y
 * NO el azul, cuando el azul estaba peor (3,20:1): no salía porque las dos
 * fichas que audita este fichero tienen ganador de la esquina roja. Una lista
 * de deuda escrita a partir de lo que la muestra enseña describe la muestra,
 * no el sitio.
 *
 * La lista se deja vacía, y no se borra el mecanismo: filtrar NODO a NODO (y no
 * regla a regla) es lo que permite anotar un incumplimiento concreto sin apagar
 * la regla para todos los demás.
 */
const DEUDA_CONOCIDA: { regla: string; enHtml: string; nota: string }[] = [];

const esDeudaConocida = (reglaId: string, html: string) =>
  DEUDA_CONOCIDA.some(
    (deuda) => deuda.regla === reglaId && html.includes(deuda.enHtml),
  );

async function auditar(page: Page) {
  await asentar(page);
  await abrirDesplegables(page);
  const { violations, incomplete } = await new AxeBuilder({ page })
    .withTags(ETIQUETAS)
    .analyze();

  // 🪤 `incomplete` NO ES RUIDO: es donde axe deja lo que no sabe decidir, y
  // hasta el 15-ago-2026 este fichero solo leía `violations`. Todo el texto de
  // un tile va sobre el degradado de PREMIUM_TILE, y ante un degradado axe se
  // abstiene: 29 nodos del bloque de agarre caían ahí en silencio mientras la
  // cabecera de este fichero afirmaba cubrir el contraste de texto.
  // (h-8, 3-dic-2026: la ficha de combate ya no usa tiles; d-13: la ficha de
  // luchador casi tampoco; portada-4, 14-dic: la portada ninguno.)
  const candidatos = incomplete
    .filter((v) => v.id === "color-contrast")
    .flatMap((v) =>
      v.nodes.map((n) => ({
        target: n.target.map(String),
        html: n.html,
        mensaje: [...n.any, ...n.all, ...n.none]
          .map((c) => c.message ?? "")
          .join(" "),
      })),
    );
  const degradados = await medirContrasteEnDegradados(page, candidatos);

  // Se filtra NODO a NODO, no regla a regla: si aparece otro elemento que
  // incumple color-contrast, la violación sobrevive al filtro y falla.
  const vivas = violations
    .map((v) => ({
      ...v,
      nodes: v.nodes.filter((n) => !esDeudaConocida(v.id, n.html)),
    }))
    .filter((v) => v.nodes.length > 0);

  // Los fallos del degradado entran por la misma puerta que los de axe, con la
  // misma regla, para que la lista de deuda los filtre igual y para que no haya
  // dos sitios donde mirar.
  const delDegradado = degradados.fallos.filter(
    (f) => !esDeudaConocida("color-contrast", f.html),
  );
  if (delDegradado.length > 0) {
    vivas.push({
      id: "color-contrast",
      impact: "serious",
      help: "Texto sobre degradado: contraste insuficiente (medido por e2e/contraste-degradado.ts, no por axe)",
      description: "",
      helpUrl: "",
      tags: [],
      nodes: delDegradado.map((f) => ({
        html: f.html,
        target: [f.target],
        failureSummary: `${f.ratio}:1 sobre ${f.fondo} con texto ${f.color}; exige ${f.exigido}:1. Texto: «${f.texto}»`,
        any: [],
        all: [],
        none: [],
        impact: "serious" as const,
      })),
    } as (typeof vivas)[number]);
  }

  return { violations, vivas, degradados };
}

type Violaciones = Awaited<ReturnType<typeof auditar>>["vivas"];

function informe(violations: Violaciones) {
  return violations
    .map(
      (v) =>
        `[${v.impact ?? "?"}] ${v.id}: ${v.help}\n` +
        v.nodes
          .slice(0, 3)
          .map((n) => `    ${n.target.join(" ")}\n      ${n.failureSummary ?? ""}`)
          .join("\n"),
    )
    .join("\n\n");
}

for (const ficha of FICHAS) {
  test(`${ficha.url} (${ficha.que}) no tiene violaciones de accesibilidad`, async ({
    page,
  }) => {
    await page.goto(ficha.url);
    await expect(page.locator("#main-content")).toBeVisible();
    await esperarTema(page);

    const { vivas } = await auditar(page);

    expect(
      vivas,
      `Violaciones en ${ficha.url}:\n\n${informe(vivas)}`,
    ).toEqual([]);
  });
}

// /clasificacion, rediseñada el 21-oct-2026 (caras grandes y el campeón en
// dorado). Lo que aquí importa es justo lo que axe NO decide solo: el bloque
// del campeón va sobre un lavado dorado en DEGRADADO, así que su «Campeón» en
// ámbar, el apodo y el récord caen en `incomplete` y los mide
// contraste-degradado.ts contra el peor color del degradado. Y la etiqueta
// «Nuevo» de las filas estaba a 4,23:1 en claro desde antes del rediseño.
test("/clasificacion no tiene violaciones de accesibilidad", async ({ page }) => {
  await page.goto("/clasificacion");
  await expect(page.locator("#main-content")).toBeVisible();
  await expect(page.locator("main ol > li").first()).toBeVisible();
  await esperarTema(page);
  // 🪤 Las tarjetas entran con animate-rise, que arranca en opacidad 0: medido
  // a media animación, el rojo de «Nuevo» en oscuro sale #e6484e en vez de
  // #ff4f56 y da 4,02 donde en reposo pasa. Se audita el color EN REPOSO: se
  // espera a que acaben las animaciones finitas (las infinitas, como el pulso
  // del directo, no acaban nunca).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );

  const { vivas } = await auditar(page);
  expect(vivas, `Violaciones en /clasificacion:\n\n${informe(vivas)}`).toEqual([]);
  // Que el texto de los bloques de campeón se haya medido de verdad: sin esto,
  // «cero fallos» y «no medí nada» son indistinguibles. Desde la remodelación
  // (s22) ya no va sobre un lavado dorado en degradado sino sobre fondo liso,
  // así que lo decide axe: ningún nodo suyo puede quedar en `incomplete`, y al
  // menos la placa y el nombre de 8 campeones tienen que haber pasado.
  const campeones = await new AxeBuilder({ page })
    .include("main .ranking-champion")
    .withRules(["color-contrast"])
    .analyze();
  const sinDecidir = campeones.incomplete.flatMap((r) => r.nodes.map((n) => n.html.slice(0, 80)));
  expect(sinDecidir, "texto de los bloques de campeón que axe no supo medir").toEqual([]);
  const medidos = campeones.passes.flatMap((r) => r.nodes).length;
  expect(medidos, "textos de los bloques de campeón medidos por axe").toBeGreaterThanOrEqual(16);
});

// La lista de deuda no puede convertirse en un cajón donde las cosas entran y
// nunca salen. Este test la mantiene honesta: si alguien arregla una de las
// tres, aquí sale en rojo pidiendo que se borre de la lista.
// El resolvedor de degradados tampoco lo sabe todo, y lo que no sabe hay que
// CONTARLO. Sin este test, un nodo que el resolvedor no pueda medir se
// comportaría igual que antes —desaparecer sin dejar rastro—, que es el fallo
// que se acaba de arreglar, solo que una capa más adentro.
test("los nodos que el resolvedor de degradados NO sabe medir siguen siendo los que creemos", async ({
  page,
}) => {
  test.skip(
    test.info().project.name !== "movil-dark",
    "el recuento es el mismo en los seis proyectos; se comprueba una vez",
  );
  // Two pages, two axe runs (h-8): give it the room of two tests.
  test.slow();

  // [n-26] The footer's poster with the same words every day: with or without
  // odds, on air or not, its nodes change with the card of the week.
  await fijarPie(page);
  await page.goto("/fights/14232");
  await expect(page.locator("#main-content")).toBeVisible();
  await esperarTema(page);

  const { degradados } = await auditar(page);

  // Hoy el resolvedor decide TODOS los candidatos. Si algún día aparece un
  // fondo que no sabe componer (una imagen, un filtro, un color exótico), este
  // número sube y hay que mirarlo, no subirlo aquí sin más.
  //
  // Remodelación s22 (28-nov): the footer's outline button («Ver la cartelera»)
  // sits on the cage PHOTO, which no resolver of colours can compose. It is
  // measured on the real pixels in e2e/jaula-contraste.spec.ts instead, so it is
  // listed here by name (the event id changes every week, hence the N).
  // If another outline button to an event ever lands on a photo, this list hides
  // it too: add it to the pixel spec before adding it here.
  // On a card night the same button says «Ir al directo» and goes to /en-vivo.
  //
  // s22 (tanda 4, «cara-a-cara-unico»): BEFORE, the list held the footer's two
  // selectors only, written «.btn.btn--line». NOW the fight page carries a
  // second outline button («Compararlos», in the face-off's foot), so axe
  // writes the footer's selector the other way round («.btn--line.btn») and
  // adds that one. Why axe cannot settle it: the button's surface is its
  // skewed ::before (z-index -1), not the element. Unlike the footer, it does
  // NOT sit on a photo: the foot is solid --air-bg (#08080a) and the text
  // --air-ink (#f5f3ef), 18.1:1, the system's first token pair.
  const conocidos = [
    'no hay ancestro con degradado · .btn.btn--line[href="/eventos/N"]',
    'no hay ancestro con degradado · .btn.btn--line[href="/en-vivo"]',
    'no hay ancestro con degradado · .btn--line.btn[href="/eventos/N"]',
    'no hay ancestro con degradado · .btn--line.btn[href="/en-vivo"]',
    "no hay ancestro con degradado · .cara__acts > div > .btn--line.btn",
    // 4-dic ([desborde]): once the header strip stopped widening the phone page, axe found the
    // footer's «Ver la cartelera» unique by its href alone and writes it bare. Same button, same
    // cage photo, same pixel check in e2e/jaula-contraste.spec.ts.
    'no hay ancestro con degradado · a[href="/eventos/N"]',
    // t1/final-plantilla (8-dic-2026): the fight template's new text on its cage bands
    // («La clave», «Dónde pegó», the radar). On the cage PHOTO, which no colour resolver
    // can compose: each one measured on the real pixels in e2e/jaula-contraste.spec.ts
    // («los textos de /fights/14232…», 390/768/1280 px, against the LIGHTEST pixel behind
    // its letters). Worst of the three widths, all ≥ 4.5:1:
    "no hay ancestro con degradado · #clave-t", // «La clave»: 9.47:1 (390 px)
    "no hay ancestro con degradado · #silueta-t", // «Dónde pegó»: 4.59:1 (390 px, the light's centre; 13.28:1 at 1280)
    "no hay ancestro con degradado · #rd-t", // «Quién es mejor en qué»: 5.52:1 (390 px)
    "no hay ancestro con degradado · .kf.kf--r:nth-child(N) > .kf__who", // key figure's name: 17.02:1
    "no hay ancestro con degradado · .kf.kf--r:nth-child(N) > .kf__lbl", // key figure's label: 9.29:1
    "no hay ancestro con degradado · .pcsil__fig--r > .pcsil__cap", // silhouette caption: 10.81:1
    "no hay ancestro con degradado · .pcsil__fig--b > .pcsil__cap", // silhouette caption: 10.75:1
    // A blue corner's key figure (not on 14232) would be «.kf.kf--b…»: not listed until measured.
    // [n-26] (14-dic-2026): the captions of the footer's poster (.p3e, 13-dic; «pNe»: the digit
    // is replaced below too). Its box is solid --air-bg over the cage photo, but axe gives up on
    // these eight («background gradient»), and it only met them when the poster's fetch won the
    // race: hence the flake. Measured on the real pixels in e2e/jaula-contraste.spec.ts («los textos
    // del cartel del pie», 320/390/768/1280 px, with a card ahead and on air), same at every width:
    "no hay ancestro con degradado · .pNe__row--r > .pNe__cap > .pNe__n", // red's name: 18.06:1
    "no hay ancestro con degradado · .pNe__row--r > .pNe__cap > small", // country and place: 10.81:1
    "no hay ancestro con degradado · .pNe__row--r > .pNe__cap > .pNe__rec", // record: 18.06:1
    "no hay ancestro con degradado · .pNe__row--r > .pNe__cap > .pNe__rec > i", // its label: 6.90:1
    "no hay ancestro con degradado · .pNe__row--b > .pNe__cap > .pNe__n", // blue's name: 18.06:1
    "no hay ancestro con degradado · .pNe__row--b > .pNe__cap > small", // country and place: 10.81:1
    "no hay ancestro con degradado · .pNe__row--b > .pNe__cap > .pNe__rec", // record: 18.06:1
    "no hay ancestro con degradado · .pNe__row--b > .pNe__cap > .pNe__rec > i", // its label: 6.90:1
  ];
  expect(
    degradados.sinResolver
      .map((n) => `${n.motivo} · ${n.target.replace(/\d+/g, "N")}`)
      .filter((n) => !conocidos.includes(n))
      .sort(),
    `el resolvedor se ha topado con algo nuevo; míralo antes de tocar este número: ${JSON.stringify(degradados.sinResolver)}`,
  ).toEqual([]);

  // Y que efectivamente esté midiendo: un resolvedor que no resuelve nada
  // también devolvería cero fallos.
  //
  // h-8 and d-13 (3-dec) took the gradient tiles (PREMIUM_TILE) off the fight
  // and fighter pages, and portada-4 (14-dec) off the home's «Tus favoritos»,
  // where this check lived. What is left of them depends on the week's data
  // (UpcomingBouts, only with a bout booked). So the resolver is given its own
  // tile, with the real classes and the page's real colours: one text that
  // reads well and one that does not. It must measure both and catch the second.
  await page.evaluate((tile) => {
    const box = document.createElement("div");
    box.id = "tile-probe";
    box.className = `${tile} p-5`;
    box.innerHTML =
      '<p id="tile-good" class="text-foreground">Texto que se lee</p>' +
      '<p id="tile-bad" style="color:#55555c">Texto que no se lee</p>';
    document.querySelector("#main-content")!.prepend(box);
  }, PREMIUM_TILE);
  const { incomplete } = await new AxeBuilder({ page })
    .include("#tile-probe")
    .withRules(["color-contrast"])
    .analyze();
  const sonda = await medirContrasteEnDegradados(
    page,
    incomplete.flatMap((v) =>
      v.nodes.map((n) => ({
        target: n.target.map(String),
        html: n.html,
        mensaje: [...n.any, ...n.all, ...n.none].map((c) => c.message ?? "").join(" "),
      })),
    ),
  );
  expect(sonda.sinResolver, "el resolvedor no supo medir la sonda").toEqual([]);
  expect(sonda.resueltos, "el resolvedor no midió los dos textos de la sonda").toBe(2);
  expect(sonda.fallos.map((f) => f.target), "solo el texto malo").toEqual(["#tile-bad"]);
});

// portada-4 (14-dic-2026): the general audit sees the home with nothing saved.
// With fighters in it, «Tus favoritos» is flat colour and axe decides it alone.
test("«Tus favoritos» con luchadores guardados no tiene fallos de accesibilidad", async ({ page }) => {
  const semilla = [
    { id: 6493, name: "Charles Oliveira" },
    { id: 6495, name: "Mateusz Gamrot" },
    { id: 6344, name: "Quillan Salkilld" },
  ].map((f, i) => ({ ...f, headshotUrl: null, addedAt: i + 1 }));
  // Seeded before the page runs: the favourites store only hears `storage` and
  // its own CustomEvent, never a write made afterwards (favoritos.spec.ts).
  await page.addInitScript((valor) => localStorage.setItem("mma:favorites", valor), JSON.stringify(semilla));
  await page.route("**/api/fighters/upcoming*", (route) => route.fulfill({ json: { bouts: [] } }));
  await fakeYouTubeEmbeds(page);
  await page.goto("/");
  await esperarTema(page);
  const franja = page.locator('[data-home-section="favoritos"]');
  await expect(franja.getByRole("listitem")).toHaveCount(3);
  await expect(franja.getByText("Sin combate programado")).toHaveCount(3);
  await franja.scrollIntoViewIfNeeded();
  const { violations, passes } = await new AxeBuilder({ page })
    .include('[data-home-section="favoritos"]')
    .withTags(ETIQUETAS)
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  expect(passes.filter((r) => r.id === "color-contrast").flatMap((r) => r.nodes).length).toBeGreaterThanOrEqual(4);
});

test("la lista de deuda de accesibilidad sigue vacía", async ({ page }) => {
  // Antes este test comprobaba que las tres deudas SEGUÍAN ahí, para que la
  // lista no se pudriera. Ahora que están arregladas comprueba lo contrario:
  // que nadie mete una nueva sin enterarse. Un nodo en la lista es una decisión
  // deliberada y tiene que doler apuntarlo.
  test.skip(
    test.info().project.name !== "movil-dark",
    "se comprueba una vez, en el tema donde estaban las tres",
  );

  expect(
    DEUDA_CONOCIDA,
    "si añades deuda, escribe aquí por qué no se arregla y cuándo se revisa",
  ).toEqual([]);

  // Y que la auditoría sigue siendo capaz de ver la página entera: sin esto,
  // «cero violaciones» y «no miré nada» son indistinguibles.
  await page.goto("/fights/3821");
  await expect(page.locator("#main-content")).toBeVisible();
  await esperarTema(page);
  const { violations } = await auditar(page);
  expect(violations.map((v) => v.id).sort()).toEqual([]);
});

// La especificación de la película exige 375 px, y el viewport "móvil" de la
// casa son 390. Cuarenta y cinco píxeles menos parecen poco y no lo son: es el
// ancho al que el par de apellidos de la barra se toca en el centro.
test.describe("a 375 px, el ancho que exige la especificación", () => {
  for (const ficha of FICHAS) {
    test(`${ficha.url} aguanta 375 px sin desbordar ni perder accesibilidad`, async ({
      page,
    }) => {
      // Solo en los proyectos móviles: al forzar el viewport, en tablet y
      // escritorio sería exactamente la misma medida repetida tres veces.
      test.skip(
        !test.info().project.name.startsWith("movil"),
        "se mide una sola vez por tema, en el proyecto móvil",
      );

      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(ficha.url);
      await expect(page.locator("#main-content")).toBeVisible();
    await esperarTema(page);

      await expectNoHorizontalOverflow(page, `${ficha.url} a 375 px`);

      const { vivas } = await auditar(page);
      expect(
        vivas,
        `Violaciones en ${ficha.url} a 375 px:\n\n${informe(vivas)}`,
      ).toEqual([]);
    });
  }
});
