import type { ReactNode } from "react";
import { CalendarDays, Check, Clock, MapPin } from "lucide-react";

import { ResultsTicker, type TickerItem } from "@/components/broadcast/results-ticker";
import { AutoRefresh } from "@/components/live/auto-refresh";
import { mainBoutOf, splitEventName } from "@/lib/event-card";
import { parseEventTimestamp } from "@/lib/event-time";
import { displayLastName } from "@/lib/fight-headline";
import { formatMethod, formatMethodCategory, formatWeightClass, isDecisionMethod } from "@/lib/format";
import { endedWords, liveClock, REST_WORD, WAIT_TITLE } from "@/lib/live-clock";
import type { LiveEventTimes } from "@/lib/live-event";
import { roundCallTitle, roundsLegend, type RoundCall } from "@/lib/live-round-winner";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import { ciudadDeLaSede, sedeCorta } from "@/lib/sede";
import type { EventBout } from "@/lib/types";
import { diaLogicoDeVelada, diasHastaLaVelada } from "@/lib/ufc-today";

// THE HEADER OF /en-vivo (tanda 6b, piece B8; final/v2/directo.html `.ev` and
// `.st`, styled by directo-cabecera.css under .dir):
// - `.ev`: the event's h1, its day, its slots in Madrid time and its venue in
//   Spanish; never a pay platform (D4). On the side, «N de M resueltos»,
//   «✓ Favorito X de N» (favoriteTally as is, so it matches the home page) and
//   the plate: «Finalizado», «Hoy» or «● En directo».
// - `.st`: the state's plates and line («Combate N de M · tramo · división»),
//   the REAL rounds (R1-R3, or R1-R5 for the main event; the ones not fought
//   struck through), ESPN's clock or state, and the freshness line, which is
//   AutoRefresh itself (the drain bar, no figures).
// - LiveTicker: the results ticker, live, with the «▶ Shorts» the page passes
//   in `slot` ([c-t6]; D7, «no Shorts on /en-vivo», is over).
// Every text comes from the view and the event; nothing is copied from the
// mock-up's demo data. Drawn on the server (AutoRefresh and the ticker are the
// client islands); it is never imported by the site header, so lib/format.ts
// stays out of the layout's JS.

/** What the header reads of the event: the candidate of live-snapshot fits as is. */
export type LiveHeadEvent = LiveEventTimes & { name: string; location: string | null };

export type RoundMark = "done" | "live" | "pend" | "off";

const ROUND_WORDS: Record<RoundMark, string> = {
  done: "terminado",
  live: "en curso",
  pend: "por disputar",
  off: "no se disputó",
};

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "short",
});

/** «19:00» and «CET» (or «CEST» in summer), in Madrid time. */
function madrid(date: Date): { hm: string; zone: string } {
  const parts = HOUR.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { hm: `${get("hour")}:${get("minute")}`, zone: get("timeZoneName") };
}

