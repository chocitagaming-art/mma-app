import { Fragment, type CSSProperties } from "react";

import { HeadlineSegs } from "@/components/broadcast/titular";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { formatCount } from "@/lib/format";
import {
  pct,
  silhouetteFigureLabel,
  silhouetteHeadline,
  silhouetteSide,
  type SilSide,
  type SilZoneKey,
} from "@/lib/strike-silhouette-view";
import type { FighterStrikeProfile } from "@/lib/types";

// «Silueta de golpes» of the fighter page in the Retransmisión design (d-13,
// final/ficha.html §5, DESIGN.md «Silueta de golpes»): two columns, «Lanza»
// and «Recibe», on the cage band. No cards: the old StrikeSilhouette (premium
// tile) stays for /compare until d-11. Styles: src/app/ficha-silueta.css. A
// server component: the numbers are in the HTML; the only motion is the band's
// (FocoBand).
//
// d-7 «A + C» (Op-AC-foco-y-esquinas §5, D7): the corner code of the duels.
// What he lands is red (his corner), what he receives is blue (the rivals').
// The headline is a banda foco (FocoCifra) whose figure takes its side's
// colour; «Lanza» and «Recibe» carry a red and a blue hatched swatch; both
// figures are grey and only the zone the headline speaks of is painted, in
// its side's colour, on its side's figure.
//
// The figure is the CC0 mask the old component already uses
// (public/brand/strike-silhouette-mask.png, svgsilh.com/image/154300), cut in
// three bands at the same heights (neck 12.5 %, legs 60 %).

type Kind = "offense" | "defense";

// Where each zone's leader line starts on the figure (% of its box), as measured in the mock-up.
const LEADS: Record<SilZoneKey, { x: number; y: number; cls: string }> = {
  head: { x: 51, y: 6.5, cls: "h" },
  body: { x: 50, y: 31, cls: "b" },
  leg: { x: 63, y: 77, cls: "l" },
};

const vars = (values: Record<string, string>) => values as CSSProperties;

const strikes = (n: number) => `${formatCount(n)} ${n === 1 ? "golpe" : "golpes"}`;

function Figure({ side, kind, hot }: { side: SilSide; kind: Kind; hot: readonly SilZoneKey[] }) {
  const zones = side.zones!;
  return (
    <div className="body" role="img" aria-label={silhouetteFigureLabel(zones, kind)}>
      <span className="body__z body__z--base" />
      {zones.map((zone, index) => (
        <span
          key={zone.key}
          className={`body__z body__z--${LEADS[zone.key].cls}${hot.includes(zone.key) ? " body__z--hot" : ""}`}
          style={{ opacity: zone.opacity, animationDelay: `${index * 120}ms` }}
        />
      ))}
      {zones.map((zone) => {
        const lead = LEADS[zone.key];
        return (
          <Fragment key={zone.key}>
            <span className="body__lead" style={vars({ "--x": `${lead.x}%`, "--y": `${lead.y}%` })} />
            <span
              className={`body__lab${hot.includes(zone.key) ? " body__lab--hot" : ""}`}
              style={vars({ "--y": `${lead.y}%` })}
              aria-hidden="true"
            >
              <span className="lbl">{zone.label}</span>
              <span className="num num-m">{pct(zone.share)}</span>
              <small>{strikes(zone.landed)}</small>
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}

const NO_ZONE: readonly SilZoneKey[] = [];

function Column({ side, kind, hot }: { side: SilSide | null; kind: Kind; hot: readonly SilZoneKey[] }) {
  const offense = kind === "offense";
  return (
    <div className={`sil__col sil__col--${offense ? "o" : "d"}`} data-testid={`sil-${kind}`}>
      <h3 className="sub">
        <span className={`sw ${offense ? "sw--r" : "sw--b"}`} aria-hidden="true" />
        {offense ? "Lanza" : "Recibe"}
      </h3>
      {side?.zones ? <Figure side={side} kind={kind} hot={hot} /> : null}
      {side ? (
        <div className="sil__rest">
          <div className="sil__tot">
            <span className="num num-l">{formatCount(side.total)}</span>
            <p>
              {side.total === 1 ? "golpe significativo" : "golpes significativos"}{" "}
              {offense ? (side.total === 1 ? "conectado" : "conectados") : side.total === 1 ? "recibido" : "recibidos"}
            </p>
          </div>
          <ul className="pos" aria-label={offense ? "Precisión por posición" : "Lo que le conectan por posición"}>
            {side.positions.map((position) => (
              <li key={position.key}>
                <b>{position.label}</b>
                <span className="tr" aria-hidden="true">
                  <i style={vars({ "--w": `${position.accuracy ?? 0}%` })} />
                </span>
                <span className="num">{position.accuracy === null ? "" : pct(position.accuracy)}</span>
                <small>
                  {position.accuracy === null
                    ? "sin intentos"
                    : `${offense ? "conecta" : "le conectan"} ${formatCount(position.landed)} de ${formatCount(position.attempted)}`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="sil__rest sil__none">
          {offense ? "Sin datos de los golpes que lanza." : "Sin datos de los golpes que recibe."}
        </p>
      )}
    </div>
  );
}

/** The band's headline, written from the data (silhouetteHeadline), on its
 *  banda foco: blue when the figure is what he receives, red when it is what
 *  he lands. Nothing when there is none. */
export function StrikeSilhouetteHeadline({ profile }: { profile: FighterStrikeProfile }) {
  const headline = silhouetteHeadline(profile);
  if (!headline) return null;
  return (
    <div data-testid="sil-headline">
      <FocoCifra
        figure={headline.figure}
        tone={headline.side === "recibe" ? "blue" : "key"}
        title={
          <>
            {headline.text}
            <small>
              <HeadlineSegs segs={headline.smallSegs} />
            </small>
          </>
        }
      />
    </div>
  );
}

export function StrikeSilhouetteAir({ profile }: { profile: FighterStrikeProfile }) {
  const offense = silhouetteSide(profile.offense);
  const defense = silhouetteSide(profile.defense);
  if (!offense && !defense) {
    return (
      <p className="empty" data-testid="sil-empty">
        Todavía no hay golpes significativos por zona en sus peleas de la UFC.
      </p>
    );
  }
  // the zone the headline speaks of, painted on its side's figure only
  const headline = silhouetteHeadline(profile);
  return (
    <div className="sil">
      <Column side={offense} kind="offense" hot={headline?.side === "lanza" ? headline.lead : NO_ZONE} />
      <Column side={defense} kind="defense" hot={headline?.side === "recibe" ? headline.lead : NO_ZONE} />
    </div>
  );
}
