import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// d-15 (4-dic) · the film's score line on the phone (/en-vivo, LiveFilm part="strip").
//
// Since 31-dic-2026 the film is the one of /fights/[id] (.pfilm): the surname on top across its
// half and, under it, mark + figure, the clock between the two figures. No faces in the score
// line: the two fighters stand whole in the cage right below.
//
// The night is the canned 1100 (EN_VIVO_FIXTURE=1 on the server + the `en_vivo_fixture`
// cookie, src/lib/__fixtures__/en-vivo-estados.ts), state «combate»: the focus is 18724,
// Topuria vs Luna, with ESPN samples, so the strip is there. Every /en-vivo test FAILS,
// it does not skip, when the page is not canned ([data-en-vivo-fixture] missing), as
// directo-estados and directo-sin-recarga: a green that measured the real /en-vivo of a
// Tuesday would be a lie.
//
// Long surnames are put into the names' own text nodes (React keeps its nodes) and put
// back in the same evaluate, as directo-estados does with the duel's names.
//
// One project only: the widths are set by hand with setViewportSize.

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
});

async function openCombate(page: Page, context: BrowserContext, baseURL: string | undefined): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "combate", domain: host, path: "/" }]);
  await fakeYouTubeEmbeds(page);
  await page.goto("/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="combate"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió «combate»: esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".dir .fstrip .pfilm__now"), "«combate» sin la tira de la película").toHaveCount(1);
}

/** The same reading twice in a row, 150 ms apart (after a resize, a media query may re-render). */
async function settled<T>(read: () => Promise<T>): Promise<T> {
  let last = JSON.stringify(await read());
  for (let tries = 0; tries < 20; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const value = await read();
    const now = JSON.stringify(value);
    if (now === last) return value;
    last = now;
  }
  throw new Error(`no se estabiliza: ${last}`);
}

const PHONE_WIDTHS = [320, 360, 390, 430, 480, 600] as const;

// The longest surnames the strip must hold: red's, blue's.
const LONG_PAIRS = [
  ["Daniyalbekov", "Gnizditskiy"],
  ["Hernández-Rodríguez", "Nurmagomedov"],
  ["Magomedsharipov", "Topuria"],
] as const;
// One line from 320 px for every one of these; «Hernández-Rodríguez» may take two.
const TWO_LINES_OK = new Set(["Hernández-Rodríguez"]);

test("los dos luchadores de la tira salen enteros en el móvil: ni cabeza ni pies cortados", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of PHONE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator(".dir .fstrip .pfilm__stage").scrollIntoViewIfNeeded();
    const m = await settled(() =>
      page.evaluate(() => {
        const stage = document.querySelector(".dir .fstrip .pfilm__stage")!.getBoundingClientRect();
        return {
          players: [...document.querySelectorAll(".dir .pfilm__player")].filter((el) => el.getClientRects().length > 0).length,
          men: [...document.querySelectorAll(".dir .fstrip .pfilm__man")].map((el) => {
            const figure = el.querySelector("img, svg");
            const fig = (figure ?? document.createElement("i")).getBoundingClientRect();
            return {
              // no figure, a photo that did not load or a hidden one measure 0
              height:
                figure && getComputedStyle(figure).visibility === "visible" && (!(figure instanceof HTMLImageElement) || figure.naturalWidth > 0)
                  ? Math.round(fig.height)
                  : 0,
              head: fig.top >= stage.top - 0.5,
              feet: fig.bottom <= stage.bottom + 0.5,
              sides: fig.left >= stage.left - 0.5 && fig.right <= stage.right + 0.5,
            };
          }),
        };
      }),
    );
    expect(m.players, `${width} px: un solo reproductor a la vista`).toBe(1);
    expect(m.men, `${width} px: faltan luchadores`).toHaveLength(2);
    m.men.forEach((man, i) => {
      const label = `${width} px, ${i === 0 ? "rojo" : "azul"}`;
      // 80: a bust (no body photo) is as tall as its box is wide, 98 px at 320
      expect(man.height, `${label}: sin figura`).toBeGreaterThan(80);
      expect(man.head, `${label}: la cabeza se sale por arriba`).toBe(true);
      expect(man.feet, `${label}: los pies se salen por abajo`).toBe(true);
      expect(man.sides, `${label}: se sale por un lado`).toBe(true);
    });
  }
});

