import "./evento.css";

// Loading UI for /eventos/[id] in the Retransmisión design (s22, tanda 4,
// «evento»), drawn with the page's own boxes so the card lands where the
// skeleton was (page.tsx): the main event's face-off (final/v2/evento-
// proximo.html §1: the header in its head, the two photo boxes at their fixed
// heights, the centre panel, the tape and, in the foot, the poster beside the
// buttons), then the headline over the card and its rows (.board > li > .fr)
// with the faces on their plates ([n-21]: the same .fr__av
// rule as the real row, so nothing jumps) and the 44 px fold button.
//
// 🪤 It cannot know which event is coming: it is drawn as an UPCOMING one with
// a known main event (the way into this page is almost always «Próximos» on
// /eventos). A past one has a shorter header (the headline and the winner on
// the cage); e2e/evento-caras.spec.ts measures skeleton against page on an
// upcoming event.

function Corner({ side }: { side: "r" | "b" }) {
  return (
    <span className={`fr__f fr__f--${side}`}>
      {/* caras-busto: the same 76/60 px column as the real bust, so nothing jumps */}
      <span className="fr__av fr__av--bust">
        <span className="sk size-full" />
      </span>
      <span className="fr__n">
        <span className="sk h-[1.1em] w-32 max-w-full" />
        <small>
          <span className="sk h-3 w-20" />
        </small>
      </span>
    </span>
  );
}

function RowSkeleton() {
  return (
    <li>
      <div className="fr" data-skeleton-row>
        <span className="fr__div">
          <span className="sk h-3 w-16" />
        </span>
        <Corner side="r" />
        <span className="fr__vs">vs</span>
        <Corner side="b" />
        <span className="fr__info">
          <span className="fr__p">
            <span className="sk h-8 w-36" />
          </span>
          <span className="tog" aria-hidden="true" />
        </span>
      </div>
    </li>
  );
}

function FaceOffCorner({ side }: { side: "r" | "b" }) {
  return (
    <div className={side === "r" ? "cara__c cara__c--r" : "cara__c cara__c--b"}>
      <div className="cara__ph">
        <span className="sk size-full opacity-40" />
      </div>
      <div className={side === "r" ? "l3 l3--r" : "l3 l3--b"}>
        <span className="sk h-5 w-28" />
        <span className="sk h-12 w-44 max-w-full" />
        <span className="sk h-4 w-32 max-w-full" />
      </div>
    </div>
  );
}

// The tape of an upcoming main event in its week (buildTapeRows): Récord,
// Última pelea, Altura, Peso (from the weigh-in), Alcance, Pierna, Edad and
// Guardia. Two lines of four on a wide foot, a list on a phone.
const TAPE_CELLS = 8;

export default function EventDetailLoading() {
  return (
    <div className="evd carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando el evento…
      </p>
      <section className="cara air" data-skeleton-face-off>
        <div className="wrap cara__head">
          <div className="dh">
            {/* The back link: 44 px tall. */}
            <div className="back">
              <span className="sk h-4 w-24" />
            </div>
            {/* The series' rótulo («UFC Fight Night»): «Próxima velada» is the panel's. */}
            <div className="rotulo">
              <span className="sk h-9 w-56 max-w-full" />
              {/* The meta line: series · date · venue · bouts (two lines on a phone). */}
              <p className="rotulo__m">
                <span className="sk h-3 w-[30rem] max-w-full" />
                <span className="sk mt-1 h-3 w-40 sm:hidden" />
              </p>
            </div>
            <p className="dh__h">
              <span className="sk h-[0.85em] w-[14ch] max-w-full" />
            </p>
            {/* The headline from the main event, and its lede. */}
            <div className="titular titular--b ev-titular">
              <span className="sk h-[0.95em] w-[24ch] max-w-full" />
              <span className="sk h-[0.95em] w-[16ch] max-w-full" />
              <small>
                <span className="sk h-6 w-[40ch] max-w-full" />
              </small>
            </div>
          </div>
        </div>
        <div className="wrap cara__grid cara__grid--io">
          <FaceOffCorner side="r" />
          <div className="cara__mid">
            <span className="vs block" aria-hidden="true" />
            <div className="panel">
              {/* «Próxima velada», the countdown (taller on a phone) and the bar. */}
              <span className="sk h-10 w-48 max-w-full" />
              {/* its date and, under it, «hora de España» (juez-6) */}
              <span className="sk mt-1 h-8 w-56 max-w-full" />
              <span className="sk mt-3 h-36 w-full md:h-24" />
              {/* the odds bar («Favorito de las casas», 75 px): 56 was the card with no odds yet */}
              <span className="sk mt-3 h-20 w-full" />
            </div>
          </div>
          <FaceOffCorner side="b" />
        </div>
        <div className="cara__base">
          <div className="wrap cara__foot">
            <div className="ctape ctape--fit" data-wide={TAPE_CELLS} data-mid={TAPE_CELLS / 2}>
              {Array.from({ length: TAPE_CELLS }).map((_, i) => (
                <div className="ctape__c" key={i}>
                  <span className="k lbl">&nbsp;</span>
                  <span className="v l">&nbsp;</span>
                  <span className="v r">&nbsp;</span>
                </div>
              ))}
            </div>
            <div className="ev-act">
              <figure className="ev-poster" data-skeleton-poster>
                <span className="sk aspect-[16/9] w-full" />
                <figcaption>&nbsp;</figcaption>
              </figure>
              <div>
                <div className="ev-when">
                  <span className="sk h-4 w-64 max-w-full" />
                </div>
                {/* Predecir, Seguir la velada, Dónde verlo (no «Entradas» since r-7). */}
                <div className="ev-act__btns">
                  <span className="sk h-12 w-44" />
                  <span className="sk h-12 w-40" />
                  <span className="sk h-12 w-36" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          {/* «Cartelera» and its bouts (ev-8). */}
          <div className="rotulo">
            <span className="sk h-8 w-32" />
            <span className="sk h-3 w-64 max-w-full" />
          </div>
          {/* The headline over the card: three lines on a phone; from 1024, two with
              odds and three without (the night with its two days): halfway. */}
          <div className="card-top">
            <div className="titular titular--b">
              <span className="sk h-[0.95em] w-[28ch] max-w-full" />
              <span className="sk h-[0.95em] w-[22ch] max-w-full" />
              <span className="sk h-[0.95em] w-[12ch] max-w-full lg:hidden" />
              <small>
                <span className="sk h-16 w-[44ch] max-w-full" />
              </small>
            </div>
          </div>
          <div className="grp">
            <span className="sk h-6 w-48" />
          </div>
          <ol className="board board--next">
            {Array.from({ length: 6 }).map((_, i) => (
              <RowSkeleton key={i} />
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
