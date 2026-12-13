import Link from "next/link";
import type { ReactNode } from "react";

import { ResultMark } from "@/components/broadcast/result-mark";
import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { JudgesBoard } from "@/components/live/judges-board";
import { LIVE_ROW_LAYOUT } from "@/components/live/live-row-layout";
import type { CardPick } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { countryNameEs } from "@/lib/flags";
import { formatMethod, formatRecord, formatWeightClass } from "@/lib/format";
import { liveClock, liveClockLine, pauseLine } from "@/lib/live-clock";
import { methodOf } from "@/lib/live-judges";
import { rowModelMark, type RowModelMark } from "@/lib/live-model";
import type { LiveRow } from "@/lib/live-view-types";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import type { EventBoutFighter } from "@/lib/types";

// ONE ROW of the card on /en-vivo (tanda 6b, piece B7; final/v2/directo.html,
// the `.fr--*` rows of «Resultados»). A row of its own (D2), so the home page,
// /eventos and /ufc-hoy keep theirs:
// - the state column (150 px): Finalizada / En curso / Esperando / A
//   continuación / Por empezar, with its second line;
// - the corner marks ● / ◆ while the fight is not over, V / D once it is
//   (shape + letter + a word for screen readers, never colour alone), both in
//   the same fixed slot (.fr__mk), so every row's face and name line up;
// - a face in EVERY row (40 px, 36 at ≤ 480: D6; no photo → silhouette), the
//   loser's in grey (a static filter, directo-fila.css) and the winner's with
//   the ink rule;
// - «EMPATE» / «SIN RESULTADO» with no V/D (boutOutcome, in the row);
// - the bookmakers' favourite (cardPick: never the model). An even line names
//   nobody and never prints «50/50».
// The whole row is one link to the fight, with no fold (D3), and keeps
// data-testid="bout-row" (amendment 9: the e2e wait for it).
//
// It is drawn on the server; it imports lib/format.ts, so the header must never
// import it (the layout's JS budget).

/** The row's class: one per state. */
type RowKind = "fin" | "live" | "seal" | "next" | "pend";

function rowKind(row: LiveRow): RowKind {
  switch (row.state) {
    case "finished":
      return "fin";
    // Amendment 2: only a fight ESPN confirms as on is «En curso»; one deduced
    // from the running order is the next one, as the page says («entre»).
    case "live":
      return row.confirmed ? "live" : "next";
    case "sealing":
      return "seal";
    case "next":
      return "next";
    default:
      return "pend";
  }
}

function lastName(name: string): string {
  return displayLastName(name) || name;
}

