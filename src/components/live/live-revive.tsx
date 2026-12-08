"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";

import { FighterHeadshot } from "@/components/fighter-headshot";
import {
  ROUND_SECONDS,
  allDone,
  atEnd,
  clockAt,
  fightSeconds,
  initialState,
  next as nextFight,
  pause as pauseState,
  play as playState,
  reviveFits,
  roundFrac,
  roundsFought,
  skipToEnd,
  tallyAt,
  tick,
  totalsAt,
  type ReviveCorner,
  type ReviveFight,
  type ReviveFighter,
  type ReviveState,
} from "@/lib/live-revive";

// [d-20] «Revive la última» (maqueta-envivo, the Sunday-Wednesday pane, phase
// 2): the last night replayed fight by fight, as the mock-up's player (.rv*):
// the duel with its running count of significant strikes, the result strip,
// the film (one mirrored bar per round, red up and blue down, growing at a
// steady pace inside the round: the record has round totals only), the rounds,
// the controls, the model's tally so far and the card in order.
//
// The data come built from the server (lib/live-revive-card.ts: real data only,
// and behind the Pro switch no % in them); the replay's rules are pure (lib/
// live-revive.ts). Styles: app/en-vivo/directo-revive.css (.rv*, .rvv), under .dir.
//
// «Así acabó la última» below is covered while the replay runs (ReviveVeil), so
// it does not spoil the night. The cover is put on by the CLIENT only: without
// JS, or before hydration, the recap is readable as it always was. Covered, it
// is `hidden` (out of the reading order too), with a button to uncover it; a
// screen reader is never left in front of a closed box.
//
// One polite readout (a .sr-only span, like the film's readout): it speaks only
// when a fight the reader is playing ends, never on load or on the page's own
// refresh (the page's p.sr is the page's live region, amendment 10).

type Room = { revealed: boolean; reveal: () => void };

const noSubscribe = () => () => {};
/** False on the server and while hydrating, true once mounted: the cover is the client's only. */
function useMounted(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const q = window.matchMedia(REDUCED);
  q.addEventListener?.("change", onChange);
  return () => q.removeEventListener?.("change", onChange);
}
/** prefers-reduced-motion, read in the client (false on the server: the first frame decides nothing). */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(REDUCED).matches),
    () => false,
  );
}
const RoomContext = createContext<Room | null>(null);

