import type { ReactNode } from "react";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { ResultMark } from "@/components/broadcast/result-mark";
import { Rotulo } from "@/components/broadcast/rotulo";
import { FILM_DETAIL_ID } from "@/components/live/live-film";
import type { CardPick } from "@/lib/event-card";
import { EARLY_PRELIMS_NAME } from "@/lib/event-sections";
import { displayLastName } from "@/lib/fight-headline";
import { bucketWinMethod } from "@/lib/fighter-highlights";
import { formatMethod, formatWeightClass } from "@/lib/format";
import { methodOf } from "@/lib/live-judges";
import { buildLiveStatRows, type LiveFightStats } from "@/lib/live-stats";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import type { MirrorRow } from "@/lib/tale-tape";

// «COMBATE A COMBATE» (tanda 6b, piece B9; final/v2/directo.html, the data
// band under the «AHORA» block). What it holds depends on the page state:
// - combate / sellando / resultado: the fight's stats in mirror (MirrorTable
//   over buildLiveStatRows, ESPN's 9 rows) and, beside them, the film (B6's
//   LiveFilm, passed in as `film`, so this file does not pull the client
//   pieces of the film);
// - entre: the last result (.last) and the favourites of the slot still to
//   come (.picks);
// - terminado: the main event's result (.last) and what UFCStats confirms
//   tomorrow;
// - previa: the clearest favourites and how the night is followed;
// - sin: nothing (the idle view has its own blocks).
// The headline is the view's (buildLiveView writes it from the data): no text
// here is copied from the mock-up's fixed sentences of one night.
//
// Server only. It imports lib/format.ts: never import it from the header (the
// layout's JS budget). LiveNight (live-night.tsx) shares the helpers below.

// ── Shared with live-night.tsx ──────────────────────────────────────────────

export const lastName = (name: string) => displayLastName(name) || name;

const WORDS = [
  "ninguno",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
];

/** «cinco», «once»… up to fifteen in words, figures after that. */
export function numWord(n: number): string {
  return WORDS[n] ?? String(n);
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The slots' start times the page may pass (the event's own times). */
export type SlotTimes = {
  early_prelims?: Date | null;
  prelims?: Date | null;
  main?: Date | null;
};

export type Slot = keyof SlotTimes;

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** «19:00» in Madrid, or null with no valid time. */
export function hourOf(at: Date | null | undefined): string | null {
  return at && !Number.isNaN(at.getTime()) ? HOUR.format(at) : null;
}

/** A bout's slot; a bout with no segment is read as a prelim (never as the main card). */
export function slotOf(row: LiveRow): Slot {
  const s = row.bout.cardSegment;
  return s === "main" || s === "early_prelims" ? s : "prelims";
}

export const isEnded = (row: LiveRow) => row.state === "finished" || row.state === "sealing";

/** Running order: position 1 opens the night. */
export const inRunningOrder = (rows: LiveRow[]) => [...rows].sort((a, b) => a.position - b.position);

/**
 * The method in Spanish, with its detail [e-metodos]: formatMethod reads the
 * database's codes («SUB - Heel Hook» → «Sumisión (llave de talón)»). Only a
 * free-form text it leaves untranslated falls back to the KO/submission
 * buckets of the win-method count (bucketWinMethod).
 */
export function methodText(method: string): string {
  const text = formatMethod(method);
  if (text !== method.trim()) return text;
  const bucket = bucketWinMethod(method);
  if (bucket === "ko") return "KO/TKO";
  if (bucket === "submission") return "Sumisión";
  return text;
}

