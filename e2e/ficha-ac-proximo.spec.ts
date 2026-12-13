import { expect, test, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (T2, Op-AC-foco-y-esquinas §2): the next bout on the fighter
// page is a duel, so it takes the colours of its corners.
//   · «Favorito de las casas» is the section's banda foco (CasasFoco): HIS
//     percentage big, in his corner's colour; the rival's small in the other;
//     the plate with a red rule on the left and a blue one on the right; the bar
//     red filled against blue hatched (.hb).
//   · D3: the corners are the real ones. On the blue corner's page his figure
//     is blue and on the right, and the plate still says «Esquina azul».
//   · Without odds: the band says so, with no figure and no bar.
//   · The tape: red values on the left, blue on the right, and a small bar
//     under each measure — only on the fighter page (/fights keeps its tape).
// The bouts are read from the REAL base at run time (read only), like
// combate-anunciado.ts: UFC 335 (Oliveira vs Lopes) is fought on 12-dic and
// a fixed id would rot the day after.

const RED_TEXT = "rgb(255, 79, 86)"; // --tally-hot
const RED_FILL = "rgb(210, 10, 10)"; // --tally-fill
const BLUE = "rgb(90, 166, 245)"; // --blue-hot
const INK = "rgb(245, 243, 239)"; // --air-ink
const INK_2 = "rgb(194, 190, 183)"; // --air-ink-2
const INK_3 = "rgb(154, 150, 160)"; // --air-ink-3
const MEASURES = ["Altura", "Peso", "Alcance", "Pierna", "Edad"];

type Bout = { fightId: number; redId: number; blueId: number; redName: string; blueName: string; pctRed: number };

let memo: Promise<{ withOdds: Bout | null; noOddsFighter: number | null }> | null = null;

function bouts() {
  memo ??= read();
  return memo;
}

async function read(): Promise<{ withOdds: Bout | null; noOddsFighter: number | null }> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: los combates anunciados se leen de la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  const upcoming = `
    SELECT fi.id, fi.fighter_red_id AS red, fi.fighter_blue_id AS blue, fr.name AS red_name, fb.name AS blue_name,
           fi.odds_red::float AS odds_red, fi.odds_blue::float AS odds_blue, e.event_date,
           row_number() OVER (PARTITION BY fi.fighter_red_id ORDER BY e.event_date, fi.id) AS rn
      FROM fights fi
      JOIN events e ON e.id = fi.event_id
      JOIN fighters fr ON fr.id = fi.fighter_red_id
      JOIN fighters fb ON fb.id = fi.fighter_blue_id
     WHERE e.event_date >= current_date
       AND fi.method IS NULL
       AND fi.status IS DISTINCT FROM 'cancelled'`;
  try {
    const odds = await pool.query<{
      id: number;
      red: number;
      blue: number;
      red_name: string;
      blue_name: string;
      odds_red: number;
      odds_blue: number;
    }>(`${upcoming} AND fi.odds_red > 1 AND fi.odds_blue > 1 ORDER BY e.event_date, fi.id LIMIT 1`);
    const none = await pool.query<{ red: number }>(
      `SELECT red FROM (${upcoming}) up WHERE rn = 1 AND (odds_red IS NULL OR odds_blue IS NULL)
        ORDER BY event_date, id LIMIT 1`,
    );
    const o = odds.rows[0];
    // marketFavorite + splitPercents: the share without the margin, red rounded.
    const withOdds = o
      ? {
          fightId: o.id,
          redId: o.red,
          blueId: o.blue,
          redName: o.red_name,
          blueName: o.blue_name,
          pctRed: Math.round((1 / o.odds_red / (1 / o.odds_red + 1 / o.odds_blue)) * 100),
        }
      : null;
    return { withOdds, noOddsFighter: none.rows[0]?.red ?? null };
  } finally {
    await pool.end();
  }
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "colores y estructura: un proyecto de escritorio y uno móvil bastan",
  );
});

const css = (locator: Locator, prop: string) =>
  locator.evaluate((node, p) => getComputedStyle(node).getPropertyValue(p), prop);

async function openFaceOff(page: Page, url: string): Promise<Locator> {
  await page.route("**/api/predict", (route) => route.abort());
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
  const cara = page.locator('[data-face-off="ficha"]');
  await expect(cara, `${url}: la ficha pinta su próximo combate`).toHaveCount(1);
  // the face-off is far down (content-visibility): bring it on screen before measuring
  await cara.scrollIntoViewIfNeeded();
  return cara;
}

async function requireOdds(): Promise<Bout> {
  const { withOdds } = await bouts();
  test.skip(!withOdds, "hoy no hay ningún combate anunciado con cuotas en la base");
  return withOdds!;
}

