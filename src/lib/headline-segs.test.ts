import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeadlineSegs } from "@/components/broadcast/titular";
import { joinSegs, type FigureTone, type HeadSeg } from "@/lib/headline-segs";

// d-7 «A + C»: a headline figure can be the RIVAL's side of a duel, in blue
// («y recibe 3,05», «73 % de lo que recibe»). An additive tone: key, belt and
// plain do not change. Fig already paints t-<tone>, so titular.tsx (shared by
// the home, /eventos and /en-vivo) is not touched.

describe("FigureTone «blue»", () => {
  it("a blue figure is painted as b.t-blue", () => {
    const blue: FigureTone = "blue";
    const segs: HeadSeg[] = ["y recibe ", { b: "3,05", tone: blue }];
    expect(renderToStaticMarkup(createElement(HeadlineSegs, { segs }))).toBe('y recibe <b class="t-blue">3,05</b>');
  });

  it("the old tones are unchanged", () => {
    const segs = joinSegs([[{ b: "2" }], [{ b: "4", tone: "belt" }], [{ b: "6", tone: "plain" }]]);
    expect(renderToStaticMarkup(createElement(HeadlineSegs, { segs }))).toBe(
      '<b>2</b>, <b class="t-belt">4</b> y <b class="t-plain">6</b>',
    );
  });
});
