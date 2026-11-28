"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Info, Swords } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { FighterSearchCombobox } from "@/components/fighter-search-combobox";
import { StrikeSilhouette } from "@/components/fighter/strike-silhouette";
import { SectionHeading } from "@/components/section-heading";
import { VsGlove } from "@/components/vs-glove";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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

import { FaceOff, type FaceOffFighter } from "@/components/broadcast/face-off";
import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { PredictionSection } from "@/components/matchup/prediction-section";
import { buildAverageRows, buildTapeRows } from "@/lib/tale-tape";
import type { FighterComparisonProfile } from "@/lib/types";

// The page's text column. The face-off and the comparison band are NOT in it:
// they run edge to edge with their own .wrap, as on /fights and the mock-up
// (final/enfrentamiento.html); in a 1280 box the tape ran out of room (29-nov).
const BOX = "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8";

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
};

export function MatchupClient({
  initialRedFighter,
  initialBlueFighter,
  comparison,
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
    if (!canMatchup || !redFighter || !blueFighter) {
      return;
    }

    setLoading(true);
    setError(null);
    setUnavailable(false);

    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          redFighterId: redFighter.id,
          blueFighterId: blueFighter.id,
        }),
      });

      // 503 = service not deployed / unreachable. Treat it as a neutral
      // "not available" state, not a hard error.
      if (response.status === 503) {
        setPrediction(null);
        setUnavailable(true);
        return;
      }

      const data = (await response.json()) as
        PredictionResponse | { error: string };

      if (!response.ok || "error" in data) {
        throw new Error("error" in data ? data.error : "La predicción falló.");
      }

      setPrediction(data);
    } catch (caughtError) {
      setPrediction(null);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "La predicción falló.",
      );
    } finally {
      setLoading(false);
    }
  }

  const showPrediction = Boolean(
    prediction &&
    redFighter &&
    blueFighter &&
    prediction.fighters.red.id === redFighter.id &&
    prediction.fighters.blue.id === blueFighter.id,
  );

  return (
    <div className="space-y-10">
      <div className={BOX}>
        <Card className="overflow-visible border-border bg-card">
          <CardContent className="space-y-8 p-6 sm:p-8">
            <SectionHeading
              as="h1"
              eyebrow="Cara a cara"
              title="Arma tu enfrentamiento UFC"
              description="Fija las esquinas roja y azul para ver al instante el cara a cara con récords, físico, golpeo y grappling. Después dispara la predicción de IA."
            />
            <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-end">
              <FighterSearchCombobox
                label="Esquina roja"
                value={redFighter}
                onSelect={handleSelectRed}
                excludeId={blueFighter?.id}
              />
              <div className="flex justify-center pb-2">
                <VsGlove size={48} className="size-12" />
              </div>
              <FighterSearchCombobox
                label="Esquina azul"
                value={blueFighter}
                onSelect={handleSelectBlue}
                excludeId={redFighter?.id}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {canMatchup && detail ? (
        <>
          {hypothetical ? (
            <div className={BOX}>
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <span>
                  <span className="font-semibold">
                    Enfrentamiento hipotético:
                  </span>{" "}
                  {formatWeightClass(detail.fighterA.latestWeightClass ?? "")}{" "}
                  contra{" "}
                  {formatWeightClass(detail.fighterB.latestWeightClass ?? "")} —
                  por peso y división, esta pelea no se daría en la realidad.
                </span>
              </div>
            </div>
          ) : null}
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
                    <p className="fin__p">
                      {directHistory.completed.length === 1
                        ? "Se han cruzado una vez"
                        : `Se han cruzado ${directHistory.completed.length} veces`}{" "}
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

          {/* Averages per UFC fight with stats, mirrored (7.6). */}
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

          {/* Strike silhouettes — instant, no prediction needed */}
          <section className={`${BOX} space-y-6`}>
            <SectionHeading
              eyebrow="Golpeo"
              title="Silueta de golpes"
              description="Dónde conecta y dónde recibe cada peleador, por zona y posición, según su historial registrado."
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="font-display text-sm font-bold uppercase tracking-tight text-corner-red">
                  {detail.fighterA.name}
                </p>
                <StrikeSilhouette
                  profile={detail.fighterA.strikeProfile}
                  showHeader={false}
                />
              </div>
              <div className="space-y-3">
                <p className="font-display text-sm font-bold uppercase tracking-tight text-corner-blue">
                  {detail.fighterB.name}
                </p>
                <StrikeSilhouette
                  profile={detail.fighterB.strikeProfile}
                  showHeader={false}
                />
              </div>
            </div>
          </section>

          {/* Direct matchup history */}
          <section className={`${BOX} space-y-6`}>
            <SectionHeading
              eyebrow="Historial directo"
              title="Enfrentamientos previos"
              description="Cada pelea registrada en la que estos dos luchadores compartieron la jaula."
            />
            {/* Combates futuros ya anunciados entre ambos: tarjeta propia, sin
                contaminar el resumen ni las tarjetas de resultados. */}
            {directHistory.scheduled.map((fight) => (
              <Link key={fight.fightId} href={`/fights/${fight.fightId}`}>
                <Card className="border-dashed border-primary/40 bg-primary/5 transition hover:border-primary/60 hover:bg-primary/10">
                  <CardContent className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <Badge className="border-primary/20 bg-primary/10 text-primary">
                          <CalendarDays />
                          Combate programado
                        </Badge>
                        {fight.weightClass ? (
                          <Badge
                            variant="secondary"
                            className="bg-muted text-muted-foreground"
                          >
                            {formatWeightClass(fight.weightClass)}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="font-display text-lg font-bold uppercase leading-tight tracking-tight text-foreground">
                        {fight.eventName ?? "Evento por confirmar"}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(fight.eventDate)}
                      </p>
                    </div>
                    <p className="text-sm font-medium text-primary">
                      Ver la previa del combate →
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
            {matchupSummary && directHistory.completed.length ? (
              <Card className="border-border bg-primary/5">
                <CardContent className="grid gap-4 p-6 md:grid-cols-3 md:items-center">
                  <div>
                    <p className="font-display text-sm font-bold uppercase tracking-tight text-corner-red">
                      {detail.fighterA.name}
                    </p>
                    <p className="tabular mt-2 font-display text-3xl font-bold text-foreground">
                      {matchupSummary.redWins}
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="font-mono text-xs font-semibold uppercase tracking-[0.35em] text-primary">
                      Cara a cara
                    </p>
                    <p className="mt-2 text-lg text-muted-foreground">
                      {describeMatchupTies(matchupSummary)}
                    </p>
                  </div>
                  <div className="text-left md:text-right">
                    <p className="font-display text-sm font-bold uppercase tracking-tight text-corner-blue">
                      {detail.fighterB.name}
                    </p>
                    <p className="tabular mt-2 font-display text-3xl font-bold text-foreground">
                      {matchupSummary.blueWins}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}
            <div className="grid gap-4">
              {directHistory.completed.length ? (
                directHistory.completed.map((fight) => (
                  <Link key={fight.fightId} href={`/fights/${fight.fightId}`}>
                    <Card className="border-border bg-card transition hover:border-primary/30 hover:bg-accent">
                      <CardContent className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center">
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <Badge
                              variant="secondary"
                              className="bg-muted text-muted-foreground"
                            >
                              {fight.weightClass
                                ? formatWeightClass(fight.weightClass)
                                : "Categoría no disponible"}
                            </Badge>
                            {/* Aquí solo llegan peleas disputadas. El "Empate
                                / No contest" de antes no se mojaba porque la
                                query no traía con qué: ahora el método separa
                                las dos cosas (fight-result.ts).

                                🪤 Y HASTA EL 15-AGO LOS CINCO DESENLACES IBAN
                                DEL MISMO COLOR: `bg-primary/10 text-primary`
                                para «Ganó A», «Ganó B», «Empate» y «Sin
                                resultado». El color no decía nada, y encima el
                                tinte no aguantaba: la Card de arriba lleva
                                `hover:bg-accent`, así que el fondo cambia bajo
                                el badge y con el ratón encima el ratio caía a
                                4,03-4,38 en varias ramas. Ninguna auditoría lo
                                veía, porque axe no simula el puntero.

                                Los badges SÓLIDOS lo arreglan por los dos
                                lados: el fondo es opaco, así que el hover deja
                                de importar, y cada desenlace tiene su color.
                                Medido token + su foreground: 5,54/6,12 el rojo
                                y el azul en claro, 5,26/5,59 en oscuro, 4,92 y
                                8,97 el «sin resultado». El empate va en
                                `outline` porque NO hay token --draw y darle el
                                gris de `bg-muted` lo confundiría con el chip de
                                categoría que va justo al lado. */}
                            {(() => {
                              const desenlace = classifyDirectMatchup(
                                fight,
                                detail.fighterA.id,
                                detail.fighterB.id,
                              );
                              // 🪤 NI ROJO NI AZUL AQUI. El primer intento pinto
                              // redWin en bg-corner-red y blueWin en
                              // bg-corner-blue, y era un color que MENTIA:
                              // 'redWin' no significa "gano la esquina roja",
                              // significa "gano el luchador que el usuario metio
                              // en la ranura roja del formulario"
                              // (matchup-history.ts:30 compara contra fighterA,
                              // que es el ?red= de la URL). La esquina real ni
                              // siquiera viaja: DirectMatchupFight no la trae.
                              // Y justo encima la pagina rotula "Esquina roja" y
                              // "Esquina azul", asi que el lector lee ese color
                              // como un dato del combate. Intercambiar los dos
                              // luchadores en el formulario cambiaba el color del
                              // MISMO combate pasado.
                              //
                              // Los dos desenlaces con ganador comparten color:
                              // el badge afirma "hubo ganador", que es cierto, y
                              // QUIEN gano lo dice su texto.
                              const ESTILO: Record<typeof desenlace, string> = {
                                redWin:
                                  "border-transparent bg-win text-win-foreground",
                                blueWin:
                                  "border-transparent bg-win text-win-foreground",
                                draw: "border-border bg-transparent text-foreground",
                                nc: "border-transparent bg-nc text-nc-foreground",
                                scheduled:
                                  "border-border bg-transparent text-foreground",
                              };
                              const TEXTO: Record<typeof desenlace, string> = {
                                redWin: `Ganó ${detail.fighterA.name}`,
                                blueWin: `Ganó ${detail.fighterB.name}`,
                                draw: "Empate",
                                nc: "Sin resultado",
                                scheduled: "Aún no disputada",
                              };
                              return (
                                <Badge className={ESTILO[desenlace]}>
                                  {TEXTO[desenlace]}
                                </Badge>
                              );
                            })()}
                          </div>
                          <p className="font-display text-lg font-bold uppercase leading-tight tracking-tight text-foreground">
                            {fight.eventName ?? "Evento desconocido"}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {formatDate(fight.eventDate)} ·{" "}
                            {fight.method
                              ? formatMethod(fight.method)
                              : "Método no disponible"}{" "}
                            · Asalto {fight.endRound ?? "—"} ·{" "}
                            {fight.endTime ?? "—"}
                          </p>
                        </div>
                        <p className="text-sm font-medium text-primary">
                          Abrir detalles de la pelea →
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                ))
              ) : detail.directMatchups.length === 0 ? (
                // Solo cuando no hay NADA (ni disputados ni programados): si
                // existe un combate programado, su tarjeta ya cuenta la historia.
                <Card className="border-dashed border-border bg-card">
                  <CardContent className="flex flex-col items-center gap-4 px-6 py-16 text-center">
                    <Swords className="size-8 text-muted-foreground" />
                    <div className="space-y-2">
                      <p className="text-2xl font-semibold text-foreground">
                        No se encontraron peleas directas
                      </p>
                      <p className="max-w-xl text-sm text-muted-foreground">
                        Estos luchadores no tienen un enfrentamiento directo
                        registrado en la base de datos actual.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </section>

          {/* AI prediction — triggered on demand (slow Python model) */}
          <div className={BOX}>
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
        </>
      ) : (
        <div className={BOX}>
          <Card className="border-dashed border-border bg-card">
            <CardContent className="flex flex-col items-center gap-5 px-6 py-20 text-center">
              <div className="flex size-16 items-center justify-center rounded-3xl border border-primary/20 bg-primary/10 text-primary">
                <Swords className="size-7" />
              </div>
              <div className="space-y-2">
                <p className="font-display text-3xl font-bold text-foreground">
                  Construye tu enfrentamiento
                </p>
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                  Elige dos luchadores para desbloquear el cara a cara con
                  récords, herramientas físicas, golpeo y grappling, además del
                  historial directo y la predicción de IA.
                </p>
              </div>
              <Link href="/fighters">
                <Button className="bg-primary text-primary-foreground hover:ring-3 hover:ring-primary/40">
                  Ver la plantilla
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
