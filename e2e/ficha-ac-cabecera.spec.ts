import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (T1, Op-AC-foco-y-esquinas §1): the header's streak opens with
// the «banda foco»: a flat plate (--air-plate, D5) with a 5 px rule on the
// left in the tone's colour and ONE protagonist figure. It stays the page's
// one .num-xl (D1), 120 px at 1440. The squares under it stay grey. D2: a
// losing streak keeps today's red. With no active streak, a band with no figure.
//
// Fighters read-only from the database on 11-dic-2026. Their streaks can move
// with their next fight, so the figure is checked against the band's own
// aria-label, not against a fixed number:
//   · 6493 Charles Oliveira: «2 victorias seguidas» (he fights on 12-dic);
//   · 260 Cynthia Calvillo: five UFC losses in a row;
//   · 6335 Tom Aspinall: his last UFC fight a no contest (no active streak);
//   · 263 Lucas Camacho: no UFC fight (the debutant of ficha-retransmision).

const RED = "rgb(255, 79, 86)"; // --tally-hot
const PLATE = "rgb(26, 26, 32)"; // --air-plate
const INK = "rgb(245, 243, 239)"; // --air-ink
const INK_2 = "rgb(194, 190, 183)"; // --air-ink-2

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "la banda de la cabecera: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
}

async function bandStyle(page: Page) {
  return page.locator(".fh .foco-cifra").evaluate((band) => {
    const s = getComputedStyle(band);
    return {
      ruleWidth: s.borderLeftWidth,
      ruleStyle: s.borderLeftStyle,
      ruleColor: s.borderLeftColor,
      background: s.backgroundColor,
      backgroundImage: s.backgroundImage,
    };
  });
}

test("Oliveira: la racha abre con una banda foco roja y una sola cifra, la XL de la página", async ({ page }) => {
  await open(page, "/fighters/6493");
  const band = page.locator(".fh .foco-cifra");
  await expect(band, "una sola banda en la cabecera").toHaveCount(1);
  await expect(page.locator(".fh__side > .foco-cifra:first-child"), "la banda abre la columna").toHaveCount(1);

  const style = await bandStyle(page);
  expect(style.ruleWidth).toBe("5px");
  expect(style.ruleStyle).toBe("solid");
  expect(style.ruleColor, "filete rojo (--tally-hot)").toBe(RED);
  expect(style.background, "placa lisa (--air-plate)").toBe(PLATE);
  expect(style.backgroundImage, "sin degradado (D5)").toBe("none");

  // the figure: the direct child of h2.racha-t, the page's one .num-xl, red
  const figure = band.locator("h2.titular.racha-t > b.num-xl");
  await expect(figure).toHaveCount(1);
  const label = (await band.locator("h2").getAttribute("aria-label")) ?? "";
  await expect(figure).toHaveText(label.split(" ")[0]);
  expect(Number(label.split(" ")[0])).toBeGreaterThan(0);
  expect(await figure.evaluate((b) => getComputedStyle(b).color)).toBe(RED);
  await expect(page.locator(".num-xl"), "una sola cifra XL en la página").toHaveCount(1);
  await expect(band.locator("b"), "una sola cifra en la banda").toHaveCount(1);

  // the squares stay grey (no red, no blue)
  const squares = await page.locator(".fh .racha .res").evaluateAll((marks) =>
    marks.map((m) => {
      const s = getComputedStyle(m);
      return `${s.backgroundColor} ${s.color}`;
    }),
  );
  expect(squares.length).toBeGreaterThan(0);
  for (const colours of squares) {
    expect(colours, "un cuadro de la racha se ha teñido").not.toMatch(/rgb\(210, 10, 10\)|rgb\(255, 79, 86\)|rgb\(90, 166, 245\)/);
    expect(colours, "un cuadro de la racha en blanco compite con la cifra").not.toContain(INK);
  }
  await expectNoHorizontalOverflow(page, "/fighters/6493");
});

