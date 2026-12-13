import type { CSSProperties } from "react";
import { displayLastName } from "@/lib/fight-headline";
import type { JudgesDecision } from "@/lib/live-judges";
import type { EventBout } from "@/lib/types";

/**
 * [n-20] The judges' scoreboard (option 8B): one line per corner, one column
 * per judge, and each judge's winner in ink. The scoreboard of the state line
 * («head», as tall as its figure) and the card's row («row»).
 */
export function JudgesBoard({ bout, judges, at }: { bout: EventBout; judges: JudgesDecision; at: "head" | "row" }) {
  const surname = (side: "red" | "blue") => displayLastName(bout[side].name) || bout[side].name;
  // the longest surname sizes both on the phone's state line (--jb-n, directo-cabecera.css)
  const longest = Math.max(surname("red").length, surname("blue").length);
  const corner = (side: "red" | "blue") => {
    const i = side === "red" ? 0 : 1;
    return (
      <tr>
        <th scope="row">
          <span className={side === "red" ? "mk mk--r" : "mk mk--b"} aria-hidden="true" />
          {surname(side)}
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
    <table
      className={`jb jb--${at}`}
      style={at === "head" ? ({ "--jb-n": longest } as CSSProperties) : undefined}
      aria-label="Tarjetas de los tres jueces"
    >
      <tbody>
        {corner("red")}
        {corner("blue")}
      </tbody>
    </table>
  );
}
