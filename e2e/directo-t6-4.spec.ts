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
type State = "combate" | "descanso" | "resultado" | "entre";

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