test("Oliveira a 1440: la cifra mide 120 px, como en la maqueta, y la banda no se sale de su columna", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el tamaño de escritorio");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/fighters/6493");
  const figure = page.locator(".fh .foco-cifra .num-xl");
  expect(await figure.evaluate((b) => getComputedStyle(b).fontSize)).toBe("120px");
  const [band, side] = await Promise.all([
    page.locator(".fh .foco-cifra").boundingBox(),
    page.locator(".fh__side").boundingBox(),
  ]);
  expect(band!.x).toBeGreaterThanOrEqual(side!.x - 0.5);
  expect(band!.x + band!.width).toBeLessThanOrEqual(side!.x + side!.width + 0.5);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 1440");
});

test("a 390 la cifra mide 120 px, como en la maqueta, y nada desborda", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "el tamaño de móvil");
  await open(page, "/fighters/6493");
  expect(await page.locator(".fh .foco-cifra .num-xl").evaluate((b) => getComputedStyle(b).fontSize)).toBe("120px");
  const band = await page.locator(".fh .foco-cifra").boundingBox();
  expect(band!.x + band!.width).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 390");
});

test("D2: una racha de derrotas lleva la misma banda roja de hoy", async ({ page }) => {
  await open(page, "/fighters/260");
  const band = page.locator(".fh .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band.locator("h2")).toHaveAttribute("aria-label", /^\d+ derrotas? (seguidas)?/);
  expect((await bandStyle(page)).ruleColor).toBe(RED);
  const figure = band.locator("h2.racha-t > b.num-xl");
  await expect(figure).toHaveCount(1);
  expect(await figure.evaluate((b) => getComputedStyle(b).color), "el color de hoy: el rojo").toBe(RED);
});

test("sin racha activa: la banda sale sin cifra, con su texto", async ({ page }) => {
  await open(page, "/fighters/6335");
  const band = page.locator(".fh .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveText("Sin racha activa");
  await expect(band.locator("b")).toHaveCount(0);
  expect((await bandStyle(page)).ruleColor, "filete en tinta, sin rojo").toBe(INK);
  await expect(page.locator(".num-xl")).toHaveCount(0);
});

test("debutante: la banda sin cifra dentro del estado vacío", async ({ page }) => {
  await open(page, "/fighters/263");
  const band = page.getByTestId("fighter-debutant").locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveText("Aún sin peleas en la UFC");
  await expect(band.locator("b")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "/fighters/263");
});

test("a 390 los botones van justo después del récord, antes del próximo combate y de la racha (orden de la maqueta)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "el orden del móvil");
  await open(page, "/fighters/6493");
  const [acts, side, rec] = await Promise.all([
    page.locator(".fh__acts").boundingBox(),
    page.locator(".fh__side").boundingBox(),
    page.locator(".fh .rec").boundingBox(),
  ]);
  expect(acts!.y, "los botones, por debajo del récord").toBeGreaterThanOrEqual(rec!.y + rec!.height - 0.5);
  expect(acts!.y + acts!.height, "los botones, antes de la racha y del próximo combate").toBeLessThanOrEqual(side!.y + 0.5);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 390");
});

test("«Última pelea»: el «·» entre el evento y la fecha nunca abre una línea él solo", async ({ page }) => {
  // Roque Conceição (6806): «Dana White's Contender Series: Season 10, Week 9»
  // fills the line at 1440 and the date wraps. The dot either stays at the end
  // of the event's line or, when the date starts its own, is clipped out.
  for (const url of ["/fighters/6806", "/fighters/6493"]) {
    for (const width of [390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      const ev = page.getByTestId("last-fight").locator(".lastf__ev");
      await expect(ev).toHaveCount(1);
      const m = await ev.evaluate((box) => {
        const dot = [...box.querySelectorAll('[aria-hidden="true"]')].find((n) => n.textContent?.trim() === "·");
        const b = box.getBoundingClientRect();
        const cs = getComputedStyle(box);
        const left = b.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        const d = dot?.getBoundingClientRect();
        return { found: !!dot, left, dotLeft: d?.left ?? 0, dotRight: d?.right ?? 0, overflow: cs.overflowX };
      });
      expect(m.found, `${url} a ${width}: el separador`).toBe(true);
      const clipped = m.dotRight <= m.left + 0.5 && m.overflow !== "visible";
      const startsLine = m.dotLeft <= m.left + 2;
      expect(!startsLine || clipped, `${url} a ${width}: el «·» abre la línea (x=${m.dotLeft}, caja ${m.left})`).toBe(true);
    }
  }
});

// «Última pelea», the owner's option B (13-dic): the rival's face on his blue
// plate (PlateFace, 112 px) with the result's mark on its bottom left corner.
// His warning, word for word: «cuidado con las líneas que parece que le corta
// el cuello»: the mark stays off the middle of the plate, where the head and
// the neck are, and under the line of the shoulders.
//   · 6493 Oliveira (a UFC bout) · 8638 Heath Herring (Rizin: rival with no
//     photo and no country) · 6335 Aspinall (no contest) · 9128 (draw) ·
//     6815 (Contender Series, a photo with its backdrop).
const LAST_FIGHTS = ["/fighters/6493", "/fighters/8638", "/fighters/6335", "/fighters/9128", "/fighters/6815"];
for (const url of LAST_FIGHTS) {
  test(`«Última pelea» de ${url}: la marca en la esquina de la placa, sin tocar la cara ni el cuello, y nada se sale`, async ({
    page,
  }) => {
    for (const width of [320, 390, 768, 901, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      const tile = page.getByTestId("last-fight");
      await tile.scrollIntoViewIfNeeded();
      const m = await tile.evaluate((box) => {
        const rect = (selector: string) => {
          const r = box.querySelector(selector)!.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const own = box.getBoundingClientRect();
        // the words, not the plate: a photo is wider than its plate and cut by it
        const out = [...box.querySelectorAll(".lastf__who *, .lastf__ev > *, .lastf__go")]
          .filter((el) => !el.matches(".lastf__sep"))
          .filter((el) => el.getBoundingClientRect().right > own.right + 0.5 || el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display === "block")
          .map((el) => el.className || el.tagName);
        return {
          plate: rect(".pf--blue"),
          mark: rect(".lastf__face .res"),
          label: rect(".lastf__k"),
          name: rect(".lastf__who b"),
          role: box.querySelector(".lastf__face .res")!.getAttribute("role"),
          spoken: box.querySelector(".lastf__face .res")!.getAttribute("aria-label"),
          when: [...box.querySelectorAll(".lastf__bits > span")].map((s) => s.textContent).find((t) => /^R\d/.test(t ?? "")),
          lines: [...box.querySelectorAll(".lastf__bits > span")]
            .filter((s) => /^R\d/.test(s.textContent ?? ""))
            .map((s) => {
              const range = document.createRange();
              range.selectNodeContents(s);
              return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
            }),
          out,
        };
      });
      const at = `${url} a ${width}`;
      expect(m.plate.height, `${at}: alto de la placa`).toBeCloseTo(width > 900 && width <= 1100 ? 84 : 112, 0);
      expect(m.mark.width, at).toBeCloseTo(30, 0);
      // head and neck: from 36 % of the plate's width on; the shoulders: its lower third
      expect(m.mark.right, `${at}: la marca pisa el cuello`).toBeLessThanOrEqual(m.plate.left + m.plate.width * 0.36);
      expect(m.mark.top, `${at}: la marca sube a la cara`).toBeGreaterThanOrEqual(m.plate.top + m.plate.height * 0.66);
      expect(m.role, at).toBe("img");
      expect(m.spoken, at).toMatch(/^(Victoria|Derrota|Empate|Sin resultado)$/);
      expect(m.label.bottom, `${at}: «Última pelea» va encima del nombre`).toBeLessThanOrEqual(m.name.top + 1);
      expect(m.when, `${at}: asalto y minuto con espacio duro`).toMatch(/^R\d\u00a0\d+:\d\d$/);
      expect(m.lines, `${at}: asalto y minuto en una línea`).toEqual([1]);
      expect(m.out, `${at}: algo se sale de la caja`).toEqual([]);
      await expectNoHorizontalOverflow(page, at);
    }
  });
}

// Revisión del 13-dic: «MURZAKANO» + «V» en «Última pelea» y «NURMAGOMEDO» + «V»
// en el titular. Cada palabra del nombre ocupa una sola línea, en todos los anchos.
for (const [url, selector] of [
  ["/fighters/6658", ".lastf__who b"], // Reyes: su último rival es Murzakanov
  ["/fighters/7582", ".fh__name"], // Nurmagomedov
]) {
  test(`${url}: ningún apellido se parte en dos líneas (${selector})`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "escritorio-dark", "recorre los anchos él mismo");
    await open(page, url);
    for (const width of [320, 360, 390, 768, 901, 960, 1024, 1100, 1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const broken = await page.locator(selector).first().evaluate((el) => {
        const out: string[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
            if (tops.size > 1) out.push(match[0]);
          }
        }
        return out;
      });
      expect(broken, `a ${width} px`).toEqual([]);
    }
  });
}

test("«Última pelea»: V roja llena, D azul hueca, empate y sin resultado neutras", async ({ page }) => {
  // 1256 (retired): a win · 260: a loss · 9128: a draw · 6335: a no contest
  const styles: Record<string, { background: string; color: string }> = {};
  for (const id of [1256, 260, 9128, 6335]) {
    await open(page, `/fighters/${id}`);
    const mark = page.locator(".lastf__face .res");
    styles[(await mark.textContent()) ?? "?"] = await mark.evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, color: s.color };
    });
  }
  expect(styles.V).toEqual({ background: "rgb(210, 10, 10)", color: "rgb(255, 255, 255)" });
  expect(styles.D).toEqual({ background: "rgb(8, 8, 10)", color: "rgb(90, 166, 245)" });
  for (const neutral of [styles.E, styles.NC]) expect(neutral).toEqual({ background: "rgb(8, 8, 10)", color: INK_2 });
});

