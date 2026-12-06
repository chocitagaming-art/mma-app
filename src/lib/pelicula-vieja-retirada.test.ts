import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// [limpieza] 6-dic-2026: the old film of /fights (fight-timeline.tsx) and the
// old live panel that was its only importer (live-bout-stats.tsx) had been dead
// code since d-14 (3-dic): /fights paints fight-film.tsx and /en-vivo paints
// live-film.tsx. They were retired with the helper only they used
// (lib/fight-timeline-markers.ts), the CSS only they spoke (the header and
// canvases of `.film__*` in retransmision.css) and the opacity token of their
// grip band (--timeline-band). This guards that none of it comes back by
// accident, and that what is still alive stays.

const root = process.cwd();
const leer = (rel: string) => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");
const sinComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function fuentes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return fuentes(path);
    // production code only: the tests may name what they guard against
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("la película vieja de /fights, retirada", () => {
  it("los ficheros ya no existen", () => {
    for (const rel of [
      "src/components/fight/fight-timeline.tsx",
      "src/components/live/live-bout-stats.tsx",
      "src/lib/fight-timeline-markers.ts",
    ]) {
      expect(existsSync(join(root, rel)), rel).toBe(false);
    }
  });

  it("nadie los importa", () => {
    const importa = /from\s+["']@\/(components\/fight\/fight-timeline|components\/live\/live-bout-stats|lib\/fight-timeline-markers)["']/;
    const culpables = fuentes(join(root, "src")).filter((f) => importa.test(readFileSync(f, "utf8")));
    expect(culpables).toEqual([]);
  });

  it("retransmision.css ya no tiene la cabecera ni los lienzos de la película vieja", () => {
    const css = sinComentarios(leer("src/app/retransmision.css"));
    for (const clase of ["film__tit", "film__now", "film__sd", "film__av", "film__nm", "film__num", "film__c", "film__chart", "film__key", "film__note", "film__tx"]) {
      expect(css, `.${clase}`).not.toMatch(new RegExp(`\\.${clase}(?![\\w-])`));
    }
  });

  it("y conserva lo que sigue vivo: la etiqueta de la isla y el texto del SVG de /en-vivo", () => {
    const css = sinComentarios(leer("src/app/retransmision.css"));
    // film-chart-interactive.tsx, used by the film of /fights (fight-film-chart.tsx)
    for (const regla of [".film__plot{", ".film__hv{", ".film__tip{", ".film__tip.on{"]) {
      expect(css, regla).toContain(regla);
    }
    // live-film.tsx is a <figure class="film">: it inherits this one
    expect(css).toContain(".film svg text{font-family:var(--f-display);font-stretch:112%;letter-spacing:.03em}");
    expect(leer("src/components/live/live-film.tsx")).toContain('<figure className="film">');
  });

  it("ningún comentario dice ya que la película vieja sigue en el repo", () => {
    const desfasado = /FightTimeline\s+stays in the repo/;
    const culpables = fuentes(join(root, "src")).filter((f) => desfasado.test(readFileSync(f, "utf8")));
    expect(culpables).toEqual([]);
  });

  it("lib/fight-timeline ya no exporta las escalas ni la decimación que solo usaba ella", async () => {
    // decimateSamples, scaleSeconds and scaleValue were only called from the
    // retired fight-timeline.tsx. buildControlBands is NOT in this list: it is
    // alive, buildFightTimeline calls it to fill `control`.
    const mod: Record<string, unknown> = await import("@/lib/fight-timeline");
    for (const nombre of ["decimateSamples", "scaleSeconds", "scaleValue"]) {
      expect(nombre in mod, nombre).toBe(false);
    }
    expect(typeof mod.buildControlBands).toBe("function");
    expect(typeof mod.buildFightTimeline).toBe("function");
  });

  it("el token de opacidad de su banda de agarre (--timeline-band) se fue con ella", () => {
    expect(leer("src/app/globals.css")).not.toContain("--timeline-band");
    const usa = fuentes(join(root, "src")).filter((f) => readFileSync(f, "utf8").includes("var(--timeline-band)"));
    expect(usa).toEqual([]);
  });
});
