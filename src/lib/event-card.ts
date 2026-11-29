import type { FightResult } from "@/components/broadcast/result-mark";
import { displayLastName } from "@/lib/fight-headline";
import { isNoContestMethod } from "@/lib/fight-result";
import { formatMethod } from "@/lib/format";
import { marketFavorite } from "@/lib/odds";
import type { EventBout } from "@/lib/types";

// The event page in the Retransmisión design (s22, tanda 4, part «evento»,
// final/v2/evento-pasado.html and evento-proximo.html): what it WRITES from the
// data. Pure, so every rule has its case in event-card.test.ts. Nothing here is
// invented: no result → no headline, no fight_bonuses rows → no bonus line.

/** «UFC Fight Night: Prochazka vs. Stirling» → the series (rótulo) and the fight (h1). */
export function splitEventName(name: string): { series: string | null; title: string } {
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

export type TallyCell = "hit" | "miss" | "even" | "none";
export type FavoriteTally = { ok: number; n: number; even: number; noOdds: number; cells: TallyCell[] };

/** How many fights the bookmakers' favourite won (past event). null with nothing to count. */
export function favoriteTally(bouts: EventBout[]): FavoriteTally | null {
  const cells: TallyCell[] = [];
  for (const b of bouts) {
    const pick = cardPick(b);
    if (pick.kind === "none") cells.push("none");
    else if (pick.kind === "even") cells.push("even");
    else if (pick.hit == null) cells.push("none");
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
    cells,
  };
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
        ? ` Era el favorito de las casas, con un ${pick.pct} %.`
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

  const verb = how === "KO/TKO" ? "tumba a" : how === "Sumisión" ? "somete a" : "gana a";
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
/** A fighter's last UFC fights before the event: newest first, at most five. */
export type FighterForm = { fights: FormFight[]; total: number };

/** «Llegaba con 2 victorias seguidas · sus 3 combates en la UFC». null without fights. */
export function formSummary(
  form: FighterForm,
  when: "past" | "upcoming",
): { lead: string; strong: string; count: string } | null {
  const { fights, total } = form;
  if (fights.length === 0) return null;
  const first = fights[0].result;
  let run = 0;
  while (run < fights.length && fights[run].result === first) run++;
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
