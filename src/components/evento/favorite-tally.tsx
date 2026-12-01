import { displayLastName } from "@/lib/fight-headline";
import { favoriteTally, type FavoriteTally } from "@/lib/event-card";
import type { BoutSection } from "@/lib/event-sections";

// «Favorito de las casas» of a past event (final/v2/evento-pasado.html §1): how
// many fights the bookmakers' favourite won, fight by fight in card order, and
// by section. It is the market, never the model (rotulo-casas): when the model
// keeps its prediction before each event, its hits will go in a box of its own.
// `note`: a closing line under the split, only the home's (portada-res, v2
// §3); /eventos/[id] does not pass it.
export function FavoriteTallyBox({
  tally,
  sections,
  note,
}: {
  tally: FavoriteTally;
  sections: BoutSection[];
  note?: string;
}) {
  const extra = [
    tally.even > 0 ? `${tally.even === 1 ? "Una igualada" : `${tally.even} igualadas`}` : null,
    tally.noOdds > 0 ? `${tally.noOdds === 1 ? "una sin cuota" : `${tally.noOdds} sin cuota`}` : null,
    // With odds but nobody won (a draw, a no contest): not «sin cuota».
    tally.noDecision > 0 ? `${tally.noDecision === 1 ? "una sin ganador" : `${tally.noDecision} sin ganador`}` : null,
    // No winner and no method YET (still to be fought, or not written): not a draw.
    tally.pending > 0
      ? `${tally.pending === 1 ? "una sin resultado todavía" : `${tally.pending} sin resultado todavía`}`
      : null,
  ].filter(Boolean);
  const bouts = sections.flatMap((s) => s.bouts);
  const splits = sections
    .map((s) => ({ label: s.label, t: favoriteTally(s.bouts) }))
    .filter((s): s is { label: string; t: FavoriteTally } => s.t != null);
  const extraText = extra.length
    ? ` ${(extra.length > 1 ? `${extra.slice(0, -1).join(", ")} y ${extra.at(-1)}` : extra[0]!).replace(/^./, (c) => c.toUpperCase())}.`
    : "";
  return (
    <aside className="acierto" aria-labelledby="ac-t">
      <p className="acierto__k lbl" id="ac-t">
        Favorito de las casas
      </p>
      <p className="acierto__n">
        {tally.ok}
        <span className="acierto__de">/{tally.n}</span>
      </p>
      <p className="acierto__t">
        peleas ganadas por el favorito de las casas, de las {tally.n} que tenían favorito.{extraText}
      </p>
      <ol className="acierto__cells" aria-label="Ganó o no el favorito, pelea a pelea, en el orden de la cartelera">
        {tally.cells.map((cell, i) => {
          const b = bouts[i];
          const who = b
            ? `${displayLastName(b.red.name) || b.red.name} contra ${displayLastName(b.blue.name) || b.blue.name}`
            : "";
          const label =
            cell === "hit"
              ? `${who}: ganó el favorito`
              : cell === "miss"
                ? `${who}: sorpresa`
                : cell === "even"
                  ? `${who}: cuotas igualadas`
                  : cell === "nodecision"
                    ? `${who}: sin ganador`
                    : cell === "pending"
                      ? `${who}: sin resultado todavía`
                      : `${who}: sin cuota`;
          return (
            <li key={i}>
              <span
                className={cell === "hit" ? "res res--v" : cell === "miss" ? "res res--d" : "res res--n"}
                role="img"
                title={label}
                aria-label={label}
              >
                {cell === "hit" || cell === "miss" ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={cell === "hit" ? "M20 6.5 9.5 17 4 11.5" : "M17 7 7 17M7 7l10 10"} />
                  </svg>
                ) : (
                  "–"
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {splits.length > 1 ? (
        // Three sections (UFC 333): «Preliminares iniciales» does not fit a
        // third of the box, so each section takes a row of its own.
        <dl className={splits.length > 2 ? "acierto__split acierto__split--rows" : "acierto__split"}>
          {splits.map((s) => (
            <div key={s.label}>
              <dt className="lbl">{s.label}</dt>
              <dd>
                {s.t.ok} de {s.t.n}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? <p className="acierto__nota">{note}</p> : null}
    </aside>
  );
}
