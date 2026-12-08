import { describe, expect, it } from "vitest";

import { splitFigureUnits } from "@/lib/figure-units";

// «La sala», «Así acabó la última» (side by side with maqueta-envivo, 8-dic-2026):
// the mock-up draws «27%», «3h 10min» and «4·1·9» with the units small and the
// separators tight; the build drew «27 %», «3 h 10 min» and «4 · 1 · 9» all at
// the figure's size. The figure stays one string in the data: this only splits
// it for drawing.
describe("splitFigureUnits", () => {
  it("a percentage: the number, then «%» as a unit", () => {
    expect(splitFigureUnits("27 %")).toEqual([{ text: "27" }, { text: "%", unit: true }]);
  });

  it("hours and minutes: each unit small, a space before the next number", () => {
    expect(splitFigureUnits("3 h 10 min")).toEqual([
      { text: "3" },
      { text: "h", unit: true },
      { text: " 10" },
      { text: "min", unit: true },
    ]);
  });

  it("a tally with «·»: one piece, the separators tight", () => {
    expect(splitFigureUnits("4 · 1 · 9")).toEqual([{ text: "4·1·9" }]);
  });

  it("a clock or a bare number stays whole", () => {
    expect(splitFigureUnits("3:23")).toEqual([{ text: "3:23" }]);
    expect(splitFigureUnits("12")).toEqual([{ text: "12" }]);
    expect(splitFigureUnits("0,6")).toEqual([{ text: "0,6" }]);
  });

  it("nothing in, nothing out", () => {
    expect(splitFigureUnits("")).toEqual([]);
  });
});
