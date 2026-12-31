import { beforeEach, describe, expect, it, vi } from "vitest";

const sql = vi.fn();
vi.mock("@/lib/db", () => ({ sql: (query: string) => sql(query) }));

import sitemap from "./sitemap";

const entry = async (path: string) => (await sitemap()).find((r) => r.url.endsWith(path));

describe("[crece-1] sitemap: fechas de verdad o ninguna", () => {
  beforeEach(() => {
    sql.mockReset();
    sql.mockImplementation(async (query: string) =>
      /FROM fighters/.test(query)
        ? [{ id: 7, changed: "2026-12-13" }, { id: 8, changed: null }]
        : [{ id: 1104, changed: "2026-12-31" }, { id: 9, changed: null }],
    );
  });

  it("cada ficha lleva su fecha", async () => {
    expect((await entry("/fighters/7"))?.lastModified).toBe("2026-12-13");
    expect((await entry("/eventos/1104"))?.lastModified).toBe("2026-12-31");
  });

  it("sin fecha conocida, la ficha sale sin fecha y no con la de hoy", async () => {
    expect(await entry("/fighters/8")).toBeDefined();
    expect(await entry("/fighters/8")).not.toHaveProperty("lastModified");
    expect(await entry("/eventos/9")).not.toHaveProperty("lastModified");
  });

  it("🔴 no usa fighters.updated_at: un robot la cambia en miles de fichas a la vez", async () => {
    await sitemap();
    const fighters = sql.mock.calls.map(([q]) => q as string).find((q) => /FROM fighters/.test(q));
    expect(fighters).not.toMatch(/updated_at/);
  });

  it("si la base no contesta, quedan las páginas fijas", async () => {
    sql.mockRejectedValue(new Error("db"));
    const routes = await sitemap();
    expect(routes.length).toBeGreaterThan(5);
    expect(routes.some((r) => /\/(fighters|eventos)\/\d/.test(r.url))).toBe(false);
  });
});
