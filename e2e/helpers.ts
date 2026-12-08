import { expect, test, type Page } from "@playwright/test";

// Mide el ancho del documento, o devuelve null si en ese instante no se puede
// medir porque el documento se está reemplazando.
//
// Esto NO es defensa preventiva: es un fallo real y medido. Una ruta que redirige
// desde el cliente (`permanentRedirect` en un Server Component) no devuelve un 308
// HTTP: Next sirve el documento COMPLETO con un 200 y mete la orden de redirigir
// en el payload de React, así que el evento `load` dispara sobre una página que
// está a punto de sustituirse a sí misma. Entre el `load` y la navegación real hay
// una ventana de milisegundos, y quien caiga dentro se encuentra `documentElement`
// a null o el contexto de ejecución destruido.
async function measureDocumentWidth(
  page: Page,
): Promise<{ scrollWidth: number; clientWidth: number } | null> {
  try {
    return await page.evaluate(() => {
      const el = document.documentElement;
      return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
    });
  } catch {
    // "Execution context was destroyed": navegación en curso. Se reintenta.
    return null;
  }
}

// Asserto DURO: la página no desborda horizontalmente (el bug responsive nº1).
// +1px de tolerancia por redondeo de subpíxel.
//
// Reintenta la medición hasta 5 s porque los asertos de Playwright solo reintentan
// solos sobre locators, nunca sobre un número devuelto por `evaluate`. Sin esto,
// un test podía salir en rojo por una carrera de navegación y no por un bug de
// maquetación, que es justo el fallo que hacía inestable a /compare.
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  let measured = await measureDocumentWidth(page);
  while (measured === null && Date.now() < deadline) {
    await page.waitForTimeout(100);
    measured = await measureDocumentWidth(page);
  }

  expect(
    measured,
    `no se pudo medir el ancho en ${label}: el documento seguía reemplazándose tras 5 s`,
  ).not.toBeNull();

  const { scrollWidth, clientWidth } = measured!;
  expect(
    scrollWidth,
    `Desbordamiento horizontal en ${label}: scrollWidth ${scrollWidth} > clientWidth ${clientWidth}`,
  ).toBeLessThanOrEqual(clientWidth + 1);
}

// Until d-9 («todo negro», 8-dic-2026) next-themes wrote the theme's class on
// <html> from an inline script at the top of <body>. Since then «dark» comes in
// the served HTML (layout.tsx), so this only checks that the document is there
// and dark: it was never more of a hydration gate than that script was.
//
// [d-9] It also waits until React has REVEALED every streamed Suspense boundary
// it already holds. React 19.2 batches those reveals: content that streams in
// after the fallback's first frame waits in a <div hidden id="S:n"> up to 300 ms
// (`$RC` → `$RV`), often past the `load` that page.goto waits for. That script
// of next-themes stalled the parser until the CSS arrived, so before d-9 the
// content was revealed before the first paint and nobody saw the wait; without
// it «/en-vivo (previa)» measured the root fallback (the home's skeleton) in 4
// of 8 runs (e2e/esperar-hidratacion.spec.ts). A segment is only there while
// its reveal is queued: React removes the div when it swaps the content in.
//
// Vivía dentro de interfaz.spec.ts; se trae aquí el 28-sep-2026 para que la
// usen también las pestañas del libra por libra (portada-p4p.spec.ts).
export async function esperarHidratacion(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const clases = document.documentElement.classList;
        const sinRevelar = document.querySelector('div[hidden][id^="S:"]');
        return clases.contains("dark") && sinRevelar === null;
      }),
    )
    .toBe(true);
}

export type ObservadorCsp = {
  // Array VIVO: se llena según van llegando los mensajes de consola.
  readonly violaciones: string[];
  // Falla si hubo alguna, y enseña el texto exacto del navegador.
  expectCero(contexto: string): void;
};

