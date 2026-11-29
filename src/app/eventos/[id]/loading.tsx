import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Skeleton } from "@/components/ui/skeleton";

import "./evento.css";

// Loading UI for /eventos/[id] in the Retransmisión design (s22, tanda 4,
// «evento»), drawn with the page's own boxes so the card lands where the
// skeleton was (page.tsx): the cage band with the back link, the rótulo, the
// h1 and the poster beside the buttons, then the card's section heading and
// its rows (.board > li > .fr) with the 40 px faces (36 on a phone) and the
// 44 px fold button.
//
// 🪤 It cannot know which event is coming: it is drawn as an UPCOMING one (the
// way into this page is almost always «Próximos» on /eventos). A past one has
// a taller header (the headline and the winner); e2e/evento-caras.spec.ts
// measures skeleton against page on an upcoming event.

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

export default function EventDetailLoading() {
  return (
    <div className="evd" aria-busy="true">
      <JaulaBand className="rh">
        <div className="dh">
          {/* The back link: 44 px tall. */}
          <div className="back">
            <Skeleton className="h-4 w-24 rounded-none" />
          </div>
          <div className="rotulo rotulo--major">
            <Skeleton className="h-12 w-72 max-w-full rounded-none" />
            {/* The meta line: series · date · venue · bouts (two lines on a phone). */}
            <p className="rotulo__m">
              <Skeleton className="h-3 w-[30rem] max-w-full rounded-none" />
            </p>
          </div>
          <p className="dh__h">
            <Skeleton className="h-[0.85em] w-[14ch] max-w-full rounded-none" />
          </p>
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
            <div className="ev-act__btns">
              <Skeleton className="h-12 w-36 rounded-none" />
              <Skeleton className="h-12 w-40 rounded-none" />
            </div>
          </div>
        </div>
      </JaulaBand>
      <section className="band">
        <div className="wrap">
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
