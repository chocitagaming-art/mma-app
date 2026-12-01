import { describe, expect, it } from "vitest";

import { fighterDisplayName, homonymSuffix } from "@/lib/fighter-display-name";

// u-i6e (1-dic-2026): two real people share a name in the base (Bruno Silva
// «Bulldog», flyweight, and Bruno Silva «Blindado», middleweight). The search,
// the /fighters list and the profile tell them apart by their CURRENT weight
// class. The suffix only exists for a homonym: the query hands a weight class
// only when another profile carries the same name (homonymWeightClassSql).

describe("fighterDisplayName", () => {
  it("un homónimo del mosca lleva su categoría en español", () => {
    expect(fighterDisplayName("Bruno Silva", "Flyweight")).toBe("Bruno Silva · Peso Mosca");
  });

  it("el otro homónimo, del medio, lleva la suya", () => {
    expect(fighterDisplayName("Bruno Silva", "Middleweight")).toBe("Bruno Silva · Peso Medio");
  });

  it("sin homónimo (categoría null o ausente) el nombre va tal cual", () => {
    expect(fighterDisplayName("Robert Ruchala", null)).toBe("Robert Ruchala");
    expect(fighterDisplayName("Robert Ruchala", undefined)).toBe("Robert Ruchala");
    expect(fighterDisplayName("Robert Ruchala", "")).toBe("Robert Ruchala");
  });

  it("una categoría femenina lleva la (F) de formatWeightClass", () => {
    expect(fighterDisplayName("Ana Silva", "Women's Flyweight")).toBe("Ana Silva · Peso Mosca (F)");
  });
});

describe("homonymSuffix", () => {
  it("devuelve solo la etiqueta, para pintarla aparte en el h1 de la ficha", () => {
    expect(homonymSuffix("Flyweight")).toBe("Peso Mosca");
    expect(homonymSuffix(null)).toBeNull();
    expect(homonymSuffix("   ")).toBeNull();
  });
});
