import type { FightResult } from "@/components/broadcast/result-mark";
import { eventDisplayName } from "@/lib/eventos-lista";
import { displayLastName } from "@/lib/fight-headline";
import { isNoContestMethod } from "@/lib/fight-result";
import { isWomensDivision } from "@/lib/fighter-silhouette";
import { formatMethod, formatMethodCategory } from "@/lib/format";
import { marketFavorite } from "@/lib/odds";
import type { EventBout, EventBoutFighter, LastEventResults } from "@/lib/types";
import { diaLogicoDeVelada } from "@/lib/ufc-today";
import { veladaWhen, type VeladaTimes } from "@/lib/velada-when";

// The event page in the Retransmisión design (s22, tanda 4, part «evento»,
// final/v2/evento-pasado.html and evento-proximo.html): what it WRITES from the
// data. Pure, so every rule has its case in event-card.test.ts. Nothing here is
// invented: no result → no headline, no fight_bonuses rows → no bonus line.

/** «UFC Fight Night: Prochazka vs. Stirling» → the series (rótulo) and the fight (h1). */
export function splitEventName(rawName: string): { series: string | null; title: string } {
  const name = eventDisplayName(rawName);
  const at = name.indexOf(":");
  if (at <= 0) return { series: null, title: name.trim() };
  const series = name.slice(0, at).trim();
  const title = name.slice(at + 1).trim();
  return title ? { series, title } : { series: null, title: name.trim() };
}

export type CardPick =
  | { kind: "none" }
  | { kind: "even" }
  | {
      kind: "fav";
      corner: "red" | "blue";
      name: string;
      /** The favourite's implied %, without the bookmakers' margin, rounded. */
      pct: number;
      /** The favourite's decimal odds (for the title attribute). */
      odds: number;
      /** Did the favourite win? null while there is no winner. */
      hit: boolean | null;
    };

/**
 * [n-18] The word for the favourite of THIS fight when the sentence names him or her («Cae Dyer,
 * que era favorita»): the division says it, the silhouettes' rule. A generic «el favorito de las
 * casas», that names nobody, stays as it is.
 */
export function favoriteWord(bout: Pick<EventBout, "weightClass">): "favorito" | "favorita" {
  return isWomensDivision(bout.weightClass) ? "favorita" : "favorito";
}

/**
 * «Favorito de las casas» of one bout (rotulo-casas: it comes from the odds,
 * never from the model). 1,92 / 1,91 rounds to 50 % / 50 %: an even line names
 * no favourite and no «Sorpresa», the same as #cuotas on the fight page.
 */
export function cardPick(bout: EventBout): CardPick {
  const market = marketFavorite(bout.oddsRed, bout.oddsBlue);
  if (!market || bout.oddsRed == null || bout.oddsBlue == null) return { kind: "none" };
  const redPct = Math.round(market.redImplied * 100);
  if (redPct === 100 - redPct) return { kind: "even" };
  const corner = market.favorite;
  const fav = corner === "red" ? bout.red : bout.blue;
  const winner =
    bout.winnerId == null
      ? null
      : bout.winnerId === bout.red.id
        ? "red"
        : bout.winnerId === bout.blue.id
          ? "blue"
          : null;
  return {
    kind: "fav",
    corner,
    name: fav.name,
    pct: corner === "red" ? redPct : 100 - redPct,
    odds: corner === "red" ? bout.oddsRed : bout.oddsBlue,
    hit: winner == null ? null : winner === corner,
  };
}

/**
 * «nodecision»: odds and a favourite, but nobody won (a draw, a no contest).
 * «pending»: odds and a favourite, and no result YET (no winner and no
 * method): the night of the event after 00:00 UTC, or a result the scraper
 * has not written. Not a draw: it never reads «sin ganador».
 */
export type TallyCell = "hit" | "miss" | "even" | "none" | "nodecision" | "pending";
export type FavoriteTally = {
  ok: number;
  n: number;
  even: number;
  noOdds: number;
  noDecision: number;
  pending: number;
  cells: TallyCell[];
};

