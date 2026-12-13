import { displayLastName } from "@/lib/fight-headline";
import type { JudgesDecision } from "@/lib/live-judges";
import type { EventBout } from "@/lib/types";

/**
 * [n-20] The judges' scoreboard (option 8B): one line per corner, one column
 * per judge, and each judge's winner in ink. The scoreboard of the state line
 * («head», as tall as its figure) and the card's row («row»).
 */
export function JudgesBoard({ bout, judges, at }: { bout: EventBout; judges: JudgesDecision; at: "head" | "row" }) {
  const corner = (side: "red" | "blue") => {
    const i = side === "red" ? 0 : 1;
    const name = bout[side].name;
    return (
      <tr>
        <th scope="row">
          <span className={side === "red" ? "mk mk--r" : "mk mk--b"} aria-hidden="true" />
          {displayLastName(name) || name}
        </th>
        {judges.cards.map((card, judge) => (
          <td key={judge} className={card[i] > card[1 - i] ? "on" : undefined}>
            {card[i]}
          </td>
        ))}
      </tr>
    );
  };
  return (
    <table className={`jb jb--${at}`} aria-label="Tarjetas de los tres jueces">
      <tbody>
        {corner("red")}
        {corner("blue")}
      </tbody>
    </table>
  );
}
