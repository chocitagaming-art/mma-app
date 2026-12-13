import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// [t6-4] «Directo: las 4 mejoras» (maqueta-t6-4-directo-4-mejoras.html) on the
// canned 1100 (EN_VIVO_FIXTURE=1 + the `en_vivo_fixture` cookie, as
// directo-estados.spec.ts). The focus is 18724, Topuria (red) vs. Luna (blue):
// Luna lands more in every round, wins by split decision, the bookmakers had
// Topuria (71 %) and the canned model, Luna (57 %).
//   1 · «Por qué el modelo va con X», up to three lines, all in his favour (also «entre», on the next fight).
//   2 · «Casas y modelo»: two needles, «≠ No coinciden», «✓ Acertó / ✗ Falló».
//   3 · the pills R1-R3 painted by who landed more in each CLOSED round, and the line
//       «Asaltos con más golpes: …» (on phones, in the film's strip under the player).
//   4 · the result's headline with «tras dominar los tres asaltos: X a Y en golpes».
// Every test FAILS, it does not skip, when the page is not canned.

const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);
type State = "combate" | "descanso" | "sellando" | "resultado" | "entre" | "terminado";

// Review 8-dic (Codex, finding 8): every test FAILS on a page error or a
// console error (a hydration mismatch, React #418, only says so there). The
// listeners go on BEFORE the page loads: what happens before is never seen.
const ERRORS = new WeakMap<Page, string[]>();

function watchErrors(page: Page): void {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e)}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // Vercel's analytics script only exists on Vercel: locally it 404s (as despachos.spec.ts).
    if (/\/_vercel\//.test(m.location().url) || /\/_vercel\//.test(m.text())) return;
    errors.push(`console: ${m.text()} (${m.location().url})`);
  });
  ERRORS.set(page, errors);
}

test.beforeEach(({ page }, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "t6-4: escritorio-dark and movil-dark are enough");
  watchErrors(page);
});

test.afterEach(({ page }, testInfo) => {
  if (testInfo.status === "skipped") return;
  const errors = ERRORS.get(page) ?? [];
  expect(errors, `errores de página o de consola:\n${errors.join("\n")}`).toEqual([]);
});

async function open(page: Page, context: BrowserContext, baseURL: string | undefined, state: State): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([
    { name: "en_vivo_fixture", value: state, domain: host, path: "/" },
    { name: "en_vivo_fixture_senal", value: "directo", domain: host, path: "/" },
  ]);
  await fakeYouTubeEmbeds(page);
  // The header's chip asks /api/live/now, which reads the base: with the canned
  // page and no DATABASE_URL it answers its designed 503 («no chip»), a console
  // error of the setup, not of the page. Stubbed as cabecera-raya.spec.ts does.
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.goto("/en-vivo");
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    `el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «${state}»`,
  ).toHaveCount(1, { timeout: 90_000 });
}

const phone = (page: Page) => (page.viewportSize()?.width ?? 1280) <= 600;

test("mejora 3 · combate: el R1 (cerrado) va de azul, el R2 en curso sin color, y la línea «Asaltos con más golpes»", async ({
  page,
  context,
  baseURL,
}) => {
  await open(page, context, baseURL, "combate");
  const pills = page.locator(".dir .st .rounds li");
  await expect(pills).toHaveCount(3);
  await expect(pills.nth(0)).toHaveClass(/\brd--b\b/);
  await expect(pills.nth(0)).toHaveAttribute("title", /^R1, más golpes: Topuria \d+, Luna \d+$/);
  await expect(pills.nth(1)).not.toHaveClass(/\brd--[rb]\b/);
  const line = phone(page) ? page.locator(".dir .fstrip .rd-l") : page.locator(".dir .st .rd-l");
  await expect(line).toBeVisible();
  await expect(line).toContainText(/Asaltos con más golpes: Topuria 0 · Luna 1/i);
  // [n-18] The whole line is read, never an ellipsis (the strip's on the phone may take two rows).
  expect(
    await line.locator(".rd-l__m").evaluate((el) => el.scrollWidth - el.clientWidth),
    "la línea de los asaltos sale cortada",
  ).toBeLessThanOrEqual(0);
  await expect(line).toContainText("No es la tarjeta de los jueces");
  if (phone(page)) await expect(page.locator(".dir .st .rd-l")).toBeHidden();
  await expect(page.locator(".dir")).not.toContainText(/ganó el asalto|asalto para/i);
  await expectNoHorizontalOverflow(page, "/en-vivo «combate» con las pastillas pintadas");
});

