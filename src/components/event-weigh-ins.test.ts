import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventWeighInsSection, divisionLimitLbs } from "@/components/event-weigh-ins";
import type { EventBout, EventBoutFighter, EventWeighIn } from "@/lib/types";

// THE WEIGH-INS WITH THE NEW DESIGN (13.12, B4 of plan-t6b), painted on the
// server (no DOM: vitest runs in "node"; the click that mounts the iframe and
// the geometry are e2e/evento-columna.spec.ts).
//
// One row per bout: red corner on the left, blue on the right, division and
// limit in the middle, «No dio el peso» as a plate. EventWeighIn carries no
// corner, so the component crosses it with the card (fightId + red.id/blue.id).

function fighter(id: number | null, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
  } as EventBoutFighter;
}

function bout(fightId: number, weightClass: string | null, red: EventBoutFighter, blue: EventBoutFighter, isTitleFight = false): EventBout {
  return {
    fightId,
    weightClass,
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: null,
    cardSegment: null,
    status: null,
    isTitleFight,
    oddsRed: null,
    oddsBlue: null,
    red,
    blue,
  };
}

function weighIn(fightId: number, fighterId: number, fighterName: string, weightLbs: number | null, missedWeight = false): EventWeighIn {
  return { fightId, fighterId, fighterName, headshotUrl: null, weightLbs, missedWeight };
}

// UFC Doha-like card: the weigh-ins come in the order the source lists them,
// which is NOT red-first (the blue corner of the main event is listed first).
const BOUTS: EventBout[] = [
  bout(10, "Light Heavyweight", fighter(1, "Jiri Prochazka"), fighter(2, "Carlos Ulberg")),
  bout(11, "Lightweight", fighter(3, "Nurullo Abdullayev"), fighter(4, "Lando Lorenz")),
];
const WEIGH_INS: EventWeighIn[] = [
  weighIn(10, 2, "Carlos Ulberg", 205),
  weighIn(10, 1, "Jiri Prochazka", 204.5),
  weighIn(11, 4, "Lando Lorenz", 155.5),
  weighIn(11, 3, "Nurullo Abdullayev", 158, true),
];

function paint(props: Parameters<typeof EventWeighInsSection>[0]): string {
  return renderToStaticMarkup(createElement(EventWeighInsSection, props));
}

/** The <tr> of the table body, in order. */
function bodyRows(html: string): string[] {
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";
  return body.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? [];
}

/** The <td> of a row, in order. */
function cells(row: string): string[] {
  return row.match(/<td[\s>][\s\S]*?<\/td>/g) ?? [];
}

