"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { FighterSearchCombobox } from "@/components/fighter-search-combobox";
import { FoldOnPhone } from "@/components/fight/fold-on-phone";
import { SkillRadar } from "@/components/fight/skill-radar";
import { FightKeyBand } from "@/components/fight/fight-key-band";
import { FightSilhouetteBand } from "@/components/fight/fight-silhouette";
import { VsGlove } from "@/components/vs-glove";
import {
  formatDate,
  formatMethod,
  formatRecord,
  formatWeightClass,
} from "@/lib/format";
import {
  classifyDirectMatchup,
  describeMatchupTies,
  isHypotheticalMatchup,
  splitDirectMatchups,
  summarizeDirectMatchups,
} from "@/lib/matchup-history";
import type { PredictionResponse } from "@/lib/prediction";
import type { FighterComparisonDetail, FighterSearchResult } from "@/lib/types";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { DetailHeader } from "@/components/broadcast/detail-header";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { FaceOff, type FaceOffFighter } from "@/components/broadcast/face-off";
import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { requestPredictionPatient } from "@/components/market-model-comparison";
import { PredictionSection } from "@/components/matchup/prediction-section";
import { buildCareerFightKey, careerInputOf } from "@/lib/fight-key";
import { buildFightSilhouette } from "@/lib/fight-silhouette-view";
import { buildPredictRequestBody } from "@/lib/predict-request";
import type { FightSkillRadar } from "@/lib/skill-radar";
import { buildAverageRows, buildTapeRows, skillRadarNotice } from "@/lib/tale-tape";
import type { FighterComparisonProfile } from "@/lib/types";

// A corner of /enfrentamiento in the one face-off (broadcast/face-off.tsx).
function profileToFaceOff(f: FighterComparisonProfile): FaceOffFighter {
  return {
    id: f.id,
    name: f.name,
    nickname: f.nickname,
    nationality: f.nationality,
    record: formatRecord(f.wins, f.losses, f.draws),
    headshotUrl: f.headshotUrl,
    fullBodyUrl: f.fullBodyUrl ?? null,
    standingBodyUrl: f.standingBodyUrl ?? null,
    standingBodyUrlL: f.standingBodyUrlL ?? null,
    standingBodyUrlR: f.standingBodyUrlR ?? null,
    division: f.latestWeightClass,
  };
}

type MatchupClientProps = {
  initialRedFighter: FighterSearchResult | null;
  initialBlueFighter: FighterSearchResult | null;
  comparison: FighterComparisonDetail | null;
  /** pc-orden · slot 7: both corners' percentiles (buildFightRadar), built on the server. */
  radar?: FightSkillRadar | null;
};

