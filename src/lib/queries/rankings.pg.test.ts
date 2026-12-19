import { Client } from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { rankingsSql } from "@/lib/queries/rankings";

// [dat-5] The journalists' ranking query, EXECUTED against a real Postgres,
// with and without migration 041 (rankings.ufc_updated_text, mma-ingesta).
// The web may be deployed before the migration is applied: the query must
// still return the ranking, with NULL text, instead of failing with 42703.
//
// `rankings` and `fighters` are session TEMP tables (they shadow any real one),
// so nothing outside this connection is touched. On purpose it reads only
// TEST_DATABASE_URL, never DATABASE_URL: an exported production URL can never
// wake it up. Without it, skipped.

const URL_PRUEBA = process.env.TEST_DATABASE_URL;

describe.skipIf(!URL_PRUEBA)("getRankings · la consulta contra Postgres (dat-5)", () => {
  let client: Client;

  beforeEach(async () => {
    client = new Client({ connectionString: URL_PRUEBA });
    await client.connect();
    // pg_temp only: never a permanent table. (A server that keeps one backend
    // for every connection, as PGlite's, would keep the last run's.)
    await client.query(`DROP TABLE IF EXISTS pg_temp.rankings, pg_temp.fighters`);
    // The columns production has BEFORE migration 041.
    await client.query(`
      CREATE TEMP TABLE fighters (
        id int PRIMARY KEY, headshot_url text, full_body_url text, nationality text,
        nickname text, wins int, losses int, draws int
      );
      CREATE TEMP TABLE rankings (
        id serial PRIMARY KEY, fighter_id int, promotion_id int, division text NOT NULL,
        rank_position int NOT NULL, snapshot_date date NOT NULL,
        is_champion boolean NOT NULL DEFAULT false, fighter_name text, rank_change int
      );
      INSERT INTO fighters VALUES (9, null, null, 'Armenia', null, 22, 3, 0);
      INSERT INTO rankings (fighter_id, promotion_id, division, rank_position, snapshot_date, fighter_name)
        VALUES (9, 1, 'lightweight', 1, '2026-12-08', 'Older'),
               (9, 1, 'lightweight', 1, '2026-12-10', 'Arman Tsarukyan');
    `);
    const { rows } = await client.query(
      `SELECT c.relpersistence FROM pg_class c WHERE c.oid IN (to_regclass('rankings'), to_regclass('fighters'))`,
    );
    expect(rows.map((r) => r.relpersistence)).toEqual(["t", "t"]);
  });

  afterEach(async () => {
    await client.query(`DROP TABLE IF EXISTS pg_temp.rankings, pg_temp.fighters`);
    await client.end();
  });

  it("sin la columna (migración 041 sin aplicar): el ranking sale entero y el texto, NULL", async () => {
    const { rows } = await client.query(rankingsSql());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      fighter_name: "Arman Tsarukyan",
      snapshot_date: "2026-12-10",
      wins: 22,
      ufc_updated_text: null,
    });
  });

  it("con la columna: el «Last updated» de ufc.com de la última foto", async () => {
    await client.query(`ALTER TABLE rankings ADD COLUMN IF NOT EXISTS ufc_updated_text TEXT`);
    await client.query(
      `UPDATE rankings SET ufc_updated_text = 'Last updated: Tuesday, Dec. 08' WHERE snapshot_date = '2026-12-10'`,
    );
    const { rows } = await client.query(rankingsSql());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      snapshot_date: "2026-12-10",
      ufc_updated_text: "Last updated: Tuesday, Dec. 08",
    });
  });
});