describe("EventWeighInsSection (13.12): one row per bout", () => {
  it("cruce: the red corner goes left and the blue right, whatever the order of the weigh-ins", () => {
    const rows = bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }));
    expect(rows).toHaveLength(2);
    const [left, middle, right] = cells(rows[0]);
    expect(left).toContain("Jiri Prochazka");
    expect(left).toContain("204,5 lb");
    expect(left).toContain('href="/fighters/1"');
    expect(right).toContain("Carlos Ulberg");
    expect(right).toContain("205 lb");
    expect(right).not.toContain("205.0");
    // division and limit in the middle, without the «Peso» prefix
    expect(middle).toContain("Semipesado");
    expect(middle).toContain("<b>205 lb</b>");
    // the second bout, in card order
    expect(cells(rows[1])[0]).toContain("Nurullo Abdullayev");
    expect(cells(rows[1])[2]).toContain("Lando Lorenz");
  });

  it("the kilos go next to the pounds, with the Spanish decimal comma of the mock-up («205 lb», «93,0 kg»)", () => {
    const [left, , right] = cells(bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }))[0]);
    expect(left).toContain("204,5 lb<small>92,8 kg</small>");
    expect(right).toContain("205 lb<small>93,0 kg</small>");
  });

  it("a weigh-in without a weight shows a dash, never «null lb»", () => {
    const [left] = cells(bodyRows(paint({ weighIns: [weighIn(10, 1, "Jiri Prochazka", null)], bouts: BOUTS }))[0]);
    expect(left).toContain("—<small>—</small>");
    expect(left).not.toContain("null");
  });

  it("no dio el peso: a plate on that side and the row marked, only there", () => {
    const rows = bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }));
    expect(rows[0]).not.toContain("No dio el peso");
    expect(rows[0]).not.toMatch(/<tr[^>]*class="[^"]*\bmiss\b/);
    expect(rows[1]).toMatch(/<tr[^>]*class="[^"]*\bmiss\b/);
    const [left, , right] = cells(rows[1]);
    expect(left).toMatch(/<span class="plate"[^>]*>No dio el peso<\/span>/);
    expect(right).not.toContain("No dio el peso");
  });

  it("sin pareja: a bout with a single weigh-in is a row with a single side", () => {
    const rows = bodyRows(paint({ weighIns: [weighIn(10, 2, "Carlos Ulberg", 205)], bouts: BOUTS }));
    expect(rows).toHaveLength(1);
    const [left, , right] = cells(rows[0]);
    expect(left).not.toContain("lb");
    expect(left).not.toContain("Prochazka");
    expect(right).toContain("Carlos Ulberg");
    expect(right).toContain("205 lb");
  });

  it("a weigh-in of a bout that is not on the card (cancelled after the scales) still gets a row", () => {
    const rows = bodyRows(
      paint({ weighIns: [...WEIGH_INS, weighIn(99, 7, "Fighter Seven", 170.5)], bouts: BOUTS }),
    );
    expect(rows).toHaveLength(3);
    expect(rows[2]).toContain("Fighter Seven");
    expect(rows[2]).toContain("170,5 lb");
  });

  it("huérfano: off the card the corner is unknown, so the row claims no red or blue corner", () => {
    const rows = bodyRows(
      paint({
        weighIns: [...WEIGH_INS, weighIn(99, 7, "Fighter Seven", 170.5), weighIn(99, 8, "Fighter Eight", 171)],
        bouts: BOUTS,
      }),
    );
    const orphan = rows[2];
    const [left, , right] = cells(orphan);
    for (const side of [left, right]) {
      expect(side).toMatch(/<td class="wi__c wi__c--x"/);
      expect(side).toContain('<span class="sr-only">Esquina sin confirmar</span>');
    }
    expect(orphan).not.toMatch(/wi__c--[rb]\b/);
    // the card's rows keep their corners
    expect(cells(rows[0])[0]).toMatch(/<td class="wi__c wi__c--r"/);
    expect(cells(rows[0])[2]).toMatch(/<td class="wi__c wi__c--b"/);
    expect(rows[0]).not.toContain("Esquina sin confirmar");
  });

  it("a fight with no weigh-in at all is not a row", () => {
    const rows = bodyRows(paint({ weighIns: WEIGH_INS.slice(0, 2), bouts: BOUTS }));
    expect(rows).toHaveLength(1);
  });

  it("sin pesos: no weigh-ins and no video paint nothing", () => {
    expect(paint({ weighIns: [], bouts: BOUTS })).toBe("");
  });
});

