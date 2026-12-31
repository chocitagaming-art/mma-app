import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// d-14: the film of /fights/[id] is a NEW piece (components/fight/fight-film*.tsx)
// over a shared pure geometry. It must never lean on the live one: LiveFilm and
// fight-grip-live are what /en-vivo paints every Saturday, and a cross import
// would make a change to the ficha a change to the live night. Nor may the
// ficha borrow the live page's scope (`.dir`) or its stylesheets: its CSS is
// its own `.pfilm*` block.

const ROOT = process.cwd();
const FIGHT_DIR = join(ROOT, "src/components/fight");
const PAGE = join(ROOT, "src/app/fights/[id]/page.tsx");

/** Module specifiers a source imports or re-exports (static and dynamic). */
function importSpecifiers(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const out: string[] = [];
  for (const re of [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ]) {
    for (const m of code.matchAll(re)) out.push(m[1]);
  }
  return out;
}

/** The imports a film of the ficha may not have: the live film and the live grip. */
function forbiddenFilmImports(src: string): string[] {
  return importSpecifiers(src).filter((s) => /(?:^|\/)live\/live-film$/.test(s) || /(?:^|\/)fight-grip-live$/.test(s));
}

/** What would pull /en-vivo's scope or stylesheets into the ficha. */
function liveScopeLeaks(src: string): string[] {
  const leaks: string[] = [];
  if (/className=\{?\s*["'`]dir(?:\s|["'`])/.test(src)) leaks.push('className="dir');
  for (const s of importSpecifiers(src)) {
    if (/(?:^|\/)en-vivo\/[^"']*\.css$/.test(s)) leaks.push(s);
  }
  return leaks;
}

const filmFiles = readdirSync(FIGHT_DIR).filter((f) => /^fight-film.*\.tsx$/.test(f));

describe("guardas de fuente de la película de la ficha (d-14)", () => {
  it("el detector caza los cruces (alias, relativo, dinámico) y deja pasar lo demás", () => {
    expect(forbiddenFilmImports('import { LiveFilm } from "@/components/live/live-film";')).toEqual([
      "@/components/live/live-film",
    ]);
    expect(forbiddenFilmImports('import { LiveFilm } from "../live/live-film";')).toEqual(["../live/live-film"]);
    expect(forbiddenFilmImports('import { gripLive } from "@/lib/fight-grip-live";')).toEqual([
      "@/lib/fight-grip-live",
    ]);
    expect(forbiddenFilmImports('const m = await import("@/components/live/live-film");')).toHaveLength(1);
    expect(forbiddenFilmImports('export { LiveFilm } from "@/components/live/live-film";')).toHaveLength(1);
    // allowed: the shared pure pieces, and the live film's own neighbours
    expect(
      forbiddenFilmImports(
        [
          'import { filmMarks } from "@/lib/film-marks";',
          'import { CountUp } from "@/components/live/count-up";',
          'import { buildFightGripView } from "@/lib/fight-grip-view";',
          '// import { LiveFilm } from "@/components/live/live-film";',
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("el detector caza el ámbito .dir y las hojas de /en-vivo", () => {
    expect(liveScopeLeaks('<section className="dir datos">')).toEqual(['className="dir']);
    expect(liveScopeLeaks("<div className={`dir ${x}`}>")).toEqual(['className="dir']);
    expect(liveScopeLeaks('import "@/app/en-vivo/directo-pelicula.css";')).toEqual([
      "@/app/en-vivo/directo-pelicula.css",
    ]);
    expect(liveScopeLeaks('import "../../en-vivo/directo.css";')).toEqual(["../../en-vivo/directo.css"]);
    expect(liveScopeLeaks('<div className="directo pfilm">')).toEqual([]);
  });

  // fight-film.tsx and fight-film-player.tsx exist since d-14 / [crece-6]: an empty
  // list would mean the guards below silently guard nothing (a rename, a move).
  it("hay piezas que vigilar: components/fight/fight-film*.tsx no está vacío", () => {
    expect(filmFiles.length).toBeGreaterThan(0);
    expect(filmFiles).toEqual(expect.arrayContaining(["fight-film.tsx", "fight-film-player.tsx"]));
  });

  it.each(filmFiles)("sin cruces: %s no importa components/live/live-film ni fight-grip-live", (file) => {
    expect(forbiddenFilmImports(readFileSync(join(FIGHT_DIR, file), "utf8"))).toEqual([]);
  });

  // The film components are where /en-vivo's scope would most easily slip in,
  // so the `.dir` / en-vivo stylesheet guard covers them too, not only page.tsx.
  it.each(filmFiles)("sin .dir en la ficha: %s no contiene className=\"dir ni importa en-vivo/*.css", (file) => {
    expect(liveScopeLeaks(readFileSync(join(FIGHT_DIR, file), "utf8"))).toEqual([]);
  });

  it("sin cruces: fights/[id]/page.tsx no importa components/live/live-film ni fight-grip-live", () => {
    expect(forbiddenFilmImports(readFileSync(PAGE, "utf8"))).toEqual([]);
  });

  it("sin .dir en la ficha: fights/[id]/page.tsx no contiene className=\"dir ni importa en-vivo/*.css", () => {
    expect(liveScopeLeaks(readFileSync(PAGE, "utf8"))).toEqual([]);
  });
});
