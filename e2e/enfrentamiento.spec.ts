import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Route } from "@playwright/test";

import { combateAnunciadoCuotas, sinPrevia } from "./combate-anunciado";
import { fakeYouTubeEmbeds } from "./helpers";

// ── Fase 13B · /enfrentamiento y las DOS ramas de la predicción ────────────
//
// 🔴 NINGÚN TEST DE ESTE FICHERO LLAMA AL MICROSERVICIO. `/api/predict` se
// intercepta SIEMPRE con `page.route`, registrado ANTES del `goto`. Razones
// medidas, y las tres importan:
//   · el servicio de Render duerme y tarda ~56 s en despertar (maxDuration = 60
//     en predict/route.ts:14): un test real se comería el reloj del megatest;
//   · una llamada desde el NAVEGADOR sí manda Origin, así que pasa el guard y
//     GASTA cupo del limitador — al revés que los POST de api.spec.ts, que
//     mueren en el 403 y cuestan cero;
//   · y la explicación de la predicción cobra tokens de Anthropic por petición
//     (lib/prediction.ts).
// Con el route puesto, la petición ni sale del navegador.
//
// ⚠️ UN SOLO PROYECTO. Aquí no hay nada que dependa del viewport y sí varias
// rutas con freno cerca.
//
// 💡 Este fichero NO gasta ni una petición real: la búsqueda de luchador ya la
// cubre `buscadores.spec.ts` con su única llamada a `/api/fighters/search`.
// Aquí se sirve con `page.route` para no subir ese bucket de 3/5 a 4/5.

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "la predicción no depende del viewport: un solo proyecto",
  );
});

// The home page, /en-vivo and the event pages mount YouTube players on their
// own (the turn manager): they get the fake YouTube of e2e/helpers.ts.
test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

const ROJO = { id: 6493, nombre: "Charles Oliveira" };
const AZUL = { id: 6495, nombre: "Mateusz Gamrot" };
const TERCERO = { id: 6344, nombre: "Quillan Salkilld" };
const PAREJA = `/enfrentamiento?red=${ROJO.id}&blue=${AZUL.id}`;

function perfil(id: number, name: string) {
  return {
    id,
    name,
    nickname: null,
    headshot_url: null,
    wins: 10,
    losses: 3,
    draws: 0,
    height_cm: 178,
    reach_cm: 188,
    stance: "Orthodox",
    latest_weight_class: "Lightweight",
    aggregate_stats: {
      sigStrikesLandedPerFight: 40,
      sigStrikeAccuracy: 0.5,
      knockdownsPerFight: 0.3,
      takedownsLandedPerFight: 1.2,
      takedownAccuracy: 0.4,
      submissionAttemptsPerFight: 1,
      controlTimePerFightSeconds: 120,
    },
  };
}

// 🔴 LOS IDs DEL MOCK TIENEN QUE SER LOS DE LA URL. `showPrediction`
// (matchup-client.tsx:207-213) compara `prediction.fighters.red.id` con la
// esquina roja y `blue.id` con la azul. Con otros ids el fetch va bien, no hay
// error, no hay banner... y NO SE PINTA NADA. El fixture del repo
// (src/lib/__fixtures__/predict-response.json) trae 1489/448, así que copiarlo
// tal cual daría una pantalla muda y horas de depuración.
const PREDICCION = {
  redProbability: 0.65,
  blueProbability: 0.35,
  lowConfidence: false,
  topFeatures: [
    { name: "sig_strikes_landed_per_fight", value: 1.2, contribution: 0.08, direction: "red" },
    { name: "takedown_defense", value: -0.4, contribution: -0.03, direction: "blue" },
    { name: "win_streak", value: 0.9, contribution: 0.05, direction: "red" },
  ],
  featureValues: {},
  context: { matchupDate: "2026-08-02", weightClass: "Lightweight" },
  fighters: { red: perfil(ROJO.id, ROJO.nombre), blue: perfil(AZUL.id, AZUL.nombre) },
  modelTrainedAt: null,
  explanation: "Explicación de mentira para el test.",
  explanationSource: "fallback",
};

