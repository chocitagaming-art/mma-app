import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// r-9 (30-nov-2026): the owner wants bigger faces in the «Cartelera estelar»
// and «Preliminares» rows of /eventos/[id] (EventCardRow, `.fr__av`). They were
// 40 px (36 on a phone), almost the mock-up's 44/40/34. Now 56 px from 701 px
// up and 52 px on a phone: a conscious step past final/v2, asked by the owner.
// loading.tsx draws the same `.fr__av`, so the skeleton grows with it and
// nothing jumps (e2e/evento-caras.spec.ts measures both). The real sizes in a
// browser: e2e/portada-cartelera.spec.ts (comprobarFicha).
// Also r-8: the «Dónde verlo» chevron must stay turned while hovered.

const css = readFileSync(fileURLToPath(new URL("./evento.css", import.meta.url)), "utf8");

/** The body of every `.evd .fr__av {…}` rule, with whether it sits inside the ≤700 px block. */
function faceRules(): { phone: boolean; body: string }[] {
  const phoneStart = css.indexOf("@media (max-width: 700px)");
  const phoneEnd = css.indexOf("@media", phoneStart + 1);
  const out: { phone: boolean; body: string }[] = [];
  for (const m of css.matchAll(/\.evd \.fr__av \{([^}]*)\}/g)) {
    const at = m.index ?? 0;
    out.push({ phone: at > phoneStart && at < phoneEnd, body: m[1] });
  }
  return out;
}

describe("evento.css: the card rows' faces (r-9)", () => {
  it("56 px from 701 px up", () => {
    const desktop = faceRules().filter((r) => !r.phone);
    expect(desktop).toHaveLength(1);
    expect(desktop[0].body).toMatch(/width:\s*56px/);
    expect(desktop[0].body).toMatch(/height:\s*56px/);
  });

  it("52 px on a phone (≤700 px)", () => {
    const phone = faceRules().filter((r) => r.phone);
    expect(phone).toHaveLength(1);
    expect(phone[0].body).toMatch(/width:\s*52px/);
    expect(phone[0].body).toMatch(/height:\s*52px/);
  });
});

describe("evento.css: the «Dónde verlo» chevron (r-8)", () => {
  it("open beats hover: the open rule also names :hover", () => {
    expect(css).toMatch(/\.evd \.ev-watch\[aria-expanded="true"\]:hover \.chev/);
  });
});

// n-2 (6-dic-2026), review of the A3: a past event with no main-event figures
// (1042, 1043, 1094) left the first column holding the headline alone, ~720 px
// of nothing. page.tsx sets `res-top--sin-estelar` and the night goes back
// under the headline (e2e/evento-cifras.spec.ts measures it; this runs without
// a database).
describe("evento.css: no main-event figures (res-top--sin-estelar)", () => {
  /** The body of the (only) rule for `selector`. */
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("}", at));
  };

  it("the night takes the main event's place, under the headline", () => {
    expect(rule(".evd .res-top--cifras.res-top--sin-estelar")).toMatch(/"head win side"\s*"noche win side"/);
    expect(rule(".evd .res-top--cifras.res-top--nowin.res-top--sin-estelar")).toMatch(/"head side"\s*"noche side"/);
  });

  it("with no rule above it and 2 × 2, as before the A3", () => {
    expect(rule(".evd .res-top--cifras.res-top--sin-estelar > .ncf")).toMatch(/border-top:\s*0/);
    expect(rule(".evd .res-top--cifras.res-top--sin-estelar > .ncf .ncf__grid")).toMatch(
      /grid-template-columns:\s*repeat\(2,/,
    );
  });

  it("after the A3 places, so it wins (same media, later in the file)", () => {
    expect(css.indexOf(".evd .res-top--cifras.res-top--sin-estelar {")).toBeGreaterThan(
      css.lastIndexOf('"estelar noche noche"'),
    );
  });
});

// Megatest of t1/integra-1206 (6-dic-2026): the 1105's official data turned
// «Decisión» into «Decisión unánime», and «Gana · Roman Kopylov · Decisión
// unánime» (~280 px, on one line, right-aligned) ran 27 px under the main
// event's panel from 1181 px, where the winner's column is 250 px. From 901 up
// the caption keeps to its column and wraps, whatever the method's length.
describe("evento.css: the winner's caption keeps to its column (A3)", () => {
  const SEL = ".evd .res-top--cifras .rh__win figcaption {";
  /** Every rule for the caption, with the header of the @media it sits in. */
  const captionRules = () =>
    [...css.matchAll(/\.evd \.res-top--cifras \.rh__win figcaption \{([^}]*)\}/g)].map((m) => {
      const at = m.index ?? 0;
      const media = css.lastIndexOf("@media", at);
      return { media: css.slice(media, css.indexOf("{", media)).trim(), body: m[1] };
    });

  it("from 901 up, with no upper bound (not only at 901-1180)", () => {
    expect(css.indexOf(SEL)).toBeGreaterThan(-1);
    const open = captionRules().filter((r) => r.media === "@media (min-width: 901px)");
    expect(open, "a rule in a bare (min-width: 901px) block").toHaveLength(1);
    expect(open[0].body).toMatch(/left:\s*0/);
    expect(open[0].body).toMatch(/right:\s*0/);
    expect(open[0].body).toMatch(/flex-wrap:\s*wrap/);
    expect(open[0].body).toMatch(/white-space:\s*normal/);
  });
});
