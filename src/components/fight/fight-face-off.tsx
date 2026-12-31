import Link from "next/link";
import type { ReactNode } from "react";

import { BackLink } from "@/components/broadcast/back-link";
import { ShareButton } from "@/components/share-button";
import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { FaceOff, type FaceOffFighter } from "@/components/broadcast/face-off";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred } from "@/components/broadcast/split-bar";
import { CasasFoco } from "@/components/fighter/casas-foco";
import { EventCountdown } from "@/components/home/event-countdown";
import { ModelPanel } from "@/components/market-model-comparison";
import {
  formatControlTime,
  formatDate,
  formatMethod,
  formatRecord,
  formatWeightClass,
  isDecisionMethod,
} from "@/lib/format";
import { fightLivePhase, type FightLivePhase } from "@/lib/fight-live";
import { halfBodyPair } from "@/lib/fighter-photo";
import { firstSegmentStart } from "@/lib/live-event";
import { liveStatusLabel, type LiveFightStats } from "@/lib/live-stats";
import { marketFavorite } from "@/lib/odds";
import { ciudadDeLaSede, sedeEs } from "@/lib/sede";
import { buildTapeRows } from "@/lib/tale-tape";
import type { FightCompetitor, FightDetail } from "@/lib/types";
import { veladaWhenText } from "@/lib/velada-when";
import { parseYouTubeId, resolveFightVideoUrl } from "@/lib/video";

// A FightDetail in the one face-off. Used by /fights/[id] (variant «pelea":
// head with the page's h1, result / preview / cancelled panel) and by the
// fighter page for the next bout (variant «ficha»: «Próxima velada» panel,
// «Predecir esta pelea» and «Ver la velada»). Same corners, same tape.

export function fightCompetitorToFaceOff(c: FightCompetitor, division: string | null): FaceOffFighter {
  return {
    id: c.id,
    name: c.name,
    nickname: c.nickname,
    nationality: c.nationality,
    record: formatRecord(c.wins, c.losses, c.draws),
    headshotUrl: c.headshotUrl,
    fullBodyUrl: c.fullBodyUrl ?? null,
    standingBodyUrl: c.standingBodyUrl ?? null,
    standingBodyUrlL: c.standingBodyUrlL ?? null,
    standingBodyUrlR: c.standingBodyUrlR ?? null,
    division,
  };
}

export type FightState = "finished" | "upcoming" | "live" | "sealing" | "cancelled";

/**
 * Same rule as the page: no winner and no method = still to be fought. With
 * its live_fight_stats row saying a round is under way (/en-vivo's «en curso»,
 * isFightOnNow) it is «live» instead ([fights], fight 22143 on 5-dic-2026: the
 * header said «Aún no se ha disputado» during the fight). With ESPN already
 * closing it ('post' / END_OF_FIGHT) and the result not in the base yet it is
 * «sealing» (22143: ~76 s back to «Previa» before the result). Intros and
 * walkouts (ESPN sends them with round 1) stay «upcoming». A result in the
 * base always wins over the live row.
 */
export function fightState(
  fight: Pick<FightDetail, "status" | "winnerId" | "method">,
  live?: LiveFightStats | null,
): FightState {
  if (fight.status === "cancelled") return "cancelled";
  if (fight.winnerId != null || fight.method != null) return "finished";
  const phase = fightLivePhase(live, null);
  if (phase === "sealing") return "sealing";
  return phase ? "live" : "upcoming";
}

/** «9:58 en total» from the round it ended in and the clock (rounds of 5 min). */
function totalTime(endRound: number | null, endTime: string | null): string | null {
  if (endRound == null || !endTime) return null;
  const m = /^(\d+):(\d{2})$/.exec(endTime.trim());
  if (!m) return null;
  return formatControlTime((endRound - 1) * 300 + Number(m[1]) * 60 + Number(m[2]));
}

function weightPlate(fight: FightDetail): ReactNode {
  return fight.weightClass ? <span className="plate plate--line">{formatWeightClass(fight.weightClass)}</span> : null;
}

