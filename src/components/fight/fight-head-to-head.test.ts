import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightHeadToHead, HeadToHeadMeetings } from "@/components/fight/fight-head-to-head";
import type { DirectMatchupFight } from "@/lib/types";

// Slot 9 «Sus peleas entre ellos» (mock-up A): a cage band, the winner's face
// beside each row, and a headline that says how it stands (review of 8-dic,
// /fights/4573 Adesanya-Pereira).

const ADE = 1;
const PER = 2;
const red = { id: ADE, name: "Israel Adesanya", headshotUrl: "https://example.com/ade.png" };
const blue = { id: PER, name: "Alex Pereira", headshotUrl: "https://example.com/per.png" };
const m = (fightId: number, winnerId: number | null, date: string, method: string | null = "KO/TKO"): DirectMatchupFight => ({
  fightId,
  eventName: `UFC ${fightId}`,
  eventDate: date,
  winnerId,
  method,
  endRound: 2,
  endTime: "4:21",
  weightClass: "Middleweight",
});
const html = (current: DirectMatchupFight, meetings: DirectMatchupFight[]) =>
  renderToStaticMarkup(createElement(FightHeadToHead, { fightId: current.fightId, red, blue, current, meetings }));
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;| /gu, " ");

describe("FightHeadToHead", () => {
  it("🪤 on a cage band (band jaula), as the mock-up", () => {
    const out = html(m(20, ADE, "2023-04-08"), [m(20, ADE, "2023-04-08"), m(10, PER, "2022-11-12")]);
    expect(out).toMatch(/<section class="band jaula[^"]*" id="previos"/u);
  });

  it("🪤 1-1: the headline says how it stands, «y van 1-1»", () => {
    const out = html(m(20, ADE, "2023-04-08"), [m(20, ADE, "2023-04-08"), m(10, PER, "2022-11-12")]);
    expect(text(out)).toContain("Se han cruzado 2 veces, y van 1-1");
  });

  it("2-1: «y Adesanya lleva 2-1»", () => {
    const out = html(m(30, ADE, "2024-01-01"), [m(30, ADE, "2024-01-01"), m(20, ADE, "2023-04-08"), m(10, PER, "2022-11-12")]);
    expect(text(out)).toContain("Se han cruzado 3 veces, y Adesanya lleva 2-1");
  });

  it("all won by one: «y las ganó todas Pereira» (unchanged)", () => {
    const out = html(m(20, PER, "2023-04-08"), [m(20, PER, "2023-04-08"), m(10, PER, "2022-11-12")]);
    expect(text(out)).toContain("Se han cruzado 2 veces, y las ganó todas Pereira");
  });

  it("no winner in any: «sin ganador»", () => {
    const out = html(m(20, null, "2023-04-08", "CNC"), [m(20, null, "2023-04-08", "CNC"), m(10, null, "2022-11-12", "Decision - Split")]);
    expect(text(out)).toContain("Se han cruzado 2 veces, sin ganador");
  });

  it("🪤 the winner's face beside each row with a winner (hd__face)", () => {
    const out = html(m(20, ADE, "2023-04-08"), [m(20, ADE, "2023-04-08"), m(10, PER, "2022-11-12")]);
    expect(out.match(/class="pf pf--none hd__face"/g) ?? []).toHaveLength(2);
    expect(out).toContain("ade.png");
    expect(out).toContain("per.png");
  });
});

// Final side-by-side check (8-dic-2026): /enfrentamiento?red=6493&blue=5828
// must share the fight page's template, and its «Enfrentamientos previos» was
// the old list (score + plain rows). The rows and the headline now come from
// ONE piece, HeadToHeadMeetings, with no «Este combate» (no current fight).
describe("HeadToHeadMeetings (/enfrentamiento)", () => {
  it("one meeting: «Se han cruzado 1 vez, y ganó Topuria», the winner's face and «Ver la pelea»", () => {
    const top = { id: 5828, name: "Ilia Topuria", headshotUrl: "https://example.com/top.png" };
    const oli = { id: 6493, name: "Charles Oliveira", headshotUrl: null };
    const out = renderToStaticMarkup(
      createElement(HeadToHeadMeetings, { red: oli, blue: top, rows: [m(3422, 5828, "2025-06-28")], currentId: null }),
    );
    expect(text(out)).toContain("Se han cruzado 1 vez, y ganó Topuria");
    expect(out.match(/class="pf pf--none hd__face"/g) ?? []).toHaveLength(1);
    expect(out).toMatch(/<a class="btn btn--go hd__go" href="\/fights\/3422">Ver la pelea/);
    expect(out).not.toContain("Este combate");
  });
});
