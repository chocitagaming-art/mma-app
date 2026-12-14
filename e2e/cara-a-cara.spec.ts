import { expect, test, type Page } from "@playwright/test";

import { combateAnunciado, type CombateAnunciado } from "./combate-anunciado";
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
// Fixed ids (checked in the database on 28-nov), for what does not change:
//   14232 Sousa vs Miranda (finished, U-DEC; the three blocks)
//   19932 cancelled · 21245 Adesanya vs Magomedov (radar: both have data, before
//   and after it is fought) · 7090 vs 6914 for /enfrentamiento.
// What does change, an announced bout and the fighter page that shows it as his
// next one, is read from the database at run time (combate-anunciado.ts): until
// 29-nov it was 21245 and 7090 by id, which would rot on 5-dic.

type Caso = {
  url: string | ((a: CombateAnunciado) => string);
  variante: "fight" | "matchup" | "ficha";
  que: string;
};

const CASOS: Caso[] = [
  { url: "/fights/14232", variante: "fight", que: "pelea terminada" },
  { url: (a) => `/fights/${a.fightId}`, variante: "fight", que: "pelea por disputar" },
  { url: "/fights/19932", variante: "fight", que: "pelea cancelada" },
  { url: "/enfrentamiento?red=7090&blue=6914", variante: "matchup", que: "enfrentamiento" },
  { url: (a) => `/fighters/${a.redId}`, variante: "ficha", que: "ficha con próximo combate" },
];

async function urlDe(caso: Caso): Promise<string> {
  return typeof caso.url === "string" ? caso.url : caso.url(await combateAnunciado());
}

const ANCHOS = [390, 768, 1024, 1440] as const;
// The tape changes its columns at 1100 and 900 (and with its container since
// 29-nov): 1180 and 1280 are the widths where it was tightest.
const TAPE_WIDTHS = [390, 768, 1024, 1180, 1280, 1440] as const;

