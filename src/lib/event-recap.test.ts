import { describe, expect, it } from "vitest";

import { buildEventRecap, type RecapFacts, type RecapStory } from "@/lib/event-recap";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// «La velada, contada» (crece-3). The base case is event 1097 (UFC 335, 12-dic-2026)
// with its real results, figures and cards; each test changes one thing.

const person = (id: number, name: string): EventBoutFighter => ({
  id, name, nickname: null, headshotUrl: null, nationality: null, wins: 1, losses: 0, draws: 0,
  rank: null, heightCm: null, reachCm: null, stance: null, birthDate: null,
});

type Nums = { ssl?: number; td?: number; tda?: number; ctl?: number; kd?: number };
type Fight = {
  order: number | null;
  red: string;
  blue: string;
  win: "red" | "blue" | null;
  method: string | null;
  round?: number | null;
  time?: string | null;
  r?: Nums;
  b?: Nums;
  cards?: [number, number][];
  odds?: [number, number];
  status?: string;
};

function night(fights: Fight[]): { bouts: EventBout[]; facts: RecapFacts } {
  const facts: RecapFacts = { stats: [], cards: [] };
  const bouts = fights.map((f, i): EventBout => {
    const [id, red, blue] = [i + 1, person(i * 2 + 1, f.red), person(i * 2 + 2, f.blue)];
    for (const [who, n] of [[red, f.r ?? {}], [blue, f.b ?? {}]] as const) {
      facts.stats.push({
        fight_id: id, fighter_id: who.id as number, sig_strikes_landed: n.ssl ?? 20, takedowns_landed: n.td ?? 0,
        takedowns_attempted: n.tda ?? 0, control_time_seconds: n.ctl ?? 0, knockdowns: n.kd ?? 0,
      });
    }
    for (const [red_score, blue_score] of f.cards ?? []) facts.cards.push({ fight_id: id, red_score, blue_score });
    return {
      fightId: id, weightClass: "Lightweight", method: f.method, endRound: f.round ?? 3, endTime: f.time ?? "5:00",
      scheduledRounds: 3, winnerId: f.win ? (f.win === "red" ? red.id : blue.id) : null, boutOrder: f.order,
      cardSegment: null, status: f.status ?? null, isTitleFight: false,
      oddsRed: f.odds?.[0] ?? null, oddsBlue: f.odds?.[1] ?? null, red, blue,
    };
  });
  return { bouts, facts };
}

const UFC335: Fight[] = [
  { order: 1, red: "Charles Oliveira", blue: "Diego Lopes", win: "blue", method: "KO/TKO - Punch", round: 1, time: "0:58" },
  { order: 2, red: "Alex Pereira", blue: "Sergei Pavlovich", win: "red", method: "KO/TKO - Punches", round: 2, time: "2:28" },
  { order: 3, red: "Chase Hooper", blue: "Chris Padilla", win: null, method: "CNC", round: 2, time: "1:28" },
  { order: 4, red: "Malcolm Wellmaker", blue: "John Yannis", win: "blue", method: "S-DEC", cards: [[28, 29], [28, 29], [29, 28]] },
  { order: 5, red: "Angela Hill", blue: "Shanelle Dyer", win: "red", method: "U-DEC", r: { ssl: 97 }, b: { ssl: 121 } },
  { order: 6, red: "Roque Conceição", blue: "Nilson Rojas", win: "red", method: "U-DEC", r: { ctl: 454 } },
];
const LATER = new Date("2026-12-20T12:00:00Z");
const tell = (fights: Fight[], now = LATER, change: (x: ReturnType<typeof night>) => void = () => {}) => {
  const x = night(fights);
  change(x);
  return buildEventRecap({ ...x, eventDate: "2026-12-12", now });
};
const title = (s: RecapStory) => s.title.pre + s.title.mark + s.title.post;
const text = (s: RecapStory) => s.text.pre + s.text.who + s.text.post;
const said = (stories: RecapStory[] | null) => (stories ?? []).map((s) => `${title(s)} | ${text(s)}`);
const edit = (order: number, patch: Partial<Fight>) => UFC335.map((f) => (f.order === order ? { ...f, ...patch } : f));
/** Spares on fights of their own, so a missing story never drops the recap. */
const SPARES: Fight[] = [
  { order: 7, red: "Ana Uno", blue: "Bea Dos", win: "red", method: "U-DEC", b: { kd: 1 } },
  { order: 8, red: "Carla Tres", blue: "Dora Cuatro", win: "red", method: "KO/TKO - Punches", round: 1, time: "1:00", r: { kd: 2 } },
  { order: 9, red: "Eva Cinco", blue: "Fina Seis", win: "blue", method: "U-DEC", b: { td: 6, tda: 11 } },
  { order: 10, red: "Gema Siete", blue: "Hada Ocho", win: "red", method: "U-DEC", r: { ssl: 112 }, b: { ssl: 80 } },
];

