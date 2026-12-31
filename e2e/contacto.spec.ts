import { expect, test, type Page, type Route } from "@playwright/test";

import { BLOCKED_KEYS_ENV } from "../scripts/megatest-lib.mjs";
import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// Remodelación s22 (Tanda 3, «páginas tranquilas»): /contacto in the design of
// final/contacto.html and its four states: writing, error, sending and sent.
//
// 🛑 /api/contacto is answered here by page.route: the e2e suite runs against
// the REAL Neon and a real POST would leave rubbish in the owner's inbox
// (routes.spec.ts). The one exception is the last describe, which only sends
// when the server is known to have no write key. The API contract lives in
// api.spec.ts.

const OK_MAIL = "carlos@correo.es";
const OK_MSG = "Echo de menos poder comparar dos eventos entre sí.";

async function abrir(page: Page) {
  const r = await page.goto("/contacto", { waitUntil: "load" });
  expect(r?.status()).toBeLessThan(400);
  await esperarHidratacion(page);
}

// Counts the POSTs and answers them with `answer`, never letting one through.
async function fakeApi(page: Page, answer: (route: Route) => Promise<void>) {
  const calls: string[] = [];
  await page.route("**/api/contacto", async (route) => {
    calls.push(route.request().postData() ?? "");
    await answer(route);
  });
  return calls;
}

async function visibleH1s(page: Page): Promise<number> {
  return page.locator("h1").evaluateAll((nodes) => nodes.filter((n) => (n as HTMLElement).offsetParent !== null).length);
}

test("/contacto: un solo h1 y el contador «0 / 2.000» que sigue al mensaje", async ({ page }) => {
  await abrir(page);
  await expect(page.getByRole("heading", { level: 1, name: /^Contacto$/ })).toBeVisible();
  expect(await visibleH1s(page), "h1 visibles").toBe(1);
  const contador = page.locator("#mensaje-cnt");
  await expect(contador).toHaveText("0 / 2.000");
  await page.locator("#mensaje").fill("Hola, mundo");
  await expect(contador).toHaveText("11 / 2.000");
});

