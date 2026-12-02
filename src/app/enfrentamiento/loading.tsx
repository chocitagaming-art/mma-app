import { DetailHeaderBody } from "@/components/broadcast/detail-header-body";
import { Rotulo } from "@/components/broadcast/rotulo";
import { VsGlove } from "@/components/vs-glove";

import "./enfrentamiento.css";

// Loading UI for /enfrentamiento (r-15, final/carga.html «enfrentamiento»): the
// page's own picker (.pick: the detail header with the page's one h1, then the
// two corners with their real labels and empty boxes around the glove) and the
// empty state under it (.enf-void, two .slot), the way MatchupClient draws the
// page before both corners are set. Same classes as the page, so nothing jumps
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
      <section className="pick air" aria-labelledby="h1">
        {/* The same header MatchupClient draws: its h1 is already the page's.
            DetailHeaderBody, not DetailHeader: no "use client" from a loading.tsx
            (its chunk would go out without the CSP nonce). */}
        <DetailHeaderBody
          kicker="Enfrentamiento"
          meta={
            <>
              <b>Cualquier pareja</b> · el cara a cara sale al instante
            </>
          }
          title="Arma tu enfrentamiento UFC"
          sub="Fija las esquinas roja y azul: récords, físico, golpeo y grappling lado a lado. Después, la predicción del modelo con su porqué."
        />
        <div className="wrap" aria-hidden="true">
          <div className="pick__in">
            <PickCorner corner={CORNERS[0]} />
            <div className="pick__vs">
              <VsGlove size={46} />
            </div>
            <PickCorner corner={CORNERS[1]} />
          </div>
        </div>
      </section>
      <section className="band air enf-void" aria-hidden="true">
        <div className="wrap">
          <Rotulo
            title="Construye tu enfrentamiento"
            meta={
              <>
                <b>Dos esquinas</b> · cualquier pareja, de cualquier época
              </>
            }
          />
          <div className="void__grid">
            {CORNERS.map((corner) => (
              <div key={corner.side} className={corner.slot}>
                <span className="slot__q">?</span>
                <span className={corner.plate}>{corner.label}</span>
                <b>Elige luchador</b>
                <span>Escribe un nombre arriba o toca aquí</span>
              </div>
            ))}
          </div>
          <p className="void__p">
            Elige dos luchadores para ver el cara a cara con récords, físico, golpeo y grappling, además del historial
            directo y la predicción del modelo.
          </p>
          <div className="void__acts">
            {/* «Ver la plantilla» (.btn, 48 px). */}
            <span className="sk h-12 w-52" />
          </div>
        </div>
      </section>
    </div>
  );
}