/** «decisión unánime», «KO/TKO», «sumisión» (in a sentence), or null with no method. */
export function methodWords(method: string | null): string | null {
  const text = method?.trim() ? methodText(method) : null;
  if (!text || text === "—") return null;
  return /^[A-ZÁÉÍÓÚ]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

const CHECK = "M20 6.5 9.5 17 4 11.5";
const CROSS = "M17 7 7 17M7 7l10 10";

/** ✓ / ✗ as a drawn shape (never colour alone). */
export function Tick({ ok }: { ok: boolean }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ok ? CHECK : CROSS} />
    </svg>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

const pct = (n: number) => `${n} %`;

/** Who the bookmakers back, or why nobody: an even line names nobody. */
function pickWords(pick: CardPick): string {
  if (pick.kind === "none") return "Sin cuotas";
  if (pick.kind === "even") return "Sin favorito";
  return `${lastName(pick.name)} ${pct(pick.pct)}`;
}

/** «✓ Favorito / ✗ Sorpresa · Apellido NN %» once decided (the bookmakers, never the model). */
function HitMark({ pick }: { pick: CardPick }) {
  if (pick.kind !== "fav" || pick.hit == null) return <span>{pickWords(pick)}</span>;
  return (
    <span className={pick.hit ? "hit hit--ok" : "hit hit--ko"}>
      <Tick ok={pick.hit} />
      {pick.hit ? "Favorito" : "Sorpresa"}
      <small>{pickWords(pick)}</small>
    </span>
  );
}

function BlockHead({ title, note, id }: { title: string; note?: ReactNode; id?: string }) {
  return (
    <div className="blk-h" id={id}>
      <h3>{title}</h3>
      {note ? <p>{note}</p> : null}
    </div>
  );
}

/** «Decisión unánime · R3 · 5:00», from the data. */
function resultWords(row: LiveRow): string {
  const { bout, outcome } = row;
  const method = methodOf(row);
  const how = outcome === "draw" ? "Empate" : outcome === "nc" ? "Sin resultado" : method?.trim() ? methodText(method) : null;
  return [how, bout.endRound != null ? `R${bout.endRound}` : null, bout.endTime].filter(Boolean).join(" · ");
}

/**
 * One finished fight: V winner «a» loser, «Finalizada», how and the bookmakers' mark.
 * 5-dic (the owner, «Hace 20 min» and still «PROVISIONAL»): that plate meant «until UFCStats,
 * tomorrow» and nothing on the night ever lifts it, so it read as a result still pending. A row
 * with an outcome is already ESPN's Final (the live loop writes the winner only then): «Finalizada»,
 * as the rows of «Resultados». «Provisional hasta UFCStats» stays in the terminado block's note.
 * The base CAN tell a UFCStats-confirmed fight apart with no new column: only the UFCStats loaders
 * (backfill_results & co.) write fight_stats rows and fights.referee, and the live ESPN loop writes
 * neither (6-dic: every card since 15-oct has them on all its fights, the 1105's ESPN-only result
 * on none). A plate keyed on `exists (select 1 from fight_stats s where s.fight_id = f.id)` is the
 * owner's call, not taken here.
 */
function LastResult({ row }: { row: LiveRow }) {
  const { bout, outcome } = row;
  let names: ReactNode;
  if (outcome === "red" || outcome === "blue") {
    const w = outcome === "red" ? bout.red : bout.blue;
    const l = outcome === "red" ? bout.blue : bout.red;
    names = (
      <>
        <ResultMark result="win" label="Gana" />
        {w.name} <span className="lo">a {l.name}</span>
      </>
    );
  } else {
    names = (
      <>
        {outcome === "draw" || outcome === "nc" ? <ResultMark result={outcome} /> : null}
        {bout.red.name} <span className="lo">y {bout.blue.name}</span>
      </>
    );
  }
  const how = outcome != null ? resultWords(row) : "Sin ganador aún";
  return (
    <div className="last">
      <p className="last__n">{names}</p>
      <span className={outcome != null ? "plate" : "plate plate--dim"}>Finalizada</span>
      <p className="last__m">
        <span>{how || "—"}</span>
        <HitMark pick={row.pick} />
      </p>
    </div>
  );
}

function Picks({ rows }: { rows: LiveRow[] }) {
  return (
    <ul className="picks">
      {rows.map((row) => (
        <li key={row.bout.fightId}>
          <span>
            <b>
              {row.bout.red.name} vs. {row.bout.blue.name}
            </b>
            <small>
              Combate {row.position} de {row.total} · {formatWeightClass(row.bout.weightClass)}
            </small>
          </span>
          <span className="num num-m">{pickWords(row.pick)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The fight the «entre» band reports: the finished one ESPN closed last; a
 * later fight in the running order with no end time beats an earlier timed
 * one (nothing says it is older), as lastEndedRow in lib/live-view.ts.
 */
function lastFinished(rows: LiveRow[]): LiveRow | null {
  const done = inRunningOrder(rows).filter((r) => r.state === "finished");
  if (done.length === 0) return null;
  const byOrder = done[done.length - 1];
  const timed = done.filter((r) => r.endedAt != null);
  if (timed.length === 0) return byOrder;
  const latest = timed.reduce((a, b) => (b.endedAt!.getTime() >= a.endedAt!.getTime() ? b : a));
  return byOrder.endedAt == null && byOrder.position > latest.position ? byOrder : latest;
}

/**
 * How long ago that fight ended, from its endedAt and the page's clock: by
 * D9b «entre» with a winner only comes ≥ 3 min after it (≈ 5), and can be an hour
 * later before the main card, so nothing fixed. No clock, no end time or a
 * clock behind it → a neutral note.
 */
function endedAgo(row: LiveRow, now: Date | undefined): string {
  const ms = now && row.endedAt ? now.getTime() - row.endedAt.getTime() : Number.NaN;
  if (!Number.isFinite(ms) || ms < 0) return "El último que acabó";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "Hace menos de un minuto";
  if (min >= 60) return "Hace más de una hora";
  return `Hace ${min} min`;
}

/** A fight of the slot is over, sealing or confirmed on by ESPN: the slot is under way. */
const hasStarted = (row: LiveRow) => isEnded(row) || (row.state === "live" && row.confirmed);

const SLOT_NAME: Record<Slot, string> = {
  main: "en el estelar",
  prelims: "en las preliminares",
  early_prelims: `en las ${EARLY_PRELIMS_NAME}`,
};

/** The stats in mirror: ESPN's 9 rows, the corners' surnames on top. */
function Stats({ row, stats }: { row: LiveRow; stats: LiveFightStats | null }) {
  const { red, blue } = row.bout;
  const r = red.id != null ? (stats?.byFighter[String(red.id)] ?? null) : null;
  const b = blue.id != null ? (stats?.byFighter[String(blue.id)] ?? null) : null;
  const rows: MirrorRow[] = buildLiveStatRows(r, b).map((s) => ({ key: s.label, ...s }));
  return (
    <>
      <BlockHead title="Estadísticas" note="De ESPN, provisionales: a veces las corrige a la baja" />
      {rows.length === 0 ? (
        // buildLiveStatRows drops a row with no figure in either corner.
        <p className="datos__nota">ESPN todavía no ha dado cifras de este combate.</p>
      ) : (
        <MirrorTable
        rows={rows}
        redName={lastName(red.name)}
        blueName={lastName(blue.name)}
        column="Esquina"
          label={`Estadísticas de ESPN: ${red.name} contra ${blue.name}`}
        />
      )}
    </>
  );
}

function FilmColumn({ row, film }: { row: LiveRow; film: ReactNode }) {
  const { red, blue } = row.bout;
  return (
    <>
      {/* The target of the phone strip's «Leyenda y detalle, más abajo ↓»
          (LiveFilm part="strip"): the block's own heading, then its legend. */}
      <BlockHead
        id={FILM_DETAIL_ID}
        title="La película"
        note={`Muestras reales de ESPN · ${lastName(red.name)} vs. ${lastName(blue.name)}, combate ${row.position} de esta noche`}
      />
      {film ?? <p className="datos__nota">Todavía no hay muestras de ESPN de este combate.</p>}
    </>
  );
}

function Headline({ view }: { view: LiveView }) {
  const { lead, strong, strongCorner, tail, small } = view.headline;
  return (
    <h3 className="titular">
      {lead}
      {strong ? (
        <>
          {" "}
          <b className={strongCorner === "blue" ? "t-blue" : undefined}>{strong}</b>
        </>
      ) : null}
      {/* [t6-4] Mejora 4: «… <b>83 a 15</b> en golpes» */}
      {tail ? ` ${tail}` : null}
      {small ? <small>{small}</small> : null}
    </h3>
  );
}

// ── The band ────────────────────────────────────────────────────────────────

export function LiveStatsBand({
  view,
  film,
  stats = null,
  slots,
  now,
}: {
  view: LiveView;
  /** B6's <LiveFilm> for the fight in focus, or null with no samples. */
  film: ReactNode;
  /** live_fight_stats of the fight in focus (snapshot.liveStats.get(focus.fightId)). */
  stats?: LiveFightStats | null;
  /** The slots' start times, for «… desde las 19:00». */
  slots?: SlotTimes;
  /** The page's clock (the snapshot's now), for «Hace 20 min»; without it a neutral note. */
  now?: Date;
}) {
  const { state, focus } = view;
  if (state === "sin") return null;

  let meta: ReactNode;
  let a: ReactNode = null;
  let b: ReactNode = null;

  if ((state === "combate" || state === "sellando" || state === "resultado") && focus) {
    meta = (
      <>
        <b>
          {focus.bout.red.name} vs. {focus.bout.blue.name}
        </b>{" "}
        · {formatWeightClass(focus.bout.weightClass)}
      </>
    );
    a = <Stats row={focus} stats={stats} />;
    b = <FilmColumn row={focus} film={film} />;
  } else if (state === "entre") {
    meta = "Mientras salen al octágono";
    const done = lastFinished(view.rows);
    if (done) {
      a = (
        <>
          <BlockHead title="Último resultado" note={endedAgo(done, now)} />
          <LastResult row={done} />
        </>
      );
    }
    const slot: Slot = focus ? slotOf(focus) : "main";
    const inSlot = view.rows.filter((r) => slotOf(r) === slot);
    const coming = inRunningOrder(inSlot).filter((r) => !isEnded(r));
    if (coming.length > 0) {
      // «desde las 19:00» only before the slot opens: once under way it is
      // not when the fights still to come start.
      const at = inSlot.some(hasStarted) ? null : hourOf(slots?.[slot]);
      const n = coming.length;
      b = (
        <>
          <BlockHead
            title={`Los favoritos, ${SLOT_NAME[slot]}`}
            note={`${capital(n === 1 ? "un" : numWord(n))} combate${n === 1 ? "" : "s"}${at ? ` desde las ${at}` : ""}`}
          />
          <Picks rows={coming} />
        </>
      );
    }
  } else if (state === "terminado") {
    meta = "El estelar";
    if (focus) {
      a = (
        <>
          <BlockHead title="Resultado del estelar" note="Provisional hasta UFCStats" />
          <LastResult row={focus} />
        </>
      );
    }
    b = (
      <>
        <BlockHead title="Después de la velada" />
        <p className="datos__nota">
          Mañana UFCStats confirma los resultados y la película de cada combate queda
          en su ficha.
        </p>
      </>
    );
  } else {
    // previa (and a live page with nothing in focus yet).
    meta = "Antes de empezar";
    const favs = inRunningOrder(view.rows)
      .filter((r) => !isEnded(r) && r.pick.kind === "fav")
      .sort((x, y) => (y.pick.kind === "fav" ? y.pick.pct : 0) - (x.pick.kind === "fav" ? x.pick.pct : 0))
      .slice(0, 4);
    if (favs.length > 0) {
      const title =
        favs.length === 1 ? "El favorito más claro" : `Los ${numWord(favs.length)} favoritos más claros`;
      a = (
        <>
          <BlockHead title={title} note="Según las cuotas a la hora del cartel" />
          <Picks rows={favs} />
        </>
      );
    }
    b = (
      <>
        <BlockHead title="Cómo se sigue esta noche" />
        <p className="datos__nota">
          Los datos llegan de ESPN en pasadas cada 20 segundos y no van a la par de la emisión: la tele puede ir
          varios minutos por delante o por detrás. Cada resultado es <b>provisional</b> hasta que UFCStats lo
          confirma al día siguiente.
        </p>
      </>
    );
  }

  return (
    <section className="band datos" aria-labelledby="dat-t">
      <div className="wrap">
        <Rotulo title="Combate a combate" id="dat-t" meta={meta} />
        <Headline view={view} />
        <div className="datos__g">
          <div className="datos__a">{a}</div>
          <div className="datos__b">{b}</div>
        </div>
      </div>
    </section>
  );
}