// El dueño, 13-dic: la barra de arriba de la jaula parecía una línea que cruzaba la
// cara, y la sombra que se puso para taparla, un agujero negro. La barra ocupa del
// 12 al 20 % del alto de la foto: tiene que quedar por encima de la banda.
test("la barra de la jaula queda fuera de la cabecera, y no hay sombra detrás del luchador", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "recorre los anchos él mismo");
  for (const id of [6493, 6205]) {
    await open(page, `/fighters/${id}`);
    for (const width of [768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const { railBottom, shadow } = await page.locator(".fh").evaluate((band) => {
        const light = band.querySelector<HTMLElement>(".jaula__luz")!;
        const top = light.getBoundingClientRect().top - band.getBoundingClientRect().top;
        return {
          railBottom: top + (light.clientWidth * 941 * 0.2) / 1672,
          shadow: getComputedStyle(band.querySelector(".fh__photo")!, "::before").content,
        };
      });
      expect(railBottom, `${id} a ${width} px: la barra asoma`).toBeLessThanOrEqual(0);
      expect(shadow, "nada pintado detrás de la foto").toBe("none");
    }
  }
});

// Más de la mitad de las fichas tienen un último rival sin foto: su silueta, casi
// negra, tiene que caer ENTERA sobre la placa de color, no sobre el negro.
test("«Última pelea» sin foto del rival: la placa cubre toda la altura de la silueta", async ({ page }) => {
  await open(page, "/fighters/9160"); // Sundell: Aline Pereira, sin foto
  const face = page.locator(".lastf__pf");
  await expect(face.locator('img[src*="silhouette"]'), "el rival ya tiene foto: cambiar de ficha").toHaveCount(1);
  const top = await face.evaluate((el) => getComputedStyle(el, "::before").top);
  expect(top).toBe("0px");
});

