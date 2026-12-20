import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The faces of /eventos/[id]. The rows of the card: a bust with no box
// (caras-busto, 11-dic), and loading.tsx draws the same `.fr__av--bust`, so
// nothing jumps (e2e/evento-caras.spec.ts measures both). The forecasts: the
// small face on its corner's plate (13-dic, plate-face.tsx), 60 px and 46 on a
// phone. The old frame, with a rule across the neck, is gone from both.
// Also r-8: the «Dónde verlo» chevron must stay turned while hovered.

const css = readFileSync(fileURLToPath(new URL("./evento.css", import.meta.url)), "utf8");

describe("evento.css: no frame round a face (13-dic)", () => {
  /** Every rule whose selector names `cls`, as [selector, body]. */
  const rules = (cls: string) =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*)\{([^{}]*)\}/g)]
      .map((m) => [m[1].trim(), m[2]] as const)
      .filter(([selector]) => selector.includes(cls));

  it("the card rows: no background, shadow or cut on the face's box", () => {
    const face = rules(".fr__av").filter(([selector]) => !/::after|img/.test(selector));
    expect(face.length).toBeGreaterThan(0);
    for (const [selector, body] of face) {
      expect(body, selector).not.toMatch(/background|box-shadow|border|overflow/);
    }
  });

  it("the forecasts: only the height of the plate, 60 px and 46 on a phone, and no rule over it", () => {
    // the last TOP-LEVEL @media before it: the forecasts have a nested one for 320 px
    const media = css.lastIndexOf("\n  @media", css.indexOf("--h: 46px"));
    expect(css.slice(media, css.indexOf("{", media)).trim()).toBe("@media (max-width: 640px)");
    expect(rules(".pvf").map(([selector, body]) => [selector, body.trim()])).toEqual([
      [".evd .pvf", "--h: 60px;"],
      [".evd .pvf", "--h: 46px;"],
    ]);
  });
});

