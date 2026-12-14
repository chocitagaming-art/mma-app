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
//   · color: the old template's ink (#fafafa), or any of its inks with Tailwind's
//     opacity modifier (text-foreground/80), which computes to «oklab(… / 0.8)».
//     🪤 NOT every lab(): an opaque one is Tailwind's palette, and the promotion
//     chips of a fighter's history (promotion-badge.ts: Bellator, Contender
//     Series) use it today. Nor the old grey #a1a1aa, opaque: the other chips.
//   · cara: a fighter's face in a small square with a frame: border, round
//     corners, ring or outline, on the photo itself or up to 3 boxes around it.
// 🪤 Budget of false alarms: ZERO. A rule that fails twice without a reason gets
// fixed or removed, never retried.
//
// It looks at every fold open and, for the letters and colours, also at what is
// not on show (a tab's panel), ::before / ::after and the form fields. Whatever
// browsing cannot reach (the live card, the cancelled fights) is injected from
// the row's saved HTML (src/components/__snapshots__/, pinned to the component
// by event-bout-row.test.ts), and src/lib/caras-sin-placa.test.ts keeps the list
// of who may paint a face with no plate.
//
// What it does NOT see (14-dic, on purpose, to stay simple and fast):
//   · a FACE inside display:none at both widths: it has no box to measure;
//   · a face whose photo has neither «Foto de…» nor a headshot's address, one
//     drawn as a background, and an old frame on a face of more than 130 px;
//   · an old colour on a background, a border or an SVG: only the text's;
//   · the old grey (#a1a1aa) and the old gold, opaque (see «color»);
//   · what only exists after a click: menus, dialogs, search results;
//   · the widths between 390 and 1440, and the routes out of the list.
//
// One project only: each test sets its two widths.

const WIDTHS = [390, 1440];
const FOTO = readFileSync(path.join(__dirname, "fixtures", "luchadores-headshot-256x160.png"));

// The route list of e2e/routes.spec.ts without its two redirects' targets, plus
// a past card (1100), the next event (the home's link), the cookies' page and a
// fighter with fights in Bellator and the Contender Series (6310: their chips
// were this judge's false alarm).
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
  "/fighters/6310",
  "/fighters/6493",
  "/fights/3821",
  "/privacidad",
  "/salon-de-la-fama",
  "/tendencias",
  "/tendencias?tipo=canales",
  "/ufc-hoy",
];

// /en-vivo with a night on: the canned states of src/lib/live-snapshot.ts
// (EN_VIVO_FIXTURE=1 + cookie, like directo-estados.spec.ts).
const DIRECTO = "/en-vivo · ";
const ESTADOS = [
  "previa",
  "combate",
  "descanso",
  "parado",
  "parado-sin-motivo",
  "reloj-quieto",
  "sellando",
  "jueces",
  "resultado",
  "tarjetas",
  "entre",
  "terminado",
  "tarjetas-final",
  "sin",
  "sin-semana",
  "sin-viernes",
];

type Regla = "letra" | "color" | "cara";
type Resto = { regla: Regla; que: string; donde: string; texto: string };

// Leftovers accepted on purpose, at most 5: each with its reason and its date.
const EXCEPCIONES: { ruta: RegExp; regla: Regla; donde: RegExp; motivo: string; fecha: string }[] = [
  {
    ruta: /^\/en-vivo · /,
    regla: "cara",
    // fighter-full-body.tsx marks what it paints: only its stand-in, never a row's face.
    donde: /^\[data-photo-kind=headshot\]/,
    motivo:
      "la cara de reserva del cara a cara (112 px en el móvil): solo sale si la foto de cuerpo no existe o no carga, y los datos fijos del directo no llevan fotos de cuerpo",
    fecha: "2026-12-14",
  },
];

