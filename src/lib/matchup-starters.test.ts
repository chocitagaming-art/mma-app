import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: never[]) => unknown) => fn }));
vi.mock("@/lib/queries/events", () => ({ getNextEventHero: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }) }));

import { MatchupClient } from "@/components/matchup-client";
import { sql } from "@/lib/db";
import { matchupStarters, type MatchupStarters } from "@/lib/matchup-starters";
import { getNextEventHero } from "@/lib/queries/events";
import { getStarterCard, type StarterCard } from "@/lib/queries/starter-bouts";

// enf-3 (14-dic-2026): the empty /enfrentamiento of the mock-up
// (final/enfrentamiento.html ?vacio): one h1, three real bouts of the next
// velada and the red button; without a velada, the same page without them.

const who = (id: number, name: string) => ({ id, name, headshotUrl: null, nationality: null });

// UFC Riyadh: prelims at 16:00 in Spain, so the whole card is on the Saturday.
const RIYADH: StarterCard = {
  times: {
    eventDate: "2026-12-05",
    startTime: "2026-12-05T18:00:00Z",
    prelimsTime: "2026-12-05T15:00:00Z",
    earlyPrelimsTime: null,
  },
  location: "The Venue, Riyadh, Saudi Arabia",
  mainFightId: 10,
  bouts: [
    { fightId: 10, order: 1, weightClass: "Middleweight", red: who(7090, "Israel Adesanya"), blue: who(6914, "Shara Magomedov") },
    { fightId: 11, order: 2, weightClass: "Welterweight", red: who(3, "Ian Machado Garry"), blue: who(4, "Yaroslav Amosov") },
    { fightId: 12, order: 3, weightClass: "Women's Strawweight", red: who(5, "Tatiana Suarez"), blue: who(6, "Amanda Lemos") },
  ],
};

describe("matchupStarters: the three bouts and the red button", () => {
  it("names, date, place and weight, as in the mock-up", () => {
    const view = matchupStarters(RIYADH)!;
    expect(view.bouts.map((b) => [b.title, b.note, b.href])).toEqual([
      ["Adesanya vs Magomedov", "Sáb 5 dic · estelar en Riad", "/enfrentamiento?red=7090&blue=6914"],
      // the site's own rule for surnames (displayLastName), as everywhere else
      ["Garry vs Amosov","Sáb 5 dic · coestelar, peso wélter", "/enfrentamiento?red=3&blue=4"],
      ["Suarez vs Lemos", "Sáb 5 dic · peso paja femenino", "/enfrentamiento?red=5&blue=6"],
    ]);
    expect(view.main?.label).toBe("Probar con el estelar del 5 dic");
    expect(view.main?.starter.fightId).toBe(10);
  });

  it("a card that starts after midnight names its two days, and the button none (it would be the wrong one)", () => {
    const dallas = { ...RIYADH, times: { eventDate: "2027-01-16", startTime: "2027-01-17T01:00:00Z", prelimsTime: null, earlyPrelimsTime: null } };
    const view = matchupStarters(dallas)!;
    expect(view.bouts[0].note).toBe("Noche del sáb 16 al dom 17 ene · estelar en Riad");
    expect(view.main?.label).toBe("Probar con el estelar");
  });

  it("without a known main event nobody is «estelar» nor «coestelar», and there is no red button", () => {
    const view = matchupStarters({ ...RIYADH, mainFightId: null })!;
    expect(JSON.stringify(view)).not.toMatch(/estelar/);
    expect(view.main).toBeNull();
  });

  it("the third bout is not the «coestelar» when the second has a corner missing (Codex, 15-dic)", () => {
    const view = matchupStarters({ ...RIYADH, bouts: [RIYADH.bouts[0], RIYADH.bouts[2]] })!;
    expect(view.bouts[1].note).toBe("Sáb 5 dic · peso paja femenino");
  });

  it("no card, or a card without bouts → nothing to draw", () => {
    expect(matchupStarters(null)).toBeNull();
    expect(matchupStarters({ ...RIYADH, bouts: [] })).toBeNull();
  });
});

describe("getStarterCard: the top of the next velada's card", () => {
  const hero = {
    id: 1105, name: "UFC", location: "Riyadh", ...RIYADH.times, mainEvent: { fightId: 10 },
  } as unknown as Awaited<ReturnType<typeof getNextEventHero>>;
  const row = (fight_id: number, bout_order: number | null) => ({
    fight_id, bout_order, weight_class: null, red_id: 1, red_name: "A", red_headshot: null, red_nationality: null,
    blue_id: 2, blue_name: "B", blue_headshot: null, blue_nationality: null,
  });

  beforeEach(() => vi.mocked(sql).mockReset());

  it("without a next velada it does not even ask for bouts", async () => {
    vi.mocked(getNextEventHero).mockResolvedValue(null);
    expect(await getStarterCard()).toBeNull();
    expect(sql).not.toHaveBeenCalled();
  });

  it("asks for that velada, without cancelled bouts; a bout without both corners in the roster is not offered", async () => {
    vi.mocked(getNextEventHero).mockResolvedValue(hero);
    vi.mocked(sql).mockResolvedValue([row(10, 1), row(11, 2)] as never);
    const card = await getStarterCard();
    const [query, values] = vi.mocked(sql).mock.calls[0];
    expect(values).toEqual([1105]);
    expect(query).toMatch(/IS DISTINCT FROM 'cancelled'/);
    expect(query).not.toMatch(/LEFT JOIN/);
    expect(card?.mainFightId).toBe(10);
  });

  it.each([
    ["the card has no order yet", row(10, null)],
    ["the main event has a corner to be named, so the first bout is another", row(11, 2)],
  ])("no main event when %s", async (_, first) => {
    vi.mocked(getNextEventHero).mockResolvedValue(hero);
    vi.mocked(sql).mockResolvedValue([first] as never);
    expect((await getStarterCard())?.mainFightId).toBeNull();
  });
});

describe("the empty /enfrentamiento", () => {
  const draw = (starters: MatchupStarters | null, fighterCount: number | null) =>
    renderToStaticMarkup(
      createElement(MatchupClient, {
        initialRedFighter: null,
        initialBlueFighter: null,
        comparison: null,
        starters,
        fighterCount,
      }),
    );
  const h1s = (html: string) => [...html.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map((m) => m[1]);

  it("one h1 over the cage, the three bouts and ONE red button", () => {
    const html = draw(matchupStarters(RIYADH), 2905);
    expect(h1s(html)).toEqual(["Pon a dos luchadores frente a frente"]);
    expect(html).toContain("cara__fondo");
    expect(html).toContain("<b>2.905 luchadores</b>");
    expect(html.match(/<li><a [^>]*href="\/enfrentamiento\?red=/g)).toHaveLength(3);
    expect(html.match(/btn--go/g)).toHaveLength(1);
  });

  it("without a velada or a count (or with the database down): the same page, without those pieces", () => {
    const html = draw(null, null);
    expect(h1s(html)).toEqual(["Pon a dos luchadores frente a frente"]);
    expect(html).not.toContain("Combates de verdad");
    expect(html).not.toContain("btn--go");
    expect(html).not.toMatch(/null|NaN|undefined/);
    expect(html.match(/<button[^>]*class="slot/g)).toHaveLength(2);
    expect(html).toContain('href="/fighters"');
  });
});
