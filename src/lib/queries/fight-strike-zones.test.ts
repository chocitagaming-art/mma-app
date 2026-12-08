import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
// Records how each query is cached across requests (the Saturday night: no
// extra uncached aggregate on fight_stats per visit).
const cacheConfigs = vi.hoisted(() => [] as { key: string[]; opts: { revalidate?: number; tags?: string[] } }[]);
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown, key: string[], opts: { revalidate?: number; tags?: string[] }) => {
    cacheConfigs.push({ key, opts });
    return fn;
  },
}));

import { sql } from "@/lib/db";
import {
  getCareerStrikeZones,
  getFightStrikeZones,
  mapCareerStrikeRows,
  mapFightStrikeZoneRows,
  type CareerStrikeRow,
  type FightStrikeZoneRow,
} from "@/lib/queries/fight-strike-zones";
import type { StrikeBreakdownRow } from "@/lib/queries/fighters.types";

// «Dónde pegó» (d-11): its own small query, apart from getFightDetail (whose
// 60 s cache the live show depends on: never touched for this).

const row = (h: number, b: number, l: number): StrikeBreakdownRow => ({
  head_landed: String(h),
  head_attempted: String(h + 1),
  body_landed: String(b),
  body_attempted: String(b),
  leg_landed: String(l),
  leg_attempted: String(l),
  distance_landed: String(h),
  distance_attempted: String(h + 1),
  clinch_landed: String(b),
  clinch_attempted: String(b),
  ground_landed: String(l),
  ground_attempted: String(l),
});

describe("mapFightStrikeZoneRows", () => {
  it("one row per corner → each corner's breakdown of THAT fight", () => {
    const rows: FightStrikeZoneRow[] = [
      { corner: "blue", ...row(17, 3, 1) },
      { corner: "red", ...row(3, 2, 4) },
    ];
    const zones = mapFightStrikeZoneRows(rows)!;
    expect(zones.red!.head).toEqual({ landed: 3, attempted: 4 });
    expect(zones.red!.totalLanded).toBe(9);
    expect(zones.blue!.head.landed).toBe(17);
    expect(zones.blue!.totalLanded).toBe(21);
  });

  // Review of 8-dic-2026, finding 8: a corner without its row was NOT measured.
  // Zeros would read «no conectó ningún golpe»; the absence is kept as null.
  it("no rows (no acta) → null; a missing corner → null (not measured), never zeros", () => {
    expect(mapFightStrikeZoneRows([])).toBeNull();
    const one = mapFightStrikeZoneRows([{ corner: "red", ...row(3, 2, 4) }])!;
    expect(one.red?.totalLanded).toBe(9);
    expect(one.blue).toBeNull();
  });
});

describe("mapCareerStrikeRows", () => {
  it("rows by fighter id → red and blue with their fights with stats", () => {
    const rows: CareerStrikeRow[] = [
      { fighter_id: 7, fights: "10", ...row(334, 56, 72) },
      { fighter_id: 3, fights: "37", ...row(565, 246, 143) },
    ];
    const career = mapCareerStrikeRows(rows, 3, 7);
    expect(career.red.fights).toBe(37);
    expect(career.red.strikes.head.landed).toBe(565);
    expect(career.blue.fights).toBe(10);
    expect(career.blue.strikes.leg.landed).toBe(72);
  });

  it("a fighter without stats (debut) → zeros and 0 fights", () => {
    const career = mapCareerStrikeRows([{ fighter_id: 3, fights: "37", ...row(1, 1, 1) }], 3, 7);
    expect(career.blue.fights).toBe(0);
    expect(career.blue.strikes.totalLanded).toBe(0);
  });
});

describe("the queries degrade, never throw (the page's Promise.all must not fall)", () => {
  it("getFightStrikeZones: SQL by fight with the corner solved against fights; null on error", async () => {
    vi.mocked(sql).mockResolvedValueOnce([{ corner: "red", ...row(3, 2, 4) }] as never);
    const ok = await getFightStrikeZones(101);
    expect(ok?.red?.totalLanded).toBe(9);
    const [text, params] = vi.mocked(sql).mock.calls.at(-1)!;
    expect(text).toMatch(/from fight_stats s\s+join fights f on f\.id = s\.fight_id/);
    expect(text).toContain("where s.fight_id = $1");
    expect(params).toEqual([101]);

    vi.mocked(sql).mockRejectedValueOnce(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getFightStrikeZones(102)).toBeNull();
    spy.mockRestore();
  });

  it("getCareerStrikeZones: both fighters in one trip; null on error", async () => {
    vi.mocked(sql).mockResolvedValueOnce([{ fighter_id: 3, fights: "37", ...row(5, 1, 1) }] as never);
    const ok = await getCareerStrikeZones(3, 7);
    expect(ok?.red.fights).toBe(37);
    const [text, params] = vi.mocked(sql).mock.calls.at(-1)!;
    expect(text).toContain("where fighter_id in ($1, $2)");
    expect(text).toContain("count(*)");
    expect(params).toEqual([3, 7]);

    vi.mocked(sql).mockRejectedValueOnce(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getCareerStrikeZones(4, 8)).toBeNull();
    spy.mockRestore();
  });
});

describe("cached between requests (not only per request with React cache())", () => {
  it("the fight's zones: 5 minutes; the careers: 30 minutes with the «fighters» tag", () => {
    const byKey = Object.fromEntries(cacheConfigs.map((c) => [c.key.join("/"), c.opts]));
    expect(byKey["fight-strike-zones"]).toEqual({ revalidate: 300 });
    expect(byKey["career-strike-zones"]).toEqual({ revalidate: 1800, tags: ["fighters"] });
  });
});
