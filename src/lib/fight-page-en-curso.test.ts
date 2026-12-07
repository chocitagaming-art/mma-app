import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { footerBandClass, nextFooterBand, stickToBottom } from "@/components/footer-show-lazy";

// [fights] what the owner saw on /fights/<id> during velada 1105 (5-dic-2026).

const leer = (ruta: string) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

describe("/fights/[id] asks live_fight_stats for a fight with no result", () => {
  const page = leer("../app/fights/[id]/page.tsx");

  it("reads the live row (getLiveFightStats) and hands it to the face-off", () => {
    expect(page).toMatch(/import \{[^}]*getLiveFightStats[^}]*\} from "@\/lib\/queries\/live";/);
    expect(page).toMatch(/getLiveFightStats\(\[fightId\]\)/);
    expect(page.match(/<FightPageFaceOff fight=\{fight\} live=\{live\}[^>]*\/>/g) ?? []).toHaveLength(2);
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

// Review of [fights] (6-dic-2026): pressing End (or dragging the scrollbar to
// the bottom) lands with the band folded; it then grows and pushed the end of
// the footer («Aviso legal») out of sight. Measured at 1253x800 on
// /fights/22143: «Aviso legal» at top 1175 of an 800 px screen.
describe("the footer's band growing under a reader at the bottom keeps the end of the page in view", () => {
  // Measured with End on /clasificacion at 1253x800: the smooth scroll stops at
  // the old bottom (7763) while the band grows to 8055 and then to 8292.
  it("landed on (or was at) the old bottom when it grew: to the new bottom", () => {
    expect(stickToBottom(7763, 7763, 8055)).toBe(8055);
    expect(stickToBottom(8055, 8055, 8292)).toBe(8292);
    expect(stickToBottom(7762, 7763, 8055)).toBe(8055);
  });

  it("anywhere else (a normal scroll unfolds it 800 px before): left alone", () => {
    expect(stickToBottom(6500, 7763, 8055)).toBeNull();
  });

  // Megatest of t1/integra-1206 (6-dic-2026), e2e/clasificacion.spec.ts «Atrás
  // desde un luchador»: the band grew while /clasificacion was still short
  // (old bottom ~1200), and when Atrás's scroll restoration stopped at 3837 the
  // reader was sent to the new bottom (8027). Far BELOW the old bottom is not
  // «at the bottom»: the page changed under him. Only on the old bottom (±2).
  it("far below the old bottom (the page changed under him, Atrás restoring a long page): left alone", () => {
    expect(stickToBottom(3837, 1200, 8027)).toBeNull();
    expect(stickToBottom(7766, 7763, 8055)).toBeNull();
    expect(stickToBottom(7765, 7763, 8055)).toBe(8055);
  });

  it("a page at the top, a page that fits, or nothing to gain: left alone", () => {
    expect(stickToBottom(0, 0, 300)).toBeNull();
    expect(stickToBottom(0, 7763, 8055)).toBeNull();
    expect(stickToBottom(8055, 7763, 8055)).toBeNull();
  });

  it("the island watches the band's size, waits for a scroll to stop, and scrolls instantly (html has scroll-behavior:smooth)", () => {
    const src = leer("../components/footer-show-lazy.tsx");
    expect(src).toMatch(/new ResizeObserver\(/);
    expect(src).toMatch(/stickToBottom\(/);
    expect(src).toMatch(/scrollTo\(\{\s*top:\s*\w+,\s*behavior:\s*"instant"\s*\}\)/);
    // Only a band that was folded: a short page never folds and never scrolls.
    expect(src).toMatch(/if \(!everFolded \|\| !el\) return;/);
  });
});