test("d-15 · el apellido sale entero, sin «…»", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of PHONE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const names = await settled(() =>
      page.locator(".dir .fstrip .pfilm__nm").evaluateAll((els) =>
        els.map((el) => {
          const cs = getComputedStyle(el);
          return {
            text: (el.textContent ?? "").trim(),
            whole: el.scrollWidth <= el.clientWidth + 0.5,
            ellipsis: cs.textOverflow === "ellipsis",
            fontSize: parseFloat(cs.fontSize),
          };
        }),
      ),
    );
    expect(
      names.map((n) => n.text),
      `${width} px: los apellidos de la tira no son los del combate de prueba`,
    ).toEqual(["Topuria", "Luna"]);
    for (const n of names) {
      const label = `${width} px, «${n.text}»`;
      expect(n.whole, `${label}: sale cortado`).toBe(true);
      expect(n.ellipsis, `${label}: lleva text-overflow: ellipsis`).toBe(false);
      expect(n.fontSize, `${label}: letra de ${n.fontSize} px, por debajo de 12`).toBeGreaterThanOrEqual(12);
    }
    await expectNoHorizontalOverflow(page, `/en-vivo «combate» a ${width} px`);
  }
});

test("d-15 · apellidos largos", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  await openCombate(page, context, baseURL);
  for (const width of [320, 360, 390, 430] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const pair of LONG_PAIRS) {
      const m = await settled(() =>
        page.evaluate((pair) => {
          const els = [...document.querySelectorAll(".dir .fstrip .pfilm__nm")] as HTMLElement[];
          const now = document.querySelector(".dir .fstrip .pfilm__now") as HTMLElement;
          const undo: (() => void)[] = [];
          els.forEach((el, i) => {
            const node = el.firstChild as Text;
            const before = node.data;
            node.data = pair[i];
            undo.push(() => {
              node.data = before;
            });
          });
          const textBox = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect();
          };
          const nowBox = now.getBoundingClientRect();
          const boxes = els.map(textBox);
          const out = {
            names: els.map((el, i) => {
              const cs = getComputedStyle(el);
              const fontSize = parseFloat(cs.fontSize);
              const parsed = parseFloat(cs.lineHeight);
              const line = Number.isFinite(parsed) ? parsed : fontSize * 1.2;
              const b = boxes[i];
              return {
                text: el.textContent ?? "",
                lines: Math.round((el.getBoundingClientRect().height / line) * 100) / 100,
                whole: el.scrollWidth <= el.clientWidth + 0.5,
                inStrip: b.left >= nowBox.left - 0.5 && b.right <= nowBox.right + 0.5,
                fontSize,
              };
            }),
            namesApart:
              boxes.length === 2 &&
              !(
                Math.min(boxes[0].right, boxes[1].right) - Math.max(boxes[0].left, boxes[1].left) > 0.5 &&
                Math.min(boxes[0].bottom, boxes[1].bottom) - Math.max(boxes[0].top, boxes[1].top) > 0.5
              ),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
          for (const back of undo.reverse()) back();
          return out;
        }, pair),
      );
      const label = `${width} px, «${pair[0]}» contra «${pair[1]}»`;
      expect(m.names, `${label}: la tira no tiene los dos apellidos`).toHaveLength(2);
      expect(m.overflow, `${label}: la página desborda de lado (${m.overflow} px)`).toBeLessThanOrEqual(1);
      expect(m.namesApart, `${label}: los dos apellidos se pisan`).toBe(true);
      for (const n of m.names) {
        const who = `${label}, «${n.text}»`;
        expect(n.whole, `${who}: sale cortado`).toBe(true);
        expect(n.inStrip, `${who}: se sale de la tira`).toBe(true);
        expect(n.fontSize, `${who}: letra de ${n.fontSize} px, por debajo de 12`).toBeGreaterThanOrEqual(12);
        // the element's height in line boxes: 1.2 tolerates the rounding of one line, 2.2 of two
        const max = TWO_LINES_OK.has(n.text) ? 2.2 : 1.2;
        expect(
          n.lines,
          `${who}: ocupa ${n.lines} líneas (${TWO_LINES_OK.has(n.text) ? "máximo dos" : "debe ser una"})`,
        ).toBeLessThanOrEqual(max);
      }
    }
  }
});