describe("EventWeighInsSection (13.12): the frame", () => {
  it("keeps the <section>, the h2 «Pesaje oficial» and a <table class=\"wi\">, rooted at .wib", () => {
    const html = paint({ weighIns: WEIGH_INS, bouts: BOUTS });
    expect(html).toMatch(/^<section class="wib [^"]*">/);
    // the column of 768 px of the event page (evento-columna.spec measures it)
    expect(html).toMatch(/^<section class="[^"]*\bmx-auto\b[^"]*\bw-full\b[^"]*\bmax-w-3xl\b/);
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(html)?.[1] ?? "";
    expect(h2.replace(/<[^>]+>/g, "").trim()).toBe("Pesaje oficial");
    expect(html).toMatch(/<table class="wi"/);
    expect(html).toContain('aria-label="Pesos por combate: esquina roja a la izquierda, azul a la derecha"');
  });

  it("the old look is gone: no rounded box, no grey header row, no names in a Tailwind caps span", () => {
    const html = paint({ weighIns: WEIGH_INS, bouts: BOUTS, videoId: "AD5HnrXf5MY", videoTitle: "Weigh-ins" });
    expect(html).not.toContain("rounded-lg");
    expect(html).not.toContain("bg-muted/40");
    expect(html).not.toContain("bg-card");
  });

  it("the header row names the three columns for a screen reader", () => {
    const html = paint({ weighIns: WEIGH_INS, bouts: BOUTS });
    const head = /<thead>([\s\S]*?)<\/thead>/.exec(html)?.[1] ?? "";
    const text = head.replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean);
    expect(text).toEqual(["Esquina roja", "División y límite", "Esquina azul"]);
    expect(head.match(/scope="col"/g)).toHaveLength(3);
  });

  it("the weigh-in video: the live player's frame and band (t1/careo-marco), with its real title", () => {
    const html = paint({ weighIns: [], bouts: BOUTS, videoId: "AD5HnrXf5MY", videoTitle: "Moicano vs Nolan Weigh-Ins" });
    // A big player: the square white ▶, not the small players' «▶ Ver» tab.
    expect(html).not.toContain('class="vm group"');
    expect(html).toContain("data-poster-play");
    expect(html).toContain('<h3 class="bcast__t">Moicano vs Nolan Weigh-Ins</h3>');
    expect(html).toContain('aria-label="Pesaje oficial: Moicano vs Nolan Weigh-Ins"');
    expect(html).toContain("Moicano vs Nolan Weigh-Ins");
    expect(html).toContain("Vídeo alojado en YouTube");
    // no table without weigh-ins, and no claim that the feed is the UFC's
    expect(html).not.toContain("<table");
    expect(html).not.toMatch(/canal oficial/i);
  });

  it("without the video title, the fallback name goes only to the accessible name", () => {
    const html = paint({ weighIns: [], bouts: BOUTS, videoId: "AD5HnrXf5MY", eventName: "UFC Doha" });
    expect(html).toContain('aria-label="Pesaje oficial: Pesaje · UFC Doha"');
    expect(html.replace(/aria-label="[^"]*"/g, "")).not.toContain("Pesaje · UFC Doha");
  });

  it("the note explains pounds, kilos and the extra pound", () => {
    expect(paint({ weighIns: WEIGH_INS, bouts: BOUTS })).toContain(
      "Peso en libras (lb) y kilos. En un combate sin título se permite 1 lb por encima del límite de la división.",
    );
  });
});

