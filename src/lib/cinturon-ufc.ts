/**
 * [d-titulo] «Combate por el título» = SOLO el cinturón UFC.
 *
 * EL PROBLEMA QUE ARREGLA. `fights.is_title_fight` sale del icono del cinturón
 * de ufcstats, y ufcstats lo pone también en las finales de torneo: The
 * Ultimate Fighter (y sus ediciones Brasil, Latinoamérica, China, Nations…) y
 * Road to UFC. En el UFC 325 eran CUATRO «títulos»: el de Volkanovski y las tres
 * finales del Road to UFC (11957, 11958, 11959). El dueño, el 6-dic-2026: solo
 * cuenta el cinturón UFC.
 *
 * LA REGLA, la más robusta que dan los datos (medida el 6-dic-2026 sobre los 491
 * marcados): desde 2001 todo combate por un cinturón UFC es a CINCO asaltos, y
 * todas las finales de torneo son a TRES. Así que un `is_title_fight` a 3
 * asaltos programados no es un cinturón. Antes de 2001 (los UFC de torneo, las
 * superpeleas y el reglamento de un asalto largo) `scheduled_rounds` no
 * significa lo mismo y no sirve. `scheduled_rounds` NULL (desconocido)
 * respeta la marca: hoy no hay ninguno.
 *
 * [b-pre2001] ANTES DE 2001, LA FINAL DE UN TORNEO TAMPOCO ES UN CINTURÓN. Los
 * torneos de una noche (UFC 5-10, Ultimate Ultimate, los de pesados y medios de
 * 1997-99, el japonés del UFC 23) los marca ufcstats igual que las superpeleas
 * y los cinturones. Lo que los separa en los datos: en una final de torneo los
 * dos luchadores (o uno, si entró un suplente) YA habían peleado esa misma
 * noche; en una superpelea o un combate por el cinturón, ninguno. Medido el
 * 7-dic-2026 sobre los 40 marcados antes de 2001: 15 finales de torneo (todas
 * con otra pelea de alguno de los dos esa noche) y 25 cinturones (superpeleas
 * de UFC 5-9, pesados desde el UFC 12, medios desde Ultimate Japan, ligeros
 * desde Ultimate Brazil), ninguno con otra pelea esa noche. Cuadra uno por uno
 * con la historia (dueño, 7-dic: las finales de torneo no son cinturón).
 *
 * ⚠️ LO QUE ESTA REGLA NO SABE HACER SOLA. Cuatro cinturones de verdad tienen
 * `scheduled_rounds = 3` en la base, y es un dato mal guardado: Lesnar-Mir 2
 * (UFC 100, 10479) y los tres de Cris Cyborg (UFC 214 7372, UFC 222 7081, UFC
 * 232 6701), todos a cinco asaltos. Se salvan por su id
 * (CINTURONES_CON_ASALTOS_MAL_GUARDADOS), y no es cosmético: sin Lesnar-Mir el
 * UFC 100 (sin bout_order) se quedaba con un solo título y `mainBoutOf` lo
 * tomaba por estelar, así que la ficha publicaba «St-Pierre gana a Alves» como
 * el combate estelar (revisión del 6-dic-2026). La excepción sigue siendo
 * inocua si un día se corrige su `scheduled_rounds` en la base. El dato bueno
 * para no depender de los asaltos es el rótulo de la ficha de ufcstats («UFC
 * Heavyweight Title Bout» frente a «Ultimate Fighter … Tournament Title Bout»),
 * que la ingesta guarda en `fights.bout_label` (migración 036).
 *
 * [bout-label-web] When `bout_label` is not NULL the label decides on its own
 * (cinturonPorRotuloSql) and the round-based deduction above is skipped; when
 * it is NULL (future bouts, or not backfilled yet) the deduction stays as is.
 *
 * Devuelve un booleano SQL nunca NULL, listo para `AS is_title_fight`.
 */
export const ERA_CINTURON_DESDE = "2001-01-01";

/** Cinturones UFC a cinco asaltos que la base guarda a tres (medido el 6-dic-2026). */
export const CINTURONES_CON_ASALTOS_MAL_GUARDADOS = [10479, 7372, 7081, 6701] as const;

/**
 * [b-pre2001] ¿Alguno de los dos pelea OTRA vez en la misma cartelera? Eso es
 * una final de torneo de una noche. Los cancelados no cuentan.
 */
export function finalDeTorneoSql(fight = "fi"): string {
  return (
    `EXISTS (SELECT 1 FROM fights otra WHERE otra.event_id = ${fight}.event_id AND otra.id <> ${fight}.id ` +
    `AND otra.status IS DISTINCT FROM 'cancelled' ` +
    `AND (otra.fighter_red_id IN (${fight}.fighter_red_id, ${fight}.fighter_blue_id) ` +
    `OR otra.fighter_blue_id IN (${fight}.fighter_red_id, ${fight}.fighter_blue_id)))`
  );
}

