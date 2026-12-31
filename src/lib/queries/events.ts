import { cache } from "react";
import { unstable_cache } from "next/cache";

import { cinturonUfcSql, finalDeTorneoMarcadaSql } from "@/lib/cinturon-ufc";
import { sql } from "@/lib/db";
import { groupBoutsBySegment } from "@/lib/event-sections";
import {
  conCarteleraSql,
  enListaDeEventosSql,
  eventoPrincipalSql,
  sinRellenoRetiradoSql,
  type EventTier,
} from "@/lib/event-tier";
import { eventDisplayName } from "@/lib/eventos-lista";
import { containsPattern, startsWithPattern } from "@/lib/sql-like";
import type {
  EventBout,
  EventDetail,
  EventListItem,
  EventListResult,
  EventNeighbour,
  EventNeighbours,
  EventSearchResult,
  EventWeighIn,
  LastEventResults,
  NextEventHero,
  NextEventHeroFighter,
  UpcomingEventItem,
} from "@/lib/types";
import { sharedRead } from "@/lib/shared-read";
import { veladaWhenText } from "@/lib/velada-when";

const PAGE_SIZE = 24;

// SQL: true si el combate ESTELAR del evento `e` (el de MENOR bout_order no
// cancelado) ya está terminado. Espejo de isMainEventFinished() de
// live-event.ts: cuenta como terminado si tiene winner/method O si ESPN marcó
// su fila viva state='post' (esto último cubre empates/NC/decisiones sin
// puntuar, que el pipeline NO escribe en fights hasta el backfill tardío de
// ufcstats — sin esta rama, un estelar en tablas dejaba la web "EN DIRECTO"
// toda la noche). Exige bout_order NOT NULL para no "adivinar" el estelar por id
// cuando la cartelera aún no trae orden (igual que el helper, que salta los
// bout_order NULL). Marca el evento como "terminado" sin esperar al cron de
// status='completed' (que va con retraso). Requiere el alias `e` para events.
export const MAIN_EVENT_FINISHED_SQL = `COALESCE((
  SELECT f.winner_id IS NOT NULL
      OR f.method IS NOT NULL
      OR EXISTS (
           SELECT 1 FROM live_fight_stats lfs
           WHERE lfs.fight_id = f.id AND lfs.state = 'post'
         )
  FROM fights f
  WHERE f.event_id = e.id
    AND f.status IS DISTINCT FROM 'cancelled'
    AND f.bout_order IS NOT NULL
  ORDER BY f.bout_order ASC, f.id ASC
  LIMIT 1
), false)`;

/**
 * ufc.com's grey hexagons, what it serves for a card with no poster yet
 * («…/2023-11/BACKGROUND%204.jpg»: the 1108, 1109 and 1110 on 14-dic-2026). The
 * FILE is called BACKGROUND: every real poster goes through a folder called
 * background_image_sm, so the folder says nothing.
 */
const GENERIC_POSTER = /\/BACKGROUND[^/?]*\.(?:jpe?g|png|webp)(?:[?#]|$)/i;

// Algunos pósters de ufc.com vienen como ruta relativa (/s3/files/...). Los absolutizamos
// para que el <img> no los busque en localhost y den 404.
// [ev-10] Every event image of the web comes through here: the generic one is
// «no poster» (null), and each page draws what it draws without one.
export function absolutePoster(url: string | null): string | null {
  if (url && GENERIC_POSTER.test(url)) return null;
  return url && url.startsWith("/") ? `https://www.ufc.com${url}` : url;
}

type EventListRow = {
  id: number;
  name: string;
  event_date: string | null;
  location: string | null;
  image_url: string | null;
  fight_count: string;
};

// "Pasados" = eventos ya celebrados (event_date < hoy, o sin fecha histórica).
// El filtro por fecha excluye los futuros automáticamente cuando el backend añada upcoming.
// `year` (FE7) restringe a un año concreto; los eventos sin fecha quedan fuera
// del filtro anual porque no tienen año que comparar.
//
// ⚠️ SIMÉTRICO CON getUpcomingEvents, Y TIENE QUE SEGUIR SIÉNDOLO. Las dos
// pestañas parten del MISMO criterio: ¿ya cayó el estelar? Si solo una lo usa
// aparece un agujero — el 25-jul-2026 la velada terminó a las 18:55 y, con el
// arreglo puesto únicamente en "próximos", el evento desapareció de allí y
// tampoco entraba aquí (su event_date es HOY, no < hoy): no salía en NINGUNA
// pestaña hasta medianoche. Quien toque una de las dos condiciones tiene que
// mirar la otra.
async function getPastEventsUncached(
  page: number,
  year?: number,
): Promise<EventListResult> {
  const currentPage = Math.max(1, page);
  const offset = (currentPage - 1) * PAGE_SIZE;

  // Sin los Road To UFC (el dueño, 30-oct-2026; ver TIER_EN_LISTA). En el WHERE
  // que comparten el conteo y las filas, para que la paginación no cuente lo
  // que no se pinta; y sin año, con el OR entre paréntesis: un AND suelto
  // detrás solo filtraría su última rama.
  //
  // [d-relleno] Y sin las veladas de relleno que ufc.com retira («TBD vs. TBD»,
  // la 1102): pasadas y sin un combate activo (el dueño, 6-dic-2026: ocultarlas
  // sin borrarlas). Mismo WHERE compartido, por la misma razón.
  const enLista = `${enListaDeEventosSql("e")}
           AND ${sinRellenoRetiradoSql("e")}`;
  const whereClause =
    year != null
      ? `WHERE (e.event_date < CURRENT_DATE OR ${MAIN_EVENT_FINISHED_SQL})
           AND extract(year FROM e.event_date) = $1
           AND ${enLista}`
      : `WHERE (e.event_date < CURRENT_DATE OR e.event_date IS NULL
           OR ${MAIN_EVENT_FINISHED_SQL})
           AND ${enLista}`;
  const whereParams = year != null ? [year] : [];

  const countRows = await sql<{ total: string }>(
    `SELECT count(*)::text AS total
     FROM events e
     ${whereClause}`,
    whereParams,
  );
  const total = Number(countRows[0]?.total ?? "0");
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const rows = await sql<EventListRow>(
    `SELECT e.id, e.name, e.event_date::text AS event_date, e.location, e.image_url,
            count(f.id)::text AS fight_count
     FROM events e
     -- BE7: las peleas canceladas no cuentan en el "N peleas" del listado.
     LEFT JOIN fights f
       ON f.event_id = e.id AND f.status IS DISTINCT FROM 'cancelled'
     ${whereClause}
     GROUP BY e.id, e.name, e.event_date, e.location, e.image_url
     ORDER BY e.event_date DESC NULLS LAST, e.id DESC
     LIMIT $${whereParams.length + 1} OFFSET $${whereParams.length + 2}`,
    [...whereParams, PAGE_SIZE, offset],
  );

  const events: EventListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    eventDate: row.event_date,
    location: row.location,
    imageUrl: absolutePoster(row.image_url),
    fightCount: Number(row.fight_count),
  }));

  return { events, total, page: currentPage, totalPages };
}