// Escucha las violaciones de Content-Security-Policy que el navegador escupe por
// consola. Hay que llamarlo ANTES de navegar: lo que pase antes de suscribirse no
// se ve.
//
// Vivía suelto dentro de un test de seo.spec.ts. Se saca aquí porque la fase 7
// necesita vigilar lo mismo en sitios donde aquel test no llega: la analítica es
// JavaScript de verdad, y un script bloqueado no cambia el código de estado, ni
// dispara el error boundary, ni desborda — o sea, las 6 puertas del megatest
// saldrían verdes con la analítica muerta.
//
// No hay `report-uri` en la política, así que la consola es el único canal.
export function observarViolacionesCsp(page: Page): ObservadorCsp {
  const violaciones: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content Security Policy/i.test(msg.text())) {
      violaciones.push(msg.text());
    }
  });
  return {
    violaciones,
    expectCero(contexto: string) {
      expect(violaciones, `violaciones de CSP en ${contexto}:\n${violaciones.join("\n")}`).toHaveLength(
        0,
      );
    },
  };
}

// Corta todo lo que no sea nuestro origen. Sin esto, un test que mire la CSP
// depende de a.espncdn.com, ufc.com o ytimg: son 11 peticiones ajenas solo en
// /eventos/357. Las imágenes no ejecutan scripts, así que no se pierde señal, y
// un bloqueo de CSP se registra igual porque ocurre ANTES de salir a la red.
export async function aislarDeTerceros(page: Page, baseURL: string | undefined): Promise<void> {
  await page.route("**/*", (route) => {
    const url = route.request().url();
    return url.startsWith(baseURL ?? "http://127.0.0.1") ? route.continue() : route.abort();
  });
}

export type HeadshotReport = {
  photos: number; // "Foto de …" con naturalWidth>0 (resuelve de verdad)
  silhouettes: number; // silueta oficial (WARNING, intencional)
  brokenExternal: number; // "Foto de …" que NO cargó (probable red externa)
};

// Cuenta headshots/cuerpos por su alt-text (no hay data-testid en el producto).
// NO asserta: una silueta es intencional y una foto externa que no carga suele
// ser flakiness de red, no una regresión. Se devuelve como INFO/WARNING.
export async function collectHeadshots(page: Page): Promise<HeadshotReport> {
  return page.evaluate(async () => {
    const imgs = Array.from(document.images).filter((img) =>
      /^(Foto|Silueta) de /.test(img.alt),
    );
    // Espera (acotada) a que las imágenes remotas terminen de cargar.
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              const done = () => resolve();
              img.addEventListener("load", done, { once: true });
              img.addEventListener("error", done, { once: true });
              setTimeout(done, 5000);
            }),
      ),
    );
    let photos = 0;
    let silhouettes = 0;
    let brokenExternal = 0;
    for (const img of imgs) {
      const isSilhouette =
        img.src.includes("silhouette") || /^Silueta de /.test(img.alt);
      if (isSilhouette) {
        silhouettes += 1;
      } else if (img.naturalWidth > 0) {
        photos += 1;
      } else {
        brokenExternal += 1;
      }
    }
    return { photos, silhouettes, brokenExternal };
  });
}

