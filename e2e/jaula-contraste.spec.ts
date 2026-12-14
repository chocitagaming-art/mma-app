import { expect, test, type Page } from "@playwright/test";

import { esperarPie, fijarPie } from "./pie-asentado";

// Remodelación s22: text over the cage PHOTOS (the «jaula» bands: today the
// footer's «Volvemos…»). axe and our gradient resolver (contraste-degradado.ts)
// can only compose colours and gradients, not a photograph, so this measures
// the REAL pixels: the pixels under the letters (found by diffing a shot with
// the text against one without it) and the text colour against the LIGHTEST of
// them (the worst case). WCAG 2.1 SC 1.4.3: 4.5 for text; large text (the headline)
// would only need 3, but it is held to 4.5 too.

const MIN = 4.5;

function luminance([r, g, b]: number[]): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

async function worstContrast(page: Page, selector: string, band = ".p3__show") {
  // Located afresh before every use: a page may swap its header for another
  // copy (a Suspense fallback for the real one) between two steps.
  const el = () => page.locator(selector).first();
  await el().scrollIntoViewIfNeeded();
  // The cage photo of the footer is lazy: wait until it is really painted.
  await expect
    .poll(() =>
      page.evaluate((b) => {
        const luz = document.querySelector(`${b} .jaula__luz`);
        return luz ? getComputedStyle(luz).backgroundImage : "none";
      }, band),
    )
    .not.toBe("none");
  await page.waitForLoadState("networkidle");
  // The sticky header would sit over the text: out of the way for the shots.
  await page.addStyleTag({ content: "[data-site-header]{visibility:hidden !important}" });
  const textColor = await el().evaluate((node) => getComputedStyle(node).color);
  const box = await el().evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, innerWidth - r.x), height: Math.min(r.height, innerHeight - r.y) };
  });
  // Two shots of the same box: with the text and without it. The pixels that
  // change are EXACTLY where the letters are painted (the 28-nov first version
  // used the line boxes of the text, 151 px tall for a 96 px font, and measured
  // the photo above and below the letters instead).
  const withText = await page.screenshot({ clip: box, animations: "disabled" });
  const style = await page.addStyleTag({
    content: `${selector}, ${selector} * { color: transparent !important; text-shadow: none !important; }`,
  });
  let withoutText: Buffer;
  try {
    withoutText = await page.screenshot({ clip: box, animations: "disabled" });
  } finally {
    // Removed even on failure: a retry must see the letters again.
    await style.evaluate((node) => (node as HTMLElement).remove());
  }
  const lightestBehindLetters = await page.evaluate(
    async ({ a, b }) => {
      const read = async (bytes: number[]) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const pa = await read(a);
      const pb = await read(b);
      let best = [0, 0, 0];
      let bestL = -1;
      let letters = 0;
      for (let i = 0; i < pa.length; i += 4) {
        const diff = Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]);
        if (diff < 60) continue; // not a letter pixel
        letters += 1;
        const l = 0.2126 * pb[i] + 0.7152 * pb[i + 1] + 0.0722 * pb[i + 2];
        if (l > bestL) {
          bestL = l;
          best = [pb[i], pb[i + 1], pb[i + 2]];
        }
      }
      return { best, letters };
    },
    { a: [...withText], b: [...withoutText] },
  );
  expect(lightestBehindLetters.letters, `${selector}: no encontré letras que medir`).toBeGreaterThan(50);
  const text = luminance((textColor.match(/\d+/g) ?? []).slice(0, 3).map(Number));
  const bg = luminance(lightestBehindLetters.best);
  const [hi, lo] = text > bg ? [text, bg] : [bg, text];
  return (hi + 0.05) / (lo + 0.05);
}

