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

  it("coversPlayers reaches TickerShorts; without it, false (the home and the fighter page)", async () => {
    const over = await ShortsSlot({ shorts: Promise.resolve(list(3)), coversPlayers: true });
    expect((over.props as { coversPlayers?: boolean }).coversPlayers).toBe(true);
    const plain = await ShortsSlot({ shorts: Promise.resolve(list(3)) });
    expect((plain.props as { coversPlayers?: boolean }).coversPlayers).toBe(false);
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
      expect(source).toMatch(/<Suspense fallback=\{null\}>\s*<ShortsSlot shorts=\{shortsPromise\}( coversPlayers)? \/>\s*<\/Suspense>/);
      // /en-vivo wraps it in enVivoShorts: the canned cookie of its e2e
      // (lib/live-snapshot.ts); on the real path the same list.
      expect(source).toMatch(/const shortsPromise = (getUfcShorts\(\)|enVivoShorts\(getUfcShorts\(\)\));/);
    });
  }

  it("/en-vivo hands its list through enVivoShorts (the e2e's canned cookie), not awaited", () => {
    const page = read("../../app/en-vivo/page.tsx");
    expect(page).toMatch(/const shortsPromise = enVivoShorts\(getUfcShorts\(\)\);/);
    expect(page).not.toMatch(/await enVivoShorts/);
  });

  // Review of c-t6: YouTube's rules, nothing in front of the player. On
  // /en-vivo the open monitor hangs over the broadcast's column (1440 px:
  // ~208x188 px of a playing iframe), so there it is a blocker of the turn
  // manager, as the mobile menu and the videos modal. On the home and the
  // fighter page no automatic player sits under the ticker, and UFC TV keeps
  // playing with the monitor open (e2e/hero-shorts.spec.ts).
  it("only /en-vivo marks its slot coversPlayers", () => {
    expect(read("../../app/en-vivo/page.tsx")).toMatch(/<ShortsSlot shorts=\{shortsPromise\} coversPlayers \/>/);
    expect(read("../../app/(portada)/page.tsx")).not.toMatch(/coversPlayers/);
    expect(read("../../app/fighters/[id]/page.tsx")).not.toMatch(/coversPlayers/);
  });

  it("/en-vivo: the shorts go in the LiveTicker's slot, and the list is asked for before the snapshot is awaited", () => {
    const page = read("../../app/en-vivo/page.tsx");
    expect(page).toMatch(/<LiveTicker\s[^>]*slot=\{/);
    // Started before the first await: YouTube never adds to the page's wait
    // (getUfcShorts never throws; cached 30 min).
    const asked = "const shortsPromise = enVivoShorts(getUfcShorts());";
    expect(page.indexOf(asked)).toBeGreaterThan(-1);
    expect(page.indexOf(asked)).toBeLessThan(page.indexOf("await loadLiveSnapshot()"));
  });
});

describe("ticker-shorts.tsx: the open monitor over a player is a blocker of the turn manager", () => {
  const source = read("./ticker-shorts.tsx");

  it("puts up its blocker only while the monitor is ON SCREEN (open with a short) AND coversPlayers", () => {
    expect(source).toMatch(/useTurnBlocker\(SHORTS_BLOCKER, coversPlayers && shown, \{ parksVisitor: true, giveWay: /);
  });

  // Review of c-t6 (Codex, 9-dic): the visitor's own broadcast (they unmuted
  // it: touched, so theirs) went on playing UNDER the open monitor at 1440 px.
  // As the videos modal: the visitor's player is taken away and parked.
  it("and it parks the visitor's player under it, as the videos modal does", () => {
    expect(source).toMatch(/\{ parksVisitor: true, /);
  });

  // Review of c-t6 (14-dic): the visitor's tap on another player closes it,
  // with no focus back to «▶ Shorts» (ticker-shorts-live.dom.test.tsx).
  it("and it gives way to the visitor's tap on another player: it closes, and moves no focus", () => {
    expect(source).toMatch(/giveWay: \(\) => setOpen\(false\) \}\);/);
  });

  it("its own player is exempt from it (ownBlocker), or the short's ▶ would do nothing", () => {
    expect(source).toMatch(/ownBlocker=\{coversPlayers \? SHORTS_BLOCKER : undefined\}/);
  });
});
