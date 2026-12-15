import { beforeEach, describe, expect, it, vi } from "vitest";

// [dat-1] The «Meta» ranking of ufc.com (table rankings_meta, migration 040 in
// mma-ingesta), read only by the «Periodistas | Meta» switch of /clasificacion.
//
// What must never happen: the page breaking, or the switch showing up with
// nothing behind it. The table does not exist in production yet (15-dic), so a
// missing table is the normal case today: null, quietly, and kept for the hour
// (it only appears with a migration). Any other failure is null too, but NOT
// kept: a passing Neon hiccup must not hide the Meta for an hour.
//
// next/cache is replaced by a cache that behaves like Next's: it keeps what the
// function RETURNS and keeps nothing when it THROWS (event-form.cache.test.ts).

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
const kept = new Map<string, unknown>();
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) => {
    return async (...args: unknown[]) => {
      const key = JSON.stringify([keyParts, args]);
      if (kept.has(key)) return kept.get(key);
      const value = await fn(...args);
      kept.set(key, value);
      return value;
    };
  },
}));

import { cookies } from "next/headers";

import { sql } from "@/lib/db";
import { getRankingsMeta, metaRankingsSql } from "@/lib/queries/rankings-meta";

const sqlMock = vi.mocked(sql);
const cookiesMock = vi.mocked(cookies);

function pgError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

type Row = {
  division: string;
  rank_position: number;
  is_champion: boolean;
  rank_change: number | null;
  fighter_name: string;
  fighter_id: number | null;
  snapshot_date: string;
  ufc_updated_text?: string | null;
};

function row(division: string, rank: number, name: string, extra: Partial<Row> = {}) {
  return {
    division,
    rank_position: rank,
    is_champion: rank === 0,
    rank_change: null,
    fighter_name: name,
    fighter_id: null,
    snapshot_date: "2026-12-12",
    headshot_url: null,
    full_body_url: null,
    nationality: null,
    nickname: null,
    wins: 10,
    losses: 2,
    draws: 0,
    ...extra,
  };
}

const ENV = { ...process.env };

