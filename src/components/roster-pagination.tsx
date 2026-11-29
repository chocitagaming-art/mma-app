import Link from "next/link";
import { Fragment } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";

// The roster's pages in the Retransmisión design (final/luchadores.html, nav.pag):
// 44 × 44 squares, the current one filled in ink, «Anterior» / «Siguiente» in
// Saira Condensed with their arrow. On phones (≤ 640 px) only the first, the
// current and the last page stay (.pag__mid hides the rest) and the two words
// are read but not shown. A side with nowhere to go is not a link.
//
// The «…» is worked out twice, over what each width shows (paginationItems):
// on page 5 of 121 a phone reads «1 … 5 … 121», not «1 5 … 121».

type RosterPaginationProps = {
  page: number;
  totalPages: number;
  createHref: (page: number) => string;
  /** The nav's accessible name (/eventos reuses it for «Pasados»). */
  label?: string;
};

/** The pages to show: 1, 2, 3, the neighbours of the current one and the last. */
export function pagesToShow(page: number, totalPages: number): number[] {
  return [...new Set([1, 2, 3, page - 1, page, page + 1, totalPages])]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);
}

/** Where a «…» goes before a page: at every width, only wide, only on phones. */
export type PageGap = "all" | "wide" | "narrow" | null;

export type PageItem = {
  page: number;
  /** Hidden on phones (.pag__mid): not the first, the current nor the last. */
  mid: boolean;
  gap: PageGap;
};

/** pagesToShow with the «…» each width needs before every page. */
export function paginationItems(page: number, totalPages: number): PageItem[] {
  const pages = pagesToShow(page, totalPages);
  let prevNarrow = 0;
  return pages.map((value, i) => {
    const mid = value !== page && value !== 1 && value !== totalPages;
    const wide = i > 0 && value - pages[i - 1] > 1;
    const narrow = !mid && prevNarrow > 0 && value - prevNarrow > 1;
    if (!mid) prevNarrow = value;
    const gap: PageGap = wide && narrow ? "all" : wide ? "wide" : narrow ? "narrow" : null;
    return { page: value, mid, gap };
  });
}

const GAP_CLASS: Record<Exclude<PageGap, null>, string> = {
  all: "pag__gap",
  wide: "pag__gap pag__mid",
  narrow: "pag__gap pag__gap--narrow",
};

function LeftIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

export function RosterPagination({
  page,
  totalPages,
  createHref,
  label: navLabel = "Páginas de la plantilla",
}: RosterPaginationProps) {
  if (totalPages <= 1) return null;
  const items = paginationItems(page, totalPages);

  const side = (to: number, label: string, disabled: boolean, ariaLabel: string, prev: boolean) => {
    const content = prev ? (
      <>
        <LeftIcon />
        <span>{label}</span>
      </>
    ) : (
      <>
        <span>{label}</span>
        <ArrowIcon />
      </>
    );
    return disabled ? (
      <span className="pag__s" aria-disabled="true">
        {content}
      </span>
    ) : (
      <Link className="pag__s" href={createHref(to)} aria-label={ariaLabel}>
        {content}
      </Link>
    );
  };

  return (
    <nav className="pag" aria-label={navLabel}>
      {side(page - 1, "Anterior", page <= 1, "Ir a la página anterior", true)}
      {items.map(({ page: value, mid, gap }) => (
        <Fragment key={value}>
          {gap ? (
            <span className={GAP_CLASS[gap]} aria-hidden="true">
              …
            </span>
          ) : null}
          <Link
            href={createHref(value)}
            aria-label={`Página ${value}`}
            aria-current={value === page ? "page" : undefined}
            className={mid ? "pag__mid" : undefined}
          >
            {value}
          </Link>
        </Fragment>
      ))}
      {side(page + 1, "Siguiente", page >= totalPages, "Ir a la página siguiente", false)}
    </nav>
  );
}
