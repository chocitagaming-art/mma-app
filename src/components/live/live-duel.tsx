import type { CSSProperties, ReactNode } from "react";

import { SplitBar } from "@/components/broadcast/split-bar";
import { ComoCalculamos } from "@/components/como-calculamos";
import { Pais } from "@/components/country-flag";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { ProOnly } from "@/components/pro-only";
import { VsGlove } from "@/components/vs-glove";
import { favoriteWord } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { countryNameEs } from "@/lib/flags";
import { formatRecord } from "@/lib/format";
import { pauseReason, sealingClosed, sealingTitle } from "@/lib/live-clock";
import { needleX } from "@/lib/forecast-board";
import { modelVsCasas, type ModelVsCasas } from "@/lib/live-model";
import type { LivePause } from "@/lib/live-stats";
import { liveMethod } from "@/lib/live-ticker";
import type { LivePageState, LiveRow } from "@/lib/live-view-types";
import { marketFavorite } from "@/lib/odds";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import type { WinnerBody } from "@/lib/queries/event-form";
import type { EventBoutFighter } from "@/lib/types";

// THE DUEL OF THE «AHORA» BLOCK on /en-vivo (tanda 6b, piece B5; final/v2/
// directo.html `.duel` + `.pr`, treatment 1 «Cara a cara de TV»). A new
// component: face-off.tsx is not touched (D10), so the home page and /eventos
// stay as they are. Server component; the photo is FighterFullBody (client),
// with the silhouette when there is no photo at all.
//
// Rules it keeps (plan-t6b and its amendments):
// - D5: the photos' filters are FIXED per phase (directo-duelo.css); the only
//   motion is an opacity fade of the photo layer, keyed by phase.
// - P0-4: combate, sellando and resultado draw the same skeleton (a seal slot
//   in each corner, one foot slot under them), so at 390 px the player below
//   does not move when the phase changes.
// - «Sellando» has NO role=status: the page's p.sr is its only notice
//   (amendment 10: two live regions on the page, neither of them here).
// - banderas (the owner, 6-dic, lifts r-6): every corner carries the flag and
//   the country in Spanish before the record, at every width; every other
//   extra goes in .fx__x, which the CSS hides at ≤ 900 px.
// - Every text comes from the data: method, round and time, the favourite.

/** The phases the duel draws («sin» has no duel: LiveIdle). */
export type DuelPhase = Exclude<LivePageState, "sin">;

type Corner = "red" | "blue";

const NBSP = " ";

/** «Decisión» → «decisión» inside a sentence; «KO/TKO» stays. */
function inSentence(method: string): string {
  return /^[A-ZÁÉÍÓÚ][a-záéíóúñ]/.test(method) ? method[0].toLowerCase() + method.slice(1) : method;
}

/** 1 → «1.er», 2 → «2.º», 3 → «3.er». */
function ordinal(n: number): string {
  return n === 1 || n === 3 ? `${n}.er` : `${n}.º`;
}

/**
 * «Decisión · R3 · 5:00», whatever of it is known. A no-break space before each
 * «·»: when the line wraps (the desktop's 11 px floor, directo-duelo.css) it
 * breaks after a dot, never before one. [n-20] With the judges' cards, just
 * «Decisión dividida»: the round and the time are over their scoreboard.
 */
function resultLine(row: LiveRow): string {
  const { endRound, endTime } = row.bout;
  const method = liveMethod(row);
  if (row.judges && method) return method;
  return [method, endRound != null ? `R${endRound}` : null, endTime]
    .filter(Boolean)
    .join(`${NBSP}· `);
}

/**
 * The longest line, in characters, of the full name split in two lines at a
 * space (the split whose longer line is shortest). It sizes the desktop's full
 * name (--name-w, directo-duelo.css): set so that line fits its corner, the
 * name never takes more than two lines, which the corner reserves.
 */
export function twoLineWidth(name: string): number {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return name.trim().length;
  let best = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    best = Math.min(best, Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length));
  }
  return best;
}

function fighterOf(row: LiveRow, corner: Corner): EventBoutFighter {
  return corner === "red" ? row.bout.red : row.bout.blue;
}

/** Who lost, when someone won (a draw or a no contest dims nobody). */
function loserOf(row: LiveRow): Corner | null {
  if (row.outcome === "red") return "blue";
  if (row.outcome === "blue") return "red";
  return null;
}