describe("EventWeighInsSection (13.12): the headline comes from the data", () => {
  const titular = (html: string) => /<p class="titular titular--b">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? null;

  it("one miss on a complete weigh-in: «Apellido, el único que no dio el peso: N lb para un límite de L» (L = limit + 1 without a title)", () => {
    expect(titular(paint({ weighIns: WEIGH_INS, bouts: BOUTS }))).toBe(
      "Abdullayev, el único que no dio el peso: <b>158</b> lb para un límite de 156",
    );
  });

  it("a title fight has no extra pound", () => {
    const bouts = [bout(11, "Lightweight", fighter(3, "Nurullo Abdullayev"), fighter(4, "Lando Lorenz"), true)];
    expect(titular(paint({ weighIns: WEIGH_INS.slice(2), bouts }))).toBe(
      "Abdullayev, el único que no dio el peso: <b>158</b> lb para un límite de 155",
    );
  });

  it("the headline writes the weight as the row does: decimal comma, no «.0»", () => {
    const weighIns = [...WEIGH_INS.slice(0, 3), weighIn(11, 3, "Nurullo Abdullayev", 156.5, true)];
    const html = paint({ weighIns, bouts: BOUTS });
    expect(titular(html)).toBe("Abdullayev, el único que no dio el peso: <b>156,5</b> lb para un límite de 156");
    expect(cells(bodyRows(html)[1])[0]).toContain("156,5 lb");
  });

  it("one miss on an incomplete weigh-in does not say «el único»", () => {
    const weighIns = [WEIGH_INS[0], WEIGH_INS[3]]; // half of each bout
    const text = titular(paint({ weighIns, bouts: BOUTS }));
    expect(text).toBe("Abdullayev no dio el peso: <b>158</b> lb para un límite de 156");
  });

  it("a bout of the card with no weigh-in at all: neither «Todos dieron el peso» nor «el único»", () => {
    // Bout 11 is missing whole (weigh_ins.py skips a bout match_bout cannot pair,
    // or a late replacement's fighterId does not match): nothing can be claimed.
    const html = paint({ weighIns: WEIGH_INS.slice(0, 2), bouts: BOUTS });
    expect(titular(html)).toBeNull();
    expect(html).not.toContain("Todos dieron el peso");
  });

  it("one miss and another bout of the card without data: «Apellido no dio el peso: …», not «el único»", () => {
    const weighIns = [weighIn(10, 2, "Carlos Ulberg", 205), weighIn(10, 1, "Jiri Prochazka", 207, true)];
    expect(titular(paint({ weighIns, bouts: BOUTS }))).toBe(
      "Prochazka no dio el peso: <b>207</b> lb para un límite de 206",
    );
  });

  it("two misses: the count", () => {
    const weighIns = [weighIn(10, 1, "Jiri Prochazka", 207, true), ...WEIGH_INS.slice(1)];
    expect(titular(paint({ weighIns, bouts: BOUTS }))).toBe("<b>2</b> no dieron el peso");
  });

  it("nobody missed and every weight is in: «Todos dieron el peso»", () => {
    const weighIns = WEIGH_INS.map((w) => ({ ...w, missedWeight: false, weightLbs: w.fighterId === 3 ? 156 : w.weightLbs }));
    expect(titular(paint({ weighIns, bouts: BOUTS }))).toBe("Todos dieron el peso");
  });

  it("nobody flagged but a weight is missing: no headline (nothing is claimed)", () => {
    const weighIns = WEIGH_INS.map((w) => ({ ...w, missedWeight: false, weightLbs: w.fighterId === 3 ? null : w.weightLbs }));
    expect(titular(paint({ weighIns, bouts: BOUTS }))).toBeNull();
  });
});

