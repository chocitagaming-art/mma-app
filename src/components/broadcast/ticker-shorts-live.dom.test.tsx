// @vitest-environment happy-dom
//
// The open «▶ Shorts» monitor of /en-vivo and the OTHER players of the page,
// mounted together with the real turn manager and the real ClickToPlay
// (ticker-shorts.dom.test.tsx stands it in: there the subject is the monitor).
// Review of c-t6, 14-dic-2026: the visitor's tap on the broadcast's ▶ did
// nothing while the monitor was open.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TickerShorts, type TickerShort } from "@/components/broadcast/ticker-shorts";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { LiveEmbedPlayer } from "@/components/playback/live-embed-player";
import { PlaybackTurnProvider } from "@/components/playback/playback-turn-provider";

const A: TickerShort = { id: "shortA_0001", title: "Short A", thumbnail: "/a.jpg" };
const B: TickerShort = { id: "shortB_0002", title: "Short B", thumbnail: "/b.jpg" };

const page = (
  <PlaybackTurnProvider>
    <TickerShorts shorts={[A, B]} coversPlayers />
    <LiveEmbedPlayer
      id="evento"
      src="https://www.youtube-nocookie.com/embed/liveLive_01?autoplay=1&mute=1&playsinline=1"
      title="Retransmisión"
      label="Retransmisión oficial"
      watchUrl="https://www.youtube.com/watch?v=liveLive_01"
    />
    <section data-testid="careo">
      <FightVideoPlayer videoId="fixtureCare" title="Careos" label="Careo oficial" />
    </section>
  </PlaybackTurnProvider>
);

const shortsButton = () => screen.getByRole("button", { name: "Shorts" });
const live = () => document.querySelector('[data-turn="evento"]') as HTMLElement;
const livePoster = () => within(live()).getByRole("button", { name: "Toca para ver. Retransmisión oficial" });
const careo = () => within(screen.getByTestId("careo"));
const iframes = () => [...document.querySelectorAll("iframe")].map((el) => el.src.match(/embed\/([\w-]+)/)?.[1]);

async function openMonitorAndPlay() {
  fireEvent.click(shortsButton());
  fireEvent.click(await screen.findByRole("button", { name: "Ver: Short A" }));
  expect(iframes()).toEqual([A.id]);
}

beforeEach(() => {
  // No layout in happy-dom: every box measures 0x0, under the 200x200 minimum.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 225));
  // Nothing is fetched: the iframes stay empty.
  (window as unknown as { happyDOM: { settings: { disableIframePageLoading: boolean } } }).happyDOM.settings.disableIframePageLoading = true;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("/en-vivo's shorts monitor and the visitor's tap on another player", () => {
  it("the broadcast's ▶ with a short playing: one tap closes the monitor, stops the short and starts the broadcast", async () => {
    render(page);
    await openMonitorAndPlay();

    const back = vi.spyOn(shortsButton(), "focus");
    fireEvent.click(livePoster(), { detail: 1 });
    expect(iframes()).toEqual(["liveLive_01"]);
    expect(live().dataset.turnState).toBe("playing-user");
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Ver: Short A" })).toBeNull();
    // The focus does not go back to «▶ Shorts»: that scrolled the page away
    // from the player they have just started.
    expect(back).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(shortsButton());

    // The monitor opens again as ever, and the visitor's broadcast is parked.
    fireEvent.click(shortsButton());
    expect(shortsButton().getAttribute("aria-expanded")).toBe("true");
    expect(live().dataset.turnState).toBe("poster");
  });

  it("with the keyboard (a click with detail 0) the focus goes into the broadcast it started", async () => {
    render(page);
    await openMonitorAndPlay();
    livePoster().focus();
    fireEvent.click(livePoster(), { detail: 0 });
    expect(iframes()).toEqual(["liveLive_01"]);
    expect(document.activeElement).toBe(live().querySelector("iframe"));
  });

  it("opening the monitor stops the face-off (outside the turn), and its ▶ closes the monitor: never it and a short", async () => {
    render(page);
    fireEvent.click(careo().getByRole("button"));
    expect(iframes()).toEqual(["fixtureCare"]);

    await openMonitorAndPlay(); // only the short: the face-off is back on its poster
    expect(careo().getByRole("button", { name: /Careo oficial/ })).toBeTruthy();

    fireEvent.click(careo().getByRole("button"));
    expect(iframes()).toEqual(["fixtureCare"]);
    expect(shortsButton().getAttribute("aria-expanded")).toBe("false");
  });
});