beforeEach(() => {
  kept.clear();
  sqlMock.mockReset();
  cookiesMock.mockReset();
  process.env = { ...ENV };
  delete process.env.EN_VIVO_FIXTURE;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getRankingsMeta", () => {
  it("la tabla no existe (42P01, sin la migración 040): null, sin lanzar, sin ensuciar el registro, y se guarda la hora", async () => {
    sqlMock.mockRejectedValue(pgError("42P01", 'relation "rankings_meta" does not exist'));
    await expect(getRankingsMeta()).resolves.toBeNull();
    await expect(getRankingsMeta()).resolves.toBeNull();
    expect(sqlMock).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("sin permiso de lectura (42501, el GRANT de la 040 sin aplicar): null, igual que sin tabla", async () => {
    sqlMock.mockRejectedValue(pgError("42501", "permission denied for table rankings_meta"));
    await expect(getRankingsMeta()).resolves.toBeNull();
  });

  it("un fallo pasajero (Neon caído): null, y NO se guarda: la siguiente vez vuelve a la base", async () => {
    sqlMock.mockRejectedValueOnce(new Error("connection reset"));
    sqlMock.mockResolvedValueOnce([row("lightweight", 1, "Diego Lopes")] as never);
    await expect(getRankingsMeta()).resolves.toBeNull();
    const second = await getRankingsMeta();
    expect(second?.divisions.map((d) => d.division)).toEqual(["lightweight"]);
    expect(sqlMock).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it("la tabla vacía: null (la página sigue como hoy, sin interruptor)", async () => {
    sqlMock.mockResolvedValue([] as never);
    await expect(getRankingsMeta()).resolves.toBeNull();
  });

  it("con datos: una división por peso, en el orden de la web, el campeón aparte y el resto por puesto", async () => {
    sqlMock.mockResolvedValue([
      // The SQL orders by division name: lightweight before flyweight. The page
      // wants the canonical order (mosca, gallo… ligero).
      row("lightweight", 2, "Ilia Topuria", { rank_change: -1 }),
      row("lightweight", 0, "Justin Gaethje"),
      row("lightweight", 1, "Diego Lopes", { rank_change: 999, fighter_id: 6682 }),
      row("flyweight", 1, "Manel Kape"),
      row("flyweight", 0, "Joshua Van"),
    ] as never);
    const meta = await getRankingsMeta();
    expect(meta?.snapshotDate).toBe("2026-12-12");
    expect(meta?.divisions.map((d) => [d.division, d.label])).toEqual([
      ["flyweight", "Peso Mosca"],
      ["lightweight", "Peso Ligero"],
    ]);
    const ligero = meta!.divisions[1];
    expect(ligero.champion?.fighterName).toBe("Justin Gaethje");
    expect(ligero.ranked.map((e) => e.fighterName)).toEqual(["Diego Lopes", "Ilia Topuria"]);
    // NR: «Nuevo» on the card, the same >= 900 as `rankings`.
    expect(ligero.ranked[0].rankChange).toBe(999);
    expect(ligero.ranked[0].fighterId).toBe(6682);
    expect(ligero.ranked[1].rankChange).toBe(-1);
  });

  it("nunca trae libra por libra, aunque una fila llegara con ese slug", async () => {
    sqlMock.mockResolvedValue([
      row("mens_pound_for_pound", 1, "Ilia Topuria"),
      row("lightweight", 1, "Diego Lopes"),
    ] as never);
    const meta = await getRankingsMeta();
    expect(meta?.divisions.map((d) => d.division)).toEqual(["lightweight"]);
  });

  // [dat-1] The page said «actualizado el 15 dic» (the day we collected it)
  // while ufc.com says «Last updated: Saturday, Dec. 12».
  it("la fecha de ufc.com (ufc_updated_text), no la del día en que se recogió", async () => {
    sqlMock.mockResolvedValue([
      row("lightweight", 1, "Diego Lopes", { snapshot_date: "2026-12-15", ufc_updated_text: "Last updated: Saturday, Dec. 12" }),
    ] as never);
    const meta = await getRankingsMeta();
    expect(meta?.snapshotDate).toBe("2026-12-15");
    expect(meta?.updatedDate).toBe("2026-12-12");
  });

  it("sin texto de ufc.com, o ilegible: la fecha en que se recogió", async () => {
    sqlMock.mockResolvedValue([
      row("lightweight", 1, "Diego Lopes", { snapshot_date: "2026-12-15", ufc_updated_text: null }),
    ] as never);
    expect((await getRankingsMeta())?.updatedDate).toBe("2026-12-15");
    kept.clear();
    sqlMock.mockResolvedValue([
      row("lightweight", 1, "Diego Lopes", { snapshot_date: "2026-12-15", ufc_updated_text: "Last updated: soon" }),
    ] as never);
    expect((await getRankingsMeta())?.updatedDate).toBe("2026-12-15");
  });

  it("solo filas de libra por libra: null, como vacía", async () => {
    sqlMock.mockResolvedValue([row("womens_pound_for_pound", 1, "Zhang Weili")] as never);
    await expect(getRankingsMeta()).resolves.toBeNull();
  });
});

describe("la consulta", () => {
  it("lee rankings_meta y nunca `rankings`, y solo su última foto", () => {
    const text = metaRankingsSql(false);
    expect(text).toMatch(/FROM rankings_meta r\b/);
    expect(text).toMatch(/MAX\(snapshot_date\)[^)]*FROM rankings_meta/);
    expect(text).not.toMatch(/FROM rankings\b(?!_meta)/);
    expect(text).toMatch(/LEFT JOIN fighters f ON f\.id = r\.fighter_id/);
    // ufc.com's own «Last updated» line, for the date the page shows.
    expect(text).toMatch(/r\.ufc_updated_text\b/);
    expect(metaRankingsSql(true)).toMatch(/ufc_updated_text text/);
  });

  it("la enlatada es la MISMA consulta, con la tabla sustituida por las filas del 12-dic", () => {
    const canned = metaRankingsSql(true);
    expect(canned.startsWith("WITH rankings_meta AS (")).toBe(true);
    expect(canned).toContain("jsonb_to_recordset($1::jsonb)");
    expect(canned).toContain(metaRankingsSql(false).replace(/^WITH /, ""));
  });
});

describe("el modo enlatado (e2e)", () => {
  it("con EN_VIVO_FIXTURE=1 y la cookie ranking_meta_fixture=1: las filas del 12-dic, sin caché", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    cookiesMock.mockResolvedValue({ get: () => ({ value: "1" }) } as never);
    sqlMock.mockResolvedValue([row("lightweight", 1, "Diego Lopes", { rank_change: 999 })] as never);
    const meta = await getRankingsMeta();
    expect(meta?.divisions[0].ranked[0].fighterName).toBe("Diego Lopes");
    const [text, params] = sqlMock.mock.calls[0];
    expect(text).toContain("jsonb_to_recordset");
    const rows = JSON.parse((params as string[])[0]) as Row[];
    expect(rows).toHaveLength(176);
    const ligero1 = rows.find((r) => r.division === "lightweight" && r.rank_position === 1);
    expect(ligero1?.fighter_name).toBe("Diego Lopes");
    expect(rows.some((r) => r.division.endsWith("pound_for_pound"))).toBe(false);
    // As production: collected on the 15th, «Last updated: Saturday, Dec. 12» on ufc.com.
    expect(rows.every((r) => r.snapshot_date === "2026-12-15")).toBe(true);
    expect(rows.every((r) => r.ufc_updated_text === "Last updated: Saturday, Dec. 12")).toBe(true);
    expect(kept.size).toBe(0);
  });

  it("en producción (VERCEL_ENV=production) nunca, aunque llegue la cookie: ni la lee", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    process.env.VERCEL_ENV = "production";
    cookiesMock.mockResolvedValue({ get: () => ({ value: "1" }) } as never);
    sqlMock.mockResolvedValue([] as never);
    await getRankingsMeta();
    expect(cookiesMock).not.toHaveBeenCalled();
    expect(sqlMock.mock.calls[0][0]).not.toContain("jsonb_to_recordset");
  });

  it("sin EN_VIVO_FIXTURE no se miran las cookies", async () => {
    sqlMock.mockResolvedValue([] as never);
    await getRankingsMeta();
    expect(cookiesMock).not.toHaveBeenCalled();
  });
});
