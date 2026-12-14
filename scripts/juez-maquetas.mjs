// Puts a page of the web next to the mockup it was chosen from. Read-only.
//
// Why: "it looks like the mockup" was judged by eye on the piece being changed,
// and twice a remodelled page kept the old drawing inside. This opens both at
// 390 and 1440 px, pairs their sections by heading, saves the crops side by side
// (mockup | web) and lists what differs in order, font, size, colour and useful
// width. 🪤 The list is a hint: mockups carry other data. The verdict comes from
// LOOKING AT EVERY CROP, the unpaired ones too.
//
// The mockups and their registry live outside this (public) repository.
//
// Usage: node scripts/juez-maquetas.mjs <screen> [--web URL] [--registro FILE] [--salida DIR]
//   --web       default https://mmastatus.app; a path in it replaces the example page
//   --registro  default $JUEZ_REGISTRO, or docs/experiments/registro-maquetas.json
//               in a folder above this one
//   --salida    default <tmp>/juez-maquetas/<screen>; each run writes in a new folder
//               inside it and deletes nothing
// Without a screen it lists the ones in the registry. Exits 0 when it could
// compare, whatever it found: it is not a gate. Exits 1 when it could not: a page
// that does not exist, is broken or is not the screen asked for, or not one section
// paired by its heading.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WIDTHS = [390, 1440];
/** Crop height that is still readable in one look. */
const MAX_CROP = { 390: 2200, 1440: 1500 };
const REGISTRO = path.join("docs", "experiments", "registro-maquetas.json");

// ---------------------------------------------------------------- pure parts

