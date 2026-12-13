import type { ModelWhy } from "@/lib/live-why";

/**
 * [t6-4] Mejora 1 (option 1 of maqueta-t6-4-directo-4-mejoras.html): «Por qué
 * el modelo va con X», up to three lines, all in his favour ([n-18]), each with
 * his corner's mark and colour and the name in bold, and where they come from. Goes inside
 * the AHORA cell, under the casas/modelo bar (LivePrediction's `why`): on the
 * phone that is after the player, so it never pushes it. Static: no motion.
 */
export function LiveWhy({ why }: { why: ModelWhy }) {
  return (
    <div className="why">
      <p className="lbl why__h">Por qué el modelo va con {why.pick.name}</p>
      <ul className="why__l">
        {why.lines.map((line, i) => (
          <li key={i} className={line.side === "red" ? "why--r" : "why--b"}>
            <i className={`mk ${line.side === "red" ? "mk--r" : "mk--b"}`} aria-hidden="true" />
            <span>{line.segs.map((seg, j) => (typeof seg === "string" ? seg : <b key={j}>{seg.b}</b>))}</span>
          </li>
        ))}
      </ul>
      <p className="why__f">Lo que más pesó a su favor en el pronóstico guardado antes de la velada.</p>
    </div>
  );
}