export function MatchupClient({
  initialRedFighter,
  initialBlueFighter,
  comparison,
  radar = null,
}: MatchupClientProps) {
  const router = useRouter();
  const [redFighter, setRedFighter] = useState<FighterSearchResult | null>(
    initialRedFighter,
  );
  const [blueFighter, setBlueFighter] = useState<FighterSearchResult | null>(
    initialBlueFighter,
  );
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Separate, non-destructive state for a 503 (service down) so we can show a
  // calm "unavailable" message and stop users hammering a dead service.
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (redFighter) {
      params.set("red", String(redFighter.id));
    }
    if (blueFighter) {
      params.set("blue", String(blueFighter.id));
    }
    const query = params.toString();
    const nextUrl = `/enfrentamiento${query ? `?${query}` : ""}`;
    // En el montaje la URL ya coincide con las esquinas iniciales; evitamos el
    // router.replace redundante para no provocar una navegación de más (#66).
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) {
      return;
    }
    router.replace(nextUrl);
  }, [blueFighter, redFighter, router]);

  // Changing a corner invalidates the previous outcome: re-enable the Predecir
  // button and clear any stale error / unavailable banner. Done in the select
  // handlers (not an effect) to avoid a cascading setState-in-effect.
  function handleSelectRed(next: FighterSearchResult | null) {
    setRedFighter(next);
    setError(null);
    setUnavailable(false);
  }

  function handleSelectBlue(next: FighterSearchResult | null) {
    setBlueFighter(next);
    setError(null);
    setUnavailable(false);
  }

  const canMatchup = Boolean(
    redFighter && blueFighter && redFighter.id !== blueFighter.id,
  );
  // The server-provided comparison stays valid only while the selected corners
  // still match the ids it was built for.
  const detail =
    comparison &&
    redFighter?.id === comparison.fighterA.id &&
    blueFighter?.id === comparison.fighterB.id
      ? comparison
      : null;

  // The one tale of the tape (lib/tale-tape.ts), the same rows as the fight
  // page minus «Última pelea»; the averages per fight go under it, mirrored.
  const tapeRows = useMemo(
    () => (detail ? buildTapeRows(detail.fighterA, detail.fighterB) : []),
    [detail],
  );
  const averageRows = useMemo(
    () =>
      detail
        ? buildAverageRows(
            detail.fighterA.aggregateStats,
            detail.fighterB.aggregateStats,
          )
        : [],
    [detail],
  );

  // Cuerpo ENTERO siempre que la pareja lo permita (dueño, 11-jul tarde):
  // si ambas esquinas tienen foto standing (de pie, con piernas) se usa esa;
  // si a una le falta, ambas caen al mismo medio cuerpo — nunca encuadres
  // mezclados. El cron backfill-standing va ampliando la cobertura standing.
  const bodyPreference =
    detail?.fighterA.standingBodyUrl && detail?.fighterB.standingBodyUrl
      ? ("standing-first" as const)
      : ("full-first" as const);

  // Separa los combates programados (winner y method NULL) de los disputados:
  // el resumen y las tarjetas normales solo miran los disputados, y los
  // programados tienen su propia tarjeta "Combate programado".
  const directHistory = useMemo(
    () =>
      detail
        ? splitDirectMatchups(detail.directMatchups)
        : { completed: [], scheduled: [] },
    [detail],
  );

  // pc-clave · hueco 2 «La clave»: written from both careers (pure, so it runs
  // here too); «Ya se vieron» + «Ver esa pelea» when they already met.
  const fightKey = useMemo(
    () =>
      detail
        ? buildCareerFightKey({
            red: careerInputOf(detail.fighterA),
            blue: careerInputOf(detail.fighterB),
            mode: "matchup",
            direct: detail.directMatchups,
            redId: detail.fighterA.id,
            blueId: detail.fighterB.id,
          })
        : null,
    [detail],
  );

  // d-11 · hueco 6 «Dónde pega cada uno»: the career split of both, face to
  // face (the same sums the old StrikeSilhouette drew). null without zone data.
  const silhouette = useMemo(
    () =>
      detail
        ? buildFightSilhouette({
            mode: "career",
            red: {
              name: detail.fighterA.name,
              strikes: detail.fighterA.strikeProfile.offense,
              fights: detail.fighterA.aggregateStats.totalFightStats,
            },
            blue: {
              name: detail.fighterB.name,
              strikes: detail.fighterB.strikeProfile.offense,
              fights: detail.fighterB.aggregateStats.totalFightStats,
            },
            metBefore: directHistory.completed.length > 0,
          })
        : null,
    [detail, directHistory],
  );

  // Divisiones distintas → enfrentamiento hipotético: no se daría en la
  // realidad y hay que avisarlo (dueño, 11-jul). 🪤 Salvo que los dos tengan un
  // combate FIRMADO: con la regla única de categoría (28-sep), el que sube o
  // baja de peso conserva la de antes hasta pelear, y el aviso salía en peleas
  // del mismo sábado. La regla entera, con sus casos, en isHypotheticalMatchup.
  const hypothetical = detail
    ? isHypotheticalMatchup(
        detail.fighterA.latestWeightClass,
        detail.fighterB.latestWeightClass,
        detail.directMatchups,
      )
    : false;

  const matchupSummary = useMemo(() => {
    if (!detail) {
      return null;
    }

    return summarizeDirectMatchups(
      directHistory.completed,
      detail.fighterA.id,
      detail.fighterB.id,
    );
  }, [detail, directHistory]);

  const favorite = useMemo(() => {
    if (!prediction) {
      return null;
    }
    return prediction.redProbability >= prediction.blueProbability
      ? "red"
      : "blue";
  }, [prediction]);

  async function handlePredict() {
    if (loading || !canMatchup || !redFighter || !blueFighter) {
      return;
    }

    setLoading(true);
    setError(null);
    setUnavailable(false);

    // The same call as the fight page (market-model-comparison.tsx): a time
    // limit, a 503 or a timeout as «unavailable», and only our API's Spanish
    // message or a fixed one on screen. Until 29-nov this page parsed the body
    // itself and could show a parser's English message.
    // [d-19] One more try by itself after a timeout (the model's cold start).
    const result = await requestPredictionPatient(
      buildPredictRequestBody(redFighter.id, blueFighter.id),
    );
    setPrediction(result.kind === "ok" ? result.prediction : null);
    setUnavailable(result.kind === "unavailable");
    setError(result.kind === "error" ? result.message : null);
    setLoading(false);
  }

  const showPrediction = Boolean(
    prediction &&
    redFighter &&
    blueFighter &&
    prediction.fighters.red.id === redFighter.id &&
    prediction.fighters.blue.id === blueFighter.id,
  );

  const cornerName = { red: redFighter?.name, blue: blueFighter?.name };

  return (
    <div className="enf">
      {/* 1 · The picker (final/enfrentamiento.html §1): the detail header
          holds the page's one h1 (7.1); the two corners (7.2-7.4) under it. */}
      {/* ─── HUECO 0 · Buscador ─── pc-orden (owner, option A, 8-dic-2026):
          compact once the pair is set (.pick--compact: no lede, less air). */}
      <section className={canMatchup && detail ? "pick pick--compact air" : "pick air"} aria-labelledby="h1">
        <DetailHeader
          kicker="Enfrentamiento"
          meta={
            <>
              <b>Cualquier pareja</b> · el cara a cara sale al instante
            </>
          }
          title="Arma tu enfrentamiento UFC"
          sub="Fija las esquinas roja y azul: récords, físico, golpeo y grappling lado a lado. Después, la predicción del modelo con su porqué."
        />
        <div className="wrap">
          <div className="pick__in">
            <FighterSearchCombobox
              label="Esquina roja"
              corner="red"
              value={redFighter}
              onSelect={handleSelectRed}
              excludeId={blueFighter?.id}
            />
            <div className="pick__vs" aria-hidden="true">
              <VsGlove size={46} />
            </div>
            <FighterSearchCombobox
              label="Esquina azul"
              corner="blue"
              value={blueFighter}
              onSelect={handleSelectBlue}
              excludeId={redFighter?.id}
            />
          </div>
          {canMatchup && detail && hypothetical ? (
            // 7.5: a neutral note (DESIGN.md `.hipo`), no amber: not an action.
            <p className="hipo">
              <span className="plate plate--dim">Enfrentamiento hipotético</span>
              <span>
                <b>
                  {formatWeightClass(detail.fighterA.latestWeightClass ?? "")}{" "}
                  contra{" "}
                  {formatWeightClass(detail.fighterB.latestWeightClass ?? "")}
                </b>{" "}
                · por peso y división, esta pelea no se daría en la realidad.
              </span>
            </p>
          ) : null}
        </div>
      </section>

      {canMatchup && detail ? (
        <>
          {/* The one face-off (s22, tanda 4): shown instantly once both
              corners are set, with the same corners and tape as the fight
              page. The centre panel tells their history in the cage. */}
          <FaceOff
            variant="enfrentamiento"
            id="cara"
            labelledBy="cara-t"
            red={profileToFaceOff(detail.fighterA)}
            blue={profileToFaceOff(detail.fighterB)}
            preference={bodyPreference}
            head={
              <Rotulo
                id="cara-t"
                title="Cara a cara"
                meta={
                  hypothetical ? (
                    <>
                      <b>
                        {formatWeightClass(
                          detail.fighterA.latestWeightClass ?? "",
                        )}
                      </b>{" "}
                      contra{" "}
                      <b>
                        {formatWeightClass(
                          detail.fighterB.latestWeightClass ?? "",
                        )}
                      </b>
                    </>
                  ) : (
                    <>
                      <b>
                        {formatWeightClass(
                          detail.fighterA.latestWeightClass || "Open Weight",
                        )}
                      </b>{" "}
                      · los dos en la misma división
                    </>
                  )
                }
              />
            }
            panel={
              <div className="fin">
                <div className="fin__m">
                  <span className="plate plate--dim">Historial directo</span>
                </div>
                {directHistory.completed.length > 0 && matchupSummary ? (
                  <>
                    <p className="num num-l fin__t">
                      {matchupSummary.redWins}–{matchupSummary.blueWins}
                    </p>
                    {/* pc-orden: the score takes you to the list (slot 9). */}
                    <p className="fin__p">
                      <a className="fin__go" href="#previos">
                        {directHistory.completed.length === 1
                          ? "Se han cruzado una vez"
                          : `Se han cruzado ${directHistory.completed.length} veces`}
                      </a>{" "}
                      · {describeMatchupTies(matchupSummary)}
                    </p>
                  </>
                ) : (
                  <p className="fin__r fin__t">
                    Nunca se han cruzado en la jaula
                  </p>
                )}
                {directHistory.scheduled[0] ? (
                  <p className="fin__p">
                    <b>Combate programado</b> ·{" "}
                    {formatDate(directHistory.scheduled[0].eventDate)} ·{" "}
                    <Link
                      href={`/fights/${directHistory.scheduled[0].fightId}`}
                    >
                      Ver la previa
                    </Link>
                  </p>
                ) : null}
              </div>
            }
            tape={tapeRows}
          />

          {/* ─── HUECO 2 · La clave ─── (pc-clave) a headline and 3 big figures;
              «Ya se vieron» when they met. Nothing to say: nothing drawn. */}
          <FightKeyBand fightKey={fightKey} />

          {/* ─── HUECO 3 · Predicción ─── on demand (slow Python model), right
              under the face-off (7.11-7.18; 7.14 lives inside PredictionSection). */}
          <section
            className="band"
            id="prediccion"
            aria-labelledby="pr-t"
          >
            <div className="wrap">
              <PredictionSection
                loading={loading}
                unavailable={unavailable}
                error={error}
                prediction={prediction}
                favorite={favorite}
                showPrediction={showPrediction}
                handlePredict={handlePredict}
                hypothetical={hypothetical}
              />
            </div>
          </section>

          {/* ─── HUECO 6 · Dónde pega ─── (d-11, pc-silueta) where each one hits,
              career, two figures face to face (mock-up option A). */}
          {silhouette ? <FightSilhouetteBand view={silhouette} /> : null}

          {/* ─── HUECO 7 · Radar ─── pc-orden: new here, the same block as the
              fight page (percentiles by division). With one side it draws that
              side and says what is missing; with none, the explanation. */}
          {radar ? (
            <JaulaBand id="radar" labelledBy="rd-t">
                <Rotulo
                  id="rd-t"
                  title="Quién es mejor en qué"
                  meta={
                    <>
                      <b>Percentil 0–100</b> · los dos, frente {radar.divisionLabel ? `al ${radar.divisionLabel.toLowerCase()}` : "a su división"} (peleas UFC con estadísticas)
                    </>
                  }
                />
                {radar.red || radar.blue ? (
                  <SkillRadar radar={radar} redName={detail.fighterA.name} blueName={detail.fighterB.name} />
                ) : null}
                {!radar.red || !radar.blue ? (
                  <p className="mir__note" data-radar-notice>
                    {skillRadarNotice(radar, detail.fighterA, detail.fighterB)}
                  </p>
                ) : null}
            </JaulaBand>
          ) : null}

          {/* ─── HUECO 8 · Comparativa ─── averages per UFC fight with stats,
              mirrored (7.6). Folded on the phone only (owner, 8-dic-2026). */}
          <FoldOnPhone title="Las cifras, para los que quieren más" sub="Promedios por pelea en la UFC, lado a lado">
            <section
              className="band band--2"
              id="comparativa"
              aria-labelledby="cp-t"
            >
              <div className="wrap">
                <Rotulo
                  id="cp-t"
                  title="Comparativa"
                  meta={
                    <>
                      <b>Promedios por pelea</b> · en la UFC
                    </>
                  }
                />
                <MirrorTable
                  rows={averageRows}
                  redName={detail.fighterA.name}
                  blueName={detail.fighterB.name}
                  column="Por pelea"
                  label={`Promedios por pelea: ${detail.fighterA.name} a la izquierda, ${detail.fighterB.name} a la derecha`}
                />
                <p className="mir__cap">
                  <span>
                    La barra más llena y la cifra en tinta marcan quién va por
                    delante en cada dato.
                  </span>
                  <span>Peleas UFC con estadísticas.</span>
                </p>
              </div>
            </section>
          </FoldOnPhone>

          {/* ─── HUECO 9 · Enfrentamientos previos ─── direct history (7.8-7.10): the scheduled bout, the score and
              every fight they shared, with result, method and round. */}
          <section
            className="band band--2"
            id="previos"
            aria-labelledby="hd-t"
          >
            <div className="wrap">
              <Rotulo
                id="hd-t"
                title="Enfrentamientos previos"
                meta={
                  <>
                    <b>Historial directo</b> · cada pelea en la que
                    compartieron jaula
                  </>
                }
              />
              {/* Combates futuros ya anunciados entre ambos: su propia línea,
                  sin contaminar el marcador ni la lista de resultados. */}
              {directHistory.scheduled.map((fight) => (
                <Link
                  key={fight.fightId}
                  className="prog"
                  href={`/fights/${fight.fightId}`}
                >
                  <span className="plate plate--dim">Combate programado</span>
                  <p>
                    <b>{fight.eventName ?? "Evento por confirmar"}</b> ·{" "}
                    {formatDate(fight.eventDate)}
                    {fight.weightClass
                      ? ` · ${formatWeightClass(fight.weightClass)}`
                      : ""}
                  </p>
                  <span className="prog__go">
                    Ver la previa<span className="sr"> del combate</span>
                    <ArrowIcon />
                  </span>
                </Link>
              ))}
              {matchupSummary && directHistory.completed.length ? (
                <p className="hd__score">
                  <span className="hd__n">{detail.fighterA.name}</span>
                  <span className="num num-l">
                    {matchupSummary.redWins}–{matchupSummary.blueWins}
                  </span>
                  <span className="hd__n hd__n--b">{detail.fighterB.name}</span>
                  <small>{describeMatchupTies(matchupSummary)}</small>
                </p>
              ) : null}
              {directHistory.completed.length ? (
                <ol className="hd__list">
                  {directHistory.completed.map((fight) => {
                    // 🪤 NI ROJO NI AZUL: «redWin» means "the fighter in the
                    // form's red slot won" (?red=, matchup-history.ts), not the
                    // real corner of that night, which does not even travel.
                    // Who won is told by the text; the plate only says whether
                    // there was a winner (ink) or not (dim).
                    const desenlace = classifyDirectMatchup(
                      fight,
                      detail.fighterA.id,
                      detail.fighterB.id,
                    );
                    const TEXTO: Record<typeof desenlace, string> = {
                      redWin: `Ganó ${detail.fighterA.name}`,
                      blueWin: `Ganó ${detail.fighterB.name}`,
                      draw: "Empate",
                      nc: "Sin resultado",
                      scheduled: "Aún no disputada",
                    };
                    const won =
                      desenlace === "redWin" || desenlace === "blueWin";
                    return (
                      <li key={fight.fightId}>
                        <Link
                          className="hd__r"
                          href={`/fights/${fight.fightId}`}
                        >
                          <span
                            className={
                              won ? "plate plate--win" : "plate plate--dim"
                            }
                          >
                            {TEXTO[desenlace]}
                          </span>
                          <span className="hd__ev">
                            <b>{fight.eventName ?? "Evento desconocido"}</b>
                            <small>
                              {formatDate(fight.eventDate)}
                              {fight.weightClass
                                ? ` · ${formatWeightClass(fight.weightClass)}`
                                : ""}
                            </small>
                          </span>
                          <span className="hd__m">
                            {fight.method
                              ? formatMethod(fight.method)
                              : "Método no disponible"}
                            <small>
                              Asalto {fight.endRound ?? "—"} ·{" "}
                              {fight.endTime ?? "—"}
                            </small>
                          </span>
                          {/* pc-orden: a visible button-plate, not loose text. */}
                          <span className="btn btn--go hd__go">
                            Ver la pelea
                            <ArrowIcon />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              ) : detail.directMatchups.length === 0 ? (
                // Solo cuando no hay NADA (ni disputados ni programados): si
                // existe un combate programado, su línea ya cuenta la historia.
                <p className="titular titular--b hd__never">
                  No se encontraron peleas directas
                  <small>
                    Estos luchadores no tienen un enfrentamiento directo
                    registrado en la base de datos actual.
                  </small>
                </p>
              ) : null}
            </div>
          </section>
        </>
      ) : (
        // 7.19: the empty state. Each empty corner focuses its search box.
        <section className="band air enf-void" aria-labelledby="vd-t">
          <div className="wrap">
            <Rotulo
              id="vd-t"
              title="Construye tu enfrentamiento"
              meta={
                <>
                  <b>Dos esquinas</b> · cualquier pareja, de cualquier época
                </>
              }
            />
            <div className="void__grid">
              {(["red", "blue"] as const).map((corner) => {
                const plate = (
                  <span
                    className={
                      corner === "red" ? "plate plate--tally" : "plate plate--blue"
                    }
                  >
                    {corner === "red" ? "Esquina roja" : "Esquina azul"}
                  </span>
                );
                const cls = `slot${corner === "blue" ? " slot--b" : ""}`;
                const name = cornerName[corner];
                return name ? (
                  <div key={corner} className={`${cls} slot--on`}>
                    {plate}
                    <b>{name}</b>
                    <span>En su esquina</span>
                  </div>
                ) : (
                  <button
                    key={corner}
                    type="button"
                    className={cls}
                    onClick={() =>
                      document
                        .querySelector<HTMLInputElement>(
                          `.pick__c[data-corner="${corner}"] input`,
                        )
                        ?.focus()
                    }
                  >
                    <span className="slot__q" aria-hidden="true">
                      ?
                    </span>
                    {plate}
                    <b>Elige luchador</b>
                    <span>Escribe un nombre arriba o toca aquí</span>
                  </button>
                );
              })}
            </div>
            <p className="void__p">
              Elige dos luchadores para ver el cara a cara con récords, físico,
              golpeo y grappling, además del historial directo y la predicción
              del modelo.
            </p>
            <div className="void__acts">
              <Link className="btn btn--line" href="/fighters">
                Ver la plantilla
                <ArrowIcon />
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