test("d-15 · el reloj no pisa cifras, caras ni apellidos", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  await page.setViewportSize({ width: 320, height: 900 });
  for (const pair of LONG_PAIRS) {
    const m = await settled(() =>
      page.evaluate((pair) => {
        const strip = document.querySelector(".dir .fstrip .pfilm__now") as HTMLElement;
        const undo: (() => void)[] = [];
        const put = (el: Element, text: string) => {
          const node = el.firstChild as Text;
          const before = node.data;
          node.data = text;
          undo.push(() => {
            node.data = before;
          });
        };
        const names = [...strip.querySelectorAll(".pfilm__nm")];
        const nums = [...strip.querySelectorAll(".pfilm__num")];
        names.forEach((el, i) => put(el, pair[i]));
        // three digits: the widest figure a fight's significant strikes reach
        nums.forEach((el) => put(el, "119"));
        const textBox = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        type Box = { left: number; right: number; top: number; bottom: number };
        const overlap = (a: Box, b: Box) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const clock = strip.querySelector(".pfilm__clk") as HTMLElement;
        const c = clock.getBoundingClientRect();
        // the figures and the surnames by their text (their grid cells stretch to the middle);
        // the faces by their box
        const pieces = [
          ...nums.map((el) => ({ what: `cifra «${el.textContent}»`, box: textBox(el) })),
          ...names.map((el) => ({ what: `apellido «${el.textContent}»`, box: textBox(el) })),
          ...[...strip.querySelectorAll(".pfilm__mk")].map((el, i) => ({
            what: `marca ${i === 0 ? "roja" : "azul"}`,
            box: el.getBoundingClientRect(),
          })),
        ];
        const out = {
          counts: { names: names.length, nums: nums.length, faces: pieces.length - names.length - nums.length },
          clock: (clock.textContent ?? "").trim(),
          clockSize: Math.round(c.width * c.height),
          over: pieces.filter((p) => overlap(c, p.box)).map((p) => p.what),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
        for (const back of undo.reverse()) back();
        return out;
      }, pair),
    );
    const label = `320 px, «${pair[0]}» contra «${pair[1]}», 119 a 119`;
    expect(m.counts, `${label}: faltan piezas en la tira`).toEqual({ names: 2, nums: 2, faces: 2 });
    expect(m.clockSize, `${label}: el reloj no tiene caja`).toBeGreaterThan(0);
    expect(m.over, `${label}: el reloj («${m.clock}») pisa esto`).toEqual([]);
    expect(m.overflow, `${label}: la página desborda de lado (${m.overflow} px)`).toBeLessThanOrEqual(1);
  }
});

