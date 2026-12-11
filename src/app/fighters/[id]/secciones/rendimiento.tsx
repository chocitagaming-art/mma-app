import { Rotulo } from "@/components/broadcast/rotulo";
import { fighterPercentiles, performanceHeadline } from "@/lib/ficha-view";
import { formatControlTime } from "@/lib/format";
import { controlTileNote } from "@/lib/queries/fighters";
import type { getSkillRadarEntries } from "@/lib/queries/skill-radar";

import { widthVar, type FichaDetail, type FichaFighter } from "./comun";

// 3 · Performance: UFC only (fight_stats). The striking duel, the minis, the
// meters and the percentiles against his division. Styles: ficha.css and
// ficha-ac-rendimiento.css.

/** A meter with the 50 % mark (final/ficha.html «Precisión y defensa»). */
function Meter({ label, value, helper }: { label: string; value: number; helper: string }) {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div className="meter">
      <div className="meter__h">
        <b>{label}</b>
        <span className="num num-m">{percent} %</span>
      </div>
      <div className="meter__track" role="img" aria-label={`${label}: ${percent} %`}>
        <span className="meter__fill" style={widthVar(`${percent}%`)} />
      </div>
      <small>{helper}</small>
    </div>
  );
}

const es1 = (value: number) => value.toFixed(1).replace(".", ",");
const es2 = (value: number) => value.toFixed(2).replace(".", ",");
const share = (part: number, whole: number) => `${((part / whole) * 100).toFixed(2)}%`;