/** Mock-up A: «Cinturón del peso ligero», gold, on a UFC belt bout (cinturon-ufc.ts). */
function beltPlate(fight: FightDetail): ReactNode {
  // [d-19] Mock-up A: the BMF has its own gold plate, «Cinturón BMF en juego»
  // before the fight and «Cinturón BMF» once fought. Only from UFCStats' label
  // (bmfPorRotuloSql); it is never a UFC belt, so both plates never meet.
  if (fight.isBmfFight) {
    const fought = fight.winnerId != null || fight.method != null || fight.status === "cancelled";
    return <span className="plate plate--gold">{fought ? "Cinturón BMF" : "Cinturón BMF en juego"}</span>;
  }
  if (!fight.isTitleFight) return null;
  const division = fight.weightClass ? formatWeightClass(fight.weightClass) : null;
  const label = division && division !== "—" ? `Cinturón del ${division.toLowerCase()}` : "Combate por el cinturón";
  return <span className="plate plate--gold">{label}</span>;
}

/** «2:27 de 25:00» with the scheduled rounds (mock-up A); without them, «2:27 en total». */
export function fightClockLabel(fight: Pick<FightDetail, "endRound" | "endTime" | "scheduledRounds">): string | null {
  const total = totalTime(fight.endRound, fight.endTime);
  if (!total) return null;
  return fight.scheduledRounds ? `${total} de ${formatControlTime(fight.scheduledRounds * 300)}` : `${total} en total`;
}

function ResultPanel({ fight }: { fight: FightDetail }) {
  // Went to the cards and nobody won: a draw, and it has to be said (59 fights).
  const esEmpate = fight.winnerId == null && isDecisionMethod(fight.method);
  const total = fightClockLabel(fight);
  return (
    <div className="fin">
      <div className="fin__m">
        <span className="plate plate--tally">Final</span>
        {weightPlate(fight)}
        {beltPlate(fight)}
      </div>
      {fight.endTime ? <span className="num num-xl fin__t">{fight.endTime}</span> : null}
      <p className="fin__r">
        {esEmpate ? "Empate" : fight.method ? formatMethod(fight.method) : "Resultado no disponible"}{" "}
        <span>· Asalto {fight.endRound ?? "—"}</span>
      </p>
      {/* In a draw the method goes second: first WHAT happened, then HOW. */}
      {esEmpate && fight.method ? <p className="fin__p">{formatMethod(fight.method)}</p> : null}
      <dl className="fin__dl">
        <div>
          <dt>Árbitro</dt>
          <dd>{fight.referee ?? "—"}</dd>
        </div>
        <div>
          <dt>Combate</dt>
          <dd>{total ?? "—"}</dd>
        </div>
      </dl>
    </div>
  );
}

function PreviewPanel({ fight, countdown = false }: { fight: FightDetail; countdown?: boolean }) {
  // Mock-up A, «Combate próximo»: with the card's real times, the centre panel
  // counts down (EventCountdown, the fighter page's clock) instead of the date.
  const times = {
    startTime: fight.startTime ?? null,
    prelimsTime: fight.prelimsTime ?? null,
    earlyPrelimsTime: fight.earlyPrelimsTime ?? null,
  };
  if (countdown && firstSegmentStart({ eventDate: null, ...times }) != null) {
    return (
      <div className="fin">
        <div className="fin__m">
          <span className="plate plate--dim">
            {fight.scheduledRounds ? `Previa · ${fight.scheduledRounds} asaltos` : "Previa"}
          </span>
          {weightPlate(fight)}
          {beltPlate(fight)}
        </div>
        <EventCountdown look="clock" eventDate={null} {...times} />
      </div>
    );
  }
  return (
    <div className="fin">
      <div className="fin__m">
        <span className="plate plate--dim">Previa</span>
        {weightPlate(fight)}
        {beltPlate(fight)}
      </div>
      <p className="fin__r fin__t">{formatDate(fight.eventDate)}</p>
      <p className="fin__p">
        {fight.scheduledRounds ? (
          <>
            Combate a <b>{fight.scheduledRounds} asaltos</b>.{" "}
          </>
        ) : null}
        {fight.red.id == null || fight.blue.id == null ? "Rivales por confirmar." : "Aún no se ha disputado."}
      </p>
    </div>
  );
}

/**
 * [fights] The fight is on: the live plate with its light (DESIGN «Luz de
 * directo en placa», the same as the header's «En directo») and where it is,
 * in ESPN's words translated as /en-vivo does («Asalto 2 · 3:12», «Descanso ·
 * fin del asalto 1»). After the LAST scheduled round there is no rest: it
 * waits for the decision. Closed by ESPN and no result yet: a dim plate
 * («Terminado»: neither live nor a result, DESIGN rule for the red plate).
 */