// s22 (tanda 4, «enfrentamiento-desplegable»). Until 29-nov each combobox
// started with the chosen name as its query, so 300 ms after landing on
// ?red=&blue= both searched for it and OPENED their list over the page (the
// production bug of ajustes.md §5), and spent two requests of the limiter. A
// name that is already chosen is not a search: no request, no open list.
test("con ?red=&blue= ningún desplegable se abre solo ni se busca al cargar", async ({ page }) => {
  const busquedas: string[] = [];
  await page.route("**/api/fighters/search*", (route) => {
    busquedas.push(route.request().url());
    return route.fulfill({
      json: [{ id: TERCERO.id, name: TERCERO.nombre, headshotUrl: null, nationality: "Australia" }],
    });
  });

  await page.goto(PAREJA);
  await expect(page.getByRole("combobox", { name: "Esquina roja" })).toHaveValue(ROJO.nombre);
  // 300 ms is the debounce; a full second covers it plus the (mocked) answer.
  await page.waitForTimeout(1_000);

  await expect(page.locator('[role="listbox"]:visible')).toHaveCount(0);
  for (const esquina of ["Esquina roja", "Esquina azul"]) {
    await expect(page.getByRole("combobox", { name: esquina })).toHaveAttribute("aria-expanded", "false");
  }
  expect(busquedas, "buscó el nombre ya elegido al cargar").toEqual([]);

  // Typing something else still searches and opens the list.
  await page.getByRole("combobox", { name: "Esquina roja" }).fill(TERCERO.nombre);
  await expect(
    page.getByRole("listbox", { name: "Resultados de búsqueda para Esquina roja" }),
  ).toBeVisible();
});

// Revisión del 13-dic: en el móvil los dos buscadores van uno encima del otro y el
// de la esquina azul se pintaba sobre la lista del de la roja: el toque caía en él.
test("en el móvil la lista del primer buscador no queda debajo del segundo", async ({ page }) => {
  await page.route("**/api/fighters/search**", (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5].map((n) => ({ id: 6000 + n, name: `Diego Lopes ${n}`, headshotUrl: null })),
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/enfrentamiento");
  await page.locator(".search input").first().fill("lopes");
  const options = page.locator(".sugg a, .sugg [role=option]");
  await expect(options.first()).toBeVisible();
  const covered = await options.evaluateAll((list) =>
    list
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const box = el.closest(".sugg")!.getBoundingClientRect();
        const y = r.top + r.height / 2;
        if (y > box.bottom || y > innerHeight) return false; // scrolled out of the list
        const hit = document.elementFromPoint(r.left + r.width / 2, y);
        return !(hit && (el.contains(hit) || hit.contains(el)));
      })
      .map((el) => el.textContent),
  );
  expect(covered).toEqual([]);
});

test("el cara a cara pinta las dos esquinas y sus medidas", async ({ page }) => {
  await page.goto(PAREJA);

  // Por ROL y no por texto: "Charles Oliveira" suelto son 3 nodos en esta página
  // y "Esquina roja" son 2.
  await expect(page.getByRole("combobox", { name: "Esquina roja" })).toHaveValue(ROJO.nombre);
  await expect(page.getByRole("combobox", { name: "Esquina azul" })).toHaveValue(AZUL.nombre);

  // Las filas de la tira del cara a cara (buildTapeRows de lib/tale-tape.ts,
  // la MISMA que la de /fights desde la tanda 4 de s22; sus casos, en
  // tale-tape.test.ts). Aquí se comprueba que de verdad se ven.
  for (const fila of ["Récord", "Altura", "Alcance"]) {
    await expect(page.getByText(fila, { exact: true })).toBeVisible();
  }

  await expect(page.getByRole("button", { name: "Predecir resultado" })).toBeVisible();
});

