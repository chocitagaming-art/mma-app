import type { MetadataRoute } from "next";

import { sql } from "@/lib/db";
import { sinRellenoRetiradoSql } from "@/lib/event-tier";
import { SITE_URL as SITE } from "@/lib/site-url";

// [crece-1] Real dates only: Google stops trusting every lastmod of a site that
// lies in some. `fighters.updated_at` is NOT one: a clean-up job stamped 1,498
// fighters on the same day (measured 31-dic-2026). What does change these pages:
//  · a fighter: the last finished bout;
//  · a past event: the night it ended (the day after `event_date`, UTC);
//  · a future event: the last change in its card or its odds.
// Without one of those the page goes without a date, never with an invented one.
const FIGHTERS_SQL = `
  SELECT f.id, to_char(max(e.event_date) + 1, 'YYYY-MM-DD') AS changed
  FROM fighters f
  LEFT JOIN fights x ON f.id IN (x.fighter_red_id, x.fighter_blue_id)
    AND x.status IS DISTINCT FROM 'cancelled'
  LEFT JOIN events e ON e.id = x.event_id AND e.event_date < CURRENT_DATE
  GROUP BY f.id ORDER BY f.id`;
const EVENTS_SQL = `
  SELECT e.id, to_char(CASE WHEN e.event_date < CURRENT_DATE THEN e.event_date + 1
    ELSE (SELECT max(x.updated_at)::date FROM fights x WHERE x.event_id = e.id) END, 'YYYY-MM-DD') AS changed
  FROM events e WHERE ${sinRellenoRetiradoSql("e")} ORDER BY e.id`;

type Row = { id: number; changed: string | null };
const dated = (row: Row) => (row.changed ? { lastModified: row.changed } : {});

// Páginas estáticas + un nodo por cada perfil de luchador y cada evento (leídos en vivo
// de Neon). Si la BD no responde, degradamos a solo las rutas estáticas para que
// /sitemap.xml nunca rompa.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE}`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/fighters`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/eventos`, changeFrequency: "daily", priority: 0.8 },
    // Su respuesta cambia cada día, así que lleva lastModified: sin él, Google
    // la rastrea a su ritmo, que es lo contrario de lo que necesita una página
    // que se llama "hoy".
    {
      url: `${SITE}/ufc-hoy`,
      changeFrequency: "daily",
      priority: 0.8,
      lastModified: new Date(),
    },
    { url: `${SITE}/en-vivo`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/clasificacion`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE}/tendencias`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/enfrentamiento`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE}/como-predecimos`, changeFrequency: "monthly", priority: 0.5 },
    // Estaban construidas y sin una sola entrada de sitemap: Google no tenía
    // por dónde llegar. Son las MISMAS que le faltaban al pie de página, por
    // eso las dos cosas se arreglaron a la vez (ver `site-footer.tsx`).
    { url: `${SITE}/salon-de-la-fama`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE}/creditos`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/contacto`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE}/aviso-legal`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
  ];
  // ⚠️ NO AÑADIR AQUÍ, y cada exclusión tiene su motivo:
  //  · `/videos` — desde la tanda 4 de s22 (29-nov-2026) es un 308 a la pestaña
  //    «Canales» de /tendencias (next.config.ts): un sitemap no lista redirecciones.
  //  · `/estado` — está oculto a propósito; meterlo en el sitemap sería
  //    exactamente el cartel que evita no ponerlo en robots.txt.
  //  · `/offline` — la sirve el service worker cuando no hay red; indexarla
  //    pondría "sin conexión" en los resultados de búsqueda.
  //  · `/compare` y `/predict` — son `permanentRedirect` a `/enfrentamiento`.
  //  · `/maestro` y `/gimnasios` — se quitaron el 11-oct-2026 y son un 308 a la
  //    portada (`next.config.ts`). Una URL que redirige no va en un sitemap.
  //  · `/fights/[id]` — serían +8.800 URLs sobre una web que sirve todo con
  //    `no-store`. Decisión del 28-jul, sprint propio si algún día se hace.

  try {
    const [fighters, events] = await Promise.all([
      sql<Row>(FIGHTERS_SQL),
      // [d-relleno] Sin las veladas de relleno que ufc.com retira (pasadas y
      // sin un combate activo): su ficha sigue abriendo, pero no se anuncia.
      sql<Row>(EVENTS_SQL),
    ]);

    const fighterRoutes: MetadataRoute.Sitemap = fighters.map((row) => ({
      url: `${SITE}/fighters/${row.id}`,
      ...dated(row),
      changeFrequency: "weekly",
      priority: 0.6,
    }));
    const eventRoutes: MetadataRoute.Sitemap = events.map((row) => ({
      url: `${SITE}/eventos/${row.id}`,
      ...dated(row),
      changeFrequency: "weekly",
      priority: 0.5,
    }));

    return [...staticRoutes, ...fighterRoutes, ...eventRoutes];
  } catch {
    return staticRoutes;
  }
}
