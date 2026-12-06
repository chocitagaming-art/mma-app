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
  it("la placa de nacionalidad usa el mismo nombre en español que la página del combate", () => {
    expect(page).toMatch(/countryNameEs\(fighter\.nationality\)\s*\?\?\s*"Nacionalidad no disponible"/);
    expect(page).not.toMatch(/cleanNationality\(fighter\.nationality\)\s*\?\?\s*"Nacionalidad no disponible"/);
  });

  it("el lugar de nacimiento pasa por birthPlaceEs (solo traduce el país)", () => {
    expect(page).toMatch(/label: "Lugar de nacimiento", content: birthPlaceEs\(fighter\.birthPlace\)/);
  });
});
