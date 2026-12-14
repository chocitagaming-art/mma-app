import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// [n-28] «¿QUEDA ALGO DEL DISEÑO VIEJO?» — the judge that needs no mock-up.
//
// Twice (3-dic, 13-dic) the owner found a page «remodelled» with the old drawing
// still inside: nothing measured it, because an old piece also fits, loads and
// reads well. These are the three marks the old template leaves on ANY page:
//   · letra: the old monospace (IBM Plex Mono) or any family out of the three of
//     the design (Saira, Saira Condensed, Archivo).
//   · color: the old template's ink (#fafafa) or its opacity variants, which
//     Tailwind resolves to lab/oklab; the design's tokens are always rgb. Its
//     grey (#a1a1aa) is NOT here: the promotion chips of a fighter's history
//     still use it (promotion-badge.ts), 4 steps away from the new one.
//   · cara: a fighter's face in a small square with a border or round corners.
// Measured on 14-dic against production: 3 real leftovers, 0 false alarms in 36
// page loads. 🪤 Budget of false alarms: ZERO. A rule that fails twice without a
// reason gets fixed or removed, never retried.
//
// It looks at what is painted, with every fold open. Whatever browsing cannot
// reach (the live card, the cancelled fights) is injected from the row's saved
// HTML (src/components/__snapshots__/, pinned to the component by
// event-bout-row.test.ts), and src/lib/caras-sin-placa.test.ts keeps the list of
// who may paint a face with no plate.
//
// One project only: each test sets its two widths.

const WIDTHS = [390, 1440];
const FOTO = readFileSync(path.join(__dirname, "fixtures", "luchadores-headshot-256x160.png"));

// The route list of e2e/routes.spec.ts without its two redirects' targets, plus
// a past card (1100) and the next event (the home's link).
const PROXIMO = "el próximo evento";
const ROUTES = [
  "/",
  "/aviso-legal",
  "/clasificacion",
  "/contacto",
  "/creditos",
  "/en-vivo",
  "/enfrentamiento",
  "/eventos",
  "/eventos/1100",
  "/eventos/357",
  PROXIMO,
  "/fighters",
  "/fighters/6493",
  "/fights/3821",
  "/salon-de-la-fama",
  "/tendencias",
  "/tendencias?tipo=canales",
  "/ufc-hoy",
];

type Regla = "letra" | "color" | "cara";
type Resto = { regla: Regla; que: string; donde: string; texto: string };

// Leftovers accepted on purpose, at most 5: each with its reason and its date.
const EXCEPCIONES: { ruta: string; regla: Regla; donde: RegExp; motivo: string; fecha: string }[] = [];

/** Everything the old template painted in `selector`, over what is visible. */
async function restos(page: Page, selector = "body"): Promise<{ textos: number; restos: Resto[] }> {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) throw new Error(`no hay ${selector}`);
    // Every fold open: <details>, and the panels that wait behind `hidden`.
    for (const d of root.querySelectorAll("details")) d.open = true;
    for (const h of root.querySelectorAll("main [hidden]")) h.removeAttribute("hidden");

    const out: Resto[] = [];
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      // > 2 px: the text for screen readers is a 1 px box.
      return r.width > 2 && r.height > 2 && el.checkVisibility({ visibilityProperty: true });
    };
    const donde = (el: Element) => {
      const parts: string[] = [];
      for (let a: Element | null = el; a && a !== document.body && parts.length < 4; a = a.parentElement) {
        const cls = (a.getAttribute("class") ?? "").split(" ")[0];
        parts.unshift(a.tagName.toLowerCase() + (cls ? `.${cls}` : ""));
      }
      return parts.join(" > ");
    };
    let textos = 0;
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/i.test(el.tagName)) continue;
      const texto = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join("")
        .trim();
      if (texto && visible(el)) {
        textos += 1;
        const cs = getComputedStyle(el);
        const familia = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        const muestra = texto.slice(0, 40);
        if (!/^(Saira|Saira Condensed|Archivo)$/.test(familia))
          out.push({ regla: "letra", que: familia, donde: donde(el), texto: muestra });
        if (/^(ok)?(lab|lch)\(/.test(cs.color) || /^rgba?\(250, 250, 250\b/.test(cs.color))
          out.push({ regla: "color", que: cs.color, donde: donde(el), texto: muestra });
      }
      // FighterHeadshot always says «Foto de …» or «Silueta de …».
      if (el instanceof HTMLImageElement && /^(Foto|Silueta) de /.test(el.alt) && visible(el)) {
        for (let a = el.parentElement, n = 0; a && n < 3; a = a.parentElement, n += 1) {
          const b = a.getBoundingClientRect();
          if (b.width > 130) break;
          const cs = getComputedStyle(a);
          const marco = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderTopLeftRadius) > 0;
          if (Math.abs(b.width - b.height) < 3 && marco) {
            out.push({ regla: "cara", que: `cuadradito de ${Math.round(b.width)} px`, donde: donde(a), texto: el.alt });
            break;
          }
        }
      }
    }
    return { textos, restos: out };
  }, selector);
}

