import { Fragment } from "react";

import { Titular } from "@/components/broadcast/titular";
import type {
  ActaEvent,
  ActaFilmView,
  ActaGrip,
  ActaGripRound,
  ActaSeg,
} from "@/lib/acta-film";

// «La película del acta» (slot 5 of /fights/[id] for a fight without live
// samples): mock-up option A «Retransmisión», maqueta-combate/opcion-a.html
// §HUECO 5 (.reel, .rnd, .rr, .sb, .grip, .ev). Its CSS is the `.pacta` block
// of retransmision.css: its own prefix, because `.grip` and `.rnd__h` already
// belong to other blocks. Server-rendered, no state. The logic is in
// lib/acta-film.ts; here only the drawing.
// 🪤 House words: «agarre», «sujeta». Never «control» on screen nor in the aria.

function Segs({
  segs,
  tone,
}: {
  segs: readonly ActaSeg[];
  tone?: "red" | "blue" | "plain";
}) {
  const cls =
    tone === "blue" ? "t-blue" : tone === "plain" ? "t-plain" : undefined;
  return (
    <>
      {segs.map((seg, i) =>
        typeof seg === "string" ? (
          <Fragment key={i}>{seg}</Fragment>
        ) : (
          <b key={i} className={cls}>
            {seg.b}
          </b>
        ),
      )}
    </>
  );
}

/** Below this share a stretch's clock does not fit in it: only the colour (the key says it). */
const MIN_SHARE_FOR_TEXT = 0.08;

/** Where along the whole strip the finish falls, and so where its plate hangs. */
const EDGE_SHARE = 0.25;
function finishAnchor(round: number, share: number, rounds: number): "start" | "end" | null {
  const at = (round - 1 + share) / Math.max(1, rounds);
  return at < EDGE_SHARE ? "start" : at > 1 - EDGE_SHARE ? "end" : null;
}

const dot = (corner: "red" | "blue") => (
  <span
    className={`pacta__dot pacta__dot--${corner === "red" ? "r" : "b"}`}
    aria-hidden="true"
  />
);

/** Who held whom in one round: the red / nobody / blue band and its key. */
export function ActaGripBand({
  grip,
  names,
  compact = false,
}: {
  grip: ActaGrip;
  names: { red: string; blue: string };
  /** Inside the film: a thin band with no text in it and the three clocks under it. */
  compact?: boolean;
}) {
  if (grip.kind === "unmeasured")
    return <p className="pacta__none">{grip.text}</p>;
  const seg = (corner: "red" | "nobody" | "blue") =>
    grip.segments.find((s) => s.corner === corner);
  const red = seg("red");
  const nobody = seg("nobody");
  const blue = seg("blue");
  return (
    <>
      <div className="pacta__grip" role="img" aria-label={grip.label}>
        {grip.segments.map((s) => (
          <span
            key={s.corner}
            className={`pacta__g pacta__g--${s.corner}`}
            // a 1 px floor so measured seconds never draw as nothing (fight-grip.tsx, 15-ago)
            style={{
              flexGrow: Math.round(s.share * 1000) / 1000,
              minWidth: "1px",
            }}
          >
            {compact || s.share < MIN_SHARE_FOR_TEXT
              ? null
              : s.corner === "nobody"
                ? `Nadie · ${s.clock}`
                : s.clock}
          </span>
        ))}
      </div>
      {compact ? (
        <p className="pacta__gc" aria-hidden="true">
          <b className="pacta__gc--r">{red?.clock ?? "0:00"}</b>
          <span>{nobody?.clock ?? "0:00"}</span>
          <b className="pacta__gc--b">{blue?.clock ?? "0:00"}</b>
        </p>
      ) : (
      <p className="pacta__gk">
        <span>
          {dot("red")} {names.red} sujetó <b>{red?.clock ?? "0:00"}</b>
        </span>
        <span>
          Sueltos <b>{nobody?.clock ?? "0:00"}</b>
        </span>
        <span>
          {dot("blue")} {names.blue} sujetó <b>{blue?.clock ?? "0:00"}</b>
        </span>
      </p>
      )}
    </>
  );
}

