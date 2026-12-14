import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import { resueltoSqlPredicate } from "@/lib/fight-result";
import { sameCountryValues } from "@/lib/flags";
import type { P4PSource } from "@/lib/p4p-description";
import { containsPattern, startsWithPattern } from "@/lib/sql-like";
import type {
  FavoriteUpcomingBout,
  FighterCardData,
  FighterFilters,
  FighterListResult,
  FighterSearchResult,
  FighterUpcomingBout,
  HomeStats,
} from "@/lib/types";
import { veladaWhenText } from "@/lib/velada-when";
import type {
  CountRow,
  FavoriteUpcomingRow,
  FighterFilterOptions,
  FighterRow,
  SearchRow,
  UpcomingBoutRow,
} from "./fighters.types";
import { currentChampionSql } from "./current-champion";
import { currentWeightClassSql, homonymWeightClassSql } from "./current-weight-class";
import { mapFighter } from "./fighters.mappers";

async function getHomeStatsUncached(): Promise<HomeStats> {
  const [row] = await sql<CountRow>(
    `select
      (select count(*) from fighters) as fighters,
      (select count(*) from events) as events,
      (select count(*) from fights where status is distinct from 'cancelled') as fights,
      (select count(*) from fight_stats) as fight_stats`,
  );

  return {
    fighters: Number(row.fighters),
    events: Number(row.events),
    fights: Number(row.fights),
    fightStats: Number(row.fight_stats),
  };
}

/** Los dos libra por libra oficiales, tal cual los escribe la ingesta en `rankings.division`. */
export type PoundForPoundDivision = "mens_pound_for_pound" | "womens_pound_for_pound";

/**
 * Los destacados y DE DÓNDE salen: del ranking oficial o del plan B «los de más
 * peleas UFC». La portada necesita saberlo para no llamar «ranking oficial» a
 * Jim Miller y compañía (src/lib/p4p-description.ts).
 */
export type FeaturedFighters = {
  fighters: FighterCardData[];
  source: P4PSource;
  /** The ranking's own date («YYYY-MM-DD»), for «actualizada el…»; null with the «most fights» fallback. */
  snapshotDate: string | null;
};

async function getFeaturedFightersUncached(
  limit = 6,
  division: PoundForPoundDivision = "mens_pound_for_pound",
): Promise<FeaturedFighters> {
  // `ufc_fight_count` son las peleas UFC ya DISPUTADAS: el respaldo del pie de
  // la tarjeta cuando falta el récord. 🪤 Sin `resueltoSqlPredicate` contaba
  // también los combates PROGRAMADOS (Volkanovski 19 en vez de 18 un mes antes
  // de pelear). El total de carrera que se pinta NO sale de aquí: sale de
  // wins/losses/draws, en mapFighter.
  const ufcFightsJoin = `left join fights fi
      on (fi.fighter_red_id = f.id or fi.fighter_blue_id = f.id)
     and fi.status is distinct from 'cancelled'
     and ${resueltoSqlPredicate("fi")}`;

  // Destacados = los mejores del libra por libra pedido, en la última foto del
  // ranking oficial. La división va por parámetro: hasta el 28-sep-2026 estaba
  // escrita a mano ('mens_pound_for_pound') y la portada no tenía mujeres.
  // 🪤 El oro (is_champion) NO sale de `r`: las filas del libra por libra nunca
  // llevan is_champion; el cinturón está en la fila de su división de peso.
  const rows = await sql<FighterRow & { ranking_date: string | null }>(
    `with latest as (select max(snapshot_date) as d from rankings)
    select
      f.*,
      (select d from latest)::text as ranking_date,
      count(fi.id)::text as ufc_fight_count,
      ${currentWeightClassSql("f")} as latest_weight_class,
      ${currentChampionSql("f")} as is_champion
    from rankings r
    join fighters f on f.id = r.fighter_id
    ${ufcFightsJoin}
    where r.snapshot_date = (select d from latest)
      and r.division = $2
      and r.rank_position between 1 and $1
    group by f.id, r.rank_position
    order by r.rank_position`,
    [limit, division],
  );

  if (rows.length > 0) {
    return { fighters: rows.map(mapFighter), source: "ranking", snapshotDate: rows[0].ranking_date };
  }

  // Fallback si la última foto de rankings no trae este libra por libra: por nº
  // de peleas UFC. 🪤 SOLO para el masculino. Este plan B no sabe de sexos (la
  // tabla fighters no lo guarda): para el femenino devolvería hombres. Sin
  // ranking femenino, la portada pinta el masculino sin pestañas.
  if (division !== "mens_pound_for_pound") {
    return { fighters: [], source: "ranking", snapshotDate: null };
  }
  const mostFights = await sql<FighterRow>(
    `select
      f.*,
      count(fi.id)::text as ufc_fight_count,
      ${currentWeightClassSql("f")} as latest_weight_class,
      ${currentChampionSql("f")} as is_champion
    from fighters f
    ${ufcFightsJoin}
    group by f.id
    order by count(fi.id) desc, f.updated_at desc nulls last, f.id desc
    limit $1`,
    [limit],
  );
  // Y lo dice: estos NO son un ranking, y la portada no puede llamarlos así.
  return { fighters: mostFights.map(mapFighter), source: "most-fights", snapshotDate: null };
}