// 1 h: el historial de eventos pasados es casi inmutable — solo cambia cuando
// termina una velada, y eso revalida por tag. Cachear por (page, year) es seguro
// porque unstable_cache mete los argumentos en la clave.
const getPastEventsCached = unstable_cache(
  getPastEventsUncached,
  ["past-events"],
  { revalidate: 3600, tags: ["events"] },
);

export async function getPastEvents(
  page: number,
  year?: number,
): Promise<EventListResult> {
  try {
    return await getPastEventsCached(page, year);
  } catch (error) {
    console.error("getPastEvents: no se pudo leer el historial de eventos:", error);
    return { events: [], total: 0, page: Math.max(1, page), totalPages: 0 };
  }
}

// FE7: años con eventos ya celebrados (DESC) para el <select> de la vista
// "Pasados". Los eventos sin fecha no aportan año, así que no entran.
// [d-relleno] Un año con solo veladas de relleno retiradas tampoco: su lista
// saldría vacía.
export async function getEventYears(): Promise<number[]> {
  const rows = await sql<{ year: number | string }>(
    `SELECT DISTINCT extract(year FROM event_date)::int AS year
     FROM events e
     WHERE e.event_date < CURRENT_DATE
       AND ${sinRellenoRetiradoSql("e")}
     ORDER BY year DESC`,
  );

  return rows.map((row) => Number(row.year));
}

type EventSearchRow = {
  id: number;
  name: string;
  event_date: string | null;
  location: string | null;
  image_url: string | null;
  start_time?: string | null;
  prelims_time?: string | null;
  early_prelims_time?: string | null;
  to_come?: boolean;
};

// Búsqueda de eventos por nombre/ubicación para el buscador global.
// Prioriza los más próximos (futuros) y luego los más recientes.
export async function searchEvents(
  query: string,
  limit = 5,
): Promise<EventSearchResult[]> {
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    return [];
  }

  const rows = await sql<EventSearchRow>(
    `SELECT e.id, e.name, e.event_date::text AS event_date, e.location, e.image_url,
            e.start_time::text AS start_time, e.prelims_time::text AS prelims_time,
            e.early_prelims_time::text AS early_prelims_time,
            -- the base counts in UTC: a night that starts at 02:00 in Spain is already «yesterday» at 01:00
            (e.status = 'upcoming' AND (e.event_date >= CURRENT_DATE OR e.start_time > now())) AS to_come
     FROM events e
     -- [d-relleno] Paréntesis obligatorios: el filtro del relleno abarca las
     -- dos ramas del OR. Un futuro sin combates sí sale (está anunciado).
     WHERE (f_unaccent(e.name) ILIKE f_unaccent($1) OR f_unaccent(e.location) ILIKE f_unaccent($1))
       AND ${sinRellenoRetiradoSql("e")}
     ORDER BY
       CASE WHEN lower(f_unaccent(e.name)) = lower(f_unaccent($2)) THEN 0 ELSE 1 END,
       CASE WHEN lower(f_unaccent(e.name)) LIKE lower(f_unaccent($3)) THEN 0 ELSE 1 END,
       e.event_date DESC NULLS LAST,
       e.id DESC
     LIMIT $4`,
    // Escapados: un "%" del visitante casaría todos los eventos. El $2 se
    // compara con "=", no con LIKE, así que va literal.
    [containsPattern(trimmedQuery), trimmedQuery, startsWithPattern(trimmedQuery), limit],
  );

  return rows.map((row) => ({
    id: row.id,
    name: eventDisplayName(row.name),
    eventDate: row.event_date,
    // [fecha-velada] A past event keeps its plain date.
    when: row.to_come
      ? veladaWhenText({
          eventDate: row.event_date,
          startTime: row.start_time,
          prelimsTime: row.prelims_time,
          earlyPrelimsTime: row.early_prelims_time,
        })
      : null,
    location: row.location,
    imageUrl: absolutePoster(row.image_url),
  }));
}

type UpcomingEventRow = {
  id: number;
  name: string;
  headliner: string | null;
  event_date: string | null;
  start_time: string | null;
  location: string | null;
  image_url: string | null;
  broadcast: string | null;
  ticket_url: string | null;
  tagline: string | null;
  fight_count: string;
  tier: EventTier;
};

// ⚠️ AQUÍ NO VA EL FILTRO DEL DESTACADO, Y ES A PROPÓSITO. Esto es una LISTA
// ("¿qué eventos hay?"), no una elección ("¿cuál destaco?"): no tiene LIMIT, y
// el filtro del destacado escondería también el Contender Series y el TUF. Lleva
// el suyo, enListaDeEventosSql, que solo saca los Road To UFC (el dueño,
// 30-oct-2026: «solo los Road to UFC»); su ficha y el buscador los siguen
// encontrando. Se trae `tier` para rotular lo que sí se lista (Contender, TUF).
async function getUpcomingEventsUncached(): Promise<UpcomingEventItem[]> {
  const rows = await sql<UpcomingEventRow>(
    `SELECT e.id, e.name, e.headliner, e.event_date::text AS event_date,
            e.start_time::text AS start_time, e.location, e.image_url,
            e.broadcast, e.ticket_url, e.tagline, e.tier,
            count(f.id)::text AS fight_count
     FROM events e
     -- BE7: las canceladas fuera del conteo, igual que en getPastEvents.
     LEFT JOIN fights f
       ON f.event_id = e.id AND f.status IS DISTINCT FROM 'cancelled'
     -- status='upcoming' marca la intención, pero un evento puede quedarse en
     -- 'upcoming' hasta que el scraper lo complete. El guard de fecha lo saca de
     -- "Próximos" en cuanto pasa su día (la lista de "Pasados" lo recoge por fecha).
     -- Pero el guard de fecha NO basta el día del evento: el 25-jul-2026 esta lista
     -- seguía encabezada por una velada terminada a las 18:55 UTC, porque
     -- event_date = CURRENT_DATE la mantiene dentro y el ORDER BY ascendente la pone
     -- primera. Miramos el DATO (¿cayó el estelar?) en vez de deducirlo de la fecha.
     -- El alias \`f\` de MAIN_EVENT_FINISHED_SQL es el de su propia subconsulta y
     -- sombrea al del LEFT JOIN de arriba: es lo que queremos (la subconsulta se
     -- basta sola y solo correlaciona por e.id).
     WHERE e.status = 'upcoming'
       AND (e.event_date >= CURRENT_DATE OR e.event_date IS NULL)
       AND NOT ${MAIN_EVENT_FINISHED_SQL}
       AND ${enListaDeEventosSql("e")}
     GROUP BY e.id, e.name, e.headliner, e.event_date, e.start_time,
              e.location, e.image_url, e.broadcast, e.ticket_url, e.tagline,
              e.tier
     ORDER BY e.event_date ASC, e.id ASC`,
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    headliner: row.headliner,
    eventDate: row.event_date,
    startTime: row.start_time,
    location: row.location,
    imageUrl: absolutePoster(row.image_url),
    broadcast: row.broadcast,
    ticketUrl: row.ticket_url,
    tagline: row.tagline,
    fightCount: Number(row.fight_count),
    tier: row.tier,
  }));
}

