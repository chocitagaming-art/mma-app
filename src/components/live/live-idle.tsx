import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { CalendarPlus, ExternalLink, Lock } from "lucide-react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { ComoCalculamos } from "@/components/como-calculamos";
import { Plate } from "@/components/broadcast/plate";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { raiseOrdinals } from "@/components/evento/event-figures";
import { EventWeighInsSection } from "@/components/event-weigh-ins";
import { FightFilm } from "@/components/fight/fight-film";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { PlateFace } from "@/components/plate-face";
import { EventCountdown } from "@/components/home/event-countdown";
import { FilmRounds } from "@/components/live/film-rounds";
import { LivePorra, LivePorraResult } from "@/components/live/live-porra";
import { ReviveAfterReveal, RevivePlayer, ReviveRoom, ReviveVeil } from "@/components/live/live-revive";
import { VideoBand } from "@/components/playback/broadcast-band";
import { ProOnly } from "@/components/pro-only";
import { mainBoutOf, mainResultHeadline, splitEventName } from "@/lib/event-card";
import { buildMainFigures, buildNightFigures, type NightBox } from "@/lib/event-figures";
import { splitFigureUnits } from "@/lib/figure-units";
import { groupBoutsBySegment } from "@/lib/event-sections";
import { icsHref } from "@/lib/event-ics";
import { parseEventTimestamp } from "@/lib/event-time";
import { fichaFilmRoundStrikes } from "@/lib/film-ficha";
import { displayLastName } from "@/lib/fight-headline";
import { buildFightTimeline } from "@/lib/fight-timeline";
import { TIER_ALTA_MIN, TIER_MEDIA_MIN, type ConfidenceTier } from "@/lib/forecasts";
import { formatRecord, formatWeightClass } from "@/lib/format";
import { firstSegmentStart } from "@/lib/live-event";
import { porraBouts, porraDeadline, porraResultBouts } from "@/lib/live-porra";
import {
  brierPhrase,
  frozenMeta,
  latestFrozenAt,
  modelScore,
  previaView,
  salaLights,
  salaPesaje,
  salaPhase,
  salaTitle,
  salaWeek,
  scheduleCards,
  type PreviaRow,
  type PreviaView,
} from "@/lib/live-sala";
import { reviveCard } from "@/lib/live-revive-card";
import { reviveCardKey, type ReviveFight } from "@/lib/live-revive";
import type { SalaExtras } from "@/lib/live-view-types";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import { salaReady, type SalaReadyItem } from "@/lib/sala-listo";
import { ciudadDeLaSede, sedeEs } from "@/lib/sede";
import { veladaWhenText } from "@/lib/velada-when";
import { WATCH_OPTIONS_NOTE, buildWatchOptions } from "@/lib/watch-options";
import type { EventBout, EventBoutFighter, EventDetail, LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// [d-20] «LA SALA»: /en-vivo with no event (phase 1 of the mock-up approved by
// the owner on 8-dic-2026, maqueta-envivo). It stops looking like the home: no
// giant face-off, but a short head (what the room is today, when it lights up
// by itself in Spain's time, the countdown, the next main event's small faces
// and its card) and, under it, what today is for (lib/live-sala.ts):
//   · «revive» (Sunday to Wednesday for a Saturday night): «Así acabó la
//     última», told as the live page tells it: the night's figures, the main
//     event's film and the model's hits against the bookmakers. The home's
//     results table is NOT repeated here.
//   · «semana» (Thursday, Friday): the week of the night (press conference,
//     face-off, weigh-in, each only if it exists), the schedule in Spain's
//     time, where to watch it and the model's preview of each fight (frozen >
//     this morning's), with the Pro trim. On the day before the night and on
//     its own day («Pesaje y pronóstico») that preview is drawn as the
//     mock-up's Friday cards (PreviaCard); on Thursday it stays as rows. Then
//     the porra «¿Quién gana? Tú contra el modelo» (the picks live in the
//     browser only: live-porra.tsx), whose result, «Tu porra», follows «Así
//     acabó la última» on Sunday.
// Phase 2 (two small pieces): «semana» adds «Listo para el sábado» to the head
// (only the items lib/sala-listo.ts proves) and «Añadir al calendario» under
// the schedule (lib/event-ics.ts, served by app/eventos/[id]/calendario.ics).
// What a day lacks is not drawn (no gaps, no «aún no publicado»). Same order
// on a desktop and a phone. Styles: app/en-vivo/directo-sin.css, under .dir.
// No live region: the page's p.sr is the one (amendment 10); the only other is
// the porra's hidden line, filled only from the visitor's own click (the
// visible score is not a live region: live-porra.tsx). The porra closes when
// the room gives way to the preview, 24 h before the night (porraDeadline).
// Server component:
// nothing here reads the database (loadLiveExtras does).

const MADRID = "Europe/Madrid";
const TODAY = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, weekday: "long", day: "numeric", month: "short" });
const HOUR = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const surname = (f: { name: string }) => displayLastName(f.name) || f.name;
const known = (f: { id: number | null }) => f.id != null;

// ── The head ─────────────────────────────────────────────────────────────────

