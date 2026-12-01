import { beforeEach, describe, expect, it, vi } from "vitest";

// s3: the refresh of /en-vivo is a Server Action that only refreshes the page
// when the strict load comes out clean. A failure is { ok: false } and
// nothing is re-rendered, so nothing reaches error.tsx and nothing goes back.

const refresh = vi.fn();
const load = vi.fn();

vi.mock("next/cache", () => ({ refresh: () => refresh() }));
vi.mock("@/lib/live-snapshot", () => ({
  loadLiveSnapshot: (...args: unknown[]) => load(...args),
}));

const { refrescarDirecto } = await import("@/app/en-vivo/actions");

beforeEach(() => {
  refresh.mockReset();
  load.mockReset();
});

describe("refrescarDirecto", () => {
  it("strict load ok → { ok: true } and refresh() once", async () => {
    load.mockResolvedValue({});
    await expect(refrescarDirecto()).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][1]).toEqual({ strict: true });
  });

  it("the probe or a query fails → { ok: false } and no refresh", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    load.mockRejectedValue(new Error("connection terminated"));
    await expect(refrescarDirecto()).resolves.toEqual({ ok: false });
    expect(refresh).not.toHaveBeenCalled();
  });
});
