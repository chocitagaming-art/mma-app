import {
  buildFightGripView,
  gripSegments,
  type FightGripViewInput,
  type GripSegment,
} from "@/lib/fight-grip-view";

// «Agarrados o de pie», the table (slot 8, «las cifras completas»; mock-up
// option A, maqueta-combate/opcion-a.html .mir--s). It was the <details> of
// FightGrip; the drawing went to «La pelea» (acta-film.tsx) and the figures
// come here: one row per round and the whole fight, three columns (red holds,
// nobody, blue holds). The arithmetic is lib/fight-grip-view.ts, untouched.
// 🪤 A round without the record is said, never written as 0:00.

function cell(segments: GripSegment[], corner: GripSegment["corner"]) {
  const s = segments.find((x) => x.corner === corner);
  if (!s) return { clock: "0:00", pct: "0 %" };
  // a measured second never reads «0 %» (fight-grip.tsx, 494 fights)
  const pct = s.seconds > 0 && s.share * 100 < 1 ? "<1 %" : `${s.percent} %`;
  return { clock: s.clock, pct };
}

export function GripTable(props: FightGripViewInput) {
  const view = buildFightGripView(props);
  if (!view) return null;
  const { redLastName, blueLastName, headline } = view;
  // one round fought: its row IS the fight's, so only the fight's (mock-up, 3422)
  const rounds = view.rounds.length > 1 ? view.rounds : [];
  const rows = [
    ...rounds.map((r) => ({
      key: `r${r.round}`,
      label:
        r.covers && r.covers.length > 1
          ? `Asaltos ${r.covers[0]}-${r.covers[r.covers.length - 1]}`
          : `Asalto ${r.round}`,
      segments: r.split ? gripSegments(r.split) : null,
      unmeasured: r.unmeasured,
    })),
    {
      key: "total",
      label: `Combate · ${view.totalClock}`,
      segments: view.segments,
      unmeasured: undefined,
    },
  ];
  return (
    <div
      className="pacta__tw"
      tabIndex={0}
      role="region"
      aria-label={`Agarrados o de pie, ${redLastName} contra ${blueLastName}`}
    >
      <table className="pacta__tbl" data-testid="grip-table">
        <caption>Agarrados o de pie</caption>
        <thead>
          <tr>
            <th scope="col">Tramo</th>
            <th scope="col" className="pacta__tr">
              {redLastName} sujeta
            </th>
            <th scope="col">Nadie</th>
            <th scope="col" className="pacta__tb">
              {blueLastName} sujeta
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={row.key === "total" ? "pacta__tot" : undefined}
            >
              <th scope="row">{row.label}</th>
              {row.segments ? (
                (["red", "nobody", "blue"] as const).map((corner) => {
                  const c = cell(row.segments as GripSegment[], corner);
                  return (
                    <td key={corner}>
                      {c.clock}
                      <small>{c.pct}</small>
                    </td>
                  );
                })
              ) : (
                <td colSpan={3}>
                  {row.unmeasured === "no-cuadra"
                    ? "Los datos de este asalto no cuadran"
                    : "Sin acta de este asalto"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {/* [d-19] The grip's story in words (FightGrip's headline, retired
          with its flat bar on 8-dic): who held whom, and how much of the
          fight was fought held. Under the table, over its note. */}
      <p className="pacta__th" data-testid="grip-headline">
        <b>{headline.headline}</b>
        {headline.grappledLine ? <span>{headline.grappledLine}</span> : null}
        {headline.note ? <span>{headline.note}</span> : null}
      </p>
      <p className="pacta__tn">
        Sujeto = en el suelo o contra la valla, sin poder soltarse. Nadie =
        ninguno de los dos sujeta al otro. Fuente: acta oficial (UFCStats).
      </p>
    </div>
  );
}
