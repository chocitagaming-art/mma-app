import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dedupe, exitCode, internalLink, parseArgs, renderReport, requestPolicy, run, sharedRoutes } from "./robot.mjs";

const ORIGIN = "http://localhost:3100";

describe("robot · arguments", () => {
  it("defaults: the e2e server's port, both widths, the shared routes, links on, 2 pages at a time", () => {
    const o = parseArgs([], {});
    expect(o).toMatchObject({ web: "http://localhost:3100", corto: false, anchos: [390, 1440], paralelo: 2, sabotaje: false });
    expect(o.rutas).toEqual(sharedRoutes().rutas);
  });

  it("E2E_PORT moves the default port, as in playwright.config.ts", () => {
    expect(parseArgs([], { E2E_PORT: "3222" }).web).toBe("http://localhost:3222");
  });

  it("--web, --corto, --anchos, --rutas (commas or spaces), --sabotaje", () => {
    const o = parseArgs(["--web", "https://mmastatus.app/", "--corto", "--anchos", "390", "--rutas", "/a,/b", "/c", "--sabotaje"], {});
    expect(o).toMatchObject({ web: "https://mmastatus.app", corto: true, anchos: [390], rutas: ["/a", "/b", "/c"], sabotaje: true });
  });

  it("an unknown flag or a bad width stops it, it does not guess", () => {
    expect(() => parseArgs(["--anchos", "ancho"], {})).toThrow(/anchos/);
    expect(() => parseArgs(["--enviar"], {})).toThrow(/--enviar/);
  });

  it("a route that is not a path stops it: Git Bash turns «/contacto» into «C:/Program Files/Git/contacto» (19-dic)", () => {
    expect(() => parseArgs(["--rutas", "C:/Program Files/Git/contacto"], {})).toThrow(/MSYS_NO_PATHCONV/);
    expect(parseArgs(["--rutas", "el próximo evento"], {}).rutas).toEqual(["el próximo evento"]);
  });

  it("the shared list is the one of e2e/rutas-paginas.json, the next event included", () => {
    const file = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "e2e", "rutas-paginas.json"), "utf8"));
    expect(sharedRoutes()).toEqual({ rutas: file.rutas, proximo: file.proximo });
    expect(file.rutas).toContain(file.proximo);
  });
});

describe("robot · its safety rests on «reading never writes» in this web", () => {
  // The robot lets GET and HEAD through. That is only safe while no GET of the
  // web writes anything (Codex, 19-dic: «GET is not harmless by itself»). Today
  // the one write is POST /api/contacto. A new importer of db-write, or any
  // GET/HEAD next to it, turns this red and makes someone decide.
  const SRC = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "src");
  const files = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(dir, e.name)] : [],
    );
  const all = files(SRC);
  const rel = (f) => path.relative(path.join(SRC, ".."), f).split(path.sep).join("/");

  it("only POST /api/contacto writes to the database", () => {
    const writers = all.filter((f) => /from ["']@\/lib\/db-write["']/.test(readFileSync(f, "utf8"))).map(rel);
    expect(writers).toEqual(["src/app/api/contacto/route.ts"]);
  });

  it("no module that writes answers GET or HEAD", () => {
    const bad = all
      .filter((f) => {
        const s = readFileSync(f, "utf8");
        return /from ["']@\/lib\/db-write["']|\b(INSERT INTO|DELETE FROM)\b|\bUPDATE \w+ SET\b/i.test(s) && /export (async )?function (GET|HEAD)\b|export const (GET|HEAD)\b/.test(s);
      })
      .map(rel);
    expect(bad).toEqual([]);
  });
});

describe("robot · exit code", () => {
  const base = { averias: [], paginasSinRecorrer: 0, controles: { sinPulsar: 0 } };
  it("0 when all was walked and nothing broke; 1 with faults; 3 when time ran out (Codex, 19-dic)", () => {
    expect(exitCode(base)).toBe(0);
    expect(exitCode({ ...base, averias: [{ tipo: "error-js" }] })).toBe(1);
    expect(exitCode({ ...base, paginasSinRecorrer: 2 })).toBe(3);
    expect(exitCode({ ...base, controles: { sinPulsar: 4 } })).toBe(3);
    // A fault weighs more than an unfinished walk: the web is broken.
    expect(exitCode({ ...base, averias: [{ tipo: "no-clic" }], paginasSinRecorrer: 2 })).toBe(1);
  });
});

describe("robot · a site that does not answer", () => {
  it("is «could not run» (exit 2), not N faults of the web (19-dic review)", async () => {
    // A real "server off": take a free port, then close it, so nothing listens there.
    const probe = createServer();
    await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));
    await expect(run({ web: `http://127.0.0.1:${port}`, guardar: false, rutas: ["/"], anchos: [390] })).rejects.toThrow(
      /no responde.*ECONNREFUSED/,
    );
  });
});