// Cacheadas con unstable_cache para no pegar a Neon en cada visita a la home: la
// página es dinámica (por el nonce de la CSP) pero reutiliza estos datos 30 min (la
// misma ventana del ISR anterior). El tag "home" permite refrescarlas on-demand
// desde /api/revalidate tras una ingesta.
export const getHomeStats = unstable_cache(getHomeStatsUncached, ["home-stats"], {
  revalidate: 1800,
  tags: ["home"],
});

// La clave lleva los argumentos, así que masculino y femenino se cachean por
// separado. 🪤 Y lleva el TEXTO de getFeaturedFightersUncached, no el de los
// helpers que importa: un retoque SOLO de current-weight-class.ts no cambia la
// clave y necesita POST /api/revalidate tras desplegar (ver ese fichero).
export const getFeaturedFighters = unstable_cache(
  getFeaturedFightersUncached,
  ["featured-fighters"],
  { revalidate: 1800, tags: ["home"] },
);

// Las opciones del filtro (categorías de peso, guardias, nacionalidades) sólo
// cambian cuando la ingesta diaria añade luchadores/peleas nuevos. En vez de
// recalcular tres SELECT DISTINCT sobre todo el dataset en cada request (#32),
// las cacheamos una hora. No afecta a los resultados de la lista.
const getFighterFilterOptions = unstable_cache(
  async (): Promise<FighterFilterOptions> => {
    const [weightClasses, stances, nationalities] = await Promise.all([
      sql<{ weight_class: string }>(
        `select distinct weight_class
         from fights
         where weight_class is not null
         order by weight_class asc`,
      ),
      sql<{ stance: string }>(
        `select distinct stance
         from fighters
         where stance is not null
         order by stance asc`,
      ),
      sql<{ nationality: string }>(
        `select distinct nationality
         from fighters
         where nationality is not null
         order by nationality asc`,
      ),
    ]);

    return {
      weightClasses: weightClasses.map((row) => row.weight_class),
      stances: stances.map((row) => row.stance),
      nationalities: nationalities.map((row) => row.nationality),
    };
  },
  ["fighter-filter-options"],
  { revalidate: 3600, tags: ["fighter-filter-options"] },
);