function Face({ fighter, division, corner }: { fighter: NextEventHeroFighter | EventBoutFighter; division: string | null; corner: "r" | "b" }) {
  return (
    <PlateFace
      name={fighter.name}
      headshotUrl={fighter.headshotUrl}
      division={division}
      corner={corner === "r" ? "red" : "blue"}
      className="sala__face"
    />
  );
}

/**
 * [d-20] «Listo para el sábado» (maqueta-envivo .listo): only the items the
 * data proves (lib/sala-listo.ts says what each one means); none, nothing.
 */
function Ready({ items, day }: { items: SalaReadyItem[]; day: string | null }) {
  if (items.length === 0) return null;
  return (
    <p className="sala__listo">
      <b>{day ? `Listo para el ${day}` : "Listo para la velada"}</b>
      <span className="sr">: </span>
      {items.map((item, i) => (
        <span key={item} className="sala__listoi">
          {item}
          {i < items.length - 1 ? <span className="sr">, </span> : null}
        </span>
      ))}
    </p>
  );
}

function Lights({ hero, now, ready }: { hero: NextEventHero; now: Date; ready: SalaReadyItem[] }) {
  const lights = salaLights(hero, now);
  const main = hero.mainEvent;
  const both = main != null && known(main.red) && known(main.blue);
  // [fecha-velada] The main card's own hour, with the two days of its night.
  const mainAt = hero.startTime ? veladaWhenText({ eventDate: null, startTime: hero.startTime }) : null;
  return (
    <div className="sala__on">
      <div className="sala__ontop">
        <p className="sala__ont">
          Se enciende sola {lights ? <b>{lights.text}</b> : "el día de la velada"}
        </p>
        <span className="lbl">Hora de España</span>
      </div>
      {lights ? (
        <EventCountdown
          look="clock"
          // «Hora de España» above it: Madrid's hours from the first render (finding 6).
          timeZone="Europe/Madrid"
          // [d-20] never «00 días» in the room (the home keeps its four boxes).
          hideZeroDays
          eventDate={null}
          startTime={hero.startTime}
          prelimsTime={hero.prelimsTime}
          earlyPrelimsTime={hero.earlyPrelimsTime}
        />
      ) : (
        <p className="sala__notime">Horario por confirmar</p>
      )}
      <div className="sala__duo">
        {both ? (
          <>
            <Face fighter={main.red} division={main.weightClass} corner="r" />
            <span className="sala__vs" aria-hidden="true">
              vs
            </span>
            <Face fighter={main.blue} division={main.weightClass} corner="b" />
          </>
        ) : null}
        <span className="sala__duon">
          {/* [d-20] The second way out of the old page, «Cara a cara del
              estelar»: the names lead to the main event's fight page. */}
          {both ? (
            <Link
              className="sala__duol"
              href={`/fights/${main.fightId}`}
              aria-label={`Cara a cara del estelar: ${main.red.name} contra ${main.blue.name}`}
            >
              {`${surname(main.red)} vs ${surname(main.blue)}`}
            </Link>
          ) : (
            hero.name
          )}
          <small>
            {/* [d-20] Where, too (the old lead said «… en Las Vegas»). */}
            {both
              ? `Estelar${ciudadDeLaSede(hero.location) ? ` · ${ciudadDeLaSede(hero.location)}` : ""}`
              : (ciudadDeLaSede(hero.location) ?? "Próxima velada")}
            {mainAt ? ` · ${mainAt}` : null}
          </small>
        </span>
        <Link className="sala__card" href={`/eventos/${hero.id}`}>
          Cartelera
          <ArrowIcon />
        </Link>
      </div>
      <Ready items={ready} day={lights?.day ?? null} />
    </div>
  );
}

function intro(
  hero: NextEventHero | null,
  last: LastEventResults | null,
  now: Date,
  porra: boolean,
  replay: boolean,
): ReactNode {
  if (!hero) {
    return (
      <>
        Cuando la UFC anuncie la próxima velada, esta página la seguirá <b>en directo</b>: el combate que está en la
        jaula y cada resultado según cae.
      </>
    );
  }
  if (salaPhase(hero, now) === "revive") {
    return (
      <>
        Entre semana, esta página no se queda vacía: cada día enseña lo que toca.
        {last && replay ? (
          // [d-20] With «Revive la última» on the page (the mock-up's Sunday-Wednesday words). «La
          // última», not the mock-up's «la del sábado pasado»: after a week with no card it is older.
          <>
            {" "}
            Hoy, la última velada, <b>{last.name}</b>, combate a combate, como si fuera en directo.
          </>
        ) : last ? (
          <>
            {" "}
            Hoy, cómo acabó la última velada, <b>{last.name}</b>.
          </>
        ) : null}
      </>
    );
  }
  // [d-20] The porra is announced here, as in the mock-up's Friday pane, when it is drawn.
  return salaPesaje(hero, now) ? (
    porra ? (
      <>
        El pesaje, el <b>horario en hora de España</b>, dónde verlo, el pronóstico del modelo de cada combate y tu
        porra contra el modelo.
      </>
    ) : (
      <>
        El pesaje, el <b>horario en hora de España</b>, dónde verlo y el pronóstico del modelo de cada combate.
      </>
    )
  ) : porra ? (
    <>
      Rueda de prensa, careo, <b>horario en hora de España</b>, dónde verlo, qué dice el modelo de cada combate y tu
      porra contra el modelo.
    </>
  ) : (
    <>
      Rueda de prensa, careo, <b>horario en hora de España</b>, dónde verlo y qué dice el modelo de cada combate.
    </>
  );
}