describe("robot · what may leave the browser", () => {
  const ask = (url, method = "GET", resourceType = "document") => requestPolicy({ url, method, resourceType }, ORIGIN);

  it("only reads: GET and HEAD of our own origin go; any other method is cut", () => {
    expect(ask(`${ORIGIN}/fighters/1`)).toBe("continue");
    expect(ask(`${ORIGIN}/api/search?q=a`, "HEAD", "fetch")).toBe("continue");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect(ask(`${ORIGIN}/api/contacto`, method, "fetch")).toBe("abort");
  });

  it("third parties are cut; their photos get a canned one so the page keeps its shape", () => {
    expect(ask("https://www.youtube-nocookie.com/embed/x", "GET", "document")).toBe("abort");
    expect(ask("https://www.youtube.com/iframe_api", "GET", "script")).toBe("abort");
    expect(ask("https://dmxg5wxfqgb4u.cloudfront.net/a.png", "GET", "image")).toBe("fake-image");
    expect(ask("https://dmxg5wxfqgb4u.cloudfront.net/a.png", "POST", "image")).toBe("abort");
  });

  it("our own analytics is not fed by the robot", () => {
    expect(ask(`${ORIGIN}/_vercel/insights/script.js`, "GET", "script")).toBe("abort");
  });
});

describe("robot · internal links", () => {
  const page = `${ORIGIN}/eventos`;
  it("same origin, without the hash nor Next's _rsc; the rest is not ours to visit", () => {
    expect(internalLink("/fighters/1#historial", page, ORIGIN)).toBe("/fighters/1");
    expect(internalLink("?view=pasados&_rsc=abc", page, ORIGIN)).toBe("/eventos?view=pasados");
    expect(internalLink("https://www.ufc.com/athlete/x", page, ORIGIN)).toBeNull();
    expect(internalLink("mailto:a@b.c", page, ORIGIN)).toBeNull();
    expect(internalLink("/api/health", page, ORIGIN)).toBeNull();
    expect(internalLink("/sitemap.xml", page, ORIGIN)).toBeNull();
  });
});

describe("robot · faults without repeats", () => {
  it("the same fault at two widths or routes is one, with every place it was seen", () => {
    const out = dedupe([
      { tipo: "error-js", detalle: "boom", que: "al cargar", donde: "/ @390" },
      { tipo: "error-js", detalle: "boom", que: "tras pulsar «Más»", donde: "/b @1440" },
      { tipo: "error-js", detalle: "boom", que: "al cargar", donde: "/ @390" },
      { tipo: "http", detalle: "404 /rota.png", que: "al cargar", donde: "/ @390" },
    ]);
    expect(out).toEqual([
      { tipo: "error-js", detalle: "boom", que: ["al cargar", "tras pulsar «Más»"], donde: ["/ @390", "/b @1440"] },
      { tipo: "http", detalle: "404 /rota.png", que: ["al cargar"], donde: ["/ @390"] },
    ]);
  });

  it("the report says the numbers and every fault", () => {
    const md = renderReport({
      web: ORIGIN,
      corto: true,
      segundos: 12,
      paginas: 4,
      controles: { vistos: 10, pulsados: 9 },
      enlaces: { distintos: 3, visitados: 0, sinVisitar: 0 },
      bloqueadas: { escritura: 1, terceros: 2, formularios: 0 },
      averias: [{ tipo: "no-recibe-clic", detalle: "«Más» (button)", que: ["lo tapa div.capa"], donde: ["/ @390"] }],
      notas: [],
      capturas: ["inicio-390.jpg"],
    });
    expect(md).toContain("1 avería");
    expect(md).toContain("9 de 10 controles");
    expect(md).toContain("«Más» (button)");
    expect(md).toContain("lo tapa div.capa");
  });
});

// ------------------------------------------------------------------ the browser
// The plan's negative controls, against a tiny local site: an overlay over a
// button and an injected error must come out as faults, and a healthy page must
// give none. 🪤 CI runs `npm test` without Playwright's browsers: there (only
// there) this block skips; in the megatest it always runs.

