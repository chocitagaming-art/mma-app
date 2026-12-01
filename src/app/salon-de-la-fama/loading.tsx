import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";

import "./salon.css";

// Loading UI for /salon-de-la-fama (d-10, final/carga.html § LIST HEADER): the
// list header over the cage with its headline and lede as lines of text
// (.sk--l), the newest class (four faces), then the wall band with the three
// wings and a grid of square faces, the page's own classes (.clase__l, .alas,
// .muro, .pt) so nothing jumps when the page swaps in. Before it, the Salón
// showed the HOME's skeleton (src/app/loading.tsx).
//
// 🪤 The name is painted as a <p>, NOT an <h1>, and the band is NOT `lh hof`:
// while the page streams in, this skeleton and the real page live together in
// the same HTML for a moment, and the page must keep ONE h1 and ONE header
// band (salon-page.test.ts and e2e/salon.spec.ts count them, as the home does).
//
// <div>s, not ol > li, and no data-hof-*: the e2e specs wait for the real wall.

// The tab names, as on the page (WING_LABEL in lib/hall-of-fame-display.ts,
// not imported: it would pull the photo tables into this tiny skeleton).
const WINGS = ["Ala Moderna", "Ala Pionera", "Ala Contribuidora"];

function Face() {
  return <span className="sk sk--ph aspect-square w-full" />;
}

export default function SalonLoading() {
  return (
    <div className="hof-load carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando el Salón de la Fama…
      </p>
      <JaulaBand className="lh hof-load__h">
        <Rotulo
          as="p"
          title="Salón de la Fama"
          meta={<span className="sk sk--l inline-block w-[24ch] max-w-full align-top" aria-hidden="true" />}
        />
        <Titular
          className="lh__t"
          lede={
            <span aria-hidden="true">
              <span className="sk sk--l w-full" />
              <span className="sk sk--l w-[85%]" />
              <span className="sk sk--l w-[40%] min-[1024px]:hidden" />
            </span>
          }
        >
          <span aria-hidden="true">
            <span className="sk sk--l w-[20ch] max-w-full" />
            <span className="sk sk--l w-[14ch] max-w-full" />
          </span>
        </Titular>
        <div className="clase lh__ctl" aria-hidden="true">
          <p className="clase__h">
            <span className="sk sk--l w-[12ch]" />
          </p>
          <div className="clase__l">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="ins">
                <Face />
                <span className="sk sk--l w-[10ch] max-w-full" />
                <span className="sk h-8 w-[80%]" />
              </div>
            ))}
          </div>
        </div>
      </JaulaBand>

      <section className="band hof-wall" aria-hidden="true">
        <div className="wrap">
          <Rotulo as="p" title="Las alas" meta="Por año de entrada, de la más nueva a la más antigua" />
          <div className="alas">
            <div className="alas__tl">
              {WINGS.map((wing) => (
                <span key={wing} className="alas__sk">
                  {wing}
                </span>
              ))}
            </div>
          </div>
          <div className="hof-panel">
            <p className="titular titular--b">
              <span className="sk sk--l w-[26ch] max-w-full" />
              <small>
                <span className="sk sk--l w-[18ch] max-w-full" />
              </small>
            </p>
            <div className="muro">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="pt">
                  <Face />
                  <span className="sk sk--l w-[80%]" />
                  <span className="sk sk--l w-[50%]" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
