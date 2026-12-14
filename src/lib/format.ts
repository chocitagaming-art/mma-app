export function formatRecord(wins: number, losses: number, draws: number) {
  return `${wins}-${losses}-${draws}`;
}

export function formatHeight(heightCm: number | null) {
  if (!heightCm) {
    return "—";
  }

  return `${Math.round(heightCm)} cm`;
}

export function formatReach(reachCm: number | null) {
  if (!reachCm) {
    return "—";
  }

  return `${Math.round(reachCm)} cm`;
}

export function formatWeight(weightGrams: number | null) {
  if (!weightGrams) {
    return "—";
  }

  // Spanish decimal comma: «70,3 kg», not «70.3 kg».
  return `${(weightGrams / 1000).toFixed(1).replace(".", ",")} kg`;
}

// 🪤 `useGrouping: "always"` IS the fix. With the default ("auto" in es-ES,
// which means "min2") Spanish only groups from five digits: 2892 → "2892" but
// 17784 → "17.784", two styles side by side in the home counters. And a bare
// toLocaleString() takes the server's locale: on Vercel that is en-US, which
// printed "2,892" in production.
const COUNT_FORMAT = new Intl.NumberFormat("es-ES", {
  useGrouping: "always",
  maximumFractionDigits: 0,
});

/** A count with Spanish thousands separators, always: 2892 → "2.892". */
export function formatCount(value: number): string {
  return COUNT_FORMAT.format(value);
}

/** «51 %», with a no-break space (RAE): the figure and its sign never part (com-3). */
export function formatPercentage(value: number) {
  return `${Math.round(value * 100)}\u00a0%`;
}

/**
 * Segundos de control -> "1:01". Sin dato -> "—".
 *
 * 🪤 ACEPTA NULL, y eso es el arreglo. Hasta el 15-ago-2026 esta función exigía
 * `number` y existía OTRA con el mismo nombre en live-stats.ts que sí aceptaba
 * null y devolvía "—". Dos funciones homónimas con contratos distintos: bastaba
 * importar la de al lado para que media ficha dijera "—" y la otra mitad "0:00"
 * sobre el mismo combate. Ahora hay una sola y live-stats.ts la reexporta.
 *
 * El "—" no es cosmético: la columna «Control» de «Asalto a asalto» imprimía
 * "0:00" en 152 combates (todos de 1995-1999) donde el acta NO REGISTRA el
 * tiempo de control. 374 celdas de asalto y 304 de totales afirmando un cero
 * que nadie midió. Se veía por contraste desde que el bloque de agarre, que
 * tiene tubería propia, se calla en esos mismos combates.
 */