function LivePanel({ fight, phase, live }: { fight: FightDetail; phase: FightLivePhase; live: LiveFightStats }) {
  const sealing = phase === "sealing";
  const headline =
    phase === "sealing"
      ? "Resultado en camino"
      : phase === "awaiting-decision"
        ? `Fin del asalto ${live.period} · esperando la decisión`
        : (liveStatusLabel(live) ?? "En curso");
  const note =
    phase === "sealing"
      ? "Ha terminado; falta el resultado oficial."
      : phase === "awaiting-decision"
        ? "Ha terminado el último asalto; falta la decisión de los jueces."
        : "Se está disputando ahora.";
  return (
    <div className="fin" data-fight-live={phase}>
      <div className="fin__m">
        {sealing ? (
          <span className="plate plate--dim">Terminado</span>
        ) : (
          <span className="plate plate--tally">
            <span className="dot is-live" aria-hidden="true" />
            En curso
          </span>
        )}
        {weightPlate(fight)}
      </div>
      <p className="fin__r fin__t">{headline}</p>
      <p className="fin__p">
        {fight.scheduledRounds ? (
          <>
            Combate a <b>{fight.scheduledRounds} asaltos</b>.{" "}
          </>
        ) : null}
        {note}
      </p>
    </div>
  );
}

function CancelledPanel({ fight }: { fight: FightDetail }) {
  return (
    <div className="fin">
      <div className="fin__m">
        <span className="plate plate--dim">Cancelado</span>
        {weightPlate(fight)}
      </div>
      <p className="fin__r fin__t">No llegó a disputarse</p>
      <p className="fin__p">Sin resultado no hay vídeo, película ni asalto a asalto. El cara a cara y el radar se quedan.</p>
    </div>
  );
}

/**
 * An upcoming bout with a line and both corners: the odds and «Predecir con el
 * modelo» go in the face-off's centre panel (ModelPanel) and the long reading
 * in the band right under it (MarketModelComparison). Same rule in the page
 * and here.
 */
export function showsModelBlock(fight: Pick<FightDetail, "status" | "winnerId" | "method" | "oddsRed" | "oddsBlue" | "red" | "blue">): boolean {
  return (
    fightState(fight) === "upcoming" &&
    fight.red.id != null &&
    fight.blue.id != null &&
    marketFavorite(fight.oddsRed, fight.oddsBlue) != null
  );
}

/**
 * The card's short name for the back link, one that tells cards apart
 * (final/pelea.html §1, «Cartelera · UFC Doha»):
 *   · a numbered event → its number: «Polymarket UFC 334: Gane vs. Hokit» → «UFC 334»;
 *   · any other (Fight Night, Noche UFC, TUF finales…) → its city, in Spanish:
 *     «UFC Fight Night: Adesanya vs. Magomedov» in Riyadh → «UFC Riad»;
 *   · no city → its headliners: «UFC · Adesanya vs Magomedov».
 * Until 29-nov it cut at the colon, and every Fight Night (most cards) read
 * «UFC Fight Night».
 */
// Most Fight Nights are at the Apex: «UFC Las Vegas» alone tells no card from
// another, so there the short date goes with it («UFC Las Vegas · 14 jun»).
function shortDate(date: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(d)
    .replace(".", "");
}

export function cardShortName(
  eventName: string | null,
  location?: string | null,
  eventDate?: string | null,
): string | null {
  const name = eventName?.trim();
  if (!name) return null;
  const numbered = /\bUFC (\d+)\b/i.exec(name);
  if (numbered) return `UFC ${numbered[1]}`;
  const city = ciudadDeLaSede(location);
  if (city === "Las Vegas") {
    const day = shortDate(eventDate);
    return day ? `UFC ${city} · ${day}` : `UFC ${city}`;
  }
  if (city) return `UFC ${city}`;
  const colon = name.indexOf(":");
  const headliners = colon >= 0 ? name.slice(colon + 1).replace(/\bvs\./gi, "vs").trim() : "";
  return headliners ? `UFC · ${headliners}` : name;
}

function winnerCorner(fight: FightDetail): "red" | "blue" | null {
  if (fight.winnerId == null) return null;
  if (fight.winnerId === fight.red.id) return "red";
  if (fight.winnerId === fight.blue.id) return "blue";
  return null;
}

