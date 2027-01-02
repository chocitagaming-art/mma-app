import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: never[]) => unknown) => fn }));

import { sql } from "@/lib/db";
import { EVENT_RECAP_SQL, getEventRecapFacts } from "@/lib/queries/event-recap";

const sqlMock = vi.mocked(sql);
beforeEach(() => sqlMock.mockReset());

describe("getEventRecapFacts", () => {
  it("one trip, by event, without the cancelled fights", async () => {
    sqlMock.mockResolvedValueOnce([{ stats: [{ fight_id: 1 }], cards: null }] as never);
    await expect(getEventRecapFacts(1097)).resolves.toEqual({ stats: [{ fight_id: 1 }], cards: [] });
    expect(sqlMock).toHaveBeenCalledExactlyOnceWith(EVENT_RECAP_SQL, [1097]);
    expect(EVENT_RECAP_SQL.match(/f\.event_id = \$1 and f\.status is distinct from 'cancelled'/g)).toHaveLength(2);
  });

  it("never throws: the page resolves it in a Promise.all", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValueOnce(new Error("pool exhausted"));
    await expect(getEventRecapFacts(1097)).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
