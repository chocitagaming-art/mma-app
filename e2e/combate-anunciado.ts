import { test, type Page } from "@playwright/test";
import { Pool } from "pg";

// The first announced bout, read from the REAL database (read only, the same
// DATABASE_URL as the test server), so the specs of the face-off do not rot the
// day a fixed bout is fought. Until 29-nov they used Adesanya vs Magomedov
// (21245, 5-dic) by id: after that night «pelea por disputar» would have been a
// finished fight and the fighter page's case would have skipped.
//
// Earliest upcoming event, not cancelled, without result, with both corners.
// Being the earliest, it IS the red corner's next bout: the one his fighter page
// draws in its face-off (and its «Predecir esta pelea»).
export type CombateAnunciado = {
  eventId: number;
  fightId: number;
  redId: number;
  blueId: number;
  redName: string;
};

let memo: Promise<CombateAnunciado> | null = null;

export function combateAnunciado(): Promise<CombateAnunciado> {
  memo ??= leer();
  return memo;
}

async function leer(): Promise<CombateAnunciado> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: el combate anunciado se lee de la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    const { rows } = await pool.query<{ event: number; id: number; red: number; blue: number; name: string }>(
      `SELECT fi.event_id AS event, fi.id, fi.fighter_red_id AS red, fi.fighter_blue_id AS blue, fr.name
         FROM fights fi
         JOIN events e ON e.id = fi.event_id
         JOIN fighters fr ON fr.id = fi.fighter_red_id
        WHERE e.event_date >= current_date
          AND fi.method IS NULL
          AND fi.status IS DISTINCT FROM 'cancelled'
          AND fi.fighter_blue_id IS NOT NULL
        ORDER BY e.event_date, fi.id
        LIMIT 1`,
    );
    const row = rows[0];
    // A failure, not a skip: a page that has no announced bout to show is
    // exactly what these specs must not take for green.
    if (!row) throw new Error("No hay ningún combate anunciado en la base: no se puede medir la previa.");
    return { eventId: row.event, fightId: row.id, redId: row.red, blueId: row.blue, redName: row.name };
  } finally {
    await pool.end();
  }
}

// s22, tanda 4 («pelea-pasada»): the fight page draws a different top for an
// upcoming bout WITH odds (the model block, «Favorito de las casas» +
// «Predecir con el modelo») and WITHOUT them («Predecir esta pelea» in the
// face-off). Both read at run time, same rule as above; null when the card has
// none of that kind today (the spec then skips saying so).
const memoCuotas = new Map<boolean, Promise<number | null>>();

export function combateAnunciadoCuotas(conCuotas: boolean): Promise<number | null> {
  let p = memoCuotas.get(conCuotas);
  if (!p) {
    p = leerCuotas(conCuotas);
    memoCuotas.set(conCuotas, p);
  }
  return p;
}

async function leerCuotas(conCuotas: boolean): Promise<number | null> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL: el combate anunciado se lee de la base real.");
  const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
  try {
    // [prox-1] A bout with this morning's preview (fight_previews) is NOT left
    // out (review of 8-dic): once the morning job runs, every upcoming bout has
    // one and this would return null, so the specs would skip in silence. The
    // specs that press the button force «no preview» instead (sinPrevia below);
    // the preview spec's canned one wins over the real one.
    const { rows } = await pool.query<{ id: number }>(
      `SELECT fi.id
         FROM fights fi
         JOIN events e ON e.id = fi.event_id
        WHERE e.event_date >= current_date
          AND fi.method IS NULL
          AND fi.status IS DISTINCT FROM 'cancelled'
          AND fi.fighter_red_id IS NOT NULL
          AND fi.fighter_blue_id IS NOT NULL
          AND ${conCuotas ? "fi.odds_red > 1 AND fi.odds_blue > 1" : "NOT (COALESCE(fi.odds_red, 0) > 1 AND COALESCE(fi.odds_blue, 0) > 1)"}
          -- [prox-1] a bout whose model forecast is frozen draws it instead of
          -- «Predecir con el modelo» (e2e/pronostico-congelado.spec.ts): these
          -- specs measure the button, so they take a bout without one.
          AND NOT EXISTS (SELECT 1 FROM fight_forecasts ff WHERE ff.fight_id = fi.id AND ff.source = 'model')
        ORDER BY e.event_date, fi.id
        LIMIT 1`,
    );
    return rows[0]?.id ?? null;
  } finally {
    await pool.end();
  }
}

/**
 * [prox-1] (review of 8-dic) The specs that press «Predecir con el modelo»
 * need a bout without this morning's preview, which hides the button. The
 * cookie `previa_fixture=0` (only with EN_VIVO_FIXTURE=1, never in production:
 * src/lib/previews.ts) makes the page ignore the real one. Without the canned
 * mode the button is missing and the spec FAILS, it never skips.
 */
export async function sinPrevia(page: Page): Promise<void> {
  const baseURL = test.info().project.use.baseURL;
  if (!baseURL) throw new Error("sinPrevia: el proyecto de Playwright no tiene baseURL.");
  await page.context().addCookies([{ name: "previa_fixture", value: "0", url: baseURL }]);
}