// 10 min. La cartelera futura la reescribe refresh-upcoming.yml (06:00), pero
// también cambia SOLA al terminar una velada: el evento deja de ser "próximo" en
// cuanto cae el estelar. Como nada revalida el tag en ese momento, el TTL es lo
// único que lo arregla, y 10 min es el retraso máximo tolerable para que un
// evento ya terminado no siga anunciándose como próximo.
const getUpcomingEventsCached = unstable_cache(
  getUpcomingEventsUncached,
  ["upcoming-events"],
  { revalidate: 600, tags: ["events"] },
);

export async function getUpcomingEvents(): Promise<UpcomingEventItem[]> {
  try {
    return await getUpcomingEventsCached();
  } catch (error) {
    console.error("getUpcomingEvents: no se pudo leer la cartelera:", error);
    return [];
  }
}

type EventNeighbourRow = {
  side: "prev" | "next";
  id: number;
  name: string;
  event_date: string | null;
  start_time: string | null;
  prelims_time: string | null;
  early_prelims_time: string | null;
  location: string | null;
};

// [n-30] «Otras veladas»: the event before and the event after this one, among
// the ones in either tab of /eventos: the same filters as getPastEvents and
// getUpcomingEvents, and their same order (date, then id: five dates have two
// cards). Walking «Siguiente» goes through the whole list, skipping none.
async function getEventNeighboursUncached(eventId: number): Promise<EventNeighbours> {
  const listed = `${enListaDeEventosSql("e")}
        AND ${sinRellenoRetiradoSql("e")}
        AND (e.event_date < CURRENT_DATE OR e.status = 'upcoming' OR ${MAIN_EVENT_FINISHED_SQL})`;
  const columns = `e.id, e.name, e.event_date::text AS event_date, e.start_time::text AS start_time,
             e.prelims_time::text AS prelims_time, e.early_prelims_time::text AS early_prelims_time, e.location`;
  const rows = await sql<EventNeighbourRow>(
    `WITH cur AS (SELECT id, event_date FROM events WHERE id = $1)
     (SELECT 'prev' AS side, ${columns}
      FROM events e CROSS JOIN cur
      WHERE (e.event_date, e.id) < (cur.event_date, cur.id)
        AND ${listed}
      ORDER BY e.event_date DESC, e.id DESC
      LIMIT 1)
     UNION ALL
     (SELECT 'next' AS side, ${columns}
      FROM events e CROSS JOIN cur
      WHERE (e.event_date, e.id) > (cur.event_date, cur.id)
        AND ${listed}
      ORDER BY e.event_date ASC, e.id ASC
      LIMIT 1)`,
    [eventId],
  );
  const pick = (side: EventNeighbourRow["side"]): EventNeighbour | null => {
    const row = rows.find((r) => r.side === side);
    return row
      ? {
          id: row.id,
          name: row.name,
          eventDate: row.event_date,
          startTime: row.start_time,
          prelimsTime: row.prelims_time,
          earlyPrelimsTime: row.early_prelims_time,
          location: row.location,
        }
      : null;
  };
  return { prev: pick("prev"), next: pick("next") };
}

// 10 min, like «Próximos»: a card is announced, renamed or withdrawn there.
const getEventNeighboursCached = unstable_cache(getEventNeighboursUncached, ["event-neighbours"], {
  revalidate: 600,
  tags: ["events"],
});

/** Never throws: a secondary read cannot take the event page down. */
export async function getEventNeighbours(eventId: number): Promise<EventNeighbours> {
  try {
    return await getEventNeighboursCached(eventId);
  } catch (error) {
    console.error("getEventNeighbours: no se pudieron leer las veladas de al lado:", error);
    return { prev: null, next: null };
  }
}

type EventRow = {
  id: number;
  name: string;
  event_date: string | null;
  location: string | null;
  status: string | null;
  start_time: string | null;
  image_url: string | null;
  faceoff_video_id: string | null;
  // Migración 029. El título REAL del vídeo del careo. NULL en los careos
  // casados antes de la migración: la ficha del evento sigue funcionando sin él.
  faceoff_video_title: string | null;
  // Migración 029. El vídeo del pesaje oficial y su título real. NULL = no hay
  // vídeo y no se pinta nada (ni hueco ni «no disponible»).
  weighin_video_id: string | null;
  weighin_video_title: string | null;
  // Migración 033. La rueda de prensa y su título real, fijados a mano. NULL =
  // no hay vídeo y no se pinta nada.
  press_video_id: string | null;
  press_video_title: string | null;
  // [countdown] Migración 038. El episodio «Countdown» de la UFC y su título
  // real. NULL = no hay vídeo y no se pinta nada.
  countdown_video_id: string | null;
  countdown_video_title: string | null;
  // Migración 027. El vídeo que la UFC emite EN ABIERTO la noche de la velada,
  // que NO es el combate estelar: ese es de pago. Suele ser la previa. NULL =
  // no hay directo y no se pinta nada.
  live_video_id: string | null;
  // El título REAL del vídeo. No es un adorno: es lo que evita inventarse un
  // rótulo que haga creer que ahí se ve el combate.
  live_video_title: string | null;
  broadcast: string | null;
  ticket_url: string | null;
  tagline: string | null;
  headliner: string | null;
  // FE9: procedencia del evento; con source='ufc.com', source_id es el slug.
  source: string | null;
  source_id: string | null;
  // FE5b (migración 011): horarios de los tramos previos al main card.
  early_prelims_time: string | null;
  prelims_time: string | null;
};

// BE3 (migración 010): bonos del evento. FOTN referencia la pelea (fight_id);
// POTN referencia al luchador (fighter_id). La columna contraria queda NULL.
type FightBonusRow = {
  fight_id: number | null;
  fighter_id: number | null;
  bonus_type: string;
};

