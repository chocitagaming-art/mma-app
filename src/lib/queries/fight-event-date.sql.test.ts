import { describe, expect, it, vi } from "vitest";

// s22, tanda 4 («cara-a-cara-unico»): pg hands a DATE column over as a JS Date
// made at LOCAL midnight. In Madrid «5-dic» became 2026-12-04T23:00Z, and
// formatDate (UTC) printed «4 dic 2026» in the fighter page's face-off, right
// next to a hero that said «5 dic 2026» (29-nov). In production (UTC) it came
// out right, which is why nobody saw it. Same cure as birth_date: cast to text.

vi.mock("@/lib/db", () => ({ sql: vi.fn(() => Promise.resolve([])) }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFightDetail } from "@/lib/queries/fights";

describe("getFightDetail", () => {
  it("brings the event date as text, never as a JS Date", async () => {
    await getFightDetail(21245);
    const query = String(vi.mocked(sql).mock.calls[0]?.[0] ?? "");
    expect(query).toContain("e.event_date::text as event_date");
    expect(query).not.toMatch(/e\.event_date,/);
  });
});
