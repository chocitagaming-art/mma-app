import { ListHeader } from "@/components/broadcast/list-header";
import { Skeleton } from "@/components/ui/skeleton";

import "./tendencias.css";

// Loading UI for /tendencias (s22, tanda 4, final/tendencias.html): the real h1
// in the same cage band with the four tabs' frame, then the lead story with
// the three at its side and the first row of the river, in the page's own
// grids (.top, .side, .river), so nothing jumps when the page swaps in. The
// blocks are shadcn's <Skeleton>, which wears the system's shine.
export default function TendenciasLoading() {
  return (
    <div className="tnd" aria-busy="true">
      <p className="sr" role="status">
        Cargando las tendencias…
      </p>
      <ListHeader
        className="th"
        title="Tendencias"
        headline={<Skeleton className="h-10 w-full max-w-xl rounded-none" />}
        lede={<Skeleton className="mt-2 h-4 w-full max-w-md rounded-none" />}
        controls={
          <div className="ftabs" aria-hidden="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <span key={i} className="ftab">
                <Skeleton className="h-4 w-16 rounded-none" />
              </span>
            ))}
          </div>
        }
      />
      <section className="band panel-band" aria-hidden="true">
        <div className="wrap">
          <div className="top">
            <Skeleton className="aspect-[16/11] w-full rounded-none" />
            <div className="side">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="story">
                  <Skeleton className="aspect-[16/10] w-full rounded-none" />
                  <span className="grid content-start gap-2">
                    <Skeleton className="h-4 w-24 rounded-none" />
                    <Skeleton className="h-5 w-full rounded-none" />
                    <Skeleton className="h-3 w-1/2 rounded-none" />
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="river">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="card">
                <Skeleton className="aspect-video w-full rounded-none" />
                <span className="card__b grid gap-2">
                  <Skeleton className="h-5 w-3/4 rounded-none" />
                  <Skeleton className="h-3 w-1/3 rounded-none" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
