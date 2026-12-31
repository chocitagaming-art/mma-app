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
    expect(out.match(/class="pf pf--(?:red|blue) sala__face"/g)).toHaveLength(2);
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
    // [fecha-velada] and the line under the names, the two days too (it said «dom 17 ene 02:00»)
    expect(text(html)).toContain("Noche del sáb 16 al dom 17 ene · 02:00");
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

  it("[crece-6] the film draws the two whole figures, not a face in a little square", () => {
    const main = LAST.bouts[0];
    const stats = (n: number) => ({ kd: 0, tsl: n, tsa: n, ssl: n, ssa: n, hl: n, ha: n, bl: 0, ba: 0, ll: 0, la: 0, tdl: 0, tda: 0, sub: 0, ctrl: 0 });
    const samples = [1, 2, 3].map((i) => ({
      sampledAt: `2026-11-21 20:0${i}:00+00`,
      statusName: "STATUS_IN_PROGRESS_2",
      period: 1,
      displayClock: `${5 - i}:00`,
      state: "in",
      byFighter: { [String(main.red.id)]: stats(i * 3), [String(main.blue.id)]: stats(i * 5) },
    })) as unknown as NonNullable<SalaExtras["last"]>["samples"];
    const body = (who: string) => ({ fullBodyUrl: null, standingBodyUrl: null, standingBodyUrlL: `https://example.test/${who}_L.png`, standingBodyUrlR: `https://example.test/${who}_R.png` });
    const last = { mainRaw: null, samples, acta: [], forecasts: null };
    const html = render({ hero: hero(), last: LAST, sala: { last: { ...last, bodies: { red: body("rojo"), blue: body("azul") } }, next: null } });
    expect(html).toContain("pfilm__stage");
    expect(html).toContain("https://example.test/rojo_L.png");
    expect(html).toContain("https://example.test/azul_R.png");
    expect(html).not.toContain('data-photo-kind="headshot"');
    // The read failed: the film stays, with the faces.
    const faces = render({ hero: hero(), last: LAST, sala: { last: { ...last, bodies: null }, next: null } });
    expect(faces).toContain("pfilm__stage");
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
    // [p-5] one link under the preview, another under the porra
    const previa = out.slice(out.indexOf('aria-labelledby="previa-t"'), out.indexOf('aria-labelledby="porra-t"'));
    expect(previa.match(/href="\/como-predecimos"/g)).toHaveLength(1);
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

// [d-20] «El pronóstico, congelado» as the mock-up's Friday cards (.prono/.pc):
// the day before the night and the night's day («Pesaje y pronóstico»). The
// main event spans two columns with the split and the bookmakers' line; the
// lock says «Congelado» only for a frozen figure. Thursday keeps the rows.
const FRIDAY = new Date("2026-12-04T11:00:00Z");
/** Saturday 5 December, 11:00 in Madrid: the night's day, before the 16:00 prelims. */
const SATURDAY_MORNING = new Date("2026-12-05T10:00:00Z");

const line = (source: "model" | "casas", fightId: number, pRed: number) => ({
  source,
  fightId,
  redId: fightId * 10 + 1,
  blueId: fightId * 10 + 2,
  pRed,
  reason: null,
  lowConfidence: false,
  factors: [],
});
const withForecasts = (
  model: ReturnType<typeof line>[],
  previews: Record<number, ReturnType<typeof PREVIEW>> = {},
  event: EventDetail = nextEvent(),
  casas: ReturnType<typeof line>[] = [],
): SalaExtras => ({ last: null, next: { event, weighIns: [], forecasts: { ours: [], model, casas }, previews } });

/** The cards' part of the page: from the grid to the note under the block. */
const cardsOf = (html: string) => {
  const from = html.indexOf('aria-labelledby="previa-t"');
  return html.slice(from, html.indexOf('class="sala__nota"', from));
};
const cardsByFight = (html: string) =>
  Object.fromEntries(
    [...cardsOf(html).matchAll(/<li class="(sala__pc[^"]*)" data-fight="(\d+)" data-src="([a-z]+)">([\s\S]*?)<\/li>/g)].map((m) => [
      m[2],
      { cls: m[1], src: m[3], text: text(m[4]) },
    ]),
  );

