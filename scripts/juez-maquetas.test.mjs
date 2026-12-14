import { describe, expect, it } from "vitest";

import {
  compareSections,
  headline,
  markAccepted,
  mergeWidths,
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

  it("same heading, heading that contains the other, and the page header by position", () => {
    const maqueta = [section("Charles Oliveira"), section("Prochazka vs. Stirling"), section("HISTORIAL"), section("Próximos combates")];
    const web = [section("Islam Makhachev"), section("UFC Fight Night: Prochazka vs. Stirling"), section("Noticias"), section("Historial")];
    expect(pairSections(maqueta, web)).toEqual({ pairs: [[0, 0], [1, 1], [2, 3]], soloMaqueta: [3], soloWeb: [2] });
  });

  it("a pair written in the registry wins over the text", () => {
    const maqueta = [section("Portada"), section("Radar de habilidades"), section("Resultados")];
    const web = [section("Portada"), section("Quién es mejor en qué"), section("Resultados")];
    expect(pairSections(maqueta, web, [["Radar de habilidades", "Quién es mejor en qué"]]).pairs).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  it("a section without a heading is never paired by its empty text", () => {
    const vacia = section("");
    expect(pairSections([section("A"), vacia], [section("A"), vacia])).toEqual({ pairs: [[0, 0]], soloMaqueta: [1], soloWeb: [1] });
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
  it("a 404 is only the page of «errores»; the streamed one says 200 and counts too", () => {
    expect(pageProblem("ficha", { status: 404, screen: "404" })).toMatch(/404/);
    expect(pageProblem("ficha", { status: 200, screen: "404" })).toMatch(/404/);
    expect(pageProblem("errores", { status: 404, screen: "404" })).toBeNull();
    expect(pageProblem("ficha", { status: 200, screen: null })).toBeNull();
  });

  it("an error page is nobody's, not even of «errores»", () => {
    expect(pageProblem("errores", { status: 500, screen: null })).toMatch(/500/);
    expect(pageProblem("ficha", { status: 200, screen: "error" })).toMatch(/error/);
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