test("de 901 a 1100 px la racha y «Próximo combate» no se salen de su columna", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "anchos de escritorio");
  // 6335 and 1256 always have five squares; whoever has a bout announced brings the plate too
  for (const url of ["/fighters/1256", "/fighters/6335", "/fighters/6205"]) {
    for (const width of [901, 910, 1024, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      const out = await page.locator(".fh__side").evaluate((side) => {
        const right = side.getBoundingClientRect().right;
        const plate = side.querySelector(".nx .plate");
        const nx = side.querySelector(".nx");
        return {
          squares: [...side.querySelectorAll(".racha li, .racha small")].filter((el) => el.getBoundingClientRect().right > right + 0.5).length,
          plate: plate && nx ? plate.getBoundingClientRect().right - nx.getBoundingClientRect().right : -1,
        };
      });
      expect(out.squares, `${url} a ${width}: cuadros fuera de la columna`).toBe(0);
      expect(out.plate, `${url} a ${width}: la placa se sale de su tarjeta`).toBeLessThanOrEqual(0);
    }
  }
});

// [cartel] option C: the next rival as a poster. No word may touch the rival's face.
test("«Próximo combate»: las palabras no pisan la cara del rival, de 320 a 1440", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos los pone la prueba");
  let seen = 0;
  for (const url of ["/fighters/6310", "/fighters/6205", "/fighters/7032"]) {
    await open(page, url);
    if ((await page.locator(".nx .cartel").count()) === 0) continue; // no bout announced any more
    seen++;
    for (const width of [320, 360, 390, 768, 901, 1024, 1180, 1181, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await page.locator(".nx").evaluate((nx) => {
        const img = nx.querySelector(".cartel img")!.getBoundingClientRect();
        // the head of an 8:5 bust: the middle third of its width, over the shoulders
        const head = { left: img.left + img.width * 0.36, right: img.right - img.width * 0.36, top: img.top, bottom: img.top + img.height * 0.7 };
        const box = nx.getBoundingClientRect();
        const words = [...nx.querySelectorAll(".plate, b, .nx__d, small, .nx__go")].map((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return { word: el.textContent, rects: [...r.getClientRects()] };
        });
        return {
          onFace: words.filter((w) => w.rects.some((r) => r.right > head.left && r.left < head.right && r.bottom > head.top && r.top < head.bottom)).map((w) => w.word),
          outside: words.filter((w) => w.rects.some((r) => r.right > box.right || r.bottom > box.bottom)).map((w) => w.word),
        };
      });
      expect.soft(m, `${url} a ${width}`).toEqual({ onFace: [], outside: [] });
    }
  }
  test.skip(seen === 0, "ninguno de los tres tiene combate anunciado");
});