for (const width of [390, 1280]) {
  test(`a ${width} px, el texto del pie sobre la foto de la jaula llega a 4,5:1 medido en píxeles`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/clasificacion");
    await page.locator("footer").scrollIntoViewIfNeeded();
    // The footer's words arrive with its island when it gets near (30-nov,
    // footer-show-lazy.tsx): its empty headline is swapped for the real one.
    // Measured before, the locator could hold the empty one as it went away
    // («Element is not attached to the DOM»). Now it waits for the words it measures.
    await expect(page.locator("footer .p3__t")).not.toHaveText("");
    const selectors = [".p3__t", ".p3__sub", ".p3__acts .btn"];
    for (const selector of selectors) {
      if ((await page.locator(selector).count()) === 0) continue; // no card announced: no button
      const ratio = await worstContrast(page, selector);
      expect(ratio, `${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
    }
  });
}

// [n-26] The footer's poster (.p3e, 13-dic-2026), in the same band: the caption
// of each corner is what axe cannot decide, and accesibilidad.spec.ts lists
// those eight nodes by name because they are measured HERE. The rest of its
// words are measured too, with a card ahead and on air.
const PIE_CARTEL = [
  ...["r", "b"].flatMap((c) => [
    `.p3e__row--${c} > .p3e__cap > .p3e__n`,
    `.p3e__row--${c} > .p3e__cap > small`,
    `.p3e__row--${c} > .p3e__cap > .p3e__rec`,
    `.p3e__row--${c} > .p3e__cap > .p3e__rec > i`,
  ]),
  ".p3e__top .plate",
  ".p3e__top .lbl",
  ".p3e__vs",
  ".p3e__odds-top > .lbl",
  ".p3e__pct b",
  ".p3e__foot .go",
];
for (const modo of ["semana", "directo"] as const) {
  for (const width of [320, 390, 768, 1280]) {
    test(`a ${width} px, los textos del cartel del pie (${modo}) llegan a 4,5:1 medido en píxeles`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await fijarPie(page, modo);
      await page.goto("/contacto");
      await esperarPie(page);
      await expect(page.locator("footer .p3e__duo"), "el cartel no ha llegado").toBeVisible();
      for (const selector of PIE_CARTEL) {
        let ratio = 0;
        await expect(async () => {
          ratio = await worstContrast(page, selector);
        }).toPass({ intervals: [500, 1_000, 2_000], timeout: 45_000 });
        console.log(`[jaula] pie ${modo} ${width} px ${selector}: ${ratio.toFixed(2)}:1`);
        expect.soft(ratio, `${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
      }
    });
  }
}