const DAY = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** The event's day as the viewer in Spain lives it: «Sáb 21 nov», and «21 nov». */
function eventDay(event: LiveHeadEvent): { long: string; short: string } | null {
  const key = diaLogicoDeVelada(event);
  if (!key) return null;
  const parts = DAY.formatToParts(new Date(`${key}T00:00:00Z`));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    (parts.find((p) => p.type === type)?.value ?? "").replace(/\./g, "");
  const weekday = get("weekday");
  const short = `${get("day")} ${get("month")}`;
  return { long: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${short}`, short };
}

type Slot = { label: string; hm: string; zone: string };

/** The slots of the night: «Preliminares 16:00 · Estelar 19:00 CET». */
function eventSlots(event: LiveHeadEvent): Slot[] {
  const early = parseEventTimestamp(event.earlyPrelimsTime);
  const prelims = parseEventTimestamp(event.prelimsTime);
  const main = parseEventTimestamp(event.startTime);
  const slots: Slot[] = [];
  if (early) slots.push({ label: prelims ? "Preliminares iniciales" : "Preliminares", ...madrid(early) });
  if (prelims) slots.push({ label: "Preliminares", ...madrid(prelims) });
  if (main) slots.push({ label: "Estelar", ...madrid(main) });
  return slots;
}

function slotsText(slots: Slot[]): string | null {
  if (slots.length === 0) return null;
  return `${slots.map((s) => `${s.label} ${s.hm}`).join(" · ")} ${slots[slots.length - 1].zone}`;
}

/** When a fight's slot starts: the same rule as live-event/live-view. */
function slotStart(cardSegment: string | null, event: LiveHeadEvent): Date | null {
  const start = parseEventTimestamp(event.startTime);
  const prelims = parseEventTimestamp(event.prelimsTime);
  const early = parseEventTimestamp(event.earlyPrelimsTime);
  if (cardSegment === "main") return start;
  if (cardSegment === "prelims") return prelims ?? start;
  if (cardSegment === "early_prelims") return early ?? prelims ?? start;
  return early ?? prelims ?? start;
}

const last = (name: string) => displayLastName(name) || name;
const vs = (b: EventBout) => `${last(b.red.name)} vs. ${last(b.blue.name)}`;

/** The live method is generic: unanimous or split arrives the next day with UFCStats. */
function liveMethod(method: string | null): string | null {
  if (!method?.trim()) return null;
  if (isDecisionMethod(method)) return "Decisión";
  const text = formatMethod(method);
  return text === "—" ? null : text;
}

/**
 * [e-metodos] review of 7-dic: ESPN's label with the method's detail
 * («Por Sumisión (triángulo de brazo) · en directo», 377 px) did not fit a
 * 390 px phone (358) and the one-line ellipsis cut «en directo». The detail
 * goes in its own span, hidden on the phone (directo-cabecera.css); the
 * results' rows below still carry it. With no detail the label stays one
 * text node.
 */
function methodLabel(before: string, method: string | null, after: string): ReactNode {
  const text = liveMethod(method);
  if (!method || !text) return `${before}${after}`;
  const family = isDecisionMethod(method) ? text : formatMethodCategory(method);
  if (!text.startsWith(`${family} (`)) return `${before}${text}${after}`;
  return (
    <>
      {`${before}${family}`}
      <span className="lbl__d">{text.slice(family.length)}</span>
      {after}
    </>
  );
}

/**
 * A fight that ended with no winner, said on its own («Sin resultado»,
 * «Resultado anulado», «Empate»), so it never reads «Por Sin resultado».
 * The method's own words first: boutOutcome reads the long «No Contest» as a
 * draw (fight-result.ts only knows CNC/NC/Overturned).
 */
function noWinnerWords(row: LiveRow): string {
  const text = row.bout.method ? formatMethod(row.bout.method) : "—";
  if (text === "Sin resultado" || text === "Resultado anulado") return text;
  return row.outcome === "nc" ? "Sin resultado" : "Empate";
}

/** «1.er», «2.º», «3.er», «4.º», «5.º». */
const ordinal = (n: number) => `${n}.${n === 1 || n === 3 ? "er" : "º"}`;

function isMainEvent(row: LiveRow, rows: LiveRow[]): boolean {
  const main = mainBoutOf(rows.map((r) => r.bout));
  return main != null && main.fightId === row.bout.fightId;
}

/** Rounds scheduled: the base's, else 5 for the main event or a title fight, else 3. */
function scheduledRounds(row: LiveRow, rows: LiveRow[]): number {
  const n = row.bout.scheduledRounds;
  if (n != null && n > 0) return n;
  return isMainEvent(row, rows) || row.bout.isTitleFight ? 5 : 3;
}

/**
 * The rounds of the fight in focus, or null when the state shows none
 * (previa, entre, sin, or no focus).
 * - combate: done up to ESPN's period, that one live, the rest to be fought;
 * - sellando: done up to ESPN's period and the rest not fought (no period: all done);
 * - resultado / terminado: done up to the end round, the rest not fought.
 */
export function liveRounds(view: LiveView, period: number | null): RoundMark[] | null {
  const focus = view.focus;
  if (!focus) return null;
  if (!["combate", "sellando", "resultado", "terminado"].includes(view.state)) return null;
  // The round actually seen (ESPN's period, or the end round) can prove the
  // stored count wrong: UFC schedules 3 or 5, so a 4th or 5th round means 5.
  // Garry vs. Amosov (fight 21246) was stored at 3 and went to R4 [n-6].
  const seen = view.state === "resultado" || view.state === "terminado" ? focus.bout.endRound : period;
  const stored = scheduledRounds(focus, view.rows);
  const n = seen != null && Number.isFinite(seen) && seen > stored && seen <= 5 ? 5 : stored;
  const clamp = (p: number | null) => (p == null || !Number.isFinite(p) ? null : Math.min(Math.max(Math.round(p), 1), n));
  const marks = (at: (i: number) => RoundMark) => Array.from({ length: n }, (_, i) => at(i + 1));
  if (view.state === "combate") {
    const p = clamp(period);
    return marks((i) => (p == null ? "pend" : i < p ? "done" : i === p ? "live" : "pend"));
  }
  const end = clamp(view.state === "sellando" ? period : focus.bout.endRound);
  return marks((i) => (end == null || i <= end ? "done" : "off"));
}

/** «última preliminar», «abre la cartelera estelar»…: where the fight sits in the night. */
function slotWords(row: LiveRow, rows: LiveRow[]): string {
  if (isMainEvent(row, rows)) return "combate estelar";
  const onMain = row.bout.cardSegment === "main";
  const same = rows.filter((r) => (r.bout.cardSegment === "main") === onMain).map((r) => r.position);
  if (onMain) return Math.min(...same) === row.position ? "abre la cartelera estelar" : "cartelera estelar";
  if (row.position === 1) return "abre la noche";
  return Math.max(...same) === row.position ? "última preliminar" : "preliminar";
}

function fightLine(row: LiveRow, rows: LiveRow[], lead: string): ReactNode {
  const division = formatWeightClass(row.bout.weightClass);
  return (
    <>
      <b>{lead}</b>
      <span className="opt"> · {slotWords(row, rows)}</span>
      {division !== "—" ? ` · ${division}` : null}
    </>
  );
}

type Espn = { label: ReactNode; value: ReactNode; small?: string };

const word = (text: string) => <span className="cond">{text}</span>;

function Plate({ kind, children }: { kind?: "tally" | "dim" | "line"; children: ReactNode }) {
  return <span className={kind ? `plate plate--${kind}` : "plate"}>{children}</span>;
}

const ON_AIR_DOT = <span className="dot is-live" aria-hidden="true"></span>;

/** One line's height and no text: what a reserved, hidden line holds. */
const HOLD = "\u00a0";

/** Plates, line and ESPN block of each state. */
function stateParts(
  view: LiveView,
  event: LiveHeadEvent,
  now: Date,
  period: number | null,
): { plates: ReactNode; line: ReactNode; espn: Espn | null } | null {
  const { focus, rows } = view;
  switch (view.state) {
    case "previa": {
      const opener = focus ? <span className="opt"> · abre la noche {vs(focus.bout)}</span> : null;
      return {
        plates: <Plate kind="dim">Previa</Plate>,
        line: (
          <>
            <b>
              {view.total} combate{view.total === 1 ? "" : "s"}
            </b>
            {opener}
          </>
        ),
        espn: { label: "Estado en ESPN", value: word("Por empezar") },
      };
    }
    case "combate": {
      if (!focus) return null;
      // ESPN's break is the TEXT «-», not null (fix 6-dic): only a running «m:ss» is a clock;
      // [b-descanso] 7-dic: «End of round» at the bell is the break, «Descanso» (lib/live-clock).
      const { left: clock, rest, ended } = liveClock(period, focus.clock, focus.status ?? null, null, focus.stopped);
      return {
        plates: (
          <Plate kind="tally">
            {ON_AIR_DOT}En curso
          </Plate>
        ),
        line: fightLine(focus, rows, `Combate ${focus.position} de ${focus.total}`),
        // [e-ko-mitad] 7-dic: ESPN ended the round with time left (a KO): «Fin del R2 · esperando a ESPN».
        // The wait goes in the label: the small line is hidden on the phone.
        espn: ended
          ? { label: "Esperando a ESPN", value: word(endedWords(period)), small: "en la última pasada" }
          : {
              // [reloj] 6-dic (directo-3-reloj.html option 1): ESPN's clock is the time LEFT, as the TV;
              // it says so with the word of the film's clock under it. In the break, «Asalto N» and
              // «Descanso», as the film's «R1 Descanso»; with no clock at all, «—».
              label:
                period != null
                  ? `Asalto ${period}${clock ? " · quedan" : ""}`
                  : clock
                    ? "Quedan"
                    : "Reloj de ESPN",
              value: rest ? word(REST_WORD) : (clock ?? "—"),
              small: "en la última pasada",
            },
      };
    }
    case "sellando": {
      if (!focus) return null;
      // [b-jueces] 7-dic, the long case of directo-1-sellando.html: ESPN closed the LAST round and
      // has no Final yet. Not ESPN's «Final»: its «Fin R3», and the judges when it went the distance.
      const wait = focus.lastRound ?? null;
      if (wait) {
        return {
          plates: (
            <>
              <Plate kind="line">Fin del R{wait.round}</Plate>
              <Plate kind="dim">{wait.judges ? "A los jueces" : WAIT_TITLE}</Plate>
            </>
          ),
          line: fightLine(focus, rows, `Combate ${focus.position} de ${focus.total}`),
          espn: { label: "ESPN", value: word(`Fin R${wait.round}`), small: "sin ganador aún" },
        };
      }
      return {
        plates: (
          <>
            <Plate kind="line">Final</Plate>
            <Plate kind="dim">{WAIT_TITLE}</Plate>
          </>
        ),
        line: fightLine(focus, rows, `Combate ${focus.position} de ${focus.total}`),
        // The small line too (D8's words), as combate and resultado have one:
        // without it .st lost 22 px at 1280 and the player under it rose (P0-4).
        espn: { label: "ESPN da el combate por terminado", value: word("Final"), small: "sin ganador aún" },
      };
    }
    case "resultado": {
      if (!focus) return null;
      const { bout } = focus;
      const method = liveMethod(bout.method);
      const won = focus.outcome === "red" || focus.outcome === "blue";
      return {
        plates: (
          <>
            <Plate>Finalizada</Plate>
            <Plate kind="line">Provisional</Plate>
          </>
        ),
        line: fightLine(focus, rows, `Combate ${focus.position} de ${focus.total}`),
        espn: {
          label: !won
            ? `${noWinnerWords(focus)} · en directo`
            : method
              ? methodLabel("Por ", bout.method, " · en directo")
              : "Resultado · en directo",
          value: bout.endRound != null ? `R${bout.endRound}${bout.endTime ? ` · ${bout.endTime}` : ""}` : word("Final"),
          small: "UFCStats lo confirma mañana",
        },
      };
    }
    case "entre": {
      const plates = <Plate kind="dim">Entre combates</Plate>;
      if (!focus) {
        return {
          plates,
          line: (
            <>
              <b>
                {view.resolved} de {view.total}
              </b>{" "}
              combates resueltos
            </>
          ),
          espn: null,
        };
      }
      const start = slotStart(focus.bout.cardSegment, event);
      const minutes = start ? Math.ceil((start.getTime() - now.getTime()) / 60_000) : null;
      const segment = focus.bout.cardSegment;
      const opens =
        segment === "main"
          ? "Empieza el estelar"
          : segment === "early_prelims" && event.prelimsTime
            ? "Empiezan las preliminares iniciales"
            : "Empiezan las preliminares";
      const espn: Espn =
        start && minutes != null && minutes > 0
          ? (() => {
              const { hm, zone } = madrid(start);
              return { label: `${opens} (${hm} ${zone}) en`, value: `${minutes} min` };
            })()
          : { label: "Estado en ESPN", value: word("A continuación") };
      return {
        plates,
        line: fightLine(focus, rows, `Siguiente: combate ${focus.position} de ${focus.total}`),
        espn,
      };
    }
    case "terminado": {
      const main = focus;
      const method = main ? liveMethod(main.bout.method) : null;
      const end = main?.bout.endRound ?? null;
      const decided = main?.outcome === "red" || main?.outcome === "blue";
      const how = !main || !decided
        ? null
        : isDecisionMethod(main.bout.method)
          ? " · el estelar se decidió a los puntos"
          : end != null
            ? ` · el estelar acabó en el ${ordinal(end)} asalto`
            : null;
      return {
        plates: (
          <>
            <Plate>Finalizado</Plate>
            <Plate kind="line">Provisional</Plate>
          </>
        ),
        line: (
          <>
            <b>
              {view.resolved} de {view.total} combates resueltos
            </b>
            {how ? <span className="opt">{how}</span> : null}
          </>
        ),
        espn: main
          ? {
              label: method ? methodLabel("Estelar · ", main.bout.method, "") : "Estelar",
              value: end != null ? `R${end}${main.bout.endTime ? ` · ${main.bout.endTime}` : ""}` : word("Final"),
            }
          : null,
      };
    }
    default:
      return null;
  }
}

function sidePlate(view: LiveView, event: LiveHeadEvent, now: Date): ReactNode {
  if (view.state === "terminado") return <Plate>Finalizado</Plate>;
  if (view.state === "previa") {
    const days = diasHastaLaVelada(event, now);
    if (days == null || days <= 0) return <Plate kind="dim">Hoy</Plate>;
    return days === 1 ? <Plate kind="dim">Mañana</Plate> : null;
  }
  return (
    <span className="plate plate--line plate--onair">
      {ON_AIR_DOT}En directo
    </span>
  );
}

/**
 * [t6-4] The line under the pills: «Más golpes: X n · Y m» and the note. In
 * the state line it is `hold` (there, hidden, before the first round closes:
 * P0-4); on phones (≤ 600 px) the state line has no room for it without
 * pushing the player, so the page puts a second one in the film's strip,
 * under the player, and CSS shows one of the two.
 */
export function RoundsLegendLine({
  calls,
  redName,
  blueName,
  hold = false,
}: {
  calls: readonly RoundCall[];
  redName: string;
  blueName: string;
  hold?: boolean;
}) {
  const legend = roundsLegend(calls, redName, blueName);
  if (!legend) {
    return hold ? (
      <p className="rd-l rd-l--hold" aria-hidden="true">
        <span className="rd-l__m">{HOLD}</span>
        <span className="rd-l__n">{HOLD}</span>
      </p>
    ) : null;
  }
  return (
    <p className="rd-l">
      <span className="rd-l__m">
        Más golpes: <b className="rd-l__r">{`${legend.red.name} ${legend.red.n}`}</b> ·{" "}
        <b className="rd-l__b">{`${legend.blue.name} ${legend.blue.n}`}</b>
        {/* Review 8-dic (Codex, finding 6): a tie-broken round was not «más golpes»: counted apart */}
        {legend.tieBroken > 0 ? ` · ${legend.tieBroken} ${legend.tieBroken === 1 ? "desempatado" : "desempatados"}` : null}
        {legend.even > 0 ? ` · ${legend.even} ${legend.even === 1 ? "igualado" : "igualados"}` : null}
        {legend.pending > 0 ? ` · ${legend.pending} sin desempatar` : null}
      </span>
      <span className="rd-l__n">{legend.note}</span>
    </p>
  );
}

/**
 * [t6-4] Mejora 3: the pills and the line under them. Each CLOSED round in
 * `calls` takes the colour of whoever landed more significant strikes (rd--r /
 * rd--b; rd--tb marks a tie-break, rd--even «igualado», a pending tie-break no
 * class), and the line says «Más golpes: X n · Y m» (only rounds won in
 * strikes), the tie-broken apart, and «no es la tarjeta de los jueces». With no closed round yet the line is there, hidden, so the state
 * line keeps its height when the first round closes (P0-4).
 */
function Rounds({ marks, calls, focus }: { marks: RoundMark[]; calls: RoundCall[]; focus: LiveRow }) {
  const { red, blue } = focus.bout;
  const byRound = new Map(calls.map((c) => [c.round, c]));
  return (
    <div className="rwrap">
      <ol className="rounds" aria-label="Asaltos: quién hizo más golpes en cada uno">
        {marks.map((mark, i) => {
          // In the break the round just closed is still ESPN's period («live»): it is closed, so it takes its colour too.
          const c = mark === "done" || mark === "live" ? byRound.get(i + 1) : undefined;
          // Review 8-dic (Codex, finding 6): a closed round is «terminado», never «en curso».
          const shown: RoundMark = c ? "done" : mark;
          const title = c ? roundCallTitle(c, red.name, blue.name) : undefined;
          const cls = [
            "rd",
            `rd--${shown}`,
            c ? (c.winner === "red" ? "rd--r" : c.winner === "blue" ? "rd--b" : c.pending ? null : "rd--even") : null,
            c && c.winner != null && c.by !== "ssl" ? "rd--tb" : null,
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <li
              key={i}
              className={cls}
              aria-label={`Asalto ${i + 1}: ${ROUND_WORDS[shown]}${title ? `; ${title}` : ""}`}
              title={title}
            >
              R{i + 1}
            </li>
          );
        })}
      </ol>
      <RoundsLegendLine calls={calls} redName={red.name} blueName={blue.name} hold />
    </div>
  );
}

export function LiveHead({
  view,
  event,
  now,
  period = null,
  rounds = null,
}: {
  view: LiveView;
  event: LiveHeadEvent;
  now: Date;
  /** ESPN's period of the fight in focus (liveStats.period), for «Asalto N» and the rounds. */
  period?: number | null;
  /** [t6-4] The closed rounds' calls (lib/live-round-winner.ts); null draws today's plain pills. */
  rounds?: RoundCall[] | null;
}) {
  if (view.state === "sin") return null;
  const parts = stateParts(view, event, now, period);
  const day = eventDay(event);
  const slots = eventSlots(event);
  const venue = sedeCorta(event.location);
  const marks = liveRounds(view, period);
  const tally = view.tally;

  return (
    <>
      <div className="ev">
        <div>
          <h1 className="ev__h" id="ev-h">
            {event.name}
          </h1>
          <ul className="ev__meta">
            {day ? (
              <li className="opt">
                <CalendarDays className="ico" />
                {day.long}
              </li>
            ) : null}
            {slots.length > 0 ? (
              <li>
                <Clock className="ico" />
                {slots.map((s, i) => (
                  <span key={s.label}>
                    {i > 0 ? " · " : null}
                    {s.label} <b>{s.hm}</b>
                  </span>
                ))}{" "}
                {slots[slots.length - 1].zone}
              </li>
            ) : null}
            {venue ? (
              <li className="opt">
                <MapPin className="ico" />
                {venue}
              </li>
            ) : null}
          </ul>
        </div>
        <div className="ev__side">
          <p className="ev__cnt">
            <b>{view.resolved}</b> de {view.total} resueltos
          </p>
          {/* Reserved from the start (P0-4): the night's first result with odds brings it,
              and a side that widened then pushed the h1 and the meta onto another line. */}
          {tally && tally.n > 0 ? (
            <p className="ev__cnt">
              <Check className="ico" />
              Favorito <b>{tally.ok}</b> de <span className="ev__n">{tally.n}</span>
            </p>
          ) : (
            <p className="ev__cnt ev__cnt--hold" aria-hidden="true">
              <Check className="ico" />
              Favorito <b>0</b> de <span className="ev__n">0</span>
            </p>
          )}
          {sidePlate(view, event, now)}
        </div>
      </div>
      <div className="st">
        <div className="st__l">
          <div className="st__pl">{parts?.plates}</div>
          <p className="st__t">{parts?.line}</p>
        </div>
        {/* With no rounds (previa, entre) the phone gives their room to ESPN's label (P0-4). */}
        <div className={marks ? "st__r" : "st__r st__r--solo"}>
          {marks && rounds && view.focus ? (
            <Rounds marks={marks} calls={rounds} focus={view.focus} />
          ) : marks ? (
            <ol className="rounds" aria-label="Asaltos">
              {marks.map((mark, i) => (
                <li key={i} className={`rd rd--${mark}`} aria-label={`Asalto ${i + 1}: ${ROUND_WORDS[mark]}`}>
                  R{i + 1}
                </li>
              ))}
            </ol>
          ) : null}
          {/* ESPN's three lines in every state (P0-4): a missing small line, or a state with no
              ESPN block at all, keeps its box, hidden, so .st is as tall as in combate. */}
          {parts?.espn ? (
            <div className="espn">
              <p className="lbl">{parts.espn.label}</p>
              <span className="num num-l">{parts.espn.value}</span>
              {parts.espn.small ? <small>{parts.espn.small}</small> : <small aria-hidden="true">{HOLD}</small>}
            </div>
          ) : (
            <div className="espn espn--hold" aria-hidden="true">
              <p className="lbl">{HOLD}</p>
              <span className="num num-l">{HOLD}</span>
              <small>{HOLD}</small>
            </div>
          )}
        </div>
        {view.refreshSeconds != null ? (
          // Keyed by the pace: from 90 s (previa) to 20 s (the night) it remounts,
          // as the two old branches did, so the first live wait is 20 s and the
          // drain bar restarts at the new period.
          <AutoRefresh key={view.refreshSeconds} intervalSeconds={view.refreshSeconds} />
        ) : view.state === "terminado" ? (
          <p className="fresh st__fresh" data-fresh="off">
            <span>Ya no se actualiza: la velada ha terminado</span>
          </p>
        ) : null}
      </div>
    </>
  );
}

// ── The ticker ──────────────────────────────────────────────────────────────

export type LiveTickerData = { label: string; detail: string; items: TickerItem[]; live: boolean };

/** «UFC 323», else «UFC Doha», else the series, else the name (as the home's ticker). */
function shortName(event: LiveHeadEvent): string {
  const { series } = splitEventName(event.name);
  const city = ciudadDeLaSede(event.location);
  return series && /^UFC \d+$/.test(series) ? series : city ? `UFC ${city}` : (series ?? event.name);
}

/**
 * One line per decided fight, the latest to end first, as the mock-up
 * (directo.html:1877), round and time on decisions too:
 * «Luna gana a Topuria · Decisión · R3 5:00».
 */
function resultItems(rows: LiveRow[]): TickerItem[] {
  const decided = rows.filter((r) => r.outcome === "red" || r.outcome === "blue");
  decided.sort((a, b) => {
    const t = (b.endedAt?.getTime() ?? -Infinity) - (a.endedAt?.getTime() ?? -Infinity);
    return t !== 0 && Number.isFinite(t) ? t : b.position - a.position;
  });
  return decided.map(({ bout, outcome }) => {
    const winner = outcome === "red" ? bout.red : bout.blue;
    const loser = outcome === "red" ? bout.blue : bout.red;
    const method = liveMethod(bout.method);
    const when = bout.endRound != null ? ` · R${bout.endRound}${bout.endTime ? ` ${bout.endTime}` : ""}` : "";
    return { name: last(winner.name), text: `gana a ${last(loser.name)}${method ? ` · ${method}` : ""}${when}` };
  });
}

/** «Hoy», «Mañana» (the eve is already «pre»: ufc-today.ts) or the short day, as the side plate. */
function dayWord(event: LiveHeadEvent, now: Date): string {
  const days = diasHastaLaVelada(event, now);
  if (days == null || days <= 0) return "Hoy";
  if (days === 1) return "Mañana";
  return eventDay(event)?.short ?? "Hoy";
}

/** The night's lines before any result: the slots, the main event and who opens the night. */
function nightItems(view: LiveView, event: LiveHeadEvent, now: Date): TickerItem[] {
  const items: TickerItem[] = [];
  const slots = slotsText(eventSlots(event));
  if (slots) items.push({ name: dayWord(event, now), text: slots });
  const main = mainBoutOf(view.rows.map((r) => r.bout));
  if (main) {
    // The mock-up's «Semipesado»: the division without formatWeightClass's «Peso».
    const division = formatWeightClass(main.weightClass).replace(/^Peso /, "");
    items.push({ name: "Estelar", text: `${vs(main)}${division !== "—" ? ` · ${division}` : ""}` });
  }
  const opener = view.state === "previa" ? view.focus?.bout : [...view.rows].sort((a, b) => a.position - b.position)[0]?.bout;
  if (opener && opener.fightId !== main?.fightId) {
    items.push({ name: "Abre la noche", text: vs(opener) });
  }
  return items;
}

export function liveTickerData(view: LiveView, event: LiveHeadEvent, now: Date): LiveTickerData | null {
  if (view.state === "sin") return null;
  const name = shortName(event);
  if (view.state === "previa") {
    const items = nightItems(view, event, now);
    return items.length > 0 ? { label: dayWord(event, now), detail: name, items, live: false } : null;
  }
  const results = resultItems(view.rows);
  if (view.state === "terminado") {
    if (results.length === 0) return null;
    const day = eventDay(event);
    return { label: "Resultados", detail: day ? `${name} · ${day.short}` : name, items: results, live: false };
  }
  // On the air with no winner yet (combate, sellando, or only a draw / no
  // contest so far): the band STAYS with the night's lines, so the stage under
  // it never jumps by the ticker's height between previa and terminado.
  const items = results.length > 0 ? results : nightItems(view, event, now);
  return items.length > 0 ? { label: "En directo", detail: name, items, live: true } : null;
}

/**
 * The results ticker of /en-vivo: live during the night. [c-t6] D7 is over:
 * the page passes its «▶ Shorts» in `slot` (the shared ShortsSlot), as the
 * mock-up's ticker (v2/directo.html) and the home's. A short the visitor plays
 * is the turn manager's visitor player: the broadcast goes to its poster while
 * it plays and comes back on its own when the monitor closes (never two
 * iframes, e2e/en-vivo-shorts.spec.ts). No ticker («sin», or nothing to say):
 * no Shorts either.
 */
export function LiveTicker({
  view,
  event,
  now,
  slot,
}: {
  view: LiveView;
  event: LiveHeadEvent;
  now: Date;
  slot?: ReactNode;
}) {
  const data = liveTickerData(view, event, now);
  if (!data) return null;
  return <ResultsTicker label={data.label} detail={data.detail} items={data.items} live={data.live} slot={slot} />;
}