test("esquina roja: su % grande y rojo, el del rival pequeño y azul, barra roja llena frente a azul rayada", async ({
  page,
}) => {
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.redId}`);
  await expect(cara.locator('[data-face-off-corner="red"] .l3__name')).toContainText(b.redName, { ignoreCase: true });

  const casas = cara.locator(".cfoco");
  await expect(casas).toHaveCount(1);
  await expect(casas).toHaveAttribute("data-own", "red");
  // the big figure is his, so only a favourite's is called one
  await expect(casas.locator(".cfoco__h")).toContainText(b.pctRed > 50 ? "Favorito de las casas" : "Según las casas");
  // ONE banda foco in the section, one protagonist figure
  await expect(cara.locator(".foco-cifra")).toHaveCount(1);
  const figure = casas.locator(".titular > b");
  await expect(figure).toHaveCount(1);
  await expect(figure).toHaveText(`${b.pctRed} %`);
  expect(await css(figure, "color")).toBe(RED_TEXT);
  const rival = casas.locator(".cfoco__rv b");
  await expect(rival).toHaveText(`${100 - b.pctRed} %`);
  expect(await css(rival, "color")).toBe(BLUE);
  // the figure is the big one
  const [big, small] = [await figure.boundingBox(), await rival.boundingBox()];
  expect(big!.height).toBeGreaterThan(small!.height * 1.5);

  // the duel plate: red rule left, blue rule right
  expect(await css(casas, "border-left-color")).toBe(RED_TEXT);
  expect(await css(casas, "border-right-color")).toBe(BLUE);

  // the bar: red filled, blue hatched, in proportion; drawing only (the two
  // figures are text: a screen reader hears them once)
  const bar = casas.locator(".cfoco__bar");
  await expect(bar).toHaveAttribute("aria-hidden", "true");
  await expect(bar).not.toHaveAttribute("role", "img");
  expect(await css(casas.locator(".cfoco__r"), "background-color")).toBe(RED_FILL);
  expect(await css(casas.locator(".cfoco__b"), "background-image")).toContain("repeating-linear-gradient");
  const [r, bl] = [await casas.locator(".cfoco__r").boundingBox(), await casas.locator(".cfoco__b").boundingBox()];
  expect(Math.abs(r!.width / (r!.width + bl!.width) - b.pctRed / 100)).toBeLessThan(0.03);
  // the shared bar of the other pages is not here
  await expect(cara.locator(".pred__bar")).toHaveCount(0);

  await expectNoHorizontalOverflow(page, `/fighters/${b.redId}`);
});

test("D3 · esquina azul: su % grande y azul, a la derecha, y la placa sigue diciendo «Esquina azul»", async ({ page }) => {
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.blueId}`);
  await expect(cara.locator('[data-face-off-corner="blue"] .l3__name')).toContainText(b.blueName, { ignoreCase: true });
  await expect(cara.locator('[data-face-off-corner="blue"] .plate--blue')).toContainText("Esquina azul");

  const casas = cara.locator(".cfoco");
  await expect(casas).toHaveAttribute("data-own", "blue");
  const figure = casas.locator(".titular > b");
  await expect(figure).toHaveText(`${100 - b.pctRed} %`);
  await expect(figure).toHaveClass(/t-blue/);
  expect(await css(figure, "color")).toBe(BLUE);
  const rival = casas.locator(".cfoco__rv b");
  await expect(rival).toHaveText(`${b.pctRed} %`);
  expect(await css(rival, "color")).toBe(RED_TEXT);
  // red stays on the left: his (blue) figure is to the right of the rival's
  expect((await figure.boundingBox())!.x).toBeGreaterThan((await rival.boundingBox())!.x);
  expect(await css(casas, "border-left-color")).toBe(RED_TEXT);
});