// The judge of 31-dic: with 100 strikes or more the axis lost its first figure, and at 768 px the
// line ran over the blue fighter.
test("los números del eje salen enteros con tres cifras, y la gráfica no pisa a los luchadores", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of [320, 390, 600, 601, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const player = [...document.querySelectorAll(".dir .pfilm__player")].find((el) => el.getClientRects().length > 0)!;
        const box = (sel: string) => player.querySelector(sel)!.getBoundingClientRect();
        const stage = box(".pfilm__stage");
        const plot = box(".pfilm__plot");
        // the figure as painted: the photo is «contain» inside a wider, transparent box
        const body = (sel: string) => {
          const man = player.querySelector(sel)!;
          const img = (man.matches("img") ? man : man.querySelector("img")) as HTMLImageElement;
          const r = img.getBoundingClientRect();
          const w = Math.min(r.width, (r.height * img.naturalWidth) / img.naturalHeight);
          const mid = (r.left + r.right) / 2;
          return { left: mid - w / 2, right: mid + w / 2, bottom: r.bottom, loaded: img.naturalWidth > 0 };
        };
        const red = body(".pfilm__man--r");
        const blue = body(".pfilm__man--b");
        const ticks = [...player.querySelectorAll(".pfilm__tick b")];
        ticks.forEach((el) => ((el.firstChild as Text).data = "200"));
        return {
          cut: ticks.filter((el) => el.getBoundingClientRect().left < stage.left).length,
          ticks: ticks.length,
          loaded: red.loaded && blue.loaded,
          // side by side (8 px: half of the last mark), or the chart under the figures (phone)
          clear: plot.top >= Math.max(red.bottom, blue.bottom) - 60 || (plot.right + 8 <= blue.left && plot.left >= red.right),
        };
      }),
    );
    expect(m.loaded, `${width} px: las fotos no han cargado`).toBe(true);
    expect(m.ticks, `${width} px: sin números en el eje`).toBeGreaterThan(1);
    expect(m.cut, `${width} px: números del eje cortados`).toBe(0);
    expect(m.clear, `${width} px: la gráfica pisa a un luchador`).toBe(true);
  }
});

// 31-dic: the rule lost to Tailwind's utilities and two framed squares floated over the cage.
test("sin foto de cuerpo sale el busto sobre la jaula, sin recuadro", async ({ page, context, baseURL }) => {
  await openCombate(page, context, baseURL);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const player = [...document.querySelectorAll(".dir .pfilm__player")].find((el) => el.getClientRects().length > 0)!;
        return [...player.querySelectorAll<HTMLElement>('.pfilm__fig[data-photo-kind="headshot"]')].map((fig) => {
          const frame = fig.querySelector('[data-testid="face-off-photo"] > div')!;
          const s = getComputedStyle(frame);
          return {
            border: s.borderTopWidth,
            back: s.backgroundColor,
            fills: Math.abs(frame.clientWidth - fig.clientWidth) <= 1,
          };
        });
      }),
    );
    test.skip(m.length === 0, "los dos tienen foto de cuerpo en este entorno");
    for (const bust of m) expect(bust, `${width} px`).toEqual({ border: "0px", back: "rgba(0, 0, 0, 0)", fills: true });
  }
});

test("en el ordenador la película ocupa todo el ancho y va antes que la tabla", async ({ page, context, baseURL }) => {
  await openCombate(page, context, baseURL);
  for (const width of [901, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const film = box(".dir .datos__b");
        return {
          first: film.bottom <= box(".dir .datos__a").top,
          gap: Math.abs(film.width - box(".dir .datos__g").width),
          // shown before the table but after it in the page: fine only while nothing there takes the focus
          stops: document.querySelectorAll(".dir .datos__a :is(a, button, input, [tabindex])").length,
        };
      }),
    );
    expect(m, `${width} px`).toEqual({ first: true, gap: 0, stops: 0 });
  }
});

test("por encima de 600 px la película va en «Combate a combate» y la tira no se ve", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of [601, 768, 1280] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".dir .fstrip"), `${width} px: la tira del móvil se ve también aquí`).toBeHidden();
    await expect(page.locator(".dir .datos__b .pfilm__player"), `${width} px`).toBeVisible();
    await expectNoHorizontalOverflow(page, `/en-vivo «combate» a ${width} px`);
  }
});
