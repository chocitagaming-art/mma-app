import { ListHeader } from "@/components/broadcast/list-header";
import { Skeleton } from "@/components/ui/skeleton";

import "./eventos.css";

// Loading UI for /eventos (final/carga.html, «Cargando el calendario…»): the
// real h1 inside the same cage band, the two links' frame and the search box,
// then the rows of the schedule in their own grid (date, badge, name, fights),
// so nothing jumps when the page swaps in. The blocks are shadcn's <Skeleton>
// (data-slot="skeleton"), which wears the system's shine (e2e/carga-brillo).
export default function EventosLoading() {
  return (
    <div className="evts" aria-busy="true">
      <p className="sr" role="status">
        Cargando el calendario…
      </p>
      <ListHeader
        title="Eventos"
        className="evh"
        meta="Calendario y resultados de la UFC"
        headline={<Skeleton className="h-10 w-full max-w-xl rounded-none" />}
        lede={<Skeleton className="mt-2 h-4 w-full max-w-md rounded-none" />}
        controls={
          <div className="evh__ctl" aria-hidden="true">
            <Skeleton className="h-12 w-full max-w-72 rounded-none" />
            <Skeleton className="h-12 w-full max-w-[420px] rounded-none" />
          </div>
        }
      />
      <section className="band" aria-hidden="true">
        <div className="wrap">
          <Skeleton className="mb-6 h-7 w-40 rounded-none" />
          <div className="evs">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="h-12 w-12 rounded-none" />
                <Skeleton className="h-14 w-14 rounded-none" />
                <span className="grid gap-2">
                  <Skeleton className="h-6 w-3/4 rounded-none" />
                  <Skeleton className="h-3 w-1/2 rounded-none" />
                </span>
                <Skeleton className="h-4 w-20 rounded-none" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