/**
 * [bout-label-web] Whether UFCStats' bout label (`fights.bout_label`, stored
 * verbatim) is a UFC belt: "UFC ... Title Bout", the interim included ("UFC
 * Interim Lightweight Title Bout"). Not a UFC belt: the tournament finals ("...
 * Tournament Title Bout": TUF, Road to UFC, the old one-night tournaments),
 * the BMF ("UFC BMF Title Bout", owner's call on 6-dic-2026) and any non-title
 * label, even at five rounds ("Welterweight Bout"). Only meant for a NOT NULL
 * label: cinturonUfcSql checks that first.
 */
export function cinturonPorRotuloSql(fight = "fi"): string {
  return (
    `(${fight}.bout_label ILIKE 'UFC %Title Bout' ` +
    `AND ${fight}.bout_label NOT ILIKE '%Tournament%' ` +
    `AND ${fight}.bout_label NOT ILIKE '%BMF%')`
  );
}

/**
 * [d-19] The BMF belt («UFC BMF Title Bout»): not a UFC belt (above), but the
 * fight page's mock-up A gives it its own gold plate. The ONLY reliable field
 * is UFCStats' label: `is_title_fight` is false on the 4 BMF bouts stored and
 * nothing else in `fights` says it. Never guessed from the fighters (who holds
 * it) nor from the event's name. NULL label (future bouts until UFCStats
 * publishes it, or not backfilled) → false. SQL boolean, never NULL.
 */
export function bmfPorRotuloSql(fight = "fi"): string {
  return `COALESCE(${fight}.bout_label ILIKE '%BMF%', false)`;
}

export function cinturonUfcSql(fight = "fi", event = "e"): string {
  return (
    `COALESCE(CASE WHEN ${fight}.bout_label IS NOT NULL THEN ${cinturonPorRotuloSql(fight)} ELSE ` +
    `${fight}.is_title_fight AND (${fight}.scheduled_rounds IS DISTINCT FROM 3 ` +
    `OR ${event}.event_date < DATE '${ERA_CINTURON_DESDE}' ` +
    `OR ${fight}.id IN (${CINTURONES_CON_ASALTOS_MAL_GUARDADOS.join(", ")})) ` +
    `AND NOT (${event}.event_date < DATE '${ERA_CINTURON_DESDE}' AND ${finalDeTorneoSql(fight)}) END, false)`
  );
}

/**
 * [b-pre2001] La otra cara de la regla: la final de un torneo de una noche que
 * ufcstats marca como título (antes de 2001 y con alguno de los dos repitiendo
 * esa noche). NO es un cinturón, pero sí el combate estelar de su velada: en el
 * UFC 10 (11549), el Ultimate Ultimate '95 (11574) y el '96 (11531), sin
 * bout_order, era su única marca, y sin esta columna `mainBoutOf` se quedaba
 * sin estelar (revisión del 7-dic). Booleano SQL nunca NULL, para
 * `AS is_tournament_final`.
 */
export function finalDeTorneoMarcadaSql(fight = "fi", event = "e"): string {
  return (
    `COALESCE(${fight}.is_title_fight AND ${event}.event_date < DATE '${ERA_CINTURON_DESDE}' ` +
    `AND ${finalDeTorneoSql(fight)}, false)`
  );
}

/**
 * La misma pregunta para el historial de ESPN (`fight_history_espn`). Ahí no
 * hay asaltos programados, pero sí la promotora y el nombre del evento: las
 * finales de la Season 2 del Road to UFC (3-feb-2024) no están en `fights` y
 * llegaban con is_title_fight = true y promotion 'Road to UFC' (Tsuruya 7069,
 * Rongzhu 6848, Yizha 6851). Fuera el Road to UFC y The Ultimate Fighter; los
 * cinturones de otras promotoras (LFA, Bellator, Pancrase…) se quedan, y la
 * ficha los rotula con su promotora («Título LFA», titlePlate en
 * promotion-badge.ts) y no los cuenta en «N de sus últimas 10 peleas fueron
 * por el título» (historyHeadline): [b-regionales], dueño, 7-dic. «The Ultimate Fighter» y no
 * «Ultimate»: hay «Ultimate Fight League» y «Ultimate Battle Grounds».
 */
export function cinturonUfcEspnSql(h = "h"): string {
  return (
    `COALESCE(${h}.is_title_fight AND COALESCE(${h}.promotion, '') NOT ILIKE 'Road to UFC%' ` +
    `AND COALESCE(${h}.event_name, '') NOT ILIKE '%Road to UFC%' ` +
    `AND COALESCE(${h}.event_name, '') NOT ILIKE '%The Ultimate Fighter%', false)`
  );
}
