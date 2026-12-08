import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveIdle } from "@/components/live/live-idle";
import { groupBoutsBySegment } from "@/lib/event-sections";
import type { SalaExtras } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter, EventDetail, LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// [d-20] «LA SALA» on /en-vivo with no event (phase 1 of maqueta-envivo,
// approved on 8-dic-2026): a short head (the room today, when it lights up in
// Spain's time, the next main event's small faces, «Cartelera»), then what the
// day is for: «Así acabó la última» Sunday-Wednesday; Thursday-Friday the week
// of the night, the schedule, where to watch it and the model's preview. What
// a day lacks is not drawn. Server markup only: renderToStaticMarkup.

const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:;])/g, "$1")
    .trim();
const h1s = (s: string) => [...s.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
const links = (s: string) =>
  [...s.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: m[1].replace(/&amp;/g, "&"),
    label: text(m[2]),
  }));

function heroFighter(id: number, name: string, nationality: string, rank: number | null, record: [number, number, number]): NextEventHeroFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality,
    wins: record[0],
    losses: record[1],
    draws: record[2],
    rank,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    fullBodyUrl: null,
    standingBodyUrl: null,
  };
}

/** Adesanya vs. Magomedov, Saturday 5 December in Riyadh: prelims 16:00 CET, main card 19:00 CET. */
function hero(over: Partial<NextEventHero> = {}): NextEventHero {
  return {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    eventDate: "2026-12-05",
    startTime: "2026-12-05T18:00:00+00:00",
    prelimsTime: "2026-12-05T15:00:00+00:00",
    earlyPrelimsTime: null,
    location: "The Venue, Riyadh, Saudi Arabia",
    imageUrl: null,
    broadcast: null,
    liveVideoId: null,
    liveVideoTitle: null,
    mainEvent: {
      fightId: 20001,
      weightClass: "Middleweight",
      red: heroFighter(11, "Israel Adesanya", "Nigeria", 9, [24, 6, 0]),
      blue: heroFighter(12, "Shara Magomedov", "Russia", 14, [17, 1, 0]),
    },
    ...over,
  };
}

