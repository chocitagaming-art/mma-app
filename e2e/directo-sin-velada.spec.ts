import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// [d-20] «La sala» (maqueta-envivo, phase 1, approved on 8-dic-2026): /en-vivo with no event stops
// looking like the home. A short head (what the room is today, «Se enciende sola el …» in Spain's
// time, the countdown, the next main event's small faces, «Cartelera»), then what the day is for:
//   · «sin» (its Tuesday, «revive»): «Así acabó la última», the night's figures, the main event's
//     film and the model's hits;
//   · «sin-semana» (its Thursday): the week (press conference, face-off, weigh-in), the schedule,
//     where to watch it and the model's preview;
//   · «sin-viernes» (its Friday, «Pesaje y pronóstico»): the same, the preview as frozen cards.
// Phase 2: «sin» opens with «Revive la última» (the player) and the recap goes under a spoiler
// cover put on after hydration; the porra keeps its picks in localStorage.
// Same order on a desktop and a phone; nothing wider than the screen. Canned data (cookie
// en_vivo_fixture, server with EN_VIVO_FIXTURE=1): it FAILS, it does not skip, without it.

const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "directo-sin-velada: escritorio-dark and movil-dark are enough");
});

async function openRoom(page: Page, context: BrowserContext, baseURL: string | undefined, state: "sin" | "sin-semana" | "sin-viernes") {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: state, domain: host, path: "/" }]);
  await page.goto("/en-vivo");
  await expect(
    page.locator(`[data-en-vivo-fixture="${state}"]`),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
}

/** The room's blocks, top to bottom, by their heading id. */
async function blockOrder(page: Page): Promise<string[]> {
  return page.locator(".dir .idle > section").evaluateAll((els) =>
    els
      .map((el) => ({ id: el.getAttribute("aria-labelledby") ?? "", top: el.getBoundingClientRect().top }))
      .sort((a, b) => a.top - b.top)
      .map((b) => b.id),
  );
}

test("d-20: la sala del martes, «Revive la última», sin el cara a cara de la portada", async ({ page, context, baseURL }) => {
  await openRoom(page, context, baseURL, "sin");
  // [d-20 retoques] the canned Tuesday has the replay: the h1 says «Revive la última»
  await expect(page.locator("h1")).toHaveText(/La sala\s*Revive la última/);
  await expect(page.locator(".dir .sala__ont")).toContainText(
    /Se enciende sola (el \p{L}+( \d+ de \p{L}+)? a las? \d\d:\d\d|en la madrugada del .+, a las? \d\d:\d\d)/u,
  );
  await expect(page.locator('.dir [data-face-off]')).toHaveCount(0);
  await expect(page.locator(".dir .board")).toHaveCount(0);
  await expect(page.locator(".dir .sala__cifra")).not.toHaveCount(0);
  await expect(page.locator(".dir .sala__box--film .pfilm")).toHaveCount(1);
  await expect(page.locator(".dir .sala__mark")).toContainText(/El modelo acertó \d+ de \d+/);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // [d-20] phase 2: «Revive la última» above the recap (the recap's content goes under its spoiler cover)
    expect(await blockOrder(page), `${width} px`).toEqual(["idle-h", "revive-t", "recap-t"]);
    await expectNoHorizontalOverflow(page, `/en-vivo sala (martes) a ${width} px`);
  }
});

test("d-20: «Revive la última» tapa el resumen tras hidratar y lo destapa con «Ver cómo acabó» o «Saltar al final»", async ({
  page,
  context,
  baseURL,
}) => {
  await openRoom(page, context, baseURL, "sin");
  const player = page.locator(".dir [data-revive]");
  const veil = page.locator(".dir [data-revive-veil]");
  const recap = page.locator(".dir [data-revive-recap]");
  await expect(player).toHaveCount(1);
  await expect(player.getByRole("button", { name: /Reproducir/ })).toBeVisible();
  // the cover is the client's: it appears once the page is hydrated, and the recap goes hidden
  await expect(veil).toBeVisible();
  await expect(recap).toBeHidden();
  await page.getByRole("button", { name: /Ver cómo acabó/ }).click();
  await expect(veil).toHaveCount(0);
  await expect(recap).toBeVisible();
  await expect(page.locator(".dir #recap-t")).toBeVisible();
  // a new visit covers it again; skipping the replay to its end uncovers it too
  await page.reload();
  await expect(veil).toBeVisible();
  await player.getByRole("button", { name: /Saltar al final/ }).click();
  await expect(veil).toHaveCount(0);
  await expect(recap).toBeVisible();
  await expectNoHorizontalOverflow(page, "/en-vivo revive destapado");
});