/** /fights/[id]: the result and the face-off in one block, with the page's h1. */
export function FightPageFaceOff({
  fight,
  live = null,
  frozenForecast = false,
  previewForecast = false,
  ranks,
  tapeExtra,
}: {
  fight: FightDetail;
  /** [d-19] The tape's wide row, «Últimas 5» (streamed by the page in its own <Suspense>). */
  tapeExtra?: ReactNode;
  /** «N.º 3 ligero» per corner (fighterRankNote), after the record (mock-up A). */
  ranks?: { red: string | null; blue: string | null };
  /**
   * [prox-1] The model's forecast was frozen before the night: with odds the
   * centre panel draws it; without them it is in the band at the bottom. No button.
   */
  frozenForecast?: boolean;
  /**
   * [prox-1] Nothing frozen, but this morning's provisional forecast
   * (fight_previews) is in the centre panel. No button.
   */
  previewForecast?: boolean;
  /** Its live_fight_stats row (getLiveFightStats), only asked while it has no result. */
  live?: LiveFightStats | null;
}) {
  const state = fightState(fight, live);
  const phase = state === "live" || state === "sealing" ? fightLivePhase(live, fight.scheduledRounds) : null;
  const red = { ...fightCompetitorToFaceOff(fight.red, fight.weightClass), rankNote: ranks?.red ?? null };
  const blue = { ...fightCompetitorToFaceOff(fight.blue, fight.weightClass), rankNote: ranks?.blue ?? null };
  const canCompare = fight.red.id != null && fight.blue.id != null;
  // Official YouTube video → it is embedded under the face-off; otherwise the
  // button searches for it (functions 6.9 and 6.10).
  const embedded = state === "finished" && parseYouTubeId(fight.videoUrl) != null;
  const card = cardShortName(fight.eventName, fight.location, fight.eventDate);
  const market = marketFavorite(fight.oddsRed, fight.oddsBlue);
  const modelBlock = showsModelBlock(fight) && market != null;
  const backHref = fight.eventId != null ? `/eventos/${fight.eventId}` : "/eventos";
  const backLabel = fight.eventId != null ? (card ? `Cartelera · ${card}` : "Cartelera") : "Eventos";

  const head = (
    <div className="dh">
      {/* The useful parent of a fight is ITS card, not the events list (6.1). */}
      {/* «Volver a …» as its accessible name (BackLink, WCAG 2.5.3: it contains
          the visible label), so it is not one more link called «Cartelera».
          It names its card (final/pelea.html §1, «Cartelera · UFC Doha»). */}
      <div className="volver">
        <BackLink href={backHref} label={backLabel} />
        <ShareButton path={`/fights/${fight.id}`} title={`${fight.red.name} vs ${fight.blue.name}`} />
      </div>
      <Rotulo
        as="p"
        // Mock-up A: the big plate in every state («Resultado», «Previa»…).
        major
        title={
          state === "finished"
            ? "Resultado"
            : state === "live"
              ? "En curso"
              : state === "sealing"
                ? "Terminado"
              : state === "upcoming"
                ? "Previa"
                : "Cancelado"
        }
        meta={
          <>
            <b>{fight.eventName ?? "Evento desconocido"}</b> ·{" "}
            {(state === "upcoming" ? veladaWhenText(fight) : null) ?? formatDate(fight.eventDate)}
            {fight.location ? ` · ${sedeEs(fight.location)}` : ""}
          </>
        }
      />
      <h1 className="dh__h" id="h1">
        {fight.red.name} <em className="dh__vs">vs</em> {fight.blue.name}
      </h1>
    </div>
  );

  const videoLabel = fight.videoUrl ? "Ver combate" : "Buscar el combate en YouTube";
  // Mock-up A, «Combate próximo»: with the model in the centre panel, the foot
  // keeps the way to compare them («Compararlos», as in a finished bout).
  const compare = canCompare ? (
    <div>
      <Link className="btn btn--line" href={`/enfrentamiento?red=${fight.red.id}&blue=${fight.blue.id}`}>
        Compararlos
        <ArrowIcon />
      </Link>
    </div>
  ) : null;
  const actions =
    state === "finished" ? (
      <>
        <p>
          Récord, edad y última pelea son los de hoy.{" "}
          {embedded ? (
            <>
              El <b>vídeo oficial</b> del combate está justo debajo.
            </>
          ) : fight.videoUrl ? (
            <>
              Hay <b>vídeo del combate</b> enlazado: se abre en YouTube.
            </>
          ) : (
            <>
              Aún no hay <b>vídeo oficial enlazado</b> de este combate: el botón lo busca en YouTube.
            </>
          )}
        </p>
        <div>
          {!embedded ? (
            <a
              className="btn btn--go"
              href={resolveFightVideoUrl(fight.videoUrl, fight.red.name, fight.blue.name, fight.eventName ?? undefined)}
              target="_blank"
              rel="noreferrer"
              // WCAG 2.5.3: the name starts with the visible label.
              aria-label={`${videoLabel}: ${fight.red.name} vs ${fight.blue.name}`}
            >
              {videoLabel}
              <ArrowIcon />
            </a>
          ) : null}
          {canCompare ? (
            <Link className="btn btn--line" href={`/enfrentamiento?red=${fight.red.id}&blue=${fight.blue.id}`}>
              Compararlos
              <ArrowIcon />
            </Link>
          ) : null}
        </div>
      </>
    ) : state === "live" || state === "sealing" ? (
      // [fights] While it is fought, the way to the live page. An outline
      // button: the header already carries the red way in (one --go per
      // screen, DESIGN rule 3), and with odds «Predecir con el modelo» is red.
      <>
        <p>
          Golpes, derribos y control <b>asalto a asalto</b>, en la página del directo.
        </p>
        <div>
          <Link className="btn btn--line" href="/en-vivo">
            Seguir en directo
            <ArrowIcon />
          </Link>
        </div>
      </>
    ) : state === "upcoming" ? (
      // «pelea-pasada», upcoming half: «Predecir» stays at the top. With a line
      // it is in the centre panel (ModelPanel, final/pelea.html «futura»);
      // without one, it is here (6.22); with a rival still to be named, it
      // says so (6.23).
      !canCompare ? (
        <p>
          El rival aún está <b>por confirmar</b>. Vuelve cuando se anuncie el emparejamiento completo.
        </p>
      ) : modelBlock && frozenForecast ? (
        <>
          <p>
            Las cuotas y la <b>predicción del modelo, guardada antes de la velada</b>, están en el centro del cara a
            cara; más abajo, en «Quién gana», si coinciden y por qué.
          </p>
          {compare}
        </>
      ) : modelBlock && previewForecast ? (
        <>
          <p>
            Las cuotas y la <b>predicción provisional del modelo</b>, que se recalcula cada mañana, están en el centro
            del cara a cara; más abajo, en «Quién gana», si coinciden y por qué.
          </p>
          {compare}
        </>
      ) : modelBlock ? (
        <>
          <p>
            Las cuotas y el botón <b>Predecir con el modelo</b> están en el centro del cara a cara; más abajo, en «Quién gana», si el modelo
            coincide con las casas y por qué.
          </p>
          {compare}
        </>
      ) : frozenForecast ? (
        // No odds today, but the forecast was frozen: it is in its band at the
        // bottom (FrozenForecastBand, #prediccion); computing another one here
        // would not be the forecast said before the night (review of 7-dic).
        <>
          <p>
            La <b>predicción del modelo, guardada antes de la velada</b>, está más abajo, en «Casas y modelo».
          </p>
          <div>
            <a className="btn btn--go" href="#prediccion">
              Ver la predicción guardada
              <ArrowIcon />
            </a>
          </div>
        </>
      ) : (
        <>
          <p>
            ¿Quién se lleva la victoria? El modelo lo estima con <b>los datos de los dos</b>: es una estimación,
            no una certeza.
          </p>
          <div>
            <Link className="btn btn--go" href={`/enfrentamiento?red=${fight.red.id}&blue=${fight.blue.id}`}>
              Predecir esta pelea
              <ArrowIcon />
            </Link>
          </div>
        </>
      )
    ) : null;

  return (
    <FaceOff
      variant="pelea"
      red={red}
      blue={blue}
      winner={state === "finished" ? winnerCorner(fight) : null}
      head={head}
      panel={
        state === "finished" ? (
          <ResultPanel fight={fight} />
        ) : state === "upcoming" || state === "live" || state === "sealing" ? (
          <>
            {phase && live ? (
              <LivePanel fight={fight} phase={phase} live={live} />
            ) : (
              <PreviewPanel fight={fight} countdown={state === "upcoming"} />
            )}
            {/* final/pelea.html «futura»: the odds and «Predecir con el modelo»
                in the centre of the face-off (it shares its state with the
                band #prediccion, FightPredictionProvider in the page). A bout
                with a rival to be named keeps only the odds. */}
            {modelBlock ? (
              <ModelPanel redName={fight.red.name} blueName={fight.blue.name} market={market} />
            ) : (
              <CasasBar fight={fight} />
            )}
          </>
        ) : (
          <CancelledPanel fight={fight} />
        )
      }
      tape={buildTapeRows(fight.red, fight.blue, { lastFight: true })}
      tapeExtra={tapeExtra}
      actions={actions}
      labelledBy="h1"
    />
  );
}

