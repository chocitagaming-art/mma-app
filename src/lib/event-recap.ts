import { isNoContestMethod } from "@/lib/fight-result";
import { mainBoutOf } from "@/lib/event-card";
import { buildNightFigures, methodKind, type NightBox } from "@/lib/event-figures";
import { displayLastName } from "@/lib/fight-headline";
import { formatMethod } from "@/lib/format";
import type { EventBout } from "@/lib/types";

// «La velada, contada» (crece-3, mock-up B, 2-ene-2027): up to four stories of
// a past event, written from our own data when the page opens. No AI and no
// stored text: a corrected result corrects its story.
// Rules: a story whose data is missing is not told; never an opinion, never a
// reason the database does not have; no fighter's gender is known, so no
// sentence uses a participle that would need it.

export type RecapStatRow = {
  fight_id: number;
  fighter_id: number;
  sig_strikes_landed: number | null;
  takedowns_landed: number | null;
  takedowns_attempted: number | null;
  control_time_seconds: number | null;
  knockdowns: number | null;
};
export type RecapCard = { fight_id: number; red_score: number; blue_score: number };
export type RecapFacts = { stats: RecapStatRow[]; cards: RecapCard[] };

export type RecapStoryKey =
  | "split"
  | "outstruck"
  | "control"
  | "comain"
  | "comeback"
  | "knockdowns"
  | "volume"
  | "takedowns";

export type RecapStory = {
  key: RecapStoryKey;
  /** `mark` is the red figure or word of the headline. */
  title: { pre: string; mark: string; post: string };
  /** `who` is drawn bold. */
  text: { pre: string; who: string; post: string };
  who: NonNullable<NightBox["who"]>;
};

export const MAX_STORIES = 4;
/** Fewer than this is not a recap. */
export const MIN_STORIES = 3;
const MIN_STRIKE_GAP = 10;
const MIN_CONTROL = 300;
const MIN_KNOCKDOWNS = 2;
const MIN_STRIKES = 100;
const MIN_TAKEDOWNS = 5;
/** With official figures still missing after this many days, it is told without them. */
const DAYS_TO_WAIT = 3;