test("/contacto: un correo y un mensaje mal se marcan los dos, junto a su campo, sin enviar nada", async ({ page }) => {
  const calls = await fakeApi(page, (route) => route.fulfill({ status: 200, json: { ok: true } }));
  await abrir(page);
  await page.locator("#email").fill("carlos@correo");
  await page.locator("#mensaje").fill("hola");
  await page.getByRole("button", { name: /Enviar mensaje/ }).click();

  await expect(page.locator("#email")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#mensaje")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#email-err")).toHaveText("Escribe un correo válido.");
  await expect(page.locator("#mensaje-err")).toHaveText("El mensaje necesita al menos 10 caracteres.");
  // The error is read with the field, and the cursor goes to the first one.
  await expect(page.locator("#email")).toHaveAttribute("aria-describedby", "email-err");
  await expect(page.locator("#email")).toBeFocused();
  expect(calls, "no POST with an evident mistake").toHaveLength(0);

  // Fixing it clears the mark as you type.
  await page.locator("#email").fill(OK_MAIL);
  await expect(page.locator("#email")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#email-err")).toHaveCount(0);
});

test("/contacto: «Enviando…», «Mensaje enviado» y «Escribir otro»", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const calls = await fakeApi(page, async (route) => {
    await held;
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await abrir(page);
  await page.locator("#nombre").fill("Carlos");
  await page.locator("#email").fill(OK_MAIL);
  await page.locator("#mensaje").fill(OK_MSG);
  const enviar = page.getByRole("button", { name: /Enviar mensaje|Enviando/ });
  await enviar.click();

  // Sending: the button keeps its colour and says so; the fields are frozen.
  await expect(enviar).toHaveText(/Enviando…/);
  await expect(enviar).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#mensaje")).toHaveJSProperty("readOnly", true);
  expect(await enviar.evaluate((b) => getComputedStyle(b).opacity)).toBe("1");
  await enviar.click({ force: true });
  release();

  const enviado = page.getByRole("status").filter({ hasText: "Mensaje enviado" });
  await expect(enviado).toBeVisible();
  await expect(enviado).toBeFocused();
  expect(calls, "one POST, even with a second click while sending").toHaveLength(1);
  expect(JSON.parse(calls[0])).toEqual({ nombre: "Carlos", email: OK_MAIL, mensaje: OK_MSG, web: "" });

  await page.getByRole("button", { name: /Escribir otro/ }).click();
  await expect(page.locator("#mensaje")).toHaveValue("");
  await expect(page.locator("#mensaje")).toBeFocused();
  await expect(page.locator("#mensaje-cnt")).toHaveText("0 / 2.000");
});

test("/contacto: el error del servidor se ve y el mensaje no se pierde", async ({ page }) => {
  await fakeApi(page, (route) =>
    route.fulfill({ status: 429, json: { ok: false, error: "Demasiados mensajes seguidos. Prueba en unos minutos." } }),
  );
  await abrir(page);
  await page.locator("#email").fill(OK_MAIL);
  await page.locator("#mensaje").fill(OK_MSG);
  await page.getByRole("button", { name: /Enviar mensaje/ }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(/Demasiados mensajes seguidos/);
  await expect(page.locator("#mensaje")).toHaveValue(OK_MSG);
  await expect(page.getByRole("button", { name: /Enviar mensaje/ })).not.toHaveAttribute("aria-disabled", "true");
});

test("/contacto: a 768 px todo enlace y botón de la página mide al menos 32 × 32", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("tablet"), "the 768 px projects measure it");
  await page.setViewportSize({ width: 768, height: 1024 });
  await abrir(page);
  const pequenos = await page.locator("main a, main button").evaluateAll((nodes) =>
    nodes
      .filter((n) => getComputedStyle(n).visibility !== "hidden" && (n as HTMLElement).getClientRects().length > 0)
      .map((n) => {
        const boxes = [...(n as HTMLElement).getClientRects()].filter((r) => r.width > 0);
        const worst = boxes.reduce(
          (min, r) => ({ w: Math.min(min.w, r.width), h: Math.min(min.h, r.height) }),
          { w: Infinity, h: Infinity },
        );
        return { text: (n.textContent ?? "").trim().slice(0, 40), w: Math.round(worst.w), h: Math.round(worst.h) };
      })
      .filter((b) => b.w < 32 || b.h < 32),
  );
  expect(pequenos, "táctiles por debajo de 32 px").toEqual([]);
  await expectNoHorizontalOverflow(page, "/contacto a 768 px");
});

// [banco-1] The only REAL submission of the suite: the test server has no write
// key (BLOCKED_KEYS_ENV), so it must fail, with its message.
test.describe("sin-clave-de-escritura", () => {
  // An address of its own, so that it does not eat into the 5 POSTs per 10 s
  // that api.spec.ts spends on the same route.
  test.use({ serviceWorkers: "block", extraHTTPHeaders: { "x-real-ip": "192.0.2.1" } });

  test("/contacto: en el servidor de pruebas, un envío de verdad falla y no llega a la base real", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio-dark", "one real submission is enough");
    // Only the megatest's flags prove whose server answers: started by
    // Playwright, never reused (playwright.config.ts), and this build at HEAD
    // (e2e/global-setup.ts). smoke-prod.yml or a server left alive: skipped.
    test.skip(
      process.env.E2E_FRESH_SERVER !== "1" || !process.env.E2E_EXPECT_VERSION || !testInfo.config.webServer,
      "el servidor no lo ha arrancado esta corrida: un envío podría llegar a la base real",
    );
    // BEFORE sending anything: without the block, this test would write there.
    expect(testInfo.config.webServer?.env).toMatchObject(BLOCKED_KEYS_ENV);

    await abrir(page);
    await page.locator("#email").fill("prueba@example.invalid");
    await page.locator("#mensaje").fill("Prueba automática: este mensaje no debe guardarse.");
    const answer = page.waitForResponse("**/api/contacto");
    await page.getByRole("button", { name: /Enviar mensaje/ }).click();
    expect((await answer).status()).toBe(500);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(/No se pudo enviar el mensaje/);
  });
});
