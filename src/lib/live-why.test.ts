import { describe, expect, it } from "vitest";

import { EN_VIVO_FIXTURE_FOCUS, enVivoFixtureModel, enVivoFixtureSnapshot } from "@/lib/__fixtures__/en-vivo-estados";
import { modelWhy, modelWhyFor, type WhySeg } from "@/lib/live-why";

// [t6-4] Mejora 1, option 1 of maqueta-t6-4-directo-4-mejoras.html: «Por qué el
// modelo va con X», up to three lines, all in his favour ([n-18]). The
// sentences are factorSentence's (lib/forecast-board.ts) over the factors frozen
// before the night (fight_forecasts.detail → topFeatures), never /api/predict.
// The case is the 1105's main event, Adesanya (red, 7090) vs. Kopylov (blue,
// 6271), with its real frozen topFeatures (modelo_22315.json).

const BOUT = { red: { id: 7090, name: "Israel Adesanya" }, blue: { id: 6271, name: "Roman Kopylov" } };
const FACTORS = [
  { name: "age_diff", value: 2.78, fighterId: 6271, weight: 0.31 },
  { name: "sig_strikes_landed_per_fight_diff", value: 16.26, fighterId: 7090, weight: 0.22 },
  { name: "sig_strike_defense_diff", value: 0.04, fighterId: 6271, weight: 0.2 }, // no sentence written: skipped
  { name: "wins_last_5_diff", value: -2, fighterId: 6271, weight: 0.15 },
  { name: "takedowns_landed_per_fight_diff", value: -0.79, fighterId: 6271, weight: 0.1 },
];
const FORECAST = { fightId: 22315, redId: 7090, blueId: 6271, pRed: 0.4287, why: FACTORS };
const plain = (segs: WhySeg[]) => segs.map((s) => (typeof s === "string" ? s : s.b)).join("");

describe("modelWhy: por qué el modelo va con alguien", () => {
  it("el estelar de la 1105: va con Kopylov, y solo con lo que pesa a su favor; la de la defensa (sin frase) se salta", () => {
    const why = modelWhy(FORECAST, BOUT);
    expect(why?.pick).toEqual({ side: "blue", name: "Kopylov" });
    expect(why?.lines.map((l) => [l.side, plain(l.segs)])).toEqual([
      ["blue", "Kopylov es unos 3 años más joven."],
      ["blue", "Kopylov ha ganado 2 peleas más de sus últimas 5."],
      ["blue", "Kopylov mete 0,8 derribos más por pelea."],
    ]);
  });

  // [n-18] The owner, 12-dic: «Por qué el modelo va con Elliott» listed «Wellmaker es unos 6
  // años más joven», a reason for the rival with nothing saying so.
  it("[n-18] una razón a favor del rival no sale, y la siguiente a favor entra en su sitio", () => {
    const why = modelWhy(
      {
        ...FORECAST,
        why: [
          { name: "age_diff", value: -6, fighterId: 7090, weight: 0.4 },
          { name: "total_prior_fights_diff", value: -14, fighterId: 6271, weight: 0.3 },
          { name: "reach_cm_diff", value: 5, fighterId: 7090, weight: 0.2 },
          { name: "wins_last_5_diff", value: -2, fighterId: 6271, weight: 0.1 },
          { name: "height_cm_diff", value: -3, fighterId: 6271, weight: 0.05 },
        ],
      },
      BOUT,
    );
    expect(why?.lines.map((l) => plain(l.segs))).toEqual([
      "Kopylov lleva 14 peleas más en la UFC.",
      "Kopylov ha ganado 2 peleas más de sus últimas 5.",
      "Kopylov le saca 3 cm de altura.",
    ]);
  });

  it("[n-18] si todo lo que tiene frase favorece al rival, no hay bloque", () => {
    expect(modelWhy({ ...FORECAST, why: [FACTORS[1], FACTORS[2]] }, BOUT)).toBeNull();
  });

  // The model may read a figure the other way round (more strikes landed pushing towards the one
  // who lands fewer): the sentence would still praise the rival under «va con Kopylov».
  it("[n-18] una frase que habla del rival tampoco sale aunque el factor empuje hacia el elegido", () => {
    const odd = { name: "sig_strikes_landed_per_fight_diff", value: 16.26, fighterId: 6271, weight: 0.5 };
    expect(modelWhy({ ...FORECAST, why: [odd] }, BOUT)).toBeNull();
    expect(modelWhy({ ...FORECAST, why: [odd, FACTORS[0]] }, BOUT)?.lines.map((l) => plain(l.segs))).toEqual([
      "Kopylov es unos 3 años más joven.",
    ]);
  });

  it("el nombre va en negrita (el de la frase, por apellido)", () => {
    expect(modelWhy(FORECAST, BOUT)?.lines[0].segs).toEqual([{ b: "Kopylov" }, " es unos 3 años más joven."]);
  });

  it("esquinas cambiadas desde el congelado: los nombres y el lado siguen a cada luchador", () => {
    const today = { red: BOUT.blue, blue: BOUT.red };
    const why = modelWhy(FORECAST, today);
    expect(why?.pick).toEqual({ side: "red", name: "Kopylov" });
    expect(why?.lines.map((l) => [l.side, plain(l.segs)])[0]).toEqual(["red", "Kopylov es unos 3 años más joven."]);
    expect(why?.lines.map((l) => l.side)).toEqual(["red", "red", "red"]);
  });

  it("sin factores, con frases que no salen, a la par o con otra pareja: nada", () => {
    expect(modelWhy({ ...FORECAST, why: [] }, BOUT)).toBeNull();
    expect(modelWhy({ ...FORECAST, why: [FACTORS[2]] }, BOUT)).toBeNull();
    expect(modelWhy({ ...FORECAST, pRed: 0.5 }, BOUT)).toBeNull();
    expect(modelWhy(FORECAST, { red: { id: 1, name: "A B" }, blue: BOUT.blue })).toBeNull();
    expect(modelWhy(null, BOUT)).toBeNull();
    expect(modelWhy({ ...FORECAST, why: undefined }, BOUT)).toBeNull();
  });

  it("como mucho tres líneas", () => {
    const many = [
      ...FACTORS,
      { name: "reach_cm_diff", value: -5, fighterId: 6271, weight: 0.05 },
    ];
    expect(modelWhy({ ...FORECAST, why: many }, BOUT)?.lines).toHaveLength(3);
  });
});