describe("LiveIdle · «Pesaje y pronóstico»: the preview as cards", () => {
  it("all frozen: «El pronóstico, congelado», a card per fight, the main event spanning two columns, no rows", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40001, 0.62), line("model", 40002, 0.7)]) });
    expect(h1s(out)).toEqual(["La sala Pesaje y pronóstico"]);
    expect(text(out)).toContain("El pronóstico, congelado");
    expect(text(out)).toContain("ya no se mueve");
    const cards = cardsByFight(out);
    expect(Object.keys(cards)).toEqual(["40001", "40002"]);
    expect(cards["40001"].cls).toBe("sala__pc sala__pc--main");
    expect(cards["40002"].cls).toBe("sala__pc");
    expect(cards["40001"].text).toMatch(/^Peso Semipesado · 5 asaltos Congelado Adesanya 62 % Adesanya vs Magomedov 62 % 38 % Las casas van con Adesanya 53 % Confianza media$/);
    expect(cards["40002"].text).toMatch(/^Peso Semipesado Congelado Rojo 70 % Rojo vs Azul · casas: Rojo 68 % Confianza alta$/);
    // the groups keep their label above them, and no row of Thursday is drawn
    expect(text(cardsOf(out))).toMatch(/Cartelera estelar · 19:00 .* Preliminares · 16:00/);
    expect(out).not.toMatch(/class="sala__pv[ "]/);
    // no headline over the cards: the main card carries the bookmakers' line
    expect(out).not.toContain("sala-previa__t");
  });

  it("mixed: the frozen fight says «Congelado», this morning's says «Previa», and the title is neutral", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40001, 0.62)], { 40002: PREVIEW(0.7) }) });
    expect(text(out)).toContain("El pronóstico del modelo");
    expect(text(out)).not.toContain("El pronóstico, congelado");
    const cards = cardsByFight(out);
    expect(cards["40001"]).toMatchObject({ src: "congelado" });
    expect(cards["40001"].text).toContain("Congelado");
    expect(cards["40002"]).toMatchObject({ src: "previa" });
    expect(cards["40002"].text).toContain("Previa");
    expect(cards["40002"].text).not.toContain("Congelado");
  });

  it("only this morning's preview: «La previa del modelo» and never a frozen claim on a card", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.6), 40002: PREVIEW(0.3) }) });
    expect(text(out)).toContain("La previa del modelo");
    const cards = cardsByFight(out);
    expect(Object.values(cards).map((c) => c.src)).toEqual(["previa", "previa"]);
    for (const c of Object.values(cards)) expect(c.text).not.toContain("Congelado");
    expect(cardsOf(out)).not.toContain("is-frozen");
    expect(cards["40002"].text).toContain("Azul 70 %");
  });

  it("[pro] with the switch on: the favourite and the tier, no % and no bookmakers on any card", () => {
    const sala = withForecasts([line("model", 40001, 0.47), line("model", 40002, 0.7)], {}, nextEvent(), [line("casas", 40001, 0.57)]);
    const on = render({ hero: hero(), last: null, now: FRIDAY, sala, pro: true });
    const part = text(cardsOf(on));
    expect(part).not.toContain("%");
    expect(part).not.toMatch(/casas/i);
    expect(part).not.toContain("no coinciden");
    const cards = cardsByFight(on);
    expect(cards["40001"].text).toContain("Magomedov");
    expect(cards["40001"].text).toContain("Confianza pareja");
    expect(cards["40002"].text).toContain("Confianza alta");
    expect(cardsOf(on)).toContain("sala__meter--off");
    expect(part).toContain("Disponible en MMA Status Pro");
    // raw markup, not through text(): the notice never runs into the names
    // («Rojo vs AzulDisponible…»); the small card keeps the « · » before it
    expect(cardsOf(on)).not.toMatch(/sala__pcvs">[^<]*[^\s·]<span class="pro-lock">/);
    expect(cardsOf(on)).toContain('Rojo vs Azul · <span class="pro-lock">');
  });

  it("a fight without odds: «casas: sin cuota», never a made-up figure", () => {
    const event = nextEvent();
    event.bouts[1] = { ...event.bouts[1], oddsRed: null, oddsBlue: null } as EventBout;
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40001, 0.62), line("model", 40002, 0.7)], {}, event) });
    expect(cardsByFight(out)["40002"].text).toContain("Rojo vs Azul · casas: sin cuota");
  });

  it("the main event where the bookmakers back the other corner: «no coinciden con el modelo»", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40001, 0.47)]) });
    const main = cardsByFight(out)["40001"];
    expect(main.cls).toContain("sala__pc--main");
    expect(main.text).toContain("Magomedov 53 %");
    expect(main.text).toContain("Las casas van con Adesanya 53 %: no coinciden con el modelo");
  });

  it("no figure for the main event: the co-main is a plain card, never dressed as the main event", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40002, 0.7)]) });
    const cards = cardsByFight(out);
    expect(Object.keys(cards)).toEqual(["40002"]);
    expect(cards["40002"].cls).toBe("sala__pc");
  });

  it("the night's own day, before the live: cards too", () => {
    const out = render({ hero: hero(), last: null, now: SATURDAY_MORNING, sala: withForecasts([line("model", 40001, 0.62)]) });
    expect(h1s(out)).toEqual(["La sala Pesaje y pronóstico"]);
    expect(Object.keys(cardsByFight(out))).toEqual(["40001"]);
  });

  it("Thursday keeps the rows: no card", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: withForecasts([line("model", 40001, 0.62), line("model", 40002, 0.7)]) });
    expect(h1s(out)).toEqual(["La sala Semana de la velada"]);
    expect(out.match(/class="sala__pv[ "]/g)).toHaveLength(2);
    expect(out).not.toContain("sala__pc");
    expect(out).not.toContain("sala__prono");
    expect(out).toContain("sala-previa__t");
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

