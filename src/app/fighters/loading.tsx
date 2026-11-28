import { ListHeader } from "@/components/broadcast/list-header";

import "./fighters.css";

// Loading UI for /fighters (final/carga.html, «Cargando la plantilla…»): the
// real h1 and the shapes of what is coming, drawn with the system's own pieces.
// The labels of the console are real («Buscar», «Categoría de peso»…) and the
// boxes empty: the visitor knows what they will be able to do before the data
// arrives. Same grid and heights as the page, so nothing jumps when it swaps in.
//
// <div>s, not ol > li: the roster's specs wait for the real cards, and the
// skeleton must not answer for them (loading.test.ts).

const FIELDS = ["Categoría de peso", "Nacionalidad", "Guardia", "Ordenar por"];

function Icon({ d }: { d: string }) {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d={d} />
    </svg>
  );
}

export default function FightersLoading() {
  return (
    <div className="lucha" aria-busy="true">
      <p className="sr" role="status">
        Cargando la plantilla…
      </p>
      <ListHeader
        title="Luchadores"
        meta="Plantilla de la UFC · ¿buscas leyendas? Salón de la Fama"
        headline={
          <span className="sk-tits" aria-hidden="true">
            <span className="sk" />
            <span className="sk" />
            <span className="sk sk--t" />
          </span>
        }
        controls={
          <>
            <div className="fbs" aria-hidden="true">
              <span className="fbs__f fbs__f--q">
                <span className="lbl">Buscar</span>
                <span className="fbs__box">
                  <Icon d="M17 17l3.5 3.5M11 17.5a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z" />
                  <span className="sk sk--t" />
                </span>
              </span>
              {FIELDS.map((label) => (
                <span key={label} className="fbs__f">
                  <span className="lbl">{label}</span>
                  <span className="fbs__box">
                    <span className="sk sk--t" />
                    <Icon d="m6 9 6 6 6-6" />
                  </span>
                </span>
              ))}
              <span className="fbs__m">
                <span className="lbl">Filtros y orden</span>
                <Icon d="m6 9 6 6 6-6" />
              </span>
            </div>
            <span className="sk sk--t fbs__count" aria-hidden="true" />
          </>
        }
      />
      <section className="band roster" aria-label="Plantilla">
        <div className="wrap">
          <div className="fcs" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i}>
                <span className="sk fcs__img" />
                <span className="fcs__b">
                  <span className="sk sk--plate" />
                  <span className="sk fcs__n" />
                  <span className="fcs__m">
                    <span className="sk" />
                    <span className="sk sk--t" />
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
