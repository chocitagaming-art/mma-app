// Radar de habilidades (pentágono 5 ejes) del tale-of-the-tape. Helpers puros
// de geometría y tipos, sin dependencias de Next/DB para poder testearlos
// aislados (mismo patrón que svg-donut.ts / division-history.ts).

export type SkillAxes = {
  striking: number;
  grappling: number;
  defense: number;
  experience: number;
  cardio: number;
};

// Orden fijo de los ejes en el pentágono (índice 0 arriba, sentido horario).
// d-4 (3-dic-2026): «Striking» pasa a «Golpeo», como en la maqueta nueva
// (final/pelea.html §17); «Grappling» se queda en inglés (término MMA de uso
// corriente).
export const SKILL_AXES: { key: keyof SkillAxes; label: string }[] = [
  { key: "striking", label: "Golpeo" },
  { key: "grappling", label: "Grappling" },
  { key: "defense", label: "Defensa" },
  { key: "experience", label: "Experiencia" },
  { key: "cardio", label: "Cardio" },
];

export type FightSkillRadar = {
  red: SkillAxes | null;
  blue: SkillAxes | null;
  // Etiqueta en español de la división de referencia de los percentiles
  // (null si ningún luchador tiene datos).
  divisionLabel: string | null;
};

// Slug canónico de división -> etiqueta en español (las mismas divisiones que
// normaliza la query de percentiles; ver queries/skill-radar.ts).
export const SKILL_DIVISION_LABELS: Record<string, string> = {
  strawweight: "Peso paja",
  flyweight: "Peso mosca",
  bantamweight: "Peso gallo",
  featherweight: "Peso pluma",
  lightweight: "Peso ligero",
  welterweight: "Peso wélter",
  middleweight: "Peso medio",
  "light-heavyweight": "Peso semipesado",
  heavyweight: "Peso pesado",
  "womens-strawweight": "Peso paja femenino",
  "womens-flyweight": "Peso mosca femenino",
  "womens-bantamweight": "Peso gallo femenino",
  "womens-featherweight": "Peso pluma femenino",
};

export type SkillRadarEntry = {
  fighterId: number;
  division: string;
  axes: SkillAxes;
};

