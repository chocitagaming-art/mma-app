import { expect, test, type Page } from "@playwright/test";

// Remodelación s22 (Tanda 3, «páginas tranquilas»), the «one h1» sweep: every
// calm page carries exactly ONE h1 in its document, and that one is visible
// and has text. Counting every h1 in the DOM (not only the visible ones) also
// catches a second h1 parked in a closed tab, a modal or the mobile-only copy
// of a header, which a screen reader still announces.
//
// The 404 is reached through a route that does not exist: it must answer 404
// and still bring its own h1 (StatusScreen). /offline is the page the service
// worker serves without network; with network it is an ordinary page.

const PAGINAS = [
  { ruta: "/privacidad", nombre: "privacidad" },
  { ruta: "/aviso-legal", nombre: "aviso legal" },
  { ruta: "/creditos", nombre: "créditos" },
  { ruta: "/contacto", nombre: "contacto" },
  { ruta: "/como-predecimos", nombre: "cómo predecimos" },
  { ruta: "/esta-ruta-no-existe-un-h1", nombre: "404", status: 404 },
  { ruta: "/offline", nombre: "sin conexión" },
  { ruta: "/salon-de-la-fama", nombre: "Salón de la Fama" },
  { ruta: "/clasificacion", nombre: "clasificación" },
  { ruta: "/fighters", nombre: "luchadores" },
] as const;

type H1 = { texto: string; visible: boolean };

async function leerH1s(page: Page): Promise<H1[]> {
  return page.locator("h1").evaluateAll((nodes) =>
    nodes.map((n) => {
      const el = n as HTMLElement;
      const caja = el.getBoundingClientRect();
      const estilo = getComputedStyle(el);
      return {
        texto: (el.textContent ?? "").trim(),
        // Visible to a sighted reader: rendered, with a real box (an sr-only
        // 1 × 1 px clip does not count) and not hidden by visibility.
        visible:
          (el.offsetParent !== null || estilo.position === "fixed") &&
          caja.width > 1 &&
          caja.height > 1 &&
          estilo.visibility !== "hidden",
      };
    }),
  );
}

for (const pagina of PAGINAS) {
  test(`${pagina.nombre} (${pagina.ruta}): exactamente un h1, visible y con texto`, async ({ page }) => {
    const respuesta = await page.goto(pagina.ruta);
    expect(respuesta?.status(), `HTTP de ${pagina.ruta}`).toBe("status" in pagina ? pagina.status : 200);

    // Wait for the stream to settle before counting. /fighters and
    // /clasificacion stream behind a loading.tsx that already draws the real
    // ListHeader (its h1 included); React parks the finished segment in a
    // `<div hidden id="S:n">` until it reveals it, so for a moment the
    // document holds the skeleton's h1 AND the page's. Measured on 28-nov:
    // gone ~1.5 s after «load» at 768 and 1280. That is the stream, not a
    // second h1 on the page, so the count waits for the segments to land.
    await expect(page.locator("h1").first()).toBeVisible();
    await page.waitForLoadState("load");
    await expect(page.locator('body > div[hidden][id^="S:"]')).toHaveCount(0);

    const h1s = await leerH1s(page);
    expect(h1s.length, `h1 en el documento: ${JSON.stringify(h1s)}`).toBe(1);
    expect(h1s[0].visible, `el h1 «${h1s[0].texto}» se ve`).toBe(true);
    expect(h1s[0].texto.length, "el h1 tiene texto").toBeGreaterThan(0);
  });
}