function boutFighter(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

function bout(fightId: number, order: number, red: string, blue: string, winner: "red" | "blue", oddsRed: number, oddsBlue: number): EventBout {
  const r = boutFighter(fightId * 10 + 1, red);
  const b = boutFighter(fightId * 10 + 2, blue);
  return {
    fightId,
    weightClass: "Light Heavyweight",
    method: "KO/TKO",
    endRound: 2,
    endTime: "3:10",
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: winner === "red" ? r.id : b.id,
    boutOrder: order,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed,
    oddsBlue,
    red: r,
    blue: b,
  };
}

/** The last night: the favourite (lower odds) won the main event and lost the co-main. */
const LAST: LastEventResults = {
  id: 1100,
  name: "UFC Fight Night: Prochazka vs. Stirling",
  eventDate: "2026-11-21",
  location: "ABHA Arena, Doha, Qatar",
  bouts: [
    bout(30001, 1, "Jiri Prochazka", "Navajo Stirling", "blue", 1.6, 2.4),
    bout(30002, 2, "Ana Uno", "Berta Dos", "blue", 1.5, 2.6),
  ],
  sections: [],
  modelForecastKept: false,
};

LAST.sections = groupBoutsBySegment(LAST.bouts);

/** Tuesday 1 December, noon in Madrid: 4 days to Adesanya vs. Magomedov («revive»). */
const TUESDAY = new Date("2026-12-01T11:00:00Z");
/** Thursday 3 December, noon in Madrid: 2 days to it («semana»). */
const THURSDAY = new Date("2026-12-03T11:00:00Z");

const render = (props: { hero: NextEventHero | null; last: LastEventResults | null; sala?: SalaExtras | null; now?: Date; pro?: boolean }) =>
  renderToStaticMarkup(createElement(LiveIdle, { now: TUESDAY, ...props }));

const sectionIds = (s: string) => [...s.matchAll(/<section [^>]*aria-labelledby="([^"]+)"/g)].map((m) => m[1]);

describe("LiveIdle · the head of the room (every day)", () => {
  const out = render({ hero: hero(), last: LAST });

  it("ONE h1: «La sala» and what it is today", () => {
    expect(h1s(out)).toEqual(["La sala Así acabó la última"]);
    expect(h1s(render({ hero: hero(), last: LAST, now: THURSDAY }))).toEqual(["La sala Semana de la velada"]);
  });

  it("no face-off of the home: no .cara stage, no 460 px figures", () => {
    expect(out).not.toContain('class="cara');
    expect(out).not.toContain("data-face-off");
  });

  it("«Se enciende sola el sábado a las 16:00»: the first segment in Spain's time, and the countdown", () => {
    expect(text(out)).toContain("Se enciende sola el sábado a las 16:00");
    expect(out).toContain('class="clock"');
  });

  it("the next main event's small faces and «Cartelera» to the event", () => {
    expect(text(out)).toContain("Adesanya vs Magomedov");
    expect(out.match(/class="sala__face sala__face--[rb]"/g)).toHaveLength(2);
    expect(links(out)).toContainEqual({ href: "/eventos/1105", label: "Cartelera" });
  });

  it("the four days of the week, today marked", () => {
    expect(out).toMatch(/<li class="is-today" aria-current="date"><b>Dom-mié<span class="sala__hoy">Hoy<\/span><\/b>/);
    expect(text(out)).toContain("Directo, desde las 16:00");
  });

  it("no time yet: «Horario por confirmar», no countdown, never a made-up hour", () => {
    const html = render({ hero: hero({ startTime: null, prelimsTime: null, earlyPrelimsTime: null }), last: null });
    expect(text(html)).toContain("Horario por confirmar");
    expect(text(html)).toContain("Se enciende sola el día de la velada");
    expect(html).not.toContain('class="clock"');
  });

  it("a night starting at 02:00 on Sunday in Madrid is «la madrugada del sábado al domingo», as the strip's «Sábado»", () => {
    const late = hero({ startTime: "2026-12-06T01:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    const html = text(render({ hero: late, last: null, now: THURSDAY }));
    expect(html).toContain("Se enciende sola en la madrugada del sábado al domingo, a las 02:00");
    expect(html).not.toContain("Se enciende sola el domingo");
    expect(html).toContain("Sábado Directo, desde las 02:00 del domingo");
    const at23 = hero({ startTime: "2026-12-05T22:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    expect(text(render({ hero: at23, last: null, now: THURSDAY }))).toContain("Se enciende sola el sábado a las 23:00");
  });

  it("a night a month away: its date in the text, and no strip with «Hoy»", () => {
    const far = hero({ eventDate: "2027-01-16", startTime: "2027-01-17T01:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    const html = render({ hero: far, last: LAST, now: TUESDAY });
    expect(text(html)).toContain("Se enciende sola en la madrugada del sábado 16 al domingo 17 de enero, a las 02:00");
    expect(html).not.toContain("sala__week");
    expect(html).not.toContain("sala__hoy");
  });

  it("no next event: «Ver próximos eventos», no panel, no week", () => {
    const html = render({ hero: null, last: null });
    expect(links(html)).toContainEqual({ href: "/eventos?view=proximos", label: "Ver próximos eventos" });
    expect(html).not.toContain("sala__on");
    expect(html).not.toContain("sala__week");
  });
});

function forecasts(): SalaExtras["last"] {
  // The model backed the favourite in both; the bookmakers too: 1 of 2 each.
  return {
    mainRaw: null,
    samples: [],
    acta: [],
    forecasts: {
      ours: [],
      model: LAST.bouts.map((b) => ({ source: "model" as const, fightId: b.fightId, redId: b.red.id!, blueId: b.blue.id!, pRed: 0.62, reason: null, lowConfidence: false, factors: [] })),
      casas: LAST.bouts.map((b) => ({ source: "casas" as const, fightId: b.fightId, redId: b.red.id!, blueId: b.blue.id!, pRed: 0.6, reason: null, lowConfidence: false, factors: [] })),
    },
  };
}

describe("LiveIdle · «revive»: «Así acabó la última», told as the live page", () => {
  const out = render({ hero: hero(), last: LAST, sala: { last: forecasts(), next: null } });

  it("only the recap under the head (no week, no schedule, no preview)", () => {
    expect(sectionIds(out)).toEqual(["idle-h", "recap-t"]);
  });

  it("the main event's headline and the night's figures", () => {
    expect(text(out)).toContain("Stirling tumba a Prochazka");
    expect(out).toContain('data-cifra="methods"');
    expect(text(out)).toContain("Cómo acabaron");
  });

  // Side by side with maqueta-envivo (8-dic-2026): the figures carry their units small
  // («27<small>%</small>», «4·1·9»), not at the figure's size.
  it("the figures draw their units small and their separators tight", () => {
    const cifras = out.slice(out.indexOf('class="sala__cifras"'));
    const methods = /data-cifra="methods"[\s\S]*?<span class="num">([\s\S]*?)<\/span>/.exec(cifras);
    expect(methods).not.toBeNull();
    expect(methods![1]).not.toContain(" · ");
    expect(methods![1]).toMatch(/^\d+·\d+·\d+$/);
    for (const unit of cifras.match(/<span class="num">[\s\S]*?<\/span>/g) ?? []) {
      expect(unit).not.toMatch(/\d (%|h|min)/);
    }
  });

  it("«El modelo acertó X de N», with the bookmakers beside it", () => {
    expect(text(out)).toContain("El modelo acertó 0 de 2");
    expect(text(out)).toContain("Las casas");
    expect(out.match(/<li class="is-miss">/g)).toHaveLength(2);
  });

  it("the home's results table is NOT repeated (no board of rows, no favourite box)", () => {
    expect(out).not.toContain('class="board');
    expect(out).not.toContain('class="acierto');
    expect(links(out)).toContainEqual({ href: "/eventos/1100", label: "Ver el evento completo" });
  });

  it("no samples and no record: no empty film box", () => {
    expect(out).not.toContain("La película del estelar");
  });

  it("with nothing frozen, no tally: a plain note", () => {
    const html = render({ hero: hero(), last: LAST, sala: { last: { mainRaw: null, samples: [], acta: [], forecasts: null }, next: null } });
    expect(text(html)).not.toContain("El modelo acertó");
    expect(text(html)).toContain("El modelo no guardó pronóstico para esta velada");
  });

  it("the official record per round when there are no live samples", () => {
    const main = LAST.bouts[0];
    const acta = [1, 2].flatMap((round) => [
      { fighterId: main.red.id!, round, sigStrikesLanded: 10 + round },
      { fighterId: main.blue.id!, round, sigStrikesLanded: 20 + round },
    ]);
    const html = render({ hero: hero(), last: LAST, sala: { last: { mainRaw: null, samples: [], acta, forecasts: null }, next: null } });
    expect(text(html)).toContain("La película del estelar");
    expect(html).toContain("pfilm__rbg");
  });
});

function nextEvent(over: Partial<EventDetail> = {}): EventDetail {
  const bouts = [bout(40001, 1, "Israel Adesanya", "Shara Magomedov", "red", 1.8, 2.0), bout(40002, 2, "Uno Rojo", "Dos Azul", "red", 1.4, 3.0)].map(
    (b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }),
  );
  bouts[1].cardSegment = "prelims";
  return {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    eventDate: "2026-12-05",
    location: "The Venue, Riyadh, Saudi Arabia",
    status: "upcoming",
    startTime: "2026-12-05T18:00:00+00:00",
    prelimsTime: "2026-12-05T15:00:00+00:00",
    earlyPrelimsTime: null,
    imageUrl: null,
    faceoffVideoId: null,
    faceoffVideoTitle: null,
    weighinVideoId: null,
    weighinVideoTitle: null,
    pressVideoId: null,
    pressVideoTitle: null,
    liveVideoId: null,
    liveVideoTitle: null,
    bouts,
    cancelledBouts: [],
    ...over,
  } as unknown as EventDetail;
}

function semana(event: EventDetail, previews: SalaExtras["next"] extends infer T ? (T extends { previews: infer P } ? P : never) : never = {}): SalaExtras {
  return { last: null, next: { event, weighIns: [], forecasts: null, previews } };
}

const PREVIEW = (pRed: number) => ({
  computedAt: "2026-12-03T06:00:00.000Z",
  model: { redProbability: pRed, blueProbability: 1 - pRed, lowConfidence: false, topFeatures: [], methodPrediction: null, featureContributions: null, modelTrainedAt: null, frozenAt: "2026-12-03T06:00:00.000Z" },
});

describe("LiveIdle · «semana»: the week, the schedule, where to watch it and the preview", () => {
  it("no videos and no weigh-in: no «Semana de la velada» block at all (no gap)", () => {
    const out = render({ hero: hero(), last: LAST, now: THURSDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.53) }) });
    expect(sectionIds(out)).toEqual(["idle-h", "horario-t", "ver-t", "previa-t", "porra-t"]);
    // the last night is not told on a Thursday
    expect(text(out)).not.toContain("El modelo acertó");
  });

  it("the press conference and the face-off, each only if it exists", () => {
    const both = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ pressVideoId: "pressId0001", faceoffVideoId: "careoId0001" })) });
    expect(sectionIds(both)[1]).toBe("semana-t");
    expect(both).toContain('<span class="plate plate--tally">Rueda de prensa</span>');
    expect(text(both)).toContain("Careo oficial");
    const one = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ faceoffVideoId: "careoId0001" })) });
    expect(one).not.toContain(">Rueda de prensa</span>");
    expect(one).toContain("sala__vids sala__vids--uno");
  });

  it("the schedule by segments in Spain's time, earliest first", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(text(out)).toMatch(/Preliminares 16:00 Sáb 5 Rojo vs Azul Cartelera estelar 19:00 Sáb 5 Adesanya vs Magomedov · 5 asaltos/);
  });

  it("where to watch it: the /ufc-hoy list as is", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    for (const name of ["YouTube de UFC", "HBO Max", "Eurosport 2", "UFC Fight Pass"]) expect(text(out)).toContain(name);
  });

  it("the preview: the main event's line, its tier and the bookmakers; a fight with no figure is left out", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.47) }) });
    expect(text(out)).toContain("La previa del modelo");
    expect(text(out)).toContain("El modelo va con Magomedov; las casas, con Adesanya");
    expect(out.match(/class="sala__pv[ "]/g)).toHaveLength(1);
    expect(text(out)).toContain("Pareja");
    expect(text(out)).toContain("Casas: Adesanya 53 %");
  });

  it("[pro] with the switch on, the preview never sets the model against the bookmakers (no «las casas», no «coinciden», no %)", () => {
    const forecasts = {
      ours: [],
      model: [{ source: "model" as const, fightId: 40001, redId: 400011, blueId: 400012, pRed: 0.47, reason: null, lowConfidence: false, factors: [] }],
      casas: [{ source: "casas" as const, fightId: 40001, redId: 400011, blueId: 400012, pRed: 0.57, reason: null, lowConfidence: false, factors: [] }],
    };
    const sala: SalaExtras = { last: null, next: { event: nextEvent(), weighIns: [], forecasts, previews: {} } };
    const off = text(render({ hero: hero(), last: null, now: THURSDAY, sala, pro: false }));
    expect(off).toContain("las casas, con Adesanya");
    const on = render({ hero: hero(), last: null, now: THURSDAY, sala, pro: true });
    const previa = text(on.slice(on.indexOf('aria-labelledby="previa-t"')));
    expect(previa).toContain("El modelo va con Magomedov");
    expect(previa).not.toMatch(/las casas/i);
    expect(previa).not.toContain("coinciden");
    // no figure in the headline nor in the rows (the tiers' thresholds in the note are not a forecast)
    const rows = text(on.slice(on.indexOf('aria-labelledby="previa-t"'), on.indexOf('class="sala__nota"', on.indexOf('aria-labelledby="previa-t"'))));
    expect(rows).not.toContain("%");
  });

  it("one frozen row and the rest from this morning: a neutral title, never «ya no se mueve»", () => {
    const forecasts = {
      ours: [],
      model: [{ source: "model" as const, fightId: 40001, redId: 400011, blueId: 400012, pRed: 0.47, reason: null, lowConfidence: false, factors: [] }],
      casas: [],
    };
    const mixed: SalaExtras = { last: null, next: { event: nextEvent(), weighIns: [], forecasts, previews: { 40002: PREVIEW(0.7) } } };
    const out = text(render({ hero: hero(), last: null, now: THURSDAY, sala: mixed }));
    expect(out).toContain("El pronóstico del modelo");
    expect(out).not.toContain("ya no se mueve");
    expect(out).not.toContain("El pronóstico, congelado");
    const all: SalaExtras = { last: null, next: { event: nextEvent(), weighIns: [], forecasts, previews: {} } };
    const frozenOnly = text(render({ hero: hero(), last: null, now: THURSDAY, sala: all }));
    expect(frozenOnly).toContain("El pronóstico, congelado");
  });

  it("the next card could not be read (sala.next null): where to watch it and the last night's recap, never an empty room", () => {
    const out = render({ hero: hero(), last: LAST, now: THURSDAY, sala: { last: null, next: null } });
    expect(sectionIds(out)).toEqual(["idle-h", "ver-t", "recap-t"]);
    // the model's tally was not read: no «no guardó pronóstico», which would be a made-up claim
    expect(text(out)).not.toContain("El modelo no guardó pronóstico");
    const noLast = render({ hero: hero(), last: null, now: THURSDAY, sala: { last: null, next: null } });
    expect(sectionIds(noLast)).toEqual(["idle-h", "ver-t"]);
  });

  it("no figure at all for the card: no preview block", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(out).not.toContain("previa-t");
  });

  it("the Friday puts the weigh-in first", () => {
    const friday = new Date("2026-12-04T11:00:00Z");
    const out = render({
      hero: hero(),
      last: null,
      now: friday,
      sala: semana(nextEvent({ pressVideoId: "pressId0001", weighinVideoId: "pesoId00001" })),
    });
    expect(h1s(out)).toEqual(["La sala Pesaje y pronóstico"]);
    expect(out.indexOf("Pesaje oficial")).toBeLessThan(out.indexOf('plate--tally">Rueda de prensa'));
  });
});