/** How many fights the bookmakers' favourite won (past event). null with nothing to count. */
export function favoriteTally(bouts: EventBout[]): FavoriteTally | null {
  const cells: TallyCell[] = [];
  for (const b of bouts) {
    const pick = cardPick(b);
    if (pick.kind === "none") cells.push("none");
    else if (pick.kind === "even") cells.push("even");
    else if (pick.hit == null) cells.push(b.winnerId == null && !b.method?.trim() ? "pending" : "nodecision");
    else cells.push(pick.hit ? "hit" : "miss");
  }
  const ok = cells.filter((c) => c === "hit").length;
  const n = ok + cells.filter((c) => c === "miss").length;
  if (n === 0) return null;
  return {
    ok,
    n,
    even: cells.filter((c) => c === "even").length,
    noOdds: cells.filter((c) => c === "none").length,
    noDecision: cells.filter((c) => c === "nodecision").length,
    pending: cells.filter((c) => c === "pending").length,
    cells,
  };
}

/**
 * The rótulo over the h1. On the air it says «En directo», also after 00:00
 * UTC, when an American card's date is already «yesterday» and the page stops
 * being «upcoming» while the fights go on (never «Resultados» then). With the
 * face-off, «Próxima velada» is its centre panel's plate: the rótulo names
 * the series.
 */
export function eventHeaderTitle(o: {
  upcoming: boolean;
  live: boolean;
  faceOff: boolean;
  series: string | null;
}): string {
  if (o.faceOff) return o.series ?? "Cartelera";
  if (o.live) return "En directo";
  return o.upcoming ? "Próxima velada" : "Resultados";
}

/**
 * The main event, only when it is KNOWN (the same rule as isMainEventFinished
 * in lib/live-event.ts). With bout_order, the lowest one. Without it (most of
 * the history) the list falls back to fights.id, and the first by id is not
 * the main event in 42 of 331 completed events with a title fight (UFC 48
 * opened with Shamrock vs. Leopoldo; its main event was Mir vs. Sylvia): then
 * only the ONE title fight of the card says which it was. No title fight, or
 * two (UFC 306) → null: no headline and no winner photo rather than a false one.
 * [b-pre2001] With no belt, the ONE tournament final of a pre-2001 card (UFC
 * 10, Ultimate Ultimate '95 and '96): the main event, without its title plate.
 */
export function mainBoutOf(bouts: EventBout[]): EventBout | null {
  let main: EventBout | null = null;
  for (const b of bouts) {
    if (b.boutOrder != null && (main == null || b.boutOrder < (main.boutOrder as number))) main = b;
  }
  if (main) return main;
  const titles = bouts.filter((b) => b.isTitleFight);
  if (titles.length > 0) return titles.length === 1 ? titles[0] : null;
  // [b-pre2001] No belt at all: a one-night tournament's final (UFC 10, the
  // Ultimate Ultimates) was the main event, though it is not a title.
  const finals = bouts.filter((b) => b.isTournamentFinal);
  return finals.length === 1 ? finals[0] : null;
}

/**
 * The main event's winner of the last event (the bout mainBoutOf picks, as the
 * headline): null on a draw, a no contest, a result not written yet or a winner
 * id that matches neither corner. The home's «Resultados» and /en-vivo's «Así
 * acabó la última» ask for his body photos (getFighterBody) with it.
 */
export function lastEventWinner(event: Pick<LastEventResults, "bouts">): EventBoutFighter | null {
  const main = mainBoutOf(event.bouts);
  if (!main || main.winnerId == null) return null;
  if (main.winnerId === main.red.id) return main.red;
  if (main.winnerId === main.blue.id) return main.blue;
  return null;
}