test("la cuenta atrás de la ficha es una línea gris pequeña: la cifra de las casas es la única protagonista", async ({
  page,
}) => {
  // Op-AC §2: «Faltan 03 días : 01 h : 11 min : 51 s», 18 px in --air-ink-2.
  // The shared clock (37 px white digits) outgrew the rival's figure.
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.redId}`);
  const digits = cara.locator(".clock__u .num");
  test.skip((await digits.count()) === 0, "este combate aún no tiene hora: sin cuenta atrás");
  const figure = cara.locator(".cfoco .titular > b");
  const big = parseFloat(await css(figure, "font-size"));
  const rival = parseFloat(await css(cara.locator(".cfoco__rv b"), "font-size"));
  for (const d of await digits.all()) {
    const size = parseFloat(await css(d, "font-size"));
    expect(size, "los dígitos, a tamaño de texto").toBeLessThanOrEqual(20);
    expect(size).toBeLessThan(rival);
    expect(await css(d, "color")).toBe(INK_2);
  }
  expect(big).toBeGreaterThan(rival);
  // one line: every unit on the same row
  const tops = await digits.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size, "la cuenta atrás en una sola línea").toBe(1);
});

test("a 1280 la cifra de las casas mide lo de la maqueta (7vw) y la del rival 3,4vw: el panel central es ancho", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el tamaño de escritorio");
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.redId}`);
  const width = page.viewportSize()!.width;
  const big = parseFloat(await css(cara.locator(".cfoco .titular > b"), "font-size"));
  const rival = parseFloat(await css(cara.locator(".cfoco__rv b"), "font-size"));
  expect(Math.abs(big - Math.min(104, Math.max(60, width * 0.07))), `la cifra mide ${big}px`).toBeLessThan(2);
  expect(Math.abs(rival - Math.min(48, Math.max(32, width * 0.034))), `la del rival mide ${rival}px`).toBeLessThan(2);
  // and it fits: no figure leaves the plate
  const [plate, fig, rv] = await Promise.all([
    cara.locator(".cfoco").boundingBox(),
    cara.locator(".cfoco .titular > b").boundingBox(),
    cara.locator(".cfoco__rv b").boundingBox(),
  ]);
  expect(fig!.x).toBeGreaterThanOrEqual(plate!.x);
  expect(rv!.x + rv!.width).toBeLessThanOrEqual(plate!.x + plate!.width);
  await expectNoHorizontalOverflow(page, `/fighters/${b.redId}`);
});

