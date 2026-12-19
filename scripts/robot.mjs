// [n-29] The robot user: presses EVERYTHING on every page, as nobody does by hand.
//
// Why: 87 browser test files carry 167 clicks, each one aimed at one place.
// Nothing pressed every button, tab and dropdown of every page, so a control
// covered by an invisible layer (13-dic) or an error that only fires on a click
// went unseen until the owner found it.
//
// On each route × width, from a freshly opened page, it clicks every visible
// button, tab, fold and dropdown, one at a time, and (unless --corto) visits once
// every distinct internal link it saw along the whole run. A fault is:
//   · no-recibe-clic: a control that does not get the click, and WHAT covers it
//     (document.elementFromPoint at its centre). A failure on a page that already
//     had other clicks is retried on a fresh one before it counts; once a cover
//     has stolen a full click, other controls under the same cover fail at once;
//   · error-js: an uncaught exception or a console.error, on load or after a click;
//   · http: a response >= 400 from our own origin, blamed on the click that sent
//     the request however late it answers.
// After each click it waits for the requests that click sent (≥ 350 ms, ≤ 3 s);
// what still arrives later is a fault of its click «(llegó tarde)», and each
// page waits ≥ 1.2 s after its last click before it closes;
//   · desborde: the page wider than the screen, on load or after a click;
//   · foto-rota: an image of ours that finished loading with naturalWidth 0;
//   · no-carga: a page that does not even load.
// The same fault at several widths or routes is listed once, with every place.
//
// Safety, always: only GET and HEAD leave the browser (anything else is aborted
// in page.route), forms are stopped before they submit, nothing is typed, there
// is no log-in, and every third-party request (YouTube, analytics, ufc.com…) is
// cut; third-party photos get a canned 1×1 one so the page keeps its shape. Our
// own analytics (/_vercel/*) is cut too.
//
// Usage: node scripts/robot.mjs [--web URL] [--corto] [--anchos 390,1440] [--rutas /a,/b …]
//                               [--paralelo N] [--sabotaje] [--tope-min M]
//   --web       default http://localhost:$E2E_PORT (3100, the e2e server of playwright.config.ts)
//   --corto     no link visiting: the run for production
//   --rutas     default the shared list, e2e/rutas-paginas.json (also the old-design judge's);
//               «el próximo evento» is the first /eventos/<id> that /eventos shows
//   --paralelo  pages at a time, default 2 (polite with production and with Neon)
//   --sabotaje  the negative control: an invisible layer over the whole page and
//               an injected error, on every page; the run MUST come out with faults
//   --tope-min  time budget for the whole run (routes, then links), default 9 minutes;
//               what is left is said in the report, never silently dropped
// Output: <tmp>/robot-<timestamp>/ with a screenshot per route × width, informe.md
// and informe.json. Exit code 1 when there are faults, 2 when it could not run,
// 3 when time ran out before the walk ended (no faults, but not a pass either).
// Known limits (Codex, 19-dic; accepted for now): controls that only appear
// after another click (a dropdown's items) are not clicked, nor are <select>
// options chosen; a fault that needs two clicks in a row ends in Notas; a JS
// error more than ~3 s after its click may be blamed on a later one.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTES_FILE = path.join(HERE, "..", "e2e", "rutas-paginas.json");
// The house rule: whoever identifies itself to a website says this and nothing else.
const USER_AGENT = "MMAStatusBot/1.0 (+https://mmastatus.app)";
const CONTROLS = [
  "button",
  "summary",
  "select",
  "[role=tab]",
  "[role=button]",
  "[role=switch]",
  "[role=combobox]",
  "[aria-haspopup]:not([aria-haspopup=false])",
].join(", ");
// Our own blocking shows up in the console as this: it is not the site's fault.
const OWN_NOISE = /net::ERR_BLOCKED_BY_CLIENT|^Failed to load resource: the server responded with a status of \d+/;
const FORM_MARK = "[robot] formulario cortado";
// Transparent: a coloured pixel turned every fighter photo into a solid block
// in the screenshots (19-dic), and those are for looking at.
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

