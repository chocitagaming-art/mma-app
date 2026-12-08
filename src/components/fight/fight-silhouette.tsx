import type { CSSProperties } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { FocoBand } from "@/components/fighter/foco-band";
import type {
  FightSilColumn,
  FightSilFigure,
  FightSilView,
} from "@/lib/fight-silhouette-view";

// «Dónde pegó» · hueco 6 of the fight template (d-11; mock-up option A
// «Retransmisión», maqueta-combate/opcion-a.html): two figures face to face
// with hot spots per zone in the colour of whoever hit, the split per zone at
// each side and the three positions in plates. Used by /fights/[id] (this
// fight, or the career of both before it) and /enfrentamiento (career). It
// replaces the old StrikeSilhouette (premium tile), retired with d-11.
//
// No hooks: the same component renders from the server page and from the
// matchup client. The view is built by lib/fight-silhouette-view.ts; styles in
// src/app/pelea-silueta.css, every rule under .pcsil. The figure is the same
// CC0 mask the fighter page's silhouette uses (public/brand/strike-silhouette-mask.png).

const vars = (values: Record<string, string>) => values as CSSProperties;

function Column({ column }: { column: FightSilColumn }) {
  const side = column.corner === "red" ? "r" : "b";
  return (
    <div className={`pcsil__zc pcsil__zc--${side}`} data-testid={`pcsil-col-${column.corner}`}>
      <div className="pcsil__zh">
        <span className="num">{column.total}</span>
        <span>{column.caption}</span>
      </div>
      {column.zones ? (
        <ul className="pcsil__zl">
          {column.zones.map((zone) => (
            <li key={zone.key}>
              <b>{zone.label}</b>
              <span className="pcsil__tr">
                <i style={vars({ "--w": zone.width })} />
              </span>
              <span className="num">{zone.share}</span>
              <small>{zone.note}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pcsil__none">{column.empty}</p>
      )}
    </div>
  );
}

function Figure({ figure }: { figure: FightSilFigure }) {
  const body = figure.body === "red" ? "r" : "b";
  const heat = figure.heat === "red" ? "r" : "b";
  return (
    <div className={`pcsil__fig pcsil__fig--${body}${figure.neutral ? " pcsil__fig--n" : ""}`} aria-hidden="true">
      <span className="pcsil__m" />
      <span className="pcsil__rim" />
      <span className="pcsil__heat">
        {figure.spots.map((spot, index) =>
          spot.size == null ? null : (
            <span
              key={spot.key}
              className={`pcsil__hot pcsil__hot--${heat}`}
              style={vars({ "--y": `${spot.y}%`, "--s": `${spot.size}%`, animationDelay: `${index * 140}ms` })}
            />
          ),
        )}
      </span>
      <span className="pcsil__nums">
        {figure.spots.map((spot) => (
          <span key={spot.key} className={`pcsil__pin pcsil__pin--${heat}`} style={vars({ "--y": `${spot.y}%` })}>
            {spot.pin}
          </span>
        ))}
      </span>
      <span className="pcsil__cap">{figure.caption}</span>
    </div>
  );
}

/** The band's content (heading, headline, figures, legend, plates), without the band. */
export function FightSilhouette({ view, headingId }: { view: FightSilView; headingId: string }) {
  const { headline } = view;
  const fight = view.mode === "fight";
  return (
    <>
      <Rotulo
        id={headingId}
        title={view.title}
        meta={
          fight ? (
            <>
              Golpes que entraron, por zona · <b>esta pelea</b>
            </>
          ) : (
            <>
              Golpes que conecta, por zona · <b>toda su carrera en la UFC</b>
            </>
          )
        }
      />
      <div className="pcsil" data-mode={view.mode}>
        <p className="titular titular--b" data-testid="pcsil-headline">
          {headline.lead} <b className={headline.tone === "blue" ? "t-blue" : undefined}>{headline.figure}</b>{" "}
          {headline.rest}
          <small>
            {headline.small.map((seg, index) => (typeof seg === "string" ? seg : <b key={index}>{seg.b}</b>))}
          </small>
        </p>
        <div className="pcsil__ring" role="img" aria-label={view.ariaLabel}>
          <Column column={view.columns[0]} />
          <div className="pcsil__figs">
            <Figure figure={view.figures[0]} />
            <Figure figure={view.figures[1]} />
          </div>
          <Column column={view.columns[1]} />
        </div>
        <p className="pcsil__key">
          {view.legend.map((item) => (
            <span key={item.text}>
              {item.tone ? <span className={`pcsil__dot pcsil__dot--${item.tone === "red" ? "r" : "b"}`} /> : null}
              {item.text}
            </span>
          ))}
        </p>
        {view.positions.length > 0 ? (
          <div className="pcsil__posi">
            {view.positions.map((position) => (
              <div className="pcsil__pc" key={position.key}>
                <span className="lbl">{position.label}</span>
                <div className="pcsil__pv">
                  <span>
                    <span className="num pcsil__r">{position.red.value}</span>
                    <small>{position.red.note}</small>
                  </span>
                  <span>
                    <span className="num pcsil__b">{position.blue.value}</span>
                    <small>{position.blue.note}</small>
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Hueco 6 on its cage band, the spotlight on as it scrolls in (FocoBand). */
export function FightSilhouetteBand({
  view,
  id = "silueta",
}: {
  view: FightSilView;
  id?: string;
}) {
  const headingId = `${id}-t`;
  return (
    <FocoBand labelledBy={headingId} className="pcsil-band" id={id}>
      <FightSilhouette view={view} headingId={headingId} />
    </FocoBand>
  );
}
