import { LIVE_ROW_LAYOUT } from "@/components/live/live-row-layout";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";

// Route CSS of /en-vivo, all under .dir: the same list as page.tsx.
import "./directo-cabecera.css";
import "./directo-duelo.css";
import "./directo-pelicula.css";
import "./directo-fila.css";
import "./directo-bandas.css";
import "./directo-sin.css";
import "./directo-cae.css";
import "./directo-pagina.css";
import "./directo-revive.css";

// Loading UI of /en-vivo (tanda 6b, piece B7; final/v2/carga.html, «EN
// DIRECTO»), drawn with the system's .sk blocks under .carga (the grey and the
// shine of retransmision.css) and no <h1>:
// - the ticker's band (45 px, the real one's .ticker box) and the block AHORA
//   (.dks), with its height reserved (amendment 14). The block IS the page's:
//   .ahora > .wrap.ahora__g with an .ev, a .st, the duel's stage (area duel),
//   the player's cell (.tvw, edge to edge at ≤ 900 px) and the odds (area pr),
//   so directo-pagina.css and directo-cabecera.css lay it out as the page at
//   every width and the video lands where the skeleton's monitor was (P0-4,
//   2-dic: before, the ticker was missing and .dks__top was not .ev's height,
//   and the player fell 26-105 px below the monitor). Only the grey bars'
//   widths and the stage's height live in directo-fila.css; on the phone the
//   stage reserves the duel's own rule (--dir-duel-h). The monitor sits in the
//   player's own column (LIVE_PLAYER_COLUMN.page, as EventLiveEmbed draws it):
//   at 769-900 px .tvw bleeds to the edges but the player stays 768 px wide;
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
      <span className={L.mark}>
        <span className="sk sk--o res" />
      </span>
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
      {/* The ticker's band: the real one is 45 px tall at every width and is there in every state. */}
      <div className="ticker dks__tk" aria-hidden="true" />
      {/* AHORA: the event, the state line, the duel, the player and the odds, in the page's grid. */}
      <section className="ahora air dks" aria-hidden="true">
        <div className="wrap ahora__g">
          {/* The event: the h1's line and the meta's (one grey bar per line, 1lh of the real
              text), and the side's two counts and plate. */}
          <div className="ev">
            <div>
              {/* The h1: three «words» as long as a usual name's («UFC Fight Night:»,
                  «Prochazka vs.», «Stirling»), so it takes two lines where the real one does. */}
              <p className="ev__h">
                <span className="sk sk--l dks__w" />
                <span className="sk sk--l dks__w" />
                <span className="sk sk--l dks__w" />
              </p>
              <ul className="ev__meta">
                <li>
                  <span className="sk sk--l dks__m1" />
                </li>
                <li>
                  <span className="sk sk--l dks__m2" />
                </li>
                <li>
                  <span className="sk sk--l dks__m3" />
                </li>
              </ul>
            </div>
            <div className="ev__side">
              <p className="ev__cnt">
                <span className="sk sk--l dks__c1" />
              </p>
              <p className="ev__cnt">
                <span className="sk sk--l dks__c2" />
              </p>
              <span className="sk sk--plate dks__pill" />
            </div>
          </div>
          {/* The state line IS a .st (P0-4): the real one's boxes, one grey bar per line, so
              directo-cabecera.css gives it the real one's reserved rows at every width. */}
          <div className="st">
            <div className="st__l">
              <div className="st__pl">
                <span className="plate plate--dim">
                  <span className="sk sk--l dks__stp" />
                </span>
              </div>
              <p className="st__t">
                <span className="sk sk--l dks__stt" />
              </p>
            </div>
            <div className="st__r">
              <ol className="rounds">
                <li className="rd" />
                <li className="rd" />
                <li className="rd" />
              </ol>
              <div className="espn">
                <p className="lbl">
                  <span className="sk sk--l dks__lb" />
                </p>
                <span className="num num-l">
                  <span className="sk sk--l dks__clk" />
                </span>
                <small>
                  <span className="sk sk--l dks__sm" />
                </small>
              </div>
            </div>
            <p className="fresh st__fresh">
              <span className="sk sk--l dks__fr" />
            </p>
          </div>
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
          <div className="tvw">
            <div className={`mx-auto w-full ${LIVE_PLAYER_COLUMN.page}`}>
              <span className="sk dks__mon" />
            </div>
          </div>
          <span className="dks__side">
            <span className="sk sk--t" />
            <span className="sk sk--t" />
            <span className="sk dks__pr" />
          </span>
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
