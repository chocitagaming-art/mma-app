import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import type { CSSProperties } from "react";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { EventBoutRow } from "@/components/event-bout-row";
import { EventCardRow } from "@/components/evento/card-row";
import { EventCountdown } from "@/components/home/event-countdown";
import { PlateFace } from "@/components/plate-face";
import { cardHeadline, cardHeadlineNoOdds, mainBoutOf } from "@/lib/event-card";
import { EARLY_PRELIMS_LABEL, groupBoutsBySegment } from "@/lib/event-sections";
import { eventDisplayName } from "@/lib/eventos-lista";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatWeightClass } from "@/lib/format";
import { resolveLivePhase } from "@/lib/live-event";
import { getEventForm } from "@/lib/queries/event-form";
import { getEventDetail } from "@/lib/queries/events";
import { getLiveEventCandidate } from "@/lib/queries/live";
import {
  claveDiaLogico,
  formatMadridDateFromDate,
  formatMadridTime,
  resolveUfcToday,
} from "@/lib/ufc-today";
import { WATCH_OPTIONS_NOTE, buildWatchOptions } from "@/lib/watch-options";
import { sedeEs } from "@/lib/sede";
import type { EventBout } from "@/lib/types";
import { veladaWhen, veladaWhenSentence } from "@/lib/velada-when";

// The card reuses the event page's own row (EventCardRow) and its rules,
// which hang from .evd (wrapped around the card below).
import "../eventos/[id]/evento.css";
import "./ufc-hoy.css";

// FASE 7. La pregunta se repite cada semana en el buscador y hoy no la responde
// nadie en español con la hora peninsular delante.
//
// El título es FIJO a propósito, aunque el contenido cambie: el snippet de
// Google es el de su última pasada, así que un <title> dinámico enseñaría "No,
// hoy no hay UFC" seis días de cada siete — justo lo contrario de lo que
// buscamos que lea quien tiene dudas.
//
// s22, tanda 4 (29-nov-2026, final/v2/ufc-hoy.html, approved 28-nov): the
// answer on the cage seen from the front (the verdict word on a white plate:
// red would say «live» even on a NO), the evening in Spanish time in the side
// panel with the main event's two faces, «Dónde verlo en España» in its own
// band and the card with the event page's own row (the face of every fighter;
// no photo → silhouette). While the event is LIVE the card is the scoreboard's
// row, drawn exactly as before (plan «evento-en-directo-intacto»: tanda 6).
// 🪤 ufc-hoy.css hangs from .uh (a route's CSS stays loaded after a client
// navigation).
export const metadata: Metadata = {
  title: "¿Hay UFC hoy? Hora en España y dónde verlo",
  description:
    "Si hay UFC hoy, a qué hora empieza en España y dónde verlo. Cartelera completa, horarios peninsulares y cuenta atrás para la próxima velada.",
  alternates: { canonical: "/ufc-hoy" },
};

// La CONSULTA se cachea; el VEREDICTO no. Es la separación que importa: los
// datos de la velada cambian como mucho cada pocas horas, pero la respuesta
// depende del minuto exacto, así que se recalcula en cada render (la página ya
// es dinámica por el nonce de la CSP: no cuesta nada).
//
// La clave lleva el día lógico de Madrid dentro. Sin eso, la respuesta
// calculada a las 23:50 seguiría sirviéndose después del cambio de día y la
// página diría "hoy hay UFC" un día de más.
const cargarVelada = unstable_cache(
  async (claveDia: string) => {
    const candidato = await getLiveEventCandidate();
    if (!candidato) {
      return { claveDia, candidato: null, detalle: null };
    }
    return { claveDia, candidato, detalle: await getEventDetail(candidato.id) };
  },
  ["ufc-hoy-velada"],
  // Mismo tag que la home: cuando la ingesta revalida tras tocar eventos, esta
  // página se entera a la vez.
  { revalidate: 300, tags: ["home"] },
);

function DownIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  );
}

function OutIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}

/** One face of the main event, in the side panel, on its corner's plate. */
function MainFace({ bout, side }: { bout: EventBout; side: "r" | "b" }) {
  const f = side === "r" ? bout.red : bout.blue;
  return (
    <PlateFace
      name={f.name}
      headshotUrl={f.headshotUrl}
      division={bout.weightClass}
      corner={side === "r" ? "red" : "blue"}
      quality="hd"
      sizes="(max-width: 640px) 128px, 167px"
      priority
      className="vel__face"
    />
  );
}