/** «4:58» → seconds, or null. */
function seconds(time: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function isDecision(method: string): boolean {
  return /dec/i.test(method);
}

export type ResultHeadline = {
  pre: string;
  /** The key figure of the headline (rendered in <b>, «entonación» B); may be empty. */
  figure: string;
  post: string;
  lede: string;
  winnerCorner: "red" | "blue" | null;
};

/**
 * The headline of a past event, written from its main event: «Stirling tumba a
 * Prochazka a 2 segundos del final del 2.º asalto». null without a result.
 */
export function mainResultHeadline(bout: EventBout): ResultHeadline | null {
  const method = bout.method?.trim() || null;
  const red = displayLastName(bout.red.name) || bout.red.name;
  const blue = displayLastName(bout.blue.name) || bout.blue.name;
  if (bout.winnerId == null) {
    if (!method) return null;
    const nc = isNoContestMethod(method);
    return {
      pre: nc ? `${red} y ${blue}, sin resultado` : `${red} y ${blue} empatan`,
      figure: "",
      post: "",
      lede: nc
        ? "El combate se declaró sin resultado."
        : `${formatMethod(method)}${bout.endRound ? ` tras ${bout.endRound} asaltos` : ""}.`,
      winnerCorner: null,
    };
  }
  const winnerCorner = bout.winnerId === bout.red.id ? "red" : bout.winnerId === bout.blue.id ? "blue" : null;
  if (!winnerCorner) return null;
  const w = winnerCorner === "red" ? red : blue;
  const l = winnerCorner === "red" ? blue : red;
  const how = method ? formatMethod(method) : null;
  const round = bout.endRound;

  const pick = cardPick(bout);
  const market =
    pick.kind === "fav"
      ? pick.hit
        ? ` Era ${favoriteWord(bout) === "favorita" ? "la favorita" : "el favorito"} de las casas, con un ${pick.pct} %.`
        : ` Las casas iban con ${displayLastName(pick.name) || pick.name}, al ${pick.pct} %.`
      : pick.kind === "even"
        ? " Las casas lo daban igualado."
        : "";

  if (!method || !how || isDecision(method) || round == null) {
    const lede = how && round != null ? `${how} tras ${round} asaltos.` : how ? `${how}.` : "";
    return {
      pre: `${w} gana a ${l}`,
      figure: "",
      post: how && method && isDecision(method) ? " a los puntos" : "",
      lede: `${lede}${market}`.trim(),
      winnerCorner,
    };
  }

  const family = formatMethodCategory(method);
  const verb = family === "KO/TKO" ? "tumba a" : family === "Sumisión" ? "somete a" : "gana a";
  const at = seconds(bout.endTime);
  const left = at == null ? null : 300 - at;
  const lede = `${how}${bout.endTime ? ` a los ${bout.endTime}` : ""} del asalto ${round}.${market}`;
  if (left != null && left > 0 && left <= 15) {
    return {
      pre: `${w} ${verb} ${l} a `,
      figure: String(left),
      post: ` segundo${left === 1 ? "" : "s"} del final del ${round}.º asalto`,
      lede,
      winnerCorner,
    };
  }
  return { pre: `${w} ${verb} ${l} en el `, figure: `${round}.º`, post: " asalto", lede, winnerCorner };
}

/** The bonuses of the night from fight_bonuses (getEventDetail's isFotn / isPotn). */
export function bonusSummary(bouts: EventBout[]): { fotn: string[]; potn: string[] } | null {
  const fotn: string[] = [];
  const potn: string[] = [];
  for (const b of bouts) {
    if (b.isFotn) {
      fotn.push(`${displayLastName(b.red.name) || b.red.name} vs. ${displayLastName(b.blue.name) || b.blue.name}`);
    }
    for (const f of [b.red, b.blue]) {
      if (f.isPotn) potn.push(displayLastName(f.name) || f.name);
    }
  }
  return fotn.length || potn.length ? { fotn, potn } : null;
}

export type FormFight = {
  result: FightResult;
  /** «YYYY-MM-DD», the event's civil date. */
  date: string | null;
  opponent: string | null;
  method: string | null;
};
/**
 * A fighter's last UFC fights before the event: newest first, at most five.
 * `streak`: how many fights in a row end like the newest one, counted over ALL
 * of them (the SQL), so a 6-0 reads «6 victorias seguidas» with five squares.
 */
export type FighterForm = { fights: FormFight[]; total: number; streak?: number };

/** The current run; without the SQL's figure, the one the squares show. */
function streakOf(form: FighterForm): number {
  if (form.streak != null && form.streak > 0) return form.streak;
  const first = form.fights[0]?.result;
  let run = 0;
  while (run < form.fights.length && form.fights[run].result === first) run++;
  return run;
}

/** «Llegaba con 2 victorias seguidas · sus 3 combates en la UFC». null without fights. */
export function formSummary(
  form: FighterForm,
  when: "past" | "upcoming",
): { lead: string; strong: string; count: string } | null {
  const { fights, total } = form;
  if (fights.length === 0) return null;
  const first = fights[0].result;
  const run = streakOf(form);
  const verb = when === "past" ? "Llegaba" : "Llega";
  let lead: string;
  let strong: string;
  if (first === "win" || first === "loss") {
    const noun = first === "win" ? "victoria" : "derrota";
    if (run > 1) {
      lead = `${verb} con `;
      strong = `${run} ${noun}s seguidas`;
    } else {
      lead = `${verb} de una `;
      strong = noun;
    }
  } else {
    lead = `${verb} de un combate `;
    strong = "sin ganador";
  }
  const count =
    total > fights.length
      ? `los ${fights.length} últimos de sus ${total} combates en la UFC`
      : total === 1
        ? "su único combate en la UFC"
        : `sus ${total} combates en la UFC`;
  return { lead, strong, count };
}

const MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTH_LONG = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const RESULT_WORD: Record<FightResult, string> = {
  win: "Victoria",
  loss: "Derrota",
  draw: "Empate",
  nc: "Sin resultado",
};

export type FormSquare = { result: FightResult; short: string; label: string };

/** The squares of the streak, in the order given (newest first: drawn on the LEFT, DESIGN.md §6). */
export function formSquares(fights: FormFight[]): FormSquare[] {
  return fights.map((f) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f.date ?? "");
    const month = m ? Number(m[2]) - 1 : -1;
    const short = m ? `${MONTH_SHORT[month]} ${m[1].slice(2)}` : "";
    const long = m ? `, ${Number(m[3])} ${MONTH_LONG[month]} ${m[1]}` : "";
    const how = f.method ? ` · ${formatMethod(f.method)}` : "";
    return {
      result: f.result,
      short,
      label: `${RESULT_WORD[f.result]} contra ${f.opponent ?? "rival desconocido"}${long}${how}`,
    };
  });
}

