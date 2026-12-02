import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightVideoPlayer } from "@/components/fight-video-player";

// Amendment 4 of plan-t6b (13.12): FightVideoPlayer gains `look`, and only the
// weigh-ins pass "monitor". The face-off, the press conference and /fights keep
// the default frame, so they must not change.

const paint = (props: Parameters<typeof FightVideoPlayer>[0]) =>
  renderToStaticMarkup(createElement(FightVideoPlayer, props));

describe("FightVideoPlayer look", () => {
  it("default: the rounded frame of always (face-off, press conference, /fights)", () => {
    const html = paint({ videoId: "AD5HnrXf5MY", title: "Careo" });
    expect(html).toMatch(/<button[^>]*class="[^"]*\brounded-lg\b/);
    expect(html).not.toContain('class="vm group"');
  });

  it("monitor: no rounded frame, the toned-down thumbnail and the octagon", () => {
    const html = paint({ videoId: "AD5HnrXf5MY", title: "Pesaje", look: "monitor" });
    expect(html).toMatch(/<button[^>]*class="vm group"/);
    expect(html).not.toContain("rounded-lg");
    expect(html).toContain('class="oct"');
    expect(html).toContain('aria-label="Reproducir: Pesaje"');
  });
});
