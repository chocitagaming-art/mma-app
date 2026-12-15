import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds, needsUfcTvLoop, observarViolacionesCsp } from "./helpers";

// [megatest] 15-dic-2026: leaving a page while a player that started on its own
// (the live broadcast of /en-vivo, UFC TV on the home) is mounted.
//
// The turn manager hears pagehide and the visibilitychange of the page being
// left, and takes the automatic player back to its poster. Done INSIDE those
// events, React mounted the poster's <img> (the video's thumbnail, from
// i.ytimg.com) while the page was being dismissed, and Chromium sends an image
// asked for then as a keepalive «ping», which falls under connect-src, not
// img-src: «Connecting to 'https://i.ytimg.com/vi/<id>/hqdefault.jpg' violates
// … "connect-src 'self'"». Every reload, close or full navigation away with the
// player on did it, in production too (megatest: directo-t6-4 [n-18], whose
// state changes are page.goto). Measured with the network's initiator: the
// request came from React's commit of the <img>, right at the goto.
//
// What must hold: leaving the page with the automatic player mounted gives no
// CSP violation (and no other console error) on the way out.

const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "escritorio-dark y movil-dark bastan");
});

/** Console errors of the page, from now on (the Vercel script 404s locally, as everywhere). */
function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e)}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/\/_vercel\//.test(m.location().url) || /\/_vercel\//.test(m.text())) return;
    errors.push(`console: ${m.text()} (${m.location().url})`);
  });
  return errors;
}

async function leaveWith(page: Page, how: "reload" | "goto"): Promise<void> {
  if (how === "reload") await page.reload();
  else await page.goto("/privacidad");
  await esperarHidratacion(page);
}

for (const how of ["reload", "goto"] as const) {
  test(`/en-vivo: salir (${how}) con la retransmisión sonando sola no viola la CSP`, async ({ page, context, baseURL }) => {
    const host = new URL(baseURL ?? "http://localhost:3217").hostname;
    await context.addCookies([
      { name: "en_vivo_fixture", value: "combate", domain: host, path: "/" },
      { name: "en_vivo_fixture_senal", value: "directo", domain: host, path: "/" },
    ]);
    await fakeYouTubeEmbeds(page);
    // The header's chip asks /api/live/now (the base): stubbed as directo-t6-4.spec.ts does.
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
    const csp = observarViolacionesCsp(page);
    const errors = consoleErrors(page);
    await page.goto("/en-vivo");
    await expect(
      page.locator('[data-en-vivo-fixture="combate"]'),
      "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1)",
    ).toHaveCount(1, { timeout: 90_000 });
    const slot = page.locator('[data-turn="evento"]');
    await slot.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(slot).toHaveAttribute("data-turn-state", "playing-auto");
    expect(errors, "errores antes de salir").toEqual([]);

    await leaveWith(page, how);
    csp.expectCero(`la salida (${how}) de /en-vivo con el directo montado`);
    expect(errors, `errores de consola al salir (${how})`).toEqual([]);
  });
}

test("portada: recargar con UFC TV sonando solo no viola la CSP", async ({ page }) => {
  await fakeYouTubeEmbeds(page);
  const csp = observarViolacionesCsp(page);
  await page.goto("/");
  await esperarHidratacion(page);
  await needsUfcTvLoop(page);
  const tv = page.locator("section[data-ufc-tv] [data-turn]");
  await tv.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tv).toHaveAttribute("data-turn-state", "playing-auto");

  await leaveWith(page, "reload");
  csp.expectCero("la recarga de la portada con UFC TV montado");
});