// Nunca notFound(): en esta versión de Next devuelve HTTP 200, así que Google
// indexaría una página de error como si fuera contenido. "Hoy no hay UFC" es
// una respuesta legítima y se sirve como tal.
export default async function UfcHoyPage() {
  const ahora = new Date();
  const { candidato, detalle } = await cargarVelada(claveDiaLogico(ahora));
  const resultado = resolveUfcToday(candidato, ahora);

  const hayUfc = resultado.verdict !== "no";
  const enDirecto = resultado.verdict === "en-directo";
  const terminada = resultado.verdict === "hoy" && resultado.finished;
  const secciones = detalle ? groupBoutsBySegment(detalle.bouts) : [];
  // The card is the scoreboard's row while the event is live (as the event
  // page does: live phase and the main event not over yet).
  const liveCard = candidato != null && !candidato.mainEventFinished && resolveLivePhase(candidato, ahora) === "live";

  const horaPrimerTramo =
    formatMadridTime(candidato?.earlyPrelimsTime ?? null) ??
    formatMadridTime(candidato?.prelimsTime ?? null) ??
    formatMadridTime(candidato?.startTime ?? null);
  // [fecha-velada] The home's words, in the three places of this page that say
  // the day («domingo, 17 de enero» here and «Sábado 16 de enero» lower down).
  const fechaVelada = candidato ? (veladaWhen(candidato)?.day ?? null) : null;
  const hoyEs = formatMadridDateFromDate(ahora);

  const veredicto =
    resultado.verdict === "en-directo"
      ? "Hay UFC ahora mismo, en directo."
      : resultado.verdict === "hoy" && !resultado.finished
        ? "Hoy hay UFC."
        : terminada
          ? "Hoy ha habido UFC. La velada ya ha terminado."
          : resultado.verdict === "esta-madrugada"
            ? `Esta madrugada hay UFC${horaPrimerTramo ? `, a las ${horaPrimerTramo}` : ""}.`
            : "Hoy no hay UFC.";

  // Horas de cada tramo, ya en hora peninsular. Se formatean en el SERVIDOR:
  // la zona es fija, así que no hace falta el baile de hidratación de
  // EventStartTime y Google indexa la hora correcta.
  const tramos = candidato
    ? [
        { label: EARLY_PRELIMS_LABEL, hora: formatMadridTime(candidato.earlyPrelimsTime) },
        { label: "Preliminares", hora: formatMadridTime(candidato.prelimsTime) },
        { label: "Cartelera estelar", hora: formatMadridTime(candidato.startTime) },
      ].filter((t): t is { label: string; hora: string } => t.hora != null)
    : [];
  const sectionTimes: Record<string, string | null> = {
    main: candidato?.startTime ?? null,
    prelims: candidato?.prelimsTime ?? null,
    early_prelims: candidato?.earlyPrelimsTime ?? null,
    cartelera: candidato?.earlyPrelimsTime ?? candidato?.prelimsTime ?? candidato?.startTime ?? null,
  };

  const panelTitle = !hayUfc
    ? "Próxima velada"
    : enDirecto
      ? "En el aire"
      : terminada
        ? "Ya terminó"
        : resultado.verdict === "esta-madrugada"
          ? "Esta madrugada"
          : "Hoy";
  // «Lo destacado»: the main event, only when it is KNOWN and both are named.
  const main = detalle ? mainBoutOf(detalle.bouts) : null;
  const mainKnown = main && main.red.name && main.blue.name ? main : null;
  const hasTime = tramos.length > 0;

  const fighterIds = detalle
    ? [
        ...new Set(
          detalle.bouts.flatMap((b) => [b.red.id, b.blue.id]).filter((id): id is number => id != null),
        ),
      ]
    : [];
  const form = detalle && !liveCard ? await getEventForm(detalle.id, fighterIds) : null;
  const past = terminada;
  // [e-titular] Ronda 3: with no odds yet, the event page's headline without odds (the day and the bouts)
  const titularCartelera =
    detalle && !liveCard && !past
      ? (cardHeadline(detalle.bouts) ?? cardHeadlineNoOdds(detalle.bouts, detalle))
      : null;
  const combates = detalle?.bouts.length ?? 0;

  return (
    <div className="uh">
      <JaulaBand frente className="hoy" labelledBy="h1">
        <div className="hoy__g">
          <div className="dh">
            <h1 className="dh__h" id="h1">
              ¿Hay UFC hoy?
            </h1>
            <p className="dh__sub">
              Hoy es {hoyEs} · Horarios de España (península)
            </p>
            {/* El veredicto, que es a lo que se viene. */}
            <div className="ver">
              <p className="ver__w">{hayUfc ? "Sí" : "No"}</p>
              {enDirecto ? (
                <span className="plate plate--tally ver__live">
                  <span className="dot" aria-hidden="true" />
                  En directo
                </span>
              ) : null}
            </div>
            <h2 className="ver__t">{veredicto}</h2>
            {candidato ? (
              <p className="ver__s">
                {hayUfc ? (
                  <>
                    <b>{eventDisplayName(candidato.name)}</b>
                    {candidato.location ? ` · ${sedeEs(candidato.location)}` : null}
                  </>
                ) : (
                  <>
                    La próxima velada es <b>{eventDisplayName(candidato.name)}</b>
                    {fechaVelada ? `, ${veladaWhenSentence(candidato)}` : null}
                    {resultado.daysUntil != null && resultado.daysUntil > 0
                      ? ` — dentro de ${resultado.daysUntil} ${resultado.daysUntil === 1 ? "día" : "días"}`
                      : null}
                    .
                  </>
                )}
              </p>
            ) : (
              <p className="ver__s">Ahora mismo no hay ninguna velada anunciada en el calendario.</p>
            )}
            <div className="hoy__acts">
              {!candidato ? (
                <BroadcastLink href="/eventos" variant="line">
                  Ver el calendario
                </BroadcastLink>
              ) : (
                <>
                  {/* One red action per screen: follow it live, or open the card. */}
                  {enDirecto ? (
                    <BroadcastLink href="/en-vivo" variant="go">
                      Seguirlo en directo
                    </BroadcastLink>
                  ) : (
                    <BroadcastLink href={`/eventos/${candidato.id}`} variant="go">
                      Ver la velada
                    </BroadcastLink>
                  )}
                  <a className="btn btn--line" href="#ver">
                    Dónde verlo
                    <DownIcon />
                  </a>
                </>
              )}
            </div>
          </div>

          <aside className="panel vel" aria-labelledby="vel-t">
            {!candidato ? (
              <>
                <Rotulo title="Calendario" id="vel-t" />
                <p className="vel__now">
                  Cuando la UFC anuncie la próxima velada saldrá aquí, con la hora de España y la cuenta atrás.
                </p>
              </>
            ) : (
              <>
                <Rotulo title={panelTitle} id="vel-t" major={!hayUfc} />
                <p className="vel__n">{eventDisplayName(candidato.name)}</p>
                <p className="vel__m">
                  {fechaVelada ? <b>{fechaVelada}</b> : null}
                  {fechaVelada && candidato.location ? " · " : null}
                  {sedeEs(candidato.location)}
                </p>
                {tramos.length ? (
                  <dl className="horas" style={{ "--cols": tramos.length } as CSSProperties}>
                    {tramos.map((t) => (
                      <div key={t.label}>
                        <dt className="lbl">{t.label}</dt>
                        <dd className="num num-l">{t.hora}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {enDirecto ? (
                  <p className="vel__now">
                    <b>La velada está en el aire.</b> Los resultados caen en directo, combate a combate.
                  </p>
                ) : terminada ? (
                  <p className="vel__now">
                    <b>La velada ha terminado.</b> Los resultados, combate a combate, en la ficha del evento.
                  </p>
                ) : hasTime ? (
                  <EventCountdown
                    look="clock"
                    // [ev-13] the hours are right above, in Spain's time
                    seconds={false}
                    segments={false}
                    timeZone="Europe/Madrid"
                    eventDate={null}
                    startTime={candidato.startTime}
                    prelimsTime={candidato.prelimsTime}
                    earlyPrelimsTime={candidato.earlyPrelimsTime}
                  />
                ) : null}
                {mainKnown ? (
                  <div className="vel__x">
                    <MainFace bout={mainKnown} side="r" />
                    <p className="vel__xm">
                      <b>{displayLastName(mainKnown.red.name) || mainKnown.red.name}</b>
                      <span className="vs-t">vs.</span>
                      <b>{displayLastName(mainKnown.blue.name) || mainKnown.blue.name}</b>
                      <small>Combate estelar{"\u00a0"}· {formatWeightClass(mainKnown.weightClass)}</small>
                    </p>
                    <MainFace bout={mainKnown} side="b" />
                    <span className="sr">
                      {mainKnown.red.name} en la esquina roja, {mainKnown.blue.name} en la azul
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </aside>
        </div>
      </JaulaBand>

      {/* Dónde verlo en España. Config estática (S2-F): en España los derechos
          no cambian por evento, y la base no sabe qué canal emite cada velada
          (i9): cada opción dice lo que ha ofrecido, sin prometer esta. */}
      {candidato ? (
        <section className="band" id="ver" aria-labelledby="watch-t">
          <div className="wrap">
            <Rotulo title="Dónde verlo en España" meta="Gratis y de pago" id="watch-t" />
            <ul className="watch">
              {buildWatchOptions({ hasEarlyPrelims: Boolean(candidato.earlyPrelimsTime) }).map((o) => (
                <li key={o.label}>
                  <a href={o.url} target="_blank" rel="noopener noreferrer">
                    <span className={o.kind === "free" ? "plate" : "plate plate--line"}>
                      {o.kind === "free" ? "Gratis" : "De pago"}
                    </span>
                    <span>
                      <b>{o.label}</b>
                      <span className="d">{o.detail}</span>
                    </span>
                    <OutIcon />
                    <span className="sr"> (se abre en otra pestaña)</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="watch__note">{WATCH_OPTIONS_NOTE} MMA STATUS no cobra por ninguno.</p>
          </div>
        </section>
      ) : null}

      {secciones.length > 0 && candidato ? (
        <section className="band band--2" id="cartelera" aria-labelledby="card-t">
          <div className="wrap evd">
            <Rotulo
              title={hayUfc ? "La cartelera" : "Cartelera de la próxima velada"}
              id="card-t"
              meta={
                <>
                  <b>{combates === 1 ? "1 combate" : `${combates} combates`}</b>
                  {fechaVelada ? ` · ${fechaVelada}` : null}
                </>
              }
            />
            {titularCartelera ? (
              <div className="card-top">
                <Titular secondary lede={titularCartelera.lede || undefined}>
                  {titularCartelera.pre}
                  <b>{titularCartelera.figure}</b>
                  {titularCartelera.post}
                </Titular>
              </div>
            ) : null}
            {secciones.map((seccion) => (
              <section key={seccion.key} aria-label={seccion.label}>
                <div className="grp">
                  <h3>{seccion.label}</h3>
                  <p>
                    {formatMadridTime(sectionTimes[seccion.key] ?? null) ? (
                      <span className="grp__time">{formatMadridTime(sectionTimes[seccion.key] ?? null)}</span>
                    ) : null}
                    {formatMadridTime(sectionTimes[seccion.key] ?? null) ? " · " : null}
                    {seccion.bouts.length === 1 ? "1 combate" : `${seccion.bouts.length} combates`}
                  </p>
                </div>
                {liveCard ? (
                  // Live: the scoreboard's row (tanda 6).
                  <div className="board">
                    {seccion.bouts.map((bout) => (
                      <EventBoutRow
                        key={bout.fightId}
                        bout={bout}
                        showRanks
                        eventDate={detalle?.eventDate ?? null}
                        // Caras grandes, como en la ficha del evento (el dueño, 30-oct-2026).
                        headshotSize="large"
                      />
                    ))}
                  </div>
                ) : (
                  <ol className={past ? "board" : "board board--next"} aria-label={seccion.label}>
                    {seccion.bouts.map((bout) => (
                      <EventCardRow
                        key={bout.fightId}
                        bout={bout}
                        past={past}
                        showRanks={!past}
                        eventDate={detalle?.eventDate ?? null}
                        form={form}
                        formCutoff={past && detalle?.eventDate ? formatDate(detalle.eventDate) : null}
                        face="bust"
                      />
                    ))}
                  </ol>
                )}
              </section>
            ))}
            <div className="card__foot">
              <p>
                {liveCard
                  ? "Los resultados caen en directo, combate a combate."
                  : "«Favorito de las casas»: lo que las cuotas de apuestas dan a su favorito. Es el mercado, no el modelo. Abre cada combate con su flecha para ver cómo llega cada luchador."}
              </p>
              <BroadcastLink href={`/eventos/${candidato.id}`} variant="line">
                Ficha del evento
              </BroadcastLink>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
