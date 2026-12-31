import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// [n-28] WHO MAY PAINT A FIGHTER'S FACE WITHOUT ITS PLATE.
//
// A small face goes on a slanted plate of its corner's colour (<PlateFace>,
// n-21). e2e/diseno-viejo.spec.ts sees an old face in any page it can open, but
// not what only shows on a live night or in an event with cancelled fights: the
// bout row kept its little framed squares there for two weeks after the rest
// (n-27). So this guard goes over the SOURCE, like bout-row-callsites.test.ts:
// the closed list of files that use <FighterHeadshot> themselves, and how many
// times with the old framed square (no `variant`). A new file, or one more use,
// is RED: use <PlateFace>, or write here why not.

const SRC = new URL("../", import.meta.url);

function walk(dir: string): string[] {
  return readdirSync(fileURLToPath(new URL(dir, SRC)), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(`${dir}${entry.name}/`)
      : // A test that renders it is no screen (base-7).
        entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx")
        ? [`${dir}${entry.name}`]
        : [],
  );
}

type Uses = { cutout: number; square: number };

/** Every <FighterHeadshot …/> of a source: with a `variant`, or the framed square. */
function uses(src: string): Uses {
  const found: Uses = { cutout: 0, square: 0 };
  for (const { index } of src.matchAll(/<FighterHeadshot\b/g)) {
    const end = src.indexOf("/>", index);
    if (end === -1) throw new Error("<FighterHeadshot sin cerrar");
    found[/\bvariant=/.test(src.slice(index, end)) ? "cutout" : "square"] += 1;
  }
  return found;
}

const DECIDED: Record<string, Uses & { why: string }> = {
  "components/plate-face.tsx": { cutout: 1, square: 0, why: "la placa misma" },
  "components/cartel.tsx": { cutout: 1, square: 0, why: "el lado de cartel de una caja" },
  "components/evento/card-row.tsx": { cutout: 1, square: 0, why: "el busto de la cartelera (el dueño, 11-dic)" },
  "components/fighter-card.tsx": { cutout: 1, square: 0, why: "recorte sin marco; hoy no lo usa nadie" },
  "components/fighter-roster-card.tsx": { cutout: 1, square: 0, why: "la tarjeta grande de /fighters" },
  "components/home/p4p-list.tsx": { cutout: 1, square: 0, why: "el libra por libra de la portada" },
  "components/ranking-body-photo.tsx": { cutout: 1, square: 0, why: "la clasificación, sin foto de cuerpo" },
  "components/ranking-division-card.tsx": { cutout: 2, square: 0, why: "la clasificación: campeón y filas" },
  "components/fighter/fighter-full-body.tsx": {
    cutout: 1,
    square: 2,
    why: "caras de 112 px o más, solo sin foto de cuerpo entero (la de la ficha, sin marco: luch-1): no son la cara pequeña de una fila",
  },
};

describe("caras sin placa", () => {
  const found = Object.fromEntries(
    [...walk("app/"), ...walk("components/")]
      .map((file) => [file, uses(readFileSync(fileURLToPath(new URL(file, SRC)), "utf8"))] as const)
      .filter(([, n]) => n.cutout + n.square > 0),
  );

  it("🔴 solo las pintan los ficheros de la lista, ni uno más ni uno menos", () => {
    expect(Object.keys(found).sort()).toEqual(Object.keys(DECIDED).sort());
  });

  for (const [file, { cutout, square }] of Object.entries(DECIDED)) {
    it(`${file}: ${square} en cuadradito y ${cutout} sin marco`, () => {
      expect(found[file]).toEqual({ cutout, square });
    });
  }

  it("el guardia distingue el cuadradito del recorte", () => {
    expect(uses('<FighterHeadshot name="a" />\n<FighterHeadshot\n  variant="cutout"\n/>')).toEqual({
      cutout: 1,
      square: 1,
    });
  });
});
