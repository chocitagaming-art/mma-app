import { expect, test, type Page } from "@playwright/test";

// «Entonación» of the headlines written from the data (s22, tanda 4; the owner
// chose option B on 28-nov, final/v2/entonacion-titulares.html):
//   · the key figure of a headline (`.titular > b`) in red: --acc, the red as
//     text (--tally-hot on black, #c4070d on a light themed band; over the
//     cage photo too, with a dark veil behind the headline), one or two per
//     headline at most;
//   · a figure about belts or champions in gold (`b.t-belt`, said in the
//     markup by the generator, never guessed from the text);
//   · a figure that only frames another one (`b.t-plain`, «de los 6») in ink;
//   · the figures of the lede (`.titular small b`) in white (ink) and bold;
//   · no green and no arrows.
// Before this, every figure was the headline's own ink (white on the bands).
// The pixel contrast of these figures over the cage photo is measured in
// jaula-contraste.spec.ts; here, the computed colours and the themed band.

const RED_ON_AIR = "rgb(255, 79, 86)"; // --tally-hot
// On the cage PHOTO bands (.jaula) the figures are the mock-up's red too
// (until the review of 29-nov they were a lighter red, --tally-glow #ff7a7f,
// not approved by the owner and still short on the lit top rail): what keeps
// 4.5:1 there is a dark veil behind the headline (jaula-contraste.spec.ts).
const RED_ON_PHOTO = RED_ON_AIR; // --tally-hot
const GOLD_ON_AIR = "rgb(244, 183, 64)"; // --gold
const INK_ON_AIR = "rgb(245, 243, 239)"; // --air-ink

type Fig = { text: string; color: string; weight: number; cls: string; titular: string };

async function figures(page: Page, selector: string): Promise<Fig[]> {
  return page.locator(selector).evaluateAll((nodes) =>
    nodes.map((n) => {
      const cs = getComputedStyle(n);
      return {
        text: n.textContent ?? "",
        color: cs.color,
        weight: Number(cs.fontWeight),
        cls: n.className,
        titular: (n.closest(".titular")?.textContent ?? "").slice(0, 90),
      };
    }),
  );
}

function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
    const s = Number(v) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Each headline of the page with how many of its figures are red. A figure
// is red unless it says otherwise: t-belt (gold), t-plain (ink), t-blue (the
// rival in a duel, d-7).
async function toneCounts(page: Page) {
  return page.locator(".titular").evaluateAll((nodes) =>
    nodes.map((t) => {
      const figs = [...t.querySelectorAll(":scope > b")];
      const reds = figs.filter((b) => !["t-belt", "t-plain", "t-blue"].some((tone) => b.classList.contains(tone)));
      const colors = [...t.querySelectorAll("b")].map((b) => getComputedStyle(b).color);
      return { text: (t.textContent ?? "").slice(0, 90), reds: reds.length, colors };
    }),
  );
}

// Every headline of the page: at most two red figures, and nothing green.
async function expectToneRules(page: Page, where: string) {
  const all = await toneCounts(page);
  for (const t of all) {
    expect.soft(t.reds, `${where}: «${t.text}» lleva más de dos cifras en rojo`).toBeLessThanOrEqual(2);
    for (const c of t.colors) {
      const [r, g, b] = (c.match(/\d+/g) ?? []).map(Number);
      expect.soft(g > r + 30 && g > b + 30, `${where}: «${t.text}» tiene una cifra verde (${c})`).toBe(false);
    }
  }
  // No arrows: nothing drawn before or after a figure.
  const arrows = await page.locator(".titular b").evaluateAll((nodes) =>
    nodes.filter((b) => {
      const before = getComputedStyle(b, "::before").content;
      const after = getComputedStyle(b, "::after").content;
      return (before !== "none" && before !== "normal") || (after !== "none" && after !== "normal");
    }).length,
  );
  expect.soft(arrows, `${where}: cifras con flecha`).toBe(0);
}