/** «llega con 4 derrotas seguidas» split so the number can be the headline's figure. */
function arrival(form: FighterForm): { lead: string; figure: string; tail: string } {
  if (form.fights.length === 0) return { lead: "debuta en la UFC", figure: "", tail: "" };
  const first = form.fights[0].result;
  const run = streakOf(form);
  if (first === "win" || first === "loss") {
    const noun = first === "win" ? "victoria" : "derrota";
    return run > 1
      ? { lead: "llega con ", figure: String(run), tail: ` ${noun}s seguidas` }
      : { lead: `llega de una ${noun}`, figure: "", tail: "" };
  }
  return { lead: "llega de un combate sin ganador", figure: "", tail: "" };
}

/**
 * The headline of an upcoming event, from how each corner of its main event
 * arrives (final/v2/evento-proximo.html: «Adesanya llega con 4 derrotas
 * seguidas; Magomedov, …»), and the bookmakers in the lede. null without the
 * streak (the query failed) or with a rival still to be named: nothing invented.
 */
export function upcomingMainHeadline(
  bout: EventBout,
  form: Record<number, FighterForm> | null,
): ResultHeadline | null {
  if (!form || bout.red.id == null || bout.blue.id == null) return null;
  const redForm = form[bout.red.id];
  const blueForm = form[bout.blue.id];
  if (!redForm || !blueForm) return null;
  const red = displayLastName(bout.red.name) || bout.red.name;
  const blue = displayLastName(bout.blue.name) || bout.blue.name;
  const a = arrival(redForm);
  const b = arrival(blueForm);
  // The blue corner after a «;»: «Magomedov, con 3 …» / «Magomedov debuta …».
  const blueLead = b.lead === "debuta en la UFC" ? ` ${b.lead}` : `, ${b.lead.replace(/^llega /, "")}`;
  const pick = cardPick(bout);
  const lede =
    pick.kind === "fav"
      ? `Las casas dan a ${pick.name} un ${pick.pct} %.`
      : pick.kind === "even"
        ? "Las casas lo ven igualado."
        : "Las casas aún no tienen cuota.";
  if (a.figure) {
    return {
      pre: `${red} ${a.lead}`,
      figure: a.figure,
      post: `${a.tail}; ${blue}${blueLead}${b.figure}${b.tail}`,
      lede,
      winnerCorner: null,
    };
  }
  return {
    pre: `${red} ${a.lead}; ${blue}${blueLead}`,
    figure: b.figure,
    post: b.tail,
    lede,
    winnerCorner: null,
  };
}

