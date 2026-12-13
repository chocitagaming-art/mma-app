import Link from "next/link";

import { LIVE_ROW_LAYOUT } from "@/components/live/live-row-layout";
import { displayLastName } from "@/lib/fight-headline";
import { formatMethod } from "@/lib/format";
import { methodOf } from "@/lib/live-judges";
import { hasResultLine, noWinnerWords } from "@/lib/live-ticker";
import type { LiveRow } from "@/lib/live-view-types";

// [n-20] A FINISHED fight while the night is on, in one line (option 1A of the
// owner's page, 13-dic): its number, who beat whom, how, and under it the
// judges' cards or the round and the time. The night over, the card goes back
// to LiveBoutRow. Same link, data-testid and `.fr` as the full row: the drop
// (drop-memory.ts) and the e2e find it the same way.

const CHECK = "M20 6.5 9.5 17 4 11.5";
const CROSS = "M17 7 7 17M7 7l10 10";

const last = (name: string) => displayLastName(name) || name;

/** «28-29, 29-28, 29-28»: the winner's figure first (the red corner's in a draw). */
function cardsText({ judges, outcome }: LiveRow): string | null {
  return judges ? judges.cards.map(([r, b]) => (outcome === "blue" ? `${b}-${r}` : `${r}-${b}`)).join(", ") : null;
}

export function LiveLineRow({ row }: { row: LiveRow }) {
  const { bout, outcome, pick } = row;
  const red = last(bout.red.name);
  const blue = last(bout.blue.name);
  const won = outcome === "red" || outcome === "blue";
  const method = methodOf(row);
  // boutOutcome calls a KO whose winner is still missing a draw: that is not «Empate».
  const missing = outcome == null || (outcome === "draw" && !hasResultLine(row));
  const how = missing ?"Sin ganador aún" : won ? (method ? formatMethod(method) : null) : noWinnerWords(row);
  const when = [bout.endRound ? `R${bout.endRound}` : null, bout.endTime].filter(Boolean).join(" · ");
  const hit = pick.kind === "fav" ? pick.hit : null;
  return (
    <li data-fight={bout.fightId}>
      <Link
        href={`/fights/${bout.fightId}`}
        className={`${LIVE_ROW_LAYOUT.row} fr--fin frl`}
        data-testid="bout-row"
        data-outcome={outcome ?? "pending"}
      >
        <span className="frl__n">
          <span className="sr">Combate </span>
          {row.position}
        </span>
        <span className="frl__w">
          {won ? (
            <>
              <b>{outcome === "red" ? red : blue}</b> gana a {outcome === "red" ? blue : red}
            </>
          ) : (
            <b>
              {red} – {blue}
            </b>
          )}
        </span>
        <span className="frl__m">
          <span>{how}</span> <small>{cardsText(row) ?? when}</small>
        </span>
        <span className="frl__p">
          {hit != null ? (
            <>
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d={hit ? CHECK : CROSS} />
              </svg>
              {hit ? "Favorito" : "Sorpresa"}
            </>
          ) : null}
        </span>
      </Link>
    </li>
  );
}