// [d-20] Phase 2, two small pieces of maqueta-envivo: «Añadir al calendario»
// under the schedule (.cal, a .ics with the night's segments) and «Listo para
// el sábado» in the head (.listo, only what the data proves: lib/sala-listo.ts).
const listo = (s: string) => {
  const m = /<p class="sala__listo">([\s\S]*?)<\/p>/.exec(s);
  return m ? text(m[1]) : null;
};

describe("LiveIdle · «Añadir al calendario» (.ics)", () => {
  it("under the schedule: a link to /eventos/<id>/calendario.ics (no `download`: iOS opens it in Calendar) and its line", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(links(out)).toContainEqual({ href: "/eventos/1105/calendario.ics", label: "Añadir al calendario" });
    const a = /<a [^>]*href="\/eventos\/1105\/calendario\.ics"[^>]*>/.exec(out)?.[0];
    expect(a).toBeDefined();
    expect(a).not.toContain("download");
    expect(out).toContain("<p>Un archivo .ics con los tramos, para el móvil.</p>");
    // inside the schedule's band, after its segments
    const horario = out.slice(out.indexOf('aria-labelledby="horario-t"'), out.indexOf('aria-labelledby="ver-t"'));
    expect(horario).toContain('class="sala__cal"');
    expect(horario.indexOf("sala__cal")).toBeGreaterThan(horario.lastIndexOf("sala__seg"));
  });

  it("no real time in the schedule: no link (never a calendar of «Hora por confirmar»)", () => {
    const out = render({
      hero: hero(),
      last: null,
      now: THURSDAY,
      sala: semana(nextEvent({ startTime: null, prelimsTime: null, earlyPrelimsTime: null })),
    });
    expect(text(out)).toContain("Hora por confirmar");
    expect(out).not.toContain("calendario.ics");
    expect(out).not.toContain("sala__cal");
  });

  it("one segment with its time is enough", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ prelimsTime: null })) });
    expect(out).toContain("calendario.ics");
  });

  it("«revive» draws no schedule, so no link", () => {
    expect(render({ hero: hero(), last: LAST })).not.toContain("calendario.ics");
  });
});