export function formatControlTime(seconds: number | null | undefined) {
  if (seconds == null || seconds < 0) {
    return "—";
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

const WEIGHT_CLASS_ES: Record<string, string> = {
  strawweight: "Peso Paja",
  flyweight: "Peso Mosca",
  bantamweight: "Peso Gallo",
  featherweight: "Peso Pluma",
  lightweight: "Peso Ligero",
  welterweight: "Peso Wélter",
  middleweight: "Peso Medio",
  "light heavyweight": "Peso Semipesado",
  heavyweight: "Peso Pesado",
  "women's strawweight": "Peso Paja (F)",
  "women's flyweight": "Peso Mosca (F)",
  "women's bantamweight": "Peso Gallo (F)",
  "women's featherweight": "Peso Pluma (F)",
  catchweight: "Peso Pactado",
  "open weight": "Sin límite",
  openweight: "Sin límite",
};

// Translate UFC weight-class names to Spanish. Falls back to the most specific
// partial match (e.g. "Flyweight Title Bout") and finally to the original text.
export function formatWeightClass(weightClass: string | null): string {
  if (!weightClass) {
    return "—";
  }

  const key = weightClass.trim().toLowerCase();
  if (WEIGHT_CLASS_ES[key]) {
    return WEIGHT_CLASS_ES[key];
  }

  const byLength = Object.entries(WEIGHT_CLASS_ES).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [english, spanish] of byLength) {
    if (key.includes(english)) {
      return spanish;
    }
  }

  return weightClass;
}

// Fighter stance (guardia) → Spanish label. Falls back to the raw value.
const STANCE_ES: Record<string, string> = {
  orthodox: "Ortodoxa",
  southpaw: "Zurda",
  switch: "Cambiante",
  "open stance": "Abierta",
  sideways: "Lateral",
};

export function formatStance(stance: string | null | undefined): string {
  if (!stance) {
    return "—";
  }

  const key = stance.trim().toLowerCase();
  return STANCE_ES[key] ?? stance;
}

// Ranking division slugs (snake_case, written by the backend) → Spanish labels.
// Mirrors DIVISION_ORDER in queries/rankings.ts; kept here for display reuse.
const DIVISION_ES: Record<string, string> = {
  mens_pound_for_pound: "Libra por libra",
  flyweight: "Peso Mosca",
  bantamweight: "Peso Gallo",
  featherweight: "Peso Pluma",
  lightweight: "Peso Ligero",
  welterweight: "Peso Wélter",
  middleweight: "Peso Medio",
  light_heavyweight: "Peso Semipesado",
  heavyweight: "Peso Pesado",
  womens_pound_for_pound: "Libra por libra (F)",
  womens_strawweight: "Peso Paja (F)",
  womens_flyweight: "Peso Mosca (F)",
  womens_bantamweight: "Peso Gallo (F)",
  womens_featherweight: "Peso Pluma (F)",
};

// Translate a ranking division slug to its Spanish label, falling back to the raw slug.
export function formatDivision(division: string | null): string {
  if (!division) {
    return "—";
  }

  return DIVISION_ES[division] ?? division;
}

// Clean, common method strings mapped directly to their Spanish label.
const METHOD_ES: Record<string, string> = {
  // Códigos canónicos cortos de ufcstats (los escriben backfill_results y la
  // ingesta de historial ESPN); sin estas claves se pintaban crudos (S3-G).
  "u-dec": "Decisión unánime",
  "s-dec": "Decisión dividida",
  "m-dec": "Decisión mayoritaria",
  cnc: "Sin resultado",
  // Provisional no-contest code the ESPN live loop writes on fight night
  // (espn_live_results, x-i8); ufcstats later replaces it with CNC/Overturned.
  nc: "Sin resultado",
  "ko/tko": "KO/TKO",
  ko: "KO/TKO",
  tko: "KO/TKO",
  knockout: "KO/TKO",
  submission: "Sumisión",
  sub: "Sumisión",
  decision: "Decisión",
  "decision - unanimous": "Decisión unánime",
  "decision - split": "Decisión dividida",
  "decision - majority": "Decisión mayoritaria",
  "unanimous decision": "Decisión unánime",
  "split decision": "Decisión dividida",
  "majority decision": "Decisión mayoritaria",
  dq: "Descalificación",
  disqualification: "Descalificación",
  "could not continue": "No pudo continuar",
  overturned: "Resultado anulado",
  "no contest": "Sin resultado",
  draw: "Empate",
  other: "Otro",
};

// Translate a UFC victory-method string to Spanish. The raw `method` column is
// free-form (e.g. "Decision - Unanimous", "Submission (Rear-Naked Choke)",
// "KO/TKO", "DQ"), so after an exact-match lookup we match on keywords the same
// way the win-method aggregation does, and finally fall back to the raw value.
/**
 * Si el método es una decisión de los jueces (unánime, dividida o mayoritaria).
 *
 * Sirve para una cosa concreta: **un combate que fue a las tarjetas y no tiene
 * ganador es un EMPATE**, y hasta ahora la web no lo decía en ninguna parte.
 * 59 fichas rotulaban «Decisión mayoritaria», no marcaban ganador en ninguna
 * esquina, y dejaban al lector deducirlo. La traducción `draw: "Empate"` ya
 * existía en este mismo fichero y no se usaba nunca para estos casos.
 *
 * Un resultado anulado (`Overturned`) o un no-contest NO entran aquí: su propio
 * método ya se traduce a algo que se entiende solo.
 */
export function isDecisionMethod(method: string | null): boolean {
  if (!method) return false;
  const key = method.trim().toLowerCase();
  return /^[ums]-dec$/u.test(key) || /\bdecision\b/u.test(key);
}

// [e-metodos] The detail behind the ufcstats code («KO/TKO - Punches», «SUB -
// Rear Naked Choke», «DQ - Knee»), lowercase and without accents/punctuation
// noise (see detailKey), mapped to the words a Spanish broadcast uses.
const METHOD_DETAIL_ES: Record<string, string> = {
  // Strikes
  punch: "golpe",
  punches: "golpes",
  "punch to head": "golpe a la cabeza",
  "punches to head": "golpes a la cabeza",
  // [e-metodos] Codex review (R3, 2nd pass): one strike, not «ground» + «pound» (×22 in the history).
  "ground and pound": "golpes en el suelo",
  "ground & pound": "golpes en el suelo",
  kick: "patada",
  kicks: "patadas",
  "head kick": "patada a la cabeza",
  "body kick": "patada al cuerpo",
  "leg kick": "patada a la pierna",
  "leg kicks": "patadas a la pierna",
  "spinning back kick": "patada giratoria",
  "spinning wheel kick": "patada giratoria",
  "spinning back fist": "puño giratorio",
  "spinning back elbow": "codazo giratorio",
  knee: "rodillazo",
  knees: "rodillazos",
  "flying knee": "rodillazo en salto",
  elbow: "codazo",
  elbows: "codazos",
  slam: "proyección",
  "doctor stoppage": "parada médica",
  "doctors stoppage": "parada médica",
  "corner stoppage": "parada de la esquina",
  injury: "lesión",
  retirement: "abandono",
  // Submissions
  "rear naked choke": "mataleón",
  guillotine: "guillotina",
  "guillotine choke": "guillotina",
  triangle: "triángulo",
  "triangle choke": "triángulo",
  "inverted triangle": "triángulo invertido",
  "triangle armbar": "palanca de brazo desde triángulo",
  kimura: "kimura",
  americana: "americana",
  keylock: "americana",
  armbar: "palanca de brazo",
  "straight armbar": "palanca de brazo",
  "arm triangle": "triángulo de brazo",
  "arm triangle choke": "triángulo de brazo",
  "darce choke": "d'arce",
  darce: "d'arce",
  "anaconda choke": "anaconda",
  anaconda: "anaconda",
  "heel hook": "llave de talón",
  kneebar: "palanca de rodilla",
  "ankle lock": "llave de tobillo",
  "toe hold": "llave de pie",
  "calf slicer": "aplastamiento de gemelo",
  "neck crank": "palanca de cuello",
  "north south choke": "estrangulación norte-sur",
  "von flue choke": "von flue",
  "ezekiel choke": "ezequiel",
  "peruvian necktie": "corbata peruana",
  omoplata: "omoplata",
  twister: "twister",
  "other choke": "estrangulación",
  "other lock": "llave",
  choke: "estrangulación",
  lock: "llave",
};

// The head of a method string mapped to its Spanish family. The family that
// carries a detail is the only one painted with it; an overturned result keeps
// its family alone (the technique behind it no longer stands).
const METHOD_HEAD: Record<string, { label: string; detail: boolean }> = {
  "ko/tko": { label: "KO/TKO", detail: true },
  ko: { label: "KO/TKO", detail: true },
  tko: { label: "KO/TKO", detail: true },
  kotko: { label: "KO/TKO", detail: true },
  knockout: { label: "KO/TKO", detail: true },
  "technical knockout": { label: "KO/TKO", detail: true },
  sub: { label: "Sumisión", detail: true },
  submission: { label: "Sumisión", detail: true },
  dq: { label: "Descalificación", detail: true },
  disqualification: { label: "Descalificación", detail: true },
  overturned: { label: "Resultado anulado", detail: false },
  cnc: { label: "Sin resultado", detail: false },
  nc: { label: "Sin resultado", detail: false },
  "no contest": { label: "Sin resultado", detail: false },
};

/** «D'Arce Choke» → «darce choke», «Rear-Naked Choke» → «rear naked choke». */
function detailKey(detail: string): string {
  return detail
    .toLowerCase()
    .replace(/['’]/gu, "")
    .replace(/[-/_]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** The Spanish words of a detail; unknown ones stay as written; «Other» says nothing. */
function translateDetail(detail: string): string | null {
  const key = detailKey(detail);
  if (!key || key === "other") return null;
  const known = METHOD_DETAIL_ES[key];
  if (known) return known;
  // «Other - Choke» / «Other - Lock»: drop the «other» and read the rest.
  const rest = key.startsWith("other ") ? METHOD_DETAIL_ES[key.slice(6)] : undefined;
  if (rest) return rest;
  // «illegal knee» → «rodillazo ilegal».
  const illegal = /^illegal (.+)$/u.exec(key);
  if (illegal && METHOD_DETAIL_ES[illegal[1]]) return `${METHOD_DETAIL_ES[illegal[1]]} ilegal`;
  return translateCompound(key) ?? detail.trim();
}

// [e-metodos] Codex review (R3): where a strike of a compound detail landed
// («Elbows to Head», «Punch to the Body»).
const DETAIL_TARGET_ES: Record<string, string> = {
  head: "a la cabeza",
  body: "al cuerpo",
  leg: "a la pierna",
  legs: "a las piernas",
};

/**
 * «knees and punches» → «rodillazos y golpes», «elbows to head» → «codazos a la
 * cabeza»: a detail made of known pieces joined by «and», «&», «,» or «to».
 * Any unknown or empty piece («punches and something»): null, the detail stays as written.
 */
function translateCompound(key: string): string | null {
  const parts = key.split(/\s*(?:\band\b|&|,)\s*/u);
  const words = parts.map((part) => {
    if (!part) return null;
    const known = METHOD_DETAIL_ES[part];
    if (known) return known;
    const to = /^(.+?) to (?:the )?(.+)$/u.exec(part);
    const what = to ? METHOD_DETAIL_ES[to[1]] : undefined;
    const where = to ? DETAIL_TARGET_ES[to[2]] : undefined;
    return what && where ? `${what} ${where}` : null;
  });
  if (words.some((word) => word == null)) return null;
  const list = words as string[];
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} y ${list[list.length - 1]}`;
}

/** «KO/TKO - Punches» → head «KO/TKO», detail «Punches»; «TKO (punches)» too. */
function splitMethod(method: string): { head: string; detail: string | null } {
  const parens = /^([^()]+?)\s*\((.*)\)\s*$/u.exec(method);
  if (parens) return { head: parens[1].trim(), detail: parens[2].trim() || null };
  const dash = method.indexOf(" - ");
  if (dash >= 0) return { head: method.slice(0, dash).trim(), detail: method.slice(dash + 3).trim() || null };
  const bareDash = /^(.+?)\s+-\s*$/u.exec(method);
  if (bareDash) return { head: bareDash[1].trim(), detail: null };
  return { head: method.trim(), detail: null };
}

/**
 * [e-metodos] The method's family in Spanish, without the detail («KO/TKO»,
 * «Sumisión», «Decisión unánime»…). For text that branches on the family (the
 * verb of the event lede); what the reader sees is {@link formatMethod}.
 */
export function formatMethodCategory(method: string | null): string {
  if (!method?.trim()) {
    return "—";
  }
  const { head } = splitMethod(method.trim());
  const family = METHOD_HEAD[head.toLowerCase()];
  return family ? family.label : formatMethodWithoutDetail(method);
}

/**
 * The method in Spanish, with its detail when the database has one:
 * «KO/TKO (golpes)», «Sumisión (mataleón)», «Decisión unánime»,
 * «Descalificación». A detail we do not know stays as written behind the
 * family («Sumisión (Suloev Stretch)»), never empty. Display only: the win-
 * method buckets and the stats keep reading the raw text.
 */
export function formatMethod(method: string | null): string {
  if (!method?.trim()) {
    return "—";
  }
  const raw = method.trim();
  if (METHOD_ES[raw.toLowerCase()]) {
    return METHOD_ES[raw.toLowerCase()];
  }
  const { head, detail } = splitMethod(raw);
  const family = METHOD_HEAD[head.toLowerCase()];
  if (!family) {
    return formatMethodWithoutDetail(method);
  }
  const words = family.detail && detail ? translateDetail(detail) : null;
  return words ? `${family.label} (${words})` : family.label;
}

// The keyword fallback for a method whose head is not a known code (free-form
// ESPN text, decisions with their kind). It never adds a detail.
function formatMethodWithoutDetail(method: string): string {
  const key = method.trim().toLowerCase();
  if (METHOD_ES[key]) {
    return METHOD_ES[key];
  }

  if (/\bdecision\b/u.test(key)) {
    if (/unanim/u.test(key)) {
      return "Decisión unánime";
    }
    if (/split/u.test(key)) {
      return "Decisión dividida";
    }
    if (/major/u.test(key)) {
      return "Decisión mayoritaria";
    }
    return "Decisión";
  }

  if (/\b(?:ko|tko)\b|knockout/u.test(key)) {
    return "KO/TKO";
  }

  if (
    /submission|choke|armbar|kimura|guillotine|triangle|americana|rear|naked|crank|\block\b/u.test(
      key,
    )
  ) {
    return "Sumisión";
  }

  if (/\bdq\b|disqualif/u.test(key)) {
    return "Descalificación";
  }

  if (/could not continue/u.test(key)) {
    return "No pudo continuar";
  }

  if (/overturn/u.test(key)) {
    return "Resultado anulado";
  }

  return method;
}

// `timeZone: "UTC"` NO es un detalle: sin él, un "2026-08-08" se parsea como
// medianoche UTC y se formatea con el huso del PROCESO, así que al oeste de
// Greenwich retrocedía un día. El megatest corre en Europe/Madrid y Vercel en
// UTC, de modo que el portátil y producción podían imprimir fechas distintas
// para el mismo dato. Es el mismo fallo que publicó mal la fecha de nacimiento
// de 1.515 luchadores en julio, en otra superficie.
//
// ⚠️ Esto fecha un DÍA CIVIL tal cual viene de la BD (`event_date`,
// `octagon_debut`…). Para saber qué día ve un espectador español una velada que
// cruza la medianoche, NO uses esto: usa `formatFechaVeladaCorta` de
// `ufc-today.ts`, que deriva la fecha del primer tramo y del reloj de Madrid.
const FECHA_CIVIL = new Intl.DateTimeFormat("es", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function formatDate(date: string | null) {
  if (!date) {
    return "Por definir";
  }

  return FECHA_CIVIL.format(new Date(date));
}

// Fecha relativa en español ("hace 6 días", "ayer", "hace 2 semanas"…) para la
// sección "Acaba de pasar" de la home (FE10). Compara solo la parte de fecha
// en UTC (mismo criterio que ageFromBirthDate) para evitar derivas de zona
// horaria; `ref` es inyectable para tests. Devuelve null si no es parseable.
export function formatRelativeDate(
  value: string | null,
  ref: Date = new Date(),
): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const refDayUtc = Date.UTC(
    ref.getUTCFullYear(),
    ref.getUTCMonth(),
    ref.getUTCDate(),
  );
  const days = Math.round((refDayUtc - date.getTime()) / 86_400_000);

  // numeric "auto" da "hoy"/"ayer"/"mañana" en vez de "hace 0 días".
  const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  const magnitude = Math.abs(days);
  if (magnitude < 7) {
    return rtf.format(-days, "day");
  }
  if (magnitude < 30) {
    return rtf.format(-Math.round(days / 7), "week");
  }
  if (magnitude < 365) {
    return rtf.format(-Math.round(days / 30), "month");
  }
  return rtf.format(-Math.round(days / 365), "year");
}

// News category slugs (written by the backend classifier, see news.py CATEGORIES)
// → Spanish labels. 'other' maps to "General" to match the null fallback below.
const NEWS_CATEGORY_ES: Record<string, string> = {
  fight_announcement: "Anuncio de pelea",
  fight_result: "Resultado de pelea",
  injury: "Lesión",
  ranking_change: "Cambio de ranking",
  transfer: "Fichaje",
  interview: "Entrevista",
  other: "General",
};

// Translate a news category slug to its Spanish label. Falls back to "General"
// for missing values and title-cases any unexpected slug instead of leaking
// raw snake_case to the UI.
export function formatNewsCategory(category: string | null): string {
  if (!category) {
    return "General";
  }

  const key = category.trim().toLowerCase();
  if (NEWS_CATEGORY_ES[key]) {
    return NEWS_CATEGORY_ES[key];
  }

  const spaced = category.trim().replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// Edad en años cumplidos a partir de una fecha ISO ("1988-07-14" o un datetime
// completo). Calculada en UTC para evitar derivas de zona horaria; `ref` es
// inyectable para poder testearla. Devuelve null para valores ausentes,
// no parseables o fuera de un rango humano plausible (0-120).
export function ageFromBirthDate(
  birthDate: string | null | undefined,
  ref: Date = new Date(),
): number | null {
  if (!birthDate) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  let age = ref.getUTCFullYear() - year;
  const beforeBirthday =
    ref.getUTCMonth() + 1 < month ||
    (ref.getUTCMonth() + 1 === month && ref.getUTCDate() < day);
  if (beforeBirthday) {
    age -= 1;
  }

  return age >= 0 && age <= 120 ? age : null;
}

// The nationality column from ESPN is messy and sometimes holds the literal
// string "Unknown" (or blanks) instead of NULL. Normalize those sentinels to
// null so callers can apply their own Spanish fallback (e.g. "Desconocida").
export function cleanNationality(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown") {
    return null;
  }

  return trimmed;
}

// Format an ISO date ("2026-06-25" or a full ISO datetime) as a long Spanish
// date like "25 de junio de 2026". Parsed as UTC to avoid timezone drift;
// returns the raw value if it cannot be parsed.
export function formatModelDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}