import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// [t6-4] «Directo: las 4 mejoras» (maqueta-t6-4-directo-4-mejoras.html) on the
// canned 1100 (EN_VIVO_FIXTURE=1 + the `en_vivo_fixture` cookie, as
// directo-estados.spec.ts). The focus is 18724, Topuria (red) vs. Luna (blue):
// Luna lands more in every round, wins by split decision, the bookmakers had
// Topuria (71 %) and the canned model, Luna (57 %).
//   1 · «Por qué el modelo va con X», three lines (also «entre», on the next fight).
//   2 · «Casas y modelo»: two needles, «≠ No coinciden», «✓ Acertó / ✗ Falló».
//   3 · the pills R1-R3 painted by who landed more in each CLOSED round, and the line
//       «Más golpes: …» (on phones, in the film's strip under the player).
//   4 · the result's headline with «tras dominar los tres asaltos: X a Y en golpes».
// Every test FAILS, it does not skip, when the page is not canned.

const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);
type State = "combate" | "descanso" | "resultado" | "entre";

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "t6-4: escritorio-dark and movil-dark are enough");
});

async function open(page: Page, context: BrowserContext, baseURL: string | undefined, state: State): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([
    { name: "en_vivo_fixture", value: state, domain: host, path: "/" },
    { name: "en_vivo_fixture_senal", value: "directo", domain: host, path: "/" },
  ]);
  await fakeYouTubeEmbeds(page);
  await page.goto("/en-vivo");
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    `el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «${state}»`,
  ).toHaveCount(1, { timeout: 90_000 });
}

const phone = (page: Page) => (page.viewportSize()?.width ?? 1280) <= 600;

test("mejora 3 · combate: el R1 (cerrado) va de azul, el R2 en curso sin color, y la línea «Más golpes»", async ({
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
  await expect(line).toContainText(/Más golpes: Topuria 0 · Luna 1/i);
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

test("mejoras 1 y 2 · combate: «Casas y modelo» con dos agujas y «Por qué el modelo va con Luna», tres líneas", async ({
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
  await expect(why.locator("li")).toHaveCount(3);
  await expect(why.locator("li").nth(0)).toHaveText("Luna es unos 3 años más joven.");
  await expect(why.locator("li").nth(1)).toHaveClass("why--r");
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
  await expect(page.locator(".dir .pr .why li")).toHaveCount(3);
});