/** The player and the veil of the recap share whether the night has been uncovered. */
export function ReviveRoom({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  const reveal = useCallback(() => setRevealed(true), []);
  return <RoomContext.Provider value={{ revealed, reveal }}>{children}</RoomContext.Provider>;
}

/**
 * What would spoil the replay and has no reading without JS anyway (the
 * porra's Sunday result, read from localStorage): drawn only once the room is
 * uncovered, or always outside a room.
 */
export function ReviveAfterReveal({ children }: { children: ReactNode }) {
  const room = useContext(RoomContext);
  return room == null || room.revealed ? <>{children}</> : null;
}

/**
 * The spoiler cover of «Así acabó la última». Put on after mounting (the
 * server's markup and a page without JS show the recap), lifted when the
 * replay reaches its end or the reader asks for it.
 */
export function ReviveVeil({ children }: { children: ReactNode }) {
  const room = useContext(RoomContext);
  const armed = useMounted();
  const content = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const covered = armed && room != null && !room.revealed;
  useEffect(() => {
    // Uncovered by the button: the reader goes on reading where the cover was.
    if (!covered && asked.current) {
      asked.current = false;
      content.current?.focus();
    }
  }, [covered]);
  return (
    <>
      {covered ? (
        <div className="rvv" data-revive-veil="">
          <p className="rvv__t">
            Sin destripes
            <small>
              El resumen de la velada está tapado: se destapa solo cuando el revive llega al último combate. Si ya sabes
              cómo acabó, destápalo ahora.
            </small>
          </p>
          <button
            type="button"
            className="btn btn--line rvv__b"
            onClick={() => {
              asked.current = true;
              room?.reveal();
            }}
          >
            Ver cómo acabó
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        </div>
      ) : null}
      <div ref={content} hidden={covered} tabIndex={-1} className="rvv__in" data-revive-recap="">
        {children}
      </div>
    </>
  );
}

// ── The film: one mirrored bar per round ─────────────────────────────────────

const L = 30;
const R = 8;
const T = 18;
const B = 22;
/** Before measuring (the server's markup, the first frame): the widest film. */
export const FILM_DEFAULT_WIDTH = 640;

/**
 * The film's drawing size from its box's real width, as the mock-up's film():
 * the viewBox IS the box (300 to 640 wide, 180 tall under 500), so its text
 * keeps its true size on a phone instead of shrinking with a fixed viewBox.
 */
export function filmSize(width: number): { w: number; h: number } {
  const w = Math.round(Math.max(300, Math.min(640, Number.isFinite(width) && width > 0 ? width : FILM_DEFAULT_WIDTH)));
  return { w, h: w < 500 ? 180 : 200 };
}

/** The svg's width in CSS pixels, measured after mounting and on every resize. */
function useBoxWidth<E extends Element>(): [RefObject<E | null>, number] {
  const ref = useRef<E | null>(null);
  const [width, setWidth] = useState(FILM_DEFAULT_WIDTH);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** The film. `width` is the box's measured width (FILM_DEFAULT_WIDTH before it is measured). */
export function ReviveFilm({ f, t, started, width }: { f: ReviveFight; t: number; started: boolean; width: number }) {
  const { w: W, h: H } = filmSize(width);
  const MID = (T + H - B) / 2;
  const HALF = (H - B - T) / 2 - 6;
  const cw = (W - L - R) / f.scheduledRounds;
  const bw = Math.min(64, cw * 0.46);
  const max = Math.max(12, ...f.rounds.map((r) => Math.max(r.red, r.blue)));
  const over = t >= fightSeconds(f);
  const fought = roundsFought(f);
  // «No se peleó» only past an OFFICIAL end: never from a guessed count.
  const ended = f.endRound;
  const wide = cw >= 90;
  const cells: ReactNode[] = [];
  for (let r = 0; r < f.scheduledRounds; r++) {
    const x0 = L + r * cw;
    const cx = x0 + cw / 2;
    const x = cx - bw / 2;
    const frac = roundFrac(f, r, t);
    const current = !over && t > 0 && frac > 0 && frac < 1;
    const last = r === fought - 1 && f.endSeconds != null && f.endSeconds < ROUND_SECONDS && frac >= 1;
    const label = `R${r + 1}${last ? ` · ${clockAt(f, fightSeconds(f)).time}` : ""}`;
    const v = f.rounds[r];
    cells.push(
      <g key={r}>
        {r > 0 ? <line className="rv__sep" x1={x0} x2={x0} y1={T} y2={H - B} /> : null}
        <text className="rv__ax" x={cx} y={H - 6} textAnchor="middle">
          {label}
        </text>
        {current ? <rect className="rv__cur" x={x0 + 2} y={T} width={cw - 4} height={H - B - T} /> : null}
        {over && ended != null && r >= ended ? (
          <rect className="rv__nf" x={x} y={T + 6} width={bw} height={H - B - T - 12} />
        ) : !v || frac <= 0 ? (
          <rect className="rv__ghost" x={x} y={T + 6} width={bw} height={H - B - T - 12} />
        ) : (
          <>
            <rect className="rv__br" x={x} y={MID - (HALF * v.red * frac) / max} width={bw} height={(HALF * v.red * frac) / max} />
            <rect className="rv__bb" x={x} y={MID} width={bw} height={(HALF * v.blue * frac) / max} />
            {frac >= 1 && !wide ? (
              // A narrow column has no room beside the bar: the takedowns go past its end, centred (the mock-up's).
              <>
                {v.redTd > 0 ? (
                  <text className="rv__v rv__v--r" x={cx} y={Math.max(MID - (HALF * v.red) / max - 4, T + 10)} textAnchor="middle">
                    {v.redTd > 1 ? `${v.redTd}»` : "»"}
                  </text>
                ) : null}
                {v.blueTd > 0 ? (
                  <text className="rv__v rv__v--b" x={cx} y={Math.min(MID + (HALF * v.blue) / max + 14, H - B - 2)} textAnchor="middle">
                    {v.blueTd > 1 ? `${v.blueTd}»` : "»"}
                  </text>
                ) : null}
              </>
            ) : null}
            {frac >= 1 && wide ? (
              <>
                <text className="rv__v rv__v--r" x={x + bw + 5} y={MID - 4}>
                  {v.red}
                </text>
                <text className="rv__v rv__v--b" x={x + bw + 5} y={MID + 15}>
                  {v.blue}
                </text>
                {v.redTd > 0 ? (
                  <text className="rv__v rv__v--r" x={x - 5} y={MID - 4} textAnchor="end">
                    {v.redTd > 1 ? `${v.redTd}»` : "»"}
                  </text>
                ) : null}
                {v.blueTd > 0 ? (
                  <text className="rv__v rv__v--b" x={x - 5} y={MID + 15} textAnchor="end">
                    {v.blueTd > 1 ? `${v.blueTd}»` : "»"}
                  </text>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </g>,
    );
  }
  return (
    <svg className="rv__svg" viewBox={`0 0 ${W} ${H}`} data-film-width={W} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="rv-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" className="rv__hb" />
          <line x1="0" y1="0" x2="0" y2="6" className="rv__hl" />
        </pattern>
      </defs>
      <line className="rv__mid" x1={L} x2={W - R} y1={MID} y2={MID} />
      <text className="rv__ax" x="2" y={T + 4}>
        {max}
      </text>
      <text className="rv__ax" x="2" y={H - B}>
        {max}
      </text>
      {cells}
      {!started ? (
        <g>
          <rect className="rv__hintb" x={(L + W - R) / 2 - 130} y={MID - 28} width="260" height="50" />
          <text className="rv__hint" x={(L + W - R) / 2} y={MID - 8} textAnchor="middle">
            Pulsa «Reproducir»: cada asalto
          </text>
          <text className="rv__hint" x={(L + W - R) / 2} y={MID + 12} textAnchor="middle">
            se dibuja aquí según se pelea
          </text>
        </g>
      ) : null}
    </svg>
  );
}

/** The film in its box: the box is measured so that the drawing keeps its true size. */
function Film({ f, t, started }: { f: ReviveFight; t: number; started: boolean }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  return (
    <div ref={box} className="rv__svgbox">
      <ReviveFilm f={f} t={t} started={started} width={width} />
    </div>
  );
}

// ── The player ───────────────────────────────────────────────────────────────

function Face({ fighter, division, corner }: { fighter: ReviveFighter; division: string | null; corner: ReviveCorner }) {
  return (
    <span className={`rv__face rv__face--${corner === "red" ? "r" : "b"}`} aria-hidden="true">
      <FighterHeadshot
        name={fighter.fullName}
        headshotUrl={fighter.headshotUrl}
        division={division}
        size="sm"
        sizes="64px"
        quality="base"
        className="size-full rounded-none border-0 bg-transparent"
        imageClassName="object-[50%_12%]"
      />
    </span>
  );
}

const winnerOf = (f: ReviveFight) => (f.outcome === "red" ? f.red : f.outcome === "blue" ? f.blue : null);

/** «Gana Kopylov», «Empate», «Sin resultado». */
export function reviveWinnerText(f: ReviveFight): string {
  const w = winnerOf(f);
  return w ? `Gana ${w.name}` : f.outcome === "draw" ? "Empate" : "Sin resultado";
}

/** «Decisión unánime · R5 · 5:00»: what the record says (a missing piece is left out). */
export function reviveMethodText(f: ReviveFight): string {
  const end = clockAt(f, fightSeconds(f));
  return [f.method, end.round != null ? `R${end.round}` : null, end.time].filter(Boolean).join(" · ");
}

/** «El modelo: Kopylov 57 %» (no % behind Pro), or null with no frozen forecast. */
export function reviveModelText(f: ReviveFight): string | null {
  if (!f.model) return null;
  const who = f.model.corner === "red" ? f.red.name : f.model.corner === "blue" ? f.blue.name : "a la par";
  return `El modelo: ${who}${f.model.corner && f.model.pct != null ? ` ${f.model.pct} %` : ""}`;
}

const VERDICT_WORD = { hit: "Acierto", miss: "Fallo", even: "A la par" } as const;

/** «, 2 derribos» / «, 1 derribo» for the rounds' screen-reader text; nothing with none (the film's » are aria-hidden). */
const takedownsSr = (n: number) => (n > 0 ? `, ${n} ${n === 1 ? "derribo" : "derribos"}` : "");

/**
 * The card list's group headings: a heading where the segment changes; the
 * main event stays under «Cartelera estelar». [d-20] Each heading carries its
 * segment's start in Spain's time, as the room's «Horario» («Preliminares ·
 * 01:00»), unless the heading before already said that hour (an «Estelar» of
 * its own on a card with no segments); no hour, only the name. The first
 * hour said carries «, hora de España».
 */
export function cardGroups(fights: readonly ReviveFight[]): (string | null)[] {
  let current = "";
  let said: string | null = null;
  return fights.map((x) => {
    const group = x.segment === "Estelar" && current === "Cartelera estelar" ? current : x.segment;
    if (group === current) return null;
    current = group;
    const hour = x.hour && x.hour !== said ? x.hour : null;
    // The first hour said names its zone once (the owner, 8-dec): «Preliminares · 16:00, hora de España».
    const zone = hour && said == null ? ", hora de España" : "";
    if (x.hour) said = x.hour;
    return hour ? `${group} · ${hour}${zone}` : group;
  });
}

/**
 * The player. 🪤 Render it with key={reviveCardKey(fights)} (live-idle): the
 * state is an index and finished marks INTO this card, and IdleRefresh can
 * bring a new one (shorter, reordered). Keyed, a new card starts over; and,
 * defensively, a state that does not fit the card (reviveFits) is read and
 * updated as the card's initial state, so fights[idx] is never undefined.
 */
export function RevivePlayer({ fights, initial }: { fights: ReviveFight[]; /** Where it starts (tests); the first fight by default. */ initial?: ReviveState }) {
  const room = useContext(RoomContext);
  const [stored, setStored] = useState<ReviveState>(() => initial ?? initialState(fights));
  const state = reviveFits(stored, fights) ? stored : initialState(fights);
  const setState = useCallback(
    (step: (s: ReviveState) => ReviveState) => setStored((s) => step(reviveFits(s, fights) ? s : initialState(fights))),
    [fights],
  );
  const [said, setSaid] = useState("");
  const [started, setStarted] = useState(false);
  const reduced = useReducedMotion();
  const reveal = room?.reveal;

  // The frame loop runs only while playing.
  useEffect(() => {
    if (!state.playing) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = now - last;
      last = now;
      setState((s) => tick(s, fights, dt, reduced));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [state.playing, fights, reduced, setState]);

  // The night is over: «Así acabó la última» uncovers.
  const finished = allDone(state);
  useEffect(() => {
    if (finished) reveal?.();
  }, [finished, reveal]);

  // The readout speaks when a fight ends while the reader plays it.
  // Undefined only with an empty card (nothing is drawn then, below).
  const f = fights[state.idx] as ReviveFight | undefined;
  const over = f != null && state.t >= fightSeconds(f);
  const overRef = useRef(over);
  useEffect(() => {
    if (f && over && !overRef.current && started) {
      const model = reviveModelText(f);
      const verdict = f.model?.verdict ? VERDICT_WORD[f.model.verdict] : null;
      setSaid(
        [reviveWinnerText(f), reviveMethodText(f), model ? `${model}${verdict ? `, ${verdict.toLowerCase()}` : ""}` : null]
          .filter(Boolean)
          .join(". ") + ".",
      );
    }
    overRef.current = over;
  }, [over, f, started]);

  if (!f) return null;
  const end = atEnd(state, fights);
  const clock = clockAt(f, state.t);
  const shown = over ? totalsAt(f, fightSeconds(f)) : totalsAt(f, state.t);
  const tally = tallyAt(fights, state.done);
  const model = reviveModelText(f);
  const loser = (corner: ReviveCorner) => over && f.outcome !== corner && (f.outcome === "red" || f.outcome === "blue");

  const onPlay = () => {
    setStarted(true);
    setState((s) => (s.playing ? pauseState(s) : playState(s, fights)));
  };
  // At the end «Siguiente combate» and «Saltar al final» are aria-disabled, not
  // `disabled`: a disabled button drops the focus to <body>, and the keyboard or
  // screen-reader user who pressed it would lose their place. They stay
  // focusable and do nothing (.btn[aria-disabled] is dimmed, retransmision.css).
  const onNext = () => {
    if (end) return;
    setStarted(true);
    setState((s) => nextFight(s, fights));
  };
  const onEnd = () => {
    if (end) return;
    setStarted(true);
    setState((s) => skipToEnd(s, fights));
  };

  const groups = cardGroups(fights);
  return (
    <div className="rv" data-revive="">
      <div className="rv__main">
        <div className="rv__bar">
          <span className="plate plate--dim">{f.segment}</span>
          <span className="lbl">
            Combate {state.idx + 1} de {fights.length}
            {f.weightClass ? ` · ${f.weightClass}` : null}
          </span>
          {clock.final || clock.round != null ? (
            <span className="rv__clock num" aria-hidden="true">
              {clock.round != null ? `R${clock.round} ` : null}
              <small>{clock.final ? "final" : "quedan"}</small>
              {clock.time ? ` ${clock.time}` : null}
            </span>
          ) : null}
        </div>
        <div className="rv__duel">
          <div className={`rv__f rv__f--r${loser("red") ? " is-lose" : ""}`}>
            <Face fighter={f.red} division={f.division} corner="red" />
            <span className="rv__n">
              <strong>{f.red.name}</strong>
              {f.red.meta ? <small>{f.red.meta}</small> : null}
            </span>
          </div>
          <div className="rv__s">
            {shown ? (
              <>
                <span className="num rv__sr">{shown.red}</span>
                <i>
                  golpes
                  <br />
                  sig.
                </i>
                <span className="num rv__sb">{shown.blue}</span>
              </>
            ) : (
              <i>vs</i>
            )}
          </div>
          <div className={`rv__f rv__f--b${loser("blue") ? " is-lose" : ""}`}>
            <Face fighter={f.blue} division={f.division} corner="blue" />
            <span className="rv__n">
              <strong>{f.blue.name}</strong>
              {f.blue.meta ? <small>{f.blue.meta}</small> : null}
            </span>
          </div>
        </div>
        <div className={over ? "rv__res is-on" : "rv__res"}>
          {over ? (
            <>
              <span className={`rv__w rv__w--${f.outcome === "red" ? "r" : f.outcome === "blue" ? "b" : "n"}`}>
                {reviveWinnerText(f)}
              </span>
              {reviveMethodText(f) ? <span className="rv__m">{reviveMethodText(f)}</span> : null}
              {model ? (
                <span className="rv__verdict">
                  {model}
                  {f.model?.verdict ? (
                    <>
                      {" · "}
                      <span className={`rv__vd rv__vd--${f.model.verdict}`}>{VERDICT_WORD[f.model.verdict]}</span>
                    </>
                  ) : null}
                </span>
              ) : null}
            </>
          ) : (
            <span className="rv__idle">
              {started ? "En juego · el resultado sale aquí al acabar" : "Aún no ha empezado · pulsa «Reproducir»"}
            </span>
          )}
        </div>
        {f.rounds.length > 0 ? (
          <>
            <div className="rv__film">
              <div className="rv__filmh">
                <span className="lbl">La película · golpes por asalto</span>
                <span className="lbl rv__key">
                  <span>
                    <i className="rv__kr" aria-hidden="true">■</i> rojo arriba
                  </span>
                  <span>
                    <i className="rv__kb" aria-hidden="true">■</i> azul abajo
                  </span>
                  <span>» derribo</span>
                </span>
              </div>
              <Film f={f} t={Math.min(state.t, fightSeconds(f))} started={started || state.t > 0} />
            </div>
            <ol className="rv__rounds" aria-label="Golpes significativos por asalto, acta oficial">
              {Array.from({ length: f.scheduledRounds }, (_, i) => {
                const frac = roundFrac(f, i, state.t);
                const r = f.rounds[i];
                if (over && f.endRound != null && i >= f.endRound)
                  return (
                    <li key={i} className="is-off">
                      <i>R{i + 1}</i>
                      <span>no se peleó</span>
                    </li>
                  );
                if (over && !r)
                  // No official end and no record of this round: nothing to say about it.
                  return (
                    <li key={i} className="is-off">
                      <i>R{i + 1}</i>
                      <span>sin acta</span>
                    </li>
                  );
                if (r && frac >= 1)
                  return (
                    <li key={i}>
                      <i>R{i + 1}</i>
                      <span className="rv__rr">
                        {r.red}
                        <span className="sr">
                          {" "}
                          {f.red.name}
                          {takedownsSr(r.redTd)},
                        </span>
                      </span>
                      <span className="rv__rb">
                        {r.blue}
                        <span className="sr">
                          {" "}
                          {f.blue.name}
                          {takedownsSr(r.blueTd)}
                        </span>
                      </span>
                    </li>
                  );
                return (
                  <li key={i} className="is-off">
                    <i>R{i + 1}</i>
                    <span>{frac > 0 ? "en juego" : "por pelear"}</span>
                  </li>
                );
              })}
            </ol>
          </>
        ) : (
          <p className="rv__nofilm">Este combate no tiene acta por asaltos: solo su resultado.</p>
        )}
        <div className="rv__ctrl">
          <button type="button" className="btn btn--go rv__btn" aria-pressed={state.playing} onClick={onPlay}>
            {state.playing ? (
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 5h3v14H7zM14 5h3v14h-3z" className="rv__fill" />
              </svg>
            ) : (
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 5l12 7-12 7z" className="rv__fill" />
              </svg>
            )}
            {state.playing ? "Pausa" : end ? "Volver a empezar" : "Reproducir"}
          </button>
          <button type="button" className="btn btn--plate rv__btn" onClick={onNext} aria-disabled={end}>
            Siguiente combate
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 5l8 7-8 7M18 5v14" />
            </svg>
          </button>
          <button type="button" className="btn btn--plate rv__btn" onClick={onEnd} aria-disabled={end}>
            Saltar al final
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 5l7 7-7 7M12 5l7 7-7 7" />
            </svg>
          </button>
          <span className="rv__speed">Cada combate dura unos 10 segundos.</span>
        </div>
        <span className="sr-only" aria-live="polite">
          {said}
        </span>
      </div>
      <div className="rv__side">
        {tally.pips.length > 0 ? (
          <div className="rv__tally">
            <span className="lbl">El modelo, esta velada</span>
            <p className="rv__big">
              <span className="num">
                {tally.ok} de {tally.n}
              </span>
              <span>{tally.final ? "acertó el modelo. Final." : "aciertos hasta ahora"}</span>
            </p>
            <ol className="rv__pips" aria-label="Combate a combate: acierto o fallo del modelo">
              {tally.pips.map((p, i) => (
                <li key={i} className={p ? `is-${p}` : undefined}>
                  <span className="sr">{p ? VERDICT_WORD[p] : "Por pelear"}</span>
                </li>
              ))}
            </ol>
            <p className="rv__note">Verde, acierto; rojo oscuro, fallo. El pronóstico se guardó antes de la velada.</p>
          </div>
        ) : null}
        <div className="rv__card">
          <h3>La cartelera, en orden</h3>
          <ol>
            {fights.flatMap((x, i) => {
              const rows: ReactNode[] = [];
              const group = groups[i];
              if (group) {
                rows.push(
                  <li key={`g${i}`} className="rv__grp">
                    {group}
                  </li>,
                );
              }
              const isDone = state.done[i];
              const now = i === state.idx && !isDone;
              const verdict = x.model?.verdict;
              rows.push(
                <li key={x.fightId} className={isDone ? "is-done" : now ? "is-now" : undefined} aria-current={now ? "true" : undefined}>
                  <span className="rv__cn">{i + 1}</span>
                  <span className="rv__cw">
                    {isDone ? (
                      winnerOf(x) ? (
                        <>
                          Gana <b>{winnerOf(x)!.name}</b>
                        </>
                      ) : (
                        reviveWinnerText(x)
                      )
                    ) : (
                      `${x.red.name} vs ${x.blue.name}`
                    )}
                  </span>
                  <span className={`rv__st${isDone && verdict ? ` rv__st--${verdict}` : ""}`}>
                    {isDone ? (verdict ? VERDICT_WORD[verdict] : "") : now ? (state.playing ? "En juego" : "Ahora") : ""}
                  </span>
                </li>,
              );
              return rows;
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
