import Link from "next/link";
import type { Metadata } from "next";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { ListHeader } from "@/components/broadcast/list-header";
import { Fig, Titular } from "@/components/broadcast/titular";
import { FighterRosterCard } from "@/components/fighter-roster-card";
import { FightersFilterBar } from "@/components/fighters-filter-bar";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { RosterPagination } from "@/components/roster-pagination";
import { RosterCountProvider, RosterList, RosterShownCount } from "@/components/roster-list";
import { countryNameEs } from "@/lib/flags";
import { formatCount, formatStance, formatWeightClass } from "@/lib/format";
import { getFighters } from "@/lib/queries/fighters";
import { getRankings } from "@/lib/queries/rankings";
import { countChampions, rosterRankings, rosterTitles } from "@/lib/roster-rankings";
import { parseRosterParams, ROSTER_PAGE_SIZE, rosterHref, type RosterFilters } from "@/lib/roster-view";

import "./fighters.css";

// /fighters in the Retransmisión design (s22, final/luchadores.html), with the
// cards and the band of option A (luchadores-a, the owner, 7-dic-2026):
//   1. List header over the cage (.lh, ListHeader): the h1 «Luchadores», the
//      headline from the data («11 de 2.904 llevan cinturón», or how many match
//      the filters) with the way to the Salón de la Fama, and the filter console
//      (fighters-filter-bar.tsx). Under it the count, the active filters as chips
//      that remove them and «Restablecer filtros» (only with something to reset).
//   2. In the DEFAULT view (no search, no filters, default order) the band
//      «Campeones» over the cage with the current champions, on page 1 only.
//   3. The roster in a reading band (follows the theme): «La plantilla» — in the
//      default view without the champions, page after page —, 24 cards,
//      4 / 3 / 2 columns, «Cargar 24 más» and the pages folded under it
//      (roster-list.tsx). With nothing found, a headline and the page's one red
//      button, «Ver plantilla completa».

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

function CloseIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export default async function FightersPage({ searchParams }: FightersPageProps) {
  const { page, filters, filtered, bandView } = parseRosterParams(await searchParams);
  const { q: query, weightClass, stance, nationality, sort } = filters;
  const base = {
    page,
    pageSize: ROSTER_PAGE_SIZE,
    query,
    weightClass,
    stance,
    nationality,
    sort,
  };

  const [result, champs, rankings] = await Promise.all([
    getFighters({ ...base, champions: bandView ? "exclude" : undefined }),
    // The band's champions (and how many to add to the total) in the default view.
    bandView ? getFighters({ pageSize: ROSTER_PAGE_SIZE, champions: "only" }) : null,
    getRankings(),
  ]);
  const ranks = rosterRankings(rankings.divisions);
  const titles = rosterTitles(rankings.divisions);
  const champions = countChampions(rankings.divisions);
  const band = page === 1 && champs?.fighters.length ? champs.fighters : [];
  // Everybody: in the default view the list leaves the champions out.
  const grandTotal = result.total + (champs?.total ?? 0);
  const shown = band.length + result.fighters.length;

  const total = formatCount(grandTotal);
  const chips: { label: string; without: Partial<RosterFilters> }[] = [
    ...(query ? [{ label: `«${query}»`, without: { q: "" } }] : []),
    ...(weightClass
      ? [
          {
            label: formatWeightClass(weightClass),
            without: { weightClass: "" },
          },
        ]
      : []),
    ...(nationality
      ? [
          {
            label: countryNameEs(nationality) ?? nationality,
            without: { nationality: "" },
          },
        ]
      : []),
    ...(stance ? [{ label: formatStance(stance), without: { stance: "" } }] : []),
  ];

  const headline = filtered ? (
    <>
      <b>{total}</b> {grandTotal === 1 ? "luchador" : "luchadores"} con estos filtros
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
    <RosterCountProvider shown={shown} total={grandTotal} list={rosterHref(filters, page)}>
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
              Busca por nombre o filtra por división, país y guardia; los campeones salen primero. ¿Buscas leyendas?{" "}
              <Link href="/salon-de-la-fama">Salón de la Fama</Link>.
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
                <RosterShownCount />
                {chips.length ? (
                  <ul className="chips" aria-label="Filtros activos">
                    {chips.map((chip) => (
                      <li key={chip.label}>
                        <Link
                          className="chip"
                          href={rosterHref({ ...filters, ...chip.without })}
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

        {band.length ? (
          <JaulaBand className="champs" labelledBy="h-campeones">
            <div className="rsec__h">
              <h2 id="h-campeones">Campeones</h2>
              <p>
                {band.length === 1 ? "El que lleva cinturón ahora" : `Los ${band.length} que llevan cinturón ahora`}
              </p>
            </div>
            <ol className="fcg fcg--band" data-testid="champions-grid">
              {band.map((fighter, i) => (
                <FighterRosterCard
                  key={fighter.id}
                  fighter={fighter}
                  title={titles.get(fighter.id) ?? null}
                  variant="band"
                  priority={i < 6}
                  index={i}
                />
              ))}
            </ol>
          </JaulaBand>
        ) : null}

        <section
          className="band roster"
          {...(bandView ? { "aria-labelledby": "h-plantilla" } : { "aria-label": "Plantilla" })}
        >
          <div className="wrap">
            {bandView && result.fighters.length ? (
              <div className="rsec__h">
                <h2 id="h-plantilla">La plantilla</h2>
                <p>{formatCount(result.total)} luchadores · los n.º 1 primero</p>
              </div>
            ) : null}
            {result.fighters.length ? (
              <RosterList
                filters={filters}
                page={result.page}
                totalPages={result.totalPages}
                listTotal={result.total}
                initialShown={shown}
                initialIds={[...band, ...result.fighters].map((fighter) => fighter.id)}
                pages={
                  result.totalPages > 1 ? (
                    <RosterPagination
                      page={result.page}
                      totalPages={result.totalPages}
                      createHref={(next) => rosterHref(filters, next)}
                    />
                  ) : null
                }
              >
                {result.fighters.map((fighter, i) => (
                  <FighterRosterCard
                    key={fighter.id}
                    fighter={fighter}
                    ranking={ranks.get(fighter.id) ?? null}
                    title={titles.get(fighter.id) ?? null}
                    priority={!band.length && i < 4}
                    index={i}
                  />
                ))}
              </RosterList>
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
    </RosterCountProvider>
  );
}
