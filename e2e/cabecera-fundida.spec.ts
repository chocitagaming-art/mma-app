import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// The FUSED header (.c1--fused: the home and the fighter page, the pages that carry
// the results ticker; lib/cabecera-fundida.ts). Two choices of the owner, 7-dic-2026
// (docs/experiments/2026-12-06-fallos-1105/index.html, «Nuevas (7-dic)»):
//
//   [b-raya] Its 3 px red line ran only as wide as the content (it was an inset
//   shadow on .c1__bar, which is a .wrap: 1280 px centred at 1440). In the mock-up
//   (directo-5-portada-movil.html, option 2) it goes from edge to edge.
//
//   [b-aviso-981] Between 981 and 1099 px the countdown badge of «En directo» was
//   hidden (no room beside the 3+3 menu) and the phone's chip only exists under
//   981: on the eve of a card (or days before it) the bar said nothing about it.
//   Now the badge hangs UNDER «En directo» there, taking no width from the menu.
//
// Both FAIL on the old code: the line measured 1280 of 1440 and the badge was
// display:none at 981, 1000 and 1099.

test.use({ serviceWorkers: "block" });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "each test sets its own widths: one project is enough");
});

const OLIVEIRA = "/fighters/6493";
const PAGINAS = ["/", OLIVEIRA];

const VISPERA = () => ({
  phase: "pre",
  live: false,
  eventId: 1097,
  eventName: "UFC 335: Prueba vs. Ensayo",
  daysUntil: 0,
  prelimsAt: new Date(Date.now() + 5 * 3600_000).toISOString(),
});
const CUENTA_ATRAS = () => ({
  phase: "none",
  live: false,
  eventId: 1097,
  eventName: "UFC 335: Prueba vs. Ensayo",
  daysUntil: 5,
  prelimsAt: new Date(Date.now() + (5 * 24 + 4) * 3600_000).toISOString(),
});

async function abrir(page: Page, url: string, payload: Record<string, unknown>, width: number) {
  await page.unroute("**/api/live/now");
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: payload }));
  await page.setViewportSize({ width, height: 800 });
  await page.goto(url);
  await esperarHidratacion(page);
  await expect(page.locator("header[data-site-header]")).toHaveClass(/(^|\s)c1--fused(\s|$)/);
}

/**
 * The header's red line: the widest box in it painting a 3 px inset shadow at its
 * top IN --tally-fill. The colour counts: .c1__bar always carries a transparent one
 * (its base rule), and a line that lost its colour must not pass for the red line.
 */
async function raya(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("header[data-site-header]")!;
    // --tally-fill as the browser writes a colour (rgb(210, 10, 10)), resolved here.
    const probe = document.createElement("i");
    probe.style.color = "var(--tally-fill)";
    header.appendChild(probe);
    const rojo = getComputedStyle(probe).color;
    probe.remove();
    let best: { left: number; right: number; top: number } | null = null;
    for (const el of [header, ...header.querySelectorAll("*")]) {
      if (!(el as HTMLElement).checkVisibility()) continue;
      const shadow = getComputedStyle(el).boxShadow;
      if (!/0px 3px 0px 0px inset/.test(shadow) || !shadow.startsWith(`${rojo} `)) continue;
      const r = el.getBoundingClientRect();
      if (!best || r.width > best.right - best.left) best = { left: r.left, right: r.right, top: r.top };
    }
    return { best, inner: document.documentElement.clientWidth };
  });
}

for (const url of PAGINAS) {
  test(`${url}: la raya roja de la barra fundida va de borde a borde (390, 1000, 1440)`, async ({ page }) => {
    for (const width of [390, 1000, 1440]) {
      await abrir(page, url, CUENTA_ATRAS(), width);
      const { best, inner } = await raya(page);
      expect(best, `${url} a ${width}: no hay raya roja`).not.toBeNull();
      expect(best!.top, `${url} a ${width}: la raya no está arriba del todo`).toBeLessThanOrEqual(0.5);
      expect(best!.left, `${url} a ${width}: la raya no empieza en el borde`).toBeLessThanOrEqual(0.5);
      expect(best!.right, `${url} a ${width}: la raya no llega al borde`).toBeGreaterThanOrEqual(inner - 0.5);
    }
  });
}