function Head({
  hero,
  last,
  now,
  ready = [],
  porra = false,
  replay = false,
}: {
  hero: NextEventHero | null;
  last: LastEventResults | null;
  now: Date;
  /** [d-20] «Listo para el sábado»: only in «semana», from the next card's reads. */
  ready?: SalaReadyItem[];
  /** The porra is drawn below: the Thursday/Friday intro announces it. */
  porra?: boolean;
  /** «Revive la última» is on the page: the intro announces the replay, not the recap (covered below it). */
  replay?: boolean;
}) {
  // [d-20] «Revive la última» in the h1 and the strip when the replay is on the page.
  const week = salaWeek(hero, now, { replay });
  return (
    <section className="sala air" aria-labelledby="idle-h">
      <div className="wrap">
        <div className={hero ? "sala__grid" : "sala__grid sala__grid--solo"}>
          <div>
            <div className="sala__k">
              <span className="sala__air">
                <i aria-hidden="true"></i>Sala de la velada · sin directo
              </span>
              <span className="plate plate--dim">{cap(TODAY.format(now).replace(/\./g, "").replace(",", ""))}</span>
            </div>
            <h1 className="sala__h" id="idle-h">
              La sala <span>{salaTitle(hero, now, { replay })}</span>
            </h1>
            <p className="sala__p">{intro(hero, last, now, porra, replay)}</p>
            {hero ? null : (
              <div className="sala__act">
                <Link className="btn btn--go" href="/eventos?view=proximos">
                  Ver próximos eventos
                  <ArrowIcon />
                </Link>
              </div>
            )}
          </div>
          {hero ? <Lights hero={hero} now={now} ready={ready} /> : null}
        </div>
        {week.length > 0 ? (
          <ol className="sala__week" aria-label="Qué enseña la sala cada día">
            {week.map((d) => (
              <li key={d.key} className={d.today ? "is-today" : undefined} aria-current={d.today ? "date" : undefined}>
                <b>
                  {d.day}
                  {d.today ? <span className="sala__hoy">Hoy</span> : null}
                </b>
                <span>{d.what}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  );
}

// ── «Así acabó la última» ────────────────────────────────────────────────────

const NIGHT_BOX: Record<NightBox["key"], { title: string; tone: string | null }> = {
  methods: { title: "Cómo acabaron", tone: null },
  fastest: { title: "La más rápida", tone: "b" },
  upset: { title: "La mayor sorpresa", tone: "r" },
  time: { title: "En la jaula", tone: null },
};

function Figures({ boxes }: { boxes: NightBox[] }) {
  return (
    <ul className="sala__cifras" aria-label="La noche, en cifras">
      {boxes.map((box) => {
        const k = NIGHT_BOX[box.key];
        return (
          <li key={box.key} className={k.tone ? `sala__cifra sala__cifra--${k.tone}` : "sala__cifra"} data-cifra={box.key}>
            <span className="sala__cifrap">
              {/* maqueta-envivo: the units small, the separators tight («27%», «3h 10min», «4·1·9»). */}
              <span className="num">
                {splitFigureUnits(box.figure).map((p, i) =>
                  p.unit ? <small key={i}>{p.text}</small> : <Fragment key={i}>{p.text}</Fragment>,
                )}
              </span>
            </span>
            <b>{k.title}</b>
            <p>{raiseOrdinals(cap(box.text))}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** The main event's film, or null (called as a function: the box is drawn only with something in it). */
function mainFilm(bout: EventBout, sala: NonNullable<SalaExtras["last"]>): ReactNode {
  if (buildFightTimeline(sala.samples, bout.red.id, bout.blue.id)) {
    return (
      <FightFilm
        samples={sala.samples}
        red={{ ...bout.red, ...sala.bodies?.red }}
        blue={{ ...bout.blue, ...sala.bodies?.blue }}
        scheduledRounds={bout.scheduledRounds}
        weightClass={bout.weightClass}
        endRound={bout.endRound}
        endTime={bout.endTime}
        method={bout.method}
        winnerId={bout.winnerId}
        acta={sala.acta}
      />
    );
  }
  // No live samples: the bars per round from the official record, when it is whole.
  const { rounds, source } = fichaFilmRoundStrikes([], sala.acta, bout.red.id, bout.blue.id, bout.endRound);
  if (rounds.length === 0) return null;
  return (
    <div className="pfilm">
      <FilmRounds rounds={rounds} names={{ red: surname(bout.red), blue: surname(bout.blue) }} prefix="pfilm" source={source} />
    </div>
  );
}

function Recap({
  event,
  sala,
  now,
  pro,
  veiled = false,
}: {
  event: LastEventResults;
  sala: SalaExtras["last"];
  now: Date;
  pro: boolean;
  /** [d-20] Under «Revive la última»: covered on the client until the replay ends (live-revive.tsx). */
  veiled?: boolean;
}) {
  const sections = event.sections.length > 0 ? event.sections : groupBoutsBySegment(event.bouts);
  const all = sections.flatMap((s) => s.bouts);
  const main = mainBoutOf(all);
  const headline = main ? mainResultHeadline(main) : null;
  const figures = main && sala?.mainRaw ? buildMainFigures({ bout: main, raw: sala.mainRaw, eventDate: event.eventDate, now }) : null;
  const night = buildNightFigures(all);
  const score = sala?.forecasts ? modelScore(sections, sala.forecasts) : null;
  const brier = score ? brierPhrase(score) : null;
  const film = main && sala ? mainFilm(main, sala) : null;
  const lede = figures ? (
    <>
      {figures.headline.pre}
      {figures.headline.figure ? <b>{figures.headline.figure}</b> : null}
      {figures.headline.post}
      {figures.lede ? <>: {raiseOrdinals(figures.lede)}</> : "."}
    </>
  ) : (
    headline?.lede || undefined
  );
  const where = [ciudadDeLaSede(event.location)].filter(Boolean);
  // [d-20] The spoiler cover goes on in the client only: the server's markup is the recap as always.
  const Cover = veiled ? ReviveVeil : Fragment;
  return (
    <section className="band band--2 sala-acabo" aria-labelledby="recap-t">
      <div className="wrap">
        <Rotulo
          id="recap-t"
          title="Así acabó la última"
          meta={
            <>
              <b>{event.name}</b>
              {where.length ? ` · ${where.join(" · ")}` : null} · el resumen de la noche
            </>
          }
        />
        <Cover>
        {headline ? (
          <Titular lede={lede} className="sala-acabo__t">
            {headline.pre}
            {headline.figure ? <b>{headline.figure}</b> : null}
            {headline.post}
          </Titular>
        ) : null}
        {night ? <Figures boxes={night.boxes} /> : null}
        <div className={film && score ? "sala-acabo__g" : "sala-acabo__g sala-acabo__g--uno"}>
          {film ? (
            <div className="sala__box sala__box--film">
              <h3>La película del estelar</h3>
              {film}
            </div>
          ) : null}
          <div className="sala__box">
            {score ? (
              <>
                <span className="lbl">Pronósticos de la velada</span>
                <p className="sala__mark">
                  El modelo acertó{" "}
                  <b>
                    {score.model.ok} de {score.model.n}
                  </b>
                </p>
                <ol className="sala__pips" aria-label="Combate a combate: acierto o fallo del modelo">
                  {score.pips.map((p, i) => (
                    <li key={i} className={`is-${p}`}>
                      <span className="sr">{p === "hit" ? "Acierto" : p === "miss" ? "Fallo" : "A la par"}</span>
                    </li>
                  ))}
                </ol>
                <ProOnly enabled={pro}>
                  <div className="sala__vs2">
                    <span>El modelo</span>
                    <span className="sala__bar">
                      <i style={{ width: `${Math.round((1000 * score.model.ok) / score.model.n) / 10}%` }} />
                    </span>
                    <b>
                      {score.model.ok}/{score.model.n}
                    </b>
                    {score.casas.n > 0 ? (
                      <>
                        <span>Las casas</span>
                        <span className="sala__bar sala__bar--casas">
                          <i style={{ width: `${Math.round((1000 * score.casas.ok) / score.casas.n) / 10}%` }} />
                        </span>
                        <b>
                          {score.casas.ok}/{score.casas.n}
                        </b>
                      </>
                    ) : null}
                  </div>
                  {/* [d-20] The model against the bookmakers in hits and in Brier: behind Pro with the bars. */}
                  {brier ? <p className="sala__brier">{brier}</p> : null}
                </ProOnly>
                <p className="sala__nota">
                  El % del modelo y el de las casas se guardaron antes de la velada. Un «a la par» nunca cuenta como
                  acierto; un empate o un sin resultado no entra en la cuenta.
                </p>
              </>
            ) : sala ? (
              <p className="sala__nota">El modelo no guardó pronóstico para esta velada.</p>
            ) : null}
            {/* [d-20] The last main event's own page (the old results table
                linked every fight; «La sala» keeps the one that matters). */}
            {main ? (
              <Link className="sala__fight" href={`/fights/${main.fightId}`}>
                Ver el combate estelar
              </Link>
            ) : null}
            <Link className="btn btn--line sala__more" href={`/eventos/${event.id}`}>
              Ver el evento completo
              <ArrowIcon />
            </Link>
          </div>
        </div>
        </Cover>
      </div>
    </section>
  );
}

// ── «Revive la última» ───────────────────────────────────────────────────────

const NIGHT_DAY = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** [d-20] The last night replayed fight by fight (phase 2 of the mock-up): the client player of live-revive.tsx. */
function Revive({ event, fights }: { event: LastEventResults; fights: ReviveFight[] }) {
  const day = event.eventDate ? NIGHT_DAY.format(new Date(`${event.eventDate.slice(0, 10)}T12:00:00Z`)).replace(/\./g, "").replace(",", "") : null;
  const n = fights.length;
  return (
    <section className="band sala-revive" aria-labelledby="revive-t">
      <div className="wrap">
        <Rotulo
          id="revive-t"
          major
          title="Revive la última"
          meta={
            <>
              <b>{event.name}</b>
              {day ? ` · ${day}` : null} · {n === 1 ? "1 combate" : `${n} combates`}, en el orden en que se pelearon
            </>
          }
        />
        {/* Keyed by the card: a refresh that brings another card (shorter, reordered) starts the replay over. */}
        <RevivePlayer key={reviveCardKey(fights)} fights={fights} />
        <p className="sala__nota">
          Todo real: golpes y derribos por asalto (acta oficial), ganador y método, y el pronóstico del modelo guardado
          antes de la velada. La película se dibuja por asalto: el acta no dice en qué segundo entró cada golpe, así que
          la barra del asalto en curso crece a ritmo constante hasta su total.
        </p>
        {fights.some((f) => f.model) ? <ComoCalculamos /> : null}
      </div>
    </section>
  );
}

// ── «Semana de la velada» ────────────────────────────────────────────────────

function Video({ id, title, label, fallback }: { id: string; title: string | null; label: string; fallback: string }) {
  return (
    <div className="sala__vid">
      <div className="sala__vidk">
        <Plate variant={label === "Rueda de prensa" ? "tally" : "dim"}>{label}</Plate>
      </div>
      <VideoBand brand={label} title={title}>
        <FightVideoPlayer videoId={id} title={title ?? fallback} label={label} />
      </VideoBand>
    </div>
  );
}

function Week({
  event,
  weighIns,
  pesajeDay,
}: {
  event: EventDetail;
  weighIns: NonNullable<SalaExtras["next"]>["weighIns"];
  /** [d-20] The day before the night and its day (salaPesaje, the h1's threshold): the weigh-in leads, and names the block, once there is one. */
  pesajeDay: boolean;
}) {
  const press = event.pressVideoId && event.pressVideoId !== event.faceoffVideoId && event.pressVideoId !== event.weighinVideoId ? event.pressVideoId : null;
  const careo = event.faceoffVideoId && event.faceoffVideoId !== event.weighinVideoId ? event.faceoffVideoId : null;
  const pesaje = weighIns.length > 0 || Boolean(event.weighinVideoId);
  if (!press && !careo && !pesaje) return null;
  const { series, title } = splitEventName(event.name);
  const weigh = pesaje ? (
    <div className="sala__pesaje">
      <EventWeighInsSection
        weighIns={weighIns}
        bouts={event.bouts}
        videoId={event.weighinVideoId}
        videoTitle={event.weighinVideoTitle}
        eventName={event.name}
      />
    </div>
  ) : null;
  // From the Friday the weigh-in is the news: it goes first, and names the block — only once there is one
  // (Friday morning, before the official weigh-in, the block is still the press conference and the face-off).
  const weighFirst = pesajeDay && pesaje;
  return (
    <section className="band sala-semana" aria-labelledby="semana-t">
      <div className="wrap">
        <Rotulo
          id="semana-t"
          major
          title={weighFirst ? "Pesaje y pronóstico" : "Semana de la velada"}
          meta={
            <>
              {series ? <b>{series}</b> : null}
              {series ? " · " : null}
              {title}
              {event.location ? ` · ${sedeEs(event.location)}` : null}
            </>
          }
        />
        {weighFirst ? weigh : null}
        {press || careo ? (
          <div className={press && careo ? "sala__vids" : "sala__vids sala__vids--uno"}>
            {press ? <Video id={press} title={event.pressVideoTitle} label="Rueda de prensa" fallback={`Rueda de prensa · ${event.name}`} /> : null}
            {careo ? <Video id={careo} title={event.faceoffVideoTitle} label="Careo oficial" fallback={`Careo · ${event.name}`} /> : null}
          </div>
        ) : null}
        {weighFirst ? null : weigh}
      </div>
    </section>
  );
}

function Schedule({ event }: { event: EventDetail }) {
  const cards = scheduleCards(groupBoutsBySegment(event.bouts), event);
  if (cards.length === 0) return null;
  const n = event.bouts.length;
  return (
    <section className="band band--2 sala-horario" aria-labelledby="horario-t">
      <div className="wrap">
        <Rotulo id="horario-t" title="Horario" meta={`Hora peninsular · ${n === 1 ? "1 combate" : `${n} combates`}`} />
        <div className="sala__horario">
          {cards.map((card) => (
            <div key={card.key} className={card.main ? "sala__seg sala__seg--main" : "sala__seg"}>
              <span className="lbl">{card.label}</span>
              <div className="sala__segh">
                {card.hour ? <span className="num">{card.hour}</span> : <span className="sala__segtbd">Hora por confirmar</span>}
                {card.day ? <span className="sala__segd">{card.day}</span> : null}
              </div>
              <ul>
                {card.bouts.map((b) => (
                  <li key={b.fightId}>
                    {b.main ? (
                      <>
                        <b>
                          {b.red} vs {b.blue}
                        </b>
                        {b.rounds ? ` · ${b.rounds} asaltos` : null}
                      </>
                    ) : (
                      <>
                        <b>{b.red}</b> vs {b.blue}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {/* [d-20] «Añadir al calendario» (maqueta-envivo .cal): only with at
            least one real time; the file has a VEVENT per timed segment
            (lib/event-ics.ts). A plain <a> with NO `download` attribute: the
            route names the file (Content-Disposition), iOS Safari hands a
            text/calendar navigation to the Calendar instead of saving it in
            Files, and a 404 is never saved as a broken .ics. */}
        {cards.some((c) => c.hour != null) ? (
          <div className="sala__cal">
            <a className="btn btn--line" href={icsHref(event.id)}>
              <CalendarPlus className="ico" aria-hidden />
              Añadir al calendario
            </a>
            <p>Un archivo .ics con los tramos, para el móvil.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Watch({ event }: { event: Pick<EventDetail, "earlyPrelimsTime"> }) {
  return (
    <section className="band sala-ver" aria-labelledby="ver-t">
      <div className="wrap">
        <Rotulo id="ver-t" title="Dónde verlo en España" meta="Gratis y de pago" />
        <ul className="sala__watch">
          {buildWatchOptions({ hasEarlyPrelims: Boolean(event.earlyPrelimsTime) }).map((o) => (
            <li key={o.label}>
              <a href={o.url} target="_blank" rel="noopener noreferrer">
                <span className={o.kind === "free" ? "plate" : "plate plate--line"}>{o.kind === "free" ? "Gratis" : "De pago"}</span>
                <b>
                  {o.label}
                  <ExternalLink className="ico" aria-hidden />
                </b>
                <span className="sala__watchd">{o.detail}</span>
                <span className="sr"> (se abre en otra pestaña)</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="sala__nota">{WATCH_OPTIONS_NOTE} MMA STATUS no cobra por ninguno.</p>
      </div>
    </section>
  );
}

const TIER: Record<ConfidenceTier, { label: string; bars: number }> = {
  alta: { label: "Alta", bars: 3 },
  media: { label: "Media", bars: 2 },
  pareja: { label: "Pareja", bars: 1 },
};

/** The tier chip; `long` names it as the Friday's cards do («Confianza alta»). */
function Conf({ tier, long = false }: { tier: ConfidenceTier; long?: boolean }) {
  const t = TIER[tier];
  return (
    <span className={`sala__conf sala__conf--${tier}`}>
      <i aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={n <= t.bars ? "on" : undefined} />
        ))}
      </i>
      {long ? `Confianza ${t.label.toLowerCase()}` : t.label}
      {long ? null : <span className="sr"> confianza</span>}
    </span>
  );
}

/** The model's red/blue split; an empty bar behind the Pro switch (no figure leaves the server). */
function Meter({ redPct }: { redPct: number | null }) {
  if (redPct == null) return <span className="sala__meter sala__meter--off" aria-hidden="true" />;
  return (
    <span className="sala__meter" aria-hidden="true">
      <i className="r" style={{ width: `${redPct}%` }} />
      <i className="b" style={{ width: `${100 - redPct}%` }} />
      <span className="pl">{redPct} %</span>
      <span className="pr">{100 - redPct} %</span>
    </span>
  );
}

function PreviaLine({ row, main, pro }: { row: PreviaRow; main: boolean; pro: boolean }) {
  const { bout } = row;
  const backed = (corner: "red" | "blue" | null) => (corner === "red" ? surname(bout.red) : corner === "blue" ? surname(bout.blue) : "A la par");
  const side = (f: EventBoutFighter, corner: "red" | "blue") => (
    <span className={`sala__pvf sala__pvf--${corner === "red" ? "r" : "b"}${row.corner === corner ? " is-fav" : ""}`}>
      {surname(f)}
      <small>{formatRecord(f.wins, f.losses, f.draws)}</small>
    </span>
  );
  return (
    <li className={main ? "sala__pv sala__pv--main" : "sala__pv"} data-fight={bout.fightId} data-src={row.source}>
      {side(bout.red, "red")}
      <Meter redPct={row.redPct} />
      {side(bout.blue, "blue")}
      <span className="sala__pvm">
        <Conf tier={row.tier} />
        <span>
          {row.source === "congelado" ? "Congelado" : "Previa"}: <b>{backed(row.corner)}</b>
          {row.pct != null && row.corner ? ` ${row.pct} %` : null}
          {row.lowConfidence ? " · pocos datos" : null}
        </span>
        <ProOnly enabled={pro}>
          <span>
            Casas: {row.casas ? <b>{row.casas.corner ? `${backed(row.casas.corner)} ${row.casas.pct} %` : "A la par"}</b> : "sin cuota"}
            {row.differs ? <span className="sala__dif"> · ≠ otro favorito</span> : null}
          </span>
        </ProOnly>
      </span>
    </li>
  );
}

/**
 * [d-20] The day before the night and the night's own day (salaTitle: «Pesaje
 * y pronóstico»): the mock-up's «El pronóstico, congelado» as cards. The main
 * event spans two columns with the model's split and the bookmakers' line;
 * every other fight: its weight class, the favourite and its %, «R vs B ·
 * casas: X N %» and the tier. The lock says «Congelado» only for a frozen row
 * (fight_forecasts); this morning's preview says «Previa», never a frozen
 * claim. Behind the Pro switch previaView sends no % and no bookmakers: the
 * favourite and the tier, as the rows.
 */
function PreviaCard({ row, main, pro }: { row: PreviaRow; main: boolean; pro: boolean }) {
  const { bout } = row;
  const who = (corner: "red" | "blue" | null) => (corner === "red" ? surname(bout.red) : corner === "blue" ? surname(bout.blue) : null);
  const fav = who(row.corner);
  const casasFav = row.casas ? who(row.casas.corner) : null;
  const frozen = row.source === "congelado";
  const vs = `${surname(bout.red)} vs ${surname(bout.blue)}`;
  const top = [bout.weightClass ? formatWeightClass(bout.weightClass) : null, bout.scheduledRounds === 5 ? "5 asaltos" : null]
    .filter(Boolean)
    .join(" · ");
  const casas = row.casas ? (casasFav ? `${casasFav} ${row.casas.pct} %` : "a la par") : null;
  return (
    <li className={main ? "sala__pc sala__pc--main" : "sala__pc"} data-fight={bout.fightId} data-src={row.source}>
      <div className="sala__pctop">
        {top ? <span className="lbl">{top}</span> : <span />}
        <span className={frozen ? "sala__lock is-frozen" : "sala__lock"}>
          {frozen ? <Lock className="ico" aria-hidden /> : null}
          {frozen ? "Congelado" : "Previa"}
        </span>
      </div>
      <p className={`sala__pcw${row.corner === "red" ? " r" : row.corner === "blue" ? " b" : ""}`}>
        {fav ?? "A la par"}
        {fav && row.pct != null ? <span className="num">{row.pct} %</span> : null}
      </p>
      {main ? (
        <>
          <p className="sala__pcvs">{vs}</p>
          <Meter redPct={row.redPct} />
          <ProOnly enabled={pro}>
            <p className="sala__pccasas">
              {casas ? (
                <>
                  {casasFav ? "Las casas van con " : "Las casas lo ven "}
                  <b>{casas}</b>
                </>
              ) : (
                "Las casas: sin cuota"
              )}
              {row.differs ? (
                <>
                  : <span className="sala__dif">no coinciden con el modelo</span>
                </>
              ) : null}
            </p>
          </ProOnly>
        </>
      ) : (
        <p className="sala__pcvs">
          {/* the « · » sits outside the gate: with Pro on, the notice must not run into the names */}
          {`${vs} · `}
          <ProOnly enabled={pro}>
            {"casas: "}
            {casas ? <b>{casas}</b> : "sin cuota"}
          </ProOnly>
        </p>
      )}
      <div className="sala__pctop">
        <Conf tier={row.tier} long />
        {row.lowConfidence ? <span className="sala__pclow">Pocos datos</span> : null}
      </div>
    </li>
  );
}

function headlineOf(view: PreviaView): { pre: string; fig: string; post: string; lede: string } | null {
  const h = view.headline;
  if (!h) return null;
  const tier =
    h.tier === "pareja" ? "Para el modelo es casi a cara o cruz." : h.tier === "media" ? "Para el modelo, confianza media." : "Para el modelo, un combate claro.";
  if (!h.model) return { pre: "Para el modelo, el estelar está ", fig: "a la par", post: "", lede: tier };
  if (h.casas && h.differs)
    return { pre: "El modelo va con ", fig: h.model, post: `; las casas, con ${h.casas}`, lede: `En el estelar no coinciden. ${tier}` };
  if (h.casas) return { pre: "El modelo y las casas van con ", fig: h.model, post: "", lede: `En el estelar coinciden. ${tier}` };
  return { pre: "El modelo va con ", fig: h.model, post: "", lede: tier };
}

function Previa({
  event,
  sala,
  pro,
  cards = false,
}: {
  event: EventDetail;
  sala: NonNullable<SalaExtras["next"]>;
  pro: boolean;
  /** [d-20] The day before the night and the night's day («Pesaje y pronóstico»): cards, not rows. */
  cards?: boolean;
}) {
  const view = previaView(groupBoutsBySegment(event.bouts), sala.forecasts, sala.previews, pro);
  if (!view) return null;
  // The cards draw no headline (the mock-up's Friday: the main card carries the
  // bookmakers' line). Their main event is found on the whole card, as
  // previaView's headline does: never «the first row with a figure».
  const h = cards ? null : headlineOf(view);
  const mainFightId = (mainBoutOf(event.bouts) ?? event.bouts[0] ?? null)?.fightId ?? null;
  const times: Record<string, string | null> = {
    main: event.startTime,
    prelims: event.prelimsTime,
    early_prelims: event.earlyPrelimsTime,
    cartelera: firstSegmentStart(event)?.toISOString() ?? null,
  };
  return (
    <section className="band band--2 sala-previa" aria-labelledby="previa-t">
      <div className="wrap">
        <Rotulo
          id="previa-t"
          title={view.frozen ? "El pronóstico, congelado" : view.mixed ? "El pronóstico del modelo" : "La previa del modelo"}
          meta={
            view.frozen
              ? // [d-20] When it was frozen, in Spain's time (the latest mark); none → the words of before.
                frozenMeta(latestFrozenAt(sala.forecasts))
              : view.mixed
                ? "Congelado o previa de la mañana, según el combate"
                : "Se recalcula cada mañana · se congela el viernes"
          }
        />
        {h ? (
          <Titular lede={h.lede} className="sala-previa__t">
            {h.pre}
            <b>{h.fig}</b>
            {h.post}
          </Titular>
        ) : null}
        {view.sections.map((s, si) => {
          const at = parseEventTimestamp(times[s.key] ?? null);
          return (
            <div key={s.key} className="sala__pvg" role="group" aria-label={s.label}>
              <p className="sala__pvgh">
                {s.label}
                {at ? ` · ${HOUR.format(at)}` : null}
              </p>
              {cards ? (
                <ol className="sala__prono">
                  {s.rows.map((row) => (
                    <PreviaCard key={row.bout.fightId} row={row} main={row.bout.fightId === mainFightId} pro={pro} />
                  ))}
                </ol>
              ) : (
                <ol className="sala__pvl">
                  {s.rows.map((row, ri) => (
                    <PreviaLine key={row.bout.fightId} row={row} main={si === 0 && ri === 0} pro={pro} />
                  ))}
                </ol>
              )}
            </div>
          );
        })}
        <p className="sala__nota">
          Confianza <b>Alta</b>: {TIER_ALTA_MIN} % o más · <b>Media</b>: del {TIER_MEDIA_MIN} al {TIER_ALTA_MIN - 1} % ·{" "}
          <b>Pareja</b>: {TIER_MEDIA_MIN - 1} % o menos. «Congelado» es la cifra guardada antes de la velada, que ya no
          cambia; «Previa», la que el modelo recalcula cada mañana.{pro ? null : " Las casas, sin su margen."}
        </p>
        <ComoCalculamos />
      </div>
    </section>
  );
}

// ── «¿Quién gana? Tú contra el modelo» (the porra, Fase 2) ───────────────────

/**
 * [d-20] Every fight of the next card with the model's favourite from the
 * preview above (Pro: the favourite is free, no % leaves the server); the
 * picks themselves live in the browser (components/live/live-porra.tsx).
 */
function Porra({ event, sala, pro, now }: { event: EventDetail; sala: NonNullable<SalaExtras["next"]>; pro: boolean; now: Date }) {
  const sections = groupBoutsBySegment(event.bouts);
  const bouts = porraBouts(sections, previaView(sections, sala.forecasts, sala.previews, pro));
  if (bouts.length === 0) return null;
  const deadline = porraDeadline(event);
  return (
    <LivePorra
      eventId={event.id}
      bouts={bouts}
      deadline={deadline}
      closedAtRender={deadline ? now.getTime() >= Date.parse(deadline.closesAt) : false}
    />
  );
}

/** [d-20] Sunday: the visitor's porra for the last night against its winners (nothing without picks). */
function PorraResult({ event }: { event: LastEventResults }) {
  const sections = event.sections.length > 0 ? event.sections : groupBoutsBySegment(event.bouts);
  return <LivePorraResult eventId={event.id} eventName={event.name} bouts={porraResultBouts(sections)} />;
}

export function LiveIdle({
  hero,
  last,
  sala = null,
  now,
  pro = PRO_GATE_ENABLED,
}: {
  hero: NextEventHero | null;
  last: LastEventResults | null;
  /** [d-20] The room's reads (loadLiveExtras); null draws only what needs no read. */
  sala?: SalaExtras | null;
  now: Date;
  /** The Pro switch (lib/pro.ts); a prop so the tests can turn it on, as ProOnly's `enabled`. */
  pro?: boolean;
}) {
  const phase = salaPhase(hero, now);
  const next = phase === "semana" ? (sala?.next ?? null) : null;
  // «semana» whose next card could not be read: where to watch it (it needs no
  // read) and the last night, rather than a room with only its head.
  const fallback = phase === "semana" && !next && hero != null;
  // [d-20] ONE threshold (lib/live-sala.ts salaPesaje): the h1's «Pesaje y pronóstico», the week's block title, the cards.
  const pesaje = hero ? salaPesaje(hero, now) : false;
  // [d-20] «Revive la última»: only in «revive», only with the card's record read (no read → no player, the recap as before).
  const revive = phase === "revive" && last && sala?.last ? reviveCard(last, sala.last.cardRounds ?? null, sala.last.forecasts, pro) : null;
  return (
    <div className="idle">
      <Head
        hero={hero}
        last={last}
        now={now}
        ready={next ? salaReady(next) : []}
        porra={next != null && next.event.bouts.length > 0}
        replay={revive != null}
      />
      {fallback ? <Watch event={hero} /> : null}
      {revive && last ? (
        <ReviveRoom>
          <Revive event={last} fights={revive} />
          <Recap event={last} sala={sala?.last ?? null} now={now} pro={pro} veiled />
          {/* «Tu porra» tells the results too: it waits for the replay's end like the recap. */}
          <ReviveAfterReveal>
            <PorraResult event={last} />
          </ReviveAfterReveal>
        </ReviveRoom>
      ) : (phase === "revive" || fallback) && last ? (
        <>
          <Recap event={last} sala={sala?.last ?? null} now={now} pro={pro} />
          <PorraResult event={last} />
        </>
      ) : null}
      {next ? (
        <>
          <Week event={next.event} weighIns={next.weighIns} pesajeDay={pesaje} />
          <Schedule event={next.event} />
          <Watch event={next.event} />
          {/* The same threshold as salaTitle's «Pesaje y pronóstico» (lib/live-sala.ts salaPesaje). */}
          <Previa event={next.event} sala={next} pro={pro} cards={pesaje} />
          <Porra event={next.event} sala={next} pro={pro} now={now} />
        </>
      ) : null}
    </div>
  );
}
