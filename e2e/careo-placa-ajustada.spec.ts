import { expect, test, type Page } from "@playwright/test";

import { combateAnunciado, type CombateAnunciado } from "./combate-anunciado";

// e-placa (the owner, 7-dic-2026): under each name of the face-off, the dark
// data plate («Brasil / 37-11-0») stretched to the whole corner column on the
// phone: a lot of black box around two short lines. It must hug its text, on
// the phone and on the desktop, in every face-off (fight, matchup, fighter page).
//
// What is measured: the plate's content box (its width minus its padding)
// against the span of the text it really paints (a Range over its contents:
// what is display:none paints nothing). A few px of slack for rounding.

const SLACK_PX = 3;
const WIDTHS = [360, 390, 768, 1000, 1100, 1280, 1366, 1440, 1920];

type Caso = { url: string | ((a: CombateAnunciado) => string); que: string };

const CASOS: Caso[] = [
  { url: "/", que: "portada" },
  { url: "/fights/14232", que: "pelea terminada" },
  { url: (a) => `/fights/${a.fightId}`, que: "pelea por disputar" },
  { url: "/enfrentamiento?red=7090&blue=6914", que: "enfrentamiento" },
  { url: (a) => `/fighters/${a.redId}`, que: "ficha con próximo combate" },
];

type Medida = { corner: string; box: number; text: number };

async function medir(page: Page): Promise<Medida[]> {
  return page.$$eval("[data-face-off-corner] .l3__sub", (subs) =>
    subs.map((sub) => {
      const el = sub as HTMLElement;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const range = document.createRange();
      range.selectNodeContents(el);
      // Text lines AND the painted leaves (the flag): a Range skips the flag's <img>. Only leaves:
      // a stretched wrapper (the old `.pais{flex-basis:100%}`) would hide the very bug measured.
      const leaves = [...el.querySelectorAll("*")].filter((n) => n.childElementCount === 0);
      const rects = [...range.getClientRects(), ...leaves.map((n) => n.getBoundingClientRect())].filter(
        (r) => r.width > 0,
      );
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      const corner = el.closest("[data-face-off-corner]")?.getAttribute("data-face-off-corner") ?? "?";
      return { corner, box: Math.round(box * 10) / 10, text: Math.round((right - left) * 10) / 10 };
    }),
  );
}

for (const width of WIDTHS) {
  for (const caso of CASOS) {
    test(`e-placa · la placa de datos abraza su texto · ${caso.que} · ${width} px`, async ({ page }) => {
      const url = typeof caso.url === "string" ? caso.url : caso.url(await combateAnunciado());
      await page.setViewportSize({ width, height: 900 });
      await page.goto(url);
      await page.locator("[data-face-off-corner] .l3__sub").first().waitFor();
      const medidas = await medir(page);
      expect(medidas.length, `${url}: sin placas de datos en el cara a cara`).toBeGreaterThan(0);
      for (const m of medidas) {
        expect(m.box, `${url} · ${m.corner}: caja ${m.box} px para ${m.text} px de texto`).toBeLessThanOrEqual(
          m.text + SLACK_PX,
        );
      }
    });
  }
}
