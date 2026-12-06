import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// [n-1] /api/live/now feeds the header chip, the strip, the footer and the home
// CTA. A card announced with NO fights (ESPN publishes them weeks before the
// first bout) must never switch any of them to «pre» or «live»: with the old
// query, a Friday-11 event with no card (1102) won over UFC 335 of Saturday 12
// (1097) and, at 22:00Z on Friday, the whole site said EN DIRECTO for nothing.
//
// The database is mocked by the TEXT of the query (the technique of
// queries/proximo-evento.sql.test.ts): the empty card is hidden only when the
// query asks for it with `conCarteleraSql`, as Postgres would.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { conCarteleraSql } from "@/lib/event-tier";

import { GET } from "./route";

const sqlMock = vi.mocked(sql);

/** Friday 11, no fights: prelims 21:00Z, main 23:00Z. */
const SIN_COMBATES = {
  id: 1102,
  name: "UFC Fight Night: TBD vs. TBD",
  event_date: "2026-12-11",
  start_time: "2026-12-11 23:00:00+00",
  prelims_time: "2026-12-11 21:00:00+00",
  early_prelims_time: null,
  location: "Las Vegas, Nevada, United States",
  broadcast: null,
  main_event_finished: false,
};

/** UFC 335, Saturday 12, ten fights: early prelims 22:00Z, prelims 00:00Z, main 02:00Z. */
const UFC_335 = {
  id: 1097,
  name: "UFC 335: Oliveira vs. Lopes",
  event_date: "2026-12-12",
  start_time: "2026-12-13 02:00:00+00",
  prelims_time: "2026-12-13 00:00:00+00",
  early_prelims_time: "2026-12-12 22:00:00+00",
  location: "Las Vegas, Nevada, United States",
  broadcast: null,
  main_event_finished: false,
};

function baseCon(eventos: Record<string, unknown>[]) {
  sqlMock.mockImplementation((query: string) => {
    if (!query.includes("FROM events e")) {
      throw new Error(`Unexpected query:\n${query}`);
    }
    const conCartelera = eventos.filter((e) => e.id !== SIN_COMBATES.id);
    return Promise.resolve((query.includes(conCarteleraSql("e")) ? conCartelera : eventos) as never);
  });
}

beforeEach(() => {
  sqlMock.mockReset();
  vi.useFakeTimers();
  // Friday 11 at 22:00Z: inside the empty card's live window (21:00Z - 30 min).
  vi.setSystemTime(new Date("2026-12-11T22:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/live/now · a card with no fights is never «the» card", () => {
  it("🔴 only the empty card in the database → phase none, no event, no countdown", async () => {
    baseCon([SIN_COMBATES]);
    const body = await (await GET()).json();
    expect(body.phase).toBe("none");
    expect(body.live).toBe(false);
    expect(body.eventId).toBeNull();
    expect(body.prelimsAt).toBeNull();
  });

  it("🔴 the empty Friday card and UFC 335 → it speaks of 1097, never live on Friday night", async () => {
    baseCon([SIN_COMBATES, UFC_335]);
    const body = await (await GET()).json();
    expect(body.eventId).toBe(1097);
    expect(body.live).toBe(false);
    expect(body.phase).not.toBe("live");
  });
});

// [n-1b] Two countdowns on the home disagreed: the strip (this payload's
// `prelimsAt`) counted to the PRELIMS (Sun 13, 01:00 in Spain) and the hero's
// «Próxima velada» card to the EARLY prelims (Sat 12, 23:00). Both count now to
// the FIRST block of the card, the same instant `firstSegmentStart` gives.
describe("GET /api/live/now · the strip counts to the first block of the card", () => {
  it("🔴 with early prelims → the early prelims (Sat 12 22:00Z), like the hero", async () => {
    vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
    baseCon([UFC_335]);
    const body = await (await GET()).json();
    expect(body.prelimsAt).toBe("2026-12-12T22:00:00.000Z");
    expect(body.mainAt).toBe("2026-12-13T02:00:00.000Z");
  });
});
