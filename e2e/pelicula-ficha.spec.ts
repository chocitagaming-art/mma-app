import { expect, test, type Locator, type Page } from "@playwright/test";

// «La película del combate» of /fights/[id], the one that plays ([crece-6],
// mock-up the owner picked on 31-dic-2026:
// docs/experiments/2026-12-31-pelicula-wow/index.html): fight-film.tsx (server)
// + fight-film-player.tsx (client). The unit tests prove the model
// (film-player.test.ts) and the markup; this proves what a reader gets in a
// real browser: it fits, the server's picture is already the final one, the
// button, the pointer and the keyboard move it, and reduced motion holds.
//
// Fixed ids, as pelea.spec.ts and reparto-agarre.spec.ts:
//   · 14940 Vera vs Jourdain (finished, KO R3 2:02, 3 knockdowns, 3 takedowns): the mock-up's.
//   · 14232 Sousa vs Miranda (finished, U-DEC, 3 rounds, with film AND grip).
//   · 3821 Dvalishvili vs O'Malley (finished, NO film: «la película del acta»).
// They depend on the real database: if one stops having what it needs, the
// test says so in its message instead of failing on a missing locator.
//
// 🪤 Never read the green of this spec through a pipe (| tail, | tee).

const MAQUETA = 14940;
const CON_PELICULA = 14232;
const SIN_PELICULA = 3821;

async function abrirFicha(page: Page, id: number) {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.goto(`/fights/${id}`);
  await expect(page.locator("#main-content")).toBeVisible();
  // Next streams the fight page: without walking it, the bands below are not
  // laid out and the locators do not find them (reparto-agarre.spec.ts).
  await page.evaluate(async () => {
    const paso = window.innerHeight;
    for (let y = 0; y < document.body.scrollHeight; y += paso) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

/** The film, on screen. */
async function pelicula(page: Page): Promise<Locator> {
  const figura = page.locator("#pelicula figure.pfilm");
  await expect(figura, "esta ficha ya no pinta la película (¿cambió la BD?)").toHaveCount(1);
  await figura.locator(".pfilm__ctl").scrollIntoViewIfNeeded();
  return figura;
}

/** Everything that has to be readable or whole, measured against its stage. */
const medir = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const fig = document.querySelector("#pelicula figure.pfilm")!;
    const stage = box(fig.querySelector(".pfilm__stage")!);
    const player = box(fig.querySelector(".pfilm__player")!);
    const visible = (el: Element) => el.getClientRects().length > 0;
    const texts = [...fig.querySelectorAll(".pfilm__plot b, .pfilm__pulse b, .pfilm__cap b, .pfilm__cap span, .pfilm__fin")].filter(visible);
    return {
      stage: { width: stage.width, height: stage.height },
      player: player.width,
      clock: (() => {
        const b = box(fig.querySelector(".pfilm__clk")!);
        return (b.left + b.right) / 2 - (player.left + player.right) / 2;
      })(),
      // the word of the finish has to fit in its block, not only the block in the bar
      finish: (() => {
        const fin = fig.querySelector(".pfilm__fin")!;
        const word = document.createRange();
        word.selectNodeContents(fin);
        return box(fin).width - word.getBoundingClientRect().width;
      })(),
      outside: texts
        .filter((el) => box(el).left < player.left - 1 || box(el).right > player.right + 1)
        .map((el) => el.textContent),
      small: texts.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => el.textContent),
      men: [...fig.querySelectorAll(".pfilm__man")].map((el) => ({ width: box(el).width, height: box(el).height })),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

const cifras = (figura: Locator) => figura.locator(".pfilm__num").allInnerTexts();

test.beforeEach(({}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith("escritorio"),
    "cada test pone sus anchos: basta el proyecto de escritorio, en claro y en oscuro",
  );
});

for (const id of [MAQUETA, CON_PELICULA]) {
  test(`e2e película ${id}: cabe entera de 320 a 1440 px, con los dos luchadores y letras de 12 px o más`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 900 });
    await abrirFicha(page, id);
    await pelicula(page);
    for (const width of [320, 360, 390, 640, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const que = `/fights/${id} a ${width} px`;
      const m = await medir(page);
      expect(m.outside, `${que}: textos que se salen`).toEqual([]);
      expect(m.finish, `${que}: el final no cabe en su bloque del pulso`).toBeGreaterThanOrEqual(2);
      expect(m.small, `${que}: letra de menos de 12 px`).toEqual([]);
      expect(m.stage.width, `${que}: la escena no ocupa su columna`).toBeCloseTo(m.player, 0);
      expect(Math.abs(m.clock), `${que}: el reloj no está en el centro`).toBeLessThanOrEqual(1.5);
      expect(m.men, `${que}: faltan los luchadores`).toHaveLength(2);
      for (const man of m.men) expect(Math.min(man.width, man.height), que).toBeGreaterThan(80);
      expect(m.overflow, `${que}: la página desborda de lado`).toBeLessThanOrEqual(1);
    }
  });
}

