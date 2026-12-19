import { beforeEach, describe, expect, it, vi } from "vitest";

// La clasificación trae la foto de cuerpo de cada luchador (fighters.full_body_url)
// para el libra por libra con foto de medio cuerpo (opción B del dueño, 28-nov).
// El mock de `sql` guarda la consulta y devuelve una fila.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getRankings, rankingsSql } from "@/lib/queries/rankings";

const mockedSql = vi.mocked(sql);

describe("getRankings: la foto de medio cuerpo", () => {
  beforeEach(() => mockedSql.mockReset());

  it("lee full_body_url de fighters y la entrega como fullBodyUrl", async () => {
    mockedSql.mockResolvedValueOnce([
      {
        division: "mens_pound_for_pound",
        rank_position: 1,
        is_champion: false,
        rank_change: null,
        fighter_name: "Islam Makhachev",
        fighter_id: 7,
        snapshot_date: "2026-11-25",
        headshot_url: null,
        full_body_url: "https://ufc.com/body.png",
        nationality: "Russia",
        nickname: null,
        wins: 29,
        losses: 1,
        draws: 0,
      },
    ] as never);
    const { divisions } = await getRankings();
    expect(String(mockedSql.mock.calls[0]?.[0])).toMatch(/\bf\.full_body_url\b/);
    expect(divisions[0]?.ranked[0]?.fullBodyUrl).toBe("https://ufc.com/body.png");
  });
});

// [dat-5] The page said «actualizados el 10 dic» for the journalists' ranking
// (the day we collected it) while ufc.com says «Last updated: Tuesday, Dec. 8».
// The scraper keeps that line in rankings.ufc_updated_text (migration 041 in
// mma-ingesta); the date comes from it, as the Meta's does (dat-1).
describe("getRankings: la fecha de ufc.com (dat-5)", () => {
  beforeEach(() => mockedSql.mockReset());

  function row(extra: Record<string, unknown> = {}) {
    return {
      division: "lightweight",
      rank_position: 1,
      is_champion: false,
      rank_change: null,
      fighter_name: "Arman Tsarukyan",
      fighter_id: 9,
      snapshot_date: "2026-12-10",
      headshot_url: null,
      full_body_url: null,
      nationality: null,
      nickname: null,
      wins: 22,
      losses: 3,
      draws: 0,
      ...extra,
    };
  }

  it("Periodistas: la fecha de ufc.com, no la del día en que se recogió", async () => {
    mockedSql.mockResolvedValueOnce([row({ ufc_updated_text: "Last updated: Tuesday, Dec. 8" })] as never);
    const result = await getRankings();
    expect(result.snapshotDate).toBe("2026-12-10");
    expect(result.updatedDate).toBe("2026-12-08");

    // No text (every snapshot before migration 041): the day it was collected.
    mockedSql.mockResolvedValueOnce([row({ ufc_updated_text: null })] as never);
    expect((await getRankings()).updatedDate).toBe("2026-12-10");
  });

  it("la columna aún no existe (sin la migración 041): la consulta no la nombra, y la fecha es la de la foto", async () => {
    // to_jsonb(r) ->> 'ufc_updated_text' gives NULL when the column is not
    // there, instead of failing the whole ranking with 42703 (the web may be
    // deployed before the migration is applied).
    mockedSql.mockResolvedValueOnce([row({ ufc_updated_text: null })] as never);
    const result = await getRankings();
    const text = String(mockedSql.mock.calls[0]?.[0]);
    expect(text).toBe(rankingsSql());
    expect(text).toContain("to_jsonb(r) ->> 'ufc_updated_text' AS ufc_updated_text");
    expect(text).not.toMatch(/\br\.ufc_updated_text\b/);
    // Only there: the key inside to_jsonb and the alias, never as a column.
    expect(text.match(/ufc_updated_text/g)).toHaveLength(2);
    expect(result.divisions[0]?.ranked[0]?.fighterName).toBe("Arman Tsarukyan");
    expect(result.updatedDate).toBe("2026-12-10");
  });

  it("sin ranking: tampoco hay fecha", async () => {
    mockedSql.mockResolvedValueOnce([] as never);
    expect(await getRankings()).toEqual({ snapshotDate: null, updatedDate: null, divisions: [] });
  });
});

describe("getRankingSnapshotDates (d-13b): when each division was published", () => {
  beforeEach(() => mockedSql.mockReset());

  it("groups the dates by division, in order", async () => {
    mockedSql.mockResolvedValueOnce([
      { division: "flyweight", snapshot_date: "2025-01-01" },
      { division: "flyweight", snapshot_date: "2025-02-01" },
      { division: "middleweight", snapshot_date: "2025-02-01" },
    ] as never);
    const { getRankingSnapshotDates } = await import("@/lib/queries/rankings");
    expect(await getRankingSnapshotDates()).toEqual({
      flyweight: ["2025-01-01", "2025-02-01"],
      middleweight: ["2025-02-01"],
    });
    expect(String(mockedSql.mock.calls[0]?.[0])).toMatch(/group by division, snapshot_date/);
  });

  it("degrades to null when the table fails (the chart then infers nothing)", async () => {
    mockedSql.mockRejectedValueOnce(new Error("relation does not exist"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { getRankingSnapshotDates } = await import("@/lib/queries/rankings");
    expect(await getRankingSnapshotDates()).toBeNull();
    spy.mockRestore();
  });
});
