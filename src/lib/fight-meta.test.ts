import { describe, expect, it } from "vitest";

import { fightDescription } from "@/lib/fight-meta";

// [d-19] The description of /fights/[id] said «Resultado de la pelea» on every
// fight, upcoming ones too (inventory of 8-dic-2026, 19243 Oliveira-Lopes).
// It now says what the page holds in each state.

const base = {
  red: { name: "Charles Oliveira" },
  blue: { name: "Renato Moicano" },
  eventName: "UFC 335",
  status: null as string | null,
  winnerId: null as number | null,
  method: null as string | null,
};

describe("fightDescription", () => {
  it("a fought bout: the result and the stats", () => {
    const d = fightDescription({ ...base, winnerId: 1, method: "KO/TKO" });
    expect(d).toBe(
      "Resultado de la pelea y comparación de estadísticas para Charles Oliveira vs Renato Moicano (UFC 335).",
    );
  });

  it("a draw (method, no winner) is still a result", () => {
    expect(fightDescription({ ...base, method: "Decision - Split" })).toMatch(/^Resultado de la pelea/);
  });

  it("an upcoming bout: never «resultado», it is the preview", () => {
    const d = fightDescription(base);
    expect(d).not.toMatch(/[Rr]esultado/);
    expect(d).toBe(
      "Previa de Charles Oliveira vs Renato Moicano (UFC 335): cara a cara, cuotas de las casas y la predicción del modelo.",
    );
  });

  it("a cancelled bout says so, and promises no result", () => {
    const d = fightDescription({ ...base, status: "cancelled" });
    expect(d).not.toMatch(/[Rr]esultado/);
    expect(d).toBe("Charles Oliveira vs Renato Moicano (UFC 335), combate cancelado: el cara a cara y las cuotas que había.");
  });

  it("without an event name, no empty brackets", () => {
    const d = fightDescription({ ...base, eventName: null });
    expect(d).toBe(
      "Previa de Charles Oliveira vs Renato Moicano: cara a cara, cuotas de las casas y la predicción del modelo.",
    );
  });
});

describe("/fights/[id] generateMetadata", () => {
  it("takes its description from fightDescription, not a fixed «Resultado…»", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/fights/[id]/page.tsx", "utf8");
    expect(src).toContain("description: fightDescription(fight)");
    expect(src).not.toMatch(/description: `Resultado de la pelea/);
  });
});
