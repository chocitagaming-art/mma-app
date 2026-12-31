import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedRead } from "@/lib/shared-read";

// [seg-5] The reads of a live night, shared between everybody watching.

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const TTL = 5_000;

describe("sharedRead", () => {
  it("1,000 at once and 1,000 more within the window: ONE read", async () => {
    const read = vi.fn(async (id: number) => ({ id }));
    const shared = sharedRead(TTL, read);
    const first = await Promise.all(Array.from({ length: 1000 }, () => shared(1104)));
    await vi.advanceTimersByTimeAsync(TTL - 1);
    const second = await Promise.all(Array.from({ length: 1000 }, () => shared(1104)));
    expect(read).toHaveBeenCalledTimes(1);
    expect(new Set([...first, ...second]).size).toBe(1);
  });

  it("past the window it reads again, and nobody gets the old answer", async () => {
    let n = 0;
    const shared = sharedRead(TTL, async () => ++n);
    expect(await shared()).toBe(1);
    await vi.advanceTimersByTimeAsync(TTL);
    expect(await shared()).toBe(2);
    // Hours later too: no last serving of the expired one (unstable_cache does that).
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(await shared()).toBe(3);
  });

  it("the window counts from the START of the read: a slow one is not kept 5 s more", async () => {
    const read = vi.fn(() => new Promise<string>((resolve) => setTimeout(() => resolve("ok"), 4_000)));
    const shared = sharedRead(TTL, read);
    const slow = shared();
    await vi.advanceTimersByTimeAsync(4_000);
    await slow;
    await vi.advanceTimersByTimeAsync(1_000);
    void shared();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("a read slower than the window is waited for, not piled up", async () => {
    const read = vi.fn(() => new Promise<string>((resolve) => setTimeout(() => resolve("ok"), 8_000)));
    const shared = sharedRead(TTL, read);
    const waiting = [shared()];
    for (let second = 0; second < 7; second++) {
      await vi.advanceTimersByTimeAsync(1_000);
      waiting.push(shared());
    }
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await Promise.all(waiting)).toEqual(Array(8).fill("ok"));
  });

  it("🔴 a read that never comes back does not hang the rest: after 10 s they ask again", async () => {
    const read = vi.fn<() => Promise<string>>().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue("ok");
    const shared = sharedRead(TTL, read);
    void shared();
    await vi.advanceTimersByTimeAsync(9_999);
    void shared();
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await shared()).toBe("ok");
    expect(await shared()).toBe("ok");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("a failure reaches everybody waiting, is not kept, and the next one asks again", async () => {
    const read = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("base caída")).mockResolvedValue("ok");
    const shared = sharedRead(TTL, read);
    const results = await Promise.allSettled([shared(), shared(), shared()]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected", "rejected"]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await shared()).toBe("ok");
  });

  it("with 0 it only joins those who ask at once: the next one reads again", async () => {
    const read = vi.fn(async function getSomething() {
      return "ok";
    });
    const joined = sharedRead(0, read);
    await Promise.all([joined(), joined(), joined()]);
    expect(read).toHaveBeenCalledTimes(1);
    await joined();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("keeps the reader's name", () => {
    async function getSomething() {}
    expect(sharedRead(0, getSomething).name).toBe("getSomething");
  });

  it("another key never gets this one's answer, and a late failure of the old one does not drop it", async () => {
    const read = vi.fn((id: number) =>
      id === 1
        ? new Promise<string>((_, reject) => setTimeout(() => reject(new Error("tarde")), 1_000))
        : Promise.resolve(`evento ${id}`),
    );
    const shared = sharedRead(TTL, read);
    const old = shared(1).catch(() => "falló");
    expect(await shared(2)).toBe("evento 2");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await old).toBe("falló");
    expect(await shared(2)).toBe("evento 2");
    expect(read).toHaveBeenCalledTimes(2);
  });
});