export async function getFighters(
  filters: FighterFilters = {},
): Promise<FighterListResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(24, Math.max(1, filters.pageSize ?? 12));
  const query = filters.query?.trim() ?? "";
  const sort = filters.sort ?? "relevance";
  const values: unknown[] = [];
  const conditions: string[] = [];

  if (query) {
    values.push(`%${query}%`);
    conditions.push(`f.name ilike $${values.length}`);
  }

  if (filters.stance) {
    values.push(filters.stance);
    conditions.push(`f.stance = $${values.length}`);
  }

  if (filters.nationality) {
    // banderas: one country whatever its spelling in the base («USA» and «United
    // States»): the filter offers one value per country (countryOptions).
    const { nationalities } = await getFighterFilterOptions();
    values.push(sameCountryValues(filters.nationality, nationalities));
    conditions.push(`f.nationality = any($${values.length}::text[])`);
  }

  if (filters.weightClass) {
    values.push(filters.weightClass);
    conditions.push(`exists (
      select 1 from fights fi
      where (fi.fighter_red_id = f.id or fi.fighter_blue_id = f.id)
      and fi.weight_class = $${values.length}
    )`);
  }

  if (filters.champions) {
    // The same rule as the gold of the card (current-champion.ts): a correlated
    // `exists` on `f`, so it works in the count query too (no `rel` there).
    conditions.push(`${filters.champions === "exclude" ? "not " : ""}${currentChampionSql("f")}`);
  }

  const whereClause = conditions.length ? `where ${conditions.join(" and ")}` : "";
  // Relevancia (default): rankeados primero (campeón=0, contendiente por posición),
  // luego por nº de peleas (leyendas/veteranos), y nombre como desempate.
  const relevanceOrder =
    "rel.best_rank asc nulls last, coalesce(fc.n, 0) desc, f.name asc";
  // luchadores-a: every order ends on the unique id. «Cargar 24 más» glues
  // OFFSET pages together, and real homonyms (two Bruno Silva) tie on the name:
  // without it Postgres may swap them between queries (one twice, one never).
  const orderBy = `${
    sort === "wins"
      ? "f.wins desc, f.losses asc, f.name asc"
      : sort === "losses"
        ? "f.losses desc, f.wins desc, f.name asc"
        : sort === "name"
          ? "f.name asc"
          : relevanceOrder
  }, f.id asc`;

  const countRows = await sql<{ total: string }>(
    `select count(*)::text as total
     from fighters f
     ${whereClause}`,
    values,
  );

  const total = Number(countRows[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  values.push(pageSize, offset);

  const fighters = await sql<FighterRow>(
    `with latest as (select max(snapshot_date) as d from rankings),
    rel as (
      -- is_champion: el oro de la tarjeta (dueño, 29-oct-2026), de la MISMA
      -- última foto que ordena, sin volver a la tabla (current-champion.ts).
      select fighter_id,
             min(case when is_champion then 0 else rank_position end) as best_rank,
             bool_or(is_champion) as is_champion
      from rankings
      where snapshot_date = (select d from latest)
      group by fighter_id
    ),
    fight_counts as (
      select fighter_id, count(*) as n
      from (
        select fighter_red_id as fighter_id from fights
          where fighter_red_id is not null and status is distinct from 'cancelled'
        union all
        select fighter_blue_id as fighter_id from fights
          where fighter_blue_id is not null and status is distinct from 'cancelled'
      ) s
      group by fighter_id
    )
    select
      f.*,
      -- fight_counts solo ORDENA (relevancia): no se pinta. El total de peleas
      -- que se enseña sale del récord, en mapFighter.
      ${currentWeightClassSql("f")} as latest_weight_class,
      -- u-i6e: the card of a real homonym says its weight class in the name.
      ${homonymWeightClassSql("f")} as homonym_weight_class,
      coalesce(rel.is_champion, false) as is_champion
    from fighters f
    left join rel on rel.fighter_id = f.id
    left join fight_counts fc on fc.fighter_id = f.id
    ${whereClause}
    order by ${orderBy}
    limit $${values.length - 1} offset $${values.length}`,
    values,
  );

  const filterOptions = await getFighterFilterOptions();

  return {
    fighters: fighters.map(mapFighter),
    total,
    page: safePage,
    pageSize,
    totalPages,
    filterOptions,
  };
}

export async function searchFighters(
  query: string,
  limit = 10,
): Promise<FighterSearchResult[]> {
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    return [];
  }

  // u-i6e (1-dic-2026): no `distinct on (lower(name))` any more. It was there
  // (072506d, jun-2026) to hide duplicate profiles of ONE person, and it also
  // hid real homonyms: only one Bruno Silva could be found. The duplicates are
  // merged in the base (u-i6a..d) and each homonym now carries its weight class.
  // The order is the one the distinct on imposed (name first), unchanged.
  const rows = await sql<SearchRow>(
    `select
        f.id,
        f.name,
        f.headshot_url,
        f.nationality,
        ${homonymWeightClassSql("f")} as homonym_weight_class
     from fighters f
     where f_unaccent(f.name) ilike f_unaccent($1)
     order by
       lower(f.name),
       case when f.headshot_url is not null then 0 else 1 end,
       case when lower(f_unaccent(f.name)) = lower(f_unaccent($2)) then 0 else 1 end,
       case when lower(f_unaccent(f.name)) like lower(f_unaccent($3)) then 0 else 1 end,
       f.id asc
     limit $4`,
    // Escapados: sin esto, un "%" tecleado por el visitante se convierte en
    // comodín y casa las 2.852 filas de la tabla. Comprobado en producción con
    // /api/search?q=%25, que devolvía resultados arbitrarios. El $2 va sin
    // escapar a propósito: se compara con "=", no con LIKE.
    [containsPattern(trimmedQuery), trimmedQuery, startsWithPattern(trimmedQuery), limit],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    headshotUrl: row.headshot_url,
    nationality: row.nationality,
    homonymWeightClass: row.homonym_weight_class ?? null,
  }));
}

