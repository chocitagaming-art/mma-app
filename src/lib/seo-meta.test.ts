import { describe, expect, it } from "vitest";

import { fightTitle } from "@/lib/fight-meta";
import { eventMeta, fighterMeta, seoTitle, TITLE_MAX } from "@/lib/seo-meta";
import type { EventDetail } from "@/lib/types";

// [crece-1] Until 31-dic-2026 every event, fighter and fight was titled with
// its bare name, and three «Rivales por anunciar» cards shared one title.

type EventInput = Parameters<typeof eventMeta>[0];

const PENDING = [{ fightId: 1, boutOrder: 1, method: null, winnerId: null }] as EventDetail["bouts"];
const DECIDED = [{ fightId: 1, boutOrder: 1, method: "KO/TKO", winnerId: 10 }] as EventDetail["bouts"];
const NO_TIMES = { startTime: null, prelimsTime: null, earlyPrelimsTime: null };
const BEFORE = new Date("2026-12-01T12:00:00Z");

function event(over: Partial<EventInput> = {}): EventInput {
  return {
    name: "UFC 335: Oliveira vs. Lopes",
    status: "upcoming",
    eventDate: "2026-12-12",
    startTime: "2026-12-13 03:00:00+00",
    prelimsTime: "2026-12-13 01:00:00+00",
    earlyPrelimsTime: "2026-12-12 23:00:00+00",
    bouts: PENDING,
    ...over,
  };
}

describe("seoTitle", () => {
  it("the brand only when it fits; the shorter ending when the long one does not", () => {
    expect(seoTitle("Ana", [": récord"]).absolute).toBe("Ana: récord | MMA STATUS");
    expect(seoTitle("A".repeat(50), [": récord"]).absolute).toBe(`${"A".repeat(50)}: récord`);
    expect(seoTitle("A".repeat(50), [": récord y peleas", ": récord"]).absolute).toBe(`${"A".repeat(50)}: récord`);
    expect(seoTitle("A".repeat(70), [": récord"]).absolute).toBe("A".repeat(70));
  });
});

describe("eventMeta", () => {
  it("upcoming: the card, its night and the hour in Spain", () => {
    const meta = eventMeta(event(), BEFORE);
    expect(meta.title.absolute).toBe("UFC 335: Oliveira vs. Lopes · cartelera y horario | MMA STATUS");
    expect(meta.description).toBe(
      "Cartelera de UFC 335: Oliveira vs. Lopes, la noche del sáb 12 al dom 13 dic, a las 00:00 (hora de España). Todos los combates y dónde verlo.",
    );
  });

  it("a Fight Night drops the brand, not «cartelera y horario»", () => {
    const meta = eventMeta(event({ name: "UFC Fight Night: Prochazka vs. Stirling" }), BEFORE);
    expect(meta.title.absolute).toBe("UFC Fight Night: Prochazka vs. Stirling · cartelera y horario");
    expect(meta.title.absolute.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(meta.description.length).toBeLessThanOrEqual(160);
  });

  it("without any hour it gives none", () => {
    expect(eventMeta(event(NO_TIMES), BEFORE).description).not.toMatch(/hora de España|a las/);
  });

  it("after 00:00 UTC with the fights still on it is not «resultados»; with the main event decided, it is", () => {
    const night = new Date("2026-12-13T02:00:00Z");
    expect(eventMeta(event(), night).title.absolute).toContain("cartelera y horario");
    expect(eventMeta(event({ bouts: DECIDED }), night).title.absolute).toContain("resultados");
  });

  it("past: the results, with the date", () => {
    const meta = eventMeta(event({ status: "completed", bouts: DECIDED }), new Date("2026-12-31T12:00:00Z"));
    expect(meta.title.absolute).toBe("UFC 335: Oliveira vs. Lopes · resultados | MMA STATUS");
    expect(meta.description).toBe(
      "Resultados de UFC 335: Oliveira vs. Lopes (sáb 12 dic 2026): ganador, método y asalto de cada combate de la cartelera.",
    );
  });

  it("two cards with no rivals yet do not share a title, and promise no card", () => {
    const tbd = (eventDate: string) =>
      eventMeta(event({ ...NO_TIMES, name: "UFC Fight Night: TBD vs. TBD", eventDate, bouts: [] }), BEFORE);
    const [a, b] = [tbd("2027-02-20"), tbd("2027-03-06")];
    expect(a.title.absolute).toBe("UFC Fight Night: Rivales por anunciar · Sáb 20 feb");
    expect(b.title.absolute).not.toBe(a.title.absolute);
    expect(a.description).not.toMatch(/TBD|dónde verlo/);
    expect(a.description).toMatch(/ y los horarios en cuanto se anuncien\.$/);
  });

  describe("no rivals yet, and the card starts after midnight in Spain", () => {
    // 01:00 UTC is 02:00 in Spain, already on the Sunday: the night takes two days to name
    const tbd = (eventDate: string, nextDay: string, bouts: EventDetail["bouts"] = []) =>
      eventMeta(
        event({
          ...NO_TIMES,
          name: "UFC Fight Night: TBD vs. TBD",
          eventDate,
          startTime: `${nextDay} 01:00:00+00`,
          bouts,
        }),
        BEFORE,
      );

    it("each one has its own title, with the short day when the whole night does not fit", () => {
      expect(tbd("2027-03-06", "2027-03-07").title.absolute).toBe(
        "UFC Fight Night: Rivales por anunciar · Sáb 6 mar | MMA STATUS",
      );
      expect(tbd("2027-02-20", "2027-02-21").title.absolute).toBe(
        "UFC Fight Night: Rivales por anunciar · Sáb 20 feb",
      );
    });

    it("the description fits, and does not leave for later the hour it has just given", () => {
      const { description } = tbd("2027-03-06", "2027-03-07");
      expect(description).toBe(
        "UFC Fight Night: Rivales por anunciar, la noche del sáb 6 al dom 7 mar, a las 02:00 (hora de España). Aquí saldrá la cartelera en cuanto se anuncie.",
      );
      // the longest one: the night crosses the month
      const longest = tbd("2027-02-27", "2027-02-28").description.length;
      expect(Math.max(description.length, longest, tbd("2027-07-31", "2027-08-01").description.length)).toBeLessThanOrEqual(160);
    });

    it("with bouts already on the card, it does not say the card is still to come", () => {
      const meta = tbd("2027-03-06", "2027-03-07", PENDING);
      expect(meta.title.absolute).toContain("Sáb 6 mar");
      expect(meta.description).toBe(
        "Cartelera de UFC Fight Night, la noche del sáb 6 al dom 7 mar, a las 02:00 (hora de España). Los combates anunciados hasta ahora y dónde verlo.",
      );
    });
  });
});

describe("fighterMeta", () => {
  const detail = {
    fighter: { wins: 36, losses: 11, draws: 0 },
    latestWeightClass: "Lightweight" as string | null,
    homonymWeightClass: null as string | null,
  };

  it("his record and his division, not one sentence for every profile", () => {
    const meta = fighterMeta(detail, "Charles Oliveira");
    expect(meta.title.absolute).toBe("Charles Oliveira: récord, peleas y estadísticas | MMA STATUS");
    expect(meta.description).toBe(
      "Charles Oliveira, peso ligero: récord 36-11-0. Sus peleas con resultado, método y asalto, y sus estadísticas de golpeo y lucha en la UFC.",
    );
  });

  it("a homonym keeps his division in the name, said once", () => {
    const meta = fighterMeta(
      { ...detail, homonymWeightClass: "Middleweight", latestWeightClass: "Middleweight" },
      "Bruno Silva · Peso Medio",
    );
    expect(meta.title.absolute).toMatch(/^Bruno Silva · Peso Medio: récord/);
    expect(meta.description.match(/peso medio/gi)).toHaveLength(1);
  });

  it("women's divisions in words; no «0-0-0» and no catchweight division", () => {
    expect(fighterMeta({ ...detail, latestWeightClass: "Women's Strawweight" }, "Zhang Weili").description).toContain(
      "Zhang Weili, peso paja femenino: récord",
    );
    const bare = fighterMeta(
      { ...detail, fighter: { wins: 0, losses: 0, draws: 0 }, latestWeightClass: "Catchweight" },
      "Ana Ruiz",
    );
    expect(bare.description).toMatch(/^Ana Ruiz\. Sus peleas/);
  });
});

describe("the pages use them (the event page: event-page.test.ts)", () => {
  it.each([
    ["src/app/fighters/[id]/page.tsx", "...fighterMeta(detail, displayName)"],
    ["src/app/fights/[id]/page.tsx", "title: fightTitle(fight, {"],
  ])("%s", async (file, call) => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(file, "utf8")).toContain(call);
  });
});