type BoutRow = {
  fight_id: number;
  weight_class: string | null;
  method: string | null;
  end_round: number | null;
  end_time: string | null;
  scheduled_rounds: number | null;
  winner_id: number | null;
  bout_order: number | null;
  card_segment: string | null;
  // BE7/BE9b (migración 010): NULL o 'cancelled'; boolean de pelea titular.
  status: string | null;
  is_title_fight: boolean | null;
  is_tournament_final: boolean | null;
  odds_red: string | null;
  odds_blue: string | null;
  red_fighter_name: string;
  blue_fighter_name: string;
  red_id: number | null;
  red_name: string | null;
  red_nickname: string | null;
  red_headshot: string | null;
  red_nationality: string | null;
  red_wins: number | null;
  red_losses: number | null;
  red_draws: number | null;
  // Ficha física para el mini tale-of-the-tape (FE6). height/reach son numeric
  // en la BD: se seleccionan ::text y se convierten con Number() (como fights.ts).
  red_height_cm: string | null;
  red_reach_cm: string | null;
  red_stance: string | null;
  red_birth_date: string | null;
  blue_id: number | null;
  blue_name: string | null;
  blue_nickname: string | null;
  blue_headshot: string | null;
  blue_nationality: string | null;
  blue_wins: number | null;
  blue_losses: number | null;
  blue_draws: number | null;
  blue_height_cm: string | null;
  blue_reach_cm: string | null;
  blue_stance: string | null;
  blue_birth_date: string | null;
  red_rank: number | null;
  blue_rank: number | null;
};

// Cartelera completa de un evento, ya mapeada a EventBout. Privada del módulo:
// la comparten getEventDetail y getLastEventResults (FE10) para no duplicar la
// query LATERAL de rankings ni el mapeo de esquinas.
//
// LEFT JOIN: los próximos pueden tener luchadores TBD (fighter_red_id/blue_id NULL).
// En esos casos usamos fighter_red_name/fighter_blue_name (siempre rellenos).
// bout_order ordena el cartel (1 = estelar); NULLS LAST para eventos lejanos sin orden.
// Ranking (FE2): LATERAL por esquina contra el ÚLTIMO snapshot de rankings (mismo
// patrón que fighters.detail). Se excluye P4P: queremos la posición en SU división;
// rank_position 0 = campeón, y ORDER BY rank_position elige la mejor si hay varias.
//
// BE7: por defecto EXCLUYE las peleas canceladas (fights.status='cancelled');
// getEventDetail pasa includeCancelled=true para separarlas él mismo y poder
// pintar la sección "Peleas canceladas" en eventos futuros.
async function fetchEventBouts(
  eventId: number,
  includeCancelled = false,
): Promise<EventBout[]> {
  const cancelledFilter = includeCancelled
    ? ""
    : " AND fi.status IS DISTINCT FROM 'cancelled'";
  const boutRows = await sql<BoutRow>(
    `WITH latest_ranking AS (SELECT MAX(snapshot_date) AS d FROM rankings)
     SELECT fi.id AS fight_id, fi.weight_class, fi.method, fi.end_round, fi.end_time,
            fi.scheduled_rounds, fi.winner_id, fi.bout_order, fi.card_segment,
            -- [d-titulo] Solo el cinturón UFC: fuera las finales del TUF y
            -- del Road to UFC que ufcstats marca igual (cinturon-ufc.ts).
            fi.status, ${cinturonUfcSql("fi", "ev")} AS is_title_fight,
            -- [b-pre2001] La final de torneo de antes de 2001: no es cinturón,
            -- pero sí el estelar del UFC 10 y los Ultimate Ultimate (mainBoutOf).
            ${finalDeTorneoMarcadaSql("fi", "ev")} AS is_tournament_final,
            fi.odds_red, fi.odds_blue,
            fi.fighter_red_name AS red_fighter_name,
            fi.fighter_blue_name AS blue_fighter_name,
            red.id AS red_id, red.name AS red_name, red.nickname AS red_nickname,
            red.headshot_url AS red_headshot, red.nationality AS red_nationality,
            red.wins AS red_wins, red.losses AS red_losses, red.draws AS red_draws,
            red.height_cm::text AS red_height_cm, red.reach_cm::text AS red_reach_cm,
            red.stance AS red_stance, red.birth_date::text AS red_birth_date,
            blue.id AS blue_id, blue.name AS blue_name, blue.nickname AS blue_nickname,
            blue.headshot_url AS blue_headshot, blue.nationality AS blue_nationality,
            blue.wins AS blue_wins, blue.losses AS blue_losses, blue.draws AS blue_draws,
            blue.height_cm::text AS blue_height_cm, blue.reach_cm::text AS blue_reach_cm,
            blue.stance AS blue_stance, blue.birth_date::text AS blue_birth_date,
            red_rank.rank_position AS red_rank,
            blue_rank.rank_position AS blue_rank
     FROM fights fi
     LEFT JOIN fighters red ON red.id = fi.fighter_red_id
     LEFT JOIN fighters blue ON blue.id = fi.fighter_blue_id
     LEFT JOIN LATERAL (
       SELECT r.rank_position
       FROM rankings r
       WHERE r.fighter_id = red.id
         AND r.snapshot_date = (SELECT d FROM latest_ranking)
         AND r.division NOT IN ('mens_pound_for_pound', 'womens_pound_for_pound')
       ORDER BY r.rank_position ASC
       LIMIT 1
     ) red_rank ON true
     LEFT JOIN LATERAL (
       SELECT r.rank_position
       FROM rankings r
       WHERE r.fighter_id = blue.id
         AND r.snapshot_date = (SELECT d FROM latest_ranking)
         AND r.division NOT IN ('mens_pound_for_pound', 'womens_pound_for_pound')
       ORDER BY r.rank_position ASC
       LIMIT 1
     ) blue_rank ON true
     -- [d-titulo] La fecha del evento, para la regla del cinturón.
     LEFT JOIN events ev ON ev.id = fi.event_id
     WHERE fi.event_id = $1${cancelledFilter}
     ORDER BY fi.bout_order ASC NULLS LAST, fi.id ASC`,
    [eventId],
  );

  return boutRows.map((row) => ({
    fightId: row.fight_id,
    weightClass: row.weight_class,
    method: row.method,
    endRound: row.end_round,
    endTime: row.end_time,
    scheduledRounds: row.scheduled_rounds,
    winnerId: row.winner_id,
    boutOrder: row.bout_order,
    cardSegment: row.card_segment,
    status: row.status,
    isTitleFight: row.is_title_fight ?? false,
    isTournamentFinal: row.is_tournament_final ?? false,
    oddsRed: row.odds_red != null ? Number(row.odds_red) : null,
    oddsBlue: row.odds_blue != null ? Number(row.odds_blue) : null,
    red:
      row.red_id != null
        ? {
            id: row.red_id,
            name: row.red_name ?? row.red_fighter_name,
            nickname: row.red_nickname,
            headshotUrl: row.red_headshot,
            nationality: row.red_nationality,
            wins: row.red_wins ?? 0,
            losses: row.red_losses ?? 0,
            draws: row.red_draws ?? 0,
            rank: row.red_rank,
            heightCm: row.red_height_cm ? Number(row.red_height_cm) : null,
            reachCm: row.red_reach_cm ? Number(row.red_reach_cm) : null,
            stance: row.red_stance,
            birthDate: row.red_birth_date,
          }
        : {
            id: null,
            name: row.red_fighter_name,
            nickname: null,
            headshotUrl: null,
            nationality: null,
            wins: 0,
            losses: 0,
            draws: 0,
            rank: null,
            heightCm: null,
            reachCm: null,
            stance: null,
            birthDate: null,
          },
    blue:
      row.blue_id != null
        ? {
            id: row.blue_id,
            name: row.blue_name ?? row.blue_fighter_name,
            nickname: row.blue_nickname,
            headshotUrl: row.blue_headshot,
            nationality: row.blue_nationality,
            wins: row.blue_wins ?? 0,
            losses: row.blue_losses ?? 0,
            draws: row.blue_draws ?? 0,
            rank: row.blue_rank,
            heightCm: row.blue_height_cm ? Number(row.blue_height_cm) : null,
            reachCm: row.blue_reach_cm ? Number(row.blue_reach_cm) : null,
            stance: row.blue_stance,
            birthDate: row.blue_birth_date,
          }
        : {
            id: null,
            name: row.blue_fighter_name,
            nickname: null,
            headshotUrl: null,
            nationality: null,
            wins: 0,
            losses: 0,
            draws: 0,
            rank: null,
            heightCm: null,
            reachCm: null,
            stance: null,
            birthDate: null,
          },
  }));
}

