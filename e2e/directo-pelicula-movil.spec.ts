import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds } from "./helpers";

// d-15 (4-dic) · the film's score line on the phone (/en-vivo, LiveFilm part="strip").
//
// Before: retransmision.css's /fights rules for .film__now/__sd/__av/__nm were not
// scoped, so on /en-vivo the 399 px rule hid BOTH faces of the live strip, the 3 px
// border-bottom doubled the faces' own rule (an ::after), and «Daniyalbekov» came out
// as «DANIYAL…». Now those rules hang from :where(.pelea-film), and at ≤ 600 px each
// corner of the strip's score line is a small grid: the surname on top across its half,
// under it face + mark + figure, the clock between the two figures.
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
  await expect(page.locator(".dir .fstrip .film__now"), "«combate» sin la tira de la película").toHaveCount(1);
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

test("d-15 · las dos caras de la tira se ven en el móvil", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of PHONE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const faces = await settled(() =>
      page.locator(".dir .fstrip .film__now .film__av").evaluateAll((els) => {
        const viewport = document.documentElement.clientWidth;
        return els.map((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            display: cs.display,
            visibility: cs.visibility,
            width: Math.round(r.width * 10) / 10,
            height: Math.round(r.height * 10) / 10,
            inWindow: r.left >= -0.5 && r.right <= viewport + 0.5,
            borderBottom: cs.borderBottomWidth,
          };
        });
      }),
    );
    expect(faces, `${width} px: la tira no tiene las dos caras`).toHaveLength(2);
    faces.forEach((face, i) => {
      const label = `${width} px, cara ${i === 0 ? "roja" : "azul"}`;
      expect(face.display, `${label}: está oculta (display:none)`).not.toBe("none");
      expect(face.visibility, `${label}: está oculta (visibility)`).toBe("visible");
      // the bust's plate (.pf) is 1.02 times as wide as it is tall
      expect(Math.abs(face.width - 32 * 1.02), `${label}: mide ${face.width} px de ancho, no 32 × 1,02`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(face.height - 32), `${label}: mide ${face.height} px de alto, no 32`).toBeLessThanOrEqual(0.5);
      expect(face.inWindow, `${label}: se sale de la ventana`).toBe(true);
      // nothing is drawn over the bust: no rule at its foot (owner, 13-dic)
      expect(face.borderBottom, `${label}: lleva una raya al pie del busto`).toBe("0px");
    });
  }
});

test("d-15 · el apellido sale entero, sin «…»", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of PHONE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const names = await settled(() =>
      page.locator(".dir .fstrip .film__nm").evaluateAll((els) =>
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
          const els = [...document.querySelectorAll(".dir .fstrip .film__nm")] as HTMLElement[];
          const now = document.querySelector(".dir .fstrip .film__now") as HTMLElement;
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
        const strip = document.querySelector(".dir .fstrip .film__now") as HTMLElement;
        const undo: (() => void)[] = [];
        const put = (el: Element, text: string) => {
          const node = el.firstChild as Text;
          const before = node.data;
          node.data = text;
          undo.push(() => {
            node.data = before;
          });
        };
        const names = [...strip.querySelectorAll(".film__nm")];
        const nums = [...strip.querySelectorAll(".num")];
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
        const clock = strip.querySelector(".film__clk") as HTMLElement;
        const c = clock.getBoundingClientRect();
        // the figures and the surnames by their text (their grid cells stretch to the middle);
        // the faces by their box
        const pieces = [
          ...nums.map((el) => ({ what: `cifra «${el.textContent}»`, box: textBox(el) })),
          ...names.map((el) => ({ what: `apellido «${el.textContent}»`, box: textBox(el) })),
          ...[...strip.querySelectorAll(".film__av")].map((el, i) => ({
            what: `cara ${i === 0 ? "roja" : "azul"}`,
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

test("d-15 · por encima de 600 px el marcador sigue en una fila", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await openCombate(page, context, baseURL);
  for (const width of [768, 1280] as const) {
    await page.setViewportSize({ width, height: 900 });
    const m = await settled(() =>
      page.evaluate(() => {
        const now = document.querySelector(".dir .datos__b .film__now") as HTMLElement | null;
        const strip = document.querySelector(".dir .fstrip") as HTMLElement | null;
        return {
          found: now != null,
          display: now ? getComputedStyle(now).display : null,
          stripDisplay: strip ? getComputedStyle(strip).display : null,
          faces: now
            ? [...now.querySelectorAll(".film__av")].map((el) => {
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return {
                  shown: cs.display !== "none" && cs.visibility === "visible" && el.getClientRects().length > 0,
                  width: Math.round(r.width * 10) / 10,
                  height: Math.round(r.height * 10) / 10,
                  borderBottom: cs.borderBottomWidth,
                };
              })
            : [],
        };
      }),
    );
    expect(m.found, `${width} px: no está la película de «Combate a combate»`).toBe(true);
    expect(m.display, `${width} px: el marcador de la película no es una fila (flex)`).toBe("flex");
    expect(m.stripDisplay, `${width} px: la tira del móvil se ve también aquí`).toBe("none");
    expect(m.faces, `${width} px: la película no tiene las dos caras`).toHaveLength(2);
    m.faces.forEach((face, i) => {
      const label = `${width} px, cara ${i === 0 ? "roja" : "azul"}`;
      expect(face.shown, `${label}: no se ve`).toBe(true);
      // the bust's plate (.pf) is 1.02 times as wide as it is tall
      expect(Math.abs(face.width - 40 * 1.02), `${label}: mide ${face.width} px de ancho, no 40 × 1,02`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(face.height - 40), `${label}: mide ${face.height} px de alto, no 40`).toBeLessThanOrEqual(0.5);
      expect(face.borderBottom, `${label}: lleva una raya al pie del busto`).toBe("0px");
    });
  }
});

// d-14 replaced the old film of /fights (FightTimeline, .film__now) with fight-film.tsx
// (.pfilm__now), which takes d-15's phone layout: both faces show at every width, also
// under 400 px. The old 399 px rule (scoped to :where(.pelea-film)) has nothing left to
// hide. 14232 (Sousa vs Miranda) is the fight of the mock-up and one of the few with a
// film; it is read from the database: if it ever loses its film the test goes red saying
// so, it does not skip.
test("d-15 · /fights: la película de la ficha (d-14) enseña las dos caras a 390 y 430", async ({ page }) => {
  test.setTimeout(90_000);
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.goto("/fights/14232");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(
    page.locator(".pfilm__now .pfilm__av"),
    "/fights/14232 ya no tiene la película (FightFilm): esta prueba no mediría nada",
  ).toHaveCount(2);
  await expect(page.locator(".pelea-film .film__now"), "vuelve a salir la película vieja en /fights").toHaveCount(0);
  for (const width of [390, 430] as const) {
    await page.setViewportSize({ width, height: 900 });
    const displays = await settled(() =>
      page.locator(".pfilm__now .pfilm__av").evaluateAll((els) => els.map((el) => getComputedStyle(el).display)),
    );
    expect(displays, `${width} px: falta una cara en el marcador de la película de /fights`).toEqual(["block", "block"]);
  }
});
