import Link from "next/link";
import type { MouseEvent } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { VsGlove } from "@/components/vs-glove";
import { formatCount } from "@/lib/format";
import type { MatchupStarter, MatchupStarters } from "@/lib/matchup-starters";

import { EmptyMatchupHead } from "./empty-matchup-head";

// /enfrentamiento before both corners are set (enf-3, final/enfrentamiento.html
// ?vacio): the page's one h1 over the cage, two corners that focus their
// search box, and three real bouts of the next velada to start from.
export function EmptyMatchup({
  names,
  fighterCount,
  starters,
  onStart,
}: {
  names: { red?: string; blue?: string };
  fighterCount: number | null;
  starters: MatchupStarters | null;
  onStart: (starter: MatchupStarter) => void;
}) {
  // A plain click fills both corners, as picking them in the boxes does. With a
  // modifier (new tab), or without JS, it is a normal link to the same pair.
  const startWith = (starter: MatchupStarter) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onStart(starter);
  };

  return (
    <section className="cara air enf-void" aria-labelledby="h1">
      <div className="cara__fondo" aria-hidden="true" />
      <div className="cara__velo" aria-hidden="true" />
      <EmptyMatchupHead count={fighterCount == null ? null : `${formatCount(fighterCount)} luchadores`} />
      <div className="wrap">
        <div className="void__grid">
          {(["red", "blue"] as const).map((corner) => {
            const plate = (
              <span className={corner === "red" ? "plate plate--tally" : "plate plate--blue"}>
                {corner === "red" ? "Esquina roja" : "Esquina azul"}
              </span>
            );
            const cls = `slot${corner === "blue" ? " slot--b" : ""}`;
            const name = names[corner];
            return name ? (
              <div key={corner} className={`${cls} slot--on`}>
                {plate}
                <b>{name}</b>
                <span>En su esquina</span>
              </div>
            ) : (
              <button
                key={corner}
                type="button"
                className={cls}
                onClick={() =>
                  document.querySelector<HTMLInputElement>(`.pick__c[data-corner="${corner}"] input`)?.focus()
                }
              >
                <span className="slot__q" aria-hidden="true">
                  ?
                </span>
                {plate}
                <b>Elige luchador</b>
                <span>Escribe un nombre arriba o toca aquí</span>
              </button>
            );
          })}
          <div className="void__vs" aria-hidden="true">
            <VsGlove size={72} />
          </div>
        </div>
        {starters ? (
          <>
            <p className="lbl" id="qp-t">
              Combates de verdad para empezar
            </p>
            <ul className="qp" aria-labelledby="qp-t">
              {starters.bouts.map((starter) => (
                <li key={starter.fightId}>
                  <Link href={starter.href} prefetch={false} onClick={startWith(starter)}>
                    <b>{starter.title}</b>
                    <small>{starter.note}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <div className="void__acts">
          {starters?.main ? (
            <Link
              className="btn btn--go"
              href={starters.main.starter.href}
              prefetch={false}
              onClick={startWith(starters.main.starter)}
            >
              {starters.main.label}
              <ArrowIcon />
            </Link>
          ) : null}
          <Link className="btn btn--line" href="/fighters">
            Ver la plantilla
            <ArrowIcon />
          </Link>
        </div>
      </div>
    </section>
  );
}
