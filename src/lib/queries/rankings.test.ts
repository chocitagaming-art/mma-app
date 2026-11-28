import { beforeEach, describe, expect, it, vi } from "vitest";

// La clasificación trae la foto de cuerpo de cada luchador (fighters.full_body_url)
// para el libra por libra con foto de medio cuerpo (opción B del dueño, 28-nov).
// El mock de `sql` guarda la consulta y devuelve una fila.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getRankings } from "@/lib/queries/rankings";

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
