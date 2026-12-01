import { ListHeader } from "@/components/broadcast/list-header";
import { Rotulo } from "@/components/broadcast/rotulo";

import "./eventos.css";

// Loading UI for /eventos (final/carga.html, «Cargando el calendario…»): the
// real h1 inside the same cage band, the headline and its lede as lines of
// their own text (.sk--l), the two links' frame and the search box, the card
// of the week (.wk: «Próxima velada», name, countdown, the two top bouts, the
// odds, the buttons and the poster) in that same band, then the rows of the
// schedule in their own grid (.evs), so nothing jumps when the page swaps in.
// The blocks are the system's .sk (r-15: shadcn's <Skeleton> was the old
// template), with the shine of retransmision.css §17 (e2e/carga-brillo).
//
// 🪤 It is drawn as «Próximos» with a card of the week (the way in from the
// menu). Line counts follow the page at 390, 768 and 1280: a line that only
// exists at some widths carries the breakpoints where the real text wraps.

function BoutLine() {
  return (
    <li>
      <span className="lbl">
        <span className="sk sk--l w-16" />
      </span>
      <b>
        <span className="sk sk--l w-[22ch] max-w-full" />
        <span className="sk sk--l w-[14ch] max-w-full min-[641px]:max-[1023px]:hidden" />
      </b>
    </li>
  );
}

function WeekCardSkeleton() {
  return (
    <div className="wk" aria-hidden="true">
      <span className="wk__poster">
        <span className="sk sk--ph aspect-[3/2] w-full max-[900px]:aspect-[16/10]" />
      </span>
      <div className="wk__body">
        <Rotulo
          major
          title="Próxima velada"
          meta={
            <>
              <span className="sk sk--l inline-block w-[10ch] align-top" /> ·{" "}
              <span className="sk sk--l inline-block w-[22ch] max-w-full align-top" />
            </>
          }
        />
        <p className="wk__name">
          <span className="sk sk--l w-[12ch] max-w-full" />
          <span className="sk sk--l w-[9ch] max-w-full max-[1023px]:hidden" />
        </p>
        <p className="wk__sub">
          <span className="sk sk--l w-[20ch] max-w-full" />
        </p>
        <div className="wk__cd">
          <span className="num num-xl">
            <span className="sk sk--l w-[1.2ch]" />
          </span>
          <p>
            <span className="sk sk--l w-[4ch]" />
            <small>
              <span className="sk sk--l w-full" />
              <span className="sk sk--l w-[60%] min-[641px]:max-[1023px]:hidden" />
            </small>
          </p>
        </div>
        <ul className="wk__bouts">
          <BoutLine />
          <BoutLine />
        </ul>
        <div className="pred">
          <span className="sk h-[52px]" />
        </div>
        <div className="wk__acts">
          <span className="sk h-12 w-52" />
          <span className="sk h-12 w-40" />
        </div>
      </div>
    </div>
  );
}

export default function EventosLoading() {
  return (
    <div className="evts carga" aria-busy="true">
      <p className="sr" role="status">
        Cargando el calendario…
      </p>
      <ListHeader
        title="Eventos"
        className="evh"
        meta={
          <>
            Calendario y resultados de la UFC ·{" "}
            <span className="sk sk--l inline-block w-[14ch] align-top" aria-hidden="true" />
          </>
        }
        headline={
          <span aria-hidden="true">
            <span className="sk sk--l w-[18ch] max-w-full" />
            <span className="sk sk--l w-[12ch] max-w-full" />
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
          <div className="evh__ctl" aria-hidden="true">
            <span className="sk h-12 w-full max-w-72" />
            <span className="sk h-12 w-full max-w-[420px]" />
          </div>
        }
      >
        <WeekCardSkeleton />
      </ListHeader>
      <section className="band" aria-hidden="true">
        <div className="wrap">
          <div className="rotulo">
            <span className="sk h-9 w-40" />
          </div>
          <p className="month">
            <span className="sk sk--l w-32" />
          </p>
          <div className="evs">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <span className="sk h-12 w-12" />
                <span className="sk h-14 w-14" />
                <span className="grid gap-2">
                  <span className="sk h-6 w-3/4" />
                  <span className="sk h-3 w-1/2" />
                </span>
                <span className="sk h-4 w-20" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
