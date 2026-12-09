import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { isValidElement } from "react";
import { describe, expect, it } from "vitest";

import { ShortsSlot } from "@/components/broadcast/shorts-slot";
import { TickerShorts } from "@/components/broadcast/ticker-shorts";
import type { UfcShortsList } from "@/lib/ufc-shorts";

// [c-t6] The ticker's «▶ Shorts» slot, ONE component for the three pages that
// carry it: the home, the fighter page and, since c-t6, /en-vivo (it was
// written twice, and /en-vivo would have been the third copy).

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

function list(n: number): UfcShortsList {
  return {
    fetchedAt: "2026-12-09T20:00:00.000Z",
    shorts: Array.from({ length: n }, (_, i) => ({
      id: `fixShort-${String(i + 1).padStart(2, "0")}`,
      title: `Short ${i + 1}`,
      seconds: 30,
      format: "9:16" as const,
      thumbnail: `https://i.ytimg.com/vi/x${i}/hqdefault.jpg`,
    })),
  };
}

describe("ShortsSlot (components/broadcast/shorts-slot.tsx)", () => {
  it("waits for the list and hands TickerShorts the first 8, with only id, title and thumbnail", async () => {
    const element = await ShortsSlot({ shorts: Promise.resolve(list(10)) });
    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe(TickerShorts);
    const { shorts } = element.props as { shorts: unknown[] };
    expect(shorts).toHaveLength(8);
    expect(shorts[0]).toEqual({ id: "fixShort-01", title: "Short 1", thumbnail: "https://i.ytimg.com/vi/x0/hqdefault.jpg" });
  });

  it("an empty list → TickerShorts with none (it draws nothing)", async () => {
    const element = await ShortsSlot({ shorts: Promise.resolve(list(0)) });
    expect((element.props as { shorts: unknown[] }).shorts).toEqual([]);
  });
});

describe("the three pages use the shared slot", () => {
  for (const [name, path] of [
    ["the home", "../../app/(portada)/page.tsx"],
    ["the fighter page", "../../app/fighters/[id]/page.tsx"],
    ["/en-vivo", "../../app/en-vivo/page.tsx"],
  ] as const) {
    it(`${name}: imports ShortsSlot, defines no copy of its own, and wraps it in a Suspense with no fallback`, () => {
      const source = read(path);
      expect(source).toContain('import { ShortsSlot } from "@/components/broadcast/shorts-slot";');
      expect(source).not.toMatch(/function ShortsSlot/);
      expect(source).toMatch(/<Suspense fallback=\{null\}>\s*<ShortsSlot shorts=\{shortsPromise\} \/>\s*<\/Suspense>/);
      expect(source).toMatch(/const shortsPromise = getUfcShorts\(\);/);
    });
  }

  it("/en-vivo: the shorts go in the LiveTicker's slot, and the list is asked for before the snapshot is awaited", () => {
    const page = read("../../app/en-vivo/page.tsx");
    expect(page).toMatch(/<LiveTicker\s[^>]*slot=\{/);
    // Started before the first await: YouTube never adds to the page's wait
    // (getUfcShorts never throws; cached 30 min).
    expect(page.indexOf("const shortsPromise = getUfcShorts();")).toBeGreaterThan(-1);
    expect(page.indexOf("const shortsPromise = getUfcShorts();")).toBeLessThan(page.indexOf("await loadLiveSnapshot()"));
  });
});
