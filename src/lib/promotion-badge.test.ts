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