// [d-6] 5.2 (the owner, 8-dic): a WHITE tick «dio el peso» per fighter and the
// limit in kilos too («155 lb · 70,3 kg»). The table is the same in the room of
// /en-vivo (live-idle.tsx), so the change is there as well.
describe("EventWeighInsSection [d-6]: the tick and the limit in kilos (5.2)", () => {
  const TICK = /<span class="wi__ok" title="Dio el peso">[\s\S]*?<span class="sr-only">dio el peso<\/span><\/span>/;

  it("the limit in the middle goes in kilos too, one decimal and a comma", () => {
    const [first, second] = bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }));
    expect(cells(first)[1]).toContain("<b>205 lb</b><i>93,0 kg</i>");
    expect(cells(second)[1]).toContain("<b>155 lb</b><i>70,3 kg</i>");
  });

  it("no limit (catchweight): neither pounds nor kilos", () => {
    const bouts = [bout(10, "Catchweight", fighter(1, "Jiri Prochazka"), fighter(2, "Carlos Ulberg"))];
    const middle = cells(bodyRows(paint({ weighIns: WEIGH_INS.slice(0, 2), bouts }))[0])[1];
    expect(middle).not.toContain("<b>");
    expect(middle).not.toContain("kg");
  });

  it("whoever made the weight gets the tick, after the weight, with its text for a screen reader", () => {
    const [left, , right] = cells(bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }))[0]);
    expect(left).toMatch(TICK);
    expect(right).toMatch(TICK);
    expect(left).toMatch(/204,5 lb<small>92,8 kg<\/small><span class="wi__ok"/);
    // the drawing is decorative: the words are the sr-only text
    expect(left).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("whoever missed it gets the plate, never the tick", () => {
    const [left, , right] = cells(bodyRows(paint({ weighIns: WEIGH_INS, bouts: BOUTS }))[1]);
    expect(left).not.toContain("wi__ok");
    expect(left).toContain("No dio el peso");
    expect(right).toMatch(TICK);
  });

  it("no weight recorded: no tick (nothing is claimed)", () => {
    const [left] = cells(bodyRows(paint({ weighIns: [weighIn(10, 1, "Jiri Prochazka", null)], bouts: BOUTS }))[0]);
    expect(left).not.toContain("wi__ok");
  });

  it("the tick is in ink, not a new green (5.2, not 5.1)", () => {
    const css = readFileSync(fileURLToPath(new URL("./pesaje.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const at = css.indexOf(".wib .wi .wi__ok {");
    expect(at, "no rule for the tick").toBeGreaterThan(-1);
    const body = css.slice(at, css.indexOf("}", at));
    expect(body).toMatch(/color:\s*var\(--ink\)/);
    expect(css).not.toMatch(/#3fcf7a|--made\b/);
  });
});

describe("divisionLimitLbs", () => {
  it("the UFC limits, women's included, the longest name first", () => {
    expect(divisionLimitLbs("Light Heavyweight")).toBe(205);
    expect(divisionLimitLbs("Heavyweight")).toBe(265);
    expect(divisionLimitLbs("Lightweight")).toBe(155);
    expect(divisionLimitLbs("Women's Strawweight")).toBe(115);
    expect(divisionLimitLbs("Flyweight Title Bout")).toBe(125);
  });

  it("no limit for a catchweight, an open weight or no division", () => {
    expect(divisionLimitLbs("Catchweight")).toBeNull();
    expect(divisionLimitLbs("Open Weight")).toBeNull();
    expect(divisionLimitLbs(null)).toBeNull();
  });
});

// s22 (3-dic, the capture at 390 of /en-vivo): «TAHIR ABDULLAYEV» broke into
// bits of 2-3 letters on the blue side. The phone block meant both sides as a
// column (name, then weight and plate under it), but the blue side's
// row-reverse is more specific than the phone's .wi__f, so it kept name and
// weight side by side and the plate took the name's room.
describe("pesaje.css on the phone (s22): the name never breaks mid-word", () => {
  const css = readFileSync(fileURLToPath(new URL("./pesaje.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const phone = css.slice(css.indexOf("@media (max-width: 640px)"), css.indexOf("@media (prefers-reduced-motion"));
  /** The declarations of the rule whose selector is exactly `sel` inside `block`. */
  const decls = (block: string, sel: string) => {
    const out = new Map<string, string>();
    for (const [, s, body] of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (s.replace(/^[\s\S]*@media[^{]*$/, "").trim() !== sel) continue;
      for (const d of body.split(";")) {
        const i = d.indexOf(":");
        if (i > 0) out.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
      }
    }
    return out;
  };

  it("the blue side is a column too, as specific as the row-reverse it overrides", () => {
    expect(decls(css.slice(0, css.indexOf("@media")), ".wib .wi .wi__c:last-child .wi__f").get("flex-direction")).toBe("row-reverse");
    const blue = decls(phone, ".wib .wi .wi__c:last-child .wi__f");
    expect(blue.get("flex-direction")).toBe("column");
    expect(blue.get("align-items")).toBe("flex-end");
    expect(decls(phone, ".wib .wi .wi__f").get("flex-direction")).toBe("column");
  });

  it("the name wraps between words, not anywhere", () => {
    const name = decls(phone, ".wib .wi .wi__n");
    expect(name.get("white-space")).toBe("normal");
    expect(name.get("overflow-wrap")).toBe("break-word");
  });
});
