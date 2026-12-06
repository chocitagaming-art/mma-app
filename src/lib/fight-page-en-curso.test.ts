import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { footerBandClass, nextFooterBand } from "@/components/footer-show-lazy";

// [fights] what the owner saw on /fights/<id> during velada 1105 (5-dic-2026).

const leer = (ruta: string) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

describe("/fights/[id] asks live_fight_stats for a fight with no result", () => {
  const page = leer("../app/fights/[id]/page.tsx");

  it("reads the live row (getLiveFightStats) and hands it to the face-off", () => {
    expect(page).toMatch(/import \{[^}]*getLiveFightStats[^}]*\} from "@\/lib\/queries\/live";/);
    expect(page).toMatch(/getLiveFightStats\(\[fightId\]\)/);
    expect(page.match(/<FightPageFaceOff fight=\{fight\} live=\{live\} \/>/g) ?? []).toHaveLength(2);
  });

  it("only for a fight still without a result: the 8.800 finished ones pay no extra query", () => {
    expect(page).toMatch(/const live =\s*isUpcoming\s*\?\s*\(*await getLiveFightStats\(\[fightId\]\)\)\.get\(fightId\) \?\? null\)?\s*:\s*null;/);
  });

  it("🪤 the 60 s of getFightDetail stay as they are", () => {
    const q = leer("./queries/fights.ts");
    expect(q).not.toMatch(/revalidate:\s*(?!60\b)\d+/);
  });
});

// The ~300 px hole between the radar and the footer (seen at 1253 px): it is
// NOT the fight page. It is the footer's «Volvemos…» band (292 px at 1253),
// which the server paints with an EMPTY headline that keeps its height, and
// which only gets its words when the footer comes within 800 px. Anything that
// never gets there (a full-page capture, a page left at the top) saw a black
// hole. Now, when the first reading of the observer says the footer is far,
// the band folds (out of sight: nothing on screen moves) and unfolds at 800 px,
// as before. A short page, with the footer in sight, never folds: no jump.
describe("the footer's band: folded while far, never on the first screen", () => {
  it("before the observer answers (server, hydration) it keeps its height, as before", () => {
    expect(footerBandClass("unknown")).toBe("is-far");
  });

  it("the first reading says far → folded (and the photo still not asked)", () => {
    const band = nextFooterBand("unknown", false);
    expect(band).toBe("far");
    expect(footerBandClass(band)).toBe("is-far is-folded");
  });

  it("near → unfolded and loaded, and it never folds again", () => {
    expect(nextFooterBand("unknown", true)).toBe("near");
    expect(nextFooterBand("far", true)).toBe("near");
    expect(nextFooterBand("near", false)).toBe("near");
    expect(footerBandClass("near")).toBeUndefined();
  });

  it("the CSS folds only .is-folded (the empty band of .is-far alone keeps its height)", () => {
    const css = leer("../app/retransmision.css");
    expect(css).toContain(".is-folded .p3__show{display:none}");
    expect(css).not.toMatch(/\.is-far \.p3__show\{display:none/);
  });

  it("the island uses them", () => {
    const src = leer("../components/footer-show-lazy.tsx");
    expect(src).toMatch(/className=\{footerBandClass\(band\)\}/);
    expect(src).toMatch(/nextFooterBand\(/);
  });
});
