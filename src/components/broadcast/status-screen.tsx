import type { ReactNode } from "react";

import { Plate } from "@/components/broadcast/plate";

// One screen for 404, error and /offline (final/errores.html, retransmision.css
// §21): the headline and the way out on the left, an off-air monitor with the
// state on it on the right. Rendered lit («encendida»): the spotlight is
// decoration and content never waits for it.
//
// The offline state is served by the service worker with NO network, so it
// renders neither the cage photo (.jaula__fondo) nor the monitor noise
// (.mon__noise, also a photo): plain black, nothing to fetch.
export type StatusKind = "404" | "error" | "offline";

export function StatusScreen({
  kind,
  title,
  lead,
  bug,
  big,
  caption,
  label,
  children,
}: {
  kind: StatusKind;
  title: string;
  lead: ReactNode;
  /** Plate on the monitor's corner («Fuera de plano», «Sin red»…). */
  bug: string;
  /** What the monitor shows: the 404 figure or an icon, with its small label. */
  big: ReactNode;
  caption: ReactNode;
  /** Accessible name of the monitor (it is a picture of the state). */
  label: string;
  /** Actions and extras under the lead (search, buttons, shortcuts…). */
  children?: ReactNode;
}) {
  const photo = kind !== "offline";
  return (
    <section className="band jaula jaula--frente air encendida est on" data-st={kind} aria-labelledby="est-h">
      {photo ? (
        <div className="jaula__fondo" aria-hidden="true">
          <div className="jaula__luz"></div>
          <div className="jaula__cono"></div>
        </div>
      ) : null}
      <div className="wrap est__g">
        <div className="est__txt">
          <h1 className="ph__h" id="est-h">
            {title}
          </h1>
          <p className="ph__p">{lead}</p>
          {children}
        </div>
        <figure className="mon est__mon" role="img" aria-label={label}>
          {photo ? <div className="mon__noise"></div> : null}
          <span className="mon__bug">
            <Plate>{bug}</Plate>
          </span>
          <div className="est__big">{big}</div>
          <figcaption className="mon__cap">
            <p>{caption}</p>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

// Retry icon of the mock-up (i-retry).
export function RetryIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M20 12a8 8 0 1 1-2.4-5.7" />
      <path d="M20 4v5h-5" />
    </svg>
  );
}