// Las columnas que llegan con una migración de mma-ingesta que puede ir POR
// DETRÁS del despliegue: la rueda de prensa (033) y el countdown (038,
// [countdown] 11-dic-2026). Cada grupo se pide de verdad o, si la base aún no
// lo tiene, como NULL: la misma consulta sirve antes y después de la migración.
const LATE_COLUMNS = [
  { migration: "033", what: "rueda de prensa", prefix: "press_video_", columns: ["press_video_id", "press_video_title"] },
  { migration: "038", what: "countdown", prefix: "countdown_video_", columns: ["countdown_video_id", "countdown_video_title"] },
] as const;
type LateColumns = (typeof LATE_COLUMNS)[number];

function eventDetailQuery(pending: ReadonlySet<LateColumns>): string {
  const late = LATE_COLUMNS.map((group) =>
    group.columns.map((column) => (pending.has(group) ? `NULL::text AS ${column}` : column)).join(", "),
  ).join(",\n            ");
  return `SELECT id, name, event_date::text AS event_date, location,
            status, start_time::text AS start_time, image_url, faceoff_video_id,
            faceoff_video_title, weighin_video_id, weighin_video_title,
            ${late},
            live_video_id, live_video_title,
            broadcast, ticket_url, tagline, headliner, source, source_id,
            early_prelims_time::text AS early_prelims_time,
            prelims_time::text AS prelims_time
     FROM events WHERE id = $1`;
}

// ¿Es una de esas migraciones sin aplicar? Solo un 42703 (columna inexistente)
// que nombra una columna de un grupo que aún se pide de verdad. Cualquier otro
// error se relanza tal cual: otra columna que falte es un fallo de verdad, y un
// Neon caído o un GRANT olvidado no se disfrazan de «no hay rueda de prensa».
function pendingMigration(error: unknown, pending: ReadonlySet<LateColumns>): LateColumns | null {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code !== "42703" || typeof message !== "string") return null;
  return LATE_COLUMNS.find((group) => !pending.has(group) && message.includes(group.prefix)) ?? null;
}

// 🪤 RED PARA EL ORDEN DE DESPLIEGUE. La 033 y la 038 las aplica otra mano en
// mma-ingesta y Vercel despliega solo con cada merge a main: nada garantiza que
// la columna exista cuando llegue este código. Sin esta red, un merge
// adelantado tumba /eventos/[id] (también su generateMetadata), /en-vivo y
// /ufc-hoy, porque ninguna captura el error. Con ella, la ficha sale entera y
// sin ese vídeo, como un evento que no lo tiene fijado. El mismo patrón que la
// escalera del Salón de la Fama (hall-of-fame.ts): servir antes Y después.
//
// Con las migraciones aplicadas es una sola consulta, como siempre; el viaje de
// más solo se paga en el hueco (uno por grupo que falte, como mucho dos), y lo
// de dentro de la caché caduca a los 60 s.
async function fetchEventRow(id: number): Promise<EventRow | undefined> {
  const pending = new Set<LateColumns>();
  for (;;) {
    try {
      return (await sql<EventRow>(eventDetailQuery(pending), [id]))[0];
    } catch (error) {
      const group = pendingMigration(error, pending);
      if (!group) throw error;
      console.warn(
        `getEventDetail(${id}): la base aún no tiene la migración ${group.migration}; se sirve la ficha sin ${group.what}:`,
        (error as { message?: string }).message,
      );
      pending.add(group);
    }
  }
}

