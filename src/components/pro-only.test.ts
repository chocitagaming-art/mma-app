import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProOnly } from "@/components/pro-only";
import { PRO_GATE_ENABLED, PRO_NOTICE } from "@/lib/pro";

// [pro] The switch to charge for the «extra» one day (the owner, 7-dic). Off,
// it must leave the page EXACTLY as without it: no wrapper, no attribute, the
// children as they are. On, the children are not drawn at all (not hidden by
// CSS: they are not in the HTML) and a notice takes their place.

const child = () => createElement("b", { className: "num" }, "57 %");

describe("ProOnly", () => {
  it("the switch ships OFF", () => {
    expect(PRO_GATE_ENABLED).toBe(false);
  });

  it("off: the children exactly, byte for byte", () => {
    const bare = renderToStaticMarkup(child());
    expect(renderToStaticMarkup(createElement(ProOnly, { enabled: false, children: child() }))).toBe(bare);
    // And by default it reads the switch, which is off.
    expect(renderToStaticMarkup(createElement(ProOnly, { children: child() }))).toBe(bare);
  });

  it("on: the notice in their place, and the children are not in the HTML", () => {
    const html = renderToStaticMarkup(createElement(ProOnly, { enabled: true, children: child() }));
    expect(html).toBe(`<span class="pro-lock">${PRO_NOTICE}</span>`);
    expect(PRO_NOTICE).toBe("Disponible en MMA Status Pro");
    expect(html).not.toContain("57");
  });
});
