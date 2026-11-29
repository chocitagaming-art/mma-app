import { displayLastName } from "@/lib/fight-headline";
import { marketFavorite } from "@/lib/odds";

// final/pelea.html §6 · «Favorito de las casas», one line at the BOTTOM of a
// finished (or cancelled) fight: the odds without the bookmaker's margin and,
// when there is an official winner, whether the favourite won. DESIGN.md
// decision 3: what comes from the odds is never called the model's.

function decimal(odds: number): string {
  return odds.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function FightOddsLine({
  redName,
  blueName,
  redId,
  blueId,
  oddsRed,
  oddsBlue,
  winnerId,
  cancelled,
}: {
  redName: string;
  blueName: string;
  redId: number | null;
  blueId: number | null;
  oddsRed: number | null;
  oddsBlue: number | null;
  winnerId: number | null;
  cancelled: boolean;
}) {
  const market = marketFavorite(oddsRed, oddsBlue);
  if (!market || oddsRed == null || oddsBlue == null) return null;
  const redPct = Math.round(market.redImplied * 100);
  const bluePct = 100 - redPct;
  const winner = cancelled || winnerId == null ? null : winnerId === redId ? "red" : winnerId === blueId ? "blue" : null;
  // 1,92 / 1,91 rounds to 50 % / 50 %: calling one side the favourite (and
  // the other's win a «Sorpresa») would contradict the numbers on the line.
  const even = redPct === bluePct;
  const favorite = even ? null : market.favorite;
  const hit = winner == null || favorite == null ? null : winner === favorite;

  return (
    <section className="band band--tight" id="cuotas" aria-labelledby="od-t">
      <div className="wrap">
        <div className="odds">
          <h2 id="od-t">Favorito de las casas</h2>
          <p className="odds__l">
            <span className={favorite === "red" ? "l fav" : "l"}>
              {displayLastName(redName)} <b>{redPct} %</b> · cuota {decimal(oddsRed)}
            </span>
            <span className={favorite === "blue" ? "r fav" : "r"}>
              {displayLastName(blueName)} <b>{bluePct} %</b> · cuota {decimal(oddsBlue)}
            </span>
          </p>
          {even && winner != null ? (
            <span className="hit">Igualada</span>
          ) : hit == null ? null : hit ? (
            <span className="hit hit--ok">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m4.5 12.5 5 5 10-11" />
              </svg>
              Acertó el favorito
            </span>
          ) : (
            <span className="hit hit--ko">
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
              Sorpresa
            </span>
          )}
          <small>
            {cancelled
              ? "Las cuotas que había antes de la cancelación. Es el mercado, no el modelo."
              : "Probabilidad implícita de las casas de apuestas, sin margen. Es el mercado, no el modelo: la predicción del modelo aún no se guarda antes de cada velada."}
          </small>
        </div>
      </div>
    </section>
  );
}