describe("LiveIdle · «Listo para el sábado»", () => {
  const ALL = { 40001: PREVIEW(0.53), 40002: PREVIEW(0.7) };

  it("every piece proven: Vídeo, Modelo, under the head's main event, named for the night's day", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ liveVideoId: "dQw4w9WgXcQ" }), ALL) });
    expect(listo(out)).toBe("Listo para el sábado: Vídeo, Modelo");
    const head = out.slice(out.indexOf('class="sala__on"'), out.indexOf('class="sala__week"'));
    expect(head).toContain('class="sala__listo"');
    expect(head.indexOf("sala__listo")).toBeGreaterThan(head.indexOf("sala__duo"));
    expect(out.match(/class="sala__listoi"/g)).toHaveLength(2);
  });

  it("[review] never «Marcador»: a card fully linked, ordered and timed proves nothing about ESPN's feed", () => {
    // nextEvent(): every fighter linked, every bout_order set, the night timed — what the old check read.
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ liveVideoId: "dQw4w9WgXcQ" }), ALL) });
    expect(text(out)).not.toContain("Marcador");
    const noModel = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), { 40001: PREVIEW(0.53) }) });
    expect(noModel).not.toContain("sala__listo");
  });

  it("only what is ready: no broadcast fixed → «Modelo» alone; a fight without a figure → «Vídeo» alone", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), ALL) });
    expect(listo(out)).toBe("Listo para el sábado: Modelo");
    const partial = render({
      hero: hero(),
      last: null,
      now: THURSDAY,
      sala: semana(nextEvent({ liveVideoId: "dQw4w9WgXcQ" }), { 40001: PREVIEW(0.53) }),
    });
    expect(listo(partial)).toBe("Listo para el sábado: Vídeo");
  });

  it("«off» or a non-YouTube id in live_video_id is not a video", () => {
    for (const liveVideoId of ["off", "https://youtu.be/x"]) {
      const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent({ liveVideoId }), ALL) });
      expect(listo(out)).toBe("Listo para el sábado: Modelo");
    }
  });

  it("nothing ready: nothing drawn (no empty «Listo»)", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent()) });
    expect(out).not.toContain("sala__listo");
    expect(text(out)).not.toContain("Listo para");
  });

  it("only in «semana»: never Sunday to Wednesday, and never when the next card could not be read", () => {
    const tuesday = render({ hero: hero(), last: LAST, now: TUESDAY, sala: semana(nextEvent({ liveVideoId: "dQw4w9WgXcQ" }), ALL) });
    expect(tuesday).not.toContain("sala__listo");
    const unread = render({ hero: hero(), last: LAST, now: THURSDAY, sala: { last: null, next: null } });
    expect(unread).not.toContain("sala__listo");
  });

  it("[pro] with the switch on, «Modelo» is a word: no % leaves the server in the signal", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(nextEvent(), ALL), pro: true });
    expect(listo(out)).toBe("Listo para el sábado: Modelo");
    expect(listo(out)).not.toMatch(/\d|%/);
  });
});

// ── [d-20] Retoques de «La sala» (the owner's picks on maqueta-envivo, 8-dic-2026) ──

/** The text of a block's rótulo (its h2), by id. */
const rotulo = (html: string, id: string) => {
  const m = new RegExp(`<h2 class="rotulo__t" id="${id}">([\\s\\S]*?)</h2>`).exec(html);
  return m ? text(m[1]) : null;
};

describe("[d-20 retoques] the Friday's block is «Pesaje y pronóstico», as the h1", () => {
  const event = nextEvent({ pressVideoId: "pressId0001", weighinVideoId: "pesoId00001" });

  it("Friday: the week's block is titled «Pesaje y pronóstico»", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: semana(event) });
    expect(h1s(out)).toEqual(["La sala Pesaje y pronóstico"]);
    expect(rotulo(out, "semana-t")).toBe("Pesaje y pronóstico");
  });

  it("the night's own day too (the same threshold as the h1)", () => {
    const out = render({ hero: hero(), last: null, now: SATURDAY_MORNING, sala: semana(event) });
    expect(rotulo(out, "semana-t")).toBe("Pesaje y pronóstico");
  });

  it("Thursday keeps «Semana de la velada»", () => {
    const out = render({ hero: hero(), last: null, now: THURSDAY, sala: semana(event) });
    expect(rotulo(out, "semana-t")).toBe("Semana de la velada");
  });

  it("Friday before the weigh-in (no weigh-ins, no weigh-in video): the block does not promise one", () => {
    const sinPesaje = nextEvent({ pressVideoId: "pressId0001", faceoffVideoId: "careoId0001", weighinVideoId: null });
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: semana(sinPesaje) });
    expect(out).not.toContain("sala__pesaje");
    expect(rotulo(out, "semana-t")).toBe("Semana de la velada");
  });
});

