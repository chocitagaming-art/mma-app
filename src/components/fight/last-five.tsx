import { ResultMark, type FightResult } from "@/components/broadcast/result-mark";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatMethod } from "@/lib/format";
import type { LastFive, LastFiveFight } from "@/lib/queries/fight-last-five";

// [d-19] «Últimas 5 · la más reciente primero»: the wide row of the face-off's
// tape (mock-up A, .tape--wide). Five squares per corner, newest first, the
// surname beside them. Each square carries its fight in words (result, rival,
// method, date and promotion) as its accessible name and its tooltip. No
// server-only import: /fights/[id] draws it from the server and
// /enfrentamiento from its client component.

const RESULT_WORD: Record<FightResult, string> = {
  win: "Victoria",
  loss: "Derrota",
  draw: "Empate",
  nc: "Sin resultado",
};

/** «Victoria ante Dan Hooker · KO/TKO (golpes) · 12 jul 2025 · UFC». */
export function lastFiveFightLabel(fight: LastFiveFight): string {
  const parts = [`${RESULT_WORD[fight.result]} ante ${fight.opponent ?? "rival desconocido"}`];
  if (fight.method?.trim()) parts.push(formatMethod(fight.method));
  parts.push(formatDate(fight.date));
  parts.push(fight.promotion);
  return parts.join(" · ");
}

function Squares({ fights, name }: { fights: LastFiveFight[]; name: string }) {
  return (
    <ol className="racha racha--l5" aria-label={`${name}: de la más reciente a la más antigua`}>
      {fights.map((fight, i) => {
        const label = lastFiveFightLabel(fight);
        return (
          <li key={`${fight.date}-${fight.fightId ?? "x"}-${i}`} title={label}>
            <ResultMark result={fight.result} label={label} role="img" />
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The row, or nothing. Drawn only when BOTH corners have at least one fight:
 * a missing side is never drawn as a gap (a failed read arrives as null).
 */
export function LastFiveCell({
  lastFive,
  redName,
  blueName,
}: {
  lastFive: LastFive | null | undefined;
  redName: string;
  blueName: string;
}) {
  if (!lastFive || lastFive.red.length === 0 || lastFive.blue.length === 0) return null;
  const red = displayLastName(redName) || redName;
  const blue = displayLastName(blueName) || blueName;
  return (
    <div className="ctape__c ctape__c--wide" data-last-five>
      <span className="k lbl">Últimas 5 · la más reciente primero</span>
      <span className="v l l5">
        <span className="l5__n" aria-hidden="true">
          {red}
        </span>
        <Squares fights={lastFive.red.slice(0, 5)} name={redName} />
      </span>
      <span className="v r l5">
        <Squares fights={lastFive.blue.slice(0, 5)} name={blueName} />
        <span className="l5__n" aria-hidden="true">
          {blue}
        </span>
      </span>
    </div>
  );
}
