// @vitest-environment happy-dom
//
// The ticker's «▶ Shorts» MOUNTED, with state and clicks (Codex, 11-dic: the
// source-reading tests in lib/pick-short.test.ts pin the wiring, this pins the
// behaviour). The DOM is per file: only a file that starts with the comment
// above gets one; the rest of the suite stays in environment "node"
// (vitest.config.ts).
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TickerShorts, type TickerShort } from "@/components/broadcast/ticker-shorts";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";

// The real ClickToPlay needs the turn manager and, on a tap, YouTube's iframe.
// This stand-in draws the poster and records each MOUNT (not each id change):
// the effect has no deps, so a player that is reused with a new videoId adds
// nothing. That is what makes these tests catch a missing `key={short.id}`:
// «Siguiente» must unmount A's player and mount B's, or the real ClickToPlay
// would keep A's playback state for B.
const playerMounts = vi.hoisted(() => [] as string[]);

vi.mock("@/components/playback/click-to-play", async () => {
  const { useEffect } = await import("react");
  function ClickToPlay({ videoId, poster }: { videoId: string; poster?: ReactNode }) {
    useEffect(() => {
      playerMounts.push(videoId);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mounts only, on purpose (see above)
    }, []);
    return (
      <div data-testid="player" data-video-id={videoId}>
        {poster}
      </div>
    );
  }
  return { ClickToPlay };
});

// 11 characters each: isYouTubeVideoId lets them into the player.
const A: TickerShort = { id: "shortA_0001", title: "Short A", thumbnail: "/a.jpg" };
const B: TickerShort = { id: "shortB_0002", title: "Short B", thumbnail: "/b.jpg" };
const N: TickerShort = { id: "shortN_0003", title: "Short N", thumbnail: "/n.jpg" };

// [c-t6] The real turn manager above it, as app/layout.tsx has on every page:
// the monitor may be one of its blockers (/en-vivo).
const mount = (shorts: TickerShort[]) => render(<TickerShorts shorts={shorts} />, { wrapper: PlaybackTurnProvider });

const shortsButton = () => screen.getByRole("button", { name: "Shorts" });
const monitor = () => screen.getByRole("dialog", { name: "Shorts del canal oficial de la UFC" });

beforeEach(() => {
  playerMounts.length = 0;
});

// vitest runs without globals here, so Testing Library cannot hook its own
// cleanup: each test unmounts what it mounted.
afterEach(() => {
  cleanup();
});

describe("TickerShorts mounted (happy-dom)", () => {
  it("keeps the open short by its id across refreshes, and an empty refresh closes and unpins it", async () => {
    const { container, rerender } = mount([A, B]);

    // Closed: nothing from the player until the monitor opens.
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("player")).toBeNull();

    fireEvent.click(shortsButton());
    expect(shortsButton().getAttribute("aria-expanded")).toBe("true");
    expect((await screen.findByTestId("player")).dataset.videoId).toBe(A.id);

    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    const playerB = await screen.findByTestId("player");
    expect(playerB.dataset.videoId).toBe(B.id);
    expect(playerMounts).toEqual([A.id, B.id]);

    // A new upload arrives first: the monitor stays on B, same player node,
    // no new mount (a position would have jumped to A and cut B).
    rerender(<TickerShorts shorts={[N, A, B]} />);
    expect(screen.getByTestId("player")).toBe(playerB);
    expect(playerB.dataset.videoId).toBe(B.id);
    expect(playerMounts).toEqual([A.id, B.id]);
    expect(monitor().getAttribute("data-open")).toBe("true");

    // No shorts: nothing drawn at all.
    rerender(<TickerShorts shorts={[]} />);
    expect(container.childElementCount).toBe(0);
    expect(screen.queryByRole("button", { name: "Shorts" })).toBeNull();

    // Shorts again: the monitor does NOT come back open by itself (and B,
    // still in the list, is no longer pinned).
    rerender(<TickerShorts shorts={[N, B]} />);
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
    expect(monitor().getAttribute("data-open")).toBe("false");
    expect(screen.queryByTestId("player")).toBeNull();

    fireEvent.click(shortsButton());
    expect(monitor().getAttribute("data-open")).toBe("true");
    expect((await screen.findByTestId("player")).dataset.videoId).toBe(N.id);
  });

  it("opening pins the short on show: a refresh with a new one in front keeps the same player on it", async () => {
    const { rerender } = mount([A, B]);

    fireEvent.click(shortsButton());
    const playerA = await screen.findByTestId("player");
    expect(playerA.dataset.videoId).toBe(A.id);
    expect(playerMounts).toEqual([A.id]);

    // No «Siguiente» here: the pin comes from opening alone. A position would
    // now point at N and cut A in the middle.
    rerender(<TickerShorts shorts={[N, A, B]} />);
    expect(screen.getByTestId("player")).toBe(playerA);
    expect(playerA.dataset.videoId).toBe(A.id);
    expect(playerMounts).toEqual([A.id]);
    expect(monitor().getAttribute("data-open")).toBe("true");
  });

  it("the ✕ closes the monitor, takes the player away and gives the focus back to «▶ Shorts»", async () => {
    mount([A, B]);
    fireEvent.click(shortsButton());
    await screen.findByTestId("player");

    const close = screen.getByRole("button", { name: "Cerrar los shorts" });
    close.focus();
    fireEvent.click(close);
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
    expect(monitor().getAttribute("data-open")).toBe("false");
    expect(screen.queryByTestId("player")).toBeNull();
    expect(document.activeElement).toBe(shortsButton());
  });

  it("Escape closes the monitor, takes the player away and gives the focus back to «▶ Shorts»", async () => {
    mount([A, B]);
    fireEvent.click(shortsButton());
    await screen.findByTestId("player");

    const next = screen.getByRole("button", { name: /Siguiente/ });
    next.focus();
    expect(document.activeElement).toBe(next);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
    expect(monitor().getAttribute("data-open")).toBe("false");
    expect(screen.queryByTestId("player")).toBeNull();
    expect(document.activeElement).toBe(shortsButton());
  });
});