// The 404 (s22, final/errores.html): its headline and lead sit straight on the
// cage photo too (the error page is the same screen, but it cannot be forced
// from a test; /offline has no photo at all).
for (const width of [390, 1280]) {
  test(`a ${width} px, el texto del 404 sobre la foto de la jaula llega a 4,5:1 medido en píxeles`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/una-ruta-que-no-existe-98765");
    for (const selector of [".est .ph__h", ".est .ph__p"]) {
      const ratio = await worstContrast(page, selector, ".est");
      expect(ratio, `${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
    }
  });
}

// «Entonación» B (s22, 28-nov): the headline's key figure turned red and the
// belts figure gold (--gold), straight on the cage photo. Before they were the
// headline's white, already measured; now, the new colours. Bare, the system's
// red as text (--tally-hot) measured 3.74:1 at 1280 and 4.41:1 at 390 (the
// spotlight lifts the black): every cage headline has a dark veil behind it.
for (const width of [390, 768, 1024, 1280, 1440]) {
  test(`a ${width} px, las cifras de color de los titulares sobre la foto de la jaula llegan a 4,5:1 medido en píxeles`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/clasificacion");
    const cases: Array<[string, string]> = [
      [".lh .lh__t > b", ".lh"],
      [".p4pband .titular > b.t-belt", ".p4pband"],
    ];
    for (const [selector, band] of cases) {
      const ratio = await worstContrast(page, selector, band);
      expect.soft(ratio, `${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
    }
    await page.goto("/eventos/1009");
    const ratio = await worstContrast(page, ".rh .ev-titular > b", ".rh");
    expect.soft(ratio, `/eventos/1009 .ev-titular > b a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
  });
}

// Review of 29-nov: the two pages above were not enough. Every list header
// (.lh) and the streak figure of the fighter page sit on the cage photo too,
// and where the cage's light bar falls behind the figure it measured 1.32:1
// (/salon-de-la-fama at 1440) and 1.96:1 (the streak at 1440).
// The 4th field, when there is one, is a mark that only exists once the real
// page is on screen. Until d-10 (1-dic) /salon-de-la-fama painted a provisional
// header (a Suspense fallback) and swapped it for the real one 75-480 ms later:
// measured before, the element went away under the test («Element is not
// attached to the DOM»). Now the server paints it once, but the page still
// streams in behind its own loading.tsx (a skeleton with a .lh band and no
// tabs), so the wing tabs, only on the real page, stay the mark.
const MORE_CAGE_FIGURES: Array<[string, string, string, string?]> = [
  ["/salon-de-la-fama", ".lh .lh__t > b", ".lh", '[role="tablist"][aria-label="Alas del Salón de la Fama"]'],
  ["/eventos", ".lh .lh__t > b", ".lh"],
  ["/fighters", ".lh .lh__t > b", ".lh"],
  ["/tendencias", ".lh .lh__t > b", ".lh"],
  ["/fighters/6493", ".fh .racha-t > b", ".fh"],
  // [p-5] The head of «Cómo predecimos» and its drawings' key.
  ["/como-predecimos", ".cp .ph__h", ".cp .ph"],
  ["/como-predecimos", ".cp .ph__p", ".cp .ph"],
  ["/como-predecimos", ".cp .cp-ley", ".cp .ph"],
];
for (const [path, selector, band, ready] of MORE_CAGE_FIGURES) {
  for (const width of [390, 768, 1024, 1280, 1440]) {
    test(`a ${width} px, ${selector} de la cabecera de ${path} sobre la foto de la jaula llegan a 4,5:1 medido en píxeles`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      if (ready) await expect(page.locator(ready)).toBeAttached();
      // A late repaint can still detach the element mid-measure: measure again.
      // The threshold is not relaxed, only the measuring is retried.
      let ratio = 0;
      await expect(async () => {
        ratio = await worstContrast(page, selector, band);
      }).toPass({ intervals: [500, 1_000, 2_000], timeout: 45_000 });
      expect(ratio, `${path} ${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
    });
  }
}

// d-13 «sobras» (c), 9-dic-2026: on the fighter page the cage's lit top rail
// runs right behind the subtitle of the «Silueta de golpes» band (.rotulo__m,
// --ink-2): measured on /fighters/7090 against main 8886cb0, 1.27:1 at 1440 and
// 1280, 4.47:1 at 1024 and 2.52:1 at 768 (390 already passed, 8.81:1). The band
// is named by its heading: the fighter page has several cage bands (FocoBand)
// and «.ficha .jaula» would wait for the first one, not this one.
for (const width of [390, 768, 1024, 1280, 1440]) {
  test(`a ${width} px, el subtítulo de la silueta de /fighters/7090 sobre la foto de la jaula llega a 4,5:1 medido en píxeles`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fighters/7090");
    const band = 'section[aria-labelledby="sl-t"]';
    await expect(page.locator(band)).toBeAttached();
    let ratio = 0;
    await expect(async () => {
      ratio = await worstContrast(page, `${band} .rotulo__m`, band);
    }).toPass({ intervals: [500, 1_000, 2_000], timeout: 45_000 });
    expect(ratio, `${band} .rotulo__m a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
  });
}

// t1/final-plantilla (8-dic-2026): the fight page template put new text on its
// cage bands («La clave», «Dónde pegó», the radar): the bands' titles, the key
// figures' «who» and label, and the captions under the two silhouettes. The
// gradient resolver cannot compose the photo («no hay ancestro con degradado»),
// so they are listed by name in accesibilidad.spec.ts and measured HERE, on the
// real pixels, against the lightest pixel behind the letters (the worst case).
// /fights/14232 (Sousa vs Miranda) is the fight that test audits.
const FIGHT_CAGE_TEXT: Array<[string, string]> = [
  ["#clave-t", "#clave"],
  ["#silueta-t", ".pcsil-band"],
  [".pcsil__fig--r .pcsil__cap", ".pcsil-band"],
  [".pcsil__fig--b .pcsil__cap", ".pcsil-band"],
  ["#rd-t", "#radar"],
];
for (const width of [390, 768, 1280]) {
  test(`a ${width} px, los textos de /fights/14232 sobre la foto de la jaula llegan a 4,5:1 medido en píxeles`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/fights/14232");
    // «La clave» and «Dónde pegó» stream in their own <Suspense>: wait for them.
    await expect(page.locator("#clave-t")).toBeAttached();
    await expect(page.locator("#silueta-t")).toBeAttached();
    const cases = [...FIGHT_CAGE_TEXT];
    // Every key figure, red and blue: its «who» and its label.
    const figures = await page.locator(".clave .kfigs > .kf").count();
    for (let i = 1; i <= figures; i += 1) {
      cases.push([`.clave .kfigs > .kf:nth-child(${i}) > .kf__who`, "#clave"]);
      cases.push([`.clave .kfigs > .kf:nth-child(${i}) > .kf__lbl`, "#clave"]);
    }
    for (const [selector, band] of cases) {
      let ratio = 0;
      await expect(async () => {
        ratio = await worstContrast(page, selector, band);
      }).toPass({ intervals: [500, 1_000, 2_000], timeout: 45_000 });
      console.log(`[jaula] ${width} px ${selector}: ${ratio.toFixed(2)}:1`);
      expect.soft(ratio, `${selector} a ${width} px: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(MIN);
    }
  });
}
