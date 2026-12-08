import { formatCount } from "@/lib/format";
import { pct, zoneShares, type SilZoneKey } from "@/lib/strike-silhouette-view";
import type { FighterStrikeBreakdown } from "@/lib/types";

// «Dónde pegó» · hueco 6 of the fight template (d-11; mock-up option A,
// maqueta-combate/opcion-a.html): two figures face to face with hot spots per
// zone and the three positions in plates. What the band WRITES and draws, pure
// so the rules have tests (fight-silhouette-view.test.ts).
//
// Two modes, same layout:
// - "fight": a finished fight, fight_stats of THAT fight. Each body carries the
//   RIVAL's strikes (counts), in the rival's colour.
// - "career": an upcoming bout and /enfrentamiento. Each (neutral) body carries
//   ITS OWN career split (shares): where he usually hits, not one on the other.
// Nothing is invented: every figure is a count from fight_stats or a share of
// it (zoneShares: whole percentages summing to 100). Neither side with a zone →
// null and the page draws no band.

export type FightSilMode = "fight" | "career";
export type Corner = "red" | "blue";

export type FightSilCorner = {
  name: string;
  /**
   * null = NOT MEASURED (the record has no row for this corner: review of
   * 8-dic-2026, finding 8). Never read as zero: it says «Sin datos de golpeo».
   * A zero is kept for a measurement.
   */
  strikes: FighterStrikeBreakdown | null;
  /** career mode: UFC fights with stats behind the totals; null = unknown. */
  fights?: number | null;
};

export type FightSilInput =
  | { mode: "fight"; red: FightSilCorner; blue: FightSilCorner }
  | { mode: "career"; red: FightSilCorner; blue: FightSilCorner; metBefore?: boolean | null };

/** A piece of the small line: plain text or a bold figure. */
export type SilSeg = string | { b: string };

export type FightSilZoneRow = {
  key: SilZoneKey;
  label: string;
  share: string;
  /** The bar's width, «45%». */
  width: string;
  note: string;
};

export type FightSilColumn = {
  corner: Corner;
  total: string;
  caption: string;
  /** null: nothing landed by zone (the column says `empty`). */
  zones: FightSilZoneRow[] | null;
  empty: string;
};

export type FightSilSpot = {
  key: SilZoneKey;
  /** Vertical centre of the zone on the figure, % of its box. */
  y: number;
  /** Diameter of the hot spot, % of the figure's width; null = nothing landed there. */
  size: number | null;
  pin: string;
};

export type FightSilFigure = {
  /** The body's corner (its tint). */
  body: Corner;
  /** The colour of the hot spots: whose strikes they are. */
  heat: Corner;
  /** career: grey bodies, the colour is only in the spots. */
  neutral: boolean;
  caption: string;
  spots: FightSilSpot[];
};

export type FightSilPositionSide = { value: string; note: string };
export type FightSilPosition = {
  key: "distance" | "clinch" | "ground";
  label: string;
  red: FightSilPositionSide;
  blue: FightSilPositionSide;
};

export type FightSilView = {
  mode: FightSilMode;
  title: string;
  headline: { lead: string; figure: string; rest: string; tone: Corner; small: SilSeg[] };
  ariaLabel: string;
  columns: [FightSilColumn, FightSilColumn];
  figures: [FightSilFigure, FightSilFigure];
  legend: { tone: Corner | null; text: string }[];
  positions: FightSilPosition[];
};

const ZONES: { key: SilZoneKey; label: string; to: string; the: string; where: string; y: number }[] = [
  { key: "head", label: "Cabeza", to: "a la cabeza", the: "la cabeza", where: "arriba", y: 7.5 },
  { key: "body", label: "Cuerpo", to: "al cuerpo", the: "el cuerpo", where: "al cuerpo", y: 33 },
  { key: "leg", label: "Piernas", to: "a las piernas", the: "las piernas", where: "abajo", y: 76 },
];

const POSITIONS = [
  { key: "distance", fight: "A distancia", career: "A distancia · acierto" },
  { key: "clinch", fight: "Agarrados (clinch)", career: "Agarrados · acierto" },
  { key: "ground", fight: "En el suelo", career: "En el suelo · acierto" },
] as const;

// Below this gap (in points) two career splits read as the same one.
const SAME_SPLIT = 5;