/**
 * The headline over an upcoming card, from the odds (rotulo-casas): the
 * clearest favourite of the night, and in the lede the bouts with no line yet
 * and the closest one. null with fewer than two favourites.
 */
export function cardHeadline(bouts: EventBout[]): ResultHeadline | null {
  const picks = bouts.map((b) => ({ b, pick: cardPick(b) }));
  const favs = picks.filter(
    (p): p is { b: EventBout; pick: Extract<CardPick, { kind: "fav" }> } => p.pick.kind === "fav",
  );
  if (favs.length < 2) return null;
  const top = favs.reduce((best, p) => (p.pick.pct > best.pick.pct ? p : best));
  const under = top.pick.corner === "red" ? top.b.blue : top.b.red;
  const priced = picks
    .filter((p) => p.b !== top.b && (p.pick.kind === "fav" || p.pick.kind === "even"))
    .map((p) => ({ b: p.b, pct: p.pick.kind === "fav" ? p.pick.pct : 50 }));
  const closest = priced.length ? priced.reduce((best, p) => (p.pct < best.pct ? p : best)) : null;
  const noOdds = picks.filter((p) => p.pick.kind === "none").length;
  const lede = [
    noOdds > 0 ? `En ${noOdds} de los ${bouts.length} combates las casas aún no tienen cuota.` : null,
    closest
      ? `El más igualado: ${displayLastName(closest.b.red.name) || closest.b.red.name} contra ${
          displayLastName(closest.b.blue.name) || closest.b.blue.name
        } (${closest.pct} %).`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  const clearest = favoriteWord(top.b) === "favorita" ? "la favorita más clara" : "el favorito más claro";
  return {
    pre: `${displayLastName(top.pick.name) || top.pick.name}, ${clearest} de la noche: `,
    figure: String(top.pick.pct),
    post: ` % ante ${under.name}`,
    lede,
    winnerCorner: null,
  };
}

const CARD_DAY = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * [b-esqueleto] (owner, 7-dic-2026): the headline over an upcoming card while
 * cardHeadline has nothing to say (fewer than two favourites: a card weeks away
 * has no odds yet). The day and the bouts, with the main event when both
 * corners are named, and in the lede what the odds headline is waiting for.
 * Same shape and about the same length as the odds one, so the card lands where
 * the skeleton of eventos/[id]/loading.tsx put it. null with no bouts.
 */
export function cardHeadlineNoOdds(bouts: EventBout[], event: VeladaTimes): ResultHeadline | null {
  const n = bouts.length;
  if (n === 0) return null;
  // [fecha-velada] A card that starts after midnight in Spain names its two days
  // («Noche del sáb 16 al dom 17 ene: 13 combates…»), as everywhere else.
  const when = veladaWhen(event)?.day ?? null;
  const civil = diaLogicoDeVelada({ startTime: null, prelimsTime: null, earlyPrelimsTime: null, ...event });
  const day = when?.startsWith("Noche ")
    ? when
    : civil
      ? CARD_DAY.format(new Date(`${civil}T00:00:00Z`)).replace(",", "")
      : null;
  const main = mainBoutOf(bouts);
  const named = main && main.red.id != null && main.blue.id != null ? main : null;
  const noun = n === 1 ? "combate" : "combates";
  const priced = bouts.filter((b) => cardPick(b).kind !== "none").length;
  const lede =
    priced === 0
      ? "Las casas aún no tienen cuota para ningún combate. Cuando la pongan, aquí saldrá el favorito más claro de la noche."
      : priced < n
        ? `Las casas solo tienen cuota en ${priced} de los ${n} combates. Cuando haya más, aquí saldrá el favorito más claro de la noche.`
        : "Las casas ya tienen cuota, pero aún no hay dos favoritos para elegir el más claro de la noche.";
  return {
    pre: day ? `${day.charAt(0).toUpperCase()}${day.slice(1)}: ` : "",
    figure: String(n),
    post: named
      ? ` ${noun}, con ${displayLastName(named.red.name) || named.red.name} contra ${
          displayLastName(named.blue.name) || named.blue.name
        } como estelar`
      : ` ${noun} en la cartelera`,
    lede,
    winnerCorner: null,
  };
}
