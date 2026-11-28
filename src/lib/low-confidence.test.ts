import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { LOW_CONFIDENCE_NOTE } from "@/lib/low-confidence";

// i7 (B402 / t4-5-10 / B1534) — «la frase del 50/50».
//
// With low confidence the two prediction cards said the model «se mantiene en
// una base cercana al 50/50», while the bar right next to it drew the model's
// figure as it came: 0.706, 0.694, 0.664 and 0.313 in the 1095 and 1099 cards.
// The sentence was false on more than half of the bouts each Saturday. The
// model is not touched (that is the ingestion's); the sentence now says what
// the bar does. Both cards read it from one place.

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

describe("the low-confidence note", () => {
  it("never promises a 50/50 and says the bar shows the model's figure as it is", () => {
    expect(LOW_CONFIDENCE_NOTE).not.toMatch(/50\s*\/\s*50|50 %|cercana al 50/i);
    expect(LOW_CONFIDENCE_NOTE).toMatch(/la barra/i);
    expect(LOW_CONFIDENCE_NOTE).toMatch(/referencia/i);
  });

  for (const path of ["../components/market-model-comparison.tsx", "../components/matchup/prediction-section.tsx"]) {
    it(`${path.split("/").pop()} uses it and no longer writes «50/50» by hand`, () => {
      const source = read(path);
      expect(source).toContain("LOW_CONFIDENCE_NOTE");
      expect(source).not.toMatch(/50\/50/);
    });
  }
});
