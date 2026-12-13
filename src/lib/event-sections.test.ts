import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CARD_SEGMENT_LABELS, EARLY_PRELIMS_LABEL, EARLY_PRELIMS_NAME, groupBoutsBySegment } from "@/lib/event-sections";
import type { EventBout } from "@/lib/types";

// [n-18] One name for the early prelims on the whole web (the owner, 13-dic):
// /en-vivo said «Preliminares iniciales» in its head and «Preliminares
// tempranas» in its card, on the same screen.

const SRC = path.join(process.cwd(), "src");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("[n-18] «Preliminares tempranas», un solo nombre en toda la web", () => {
  it("la constante, y la sección de la cartelera que la usa", () => {
    expect(EARLY_PRELIMS_LABEL).toBe("Preliminares tempranas");
    expect(EARLY_PRELIMS_NAME).toBe("preliminares tempranas");
    expect(CARD_SEGMENT_LABELS.early_prelims).toBe(EARLY_PRELIMS_LABEL);
    const bout = { cardSegment: "early_prelims" } as EventBout;
    expect(groupBoutsBySegment([bout])[0].label).toBe("Preliminares tempranas");
  });

  it("nadie vuelve a escribir «preliminares iniciales» en src", () => {
    const files = sources(SRC);
    expect(files.length).toBeGreaterThan(200);
    const bad = files.filter((file) => /preliminares\s+(?:\/\/\s*)?iniciales/i.test(readFileSync(file, "utf8")));
    expect(bad.map((file) => path.relative(SRC, file))).toEqual([]);
  });

  it("el rótulo no se escribe a mano fuera de la constante", () => {
    const bad = sources(SRC).filter((file) => /"Preliminares tempranas"/.test(readFileSync(file, "utf8")));
    expect(bad.map((file) => path.relative(SRC, file).replace(/\\/g, "/"))).toEqual(["lib/event-sections.ts"]);
  });
});