// The owner, 31-dic: on the phone the winner's head was cut, because whoever wins grows from the feet.
test("e2e película: a ninguno se le corta la cabeza en ningún momento, a ningún ancho", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const rango = figura.getByRole("slider", { name: "Momento del combate" });
  for (const width of [320, 390, 640, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const aire = await rango.evaluate(async (el) => {
      const input = el as HTMLInputElement;
      const stage = document.querySelector("#pelicula .pfilm__stage")!;
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      let min = Infinity;
      let heads = Infinity;
      const strikes = new Set<string>();
      for (let i = 0; i <= 60; i += 1) {
        set.call(input, String((Number(input.max) * i) / 60));
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const top = stage.getBoundingClientRect().top;
        const imgs = [...stage.querySelectorAll<HTMLImageElement>(".pfilm__man img")].filter((img) => img.naturalWidth > 0 && img.clientHeight > 0);
        heads = Math.min(heads, imgs.length);
        for (const img of imgs) min = Math.min(min, img.getBoundingClientRect().top - top);
        strikes.add(document.querySelector("#pelicula .pfilm__num")!.textContent ?? "");
      }
      return { min, heads, moments: strikes.size };
    });
    // without these two, a page with no pictures or a film that does not move would pass
    expect(aire.heads, `a ${width} px no están las dos fotos`).toBe(2);
    expect(aire.moments, `a ${width} px la película no se movió`).toBeGreaterThan(20);
    expect(aire.min, `a ${width} px la cabeza se sale por arriba`).toBeGreaterThanOrEqual(4);
  }
});

test("e2e película: no arranca sola; «Ver» la reproduce hasta el final con el KO, y se puede parar", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const boton = figura.locator(".pfilm__play");
  const placa = figura.locator(".pfilm__cap b");
  const final = await cifras(figura);

  // at rest: the final picture, and nothing moves by itself
  await expect(placa).toHaveText("KO, gana Vera");
  await page.waitForTimeout(600);
  expect(await cifras(figura), "se movió sin pulsar nada").toEqual(final);

  await boton.click();
  await expect(boton).toHaveText("Pausa");
  await expect.poll(async () => Number((await cifras(figura))[0]), { message: "al darle a Ver no vuelve al principio" }).toBeLessThan(10);
  await expect(placa, "la primera caída no saca su placa").toHaveText("Lo tumba", { timeout: 15_000 });
  const onda = await figura.locator(".pfilm__wave").first().evaluate((el) => {
    const css = getComputedStyle(el);
    return { trazo: parseFloat(css.borderTopWidth), transform: css.transform, ancho: el.getBoundingClientRect().width };
  });
  expect(onda, "la onda de la caída engorda al crecer").toMatchObject({ trazo: 3, transform: "none" });
  expect(onda.ancho).toBeGreaterThan(19);

  await boton.click();
  await expect(boton).toHaveText("Seguir");
  const parada = await cifras(figura);
  await page.waitForTimeout(400);
  expect(await cifras(figura), "en pausa sigue corriendo").toEqual(parada);

  await boton.click();
  await expect(boton).toHaveText("Ver otra vez", { timeout: 25_000 });
  await expect(placa).toHaveText("KO, gana Vera");
  expect(await cifras(figura)).toEqual(final);
});

test("e2e película: el pulso se arrastra con el ratón y el dedo deja bajar por la página", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const barra = figura.locator(".pfilm__bar");
  await expect(barra).toHaveCSS("touch-action", "pan-y");
  const caja = (await barra.boundingBox())!;
  const y = caja.y + caja.height / 2;
  const golpes = async () => Number((await cifras(figura))[0]);

  await page.mouse.move(caja.x + caja.width * 0.8, y);
  await page.mouse.down();
  await expect(figura.locator(".pfilm__play")).toHaveText("Seguir");
  const alto = await golpes();
  await page.mouse.move(caja.x + caja.width * 0.2, y, { steps: 5 });
  await expect.poll(golpes, { message: "al arrastrar hacia atrás no baja la cuenta" }).toBeLessThan(alto);
  // out of the bar by the left: the very start, never below
  await page.mouse.move(caja.x - 30, y);
  await expect.poll(golpes).toBe(0);
  await page.mouse.up();
  await page.mouse.move(caja.x + caja.width * 0.6, y);
  expect(await golpes(), "sin pulsar, pasar por encima no la mueve").toBe(0);
});

