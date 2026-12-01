import { LIVE_ROW_LAYOUT } from "@/components/live/live-bout-row";

// Route CSS of /en-vivo, all under .dir: the same list as page.tsx.
import "./directo-cabecera.css";
import "./directo-duelo.css";
import "./directo-pelicula.css";
import "./directo-fila.css";
import "./directo-bandas.css";
import "./directo-sin.css";
import "./directo-cae.css";
import "./directo-pagina.css";

// Loading UI of /en-vivo (tanda 6b, piece B7; final/v2/carga.html, «EN
// DIRECTO»), drawn with the system's .sk blocks under .carga (the grey and the
// shine of retransmision.css) and no <h1>:
// - the block AHORA (.dks), with its height reserved (amendment 14): the
//   header, the state line and the grid of the duel's stage beside the player's
//   16:9 box (one column at ≤ 900 px). Its sizes live in directo-fila.css and
//   follow the mock-up's .ahora__g, so the video does not jump when the page
//   arrives;
// - the card: rows with the SAME boxes as LiveBoutRow (LIVE_ROW_LAYOUT), so the
//   grid of directo-fila.css lays both out alike. Not links and no fold (D3).
//   Every text bar of a row is a .sk--l, ONE line of the real text it stands
//   for (1lh of its box: the method + its <small>, the name + the record…), so
//   a skeleton row is as tall as the real one. A bare .sk--t has no height
//   under .carga: directo-fila.css gives it 12 px (the mock-up's) for the
//   block AHORA only.
// loading.test.ts checks both against the real row.

const L = LIVE_ROW_LAYOUT;

function Corner({ side }: { side: "r" | "b" }) {
  return (
    <span className={L.corner[side]}>
      <span className="sk sk--o res" />
      <span className={L.face}>
        <span className="sk dks__face" />
      </span>
      <span className={L.name}>
        <span className="sk sk--l dks__nmr" />
        <small>
          <span className="sk sk--l dks__rec" />
        </small>
      </span>
    </span>
  );
}

function RowSkeleton() {
  return (
    <li>
      <div className={`${L.row} fr--pend`} data-skeleton-row>
        <span className={L.state}>
          <span className="sk sk--plate dks__plate" />
          <span className="sk sk--l dks__line" />
        </span>
        <Corner side="r" />
        <span className={L.vs}>vs</span>
        <Corner side="b" />
        <span className={L.info}>
          <span className={L.method}>
            <span className="sk sk--l dks__line" />
            <small>
              <span className="sk sk--l dks__sub" />
            </small>
          </span>
          <span className={`${L.time} fr__t--0`}>
            <span className="sk sk--l dks__line" />
          </span>
          <span className={L.pick}>
            <span className="sk sk--l dks__line" />
          </span>
        </span>
      </div>
    </li>
  );
}

function StageCorner() {
  return (
    <span className="dks__c">
      <span className="sk sk--plate" />
      <span className="sk dks__nm" />
      <span className="sk dks__xl" />
    </span>
  );
}

export default function LivePageLoading() {
  return (
    <div className="dir carga" aria-busy="true">
      {/* AHORA: the header, the state line, the duel and the player. */}
      <section className="dks" aria-hidden="true">
        <div className="wrap">
          <div className="dks__top">
            <span className="dks__ev">
              <span className="sk dks__h" />
              <span className="dks__meta">
                <span className="sk sk--t" />
                <span className="sk sk--t" />
                <span className="sk sk--t" />
              </span>
            </span>
            <span className="dks__cnt">
              <span className="sk sk--t" />
              <span className="sk sk--o dks__pill" />
            </span>
          </div>
          <div className="dks__now">
            <span className="dks__b">
              <span className="sk sk--plate" />
              <span className="sk sk--t" />
            </span>
            <span className="dks__r">
              <span className="dks__rs">
                <span className="sk sk--o" />
                <span className="sk sk--o" />
                <span className="sk" />
              </span>
              <span className="sk dks__clk" />
            </span>
          </div>
          <div className="dks__g">
            <span className="dks__stage">
              <span className="dks__sides">
                <StageCorner />
                <StageCorner />
              </span>
              <span className="sk sk--t dks__k" />
              <span className="dks__bar">
                <span className="sk" />
                <span className="sk" />
              </span>
            </span>
            <span className="dks__side">
              <span className="sk dks__mon" />
              <span className="sk sk--t" />
              <span className="sk sk--t" />
              <span className="sk dks__pr" />
            </span>
          </div>
        </div>
      </section>

      {/* The card: the main card's rows, then the prelims'. */}
      <section className="dks__card" aria-hidden="true">
        <div className="wrap">
          {Array.from({ length: 2 }).map((_, s) => (
            <div key={s} className="dks__grp">
              <span className="sk sk--t dks__gh" />
              <ol className={`${L.board} board--sk`}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <RowSkeleton key={i} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