// [n-18] Review of 13-dic: the canned pair is short («Topuria 0 · Luna 3») and hid that the longer
// legend lost the second figure or «1 desempatado» at 601-768 and 901-1099 px with real surnames.
// They go into the legend's own nodes and back in one go (React keeps its nodes). One project:
// the widths are set by hand.
const PAIRS = [
  ["Cavalcanti 1", "Montague 0", "", ""],
  ["Daniyalbekov 2", "Magomedov 1", "", ""],
  ["Pavlovich 1", "Pereira 0", " · 1 desempatado", "R2: 7 a 7, desempatan los derribos de Pavlovich (2 a 1)"],
  ["Hill 1", "Conceição 1", " · 1 sin desempatar", "R3: 9 a 9, sin datos de derribos para desempatar"],
  ["Daniyalbekov 1", "Magomedov 1", " · 1 desempatado · 1 igualado", "R2: 7 a 7, desempata el control de Daniyalbekov (2:10 a 1:05) · R4: 9 a 9, igualado en todo"],
] as const;
const LEGEND_WIDTHS = [320, 390, 600, 601, 640, 680, 768, 900, 901, 980, 1024, 1099, 1100, 1280, 1440] as const;

/** In the page: how much of each pair's line is out of its box, and what it moves. */
function readLegend(pairs: typeof PAIRS) {
  const seen = [...document.querySelectorAll<HTMLElement>(".dir .rd-l")].filter((el) => el.getClientRects().length > 0);
  if (seen.length !== 1) return { seen: seen.length, readings: [] };
  const [line] = seen;
  const st = document.querySelector(".dir .st")!;
  const tv = document.querySelector(".dir .tvw")!;
  const duel = document.querySelector(".dir .duel")!;
  const fresh = document.querySelector<HTMLElement>(".dir .st__fresh > span:not(.fresh__bar):not([role])")!;
  const ink = (el: Element) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect();
  };
  const inState = line.closest(".st") != null;
  const at = () => [st.getBoundingClientRect().height, duel.getBoundingClientRect().top, tv.getBoundingClientRect().top];
  const before = at();
  const original = [...line.childNodes];
  const readings = pairs.map(([red, blue, tail, detail]) => {
    line.innerHTML =
      `<span class="rd-l__m">Asaltos con más golpes: <b class="rd-l__r">${red}</b> · <b class="rd-l__b">${blue}</b>${tail}</span>` +
      (detail
        ? `<span class="rd-l__n"><span class="rd-l__t">${detail}</span><span class="rd-l__w"> · no es la tarjeta de los jueces</span></span>`
        : `<span class="rd-l__n">No es la tarjeta de los jueces</span>`);
    const box = line.getBoundingClientRect();
    const out = (r: DOMRect) => Math.max(box.left - r.left, r.right - box.right, r.bottom - box.bottom);
    return {
      pair: `${red} · ${blue}${tail}`,
      figuresOut: out(ink(line.querySelector(".rd-l__m")!)),
      warningOut: out(ink(line.querySelector(".rd-l__w") ?? line.querySelector(".rd-l__n")!)),
      // in the state line its last row goes into the gap over the duel, never on it
      overDuel: inState ? ink(line).bottom - duel.getBoundingClientRect().top : -1,
      freshCut: fresh.scrollWidth - fresh.clientWidth,
      // open() serves the video as «En directo»: over the line at every width ≤ 900 px
      moved: at().some((n, i) => Math.abs(n - before[i]) > 0.05),
    };
  });
  line.replaceChildren(...original);
  return { seen: 1, readings };
}

