import { describe, expect, it, vi } from "vitest";

import { nextBoutDetail } from "@/lib/next-bout-detail";

// The fighter page's next bout as the face-off (s22, tanda 4). Until 29-nov the
// page awaited getFightDetail AFTER its Promise.all (one more trip to the base
// when the 60 s cache is cold), and if that query failed the whole page fell,
// when before the face-off the next bout came out of the list alone.

describe("nextBoutDetail", () => {
  it("asks for the detail of the FIRST announced bout", async () => {
    const detail = vi.fn(async (id: number) => ({ id }));
    await expect(nextBoutDetail(Promise.resolve([{ fightId: 7 }, { fightId: 8 }]), detail)).resolves.toEqual({ id: 7 });
    expect(detail).toHaveBeenCalledTimes(1);
    expect(detail).toHaveBeenCalledWith(7);
  });

  it("no announced bout: null and no query", async () => {
    const detail = vi.fn(async (id: number) => ({ id }));
    await expect(nextBoutDetail(Promise.resolve([]), detail)).resolves.toBeNull();
    expect(detail).not.toHaveBeenCalled();
  });

  it("the detail fails: null (the page falls back to the list), it does not throw", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const detail = vi.fn(async () => {
      throw new Error("Neon caído");
    });
    await expect(nextBoutDetail(Promise.resolve([{ fightId: 7 }]), detail)).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("starts as soon as the bouts arrive, not after everything else", async () => {
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const detail = vi.fn(async (id: number) => ({ id }));
    const both = Promise.all([slow, nextBoutDetail(Promise.resolve([{ fightId: 3 }]), detail)]);
    await new Promise((r) => setTimeout(r, 0));
    expect(detail).toHaveBeenCalledWith(3);
    release();
    await both;
  });
});
