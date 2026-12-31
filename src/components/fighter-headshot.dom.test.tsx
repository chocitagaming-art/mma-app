// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FighterHeadshot } from "@/components/fighter-headshot";
import { retryUrl } from "@/components/use-stuck-photo";

// [base-7] The real hang, in both engines: e2e/cara-colgada.spec.ts. Here, the
// clock: what is painted at each moment. The times are written here on purpose:
// read from the hook, any change to them would pass.
const STUCK_AFTER_MS = 4_000;
const RETRY_AT_MS = [10_000, 25_000];

const URL_A = "https://a.espncdn.com/i/headshots/mma/players/full/1.png";
const URL_B = "https://a.espncdn.com/i/headshots/mma/players/full/2.png";
const UFC =
  "https://www.ufc.com/images/styles/event_results_athlete_headshot/s3/2026-06/TAFA_JUNIOR_06-06.png?itok=q";

let show: () => void;
let hide: () => void;
const standIn = () => document.querySelector("img[data-stand-in]");
const photo = () => document.querySelector<HTMLImageElement>("img:not([data-stand-in])")!;
// Here next/image goes through its optimizer (next.config.ts, unoptimized, is not
// read): the photo asked for is in its `url`.
const asked = () => {
  const src = new URL(photo().src);
  return src.searchParams.get("url") ?? src.href;
};
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const arrive = () => {
  Object.defineProperty(photo(), "complete", { value: true, configurable: true });
  Object.defineProperty(photo(), "naturalWidth", { value: 350, configurable: true });
  fireEvent.load(photo());
};

beforeEach(() => {
  vi.useFakeTimers();
  const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
  show = () => act(() => seen.at(-1)!([{ isIntersecting: true }]));
  hide = () => act(() => seen.at(-1)!([{ isIntersecting: false }]));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        seen.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  // Neither loaded nor failed: a request in the air.
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("FighterHeadshot with a photo that hangs", () => {
  it("does not count while the box is off screen", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    await wait(60_000);
    expect(standIn()).toBeNull();
    expect(asked()).toBe(URL_A);
  });

  it("stands the silhouette in, asks twice more and stops", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(STUCK_AFTER_MS - 1);
    expect(standIn()).toBeNull();
    await wait(1);
    expect(standIn()).not.toBeNull();
    // The request in flight is left alone.
    expect(asked()).toBe(URL_A);
    expect(photo().className).toContain("opacity-0");
    await wait(RETRY_AT_MS[0] - STUCK_AFTER_MS - 1);
    expect(asked()).toBe(URL_A);
    await wait(1);
    expect(asked()).toBe(`${URL_A}?reintento=1`);
    await wait(RETRY_AT_MS[1] - RETRY_AT_MS[0] - 1);
    expect(asked()).toBe(`${URL_A}?reintento=1`);
    await wait(1);
    expect(asked()).toBe(`${URL_A}?reintento=2`);
    await wait(300_000);
    expect(asked()).toBe(`${URL_A}?reintento=2`);
    expect(standIn()).not.toBeNull();
  });

  it("shows the photo when it arrives late, and asks no more", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(STUCK_AFTER_MS);
    await act(async () => arrive());
    expect(standIn()).toBeNull();
    expect(photo().className).not.toContain("opacity-0");
    await wait(300_000);
    expect(asked()).toBe(URL_A);
    expect(standIn()).toBeNull();
  });

  it("the silhouette loading is not the photo loading", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(STUCK_AFTER_MS);
    fireEvent.load(standIn()!);
    expect(standIn()).not.toBeNull();
  });

  it("a retry that fails leaves the silhouette, as any missing photo", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(RETRY_AT_MS[0]);
    fireEvent.error(photo());
    const images = document.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].alt).toBe("Silueta de Ana Lopez (sin foto)");
  });

  it("another fighter in the same slot starts clean", async () => {
    const { rerender } = render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(RETRY_AT_MS[0]);
    rerender(<FighterHeadshot name="Eva Ruiz" headshotUrl={URL_B} />);
    expect(standIn()).toBeNull();
    expect(asked()).toBe(URL_B);
  });

  it("coming back to the first fighter does not bring the old wait back", async () => {
    const { rerender } = render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(RETRY_AT_MS[0]);
    rerender(<FighterHeadshot name="Eva Ruiz" headshotUrl={URL_B} />);
    rerender(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    expect(standIn()).toBeNull();
    expect(photo().className).not.toContain("opacity-0");
    expect(asked()).toBe(URL_A);
  });

  it("scrolled away, it neither counts nor asks; back on screen, the wait starts again", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(STUCK_AFTER_MS - 1);
    hide();
    await wait(300_000);
    expect(standIn()).toBeNull();
    show();
    await wait(STUCK_AFTER_MS - 1);
    expect(standIn()).toBeNull();
    await wait(1);
    expect(standIn()).not.toBeNull();
    hide();
    await wait(300_000);
    expect(asked()).toBe(URL_A);
  });

  it("the stored copy gets the whole wait when the original fails", async () => {
    render(<FighterHeadshot name="Junior Tafa" headshotUrl={UFC} quality="hd" />);
    show();
    await wait(STUCK_AFTER_MS - 1);
    fireEvent.error(photo());
    expect(photo().dataset.headshotQuality).toBeUndefined();
    await wait(STUCK_AFTER_MS - 1);
    expect(standIn()).toBeNull();
    await wait(1);
    expect(standIn()).not.toBeNull();
  });

  it("also when the original fails with the silhouette already there", async () => {
    render(<FighterHeadshot name="Junior Tafa" headshotUrl={UFC} quality="hd" />);
    show();
    await wait(RETRY_AT_MS[0] - 1);
    fireEvent.error(photo());
    expect(standIn()).not.toBeNull();
    await wait(RETRY_AT_MS[0] - 1);
    expect(asked()).toBe(UFC);
    await wait(1);
    expect(asked()).toBe(retryUrl(UFC, 1));
  });

  it("a photo that arrives in time never shows the silhouette", async () => {
    render(<FighterHeadshot name="Ana Lopez" headshotUrl={URL_A} />);
    show();
    await wait(1_000);
    await act(async () => arrive());
    for (let second = 0; second < 30; second++) {
      await wait(1_000);
      expect(standIn()).toBeNull();
      expect(asked()).toBe(URL_A);
    }
  });

  it("the retry of a ufc.com face drops the heavier original", async () => {
    render(<FighterHeadshot name="Junior Tafa" headshotUrl={UFC} quality="hd" />);
    expect(photo().dataset.headshotQuality).toBe("hd");
    show();
    await wait(RETRY_AT_MS[0]);
    expect(photo().dataset.headshotQuality).toBeUndefined();
    expect(asked()).toBe(retryUrl(UFC, 1));
    expect(asked()).toContain("?itok=q&reintento=1");
  });
});