/**
 * «Favorito de las casas» (final/ficha.html §2): the odds without the
 * bookmaker's margin, red left and blue right. Plan rule `rotulo-casas`: a bar
 * that comes from the odds says so; «Predicción del modelo» only where the
 * figure comes from /api/predict.
 */
function CasasBar({ fight }: { fight: FightDetail }) {
  const market = marketFavorite(fight.oddsRed, fight.oddsBlue);
  if (!market) return null;
  return (
    <CasasPred
      redImplied={market.redImplied}
      redName={fight.red.name}
      blueName={fight.blue.name}
      aside={fight.weightClass ? formatWeightClass(fight.weightClass) : null}
    />
  );
}

/** Fighter page: the next bout as the face-off (function 3.38). */
export function NextBoutFaceOff({
  fight,
  count,
  ranks,
  fighterId,
}: {
  fight: FightDetail;
  /** Whose page this is (d-7, D3): his corner is not always the red one. */
  fighterId: number;
  /** Bouts announced in total (the rest are listed under it). */
  count: number;
  /** «#9» / «C» per corner, from the current rankings (fighterRankLabel). */
  ranks?: { red: string | null; blue: string | null };
}) {
  const red = { ...fightCompetitorToFaceOff(fight.red, fight.weightClass), rank: ranks?.red ?? null };
  const blue = { ...fightCompetitorToFaceOff(fight.blue, fight.weightClass), rank: ranks?.blue ?? null };
  const canPredict = fight.red.id != null && fight.blue.id != null;
  // The countdown only with a real time (final/ficha.html §2): without one,
  // EventCountdown would fall back to midnight UTC of the day, a guess.
  const times = {
    startTime: fight.startTime ?? null,
    prelimsTime: fight.prelimsTime ?? null,
    earlyPrelimsTime: fight.earlyPrelimsTime ?? null,
  };
  const hasTime = firstSegmentStart({ eventDate: null, ...times }) != null;
  // d-7 «A + C» (T2): «Favorito de las casas» is this section's banda foco,
  // HIS figure in his corner's colour. Not CasasBar: that one is shared with
  // /fights and /eventos and does not change (crítica A4).
  const market = marketFavorite(fight.oddsRed, fight.oddsBlue);
  const own = fight.blue.id != null && fight.blue.id === fighterId ? "blue" : "red";
  return (
    <FaceOff
      variant="ficha"
      id="proximo"
      // ~1.900 px below the top at 390: its photos must not compete with the hero's LCP.
      loading="lazy"
      labelledBy="px-t"
      red={red}
      blue={blue}
      head={
        <Rotulo
          id="px-t"
          title="Próximos combates"
          meta={
            <>
              <b>
                {count} {count === 1 ? "anunciado" : "anunciados"}
              </b>{" "}
              · según el calendario actual
            </>
          }
        />
      }
      panel={
        <>
          <Rotulo
            as="h3"
            major
            title="Próxima velada"
            meta={
              <>
                <b>{veladaWhenText(fight) ?? formatDate(fight.eventDate)}</b>
                {fight.location ? ` · ${sedeEs(fight.location)}` : ""}
              </>
            }
          />
          {/* Op-AC §2: the band right under the event's date, before the countdown */}
          <CasasFoco
            redImplied={market?.redImplied ?? null}
            red={{ name: fight.red.name }}
            blue={{ name: fight.blue.name }}
            own={own}
            division={fight.weightClass ? formatWeightClass(fight.weightClass) : null}
          />
          {hasTime ? <EventCountdown look="clock" eventDate={null} {...times} /> : null}
          <div className="fin">
            <div className="fin__m">
              <span className="plate plate--dim">Previa</span>
              {weightPlate(fight)}
            </div>
            <p className="fin__p">
              {fight.eventId != null ? (
                <Link href={`/eventos/${fight.eventId}`}>{fight.eventName ?? "Evento por confirmar"}</Link>
              ) : (
                (fight.eventName ?? "Evento por confirmar")
              )}
              {fight.scheduledRounds ? (
                <>
                  {" "}
                  · <b>{fight.scheduledRounds} asaltos</b>
                </>
              ) : null}
            </p>
          </div>
        </>
      }
      tape={buildTapeRows(fight.red, fight.blue, { lastFight: true })}
      actions={
        <>
          <p>
            {canPredict ? (
              <>
                El modelo lo estima con <b>los datos de los dos</b>: es una estimación, no una certeza.
              </>
            ) : (
              <>
                El rival aún está <b>por confirmar</b>.
              </>
            )}
          </p>
          <div>
            {canPredict ? (
              <Link className="btn btn--go" href={`/enfrentamiento?red=${fight.red.id}&blue=${fight.blue.id}`}>
                Predecir esta pelea
                <ArrowIcon />
              </Link>
            ) : null}
            <Link className="btn btn--line" href={`/fights/${fight.id}`}>
              Ver la previa
              <ArrowIcon />
            </Link>
            {fight.eventId != null ? (
              <Link className="btn btn--line" href={`/eventos/${fight.eventId}`}>
                Ver la velada
                <ArrowIcon />
              </Link>
            ) : null}
          </div>
        </>
      }
    />
  );
}