async function getEventDetailUncached(
  id: number,
): Promise<EventDetail | null> {
  const event = await fetchEventRow(id);
  if (!event) {
    return null;
  }

  // BE7: pedimos TAMBIÉN las canceladas para separarlas en cancelledBouts.
  // BE3: los bonos del evento van en query aparte (una tabla pequeña; el JOIN
  // ensancharía las filas de la query LATERAL para 2-3 matches como mucho).
  const [allBouts, bonusRows] = await Promise.all([
    fetchEventBouts(id, true),
    sql<FightBonusRow>(
      `SELECT fight_id, fighter_id, bonus_type
       FROM fight_bonuses
       WHERE event_id = $1`,
      [id],
    ),
  ]);

  // FOTN premia la pelea; POTN premia al luchador (en cualquiera de sus esquinas).
  const fotnFightIds = new Set(
    bonusRows
      .filter((row) => row.bonus_type === "FOTN" && row.fight_id != null)
      .map((row) => row.fight_id),
  );
  const potnFighterIds = new Set(
    bonusRows
      .filter((row) => row.bonus_type === "POTN" && row.fighter_id != null)
      .map((row) => row.fighter_id),
  );

  const decorated = allBouts.map((bout) => ({
    ...bout,
    isFotn: fotnFightIds.has(bout.fightId),
    red:
      bout.red.id != null && potnFighterIds.has(bout.red.id)
        ? { ...bout.red, isPotn: true }
        : bout.red,
    blue:
      bout.blue.id != null && potnFighterIds.has(bout.blue.id)
        ? { ...bout.blue, isPotn: true }
        : bout.blue,
  }));

  const bouts = decorated.filter((bout) => bout.status !== "cancelled");
  const cancelledBouts = decorated.filter(
    (bout) => bout.status === "cancelled",
  );

  return {
    id: event.id,
    name: event.name,
    eventDate: event.event_date,
    location: event.location,
    status: event.status,
    startTime: event.start_time,
    imageUrl: absolutePoster(event.image_url),
    faceoffVideoId: event.faceoff_video_id,
    faceoffVideoTitle: event.faceoff_video_title,
    weighinVideoId: event.weighin_video_id,
    weighinVideoTitle: event.weighin_video_title,
    pressVideoId: event.press_video_id,
    pressVideoTitle: event.press_video_title,
    countdownVideoId: event.countdown_video_id,
    countdownVideoTitle: event.countdown_video_title,
    liveVideoId: event.live_video_id,
    liveVideoTitle: event.live_video_title,
    broadcast: event.broadcast,
    ticketUrl: event.ticket_url,
    tagline: event.tagline,
    headliner: event.headliner,
    source: event.source,
    sourceId: event.source_id,
    earlyPrelimsTime: event.early_prelims_time,
    prelimsTime: event.prelims_time,
    bouts,
    cancelledBouts,
  };
}

// 60 s, Y EL NUMERO IMPORTA. La ficha de evento hace 4 consultas y es de las
// rutas más pedidas, así que cachearla es obligatorio. Pero durante una velada
// esta página es donde se ven caer los resultados, y NADA la revalida por tag:
// el bucle del directo escribe en la base y no avisa a la web (el único que
// llama a /api/revalidate es refresh-news.yml, 3 veces al día).
//
// Con 60 s, un resultado tarda como mucho un minuto en aparecer — y durante la
// velada eso no cuesta nada, porque el bucle está escribiendo cada 20 s y Neon
// está despierta de todas formas. Fuera de velada, 60 s siguen absorbiendo el
// tráfico repetido, que es de donde viene el gasto.
//
// ⚠️ NO SUBIR ESTE TTL sin que antes el bucle del directo revalide el tag
// "events" al sellar cada combate. Si se sube sin eso, la web se queda muda en
// mitad de una velada, que es el peor momento posible.
const getEventDetailCached = unstable_cache(
  // [seg-5] Joined, not kept: the 60 s are the same.
  sharedRead(0, getEventDetailUncached),
  ["event-detail"],
  { revalidate: 60, tags: ["events"] },
);

// cache(): la página de detalle ejecuta esta misma query dos veces por request
// (generateMetadata + render). Dedupe intra-request sin cambiar firma ni resultado (#7).
export const getEventDetail = cache(
  (id: number): Promise<EventDetail | null> => getEventDetailCached(id),
);

type NextEventRow = {
  id: number;
  name: string;
  event_date: string | null;
  start_time: string | null;
  prelims_time: string | null;
  early_prelims_time: string | null;
  location: string | null;
  image_url: string | null;
  broadcast: string | null;
  // Migración 027: el directo en abierto de la UFC. La portada lo enmarca justo
  // debajo del hero.
  live_video_id: string | null;
  live_video_title: string | null;
};

type MainEventRow = {
  fight_id: number;
  weight_class: string | null;
  red_fighter_name: string;
  blue_fighter_name: string;
  red_id: number | null;
  red_name: string | null;
  red_nickname: string | null;
  red_headshot: string | null;
  red_standing_body: string | null;
  red_standing_body_l: string | null;
  red_standing_body_r: string | null;
  red_full_body: string | null;
  red_nationality: string | null;
  red_wins: number | null;
  red_losses: number | null;
  red_draws: number | null;
  blue_id: number | null;
  blue_name: string | null;
  blue_nickname: string | null;
  blue_headshot: string | null;
  blue_standing_body: string | null;
  blue_standing_body_l: string | null;
  blue_standing_body_r: string | null;
  blue_full_body: string | null;
  blue_nationality: string | null;
  blue_wins: number | null;
  blue_losses: number | null;
  blue_draws: number | null;
  red_rank: number | null;
  blue_rank: number | null;
};

// Columnas de una esquina del combate estelar ya desprefijadas (red_/blue_).
type HeroCornerCols = {
  id: number | null;
  name: string | null;
  fallbackName: string; // fights.fighter_*_name, siempre relleno
  nickname: string | null;
  headshot: string | null;
  standingBody: string | null;
  standingBodyL: string | null;
  standingBodyR: string | null;
  fullBody: string | null;
  nationality: string | null;
  wins: number | null;
  losses: number | null;
  draws: number | null;
  rank: number | null;
};

// Esquina del combate estelar (FE1). Mismo criterio TBD que fetchEventBouts:
// sin ficha (id NULL) caemos al nombre plano de la tabla fights.
// La ficha física (FE6) va siempre a NULL: el hero de la home no la pinta y
// así la query no arrastra columnas que nadie usa.
function toHeroFighter(cols: HeroCornerCols): NextEventHeroFighter {
  if (cols.id == null) {
    return {
      id: null,
      name: cols.fallbackName,
      nickname: null,
      headshotUrl: null,
      nationality: null,
      wins: 0,
      losses: 0,
      draws: 0,
      rank: null,
      heightCm: null,
      reachCm: null,
      stance: null,
      birthDate: null,
      fullBodyUrl: null,
      standingBodyUrl: null,
      standingBodyUrlL: null,
      standingBodyUrlR: null,
    };
  }

  return {
    id: cols.id,
    name: cols.name ?? cols.fallbackName,
    nickname: cols.nickname,
    headshotUrl: cols.headshot,
    nationality: cols.nationality,
    wins: cols.wins ?? 0,
    losses: cols.losses ?? 0,
    draws: cols.draws ?? 0,
    rank: cols.rank,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    fullBodyUrl: cols.fullBody,
    standingBodyUrl: cols.standingBody,
    standingBodyUrlL: cols.standingBodyL,
    standingBodyUrlR: cols.standingBodyR,
  };
}

