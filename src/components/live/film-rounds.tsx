import type { FilmRound, FilmRoundCorner } from "@/lib/film-marks";

// [pelicula] 6-dic-2026 · the bars per round under the chart of «La película»
// (mock-up docs/experiments/2026-12-06-fallos-1105/directo-2-pelicula.html,
// option 2, .rb*). The owner took option 2 WITHOUT the faint line of total
// strikes («son demasiadas líneas y puede confundir»), so the chart keeps its
// two lines of significant strikes and only this block is added under it: per
// round, one row per corner (red on top, blue under), the full bar the
// significant strikes and the light one behind it the total strikes, with the
// figure «14/24». Without ESPN's totals the bar is the significant ones alone.
//
// One markup for the two films: /en-vivo (live-film.tsx, CSS
// directo-pelicula.css under .dir, prefix "film") and /fights/[id]
// (fight-film.tsx, CSS retransmision.css .pfilm block, prefix "pfilm"); each
// page keeps its own class names, so neither stylesheet reaches the other.
//
// Server-rendered, no state, no motion: it is redrawn by the page's refresh
// like the rest of the film. 🪤 No <div> inside the <p> heading (React #418).

type Names = { red: string; blue: string };

/** Width of a bar as a share of its cell, rounded so the markup is stable. */
const pct = (part: number, whole: number) => `${whole > 0 ? Math.round((1000 * Math.min(part, whole)) / whole) / 10 : 0}%`;

export function filmRoundsHaveTotals(rounds: readonly FilmRound[]): boolean {
  return rounds.some((r) => r.red.tsl != null || r.blue.tsl != null);
}

function sentence(r: FilmRound, names: Names): string {
  const side = (c: FilmRoundCorner, first: boolean) =>
    first
      ? `${c.ssl} ${c.ssl === 1 ? "golpe significativo" : "golpes significativos"}${c.tsl != null ? ` de ${c.tsl}` : ""}`
      : `${c.ssl}${c.tsl != null ? ` de ${c.tsl}` : ""}`;
  return `Asalto ${r.round}: ${names.red} ${side(r.red, true)}; ${names.blue} ${side(r.blue, false)}.`;
}

export function FilmRounds({
  rounds,
  names,
  prefix,
  source = "espn",
}: {
  rounds: readonly FilmRound[];
  names: Names;
  prefix: "film" | "pfilm";
  /**
   * [b-acta] 7-dic-2026: where the figures come from. "acta" (only the fight
   * page, with the official record per round: film-ficha.ts
   * fichaFilmRoundStrikes) adds «· acta oficial» to the heading, because the
   * chart above is ESPN's live count. /en-vivo never passes it.
   */
  source?: "acta" | "espn";
}) {
  if (rounds.length === 0) return null;
  const totals = filmRoundsHaveTotals(rounds);
  // one scale for every bar of the fight: the longest track (totals, or
  // significant strikes without them) is the full width of its cell
  const max = Math.max(1, ...rounds.flatMap((r) => [r.red, r.blue].map((c) => c.tsl ?? c.ssl)));
  const c = (name: string) => `${prefix}__${name}`;

  const row = (corner: FilmRoundCorner, side: "r" | "b") => {
    const track = corner.tsl ?? corner.ssl;
    return (
      <span className={`${c("rbr")} ${c("rbr")}--${side}`} aria-hidden="true">
        <span className={c("rbw")}>
          <span className={`${c("rbt")} ${c("rbt")}--${side}`} style={{ width: pct(track, max) }}>
            <i style={{ width: corner.tsl != null ? pct(corner.ssl, corner.tsl) : "100%" }} />
          </span>
        </span>
        <b>{corner.ssl}</b>
        {corner.tsl != null ? <small>/{corner.tsl}</small> : null}
      </span>
    );
  };

  return (
    <div className={c("rb")}>
      <p className={c("rbh")}>
        {totals ? "Golpes por asalto · sig. / totales" : "Golpes significativos por asalto"}
        {/* on a phone it wraps whole («· acta oficial» on its own line), never «acta / oficial» */}
        {source === "acta" ? (
          <>
            {" "}
            <span className="whitespace-nowrap">· acta oficial</span>
          </>
        ) : null}
      </p>
      <ol className={c("rbg")}>
        {rounds.map((r) => (
          <li key={r.round} className={c("rbc")}>
            <span className={c("rbn")} aria-hidden="true">
              R{r.round}
            </span>
            <span className="sr-only">{sentence(r, names)}</span>
            {row(r.red, "r")}
            {row(r.blue, "b")}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The legend's swatch of the bars: a full block over a light one, in the text colour. */
export function FilmRoundsKey({ prefix }: { prefix: "film" | "pfilm" }) {
  return (
    <svg className={`${prefix}__rbk`} viewBox="0 0 26 8" aria-hidden="true">
      <rect width="26" height="8" fill="currentColor" opacity=".3" />
      <rect width="11" height="8" fill="currentColor" />
    </svg>
  );
}
