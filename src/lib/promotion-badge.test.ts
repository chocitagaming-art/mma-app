import { describe, expect, it } from "vitest";

import { promotionBadge, titlePlate } from "@/lib/promotion-badge";

describe("promotionBadge", () => {
  it("maps rows without origin (UFC, tabla `fights`) to the red UFC badge", () => {
    expect(promotionBadge({})).toEqual({
      label: "UFC",
      className: "bg-primary/10 text-primary",
    });
  });

  it("ignores a stray promotion on non-espn rows", () => {
    // Las filas UFC no llevan promotion, pero si llegara una no debe pintarse.
    expect(promotionBadge({ promotion: "Bellator" })).toEqual({
      label: "UFC",
      className: "bg-primary/10 text-primary",
    });
  });

  it("maps Bellator to the amber badge with the light-mode contrast fix", () => {
    expect(promotionBadge({ origin: "espn", promotion: "Bellator" })).toEqual({
      label: "Bellator",
      className:
        "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-400",
    });
  });

  it("maps Contender Series to the violet badge", () => {
    // Dana White's Contender Series: ESPN lo publica bajo la liga UFC, pero no
    // es un combate UFC. Color propio para que no se confunda con un regional.
    expect(
      promotionBadge({ origin: "espn", promotion: "Contender Series" }),
    ).toEqual({
      label: "Contender Series",
      className:
        "bg-violet-500/15 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300",
    });
  });

  it("only the exact 'Contender Series' is violet, not look-alike regionals", () => {
    // En la base hay 'BFC Contender Series', 'Contenders'… que son regionales.
    for (const promotion of ["BFC Contender Series", "Contenders", "contender series"]) {
      expect(promotionBadge({ origin: "espn", promotion }).className).toBe(
        "bg-muted text-muted-foreground",
      );
    }
  });

  it("maps other regionals to the muted badge with their short name", () => {
    expect(promotionBadge({ origin: "espn", promotion: "CFFC" })).toEqual({
      label: "CFFC",
      className: "bg-muted text-muted-foreground",
    });
  });

  it("falls back to 'Otra' when an espn row has no promotion", () => {
    expect(promotionBadge({ origin: "espn", promotion: null })).toEqual({
      label: "Otra",
      className: "bg-muted text-muted-foreground",
    });
  });
});

// [b-regionales] (the owner, 7-dic): the belts of other promotions in the ESPN
// history (LFA, Bellator, Pancrase…) are not «Título» alone, which reads as the
// UFC belt: «Título LFA». The UFC rows keep «Título».
describe("[b-regionales] titlePlate", () => {
  it("UFC row → «Título», the UFC belt", () => {
    expect(titlePlate({})).toEqual({ text: "Título", label: "Pelea por el título" });
  });

  it("🔴 a regional belt carries its promotion", () => {
    expect(titlePlate({ origin: "espn", promotion: "LFA" })).toEqual({
      text: "Título LFA",
      label: "Pelea por el título de LFA",
    });
    expect(titlePlate({ origin: "espn", promotion: "Bellator" }).text).toBe("Título Bellator");
  });

  it("an ESPN row with no promotion says «Título» and nothing invented", () => {
    expect(titlePlate({ origin: "espn", promotion: null })).toEqual({ text: "Título", label: "Pelea por el título" });
    expect(titlePlate({ origin: "espn", promotion: "  " }).text).toBe("Título");
  });
});

// [e-titulo-corto] (the owner, Ronda 3, 7-dic-2026): «Título 2022 PFL World
// Championship» was cut with «…». A table of short names for the belts of the
// ESPN history. Real names of fight_history_espn (title fights, read on 7-dic:
// 73 of 437 promotions, 199 fights, did not fit the plate at 1440 nor at 390).
// The accessible name and tooltip keep the full name.
describe("[e-titulo-corto] titlePlate: nombres cortos", () => {
  const text = (promotion: string) => titlePlate({ origin: "espn", promotion }).text;

  it("PFL: el año, la sede y la fase fuera", () => {
    for (const p of [
      "2022 PFL World Championship",
      "2021 PFL World Championships",
      "2025 PFL World Championships",
      "2023 PFL Europe Championship",
      "PFL Champions Series Dubai",
      "PFL Champions vs. Bellator Champions",
      "PFL Super Fights",
      "PFL",
    ]) {
      expect(text(p), p).toBe("Título PFL");
    }
  });

  it("el nombre entero sigue en su etiqueta y su title", () => {
    expect(titlePlate({ origin: "espn", promotion: "2022 PFL World Championship" })).toEqual({
      text: "Título PFL",
      label: "Pelea por el título de 2022 PFL World Championship",
    });
  });

  it("las grandes, con sus variantes de ESPN", () => {
    const cases: [string, string][] = [
      ["LFA", "Título LFA"],
      ["Bellator", "Título Bellator"],
      ["Cage Warriors", "Título Cage Warriors"],
      ["CWFC", "Título Cage Warriors"],
      ["KSW", "Título KSW"],
      ["KSW 101 Le Classique", "Título KSW"],
      ["ONE Championship", "Título ONE"],
      ["ONE Friday Fight Nights", "Título ONE"],
      ["ONE on Prime Video", "Título ONE"],
      ["One FC", "Título ONE"],
      ["Strikeforce/M-1 Global", "Título Strikeforce"],
      ["StrikeForce-EliteXC", "Título Strikeforce"],
      ["Rizin FF", "Título Rizin"],
      ["RIZIN FF", "Título Rizin"],
      ["Cage Fury Fighting Championships", "Título CFFC"],
      ["Cage Fury Fighting Championship", "Título CFFC"],
      ["Cage Fury Fighting Championhsips", "Título CFFC"],
      ["Fury Fighting Championship", "Título Fury FC"],
      ["Fury Fighting Championships", "Título Fury FC"],
      ["Road Fighting Championship", "Título Road FC"],
      ["Eagle Fighting Championship", "Título Eagle FC"],
      ["Urijah Faber's A1 Combat", "Título A1 Combat"],
      ["Lights Out Xtreme Fighting", "Título LXF"],
    ];
    for (const [p, want] of cases) expect(text(p), p).toBe(want);
  });

  it("«… Fighting Championship» de cualquier otra pasa a «… FC»", () => {
    expect(text("Victory Extreme Fighting Championship")).toBe("Título Victory Extreme FC");
    expect(text("Caged Steel Fighting Championship")).toBe("Título Caged Steel FC");
    expect(text("Naiza Fighting Championship")).toBe("Título Naiza FC");
    expect(text("Gomes Fight Championship")).toBe("Título Gomes FC");
  });

  it("no se inventa: One Pride (Trinidad) no es ONE, y lo corto se queda como está", () => {
    expect(text("One Pride MMA Fight Night")).toBe("Título One Pride MMA Fight Night");
    expect(text("Pancrase")).toBe("Título Pancrase");
    expect(text("Invicta FC")).toBe("Título Invicta FC");
    expect(text("Brave CF 96 & WFC")).toBe("Título Brave CF 96 & WFC");
  });
});