test("e2e película: bajar por la página con el dedo encima del pulso no la mueve; un toque, sí", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const barra = figura.locator(".pfilm__bar");
  const caja = (await barra.boundingBox())!;
  const x = caja.x + caja.width * 0.4;
  const y = caja.y + caja.height / 2;
  const final = await cifras(figura);
  const cdp = await page.context().newCDPSession(page);
  const dedo = (type: "touchStart" | "touchMove" | "touchEnd", px: number, py: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }] });

  const antes = await page.evaluate(() => window.scrollY);
  await dedo("touchStart", x, y);
  for (let i = 1; i <= 12; i += 1) await dedo("touchMove", x, y - i * 15);
  await dedo("touchEnd", x, y);
  await expect.poll(() => page.evaluate(() => window.scrollY), { message: "la página no baja" }).toBeGreaterThan(antes + 50);
  expect(await cifras(figura), "bajar por la página movió la película").toEqual(final);

  await barra.scrollIntoViewIfNeeded();
  const ahora = (await barra.boundingBox())!;
  await dedo("touchStart", x, ahora.y + ahora.height / 2);
  await dedo("touchEnd", x, ahora.y + ahora.height / 2);
  await expect.poll(() => cifras(figura), { message: "un toque no lleva a ese momento" }).not.toEqual(final);
});

// Codex, 31-dic: the plates were measured only at the end, when the takedowns' are gone.
test("e2e película: con las flechas cada placa se ve entera, también a 320 px y con apellidos largos", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  await figura.getByRole("slider", { name: "Momento del combate" }).focus();
  await page.keyboard.press("Home");
  const placas = new Set<string>();
  for (let i = 0; i < 120 && (await figura.locator(".pfilm__play").innerText()).toLowerCase() !== "ver"; i += 1) {
    await page.keyboard.press("ArrowRight");
    const placa = await page.evaluate(() => {
      const cap = document.querySelector<HTMLElement>("#pelicula .pfilm__cap");
      if (!cap) return null;
      const stage = document.querySelector("#pelicula .pfilm__stage")!.getBoundingClientRect();
      const text = cap.innerText;
      const first = cap.firstElementChild!;
      const old = first.textContent;
      first.textContent = cap.classList.contains("pfilm__cap--note")
        ? "2 derribos de Magomedsharipov · Intento de sumisión de Magomedsharipov"
        : "Descalificación, gana Magomedsharipov";
      const fits = [cap, ...cap.children].every((el) => {
        const b = el.getBoundingClientRect();
        return b.left >= stage.left - 0.5 && b.right <= stage.right + 0.5 && el.scrollWidth <= el.clientWidth + 1;
      });
      first.textContent = old;
      return { text, fits, opacity: getComputedStyle(cap).opacity };
    });
    if (!placa) continue;
    expect(placa.opacity, `«${placa.text}» no se ve`).toBe("1");
    expect(placa.fits, `«${placa.text}» no cabe con apellidos largos`).toBe(true);
    placas.add(placa.text.split("\n")[0].toLowerCase());
  }
  expect([...placas]).toEqual(expect.arrayContaining(["lo tumba", "otra vez al suelo", "derribo de vera", "ko, gana vera"]));
});

// d-5 and Codex (3-dic): what happens was only in a <title> nobody reads. The voice must CHANGE on every key.
test("e2e película: con Tab se llega; flechas, Inicio y Fin la mueven y el lector oye cada golpe, caída y derribo", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const rango = figura.getByRole("slider", { name: "Momento del combate" });
  await figura.locator(".pfilm__play").focus();
  await page.keyboard.press("Tab");
  await expect(rango).toBeFocused();
  expect(await figura.locator(".pfilm__bar").evaluate((el) => getComputedStyle(el).outlineStyle), "el foco no se ve").not.toBe("none");

  const voz = async () => (await rango.getAttribute("aria-valuetext")) ?? "";
  const final = await voz();
  expect(final).toContain("KO, gana Vera.");
  await page.keyboard.press("Home");
  await expect.poll(voz).toMatch(/^Asalto 1, 0:00: Vera 0 golpes, Jourdain 0 golpes\.$/);
  const oido: string[] = [];
  let antes = await voz();
  for (let i = 0; i < 120 && antes !== final; i += 1) {
    await page.keyboard.press("ArrowRight");
    await expect.poll(voz, { message: `la voz no cambió en la tecla ${i + 1}` }).not.toBe(antes);
    antes = await voz();
    oido.push(antes);
  }
  expect(antes, "con la flecha derecha no se llega al final").toBe(final);
  const todo = oido.join(" ");
  expect(todo.match(/Vera tumba a Jourdain/g), "las tres caídas").toHaveLength(3);
  expect(todo.match(/Derribo de Vera/g), "los tres derribos").toHaveLength(3);
  expect(todo.toLowerCase()).not.toContain("control");
  await page.keyboard.press("Home");
  await page.keyboard.press("End");
  await expect.poll(voz).toBe(final);
});

