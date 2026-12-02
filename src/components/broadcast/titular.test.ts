import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeadlineSegs, markKeyword } from "@/components/broadcast/titular";

// «Titulares», option 2 (owner, 2-dic-2026): the figure stays red and ONE key
// word goes red too (gold when it talks about belts), in a <span> that keeps
// the headline's condensed letter.

const html = (node: ReturnType<typeof markKeyword>) => renderToStaticMarkup(createElement(Fragment, null, node));

describe("markKeyword", () => {
  it("marca solo la PRIMERA coincidencia, en rojo", () => {
    expect(html(markKeyword("Stirling tumba a Prochazka y tumba", { re: /\btumba\b/ }))).toBe(
      'Stirling <span class="h-kw text-[var(--acc)]">tumba</span> a Prochazka y tumba',
    );
  });

  it("en dorado si habla de cinturones", () => {
    expect(html(markKeyword("llevan cinturón", { re: /cinturón/, tone: "belt" }))).toBe(
      'llevan <span class="h-kw text-[var(--gold-ink)]">cinturón</span>',
    );
  });

  it("sin coincidencia o sin palabra, el texto tal cual", () => {
    expect(markKeyword("Gane gana a Aspinall", { re: /\btumba\b/ })).toBe("Gane gana a Aspinall");
    expect(markKeyword("Stirling tumba a Prochazka", undefined)).toBe("Stirling tumba a Prochazka");
  });

  it("un apellido con mayúscula no es el verbo («Gane» no es «gana»)", () => {
    expect(html(markKeyword("Gane gana a Aspinall", { re: /\b(tumba|somete|gana|empatan)\b/ }))).toBe(
      'Gane <span class="h-kw text-[var(--acc)]">gana</span> a Aspinall',
    );
  });
});

describe("HeadlineSegs con palabra clave", () => {
  it("la cifra sigue en su <b> y la palabra se marca en el trozo de texto donde está", () => {
    const out = renderToStaticMarkup(
      createElement(HeadlineSegs, {
        segs: [{ b: "Cinco", tone: "belt" }, " de los seis primeros llevan cinturón"],
        keyword: { re: /cinturón/, tone: "belt" },
      }),
    );
    expect(out).toBe(
      '<b class="t-belt">Cinco</b> de los seis primeros llevan <span class="h-kw text-[var(--gold-ink)]">cinturón</span>',
    );
  });

  it("una expresión con /g también marca (sin lastIndex que se arrastre entre test y match)", () => {
    const out = renderToStaticMarkup(
      createElement(HeadlineSegs, { segs: ["llevan cinturón"], keyword: { re: /cinturón/g, tone: "belt" } }),
    );
    expect(out).toBe('llevan <span class="h-kw text-[var(--gold-ink)]">cinturón</span>');
  });

  it("sin palabra clave, igual que antes", () => {
    const out = renderToStaticMarkup(createElement(HeadlineSegs, { segs: ["Jones manda con ", { b: "27-1-0" }] }));
    expect(out).toBe("Jones manda con <b>27-1-0</b>");
  });
});