// The canned night (EN_VIVO_FIXTURE): the focus and the next fight of «entre»
// carry frozen factors, so the e2e can see the «why» in combate and in entre.

describe("modelWhy sobre la noche enlatada", () => {
  const bouts = enVivoFixtureSnapshot("combate", new Date("2026-12-12T20:00:00Z")).event?.bouts ?? [];
  const model = enVivoFixtureModel(bouts);
  const at = (id: number) => modelWhy(model.find((f) => f.fightId === id), bouts.find((b) => b.fightId === id)!);

  it("el foco (Topuria-Luna): va con Luna, dos frases a su favor, sin la de la defensa", () => {
    const why = at(EN_VIVO_FIXTURE_FOCUS);
    expect(why?.pick.name).toBe("Luna");
    expect(why?.lines.map((l) => [l.side, plain(l.segs)])).toEqual([
      ["blue", "Luna es unos 3 años más joven."],
      ["blue", "Luna le saca 8 cm de alcance."],
    ]);
  });

  it("el siguiente de «entre» (Cannonier-Aliskerov): va con Cannonier", () => {
    expect(at(18721)?.pick.name).toBe("Cannonier");
    expect(at(18721)?.lines.map((l) => plain(l.segs))).toEqual([
      "Cannonier lleva 14 peleas más en la UFC.",
      "Cannonier conecta unos 9 golpes más por pelea.",
    ]);
  });
});

// Review 8-dic: the bar «Casas y modelo» reconciles a «pareja barajada» (lib/
// model-tally.ts alignForecastRows: a forecast frozen under another fight id of
// the night); the why must take the SAME forecast, or the bar shows the model
// and its why goes missing.
describe("modelWhyFor: el porqué sale del mismo pronóstico que la barra", () => {
  const OTHER = { red: { id: 501, name: "Ana Roja" }, blue: { id: 502, name: "Bea Azul" } };
  const rows = [
    { bout: { fightId: 22315, ...BOUT }, outcome: null },
    { bout: { fightId: 22316, ...OTHER }, outcome: null },
  ];

  it("pareja barajada: el pronóstico de Adesanya-Kopylov, congelado bajo el id del otro combate, sigue dando su porqué", () => {
    const shuffled = [
      { ...FORECAST, fightId: 22316 },
      { fightId: 22315, redId: 501, blueId: 502, pRed: 0.6, why: FACTORS },
    ];
    const why = modelWhyFor(rows, shuffled, { fightId: 22315, ...BOUT });
    expect(why?.pick).toEqual({ side: "blue", name: "Kopylov" });
    expect(why?.lines[0].segs).toEqual([{ b: "Kopylov" }, " es unos 3 años más joven."]);
  });

  it("sin pronóstico para la pareja: nada", () => {
    expect(modelWhyFor(rows, [{ ...FORECAST, redId: 1, blueId: 2 }], { fightId: 22315, ...BOUT })).toBeNull();
    expect(modelWhyFor(rows, [], { fightId: 22315, ...BOUT })).toBeNull();
  });
});
