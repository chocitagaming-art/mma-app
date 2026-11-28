import { describe, expect, it, vi } from "vitest";

// s22, tanda 4 («cara-a-cara-unico»): /enfrentamiento now shows «Edad» in the
// one tale of the tape, like the fight page. The comparison query read
// `f.*`, and pg hands a DATE column over as a JS Date: ageFromBirthDate called
// `.trim()` on it and the whole face-off crashed on the client («e.trim is not
// a function», measured on 29-nov with Adesanya vs Magomedov). The fight query
// already casts `birth_date::text`; this pins the same cast here.

vi.mock("@/lib/db", () => ({ sql: vi.fn(() => Promise.resolve([])) }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighterComparisonDetail } from "@/lib/queries/fighters";

describe("getFighterComparisonDetail", () => {
  it("brings birth_date as text, never as a JS Date", async () => {
    await getFighterComparisonDetail(7090, 6914);
    const query = String(vi.mocked(sql).mock.calls[0]?.[0] ?? "");
    expect(query).toContain("f.birth_date::text as birth_date");
  });
});
