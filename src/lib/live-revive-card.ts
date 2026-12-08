import { mainBoutOf } from "@/lib/event-card";
import { groupBoutsBySegment, type BoutSection } from "@/lib/event-sections";
import { fightDurationSeconds } from "@/lib/fight-grip";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import { fichaFilmRoundStrikes } from "@/lib/film-ficha";
import { countryNameEs } from "@/lib/flags";
import { favoriteOf, type EventForecasts } from "@/lib/forecasts";
import { formatMethod, formatRecord, formatWeightClass } from "@/lib/format";
import { modelTally, alignForecasts, type TallyRow } from "@/lib/model-tally";
import type { CardRoundRow } from "@/lib/queries/card-round-stats";
import { ROUND_SECONDS, type ReviveFight, type ReviveFighter, type ReviveRound } from "@/lib/live-revive";
import type { EventBout, EventBoutFighter, LastEventResults } from "@/lib/types";

// [d-20] «Revive la última»: the last card, as the replay plays it (lib/
// live-revive.ts). Server only (loadLiveExtras' data in, plain JSON out to the
// client player): no model % leaves the server behind the Pro switch, exactly
// as previaView does (lib/live-sala.ts).
//
//   · ORDER: as the night was fought, earliest first: early prelims, prelims,
//     main card, each segment from its first fight (the highest bout order) to
//     its last; the main event closes it.
//   · Only REAL data. A fight with no result is left out; a fight whose record
//     per round is not WHOLE (fichaFilmRoundStrikes' rule: both corners in every
//     round up to the official end) has no film, only its result; a fight with
//     no frozen forecast has no «Acierto/Fallo».
//   · The model's pick and verdict follow lib/model-tally.ts (the same rules as
//     the room's «El modelo acertó X de N»: swapped corners, «pareja barajada»,
//     «a la par» counts and is never a hit, a draw or a no contest is out).

const SEGMENT_LABEL: Record<string, string> = {
  early_prelims: "Preliminares tempranas",
  prelims: "Preliminares",
  main: "Cartelera estelar",
  cartelera: "Cartelera",
};
const EARLIEST_FIRST = ["early_prelims", "prelims", "main", "cartelera"];

const surname = (name: string) => displayLastName(name) || name;

function fighterOf(f: EventBoutFighter): ReviveFighter {
  const country = countryNameEs(f.nationality);
  const record = formatRecord(f.wins, f.losses, f.draws);
  return {
    name: surname(f.name),
    fullName: f.name,
    headshotUrl: f.headshotUrl,
    meta: country ? `${country} · ${record}` : record,
  };
}

/** The card's bouts in the order they were fought, with their segment's label. */
export function foughtOrder(sections: BoutSection[]): { bout: EventBout; segment: string }[] {
  const rank = (key: string) => {
    const i = EARLIEST_FIRST.indexOf(key);
    return i < 0 ? -1 : i; // an unknown segment goes first: never after the main event
  };
  return [...sections]
    .sort((a, b) => rank(a.key) - rank(b.key))
    .flatMap((s) => {
      // The sections come by bout order (1 = the main event): reversed, the first fight first.
      const bouts = [...s.bouts].sort((a, b) => (b.boutOrder ?? -Infinity) - (a.boutOrder ?? -Infinity));
      return bouts.map((bout) => ({ bout, segment: SEGMENT_LABEL[s.key] ?? s.label }));
    });
}

/** The official end as (round, seconds into it), only when the record of the end is whole. */
function officialEnd(bout: EventBout): { endRound: number; endSeconds: number } | null {
  const total = fightDurationSeconds(bout.endRound, bout.endTime);
  if (total == null || bout.endRound == null) return null;
  const endSeconds = total - (bout.endRound - 1) * ROUND_SECONDS;
  if (endSeconds < 0 || endSeconds > ROUND_SECONDS) return null;
  return { endRound: bout.endRound, endSeconds };
}

/** The record per round of one fight, or [] when it is not whole (then no film). */
function roundsOf(bout: EventBout, rows: readonly CardRoundRow[], endRound: number | null): ReviveRound[] {
  const own = rows.filter((r) => r.fightId === bout.fightId);
  const { rounds, source } = fichaFilmRoundStrikes([], own, bout.red.id, bout.blue.id, endRound);
  if (source !== "acta") return [];
  const td = (fighterId: number | null, round: number) =>
    own.find((r) => r.fighterId === fighterId && r.round === round)?.takedownsLanded ?? 0;
  return rounds.map((r) => ({
    red: r.red.ssl,
    blue: r.blue.ssl,
    redTd: Math.max(0, td(bout.red.id, r.round)),
    blueTd: Math.max(0, td(bout.blue.id, r.round)),
  }));
}

/**
 * The replay's card, or null when there is nothing to replay: no record read
 * (`rows` null: the read failed → no player, «Así acabó la última» stays), or
 * no fight with a result. `pro` is lib/pro.ts' switch: on, no % at all.
 */
export function reviveCard(
  event: LastEventResults,
  rows: readonly CardRoundRow[] | null,
  forecasts: EventForecasts | null,
  pro: boolean,
): ReviveFight[] | null {
  if (rows == null) return null;
  const sections = event.sections?.length ? event.sections : groupBoutsBySegment(event.bouts);
  const all = sections.flatMap((s) => s.bouts);
  const main = mainBoutOf(all);
  const tallyRows: TallyRow[] = all.map((bout) => ({
    bout,
    outcome: boutOutcome({ winnerId: bout.winnerId, method: bout.method, redId: bout.red.id, blueId: bout.blue.id }),
  }));
  const pByFight = forecasts ? alignForecasts(tallyRows, forecasts.model) : new Map<number, number>();
  const hits = forecasts ? modelTally(tallyRows, forecasts.model).hits : new Map<number, boolean | null>();

  const fights: ReviveFight[] = [];
  for (const { bout, segment } of foughtOrder(sections)) {
    const outcome = boutOutcome({ winnerId: bout.winnerId, method: bout.method, redId: bout.red.id, blueId: bout.blue.id });
    if (outcome == null) continue;
    const end = officialEnd(bout);
    const rounds = roundsOf(bout, rows, end?.endRound ?? null);
    const p = pByFight.get(bout.fightId);
    let model: ReviveFight["model"] = null;
    if (p != null) {
      const fav = favoriteOf(p);
      const hit = hits.get(bout.fightId);
      model = {
        corner: fav.corner,
        pct: pro ? null : fav.pct,
        verdict: hits.has(bout.fightId) ? (hit == null ? "even" : hit ? "hit" : "miss") : null,
      };
    }
    const fought = end?.endRound ?? rounds.length;
    fights.push({
      fightId: bout.fightId,
      segment: main && bout.fightId === main.fightId ? "Estelar" : segment,
      weightClass: bout.weightClass ? formatWeightClass(bout.weightClass) : null,
      red: fighterOf(bout.red),
      blue: fighterOf(bout.blue),
      scheduledRounds: Math.max(bout.scheduledRounds ?? 3, fought, 1),
      outcome,
      method: bout.method?.trim() ? formatMethod(bout.method) : null,
      endRound: end?.endRound ?? null,
      endSeconds: end?.endSeconds ?? null,
      rounds,
      model,
    });
  }
  return fights.length > 0 ? fights : null;
}
