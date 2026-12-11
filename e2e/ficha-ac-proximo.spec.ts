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
  await expect(casas).toContainText("Favorito de las casas");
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

  // the bar: red filled, blue hatched, in proportion; and it says it in words
  const bar = casas.locator(".cfoco__bar");
  await expect(bar).toHaveAttribute(
    "aria-label",
    `Las casas de apuestas dan a ${b.redName} un ${b.pctRed} % y a ${b.blueName} un ${100 - b.pctRed} %`,
  );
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