// ---------------------------------------------------------------- pure parts

/** The routes shared with e2e/diseno-viejo.spec.ts. */
export function sharedRoutes() {
  const { rutas, proximo } = JSON.parse(readFileSync(ROUTES_FILE, "utf8"));
  return { rutas, proximo };
}

export function parseArgs(argv, env = process.env) {
  const o = {
    web: `http://localhost:${env.E2E_PORT || 3100}`,
    corto: false,
    anchos: [390, 1440],
    rutas: sharedRoutes().rutas,
    paralelo: 2,
    sabotaje: false,
    topeMin: 9,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${flag} necesita un valor`);
      return v;
    };
    if (flag === "--web") o.web = value().replace(/\/+$/, "");
    else if (flag === "--corto") o.corto = true;
    else if (flag === "--sabotaje") o.sabotaje = true;
    else if (flag === "--anchos") {
      o.anchos = value().split(",").map(Number);
      if (!o.anchos.every((w) => Number.isInteger(w) && w >= 200 && w <= 4000)) throw new Error(`--anchos no válidos: ${argv[i]}`);
    } else if (flag === "--paralelo") {
      o.paralelo = Number(value());
      if (!Number.isInteger(o.paralelo) || o.paralelo < 1 || o.paralelo > 8) throw new Error(`--paralelo entre 1 y 8`);
    } else if (flag === "--tope-min") {
      o.topeMin = Number(value());
      if (!(o.topeMin > 0)) throw new Error("--tope-min tiene que ser un número de minutos");
    } else if (flag === "--rutas") {
      const rutas = [];
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) rutas.push(...argv[++i].split(",").filter(Boolean));
      if (!rutas.length) throw new Error("--rutas necesita al menos una ruta");
      const { proximo } = sharedRoutes();
      const bad = rutas.find((r) => r !== proximo && !r.startsWith("/"));
      // 🪤 Git Bash rewrites «/contacto» as a Windows path before node sees it.
      if (bad) throw new Error(`Ruta no válida: «${bad}». Desde Git Bash, MSYS_NO_PATHCONV=1 delante del comando.`);
      o.rutas = rutas;
    } else throw new Error(`No conozco ${flag}`);
  }
  return o;
}

/** What to do with a request: "continue", "abort" or "fake-image". */
export function requestPolicy({ url, method, resourceType }, origin) {
  if (method !== "GET" && method !== "HEAD") return "abort";
  let u;
  try {
    u = new URL(url);
  } catch {
    return "abort";
  }
  if (u.protocol === "data:" || u.protocol === "blob:") return "continue";
  if (u.origin !== origin) return resourceType === "image" ? "fake-image" : "abort";
  if (u.pathname.startsWith("/_vercel/")) return "abort";
  return "continue";
}

/** A link worth visiting, as path + query; null when it is not a page of ours. */
export function internalLink(href, pageUrl, origin) {
  let u;
  try {
    u = new URL(href, pageUrl);
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  if (/^\/(api|_next|_vercel)\//.test(u.pathname)) return null;
  // Files (feeds, the sitemap, photos, calendars) are not pages.
  if (/\.[a-z0-9]{2,5}$/i.test(u.pathname)) return null;
  u.hash = "";
  u.searchParams.delete("_rsc");
  return u.pathname + u.search;
}

/** One entry per fault (type + detail), with every «what» and every place it was seen. */
export function dedupe(faults) {
  const byKey = new Map();
  for (const f of faults) {
    const key = `${f.tipo}\u0000${f.detalle}`;
    const entry = byKey.get(key) ?? { tipo: f.tipo, detalle: f.detalle, que: [], donde: [] };
    if (f.que && !entry.que.includes(f.que)) entry.que.push(f.que);
    if (!entry.donde.includes(f.donde)) entry.donde.push(f.donde);
    byKey.set(key, entry);
  }
  return [...byKey.values()];
}

const NAMES = {
  "no-recibe-clic": "No recibe el clic",
  "error-js": "Error de JavaScript",
  http: "Respuesta 400 o más",
  desborde: "La página se sale por la derecha",
  "foto-rota": "Foto rota",
  "no-carga": "La página no carga",
};

export function summaryLine(r) {
  const n = r.averias.length;
  return (
    `${n} ${n === 1 ? "avería" : "averías"} · ${r.controles.pulsados} de ${r.controles.vistos} controles pulsados` +
    ` · ${r.enlaces.visitados} de ${r.enlaces.distintos} enlaces internos visitados` +
    `${r.enlaces.sinVisitar ? ` (${r.enlaces.sinVisitar} sin visitar por tiempo)` : ""}` +
    ` · ${r.paginas} páginas × ancho · ${r.segundos} s` +
    (r.paginasSinRecorrer || r.controles.sinPulsar
      ? ` · ⚠ sin recorrer por tiempo: ${r.paginasSinRecorrer ?? 0} páginas × ancho y ${r.controles.sinPulsar ?? 0} controles`
      : "")
  );
}

export function renderReport(r) {
  const lines = [
    `# Usuario robot · ${r.web}${r.corto ? " (corto: sin visitar enlaces)" : ""}`,
    "",
    summaryLine(r),
    "",
    `Cortado por seguridad: ${r.bloqueadas.escritura} peticiones que no eran de lectura, ${r.bloqueadas.terceros} de terceros, ${r.bloqueadas.formularios} formularios.`,
    "",
    "## Averías",
    "",
  ];
  if (!r.averias.length) lines.push("Ninguna.");
  for (const a of r.averias) {
    lines.push(`- **${NAMES[a.tipo] ?? a.tipo}** · ${a.detalle}`);
    if (a.que.length) lines.push(`  - qué: ${a.que.slice(0, 5).join(" · ")}${a.que.length > 5 ? ` (y ${a.que.length - 5} más)` : ""}`);
    lines.push(`  - dónde: ${a.donde.slice(0, 8).join(", ")}${a.donde.length > 8 ? ` (y ${a.donde.length - 8} más)` : ""}`);
  }
  if (r.notas.length) lines.push("", "## Notas (no cuentan como avería)", "", ...r.notas.map((n) => `- ${n}`));
  lines.push("", "## Fotos", "", ...r.capturas.map((c) => `- ${c}`), "");
  return lines.join("\n");
}

