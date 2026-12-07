import Link from "next/link";
import type { Metadata } from "next";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { ListHeader } from "@/components/broadcast/list-header";
import { Fig, Titular } from "@/components/broadcast/titular";
import { FighterRosterCard } from "@/components/fighter-roster-card";
import { FightersFilterBar } from "@/components/fighters-filter-bar";
import { RosterPagination } from "@/components/roster-pagination";
import { countryNameEs } from "@/lib/flags";
import { formatCount, formatStance, formatWeightClass } from "@/lib/format";
import { getFighters } from "@/lib/queries/fighters";
import { getRankings } from "@/lib/queries/rankings";
import { parsePageParam } from "@/lib/route-params";
import { countChampions, rosterRankings, rosterTitles } from "@/lib/roster-rankings";

import "./fighters.css";

// /fighters in the Retransmisión design (s22, final/luchadores.html):
//   1. List header over the cage (.lh, ListHeader): the h1 «Luchadores», the
//      headline from the data («11 de 2.904 llevan cinturón», or how many match
//      the filters) with the way to the Salón de la Fama, and the filter console
//      (fighters-filter-bar.tsx). Under it the count, the active filters as chips
//      that remove them and «Restablecer filtros» (only with something to reset).
//   2. The roster in a reading band (follows the theme): 24 cards, 4 / 3 / 2
//      columns, and the pages. With nothing found, a headline and the page's one
//      red button, «Ver plantilla completa».

const PAGE_SIZE = 24;

type FightersPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = {
  title: "Luchadores",
  description: "Busca, filtra y ordena perfiles de peleadores desde la base de datos de MMA en vivo.",
  // Canónica sin parámetros a propósito: esta ruta acepta búsqueda, filtros y
  // orden, y cada combinación es la MISMA página. Sin esto, Google indexaría
  // decenas de variantes compitiendo entre sí.
  alternates: { canonical: "/fighters" },
};

function getSingleValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

type Filters = { q: string; weightClass: string; stance: string; nationality: string; sort: string };

function fightersHref(filters: Filters, page = 1) {
  const next = new URLSearchParams();
  if (filters.q) next.set("q", filters.q);
  if (filters.weightClass) next.set("weightClass", filters.weightClass);
  if (filters.stance) next.set("stance", filters.stance);
  if (filters.nationality) next.set("nationality", filters.nationality);
  if (filters.sort && filters.sort !== "relevance") next.set("sort", filters.sort);
  if (page > 1) next.set("page", String(page));
  return `/fighters${next.toString() ? `?${next.toString()}` : ""}`;
}

function CloseIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export default async function FightersPage({ searchParams }: FightersPageProps) {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const query = getSingleValue(params.q).trim();
  const weightClass = getSingleValue(params.weightClass);
  const stance = getSingleValue(params.stance);
  const nationality = getSingleValue(params.nationality);
  const rawSort = getSingleValue(params.sort) || "relevance";
  const sort: "relevance" | "name" | "wins" | "losses" =
    rawSort === "name" || rawSort === "wins" || rawSort === "losses" ? rawSort : "relevance";
  const filters: Filters = { q: query, weightClass, stance, nationality, sort };

  const [result, rankings] = await Promise.all([
    getFighters({ page, pageSize: PAGE_SIZE, query, weightClass, stance, nationality, sort }),
    getRankings(),
  ]);
  const ranks = rosterRankings(rankings.divisions);
  const titles = rosterTitles(rankings.divisions);
  const champions = countChampions(rankings.divisions);

  const filtered = Boolean(query || weightClass || stance || nationality);
  const total = formatCount(result.total);
  const chips: { label: string; without: Partial<Filters> }[] = [
    ...(query ? [{ label: `«${query}»`, without: { q: "" } }] : []),
    ...(weightClass ? [{ label: formatWeightClass(weightClass), without: { weightClass: "" } }] : []),
    ...(nationality ? [{ label: countryNameEs(nationality) ?? nationality, without: { nationality: "" } }] : []),
    ...(stance ? [{ label: formatStance(stance), without: { stance: "" } }] : []),
  ];

  const headline = filtered ? (
    <>
      <b>{total}</b> {result.total === 1 ? "luchador" : "luchadores"} con estos filtros
    </>
  ) : champions > 0 ? (
    <>
      <Fig tone="belt">{champions}</Fig> de {total} llevan cinturón
    </>
  ) : (
    <>
      <b>{total}</b> luchadores en la base
    </>
  );

  return (
    <div className="lucha">
      <ListHeader
        title="Luchadores"
        meta={
          filtered ? (
            "Plantilla de la UFC"
          ) : (
            <>
              Plantilla de la UFC · <b>{total}</b> fichas
            </>
          )
        }
        headline={headline}
        lede={
          <>
            Busca por nombre o filtra por división, país y guardia; los campeones salen primero. ¿Buscas
            leyendas? <Link href="/salon-de-la-fama">Salón de la Fama</Link>.
          </>
        }
        controls={
          <>
            <FightersFilterBar
              weightClasses={result.filterOptions.weightClasses}
              stances={result.filterOptions.stances}
              nationalities={result.filterOptions.nationalities}
              current={{ q: query, weightClass, stance, nationality, sort }}
            />
            <div className="ffoot">
              <p className="count" aria-live="polite">
                Mostrando <b>{formatCount(result.fighters.length)}</b> de <b>{total}</b> luchadores
              </p>
              {chips.length ? (
                <ul className="chips" aria-label="Filtros activos">
                  {chips.map((chip) => (
                    <li key={chip.label}>
                      <Link
                        className="chip"
                        href={fightersHref({ ...filters, ...chip.without })}
                        aria-label={`Quitar el filtro ${chip.label}`}
                      >
                        {chip.label}
                        <CloseIcon />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {filtered || sort !== "relevance" ? (
                <Link className="linkbtn" href="/fighters">
                  Restablecer filtros
                </Link>
              ) : null}
            </div>
          </>
        }
      />

      <section className="band roster" aria-label="Plantilla">
        <div className="wrap">
          {result.fighters.length ? (
            <>
              <ol className="fcg" data-testid="roster-grid">
                {result.fighters.map((fighter, i) => (
                  <FighterRosterCard
                    key={fighter.id}
                    fighter={fighter}
                    ranking={ranks.get(fighter.id) ?? null}
                    title={titles.get(fighter.id) ?? null}
                    priority={i < 4}
                    index={i}
                  />
                ))}
              </ol>
              <RosterPagination
                page={result.page}
                totalPages={result.totalPages}
                createHref={(next) => fightersHref(filters, next)}
              />
            </>
          ) : (
            <div className="empty">
              <Titular secondary lede="Intenta ampliar tu búsqueda o quitar uno de los filtros activos.">
                No se encontraron luchadores
              </Titular>
              <BroadcastLink href="/fighters" variant="go">
                Ver plantilla completa
              </BroadcastLink>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