test("en escritorio la foto no se amplía más que su columna, y la columna del nombre va centrada", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "la cabecera de escritorio");
  for (const url of ["/fighters/6205", "/fighters/6493"]) {
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      const photo = page.locator('.fh__frame[data-photo-kind="bio"] img');
      test.skip((await photo.count()) === 0, `${url} ya no lleva el recorte de ufc.com`);
      const m = await photo.evaluate((img) => {
        const box = (el: Element) => el.getBoundingClientRect();
        const stage = box(img.closest(".fh__in")!);
        return {
          photo: { width: box(img).width, height: box(img).height, bottom: box(img).bottom },
          floor: box(img.closest(".fh__frame")!).bottom,
          above: box(document.querySelector(".fh__id")!).top - stage.top,
          below: stage.bottom - box(document.querySelector(".fh__acts")!).bottom,
        };
      });
      const at = `${url} a ${width}`;
      // 460 × 700: taller than this and object-cover cuts an arm
      expect(m.photo.height, `${at}: la foto se amplía y se cortan los brazos`).toBeLessThanOrEqual((m.photo.width * 700) / 460 + 1);
      expect(Math.abs(m.photo.bottom - m.floor), `${at}: la foto no apoya en el suelo`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.above - m.below), `${at}: la columna del nombre no está centrada`).toBeLessThanOrEqual(2);
    }
  }
});