export function RendimientoSection({
  fighter,
  aggregateStats,
  rateStats,
  defenseStats,
  radarEntries,
}: {
  fighter: FichaFighter;
  aggregateStats: FichaDetail["aggregateStats"];
  rateStats: FichaDetail["rateStats"];
  defenseStats: FichaDetail["defenseStats"];
  /** Every fighter's radar axes: his percentiles are measured against his division. */
  radarEntries: Awaited<ReturnType<typeof getSkillRadarEntries>>;
}) {
  const perfTitle = performanceHeadline(rateStats);
  const hasUfcStats = aggregateStats.totalFightStats > 0;
  const percentiles = fighterPercentiles(radarEntries, fighter.id);

  // 🪤 The control time is NOT always the fighter's total: `sum()` ignores
  // NULLs, so on 38 pages it is the sum of SOME of his sheets. The note says so
  // (controlTileNote), and its two kinds exclude each other.
  const controlNote = controlTileNote(
    rateStats.controlShare,
    aggregateStats.controlTimeSeconds,
    aggregateStats.fightsWithControl,
    aggregateStats.totalFightStats,
  );
  const perFightMax = Math.max(rateStats.sigStrikesLandedPerFight, rateStats.sigStrikesAbsorbedPerFight, 0.0001);

  return (
    <section className="band" aria-labelledby="pf-t">
      <div className="wrap">
        <Rotulo
          id="pf-t"
          title="Perfil de rendimiento"
          meta={
            <>
              <b>Solo peleas UFC</b>
              {hasUfcStats
                ? ` · ${aggregateStats.totalFightStats} ${aggregateStats.totalFightStats === 1 ? "pelea con estadísticas" : "peleas con estadísticas"}`
                : ""}
              {rateStats.timedFightsCount > 0
                ? ` · media de ${formatControlTime(Math.round(rateStats.avgFightSeconds))} por pelea`
                : ""}
            </>
          }
        />
        {hasUfcStats ? (
          <>
            {perfTitle ? (
              <p className="titular titular--b">
                {perfTitle.pre} <b>{perfTitle.figure}</b> {perfTitle.text}
              </p>
            ) : null}
            <div className="perf">
              <div>
                <h3 className="sub">Duelo de golpeo</h3>
                <div className="duel__row">
                  <div className="duel__v">
                    <span className="num num-l">{es1(rateStats.sigStrikesLandedPerFight)}</span>
                    <p>
                      golpes significativos <b>conectados</b> por pelea
                    </p>
                  </div>
                  <span className="lbl duel__k">vs</span>
                  <div className="duel__v duel__v--r">
                    <span className="num num-l">{es1(rateStats.sigStrikesAbsorbedPerFight)}</span>
                    <p>
                      <b>recibidos</b> por pelea
                    </p>
                  </div>
                </div>
                <div
                  className="dbar"
                  role="img"
                  aria-label={`Por pelea conecta ${es1(rateStats.sigStrikesLandedPerFight)} y recibe ${es1(rateStats.sigStrikesAbsorbedPerFight)} golpes significativos`}
                >
                  <span className="a" style={widthVar(share(rateStats.sigStrikesLandedPerFight, perFightMax))} />
                  <span className="b" style={widthVar(share(rateStats.sigStrikesAbsorbedPerFight, perFightMax))} />
                </div>
                <div className="dbar-cap">
                  <span>Conecta (lleno)</span>
                  <span>Recibe (hueco)</span>
                </div>
                <dl className="minis">
                  <div>
                    <dt>knockdowns</dt>
                    <dd className="num num-m">{aggregateStats.knockdowns}</dd>
                  </div>
                  <div>
                    <dt>intentos de sumisión</dt>
                    <dd className="num num-m">{aggregateStats.submissionAttempts}</dd>
                  </div>
                  <div>
                    <dt>derribos conseguidos</dt>
                    <dd className="num num-m">{aggregateStats.takedownsLanded}</dd>
                  </div>
                  <div>
                    <dt>
                      tiempo de control
                      {controlNote === null
                        ? ""
                        : controlNote.kind === "share"
                          ? ` (${controlNote.percent} % del combate)`
                          : ` (solo de ${controlNote.of} de sus ${controlNote.total} actas)`}
                    </dt>
                    <dd className="num num-m">{formatControlTime(aggregateStats.controlTimeSeconds)}</dd>
                  </div>
                  {rateStats.timedFightsCount > 0 ? (
                    <>
                      <div>
                        <dt>golpes conectados por minuto (SLpM)</dt>
                        <dd className="num num-m">{es2(rateStats.slpm)}</dd>
                      </div>
                      <div>
                        <dt>golpes recibidos por minuto (SApM)</dt>
                        <dd className="num num-m">{es2(rateStats.sapm)}</dd>
                      </div>
                      <div>
                        <dt>derribos cada 15 min</dt>
                        <dd className="num num-m">{es2(rateStats.takedownsPer15Min)}</dd>
                      </div>
                      <div>
                        <dt>sumisiones cada 15 min</dt>
                        <dd className="num num-m">{es2(rateStats.submissionAttemptsPer15Min)}</dd>
                      </div>
                    </>
                  ) : null}
                </dl>
              </div>
              <div>
                <h3 className="sub">Precisión y defensa</h3>
                {aggregateStats.sigStrikesAttempted > 0 ? (
                  <Meter
                    label="Precisión de golpeo"
                    value={aggregateStats.sigStrikeAccuracy}
                    helper={`${aggregateStats.sigStrikesLanded} conectados de ${aggregateStats.sigStrikesAttempted} intentados`}
                  />
                ) : null}
                {/* A meter with no denominator is not drawn: «0 %» when
                    nobody tried says the opposite of what happened. */}
                {defenseStats.strikingDefense !== null ? (
                  <Meter
                    label="Defensa de golpeo"
                    value={defenseStats.strikingDefense}
                    helper={`le conectaron ${defenseStats.oppSigStrikesLanded} de ${defenseStats.oppSigStrikesAttempted}`}
                  />
                ) : null}
                {defenseStats.takedownDefense !== null ? (
                  <Meter
                    label="Defensa de derribo"
                    value={defenseStats.takedownDefense}
                    helper={`le derribaron ${defenseStats.oppTakedownsLanded} de ${defenseStats.oppTakedownsAttempted} intentos`}
                  />
                ) : null}
                {aggregateStats.takedownsAttempted > 0 ? (
                  <Meter
                    label="Precisión de derribo"
                    value={aggregateStats.takedownAccuracy}
                    helper={`${aggregateStats.takedownsLanded} conseguidos de ${aggregateStats.takedownsAttempted} intentos`}
                  />
                ) : null}
                {/* 🪤 «en UFC» is not decoration: submission attempts only
                    exist in fight_stats (UFC), and the history below merges
                    PRIDE, Bellator and WSOF. */}
                {defenseStats.submissionDefense !== null ? (
                  <Meter
                    label="Defensa de sumisión"
                    value={defenseStats.submissionDefense}
                    helper={`${defenseStats.oppSubmissionAttempts - defenseStats.submissionsLost} de ${defenseStats.oppSubmissionAttempts} superados en UFC`}
                  />
                ) : null}
                <p className="note">La marca del centro de cada barra es el 50 %.</p>
              </div>
            </div>

            <div className="pctl" data-testid="fighter-percentiles">
              <h3 className="sub">
                Percentiles{" "}
                {percentiles ? <small>frente a su división · {percentiles.divisionLabel}</small> : null}
              </h3>
              {percentiles ? (
                <>
                  <ol className="pctl__list">
                    {percentiles.axes.map((axis) => (
                      <li key={axis.key}>
                        <span className="pctl__k">{axis.label}</span>
                        <span className="meter__track" aria-hidden="true">
                          <span className="meter__fill" style={widthVar(`${axis.value}%`)} />
                        </span>
                        <span className="num num-m">{axis.value}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="note">
                    Percentil de 0 a 100 entre los luchadores de su categoría con 3 o más peleas UFC con estadísticas:
                    un {percentiles.axes[0].value} en golpeo quiere decir que supera al {percentiles.axes[0].value} % de
                    ellos.
                  </p>
                </>
              ) : (
                <p className="empty">
                  Aún no tiene tres peleas en la UFC con estadísticas: sin percentiles frente a su división todavía.
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="empty" data-testid="perf-empty">
            Todavía no hay estadísticas de la UFC de {fighter.name}. Llegarán con su primera pelea en el octógono.
          </p>
        )}
      </div>
    </section>
  );
}
