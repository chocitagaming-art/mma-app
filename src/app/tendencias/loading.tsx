import { ListHeader } from "@/components/broadcast/list-header";

import "./tendencias.css";

// Loading UI for /tendencias (s22, tanda 4, final/tendencias.html; r-15): the
// real h1 in the same cage band with its meta line, the headline and its lede
// as lines of their own text (.sk--l) and the four tabs' frame, then the lead
// story with the three at its side and the river of cards, drawn with the
// page's own boxes (.top > .lead + .side > .story, .river > .card with
// .card__m and .card__b), so nothing jumps when the page swaps in. The blocks
// are the system's .sk (r-15: shadcn's <Skeleton> was the old template), which
// wear the shine of retransmision.css §17.
//
// 🪤 It is drawn as «Todo» with a lead story (what production serves when the
// newest item is a news story). <div>s, not ol > li: specs that wait for the
// river's items must not be answered by the skeleton.

// A headline of a story or a card: three lines, two at 641-1023 on the side.
function Lines({ twoMid = false }: { twoMid?: boolean }) {
  return (
    <>
      <span className="sk sk--l w-full" />
      <span className="sk sk--l w-[90%]" />
      <span className={twoMid ? "sk sk--l w-[55%] min-[641px]:max-[1023px]:hidden" : "sk sk--l w-[55%]"} />
    </>
  );
}

export default function TendenciasLoading() {
  return (
    <div className="tnd carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando las tendencias…
      </p>
      <ListHeader
        className="th"
        title="Tendencias"
        meta={
          <span aria-hidden="true">
            <span className="sk sk--l block w-[80ch] max-w-[calc(100vw-32px)]" />
            <span className="sk sk--l w-[70%] min-[641px]:hidden" />
            <span className="sk sk--l w-[40%] min-[641px]:hidden" />
          </span>
        }
        headline={
          <span aria-hidden="true">
            <span className="sk sk--l w-[16ch] max-w-full" />
          </span>
        }
        lede={
          <span aria-hidden="true">
            <span className="sk sk--l w-full" />
            <span className="sk sk--l w-[80%]" />
            <span className="sk sk--l w-[40%] min-[1024px]:hidden" />
          </span>
        }
        controls={
          <div className="ftabs" aria-hidden="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <span key={i} className="ftab">
                <span className="sk h-4 w-16" />
              </span>
            ))}
          </div>
        }
      />
      <section className="band panel-band" aria-hidden="true">
        <div className="wrap">
          <div className="top">
            <div className="lead">
              <div className="lead__img">
                <span className="sk sk--ph size-full" />
              </div>
              <div className="lead__cap">
                <span className="sk sk--plate" />
                <h2>
                  <span className="sk sk--l w-[90%]" />
                  <span className="sk sk--l w-[60%]" />
                </h2>
                <p className="meta">
                  <span className="sk sk--l w-[18ch]" />
                </p>
              </div>
            </div>
            <div className="side">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="story">
                  <div className="story__img">
                    <span className="sk sk--ph size-full" />
                  </div>
                  <div>
                    <span className="sk sk--plate" />
                    <h3>
                      <Lines twoMid />
                    </h3>
                    <p className="meta">
                      <span className="sk sk--l w-[16ch] max-w-full" />
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="river">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex min-w-0 max-[640px]:border-b max-[640px]:border-(--rule)">
                <div className="card">
                  <div className="card__m">
                    <span className="sk sk--ph size-full" />
                  </div>
                  <div className="card__b">
                    <span className="sk sk--plate" />
                    <h3>
                      <Lines />
                    </h3>
                    <p className="meta">
                      <span className="sk sk--l w-[16ch] max-w-full" />
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