describe("[d-20 retoques] the Brier phrase under the model and the bookmakers", () => {
  // forecasts(): both main fights won by blue; the model 62 % red on both, the bookmakers 60 %:
  // 0 of 2 each; Brier 0.62² = 0.3844 against 0.6² = 0.36.
  const out = render({ hero: hero(), last: LAST, sala: { last: forecasts(), next: null } });
  const recap = out.slice(out.indexOf('aria-labelledby="recap-t"'));

  it("the honest sentence, under the bars, inside the recap", () => {
    expect(text(recap)).toContain("Empate con las casas en aciertos, pero el modelo se equivocó más con sus % (Brier 0,384 contra 0,360).");
    expect(recap.indexOf("sala__brier")).toBeGreaterThan(recap.indexOf("sala__bar--casas"));
    expect(recap.indexOf("sala__brier")).toBeLessThan(recap.indexOf('class="sala__nota"'));
  });

  it("no bookmakers frozen: no phrase", () => {
    const sala = forecasts()!;
    const html = render({ hero: hero(), last: LAST, sala: { last: { ...sala, forecasts: { ...sala.forecasts!, casas: [] } }, next: null } });
    expect(html).not.toContain("sala__brier");
    expect(text(html)).not.toContain("Brier");
  });

  it("[pro] with the switch on: no phrase (it sets the model against the bookmakers)", () => {
    const html = render({ hero: hero(), last: LAST, sala: { last: forecasts(), next: null }, pro: true });
    expect(html).not.toContain("sala__brier");
    expect(text(html)).not.toContain("Brier");
  });
});

describe("[d-20 retoques] the frozen cards say when they were frozen", () => {
  const at = (l: ReturnType<typeof line>, frozenAt: string | null) => ({ ...l, frozenAt });

  it("«Guardado el vie 4 dic · 18:00 · ya no se mueve»: the latest mark, in Spain's time", () => {
    const sala = withForecasts([at(line("model", 40001, 0.62), "2026-12-04T16:30:00.000Z"), at(line("model", 40002, 0.7), "2026-12-04T17:00:00.000Z")]);
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala });
    expect(text(out)).toContain("El pronóstico, congelado");
    expect(text(out)).toContain("Guardado el vie 4 dic · 18:00 · ya no se mueve");
    expect(text(out)).not.toContain("Guardado antes de la velada");
  });

  it("no mark: today's words", () => {
    const out = render({ hero: hero(), last: null, now: FRIDAY, sala: withForecasts([line("model", 40001, 0.62), line("model", 40002, 0.7)]) });
    expect(text(out)).toContain("Guardado antes de la velada · ya no se mueve");
  });
});

// [d-20 retoques] «La sala» never draws «00 días»: the countdown's hideZeroDays
// (components/home/event-countdown.tsx clockUnits), passed by the room only.
describe("only «La sala» hides the zero days", () => {
  it("live-idle.tsx passes hideZeroDays to its clock; no other caller does", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync("src/components/live/live-idle.tsx", "utf8");
    expect(src).toMatch(/<EventCountdown\s+look="clock"[\s\S]{0,300}hideZeroDays/);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) files.push(path);
      }
    };
    walk("src");
    const users = files.filter((f) => /hideZeroDays/.test(readFileSync(f, "utf8"))).map((f) => f.split("\\").join("/"));
    expect(users.sort()).toEqual(["src/components/home/event-countdown.tsx", "src/components/live/live-idle.tsx"]);
  });
});
