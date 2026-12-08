import { describe, expect, it, vi } from "vitest";

// Mock-up A of the fight page (8-dic-2026): a UFC belt bout carries the gold
// plate «Cinturón del peso ligero». getFightDetail brings it with THE belt rule
// of the house (cinturonUfcSql: not the TUF or Road to UFC finals ufcstats
// marks the same), and maps it to FightDetail.isTitleFight.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { cinturonUfcSql } from "@/lib/cinturon-ufc";
import { sql } from "@/lib/db";
import { getFightDetail } from "@/lib/queries/fights";

describe("getFightDetail · belt", () => {
  it("asks for the belt with cinturonUfcSql over fi and e", async () => {
    vi.mocked(sql).mockResolvedValue([] as never);
    await getFightDetail(3422);
    const query = String(vi.mocked(sql).mock.calls[0]?.[0] ?? "");
    expect(query).toContain(`${cinturonUfcSql("fi", "e")} as is_title_fight`);
  });
});
