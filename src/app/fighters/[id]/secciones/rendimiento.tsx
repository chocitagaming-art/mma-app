import type { CSSProperties } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { PercentileRadar } from "@/components/fighter/percentile-radar";
import { displayLastName } from "@/lib/fight-headline";
import { fighterPercentiles, percentileTone, performanceHeadline } from "@/lib/ficha-view";
import { formatControlTime, formatCount } from "@/lib/format";
import { controlTileNote } from "@/lib/queries/fighters";
import type { getSkillRadarEntries } from "@/lib/queries/skill-radar";

import { widthVar, type FichaDetail, type FichaFighter } from "./comun";

// 3 · Performance: UFC only (fight_stats). The striking duel, the minis, the
// meters and the percentiles against his division. Styles: ficha.css and
// ficha-ac-rendimiento.css.
//
// d-7 «A + C» (T3, Op-AC-foco-y-esquinas §3): ONE protagonist figure, the
// strikes he lands per minute, in its «banda foco» (red), with «y recibe» in
// blue. Where there are two sides (the striking duel, the two per-minute minis,
// the percentiles against the division's 50th) he goes red and filled, the
// other side blue and hatched or dashed. Everything else is grey: the minis'
// figures and the meters.

/** A meter with the 50 % mark (final/ficha.html «Precisión y defensa»). The bar
 *  is aria-hidden, like the duel's: its figure is already in the text above it. */
function Meter({ label, value, helper }: { label: string; value: number; helper: string }) {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div className="meter">
      <div className="meter__h">
        <b>{label}</b>
        <span className="num num-m">{percent} %</span>
      </div>
      <div className="meter__track" aria-hidden="true">
        <span className="meter__fill" style={widthVar(`${percent}%`)} />
      </div>
      <small>{helper}</small>
    </div>
  );
}

/** The radar only measures fighters with this many UFC sheets (queries/skill-radar.ts). */
const MIN_RADAR_FIGHTS = 3;

// luch-12: a count reads the same everywhere on the page («1.427», formatCount)
// and its words agree with it («1 derribo conseguido»).
const agree = (n: number, one: string, many: string) => (n === 1 ? one : many);
const counted = (n: number, one: string, many: string) => `${formatCount(n)} ${agree(n, one, many)}`;

const es1 = (value: number) => value.toFixed(1).replace(".", ",");
const es2 = (value: number) => value.toFixed(2).replace(".", ",");
/** The duel bar is ONE bar cut in two, each side as wide as its figure (the mock-up's
 *  flex). As a share of both: flex-grow factors under 1 in all leave the bar short. */