/** The grip bands inside the film WITH samples (fight-film.tsx), one per round. */
export function ActaGripRounds({
  rounds,
  names,
}: {
  rounds: readonly ActaGripRound[];
  names: { red: string; blue: string };
}) {
  if (rounds.length === 0) return null;
  return (
    <div className="pacta pacta--in-film" data-testid="acta-grip-rounds">
      <p className="pfilm__rbh">
        Quién tuvo agarrado a quién · {names.red} / nadie / {names.blue}{" "}
        <span className="whitespace-nowrap">· acta oficial</span>
      </p>
      {/* the same grid as the strike bars above (.pfilm__rbg), one cell per round */}
      <ol className="pacta__grl">
        {rounds.map(({ round, grip }) => (
          <li key={round}>
            <span className="pfilm__rbn">R{round}</span>
            <ActaGripBand grip={grip} names={names} compact />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Event({ ev }: { ev: ActaEvent }) {
  return (
    <span className="pacta__ev">
      {dot(ev.corner)}
      <span>
        <Segs segs={ev.segs} tone="plain" />
      </span>
    </span>
  );
}

export function ActaFilm({ view }: { view: ActaFilmView }) {
  const { names } = view;
  const finishPlate =
    view.finishCorner === "red"
      ? "plate--tally"
      : view.finishCorner === "blue"
        ? "plate--blue"
        : "plate--dim";
  const markCls = view.finishCorner
    ? `pacta__ko pacta__ko--${view.finishCorner === "red" ? "r" : "b"}`
    : "pacta__ko";
  const fought = view.reel.filter((s) => s.fought).length;
  return (
    <div className="pacta" data-testid="acta-film">
      <Titular
        secondary
        className="pacta__tit"
        lede={<Segs segs={view.lede} tone="plain" />}
      >
        <Segs segs={view.headline.segs} tone={view.headline.tone} />
      </Titular>

      <ol
        className="pacta__reel"
        style={{
          gridTemplateColumns: `repeat(${view.reel.length},minmax(0,1fr))`,
        }}
        aria-label={
          view.reel.length > fought
            ? `Los ${view.reel.length} asaltos previstos: se pelearon ${fought}`
            : `Los ${view.reel.length} asaltos, todos peleados`
        }
      >
        {view.reel.map((slot) => (
          <li
            key={slot.round}
            className={slot.fought ? "pacta__r pacta__r--on" : "pacta__r"}
          >
            {slot.fought ? (
              <span
                className="pacta__fill"
                style={{ width: `${slot.share * 100}%` }}
                aria-hidden="true"
              />
            ) : null}
            <span className="lbl">
              <span className="pacta__rw">Asalto </span>
              {slot.round}
            </span>
            <small>{slot.clock}</small>
            {slot.finish ? (
              <span
                className={(() => {
                  // 🪤 near either end the centred plate left the strip
                  // («UMISIÓN · 1:15» at 375 px, 11577): hang it inwards.
                  const anchor = finishAnchor(slot.round, slot.share, view.reel.length);
                  return anchor ? `${markCls} pacta__ko--${anchor}` : markCls;
                })()}
                style={{ left: `${slot.share * 100}%` }}
              >
                <span>{slot.finish}</span>
              </span>
            ) : null}
          </li>
        ))}
      </ol>

      <div className="pacta__rnds">
        {view.rounds.map((r) => (
          <section
            key={r.round}
            className="pacta__rnd"
            aria-label={`Asalto ${r.round}`}
          >
            <div className="pacta__n">
              <span className="lbl">Asalto</span>
              <span className="num">{r.round}</span>
              {r.finish ? (
                <span className={`plate ${finishPlate}`}>{r.finish}</span>
              ) : null}
            </div>
            <div className="pacta__rows">
              <div className="pacta__rr">
                <span className="lbl">Golpes que entraron</span>
                <div>
                  <p className="sr-only">
                    Golpes significativos del asalto {r.round}: {names.red}{" "}
                    {r.red.landed} de {r.red.attempted}; {names.blue}{" "}
                    {r.blue.landed} de {r.blue.attempted}.
                  </p>
                  {(["red", "blue"] as const).map((corner) => {
                    const c = r[corner];
                    return (
                      <div
                        key={corner}
                        className={`pacta__sb pacta__sb--${corner === "red" ? "r" : "b"}`}
                        aria-hidden="true"
                      >
                        <span className="pacta__st">
                          <i
                            className="pacta__att"
                            style={{
                              width: `${Math.round((1000 * c.attempted) / r.scale) / 10}%`,
                            }}
                          />
                          <i
                            style={{
                              width: `${Math.round((1000 * c.landed) / r.scale) / 10}%`,
                            }}
                          />
                        </span>
                        <b>
                          {c.landed}
                          <small>de {c.attempted}</small>
                        </b>
                      </div>
                    );
                  })}
                </div>
              </div>
              {r.grip ? (
                <div className="pacta__rr">
                  <span className="lbl">Quién tuvo agarrado a quién</span>
                  <div>
                    <ActaGripBand grip={r.grip} names={names} />
                  </div>
                </div>
              ) : null}
              <div className="pacta__rr">
                <span className="lbl">Lo que pasó</span>
                <div className="pacta__evs">
                  {r.events.length > 0 ? (
                    r.events.map((ev, i) => <Event key={i} ev={ev} />)
                  ) : (
                    <span className="pacta__ev pacta__ev--none">
                      Sin caídas, derribos ni intentos de sumisión
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>

      <p className="pacta__note">
        La película del acta sale del acta oficial de cada asalto: cuántos
        golpes entraron, cuánto tiempo sujetó cada uno y las caídas. No dice el
        segundo exacto de cada cosa; por eso el agarre se dibuja como reparto
        del asalto y no como línea de tiempo. Barra clara: golpes que lanzó;
        barra llena: los que entraron.
      </p>
    </div>
  );
}