function decimal(odds: number): string {
  return odds.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function division(weightClass: string | null): string {
  return formatWeightClass(weightClass).replace(/^Peso /, "");
}

function StateColumn({ row, kind, round }: { row: LiveRow; kind: RowKind; round: number | null }) {
  const place = `Combate ${row.position} de ${row.total}`;
  let plate: React.ReactNode;
  let line: string;
  if (kind === "fin") {
    if (row.outcome == null) {
      // D8: sealed for SEALING_MAX_MS and still no winner. In grey, and it
      // says so: «Finalizada» + «Sin ganador aún».
      plate = <span className="plate plate--dim">Finalizada</span>;
      line = "Sin ganador aún";
    } else {
      plate = <span className="plate">Finalizada</span>;
      line = "Provisional";
    }
  } else if (kind === "live" && row.pause) {
    // [n-20] stopped by a foul: on, and not fighting.
    plate = (
      <span className="plate plate--tally">
        <i className="pz" aria-hidden="true" />
        Parado
      </span>
    );
    line = pauseLine(row.pause) ?? place;
  } else if (kind === "live") {
    plate = (
      <span className="plate plate--tally">
        <span className="dot" aria-hidden="true" />
        En curso
      </span>
    );
    // [b-quedan-filas] + [b-descanso] 7-dic: the scoreboard's words, from the same function
    // («Asalto 2 · quedan 3:01», «Asalto 1 · Descanso»), never ESPN's bare «-».
    // Codex c5: with no clock, only the break reads like the head (End R1 + null clock
    // is «Descanso»); anything else keeps «Combate N de M».
    const clock = liveClock(round, row.clock, row.status ?? null, null, row.stopped);
    line = row.clock || clock.rest ? (liveClockLine(clock) ?? place) : place;
  } else if (kind === "seal") {
    // [b-sellando-corta] 7-dic: «Esperando», the duel's «Esperando al ganador» cut short.
    plate = <span className="plate plate--line">Esperando</span>;
    // [b-jueces]: at the end of the last round, ESPN's «Fin R3», not a «Final» it has not given.
    const wait = row.lastRound ?? null;
    line = wait ? `Fin R${wait.round} · ${wait.judges ? "a los jueces" : "sin ganador aún"}` : "Final · sin ganador aún";
  } else if (kind === "next") {
    plate = <span className="plate">A continuación</span>;
    line = place;
  } else {
    plate = <span className="plate plate--dim">Por empezar</span>;
    line = place;
  }
  return (
    <span className={LIVE_ROW_LAYOUT.state}>
      {plate}
      {line}
    </span>
  );
}

/** FighterHeadshot's frame undone, so the face fills .fr__av (see Corner). */
const FACE_BOX = "size-full rounded-none border-0 border-transparent bg-transparent";
/** The mock-up's crop of the face: the head, a little below the top. */
const FACE_IMG = "object-[50%_12%]";

function Corner({
  row,
  fighter,
  side,
  finished,
}: {
  row: LiveRow;
  fighter: EventBoutFighter;
  side: "r" | "b";
  finished: boolean;
}) {
  const { outcome } = row;
  const won = finished && (outcome === "red" || outcome === "blue") ? (outcome === "red") === (side === "r") : null;
  const cls = [LIVE_ROW_LAYOUT.corner[side], won === true ? "win" : won === false ? "lose" : null]
    .filter(Boolean)
    .join(" ");
  let mark: React.ReactNode;
  if (won != null) {
    mark = <ResultMark result={won ? "win" : "loss"} label={won ? "Gana" : "Pierde"} role="img" />;
  } else if (finished && (outcome === "draw" || outcome === "nc")) {
    mark = <ResultMark result={outcome} role="img" />;
  } else {
    mark = <span className={`mk mk--${side}`} role="img" aria-label={side === "r" ? "Esquina roja" : "Esquina azul"} />;
  }
  return (
    <span className={cls}>
      {/* The dot and the V/D box differ in width (~9 against ~25 px): one fixed slot for both, or the
          face and the name of a «Por empezar» row slide ~15 px from a «Finalizada» one (5-dic). */}
      <span className={LIVE_ROW_LAYOUT.mark}>{mark}</span>
      {/* Decoration, as the mock-up's face(): the name follows, so the link
          must not read «Foto de X» before each name. */}
      <span className={LIVE_ROW_LAYOUT.face} aria-hidden="true">
        <FighterHeadshot
          name={fighter.name}
          headshotUrl={fighter.headshotUrl}
          division={row.bout.weightClass}
          size="sm"
          sizes="64px"
          quality="base"
          // 🪤 directo-fila.css lives in @layer components and Tailwind's
          // utilities (size-12, rounded-md, border, bg-muted, object-top) beat
          // it whatever the specificity: the frame is undone here (twMerge
          // replaces them), so the face fills its 40/36 px box and the box's
          // inset rule (ink / corner colour) shows.
          className={FACE_BOX}
          imageClassName={FACE_IMG}
        />
      </span>
      <span className={LIVE_ROW_LAYOUT.name}>
        {fighter.name}
        {/* banderas (6-dic): flag · country · record, banderas.html §3.2 (the «·» off on the phone) */}
        {countryNameEs(fighter.nationality) ? (
          <small>
            <Pais nationality={fighter.nationality} />
            <span className="fr__dot" aria-hidden="true">
              ·
            </span>
            <span>{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</span>
          </small>
        ) : (
          <small>{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</small>
        )}
      </span>
    </span>
  );
}

const CHECK = "M20 6.5 9.5 17 4 11.5";
const CROSS = "M17 7 7 17M7 7l10 10";

/**
 * [t6-4] Mejora 2, option 3: the model's mark, only when its frozen pick and
 * the bookmakers' favourite are different fighters. «≠ Modelo: X» before a
 * winner; «✓ Acertó el modelo» / «✗ Falló el modelo» once there is one.
 */
function ModelMark({ mark, title }: { mark: RowModelMark; title: string | undefined }) {
  const [icon, words] =
    mark.kind === "differ" ? ["≠", `Modelo: ${mark.name}`] : mark.kind === "hit" ? ["✓", "Acertó el modelo"] : ["✗", "Falló el modelo"];
  return (
    <span className="fr__mm" title={title}>
      <i className={`fr__mm-i fr__mm-i--${mark.kind}`} aria-hidden="true">
        {icon}
      </i>
      {words}
    </span>
  );
}

function Pick({ pick, model = null }: { pick: CardPick; model?: ReactNode }) {
  if (pick.kind === "none") return <span className={LIVE_ROW_LAYOUT.pick}>Sin cuotas</span>;
  if (pick.kind === "even") {
    return (
      <span className={LIVE_ROW_LAYOUT.pick} title="Favorito de las casas: ninguno, cuotas igualadas">
        Sin favorito
      </span>
    );
  }
  const title = `Favorito de las casas: ${pick.name} · cuota ${decimal(pick.odds)}`;
  const who = `${lastName(pick.name)} ${pick.pct} %`;
  if (pick.hit == null) {
    return (
      <span className={LIVE_ROW_LAYOUT.pick} title={model ? undefined : title}>
        {model ? <span title={title}>Favorito: <b>{who}</b></span> : <>Favorito: <b>{who}</b></>}
        {model}
      </span>
    );
  }
  return (
    <span className={LIVE_ROW_LAYOUT.pick}>
      <span className={pick.hit ? "hit hit--ok" : "hit hit--ko"} title={title}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={pick.hit ? CHECK : CROSS} />
        </svg>
        {pick.hit ? "Favorito" : "Sorpresa"}
        <small>{who}</small>
      </span>
      {model}
    </span>
  );
}

function Info({ row, kind, model }: { row: LiveRow; kind: RowKind; model: ReactNode }) {
  const { bout, outcome } = row;
  const weight = division(bout.weightClass);
  if (kind === "fin" && outcome != null) {
    const method = methodOf(row);
    const verdict = outcome === "draw" ? "EMPATE" : outcome === "nc" ? "SIN RESULTADO" : method ? formatMethod(method) : "—";
    const time = [bout.endRound ? `R${bout.endRound}` : null, bout.endTime].filter(Boolean).join(" · ");
    if (row.judges) {
      return (
        <span className={LIVE_ROW_LAYOUT.info}>
          <span className={`${LIVE_ROW_LAYOUT.method} fr__m--jb`}>
            <span>
              {verdict}{"\u00a0"} <b className="jb__t">{time}</b>
            </span>
            <JudgesBoard bout={bout} judges={row.judges} at="row" />
            <small>{weight}</small>
          </span>
          <Pick pick={row.pick} model={model} />
        </span>
      );
    }
    return (
      <span className={LIVE_ROW_LAYOUT.info}>
        <span className={LIVE_ROW_LAYOUT.method}>
          {verdict}
          <small>{weight}</small>
        </span>
        <span className={LIVE_ROW_LAYOUT.time}>{time || "—"}</span>
        <Pick pick={row.pick} model={model} />
      </span>
    );
  }
  const segment = bout.cardSegment == null ? null : bout.cardSegment === "main" ? "Estelar" : "Preliminar";
  return (
    <span className={LIVE_ROW_LAYOUT.info}>
      <span className={LIVE_ROW_LAYOUT.method}>
        {weight}
        {segment ? <small>{segment}</small> : null}
      </span>
      <span className={`${LIVE_ROW_LAYOUT.time} fr__t--0`} aria-hidden="true">
        —
      </span>
      <Pick pick={row.pick} model={model} />
    </span>
  );
}

export function LiveBoutRow({
  row,
  round = null,
  model = null,
  proEnabled = PRO_GATE_ENABLED,
}: {
  row: LiveRow;
  /** The round ESPN says is on (live_fight_stats.period), for «Asalto N · m:ss». */
  round?: number | null;
  /** [t6-4] The model's frozen p for today's red corner; null without one. */
  model?: number | null;
  /** [t6-4] The Pro switch (lib/pro.ts): on, the model's mark is not sent at all. */
  proEnabled?: boolean;
}) {
  const kind = rowKind(row);
  const finished = kind === "fin";
  const { bout } = row;
  // A row closed with no winner yet (D8) is still «before the winner».
  const mark = proEnabled ? null : rowModelMark({ bout, outcome: finished ? row.outcome : null }, model);
  const backed = (corner: "red" | "blue") => (corner === "red" ? bout.red.name : bout.blue.name);
  const markTitle =
    mark && row.pick.kind === "fav"
      ? `El modelo va con ${backed(row.pick.corner === "red" ? "blue" : "red")} y las casas con ${row.pick.name}`
      : undefined;
  const modelMark = mark ? <ModelMark mark={mark} title={markTitle} /> : null;
  return (
    <li data-fight={bout.fightId}>
      <Link
        href={`/fights/${bout.fightId}`}
        className={`${LIVE_ROW_LAYOUT.row} fr--${kind}`}
        data-testid="bout-row"
        data-outcome={finished ? (row.outcome ?? "pending") : undefined}
      >
        <StateColumn row={row} kind={kind} round={round} />
        <Corner row={row} fighter={bout.red} side="r" finished={finished} />
        <span className={LIVE_ROW_LAYOUT.vs}>vs</span>
        <Corner row={row} fighter={bout.blue} side="b" finished={finished} />
        <Info row={row} kind={kind} model={modelMark} />
      </Link>
    </li>
  );
}
