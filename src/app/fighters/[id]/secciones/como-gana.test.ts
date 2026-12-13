import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ComoGanaSection } from "./como-gana";
import type { FighterHistoryItem } from "@/lib/types";

import type { FichaDetail, FichaFighter } from "./comun";

// d-7 «A + C» (T4): «Cómo gana» keeps the drawing of option C (the owner's
// choice): a bare headline (no plate, no rule: crítica A7) with its figure in
// red, and in both bars ONE method in red, the dominant one of the CAREER
// (D4, crítica A8), the same in the legend. KO stays ink, submission grey
// hatch, decision hollow; the first-round fact stays white.

type Career = { wins: number; ko: number | null; sub: number | null; firstRound?: number | null };
type Ufc = { koTko: number; submission: number; decision: number; other: number };

const win = (method: string | null) => ({ result: "win", method, endRound: 3 }) as unknown as FighterHistoryItem;

/** A history with every win of the career: the KO, the submissions and, for the rest, decisions. */
const fullCareer = ({ wins, ko, sub }: Career): FighterHistoryItem[] => [
  ...Array.from({ length: ko ?? 0 }, () => win("KO/TKO - Punches")),
  ...Array.from({ length: sub ?? 0 }, () => win("SUB - Armbar")),
  ...Array.from({ length: wins - (ko ?? 0) - (sub ?? 0) }, () => win("U-DEC")),
];

function render(
  career: Career,
  ufc: Ufc = { koTko: 0, submission: 0, decision: 0, other: 0 },
  fullHistory: FighterHistoryItem[] = career.ko === null ? [] : fullCareer(career),
): string {
  const fighter = {
    wins: career.wins,
    winsByKo: career.ko,
    winsBySubmission: career.sub,
    firstRoundFinishes: career.firstRound ?? null,
  } as unknown as FichaFighter;
  const total = ufc.koTko + ufc.submission + ufc.decision + ufc.other;
  const winMethods = { ...ufc, total } as unknown as FichaDetail["winMethods"];
  return renderToStaticMarkup(createElement(ComoGanaSection, { fighter, fullHistory, winMethods }));
}

const OLIVEIRA_UFC: Ufc = { koTko: 4, submission: 17, decision: 4, other: 0 };

/** The <span class="seg …"> of one bar, by its testid. */
function segments(html: string, testid: string): string[] {
  const start = html.indexOf(`data-testid="${testid}"`);
  if (start < 0) return [];
  const bar = html.slice(start, html.indexOf("</div></div>", start));
  return bar.match(/<span class="seg [^"]*"/g) ?? [];
}