describe("evento.css: «Favorito de las casas» by section", () => {
  // [n-18] «Preliminares tempranas» is longer than «Preliminares iniciales» was: in a box of
  // 240-272 px (320-352 px phones, 904-1180 px desktops) its figure fell to a second row. There the
  // labels go at 100 % stretch and .03em (202 → 172 px, measured on the 1093).
  it("[n-18] in a narrow box the three-row split's labels are set narrower", () => {
    expect(css).toMatch(/\.evd \.acierto__split--rows \{[^}]*container: acierto-split \/ inline-size;/);
    expect(css).toMatch(
      /@container acierto-split \(max-width: 272px\) \{\s*\.evd \.acierto__split--rows dt \{\s*font-stretch: 100%;\s*letter-spacing: 0\.03em;/,
    );
  });
});

// caras-busto (the owner, 11-dic, option A of maqueta-cabezas): on /eventos and
// /ufc-hoy the face has no box: a bigger bust over a thin rule. Its column is
// exactly as tall as the photo card-row.tsx paints (BUST_BOX): 76 × 88 px,
// 60 × 76 on a phone and 64 × 80 in a row with a result on one line. A photo
// taller than its column = the head over the row above (Codex, 11-dic).
const cardRow = readFileSync(
  fileURLToPath(new URL("../../../components/evento/card-row.tsx", import.meta.url)),
  "utf8",
);

describe("evento.css: the card rows' bust (caras-busto)", () => {
  const bustRules = () => {
    const phoneStart = css.indexOf("@media (max-width: 700px)");
    const phoneEnd = css.indexOf("@media", phoneStart + 1);
    return [...css.matchAll(/\.evd \.fr__av--bust \{([^}]*)\}/g)].map((m) => ({
      phone: (m.index ?? 0) > phoneStart && (m.index ?? 0) < phoneEnd,
      body: m[1],
    }));
  };

  it("76 × 88 px from 701 px up, no box, as tall as the 88 px photo", () => {
    const desktop = bustRules().filter((r) => !r.phone);
    expect(desktop).toHaveLength(1);
    expect(desktop[0].body).toMatch(/width:\s*76px/);
    expect(desktop[0].body).toMatch(/height:\s*88px/);
    expect(cardRow).toMatch(/BUST_BOX =\s*"[^"]*\bh-\[88px\]/);
  });

  it("60 × 76 px on a phone (≤700 px), as tall as the 76 px photo, and the same breakpoint", () => {
    const phone = bustRules().filter((r) => r.phone);
    expect(phone).toHaveLength(1);
    expect(phone[0].body).toMatch(/width:\s*60px/);
    expect(phone[0].body).toMatch(/height:\s*76px/);
    // max-width: 700px is ≤ 700; Tailwind's max-[701px] is < 701: the same widths
    expect(cardRow).toMatch(/max-\[701px\]:h-\[76px\]/);
    expect(cardRow).not.toMatch(/max-\[700px\]/);
  });

  it("a row with a result on one line (≥1101 px): 64 × 80 px, as tall as its 80 px photo", () => {
    expect(css).toMatch(
      /@media \(min-width: 1101px\) \{\s*\.evd \.fr__av--bust\.fr__av--res \{\s*width:\s*64px;\s*height:\s*80px;/,
    );
    expect(cardRow).toMatch(/min-\[1101px\]:h-\[80px\]/);
  });

  it("the foot: a 1 px rule; the winner's, 2 px and faded at the sides like the photo (v-4, B)", () => {
    expect(css).toMatch(/\.evd \.fr__av--bust::after \{[^}]*height:\s*1px[^}]*background:\s*var\(--rule\)/);
    const win = css.match(/\.evd \.fr__f\.win \.fr__av--bust::after \{([^}]*)\}/)?.[1] ?? "";
    expect(win).toMatch(/height:\s*2px/);
    expect(win).toMatch(/background:\s*var\(--ink\)/);
    expect(win).toMatch(/(?<!-webkit-)mask-image:\s*linear-gradient\(90deg, transparent 0, #000 24%, #000 76%, transparent 100%\)/);
  });

  it("«Pelea de la noche» breaks inside the division column (v-4, P1)", () => {
    expect(css).toMatch(/\.evd \.fr__div \.plate--bono \{[^}]*white-space:\s*normal[^}]*max-width:\s*100%/);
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

// [e-metodos] review of 7-dic: on a phone (≤ 900 px) the caption under the
// main event's photo was centred with left: 50% + translateX(-50%) and on one
// line (nowrap). With the method's detail it ran off both sides of a 390 px
// screen: «KO/TKO (patada a la cabeza)» went from -20 to 410 px and cut «Gana».
// It spans the photo's box and wraps, centred (the real widths in a browser:
// scratchpad r3/b-metodos/fix-medir.cjs).
describe("evento.css: the winner's caption wraps on a phone [e-metodos]", () => {
  /** The body of the `.evd .rh__win figcaption` rule inside the first ≤ 900 px block that has one. */
  const phoneCaption = () => {
    for (const m of css.matchAll(/\.evd \.rh__win figcaption \{([^}]*)\}/g)) {
      const at = m.index ?? 0;
      const media = css.lastIndexOf("@media", at);
      if (css.slice(media, css.indexOf("{", media)).trim() === "@media (max-width: 900px)") return m[1];
    }
    return null;
  };

  it("spans the photo's box instead of hanging from its centre", () => {
    const body = phoneCaption();
    expect(body, "a caption rule in a (max-width: 900px) block").not.toBeNull();
    expect(body).toMatch(/left:\s*0/);
    expect(body).toMatch(/right:\s*0/);
    expect(body).not.toMatch(/translateX/);
  });

  it("wraps, centred: the method goes under the name when it does not fit", () => {
    const body = phoneCaption() ?? "";
    expect(body).toMatch(/flex-wrap:\s*wrap/);
    expect(body).toMatch(/white-space:\s*normal/);
    expect(body).toMatch(/justify-content:\s*center/);
    expect(body).toMatch(/text-align:\s*center/);
  });
});