// FE1: el próximo evento (el de fecha >= hoy más cercana) con su COMBATE
// ESTELAR para el módulo "Up Next" de la home. El estelar es la primera pelea
// según el mismo orden que usa la cartelera (bout_order ASC NULLS LAST, 1 =
// estelar) y el ranking de cada esquina reutiliza el patrón LATERAL de
// fetchEventBouts. Devuelve null si no hay eventos futuros.
async function getNextEventHeroUncached(): Promise<NextEventHero | null> {
  const eventRows = await sql<NextEventRow>(
    `SELECT e.id, e.name, e.event_date::text AS event_date,
            e.start_time::text AS start_time,
            -- Los dos tramos previos: sin ellos el hero no sabe CUANDO empieza
            -- de verdad la velada, y fechaba con event_date (el dia local de la
            -- sede), que para el 1087 iba 24 h por delante de su cuenta atras.
            e.prelims_time::text AS prelims_time,
            e.early_prelims_time::text AS early_prelims_time,
            e.location, e.image_url, e.broadcast,
            e.live_video_id, e.live_video_title
     FROM events e
     WHERE COALESCE(
             e.start_time,
             (e.event_date + interval '1 day')::timestamptz
           ) > now() - interval '6 hours'
       AND e.status IS DISTINCT FROM 'completed'
       -- Un evento cuyo estelar ya cayó deja de ser "el próximo": pasa a
       -- "Último evento" (getLastEventResults) aunque el cron aún no lo haya
       -- marcado completed. Sin esto la home seguía con "¡ES HOY!/Ver en directo".
       AND NOT ${MAIN_EVENT_FINISHED_SQL}
       -- Un Road To UFC / Contender Series / TUF NO puede ser el hero, aunque
       -- caiga antes por fecha. El 26-ago-2026 el "Road To UFC" del viernes
       -- (2 combates, sin sede ni póster) desplazó de la portada al UFC Fight
       -- Night del sábado. Ver src/lib/event-tier.ts y la migración 028.
       AND ${eventoPrincipalSql("e")}
       -- [n-1] Y una velada anunciada sin un solo combate activo tampoco: la
       -- portada contaba hacia un evento vacío si caía antes por fecha.
       AND ${conCarteleraSql("e")}
     ORDER BY e.event_date ASC, e.id ASC
     LIMIT 1`,
  );
  const event = eventRows[0];
  if (!event) {
    return null;
  }

  const boutRows = await sql<MainEventRow>(
    `WITH latest_ranking AS (SELECT MAX(snapshot_date) AS d FROM rankings)
     SELECT fi.id AS fight_id, fi.weight_class,
            fi.fighter_red_name AS red_fighter_name,
            fi.fighter_blue_name AS blue_fighter_name,
            red.id AS red_id, red.name AS red_name, red.nickname AS red_nickname,
            red.headshot_url AS red_headshot,
            red.standing_body_url AS red_standing_body,
            red.standing_body_url_l AS red_standing_body_l,
            red.standing_body_url_r AS red_standing_body_r,
            red.full_body_url AS red_full_body,
            red.nationality AS red_nationality,
            red.wins AS red_wins, red.losses AS red_losses, red.draws AS red_draws,
            blue.id AS blue_id, blue.name AS blue_name, blue.nickname AS blue_nickname,
            blue.headshot_url AS blue_headshot,
            blue.standing_body_url AS blue_standing_body,
            blue.standing_body_url_l AS blue_standing_body_l,
            blue.standing_body_url_r AS blue_standing_body_r,
            blue.full_body_url AS blue_full_body,
            blue.nationality AS blue_nationality,
            blue.wins AS blue_wins, blue.losses AS blue_losses, blue.draws AS blue_draws,
            red_rank.rank_position AS red_rank,
            blue_rank.rank_position AS blue_rank
     FROM fights fi
     LEFT JOIN fighters red ON red.id = fi.fighter_red_id
     LEFT JOIN fighters blue ON blue.id = fi.fighter_blue_id
     LEFT JOIN LATERAL (
       SELECT r.rank_position
       FROM rankings r
       WHERE r.fighter_id = red.id
         AND r.snapshot_date = (SELECT d FROM latest_ranking)
         AND r.division NOT IN ('mens_pound_for_pound', 'womens_pound_for_pound')
       ORDER BY r.rank_position ASC
       LIMIT 1
     ) red_rank ON true
     LEFT JOIN LATERAL (
       SELECT r.rank_position
       FROM rankings r
       WHERE r.fighter_id = blue.id
         AND r.snapshot_date = (SELECT d FROM latest_ranking)
         AND r.division NOT IN ('mens_pound_for_pound', 'womens_pound_for_pound')
       ORDER BY r.rank_position ASC
       LIMIT 1
     ) blue_rank ON true
     -- BE7: si el estelar se cae, el hero debe enseñar la siguiente pelea viva.
     WHERE fi.event_id = $1
       AND fi.status IS DISTINCT FROM 'cancelled'
     ORDER BY fi.bout_order ASC NULLS LAST, fi.id ASC
     LIMIT 1`,
    [event.id],
  );
  const mainEventRow = boutRows[0];

  return {
    id: event.id,
    name: event.name,
    eventDate: event.event_date,
    startTime: event.start_time,
    prelimsTime: event.prelims_time,
    earlyPrelimsTime: event.early_prelims_time,
    location: event.location,
    imageUrl: absolutePoster(event.image_url),
    broadcast: event.broadcast,
    liveVideoId: event.live_video_id,
    liveVideoTitle: event.live_video_title,
    mainEvent: mainEventRow
      ? {
          fightId: mainEventRow.fight_id,
          weightClass: mainEventRow.weight_class,
          red: toHeroFighter({
            id: mainEventRow.red_id,
            name: mainEventRow.red_name,
            fallbackName: mainEventRow.red_fighter_name,
            nickname: mainEventRow.red_nickname,
            headshot: mainEventRow.red_headshot,
            standingBody: mainEventRow.red_standing_body,
            standingBodyL: mainEventRow.red_standing_body_l,
            standingBodyR: mainEventRow.red_standing_body_r,
            fullBody: mainEventRow.red_full_body,
            nationality: mainEventRow.red_nationality,
            wins: mainEventRow.red_wins,
            losses: mainEventRow.red_losses,
            draws: mainEventRow.red_draws,
            rank: mainEventRow.red_rank,
          }),
          blue: toHeroFighter({
            id: mainEventRow.blue_id,
            name: mainEventRow.blue_name,
            fallbackName: mainEventRow.blue_fighter_name,
            nickname: mainEventRow.blue_nickname,
            headshot: mainEventRow.blue_headshot,
            standingBody: mainEventRow.blue_standing_body,
            standingBodyL: mainEventRow.blue_standing_body_l,
            standingBodyR: mainEventRow.blue_standing_body_r,
            fullBody: mainEventRow.blue_full_body,
            nationality: mainEventRow.blue_nationality,
            wins: mainEventRow.blue_wins,
            losses: mainEventRow.blue_losses,
            draws: mainEventRow.blue_draws,
            rank: mainEventRow.blue_rank,
          }),
        }
      : null,
  };
}