test("los nombres llevan el filete de su esquina, sin placa clara; «Próxima velada» es un sello pequeño; /fights no cambia", async ({
  page,
}) => {
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.redId}`);
  const redName = cara.locator('[data-face-off-corner="red"] .l3__name');
  const blueName = cara.locator('[data-face-off-corner="blue"] .l3__name');
  expect(await css(redName, "border-left-width")).toBe("6px");
  expect(await css(redName, "border-left-color")).toBe(RED_FILL);
  expect(await css(blueName, "border-right-width")).toBe("6px");
  expect(await css(blueName, "border-right-color")).toBe(BLUE);
  for (const name of [redName, blueName]) {
    expect(await css(name, "background-color"), "sin la placa clara de antes").not.toBe(INK);
    expect(await css(name, "color")).toBe(INK);
  }
  const seal = cara.locator(".panel .rotulo--major .rotulo__t");
  await expect(seal).toHaveText("Próxima velada");
  expect(parseFloat(await css(seal, "font-size"))).toBeLessThanOrEqual(14);
  expect(await css(seal, "border-top-color")).toBe(INK_3);
  expect(await css(seal, "background-color")).not.toBe(INK);

  // the fight page keeps its plates
  await page.goto(`/fights/${b.fightId}`);
  const fightName = page.locator('[data-face-off="fight"] [data-face-off-corner="red"] .l3__name');
  await expect(fightName).toHaveCount(1);
  expect(await css(fightName, "background-color")).toBe(INK);
});

test("sin cuotas: la banda lo dice, sin cifra y sin barra", async ({ page }) => {
  const { noOddsFighter } = await bouts();
  test.skip(noOddsFighter == null, "hoy no hay ningún luchador cuyo próximo combate esté sin cuotas");
  const cara = await openFaceOff(page, `/fighters/${noOddsFighter}`);
  const casas = cara.locator(".cfoco");
  await expect(casas).toHaveCount(1);
  await expect(casas).toContainText("Las casas aún no dan cuotas");
  await expect(casas.locator("b")).toHaveCount(0);
  await expect(casas.locator(".cfoco__bar")).toHaveCount(0);
  await expect(cara).not.toContainText("Favorito de las casas");
  // its words centred whatever the corner, and air before what follows
  const m = await casas.evaluate((plate) => {
    const range = document.createRange();
    range.selectNodeContents(plate.querySelector(".foco-cifra__txt")!);
    const words = range.getBoundingClientRect();
    const box = plate.getBoundingClientRect();
    return {
      off: (words.left + words.right) / 2 - (box.left + box.right) / 2,
      air: plate.nextElementSibling!.getBoundingClientRect().top - box.bottom,
    };
  });
  expect(Math.abs(m.off), "el texto no va centrado en la placa").toBeLessThanOrEqual(2);
  expect(m.air, "la placa toca la línea siguiente").toBeGreaterThanOrEqual(8);
});

test("el VS va a medio camino entre las dos cifras, sin el guante encima; la nota y los botones, centrados", async ({
  page,
}) => {
  const b = await requireOdds();
  for (const id of [b.redId, b.blueId]) {
    const cara = await openFaceOff(page, `/fighters/${id}`);
    const m = await cara.evaluate((root) => {
      const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
      const centre = (r: DOMRect) => (r.left + r.right) / 2;
      const text = (selector: string) => {
        const range = document.createRange();
        range.selectNodeContents(root.querySelector(selector)!);
        return centre(range.getBoundingClientRect());
      };
      const [left, right] = [box(".cfoco .titular > b"), box(".cfoco__rv b")].sort((x, y) => x.left - y.left);
      const vs = box(".cfoco__vs");
      const buttons = [...root.querySelectorAll(".cara__acts .btn")].map((el) => el.getBoundingClientRect());
      return {
        before: vs.left - left.right,
        after: right.left - vs.right,
        panel: centre(box(".panel")),
        note: text(".cfoco__nota"),
        model: text(".cara__acts p"),
        buttons: (Math.min(...buttons.map((r) => r.left)) + Math.max(...buttons.map((r) => r.right))) / 2,
        low: Math.min(...buttons.map((r) => r.height)),
      };
    });
    expect(Math.abs(m.before - m.after), `/fighters/${id}: el VS, pegado a una de las cifras`).toBeLessThanOrEqual(30);
    for (const at of [m.note, m.model, m.buttons]) expect(Math.abs(at - m.panel), `/fighters/${id}`).toBeLessThanOrEqual(3);
    expect(m.low).toBeGreaterThanOrEqual(44);
    await expect(cara.locator(".cara__mid > .vs")).toBeHidden();
  }
  await page.goto(`/fights/${b.fightId}`);
  await expect(page.locator('[data-face-off="fight"] .cara__mid > .vs'), "/fights conserva su guante").toBeVisible();
});

test("el puesto sale en las placas de esquina también en el móvil, sin chocar de 320 a 390", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "el móvil");
  const b = await requireOdds();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const cara = await openFaceOff(page, `/fighters/${b.redId}`);
    // the longest rank on both plates, whoever fights this week
    const gap = await cara.evaluate((root) => {
      const plates = [...root.querySelectorAll(".l3 > .plate:first-child")];
      for (const plate of plates) {
        plate.querySelector(".l3__rk")?.remove();
        plate.insertAdjacentHTML("beforeend", '<span class="l3__rk"> · #15</span>');
      }
      const [red, blue] = plates.map((plate) => plate.getBoundingClientRect());
      return { gap: blue.left - red.right, shown: root.querySelector(".l3__rk")!.getBoundingClientRect().width };
    });
    expect(gap.shown, `a ${width}: el puesto no se ve`).toBeGreaterThan(0);
    expect(gap.gap, `a ${width}: las dos placas chocan`).toBeGreaterThanOrEqual(4);
    await expectNoHorizontalOverflow(page, `a ${width}`);
  }
});

test("la cinta: valores rojos a la izquierda y azules a la derecha, y una barrita bajo cada medida; /fights, sin barritas", async ({
  page,
}) => {
  const b = await requireOdds();
  const cara = await openFaceOff(page, `/fighters/${b.redId}`);
  const cells = cara.locator(".ctape .ctape__c");
  const bars = cara.locator(".ctape .cr");
  const n = await bars.count();
  expect(n, "al menos altura y alcance llevan su barrita").toBeGreaterThanOrEqual(2);
  // each bar sits under a measure, never under récord, última pelea or guardia
  const labels = await cara.locator(".ctape .ctape__c:has(.cr) .k").allTextContents();
  expect(labels).toHaveLength(n);
  for (const l of labels) expect(MEASURES).toContain(l.trim());
  // the bars: red filled against blue hatched
  expect(await css(bars.first().locator(".cr__l i"), "background-color")).toBe(RED_FILL);
  expect(await css(bars.first().locator(".cr__r i"), "background-image")).toContain("repeating-linear-gradient");
  // the values take their corner's colour, every row
  for (const cell of await cells.all()) {
    expect(await css(cell.locator(".v.l"), "color")).toBe(RED_TEXT);
    expect(await css(cell.locator(".v.r"), "color")).toBe(BLUE);
  }

  // the fight page draws the same face-off without them
  await page.goto(`/fights/${b.fightId}`);
  await expect(page.locator('[data-face-off="fight"] .ctape')).toHaveCount(1);
  await expect(page.locator(".ctape .cr")).toHaveCount(0);
});
