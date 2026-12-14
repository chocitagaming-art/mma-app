"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ComoCalculamos } from "@/components/como-calculamos";
import { Rotulo } from "@/components/broadcast/rotulo";
import {
  PORRA_PREFIX,
  isPorraClosed,
  parsePorra,
  pickCorner,
  porraResult,
  porraSyncKey,
  porraTally,
  porraText,
  porraVerdict,
  readPorraRaw,
  withModelNow,
  withPick,
  writePorra,
  type PorraBout,
  type PorraBoutIds,
  type PorraCorner,
  type PorraResult,
  type PorraResultBout,
  type PorraState,
} from "@/lib/porra";

// [d-20] «¿Quién gana? Tú contra el modelo» (maqueta-envivo, Friday pane, «Fase
// 2»), and its result on Sunday. A client island: the picks live in this
// browser only (lib/porra.ts: localStorage, no account, no server).
//
// 🪤 Hydration: the server and the first client render are the SAME (the
// empty porra, and «open» or «closed» as the server's clock said): the stored
// picks and the visitor's clock come in through useSyncExternalStore, whose
// server snapshot is that empty state. So nothing mismatches, and Sunday's
// band, which needs the picks to say anything, renders nothing on the server.
//
// 🪤 Live region (amendment 10: the page's p.sr is the one that speaks on its
// own): the visible score is NOT a live region, because it changes with no
// click (the stored picks arriving after hydration, the closing timer, another
// tab). The porra speaks through its own visually hidden line, empty on the
// server and on hydration and filled ONLY from the click handler: it answers
// the visitor's own pick and nothing else.
//
// The stored model picks follow the favourite the board shows while the porra
// is open (withModelNow, in an effect), so Friday's line and Sunday's result
// compare against the same pick. 🪤 That effect is keyed by porraSyncKey (this
// tab's own card data), NOT by the stored state: keyed by the state, two tabs
// holding different favourites (one loaded before the frozen forecast) wrote
// theirs back on each other's storage event, for ever (Codex review, d-20).
// So a tab writes only on the visitor's own pick and when ITS card data
// change (load, a refresh); another tab's write is only read.
//
// Display strings come from the server (lib/live-porra.ts). Behind Pro only
// the model's favourite is here, never a % (lib/pro.ts).

// ── The store: localStorage, with a memory fallback when it throws ──────────

const listeners = new Set<() => void>();
/** What could not be saved (Safari private mode, quota): kept for this tab only. */
const memory = new Map<number, string>();

function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function subscribeStore(cb: () => void): () => void {
  listeners.add(cb);
  // Another tab of the same visitor picking: this one follows.
  const onStorage = (e: StorageEvent) => {
    if (e.key == null || e.key.startsWith(PORRA_PREFIX)) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function savePorra(eventId: number, state: PorraState) {
  if (writePorra(localStore(), eventId, state)) memory.delete(eventId);
  else memory.set(eventId, JSON.stringify(state));
  for (const l of listeners) l();
}

const serverRaw = () => null;

const currentRaw = (eventId: number) => memory.get(eventId) ?? readPorraRaw(localStore(), eventId);

function usePorra(eventId: number, bouts: readonly PorraBoutIds[]): PorraState {
  // A string snapshot: compared by value, so an unchanged storage never re-renders.
  const raw = useSyncExternalStore(
    subscribeStore,
    () => currentRaw(eventId),
    serverRaw,
  );
  // A stored v1 porra (corners only) is migrated with this card (lib/porra.ts parsePorra).
  return useMemo(() => parsePorra(raw, bouts), [raw, bouts]);
}

/** Closed by the visitor's clock at the deadline; the server's answer until hydrated. */
function usePorraClosed(closesAt: string | null, closedAtRender: boolean): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const at = closesAt ? Date.parse(closesAt) : NaN;
      const left = at - Date.now();
      // setTimeout's ceiling is ~24.8 days; a night further away is re-read on the next visit.
      const timer = Number.isFinite(left) && left > 0 && left < 2 ** 31 - 1 ? window.setTimeout(cb, left + 250) : null;
      // A tab left asleep in the background wakes up after the start: look again.
      document.addEventListener("visibilitychange", cb);
      return () => {
        if (timer != null) window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", cb);
      };
    },
    [closesAt],
  );
  return useSyncExternalStore(
    subscribe,
    () => isPorraClosed(Date.now(), closesAt),
    () => closedAtRender,
  );
}