const pngOk = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  "base64",
);
const doc = (body) =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>robot</title>` +
  `<style>body{margin:0;font:16px sans-serif}button,summary,select{margin:8px;min-height:40px}</style></head><body>${body}</body></html>`;
const PAGES = {
  "/": doc(`
    <button>Uno</button>
    <div role="tablist"><button role="tab" aria-selected="true">Pestaña A</button><button role="tab" aria-selected="false">Pestaña B</button></div>
    <details><summary>Más</summary><p>hola</p></details>
    <select aria-label="Elegir"><option>x</option><option>y</option></select>
    <img src="/foto.png" width="10" height="10" alt="">
    <img src="https://img.ejemplo.invalid/cara.png" width="10" height="10" alt="">
    <iframe title="vídeo" src="https://www.youtube-nocookie.com/embed/abc" width="200" height="100"></iframe>
    <a href="/b">b</a> <a href="/b#arriba">b otra vez</a> <a href="https://fuera.invalid/">fuera</a>
    <button onclick="fetch('/escribir',{method:'POST'}).catch(()=>{})">Guardar</button>
    <form action="/enviar" method="get"><input name="q" value="x"><button>Enviar</button></form>`),
  "/b": doc(`<button>Solo uno</button> <a href="/">inicio</a>`),
  "/averias": doc(`
    <div style="width:2000px;height:10px">ancho</div>
    <img src="/rota.png" width="10" height="10" alt="">
    <button onclick="throw new Error('fallo al pulsar')">Romper</button>
    <a href="/no-existe">muerto</a>`),
  // Faults that arrive late, as a Neon-backed RSC fetch does in production (19-dic review).
  "/lenta-ultimo": doc(`<button>Primero</button><button onclick="fetch('/lenta')">Cargar lento</button>`),
  "/lenta-medio": doc(`<button onclick="fetch('/lenta')">Cargar lento</button><button>Otro</button>`),
  "/tarde": doc(`<button onclick="setTimeout(()=>{throw new Error('error tardío')},1000)">Tarde</button>`),
  "/muchos": doc(Array.from({ length: 10 }, (_, i) => `<button>Botón ${i}</button>`).join("")),
};

async function chromiumInstalled() {
  try {
    const { chromium } = await import("playwright");
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}
const skipBrowser = !!process.env.CI && !(await chromiumInstalled());

describe.skipIf(skipBrowser)("robot · in a real browser", () => {
  let server;
  let base;
  const seen = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push(`${req.method} ${req.url}`);
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/foto.png") return res.writeHead(200, { "content-type": "image/png" }).end(pngOk);
      if (url.pathname === "/lenta") return void setTimeout(() => res.writeHead(500, { "content-type": "text/plain" }).end("x"), 700);
      const html = PAGES[url.pathname];
      if (!html) return res.writeHead(404, { "content-type": "text/plain" }).end("no");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const robot = (over) => run({ web: base, corto: false, anchos: [390], paralelo: 2, sabotaje: false, clicMs: 800, guardar: false, ...over });

  it("a healthy site: every control clicked, every link visited once, 0 faults, and nothing written nor sent", async () => {
    seen.length = 0;
    const r = await robot({ rutas: ["/", "/b"] });
    expect(r.averias).toEqual([]);
    // «/»: Uno, 2 tabs, Más, Elegir, Guardar, Enviar; «/b»: Solo uno.
    expect(r.controles).toEqual({ vistos: 8, pulsados: 8, sinPulsar: 0 });
    expect(r.paginasSinRecorrer).toBe(0);
    // /b and / are routes already walked: no link is left to visit.
    expect(r.enlaces).toMatchObject({ distintos: 2, visitados: 0, sinVisitar: 0 });
    expect(r.bloqueadas.escritura).toBeGreaterThanOrEqual(1);
    expect(r.bloqueadas.terceros).toBeGreaterThanOrEqual(1);
    expect(r.bloqueadas.formularios).toBeGreaterThanOrEqual(1);
    expect(seen.filter((s) => !/^(GET|HEAD) /.test(s))).toEqual([]);
    expect(seen.filter((s) => /\/enviar|\/escribir/.test(s))).toEqual([]);
  }, 60_000);

  it("negative control: an invisible overlay over the button and an injected error are both faults", async () => {
    const r = await robot({ rutas: ["/b"], sabotaje: true });
    const tapado = r.averias.find((a) => a.tipo === "no-recibe-clic");
    expect(tapado, JSON.stringify(r.averias)).toBeDefined();
    expect(tapado.detalle).toContain("Solo uno");
    expect(tapado.que.join(" ")).toMatch(/lo tapa div\[data-robot-sabotaje\]/);
    expect(r.averias.find((a) => a.tipo === "error-js" && /error inyectado/.test(a.detalle))).toBeDefined();
  }, 60_000);

  it("overflow, a broken photo, our own 404, an error on click and a dead link; the overflow once for both widths", async () => {
    const r = await robot({ rutas: ["/averias"], anchos: [390, 1440] });
    const kinds = Object.fromEntries(r.averias.map((a) => [`${a.tipo} ${a.detalle}`, a.donde]));
    expect(kinds["desborde /averias"]).toEqual(["/averias @390", "/averias @1440"]);
    expect(kinds["foto-rota /rota.png"]).toBeDefined();
    expect(kinds["http 404 /rota.png"]).toBeDefined();
    expect(kinds["http 404 /no-existe"]).toEqual(["enlace /no-existe @390"]);
    expect(Object.keys(kinds).some((k) => /^error-js .*fallo al pulsar/.test(k))).toBe(true);
    expect(r.enlaces).toMatchObject({ distintos: 1, visitados: 1 });
  }, 60_000);

  it("a 500 that comes 700 ms after the click of the LAST control is a fault of that control", async () => {
    const r = await robot({ rutas: ["/lenta-ultimo"], corto: true, paralelo: 1 });
    const f = r.averias.find((a) => a.tipo === "http" && a.detalle === "500 /lenta");
    expect(f, JSON.stringify(r)).toBeDefined();
    expect(f.que.join(" ")).toContain("«Cargar lento»");
  }, 60_000);

  it("a slow 500 with another control behind is blamed on the control that asked for it, not on the next one", async () => {
    const r = await robot({ rutas: ["/lenta-medio"], corto: true, paralelo: 1 });
    const f = r.averias.find((a) => a.tipo === "http" && a.detalle === "500 /lenta");
    expect(f, JSON.stringify(r)).toBeDefined();
    expect(f.que.join(" ")).toContain("«Cargar lento»");
    expect(f.que.join(" ")).not.toContain("«Otro»");
    expect(r.notas.join(" ")).not.toContain("/lenta");
  }, 60_000);

  it("an error thrown 1 s after the click of the last control is a fault, not lost when the page closes", async () => {
    const r = await robot({ rutas: ["/tarde"], corto: true, paralelo: 1 });
    const f = r.averias.find((a) => a.tipo === "error-js" && /error tardío/.test(a.detalle));
    expect(f, JSON.stringify(r)).toBeDefined();
    expect(f.que.join(" ")).toContain("«Tarde»");
  }, 60_000);

  it("a layer over the whole page does not eat the time budget: 10 covered buttons in well under the 53 s it took", async () => {
    const t = Date.now();
    const r = await robot({ rutas: ["/muchos"], corto: true, paralelo: 1, sabotaje: true, clicMs: 2500 });
    const ms = Date.now() - t;
    expect(r.averias.filter((a) => a.tipo === "no-recibe-clic")).toHaveLength(10);
    expect(ms, `${ms} ms`).toBeLessThan(20_000);
  }, 90_000);

  it("--tope-min stops the walk of routes too, and says what was left", async () => {
    const t = Date.now();
    // 0.05 min = 3 s: not even the first page can finish its 10 covered buttons at 2.5 s each.
    const r = await robot({ rutas: ["/muchos", "/b", "/"], corto: true, paralelo: 1, sabotaje: true, clicMs: 2500, topeMin: 0.05 });
    const ms = Date.now() - t;
    expect(ms, `${ms} ms`).toBeLessThan(15_000);
    expect(r.controles.sinPulsar, JSON.stringify(r.controles)).toBeGreaterThan(0);
    expect(r.paginasSinRecorrer).toBeGreaterThan(0);
    expect(renderReport(r)).toMatch(/sin recorrer por tiempo/);
  }, 60_000);

  it("--corto clicks but does not visit links", async () => {
    const r = await robot({ rutas: ["/averias"], corto: true });
    expect(r.enlaces).toMatchObject({ distintos: 1, visitados: 0 });
    expect(r.averias.find((a) => a.detalle === "404 /no-existe")).toBeUndefined();
  }, 60_000);
});
