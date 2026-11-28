import { describe, expect, it } from "vitest";

import { paginationItems, pagesToShow } from "@/components/roster-pagination";

// The roster's pages (s22). On phones (≤ 640 px) the .pag__mid pages hide and
// only the first, the current and the last stay: the «…» has to be worked out
// over THOSE, not over the wide list. Until 28-nov page 5 of 121 read
// «1 5 … 121» on a phone, as if 1 and 5 were next to each other.

/** What a visitor reads: the pages and the «…» that are shown at that width. */
function shown(page: number, totalPages: number, phone: boolean): string {
  return paginationItems(page, totalPages)
    .flatMap((item) => {
      const gap =
        item.gap === "all" || (item.gap === "wide" && !phone) || (item.gap === "narrow" && phone);
      const visible = !(phone && item.mid);
      return [...(gap ? ["…"] : []), ...(visible ? [String(item.page)] : [])];
    })
    .join(" ");
}

describe("pagesToShow", () => {
  it("1, 2, 3, the neighbours of the current one and the last", () => {
    expect(pagesToShow(5, 121)).toEqual([1, 2, 3, 4, 5, 6, 121]);
    expect(pagesToShow(1, 121)).toEqual([1, 2, 3, 121]);
    expect(pagesToShow(2, 3)).toEqual([1, 2, 3]);
  });
});

describe("paginationItems: the «…» on a phone and on a wide screen", () => {
  it("page 5 of 121: «1 … 5 … 121» on a phone, «1 2 3 4 5 6 … 121» wide", () => {
    expect(shown(5, 121, true)).toBe("1 … 5 … 121");
    expect(shown(5, 121, false)).toBe("1 2 3 4 5 6 … 121");
  });

  it("page 3 of 121: «1 … 3 … 121» on a phone, «1 2 3 4 … 121» wide", () => {
    expect(shown(3, 121, true)).toBe("1 … 3 … 121");
    expect(shown(3, 121, false)).toBe("1 2 3 4 … 121");
  });

  it("page 2 of 121: «1 2 … 121» on a phone (1 and 2 ARE next to each other)", () => {
    expect(shown(2, 121, true)).toBe("1 2 … 121");
    expect(shown(2, 121, false)).toBe("1 2 3 … 121");
  });

  it("page 1 of 121: «1 … 121» on a phone, «1 2 3 … 121» wide", () => {
    expect(shown(1, 121, true)).toBe("1 … 121");
    expect(shown(1, 121, false)).toBe("1 2 3 … 121");
  });

  it("page 120 of 121: «1 … 120 121» on a phone, «1 2 3 … 119 120 121» wide", () => {
    expect(shown(120, 121, true)).toBe("1 … 120 121");
    expect(shown(120, 121, false)).toBe("1 2 3 … 119 120 121");
  });

  it("the last page: «1 … 121» on a phone", () => {
    expect(shown(121, 121, true)).toBe("1 … 121");
    expect(shown(121, 121, false)).toBe("1 2 3 … 120 121");
  });

  it("few pages, no «…» anywhere", () => {
    expect(shown(2, 3, true)).toBe("1 2 3");
    expect(shown(2, 3, false)).toBe("1 2 3");
    expect(shown(1, 2, true)).toBe("1 2");
  });

  it("page 2 of 4: on a phone the 3 hides, so a «…» stands between 2 and 4", () => {
    expect(shown(2, 4, false)).toBe("1 2 3 4");
    expect(shown(2, 4, true)).toBe("1 2 … 4");
  });
});