test("d-20: la sala del viernes, «Pesaje y pronóstico»: el pronóstico congelado en tarjetas y la porra guardada", async ({
  page,
  context,
  baseURL,
}) => {
  await openRoom(page, context, baseURL, "sin-viernes");
  await expect(page.locator("h1")).toHaveText(/La sala\s*Pesaje y pronóstico/);
  await expect(page.locator(".dir #previa-t")).toContainText("El pronóstico, congelado");
  await expect(page.locator(".dir .sala__pc")).not.toHaveCount(0);
  await expect(page.locator('.dir .sala__pc[data-src="previa"]')).toHaveCount(0);
  await expect(page.locator(".dir .sala__pv")).toHaveCount(0);
  await expect(page.locator('.dir a[href$="/calendario.ics"]')).toHaveCount(1);
  // the porra: a pick survives a reload (localStorage)
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("mmastatus:porra:")) localStorage.removeItem(k);
  });
  await page.reload();
  const pick = page.locator(".dir .sala__pq").first().locator("button.b");
  await pick.click();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator(".dir .sala__pq").first().locator("button.b")).toHaveAttribute("aria-pressed", "true");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page, `/en-vivo sala (viernes) a ${width} px`);
  }
});

test("d-20: la sala del jueves, la semana, el horario, dónde verlo y la previa, en el mismo orden en el móvil", async ({
  page,
  context,
  baseURL,
}) => {
  await openRoom(page, context, baseURL, "sin-semana");
  await expect(page.locator("h1")).toHaveText(/La sala\s*(Semana de la velada|Pesaje y pronóstico)/);
  await expect(page.locator(".dir .sala__seg")).not.toHaveCount(0);
  await expect(page.locator(".dir .sala__watch li")).toHaveCount(4);
  await expect(page.locator(".dir .sala__pv")).not.toHaveCount(0);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await blockOrder(page), `${width} px`).toEqual(["idle-h", "semana-t", "horario-t", "ver-t", "previa-t", "porra-t"]);
    await expectNoHorizontalOverflow(page, `/en-vivo sala (jueves) a ${width} px`);
  }
  // the schedule: three cards in a row on a desktop, one column on a phone
  await page.setViewportSize({ width: 1440, height: 900 });
  const tops = await page.locator(".dir .sala__seg").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size, "en el ordenador, las tarjetas del horario en una fila").toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  const lefts = await page.locator(".dir .sala__seg").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(lefts).size, "en el móvil, las tarjetas del horario una debajo de otra").toBe(1);
});

test("d-20: la porra «Tú contra el modelo» se guarda en el navegador y sobrevive a recargar", async ({ page, context, baseURL }) => {
  await openRoom(page, context, baseURL, "sin-semana");
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("mmastatus:porra:")) localStorage.removeItem(k);
  });
  await page.reload();
  const first = page.locator(".dir .sala__pq").first();
  await expect(first).toHaveClass(/sala__pq--main/);
  await expect(page.locator(".dir .sala__pscore .num")).toHaveText(/^0 \/ \d+$/);
  const red = first.locator("button.r");
  await red.click();
  await expect(red).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".dir .sala__pscore .num")).toHaveText(/^1 \/ \d+$/);
  // 44 px targets on a phone
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await red.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.reload();
  await expect(page.locator(".dir .sala__pq").first().locator("button.r")).toHaveAttribute("aria-pressed", "true");
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("mmastatus:porra:")));
  expect(stored).toHaveLength(1);
  await expectNoHorizontalOverflow(page, "/en-vivo porra a 390 px");
});
