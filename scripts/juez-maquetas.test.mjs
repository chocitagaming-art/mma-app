import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  compareSections,
  freshDir,
  headline,
  markAccepted,
  mergeWidths,
  nextEvent,
  norm,
  pageProblem,
  pairSections,
  resolveScreen,
  slices,
} from "./juez-maquetas.mjs";

const head = (text, over = {}) => ({
  text,
  font: "Saira",
  size: 20,
  weight: "800",
  stretch: "75%",
  color: "rgb(255, 255, 255)",
  ...over,
});
const section = (text, over = {}) => ({ heads: text ? [head(text)] : [], label: "", fonts: ["Saira"], ancho: 1208, ...over });

describe("juez-maquetas · pairing sections", () => {
  it("ignores case, accents and figures", () => {
    expect(norm("17.914 registros de Estadísticas")).toBe("registros de estadisticas");
  });

  it("same heading, heading that contains the other; the page header by position goes apart", () => {
    const maqueta = [section("Charles Oliveira"), section("Prochazka vs. Stirling"), section("HISTORIAL"), section("Próximos combates")];
    const web = [section("Islam Makhachev"), section("UFC Fight Night: Prochazka vs. Stirling"), section("Noticias"), section("Historial")];
    expect(pairSections(maqueta, web)).toEqual({ pairs: [[1, 1], [2, 3]], porPosicion: [[0, 0]], soloMaqueta: [3], soloWeb: [2] });
  });

  it("a pair written in the registry wins over the text", () => {
    const maqueta = [section("Portada"), section("Radar de habilidades"), section("Resultados")];
    const web = [section("Portada"), section("Quién es mejor en qué"), section("Resultados")];
    expect(pairSections(maqueta, web, [["Radar de habilidades", "Quién es mejor en qué"]]).pairs).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  it("a section without a heading is never paired by its empty text", () => {
    const vacia = section("");
    expect(pairSections([section("A"), vacia], [section("A"), vacia])).toEqual({ pairs: [[0, 0]], porPosicion: [], soloMaqueta: [1], soloWeb: [1] });
  });
});

describe("juez-maquetas · what differs", () => {
  const una = (m, w) => compareSections([m], [w], [[0, 0]]);

  it("equal sections → nothing", () => {
    expect(una(section("Historial"), section("Historial"))).toEqual([]);
  });

  it("size (more than 1 px), font and colour of the same heading", () => {
    const m = { ...section("Silueta"), heads: [head("Silueta"), head("LANZA"), head("Igual")] };
    const w = {
      ...section("Silueta"),
      heads: [head("Silueta"), head("Lanza", { size: 24, color: "rgb(1, 2, 3)", font: "Archivo" }), head("Igual", { size: 20.6 })],
    };
    expect(una(m, w).map((d) => [d.campo, d.donde, d.maqueta, d.web])).toEqual([
      ["letra", "LANZA", "Saira", "Archivo"],
      ["tamaño", "LANZA", 20, 24],
      ["color", "LANZA", "rgb(255, 255, 255)", "rgb(1, 2, 3)"],
    ]);
  });

  it("a font the mockup never uses, in any text of the section", () => {
    const d = una(section("Cartelera"), section("Cartelera", { fonts: ["Saira", "IBM Plex Mono"] }));
    expect(d).toMatchObject([{ campo: "letra", seccion: "Cartelera", web: "IBM Plex Mono" }]);
  });

  it("useful width: the usual one of each side, once per page; one full-bleed section does not count", () => {
    const anchos = (...todos) => todos.map((ancho, i) => section("ABC"[i], { ancho }));
    const pairs = [[0, 0], [1, 1], [2, 2]];
    expect(compareSections(anchos(1320, 1320, 1204), anchos(1440, 1208, 1208), pairs)).toMatchObject([
      { campo: "ancho", seccion: "*", maqueta: 1320, web: 1208 },
    ]);
    expect(compareSections(anchos(1208, 1208, 1328), anchos(1440, 1208, 1208), pairs)).toEqual([]);
  });

  it("order: only the section that moved", () => {
    const s = ["A", "B", "C", "D"].map((t) => section(t));
    const w = ["A", "D", "B", "C"].map((t) => section(t));
    expect(compareSections(s, w, pairSections(s, w).pairs)).toMatchObject([{ campo: "orden", seccion: "D" }]);
  });

  it("the same difference at both widths is told once", () => {
    const d = { campo: "letra", seccion: "A", donde: "A", maqueta: "x", web: "y" };
    expect(mergeWidths({ 390: [d], 1440: [d, { ...d, seccion: "B" }] })).toEqual([
      { ...d, anchos: [390, 1440] },
      { ...d, seccion: "B", anchos: [1440] },
    ]);
  });
});

describe("juez-maquetas · accepted deviations", () => {
  const ancho = { campo: "ancho", seccion: "*", donde: "", maqueta: 1320, web: 1180, anchos: [1440] };
  const aceptada = { seccion: "*", campo: "ancho", web: 1180, que: "1180 px", motivo: "el de la web" };

  it("matches by field, section and the accepted value", () => {
    expect(markAccepted([ancho], [aceptada])[0].aceptada).toBe(aceptada);
  });

  it("if the web moves away from what was accepted, it is a difference again", () => {
    expect(markAccepted([{ ...ancho, web: 900 }], [aceptada])[0].aceptada).toBeUndefined();
  });

  it("a deviation written only in words silences nothing", () => {
    expect(markAccepted([ancho], [{ seccion: "*", que: "algo" }])[0].aceptada).toBeUndefined();
  });

  it("another section's deviation does not count", () => {
    const d = { ...ancho, campo: "tamaño", seccion: "Silueta de golpes" };
    expect(markAccepted([d], [{ ...aceptada, campo: "tamaño", seccion: "Historial" }])[0].aceptada).toBeUndefined();
  });
});

describe("juez-maquetas · registry and crops", () => {
  const registro = { base: "..", pantallas: [{ pantalla: "ficha", maqueta: "a.html", ejemplo: "/fighters/1" }, { pantalla: "legal", maqueta: null }] };

  it("finds the screen; an unknown one says which there are", () => {
    expect(resolveScreen(registro, "ficha").ejemplo).toBe("/fighters/1");
    expect(() => resolveScreen(registro, "nada")).toThrow(/ficha, legal/);
  });

  it("a screen without a mockup in force is said, not judged", () => {
    expect(() => resolveScreen(registro, "legal")).toThrow(/sin maqueta vigente/);
  });

  it("tall crops are cut so they can be read, and nothing is left out", () => {
    expect(slices(900, 2000)).toEqual([[0, 900]]);
    expect(slices(4500, 2000)).toEqual([[0, 2000], [2000, 2000], [4000, 500]]);
  });
});

// The review of 14-dic: pointed at a page that does not exist, it printed
// «Avisos: 0 sitios» and exited 0.
describe("juez-maquetas · never green without having compared", () => {
  const web = "https://mmastatus.app/";
  const at = (ruta) => `https://mmastatus.app${ruta}`;
  const ficha = { pantalla: "ficha", ruta: "/fighters/[id]" };
  const errores = { pantalla: "errores", ruta: "404, error y /offline" };

  it("a 404 is only the page of «errores»; the streamed one says 200 and counts too", () => {
    expect(pageProblem(ficha, { asked: web, status: 404, screen: "404", url: at("/fighters/1") })).toMatch(/404/);
    expect(pageProblem(ficha, { asked: web, status: 200, screen: "404", url: at("/fighters/1") })).toMatch(/404/);
    expect(pageProblem(errores, { asked: web, status: 404, screen: "404", url: at("/una-ruta") })).toBeNull();
    expect(pageProblem(ficha, { asked: web, status: 200, screen: null, url: at("/fighters/1") })).toBeNull();
  });

  it("an error page is nobody's, not even of «errores»", () => {
    expect(pageProblem(errores, { asked: web, status: 500, screen: null, url: at("/una-ruta") })).toMatch(/500/);
    expect(pageProblem(ficha, { asked: web, status: 200, screen: "error", url: at("/fighters/1") })).toMatch(/error/);
  });

  // Codex, 14-dic: asked for a fighter and sent to the home, it compared the home.
  it.each([
    ["/fighters/[id]", "/fighters/6493?tab=x#historial", true],
    ["/fighters/[id]", "/", false],
    ["/fighters/[id]", "/fighters", false],
    ["/fighters", "/fighters/6493", false],
    ["/", "/", true],
    ["/", "/ufc-hoy", false],
    ["/en-vivo (con velada)", "/en-vivo", true],
    ["/en-vivo (con velada)", "/directo", false],
    ["/privacidad, /aviso-legal, /creditos", "/creditos", true],
    ["/privacidad, /aviso-legal, /creditos", "/contacto", false],
    ["404, error y /offline", "/offline", true],
    ["404, error y /offline", "/fighters", false],
    ["cabecera y pie (todas)", "/ufc-hoy", true],
  ])("the route «%s» and a page that ends in %s: %s", (ruta, end, ok) => {
    const problem = pageProblem({ pantalla: "x", ruta }, { asked: web, status: 200, screen: null, url: at(end) });
    if (ok) expect(problem).toBeNull();
    else expect(problem).toMatch(/no es la pantalla pedida/);
  });

  it("the same route on another site is not the screen asked for", () => {
    const ended = { status: 200, screen: null, url: "https://otra.web/fighters/6493" };
    expect(pageProblem(ficha, { ...ended, asked: at("/fighters/6493") })).toMatch(/otra web/);
  });

  it("two different pages with the same font are nothing compared, not «0 diferencias»", () => {
    const { pairs, porPosicion } = pairSections([section("Charles Oliveira")], [section("Próxima velada")]);
    expect(porPosicion).toEqual([[0, 0]]);
    expect(headline([], { 390: pairs.length, 1440: pairs.length })).toMatch(/SIN COMPARAR/);
  });

  it("with no paired section it says so, and never «0 avisos»", () => {
    const nada = headline([], { 390: 0, 1440: 0 });
    expect(nada).toMatch(/SIN COMPARAR/);
    expect(nada).not.toMatch(/Avisos/);
  });

  it("with one width unpaired, the count says which", () => {
    expect(headline([], { 390: 0, 1440: 3 })).toMatch(/^Avisos: 0 sitios.*nada emparejado a 390/);
    expect(headline([{ seccion: "A", donde: "A" }, { seccion: "A", donde: "A" }], { 390: 2, 1440: 3 })).toBe(
      "Avisos: 1 sitios, 2 diferencias",
    );
  });
});

describe("juez-maquetas · it only looks", () => {
  it("each run writes in a folder of its own, and what was there stays", () => {
    const out = mkdtempSync(path.join(tmpdir(), "juez-test-"));
    try {
      mkdirSync(path.join(out, "390"));
      writeFileSync(path.join(out, "390", "ajeno.txt"), "de otro trabajo");
      const [a, b] = [freshDir(out), freshDir(out)];
      expect(a).not.toBe(b);
      expect([a, b].map((d) => path.dirname(d))).toEqual([out, out]);
      expect(existsSync(a) && existsSync(b)).toBe(true);
      expect(readFileSync(path.join(out, "390", "ajeno.txt"), "utf8")).toBe("de otro trabajo");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
    // and the script itself deletes nothing, whatever the folder
    expect(readFileSync(new URL("./juez-maquetas.mjs", import.meta.url), "utf8")).not.toMatch(/\brm(Sync|dir)?\b|unlink/);
  });

  /** A browser whose home announces `href`; `calls`, what was asked of its page, in order. */
  const fakeBrowser = (href) => {
    const calls = [];
    let filter;
    const page = {
      goto: async () => void calls.push("goto"),
      getByRole: () => ({ first: () => ({ getAttribute: async () => href }) }),
    };
    // the filter on the context: a tab that the page opens has it too
    const context = {
      route: async (_, handler) => void (calls.push("route"), (filter = handler)),
      newPage: async () => (calls.push("newPage"), page),
      close: async () => {},
    };
    const verdict = (method) => {
      let out;
      filter({ request: () => ({ method: () => method }), continue: () => (out = "pasa"), abort: () => (out = "cortada") });
      return out;
    };
    return { calls, verdict, newContext: async () => context };
  };
  const base = new URL("https://mmastatus.app");

  it("the home where the next event is looked up: writes are cut BEFORE it opens", async () => {
    const browser = fakeBrowser("/eventos/1104");
    expect(await nextEvent(browser, base)).toBe("https://mmastatus.app/eventos/1104");
    expect(browser.calls).toEqual(["route", "newPage", "goto"]);
    expect(["GET", "HEAD", "POST", "DELETE"].map(browser.verdict)).toEqual(["pasa", "pasa", "cortada", "cortada"]);
  });

  it.each(["https://otra.web/eventos/1104", "//otra.web/eventos/1104", "javascript:alert(1)", "/fighters/1104", "/eventos", "/eventos/1104/x", null])(
    "a link that is not one of this site's events is not followed: %s",
    async (href) => {
      await expect(nextEvent(fakeBrowser(href), base)).rejects.toThrow(/--web/);
    },
  );
});
