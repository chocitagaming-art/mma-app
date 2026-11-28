import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// s22, tanda 4 · «cara-a-cara-unico»: ONE face-off for the fighter page (next
// bout), the fight page and /enfrentamiento, with ONE tale of the tape.
//
// Before 28-nov there were three: tale-of-the-tape.tsx (fight), corner-cards +
// matchup/tale-of-tape.tsx (enfrentamiento) and a card list without the rival's
// photo on the fighter page. This spec checks the shared piece by its classes
// (DESIGN.md: `.cara`, `.l3`, `.ctape`, `.mir`) and the functions that had to
// survive the merge (funciones.md 6.11, 6.14, 6.15, 6.18, 7.6, 3.38):
//   · «Última pelea» stays in the fight's tape, each side with its result tone;
//   · the result (method, round and time) sits in the centre panel, the winner
//     wears the ink seal «Gana …» (never red) and the loser is dimmed;
//   · the radar notice for a side without data (skillRadarNotice) still shows.
// Fixed ids (checked in the database on 28-nov):
//   14232 Sousa vs Miranda (finished, U-DEC; the three blocks)
//   21245 Adesanya vs Magomedov (UFC Fight Night, 5-dic: upcoming)
//   19932 cancelled · 7090 Israel Adesanya (that bout is his next one)

type Caso = {
  url: string;
  variante: "fight" | "matchup" | "ficha";
  que: string;
};

const CASOS: Caso[] = [
  { url: "/fights/14232", variante: "fight", que: "pelea terminada" },
  { url: "/fights/21245", variante: "fight", que: "pelea por disputar" },
  { url: "/fights/19932", variante: "fight", que: "pelea cancelada" },
  { url: "/enfrentamiento?red=7090&blue=6914", variante: "matchup", que: "enfrentamiento" },
  { url: "/fighters/7090", variante: "ficha", que: "ficha con próximo combate" },
];

const ANCHOS = [390, 768, 1024, 1440] as const;

// Cutting third parties keeps the run off ufc.com and espncdn; the photos
// fall back to their headshot or silhouette, which is enough for structure.
async function abrir(page: Page, url: string): Promise<void> {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.route("**/api/predict", (route) => route.abort());
  await page.goto(url);
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
}

function tapeLabels(page: Page) {
  return page.locator(".cara .ctape .ctape__c .k").allTextContents();
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith("escritorio"),
    "cada test recorre sus anchos: basta el proyecto de escritorio, en claro y en oscuro",
  );
});

for (const caso of CASOS) {
  test(`${caso.que} (${caso.url}): un solo cara a cara, con su tira y sus dos esquinas`, async ({ page }) => {
    await abrir(page, caso.url);

    const cara = page.locator("section.cara");
    await expect(cara, "un solo cara a cara en la página").toHaveCount(1);
    await expect(cara).toHaveAttribute("data-face-off", caso.variante);
    await expect(page.locator(".ctape"), "una sola tira «tale of the tape»").toHaveCount(1);
    for (const esquina of ["red", "blue"] as const) {
      await expect(cara.locator(`[data-face-off-corner="${esquina}"]`)).toHaveCount(1);
      await expect(cara.locator(`[data-face-off-corner="${esquina}"] .l3__name`)).toHaveCount(1);
    }
    const labels = await tapeLabels(page);
    for (const fila of ["Récord", "Altura", "Alcance", "Guardia"]) {
      expect(labels, `la tira no trae «${fila}»`).toContain(fila);
    }
    if (caso.variante === "fight") {
      expect(labels, "la fila «Última pelea» se perdió (función 6.14)").toContain("Última pelea");
    }

    for (const width of ANCHOS) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalOverflow(page, `${caso.url} a ${width}`);
    }

    // Tappable: every link and button in the face-off ≥ 32 px tall at 768.
    await page.setViewportSize({ width: 768, height: 1024 });
    const bajos = await cara.locator("a, button").evaluateAll((nodos) =>
      nodos
        .filter((n) => (n as HTMLElement).offsetParent !== null)
        .map((n) => ({ t: (n.textContent ?? "").trim().slice(0, 40), h: n.getBoundingClientRect().height }))
        .filter((n) => n.h < 32),
    );
    expect(bajos, "enlaces del cara a cara de menos de 32 px a 768").toEqual([]);
  });
}

