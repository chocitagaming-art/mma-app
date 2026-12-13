import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ficha-pais (velada 1105, 5-dic): the fighter page showed «RUSSIA» on the
// nationality plate and «Lugar de nacimiento: Atlanaul, Dagestan, Russia», in
// English, while the fight page (face-off.tsx) already says «Rusia». The page is
// a server component that needs the whole base to render, so this guards the
// wiring in its source; the translation itself is tested in lib/flags.test.ts.
// d-7 (T0): the page is cut into secciones/, so «the page's source» is
// page.tsx plus every section.
const pageDir = join(process.cwd(), "src/app/fighters/[id]");
const page = [
  "page.tsx",
  ...readdirSync(join(pageDir, "secciones"))
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => `secciones/${file}`),
]
  .map((file) => readFileSync(join(pageDir, file), "utf8"))
  .join("\n");

describe("/fighters/[id]: el país en español", () => {
  // banderas (6-dic): the plate is THE piece (<Pais>, flag 16×11 + countryNameEs), as banderas.html §3.4.
  it("la placa de nacionalidad es la pieza Pais (bandera + país en español)", () => {
    expect(page).toMatch(
      /<span className="plate plate--dim">\s*<Pais nationality=\{fighter\.nationality\} size="s" fallback="Nacionalidad no disponible" \/>\s*<\/span>/,
    );
    expect(page).not.toMatch(/cleanNationality\(fighter\.nationality\)\s*\?\?\s*"Nacionalidad no disponible"/);
  });

  it("lo que lee Google (JSON-LD) lleva el país en español", () => {
    expect(page).toMatch(/nationality: countryNameEs\(fighter\.nationality\),/);
    expect(page).not.toMatch(/nationality: cleanNationality\(fighter\.nationality\)/);
  });

  // banderas review (6-dic): the JSON-LD said «Atlanaul, Dagestan, Russia» while the page says «(Rusia)»
  it("lo que lee Google (JSON-LD) lleva también el lugar de nacimiento en español", () => {
    expect(page).toMatch(/birthPlace: birthPlaceEs\(fighter\.birthPlace\),/);
    expect(page).not.toMatch(/birthPlace: fighter\.birthPlace,/);
  });

  it("la última pelea y el historial llevan la bandera y el país del rival", () => {
    expect(page).toMatch(/<Pais nationality=\{lastFight\.opponentNationality\} size="s" \/>/);
    expect(page).toMatch(/<Pais nationality=\{fight\.opponentNationality\} size="s" className="hr__pais" \/>/);
  });

  // banderas review (6-dic): «Polonia ·» on one line and «Victoria · Decisión unánime · R3 5:00» on
  // the next. The «·» is the result's own ::before now, clipped when the result starts a line.
  it("en la última pelea el «·» entre país y resultado no queda colgando al final de la línea", () => {
    expect(page).not.toMatch(/<Pais nationality=\{lastFight\.opponentNationality\} size="s" \/>\s*<span aria-hidden="true">·<\/span>/);
    expect(page).toMatch(/<Pais nationality=\{lastFight\.opponentNationality\} size="s" \/>\s*\) : null\}\s*<span className="lastf__res">/);
    expect(css).toMatch(/\.ficha \.lastf__who \.pais \+ \.lastf__res::before\s*\{[^}]*content:\s*"·"/);
  });

  // apellidos largos (option 3 of banderas.html §4): data-long and --n from fighter.name, never from the h1's text
  it("el h1 aprieta la letra con una palabra de 11 letras o más (contada sobre fighter.name)", () => {
    expect(page).toMatch(/const nameLetters = longestWordLength\(fighter\.name\);/);
    expect(page).toMatch(/<div className="fh__nmbox">\s*<h1\s+className="fh__name"\s+id="h1"\s+data-long=\{nameLetters >= LONG_WORD \? "" : undefined\}\s+style=\{\{ "--n": nameLetters \} as CSSProperties\}/);
  });

  it("el lugar de nacimiento pasa por birthPlaceEs (solo traduce el país)", () => {
    expect(page).toMatch(/label: "Lugar de nacimiento", content: birthPlaceEs\(fighter\.birthPlace\)/);
  });
});

const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha.css"), "utf8");

describe("/fighters/[id]: apellidos largos (opción 3, apretar la letra)", () => {
  it("la caja del nombre es un contenedor y la regla [data-long] vale desde 901 px", () => {
    expect(css).toMatch(/\.ficha \.fh__nmbox\s*\{[^}]*container-type:\s*inline-size/);
    const desk = css.slice(css.indexOf("@media (min-width: 901px)"));
    expect(desk).toMatch(
      /\.ficha \.fh__name\[data-long\]\s*\{[^}]*font-stretch:\s*50%;[^}]*font-size:\s*min\(clamp\(3\.4rem, 5\.6vw, 5\.6rem\), calc\(100cqi \/ \(var\(--n\) \* 0\.385\)\)\)/,
    );
  });

  // banderas review (6-dic): «MAGOMEDSHARIPO» + «V» from 320 to 375 px. The phone too.
  it("y en el móvil también: la letra del móvil con la misma red", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 900px)"));
    expect(phone).toMatch(
      /\.ficha \.fh__name\[data-long\]\s*\{[^}]*font-stretch:\s*50%;[^}]*font-size:\s*min\(clamp\(3rem, 15vw, 4\.6rem\), calc\(100cqi \/ \(var\(--n\) \* 0\.385\)\)\)/,
    );
  });
});

// [b-regionales] (7-dic): the gold plate of the history says whose belt it is
// («Título LFA»); the text comes from titlePlate (lib/promotion-badge.test.ts).
describe("/fighters/[id]: la placa de título del historial", () => {
  it("🔴 usa titlePlate y no un «Título» a pelo", () => {
    expect(page).toMatch(/const plate = titlePlate\(fight\);/);
    expect(page).toMatch(
      /<span className="plate plate--gold hr__tit" aria-label=\{plate\.label\} title=\{plate\.label\}>\s*<span>\{plate\.text\}<\/span>\s*<\/span>/,
    );
    expect(page).not.toMatch(/aria-label="Pelea por el título">\s*Título\s*<\/span>/);
  });

  it("un nombre de promotora largo se recorta con puntos suspensivos, no rompe la fila", () => {
    expect(css).toMatch(/\.ficha \.hr__tit\s*\{[^}]*max-width:[^}]*\}/);
    expect(css).toMatch(/\.ficha \.hr__tit > span\s*\{[^}]*text-overflow:\s*ellipsis/);
  });
});