/** The phases that show a finished fight. */
const decided = (fase: DuelPhase) => fase === "resultado" || fase === "terminado";

/** Red's implied share without the margin, null without odds. */
function redShare(row: LiveRow): number | null {
  return marketFavorite(row.bout.oddsRed, row.bout.oddsBlue)?.redImplied ?? null;
}

function Mark({ corner }: { corner: Corner }) {
  return <span className={corner === "red" ? "mk mk--r" : "mk mk--b"} aria-hidden="true"></span>;
}

function CheckIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function Photo({
  corner,
  fighter,
  division,
  body,
  tone,
  fase,
}: {
  corner: Corner;
  fighter: EventBoutFighter;
  division: string | null;
  body: WinnerBody | null;
  tone: "win" | "lose" | null;
  fase: DuelPhase;
}) {
  const side = corner === "red" ? "r" : "b";
  return (
    <figure
      className={["duel__ph", `duel__ph--${side}`, tone === "win" ? "is-win" : tone === "lose" ? "is-lose" : null]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
      data-fase-ph={fase}
    >
      <span className="duel__luz"></span>
      {/* The positioned box is OURS: FighterFullBody's root carries Tailwind's
          «relative», and @layer utilities beats @layer components, so
          «position:absolute; inset:0» on that root would never apply. */}
      <div className="duel__img">
        <FighterFullBody
          name={fighter.name}
          fullBodyUrl={body?.fullBodyUrl ?? null}
          standingBodyUrl={body?.standingBodyUrl ?? null}
          standingBodyUrlL={body?.standingBodyUrlL ?? null}
          standingBodyUrlR={body?.standingBodyUrlR ?? null}
          headshotUrl={fighter.headshotUrl}
          // The silhouette (and the headshot fallback) by gender: a debutant in a
          // women's fight with no photo at all gets the female one.
          division={division}
          corner={corner}
          preference="standing-first"
          // Fills the wrapper, towards the centre line as in the mock-up (twMerge replaces justify-center).
          className={corner === "red" ? "h-full justify-end" : "h-full justify-start"}
        />
      </div>
    </figure>
  );
}

const countryOf = (fighter: EventBoutFighter) => countryNameEs(fighter.nationality);

function FighterCorner({
  corner,
  row,
  fase,
  big,
  extra,
}: {
  corner: Corner;
  row: LiveRow;
  fase: DuelPhase;
  big: number | null;
  extra: string | null;
}) {
  const fighter = fighterOf(row, corner);
  const side = corner === "red" ? "r" : "b";
  const loser = decided(fase) ? loserOf(row) : null;
  const tone = loser == null ? null : loser === corner ? "lose" : "win";
  const last = displayLastName(fighter.name);
  const line = tone === "win" ? resultLine(row) : "";
  return (
    <div className={["fx", `fx--${side}`, tone === "lose" ? "fx--lose" : null, tone === "win" ? "fx--win" : null].filter(Boolean).join(" ")}>
      {/* The corner's plate and the name in one box: on the desktop it reserves
          two lines of name, so the corner's height does not follow the name;
          on the phone it is display: contents (directo-duelo.css). */}
      <div className="fx__id">
        <span className={corner === "red" ? "plate plate--tally" : "plate plate--blue"}>
          <Mark corner={corner} />
          <span className="w">Esquina{NBSP}</span>
          {corner === "red" ? "roja" : "azul"}
        </span>
        {/* --name-n: the surname's length, which sizes it on the phone; --name-w: the
            longest line of the full name in two lines, which sizes it on the desktop */}
        <p className="fx__name" style={{ "--name-n": last.length, "--name-w": twoLineWidth(fighter.name) } as CSSProperties}>
          <span className="f">{fighter.name}</span>
          <span className="s">{last}</span>
        </p>
      </div>
      <p className="fx__sub">
        {/* banderas: flag, country and record (banderas.html §3.1). No «·»: the corner's
            column is 160-176 px, so the record goes under the country most of the time */}
        {countryOf(fighter) ? <Pais nationality={fighter.nationality} /> : null}
        <b>{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</b>
        {extra ? <span className="fx__x">{` · ${extra}`}</span> : null}
      </p>
      {big != null ? (
        <div className="fx__big">
          <span className="num num-xl">{big}</span>
          <small>
            golpes
            <br />
            sig.
          </small>
        </div>
      ) : fase === "entre" ? (
        // P0-4: «entre» keeps the player of the night under the duel, so it
        // holds the figure's box (the same boxes, hidden) and the duel is as
        // tall as in combate: the player does not move when the fight starts.
        <div className="fx__big fx__big--hold" aria-hidden="true">
          <span className="num num-xl">0</span>
          <small>
            golpes
            <br />
            sig.
          </small>
        </div>
      ) : null}
      <div className="fx__seal">
        {tone === "win" ? (
          <div className="seal">
            {/* «Gana» and the surname in boxes of their own: they stack in a
                two-line stamp at every width (directo-duelo.css), the surname
                sized from its corner and --seal-n. */}
            <span className="plate seal__w" style={{ "--seal-n": last.length } as CSSProperties}>
              <CheckIcon />
              <span className="seal__g">Gana</span> <span className="seal__n">{last}</span>
              <Mark corner={corner} />
            </span>
            {/* --seal-m: the line's length, which sizes it from its corner (directo-duelo.css) */}
            {line ? (
              <span className="plate plate--line seal__m" style={{ "--seal-m": line.length } as CSSProperties}>
                {line}
              </span>
            ) : null}
            <span className="plate plate--line seal__p">Provisional</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function LeadBar({ row, sig, total }: { row: LiveRow; sig: { red: number; blue: number }; total: boolean }) {
  const sum = sig.red + sig.blue;
  const k = sum > 0 ? Math.round((sig.red / sum) * 1000) / 1000 : 0.5;
  const red = displayLastName(row.bout.red.name);
  const blue = displayLastName(row.bout.blue.name);
  return (
    <div className="lb">
      <p className="lb__h">
        <span className="lbl">
          {total ? "Golpes significativos · total del combate" : "Quién va por delante · golpes significativos"}
        </span>
      </p>
      <div className="lb__bar" style={{ "--k": k } as CSSProperties} role="img" aria-label={`${red} ${sig.red}, ${blue} ${sig.blue}`}>
        <span className="lb__cut" aria-hidden="true"></span>
        <span className="lb__r" aria-hidden="true">
          <Mark corner="red" />
          {red} {sig.red}
        </span>
        <span className="lb__b" aria-hidden="true">
          {sig.blue} {blue}
          <Mark corner="blue" />
        </span>
      </div>
    </div>
  );
}

/** «7 min», «menos de 1 min»: how long ESPN has been without a winner, in whole minutes (no seconds hand). */
export function sealingAgo(endedAt: Date | null, now: Date): string | null {
  if (!endedAt) return null;
  const minutes = Math.floor((now.getTime() - endedAt.getTime()) / 60_000);
  return minutes < 1 ? "menos de 1 min" : `${minutes} min`;
}

function Sealing({ row, now }: { row: LiveRow; now: Date }) {
  // No role=status: the page's own p.sr says it (amendment 10).
  // 6-dic, option 3 of directo-1-sellando: no promise of minutes (a decision's
  // Final came 12,5 min after the bell on 5-dic); instead, how long it has been.
  // It changes on each 20 s pass, from LiveRow.endedAt.
  // [b-jueces] 7-dic, the mock-up's long case: at the end of the last round,
  // «Decisión de los jueces · ESPN cerró el R3 hace X min» (endedAt is that «End R3»).
  const ago = sealingAgo(row.endedAt, now);
  const wait = row.lastRound ?? null;
  const closed = sealingClosed(row);
  const long = wait?.judges
    ? `Se acabó el ${ordinal(wait.round)} asalto y deciden los jueces; ESPN aún no publica quién gana. Aquí no se adivina.`
    : wait
      ? `Se acabó el ${ordinal(wait.round)} asalto y ESPN todavía no publica quién gana. Aquí no se adivina.`
      : "ESPN ya ha cerrado el combate y todavía no publica quién gana. Aquí no se adivina.";
  // the phone's one line: the mock-up's «ESPN cerró el R3 hace 7 min»; for ESPN's Final, the shorter «lo cerró»
  const short = !ago ? "Aquí no se adivina" : wait ? `ESPN cerró ${closed} hace ${ago}` : `ESPN lo cerró hace ${ago}`;
  return (
    <div className="sealing">
      <span className="sealing__d" aria-hidden="true">
        <i></i>
        <i></i>
        <i></i>
      </span>
      <p>
        <b>{sealingTitle(row)}</b>
        <span className="sealing__l">{long}</span>
        {ago ? <span className="sealing__w">{`ESPN cerró ${closed} hace ${ago}`}</span> : null}
        {/* the phone's foot is one line (P0-4): the count REPLACES the short line */}
        <span className="sealing__s">{short}</span>
      </p>
    </div>
  );
}

/**
 * [n-20] The fight stopped by a foul (option 11B): in the bar's place and no
 * taller, until it resumes. ESPN's clock as it is, never one of ours counting.
 * No role=status either: the page's p.sr says it, once.
 */
function Stopped({ pause }: { pause: LivePause }) {
  const reason = pauseReason(pause.reason);
  const at = pause.clock ? `El reloj espera en ${pause.clock}${inRound(pause.round)}` : null;
  return (
    <StillNotice
      title={`Combate parado${reason ? ` · ${reason}` : ""}`}
      long={`El combate no ha terminado. ${at ? `${at} y los` : "Los"} golpes vuelven aquí cuando se reanude.`}
      short={`No ha terminado${pause.clock ? `: el reloj espera en ${pause.clock}` : ""}`}
    />
  );
}

/**
 * [n-20] ESPN's clock still and no pause marked (LiveRow.clockHeld): it may be
 * a foul, the end or a delay of ESPN's, so it only says what ESPN shows.
 */
function ClockHeld({ held }: { held: NonNullable<LiveRow["clockHeld"]> }) {
  return (
    <StillNotice
      title="El reloj está parado"
      long={`ESPN lo tiene en ${held.clock}${inRound(held.round)} desde hace más de un minuto y aún no dice por qué.`}
      short={`En ${held.clock} desde hace más de un minuto`}
    />
  );
}

const inRound = (round: number | null) => (round != null ? ` del asalto ${round}` : "");

function StillNotice({ title, long, short }: { title: string; long: string; short: string }) {
  return (
    <div className="sealing paused">
      <span className="paused__i" aria-hidden="true">
        <i className="pz" />
      </span>
      <p>
        <b>{title}</b>
        <span className="sealing__l">{long}</span>
        <span className="sealing__s">{short}</span>
      </p>
    </div>
  );
}

/**
 * D9b (the owner, 6-dic, option 1 of directo-4-resultado): «A continuación»
 * from second 0 of «resultado», with the next fight and its favourite. Not
 * red (it is neither action nor live nor a result). On the desktop it sits on
 * top of the duel; on the phone it takes the foot's fixed box (P0-4).
 */
function UpNext({ row }: { row: LiveRow }) {
  const fav = row.pick.kind === "fav" ? `${displayLastName(row.pick.name)} ${row.pick.pct}${NBSP}%` : null;
  const fight = `${displayLastName(row.bout.red.name)} vs. ${displayLastName(row.bout.blue.name)}`;
  // the phone's line, without «de las casas»: its length sizes it there (--nx-m, directo-duelo.css)
  const phoneLine = `Combate ${row.position} de ${row.total}${fav ? ` · Favorito: ${fav}` : ""}`;
  return (
    <div className="nx" style={{ "--nx-n": fight.length, "--nx-m": phoneLine.length } as CSSProperties}>
      <p className="nx__h">
        <span className="plate plate--dim">A continuación</span> <b className="nx__w">{fight}</b>
      </p>
      <p className="nx__p">
        Combate {row.position} de {row.total}
        {fav ? (
          <>
            {" · Favorito"}
            <span className="nx__x"> de las casas</span>: <b>{fav}</b>
          </>
        ) : null}
      </p>
    </div>
  );
}

/** «Madrid» wall clock of the start («16:00 CET»). */
function startClock(at: Date): string {
  const parts = new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
    timeZoneName: "short",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("hour")}:${part("minute")} ${part("timeZoneName")}`.trim();
}

/**
 * The previa's countdown, in hours and minutes (no seconds hand: the page
 * refreshes every 90 s in the previa, and the mock-up's battery wants no «seg»).
 */
function Countdown({ startsAt, now, target }: { startsAt: Date; now: Date; target: string }) {
  const left = startsAt.getTime() - now.getTime();
  const minutes = Math.max(0, Math.ceil(left / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return (
    <div className="clockrow panel">
      <p className="lbl clockrow__h">
        Faltan para {target} · {startClock(startsAt)}
      </p>
      {left <= 0 ? (
        <p className="clock__now">Empieza ya</p>
      ) : (
        <div className="clock">
          <div
            className="clock__row"
            role="timer"
            aria-label={`Faltan ${h} ${h === 1 ? "hora" : "horas"} y ${m} ${m === 1 ? "minuto" : "minutos"} para ${target}`}
          >
            <div className="clock__u">
              <span className="num" data-u="h">
                {String(h).padStart(2, "0")}
              </span>
              <small>horas</small>
            </div>
            <span className="clock__sep" aria-hidden="true">
              :
            </span>
            <div className="clock__u">
              <span className="num" data-u="m">
                {String(m).padStart(2, "0")}
              </span>
              <small>min</small>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * What the previa counts down to. The mock-up says «las preliminares»; the
 * opener is a preliminary on every card that has them («prelims» or
 * «early_prelims»), and a card without them (or without the segment) says
 * «el primer combate».
 */
function countdownTarget(opener: LiveRow): string {
  const segment = opener.bout.cardSegment;
  return segment != null && segment !== "main" ? "las preliminares" : "el primer combate";
}

/** «Casas 71 %» for each corner of the next fight; nothing on an even line or without odds. */
function oddsExtra(row: LiveRow, corner: Corner): string | null {
  if (row.pick.kind !== "fav") return null;
  const pct = row.pick.corner === corner ? row.pick.pct : 100 - row.pick.pct;
  return `Casas ${pct}${NBSP}%`;
}

export function LiveDuel({
  fase,
  row,
  bodies,
  sig,
  startsAt = null,
  now = new Date(),
  upNext = null,
}: {
  fase: DuelPhase;
  /** The fight in focus (LiveView.focus): on, sealing, just decided, next, the opener or the main event. */
  row: LiveRow;
  /** LiveExtras.bodies: the two body photos (null → silhouette or headshot). */
  bodies: { red: WinnerBody | null; blue: WinnerBody | null } | null;
  /** Significant strikes landed, from live_fight_stats; null before ESPN sends any. */
  sig: { red: number; blue: number } | null;
  /** Previa: when the first fight starts. */
  startsAt?: Date | null;
  now?: Date;
  /** LiveView.upNext: in «resultado», the fight that comes next (the strip «A continuación»). */
  upNext?: LiveRow | null;
}) {
  const live = fase === "combate" || fase === "sellando" || fase === "resultado";
  const strikes = sig ?? { red: 0, blue: 0 };
  const loser = decided(fase) ? loserOf(row) : null;
  const tone = (corner: Corner) => (loser == null ? null : loser === corner ? "lose" : "win");

  const extra = (corner: Corner): string | null => {
    // the mock-up marks the opener under the red corner only (fx('r',…,{sub:'abre la noche'}))
    if (fase === "previa") return corner === "red" ? "abre la noche" : null;
    if (fase === "entre") return oddsExtra(row, corner);
    if (fase === "terminado") return "Estelar";
    return null;
  };

  const midText =
    fase === "previa"
      ? `Combate ${row.position}`
      : fase === "entre"
        ? "Siguiente"
        : fase === "terminado"
          ? "Estelar"
          : fase === "sellando"
            ? "Final" // option 3 of directo-1-sellando, as the head's «Final»
            : fase === "resultado"
            ? row.outcome === "draw"
              ? "Empate"
              : row.outcome === "nc"
                ? "Sin resultado"
                : "Final"
            : "Golpes sig.";

  let foot: ReactNode = null;
  if (fase === "sellando") foot = <Sealing row={row} now={now} />;
  else if (fase === "combate" && row.pause) foot = <Stopped pause={row.pause} />;
  else if (fase === "combate" && row.clockHeld) foot = <ClockHeld held={row.clockHeld} />;
  else if (fase === "combate" || fase === "resultado") foot = <LeadBar row={row} sig={strikes} total={fase === "resultado"} />;
  else if (fase === "entre")
    foot = <p className="lb__note">Empieza cuando ESPN lo dé en curso: entonces aquí saldrán los golpes en directo.</p>;

  const next = fase === "resultado" ? upNext : null;

  // --duel-n: the longer surname of the two. On the phone it keeps the side
  // columns wide enough for it (h-7, directo-duelo.css): the bodies in the
  // middle get what is left, and no name is ever shrunk past readable.
  const duelN = Math.max(displayLastName(row.bout.red.name).length, displayLastName(row.bout.blue.name).length);

  return (
    <div
      className="duel"
      data-fase={fase}
      data-lose={loser === "red" ? "r" : loser === "blue" ? "b" : undefined}
      data-next={next ? "" : undefined}
      style={{ "--duel-n": duelN } as CSSProperties}
    >
      <div className="cara__fondo" aria-hidden="true"></div>
      {/* keyed by phase: a new phase mounts a new layer, which fades in (opacity only) */}
      <Photo key={`r-${row.bout.fightId}-${fase}`} corner="red" fighter={row.bout.red} division={row.bout.weightClass} body={bodies?.red ?? null} tone={tone("red")} fase={fase} />
      <Photo key={`b-${row.bout.fightId}-${fase}`} corner="blue" fighter={row.bout.blue} division={row.bout.weightClass} body={bodies?.blue ?? null} tone={tone("blue")} fase={fase} />
      <div className="duel__velo" aria-hidden="true"></div>
      {next ? <UpNext row={next} /> : null}
      {fase === "previa" && startsAt ? <Countdown startsAt={startsAt} now={now} target={countdownTarget(row)} /> : null}
      <FighterCorner corner="red" row={row} fase={fase} big={live ? strikes.red : null} extra={extra("red")} />
      <div className="mid">
        <VsGlove size={60} />
        <span>{midText}</span>
      </div>
      <FighterCorner corner="blue" row={row} fase={fase} big={live ? strikes.blue : null} extra={extra("blue")} />
      {foot != null || live ? <div className="duel__slot">{foot}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------- the .pr cell

type Verdict = { kind: "ok" | "ko" | "wait"; title: string; text: string };

function VerdictIcon({ kind }: { kind: Verdict["kind"] }) {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      {kind === "ok" ? (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      ) : kind === "ko" ? (
        <path d="M6 6l12 12M18 6 6 18" />
      ) : (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4.5l3 2" />
        </>
      )}
    </svg>
  );
}

/**
 * s22 (the owner, 3-dic, the phone): while the fight is on or sealing there is
 * nothing to judge yet, so instead of a ~110 px verdict box the bar gets ONE
 * short line under it. Null when there is no favourite (even line, no odds).
 */
export function waitLineOf(fase: DuelPhase, row: LiveRow): string | null {
  if (row.pick.kind !== "fav") return null;
  if (fase === "combate") return "Al final se sabrá si gana el favorito.";
  if (fase === "sellando") {
    return row.lastRound?.judges
      ? "Los jueces dirán si ganó el favorito."
      : "Esperando al ganador para saber si ganó el favorito.";
  }
  return null;
}

function verdictOf(fase: DuelPhase, row: LiveRow): Verdict | null {
  const pick = row.pick;
  if (pick.kind !== "fav") return null; // even line or no odds: there is no favourite to judge
  const fav = displayLastName(pick.name);
  // combate / sellando: no box, waitLineOf's single line (s22).
  if (!decided(fase)) return null;
  if (row.outcome === "draw" || row.outcome === "nc") {
    return {
      kind: "wait",
      title: row.outcome === "draw" ? "Empate" : "Sin resultado",
      text: "Nadie gana: no cuenta ni a favor ni en contra del favorito.",
    };
  }
  if (row.outcome == null || pick.hit == null) return null;
  const winner = displayLastName(fighterOf(row, row.outcome).name);
  const pct = `${pick.pct}${NBSP}%`;
  if (fase === "terminado") {
    const method = liveMethod(row);
    const how = [method ? `por ${inSentence(method)}` : null, row.bout.endRound != null ? `en el ${ordinal(row.bout.endRound)} asalto` : null]
      .filter(Boolean)
      .join(" ");
    return pick.hit
      ? { kind: "ok", title: "Ganó el favorito del estelar", text: `${fav} ${pct}${how ? `, ${how}` : ""}.` }
      : {
          kind: "ko",
          title: "Sorpresa en el estelar",
          text: `Ganó ${winner}${how ? ` ${how}` : ""}; las casas daban a ${fav} un ${pct}.`,
        };
  }
  // [n-18] The sentence names the winner, so it agrees with her or him; the title names nobody.
  const whom = favoriteWord(row.bout) === "favorita" ? "a la que" : "al que";
  return pick.hit
    ? { kind: "ok", title: "Ganó el favorito", text: `Ganó ${winner}, ${whom} las casas daban un ${pct}.` }
    : { kind: "ko", title: "Sorpresa", text: `Ganó ${winner}; las casas daban a ${fav} un ${pct}.` };
}

/**
 * The previa's note under the bar when the opener has no odds (directo.html:
 * «El combate que abre la noche, X contra Y, no tiene cuotas.»); null when it
 * has them. The page passes it to LivePrediction as `note`.
 */
export function openerNoOddsNote(opener: LiveRow): string | null {
  if (redShare(opener) != null) return null;
  return `El combate que abre la noche, ${displayLastName(opener.bout.red.name)} contra ${displayLastName(opener.bout.blue.name)}, no tiene cuotas.`;
}

/** A needle's left offset, to a tenth of a percent (needleX: red is the left end). */
const needleLeft = (pRed: number) => `${Math.round(needleX(pRed) * 10) / 10}%`;

/**
 * Review 8-dic (Codex, finding 7): how close (points of the bar) the two
 * needles may be before the white one covers the grey one. A needle is 4 px
 * with a 2 px ring, so they overlap under 6 px apart: 2 points of the phone's
 * ~340 px bar.
 */
const NEEDLE_NEAR = 2;

/**
 * Side by side when they would overlap: the one further left (the bookmakers'
 * on a tie) gets ndl--lo, the other ndl--hi (directo-duelo.css moves each to
 * its side of its own spot); null for each when they are apart.
 */
function needleSides(casasPRed: number, modelPRed: number): { casas: string | null; model: string | null } {
  const c = needleX(casasPRed);
  const m = needleX(modelPRed);
  if (Math.abs(c - m) >= NEEDLE_NEAR) return { casas: null, model: null };
  return c <= m ? { casas: "ndl--lo", model: "ndl--hi" } : { casas: "ndl--hi", model: "ndl--lo" };
}

/** «Adesanya 60 %», or «A la par». */
const pickWords = (line: ModelVsCasas["model"]) => (line.corner ? `${line.name} ${line.pct}${NBSP}%` : "A la par");

function HitMark({ hit }: { hit: boolean | null }) {
  if (hit == null) return null;
  return hit ? <span className="mc__ok mc__ok--si">✓ Acertó</span> : <span className="mc__ok mc__ok--no">✗ Falló</span>;
}

/**
 * [t6-4] Mejora 2, option 3: «Casas y modelo», the odds bar with two needles
 * (grey the bookmakers, white the model: the fight page's forecast board), the
 * «≠ No coinciden» plate, and each one's pick in words; once someone won, «✓
 * Acertó» / «✗ Falló» on each line takes the verdict box's place. No wait line:
 * the two lines already say what will be judged.
 */
function ModelBar({
  fase,
  row,
  about,
  v,
  why,
  noteLine,
}: {
  fase: DuelPhase;
  row: LiveRow;
  about: string | null;
  v: ModelVsCasas;
  why: ReactNode;
  noteLine: ReactNode;
}) {
  const { red, blue } = row.bout;
  const who = (line: ModelVsCasas["model"]) =>
    line.corner ? `a ${line.corner === "red" ? red.name : blue.name} un ${line.pct}${NBSP}%` : "a los dos a la par";
  const done = decided(fase);
  const sides = needleSides(v.casas.pRed, v.model.pRed);
  return (
    <div className="pr pr--mc">
      <p className="pred__h mc__h">
        <span className="lbl">Casas y modelo{about ? ` · ${about}` : ""}</span>
        {v.differ ? (
          <span className="mc__ne">
            <i aria-hidden="true">≠</i>No coinciden
          </span>
        ) : null}
      </p>
      <div
        className="mc__bar"
        role="img"
        aria-label={`Las casas dan ${who(v.casas)}; el modelo, ${who(v.model)}`}
      >
        <span className="mc__mid" aria-hidden="true"></span>
        <span className={`ndl ndl--c${sides.casas ? ` ${sides.casas}` : ""}`} style={{ left: needleLeft(v.casas.pRed) }} aria-hidden="true">
          <b>Casas</b>
        </span>
        <span className={`ndl ndl--m${sides.model ? ` ${sides.model}` : ""}`} style={{ left: needleLeft(v.model.pRed) }} aria-hidden="true">
          <b>Modelo</b>
        </span>
      </div>
      <p className="pred__n">
        <span>{displayLastName(red.name)}</span>
        <span>{displayLastName(blue.name)}</span>
      </p>
      <ul className="mc__l">
        <li>
          <i className="mc__k mc__k--c" aria-hidden="true"></i>
          <span>
            Las casas: <b>{pickWords(v.casas)}</b>
            {done ? <HitMark hit={v.casasHit} /> : null}
          </span>
        </li>
        <li>
          <i className="mc__k mc__k--m" aria-hidden="true"></i>
          <span>
            El modelo: <b>{pickWords(v.model)}</b>
            {done ? <HitMark hit={v.modelHit} /> : null}
          </span>
        </li>
      </ul>
      {why}
      {noteLine}
      <ComoCalculamos />
    </div>
  );
}

/**
 * The «.pr» cell under the player (amendment 5): «Favorito de las casas» with
 * the odds bar (SplitBar, from the odds without the margin, never the model)
 * and the verdict. A 50/50 line names nobody.
 *
 * [t6-4] With the model's FROZEN forecast (`model`, p for today's red corner)
 * and odds, «Casas y modelo» instead (ModelBar); behind the Pro switch, as in
 * the fight page: switched on, today's bar and the Pro notice. `why` (mejora 1)
 * goes under the bar, inside the cell: on the phone that is after the player.
 */
export function LivePrediction({
  fase,
  row,
  aside,
  note = null,
  model = null,
  why = null,
  proEnabled = PRO_GATE_ENABLED,
}: {
  fase: DuelPhase;
  /** The fight the bar is about (the focus; in the previa, whatever the page chooses). */
  row: LiveRow;
  /** What the bar is about, after «Favorito de las casas · ». Defaults from the phase. */
  aside?: string;
  /** A line under the bar (the previa's openerNoOddsNote). */
  note?: string | null;
  /** [t6-4] The model's frozen p for today's red corner; null without one. */
  model?: number | null;
  /** [t6-4] Mejora 1: «¿Por qué?» of the model, drawn under the bar. */
  why?: ReactNode;
  proEnabled?: boolean;
}) {
  const share = redShare(row);
  const red = displayLastName(row.bout.red.name);
  const blue = displayLastName(row.bout.blue.name);
  const about = aside ?? (fase === "entre" ? `combate ${row.position}` : fase === "terminado" ? "estelar" : null);
  const verdict = verdictOf(fase, row);
  const waitLine = waitLineOf(fase, row);
  const pick = row.pick;
  const noteLine = note ? <p className="pr__note">{note}</p> : null;
  const v = model == null ? null : modelVsCasas(row, model);
  if (v && !proEnabled) {
    return <ModelBar fase={fase} row={row} about={about} v={v} why={why} noteLine={noteLine} />;
  }
  // Pro on: the model's extra (its figure and its «why») is not sent; its notice says where it went.
  const hasWhy = why != null && why !== false;
  const whyShown = proEnabled ? null : why;
  const proNotice = (v || hasWhy) && proEnabled ? (
    <p className="pr__pro">
      <ProOnly enabled={proEnabled} />
    </p>
  ) : null;

  if (share == null || pick.kind === "none") {
    return (
      <div className="pr">
        <p className="pred__h">
          <span className="lbl">Favorito de las casas{about ? ` · ${about}` : ""}</span>
        </p>
        <p className="pr__none">
          Sin cuotas para {red} contra {blue}.
        </p>
        {whyShown}
        {noteLine}
        {proNotice}
      </div>
    );
  }

  return (
    <div className="pr">
      <div className="pred">
        <p className="pred__h">
          <span className="lbl">Favorito de las casas{about ? ` · ${about}` : ""}</span>
          <span className="lbl">{pick.kind === "fav" ? `${displayLastName(pick.name)} ${pick.pct}${NBSP}%` : "Sin favorito"}</span>
        </p>
        <SplitBar
          red={share}
          label={(r, b) => `Las casas de apuestas dan a ${row.bout.red.name} un ${r} % y a ${row.bout.blue.name} un ${b} %`}
        />
        <p className="pred__n">
          <span>{red}</span>
          <span>{blue}</span>
        </p>
      </div>
      {waitLine ? <p className="pr__wait">{waitLine}</p> : null}
      {verdict ? (
        <div className={`verdict verdict--${verdict.kind}`}>
          <span className="verdict__i">
            <VerdictIcon kind={verdict.kind} />
          </span>
          <p>
            <b>{verdict.title}</b>
            {verdict.text}
          </p>
        </div>
      ) : null}
      {whyShown}
      {noteLine}
      {proNotice}
    </div>
  );
}
