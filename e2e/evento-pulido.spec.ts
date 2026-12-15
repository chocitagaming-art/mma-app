import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// [v-3] Polish of /eventos/[id], 14-dic-2026: what only a browser can measure.
// Each check fails with the CSS of before. Which card is next changes every
// week, so it is taken from the list; a database without it skips.

// The PWA's service worker serves the old CSS: it would measure yesterday's page.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "each test sets its own viewport: one project is enough");
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
});

async function open(page: Page, href: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(href);
  await expect(page.locator(".evd.carga"), "loading.tsx still on screen").toHaveCount(0);
  await page.locator(".evd").first().waitFor();
}

/** The next card whose page has its face-off, its panel and rows still to be fought; null if there is none. */
async function nextCard(page: Page): Promise<string | null> {
  await page.goto("/eventos");
  // the page streams: read before it lands, the list is empty and the test would skip
  await page.locator("[data-event-row], [data-week]").first().waitFor();
  const hrefs = await page.locator('main a[href^="/eventos/"]').evaluateAll((links) => [
    ...new Set(links.map((a) => a.getAttribute("href") ?? "").filter((h) => /^\/eventos\/\d+$/.test(h))),
  ]);
  for (const href of hrefs.slice(0, 4)) {
    await open(page, href, 1440);
    await page.locator("footer").last().waitFor();
    await page.locator(".evd h1").first().waitFor();
    if ((await page.locator(".cara--evento .panel .rotulo").count()) > 0 && (await page.locator(".board--next .fr").count()) > 0) return href;
  }
  return null;
}

test("the next card at 390, 820 and 1440: panel on its axis, cage that fades, a square per corner, buttons", async ({ page }) => {
  test.setTimeout(120_000);
  const href = await nextCard(page);
  test.skip(href === null, "no upcoming card with a face-off in this database");

  for (const width of [390, 820, 1440]) {
    await open(page, href!, width);
    const m = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const mid = (r: { left: number; right: number }) => (r.left + r.right) / 2;
      const panel = box(".cara--evento .panel");
      const title = box(".cara--evento .panel .rotulo__t");
      const meta = box(".cara--evento .panel .rotulo__m");
      const square = (el: Element) => {
        const s = getComputedStyle(el, "::before");
        return { w: s.width, h: s.height, color: s.backgroundColor, content: s.content };
      };
      const token = (name: string) => {
        const probe = document.createElement("i");
        probe.style.color = `var(${name})`;
        document.querySelector(".evd")!.append(probe);
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      };
      const names = [...document.querySelectorAll(".board--next .fr__nm")];
      return {
        panelMid: mid(panel),
        headMid: mid({ left: Math.min(title.left, meta.left), right: Math.max(title.right, meta.right) }),
        gridBottom: box(".cara--evento .cara__grid--io").bottom,
        baseTop: box(".cara--evento .cara__base").top,
        red: square(document.querySelector(".board--next .fr__f--r .fr__nm")!),
        blue: square(document.querySelector(".board--next .fr__f--b .fr__nm")!),
        want: { red: token("--tally-fill"), blue: token("--blue-fill") },
        names: names.length,
        // the square outside its name, on each corner's outer side
        mirrored:
          getComputedStyle(document.querySelector(".board--next .fr__f--b .fr__nm")!).flexDirection === "row-reverse",
        btns: [...document.querySelectorAll(".ev-act__btns .btn")].map((b) => b.getBoundingClientRect().width),
        btnsBox: document.querySelector(".ev-act__btns")?.getBoundingClientRect().width ?? 0,
      };
    });
    expect(Math.abs(m.headMid - m.panelMid), `[juez-6] «Próxima velada» and its date, centred at ${width}`).toBeLessThanOrEqual(3);
    expect(m.gridBottom - m.baseTop, `[juez-7] the ground starts behind the fighters at ${width}, not in a line under them`).toBeGreaterThan(100);
    expect(m.names, "both corners of every row").toBeGreaterThan(1);
    expect(m.red, `[ev-4] the red corner's square at ${width}`).toEqual({ w: "8px", h: "8px", color: m.want.red, content: '""' });
    expect(m.blue, `[ev-4] the blue corner's square at ${width}`).toEqual({ w: "8px", h: "8px", color: m.want.blue, content: '""' });
    expect(m.mirrored, "mirrored in the blue corner").toBe(true);
    if (width === 390) {
      expect(m.btns.length).toBeGreaterThan(0);
      for (const w of m.btns) expect(Math.abs(w - m.btnsBox), "[juez-16] a button as wide as the column").toBeLessThanOrEqual(1);
    }
    await expectNoHorizontalOverflow(page, `${href} at ${width}`);
  }
});

// 1100 (Prochazka vs. Stirling, 21-nov-2026): odds that wrap and odds that fit, at every width.
const PAST = "/eventos/1100";

// The home's «Resultados» has the same rows with its own CSS (15-dic: the judge found the dot still loose there).
for (const [where, scope] of [[PAST, ".evd"], ["/", ".hres"]] as const) test(`${where}: the odds that drop to a second line drop without their «·» (juez-10)`, async ({ page }) => {
  let wrapped = 0;
  let inline = 0;
  for (const width of [360, 390, 430, 1440]) {
    if (where === PAST) await open(page, where, width);
    else {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(where);
      await page.locator(".hres .fr__od").first().waitFor({ state: "attached" });
    }
    const rows = await page.evaluate((box) =>
      [...document.querySelectorAll(`${box} [data-testid="card-row"] .fr__f`)].flatMap((corner) => {
        const line = corner.querySelector(".fr__n small");
        const odds = line?.querySelector(".fr__od, i:last-child");
        if (!line || !odds || !/[+−]\d/.test(odds.textContent ?? "") || line.getBoundingClientRect().width === 0) return [];
        const record = odds.previousElementSibling!;
        const dot = line.querySelector(".fr__dot")?.getBoundingClientRect();
        const l = line.getBoundingClientRect();
        // the strip the clip-path leaves out, on the side the line starts from
        const cut = /(-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px/.exec(getComputedStyle(line).clipPath);
        const visible = { left: l.left + Number(cut?.[4] ?? 0), right: l.right - Number(cut?.[2] ?? 0) };
        const blue = corner.getAttribute("data-corner") === "blue";
        return [
          {
            who: corner.querySelector(".fr__nm")?.textContent ?? "?",
            wraps: odds.getBoundingClientRect().top > record.getBoundingClientRect().top + 4,
            blue,
            dotSeen: dot ? Math.min(dot.right, visible.right) - Math.max(dot.left, visible.left) > 1 : true,
          },
        ];
      }), scope,
    );
    for (const row of rows) {
      if (row.wraps) wrapped += 1;
      else inline += 1;
      // the blue corner's line ends at its right edge: the dot hangs from the record, cut there too
      expect(row.dotSeen, `${row.who} at ${width}: ${row.wraps ? "loose" : "missing"} «·»`).toBe(!row.wraps);
    }
  }
  test.skip(wrapped + inline === 0, `${where} has no odds in this database`);
  expect(wrapped, "some odds wrap: otherwise nothing was checked").toBeGreaterThan(0);
  expect(inline, "and some fit").toBeGreaterThan(0);
});
