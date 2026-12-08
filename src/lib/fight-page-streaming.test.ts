import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// Review of 8-dic-2026, finding 2: on a Saturday night /fights/[id] must not
// wait for the extras (both careers for «La clave», the strike zones for «Dónde
// pegó», the pair's meetings) before it can send the header and the live film.
// Those reads stream in their own <Suspense>; the page only awaits what the
// header and the film need.

const leer = (ruta: string) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

const page = leer("../app/fights/[id]/page.tsx");
// Everything the page runs before it starts drawing.
const beforeRender = page.slice(page.indexOf("export default async function FightDetailPage"), page.indexOf("  return (\n    <div>"));

const EXTRAS = [
  "getFightKeyCareer",
  "getCareerStrikeZones",
  "getFightStrikeZones",
  "getMainFightFigures",
  "getDirectMatchups",
];

describe("/fights/[id]: the extras never hold the header or the live film", () => {
  it("the page body found its render (guard for the slice above)", () => {
    expect(beforeRender.length).toBeGreaterThan(500);
  });

  it.each(EXTRAS)("%s is not read by the page itself before it draws", (name) => {
    expect(beforeRender).not.toContain(`${name}(`);
  });

  it("the page awaits no extra request (no keyRawRequest/keyCareerRequest/careerZonesRequest)", () => {
    expect(beforeRender).not.toMatch(/await Promise\.all\(\[\s*keyRawRequest/);
  });

  it("«La clave», «Dónde pegó» and «Sus peleas entre ellos» stream inside <Suspense>", () => {
    expect(page).toMatch(/import \{[^}]*\bSuspense\b[^}]*\} from "react";/);
    for (const slot of ["FightKeySlot", "FightSilhouetteSlot", "FightHeadToHeadSlot"]) {
      const re = new RegExp(`<Suspense fallback=\\{null\\}>\\s*<${slot}\\b`);
      expect(page, slot).toMatch(re);
    }
  });

  it("the slots read the extras themselves", () => {
    const slots = leer("../app/fights/[id]/fight-slots.tsx");
    for (const name of EXTRAS) expect(slots, name).toContain(`${name}(`);
  });
});
