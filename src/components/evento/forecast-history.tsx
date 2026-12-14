import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { ArriveAtHash } from "@/components/evento/arrive-at-hash";
import { splitEventName } from "@/lib/event-card";
import { FORECAST_LABEL, type ForecastHistory, type ForecastSource, type SourceScore } from "@/lib/forecasts";

// [p-5] «Historial de aciertos» (final/ideas-next-fight/pronosticos-v2.html,
// band #historial): every frozen night measured against the official result,
// from fight_forecasts (lib/forecasts.ts, buildForecastHistory). Only real
// data: a night with nothing decided is «Sin medir todavía», never a zero,
// and one measured night is said as one.

const ORDER: readonly ForecastSource[] = ["ours", "model", "casas"];
const HEAD: Record<ForecastSource, string> = {
  ours: FORECAST_LABEL.ours,
  model: "El modelo",
  casas: FORECAST_LABEL.casas,
};
const SHORT: Record<ForecastSource, string> = { ours: "Nuestro", model: "Modelo", casas: "Casas" };

const DAY = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });

function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : DAY.format(d).replace(".", "");
}

const brier = (b: number | null) => (b == null ? null : b.toFixed(4).replace(".", ","));

function Cell({ score, source, main }: { score: SourceScore | undefined; source: ForecastSource; main: boolean }) {
  if (!score) {
    return (
      <td className="hs__c" data-l={SHORT[source]}>
        –
      </td>
    );
  }
  return (
    <td className={main ? "hs__c hs__o" : "hs__c"} data-l={SHORT[source]}>
      <span className="num num-m">{score.ok}</span> de {score.n}
      {score.even > 0 ? <span className="hs__par">{score.even} a la par</span> : null}
      {score.brier != null ? <small>Brier {brier(score.brier)}</small> : null}
    </td>
  );
}

const SUBJECT: Record<ForecastSource, string> = {
  ours: "Nuestro pronóstico",
  model: "El modelo",
  casas: "El favorito de las casas",
};

export function ForecastHistoryBand({ history }: { history: ForecastHistory }) {
  // [codex-6] A column per source frozen in some night, measured or not: with
  // every night pending there are still columns for the pending cell to span.
  const sources = ORDER.filter((s) => history.rows.some((r) => r.sources.includes(s) || r.scores[s] != null));
  // The headline's source: ours, else the model, else (only them measured) the bookmakers.
  const main = ORDER.find((s) => history.totals[s] != null) ?? null;
  const top = main ? history.totals[main] : undefined;
  const nights = history.measured;
  // The nights behind `top`: those measured with the headline's source, not every measured night.
  const mainNights = main ? history.rows.filter((r) => r.measured && r.scores[main] != null).length : 0;
  // [codex-5] Pending = the night is not over; a finished one with only draws or no contests is not.
  const pending = history.rows.filter((r) => !r.finished);
  const casas = history.totals.casas;
  const subject = main ? SUBJECT[main] : "";
  const where = mainNights === 1 ? "en la única velada medida" : `en las ${mainNights} veladas medidas`;
  const lede = [
    casas && main != null && main !== "casas"
      ? `El favorito de las casas, en ${casas.ok} de ${casas.n}${casas.even > 0 ? ` (y ${casas.even} a la par, que no cuentan como acierto)` : ""}.`
      : null,
    pending.length > 0
      ? `${pending.length === 1 ? "Una velada guardada aún no se ha medido" : `${pending.length} veladas guardadas aún no se han medido`}: falta el resultado oficial.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className="band hs" id="historial" aria-labelledby="hs-t">
      <ArriveAtHash id="historial" />
      <div className="wrap">
        <Rotulo
          id="hs-t"
          title="Historial de aciertos"
          meta={
            <>
              <b>{nights === 1 ? "1 velada medida" : `${nights} veladas medidas`}</b> · con el % guardado antes de cada
              una y el resultado oficial
            </>
          }
        />
        {top && mainNights > 0 ? (
          <Titular secondary lede={lede || undefined}>
            {subject} acertó{" "}
            <b>
              {top.ok} de {top.n}
            </b>{" "}
            {where}
          </Titular>
        ) : (
          <Titular secondary lede="Se mide al día siguiente, con el resultado oficial de cada combate.">
            Aún no hay ninguna velada medida
          </Titular>
        )}
        {nights > 0 ? (
          <ul className="hs__tot" aria-label="Aciertos de las veladas medidas">
            {sources.map((s) => {
              const t = history.totals[s];
              if (!t) return null;
              return (
                <li key={s} className={s === main ? "hs__k hs__k--ours" : "hs__k"} data-src={s}>
                  <span className="hs__l">{HEAD[s]}</span>{" "}
                  <span className="hs__n">
                    <span className="num num-l">{t.ok}</span>
                    <span className="hs__de">/{t.n}</span>
                  </span>{" "}
                  <span className="hs__s">
                    aciertos{t.even > 0 ? ` (y ${t.even} a la par)` : ""}
                    {t.brier != null ? ` · Brier ${brier(t.brier)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        <table className="hs__t">
          <caption className="sr">Aciertos por velada: {sources.map((s) => HEAD[s]).join(", ")}</caption>
          <thead>
            <tr>
              <th scope="col">Velada</th>
              {sources.map((s) => (
                <th key={s} scope="col">
                  {HEAD[s]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.rows.map((r) => {
              const date = shortDate(r.date);
              return (
                <tr key={r.eventId} data-ev={r.eventId}>
                  <th scope="row">
                    <b>{splitEventName(r.name).title}</b>
                    <small>
                      {[date, r.fights > 0 ? (r.fights === 1 ? "1 combate" : `${r.fights} combates`) : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </th>
                  {r.measured ? (
                    sources.map((s) => <Cell key={s} score={r.scores[s]} source={s} main={s === main} />)
                  ) : (
                    <td colSpan={sources.length} className="hs__pend">
                      <span className="res res--n" aria-hidden="true">
                        –
                      </span>
                      {r.finished ? (
                        <span>
                          <b>Sin ganador</b>
                          <small>Todos los combates acabaron en empate o sin resultado: no hay nada que contar.</small>
                        </span>
                      ) : (
                        <span>
                          <b>Sin medir todavía</b>
                          <small>El pronóstico está guardado; falta el resultado oficial.</small>
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="card-note">
          <b>Cómo se mide.</b> Acierto: ganó el favorito. «A la par» quiere decir 50 % para cada uno, sin favorito, y
          nunca cuenta como acierto; un empate o un sin resultado no entra en la cuenta. <b>Casas</b>: las cuotas
          guardadas a la vez que el pronóstico, sin el margen de la casa. <b>Brier</b>: la media del error al cuadrado entre el %
          que se dio y lo que pasó (1 si ganó, 0 si perdió); cuanto más bajo, mejor, y 0,25 es lo que saca quien dice 50 %
          en todos.
        </p>
      </div>
    </section>
  );
}
