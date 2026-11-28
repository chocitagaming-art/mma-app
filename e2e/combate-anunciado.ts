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
    const { rows } = await pool.query<{ id: number; red: number; blue: number; name: string }>(
      `SELECT fi.id, fi.fighter_red_id AS red, fi.fighter_blue_id AS blue, fr.name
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
    return { fightId: row.id, redId: row.red, blueId: row.blue, redName: row.name };
  } finally {
    await pool.end();
  }
}
