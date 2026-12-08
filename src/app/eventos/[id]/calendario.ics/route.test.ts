import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// [d-20] /eventos/<id>/calendario.ics: the room's «Añadir al calendario». It
// reads getEventDetail as is (its 60 s cache, never raised) and adds no cache
// of its own on top (a CDN minute would make it up to ~120 s old). 404 when there is nothing to put in it.
const { detailMock } = vi.hoisted(() => ({ detailMock: vi.fn() }));

vi.mock("@/lib/queries/events", () => ({ getEventDetail: detailMock }));

import { GET } from "./route";

const event = {
  id: 1200,
  name: "UFC 335: Oliveira vs. Lopes",
  eventDate: "2026-12-12",
  location: "T-Mobile Arena, Las Vegas, Nevada, USA",
  earlyPrelimsTime: null,
  prelimsTime: "2026-12-13T00:00:00+00:00",
  startTime: "2026-12-13T02:00:00+00:00",
  bouts: [
    {
      fightId: 1, weightClass: null, method: null, endRound: null, endTime: null, scheduledRounds: 5, winnerId: null,
      boutOrder: 1, cardSegment: "main", status: null, isTitleFight: false, oddsRed: null, oddsBlue: null,
      red: { id: 11, name: "Charles Oliveira" }, blue: { id: 12, name: "Diego Lopes" },
    },
  ],
  cancelledBouts: [],
};

const call = (id: string) => GET(new Request(`http://localhost/eventos/${id}/calendario.ics`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T11:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  detailMock.mockReset();
});

describe("GET /eventos/[id]/calendario.ics", () => {
  it("the file: text/calendar in UTF-8, an attachment with a safe name, cached no longer than the event detail", async () => {
    detailMock.mockResolvedValueOnce(event);
    const res = await call("1200");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="ufc-335.ics"');
    const cache = res.headers.get("cache-control")!;
    // [review] no CDN layer on top of getEventDetail's 60 s: the only staleness is the event detail's own
    expect(cache).toContain("max-age=0");
    expect(cache).toContain("must-revalidate");
    expect(cache).not.toMatch(/s-maxage|stale-while-revalidate|max-age=(?!0\b)\d+/);
    const body = await res.text();
    expect(body.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(body).toContain("SUMMARY:UFC 335 · Cartelera estelar\r\n");
    expect(detailMock).toHaveBeenCalledWith(1200);
  });

  it("an id that is not one: 404 without asking the base", async () => {
    for (const id of ["abc", "0", "-3", "99999999999"]) {
      const res = await call(id);
      expect(res.status).toBe(404);
    }
    expect(detailMock).not.toHaveBeenCalled();
  });

  it("an event that does not exist: 404, never cached", async () => {
    detailMock.mockResolvedValueOnce(null);
    const res = await call("4242");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("a night already over, or a card with no time: 404", async () => {
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    detailMock.mockResolvedValueOnce(event);
    expect((await call("1200")).status).toBe(404);
    vi.setSystemTime(new Date("2026-12-10T11:00:00Z"));
    detailMock.mockResolvedValueOnce({ ...event, prelimsTime: null, startTime: null });
    expect((await call("1200")).status).toBe(404);
  });
});
