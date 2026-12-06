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
 * significa lo mismo y se respeta la marca tal cual. `scheduled_rounds` NULL
 * (desconocido) también la respeta: hoy no hay ninguno.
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
 * que la ingesta no guarda.
 *
 * Devuelve un booleano SQL nunca NULL, listo para `AS is_title_fight`.
 */
export const ERA_CINTURON_DESDE = "2001-01-01";

/** Cinturones UFC a cinco asaltos que la base guarda a tres (medido el 6-dic-2026). */
export const CINTURONES_CON_ASALTOS_MAL_GUARDADOS = [10479, 7372, 7081, 6701] as const;

export function cinturonUfcSql(fight = "fi", event = "e"): string {
  return (
    `COALESCE(${fight}.is_title_fight AND (${fight}.scheduled_rounds IS DISTINCT FROM 3 ` +
    `OR ${event}.event_date < DATE '${ERA_CINTURON_DESDE}' ` +
    `OR ${fight}.id IN (${CINTURONES_CON_ASALTOS_MAL_GUARDADOS.join(", ")})), false)`
  );
}

/**
 * La misma pregunta para el historial de ESPN (`fight_history_espn`). Ahí no
 * hay asaltos programados, pero sí la promotora y el nombre del evento: las
 * finales de la Season 2 del Road to UFC (3-feb-2024) no están en `fights` y
 * llegaban con is_title_fight = true y promotion 'Road to UFC' (Tsuruya 7069,
 * Rongzhu 6848, Yizha 6851). Fuera el Road to UFC y The Ultimate Fighter; los
 * cinturones de otras promotoras (LFA, Bellator, Pancrase…) se quedan como
 * están, que eso es decisión del dueño. «The Ultimate Fighter» y no
 * «Ultimate»: hay «Ultimate Fight League» y «Ultimate Battle Grounds».
 */
export function cinturonUfcEspnSql(h = "h"): string {
  return (
    `COALESCE(${h}.is_title_fight AND COALESCE(${h}.promotion, '') NOT ILIKE 'Road to UFC%' ` +
    `AND COALESCE(${h}.event_name, '') NOT ILIKE '%Road to UFC%' ` +
    `AND COALESCE(${h}.event_name, '') NOT ILIKE '%The Ultimate Fighter%', false)`
  );
}
