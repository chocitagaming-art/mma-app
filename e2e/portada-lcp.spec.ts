import { expect, test, type Browser } from "@playwright/test";

// ── lcp-portada: el Largest Contentful Paint de la portada en un móvil lento ──
//
// s22, tanda 5 (revisión del 29-nov). El elemento LCP de la portada es la foto
// del pabellón, que es un FONDO CSS (.cara__fondo, var(--img-pabellon)): el
// navegador no la descubre hasta tener la hoja de estilos. ANTES nada la
// precargaba y la prioridad alta se la llevaban las fotos de los luchadores,
// que no son el LCP; las medidas eran tres pasadas a mano con Lighthouse
// (mediana local 5,1 s, una sola pasada se iba 1,5 s). AHORA home-hero.tsx la
// precarga con fetchpriority=high (la copia de móvil hasta 640 px) y esta
// prueba lo mide: Chromium a 390×844 (3x), CPU 4x más lenta y red de 1,6 Mbps
// con 150 ms de latencia (los mismos números que las medidas del 18-oct del
// hero viejo, DECISIONS), la MEDIANA de 5 cargas en frío.
//
// El umbral, 3.350 ms, es la línea base de PRODUCCIÓN medida con esta misma
// prueba el 29-nov-2026 (PLAYWRIGHT_BASE_URL=https://mmastatus.app, db87e9d,
// el hero viejo): mediana 3.352 ms (3.200, 3.300, 3.352, 3.380, 3.544). La
// portada nueva, en un build local con la precarga: mediana 2.492 ms (2.452,
// 2.484, 2.492, 2.500, 2.568). No puede quedar peor que lo que hay en producción.
//
// Sin red de fuera: las fotos de terceros (ufc.com) se sirven con un PNG de
// relleno y lo demás se corta; /api/live/now dice «sin velada». Así solo mide
// lo nuestro. Un solo proyecto: el contexto lo crea la prueba.

const UMBRAL_MS = Number(process.env.LCP_PORTADA_UMBRAL_MS || 3350);
const CARGAS = 5;

const PNG_RELLENO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

type Lcp = { ms: number; selector: string; url: string };

async function medirUnaCarga(browser: Browser, baseURL: string): Promise<Lcp> {
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
  });
  const page = await contexto.newPage();
  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL)) return route.continue();
    return peticion.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: PNG_RELLENO })
      : route.abort();
  });
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));

  const cdp = await contexto.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

  await page.goto(baseURL + "/", { waitUntil: "load", timeout: 60_000 });
  // The last LCP entry before any input: give late candidates a moment.
  await page.waitForTimeout(1500);
  const lcp = await page.evaluate(
    () =>
      new Promise<{ ms: number; selector: string; url: string }>((resolve) => {
        new PerformanceObserver((lista) => {
          const entradas = lista.getEntries() as (PerformanceEntry & { element?: Element | null; url?: string })[];
          const ultima = entradas[entradas.length - 1];
          const el = ultima?.element ?? null;
          resolve({
            ms: ultima ? ultima.startTime : -1,
            selector: el ? `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}` : "",
            url: ultima?.url ?? "",
          });
        }).observe({ type: "largest-contentful-paint", buffered: true });
      }),
  );
  await contexto.close();
  return lcp;
}

test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light" || browserName !== "chromium",
    "la prueba crea su propio contexto de móvil; CDP solo en Chromium: basta un proyecto",
  );
});

test("lcp-portada: a 390 px con CPU y red lentas, el LCP es el pabellón o una foto del hero y su mediana queda bajo el umbral", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(CARGAS * 60_000);
  const base = (baseURL ?? "http://localhost:3100").replace(/\/$/, "");
  const medidas: Lcp[] = [];
  for (let i = 0; i < CARGAS; i++) medidas.push(await medirUnaCarga(browser, base));

  const tiempos = medidas.map((m) => m.ms).sort((a, b) => a - b);
  const mediana = tiempos[Math.floor(tiempos.length / 2)];
  test.info().annotations.push({
    type: "lcp-portada",
    description: `mediana ${Math.round(mediana)} ms; cargas ${tiempos.map(Math.round).join(", ")}; elemento ${medidas[0].selector} ${medidas[0].url}`,
  });
  console.log(`lcp-portada en ${base}: mediana ${Math.round(mediana)} ms (${tiempos.map(Math.round).join(", ")})`);

  for (const m of medidas) {
    expect(m.ms, "no hubo ninguna entrada de LCP").toBeGreaterThan(0);
    // The arena (the .cara__fondo layer, its photo /hero/arena*) or a photo of the hero's corners.
    const esPabellon = m.selector.includes("cara__fondo") || /\/hero\/arena/.test(m.url);
    const esFotoDelHero = m.selector.startsWith("img") && /face-off|cara__ph|silhouette|fighters/.test(m.selector + m.url);
    expect(esPabellon || esFotoDelHero, `el elemento LCP es ${m.selector} (${m.url})`).toBe(true);
  }
  expect(mediana, `mediana del LCP de ${CARGAS} cargas`).toBeLessThanOrEqual(UMBRAL_MS);
});