const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[^\w/?=-]/g, "")
    .replace(/[/?=]+/g, "-")
    .replace(/^-+|-+$/g, "") || "inicio";

// ---------------------------------------------------------------- the browser

/** Runs inside the page, before any of its scripts. */
function pageGuards({ sabotaje, formMark }) {
  if (window.top !== window) return;
  // Forms never leave: stopped before React (on the root) or the browser see them.
  window.addEventListener(
    "submit",
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      console.debug(formMark);
    },
    true,
  );
  if (!sabotaje) return;
  addEventListener("DOMContentLoaded", () => {
    const layer = document.createElement("div");
    layer.setAttribute("data-robot-sabotaje", "capa");
    layer.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:transparent";
    document.body.append(layer);
    setTimeout(() => {
      throw new Error("sabotaje del robot: error inyectado");
    }, 0);
  });
}

/** Indexes (in querySelectorAll order) and names of the controls a person could press. */
function listControls(selector) {
  const out = [];
  document.querySelectorAll(selector).forEach((el, index) => {
    if (el.matches("input, textarea, a[href]") || el.closest("[inert]")) return;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0) || !el.checkVisibility({ visibilityProperty: true })) return;
    const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50);
    if (/iniciar sesi[oó]n|log ?in|sign ?in/i.test(name)) return;
    out.push({ index, name: name || "(sin nombre)", tag: el.getAttribute("role") || el.tagName.toLowerCase() });
  });
  return out;
}