const WORDS = ["cero", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const times = (n: number) => (n === 1 ? "una vez" : `${WORDS[n] ?? n} veces`);
const lastName = (name: string) => displayLastName(name) || name;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** «por decisión unánime», «por KO/TKO (golpes)», «por sumisión (mataleón)». */
const byMethod = (method: string) => {
  const words = formatMethod(method);
  return `por ${words.startsWith("KO") ? words : words.charAt(0).toLowerCase() + words.slice(1)}`;
};

type Side = { bout: EventBout; corner: "red" | "blue"; w: RecapStatRow | null; l: RecapStatRow | null };

/**
 * Every result in with its method, none provisional: a no contest WITH a winner
 * is ESPN's first guess, and a KO or a submission WITHOUT one is half a result.
 */
function resultsAreFinal(bouts: EventBout[]): boolean {
  return bouts.every((b) => {
    if (!b.method?.trim()) return false;
    if (b.winnerId != null) return !isNoContestMethod(b.method);
    const kind = methodKind(b.method, null);
    return kind !== "ko" && kind !== "sub";
  });
}

export function buildEventRecap({
  bouts: all,
  facts,
  eventDate,
  now,
}: {
  bouts: EventBout[];
  facts: RecapFacts | null;
  eventDate: string | null;
  now: Date;
}): RecapStory[] | null {
  const bouts = all.filter((b) => b.status !== "cancelled");
  const main = mainBoutOf(bouts);
  // Without bout_order the main event is a guess and the co-main is unknown.
  if (!facts || !eventDate || !main || main.boutOrder == null || !resultsAreFinal(bouts)) return null;

  const statOf = (b: EventBout, id: number | null) =>
    facts.stats.find((s) => s.fight_id === b.fightId && s.fighter_id === id) ?? null;
  // A row can be there with its figures still empty.
  const everyone = (known: (s: RecapStatRow) => boolean) =>
    bouts.every((b) => [b.red.id, b.blue.id].every((id) => {
      const s = statOf(b, id);
      return s != null && known(s);
    }));
  const complete = everyone((s) => s.sig_strikes_landed != null);
  const days = (now.getTime() - Date.parse(`${eventDate.slice(0, 10)}T00:00:00Z`)) / 86_400_000;
  if (!complete && !(days >= DAYS_TO_WAIT)) return null;

  // The main event has its own block on top, and every story has a winner.
  const sides: Side[] = bouts.flatMap((bout) => {
    if (bout === main || bout.winnerId == null) return [];
    const corner = bout.winnerId === bout.red.id ? "red" : bout.winnerId === bout.blue.id ? "blue" : null;
    if (!corner) return [];
    const [win, lose] = corner === "red" ? [bout.red, bout.blue] : [bout.blue, bout.red];
    return [{ bout, corner, w: statOf(bout, win.id), l: statOf(bout, lose.id) }];
  });
  const names = (s: Side) => {
    const [win, lose] = s.corner === "red" ? [s.bout.red, s.bout.blue] : [s.bout.blue, s.bout.red];
    return { full: win.name, short: lastName(win.name), rival: lastName(lose.name), rivalFull: lose.name, win };
  };
  const potn = (s: Side) => (names(s).win.isPotn ? " Actuación de la noche." : "");

  const stories: RecapStory[] = [];
  const used = new Set<number>();
  /** The best candidate whose bout has no story yet, by `score` (ties: the higher bout of the card). */
  const tell = (
    key: RecapStoryKey,
    score: (s: Side) => number | null,
    write: (s: Side, value: number) => Pick<RecapStory, "title" | "text"> | null,
  ) => {
    if (stories.length >= MAX_STORIES) return;
    const ranked = sides
      .flatMap((s) => {
        const value = used.has(s.bout.fightId) ? null : score(s);
        return value == null ? [] : [{ s, value }];
      })
      .sort((a, b) => b.value - a.value || (a.s.bout.boutOrder ?? 99) - (b.s.bout.boutOrder ?? 99));
    for (const { s, value } of ranked) {
      const story = write(s, value);
      if (!story) continue;
      used.add(s.bout.fightId);
      const { win } = names(s);
      stories.push({
        key,
        ...story,
        text: { ...story.text, post: story.text.post + potn(s) },
        who: { name: win.name, headshotUrl: win.headshotUrl, corner: s.corner, division: s.bout.weightClass },
      });
      return;
    }
  };

  // 1 · The judges split. Only with the three cards, and only if they agree with the winner.
  const isSplit = (b: EventBout) => b.winnerId != null && formatMethod(b.method) === "Decisión dividida";
  const splits = bouts.filter(isSplit).length;
  tell(
    "split",
    (s) => (isSplit(s.bout) ? 0 : null),
    (s) => {
      const cards = facts.cards
        .filter((c) => c.fight_id === s.bout.fightId)
        .map((c) => (s.corner === "red" ? [c.red_score, c.blue_score] : [c.blue_score, c.red_score]));
      const won = cards.filter(([a, b]) => a > b).map(([a, b]) => `${a}-${b}`);
      const lost = cards.filter(([a, b]) => b > a).map(([a, b]) => `${b}-${a}`);
      if (cards.length !== 3 || won.length !== 2 || lost.length !== 1) return null;
      const { full, rival } = names(s);
      const two = won[0] === won[1] ? `dos tarjetas de ${won[0]}` : `tarjetas de ${won[0]} y ${won[1]}`;
      return {
        title:
          splits === 1
            ? { pre: "Un combate ", mark: "dividió", post: " a los jueces" }
            : { pre: "Los jueces, divididos ", mark: String(splits), post: " veces" },
        text: {
          pre: splits === 1 ? "" : "En una, ",
          who: full,
          post: ` ganó a ${rival} con ${two}. La tercera, ${lost[0]}, fue para ${rival}.`,
        },
      };
    },
  );

  // 2 · Won landing fewer significant strikes.
  tell(
    "outstruck",
    (s) => {
      if (s.w?.sig_strikes_landed == null || s.l?.sig_strikes_landed == null) return null;
      const gap = s.l.sig_strikes_landed - s.w.sig_strikes_landed;
      return gap >= MIN_STRIKE_GAP ? gap : null;
    },
    (s, gap) => {
      const n = names(s);
      return {
        title: { pre: `${n.short} ganó con `, mark: String(gap), post: " golpes menos" },
        text: {
          pre: "",
          who: n.full,
          post: ` conectó ${s.w?.sig_strikes_landed} golpes significativos y ${n.rivalFull}, ${s.l?.sig_strikes_landed}.`,
        },
      };
    },
  );

  // 3 · The longest control. «Quien más» only if everybody's is known and nobody, loser or main event, had more.
  const controlKnown = everyone((s) => s.control_time_seconds != null);
  const longest = Math.max(0, ...facts.stats.map((s) => s.control_time_seconds ?? 0));
  tell(
    "control",
    (s) => ((s.w?.control_time_seconds ?? 0) >= MIN_CONTROL ? (s.w?.control_time_seconds as number) : null),
    (s, secs) => {
      const { full, short, rival } = names(s);
      return {
        title: { pre: `${short} sujetó `, mark: clock(secs), post: "" },
        text: {
          pre: "",
          who: full,
          post:
            controlKnown && secs === longest
              ? " fue quien más tiempo sujetó a su rival."
              : ` ganó a ${rival} ${byMethod(s.bout.method ?? "")}.`,
        },
      };
    },
  );

  // 4 · The co-main, unless «La noche, en N cifras» already tells that fight.
  const told = new Set((buildNightFigures(bouts)?.boxes ?? []).map((box) => box.who?.name));
  // A fight without its order could be the co-main itself: then nobody is.
  const comain = bouts.every((b) => b.boutOrder != null)
    ? bouts.filter((b) => b !== main).sort((a, b) => (a.boutOrder as number) - (b.boutOrder as number))[0]
    : undefined;
  tell(
    "comain",
    (s) => (s.bout === comain && !told.has(names(s).full) ? 0 : null),
    (s) => {
      const { full, short, rival } = names(s);
      const { method, endRound, endTime } = s.bout;
      if (!method?.trim()) return null;
      const kind = methodKind(method, s.bout.winnerId);
      const finish = (kind === "ko" || kind === "sub") && endRound != null;
      const at = finish && /^\d{1,2}:\d{2}$/.test((endTime ?? "").trim()) ? ` a los ${endTime?.trim()}` : "";
      return {
        title: finish
          ? { pre: `${short} acabó en el `, mark: endRound === 1 ? "1.º" : `${endRound}.º`, post: "" }
          : { pre: `${short} ganó el `, mark: "coestelar", post: "" },
        text: { pre: "", who: full, post: ` venció a ${rival} ${byMethod(method)}${at}.` },
      };
    },
  );

  // Spares, for the nights without the four above. First, a knockdown against before winning.
  tell(
    "comeback",
    (s) => (s.l?.knockdowns ? s.l.knockdowns : null),
    (s, n) => {
      const { full, short, rival } = names(s);
      return {
        title: { pre: `${short} cayó y `, mark: "ganó", post: "" },
        text: {
          pre: `${rival} mandó a la lona ${times(n)} a `,
          who: full,
          post: `, que acabó ganando ${byMethod(s.bout.method ?? "")}.`,
        },
      };
    },
  );
  tell(
    "knockdowns",
    (s) => ((s.w?.knockdowns ?? 0) >= MIN_KNOCKDOWNS ? (s.w?.knockdowns as number) : null),
    (s, n) => {
      const { full, short, rival } = names(s);
      return {
        title: { pre: `${short} tumbó `, mark: String(n), post: ` veces a ${rival}` },
        text: { pre: "", who: full, post: ` mandó ${times(n)} a la lona a ${rival} y ganó ${byMethod(s.bout.method ?? "")}.` },
      };
    },
  );
  tell(
    "takedowns",
    (s) => ((s.w?.takedowns_landed ?? 0) >= MIN_TAKEDOWNS ? (s.w?.takedowns_landed as number) : null),
    (s, n) => {
      const { full, short, rival } = names(s);
      const tried = s.w?.takedowns_attempted;
      return {
        title: { pre: `${short} derribó `, mark: String(n), post: ` veces a ${rival}` },
        text: {
          pre: "",
          who: full,
          post: tried != null && tried > n ? ` acertó ${n} de sus ${tried} intentos de derribo.` : ` ganó ${byMethod(s.bout.method ?? "")}.`,
        },
      };
    },
  );
  tell(
    "volume",
    (s) => {
      const [w, l] = [s.w?.sig_strikes_landed, s.l?.sig_strikes_landed];
      return w != null && l != null && w >= MIN_STRIKES && w > l ? w : null;
    },
    (s, n) => {
      const { full, short, rival } = names(s);
      return {
        title: { pre: `${short} conectó `, mark: String(n), post: " golpes" },
        text: { pre: "", who: full, post: ` superó a ${rival} en golpes significativos: ${n}\u00a0a\u00a0${s.l?.sig_strikes_landed}.` },
      };
    },
  );

  return stories.length >= MIN_STORIES ? stories : null;
}
