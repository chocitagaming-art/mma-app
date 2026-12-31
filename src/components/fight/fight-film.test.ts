import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightFilm, type FightFilmProps } from "@/components/fight/fight-film";
import { actaGripRounds } from "@/lib/acta-film";
import f14232 from "@/lib/__fixtures__/grip-live-14232.json";
import { parseEventTimestamp } from "@/lib/event-time";
import { filmHeadline } from "@/lib/fight-film-headline";
import { filmRoundStrikes } from "@/lib/film-marks";
import { buildFightTimeline, type FightTimeline, type FightTimelineSample } from "@/lib/fight-timeline";
import { lastKnownPass } from "@/lib/live-event";
import type { FightCompetitor } from "@/lib/types";

// d-14 (d14-5): the server piece of «La película» on /fights/[id]
// (since [crece-6], docs/experiments/2026-12-31-pelicula-wow/index.html): the
// headline that was already there (decision 9), the player at its final picture
// (scoreboard, stage, pulse: fight-film-player.tsx), the legend, the bars and
// the grip per round, and the note. What moves is tested in film-player.test.ts.

const leer = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

// ── 14232, Sousa (red, 7245) vs Miranda (blue, 9109): U-DEC, R3 5:00 ──
const SAMPLES_14232 = f14232 as unknown as FightTimelineSample[];
const RED_ID = 7245;
const BLUE_ID = 9109;

function competitor(id: number | null, name: string, headshotUrl: string | null): FightCompetitor {
  return {
    id,
    name,
    nickname: null,
    headshotUrl,
    nationality: null,
    stance: null,
    heightCm: null,
    reachCm: null,
    wins: 0,
    losses: 0,
    draws: 0,
  };
}

// Invented names on purpose: a real one could resolve to a curated local face.
const RED = competitor(RED_ID, "Zeferino Sousa", "https://dmxg5wxfqgb4u.cloudfront.net/zs.png");
const BLUE = competitor(BLUE_ID, "Quirino Miranda", null);

function props(over: Partial<FightFilmProps> = {}): FightFilmProps {
  return {
    samples: SAMPLES_14232,
    red: RED,
    blue: BLUE,
    scheduledRounds: 3,
    weightClass: "Lightweight",
    endRound: 3,
    endTime: "5:00",
    ...over,
  };
}

const html = (over: Partial<FightFilmProps> = {}) => renderToStaticMarkup(createElement(FightFilm, props(over)));

/** The scoreboard row (.pfilm__now), up to the stage. */
function scoreboard(markup: string): string {
  const from = markup.indexOf('class="pfilm__now"');
  const to = markup.indexOf('class="pfilm__stage air"');
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return markup.slice(from, to);
}

/** The legend (.pfilm__leg). */
function legend(markup: string): string {
  const from = markup.indexOf('class="pfilm__leg"');
  expect(from).toBeGreaterThan(-1);
  return markup.slice(from, markup.indexOf("</ul>", from));
}

const textOf = (markup: string) =>
  markup
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// A synthetic fight with every kind of mark and grip for both corners: red
// lands a knockdown, a takedown and a submission attempt; blue holds the grip.
function sample(period: number, clock: string, red: Record<string, number>, blue: Record<string, number>): FightTimelineSample {
  const base = { kd: 0, tsl: 0, tsa: 0, ssl: 0, ssa: 0, hl: 0, ha: 0, bl: 0, ba: 0, ll: 0, la: 0, tdl: 0, tda: 0, sub: 0, ctrl: 0 };
  return {
    state: "in",
    statusName: "STATUS_IN_PROGRESS",
    period,
    displayClock: clock,
    byFighter: { "1": { ...base, ...red }, "2": { ...base, ...blue } },
    sampledAt: "2026-11-01 22:00:00+00",
  } as unknown as FightTimelineSample;
}
const ALL_KINDS = [
  sample(1, "5:00", { ssl: 0 }, { ssl: 0 }),
  sample(1, "4:00", { ssl: 6 }, { ssl: 4 }),
  sample(1, "3:00", { ssl: 12, kd: 1 }, { ssl: 7, ctrl: 40 }),
  sample(1, "2:00", { ssl: 15, kd: 1, tdl: 1 }, { ssl: 9, ctrl: 60 }),
  sample(1, "1:00", { ssl: 18, kd: 1, tdl: 1, sub: 1 }, { ssl: 12, ctrl: 60 }),
];

