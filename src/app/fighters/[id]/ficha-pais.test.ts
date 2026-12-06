import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ficha-pais (velada 1105, 5-dic): the fighter page showed «RUSSIA» on the
// nationality plate and «Lugar de nacimiento: Atlanaul, Dagestan, Russia», in
// English, while the fight page (face-off.tsx) already says «Rusia». The page is
// a server component that needs the whole base to render, so this guards the
// wiring in its source; the translation itself is tested in lib/flags.test.ts.
const page = readFileSync(join(process.cwd(), "src/app/fighters/[id]/page.tsx"), "utf8");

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

  it("la última pelea y el historial llevan la bandera y el país del rival", () => {
    expect(page).toMatch(/<Pais nationality=\{lastFight\.opponentNationality\} size="s" \/>/);
    expect(page).toMatch(/<Pais nationality=\{fight\.opponentNationality\} size="s" className="hr__pais" \/>/);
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
  it("la caja del nombre es un contenedor y la regla [data-long] solo vale desde 901 px", () => {
    expect(css).toMatch(/\.ficha \.fh__nmbox\s*\{[^}]*container-type:\s*inline-size/);
    const desk = css.slice(css.indexOf("@media (min-width: 901px)"));
    expect(desk).toMatch(
      /\.ficha \.fh__name\[data-long\]\s*\{[^}]*font-stretch:\s*50%;[^}]*font-size:\s*min\(clamp\(3\.4rem, 5\.6vw, 5\.6rem\), calc\(100cqi \/ \(var\(--n\) \* 0\.355\)\)\)/,
    );
  });
});