// ── Friday: the porra ───────────────────────────────────────────────────────

function modelLine(b: PorraBout): string | null {
  if (b.model === "red") return `Modelo: ${b.red}`;
  if (b.model === "blue") return `Modelo: ${b.blue}`;
  if (b.model === "even") return "Modelo: a la par";
  return null;
}

type Deadline = { closesAt: string; text: string };

export function LivePorra({
  eventId,
  bouts,
  deadline,
  closedAtRender,
}: {
  eventId: number;
  /** The card in order, main event first (lib/live-porra.ts porraBouts). */
  bouts: PorraBout[];
  /** When the picks close, in Spain's time; null with no time (they never close by the clock). */
  deadline: Deadline | null;
  /** Closed by the server's clock: the first render on both sides. */
  closedAtRender: boolean;
}) {
  const state = usePorra(eventId, bouts);
  const closed = usePorraClosed(deadline?.closesAt ?? null, closedAtRender);
  // What the hidden live line says: only ever set from the click below.
  const [said, setSaid] = useState("");
  // While open, the stored model picks follow the favourite shown now (nothing is
  // written when they already do). Only when THIS tab's card data change: see the
  // header (no write in reaction to another tab's write).
  // The stored state is NOT a dependency, and a new array with the same content
  // (a refresh with the same data) is skipped by its key.
  const synced = useRef<string | null>(null);
  useEffect(() => {
    const key = porraSyncKey(eventId, bouts, closed);
    if (closed || synced.current === key) return;
    synced.current = key;
    const fresh = withModelNow(parsePorra(currentRaw(eventId), bouts), bouts);
    if (fresh) savePorra(eventId, fresh);
  }, [bouts, closed, eventId]);
  const choose = (b: PorraBout, corner: PorraCorner) => {
    if (isPorraClosed(Date.now(), deadline?.closesAt ?? null)) return;
    const modelNow = b.model === "red" || b.model === "blue" ? b.model : null;
    // The latest stored state (another tab may have picked since this render).
    const next = withPick(parsePorra(currentRaw(eventId), bouts), b, corner, modelNow);
    savePorra(eventId, next);
    setSaid(porraAnnouncement(next, bouts));
  };
  return <PorraBoard bouts={bouts} deadline={deadline} state={state} closed={closed} onPick={choose} announcement={said} />;
}

/** What the hidden live line says after a pick: the count and the line under it. */
export function porraAnnouncement(state: PorraState, bouts: readonly PorraBout[]): string {
  const t = porraTally(state, bouts);
  return `${t.picked} de ${t.total}. ${porraText(t, false)}`;
}

/** The porra as drawn, from a given state (pure: the render tests draw it with picks). */
export function PorraBoard({
  bouts,
  deadline,
  state,
  closed,
  onPick,
  announcement = "",
}: {
  bouts: PorraBout[];
  deadline: Deadline | null;
  state: PorraState;
  closed: boolean;
  onPick?: (b: PorraBout, corner: PorraCorner) => void;
  /** The hidden live line: empty until the visitor picks (LivePorra fills it from the click). */
  announcement?: string;
}) {
  if (bouts.length === 0) return null;
  const tally = porraTally(state, bouts);
  const choose = (b: PorraBout, corner: PorraCorner) => {
    if (!closed) onPick?.(b, corner);
  };
  return (
    <JaulaBand className="sala-porra" labelledBy="porra-t">
      <Rotulo
        major
        id="porra-t"
        title="¿Quién gana?"
        meta={
          <>
            <b>Tú contra el modelo</b>
            {deadline ? (closed ? " · cerrada" : ` · elige antes de ${deadline.text}`) : null}
          </>
        }
      />
      <div className="sala__pscore">
        <span className="num">
          {tally.picked} / {tally.total}
        </span>
        <p>{porraText(tally, closed)}</p>
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <div className="sala__porra">
        {bouts.map((b) => {
          const pick = pickCorner(state.picks[String(b.fightId)], b);
          const model = modelLine(b);
          return (
            <div
              key={b.fightId}
              className={b.main ? "sala__pq sala__pq--main" : "sala__pq"}
              role="group"
              aria-label={`${b.red} contra ${b.blue}`}
              data-fight={b.fightId}
            >
              <button type="button" className="r" aria-pressed={pick === "red"} disabled={closed} onClick={() => choose(b, "red")}>
                {b.red}
              </button>
              <span className="mid">
                {b.label ? <em>{b.label}</em> : null}
                {model}
              </span>
              <button type="button" className="b" aria-pressed={pick === "blue"} disabled={closed} onClick={() => choose(b, "blue")}>
                {b.blue}
              </button>
            </div>
          );
        })}
      </div>
      {/* [p-5] Only when some pair says whom the model backs («Modelo: X» or «a la par»). */}
      {bouts.some((b) => b.model) ? <ComoCalculamos /> : null}
    </JaulaBand>
  );
}