// Cutting third parties keeps the run off ufc.com and espncdn; the photos
// fall back to their headshot or silhouette, which is enough for structure.
async function abrir(page: Page, url: string): Promise<void> {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.route("**/api/predict", (route) => route.abort());
  await page.goto(url);
  // In production the page streams in behind its loading.tsx, and since r-15
  // (1-dic-2026) the fight's skeleton is a .cara too: for a moment there were
  // two section.cara. Wait for the real page.
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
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
  const titulo = typeof caso.url === "string" ? caso.url : "el primer combate anunciado";
  test(`${caso.que} (${titulo}): un solo cara a cara, con su tira y sus dos esquinas`, async ({ page }) => {
    const url = await urlDe(caso);
    await abrir(page, url);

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
      await expectNoHorizontalOverflow(page, `${url} a ${width}`);
    }

    // Every value of the tape fits its cell. The document can be free of any
    // horizontal overflow and the tape still unreadable: on 29-nov, from 1101
    // to 1440 the cells of /enfrentamiento were narrower than their values
    // (overflow:hidden + nowrap), «193 cm188 cm» and «Cambiante» on top of
    // «Ortodoxa». What is measured is the painted text (a Range), not the box.
    for (const width of TAPE_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const malas = await page.locator(".cara .ctape .ctape__c").evaluateAll((celdas) => {
        const ink = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const out: string[] = [];
        for (const celda of celdas) {
          const k = (celda.querySelector(".k")?.textContent ?? "?").trim();
          const caja = celda.getBoundingClientRect();
          const [l, r] = [celda.querySelector(".v.l"), celda.querySelector(".v.r")];
          if (!l || !r) {
            out.push(`${k}: faltan sus dos valores`);
            continue;
          }
          for (const v of [l, r]) {
            const t = ink(v);
            if ((v as HTMLElement).scrollWidth > (v as HTMLElement).clientWidth + 1) {
              out.push(`${k}: «${v.textContent}» no cabe en su caja`);
            }
            if (t.left < caja.left - 1 || t.right > caja.right + 1) {
              out.push(`${k}: «${v.textContent}» se sale de la celda`);
            }
          }
          const [a, b] = [ink(l), ink(r)];
          const pisan = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          if (pisan) out.push(`${k}: «${l.textContent}» y «${r.textContent}» se pisan`);
        }
        return out;
      });
      expect(malas, `${url} a ${width}: valores de la tira recortados o pisados`).toEqual([]);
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

  // «Última pelea»: each side with its result (no colour since portada-5) or «—».
  const ultima = cara.locator(".ctape__c", { hasText: "Última pelea" }).locator(".v");
  await expect(ultima).toHaveCount(2);
  for (const v of await ultima.all()) {
    const texto = (await v.textContent())?.trim();
    if (texto !== "—") await expect(v).toHaveAttribute("data-tone", /^(win|loss|draw|nc)$/);
  }

  await expect(page.locator("#estadisticas .mir__r")).toHaveCount(6);
  // Sousa (2 fights with stats) and Miranda (1): neither reaches the 3 the
  // radar needs, so the section stays and says it ONCE (skillRadarNotice).
  await expect(page.locator("#radar .rdr__r")).toHaveCount(0);
  await expect(page.locator("#radar [data-radar-notice]")).toHaveText(
    "Ninguno de los dos tiene datos suficientes (menos de 3 peleas UFC con estadísticas registradas).",
  );
});

test("pelea por disputar: previa en el panel, sin ganador ni perdedor", async ({ page }) => {
  await abrir(page, `/fights/${(await combateAnunciado()).fightId}`);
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
  await expect(radar.locator(".rdr__r")).toHaveCount(5);
  await expect(radar.locator("svg").first()).toBeVisible();
  await expect(radar.locator("[data-radar-notice]")).toHaveCount(0);
});

test("enfrentamiento: la comparativa por pelea va en filas en espejo", async ({ page }) => {
  await abrir(page, "/enfrentamiento?red=7090&blue=6914");
  await expect(page.locator("#comparativa .mir__r")).toHaveCount(7);
  // One h1 (29-nov): before, the page had none (SectionHeading drew an h2).
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText(/Arma tu enfrentamiento/);
  await expect(page.locator("#comparativa")).toContainText("Golpes sig.");
});

// The mirrored tables under the face-off. On 29-nov, at 390 px, the middle
// label of /fights/14232 («Golpes significativos», «Knockdowns») and of
// /enfrentamiento («Knockdowns») ran out of its 6.2rem column onto the blue
// figure: «SIGNIFICATIVOS» reached the «46». Same measure as the tape: the
// painted text (a Range) against its own box, and against the two figures.
for (const url of ["/fights/14232", "/enfrentamiento?red=7090&blue=6914", "/enfrentamiento?red=1807&blue=6543"]) {
  test(`tablas en espejo (${url}): la etiqueta y las cifras caben en su columna a 390 y 768`, async ({ page }) => {
    await abrir(page, url);
    await expect(page.locator(".mir__r").first()).toBeAttached();
    for (const width of [390, 768] as const) {
      await page.setViewportSize({ width, height: 900 });
      // pc-orden (8-dic-2026): on the phone the full figures are folded; open them to measure.
      for (const toggle of await page.locator('[data-fold-toggle][aria-expanded="false"]').all()) {
        if (await toggle.isVisible()) await toggle.click();
      }
      const malas = await page.locator(".mir__r").evaluateAll((filas) => {
        const ink = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const out: string[] = [];
        for (const fila of filas) {
          const k = fila.querySelector(".mir__k");
          const l = fila.querySelector(".mir__v.l");
          const r = fila.querySelector(".mir__v.r");
          if (!k || !l || !r) continue;
          const nombre = (k.textContent ?? "?").trim();
          for (const el of [k, l, r]) {
            const caja = el.getBoundingClientRect();
            const t = ink(el);
            if ((el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1) {
              out.push(`${nombre}: «${el.textContent}» no cabe en su caja`);
            }
            if (t.left < caja.left - 1 || t.right > caja.right + 1) {
              out.push(`${nombre}: «${el.textContent}» se sale de su columna`);
            }
          }
          const [tk, tl, tr] = [ink(k), ink(l), ink(r)];
          if (tl.right > tk.left + 1 || tk.right > tr.left + 1) {
            out.push(`${nombre}: la etiqueta se monta sobre una cifra`);
          }
        }
        return out;
      });
      expect(malas, `${url} a ${width}: tabla en espejo recortada o pisada`).toEqual([]);
    }
  });
}

test("ficha: el próximo combate es el cara a cara, con «Predecir esta pelea» y «Ver la velada»", async ({ page }) => {
  const a = await combateAnunciado();
  await abrir(page, `/fighters/${a.redId}`);
  const cara = page.locator("section.cara#proximo");
  await expect(cara).toHaveCount(1);
  await expect(cara.locator('[data-face-off-corner="red"] .l3__name')).toContainText(a.redName, { ignoreCase: true });
  await expect(cara.getByRole("link", { name: /Predecir esta pelea/ })).toHaveAttribute(
    "href",
    `/enfrentamiento?red=${a.redId}&blue=${a.blueId}`,
  );
  await expect(cara.getByRole("link", { name: /Ver la velada/ })).toHaveAttribute("href", /^\/eventos\/\d+$/);
});

// Review of 29-nov. On the fighter page the face-off sits ~1.900 px below the
// top at 390, and its two photos loaded eagerly (loading="auto", complete at
// once): two ufc.com PNGs competing with the hero's LCP. There they are lazy;
// on /fights and /enfrentamiento the face-off IS the first screen and they are not.
test("ficha: las fotos del cara a cara cargan en diferido; en la pelea, no", async ({ page }) => {
  const a = await combateAnunciado();
  await abrir(page, `/fighters/${a.redId}`);
  const fotos = page.locator('[data-face-off="ficha"] img[data-testid="face-off-photo"]');
  await expect(fotos.first()).toBeAttached();
  for (const foto of await fotos.all()) await expect(foto).toHaveAttribute("loading", "lazy");

  await abrir(page, `/fights/${a.fightId}`);
  const arriba = page.locator('[data-face-off="fight"] img[data-testid="face-off-photo"]');
  await expect(arriba.first()).toBeAttached();
  for (const foto of await arriba.all()) await expect(foto).not.toHaveAttribute("loading", "lazy");
});

// WCAG 1.4.1: «Ver la previa» (/enfrentamiento) and the event's name (fighter
// page) were told apart from the text around them only by colour (~1,5:1),
// because a global reset took the underline off. Now they are underlined.
for (const caso of [
  // The announced pair: its «Combate programado» line carries «Ver la previa».
  {
    url: async () => {
      const a = await combateAnunciado();
      return `/enfrentamiento?red=${a.redId}&blue=${a.blueId}`;
    },
    que: "enfrentamiento",
  },
  { url: async () => `/fighters/${(await combateAnunciado()).redId}`, que: "ficha" },
]) {
  test(`${caso.que}: los enlaces del panel central van subrayados`, async ({ page }) => {
    await abrir(page, await caso.url());
    const enlaces = page.locator(".cara .fin__p a");
    await expect(enlaces.first(), "el panel no tiene ningún enlace que medir").toBeAttached();
    const sinSubrayar = await enlaces.evaluateAll((todos) =>
      todos
        .filter((a) => !getComputedStyle(a).textDecorationLine.includes("underline"))
        .map((a) => (a.textContent ?? "").trim()),
    );
    expect(sinSubrayar, "enlaces del panel sin subrayar").toEqual([]);
  });
}