describe("buildEventRecap", () => {
  it("UFC 335: the four stories of the mock-up, word for word", () => {
    const stories = tell(UFC335, LATER, ({ bouts }) => (bouts[1].red.isPotn = true));
    expect(said(stories)).toEqual([
      "Un combate dividió a los jueces | John Yannis ganó a Wellmaker con dos tarjetas de 29-28. La tercera, 29-28, fue para Wellmaker.",
      "Hill ganó con 24 golpes menos | Angela Hill conectó 97 golpes significativos y Shanelle Dyer, 121.",
      "Conceição sujetó 7:34 | Roque Conceição fue quien más tiempo sujetó a su rival.",
      "Pereira acabó en el 2.º | Alex Pereira venció a Pavlovich por KO/TKO (golpes) a los 2:28. Actuación de la noche.",
    ]);
    expect(stories?.map((s) => s.who.corner)).toEqual(["blue", "red", "red", "red"]);
  });

  it("nothing until it is final: a missing result, or a no contest WITH a winner", () => {
    expect(tell(edit(5, { win: null, method: null }))).toBeNull();
    expect(tell(edit(5, { method: "CNC" }))).toBeNull();
    // a winner without its method would read «por —»
    expect(tell(edit(5, { method: null }))).toBeNull();
    // a KO or a submission without its winner is half a result; a draw is not
    expect(tell([...edit(3, { method: "KO/TKO - Punch" }), ...SPARES])).toBeNull();
    expect(tell([...edit(3, { method: "SUB - Rear Naked Choke" }), ...SPARES])).toBeNull();
    expect(tell([...edit(3, { method: "M-DEC" }), ...SPARES])).not.toBeNull();
  });

  it("figures missing: it waits, and after three days it is told without them", () => {
    const drop = ({ facts }: ReturnType<typeof night>) => {
      facts.stats = facts.stats.filter((s) => s.fight_id !== 5);
    };
    const all = [...UFC335, ...SPARES];
    expect(tell(all, new Date("2026-12-13T20:00:00Z"), drop)).toBeNull();
    const late = said(tell(all, LATER, drop)).join("\n");
    expect(late).not.toMatch(/Hill|null|undefined|NaN/);
    // «quien más» needs everybody's figures
    expect(late).toContain("Roque Conceição ganó a Rojas por decisión unánime.");
  });

  it("rows with empty figures are missing figures; an unknown control is not a zero", () => {
    const soon = new Date("2026-12-13T20:00:00Z");
    expect(tell(UFC335, soon)).not.toBeNull();
    expect(tell(UFC335, soon, ({ facts }) => (facts.stats[9].sig_strikes_landed = null))).toBeNull();
    const unknown = tell(UFC335, LATER, ({ facts }) => (facts.stats[0].control_time_seconds = null));
    expect(said(unknown)[2]).toBe("Conceição sujetó 7:34 | Roque Conceição ganó a Rojas por decisión unánime.");
  });

  it("without bout_order, without a database answer or without a date: no recap", () => {
    expect(tell(UFC335.map((f) => ({ ...f, order: null })))).toBeNull();
    const { bouts } = night(UFC335);
    expect(buildEventRecap({ bouts, facts: null, eventDate: "2026-12-12", now: LATER })).toBeNull();
    expect(buildEventRecap({ ...night(UFC335), eventDate: null, now: LATER })).toBeNull();
  });

  it("the judges: no story with cards missing or against the winner", () => {
    for (const cards of [undefined, [[28, 29], [28, 29]], [[29, 28], [29, 28], [28, 29]]] as Fight["cards"][]) {
      expect(said(tell([...edit(4, { cards }), ...SPARES])).join()).not.toContain("jueces");
    }
  });

  it("the judges: different winning cards, and more than one split", () => {
    expect(said(tell(edit(4, { cards: [[28, 29], [27, 30], [29, 28]] })))[0]).toContain("con tarjetas de 29-28 y 30-27.");
    const two = edit(6, { method: "S-DEC", cards: [[29, 28], [29, 28], [28, 29]] });
    expect(said(tell(two))[0]).toBe(
      "Los jueces, divididos 2 veces | En una, John Yannis ganó a Wellmaker con dos tarjetas de 29-28. La tercera, 29-28, fue para Wellmaker.",
    );
  });

  it("«quien más» is not said when a loser or the main event held for longer", () => {
    for (const fights of [edit(6, { b: { ctl: 500 } }), edit(1, { b: { ctl: 500 } })]) {
      expect(said(tell(fights))[2]).toBe("Conceição sujetó 7:34 | Roque Conceição ganó a Rojas por decisión unánime.");
    }
  });

  it("the co-main is not told twice: «La noche» already has the quickest and the upset", () => {
    const upset = [...edit(2, { odds: [4, 1.25] }), ...SPARES];
    expect(tell(upset)?.map((s) => s.key)).toEqual(["split", "outstruck", "control", "comeback"]);
  });

  it("a co-main without its order does not pass the name on to the next fight", () => {
    // Ana Uno is next on the card and no other story has taken that fight yet
    const stories = tell([UFC335[0], { ...UFC335[1], order: null }, ...SPARES]);
    expect(stories?.map((s) => s.key)).toEqual(["comeback", "knockdowns", "takedowns", "volume"]);
  });

  it("the co-main to the judges, and one with no winner", () => {
    expect(said(tell(edit(2, { method: "U-DEC", round: 3, time: "5:00" })))[3]).toBe(
      "Pereira ganó el coestelar | Alex Pereira venció a Pavlovich por decisión unánime.",
    );
    expect(tell(edit(2, { win: null, method: "U-DEC" }))?.map((s) => s.key)).toEqual(["split", "outstruck", "control"]);
  });

  it("the spares, when the first four are not there", () => {
    const quiet: Fight[] = [UFC335[0], ...SPARES.map((f) => ({ ...f, order: (f.order as number) - 4 }))];
    // order 3 is the co-main and it went to the judges: it takes the first box
    expect(said(tell(quiet))).toEqual([
      "Uno ganó el coestelar | Ana Uno venció a Dos por decisión unánime.",
      "Tres tumbó 2 veces a Cuatro | Carla Tres mandó dos veces a la lona a Cuatro y ganó por KO/TKO (golpes).",
      "Seis derribó 6 veces a Cinco | Fina Seis acertó 6 de sus 11 intentos de derribo.",
      "Siete conectó 112 golpes | Gema Siete superó a Ocho en golpes significativos: 112\u00a0a\u00a080.",
    ]);
  });

  it("went down and won", () => {
    const fights = [...edit(4, { cards: undefined }), ...SPARES];
    expect(said(tell(fights))[3]).toBe("Uno cayó y ganó | Dos mandó a la lona una vez a Ana Uno, que acabó ganando por decisión unánime.");
  });

  it("fewer than three stories is not a recap, and a fight never tells two", () => {
    expect(tell(UFC335.slice(0, 4))).toBeNull();
    const both = edit(5, { r: { ssl: 97, ctl: 600 } });
    const stories = tell([...both, ...SPARES]);
    expect(new Set(stories?.map((s) => s.who.name)).size).toBe(4);
  });

  it("a cancelled fight neither blocks nor counts", () => {
    const gone: Fight = { order: 2, red: "X Y", blue: "Z W", win: null, method: null, status: "cancelled" };
    expect(tell([gone, ...UFC335])?.map((s) => s.key)).toEqual(["split", "outstruck", "control", "comain"]);
  });
});