const linea = (r: Resto) => `${r.regla}: ${r.que} · «${r.texto}» · ${r.donde}`;

async function abrir(page: Page, ruta: string): Promise<string> {
  let url = ruta;
  if (ruta === PROXIMO) {
    await page.goto("/");
    const enlace = page.getByRole("link", { name: /^Ver la cartelera del / }).first();
    // 🪤 Counted right after goto(), the streamed home had not shown it yet and
    // 1 run in 3 skipped this route in silence.
    const anunciado = await enlace.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    test.skip(!anunciado, "la portada no anuncia próximo evento");
    url = (await enlace.getAttribute("href"))!;
  }
  const res = await page.goto(url, { waitUntil: "load" });
  expect(res?.status(), `HTTP en ${url}`).toBeLessThan(400);
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  return url;
}

test.use({ serviceWorkers: "block", contextOptions: { reducedMotion: "reduce" } });

test.beforeEach(async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "escritorio-dark", "cada prueba fija sus dos anchos: basta un proyecto");
  // No third party: every outside photo is the same canned one. 🪤 Aborting
  // them is a false alarm: without its full-body photo a face-off falls back to
  // the framed face (fighter-full-body.tsx).
  await page.route("**/*", (route) => {
    const req = route.request();
    if (req.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return req.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: FOTO })
      : route.abort();
  });
  await fakeYouTubeEmbeds(page);
});

for (const ruta of ROUTES) {
  test(`diseño viejo: no queda nada en ${ruta}, a 390 y a 1440`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const url = await abrir(page, ruta);
      const m = await restos(page);
      expect(m.textos, `${url} a ${width}: casi sin texto, no se ha medido la página`).toBeGreaterThan(30);
      const malos = m.restos.filter(
        (r) => !EXCEPCIONES.some((e) => e.ruta === ruta && e.regla === r.regla && e.donde.test(r.donde)),
      );
      expect.soft(malos.map(linea), `${url} a ${width}: restos del diseño viejo`).toEqual([]);
    }
  });
}

test("diseño viejo: como mucho 5 excepciones, cada una con su motivo y su fecha", () => {
  expect(EXCEPCIONES.length).toBeLessThanOrEqual(5);
  for (const e of EXCEPCIONES) expect(e.motivo && /^\d{4}-\d{2}-\d{2}$/.test(e.fecha), e.ruta).toBeTruthy();
});

// ── The bout row, injected in the real page with the real CSS ──────────────

const SNAPSHOTS = path.join(__dirname, "..", "src", "components", "__snapshots__");

/** The saved HTML of a row, inside the event page's own scope (.evd). */
async function inyectar(page: Page, html: string): Promise<void> {
  await page.evaluate((html) => {
    document.querySelector("#fila-inyectada")?.remove();
    const caja = document.createElement("div");
    caja.id = "fila-inyectada";
    caja.className = "evd";
    caja.innerHTML = `<section class="band"><div class="wrap">${html}</div></section>`;
    document.querySelector("main")!.prepend(caja);
  }, html);
}

// The control: the row as it was until 14-dic. If the judge stops seeing it, its
// green on the 18 routes means nothing.
test("diseño viejo: el juez VE la fila vieja (letra, color y cara)", async ({ page }) => {
  const vieja = readFileSync(path.join(__dirname, "fixtures", "fila-vieja.html"), "utf8");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await abrir(page, "/eventos/1100");
    await inyectar(page, vieja);
    const m = await restos(page, "#fila-inyectada");
    const cuantos = (regla: Regla) => m.restos.filter((r) => r.regla === regla).length;
    expect(cuantos("cara"), `a ${width}: las dos caras en cuadradito`).toBe(2);
    expect(cuantos("letra"), `a ${width}: la letra vieja`).toBeGreaterThanOrEqual(5);
    expect(cuantos("color"), `a ${width}: los colores viejos`).toBeGreaterThanOrEqual(5);
  }
});

// What browsing does not reach today: no upcoming event has cancelled fights,
// and the live card only exists while the fights are on.
test("diseño viejo: la fila del directo y la de «Peleas canceladas» no llevan nada", async ({ page }) => {
  const filas = ["fila-de-siempre.con-comparativa", "fila-grande.terminada", "fila-grande.por-empezar"];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await abrir(page, "/eventos/1100");
    for (const fila of filas) {
      await inyectar(page, readFileSync(path.join(SNAPSHOTS, `event-bout-row.${fila}.html`), "utf8"));
      const m = await restos(page, "#fila-inyectada");
      expect(m.textos, `${fila}: sin texto`).toBeGreaterThan(8);
      expect.soft(m.restos.map(linea), `${fila} a ${width}`).toEqual([]);
    }
  }
});
