import { beforeEach, describe, expect, it, vi } from "vitest";

// THE STREAK OF THE EVENT PAGE'S ROWS: what the query asks and how it maps.
// The owner, 28-nov: the streak counts the UFC only and leaves out the
// cancelled fights (Ortega vs Moicano, 19-sep, is in `fights` with
// status='cancelled'); and on a past event it is the form BEFORE that night.
// Same technique as event-videos.sql.test.ts: `sql()` mocked, `unstable_cache`
// as a straight pass.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { EVENT_FORM_SQL, getEventForm } from "@/lib/queries/event-form";

const sqlMock = vi.mocked(sql);

beforeEach(() => sqlMock.mockReset());

describe("EVENT_FORM_SQL", () => {
  it("leaves out cancelled fights, Road to UFC and fights not yet decided", () => {
    expect(EVENT_FORM_SQL).toContain("fi.status IS DISTINCT FROM 'cancelled'");
    expect(EVENT_FORM_SQL).toContain("e.tier IS DISTINCT FROM 'road_to_ufc'");
    expect(EVENT_FORM_SQL).toContain("NOT (fi.winner_id IS NULL AND fi.method IS NULL)");
  });
  it("only fights strictly BEFORE the event (no looking at the future), newest first, five at most", () => {
    expect(EVENT_FORM_SQL).toContain("WITH ev AS (SELECT event_date FROM events WHERE id = $1)");
    expect(EVENT_FORM_SQL).toContain("e.event_date < (SELECT event_date FROM ev)");
    expect(EVENT_FORM_SQL).toMatch(/ORDER BY e\.event_date DESC, fi\.id DESC/);
    expect(EVENT_FORM_SQL).toContain("rn <= 5");
  });
  it("also gives the WHOLE current streak (to the first change of result), not only the five squares", () => {
    expect(EVENT_FORM_SQL).toMatch(/FIRST_VALUE\(result\) OVER \(PARTITION BY fighter_id ORDER BY rn\)/);
    expect(EVENT_FORM_SQL).toMatch(/MIN\(rn\) FILTER \(WHERE result <> first_result\) OVER \(PARTITION BY fighter_id\)/);
    expect(EVENT_FORM_SQL).toContain("AS streak");
  });
  it("uses the shared no-contest rule (never «Empate» for an overturned fight)", () => {
    expect(EVENT_FORM_SQL).toContain("then 'nc'");
    expect(EVENT_FORM_SQL).toContain("when fi.winner_id = ids.fid then 'win'");
  });
});

describe("getEventForm", () => {
  it("maps the rows per fighter, newest first, and gives a debutant an empty form", async () => {
    sqlMock.mockResolvedValueOnce([
      { fighter_id: 6667, event_date: "2026-08-01", opponent: "Jan Blachowicz", method: "KO/TKO", result: "win", total: "6", streak: "6" },
      { fighter_id: 6667, event_date: "2026-06-20", opponent: "Ion Cutelaba", method: "KO/TKO", result: "win", total: "6", streak: "6" },
    ] as never);
    const form = await getEventForm(1100, [6667, 9157]);
    expect(form?.[6667]).toEqual({
      total: 6,
      streak: 6,
      fights: [
        { result: "win", date: "2026-08-01", opponent: "Jan Blachowicz", method: "KO/TKO" },
        { result: "win", date: "2026-06-20", opponent: "Ion Cutelaba", method: "KO/TKO" },
      ],
    });
    expect(form?.[9157]).toEqual({ fights: [], total: 0, streak: 0 });
    expect(sqlMock).toHaveBeenCalledWith(EVENT_FORM_SQL, [1100, [6667, 9157]]);
  });
  it("a failing database gives null, never an exception that takes the page down", async () => {
    sqlMock.mockRejectedValueOnce(new Error("Neon caído"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getEventForm(1100, [6667])).toBeNull();
    spy.mockRestore();
  });
});
