import { afterEach, describe, expect, it, vi } from "vitest";

// [b-favoritos] (the owner, 7-dic): the favourites saved before the 6-dic have
// no nationality in localStorage, so «Tus favoritos» painted them without a
// flag. The strip already asks this route for the next bout of the ones it
// paints, all in ONE request; now the same request answers their country too.
// No second request per favourite, and the URL stays the same (CDN cache).
const { boutsMock, natMock, limitMock } = vi.hoisted(() => ({
  boutsMock: vi.fn(),
  natMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("@/lib/queries/fighters", () => ({
  getUpcomingBoutsForFighters: boutsMock,
  getNationalitiesForFighters: natMock,
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: limitMock }));

import { GET } from "./route";

afterEach(() => {
  boutsMock.mockReset();
  natMock.mockReset();
  limitMock.mockReset();
});

const pedir = (query: string) => GET(new Request(`http://localhost/api/fighters/upcoming${query}`));

describe("GET /api/fighters/upcoming · el país de los favoritos", () => {
  it("con ids, devuelve también la nacionalidad de cada uno, en la misma respuesta", async () => {
    limitMock.mockResolvedValue({ allowed: true });
    boutsMock.mockResolvedValue([]);
    natMock.mockResolvedValue([
      { fighterId: 6493, nationality: "Brazil" },
      { fighterId: 6939, nationality: "Russia" },
    ]);
    const res = await pedir("?ids=6939,6493");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      bouts: [],
      nationalities: [
        { fighterId: 6493, nationality: "Brazil" },
        { fighterId: 6939, nationality: "Russia" },
      ],
    });
    // the same canonical ids (sorted) for both questions: one round to the base each
    expect(natMock).toHaveBeenCalledWith([6493, 6939]);
    expect(boutsMock).toHaveBeenCalledWith([6493, 6939]);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
  });

  it("🪤 sin ids válidos sigue respondiendo EXACTAMENTE {bouts: []} sin tocar la base (e2e/api.spec.ts lo mide)", async () => {
    const res = await pedir("?ids=abc,-1,0");
    expect(await res.json()).toEqual({ bouts: [] });
    expect(natMock).not.toHaveBeenCalled();
    expect(limitMock).not.toHaveBeenCalled();
  });
});