/** Lower case, no accents, no figures or signs: headings change their numbers. */
export const norm = (text) =>
  (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const title = (section) => section.heads[0]?.text || section.label || "";
const contains = (a, b) => ` ${a} `.includes(` ${b} `);

/**
 * Pairs section indexes: registry > same heading > one contains the other.
 * `porPosicion`: the two page headers when their headings say different things.
 * 🪤 Any two pages have a first section: those are crops to look at, not sections compared.
 */
export function pairSections(mockup, web, byHand = []) {
  const pairs = new Map();
  const taken = new Set();
  const pass = (matches) => {
    mockup.forEach((m, i) => {
      if (pairs.has(i)) return;
      const j = web.findIndex((w, k) => !taken.has(k) && matches(norm(title(m)), norm(title(w)), i, k));
      if (j < 0) return;
      pairs.set(i, j);
      taken.add(j);
    });
  };
  pass((a, b) => byHand.some(([x, y]) => norm(x) === a && norm(y) === b));
  pass((a, b) => a !== "" && a === b);
  pass((a, b) => a !== "" && b !== "" && (contains(a, b) || contains(b, a)));
  const byHeading = [...pairs].sort((x, y) => x[0] - y[0]);
  pass((a, b, i, k) => i === 0 && k === 0 && a !== "" && b !== "");
  return {
    pairs: byHeading,
    porPosicion: pairs.size > byHeading.length ? [[0, 0]] : [],
    soloMaqueta: mockup.map((_, i) => i).filter((i) => !pairs.has(i)),
    soloWeb: web.map((_, k) => k).filter((k) => !taken.has(k)),
  };
}

/** Indexes (in the pair list) outside the longest run that keeps the mockup's order. */
function moved(webOrder) {
  const best = webOrder.map(() => 1);
  const from = webOrder.map(() => -1);
  webOrder.forEach((v, i) => {
    for (let k = 0; k < i; k++) if (webOrder[k] < v && best[k] + 1 > best[i]) [best[i], from[i]] = [best[k] + 1, k];
  });
  const kept = new Set();
  for (let i = best.indexOf(Math.max(...best)); i >= 0; i = from[i]) kept.add(i);
  return webOrder.map((_, i) => i).filter((i) => !kept.has(i));
}

/** Median of what the left margin leaves: the widest text depends on the data, the margin does not. */
const usefulWidth = (sections) => sections.map((s) => s.ancho).sort((a, b) => a - b)[sections.length >> 1];

/** @returns {{campo: string, seccion: string, donde: string, maqueta: unknown, web: unknown}[]} */
export function compareSections(mockup, web, pairs) {
  const out = [];
  if (pairs.length === 0) return out;
  const [wm, ww] = [usefulWidth(pairs.map(([i]) => mockup[i])), usefulWidth(pairs.map(([, k]) => web[k]))];
  if (Math.abs(wm - ww) > 16) out.push({ campo: "ancho", seccion: "*", donde: "ancho útil", maqueta: wm, web: ww });

  for (const i of moved(pairs.map(([, k]) => k))) {
    const [m, w] = pairs[i];
    out.push({ campo: "orden", seccion: title(mockup[m]), donde: title(mockup[m]), maqueta: m + 1, web: w + 1 });
  }

  const known = new Set(mockup.flatMap((s) => s.fonts));
  for (const [i, k] of pairs) {
    const seccion = title(mockup[i]);
    for (const font of web[k].fonts) {
      if (!known.has(font)) out.push({ campo: "letra", seccion, donde: "algún texto", maqueta: [...known].join(", "), web: font });
    }
    const left = [...web[k].heads];
    for (const h of mockup[i].heads) {
      const at = left.findIndex((x) => norm(h.text) !== "" && norm(x.text) === norm(h.text));
      if (at < 0) continue;
      const [x] = left.splice(at, 1);
      const add = (campo, maqueta, deWeb) => out.push({ campo, seccion, donde: h.text, maqueta, web: deWeb });
      if (x.font !== h.font) add("letra", h.font, x.font);
      if (Math.abs(x.size - h.size) > 1) add("tamaño", h.size, x.size);
      if (x.weight !== h.weight || x.stretch !== h.stretch) add("grosor", `${h.weight} ${h.stretch}`, `${x.weight} ${x.stretch}`);
      if (x.color !== h.color) add("color", h.color, x.color);
    }
  }
  return out;
}

/** One line per difference, with the widths where it shows. */
export function mergeWidths(byWidth) {
  const seen = new Map();
  for (const [width, diffs] of Object.entries(byWidth)) {
    for (const d of diffs) {
      const key = JSON.stringify(d);
      if (!seen.has(key)) seen.set(key, { ...d, anchos: [] });
      seen.get(key).anchos.push(Number(width));
    }
  }
  return [...seen.values()];
}

/**
 * A deviation silences a difference only if it names its field (`campo`), its
 * section (or "*") and, when it has one, the value that was accepted (`web`).
 */
export function markAccepted(diffs, deviations = []) {
  return diffs.map((d) => {
    const ok = deviations.find(
      (x) =>
        x.campo === d.campo &&
        (x.seccion === "*" || norm(x.seccion) === norm(d.seccion)) &&
        (x.donde === undefined || norm(x.donde) === norm(d.donde)) &&
        (x.web === undefined || x.web === d.web),
    );
    return ok ? { ...d, aceptada: ok } : d;
  });
}

export function resolveScreen(registry, name) {
  const entry = registry.pantallas.find((p) => p.pantalla === name);
  if (!entry) throw new Error(`No está «${name}». Pantallas: ${registry.pantallas.map((p) => p.pantalla).join(", ")}`);
  if (!entry.maqueta) throw new Error(`«${name}» está sin maqueta vigente en un archivo: ${entry.nota ?? "ver el registro"}`);
  return entry;
}

/** Whether `pathname` is one of the addresses in a registry's `ruta`; with none in it, any is. */
function onRoute(ruta, pathname) {
  const routes = ruta.split(/[\s,]+/).filter((t) => t.startsWith("/"));
  const fits = (route) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`).test(pathname);
  return routes.length === 0 || routes.some(fits);
}

/**
 * Why a page is not the screen asked for, or null. `screen`: the site's own status
 * screen (StatusScreen, data-st); `asked`, the address opened; `url`, where the browser ended. 🪤 The status code
 * is not enough: an unknown /eventos/999999 is streamed, and answers 200 with the
 * 404 inside; and a redirect ends in another page with a 200.
 */
export function pageProblem({ pantalla, ruta }, { status, screen, url, asked }) {
  if (new URL(url).origin !== new URL(asked).origin) return `acaba en ${url}: es otra web`;
  if (status === 404 || screen === "404") return pantalla === "errores" ? null : "es la página de error 404: no existe";
  if (status >= 400) return `responde ${status}`;
  if (screen === "error") return "es la pantalla de error de la web";
  return onRoute(ruta, new URL(url).pathname) ? null : `acaba en ${url}: no es la pantalla pedida (${ruta})`;
}

/** The report's first line. Nothing paired is nothing compared: never «0 avisos». */
export function headline(open, pairsByWidth) {
  const empty = Object.keys(pairsByWidth).filter((w) => pairsByWidth[w] === 0);
  if (empty.length === Object.keys(pairsByWidth).length)
    return "SIN COMPARAR: ningún titular de la web casa con la maqueta, no hay lista de avisos. Mirar los recortes, o apuntar los «pares» en el registro";
  const sites = new Set(open.map((d) => `${d.seccion}|${d.donde}`)).size;
  return `Avisos: ${sites} sitios, ${open.length} diferencias${empty.length ? ` (nada emparejado a ${empty.join(" y ")}: ese ancho, sin comparar)` : ""}`;
}

/** [top, height] pieces of a crop, each one readable. */
export function slices(height, max) {
  const out = [];
  for (let y = 0; y < height; y += max) out.push([y, Math.min(max, height - y)]);
  return out;
}

// ------------------------------------------------------------------- browser

/** Runs inside the page: its outer sections with their headings, fonts and useful width. */
function readSections() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  // next/font names («__Saira_ab12cd») and plain ones read the same
  const font = (s) => s.split(",")[0].replace(/["']/g, "").replace(/^_+|_[0-9a-f]{6}$/g, "").replace(/_/g, " ").trim();
  const all = [...document.querySelectorAll("section")].filter((s) => visible(s) && !s.closest("footer"));
  return all
    .filter((s) => !all.some((o) => o !== s && o.contains(s)))
    .map((s) => {
      const r = s.getBoundingClientRect();
      const fonts = new Set();
      let left = Infinity;
      for (const el of s.querySelectorAll("*")) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !visible(el)) continue;
        fonts.add(font(getComputedStyle(el).fontFamily));
        const t = el.getBoundingClientRect();
        if (t.left >= 0 && t.right <= innerWidth && t.width >= 5) left = Math.min(left, t.left);
      }
      return {
        y: Math.round(r.top + scrollY),
        h: Math.round(r.height),
        label: s.getAttribute("aria-label") ?? "",
        fonts: [...fonts],
        ancho: Math.round(Number.isFinite(left) ? innerWidth - 2 * left : innerWidth),
        heads: [...s.querySelectorAll("h1,h2,h3")].filter(visible).map((h) => {
          const c = getComputedStyle(h);
          return {
            text: h.innerText.replace(/\s+/g, " ").trim().slice(0, 70),
            font: font(c.fontFamily),
            size: parseFloat(c.fontSize),
            weight: c.fontWeight,
            stretch: c.fontStretch,
            color: c.color,
          };
        }),
      };
    });
}

/**
 * It only looks: nothing that is not a read leaves the browser. On the context and
 * before its first page: on the page, a tab it opened would send its first request.
 */
const onlyReads = (context) =>
  context.route("**/*", (r) => (["GET", "HEAD"].includes(r.request().method()) ? r.continue() : r.abort()));

/** A new folder inside `parent`, so that a run never touches what was there. */
export function freshDir(parent) {
  mkdirSync(parent, { recursive: true });
  return mkdtempSync(path.join(parent, `${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}-`));
}

/** The next event's page, from the site's own home: a number in the registry expires. */
export async function nextEvent(browser, base) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    await onlyReads(context);
    const page = await context.newPage();
    await page.goto(new URL("/", base).href, { waitUntil: "load", timeout: 60_000 });
    const link = page.getByRole("link", { name: /^Ver la cartelera del / }).first();
    const href = await link.getAttribute("href", { timeout: 10_000 }).catch(() => null);
    if (!href) throw new Error(`La portada de ${base.origin} no anuncia próximo evento: da su dirección con --web`);
    const url = new URL(href, base);
    if (url.origin !== base.origin || !/^\/eventos\/\d+$/.test(url.pathname))
      throw new Error(`El próximo evento de la portada lleva a «${href}», que no es un evento de ${base.origin}: da su dirección con --web`);
    return url.href;
  } finally {
    await context.close();
  }
}

/** `entry`: the registry's, for the web's side; null for the mockup's file. */
async function open(browser, url, width, entry = null) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: "dark",
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await onlyReads(context);
  const page = await context.newPage();
  const response = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
  // lazy photos and the bands that wait to be seen
  for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 800) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  // after the wait: a streamed 404 is painted once the page hydrates
  const screen = await page.evaluate(() => document.querySelector(".est[data-st]")?.getAttribute("data-st") ?? null);
  const problem = entry && pageProblem(entry, { status: response?.status() ?? 0, screen, url: page.url(), asked: url });
  if (problem) throw new Error(`No se ha comparado nada: ${url} ${problem}`);
  const sections = await page.evaluate(readSections);
  const broken = await page.evaluate(
    () => [...document.images].filter((i) => i.checkVisibility() && i.complete && i.naturalWidth === 0).length,
  );
  // the broadcast screen of /en-vivo: in every state with an event, in none without
  const live = await page.evaluate(() => document.querySelector(".dir .tvw") !== null);
  const shot = await page.screenshot({ fullPage: true });
  await context.close();
  return { sections, broken, live, shot };
}

/** Saves mockup | web (or the only side there is) in readable pieces. */
async function saveCrops(sharp, dir, name, width, sides) {
  const GAP = 20;
  const crops = [];
  for (const side of sides) {
    if (!side) {
      crops.push(null);
      continue;
    }
    const { height: total } = await sharp(side.shot).metadata();
    const top = Math.max(0, side.section.y);
    crops.push({ shot: side.shot, top, height: Math.min(side.section.h, total - top) });
  }
  const tall = Math.max(...crops.map((c) => c?.height ?? 0));
  const files = [];
  for (const [n, [y, h]] of slices(tall, MAX_CROP[width]).entries()) {
    const composite = [];
    for (const [i, c] of crops.entries()) {
      if (!c || y >= c.height) continue;
      const input = await sharp(c.shot)
        .extract({ left: 0, top: c.top + y, width, height: Math.min(h, c.height - y) })
        .toBuffer();
      composite.push({ input, left: i * (width + GAP), top: 0 });
    }
    const joined = await sharp({ create: { width: width * 2 + GAP, height: h, channels: 3, background: "#ff00ff" } })
      .composite(composite)
      .png()
      .toBuffer();
    const file = path.join(dir, `${width}-${name}${n ? `-${n + 1}` : ""}.png`);
    await sharp(joined).resize({ width: 1560, withoutEnlargement: true }).png().toFile(file);
    files.push(file);
  }
  return files;
}

function findRegistry() {
  if (process.env.JUEZ_REGISTRO) return process.env.JUEZ_REGISTRO;
  let dir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  for (let up = path.dirname(dir); up !== dir; dir = up, up = path.dirname(dir)) {
    if (existsSync(path.join(up, REGISTRO))) return path.join(up, REGISTRO);
  }
  return REGISTRO;
}

const slug = (text) => norm(text).replace(/ /g, "-").slice(0, 32) || "sin-titulo";
const two = (n) => String(n + 1).padStart(2, "0");

async function main(argv) {
  const option = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i < 0 ? undefined : argv.splice(i, 2)[1];
  };
  const [webBase, registryFile, output] = [option("web") ?? "https://mmastatus.app", option("registro") ?? findRegistry(), option("salida")];
  const registry = JSON.parse(readFileSync(registryFile, "utf8"));
  const [name] = argv;
  if (!name) {
    for (const p of registry.pantallas) console.log(`${p.pantalla.padEnd(20)} ${p.ruta.padEnd(22)} ${p.maqueta ?? "(sin maqueta vigente)"}`);
    return;
  }

  const started = Date.now();
  const entry = resolveScreen(registry, name);
  const mockupFile = path.resolve(path.dirname(registryFile), registry.base ?? ".", entry.maqueta);
  if (!existsSync(mockupFile)) throw new Error(`No existe la maqueta ${mockupFile}`);
  const base = new URL(webBase);
  const dir = freshDir(output ?? path.join(tmpdir(), "juez-maquetas", name));

  const { chromium } = await import("playwright");
  const { default: sharp } = await import("sharp");
  const browser = await chromium.launch();
  const diffs = {};
  const paired = {};
  let url = base.href;
  let noLive = false;
  const files = [];
  const notes = new Set();
  try {
    if (base.pathname === "/") {
      url = entry.ejemplo === "proximo-evento" ? await nextEvent(browser, base) : new URL(entry.ejemplo, base).href;
    }
    await Promise.all(
      WIDTHS.map(async (width) => {
        const [m, w] = await Promise.all([
          open(browser, pathToFileURL(mockupFile).href, width),
          open(browser, url, width, entry),
        ]);
        if (entry.necesita === "velada" && !w.live) noLive = true;
        if (m.broken) notes.add(`la maqueta tiene ${m.broken} fotos rotas: esas no se pueden juzgar`);
        if (w.broken) notes.add(`la web tiene ${w.broken} fotos rotas`);
        const { pairs, porPosicion, soloMaqueta, soloWeb } = pairSections(m.sections, w.sections, entry.pares);
        paired[width] = pairs.length;
        diffs[width] = compareSections(m.sections, w.sections, pairs);
        const of = (page, i) => ({ shot: page.shot, section: page.sections[i] });
        const into = path.join(dir, String(width));
        mkdirSync(into, { recursive: true });
        for (const [i, k] of pairs) files.push(...(await saveCrops(sharp, into, `${two(i)}-${slug(title(m.sections[i]))}`, width, [of(m, i), of(w, k)])));
        for (const [i, k] of porPosicion) {
          const [a, b] = [title(m.sections[i]), title(w.sections[k])];
          notes.add(`juntas solo por ir las primeras, SIN COMPARAR (mirar el recorte): «${a}» | «${b}»`);
          files.push(...(await saveCrops(sharp, into, `${two(i)}-SIN-COMPARAR-${slug(a)}`, width, [of(m, i), of(w, k)])));
        }
        for (const i of soloMaqueta) {
          if (width === 1440) notes.add(`solo en la maqueta: «${title(m.sections[i]) || "(sin titular)"}»`);
          files.push(...(await saveCrops(sharp, into, `${two(i)}-SOLO-MAQUETA-${slug(title(m.sections[i]))}`, width, [of(m, i), null])));
        }
        for (const k of soloWeb) {
          if (width === 1440) notes.add(`solo en la web: «${title(w.sections[k]) || "(sin titular)"}»`);
          files.push(...(await saveCrops(sharp, into, `${two(k)}-SOLO-WEB-${slug(title(w.sections[k]))}`, width, [null, of(w, k)])));
        }
      }),
    );
  } finally {
    await browser.close();
  }

  const result = markAccepted(mergeWidths(diffs), entry.desviaciones);
  const open_ = result.filter((d) => !d.aceptada);
  const line = (d) => `  ${d.campo.padEnd(7)} ${d.seccion === "*" ? "" : `[${d.seccion}] `}«${d.donde}» ${d.maqueta} → ${d.web} (${d.anchos.join(" y ")})`;
  console.log(`${name} · ${url}\nmaqueta ${mockupFile}${entry.parcial ? `\n⚠️ maqueta parcial: ${entry.parcial}` : ""}`);
  if (noLive) {
    const warning = `⚠️ NO HAY VELADA EN DIRECTO: ${url} enseña ahora «La sala», y la maqueta es de una noche de velada. Lo de abajo NO vale para juzgar «${name}»`;
    notes.add(warning);
    console.log(`\n${warning}`);
  } else console.log(`\n${headline(open_, paired)}`);
  if (noLive || Object.values(paired).every((n) => n === 0)) process.exitCode = 1;
  open_.forEach((d) => console.log(line(d)));
  console.log(`\nAceptadas: ${result.length - open_.length}`);
  result.filter((d) => d.aceptada).forEach((d) => console.log(`${line(d)} · ${d.aceptada.motivo} (${d.aceptada.decidido_por}, ${d.aceptada.fecha})`));
  console.log("\nCambios decididos después de la maqueta (para mirar los recortes):");
  (entry.desviaciones ?? []).filter((x) => !x.campo).forEach((x) => console.log(`  [${x.seccion}] ${x.que} · ${x.motivo} (${x.decidido_por}, ${x.fecha})`));
  console.log("\nNotas:");
  notes.forEach((n) => console.log(`  ${n}`));
  writeFileSync(path.join(dir, "informe.json"), JSON.stringify({ name, url, avisos: open_, aceptadas: result.filter((d) => d.aceptada), notas: [...notes], recortes: files.sort() }, null, 1));
  console.log(`\n${files.length} recortes en ${dir} · ${((Date.now() - started) / 1000).toFixed(0)} s. Hay que MIRARLOS TODOS.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
