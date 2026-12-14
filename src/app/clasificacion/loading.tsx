import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ListHeader } from "@/components/broadcast/list-header";
import { Rotulo } from "@/components/broadcast/rotulo";
import { GROUP_LABEL, type DivisionGroup } from "@/lib/ranking-jumps";

import "./clasificacion.css";

// Loading UI for /clasificacion (final/carga.html, «Cargando la clasificación…»):
// the real h1 and the shapes of what is coming, drawn with the system's own
// pieces. The page's one h1 is already the one it will have, and the status
// line tells a screen reader what is loading. The jump strip wears the bar's
// own classes (globals.css, .ranking-jumpbar), so it is exactly as tall and
// the cards below do not move when the page swaps in.

const LABELS: [label: string, startOf?: DivisionGroup][] = [
  ["P4P", "p4p"],
  ["P4P (F)"],
  ["Mosca", "men"],
  ["Gallo"],
  ["Pluma"],
  ["Ligero"],
  ["Wélter"],
  ["Medio"],
  ["Semipesado"],
  ["Pesado"],
  ["Paja (F)", "women"],
  ["Mosca (F)"],
  ["Gallo (F)"],
];

// <div>s, not ol > li: the e2e specs wait for `main ol > li` to know the real
// lists are in, and the skeleton must not answer for them (loading.test.ts).
function SkeletonList() {
  return (
    <div className="rks rks--p4p" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, i) => (
        // .rk--mc: the half-body row's own height (ranking-body-photo.tsx),
        // so the lists do not move when the page swaps in.
        <div key={i} className="rk rk--mc">
          <span className="rk__n num num-l">{i + 1}</span>
          <span className="sk sk-face" />
          <span className="rk__who">
            <span className="sk sk-name" />
            <span className="sk sk--plate" />
          </span>
          <span className="sk sk--t sk-rec" />
          <span />
        </div>
      ))}
    </div>
  );
}

export default function ClasificacionLoading() {
  return (
    <div className="clasif cl-load" aria-busy="true">
      <p className="sr" role="status">
        Cargando la clasificación…
      </p>
      {/* The page's own header piece, so the skeleton cannot drift from it.
          The headline is a <p> (Titular): the placeholder bars are spans. */}
      <ListHeader
        title="Clasificación"
        meta="Rankings oficiales de la UFC · actualizados el …"
        headline={
          <span className="sk-tits" aria-hidden="true">
            <span className="sk" />
            <span className="sk" />
            <span className="sk sk--t" />
          </span>
        }
      />

      <div className="air ranking-jumpbar" aria-hidden="true">
        <div className="jump__in">
          <ul className="ranking-jumpbar-list">
            {LABELS.map(([label, startOf], i) => (
              <li key={label} data-group-start={startOf && i > 0 ? "" : undefined}>
                {startOf ? <span className="jump__g">{GROUP_LABEL[startOf]}</span> : null}
                <span className="ranking-jumpbar-link">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <JaulaBand className="p4pband">
        <Rotulo title="Libra por libra" meta="Los mejores sin mirar el peso" />
        <div className="sk-tits sk-tits--2" aria-hidden="true">
          <span className="sk" />
          <span className="sk sk--t" />
        </div>
        <div className="ppg">
          {["Masculino", "Femenino"].map((title) => (
            <div key={title} className="dv">
              <div className="dv__h">
                <h3>{title}</h3>
                <span className="lbl">Top 15</span>
              </div>
              <SkeletonList />
            </div>
          ))}
        </div>
      </JaulaBand>
    </div>
  );
}