/** Everything the old template painted in `selector`; `textos`, how many texts are on show. */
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
      return r.width > 2 && r.height > 2 && el.checkVisibility({ visibilityProperty: true });
    };
    // Nobody sees the letters of a text for screen readers: it is a 1 px box.
    const soloLector = (el: Element) => {
      const { width } = el.getBoundingClientRect();
      return width > 0 && width <= 2;
    };
    const donde = (el: Element) => {
      const parts: string[] = [];
      for (let a: Element | null = el; a && a !== document.body && parts.length < 4; a = a.parentElement) {
        const cls = (a.getAttribute("class") ?? "").split(" ")[0];
        parts.unshift(a.tagName.toLowerCase() + (cls ? `.${cls}` : ""));
      }
      if (el.closest("[data-photo-kind=headshot]")) parts.unshift("[data-photo-kind=headshot]");
      return parts.join(" > ");
    };
    const mirarTexto = (el: Element, texto: string, pseudo = "") => {
      const cs = getComputedStyle(el, pseudo);
      const familia = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
      const resto = { donde: donde(el) + pseudo, texto: texto.slice(0, 40) };
      if (!/^(Saira|Saira Condensed|Archivo)$/.test(familia)) out.push({ regla: "letra", que: familia, ...resto });
      // Tailwind's reset gives every placeholder half its field's ink: not a leftover.
      const opaca = pseudo === "::placeholder" || !/^oklab\(.* \/ /.test(cs.color);
      if (!opaca || /^rgba?\(250, 250, 250\b/.test(cs.color))
        out.push({ regla: "color", que: cs.color, ...resto });
    };
    const conMarco = (cs: CSSStyleDeclaration) =>
      parseFloat(cs.borderTopWidth) > 0 ||
      parseFloat(cs.borderTopLeftRadius) > 0 ||
      // Tailwind's ring (with none it still computes to «0px 0px 0px 0px»). An
      // INSET hairline is the design's own (the portraits of the Hall of Fame).
      cs.boxShadow.split(/,(?![^(]*\))/).some((s) => !s.includes("inset") && /[1-9][\d.]*px/.test(s)) ||
      (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0);

    let textos = 0;
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/i.test(el.tagName)) continue;
      const texto = [...el.childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent)
        .join("")
        .trim();
      if (texto && !soloLector(el)) {
        if (visible(el)) textos += 1;
        mirarTexto(el, texto);
      }
      for (const pseudo of ["::before", "::after"]) {
        const { content } = getComputedStyle(el, pseudo);
        if (/^".*[\p{L}\d]/u.test(content)) mirarTexto(el, content, pseudo);
      }
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.placeholder)
        mirarTexto(el, el.placeholder, "::placeholder");
      // FighterHeadshot always says «Foto de …» or «Silueta de …»; with the alt
      // empty, the address says it.
      if (
        el instanceof HTMLImageElement &&
        (/^(Foto|Silueta) de /.test(el.alt) || /headshot/i.test(el.src)) &&
        visible(el)
      ) {
        for (let a: Element | null = el, n = 0; a && n < 4; a = a.parentElement, n += 1) {
          const b = a.getBoundingClientRect();
          if (b.width > 130 && a !== el) break;
          if (b.width <= 130 && Math.abs(b.width - b.height) < 3 && conMarco(getComputedStyle(a))) {
            out.push({
              regla: "cara",
              que: `cuadradito de ${Math.round(b.width)} px`,
              donde: donde(a),
              texto: el.alt || el.src.slice(-40),
            });
            break;
          }
        }
      }
    }
    return { textos, restos: out };
  }, selector);
}

const linea = (r: Resto) => `${r.regla}: ${r.que} · «${r.texto}» · ${r.donde}`;

