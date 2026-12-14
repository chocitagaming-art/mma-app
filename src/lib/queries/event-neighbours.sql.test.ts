import { beforeEach, describe, expect, it, vi } from "vitest";

// [n-30] «Otras veladas»: the event before and the event after, among the ones
// the /eventos list shows (no Road To UFC, no withdrawn filler card, in either of its two tabs).
//
// Same technique as eventos-relleno.sql.test.ts: `sql()` answers by the TEXT of
// the query, as Postgres would. A tiny table stands in for `events` and each
// half of the UNION is read from the query: which filters it carries, how it
// compares, how it orders. Drop a filter or the id tie-break and it goes red.
// Against the real base, e2e/evento-otras-veladas.spec.ts walks the list.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { enListaDeEventosSql, sinRellenoRetiradoSql } from "@/lib/event-tier";
import { getEventNeighbours, MAIN_EVENT_FINISHED_SQL } from "@/lib/queries/events";

const sqlMock = vi.mocked(sql);

const TODAY = "2026-12-14";

type Row = { id: number; date: string | null; name?: string; tier?: string; status?: string; fights?: number; over?: boolean; location?: string | null };

let table: Row[] = [];

const key = (r: { id: number; date: string | null }) => `${r.date} ${String(r.id).padStart(6, "0")}`;

/** What Postgres would answer to one half of the query. */
function half(text: string, side: "prev" | "next", id: number) {
  const cur = table.find((r) => r.id === id);
  if (!cur || cur.date == null) return [];
  const op = side === "prev" ? "<" : ">";
  const byTuple = text.includes(`(e.event_date, e.id) ${op} (cur.event_date, cur.id)`);
  const order = side === "prev" ? "ORDER BY e.event_date DESC, e.id DESC" : "ORDER BY e.event_date ASC, e.id ASC";
  expect(text, `${side}: order`).toContain(order);
  const rows = table
    .filter((r) => r.date != null)
    .filter((r) => {
      const [a, b] = byTuple ? [key(r), key(cur)] : [r.date!, cur.date!];
      return op === "<" ? a < b : a > b;
    })
    .filter((r) => !text.includes(enListaDeEventosSql("e")) || r.tier !== "road_to_ufc")
    .filter((r) => !text.includes(sinRellenoRetiradoSql("e")) || !(r.date! < TODAY && (r.fights ?? 10) === 0))
    // In one of the two tabs: past, announced, or over tonight.
    .filter(
      (r) =>
        !text.includes(MAIN_EVENT_FINISHED_SQL) ||
        r.date! < TODAY ||
        (r.status ?? "upcoming") === "upcoming" ||
        r.over === true,
    )
    .sort((a, b) => (key(a) < key(b) ? -1 : 1) * (side === "prev" ? -1 : 1));
  return rows.slice(0, 1).map((r) => ({
    side,
    id: r.id,
    name: r.name ?? `UFC Fight Night: Rojo${r.id} vs. Azul${r.id}`,
    event_date: r.date,
    start_time: null,
    prelims_time: null,
    early_prelims_time: null,
    location: r.location === undefined ? "The Venue, Riyadh, Saudi Arabia" : r.location,
  }));
}

beforeEach(() => {
  sqlMock.mockReset();
  sqlMock.mockImplementation((async (text: string, params: unknown[]) => {
    const [prev, next] = text.split("UNION ALL");
    const id = params[0] as number;
    return [...half(next, "next", id), ...half(prev, "prev", id)];
  }) as unknown as typeof sql);
  table = [
    { id: 10, date: "2016-11-12" },
    { id: 11, date: "2016-11-19" },
    { id: 12, date: "2016-11-19" },
    { id: 13, date: "2016-11-26" },
    { id: 1097, date: "2026-12-12" },
    { id: 1104, date: "2027-01-16" },
  ];
});

const ids = async (id: number) => {
  const { prev, next } = await getEventNeighbours(id);
  return [prev?.id ?? null, next?.id ?? null];
};

describe("getEventNeighbours", () => {
  it("the previous and the next by date, whatever the order of the ids", async () => {
    table.push({ id: 5, date: "2026-12-05" });
    expect(await ids(1097)).toEqual([5, 1104]);
  });

  it("two events on the same date: the id breaks the tie, both ways, and none is skipped", async () => {
    expect(await ids(10)).toEqual([null, 11]);
    expect(await ids(11)).toEqual([10, 12]);
    expect(await ids(12)).toEqual([11, 13]);
    expect(await ids(13)).toEqual([12, 1097]);
  });

  it("the first has no previous and the last has no next", async () => {
    expect(await ids(10)).toEqual([null, 11]);
    expect(await ids(1104)).toEqual([1097, null]);
  });

  it("a Road To UFC, a withdrawn filler card and one in neither tab never come out", async () => {
    table.push(
      { id: 900, date: "2026-12-13", tier: "road_to_ufc" },
      { id: 1102, date: "2026-12-13", name: "UFC Fight Night: TBD vs. TBD", fights: 0 },
      { id: 901, date: "2026-12-20", status: "cancelled" },
      { id: 902, date: "2027-01-01", tier: "road_to_ufc" },
    );
    expect(await ids(1104)).toEqual([1097, null]);
    expect(await ids(1097)).toEqual([13, 1104]);
  });

  it("an announced card with no bouts yet IS the next one; so is one that ended tonight", async () => {
    table.push({ id: 1109, date: "2027-02-27", name: "UFC Fight Night: TBD vs. TBD", fights: 0 });
    expect(await ids(1104)).toEqual([1097, 1109]);
    table.push({ id: 1105, date: TODAY, status: "completed", over: true });
    expect(await ids(1104)).toEqual([1105, 1109]);
  });

  it("an event with no date has no neighbours", async () => {
    table.push({ id: 77, date: null });
    expect(await ids(77)).toEqual([null, null]);
  });

  it("the id goes as a parameter, never in the text", async () => {
    await getEventNeighbours(1097);
    const [text, params] = sqlMock.mock.calls[0];
    expect(params).toEqual([1097]);
    expect(text).toContain("WHERE id = $1");
    expect(text).not.toContain("1097");
    expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  });

  it("a failing base gives no neighbours, it never throws", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValue(new Error("timeout"));
    expect(await getEventNeighbours(1097)).toEqual({ prev: null, next: null });
    quiet.mockRestore();
  });
});