export async function getFighterSearchResultById(
  fighterId: number,
): Promise<FighterSearchResult | null> {
  const rows = await sql<SearchRow>(
    `select
      f.id,
      f.name,
      f.headshot_url,
      f.nationality,
      ${homonymWeightClassSql("f")} as homonym_weight_class
     from fighters f
     where f.id = $1
     limit 1`,
    [fighterId],
  );

  const row = rows[0];

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    headshotUrl: row.headshot_url,
    nationality: row.nationality,
    homonymWeightClass: row.homonym_weight_class ?? null,
  };
}

/** [fecha-velada] The night in Spain of a booked bout, written on the server (two of its readers are client pieces). */
function rowWhen(row: UpcomingBoutRow | FavoriteUpcomingRow): string | null {
  return veladaWhenText({
    eventDate: row.event_date,
    startTime: row.start_time,
    prelimsTime: row.prelims_time,
    earlyPrelimsTime: row.early_prelims_time,
  });
}

// #48 — Próximos combates del luchador (eventos 'upcoming' aún no celebrados).
export async function getFighterUpcomingBouts(
  id: number,
): Promise<FighterUpcomingBout[]> {
  const rows = await sql<UpcomingBoutRow>(
    `select
      fi.id as fight_id,
      fi.event_id,
      e.name as event_name,
      e.event_date::text as event_date,
      e.start_time::text as start_time,
      e.prelims_time::text as prelims_time,
      e.early_prelims_time::text as early_prelims_time,
      case
        when fi.fighter_red_id = $1 then fi.fighter_blue_id
        else fi.fighter_red_id
      end as opponent_id,
      case
        when fi.fighter_red_id = $1 then coalesce(blue.name, fi.fighter_blue_name)
        else coalesce(red.name, fi.fighter_red_name)
      end as opponent_name,
      case
        when fi.fighter_red_id = $1 then blue.headshot_url
        else red.headshot_url
      end as opponent_headshot,
      case when fi.fighter_red_id = $1 then blue.wins else red.wins end as opponent_wins,
      case when fi.fighter_red_id = $1 then blue.losses else red.losses end as opponent_losses,
      case when fi.fighter_red_id = $1 then blue.draws else red.draws end as opponent_draws,
      case when fi.fighter_red_id = $1 then 'red' else 'blue' end as corner,
      -- A scheduled Road to UFC bout is not a UFC debut (resolveUfcDebut).
      e.tier as event_tier
    from fights fi
    left join events e on e.id = fi.event_id
    left join fighters red on red.id = fi.fighter_red_id
    left join fighters blue on blue.id = fi.fighter_blue_id
    where (fi.fighter_red_id = $1 or fi.fighter_blue_id = $1)
      and fi.status is distinct from 'cancelled'
      and e.status = 'upcoming'
      and (e.event_date >= current_date or e.event_date is null)
    order by e.event_date asc nulls last, fi.id asc`,
    [id],
  );

  return rows.map((row) => ({
    fightId: row.fight_id,
    eventId: row.event_id,
    eventName: row.event_name,
    eventDate: row.event_date,
    when: rowWhen(row),
    opponentId: row.opponent_id,
    opponentName: row.opponent_name,
    opponentHeadshotUrl: row.opponent_headshot,
    opponentWins: row.opponent_wins,
    opponentLosses: row.opponent_losses,
    opponentDraws: row.opponent_draws,
    corner: row.corner,
    eventTier: row.event_tier,
  }));
}