describe("FightFilm · la película de la ficha", () => {
  it("sin muestras: samples [] → ''", () => {
    expect(html({ samples: [] })).toBe("");
  });

  it("sin muestras de ninguno de los dos (ids que no están) → ''", () => {
    expect(html({ red: competitor(1, "A B", null), blue: competitor(2, "C D", null) })).toBe("");
  });

  it("los dos luchadores de cuerpo entero, cada uno en su lado y sin robar el nombre al lienzo", () => {
    const out = html();
    expect(out.match(/pfilm__man pfilm__man--[rb]/g)).toEqual(["pfilm__man pfilm__man--r", "pfilm__man pfilm__man--b"]);
    expect(out.match(/class="[^"]*pfilm__fig[^"]*"/g)).toHaveLength(2);
    // the scoreboard has no faces any more: they are standing right under it
    expect(scoreboard(out)).not.toMatch(/<img/);
  });

  it("sin foto → silueta de la división (femenina en una división de mujeres)", () => {
    const nobody = { red: competitor(RED_ID, "Zeferino Sousa", null) };
    const imgs = (markup: string) => [...markup.matchAll(/<img[^>]*src="([^"]*)"/g)].map((m) => m[1]).join(" ");
    const women = imgs(html({ ...nobody, weightClass: "Women's Flyweight" }));
    expect(women).toMatch(/female/);
    expect(women).not.toMatch(/(?<!fe)male/);
    expect(imgs(html({ ...nobody, weightClass: "Lightweight" }))).toMatch(/(?<!fe)male/);
  });

  it("si solo uno tiene foto de pie, los dos salen con el recorte de su ficha: el mismo tipo de foto", () => {
    const bio = (id: number, name: string, standing: string | null): FightCompetitor => ({
      ...competitor(id, name, null),
      fullBodyUrl: `https://ufc.com/images/styles/athlete_bio_full_body/${id}.png`,
      standingBodyUrl: standing,
    });
    const out = html({ red: bio(RED_ID, "Zeferino Sousa", "https://ufc.com/images/standing-red.png"), blue: bio(BLUE_ID, "Quirino Miranda", null) });
    expect(out).not.toContain("standing-red");
    expect(out).toContain(`${RED_ID}.png`);
    expect(out).toContain(`${BLUE_ID}.png`);
  });

  it("marcador: cifras finales y reloj oficial en el primer render", () => {
    const t = buildFightTimeline(SAMPLES_14232, RED_ID, BLUE_ID) as FightTimeline;
    const board = textOf(scoreboard(html({ endRound: 3, endTime: "4:34" })));
    expect(board).toContain(`Sousa ${t.red.final}`);
    expect(board).toContain(`Miranda ${t.blue.final}`);
    expect(board).toMatch(/Asalto 3 4:34/);
    expect(board).not.toMatch(/Golpes sig\. conectados|asaltos/i);
    // the mark, then the name: ● for red, ◆ for blue
    const sb = scoreboard(html());
    expect(sb).toMatch(/pfilm__sd--r[\s\S]*pfilm__mk--r[\s\S]*pfilm__nm[^>]*>Sousa/);
    expect(sb).toMatch(/pfilm__sd--b[\s\S]*pfilm__mk--b[\s\S]*pfilm__nm[^>]*>Miranda/);
  });

  it("marcador: sin acta, el reloj de la última muestra", () => {
    const board = textOf(scoreboard(html({ endRound: null, endTime: null })));
    expect(board).toMatch(/Asalto 3 5:00/);
  });

  // [reloj] 6-dic (directo-3-reloj.html option 1): while it is on, the fight page says the time LEFT
  // as /en-vivo, the TV and ESPN; with a record (or ESPN's closing 'post') it keeps the time played.
  it("marcador sin acta y en curso (última muestra 'in'): lo que QUEDA, con «quedan», como /en-vivo", () => {
    // sample 20 of 14232: R2, display_clock 1:02
    const on = html({ samples: SAMPLES_14232.slice(0, 21), endRound: null, endTime: null });
    expect(textOf(scoreboard(on))).toMatch(/Asalto 2 1:02 quedan/);
    expect(on).toMatch(/aria-label="[^"]*en el asalto 2, quedan 1:02\./);
    // the official record never says «quedan»
    expect(textOf(scoreboard(html({ endRound: 3, endTime: "4:34" })))).not.toContain("quedan");
    expect(textOf(scoreboard(html({ endRound: null, endTime: null })))).not.toContain("quedan");
  });

  // [reloj] fix 6-dic (revisión): in the break (ESPN «-») the fight page said «R2 0:00 quedan». Same
  // rule as /en-vivo: no running clock, no «quedan». [b-descanso] 7-dic: the same function as
  // /en-vivo's scoreboard (lib/live-clock.ts), so the break is «R2 Descanso», not «R2 —».
  it("marcador sin acta y en el descanso (ESPN «End R2», «-»): «Asalto 2 Descanso», sin «quedan»", () => {
    const rest = html({ samples: SAMPLES_14232.slice(0, 26), endRound: null, endTime: null }); // 25: END_OF_ROUND 2, «-»
    expect(textOf(scoreboard(rest))).toMatch(/Asalto 2 Descanso/);
    // smaller on the phone (retransmision.css), as /en-vivo's strip: «DESCANSO» is three times «1:59»
    expect(rest).toContain('class="pfilm__clk pfilm__clk--rest"');
    expect(html()).not.toContain("pfilm__clk--rest");
    expect(textOf(scoreboard(rest))).not.toContain("quedan");
    expect(rest).toMatch(/aria-label="[^"]*en el asalto 2, en el descanso\. /);
    expect(rest).not.toMatch(/aria-label="[^"]*quedan/);
  });

  // [e-ko-mitad] (the owner, 7-dic): the fight page's film shares filmClockOn: a KO frozen at
  // «End R2 · 4:15» is «Fin del R2 · esperando a ESPN», not «R2 4:15 quedan».
  it("e-ko-mitad: en directo, ESPN parado en «End R2 · 4:15»: «Fin del R2 esperando a ESPN», sin «quedan»", () => {
    const samples = SAMPLES_14232.slice(0, 21);
    samples[20] = { ...samples[20], statusName: "STATUS_END_OF_ROUND", displayClock: "4:15" };
    // Review 7-dic: a stoppage once ESPN has held it 90 s (stoppageHeld); before, the clock as before.
    const at = parseEventTimestamp(samples[20].sampledAt)!.getTime();
    const early = html({ samples, endRound: null, endTime: null, now: new Date(at + 30_000) });
    expect(textOf(scoreboard(early))).toMatch(/Asalto 2 4:15 quedan/);
    const ko = html({ samples, endRound: null, endTime: null, now: new Date(at + 90_000) });
    expect(textOf(scoreboard(ko))).toMatch(/Fin del R2 esperando a ESPN/);
    expect(textOf(scoreboard(ko))).not.toMatch(/Asalto 2|quedan|4:15/);
    expect(ko).toContain('class="pfilm__clk pfilm__clk--rest"');
    expect(ko).toMatch(/aria-label="[^"]*en el asalto 2, fin del asalto, esperando a ESPN\. /);
    // [n-20] stopped by a foul, with the same «End» held: the clock waits, nothing ended
    const pause = { reason: "eye_poke", round: 2, clock: "4:15" };
    const foul = html({ samples, endRound: null, endTime: null, now: new Date(at + 300_000), pause });
    expect(textOf(scoreboard(foul))).toMatch(/4:15 quedan/);
    // Codex review (R3): the ingest down right after the «End» (lastPass, the row's updated_at): no stoppage.
    const iso = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(".000Z", "+00");
    const down = html({ samples, endRound: null, endTime: null, now: new Date(at + 300_000), lastPass: iso(at + 10_000) });
    expect(textOf(scoreboard(down))).toMatch(/Asalto 2 4:15 quedan/);
  });

  // [e-ko-mitad] Codex review (R3, 2nd pass): getLiveFightStats drops an 'in' row older than 30 min, so
  // with the ingest down that long the page had no lastPass and «held» grew up to now again (12872's
  // false «End R2 · 4:34» turned into a stoppage). Without the row, the last pass we know is the last sample.
  it("e-ko-mitad: sin fila viva (ingesta caída > 30 min), un «End R2 · 4:34» falso no es parada; con la fila fresca, sí", () => {
    const samples = SAMPLES_14232.slice(0, 21);
    samples[20] = { ...samples[20], statusName: "STATUS_END_OF_ROUND", displayClock: "4:34" };
    const at = parseEventTimestamp(samples[20].sampledAt)!.getTime();
    const now = new Date(at + 31 * 60_000);
    const gone = html({ samples, endRound: null, endTime: null, now, lastPass: lastKnownPass(null, samples) });
    expect(textOf(scoreboard(gone))).not.toMatch(/esperando a ESPN/);
    expect(textOf(scoreboard(gone))).toMatch(/Asalto 2 4:34 quedan/);
    const iso = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(".000Z", "+00");
    const alive = html({ samples, endRound: null, endTime: null, now, lastPass: lastKnownPass(iso(now.getTime() - 10_000), samples) });
    expect(textOf(scoreboard(alive))).toMatch(/Fin del R2 esperando a ESPN/);
  });

  // Review 7-dic: at the end of the LAST round (14232's «End R3», «-», 'in', no record yet) the judges
  // decide; the header says «Fin del asalto 3 · esperando la decisión». The film said «R3 Descanso».
  it("al acabar el último asalto (End R3 de 3, «-», sin acta): «Asalto 3 —», nunca «Descanso»", () => {
    const judges = html({ samples: SAMPLES_14232.slice(0, 39), endRound: null, endTime: null }); // 38: END_OF_ROUND 3, «-»
    expect(textOf(scoreboard(judges))).toMatch(/Asalto 3 —/);
    expect(textOf(scoreboard(judges))).not.toMatch(/Descanso/i);
    expect(judges).not.toContain("pfilm__clk--rest");
    expect(judges).not.toMatch(/aria-label="[^"]*descanso/);
    expect(judges).toMatch(/aria-label="[^"]*en el asalto 3\. /);
  });

  it("barritas por asalto bajo la gráfica (directo-2-pelicula.html opción 2, sin la línea tenue)", () => {
    const out = html();
    const at = out.indexOf('class="pfilm__rb"');
    expect(out.indexOf('class="pfilm__stage air"')).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(out.indexOf('class="pfilm__leg"'));
    expect(at).toBeLessThan(out.indexOf('class="pfilm__nota"'));
    expect(out.match(/class="pfilm__rbc"/g)).toHaveLength(3);
    expect(textOf(out.slice(at))).toContain("Golpes por asalto · sig. / totales");
    expect(out).toMatch(/<b>\d+<\/b><small>\/\d+<\/small>/);
    // never the faint line of totals: the chart draws two lines
    expect(out).not.toMatch(/tot\.|no sig\./);
    expect(rbText(out)).toContain("barra llena = sig. · clara = totales");
  });

  // [b-acta] 7-dic-2026: with the official record per round (fight_stats_rounds,
  // UFCStats) the bars are the record's, the very figures of «Asalto a asalto»
  // under the film; without it, ESPN's live count as before.
  const t14232 = buildFightTimeline(SAMPLES_14232, RED_ID, BLUE_ID) as FightTimeline;
  const acta = (red: number[], blue: number[]) =>
    red.flatMap((ssl, i) => [
      { fighterId: RED_ID, round: i + 1, sigStrikesLanded: ssl },
      { fighterId: BLUE_ID, round: i + 1, sigStrikesLanded: blue[i] },
    ]);
  const rbText = (out: string) => textOf(out.slice(out.indexOf('class="pfilm__rb"'), out.indexOf('class="pfilm__nota"')));

  it("b-acta: con acta, las barras dicen las cifras del acta, sin «/totales», y la cabecera lo dice", () => {
    const out = html({ acta: acta([9, 21, 5], [12, 4, 30]) });
    expect(out.match(/class="pfilm__rbc"/g)).toHaveLength(3);
    expect(rbText(out)).toContain("Golpes significativos por asalto · acta oficial");
    expect(rbText(out)).not.toContain("sig. / totales");
    expect(out).toContain("Asalto 1: Sousa 9 golpes significativos; Miranda 12.");
    expect(out).toContain("Asalto 3: Sousa 5 golpes significativos; Miranda 30.");
    const rb = out.slice(out.indexOf('class="pfilm__rb"'), out.indexOf('class="pfilm__nota"'));
    expect(rb).not.toMatch(/<small>\/\d+<\/small>/);
    // no light bar, so no key for it
    expect(rbText(out)).not.toContain("barra llena");
  });

  it("b-acta: sin acta (lista vacía), las barras de ESPN de siempre", () => {
    const out = html({ acta: [] });
    expect(rbText(out)).toContain("Golpes por asalto · sig. / totales");
    expect(rbText(out)).not.toContain("acta oficial");
  });

  // [e-nota-acta] Ronda 3: the note speaks only when the record's sums are not ESPN's big figure
  const espn14232 = filmRoundStrikes(SAMPLES_14232, RED_ID, BLUE_ID);
  const FRASE = "Las barras por asalto son del acta oficial; las líneas y la cifra grande, de ESPN, y no siempre cuadran.";
  const nota = (out: string) => textOf(out.slice(out.indexOf('class="pfilm__nota"')));

  it("b-acta: la nota calla si el acta dice lo mismo que la línea de ESPN en cada asalto", () => {
    const igual = html({
      acta: acta(
        espn14232.map((r) => r.red.ssl),
        espn14232.map((r) => r.blue.ssl),
      ),
      beside: true,
    });
    expect(igual).toContain("acta oficial");
    expect(igual).not.toContain("Las barras por asalto son del acta oficial");
  });

  it("b-acta: la nota avisa si las barras del acta no suman la cifra grande de ESPN", () => {
    const r = t14232.red.final as number;
    const b = t14232.blue.final as number;
    const distinta = html({ acta: acta([r + 3, 0, 0], [0, b, 0]), beside: true });
    expect(nota(distinta)).toContain(FRASE);
  });

  it("e-nota-acta: con las mismas sumas y otro reparto por asalto (21254) la nota calla", () => {
    const r = t14232.red.final as number;
    const b = t14232.blue.final as number;
    // the sums are ESPN's big figure; the rounds are not ESPN's line
    const mismas = html({ acta: acta([r, 0, 0], [0, b, 0]), beside: true });
    expect(mismas).toContain("acta oficial");
    expect(nota(mismas)).not.toContain(FRASE);
  });

  it("lector de pantalla: con acta «Final del combate:»; sin acta (en curso) «Última muestra:», nunca «final»", () => {
    expect(scoreboard(html({ endRound: 3, endTime: "4:34" }))).toContain('<span class="sr-only">Final del combate: </span>');
    const live = html({ endRound: null, endTime: null });
    expect(scoreboard(live)).toContain('<span class="sr-only">Última muestra: </span>');
    expect(live).not.toMatch(/final del combate/i);
  });

  it("titular (decisión 9): el de la película vieja, idéntico y encima del marcador", () => {
    const t = buildFightTimeline(SAMPLES_14232, RED_ID, BLUE_ID) as FightTimeline;
    const h = filmHeadline("Sousa", "Miranda", t.red.final, t.blue.final);
    expect(h).not.toBeNull();
    const out = html();
    // pel-3: Sousa (red) is ahead, so the second figure is the blue corner's.
    const tit = `<p class="titular titular--b pfilm__tit">${h!.lead} <b>${h!.hi}</b> a <b class="t-blue">${h!.lo}</b></p>`;
    expect(out).toContain(tit);
    expect(out.indexOf(tit)).toBeLessThan(out.indexOf('class="pfilm__now"'));
  });

  it("sin titular cuando falta la cifra de uno (filmHeadline null), y el marcador sigue con «—»", () => {
    const out = html({ samples: ALL_KINDS, red: competitor(1, "A Uno", null), blue: competitor(99, "B Dos", null) });
    expect(out).not.toContain("titular");
    expect(textOf(scoreboard(out))).toContain("Dos —");
  });

  it("leyenda: solo lo que hubo, cuánto y de quién, en el orden de la maqueta", () => {
    const out = html({
      samples: ALL_KINDS,
      red: competitor(1, "Ana Roja", null),
      blue: competitor(2, "Bea Azul", null),
      endRound: 1,
      endTime: "4:00",
    });
    const rows = [...legend(out).matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1]));
    expect(rows).toEqual([
      "Caída: 1 de Roja",
      "Derribo: 1 de Roja",
      "Intento de sumisión: 1 de Roja",
      "Agarre: Azul sujeta 1:00 en total",
    ]);
  });

  it("leyenda: el agarre es el del acta cuando está entero, el mismo que dicen las bandas de abajo", () => {
    const grip = actaGripRounds({
      grip: [
        { round: 1, redControlSeconds: 64, blueControlSeconds: 147 },
        { round: 2, redControlSeconds: 57, blueControlSeconds: 31 },
        { round: 3, redControlSeconds: 48, blueControlSeconds: 53 },
      ],
      redName: "Zeferino Sousa",
      blueName: "Quirino Miranda",
      endRound: 3,
      endTime: "5:00",
    });
    expect(textOf(legend(html({ grip })))).toContain("Agarre: Sousa sujeta 2:49, Miranda sujeta 3:51 en total");
  });

  it("sin marcas ni agarre no hay leyenda ni marcas en el lienzo", () => {
    const plain = [
      sample(1, "5:00", {}, {}),
      sample(1, "4:00", { ssl: 5 }, { ssl: 3 }),
      sample(1, "3:00", { ssl: 9 }, { ssl: 6 }),
    ];
    const out = html({ samples: plain, red: competitor(1, "A Uno", null), blue: competitor(2, "B Dos", null) });
    expect(out).not.toContain('data-mark="');
    expect(out).not.toContain("pfilm__leg");
  });

  it("el final: con acta sale la placa y el bloque del pulso; sin acta, ni una ni otro", () => {
    const end = html({ method: "KO/TKO - Punch", winnerId: BLUE_ID, endRound: 3, endTime: "4:34" });
    expect(textOf(end)).toContain("KO, gana Miranda Asalto 3, minuto 4:34");
    expect(end).toMatch(/pfilm__cap pfilm__cap--b/);
    expect(end).toMatch(/pfilm__fin pfilm__fin--b"[^>]*>KO</);
    const live = html({ method: null, winnerId: null, endRound: null, endTime: null });
    expect(live).not.toContain("pfilm__cap");
    expect(live).not.toContain("pfilm__fin");
  });

  it("no arranca sola: el servidor pinta el final, con el botón «Ver» y la barra al final", () => {
    const out = html({ method: "U-DEC", winnerId: RED_ID });
    expect(out).toMatch(/<button type="button"[^>]*>Ver<\/button>/);
    const range = /<input[^>]*type="range"[^>]*>/.exec(out)![0];
    const attr = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(range)?.[1];
    expect(attr("value")).toBe(attr("max"));
    expect(attr("aria-valuetext")).toContain("Decisión, gana Sousa.");
    expect(out).not.toContain("pfilm__cur");
  });

  it("vocabulario de la casa: nunca «control» visible ni en el aria de la ficha", () => {
    const out = html({ samples: ALL_KINDS, red: competitor(1, "Ana Roja", null), blue: competitor(2, "Bea Azul", null) });
    expect(out).not.toMatch(/control/i);
    expect(out).toContain("Agarre: Azul sujeta 1:00 en total");
  });

  it("la nota: la de la ficha, y la frase de la corrección de ESPN en 14232 (la azul cae)", () => {
    const out = html();
    expect(out).toMatch(/<p class="pfilm__nota">[^<]*golpes significativos/);
    expect(out).toContain("ESPN rehízo la cuenta");
  });

  it("la nota: «El reparto oficial del agarre sale del acta» solo si el bloque de agarre está (beside)", () => {
    const nota = (markup: string) => /<p class="pfilm__nota">([^<]*)<\/p>/.exec(markup)?.[1] ?? "";
    expect(nota(html({ beside: true }))).toContain("El reparto oficial del agarre sale del acta.");
    const alone = nota(html({ beside: false }));
    expect(alone).toContain("golpes significativos");
    expect(alone).not.toMatch(/agarre oficial|al lado|acta/);
  });

  // [pc-pelicula] 8-dic-2026: the official grip goes INSIDE the film, as bands per round (actaGripRounds).
  it("con el agarre del acta: bandas por asalto dentro de la figura y la nota dice que sale del acta", () => {
    const grip = actaGripRounds({
      grip: [
        { round: 1, redControlSeconds: 64, blueControlSeconds: 147 },
        { round: 2, redControlSeconds: 57, blueControlSeconds: 31 },
        { round: 3, redControlSeconds: 48, blueControlSeconds: 53 },
      ],
      redName: "Diego Sousa",
      blueName: "Raul Miranda",
      endRound: 3,
      endTime: "5:00",
    });
    const out = html({ grip });
    const figure = out.slice(out.indexOf("<figure"), out.indexOf("</figure>"));
    expect(figure).toContain('data-testid="acta-grip-rounds"');
    expect(figure.match(/class="pacta__grip"/g)).toHaveLength(3);
    expect(/<p class="pfilm__nota">([^<]*)<\/p>/.exec(out)?.[1]).toContain("El reparto oficial del agarre sale del acta.");
    // without it (a fight on tonight, before UFCStats) nothing is added
    expect(html()).not.toContain("acta-grip-rounds");
    // and the house word: never «control» on screen
    expect(figure.replace(/<[^>]+>/g, " ")).not.toMatch(/control/i);
  });

  it("el lienzo se anuncia como una imagen con el resumen de la ficha", () => {
    expect(html()).toMatch(/class="pfilm__stage air" role="img" aria-label="Golpes significativos según las muestras de ESPN/);
  });

  it("sin <div> en <p>: ningún <p> de fight-film.tsx contiene FighterHeadshot", () => {
    const src = leer("src/components/fight/fight-film.tsx");
    for (const m of src.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
      expect(m[1], `un <p> con una cara dentro: ${m[0].slice(0, 60)}`).not.toMatch(/FighterHeadshot|<Face\b/);
    }
    // and in the HTML: no <div> inside any <p>
    const out = html();
    for (const m of out.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) expect(m[1]).not.toMatch(/<div\b/);
  });
});