// ── Sunday: who got more right ──────────────────────────────────────────────

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function LivePorraResult({
  eventId,
  eventName,
  bouts,
}: {
  eventId: number;
  eventName: string;
  /** The last night's fights with their results (lib/live-porra.ts porraResultBouts). */
  bouts: PorraResultBout[];
}) {
  const state = usePorra(eventId, bouts);
  // No picks for this night (or not hydrated yet): nothing at all, never an empty box.
  return <PorraResultView eventName={eventName} result={porraResult(state, bouts)} />;
}

/** Sunday's band as drawn, from a given result (pure: the render tests draw it). Null → nothing. */
export function PorraResultView({ eventName, result }: { eventName: string; result: PorraResult | null }) {
  if (!result) return null;
  const { you, model, excluded, against } = result;
  const verdict = porraVerdict(result);
  const noModel = you.n - model.n;
  return (
    <section className="band sala-porra-res" aria-labelledby="porra-res-t">
      <div className="wrap">
        <Rotulo
          id="porra-res-t"
          title="Tu porra"
          meta={
            <>
              <b>Tú contra el modelo</b> · {eventName}
            </>
          }
        />
        {/* Every picked fight ended in a draw or a no contest: no score at all, only the note below says why. */}
        {you.n === 0 && excluded > 0 ? null : (
        <div className="sala__pscore">
          {you.n > 0 ? (
            <p className="sala__pres">
              Tú{" "}
              <b>
                {you.ok} de {you.n}
              </b>
              {model.n > 0 ? (
                <>
                  {" "}
                  · el modelo{" "}
                  <b>
                    {model.ok} de {model.n}
                  </b>
                </>
              ) : null}
            </p>
          ) : (
            <p>Aún no hay ganador en los combates que elegiste.</p>
          )}
          {verdict ? <p>{verdict}</p> : null}
        </div>
        )}
        {against.length > 0 ? (
          <div className="sala__pvs">
            <h3>Dónde ibas contra el modelo</h3>
            <ul>
              {against.map((a) => (
                <li key={a.fightId} data-fight={a.fightId} className={a.right === "you" ? "is-you" : "is-model"}>
                  <b>
                    {a.red} vs {a.blue}
                  </b>
                  <span>
                    Tú: {a.you === "red" ? a.red : a.blue} · Modelo: {a.model === "red" ? a.red : a.blue} · ganó {a.winner}
                  </span>
                  <span className="sala__pwho">{a.right === "you" ? "Acertaste tú" : "Acertó el modelo"}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : model.n > 0 ? (
          <p className="sala__nota">No fuiste contra el modelo en ningún combate: ibais juntos.</p>
        ) : null}
        {excluded > 0 || noModel > 0 ? (
          <p className="sala__nota">
            {excluded > 0
              ? plural(
                  excluded,
                  "Un combate que elegiste acabó en empate o sin resultado: no cuenta.",
                  `${excluded} combates que elegiste acabaron en empate o sin resultado: no cuentan.`,
                )
              : null}
            {excluded > 0 && noModel > 0 ? " " : null}
            {noModel > 0
              ? plural(
                  noModel,
                  "En uno de tus combates el modelo no tenía favorito cuando elegiste.",
                  `En ${noModel} de tus combates el modelo no tenía favorito cuando elegiste.`,
                )
              : null}
          </p>
        ) : null}
        <p className="sala__nota">Tu porra solo se guarda en este dispositivo.</p>
      </div>
    </section>
  );
}
