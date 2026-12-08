import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Fig, Titular } from "@/components/broadcast/titular";
import { otherMeetings } from "@/lib/fight-frame";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatMethod, formatWeightClass } from "@/lib/format";
import { classifyDirectMatchup, describeMatchupTies, summarizeDirectMatchups } from "@/lib/matchup-history";
import type { DirectMatchupFight } from "@/lib/types";

// pc-orden · slot 9 of /fights/[id], «Sus peleas entre ellos» (owner, option A,
// 8-dic-2026). Only when the pair met MORE than this once: then every meeting,
// newest first, THIS one marked «Este combate» and the others with a visible
// button-plate «Ver la pelea». 🪤 Neither red nor blue on the winner: the corner
// of another night is not today's (the rule of /enfrentamiento's history).

type Pair = { id: number; name: string };

export function FightHeadToHead({
  fightId,
  red,
  blue,
  current,
  meetings,
}: {
  fightId: number;
  red: Pair;
  blue: Pair;
  /** THIS fight with its fresh result (getFightDetail), not the 5-minute list's copy. */
  current: DirectMatchupFight;
  meetings: DirectMatchupFight[];
}) {
  const others = otherMeetings(meetings, fightId);
  if (others.length === 0) return null;
  const fought = current.winnerId != null || current.method != null;
  const rows = [...(fought ? [current] : []), ...others].sort(
    (a, b) => (b.eventDate ?? "").localeCompare(a.eventDate ?? "") || b.fightId - a.fightId,
  );
  const summary = summarizeDirectMatchups(rows, red.id, blue.id);
  const n = rows.length;
  // One fighter won every meeting: the headline says who (the mock-up's «y ganó Topuria»).
  const sweep =
    summary.redWins === n ? red.name : summary.blueWins === n ? blue.name : null;
  const name = (full: string) => displayLastName(full) || full;
  return (
    <section className="band band--2" id="previos" aria-labelledby="pv-t">
      <div className="wrap">
        <Rotulo id="pv-t" title="Sus peleas entre ellos" meta={<b>En la UFC</b>} />
        <Titular
          secondary
          lede={
            <>
              {name(red.name)} <b>{summary.redWins}</b>–<b>{summary.blueWins}</b> {name(blue.name)} ·{" "}
              {describeMatchupTies(summary)}
            </>
          }
        >
          Se han cruzado <Fig tone="plain">{n}</Fig>&nbsp;{n === 1 ? "vez" : "veces"}
          {sweep ? `, y ${n === 1 ? "ganó" : "las ganó todas"} ${name(sweep)}` : null}
        </Titular>
        <ol className="hd">
          {rows.map((m) => {
            const outcome = classifyDirectMatchup(m, red.id, blue.id);
            const winner = outcome === "redWin" ? red.name : outcome === "blueWin" ? blue.name : null;
            const here = m.fightId === fightId;
            return (
              <li key={m.fightId}>
                <div className="hd__w">
                  <span className={winner ? "plate plate--win" : "plate plate--dim"}>
                    {winner ? "Gana" : outcome === "draw" ? "Empate" : outcome === "nc" ? "Sin resultado" : "Aún no"}
                  </span>
                  {winner ? <b>{name(winner)}</b> : null}
                </div>
                <div className="hd__m">
                  <b>
                    {m.method ? formatMethod(m.method) : "Método no disponible"} · Asalto {m.endRound ?? "—"} ·{" "}
                    {m.endTime ?? "—"}
                  </b>
                  <span>
                    {m.eventName ?? "Evento desconocido"} · {formatDate(m.eventDate)}
                    {m.weightClass ? ` · ${formatWeightClass(m.weightClass)}` : ""}
                    {here ? <span className="plate plate--dim hd__here">Este combate</span> : null}
                  </span>
                </div>
                {here ? null : (
                  <Link className="btn btn--go hd__go" href={`/fights/${m.fightId}`}>
                    Ver la pelea<span className="sr"> del {formatDate(m.eventDate)}</span>
                    <ArrowIcon />
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