async function abrir(page: Page, ruta: string, baseURL?: string): Promise<string> {
  let url = ruta;
  const estado = ruta.startsWith(DIRECTO) ? ruta.slice(DIRECTO.length) : null;
  if (estado) {
    url = "/en-vivo";
    await page.context().addCookies([{ name: "en_vivo_fixture", value: estado, url: baseURL }]);
  }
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
  if (estado) {
    // Red, not skipped: without the canned data this would measure the /en-vivo of any Tuesday.
    await expect(
      page.locator(`[data-en-vivo-fixture="${estado}"]`),
      `el servidor no sirve los datos fijos de «${estado}» (EN_VIVO_FIXTURE=1)`,
    ).toHaveCount(1);
  }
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

for (const ruta of [...ROUTES, ...ESTADOS.map((estado) => DIRECTO + estado)]) {
  test(`diseño viejo: no queda nada en ${ruta}, a 390 y a 1440`, async ({ page, baseURL }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const url = await abrir(page, ruta, baseURL);
      const m = await restos(page);
      expect(m.textos, `${url} a ${width}: casi sin texto, no se ha medido la página`).toBeGreaterThan(30);
      const malos = m.restos.filter(
        (r) => !EXCEPCIONES.some((e) => e.ruta.test(ruta) && e.regla === r.regla && e.donde.test(r.donde)),
      );
      expect.soft(malos.map(linea), `${url} a ${width}: restos del diseño viejo`).toEqual([]);
    }
  });
}

test("diseño viejo: como mucho 5 excepciones, cada una con su motivo y su fecha", () => {
  expect(EXCEPCIONES.length).toBeLessThanOrEqual(5);
  for (const e of EXCEPCIONES) expect(e.motivo && /^\d{4}-\d{2}-\d{2}$/.test(e.fecha), String(e.ruta)).toBeTruthy();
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
// green on the routes means nothing.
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

// The blind spots the review of 14-dic found by injecting them, each with the one
// mark it must leave.
const ESCONDITES: { que: string; regla: Regla; html: string }[] = [
  { que: "un panel en display:none", regla: "letra", html: `<div style="display:none"><p style="font-family:monospace">Vieja</p></div>` },
  { que: "un panel en visibility:hidden", regla: "letra", html: `<div style="visibility:hidden"><p style="font-family:monospace">Vieja</p></div>` },
  { que: "un ::before", regla: "letra", html: `<style>.esc::before{content:"Vieja";font-family:monospace}</style><p class="esc"></p>` },
  { que: "un placeholder", regla: "letra", html: `<input placeholder="Vieja" style="font-family:monospace;color:red">` },
  { que: "el marco en la propia foto", regla: "cara", html: `<img alt="Foto de X" style="width:48px;height:48px;border-radius:6px">` },
  { que: "un ring en vez de borde", regla: "cara", html: `<span style="display:block;width:48px;height:48px;box-shadow:0 0 0 2px #444"><img alt="Foto de X" style="width:48px;height:48px"></span>` },
  { que: "una foto con el alt vacío", regla: "cara", html: `<span style="display:block;width:50px;height:50px;border:1px solid"><img alt="" src="/fighters/silhouette-headshot-male.webp" style="width:48px;height:48px"></span>` },
  { que: "la tinta vieja con opacidad", regla: "color", html: `<p style="color:oklab(0.98 0 0 / 0.8)">Vieja</p>` },
];

test("diseño viejo: el juez VE lo viejo aunque esté escondido", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await abrir(page, "/eventos/1100");
  for (const { que, regla, html } of ESCONDITES) {
    await inyectar(page, html);
    const m = await restos(page, "#fila-inyectada");
    expect.soft(m.restos.map((r) => r.regla), que).toEqual([regla]);
  }
  // And the face that is right, on its slanted plate, leaves none.
  await inyectar(page, `<span class="pf pf--red" style="--h:48px"><span class="pf__cut"><img alt="Foto de X" src="/fighters/silhouette-headshot-male.webp" style="width:77px;height:48px"></span></span>`);
  expect((await restos(page, "#fila-inyectada")).restos.map(linea)).toEqual([]);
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