// [d-20] «¿Quién gana? Tú contra el modelo» (maqueta-envivo, Friday pane, Fase
// 2): after the preview in «semana», every fight of the next card; its Sunday
// result renders nothing on the server (the picks are in the browser).
describe("LiveIdle · the porra", () => {
  it("«semana»: after the preview, every fight of the next card, the main event first, closing when the room gives way to the preview", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.47) }) });
    const ids = sectionIds(out);
    expect(ids.indexOf("porra-t")).toBe(ids.indexOf("previa-t") + 1);
    const porra = out.slice(out.indexOf('aria-labelledby="porra-t"'));
    // the first segment is Saturday 15:00Z: the room (and the porra) go 24 h before
    expect(text(porra)).toContain("¿Quién gana? Tú contra el modelo · elige antes de las 16:00 del viernes");
    expect(porra.match(/class="sala__pq[ "]/g)).toHaveLength(2);
    expect(porra).toMatch(/sala__pq--main" role="group" aria-label="Adesanya contra Magomedov"/);
    // the model's favourite where the preview has one, nothing where it has none
    expect(text(porra)).toContain("Modelo: Magomedov");
    expect(text(porra.slice(porra.indexOf('aria-label="Rojo contra Azul"')))).not.toContain("Modelo");
    expect(porra).not.toContain("disabled");
  });

  it("with no forecast at all the porra still lists the card (no preview block, no «Modelo»)", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(sectionIds(out)).toEqual(["idle-h", "horario-t", "ver-t", "porra-t"]);
    expect(text(out.slice(out.indexOf('aria-labelledby="porra-t"')))).not.toContain("Modelo");
  });

  it("[pro] with the switch on, the favourite is there and no % leaves the server in the porra", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.47) }), pro: true });
    const porra = out.slice(out.indexOf('aria-labelledby="porra-t"'));
    expect(text(porra)).toContain("Modelo: Magomedov");
    expect(porra).not.toMatch(/%|53|47/);
  });

  it("past its deadline (the room still drawn, e.g. no live event found): drawn closed", () => {
    const after = new Date("2026-12-05T15:30:00Z");
    const out = render({ hero: hero(), last: null, now: after, sala: semana(nextEvent()) });
    const porra = out.slice(out.indexOf('aria-labelledby="porra-t"'));
    expect(porra.match(/disabled=""/g)).toHaveLength(4);
    expect(text(porra)).toContain("La porra ya está cerrada.");
    expect(text(porra)).toContain("Tú contra el modelo · cerrada");
  });

  // [d-20] review: the head lists what the day shows; the porra is announced as in the mock-up's Friday pane.
  it("the head announces «tu porra contra el modelo» when the porra is drawn (Thursday and Friday)", () => {
    const thu = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(text(thu)).toContain("Rueda de prensa, careo, horario en hora de España, dónde verlo, qué dice el modelo de cada combate y tu porra contra el modelo.");
    const fri = render({ hero: hero(), last: null, now: new Date("2026-12-04T11:00:00Z"), sala: semana(nextEvent()) });
    expect(text(fri)).toContain("El pesaje, el horario en hora de España, dónde verlo, el pronóstico del modelo de cada combate y tu porra contra el modelo.");
  });

  it("no porra (the next card unread, or with no fights): the head does not announce it", () => {
    const unread = render({ hero: hero(), last: null, now: THURSDAY, sala: null });
    expect(text(unread)).not.toContain("porra");
    const empty = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ bouts: [] })) });
    expect(empty).not.toContain("porra-t");
    expect(text(empty)).toContain("dónde verlo y qué dice el modelo de cada combate.");
    expect(text(empty)).not.toContain("tu porra");
  });

  it("«revive»: no porra, and Sunday's «Tu porra» draws nothing on the server", () => {
    const out = render({ hero: hero(), last: LAST, sala: { last: forecasts(), next: null } });
    expect(out).not.toContain("porra-t");
    expect(out).not.toContain("porra-res-t");
  });
});

