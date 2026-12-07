import { afterEach, describe, expect, it, vi } from "vitest";

// luchadores-a (7-dic-2026): «Cargar 24 más» of /fighters asks this route for
// the next page of THE SAME list (search, filters and order), as JSON, and
// appends it without reloading. In the default view the list leaves the
// champions out (they are in their band), exactly like the page.
const { fightersMock, rankingsMock } = vi.hoisted(() => ({
  fightersMock: vi.fn(),
  rankingsMock: vi.fn(),
}));

vi.mock("@/lib/queries/fighters", () => ({ getFighters: fightersMock }));
vi.mock("@/lib/queries/rankings", () => ({ getRankings: rankingsMock }));

import { GET } from "./route";

afterEach(() => {
  fightersMock.mockReset();
  rankingsMock.mockReset();
});

const pedir = (query: string) => GET(new Request(`http://localhost/api/fighters/roster${query}`));

const fighter = (id: number, extra: Record<string, unknown> = {}) => ({ id, name: `F${id}`, isChampion: false, ...extra });
const entry = (fighterId: number, rankPosition: number) => ({ fighterId, rankPosition });

function preparar(page = 2, totalPages = 121) {
  fightersMock.mockResolvedValue({
    fighters: [fighter(5), fighter(6, { isChampion: true })],
    total: 2893,
    page,
    pageSize: 24,
    totalPages,
    filterOptions: { weightClasses: [], stances: [], nationalities: [] },
  });
  rankingsMock.mockResolvedValue({
    snapshotDate: "2026-12-01",
    divisions: [
      { division: "bantamweight", label: "Peso Gallo", champion: entry(6, 1), ranked: [entry(5, 3)] },
    ],
  });
}

describe("GET /api/fighters/roster", () => {
  it("vista por defecto: pide la página sin campeones, de 24, y devuelve placa y título de cada uno", async () => {
    preparar();
    const res = await pedir("?page=2");
    expect(res.status).toBe(200);
    expect(fightersMock).toHaveBeenCalledWith({
      page: 2,
      pageSize: 24,
      query: "",
      weightClass: "",
      stance: "",
      nationality: "",
      sort: "relevance",
      champions: "exclude",
    });
    const body = await res.json();
    expect(body.page).toBe(2);
    expect(body.totalPages).toBe(121);
    expect(body.total).toBe(2893);
    expect(body.items).toEqual([
      { fighter: fighter(5), ranking: { rank: 3, division: "Gallo" }, title: null },
      { fighter: fighter(6, { isChampion: true }), ranking: null, title: "Gallo" },
    ]);
    expect(res.headers.get("Cache-Control")).toMatch(/s-maxage=/);
  });

  it("caché corta: la página 1 se pinta sin caché, y la N no puede quedarse en otro orden mucho rato", async () => {
    // Review of luchadores-a: with s-maxage=300 + swr=3600, after a fight night
    // (new champion, new ranks) the live page 1 and a cached page N could sort
    // differently for up to an hour: a fighter twice, or a new champion both in
    // the band and in «La plantilla». A minute at most, either way.
    preparar();
    const cc = (await pedir("?page=2")).headers.get("Cache-Control") ?? "";
    const seconds = (name: string) => Number(cc.match(new RegExp(`${name}=([0-9]+)`))?.[1] ?? NaN);
    expect(seconds("s-maxage")).toBeLessThanOrEqual(60);
    expect(seconds("stale-while-revalidate")).toBeLessThanOrEqual(60);
  });

  it("con filtros y orden: la lista normal (los campeones en su sitio)", async () => {
    preparar(3, 4);
    await pedir("?nationality=Spain&sort=wins&page=3&q=%20to%20");
    expect(fightersMock).toHaveBeenCalledWith({
      page: 3,
      pageSize: 24,
      query: "to",
      weightClass: "",
      stance: "",
      nationality: "Spain",
      sort: "wins",
      champions: undefined,
    });
  });

  it("una página que no existe no repite la última: lista vacía", async () => {
    preparar(121, 121);
    const res = await pedir("?page=500");
    const body = await res.json();
    expect(body.items).toEqual([]);
    expect(body.page).toBe(500);
  });

  it("sin página válida es la 1", async () => {
    preparar(1);
    await pedir("?page=abc");
    expect(fightersMock.mock.calls[0][0].page).toBe(1);
  });

  it("si la base falla, 500 sin caché", async () => {
      fightersMock.mockRejectedValue(new Error("boom"));
    rankingsMock.mockResolvedValue({ snapshotDate: null, divisions: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await pedir("?page=2");
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBeNull();
  });
});
