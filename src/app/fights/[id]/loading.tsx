import { VsGlove } from "@/components/vs-glove";

// Loading UI for /fights/[id] (r-15, final/carga.html «pelea»): the page's own
// face-off (broadcast/face-off.tsx, retransmision.css §11 + §20) drawn with the
// system's grey blocks (.sk, §17 shine + the r-15 section), so the stage, the
// two photo boxes, the panel, the tape and the actions land where the page
// will put them. Until 1-dic the owner saw the old card (shadcn <Skeleton>,
// rounded, red and blue side stripes) for an instant on every tap.
//
// 🪤 It cannot know the fight: it is drawn as a FINISHED one (.cara--res, the
// shorter photo box of a result), which is almost every fight page. No h1: the
// page's one h1 is the two names (the skeleton's is a <p class="dh__h">).
// `.sk--l` is one line of its parent's text, so each placeholder line is as
// tall as the real line; the second line of a title only shows on a phone,
// where the real one wraps.

function Corner({ side }: { side: "r" | "b" }) {
  return (
    <div className={side === "r" ? "cara__c cara__c--r" : "cara__c cara__c--b"}>
      <div className="cara__ph">
        <span className="sk sk--ph size-full" />
      </div>
      <div className={side === "r" ? "l3 l3--r" : "l3 l3--b"}>
        <span className="sk sk--plate" />
        <span className="sk h-12 w-44 max-w-full" />
        <span className="sk h-8 w-36 max-w-full" />
      </div>
    </div>
  );
}

// The fight's tape (buildTapeRows with the last fight): eight cells, two
// even lines of four on a wide foot, a list on a phone (TaleTape).
const TAPE_CELLS = 8;
const STAT_ROWS = 10;

export default function FightDetailLoading() {
  return (
    <div className="carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando la pelea…
      </p>
      <section className="cara cara--res air" aria-hidden="true">
        <div className="cara__fondo"></div>
        <div className="cara__velo"></div>
        <div className="wrap cara__head">
          <div className="dh">
            {/* «Cartelera · UFC …», the back link to its card: 44 px tall. */}
            <div className="back">
              <span className="sk sk--l w-36" />
            </div>
            {/* The state's rótulo and the meta line (event · date · venue). */}
            <div className="rotulo">
              <span className="rotulo__w">
                <span className="rotulo__t">
                  <span className="sk sk--l w-[7ch]" />
                </span>
              </span>
              {/* Long: under the title, one line wide, two at 768, three on a phone. */}
              <p className="rotulo__m basis-full">
                <span className="sk sk--l w-[48ch] max-w-full" />
                <span className="sk sk--l w-[36ch] max-w-full min-[1024px]:hidden" />
                <span className="sk sk--l w-[20ch] max-w-full min-[641px]:hidden" />
              </p>
            </div>
            <p className="dh__h">
              <span className="sk sk--l w-[20ch] max-w-full" />
              <span className="sk sk--l w-[12ch] max-w-full min-[641px]:hidden" />
            </p>
            <p className="dh__sub">
              <span className="sk sk--l w-[56ch] max-w-full" />
              <span className="sk sk--l w-[28ch] max-w-full min-[641px]:hidden" />
            </p>
          </div>
        </div>
        <div className="wrap cara__grid cara__grid--io">
          <Corner side="r" />
          <div className="cara__mid">
            <VsGlove size={58} className="vs" />
            <div className="panel">
              {/* ResultPanel: «Final» + division, the clock, the method, referee and total time. */}
              <div className="fin">
                <div className="fin__m">
                  <span className="sk sk--plate w-16" />
                  <span className="sk sk--plate" />
                </div>
                <span className="num num-xl fin__t">
                  <span className="sk sk--l mx-auto w-[4ch]" />
                </span>
                <p className="fin__r">
                  <span className="sk sk--l mx-auto w-[16ch] max-w-full" />
                </p>
                <dl className="fin__dl">
                  <div>
                    <dt>Árbitro</dt>
                    <dd>
                      <span className="sk sk--l w-[10ch] max-w-full" />
                    </dd>
                  </div>
                  <div>
                    <dt>Combate</dt>
                    <dd>
                      <span className="sk sk--l w-[10ch] max-w-full" />
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
          <Corner side="b" />
        </div>
        <div className="cara__base">
          <div className="wrap cara__foot">
            <div className="ctape ctape--fit" data-wide={TAPE_CELLS / 2} data-mid={TAPE_CELLS / 2}>
              {Array.from({ length: TAPE_CELLS }).map((_, i) => (
                <div className="ctape__c" key={i}>
                  <span className="k lbl">
                    <span className="sk sk--l mx-auto w-14" />
                  </span>
                  <span className="v l">
                    <span className="sk sk--l w-[4ch]" />
                  </span>
                  <span className="v r">
                    <span className="sk sk--l w-[4ch]" />
                  </span>
                </div>
              ))}
            </div>
            {/* The video line and «Ver combate» / «Compararlos». */}
            <div className="cara__acts">
              <p>
                <span className="sk sk--l w-[52ch] max-w-full" />
                <span className="sk sk--l w-[30ch] max-w-full min-[1024px]:hidden" />
              </p>
              <div>
                <span className="sk h-12 w-52" />
                <span className="sk h-12 w-40" />
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* «Estadísticas del combate»: its rótulo and mirrored rows, so the footer
          does not show inside the first screen and jump when the page lands. */}
      <section className="band" aria-hidden="true">
        <div className="wrap">
          <div className="rotulo">
            <span className="sk h-9 w-72 max-w-full" />
          </div>
          <div className="grid gap-5">
            {Array.from({ length: STAT_ROWS }).map((_, i) => (
              <div key={i} className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-4">
                <span className="sk h-4" />
                <span className="sk h-6" />
                <span className="sk h-4" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
