import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dedupe, internalLink, parseArgs, renderReport, requestPolicy, run, sharedRoutes } from "./robot.mjs";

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
    expect(r.controles).toEqual({ vistos: 8, pulsados: 8 });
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

  it("--corto clicks but does not visit links", async () => {
    const r = await robot({ rutas: ["/averias"], corto: true });
    expect(r.enlaces).toMatchObject({ distintos: 1, visitados: 0 });
    expect(r.averias.find((a) => a.detalle === "404 /no-existe")).toBeUndefined();
  }, 60_000);
});
