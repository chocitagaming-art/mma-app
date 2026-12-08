import { beforeEach, describe, expect, it, vi } from "vitest";

// pc-orden · slot 9 of /fights/[id], «Sus peleas entre ellos»: the pair's
// fights, read on their own (not getFightDetail: its 60 s cache is not touched).

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getDirectMatchups } from "@/lib/queries/direct-matchups";

describe("getDirectMatchups", () => {
  beforeEach(() => vi.mocked(sql).mockReset());

  it("busca la pareja en los dos órdenes, sin canceladas, con la fecha como texto", async () => {
    vi.mocked(sql).mockImplementation((() => Promise.resolve([])) as never);
    await getDirectMatchups(7090, 6914);
    const q = String(vi.mocked(sql).mock.calls[0][0]);
    expect(q).toContain("fi.fighter_red_id = $1 and fi.fighter_blue_id = $2");
    expect(q).toContain("fi.fighter_red_id = $2 and fi.fighter_blue_id = $1");
    expect(q).toContain("fi.status is distinct from 'cancelled'");
    expect(q).toContain("e.event_date::text as event_date");
    expect(vi.mocked(sql).mock.calls[0][1]).toEqual([7090, 6914]);
  });

  it("convierte las filas al tipo de la web", async () => {
    vi.mocked(sql).mockImplementation((() =>
      Promise.resolve([
        {
          fight_id: 1,
          event_name: "UFC 317",
          event_date: "2025-06-28",
          winner_id: 6914,
          method: "KO/TKO",
          end_round: 1,
          end_time: "2:27",
          weight_class: "Lightweight",
        },
      ])) as never);
    expect(await getDirectMatchups(7090, 6914)).toEqual([
      {
        fightId: 1,
        eventName: "UFC 317",
        eventDate: "2025-06-28",
        winnerId: 6914,
        method: "KO/TKO",
        endRound: 1,
        endTime: "2:27",
        weightClass: "Lightweight",
      },
    ]);
  });

  // 🪤 Review of 8-dic-2026: with [] the silhouette of a rematch said «Aún no
  // se han enfrentado» on a Neon cut. null is «no se sabe», never «nunca».
  it("un fallo de la base no rompe la página y no se confunde con «nunca se han visto»: null", async () => {
    vi.mocked(sql).mockRejectedValueOnce(new Error("down"));
    const got = await getDirectMatchups(1, 2);
    expect(got).toBeNull();
  });
});