describe("ComoGanaSection (T4)", () => {
  it("Oliveira (10 KO, 22 sum., 5 dec.): data-dominant=sub, submission red in BOTH bars, KO ink, decision hollow", () => {
    const html = render({ wins: 37, ko: 10, sub: 22, firstRound: 16 }, OLIVEIRA_UFC);
    expect(html).toContain('data-dominant="sub"');
    expect(segments(html, "wins-career")).toEqual([
      '<span class="seg seg--ko"',
      '<span class="seg seg--sub seg--top"',
      '<span class="seg seg--dec"',
    ]);
    expect(segments(html, "wins-ufc")).toEqual([
      '<span class="seg seg--ko"',
      '<span class="seg seg--sub seg--top"',
      '<span class="seg seg--dec"',
    ]);
    // the legend: the same method in red, the others in their grey
    expect(html).toMatch(/<span class="is-top"><i class="s"><\/i>Sumisión<\/span>/);
    expect(html.match(/is-top/g)).toHaveLength(1);
  });

  it("the headline is option C: bare (no plate, no rule), one red figure, «22 de sus 37 victorias, por sumisión»", () => {
    const html = render({ wins: 37, ko: 10, sub: 22, firstRound: 16 }, OLIVEIRA_UFC);
    expect(html).toContain('class="foco-cifra foco-cifra--key foco-cifra--bare"');
    expect(html).toContain('<b class="num num-foco">22</b>');
    expect(html.match(/<b class="num/g)).toHaveLength(1);
    expect(html).toMatch(/<span class="foco-cifra__txt"> de sus 37 victorias,<br\/>por sumisión<\/span>/);
  });

  it("(2, 1, 9) → the decisions are the red ones (D4), in the career bar and the UFC one", () => {
    const html = render({ wins: 12, ko: 2, sub: 1 }, { koTko: 1, submission: 0, decision: 6, other: 1 });
    expect(html).toContain('data-dominant="dec"');
    expect(segments(html, "wins-career")).toEqual([
      '<span class="seg seg--ko"',
      '<span class="seg seg--sub"',
      '<span class="seg seg--dec seg--top"',
    ]);
    expect(segments(html, "wins-ufc")).toEqual([
      '<span class="seg seg--ko"',
      '<span class="seg seg--dec seg--top"',
      '<span class="seg seg--oth"',
    ]);
    expect(html).toMatch(/<span class="is-top"><i class="d"><\/i>Decisión<\/span>/);
  });

  it("(3, 3, 1) → KO, the tie-break of finishHeadline", () => {
    const html = render({ wins: 7, ko: 3, sub: 3 });
    expect(html).toContain('data-dominant="ko"');
    expect(segments(html, "wins-career")[0]).toBe('<span class="seg seg--ko seg--top"');
  });

  // Codex: wins − KO − submissions is NOT all decisions.
  it("one win by disqualification, no KO and no submission → «otras», no headline and no red", () => {
    const html = render({ wins: 1, ko: 0, sub: 0 }, { koTko: 0, submission: 0, decision: 0, other: 1 }, [win("DQ")]);
    expect(segments(html, "wins-career")).toEqual(['<span class="seg seg--oth"']);
    expect(html).toContain('aria-label="Carrera: 0 KO, 0 sum., 0 dec., 1 otra"');
    expect(html).not.toContain("seg--dec");
    expect(html).not.toContain("data-dominant");
    expect(html).not.toContain("foco-cifra");
    expect(html).toContain("Otras o sin clasificar");
  });

  it("decisions are the ones on record; the rest, «otras», out of the headline's figure", () => {
    const history = [win("KO"), ...Array.from({ length: 5 }, () => win("U-DEC")), win("DQ")];
    const html = render({ wins: 8, ko: 1, sub: 0 }, undefined, history);
    expect(html).toContain('aria-label="Carrera: 1 KO, 0 sum., 5 dec., 2 otras"');
    expect(html).toContain('data-dominant="dec"');
    expect(html).toContain('<b class="num num-foco">5</b>');
  });

  it("«otras» that could change the answer → no dominant (3 KO, 2 dec., 4 unknown)", () => {
    const html = render({ wins: 9, ko: 3, sub: 0 }, undefined, [win("KO"), win("KO"), win("KO"), win("U-DEC"), win("S-DEC")]);
    expect(html).toContain('aria-label="Carrera: 3 KO, 0 sum., 2 dec., 4 otras"');
    expect(html).not.toContain("data-dominant");
    expect(html).not.toContain("foco-cifra");
  });

  it("more decisions on record than the career has room for (9 KO + 7 sum. of 16, 2 UFC dec.) → no breakdown", () => {
    const html = render({ wins: 16, ko: 9, sub: 7 }, { koTko: 3, submission: 1, decision: 2, other: 0 }, [win("U-DEC"), win("U-DEC")]);
    expect(html).toContain('data-testid="wins-career-unknown"');
    expect(html).not.toContain("data-dominant");
  });

  it("singulars: «1 victoria», «finalización en el primer asalto», «la única que tiene»", () => {
    const html = render({ wins: 2, ko: 1, sub: 0, firstRound: 1 }, { koTko: 1, submission: 0, decision: 0, other: 0 });
    expect(html).toContain("<small>2 victorias</small>");
    expect(html).toContain("<small>1 victoria</small>");
    expect(html).toContain("finalización en el primer asalto");
    expect(html).toContain("en su carrera profesional, la única que tiene.");
    expect(html).not.toMatch(/\b1 (victorias|finalizaciones)/);
  });

  it("no finish at all → no «de sus 0 finalizaciones»", () => {
    const html = render({ wins: 3, ko: 0, sub: 0, firstRound: 0 });
    expect(html).toContain("en su carrera profesional.");
    expect(html).not.toContain("de sus 0");
  });

  it("the figure and each word of its method are apart, so a word without room goes whole", () => {
    const html = render({ wins: 37, ko: 10, sub: 22 }, OLIVEIRA_UFC);
    expect(html).toContain("<b><span>4</span> <span>KO</span><span>/TKO</span></b>");
    expect(html).toContain("<b><span>5</span> <span>dec.</span></b>");
  });

  it("no reliable career breakdown → no dominant and no red, not even in the UFC bar", () => {
    const html = render({ wins: 20, ko: null, sub: null }, OLIVEIRA_UFC);
    expect(html).toContain('data-testid="wins-career-unknown"');
    expect(html).not.toContain("data-dominant");
    expect(html).not.toContain("seg--top");
    expect(html).not.toContain("is-top");
  });

  it("no victories → the empty state, nothing in red", () => {
    const html = render({ wins: 0, ko: 0, sub: 0 });
    expect(html).toContain("Aún no tiene victorias registradas.");
    expect(html).not.toContain("seg--top");
    expect(html).not.toContain("<b class=\"num");
  });

  it("keeps the testids wins-career, wins-ufc and first-round", () => {
    const html = render({ wins: 37, ko: 10, sub: 22, firstRound: 16 }, OLIVEIRA_UFC);
    for (const id of ["wins-career", "wins-ufc", "first-round"]) expect(html).toContain(`data-testid="${id}"`);
  });
});

describe("ficha-ac-como-gana.css (T4)", () => {
  const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha-ac-como-gana.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  it("is one @layer components block and every rule hangs from .ficha", () => {
    expect(css.trim()).toMatch(/^@layer components \{[\s\S]*\}$/);
    const selectors = (css.match(/[^{}]+(?=\{)/g) ?? []).map((s) => s.trim()).filter((s) => !s.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim(), selector).toMatch(/^\.ficha( |$)/);
    }
  });

  it("the dominant segment is the red fill with WHITE letters (contrast, crítica C), and so is its swatch", () => {
    expect(css).toMatch(/\.ficha \.seg\.seg--top\s*\{[^}]*background:\s*var\(--tally-fill\)[^}]*color:\s*#fff/);
    expect(css).toMatch(/\.ficha \.wbar__legend \.is-top i\s*\{[^}]*background:\s*var\(--tally-fill\)/);
  });
});