// [b-favoritos] (7-dic): el país de VARIOS luchadores a la vez, para la
// bandera de los favoritos guardados antes del 6-dic (no la llevan en
// localStorage). Una sola consulta por la clave primaria.
export async function getNationalitiesForFighters(
  ids: number[],
): Promise<{ fighterId: number; nationality: string }[]> {
  if (ids.length === 0) {
    return [];
  }
  const rows = await sql<{ fighter_id: number; nationality: string }>(
    `select f.id as fighter_id, f.nationality
    from fighters f
    where f.id = any($1::int[])
      and nullif(f.nationality, '') is not null
    order by f.id`,
    [ids],
  );
  return rows.map((row) => ({ fighterId: row.fighter_id, nationality: row.nationality }));
}

// Próximo combate de VARIOS luchadores a la vez (franja "Tus favoritos" de la
// home): una sola query con unnest en vez de N consultas. DISTINCT ON se queda
// con el combate más cercano de cada luchador.
export async function getUpcomingBoutsForFighters(
  ids: number[],
): Promise<FavoriteUpcomingBout[]> {
  if (ids.length === 0) {
    return [];
  }

  const rows = await sql<FavoriteUpcomingRow>(
    `select distinct on (f.id)
      f.id as fighter_id,
      fi.id as fight_id,
      fi.event_id,
      e.name as event_name,
      e.event_date::text as event_date,
      e.start_time::text as start_time,
      e.prelims_time::text as prelims_time,
      e.early_prelims_time::text as early_prelims_time,
      case
        when fi.fighter_red_id = f.id then fi.fighter_blue_id
        else fi.fighter_red_id
      end as opponent_id,
      case
        when fi.fighter_red_id = f.id then coalesce(blue.name, fi.fighter_blue_name)
        else coalesce(red.name, fi.fighter_red_name)
      end as opponent_name
    from unnest($1::int[]) as f(id)
    join fights fi on (fi.fighter_red_id = f.id or fi.fighter_blue_id = f.id)
    left join events e on e.id = fi.event_id
    left join fighters red on red.id = fi.fighter_red_id
    left join fighters blue on blue.id = fi.fighter_blue_id
    where fi.status is distinct from 'cancelled'
      and e.status = 'upcoming'
      and (e.event_date >= current_date or e.event_date is null)
    order by f.id, e.event_date asc nulls last, fi.id asc`,
    [ids],
  );

  return rows.map((row) => ({
    fighterId: row.fighter_id,
    fightId: row.fight_id,
    eventId: row.event_id,
    eventName: row.event_name,
    eventDate: row.event_date,
    when: rowWhen(row),
    opponentId: row.opponent_id,
    opponentName: row.opponent_name,
  }));
}