// Punto de un valor 0-100 sobre el eje `index` de un radar de `total` ejes.
// El eje 0 apunta hacia arriba (-90°) y el resto sigue en sentido horario.
export function radarPoint(
  index: number,
  total: number,
  value: number,
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / total;
  const r = (radius * clampValue(value)) / 100;
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

// Punto sobre el eje `index` a un radio ABSOLUTO en px, SIN clamp: para
// etiquetas y radios de la rejilla que viven fuera del pentágono de valores.
export function radarAxisPoint(
  index: number,
  total: number,
  cx: number,
  cy: number,
  r: number,
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / total;
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

// Atributo `points` del <polygon> de una serie completa.
export function radarPolygonPoints(
  values: number[],
  cx: number,
  cy: number,
  radius: number,
): string {
  return values
    .map((value, index) => {
      const { x, y } = radarPoint(index, values.length, value, cx, cy, radius);
      return `${round2(x)},${round2(y)}`;
    })
    .join(" ");
}

// Valores fuera de 0-100 (datos corruptos) se acotan para no romper el dibujo.
export function clampValue(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// Une las entradas cacheadas de percentiles con las dos esquinas de la pelea.
// Esquina TBD (id null) o luchador sin entrada (menos de 3 peleas cronometradas,
// división no mapeable) -> null en ese lado.
export function buildFightRadar(
  entries: SkillRadarEntry[],
  redId: number | null,
  blueId: number | null,
): FightSkillRadar {
  const byId = new Map(entries.map((entry) => [entry.fighterId, entry]));
  const red = redId != null ? (byId.get(redId) ?? null) : null;
  const blue = blueId != null ? (byId.get(blueId) ?? null) : null;

  // Cada luchador puntúa contra SU división (la de su última pelea): la
  // etiqueta única solo es veraz si todos los lados con datos coinciden; si
  // difieren (subida de división, catchweight) la UI cae a "su división".
  const division =
    red && blue
      ? red.division === blue.division
        ? red.division
        : null
      : (red?.division ?? blue?.division ?? null);

  return {
    red: red?.axes ?? null,
    blue: blue?.axes ?? null,
    divisionLabel: division ? (SKILL_DIVISION_LABELS[division] ?? null) : null,
  };
}

// ---------------------------------------------------------------------------
// d-4 · the new radar (final/pelea.html §17, retransmision.css §17 .rdr).
// The view model of the whole .rdr block: the chart and the mirrored table are
// both drawn from `RadarView.axes`, so they can never disagree.
// ---------------------------------------------------------------------------

/** Geometry of the mock-up's drawRadar (viewBox 560×430). */
export const RADAR_GEOMETRY = {
  width: 560,
  height: 430,
  cx: 280,
  cy: 231,
  radius: 148,
  labelRadius: 170,
  hitRadius: 218,
} as const;

/** Rings of the web (25/50/75/100) and the two that carry a figure. */
export const RADAR_RINGS = [25, 50, 75, 100] as const;
export const RADAR_RING_TICKS = [50, 100] as const;

/** Up to this many points apart, an axis reads «Parejos» (mock-up: 84-82, 66-65). */
export const PARITY_GAP = 3;

type Point = { x: number; y: number };

function axisAngle(index: number, total: number): number {
  return -Math.PI / 2 + (2 * Math.PI * index) / total;
}

/** A percentile ready to show: rounded and clamped; anything that is not a number is a missing axis. */
export function radarAxisValue(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(clampValue(value));
}

/**
 * Index of the axis with the biggest gap between the corners, or null when
 * there is nothing to single out: a side missing, every axis tied or within
 * PARITY_GAP. Ties between gaps go to the first axis (the mock-up's rule).
 */
export function biggestGapIndex(
  red: (number | null)[] | null,
  blue: (number | null)[] | null,
): number | null {
  if (!red || !blue) return null;
  let best: number | null = null;
  let bestGap = PARITY_GAP;
  red.forEach((r, i) => {
    const b = blue[i];
    if (r == null || b == null) return;
    const gap = Math.abs(r - b);
    if (gap > bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}

/** The small line under an axis name: «Parejos» or «+N Apellido»; null without both figures. */
export function axisGapNote(
  red: number | null,
  blue: number | null,
  redShort: string,
  blueShort: string,
): string | null {
  if (red == null || blue == null) return null;
  const gap = red - blue;
  if (Math.abs(gap) <= PARITY_GAP) return "Parejos";
  return `+${Math.abs(gap)} ${gap > 0 ? redShort : blueShort}`;
}

/** Vertex of a 0-100 value on an axis of the chart (a missing value sits at the centre). */
export function radarVertex(index: number, total: number, value: number | null): Point {
  const { cx, cy, radius } = RADAR_GEOMETRY;
  return radarPoint(index, total, value ?? 0, cx, cy, radius);
}

/** `points` of one corner's shape on the chart. */
export function radarShapePoints(values: (number | null)[]): string {
  const { cx, cy, radius } = RADAR_GEOMETRY;
  return radarPolygonPoints(
    values.map((value) => value ?? 0),
    cx,
    cy,
    radius,
  );
}

/** `points` of a ring of the web at `level` (0-100). */
export function radarRingPoints(level: number, total: number): string {
  return radarShapePoints(Array.from({ length: total }, () => level));
}

/** The figure of a ring, on the bisector between the first two axes, where no vertex can land. */
export function radarRingTick(level: number, total: number): Point {
  const { cx, cy, radius } = RADAR_GEOMETRY;
  const angle = -Math.PI / 2 + Math.PI / total;
  const d = ((radius * level) / 100) * Math.cos(Math.PI / total) - 6;
  return { x: round2(cx + Math.cos(angle) * d), y: round2(cy + Math.sin(angle) * d + 6) };
}

/** Where an axis label goes: the name over the two values, anchored by side. */
export function radarLabelLayout(
  index: number,
  total: number,
): { x: number; yName: number; yValue: number; anchor: "start" | "middle" | "end" } {
  const { cx, cy, labelRadius } = RADAR_GEOMETRY;
  const c = Math.cos(axisAngle(index, total));
  const s = Math.sin(axisAngle(index, total));
  const x = cx + c * labelRadius;
  const y = cy + s * labelRadius;
  const anchor = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end";
  const yName = s < -0.9 ? y - 34 : s < 0 ? y - 4 : y + 16;
  return { x: round2(x), yName: round2(yName), yValue: round2(yName + 27), anchor };
}

/** The wedge that lets the pointer light one axis from the chart. */
export function radarHitWedge(index: number, total: number): string {
  const { cx, cy, hitRadius } = RADAR_GEOMETRY;
  const a = axisAngle(index, total);
  const d = Math.PI / total;
  return [
    [cx, cy],
    [cx + Math.cos(a - d) * hitRadius, cy + Math.sin(a - d) * hitRadius],
    [cx + Math.cos(a) * hitRadius, cy + Math.sin(a) * hitRadius],
    [cx + Math.cos(a + d) * hitRadius, cy + Math.sin(a + d) * hitRadius],
  ]
    .map(([x, y]) => `${round2(x)},${round2(y)}`)
    .join(" ");
}

/** A blue vertex: a diamond, so the corners read without colour (red = circle). */
export function diamondPoints(x: number, y: number, size = 8): string {
  return [
    [x, y - size],
    [x + size, y],
    [x, y + size],
    [x - size, y],
  ]
    .map(([px, py]) => `${round2(px)},${round2(py)}`)
    .join(" ");
}

/**
 * First guess of the ink plate behind the biggest-gap label (20px uppercase,
 * narrow). The client measures the real box with getBBox once the fonts are
 * in; this keeps server and first client render identical and close enough.
 */
export function estimateLabelPlate(
  label: string,
  x: number,
  y: number,
  anchor: "start" | "middle" | "end",
): { x: number; y: number; width: number; height: number } {
  const textWidth = label.length * 13;
  const left = anchor === "start" ? x : anchor === "middle" ? x - textWidth / 2 : x - textWidth;
  return { x: round2(left - 7), y: round2(y - 18), width: round2(textWidth + 14), height: 25 };
}

export type RadarCornerName = { name: string; short: string };

export type RadarAxisView = {
  key: keyof SkillAxes;
  label: string;
  red: number | null;
  blue: number | null;
  /** «Parejos», «+10 Prochazka» or null (a figure missing). */
  note: string | null;
  /** Bar at full strength: the higher figure, both on a tie, the only one when the other is missing. */
  redAdv: boolean;
  blueAdv: boolean;
  /** Figure in ink: only a strict lead over the other corner. */
  redLead: boolean;
  blueLead: boolean;
};

export type RadarView = {
  axes: RadarAxisView[];
  hasRed: boolean;
  hasBlue: boolean;
  /** Axis with the biggest gap (.max, ink plate and gap bar), or null. */
  maxIndex: number | null;
  /** Body of the .rdr__pct line, after «Percentil, en sencillo:»; null with no figure at all. */
  percentile: string | null;
  /** Accessible name of the chart: every figure and the biggest gap, in words. */
  ariaLabel: string;
  red: RadarCornerName;
  blue: RadarCornerName;
};

// How each axis reads in «X tenga 72 en defensa quiere decir que …».
const BETTER_THAN: Record<keyof SkillAxes, string> = {
  striking: "golpea mejor que",
  grappling: "tiene mejor grappling que",
  defense: "defiende mejor que",
  experience: "tiene más experiencia que",
  cardio: "tiene más cardio que",
};

function percentileSentence(
  axis: RadarAxisView,
  value: number,
  short: string,
  divisionLabel: string | null,
): string {
  const scope = divisionLabel
    ? `luchadores del ${divisionLabel.toLowerCase()} con datos`
    : "luchadores de su división con datos";
  const meaning =
    value >= 100
      ? `ninguno de los ${scope} le supera`
      : value <= 0
        ? `es el último entre los ${scope}`
        : `${BETTER_THAN[axis.key]} ${value} de cada 100 ${scope}`;
  return (
    "el puesto de cada uno dentro de su división, de 0 a 100. " +
    `Que ${short} tenga ${value} en ${axis.label.toLowerCase()} quiere decir que ${meaning}; 50 es justo la mitad.`
  );
}

/** The example of the percentile line: the leader of the biggest gap, else the highest figure (red first). */
function percentileExample(
  axes: RadarAxisView[],
  maxIndex: number | null,
): { axis: RadarAxisView; side: "red" | "blue"; value: number } | null {
  if (maxIndex != null) {
    const axis = axes[maxIndex];
    const side = (axis.red ?? 0) >= (axis.blue ?? 0) ? "red" : "blue";
    return { axis, side, value: (side === "red" ? axis.red : axis.blue) ?? 0 };
  }
  let best: { axis: RadarAxisView; side: "red" | "blue"; value: number } | null = null;
  for (const side of ["red", "blue"] as const) {
    for (const axis of axes) {
      const value = axis[side];
      if (value != null && (best == null || value > best.value)) best = { axis, side, value };
    }
  }
  return best;
}

/** View model of the .rdr block for one fight (server side; plain data for the client island). */
export function buildRadarView(
  radar: FightSkillRadar,
  red: RadarCornerName,
  blue: RadarCornerName,
): RadarView {
  const redValues = radar.red ? SKILL_AXES.map(({ key }) => radarAxisValue(radar.red?.[key])) : null;
  const blueValues = radar.blue ? SKILL_AXES.map(({ key }) => radarAxisValue(radar.blue?.[key])) : null;

  const axes: RadarAxisView[] = SKILL_AXES.map(({ key, label }, i) => {
    const r = redValues?.[i] ?? null;
    const b = blueValues?.[i] ?? null;
    return {
      key,
      label,
      red: r,
      blue: b,
      note: axisGapNote(r, b, red.short, blue.short),
      redAdv: r != null && (b == null || r >= b),
      blueAdv: b != null && (r == null || b >= r),
      redLead: r != null && b != null && r > b,
      blueLead: r != null && b != null && b > r,
    };
  });

  const maxIndex = biggestGapIndex(redValues, blueValues);

  const example = percentileExample(axes, maxIndex);
  const percentile = example
    ? percentileSentence(
        example.axis,
        example.value,
        example.side === "red" ? red.short : blue.short,
        radar.divisionLabel,
      )
    : null;

  const sideWords = (corner: RadarCornerName, values: (number | null)[] | null) =>
    values
      ? `${corner.name}: ${axes.map((axis, i) => `${axis.label.toLowerCase()} ${values[i] ?? "—"}`).join(", ")}.`
      : `${corner.name}: sin datos.`;
  let gapWords = "";
  if (redValues && blueValues) {
    if (maxIndex == null) {
      gapWords = ` Sin diferencias de más de ${PARITY_GAP} puntos.`;
    } else {
      const axis = axes[maxIndex];
      const d = (axis.red ?? 0) - (axis.blue ?? 0);
      gapWords = ` Mayor diferencia: ${axis.label.toLowerCase()}, ${Math.abs(d)} a favor de ${d > 0 ? red.name : blue.name}.`;
    }
  }
  const scope = radar.divisionLabel ? `al ${radar.divisionLabel.toLowerCase()}` : "a su división";
  const ariaLabel = `Radar de percentiles frente ${scope}. ${sideWords(red, redValues)} ${sideWords(blue, blueValues)}${gapWords}`;

  return {
    axes,
    hasRed: redValues != null,
    hasBlue: blueValues != null,
    maxIndex,
    percentile,
    ariaLabel,
    red,
    blue,
  };
}

// ── Slot 7 headline («Quién es mejor en qué», option A, 8-dic-2026) ─────────

export type RadarHeadlinePart = {
  text: string;
  b?: boolean;
  corner?: "red" | "blue";
};
export type RadarHeadline = { parts: RadarHeadlinePart[]; sub: string | null };

/** A gap this big is «muy superior»; under it, «por delante». */
export const RADAR_BIG_GAP = 20;

// Where each axis is won, in words, and the axis named after the figure when
// the words do not already say it (the mock-up: «en el suelo: +25 en grappling»).
const AXIS_ARENA: Record<keyof SkillAxes, { where: string; tail: string }> = {
  striking: { where: "de pie", tail: " en golpeo" },
  grappling: { where: "en el suelo", tail: " en grappling" },
  defense: { where: "en defensa", tail: "" },
  experience: { where: "en experiencia", tail: "" },
  cardio: { where: "en cardio", tail: "" },
};

function listWords(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/**
 * The headline of the radar, written from the figures: who leads the biggest
 * gap, then the axes at parity and what the other one wins. null when a side
 * has no figures (skillRadarNotice says what is missing).
 */
export function radarHeadline(view: RadarView): RadarHeadline | null {
  if (!view.hasRed || !view.hasBlue) return null;
  if (view.maxIndex == null) {
    return {
      parts: [
        {
          text: `Muy parejos: ninguno saca más de ${PARITY_GAP} puntos en nada`,
        },
      ],
      sub: null,
    };
  }
  const top = view.axes[view.maxIndex];
  const leader: "red" | "blue" =
    (top.red ?? 0) > (top.blue ?? 0) ? "red" : "blue";
  const other: "red" | "blue" = leader === "red" ? "blue" : "red";
  const gap = Math.abs((top.red ?? 0) - (top.blue ?? 0));
  const arena = AXIS_ARENA[top.key];
  const parts: RadarHeadlinePart[] = [
    {
      text: `${view[leader].short}, ${gap >= RADAR_BIG_GAP ? "muy superior" : "por delante"} ${arena.where}: `,
    },
    { text: `+${gap}`, b: true, corner: leader },
  ];
  if (arena.tail) parts.push({ text: arena.tail });

  const both = view.axes.filter((a) => a.red != null && a.blue != null);
  const parity = both.filter(
    (a) => Math.abs((a.red ?? 0) - (a.blue ?? 0)) <= PARITY_GAP,
  );
  const otherWins = both.filter(
    (a) => (a[other] ?? 0) - (a[leader] ?? 0) > PARITY_GAP,
  );
  // The leader's OTHER edges (not the main axis): 3422 left out Topuria's +15
  // in striking, which the mock-up says (review of 8-dic-2026).
  const leaderWins = both.filter(
    (a) => a.key !== top.key && (a[leader] ?? 0) - (a[other] ?? 0) > PARITY_GAP,
  );
  const sentences: string[] = [];
  if (leaderWins.length > 0) {
    sentences.push(
      `${view[leader].short} también le gana en ${listWords(
        leaderWins.map((a) => `${a.label.toLowerCase()} (+${(a[leader] ?? 0) - (a[other] ?? 0)})`),
      )}.`,
    );
  }
  if (parity.length > 0) {
    sentences.push(
      `En ${listWords(parity.map((a) => a.label.toLowerCase()))} van parejos.`,
    );
  }
  const otherShort = view[other].short;
  if (otherWins.length === 0) {
    sentences.push(`${otherShort} no le gana en nada.`);
  } else {
    const wins = otherWins.map(
      (a) =>
        `${a.label.toLowerCase()} (+${(a[other] ?? 0) - (a[leader] ?? 0)})`,
    );
    sentences.push(
      `${otherShort} ${otherWins.length === 1 ? "solo le gana" : "le gana"} en ${listWords(wins)}.`,
    );
  }
  return { parts, sub: sentences.join(" ") };
}