test("si el servicio de predicción está caído, lo dice y ofrece reintentar", async ({ page }) => {
  // La rama 503 se decide ANTES de leer el cuerpo (matchup-client.tsx:180-184),
  // así que el JSON da igual.
  await page.route("**/api/predict", (route) =>
    route.fulfill({ status: 503, json: { error: "no disponible" } }),
  );

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();

  await expect(page.getByText("Predicción no disponible por ahora.")).toBeVisible();
  await expect(page.getByText("El servicio de predicción está fuera de línea")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();

  // Y no se pinta ninguna probabilidad: el banner sustituye a la predicción, no
  // convive con ella.
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(0);
});

// pred-1 (revisión del 21-dic): la predicción ya puede tardar ~65 s (el modelo
// despertando). Si mientras tanto se cambia una esquina, la respuesta vieja no se
// pinta sobre la pareja nueva, y la nueva se puede predecir sin esperar.
test("al cambiar de esquina mientras espera, la respuesta vieja no cae en la pareja nueva", async ({ page }) => {
  const pendientes: Route[] = [];
  await page.route("**/api/predict", (route) => {
    pendientes.push(route);
  });
  await page.route("**/api/fighters/search*", (route) =>
    route.fulfill({
      json: [{ id: TERCERO.id, name: TERCERO.nombre, headshotUrl: null, nationality: "Australia" }],
    }),
  );

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();
  await expect.poll(() => pendientes.length, { message: "la predicción no llegó a pedirse" }).toBe(1);

  await page.getByRole("combobox", { name: "Esquina azul" }).fill(TERCERO.nombre);
  await page.getByRole("option", { name: new RegExp(TERCERO.nombre) }).click();
  await expect(page.getByRole("combobox", { name: "Esquina azul" })).toHaveValue(TERCERO.nombre);
  await expect(page.getByRole("button", { name: "Predecir resultado" })).toBeEnabled();

  // Llega por fin la respuesta (buena) de la pareja vieja: no se pinta nada.
  await pendientes[0].fulfill({ status: 200, json: PREDICCION });
  await page.waitForTimeout(500);
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Predecir resultado" })).toBeEnabled();

  // Y la pareja nueva se predice entera: su respuesta (aquí, el servicio caído) sí se pinta.
  await page.getByRole("button", { name: "Predecir resultado" }).click();
  await expect.poll(() => pendientes.length, { message: "la pareja nueva no llegó a pedirse" }).toBe(2);
  await pendientes[1].fulfill({ status: 503, json: { error: "no disponible" } });
  await expect(page.getByText("Predicción no disponible por ahora.")).toBeVisible();
});

test("con predicción, pinta las probabilidades y la esquina favorita", async ({ page }) => {
  await page.route("**/api/predict", (route) => route.fulfill({ status: 200, json: PREDICCION }));

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();

  // s22 (tanda 4): until 29-nov there was one bar per corner (TWO nodes «Probabilidad
  // de victoria»). Now it is ONE red/blue bar, the system's SplitBar, as in
  // final/enfrentamiento.html §3 and the fight page, named with both figures.
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(1);
  await expect(
    page.getByRole("img", {
      name: `El modelo da a ${ROJO.nombre} un 65 % y a ${AZUL.nombre} un 35 %`,
    }),
  ).toBeVisible();
  // «Favorito del modelo» once, and with 0,65 vs 0,35 it names the red corner.
  await expect(page.getByText("Favorito del modelo")).toHaveCount(1);
  await expect(page.locator(".pr__fav")).toContainText(ROJO.nombre);
  await expect(page.getByText("Explicación de mentira para el test.")).toBeVisible();
  await expect(page.getByText("Predicción no disponible por ahora.")).toHaveCount(0);
});

test("con poca confianza lo avisa como estimación de referencia y no nombra favorito", async ({ page }) => {
  // 7.14 (funciones.md): a debutant or a thin history. The note is said, the
  // bar stays (not faded: see the axe test below) and there is no «Favorito del modelo».
  await page.route("**/api/predict", (route) =>
    route.fulfill({ status: 200, json: { ...PREDICCION, lowConfidence: true } }),
  );

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();

  await expect(page.getByText("Baja confianza · datos insuficientes")).toBeVisible();
  await expect(page.getByText("Estimación de referencia.")).toBeVisible();
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(1);
  await expect(page.getByText("Favorito del modelo")).toHaveCount(0);
});

test("con poca confianza las cifras de la barra siguen legibles (axe)", async ({ page }) => {
  // s22 (tanda 4, review). Until 29-nov `.pred--low .pred__bar` faded the WHOLE
  // bar to 0.55, figures included: in the light theme the white «65 %» and
  // «35 %» stood at 2.9:1 and 2.6:1 on pink and light blue (axe
  // color-contrast). The low confidence is said by the «Baja confianza» plate,
  // as on the fight page; the bar is never faded. d-9 (8-dic-2026): the light
  // theme is gone, so axe measures the only one, dark.
  await page.route("**/api/predict", (route) =>
    route.fulfill({ status: 200, json: { ...PREDICCION, lowConfidence: true } }),
  );

  await page.goto(PAREJA);
  await expect(page.locator("html")).toHaveClass(/(^|\s)dark(\s|$)/);
  await page.getByRole("button", { name: "Predecir resultado" }).click();
  await expect(page.getByText("Baja confianza · datos insuficientes")).toBeVisible();
  // Let the bar's grow animation (transform only) finish before measuring.
  await page.waitForTimeout(1_600);

  const { violations } = await new AxeBuilder({ page })
    .include("#prediccion")
    .withRules(["color-contrast"])
    .analyze();
  const nodos = violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")} · ${n.failureSummary ?? ""}`));
  expect(nodos, "texto de #prediccion por debajo del contraste mínimo").toEqual([]);
});

test("un factor sin valor (null) sale en «Lo que más pesó» sin frase y no tumba la predicción", async ({ page }) => {
  // El servicio manda `value: null` cuando el valor de un factor no es finito
  // (JSON no tiene NaN). La barra sale de la contribución, que sí llega, y el
  // hueco se escribe «N/D», igual que «Calidad del rival» en «Señales por
  // esquina». Nunca «null» ni «NaN».
  const conHueco = {
    ...PREDICCION,
    topFeatures: PREDICCION.topFeatures.map((factor) =>
      factor.name === "takedown_defense" ? { ...factor, value: null } : factor,
    ),
  };
  await page.route("**/api/predict", (route) => route.fulfill({ status: 200, json: conHueco }));

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();

  // [pc-pronostico] «Lo que más pesó» in plain words (no ShapBarsChart since
  // 8-dic-2026): the factor without a value keeps its label and who it
  // favours, with no sentence, and never «null» nor «NaN».
  const factores = page.locator(".fb-fac");
  await expect(factores.locator("li", { hasText: "Defensa de derribo" })).toContainText("A favor de Gamrot");
  await expect(factores.locator("li", { hasText: "Defensa de derribo" }).locator("p")).toHaveCount(0);
  await expect(factores).toContainText("Golpes significativos por pelea");
  await expect(factores).not.toContainText(/null|NaN/);
});

test("un 200 que trae un error se enseña como error, no como predicción", async ({ page }) => {
  // Caso fácil de pasar por alto: matchup-client.tsx:190-192 lanza si
  // `!response.ok` O si el cuerpo trae la clave `error`. Un 200 con {error} NO
  // debe pintar una barra de probabilidad vacía.
  await page.route("**/api/predict", (route) =>
    route.fulfill({ status: 200, json: { error: "El modelo se atragantó." } }),
  );

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();

  await expect(page.getByText("El modelo se atragantó.")).toBeVisible();
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(0);
});

test("cambiar de esquina borra la predicción de la pareja anterior", async ({ page }) => {
  // LA GUARDA QUE NADIE PROBABA. Sin ella, la web enseñaría la probabilidad de
  // OTRA pelea: el estado `prediction` no se limpia al elegir esquina
  // (matchup-client.tsx:77-87 solo tocan error y unavailable), y lo único que lo
  // impide es que los ids dejen de coincidir.
  await page.route("**/api/predict", (route) => route.fulfill({ status: 200, json: PREDICCION }));
  // La búsqueda va mockeada: este fichero no gasta cupo del limitador.
  await page.route("**/api/fighters/search*", (route) =>
    route.fulfill({
      json: [{ id: TERCERO.id, name: TERCERO.nombre, headshotUrl: null, nationality: "Australia" }],
    }),
  );

  await page.goto(PAREJA);
  await page.getByRole("button", { name: "Predecir resultado" }).click();
  await expect(page.getByText("Favorito del modelo")).toHaveCount(1);

  // Se cambia la esquina roja por otro luchador.
  await page.getByRole("combobox", { name: "Esquina roja" }).fill(TERCERO.nombre);
  await page
    .getByRole("listbox", { name: "Resultados de búsqueda para Esquina roja" })
    .getByRole("option", { name: new RegExp(TERCERO.nombre, "i") })
    .click();
  await page.waitForURL(new RegExp(`red=${TERCERO.id}`));

  // La predicción vieja tiene que haber DESAPARECIDO. No se oculta: se desmonta,
  // así que el aserto es de conteo y no `toBeHidden`.
  await expect(page.getByText("Favorito del modelo")).toHaveCount(0);
  await expect(page.getByText("Probabilidad de victoria")).toHaveCount(0);
});

test("el otro llamante de la predicción también avisa cuando el servicio cae", async ({ page }) => {
  // EL SEGUNDO LLAMANTE QUE EL DISEÑO NO CUBRÍA: market-model-comparison.tsx
  // también hace POST a /api/predict, desde la ficha de un combate, y tiene su
  // propia rama 503 sin probar.
  //
  // 🪤 NO se puede anclar a un id fijo: `showComparison` exige `isUpcoming` Y
  // cuotas, así que cualquier combate que se escriba aquí deja de pintar el
  // bloque en cuanto se celebra. El combate se lee en tiempo de ejecución de la
  // base (combateAnunciadoCuotas: próximo, con cuotas y sin congelada).
  //
  // [prox-1] (revisión del 8-dic) Hasta hoy recorría los 3 primeros combates de
  // /eventos buscando el botón. Con la previa de cada mañana (fight_previews)
  // ningún combate próximo lo enseña y el test se habría saltado en verde, sin
  // medir nada. Ahora la cookie `previa_fixture=0` (sinPrevia) hace que la
  // ficha ignore la previa real, y el botón TIENE que estar: si falta, falla.
  const id = await combateAnunciadoCuotas(true);
  test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas y sin pronóstico congelado");
  await sinPrevia(page);
  await page.route("**/api/predict", (route) =>
    route.fulfill({ status: 503, json: { error: "no disponible" } }),
  );

  await page.goto(`/fights/${id}`);
  // s22 (tanda 4): the page's red button «Predecir con el modelo», named by its
  // own text (WCAG 2.5.3).
  const boton = page.getByRole("button", { name: "Predecir con el modelo" });
  await expect(boton, `/fights/${id} no enseña «Predecir con el modelo»`).toBeVisible();

  await boton.click();
  // Aquí sí hay roles ARIA, a diferencia de /enfrentamiento.
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/no disponible|fuera de línea/i);
});
