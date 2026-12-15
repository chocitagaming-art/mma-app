import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";

import cannedRows from "@/lib/__fixtures__/rankings-meta-2026-12-12.json";
import { sql } from "@/lib/db";
import { rowsToDivisions, type RankingRow } from "@/lib/queries/rankings";
import { divisionGroup } from "@/lib/ranking-jumps";
import { ufcUpdatedDate } from "@/lib/ufc-updated-date";
import type { DivisionRanking } from "@/lib/types";

// [dat-1] The «Meta» ranking of ufc.com: a model of the UFC's own, the tab
// ufc.com shows first since December, 11 weight classes and NO pound for
// pound. Its own table (rankings_meta, migration 040 in mma-ingesta), apart
// from `rankings` on purpose: ten places read `rankings` (champion, fighter
// page, the prediction model…) and the Meta must reach none of them. Only the
// «Periodistas | Meta» switch of /clasificacion reads it.
//
// null means «no Meta»: the page stays exactly as before, with no switch.
//   · The table missing (42P01) or not granted (42501): null, quietly, and
//     cached the hour like getRankings. Only a migration changes that.
//   · Any other failure: null WITHOUT caching it (the throw happens inside
//     unstable_cache, the catch outside), so a passing Neon failure does not
//     hide the Meta for an hour.
//   · Empty, or only pound-for-pound rows: null.

export type MetaRankings = {
  /** The day we collected it (rankings_meta.snapshot_date). */
  snapshotDate: string;
  /**
   * The day ufc.com says it was updated («Last updated: Saturday, Dec. 12»,
   * rankings_meta.ufc_updated_text), or snapshotDate when that cannot be read
   * (lib/ufc-updated-date.ts). The page shows this one.
   */
  updatedDate: string;
  divisions: DivisionRanking[];
};

type MetaRow = RankingRow & { ufc_updated_text?: string | null };

const SCHEMA_ERRORS = new Set(["42P01", "42501"]);

function isSchemaError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && SCHEMA_ERRORS.has(code);
}

// The same columns as getRankings, so the cards draw both alike. `canned`
// swaps the table for the e2e's frozen rows (a CTE of the same name shadows
// the table), so the canned mode runs THIS query against the real fighters.
export function metaRankingsSql(canned: boolean): string {
  const query = `WITH latest AS (SELECT MAX(snapshot_date) AS d FROM rankings_meta)
       SELECT r.division,
              r.rank_position,
              r.is_champion,
              r.rank_change,
              r.fighter_name,
              r.fighter_id,
              r.snapshot_date::text AS snapshot_date,
              r.ufc_updated_text,
              f.headshot_url,
              f.full_body_url,
              f.nationality,
              f.nickname,
              f.wins,
              f.losses,
              f.draws
       FROM rankings_meta r
       LEFT JOIN fighters f ON f.id = r.fighter_id
       WHERE r.snapshot_date = (SELECT d FROM latest)
       ORDER BY r.division, r.is_champion DESC, r.rank_position, r.id`;
  if (!canned) return query;
  return `WITH rankings_meta AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
           id int, division text, rank_position int, fighter_id int, fighter_name text,
           is_champion boolean, rank_change int, snapshot_date date, ufc_updated_text text)
       ), ${query.replace(/^WITH /, "")}`;
}

function toMeta(rows: MetaRow[]): MetaRankings | null {
  const divisions = rowsToDivisions(rows).filter((d) => divisionGroup(d.division) !== "p4p");
  const snapshotDate = rows[0]?.snapshot_date;
  if (divisions.length === 0 || !snapshotDate) return null;
  // One snapshot, one line from ufc.com: the first row's that has it.
  const updatedText = rows.find((row) => row.ufc_updated_text)?.ufc_updated_text ?? null;
  return { snapshotDate, updatedDate: ufcUpdatedDate(updatedText, snapshotDate), divisions };
}

async function getRankingsMetaUncached(): Promise<MetaRankings | null> {
  let rows: MetaRow[];
  try {
    rows = await sql<MetaRow>(metaRankingsSql(false));
  } catch (error) {
    if (isSchemaError(error)) return null;
    throw error;
  }
  return toMeta(rows);
}

// Cached like getRankings (1 h), under the same tag: whatever refreshes the
// rankings refreshes the Meta too.
const getRankingsMetaCached = unstable_cache(getRankingsMetaUncached, ["rankings-meta"], {
  revalidate: 3600,
  tags: ["rankings"],
});

// ── Canned mode (e2e) ───────────────────────────────────────────────────────
// rankings_meta does not exist in the base the e2e reads (15-dic), so the e2e
// asks for the Meta of 12-dic (src/lib/__fixtures__/rankings-meta-2026-12-12.json:
// ufc.com's rows, fighter ids resolved against the base; collected on the
// 15th with ufc.com's «Last updated: Saturday, Dec. 12», as in production) with the cookie
// `ranking_meta_fixture=1`. Only with the canned mode of the e2e server on
// (EN_VIVO_FIXTURE=1, as previews.ts) and never in production: there the
// cookie is not even read.
export const RANKING_META_FIXTURE_COOKIE = "ranking_meta_fixture";

async function cannedRequested(): Promise<boolean> {
  if (process.env.EN_VIVO_FIXTURE !== "1" || process.env.VERCEL_ENV === "production") return false;
  try {
    const jar = await cookies();
    return jar.get(RANKING_META_FIXTURE_COOKIE)?.value === "1";
  } catch {
    return false;
  }
}

/** The latest Meta snapshot, without pound for pound, or null (no table, empty, any failure). Never throws. */
export async function getRankingsMeta(): Promise<MetaRankings | null> {
  try {
    if (await cannedRequested()) {
      return toMeta(await sql<MetaRow>(metaRankingsSql(true), [JSON.stringify(cannedRows)]));
    }
    return await getRankingsMetaCached();
  } catch (error) {
    console.error("getRankingsMeta: sin ranking Meta por un fallo:", (error as { message?: string })?.message);
    return null;
  }
}