/** The short name of a line: everything but the first name («Charles Oliveira» → «Oliveira»). */
function short(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : name.trim();
}

const ZERO_STAT = { landed: 0, attempted: 0 };
const ZERO: FighterStrikeBreakdown = {
  head: ZERO_STAT,
  body: ZERO_STAT,
  leg: ZERO_STAT,
  distance: ZERO_STAT,
  clinch: ZERO_STAT,
  ground: ZERO_STAT,
  totalLanded: 0,
};
/** A corner's strikes for the sums; an unmeasured one counts as nothing to draw (never as «0» in words). */
const strikesOf = (side: FightSilCorner): FighterStrikeBreakdown => side.strikes ?? ZERO;
const NO_DATA = "Sin datos de golpeo";

const landed = (s: FighterStrikeBreakdown) => s.head.landed + s.body.landed + s.leg.landed;
const zoneAttempts = (s: FighterStrikeBreakdown) => s.head.attempted + s.body.attempted + s.leg.attempted;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * The hot spot's diameter for a zone at `ratio` of the figure's biggest one:
 * 108 % for the biggest, shrinking on a 0.75 curve to a 48 % floor, so a small
 * zone still reads as a dot (the sizes measured in the mock-up).
 */
export function heatSize(ratio: number): number {
  const r = Math.min(1, Math.max(0, ratio));
  return Math.round(48 + 60 * Math.pow(r, 0.75));
}

/** The zone with most strikes landed; ties go to the zone order. */
function topZone(s: FighterStrikeBreakdown) {
  return ZONES.reduce((best, zone) => (s[zone.key].landed > s[best.key].landed ? zone : best), ZONES[0]);
}

function column(mode: FightSilMode, corner: Corner, side: FightSilCorner): FightSilColumn {
  const name = short(side.name);
  if (side.strikes == null) {
    return { corner, total: "—", caption: `golpes de ${name}`, zones: null, empty: NO_DATA };
  }
  const strikes = side.strikes;
  const total = landed(strikes);
  const shares = zoneShares(strikes);
  let caption: string;
  if (mode === "fight") {
    caption = total === 1 ? `golpe de ${name} que entró` : `golpes de ${name} que entraron`;
  } else {
    const fights = side.fights;
    const where = fights == null ? "en la UFC" : `en ${formatCount(fights)} ${plural(fights, "pelea", "peleas")}`;
    caption = `${plural(total, "golpe conectado", "golpes conectados")} por ${name} ${where}`;
  }
  return {
    corner,
    total: formatCount(total),
    caption,
    zones: shares
      ? ZONES.map((zone) => {
          const stat = strikes[zone.key];
          return {
            key: zone.key,
            label: zone.label,
            share: pct(shares[zone.key]),
            width: `${shares[zone.key]}%`,
            note:
              mode === "fight"
                ? `${formatCount(stat.landed)} de ${formatCount(stat.attempted)} lanzados`
                : `${formatCount(stat.landed)} ${plural(stat.landed, "golpe", "golpes")}`,
          };
        })
      : null,
    empty: mode === "fight" ? "No conectó ningún golpe significativo." : "Sin golpes por zona en sus peleas de la UFC.",
  };
}

/** The spots one side's strikes leave on a body: counts (fight) or shares (career). */
function spots(mode: FightSilMode, s: FighterStrikeBreakdown | null): FightSilSpot[] {
  if (s == null) return [];
  const shares = zoneShares(s);
  if (!shares) return [];
  const max = Math.max(...ZONES.map((zone) => s[zone.key].landed));
  return ZONES.map((zone) => {
    const n = s[zone.key].landed;
    return {
      key: zone.key,
      y: zone.y,
      size: n > 0 ? heatSize(n / max) : null,
      pin: mode === "fight" ? formatCount(n) : pct(shares[zone.key]),
    };
  });
}

function positionSide(mode: FightSilMode, s: FighterStrikeBreakdown | null, key: FightSilPosition["key"]): FightSilPositionSide {
  if (s == null) return { value: "—", note: "sin datos" };
  const { landed: l, attempted: a } = s[key];
  if (mode === "fight") {
    return { value: formatCount(l), note: a > 0 ? `de ${formatCount(a)}` : "sin intentos" };
  }
  return a > 0
    ? { value: pct(Math.round((l / a) * 100)), note: `${formatCount(l)} de ${formatCount(a)}` }
    : { value: "—", note: "sin intentos" };
}