test("pelea terminada: el resultado va en el panel, «Gana …» en tinta y el perdedor apagado", async ({ page }) => {
  await abrir(page, "/fights/14232");
  const cara = page.locator("section.cara");
  const panel = cara.locator(".cara__mid .fin");
  await expect(panel).toHaveCount(1);
  await expect(panel).toContainText("Decisión unánime");
  await expect(panel).toContainText(/Asalto \d/);
  await expect(cara.locator(".plate--win")).toHaveCount(1);
  await expect(cara.locator(".plate--win")).toContainText(/^Gana /);
  await expect(cara.locator(".cara__ph--lose")).toHaveCount(1);
  // The one h1 of the page lives in the face-off head.
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(cara.locator("h1")).toHaveCount(1);

  // «Última pelea»: each side with a result tone (green, red, ochre) or «—».
  const ultima = cara.locator(".ctape__c", { hasText: "Última pelea" }).locator(".v");
  await expect(ultima).toHaveCount(2);
  for (const v of await ultima.all()) {
    const texto = (await v.textContent())?.trim();
    if (texto !== "—") await expect(v).toHaveAttribute("data-tone", /^(win|loss|draw|nc)$/);
  }

  await expect(page.locator("#estadisticas .mir__r")).toHaveCount(6);
  // Sousa (2 fights with stats) and Miranda (1): neither reaches the 3 the
  // radar needs, so the section stays and says it ONCE (skillRadarNotice).
  await expect(page.locator("#radar .mir__r")).toHaveCount(0);
  await expect(page.locator("#radar [data-radar-notice]")).toHaveText(
    "Ninguno de los dos tiene datos suficientes (menos de 3 peleas UFC con estadísticas registradas).",
  );
});

test("pelea por disputar: previa en el panel, sin ganador ni perdedor", async ({ page }) => {
  await abrir(page, "/fights/21245");
  const cara = page.locator("section.cara");
  await expect(cara.locator(".cara__mid .plate--tally"), "sin placa «Final»").toHaveCount(0);
  await expect(cara.locator(".cara__mid .fin__dl")).toHaveCount(0);
  await expect(cara.locator(".cara__mid")).toContainText("Previa");
  await expect(cara.locator(".plate--win")).toHaveCount(0);
  await expect(cara.locator(".cara__ph--lose")).toHaveCount(0);
  await expect(page.locator("#estadisticas")).toHaveCount(0);
});

test("pelea cancelada: lo dice el panel y no hay resultado", async ({ page }) => {
  await abrir(page, "/fights/19932");
  const cara = page.locator("section.cara");
  await expect(cara.locator(".cara__mid")).toContainText("Cancelado");
  await expect(cara.locator(".plate--win")).toHaveCount(0);
});

test("radar: con datos de los dos, el gráfico y sus cinco ejes en espejo, sin aviso", async ({ page }) => {
  // Adesanya (19 fights with stats) and Magomedov (7): both have a radar.
  await abrir(page, "/fights/21245");
  const radar = page.locator("#radar");
  await expect(radar.locator(".mir__r")).toHaveCount(5);
  await expect(radar.locator("svg").first()).toBeVisible();
  await expect(radar.locator("[data-radar-notice]")).toHaveCount(0);
});

test("enfrentamiento: la comparativa por pelea va en filas en espejo", async ({ page }) => {
  await abrir(page, "/enfrentamiento?red=7090&blue=6914");
  await expect(page.locator("#comparativa .mir__r")).toHaveCount(7);
  await expect(page.locator("#comparativa")).toContainText("Golpes sig.");
});

test("ficha: el próximo combate es el cara a cara, con «Predecir esta pelea» y «Ver la velada»", async ({ page }) => {
  await abrir(page, "/fighters/7090");
  const cara = page.locator("section.cara#proximo");
  await expect(cara).toHaveCount(1);
  await expect(cara.locator('[data-face-off-corner="red"] .l3__name')).toContainText(/Adesanya/i);
  await expect(cara.getByRole("link", { name: /Predecir esta pelea/ })).toHaveAttribute(
    "href",
    "/enfrentamiento?red=7090&blue=6914",
  );
  await expect(cara.getByRole("link", { name: /Ver la velada/ })).toHaveAttribute("href", /^\/eventos\/\d+$/);
});