describe("page.tsx · la banda #pelicula pinta FightFilm", () => {
  const page = leer("src/app/fights/[id]/page.tsx");

  it("la ficha llama a <FightFilm con los datos del combate y el agarre del acta dentro", () => {
    const band = page.slice(page.indexOf('id="pelicula"'), page.indexOf("<RoundByRound"));
    expect(band).toContain("<FightFilm");
    expect(band).not.toContain("<FightTimeline");
    for (const prop of [
      "samples={filmSamples}",
      "red={fight.red}",
      "blue={fight.blue}",
      "scheduledRounds={fight.scheduledRounds}",
      "weightClass={fight.weightClass}",
      "endRound={fight.endRound}",
      "endTime={fight.endTime}",
      // [crece-6] how the film ends
      "method={fight.method}",
      "winnerId={fight.winnerId}",
      // [pc-pelicula] the grip goes inside the film as bands, no block beside it any more
      "grip={filmGrip}",
      // [b-acta] the record per round the page already reads for «Asalto a asalto»
      "acta={roundStats}",
      // [e-ko-mitad] without the live row (dropped after 30 min), the last sample caps «held»
      "lastPass={isUpcoming ? lastKnownPass(live?.updatedAt ?? null, filmSamples) : null}",
    ]) {
      expect(band, prop).toContain(prop);
    }
  });

  it("cancelada: sin película ni agarre (la condición de la banda no cambia)", () => {
    expect(page).toMatch(/const hasFilm =\s*!isCancelled && buildFightTimeline\(filmSamples, fight\.red\.id, fight\.blue\.id\) != null/);
    expect(page).toMatch(/const hasGrip =\s*!isCancelled/);
  });
});