// [d-20] Inventory of 8-dic-2026 (/en-vivo with no event, «la esencia»): the
// old page had two ways out («Ver la cartelera» and «Cara a cara del estelar»),
// said WHERE the next night is, and linked the last night's main event. «La
// sala» keeps its design; the link to the main event's fight, the city and the
// way to the last main event come back inside it.
describe("LiveIdle · what the inventory asked to keep", () => {
  it("the next main event's names link to its fight page («Cara a cara del estelar»)", () => {
    const out = render({ hero: hero(), last: LAST });
    expect(links(out)).toContainEqual({ href: "/fights/20001", label: "Adesanya vs Magomedov" });
    expect(out).toMatch(/<a [^>]*aria-label="Cara a cara del estelar: Israel Adesanya contra Shara Magomedov"[^>]*href="\/fights\/20001"|<a [^>]*href="\/fights\/20001"[^>]*aria-label="Cara a cara del estelar: Israel Adesanya contra Shara Magomedov"/);
  });

  it("a main event with a corner to be confirmed: no fight link", () => {
    const tbd = hero();
    const out = render({
      hero: { ...tbd, mainEvent: { ...tbd.mainEvent!, blue: { ...tbd.mainEvent!.blue, id: null as never } } },
      last: LAST,
    });
    expect(links(out).some((l) => l.href.startsWith("/fights/20001"))).toBe(false);
  });

  it("says where: the city of the next night, in Spanish", () => {
    expect(text(render({ hero: hero(), last: LAST }))).toMatch(/Estelar · Riad/);
  });

  it("«Así acabó la última»: a link to the last main event's fight page", () => {
    const out = render({ hero: hero(), last: LAST });
    expect(links(out)).toContainEqual({ href: "/fights/30001", label: "Ver el combate estelar" });
  });
});
