import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { UpcomingBouts } from "@/components/fighter/upcoming-bouts";
import type { FighterUpcomingBout } from "@/lib/types";

// «Más combates anunciados» of the fighter page: rare (a fighter with two bouts
// booked), so no e2e reaches it with the week's data.

const bout = (extra: Partial<FighterUpcomingBout> = {}): FighterUpcomingBout => ({
  fightId: 1,
  eventId: 1106,
  eventName: "UFC 336",
  eventDate: "2027-01-30",
  opponentId: 42,
  opponentName: "Yair Rodriguez",
  opponentHeadshotUrl: "https://a.espncdn.com/i/headshots/mma/players/full/3155420.png",
  opponentWins: 19,
  opponentLosses: 5,
  opponentDraws: 0,
  corner: "red",
  eventTier: "numbered",
  ...extra,
});
const html = (b: FighterUpcomingBout) => renderToStaticMarkup(createElement(UpcomingBouts, { bouts: [b] }));

describe("UpcomingBouts", () => {
  it("the rival on the plate of HIS corner, the other one, and the label says the same", () => {
    const blue = html(bout({ corner: "red" }));
    expect(blue).toContain('class="pf pf--blue ');
    expect(blue).toMatch(/plate plate--blue[^>]*>Esquina (?:<!-- -->)?azul/);
    const red = html(bout({ corner: "blue" }));
    expect(red).toContain('class="pf pf--red ');
    expect(red).toMatch(/plate plate--tally[^>]*>Esquina (?:<!-- -->)?roja/);
  });

  it("no link without words for a screen reader or the keyboard: the face's is hidden, his name's is not", () => {
    const links = html(bout()).match(/<a\b[^>]*href="\/fighters\/42"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toMatch(/^<a\b[^>]*aria-hidden="true"/);
    expect(links[0]).toMatch(/^<a\b[^>]*tabindex="-1"/);
    expect(links[1]).not.toMatch(/^<a\b[^>]*aria-hidden/);
    expect(links[1]).toContain("Yair Rodriguez");
  });

  it("a rival to be confirmed: the silhouette and no link to a fighter", () => {
    const out = html(bout({ opponentId: null, opponentName: null, opponentHeadshotUrl: null }));
    expect(out).toContain("Oponente por confirmar");
    expect(out).toContain("silhouette-headshot-male.webp");
    expect(out).not.toContain('href="/fighters/');
  });
});
