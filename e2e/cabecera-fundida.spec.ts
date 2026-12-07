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
