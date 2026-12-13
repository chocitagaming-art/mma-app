// Loading UI for the home page (/), final/v2/carga.html?vista=portada: the
// first screen of the new home drawn with the system's own shapes (.sk,
// retransmision.css «d-1 Portada: esqueleto»), in the home's order and with
// its geometry: the ticker, the C header over the arena (the h1's fixed text,
// painted as a <p>, the search box, two buttons, both corners and the «Próxima
// velada» panel), the tape, and Resultados with its board rows. The stage
// measures what the real one does (.cara--portada's --stage), so nothing jumps
// when the page swaps in.
//
// Since d-9 it is the (portada) route group's loading.tsx, NOT the root's: the
// root one (app/loading.tsx) is the first fallback of every route, and React
// 19.2 holds it up to 300 ms, so /fights or /en-vivo opened cold showed this
// skeleton. Here it only covers the home, which is ISR and whose header logo
// prefetches it whole, so it hardly ever gets to show.
//
// <div>s, not ol > li: no spec that waits for the real board may be answered
// by the skeleton (loading.test.ts). Only <Skeleton>-free markup: the shine of
// .sk lives in retransmision.css §17.

const TAPE_CELLS = 7;
const BOARD_ROWS = 5;

function Corner({ side }: { side: "r" | "b" }) {
  return (
    <div className={`pcarga__f pcarga__f--${side}`} aria-hidden="true">
      <span className="sk pcarga__fig" />
      <span className={`pcarga__l3${side === "b" ? " pcarga__l3--b" : ""}`}>
        <span className="sk sk--plate pcarga__l3p" />
        <span className="sk pcarga__l3n" />
        <span className="sk pcarga__l3s" />
      </span>
    </div>
  );
}

function BoardRow() {
  const fighter = (side: "r" | "b") => (
    <span className={`fr__f fr__f--${side}`}>
      <span className="sk sk--o pcarga__res" />
      <span className="pcarga__fn">
        <span className="sk" />
        <span className="sk sk--t" />
      </span>
    </span>
  );
  return (
    <div className="fr">
      <span className="fr__div">
        <span className="sk sk--t" />
      </span>
      {fighter("r")}
      <span className="fr__vs">vs</span>
      {fighter("b")}
      <span className="fr__info">
        <span className="fr__m">
          <span className="sk sk--t" />
        </span>
        <span className="fr__t">
          <span className="sk sk--t" />
        </span>
        <span className="fr__p">
          <span className="sk sk--t" />
        </span>
      </span>
    </div>
  );
}

export default function HomeLoading() {
  return (
    <div className="pcarga" aria-busy="true">
      <p className="sr" role="status">
        Cargando la portada…
      </p>

      {/* The ticker: label, three results, «▶ Shorts» and the pause button */}
      <div className="pcarga__tk" aria-hidden="true">
        <span className="pcarga__tkl">
          <span className="sk sk--t" />
        </span>
        <span className="pcarga__tkrun">
          {Array.from({ length: 3 }).map((_, i) => (
            <span key={i} className="pcarga__tki">
              <span className="sk sk--t" />
              <span className="sk sk--t" />
            </span>
          ))}
        </span>
        <span className="pcarga__tksh" />
        <span className="pcarga__tkp" />
      </div>

      {/* The C header over the arena (always dark, like the real one) */}
      <section className="pcarga__cx air dark" aria-label="Cabecera de la portada">
        <div className="pcarga__foto" aria-hidden="true" />
        <div className="pcarga__velo" aria-hidden="true" />
        <div className="wrap pcarga__stage">
          <Corner side="r" />
          <div className="pcarga__top">
            {/* A <p>, not the h1: skeleton and page live together for a moment
                while the page swaps in, and the page brings the real h1. */}
            <p className="pcarga__h">
              Estadísticas
              <br />
              y <em>predicciones</em>
              <br />
              <span className="ln--s">de cada combate de la UFC</span>
            </p>
            <p className="pcarga__p">Cara a cara, cuotas de las casas y resultados en directo, en español.</p>
            <span className="sk pcarga__search" aria-hidden="true" />
            <span className="pcarga__act" aria-hidden="true">
              <span className="sk sk--btn" />
              <span className="sk sk--btn sk--o" />
            </span>
          </div>
          <Corner side="b" />
          <div className="pcarga__next">
            <div className="panel">
              <header className="rotulo rotulo--major pcarga__rot">
                <span className="rotulo__w">
                  <p className="rotulo__t">Próxima velada</p>
                </span>
              </header>
              <span className="sk sk--t pcarga__meta" aria-hidden="true" />
              <span className="pcarga__clk" aria-hidden="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <span key={i}>
                    <span className="sk" />
                    <span className="sk sk--t" />
                  </span>
                ))}
              </span>
              <span className="sk sk--t pcarga__sub" aria-hidden="true" />
              <span className="pcarga__preds" aria-hidden="true">
                <span className="sk sk--t" />
                <span className="sk sk--t" />
                <span className="sk" />
                <span className="sk" />
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* The tape: seven cells (record, ranking, height, reach, age, stance, odds) */}
      <section className="band band--tight" aria-hidden="true">
        <div className="wrap">
          <div className="pcarga__tape">
            {Array.from({ length: TAPE_CELLS }).map((_, i) => (
              <span key={i}>
                <span className="sk sk--t" />
                <span className="sk sk--t" />
                <span className="sk sk--t" />
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Resultados: the rótulo is real, the headline and the board rows are not yet */}
      <section className="band" aria-label="Resultados">
        <div className="wrap">
          <header className="rotulo rotulo--major">
            <span className="rotulo__w">
              <h2 className="rotulo__t">Resultados</h2>
            </span>
          </header>
          <div className="pcarga__tits" aria-hidden="true">
            <span className="sk" />
            <span className="sk" />
            <span className="sk sk--t" />
          </div>
          <div className="board pcarga__board" aria-hidden="true">
            {Array.from({ length: BOARD_ROWS }).map((_, i) => (
              <BoardRow key={i} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