for (const url of PAGINAS) {
  test(`${url}: entre 981 y 1099 px la barra fundida avisa de la velada (víspera y cuenta atrás)`, async ({ page }) => {
    for (const [fase, payload] of [
      ["víspera", VISPERA],
      ["cuenta atrás", CUENTA_ATRAS],
    ] as const) {
      for (const width of [981, 1000, 1099]) {
        const donde = `${url}, ${fase}, a ${width}`;
        await abrir(page, url, payload(), width);
        const enDirecto = page.locator('header .hdr__nav a[href="/en-vivo"]');
        const aviso = enDirecto.locator(".c1__badge");
        await expect(aviso, `${donde}: no se ve el aviso`).toBeVisible();
        await expect(aviso).toHaveText(fase === "víspera" ? /^0d0[45]h$/ : /^5d0[34]h$/);
        const m = await page.evaluate(() => {
          const h = document.querySelector("header[data-site-header]")!;
          const box = (s: string) => h.querySelector(s)!.getBoundingClientRect();
          const bar = box("[data-header-row]");
          const badge = box('.hdr__nav a[href="/en-vivo"] .c1__badge');
          const logo = box(".logo-ac");
          const links = [...h.querySelectorAll<HTMLElement>(".hdr__nav--r > *")].map((e) => e.getBoundingClientRect());
          return {
            bar: { top: bar.top, bottom: bar.bottom },
            badge: { left: badge.left, right: badge.right, top: badge.top, bottom: badge.bottom },
            logoRight: logo.right,
            firstLeft: Math.min(...links.map((r) => r.left)),
            linkTops: [...h.querySelectorAll<HTMLElement>(".hdr__nav--r > a.nav-a")].map((e) =>
              Math.round(e.getBoundingClientRect().top),
            ),
            scrollW: document.documentElement.scrollWidth,
            inner: innerWidth,
          };
        });
        // It lives inside the bar, takes no width (the menu does not move onto the
        // logo) and the page does not scroll sideways.
        expect(m.badge.top, `${donde}: el aviso sale por arriba de la barra`).toBeGreaterThanOrEqual(m.bar.top);
        expect(m.badge.bottom, `${donde}: el aviso sale por debajo de la barra`).toBeLessThanOrEqual(m.bar.bottom);
        expect(m.firstLeft, `${donde}: el menú de la derecha pisa el logo`).toBeGreaterThanOrEqual(m.logoRight);
        expect(new Set(m.linkTops).size, `${donde}: los enlaces no están en una línea`).toBe(1);
        expect(m.scrollW, `${donde}: la página se desborda`).toBeLessThanOrEqual(m.inner);
      }
    }
  });
}

test("desde 1100 px el aviso sigue en línea junto a «En directo», como antes", async ({ page }) => {
  await abrir(page, "/", VISPERA(), 1440);
  const enDirecto = page.locator('header .hdr__nav a[href="/en-vivo"]');
  const aviso = enDirecto.locator(".c1__badge");
  await expect(aviso).toBeVisible();
  const [a, l] = await Promise.all([aviso.boundingBox(), enDirecto.boundingBox()]);
  // In line: vertically inside the label's row and to its right.
  expect(Math.abs(a!.y + a!.height / 2 - (l!.y + l!.height / 2))).toBeLessThanOrEqual(2);
});

// [e-raya] (owner, Ronda 3, 7-dic-2026): the red line from edge to edge on EVERY
// page, not only under the fused header. On a page with the strip (/eventos,
// /clasificacion) the strip's top border already ran edge to edge, but once you
// scroll the strip goes away and the line lived on .c1__bar, a .wrap: 60-1380 of
// 1440 on 7-dic. Measured on the pixels of the screen's top row (whatever paints
// the line), and the page must not scroll sideways.
const TODAS = ["/", "/eventos", "/clasificacion", OLIVEIRA];

/**
 * EVERY pixel of the screen's top row against the red (Codex review, R3: three x
 * let a red painted only at the edges and the middle pass): how many are off,
 * the first few with their colour, and how many were read.
 */
async function rayaEnPantalla(page: Page) {
  const clientW = await page.evaluate(() => document.documentElement.clientWidth);
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: clientW, height: 3 } });
  return page.evaluate(
    async ({ b64, w }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const header = document.querySelector("header[data-site-header]")!;
      const probe = document.createElement("i");
      probe.style.color = "var(--tally-fill)";
      header.appendChild(probe);
      const rojo = getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).map(Number);
      probe.remove();
      const fila = ctx.getImageData(0, 1, img.width, 1).data;
      const fuera: { x: number; color: number[] }[] = [];
      for (let x = 0; x < img.width; x += 1) {
        const color = [fila[x * 4], fila[x * 4 + 1], fila[x * 4 + 2]];
        if (Math.max(...color.map((c, k) => Math.abs(c - rojo[k]))) > 12) {
          fuera.push({ x: Math.round((x * w) / img.width), color });
        }
      }
      return {
        rojo,
        leidos: img.width,
        fuera: fuera.length,
        primeros: fuera.slice(0, 5),
        clientW: document.documentElement.clientWidth,
        scrollW: document.documentElement.scrollWidth,
        compact: header.getAttribute("data-compact"),
      };
    },
    { b64: png.toString("base64"), w: clientW },
  );
}

for (const url of TODAS) {
  test(`e-raya ${url}: la raya roja toca los dos bordes de la ventana, arriba y al bajar (390, 1000, 1440)`, async ({
    page,
  }) => {
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: CUENTA_ATRAS() }));
    for (const width of [390, 1000, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await esperarHidratacion(page);
      for (const bajando of [false, true]) {
        const donde = `${url} a ${width}${bajando ? ", al bajar" : ", arriba"}`;
        if (bajando) {
          await page.evaluate(() => window.scrollTo(0, 400));
          await expect(page.locator('header[data-site-header][data-compact="true"]'), `${donde}: no se pliega`).toHaveCount(1);
        }
        await page.waitForTimeout(300);
        const m = await rayaEnPantalla(page);
        expect(m.leidos, `${donde}: no se ha leído la fila entera`).toBeGreaterThanOrEqual(m.clientW);
        const muestra = m.primeros.map((p) => `x=${p.x}: ${p.color}`).join("; ");
        expect(m.fuera, `${donde}: la primera fila no es la raya roja de borde a borde (${muestra}, rojo ${m.rojo})`).toBe(0);
        expect(m.scrollW, `${donde}: la página se desborda`).toBe(m.clientW);
      }
    }
  });
}