describe("fightTitle", () => {
  const fight = {
    red: { name: "Charles Oliveira" },
    blue: { name: "Diego Lopes" },
    eventName: "UFC 335: Oliveira vs. Lopes",
    eventDate: null as string | null,
    status: null as string | null,
    winnerId: null as number | null,
    method: null as string | null,
  };

  it("finished: the result and which card, so a rematch has its own title", () => {
    expect(fightTitle({ ...fight, winnerId: 1 }, { card: "UFC 335", withModel: false }).absolute).toBe(
      "Charles Oliveira vs Diego Lopes: resultado en UFC 335",
    );
    // a draw has a method and no winner: it is a result too
    expect(fightTitle({ ...fight, method: "Decision - Split" }, { card: null, withModel: false }).absolute).toBe(
      "Charles Oliveira vs Diego Lopes: resultado | MMA STATUS",
    );
  });

  it("finished, and the card's name does not fit: the date tells a rematch apart, or at least the year", () => {
    const title = (red: string, blue: string, eventDate: string) =>
      fightTitle(
        { ...fight, red: { name: red }, blue: { name: blue }, winnerId: 1, eventDate },
        { card: "UFC Las Vegas · 14 jun", withModel: false },
      ).absolute;
    // 34 characters the pair
    expect(title("Deiveson Figueiredo", "Brandon Moreno", "2020-12-12")).toBe(
      "Deiveson Figueiredo vs Brandon Moreno: resultado (12 dic 2020)",
    );
    // 43 characters: only the year fits
    expect(title("Antonio Rodrigo Nogueira", "Mauricio Rua Jr", "2009-02-07")).toBe(
      "Antonio Rodrigo Nogueira vs Mauricio Rua Jr: resultado (2009)",
    );
    // no room even for the year
    expect(title("Antonio Rodrigo Nogueira", "Fabricio Werdum Silva", "2009-02-07")).toBe(
      "Antonio Rodrigo Nogueira vs Fabricio Werdum Silva: resultado",
    );
  });

  it("upcoming: «predicción y cuotas» only where the page has them", () => {
    expect(fightTitle(fight, { card: "UFC 335", withModel: true }).absolute).toBe(
      "Charles Oliveira vs Diego Lopes: predicción y cuotas",
    );
    expect(fightTitle(fight, { card: "UFC 335", withModel: false }).absolute).toBe(
      "Charles Oliveira vs Diego Lopes: previa del combate",
    );
  });

  it("cancelled says so", () => {
    expect(fightTitle({ ...fight, status: "cancelled" }, { card: "UFC 335", withModel: false }).absolute).toBe(
      "Charles Oliveira vs Diego Lopes: combate cancelado",
    );
  });
});
