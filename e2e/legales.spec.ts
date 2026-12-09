import { expect, test, type Page } from "@playwright/test";

// Remodelación s22 (Tanda 3, «páginas tranquilas»): /aviso-legal, /privacidad
// and /creditos share one design (final/legal.html): the three texts as tabs,
// a pinned index of the numbered points, and the shared ending «¿Dudas sobre
// este texto?», which sends people to the /contacto form and, in its own
// button, to the mailbox contacto@mmastatus.app (c3: it bounced on 28-nov,
// with no MX record; since 9-dic it delivers, c8, and it is back on 10-dic).
// The three URLs stay separate (funciones.md 15.6: the footer links them and
// Google indexes them).

const TEXTOS = [
  { href: "/aviso-legal", h1: /^Aviso legal$/i, puntos: 8 },
  { href: "/privacidad", h1: /^Privacidad$/i, puntos: 7 },
  { href: "/creditos", h1: /^Créditos de imágenes$/i, puntos: 0 },
] as const;

async function visibleH1s(page: Page): Promise<number> {
  return page.locator("h1").evaluateAll(
    (nodes) => nodes.filter((n) => (n as HTMLElement).offsetParent !== null || getComputedStyle(n).position === "fixed").length,
  );
}

for (const texto of TEXTOS) {
  test(`${texto.href}: un solo h1, pestañas, el formulario y el correo`, async ({ page }) => {
    await page.goto(texto.href);
    await expect(page.getByRole("heading", { level: 1, name: texto.h1 })).toBeVisible();
    expect(await visibleH1s(page), "h1 visibles").toBe(1);

    const pestanas = page.getByRole("navigation", { name: "Textos legales" });
    await expect(pestanas.locator("a")).toHaveCount(3);
    await expect(pestanas.locator('a[aria-current="page"]')).toHaveAttribute("href", texto.href);

    // [c3] the mailbox, in its own link (the form link below must stay unique
    // by name), and every mailto goes to the one address.
    const correos = page.getByRole("main").locator('a[href="mailto:contacto@mmastatus.app"]');
    expect(await correos.count(), "enlaces mailto a contacto@").toBeGreaterThanOrEqual(1);
    await expect(correos.last()).toBeVisible();
    await expect(page.locator('a[href^="mailto:"]:not([href="mailto:contacto@mmastatus.app"])')).toHaveCount(0);
    await expect(
      page.getByRole("main").getByRole("link", { name: /Escríbenos por el formulario de contacto/ }),
    ).toHaveAttribute("href", "/contacto");
  });

  test(`${texto.href}: a 768 px todo enlace de la página mide al menos 32 × 32`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("tablet"), "the 768 px projects measure it");
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(texto.href);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const pequenos = await page.locator("main a").evaluateAll((nodes) =>
      nodes
        .filter((n) => getComputedStyle(n).visibility !== "hidden" && (n as HTMLElement).getClientRects().length > 0)
        .map((n) => {
          // An inline link that wraps has one box per line: each must be tappable.
          const boxes = [...(n as HTMLElement).getClientRects()].filter((r) => r.width > 0);
          const worst = boxes.reduce(
            (min, r) => ({ w: Math.min(min.w, r.width), h: Math.min(min.h, r.height) }),
            { w: Infinity, h: Infinity },
          );
          return { text: (n.textContent ?? "").trim().slice(0, 40), w: Math.round(worst.w), h: Math.round(worst.h) };
        })
        .filter((b) => b.w < 32 || b.h < 32),
    );
    expect(pequenos, "enlaces por debajo de 32 px").toEqual([]);
  });
}

for (const texto of TEXTOS.filter((t) => t.puntos > 0)) {
  test(`${texto.href}: el índice de ${texto.puntos} puntos se queda pegado y marca el que lees`, async ({ page }) => {
    await page.goto(texto.href);
    // Up to 900 px the index is the sticky line that opens (retransmision.css §19).
    const movil = page.viewportSize()!.width <= 900;
    const indice = page.locator(movil ? "details.tocm" : "nav.toc");
    await expect(indice).toBeVisible();
    // The scroll spy is client code: wait until it is on.
    await expect(page.locator("[data-indice][data-spy='on']").first()).toBeAttached();

    if (movil) await indice.locator("summary").click();
    await expect(indice.locator("a")).toHaveCount(texto.puntos);
    const ultimo = indice.locator(`a[href="#punto-${texto.puntos}"]`);
    await ultimo.click();
    await expect(page.locator(`#punto-${texto.puntos}`)).toBeInViewport();
    if (movil) {
      // A tap on a point closes the list, and the line says which point it is.
      await expect(indice).not.toHaveAttribute("open", "");
      await expect(indice.locator(".tocm__now")).toContainText(`${texto.puntos}.`);
    } else {
      await expect(ultimo).toHaveAttribute("aria-current", "true");
    }

    // Pinned: deep in the text, the index is still on screen, under the header.
    await page.locator("#punto-3").scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 200);
    await expect(indice).toBeInViewport();
    const caja = (await indice.boundingBox())!;
    expect(caja.y, "el índice se ha ido con el scroll").toBeLessThan(160);
    expect(caja.y, "el índice queda bajo la cabecera").toBeGreaterThanOrEqual(50);
  });
}

test("/creditos: cada foto con su miniatura, su autor, su licencia y «Ver en Commons»", async ({ page }) => {
  await page.goto("/creditos");
  const fotos = page.locator("ol.cred > li");
  const total = await fotos.count();
  expect(total).toBeGreaterThanOrEqual(5);
  await expect(page.getByRole("link", { name: /Ver en Commons/ })).toHaveCount(total);
  for (let i = 0; i < total; i += 1) {
    const foto = fotos.nth(i);
    await expect(foto).toContainText("Foto:");
    const img = foto.locator("img");
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((n) => (n as HTMLImageElement).complete && (n as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }
});
