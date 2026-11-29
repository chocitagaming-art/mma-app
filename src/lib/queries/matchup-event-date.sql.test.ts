import { describe, expect, it, vi } from "vitest";

// s22, tanda 4 («cara-a-cara-unico»): pg hands a DATE column over as a JS Date
// made at LOCAL midnight. On a server outside UTC the panel of /enfrentamiento
// said «Combate programado · 4 dic 2026» for a bout on 5-dic (29-nov): the
// direct-matchup query read `e.event_date` as is. Production runs in UTC, so it
// came out right there. Same cure as getFightDetail (fight-event-date.sql.test.ts).

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighterComparisonDetail } from "@/lib/queries/fighters";

describe("getFighterComparisonDetail: the direct matchups", () => {
  it("bring the event date as text, never as a JS Date", async () => {
    // Two fighters found, so the four queries after it run; their rows do not matter.
    vi.mocked(sql)
      .mockImplementationOnce((() => Promise.resolve([{ id: 7090 }, { id: 6914 }])) as never)
      .mockImplementation((() => Promise.resolve([])) as never);
    await getFighterComparisonDetail(7090, 6914).catch(() => null);
    const queries = vi.mocked(sql).mock.calls.map((c) => String(c[0]));
    const direct = queries.find((q) => q.includes("fi.fighter_red_id = $1 and fi.fighter_blue_id = $2"));
    expect(direct, "no se lanzó la consulta del historial directo").toBeDefined();
    expect(direct).toContain("e.event_date::text as event_date");
    expect(direct).not.toMatch(/e\.event_date,/);
  });
});
