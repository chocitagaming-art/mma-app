import { judgePlates } from "@/lib/fight-frame";
import type { FightScorecard } from "@/lib/types";

// pc-orden (owner, option A «Retransmisión», 8-dic-2026): the judges' cards as
// plates (.ref, combate-marco.css), in place of the old FightOfficials list in
// Tailwind and mono type. The rule of BE8 stays: the score is tinted with the
// corner the judge scored the winner, and without an official winner no corner
// is claimed (lib/fight-frame.ts, judgePlates). The referee is already in the
// face-off's panel.
export function JudgePlates({ scorecards, oriented }: { scorecards: FightScorecard[]; oriented: boolean }) {
  const plates = judgePlates(scorecards, oriented);
  if (plates.length === 0) return null;
  return (
    <div className="ref" role="group" aria-label="Tarjetas de los jueces">
      <p className="lbl ref__k">Tarjetas de los jueces</p>
      <ul className="ref__l">
        {plates.map((p) => (
          <li className="ref__c" key={p.key} data-corner={p.corner ?? "none"}>
            <span className="lbl">{p.judge}</span>
            <b className="num">{p.score}</b>
          </li>
        ))}
      </ul>
      {!oriented ? <p className="ref__note">Sin ganador oficial: no consta a qué esquina fue cada nota.</p> : null}
    </div>
  );
}