const growVar = (value: number, total: number) => ({ "--f": (value / total).toFixed(4) }) as CSSProperties;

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
  const landedPerFight = rateStats.sigStrikesLandedPerFight;
  const absorbedPerFight = rateStats.sigStrikesAbsorbedPerFight;
  const duelTotal = landedPerFight + absorbedPerFight;
  const lastName = displayLastName(fighter.name) || fighter.name;

  return (
    <section className="band rend" aria-labelledby="pf-t">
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
              <FocoCifra
                tone="key"
                figure={perfTitle.figure}
                title={
                  <>
                    {/* Crítica E: the mock-up writes the figure twice («3,23 ·
                        Conecta 3,23…»). A screen reader gets it once: the
                        visible words are hidden from it, and it hears «3,23
                        golpes significativos conectados por minuto». */}
                    <span className="sr-only">golpes significativos conectados por minuto</span>
                    <span aria-hidden="true">
                      {perfTitle.pre} {perfTitle.figure} golpes significativos por minuto
                    </span>
                    <span className="pf-rec">
                      {" "}
                      y recibe <b className="t-blue">{perfTitle.received}</b>
                    </span>
                  </>
                }
                aside={
                  <p className="pf-leg">
                    <span>
                      <span className="sw sw--r" aria-hidden="true" />
                      {lastName}
                    </span>
                    <span>
                      <span className="sw sw--b" aria-hidden="true" />
                      Sus rivales / referencia
                    </span>
                  </p>
                }
              />
            ) : null}
            <div className="perf">
              <div>
                <h3 className="sub">Duelo de golpeo</h3>
                <div className="duel__row">
                  <div className="duel__v">
                    <span className="num num-l">{es1(landedPerFight)}</span>
                    <p>
                      golpes significativos <b>conectados</b> por pelea
                    </p>
                  </div>
                  <span className="lbl duel__k">vs</span>
                  <div className="duel__v duel__v--r">
                    <span className="num num-l">{es1(absorbedPerFight)}</span>
                    <p>
                      <b>recibidos</b> por pelea
                    </p>
                  </div>
                </div>
                {duelTotal > 0 ? (
                  <div aria-hidden="true">
                    <div className="dbar">
                      {landedPerFight > 0 ? <span className="a" style={growVar(landedPerFight, duelTotal)} /> : null}
                      {absorbedPerFight > 0 ? (
                        <span className="b hb" style={growVar(absorbedPerFight, duelTotal)} />
                      ) : null}
                    </div>
                    <div className="dbar-cap">
                      <span>Conecta (lleno)</span>
                      <span>Recibe (rayado)</span>
                    </div>
                  </div>
                ) : null}
                <dl className="minis">
                  <div>
                    <dt>{agree(aggregateStats.knockdowns, "knockdown", "knockdowns")}</dt>
                    <dd className="num num-m">{formatCount(aggregateStats.knockdowns)}</dd>
                  </div>
                  <div>
                    <dt>{agree(aggregateStats.submissionAttempts, "intento", "intentos")} de sumisión</dt>
                    <dd className="num num-m">{formatCount(aggregateStats.submissionAttempts)}</dd>
                  </div>
                  <div>
                    <dt>{agree(aggregateStats.takedownsLanded, "derribo conseguido", "derribos conseguidos")}</dt>
                    <dd className="num num-m">{formatCount(aggregateStats.takedownsLanded)}</dd>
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
                        <dd className="num num-m">
                          <span className="sw sw--r" aria-hidden="true" />
                          {es2(rateStats.slpm)}
                        </dd>
                      </div>
                      <div>
                        <dt>golpes recibidos por minuto (SApM)</dt>
                        <dd className="num num-m">
                          <span className="sw sw--b" aria-hidden="true" />
                          {es2(rateStats.sapm)}
                        </dd>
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
                    helper={`${counted(aggregateStats.sigStrikesLanded, "conectado", "conectados")} de ${counted(aggregateStats.sigStrikesAttempted, "intentado", "intentados")}`}
                  />
                ) : null}
                {/* A meter with no denominator is not drawn: «0 %» when
                    nobody tried says the opposite of what happened. */}
                {defenseStats.strikingDefense !== null ? (
                  <Meter
                    label="Defensa de golpeo"
                    value={defenseStats.strikingDefense}
                    helper={`le conectaron ${formatCount(defenseStats.oppSigStrikesLanded)} de ${formatCount(defenseStats.oppSigStrikesAttempted)}`}
                  />
                ) : null}
                {defenseStats.takedownDefense !== null ? (
                  <Meter
                    label="Defensa de derribo"
                    value={defenseStats.takedownDefense}
                    helper={`le derribaron ${formatCount(defenseStats.oppTakedownsLanded)} de ${counted(defenseStats.oppTakedownsAttempted, "intento", "intentos")}`}
                  />
                ) : null}
                {aggregateStats.takedownsAttempted > 0 ? (
                  <Meter
                    label="Precisión de derribo"
                    value={aggregateStats.takedownAccuracy}
                    helper={`${counted(aggregateStats.takedownsLanded, "conseguido", "conseguidos")} de ${counted(aggregateStats.takedownsAttempted, "intento", "intentos")}`}
                  />
                ) : null}
                {/* 🪤 «en UFC» is not decoration: submission attempts only
                    exist in fight_stats (UFC), and the history below merges
                    PRIDE, Bellator and WSOF. */}
                {defenseStats.submissionDefense !== null ? (
                  <Meter
                    label="Defensa de sumisión"
                    value={defenseStats.submissionDefense}
                    helper={`${formatCount(defenseStats.oppSubmissionAttempts - defenseStats.submissionsLost)} de ${counted(defenseStats.oppSubmissionAttempts, "superado", "superados")} en UFC`}
                  />
                ) : null}
                <p className="note">La marca del centro de cada barra es el 50 %.</p>
              </div>
            </div>

            <div className="pctl" data-testid="fighter-percentiles">
              <h3 className="sub">
                Percentiles{" "}
                {percentiles ? (
                  <small>
                    frente a su división · <b>{percentiles.divisionLabel}</b>
                  </small>
                ) : null}
              </h3>
              {percentiles ? (
                <div className="pctl__body">
                  <PercentileRadar axes={percentiles.axes} divisionLabel={percentiles.divisionLabel} />
                  <div className="pctl__bars">
                    {/* Red bars (his), the blue mark at the division's 50th;
                        the figure red from 50 up, grey under it (D6). */}
                    <ol className="pctl__list">
                      {percentiles.axes.map((axis) => (
                        <li key={axis.key} data-tone={percentileTone(axis.value)}>
                          <span className="pctl__k">{axis.label}</span>
                          <span className="pctl__track" aria-hidden="true">
                            <span className="pctl__fill" style={widthVar(`${axis.value}%`)} />
                            <span className="pctl__p50" />
                          </span>
                          <span className="num num-m">{axis.value}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="note">
                      Percentil de 0 a 100 entre los luchadores de su categoría con 3 o más peleas UFC con
                      estadísticas: un {percentiles.axes[0].value} en golpeo quiere decir que supera al{" "}
                      {percentiles.axes[0].value} % de ellos.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="empty">
                  {aggregateStats.totalFightStats >= MIN_RADAR_FIGHTS
                    ? "Los percentiles frente a su división no están disponibles."
                    : "No llega a tres peleas en la UFC con estadísticas: sin percentiles frente a su división."}
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="empty" data-testid="perf-empty">
            No hay estadísticas de la UFC de {fighter.name}: salen de las actas de sus peleas en el octógono.
          </p>
        )}
      </div>
    </section>
  );
}