/** The one who leads: a measured corner over an unmeasured one; else who landed more (a tie: red). */
function blueLeadsFight(red: FightSilCorner, blue: FightSilCorner): boolean {
  if (red.strikes == null || blue.strikes == null) return red.strikes == null && blue.strikes != null;
  return landed(blue.strikes) > landed(red.strikes);
}

function fightHeadline(red: FightSilCorner, blue: FightSilCorner): FightSilView["headline"] {
  const blueLeads = blueLeadsFight(red, blue);
  const [lead, other] = blueLeads ? [blue, red] : [red, blue];
  const ls = strikesOf(lead);
  const zone = topZone(ls);
  const total = landed(ls);
  const n = ls[zone.key].landed;

  const o = short(other.name);
  let small: SilSeg[];
  if (other.strikes == null) {
    small = [`${o}: sin datos de golpeo.`];
  } else if (landed(other.strikes) <= 0) {
    const tried = Math.max(zoneAttempts(other.strikes), other.strikes.distance.attempted + other.strikes.clinch.attempted + other.strikes.ground.attempted);
    small =
      tried > 0
        ? [`${o} no conectó ninguno de los `, { b: formatCount(tried) }, " que lanzó."]
        : [`${o} no conectó ningún golpe significativo.`];
  } else {
    const oTotal = landed(other.strikes);
    const oz = topZone(other.strikes);
    const on = other.strikes[oz.key].landed;
    const count = { b: `${formatCount(on)} de sus ${formatCount(oTotal)}` };
    small =
      oz.key === zone.key
        ? [`${o} también fue ${oz.to}: `, count, " golpes."]
        : [`${o} buscó ${oz.the}: `, count, ` golpes fueron ${oz.where}.`];
  }

  return {
    lead: `${short(lead.name)} fue ${zone.to}:`,
    figure: formatCount(n),
    rest: total === 1 ? "golpe: el único que conectó" : `de sus ${formatCount(total)} golpes`,
    tone: blueLeads ? "blue" : "red",
    small,
  };
}

function careerHeadline(red: FightSilCorner, blue: FightSilCorner): FightSilView["headline"] {
  const rs = zoneShares(strikesOf(red));
  const bs = zoneShares(strikesOf(blue));
  const top = (s: NonNullable<typeof rs>) => Math.max(s.head, s.body, s.leg);
  // The biggest single share of either; a tie goes to the red corner.
  const blueLeads = bs !== null && (rs === null || top(bs) > top(rs));
  const [lead, other] = blueLeads ? [blue, red] : [red, blue];
  const ls = (blueLeads ? bs : rs)!;
  const os = blueLeads ? rs : bs;
  const best = top(ls);
  const zone = ZONES.find((z) => ls[z.key] === best)!;

  const o = short(other.name);
  const small: SilSeg[] = [];
  if (!os) {
    small.push(`${o}: sin golpes por zona en sus peleas de la UFC.`);
  } else {
    const gaps = ZONES.map((z) => ({ ...z, gap: os[z.key] - ls[z.key] })).sort((a, b) => b.gap - a.gap);
    const g = gaps[0];
    if (g.gap >= SAME_SPLIT) {
      small.push(`${o} castiga más ${g.the} (`, { b: pct(os[g.key]) }, ").");
    } else {
      const oz = ZONES.find((z) => os[z.key] === top(os))!;
      small.push(`${o} reparte casi igual: `, { b: pct(os[oz.key]) }, ` ${oz.to}.`);
    }
    if (red.fights != null && blue.fights != null) {
      const tail = ` Cuentan todas sus peleas en la UFC con estadísticas: ${formatCount(red.fights)} de ${short(red.name)} y ${formatCount(blue.fights)} de ${short(blue.name)}.`;
      small[small.length - 1] = `${small[small.length - 1] as string}${tail}`;
    }
  }

  return {
    lead: `${short(lead.name)} va a por ${zone.the}:`,
    figure: pct(best),
    rest: "de sus golpes",
    tone: blueLeads ? "blue" : "red",
    small,
  };
}

