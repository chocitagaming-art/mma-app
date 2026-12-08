import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { cabeceraFundida } from "@/lib/cabecera-fundida";

// [portada] (owner, 6-dic-2026, option 2 of directo-5-portada-movil.html): on fight
// night the phone showed five live signals on the first screen (the header strip,
// the bar's chip, the old pink banner, the ticker's dot and the hero's «Ver en
// directo»). The home carries the results ticker, so the header fuses like the
// fighter page («two strips, never three») and the pink banner is gone.

describe("cabeceraFundida", () => {
  it("the home and the fighter page fuse the header (they carry the ticker)", () => {
    expect(cabeceraFundida("/")).toBe(true);
    expect(cabeceraFundida("/fighters/123")).toBe(true);
    expect(cabeceraFundida("/fighters/123/")).toBe(true);
  });

  // Revisión [portada]: with no network the service worker answers «/» (the PWA's
  // start_url) with /offline's HTML, drawn WITH the strip. On the client
  // usePathname() still says «/», so the header fused there and React threw
  // #418 (hydration). The root layout knows the real page (x-pathname) and
  // hands it over as sinRed: /offline never fuses, whatever the URL says.
  it("the offline page never fuses, even when the worker serves it at «/»", () => {
    expect(cabeceraFundida("/", { sinRed: true })).toBe(false);
    expect(cabeceraFundida("/fighters/123", { sinRed: true })).toBe(false);
    expect(cabeceraFundida("/", { sinRed: false })).toBe(true);
  });

  it("pages without the ticker keep the strip", () => {
    for (const ruta of ["/fighters", "/eventos", "/eventos/1097", "/en-vivo", "/fights/14232", "/salon-de-la-fama"]) {
      expect(cabeceraFundida(ruta), ruta).toBe(false);
    }
  });
});

describe("the home has no pink live banner", () => {
  const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

  it("page.tsx does not mount <LiveBanner /> nor import it", () => {
    const page = leer("../app/(portada)/page.tsx");
    expect(page).not.toMatch(/LiveBanner/);
    expect(page).not.toMatch(/live-banner/);
  });

  it("the header reads its fused routes from cabecera-fundida", () => {
    expect(leer("../components/site-header.tsx")).toMatch(/cabeceraFundida\(pathname, \{ sinRed \}\)/);
  });
});
