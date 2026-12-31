// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShareButton } from "@/components/share-button";

const define = (name: "share" | "clipboard", value: unknown) =>
  Object.defineProperty(navigator, name, { value, configurable: true });
const pointer = (coarse: boolean) => {
  window.matchMedia = (() => ({ matches: coarse })) as never;
};
const press = () => act(async () => void fireEvent.click(screen.getByRole("button")));
const words = () => document.querySelector("[aria-live=polite]")?.textContent;
const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  pointer(false);
  writeText.mockReset().mockResolvedValue(undefined);
  define("clipboard", { writeText });
  define("share", undefined);
  render(<ShareButton path="/fights/14940" title="Vera vs Jourdain" />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ShareButton", () => {
  it("copies the page's own address and says so, for a moment", async () => {
    vi.useFakeTimers();
    await press();
    expect(writeText).toHaveBeenCalledWith(new URL("/fights/14940", window.location.origin).href);
    expect(words()).toBe("Copiado");
    act(() => void vi.advanceTimersByTime(3000));
    expect(words()).toBe("Compartir");
  });

  it("on a phone, the system's sheet; closing it is not an error", async () => {
    pointer(true);
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockRejectedValue(new DOMException("closed", "AbortError"));
    define("share", share);
    await press();
    expect(share).toHaveBeenCalledWith({
      title: "Vera vs Jourdain",
      url: new URL("/fights/14940", window.location.origin).href,
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(words()).toBe("Compartir");
  });

  it("sent from the sheet, it does not copy as well", async () => {
    pointer(true);
    const share = vi.fn().mockResolvedValue(undefined);
    define("share", share);
    await press();
    expect(share).toHaveBeenCalledOnce();
    expect(writeText).not.toHaveBeenCalled();
    expect(words()).toBe("Compartir");
  });

  it("a sheet that breaks, copies; and without permission it does not lie", async () => {
    pointer(true);
    define("share", vi.fn().mockRejectedValue(new Error("broken")));
    writeText.mockRejectedValue(new Error("denied"));
    await press();
    expect(writeText).toHaveBeenCalled();
    expect(words()).toBe("No copiado");
  });
});