/** What sits on top of `el` at its centre, said so a person can find it. */
function whatCovers(el) {
  const describe = (n) => {
    const cls = [...n.classList].slice(0, 2).map((c) => `.${c}`).join("");
    const data = [...n.attributes].find((a) => a.name.startsWith("data-"));
    const text = (n.getAttribute("aria-label") || n.innerText || "").replace(/\s+/g, " ").trim().slice(0, 30);
    return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${cls}${data ? `[${data.name}]` : ""}${text ? ` «${text}»` : ""}`;
  };
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return "no tiene caja: se ha escondido";
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return "se queda fuera de la pantalla";
  const top = document.elementFromPoint(x, y);
  if (!top) return "no hay nada en su centro";
  if (top === el || el.contains(top)) return "nada lo tapa: no se queda quieto o tarda en responder";
  return `lo tapa ${describe(top)}`;
}

function brokenImages(origin) {
  return [...document.images]
    .filter((img) => img.complete && img.naturalWidth === 0 && (img.currentSrc || img.src))
    .map((img) => new URL(img.currentSrc || img.src, location.href))
    .filter((u) => u.origin === origin)
    .map((u) => u.pathname + u.search);
}

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0);

async function settle(page) {
  // Streamed Suspense boundaries revealed (as e2e/helpers.ts esperarHidratacion):
  // a click before hydration does nothing and would read as a dead control.
  await page
    .waitForFunction(() => document.readyState === "complete" && !document.querySelector('div[hidden][id^="S:"]'), null, { timeout: 8000 })
    .catch(() => {});
  await page.waitForTimeout(500);
}

async function scrollThrough(page) {
  await page
    .evaluate(async () => {
      const step = Math.max(innerHeight, 400);
      for (let y = 0; y < document.documentElement.scrollHeight && y < 40000; y += step) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 40));
      }
      scrollTo({ top: 0, behavior: "instant" });
    })
    .catch(() => {});
  await page.waitForTimeout(400);
}

/** A browser context with every safety on, counting what it cut. */
async function safeContext(browser, opts, width, counts) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 900 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
    userAgent: USER_AGENT,
  });
  await ctx.addInitScript(pageGuards, { sabotaje: opts.sabotaje, formMark: FORM_MARK });
  await ctx.route("**/*", (route) => {
    const req = route.request();
    const verdict = requestPolicy({ url: req.url(), method: req.method(), resourceType: req.resourceType() }, opts.origin);
    if (verdict === "continue") return route.continue().catch(() => {});
    if (req.method() !== "GET" && req.method() !== "HEAD") counts.escritura++;
    else counts.terceros++;
    if (verdict === "fake-image") return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1X1 }).catch(() => {});
    return route.abort("blockedbyclient").catch(() => {});
  });
  return ctx;
}

/**
 * Listens to one page: errors, our own >= 400, cut forms. Every entry carries
 * `causa`, the click it belongs to ({ id: 0 } = the load): for a response, the
 * click that was current when its REQUEST left (so a slow 500 is blamed on the
 * control that asked for it, however late it comes); for an error, the click
 * current when it fired. `log` is emptied by the caller.
 */
function watch(page, origin, counts) {
  const log = [];
  const click = { id: 0, label: null };
  const asked = new WeakMap();
  const inflight = new Map();
  const now = () => ({ id: click.id, label: click.label });
  page.on("pageerror", (e) => log.push({ tipo: "error-js", detalle: String(e?.message ?? e).split("\n")[0].slice(0, 200), causa: now() }));
  page.on("console", (m) => {
    if (m.type() === "debug" && m.text() === FORM_MARK) counts.formularios++;
    if (m.type() !== "error" || OWN_NOISE.test(m.text())) return;
    log.push({ tipo: "error-js", detalle: m.text().split("\n")[0].slice(0, 200), causa: now() });
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(origin + "/")) return;
    asked.set(req, now());
    inflight.set(req, Date.now());
  });
  const done = (req) => inflight.delete(req);
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  page.on("response", (res) => {
    if (res.status() < 400) return;
    const u = new URL(res.url());
    if (u.origin !== origin) return;
    u.searchParams.delete("_rsc");
    log.push({ tipo: "http", detalle: `${res.status()} ${u.pathname}${u.search}`, causa: asked.get(res.request()) ?? now() });
  });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  /**
   * Waits until at least `min` ms have passed since `since` and none of our
   * requests that left after `since` is still open (for 250 ms in a row), at most
   * `cap` ms. A fixed 350 ms lost every 500 that took longer (19-dic review).
   */
  const quiet = async (since, { min = 350, cap = 3000 } = {}) => {
    let calmSince = null;
    for (;;) {
      const t = Date.now();
      if (t - since >= cap) return;
      const open = [...inflight.values()].some((started) => started >= since);
      if (open) calmSince = null;
      else calmSince ??= t;
      if (t - since >= min && calmSince !== null && t - calmSince >= 250) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  return { log, click, quiet };
}

async function walkRoute(browser, opts, job, state) {
  const { ruta, url, width } = job;
  const where = `${ruta} @${width}`;
  const ctx = await safeContext(browser, opts, width, state.bloqueadas);
  const page = await ctx.newPage();
  // Something a button opens in a new tab is not followed.
  ctx.on("page", (p) => p.close().catch(() => {}));
  const { log, click, quiet } = watch(page, opts.origin, state.bloqueadas);
  const fault = (f) => state.faults.push({ ...f, donde: where, orden: job.orden });
  const keyOf = (f) => `${f.tipo}\u0000${f.detalle}`;
  // What has not been read from the log yet starts here.
  let read = 0;
  const take = () => {
    const out = log.slice(read);
    read = log.length;
    return out;
  };
  let onLoad = new Set();
  /**
   * What came in after its own click had been read: it is still a fault, of the
   * click it belongs to (a response knows which click asked for it).
   */
  const late = (entries) => {
    for (const { causa, ...f } of entries) {
      if (onLoad.has(keyOf(f))) continue;
      fault({ ...f, que: causa?.id ? `tras pulsar ${causa.label} (llegó tarde)` : "al cargar (llegó tarde)" });
    }
  };
  const open = async () => {
    late(take());
    log.length = 0;
    read = 0;
    const res = await page.goto(url, { waitUntil: "load", timeout: 45_000 });
    await settle(page);
    return res;
  };
  let controls = [];
  const relist = async () => {
    const found = await page.evaluate(listControls, CONTROLS);
    const all = await page.$$(CONTROLS);
    controls = found.map((c) => ({ ...c, handle: all[c.index] }));
  };
  try {
    try {
      await open();
    } catch (e) {
      fault({ tipo: "no-carga", detalle: ruta, que: String(e?.message ?? e).split("\n")[0].slice(0, 160) });
      return;
    }
    // ----- on load
    await scrollThrough(page);
    for (const src of await page.evaluate(brokenImages, opts.origin).catch(() => [])) fault({ tipo: "foto-rota", detalle: src, que: "al cargar" });
    const extra = await overflow(page);
    const wideOnLoad = extra > 1;
    if (wideOnLoad) fault({ tipo: "desborde", detalle: ruta, que: `${extra} px de más al cargar` });
    if (opts.guardar) {
      const file = `${slug(ruta)}-${width}.jpg`;
      const height = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 900);
      await page
        .screenshot({ path: path.join(opts.dir, file), type: "jpeg", quality: 60, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, 12000) } })
        .then(() => state.capturas.push(file))
        .catch((e) => state.notas.push(`sin foto de ${where}: ${String(e?.message ?? e).split("\n")[0]}`));
    }
    for (const href of await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href"))).catch(() => [])) {
      const link = internalLink(href, page.url(), opts.origin);
      if (link) state.links.add(link);
    }
    const loaded = take();
    onLoad = new Set(loaded.map(keyOf));
    // (an extra `causa` field is harmless: dedupe keeps only tipo, detalle, que and donde)
    for (const f of loaded) fault({ ...f, que: "al cargar" });

    // ----- every control, one at a time
    await relist();
    const wanted = controls.map(({ index, name, tag }) => ({ index, name, tag }));
    state.controles.vistos += wanted.length;
    // Covers that already stole a full click on this route × width: a control
    // under the same one fails at once, not after clicMs plus a reload. A layer
    // over the whole page (13-dic) cost 5 s a control and ate the budget (19-dic).
    const knownCovers = new Set();
    let lastClickAt = 0;
    let pristine = true;
    let homeUrl = page.url();
    const reopen = async () => {
      await open();
      await relist();
      pristine = true;
      homeUrl = page.url();
    };
    const find = (w) => {
      const same = controls.find((c) => c.index === w.index && c.name === w.name);
      return same ?? controls.find((c) => c.name === w.name && c.tag === w.tag);
    };
    const usable = async (c) => !!c && (await c.handle.evaluate((el) => el.isConnected && el.checkVisibility()).catch(() => false));
    const coverOf = async (c) => {
      await c.handle.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
      return c.handle.evaluate(whatCovers).catch(() => "no se pudo mirar");
    };
    const tryClick = async (c, label) => {
      late(take());
      if (knownCovers.size) {
        const cover = await coverOf(c);
        if (knownCovers.has(cover)) return { cover };
      }
      click.id++;
      click.label = label;
      lastClickAt = Date.now();
      try {
        await c.handle.click({ timeout: opts.clicMs });
        return null;
      } catch (e) {
        return { error: e };
      }
    };
    /** Clicks `w`; returns the faults it caused, or a no-click fault. */
    const press = async (w) => {
      let c = find(w);
      if (!pristine && !(await usable(c))) {
        await reopen();
        c = find(w);
      }
      if (!(await usable(c))) {
        state.notas.push(`«${w.name}» (${w.tag}) en ${where}: ya no está al volver a abrir la página`);
        return null;
      }
      const label = `«${w.name}» (${w.tag})`;
      let failed = await tryClick(c, label);
      if (failed?.error && !pristine) {
        await reopen();
        c = find(w);
        failed = (await usable(c)) ? await tryClick(c, label) : failed;
      }
      if (failed) {
        // The click did not happen: the page is as it was.
        const cover = failed.cover ?? (await coverOf(c));
        if (cover.startsWith("lo tapa ")) knownCovers.add(cover);
        return { clicked: false, faults: [{ tipo: "no-recibe-clic", detalle: label, que: cover }] };
      }
      pristine = false;
      const id = click.id;
      await quiet(lastClickAt);
      const mine = [];
      const others = [];
      for (const e of take()) (e.causa?.id === id ? mine : others).push(e);
      late(others);
      const found = mine.filter((f) => !onLoad.has(keyOf(f))).map((f) => ({ ...f, que: `tras pulsar ${label}` }));
      const px = await overflow(page);
      if (px > 1 && !wideOnLoad) found.push({ tipo: "desborde", detalle: `${ruta} tras pulsar ${label}`, que: `${px} px de más` });
      // It took us somewhere else: the next control starts from the route again.
      if (page.url() !== homeUrl) homeUrl = null;
      await page.keyboard.press("Escape").catch(() => {});
      return { clicked: true, faults: found };
    };
    for (const [i, w] of wanted.entries()) {
      if (Date.now() > opts.deadline) {
        const left = wanted.length - i;
        state.controles.sinPulsar += left;
        state.notas.push(`${where}: ${left} controles sin pulsar por tiempo (--tope-min ${opts.topeMin})`);
        break;
      }
      if (homeUrl === null) await reopen();
      const startedPristine = pristine;
      let result = await press(w);
      if (!result) continue;
      if (result.clicked) state.controles.pulsados++;
      // A fault seen on a page that had other clicks first must show again from a fresh one.
      if (result.clicked && result.faults.length && !startedPristine) {
        await reopen();
        const again = await press(w);
        const seenAgain = new Set((again?.faults ?? []).map(keyOf));
        for (const f of result.faults.filter((f) => !seenAgain.has(keyOf(f))))
          state.notas.push(`${where}: ${NAMES[f.tipo]} ${f.detalle} (${f.que}) solo salió tras otros clics; no se repite desde la página recién abierta`);
        result = { clicked: true, faults: result.faults.filter((f) => seenAgain.has(keyOf(f))) };
      }
      for (const f of result.faults) fault(f);
    }
    // What the last clicks set off may still be on its way: a slow 500 or a
    // timer's error would be lost when the page closes (19-dic review).
    if (lastClickAt) {
      await quiet(lastClickAt, { min: 1200, cap: 3000 });
      late(take());
    }
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function visitLinks(browser, opts, links, state, deadline, firstOrder) {
  const width = opts.anchos[0];
  const order = new Map(links.map((link, i) => [link, firstOrder + i]));
  const queue = [...links];
  const worker = async () => {
    const ctx = await safeContext(browser, opts, width, state.bloqueadas);
    const page = await ctx.newPage();
    const { log } = watch(page, opts.origin, state.bloqueadas);
    try {
      while (queue.length) {
        if (Date.now() > deadline) return;
        const link = queue.shift();
        const where = `enlace ${link} @${width}`;
        log.length = 0;
        try {
          await page.goto(opts.origin + link, { waitUntil: "load", timeout: 30_000 });
          await settle(page);
        } catch (e) {
          state.faults.push({ tipo: "no-carga", detalle: link, que: String(e?.message ?? e).split("\n")[0].slice(0, 160), donde: where, orden: order.get(link) });
          state.enlaces.visitados++;
          continue;
        }
        state.enlaces.visitados++;
        for (const f of log) state.faults.push({ ...f, que: "al cargar", donde: where, orden: order.get(link) });
        const px = await overflow(page);
        if (px > 1) state.faults.push({ tipo: "desborde", detalle: link, que: `${px} px de más al cargar`, donde: where, orden: order.get(link) });
      }
    } finally {
      await ctx.close().catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.paralelo, queue.length) }, worker));
  state.enlaces.sinVisitar = queue.length;
}

/** The next event: the first /eventos/<id> that /eventos shows (the card of the week goes first). */
async function resolveNext(browser, opts, state) {
  const ctx = await safeContext(browser, opts, opts.anchos[0], state.bloqueadas);
  try {
    const page = await ctx.newPage();
    await page.goto(`${opts.origin}/eventos`, { waitUntil: "load", timeout: 45_000 });
    // 🪤 At «load» the list is still streaming, outside <main>: 0 links (19-dic).
    await settle(page);
    const hrefs = await page.$$eval("main a[href]", (as) => as.map((a) => a.getAttribute("href")));
    return hrefs.map((h) => internalLink(h, page.url(), opts.origin)).find((h) => /^\/eventos\/\d+$/.test(h ?? "")) ?? null;
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * The whole run. Options as parseArgs gives them, plus `clicMs` (how long a
 * control may take to accept the click), `guardar` (screenshots and reports on
 * disk) and `dir`.
 */
/**
 * Throws when the site does not answer at all (server off, wrong port): that is
 * "could not run" (exit 2), not one «no-carga» fault per route (19-dic review).
 * Any HTTP answer, even a 500, counts as answering: that one is the web's fault.
 */
async function preflight(web) {
  try {
    await fetch(web, { method: "HEAD", redirect: "manual", headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new Error(`La web no responde en ${web} (${error?.cause?.code ?? error?.cause?.errors?.[0]?.code ?? error?.cause?.message ?? error?.message ?? "sin respuesta"}): ¿está encendido el servidor?`);
  }
}

export async function run(options) {
  const started = Date.now();
  const opts = { clicMs: 2500, guardar: true, topeMin: 9, ...options };
  opts.origin = new URL(opts.web).origin;
  await preflight(opts.web);
  // One budget for the whole run, routes and links alike (19-dic review: only
  // the links had one, and a covered page ate the 10 minutes in the routes).
  opts.deadline = started + opts.topeMin * 60_000;
  if (opts.guardar) {
    opts.dir ??= path.join(tmpdir(), `robot-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    mkdirSync(opts.dir, { recursive: true });
  }
  const state = {
    faults: [],
    notas: [],
    capturas: [],
    links: new Set(),
    controles: { vistos: 0, pulsados: 0, sinPulsar: 0 },
    enlaces: { distintos: 0, visitados: 0, sinVisitar: 0 },
    bloqueadas: { escritura: 0, terceros: 0, formularios: 0 },
  };
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  let paginas = 0;
  let paginasSinRecorrer = 0;
  try {
    const { proximo } = sharedRoutes();
    const rutas = [];
    for (const ruta of opts.rutas) {
      if (ruta !== proximo) rutas.push({ ruta, url: opts.origin + ruta });
      else {
        const next = await resolveNext(browser, opts, state);
        if (next) rutas.push({ ruta: next, url: opts.origin + next });
        else state.notas.push(`«${proximo}»: /eventos no enseña ninguno; esa ruta no se ha recorrido`);
      }
    }
    const jobs = rutas.flatMap((r) => opts.anchos.map((width) => ({ ...r, width }))).map((job, orden) => ({ ...job, orden }));
    paginas = jobs.length;
    const queue = [...jobs];
    let hechas = 0;
    const worker = async () => {
      while (queue.length && Date.now() <= opts.deadline) {
        const job = queue.shift();
        await walkRoute(browser, opts, job, state);
        opts.progreso?.(`[${++hechas}/${jobs.length}] ${job.ruta} @${job.width} · ${Math.round((Date.now() - started) / 1000)} s`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(opts.paralelo, queue.length) }, worker));
    paginasSinRecorrer = queue.length;
    if (paginasSinRecorrer)
      state.notas.push(`${paginasSinRecorrer} páginas × ancho sin recorrer por tiempo (--tope-min ${opts.topeMin}): ${queue.map((j) => `${j.ruta} @${j.width}`).join(", ")}`);

    const walked = new Set(rutas.map((r) => r.ruta));
    const links = [...state.links].filter((l) => !walked.has(l)).sort();
    state.enlaces.distintos = state.links.size;
    if (opts.corto) state.notas.push(`corto: ${links.length} enlaces internos sin visitar a propósito`);
    else await visitLinks(browser, opts, links, state, opts.deadline, jobs.length);
  } finally {
    await browser.close();
  }
  const result = {
    web: opts.origin,
    corto: opts.corto,
    sabotaje: opts.sabotaje,
    segundos: Math.round((Date.now() - started) / 1000),
    paginas,
    paginasSinRecorrer,
    controles: state.controles,
    enlaces: state.enlaces,
    bloqueadas: state.bloqueadas,
    // Pages run 2 at a time: the report follows the routes' order, not who finished first.
    averias: dedupe(state.faults.sort((a, b) => a.orden - b.orden)),
    notas: state.notas,
    capturas: state.capturas.sort(),
    carpeta: opts.dir ?? null,
  };
  if (opts.guardar) {
    writeFileSync(path.join(opts.dir, "informe.json"), JSON.stringify(result, null, 1));
    writeFileSync(path.join(opts.dir, "informe.md"), renderReport(result));
  }
  return result;
}

/**
 * 1: faults (the web is broken) · 3: no faults, but time ran out before the
 * walk ended, so «0 faults» is not a pass (Codex, 19-dic) · 0: all walked, all fine.
 * 2 (could not run) is main()'s, when run() throws.
 */
export function exitCode(r) {
  if (r.averias.length) return 1;
  if (r.paginasSinRecorrer || r.controles?.sinPulsar) return 3;
  return 0;
}

async function main(argv) {
  const opts = parseArgs(argv);
  console.log(`Robot contra ${opts.web}${opts.corto ? " (corto)" : ""}${opts.sabotaje ? " CON SABOTAJE" : ""} · ${opts.rutas.length} rutas × ${opts.anchos.join(" y ")}`);
  // A run takes minutes: say how it goes, page by page (on stderr, so stdout stays the folder + summary).
  const r = await run({ ...opts, progreso: (line) => console.error(line) });
  console.log(r.carpeta);
  console.log(summaryLine(r));
  process.exitCode = exitCode(r);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
