import { afterEach, describe, expect, it, vi } from "vitest";

// h-9: /api/live/estelar, asked ONLY by the footer when it gets near. It reuses
// the home's cached queries (getNextEventHero 30 min, getFightDetail 60 s) and
// is cached by the CDN for 5 min: it must never wake the database on its own.
const { heroMock, fightMock } = vi.hoisted(() => ({ heroMock: vi.fn(), fightMock: vi.fn() }));

vi.mock("@/lib/queries/events", () => ({ getNextEventHero: heroMock }));
vi.mock("@/lib/queries/fights", () => ({ getFightDetail: fightMock }));

import { GET } from "./route";

const red = {
  id: 1, name: "Israel Adesanya", nickname: null, headshotUrl: "https://example.com/a.png", nationality: "Nigeria",
  wins: 24, losses: 6, draws: 0, rank: 9, heightCm: null, reachCm: null, stance: null, birthDate: null,
  fullBodyUrl: null, standingBodyUrl: null,
};
const hero = {
  id: 1105, name: "UFC Fight Night: Adesanya vs. Magomedov",
  mainEvent: { fightId: 21245, weightClass: "Middleweight", red, blue: { ...red, id: 2, name: "Shara Magomedov", nationality: "Russia" } },
};

afterEach(() => {
  heroMock.mockReset();
  fightMock.mockReset();
});

describe("GET /api/live/estelar", () => {
  it("answers the main event, small, cached 5 min by the CDN", async () => {
    heroMock.mockResolvedValueOnce(hero);
    fightMock.mockResolvedValueOnce({ scheduledRounds: 5, oddsRed: 1.6, oddsBlue: 2.3 });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    const body = await res.json();
    expect(body.estelar.eventId).toBe(1105);
    expect(body.estelar.casas).toEqual({ roja: 59, azul: 41 });
    expect(fightMock).toHaveBeenCalledWith(21245);
    expect(JSON.stringify(body).length).toBeLessThan(1500);
  });

  it("without the fight's detail (it failed) still answers, with no odds", async () => {
    heroMock.mockResolvedValueOnce(hero);
    fightMock.mockRejectedValueOnce(new Error("boom"));
    const body = await (await GET()).json();
    expect(body.estelar.casas).toBeNull();
  });

  it("no card: estelar null, and the fight is not even asked", async () => {
    heroMock.mockResolvedValueOnce(null);
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).estelar).toBeNull();
    expect(fightMock).not.toHaveBeenCalled();
  });

  it("database down: 503 with estelar null and no cache (the footer just stays as it is)", async () => {
    heroMock.mockRejectedValueOnce(new Error("down"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect((await res.json()).estelar).toBeNull();
  });
});
