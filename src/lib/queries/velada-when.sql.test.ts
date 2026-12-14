import { beforeEach, describe, expect, it, vi } from "vitest";

// fecha-velada: the lists that reach client pieces (search, favourites, the
// fighter's next bouts, /enfrentamiento) bring the night already written. The
// fake base answers with a column only when the query asks for it, so taking the
// times out of the SQL, or out of the mapper, turns these red.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: never[]) => unknown) => fn }));

import { sql } from "@/lib/db";
import { searchEvents } from "@/lib/queries/events";
import { getFighterComparisonDetail, getFighterUpcomingBouts, getUpcomingBoutsForFighters } from "@/lib/queries/fighters";

const NIGHT = "Noche del sáb 16 al dom 17 ene ·\u00a002:00";
const TIMES = { start_time: "2027-01-17 01:00:00+00", prelims_time: null, early_prelims_time: null };

/** The row, without the columns the query does not select. */
const asked = (row: Record<string, unknown>) =>
  ((query: string) => {
    const names = new Set(query.match(/\b[a-z_]+\b/gi)?.map((w) => w.toLowerCase()));
    return Promise.resolve([Object.fromEntries(Object.entries(row).filter(([key]) => names.has(key)))]);
  }) as never;

describe("the upcoming date, written on the server", () => {
  // Braces: vitest calls what beforeEach returns as its cleanup, and the mock is a function.
  beforeEach(() => {
    vi.mocked(sql).mockReset();
  });

  it("the fighter's next bouts and the favourites'", async () => {
    const row = { fighter_id: 7032, fight_id: 1, event_id: 1104, event_name: "x", event_date: "2027-01-16", ...TIMES };
    vi.mocked(sql).mockImplementation(asked(row));
    expect((await getFighterUpcomingBouts(7032))[0].when).toBe(NIGHT);
    expect((await getUpcomingBoutsForFighters([7032]))[0].when).toBe(NIGHT);
  });

  it("the event search: only the ones still to come", async () => {
    const row = { id: 1104, name: "x", event_date: "2027-01-16", location: null, image_url: null, ...TIMES };
    vi.mocked(sql).mockImplementation(asked({ ...row, to_come: true }));
    expect((await searchEvents("rodriguez"))[0].when).toBe(NIGHT);
    vi.mocked(sql).mockImplementation(asked({ ...row, to_come: false }));
    expect((await searchEvents("rodriguez"))[0].when).toBeNull();
    // Codex, 15-dic: CURRENT_DATE is UTC, so the date alone gave it up one hour before it started.
    expect(vi.mocked(sql).mock.calls[0][0]).toMatch(/event_date >= CURRENT_DATE OR e\.start_time > now\(\)/);
  });

  it("/enfrentamiento: the booked bout, not the ones already fought", async () => {
    const bout = { fight_id: 9, event_name: "x", event_date: "2027-01-16", end_round: null, end_time: null, weight_class: null, ...TIMES };
    vi.mocked(sql).mockImplementation(((query: string) =>
      Promise.resolve(
        query.includes("fi.fighter_red_id = $1 and fi.fighter_blue_id = $2")
          ? [
              { ...bout, winner_id: null, method: null },
              { ...bout, fight_id: 3, winner_id: 7090, method: "KO/TKO" },
            ].map((r) => (query.includes("start_time") ? r : { ...r, start_time: null }))
          : query.includes("fight_stats")
            ? []
            : [{ id: 7090, name: "A" }, { id: 6914, name: "B" }],
      )) as never);
    const detail = await getFighterComparisonDetail(7090, 6914);
    expect(detail?.directMatchups.map((m) => m.when)).toEqual([NIGHT, null]);
  });
});