test.describe("entonación de los titulares (opción B)", () => {
  // d-7 «A + C»: in a duel the rival's figure is blue (`b.t-blue`, «y recibe
  // 3,05»). Blue is not red: it does not count towards the two red figures.
  test("una cifra t-blue no cuenta como roja", async ({ page }) => {
    await page.setContent('<p class="titular"><b>57 %</b> frente al <b class="t-blue">43 %</b></p>');
    const [headline] = await toneCounts(page);
    expect(headline.reds, `«${headline.text}»: la cifra azul cuenta como roja`).toBe(1);
  });

  test("/clasificacion: la cifra de la cabecera en rojo, la del libra por libra (cinturones) en oro, la entradilla en blanco y negrita", async ({
    page,
  }, testInfo) => {
    await page.goto("/clasificacion");
    const where = `/clasificacion (${testInfo.project.name})`;

    // Header (a cage band, on air in both themes).
    const head = await figures(page, ".lh .lh__t > b");
    expect(head.length, `${where}: la cabecera no tiene cifra`).toBeGreaterThanOrEqual(1);
    expect(head.length, `${where}: más de dos cifras en la cabecera`).toBeLessThanOrEqual(2);
    for (const f of head) expect.soft(f.color, `${where}: cabecera «${f.text}»`).toBe(RED_ON_PHOTO);

    const lede = await figures(page, ".lh .lh__t small b");
    const ledeText = (await page.locator(".lh .lh__t small").textContent()) ?? "";
    if (/\d/.test(ledeText)) expect(lede.length, `${where}: la entradilla tiene cifras y ninguna va en negrita`).toBeGreaterThan(0);
    for (const f of lede) {
      expect.soft(f.color, `${where}: entradilla «${f.text}»`).toBe(INK_ON_AIR);
      expect.soft(f.weight, `${where}: entradilla «${f.text}» en negrita`).toBeGreaterThanOrEqual(700);
    }

    // Pound for pound: the belts figure in gold, a framing figure in ink.
    const p4p = await figures(page, ".p4pband .titular > b");
    const belt = p4p.filter((f) => f.cls.includes("t-belt"));
    expect(belt.length, `${where}: el titular del libra por libra no marca la cifra de cinturones`).toBe(1);
    expect(belt[0].color, `${where}: libra por libra «${belt[0].titular}»`).toBe(GOLD_ON_AIR);
    for (const f of p4p.filter((x) => x.cls.includes("t-plain"))) {
      expect.soft(f.color, `${where}: «de los ${f.text}» en tinta`).toBe(INK_ON_AIR);
    }

    // The weight classes' headline («N aspirantes siguen invictos») sits on a
    // THEMED band: the theme's red (dark only since d-9, so --acc = --tally-hot),
    // and ≥ 4.5:1 on that band's real colour.
    const themed = await figures(page, ".divs .cl-group .titular > b");
    const bandBg = await page.locator(".divs").evaluate((n) => getComputedStyle(n).backgroundColor);
    for (const f of themed) {
      expect.soft(f.color, `${where}: invictos «${f.text}»`).toBe(RED_ON_AIR);
      const ratio = contrast(f.color, bandBg);
      expect.soft(ratio, `${where}: «${f.text}» ${f.color} sobre ${bandBg}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }

    await expectToneRules(page, where);
  });

  // UFC 48 (1009): Mir beat Sylvia in the 1st round, so the headline has a
  // figure («… en el 1.º asalto»), and the event is fixed history.
  test("/eventos/1009 (pasado): la cifra del titular en rojo", async ({ page }, testInfo) => {
    await page.goto("/eventos/1009");
    const where = `/eventos/1009 (${testInfo.project.name})`;
    const figs = await figures(page, ".rh .ev-titular > b");
    expect(figs.length, `${where}: el titular no tiene cifra`).toBe(1);
    expect(figs[0].color, `${where}: «${figs[0].titular}»`).toBe(RED_ON_PHOTO);
    await expectToneRules(page, where);
  });

  // The streak on the fighter page («2 victorias seguidas», the page's only XL
  // figure) is the key figure of its headline: red, like every other one (the
  // owner, 29-nov; until then it stayed ink, `t-plain`).
  test("/fighters/6493: la cifra de la racha va en rojo", async ({ page }, testInfo) => {
    await page.goto("/fighters/6493");
    const where = `/fighters/6493 (${testInfo.project.name})`;
    const figs = await figures(page, ".fh .racha-t > b");
    expect(figs.length, `${where}: la ficha no tiene racha`).toBe(1);
    expect(figs[0].cls, `${where}: la racha no debe ir en tinta`).not.toContain("t-plain");
    expect(figs[0].color, `${where}: racha «${figs[0].titular}»`).toBe(RED_ON_PHOTO);
  });
});
