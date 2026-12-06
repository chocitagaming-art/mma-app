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
 * 232 6701), todos a cinco asaltos. Hasta que se corrija su `scheduled_rounds`
 * (sentencia para el orquestador), salen sin «Título». El dato bueno para no
 * depender de los asaltos es el rótulo de la ficha de ufcstats («UFC
 * Heavyweight Title Bout» frente a «Ultimate Fighter … Tournament Title Bout»),
 * que la ingesta no guarda.
 *
 * Devuelve un booleano SQL nunca NULL, listo para `AS is_title_fight`.
 */
export const ERA_CINTURON_DESDE = "2001-01-01";

export function cinturonUfcSql(fight = "fi", event = "e"): string {
  return (
    `COALESCE(${fight}.is_title_fight AND (${fight}.scheduled_rounds IS DISTINCT FROM 3 ` +
    `OR ${event}.event_date < DATE '${ERA_CINTURON_DESDE}'), false)`
  );
}