function fightAria(red: FightSilCorner, blue: FightSilCorner): string {
  const blueLeads = blueLeadsFight(red, blue);
  const [lead, other] = blueLeads ? [blue, red] : [red, blue];
  // «17 golpes a la cabeza, 3 al cuerpo y 1 a las piernas»: the noun only once, after the first count.
  const split = (s: FighterStrikeBreakdown, noun = false) => {
    const first = noun ? ` ${plural(s.head.landed, "golpe", "golpes")}` : "";
    return `${formatCount(s.head.landed)}${first} ${ZONES[0].to}, ${formatCount(s.body.landed)} ${ZONES[1].to} y ${formatCount(s.leg.landed)} ${ZONES[2].to}`;
  };
  const first = `${short(lead.name)} conectó ${split(strikesOf(lead), true)}`;
  const second =
    other.strikes == null
      ? `${short(other.name)}, sin datos de golpeo`
      : landed(other.strikes) > 0
        ? `${short(other.name)}, ${split(other.strikes)}`
        : `${short(other.name)} no conectó ninguno`;
  return `${first}; ${second}`;
}

function careerAria(red: FightSilCorner, blue: FightSilCorner): string {
  const split = (s: FighterStrikeBreakdown) => {
    const sh = zoneShares(s);
    return sh ? `${pct(sh.head)} cabeza, ${pct(sh.body)} cuerpo y ${pct(sh.leg)} piernas` : null;
  };
  const r = split(strikesOf(red));
  const b = split(strikesOf(blue));
  const first = r ? `${short(red.name)} reparte sus golpes ${r}` : `${short(red.name)}, sin datos`;
  return `${first}; ${short(blue.name)}, ${b ?? "sin datos"}`;
}

export function buildFightSilhouette(input: FightSilInput): FightSilView | null {
  const { mode, red, blue } = input;
  if (!zoneShares(strikesOf(red)) && !zoneShares(strikesOf(blue))) return null;
  const R = short(red.name);
  const B = short(blue.name);
  const fight = mode === "fight";

  const figures: [FightSilFigure, FightSilFigure] = fight
    ? [
        { body: "red", heat: "blue", neutral: false, caption: R, spots: spots(mode, blue.strikes) },
        { body: "blue", heat: "red", neutral: false, caption: B, spots: spots(mode, red.strikes) },
      ]
    : [
        { body: "red", heat: "red", neutral: true, caption: `Así pega ${R}`, spots: spots(mode, red.strikes) },
        { body: "blue", heat: "blue", neutral: true, caption: `Así pega ${B}`, spots: spots(mode, blue.strikes) },
      ];

  const legend: FightSilView["legend"] = fight
    ? [
        { tone: "blue", text: `Puntos azules: golpes de ${B} sobre ${R}` },
        { tone: "red", text: `Puntos rojos: golpes de ${R} sobre ${B}` },
        { tone: null, text: "Cuanto más grande y brillante, más golpes en esa zona" },
      ]
    : [
        { tone: "red", text: `Cuerpo de la izquierda: adónde suele pegar ${R}` },
        { tone: "blue", text: `Cuerpo de la derecha: adónde suele pegar ${B}` },
        {
          tone: null,
          text:
            input.mode === "career" && input.metBefore === false
              ? "Aún no se han enfrentado: es el reparto de toda su carrera, no golpes de uno al otro"
              : "Es el reparto de toda su carrera, no golpes de uno al otro",
        },
      ];

  const anyPosition = POSITIONS.some(({ key }) => strikesOf(red)[key].attempted > 0 || strikesOf(blue)[key].attempted > 0);

  return {
    mode,
    title: fight ? "Dónde pegó" : "Dónde pega cada uno",
    headline: fight ? fightHeadline(red, blue) : careerHeadline(red, blue),
    ariaLabel: fight ? fightAria(red, blue) : careerAria(red, blue),
    columns: [column(mode, "red", red), column(mode, "blue", blue)],
    figures,
    legend,
    positions: anyPosition
      ? POSITIONS.map(({ key, fight: fl, career }) => ({
          key,
          label: fight ? fl : career,
          red: positionSide(mode, red.strikes, key),
          blue: positionSide(mode, blue.strikes, key),
        }))
      : [],
  };
}