for (const rounds of ["3", "5"] as const) {
  test(`[n-18] a ${rounds} asaltos, la línea de los asaltos sale entera con apellidos largos en ${LEGEND_WIDTHS.length} anchos`, async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
    test.setTimeout(180_000);
    const host = new URL(baseURL ?? "http://localhost:3217").hostname;
    if (rounds === "5") await context.addCookies([{ name: "en_vivo_fixture_asaltos", value: rounds, domain: host, path: "/" }]);
    for (const state of ["sellando", "resultado", "terminado"] as const) {
      await open(page, context, baseURL, state);
      await page.evaluate(() => document.fonts.ready);
      for (const width of LEGEND_WIDTHS) {
        // the night over has no strip on the phone, so no line there
        if (state === "terminado" && width <= 600) continue;
        await page.setViewportSize({ width, height: 900 });
        // 15: a scrollbar that takes room (Windows), which 100vw still counts; here the page is narrowed by hand
        for (const bar of [0, 15]) {
          await page.evaluate((px) => {
            document.documentElement.style.paddingRight = `${px}px`;
          }, bar);
          const { seen, readings } = await page.evaluate(readLegend, PAIRS);
          const where = `«${state}» a ${rounds} asaltos, ${width} px, barra de ${bar} px`;
          expect(seen, `${where}: la línea se ve ${seen} veces`).toBe(1);
          for (const r of readings) {
            expect(r.figuresOut, `${where}: «${r.pair}» sale cortado`).toBeLessThanOrEqual(0.5);
            expect(r.warningOut, `${where}, «${r.pair}»: «no es la tarjeta de los jueces» sale cortado`).toBeLessThanOrEqual(0.5);
            expect(r.overDuel, `${where}, «${r.pair}»: la línea pisa el cara a cara`).toBeLessThanOrEqual(0);
            expect(r.freshCut, `${where}, «${r.pair}»: el aviso de la tele sale cortado`).toBeLessThanOrEqual(0);
            expect(r.moved, `${where}, «${r.pair}»: la línea mueve la línea de estado, el cara a cara o el vídeo`).toBe(false);
          }
        }
      }
    }
  });
}

test("mejora 3 · descanso tras el R2: el R2 recién cerrado ya se pinta", async ({ page, context, baseURL }) => {
  await open(page, context, baseURL, "descanso");
  const pills = page.locator(".dir .st .rounds li");
  await expect(pills.nth(0)).toHaveClass(/\brd--b\b/);
  await expect(pills.nth(1)).toHaveClass(/\brd--b\b/);
  await expect(pills.nth(2)).not.toHaveClass(/\brd--[rb]\b/);
});

test("mejoras 1 y 2 · combate: «Casas y modelo» con dos agujas y «Por qué el modelo va con Luna», solo con sus razones", async ({
  page,
  context,
  baseURL,
}) => {
  await open(page, context, baseURL, "combate");
  const pr = page.locator(".dir .pr.pr--mc");
  await expect(pr).toBeVisible();
  await expect(pr.locator(".ndl")).toHaveCount(2);
  await expect(pr.locator(".mc__ne")).toContainText("No coinciden");
  const why = pr.locator(".why");
  await expect(why.locator(".why__h")).toHaveText("Por qué el modelo va con Luna");
  // [n-18] Only Luna's reasons: «Topuria conecta unos 12 golpes más por pelea» is the rival's.
  await expect(why.locator("li")).toHaveText(["Luna es unos 3 años más joven.", "Luna le saca 8 cm de alcance."]);
  await expect(why.locator("li.why--r")).toHaveCount(0);
  await expect(why.locator(".why__f")).toContainText("a su favor");
  // the sentence-less factor (sig_strike_defense) was skipped
  await expect(why).not.toContainText(/defensa/i);
  // on the phone the «why» is AFTER the player: it never pushes it
  if (phone(page)) {
    const tv = await page.locator('[data-turn="evento"]').boundingBox();
    const box = await why.boundingBox();
    expect(box!.y).toBeGreaterThan(tv!.y + tv!.height);
  }
});

test("mejoras 2 y 4 · resultado: «✓ Acertó» el modelo, «✗ Falló» las casas, y el titular cuenta los golpes", async ({
  page,
  context,
  baseURL,
}) => {
  await open(page, context, baseURL, "resultado");
  const pr = page.locator(".dir .pr.pr--mc");
  await expect(pr.locator(".mc__ok--si")).toHaveText("✓ Acertó");
  await expect(pr.locator(".mc__ok--no")).toHaveText("✗ Falló");
  const pills = page.locator(".dir .st .rounds li");
  await expect(pills).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(pills.nth(i)).toHaveClass(/\brd--b\b/);
  const titular = page.locator(".dir h3.titular");
  await expect(titular).toContainText(/^Luna gana a Topuria a los puntos tras dominar los tres asaltos: \d+ a \d+ en golpes/);
  await expect(titular.locator("b")).toHaveText(/^\d+ a \d+$/);
});

test("mejora 1 · entre combates: el porqué va con el siguiente (Cannonier)", async ({ page, context, baseURL }) => {
  await open(page, context, baseURL, "entre");
  await expect(page.locator(".dir .pr .why__h")).toHaveText("Por qué el modelo va con Cannonier");
  await expect(page.locator(".dir .pr .why li")).toHaveText([
    "Cannonier lleva 14 peleas más en la UFC.",
    "Cannonier conecta unos 9 golpes más por pelea.",
  ]);
});
