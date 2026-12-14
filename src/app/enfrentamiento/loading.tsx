import { EmptyMatchupHead, PickHead } from "@/components/matchup/empty-matchup-head";
import { VsGlove } from "@/components/vs-glove";

import "./enfrentamiento.css";

// Loading UI for /enfrentamiento (r-15, final/carga.html «enfrentamiento»): the
// page's own picker (.pick: its small heading, then the two corners with their
// real labels and empty boxes around the glove) and the empty state under it
// (.enf-void: the page's one h1 over the cage, two .slot, three bouts), the way
// MatchupClient draws the page before both corners are set (enf-3). Same classes as the page, so nothing jumps
// when it swaps in. Nothing here can be pressed or typed into: the boxes are
// grey blocks (.sk), the button is a block, the slots are <div>s.

function SearchIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}

const CORNERS = [
  { side: "red", label: "Esquina roja", plate: "plate plate--tally", slot: "slot" },
  { side: "blue", label: "Esquina azul", plate: "plate plate--blue", slot: "slot slot--b" },
] as const;

function PickCorner({ corner }: { corner: (typeof CORNERS)[number] }) {
  return (
    <div className="pick__c">
      <span className={corner.plate}>{corner.label}</span>
      <div className="search">
        <div className="search__box">
          <SearchIcon />
          <span className="sk sk--l w-[45%]" />
        </div>
      </div>
    </div>
  );
}

export default function EnfrentamientoLoading() {
  return (
    <div className="enf carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando el enfrentamiento…
      </p>
      <section className="pick air" aria-labelledby="pick-t">
        <div className="wrap">
          <PickHead />
          <div className="pick__in" aria-hidden="true">
            <PickCorner corner={CORNERS[0]} />
            <div className="pick__vs">
              <VsGlove size={46} />
            </div>
            <PickCorner corner={CORNERS[1]} />
          </div>
        </div>
      </section>
      <section className="cara air enf-void" aria-labelledby="h1">
        <div className="cara__fondo" aria-hidden="true" />
        <div className="cara__velo" aria-hidden="true" />
        <EmptyMatchupHead count={<span className="sk sk--l inline-block w-36 align-middle" aria-hidden="true" />} />
        <div className="wrap" aria-hidden="true">
          <div className="void__grid">
            {CORNERS.map((corner) => (
              <div key={corner.side} className={corner.slot}>
                <span className="slot__q">?</span>
                <span className={corner.plate}>{corner.label}</span>
                <b>Elige luchador</b>
                <span>Escribe un nombre arriba o toca aquí</span>
              </div>
            ))}
            <div className="void__vs">
              <VsGlove size={72} />
            </div>
          </div>
          <p className="lbl">Combates de verdad para empezar</p>
          <div className="qp">
            {[0, 1, 2].map((i) => (
              <span key={i} className="sk h-[72px]" />
            ))}
          </div>
          <div className="void__acts">
            {/* «Probar con el estelar» and «Ver la plantilla» (.btn, 48 px). */}
            <span className="sk h-12 w-64" />
            <span className="sk h-12 w-52" />
          </div>
        </div>
      </section>
    </div>
  );
}