test("e2e película: con movimiento reducido avanza, pero la jaula y los luchadores no se mueven", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrirFicha(page, MAQUETA);
  const figura = await pelicula(page);
  const golpes = async () => Number((await cifras(figura))[0]);
  const final = await golpes();
  await figura.locator(".pfilm__play").click();
  await expect.poll(golpes, { message: "no vuelve al principio" }).toBeLessThan(final / 2);
  const antes = await golpes();
  await expect.poll(golpes, { message: "no avanza" }).toBeGreaterThan(antes);
  // on a knockdown, when everything would shake
  await expect(figura.locator(".pfilm__cap b")).toHaveText("Lo tumba", { timeout: 15_000 });
  for (const sel of [".pfilm__cage", ".pfilm__man--r", ".pfilm__man--b"]) {
    expect(await figura.locator(sel).evaluate((el) => getComputedStyle(el).transform), sel).toBe("none");
  }
  await expect(figura.locator(".pfilm__wave").first()).toBeHidden();
});

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("e2e película: el servidor ya pinta el final, con las líneas, las marcas y la placa", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/fights/${MAQUETA}`);
    const html = await page.content();
    expect(html).toContain("KO, gana Vera");
    expect(html.match(/class="pfilm__line /g)).toHaveLength(2);
    expect(html.match(/class="pfilm__kd /g)).toHaveLength(3);
  });
});

// d-15's layout on the fight page (4-dic): the surname across its whole half, mark + figure under it,
// the clock between the figures (the faces left with [crece-6]: the fighters stand under it).
// The surnames are swapped in the DOM (only the text node), as directo-pelicula-movil.spec.ts does.
const APELLIDOS_LARGOS = [
  ["Holloway", "Magomedsharipov"],
  ["Daniyalbekov", "Gnizditskiy"],
  ["Hernández-Rodríguez", "Nurmagomedov"],
] as const;
const DOS_LINEAS_VALE = new Set(["Hernández-Rodríguez"]);

test("e2e móvil 320-600: marcador de d-15, apellidos enteros en una línea y el reloj sin pisar nada", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await abrirFicha(page, CON_PELICULA);
  await pelicula(page);
  await page.locator("#pelicula .pfilm__now").scrollIntoViewIfNeeded();
  // a fight that is on has a third line under the clock, «quedan»: the worst case for the surnames
  await page.locator("#pelicula .pfilm__clk").evaluate((el) => el.insertAdjacentHTML("beforeend", "<small>quedan</small>"));

  for (const ancho of [320, 360, 390, 430, 600]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const pareja of APELLIDOS_LARGOS) {
      const m = await page.evaluate((pareja) => {
        const now = document.querySelector<HTMLElement>("#pelicula .pfilm__now")!;
        const nms = [...now.querySelectorAll<HTMLElement>(".pfilm__nm")];
        const antes = nms.map((el) => (el.firstChild as Text).data);
        nms.forEach((el, i) => ((el.firstChild as Text).data = pareja[i]));
        const caja = (el: Element) => el.getBoundingClientRect();
        const pisan = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const texto = (el: Element) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect();
        };
        const reloj = caja(now.querySelector(".pfilm__clk")!);
        // The figure's box stretches across its grid cell (up to the clock at ≤ 640 px): what must
        // stay clear of the clock is its TEXT, measured like the surnames.
        const resto = [
          ...[...now.querySelectorAll(".pfilm__mk")].map(caja),
          ...[...now.querySelectorAll(".pfilm__num")].map(texto),
        ];
        const nowBox = caja(now);
        const out = {
          nombres: nms.map((el) => {
            const cs = getComputedStyle(el);
            const letra = parseFloat(cs.fontSize);
            const linea = parseFloat(cs.lineHeight) || letra * 1.2;
            const t = texto(el);
            return {
              texto: el.textContent ?? "",
              lineas: Math.round((caja(el).height / linea) * 100) / 100,
              entero: el.scrollWidth <= el.clientWidth + 0.5,
              dentro: t.left >= nowBox.left - 0.5 && t.right <= nowBox.right + 0.5,
              letra,
            };
          }),
          nombresAparte: !pisan(texto(nms[0]), texto(nms[1])),
          relojLibre: [...nms.map(texto), ...resto].every((b) => !pisan(reloj, b)),
          desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
        nms.forEach((el, i) => ((el.firstChild as Text).data = antes[i]));
        return out;
      }, pareja);
      const que = `${ancho} px, «${pareja[0]}» contra «${pareja[1]}»`;
      expect(m.nombres, `${que}: el marcador no tiene los dos apellidos`).toHaveLength(2);
      expect(m.desborde, `${que}: la página desborda de lado`).toBeLessThanOrEqual(1);
      expect(m.nombresAparte, `${que}: los dos apellidos se pisan`).toBe(true);
      expect(m.relojLibre, `${que}: el reloj pisa un apellido, una cifra o una marca`).toBe(true);
      for (const n of m.nombres) {
        const quien = `${que}, «${n.texto}»`;
        expect(n.entero, `${quien}: sale cortado`).toBe(true);
        expect(n.dentro, `${quien}: se sale del marcador`).toBe(true);
        expect(n.letra, `${quien}: letra de ${n.letra} px`).toBeGreaterThanOrEqual(12);
        const max = DOS_LINEAS_VALE.has(n.texto) ? 2.2 : 1.2;
        expect(n.lineas, `${quien}: ocupa ${n.lineas} líneas`).toBeLessThanOrEqual(max);
      }
    }
  }
});

// [pc-pelicula] 8-dic-2026: without samples, «La pelea» is «la película del acta» (acta-film.tsx).
test(`e2e sin película: ${SIN_PELICULA} no pinta figure.pfilm y sí la película del acta`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrirFicha(page, SIN_PELICULA);
  await expect(page.getByTestId("acta-film"), `${SIN_PELICULA} ya no tiene película del acta (¿cambió la BD?)`).toBeVisible();
  await expect(page.locator("figure.pfilm")).toHaveCount(0);
});

// [b-acta] 7-dic-2026: with the official record per round the bars are the
// record's, the very figures of «Asalto a asalto» under the film (owner's
// pick). 21254 Andrusca vs Osmanli (1105): ESPN said R1 14/24 · 17/72; the
// record says 14 · 14, 13 · 17, 7 · 10, and its bars add up to the big figure
// (34 | 41). At 390 «· acta oficial» wraps whole, never «acta / oficial».
const CON_ACTA = 21254;

for (const width of [1440, 390]) {
  test(`e2e b-acta ${width}: ${CON_ACTA}, las barras por asalto son las del acta`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await abrirFicha(page, CON_ACTA);
    const rb = page.locator("#pelicula .pfilm__rb");
    await expect(rb, `${CON_ACTA} ya no tiene barras por asalto (¿cambió la BD?)`).toBeVisible();
    await expect(rb.locator(".pfilm__rbh")).toContainText("acta oficial");
    const cifras = await rb.locator(".pfilm__rbr b").allInnerTexts();
    expect(cifras, "R1 rojo, R1 azul, R2 rojo…").toEqual(["14", "14", "13", "17", "7", "10"]);
    await expect(rb.locator("small")).toHaveCount(0);
    // the same figures as «Asalto a asalto», and the sum is the big figure
    await expect(page.locator("#pelicula .pfilm__num")).toHaveText(["34", "41"]);
    // …not ESPN's line round by round (blue climbs 17 in R1 over a bar of 14), but the sums agree: no note
    // ([e-nota-acta] Ronda 3: only when the sum is off)
    await expect(page.locator("#pelicula .pfilm__nota")).not.toContainText("Las barras por asalto son del acta oficial");
    const sufijo = rb.locator(".pfilm__rbh span");
    const caja = await sufijo.boundingBox();
    expect(caja, "«· acta oficial» se ve").not.toBeNull();
    // one line of text: its height is the line's, never two
    const alto = await sufijo.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || el.getBoundingClientRect().height);
    expect(caja!.height).toBeLessThanOrEqual(alto * 1.5);
  });
}