type LastEventRow = {
  id: number;
  name: string;
  event_date: string | null;
  location: string | null;
  start_time: string | null;
  prelims_time: string | null;
  early_prelims_time: string | null;
};

// FE10: el último evento con resultados (el de fecha más reciente) con las 5
// primeras peleas de su cartelera estelar, en formato EventBout para reutilizar
// EventBoutRow. Incluye tanto los ya marcados 'completed' por el cron como el
// que ACABA de terminar (su estelar ya cayó) aunque siga 'upcoming': así pasa a
// "Último evento" al instante, en cuanto getNextEventHero lo saca de "Próximo".
async function getLastEventResultsUncached(): Promise<LastEventResults | null> {
  const rows = await sql<LastEventRow>(
    `SELECT e.id, e.name, e.event_date::text AS event_date, e.location,
            -- [d-20] Las horas de los tramos: «Revive la última» las pone en sus grupos.
            e.start_time::text AS start_time, e.prelims_time::text AS prelims_time,
            e.early_prelims_time::text AS early_prelims_time
     FROM events e
     -- Los paréntesis del OR son obligatorios: sin ellos el AND del tier se
     -- ataría solo a la segunda rama y un Road To UFC recién terminado podría
     -- ocupar el bloque "Último evento" de la portada.
     WHERE ((e.event_date < CURRENT_DATE AND e.status = 'completed')
        OR ${MAIN_EVENT_FINISHED_SQL})
       AND ${eventoPrincipalSql("e")}
       -- [d-relleno] Una velada de relleno retirada (pasada, sin combates)
       -- dejaría «Último evento» vacío en la portada.
       AND ${sinRellenoRetiradoSql("e")}
     -- NULLS LAST: la rama OR readmite eventos sin fecha (event_date NULL); sin
     -- esto, el DESC los pondría los PRIMEROS (NULLS FIRST por defecto en PG) y
     -- un evento histórico sin fecha se colaría como "Último evento".
     ORDER BY e.event_date DESC NULLS LAST, e.id DESC
     LIMIT 1`,
  );
  const event = rows[0];
  if (!event) {
    return null;
  }

  const [bouts, modelForecastKept] = await Promise.all([
    fetchEventBouts(event.id),
    hasModelForecast(event.id),
  ]);
  // "Main card": si el evento tiene segmentos nos quedamos con 'main'; en
  // eventos históricos sin card_segment la cartelera completa ya viene en el
  // orden correcto (estelar primero), así que vale tal cual.
  const hasSegments = bouts.some((bout) => bout.cardSegment != null);
  const mainCard = hasSegments
    ? bouts.filter((bout) => bout.cardSegment === "main")
    : bouts;

  return {
    id: event.id,
    name: event.name,
    eventDate: event.event_date,
    location: event.location,
    startTime: event.start_time ?? null,
    prelimsTime: event.prelims_time ?? null,
    earlyPrelimsTime: event.early_prelims_time ?? null,
    bouts: mainCard.slice(0, 5),
    // portada-res: the whole card from the same rows (cancelled bouts are
    // already out), so the home's box counts what /eventos/[id] counts.
    sections: groupBoutsBySegment(bouts),
    modelForecastKept,
  };
}

// A6 review: is the MODEL's forecast for this event frozen in fight_forecasts
// (p-1, migration 035)? While it is not, the home's box may promise «cuando
// guardemos la predicción del modelo…»; once it is (the 1105 is frozen on
// Friday 4-dec), that line would lie. Until migration 035 is applied the table
// does not exist and the query throws: that means «not kept», never a broken
// home section.
async function hasModelForecast(eventId: number): Promise<boolean> {
  try {
    const rows = await sql<{ kept: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM fight_forecasts ff
         JOIN fights f ON f.id = ff.fight_id
         WHERE f.event_id = $1 AND ff.source = 'model'
       ) AS kept`,
      [eventId],
    );
    return rows[0]?.kept === true;
  } catch {
    return false;
  }
}

// Cacheadas con unstable_cache: la home es dinámica (nonce de la CSP) pero reutiliza
// estos datos 30 min (la ventana del ISR anterior). El tag "home" permite refrescarlas
// on-demand desde /api/revalidate. El estado EN VIVO no se ve afectado: va por
// /en-vivo (force-dynamic) y el banner en vivo del cliente.
export const getNextEventHero = unstable_cache(
  getNextEventHeroUncached,
  ["next-event-hero"],
  { revalidate: 1800, tags: ["home"] },
);

export const getLastEventResults = unstable_cache(
  getLastEventResultsUncached,
  ["last-event-results"],
  { revalidate: 1800, tags: ["home"] },
);

type WeighInRow = {
  fight_id: number;
  fighter_id: number;
  fighter_name: string;
  headshot_url: string | null;
  weight_lbs: string | null;
  missed_weight: boolean | null;
};

// BE2 (migración 011): pesaje oficial de un evento. weigh_ins referencia la
// pelea y al luchador; el evento se resuelve vía fights. JOIN interno con
// fighters: una fila de báscula sin ficha de luchador no se puede pintar.
// NO filtramos canceladas a propósito: el pesaje ocurrió aunque la pelea se
// cayera después (a menudo precisamente por no dar el peso).
// weight_lbs es NUMERIC: ::text + Number() como el resto de numéricos del módulo.
export async function getEventWeighIns(
  eventId: number,
): Promise<EventWeighIn[]> {
  const rows = await sql<WeighInRow>(
    `SELECT w.fight_id, w.fighter_id, f.name AS fighter_name,
            f.headshot_url, w.weight_lbs::text AS weight_lbs, w.missed_weight
     FROM weigh_ins w
     JOIN fights fi ON fi.id = w.fight_id
     JOIN fighters f ON f.id = w.fighter_id
     WHERE fi.event_id = $1
     ORDER BY fi.bout_order ASC NULLS LAST, fi.id ASC, w.fighter_id ASC`,
    [eventId],
  );

  return rows.map((row) => ({
    fightId: row.fight_id,
    fighterId: row.fighter_id,
    fighterName: row.fighter_name,
    headshotUrl: row.headshot_url,
    weightLbs: row.weight_lbs != null ? Number(row.weight_lbs) : null,
    missedWeight: row.missed_weight ?? false,
  }));
}