// A fake YouTube for the e2e: every https://www.youtube-nocookie.com request
// is answered here and never reaches YouTube. /embed/<id> gets a tiny local
// page (it fires `load`, which starts the hero short's timer, and it takes
// focus when clicked, which is how the turn manager sees a player the visitor
// touched); anything else on that host is aborted.
//
// Since the turn manager (src/components/playback) the home page mounts UFC
// TV and the event's live broadcast on its own (and the hero short on a tap),
// so any spec that loads `/`, /en-vivo or an event page would otherwise open
// a real YouTube player.
//
// Call it BEFORE page.goto. Playwright runs the LAST registered matching route
// first: register it after a catch-all (maquetacion.spec.ts) so the embed is
// stubbed, and a later `route.abort()` of a spec that wants the player gone on
// purpose still wins over it. Returns the embed URLs requested, in order.
export const YOUTUBE_EMBED_STUB_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>YouTube (e2e stub)</title>
<style>html,body{margin:0;height:100%;background:#000;color:#999;font:12px/1.2 sans-serif}
button{display:block;width:100%;height:100%;border:0;background:transparent;color:inherit;cursor:pointer}</style>
</head><body><button type="button">e2e stub</button></body></html>`;

/**
 * For the tests that need UFC TV in the home's slot. 🪤 The base is
 * PRODUCTION's, and there are legitimate states without it: the owner switched
 * the slot off ('off' in events.live_video_id), left a hand-written id without
 * a title, or pinned one with its title (the column rules: planHomeSlot in
 * lib/ufc-tv.ts). None is a regression of the players, and a red here would
 * block the megatest (and every deploy) that whole week, the Saturday of the
 * event included: skip, with the reason. The same two guards as
 * e2e/ufc-tv.spec.ts. Hidden blocks count: with JavaScript off the content
 * stays in the skeleton's hidden blocks.
 *
 * Moved here from e2e/posters.spec.ts on 30-sep-2026: e2e/hero-shorts.spec.ts
 * needs it too, now that UFC TV is the only player that starts on its own.
 */
export async function needsUfcTvLoop(page: Page): Promise<void> {
  const why = await whyNoUfcTvLoop(page);
  test.skip(why !== null, why ?? "");
}

/**
 * The same guards, without skipping: null when UFC TV loops in the home's
 * slot, or why it does not (a legitimate state of the production base). For
 * a test whose main subject is not UFC TV: it checks that subject all the
 * same and leaves out only UFC TV's own checks (e2e/hero-shorts.spec.ts: the
 * hero never starting on its own must not stop being checked the week the
 * owner pins the event's broadcast). A slot that is neither of those states
 * nor the loop is still a red: the server was started without the fixture.
 */
export async function whyNoUfcTvLoop(page: Page): Promise<string | null> {
  const eventSlot = page.getByRole("heading", { name: "Retransmisión oficial", includeHidden: true });
  const block = page.locator("section[data-ufc-tv]");
  // The invisible mark the slot leaves when it is silent ON PURPOSE.
  const silenced = page.locator("[data-live-slot]");
  await expect(eventSlot.or(block).or(silenced).first()).toBeAttached();

  if ((await silenced.count()) > 0) {
    const reason = await silenced.getAttribute("data-live-slot");
    return `el hueco se calla a propósito (${reason}): lo manda events.live_video_id, no UFC TV`;
  }
  if ((await eventSlot.count()) > 0) {
    return "el próximo evento tiene live_video_id a mano: manda la columna, no UFC TV";
  }
  await expect(
    block,
    "UFC TV no está en bucle: ¿el server se arrancó sin UFC_TV_FIXTURE=loop?",
  ).toHaveAttribute("data-ufc-tv", "loop");
  return null;
}

export async function fakeYouTubeEmbeds(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.route("https://www.youtube-nocookie.com/**", (route) => {
    const url = route.request().url();
    if (!url.startsWith("https://www.youtube-nocookie.com/embed/")) return route.abort();
    requested.push(url);
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: YOUTUBE_EMBED_STUB_HTML,
    });
  });
  return requested;
}

/**
 * pc-orden (8-dic-2026): on the phone (< 768 px) the full figures of a fight
 * page are folded behind «Ver las tablas». Open every fold as a reader would;
 * clicked before hydration the button does nothing, so retry until it opens.
 */
export async function openFoldsOnPhone(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1280) >= 768) return;
  const toggles = page.locator("[data-fold-toggle]");
  await expect(toggles.first()).toBeVisible();
  for (const toggle of await toggles.all()) {
    await expect(async () => {
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 1500 });
    }).toPass({ timeout: 15_000 });
  }
}
