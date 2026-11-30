import { Skeleton } from "@/components/ui/skeleton";

import "./evento.css";

// Loading UI for /eventos/[id] in the Retransmisión design (s22, tanda 4,
// «evento»), drawn with the page's own boxes so the card lands where the
// skeleton was (page.tsx): the main event's face-off (final/v2/evento-
// proximo.html §1: the header in its head, the two photo boxes at their fixed
// heights, the centre panel, the tape and, in the foot, the poster beside the
// buttons), then the headline over the card and its rows (.board > li > .fr)
// with the 56 px faces (52 on a phone, r-9 30-nov-2026: the same .fr__av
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
      <span className="fr__av">
        <Skeleton className="size-full rounded-none" />
      </span>
      <span className="fr__n">
        <Skeleton className="h-[1.1em] w-32 max-w-full rounded-none" />
        <small>
          <Skeleton className="h-3 w-20 rounded-none" />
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
          <Skeleton className="h-3 w-16 rounded-none" />
        </span>
        <Corner side="r" />
        <span className="fr__vs">vs</span>
        <Corner side="b" />
        <span className="fr__info">
          <span className="fr__p">
            <Skeleton className="h-8 w-36 rounded-none" />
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
        <Skeleton className="size-full rounded-none opacity-40" />
      </div>
      <div className={side === "r" ? "l3 l3--r" : "l3 l3--b"}>
        <Skeleton className="h-5 w-28 rounded-none" />
        <Skeleton className="h-12 w-44 max-w-full rounded-none" />
        <Skeleton className="h-4 w-32 max-w-full rounded-none" />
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
    <div className="evd" aria-busy="true">
      <section className="cara air" data-skeleton-face-off>
        <div className="wrap cara__head">
          <div className="dh">
            {/* The back link: 44 px tall. */}
            <div className="back">
              <Skeleton className="h-4 w-24 rounded-none" />
            </div>
            {/* The series' rótulo («UFC Fight Night»): «Próxima velada» is the panel's. */}
            <div className="rotulo">
              <Skeleton className="h-9 w-56 max-w-full rounded-none" />
              {/* The meta line: series · date · venue · bouts (two lines on a phone). */}
              <p className="rotulo__m">
                <Skeleton className="h-3 w-[30rem] max-w-full rounded-none" />
                <Skeleton className="mt-1 h-3 w-40 rounded-none sm:hidden" />
              </p>
            </div>
            <p className="dh__h">
              <Skeleton className="h-[0.85em] w-[14ch] max-w-full rounded-none" />
            </p>
            {/* The headline from the main event, and its lede. */}
            <div className="titular titular--b ev-titular">
              <Skeleton className="h-[0.95em] w-[24ch] max-w-full rounded-none" />
              <Skeleton className="h-[0.95em] w-[16ch] max-w-full rounded-none" />
              <small>
                <Skeleton className="h-6 w-[40ch] max-w-full rounded-none" />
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
              <Skeleton className="h-10 w-48 max-w-full rounded-none" />
              <Skeleton className="mt-3 h-36 w-full rounded-none md:h-24" />
              <Skeleton className="mt-3 h-14 w-full rounded-none" />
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
                <Skeleton className="aspect-[16/9] w-full rounded-none" />
                <figcaption>&nbsp;</figcaption>
              </figure>
              <div>
                <div className="ev-when">
                  <Skeleton className="h-4 w-64 max-w-full rounded-none" />
                </div>
                {/* Predecir, Seguir la velada, Dónde verlo (no «Entradas» since r-7). */}
                <div className="ev-act__btns">
                  <Skeleton className="h-12 w-44 rounded-none" />
                  <Skeleton className="h-12 w-40 rounded-none" />
                  <Skeleton className="h-12 w-36 rounded-none" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          {/* The headline over the card: three lines on a phone, two from 1024. */}
          <div className="card-top">
            <div className="titular titular--b">
              <Skeleton className="h-[0.95em] w-[28ch] max-w-full rounded-none" />
              <Skeleton className="h-[0.95em] w-[22ch] max-w-full rounded-none" />
              <Skeleton className="h-[0.95em] w-[12ch] max-w-full rounded-none lg:hidden" />
              <small>
                <Skeleton className="h-12 w-[44ch] max-w-full rounded-none" />
              </small>
            </div>
          </div>
          <div className="grp">
            <Skeleton className="h-6 w-48 rounded-none" />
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
