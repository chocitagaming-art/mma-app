import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ActaFilm, ActaGripBand } from "@/components/fight/acta-film";
import type { ActaFilmView, ActaGrip } from "@/lib/acta-film";

// «La película del acta» (hueco 5): what the markup must carry so nothing is
// cut at the edges (review of 8-dic-2026, /fights/11577 and /fights/4573).

const names = { red: "Adesanya", blue: "Pereira" };

function view(round: number, share: number, rounds = 3): ActaFilmView {
  return {
    headline: { segs: ["Algo"], tone: "plain" },
    lede: [],
    reel: Array.from({ length: rounds }, (_, i) => ({
      round: i + 1,
      fought: i + 1 <= round,
      share: i + 1 < round ? 1 : i + 1 === round ? share : 0,
      clock: "5:00",
      finish: i + 1 === round ? "Sumisión · 1:15" : null,
    })),
    finishCorner: "red",
    rounds: [],
    names,
  };
}
const html = (v: ActaFilmView) => renderToStaticMarkup(createElement(ActaFilm, { view: v }));

describe("ActaFilm · the finish plate never leaves the strip", () => {
  it("🪤 a finish at 1:15 of the 1st of 3 (11577 at 375 px): the plate is anchored to the left", () => {
    expect(html(view(1, 0.25))).toMatch(/class="pacta__ko pacta__ko--r pacta__ko--start"/u);
  });
  it("a finish at the end of the last round: anchored to the right", () => {
    expect(html(view(3, 0.95))).toMatch(/class="pacta__ko pacta__ko--r pacta__ko--end"/u);
  });
  it("a finish in the middle: centred, as the mock-up", () => {
    expect(html(view(2, 0.5))).toMatch(/class="pacta__ko pacta__ko--r"/u);
  });
});

describe("ActaGripBand · a very short stretch keeps only its colour", () => {
  const grip: ActaGrip = {
    kind: "split",
    label: "x",
    segments: [
      { corner: "red", share: 0.01, percent: 1, seconds: 3, clock: "0:03" },
      { corner: "nobody", share: 0.69, percent: 69, seconds: 207, clock: "3:27" },
      { corner: "blue", share: 0.3, percent: 30, seconds: 90, clock: "1:30" },
    ],
  };
  const out = renderToStaticMarkup(createElement(ActaGripBand, { grip, names }));
  it("🪤 3 s (4573, round 2): no «0:0» cut inside the bar; the key below still says 0:03", () => {
    expect(out).toMatch(/<span class="pacta__g pacta__g--red"[^>]*><\/span>/u);
    expect(out).toContain("Adesanya sujetó <b>0:03</b>");
  });
  it("a wide stretch keeps its clock", () => {
    expect(out).toContain("Nadie · 3:27");
    expect(out).toMatch(/pacta__g--blue"[^>]*>1:30<\/span>/u);
  });
});