/**
 * /eventos/[id], an upcoming card: its main event as the face-off
 * (final/v2/evento-proximo.html §1). The page's header (back, rótulo, h1 and
 * the headline) goes in the head; the centre panel is «Próxima velada» with the
 * countdown (only with a real time) and «Favorito de las casas»; the poster and
 * the buttons (`after`) close the foot, under the tape. Same corners and tape
 * as the fighter page (ranks in the plates, the line in «Favorito de las
 * casas»: enmienda T4 · cara a cara).
 */
export function EventMainFaceOff({
  fight,
  head,
  after,
  ranks,
  dateLabel,
}: {
  fight: FightDetail;
  head: ReactNode;
  after?: ReactNode;
  ranks?: { red: string | null; blue: string | null };
  /** «Noche del sáb 16 al dom 17 ene» (veladaWhen): the hour is in the clock's line, right under it. */
  dateLabel: string;
}) {
  // [n-30] From the waist up, as in the mock-up, and both with the same kind of photo.
  const [red, blue] = halfBodyPair<FaceOffFighter>(
    { ...fightCompetitorToFaceOff(fight.red, fight.weightClass), rank: ranks?.red ?? null },
    { ...fightCompetitorToFaceOff(fight.blue, fight.weightClass), rank: ranks?.blue ?? null },
  );
  const times = {
    startTime: fight.startTime ?? null,
    prelimsTime: fight.prelimsTime ?? null,
    earlyPrelimsTime: fight.earlyPrelimsTime ?? null,
  };
  const hasTime = firstSegmentStart({ eventDate: null, ...times }) != null;
  const market = marketFavorite(fight.oddsRed, fight.oddsBlue);
  return (
    <FaceOff
      variant="evento"
      id="estelar"
      labelledBy="h1"
      // The first screen: the photos are the LCP, never lazy.
      loading="eager"
      red={red}
      blue={blue}
      head={head}
      panel={
        <>
          <Rotulo
            as="h2"
            major
            title="Próxima velada"
            meta={
              <>
                <b>{dateLabel}</b>
                {/* A night with its two days fills the line: «hora de España» goes
                    under it, with no «·» left hanging. */}
                {dateLabel.startsWith("Noche ") ? <br /> : " · "}
                hora de España
              </>
            }
          />
          {hasTime ? <EventCountdown look="clock" eventDate={null} {...times} /> : null}
          {market ? (
            <CasasBar fight={fight} />
          ) : (
            <div className="fin">
              <div className="fin__m">
                <span className="plate plate--dim">Estelar</span>
                {weightPlate(fight)}
              </div>
              <p className="fin__p">
                {fight.scheduledRounds ? (
                  <>
                    Combate a <b>{fight.scheduledRounds} asaltos</b>.{" "}
                  </>
                ) : null}
                Las casas aún no tienen cuota.
              </p>
            </div>
          )}
        </>
      }
      tape={buildTapeRows(fight.red, fight.blue, { lastFight: true })}
      after={after}
    />
  );
}
